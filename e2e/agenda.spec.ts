import { expect, test } from '@playwright/test'

/* The public agenda page renders its shell for everyone — the event feed
   itself degrades to an honest note when Supabase is unconfigured or the
   migration is not applied, so these specs assert structure, not data. The
   authorized read/write paths are proven live by
   scripts/verify-calendar-rls-live.mjs, not here. */
test('/agenda renders the public calendar page', async ({ page }) => {
  const response = await page.goto('/agenda')
  expect(response?.status()).toBe(200)
  await expect(
    page.getByRole('heading', { name: 'Agenda Sekolah', level: 1 })
  ).toBeVisible()
  await expect(page.getByText('Kalender Akademik').first()).toBeVisible()
  /* Either the feed, its empty note, or the degrade note — never an
     unhandled error page. */
  await expect(
    page
      .getByRole('list')
      .or(page.getByText(/Belum ada agenda|belum bisa dimuat/))
      .first()
  ).toBeVisible()
})

test('/agenda leaks no internal markers to anonymous visitors', async ({
  request,
}) => {
  const response = await request.get('/agenda')
  expect(response.status()).toBe(200)
  const body = await response.text()
  /* Anon rows are is_public=true only — an "Internal" chip must never reach
     this surface. */
  expect(body).not.toContain('>Internal<')
  expect(body).not.toContain('__RLS_VERIFY_')
})

/* The staff manage surface sits behind the same two gates as the rest of
   /staf — proxy.ts redirects signed-out visitors and requireStaff() inside
   the page is the real boundary. */
test('signed-out /staf/agenda redirects to staff login and leaks nothing', async ({
  request,
}) => {
  const response = await request.get('/staf/agenda', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/staf/login')
  const body = await response.text()
  expect(body).not.toContain('Kelola agenda')
  expect(body).not.toContain('Agenda mendatang')
  expect(body).not.toContain('Portal Staf')
})

test('/staf/login accepts the agenda next target', async ({ page }) => {
  await page.goto('/staf/login?next=/staf/agenda')
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByLabel('Kata sandi')).toBeVisible()
})
