import { expect, test } from '@playwright/test'

/* Claim-code surfaces (migration 19) are auth-gated twice like every other
   internal surface: the proxy bounces signed-out visitors, and the
   page/action-level require* check is the real boundary. The authorized
   data paths — mint, redeem, single-use, expiry, rate limit, cross-parent
   isolation — are proven by scripts/verify-claim-rls-live.mjs against the
   live project. Here we only prove that a signed-out request never sees
   claim UI or a claim affordance. */
for (const path of [
  '/admin/registrations/11111111-2222-3333-4444-555555555555',
  '/staf/siswa/11111111-2222-3333-4444-555555555555',
]) {
  test(`signed-out ${path} redirects and leaks no claim UI`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    const body = await response.text()
    expect(body).not.toContain('adm-claim')
    expect(body).not.toContain('Kode Klaim')
    expect(body).not.toContain('Buat kode klaim')
  })
}

test('signed-out /dasbor redirects and leaks no claim form', async ({
  request,
}) => {
  const response = await request.get('/dasbor', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/pendaftaran/masuk')
  const body = await response.text()
  expect(body).not.toContain('dasbor-claim')
  expect(body).not.toContain('Tautkan anak dengan kode')
})
