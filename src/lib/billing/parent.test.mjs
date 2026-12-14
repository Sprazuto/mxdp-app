// Unit tests for src/lib/billing/parent.ts — run with:
//   node --test src/lib/billing/parent.test.mjs
//
// Access-proof layer: every invoice read is scoped to the caller's own
// registration_parents links AND excludes DRAFT twice (query .neq + app-side
// filter), so a draft or another family's invoice can never surface.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import { getParentInvoice, listParentInvoices } from './parent.ts'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

const PARENT_A = 'aaaaaaaa-0000-0000-0000-0000000000aa'
const PARENT_B = 'bbbbbbbb-0000-0000-0000-0000000000bb'
const REG_A = '11111111-0000-0000-0000-0000000000a1'
const REG_B = '22222222-0000-0000-0000-0000000000b2'

function invoiceRow(overrides = {}) {
  return {
    id: 'inv-' + Math.random().toString(36).slice(2, 10),
    created_at: '2026-12-01T08:00:00.000Z',
    invoice_number: 'INV-2026-AAAAAA',
    registration_id: REG_A,
    title: 'SPP Desember 2026',
    description: null,
    amount_idr: 1_500_000,
    due_date: '2026-12-31',
    status: 'SENT',
    ...overrides,
  }
}

// --- stub layer ------------------------------------------------------------------

function stubClient({ linkRows = [], invRows = [], regRows = [], payRows = [], error = null } = {}) {
  const calls = []
  const resultFor = (table) =>
    table === 'registration_parents' ? linkRows
      : table === 'invoices' ? invRows
      : table === 'registrations' ? regRows
      : payRows
  const builder = (table) => ({
    select: (...a) => (calls.push([table, 'select', ...a]), builder(table)),
    eq: (...a) => (calls.push([table, 'eq', ...a]), builder(table)),
    neq: (...a) => (calls.push([table, 'neq', ...a]), builder(table)),
    in: (...a) => (calls.push([table, 'in', ...a]), builder(table)),
    order: (...a) => (calls.push([table, 'order', ...a]), builder(table)),
    limit: (...a) => (calls.push([table, 'limit', ...a]), builder(table)),
    maybeSingle: () =>
      Promise.resolve({ data: resultFor(table)[0] ?? null, error }),
    then: (onFulfilled, onRejected) =>
      Promise.resolve({ data: resultFor(table), error }).then(onFulfilled, onRejected),
  })
  return {
    calls,
    from(table) {
      calls.push(['from', table])
      return builder(table)
    },
  }
}

test('invoice reads are always scoped to the caller user id and non-DRAFT', async () => {
  const client = stubClient({ linkRows: [{ registration_id: REG_A }] })
  await listParentInvoices(client, PARENT_A)
  assert.deepEqual(
    client.calls.find((c) => c[0] === 'registration_parents' && c[1] === 'eq'),
    ['registration_parents', 'eq', 'parent_user_id', PARENT_A]
  )
  assert.deepEqual(
    client.calls.find((c) => c[0] === 'invoices' && c[1] === 'in'),
    ['invoices', 'in', 'registration_id', [REG_A]]
  )
  assert.deepEqual(
    client.calls.find((c) => c[0] === 'invoices' && c[1] === 'neq'),
    ['invoices', 'neq', 'status', 'DRAFT']
  )
})

test('parent selects use the column-scoped lists, never select(*)', async () => {
  const inv = invoiceRow()
  const client = stubClient({
    linkRows: [{ registration_id: REG_A }],
    invRows: [inv],
    regRows: [],
    payRows: [],
  })
  await getParentInvoice(client, PARENT_A, inv.id)
  const invoiceSelect = client.calls.find((c) => c[0] === 'invoices' && c[1] === 'select')
  const paymentSelect = client.calls.find((c) => c[0] === 'invoice_payments' && c[1] === 'select')
  for (const select of [invoiceSelect, paymentSelect]) {
    assert.ok(select, 'a select call exists for the table')
    assert.notEqual(select[2], '*')
  }
  // The admin audit columns must never reach a parent payload.
  assert.ok(!invoiceSelect[2].includes('created_by'))
  assert.ok(!invoiceSelect[2].includes('status_changed_by'))
  assert.ok(!paymentSelect[2].includes('recorded_by'))
})

test('no links short-circuits: invoices are never queried', async () => {
  const client = stubClient({ linkRows: [] })
  const rows = await listParentInvoices(client, PARENT_A)
  assert.deepEqual(rows, [])
  assert.equal(client.calls.filter((c) => c[0] === 'invoices').length, 0)
})

