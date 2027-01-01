import { i18n } from '@/i18n'
import { useId, type ReactNode } from 'react'
import { useAskableRegistrars, useFacts, useStanding, useSymbol } from '@/chain/queries'
import {
  CONTACT,
  depositFor,
  EMPTY_IDENTITY,
  isChecked,
  isEmpty,
  LABELS,
  MAX_BYTES,
  named,
  overlong,
  pendingWith,
  PROFILE,
  type IdentityField,
  type IdentityInfo,
  type Registrar,
} from '@/chain/identity'
import type { Checks } from '@/chain/verify'
import { formatAmount } from '@/lib/balance'
import { cn } from '@/lib/cn'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  NOTE,
} from '@/components/ui/field'
import { useDraft } from '@/ui/draft'
import { LEDE, ModalFrame } from '@/ui/Modal'
import { TabBar, TabPanel, Tabs, type TabOption } from '@/ui/Tabs'
import { CallModal, CallPage, SignerField, useCall, useSigning } from './Authorize'
import { IdentityLine } from './IdentityLine'
import { RegistrarField } from './RegistrarField'
import type { Account } from './types'
import { VerifyIdentity } from './VerifyIdentity'

type Mode = 'verify' | 'manual'

const MODES: TabOption<Mode>[] = [
  { id: 'verify', get label() { return i18n._('Automatic') } },
  { id: 'manual', get label() { return i18n._('Manual') } },
]

/**
 * Both tabs of the dialog, since which tab you were on is part of what closing
 * it by accident loses. Every field is null while the chain's own answer is
 * still the one showing. Checks are sign ins already proved and not yet signed,
 * which a misclick would otherwise send somebody back through OAuth for.
 */
export interface IdentityDraft {
  mode: Mode
  info: IdentityInfo | null
  chosen: number | null
  ask: boolean | null
  display: string | null
  avatar: string | null
  bio: string | null
  checks: Checks
}

const EMPTY_DRAFT: IdentityDraft = {
  mode: 'verify',
  info: null,
  chosen: null,
  ask: null,
  display: null,
  avatar: null,
  bio: null,
  checks: {},
}

/**
 * One way in, two ways to fill it. Verifying is the one that ends in a checked
 * identity, so it leads. The form behind the other tab holds everything a bot
 * has no way to prove.
 */
export function IdentityModal({
  account,
  signers,
  onClose,
}: {
  account: Account
  signers: Account[]
  onClose: () => void
}) {
  // Keyed by account, so the same dialog opened on somebody else starts blank
  const [draft, patch, sent] = useDraft(`identity:${account.address}`, EMPTY_DRAFT)
  const tabs = <TabBar options={MODES} className="w-fit" />
  const parts = { account, signers, tabs, draft, patch, sent, onClose }

  return (
    <Tabs value={draft.mode} onChange={(mode) => patch({ mode })}>
      <ModalFrame width={draft.mode === 'manual' ? 640 : 580} onClose={onClose}>
        <TabPanel value="verify">
          <VerifyIdentity {...parts} />
        </TabPanel>
        <TabPanel value="manual">
          <EditIdentity {...parts} />
        </TabPanel>
      </ModalFrame>
    </Tabs>
  )
}

export interface IdentityFormProps {
  account: Account
  signers: Account[]
  tabs: ReactNode
  draft: IdentityDraft
  patch: (fields: Partial<IdentityDraft>) => void
  /** Drops the draft, once there is nothing left to come back to. */
  sent: () => void
  onClose: () => void
}

/**
 * Every field the chain holds, typed by hand. Asking a registrar to check it
 * rides the same signature.
 */
