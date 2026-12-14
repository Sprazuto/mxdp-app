// Unit tests for src/lib/parent/data.ts — run with:
//   node --test src/lib/parent/data.test.mjs
//
// Two layers, like registration-lookup.test.mjs:
//   1. Stub-client tests — the injected fake records the exact PostgREST
//      calls, proving the owner filter is always applied.
//   2. Fake-server tests — a REAL @supabase/supabase-js client over real
//      HTTP against src/testing/fake-supabase.mjs. The fake does NOT emulate
//      RLS, so cross-parent denial is proven here at the query layer
//      (parent_user_id=eq.<uid> on every link read); the DB-side policy is
//      asserted by migration 07 + provision-time RLS verification.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import { listLinkedRegistrations, ParentDataError } from './data.ts'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

const PARENT_A = 'aaaaaaaa-0000-0000-0000-0000000000aa'
const PARENT_B = 'bbbbbbbb-0000-0000-0000-0000000000bb'
const REG_A = '11111111-0000-0000-0000-0000000000a1'
const REG_B = '22222222-0000-0000-0000-0000000000b2'
const REG_C = '33333333-0000-0000-0000-0000000000c3'

const REG_ROWS = [
  {
    id: REG_A,
    registration_number: 'REG-2026-AAAAAA',
    child_full_name: 'Ayu Satu',
    child_nickname: 'Ayu',
    program_applied: 'Kelompok Bermain',
    status: 'VERIFIED',
    created_at: '2026-12-01T08:00:00.000Z',
    parent_phone: '0812',
    parent_email: 'a@x.id',
    notes: 'internal',
  },
  {
    id: REG_B,
    registration_number: 'REG-2026-BBBBBB',
    child_full_name: 'Bima Dua',
    child_nickname: null,
    program_applied: 'TK A',
    status: 'PENDING',
    created_at: '2026-12-02T08:00:00.000Z',
  },
  {
    id: REG_C,
    registration_number: 'REG-2026-CCCCCC',
    child_full_name: 'Citra Tiga',
    child_nickname: 'Cici',
    program_applied: 'TK B',
    status: 'ACCEPTED',
    created_at: '2026-12-03T08:00:00.000Z',
  },
]

function stubClient({ linkRows = [], regRows = [], error = null } = {}) {
  const calls = []
  const builder = (result) => ({
    select: (cols) => (calls.push(['select', cols]), builder(result)),
    eq: (col, val) => (calls.push(['eq', col, val]), builder(result)),
    in: (col, vals) => (calls.push(['in', col, vals]), builder(result)),
    order: (col, opts) => (calls.push(['order', col, opts]), builder(result)),
    limit: (n) => (calls.push(['limit', n]), builder(result)),
    then: (onFulfilled, onRejected) =>
      Promise.resolve({ data: result, error }).then(onFulfilled, onRejected),
  })
  return {
    calls,
    from(table) {
      calls.push(['from', table])
      return builder(table === 'registration_parents' ? linkRows : regRows)
    },
  }
}

test('every link query is explicitly scoped to the caller user id', async () => {
  const client = stubClient({ linkRows: [{ registration_id: REG_A }], regRows: [REG_ROWS[0]] })
  await listLinkedRegistrations(client, PARENT_A)
  assert.deepEqual(client.calls[0], ['from', 'registration_parents'])
  assert.deepEqual(client.calls[1], ['select', 'registration_id'])
  assert.deepEqual(client.calls[2], ['eq', 'parent_user_id', PARENT_A])
})

test('the registration read only selects the migration-07 granted columns', async () => {
  const client = stubClient({ linkRows: [{ registration_id: REG_A }], regRows: [REG_ROWS[0]] })
  await listLinkedRegistrations(client, PARENT_A)
  const selectCall = client.calls.find((c) => c[0] === 'select' && c[1] !== 'registration_id')
  assert.doesNotMatch(selectCall[1], /parent_name|parent_phone|parent_email|notes|child_dob|gender/)
})

