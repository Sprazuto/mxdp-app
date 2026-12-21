import { expect, test } from '@playwright/test'

/* PWA foundation: manifest link + content, service worker script headers,
   registration, offline fallback and the no-cache contract on protected
   surfaces. Runs against `next start` (prod build), so the SW registers
   exactly as it will live. */

const HEX = /^#[0-9a-fA-F]{6}$/

test('manifest is linked and installable-grade', async ({ page, request }) => {
  await page.goto('/')
  const link = page.locator('head link[rel="manifest"]')
  await expect(link).toHaveCount(1)

  const href = await link.getAttribute('href')
  expect(href).toMatch(/^\/manifest\.webmanifest/)

  const res = await request.get(href!)
  expect(res.status()).toBe(200)
  const manifest = await res.json()

  expect(typeof manifest.name).toBe('string')
  expect(manifest.name.length).toBeGreaterThan(0)
  expect(typeof manifest.short_name).toBe('string')
  expect(manifest.short_name.length).toBeGreaterThan(0)
  expect(manifest.start_url).toBe('/')
  expect(manifest.scope).toBe('/')
  expect(manifest.display).toBe('standalone')
  expect(manifest.theme_color).toMatch(HEX)
  expect(manifest.background_color).toBe('#fbf7f1')
  expect(manifest.lang).toBe('id')

  const icons = manifest.icons as { src: string; sizes: string; purpose?: string }[]
  const has = (sizes: string, purpose?: string) =>
    icons.some(
      (i) =>
        i.sizes === sizes &&
        (purpose === undefined ? !i.purpose || i.purpose === 'any' : i.purpose === purpose),
    )
  /* Chrome installability: at least one 192 and one 512 any-purpose icon. */
  expect(has('192x192')).toBe(true)
  expect(has('512x512')).toBe(true)
  expect(has('512x512', 'maskable')).toBe(true)
})

test('apple + theme meta present', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.locator('head meta[name="theme-color"]'),
  ).toHaveAttribute('content', '#fbf7f1')
  await expect(
    page.locator('head meta[name="mobile-web-app-capable"]'),
  ).toHaveAttribute('content', 'yes')
  await expect(page.locator('head link[rel="apple-touch-icon"]')).toHaveCount(1)
})

test('sw.js served as a revalidating root-scope worker', async ({ request }) => {
  const res = await request.get('/sw.js')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toContain('javascript')
  expect(res.headers()['service-worker-allowed']).toBe('/')
  expect(res.headers()['cache-control']).toContain('must-revalidate')
})

test('service worker registers and answers offline navigations with the shell', async ({
  page,
  context,
}) => {
  await page.goto('/')

  /* Registration fires on window load; ready resolves once the worker is
     active (install — and therefore the shell precache — already done). */
  await page.evaluate(() => navigator.serviceWorker.ready)

  /* First load raced the worker install — reload so the page is controlled
     and its /_next/static chunks settle into the cache-first bucket. */
  await page.goto('/')
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const keys = await caches.keys()
        for (const name of keys) {
          if (!name.startsWith('mxdp-static-')) continue
          const cache = await caches.open(name)
          if ((await cache.keys()).length > 0) return true
        }
        return false
      }),
    )
    .toBe(true)

  /* context.route reaches requests the worker itself makes (setOffline
     does not), so every network-first navigation falls through to the
     precached shell. */
  await context.route('**/*', (route) => route.abort())
  try {
    await page.goto('/')
    await expect(
      page.getByRole('heading', { name: 'Kamu sedang offline' }),
    ).toBeVisible()
  } finally {
    await context.unroute('**/*')
  }
})

test('API and protected surfaces are never put in a cache by the worker', async ({
  page,
}) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)

  /* A second navigation makes the page controlled; then in-page fetches to
     an API route and protected paths so the worker definitely sees them
     before we audit every mxdp-* cache for leaked entries. */
  await page.goto('/')
  await page.evaluate(async () => {
    for (const path of ['/api/ppdb/status', '/admin', '/studio', '/']) {
      await fetch(path, { redirect: 'manual' }).catch(() => null)
    }
  })
  const hits = await page.evaluate(async () => {
    const found: string[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const req of await cache.keys()) {
        found.push(new URL(req.url).pathname)
      }
    }
    return found
  })
  for (const path of hits) {
    expect(path.startsWith('/api/')).toBe(false)
    expect(path.startsWith('/admin')).toBe(false)
    expect(path.startsWith('/studio')).toBe(false)
    /* No HTML document is ever stored — navigations are network-only. */
    expect(path).not.toBe('/')
  }
})
