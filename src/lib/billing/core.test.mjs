// Unit tests for src/lib/billing/core.ts — run with:
//   node --test src/lib/billing/core.test.mjs
// Pure-module coverage: rupiah parsing, strict calendar dates, the status
// transition allowlist, derived OVERDUE, and ledger math.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  allowedInvoiceTransitions,
  canTransitionInvoice,
  formatIdr,
  generateInvoiceNumber,
  INVOICE_NUMBER_PATTERN,
  invoiceDisplayStatus,
  isInvoiceStatus,
  isIsoDate,
  isPaymentMethod,
  isValidPaidOnDate,
  MAX_INVOICE_AMOUNT_IDR,
  normalizeInvoiceText,
  parentInvoiceStatusCopy,
  parseIdrAmount,
  paymentTotals,
  todayIso,
} from './core.ts'

// --- parseIdrAmount: every malformed shape is refused -------------------------

test('parseIdrAmount accepts plain digits and dotted thousands', () => {
  assert.equal(parseIdrAmount('1500000'), 1_500_000)
  assert.equal(parseIdrAmount('1.500.000'), 1_500_000)
  assert.equal(parseIdrAmount('Rp 1.500.000'), 1_500_000)
  assert.equal(parseIdrAmount('rp2.000'), 2_000)
  assert.equal(parseIdrAmount('  750000  '), 750_000)
  assert.equal(parseIdrAmount('999999999999'), MAX_INVOICE_AMOUNT_IDR)
})

test('parseIdrAmount rejects zero, negatives and empty input', () => {
  for (const bad of [null, undefined, '', '   ', '0', '0.000', '-5000', '-1.000']) {
    assert.equal(parseIdrAmount(bad), null, String(bad))
  }
})

test('parseIdrAmount rejects decimals, commas and non-numeric text', () => {
  for (const bad of [
    '1500.5',
    '1.500.000,00',
    '1,500,000',
    'abc',
    '12a3',
    'Rp',
    'Rp abc',
    '1.5000',
    '.500',
    '500.',
    '1..000',
    '1_000',
  ]) {
    assert.equal(parseIdrAmount(bad), null, String(bad))
  }
})

test('parseIdrAmount rejects amounts past the sanity bound and unsafe integers', () => {
  assert.equal(parseIdrAmount('1000000000000'), null) // MAX + 1
  assert.equal(parseIdrAmount('99999999999999999'), null)
})

test('formatIdr renders Indonesian rupiah with no decimals', () => {
  // The separator between "Rp" and the digits is locale-defined (plain
  // space or NBSP depending on ICU) — assert the shape, not the byte.
  assert.match(formatIdr(1_500_000), /^Rp\s?1\.500\.000$/)
  assert.match(formatIdr(1), /^Rp\s?1$/)
  assert.equal(formatIdr(null), '—')
  assert.equal(formatIdr(undefined), '—')
  assert.equal(formatIdr(Number.NaN), '—')
})

// --- isIsoDate: real calendar dates only --------------------------------------

test('isIsoDate accepts real ISO calendar dates', () => {
  assert.equal(isIsoDate('2026-12-31'), true)
  assert.equal(isIsoDate('2024-02-29'), true) // leap year
  assert.equal(isIsoDate('2026-01-01'), true)
})

test('isIsoDate rejects impossible calendar dates', () => {
  for (const bad of [
    '2026-02-30', // rolls over to March in Date.parse — must not pass
    '2026-02-29', // 2026 is not a leap year
    '2026-04-31',
    '2026-13-01',
    '2026-00-15',
    '2026-01-00',
    '2026-01-32',
  ]) {
    assert.equal(isIsoDate(bad), false, bad)
  }
})

test('isIsoDate rejects malformed shapes', () => {
  for (const bad of [
    null, undefined, '', 'tomorrow', '31-12-2026', '2026/12/31',
    '2026-1-1', '26-12-31', '20261231', ' 2026-12-31x',
  ]) {
    assert.equal(isIsoDate(bad), false, String(bad))
  }
})

test('todayIso is the Asia/Jakarta date, not the server-local one', () => {
  // 2026-12-14 17:30 UTC is already 2026-12-15 00:30 WIB — a UTC-derived
  // "today" would wrongly reject a same-morning Jakarta payment.
  assert.equal(todayIso(new Date('2026-12-14T17:30:00Z')), '2026-12-15')
  // 06:59 WIB Dec 14 is still Dec 14 in Jakarta but Dec 13 in UTC.
  assert.equal(todayIso(new Date('2026-12-13T23:59:00Z')), '2026-12-14')
  // Midday UTC and Jakarta agree — sanity check the format stays ISO.
  assert.match(todayIso(new Date('2026-12-14T05:00:00Z')), /^2026-12-14$/)
})