test('getParentInvoice re-scopes the detail read to linked registrations', async () => {
  const inv = invoiceRow()
  const client = stubClient({
    linkRows: [{ registration_id: REG_A }],
    invRows: [inv],
    regRows: [{
      id: REG_A,
      registration_number: 'REG-2026-AAAAAA',
      child_full_name: 'Ayu Satu',
      child_nickname: 'Ayu',
    }],
    payRows: [{ id: 'p1', invoice_id: inv.id, amount_idr: 5, paid_on: '2026-12-10', method: 'CASH', note: null, created_at: 'x', recorded_by: null }],
  })
  const detail = await getParentInvoice(client, PARENT_A, inv.id)
  assert.ok(detail)
  assert.equal(detail.invoice.id, inv.id)
  assert.equal(detail.payments.length, 1)
  assert.deepEqual(
    client.calls.filter((c) => c[0] === 'invoices' && c[1] === 'eq'),
    [['invoices', 'eq', 'id', inv.id]]
  )
})

test('getParentInvoice returns null without links — payments never queried', async () => {
  const client = stubClient({ linkRows: [] })
  const detail = await getParentInvoice(client, PARENT_A, 'some-id')
  assert.equal(detail, null)
  assert.equal(client.calls.filter((c) => c[0] === 'invoice_payments').length, 0)
})

test('app-side filter hides DRAFT even if the query layer regressed', async () => {
  // The stub returns whatever is seeded — simulating a filter that failed to
  // exclude DRAFT. The module must still refuse to surface it.
  const client = stubClient({
    linkRows: [{ registration_id: REG_A }],
    invRows: [invoiceRow({ status: 'DRAFT' }), invoiceRow({ status: 'SENT' })],
    regRows: [],
  })
  const rows = await listParentInvoices(client, PARENT_A)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].status, 'SENT')
})

// --- real client over real HTTP (fake Supabase server, still no live DB) ---------

test('integration: a parent only ever sees their own linked, published invoices', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push(
      {
        id: REG_A,
        registration_number: 'REG-2026-AAAAAA',
        child_full_name: 'Ayu Satu',
        child_nickname: 'Ayu',
        program_applied: 'KB',
        status: 'VERIFIED',
        created_at: '2026-12-01T08:00:00.000Z',
      },
      {
        id: REG_B,
        registration_number: 'REG-2026-BBBBBB',
        child_full_name: 'Bima Dua',
        child_nickname: null,
        program_applied: 'TK A',
        status: 'PENDING',
        created_at: '2026-12-02T08:00:00.000Z',
      }
    )
    fake.tables.registration_parents.push(
      { registration_id: REG_A, parent_user_id: PARENT_A, linked_at: 'x', linked_by: null },
      { registration_id: REG_B, parent_user_id: PARENT_B, linked_at: 'x', linked_by: null }
    )
    const invSentA = invoiceRow({ id: 'inv-a1', invoice_number: 'INV-2026-000001', registration_id: REG_A })
    const invDraftA = invoiceRow({ id: 'inv-a2', invoice_number: 'INV-2026-000002', registration_id: REG_A, status: 'DRAFT' })
    const invB = invoiceRow({ id: 'inv-b1', invoice_number: 'INV-2026-000003', registration_id: REG_B })
    fake.tables.invoices.push(invSentA, invDraftA, invB)
    fake.tables.invoice_payments.push({
      id: 'pay-a1',
      invoice_id: 'inv-a1',
      amount_idr: 500_000,
      paid_on: '2026-12-10',
      method: 'CASH',
      note: null,
      recorded_by: null,
      created_at: '2026-12-10T08:00:00.000Z',
    })
    const client = createClient(fake.url, 'test-anon-key')

    // Parent A: sees only REG_A's published invoice — the draft on the same
    // registration and parent B's invoice are both invisible.
    const forA = await listParentInvoices(client, PARENT_A)
    assert.deepEqual(forA.map((i) => i.id), ['inv-a1'])

    // Parent B: sees their own.
    const forB = await listParentInvoices(client, PARENT_B)
    assert.deepEqual(forB.map((i) => i.id), ['inv-b1'])

    // Cross-parent detail reads are indistinguishable from not-found.
    assert.equal(await getParentInvoice(client, PARENT_A, 'inv-b1'), null)
    assert.equal(await getParentInvoice(client, PARENT_B, 'inv-a1'), null)
    // So is the draft, even for its own family.
    assert.equal(await getParentInvoice(client, PARENT_A, 'inv-a2'), null)

    // Detail carries the recorded payments for the visible invoice.
    const detail = await getParentInvoice(client, PARENT_A, 'inv-a1')
    assert.equal(detail.invoice.registration_number, 'REG-2026-AAAAAA')
    assert.equal(detail.payments.length, 1)
    assert.equal(detail.payments[0].amount_idr, 500_000)
  } finally {
    await fake.close()
  }
})
