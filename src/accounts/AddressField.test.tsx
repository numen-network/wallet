import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cryptoWaitReady, encodeAddress } from '@polkadot/util-crypto'
import { SS58_PREFIX } from '@/chain/config'
import { createMockRepository } from '@/chain/mock'
import { ChainProvider } from '@/chain/provider'
import type { ChainRepository } from '@/chain/types'
import { reviveAddress } from '@/lib/address'
import { AddressField, filed } from './AddressField'
import { emptyLayout } from './layout'
import { useAccountsStore } from './store'

let repo: ChainRepository

vi.mock('@/chain/index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/chain/index')>()
  return {
    ...actual,
    createRepository: () => repo,
  }
})

function accountAddress(index: number): string {
  const pub = new Uint8Array(32)
  pub[0] = (index + 1) & 0xff
  pub[1] = ((index + 1) >> 8) & 0xff
  pub[2] = 0x42
  return encodeAddress(pub, SS58_PREFIX)
}

function renderField(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ChainProvider>{ui}</ChainProvider>
    </QueryClientProvider>,
  )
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

afterEach(() => {
  repo?.disconnect()
})

beforeEach(() => {
  localStorage.clear()
  repo = createMockRepository('revive')
  useAccountsStore.setState({ layout: emptyLayout(), keys: [], beforeDrag: null })
})

afterAll(() => {
  if (originalClientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight)
  if (originalOffsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalOffsetHeight)
})

describe('filed', () => {
  const A = { address: accountAddress(0), name: 'Alpha' }
  const B = { address: accountAddress(1), name: 'Bravo' }
  const C = { address: accountAddress(2), name: 'Charlie' }

  it('orders grouped entries by each group rather than input order and skips empty groups', () => {
    const sections = filed(
      [A, B],
      [
        { name: 'Empty', accounts: [] },
        { name: 'Main', accounts: [B.address, A.address] },
      ],
    )

    expect(sections).toEqual([{ name: 'Main', items: [B, A] }])
  })

  it('appends unplaced entries under an empty heading in their original order', () => {
    const sections = filed(
      [C, A, B],
      [{ name: 'Main', accounts: [A.address] }],
    )

    expect(sections).toEqual([
      { name: 'Main', items: [A] },
      { name: '', items: [C, B] },
    ])
  })
})

describe('AddressField', () => {
  it('keeps list options unmounted and reads no list identities while closed', async () => {
    const standingSpy = vi.spyOn(repo, 'standingOf')
    const accounts = Array.from({ length: 50 }, (_, index) => ({
      address: accountAddress(index),
      name: `Account ${index + 1}`,
    }))
    useAccountsStore.setState({
      layout: {
        ...emptyLayout(),
        groups: [{ id: 'ungrouped', name: 'Ungrouped', accounts: accounts.map((a) => a.address), collapsed: false }],
      },
    })

    renderField(
      <AddressField label="Address" value="" onChange={() => {}} accounts={accounts} />,
    )
    await act(async () => {})

    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(standingSpy).not.toHaveBeenCalled()
  })

  it('mounts only the visible window and queries standing only for mounted rows across 300 accounts', async () => {
    const standingSpy = vi.spyOn(repo, 'standingOf')
    const onChange = vi.fn()
    const accounts = Array.from({ length: 300 }, (_, index) => ({
      address: accountAddress(index),
      name: `Account ${index + 1}`,
    }))
    useAccountsStore.setState({
      layout: {
        ...emptyLayout(),
        groups: [
          { id: 'main', name: 'Main', accounts: accounts.slice(0, 3).map((a) => a.address), collapsed: false },
          { id: 'batch', name: 'Batch', accounts: accounts.slice(3).map((a) => a.address), collapsed: true },
        ],
      },
    })

    renderField(
      <AddressField
        label="Address"
        value={accounts[0]!.address}
        onChange={onChange}
        accounts={accounts}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Address' }))

    const options = await screen.findAllByRole('option')
    expect(options.length).toBeGreaterThan(0)
    expect(options.length).toBeLessThan(25)
    await waitFor(() => expect(standingSpy.mock.calls.length).toBe(options.length))

    fireEvent.click(screen.getByRole('option', { name: /Account 2/ }))
    expect(onChange).toHaveBeenCalledWith(accounts[1]!.address)
    await waitFor(() => expect(screen.queryAllByRole('option')).toHaveLength(0))
  })

  it('resolves wallet Numen derived H160s locally without calling evmAccount and queries unknown H160s', async () => {
    const evmAccountSpy = vi.spyOn(repo, 'evmAccount')
    const onChange = vi.fn()
    const own = accountAddress(0)
    const ownH160 = reviveAddress(own)
    const strangerH160 = '0x000000000000000000000000000000000000dEaD'

    useAccountsStore.setState({
      layout: {
        ...emptyLayout(),
        groups: [{ id: 'ungrouped', name: 'Ungrouped', accounts: [own], collapsed: false }],
      },
    })

    renderField(
      <AddressField
        label="Address"
        value=""
        onChange={onChange}
        accounts={[{ address: own, name: 'Own' }]}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Address' }))
    const input = await screen.findByPlaceholderText('nu… or 0x…')

    fireEvent.change(input, { target: { value: ownH160 } })
    const useOwn = await screen.findByRole('option', { name: /Use this address/ })
    expect(evmAccountSpy).not.toHaveBeenCalled()
    fireEvent.click(useOwn)
    expect(onChange).toHaveBeenCalledWith(own)

    fireEvent.click(screen.getByRole('button', { name: 'Address' }))
    const reopenedInput = await screen.findByPlaceholderText('nu… or 0x…')
    fireEvent.change(reopenedInput, { target: { value: strangerH160 } })
    await waitFor(() => expect(evmAccountSpy).toHaveBeenCalledWith(strangerH160.toLowerCase()))
  })

  it('keeps an H160 verbatim and normalizes an SS58 address in verbatim mode', async () => {
    const onChange = vi.fn()
    const strangerH160 = '0x000000000000000000000000000000000000dEaD'
    const genericAlice = '5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY'
    const numenAlice = 'nu7SVAyQhPoGBJfFg7di66oYTV2KVBBeCw3Gt9qTRE2zpSUyb'

    function Controlled() {
      const [value, setValue] = useState('')
      return (
        <AddressField
          label="To"
          value={value}
          onChange={(next) => {
            setValue(next)
            onChange(next)
          }}
          accounts={[]}
          verbatim
        />
      )
    }

    renderField(<Controlled />)

    fireEvent.click(screen.getByRole('button', { name: 'To' }))
    const input = await screen.findByPlaceholderText('nu… or 0x…')
    fireEvent.change(input, { target: { value: ` ${strangerH160} ` } })
    fireEvent.click(await screen.findByRole('option', { name: /Use this address/ }))
    expect(onChange).toHaveBeenLastCalledWith(strangerH160)
    expect(screen.getByRole('button', { name: 'To' })).toHaveTextContent('0x0000…dEaD')

    fireEvent.click(screen.getByRole('button', { name: 'To' }))
    const nextInput = await screen.findByPlaceholderText('nu… or 0x…')
    fireEvent.change(nextInput, { target: { value: ` ${genericAlice} ` } })
    fireEvent.click(await screen.findByRole('option', { name: /Use this address/ }))
    expect(onChange).toHaveBeenLastCalledWith(numenAlice)
    expect(screen.getByRole('button', { name: 'To' })).toHaveTextContent('nu7SVAy…SUyb')
  })
})
