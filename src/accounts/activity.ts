import { msg } from '@lingui/core/macro'
import { i18n } from '@/i18n'
import { weightOf, type Motion } from '@/chain/governance'
import { IDENTITY_FIELDS, LABELS, type IdentityInfo } from '@/chain/identity'
import type { CallArg, Operation, TxStage } from '@/chain/types'
import { endsAt } from '@/chain/vesting'
import { shorten } from '@/lib/address'
import { formatAmount } from '@/lib/balance'

/** How far a call got, for a log of calls that are over. */
export const STAGES: Record<TxStage, string> = {
  get signed() { return i18n._('signed') },
  get broadcast() { return i18n._('sent to the network') },
  get inBlock() { return i18n._('in a block') },
  get finalized() { return i18n._('final') },
}

/** The same walk while it is still being walked. */
export const WORKING: Record<TxStage, string> = {
  get signed() { return i18n._('Signing') },
  get broadcast() { return i18n._('Broadcasting') },
  get inBlock() { return i18n._('Being included') },
  get finalized() { return i18n._('Done') },
}

/** What to say once the chain has settled it, since each call ends differently. */
export const SETTLED: Record<Operation['kind'], string> = {
  get transfer() { return i18n._('Transfer confirmed') },
  get transferAll() { return i18n._('Transfer confirmed') },
  get claim() { return i18n._('EVM balance claimed') },
  get claimFallback() { return i18n._('Funds claimed') },
  get sendToken() { return i18n._('Token transfer confirmed') },
  get delegate() { return i18n._('Votes delegated') },
  get undelegate() { return i18n._('Delegation ended') },
  get addProxy() { return i18n._('Proxy added') },
  get removeProxy() { return i18n._('Proxy removed') },
  get registerIdentity() { return i18n._('Identity registered') },
  get clearIdentity() { return i18n._('Identity cleared') },
  get requestJudgement() { return i18n._('Registrar asked') },
  get provideJudgement() { return i18n._('Judgement recorded') },
  get cancelJudgement() { return i18n._('Request withdrawn') },
  get setFee() { return i18n._('Judgement fee set') },
  get setKeys() { return i18n._('Session keys registered') },
  get lockStake() { return i18n._('Queued for the validator set') },
  get bondStake() { return i18n._('Queued for the validator set') },
  get increaseBond() { return i18n._('Validator bond increased') },
  get requestExit() { return i18n._('Leaving the validator set') },
  get vote() { return i18n._('Vote counted') },
  get removeVote() { return i18n._('Vote taken back') },
  get removeOtherVote() { return i18n._('Vote taken back') },
  get unlock() { return i18n._('Balance unlocked') },
  get decisionDeposit() { return i18n._('Decision deposit placed') },
  get payout() { return i18n._('Treasury spend paid') },
  get refundSubmission() { return i18n._('Submission deposit returned') },
  get refundDecision() { return i18n._('Decision deposit returned') },
  get unnotePreimage() { return i18n._('Preimage cleared') },
  get multisigApprove() { return i18n._('Signature added') },
  get multisigApproveData() { return i18n._('Signature added') },
  get multisigCancel() { return i18n._('Multisig call called off') },
  get asProxy() { return i18n._('Sent as the proxied account') },
  get setSubs() { return i18n._('Sub accounts saved') },
  get quitSub() { return i18n._('Parent identity rejected') },
  get vest() { return i18n._('Vested balance unlocked') },
  get vestOther() { return i18n._('Vested balance unlocked') },
  get vestedTransfer() { return i18n._('Vesting schedule granted') },
  get proposeBounty() { return i18n._('Bounty proposed') },
  get acceptCurator() { return i18n._('Curator role accepted') },
  get awardBounty() { return i18n._('Bounty awarded') },
  get claimBounty() { return i18n._('Bounty paid out') },
  get unassignCurator() { return i18n._('Curator stood down') },
  get extendBounty() { return i18n._('Bounty expiry extended') },
  get addChild() { return i18n._('Child bounty added') },
  get proposeChildCurator() { return i18n._('Child curator asked') },
  get acceptChildCurator() { return i18n._('Child curator role accepted') },
  get awardChild() { return i18n._('Child bounty awarded') },
  get claimChild() { return i18n._('Child bounty paid out') },
  get unassignChildCurator() { return i18n._('Child curator stood down') },
  get closeChild() { return i18n._('Child bounty closed') },
  get propose() { return i18n._('Referendum opened') },
  get editMetadata() { return i18n._('Referendum text updated') },
  get batch() { return i18n._('All of it went through') },
}

/** What this tab has sent, as a heading and the lines under it. */
export interface DescribeOptions {
  /**
   * Addresses in full rather than shortened. What is about to be signed has to
   * be checked against something, and two addresses that share a head and a
   * tail are cheap to come by.
   */
  whole?: boolean
}

