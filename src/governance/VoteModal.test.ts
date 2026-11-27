import { describe, expect, it } from 'vitest'
import { UNIT } from '@/chain/config'
import { evmVotable } from './VoteModal'

describe('evmVotable', () => {
  const fee = UNIT / 10n

  it('waits until the dispatch fee quote arrives', () => {
    expect(evmVotable(50n * UNIT, 50n * UNIT, undefined)).toBeUndefined()
  })

  it('reserves four fees so voting leaves room for EIP-1559 gas and later unlocking', () => {
    expect(evmVotable(50n * UNIT, 50n * UNIT, fee)).toBe(50n * UNIT - 4n * fee)
    expect(evmVotable(4n * fee, 4n * fee, fee)).toBe(0n)
  })

  it('returns zero when existing freezes leave less than twice the fee spendable', () => {
    expect(evmVotable(50n * UNIT, 2n * fee - 1n, fee)).toBe(0n)
    expect(evmVotable(50n * UNIT, 2n * fee, fee)).toBe(50n * UNIT - 4n * fee)
  })
})
