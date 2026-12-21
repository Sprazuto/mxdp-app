// Unit tests for src/lib/export/attendance.ts — run with:
//   node --test src/lib/export/attendance.test.mjs
//
// The list functions run against the fake PostgREST server through a real
// supabase-js client, so the range filters are exercised on the wire; the
// pivot builders are pure and tested directly.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import { startFakeSupabase } from '../../testing/fake-supabase.mjs'
import {
  buildStaffRecapSection,
  buildStudentRecapSection,
  listAttendanceInRange,
  listRecapRombels,
  listRecapStudents,
  listStaffAttendanceInRange,
} from './attendance.ts'

const fake = await startFakeSupabase()
const client = createClient(fake.url, 'test-anon-key', {
  auth: { persistSession: false, autoRefreshToken: false },
})

const ROM_A = 'aaaaaaa1-0000-0000-0000-0000000000a1'
const ROM_B = 'aaaaaaa2-0000-0000-0000-0000000000b2'
const STU_1 = '11111111-0000-0000-0000-000000000001'
const STU_2 = '11111111-0000-0000-0000-000000000002'
const STU_3 = '11111111-0000-0000-0000-000000000003'
const STF_1 = '55555555-0000-0000-0000-000000000001'
const STF_2 = '55555555-0000-0000-0000-000000000002'

test.after(() => fake.close())

test.beforeEach(() => {
  fake.tables.registrations.length = 0
  fake.tables.rombel.length = 0
  fake.tables.staff.length = 0
  fake.tables.staff_attendance.length = 0
  fake.tables.attendance_entries.length = 0
})

function seedRoster() {
  fake.tables.rombel.push(
    { id: ROM_A, name: 'Kelompok A' },
    { id: ROM_B, name: 'Kelompok B' }
  )
  fake.tables.registrations.push(
    {
      id: STU_1,
      registration_number: 'REG-001',
      child_full_name: 'Ayu',
      rombel_id: ROM_A,
      status: 'ACCEPTED',
    },
    {
      id: STU_2,
      registration_number: 'REG-002',
      child_full_name: 'Bima',
      rombel_id: ROM_B,
      status: 'ACCEPTED',
    },
    {
      id: STU_3,
      registration_number: 'REG-003',
      child_full_name: 'Citra',
      rombel_id: ROM_A,
      status: 'PENDING', // not on the roster — must never appear
    }
  )
  fake.tables.attendance_entries.push(
    { registration_id: STU_1, attendance_date: '2026-12-01', session: 'PAGI', status: 'HADIR' },
    { registration_id: STU_1, attendance_date: '2026-12-01', session: 'SIANG', status: 'HADIR' },
    { registration_id: STU_1, attendance_date: '2026-12-02', session: 'PAGI', status: 'SAKIT' },
    { registration_id: STU_2, attendance_date: '2026-12-01', session: 'PAGI', status: 'IZIN' },
    // Outside the exported range — must be filtered out.
    { registration_id: STU_2, attendance_date: '2026-11-01', session: 'PAGI', status: 'HADIR' },
    // Not an ACCEPTED roster member — excluded even inside the range.
    { registration_id: STU_3, attendance_date: '2026-12-01', session: 'PAGI', status: 'HADIR' }
  )
}

test('listAttendanceInRange applies the date window and session filter', async () => {
  seedRoster()
  const all = await listAttendanceInRange(client, { from: '2026-12-01', to: '2026-12-31' })
  assert.equal(all.length, 5)
  assert.ok(all.every((e) => e.attendance_date.startsWith('2026-12')))
  const pagi = await listAttendanceInRange(
    client,
    { from: '2026-12-01', to: '2026-12-31' },
    'PAGI'
  )
  assert.equal(pagi.length, 4)
  assert.ok(pagi.every((e) => e.session === 'PAGI'))
})

test('listRecapStudents honors the rombel filter and roster status', async () => {
  seedRoster()
  const all = await listRecapStudents(client)
  assert.equal(all.length, 2)
  const onlyA = await listRecapStudents(client, ROM_A)
  assert.deepEqual(
    onlyA.map((s) => s.id),
    [STU_1]
  )
})

test('buildStudentRecapSection pivots per-student status tallies', async () => {
  seedRoster()
  const [students, rombels, entries] = await Promise.all([
    listRecapStudents(client),
    listRecapRombels(client),
    listAttendanceInRange(client, { from: '2026-12-01', to: '2026-12-31' }),
  ])
  const section = buildStudentRecapSection(entries, students, rombels)
  assert.deepEqual(section.headers, [
    'Rombel',
    'No. Registrasi',
    'Nama Siswa',
    'Hadir',
    'Sakit',
    'Izin',
    'Alpa',
    'Total Tercatat',
  ])
  // Rombel-name order first (Kelompok A → Ayu, Kelompok B → Bima).
  assert.deepEqual(section.rows, [
    ['Kelompok A', 'REG-001', 'Ayu', 2, 1, 0, 0, 3],
    ['Kelompok B', 'REG-002', 'Bima', 0, 0, 1, 0, 1],
  ])
})

test('staff recap counts each status per member and keeps zero-row members', async () => {
  fake.tables.staff.push(
    {
      id: STF_1,
      user_id: 'u1',
      full_name: 'Bu Dewi',
      role: 'GURU',
      phone: null,
      position: 'Guru Kelas',
      is_active: true,
    },
    {
      id: STF_2,
      user_id: 'u2',
      full_name: 'Pak Eko',
      role: 'KEPALA_SEKOLAH',
      phone: null,
      position: 'Kepala Sekolah',
      is_active: true,
    }
  )
  fake.tables.staff_attendance.push(
    { id: 'e1', staff_id: STF_1, work_date: '2026-12-01', status: 'HADIR', check_in_at: null, check_out_at: null, notes: null },
    { id: 'e2', staff_id: STF_1, work_date: '2026-12-02', status: 'IZIN', check_in_at: null, check_out_at: null, notes: null },
    { id: 'e3', staff_id: STF_1, work_date: '2026-11-15', status: 'HADIR', check_in_at: null, check_out_at: null, notes: null }
  )
  const staff = fake.tables.staff
  const entries = await listStaffAttendanceInRange(client, {
    from: '2026-12-01',
    to: '2026-12-31',
  })
  assert.equal(entries.length, 2)
  const section = buildStaffRecapSection(entries, staff)
  assert.deepEqual(section.headers, [
    'Nama',
    'Jabatan',
    'Peran',
    'Status Staf',
    'Hadir',
    'Sakit',
    'Izin',
    'Cuti',
    'Total Tercatat',
  ])
  assert.deepEqual(section.rows, [
    ['Bu Dewi', 'Guru Kelas', 'Guru', 'Aktif', 1, 0, 1, 0, 2],
    ['Pak Eko', 'Kepala Sekolah', 'Kepala Sekolah', 'Aktif', 0, 0, 0, 0, 0],
  ])
})
