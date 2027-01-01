import { i18n } from '@/i18n'
import { Fragment, useId } from 'react'
import { AmountField } from '@/accounts/AmountField'
import { CallModal, useCall } from '@/accounts/Authorize'
import { ConvictionField } from '@/accounts/ConvictionField'
import type { Account } from '@/accounts/types'
import { useFacts, useFeeEstimate, useSymbol, useTracks } from '@/chain/queries'
import { trackLabel, type Ballot, type Referendum } from '@/chain/governance'
import {
  batched,
  payableOf,
  totalOf,
  type AccountBalance,
  type Conviction,
  type Operation,
} from '@/chain/types'
import { amountOrZero, amountProblem, formatAmount, parseAmount } from '@/lib/balance'
import { cn } from '@/lib/cn'
import { Item, ItemGroup, ItemSeparator } from '@/components/ui/item'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Field as Row, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Check, X, Minus } from 'lucide-react'
import { LEDE } from '@/ui/Modal'
import { Select } from '@/ui/Select'
import { useField } from '@/ui/reopen'
import { connectToSign, useVoter, VoterField } from './Voter'


const SIDES = [
  { id: 'aye', get label() { return i18n._('Aye') } },
  { id: 'nay', get label() { return i18n._('Nay') } },
  { id: 'abstain', get label() { return i18n._('Abstain') } },
] as const

type Side = (typeof SIDES)[number]['id']

/**
 * EIP-1559 wallets check twice the base fee up front, and a conviction vote
 * freezes what sits behind it, so an EVM voter keeps four fees clear to submit
 * now and still pass the pool check when unlocking later.
 */
export function evmVotable(
  votable: bigint,
  payable: bigint,
  fee: bigint | undefined,
): bigint | undefined {
  if (fee === undefined) return undefined
  if (payable < 2n * fee || votable <= 4n * fee) return 0n
  return votable - 4n * fee
}

interface VoteProps {
  referendum: Referendum
  accounts: readonly Account[]
  balances: Record<string, AccountBalance>
  onClose: () => void
}

/**
 * Conviction scales vote weight and sets the lock period for winning votes.
 * Abstentions count toward support only.
 */
export function VoteModal({ referendum, accounts, balances, onClose }: VoteProps) {
  const symbol = useSymbol()
  const { data: facts } = useFacts()
  const { data: tracks } = useTracks()
  const [address, setAddress] = useField('address', accounts[0]?.address ?? '')
  const [side, setSide] = useField<Side>('side', 'aye')
  const sideId = useId()
  const [conviction, setConviction] = useField<Conviction>('conviction', 'Locked1x')
  const [amount, setAmount] = useField('amount', '')
  const call = useCall(onClose)

  const voter = useVoter(accounts, address)
  const account = voter.account
  const signerAddress = voter.signer?.address ?? ''
  const balance = account ? balances[account.address] : undefined
  const votable = balance ? totalOf(balance) : 0n
  const payable = balance ? payableOf(balance, facts?.existentialDeposit ?? 0n) : 0n

  const ballotFor = (planck: bigint): Ballot =>
    side === 'abstain' ? { kind: 'abstain', amount: planck } : { kind: side, conviction, amount: planck }

  const viaEvm = account?.source === 'evm'
  const probe = voter.wrap({ kind: 'vote', poll: referendum.index, ballot: ballotFor(1n) })
  const { data: evmFee } = useFeeEstimate(
    viaEvm && signerAddress ? signerAddress : undefined,
    viaEvm && account ? probe : null,
  )
  const maxVote = !account
    ? undefined
    : viaEvm
      ? evmVotable(votable, payable, facts ? evmFee : undefined)
      : votable

  const form = () => {
    if (!account) return call.refuse(connectToSign())
    const problem = amountProblem(amount)
    if (problem) return call.refuse(problem)
    const planck = parseAmount(amount)
    if (planck > votable) return call.refuse(i18n._('Enter an amount within what this account holds'))
    if (maxVote === undefined) return false
    if (planck > maxVote) return call.refuse(i18n._('Enter an amount that leaves room for the fees'))

    return call.run(
      voter.submit({ kind: 'vote', poll: referendum.index, ballot: ballotFor(planck) }, call.password),
    )
  }

  return (
    <CallModal
      title={i18n._('Vote on referendum {index}', { index: referendum.index })}
      doc="vote"
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      disabled={!account || maxVote === undefined}
      footNote={!account ? connectToSign() : undefined}
      from={signerAddress}
      needsPassword={voter.needsPassword}
      operation={
        account
          ? voter.wrap({
              kind: 'vote',
              poll: referendum.index,
              ballot: ballotFor(amountOrZero(amount) || 1n),
            })
          : null
      }
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>
        {i18n._('{track}. Your vote locks the amount you enter. Only winning votes at 1x or higher add a lock period after the referendum ends.', { track: trackLabel(tracks, referendum.track) })}
      </p>

      <VoterField
        accounts={accounts}
        voter={voter}
        onChange={setAddress}
        aside={
          !account
            ? undefined
            : maxVote === undefined
              ? i18n._('Estimating…')
              : i18n._('{maxVote} {symbol} to vote', { maxVote: formatAmount(maxVote, { precision: 4 }), symbol })
        }
      />

      <FieldSet className="mt-3.5">
        <FieldLegend>{i18n._('Vote')}</FieldLegend>
        <RadioGroup
          value={side}
          onValueChange={(value) => setSide(value as Side)}
          className="flex flex-wrap gap-x-3.5 gap-y-1.5"
        >
          {SIDES.map((option) => (
            <Row key={option.id} orientation="horizontal" className="w-fit gap-1.5">
              <RadioGroupItem id={`${sideId}-${option.id}`} value={option.id} />
              <FieldLabel htmlFor={`${sideId}-${option.id}`}>{option.label}</FieldLabel>
            </Row>
          ))}
        </RadioGroup>
      </FieldSet>

      {/* An abstain carries no conviction, so there is nothing to choose */}
      {side !== 'abstain' && (
        <ConvictionField value={conviction} onChange={setConviction} />
      )}

      <AmountField label={i18n._('Amount')} value={amount} onChange={setAmount} max={maxVote} />
    </CallModal>
  )
}

