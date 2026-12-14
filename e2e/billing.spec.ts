import { expect, test } from '@playwright/test'

/* Billing surfaces are auth-gated twice: the proxy redirects obvious
   signed-out visitors, and requireAdmin()/requireParent() inside the pages
   are the real boundary. A signed-out request must never see invoice data
   or payment controls. */
for (const path of [
  '/admin/billing',
  '/admin/billing/new',
  '/admin/billing/11111111-2222-3333-4444-555555555555',
  '/admin/billing/11111111-2222-3333-4444-555555555555/edit',
]) {
  test(`signed-out ${path} redirects to admin login`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/admin/login')
    const body = await response.text()
    expect(body).not.toContain('Catat Pembayaran')
    expect(body).not.toContain('INV-')
  })
}

for (const path of [
  '/dasbor/tagihan',
  '/dasbor/tagihan/11111111-2222-3333-4444-555555555555',
]) {
  test(`signed-out ${path} redirects to the parent login page`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/pendaftaran/masuk')
    const body = await response.text()
    expect(body).not.toContain('Riwayat Pembayaran')
  })
}
