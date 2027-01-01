import { i18n } from '@/i18n'
import { useMemo, useState, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useChain } from '@/chain/provider'
import { useBalances, useEvmAccount, useStanding, useSymbol } from '@/chain/queries'
import { labelOf } from '@/chain/identity'
import { cn } from '@/lib/cn'
import {
  isEvmAddress,
  isSubstrateAddress,
  paddedEvmAddress,
  resolveAddress,
  reviveAddress,
  shorten,
} from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { NOTE } from '@/components/ui/field'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Identicon } from '@/ui/Identicon'
import { ChevronDown } from 'lucide-react'
import { BOX } from '@/ui/Field'
import { IdentityVerdict } from './IdentityVerdict'
import type { Group } from './layout'
import { useAccountsStore } from './store'

/**
 * Anything worth offering by name. Accounts are the usual case, but a proxy, a
 * registrar and an address an EVM wallet holds are each a name over an address too.
 */
export interface Pickable {
  address: string
  name: string
  evmAddress?: string | null | undefined
}

const WIDE = 'w-full'
const EMPTY_OWNERS: ReadonlyMap<string, string> = new Map()
const cachedOwners = new WeakMap<Group[], ReadonlyMap<string, string>>()

function ownH160s(groups: Group[]): ReadonlyMap<string, string> {
  const cached = cachedOwners.get(groups)
  if (cached) return cached

  const map = new Map<string, string>()
  for (const group of groups) {
    for (const address of group.accounts) {
      if (isSubstrateAddress(address) && paddedEvmAddress(address) === null) {
        map.set(reviveAddress(address), address)
      }
    }
  }
  cachedOwners.set(groups, map)
  return map
}

/**
 * The wallet's own Numen accounts by the H160 pallet-revive derives for them.
 * Until the chain maps that H160 back, it names the fallback account instead,
 * which is not the account the H160 belongs to.
 */
function useOwnH160s(): ReadonlyMap<string, string> {
  const { evm } = useChain()
  const groups = useAccountsStore((state) => state.layout.groups)
  return evm === 'revive' ? ownH160s(groups) : EMPTY_OWNERS
}

/**
 * The account an address names. An H160 of the wallet's own is answered here.
 * Any other comes from the chain and stays undefined until it answers. Null is
 * input that names no account.
 */
function useAccountOf(input: string, owners: ReadonlyMap<string, string>): string | null | undefined {
  const trimmed = input.trim()
  const h160 = isEvmAddress(trimmed) ? trimmed.toLowerCase() : null
  const own = h160 ? owners.get(h160) : undefined
  const { data } = useEvmAccount(own ? null : h160)
  return h160 ? (own ?? data) : resolveAddress(trimmed)
}

/**
 * Names and chain identity on the left, machine addresses on the right, capped
 * at two lines even when a local name, on-chain identity, 0x and nu all appear.
 */
function AddressRow({
  account,
  title,
  bold = false,
  fallbackSubtitle,
  primaryAddress,
  secondaryAddress,
}: {
  account: string
  title: string
  bold?: boolean
  fallbackSubtitle?: string | null
  primaryAddress: string
  secondaryAddress?: string | null
}) {
  const { data: standing } = useStanding(account)
  const named = standing ? labelOf(standing) : ''

  return (
    <>
      <Identicon address={account} size={26} />
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-[15px]', bold && 'font-semibold')}>{title}</span>
        {named && standing ? (
          <span className="mt-px flex min-w-0 items-center gap-1 text-[12.5px] font-semibold">
            <IdentityVerdict standing={standing} />
            <span className="truncate">{named}</span>
          </span>
        ) : (
          fallbackSubtitle && (
            <span className="mt-px block truncate text-[12px] text-dim">{fallbackSubtitle}</span>
          )
        )}
      </span>
      {primaryAddress && (
        <span className="ml-auto shrink-0 pl-3 text-right">
          <span
            className={cn(
              'block font-mono text-[13px] whitespace-nowrap',
              secondaryAddress ? 'font-semibold text-foreground' : 'text-dim',
            )}
          >
            {primaryAddress}
          </span>
          {secondaryAddress && (
            <span className="block font-mono text-[11.5px] whitespace-nowrap text-dim">
              {secondaryAddress}
            </span>
          )}
        </span>
      )}
    </>
  )
}

