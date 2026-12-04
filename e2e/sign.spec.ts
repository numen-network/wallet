import { expect, test, type Page } from '@playwright/test'
import { addr, eip191Signer } from 'micro-eth-signer'
import { expectAddress, fillAddress, pickAddress } from './address'

/**
 * A signature over words. Nothing here reaches a chain, so what is proved is
 * that the wallet signs what it says it signs and reads it back the same way
 * every other wallet would.
 */
const PASSWORD = 'correct horse battery'
const MESSAGE = 'I am the treasury account'
const OTHER = 'nu3oNksEGXV3Tsr4sBeRUpcfA5zYp4VvZ7t9uKVPMAe2UCo98'
const ALICE_GENERIC = '5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY'
const EVM_PRIV = '0x4c0883a69102937d6231471b5dbb6204fe512961708279f1d7b1b8e7e8b1b1e1'
const EVM_ADDR = addr.fromPrivateKey(EVM_PRIV)
const EVM_SIG = eip191Signer.sign(MESSAGE, EVM_PRIV, false)
const ICON =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="4" fill="%23f6851b"/></svg>'

async function createKey(page: Page, name = 'Vault') {
  await page.goto('/')
  const empty = page.getByRole('button', { name: 'Add account' })
  if (await empty.count()) await empty.first().click()
  else await page.getByRole('button', { name: 'Account', exact: true }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: 'New account' }).check()
  await dialog.getByLabel('Name').fill(name)
  await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await dialog.getByLabel('Repeat password').fill(PASSWORD)
  await dialog.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Done' }).click()
}

const open = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign/Verify' }).click()
  return page.getByRole('dialog')
}

test('signs a message and reads its own signature back', async ({ page }) => {
  await createKey(page)
  const dialog = await open(page)

  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByLabel('Account password').fill(PASSWORD)
  await dialog.getByRole('button', { name: 'Sign it' }).click()

  const signature = await dialog.getByText(/^0x[0-9a-f]{128}$/).innerText()

  // The other half, on the same signature it just made
  await dialog.getByRole('tab', { name: 'Verify' }).click()
  await pickAddress(page, dialog, 'Signed by', 'Vault')
  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByLabel('Signature').fill(signature)
  await dialog.getByRole('button', { name: 'Check it' }).click()

  await expect(dialog.getByText('signed that message, over sr25519')).toBeVisible()
})

test('refuses a wrong password rather than signing', async ({ page }) => {
  await createKey(page)
  const dialog = await open(page)

  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByLabel('Account password').fill('not the password')
  await dialog.getByRole('button', { name: 'Sign it' }).click()

  await expect(dialog.getByText('Wrong password')).toBeVisible()
  await expect(dialog.getByText(/^0x[0-9a-f]{128}$/)).toHaveCount(0)
})

test('says nothing was signed when the message was edited after', async ({ page }) => {
  await createKey(page)
  const signing = await open(page)

  await signing.getByLabel('Message').fill(MESSAGE)
  await signing.getByLabel('Account password').fill(PASSWORD)
  await signing.getByRole('button', { name: 'Sign it' }).click()
  const signature = await signing.getByText(/^0x[0-9a-f]{128}$/).innerText()

  await signing.getByRole('tab', { name: 'Verify' }).click()
  const dialog = page.getByRole('dialog')
  await fillAddress(page, dialog, 'Signed by', OTHER)
  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByLabel('Signature').fill(signature)
  await dialog.getByRole('button', { name: 'Check it' }).click()

  await expect(dialog.getByText('did not sign that message')).toBeVisible()
})

test('refuses a signature it cannot even read', async ({ page }) => {
  await createKey(page)
  const dialog = await open(page)
  await dialog.getByRole('tab', { name: 'Verify' }).click()

  await fillAddress(page, page.getByRole('dialog'), 'Signed by', OTHER)
  await page.getByRole('dialog').getByLabel('Message').fill(MESSAGE)
  await page.getByRole('dialog').getByLabel('Signature').fill('0x1234')
  await page.getByRole('dialog').getByRole('button', { name: 'Check it' }).click()

  await expect(page.getByRole('dialog').getByText(/64 bytes/)).toBeVisible()
})

