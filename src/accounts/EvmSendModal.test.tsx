import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { announceProvider } from 'mipd'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cryptoWaitReady } from '@polkadot/util-crypto'
import { DECIMALS, UNIT } from '@/chain/config'
import { createMockRepository } from '@/chain/mock'
import { ChainProvider } from '@/chain/provider'
import { transferableOf, type AccountBalance, type ChainRepository } from '@/chain/types'
import { TooltipProvider } from '@/components/ui/tooltip'
import { withdrawCall, type EvmWallet } from '@/evm/wallet'
import { publicKeyOf, reviveAccount } from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { EvmSendModal } from './EvmSendModal'
import type { Account } from './types'

const FROM = '0x745b64688ceee0edc0f5b1805af6d8f360de4cda'
const DEST = 'nu7SVAyQhPoGBJfFg7di66oYTV2KVBBeCw3Gt9qTRE2zpSUyb'
const GAS_HEX = '0x7149' // 29,001
const PRICE_HEX = '0x53d1ac1000' // 360 gwei
const QUOTED_FEE = (29_001n * 360_000_000_000n * 12n) / 10n

let repo: ChainRepository
const cleanups: Array<() => void> = []

vi.mock('@/chain/index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/chain/index')>()
  return {
    ...actual,
    createRepository: () => repo,
  }
})

function stubRepository(free: bigint): ChainRepository {
  const base = createMockRepository('revive')
  const mirror = reviveAccount(FROM)
  return {
    ...base,
    subscribeBalance(address, onBalance) {
      if (address !== mirror) return base.subscribeBalance(address, onBalance)
      let active = true
      void base.facts().then((facts) => {
        if (!active) return
        const balance: AccountBalance = {
          free,
          reserved: 0n,
          frozen: 0n,
          transferable: transferableOf(free, 0n, 0n, facts.existentialDeposit),
        }
        onBalance(balance)
      })
      return () => {
        active = false
      }
    },
  }
}

function registerWallet(sent: unknown[], chainId: number) {
  const wallet: EvmWallet = {
    info: {
      uuid: '11111111-1111-1111-1111-111111111111',
      name: 'MetaMask',
      icon: 'data:image/svg+xml,<svg/>',
      rdns: 'io.metamask',
    },
    provider: {
      async request({ method, params }) {
        if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [FROM]
        if (method === 'eth_chainId') return `0x${chainId.toString(16)}`
        if (method === 'eth_estimateGas') return GAS_HEX
        if (method === 'eth_gasPrice') return PRICE_HEX
        if (method === 'eth_sendTransaction') {
          sent.push(params)
          return `0x${'ab'.repeat(32)}`
        }
        return null
      },
    },
  }
  cleanups.push(announceProvider(wallet))
}

function destAccount(): Account {
  return {
    address: DEST,
    evmAddress: null,
    evmWallet: null,
    name: 'Alice',
    source: 'keystore',
    signing: null,
    multisig: null,
    proxied: null,
  }
}

function renderModal() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <ChainProvider>
          <EvmSendModal
            source={FROM}
            walletRdns="io.metamask"
            accounts={[destAccount()]}
            onClose={() => {}}
          />
        </ChainProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

async function pickAlice() {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Into' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Into' }))
  const option = await screen.findByText('Alice')
  fireEvent.click(option)
}

const originalClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
const originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')

beforeAll(async () => {
  await cryptoWaitReady()
  globalThis.ResizeObserver ??= class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('cmdk-list') ? 280 : 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (this.hasAttribute('cmdk-group-heading')) return 24
      if (this.hasAttribute('cmdk-item')) return 46
      return 0
    },
  })
})

afterAll(() => {
  if (originalClientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight)
  if (originalOffsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalOffsetHeight)
})

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  for (const stop of cleanups.splice(0)) stop()
  repo?.disconnect()
})

describe('EvmSendModal withdraw balance limits', () => {
  it('reserves both the existential deposit and 20% fee headroom when clicking MAX', async () => {
    const free = 100n * UNIT
    repo = stubRepository(free)
    const facts = await repo.facts()
    const sent: unknown[] = []
    registerWallet(sent, facts.evmChainId)

    renderModal()
    await pickAlice()
    await screen.findByText(/MAX keeps/)

    const expected = free - facts.existentialDeposit - QUOTED_FEE
    fireEvent.click(screen.getByRole('button', { name: 'MAX' }))
    expect(screen.getByPlaceholderText('0.0')).toHaveValue(
      formatAmount(expected, { precision: DECIMALS, grouped: false, pad: false, decimals: DECIMALS }),
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ask MetaMask' }))
    })
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual([
      {
        from: FROM,
        to: facts.balancesErc20,
        data: withdrawCall(publicKeyOf(DEST), expected),
      },
    ])
  })

  it('disables MAX at existential deposit + fee and enables 1 plank above it', async () => {
    const baseFacts = await createMockRepository('revive').facts()
    const exactBoundary = baseFacts.existentialDeposit + QUOTED_FEE

    repo = stubRepository(exactBoundary)
    registerWallet([], baseFacts.evmChainId)
    const first = renderModal()
    await pickAlice()
    await screen.findByText(/MAX keeps/)
    expect(screen.getByRole('button', { name: 'MAX' })).toBeDisabled()
    first.unmount()
    repo.disconnect()

    repo = stubRepository(exactBoundary + 1n)
    renderModal()
    await pickAlice()
    await screen.findByText(/MAX keeps/)
    const maxButton = screen.getByRole('button', { name: 'MAX' })
    expect(maxButton).toBeEnabled()
    fireEvent.click(maxButton)
    expect(screen.getByPlaceholderText('0.0')).toHaveValue('0.000000000000000001')
  })

  it('refuses a manual withdrawal that eats into the existential deposit', async () => {
    const free = 10n * UNIT
    repo = stubRepository(free)
    const facts = await repo.facts()
    const sent: unknown[] = []
    registerWallet(sent, facts.evmChainId)

    renderModal()
    await pickAlice()
    await screen.findByText(/MAX keeps/)

    fireEvent.change(screen.getByPlaceholderText('0.0'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask MetaMask' }))

    expect(await screen.findByText('More than that address can send')).toBeVisible()
    expect(sent).toHaveLength(0)
  })
})
