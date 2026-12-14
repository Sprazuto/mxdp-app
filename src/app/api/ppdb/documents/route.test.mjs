// E2E tests for POST /api/ppdb/documents (demo mode OFF) — run with:
//   node --test src/app/api/ppdb/documents/route.test.mjs
//
// Mock boundary: ONLY src/testing/fake-supabase.mjs — a localhost HTTP server
// speaking PostgREST + Storage API. Everything above it is shipped code: the
// real route handler, the real createServiceRoleClient() and real
// @supabase/supabase-js over real HTTP, so file bytes, headers and storage
// keys on the wire are what production sends. No live Supabase is contacted.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../../../testing/register-hooks.mjs'
import { startFakeSupabase, requestCount } from '../../../../testing/fake-supabase.mjs'

// Env must be set before the route module loads: SITE.demoForms is read once
// at module scope, and the service client reads these lazily per call.
process.env.NEXT_PUBLIC_DEMO_FORMS = 'false'
const fake = await startFakeSupabase()
process.env.NEXT_PUBLIC_SUPABASE_URL = fake.url
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'

const { NextRequest } = await import('next/server.js')
const { POST } = await import('./route.ts')
const { resetRateLimitState } = await import('../../../../lib/rate-limit.ts')
const { DOCUMENTS_BUCKET, MAX_DOCUMENTS_PER_REGISTRATION } = await import(
  '../../../../lib/registration-documents.ts'
)

const REG = {
  id: '11111111-2222-3333-4444-555555555555',
  registration_number: 'REG-2026-TEST01',
  parent_phone: '0812 3456 7890',
  child_full_name: 'Ayu Lestari Putri',
  child_nickname: 'Ayu',
  program_applied: 'Kelompok Bermain',
  status: 'PENDING',
  created_at: '2026-12-01T08:00:00.000Z',
}

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x20])

let ipSeq = 0

function uploadRequest({
  registrationNumber = REG.registration_number,
  phone = '0812 3456 7890',
  kind = 'akta_kelahiran',
  file,
} = {}) {
  const form = new FormData()
  // file === undefined → default valid PDF; null → field omitted entirely.
  const filePart = file === undefined ? new File([PDF_BYTES], 'akta.pdf', { type: 'application/pdf' }) : file
  if (registrationNumber !== undefined) form.set('registrationNumber', registrationNumber)
  if (phone !== undefined) form.set('phone', phone)
  if (kind !== undefined) form.set('kind', kind)
  if (filePart) form.set('file', filePart)
  return new NextRequest('http://localhost/api/ppdb/documents', {
    method: 'POST',
    body: form,
    headers: { 'x-real-ip': `10.9.0.${++ipSeq}` },
  })
}

const restRequests = (path, method) =>
  fake.requests.filter((r) => r.method === method && r.path === `/rest/v1/${path}`)
const storageUploads = () =>
  fake.requests.filter(
    (r) => r.method === 'POST' && r.path.startsWith('/storage/v1/object/') && !r.path.includes('/object/sign/')
  )
const writes = () =>
  fake.requests.filter(
    (r) =>
      (r.method === 'POST' && (r.path.startsWith('/storage/v1/object/') || r.path === '/rest/v1/registration_documents')) ||
      r.method === 'DELETE'
  )

function seedRegistration() {
  fake.tables.registrations.push({ ...REG })
}

test.after(() => fake.close())

test.beforeEach(() => {
  fake.requests.length = 0
  fake.overrides.length = 0
  fake.tables.registrations.length = 0
  fake.tables.registration_documents.length = 0
  fake.objects.clear()
  resetRateLimitState()
})

