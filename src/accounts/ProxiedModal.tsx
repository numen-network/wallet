import { i18n } from '@/i18n'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { isSubstrateAddress, toNumenAddress } from '@/lib/address'
import { Modal } from '@/ui/Modal'
import { Field } from '@/ui/Field'
import { FieldError, NOTE } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toast } from '@/ui/Toast'
import { GroupField } from './GroupField'
import { UNGROUPED_ID } from './layout'
import { useAccountsStore } from './store'
import { canSend, type Account } from './types'
import { AddressField } from './AddressField'

/**
 * An account some local key already has a proxy for on chain. Declaring it here
 * only records the pairing, the chain was told when the proxy was granted.
 */
export function ProxiedModal({ accounts, onClose }: { accounts: Account[]; onClose: () => void }) {
  const known = useAccountsStore((s) => s.layout.proxied)
  const addProxied = useAccountsStore((s) => s.addProxied)
  const moveAccount = useAccountsStore((s) => s.moveAccount)

  const signers = accounts.filter(canSend)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [proxy, setProxy] = useState(signers[0]?.address ?? '')
  const [groupId, setGroupId] = useState(UNGROUPED_ID)
  const [error, setError] = useState('')

  const submit = () => {
    const input = address.trim()
    if (!isSubstrateAddress(input)) {
      setError(i18n._('Enter the Numen address being acted for'))
      return false
    }
    if (!proxy) {
      setError(i18n._('The wallet holds no account that could act as the proxy'))
      return false
    }

    const real = toNumenAddress(input)
    if (real === proxy) {
      setError(i18n._('An account cannot be its own proxy'))
      return false
    }
    if (known.some((entry) => entry.address === real)) {
      setError(i18n._('That account is already in the wallet'))
      return false
    }

    addProxied({ address: real, name: name.trim() || i18n._('Proxied'), proxy })
    moveAccount(real, groupId, Number.MAX_SAFE_INTEGER)
    toast(i18n._('Proxied account added'))
  }

  return (
    <Modal title={i18n._('Add proxied account')} doc="proxiedAdd" submitLabel={i18n._('Add')} onClose={onClose} onSubmit={submit}>
      <Field label={i18n._('Name')}>
        <Input
          value={name}
          maxLength={40}
          placeholder={i18n._('Proxied')}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>

      <AddressField
          label={i18n._('Acting for')}
          value={address}
          onChange={setAddress}
          accounts={accounts}
        />

      <AddressField
          label={i18n._('Acting through')}
          value={proxy}
          onChange={setProxy}
          accounts={signers}
          readOnly
        />

      <GroupField value={groupId} onChange={setGroupId} />

      <p className={cn('mt-3', NOTE)}>
        {i18n._('The proxy has to have been granted on chain already. Nothing here checks that, and the chain rejects calls from a pairing it never saw.')}
      </p>

      <FieldError>{error}</FieldError>
    </Modal>
  )
}
