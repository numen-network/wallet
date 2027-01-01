import { i18n } from '@/i18n'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useChain } from '@/chain/provider'
import { useEvmAddress } from '@/chain/queries'
import type { EvmLayer } from '@/chain/types'
import { useEvmWallets, type EvmWallet } from '@/evm/wallet'
import {
  isEvmAddress,
  isSubstrateAddress,
  mirrorOf,
  reviveAddress,
  toNumenAddress,
} from '@/lib/address'
import { availableBackends } from '@/signing'
import type { WalletAccount } from '@/signing/types'
import type { VaultKey } from '@/signing/vault'
import { useExtensionDiscovery, useExtensionsStore } from './extensions'
import { useAccountsStore } from './store'
import type { Group, MultisigEntry, ProxiedEntry, WatchEntry } from './layout'
import { signsAlone, type Account } from './types'

export interface GroupView {
  group: Group
  accounts: Account[]
}

export class NoExtensionError extends Error {}

interface Declared {
  watch: WatchEntry[]
  multisig: MultisigEntry[]
  proxied: ProxiedEntry[]
}

interface EvmConnected {
  wallet: EvmWallet
  addresses: string[]
}

function merge(
  injected: WalletAccount[],
  evmConnected: EvmConnected[],
  evm: EvmLayer | null,
  keys: VaultKey[],
  declared: Declared,
  names: Record<string, string>,
  hidden: string[],
): Account[] {
  const forgotten = new Set(hidden)
  const merged = new Map<string, Account>()

  for (const account of injected) {
    // The extension is untrusted input, a label or address can be anything
    if (!isSubstrateAddress(account.address)) continue
    const address = toNumenAddress(account.address)
    if (forgotten.has(address)) continue

    merged.set(address, {
      address,
      evmAddress: null,
      evmWallet: null,
      name: names[address] ?? account.label,
      source: 'extension',
      multisig: null,
      proxied: null,
      // Carry the Numen form through to signing, so the address a fee is quoted
      // for is the address the transfer leaves from
      signing: { ...account, address },
    })
  }

  if (evm) {
    const watchNames = new Map(
      declared.watch.map((entry) => [
        entry.evmAddress ? mirrorOf(entry.evmAddress, evm) : entry.address,
        entry.name,
      ]),
    )
    for (const { wallet, addresses } of evmConnected) {
      const valid = addresses.filter(isEvmAddress)
      valid.forEach((h160, index) => {
        const address = mirrorOf(h160, evm)
        if (forgotten.has(address) || merged.has(address)) return
        const label = valid.length === 1 ? wallet.info.name : `${wallet.info.name} ${index + 1}`
        merged.set(address, {
          address,
          evmAddress: h160,
          evmWallet: wallet.info.rdns,
          name: names[address] ?? watchNames.get(address) ?? label,
          source: 'evm',
          signing: null,
          multisig: null,
          proxied: null,
        })
      })
    }
  }

  // Locked until a password unlocks it for one transfer, hence no signing bundle
  for (const key of keys) {
    if (forgotten.has(key.address) || merged.has(key.address)) continue
    merged.set(key.address, {
      address: key.address,
      evmAddress: null,
      evmWallet: null,
      name: names[key.address] ?? key.name,
      source: 'keystore',
      signing: null,
      multisig: null,
      proxied: null,
    })
  }

  // Declared accounts hold no key of their own, so a signer already found wins
  const declare = (
    entry: { address: string; name: string },
    source: Account['source'],
    extra: Pick<Account, 'multisig' | 'proxied'> = { multisig: null, proxied: null },
  ) => {
    if (forgotten.has(entry.address) || merged.has(entry.address)) return
    merged.set(entry.address, {
      address: entry.address,
      evmAddress: null,
      evmWallet: null,
      name: names[entry.address] ?? entry.name,
      source,
      signing: null,
      ...extra,
    })
  }

  for (const entry of declared.multisig) {
    declare(entry, 'multisig', {
      multisig: { threshold: entry.threshold, signatories: entry.signatories, mine: [] },
      proxied: null,
    })
  }
  for (const entry of declared.proxied) {
    declare(entry, 'proxied', { multisig: null, proxied: { proxy: entry.proxy } })
  }

  for (const entry of declared.watch) {
    if (forgotten.has(entry.address) || merged.has(entry.address)) continue

    merged.set(entry.address, {
      address: entry.address,
      evmAddress: entry.evmAddress,
      evmWallet: null,
      name: names[entry.address] ?? entry.name,
      source: 'watch',
      signing: null,
      multisig: null,
      proxied: null,
    })
  }

  // Which signatories are in here is only knowable once everything is, so a
  // multisig learns what it can sign for after the rest have been collected
  const own = new Set(
    [...merged.values()].filter(signsAlone).map((account) => account.address),
  )
  for (const account of merged.values()) {
    if (account.multisig) {
      account.multisig.mine = account.multisig.signatories.filter((entry) => own.has(entry))
    }
    // A proxy the wallet has since forgotten leaves nothing able to act
    if (account.proxied && !own.has(account.proxied.proxy)) account.proxied = null
  }

  return [...merged.values()]
}

