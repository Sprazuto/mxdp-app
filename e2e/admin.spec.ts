import { expect, test } from '@playwright/test'

/* Export endpoints are auth-gated twice: the proxy redirects obvious
   signed-out visitors, and requireAdmin() inside the route handler is the
   real boundary. Either way a signed-out request must never see CSV. */
for (const path of ['/admin/export/registrations', '/admin/export/inquiries']) {
  test(`signed-out ${path} redirects to login and never returns CSV`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/admin/login')
    expect(response.headers()['content-type'] ?? '').not.toContain('text/csv')
    const body = await response.text()
    expect(body).not.toContain('\uFEFFNo. Registrasi')
    expect(body).not.toContain('No. Registrasi')
  })
}

/* The document list and its signed-download buttons live on the registration
   detail pages — the same double gate applies: the proxy redirects obvious
   signed-out visitors and requireAdmin() inside the page/actions is the real
   boundary. A signed-out request must never see document metadata or a
   download affordance. */
for (const path of [
  '/admin/registrations',
  '/admin/registrations/11111111-2222-3333-4444-555555555555',
]) {
  test(`signed-out ${path} redirects to login and never renders documents`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location ?? '').toContain('/admin/login')
    const body = await response.text()
    expect(body).not.toContain('adm-docs')
    expect(body).not.toContain('adm-att')
    expect(body).not.toContain('Unduh')
  })
}
