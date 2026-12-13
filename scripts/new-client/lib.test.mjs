import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tableFirstColumn } from './lib.mjs'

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