function OptionContent({
  entry,
  owners,
  numenMode,
  shown,
}: {
  entry: Pickable
  owners: ReadonlyMap<string, string>
  numenMode: boolean
  shown: (address: string, account: string | null | undefined) => string
}) {
  const account = useAccountOf(entry.address, owners) ?? ''
  const entryEvm = numenMode ? (entry.evmAddress ?? null) : null
  const primaryAddress = entryEvm ? shorten(entryEvm) : shown(entry.address, account)
  const secondaryAddress = entryEvm && account ? shorten(account) : null

  return (
    <AddressRow
      account={account}
      title={entry.name}
      primaryAddress={primaryAddress}
      secondaryAddress={secondaryAddress}
    />
  )
}

/** The board's own filing, so a long list reads the way the accounts page does. */
export function filed<T extends Pickable>(choices: readonly T[], groups: { name: string; accounts: string[] }[]) {
  // The group carries the order the board draws, so the walk is over the group
  // rather than over the choices. Filtering the choices instead files every
  // entry under the right heading in the order they happened to be collected
  const offered = new Map(choices.map((entry) => [entry.address, entry]))
  const placed = new Set<string>()
  const known = groups
    .map((group) => ({
      name: group.name,
      items: group.accounts.flatMap((address) => {
        const entry = offered.get(address)
        if (!entry) return []
        placed.add(address)
        return [entry]
      }),
    }))
    .filter((section) => section.items.length > 0)

  const loose = choices.filter((entry) => !placed.has(entry.address))

  return loose.length > 0 ? [...known, { name: '', items: loose }] : known
}

type ListRow<T extends Pickable> =
  | { kind: 'heading'; key: string; name: string }
  | { kind: 'item'; key: string; entry: T }

function rowsOf<T extends Pickable>(
  choices: readonly T[],
  groups: { name: string; accounts: string[] }[],
): ListRow<T>[] {
  const rows: ListRow<T>[] = []
  for (const section of filed(choices, groups)) {
    if (section.name) rows.push({ kind: 'heading', key: `group:${section.name}`, name: section.name })
    for (const entry of section.items) {
      rows.push({ kind: 'item', key: `item:${entry.address}`, entry })
    }
  }
  return rows
}

const INITIAL_LIST_RECT = { width: 320, height: 280 }

function AddressMenu<T extends Pickable>({
  accounts,
  choices,
  groups,
  owners,
  evm,
  verbatim,
  placeholder,
  readOnly,
  typed,
  onTyped,
  accepts,
  shown,
  onTake,
  onPick,
  footer,
}: {
  accounts: readonly T[]
  choices: readonly T[]
  groups: Group[]
  owners: ReadonlyMap<string, string>
  evm: boolean
  verbatim: boolean
  placeholder: string
  readOnly: boolean
  typed: string
  onTyped: (next: string) => void
  accepts: (input: string) => boolean
  shown: (address: string, account: string | null | undefined) => string
  onTake: (address: string, raw: string) => void
  onPick: (entry: T) => void
  footer?: ReactNode | undefined
}) {
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null)
  const typedAccount = useAccountOf(typed, owners)
  const trimmed = typed.trim()
  const numenMode = !evm && !verbatim
  const typedIsEvm = isEvmAddress(trimmed)
  // An H160 typed into a Numen box goes out as the account the chain says it spends from
  const typedTakes = typedIsEvm
    ? numenMode
      ? typedAccount
      : trimmed
    : typedAccount
  const mapsToNumen = typedIsEvm && numenMode
  const matched = typedTakes
    ? accounts.find(
        (entry) =>
          entry.address === typedTakes || (typedAccount ? entry.address === typedAccount : false),
      )
    : undefined
  const rows = useMemo(() => rowsOf(choices, groups), [choices, groups])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => listEl,
    estimateSize: (index) => (rows[index]?.kind === 'heading' ? 24 : 46),
    overscan: 8,
    initialRect: INITIAL_LIST_RECT,
  })

  return (
    <Command
      // The list is names and addresses, and neither is worth fuzzy matching
      shouldFilter={false}
    >
      {!readOnly && (
        <CommandInput
          value={typed}
          onValueChange={(next) => {
            if (listEl) listEl.scrollTop = 0
            onTyped(next)
          }}
          placeholder={placeholder}
        />
      )}

      <CommandList ref={setListEl}>
        {!readOnly && typed !== '' && !accepts(typed) && (
          <p className="px-3 py-2.5 text-[13.5px] text-destructive">
            {evm ? i18n._('Not an EVM address') : i18n._('Not a Numen or EVM address')}
          </p>
        )}
        {!readOnly && accepts(typed) && (
          <CommandItem
            value={typed}
            disabled={!typedTakes}
            onSelect={() => typedTakes && onTake(typedTakes, trimmed)}
          >
            <AddressRow
              account={typedAccount ?? ''}
              title={matched ? matched.name : i18n._('Use this address')}
              bold={Boolean(matched)}
              fallbackSubtitle={
                mapsToNumen ? (typedAccount ? (matched ? null : i18n._('Numen account')) : i18n._('Resolving…')) : null
              }
              primaryAddress={mapsToNumen ? shorten(trimmed) : shown(typed, typedAccount)}
              secondaryAddress={mapsToNumen && typedAccount ? shorten(typedAccount) : null}
            />
          </CommandItem>
        )}

        {rows.length > 0 && (
          <CommandGroup>
            <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index]!
                if (row.kind === 'heading') {
                  return (
                    <div
                      key={row.key}
                      data-index={virtualRow.index}
                      ref={virtualizer.measureElement}
                      cmdk-group-heading=""
                      aria-hidden
                      className="absolute top-0 left-0 w-full"
                      style={{ transform: `translateY(${virtualRow.start}px)` }}
                    >
                      {row.name}
                    </div>
                  )
                }

                return (
                  <CommandItem
                    key={row.key}
                    data-index={virtualRow.index}
                    ref={virtualizer.measureElement}
                    value={`${row.entry.name} ${row.entry.address}`}
                    onSelect={() => onPick(row.entry)}
                    className="absolute top-0 left-0 w-full"
                    style={{ transform: `translateY(${virtualRow.start}px)` }}
                  >
                    <OptionContent
                      entry={row.entry}
                      owners={owners}
                      numenMode={numenMode}
                      shown={shown}
                    />
                  </CommandItem>
                )
              })}
            </div>
          </CommandGroup>
        )}

        {footer && (
          <>
            {rows.length > 0 && <div className="my-1.5 border-t border-border" />}
            {footer}
          </>
        )}
      </CommandList>
    </Command>
  )
}

