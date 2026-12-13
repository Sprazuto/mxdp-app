// Unit tests for src/lib/supabase/registration-lookup.ts — run with:
//   node --test src/lib/supabase/registration-lookup.test.mjs
//
// Two layers, deliberately separated:
//   1. Stub-client tests — the injected fake records the exact PostgREST
//      calls, and proves the invalid-format path never reaches the DB.
//   2. Fake-server tests — a REAL @supabase/supabase-js client over real
//      HTTP against src/testing/fake-supabase.mjs, still zero live Supabase.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import { findRegistrationByCredentials } from './registration-lookup.ts'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

function stubClient({ data = null, error = null } = {}) {
  const calls = []
  const builder = {
    select: (cols) => (calls.push(['select', cols]), builder),
    eq: (col, val) => (calls.push(['eq', col, val]), builder),
    maybeSingle: () => Promise.resolve({ data, error }),
  }
  return { calls, from: (t) => (calls.push(['from', t]), builder) }
}

const ROW = {
  id: '11111111-2222-3333-4444-555555555555',
  registration_number: 'REG-2026-TEST01',
  parent_phone: '0812 3456 7890',
  child_full_name: 'Ayu Lestari Putri',
  child_nickname: 'Ayu',
  program_applied: 'Kelompok Bermain',
  status: 'PENDING',
  created_at: '2026-12-01T08:00:00.000Z',
}

test('invalid registration number returns null before touching the DB', async () => {
  const client = stubClient({ data: ROW })
  assert.equal(await findRegistrationByCredentials(client, 'bad!format', '0812'), null)
  assert.equal(client.calls.length, 0)
})

test('matching credentials return the registration row', async () => {
  const client = stubClient({ data: ROW })
  const found = await findRegistrationByCredentials(client, ' reg-2026-test01 ', '0812 3456 7890')
  assert.equal(found.id, ROW.id)
  assert.deepEqual(client.calls[0], ['from', 'registrations'])
  assert.equal(client.calls[1][0], 'select')
  // The lookup surface must stay minimal — no email, no notes.
  assert.match(client.calls[1][1], /parent_phone/)
  assert.doesNotMatch(client.calls[1][1], /parent_email|notes/)
  assert.deepEqual(client.calls[2], ['eq', 'registration_number', 'REG-2026-TEST01'])
})

test('every mismatch mode is the same null: bad phone, no row, DB error', async () => {
  const found = stubClient({ data: ROW })
  assert.equal(await findRegistrationByCredentials(found, ROW.registration_number, '0899'), null)

  const empty = stubClient({ data: null })
  assert.equal(await findRegistrationByCredentials(empty, ROW.registration_number, '0812 3456 7890'), null)

  const failing = stubClient({ error: { code: 'XX000', message: 'db down' } })
  assert.equal(await findRegistrationByCredentials(failing, ROW.registration_number, '0812 3456 7890'), null)
})

test('phone comparison normalizes both sides (0↔62, punctuation ignored)', async () => {
  const client = stubClient({ data: ROW })
  assert.ok(await findRegistrationByCredentials(client, ROW.registration_number, '+62 812-3456-7890'))
  const client2 = stubClient({ data: { ...ROW, parent_phone: '+62 812-3456-7890' } })
  const found = await findRegistrationByCredentials(client2, ROW.registration_number, '081234567890')
  assert.equal(found.id, ROW.id)
})

// --- Real client over real HTTP (fake Supabase server, still no live DB) ---

test('integration: real supabase-js issues the PostgREST query and maps the row', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push({ ...ROW, parent_email: 'ayah@x.id', notes: 'internal only' })
    const client = createClient(fake.url, 'test-service-role')
    const found = await findRegistrationByCredentials(client, ROW.registration_number, '62 812 3456 7890')
    assert.equal(found.registration_number, ROW.registration_number)
    const req = fake.requests.find((r) => r.path === '/rest/v1/registrations')
    assert.equal(req.searchParams.get('registration_number'), `eq.${ROW.registration_number}`)

    const miss = await findRegistrationByCredentials(client, ROW.registration_number, '0819')
    assert.equal(miss, null)
  } finally {
    await fake.close()
  }
})
