import { expect, test } from '@playwright/test'

/* The recap export endpoints are auth-gated twice like every internal
   surface: the proxy redirects obvious signed-out visitors, and
   requireStaffRole()/requireAdmin() inside each route handler is the real
   boundary. A signed-out request must never receive CSV or the printable
   report — not even with a perfectly valid query string. */
const RANGE = 'from=2026-12-01&to=2026-12-21'

for (const path of [
  `/staf/export/absensi-siswa?${RANGE}`,
  `/staf/export/absensi-siswa?${RANGE}&format=html`,
  `/staf/export/absensi-staf?${RANGE}`,
  `/staf/export/keuangan?${RANGE}`,
]) {
  test(`signed-out ${path} redirects to staff login and leaks nothing`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/staf/login')
    expect(response.headers()['content-type'] ?? '').not.toContain('text/csv')
    const body = await response.text()
    expect(body).not.toContain('No. Registrasi')
    expect(body).not.toContain('PEMBAYARAN')
  })
}

for (const path of [`/admin/export/keuangan?${RANGE}`, `/admin/export/keuangan?${RANGE}&format=html`]) {
  test(`signed-out ${path} redirects to admin login and leaks nothing`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/admin/login')
    expect(response.headers()['content-type'] ?? '').not.toContain('text/csv')
    const body = await response.text()
    expect(body).not.toContain('INVOICE')
    expect(body).not.toContain('PEMBAYARAN')
  })
}
