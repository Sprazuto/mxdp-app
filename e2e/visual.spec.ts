import { expect, test } from '@playwright/test'

const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

for (const viewport of widths) {
  test.describe(`visual @ ${viewport.width}px`, () => {
    test.use({ viewport, reducedMotion: 'reduce' })

    test('site header snapshot', async ({ page }) => {
      await page.goto('/')
      await page.evaluate(() => document.fonts.ready)
      await expect(page.locator('.site-header')).toHaveScreenshot(
        `site-header-${viewport.width}.png`,
      )
    })

    test('admission form card snapshot', async ({ page }) => {
      await page.goto('/')
      const card = page.locator('.form-card')
      // ScrollCraft's reveal observer ignores the bottom 12% of the viewport
      // (rootMargin '0px 0px -12%'), so center the card — a minimal
      // scrollIntoView can leave it inside that dead zone.
      await page.evaluate(() => document.fonts.ready)
      // Wait until the reveal-on-scroll wrapper is fully settled: on desktop
      // the engine adds .sc-in via IntersectionObserver; below 860px it never
      // mounts and the degrade stylesheet renders [data-sc-in] visible.
      // The engine loads lazily and its pinned tracks can shift layout after
      // the first scroll, so re-center on every poll until the reveal lands.
      await page.waitForFunction(() => {
        const card = document.querySelector('.form-card')
        card?.scrollIntoView({ block: 'center' })
        const el = card?.closest('[data-sc-in]')
        return el ? getComputedStyle(el).opacity === '1' : false
      }, undefined, { polling: 250 })
      await card.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await expect(card).toHaveScreenshot(`form-card-${viewport.width}.png`)
    })
  })
}
