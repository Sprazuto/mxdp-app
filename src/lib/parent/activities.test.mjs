// Unit tests for src/lib/parent/activities.ts — run with:
//   node --test src/lib/parent/activities.test.mjs
//
// Two layers, like parent/data.test.mjs:
//   1. Stub-client tests — the injected fake records the exact PostgREST
//      calls, proving the link-scoped query shape is always applied.
//   2. Fake-server tests — a REAL @supabase/supabase-js client over real
//      HTTP against src/testing/fake-supabase.mjs. The fake does NOT
//      emulate RLS, so cross-family denial is proven here at the query
//      layer (targets filtered by linked ids, posts filtered to
//      status=eq.PUBLISHED); the DB-side policy is asserted by migration
//      08 + provision-time RLS verification.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import '../../testing/register-hooks.mjs'

const { listVisibleActivities } = await import('./activities.ts')
const { ParentDataError } = await import('./data.ts')
const { startFakeSupabase } = await import('../../testing/fake-supabase.mjs')

const PARENT_A = 'aaaaaaaa-0000-0000-0000-0000000000aa'
const PARENT_B = 'bbbbbbbb-0000-0000-0000-0000000000bb'
const REG_A = '11111111-0000-0000-0000-0000000000a1'
const REG_B = '22222222-0000-0000-0000-0000000000b2'
const POST_1 = 'dddddddd-0000-0000-0000-0000000000p1'
const POST_2 = 'dddddddd-0000-0000-0000-0000000000p2'

const REG_ROWS = [
  {
    id: REG_A,
    registration_number: 'REG-2026-AAAAAA',
    child_full_name: 'Ayu Satu',
    child_nickname: 'Ayu',
    program_applied: 'Kelompok Bermain',
    status: 'ACCEPTED',
    created_at: '2026-12-01T08:00:00.000Z',
  },
  {
    id: REG_B,
    registration_number: 'REG-2026-BBBBBB',
    child_full_name: 'Bima Dua',
    child_nickname: null,
    program_applied: 'TK A',
    status: 'ACCEPTED',
    created_at: '2026-12-02T08:00:00.000Z',
  },
]

function stubClient({ linkRows = [], regRows = [], targetRows = [], postRows = [], error = null } = {}) {
  const calls = []
  const resultFor = (table) =>
    table === 'registration_parents'
      ? linkRows
      : table === 'registrations'
        ? regRows
        : table === 'activity_post_targets'
          ? targetRows
          : postRows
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
      return builder(resultFor(table))
    },
  }
}

const LINKED_REG_A = {
  id: REG_A,
  created_at: '2026-12-01T08:00:00.000Z',
  registration_number: 'REG-2026-AAAAAA',
  child_full_name: 'Ayu Satu',
  child_nickname: 'Ayu',
  program_applied: 'Kelompok Bermain',
  status: 'ACCEPTED',
}

test('no linked registrations short-circuits: activity tables are never queried', async () => {
  const client = stubClient({ linkRows: [] })
  const rows = await listVisibleActivities(client, PARENT_A)
  assert.deepEqual(rows, [])
  const tables = client.calls.filter((c) => c[0] === 'from').map((c) => c[1])
  assert.deepEqual(tables, ['registration_parents'])
})

test('target reads are constrained to the caller-linked registration ids', async () => {
  const client = stubClient({
    linkRows: [{ registration_id: REG_A }],
    regRows: [LINKED_REG_A],
    targetRows: [],
  })
  await listVisibleActivities(client, PARENT_A)
  const targetIn = client.calls.find((c) => c[0] === 'in' && Array.isArray(c[2]))
  const targetSelectIdx = client.calls.findIndex(
    (c) => c[0] === 'from' && c[1] === 'activity_post_targets'
  )
  assert.ok(targetSelectIdx >= 0)
  // The .in() on registration_id must come after the targets query starts.
  const inCall = client.calls.slice(targetSelectIdx).find((c) => c[0] === 'in')
  assert.deepEqual(inCall[1], 'registration_id')
  assert.deepEqual(inCall[2], [REG_A])
  assert.ok(targetIn)
})

