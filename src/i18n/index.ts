import { setupI18n, type Messages } from '@lingui/core'
import { messages } from './catalog/en.po'
import { direction, preferredLanguages, supported, type Language } from './languages'

const STORAGE_KEY = 'numen-wallet-locale'
const catalogs = import.meta.glob<Messages>(['./catalog/*.po', '!./catalog/en.po'], {
  import: 'messages',
})

export const i18n = setupI18n({ locale: 'en', messages: { en: messages } })

/** Only an explicit choice overrides the browser on future visits. */
export function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && supported(saved)) return saved
  } catch {
    // The browser can disable site storage.
  }
  return preferredLanguages()[0] ?? 'en'
}

let latest = 0
let anchors: Record<string, string> = {}

/** Activate the catalog and the matching docs sections together. The last selection wins. */
export async function activateLanguage(language: Language, remember = false) {
  const request = ++latest
  const load = catalogs[`./catalog/${language}.po`]
  const [catalog, sections] = await Promise.all([
    load ? load() : messages,
    language === 'en' ? {} : import(`./docs/${language}.json`).then((file) => file.default),
  ])
  if (request !== latest) return

  anchors = sections
  document.documentElement.lang = new Intl.Locale(language).toString()
  document.documentElement.dir = direction(language)
  i18n.loadAndActivate({ locale: language, locales: load ? language : 'en', messages: catalog })

  if (!remember) return
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // The selection still applies to the current page.
  }
}

/** The fragment used by the translated heading on the docs site. */
export function docAnchor(key: string, english: string): string {
  return i18n.locale === 'en' ? english : anchors[key]!
}
