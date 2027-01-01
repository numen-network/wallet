import { i18n } from '@/i18n'
import { LanguageMenu } from '@/ui/LanguageMenu'
import { useEffect, useMemo, useRef, useState } from 'react'
import logo from '@/assets/logo.svg'
import { BRIDGES, usingMock } from '@/chain'
import { EndpointModal } from '@/chain/EndpointModal'
import { useChain } from '@/chain/provider'
import { useBalances, useFacts, useHead, useReach } from '@/chain/queries'
import { quality, type Quality } from '@/chain/reach'
import { lockedOf, totalOf } from '@/chain/types'
import { isEvmAddress } from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { docUrl } from '@/lib/docs'
import { LINK_PARAMS, readLink } from '@/lib/link'
import { cn } from '@/lib/cn'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { CAPTION } from '@/components/ui/field'
import { DocLink } from '@/ui/DocLink'
import { Footer } from '@/ui/Footer'
import {
  BookOpen,
  History,
  type LucideIcon,
  Plus,
  RefreshCw,
  Signature,
  SignalHigh,
  SignalLow,
  SignalMedium,
  SignalZero,
} from 'lucide-react'
import { ConfirmModal, PromptModal } from '@/ui/PromptModal'
import { FormScope, useDialog } from '@/ui/reopen'
import { Select } from '@/ui/Select'
import { SHELL } from '@/ui/shell'
import { TabBar, TabPanel, Tabs, type TabOption } from '@/ui/Tabs'
import { Tip } from '@/ui/Tip'
import { ToolButton, ToolLink } from '@/ui/ToolButton'
import { ToastHost, toast, toastProblem } from '@/ui/Toast'
import { AccountBoard } from '@/accounts/AccountBoard'
import { AddAccountModal } from '@/accounts/AddAccountModal'
import { FromJsonModal } from '@/accounts/FromJsonModal'
import { ActivitySheet } from '@/accounts/ActivitySheet'
import { JobsHost } from '@/accounts/Jobs'
import { progressOf, useJobsStore } from '@/accounts/jobs'
import { useSessionStore } from '@/accounts/session'
import { BackupModal } from '@/accounts/BackupModal'
import { DelegateModal, UndelegateModal } from '@/accounts/DelegateModal'
import { DeriveModal } from '@/accounts/DeriveModal'
import { ClearIdentityModal, IdentityModal } from '@/accounts/IdentityModal'
import { JudgementModal } from '@/accounts/JudgementModal'
import { ClaimFallbackModal } from '@/accounts/ClaimFallbackModal'
import { AddProxyModal, RemoveProxyModal } from '@/accounts/ProxyModal'
import { ForgetModal } from '@/accounts/ForgetModal'
import { MultisigModal } from '@/accounts/MultisigModal'
import { PasswordModal } from '@/accounts/PasswordModal'
import { PendingModal } from '@/accounts/PendingModal'
import { ProxiedModal } from '@/accounts/ProxiedModal'
import { QuitSubModal, SubsModal } from '@/accounts/SubsModal'
import { SignModal } from '@/accounts/SignModal'
import { VestingModal } from '@/accounts/VestingModal'
import { EvmSendModal } from '@/accounts/EvmSendModal'
import { TokenBalancesModal } from '@/accounts/TokenBalancesModal'
import { TokenSendModal } from '@/accounts/TokenSendModal'
import { ReceiveModal } from '@/accounts/ReceiveModal'
import { JudgeModal, SetFeeModal } from '@/accounts/JudgeModal'
import { SendModal } from '@/accounts/SendModal'
import { UnlockModal } from '@/accounts/UnlockModal'
import { ValidatorModal } from '@/accounts/ValidatorModal'
import { GovernanceView } from '@/governance/GovernanceView'
import { BridgeView } from '@/bridge/BridgeView'
import { useDispatchVoters } from '@/governance/Voter'
import { isSystemGroup, UNGROUPED_ID } from '@/accounts/layout'
import { useAccountsStore } from '@/accounts/store'
import { useAccounts, useShownEvmAddress } from '@/accounts/useAccounts'
import { signersFor, type Account } from '@/accounts/types'
import type { CardAction } from '@/accounts/AccountCard'

