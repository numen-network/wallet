import { useLingui } from '@lingui/react'
import { i18n } from '@/i18n'
import { memo, type ReactNode } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { AccountBalance } from '@/chain/types'
import { lockedOf, totalOf, ZERO_BALANCE } from '@/chain/types'
import { backing, labelOf, pendingWith, seatOf, type Standing } from '@/chain/identity'
import { IdentityVerdict } from './IdentityVerdict'
import { useClaimable, useFacts, useRegistrars, useStanding, useStranded, useSymbol } from '@/chain/queries'
import { shorten } from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { useChain } from '@/chain/provider'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { CopyButton } from '@/ui/CopyButton'
import { DECIMALS, explorerAccount } from '@/chain/config'
import {
  Award,
  Ban,
  ChevronRight,
  GitBranch,
  Coins,
  Handshake,
  HardDrive,
  ExternalLink,
  Eye,
  IdCard,
  KeyRound,
  Users,
  Pencil,
  PiggyBank,
  Plus,
  Waypoints,
  Puzzle,
  Download,
  ServerCog,
  Stamp,
  Signature,
  Trash2,
  LockOpen,
} from 'lucide-react'
import { ClaimNotice } from '@/ui/ClaimNotice'
import { Identicon } from '@/ui/Identicon'
import { Menu, type MenuSection } from '@/ui/Menu'
import { Tip } from '@/ui/Tip'
import { toast, toastProblem } from '@/ui/Toast'
import { WalletIcon } from '@/evm/WalletControls'
import { addNetwork, refusalMessage, useEvmWallets, wasRejected } from '@/evm/wallet'
import { useClaim } from './Authorize'
import { useSessionStore } from './session'
import {
  CANNOT_SEND,
  canEvmDispatch,
  canEvmSignMessage,
  canSend,
  signsAlone,
  type Account,
} from './types'
import { useShownEvmAddress } from './useAccounts'

/**
 * Which dialog a card asks the page to open. A card knows its own account, so
 * the name is all the page needs.
 */
export type CardAction =
  | 'send'
  | 'receive'
  | 'receiveEvm'
  | 'renameAccount'
  | 'forget'
  | 'backup'
  | 'changePassword'
  | 'identity'
  | 'judgement'
  | 'judge'
  | 'setFee'
  | 'clearIdentity'
  | 'quitSub'
  | 'derive'
  | 'delegate'
  | 'undelegate'
  | 'addProxy'
  | 'removeProxy'
  | 'unlock'
  | 'pending'
  | 'subs'
  | 'vesting'
  | 'sign'
  | 'evmSend'
  | 'validator'
  | 'tokenBalances'
  | 'claimFallback'

interface CardProps {
  account: Account
  balance: AccountBalance | undefined
  /** How a card asks for a dialog. Nothing in this file opens one itself. */
  open: (action: CardAction, account: Account) => void
}

/** What kind of account this is, when it is not simply one the wallet can sign for. */
const WATCHING = { icon: <Eye className="size-3" />, get label() { return i18n._('watch') } }

const BADGES: Partial<Record<Account['source'], { icon: ReactNode; label: string }>> = {
  keystore: { icon: <HardDrive className="size-3" />, get label() { return i18n._('local') } },
  extension: { icon: <Puzzle className="size-3" />, get label() { return i18n._('extension') } },
  multisig: { icon: <Users className="size-3" />, get label() { return i18n._('multisig') } },
  proxied: { icon: <Waypoints className="size-3" />, get label() { return i18n._('proxied') } },
  watch: WATCHING,
}

/**
 * Text somebody may want to pick out by hand. The card is one big drag handle,
 * and a drag and a selection are the same gesture, so whatever a person reads
 * has to opt out of the drag to become selectable at all.
 */
const PICKABLE = 'cursor-text select-text'

/**
 * What the chain says this account is, which is not what the wallet calls it.
 * The verdict is the whole point, so it leads, and whether the account clears
 * the standard governance and validator entry gate on hangs off the same mark.
 */
function IdentityMark({ standing }: { standing: Standing }) {
  // A flex gap counts elements rather than their width, so an account no
  // registrar has ever seen would leave an empty span here and push the address
  // out of line with the name above it
  if (!backing(standing)) return null

  const name = labelOf(standing)

  return (
    <span data-nodrag className={cn('flex min-w-0 shrink items-center gap-1', PICKABLE)}>
      <IdentityVerdict standing={standing} />
      {/* Four cards to a row leaves a long name truncated, so it is reachable */}
      {name && (
        <Tip text={name}>
          <span className="truncate text-[12.5px] font-semibold">{name}</span>
        </Tip>
      )}
    </span>
  )
}

/**
 * What Frontier left at the account it hashed this H160 to, and the claim that
 * brings it over. Nobody signs a claim, so the button sends it there and then.
 */
