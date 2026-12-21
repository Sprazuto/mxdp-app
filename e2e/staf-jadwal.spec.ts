import { expect, test } from '@playwright/test'

/* /staf/jadwal is auth-gated twice like every internal surface: proxy.ts
   bounces signed-out visitors to /staf/login and requireStaff() inside the
   page is the real boundary. The authorized data paths are proven by
   scripts/verify-schedule-rls-live.mjs against the live project. */
test('signed-out /staf/jadwal redirects to staff login and leaks nothing', async ({
  request,
}) => {
  const response = await request.get('/staf/jadwal', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain('/staf/login')
  const body = await response.text()
  expect(body).not.toContain('stf-week')
  expect(body).not.toContain('Jadwal Mengajar')
})
