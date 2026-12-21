import { expect, test } from '@playwright/test'

/* The messaging surfaces sit behind the same two gates as the rest of the
   portals — proxy.ts redirects signed-out visitors and requireParent() /
   requireStaff() inside each page is the real boundary. The authorized
   read/write paths are proven by scripts/verify-messages-rls-live.mjs
   against the live project, not here. */
test('signed-out /dasbor/pesan redirects to parent login and leaks nothing', async ({
  request,
}) => {
  const response = await request.get('/dasbor/pesan', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/pendaftaran/masuk')
  const body = await response.text()
  expect(body).not.toContain('Pesan Baru')
  expect(body).not.toContain('Percakapan')
})

test('signed-out /dasbor/pesan/baru redirects to parent login', async ({
  request,
}) => {
  const response = await request.get('/dasbor/pesan/baru', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/pendaftaran/masuk')
})

test('signed-out /staf/pesan redirects to staff login and leaks nothing', async ({
  request,
}) => {
  const response = await request.get('/staf/pesan', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/staf/login')
  const body = await response.text()
  expect(body).not.toContain('Percakapan')
  expect(body).not.toContain('Portal Staf')
})

test('signed-out deep thread links redirect on both portals', async ({
  request,
}) => {
  const tid = '00000000-0000-4000-8000-000000000000'
  const parent = await request.get(`/dasbor/pesan/${tid}`, { maxRedirects: 0 })
  expect(parent.status()).toBe(307)
  expect(parent.headers().location ?? '').toContain('/pendaftaran/masuk')
  const staff = await request.get(`/staf/pesan/${tid}`, { maxRedirects: 0 })
  expect(staff.status()).toBe(307)
  expect(staff.headers().location ?? '').toContain('/staf/login')
})
