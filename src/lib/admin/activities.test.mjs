// Unit tests for src/lib/admin/activities.ts — run with:
//   node --test src/lib/admin/activities.test.mjs
//
// Two layers, like parent/data.test.mjs:
//   1. Pure tests — validation/normalization logic, no client at all.
//   2. Fake-server tests — a REAL @supabase/supabase-js client over real
//      HTTP against src/testing/fake-supabase.mjs (no live DB). The fake
//      does NOT emulate RLS; the DB-side policy is migration 08's job and
//      is asserted at provision time, not here.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import '../../testing/register-hooks.mjs'

const {
  createActivityPost,
  deleteActivityPost,
  getActivityPost,
  isValidActivityDate,
  listActivityPosts,
  listActivityTargetIds,
  resolvePublishedAt,
  setActivityTargets,
  updateActivityPost,
  validateActivityInput,
} = await import('./activities.ts')
const { AdminDataError } = await import('./data.ts')

const { startFakeSupabase } = await import('../../testing/fake-supabase.mjs')

const REG_A = '11111111-0000-0000-0000-0000000000a1'
const REG_B = '22222222-0000-0000-0000-0000000000b2'
const ADMIN = '99999999-0000-0000-0000-0000000000ad'
const NOW = '2026-12-14T08:00:00.000Z'

const validRaw = {
  activityDate: '2026-12-14',
  title: 'Bermain sensorik',
  body: 'Anak-anak bermain pasir dan air hari ini.',
  status: 'DRAFT',
  targets: [REG_A],
}

// --- Pure validation --------------------------------------------------------

test('a fully valid form normalizes to ActivityInput', () => {
  const result = validateActivityInput({ ...validRaw, title: '  Judul  ' })
  assert.equal(result.ok, true)
  assert.equal(result.value.title, 'Judul')
  assert.equal(result.value.status, 'DRAFT')
  assert.deepEqual(result.value.targets, [REG_A])
})

test('duplicate and blank targets are deduped/removed', () => {
  const result = validateActivityInput({
    ...validRaw,
    targets: [REG_A, '', ' ', REG_A, REG_B],
  })
  assert.equal(result.ok, true)
  assert.deepEqual(result.value.targets, [REG_A, REG_B])
})

test('publishing with zero targets is refused', () => {
  const result = validateActivityInput({ ...validRaw, status: 'PUBLISHED', targets: [] })
  assert.equal(result.ok, false)
})

test('a draft may have zero targets', () => {
  const result = validateActivityInput({ ...validRaw, targets: [] })
  assert.equal(result.ok, true)
  assert.deepEqual(result.value.targets, [])
})

test('bad date, empty title/body, unknown status, non-uuid target all fail', () => {
  for (const raw of [
    { ...validRaw, activityDate: '14/12/2026' },
    { ...validRaw, activityDate: '2026-02-30' },
    { ...validRaw, activityDate: '' },
    { ...validRaw, title: '   ' },
    { ...validRaw, title: 'x'.repeat(121) },
    { ...validRaw, body: ' ' },
    { ...validRaw, status: 'ARCHIVED' },
    { ...validRaw, targets: ['not-a-uuid'] },
  ]) {
    assert.equal(validateActivityInput(raw).ok, false, JSON.stringify(raw))
  }
})

test('isValidActivityDate rejects calendar impossibilities', () => {
  assert.equal(isValidActivityDate('2026-12-14'), true)
  assert.equal(isValidActivityDate('2024-02-29'), true)
  assert.equal(isValidActivityDate('2026-02-29'), false)
  assert.equal(isValidActivityDate('2026-13-01'), false)
  assert.equal(isValidActivityDate('2026-1-1'), false)
})

test('resolvePublishedAt stamps first publish only', () => {
  assert.equal(resolvePublishedAt('DRAFT', null, NOW), null)
  assert.equal(resolvePublishedAt('PUBLISHED', null, NOW), NOW)
  const earlier = '2026-12-01T00:00:00.000Z'
  assert.equal(resolvePublishedAt('PUBLISHED', earlier, NOW), earlier)
  assert.equal(resolvePublishedAt('DRAFT', earlier, NOW), earlier)
})

