import { i18n } from '@/i18n'
import { useEffect, useId, useMemo, useState } from 'react'
import { useChain } from '@/chain/provider'
import { useFacts } from '@/chain/queries'
import type { EvmLayer } from '@/chain/types'
import { evmErrorMessage, useEvmWallets, wasRejected, type EvmWallet } from '@/evm/wallet'
import { cn } from '@/lib/cn'
import type { DocKey } from '@/lib/docs'
import {
  isEvmAddress,
  isSubstrateAddress,
  mirrorOf,
  reviveAccount,
  toNumenAddress,
} from '@/lib/address'
import { addressOf, newMnemonic, previewSuri, seedOf } from '@/signing/vault'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { RefreshCw } from 'lucide-react'
import { Identicon } from '@/ui/Identicon'
import { LEDE, Modal } from '@/ui/Modal'
import { Field, INSIDE } from '@/ui/Field'
import {
  CAPTION,
  Field as Row,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  NOTE,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/ui/Select'
import { toast, toastProblem } from '@/ui/Toast'
import { extensionChoicesOf, useExtensionsStore } from './extensions'
import { GroupField } from './GroupField'
import { UNGROUPED_ID, type WatchEntry } from './layout'
import { ExtensionIcon } from './SignerPicker'
import { useAccountsStore } from './store'
import { NoExtensionError } from './useAccounts'
import { AddressField } from './AddressField'

type Kind = 'extension' | 'create' | 'phrase' | 'watch'

const KINDS: Array<{ id: Kind; label: string }> = [
  { id: 'extension', get label() { return i18n._('Browser extension') } },
  { id: 'create', get label() { return i18n._('New account') } },
  { id: 'phrase', get label() { return i18n._('From seed') } },
  { id: 'watch', get label() { return i18n._('Watch only') } },
]

const KIND_DOCS: Record<Kind, DocKey> = {
  extension: 'importExtension',
  create: 'createLocal',
  phrase: 'importSeed',
  watch: 'createAccountSection',
}

interface AddAccountModalProps {
  connectExtension: (id?: string) => Promise<number>
  connectEvmWallet: (wallet: EvmWallet) => Promise<number>
  onClose: () => void
}

/**
 * Shown once, and only here. Nothing stores the seed, so a user who does not
 * write it down now cannot get it back from the wallet.
 *
 * Which is why the key itself is stored on Done rather than before this. Leaving
 * this screen any other way loses the seed and the account together, instead
 * of keeping an account whose seed nobody ever read.
 */
function MnemonicNotice({
  mnemonic,
  onDone,
  onClose,
}: {
  mnemonic: string
  onDone: () => boolean | void
  onClose: () => void
}) {
  const [saved, setSaved] = useState(false)
  const savedId = useId()
  const seed = useMemo(() => seedOf(mnemonic), [mnemonic])

  return (
    <Modal
      title={i18n._('Write this down')}
      doc="createLocal"
      submitLabel={i18n._('Done')}
      cancelLabel={null}
      disabled={!saved}
      onSubmit={onDone}
      onClose={onClose}
    >
      <p className={LEDE}>
        {i18n._('The secret seed value for this account. Ensure that you keep this in a safe place, with access to the seed you can re-create the account.')}
      </p>

      <FieldSet className="mt-3">
        <FieldLegend>{i18n._('Mnemonic seed')}</FieldLegend>
        {/* Ordered, because the words in another order open another account */}
        <Card asChild variant="muted" className="grid grid-cols-4 gap-x-2 gap-y-2.5">
          <ol>
            {mnemonic.split(' ').map((word, place) => (
              <li key={place} className="text-center text-[15px] font-semibold">
                {word}
              </li>
            ))}
          </ol>
        </Card>
      </FieldSet>

      <FieldSet className="mt-3">
        <FieldLegend>{i18n._('Raw seed')}</FieldLegend>
        <Card asChild variant="muted" className="p-3 font-mono text-[12.5px] break-all">
          <p>{seed}</p>
        </Card>
      </FieldSet>

      <Row orientation="horizontal" className="mt-3.5">
        <Checkbox id={savedId} checked={saved} onCheckedChange={(checked) => setSaved(checked === true)} />
        <FieldLabel htmlFor={savedId}>{i18n._('I have written the seed down somewhere safe')}</FieldLabel>
      </Row>
    </Modal>
  )
}

/**
 * What watching an address stores. An H160 pallet-revive maps back to an
 * account is that account. Any other is filed under the account it spends
 * from, which the board files again whenever the layer changes.
 */
function watched(input: string, owner: string | null, evm: EvmLayer | null): Omit<WatchEntry, 'name'> {
  if (!isEvmAddress(input)) return { address: toNumenAddress(input), evmAddress: null }
  if (owner && owner !== reviveAccount(input)) return { address: owner, evmAddress: null }
  return { address: mirrorOf(input, evm ?? 'frontier'), evmAddress: input }
}

export function AddAccountModal({
  connectExtension,
  connectEvmWallet,
  onClose,
}: AddAccountModalProps) {
  const { repository, evm } = useChain()
  const { data: facts } = useFacts()
  const addWatch = useAccountsStore((s) => s.addWatch)
  const moveAccount = useAccountsStore((s) => s.moveAccount)
  const importSuri = useAccountsStore((s) => s.importSuri)
  const evmWallets = useEvmWallets()

  const [kind, setKind] = useState<Kind>('extension')
  const kindId = useId()
  const substrateBackends = useExtensionsStore((s) => s.substrateBackends)
  const refreshSubstrate = useExtensionsStore((s) => s.refreshSubstrate)
  const [pickedExt, setPickedExt] = useState('')
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [phrase, setPhrase] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [groupId, setGroupId] = useState(UNGROUPED_ID)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mnemonic, setMnemonic] = useState('')

  useEffect(() => {
    void refreshSubstrate().catch(() => {})
  }, [refreshSubstrate])

  const hasBothKinds = substrateBackends.length > 0 && evmWallets.length > 0

  const extensionChoices = useMemo(
    () => extensionChoicesOf(substrateBackends, evmWallets),
    [substrateBackends, evmWallets],
  )

  const selectedExtension =
    extensionChoices.find((choice) => choice.id === pickedExt) ?? extensionChoices[0]

  // The phrase a new key would get, so its face can be seen before it exists
  const [draft, setDraft] = useState(newMnemonic)
  const draftAddress = useMemo(() => addressOf(draft), [draft])
  const previewAddress = useMemo(() => previewSuri(phrase), [phrase])

  const useExtension = () => {
    setError('')
    const evmChoice = extensionChoices.find((choice) => choice.kind === 'evm')
    if (evmChoice) setPickedExt(evmChoice.id)
    setKind('extension')
  }

  const place = (created: string) => moveAccount(created, groupId, Number.MAX_SAFE_INTEGER)

  const importFromExtension = async () => {
    setBusy(true)
    try {
      if (selectedExtension?.kind === 'evm') {
        const count = await connectEvmWallet(selectedExtension.wallet)
        toast(
          count
            ? i18n._('{count, plural, =1 {1 account} other {{count} accounts}} connected', { count })
            : i18n._('{name} shared no accounts', { name: selectedExtension.wallet.info.name }),
        )
        onClose()
        return
      }
      const count = await connectExtension(selectedExtension?.backend.id)
      toast(
        count
          ? i18n._('{count, plural, =1 {1 account} other {{count} accounts}} imported', { count })
          : i18n._('{value} shared no accounts', { value: selectedExtension?.label ?? 'The extension' }),
      )
      onClose()
    } catch (problem) {
      if (selectedExtension?.kind === 'evm') {
        if (!wasRejected(problem)) {
          setError(
            evmErrorMessage(problem, i18n._('{name} refused the connection', { name: selectedExtension.wallet.info.name })),
          )
        }
        return
      }
      setError(
        problem instanceof NoExtensionError
          ? i18n._('No signing extension found. Install one and reload the page.')
          : i18n._('{value} refused the connection', { value: selectedExtension?.label ?? 'The extension' }),
      )
    } finally {
      setBusy(false)
    }
  }

  const addWatchAccount = async () => {
    const input = address.trim()
    if (!isEvmAddress(input) && !isSubstrateAddress(input)) {
      setError(i18n._('Enter a Numen or EVM address'))
      return
    }

    setBusy(true)
    try {
      const owner = isEvmAddress(input) && evm === 'revive' ? await repository.evmAccount(input) : null
      const entry = watched(input, owner, evm)
      addWatch({ ...entry, name: name.trim() || i18n._('Watched account') })
      place(entry.address)
      toast(i18n._('Watch account added'))
      onClose()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
    } finally {
      setBusy(false)
    }
  }

  const passwordProblem = () => {
    if (!password) return i18n._('Set a password. An empty one stores the account unencrypted')
    if (password !== repeat) return i18n._('The two passwords do not match')
    return ''
  }

  const createLocalKey = () => {
    const problem = passwordProblem()
    if (problem) {
      setError(problem)
      return false
    }

    setMnemonic(draft)
    return false
  }

  const storeLocalKey = () => {
    try {
      place(importSuri(name.trim() || i18n._('Local account'), draft, password))
    } catch (problem) {
      toastProblem(problem instanceof Error ? problem.message : i18n._('That account could not be stored'))
      return false
    }
    toast(i18n._('Account created'))
  }

  const importPhrase = () => {
    const problem = passwordProblem()
    if (problem) {
      setError(problem)
      return false
    }

    try {
      place(importSuri(name.trim() || i18n._('Local account'), phrase, password))
      toast(i18n._('Account imported'))
      return true
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : i18n._('That seed could not be read'))
      return false
    }
  }

  const submit = () => {
    setError('')
    if (kind === 'extension') {
      void importFromExtension()
      return false
    }
    if (kind === 'watch') {
      void addWatchAccount()
      return false
    }
    if (kind === 'create') return createLocalKey()
    return importPhrase() ? undefined : false
  }

  if (mnemonic) {
    return <MnemonicNotice mnemonic={mnemonic} onDone={storeLocalKey} onClose={onClose} />
  }

  const nameField = (
    <Field label={i18n._('Name')}>
      <Input
        value={name}
        maxLength={40}
        placeholder={kind === 'watch' ? i18n._('Watched account') : i18n._('Local account')}
        onChange={(event) => setName(event.target.value)}
      />
    </Field>
  )

  const passwordFields = (
    <FieldSet className="mt-5">
      <Field label={i18n._('Password')}>
        <Input
          type="password"
          value={password}
          autoComplete="new-password"
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      <Field label={i18n._('Repeat password')}>
        <Input
          type="password"
          value={repeat}
          autoComplete="new-password"
          onChange={(event) => setRepeat(event.target.value)}
        />
      </Field>
    </FieldSet>
  )

  return (
    <Modal
      title={i18n._('Add account')}
      doc={KIND_DOCS[kind]}
      submitLabel={kind === 'extension' ? i18n._('Connect') : kind === 'create' ? i18n._('Create') : i18n._('Add')}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
    >
      <FieldSet>
        <FieldLegend>{i18n._('Source')}</FieldLegend>
        <RadioGroup
          value={kind}
          onValueChange={(value) => setKind(value as Kind)}
          className="flex flex-wrap gap-x-3.5 gap-y-1.5"
        >
          {KINDS.map((option) => (
            <Row key={option.id} orientation="horizontal" className="w-fit gap-1.5">
              <RadioGroupItem id={`${kindId}-${option.id}`} value={option.id} />
              <FieldLabel htmlFor={`${kindId}-${option.id}`}>{option.label}</FieldLabel>
            </Row>
          ))}
        </RadioGroup>
      </FieldSet>

      {kind === 'extension' && (
        <>
          {extensionChoices.length === 0 ? (
            <Empty className="mt-3 p-6">
              <EmptyHeader>
                <EmptyTitle className="font-semibold text-foreground">
                  {i18n._('No wallet extension found')}
                </EmptyTitle>
                <EmptyDescription>
                  {i18n._("Install MetaMask, Rabby, or a Substrate extension and reload. On mobile, open this page inside MetaMask's browser.")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              {extensionChoices.length > 1 && selectedExtension && (
                <Field label={i18n._('Extension')} aside={selectedExtension.kind === 'evm' ? 'EVM' : 'Substrate'}>
                  <Select
                    value={selectedExtension.id}
                    onValueChange={setPickedExt}
                    options={extensionChoices.map((choice) => ({
                      value: choice.id,
                      label: choice.label,
                      group: hasBothKinds ? (choice.kind === 'evm' ? 'EVM' : 'Substrate') : undefined,
                      icon: <ExtensionIcon choice={choice} className="size-3.5" />,
                    }))}
                    label={i18n._('Extension')}
                    className={INSIDE}
                  >
                    <ExtensionIcon choice={selectedExtension} className="size-3.5" />
                  </Select>
                </Field>
              )}

              {extensionChoices.length === 1 && selectedExtension && (
                <Item variant="muted" className="mt-3 gap-2.5 rounded-lg p-2.5">
                  <ItemMedia>
                    <ExtensionIcon choice={selectedExtension} className="size-5" />
                  </ItemMedia>
                  <ItemContent className="text-[14px] font-semibold">
                    {selectedExtension.label}
                  </ItemContent>
                  <ItemActions>
                    <Badge variant="muted">
                      {selectedExtension.kind === 'evm' ? 'EVM' : 'Substrate'}
                    </Badge>
                  </ItemActions>
                </Item>
              )}

              <p className={cn('mt-3.5', LEDE)}>
                {selectedExtension?.kind === 'evm'
                  ? facts?.dispatchPrecompile
                    ? i18n._('Your EVM wallet holds the keys and signs withdrawals, token transfers, governance votes, and vesting. Identity and staking need a Numen account.')
                    : i18n._('Your EVM wallet holds the keys and signs withdrawals and token transfers. Governance, identity, and staking need a Numen account.')
                  : i18n._('Your extension holds the keys and signs every transfer. Numen Wallet only ever sees the addresses it hands over.')}
              </p>
            </>
          )}
        </>
      )}

      {kind === 'create' && (
        <>
          {nameField}
          <Item variant="muted" className="mt-3.5 gap-2.5 rounded-lg p-2.5">
            <ItemMedia>
              <Identicon address={draftAddress} />
            </ItemMedia>
            <ItemContent className="font-mono text-[12.5px] break-all">{draftAddress}</ItemContent>
            <ItemActions>
              <Button type="button" variant="outline" onClick={() => setDraft(newMnemonic())}>
                <RefreshCw />
                {i18n._('Reroll')}
              </Button>
            </ItemActions>
          </Item>
          {passwordFields}
          <GroupField value={groupId} onChange={setGroupId} />
          <p className={cn('mt-3', NOTE)}>
            {i18n._('The account is kept in this browser, encrypted with this password. Losing both the password and the seed loses it.')}
          </p>
        </>
      )}

      {kind === 'phrase' && (
        <>
          <Item
            variant="muted"
            className="mt-3 justify-between gap-2.5 rounded-lg p-2.5 max-[560px]:flex-col max-[560px]:items-start"
          >
            <ItemContent>
              <ItemTitle className="whitespace-normal">{i18n._('Numen (nu…) seeds only')}</ItemTitle>
              <ItemDescription className="mt-0.5 text-[12px] whitespace-normal">
                {i18n._('MetaMask and EVM seeds do not work here. Connect your extension instead.')}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button type="button" variant="outline" size="sm" onClick={useExtension}>
                {i18n._('Use extension')}
              </Button>
            </ItemActions>
          </Item>
          <Field label={i18n._('Seed')} className="mt-3">
            <Input
              className="font-mono"
              value={phrase}
              placeholder={i18n._('twelve words, or a seed and //path')}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setPhrase(event.target.value)}
            />
          </Field>
          {previewAddress && (
            <Item variant="muted" className="mt-2.5 gap-2.5 rounded-lg p-2.5">
              <ItemMedia>
                <Identicon address={previewAddress} />
              </ItemMedia>
              <ItemContent>
                <span className={CAPTION}>{i18n._('Numen address')}</span>
                <span className="mt-0.5 font-mono text-[12.5px] break-all">{previewAddress}</span>
              </ItemContent>
            </Item>
          )}
          {nameField}
          {passwordFields}
          <GroupField value={groupId} onChange={setGroupId} />
        </>
      )}

      {kind === 'watch' && (
        <>
          {nameField}
          {/* Nothing to offer, since an account this wallet already holds is
              not one worth watching */}
          <AddressField label={i18n._('Address')} value={address} onChange={setAddress} accounts={[]} verbatim />
          <GroupField value={groupId} onChange={setGroupId} />
        </>
      )}

      <FieldError>{error}</FieldError>
    </Modal>
  )
}
