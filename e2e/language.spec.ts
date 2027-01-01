import { expect, test } from '@playwright/test'
import languages from '../src/i18n/languages.json' with { type: 'json' }

test.use({ locale: 'zh-HK' })

test('aligns the language heading, search and close button in one row', async ({ page }) => {
  await page.goto('/')
  await page.locator('header button[data-language]').click()
  const menu = page.locator('#language-menu')
  const heading = menu.getByRole('heading')
  await expect(menu).toHaveCSS('width', '600px')
  await expect(heading).toBeVisible()
  await expect(menu.getByRole('group')).toHaveCSS('width', '240px')
  const aligned = await heading.evaluate((title) => {
    const controls = Array.from(title.parentElement!.children)
    const centers = controls.map((el) => {
      const rect = el.getBoundingClientRect()
      return rect.y + rect.height / 2
    })
    return centers.length === 3 && Math.max(...centers) - Math.min(...centers) < 1
  })
  expect(aligned).toBe(true)
})

test('switches languages in place and remembers the explicit choice', async ({ page }) => {
  await page.goto('/')
  const menu = page.locator('header button[data-language]')
  await expect(menu).toHaveAttribute('data-language', 'zh-tw')
  await expect(menu).toHaveAccessibleName(new RegExp(languages['zh-tw']))
  await expect(menu).toHaveAttribute('data-variant', 'pill')
  expect(await page.evaluate(() => localStorage.getItem('numen-wallet-locale'))).toBeNull()
  const banner = page.getByRole('banner')
  const nextTab = banner.getByRole('tab', { selected: false }).first()
  const panel = await nextTab.getAttribute('aria-controls')
  await nextTab.click()
  await menu.click()
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await expect(page.locator('.lang-item')).toHaveCount(25)
  await search.fill('ar')
  await search.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(banner.getByRole('tab', { selected: true })).toHaveAttribute('aria-controls', panel!)
  await expect(page.locator('header a[href*="docs.numen-network.org"]')).toHaveAttribute(
    'href',
    'https://docs.numen-network.org/ar/',
  )
  await page.reload()
  await expect(menu).toHaveAttribute('data-language', 'ar')
  await expect(menu).toHaveAccessibleName(new RegExp(languages.ar))
  await menu.click()
  await search.fill('portugues')
  await expect(page.locator('.lang-item')).toHaveAttribute('data-value', 'pt-br')
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await search.press('Escape')
  await expect(search).toBeHidden()
  await expect(menu).toBeFocused()
})

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('switches the language grid and its keyboard navigation at 608px', async ({ page }) => {
    await page.goto('/')
    await page.locator('header button[data-language]').tap()
    const heading = page.locator('#language-menu').getByRole('heading')
    const items = page.locator('.lang-item')
    for (const [width, columns] of [
      [608, 3],
      [607, 2],
    ] as const) {
      await page.setViewportSize({ width, height: 844 })
      await expect(heading).toHaveCSS('position', columns === 3 ? 'static' : 'absolute')
      await items.first().focus()
      await page.keyboard.press('ArrowDown')
      await expect(items.nth(columns)).toBeFocused()
    }
  })

  test('keeps the language menu on screen without opening the keyboard', async ({ page }) => {
    await page.goto('/')
    const menu = page.locator('header button[data-language]')
    await menu.tap()
    const search = page.getByRole('searchbox')
    await expect(search).not.toBeFocused()
    await expect(page.locator('.lang-item')).toHaveCount(25)
    const feedback = page.locator('#language-menu').getByRole('link')
    await expect(feedback).toHaveAttribute('href', 'https://github.com/numen-network/wallet/issues/new')
    await expect(feedback).toBeInViewport({ ratio: 1 })
    await feedback.tap({ trial: true })
    const positions = () => Promise.all([search.boundingBox(), feedback.boundingBox()])
    const before = await positions()
    const last = page.locator('.lang-item').last()
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport({ ratio: 1 })
    expect(await positions()).toEqual(before)
    expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([
      390, 390,
    ])
    await page.locator('.lang-item[data-value="ur"]').tap()
    await expect(menu).toHaveAttribute('data-language', 'ur')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })

  test('keeps wrapped language names and subtitles inside each button', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.addInitScript(() => localStorage.setItem('numen-wallet-locale', 'id'))
    await page.goto('/')
    await page.locator('header button[data-language="id"]').tap()
    const languages = page.locator('.lang-item')
    await expect(languages).toHaveCount(25)
    await page.evaluate(() => document.fonts.ready)
    const overflow = await languages.evaluateAll((items) =>
      items
        .filter(
          (item) => item.scrollWidth > item.clientWidth || item.scrollHeight > item.clientHeight,
        )
        .map((item) => item.getAttribute('data-value')),
    )
    expect(overflow).toEqual([])
  })
})