function FrontierClaim({ account, h160 }: { account: Account; h160: string }) {
  const symbol = useSymbol()
  const { data: left = 0n, dataUpdatedAt } = useClaimable(h160)
  const claim = useClaim()
  // A claim this tab sent after the reading above is still on its way
  const claiming = useSessionStore((state) =>
    state.submissions.some(
      (sent) =>
        sent.operation.kind === 'claim' &&
        sent.address === account.address &&
        !sent.error &&
        sent.at > dataUpdatedAt,
    ),
  )
  if (left === 0n) return null

  const amount = formatAmount(left, { precision: 2, compact: true })
  const send = () =>
    claim(account, h160).catch((problem: unknown) =>
      toastProblem(problem instanceof Error ? problem.message : String(problem)),
    )

  return (
    <ClaimNotice
      text={i18n._('You have Frontier {symbol} to claim', { symbol })}
      tip={i18n._('{amount} {symbol} from before the EVM upgrade', { amount, symbol })}
      disabled={claiming}
      onClaim={send}
    />
  )
}

/**
 * What reached this account's H160 before the chain mapped it. Claiming is a
 * call the account signs, so the button opens a dialog rather than sending.
 */
function StrandedClaim({
  account,
  mapped,
  onClaim,
}: {
  account: Account
  mapped: boolean
  onClaim: () => void
}) {
  const symbol = useSymbol()
  const { data: stranded = 0n } = useStranded(account.address)
  if (stranded === 0n) return null

  const reason = !canSend(account)
    ? CANNOT_SEND[account.source]
    : i18n._('Needs {symbol} at the Numen address for the fee', { symbol })

  return (
    <ClaimNotice
      text={i18n._('You have {symbol} to claim', { symbol })}
      disabled={!mapped || !canSend(account)}
      reason={reason}
      onClaim={onClaim}
    />
  )
}

/** Only the EVM row is labelled, the Numen address is the one the card is about. */
function AddressRow({
  kind,
  label,
  full,
  short,
  explorer,
  children,
}: {
  kind: string
  label?: string
  full: string
  short: string
  explorer?: string
  children?: ReactNode
}) {
  return (
    <div className="mt-px flex items-center gap-1.5 text-muted-foreground">
      {children}
      {label && (
        <Badge variant="muted">{label}</Badge>
      )}
      <span data-nodrag className={cn('shrink-0 font-mono text-[12.5px]', PICKABLE)}>
        {short}
      </span>
      <CopyButton text={full} label={i18n._('Copy {kind} address', { kind })} />
      {explorer && (
        // A new tab, since the wallet has nothing to index history with and no
        // business holding a worse copy of what the explorer already shows
        <Tip text={i18n._('View on the explorer')}>
          <Button asChild variant="plain" size="icon-xs" data-nodrag>
            <a href={explorer} target="_blank" rel="noopener" aria-label={i18n._('View on the explorer')}>
              <ExternalLink />
            </a>
          </Button>
        </Tip>
      )}
    </div>
  )
}

