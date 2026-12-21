// Unit tests for src/lib/notify/events.ts — run with: node --test src/lib/notify/events.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  attendanceNotifyKey,
  buildAttendanceEmail,
  buildContentEmail,
  buildInvoiceEmail,
  canSendOpsEmail,
  contentNotifyKey,
  invoiceNotifyKey,
  normalizeRecipients,
  OPS_EMAIL_DAILY_BUDGET,
} from './events.ts'

const ENV = { RESEND_API_KEY: 're_x', RESEND_FROM_EMAIL: 'noreply@x.id' }

const INVOICE = {
  invoiceNumber: 'INV-2026-0001',
  title: 'SPP Desember',
  amountIdr: 1500000,
  dueDate: '2026-12-31',
  parentName: 'Budi',
  childName: 'Ani',
  registrationNumber: 'REG-2026-ABC123',
}

const ATTENDANCE = {
  parentName: 'Budi',
  childName: 'Ani',
  registrationNumber: 'REG-2026-ABC123',
  date: '2026-12-21',
  session: 'PAGI',
  status: 'SAKIT',
  notes: 'Demam sejak semalam',
}

test('canSendOpsEmail needs Resend config AND a usable recipient', () => {
  assert.equal(canSendOpsEmail({}, 'a@b.id'), false)
  assert.equal(canSendOpsEmail({ RESEND_API_KEY: 'k' }, 'a@b.id'), false)
  assert.equal(canSendOpsEmail({ RESEND_FROM_EMAIL: 'f' }, 'a@b.id'), false)
  assert.equal(canSendOpsEmail(ENV, 'a@b.id'), true)
  assert.equal(canSendOpsEmail(ENV, ['a@b.id', 'c@d.id']), true)
  assert.equal(canSendOpsEmail(ENV, null), false)
  assert.equal(canSendOpsEmail(ENV, [null, '  ', undefined]), false)
})

test('normalizeRecipients trims, drops blanks and dedupes', () => {
  assert.deepEqual(normalizeRecipients(' a@b.id '), ['a@b.id'])
  assert.deepEqual(normalizeRecipients(['a@b.id', ' a@b.id ', null, '', 'c@d.id']), ['a@b.id', 'c@d.id'])
  assert.deepEqual(normalizeRecipients(undefined), [])
})

test('dedupe keys are deterministic and fully identify the event', () => {
  assert.equal(
    invoiceNotifyKey('inv-1', 'sent'),
    'ops:invoice:inv-1:to-SENT'
  )
  assert.notEqual(invoiceNotifyKey('inv-1', 'SENT'), invoiceNotifyKey('inv-1', 'PAID'))
  assert.equal(
    attendanceNotifyKey('reg-1', '2026-12-21', 'PAGI', 'SAKIT'),
    'ops:attendance:reg-1:2026-12-21:PAGI:SAKIT'
  )
  // A status correction is a different fact — different key, new mail.
  assert.notEqual(
    attendanceNotifyKey('reg-1', '2026-12-21', 'PAGI', 'SAKIT'),
    attendanceNotifyKey('reg-1', '2026-12-21', 'PAGI', 'HADIR')
  )
  assert.equal(contentNotifyKey('homePage'), 'ops:content:homePage')
  assert.equal(contentNotifyKey('  '), 'ops:content:unknown')
})

test('invoice SENT email carries amount, due date and both references', () => {
  const { subject, html } = buildInvoiceEmail('Sekolah Ceria', INVOICE, 'SENT')
  assert.match(subject, /Tagihan Baru/)
  assert.match(subject, /INV-2026-0001/)
  assert.match(html, /Sekolah Ceria/)
  assert.match(html, /SPP Desember/)
  assert.match(html, /Rp.*1\.500\.000/)
  assert.match(html, /2026-12-31/)
  assert.match(html, /REG-2026-ABC123/)
  assert.match(html, /Ani/)
})

test('invoice PAID and VOID emails have distinct subjects', () => {
  const paid = buildInvoiceEmail('Sekolah Ceria', INVOICE, 'PAID')
  assert.equal(paid.subject, 'Pembayaran Diterima: INV-2026-0001 — Lunas')
  assert.match(paid.html, /lunas/)
  const voided = buildInvoiceEmail('Sekolah Ceria', INVOICE, 'VOID')
  assert.equal(voided.subject, 'Tagihan Dibatalkan: INV-2026-0001')
  assert.match(voided.html, /dibatalkan/)
})

test('attendance email translates session/status labels and includes notes', () => {
  const { subject, html } = buildAttendanceEmail('Sekolah Ceria', ATTENDANCE)
  assert.equal(subject, 'Kehadiran Ani: Sakit — 2026-12-21 (Pagi)')
  assert.match(html, /Sakit/)
  assert.match(html, /Pagi/)
  assert.match(html, /Demam sejak semalam/)
})

test('attendance email omits the notes row when there are none', () => {
  const { html } = buildAttendanceEmail('Sekolah Ceria', { ...ATTENDANCE, notes: null })
  assert.doesNotMatch(html, /Catatan<\/td>/)
})

test('content email names the doc type and tags', () => {
  const { subject, html } = buildContentEmail('Sekolah Ceria', {
    docType: 'homePage',
    tags: ['sanity:homePage'],
    at: '21/12/2026 10.00.00',
  })
  assert.equal(subject, '[Admin] Konten diperbarui: homePage')
  assert.match(html, /sanity:homePage/)
  assert.match(html, /per jam/)
})

test('all builders escape record-controlled HTML', () => {
  const evil = '<img src=x onerror=alert(1)>'
  const inv = buildInvoiceEmail('Sekolah Ceria', { ...INVOICE, parentName: evil }, 'SENT')
  const att = buildAttendanceEmail('Sekolah Ceria', { ...ATTENDANCE, notes: evil })
  const con = buildContentEmail('Sekolah <b>Ceria</b>', { docType: evil, tags: [evil], at: 'x' })
  for (const html of [inv.html, att.html, con.html]) {
    assert.ok(!html.includes('<img src=x'))
    assert.ok(!html.includes('<b>Ceria</b>'))
  }
})

test('ops daily budget stays under the Resend free-tier day cap', () => {
  assert.ok(OPS_EMAIL_DAILY_BUDGET < 100)
})
