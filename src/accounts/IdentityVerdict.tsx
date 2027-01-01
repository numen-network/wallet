import { i18n } from '@/i18n'
import {
  backing,
  identityState,
  isQualified,
  shortfall,
  STATE_WORDS,
  type Standing,
} from '@/chain/identity'
import { JudgementBadge } from '@/ui/JudgementBadge'
import { Tip } from '@/ui/Tip'

/**
 * What the registrars made of an identity, with the reason on hover. Wherever an
 * account stands for somebody this is the first thing worth knowing about it,
 * which is why the account board and the referenda list both lead with it. A sub
 * shows the verdict on the parent, since that is the record it answers to.
 */
export function IdentityVerdict({ standing }: { standing: Standing }) {
  const registration = backing(standing)
  if (!registration) return null

  const verdict = identityState(registration)
  const says = isQualified(standing)
    ? i18n._('{value}, so this account clears the identity standard', { value: STATE_WORDS[verdict] })
    : `${STATE_WORDS[verdict]}. ${shortfall(standing) ?? ''}`

  return (
    <Tip text={says}>
      <JudgementBadge verdict={verdict} aria-label={says} />
    </Tip>
  )
}