function EditIdentity({ account, signers, tabs, draft, patch, sent, onClose }: IdentityFormProps) {
  const symbol = useSymbol()
  const { data: standing } = useStanding(account.address)
  const registration = standing?.own ?? null
  const askable = useAskableRegistrars()
  const { data: facts } = useFacts()
  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)
  const { info, chosen, ask } = draft
  const call = useCall(onClose)
  const askId = useId()

  // The form owns the fields the moment somebody types, before that the chain does
  const current = info ?? registration?.info ?? EMPTY_IDENTITY
  const set = (field: IdentityField, value: string) =>
    patch({ info: { ...current, [field]: value } })

  // The first is where the list starts, not a decision anybody made
  const registrar: Registrar | undefined =
    askable?.find((entry) => entry.index === chosen) ?? askable?.[0]
  const pending = pendingWith(registration ?? null)
  const waiting = pending !== null
  // Asking again is the point of editing a checked identity, so it leads
  const asking = (ask ?? !waiting) && registrar !== undefined
  const loses = registration?.judgements.some((verdict) => isChecked(verdict.judgement)) ?? false

  const operation = {
    kind: 'registerIdentity',
    info: current,
    registrar: asking && registrar ? { index: registrar.index, maxFee: registrar.fee } : null,
  } as const

  const form = () => {
    if (isEmpty(current)) {
      return call.refuse(i18n._('Fill in at least one field, or clear the identity instead'))
    }
    if (!named(current.display)) return call.refuse(i18n._('The record needs a display name'))

    const [long] = overlong(current)
    if (long) return call.refuse(i18n._('{value1} is longer than {value2} bytes', { value1: LABELS[long], value2: MAX_BYTES[long] }))

    return call.run(submit(operation, call.password), { sent })
  }

  const line = (field: IdentityField) => (
    <IdentityLine
      key={field}
      field={field}
      value={current[field]}
      onChange={(value) => set(field, value)}
    />
  )

  return (
    <CallPage
      title={i18n._('On chain identity')}
      doc={asking ? 'identityManual' : 'identityUnverified'}
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      aside={tabs}
      footNote={
        facts &&
        i18n._('{amount} {symbol} deposit, returned when the identity is cleared', { amount: formatAmount(depositFor(current, facts.identityBasicDeposit, facts.identityByteDeposit), { precision: 2 }), symbol })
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
      {loses && (
        <p className="text-[12.5px] text-destructive">
          {i18n._('Changing any field drops the judgement this identity already has. It has to be checked again.')}
        </p>
      )}

      <p className={NOTE}>{i18n._('Anyone can read this.')}</p>
      {PROFILE.map(line)}
      {CONTACT.map(line)}

      {/* A chain with nobody to ask still takes an identity, it just cannot have
          one checked, and a form that stops here says none of that */}
      {askable?.length === 0 && (
        <p className={cn('mt-4', NOTE)}>
          {i18n._('No registrar takes a manual request on this chain. What goes on here is still public and still costs the deposit, there is simply nobody to ask about it from this tab.')}
        </p>
      )}
      {registrar && askable && (
        <FieldSet className="mt-4">
          <FieldLegend>{i18n._('Checking')}</FieldLegend>
          <RegistrarField
            registrars={askable}
            value={registrar.index}
            onChange={(next) => patch({ chosen: next })}
          />
          <Field orientation="horizontal" className="mt-2 items-start">
            <Checkbox
              id={askId}
              checked={asking}
              className="mt-0.5"
              onCheckedChange={(checked) => patch({ ask: checked === true })}
            />
            <FieldLabel htmlFor={askId}>{i18n._('Ask this registrar to check it in the same signature')}</FieldLabel>
          </Field>

          {/* The switch says what it does. This says where it leaves you. */}
          <FieldDescription>
            {asking ? (
              <>
                {i18n._('The request goes on chain beside it, and the {amount} {symbol} is paid whatever the registrar decides. Both calls land together or neither does.', { amount: formatAmount(registrar.fee, { precision: 4 }), symbol })}
              </>
            ) : waiting ? (
              <>
                {i18n._('Registrar {pending} was already asked, and a paid request outlives an edit, so what you write here is what it looks at.', { pending })}
              </>
            ) : (
              <>
                {i18n._('No request goes on chain. Asking later is another signature, at whatever the registrar charges then.')}
              </>
            )}
          </FieldDescription>
        </FieldSet>
      )}

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallPage>
  )
}

/** Takes the identity down and the deposit back. Every judgement goes with it. */
export function ClearIdentityModal({
  account,
  signers,
  onClose,
}: {
  account: Account
  signers: Account[]
  onClose: () => void
}) {
  const symbol = useSymbol()
  const { data: standing } = useStanding(account.address)
  const registration = standing?.own ?? null
  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)
  const call = useCall(onClose)

  const form = () => call.run(submit({ kind: 'clearIdentity' }, call.password))

  return (
    <CallModal
      title={i18n._('Clear on chain identity')}
      doc="identityClear"
      submitLabel={i18n._('Clear it')}
      busy={call.busy}
      danger
      from={signer.address}
      needsPassword={needsPassword}
      operation={wrap({ kind: 'clearIdentity' })}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      <p className={LEDE}>
        {i18n._('{name} goes back to being an address with nothing attached, and the {amount} {symbol} deposit is released. Anything that gates on a checked identity stops letting this account through.', { name: account.name, amount: formatAmount(registration?.deposit ?? 0n, { precision: 2 }), symbol })}
      </p>

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallModal>
  )
}
