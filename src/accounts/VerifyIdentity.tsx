import { Trans } from '@lingui/react/macro'
import { i18n } from '@/i18n'
import { useEffect, useState } from 'react'
import { defaultNetwork, IDENTITY_CHECK_FEE, NETWORKS, siteOf, type NetworkId } from '@/chain/config'
import {
  carriedBy,
  depositFor,
  dropped,
  identityFrom,
  LABELS,
  named,
  overlong,
  pictured,
  seatOf,
  type Profile,
  type Proven,
} from '@/chain/identity'
import { useChain } from '@/chain/provider'
import { useFacts, useRegistrars, useStanding, useSymbol } from '@/chain/queries'
import {
  alive,
  minutesLeft,
  PROVIDER_NAMES,
  PROVIDERS,
  runningOut,
  SPARE_MINUTES,
  verify,
  VerifyError,
  type Provider,
} from '@/chain/verify'
import { cn } from '@/lib/cn'
import { formatAmount } from '@/lib/balance'
import { signMessage } from '@/signing/message'
import { Button } from '@/components/ui/button'
import { Facts, type Fact } from '@/ui/Facts'
import { Tip } from '@/ui/Tip'
import { Info, Trash2 } from 'lucide-react'
import { CAPTION, FieldError, NOTE } from '@/components/ui/field'
import { Item, ItemActions, ItemContent, ItemGroup } from '@/components/ui/item'
import { CallPage, SignerField, signerFor, useLaunch, useSigning } from './Authorize'
import type { IdentityFormProps } from './IdentityModal'
import { IdentityLine } from './IdentityLine'
import { signsAlone } from './types'

const list = new Intl.ListFormat('en', { type: 'conjunction' })

const SITE_NAMES: Record<NetworkId, string> = {
  mainnet: 'Numen Mainnet',
  testnet: 'Numen Testnet',
  local: 'Numen Local',
}

/** Half a minute, so a row never shows a minute that has already gone. */
const TICK_MS = 30_000

const deadline = () => i18n._('Your sign-in lasts an hour. Sign too late and the registrar rejects your identity.')

/**
 * The wall clock, read afresh each render and nudged so the renders keep
 * coming. A sign in dies on its own while the dialog sits open, and both the
 * rows and the bill have to notice that without a click.
 */
function useNow(every: number): number {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((count) => count + 1), every)
    return () => clearInterval(timer)
  }, [every])
  return Date.now()
}

/**
 * Signing in proves a handle and the dialog holds it, since a proof is spent by
 * one judgement and every channel has to ride the same signature. That
 * signature pays the treasury one price per sign in, a transfer the judge
 * matches against this very extrinsic. The other tab is for whoever wants a
 * record carrying claims no bot can check.
 */
