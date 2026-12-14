// Unit tests for src/lib/admin/parents.ts — run with:
//   node --test src/lib/admin/parents.test.mjs
//
// pickAuthUserByEmail is pure; the client helpers run a REAL
// @supabase/supabase-js client over HTTP against the fake's GoTrue/PostgREST
// surface — including the auth admin endpoints — with zero live Supabase.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import {
  findAuthUserByEmail,
  linkParentToRegistration,
  listLinkedParents,
  pickAuthUserByEmail,
  resolveOnboardingTarget,
  unlinkParentFromRegistration,
} from './parents.ts'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

process.env.ADMIN_EMAILS = 'admin@example.id'

const fake = await startFakeSupabase()
const client = createClient(fake.url, 'test-service-role-key', {
  auth: { persistSession: false, autoRefreshToken: false },
})

const REG = '11111111-0000-0000-0000-0000000000a1'
const ADMIN = 'dddddddd-0000-0000-0000-0000000000ad'
const PARENT_A = 'aaaaaaaa-0000-0000-0000-0000000000aa'

test.beforeEach(() => {
  fake.requests.length = 0
  fake.authUsers.length = 0
  fake.tables.registration_parents.length = 0
})

test.after(() => fake.close())

test('pickAuthUserByEmail matches exactly and case-insensitively only', () => {
  const users = [
    { id: 'u1', email: 'Ayah@Example.id' },
    { id: 'u2', email: 'ayah+other@example.id' },
    { id: 'u3', email: null },
  ]
  assert.equal(pickAuthUserByEmail(users, 'ayah@example.id')?.id, 'u1')
  assert.equal(pickAuthUserByEmail(users, 'AYAH@EXAMPLE.ID')?.id, 'u1')
  assert.equal(pickAuthUserByEmail(users, 'ayah@example'), null)
  assert.equal(pickAuthUserByEmail(users, 'ayah@example.id.extra'), null)
  assert.equal(pickAuthUserByEmail(users, 'ayah'), null)
  assert.equal(pickAuthUserByEmail(users, ''), null)
})

test('findAuthUserByEmail scans paginated admin users until the exact match', async () => {
  fake.authUsers.push(
    ...Array.from({ length: 120 }, (_, i) => ({
      id: `u-${i}`,
      email: `user${i}@example.id`,
    })),
    { id: PARENT_A, email: 'Ayah@Example.id' }
  )
  const found = await findAuthUserByEmail(client, 'ayah@example.id')
  assert.equal(found.kind, 'unique')
  assert.equal(found.kind === 'unique' && found.user.id, PARENT_A)
  const listCalls = fake.requests.filter((r) => r.path === '/auth/v1/admin/users')
  assert.ok(listCalls.length >= 2) // page 1 (100 users) then page 2

  fake.requests.length = 0
  const missing = await findAuthUserByEmail(client, 'nobody@example.id')
  assert.equal(missing.kind, 'none')
})

/* auth.users.email is not unique — two DISTINCT ids sharing an email must
   never resolve to a first-match guess. */
test('findAuthUserByEmail refuses same-page duplicate emails', async () => {
  fake.authUsers.push(
    { id: 'dup-a', email: 'ayah@example.id' },
    { id: 'dup-b', email: 'ayah@example.id' }
  )
  const lookup = await findAuthUserByEmail(client, 'ayah@example.id')
  assert.equal(lookup.kind, 'ambiguous')
  assert.equal(lookup.kind === 'ambiguous' && lookup.count, 2)
})

/* A match on page 1 proves nothing until later pages are scanned — a
   second account with the same email could sit behind it. */
test('findAuthUserByEmail catches a duplicate on a later page', async () => {
  fake.authUsers.push(
    { id: 'first', email: 'ayah@example.id' },
    ...Array.from({ length: 150 }, (_, i) => ({ id: `u-${i}`, email: `user${i}@example.id` })),
    { id: 'second', email: 'AYAH@example.id' }
  )
  const lookup = await findAuthUserByEmail(client, 'ayah@example.id')
  assert.equal(lookup.kind, 'ambiguous')
  assert.equal(lookup.kind === 'ambiguous' && lookup.count, 2)
})

/* More auth users than the bounded scan can reach: a partial result is
   'incomplete', never 'none' — the admin must not be told "not found". */
