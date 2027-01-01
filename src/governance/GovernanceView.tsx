import { i18n } from '@/i18n'
import { useEffect, useState, type ReactNode } from 'react'
import { useExtensionsStore } from '@/accounts/extensions'
import type { Account } from '@/accounts/types'
import {
  newestFirst,
  spendState,
  type Held,
  type NotedPreimage,
  type Referendum,
  type Spend,
} from '@/chain/governance'
import { explorerGovernance } from '@/chain/config'
import { useChain } from '@/chain/provider'
import {
  useActiveIssuance,
  useBounties,
  useChildBounties,
  useFacts,
  useHead,
  usePreimages,
  useReferenda,
  useSettled,
  useSpends,
  useTracks,
} from '@/chain/queries'
import type { AccountBalance } from '@/chain/types'
import { useEvmWallets } from '@/evm/wallet'
import { cn } from '@/lib/cn'
import { Empty } from '@/components/ui/empty'
import { ArrowUpRight, Coins, Plus, LockOpen, Vote } from 'lucide-react'
import { FormScope, useDialog } from '@/ui/reopen'
import { SHELL } from '@/ui/shell'
import { TabBar, TabPanel, Tabs, type TabOption } from '@/ui/Tabs'
import { Tip } from '@/ui/Tip'
import { toastProblem } from '@/ui/Toast'
import { ToolButton, ToolLink } from '@/ui/ToolButton'
import { useDispatchVoters, voters } from './Voter'
import {
  DepositModal,
  EditTextModal,
  PayoutModal,
  PreimageModal,
  ProposeModal,
  RefundModal,
} from './ProposeModal'
import { ReferendumCard } from './ReferendumCard'
import type { ChildBounty } from '@/chain/bounties'
import { BountyCard } from './BountyCard'
import { BountyModal, ProposeBountyModal, type Job } from './BountyModal'
import { PreimageCard } from './PreimageCard'
import { ClaimAllModal, ReturnAllModal } from './SweepModal'
import { SettledCard } from './SettledCard'
import { SpendCard } from './SpendCard'
import { RemoveVoteModal, VoteManyModal, VoteModal } from './VoteModal'

type Modal =
  | { kind: 'vote'; referendum: Referendum }
  | { kind: 'removeVote'; referendum: Referendum }
  | { kind: 'deposit'; referendum: Referendum }
  | { kind: 'editText'; referendum: Referendum }
  | { kind: 'payout'; spend: Spend }
  | { kind: 'refund'; poll: number; held: Held; call: 'refundSubmission' | 'refundDecision' }
  | { kind: 'preimage'; preimage: NotedPreimage }
  | { kind: 'bounty'; job: Job }
  | { kind: 'proposeBounty' }
  | { kind: 'propose' }
  | { kind: 'voteAll' }
  | { kind: 'claimAll' }
  | { kind: 'returnAll' }

type Tab = 'referenda' | 'spends' | 'bounties' | 'deposits'

const TABS: readonly TabOption<Tab>[] = [
  { id: 'referenda', get label() { return i18n._('Referenda') } },
  { id: 'spends', get label() { return i18n._('Approved spends') } },
  { id: 'bounties', get label() { return i18n._('Bounties') } },
  { id: 'deposits', get label() { return i18n._('Deposits to return') } },
]

/**
 * Nothing on this page belongs to one account, which is why the account doing
 * the signing is picked inside each dialog rather than carried in from a card.
 */