export interface Described {
  title: string
  fields: CallArg[]
}

const FIELD_NAMES = {
  amount: msg`amount`,
  keys: msg`keys`,
  to: msg`to`,
  for: msg`for`,
  track: msg`track`,
  conviction: msg`conviction`,
  type: msg`type`,
  'filled in': msg`filled in`,
  'checked for': msg`checked for`,
  'paid to': msg`paid to`,
  registrar: msg`registrar`,
  'max fee': msg`max fee`,
  subs: msg`subs`,
  bounty: msg`bounty`,
  'out of bounty': msg`out of bounty`,
  curator: msg`curator`,
  fee: msg`fee`,
  ends: msg`ends`,
  target: msg`target`,
  judgement: msg`judgement`,
  added: msg`added`,
  vote: msg`vote`,
  referendum: msg`referendum`,
  spend: msg`spend`,
  preimage: msg`preimage`,
  call: msg`call`,
  signatures: msg`signatures`,
  title: msg`title`,
  paid: msg`paid`,
  cancels: msg`cancels`,
  kills: msg`kills`,
  'adds registrar': msg`adds registrar`,
  'removes registrar': msg`removes registrar`,
  'adds authority': msg`adds authority`,
  suffix: msg`suffix`,
  allocation: msg`allocation`,
  'removes authority': msg`removes authority`,
}

type Fields = Partial<Record<keyof typeof FIELD_NAMES, string>>

/** Field order is the order it is written in, which is the order it reads in. */
const row = (fields: Fields): CallArg[] =>
  (Object.keys(fields) as (keyof Fields)[]).map((key) => ({
    name: i18n._(FIELD_NAMES[key]),
    value: fields[key]!,
  }))

/** A call folded onto one line, for a batch that would otherwise nest a table. */
const line = (part: Described) => part.fields.map((field) => field.value).join(', ')

