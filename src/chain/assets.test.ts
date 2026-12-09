import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_TOKEN_ASSETS, loadTokenAssets } from './assets'

const WWTMR = '0xa1795b3c6f74866c7def1df390f9e2e403dca2e9'
const NDEX = '0x2456f756084bc884f59bf1aa92845dee142cdb56'
const LP = '0x1111111111111111111111111111111111111111'

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

describe('loadTokenAssets', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists matching erc20 addresses and resolves same-origin SVG logos', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        chainId: 32026,
        tokens: {
          [WWTMR.toUpperCase().replace('0X', '0x')]: {
            type: 'erc20',
            logo: `logos/${WWTMR}.bff9049d.svg`,
          },
          [NDEX]: { type: 'erc20' },
          [LP]: { type: 'lp', logo: `logos/${LP}.12345678.svg` },
          'not-an-address': { type: 'erc20', logo: 'logos/bad.svg' },
        },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await loadTokenAssets(32026, 'https://assets.numen-network.org')

    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://assets.numen-network.org/tokens.json'),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    expect(result).toEqual({
      erc20s: [WWTMR, NDEX],
      icons: {
        [WWTMR]: `https://assets.numen-network.org/logos/${WWTMR}.bff9049d.svg`,
        [LP]: `https://assets.numen-network.org/logos/${LP}.12345678.svg`,
      },
    })
  })

  it('returns empty assets when the manifest is for another chain', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          chainId: 32026,
          tokens: { [WWTMR]: { type: 'erc20', logo: `logos/${WWTMR}.bff9049d.svg` } },
        }),
      ),
    )

    await expect(loadTokenAssets(320261)).resolves.toEqual(EMPTY_TOKEN_ASSETS)
  })

  it('drops cross-origin and non-http logo URLs', async () => {
    const evil = '0x2222222222222222222222222222222222222222'
    const protoRel = '0x3333333333333333333333333333333333333333'
    const script = '0x4444444444444444444444444444444444444444'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          chainId: 32026,
          tokens: {
            [evil]: { type: 'erc20', logo: 'https://evil.example/logo.svg' },
            [protoRel]: { type: 'erc20', logo: '//evil.example/logo.svg' },
            [script]: { type: 'erc20', logo: 'javascript:alert(1)' },
          },
        }),
      ),
    )

    const result = await loadTokenAssets(32026, 'https://assets.numen-network.org')
    expect(result).toEqual({ erc20s: [evil, protoRel, script], icons: {} })
  })

  it('degrades to empty assets on HTTP errors, bad JSON, or network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not found', { status: 404 })))
    await expect(loadTokenAssets(32026)).resolves.toEqual(EMPTY_TOKEN_ASSETS)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{bad json', { status: 200 })))
    await expect(loadTokenAssets(32026)).resolves.toEqual(EMPTY_TOKEN_ASSETS)

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network down')))
    await expect(loadTokenAssets(32026)).resolves.toEqual(EMPTY_TOKEN_ASSETS)
  })
})
