import { i18n } from '@/i18n'
/**
 * Why a node turned a transaction down before it ever reached a block. The
 * reasons come from sp_runtime's TransactionValidityError, which papi passes
 * on as its own JSON, and not one of them means anything to somebody holding
 * a wallet.
 */

export interface Validity {
  type: string
  value?: { type?: string; value?: number }
}

const INVALID: Record<string, string> = {
  get Call() { return i18n._('This chain does not take that call') },
  get Payment() { return i18n._('This account cannot pay the fee') },
  get Future() { return i18n._('Something this account signed earlier has not landed yet') },
  get Stale() { return i18n._('This was already sent') },
  get BadProof() { return i18n._('The signature does not match what was signed') },
  get AncientBirthBlock() { return i18n._('This was signed too long ago and has expired') },
  get ExhaustsResources() { return i18n._('The block is full, try again') },
  get BadMandatory() { return i18n._('A call the block author owes this block failed') },
  get MandatoryValidation() { return i18n._('Only the block author may send that call') },
  get BadSigner() { return i18n._('This account may not sign on this chain') },
  get IndeterminateImplicit() { return i18n._('The wallet and the chain disagree on what gets signed') },
  get UnknownOrigin() { return i18n._('Nothing authorised this call') },
}

const UNKNOWN: Record<string, string> = {
  get CannotLookup() { return i18n._('The chain could not resolve the address') },
  get NoUnsignedValidator() { return i18n._('Nothing on this chain checks an unsigned call like this') },
}

export function refusalMessage(validity: Validity): string {
  const reason = validity.value?.type
  if (!reason) return i18n._('The chain turned this down')
  if (reason === 'Custom') return i18n._('The chain turned this down with code {value}', { value: validity.value?.value })

  const reasons = validity.type === 'Unknown' ? UNKNOWN : INVALID
  return reasons[reason] ?? i18n._('The chain turned this down for {reason}', { reason })
}

/** A refusal that carries the raw reason as well as the reading of it. */
export class ChainError extends Error {
  readonly detail: string

  constructor(message: string, detail: string) {
    super(message)
    this.name = 'ChainError'
    this.detail = detail
  }
}
