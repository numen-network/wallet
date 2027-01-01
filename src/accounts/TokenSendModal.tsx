import { i18n } from '@/i18n'
import { useState } from 'react'
import { useChain } from '@/chain/provider'
import { useSymbol, useTokenQuote } from '@/chain/queries'
import type { Holding, Operation } from '@/chain/types'
import { amountProblem, formatAmount, parseAmount } from '@/lib/balance'
import { FieldError } from '@/components/ui/field'
import { useField } from '@/ui/reopen'
import { AddressField } from './AddressField'
import { AmountField } from './AmountField'
import { CallModal, SignerField, useCall, useSigning } from './Authorize'
import { TokenField, tokenReaches, TokenRecipientField, tokenTarget } from './TokenFields'
import { useHoldings } from './tokens'
import type { Account } from './types'

/**
 * A Numen account moves a token its H160 holds by calling the contract itself,
 * signed like any other call. The chain caps a contract call at the weight and
 * deposit it was given, so the transfer is dry run first and goes out capped at
 * what that took.
 */
export function TokenSendModal({
  account,
  source,
  accounts,
  signers,
  initial,
  onClose,
}: {
  account: Account
  /** The H160 the chain maps to the account, which is what holds the token. */
  source: string
  accounts: Account[]
  signers: Account[]
  initial: Holding
  onClose: () => void
}) {
  const { evm, repository } = useChain()
  const symbol = useSymbol()
  // Until the chain answers, the holding the dialog opened with stands in for it
  const holdings = useHoldings(source) ?? [initial]
  const [picked, setPicked] = useField('token', initial.token.address)
  const [to, setTo] = useField('to', '')
  const [amount, setAmount] = useField('amount', '')
  const [toError, setToError] = useState('')
  const [amountError, setAmountError] = useState('')
  const call = useCall(onClose)
  const { signer, bench, choose, wrap, submit, needsPassword } = useSigning(account, signers)

  const holding = holdings.find((entry) => entry.token.address === picked)
  const resolved = tokenTarget(to, evm)
  const reaches = holding !== undefined && tokenReaches(source, holding.token.address, to, evm)
  // Priced on the smallest amount to the real recipient, so a balance it has yet
  // to start shows up. Until there is a recipient, the sender's H160 stands in
  const probe = holding && {
    from: account.address,
    token: holding.token.address,
    to: reaches && resolved ? resolved : source,
    amount: 1n,
  }
  const { data: quote } = useTokenQuote(probe ?? null)
  const token = holding && {
    address: holding.token.address,
    symbol: holding.token.symbol,
    decimals: holding.token.decimals,
  }
  const priced: Operation | null =
    probe && token && quote
      ? wrap({ kind: 'sendToken', token, to: probe.to, amount: 1n, limits: quote.limits })
      : null

  const form = () => {
    if (!holding || !token) return false
    setToError(
      reaches
        ? ''
        : evm === 'revive'
          ? i18n._('Enter a Numen or EVM address other than the sender and the token')
          : i18n._('Enter an EVM address other than the sender and the token'),
    )

    const problem = amountProblem(amount, 1n, token.decimals)
    if (problem) {
      setAmountError(problem)
      return false
    }
    const planck = parseAmount(amount, token.decimals)
    if (planck > holding.balance) {
      setAmountError(i18n._('More than this account holds'))
      return false
    }
    setAmountError('')
    if (!reaches || !resolved) return false

    // Measured again on the real amount, since sending the last of a balance
    // frees a slot and the cap has to fit what this transfer does
    return call.run(
      repository
        .quoteTokenTransfer(account.address, token.address, resolved, planck)
        .then(({ limits }) =>
          submit({ kind: 'sendToken', token, to: resolved, amount: planck, limits }, call.password),
        ),
    )
  }

  const notes = [
    quote && quote.deposit > 0n && i18n._('{amount} {symbol} storage deposit', { amount: formatAmount(quote.deposit, { precision: 6 }), symbol }),
    account.multisig &&
      i18n._('Needs any {threshold} of {value2} signatures', { threshold: account.multisig.threshold, value2: account.multisig.signatories.length }),
  ].filter(Boolean)

  return (
    <CallModal
      title={i18n._('Send {value}', { value: holding?.token.symbol ?? initial.token.symbol })}
      doc="sendTokenNumen"
      submitLabel={i18n._('Sign and send')}
      busy={call.busy}
      footNote={notes.length > 0 && notes.join('. ')}
      from={signer.address}
      needsPassword={needsPassword}
      operation={priced}
      password={call.password}
      onPassword={call.setPassword}
      error={call.error}
      note={i18n._('Unlocks this account for one transfer')}
      onClose={onClose}
      onSubmit={form}
    >
      <AddressField
        label={i18n._('From')}
        value={account.evmAddress ?? account.address}
        onChange={() => {}}
        accounts={[{ address: account.evmAddress ?? account.address, name: account.name }]}
        evm={account.evmAddress !== null}
        readOnly
      />

      <SignerField account={account} signer={signer} bench={bench} onChange={choose} />

      <TokenField holdings={holdings} picked={picked} onPick={setPicked} />

      <TokenRecipientField
        source={source}
        token={picked}
        accounts={accounts}
        value={to}
        onChange={setTo}
      />
      <FieldError>{toError}</FieldError>

      <AmountField
        label={i18n._('Amount')}
        value={amount}
        onChange={setAmount}
        max={holding?.balance ?? 0n}
        unit={holding?.token}
      />
      <FieldError>{amountError}</FieldError>
    </CallModal>
  )
}
