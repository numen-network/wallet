import { i18n } from '@/i18n'
import { useState } from 'react'
import { verifyPassword } from '@/signing/vault'
import { LEDE, Modal } from '@/ui/Modal'
import { FieldError } from '@/components/ui/field'
import { toast } from '@/ui/Toast'
import { AccountPassword } from './Authorize'
import { useAccountsStore } from './store'
import type { Account } from './types'

/**
 * A watched or injected account is only hidden, so losing it costs a row on the
 * board. A local account has nowhere else to live, which is why that one asks
 * for the password before it goes.
 */
export function ForgetModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const forgetAccount = useAccountsStore((s) => s.forgetAccount)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const local = account.source === 'keystore'

  const forget = () => {
    if (local) {
      setError('')
      try {
        verifyPassword(account.address, password)
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : i18n._('That account could not be read'))
        return false
      }
    }

    forgetAccount(account.address)
    toast(i18n._('Account forgotten'))
  }

  return (
    <Modal
      title={i18n._('Forget this account')}
      submitLabel={i18n._('Forget')}
      danger
      footer={
        local && (
          <>
            <AccountPassword value={password} onChange={setPassword} />
            <FieldError>{error}</FieldError>
          </>
        )
      }
      onClose={onClose}
      onSubmit={forget}
    >
      <p className={LEDE}>
        {local
          ? i18n._('This browser holds the only copy of {name}. Without the seed or a backup file, the funds go with it.', { name: account.name })
          : i18n._('This removes {name} from the wallet view. Funds on chain are not affected.', { name: account.name })}
      </p>
    </Modal>
  )
}
