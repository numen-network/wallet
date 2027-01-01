import { i18n } from '@/i18n'
import { useMemo, useState, type ReactNode } from 'react'
import { evmErrorMessage, signPersonalMessage, useEvmWallets, wasRejected } from '@/evm/wallet'
import { cn } from '@/lib/cn'
import { shorten } from '@/lib/address'
import { signMessage, verifyMessage, type Verdict } from '@/signing/message'
import { CopyButton } from '@/ui/CopyButton'
import { ModalFrame, ModalPage } from '@/ui/Modal'
import { Field } from '@/ui/Field'
import { FieldError, NOTE } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { TabBar, TabPanel, Tabs, type TabOption } from '@/ui/Tabs'
import { useDraft } from '@/ui/draft'
import { AddressField } from './AddressField'
import { AccountPassword, signerFor } from './Authorize'
import { SignerPicker } from './SignerPicker'
import { canEvmSignMessage, needsPassword, signsAlone, type Account } from './types'

type Mode = 'sign' | 'verify'

const MODES: TabOption<Mode>[] = [
  { id: 'sign', get label() { return i18n._('Sign') } },
  { id: 'verify', get label() { return i18n._('Verify') } },
]

/**
 * A signature over words rather than money. Proving an address is yours takes
 * one, and so does the other direction, reading somebody else's.
 *
 * Nothing here reaches the chain. A signed message is not a transaction and
 * never touches a balance, which is what the wrapping in signing/message.ts is
 * for.
 */
export function SignModal({
  accounts,
  initial,
  onClose,
}: {
  accounts: Account[]
  /** Address to start on, when the dialog is opened from that account's card. */
  initial?: string | undefined
  onClose: () => void
}) {
  const [draft, patch] = useDraft(initial ? `sign:${initial}` : 'sign', { mode: 'sign' as Mode })
  const tabs = <TabBar options={MODES} className="w-fit" />

  return (
    <Tabs value={draft.mode} onChange={(mode) => patch({ mode })}>
      <ModalFrame onClose={onClose}>
        <TabPanel value="sign">
          <Sign accounts={accounts} initial={initial} tabs={tabs} onClose={onClose} />
        </TabPanel>
        <TabPanel value="verify">
          <Verify accounts={accounts} tabs={tabs} onClose={onClose} />
        </TabPanel>
      </ModalFrame>
    </Tabs>
  )
}

function Sign({
  accounts,
  initial,
  tabs,
  onClose,
}: {
  accounts: Account[]
  initial?: string | undefined
  tabs: ReactNode
  onClose: () => void
}) {
  const evmWallets = useEvmWallets()
  // Only an account holding its own key (or connected from an EVM extension) can sign a message
  const own = useMemo(
    () => accounts.filter((entry) => signsAlone(entry) || canEvmSignMessage(entry, evmWallets)),
    [accounts, evmWallets],
  )
  const [signing, setSigning] = useState(initial ?? own[0]?.address ?? '')
  const [message, setMessage] = useState('')
  const [password, setPassword] = useState('')
  const [signature, setSignature] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const account = own.find((entry) => entry.address === signing) ?? own[0]

  const sign = () => {
    setError('')
    if (!account) {
      setError(i18n._('This wallet holds no key that could sign it'))
      return false
    }
    if (message === '') {
      setError(i18n._('Write the message this account is putting its name to'))
      return false
    }

    setBusy(true)
    void (async () => {
      try {
        if (account.source === 'evm') {
          const wallet = evmWallets.find((entry) => entry.info.rdns === account.evmWallet)
          if (!wallet || !account.evmAddress) {
            setError(i18n._('Connect the EVM wallet for this account first'))
            return
          }
          setSignature(await signPersonalMessage(wallet, account.evmAddress, message))
          return
        }
        setSignature(await signMessage(signerFor(account, password), message))
      } catch (problem) {
        if (account.source === 'evm' && wasRejected(problem)) return
        setError(evmErrorMessage(problem, i18n._('That account would not sign it')))
      } finally {
        setBusy(false)
      }
    })()
    return false
  }

  return (
    <ModalPage
      title={i18n._('Sign a message')}
      doc="signMessage"
      submitLabel={i18n._('Sign it')}
      busy={busy}
      disabled={!account}
      footNote={!account ? i18n._('Connect an extension to sign') : undefined}
      cancelLabel={i18n._('Close')}
      aside={tabs}
      footer={
        <>
          {account && needsPassword(account) && (
            <AccountPassword
              value={password}
              note={i18n._('Unlocks this account for one signature')}
              onChange={setPassword}
            />
          )}
          <FieldError>{error}</FieldError>
        </>
      }
      onClose={onClose}
      onSubmit={sign}
    >
      <SignerPicker
        label={i18n._('Signed by')}
        value={account?.address ?? ''}
        onChange={(next) => {
          setSigning(next)
          setSignature('')
        }}
        accounts={own}
        allowEvm
      />

      <Field label={i18n._('Message')}>
        <Textarea
          value={message}
          rows={4}
          placeholder={i18n._('Whatever this account is saying')}
          onChange={(event) => {
            setMessage(event.target.value)
            setSignature('')
          }}
        />
      </Field>

      {signature && (
        <>
          <Field
            label={i18n._('Signature')}
            aside={<CopyButton text={signature} label={i18n._('Copy the signature')} spelled />}
          >
            <p className="font-mono text-[12.5px] break-all">{signature}</p>
          </Field>
          <p className={cn('mt-1.5', NOTE)}>
            {i18n._('Whoever you hand this to needs the message and {address} as well, since a signature on its own says nothing.', { address: shorten(account?.evmAddress ?? account?.address ?? signing) })}
          </p>
        </>
      )}
    </ModalPage>
  )
}

