import { i18n } from '@/i18n'
import { AmountField } from '@/accounts/AmountField'
import { CallModal, useCall } from '@/accounts/Authorize'
import type { Account } from '@/accounts/types'
import type { Bounty, ChildBounty } from '@/chain/bounties'
import { useSymbol } from '@/chain/queries'
import type { Operation } from '@/chain/types'
import { resolveAddress } from '@/lib/address'
import { amountOrZero, amountProblem, formatAmount, parseAmount } from '@/lib/balance'
import { LEDE } from '@/ui/Modal'
import { Field } from '@/ui/Field'
import { useField } from '@/ui/reopen'
import { Input } from '@/components/ui/input'
import { connectToSign, useVoter, VoterField } from './Voter'
import { AddressField } from '@/accounts/AddressField'
import type { BountyAct, ChildAct } from './BountyCard'

/** What the form has to ask for on top of the account signing it. */
type Wants = 'nothing' | 'beneficiary' | 'piece' | 'curator'

interface Ask {
  title: string
  note: string
  wants: Wants
}

const ASKS: Record<BountyAct | ChildAct, Ask> = {
  accept: {
    get title() { return i18n._('Take on the bounty') },
    get note() { return i18n._('Taking it on holds a deposit worked out from the fee, and it comes back when the bounty is awarded or you stand down before anybody complains.') },
    wants: 'nothing',
  },
  award: {
    get title() { return i18n._('Award the bounty') },
    get note() { return i18n._('The beneficiary is paid after a delay, and the curator fee comes out of the total rather than on top of it.') },
    wants: 'beneficiary',
  },
  claim: {
    get title() { return i18n._('Pay out the bounty') },
    get note() { return i18n._('The delay is up. Anybody may sign this, and the money goes to the beneficiary either way.') },
    wants: 'nothing',
  },
  unassign: {
    get title() { return i18n._('Stand down as curator') },
    get note() { return i18n._('The bounty goes back to looking for a curator. Standing down after the update was due costs the deposit.') },
    wants: 'nothing',
  },
  extend: {
    get title() { return i18n._('Extend the bounty') },
    get note() { return i18n._('Puts the next update off, which is what keeps a bounty from looking abandoned.') },
    wants: 'nothing',
  },
  addChild: {
    get title() { return i18n._('Split off a piece') },
    get note() { return i18n._('A child bounty comes out of what the parent holds, and the parent curator names who runs it. Nothing here waits on governance.') },
    wants: 'piece',
  },
  propose: {
    get title() { return i18n._('Name a curator') },
    get note() { return i18n._('The fee comes out of what the child bounty pays, and the account named has to accept before it is theirs.') },
    wants: 'curator',
  },
  close: {
    get title() { return i18n._('Close the child bounty') },
    get note() { return i18n._('What it holds goes back to the parent bounty. One already awarded cannot be closed.') },
    wants: 'nothing',
  },
}

/** A bounty and what to do about it, or a piece of one and what to do about that. */
export type Job =
  | { bounty: Bounty; call: BountyAct }
  | { child: ChildBounty; call: ChildAct }

/**
 * Everything a curator or a beneficiary does about a bounty or a piece of one.
 * They are one call each, so the dialog is the same dialog with a different
 * question on it.
 */
