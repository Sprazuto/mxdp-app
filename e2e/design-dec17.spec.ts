import { expect, test } from '@playwright/test'

/* Regression coverage for the owner's 2026-12-17 design corrections:
 *   1. hero cloud shadow path anchored to the cloud base (was a lavender
 *      band across the top of the cloud — the "cloud glitch")
 *   2. hero chip reads the CMS badge ("Masa Depan dimulai disini - Pacet, Kab. Bandung")
 *   3. profile photo beside the text on desktop widths, stacked on mobile —
 *      top-aligned and sticky, not vertically centered against the much
 *      taller copy column (the "photo in the middle, text on top" complaint)
 *   4. profile fact cards actually reveal — data-sc-stagger alone is never
 *      observed, so without data-sc-in the cards stayed opacity:0
 *   5. locator map under the photo in the left column (Leaflet + OSM tiles,
 *      already CSP-allowed; no scroll trapping, Maps link as fallback)
 *   6. "Jadwalkan Kunjungan" tab keeps icon+text optically centered
 *   7. #kunjung column is sticky inside its section on desktop
 *   8. footer phone split into separate tel: links per contact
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
        hasCMS ? /Masa Depan dimulai disini - Pacet, Kab\. Bandung/ : /\S+/,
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

    test('profile photo leads the left column, all copy on the right', async ({ page }) => {
      await page.goto('/')
      // the profile section is CMS-gated; absent on the fallback build
      test.skip(
        (await page.locator('.profile-grid').count()) === 0,
        'profile section is CMS-gated and not rendered on the fallback build',
      )
      const metrics = await page.evaluate(() => {
        const grid = document.querySelector('.profile-grid')!
        const mediaEl = document.querySelector<HTMLElement>('.profile-media')!
        const figEl = document.querySelector<HTMLElement>('.profile-photo')!
        const stack = document.querySelector<HTMLElement>('#profil .sc-stack')!
        // measure at the row's natural start, before the sticky offset can
        // pull the media column down alongside the taller copy column
        scrollTo({ top: grid.getBoundingClientRect().top + scrollY - 120, behavior: 'instant' })
        const fig = figEl.getBoundingClientRect()
        const media = mediaEl.getBoundingClientRect()
        const stackBox = stack.getBoundingClientRect()
        const map = document.querySelector<HTMLElement>('.profile-map')?.getBoundingClientRect()
        const mapLink = document.querySelector<HTMLAnchorElement>('.profile-map__link')?.href ?? null
        const content = [
          ...stack.querySelectorAll<HTMLElement>('.sc-label, h2, .sc-body, .profile-facts'),
        ].map((el) => {
          const r = el.getBoundingClientRect()
          return { name: el.tagName + '.' + el.className, left: r.left, right: r.right }
        })
        return {
          cols: getComputedStyle(grid).gridTemplateColumns,
          position: getComputedStyle(mediaEl).position,
          fig: { top: fig.top, left: fig.left, right: fig.right, bottom: fig.bottom },
          media: { left: media.left, right: media.right },
          stack: { top: stackBox.top, left: stackBox.left },
          map: map ? { top: map.top, left: map.left, right: map.right } : null,
          mapLink,
          content,
        }
      })
      expect(metrics.cols.trim().split(' ').length).toBe(2)
      // photo occupies the left column, top-aligned with the copy — not
      // vertically centered against the much taller text column
      expect(metrics.fig.right).toBeLessThanOrEqual(metrics.stack.left + 1)
      expect(Math.abs(metrics.fig.top - metrics.stack.top)).toBeLessThan(40)
      expect(metrics.position).toBe('sticky')
      // every real copy block (label, heading, body, facts) sits in the
      // right column — nothing profile-related above or beside the photo
      expect(metrics.content.length).toBeGreaterThanOrEqual(4)
      for (const c of metrics.content) {
        expect(c.left).toBeGreaterThanOrEqual(metrics.fig.right - 1)
      }
      // map sits in the same left column, directly under the photo, with a
      // working Google Maps link as its non-JS fallback
      expect(metrics.map).not.toBeNull()
      expect(metrics.map!.top).toBeGreaterThanOrEqual(metrics.fig.bottom - 1)
      expect(metrics.map!.right).toBeLessThanOrEqual(metrics.stack.left + 1)
      expect(Math.abs(metrics.map!.left - metrics.fig.left)).toBeLessThan(40)
      expect(metrics.mapLink).toMatch(/^https:\/\/maps\.google\.com\//)

      // and it stays beside the copy while the tall facts column scrolls
      const pin = await page.evaluate(() => {
        const grid = document.querySelector('.profile-grid')!
        const mediaEl = document.querySelector<HTMLElement>('.profile-media')!
        const box = grid.getBoundingClientRect()
        const gridAbsTop = box.top + scrollY
        const tops: number[] = []
        for (const frac of [0.3, 0.5, 0.7]) {
          scrollTo({ top: gridAbsTop + box.height * frac - 100, behavior: 'instant' })
          tops.push(mediaEl.getBoundingClientRect().top)
        }
        return { tops, stickyTop: parseFloat(getComputedStyle(mediaEl).top) }
      })
      expect(pin.tops.some((t) => t <= pin.stickyTop + 40)).toBe(true)
    })

    test('profile fact cards reveal through the real scroll pipeline', async ({ page }) => {
      await page.goto('/')
      test.skip(
        (await page.locator('.profile-facts').count()) === 0,
        'profile section is CMS-gated and not rendered on the fallback build',
      )
      // no forced styles: ScrollCraft's IntersectionObserver must grant
      // .sc-in once the facts actually enter the viewport — keep re-centering
      // (real scrolls only) until every card is visible
      await page.waitForFunction(
        () => {
          document
            .querySelector('.profile-facts')
            ?.scrollIntoView({ block: 'center' })
          const cards = [...document.querySelectorAll<HTMLElement>('.profile-facts li')]
          return (
            cards.length > 0 &&
            cards.every((li) => getComputedStyle(li).opacity === '1')
          )
        },
        undefined,
        { polling: 250, timeout: 15_000 },
      )
      const cards = await page.locator('.profile-facts li').all()
      for (const card of cards) {
        await expect(card).toBeVisible()
      }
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
      const metrics = await page.evaluate(() => {
        const grid = document.querySelector('.profile-grid')!
        const fig = document.querySelector('.profile-photo')!.getBoundingClientRect()
        const stack = document.querySelector('#profil .sc-stack')!.getBoundingClientRect()
        const map = document.querySelector<HTMLElement>('.profile-map')?.getBoundingClientRect()
        return {
          cols: getComputedStyle(grid).gridTemplateColumns,
          figRight: fig.right,
          figTop: fig.top,
          figBottom: fig.bottom,
          stackLeft: stack.left,
          stackTop: stack.top,
          map: map ? { top: map.top, right: map.right } : null,
        }
      })
      expect(metrics.cols.trim().split(' ').length).toBe(2)
      expect(metrics.figRight).toBeLessThanOrEqual(metrics.stackLeft + 1)
      // top-aligned, not floating at the vertical middle of the copy column
      expect(Math.abs(metrics.figTop - metrics.stackTop)).toBeLessThan(40)
      // map keeps the left column under the photo, left of the copy
      expect(metrics.map).not.toBeNull()
      expect(metrics.map!.top).toBeGreaterThanOrEqual(metrics.figBottom - 1)
      expect(metrics.map!.right).toBeLessThanOrEqual(metrics.stackLeft + 1)
    })
  })

  test.describe('@768', () => {
    test.use({ viewport: { width: 768, height: 900 }, reducedMotion: 'reduce' })

    test('tablet portrait: photo stacks above the copy', async ({ page }) => {
      await page.goto('/')
      test.skip(
        (await page.locator('.profile-grid').count()) === 0,
        'profile section is CMS-gated and not rendered on the fallback build',
      )
      const metrics = await page.evaluate(() => {
        const grid = document.querySelector('.profile-grid')!
        const figEl = document.querySelector<HTMLElement>('.profile-photo')!
        grid.scrollIntoView({ block: 'start' })
        const fig = figEl.getBoundingClientRect()
        const stack = document.querySelector('#profil .sc-stack')!.getBoundingClientRect()
        const map = document.querySelector<HTMLElement>('.profile-map')?.getBoundingClientRect()
        return {
          cols: getComputedStyle(grid).gridTemplateColumns,
          position: getComputedStyle(figEl).position,
          fig: { top: fig.top, bottom: fig.bottom, width: fig.width },
          stackTop: stack.top,
          gridWidth: grid.getBoundingClientRect().width,
          map: map ? { top: map.top, bottom: map.bottom } : null,
        }
      })
      expect(metrics.cols.trim().split(' ').length).toBe(1)
      expect(metrics.position).toBe('static')
      // photo is the first full-width row; the copy follows below it
      expect(metrics.fig.top).toBeLessThan(metrics.stackTop)
      expect(metrics.fig.bottom).toBeLessThanOrEqual(metrics.stackTop + 1)
      expect(metrics.fig.width).toBeGreaterThan(metrics.gridWidth * 0.9)
      // stacked order on narrow widths: photo, then map, then copy
      expect(metrics.map).not.toBeNull()
      expect(metrics.map!.top).toBeGreaterThanOrEqual(metrics.fig.bottom - 1)
      expect(metrics.map!.bottom).toBeLessThanOrEqual(metrics.stackTop + 1)
    })
  })

  test.describe('@390', () => {
    test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })

    test('mobile: no sticky, no overflow, form fully reachable', async ({ page }) => {
      await page.goto('/')
      const metrics = await page.evaluate(() => {
        const col = document.querySelector<HTMLElement>('.admissions-form-col')!
        const grid = document.querySelector('.profile-grid')
        const figEl = document.querySelector<HTMLElement>('.profile-photo')
        const stack = document.querySelector<HTMLElement>('#profil .sc-stack')
        const fig = figEl?.getBoundingClientRect()
        const stackBox = stack?.getBoundingClientRect()
        const map = document.querySelector<HTMLElement>('.profile-map')?.getBoundingClientRect()
        return {
          position: getComputedStyle(col).position,
          scrollW: document.documentElement.scrollWidth,
          docW: document.documentElement.clientWidth,
          profCols: grid ? getComputedStyle(grid).gridTemplateColumns : null,
          profPosition: figEl ? getComputedStyle(figEl).position : null,
          figAboveStack:
            fig && stackBox ? fig.top < stackBox.top && fig.bottom <= stackBox.top + 1 : null,
          mapBetween:
            fig && stackBox && map
              ? map.top >= fig.bottom - 1 && map.bottom <= stackBox.top + 1
              : null,
        }
      })
      expect(metrics.position).toBe('static')
      expect(metrics.scrollW).toBeLessThanOrEqual(metrics.docW)
      if (metrics.profCols !== null) {
        expect(metrics.profCols.trim().split(' ').length).toBe(1)
        // stacked rows keep DOM order: photo, then map, then copy — nothing pinned
        expect(metrics.profPosition).toBe('static')
        expect(metrics.figAboveStack).toBe(true)
        expect(metrics.mapBetween).toBe(true)
      }

      // every field + the submit button must be reachable by plain scrolling
      const submit = page.locator('#kunjung button[type="submit"]')
      await submit.scrollIntoViewIfNeeded()
      await expect(submit).toBeInViewport()
    })
  })

  /* Evidence captures for the profile layout at the widths the owner
     reported; attached to the Playwright report, no pixel baselines — the
     section is CMS-gated and absent on fallback builds. */
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 800 },
    { width: 768, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test.describe(`profile capture @${viewport.width}`, () => {
      test.use({ viewport, reducedMotion: 'reduce' })

      test('profile section screenshot', async ({ page }, testInfo) => {
        await page.goto('/')
        test.skip(
          (await page.locator('#profil').count()) === 0,
          'profile section is CMS-gated and not rendered on the fallback build',
        )
        // the capture documents layout, not the fade-in: force the revealed
        // state (same override the ≤860px degrade sheet ships) so the shot
        // does not hinge on ScrollCraft's engine-mount timing
        await page.addStyleTag({
          content:
            '[data-sc-in],[data-sc-stagger]>*{opacity:1 !important;transform:none !important}',
        })
        await page.evaluate(() => {
          document.querySelector('.profile-grid')?.scrollIntoView({ block: 'center' })
          return document.fonts.ready
        })
        // give the Leaflet map a moment to paint its tiles — the container
        // mounts on the client after hydration, so tile <img>s arrive async;
        // offline runs still capture the framed map + marker
        await page
          .waitForFunction(
            () => {
              const tile = document.querySelector<HTMLImageElement>('.leaflet-tile')
              return !!tile && tile.complete && tile.naturalWidth > 0
            },
            undefined,
            { timeout: 8000 },
          )
          .catch(() => {})
        await testInfo.attach(`profile-${viewport.width}.png`, {
          body: await page.locator('#profil').screenshot(),
          contentType: 'image/png',
        })
      })
    })
  }
})
