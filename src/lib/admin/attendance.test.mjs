// Unit tests for src/lib/admin/attendance.ts — run with:
//   node --test src/lib/admin/attendance.test.mjs
//
// Two layers, like data.test.mjs:
//   1. Pure validation tests — isAttendanceDate / parseAttendanceInput gate
//      every write before PostgREST sees it.
//   2. Fake-server tests — a REAL @supabase/supabase-js client over real
//      HTTP against src/testing/fake-supabase.mjs, proving the
//      read-then-write upsert, the audit columns and the scoped delete.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import {
  deleteAttendance,
  isAttendanceDate,
  listAttendance,
  parseAttendanceInput,
  saveAttendance,
  ATTENDANCE_NOTES_MAX,
} from './attendance.ts'
import { AdminDataError } from './data.ts'
import { startFakeSupabase, requestCount } from '../../testing/fake-supabase.mjs'

const REG = '11111111-0000-0000-0000-0000000000a1'
const REG_OTHER = '22222222-0000-0000-0000-0000000000b2'
const ADMIN = '99999999-0000-0000-0000-000000000099'
const ADMIN_2 = '88888888-0000-0000-0000-000000000088'

// --- Validation -------------------------------------------------------------

test('isAttendanceDate accepts real ISO dates inside the bound', () => {
  assert.equal(isAttendanceDate('2026-12-14'), true)
  assert.equal(isAttendanceDate(' 2024-02-29 '), true) // 2024 is a leap year
})

test('isAttendanceDate rejects malformed and impossible dates', () => {
  for (const bad of [
    '',
    '14-12-2026',
    '2026/12/14',
    '2026-2-9',
    '2026-13-01',
    '2026-02-29', // 2026 is not a leap year
    '2026-02-30',
    '1999-01-01',
    '2101-01-01',
    'garbage',
    "2026-01-01' OR '1'='1",
  ]) {
    assert.equal(isAttendanceDate(bad), false, bad)
  }
})

test('parseAttendanceInput normalizes a valid record', () => {
  const parsed = parseAttendanceInput({
    date: ' 2026-12-14 ',
    session: 'PAGI',
    status: 'HADIR',
    notes: '  hadir tepat waktu  ',
  })
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.value, {
    attendance_date: '2026-12-14',
    session: 'PAGI',
    status: 'HADIR',
    notes: 'hadir tepat waktu',
  })
})

test('parseAttendanceInput maps empty notes to null', () => {
  const parsed = parseAttendanceInput({
    date: '2026-12-14',
    session: 'SIANG',
    status: 'ALPA',
    notes: '   ',
  })
  assert.equal(parsed.ok, true)
  assert.equal(parsed.value.notes, null)
})

test('parseAttendanceInput refuses bad enum/date/oversized notes', () => {
  const base = { date: '2026-12-14', session: 'PAGI', status: 'HADIR', notes: '' }
  assert.equal(parseAttendanceInput({ ...base, date: '2026-02-30' }).ok, false)
  assert.equal(parseAttendanceInput({ ...base, session: 'MALAM' }).ok, false)
  assert.equal(parseAttendanceInput({ ...base, status: 'PRESENT' }).ok, false)
  assert.equal(
    parseAttendanceInput({ ...base, notes: 'x'.repeat(ATTENDANCE_NOTES_MAX + 1) }).ok,
    false
  )
  assert.equal(
    parseAttendanceInput({ ...base, notes: 'x'.repeat(ATTENDANCE_NOTES_MAX) }).ok,
    true
  )
})

// --- Real client over real HTTP (fake Supabase server, still no live DB) ---

const VALID = {
  attendance_date: '2026-12-10',
  session: 'PAGI',
  status: 'HADIR',
  notes: null,
}

test('integration: save → upsert-edit → delete lifecycle over PostgREST', async () => {
  const fake = await startFakeSupabase()
  try {
    const client = createClient(fake.url, 'test-service-key')

    // Insert: audit columns identify the recording admin.
    await saveAttendance(client, REG, VALID, ADMIN)
    assert.equal(fake.tables.attendance_entries.length, 1)
    const inserted = fake.tables.attendance_entries[0]
    assert.equal(inserted.registration_id, REG)
    assert.equal(inserted.recorded_by, ADMIN)
    assert.equal(inserted.updated_by, ADMIN)
    assert.ok(inserted.updated_at)

    // Same (registration, date, session) key → PATCH, not a second row.
    // recorded_by stays the first writer; updated_by tracks the editor.
    await saveAttendance(
      client,
      REG,
      { ...VALID, status: 'IZIN', notes: 'acara keluarga' },
      ADMIN_2
    )
    assert.equal(fake.tables.attendance_entries.length, 1)
    const updated = fake.tables.attendance_entries[0]
    assert.equal(updated.status, 'IZIN')
    assert.equal(updated.notes, 'acara keluarga')
    assert.equal(updated.recorded_by, ADMIN)
    assert.equal(updated.updated_by, ADMIN_2)
    assert.equal(
      requestCount(fake, (r) => r.method === 'POST' && r.path === '/rest/v1/attendance_entries'),
      1
    )
    assert.equal(
      requestCount(fake, (r) => r.method === 'PATCH' && r.path === '/rest/v1/attendance_entries'),
      1
    )

    // A different session on the same day is its own row.
    await saveAttendance(client, REG, { ...VALID, session: 'SIANG' }, ADMIN)
    assert.equal(fake.tables.attendance_entries.length, 2)

    // listAttendance returns newest first.
    fake.tables.attendance_entries.push({
      id: 'e-older',
      registration_id: REG,
      attendance_date: '2026-12-09',
      session: 'PAGI',
      status: 'SAKIT',
      notes: 'demam',
    })
    const rows = await listAttendance(client, REG)
    assert.deepEqual(
      rows.map((r) => r.attendance_date),
      ['2026-12-10', '2026-12-10', '2026-12-09']
    )

    // Delete is scoped to the registration: a foreign entry id removes nothing.
    const other = {
      id: 'e-foreign',
      registration_id: REG_OTHER,
      attendance_date: '2026-12-10',
      session: 'PAGI',
      status: 'HADIR',
    }
    fake.tables.attendance_entries.push(other)
    await deleteAttendance(client, REG, 'e-foreign')
    assert.ok(fake.tables.attendance_entries.some((r) => r.id === 'e-foreign'))
    await deleteAttendance(client, REG, 'e-older')
    assert.ok(!fake.tables.attendance_entries.some((r) => r.id === 'e-older'))
  } finally {
    await fake.close()
  }
})

test('PostgREST errors surface as AdminDataError', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.overrides.push(() => ({ status: 500, body: { message: 'db gone' } }))
    const client = createClient(fake.url, 'test-service-key')
    await assert.rejects(() => listAttendance(client, REG), AdminDataError)
    await assert.rejects(
      () => saveAttendance(client, REG, VALID, ADMIN),
      AdminDataError
    )
    await assert.rejects(
      () => deleteAttendance(client, REG, 'e-1'),
      AdminDataError
    )
  } finally {
    await fake.close()
  }
})
