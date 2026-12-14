import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  tableFirstColumn,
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

test('EXPECTED_MIGRATION_COUNT sama dengan jumlah file migrasi', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase', 'migrations')
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql'))
  assert.equal(EXPECTED_MIGRATION_COUNT, 12)
  assert.equal(files.length, EXPECTED_MIGRATION_COUNT)
  assert.ok(files.includes('12_registration_parents_column_grants.sql'))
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
