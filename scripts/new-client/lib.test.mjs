import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  tableFirstColumn,
  projectNamesFromList,
  PROVISIONER_ONLY_ENV,
  EXPECTED_MIGRATION_COUNT,
  REGISTRATION_PARENTS_READABLE,
  registrationParentsGrantViolations,
} from './lib.mjs'

const ENV_LS = `> Environment Variables found in project sekolah-contoh [312ms]

 name                    value        environments          created
 ADMIN_EMAILS            Encrypted    Production            2m ago
 NEXT_PUBLIC_SANITY_DATASET Encrypted Production           2m ago
`

test('tableFirstColumn: nama dicocokkan persis, bukan prefix', () => {
  const names = tableFirstColumn(ENV_LS)
  assert.ok(names.has('ADMIN_EMAILS'))
  assert.ok(!names.has('ADMIN_EMAIL'))
  assert.ok(!names.has('ADMIN'))
})

test('tableFirstColumn: melewati baris prompt ">" dan hanya kolom pertama', () => {
  const names = tableFirstColumn(ENV_LS)
  assert.ok(!names.has('>'))
  assert.ok(!names.has('Encrypted'))
  assert.ok(!names.has('Production'))
  assert.ok(!names.has('environments'))
})

test('tableFirstColumn: output kosong → himpunan kosong', () => {
  assert.equal(tableFirstColumn('').size, 0)
  assert.equal(tableFirstColumn('> nothing yet\n').size, 0)
})

test('tableFirstColumn: project ls menghasilkan nama proyek', () => {
  const out = `> Projects found under myscope [200ms]\n\n name              url                          updated\n sekolah-contoh    sekolah-contoh.vercel.app    1h\n`
  assert.ok(tableFirstColumn(out).has('sekolah-contoh'))
  assert.ok(!tableFirstColumn(out).has('sekolah'))
})

test('projectNamesFromList: memprioritaskan output --json', () => {
  const json = JSON.stringify({ projects: [{ name: 'sekolah-contoh', id: 'prj_x' }, { name: 'klien-lain' }] })
  const names = projectNamesFromList(json)
  assert.ok(names.has('sekolah-contoh'))
  assert.ok(names.has('klien-lain'))
  assert.equal(names.size, 2)
})

test('projectNamesFromList: fallback ke tabel untuk output non-JSON', () => {
  const out = `> Projects found under myscope [200ms]\n\n name              url                          updated\n sekolah-contoh    sekolah-contoh.vercel.app    1h\n`
  assert.ok(projectNamesFromList(out).has('sekolah-contoh'))
})

test('PROVISIONER_ONLY_ENV: kredensial provisioner tercakup', () => {
  for (const name of ['SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_PASSWORD', 'VERCEL_TOKEN', 'ADMIN_USER_PASSWORD']) {
    assert.ok(PROVISIONER_ONLY_ENV.has(name))
  }
  assert.ok(!PROVISIONER_ONLY_ENV.has('SUPABASE_SERVICE_ROLE_KEY'))
  assert.ok(!PROVISIONER_ONLY_ENV.has('NEXT_PUBLIC_SUPABASE_URL'))
})

test('EXPECTED_MIGRATION_COUNT sama dengan jumlah file migrasi', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase', 'migrations')
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql'))
  assert.equal(EXPECTED_MIGRATION_COUNT, 18)
  assert.equal(files.length, EXPECTED_MIGRATION_COUNT)
  assert.ok(files.includes('12_registration_parents_column_grants.sql'))
  assert.ok(files.includes('13_staff_roles_and_attendance.sql'))
  assert.ok(files.includes('17_staff_announcements.sql'))
  assert.ok(files.includes('19_registration_claim_codes.sql'))
  assert.ok(files.includes('15_teaching_schedules.sql'))
  assert.ok(files.includes('16_progress_reports.sql'))
})

test('REGISTRATION_PARENTS_READABLE: persis kolom yang dibaca portal', () => {
  assert.deepEqual([...REGISTRATION_PARENTS_READABLE].sort(), ['parent_user_id', 'registration_id'])
  assert.ok(!REGISTRATION_PARENTS_READABLE.has('linked_by'))
  assert.ok(!REGISTRATION_PARENTS_READABLE.has('linked_at'))
})

test('registrationParentsGrantViolations: posture migrasi 12 lolos', () => {
  const violations = registrationParentsGrantViolations(
    [],
    [{ column_name: 'registration_id' }, { column_name: 'parent_user_id' }]
  )
  assert.deepEqual(violations, [])
})

test('registrationParentsGrantViolations: grant table-wide ditolak', () => {
  const violations = registrationParentsGrantViolations(
    [{ privilege_type: 'SELECT' }],
    [{ column_name: 'registration_id' }, { column_name: 'parent_user_id' }]
  )
  assert.ok(violations.some((v) => v.includes('table-wide')))
})

test('registrationParentsGrantViolations: linked_by/linked_at terekspos ditolak', () => {
  const violations = registrationParentsGrantViolations(
    [],
    [
      { column_name: 'registration_id' },
      { column_name: 'parent_user_id' },
      { column_name: 'linked_by' },
    ]
  )
  assert.ok(violations.some((v) => v.includes('linked_by')))
  const alsoLinkedAt = registrationParentsGrantViolations(
    [],
    ['registration_id', 'parent_user_id', 'linked_at']
  )
  assert.ok(alsoLinkedAt.some((v) => v.includes('linked_at')))
})

test('registrationParentsGrantViolations: kolom wajib hilang dilaporkan', () => {
  const violations = registrationParentsGrantViolations([], [{ column_name: 'registration_id' }])
  assert.ok(violations.some((v) => v.includes('parent_user_id')))
})
