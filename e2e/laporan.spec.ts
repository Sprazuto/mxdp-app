import { expect, test } from '@playwright/test'

/* Progress-report routes sit under the same /staf double gate as every
   staff surface: proxy.ts bounces signed-out visitors to /staf/login and
   requireStaff()/requireStaffRole() inside each page is the real boundary.
   The authorized data paths (guru CRUD scope, leader read, parent
   published-only read) are proven by scripts/verify-report-rls-live.mjs
   against the live project, not here. */
for (const path of [
  '/staf/laporan',
  '/staf/laporan/kelas/11111111-2222-3333-4444-555555555555',
  '/staf/laporan/siswa/11111111-2222-3333-4444-555555555555',
  '/staf/laporan/11111111-2222-3333-4444-555555555555',
]) {
  test(`signed-out ${path} redirects to staff login and leaks nothing`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/staf/login')
    const body = await response.text()
    expect(body).not.toContain('Laporan')
    expect(body).not.toContain('stf-report')
    expect(body).not.toContain('Portal Staf')
  })
}
