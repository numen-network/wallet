import { i18n } from '@/i18n'
import { useState, type ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CAPTION } from '@/components/ui/field'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import { ChevronRight, Copy, EyeOff, Globe, Layers, OctagonAlert } from 'lucide-react'
import { Identicon } from '@/ui/Identicon'
import { LEDE, ModalFrame, ModalPage } from '@/ui/Modal'
import { Qr, QR_SIZE } from '@/ui/Qr'
import { copyText } from '@/ui/clipboard'
import type { Token } from '@/chain/types'
import type { Account } from './types'
import { useShownEvmAddress } from './useAccounts'

type Step = 'numen' | 'check' | 'evm' | 'blocked'

function AddressBlock({
  kind,
  heading,
  badge,
  notice,
  address,
  warning,
}: {
  kind: string
  heading?: string | undefined
  badge?: string | undefined
  notice?: string | undefined
  address: string
  warning?: string | undefined
}) {
  // Covering a code is for whoever is looking over your shoulder right now, so
  // it lasts as long as the dialog does and every account opens showing it
  const [hidden, setHidden] = useState(false)

  return (
    <div className="flex min-w-[150px] flex-1 flex-col items-center gap-[7px]">
      <div className="flex items-center gap-1.5">
        <span className={CAPTION}>{heading ?? i18n._('{kind} address', { kind })}</span>
        {badge && <Badge variant="destructive">{badge}</Badge>}
      </div>
      {notice && (
        <p className="max-w-[360px] text-[12.5px] font-medium text-destructive">{notice}</p>
      )}
      <div className="rounded-lg border border-border bg-white p-2.5">
        {hidden ? (
          <div
            style={{ width: QR_SIZE, height: QR_SIZE }}
            className="grid place-items-center text-dim"
          >
            <EyeOff className="size-9" />
          </div>
        ) : (
          <Qr text={address} />
        )}
      </div>
      <div className="max-w-[300px] font-mono text-[11px] leading-relaxed break-all text-muted-foreground">
        {address}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => copyText(address)}>
        <Copy />
        {i18n._('Copy')}
      </Button>
      {/* The heading says which address this is, the label has to say it again */}
      <Button
        type="button"
        variant="link"
        size="sm"
        aria-label={hidden ? i18n._('Show the {kind} QR code', { kind }) : i18n._('Hide the {kind} QR code', { kind })}
        onClick={() => setHidden(!hidden)}
      >
        {hidden ? i18n._('Show QR code') : i18n._('Hide QR code')}
      </Button>
      {warning && <p className="text-[12.5px] text-destructive">{warning}</p>}
    </div>
  )
}

