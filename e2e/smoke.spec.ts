import { expect, test } from '@playwright/test'

/* Brand guard follows the deployment's configured identity — the same order
   resolveSite() uses in src/lib/site.ts: NEXT_PUBLIC_SITE_NAME, then the CMS
   siteSettings.siteName when Sanity env is configured, then the SITE
   placeholder. The playwright config loads .env.local so the spec sees the
   same vars the app resolves at request time. */
const SITE_FALLBACK_NAME = 'Sekolah Ceria'

async function expectedSiteName(request) {
  const explicit = process.env.NEXT_PUBLIC_SITE_NAME?.trim()
  if (explicit) return explicit
  const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID?.trim()
  if (!projectId) return SITE_FALLBACK_NAME
  const dataset =
    process.env.NEXT_PUBLIC_SANITY_DATASET?.trim() || 'production'
  const apiVersion =
    process.env.NEXT_PUBLIC_SANITY_API_VERSION?.trim() || '2024-01-01'
  try {
    const url = `https://${projectId}.api.sanity.io/v${apiVersion}/data/query/${dataset}?query=${encodeURIComponent('*[_type=="siteSettings"][0].siteName')}`
    const res = await request.get(url)
    const name = res.ok() ? (await res.json())?.result : null
    if (typeof name === 'string' && name.trim()) return name.trim()
  } catch {
    /* unreachable Sanity → the app falls back the same way */
  }
  return SITE_FALLBACK_NAME
}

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

test('brand guard: shows SITE.name and never MXDP', async ({
  page,
  request,
}) => {
  const siteName = await expectedSiteName(request)
  await page.goto('/')
  const text = await page.evaluate(() => document.body.innerText)
  expect(text).toContain(siteName)
  expect(/\bMXDP\b/.test(text)).toBe(false)
})

test('admin login never labels itself MXDP', async ({ page }) => {
  await page.goto('/admin/login')
  const text = await page.evaluate(() => `${document.title} ${document.body.innerText}`)
  expect(/\bMXDP\b/.test(text)).toBe(false)
})

test('legacy /ppdb redirects to the homepage admission form', async ({
  page,
}) => {
  await page.goto('/ppdb')
  await expect(page).toHaveURL(/\/#kunjung$/)
  await expect(page.locator('#kunjung')).toBeVisible()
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
