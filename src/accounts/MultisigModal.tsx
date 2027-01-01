import { Trans } from '@lingui/react/macro'
import { i18n } from '@/i18n'
import { useMemo, useState } from 'react'
import { shorten } from '@/lib/address'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Plus, Trash2 } from 'lucide-react'
import { Modal } from '@/ui/Modal'
import { Field } from '@/ui/Field'
import { FieldError, FieldLegend, FieldSet, NOTE } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toast } from '@/ui/Toast'
import { AddressField } from './AddressField'
import { GroupField } from './GroupField'
import { UNGROUPED_ID } from './layout'
import { deriveMultisig } from './multisig'
import { useAccountsStore } from './store'
import type { Account } from './types'

/** The floor for a multisig, so the rows never fall below what one needs. */
const LEAST = 2

export function MultisigModal({ accounts, onClose }: { accounts: Account[]; onClose: () => void }) {
  const layout = useAccountsStore((s) => s.layout)
  const addMultisig = useAccountsStore((s) => s.addMultisig)
  const moveAccount = useAccountsStore((s) => s.moveAccount)

  const [name, setName] = useState('')
  const [rows, setRows] = useState<string[]>(Array(LEAST).fill(''))
  const [threshold, setThreshold] = useState('2')
  const [groupId, setGroupId] = useState(UNGROUPED_ID)
  const [error, setError] = useState('')

  const derived = useMemo(() => deriveMultisig(rows, Number(threshold)), [rows, threshold])

  const setRow = (index: number, value: string) =>
    setRows(rows.map((entry, at) => (at === index ? value : entry)))

  const submit = () => {
    if (!derived) {
      setError(i18n._('Enter at least two different signatory addresses and a threshold within their count'))
      return false
    }
    if (layout.multisig.some((entry) => entry.address === derived.address)) {
      setError(i18n._('That multisig is already in the wallet'))
      return false
    }

    addMultisig({
      address: derived.address,
      name: name.trim() || i18n._('Multisig'),
      threshold: Number(threshold),
      signatories: derived.signatories,
    })
    moveAccount(derived.address, groupId, Number.MAX_SAFE_INTEGER)
    toast(i18n._('Multisig added'))
  }

  return (
    <Modal title={i18n._('Add multisig')} doc="multisigCreate" submitLabel={i18n._('Add')} onClose={onClose} onSubmit={submit}>
      <Field label={i18n._('Name')}>
        <Input
          value={name}
          maxLength={40}
          placeholder={i18n._('Multisig')}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>

      {/* One box per signatory, since a set of addresses is a list rather than a
          paragraph, and each one is worth an identicon and a name */}
      <FieldSet className="mt-4">
        <FieldLegend>{i18n._('Signatories')}</FieldLegend>

        {rows.map((row, index) => (
          <div key={index} className="mt-1.5 grid grid-cols-[1fr_28px] items-start gap-x-2">
            <AddressField
              label={i18n._('Signatory {value}', { value: index + 1 })}
              value={row}
              onChange={(next) => setRow(index, next)}
              accounts={accounts}
              className="w-full"
              labelled={false}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={i18n._('Remove signatory {value}', { value: index + 1 })}
              disabled={rows.length <= LEAST}
              onClick={() => setRows(rows.filter((_, at) => at !== index))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}

        <div className="mt-3">
          <Button type="button" variant="outline" onClick={() => setRows([...rows, ''])}>
            <Plus />
            {i18n._('Add signatory')}
          </Button>
        </div>
      </FieldSet>

      <Field label={i18n._('Threshold')}>
        <Input
          value={threshold}
          inputMode="numeric"
          onChange={(event) => setThreshold(event.target.value.replace(/\D/g, ''))}
        />
      </Field>

      <GroupField value={groupId} onChange={setGroupId} />

      <p className="mt-3 text-[12.5px] text-muted-foreground">
        {derived ? (
          <>
            <Trans>Address <span className="font-mono">{shorten(derived.address)}</span>, spendable by any{' '}
            {threshold} of {derived.signatories.length}</Trans>
          </>
        ) : (
          i18n._('The address appears once the signatories and threshold add up')
        )}
      </p>
      <p className={cn('mt-1', NOTE)}>
        {i18n._('Sending starts with one signatory here and runs once enough of the others have signed. A multisig with no signatory here only holds and receives.')}
      </p>

      <FieldError>{error}</FieldError>
    </Modal>
  )
}
