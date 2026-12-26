/**
 * pallet_validator decides who votes on finality and pallet_session swaps the
 * voters on a fixed period. A boundary picks the set for the session after the
 * one it starts, so whatever is signed now reaches the votes two boundaries on.
 */

export type LockStatus = 'Active' | 'ExitRequested' | 'Kicked'

/** Rules for a runtime that transfers stake to escrow. */
export interface BondRules {
  kind: 'bond'
  minBond: bigint
  weightUnit: bigint
  unbondingDuration: number
  rejoinCooldown: number
  offlineThreshold: number
}

/** The staking contract advertised by the connected runtime. */
export type ValidatorRules = BondRules | { kind: 'lock'; amount: bigint; duration: number }

/** A refund has no scheduled block until the account finishes its duties. */
export interface ValidatorBond {
  amount: bigint
  status: LockStatus
  unlockBlock: number | null
}

/** Only the added amount comes out of the account on a join or top up. */
export function minimumAdded(rules: BondRules, bond: ValidatorBond | null): bigint {
  const missing = rules.minBond - (bond?.amount ?? 0n)
  const floor = bond?.status === 'Active' ? rules.weightUnit : 0n
  return missing > floor ? missing : floor
}

/** First eligible refund boundary after the account finishes its scheduled duties. */
export function refundBlock(end: number, duration: number, period: number, offset: number): number {
  return nextBoundary(end + duration - 1, period, offset)
}

export interface ValidatorLock {
  amount: bigint
  since: number
  /** Moves out on every renewal for as long as the status stays Active. */
  until: number
  status: LockStatus
}

export interface SessionKeys {
  grandpa: string
  imOnline?: string
}

export interface ValidatorSet {
  /** Voting this session. */
  sitting: string[]
  /** Picked at the last boundary to vote from the next one. */
  elected: string[]
  queued: string[]
  /** Session.QueuedKeys may retain validators after the desired set empties. */
  scheduled?: string[]
  /** Owners in the current and any still active GRANDPA authority sets. */
  grandpa?: string[]
}

interface ValidatorAccount {
  /** Last block at which the chain bars a rejoin. */
  cooldown: number | null
  keys: SessionKeys | null
}

/** A renewable lock on a chain with ImOnline. */
export interface LockRecord extends ValidatorAccount {
  kind: 'lock'
  lock: ValidatorLock | null
  exempt: boolean
  /** Null unless the account votes this session. */
  heartbeat: boolean | null
}

/** Evidence recorded for this session. A pending proof can still arrive. */
export interface SessionDuty {
  voted: boolean
  proofs: ('pending' | 'submitted' | 'challenged')[]
  paidWeight: bigint
  effectiveWeight: bigint
}

/** Escrow and performance data for one validator account. */
export interface BondRecord extends ValidatorAccount {
  kind: 'bond'
  bond: ValidatorBond | null
  keyDisqualified: boolean
  offlineSessions: number
  duty: SessionDuty | null
}

export type ValidatorRecord = LockRecord | BondRecord

/** The first block after the head that starts a session, the way PeriodicSessions counts. */
export function nextBoundary(height: number, period: number, offset: number): number {
  if (height < offset) return offset
  return offset + (Math.floor((height - offset) / period) + 1) * period
}

/**
 * The block a change signed now first shows in this account's votes. An account
 * already picked for the next session votes as picked through it, so the change
 * waits a session longer. Null for an account that is neither voting nor picked.
 */
export function handoverAt(
  set: ValidatorSet,
  address: string,
  boundary: number,
  period: number,
): number | null {
  if ((set.scheduled ?? set.elected).includes(address)) return boundary + period
  if (set.sitting.includes(address)) return boundary
  return null
}

/**
 * What joining now locks and until when, the way Validator.lock works it out. A
 * lock still running is refreshed rather than replaced, and the refresh keeps
 * whichever amount and expiry bind harder.
 */
export function stakeFor(
  record: LockRecord,
  stake: bigint,
  height: number,
  period: number,
): { amount: bigint; until: number } {
  const required = record.exempt ? 0n : stake
  const fresh = height + period
  const previous = record.lock
  if (!previous) return { amount: required, until: fresh }
  return {
    amount: previous.amount > required ? previous.amount : required,
    until: Math.max(previous.until, fresh),
  }
}

/** The checks Validator.lock runs before it takes anybody, in its order. */
export const GATES = ['membership', 'seats', 'keys', 'identity', 'cooldown', 'balance'] as const

export type Gate = (typeof GATES)[number]

export interface Candidate {
  address: string
  set: ValidatorSet
  record: ValidatorRecord
  qualified: boolean
  free: bigint
  /** Required lock or transfer to escrow, depending on the runtime. */
  amount: bigint
  height: number
  maxValidators: number
}

export function gatesFor(candidate: Candidate): Record<Gate, boolean> {
  const { address, set, record } = candidate
  const serving = record.kind === 'bond' && set.elected.length > 0 &&
    (set.sitting.includes(address) || set.scheduled?.includes(address) || set.grandpa?.includes(address))
  return {
    membership: !set.elected.includes(address) && !set.queued.includes(address) && !serving,
    seats: set.elected.length + set.queued.length < candidate.maxValidators,
    keys: record.keys !== null && (record.kind === 'lock' || !record.keyDisqualified),
    identity: candidate.qualified,
    // The call lands a block past the head at the earliest
    cooldown: record.cooldown === null || record.cooldown <= candidate.height,
    balance: candidate.free >= candidate.amount,
  }
}
