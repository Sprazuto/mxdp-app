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
