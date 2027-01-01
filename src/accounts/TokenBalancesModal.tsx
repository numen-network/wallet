import { i18n } from '@/i18n'
import { Fragment, useState, type ReactNode } from 'react'
import { explorerToken } from '@/chain/config'
import { useChain } from '@/chain/provider'
import { shorten } from '@/lib/address'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import { ExternalLink, QrCode, Send, Settings2 } from 'lucide-react'
import type { Holding, Token } from '@/chain/types'
import { CopyButton } from '@/ui/CopyButton'
import { ModalFrame, ModalPage } from '@/ui/Modal'
import { useField } from '@/ui/reopen'
import { Tip } from '@/ui/Tip'
import { AddressField } from './AddressField'
import { ManageTokensPage } from './ManageTokensPage'
import { ReceiveModal } from './ReceiveModal'
import { TokenMark } from './TokenMark'
import { tokenAmount, useHoldings, useImported } from './tokens'
import { CANNOT_SEND, canSend, type Account } from './types'

/** The dialog a row opened, which sits on top of the list until it closes. */
type Opened = { kind: 'send'; holding: Holding } | { kind: 'receive'; token: Token } | null

/** What an H160 holds of the tokens the wallet shows. The card it belongs to leaves them out. */
export function TokenBalancesModal({
  account,
  source,
  send,
  onClose,
}: {
  account: Account
  /** The account's H160, the only kind of address a token sits with. */
  source: string
  /** Renders the Send dialog for a holding. It takes accounts this list doesn't have. */
  send: (holding: Holding, onBack: () => void) => ReactNode
  onClose: () => void
}) {
  const { network } = useChain()
  const holdings = useHoldings(source)
  const imported = useImported()
  const [managing, setManaging] = useState(false)
  const [opened, setOpened] = useField<Opened>('opened', null)
  const back = () => setOpened(null)
  const movable = account.source === 'evm' || canSend(account)

  return (
    <>
      <ModalFrame onClose={onClose}>
        {managing ? (
          <ManageTokensPage onBack={() => setManaging(false)} onClose={onClose} />
        ) : (
          <ModalPage
            title={i18n._('Token balances')}
            doc="tokens"
            submitLabel={i18n._('Done')}
            cancelLabel={null}
            onClose={onClose}
            aside={
              <Button type="button" variant="outline" size="sm" onClick={() => setManaging(true)}>
                <Settings2 />
                {i18n._('Manage tokens')}
              </Button>
            }
          >
            <AddressField
              label={i18n._('Account')}
              value={account.evmAddress ?? account.address}
              onChange={() => {}}
              accounts={[{ address: account.evmAddress ?? account.address, name: account.name }]}
              evm={account.evmAddress !== null}
              readOnly
            />

            {!holdings?.length ? (
              <Empty className="mt-2.5 p-6">
                {holdings
                  ? i18n._('{name} holds none of the tokens the wallet shows.', { name: account.name })
                  : i18n._('Reading the chain…')}
              </Empty>
            ) : (
              <ItemGroup variant="outline" className="mt-2.5 overflow-x-auto bg-muted">
                {holdings.map((holding, index) => {
                  const { token } = holding
                  const added = imported.includes(token.address)
                  return (
                    <Fragment key={token.address}>
                      {index > 0 && <ItemSeparator />}
                      <Item className="flex-wrap">
                        <ItemMedia>
                          <TokenMark token={token} />
                        </ItemMedia>
                        <ItemContent className="min-w-44">
                          <ItemTitle>
                            {token.symbol}
                            <span className="ml-1.5 font-normal text-muted-foreground">
                              {token.name}
                            </span>
                          </ItemTitle>
                          <ItemDescription className="flex items-center gap-1.5 font-mono">
                            {shorten(token.address)}
                            <CopyButton text={token.address} label={i18n._('Copy contract address')} />
                            <Tip text={i18n._('View on the explorer')}>
                              <Button asChild variant="plain" size="icon-xs">
                                <a
                                  href={explorerToken(network, token.address)}
                                  target="_blank"
                                  rel="noopener"
                                  aria-label={i18n._('View on the explorer')}
                                >
                                  <ExternalLink />
                                </a>
                              </Button>
                            </Tip>
                            {added && <Badge variant="muted">{i18n._('Imported')}</Badge>}
                          </ItemDescription>
                        </ItemContent>
                        <ItemActions className="ml-auto whitespace-nowrap">
                          <span className="mr-1 font-mono text-[13.5px] font-semibold">
                            {tokenAmount(holding)}
                          </span>
                          <Tip
                            text={
                              movable
                                ? i18n._('Send {symbol}', { symbol: token.symbol })
                                : (CANNOT_SEND[account.source] ?? i18n._('Watch only account'))
                            }
                          >
                            <span className="inline-flex has-[:disabled]:cursor-not-allowed">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={i18n._('Send {symbol}', { symbol: token.symbol })}
                                disabled={!movable}
                                onClick={() => setOpened({ kind: 'send', holding })}
                              >
                                <Send />
                              </Button>
                            </span>
                          </Tip>
                          <Tip text={i18n._('Receive {symbol}', { symbol: token.symbol })}>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={i18n._('Receive {symbol}', { symbol: token.symbol })}
                              onClick={() => setOpened({ kind: 'receive', token })}
                            >
                              <QrCode />
                            </Button>
                          </Tip>
                        </ItemActions>
                      </Item>
                    </Fragment>
                  )
                })}
              </ItemGroup>
            )}
          </ModalPage>
        )}
      </ModalFrame>
      {opened?.kind === 'send' && send(opened.holding, back)}
      {opened?.kind === 'receive' && (
        <ReceiveModal account={account} token={opened.token} onClose={back} />
      )}
    </>
  )
}
