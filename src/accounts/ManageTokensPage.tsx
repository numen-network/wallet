import { i18n } from '@/i18n'
import { Fragment, useState } from 'react'
import { ExternalLink, Trash2 } from 'lucide-react'
import { explorerToken } from '@/chain/config'
import { useChain } from '@/chain/provider'
import { useImportedTokens, useListedTokens, useToken } from '@/chain/queries'
import { isEvmAddress, shorten } from '@/lib/address'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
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
import { CopyButton } from '@/ui/CopyButton'
import { Field } from '@/ui/Field'
import { LEDE, ModalPage } from '@/ui/Modal'
import { Tip } from '@/ui/Tip'
import { TokenMark } from './TokenMark'
import { useImported, useImportedStore } from './tokens'

/**
 * Custom ERC-20 tokens added by contract address. Additions and removals apply
 * across every account on the current network.
 */
export function ManageTokensPage({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const { network } = useChain()
  const add = useImportedStore((state) => state.add)
  const remove = useImportedStore((state) => state.remove)
  const { data: listed } = useListedTokens()
  const imported = useImported()
  const { entries } = useImportedTokens(imported)
  const [input, setInput] = useState('')

  const builtIn = new Set(listed?.map((token) => token.address))
  const typed = input.trim().toLowerCase()
  const address = isEvmAddress(typed) ? typed : null
  const isListed = address !== null && builtIn.has(address)
  const isImported = address !== null && imported.includes(address)
  const lookup = address && !isListed && !isImported ? address : null
  const { data: token, isError, isFetching } = useToken(lookup)

  const problem =
    typed && !address
      ? i18n._('Enter a 0x contract address')
      : isListed
        ? i18n._('Already listed. It appears once an account holds a balance.')
        : isImported
          ? i18n._('Already added')
          : isError
            ? i18n._('No ERC-20 token at this address')
            : ''

  const addToken = () => {
    if (!token) return
    add(network.id, token.address)
    setInput('')
  }

  const hasIcons = entries.some((entry) => entry.token?.icon)

  return (
    <ModalPage
      title={i18n._('Manage tokens')}
      doc="manageTokens"
      submitLabel={i18n._('Done')}
      cancelLabel={null}
      onClose={onClose}
      onSubmit={() => {
        onBack()
        return false
      }}
    >
      <p className={LEDE}>
        {i18n._('Add any ERC-20 token by contract address. Tokens you add show on all your accounts.')}
      </p>

      <Field
        label={i18n._('Contract address')}
        aside={isFetching ? i18n._('Reading the chain…') : undefined}
        invalid={Boolean(problem)}
        className="mt-2.5"
      >
        <Input
          value={input}
          spellCheck={false}
          autoComplete="off"
          placeholder="0x…"
          className="font-mono"
          onChange={(event) => setInput(event.target.value)}
        />
      </Field>
      <FieldError>{problem}</FieldError>

      {token && (
        <ItemGroup variant="outline" className="mt-2.5 overflow-x-auto bg-muted">
          <Item className="flex-wrap py-2">
            {token.icon && (
              <ItemMedia>
                <TokenMark token={token} />
              </ItemMedia>
            )}
            <ItemContent className="min-w-44">
              <ItemTitle>
                {token.symbol}
                <span className="ml-1.5 font-normal text-muted-foreground">{token.name}</span>
              </ItemTitle>
              <ItemDescription className="flex items-center gap-1.5 font-mono">
                {shorten(token.address)}, {i18n._('{count} decimals', { count: token.decimals })}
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
              </ItemDescription>
            </ItemContent>
            <ItemActions className="ml-auto">
              <Button type="button" size="sm" onClick={addToken}>
                {i18n._('Add')}
              </Button>
            </ItemActions>
          </Item>
        </ItemGroup>
      )}

      <p className="mt-2.5 text-[12.5px] text-destructive">
        {i18n._('Anyone can deploy a token under any name. Only add contracts you trust.')}
      </p>

      <FieldSet className="mt-4">
        <FieldLegend>{i18n._('Added tokens')}</FieldLegend>
        {!entries.length ? (
          <Empty className="mt-0 p-6">{i18n._('No custom tokens added.')}</Empty>
        ) : (
          <ItemGroup variant="outline" className="max-h-60 overflow-auto bg-muted">
            {entries.map((entry, index) => {
              const label = entry.token ? entry.token.symbol : entry.address
              return (
                <Fragment key={entry.address}>
                  {index > 0 && <ItemSeparator />}
                  <Item className="flex-wrap">
                    {hasIcons && (
                      <ItemMedia>
                        <TokenMark token={entry.token ?? { icon: null }} />
                      </ItemMedia>
                    )}
                    <ItemContent className="min-w-44">
                      {entry.token ? (
                        <ItemTitle>
                          {entry.token.symbol}
                          <span className="ml-1.5 font-normal text-muted-foreground">
                            {entry.token.name}
                          </span>
                        </ItemTitle>
                      ) : (
                        <ItemTitle className="text-muted-foreground">
                          {entry.pending ? i18n._('Reading the chain…') : i18n._('Unavailable contract')}
                        </ItemTitle>
                      )}
                      <ItemDescription className="flex items-center gap-1.5 font-mono">
                        {shorten(entry.address)}
                        <CopyButton text={entry.address} label={i18n._('Copy contract address')} />
                        <Tip text={i18n._('View on the explorer')}>
                          <Button asChild variant="plain" size="icon-xs">
                            <a
                              href={explorerToken(network, entry.address)}
                              target="_blank"
                              rel="noopener"
                              aria-label={i18n._('View on the explorer')}
                            >
                              <ExternalLink />
                            </a>
                          </Button>
                        </Tip>
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions className="ml-auto">
                      <Tip text={i18n._('Remove {label}', { label })}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={i18n._('Remove {label}', { label })}
                          onClick={() => remove(network.id, entry.address)}
                        >
                          <Trash2 />
                        </Button>
                      </Tip>
                    </ItemActions>
                  </Item>
                </Fragment>
              )
            })}
          </ItemGroup>
        )}
      </FieldSet>
    </ModalPage>
  )
}