export function describe(
  operation: Operation,
  symbol: string,
  options: DescribeOptions = {},
): Described {
  const track = (id: number) => i18n._('Track {id}', { id })
  const amount = (planck: bigint) => `${formatAmount(planck, { precision: 4 })} ${symbol}`
  const who = (address: string) => shorten(address, { full: options.whole })

  // How many of the set have to sign. This tab has no idea how many already
  // have, and a bare ratio here reads as though it did
  const signatures = (threshold: number, others: string[]) =>
    i18n._('any {threshold} of {value2}', { threshold, value2: others.length + 1 })

  switch (operation.kind) {
    case 'transfer':
      return {
        title: i18n._('Transfer'),
        fields: row({ amount: amount(operation.amount), to: who(operation.to) }),
      }
    case 'transferAll':
      return {
        title: i18n._('Transfer all'),
        fields: row({ amount: i18n._('everything'), to: who(operation.to) }),
      }
    case 'claim':
      return { title: i18n._('Claim an EVM balance'), fields: row({ for: who(operation.h160) }) }
    case 'claimFallback':
      return { title: i18n._('Claim from the EVM address'), fields: row({ to: who(operation.to) }) }
    case 'sendToken': {
      const { token } = operation
      return {
        title: i18n._('Send {symbol}', { symbol: token.symbol }),
        fields: row({
          amount: `${formatAmount(operation.amount, { decimals: token.decimals, precision: token.decimals, pad: false })} ${token.symbol}`,
          to: who(operation.to),
        }),
      }
    }
    case 'delegate':
      return {
        title: i18n._('Delegate votes'),
        fields: row({
          track: track(operation.delegation.track),
          to: who(operation.delegation.to),
          amount: amount(operation.delegation.amount),
          conviction: weightOf(operation.delegation.conviction),
        }),
      }
    case 'undelegate':
      return { title: i18n._('Take a delegation back'), fields: row({ track: track(operation.track) }) }
    case 'addProxy':
      return {
        title: i18n._('Add proxy'),
        fields: row({ type: operation.proxy.type, to: who(operation.proxy.delegate) }),
      }
    case 'removeProxy':
      return {
        title: i18n._('Remove proxy'),
        fields: row({ type: operation.proxy.type, to: who(operation.proxy.delegate) }),
      }
    case 'registerIdentity':
      return {
        title: i18n._('Set identity'),
        fields: row(
          operation.pay
            ? {
                'filled in': filled(operation.info),
                'checked for': amount(operation.pay.amount),
                'paid to': who(operation.pay.to),
              }
            : operation.registrar === null
              ? { 'filled in': filled(operation.info) }
              : {
                  'filled in': filled(operation.info),
                  registrar: String(operation.registrar.index),
                  'max fee': amount(operation.registrar.maxFee),
                },
        ),
      }
    case 'setSubs':
      // A row apiece, since what a sub is called and where it lives is the
      // whole of what this call carries
      return {
        title: i18n._('Set the sub accounts'),
        fields:
          operation.subs.length === 0
            ? row({ subs: i18n._('none') })
            : operation.subs.map((sub) => ({ name: sub.name || i18n._('no name'), value: who(sub.address) })),
      }
    case 'proposeBounty':
      return {
        title: i18n._('Propose a bounty'),
        fields: row({ amount: amount(operation.value), for: operation.description }),
      }
    case 'acceptCurator':
      return { title: i18n._('Take on a bounty'), fields: row({ bounty: String(operation.bounty) }) }
    case 'awardBounty':
      return {
        title: i18n._('Award a bounty'),
        fields: row({ bounty: String(operation.bounty), to: who(operation.beneficiary) }),
      }
    case 'claimBounty':
      return { title: i18n._('Claim a bounty'), fields: row({ bounty: String(operation.bounty) }) }
    case 'unassignCurator':
      return { title: i18n._('Stand down as curator'), fields: row({ bounty: String(operation.bounty) }) }
    case 'extendBounty':
      return { title: i18n._('Extend a bounty'), fields: row({ bounty: String(operation.bounty) }) }
    case 'addChild':
      return {
        title: i18n._('Add a child bounty'),
        fields: row({ 'out of bounty': String(operation.bounty), amount: amount(operation.value) }),
      }
    case 'proposeChildCurator':
      return {
        title: i18n._('Ask somebody to curate a child bounty'),
        fields: row({
          bounty: `${operation.bounty}.${operation.child}`,
          curator: who(operation.curator),
          fee: amount(operation.fee),
        }),
      }
    case 'acceptChildCurator':
      return {
        title: i18n._('Take on a child bounty'),
        fields: row({ bounty: `${operation.bounty}.${operation.child}` }),
      }
    case 'awardChild':
      return {
        title: i18n._('Award a child bounty'),
        fields: row({
          bounty: `${operation.bounty}.${operation.child}`,
          to: who(operation.beneficiary),
        }),
      }
    case 'claimChild':
      return {
        title: i18n._('Claim a child bounty'),
        fields: row({ bounty: `${operation.bounty}.${operation.child}` }),
      }
    case 'unassignChildCurator':
      return {
        title: i18n._('Stand down from a child bounty'),
        fields: row({ bounty: `${operation.bounty}.${operation.child}` }),
      }
    case 'closeChild':
      return {
        title: i18n._('Close a child bounty'),
        fields: row({ bounty: `${operation.bounty}.${operation.child}` }),
      }
    case 'vest':
      return { title: i18n._('Unlock vested balance'), fields: [] }
    case 'vestOther':
      return { title: i18n._('Unlock vested balance'), fields: row({ for: who(operation.target) }) }
    case 'vestedTransfer':
      return {
        title: i18n._('Grant a vesting schedule'),
        fields: row({
          amount: amount(operation.schedule.locked),
          to: who(operation.to),
          ends: i18n._('block {end}', { end: endsAt(operation.schedule).toLocaleString('en-US') }),
        }),
      }
    case 'quitSub':
      return { title: i18n._('Reject the parent identity'), fields: [] }
    case 'clearIdentity':
      return { title: i18n._('Clear identity'), fields: [] }
    case 'requestJudgement':
      return {
        title: i18n._('Ask a registrar'),
        fields: row({
          registrar: String(operation.registrar),
          'max fee': amount(operation.maxFee),
        }),
      }
    case 'provideJudgement':
      return {
        title: i18n._('Judge an identity'),
        fields: row({
          registrar: String(operation.registrar),
          target: who(operation.target),
          judgement: operation.judgement,
          'filled in': filled(operation.info),
        }),
      }
    case 'cancelJudgement':
      return { title: i18n._('Withdraw the request'), fields: row({ registrar: String(operation.registrar) }) }
    case 'setFee':
      return {
        title: i18n._('Set the judgement fee'),
        fields: row({ registrar: String(operation.registrar), fee: amount(operation.fee) }),
      }
    case 'setKeys':
      return {
        title: i18n._('Set session keys'),
        fields: row({ keys: shorten(operation.keys, { full: options.whole }) }),
      }
    case 'lockStake':
      return { title: i18n._('Join the validator set'), fields: [] }
    case 'bondStake':
    case 'increaseBond':
      return {
        title: operation.kind === 'bondStake' ? i18n._('Join the validator set') : i18n._('Increase validator bond'),
        fields: row({ added: amount(operation.amount) }),
      }
    case 'requestExit':
      return { title: i18n._('Leave the validator set'), fields: [] }
    case 'vote':
      return {
        title: i18n._('Vote on referendum {poll}', { poll: operation.poll }),
        fields: row(
          operation.ballot.kind === 'abstain'
            ? { vote: i18n._('abstain'), amount: amount(operation.ballot.amount) }
            : {
                vote: operation.ballot.kind,
                amount: amount(operation.ballot.amount),
                conviction: weightOf(operation.ballot.conviction),
              },
        ),
      }
    case 'removeVote':
      return {
        title: i18n._('Take back the vote on {poll}', { poll: operation.poll }),
        fields: row({ track: track(operation.track) }),
      }
    case 'removeOtherVote':
      return {
        title: i18n._('Take back the vote on {poll}', { poll: operation.poll }),
        fields: row({ track: track(operation.track), for: who(operation.target) }),
      }
    case 'unlock':
      return {
        title: i18n._('Unlock'),
        fields: row({ track: track(operation.track), for: who(operation.target) }),
      }
    case 'decisionDeposit':
      return { title: i18n._('Place the decision deposit'), fields: row({ referendum: String(operation.poll) }) }
    case 'payout':
      return { title: i18n._('Pay out a treasury spend'), fields: row({ spend: String(operation.spend) }) }
    case 'refundSubmission':
      return {
        title: i18n._('Return the submission deposit'),
        fields: row({ referendum: String(operation.poll) }),
      }
    case 'refundDecision':
      return {
        title: i18n._('Return the decision deposit'),
        fields: row({ referendum: String(operation.poll) }),
      }
    case 'unnotePreimage':
      return { title: i18n._('Clear a preimage'), fields: row({ preimage: operation.hash }) }
    case 'multisigApprove': {
      const inner = describe(operation.call, symbol, options)
      return {
        title: i18n._('Sign {value}', { value: inner.title.toLowerCase() }),
        fields: [
          ...inner.fields,
          { name: i18n._('signatures'), value: signatures(operation.threshold, operation.others) },
        ],
      }
    }
    case 'multisigApproveData':
      return {
        title: i18n._('Sign a call this multisig has waiting'),
        fields: row({
          call: operation.label,
          signatures: signatures(operation.threshold, operation.others),
        }),
      }
    case 'multisigCancel':
      return {
        title: i18n._('Call off a multisig call'),
        fields: row({ call: operation.callHash }),
      }
    case 'asProxy': {
      const inner = describe(operation.call, symbol, options)
      return { title: inner.title, fields: [...inner.fields, { name: i18n._('as'), value: who(operation.real) }] }
    }
    case 'propose':
      return {
        title: i18n._('Open a referendum'),
        fields: row({ ...runs(operation.motion, amount, who), track: track(operation.track) }),
      }
    case 'editMetadata':
      return {
        title: i18n._('Edit the text of referendum {poll}', { poll: operation.poll }),
        fields: row({ title: operation.title }),
      }
    case 'batch': {
      // Every call is written out, since a count says nothing about where the
      // money went. A title carries what its own fields leave out, such as
      // which referendum a vote is on, so calls only let the header speak for
      // them when they all say the same thing
      const parts = operation.calls.map((call) => describe(call, symbol, options))
      const [first] = parts
      if (!first) return { title: i18n._('Nothing'), fields: [] }
      if (parts.length === 1) return first

      const alike = parts.every((part) => part.title === first.title)
      return {
        title: alike ? first.title : i18n._('{value} calls', { value: parts.length }),
        fields: parts.map((part, index) => ({
          name: alike ? String(index + 1) : part.title,
          value: line(part),
        })),
      }
    }
  }
}

