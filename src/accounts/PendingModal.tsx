import { Trans } from '@lingui/react/macro'
import { i18n } from '@/i18n'
import { useCallback, useEffect, useState } from 'react'
import { useChain } from '@/chain/provider'
import { usePending, useSymbol } from '@/chain/queries'
import type { Pending, ReadCall } from '@/chain/types'
import { cn } from '@/lib/cn'
import { shorten } from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { NOTE } from '@/components/ui/field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty } from '@/components/ui/empty'
import { Item, ItemActions, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { CopyButton } from '@/ui/CopyButton'
import { Facts } from '@/ui/Facts'
import { Field } from '@/ui/Field'
import { Input } from '@/components/ui/input'
import { describe } from './activity'
import { CallModal, SignerField, useCall, useSigning } from './Authorize'
import { readAgainst, useCallsStore } from './calls'
import { otherSignatories } from './multisig'
import type { Account } from './types'

/**
 * What this multisig has started and not finished.
 *
 * The chain keeps the hash of a waiting call and nothing else, so a signatory
 * on another device sees a hash until somebody hands them the bytes behind it.
 * Nothing here signs a call it has not read, which is the whole reason the
 * bytes travel at all.
 */
export function PendingModal({
  account,
  signers,
  accounts,
  onClose,
}: {
  account: Account
  signers: Account[]
  /** Everything the wallet holds, so a signatory it knows is named rather than shortened. */
  accounts: Account[]
  onClose: () => void
}) {
  const symbol = useSymbol()
  const { data: pending, isPending } = usePending([account.address])
  const calls = useCallsStore((state) => state.calls)
  const call = useCall()

  const { signer, bench, choose, send: submit, needsPassword } = useSigning(account, signers)
  const threshold = account.multisig?.threshold ?? 0
  const waiting = pending ?? []
  const others = otherSignatories(account.multisig?.signatories ?? [], signer.address)
  const signatories = account.multisig?.signatories ?? []
  // A signatory this wallet holds has a name worth more than its address
  const name = (address: string) =>
    accounts.find((entry) => entry.address === address)?.name ?? i18n._('Not in this wallet')

  return (
    <CallModal
      title={i18n._('Multisig approvals')}
      doc="multisigApprovals"
      submitLabel={null}
      cancelLabel={i18n._('Close')}
      from={signer.address}
      needsPassword={waiting.length > 0 && needsPassword}
      operation={null}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      onClose={onClose}
    >
      {isPending ? (
        <Empty className="mt-0 p-6">{i18n._('Reading the chain…')}</Empty>
      ) : waiting.length === 0 ? (
        <Empty className="mt-0 p-6">
          {i18n._('Nothing is waiting. A call this multisig starts shows up here until enough signatories have put their name to it.')}
        </Empty>
      ) : (
        <div className="grid gap-2.5">
          {waiting.map((entry) => (
            <WaitingCall
              key={entry.callHash}
              call={entry}
              held={calls[entry.callHash]}
              signatories={signatories}
              name={name}
              threshold={threshold}
              signed={entry.approvals.includes(signer.address)}
              mine={entry.depositor === signer.address}
              symbol={symbol}
              busy={call.busy}
              onSign={(hex, label) => {
                call.run(
                  submit(
                    {
                      kind: 'multisigApproveData',
                      threshold,
                      others,
                      multisig: account.address,
                      hex,
                      label,
                    },
                    call.password,
                  ),
                )
              }}
              onCancel={() => {
                call.run(
                  submit(
                    {
                      kind: 'multisigCancel',
                      threshold,
                      others,
                      multisig: account.address,
                      callHash: entry.callHash,
                    },
                    call.password,
                  ),
                )
              }}
            />
          ))}
        </div>
      )}

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} note={null} />
    </CallModal>
  )
}

/**
 * One waiting call. Reading the bytes is what turns a hash into something worth
 * signing, so it is the only way here to a signature, and the bytes are checked
 * against the hash the chain named them by rather than taken on trust.
 */
