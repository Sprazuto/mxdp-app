import { expect, test } from '@playwright/test'

/* /galeri is a public page — without a seeded album it renders the honest
   empty state; the header nav link must reach it from the homepage. The
   authorized read/write paths are proven by
   scripts/verify-gallery-rls-live.mjs against the live project, not here. */
test('public nav exposes the galeri link and /galeri renders', async ({ page }) => {
  await page.goto('/')
  const navLink = page.locator('.site-nav a[href="/galeri"]')
  await expect(navLink).toHaveText('Galeri')
  await page.goto('/galeri')
  await expect(page).toHaveTitle(/Galeri/i)
  await expect(page.getByRole('heading', { name: 'Dokumentasi Kegiatan' })).toBeVisible()
})

test('an unknown album id 404s without leaking', async ({ request }) => {
  const response = await request.get(
    '/galeri/00000000-0000-0000-0000-000000000000'
  )
  expect(response.status()).toBe(404)
})

test('signed-out /staf/galeri redirects to staff login and leaks nothing', async ({
  request,
}) => {
  const response = await request.get('/staf/galeri', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/staf/login')
  const body = await response.text()
  expect(body).not.toContain('Galeri Kegiatan')
  expect(body).not.toContain('Portal Staf')
})

test('signed-out /dasbor/galeri redirects to parent login', async ({ request }) => {
  const response = await request.get('/dasbor/galeri', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/pendaftaran/masuk')
})
