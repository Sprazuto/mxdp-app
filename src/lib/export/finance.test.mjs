// Unit tests for src/lib/export/finance.ts — run with:
//   node --test src/lib/export/finance.test.mjs
//
// The queries run against the fake PostgREST server through a real
// supabase-js client, so the due_date/paid_on range filters are exercised
// on the wire.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import { startFakeSupabase } from '../../testing/fake-supabase.mjs'
import { buildFinanceReport, financeSubtitle } from './finance.ts'
import { csvDocument } from './core.ts'

const fake = await startFakeSupabase()
const client = createClient(fake.url, 'test-anon-key', {
  auth: { persistSession: false, autoRefreshToken: false },
})

const REG_A = '11111111-0000-0000-0000-0000000000a1'
const REG_B = '11111111-0000-0000-0000-0000000000b2'
const INV_1 = '22222222-0000-0000-0000-0000000000a1'
const INV_2 = '22222222-0000-0000-0000-0000000000a2'
const INV_OLD = '22222222-0000-0000-0000-0000000000a3'

test.after(() => fake.close())

test.beforeEach(() => {
  fake.tables.registrations.length = 0
  fake.tables.invoices.length = 0
  fake.tables.invoice_payments.length = 0
})

function seedLedger() {
  fake.tables.registrations.push(
    { id: REG_A, registration_number: 'REG-001', child_full_name: 'Ayu' },
    { id: REG_B, registration_number: 'REG-002', child_full_name: 'Bima' }
  )
  fake.tables.invoices.push(
    {
      id: INV_1,
      created_at: '2026-11-25T08:00:00.000Z',
      invoice_number: 'INV-2026-AAAA01',
      registration_id: REG_A,
      title: 'SPP Desember',
      amount_idr: 300_000,
      due_date: '2026-12-10',
      status: 'PAID',
    },
    {
      id: INV_2,
      created_at: '2026-12-01T08:00:00.000Z',
      invoice_number: 'INV-2026-AAAA02',
      registration_id: REG_B,
      title: 'SPP Desember',
      amount_idr: 300_000,
      due_date: '2026-12-15',
      status: 'SENT',
    },
    {
      // Due outside the range — excluded from the invoice section, but its
      // in-range payment must still appear in the payment section.
      id: INV_OLD,
      created_at: '2026-10-01T08:00:00.000Z',
      invoice_number: 'INV-2026-AAAA00',
      registration_id: REG_A,
      title: 'SPP November',
      amount_idr: 300_000,
      due_date: '2026-11-10',
      status: 'SENT',
    }
  )
  fake.tables.invoice_payments.push(
    {
      id: 'p1',
      invoice_id: INV_1,
      amount_idr: 300_000,
      paid_on: '2026-12-05',
      method: 'TRANSFER',
      note: null,
    },
    {
      id: 'p2',
      invoice_id: INV_2,
      amount_idr: 100_000,
      paid_on: '2026-12-07',
      method: 'CASH',
      note: 'Cicilan pertama',
    },
    {
      id: 'p3',
      invoice_id: INV_OLD,
      amount_idr: 150_000,
      paid_on: '2026-12-03',
      method: 'TRANSFER',
      note: null,
    },
    {
      // Paid outside the range — excluded from the payment section but
      // still counted toward INV_2's balance.
      id: 'p4',
      invoice_id: INV_2,
      amount_idr: 50_000,
      paid_on: '2026-11-30',
      method: 'CASH',
      note: null,
    }
  )
}

test('finance report filters by due_date / paid_on and joins labels', async () => {
  seedLedger()
  const report = await buildFinanceReport(
    client,
    { from: '2026-12-01', to: '2026-12-31' },
    '2026-12-21'
  )
  assert.equal(report.invoiceCount, 2)
  assert.equal(report.paymentCount, 3)
  assert.equal(report.totalIdr, 600_000)
  // INV_2 counts its November payment toward the true balance.
  assert.equal(report.paidIdr, 450_000)
  assert.equal(report.receivedIdr, 550_000)

  const [invoiceSection, paymentSection] = report.sections
  assert.equal(invoiceSection.heading, 'INVOICE')
  assert.equal(paymentSection.heading, 'PEMBAYARAN')
  // 2 invoices + TOTAL row.
  assert.equal(invoiceSection.rows.length, 3)
  // 3 in-range payments + TOTAL row.
  assert.equal(paymentSection.rows.length, 4)

  const inv2 = invoiceSection.rows.find((r) => r[0] === 'INV-2026-AAAA02')
  assert.ok(inv2)
  assert.equal(inv2[6], 150_000) // terbayar all-time
  assert.equal(inv2[7], 150_000) // sisa
  assert.equal(inv2[8], 'Lewat Jatuh Tempo') // SENT past due vs 2026-12-21

  const oldPayment = paymentSection.rows.find((r) => r[1] === 'INV-2026-AAAA00')
  assert.ok(oldPayment, 'payment of out-of-range invoice is still listed')
  assert.equal(oldPayment[3], 'Ayu')
  assert.equal(oldPayment[5], 150_000)
})

test('the composed CSV is a valid two-section document', async () => {
  seedLedger()
  const report = await buildFinanceReport(
    client,
    { from: '2026-12-01', to: '2026-12-31' },
    '2026-12-21'
  )
  const csv = csvDocument(report.sections)
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.ok(csv.includes('INVOICE\r\n'))
  assert.ok(csv.includes('\r\n\r\nPEMBAYARAN\r\n'))
  assert.ok(csv.includes('INV-2026-AAAA01'))
  assert.ok(csv.includes('"Cicilan pertama"') || csv.includes('Cicilan pertama'))
  assert.ok(!csv.includes('INV-2026-AAAA00,10 Nov'))
})

test('financeSubtitle spells out both filter semantics', () => {
  const s = financeSubtitle({ from: '2026-12-01', to: '2026-12-31' })
  assert.ok(s.includes('2026-12-01'))
  assert.ok(s.includes('2026-12-31'))
})