export function useAccounts(evm: EvmLayer | null = 'frontier') {
  useExtensionDiscovery()
  const layout = useAccountsStore((s) => s.layout)
  const keys = useAccountsStore((s) => s.keys)
  const reconcile = useAccountsStore((s) => s.reconcile)
  const rekey = useAccountsStore((s) => s.rekey)
  const setExtensionConnected = useAccountsStore((s) => s.setExtensionConnected)
  const addSubstrateExtension = useAccountsStore((s) => s.addSubstrateExtension)
  const removeSubstrateExtension = useAccountsStore((s) => s.removeSubstrateExtension)
  const addEvmWallet = useAccountsStore((s) => s.addEvmWallet)
  const unhideAccounts = useAccountsStore((s) => s.unhideAccounts)
  const evmWallets = useEvmWallets()
  const substrateById = useExtensionsStore((s) => s.substrateById)
  const evmByRdns = useExtensionsStore((s) => s.evmByRdns)
  const setSubstrateAccounts = useExtensionsStore((s) => s.setSubstrateAccounts)
  const connectEvmSession = useExtensionsStore((s) => s.connectEvm)

  const connectExtension = useCallback(
    async (id?: string) => {
      const backends = await availableBackends()
      const targets = id ? backends.filter((backend) => backend.id === id) : backends
      if (!targets.length) throw new NoExtensionError(i18n._('No signing extension found'))

      const results = await Promise.all(
        targets.map(async (backend) => ({ id: backend.id, accounts: await backend.connect() })),
      )
      for (const { id: backendId, accounts } of results) {
        setSubstrateAccounts(backendId, accounts)
        if (accounts.length > 0) addSubstrateExtension(backendId)
      }
      if (!id) setExtensionConnected(false)
      return results.reduce((sum, entry) => sum + entry.accounts.length, 0)
    },
    [addSubstrateExtension, setExtensionConnected, setSubstrateAccounts],
  )

  const connectEvmWallet = useCallback(
    async (wallet: EvmWallet) => {
      const found = await connectEvmSession(wallet)
      if (found.length > 0) {
        addEvmWallet(wallet.info.rdns)
        unhideAccounts(
          found.flatMap((h160) => [mirrorOf(h160, 'frontier'), mirrorOf(h160, 'revive')]),
        )
      }
      return found.length
    },
    [addEvmWallet, connectEvmSession, unhideAccounts],
  )

  // Authorisation survives a reload, so a returning user gets their accounts back
  const resumed = useRef(false)
  useEffect(() => {
    if (resumed.current) return
    resumed.current = true
    const { substrateExtensions, extensionConnected } = useAccountsStore.getState().layout
    if (substrateExtensions.length === 0 && extensionConnected) {
      void connectExtension().catch(() => setExtensionConnected(false))
      return
    }
    if (substrateExtensions.length === 0) return

    void availableBackends().then((backends) => {
      for (const id of substrateExtensions) {
        const target = backends.find((backend) => backend.id === id)
        if (!target) continue
        void target.connect().then(
          (accounts) => setSubstrateAccounts(id, accounts),
          () => removeSubstrateExtension(id),
        )
      }
    })
  }, [connectExtension, setExtensionConnected, removeSubstrateExtension, setSubstrateAccounts])

  const boardInjected = useMemo(
    () => layout.substrateExtensions.flatMap((id) => substrateById[id] ?? []),
    [layout.substrateExtensions, substrateById],
  )

  const boardEvmConnected = useMemo<EvmConnected[]>(
    () =>
      evmWallets.flatMap((wallet) => {
        if (!layout.evmWallets.includes(wallet.info.rdns)) return []
        const addresses = evmByRdns[wallet.info.rdns]
        return addresses?.length ? [{ wallet, addresses }] : []
      }),
    [evmWallets, layout.evmWallets, evmByRdns],
  )

  const sessionInjected = useMemo(
    () =>
      Object.entries(substrateById).flatMap(([id, list]) =>
        layout.substrateExtensions.includes(id) ? [] : list,
      ),
    [layout.substrateExtensions, substrateById],
  )

  const sessionEvmConnected = useMemo<EvmConnected[]>(
    () =>
      evmWallets.flatMap((wallet) => {
        if (layout.evmWallets.includes(wallet.info.rdns)) return []
        const addresses = evmByRdns[wallet.info.rdns]
        return addresses?.length ? [{ wallet, addresses }] : []
      }),
    [evmWallets, layout.evmWallets, evmByRdns],
  )

  const liveEvmH160s = useMemo(
    () => boardEvmConnected.flatMap((entry) => entry.addresses.filter(isEvmAddress)),
    [boardEvmConnected],
  )

  const declared = useMemo(
    () => ({ watch: layout.watch, multisig: layout.multisig, proxied: layout.proxied }),
    [layout.watch, layout.multisig, layout.proxied],
  )

  const accounts = useMemo(
    () => merge(boardInjected, boardEvmConnected, evm, keys, declared, layout.names, layout.hidden),
    [boardInjected, boardEvmConnected, evm, keys, declared, layout.names, layout.hidden],
  )

  const signingAccounts = useMemo(() => {
    if (sessionInjected.length === 0 && sessionEvmConnected.length === 0) return accounts
    const sessionAddresses = new Set<string>()
    for (const account of sessionInjected) {
      if (isSubstrateAddress(account.address)) sessionAddresses.add(toNumenAddress(account.address))
    }
    if (evm) {
      for (const { addresses } of sessionEvmConnected) {
        for (const h160 of addresses) {
          if (isEvmAddress(h160)) sessionAddresses.add(mirrorOf(h160, evm))
        }
      }
    }
    const hidden = layout.hidden.filter((address) => !sessionAddresses.has(address))
    return merge(
      [...boardInjected, ...sessionInjected],
      [...boardEvmConnected, ...sessionEvmConnected],
      evm,
      keys,
      declared,
      layout.names,
      hidden,
    )
  }, [
    accounts,
    boardInjected,
    sessionInjected,
    boardEvmConnected,
    sessionEvmConnected,
    evm,
    keys,
    declared,
    layout.names,
    layout.hidden,
  ])

  // Rekey before reconcile so an EVM layer upgrade moves existing cards in place
  useEffect(() => {
    if (evm) {
      rekey(evm, liveEvmH160s)
      const after = useAccountsStore.getState().layout
      if (after.watch !== layout.watch || after.hidden !== layout.hidden) return
    }
    reconcile(accounts.map((a) => a.address))
  }, [evm, layout.watch, layout.hidden, liveEvmH160s, accounts, rekey, reconcile])

  const byAddress = useMemo(
    () => new Map(accounts.map((account) => [account.address, account])),
    [accounts],
  )

  const groups = useMemo<GroupView[]>(
    () =>
      layout.groups.map((group) => ({
        group,
        accounts: group.accounts
          .map((address) => byAddress.get(address))
          .filter((account): account is Account => account !== undefined),
      })),
    [layout.groups, byAddress],
  )

  return { accounts, signingAccounts, byAddress, groups, connectExtension, connectEvmWallet }
}

