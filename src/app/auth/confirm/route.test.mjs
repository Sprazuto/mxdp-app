// E2E tests for GET+POST /auth/confirm — run with:
//   node --test src/app/auth/confirm/route.test.mjs
//
// Mock boundary: ONLY src/testing/fake-supabase.mjs — GoTrue is faked over
// real HTTP. The real route handler + real @supabase/ssr client + real
// verifyOtp wire calls run shipped code. No live Supabase is contacted.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../../testing/register-hooks.mjs'
import { startFakeSupabase } from '../../../testing/fake-supabase.mjs'

const fake = await startFakeSupabase()
process.env.NEXT_PUBLIC_SUPABASE_URL = fake.url
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'

const { NextRequest } = await import('next/server.js')
const { GET, POST } = await import('./route.ts')
const { resetRateLimitState } = await import('../../../lib/rate-limit.ts')
const { signOnboardingStaging, verifyOnboardingGrant } = await import('../../../lib/parent/onboarding.ts')

const BASE = 'http://localhost:3000'

function confirmRequest(query = '', { method = 'GET', headers = {} } = {}) {
  return new NextRequest(`${BASE}/auth/confirm${query}`, {
    method,
    headers: { 'x-real-ip': '203.0.113.99', ...headers },
  })
}

function postRequest({ headers = {} } = {}) {
  return new NextRequest(`${BASE}/auth/confirm`, {
    method: 'POST',
    headers: {
      'x-real-ip': '203.0.113.99',
      origin: BASE,
      ...headers,
    },
  })
}

function setCookies(response) {
  const headers = response.headers
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie()
  const header = headers.get('set-cookie') ?? ''
  return header
    .split(/,(?=[^;,]+=)/g)
    .map((pair) => pair.trim())
    .filter(Boolean)
}

/* The `name=value` pair a browser would echo back in a Cookie header. */
function cookiePair(response, name) {
  const found = setCookies(response).find((c) => c.startsWith(`${name}=`))
  return found ? found.split(';')[0] : null
}

function verifyCalls() {
  return fake.requests.filter((r) => r.path === '/auth/v1/verify')
}

test.beforeEach(() => {
  resetRateLimitState()
  fake.requests.length = 0
})

test.after(() => fake.close())

// --- GET never redeems ---------------------------------------------------------

test('a valid GET renders the interstitial, stages a Strict cookie and NEVER calls verifyOtp', async () => {
  fake.seedAuthToken({ tokenHash: 'valid-invite-token', type: 'invite' })
  const response = await GET(
    confirmRequest('?token_hash=valid-invite-token&type=invite')
  )

  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /text\/html/)
  assert.equal(verifyCalls().length, 0)

  const body = await response.text()
  assert.match(body, /<form[^>]+method="post"[^>]+action="\/auth\/confirm"/)
  assert.match(body, /Atur Kata Sandi/)
  assert.equal(body.includes('valid-invite-token'), false, 'token leaked into markup')

  const staging = setCookies(response).find((c) => c.startsWith('mx-ct='))
  assert.ok(staging, `staging cookie missing: ${setCookies(response)}`)
  assert.match(staging, /HttpOnly/i)
  assert.match(staging, /SameSite=Strict/i)
  assert.match(staging, /Path=\/auth\/confirm/i)

  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  // Referrer-Policy must NOT be pinned to no-referrer here: Chromium turns
  // it into Origin: null on the continue-form POST and the CSRF check dies.
  assert.notEqual(response.headers.get('referrer-policy'), 'no-referrer')
  assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/)
})

test('HEAD and scanner/prefetch GETs never reach GoTrue either', async () => {
  fake.seedAuthToken({ tokenHash: 'scanner-bait-token', type: 'invite' })
  const head = await GET(
    confirmRequest('?token_hash=scanner-bait-token&type=invite', { method: 'HEAD' })
  )
  assert.equal(head.status, 200)
  const prefetch = await GET(
    confirmRequest('?token_hash=scanner-bait-token&type=invite', {
      headers: { purpose: 'prefetch', 'sec-purpose': 'prefetch', 'x-moz': 'prefetch' },
    })
  )
  assert.equal(prefetch.status, 200)
  const unfurler = await GET(
    confirmRequest('?token_hash=scanner-bait-token&type=invite', {
      headers: { 'user-agent': 'WhatsApp/2.0 link-preview bot' },
    })
  )
  assert.equal(unfurler.status, 200)
  assert.equal(verifyCalls().length, 0)
})

