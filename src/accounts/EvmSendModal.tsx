import { i18n } from '@/i18n'
import { useEffect, useState } from 'react'
import { useChain } from '@/chain/provider'
import { useBalances, useEvmAccount, useFacts } from '@/chain/queries'
import { payableOf, totalOf, type Holding } from '@/chain/types'
import {
  evmAccounts,
  evmErrorMessage,
  sendToken,
  useEvmWallets,
  wasRejected,
  withdrawFee,
  withdrawToSubstrate,
} from '@/evm/wallet'
import { cn } from '@/lib/cn'
import { publicKeyOf } from '@/lib/address'
import { amountProblem, formatAmount, parseAmount } from '@/lib/balance'
import { LEDE, Modal } from '@/ui/Modal'
import { FieldError, NOTE } from '@/components/ui/field'
import { toast, toastProblem } from '@/ui/Toast'
import { AddressField } from './AddressField'
import { AmountField } from './AmountField'
import { COIN, TokenField, tokenReaches, TokenRecipientField, tokenTarget } from './TokenFields'
import { useHoldings } from './tokens'
import type { Account } from './types'

const NONE: Holding[] = []

/**
 * An EVM address spends from a substrate account derived from it, and nobody
 * holds a key to that account. So whatever leaves it is a call the EVM
 * side signs, and a browser wallet is what signs it. Numen Wallet only writes
 * the call down. The coin goes back to a Numen account and a token to another H160.
 */