test('no links short-circuits: registrations are never queried', async () => {
  const client = stubClient({ linkRows: [] })
  const rows = await listLinkedRegistrations(client, PARENT_A)
  assert.deepEqual(rows, [])
  assert.equal(client.calls.filter((c) => c[0] === 'from' && c[1] === 'registrations').length, 0)
})

test('Supabase errors surface as ParentDataError', async () => {
  const client = stubClient({ error: { message: 'rls denied' } })
  await assert.rejects(() => listLinkedRegistrations(client, PARENT_A), ParentDataError)
})

// --- Real client over real HTTP (fake Supabase server, still no live DB) ---

test('integration: a parent only ever reads their own linked registrations', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push(...REG_ROWS.map((r) => ({ ...r })))
    fake.tables.registration_parents.push(
      { registration_id: REG_A, parent_user_id: PARENT_A, linked_at: '2026-12-10T08:00:00.000Z', linked_by: null },
      { registration_id: REG_C, parent_user_id: PARENT_A, linked_at: '2026-12-11T08:00:00.000Z', linked_by: null },
      { registration_id: REG_B, parent_user_id: PARENT_B, linked_at: '2026-12-10T08:00:00.000Z', linked_by: null }
    )
    const client = createClient(fake.url, 'test-anon-key')

    // Parent A: linked to REG_A + REG_C — REG_B is parent B's and must not appear.
    const forA = await listLinkedRegistrations(client, PARENT_A)
    assert.deepEqual(
      forA.map((r) => r.registration_number).sort(),
      ['REG-2026-AAAAAA', 'REG-2026-CCCCCC']
    )
    assert.equal(forA.some((r) => r.id === REG_B), false)

    // The wire requests prove the scoping: links query carries the caller's
    // uid, the registrations query only ever asks for linked ids.
    const linkReq = fake.requests.find((r) => r.path === '/rest/v1/registration_parents')
    assert.equal(linkReq.searchParams.get('parent_user_id'), `eq.${PARENT_A}`)
    const regReq = fake.requests.find((r) => r.path === '/rest/v1/registrations')
    assert.match(regReq.searchParams.get('id') ?? '', /^in\./)
    assert.doesNotMatch(regReq.searchParams.get('id') ?? '', new RegExp(REG_B))

    // Parent B: linked to REG_B only.
    const forB = await listLinkedRegistrations(client, PARENT_B)
    assert.deepEqual(forB.map((r) => r.registration_number), ['REG-2026-BBBBBB'])

    // An unlinked account sees nothing at all.
    fake.requests.length = 0
    const forNobody = await listLinkedRegistrations(client, '00000000-dead-beef-0000-0000000000ff')
    assert.deepEqual(forNobody, [])
    assert.equal(
      fake.requests.filter((r) => r.path === '/rest/v1/registrations').length,
      0
    )
  } finally {
    await fake.close()
  }
})

// --- Attendance (migration 09) ----------------------------------------------
//
// Same scoping contract as the registration read: the .in() filter mirrors
// the RLS EXISTS on registration_parents, and the select list is exactly the
// migration-09 column grant — asking for audit columns would 400 at
// PostgREST.

import { listLinkedAttendance } from './data.ts'

const ATT_ROWS = [
  {
    id: 'att-a1',
    registration_id: REG_A,
    attendance_date: '2026-12-11',
    session: 'PAGI',
    status: 'HADIR',
    notes: null,
    recorded_by: 'hidden-from-parents',
    updated_by: 'hidden-from-parents',
  },
  {
    id: 'att-a2',
    registration_id: REG_A,
    attendance_date: '2026-12-12',
    session: 'PAGI',
    status: 'SAKIT',
    notes: 'demam — dijemput lebih awal',
    recorded_by: 'hidden-from-parents',
    updated_by: 'hidden-from-parents',
  },
  {
    id: 'att-b1',
    registration_id: REG_B,
    attendance_date: '2026-12-11',
    session: 'SIANG',
    status: 'ALPA',
    notes: 'tanpa kabar',
    recorded_by: 'hidden-from-parents',
    updated_by: 'hidden-from-parents',
  },
]

