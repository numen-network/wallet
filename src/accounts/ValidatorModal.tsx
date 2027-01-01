import { i18n } from '@/i18n'
import type { ReactNode } from 'react'
import { isHex } from '@polkadot/util'
import { isQualified, shortfall, type Standing } from '@/chain/identity'
import {
  useFacts,
  useFeeEstimate,
  useHead,
  useReadKeys,
  useStanding,
  useValidatorOf,
  useValidators,
} from '@/chain/queries'
import { payableOf } from '@/chain/types'
import type { AccountBalance, ChainFacts, Operation } from '@/chain/types'
import {
  GATES,
  gatesFor,
  handoverAt,
  minimumAdded,
  nextBoundary,
  refundBlock,
  type BondRecord,
  type BondRules,
  type LockRecord,
  type SessionKeys,
  type ValidatorRules,
  stakeFor,
  type Gate,
  type ValidatorLock,
  type ValidatorRecord,
  type ValidatorSet,
} from '@/chain/validator'
import { publicKeyOf } from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { waitFor, waitToTheMinute } from '@/lib/blocks'
import { Card, CardDescription } from '@/components/ui/card'
import { Empty } from '@/components/ui/empty'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { CopyButton } from '@/ui/CopyButton'
import { Facts, type Fact } from '@/ui/Facts'
import { Field } from '@/ui/Field'
import { ModalFrame, ModalPage } from '@/ui/Modal'
import { TabBar, TabPanel, Tabs, type TabOption } from '@/ui/Tabs'
import { useDraft } from '@/ui/draft'
import { useField } from '@/ui/reopen'
import { AmountField } from './AmountField'
import { bondAmounts, type BondInput } from './bond'
import { CallPage, SignerField, useCall, useSigning } from './Authorize'
import type { Account } from './types'

interface ValidatorModalProps {
  account: Account
  balance: AccountBalance | undefined
  signers: Account[]
  onClose: () => void
}

/** Everything a seat is worked out from, once the chain has answered for all of it. */
interface Chain {
  facts: ChainFacts
  set: ValidatorSet
  record: ValidatorRecord
  height: number
}

type Page = 'seat' | 'keys'

const PAGES: TabOption<Page>[] = [
  { id: 'seat', get label() { return i18n._('Seat') } },
  { id: 'keys', get label() { return i18n._('Session keys') } },
]

const GATE_NAMES: Record<Gate, string> = {
  get membership() { return i18n._('membership') },
  get seats() { return i18n._('seats') },
  get keys() { return i18n._('session keys') },
  get identity() { return i18n._('identity') },
  get cooldown() { return i18n._('cooldown') },
  get balance() { return i18n._('balance') },
}

const WARNING = 'mt-2.5 text-[12.5px] text-destructive'

const coins = (planck: bigint, symbol: string) => `${formatAmount(planck, { precision: 4 })} ${symbol}`

const blockAt = (block: number, height: number, blockSeconds: number | undefined) =>
  i18n._('block {value1}{value2}', { value1: block.toLocaleString('en-US'), value2: blockSeconds && block > height ? `, ${waitToTheMinute(block - height, blockSeconds)}` : '' })

const nextHandover = (chain: Chain, address: string) =>
  handoverAt(
    chain.set,
    address,
    nextBoundary(chain.height, chain.facts.sessionPeriod, chain.facts.sessionOffset),
    chain.facts.sessionPeriod,
  )

export function ValidatorModal(props: ValidatorModalProps) {
  const [draft, patch] = useDraft(`validator:${props.account.address}`, { page: 'seat' as Page })
  const tabs = <TabBar options={PAGES} className="w-fit" />

  return (
    <Tabs value={draft.page} onChange={(page) => patch({ page })}>
      <ModalFrame onClose={props.onClose}>
        <TabPanel value="seat">
          <Seat {...props} tabs={tabs} />
        </TabPanel>
        <TabPanel value="keys">
          <Keys {...props} tabs={tabs} />
        </TabPanel>
      </ModalFrame>
    </Tabs>
  )
}

type SeatProps = ValidatorModalProps & { tabs: ReactNode }

