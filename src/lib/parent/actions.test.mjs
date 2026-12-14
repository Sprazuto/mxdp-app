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

const { signInParent, signOutParent } = await import('./actions.ts')
const { parentLinkAction } = await import('../admin/actions.ts')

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
