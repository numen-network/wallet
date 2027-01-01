import { setupI18n, type Messages } from '@lingui/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DOCS, docUrl, type DocKey } from '@/lib/docs'
import { waitFor } from '@/lib/blocks'
import { activateLanguage, i18n, initialLanguage } from './index'
import { preferredLanguages, type Language } from './languages'
import languages from './languages.json'
import { languageOrder } from './order'

const preference = 'numen-wallet-locale'
const locales = Object.keys(languages) as Language[]
const catalogs = import.meta.glob<Messages>('./catalog/*.po', { import: 'messages' })

function browser(...tags: string[]) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(tags)
}

afterEach(async () => {
  vi.restoreAllMocks()
  localStorage.removeItem(preference)
  await activateLanguage('en')
})

describe('language selection', () => {
  it('uses the first supported browser preference without saving it', async () => {
    browser('sv-SE', 'ja-JP', 'en-US')
    await activateLanguage(initialLanguage())
    expect(i18n.locale).toBe('ja')
    expect(localStorage.getItem(preference)).toBeNull()
    browser('de-AT')
    expect(initialLanguage()).toBe('de')
  })

  it('matches scripts and regional preferences to the docs', () => {
    browser('zh-HK', 'zh-SG', 'zh-Hant', 'zh-MO', 'zh-Hans-TW', 'pt-PT', 'es-419')
    expect(preferredLanguages()).toEqual([
      'zh-tw',
      'zh-cn',
      'zh-tw',
      'zh-tw',
      'zh-cn',
      'pt-br',
      'es',
    ])
  })

  it('ignores invalid stored values and unsupported browser languages', () => {
    localStorage.setItem(preference, 'constructor')
    browser('not_a_tag', 'sv', 'uk-UA')
    expect(initialLanguage()).toBe('uk')
    browser('sv')
    expect(initialLanguage()).toBe('en')
  })

  it('keeps an explicit choice even when it matches the current browser language', async () => {
    browser('ja-JP')
    await activateLanguage('ja', true)
    browser('en-US')
    expect(initialLanguage()).toBe('ja')
  })

  it('allows a selection for this visit when storage is disabled', async () => {
    browser('hi-IN')
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage unavailable', 'SecurityError')
    })
    expect(initialLanguage()).toBe('hi')
    await activateLanguage('ur', true)
    expect(document.dir).toBe('rtl')
    expect(i18n.locale).toBe('ur')
  })

  it('honors the last choice when requests overlap', async () => {
    await Promise.all([activateLanguage('ar', true), activateLanguage('en', true)])
    expect(initialLanguage()).toBe('en')
    expect(i18n.locale).toBe('en')
    expect(document.dir).toBe('ltr')
  })

  it.each(locales)('formats time estimates with the available catalog for %s', async (locale) => {
    const source = catalogs[`./catalog/${locale}.po`] ? locale : 'en'
    const messages = await catalogs[`./catalog/${source}.po`]!()
    const expected = setupI18n({ locale: source, messages: { [source]: messages } })

    await activateLanguage(locale)
    expect(i18n.locales).toBe(source)
    for (const hours of [1, 2]) {
      const id = 'about {hours, plural, =1 {1 hour} other {{hours} hours}}'
      expect(waitFor(hours, 3600)).toBe(expected._(id, { hours }))
    }
  })

  it.each(locales)('keeps the menu, page and documentation in sync for %s', async (locale) => {
    expect([...languageOrder[locale]].sort()).toEqual([...locales].sort())
    await activateLanguage(locale)
    expect(document.documentElement.lang.toLowerCase()).toBe(locale)
    expect(document.dir).toBe(['ar', 'ur'].includes(locale) ? 'rtl' : 'ltr')
    expect(i18n.locale).toBe(locale)
    const urls = new Set<string>()
    for (const key of Object.keys(DOCS) as DocKey[]) {
      const url = new URL(docUrl(key))
      const [page, section] = DOCS[key].split('#')
      expect(url.pathname).toBe('/' + locale + '/' + page)
      if (section) {
        expect(url.hash).toMatch(/^#.+/)
        expect(url.hash).not.toBe('#undefined')
      } else {
        expect(url.hash).toBe('')
      }
      urls.add(url.href)
    }
    expect(urls.size).toBe(Object.keys(DOCS).length)
  })
})
