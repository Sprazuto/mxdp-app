import { expect, test } from '@playwright/test'

/* Brand guard follows the deployment's configured identity — the same
   NEXT_PUBLIC_SITE_NAME the site resolves in src/lib/site.ts (playwright
   config loads .env.local). Fallback mirrors the SITE placeholder default. */
const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME?.trim() || 'Sekolah Ceria'

const widths = [
  { width: 390, height: 844 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]

for (const viewport of widths) {
  test.describe(`home @ ${viewport.width}px`, () => {
    test.use({ viewport })

    test('renders with no horizontal overflow and no console errors', async ({
      page,
    }) => {
      const consoleErrors: string[] = []
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text())
      })
      page.on('pageerror', (err) => consoleErrors.push(String(err)))

      await page.goto('/')
      await page.evaluate(() => document.fonts.ready)

      const overflow = await page.evaluate(() => {
        const el = document.scrollingElement ?? document.documentElement
        return el.scrollWidth - el.clientWidth
      })
      expect(overflow).toBeLessThanOrEqual(0)
      expect(consoleErrors).toEqual([])
    })
  })
}

test('brand guard: shows SITE.name and never MXDP', async ({ page }) => {
  await page.goto('/')
  const text = await page.evaluate(() => document.body.innerText)
  expect(text).toContain(SITE_NAME)
  expect(/\bMXDP\b/.test(text)).toBe(false)
})

test('admin login never labels itself MXDP', async ({ page }) => {
  await page.goto('/admin/login')
  const text = await page.evaluate(() => `${document.title} ${document.body.innerText}`)
  expect(/\bMXDP\b/.test(text)).toBe(false)
})

test('custom 404 renders for unknown routes', async ({ page }) => {
  const response = await page.goto('/definitely-not-a-page')
  expect(response?.status()).toBe(404)
  await expect(
    page.getByRole('heading', { name: 'Halaman ini sedang bermain petak umpet.' }),
  ).toBeVisible()
})

test('admin is auth-gated: signed-out /admin redirects to /admin/login', async ({
  request,
}) => {
  const response = await request.get('/admin', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location).toContain('/admin/login')
})