test('malformed and missing GET params fail generically without GoTrue or a cookie', async () => {
  for (const query of [
    '',
    '?token_hash=valid-enough-token',
    '?type=invite',
    '?token_hash=has%20space&type=invite',
    '?token_hash=../etc/passwd&type=invite',
    '?token_hash=plausible-token-123&type=signup',
    '?token_hash=plausible-token-123&type=magiclink',
  ]) {
    const response = await GET(confirmRequest(query))
    assert.equal(
      response.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=tautan`,
      query
    )
    assert.equal(
      setCookies(response).some((c) => c.startsWith('mx-ct=')),
      false,
      query
    )
  }
  assert.equal(verifyCalls().length, 0)
})

// --- POST redeems --------------------------------------------------------------

test('an explicit POST with the staged cookie redeems once and grants the session', async () => {
  const user = fake.seedAuthToken({ tokenHash: 'post-me-token', type: 'invite' })
  const get = await GET(confirmRequest('?token_hash=post-me-token&type=invite'))
  const staging = cookiePair(get, 'mx-ct')
  assert.ok(staging)

  const response = await POST(postRequest({ headers: { cookie: staging } }))

  assert.equal(response.status, 307)
  const location = response.headers.get('location') ?? ''
  assert.ok(location.startsWith(`${BASE}/pendaftaran/atur-sandi`), location)
  assert.equal(location.includes('post-me-token'), false)

  // Exactly ONE verifyOtp hit GoTrue — with the staged token+type.
  assert.equal(verifyCalls().length, 1)
  const body = JSON.parse(verifyCalls()[0].body.toString('utf8'))
  assert.equal(body.token_hash, 'post-me-token')
  assert.equal(body.type, 'invite')

  const cookies = setCookies(response)
  assert.ok(cookies.some((c) => c.startsWith('sb-')), `auth cookie missing: ${cookies}`)
  const grantCookie = cookies.find((c) => c.startsWith('mx-po='))
  assert.ok(grantCookie, `grant cookie missing: ${cookies}`)
  const grantValue = decodeURIComponent(grantCookie.slice('mx-po='.length).split(';')[0])
  assert.equal(
    verifyOnboardingGrant(grantValue, user.id, 'test-service-role-key', Math.floor(Date.now() / 1000)),
    true
  )
  // The staging cookie is cleared on the way out.
  const cleared = cookies.find((c) => c.startsWith('mx-ct='))
  assert.ok(cleared && /max-age=0|expires=Thu, 01 Jan 1970/i.test(cleared), cleared)
})

test('a POST without the staged cookie is denied without reaching GoTrue', async () => {
  fake.seedAuthToken({ tokenHash: 'no-cookie-token', type: 'invite' })
  const response = await POST(postRequest())
  assert.equal(
    response.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
  assert.equal(verifyCalls().length, 0)
})

test('a POST with an unsigned or tampered staging cookie is denied without reaching GoTrue', async () => {
  const good = signOnboardingStaging('invite', 'plausible-token-123', '/dasbor', Math.floor(Date.now() / 1000), 'test-service-role-key')
  const [, iat, type, token, next, sig] = good.split('|')
  for (const forged of [
    'mx-ct=garbage',
    `mx-ct=v1|${iat}|${type}|${token}|${next}`,                       // unsigned
    `mx-ct=v1|${iat}|${type}|forged-token-1|${next}|${sig}`,         // tampered token
    `mx-ct=v1|${iat}|${type}|${token}|${next}|${'0'.repeat(64)}`,    // wrong sig
    'mx-ct=v1|invite|has%20space|/dasbor',
  ]) {
    const response = await POST(postRequest({ headers: { cookie: forged } }))
    assert.equal(
      response.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=tautan`,
      forged
    )
  }
  // Bad signatures/shapes never reach GoTrue — verify rejects them first.
  assert.equal(verifyCalls().length, 0)
})