function WaitingCall({
  call,
  held,
  signatories,
  name,
  threshold,
  signed,
  mine,
  symbol,
  busy,
  onSign,
  onCancel,
}: {
  call: Pending
  /** The bytes this wallet has for it, from starting it or being handed them. */
  held: string | undefined
  /** Everybody whose signature counts, in the order the multisig was built from. */
  signatories: string[]
  name: (address: string) => string
  threshold: number
  /** Whether the account about to sign has already signed this one. */
  signed: boolean
  mine: boolean
  symbol: string
  busy: boolean
  onSign: (hex: string, label: string) => void
  onCancel: () => void
}) {
  const { repository } = useChain()
  const remember = useCallsStore((state) => state.remember)
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState('')
  const [reading, setReading] = useState(false)
  const [known, setKnown] = useState<{ hex: string; read: ReadCall } | null>(null)

  const check = useCallback(
    async (hex: string, keep: boolean) => {
      setProblem('')
      setReading(true)
      try {
        const read = await readAgainst((data) => repository.readCall(data), hex, call.callHash)
        setKnown({ hex, read })
        if (keep) remember(call.callHash, hex)
      } catch (trouble) {
        setProblem(trouble instanceof Error ? trouble.message : i18n._('Those bytes are not a call'))
      } finally {
        setReading(false)
      }
    },
    [repository, call.callHash, remember],
  )

  // What this wallet already holds still gets read against the hash, since it
  // may have been kept before the chain moved on
  useEffect(() => {
    if (held) void check(held, false)
  }, [held, check])

  // Whole addresses, since this is the last look anybody gets before signing
  const said =
    known && (known.read.operation ? describe(known.read.operation, symbol, { whole: true }) : null)
  const enough = call.approvals.length + (signed ? 0 : 1) >= threshold

  return (
    <Card variant="muted" className="gap-0 p-3">
      <CardHeader>
        <CardTitle>
          {i18n._('{value1} of {threshold} signed', { value1: call.approvals.length, threshold })}
        </CardTitle>
        <span className="ml-auto text-[12px] text-dim">
          <Trans>call hash <span className="font-mono">{shorten(call.callHash)}</span></Trans>
        </span>
        <CopyButton text={call.callHash} label={i18n._('Copy the call hash')} />
      </CardHeader>

      {known ? (
        // The wallet's own words where it has them, and what the runtime calls
        // it where it does not. Either way the call is read out argument by
        // argument, since that is what is about to be signed
        <div className="mt-1.5 text-[13.5px]">
          <b className={cn('font-semibold', !said && 'font-mono')}>
            {said?.title ?? known.read.label}
          </b>
          <Facts rows={said?.fields ?? known.read.args} />
        </div>
      ) : (
        <p className={cn('mt-1.5', NOTE)}>
          {i18n._('Nobody has shown this wallet what that hash stands for. Whoever started it can copy the call data across.')}
        </p>
      )}

      {/* Who is behind it, since a count of signatures says nothing about whose */}
      <ItemGroup className="mt-2 gap-1 text-[12.5px]">
        {signatories.map((address) => (
          <Item key={address} className="items-baseline p-0">
            <ItemMedia className={call.approvals.includes(address) ? 'text-primary' : 'text-hint'}>
              {call.approvals.includes(address) ? '✓' : '·'}
            </ItemMedia>
            <ItemTitle
              className={cn('text-[12.5px] font-normal', !call.approvals.includes(address) && 'text-dim')}
            >
              {name(address)}
            </ItemTitle>
            <ItemActions className="ml-auto">
              <span className="font-mono text-[11.5px] text-dim">{shorten(address)}</span>
              {address === call.depositor && <Badge>{i18n._('started it')}</Badge>}
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>

      <p className={cn('mt-1.5', NOTE)}>
        {i18n._('Holding {amount} {symbol} from whoever started it, until it lands or is called off', { amount: formatAmount(call.deposit, { precision: 2 }), symbol })}
      </p>

      {!known && (
        <>
          <Field label={i18n._('Call data')}>
            <Input
              value={typed}
              spellCheck={false}
              className="font-mono text-[12.5px]"
              placeholder="0x…"
              onChange={(event) => setTyped(event.target.value)}
            />
          </Field>
          <Button
            type="button"
            variant="outline"
            className="mt-2"
            disabled={reading || typed.trim() === ''}
            onClick={() => void check(typed.trim(), true)}
          >
            {i18n._('Read it')}
          </Button>
        </>
      )}

      {problem && <p className="mt-1.5 text-[12.5px] text-destructive">{problem}</p>}

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {known && (!signed || call.approvals.length >= threshold) && (
          <Button
            type="button"
            onClick={() => onSign(known.hex, said ? said.title : known.read.label)}
          >
            {signed ? i18n._('Run it') : enough ? i18n._('Sign and run it') : i18n._('Add my signature')}
          </Button>
        )}
        {known && signed && call.approvals.length < threshold && (
          <span className={NOTE}>
            {i18n._('You have signed this one. It runs once the rest have.')}
          </span>
        )}
        {known && (
          <CopyButton text={known.hex} label={i18n._('Copy the call data')} spelled variant="outline" />
        )}
        {mine && (
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            {i18n._('Call it off')}
          </Button>
        )}
      </div>
    </Card>
  )
}
