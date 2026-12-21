import { expect, test } from '@playwright/test'

/* Offline-payment confirmation surfaces are auth-gated twice like every
   internal route: the proxy/page redirects signed-out visitors, and the
   API routes answer 401/403 — never data. The authorized data paths are
   proven by scripts/verify-payment-rls-live.mjs against the live project. */

test('signed-out /staf/pembayaran redirects to staff login and leaks nothing', async ({
  request,
}) => {
  const response = await request.get('/staf/pembayaran', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/staf/login')
  const body = await response.text()
  expect(body).not.toContain('Verifikasi Pembayaran')
  expect(body).not.toContain('Antrean verifikasi')
  expect(body).not.toContain('Portal Staf')
})

test('signed-out proof route answers 403, never the object', async ({ request }) => {
  const response = await request.get(
    '/api/staf/payment-proofs/11111111-2222-3333-4444-555555555555'
  )
  expect([401, 403]).toContain(response.status())
  expect(response.headers()['content-type'] ?? '').not.toContain('image/')
})

test('signed-out parent confirmation POST is refused', async ({ request }) => {
  const response = await request.post('/api/dasbor/payment-confirmations', {
    multipart: {
      invoiceId: '11111111-2222-3333-4444-555555555555',
      note: 'test',
    },
  })
  expect([400, 401, 403, 503]).toContain(response.status())
})
