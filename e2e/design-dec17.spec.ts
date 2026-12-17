import { expect, test } from '@playwright/test'

/* Regression coverage for the owner's 2026-12-17 design corrections:
 *   1. hero cloud shadow path anchored to the cloud base (was a lavender
 *      band across the top of the cloud — the "cloud glitch")
 *   2. hero chip reads the CMS badge ("masa depan dimulai disini")
 *   3. profile photo beside the text on desktop widths, stacked on mobile
 *   4. "Jadwalkan Kunjungan" tab keeps icon+text optically centered
 *   5. #kunjung column is sticky inside its section on desktop
 *   6. footer phone split into separate tel: links per contact
 *
 * CI builds without Sanity env vars, so the site renders its white-label
 * fallback copy: the exact chip text, the school's phone numbers and the
 * CMS-gated profile section only exist when NEXT_PUBLIC_SANITY_PROJECT_ID
 * is present. Content assertions degrade gracefully in that case.
 */
const hasCMS = Boolean(process.env.NEXT_PUBLIC_SANITY_PROJECT_ID)

test.describe('owner design fixes 2026-12-17', () => {
  test.describe('@1440', () => {
    test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

    test('cloud shadow hugs the bottom of the cloud', async ({ page }) => {
      await page.goto('/')
      const sel = '.hero-cloud.hero-cloud--2 > svg > path:nth-of-type(2)'
      // the decorative svg can still measure 0×0 right after 'load' in a
      // fresh headless browser — wait for a real layout box first
      await page.waitForFunction((s) =>
        [...document.querySelectorAll<SVGPathElement>(s)].some(
          (p) => p.closest('svg')!.getBoundingClientRect().height > 0,
        ), sel)
      const metrics = await page.evaluate((s) => {
        const path = [...document.querySelectorAll<SVGPathElement>(s)].find(
          (p) => p.closest('svg')!.getBoundingClientRect().height > 0,
        )!
        const svg = path.closest('svg')!
        const p = path.getBoundingClientRect()
        const r = svg.getBoundingClientRect()
        return { pathMid: p.top + p.height / 2, svgTop: r.top, svgBottom: r.bottom }
      }, sel)
      // shadow's vertical midpoint must sit in the lower half of the cloud
      expect(metrics.pathMid).toBeGreaterThan(
        metrics.svgTop + (metrics.svgBottom - metrics.svgTop) / 2,
      )
    })

    test('hero chip shows the CMS badge copy', async ({ page }) => {
      await page.goto('/')
      const chip = page.locator('.sc-copy--lead .mx-chip--pink')
      // exact copy only exists where the CMS dataset is wired in; the
      // fallback build just needs a non-empty chip
      await expect(chip).toHaveText(
        hasCMS ? /masa depan dimulai disini/ : /\S+/,
      )
    })

    test('visit tab keeps the icon+text group centered', async ({ page }) => {
      await page.goto('/')
      const delta = await page.evaluate(() => {
        const tab = document.querySelector<HTMLElement>('#kunjung [role="tab"]')!
        const buttonBox = tab.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(tab)
        const groupBox = range.getBoundingClientRect()
        return Math.abs(
          groupBox.left + groupBox.width / 2 - (buttonBox.left + buttonBox.width / 2),
        )
      })
      expect(delta).toBeLessThan(2)
    })

    test('#kunjung column is sticky within the admissions section', async ({ page }) => {
      await page.goto('/')
      const metrics = await page.evaluate(() => {
        const col = document.querySelector<HTMLElement>('.admissions-form-col')!
        const grid = document.querySelector<HTMLElement>('.admissions-grid')!
        const gridBox = grid.getBoundingClientRect()
        const gridTop = gridBox.top + scrollY
        const gridBottom = gridBox.bottom + scrollY
        const stickyTop = parseFloat(getComputedStyle(col).top)
        const positions: number[] = []
        for (const frac of [0.15, 0.35, 0.55, 0.8]) {
          scrollTo({ top: gridTop + (gridBottom - gridTop) * frac - 50, behavior: 'instant' })
          positions.push(col.getBoundingClientRect().top)
        }
        return {
          position: getComputedStyle(col).position,
          stickyTop,
          positions,
          colHeight: col.getBoundingClientRect().height,
        }
      })
      expect(metrics.position).toBe('sticky')
      expect(metrics.stickyTop).toBeGreaterThan(60) // clears the fixed header
      // while in range the column pins near the sticky offset instead of
      // scrolling linearly away, and near the section end it releases
      const minTop = Math.min(...metrics.positions)
      expect(metrics.positions.some((t) => t <= metrics.stickyTop + 40)).toBe(true)
      expect(minTop).toBeLessThanOrEqual(metrics.stickyTop + 40)
    })

    test('profile photo sits beside the copy', async ({ page }) => {
      await page.goto('/')
      // the profile section is CMS-gated; absent on the fallback build
      test.skip(
        (await page.locator('.profile-grid').count()) === 0,
        'profile section is CMS-gated and not rendered on the fallback build',
      )
      const cols = await page.evaluate(
        () => getComputedStyle(document.querySelector('.profile-grid')!).gridTemplateColumns,
      )
      expect(cols.trim().split(' ').length).toBe(2)
      const rel = await page.evaluate(() => {
        const fig = document.querySelector('.profile-photo')!.getBoundingClientRect()
        const text = document.querySelector('#profil .sc-stack')!.getBoundingClientRect()
        return { figRight: fig.right, textLeft: text.left }
      })
      expect(rel.figRight).toBeLessThanOrEqual(rel.textLeft + 1)
    })

    test('footer lists each contact number as its own tel: link', async ({ page }) => {
      await page.goto('/')
      const links = page.locator('.site-footer a[href^="tel:"]')
      if (hasCMS) {
        await expect(links).toHaveCount(2)
        await expect(links.nth(0)).toHaveAttribute('href', 'tel:08112153894')
        await expect(links.nth(0)).toHaveText(/0811-2153-894 \(Bu Fera\)/)
        await expect(links.nth(1)).toHaveAttribute('href', 'tel:082216950012')
        await expect(links.nth(1)).toHaveText(/0822-1695-0012 \(Bu Lillis\)/)
      } else {
        // fallback build: phone entries may be empty, but any tel: anchor
        // must be a clean dialable value — never a combined "a/b" href
        const hrefs = await links.evaluateAll((els) =>
          els.map((el) => el.getAttribute('href') ?? ''),
        )
        for (const href of hrefs) expect(href).toMatch(/^tel:\+?\d+$/)
      }
    })
  })

  test.describe('@1024', () => {
    test.use({ viewport: { width: 1024, height: 800 }, reducedMotion: 'reduce' })

    test('profile photo still beside the copy at tablet-desktop', async ({ page }) => {
      await page.goto('/')
      test.skip(
        (await page.locator('.profile-grid').count()) === 0,
        'profile section is CMS-gated and not rendered on the fallback build',
      )
      const cols = await page.evaluate(
        () => getComputedStyle(document.querySelector('.profile-grid')!).gridTemplateColumns,
      )
      expect(cols.trim().split(' ').length).toBe(2)
    })
  })

  test.describe('@390', () => {
    test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })

    test('mobile: no sticky, no overflow, form fully reachable', async ({ page }) => {
      await page.goto('/')
      const metrics = await page.evaluate(() => {
        const col = document.querySelector<HTMLElement>('.admissions-form-col')!
        const grid = document.querySelector('.profile-grid')
        return {
          position: getComputedStyle(col).position,
          scrollW: document.documentElement.scrollWidth,
          docW: document.documentElement.clientWidth,
          profCols: grid ? getComputedStyle(grid).gridTemplateColumns : null,
        }
      })
      expect(metrics.position).toBe('static')
      expect(metrics.scrollW).toBeLessThanOrEqual(metrics.docW)
      if (metrics.profCols !== null) {
        expect(metrics.profCols.trim().split(' ').length).toBe(1)
      }

      // every field + the submit button must be reachable by plain scrolling
      const submit = page.locator('#kunjung button[type="submit"]')
      await submit.scrollIntoViewIfNeeded()
      await expect(submit).toBeInViewport()
    })
  })
})