/**
 * The H160 an account answers to. An EVM account has its own, and a Numen
 * account has one once the chain maps it back. Undefined until the chain
 * answers.
 */
function useEvmAddressOf(account: Account | undefined): string | null | undefined {
  const { data: mapped } = useEvmAddress(!account || account.evmAddress ? null : account.address)
  return account?.evmAddress ?? mapped
}

/**
 * The H160 to show for an account. pallet-revive derives one for a Numen
 * account before the chain maps it back. What reaches it meanwhile waits for a
 * claim, so it comes with `mapped` false.
 */
export function useShownEvmAddress(account: Account | undefined): {
  address: string | null | undefined
  mapped: boolean
} {
  const { evm } = useChain()
  const address = useEvmAddressOf(account)
  if (account && address === null && evm === 'revive') {
    return { address: reviveAddress(account.address), mapped: false }
  }
  return { address, mapped: true }
}

/**
 * Every account here that a token can be sent to. Under pallet-revive each
 * Numen account appears under its own nu… address and resolves to its derived
 * H160 when the call goes out, keeping derived 0x strings off the form.
 */
export function useEvmRecipients(
  accounts: Account[],
): { address: string; h160: string; name: string }[] {
  const { evm } = useChain()
  return useMemo(
    () =>
      accounts.flatMap((account) => {
        if (account.evmAddress) {
          return [{ address: account.evmAddress, h160: account.evmAddress, name: account.name }]
        }
        if (evm === 'revive') {
          return [{ address: account.address, h160: reviveAddress(account.address), name: account.name }]
        }
        return []
      }),
    [accounts, evm],
  )
}
