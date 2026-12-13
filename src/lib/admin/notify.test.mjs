// Unit tests for src/lib/admin/notify.ts — run with: node --test src/lib/admin/notify.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildStatusEmailHtml,
  buildStatusEmailSubject,
  buildStatusMessage,
  canEmailParent,
  statusExplanation,
  waMessageHref,
} from './notify.ts'

const REG = { kind: 'registration', ref: 'REG-2026-ABC123', parentName: 'Budi', email: 'b@x.id', phone: '0812-3456' }
const INQ = { kind: 'inquiry', ref: 'id-1', parentName: 'Sari', email: null, phone: '0812 9999' }

test('canEmailParent requires Resend config AND a record email', () => {
  assert.equal(canEmailParent({}, 'a@b.id'), false)
  assert.equal(canEmailParent({ RESEND_API_KEY: 'k' }, 'a@b.id'), false)
  assert.equal(canEmailParent({ RESEND_FROM_EMAIL: 'f' }, 'a@b.id'), false)
  assert.equal(canEmailParent({ RESEND_API_KEY: 'k', RESEND_FROM_EMAIL: 'f' }, 'a@b.id'), true)
  assert.equal(canEmailParent({ RESEND_API_KEY: 'k', RESEND_FROM_EMAIL: 'f' }, null), false)
  assert.equal(canEmailParent({ RESEND_API_KEY: 'k', RESEND_FROM_EMAIL: 'f' }, '   '), false)
})

test('waMessageHref normalizes 0 to 62 and URL-encodes the body', () => {
  const href = waMessageHref('0812-3456-789', 'Status: Diterima')
  assert.ok(href.startsWith('https://wa.me/628123456789?text='))
  assert.ok(href.endsWith(encodeURIComponent('Status: Diterima')))
  assert.ok(!href.includes(' '), 'message must be fully encoded')
})

test('buildStatusMessage names site, reference and status label in Indonesian', () => {
  const msg = buildStatusMessage('Sekolah Ceria', REG, 'Diterima', 'ACCEPTED')
  assert.match(msg, /Halo Budi/)
  assert.match(msg, /REG-2026-ABC123/)
  assert.match(msg, /Sekolah Ceria/)
  assert.match(msg, /Diterima/)
  assert.match(msg, /Selamat!/)
  assert.doesNotMatch(msg, /MXDP/)
})

test('buildStatusMessage uses inquiry phrasing without a reference number', () => {
  const msg = buildStatusMessage('Sekolah Ceria', INQ, 'Terjadwal', 'SCHEDULED')
  assert.match(msg, /permintaan kunjungan/)
  assert.match(msg, /Terjadwal/)
})

test('statusExplanation covers every inquiry and registration status', () => {
  for (const s of ['NEW', 'CONTACTED', 'SCHEDULED', 'VISITED', 'CLOSED', 'PENDING', 'VERIFIED', 'ACCEPTED', 'REJECTED']) {
    assert.ok(statusExplanation(s).length > 10, `missing explanation for ${s}`)
  }
})

test('email builder produces Indonesian HTML with site name and status', () => {
  const html = buildStatusEmailHtml('Sekolah Ceria', REG, 'Ditolak', 'REJECTED')
  assert.match(html, /Sekolah Ceria/)
  assert.match(html, /Ditolak/)
  assert.match(html, /Mohon maaf/)
  assert.doesNotMatch(html, /MXDP/)
  assert.equal(buildStatusEmailSubject(REG, 'Ditolak'), 'Pembaruan Status Pendaftaran PPDB: Ditolak')
})

test('email builder escapes parent-controlled HTML', () => {
  const html = buildStatusEmailHtml('Sekolah Ceria', { ...REG, parentName: '<img src=x>' }, 'Menunggu', 'PENDING')
  assert.ok(!html.includes('<img src=x>'))
  assert.ok(html.includes('&lt;img src=x&gt;'))
})