test('findAuthUserByEmail reports incomplete past the scan bound', async () => {
  fake.authUsers.push(
    ...Array.from({ length: 501 }, (_, i) => ({ id: `u-${i}`, email: `user${i}@example.id` }))
  )
  const lookup = await findAuthUserByEmail(client, 'nobody@example.id')
  assert.equal(lookup.kind, 'incomplete')
})

/* Full 5-page boundary, but GoTrue metadata says 500 total — the scan is
   complete and a match on the last page still resolves. */
test('findAuthUserByEmail completes exactly at the bound when metadata allows', async () => {
  fake.authUsers.push(
    ...Array.from({ length: 499 }, (_, i) => ({ id: `u-${i}`, email: `user${i}@example.id` })),
    { id: PARENT_A, email: 'ayah@example.id' }
  )
  const lookup = await findAuthUserByEmail(client, 'ayah@example.id')
  assert.equal(lookup.kind, 'unique')
  const listCalls = fake.requests.filter((r) => r.path === '/auth/v1/admin/users')
  assert.equal(listCalls.length, 5)
})

/* Without GoTrue metadata the only completion signal is a short last page —
   five full pages mean the scan could not be proven complete. */
test('findAuthUserByEmail falls back to page size when metadata is absent', async () => {
  fake.authUsers.push(
    ...Array.from({ length: 500 }, (_, i) => ({ id: `u-${i}`, email: `user${i}@example.id` }))
  )
  const stripped = {
    auth: {
      admin: {
        listUsers: async (args) => {
          const res = await client.auth.admin.listUsers(args)
          delete res.data.total
          delete res.data.lastPage
          delete res.data.nextPage
          return res
        },
      },
    },
  }
  const lookup = await findAuthUserByEmail(stripped, 'nobody@example.id')
  assert.equal(lookup.kind, 'incomplete')
})

test('link/unlink write only to registration_parents with both keys', async () => {
  await linkParentToRegistration(client, REG, PARENT_A, ADMIN)
  const insert = fake.requests.find(
    (r) => r.method === 'POST' && r.path === '/rest/v1/registration_parents'
  )
  const written = JSON.parse(insert.body.toString('utf8'))
  assert.equal(written.registration_id, REG)
  assert.equal(written.parent_user_id, PARENT_A)
  assert.equal(written.linked_by, ADMIN)
  assert.match(insert.headers.prefer ?? '', /resolution=ignore-duplicates/)

  await unlinkParentFromRegistration(client, REG, PARENT_A)
  const del = fake.requests.find(
    (r) => r.method === 'DELETE' && r.path === '/rest/v1/registration_parents'
  )
  assert.equal(del.searchParams.get('registration_id'), `eq.${REG}`)
  assert.equal(del.searchParams.get('parent_user_id'), `eq.${PARENT_A}`)
  assert.equal(fake.tables.registration_parents.length, 0)
})

test('listLinkedParents resolves auth emails and keeps unresolvable users visible', async () => {
  fake.authUsers.push({ id: PARENT_A, email: 'ayah@example.id' })
  fake.tables.registration_parents.push(
    { registration_id: REG, parent_user_id: PARENT_A, linked_at: '2026-12-10T08:00:00.000Z', linked_by: ADMIN },
    { registration_id: REG, parent_user_id: 'eeeeeeee-0000-0000-0000-0000000000ee', linked_at: '2026-12-11T08:00:00.000Z', linked_by: ADMIN },
    { registration_id: '99999999-0000-0000-0000-0000000000ff', parent_user_id: PARENT_A, linked_at: '2026-12-12T08:00:00.000Z', linked_by: ADMIN }
  )
  const links = await listLinkedParents(client, REG)
  assert.equal(links.length, 2)
  assert.equal(links[0].email, 'ayah@example.id')
  // A deleted auth user is still shown (id, null email) — never silently dropped.
  assert.equal(links[1].email, null)
  // The list query is scoped to this registration only.
  const list = fake.requests.find((r) => r.path === '/rest/v1/registration_parents')
  assert.equal(list.searchParams.get('registration_id'), `eq.${REG}`)
})

// --- onboarding target resolution ----------------------------------------------
//
// The resolve step must never mint a credential — every test asserts zero
// generate_link calls. The security contract: recovery requires an existing
// registration_parents link to THIS registration; admin accounts are refused;
// a typed email must equal the registration's verified parent_email when one
// exists; an unknown email resolves to invite but never silently — confirm
// still gates minting.

const REG_ROW = { id: REG, parent_email: 'ayah@example.id' }
const REG_NO_EMAIL = { id: REG, parent_email: null }

