import { i18n } from '@/i18n'
import { useFacts } from '@/chain/queries'
import { CONVICTIONS, type Conviction } from '@/chain/types'
import { waitFor } from '@/lib/blocks'
import { Field, INSIDE } from '@/ui/Field'
import { Select } from '@/ui/Select'

/**
 * How long each conviction holds the vote for. The lock is a runtime constant,
 * so the labels cannot be written out until the chain has answered.
 */
export function ConvictionField({
  value,
  onChange,
}: {
  value: Conviction
  onChange: (conviction: Conviction) => void
}) {
  const { data: facts } = useFacts()
  const options = CONVICTIONS.map((conviction) => ({
    value: conviction.value,
    label: conviction.periods
      ? i18n._('{weight}, locked {value2}', { weight: conviction.weight, value2: facts
            ? waitFor(conviction.periods * facts.voteLockingPeriod, facts.blockSeconds)
            : i18n._('while it stands') })
      : i18n._('{weight}, no lock', { weight: conviction.weight }),
  }))

  return (
    <Field label={i18n._('Conviction')}>
      <Select
        value={value}
        onValueChange={(next) => onChange(next as Conviction)}
        options={options}
        label={i18n._('Conviction')}
        className={INSIDE}
      />
    </Field>
  )
}