test('the post read filters to PUBLISHED and the granted column set only', async () => {
  const client = stubClient({
    linkRows: [{ registration_id: REG_A }],
    regRows: [LINKED_REG_A],
    targetRows: [{ post_id: POST_1, registration_id: REG_A }],
    postRows: [],
  })
  await listVisibleActivities(client, PARENT_A)
  const postsIdx = client.calls.findIndex((c) => c[0] === 'from' && c[1] === 'activity_posts')
  const after = client.calls.slice(postsIdx)
  const eqStatus = after.find((c) => c[0] === 'eq' && c[1] === 'status')
  assert.deepEqual(eqStatus, ['eq', 'status', 'PUBLISHED'])
  const select = after.find((c) => c[0] === 'select')
  assert.doesNotMatch(select[1], /created_by|updated_at/)
})

test('posts with no targets resolve to an empty feed without a post query', async () => {
  const client = stubClient({
    linkRows: [{ registration_id: REG_A }],
    regRows: [LINKED_REG_A],
    targetRows: [],
  })
  const rows = await listVisibleActivities(client, PARENT_A)
  assert.deepEqual(rows, [])
  assert.equal(
    client.calls.filter((c) => c[0] === 'from' && c[1] === 'activity_posts').length,
    0
  )
})

test('Supabase errors surface as ParentDataError (non-missing-table)', async () => {
  const client = stubClient({
    linkRows: [{ registration_id: REG_A }],
    regRows: [LINKED_REG_A],
    error: { message: 'rls denied' },
  })
  await assert.rejects(() => listVisibleActivities(client, PARENT_A), ParentDataError)
})

// --- Real client over real HTTP (fake Supabase server, still no live DB) ---

test('integration: a parent only gets published posts targeted at their own links', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push(...REG_ROWS.map((r) => ({ ...r })))
    fake.tables.registration_parents.push(
      { registration_id: REG_A, parent_user_id: PARENT_A, linked_at: '2026-12-10T08:00:00.000Z', linked_by: null },
      { registration_id: REG_B, parent_user_id: PARENT_B, linked_at: '2026-12-10T08:00:00.000Z', linked_by: null }
    )
    // POST_1 targets REG_A (parent A's child); POST_2 targets REG_B (not A's).
    fake.tables.activity_posts.push(
      {
        id: POST_1,
        created_at: '2026-12-12T08:00:00.000Z',
        updated_at: '2026-12-12T08:00:00.000Z',
        activity_date: '2026-12-12',
        title: 'Bermain sensorik',
        body: 'Anak bermain pasir.',
        status: 'PUBLISHED',
        published_at: '2026-12-12T09:00:00.000Z',
        created_by: null,
      },
      {
        id: POST_2,
        created_at: '2026-12-13T08:00:00.000Z',
        updated_at: '2026-12-13T08:00:00.000Z',
        activity_date: '2026-12-13',
        title: 'Bukan untuk Ayu',
        body: 'Hanya untuk Bima.',
        status: 'PUBLISHED',
        published_at: '2026-12-13T09:00:00.000Z',
        created_by: null,
      },
      {
        id: 'dddddddd-0000-0000-0000-0000000000d1',
        created_at: '2026-12-13T08:00:00.000Z',
        updated_at: '2026-12-13T08:00:00.000Z',
        activity_date: '2026-12-13',
        title: 'Draf untuk Ayu',
        body: 'Belum terbit.',
        status: 'DRAFT',
        published_at: null,
        created_by: null,
      }
    )
    fake.tables.activity_post_targets.push(
      { post_id: POST_1, registration_id: REG_A },
      { post_id: POST_2, registration_id: REG_B },
      { post_id: 'dddddddd-0000-0000-0000-0000000000d1', registration_id: REG_A }
    )
    const client = createClient(fake.url, 'test-anon-key')

    const forA = await listVisibleActivities(client, PARENT_A)
    // Only POST_1: POST_2 targets an unlinked registration, the DRAFT row is
    // filtered out even though it targets a linked one.
    assert.deepEqual(
      forA.map((p) => p.id),
      [POST_1]
    )
    assert.deepEqual(forA[0].childNames, ['Ayu'])

    // Parent B sees only their own child's post.
    const forB = await listVisibleActivities(client, PARENT_B)
    assert.deepEqual(
      forB.map((p) => p.id),
      [POST_2]
    )
    assert.deepEqual(forB[0].childNames, ['Bima'])

    // An account with no links sees nothing.
    assert.deepEqual(
      await listVisibleActivities(client, 'cccccccc-0000-0000-0000-0000000000cc'),
      []
    )
  } finally {
    await fake.close()
  }
})
