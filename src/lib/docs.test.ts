import { describe, expect, it } from 'vitest'
import { DOCS, docUrl, type DocKey } from './docs'

const keys = Object.keys(DOCS) as DocKey[]

describe('docs links', () => {
  it('points every entry at an English docs URL with a trailing slash before any hash', () => {
    for (const key of keys) {
      const url = docUrl(key)
      const parsed = new URL(url)
      expect(parsed.origin).toBe('https://docs.numen-network.org')
      expect(parsed.pathname.startsWith('/en/')).toBe(true)
      expect(parsed.pathname.endsWith('/')).toBe(true)
      expect(parsed.pathname).toBe(parsed.pathname.toLowerCase())
      expect(parsed.pathname).not.toContain('//')
      expect(url).not.toMatch(/\s/)
    }
  })

  it('keeps every doc key distinct so copy-paste typos cannot alias two entries', () => {
    const seen = new Map<string, DocKey>()
    for (const key of keys) {
      const target = docUrl(key)
      expect(seen.get(target), `${key} duplicates ${seen.get(target)}`).toBeUndefined()
      seen.set(target, key)
    }
  })
})