function Verify({
  accounts,
  tabs,
  onClose,
}: {
  accounts: Account[]
  tabs: ReactNode
  onClose: () => void
}) {
  const [address, setAddress] = useState('')
  const [message, setMessage] = useState('')
  const [signature, setSignature] = useState('')
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [error, setError] = useState('')

  // An EVM account signs with its H160 under EIP-191, not its mirror SS58
  const choices = useMemo(
    () =>
      accounts.map((entry) =>
        entry.evmAddress ? { address: entry.evmAddress, name: entry.name } : entry,
      ),
    [accounts],
  )

  const check = () => {
    setError('')
    setVerdict(null)
    try {
      setVerdict(verifyMessage(address, message, signature.trim()))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : i18n._('That signature could not be read'))
    }
    return false
  }

  return (
    <ModalPage
      title={i18n._('Verify a message')}
      doc="verifyMessage"
      submitLabel={i18n._('Check it')}
      cancelLabel={i18n._('Close')}
      aside={tabs}
      onClose={onClose}
      onSubmit={check}
    >
      <AddressField
        label={i18n._('Signed by')}
        value={address}
        onChange={(next) => {
          setAddress(next)
          setVerdict(null)
        }}
        accounts={choices}
        verbatim
      />

      <Field label={i18n._('Message')}>
        <Textarea
          value={message}
          rows={4}
          placeholder={i18n._('The message, exactly as it was signed')}
          onChange={(event) => {
            setMessage(event.target.value)
            setVerdict(null)
          }}
        />
      </Field>

      {/* Two lines, which is what a signature takes at this width, so it wraps
          the way the one on the other tab is shown rather than scrolling away */}
      <Field label={i18n._('Signature')}>
        <Textarea
          value={signature}
          rows={2}
          spellCheck={false}
          className="resize-none font-mono text-[12.5px] break-all"
          placeholder="0x…"
          onChange={(event) => {
            setSignature(event.target.value)
            setVerdict(null)
          }}
        />
      </Field>

      <FieldError>{error}</FieldError>

      {verdict && (
        <p className={cn('mt-3 text-[13.5px]', verdict.valid ? 'text-good' : 'text-destructive')}>
          {verdict.valid
            ? i18n._('That address signed that message, over {crypto}', { crypto: verdict.crypto })
            : i18n._('That address did not sign that message')}
        </p>
      )}
    </ModalPage>
  )
}