export function BountyModal({
  job,
  accounts,
  onClose,
}: {
  job: Job
  accounts: readonly Account[]
  onClose: () => void
}) {
  const symbol = useSymbol()
  const ask = ASKS[job.call]
  const target = 'child' in job ? job.child : job.bounty
  const bounty = 'child' in job ? job.child.parent : job.bounty.index

  const [address, setAddress] = useField('address', target.curator ?? accounts[0]?.address ?? '')
  const [beneficiary, setBeneficiary] = useField('beneficiary', '')
  const [amount, setAmount] = useField('amount', '')
  const [description, setDescription] = useField('description', '')
  const [curator, setCurator] = useField('curator', '')
  const [fee, setFee] = useField('fee', '')
  const call = useCall(onClose)

  const voter = useVoter(accounts, address)
  const activeAddress = voter.account?.address ?? ''

  // A fee is quoted against a call the form may not have filled in yet, so the
  // probe carries the signer wherever an address is still to be typed
  const build = (target: string, planck: bigint): Operation => {
    if ('child' in job) {
      const child = job.child.index
      switch (job.call) {
        case 'accept':
          return { kind: 'acceptChildCurator', bounty, child }
        case 'award':
          return { kind: 'awardChild', bounty, child, beneficiary: target }
        case 'claim':
          return { kind: 'claimChild', bounty, child }
        case 'unassign':
          return { kind: 'unassignChildCurator', bounty, child }
        case 'propose':
          return { kind: 'proposeChildCurator', bounty, child, curator: target, fee: planck }
        case 'close':
          return { kind: 'closeChild', bounty, child }
      }
    }
    switch (job.call) {
      case 'accept':
        return { kind: 'acceptCurator', bounty }
      case 'award':
        return { kind: 'awardBounty', bounty, beneficiary: target }
      case 'claim':
        return { kind: 'claimBounty', bounty }
      case 'unassign':
        return { kind: 'unassignCurator', bounty }
      case 'extend':
        return { kind: 'extendBounty', bounty }
      case 'addChild':
        return { kind: 'addChild', bounty, value: planck, description }
    }
  }

  const probe = build(activeAddress, amountOrZero(job.call === 'propose' ? fee : amount))

  const form = () => {
    if (!voter.account) return call.refuse(connectToSign())
    if (ask.wants === 'beneficiary') {
      const paid = resolveAddress(beneficiary)
      if (!paid) return call.refuse(i18n._('Enter the Numen or EVM address it would go to'))
      return call.run(voter.submit(build(paid, 0n), call.password))
    }

    if (ask.wants === 'piece') {
      if (description.trim() === '') {
        return call.refuse(i18n._('Say what the piece is for, since that is all the list shows'))
      }
      const problem = amountProblem(amount)
      if (problem) return call.refuse(problem)
      return call.run(voter.submit(build(activeAddress, parseAmount(amount)), call.password))
    }

    if (ask.wants === 'curator') {
      const named = resolveAddress(curator)
      if (!named) return call.refuse(i18n._('Enter the Numen or EVM address that would run it'))
      const problem = amountProblem(fee, 0n)
      if (problem) return call.refuse(problem)
      return call.run(voter.submit(build(named, parseAmount(fee)), call.password))
    }

    return call.run(voter.submit(probe, call.password))
  }

  return (
    <CallModal
      title={ask.title}
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      disabled={!voter.account}
      footNote={
        !voter.account
          ? connectToSign()
          : `${'child' in job ? i18n._('Bounty {bounty}.{index}', { bounty, index: job.child.index }) : i18n._('Bounty {bounty}', { bounty })}, ${formatAmount(target.value, { precision: 0 })} ${symbol}`
      }
      from={voter.signer?.address ?? ''}
      needsPassword={voter.needsPassword}
      operation={voter.account ? voter.wrap(probe) : null}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>{ask.note}</p>

      <VoterField accounts={accounts} voter={voter} onChange={setAddress} allowEvm={false} />

      {ask.wants === 'beneficiary' && (
        <AddressField
          label={i18n._('Paid to')}
          value={beneficiary}
          onChange={setBeneficiary}
          accounts={accounts}
        />
      )}

      {ask.wants === 'piece' && (
        <>
          <Field label={i18n._('What it is for')}>
            <Input
              value={description}
              placeholder={i18n._('Write the faucet a status page')}
              autoComplete="off"
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <AmountField label={i18n._('Amount')} value={amount} onChange={setAmount} />
        </>
      )}

      {ask.wants === 'curator' && (
        <>
          <AddressField
          label={i18n._('Curated by')}
          value={curator}
          onChange={setCurator}
          accounts={accounts}
        />
          <AmountField label={i18n._('Their fee')} value={fee} onChange={setFee} />
        </>
      )}
    </CallModal>
  )
}

/** Anybody may put a bounty up, and holds a bond until governance funds it or throws it out. */
export function ProposeBountyModal({
  accounts,
  onClose,
}: {
  accounts: readonly Account[]
  onClose: () => void
}) {
  const [address, setAddress] = useField('address', accounts[0]?.address ?? '')
  const [description, setDescription] = useField('description', '')
  const [amount, setAmount] = useField('amount', '')
  const call = useCall(onClose)

  const voter = useVoter(accounts, address)

  const operation = { kind: 'proposeBounty' as const, value: amountOrZero(amount), description }

  const form = () => {
    if (!voter.account) return call.refuse(connectToSign())
    if (description.trim() === '') {
      return call.refuse(i18n._('Say what the bounty is for, since that is all the list shows'))
    }

    const problem = amountProblem(amount)
    if (problem) return call.refuse(problem)

    return call.run(voter.submit(operation, call.password))
  }

  return (
    <CallModal
      title={i18n._('Propose a bounty')}
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      disabled={!voter.account}
      footNote={!voter.account ? connectToSign() : undefined}
      from={voter.signer?.address ?? ''}
      needsPassword={voter.needsPassword}
      operation={voter.account ? voter.wrap(operation) : null}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>
        {i18n._('A bounty is work the treasury pays for once somebody has done it. Proposing one holds a bond until governance funds it or throws it out, and governance puts the curator on it.')}
      </p>

      <VoterField accounts={accounts} voter={voter} onChange={setAddress} allowEvm={false} />

      <Field label={i18n._('What it is for')}>
        <Input
          value={description}
          placeholder={i18n._('Port the explorer to mobile')}
          autoComplete="off"
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      <AmountField label={i18n._('Amount')} value={amount} onChange={setAmount} />
    </CallModal>
  )
}