test('valid upload: credential lookup, bytes, storage key and metadata insert are all real', async () => {
  seedRegistration()
  const res = await POST(uploadRequest())
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.success, true)
  assert.equal(body.document.kind, 'akta_kelahiran')
  assert.ok(body.document.createdAt)

  // 1. Credential lookup: real PostgREST equality on the normalized reg number.
  const lookups = restRequests('registrations', 'GET')
  assert.equal(lookups.length, 1)
  assert.equal(lookups[0].searchParams.get('registration_number'), `eq.${REG.registration_number}`)
  assert.match(lookups[0].searchParams.get('select') ?? '', /parent_phone/)
  assert.doesNotMatch(lookups[0].searchParams.get('select') ?? '', /parent_email/)

  // 2. Count check ran against the registration's documents.
  const counts = fake.requests.filter((r) => r.method === 'HEAD' && r.path === '/rest/v1/registration_documents')
  assert.equal(counts.length, 1)
  assert.equal(counts[0].searchParams.get('registration_id'), `eq.${REG.id}`)

  // 3. Actual bytes reached storage at the conventional path, with the
  //    sniffed MIME type — not the caller-supplied Content-Type.
  assert.equal(storageUploads().length, 1)
  const upload = storageUploads()[0]
  const key = upload.path.slice('/storage/v1/object/'.length)
  assert.match(key, new RegExp(`^${DOCUMENTS_BUCKET}/${REG.id}/[0-9a-f-]{36}\\.pdf$`))
  assert.equal(upload.headers['x-upsert'], 'false')
  assert.equal(upload.headers['content-type'], 'application/pdf')
  assert.deepEqual(upload.body, Buffer.from(PDF_BYTES))
  assert.ok(fake.objects.get(key)?.bytes.equals(Buffer.from(PDF_BYTES)))

  // 4. Metadata row: same storage key, sniffed mime, real byte count,
  //    sanitized original name.
  const inserts = restRequests('registration_documents', 'POST')
  assert.equal(inserts.length, 1)
  const row = JSON.parse(inserts[0].body.toString('utf8'))
  assert.equal(row.registration_id, REG.id)
  assert.equal(row.kind, 'akta_kelahiran')
  assert.equal(row.storage_path, key.slice(`${DOCUMENTS_BUCKET}/`.length))
  assert.equal(row.original_name, 'akta.pdf')
  assert.equal(row.mime_type, 'application/pdf')
  assert.equal(row.size_bytes, PDF_BYTES.length)
  assert.equal(body.document.id, row.id)
})

