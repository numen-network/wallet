import { Trans } from '@lingui/react/macro'
import { i18n } from '@/i18n'
import { byteLength, SUB_NAME_MAX_BYTES, type Sub } from '@/chain/identity'
import { useFacts, useStanding, useSubs, useSymbol } from '@/chain/queries'
import { isSubstrateAddress, shorten, toNumenAddress } from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { Button } from '@/components/ui/button'
import { Item, ItemActions, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Plus, Trash2 } from 'lucide-react'
import { LEDE } from '@/ui/Modal'
import { Field } from '@/ui/Field'
import { Input } from '@/components/ui/input'
import { toastProblem } from '@/ui/Toast'
import { useField } from '@/ui/reopen'
import { CallModal, SignerField, useCall, useSigning } from './Authorize'
import type { Account } from './types'
import { AddressField } from './AddressField'

/**
 * Accounts hanging off this one. pallet_identity takes the whole list in one
 * call, so adding, renaming and removing are the same edit to the same list
 * and nothing is written until the list is saved.
 *
 * Each sub costs the parent a deposit, which is why the total moves as rows
 * come and go rather than only once the chain has agreed.
 */
export function SubsModal({
  account,
  accounts,
  signers,
  onClose,
}: {
  account: Account
  accounts: Account[]
  signers: Account[]
  onClose: () => void
}) {
  const symbol = useSymbol()
  const { data: held } = useSubs(account.address)
  const { data: standing } = useStanding(account.address)
  const [edited, setEdited] = useField<Sub[] | null>('edited', null)
  const [address, setAddress] = useField('address', '')
  const [name, setName] = useField('name', '')
  const call = useCall(onClose)

  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)
  const { data: facts } = useFacts()
  const subs = edited ?? held?.list ?? []
  // One deposit per sub, so what the list costs follows what is in it, and an
  // empty list has nothing held to work the price out from
  const holding = facts ? facts.subAccountDeposit * BigInt(subs.length) : null
  const operation = { kind: 'setSubs', subs } as const
  // Neither the parent nor anything already on the list is worth offering, and
  // the chain refuses both anyway
  const others = accounts.filter(
    (entry) =>
      entry.address !== account.address && !subs.some((sub) => sub.address === entry.address),
  )

  const add = () => {
    const trimmed = address.trim()
    if (!isSubstrateAddress(trimmed)) {
      call.setError(i18n._('Enter a Numen address'))
      return
    }
    const numen = toNumenAddress(trimmed)
    if (subs.some((sub) => sub.address === numen)) {
      call.setError(i18n._('That account is already on the list'))
      return
    }
    if (byteLength(name.trim()) > SUB_NAME_MAX_BYTES) {
      call.setError(i18n._('A name is at most {value} bytes', { value: SUB_NAME_MAX_BYTES }))
      return
    }

    call.setError('')
    setEdited([...subs, { address: numen, name: name.trim() }])
    setAddress('')
    setName('')
  }

  const form = () => {
    // A filled in box is not the list, and signing over it would drop whatever
    // is in it without a word
    if (address.trim() !== '' || name.trim() !== '') {
      toastProblem(i18n._('Add the account to the list before signing'))
      return false
    }
    if (!standing?.own) {
      return call.refuse(i18n._('This account has no identity of its own for a sub to hang off'))
    }

    return call.run(submit(operation, call.password))
  }

  return (
    <CallModal
      title={i18n._('Sub accounts')}
      doc="identitySubs"
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      footNote={
        holding !== null &&
        i18n._('{holding} {symbol} held while the list stands', { holding: formatAmount(holding, { precision: 2 }), symbol })
      }
      from={signer.address}
      needsPassword={needsPassword}
      operation={wrap(operation)}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>
        {i18n._("Each of these reads as this account's name over its own, and passes the identity standard on this account's record. The whole list goes up in one call, so nothing changes until it is signed.")}
      </p>

      {!standing?.own && (
        <p className="mt-2.5 text-[12.5px] text-destructive">
          {i18n._('This account has no identity of its own yet, and a sub has nothing to hang off without one.')}
        </p>
      )}

      {subs.length > 0 && (
        <ItemGroup className="mt-3.5">
          {subs.map((sub) => (
            <Item key={sub.address} variant="muted">
              <ItemTitle>{sub.name || 'unnamed'}</ItemTitle>
              <ItemDescription className="font-mono text-[12.5px]">{shorten(sub.address)}</ItemDescription>
              <ItemActions className="ml-auto">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={i18n._('Remove {value}', { value: sub.name || sub.address })}
                  onClick={() => setEdited(subs.filter((entry) => entry.address !== sub.address))}
                >
                  <Trash2 />
                </Button>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}

      <AddressField label={i18n._('Add an account')} value={address} onChange={setAddress} accounts={others} />

      <Field label={i18n._('Called')}>
        <Input
          value={name}
          maxLength={SUB_NAME_MAX_BYTES}
          placeholder={i18n._('Payouts')}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>

      <Button type="button" variant="outline" className="mt-2.5" onClick={add}>
        <Plus />
        {i18n._('Add')}
      </Button>

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallModal>
  )
}

/**
 * The other side of the list, signed by the sub rather than by the parent. The
 * pallet keeps it for the account nobody asked before naming it a sub, so the
 * parent neither agrees to it nor gets its deposit back.
 */
export function QuitSubModal({
  account,
  signers,
  onClose,
}: {
  account: Account
  /** Whoever here can sign for it, which a multisig or a proxied account needs. */
  signers: Account[]
  onClose: () => void
}) {
  const symbol = useSymbol()
  const { data: facts } = useFacts()
  const { data: standing } = useStanding(account.address)
  const call = useCall(onClose)

  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)
  const operation = wrap({ kind: 'quitSub' })
  const parent = standing?.sub
  const named = parent?.registration?.info.display

  const form = () => call.run(submit(operation, call.password))

  return (
    <CallModal
      title={i18n._('Reject the parent identity')}
      doc="identityQuitSub"
      submitLabel={i18n._('Reject it')}
      busy={call.busy}
      danger
      from={signer.address}
      needsPassword={needsPassword}
      operation={operation}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>
        <Trans><em>{account.name}</em> rejects <em>{named || shorten(parent?.parent ?? '')}</em>'s
        identity and takes their {facts && formatAmount(facts.subAccountDeposit, { precision: 2 })}{' '}
        {symbol} deposit as the penalty for it.</Trans>
      </p>

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallModal>
  )
}