function Seat(props: SeatProps) {
  const { address } = props.account
  const { data: facts } = useFacts()
  const { data: set } = useValidators()
  const { data: record } = useValidatorOf(address)
  const head = useHead()

  if (facts && set && record && head) {
    const chain = { facts, set, record, height: head.number }
    if (facts.validator.kind === 'bond' && record.kind === 'bond') {
      return <BondSeat {...props} chain={chain} rules={facts.validator} record={record} />
    }
    if (facts.validator.kind === 'lock' && record.kind === 'lock') {
      return <LockSeat {...props} chain={chain} record={record} rules={facts.validator} />
    }
  }
  return (
    <ModalPage title={i18n._('Validator seat')} aside={props.tabs} onClose={props.onClose} submitLabel={null}>
      <Empty className="mt-0 p-6">{i18n._('Reading the chain…')}</Empty>
    </ModalPage>
  )
}

function SeatForm({
  account, tabs, onClose, signing, operation, label, blocked, children,
}: SeatProps & {
  signing: ReturnType<typeof useSigning>
  operation: Operation
  label: string
  blocked: boolean
  children: ReactNode
}) {
  const call = useCall(onClose)
  const { signer, bench, choose, wrap, submit, needsPassword } = signing
  const leaving = operation.kind === 'requestExit'
  return (
    <CallPage
      title={i18n._('Validator seat')}
      doc={leaving ? 'validatorLeave' : 'validatorJoin'}
      submitLabel={label}
      danger={leaving}
      busy={call.busy}
      disabled={blocked}
      aside={tabs}
      from={signer.address}
      needsPassword={needsPassword}
      operation={blocked ? null : wrap(operation)}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={() => blocked ? false : call.run(submit(operation, call.password))}
    >
      {children}
      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallPage>
  )
}

function joinOf(chain: Chain, address: string, standing: Standing, free: bigint, amount: bigint) {
  const { facts, set, record, height } = chain
  const passes = gatesFor({
    address, set, record, qualified: isQualified(standing), free, amount, height,
    maxValidators: facts.maxValidators,
  })
  return { standing, free, amount, passes, blocked: GATES.some((gate) => !passes[gate]) }
}

function JoinChecks({
  chain, address, standing, free, amount, passes,
}: { chain: Chain; address: string } & ReturnType<typeof joinOf>) {
  const { facts, set, record, height } = chain
  const taken = set.elected.length + set.queued.length
  const balance = coins(free, facts.symbol) + (record.kind === 'lock' ? ' free' : ' available')
  const says: Record<Gate, string> = {
    membership: passes.membership
      ? i18n._('not in the set')
      : set.queued.includes(address) ? i18n._('already queued') : i18n._('already in the set'),
    seats: i18n._('{value1} of {value2} taken', { value1: taken.toLocaleString('en-US'), value2: facts.maxValidators.toLocaleString('en-US') }),
    keys: passes.keys ? 'registered' : record.keys ? i18n._('replace under Session keys') : i18n._('none, set them under Session keys'),
    identity: passes.identity
      ? i18n._('clears the standard')
      : (shortfall(standing) ?? i18n._('does not clear the standard')),
    cooldown: record.cooldown === null || passes.cooldown
      ? 'none'
      : i18n._('through {blockAt}', { blockAt: blockAt(record.cooldown, height, facts.blockSeconds) }),
    balance: passes.balance ? balance : i18n._('{balance}, {coins} needed', { balance, coins: coins(amount, facts.symbol) }),
  }

  return (
    <Card variant="muted" size="sm" className="mt-2.5">
      <Facts rows={GATES.map((gate) => ({ name: GATE_NAMES[gate], value: says[gate], bad: !passes[gate] }))} />
    </Card>
  )
}

function LockSeat(props: SeatProps & {
  chain: Chain
  record: LockRecord
  rules: Extract<ValidatorRules, { kind: 'lock' }>
}) {
  const { chain, record, rules, account, signers, balance } = props
  const { facts, height } = chain
  const signing = useSigning(account, signers)
  const { data: standing } = useStanding(account.address)
  const lock = record.lock?.status === 'Active' ? record.lock : null
  const stake = stakeFor(record, rules.amount, height, rules.duration)
  const join = !lock && standing && balance
    ? joinOf(chain, account.address, standing, balance.free, stake.amount)
    : null
  const at = (block: number) => blockAt(block, height, facts.blockSeconds)
  const votesFrom = nextBoundary(height, facts.sessionPeriod, facts.sessionOffset) + facts.sessionPeriod

  return (
    <SeatForm
      {...props}
      signing={signing}
      operation={lock ? { kind: 'requestExit' } : { kind: 'lockStake' }}
      label={lock ? i18n._('Leave the set') : i18n._('Join the set')}
      blocked={!lock && (!join || join.blocked)}
    >
      {lock ? (
        <Leaving chain={chain} address={account.address} lock={lock} heartbeat={record.heartbeat} duration={rules.duration} />
      ) : join ? (
        <>
          <Card variant="muted" size="sm">
            <Facts rows={[
              { name: i18n._('stake'), value: record.exempt ? i18n._('exempt') : i18n._('non-exempt') },
              { name: i18n._('locked until'), value: at(stake.until) },
              { name: i18n._('votes from'), value: at(votesFrom) },
            ]} />
          </Card>
          <JoinChecks chain={chain} address={account.address} {...join} />
          <p className={WARNING}>
            {i18n._('Have the node online with its session keys by ')}{at(votesFrom)}{i18n._(". Missing one session's heartbeat gets this account kicked.")}
          </p>
        </>
      ) : <Empty className="mt-0 p-6">{i18n._('Reading the chain…')}</Empty>}
    </SeatForm>
  )
}

