import { describe, expect, it } from 'vitest'
import { numen, numenFrontier, numenLegacy } from '@polkadot-api/descriptors'
import { getOfflineApi, getTypedCodecs } from 'polkadot-api'
import { heldPreimages, toState } from './papi'

describe('validator calls against the bundled metadata', () => {
  const grandpa = `0x${'ab'.repeat(32)}`
  const proof = new Uint8Array()

  it('encodes a transfer amount and a single GRANDPA key on bonded chains', async () => {
    const api = await getOfflineApi(numen)
    const { tx } = await getTypedCodecs(numen)
    const amount = api.constants.Validator.MinBond + 1n
    const lock = api.tx.Validator.lock({ amount })
    expect(tx.Validator.lock.dec(lock.encodedData.slice(2))).toEqual({ amount })
    const keys = api.tx.Session.set_keys({ keys: grandpa, proof })
    expect(keys.encodedData).toHaveLength(2 + 32 + 1)
    expect(tx.Session.set_keys.dec(keys.encodedData.slice(2)).keys).toBe(grandpa)
  })

  it.each([numenFrontier, numenLegacy])('keeps the legacy lock and both session keys (%#)', async (chain) => {
    const api = await getOfflineApi(chain)
    const { tx } = await getTypedCodecs(chain)
    expect(api.constants.Validator.LockAmount).toBeGreaterThan(0n)
    expect(api.tx.Validator.lock(undefined).encodedData).toHaveLength(2)
    const keys = { grandpa, im_online: `0x${'cd'.repeat(32)}` }
    const call = api.tx.Session.set_keys({ keys, proof })
    expect(call.encodedData).toHaveLength(2 + 64 + 1)
    expect(tx.Session.set_keys.dec(call.encodedData.slice(2)).keys).toEqual(keys)
  })
})

/**
 * The mock stores a state outright, so this is the only cover the derivation
 * gets short of a running node.
 */
const status = (over: {
  deciding?: { since: number; confirming: number | undefined }
  in_queue?: boolean
}) => ({
  track: 0,
  proposal: { type: 'Inline', value: new Uint8Array() },
  submitted: 100,
  submission_deposit: { who: 'nu2uaQWzSyDzXHrgd78sQL2871qL2LpPU6kHeeb4ETtXfnASg', amount: 100n },
  tally: { ayes: 0n, nays: 0n, support: 0n },
  in_queue: false,
  ...over,
})

describe('where an Ongoing referendum has got to', () => {
  it('has decided nothing until deciding is set', () => {
    expect(toState(status({}))).toBe('preparing')
  })

  it('is queued rather than preparing once a full track holds it back', () => {
    expect(toState(status({ in_queue: true }))).toBe('queued')
  })

  it('is deciding from the block deciding names', () => {
    expect(toState(status({ deciding: { since: 400, confirming: undefined } }))).toBe('deciding')
    // in_queue outlives the wait, and deciding wins over it either way
    expect(
      toState(status({ deciding: { since: 400, confirming: undefined }, in_queue: true })),
    ).toBe('deciding')
  })

  it('is confirming once that block is set, block zero included', () => {
    expect(toState(status({ deciding: { since: 400, confirming: 900 } }))).toBe('confirming')
    expect(toState(status({ deciding: { since: 0, confirming: 0 } }))).toBe('confirming')
  })
})

describe('which preimages ongoing referenda still hold', () => {
  const HASH_LOOKUP = `0x${'11'.repeat(32)}`
  const HASH_LEGACY = `0x${'22'.repeat(32)}`
  const HASH_META_RUNNING = `0x${'33'.repeat(32)}`
  const HASH_META_ENDED = `0x${'44'.repeat(32)}`
  const HASH_SHARED = `0x${'55'.repeat(32)}`

  it('tracks Lookup and Legacy proposal hashes of ongoing referenda and ignores Inline', () => {
    const held = heldPreimages(
      [
        {
          keyArgs: [1],
          value: { type: 'Ongoing', value: { proposal: { type: 'Lookup', value: { hash: HASH_LOOKUP, len: 2534 } } } },
        },
        {
          keyArgs: [2],
          value: { type: 'Ongoing', value: { proposal: { type: 'Legacy', value: { hash: HASH_LEGACY } } } },
        },
        {
          keyArgs: [3],
          value: { type: 'Ongoing', value: { proposal: { type: 'Inline', value: new Uint8Array([1, 2]) } } },
        },
      ],
      [],
    )

    expect(held.get(HASH_LOOKUP)).toEqual([{ poll: 1, kind: 'proposal' }])
    expect(held.get(HASH_LEGACY)).toEqual([{ poll: 2, kind: 'proposal' }])
    expect(held.size).toBe(2)
  })

  it('tracks metadata only while its referendum is ongoing and frees settled ones', () => {
    const held = heldPreimages(
      [
        {
          keyArgs: [4],
          value: { type: 'Ongoing', value: { proposal: { type: 'Inline', value: new Uint8Array() } } },
        },
        { keyArgs: [5], value: { type: 'Approved' } },
        { keyArgs: [6], value: { type: 'Rejected' } },
        { keyArgs: [7], value: { type: 'TimedOut' } },
        { keyArgs: [8], value: { type: 'Cancelled' } },
        { keyArgs: [9], value: { type: 'Killed' } },
      ],
      [
        { keyArgs: [4], value: HASH_META_RUNNING },
        { keyArgs: [5], value: HASH_META_ENDED },
        { keyArgs: [6], value: HASH_META_ENDED },
        { keyArgs: [7], value: HASH_META_ENDED },
        { keyArgs: [8], value: HASH_META_ENDED },
        { keyArgs: [9], value: HASH_META_ENDED },
      ],
    )

    expect(held.get(HASH_META_RUNNING)).toEqual([{ poll: 4, kind: 'metadata' }])
    expect(held.get(HASH_META_ENDED)).toBeUndefined()
  })

  it('keeps every ongoing reference when a hash is shared across referenda or roles', () => {
    const held = heldPreimages(
      [
        {
          keyArgs: [10],
          value: { type: 'Ongoing', value: { proposal: { type: 'Lookup', value: { hash: HASH_SHARED, len: 200 } } } },
        },
        {
          keyArgs: [11],
          value: { type: 'Ongoing', value: { proposal: { type: 'Inline', value: new Uint8Array() } } },
        },
      ],
      [
        { keyArgs: [10], value: HASH_SHARED },
        { keyArgs: [11], value: HASH_SHARED },
      ],
    )

    expect(held.get(HASH_SHARED)).toEqual([
      { poll: 10, kind: 'proposal' },
      { poll: 10, kind: 'metadata' },
      { poll: 11, kind: 'metadata' },
    ])
  })
})