/**
 * Every account address in the wallet, in one box. A name over an address on
 * the left, what the chain says about it on the right, and everything worth
 * offering behind the arrow.
 *
 * The list, the search, the keyboard and the popover are cmdk's and Radix's.
 * What is left here is which accounts to offer and what to draw in the box.
 */
export function AddressField<T extends Pickable>({
  label,
  value,
  onChange,
  accounts,
  onPick,
  aside,
  className = WIDE,
  evm = false,
  verbatim = false,
  placeholder = evm ? '0x…' : i18n._('nu… or 0x…'),
  labelled = true,
  readOnly = false,
  footer,
}: {
  label: string
  value: string
  onChange: (address: string) => void
  accounts: readonly T[]
  /** The whole entry rather than its address, for lists keyed by something else. */
  onPick?: (picked: T) => void
  /** The last word on the right, for whatever the chain says about it. */
  aside?: ReactNode
  className?: string
  /**
   * For a token, which only an H160 can hold. The box then takes nothing else
   * and shows the H160 instead of the Numen account it maps onto.
   */
  evm?: boolean
  /**
   * Hands an H160 on as typed, for a caller that decides what it stands for.
   * The watch form is one. Only the H160 tells an address an EVM wallet holds
   * from the Numen account it spends from.
   */
  verbatim?: boolean
  placeholder?: string
  /** Off in a table, where the column heading has already said it once. */
  labelled?: boolean
  /** For the places only a listed entry will do, where the list is the answer. */
  readOnly?: boolean
  /** Extra options appended inside the open dropdown, such as unconnected extensions. */
  footer?: ((close: () => void) => ReactNode) | undefined
}) {
  const { evm: evmLayer } = useChain()
  const symbol = useSymbol()
  const groups = useAccountsStore((state) => state.layout.groups)
  const owners = useOwnH160s()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [entered, setEntered] = useState<{ raw: string; account: string } | null>(null)

  const resolved = useAccountOf(value, owners) ?? null
  const accepts = (input: string) =>
    isEvmAddress(input.trim()) || (!evm && resolveAddress(input) !== null)
  const shown = (address: string, account: string | null | undefined) =>
    evm || (verbatim && isEvmAddress(address.trim()))
      ? shorten(address.trim())
      : shorten(account ?? '')
  const known = accounts.find((entry) => entry.address === value || entry.address === resolved)
  // A list whose only entry is what is already there is not a choice
  const choices = useMemo(
    () => accounts.filter((entry) => entry.address !== value),
    [accounts, value],
  )
  // Only what the box is pointed at, so nothing is read until it is a place
  const balances = useBalances(resolved ? [resolved] : [])
  const landing = resolved ? balances[resolved] : undefined
  const holds =
    landing &&
    i18n._('transferable {amount} {symbol}', { amount: formatAmount(landing.transferable, { precision: 4 }), symbol })

  const raw = entered && entered.account === value ? entered.raw : null
  const trimmedValue = value.trim()
  const isValid = accepts(value)
  const numenMode = !evm && !verbatim
  const knownEvm = numenMode ? (known?.evmAddress ?? null) : null
  const typedEvm =
    numenMode && !known
      ? isEvmAddress(trimmedValue)
        ? trimmedValue
        : raw !== null
          ? isEvmAddress(raw)
            ? raw
            : null
          : evmLayer === 'revive' && resolved
            ? paddedEvmAddress(resolved)
            : null
      : null
  const matchedTypedEvm =
    numenMode && known && !known.evmAddress && raw !== null && isEvmAddress(raw) ? raw : null

  const primaryShown = !isValid
    ? value
    : knownEvm
      ? shorten(knownEvm)
      : typedEvm
        ? shorten(typedEvm)
        : shown(value, resolved)
  const left = known?.name || primaryShown || placeholder
  const right = known && isValid && primaryShown && primaryShown !== known.name ? primaryShown : null
  const subline =
    (knownEvm || typedEvm) && resolved
      ? i18n._('Numen account {resolved}', { resolved: shorten(resolved) })
      : matchedTypedEvm
        ? i18n._('EVM address {matchedTypedEvm}', { matchedTypedEvm: shorten(matchedTypedEvm) })
        : null

  const take = (address: string, input?: string) => {
    setEntered(input ? { raw: input, account: address } : null)
    onChange(address)
    setTyped('')
    setOpen(false)
  }

  // Nothing to type and nothing to pick leaves nothing to open, so the box says
  // so rather than promising a choice it does not have
  const offers = !readOnly || choices.length > 0 || Boolean(footer)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={label}
        disabled={!offers}
        className={cn(
          BOX,
          'flex items-center gap-3 pr-2 text-left',
          labelled && 'mt-2.5 first:mt-0',
          className,
          'data-[state=open]:border-primary',
        )}
      >
        {/* Shorter than the text line rather than taller, so a row of boxes
            comes out one height */}
        <Identicon address={resolved ?? ''} size={labelled ? 34 : 20} />

        <span className="min-w-0 flex-1">
          {labelled && (
            <span className="flex items-baseline gap-3 text-[11.5px] whitespace-nowrap text-dim">
              {label}
              <span className="ml-auto truncate">{aside || holds}</span>
            </span>
          )}
          <span className="flex items-baseline gap-3">
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-[15px]',
                known ? 'font-semibold' : 'font-mono whitespace-nowrap',
                !value && 'text-hint',
              )}
            >
              {left}
            </span>
            {right && (
              <span className={cn('shrink-0 font-mono whitespace-nowrap', NOTE)}>{right}</span>
            )}
          </span>
          {subline && (
            <span className="mt-px block truncate font-mono text-[12px] whitespace-nowrap text-dim">
              {subline}
            </span>
          )}
        </span>

        {/* Kept in place rather than dropped, so a column of these lines up */}
        <ChevronDown className={cn('size-4 shrink-0 text-dim', !offers && 'invisible')} strokeWidth={2.4} />
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={8}
        className="w-(--radix-popover-trigger-width) p-1.5"
      >
        {open && (
          <AddressMenu
            accounts={accounts}
            choices={choices}
            groups={groups}
            owners={owners}
            evm={evm}
            verbatim={verbatim}
            placeholder={placeholder}
            readOnly={readOnly}
            typed={typed}
            onTyped={setTyped}
            accepts={accepts}
            shown={shown}
            onTake={take}
            onPick={(entry) => {
              setEntered(null)
              if (onPick) {
                onPick(entry)
                setOpen(false)
              } else {
                take(entry.address)
              }
            }}
            footer={footer?.(() => setOpen(false))}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}
