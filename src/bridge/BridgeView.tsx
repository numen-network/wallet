import { i18n } from '@/i18n'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, ExternalLink, Play } from 'lucide-react'
import NetworkBase from '@web3icons/react/icons/networks/NetworkBase'
import NetworkBaseSepolia from '@web3icons/react/icons/networks/NetworkBaseSepolia'
import logo from '@/assets/logo.svg'
import { AddressField, type Pickable } from '@/accounts/AddressField'
import { AmountField } from '@/accounts/AmountField'
import { useExtensionsStore } from '@/accounts/extensions'
import type { Account } from '@/accounts/types'
import {
  baseToken,
  baseTokenHolder,
  baseTx,
  DECIMALS,
  explorerAccount,
  explorerAddress,
  explorerTx,
  type BridgeBase,
  type BridgeRoute,
} from '@/chain/config'
import { useChain } from '@/chain/provider'
import { useBalances, useBridgeFee, useEvmAccount, useEvmAddress } from '@/chain/queries'
import type { ChainFacts } from '@/chain/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { CAPTION, FieldError } from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import {
  addBaseNetwork,
  bridgeNumenRecipientProblem,
  bridgeNumenTarget,
  bridgeRecipientProblem,
  bridgeToBase,
  bridgeToNumen,
  derivedBaseRecipientProblem,
  ensureBase,
  estimateNumenBridgeGas,
  findLocalDerivedOwner,
  maxNumenBridgeable,
  readBaseState,
  watchBaseToken,
  type BaseBridgeState,
  type DerivedOwner,
} from '@/evm/bridge'
import { EvmSignerField, WalletIcon } from '@/evm/WalletControls'
import {
  currentChainId,
  evmErrorMessage,
  useEvmWallet,
  useEvmWallets,
  wasRejected,
} from '@/evm/wallet'
import {
  isEvmAddress,
  isSubstrateAddress,
  paddedEvmAddress,
  reviveAccount,
  shorten,
} from '@/lib/address'
import { amountProblem, formatAmount, parseAmount } from '@/lib/balance'
import { cn } from '@/lib/cn'
import { CardMark } from '@/ui/CardMark'
import { CopyButton } from '@/ui/CopyButton'
import { DocLink } from '@/ui/DocLink'
import { Facts } from '@/ui/Facts'
import { Field, INSIDE } from '@/ui/Field'
import { Select } from '@/ui/Select'
import { SHELL } from '@/ui/shell'
import { Tip } from '@/ui/Tip'
import { toast, toastProblem } from '@/ui/Toast'
import { useBridgeHistory, type BridgeDirection } from './history'

function BaseMark({ base, className }: { base: BridgeBase; className: string }) {
  return base.testnet ? (
    <NetworkBaseSepolia variant="branded" className={className} />
  ) : (
    <NetworkBase variant="branded" className={className} />
  )
}

function BridgeStat({
  label,
  value,
  unit,
  lead = false,
}: {
  label: string
  value: string
  unit?: string | undefined
  lead?: boolean
}) {
  return (
    <div>
      <div className={CAPTION}>{label}</div>
      <div
        className={cn(
          'mt-1 font-mono font-semibold tracking-tight',
          lead ? 'text-3xl max-[560px]:text-2xl' : 'text-xl text-muted-foreground',
        )}
      >
        {value}
        {unit && (
          <span
            className={cn(
              'ml-1 font-semibold',
              lead ? 'text-sm text-muted-foreground' : 'text-[11px] text-dim',
            )}
          >
            {unit}
          </span>
        )}
      </div>
    </div>
  )
}

function ChainTile({
  role,
  chain,
  numenName,
  base,
}: {
  role: string
  chain: 'numen' | 'base'
  numenName: string
  base: BridgeBase
}) {
  const isNumen = chain === 'numen'
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md border border-border bg-muted px-3 py-2">
      {isNumen ? (
        <img src={logo} width={22} height={22} alt="" className="shrink-0" />
      ) : (
        <BaseMark base={base} className="size-[22px] shrink-0" />
      )}
      <div className="min-w-0">
        <div className="text-[11px] font-medium text-dim">{role}</div>
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[13.5px] font-semibold">
            {isNumen ? numenName : base.name}
          </span>
          <Badge variant="muted" className="max-[420px]:hidden">
            {isNumen ? i18n._('Native') : 'ERC-20'}
          </Badge>
        </div>
      </div>
    </div>
  )
}

function ContractValue({
  address,
  href,
  label,
}: {
  address: string
  href: string
  label: string
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <span>{shorten(address)}</span>
      <CopyButton text={address} label={i18n._('Copy {label} address', { label })} />
      <Tip text={i18n._('View {label}', { label })}>
        <Button asChild variant="plain" size="icon-xs">
          <a href={href} target="_blank" rel="noopener" aria-label={i18n._('View {label}', { label })}>
            <ExternalLink />
          </a>
        </Button>
      </Tip>
    </span>
  )
}