test('a properly-signed cookie for an unminted token fails at GoTrue, generically', async () => {
  // Signature proves OUR GET staged it, but the token itself may be dead —
  // verifyOtp is the real check and denies it with the generic redirect.
  const staged = signOnboardingStaging('invite', 'not-real-token', '/dasbor', Math.floor(Date.now() / 1000), 'test-service-role-key')
  const response = await POST(
    postRequest({ headers: { cookie: `mx-ct=${encodeURIComponent(staged)}` } })
  )
  assert.equal(
    response.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
  assert.equal(verifyCalls().length, 1)
})

test('a cross-site POST is denied even carrying a valid staged cookie', async () => {
  fake.seedAuthToken({ tokenHash: 'csrf-target-token', type: 'invite' })
  const get = await GET(confirmRequest('?token_hash=csrf-target-token&type=invite'))
  const staging = cookiePair(get, 'mx-ct')
  assert.ok(staging)

  const response = await POST(
    postRequest({
      headers: { cookie: staging, origin: 'https://evil.example' },
    })
  )
  assert.equal(
    response.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
  assert.equal(verifyCalls().length, 0)
})

test('a POST carrying the configured canonical Origin is accepted', async () => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://zakiyatul-athfal.pages.dev'
  try {
    fake.seedAuthToken({ tokenHash: 'canonical-origin-token', type: 'invite' })
    const get = await GET(
      confirmRequest('?token_hash=canonical-origin-token&type=invite')
    )
    const staging = cookiePair(get, 'mx-ct')
    assert.ok(staging)

    const response = await POST(
      postRequest({
        headers: { cookie: staging, origin: 'https://zakiyatul-athfal.pages.dev' },
      })
    )
    assert.equal(verifyCalls().length, 1)
    assert.ok(
      (response.headers.get('location') ?? '').startsWith(
        `${BASE}/pendaftaran/atur-sandi`
      )
    )
  } finally {
    delete process.env.NEXT_PUBLIC_SITE_URL
  }
})

test('a replayed staged redemption fails — the token is consumed once', async () => {
  fake.seedAuthToken({ tokenHash: 'replay-me', type: 'recovery' })
  const get = await GET(confirmRequest('?token_hash=replay-me&type=recovery'))
  const staging = cookiePair(get, 'mx-ct')
  assert.ok(staging)

  const first = await POST(postRequest({ headers: { cookie: staging } }))
  assert.equal(
    first.headers.get('location'),
    `${BASE}/pendaftaran/atur-sandi?next=%2Fdasbor`
  )

  const second = await POST(postRequest({ headers: { cookie: staging } }))
  assert.equal(second.status, 307)
  assert.equal(
    second.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
  assert.equal(verifyCalls().length, 2)
})

test('an expired token fails the POST with the same generic redirect', async () => {
  fake.seedAuthToken({
    tokenHash: 'old-token',
    type: 'invite',
    expiresAtMs: Date.now() - 1000,
  })
  const get = await GET(confirmRequest('?token_hash=old-token&type=invite'))
  const staging = cookiePair(get, 'mx-ct')
  const response = await POST(postRequest({ headers: { cookie: staging } }))
  assert.equal(
    response.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
})

test('a staged hostile next is sanitized out of the success redirect', async () => {
  fake.seedAuthToken({ tokenHash: 'invite-token-next', type: 'invite' })
  const get = await GET(
    confirmRequest('?token_hash=invite-token-next&type=invite&next=https%3A%2F%2Fevil.example')
  )
  const staging = cookiePair(get, 'mx-ct')
  const response = await POST(postRequest({ headers: { cookie: staging } }))
  const target = new URL(response.headers.get('location') ?? '')
  assert.equal(target.pathname, '/pendaftaran/atur-sandi')
  assert.equal(target.searchParams.get('next'), '/dasbor')
})

test('a missing signing secret fails BEFORE the token is consumed', async () => {
  fake.seedAuthToken({ tokenHash: 'secret-order-token', type: 'invite' })
  const get = await GET(confirmRequest('?token_hash=secret-order-token&type=invite'))
  const staging = cookiePair(get, 'mx-ct')
  assert.ok(staging)

  const saved = process.env.SUPABASE_SERVICE_ROLE_KEY
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  try {
    const response = await POST(postRequest({ headers: { cookie: staging } }))
    assert.equal(
      response.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=config`
    )
    assert.equal(verifyCalls().length, 0, 'token consumed before secret check')
  } finally {
    process.env.SUPABASE_SERVICE_ROLE_KEY = saved
  }
})

// --- limiter / config -----------------------------------------------------------

test('when the distributed limiter denies, no request reaches GoTrue', async () => {
  fake.overrides.push(({ path }) =>
    path === '/rest/v1/rpc/check_rate_limit'
      ? { status: 200, body: { allowed: false, retry_after_seconds: 60, remaining: 0, request_count: 99 } }
      : undefined
  )
  try {
    fake.seedAuthToken({ tokenHash: 'throttled', type: 'invite' })
    const get = await GET(confirmRequest('?token_hash=throttled&type=invite'))
    assert.equal(
      get.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=tautan`
    )
    const post = await POST(postRequest({ headers: { cookie: 'mx-ct=v1|invite|throttled|%2Fdasbor' } }))
    assert.equal(
      post.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=tautan`
    )
    assert.equal(verifyCalls().length, 0)
  } finally {
    fake.overrides.pop()
  }
})
