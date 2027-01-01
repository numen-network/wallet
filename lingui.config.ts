import languages from './src/i18n/languages.json'

export default {
  locales: Object.keys(languages),
  sourceLocale: 'en',
  fallbackLocales: { default: 'en' },
  catalogs: [
    {
      path: 'src/i18n/catalog/{locale}',
      include: ['src'],
      exclude: ['src/**/*.test.*', 'src/i18n/catalog/**'],
    },
  ],
}
