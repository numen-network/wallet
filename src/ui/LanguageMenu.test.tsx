import { setupI18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LanguageMenu } from './LanguageMenu'

vi.mock('@/i18n/contributors', () => ({
  contributors: { 'zh-cn': ['1', '2'], 'zh-tw': ['3'], en: [] },
}))

afterEach(() => vi.unstubAllGlobals())

it('shows credits for the active language regardless of the search query', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const i18n = setupI18n({
    locale: 'zh-cn',
    messages: { 'zh-cn': {}, 'zh-tw': {}, en: {}, de: {} },
  })
  render(
    <I18nProvider i18n={i18n}>
      <LanguageMenu />
    </I18nProvider>,
  )
  fireEvent.click(screen.getByRole('button'))
  const names = () => screen.getAllByRole('listitem').map((item) => item.querySelector('bdi')!.textContent)
  expect(names()).toEqual(['1', '2'])
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zh-tw' } })
  expect(names()).toEqual(['1', '2'])
  act(() => i18n.activate('zh-tw'))
  expect(names()).toEqual(['3'])
  for (const locale of ['en', 'de']) {
    act(() => i18n.activate(locale))
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', 'translation-notice')
    expect(screen.getByRole('link')).toBeVisible()
  }
})