type Modal =
  | { kind: CardAction; address: string }
  | { kind: 'delegate'; to: string }
  | { kind: 'sign' }
  | { kind: 'add' }
  | { kind: 'fromJson' }
  | { kind: 'multisig' }
  | { kind: 'proxied' }
  | { kind: 'endpoint' }
  | { kind: 'newGroup' }
  | { kind: 'renameGroup'; id: string }
  | { kind: 'deleteGroup'; id: string }

/** How much of the signal is lit, in what colour, and what to call it. */
const GRADE: Record<Quality, { lit: LucideIcon; tint: string; word: string }> = {
  good: { lit: SignalHigh, tint: 'text-good', get word() { return i18n._('good link') } },
  fair: { lit: SignalMedium, tint: 'text-warn', get word() { return i18n._('a slow link') } },
  poor: { lit: SignalLow, tint: 'text-destructive', get word() { return i18n._('a bad link') } },
}

const SIGNAL_BOX = '-2.5 2 24 24'

/**
 * The lit bars over all of them faint, so what is missing reads as clearly as
 * what is there. The box hangs off centre because the glyph does, Lucide draws
 * the bars into the bottom left of it and centring the box would leave them low
 * and left of whatever sits beside them.
 */
function SignalBars({ lit: Lit, className }: { lit: LucideIcon; className: string }) {
  const layer = 'col-start-1 row-start-1 size-full'

  return (
    <span className={cn('grid', className)}>
      <SignalHigh viewBox={SIGNAL_BOX} className={cn(layer, 'opacity-25')} strokeWidth={2.6} />
      <Lit viewBox={SIGNAL_BOX} className={layer} strokeWidth={2.6} />
    </span>
  )
}

/** Which node the wallet talks to, whether it shipped with one or was told. */
function EndpointPicker({ onAdd }: { onAdd: () => void }) {
  const { network, networks, setNetwork } = useChain()
  const head = useHead()
  const { data: reach } = useReach()
  // The mock issues blocks too, so an arriving head proves nothing about a node
  const connected = !usingMock && head !== null
  const grade = connected && reach ? quality(reach) : null
  // The pill has room for the bars and a number, the rest of it goes on hover
  const health = reach
    ? `, ${GRADE[grade ?? 'poor'].word}, ${i18n._('{peers, plural, =1 {1 peer} other {{peers} peers}}', { peers: reach.peers })}${
        reach.syncing ? i18n._(', still catching up') : ''
      }`
    : ''

  return (
    <>
      <Select
        value={network.id}
        onValueChange={setNetwork}
        options={networks.map((option) => ({ value: option.id, label: option.name }))}
        label={i18n._('RPC endpoint')}
        hint={usingMock ? i18n._('Nothing is connected, balances are invented') : `${network.rpc}${health}`}
        variant="pill"
      >
        <SignalBars
          lit={grade ? GRADE[grade].lit : SignalZero}
          className={cn('size-3.5 shrink-0', grade ? GRADE[grade].tint : 'text-dim')}
        />
        {reach && <span dir="ltr" className="text-dim tabular-nums">{i18n._('{latency} ms', { latency: Math.round(reach.ms) })}</span>}
      </Select>

      <Tip text={i18n._('Add an endpoint')}>
        <Button type="button" variant="ghost" size="icon" aria-label={i18n._('Add an endpoint')} onClick={onAdd}>
          <Plus />
        </Button>
      </Tip>

      {usingMock && (
        <Tip text={i18n._('No node is attached. Every balance on this page is made up')}>
          <Badge variant="destructive">
            {i18n._('mock data')}
          </Badge>
        </Tip>
      )}
    </>
  )
}