function linkRow(userId) {
  return { registration_id: REG, parent_user_id: userId, linked_at: '2026-12-10T08:00:00.000Z', linked_by: ADMIN }
}

function noGenerateLink() {
  assert.equal(
    fake.requests.filter((r) => r.path === '/auth/v1/admin/generate_link').length,
    0
  )
}

test('resolution: unknown email on a matching registration resolves to invite', async () => {
  const target = await resolveOnboardingTarget(client, REG_ROW, 'ayah@example.id', '')
  assert.deepEqual(target, { ok: true, kind: 'invite', email: 'ayah@example.id', userId: null })
  noGenerateLink()
})

test('resolution: a typed email different from the registration email is blocked', async () => {
  const target = await resolveOnboardingTarget(client, REG_ROW, 'typo@example.id', '')
  assert.equal(target.ok, false)
  assert.match(target.ok === false ? target.error : '', /tidak sama dengan email pada registrasi/)
  noGenerateLink()
})

test('resolution: registration without a parent email may invite a typed one', async () => {
  const target = await resolveOnboardingTarget(client, REG_NO_EMAIL, 'ortu@example.id', '')
  assert.deepEqual(target, { ok: true, kind: 'invite', email: 'ortu@example.id', userId: null })
  noGenerateLink()
})

test('resolution: privileged/admin addresses are refused on every path', async () => {
  const byEmail = await resolveOnboardingTarget(client, REG_ROW, 'admin@example.id', '')
  assert.equal(byEmail.ok, false)
  fake.authUsers.push({ id: ADMIN, email: 'admin@example.id' })
  fake.tables.registration_parents.push(linkRow(ADMIN))
  const byUserId = await resolveOnboardingTarget(client, REG_ROW, '', ADMIN)
  assert.equal(byUserId.ok, false)
  assert.match(byUserId.ok === false ? byUserId.error : '', /admin/)
  noGenerateLink()
})

test('resolution: recovery via userId requires the existing link to THIS registration', async () => {
  fake.authUsers.push({ id: PARENT_A, email: 'ayah@example.id' })
  const unlinked = await resolveOnboardingTarget(client, REG_ROW, '', PARENT_A)
  assert.equal(unlinked.ok, false)
  assert.match(unlinked.ok === false ? unlinked.error : '', /belum tertaut/)

  // Linked — but to a DIFFERENT registration — still refused.
  fake.tables.registration_parents.push({
    registration_id: '99999999-0000-0000-0000-0000000000ff',
    parent_user_id: PARENT_A,
    linked_at: '2026-12-10T08:00:00.000Z',
    linked_by: ADMIN,
  })
  const otherReg = await resolveOnboardingTarget(client, REG_ROW, '', PARENT_A)
  assert.equal(otherReg.ok, false)

  fake.tables.registration_parents.push(linkRow(PARENT_A))
  const linked = await resolveOnboardingTarget(client, REG_ROW, '', PARENT_A)
  assert.deepEqual(linked, { ok: true, kind: 'recovery', email: 'ayah@example.id', userId: PARENT_A })
  noGenerateLink()
})

test('resolution: a unique email match to an unlinked account is refused', async () => {
  fake.authUsers.push({ id: PARENT_A, email: 'ayah@example.id' })
  const target = await resolveOnboardingTarget(client, REG_ROW, 'ayah@example.id', '')
  assert.equal(target.ok, false)
  assert.match(target.ok === false ? target.error : '', /belum tertaut/)
  noGenerateLink()
})

test('resolution: a unique email match to a linked account resolves to recovery', async () => {
  fake.authUsers.push({ id: PARENT_A, email: 'Ayah@Example.id' })
  fake.tables.registration_parents.push(linkRow(PARENT_A))
  const target = await resolveOnboardingTarget(client, REG_ROW, 'ayah@example.id', '')
  assert.deepEqual(target, { ok: true, kind: 'recovery', email: 'Ayah@Example.id', userId: PARENT_A })
  noGenerateLink()
})

test('resolution: unknown and malformed user ids fail without side effects', async () => {
  const badUuid = await resolveOnboardingTarget(client, REG_ROW, '', 'not-a-uuid')
  assert.equal(badUuid.ok, false)
  const missing = await resolveOnboardingTarget(
    client, REG_ROW, '', 'cccccccc-0000-0000-0000-0000000000cc'
  )
  assert.equal(missing.ok, false)
  assert.match(missing.ok === false ? missing.error : '', /tidak ditemukan/)
  noGenerateLink()
})
