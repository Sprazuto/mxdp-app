// Unit tests for src/lib/whatsapp/notify.ts — run with: node --test src/lib/whatsapp/notify.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildActivityMessage,
  buildInvoiceReceiptMessage,
  buildInvoiceReminderMessage,
  hasWaNumber,
  normalizeWaNumber,
  waChatHref,
} from './notify.ts'

test('normalizeWaNumber maps Indonesian spellings to 62… digits', () => {
  assert.equal(normalizeWaNumber('0812-3456-789'), '628123456789')
  assert.equal(normalizeWaNumber('0812 3456 789'), '628123456789')
  assert.equal(normalizeWaNumber('+62 812-3456-789'), '628123456789')
  assert.equal(normalizeWaNumber('(021) 7654321'), '62217654321')
  assert.equal(normalizeWaNumber('628123456789'), '628123456789')
  assert.equal(normalizeWaNumber('8123456789'), '628123456789')
  assert.equal(normalizeWaNumber(''), '')
  assert.equal(normalizeWaNumber(null), '')
  assert.equal(normalizeWaNumber(undefined), '')
})

test('hasWaNumber is false only for numbers with no digits', () => {
  assert.equal(hasWaNumber('0812 3456'), true)
  assert.equal(hasWaNumber(''), false)
  assert.equal(hasWaNumber('  - () '), false)
  assert.equal(hasWaNumber(null), false)
})

test('waChatHref normalizes the number and URL-encodes the message', () => {
  const href = waChatHref('0812-3456-789', 'Tagihan INV-1: Rp 200.000')
  assert.ok(href.startsWith('https://wa.me/628123456789?text='))
  assert.ok(href.endsWith(encodeURIComponent('Tagihan INV-1: Rp 200.000')))
  assert.ok(!href.includes(' '), 'message must be fully encoded')
})

test('waChatHref without a message is a plain wa.me link', () => {
  assert.equal(waChatHref('+62 812-34'), 'https://wa.me/6281234')
})

const REMINDER = {
  siteName: 'Sekolah Ceria',
  parentName: 'Budi',
  childName: 'Anak Contoh',
  invoiceNumber: 'INV-2026-ABC123',
  amountDueIdr: 'Rp200.000',
  dueDateLabel: '20 Des 2026',
  invoiceUrl: 'https://sekolah.example/dasbor/tagihan/inv-1',
}

test('invoice reminder names child, invoice, amount due, due date and link', () => {
  const msg = buildInvoiceReminderMessage({ ...REMINDER, overdue: false })
  assert.match(msg, /Halo Budi/)
  assert.match(msg, /Sekolah Ceria/)
  assert.match(msg, /INV-2026-ABC123/)
  assert.match(msg, /Anak Contoh/)
  assert.match(msg, /Rp200\.000/)
  assert.match(msg, /jatuh tempo pada 20 Des 2026/)
  assert.ok(msg.includes('https://sekolah.example/dasbor/tagihan/inv-1'))
  assert.doesNotMatch(msg, /MXDP/)
})

test('overdue reminder switches the due-date phrasing', () => {
  const msg = buildInvoiceReminderMessage({ ...REMINDER, overdue: true })
  assert.match(msg, /melewati jatuh tempo/)
  assert.match(msg, /20 Des 2026/)
  assert.doesNotMatch(msg, /jatuh tempo pada/)
})

test('paid receipt thanks the parent and marks the invoice lunas', () => {
  const msg = buildInvoiceReceiptMessage({
    siteName: 'Sekolah Ceria',
    parentName: 'Budi',
    childName: 'Anak Contoh',
    invoiceNumber: 'INV-2026-ABC123',
    amountIdr: 'Rp350.000',
    invoiceUrl: 'https://sekolah.example/dasbor/tagihan/inv-1',
  })
  assert.match(msg, /terima kasih/i)
  assert.match(msg, /lunas/)
  assert.match(msg, /INV-2026-ABC123/)
  assert.match(msg, /Rp350\.000/)
  assert.ok(msg.includes('/dasbor/tagihan/inv-1'))
  assert.doesNotMatch(msg, /MXDP/)
})

test('activity message carries the title and a dasbor link', () => {
  const msg = buildActivityMessage({
    siteName: 'Sekolah Ceria',
    parentName: 'Sari',
    childName: 'Anak Contoh',
    activityTitle: 'Bermain Balok',
    dashboardUrl: 'https://sekolah.example/dasbor',
  })
  assert.match(msg, /Halo Sari/)
  assert.match(msg, /Anak Contoh/)
  assert.match(msg, /"Bermain Balok"/)
  assert.ok(msg.endsWith('https://sekolah.example/dasbor'))
  assert.doesNotMatch(msg, /MXDP/)
})

test('templates never leak the white-label placeholder name', () => {
  for (const msg of [
    buildInvoiceReminderMessage({ ...REMINDER, overdue: false }),
    buildInvoiceReminderMessage({ ...REMINDER, overdue: true }),
    buildActivityMessage({
      siteName: 'Sekolah Ceria',
      parentName: 'Sari',
      childName: 'X',
      activityTitle: 'Y',
      dashboardUrl: 'https://x/dasbor',
    }),
  ]) {
    assert.doesNotMatch(msg, /MXDP/i)
  }
})
