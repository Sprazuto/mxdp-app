// Demo-mode guard for POST /api/ppdb/documents — run with:
//   node --test src/app/api/ppdb/documents/route.demo.test.mjs
//
// NEXT_PUBLIC_DEMO_FORMS is deliberately left unset (SITE.demoForms defaults
// to ON). The fake Supabase records every request, so "no writes" here means
// the handler never even opened a socket — stronger than intercepting browser
// traffic, because nothing downstream of the route can fire.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../../../testing/register-hooks.mjs'
import { startFakeSupabase } from '../../../../testing/fake-supabase.mjs'

const fake = await startFakeSupabase()
process.env.NEXT_PUBLIC_SUPABASE_URL = fake.url
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'

const { NextRequest } = await import('next/server.js')
const { POST } = await import('./route.ts')

test.after(() => fake.close())

test('demo mode: valid-looking upload returns 503 and the backend sees nothing', async () => {
  const form = new FormData()
  form.set('registrationNumber', 'REG-2026-TEST01')
  form.set('phone', '0812 3456 7890')
  form.set('kind', 'akta_kelahiran')
  form.set(
    'file',
    new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'akta.pdf', { type: 'application/pdf' })
  )
  const req = new NextRequest('http://localhost/api/ppdb/documents', {
    method: 'POST',
    body: form,
    headers: { 'x-real-ip': '10.8.0.1' },
  })
  const res = await POST(req)
  assert.equal(res.status, 503)
  const body = await res.json()
  assert.match(body.message, /demo/i)
  // The demo guard runs before rate limiting, credential lookup and storage —
  // prove literally zero requests reached the Supabase boundary.
  assert.equal(fake.requests.length, 0)
  assert.equal(fake.objects.size, 0)
  assert.equal(fake.tables.registration_documents.length, 0)
})