function Leaving({ chain, address, lock, heartbeat, duration }: {
  chain: Chain
  address: string
  lock: ValidatorLock
  heartbeat: boolean | null
  duration: number
}) {
  const { facts, height } = chain
  const at = (block: number) => blockAt(block, height, facts.blockSeconds)
  const ends = nextHandover(chain, address)
  const staked = lock.amount > 0n
  return (
    <>
      <Card variant="muted" size="sm">
        <Facts rows={[
          { name: i18n._('stake'), value: staked ? i18n._('{coins} locked', { coins: coins(lock.amount, facts.symbol) }) : i18n._('none locked') },
          ...(heartbeat === null ? [] : [{
            name: i18n._('heartbeat'),
            value: heartbeat ? i18n._('received this session') : i18n._('none yet this session'),
            bad: !heartbeat,
          }]),
          { name: i18n._('leaving takes effect'), value: ends === null ? i18n._('at once') : at(ends) },
          ...(staked ? [{ name: i18n._('unlocks'), value: at(lock.until) }] : []),
        ]} />
      </Card>
      {staked && (
        <p className={WARNING}>
          {i18n._('Nothing unlocks the stake before {until}. Joining again before then locks it for {duration} from that day.', { until: at(lock.until), duration: waitFor(duration, facts.blockSeconds) })}
        </p>
      )}
    </>
  )
}

interface BondInfo {
  chain: Chain
  record: BondRecord
  rules: BondRules
}

const ACTIONS = [
  { id: 'increase', get label() { return i18n._('Add stake') } },
  { id: 'exit', get label() { return i18n._('Exit') } },
] as const

function BondSeat(props: SeatProps & BondInfo) {
  const { account, balance, signers, chain, record, rules } = props
  const { facts } = chain
  const { address } = account
  const { data: standing } = useStanding(address)
  const signing = useSigning(account, signers)
  const [action, select] = useField<'increase' | 'exit'>('bondAction', 'increase')
  const [input, setInput] = useField<BondInput>('bondAmount', { field: 'added', value: '' })
  const active = record.bond?.status === 'Active'
  const leaving = active && action === 'exit'
  const minimum = minimumAdded(rules, record.bond)
  const plan = bondAmounts(record.bond?.amount ?? 0n, input)
  const { amount } = plan
  const operation: Operation = leaving
    ? { kind: 'requestExit' }
    : { kind: active ? 'increaseBond' : 'bondStake', amount }
  const fee = useFeeEstimate(signing.signer.address, signing.wrap(operation))
  const ownFee = account.multisig || account.proxied ? 0n : fee.data
  const funds = balance ? payableOf(balance, facts.existentialDeposit) : 0n
  const available = ownFee !== undefined && funds > ownFee ? funds - ownFee : 0n
  const join = !active && standing && balance
    ? joinOf(chain, address, standing, available, amount < minimum ? minimum : amount)
    : null
  const problem = plan.problem
    ?? (amount < minimum ? i18n._('Add at least {coins}', { coins: coins(minimum, facts.symbol) }) : null)
    ?? (amount > available ? i18n._('Leave enough for the fee and account deposit') : null)
  const blocked = !leaving && (
    !!problem || !balance || ownFee === undefined || (!active && (!join || join.blocked))
  )

  return (
    <SeatForm
      {...props}
      signing={signing}
      operation={operation}
      label={leaving ? i18n._('Leave the set') : active ? i18n._('Add stake') : i18n._('Join the set')}
      blocked={blocked}
    >
      <BondStatus {...props} address={address} />
      {active && (
        <Tabs value={action} onChange={select}>
          <TabBar options={ACTIONS} className="mt-3 w-fit" />
        </Tabs>
      )}
      {leaving ? (
        <ExitTerms {...props} address={address} />
      ) : (
        <>
          {record.bond && (
            <AmountField
              label={i18n._('Target stake')}
              value={plan.target}
              onChange={(value) => setInput({ field: 'target', value })}
            />
          )}
          <AmountField
            label={record.bond ? i18n._('Amount to add') : i18n._('Stake amount')}
            value={plan.added}
            onChange={(value) => setInput({ field: 'added', value })}
          />
          <FieldError>{fee.isError ? i18n._('Could not estimate the fee') : input.value && problem}</FieldError>
          <Card variant="muted" size="sm" className="mt-2.5">
            <Facts rows={[
              { name: record.bond ? i18n._('minimum addition') : i18n._('minimum stake'), value: coins(minimum, facts.symbol) },
              { name: i18n._('per weight unit'), value: coins(rules.weightUnit, facts.symbol) },
              ...(active ? [{ name: i18n._('available'), value: coins(available, facts.symbol) }] : []),
            ]} />
          </Card>
          {join && <JoinChecks chain={chain} address={address} {...join} />}
          <p className={WARNING}>
            {record.bond && !active && record.bond.amount > 0n && i18n._('Rejoining cancels the pending refund. ')}
            {i18n._('Your stake goes into escrow. Refunds become eligible {delay} after duties end.', { delay: waitToTheMinute(rules.unbondingDuration, facts.blockSeconds) })}
          </p>
        </>
      )}
    </SeatForm>
  )
}