export function GovernanceView({
  accounts,
  balances,
  vote,
  onVoteTaken,
}: {
  accounts: Account[]
  balances: Record<string, AccountBalance>
  /** The referendum a link asked to vote on, until this page takes it. */
  vote: number | null
  onVoteTaken: () => void
}) {
  const { network } = useChain()
  const { data: facts } = useFacts()
  const substrateBackends = useExtensionsStore((s) => s.substrateBackends)
  const evmWallets = useEvmWallets()
  const signers = voters(accounts)
  const mine = signers.map((account) => account.address)
  const { data: referenda, isPending } = useReferenda()
  const { data: tracks } = useTracks()
  const { data: spends } = useSpends()
  const { data: settled } = useSettled()
  const { data: preimages } = usePreimages(mine)
  const { data: bounties } = useBounties()
  const { data: children } = useChildBounties()
  const { data: issuance } = useActiveIssuance()
  const head = useHead()
  const [tab, setTab] = useState<Tab>('referenda')
  const dialog = useDialog<Modal>()
  const { modal, close, open: setModal } = dialog

  // A link waits for the running referenda
  useEffect(() => {
    if (vote === null || !referenda) return
    onVoteTaken()
    const referendum = referenda.find((entry) => entry.index === vote)
    if (referendum) setModal({ kind: 'vote', referendum })
    else toastProblem(i18n._('Referendum #{vote} is not running', { vote }))
  }, [vote, referenda])

  const dispatchers = useDispatchVoters(accounts)
  const canSign = signers.length > 0 || substrateBackends.length > 0
  const canDispatch =
    dispatchers.length > 0 ||
    substrateBackends.length > 0 ||
    (Boolean(facts?.dispatchPrecompile) && evmWallets.length > 0)
  const running = [...(referenda ?? [])].sort(newestFirst)
  const board = bounties ?? []
  // A spend already paid leaves a record behind that clears itself, and there
  // is nothing anybody can do about one whose window has shut
  const booked = (spends ?? []).filter(
    (spend) => spendState(spend, head?.number ?? 0) !== 'paid',
  )
  // Only a spend the window has opened on is anybody's to claim
  const ready = booked.filter((spend) => spendState(spend, head?.number ?? 0) === 'ready')
  const clearable = (preimages ?? []).filter((preimage) => preimage.heldBy.length === 0)
  // One tab over both, since a deposit is a deposit whatever is holding it
  const owed = [...(settled ?? []), ...clearable]

  const counts: Record<Tab, number> = {
    referenda: running.length,
    spends: booked.length,
    bounties: board.length,
    deposits: owed.length,
  }

  const actions = {
    onVote: (referendum: Referendum) => setModal({ kind: 'vote', referendum }),
    onRemoveVote: (referendum: Referendum) => setModal({ kind: 'removeVote', referendum }),
    onDeposit: (referendum: Referendum) => setModal({ kind: 'deposit', referendum }),
    onEdit: (referendum: Referendum) => setModal({ kind: 'editText', referendum }),
  }

  // The row keeps every button whatever the tab shows, so idle carries the
  // reason one has nothing to do
  const pill = (
    label: string,
    icon: ReactNode,
    opens: Modal,
    idle: string | null = null,
    allowed = canDispatch,
    whyNot = i18n._('No account here can sign'),
  ) => (
    <Tip text={allowed ? idle : whyNot}>
      <span className="inline-flex has-[:disabled]:cursor-not-allowed">
        <ToolButton
          icon={icon}
          label={label}
          disabled={!allowed || idle !== null}
          onClick={() => setModal(opens)}
        />
      </span>
    </Tip>
  )

  return (
    <Tabs value={tab} onChange={setTab}>
      <section className={cn(SHELL, 'flex flex-wrap items-center gap-3 pt-6 pb-1.5')}>
        <TabBar options={TABS.map((option) => ({ ...option, count: counts[option.id] }))} />
        <div className="ms-auto flex flex-wrap gap-2 max-[560px]:ms-0">
          {pill(
            i18n._('Referendum'),
            <Plus />,
            { kind: 'propose' },
            null,
            canSign,
            canDispatch ? i18n._('Opening a referendum needs a Numen account') : i18n._('No account here can sign'),
          )}
          {pill(
            i18n._('Batch vote'),
            <Vote />,
            { kind: 'voteAll' },
            running.length > 1 ? null : i18n._('Too few running to vote at once'),
          )}
          {pill(
            i18n._('Claim every ready spend'),
            <Coins />,
            { kind: 'claimAll' },
            ready.length > 0 ? null : i18n._('No spend is ready to claim'),
          )}
          {pill(
            i18n._('Return every deposit'),
            <LockOpen />,
            { kind: 'returnAll' },
            owed.length > 0 ? null : i18n._('Nothing to hand back'),
          )}
          <ToolLink
            href={explorerGovernance(network)}
            target="_blank"
            rel="noopener"
            icon={<ArrowUpRight />}
            label={i18n._('Browse every referendum')}
          />
        </div>
      </section>

      <main className={cn(SHELL, 'grow pt-1.5 pb-16')}>
        <TabPanel value="referenda">
          {isPending ? (
            <Empty>{i18n._('Reading the chain…')}</Empty>
          ) : running.length === 0 ? (
            <Empty>
              {i18n._('Nothing is running. Any account whose identity a registrar has checked may open a referendum.')}
            </Empty>
          ) : (
            <section aria-label={i18n._('Running referenda')} className="grid gap-2.5">
              {running.map((referendum) => (
                <ReferendumCard
                  key={referendum.index}
                  referendum={referendum}
                  tracks={tracks}
                  height={head?.number ?? 0}
                  issuance={issuance}
                  canSign={canDispatch}
                  mine={mine}
                  {...actions}
                />
              ))}
            </section>
          )}
        </TabPanel>

        <TabPanel value="spends">
          {booked.length === 0 ? (
            <Empty>
              {i18n._('Nothing to claim. A referendum that passed books its payment here, and somebody has to claim it before the window shuts.')}
            </Empty>
          ) : (
            <section aria-label={i18n._('Approved spends')} className="grid gap-2.5">
              {booked.map((spend) => (
                <SpendCard
                  key={spend.index}
                  spend={spend}
                  height={head?.number ?? 0}
                  canSign={canDispatch}
                  onPayout={(chosen) => setModal({ kind: 'payout', spend: chosen })}
                />
              ))}
            </section>
          )}
        </TabPanel>

        <TabPanel value="bounties">
          {board.length === 0 ? (
            <Empty>
              {i18n._('No bounties. A bounty sets treasury money aside for a job, and a curator hands it over once the job is done.')}
            </Empty>
          ) : (
            <section aria-label={i18n._('Bounties')} className="grid gap-2.5">
              {board.map((bounty) => (
                <BountyCard
                  key={bounty.index}
                  bounty={bounty}
                  height={head?.number ?? 0}
                  mine={accounts.map((account) => account.address)}
                  canSign={canSign}
                  children={(children ?? []).filter(
                    (child: ChildBounty) => child.parent === bounty.index,
                  )}
                  onAct={(bounty, call) => setModal({ kind: 'bounty', job: { bounty, call } })}
                  onChildAct={(child, call) => setModal({ kind: 'bounty', job: { child, call } })}
                />
              ))}
            </section>
          )}
        </TabPanel>

        <TabPanel value="deposits">
          {owed.length === 0 ? (
            <Empty>
              {i18n._('Nothing to hand back. A referendum that is over, or a preimage nobody points at any more, still holds its deposit until somebody frees it.')}
            </Empty>
          ) : (
            <section aria-label={i18n._('Deposits to return')} className="grid gap-2.5">
              {(settled ?? []).map((entry) => (
                <SettledCard
                  key={entry.index}
                  settled={entry}
                  canSign={canDispatch}
                  onRefundSubmission={({ index, submission }) =>
                    submission &&
                    setModal({
                      kind: 'refund',
                      poll: index,
                      held: submission,
                      call: 'refundSubmission',
                    })
                  }
                  onRefundDecision={({ index, decision }) =>
                    decision &&
                    setModal({ kind: 'refund', poll: index, held: decision, call: 'refundDecision' })
                  }
                />
              ))}
              {clearable.map((preimage) => (
                <PreimageCard
                  key={preimage.hash}
                  preimage={preimage}
                  canSign={canSign}
                  onClear={(chosen) => setModal({ kind: 'preimage', preimage: chosen })}
                />
              ))}
            </section>
          )}
        </TabPanel>
      </main>

      <FormScope
        key={dialog.scope.key}
        seed={dialog.scope.seed}
        retrying={dialog.scope.retrying}
        reopen={dialog.scope.reopen}
      >
        {modal?.kind === 'vote' && (
          <VoteModal
            referendum={modal.referendum}
            accounts={dispatchers}
            balances={balances}
            onClose={close}
          />
        )}

        {modal?.kind === 'removeVote' && (
          <RemoveVoteModal referendum={modal.referendum} accounts={dispatchers} onClose={close} />
        )}

        {modal?.kind === 'deposit' && (
          <DepositModal referendum={modal.referendum} accounts={dispatchers} onClose={close} />
        )}

        {modal?.kind === 'editText' && (
          <EditTextModal
            referendum={modal.referendum}
            preimages={preimages ?? []}
            accounts={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'refund' && (
          <RefundModal
            poll={modal.poll}
            held={modal.held}
            kind={modal.call}
            accounts={dispatchers}
            onClose={close}
          />
        )}

        {modal?.kind === 'bounty' && (
          <BountyModal job={modal.job} accounts={signers} onClose={close} />
        )}

        {modal?.kind === 'proposeBounty' && (
          <ProposeBountyModal accounts={signers} onClose={close} />
        )}

        {modal?.kind === 'preimage' && (
          <PreimageModal preimage={modal.preimage} accounts={signers} onClose={close} />
        )}

        {modal?.kind === 'payout' && (
          <PayoutModal spend={modal.spend} accounts={dispatchers} onClose={close} />
        )}

        {modal?.kind === 'voteAll' && (
          <VoteManyModal
            referenda={running}
            accounts={dispatchers}
            balances={balances}
            onClose={close}
          />
        )}

        {modal?.kind === 'claimAll' && (
          <ClaimAllModal spends={ready} accounts={dispatchers} onClose={close} />
        )}

        {modal?.kind === 'returnAll' && (
          <ReturnAllModal
            settled={settled ?? []}
            preimages={clearable}
            accounts={(settled ?? []).length > 0 ? dispatchers : signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'propose' && <ProposeModal accounts={signers} onClose={close} />}
      </FormScope>
    </Tabs>
  )
}
