import languages from './languages.json'
import type { Language } from './languages'

/** Translation credits for each language, in display order. */
export const contributors: Partial<Record<Language, readonly string[]>> = Object.fromEntries(
  Object.keys(languages).map((code) => [code, ['Gemini 4 Neon']]),
)
