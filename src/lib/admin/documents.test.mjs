// Unit tests for src/lib/admin/documents.ts — run with:
//   node --test src/lib/admin/documents.test.mjs
//
// Two layers, deliberately separated:
//   1. Stub-client tests — the injected fake records the exact calls and
//      simulates PostgREST/Storage error payloads (incl. the migration-05
//      missing-table edge).
//   2. Fake-server tests — a REAL supabase-js client over real HTTP against
//      src/testing/fake-supabase.mjs, so the signed-URL contract (60 s TTL,
//      download flag, byte-for-byte retrieval) is verified on the wire.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import {
  createDocumentSignedUrl,
  deleteRegistrationDocument,
  DOCUMENTS_BUCKET,
  getRegistrationDocument,
  listRegistrationDocuments,
  SIGNED_URL_TTL_SECONDS,
} from './documents.ts'
import { AdminDataError } from './data.ts'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

function stubClient({
  rows = [],
  error = null,
  signResult = { data: { signedUrl: 'https://fake.local/signed' }, error: null },
  removeError = null,
  deleteError = null,
} = {}) {
  const calls = { tables: [], filters: [], order: null, storage: [] }
  const builder = {
    select: () => builder,
    eq: (col, val) => (calls.filters.push([col, val]), builder),
    order: (col, opts) => ((calls.order = [col, opts]), builder),
    delete: () => ({
      eq: () => {
        calls.filters.push(['delete', 'eq'])
        return Promise.resolve({ error: deleteError })
      },
    }),
    maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error }),
    then: (onFulfilled, onRejected) => Promise.resolve({ data: rows, error }).then(onFulfilled, onRejected),
  }
  return {
    calls,
    from: (t) => (calls.tables.push(t), builder),
    storage: {
      from: (bucket) => ({
        createSignedUrl: (path, ttl, opts) => {
          calls.storage.push(['sign', bucket, path, ttl, opts])
          return Promise.resolve(signResult)
        },
        remove: (paths) => {
          calls.storage.push(['remove', bucket, paths])
          return Promise.resolve({ error: removeError })
        },
      }),
    },
  }
}

const DOC = {
  id: 'doc-1',
  registration_id: '11111111-2222-3333-4444-555555555555',
  kind: 'akta_kelahiran',
  storage_path: 'reg-1/doc-1.pdf',
  original_name: 'akta.pdf',
  mime_type: 'application/pdf',
  size_bytes: 7,
  created_at: '2026-12-01T08:00:00.000Z',
}

test('listRegistrationDocuments filters by registration and orders newest-first', async () => {
  const client = stubClient({ rows: [DOC] })
  const docs = await listRegistrationDocuments(client, DOC.registration_id)
  assert.deepEqual(docs, [DOC])
  assert.deepEqual(client.calls.tables, ['registration_documents'])
  assert.deepEqual(client.calls.filters, [['registration_id', DOC.registration_id]])
  assert.deepEqual(client.calls.order, ['created_at', { ascending: false }])
})

test('a missing migration-05 table reads as an empty list, never a crash', async () => {
  for (const error of [
    { code: 'PGRST205', message: "Could not find the table 'public.registration_documents' in the schema cache" },
    { code: '42P01', message: 'relation "public.registration_documents" does not exist' },
    { message: 'registration_documents does not exist' },
  ]) {
    const docs = await listRegistrationDocuments(stubClient({ error }))
    assert.deepEqual(docs, [])
  }
})

test('other list errors propagate as AdminDataError', async () => {
  await assert.rejects(
    () => listRegistrationDocuments(stubClient({ error: { code: '57014', message: 'timeout' } })),
    (e) => e instanceof AdminDataError && e.message === 'timeout'
  )
})

test('getRegistrationDocument returns the row or null', async () => {
  assert.deepEqual(await getRegistrationDocument(stubClient({ rows: [DOC] }), DOC.id), DOC)
  assert.equal(await getRegistrationDocument(stubClient({ rows: [] }), 'nope'), null)
})

test('createDocumentSignedUrl signs the private bucket path for 60 s as a download', async () => {
  const client = stubClient()
  const url = await createDocumentSignedUrl(client, DOC.storage_path)
  assert.equal(url, 'https://fake.local/signed')
  const [call] = client.calls.storage
  assert.deepEqual(call, ['sign', DOCUMENTS_BUCKET, DOC.storage_path, SIGNED_URL_TTL_SECONDS, { download: true }])
  assert.equal(SIGNED_URL_TTL_SECONDS, 60)
})

test('createDocumentSignedUrl converts storage errors to AdminDataError', async () => {
  const client = stubClient({ signResult: { data: null, error: { message: 'object missing' } } })
  await assert.rejects(
    () => createDocumentSignedUrl(client, DOC.storage_path),
    (e) => e instanceof AdminDataError && e.message === 'object missing'
  )
})

test('deleteRegistrationDocument removes the object before the row', async () => {
  const client = stubClient()
  await deleteRegistrationDocument(client, DOC)
  assert.deepEqual(client.calls.storage, [['remove', DOCUMENTS_BUCKET, [DOC.storage_path]]])
  assert.deepEqual(client.calls.tables, ['registration_documents'])
  assert.ok(client.calls.filters.some((f) => f[0] === 'delete'))
})

test('deleteRegistrationDocument fails before the row delete when storage fails', async () => {
  const client = stubClient({ removeError: { message: 'storage gone' } })
  await assert.rejects(() => deleteRegistrationDocument(client, DOC), AdminDataError)
  assert.equal(client.calls.tables.length, 0)
})

// --- Real client over real HTTP (fake Supabase server, still no live DB) ---

test('integration: list → sign → download returns the stored bytes verbatim', async () => {
  const fake = await startFakeSupabase()
  try {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0xde, 0xad])
    fake.objects.set(`${DOCUMENTS_BUCKET}/${DOC.storage_path}`, { bytes: Buffer.from(bytes), contentType: 'application/pdf' })
    const older = { ...DOC, id: 'doc-0', storage_path: 'reg-1/doc-0.pdf', created_at: '2026-11-30T08:00:00.000Z' }
    fake.tables.registration_documents.push(older, DOC)

    const client = createClient(fake.url, 'test-service-role')
    const docs = await listRegistrationDocuments(client, DOC.registration_id)
    assert.deepEqual(docs.map((d) => d.id), ['doc-1', 'doc-0'])

    const doc = await getRegistrationDocument(client, 'doc-1')
    assert.equal(doc.storage_path, DOC.storage_path)

    const url = await createDocumentSignedUrl(client, doc.storage_path)
    assert.ok(url.startsWith(`${fake.url}/storage/v1/object/sign/${DOCUMENTS_BUCKET}/`))
    assert.ok(url.includes('token='))
    assert.ok(url.includes('download='))

    const dl = await fetch(url)
    assert.equal(dl.status, 200)
    assert.equal(dl.headers.get('content-disposition'), 'attachment')
    assert.deepEqual(new Uint8Array(await dl.arrayBuffer()), bytes)
  } finally {
    await fake.close()
  }
})

test('integration: deleteRegistrationDocument removes row and object', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.objects.set(`${DOCUMENTS_BUCKET}/${DOC.storage_path}`, { bytes: Buffer.from('x'), contentType: 'application/pdf' })
    fake.tables.registration_documents.push({ ...DOC })
    const client = createClient(fake.url, 'test-service-role')
    await deleteRegistrationDocument(client, DOC)
    assert.equal(fake.objects.size, 0)
    assert.equal(fake.tables.registration_documents.length, 0)
  } finally {
    await fake.close()
  }
})