function CardBody({
  account,
  balance,
  open,
}: CardProps) {
  useLingui()
  const { network, evm } = useChain()
  const evmWallets = useEvmWallets()
  const { data: facts } = useFacts()
  const symbol = useSymbol()
  const { data: standing } = useStanding(account.address)
  const { data: registrars } = useRegistrars()
  // An account whose balance has not landed yet reads as an empty one, since
  // that is what an empty account looks like and a dash only reads as broken
  const holdings = balance ?? ZERO_BALANCE
  const local = account.source === 'keystore'
  const evmWallet = account.evmWallet
    ? evmWallets.find((wallet) => wallet.info.rdns === account.evmWallet)
    : undefined
  const badge =
    account.source === 'evm'
      ? {
          icon: evmWallet ? (
            <WalletIcon wallet={evmWallet} className="size-3 rounded-[2px]" />
          ) : (
            <Puzzle className="size-3" />
          ),
          label: i18n._('extension'),
        }
      : BADGES[account.source]
  // A multisig or a proxied account nobody here can sign for is watched and
  // nothing else. The menu says as much by leaving items out, which reads as
  // missing rather than as locked, so the card says it in a word
  const watched = account.source !== 'watch' && account.source !== 'evm' && !canSend(account)
  // The menu writes to this account's own record, so a parent's is no answer here
  const identity = standing?.own ?? null
  const asked = pendingWith(identity) !== null
  // Only an account connected from a browser EVM wallet signs via that wallet
  const viaEvm = account.source === 'evm'
  const evmDispatches = canEvmDispatch(account, facts?.dispatchPrecompile, evmWallets)
  const shut = !viaEvm && !canSend(account)
  const { address: shownEvm, mapped } = useShownEvmAddress(account)
  // Which registrar this account is, if the chain lists it as one
  const seat = seatOf(registrars ?? [], account.address)

  const ask = (action: CardAction) => () => open(action, account)

  const addChain = () => {
    if (!evmWallet || !facts) return
    addNetwork(evmWallet, network, facts).then(
      () => toast(i18n._('{name} added to {name2}', { name: network.name, name2: evmWallet.info.name })),
      (error: unknown) => {
        if (!wasRejected(error)) toastProblem(refusalMessage(error, evmWallet, network))
      },
    )
  }

  // Everything the chain records about who holds this account, its own and
  // anybody else's. An account with none of it gets no heading for it
  const identityItems = [
    ...(canSend(account)
      ? [
          {
            label: identity ? i18n._('Edit the on chain identity') : i18n._('Set an on chain identity'),
            icon: <IdCard />,
            onSelect: ask('identity'),
          },
        ]
      : []),
    ...(canSend(account) && identity
      ? [
          {
            label: asked ? i18n._('Withdraw the request') : i18n._('Ask a registrar'),
            icon: <Stamp />,
            onSelect: ask('judgement'),
          },
          { label: i18n._('Sub accounts'), icon: <Award />, onSelect: ask('subs') },
          { label: i18n._('Clear on chain identity'), icon: <Trash2 />, onSelect: ask('clearIdentity') },
        ]
      : []),
    // A parent has no say in being dropped, and a multisig gets named a sub as
    // easily as anything else, so this one takes whoever can sign for it
    ...(canSend(account) && standing?.sub
      ? [{ label: i18n._('Reject the parent identity'), icon: <Ban />, onSelect: ask('quitSub') }]
      : []),
  ]

  // The other side of the counter, judging and pricing the work. Only an
  // account the chain has on its registrar list gets the heading
  const registrarItems = seat
    ? [
        { label: i18n._('Judge an identity'), icon: <Stamp />, onSelect: ask('judge') },
        { label: i18n._('Set the judgement fee'), icon: <Coins />, onSelect: ask('setFee') },
      ]
    : []

  const delegateItems = [
    ...(canSend(account) || evmDispatches
      ? [
          { label: i18n._('Delegate votes'), icon: <Handshake />, onSelect: ask('delegate') },
          { label: i18n._('Take a delegation back'), icon: <Handshake />, onSelect: ask('undelegate') },
        ]
      : []),
    ...(canSend(account)
      ? [
          { label: i18n._('Add proxy'), icon: <Waypoints />, onSelect: ask('addProxy') },
          { label: i18n._('Remove proxy'), icon: <Waypoints />, onSelect: ask('removeProxy') },
        ]
      : []),
  ]

  const menu: MenuSection[] = [
    {
      label: i18n._('Account'),
      // The set-once key admin sits above what gets done over and over
      items: [
        { label: i18n._('Rename this account'), icon: <Pencil />, onSelect: ask('renameAccount') },
        ...(viaEvm && evmWallet && facts
          ? [
              {
                label: i18n._('Add {name} to {name2}', { name: network.name, name2: evmWallet.info.name }),
                icon: <Plus />,
                onSelect: addChain,
              },
            ]
          : []),
        ...(local
          ? [
              {
                label: i18n._('Change password'),
                icon: <KeyRound />,
                onSelect: ask('changePassword'),
              },
              { label: i18n._('Create a backup file'), icon: <Download />, onSelect: ask('backup') },
              { label: i18n._('Derive an account'), icon: <GitBranch />, onSelect: ask('derive') },
            ]
          : []),
        ...(account.multisig
          ? [
              {
                label: i18n._('Multisig approvals'),
                icon: <Users />,
                onSelect: ask('pending'),
              },
            ]
          : []),
        // A message signature comes from one key, so an account signing through
        // its signatories or its proxy has nothing to offer here
        ...(signsAlone(account) || canEvmSignMessage(account, evmWallets)
          ? [{ label: i18n._('Sign a message'), icon: <Signature />, onSelect: ask('sign') }]
          : []),
        ...(canSend(account) || evmDispatches
          ? [
              { label: i18n._('Vesting'), icon: <PiggyBank />, onSelect: ask('vesting') },
              { label: i18n._('Release vote locks'), icon: <LockOpen />, onSelect: ask('unlock') },
            ]
          : []),
      ],
    },
    ...(identityItems.length > 0 ? [{ label: i18n._('Identity'), items: identityItems }] : []),
    ...(registrarItems.length > 0 ? [{ label: i18n._('Registrar'), items: registrarItems }] : []),
    ...(canSend(account)
      ? [
          {
            label: i18n._('Validator'),
            items: [
              { label: i18n._('Seat and session keys'), icon: <ServerCog />, onSelect: ask('validator') },
            ],
          },
        ]
      : []),
    ...(delegateItems.length > 0 ? [{ label: i18n._('Delegate'), items: delegateItems }] : []),
    {
      items: [
        { label: i18n._('Forget this account'), icon: <Trash2 />, danger: true, onSelect: ask('forget') },
      ],
    },
  ]

  return (
    <>
      <CardHeader className="flex-nowrap items-start gap-2.5">
        <Identicon address={account.address} />

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-[7px]">
            <CardTitle data-nodrag className={cn('truncate text-[15px]', PICKABLE)}>
              {account.name}
            </CardTitle>
            {badge && (
              <Badge variant="muted">
                {badge.icon}
                {badge.label}
              </Badge>
            )}
            {watched && (
              <Tip text={CANNOT_SEND[account.source]}>
                <Badge variant="muted">
                  {WATCHING.icon}
                  {WATCHING.label}
                </Badge>
              </Tip>
            )}
          </div>

          <AddressRow
            kind="Numen"
            full={account.address}
            short={shorten(account.address)}
            explorer={explorerAccount(network, account.address)}
          >
            {standing && <IdentityMark standing={standing} />}
          </AddressRow>
          {account.evmAddress ? (
            <AddressRow
              kind="EVM"
              label="EVM"
              full={account.evmAddress}
              short={shorten(account.evmAddress)}
            />
          ) : (
            shownEvm && (
              <div className="mt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-nodrag
                  className="gap-1 bg-muted font-semibold text-muted-foreground hover:text-foreground"
                  onClick={ask('receiveEvm')}
                >
                  {i18n._('View Numen-only 0x address')}
                  <ChevronRight className="size-3" />
                </Button>
              </div>
            )
          )}
        </div>

        <CardAction>
          <Menu label={i18n._('Account menu')} sections={menu} />
        </CardAction>
      </CardHeader>

      <CardContent className="mt-auto pt-1">
        {account.evmAddress ? (
          <FrontierClaim account={account} h160={account.evmAddress} />
        ) : (
          evm === 'revive' && (
            <StrandedClaim
              account={account}
              mapped={mapped}
              onClaim={ask('claimFallback')}
            />
          )
        )}
        {/* What the account holds, to the planck. The split under it is rounded
            for reading, and says so */}
        <div
          data-nodrag
          className={cn('font-mono text-xl font-semibold tracking-tight wrap-anywhere max-[560px]:text-base', PICKABLE)}
        >
          {formatAmount(totalOf(holdings), { precision: DECIMALS, pad: false })}
          <span className="ml-1 text-[11.5px] font-bold tracking-wide">{symbol}</span>
        </div>
        <div data-nodrag className={cn('mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground', PICKABLE)}>
          <span>{i18n._('transferable {amount}', { amount: formatAmount(holdings.transferable, { precision: 2, compact: true }) })}</span>
          <span>{i18n._('locked {amount}', { amount: formatAmount(lockedOf(holdings), { precision: 2, compact: true }) })}</span>
        </div>
      </CardContent>

      <CardFooter className="grid auto-cols-fr grid-flow-col">
        <Tip text={shut ? CANNOT_SEND[account.source] : undefined}>
          <span className="flex has-[:disabled]:cursor-not-allowed">
            <Button
              type="button"
              data-nodrag
              className="flex-1"
              disabled={shut}
              onClick={ask(viaEvm ? 'evmSend' : 'send')}
            >
              {i18n._('Send')}
            </Button>
          </span>
        </Tip>
        <Button type="button" variant="outline" data-nodrag onClick={ask('receive')}>
          {i18n._('Receive')}
        </Button>
        {shownEvm && (
          <Button type="button" variant="outline" data-nodrag onClick={ask('tokenBalances')}>
            {i18n._('Tokens')}
          </Button>
        )}
      </CardFooter>
    </>
  )
}

/**
 * Dragging re-renders every sortable on every pointer move, since that is how
 * dnd-kit hands out the transforms. None of what a card draws depends on the
 * drag, so the body sits behind a memo and only the article moves.
 */
export const AccountCardBody = memo(CardBody)

const CARD = 'transition-colors select-none touch-pan-y'

export function AccountCard(props: CardProps) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.account.address,
    data: { type: 'card' },
  })

  return (
    <Card
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...listeners}
      className={cn(
        CARD,
        'cursor-grab hover:border-input hover:shadow-hover',
        isDragging && 'opacity-35 outline-[1.5px] outline-dashed outline-primary -outline-offset-2',
      )}
    >
      <AccountCardBody {...props} />
    </Card>
  )
}

/** What follows the pointer during a drag. */
export function AccountCardGhost(props: CardProps) {
  return (
    <Card className={cn(CARD, 'h-full cursor-grabbing shadow-lift')}>
      <AccountCardBody {...props} />
    </Card>
  )
}
