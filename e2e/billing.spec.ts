import { expect, test } from '@playwright/test'

/* Billing surfaces are auth-gated twice: the proxy redirects obvious
   signed-out visitors, and requireAdmin()/requireParent() inside the pages
   are the real boundary. A signed-out request must never see invoice data
   or payment controls. */
const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

for (const viewport of widths) {
  test.describe(`admin billing @ ${viewport.width}px`, () => {
    test.use({ viewport })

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
        // The admin-initiated WhatsApp notice must never leak signed out.
        expect(body).not.toContain('Kabari via WhatsApp')
        expect(body).not.toContain('wa.me')
      })
    }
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