/** Opens the activity sidebar, counting the failures still waiting there. */
function ActivityButton() {
  const jobs = useJobsStore((state) => state.jobs)
  const setSidebar = useJobsStore((state) => state.setSidebar)
  const submissions = useSessionStore((state) => state.submissions)
  const failing = jobs.filter((job) => progressOf(job, submissions).failed.length > 0).length

  return (
    <span className="relative">
      <ToolButton
        icon={<History className="size-4" />}
        label={i18n._('Activity')}
        narrow
        onClick={() => setSidebar(true)}
      />
      {failing > 0 && (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 grid size-[18px] place-items-center rounded-full bg-destructive text-[10.5px] font-bold text-destructive-foreground"
        >
          {failing}
        </span>
      )}
    </span>
  )
}

type View = 'accounts' | 'governance' | 'bridge'

/**
 * Two pages is not enough to be worth a router, and a wallet that puts its
 * address in the URL is a wallet that leaks which account somebody holds.
 */
const VIEWS: TabOption<View>[] = [
  { id: 'accounts', get label() { return i18n._('Accounts') } },
  { id: 'governance', get label() { return i18n._('Governance') } },
]

function Stat({ label, planck, lead = false }: { label: string; planck: bigint; lead?: boolean }) {
  const { data: facts } = useFacts()

  return (
    <div>
      <div className={CAPTION}>{label}</div>
      <div
        dir="ltr"
        className={cn(
          'mt-1 font-mono font-semibold tracking-tight',
          lead ? 'text-3xl max-[560px]:text-2xl' : 'text-xl text-muted-foreground',
        )}
      >
        {formatAmount(planck, { precision: 2 })}
        <span className={cn('ml-1 font-semibold', lead ? 'text-sm text-muted-foreground' : 'text-[11px] text-dim')}>
          {facts?.symbol ?? ''}
        </span>
      </div>
    </div>
  )
}

