import { i18n } from '@/i18n'
import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import {
  connectedAccounts,
  evmAccounts,
  pickEvmWallet,
  useEvmWallets,
  type EvmWallet,
} from '@/evm/wallet'
import { isEvmAddress } from '@/lib/address'
import { availableBackends, type SignerBackend, type WalletAccount } from '@/signing'

export type ExtensionChoice =
  | {
      id: string
      kind: 'substrate'
      label: string
      backend: SignerBackend
      iconWallet?: EvmWallet | undefined
    }
  | { id: string; kind: 'evm'; label: string; wallet: EvmWallet }

interface ExtensionsState {
  substrateBackends: SignerBackend[]
  substrateById: Record<string, WalletAccount[]>
  evmByRdns: Record<string, string[]>

  refreshSubstrate: () => Promise<SignerBackend[]>
  setSubstrateAccounts: (id: string, accounts: WalletAccount[]) => void
  setEvmAccounts: (rdns: string, addresses: string[]) => void
  connectSubstrate: (id: string) => Promise<WalletAccount[]>
  connectEvm: (wallet: EvmWallet) => Promise<string[]>
  reset: () => void
}

function sameBackends(current: SignerBackend[], next: SignerBackend[]): boolean {
  return current.length === next.length && current.every((entry, at) => entry.id === next[at]?.id)
}

function sameStrings(current: string[] | undefined, next: string[]): boolean {
  return Boolean(current) && current!.length === next.length && current!.every((entry, at) => entry === next[at])
}

/**
 * Tab-scoped browser extension connections shared across Accounts, Sign/Verify,
 * Governance, and Bridge. Nothing here writes to localStorage, so connecting
 * an extension inside a dialog never adds cards to the Accounts board.
 */
export const useExtensionsStore = create<ExtensionsState>((set, get) => ({
  substrateBackends: [],
  substrateById: {},
  evmByRdns: {},

  refreshSubstrate: async () => {
    const backends = await availableBackends()
    if (!sameBackends(get().substrateBackends, backends)) {
      set({ substrateBackends: backends })
    }
    return backends
  },

  setSubstrateAccounts: (id, accounts) =>
    set((state) => ({
      substrateById: { ...state.substrateById, [id]: accounts },
    })),

  setEvmAccounts: (rdns, addresses) => {
    const valid = addresses.filter(isEvmAddress)
    if (sameStrings(get().evmByRdns[rdns], valid)) return
    set((state) => ({
      evmByRdns: { ...state.evmByRdns, [rdns]: valid },
    }))
  },

  connectSubstrate: async (id) => {
    const backends = await get().refreshSubstrate()
    const target = backends.find((entry) => entry.id === id)
    if (!target) throw new Error(i18n._('That signing extension is no longer available'))
    const accounts = await target.connect()
    get().setSubstrateAccounts(id, accounts)
    return accounts
  },

  connectEvm: async (wallet) => {
    const found = (await evmAccounts(wallet)).filter(isEvmAddress)
    get().setEvmAccounts(wallet.info.rdns, found)
    if (found.length > 0) pickEvmWallet(wallet)
    return found
  },

  reset: () => set({ substrateBackends: [], substrateById: {}, evmByRdns: {} }),
}))

/**
 * Discovers injected Substrate extensions and keeps announced EIP-6963 EVM
 * wallets synced via silent `eth_accounts` and `accountsChanged` without
 * opening any browser prompt.
 */
export function useExtensionDiscovery(): void {
  const evmWallets = useEvmWallets()
  const refreshSubstrate = useExtensionsStore((s) => s.refreshSubstrate)
  const setEvmAccounts = useExtensionsStore((s) => s.setEvmAccounts)

  useEffect(() => {
    void refreshSubstrate().catch(() => {})
    const onLoad = () => void refreshSubstrate().catch(() => {})
    window.addEventListener('load', onLoad, { once: true })
    // Some Substrate extensions inject window.injectedWeb3 a tick after mount
    const timer = window.setTimeout(() => void refreshSubstrate().catch(() => {}), 300)
    return () => {
      window.removeEventListener('load', onLoad)
      window.clearTimeout(timer)
    }
  }, [refreshSubstrate])

  useEffect(() => {
    if (evmWallets.length === 0) return
    let active = true
    const cleanups: Array<() => void> = []

    for (const wallet of evmWallets) {
      const { rdns } = wallet.info
      connectedAccounts(wallet).then(
        (list) => {
          if (active) setEvmAccounts(rdns, list)
        },
        () => {},
      )

      const onAccountsChanged = (next: unknown) => {
        if (!active || !Array.isArray(next)) return
        setEvmAccounts(rdns, next as string[])
      }
      wallet.provider.on?.('accountsChanged', onAccountsChanged)
      cleanups.push(() => wallet.provider.removeListener?.('accountsChanged', onAccountsChanged))
    }

    return () => {
      active = false
      for (const stop of cleanups) stop()
    }
  }, [evmWallets, setEvmAccounts])
}

export function extensionChoicesOf(
  substrateBackends: readonly SignerBackend[],
  evmWallets: readonly EvmWallet[],
  options: { allowEvm?: boolean } = {},
): ExtensionChoice[] {
  const { allowEvm = true } = options
  return [
    ...substrateBackends.map((backend) => ({
      id: `substrate:${backend.id}`,
      kind: 'substrate' as const,
      label: backend.label,
      backend,
      iconWallet: evmWallets.find(
        (wallet) => wallet.info.name.toLowerCase() === backend.label.toLowerCase(),
      ),
    })),
    ...(allowEvm
      ? evmWallets.map((wallet) => ({
          id: `evm:${wallet.info.rdns}`,
          kind: 'evm' as const,
          label: wallet.info.name,
          wallet,
        }))
      : []),
  ]
}

/** Browser extensions detected right now that have not shared accounts in this session yet. */
export function useUnconnectedExtensions(allowEvm = true): ExtensionChoice[] {
  const substrateBackends = useExtensionsStore((s) => s.substrateBackends)
  const substrateById = useExtensionsStore((s) => s.substrateById)
  const evmByRdns = useExtensionsStore((s) => s.evmByRdns)
  const evmWallets = useEvmWallets()

  return useMemo(() => {
    const unconnectedSubstrate = substrateBackends.filter(
      (backend) => (substrateById[backend.id]?.length ?? 0) === 0,
    )
    const unconnectedEvm = allowEvm
      ? evmWallets.filter((wallet) => (evmByRdns[wallet.info.rdns]?.length ?? 0) === 0)
      : []
    return extensionChoicesOf(unconnectedSubstrate, unconnectedEvm, { allowEvm })
  }, [substrateBackends, substrateById, evmByRdns, evmWallets, allowEvm])
}