function BondStatus({ chain, record, rules, address }: BondInfo & { address: string }) {
  const { facts, height, set } = chain
  const { bond, duty } = record
  const at = (block: number) => blockAt(block, height, facts.blockSeconds)
  const votesFrom = nextBoundary(height, facts.sessionPeriod, facts.sessionOffset) + facts.sessionPeriod
  const rows: Fact[] = []
  if (!bond) {
    rows.push({ name: i18n._('earliest session'), value: at(votesFrom) })
  } else {
    const status = bond.status === 'Kicked' ? 'kicked'
      : bond.status === 'ExitRequested' ? i18n._('exit requested')
      : set.queued.includes(address) ? 'queued' : duty ? 'serving' : 'elected'
    rows.push({ name: i18n._('seat'), value: status }, { name: i18n._('in escrow'), value: coins(bond.amount, facts.symbol) })
    if (bond.status !== 'Active' && bond.amount > 0n) {
      rows.push({ name: i18n._('refund'), value: bond.unlockBlock === null ? i18n._('waiting for duties to end')
        : bond.unlockBlock <= height ? i18n._('awaiting automatic payout') : i18n._('eligible from {at}', { at: at(bond.unlockBlock) }) })
    }
  }
  if (duty) {
    const submitted = duty.proofs.filter((proof) => proof === 'submitted').length
    const challenged = duty.proofs.includes('challenged')
    rows.push(
      { name: i18n._('GRANDPA vote'), value: duty.voted ? i18n._('recorded this session') : i18n._('none recorded yet') },
      { name: i18n._('state proofs'), value: challenged ? i18n._('{submitted} of {total}, challenged', { submitted, total: duty.proofs.length }) : i18n._('{submitted} of {total}', { submitted, total: duty.proofs.length }), bad: challenged },
      { name: i18n._('voting weight'), value: duty.effectiveWeight.toLocaleString('en-US') },
      { name: i18n._('reward weight'), value: duty.paidWeight.toLocaleString('en-US') },
      { name: i18n._('missed sessions'), value: i18n._('{offlineSessions} of {offlineThreshold}', { offlineSessions: record.offlineSessions, offlineThreshold: rules.offlineThreshold }) },
    )
  }
  return <Card variant="muted" size="sm"><Facts rows={rows} /></Card>
}