function ChoiceRow({
  icon,
  title,
  description,
  onClick,
}: {
  icon?: ReactNode
  title: string
  description: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg border border-input bg-muted px-3.5 py-2.5 text-left transition-colors outline-none hover:border-primary hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {icon && (
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-input bg-card text-foreground">
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-[12px] text-muted-foreground">{description}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-dim" />
    </button>
  )
}

export function ReceiveModal({
  account,
  token,
  initialStep = 'numen',
  onClose,
}: {
  account: Account
  /** A token, which on an EVM card hides the Numen mirror address. */
  token?: Token | undefined
  /** Starts on the network check when opened from a Numen card's 0x trigger. */
  initialStep?: 'numen' | 'check'
  onClose: () => void
}) {
  const evm = useShownEvmAddress(account)
  const [step, setStep] = useState<Step>(account.evmAddress ? 'numen' : initialStep)

  // Real EVM accounts hold a standard secp256k1 key valid across EVM chains
  if (account.evmAddress) {
    return (
      <ModalFrame onClose={onClose}>
        <ModalPage
          title={token ? i18n._('Receive {symbol}', { symbol: token.symbol }) : i18n._('Receive')}
          doc={token ? 'receiveToken' : 'receiveEvm'}
          submitLabel={i18n._('Done')}
          cancelLabel={null}
          onClose={onClose}
        >
          <div className="flex flex-col items-center gap-2.5 text-center">
            <Identicon address={account.address} size={54} />
            <div className="text-base font-bold">{account.name}</div>

            <div className="flex flex-wrap justify-center gap-3.5 self-stretch">
              {!token && <AddressBlock kind="Numen" address={account.address} />}
              <AddressBlock kind="EVM" address={account.evmAddress} />
            </div>
          </div>
        </ModalPage>
      </ModalFrame>
    )
  }

  return (
    <ModalFrame onClose={onClose}>
      {step === 'numen' && (
        <ModalPage
          title={token ? i18n._('Receive {symbol}', { symbol: token.symbol }) : i18n._('Receive')}
          doc={token ? 'receiveToken' : 'receiveNumen'}
          submitLabel={i18n._('Done')}
          cancelLabel={null}
          onClose={onClose}
        >
          <div className="flex flex-col items-center gap-2.5 text-center">
            <Identicon address={account.address} size={54} />
            <div className="text-base font-bold">{account.name}</div>

            <AddressBlock kind="Numen" address={account.address} />

            {evm.address && (
              <div className="mt-2 w-full border-t border-border pt-3 text-left">
                <ChoiceRow
                  title={i18n._('Receive from MetaMask or an EVM app')}
                  description={i18n._('For senders that only accept 0x addresses')}
                  onClick={() => setStep('check')}
                />
              </div>
            )}
          </div>
        </ModalPage>
      )}

      {step === 'check' && (
        <ModalPage
          title={i18n._("Check sender's network")}
          doc={token ? 'receiveToken' : 'receiveEvm'}
          submitLabel={null}
          cancelLabel={initialStep === 'numen' ? i18n._('Back') : i18n._('Cancel')}
          onCancel={initialStep === 'numen' ? () => setStep('numen') : undefined}
          onClose={onClose}
        >
          <p className={LEDE}>{i18n._('Choose where the transfer comes from.')}</p>
          <div className="mt-3 flex flex-col gap-2.5">
            <ChoiceRow
              icon={<Layers className="size-4" />}
              title={i18n._('Numen network')}
              description={i18n._('MetaMask on Numen, Numen ERC-20 tokens, or bridge back from Base')}
              onClick={() => setStep('evm')}
            />
            <ChoiceRow
              icon={<Globe className="size-4" />}
              title={i18n._('Ethereum, Base, other chains, or an exchange')}
              description={i18n._('ETH, USDC, exchange withdrawals, or any network outside Numen')}
              onClick={() => setStep('blocked')}
            />
          </div>
        </ModalPage>
      )}

      {step === 'evm' && (
        <ModalPage
          title={i18n._('Numen-only 0x address')}
          doc={token ? 'receiveToken' : 'receiveEvm'}
          submitLabel={i18n._('Done')}
          cancelLabel={i18n._('Back')}
          onCancel={() => setStep('check')}
          onClose={onClose}
        >
          <div className="flex flex-col items-center gap-2.5 text-center">
            <Identicon address={account.address} size={54} />
            <div className="text-base font-bold">{account.name}</div>

            {evm.address && (
              <AddressBlock
                kind="Numen-only 0x"
                heading="0x address"
                badge={i18n._('Numen only')}
                notice={i18n._('Valid on Numen network only. Funds sent on Ethereum, Base, or from exchanges are lost.')}
                address={evm.address}
                warning={evm.mapped ? undefined : i18n._('Not activated')}
              />
            )}
          </div>
        </ModalPage>
      )}

      {step === 'blocked' && (
        <ModalPage
          title={i18n._('Cannot receive from other networks')}
          doc={token ? 'receiveToken' : 'receiveEvm'}
          submitLabel={i18n._('Done')}
          cancelLabel={i18n._('Back')}
          onCancel={() => setStep('check')}
          onClose={onClose}
        >
          <Card variant="muted" className="border-destructive/45 bg-destructive/5">
            <div className="flex items-start gap-2.5">
              <OctagonAlert className="mt-0.5 size-[18px] shrink-0 text-destructive" />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-bold text-destructive">
                  {i18n._('Do not use this account outside Numen')}
                </div>
                <p className="mt-1 text-[13px] text-foreground">
                  {i18n._('{name} is a native Numen account and has no key on Ethereum, Base, or other EVM chains.', { name: account.name })}
                </p>
              </div>
            </div>
          </Card>

          <ItemGroup variant="outline" className="mt-3 bg-muted">
            <Item className="py-2.5">
              <ItemContent>
                <ItemTitle className="whitespace-normal">{i18n._('Permanent loss on other chains')}</ItemTitle>
                <ItemDescription className="mt-0.5 whitespace-normal">
                  {i18n._('Transfers sent to its derived 0x on Base, Ethereum, or from an exchange cannot be recovered.')}
                </ItemDescription>
              </ItemContent>
            </Item>
            <ItemSeparator />
            <Item className="py-2.5">
              <ItemContent>
                <ItemTitle className="whitespace-normal">{i18n._('Use a standard EVM wallet instead')}</ItemTitle>
                <ItemDescription className="mt-0.5 whitespace-normal">
                  {i18n._('Connect MetaMask or Rabby and receive with its 0x address.')}
                </ItemDescription>
              </ItemContent>
            </Item>
          </ItemGroup>
        </ModalPage>
      )}
    </ModalFrame>
  )
}
