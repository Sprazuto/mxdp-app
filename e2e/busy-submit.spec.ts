import { expect, test } from '@playwright/test'
import type { Locator, Page, Route } from '@playwright/test'

/* Busy-state contract: every action button disables itself (which also
   blocks Enter-key implicit submission) and marks aria-busy for the whole
   in-flight window — a second click can never double-fire. Each spec holds
   the real request open with a route delay, asserts the disabled/busy
   state, then releases it. Runs at both supported viewports and without
   Supabase env — pending UI is a client concern that never depends on the
   action result.

   Buttons are located by `button[type="submit"]` inside their form because
   the accessible name intentionally swaps to the progress label while busy.
   Clicks/keys go through a retry loop that only acts while the button is
   still enabled: server-action forms are progressively enhanced, so a press
   landing before hydration can fire a native POST and reload the page — the
   loop waits out the reload and replays until the client-side busy state is
   observed. The single-flight assertion then counts requests made AFTER
   busy: while disabled, nothing new may leave the page. */

const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

const HOLD_MS = 2500

function holdPost(page: Page, urlPattern: string, requestCount: { n: number }) {
  return page.route(urlPattern, async (route: Route) => {
    if (route.request().method() !== 'POST') return route.continue()
    requestCount.n += 1
    // Keep the server round-trip open long enough to observe pending UI.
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

interface BusySnapshot {
  disabled: boolean
  ariaBusy: string | null
  text: string
}

async function snapshot(button: Locator): Promise<BusySnapshot> {
  return button.evaluate((el) => ({
    disabled: (el as HTMLButtonElement).disabled,
    ariaBusy: el.getAttribute('aria-busy'),
    text: (el.textContent ?? '').trim(),
  }))
}

/* Clicks until the client-side busy state is observed, capturing the whole
   state atomically — sequential expects can straddle the moment the held
   request resolves and the button flips back to enabled. Retries are safe:
   a click only fires while enabled, and once the real submit lands the
   button stays disabled for the whole held window. */
async function fireUntilBusy(button: Locator): Promise<BusySnapshot> {
  let snap: BusySnapshot | undefined
  await expect(async () => {
    if (await button.isEnabled()) {
      await button.click({ timeout: 1000 }).catch(() => {})
    }
    const s = await snapshot(button)
    expect(s.disabled).toBe(true)
    snap = s
  }).toPass({ timeout: 20000 })
  return snap!
}

function expectBusySnapshot(snap: BusySnapshot, progressText: RegExp) {
  expect(snap.disabled).toBe(true)
  expect(snap.ariaBusy).toBe('true')
  expect(snap.text).toMatch(progressText)
}

for (const viewport of widths) {
  test.describe(`busy submit @ ${viewport.width}px`, () => {
    test.use({ viewport })

    test('parent login: Masuk disables + shows Memeriksa… while the action runs', async ({
      page,
    }) => {
      const hits = { n: 0 }
      await holdPost(page, '**/pendaftaran/masuk', hits)
      await page.goto('/pendaftaran/masuk')
      await waitHydrated(page, 'form.adm-login__form button[type="submit"]')
      await page.locator('#parent-email').fill('orangtua.dummy@example.com')
      await page.locator('#parent-password').fill('dummy-password-1')
      const button = page.locator('form.adm-login__form button[type="submit"]')

      const snap = await fireUntilBusy(button)
      expectBusySnapshot(snap, /Memeriksa…/)
      const inFlight = hits.n
      expect(inFlight).toBeGreaterThanOrEqual(1)
      // A second attempt while disabled cannot reach the server.
      await button.click({ force: true }).catch(() => {})
      await page.waitForTimeout(400)
      expect(hits.n).toBe(inFlight)
      // After the (unconfigured) action resolves, the button is usable again.
      await expect(button).toBeEnabled({ timeout: 15000 })
      await expect(button).not.toHaveAttribute('aria-busy', 'true')
    })

    test('PPDB status lookup: Cek Status disables + shows Memeriksa… while fetching', async ({
      page,
    }) => {
      const hits = { n: 0 }
      await holdPost(page, '**/api/ppdb/status', hits)
      await page.goto('/pendaftaran/status')
      await waitHydrated(page, 'form.status-lookup button[type="submit"]')
      await page.locator('input[id^="st-reg"]').fill('REG-DUMMY-001')
      await page.locator('input[id^="st-phone"]').fill('0812 0000 0000')
      const button = page.locator('form.status-lookup button[type="submit"]')

      const snap = await fireUntilBusy(button)
      expectBusySnapshot(snap, /Memeriksa…/)
      const inFlight = hits.n
      expect(inFlight).toBeGreaterThanOrEqual(1)
      await button.click({ force: true }).catch(() => {})
      await page.waitForTimeout(400)
      expect(hits.n).toBe(inFlight)
      await expect(button).toBeEnabled({ timeout: 15000 })
      await expect(button).not.toHaveAttribute('aria-busy', 'true')
    })

    test('admin login: Masuk disables + shows Memeriksa… while the action runs', async ({
      page,
    }) => {
      const hits = { n: 0 }
      await holdPost(page, '**/admin/login', hits)
      await page.goto('/admin/login')
      await waitHydrated(page, 'form.adm-login__form button[type="submit"]')
      await page.locator('#admin-email').fill('admin@example.id')
      await page.locator('#admin-password').fill('dummy-password-1')
      const button = page.locator('form.adm-login__form button[type="submit"]')

      const snap = await fireUntilBusy(button)
      expectBusySnapshot(snap, /Memeriksa…/)
      const inFlight = hits.n
      expect(inFlight).toBeGreaterThanOrEqual(1)
      await button.click({ force: true }).catch(() => {})
      await page.waitForTimeout(400)
      expect(hits.n).toBe(inFlight)
      await expect(button).toBeEnabled({ timeout: 15000 })
      await expect(button).not.toHaveAttribute('aria-busy', 'true')
    })

    test('Enter-key submit is also blocked while a submission is in flight', async ({
      page,
    }) => {
      const hits = { n: 0 }
      await holdPost(page, '**/api/ppdb/status', hits)
      await page.goto('/pendaftaran/status')
      await waitHydrated(page, 'form.status-lookup button[type="submit"]')
      await page.locator('input[id^="st-reg"]').fill('REG-DUMMY-001')
      const phone = page.locator('input[id^="st-phone"]')
      await phone.fill('0812 0000 0000')
      const button = page.locator('form.status-lookup button[type="submit"]')

      // Submit via Enter inside a field — the same guard must hold. The
      // retry replays a press lost to a pre-hydration native form submit.
      let snap: BusySnapshot | undefined
      await expect(async () => {
        if (await button.isEnabled()) await phone.press('Enter')
        const s = await snapshot(button)
        expect(s.disabled).toBe(true)
        snap = s
      }).toPass({ timeout: 20000 })
      expectBusySnapshot(snap!, /Memeriksa…/)
      const inFlight = hits.n

      await phone.press('Enter')
      await page.locator('input[id^="st-reg"]').press('Enter')
      await page.waitForTimeout(400)
      expect(hits.n).toBe(inFlight)
      await expect(button).toBeEnabled({ timeout: 15000 })
    })
  })
}
