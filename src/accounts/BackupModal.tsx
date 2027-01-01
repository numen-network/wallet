import { i18n } from '@/i18n'
import { useState } from 'react'
import { exportKey } from '@/signing/vault'
import { downloadJson } from '@/ui/download'
import { LEDE, Modal } from '@/ui/Modal'
import { FieldError } from '@/components/ui/field'
import { toast } from '@/ui/Toast'
import { AccountPassword } from './Authorize'
import type { Account } from './types'

/** The keystore file as it sits in this browser, for whoever can open it. */
export function BackupModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const submit = () => {
    setError('')

    try {
      downloadJson(`${account.address}.json`, exportKey(account.address, password))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : i18n._('That account could not be read'))
      return false
    }

    toast(i18n._('Backup file saved'))
  }

  return (
    <Modal
      title={i18n._('Create a backup file')}
      doc="backup"
      submitLabel={i18n._('Save file')}
      footer={
        <>
          <AccountPassword value={password} onChange={setPassword} />
          <FieldError>{error}</FieldError>
        </>
      }
      onClose={onClose}
      onSubmit={submit}
    >
      <p className={LEDE}>
        {i18n._('The file carries this account under the same password, so it restores {name} into any wallet that reads the polkadot-js format.', { name: account.name })}
      </p>
    </Modal>
  )
}
