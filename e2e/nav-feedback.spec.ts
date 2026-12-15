import { expect, test } from '@playwright/test'
import type { Locator, Page, Route } from '@playwright/test'

/* Navigation-feedback contract: clicking an internal link must produce
   immediate visible feedback — the anchor marks itself data-pending +
   aria-busy (and becomes pointer-events:none so repeats can't re-fire) and
   the top progress strip appears — all BEFORE the route response lands, and
   everything resets once the navigation commits, fails, or the user goes
   back. Client-side App Router navigations fetch an RSC payload for the
   target path (resourceType "fetch"); holding those requests open gives a
   deterministic pending window on throttled networks. Runs at both
   viewports; same-page hash anchors and modified/external clicks must not
   trigger the route-pending UI. */

const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

const HOLD_MS = 2500

/* Hold RSC navigations to `pathPattern`; plain GETs for other resources pass
   through so the initial page load is unaffected. */
function holdNav(page: Page, pathPattern: RegExp, mode: 'delay' | 'abort', hits: { n: number }) {
  return page.route(pathPattern, async (route: Route) => {
    const req = route.request()
    if (req.method() !== 'GET' || req.resourceType() !== 'fetch') return route.continue()
    hits.n += 1
    if (mode === 'abort') return route.abort()
    await new Promise((resolve) => setTimeout(resolve, HOLD_MS))
    return route.continue()
  })
}

async function waitHydrated(page: Page, selector: string) {
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel)
    return Boolean(el && Object.keys(el).some((k) => k.startsWith('__react')))
  }, selector)
}

/* Records whether the bar ever entered pending/completing — needed for
   routes whose RSC payload is already prefetch-cached, where the pending
   window can be a single frame. */
async function installBarObserver(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __navSeen: boolean }
    w.__navSeen = false
    new MutationObserver(() => {
      if (document.querySelector('.nav-progress[data-pending], .nav-progress[data-completing]'))
        w.__navSeen = true
    }).observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ['data-pending', 'data-completing'],
    })
  })
}

async function expectBarWasSeen(page: Page) {
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __navSeen: boolean }).__navSeen))
    .toBe(true)
}

