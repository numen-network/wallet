import { i18n } from '@/i18n'
import type { Account } from '@/accounts/types'
import { CallModal, useCall } from '@/accounts/Authorize'
import { refundsSubmission, type NotedPreimage, type Settled, type Spend } from '@/chain/governance'
import { useSymbol } from '@/chain/queries'
import { batched, type Operation } from '@/chain/types'
import { formatAmount } from '@/lib/balance'
import type { DocKey } from '@/lib/docs'
import { LEDE } from '@/ui/Modal'
import { useField } from '@/ui/reopen'
import { connectToSign, useVoter, VoterField } from './Voter'

/**
 * The whole of a list in one signature. Both of these stand next to a board
 * where every card carries the same button, and pressing it a card at a time is
 * the chore they take away.
 */

interface Plan {
  calls: Operation[]
  /** What the chain hands over, which is the number worth saying out loud. */
  worth: bigint
  says: string
}

/**
 * The plan is a function of whoever signs, since some of these calls are only
 * the depositor's to make and the list has to say so as the picker moves.
 */
function Sweep({
  title,
  doc,
  plan,
  accounts,
  allowEvm = true,
  onClose,
}: {
  title: string
  doc: DocKey
  plan: (signer: Account | undefined) => Plan
  accounts: readonly Account[]
  allowEvm?: boolean
  onClose: () => void
}) {
  const symbol = useSymbol()
  const [address, setAddress] = useField(
    'address',
    (accounts.find((account) => plan(account).calls.length > 0) ?? accounts[0])?.address ?? '',
  )
  const call = useCall(onClose)

  const voter = useVoter(accounts, address)
  const { calls, worth, says } = plan(voter.account)
  const operation = batched(calls)

  return (
    <CallModal
      title={title}
      doc={doc}
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      disabled={!voter.account || calls.length === 0}
      footNote={
        !voter.account
          ? connectToSign()
          : i18n._('{worth} {symbol} over {count, plural, =1 {1 call} other {{count} calls}}', { worth: formatAmount(worth, { precision: 0 }), symbol, count: calls.length })
      }
      from={voter.signer?.address ?? ''}
      needsPassword={voter.needsPassword}
      operation={voter.account && calls.length > 0 ? voter.wrap(operation) : null}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={() => call.run(voter.submit(operation, call.password))}
    >
      <p className={LEDE}>{says}</p>

      <VoterField accounts={accounts} voter={voter} onChange={setAddress} allowEvm={allowEvm} />
    </CallModal>
  )
}

/** Every spend whose window is open, which anybody may claim for whoever is owed it. */
export function ClaimAllModal({
  spends,
  accounts,
  onClose,
}: {
  spends: Spend[]
  accounts: readonly Account[]
  onClose: () => void
}) {
  return (
    <Sweep
      title={i18n._('Claim every ready spend')}
      doc="claimSpend"
      accounts={accounts}
      onClose={onClose}
      plan={() => ({
        calls: spends.map((spend) => ({ kind: 'payout', spend: spend.index })),
        worth: spends.reduce((sum, spend) => sum + spend.amount, 0n),
        says: i18n._('The treasury has booked {count, plural, =1 {1 payment} other {{count} payments}} nobody has claimed yet. Anybody may claim one and the money still goes only where the referendum sent it, so this costs whoever signs the fee and nothing else.', { count: spends.length }),
      })}
    />
  )
}

/**
 * Every deposit the chain is still holding over a referendum that is finished.
 * A refund goes back to whoever put it down whoever asks for it, but a preimage
 * is only its own noter's to clear, so that half of the list follows the signer.
 */
export function ReturnAllModal({
  settled,
  preimages,
  accounts,
  onClose,
}: {
  settled: Settled[]
  preimages: NotedPreimage[]
  accounts: readonly Account[]
  onClose: () => void
}) {
  const refunds: Operation[] = settled.flatMap((entry) => [
    ...(entry.decision ? [{ kind: 'refundDecision' as const, poll: entry.index }] : []),
    ...(entry.submission && refundsSubmission(entry)
      ? [{ kind: 'refundSubmission' as const, poll: entry.index }]
      : []),
  ])

  const owed = settled.reduce(
    (sum, entry) =>
      sum +
      (entry.decision?.amount ?? 0n) +
      (entry.submission && refundsSubmission(entry) ? entry.submission.amount : 0n),
    0n,
  )

  return (
    <Sweep
      title={i18n._('Return every deposit')}
      doc="reclaimDeposits"
      accounts={accounts}
      allowEvm={settled.length > 0}
      onClose={onClose}
      plan={(signer) => {
        const mine =
          !signer || signer.source === 'evm'
            ? []
            : preimages.filter((preimage) => preimage.who === signer.address)
        return {
          calls: [
            ...refunds,
            ...mine.map((preimage) => ({ kind: 'unnotePreimage' as const, hash: preimage.hash })),
          ],
          worth: owed + mine.reduce((sum, preimage) => sum + preimage.amount, 0n),
          says: i18n._('{count, plural, =1 {1 deposit} other {{count} deposits}} from finished referenda, and {count2, plural, =1 {1 preimage} other {{count2} preimages}} this account noted. Each one goes back to whoever put it down, and only its own noter may clear a preimage.', { count: refunds.length, count2: mine.length }),
        }
      }}
    />
  )
}
