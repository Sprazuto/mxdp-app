import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildClaimCodeMessage,
  CLAIM_CODE_TTL_SECONDS,
  formatClaimCode,
} from './claim.ts'

test('formatClaimCode: 8 chars split XXXX-XXXX, case/spacing normalized', () => {
  assert.equal(formatClaimCode('ABCDEFGH'), 'ABCD-EFGH')
  assert.equal(formatClaimCode('abcd efgh'), 'ABCD-EFGH')
  assert.equal(formatClaimCode('ABCD-EFGH'), 'ABCD-EFGH')
})

test('formatClaimCode: short codes pass through without a dangling dash', () => {
  assert.equal(formatClaimCode('ABC'), 'ABC')
  assert.equal(formatClaimCode(''), '')
})

test('buildClaimCodeMessage: code, expiry and single-use warning present', () => {
  const msg = buildClaimCodeMessage(
    'Sekolah Contoh',
    'ABCDEFGH',
    '2027-01-15T00:00:00Z'
  )
  assert.ok(msg.includes('Sekolah Contoh'))
  assert.ok(msg.includes('ABCD-EFGH'))
  assert.ok(msg.includes('satu kali') || msg.includes('sekali'))
  assert.ok(msg.includes('15 Januari 2027'))
})

test('buildClaimCodeMessage: portal URL included when supplied', () => {
  const withUrl = buildClaimCodeMessage(
    'Sekolah Contoh',
    'ABCDEFGH',
    '2027-01-15T00:00:00Z',
    'https://sekolah.example'
  )
  assert.ok(withUrl.includes('https://sekolah.example/dasbor'))
  const without = buildClaimCodeMessage(
    'Sekolah Contoh',
    'ABCDEFGH',
    '2027-01-15T00:00:00Z'
  )
  assert.ok(!without.includes('http'))
})

test('CLAIM_CODE_TTL_SECONDS: 7 days matches the migration default', () => {
  assert.equal(CLAIM_CODE_TTL_SECONDS, 604800)
})