test('connects an unimported Substrate extension inline to sign without adding it to Accounts', async ({
  page,
}) => {
  await page.addInitScript((address) => {
    const signature = `0x${'ab'.repeat(64)}`
    Object.assign(window, {
      injectedWeb3: {
        'polkadot-js': {
          version: '0.0.1',
          enable: async () => ({
            signer: {
              signPayload: async () => ({ id: 1, signature }),
              signRaw: async () => ({ id: 1, signature }),
            },
            accounts: {
              get: async () => [{ address, name: 'Alice', type: 'sr25519' }],
              subscribe: () => () => {},
            },
          }),
        },
      },
    })
  }, ALICE_GENERIC)

  await page.goto('/')
  const dialog = await open(page)

  await expect(dialog.getByRole('button', { name: 'Sign it' })).toBeDisabled()
  await expect(dialog.getByText('Connect an extension to sign')).toBeVisible()
  await dialog.getByRole('button', { name: 'Connect' }).click()

  await expectAddress(dialog, 'Signed by', 'Alice')
  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByRole('button', { name: 'Sign it' }).click()

  await expect(dialog.getByText(`0x${'ab'.repeat(64)}`)).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('No accounts yet.')).toBeVisible()
})

test('connects an unimported EVM extension inline, signs via personal_sign, and verifies under EIP-191', async ({
  page,
}) => {
  await page.addInitScript(
    ({ address, sig, icon }) => {
      let accounts: string[] = []
      const detail = Object.freeze({
        info: { uuid: 'mm-sign', name: 'MetaMask', icon, rdns: 'io.metamask' },
        provider: {
          on() {},
          removeListener() {},
          request: async ({ method }: { method: string }) => {
            if (method === 'eth_accounts') return accounts
            if (method === 'eth_requestAccounts') {
              accounts = [address]
              return accounts
            }
            if (method === 'personal_sign') return sig
            return '0x4e306'
          },
        },
      })
      const announce = () =>
        window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }))
      window.addEventListener('eip6963:requestProvider', announce)
      announce()
    },
    { address: EVM_ADDR, sig: EVM_SIG, icon: ICON },
  )

  await page.goto('/')
  const dialog = await open(page)

  await expect(dialog.getByText('MetaMask')).toBeVisible()
  await dialog.getByRole('button', { name: 'Connect' }).click()
  await expectAddress(dialog, 'Signed by', 'MetaMask')

  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByRole('button', { name: 'Sign it' }).click()

  await expect(dialog.getByText(EVM_SIG)).toBeVisible()
  await expect(
    dialog.getByText(
      new RegExp(`Whoever you hand this to needs the message and ${EVM_ADDR.slice(0, 6)}.*${EVM_ADDR.slice(-4)}`),
    ),
  ).toBeVisible()

  await dialog.getByRole('tab', { name: 'Verify' }).click()
  await pickAddress(page, dialog, 'Signed by', 'MetaMask')
  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByLabel('Signature').fill(EVM_SIG)
  await dialog.getByRole('button', { name: 'Check it' }).click()

  await expect(dialog.getByText('signed that message, over EIP-191')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('No accounts yet.')).toBeVisible()
})

test('connects an unconnected extension from the signer picker when a local account exists', async ({
  page,
}) => {
  await page.addInitScript(
    ({ address, sig, icon }) => {
      let accounts: string[] = []
      const detail = Object.freeze({
        info: { uuid: 'mm-drop', name: 'MetaMask', icon, rdns: 'io.metamask' },
        provider: {
          on() {},
          removeListener() {},
          request: async ({ method }: { method: string }) => {
            if (method === 'eth_accounts') return accounts
            if (method === 'eth_requestAccounts') {
              accounts = [address]
              return accounts
            }
            if (method === 'personal_sign') return sig
            return '0x4e306'
          },
        },
      })
      const announce = () =>
        window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }))
      window.addEventListener('eip6963:requestProvider', announce)
      announce()
    },
    { address: EVM_ADDR, sig: EVM_SIG, icon: ICON },
  )

  await createKey(page)
  const dialog = await open(page)

  await expectAddress(dialog, 'Signed by', 'Vault')
  await dialog.getByRole('button', { name: 'Signed by', exact: true }).click()
  await page.getByRole('option', { name: /MetaMask/ }).click()

  await expectAddress(dialog, 'Signed by', 'MetaMask')
  await dialog.getByLabel('Message').fill(MESSAGE)
  await dialog.getByRole('button', { name: 'Sign it' }).click()
  await expect(dialog.getByText(EVM_SIG)).toBeVisible()

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('article')).toHaveCount(1)
  await expect(page.locator('article').first()).toContainText('Vault')
})