export function EvmSendModal({
  source,
  walletRdns,
  accounts,
  initial,
  onClose,
}: {
  /** The EVM address the money leaves. */
  source: string
  /** EIP-6963 rdns of the wallet this EVM account came from. */
  walletRdns: string
  accounts: Account[]
  /** The holding the dialog opens with. Without one it opens on the coin. */
  initial?: Holding | undefined
  onClose: () => void
}) {
  const { evm, network } = useChain()
  const { data: facts } = useFacts()
  const wallets = useEvmWallets()
  const wallet = wallets.find((each) => each.info.rdns === walletRdns) ?? null
  // Until the chain answers, the holding the dialog opened with stands in for it
  const holdings = useHoldings(source) ?? (initial ? [initial] : NONE)
  const [held, setHeld] = useState<string[]>([])
  const [picked, setPicked] = useState(initial?.token.address ?? COIN)
  const [to, setTo] = useState('')
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [fee, setFee] = useState<bigint | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setHeld([])
    setError('')
    if (!wallet) return
    let active = true
    evmAccounts(wallet).then(
      (list) => {
        if (active) setHeld(list)
      },
      () => {
        if (active) setError(i18n._('{name} would not say which accounts it holds', { name: wallet.info.name }))
      },
    )
    return () => {
      active = false
    }
  }, [wallet])

  const token = holdings.find((entry) => entry.token.address === picked)
  // The EVM address and the account it spends from are one balance, so Numen
  // Wallet can read what is there without asking the signer
  const { data: mirror } = useEvmAccount(source)
  const balances = useBalances(mirror ? [mirror] : [])
  const balance = mirror ? balances[mirror] : undefined
  const there = balance ? totalOf(balance) : 0n
  // Withdraw preserves the existential deposit, so only the payable part can leave
  const movable = balance && facts ? payableOf(balance, facts.existentialDeposit) : 0n
  // An H160 added to the wallet is stored as the account it spends from, so the
  // two ends can name the same place. Sending there costs gas and moves nothing
  const itself = mirror === to
  const resolvedRecipient = tokenTarget(recipient, evm)
  const ready = token ? tokenReaches(source, token.token.address, recipient, evm) : to !== '' && !itself
  // The signature comes from the EVM wallet, so an address it has not been let
  // into is one nothing here can spend from
  const signable = held.some((entry) => entry.toLowerCase() === source.toLowerCase())
  // Gas is taken from the balance being moved, so the most that can go is what
  // is left after it. A MAX that spends the lot is a transfer that always fails
  const sendable = fee !== null && movable > fee ? movable - fee : 0n

  useEffect(() => {
    setFee(null)
    // Nothing to price when the call is never going out
    if (!to || itself || !facts || !wallet) return
    let active = true
    withdrawFee(wallet, network, facts, source, publicKeyOf(to)).then(
      (quoted) => {
        if (active) setFee(quoted)
      },
      () => {
        if (active) setFee(null)
      },
    )
    return () => {
      active = false
    }
  }, [wallet, network, source, itself, to, facts])

  const send = () => {
    setError('')

    const decimals = token?.token.decimals
    const problem = amountProblem(amount, 1n, decimals)
    if (problem) {
      setError(problem)
      return false
    }
    const planck = parseAmount(amount, decimals)
    if (planck > (token?.balance ?? movable)) {
      setError(i18n._('More than that address can send'))
      return false
    }
    if (!facts || !wallet) return false
    if (token && !resolvedRecipient) return false

    setBusy(true)
    const sending = token
      ? sendToken(wallet, network, facts, source, token.token.address, resolvedRecipient!, planck)
      : withdrawToSubstrate(wallet, network, facts, source, publicKeyOf(to), planck)
    sending.then(
      () => {
        toast(i18n._('{name} is sending it', { name: wallet.info.name }))
        onClose()
      },
      (problem: unknown) => {
        setBusy(false)
        if (wasRejected(problem)) return
        toastProblem(evmErrorMessage(problem, i18n._('{name} turned it down', { name: wallet.info.name })))
      },
    )
    return false
  }

  if (!wallet) {
    return (
      <Modal
        title={i18n._('Send from EVM')}
        doc={initial ? 'sendTokenEvm' : 'sendEvm'}
        submitLabel={i18n._('Done')}
        cancelLabel={null}
        onClose={onClose}
      >
        <p className={LEDE}>
          {i18n._('No EVM wallet on this browser. The key to the EVM address lives in one, so nothing here can move those funds without it.')}
        </p>
      </Modal>
    )
  }

  return (
    <Modal
      title={i18n._('Send from EVM')}
      doc={token ? 'sendTokenEvm' : 'sendEvm'}
      submitLabel={i18n._('Ask {name}', { name: wallet.info.name })}
      busy={busy}
      disabled={!signable || !ready || !facts}
      onClose={onClose}
      onSubmit={send}
    >
      {/* The EVM wallet holds this address, not Numen Wallet */}
      <AddressField
        label={i18n._('From')}
        value={source}
        onChange={() => {}}
        accounts={[]}
        aside={i18n._('holds {there} {value2}', { there: formatAmount(there, { precision: 4 }), value2: facts?.symbol ?? '' })}
        readOnly
      />
      {held.length > 0 && !signable && (
        <p className="mt-1.5 text-[12.5px] text-destructive">
          {i18n._('{name} has not been let into this address, so nothing here can move what sits there', { name: wallet.info.name })}
        </p>
      )}

      <TokenField
        holdings={holdings}
        picked={picked}
        onPick={setPicked}
        coin={{ symbol: facts?.symbol ?? '', held: formatAmount(there, { precision: 4 }) }}
      />

      {token ? (
        <TokenRecipientField
          source={source}
          token={token.token.address}
          accounts={accounts}
          value={recipient}
          onChange={setRecipient}
        />
      ) : (
        <>
          <AddressField label={i18n._('Into')} value={to} onChange={setTo} accounts={accounts} readOnly />
          {itself && (
            <p className="mt-1.5 text-[12.5px] text-destructive">
              {i18n._('This account is that EVM address, so its balance is already here')}
            </p>
          )}
        </>
      )}

      <AmountField
        label={i18n._('Amount')}
        value={amount}
        onChange={setAmount}
        max={token?.balance ?? sendable}
        unit={token?.token}
      />
      <FieldError>{error}</FieldError>

      {!token && fee !== null && (
        <p className={cn('mt-2.5', NOTE)}>
          {i18n._('MAX keeps {amount} {symbol} back for gas.', { amount: formatAmount(fee, { precision: 6 }), symbol: facts?.symbol ?? '' })}
        </p>
      )}
    </Modal>
  )
}
