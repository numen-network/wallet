import { beforeAll, describe, expect, it } from 'vitest'
import { cryptoWaitReady } from '@polkadot/util-crypto'
import { reviveAccount, reviveAddress } from '@/lib/address'
import { tokenReaches, tokenTarget } from './TokenFields'

const ALICE_GENERIC = '5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY'
const ALICE_NUMEN = 'nu7SVAyQhPoGBJfFg7di66oYTV2KVBBeCw3Gt9qTRE2zpSUyb'
const BOB_NUMEN = 'nu5sKtuEZG5GH9emAghk9MTdVPBJbieEsSD8Z6UKkA45afKcv'
const TOKEN = '0x5fbdb2315678afecb367f032d93f642f64180aa3'
const OTHER_H160 = '0x1234567890abcdef1234567890abcdef12345678'

beforeAll(async () => {
  await cryptoWaitReady()
})

describe('tokenTarget', () => {
  it('keeps an H160 trimmed under every EVM layer', () => {
    expect(tokenTarget(`  ${OTHER_H160}  `, 'revive')).toBe(OTHER_H160)
    expect(tokenTarget(`  ${OTHER_H160}  `, 'frontier')).toBe(OTHER_H160)
    expect(tokenTarget(`  ${OTHER_H160}  `, null)).toBe(OTHER_H160)
  })

  it('resolves Numen and generic SS58 addresses to the same derived H160 under pallet-revive', () => {
    const expected = reviveAddress(ALICE_NUMEN)
    expect(tokenTarget(ALICE_NUMEN, 'revive')).toBe(expected)
    expect(tokenTarget(`  ${ALICE_GENERIC}  `, 'revive')).toBe(expected)
  })

  it('refuses Substrate addresses when the chain is not on pallet-revive', () => {
    expect(tokenTarget(ALICE_NUMEN, 'frontier')).toBeNull()
    expect(tokenTarget(ALICE_NUMEN, null)).toBeNull()
  })

  it('returns null for empty or malformed input', () => {
    expect(tokenTarget('', 'revive')).toBeNull()
    expect(tokenTarget('not-an-address', 'revive')).toBeNull()
  })
})

describe('tokenReaches', () => {
  it('accepts a distinct Numen recipient under pallet-revive and rejects it under Frontier', () => {
    const aliceH160 = reviveAddress(ALICE_NUMEN)
    expect(tokenReaches(aliceH160, TOKEN, BOB_NUMEN, 'revive')).toBe(true)
    expect(tokenReaches(aliceH160, TOKEN, BOB_NUMEN, 'frontier')).toBe(false)
  })

  it('rejects sending to the sender whether entered as H160 or its Numen address', () => {
    const aliceH160 = reviveAddress(ALICE_NUMEN)
    expect(tokenReaches(aliceH160, TOKEN, ALICE_NUMEN, 'revive')).toBe(false)
    expect(tokenReaches(aliceH160, TOKEN, aliceH160.toUpperCase().replace('0X', '0x'), 'revive')).toBe(false)
  })

  it('rejects sending to the token contract whether entered as H160 or its padded mirror', () => {
    const aliceH160 = reviveAddress(ALICE_NUMEN)
    expect(tokenReaches(aliceH160, TOKEN, TOKEN.toUpperCase().replace('0X', '0x'), 'revive')).toBe(false)
    expect(tokenReaches(aliceH160, TOKEN, reviveAccount(TOKEN), 'revive')).toBe(false)
  })
})