// --- Real client over real HTTP (fake Supabase server, still no live DB) ---

test('integration: create → list → update → publish → delete lifecycle', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push(
      { id: REG_A, registration_number: 'REG-2026-AAAAAA', child_full_name: 'Ayu Satu', child_nickname: 'Ayu', program_applied: 'KB', created_at: '2026-12-01T08:00:00.000Z' },
      { id: REG_B, registration_number: 'REG-2026-BBBBBB', child_full_name: 'Bima Dua', child_nickname: null, program_applied: 'TKA', created_at: '2026-12-02T08:00:00.000Z' }
    )
    const client = createClient(fake.url, 'test-service-key')

    const input = validateActivityInput(validRaw)
    const post = await createActivityPost(client, input.value, ADMIN, NOW)
    assert.ok(post.id)
    assert.equal(post.status, 'DRAFT')
    assert.equal(post.published_at, null)
    assert.deepEqual(await listActivityTargetIds(client, post.id), [REG_A])

    // List shows the row + its target count.
    const listed = await listActivityPosts(client, {})
    assert.equal(listed.total, 1)
    assert.equal(listed.targetCounts[post.id], 1)

    // Edit fields + retarget to both registrations, publish.
    const published = validateActivityInput({
      ...validRaw,
      title: 'Judul baru',
      status: 'PUBLISHED',
      targets: [REG_A, REG_B],
    })
    await updateActivityPost(client, post.id, published.value, post, NOW)
    const after = await getActivityPost(client, post.id)
    assert.equal(after.title, 'Judul baru')
    assert.equal(after.status, 'PUBLISHED')
    assert.equal(after.published_at, NOW)
    assert.deepEqual(
      await listActivityTargetIds(client, post.id).then((ids) => ids.sort()),
      [REG_A, REG_B].sort()
    )

    // Retarget to REG_B only — upsert-then-prune removes REG_A.
    await setActivityTargets(client, post.id, [REG_B])
    assert.deepEqual(await listActivityTargetIds(client, post.id), [REG_B])

    // A fabricated target id is refused by the existence check.
    const badTarget = validateActivityInput({
      ...validRaw,
      targets: ['00000000-0000-0000-0000-0000000000ff'],
    })
    await assert.rejects(
      () => createActivityPost(client, badTarget.value, ADMIN, NOW),
      AdminDataError
    )

    await deleteActivityPost(client, post.id)
    assert.equal(await getActivityPost(client, post.id), null)
    assert.deepEqual(await listActivityTargetIds(client, post.id), [])
  } finally {
    await fake.close()
  }
})

test('integration: status filter and search narrow the list', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push({
      id: REG_A,
      registration_number: 'REG-2026-AAAAAA',
      child_full_name: 'Ayu Satu',
      child_nickname: 'Ayu',
      program_applied: 'KB',
      created_at: '2026-12-01T08:00:00.000Z',
    })
    const client = createClient(fake.url, 'test-service-key')
    const mk = (title, status) =>
      createActivityPost(
        client,
        validateActivityInput({ ...validRaw, title, status }).value,
        ADMIN,
        NOW
      )
    await mk('Senam pagi', 'PUBLISHED')
    await mk('Melukis bebas', 'DRAFT')

    const published = await listActivityPosts(client, { status: 'PUBLISHED' })
    assert.equal(published.total, 1)
    assert.equal(published.rows[0].title, 'Senam pagi')
    const searched = await listActivityPosts(client, { search: 'melukis' })
    assert.equal(searched.total, 1)
    const none = await listActivityPosts(client, { search: 'tidakada' })
    assert.equal(none.total, 0)
  } finally {
    await fake.close()
  }
})

test('integration: missing table surfaces as AdminDataError the pages degrade on', async () => {
  const fake = await startFakeSupabase()
  try {
    // Simulate the pre-migration-08 project: the table is absent → the fake
    // answers PostgREST's real PGRST205 payload.
    delete fake.tables.activity_posts
    const client = createClient(fake.url, 'test-service-key')
    await assert.rejects(
      () => listActivityPosts(client, {}),
      (e) => e instanceof AdminDataError && /activity_posts/.test(e.message)
    )
  } finally {
    await fake.close()
  }
})
