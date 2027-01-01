import { i18n } from '@/i18n'
import { useState, type ReactNode } from 'react'
import { Puzzle } from 'lucide-react'
import { useChain } from '@/chain/provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CommandGroup, CommandItem } from '@/components/ui/command'
import { FieldError } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { WalletIcon } from '@/evm/WalletControls'
import { evmErrorMessage, wasRejected } from '@/evm/wallet'
import { isSubstrateAddress, mirrorOf, toNumenAddress } from '@/lib/address'
import { cn } from '@/lib/cn'
import { Field } from '@/ui/Field'
import { Select } from '@/ui/Select'
import { AddressField } from './AddressField'
import {
  useExtensionsStore,
  useUnconnectedExtensions,
  type ExtensionChoice,
} from './extensions'
import type { Account } from './types'

export function ExtensionIcon({ choice, className }: { choice: ExtensionChoice; className: string }) {
  const wallet = choice.kind === 'evm' ? choice.wallet : choice.iconWallet
  if (wallet) return <WalletIcon wallet={wallet} className={className} />
  return <Puzzle className={cn(className, 'text-muted-foreground')} />
}

/**
 * Picks a signing account or connects an installed browser extension on the
 * spot without adding cards to the Accounts board.
 */
export function SignerPicker({
  label,
  value,
  onChange,
  accounts,
  aside,
  allowEvm = true,
  emptyReason,
}: {
  label: string
  value: string
  onChange: (address: string) => void
  accounts: readonly Account[]
  aside?: ReactNode
  allowEvm?: boolean
  emptyReason?: string | undefined
}) {
  const { evm } = useChain()
  const connectSubstrate = useExtensionsStore((s) => s.connectSubstrate)
  const connectEvm = useExtensionsStore((s) => s.connectEvm)
  const unconnected = useUnconnectedExtensions(allowEvm)
  const [pickedId, setPickedId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const selected = unconnected.find((choice) => choice.id === pickedId) ?? unconnected[0]
  const hasBothKinds =
    unconnected.some((choice) => choice.kind === 'substrate') &&
    unconnected.some((choice) => choice.kind === 'evm')

  const connect = async (choice: ExtensionChoice) => {
    setError('')
    setBusy(true)
    try {
      if (choice.kind === 'evm') {
        const found = await connectEvm(choice.wallet)
        if (found.length === 0) {
          setError(i18n._('{label} shared no accounts', { label: choice.label }))
          return
        }
        if (evm) onChange(mirrorOf(found[0]!, evm))
        return
      }
      const found = await connectSubstrate(choice.backend.id)
      const first = found.find((entry) => isSubstrateAddress(entry.address))
      if (!first) {
        setError(i18n._('{label} shared no accounts', { label: choice.label }))
        return
      }
      onChange(toNumenAddress(first.address))
    } catch (problem) {
      if (choice.kind === 'evm') {
        if (!wasRejected(problem)) {
          setError(evmErrorMessage(problem, i18n._('{label} refused the connection', { label: choice.label })))
        }
        return
      }
      setError(i18n._('{label} refused the connection', { label: choice.label }))
    } finally {
      setBusy(false)
    }
  }

  if (accounts.length === 0) {
    const fallback =
      emptyReason ??
      (allowEvm
        ? i18n._('No signing account or browser extension found')
        : i18n._('Needs a Numen account or Substrate extension'))

    return (
      <>
        <Field label={label} aside={selected ? i18n._('Not connected') : undefined}>
          {!selected ? (
            <p className="pt-0.5 text-[13.5px] text-dim">{fallback}</p>
          ) : (
            <div className="mt-1 flex items-center justify-between gap-2">
              {unconnected.length > 1 ? (
                <Select
                  value={selected.id}
                  onValueChange={setPickedId}
                  options={unconnected.map((choice) => ({
                    value: choice.id,
                    label: choice.label,
                    group: hasBothKinds ? (choice.kind === 'evm' ? 'EVM' : 'Substrate') : undefined,
                    icon: <ExtensionIcon choice={choice} className="size-3.5" />,
                  }))}
                  label={i18n._('Browser extension')}
                  className="min-w-0 text-[15px] font-semibold"
                  trailing={
                    <Badge variant="muted">{selected.kind === 'evm' ? 'EVM' : 'Substrate'}</Badge>
                  }
                >
                  <ExtensionIcon choice={selected} className="size-4" />
                </Select>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
                  <ExtensionIcon choice={selected} className="size-4" />
                  <span className="truncate">{selected.label}</span>
                  <Badge variant="muted">{selected.kind === 'evm' ? 'EVM' : 'Substrate'}</Badge>
                </span>
              )}
              <Button
                type="button"
                variant="soft"
                size="xs"
                disabled={busy}
                onClick={() => void connect(selected)}
              >
                {busy && <Spinner />}
                {i18n._('Connect')}
              </Button>
            </div>
          )}
        </Field>
        <FieldError>{error}</FieldError>
      </>
    )
  }

  return (
    <>
      <AddressField
        label={label}
        value={value}
        onChange={onChange}
        accounts={accounts}
        aside={aside}
        readOnly
        footer={
          unconnected.length > 0
            ? (close) => (
                <CommandGroup heading={i18n._('Browser extensions')}>
                  {unconnected.map((choice) => (
                    <CommandItem
                      key={choice.id}
                      value={`${choice.label} ${choice.kind}`}
                      disabled={busy}
                      onSelect={() => {
                        close()
                        void connect(choice)
                      }}
                      className="gap-2.5 px-2.5 py-2"
                    >
                      <ExtensionIcon choice={choice} className="size-5 shrink-0" />
                      <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium">
                        {choice.label}
                      </span>
                      <Badge variant="muted">{choice.kind === 'evm' ? 'EVM' : 'Substrate'}</Badge>
                      <span className="shrink-0 rounded-md bg-primary-soft px-2 py-[3px] text-[11px] font-bold text-primary">
                        {i18n._('Connect')}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )
            : undefined
        }
      />
      <FieldError>{error}</FieldError>
    </>
  )
}
