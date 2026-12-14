// Unit tests for src/lib/admin/access.ts — run with: node --test src/lib/admin/access.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import { adminEmails, isAdminEmail, waHref, sanitizeSearch, clampPage, isUuid } from './access.ts'

test('adminEmails parses a comma-separated allowlist', () => {
  process.env.ADMIN_EMAILS = ' Ana@X.id , bob@y.id ,, '
  assert.deepEqual(adminEmails(), ['ana@x.id', 'bob@y.id'])
})

test('isAdminEmail is case-insensitive and trims', () => {
  process.env.ADMIN_EMAILS = 'ana@x.id'
  assert.equal(isAdminEmail('ANA@x.id'), true)
  assert.equal(isAdminEmail(' ana@x.id '), true)
  assert.equal(isAdminEmail('mallory@evil.id'), false)
  assert.equal(isAdminEmail(null), false)
  assert.equal(isAdminEmail(''), false)
})

test('isAdminEmail denies everyone when the allowlist is empty', () => {
  delete process.env.ADMIN_EMAILS
  assert.equal(isAdminEmail('ana@x.id'), false)
})

test('waHref strips punctuation and maps the 0 trunk prefix to 62', () => {
  assert.equal(waHref('0812-3456-789'), 'https://wa.me/628123456789')
  assert.equal(waHref('+62 812 3456 789'), 'https://wa.me/628123456789')
  assert.equal(waHref('(021) 555-0123'), 'https://wa.me/62215550123')
})

test('sanitizeSearch removes PostgREST filter-breaking characters', () => {
  assert.equal(sanitizeSearch('  Budi,Santoso%_(x)"  '), 'Budi Santoso x')
  assert.equal(sanitizeSearch('a'.repeat(200)).length, 80)
})

test('clampPage defaults to 1 and floors invalid input', () => {
  assert.equal(clampPage(undefined), 1)
  assert.equal(clampPage('abc'), 1)
  assert.equal(clampPage('0'), 1)
  assert.equal(clampPage('-3'), 1)
  assert.equal(clampPage('4'), 4)
  assert.equal(clampPage(['2', '9']), 2)
})

test('isUuid gates ids before they reach PostgREST', () => {
  assert.equal(isUuid('11111111-2222-3333-4444-555555555555'), true)
  assert.equal(isUuid('AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE'), true)
  assert.equal(isUuid(' 11111111-2222-3333-4444-555555555555 '), true)
  assert.equal(isUuid('not-a-uuid'), false)
  assert.equal(isUuid('11111111-2222-3333-4444'), false)
  assert.equal(isUuid("1' OR '1'='1"), false)
  assert.equal(isUuid(''), false)
})