test('each allowed MIME type is sniffed from bytes and gets the right extension', async () => {
  const cases = [
    ['doc.pdf', 'application/pdf', PDF_BYTES, '.pdf'],
    ['foto.jpg', 'image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), '.jpg'],
    ['foto.png', 'image/png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), '.png'],
    [
      'foto.webp',
      'image/webp',
      new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBPVP8 '),
      '.webp',
    ],
  ]
  for (const [name, declaredType, bytes, ext] of cases) {
    fake.requests.length = 0
    fake.objects.clear()
    seedRegistration()
    fake.tables.registrations.length = 1
    const res = await POST(uploadRequest({ file: new File([bytes], name, { type: declaredType }) }))
    assert.equal(res.status, 200, `${name} should upload`)
    const upload = storageUploads()[0]
    assert.ok(upload.path.endsWith(ext), `${name} stored as ${ext}`)
    assert.equal(upload.headers['content-type'], declaredType)
    fake.tables.registration_documents.length = 0
  }
})

test('spoofed Content-Type: sniffed bytes win over the declared type', async () => {
  seedRegistration()
  // Caller claims application/pdf, but the bytes are a PNG.
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const res = await POST(uploadRequest({ file: new File([png], 'akta.pdf', { type: 'application/pdf' }) }))
  assert.equal(res.status, 200)
  const upload = storageUploads()[0]
  assert.ok(upload.path.endsWith('.png'))
  assert.equal(upload.headers['content-type'], 'image/png')
})

test('invalid credentials (wrong phone) → generic 404, zero writes', async () => {
  seedRegistration()
  const res = await POST(uploadRequest({ phone: '0899 0000 0000' }))
  assert.equal(res.status, 404)
  const body = await res.json()
  assert.match(body.message, /tidak cocok/)
  assert.equal(restRequests('registrations', 'GET').length, 1) // lookup ran
  assert.equal(writes().length, 0)
})

test('phone normalization: stored "0812 …" matches "+62 812-…" input', async () => {
  seedRegistration()
  const res = await POST(uploadRequest({ phone: '+62 812-3456-7890' }))
  assert.equal(res.status, 200)
})

test('malformed registration number → generic 404 and no DB round-trip', async () => {
  seedRegistration()
  const res = await POST(uploadRequest({ registrationNumber: 'REG!bogus%' }))
  assert.equal(res.status, 404)
  assert.equal(restRequests('registrations', 'GET').length, 0)
  assert.equal(writes().length, 0)
})

test('unknown registration number → generic 404, zero writes', async () => {
  seedRegistration()
  const res = await POST(uploadRequest({ registrationNumber: 'REG-2026-NOPE99' }))
  assert.equal(res.status, 404)
  assert.equal(restRequests('registrations', 'GET').length, 1)
  assert.equal(writes().length, 0)
})

test('non-allowlisted bytes (GIF masquerading as .pdf) → 415, zero writes', async () => {
  seedRegistration()
  const gif = new TextEncoder().encode('GIF89a00000000')
  const res = await POST(uploadRequest({ file: new File([gif], 'akta.pdf', { type: 'application/pdf' }) }))
  assert.equal(res.status, 415)
  const body = await res.json()
  assert.match(body.message, /PDF, JPG, PNG, atau WebP/)
  assert.equal(writes().length, 0)
})

test('file over the 4 MiB cap → 400 before any credential lookup', async () => {
  seedRegistration()
  const big = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' })
  const res = await POST(uploadRequest({ file: big }))
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.match(body.message, /4 MB/)
  assert.equal(restRequests('registrations', 'GET').length, 0)
  assert.equal(writes().length, 0)
})

test('per-registration document cap → 400 at the limit, no storage write', async () => {
  seedRegistration()
  for (let i = 0; i < MAX_DOCUMENTS_PER_REGISTRATION; i += 1) {
    fake.tables.registration_documents.push({
      id: `doc-${i}`,
      registration_id: REG.id,
      kind: 'lainnya',
      storage_path: `${REG.id}/doc-${i}.pdf`,
      original_name: `d${i}.pdf`,
      mime_type: 'application/pdf',
      size_bytes: 10,
      created_at: '2026-12-01T08:00:00.000Z',
    })
  }
  const res = await POST(uploadRequest())
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.match(body.message, /Maksimal 6 dokumen/)
  assert.equal(storageUploads().length, 0)
})

test('invalid document kind → 400, zero fake-server requests beyond rate limit', async () => {
  seedRegistration()
  const res = await POST(uploadRequest({ kind: 'pas_foto' }))
  assert.equal(res.status, 400)
  assert.equal(restRequests('registrations', 'GET').length, 0)
  assert.equal(writes().length, 0)
})

test('missing file and empty file → 400', async () => {
  seedRegistration()
  const noFile = await POST(uploadRequest({ file: null }))
  assert.equal(noFile.status, 400)
  const empty = await POST(
    uploadRequest({ file: new File([], 'kosong.pdf', { type: 'application/pdf' }) })
  )
  assert.equal(empty.status, 400)
  assert.equal(writes().length, 0)
})

test('metadata insert failure removes the already-uploaded object (no orphans)', async () => {
  seedRegistration()
  fake.overrides.push(({ method, path }) =>
    method === 'POST' && path === '/rest/v1/registration_documents'
      ? { status: 400, body: { code: '23505', message: 'forced insert failure' } }
      : undefined
  )
  const res = await POST(uploadRequest())
  assert.equal(res.status, 500)
  const removals = fake.requests.filter((r) => r.method === 'DELETE' && r.path === `/storage/v1/object/${DOCUMENTS_BUCKET}`)
  assert.equal(removals.length, 1)
  const prefixes = JSON.parse(removals[0].body.toString('utf8')).prefixes
  assert.equal(prefixes.length, 1)
  assert.match(prefixes[0], new RegExp(`^${REG.id}/[0-9a-f-]{36}\\.pdf$`))
  assert.equal(fake.objects.size, 0)
})

test('distributed rate limit denies → 429 with Retry-After, nothing else touched', async () => {
  seedRegistration()
  fake.overrides.push(({ method, path }) =>
    method === 'POST' && path === '/rest/v1/rpc/check_rate_limit'
      ? { status: 200, body: { allowed: false, retry_after_seconds: 30, remaining: 0, request_count: 99 } }
      : undefined
  )
  const res = await POST(uploadRequest())
  assert.equal(res.status, 429)
  assert.equal(res.headers.get('retry-after'), '30')
  assert.equal(restRequests('registrations', 'GET').length, 0)
  assert.equal(writes().length, 0)
})

test('missing Supabase service env → 503, zero writes', async () => {
  seedRegistration()
  const saved = process.env.SUPABASE_SERVICE_ROLE_KEY
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  try {
    const res = await POST(uploadRequest())
    assert.equal(res.status, 503)
    assert.equal(restRequests('registrations', 'GET').length, 0)
    assert.equal(writes().length, 0)
  } finally {
    process.env.SUPABASE_SERVICE_ROLE_KEY = saved
  }
})

test('original filename is sanitized before it is stored as metadata', async () => {
  seedRegistration()
  const res = await POST(
    uploadRequest({ file: new File([PDF_BYTES], '..\\..\\..\\etc\\passwd.pdf', { type: 'application/pdf' }) })
  )
  assert.equal(res.status, 200)
  const row = JSON.parse(restRequests('registration_documents', 'POST')[0].body.toString('utf8'))
  assert.equal(row.original_name, 'passwd.pdf')
  assert.equal(requestCount(fake, () => true) > 0, true)
})

/* Migration-06 coverage: the BEFORE INSERT trigger is the authoritative
   cap. The fake emulates it (sync handler = serialized inserts, same as the
   real FOR UPDATE lock produces) so these tests prove the contract: ≤6 rows
   ever exist, losers get the same 400 the pre-check returns, and every
   orphaned object is removed. The real Postgres serialization itself can
   only be verified against a live DB — see docs/PROGRESS.md gaps. */

test('DB guard reject (23514 document_count_exceeded) maps to the same 400 cap response', async () => {
  seedRegistration()
  fake.overrides.push(({ method, path }) =>
    method === 'POST' && path === '/rest/v1/registration_documents'
      ? {
          status: 400,
          body: {
            code: '23514',
            details: null,
            hint: null,
            message: `document_count_exceeded: registration ${REG.id} already has 6 documents`,
          },
        }
      : undefined
  )
  const res = await POST(uploadRequest())
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.match(body.message, /Maksimal 6 dokumen/)
  // Still cleans up the orphaned storage object.
  assert.equal(fake.objects.size, 0)
  assert.equal(
    fake.requests.filter((r) => r.method === 'DELETE' && r.path === `/storage/v1/object/${DOCUMENTS_BUCKET}`).length,
    1
  )
})

test('other CHECK violations still surface as 500, not the cap message', async () => {
  seedRegistration()
  fake.overrides.push(({ method, path }) =>
    method === 'POST' && path === '/rest/v1/registration_documents'
      ? {
          status: 400,
          body: {
            code: '23514',
            details: null,
            hint: null,
            message: 'new row violates check constraint "registration_documents_size_bytes_check"',
          },
        }
      : undefined
  )
  const res = await POST(uploadRequest())
  assert.equal(res.status, 500)
})

test('concurrent uploads: the cap stays atomic — exactly the slot count succeed', async () => {
  seedRegistration()
  // 5 documents already stored → only 1 slot remains for 3 racing uploads.
  for (let i = 0; i < MAX_DOCUMENTS_PER_REGISTRATION - 1; i += 1) {
    fake.tables.registration_documents.push({
      id: `doc-${i}`,
      registration_id: REG.id,
      kind: 'lainnya',
      storage_path: `${REG.id}/doc-${i}.pdf`,
      original_name: `d${i}.pdf`,
      mime_type: 'application/pdf',
      size_bytes: 10,
      created_at: '2026-12-01T08:00:00.000Z',
    })
  }
  const responses = await Promise.all([
    POST(uploadRequest()),
    POST(uploadRequest()),
    POST(uploadRequest()),
  ])
  const statuses = responses.map((r) => r.status).sort()
  assert.deepEqual(statuses, [200, 400, 400])
  const bodies = await Promise.all(responses.map((r) => r.json()))
  for (const body of bodies.filter((b) => b.message)) {
    assert.match(body.message, /Maksimal 6 dokumen/)
  }
  // Invariants hold regardless of which requests won: the table never
  // exceeded the cap and every losing upload's object was removed.
  assert.equal(
    fake.tables.registration_documents.filter((r) => r.registration_id === REG.id).length,
    MAX_DOCUMENTS_PER_REGISTRATION
  )
  assert.equal(fake.objects.size, 1)
})
