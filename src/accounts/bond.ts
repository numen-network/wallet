import { i18n } from '@/i18n'
import { DECIMALS } from '@/chain/config'
import { amountProblem, formatAmount, parseAmount } from '@/lib/balance'

/** The last field edited determines which value stays fixed when the chain refreshes. */
export interface BondInput {
  field: 'target' | 'added'
  value: string
}

const exact = (amount: bigint) =>
  formatAmount(amount, { grouped: false, pad: false, precision: DECIMALS })

/** Keep the typed text intact and submit only the transfer to escrow. */
export function bondAmounts(current: bigint, { field, value }: BondInput) {
  const problem = amountProblem(value, 0n)
  const target = field === 'target' ? value : ''
  const added = field === 'added' ? value : ''
  if (problem) return { target, added, amount: 0n, problem }

  const amount = parseAmount(value) - (field === 'target' ? current : 0n)
  if (amount < 0n) {
    return { target, added, amount: 0n, problem: i18n._('Target stake is below the current stake') }
  }
  return {
    target: target || exact(current + amount),
    added: added || exact(amount),
    amount,
    problem: null,
  }
}
