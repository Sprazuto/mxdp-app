import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseEnvFile, validateEnv, ENV_SPEC } from './check-env.mjs'

const VALID = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefgh.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJzdXBhYmFzZSJ9.c2ln',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.c2ln',
  ADMIN_EMAILS: 'admin@sekolah.id, owner@sekolah.id',
  NEXT_PUBLIC_SANITY_PROJECT_ID: 'abcd1234',
  NEXT_PUBLIC_SANITY_DATASET: 'production',
  NEXT_PUBLIC_SANITY_API_VERSION: '2024-01-01',
}

test('parseEnvFile: membaca pasangan KEY=VALUE standar', () => {
  const vars = parseEnvFile('A=1\nB=two\n')
  assert.equal(vars.get('A'), '1')
  assert.equal(vars.get('B'), 'two')
})

test('parseEnvFile: mengabaikan komentar dan baris kosong', () => {
  const vars = parseEnvFile('# komentar\n\n   \nA=1\n   # trailing\n')
  assert.equal(vars.size, 1)
  assert.equal(vars.get('A'), '1')
})

test('parseEnvFile: mendukung export, spasi, kutip, dan CRLF', () => {
  const vars = parseEnvFile('export A = 1\r\nB="dua kata"\r\nC=\'tiga\'\r\n')
  assert.equal(vars.get('A'), '1')
  assert.equal(vars.get('B'), 'dua kata')
  assert.equal(vars.get('C'), 'tiga')
})

test('parseEnvFile: nilai kosong dan baris tanpa = ditangani', () => {
  const vars = parseEnvFile('A=\nbukan baris env\nB=isi\n')
  assert.equal(vars.get('A'), '')
  assert.equal(vars.get('B'), 'isi')
  assert.equal(vars.size, 2)
})

test('validateEnv: file lengkap lolos', () => {
  const { missing, invalid } = validateEnv(new Map(Object.entries(VALID)))
  assert.deepEqual(missing, [])
  assert.deepEqual(invalid, [])
})

test('validateEnv: variabel wajib yang hilang atau kosong dilaporkan', () => {
  const vars = new Map(Object.entries(VALID))
  vars.delete('SUPABASE_SERVICE_ROLE_KEY')
  vars.set('ADMIN_EMAILS', '   ')
  const { missing } = validateEnv(vars)
  assert.ok(missing.includes('SUPABASE_SERVICE_ROLE_KEY'))
  assert.ok(missing.includes('ADMIN_EMAILS'))
  assert.equal(missing.length, 2)
})

test('validateEnv: variabel opsional yang hilang tidak dilaporkan', () => {
  const { missing } = validateEnv(new Map(Object.entries(VALID)))
  assert.deepEqual(missing, [])
})

test('validateEnv: format invalid terdeteksi per nama', () => {
  const bad = {
    ...VALID,
    NEXT_PUBLIC_SUPABASE_URL: 'bukan-url',
    NEXT_PUBLIC_SANITY_API_VERSION: 'kemarin',
    ADMIN_EMAILS: 'bukan-email',
  }
  const { invalid } = validateEnv(new Map(Object.entries(bad)))
  const names = invalid.map((i) => i.name)
  assert.ok(names.includes('NEXT_PUBLIC_SUPABASE_URL'))
  assert.ok(names.includes('NEXT_PUBLIC_SANITY_API_VERSION'))
  assert.ok(names.includes('ADMIN_EMAILS'))
})

test('validateEnv: opsional invalid tetap dilaporkan', () => {
  const vars = new Map(Object.entries({ ...VALID, RESEND_API_KEY: 'salah-format' }))
  const { missing, invalid } = validateEnv(vars)
  assert.deepEqual(missing, [])
  assert.ok(invalid.some((i) => i.name === 'RESEND_API_KEY'))
})

test('ENV_SPEC: setiap nama unik dan punya checker', () => {
  const names = ENV_SPEC.map((e) => e.name)
  assert.equal(new Set(names).size, names.length)
  for (const e of ENV_SPEC) assert.equal(typeof e.check, 'function')
})
