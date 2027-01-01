import { i18n } from '@/i18n'
import { useState } from 'react'
import { useFacts, useFeeEstimate, useSymbol } from '@/chain/queries'
import { batched, type Operation } from '@/chain/types'
import { formatAmount } from '@/lib/balance'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Plus, Trash2 } from 'lucide-react'
import { CAPTION, FieldError, NOTE } from '@/components/ui/field'
import { AddressField } from './AddressField'
import { AmountField } from './AmountField'
import { CallPage, SignerField, useCall, useSigning } from './Authorize'
import { BLANK, owed, payments, rowProblem, spendableOf, type Row } from './payments'
import type { SendManyProps } from './SendModal'

/**
 * One account paying several in one signature. The chain takes it as a single
 * call over a list of transfers, so it costs one fee and either all of it lands
 * or none of it does.
 */
export function SendMany({
  account,
  balance,
  signers,
  accounts,
  tabs,
  draft,
  patch,
  sent,
  onClose,
}: SendManyProps) {
  const symbol = useSymbol()
  const { rows } = draft
  // Anywhere else the wallet knows, since paying this account from itself is a no op
  const others = accounts.filter((entry) => entry.address !== account.address)
  const call = useCall(onClose)
  const [shown, setShown] = useState(false)

  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)

  const setRow = (at: number, next: Partial<Row>) =>
    patch({ rows: rows.map((row, index) => (index === at ? { ...row, ...next } : row)) })

  const transferable = balance?.transferable ?? 0n
  // The weight follows the number of transfers, not what any of them carries,
  // so a list of the same length against the account itself prices the form
  const probe: Operation = {
    kind: 'batch',
    calls: rows.map(() => ({ kind: 'transfer', to: account.address, amount: 0n })),
  }
  const { data: fee } = useFeeEstimate(signer.address, wrap(probe))
  const { data: facts } = useFacts()
  const another = Boolean(account.multisig || account.proxied)
  const ownFee = another ? 0n : fee
  const spendable =
    facts && ownFee !== undefined ? spendableOf(transferable, facts.existentialDeposit, ownFee) : 0n
  const total = owed(rows)

  const form = () => {
    setShown(true)
    call.setError('')

    const calls = payments(rows)
    if (!calls) return false

    if (total > spendable) {
      return call.refuse(i18n._('The rows come to more than this account can send, fee included'))
    }

    return call.run(submit(batched(calls), call.password), { sent })
  }

  return (
    <CallPage
      title={i18n._('Batch send')}
      doc="sendBatch"
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      aside={tabs}
      footNote={
        account.multisig &&
        i18n._('Needs any {threshold} of {value2} signatures', { threshold: account.multisig.threshold, value2: account.multisig.signatories.length })
      }
      from={signer.address}
      needsPassword={needsPassword}
      operation={wrap(probe)}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
      onSubmit={form}
    >
      {/* The account being spent from is an address like any other, so it wears
          the same box rather than a card of its own */}
      <AddressField
        label={i18n._('From')}
        value={account.address}
        onChange={() => {}}
        accounts={[account]}
        aside={i18n._('transferable {transferable} {symbol}', { transferable: formatAmount(transferable, { precision: 4 }), symbol })}
        readOnly
      />

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />

      {/* Payments take one line while the address column gets at least 350px, and two lines below that */}
      <div className="@container">
        <div className="mt-4 grid grid-cols-[1fr_200px_28px] gap-x-2 @max-[594px]:hidden">
          <span className={CAPTION}>{i18n._('Address')}</span>
          <span className={CAPTION}>{i18n._('Amount')}</span>
          <span />
        </div>

        {rows.map((row, index) => {
          const problem = shown ? rowProblem(row) : null

          return (
            <div
              key={index}
              className="mt-1.5 grid grid-cols-[1fr_28px] items-start gap-x-2 @min-[594px]:grid-cols-[1fr_200px_28px]"
            >
              <span>
                <AddressField
                  label={i18n._('Address {value}', { value: index + 1 })}
                  value={row.to}
                  onChange={(to) => setRow(index, { to })}
                  accounts={others}
                  className="w-full"
                  labelled={false}
                />
                <FieldError>{problem}</FieldError>
              </span>

              <AmountField
                label={i18n._('Amount {value}', { value: index + 1 })}
                value={row.amount}
                onChange={(amount) => setRow(index, { amount })}
                labelled={false}
              />

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={i18n._('Remove row {value}', { value: index + 1 })}
                className="@max-[594px]:col-start-2 @max-[594px]:row-start-1"
                onClick={() => {
                  // Removing the only row leaves a blank one, so the form never
                  // goes empty and a filled row can always be cleared
                  const rest = rows.filter((_, at) => at !== index)
                  patch({ rows: rest.length > 0 ? rest : [BLANK] })
                }}
              >
                <Trash2 />
              </Button>
            </div>
          )
        })}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Button type="button" variant="outline" onClick={() => patch({ rows: [...rows, BLANK] })}>
          <Plus />
          {i18n._('Add')}
        </Button>
        <span className={cn('ml-auto', NOTE)}>
          {i18n._('{count, plural, =1 {1 payment} other {{count} payments}}, adding up to', { count: rows.length })}{' '}
          <b className="font-mono font-semibold text-foreground">
            {formatAmount(total)} {symbol}
          </b>
        </span>
      </div>
    </CallPage>
  )
}
