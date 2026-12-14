import { expect, test } from '@playwright/test'

const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

/* GET /auth/confirm never redeems the token — malformed input bounces
   generically to the parent login page; it must never render token data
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

/* A well-formed GET renders the click-through interstitial (configured
   env) or bounces to the config notice (unconfigured env) — but it must
   never carry session cookies or render the token. */
test('a well-formed GET stages, never redeems, and leaks nothing', async ({
  request,
}) => {
  const response = await request.get(
    '/auth/confirm?token_hash=made-up-token-1&type=invite',
    { maxRedirects: 0 }
  )
  if (response.status() === 307) {
    // Unconfigured env: generic/config bounce, no staging cookie.
    expect(response.headers().location ?? '').toContain(
      '/pendaftaran/masuk?error='
    )
    const setCookie = response.headers()['set-cookie'] ?? ''
    expect(setCookie).not.toContain('mx-ct=')
    return
  }
  expect(response.status()).toBe(200)
  const body = await response.text()
  expect(body).toContain('<form')
  expect(body).toContain('action="/auth/confirm"')
  expect(body).not.toContain('made-up-token-1')
  const setCookie = response.headers()['set-cookie'] ?? ''
  expect(setCookie).toContain('mx-ct=')
  expect(setCookie.toLowerCase()).toContain('httponly')
  expect(setCookie.toLowerCase()).toContain('samesite=strict')
  expect(response.headers()['cache-control'] ?? '').toContain('no-store')
})

/* A bare POST — no staged cookie — is always denied; it must never mint a
   session. */
test('a POST without the staged cookie is denied', async ({ request }) => {
  const response = await request.post('/auth/confirm', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers().location ?? '').toContain(
    '/pendaftaran/masuk?error='
  )
})

/* Framework-level header regression: the /auth/confirm headers() entry in
   next.config must give EVERY method the lockdown posture — the global
   CSP/Referrer-Policy must not win. (Verified live against `next start`,
   not just the route handler.) */
for (const method of ['get', 'head', 'post'] as const) {
  test(`${method.toUpperCase()} /auth/confirm carries the lockdown headers`, async ({
    request,
  }) => {
    const response = await request[method](
      `/auth/confirm?token_hash=made-up-token-1&type=invite`,
      { maxRedirects: 0 }
    )
    const headers = response.headers()
    expect(headers['referrer-policy']).toBe('no-referrer')
    expect(headers['content-security-policy'] ?? '').toContain(
      "default-src 'none'"
    )
    expect(headers['x-robots-tag'] ?? '').toContain('noindex')
    expect(headers['cache-control'] ?? '').toContain('no-store')
    // ...and the global hardening still applies on top.
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['x-frame-options']).toBe('DENY')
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

    test('an unknown/expired link ends on login with a notice', async ({
      page,
    }) => {
      await page.goto('/auth/confirm?token_hash=made-up-token-1&type=invite')
      if (page.url().includes('/auth/confirm')) {
        // Configured env: the interstitial renders — explicit click-through
        // is what redeems; the bad token then bounces to login.
        await expect(
          page.getByRole('button', { name: /lanjutkan/i })
        ).toBeVisible()
        await page.getByRole('button', { name: /lanjutkan/i }).click()
      }
      await expect(page).toHaveURL(/\/pendaftaran\/masuk\?error=/)
      // A notice shows — either the generic expired-link copy (configured
      // env) or the unconfigured-service copy (no env), never token details.
      await expect(page.locator('.adm-notice')).toBeVisible()
      const body = await page.evaluate(() => document.body.innerText)
      expect(body).not.toContain('made-up-token-1')
    })
  })
}
