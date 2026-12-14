// Fail-closed boundary tests for the admin document server actions — run with:
//   node --test src/lib/admin/actions.test.mjs
//
// The actions live in a 'use server' module and every one calls requireAdmin()
// before touching applicant data. Invoked outside an authenticated request
// context, `cookies()` throws next-dynamic-api-wrong-context — the point of
// this test is that the failure happens BEFORE any Supabase call, which the
// fake server's request log proves. Anonymous callers can never reach
// createDocumentSignedUrl: not through the page (proxy redirects them, see
// e2e/admin.spec.ts) and not through the action boundary.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../testing/register-hooks.mjs'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

const fake = await startFakeSupabase()
process.env.NEXT_PUBLIC_SUPABASE_URL = fake.url
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.ADMIN_EMAILS = 'admin@example.id'

const {
  createDocumentDownloadUrlAction,
  deleteDocumentAction,
  updateRegistrationStatusAction,
} = await import('./actions.ts')

const OUTSIDE_REQUEST_SCOPE = /outside a request scope|NEXT_REDIRECT/

test.after(() => fake.close())

test('document download/delete actions reject without a session and touch nothing', async () => {
  await assert.rejects(() => createDocumentDownloadUrlAction('doc-1'), OUTSIDE_REQUEST_SCOPE)
  await assert.rejects(() => deleteDocumentAction('doc-1'), OUTSIDE_REQUEST_SCOPE)
  await assert.rejects(() => updateRegistrationStatusAction('reg-1', 'VERIFIED'), OUTSIDE_REQUEST_SCOPE)
  // Nothing reached the Supabase boundary — no auth call, no signed URL, no
  // storage operation, no row read or write.
  assert.equal(fake.requests.length, 0)
})