export function VerifyIdentity({
  account,
  signers,
  tabs,
  draft,
  patch,
  sent,
  onClose,
}: IdentityFormProps) {
  const { network } = useChain()
  const symbol = useSymbol()
  const { data: standing } = useStanding(account.address)
  const { data: registrars } = useRegistrars()
  const { data: facts } = useFacts()
  const registration = standing?.own ?? null
  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)
  const launch = useLaunch()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<Provider | 'signing' | null>(null)
  // A channel that will not prove answers in its own row, the signature
  // answers under the password
  const [failed, setFailed] = useState<Partial<Record<Provider, string>>>({})
  // Dropping a checked handle is an intent for this signature alone, so it
  // dies with the dialog instead of riding the draft
  const [removed, setRemoved] = useState<Partial<Record<Provider, boolean>>>({})
  const [error, setError] = useState('')

  const now = useNow(TICK_MS)

  // The form owns a field the moment somebody types, before that the chain does
  const profile: Profile = {
    display: draft.display ?? registration?.info.display ?? '',
    avatar: draft.avatar ?? registration?.info.avatar ?? '',
    bio: draft.bio ?? registration?.info.bio ?? '',
  }
  const hasName = named(profile.display)
  const hasPicture = pictured(profile.avatar)
  // The identity site only answers the wallet host of its network. Its
  // sign ins only count on that network
  const home = defaultNetwork()
  const offsite =
    new URL(network.identitySite).origin !== new URL(NETWORKS[home].identitySite).origin
  const elsewhere = siteOf(network.identitySite)
  const checks = offsite ? {} : alive(draft.checks, now)
  const loses = dropped(registration ?? null)

  const registrar = seatOf(registrars ?? [], network.registrar)

  // A handle the bot already stands behind opens proved and rides for free,
  // only a sign in past what the chain holds is on the bill
  const carried = carriedBy(registration, registrar)
  const fresh = PROVIDERS.filter((provider) => {
    const check = checks[provider]
    return check !== undefined && check.handle !== carried[provider]
  })
  const closing = runningOut(checks, fresh, now)
  const worn: Proven = {
    telegram: checks.telegram?.handle ?? (removed.telegram ? '' : (carried.telegram ?? '')),
    discord: checks.discord?.handle ?? (removed.discord ? '' : (carried.discord ?? '')),
  }
  const proven = PROVIDERS.filter((provider) => worn[provider] !== '').length
  const emptied =
    proven === 0 && PROVIDERS.some((provider) => removed[provider] && carried[provider])
  const cost = IDENTITY_CHECK_FEE * BigInt(fresh.length)
  const record = identityFrom(profile, worn)
  const stuck =
    (needsPassword && password === '') ||
    overlong(record).length > 0 ||
    !hasName ||
    !hasPicture

  // The judgement fee is the chain's own rail. Filing while a paid request
  // still stands would break the whole batch, so the open request rides
  // instead of a second filing
  const asked =
    registration?.judgements.some(
      (verdict) => verdict.registrar === registrar?.index && verdict.judgement === 'FeePaid',
    ) ?? false

  // What the form would sign, quoted by the bill and the fee whether or not a
  // channel has been proved yet. The two states with nothing to quote say so
  // in place of the bill. The chain says where the sign fee lands, so there is
  // no call to build until it has answered
  const operation =
    registrar !== undefined && facts !== undefined && !emptied
      ? ({
          kind: 'registerIdentity',
          info: record,
          registrar: asked ? null : { index: registrar.index, maxFee: registrar.fee },
          pay: { to: facts.treasury, amount: cost },
        } as const)
      : null

  // Signing needs a channel proved, quoting the price of one does not
  const signable = operation !== null && proven > 0

  // Every coin the record costs, in one place. The sign fee goes to the
  // treasury, the judgement fee is the chain collecting what the registrar
  // declared, the reserve rides the record
  const bill: Fact[] = [
    {
      name: i18n._('Sign fee'),
      value: `${fresh.length} × ${formatAmount(IDENTITY_CHECK_FEE, { precision: 4 })} = ${formatAmount(cost, { precision: 4 })} ${symbol}`,
    },
    ...(registrar !== undefined && !asked
      ? [
          {
            name: i18n._('Judgement'),
            value: `${formatAmount(registrar.fee, { precision: 4 })} ${symbol}`,
          },
        ]
      : []),
    ...(facts
      ? [
          {
            name: i18n._('Reserve'),
            value: `${formatAmount(depositFor(record, facts.identityBasicDeposit, facts.identityByteDeposit), { precision: 2 })} ${symbol}`,
          },
        ]
      : []),
  ]

  const keyless = !signsAlone(account)

  const run = async (provider: Provider) => {
    setFailed((was) => ({ ...was, [provider]: undefined }))
    setError('')
    setBusy(provider)
    try {
      const outcome = await verify(network, provider, account.address, async (message) =>
        signMessage(signerFor(account, password), message),
      )
      const handle = outcome.proven[provider]
      if (!handle) throw new VerifyError(i18n._('The site proved nothing for this channel'))
      patch({
        checks: {
          ...checks,
          [provider]: { handle, expiresAt: outcome.expiresAt },
        },
      })
      setRemoved((was) => ({ ...was, [provider]: false }))
    } catch (problem) {
      const why = problem instanceof Error ? problem.message : i18n._('Nothing was proved')
      setFailed((was) => ({ ...was, [provider]: why }))
    } finally {
      setBusy(null)
    }
  }

  // One press takes back one layer, the sign in held here before the handle the
  // chain stands behind, so what goes is what the row says is riding
  const remove = (provider: Provider) => {
    if (checks[provider]) patch({ checks: { ...draft.checks, [provider]: undefined } })
    else setRemoved((was) => ({ ...was, [provider]: true }))
  }

  const send = async () => {
    // Enter reaches the form whether or not the button is drawn
    if (!operation || !signable) return

    // A sign in that expired while the dialog sat open would be paid for and
    // never judged, so the moment of signing rechecks what the price bought
    const standing = alive(draft.checks)
    if (fresh.some((provider) => standing[provider] === undefined)) {
      patch({ checks: standing })
      setError(i18n._('A sign in expired, verify that channel again'))
      return
    }

    setError('')
    setBusy('signing')
    try {
      await launch([submit(operation, password)], { sent })
      onClose()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : i18n._('The identity was refused'))
    } finally {
      setBusy(null)
    }
  }

  const form = () => {
    void send()
    return false
  }

  return (
    <CallPage
      title={i18n._('On chain identity')}
      doc="identityAuto"
      submitLabel={signable ? i18n._('Sign and send') : null}
      busy={busy === 'signing'}
      cancelLabel={i18n._('Close')}
      disabled={stuck || busy !== null}
      aside={tabs}
      from={signer.address}
      needsPassword={needsPassword}
      operation={operation ? wrap(operation) : null}
      password={password}
      onPassword={setPassword}
      error={error}
      onClose={onClose}
      onSubmit={form}
    >
      {offsite && (
        <p className="mb-3 text-[12.5px] text-destructive">
          {i18n._('Sign ins here only work with the {network} endpoint.', { network: SITE_NAMES[home] })}
          {elsewhere && (
            <>
              {' '}
              <Trans>To verify on {SITE_NAMES[elsewhere.id]}, go to{' '}
              <span className="whitespace-nowrap">{elsewhere.host}</span></Trans>
            </>
          )}
        </p>
      )}
      {asked && (
        <p className="mb-3 text-[12.5px] text-destructive">
          {i18n._("The last check hasn't been judged yet. Wait for its verdict before you change anything. Whatever you sign until then never gets checked.")}
        </p>
      )}
      {loses.length > 0 && (
        <p className="mb-3 text-[12.5px] text-destructive">
          {i18n._('This replaces what is on chain now, so {fields} {count, plural, =1 {goes} other {go}} with it.', { fields: list.format(loses.map((field) => LABELS[field])), count: loses.length })}
        </p>
      )}

      <IdentityLine
        field="display"
        value={profile.display}
        onChange={(next) => patch({ display: next })}
      />
      {proven > 0 && !hasName && <FieldError>{i18n._('The record needs a display name')}</FieldError>}
      <IdentityLine
        field="avatar"
        value={profile.avatar}
        onChange={(next) => patch({ avatar: next })}
      />
      {!hasPicture && (
        <FieldError>
          {i18n._('The avatar needs an https address ending in .png, .jpg, .jpeg, .gif or .webp')}
        </FieldError>
      )}
      <IdentityLine field="bio" value={profile.bio} onChange={(next) => patch({ bio: next })} />


      {/* One channel a row, and the two states beside the button answer
          different questions. What the chain stands behind outlives this
          dialog, while a sign in held here is good for an hour */}
      <ItemGroup className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] gap-x-3.5 gap-y-2.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto]">
        {PROVIDERS.map((provider) => {
          const name = PROVIDER_NAMES[provider]
          const held = keyless ? undefined : checks[provider]
          const stood = carried[provider]
          const riding = worn[provider] !== ''
          const trouble = failed[provider]
          const chain = !stood
            ? i18n._('Not verified')
            : removed[provider]
              ? i18n._('Removed when you sign')
              : i18n._('Verified as {stood}', { stood })
          const signin = keyless
            ? i18n._("Needs this account's key")
            : held
              ? held.handle
              : !offsite && draft.checks[provider]
                ? i18n._('Expired')
                : i18n._('None')
          return (
            <Item key={provider} className="col-span-full grid grid-cols-subgrid gap-y-2 p-0">
              {/* Rows share the group's columns, so labels and values line up across channels */}
              <Button
                type="button"
                variant={riding ? 'outline' : 'default'}
                className="max-sm:col-span-full"
                disabled={busy !== null || keyless || offsite}
                onClick={() => void run(provider)}
              >
                {busy === provider ? i18n._('Waiting for {name}…', { name }) : i18n._('Verify with {name}', { name })}
              </Button>
              <ItemContent className="col-span-2 grid grid-cols-subgrid items-baseline gap-x-2.5 text-[12.5px] leading-[1.5]">
                <span className={CAPTION}>{i18n._('On chain')}</span>
                <span className={cn('truncate', stood && riding ? 'text-good' : 'text-dim')}>{chain}</span>
                <span className={CAPTION}>{i18n._('Sign-in')}</span>
                <span className={trouble ? 'text-destructive' : 'truncate'}>{trouble ?? signin}</span>
                {held && (
                  <>
                    <span className={CAPTION}>{i18n._('Sign within')}</span>
                    <span className="flex items-center gap-1.5">
                      {i18n._('{minutes} min', { minutes: minutesLeft(held.expiresAt, now) })}
                      <Tip text={deadline()}>
                        <span className="inline-flex text-dim">
                          <Info className="size-3" />
                        </span>
                      </Tip>
                    </span>
                  </>
                )}
              </ItemContent>
              {riding && (
                <ItemActions>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={i18n._('Remove {name}', { name })}
                    disabled={busy !== null}
                    onClick={() => remove(provider)}
                  >
                    <Trash2 />
                  </Button>
                </ItemActions>
              )}
            </Item>
          )
        })}
      </ItemGroup>
      {closing.length > 0 && (
        <p className="mt-3 text-[12.5px] text-destructive">
          {i18n._("Your {providers} {count, plural, =1 {sign in runs} other {sign ins run}} out within {minutes} min. If the identity lands after that, it's rejected in a way an edit won't undo. Verify again before you sign.", { providers: list.format(closing.map((provider) => PROVIDER_NAMES[provider])), count: closing.length, minutes: SPARE_MINUTES })}
        </p>
      )}

      {registrar === undefined ? (
        <p className={cn('mt-3', NOTE)}>
          {i18n._('Nobody on this chain checks sign ins automatically yet.')}
        </p>
      ) : emptied ? (
        <p className="mt-3.5 text-[12.5px] text-muted-foreground">
          {i18n._('Every channel is off this record, so there is nothing left to sign. Clear on chain identity in the account menu takes the whole identity down.')}
        </p>
      ) : (
        <div className="mt-3.5">
          <Facts rows={bill} />
        </div>
      )}

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />
    </CallPage>
  )
}
