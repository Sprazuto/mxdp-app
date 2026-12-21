import { expect, test } from '@playwright/test'

/* The announcement board sits behind the same two gates as the rest of
   /staf — proxy.ts redirects signed-out visitors and requireStaff() inside
   the page is the real boundary. The authorized read/write paths are
   proven by scripts/verify-announcements-rls-live.mjs against the live
   project, not here. */
test('signed-out /staf/pengumuman redirects to staff login and leaks nothing', async ({
  request,
}) => {
  const response = await request.get('/staf/pengumuman', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/staf/login')
  const body = await response.text()
  expect(body).not.toContain('Papan pengumuman')
  expect(body).not.toContain('Kelola pengumuman')
  expect(body).not.toContain('Portal Staf')
})

/* Deep-linking staff keep their destination through the login round-trip —
   sanitizeStaffNext accepts /staf/* paths. */
test('/staf/login accepts the pengumuman next target', async ({ page }) => {
  await page.goto('/staf/login?next=/staf/pengumuman')
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByLabel('Kata sandi')).toBeVisible()
})