function formatClock(timestamp: number): string {
  const date = new Date(timestamp)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/**
 * Bidirectional Hyperlane NUMN bridge between Numen and Base.
 * Every bridge transfer is signed through a browser EVM wallet so
 * pallet-revive-eth-rpc indexes Dispatch and InsertedIntoTree logs for the
 * Hyperlane validator and relayer.
 */
export function BridgeView({
  route,
  facts,
  accounts = [],
}: {
  route: BridgeRoute
  facts: ChainFacts
  accounts?: readonly Account[]
}) {
  const { network, repository, evm } = useChain()
  const wallets = useEvmWallets()
  const wallet = useEvmWallet()
  const evmByRdns = useExtensionsStore((s) => s.evmByRdns)
  const connectEvm = useExtensionsStore((s) => s.connectEvm)
  const walletAccounts = wallet ? (evmByRdns[wallet.info.rdns] ?? []) : []
  const [direction, setDirection] = useState<BridgeDirection>('n2b')
  const [pickedSender, setPickedSender] = useState('')
  const [walletChainId, setWalletChainId] = useState<number | null>(null)
  // Null follows the active sender so switching wallets updates the recipient unless overridden
  const [customBaseRecipient, setCustomBaseRecipient] = useState<string | null>(null)
  const [customNumenRecipient, setCustomNumenRecipient] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [recipientError, setRecipientError] = useState('')
  const [amountError, setAmountError] = useState('')
  const [numenGas, setNumenGas] = useState<bigint | null>(null)
  const [baseState, setBaseState] = useState<BaseBridgeState | null>(null)
  const [baseLoading, setBaseLoading] = useState(false)
  const [baseError, setBaseError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [switching, setSwitching] = useState(false)

  const records = useBridgeHistory((state) => state.records)
  const recordBridge = useBridgeHistory((state) => state.add)
  const sessionRecords = records.filter((entry) => entry.evmChainId === facts.evmChainId)

  const sender =
    walletAccounts.find((entry) => entry.toLowerCase() === pickedSender.toLowerCase()) ??
    walletAccounts[0] ??
    ''

  const n2b = direction === 'n2b'
  const onBase = walletChainId === route.base.chainId
  const onNumenChain = walletChainId === route.numenDomain

  useEffect(() => {
    setPickedSender('')
    setWalletChainId(null)
    if (!wallet) return
    let active = true

    currentChainId(wallet).then(
      (id) => {
        if (active) setWalletChainId(id)
      },
      () => {},
    )

    const onChainChanged = (hex: unknown) => {
      if (typeof hex !== 'string') return
      const parsed = Number.parseInt(hex, 16)
      if (!Number.isNaN(parsed)) setWalletChainId(parsed)
    }

    wallet.provider.on?.('chainChanged', onChainChanged)
    return () => {
      active = false
      wallet.provider.removeListener?.('chainChanged', onChainChanged)
    }
  }, [wallet])

  const { data: mirror } = useEvmAccount(sender || null)
  const balances = useBalances(mirror ? [mirror] : [])
  const numenTransferable = mirror ? balances[mirror]?.transferable : undefined

  const { data: numenBridgeFee } = useBridgeFee(route.numenBridge, route.base.domain)

  const acceptsNumen = evm === 'revive'
  const selfNumenRecipient = sender ? (acceptsNumen ? reviveAccount(sender) : sender) : ''
  const baseRecipient = customBaseRecipient ?? sender
  const numenRecipient = customNumenRecipient ?? selfNumenRecipient

  const b2nAccounts = useMemo<Pickable[]>(() => {
    const seenH160 = new Set<string>()
    const list: Pickable[] = []
    if (acceptsNumen) {
      for (const account of accounts) {
        list.push(account)
        if (account.evmAddress) seenH160.add(account.evmAddress.toLowerCase())
        const padded = paddedEvmAddress(account.address)
        if (padded) seenH160.add(padded.toLowerCase())
      }
      if (wallet) {
        const valid = walletAccounts.filter(isEvmAddress)
        valid.forEach((h160, index) => {
          const lower = h160.toLowerCase()
          if (seenH160.has(lower)) return
          seenH160.add(lower)
          const name = valid.length === 1 ? wallet.info.name : `${wallet.info.name} ${index + 1}`
          list.push({ address: reviveAccount(h160), name, evmAddress: h160 })
        })
      }
      return list
    }
    for (const account of accounts) {
      if (!account.evmAddress) continue
      const lower = account.evmAddress.toLowerCase()
      if (seenH160.has(lower)) continue
      seenH160.add(lower)
      list.push({ address: account.evmAddress, name: account.name })
    }
    if (wallet) {
      const valid = walletAccounts.filter(isEvmAddress)
      valid.forEach((h160, index) => {
        const lower = h160.toLowerCase()
        if (seenH160.has(lower)) return
        seenH160.add(lower)
        const name = valid.length === 1 ? wallet.info.name : `${wallet.info.name} ${index + 1}`
        list.push({ address: h160, name })
      })
    }
    return list
  }, [accounts, acceptsNumen, wallet, walletAccounts])

  const trimmedBaseRecipient = baseRecipient.trim()
  const isSelfBaseRecipient =
    sender !== '' && trimmedBaseRecipient.toLowerCase() === sender.toLowerCase()
  const candidateH160 =
    n2b && !isSelfBaseRecipient && bridgeRecipientProblem(trimmedBaseRecipient, route) === null
      ? trimmedBaseRecipient
      : null
  const localDerivedOwner = useMemo(
    () =>
      candidateH160 && evm === 'revive' ? findLocalDerivedOwner(candidateH160, accounts) : null,
    [candidateH160, evm, accounts],
  )
  const lookupH160 =
    candidateH160 && evm === 'revive' && !localDerivedOwner ? candidateH160 : null
  const chainOwnerQuery = useEvmAccount(lookupH160)
  const derivedOwner: DerivedOwner | null =
    localDerivedOwner ??
    (lookupH160 && chainOwnerQuery.data && chainOwnerQuery.data !== reviveAccount(lookupH160)
      ? { address: chainOwnerQuery.data }
      : null)
  const derivedProblem = candidateH160
    ? derivedBaseRecipientProblem(candidateH160, derivedOwner, route.base.name, Boolean(sender))
    : null
  const verifyingRecipient =
    candidateH160 !== null &&
    (evm === null || (lookupH160 !== null && chainOwnerQuery.isPending))
  const n2bRecipientAlert =
    derivedProblem ??
    (lookupH160 && chainOwnerQuery.isError
      ? i18n._('Could not verify whether this 0x belongs to a Numen account. Try again.')
      : recipientError)

  const trimmedNumenRecipient = numenRecipient.trim()
  const b2nLiveProblem =
    !n2b && trimmedNumenRecipient !== ''
      ? bridgeNumenRecipientProblem(trimmedNumenRecipient, route, evm)
      : null
  const nativeB2nRecipient =
    !n2b &&
    acceptsNumen &&
    b2nLiveProblem === null &&
    isSubstrateAddress(trimmedNumenRecipient) &&
    paddedEvmAddress(trimmedNumenRecipient) === null
      ? trimmedNumenRecipient
      : null
  const { data: b2nMappedEvm } = useEvmAddress(nativeB2nRecipient)
  const unactivatedB2nRecipient = nativeB2nRecipient !== null && b2nMappedEvm === null
  const b2nRecipientAlert = b2nLiveProblem ?? recipientError

  useEffect(() => {
    if (!wallet || !n2b || !sender || !onNumenChain || numenBridgeFee === undefined) {
      setNumenGas(null)
      return
    }
    if (numenTransferable !== undefined && numenTransferable <= numenBridgeFee) {
      setNumenGas(null)
      return
    }
    let active = true
    const probeRecipient = isEvmAddress(trimmedBaseRecipient) ? trimmedBaseRecipient : sender
    estimateNumenBridgeGas(wallet, route, sender, probeRecipient, numenBridgeFee).then(
      (gas) => {
        if (active) setNumenGas(gas)
      },
      () => {
        if (active) setNumenGas(null)
      },
    )
    return () => {
      active = false
    }
  }, [wallet, n2b, sender, onNumenChain, numenBridgeFee, numenTransferable, trimmedBaseRecipient, route])

  useEffect(() => {
    if (!wallet || n2b || !sender || !onBase) {
      setBaseState(null)
      setBaseLoading(false)
      setBaseError('')
      return
    }
    let active = true
    setBaseLoading(true)
    setBaseError('')
    readBaseState(wallet, route.base, route.numenDomain, sender).then(
      (state) => {
        if (!active) return
        setBaseState(state)
        setBaseLoading(false)
      },
      (problem: unknown) => {
        if (!active) return
        setBaseState(null)
        setBaseLoading(false)
        setBaseError(
          problem instanceof Error ? problem.message : i18n._('Could not read {name} balance', { name: route.base.name }),
        )
      },
    )
    return () => {
      active = false
    }
  }, [wallet, n2b, sender, onBase, route, refreshTick])

  const swapDirection = () => {
    setDirection((current) => (current === 'n2b' ? 'b2n' : 'n2b'))
    setRecipientError('')
    setAmountError('')
  }

  const connect = async () => {
    if (!wallet) return
    setSwitching(true)
    try {
      await connectEvm(wallet)
      const id = await currentChainId(wallet)
      if (id !== null) setWalletChainId(id)
    } catch (problem) {
      if (!wasRejected(problem)) {
        toastProblem(evmErrorMessage(problem, i18n._('Could not connect {name}', { name: wallet.info.name })))
      }
    } finally {
      setSwitching(false)
    }
  }

  const openBase = async () => {
    if (!wallet) return
    setSwitching(true)
    try {
      await ensureBase(wallet, route.base)
      const id = await currentChainId(wallet)
      setWalletChainId(id ?? route.base.chainId)
    } catch (problem) {
      if (!wasRejected(problem)) {
        toastProblem(
          evmErrorMessage(problem, i18n._('Could not open {name} in {name2}', { name: route.base.name, name2: wallet.info.name })),
        )
      }
    } finally {
      setSwitching(false)
    }
  }

  const addBase = async () => {
    if (!wallet) return
    setSwitching(true)
    try {
      await addBaseNetwork(wallet, route.base)
      const id = await currentChainId(wallet)
      setWalletChainId(id ?? route.base.chainId)
      toast(i18n._('{name} added to {name2}', { name: route.base.name, name2: wallet.info.name }))
    } catch (problem) {
      if (!wasRejected(problem)) {
        toastProblem(evmErrorMessage(problem, i18n._('{name} refused {name2}', { name: wallet.info.name, name2: route.base.name })))
      }
    } finally {
      setSwitching(false)
    }
  }

  const importBaseToken = async () => {
    if (!wallet) return
    setSwitching(true)
    try {
      const symbol = await watchBaseToken(wallet, route.base)
      const id = await currentChainId(wallet)
      if (id !== null) setWalletChainId(id)
      if (symbol) toast(i18n._('{symbol} added to {name} on {name3}', { symbol, name: wallet.info.name, name3: route.base.name }))
    } catch (problem) {
      if (!wasRejected(problem)) {
        toastProblem(evmErrorMessage(problem, i18n._('Could not import token on {name}', { name: route.base.name })))
      }
    } finally {
      setSwitching(false)
    }
  }

  const maxSendable = n2b
    ? numenTransferable !== undefined && numenBridgeFee !== undefined
      ? maxNumenBridgeable(numenTransferable, numenBridgeFee, numenGas ?? 0n)
      : undefined
    : baseState?.tokenBalance

  const parsedAmount = amountProblem(amount, 1n, DECIMALS) === null ? parseAmount(amount, DECIMALS) : null

  const submit = async () => {
    if (!wallet) return
    setRecipientError('')
    setAmountError('')

    if (!sender) {
      await connect()
      return
    }
    if (!n2b && !onBase) {
      await openBase()
      return
    }

    const rProblem = n2b
      ? bridgeRecipientProblem(baseRecipient, route)
      : bridgeNumenRecipientProblem(numenRecipient, route, evm)
    if (rProblem) setRecipientError(rProblem)

    const aProblem = amountProblem(amount, 1n, DECIMALS)
    if (aProblem) setAmountError(aProblem)

    if (rProblem || aProblem) return

    const planck = parseAmount(amount, DECIMALS)

    if (n2b) {
      const target = trimmedBaseRecipient
      if (evm === null) {
        setRecipientError(i18n._('Waiting for chain runtime to verify this address'))
        return
      }
      if (evm === 'revive' && !isSelfBaseRecipient) {
        const localOwner = findLocalDerivedOwner(target, accounts)
        const localProblem = derivedBaseRecipientProblem(
          target,
          localOwner,
          route.base.name,
          Boolean(sender),
        )
        if (localProblem) {
          setRecipientError(localProblem)
          return
        }
      }
      if (numenBridgeFee === undefined) {
        setAmountError(i18n._('Reading bridge fee from chain'))
        return
      }
      if (numenTransferable !== undefined && planck + numenBridgeFee > numenTransferable) {
        setAmountError(i18n._('More than this account can bridge after the bridge fee'))
        return
      }
      if (
        numenTransferable !== undefined &&
        numenGas !== null &&
        planck + numenBridgeFee + numenGas > numenTransferable
      ) {
        setAmountError(i18n._('Leave enough {symbol} for Numen gas', { symbol: facts.symbol }))
        return
      }

      setBusy(true)
      try {
        if (evm === 'revive' && !isSelfBaseRecipient) {
          let chainOwner: string
          try {
            chainOwner = await repository.evmAccount(target)
          } catch {
            setRecipientError(
              i18n._('Could not verify whether this 0x belongs to a Numen account. Try again.'),
            )
            return
          }
          const chainProblem = derivedBaseRecipientProblem(
            target,
            { address: chainOwner },
            route.base.name,
            Boolean(sender),
          )
          if (chainProblem) {
            setRecipientError(chainProblem)
            return
          }
        }
        const hash = await bridgeToBase(
          wallet,
          network,
          facts,
          route,
          sender,
          target,
          planck,
          numenBridgeFee,
        )
        recordBridge({
          evmChainId: facts.evmChainId,
          direction: 'n2b',
          amount: planck,
          recipient: target,
          hash,
        })
        setAmount('')
        toast(i18n._('{name} sent it', { name: wallet.info.name }))
        const id = await currentChainId(wallet)
        if (id !== null) setWalletChainId(id)
      } catch (problem) {
        if (!wasRejected(problem)) {
          toastProblem(evmErrorMessage(problem, i18n._('{name} turned it down', { name: wallet.info.name })))
        }
      } finally {
        setBusy(false)
      }
      return
    }

    const h160Target = bridgeNumenTarget(trimmedNumenRecipient, evm)
    if (!h160Target) return

    if (!baseState) {
      setAmountError(i18n._('Reading {name} balance', { name: route.base.name }))
      return
    }
    if (planck > baseState.tokenBalance) {
      setAmountError(i18n._('More than this account holds on {name}', { name: route.base.name }))
      return
    }
    if (baseState.ethBalance <= baseState.fee) {
      setAmountError(i18n._('Needs ETH on {name} for gas', { name: route.base.name }))
      return
    }

    const matchedEntry = b2nAccounts.find((entry) => entry.address === trimmedNumenRecipient)
    const recordedRecipient =
      matchedEntry?.evmAddress ??
      (isEvmAddress(trimmedNumenRecipient)
        ? trimmedNumenRecipient
        : (paddedEvmAddress(trimmedNumenRecipient) ?? trimmedNumenRecipient))

    setBusy(true)
    try {
      const hash = await bridgeToNumen(wallet, route, sender, h160Target, planck, baseState.fee)
      recordBridge({
        evmChainId: facts.evmChainId,
        direction: 'b2n',
        amount: planck,
        recipient: recordedRecipient,
        hash,
      })
      setAmount('')
      toast(i18n._('{name} sent it', { name: wallet.info.name }))
      setRefreshTick((tick) => tick + 1)
    } catch (problem) {
      if (!wasRejected(problem)) {
        toastProblem(evmErrorMessage(problem, i18n._('{name} turned it down', { name: wallet.info.name })))
      }
    } finally {
      setBusy(false)
    }
  }

  const statBalanceValue = !sender
    ? '-'
    : n2b
      ? numenTransferable !== undefined
        ? formatAmount(numenTransferable, { precision: 2 })
        : '…'
      : !onBase
        ? '-'
        : baseLoading
          ? '…'
          : baseState
            ? formatAmount(baseState.tokenBalance, { precision: 2 })
            : '-'

  const statFeeValue = n2b
    ? numenBridgeFee !== undefined
      ? formatAmount(numenBridgeFee, { precision: 2 })
      : '…'
    : onBase && baseState
      ? formatAmount(baseState.fee, { precision: 4, pad: false })
      : '-'

  const statFeeUnit = n2b ? facts.symbol : onBase && baseState ? 'ETH' : undefined

  const baseSymbol = baseState?.symbol ?? facts.symbol
  const sourceSymbol = n2b ? facts.symbol : baseSymbol
  const walletName = wallet?.info.name ?? i18n._('EVM wallet')

  const ctaLabel = !sender
    ? i18n._('Connect {walletName}', { walletName })
    : !n2b && !onBase
      ? i18n._('Use {name}', { name: route.base.name })
      : n2b
        ? i18n._('Bridge to {name}', { name: route.base.name })
        : i18n._('Bridge to {name}', { name: network.name })

  const quoteRows = n2b
    ? [
        {
          name: i18n._('You receive'),
          value: i18n._('{value1} {baseSymbol} (ERC-20 on {name})', { value1: parsedAmount !== null ? formatAmount(parsedAmount, { precision: 4, pad: false }) : '0', baseSymbol, name: route.base.name }),
        },
        {
          name: i18n._('Bridge fee'),
          value:
            numenBridgeFee !== undefined
              ? `${formatAmount(numenBridgeFee, { precision: 4, pad: false })} ${facts.symbol}`
              : i18n._('Reading…'),
        },
        {
          name: i18n._('Total debited'),
          value:
            numenBridgeFee !== undefined
              ? i18n._('{amount} {symbol} + Numen gas', { amount: formatAmount((parsedAmount ?? 0n) + numenBridgeFee, { precision: 4, pad: false }), symbol: facts.symbol })
              : i18n._('Reading…'),
        },
        { name: i18n._('Delivery'), value: i18n._('Automatic after GRANDPA finality') },
      ]
    : [
        {
          name: i18n._('You receive'),
          value: i18n._('{value1} {symbol} (native on {name})', { value1: parsedAmount !== null ? formatAmount(parsedAmount, { precision: 4, pad: false }) : '0', symbol: facts.symbol, name: network.name }),
        },
        {
          name: i18n._('Bridge fee'),
          value: baseState
            ? i18n._('{amount} ETH', { amount: formatAmount(baseState.fee, { precision: 6, pad: false }) })
            : onBase
              ? i18n._('Reading…')
              : i18n._('Needs {name}', { name: route.base.name }),
        },
        {
          name: i18n._('Total debited'),
          value: i18n._('{value1} {baseSymbol} + {name} ETH gas', { value1: parsedAmount !== null ? formatAmount(parsedAmount, { precision: 4, pad: false }) : '0', baseSymbol, name: route.base.name }),
        },
        { name: i18n._('Delivery'), value: i18n._('Automatic after {name} finality', { name: route.base.name }) },
      ]

  const senderAside = !sender
    ? undefined
    : n2b
      ? numenTransferable !== undefined
        ? i18n._('holds {numenTransferable} {symbol}', { numenTransferable: formatAmount(numenTransferable, { precision: 4 }), symbol: facts.symbol })
        : undefined
      : !onBase
        ? i18n._('Add {name} to view balance', { name: route.base.name })
        : baseLoading
          ? i18n._('reading…')
          : baseState
            ? i18n._('holds {amount} {symbol}', { amount: formatAmount(baseState.tokenBalance, { precision: 4 }), symbol: baseState.symbol })
            : undefined

  return (
    <>
      <section className={cn(SHELL, 'flex flex-wrap items-end gap-10 pt-6 pb-3 max-[560px]:gap-6')}>
        <BridgeStat
          label={n2b ? i18n._('{walletName} on {name}', { walletName, name: network.name }) : i18n._('{walletName} on {name}', { walletName, name: route.base.name })}
          value={statBalanceValue}
          unit={statBalanceValue !== '-' && statBalanceValue !== '…' ? sourceSymbol : undefined}
          lead
        />
        <BridgeStat label={i18n._('Bridge fee')} value={statFeeValue} unit={statFeeUnit} />
      </section>

      <main className={cn(SHELL, 'grow pt-2 pb-16')}>
        <div className="grid max-w-[1232px] grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,480px)_minmax(0,1fr)] lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
          {!wallet ? (
            <Empty className="mt-0 border-solid">
              <EmptyHeader>
                <EmptyTitle className="font-bold">{i18n._('No EVM wallet on this browser.')}</EmptyTitle>
                <EmptyDescription>
                  {i18n._('Bridge transfers require an EVM signature from a browser wallet so the Hyperlane relayer can index and deliver them.')}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="flex-row flex-wrap justify-center gap-2">
                <DocLink to="bridgeRelay" size="default" />
                <DocLink
                  to="bridge"
                  size="default"
                  label={i18n._('Video tutorial')}
                  tip={i18n._('Watch bridge video tutorial on docs.numen-network.org')}
                  icon={<Play className="size-3 fill-current text-primary" />}
                />
              </EmptyContent>
            </Empty>
          ) : (
            <Card className="p-4">
              <CardHeader className="pb-1">
                <CardTitle className="text-[15px]">{i18n._('Bridge {symbol}', { symbol: facts.symbol })}</CardTitle>
                <div className="flex flex-wrap items-center gap-1.5 max-[560px]:order-3 max-[560px]:basis-full">
                  <DocLink to={n2b ? 'bridgeToBase' : 'bridgeToNumen'} />
                  <DocLink
                    to="bridge"
                    label={i18n._('Video tutorial')}
                    tip={i18n._('Watch bridge video tutorial on docs.numen-network.org')}
                    icon={<Play className="size-3 fill-current text-primary" />}
                  />
                </div>
                <CardAction>
                  <CardMark>Hyperlane</CardMark>
                </CardAction>
              </CardHeader>

              <CardContent>
                <div className="flex items-center gap-2">
                  <ChainTile
                    role={i18n._('From')}
                    chain={n2b ? 'numen' : 'base'}
                    numenName={network.name}
                    base={route.base}
                  />
                  <Tip text={i18n._('Swap direction')}>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={i18n._('Swap direction')}
                      onClick={swapDirection}
                    >
                      <ArrowLeftRight />
                    </Button>
                  </Tip>
                  <ChainTile
                    role="To"
                    chain={n2b ? 'base' : 'numen'}
                    numenName={network.name}
                    base={route.base}
                  />
                </div>

                <EvmSignerField />

                <Field label={i18n._('Sender')} aside={senderAside}>
                  {!sender ? (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[13.5px] text-dim">{i18n._('Not connected')}</span>
                      <Button
                        type="button"
                        variant="soft"
                        size="xs"
                        disabled={switching}
                        onClick={() => void connect()}
                      >
                        {i18n._('Connect')}
                      </Button>
                    </div>
                  ) : walletAccounts.length > 1 ? (
                    <Select
                      value={sender}
                      onValueChange={setPickedSender}
                      options={walletAccounts.map((address) => ({
                        value: address,
                        label: shorten(address),
                      }))}
                      label={i18n._('Sender')}
                      className={INSIDE}
                    >
                      <WalletIcon wallet={wallet} className="size-4" />
                    </Select>
                  ) : (
                    <div className="flex items-center gap-2 pt-0.5">
                      <WalletIcon wallet={wallet} className="size-4" />
                      <span className="min-w-0 truncate font-mono text-[15px]">
                        {shorten(sender)}
                      </span>
                      {wallets.length === 1 && (
                        <Badge variant="muted" className="ml-auto shrink-0">
                          {wallet.info.name}
                        </Badge>
                      )}
                    </div>
                  )}
                </Field>
                {baseError && <FieldError>{baseError}</FieldError>}

                {n2b ? (
                  <>
                    <Field
                      label={i18n._('Recipient on {name}', { name: route.base.name })}
                      aside={verifyingRecipient ? i18n._('checking…') : undefined}
                      invalid={Boolean(n2bRecipientAlert)}
                    >
                      <InputGroup>
                        <InputGroupInput
                          className="font-mono"
                          aria-label={i18n._('Recipient on {name}', { name: route.base.name })}
                          value={baseRecipient}
                          onChange={(event) => {
                            const next = event.target.value
                            setCustomBaseRecipient(
                              sender !== '' && next.toLowerCase() === sender.toLowerCase()
                                ? null
                                : next,
                            )
                            if (recipientError) setRecipientError('')
                          }}
                          placeholder="0x…"
                          autoComplete="off"
                        />
                        {sender && (
                          <InputGroupAddon>
                            <InputGroupButton
                              onClick={() => {
                                setCustomBaseRecipient(null)
                                setRecipientError('')
                              }}
                            >
                              {i18n._('Self')}
                            </InputGroupButton>
                          </InputGroupAddon>
                        )}
                      </InputGroup>
                    </Field>
                    {n2bRecipientAlert ? (
                      <FieldError>{n2bRecipientAlert}</FieldError>
                    ) : (
                      <p className="mt-1.5 text-[12.5px] text-destructive">
                        {i18n._('Self-custody {name} 0x address only. Exchange deposit addresses will lose funds.', { name: route.base.name })}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <AddressField
                      label={i18n._('Recipient on {name}', { name: network.name })}
                      value={numenRecipient}
                      onChange={(next) => {
                        setCustomNumenRecipient(
                          selfNumenRecipient !== '' &&
                            next.toLowerCase() === selfNumenRecipient.toLowerCase()
                            ? null
                            : next,
                        )
                        if (recipientError) setRecipientError('')
                      }}
                      accounts={b2nAccounts}
                      evm={!acceptsNumen}
                    />
                    {b2nRecipientAlert ? (
                      <FieldError>{b2nRecipientAlert}</FieldError>
                    ) : unactivatedB2nRecipient ? (
                      <p className="mt-1.5 text-[12.5px] text-destructive">
                        {i18n._('This account is not activated yet. Bridged {symbol} must be claimed once it holds {symbol2} for gas. Do not send to an exchange.', { symbol: facts.symbol, symbol2: facts.symbol })}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-[12.5px] text-destructive">
                        {acceptsNumen
                          ? i18n._('Self-custody {name} address only. Exchange deposit addresses will lose funds.', { name: network.name })
                          : i18n._('{name} 0x address only. Do not enter a nu… or exchange address.', { name: network.name })}
                      </p>
                    )}
                  </>
                )}

                <AmountField
                  label={i18n._('Amount')}
                  value={amount}
                  onChange={(next) => {
                    setAmount(next)
                    if (amountError) setAmountError('')
                  }}
                  max={maxSendable}
                  aside={
                    maxSendable !== undefined
                      ? i18n._('max {maxSendable} {sourceSymbol}', { maxSendable: formatAmount(maxSendable, { precision: 4 }), sourceSymbol })
                      : undefined
                  }
                  unit={{ symbol: sourceSymbol, decimals: DECIMALS }}
                />
                <FieldError>{amountError}</FieldError>

                <Card variant="muted" size="sm" className="mt-3">
                  <Facts rows={quoteRows} />
                </Card>
              </CardContent>

              <CardFooter className="pt-2">
                <Button
                  type="button"
                  className="w-full"
                  disabled={
                    busy ||
                    switching ||
                    (n2b &&
                      sender !== '' &&
                      (numenBridgeFee === undefined ||
                        Boolean(derivedProblem) ||
                        verifyingRecipient)) ||
                    (!n2b && sender !== '' && onBase && Boolean(b2nLiveProblem))
                  }
                  onClick={() => void submit()}
                >
                  {(busy || switching || (n2b && sender !== '' && verifyingRecipient)) && <Spinner />}
                  {ctaLabel}
                </Button>
              </CardFooter>
            </Card>
          )}

          <div className="grid gap-4">
            <Card className="p-4">
              <CardHeader>
                <CardTitle className="text-[14px]">{i18n._('Route')}</CardTitle>
                <CardAction>
                  <Badge variant="muted">{route.base.testnet ? i18n._('Testnet') : i18n._('Mainnet')}</Badge>
                </CardAction>
              </CardHeader>
              <CardContent>
                <Facts
                  rows={[
                    {
                      name: i18n._('Numen bridge'),
                      value: (
                        <ContractValue
                          address={route.numenBridge}
                          href={explorerAddress(network, route.numenBridge)}
                          label={i18n._('Numen bridge')}
                        />
                      ),
                    },
                    {
                      name: `${route.base.name} ${baseSymbol}`,
                      value: (
                        <ContractValue
                          address={route.base.token}
                          href={baseToken(route.base)}
                          label={`${route.base.name} ${baseSymbol}`}
                        />
                      ),
                    },
                    { name: i18n._('{name} asset', { name: route.base.name }), value: i18n._('ERC-20 ({value} decimals)', { value: DECIMALS }) },
                    { name: i18n._('Domains'), value: `${route.numenDomain} ↔ ${route.base.domain}` },
                  ]}
                />
              </CardContent>
              {wallet && (
                <CardFooter className="pt-1">
                  <Tip text={i18n._('Add {name} to {name2} to view balance on {name3}', { name: route.base.name, name2: wallet.info.name, name3: route.base.name })}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={switching}
                      onClick={() => void addBase()}
                    >
                      <BaseMark base={route.base} className="size-3.5" />
                      {i18n._('Add {network}', { network: route.base.name })}
                    </Button>
                  </Tip>
                  <Tip
                    text={i18n._('Import {baseSymbol} into {name} so the balance shows on {name3}', { baseSymbol, name: wallet.info.name, name3: route.base.name })}
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={switching}
                      onClick={() => void importBaseToken()}
                    >
                      <WalletIcon wallet={wallet} className="size-3.5" />
                      {i18n._('Import {network} {baseSymbol}', { network: route.base.name, baseSymbol })}
                    </Button>
                  </Tip>
                </CardFooter>
              )}
            </Card>

            <Card className="p-4">
              <CardHeader>
                <CardTitle className="text-[14px]">{i18n._('Session transfers')}</CardTitle>
                {sessionRecords.length > 0 && (
                  <CardAction>
                    <CardMark>{sessionRecords.length}</CardMark>
                  </CardAction>
                )}
              </CardHeader>
              <CardContent>
                {sessionRecords.length === 0 ? (
                  <Empty className="mt-0 border-0 p-4">
                    <EmptyDescription>{i18n._('No bridge transfers in this session.')}</EmptyDescription>
                  </Empty>
                ) : (
                  <ItemGroup variant="outline">
                    {sessionRecords.map((entry, index) => {
                      const toBase = entry.direction === 'n2b'
                      const txHref = toBase
                        ? explorerTx(network, entry.hash)
                        : baseTx(route.base, entry.hash)
                      const dstHref = toBase
                        ? baseTokenHolder(route.base, entry.recipient)
                        : isEvmAddress(entry.recipient)
                          ? explorerAddress(network, entry.recipient)
                          : explorerAccount(network, entry.recipient)
                      return (
                        <Fragment key={entry.id}>
                          {index > 0 && <ItemSeparator />}
                          <Item>
                            <ItemContent>
                              <ItemTitle>
                                {toBase
                                  ? `${network.name} → ${route.base.name}`
                                  : `${route.base.name} → ${network.name}`}{' '}
                                · {formatAmount(entry.amount, { precision: 4, pad: false })}{' '}
                                {facts.symbol}
                              </ItemTitle>
                              <ItemDescription className="font-mono">
                                {i18n._('To {recipient}', { recipient: shorten(entry.recipient) })} · {formatClock(entry.at)}
                              </ItemDescription>
                            </ItemContent>
                            <ItemActions>
                              <Button asChild variant="outline" size="xs">
                                <a href={txHref} target="_blank" rel="noopener">
                                  {i18n._('Tx')}{' '}<ExternalLink className="size-3" />
                                </a>
                              </Button>
                              <Button asChild variant="outline" size="xs">
                                <a href={dstHref} target="_blank" rel="noopener">
                                  {toBase ? route.base.name : network.name}{' '}
                                  <ExternalLink className="size-3" />
                                </a>
                              </Button>
                            </ItemActions>
                          </Item>
                        </Fragment>
                      )
                    })}
                  </ItemGroup>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </>
  )
}