/** Withdraws a vote from a running referendum without starting a conviction period. */
export function RemoveVoteModal({
  referendum,
  accounts,
  onClose,
}: {
  referendum: Referendum
  accounts: readonly Account[]
  onClose: () => void
}) {
  const [address, setAddress] = useField('address', accounts[0]?.address ?? '')
  const call = useCall(onClose)

  const voter = useVoter(accounts, address)
  const signerAddress = voter.signer?.address ?? ''
  const operation = {
    kind: 'removeVote',
    track: referendum.track,
    poll: referendum.index,
  } as const

  const form = () => call.run(voter.submit(operation, call.password))

  return (
    <CallModal
      title={i18n._('Take back the vote on {index}', { index: referendum.index })}
      doc="vote"
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      disabled={!voter.account}
      footNote={!voter.account ? connectToSign() : undefined}
      from={signerAddress}
      needsPassword={voter.needsPassword}
      operation={voter.account ? voter.wrap(operation) : null}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>
        {i18n._('Your vote stops counting without starting a new lock period. After signing, choose Release vote locks on your account card. Other locks may still apply.')}
      </p>

      <VoterField accounts={accounts} voter={voter} onChange={setAddress} />
    </CallModal>
  )
}

const CHOICES = [
  { value: 'skip', get label() { return i18n._('Skip') }, tone: 'text-dim', mark: null },
  { value: 'aye', get label() { return i18n._('Aye') }, tone: 'text-good', mark: <Check strokeWidth={2.4} /> },
  { value: 'nay', get label() { return i18n._('Nay') }, tone: 'text-destructive', mark: <X strokeWidth={2.4} /> },
  { value: 'abstain', get label() { return i18n._('Abstain') }, tone: 'text-primary', mark: <Minus strokeWidth={2.4} /> },
] as const

type Choice = (typeof CHOICES)[number]

/** Skip keeps an empty box so every row reads from the same left edge. */
const marked = (choice: Choice) => (
  <span className={cn('flex size-3.5 shrink-0', choice.tone)}>{choice.mark}</span>
)

const choiceFor = (side: Side | undefined): Choice =>
  CHOICES.find((choice) => choice.value === side) ?? CHOICES[0]

const CHOICE_OPTIONS = CHOICES.map((choice) => ({
  value: choice.value,
  label: choice.label,
  icon: marked(choice),
}))

/**
 * One ballot over several referenda. pallet_conviction_voting takes the largest
 * vote in a class as the lock rather than the sum of them, so the same amount
 * riding every one of these costs the account that amount once.
 */
