import { describe, expect, it } from 'vitest'
import { UNIT } from '@/chain/config'
import { bondAmounts } from './bond'

describe('the two ways to enter a validator bond', () => {
  it('sends the difference when the target includes an existing bond', () => {
    const current = 200_000n * UNIT + 1n
    const plan = bondAmounts(current, { field: 'target', value: '205000.000000000000000002' })
    expect(plan).toEqual({
      target: '205000.000000000000000002',
      added: '5000.000000000000000001',
      amount: 5_000n * UNIT + 1n,
      problem: null,
    })
  })

  it('recomputes the target from the added amount without rounding', () => {
    expect(bondAmounts(20n * UNIT + 1n, { field: 'added', value: '1.0' })).toEqual({
      target: '21.000000000000000001', added: '1.0', amount: UNIT, problem: null,
    })
  })

  it('never turns a reduction or a cleared field into a transferable amount', () => {
    const lower = bondAmounts(20n * UNIT, { field: 'target', value: '19' })
    expect(lower.problem).toMatch(/below/)
    expect(lower.added).toBe('')
    expect(lower.amount).toBe(0n)
    const empty = bondAmounts(20n * UNIT, { field: 'added', value: '' })
    expect(empty.target).toBe('')
    expect(empty.problem).toBeTruthy()
  })

  it('distinguishes an explicit zero on rejoin from a missing amount', () => {
    expect(bondAmounts(20n * UNIT, { field: 'target', value: '20' })).toEqual({
      target: '20', added: '0', amount: 0n, problem: null,
    })
  })
})
