import languages from './languages.json'

export type Language = keyof typeof languages

export function supported(code: string): code is Language {
  return Object.hasOwn(languages, code)
}

export function direction(code: string) {
  return code === 'ar' || code === 'ur' ? 'rtl' : 'ltr'
}

function match(tag: string) {
  let locale: Intl.Locale
  try {
    locale = new Intl.Locale(tag)
  } catch {
    return ''
  }
  if (locale.language === 'zh') return locale.maximize().script === 'Hant' ? 'zh-tw' : 'zh-cn'
  if (locale.language === 'pt') return 'pt-br'
  return locale.language
}

/** Browser preferences in priority order, using the same language tags as the docs. */
export function preferredLanguages(): Language[] {
  const tags = navigator.languages.length ? navigator.languages : [navigator.language]
  return tags.map(match).filter(supported)
}
