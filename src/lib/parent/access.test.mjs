// Unit tests for src/lib/parent/access.ts — run with:
//   node --test src/lib/parent/access.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import { sanitizeParentNext } from './access.ts'

test('empty and missing next values fall back to /dasbor', () => {
  assert.equal(sanitizeParentNext(undefined), '/dasbor')
  assert.equal(sanitizeParentNext(null), '/dasbor')
  assert.equal(sanitizeParentNext(''), '/dasbor')
  assert.equal(sanitizeParentNext('   '), '/dasbor')
})

test('the dashboard path and its subpaths are accepted', () => {
  assert.equal(sanitizeParentNext('/dasbor'), '/dasbor')
  assert.equal(sanitizeParentNext('/dasbor/'), '/dasbor/')
  assert.equal(sanitizeParentNext(' /dasbor '), '/dasbor')
})

test('external and scheme URLs are never redirect targets', () => {
  for (const malicious of [
    '//evil.example',
    '//evil.example/dasbor',
    'https://evil.example',
    'https://evil.example/dasbor',
    'javascript:alert(1)',
    'data:text/html,<script>x</script>',
    'evil.example',
    '/\\evil.example',
    '/%2f%2fevil.example',
    '/dasbor/../admin',
    '/dasbor?next=//evil.example',
    '/dasbor#//evil.example',
    '/dasbor\\evil.example',
    '/@evil.example',
  ]) {
    assert.equal(sanitizeParentNext(malicious), '/dasbor', malicious)
  }
})

test('paths outside the parent portal are refused', () => {
  for (const offScope of ['/admin', '/admin/registrations', '/', '/pendaftaran/status', '/dasborx']) {
    assert.equal(sanitizeParentNext(offScope), '/dasbor', offScope)
  }
})

test('overlong values fall back', () => {
  assert.equal(sanitizeParentNext(`/dasbor/${'a'.repeat(300)}`), '/dasbor')
})
