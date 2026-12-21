import { expect, test } from '@playwright/test'

/* Staff-portal routes are auth-gated twice like every internal surface:
   proxy.ts redirects obvious signed-out visitors to /staf/login, and
   requireStaff() inside each page/action is the real boundary. These specs
   cover the unauthenticated surface — the authorized data paths are proven
   by scripts/verify-staff-rls-live.mjs against the live project, not here. */
for (const path of [
  '/staf',
  '/staf/absen',
  '/staf/cuti',
  '/staf/kelas',
  '/staf/kelas/11111111-2222-3333-4444-555555555555',
  '/staf/siswa',
  '/staf/siswa/11111111-2222-3333-4444-555555555555',
  '/staf/rekap',
]) {
  test(`signed-out ${path} redirects to staff login and leaks nothing`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/staf/login')
    const body = await response.text()
    expect(body).not.toContain('stf-sheet')
    expect(body).not.toContain('Portal Staf')
    expect(body).not.toContain('Absen Saya')
    expect(body).not.toContain('Daftar Siswa')
    expect(body).not.toContain('Rekap Kehadiran')
  })
}

/* /staf/login itself must render the staff sign-in form to anonymous
   visitors (it is the portal's front door, not a protected page). */
test('/staf/login renders the staff login form', async ({ page }) => {
  await page.goto('/staf/login')
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByLabel('Kata sandi')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Masuk' })).toBeVisible()
})

/* The public footer links to /staf so the portal is never orphaned. */
test('site footer links to the staff portal', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('a[href="/staf"]').first()).toBeVisible()
})