test('isValidPaidOnDate refuses future dates but allows today and the past', () => {
  const today = '2026-12-14'
  assert.equal(isValidPaidOnDate('2026-12-14', today), true)
  assert.equal(isValidPaidOnDate('2026-12-13', today), true)
  assert.equal(isValidPaidOnDate('2026-12-15', today), false)
  assert.equal(isValidPaidOnDate('2027-01-01', today), false)
  assert.equal(isValidPaidOnDate('not-a-date', today), false)
  assert.equal(isValidPaidOnDate('2026-02-30', today), false)
})

// --- transitions --------------------------------------------------------------

test('invoice transition allowlist is forward-only with terminal VOID', () => {
  assert.equal(canTransitionInvoice('DRAFT', 'SENT'), true)
  assert.equal(canTransitionInvoice('DRAFT', 'VOID'), true)
  assert.equal(canTransitionInvoice('DRAFT', 'PAID'), false)
  assert.equal(canTransitionInvoice('SENT', 'PAID'), true)
  assert.equal(canTransitionInvoice('SENT', 'VOID'), true)
  assert.equal(canTransitionInvoice('SENT', 'DRAFT'), false)
  assert.equal(canTransitionInvoice('PAID', 'SENT'), true) // correction path
  assert.equal(canTransitionInvoice('PAID', 'VOID'), false)
  assert.equal(canTransitionInvoice('VOID', 'SENT'), false)
  assert.deepEqual(allowedInvoiceTransitions('VOID'), [])
})

test('status/method guards reject unknown values', () => {
  assert.equal(isInvoiceStatus('SENT'), true)
  assert.equal(isInvoiceStatus('OVERDUE'), false) // display-only, never stored
  assert.equal(isInvoiceStatus(''), false)
  assert.equal(isPaymentMethod('CASH'), true)
  assert.equal(isPaymentMethod('TRANSFER'), true)
  assert.equal(isPaymentMethod('QRIS'), false)
})

// --- derived OVERDUE ------------------------------------------------------------

test('invoiceDisplayStatus derives OVERDUE only for SENT past due', () => {
  const today = '2026-12-14'
  assert.equal(invoiceDisplayStatus('SENT', '2026-12-13', today), 'OVERDUE')
  assert.equal(invoiceDisplayStatus('SENT', '2026-12-14', today), 'SENT') // due today: not overdue
  assert.equal(invoiceDisplayStatus('SENT', '2026-12-20', today), 'SENT')
  assert.equal(invoiceDisplayStatus('PAID', '2020-01-01', today), 'PAID')
  assert.equal(invoiceDisplayStatus('VOID', '2020-01-01', today), 'VOID')
  assert.equal(invoiceDisplayStatus('DRAFT', '2020-01-01', today), 'DRAFT')
  assert.equal(invoiceDisplayStatus('SENT', 'bad-date', today), 'SENT')
})

// --- identifiers + text ---------------------------------------------------------

test('generateInvoiceNumber matches the INV-YYYY-XXXXXX pattern', () => {
  for (let i = 0; i < 20; i++) {
    const n = generateInvoiceNumber(new Date('2026-06-15T00:00:00'))
    assert.match(n, INVOICE_NUMBER_PATTERN)
    assert.ok(n.startsWith('INV-2026-'))
  }
})

test('normalizeInvoiceText trims, collapses whitespace and caps length', () => {
  assert.equal(normalizeInvoiceText('  SPP   Januari\n 2027  ', 120), 'SPP Januari 2027')
  assert.equal(normalizeInvoiceText(null, 10), '')
  assert.equal(normalizeInvoiceText('abcdefghij', 5), 'abcde')
})

test('parentInvoiceStatusCopy has copy for every display status', () => {
  for (const s of ['SENT', 'OVERDUE', 'PAID', 'VOID']) {
    const copy = parentInvoiceStatusCopy(s)
    assert.ok(copy.label.length > 0, s)
  }
})

// --- ledger math ------------------------------------------------------------------

test('paymentTotals sums payments and floors the balance at zero', () => {
  assert.deepEqual(paymentTotals(1_000_000, []), { paidIdr: 0, remainingIdr: 1_000_000 })
  assert.deepEqual(
    paymentTotals(1_000_000, [{ amount_idr: 400_000 }, { amount_idr: 600_000 }]),
    { paidIdr: 1_000_000, remainingIdr: 0 }
  )
  // Overpayment never produces a negative remaining balance.
  assert.deepEqual(
    paymentTotals(1_000_000, [{ amount_idr: 1_500_000 }]),
    { paidIdr: 1_500_000, remainingIdr: 0 }
  )
})