async function clickLink(page: Page, link: Locator) {
  // Raw mouse click at the anchor's centre — mirrors a real user and avoids
  // Playwright's stability check (ScrollCraft transforms keep retrying it).
  const box = (await link.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

interface PendingSnapshot {
  pending: boolean
  ariaBusy: string | null
  pointerEvents: string
  barPending: boolean
  miniBar: boolean
}

async function snapshot(link: Locator): Promise<PendingSnapshot> {
  return link.evaluate((el) => ({
    pending: el.hasAttribute('data-pending'),
    ariaBusy: el.getAttribute('aria-busy'),
    pointerEvents: getComputedStyle(el).pointerEvents,
    barPending: Boolean(document.querySelector('.nav-progress[data-pending]')),
    /* The mini progress strip under the anchor — the ::after only exists
       while data-pending is set. */
    miniBar: getComputedStyle(el, '::after').backgroundImage.includes('gradient'),
  }))
}

for (const viewport of widths) {
  test.describe(`nav feedback @ ${viewport.width}px`, () => {
    test.use({ viewport })

    test('internal link: pending hint + progress bar before response, reset after commit', async ({
      page,
    }) => {
      const hits = { n: 0 }
      await holdNav(page, /pendaftaran\/status/, 'delay', hits)
      await page.goto('/')
      const link = page.locator('.site-footer a[href="/pendaftaran/status"]')
      await link.scrollIntoViewIfNeeded()
      await waitHydrated(page, '.site-footer a[href="/pendaftaran/status"]')

      await clickLink(page, link)

      // Feedback must be visible while the held RSC request is still open.
      await expect(async () => {
        const snap = await snapshot(link)
        expect(snap.pending).toBe(true)
        expect(snap.ariaBusy).toBe('true')
        expect(snap.pointerEvents).toBe('none')
        expect(snap.barPending).toBe(true)
        expect(snap.miniBar).toBe(true)
      }).toPass({ timeout: HOLD_MS })

      await page.waitForURL(/pendaftaran\/status/)
      // Reset on success: markers drop once the route commits.
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
      await expect(page.locator('input[id^="st-reg"]')).toHaveCount(1)
    })

    test('failed RSC fetch degrades to a full navigation — never a dead click', async ({ page }) => {
      const hits = { n: 0 }
      await holdNav(page, /pendaftaran\/status/, 'abort', hits)
      await page.goto('/')
      const link = page.locator('.site-footer a[href="/pendaftaran/status"]')
      await link.scrollIntoViewIfNeeded()
      await waitHydrated(page, '.site-footer a[href="/pendaftaran/status"]')

      await clickLink(page, link)
      // Next falls back to a document navigation when the RSC fetch fails —
      // the user still ends up on the target page, nothing stays pending.
      await page.waitForURL(/pendaftaran\/status/, { timeout: 15000 })
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
      await expect(link).not.toHaveAttribute('data-pending')
      await expect(page.locator('input[id^="st-reg"]')).toHaveCount(1)
    })

    test('back/forward after a completed navigation leaves no stuck pending', async ({ page }) => {
      await page.goto('/')
      const link = page.locator('.site-footer a[href="/pendaftaran/status"]')
      await link.scrollIntoViewIfNeeded()
      await waitHydrated(page, '.site-footer a[href="/pendaftaran/status"]')
      await clickLink(page, link)
      await page.waitForURL(/pendaftaran\/status/, { timeout: 15000 })
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
      await page.goBack()
      await page.waitForURL(/\/$/, { timeout: 15000 })
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
      await page.goForward()
      await page.waitForURL(/pendaftaran\/status/, { timeout: 15000 })
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
    })

    test('same-page hash anchors never trigger route-pending UI', async ({ page }) => {
      await page.goto('/')
      await waitHydrated(page, '.site-footer a[href="#kunjung"]')
      const link = page.locator('.site-footer a[href="#kunjung"]').first()
      await link.scrollIntoViewIfNeeded()
      await clickLink(page, link)
      await page.waitForTimeout(400)
      await expect(page).toHaveURL(/#kunjung/)
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
      await expect(link).not.toHaveAttribute('data-pending')
    })

    test('modified click (meta/cmd) does not mark pending on this page', async ({ page }) => {
      await page.goto('/')
      const link = page.locator('.site-footer a[href="/pendaftaran/status"]')
      await link.scrollIntoViewIfNeeded()
      await waitHydrated(page, '.site-footer a[href="/pendaftaran/status"]')
      // Cmd/Ctrl+click opens a new tab — current page must stay calm.
      await link.click({ modifiers: ['ControlOrMeta'] }).catch(() => {})
      await page.waitForTimeout(400)
      await expect(link).not.toHaveAttribute('data-pending')
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
      expect(page.url()).not.toMatch(/pendaftaran\/status/)
    })

    test('programmatic navigation (history.pushState / router.push path) shows the bar', async ({
      page,
    }) => {
      await page.goto('/')
      await waitHydrated(page, '.site-header a[href="/"]')
      await installBarObserver(page)

      // A router-level push — no anchor click at all. The history patch must
      // observe it and start the bar before the route commits.
      await page.evaluate(() => history.pushState({}, '', '/pendaftaran/status'))
      await page.waitForURL(/pendaftaran\/status/)
      await expectBarWasSeen(page)
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
    })

    test('search-param change (filter/pagination path) fires the bar', async ({ page }) => {
      await page.goto('/')
      await waitHydrated(page, '.site-footer a[href="/pendaftaran/status"]')
      await installBarObserver(page)
      await page.evaluate(() => history.pushState({}, '', '/?lihat=semua'))
      await page.waitForURL(/lihat=semua/)
      await expectBarWasSeen(page)
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
    })

    test('form submission drives the same bar while the action runs', async ({ page }) => {
      const hits = { n: 0 }
      await page.route('**/api/ppdb/status', async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        hits.n += 1
        await new Promise((r) => setTimeout(r, HOLD_MS))
        return route.continue()
      })
      await page.goto('/pendaftaran/status')
      await waitHydrated(page, 'form.status-lookup button[type="submit"]')
      await page.locator('input[id^="st-reg"]').fill('REG-DUMMY-001')
      await page.locator('input[id^="st-phone"]').fill('0812 0000 0000')
      const button = page.locator('form.status-lookup button[type="submit"]')

      // Retry past a possible pre-hydration native submit; assert atomically.
      await expect(async () => {
        if (await button.isEnabled()) await button.click({ timeout: 1000 }).catch(() => {})
        expect(await button.isDisabled()).toBe(true)
        await expect(page.locator('.nav-progress')).toHaveAttribute('data-pending', 'true')
      }).toPass({ timeout: 20000 })

      // The bar resolves once the action completes — nothing stays pending.
      await expect(button).toBeEnabled({ timeout: 15000 })
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-completing')
    })

    test('repeat clicks on the pending link fire no extra navigations; newest nav wins', async ({
      page,
    }) => {
      const hits = { n: 0 }
      await holdNav(page, /pendaftaran\/status/, 'delay', hits)
      await page.goto('/')
      const link = page.locator('.site-footer a[href="/pendaftaran/status"]')
      await link.scrollIntoViewIfNeeded()
      await waitHydrated(page, '.site-footer a[href="/pendaftaran/status"]')
      await page.waitForTimeout(800) // let any prefetch request land in hits first
      const baseline = hits.n

      await clickLink(page, link)
      await expect(async () => {
        expect(await link.evaluate((el) => el.hasAttribute('data-pending'))).toBe(true)
      }).toPass({ timeout: HOLD_MS })
      // pointer-events:none while pending — repeat presses are dead, no refire.
      const afterFirst = hits.n
      await clickLink(page, link).catch(() => {})
      await clickLink(page, link).catch(() => {})
      await page.waitForTimeout(300)
      expect(hits.n).toBe(afterFirst)
      expect(hits.n - baseline).toBeLessThanOrEqual(1)

      // A different destination is still usable — and it wins.
      const other = page.locator('.site-footer a[href="/pendaftaran/masuk"]')
      await clickLink(page, other)
      await page.waitForURL(/pendaftaran\/masuk/, { timeout: 15000 })
      await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
    })
  })
}

test.describe('nav feedback @ reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

  test('progress bar is a static strip (no animation) while pending', async ({ page }) => {
    const hits = { n: 0 }
    await holdNav(page, /pendaftaran\/status/, 'delay', hits)
    await page.goto('/')
    const link = page.locator('.site-footer a[href="/pendaftaran/status"]')
    await link.scrollIntoViewIfNeeded()
    await waitHydrated(page, '.site-footer a[href="/pendaftaran/status"]')

    await clickLink(page, link)
    await expect(page.locator('.nav-progress')).toHaveAttribute('data-pending', 'true', {
      timeout: HOLD_MS,
    })
    const style = await page.locator('.nav-progress').evaluate((el) => {
      const cs = getComputedStyle(el)
      return { animation: cs.animationName, opacity: cs.opacity }
    })
    expect(style.animation).toBe('none')
    expect(style.opacity).toBe('1') // static bar visible immediately — no ramp
    await page.waitForURL(/pendaftaran\/status/)
    await expect(page.locator('.nav-progress')).not.toHaveAttribute('data-pending')
  })
})
