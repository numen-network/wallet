import { i18n } from '@/i18n'
import type { WalletAccount } from '@/signing/types'

export type AccountSource = 'extension' | 'evm' | 'keystore' | 'multisig' | 'proxied' | 'watch'

export const CANNOT_SEND: Partial<Record<AccountSource, string>> = {
  get multisig() { return i18n._('No signatory of this multisig is in this wallet') },
  get proxied() { return i18n._('The account it acts through is not in this wallet') },
  get watch() { return i18n._('Watch only account') },
}

/**
 * One card in the wallet. `address` is always Numen SS58 and doubles as the id
 * the layout keys on, so an account keeps its group no matter which prefix the
 * extension handed it over in.
 *
 * `evmAddress` is set only for accounts that arrived as an H160. `evmWallet`
 * holds the EIP-6963 rdns when that H160 was connected from a browser wallet.
 */
export interface Account {
  address: string
  evmAddress: string | null
  evmWallet: string | null
  name: string
  source: AccountSource
  /**
   * Ready to sign right now. A local key is null until its password unlocks it
   * for one transfer, which is not the same thing as having no key at all.
   */
  signing: WalletAccount | null
  /**
   * Set for a multisig, since every call it makes has to name the whole set.
   * `mine` is the part of that set this wallet could put a signature from.
   */
  multisig: { threshold: number; signatories: string[]; mine: string[] } | null
  /** Set for a proxied account, naming the account here that may act for it. */
  proxied: { proxy: string } | null
}

/** Only an account whose key this wallet holds has a password to ask for. */
export function needsPassword(account: Account): boolean {
  return account.source === 'keystore'
}

/**
 * Money leaves a multisig once enough signatories sign and a proxied account
 * through whoever it named, so both need somebody here able to put the call
 * together. Neither signs for itself.
 */
export function canSend(account: Account): boolean {
  if (account.source === 'multisig') return (account.multisig?.mine.length ?? 0) > 0
  if (account.source === 'proxied') return account.proxied !== null
  return signsAlone(account)
}

/**
 * Puts its own name to a call, rather than gathering signatures or acting
 * through somebody else. Most dialogs ask for one, since wrapping a call for a
 * multisig is work each of them has to do for itself.
 */
export function signsAlone(account: Account): boolean {
  return account.source === 'extension' || account.source === 'keystore'
}

/**
 * Connected from an EVM browser wallet currently announced to the page.
 * Off-chain message signing works regardless of the active EVM layer.
 */
export function canEvmSignMessage(
  account: Account,
  evmWallets: readonly { info: { rdns: string } }[],
): boolean {
  return (
    account.source === 'evm' &&
    Boolean(account.evmAddress) &&
    Boolean(account.evmWallet && evmWallets.some((wallet) => wallet.info.rdns === account.evmWallet))
  )
}

/**
 * Connected from an EVM browser wallet on a chain that mounts the whitelisted
 * call dispatcher, with that wallet currently announced to the page.
 */
export function canEvmDispatch(
  account: Account,
  dispatchPrecompile: string | null | undefined,
  evmWallets: readonly { info: { rdns: string } }[],
): boolean {
  return Boolean(dispatchPrecompile) && canEvmSignMessage(account, evmWallets)
}

/**
 * Who here can put a call together for this account. A multisig wants one of
 * its signatories and a proxied account the proxy it named. An account that
 * signs for itself wants nobody, so it gets nobody.
 */
export function signersFor(account: Account, accounts: readonly Account[]): Account[] {
  return accounts.filter((entry) =>
    account.proxied
      ? entry.address === account.proxied.proxy
      : (account.multisig?.mine ?? []).includes(entry.address),
  )
}
