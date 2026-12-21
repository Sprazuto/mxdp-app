// Unit tests for src/lib/staff/access.ts — run with:
//   node --test src/lib/staff/access.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  formatIdr,
  formatTimeWib,
  isLeaderRole,
  sanitizeStaffNext,
  todayWibIso,
} from './access.ts'

test('empty and missing next values fall back to /staf', () => {
  assert.equal(sanitizeStaffNext(undefined), '/staf')
  assert.equal(sanitizeStaffNext(null), '/staf')
  assert.equal(sanitizeStaffNext(''), '/staf')
  assert.equal(sanitizeStaffNext('   '), '/staf')
})

test('portal paths and subpaths are accepted', () => {
  assert.equal(sanitizeStaffNext('/staf'), '/staf')
  assert.equal(sanitizeStaffNext('/staf/kelas'), '/staf/kelas')
  assert.equal(sanitizeStaffNext(' /staf/siswa '), '/staf/siswa')
})

test('external and scheme URLs are never redirect targets', () => {
  for (const malicious of [
    '//evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    'data:text/html,<script>x</script>',
    '/\\evil.example',
    '/staf/../admin',
    '/staf?next=//evil.example',
    '/staf\\evil.example',
  ]) {
    assert.equal(sanitizeStaffNext(malicious), '/staf', malicious)
  }
})

test('paths outside the staff portal are refused', () => {
  for (const offScope of ['/admin', '/dasbor', '/', '/stafx', '/pendaftaran/masuk']) {
    assert.equal(sanitizeStaffNext(offScope), '/staf', offScope)
  }
})

test('leader roles are admin and kepala sekolah only', () => {
  assert.equal(isLeaderRole('ADMIN'), true)
  assert.equal(isLeaderRole('KEPALA_SEKOLAH'), true)
  assert.equal(isLeaderRole('GURU'), false)
})

test('todayWibIso renders the Jakarta calendar date, not UTC', () => {
  // 23:30 UTC = 06:30 WIB the NEXT day
  const d = new Date('2026-03-10T23:30:00Z')
  assert.equal(todayWibIso(d), '2026-03-11')
})

test('formatTimeWib renders HH:MM in Jakarta time', () => {
  assert.equal(formatTimeWib(null), '—')
  assert.equal(formatTimeWib('not-a-date'), '—')
  const t = formatTimeWib('2026-03-10T00:30:00Z')
  assert.match(t, /0?7[:.]30/) // 07:30 WIB (id-ID may use a dot separator)
})

test('formatIdr uses Indonesian thousands separators', () => {
  assert.match(formatIdr(1500000), /^Rp 1[.,]500[.,]000$/)
})
