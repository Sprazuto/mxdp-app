// Fail-closed boundary tests for the parent-portal server actions — run with:
//   node --test src/lib/parent/actions.test.mjs
//
// signInParent/signOutParent/parentLinkAction all open by touching the
// request-scoped cookie store (via createSupabaseAuthClient or requireAdmin).
// Outside a request context `cookies()` throws — the point of this test is
// that the failure happens BEFORE any Supabase call, which the fake server's
// request log proves.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../testing/register-hooks.mjs'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

const fake = await startFakeSupabase()
process.env.NEXT_PUBLIC_SUPABASE_URL = fake.url
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.ADMIN_EMAILS = 'admin@example.id'

const { signInParent, signOutParent, completeParentOnboarding } = await import('./actions.ts')
const { parentLinkAction, parentOnboardingAction } = await import('../admin/actions.ts')
const { checkLoginRateLimit, resetRateLimitState } = await import('../rate-limit.ts')

const OUTSIDE_REQUEST_SCOPE = /outside a request scope|NEXT_REDIRECT/

const loginForm = (next = '/dasbor') => {
  const form = new FormData()
  form.set('email', 'ayah@example.id')
  form.set('password', 'secret')
  form.set('next', next)
  return form
}

const linkForm = (intent) => {
  const form = new FormData()
  form.set('intent', intent)
  form.set('registrationId', '11111111-2222-3333-4444-555555555555')
  form.set('email', 'ayah@example.id')
  form.set('parentUserId', 'aaaaaaaa-0000-0000-0000-0000000000aa')
  return form
}

test.after(() => fake.close())

test('parent sign-in/out reject without a request context and touch nothing', async () => {
  await assert.rejects(() => signInParent({ error: null }, loginForm()), OUTSIDE_REQUEST_SCOPE)
  await assert.rejects(() => signOutParent(), OUTSIDE_REQUEST_SCOPE)
  assert.equal(fake.requests.length, 0)
})

test('admin parent-link actions require the admin boundary before any Supabase call', async () => {
  await assert.rejects(
    () => parentLinkAction({ ok: false, error: null, message: null }, linkForm('link')),
    OUTSIDE_REQUEST_SCOPE
  )
  await assert.rejects(
    () => parentLinkAction({ ok: false, error: null, message: null }, linkForm('unlink')),
    OUTSIDE_REQUEST_SCOPE
  )
  assert.equal(fake.requests.length, 0)
})

test('parent onboarding actions stay fail-closed outside a request context', async () => {
  const pwForm = new FormData()
  pwForm.set('password', 'sandiKu2026')
  pwForm.set('passwordConfirm', 'sandiKu2026')
  pwForm.set('next', '/dasbor')
  await assert.rejects(
    () => completeParentOnboarding({ error: null }, pwForm),
    OUTSIDE_REQUEST_SCOPE
  )
  await assert.rejects(
    () => parentOnboardingAction({ ok: false, error: null, pending: null, grant: null }, linkForm('link')),
    OUTSIDE_REQUEST_SCOPE
  )
  // Neither reached the fake server: no session, no token work, no link.
  assert.equal(fake.requests.length, 0)
})

/* The login throttle the sign-in actions consult before touching Auth:
   after the per-account budget is spent the decision is local-only — no
   RPC, and the limiter itself never reaches GoTrue. */
test('login throttle denies past the budget without any auth call', async () => {
  resetRateLimitState()
  fake.requests.length = 0
  const results = []
  for (let i = 0; i < 6; i++) {
    results.push(await checkLoginRateLimit('ayah@example.id', '203.0.113.7'))
  }
  assert.equal(results.slice(0, 5).every((r) => r.allowed), true)
  assert.equal(results[5].allowed, false)
  const rpcCalls = fake.requests.filter((r) => r.path === '/rest/v1/rpc/check_rate_limit')
  // 5 allowed attempts × 2 keys (identity + ip); the 6th is a local deny.
  assert.equal(rpcCalls.length, 10)
  assert.equal(fake.requests.filter((r) => r.path.startsWith('/auth/v1/')).length, 0)
  // Distributed keys are hashed — the raw email never reaches the store.
  for (const r of rpcCalls) {
    const payload = r.body.toString('utf8')
    assert.equal(payload.includes('ayah@example.id'), false)
    assert.match(payload, /login-(id|ip):[0-9a-f]{64}/)
  }
})
