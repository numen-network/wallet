import { i18n } from '@/i18n'
import { useState, type ReactNode } from 'react'
import { SignerField, through, Unsent, useSend } from '@/accounts/Authorize'
import { SignerPicker } from '@/accounts/SignerPicker'
import { canEvmDispatch, canSend, needsPassword, signersFor, type Account } from '@/accounts/types'
import { useFacts } from '@/chain/queries'
import type { Operation } from '@/chain/types'
import { useEvmWallets } from '@/evm/wallet'

/** A non-empty list of accounts, used by multi-account checklists that always keep one ticked. */
export type Voters = [Account, ...Account[]]

export const connectToSign = () => i18n._('Connect an extension to sign')

export function voters(
  accounts: readonly Account[],
  allow: (account: Account) => boolean = canSend,
): Account[] {
  return accounts.filter(allow)
}

/** Accounts that can act directly or through the EVM dispatch precompile. */
export function useDispatchVoters(accounts: readonly Account[]): Account[] {
  const { data: facts } = useFacts()
  const evmWallets = useEvmWallets()
  return voters(
    accounts,
    (account) => canSend(account) || canEvmDispatch(account, facts?.dispatchPrecompile, evmWallets),
  )
}

/**
 * The account a dialog acts as, and whoever signs for it. Governance is about a
 * referendum rather than about an account, so the account is picked inside the
 * dialog and may start unset until a browser extension is connected inline.
 */
export function useVoter(accounts: readonly Account[], address: string) {
  const account = accounts.find((entry) => entry.address === address) ?? accounts[0]
  const signers = account ? signersFor(account, accounts) : []
  const bench = account && (account.multisig || account.proxied) ? signers : []
  const [signing, setSigning] = useState(bench[0]?.address ?? account?.address ?? '')
  const signer = bench.find((entry) => entry.address === signing) ?? bench[0] ?? account
  const send = useSend()

  return {
    account,
    signer,
    bench,
    choose: setSigning,
    /** The call as the signer makes it, which is what a fee is quoted on. */
    wrap: (call: Operation) => (account && signer ? through(account, signer, call) : call),
    submit: (call: Operation, password: string) => {
      if (!account || !signer) {
        return Promise.reject(new Unsent(connectToSign(), { address: '', operation: call }))
      }
      return send(signer, through(account, signer, call), password)
    },
    /** The password belongs to whoever signs, which is rarely the account. */
    needsPassword: signer ? needsPassword(signer) : false,
  }
}

export type Voter = ReturnType<typeof useVoter>

/** Both pickers, since a multisig needs a signatory before it can act. */
export function VoterField({
  accounts,
  voter,
  onChange,
  label = i18n._('Voting as'),
  aside,
  allowEvm = true,
}: {
  accounts: readonly Account[]
  voter: Voter
  onChange: (address: string) => void
  label?: string
  aside?: ReactNode
  allowEvm?: boolean
}) {
  const { data: facts } = useFacts()
  const evmAllowed = allowEvm && Boolean(facts?.dispatchPrecompile)

  return (
    <>
      <SignerPicker
        label={label}
        value={voter.account?.address ?? ''}
        onChange={onChange}
        accounts={accounts}
        aside={aside}
        allowEvm={evmAllowed}
      />
      {voter.account && voter.signer && (
        <SignerField
          account={voter.account}
          signer={voter.signer}
          bench={voter.bench}
          onChange={voter.choose}
        />
      )}
    </>
  )
}
