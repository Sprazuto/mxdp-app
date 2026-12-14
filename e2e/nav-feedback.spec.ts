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
}

async function snapshot(link: Locator): Promise<PendingSnapshot> {
  return link.evaluate((el) => ({
    pending: el.hasAttribute('data-pending'),
    ariaBusy: el.getAttribute('aria-busy'),
    pointerEvents: getComputedStyle(el).pointerEvents,
    barPending: Boolean(document.querySelector('.nav-progress[data-pending]')),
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
  })
}
