import { expect, test } from '@playwright/test'

/* /legalitas renders in two states: a grid of document cards when the CMS
   has published legalDocument docs, or a polite empty state when it has
   not (unconfigured Sanity / fresh white-label site). Both are valid —
   the spec asserts structure, labeling, and link integrity in either. */

test('legalitas page renders without overflow or console errors', async ({
  page,
}) => {
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  page.on('pageerror', (err) => consoleErrors.push(String(err)))

  const response = await page.goto('/legalitas')
  expect(response?.status()).toBe(200)
  await expect(
    page.getByRole('heading', { name: /Legalitas/i }).first()
  ).toBeVisible()

  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement
    return el.scrollWidth - el.clientWidth
  })
  expect(overflow).toBeLessThanOrEqual(0)
  expect(consoleErrors).toEqual([])
})

test('legalitas shows cards or an honest empty state', async ({ page }) => {
  await page.goto('/legalitas')
  const cards = page.locator('.legal-card')
  if ((await cards.count()) === 0) {
    await expect(page.locator('.legal-empty')).toBeVisible()
    return
  }
  for (const card of await cards.all()) {
    // every card marks itself as a real file or as registry data
    const kind = card.locator('.mx-chip')
    await expect(kind).toContainText(/Dokumen asli|Data registry/)
    // every card offers exactly one download action
    await expect(card.locator('.legal-card__foot a')).toHaveCount(1)
  }
})

test('ringkasan PDF route serves a labeled placeholder for file-less docs', async ({
  page,
  request,
}) => {
  await page.goto('/legalitas')
  const link = page
    .locator('.legal-card__foot a[href^="/legalitas/ringkasan/"]')
    .first()
  if ((await link.count()) === 0) {
    // No registry-only docs (empty state or all files uploaded) — a
    // fabricated id must still 404 instead of inventing a document.
    const missing = await request.get('/legalitas/ringkasan/does-not-exist')
    expect(missing.status()).toBe(404)
    return
  }
  const href = await link.getAttribute('href')
  const res = await request.get(href)
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toContain('application/pdf')
  const body = await res.body()
  expect(body.subarray(0, 5).toString()).toBe('%PDF-')
})

test('unknown ringkasan ids return 404', async ({ request }) => {
  const res = await request.get('/legalitas/ringkasan/nope-404')
  expect(res.status()).toBe(404)
})