function runs(
  motion: Motion,
  amount: (planck: bigint) => string,
  who: (address: string) => string,
): Fields {
  switch (motion.kind) {
    case 'spend': {
      const asked = motion.payouts.reduce((sum, payout) => sum + payout.amount, 0n)
      const staged = motion.payouts.length > 1 ? { paid: i18n._('over {count} payouts', { count: motion.payouts.length }) } : {}
      // One name when they all go to the same place, a count when they do not
      const payees = new Set(motion.payouts.map((payout) => payout.beneficiary))
      const [only] = [...payees]
      return {
        amount: amount(asked),
        ...staged,
        to: payees.size === 1 && only ? who(only) : i18n._('{size} accounts', { size: payees.size }),
      }
    }
    case 'remark':
      return {}
    case 'cancel':
      return { cancels: String(motion.poll) }
    case 'kill':
      return { kills: String(motion.poll) }
    case 'addRegistrar':
      return { 'adds registrar': who(motion.account) }
    case 'removeRegistrar':
      return { 'removes registrar': String(motion.registrar) }
    case 'addUsernameAuthority':
      return {
        'adds authority': who(motion.authority),
        suffix: motion.suffix,
        allocation: String(motion.allocation),
      }
    case 'removeUsernameAuthority':
      return { 'removes authority': who(motion.authority), suffix: motion.suffix }
  }
}

const filled = (info: IdentityInfo) =>
  IDENTITY_FIELDS.filter((field) => info[field] !== '')
    .map((field) => LABELS[field])
    .join(', ') || i18n._('nothing')
