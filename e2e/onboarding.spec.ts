import { expect, test } from '@playwright/test'

const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

/* GET /auth/confirm is a redirect-only route — every failure mode is one
   generic bounce to the parent login page; it must never render token data
   or forward attacker input into the Location header. */
for (const query of [
  '',
  '?token_hash=plausible-token-123', // missing type
  '?type=invite', // missing token
  '?token_hash=plausible-token-123&type=signup', // not an onboarding type
  '?token_hash=plausible-token-123&type=magiclink',
  '?token_hash=has%20space&type=invite',
  '?token_hash=..%2Fetc%2Fpasswd&type=recovery',
]) {
  test(`confirm ${query || '(empty)'} redirects generically to parent login`, async ({
    request,
  }) => {
    const response = await request.get(`/auth/confirm${query}`, {
      maxRedirects: 0,
    })
    expect(response.status()).toBe(307)
    const location = response.headers().location ?? ''
    expect(location).toContain('/pendaftaran/masuk?error=')
    expect(location).not.toContain('token_hash')
    expect(response.headers()['cache-control'] ?? '').toContain('no-store')
  })
}

for (const viewport of widths) {
  test.describe(`parent onboarding surfaces @ ${viewport.width}px`, () => {
    test.use({ viewport })

    test('signed-out /dasbor/sandi redirects to the parent login page', async ({
      request,
    }) => {
      const response = await request.get('/dasbor/sandi', { maxRedirects: 0 })
      expect(response.status()).toBe(307)
      expect(response.headers().location ?? '').toContain('/pendaftaran/masuk')
    })

    test('login page points forgot-password users at the school', async ({
      page,
    }) => {
      await page.goto('/pendaftaran/masuk')
      await expect(page.getByText(/tautan atur ulang kata sandi/i)).toBeVisible()
    })

    test('an unknown/expired link lands on login with a notice', async ({
      page,
    }) => {
      await page.goto('/auth/confirm?token_hash=made-up-token-1&type=invite')
      await expect(page).toHaveURL(/\/pendaftaran\/masuk\?error=/)
      // A notice shows — either the generic expired-link copy (configured
      // env) or the unconfigured-service copy (no env), never token details.
      await expect(page.locator('.adm-notice')).toBeVisible()
      const body = await page.evaluate(() => document.body.innerText)
      expect(body).not.toContain('made-up-token-1')
    })
  })
}