function ExitTerms({ chain, record, rules, address }: BondInfo & { address: string }) {
  const { facts, height } = chain
  const at = (block: number) => blockAt(block, height, facts.blockSeconds)
  const ends = nextHandover(chain, address)
  const refund = refundBlock(ends ?? height + 1, rules.unbondingDuration, facts.sessionPeriod, facts.sessionOffset)
  return (
    <>
      <Card variant="muted" size="sm" className="mt-2.5">
        <Facts rows={[
          { name: i18n._('estimated end'), value: ends === null ? i18n._('on exit') : at(ends) },
          { name: i18n._('rejoin cooldown'), value: waitToTheMinute(rules.rejoinCooldown, facts.blockSeconds) },
          { name: i18n._('earliest refund'), value: record.bond?.amount ? at(refund) : i18n._('nothing to refund') },
        ]} />
      </Card>
      <p className={WARNING}>
        {ends !== null && i18n._('Keep your node online until all duties end. ')}
        {!!record.bond?.amount && i18n._('Refunds are automatic. Finality and the payout queue can delay payment.')}
      </p>
    </>
  )
}

function keyRows(keys: SessionKeys): Fact[] {
  const rows = [{ name: 'grandpa', value: keys.grandpa }]
  if (keys.imOnline) rows.push({ name: 'im_online', value: keys.imOnline })
  return rows
}

/**
 * The keys a node votes with. The node makes them along with a proof bound to
 * this account, and the dialog only carries both to the chain.
 */
function Keys({ account, signers, tabs, onClose }: ValidatorModalProps & { tabs: ReactNode }) {
  const [draft, patch, drop] = useDraft(`sessionKeys:${account.address}`, { keys: '', proof: '' })
  const { data: facts } = useFacts()
  const { data: set } = useValidators()
  const { data: record } = useValidatorOf(account.address)
  const head = useHead()
  const call = useCall(onClose)
  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)

  const keys = draft.keys.trim()
  const proof = draft.proof.trim()
  const { data: pasted, isError: unreadable } = useReadKeys(keys)
  const proven = isHex(proof) && proof.length > 2
  const operation: Operation | null = pasted && proven ? { kind: 'setKeys', keys, proof } : null

  const height = head?.number ?? 0
  const handover =
    facts && set && record ? nextHandover({ facts, set, record, height }, account.address) : null
  const command = `curl -H "Content-Type: application/json" -d '{"id":1,"jsonrpc":"2.0","method":"author_rotateKeysWithOwner","params":["${publicKeyOf(account.address)}"]}' http://localhost:9944`

  const form = () => {
    if (!pasted) return call.refuse(i18n._('Paste the keys the node answered with'))
    if (!proven) return call.refuse(i18n._('Paste the proof the node answered with'))

    return call.run(submit({ kind: 'setKeys', keys, proof }, call.password), { sent: drop })
  }

  return (
    <CallPage
      title={i18n._('Session keys')}
      doc="validatorJoin"
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      aside={tabs}
      from={signer.address}
      needsPassword={needsPassword}
      operation={operation && wrap(operation)}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <Card variant="muted" size="sm">
        <CardDescription>{i18n._('Registered now')}</CardDescription>
        <Facts
          rows={
            !record
              ? [{ name: i18n._('keys'), value: i18n._('reading the chain…') }]
              : record.keys
                ? keyRows(record.keys)
                : [{ name: i18n._('keys'), value: 'none' }]
          }
        />
      </Card>

      <Card variant="muted" size="sm" className="mt-2.5">
        <CardDescription>{i18n._('Run on the validator node')}</CardDescription>
        <div className="flex items-start gap-1.5">
          <code className="min-w-0 flex-1 font-mono text-[12px] break-all text-muted-foreground">
            {command}
          </code>
          <CopyButton text={command} label={i18n._('Copy the command')} />
        </div>
      </Card>

      <Field label={i18n._('Keys')} className="mt-3.5">
        <Input
          className="font-mono"
          value={draft.keys}
          placeholder="0x…"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => patch({ keys: event.target.value })}
        />
      </Field>
      <FieldError>{unreadable && i18n._('Not the session keys this chain takes')}</FieldError>

      <Field label={i18n._('Proof')}>
        <Input
          className="font-mono"
          value={draft.proof}
          placeholder="0x…"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => patch({ proof: event.target.value })}
        />
      </Field>
      <FieldError>{proof !== '' && !proven && i18n._('Not a 0x hex string')}</FieldError>

      {pasted && (
        <Card variant="muted" size="sm" className="mt-2.5">
          <CardDescription>{i18n._('Pasted')}</CardDescription>
          <Facts rows={keyRows(pasted)} />
        </Card>
      )}

      {handover !== null && (
        <p className={WARNING}>
          {i18n._('The keys in use keep voting until ')}{blockAt(handover, height, facts?.blockSeconds)}{i18n._('. Keep the node holding them running until then.')}
        </p>
      )}

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallPage>
  )
}
