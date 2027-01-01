import { i18n } from '@/i18n'
import type { Operation } from '@/chain/types'
import { useAskableRegistrars, useStanding } from '@/chain/queries'
import { CHANNELS, isChecked, LABELS, pendingWith } from '@/chain/identity'
import { cn } from '@/lib/cn'
import { NOTE } from '@/components/ui/field'
import { LEDE } from '@/ui/Modal'
import { useField } from '@/ui/reopen'
import { CallModal, SignerField, useCall, useSigning } from './Authorize'
import { RegistrarField } from './RegistrarField'
import type { Account } from './types'

/**
 * A registrar checks that the handles an identity claims belong to whoever holds
 * the account. The wallet only pays for the check, the proving happens on the
 * registrar's own site, which is the only place the handles can be logged into.
 */
export function JudgementModal({
  account,
  signers,
  onClose,
}: {
  account: Account
  signers: Account[]
  onClose: () => void
}) {
  const { data: standing } = useStanding(account.address)
  const registration = standing?.own ?? null
  const askable = useAskableRegistrars()
  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)
  const [chosen, setChosen] = useField<number | null>('chosen', null)
  const call = useCall(onClose)

  const pending = pendingWith(registration ?? null)
  const registrar = askable?.find((entry) => entry.index === chosen) ?? askable?.[0] ?? null
  const claimed = CHANNELS.filter((channel) => registration?.info[channel])
  const checked = registration?.judgements.find((verdict) => isChecked(verdict.judgement))

  const operation: Operation | null =
    pending !== null
      ? { kind: 'cancelJudgement', registrar: pending }
      : registrar
        ? { kind: 'requestJudgement', registrar: registrar.index, maxFee: registrar.fee }
        : null

  const form = () => {
    if (!registration) return call.refuse(i18n._('Set an identity first, there is nothing to check yet'))
    if (!operation) return call.refuse(i18n._('This chain has no registrar to ask'))

    return call.run(submit(operation, call.password))
  }

  return (
    <CallModal
      title={pending === null ? i18n._('Ask a registrar') : i18n._('Withdraw the request')}
      doc="identityManual"
      submitLabel={pending === null ? i18n._('Sign and send') : i18n._('Withdraw it')}
      busy={call.busy}
      danger={pending !== null}
      from={signer.address}
      needsPassword={needsPassword}
      operation={operation && wrap(operation)}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      {pending !== null ? (
        <p className={LEDE}>
          {i18n._('Registrar {pending} is being paid to check this identity. Withdrawing takes the fee back and leaves the identity as it is.', { pending })}
        </p>
      ) : (
        <>
          <p className={LEDE}>
            {i18n._('The registrar checks that the handles on this identity are yours, then records that on chain. The fee is reserved with this signature and only handed over when the judgement lands.')}
          </p>

          {claimed.length === 0 ? (
            <p className="mt-2.5 text-[12.5px] text-destructive">
              {i18n._('This identity claims no X, Telegram or Discord handle, so there is nothing to check.')}
            </p>
          ) : (
            <p className={cn('mt-2.5', NOTE)}>
              {i18n._('Claiming {channels}.', { channels: claimed.map((channel) => LABELS[channel]).join(', ') })}
            </p>
          )}

          {checked && (
            <p className={cn('mt-2.5', NOTE)}>
              {i18n._('Registrar {registrar} has already checked this one.', { registrar: checked.registrar })}
            </p>
          )}

          {askable && registrar ? (
            <RegistrarField registrars={askable} value={registrar.index} onChange={setChosen} />
          ) : (
            <p className="mt-2.5 text-[12.5px] text-destructive">
              {i18n._('No registrar takes a manual request on this chain, so there is nobody to ask here.')}
            </p>
          )}
        </>
      )}

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallModal>
  )
}
