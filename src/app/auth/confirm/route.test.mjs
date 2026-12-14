// E2E tests for GET /auth/confirm — run with:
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
const { GET } = await import('./route.ts')
const { resetRateLimitState } = await import('../../../lib/rate-limit.ts')
const { verifyOnboardingGrant } = await import('../../../lib/parent/onboarding.ts')

const BASE = 'http://localhost:3000'

function confirmRequest(query = '') {
  return new NextRequest(`${BASE}/auth/confirm${query}`, {
    headers: { 'x-real-ip': '203.0.113.99' },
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

test.beforeEach(() => {
  resetRateLimitState()
  fake.requests.length = 0
})

test.after(() => fake.close())

// --- happy path --------------------------------------------------------------

test('a valid invite token verifies once, sets session+grant cookies, redirects to set-password', async () => {
  const user = fake.seedAuthToken({ tokenHash: 'valid-invite-token', type: 'invite' })
  const response = await GET(
    confirmRequest('?token_hash=valid-invite-token&type=invite')
  )

  assert.equal(response.status, 307)
  const location = response.headers.get('location') ?? ''
  assert.ok(location.startsWith(`${BASE}/dasbor/sandi`), location)
  assert.equal(location.includes('valid-invite-token'), false)

  // verifyOtp hit GoTrue with exactly this token+type — once.
  const verifyCalls = fake.requests.filter((r) => r.path === '/auth/v1/verify')
  assert.equal(verifyCalls.length, 1)
  const body = JSON.parse(verifyCalls[0].body.toString('utf8'))
  assert.equal(body.token_hash, 'valid-invite-token')
  assert.equal(body.type, 'invite')

  const cookies = setCookies(response)
  assert.ok(cookies.some((c) => c.startsWith('sb-')), `auth cookie missing: ${cookies}`)
  const grantCookie = cookies.find((c) => c.startsWith('mx-po='))
  assert.ok(grantCookie, `grant cookie missing: ${cookies}`)
  assert.match(grantCookie, /HttpOnly/i)
  const grantValue = decodeURIComponent(grantCookie.slice('mx-po='.length).split(';')[0])
  assert.equal(
    verifyOnboardingGrant(
      grantValue,
      user.id,
      'test-service-role-key',
      Math.floor(Date.now() / 1000)
    ),
    true
  )
  // The grant is bound to the verified user — never to someone else's id.
  assert.equal(
    verifyOnboardingGrant(grantValue, 'someone-else', 'test-service-role-key', Math.floor(Date.now() / 1000)),
    false
  )

  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  assert.match(response.headers.get('referrer-policy') ?? '', /no-referrer/)
})

test('a ?next outside the parent portal is sanitized out of the redirect', async () => {
  fake.seedAuthToken({ tokenHash: 'invite-token-next', type: 'invite' })
  const response = await GET(
    confirmRequest('?token_hash=invite-token-next&type=invite&next=https%3A%2F%2Fevil.example')
  )
  const location = response.headers.get('location') ?? ''
  const target = new URL(location)
  assert.equal(target.pathname, '/dasbor/sandi')
  assert.equal(target.searchParams.get('next'), '/dasbor')
})

// --- failure modes: one generic redirect --------------------------------------

test('a replayed token is consumed — the second use fails', async () => {
  fake.seedAuthToken({ tokenHash: 'replay-me', type: 'recovery' })
  const first = await GET(confirmRequest('?token_hash=replay-me&type=recovery'))
  assert.equal(first.headers.get('location') ?? '', `${BASE}/dasbor/sandi?next=%2Fdasbor`)

  const second = await GET(confirmRequest('?token_hash=replay-me&type=recovery'))
  assert.equal(second.status, 307)
  assert.equal(
    second.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
  assert.equal(setCookies(second).length, 0)
})

test('an expired token fails with the same generic redirect', async () => {
  fake.seedAuthToken({
    tokenHash: 'old-token',
    type: 'invite',
    expiresAtMs: Date.now() - 1000,
  })
  const response = await GET(confirmRequest('?token_hash=old-token&type=invite'))
  assert.equal(
    response.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
})

test('a type that does not match the minted token fails', async () => {
  fake.seedAuthToken({ tokenHash: 'invite-only', type: 'invite' })
  const response = await GET(
    confirmRequest('?token_hash=invite-only&type=recovery')
  )
  assert.equal(
    response.headers.get('location'),
    `${BASE}/pendaftaran/masuk?error=tautan`
  )
})

test('non-onboarding types are refused without reaching GoTrue', async () => {
  for (const type of ['signup', 'magiclink', 'email_change', 'evil']) {
    const response = await GET(
      confirmRequest(`?token_hash=plausible-token-123&type=${type}`)
    )
    assert.equal(
      response.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=tautan`,
      type
    )
  }
  assert.equal(fake.requests.filter((r) => r.path === '/auth/v1/verify').length, 0)
})

test('malformed and missing params fail generically without reaching GoTrue', async () => {
  for (const query of [
    '',
    '?token_hash=valid-enough-token',
    '?type=invite',
    '?token_hash=has%20space&type=invite',
    '?token_hash=../etc/passwd&type=invite',
  ]) {
    const response = await GET(confirmRequest(query))
    assert.equal(
      response.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=tautan`,
      query
    )
  }
  assert.equal(fake.requests.filter((r) => r.path === '/auth/v1/verify').length, 0)
})

// --- absent config / migration -----------------------------------------------

/* Missing-env coverage lives in route.unconfigured.test.mjs — env is
   captured at module load, so it needs its own process. */

test('when the distributed limiter denies, the request never reaches GoTrue', async () => {
  fake.overrides.push(({ path }) =>
    path === '/rest/v1/rpc/check_rate_limit'
      ? { status: 200, body: { allowed: false, retry_after_seconds: 60, remaining: 0, request_count: 99 } }
      : undefined
  )
  try {
    fake.seedAuthToken({ tokenHash: 'throttled', type: 'invite' })
    const response = await GET(confirmRequest('?token_hash=throttled&type=invite'))
    assert.equal(
      response.headers.get('location'),
      `${BASE}/pendaftaran/masuk?error=tautan`
    )
    assert.equal(fake.requests.filter((r) => r.path === '/auth/v1/verify').length, 0)
  } finally {
    fake.overrides.pop()
  }
})
