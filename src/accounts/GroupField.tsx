import { i18n } from '@/i18n'
import { Field, INSIDE } from '@/ui/Field'
import { Select } from '@/ui/Select'
import { useAccountsStore } from './store'

/** Where a newly added account lands. Every add flow offers the same choice. */
export function GroupField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const groups = useAccountsStore((s) => s.layout.groups)

  return (
    <Field label={i18n._('Group')}>
      <Select
        value={value}
        onValueChange={onChange}
        options={groups.map((group) => ({ value: group.id, label: group.name }))}
        label={i18n._('Group')}
        className={INSIDE}
      />
    </Field>
  )
}