export function VoteManyModal({
  referenda,
  accounts,
  balances,
  onClose,
}: {
  referenda: Referendum[]
  accounts: readonly Account[]
  balances: Record<string, AccountBalance>
  onClose: () => void
}) {
  const symbol = useSymbol()
  const { data: facts } = useFacts()
  const { data: tracks } = useTracks()
  const [address, setAddress] = useField('address', accounts[0]?.address ?? '')
  const [conviction, setConviction] = useField<Conviction>('conviction', 'Locked1x')
  const [amount, setAmount] = useField('amount', '')
  const [sides, setSides] = useField<Record<number, Side>>('sides', {})
  const call = useCall(onClose)

  const voter = useVoter(accounts, address)
  const account = voter.account
  const signerAddress = voter.signer?.address ?? ''
  const balance = account ? balances[account.address] : undefined
  const votable = balance ? totalOf(balance) : 0n
  const payable = balance ? payableOf(balance, facts?.existentialDeposit ?? 0n) : 0n
  const chosen = referenda.filter((referendum) => sides[referendum.index])

  const ballotFor = (planck: bigint, side: Side): Ballot =>
    side === 'abstain'
      ? { kind: 'abstain', amount: planck }
      : { kind: side, conviction, amount: planck }

  const callsFor = (planck: bigint): Operation[] =>
    chosen.map((referendum) => ({
      kind: 'vote',
      poll: referendum.index,
      ballot: ballotFor(planck, sides[referendum.index] as Side),
    }))

  const viaEvm = account?.source === 'evm'
  const sampleCalls =
    chosen.length > 0
      ? callsFor(1n)
      : referenda[0]
        ? [{ kind: 'vote' as const, poll: referenda[0].index, ballot: ballotFor(1n, 'aye') }]
        : []
  const probe = sampleCalls.length > 0 ? voter.wrap(batched(sampleCalls)) : null
  const { data: evmFee } = useFeeEstimate(
    viaEvm && signerAddress ? signerAddress : undefined,
    viaEvm && account ? probe : null,
  )
  const maxVote = !account
    ? undefined
    : viaEvm
      ? evmVotable(votable, payable, facts ? evmFee : undefined)
      : votable

  const form = () => {
    if (!account) return call.refuse(connectToSign())
    if (chosen.length === 0) return call.refuse(i18n._('Say how at least one of these should go'))

    const problem = amountProblem(amount)
    if (problem) return call.refuse(problem)
    const planck = parseAmount(amount)
    if (planck > votable) return call.refuse(i18n._('Enter an amount within what this account holds'))
    if (maxVote === undefined) return false
    if (planck > maxVote) return call.refuse(i18n._('Enter an amount that leaves room for the fees'))

    return call.run(voter.submit(batched(callsFor(planck)), call.password))
  }

  return (
    <CallModal
      title={i18n._('Batch vote')}
      doc="batchVote"
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      disabled={!account || maxVote === undefined}
      footNote={!account ? connectToSign() : undefined}
      width={640}
      from={signerAddress}
      needsPassword={voter.needsPassword}
      operation={
        account && chosen.length > 0 ? voter.wrap(batched(callsFor(amountOrZero(amount) || 1n))) : null
      }
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>
        {i18n._('The same amount is locked once across all these votes. Only winning votes at 1x or higher add a lock period, starting when each referendum ends.')}
      </p>

      <VoterField
        accounts={accounts}
        voter={voter}
        onChange={setAddress}
        aside={
          !account
            ? undefined
            : maxVote === undefined
              ? i18n._('Estimating…')
              : i18n._('{maxVote} {symbol} to vote', { maxVote: formatAmount(maxVote, { precision: 4 }), symbol })
        }
      />

      <ItemGroup variant="outline" className="mt-3.5">
        {referenda.map((referendum, index) => {
          const choice = choiceFor(sides[referendum.index])

          return (
            <Fragment key={referendum.index}>
              {index > 0 && <ItemSeparator />}
              <Item className="gap-2.5">
                <span className="font-mono text-[12.5px] font-bold text-dim">#{referendum.index}</span>
                <span className="min-w-0 flex-1 truncate text-[13px]">
                  {referendum.title ?? trackLabel(tracks, referendum.track)}
                </span>
                <Select
                  value={choice.value}
                  onValueChange={(value) =>
                    setSides((held) => {
                      const { [referendum.index]: gone, ...rest } = held
                      return value === 'skip' ? rest : { ...rest, [referendum.index]: value as Side }
                    })
                  }
                  options={CHOICE_OPTIONS}
                  label={i18n._('Vote on referendum {index}', { index: referendum.index })}
                  variant="boxed"
                  className={cn('w-[120px]', choice.tone)}
                >
                  {marked(choice)}
                </Select>
              </Item>
            </Fragment>
          )
        })}
      </ItemGroup>

      <div className="mt-3.5 grid grid-cols-2 gap-x-3.5 gap-y-2.5 *:mt-0 max-[560px]:grid-cols-1">
        <ConvictionField value={conviction} onChange={setConviction} />

        <AmountField label={i18n._('Amount')} value={amount} onChange={setAmount} max={maxVote} />
      </div>
    </CallModal>
  )
}