export function App() {
  const { repository, evm } = useChain()
  const { accounts, signingAccounts, byAddress, groups, connectExtension, connectEvmWallet } =
    useAccounts(evm)
  const store = useAccountsStore()
  const dialog = useDialog<Modal>()
  const { modal, close, open: setModal } = dialog
  const [link] = useState(() => readLink(location.search))
  const [vote, setVote] = useState<number | null>(null)
  const [view, setView] = useState<View>(link?.target.kind === 'vote' ? 'governance' : 'accounts')
  const [header, setHeader] = useState<HTMLElement | null>(null)

  const addresses = useMemo(
    () => [...new Set([...accounts, ...signingAccounts].map((account) => account.address))],
    [accounts, signingAccounts],
  )
  const balances = useBalances(addresses)
  const facts = useFacts()
  const bridge = facts.data ? BRIDGES[facts.data.evmChainId] : undefined
  const views: TabOption<View>[] = bridge ? [...VIEWS, { id: 'bridge', label: i18n._('Bridge') }] : VIEWS
  const activeView: View = view === 'bridge' && !bridge ? 'accounts' : view

  const summary = accounts.reduce(
    (totals, account) => {
      const balance = balances[account.address]
      if (!balance) return totals
      return {
        total: totals.total + totalOf(balance),
        transferable: totals.transferable + balance.transferable,
        locked: totals.locked + lockedOf(balance),
      }
    },
    { total: 0n, transferable: 0n, locked: 0n },
  )

  const selected = modal && 'address' in modal ? byAddress.get(modal.address) : undefined
  const signers = selected ? signersFor(selected, accounts) : []
  // What holds the selected account's tokens, its own H160 or the one the chain maps to it
  const selectedEvm = useShownEvmAddress(selected).address
  const targetGroup =
    modal && 'id' in modal ? store.layout.groups.find((group) => group.id === modal.id) : undefined

  const delegators = useDispatchVoters(signingAccounts)

  // Taken off the address bar once read, so a reload does not ask again
  useEffect(() => {
    const url = new URL(location.href)
    for (const param of LINK_PARAMS) url.searchParams.delete(param)
    history.replaceState(history.state, '', url)
  }, [])

  // Every link waits for the genesis hash, and opens nothing on another chain
  const pending = useRef(link)
  useEffect(() => {
    const opened = pending.current
    if (!opened || !facts.data) return
    pending.current = null
    if (opened.genesis !== facts.data.genesis) {
      toastProblem(i18n._("That link doesn't name this chain"))
      return
    }
    const { target } = opened
    if (target.kind === 'vote') return setVote(target.poll)
    // Which account an H160 names is the chain's to say
    if (!isEvmAddress(target.to)) return setModal({ kind: 'delegate', to: target.to })
    repository.evmAccount(target.to).then(
      (to) => setModal({ kind: 'delegate', to }),
      (problem: unknown) => toastProblem(problem instanceof Error ? problem.message : String(problem)),
    )
  }, [facts.data, repository, setModal])

  const deleteGroup = (id: string) => {
    store.removeGroup(id)
    toast(i18n._('Group deleted'))
    close()
  }

  // Stable, so a card can skip re-rendering while a drag reflows the board
  const open = useMemo(
    () => (action: CardAction, account: Account) =>
      setModal({ kind: action, address: account.address }),
    [],
  )

  return (
    <Tabs value={activeView} onChange={setView}>
      <header ref={setHeader} className="sticky top-0 z-40 border-b border-border bg-card">
        <div className={cn(SHELL, 'flex flex-wrap items-center gap-3 py-2.5 max-[1050px]:gap-2')}>
          <div className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight">
            <img src={logo} width={22} height={22} alt="" />
            Numen Wallet
          </div>

          <EndpointPicker onAdd={() => setModal({ kind: 'endpoint' })} />

          <div className="ms-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 max-[700px]:w-full max-[700px]:justify-between max-[700px]:gap-1.5">
            <TabBar
              options={views}
              className="max-[1050px]:gap-0.5 max-[1050px]:[&>button]:px-2 max-[700px]:[&>button]:px-1.5"
            />
            <div className="ms-auto flex shrink-0 items-center gap-2 max-[700px]:gap-1.5">
              <ToolLink
                href={docUrl('home')}
                target="_blank"
                rel="noopener"
                icon={<BookOpen className="size-4" />}
                label={i18n._('Docs')}
                narrow
              />
              <ActivityButton />
              <LanguageMenu />
            </div>
          </div>
        </div>
      </header>

      {facts.isError ? (
        <main className={cn(SHELL, 'grow pt-20')}>
          <Empty className="mx-auto mt-0 max-w-md border-solid">
            <EmptyHeader>
              <EmptyTitle className="font-bold">{i18n._('This endpoint answers for a different chain.')}</EmptyTitle>
              <EmptyDescription>{(facts.error as Error).message}</EmptyDescription>
              <EmptyDescription>{i18n._('Pick another endpoint from the header.')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </main>
      ) : (
        <>
          {bridge && facts.data && (
            <TabPanel value="bridge">
              <BridgeView route={bridge} facts={facts.data} accounts={signingAccounts} />
            </TabPanel>
          )}

          <TabPanel value="governance">
            <GovernanceView
              accounts={signingAccounts}
              balances={balances}
              vote={vote}
              onVoteTaken={() => setVote(null)}
            />
          </TabPanel>

          <TabPanel value="accounts">
      <section className={cn(SHELL, 'flex flex-wrap items-end gap-10 pt-6 pb-1.5 max-[560px]:gap-6')}>
        <Stat label={i18n._('Total balance')} planck={summary.total} lead />
        <Stat label={i18n._('Transferable')} planck={summary.transferable} />
        <Stat label={i18n._('Locked')} planck={summary.locked} />

        <div className="ms-auto flex flex-wrap gap-2 max-[560px]:ms-0">
          <ToolButton
            icon={<Plus />}
            label={i18n._('Account')}
            onClick={() => setModal({ kind: 'add' })}
          />
          <ToolButton
            icon={<RefreshCw />}
            label={i18n._('From JSON')}
            onClick={() => setModal({ kind: 'fromJson' })}
          />
          <ToolButton
            icon={<Plus />}
            label={i18n._('Multisig')}
            onClick={() => setModal({ kind: 'multisig' })}
          />
          <ToolButton
            icon={<Plus />}
            label={i18n._('Proxied')}
            onClick={() => setModal({ kind: 'proxied' })}
          />
          <ToolButton
            icon={<Signature />}
            label={i18n._('Sign/Verify')}
            onClick={() => setModal({ kind: 'sign' })}
          />
          <ToolButton
            icon={<Plus />}
            label={i18n._('Group')}
            onClick={() => setModal({ kind: 'newGroup' })}
          />
        </div>
      </section>

      <main className={cn(SHELL, 'grow pt-1.5 pb-16')}>
        {/* A group the user just made has to show up, even with nothing in it */}
        {accounts.length === 0 && store.layout.groups.length === 1 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{i18n._('No accounts yet.')}</EmptyTitle>
              <EmptyDescription>
                {i18n._('Create a key here, import one you already have, connect a browser extension, or just watch an address without holding its key.')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center gap-2">
              <Button type="button" onClick={() => setModal({ kind: 'add' })}>
                <Plus />
                {i18n._('Add account')}
              </Button>
              <DocLink to="createAccount" size="default" />
            </EmptyContent>
          </Empty>
        ) : (
          <AccountBoard
            groups={groups}
            byAddress={byAddress}
            balances={balances}
            open={open}
            onRenameGroup={(group) => setModal({ kind: 'renameGroup', id: group.id })}
            onDeleteGroup={(group) =>
              group.accounts.length === 0
                ? deleteGroup(group.id)
                : setModal({ kind: 'deleteGroup', id: group.id })
            }
          />
        )}
      </main>
          </TabPanel>
        </>
      )}

      <Footer />

      <FormScope
        key={dialog.scope.key}
        seed={dialog.scope.seed}
        retrying={dialog.scope.retrying}
        reopen={dialog.scope.reopen}
      >
        {modal?.kind === 'add' && (
          <AddAccountModal
            connectExtension={connectExtension}
            connectEvmWallet={connectEvmWallet}
            onClose={close}
          />
        )}

        {modal?.kind === 'fromJson' && <FromJsonModal onClose={close} />}

        {modal?.kind === 'multisig' && <MultisigModal accounts={accounts} onClose={close} />}

        {modal?.kind === 'proxied' && <ProxiedModal accounts={accounts} onClose={close} />}

        {modal?.kind === 'send' && selected && (
          <SendModal
            account={selected}
            accounts={accounts}
            balance={balances[selected.address]}
            signers={signers}
            onClose={close}
          />
        )}


        {modal?.kind === 'pending' && selected && (
          <PendingModal
            account={selected}
            accounts={accounts}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'subs' && selected && (
          <SubsModal
            account={selected}
            accounts={accounts}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'quitSub' && selected && (
          <QuitSubModal account={selected} signers={signers} onClose={close} />
        )}

        {modal?.kind === 'sign' && (
          <SignModal
            accounts={signingAccounts}
            initial={'address' in modal ? modal.address : undefined}
            onClose={close}
          />
        )}

        {modal?.kind === 'vesting' && selected && (
          <VestingModal
            account={selected}
            accounts={accounts}
            signers={signers}
            balance={balances[selected.address]}
            onClose={close}
          />
        )}

        {modal?.kind === 'judge' && selected && (
          <JudgeModal
            account={selected}
            accounts={accounts}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'setFee' && selected && (
          <SetFeeModal
            account={selected}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'evmSend' &&
          selected?.source === 'evm' &&
          selected.evmAddress &&
          selected.evmWallet && (
            <EvmSendModal
              source={selected.evmAddress}
              walletRdns={selected.evmWallet}
              accounts={accounts}
              onClose={close}
            />
          )}

        {modal?.kind === 'tokenBalances' && selected && selectedEvm && (
          <TokenBalancesModal
            account={selected}
            source={selectedEvm}
            send={(holding, onBack) =>
              selected.source === 'evm' && selected.evmAddress && selected.evmWallet ? (
                <EvmSendModal
                  source={selected.evmAddress}
                  walletRdns={selected.evmWallet}
                  accounts={accounts}
                  initial={holding}
                  onClose={onBack}
                />
              ) : (
                <TokenSendModal
                  account={selected}
                  source={selectedEvm}
                  accounts={accounts}
                  signers={signers}
                  initial={holding}
                  onClose={onBack}
                />
              )
            }
            onClose={close}
          />
        )}

        {(modal?.kind === 'receive' || modal?.kind === 'receiveEvm') && selected && (
          <ReceiveModal
            account={selected}
            initialStep={modal.kind === 'receiveEvm' ? 'check' : 'numen'}
            onClose={close}
          />
        )}

        {modal?.kind === 'renameAccount' && selected && (
          <PromptModal
            title={i18n._('Rename this account')}
            label={i18n._('Name')}
            initial={selected.name}
            submitLabel={i18n._('Save')}
            onClose={close}
            onSubmit={(name) => store.renameAccount(selected.address, name)}
          />
        )}

        {modal?.kind === 'changePassword' && selected && (
          <PasswordModal account={selected} onClose={close} />
        )}

        {modal?.kind === 'backup' && selected && (
          <BackupModal account={selected} onClose={close} />
        )}

        {modal?.kind === 'identity' && selected && (
          <IdentityModal
            account={selected}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'judgement' && selected && (
          <JudgementModal
            account={selected}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'claimFallback' && selected && (
          <ClaimFallbackModal account={selected} signers={signers} onClose={close} />
        )}

        {modal?.kind === 'clearIdentity' && selected && (
          <ClearIdentityModal
            account={selected}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'derive' && selected && (
          <DeriveModal account={selected} onClose={close} />
        )}

        {modal?.kind === 'delegate' && (
          <DelegateModal
            delegators={delegators}
            accounts={signingAccounts}
            balances={balances}
            from={'address' in modal ? modal.address : (delegators[0]?.address ?? '')}
            to={'to' in modal ? modal.to : ''}
            onClose={close}
          />
        )}

        {modal?.kind === 'undelegate' && selected && (
          <UndelegateModal
            account={selected}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'addProxy' && selected && (
          <AddProxyModal
            account={selected}
            accounts={accounts}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'removeProxy' && selected && (
          <RemoveProxyModal
            account={selected}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'unlock' && selected && (
          <UnlockModal
            account={selected}
            accounts={accounts}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'validator' && selected && (
          <ValidatorModal
            account={selected}
            balance={balances[selected.address]}
            signers={signers}
            onClose={close}
          />
        )}

        {modal?.kind === 'endpoint' && <EndpointModal onClose={close} />}

        {modal?.kind === 'forget' && selected && (
          <ForgetModal account={selected} onClose={close} />
        )}

        {modal?.kind === 'newGroup' && (
          <PromptModal
            title={i18n._('New group')}
            label={i18n._('Name')}
            submitLabel={i18n._('Create')}
            onClose={close}
            onSubmit={(name) => store.addGroup(name)}
          />
        )}

        {modal?.kind === 'renameGroup' && targetGroup && (
          <PromptModal
            title={i18n._('Rename group')}
            label={i18n._('Name')}
            initial={targetGroup.name}
            submitLabel={i18n._('Save')}
            onClose={close}
            onSubmit={(name) => store.renameGroup(targetGroup.id, name)}
          />
        )}

        {modal?.kind === 'deleteGroup' && targetGroup && !isSystemGroup(targetGroup) && (
          <ConfirmModal
            title={i18n._('Delete group')}
            submitLabel={i18n._('Delete')}
            onClose={close}
            onConfirm={() => deleteGroup(targetGroup.id)}
          >
            {i18n._('{count, plural, =1 {1 account} other {{count} accounts}} will move to {name}.', { count: targetGroup.accounts.length, name: store.layout.groups.find((group) => group.id === UNGROUPED_ID)?.name })}
          </ConfirmModal>
        )}
      </FormScope>

      <JobsHost />
      <ActivitySheet accounts={signingAccounts} />
      <ToastHost header={header} />
    </Tabs>
  )
}