function attStub({ linkRows = [], attRows = [], error = null } = {}) {
  const calls = []
  const builder = (result) => ({
    select: (cols) => (calls.push(['select', cols]), builder(result)),
    eq: (col, val) => (calls.push(['eq', col, val]), builder(result)),
    in: (col, vals) => (calls.push(['in', col, vals]), builder(result)),
    order: (col, opts) => (calls.push(['order', col, opts]), builder(result)),
    limit: (n) => (calls.push(['limit', n]), builder(result)),
    then: (onFulfilled, onRejected) =>
      Promise.resolve({ data: result, error }).then(onFulfilled, onRejected),
  })
  return {
    calls,
    from(table) {
      calls.push(['from', table])
      return builder(table === 'registration_parents' ? linkRows : attRows)
    },
  }
}

test('attendance read stays inside the migration-09 column grant', async () => {
  const client = attStub({ linkRows: [{ registration_id: REG_A }], attRows: [ATT_ROWS[0]] })
  await listLinkedAttendance(client, PARENT_A)
  const selectCall = client.calls.find(
    (c) => c[0] === 'select' && c[1] !== 'registration_id'
  )
  assert.equal(
    selectCall[1],
    'id, registration_id, attendance_date, session, status, notes'
  )
  assert.doesNotMatch(selectCall[1], /recorded_by|updated_by|created_at|updated_at/)
})

test('attendance read is filtered to the caller\'s linked registrations', async () => {
  const client = attStub({ linkRows: [{ registration_id: REG_A }], attRows: [ATT_ROWS[0]] })
  await listLinkedAttendance(client, PARENT_A)
  assert.deepEqual(client.calls[0], ['from', 'registration_parents'])
  assert.deepEqual(client.calls[2], ['eq', 'parent_user_id', PARENT_A])
  const inCall = client.calls.find((c) => c[0] === 'in')
  assert.deepEqual(inCall, ['in', 'registration_id', [REG_A]])
})

test('no links short-circuits attendance: table is never queried', async () => {
  const client = attStub({ linkRows: [] })
  const rows = await listLinkedAttendance(client, PARENT_A)
  assert.deepEqual(rows, [])
  assert.equal(
    client.calls.filter((c) => c[0] === 'from' && c[1] === 'attendance_entries').length,
    0
  )
})

test('integration: a parent only ever reads attendance for linked children', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.attendance_entries.push(...ATT_ROWS.map((r) => ({ ...r })))
    fake.tables.registration_parents.push(
      { registration_id: REG_A, parent_user_id: PARENT_A, linked_at: '2026-12-10T08:00:00.000Z', linked_by: null },
      { registration_id: REG_B, parent_user_id: PARENT_B, linked_at: '2026-12-10T08:00:00.000Z', linked_by: null }
    )
    const client = createClient(fake.url, 'test-anon-key')

    // Parent A: linked to REG_A — att-b1 (parent B's child) must not appear.
    const forA = await listLinkedAttendance(client, PARENT_A)
    assert.deepEqual(
      forA.map((r) => r.id).sort(),
      ['att-a1', 'att-a2']
    )
    const attReq = fake.requests.find((r) => r.path === '/rest/v1/attendance_entries')
    assert.match(attReq.searchParams.get('registration_id') ?? '', /^in\./)
    assert.doesNotMatch(attReq.searchParams.get('registration_id') ?? '', new RegExp(REG_B))
    // The select param on the wire carries only the granted columns.
    assert.equal(
      attReq.searchParams.get('select'),
      'id,registration_id,attendance_date,session,status,notes'
    )

    // Parent B sees only their own child's rows.
    const forB = await listLinkedAttendance(client, PARENT_B)
    assert.deepEqual(forB.map((r) => r.id), ['att-b1'])

    // An unlinked account reads nothing — the table is never queried.
    fake.requests.length = 0
    const forNobody = await listLinkedAttendance(client, '00000000-dead-beef-0000-0000000000ff')
    assert.deepEqual(forNobody, [])
    assert.equal(
      fake.requests.filter((r) => r.path === '/rest/v1/attendance_entries').length,
      0
    )
  } finally {
    await fake.close()
  }
})
