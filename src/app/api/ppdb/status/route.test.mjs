// E2E tests for POST /api/ppdb/status — run with:
//   node --test src/app/api/ppdb/status/route.test.mjs
// Same mock boundary as the documents route tests: only the Supabase HTTP
// service is faked; the route, zod parsing, credential lookup and the
// supabase-js client are all production code paths.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../../../testing/register-hooks.mjs'
import { startFakeSupabase } from '../../../../testing/fake-supabase.mjs'

process.env.NEXT_PUBLIC_DEMO_FORMS = 'false'
const fake = await startFakeSupabase()
process.env.NEXT_PUBLIC_SUPABASE_URL = fake.url
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'

const { NextRequest } = await import('next/server.js')
const { POST } = await import('./route.ts')
const { resetRateLimitState } = await import('../../../../lib/rate-limit.ts')

const REG = {
  id: '11111111-2222-3333-4444-555555555555',
  registration_number: 'REG-2026-TEST01',
  parent_phone: '0812 3456 7890',
  parent_email: 'ayah@example.id',
  parent_name: 'Budi Lestari',
  child_full_name: 'Ayu Lestari Putri',
  child_nickname: 'Ayu',
  program_applied: 'Kelompok Bermain',
  status: 'VERIFIED',
  created_at: '2026-12-01T08:00:00.000Z',
}

let ipSeq = 0

function statusRequest(body, { raw = false } = {}) {
  return new NextRequest('http://localhost/api/ppdb/status', {
    method: 'POST',
    body: raw ? body : JSON.stringify(body),
    headers: { 'x-real-ip': `10.7.0.${++ipSeq}`, 'content-type': 'application/json' },
  })
}

test.after(() => fake.close())

test.beforeEach(() => {
  fake.requests.length = 0
  fake.overrides.length = 0
  fake.tables.registrations.length = 0
  fake.tables.registration_documents.length = 0
  resetRateLimitState()
})

test('valid credentials return the status view with uploaded document kinds', async () => {
  fake.tables.registrations.push({ ...REG })
  fake.tables.registration_documents.push(
    {
      id: 'd2',
      registration_id: REG.id,
      kind: 'kartu_keluarga',
      storage_path: `${REG.id}/d2.pdf`,
      original_name: 'kk.pdf',
      mime_type: 'application/pdf',
      size_bytes: 10,
      created_at: '2026-12-02T08:00:00.000Z',
    },
    {
      id: 'd1',
      registration_id: REG.id,
      kind: 'akta_kelahiran',
      storage_path: `${REG.id}/d1.pdf`,
      original_name: 'akta.pdf',
      mime_type: 'application/pdf',
      size_bytes: 10,
      created_at: '2026-12-01T08:00:00.000Z',
    }
  )

  const res = await POST(statusRequest({ registrationNumber: ' reg-2026-test01 ', phone: '0812 3456 7890' }))
  assert.equal(res.status, 200)
  const view = await res.json()
  assert.equal(view.registrationNumber, REG.registration_number)
  assert.equal(view.childName, 'Ayu')
  assert.equal(view.program, 'Kelompok Bermain')
  assert.equal(view.status, 'VERIFIED')
  // Documents come back oldest-first; only kind + createdAt are exposed —
  // storage paths, filenames and parent PII stay off this endpoint.
  assert.deepEqual(view.documents, [
    { kind: 'akta_kelahiran', createdAt: '2026-12-01T08:00:00.000Z' },
    { kind: 'kartu_keluarga', createdAt: '2026-12-02T08:00:00.000Z' },
  ])
  assert.equal('parent_email' in view || 'parentEmail' in view, false)
})

test('wrong phone and unknown number are indistinguishable 404s', async () => {
  fake.tables.registrations.push({ ...REG })
  const wrongPhone = await POST(statusRequest({ registrationNumber: REG.registration_number, phone: '0800' }))
  const unknown = await POST(statusRequest({ registrationNumber: 'REG-2026-NOPE99', phone: '0812 3456 7890' }))
  assert.equal(wrongPhone.status, 404)
  assert.equal(unknown.status, 404)
  assert.deepEqual(await wrongPhone.json(), await unknown.json())
})

test('malformed registration number and unparseable body both fail generically', async () => {
  fake.tables.registrations.push({ ...REG })
  const badReg = await POST(statusRequest({ registrationNumber: 'x', phone: '081234567890' }))
  assert.equal(badReg.status, 404)
  const badJson = await POST(statusRequest('{nope', { raw: true }))
  assert.equal(badJson.status, 404)
})

test('document listing failure degrades to an empty list, not a failed lookup', async () => {
  fake.tables.registrations.push({ ...REG })
  fake.overrides.push(({ method, path }) =>
    method === 'GET' && path === '/rest/v1/registration_documents'
      ? { status: 500, body: { code: 'XX000', message: 'forced docs failure' } }
      : undefined
  )
  const res = await POST(statusRequest({ registrationNumber: REG.registration_number, phone: '0812 3456 7890' }))
  assert.equal(res.status, 200)
  const view = await res.json()
  assert.deepEqual(view.documents, [])
})
