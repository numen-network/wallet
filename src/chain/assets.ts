import { isEvmAddress } from '@/lib/address'
import { ASSETS_URL } from './config'

const FETCH_TIMEOUT_MS = 5_000

export interface TokenAssets {
  /** ERC20 contract addresses listed for this chain, lowercase. */
  erc20s: string[]
  /** Resolved SVG logo URLs keyed by lowercase contract address. */
  icons: Record<string, string>
}

export const EMPTY_TOKEN_ASSETS: TokenAssets = { erc20s: [], icons: {} }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveLogo(raw: unknown, base: URL): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return null
  try {
    const url = new URL(raw, base)
    return url.origin === base.origin ? url.href : null
  } catch {
    return null
  }
}

/**
 * Reads the static token manifest for `chainId`. Network failures, timeouts,
 * unexpected shapes, and chain mismatches degrade to an empty registry so the
 * wallet never stalls on off-chain metadata.
 */
export async function loadTokenAssets(
  chainId: number,
  baseUrl = ASSETS_URL,
): Promise<TokenAssets> {
  try {
    const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`)
    const res = await fetch(new URL('tokens.json', base), {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) return EMPTY_TOKEN_ASSETS

    const data: unknown = await res.json()
    if (!isRecord(data) || data.chainId !== chainId || !isRecord(data.tokens)) {
      return EMPTY_TOKEN_ASSETS
    }

    const erc20s = new Set<string>()
    const icons: Record<string, string> = {}
    for (const [rawAddress, entry] of Object.entries(data.tokens)) {
      const address = rawAddress.toLowerCase()
      if (!isEvmAddress(address) || !isRecord(entry)) continue
      if (entry.type === 'erc20') erc20s.add(address)
      const logo = resolveLogo(entry.logo, base)
      if (logo) icons[address] = logo
    }
    return { erc20s: [...erc20s], icons }
  } catch {
    return EMPTY_TOKEN_ASSETS
  }
}
