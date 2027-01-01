import { i18n } from '@/i18n'
import { useState } from 'react'
import { changePassword } from '@/signing/vault'
import { Modal } from '@/ui/Modal'
import { Field } from '@/ui/Field'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toast } from '@/ui/Toast'
import type { Account } from './types'

/**
 * The key is re-encrypted in place, so the account, its address and its phrase
 * all stay what they were. Only the password that opens the file changes.
 */
export function PasswordModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')

  const submit = () => {
    setError('')

    if (!next) {
      setError(i18n._('Set a password. An empty one stores the account unencrypted'))
      return false
    }
    if (next !== repeat) {
      setError(i18n._('The two new passwords do not match'))
      return false
    }

    try {
      changePassword(account.address, current, next)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : i18n._('That password could not be changed'))
      return false
    }

    toast(i18n._('Password changed'))
  }

  return (
    <Modal title={i18n._('Change password')} submitLabel={i18n._('Change')} onClose={onClose} onSubmit={submit}>
      <Field label={i18n._('Current password')}>
        <Input
          type="password"
          value={current}
          autoComplete="current-password"
          onChange={(event) => setCurrent(event.target.value)}
        />
      </Field>
      <Field label={i18n._('New password')}>
        <Input
          type="password"
          value={next}
          autoComplete="new-password"
          onChange={(event) => setNext(event.target.value)}
        />
      </Field>
      <Field label={i18n._('Repeat new password')}>
        <Input
          type="password"
          value={repeat}
          autoComplete="new-password"
          onChange={(event) => setRepeat(event.target.value)}
        />
      </Field>

      <FieldError>{error}</FieldError>
    </Modal>
  )
}
