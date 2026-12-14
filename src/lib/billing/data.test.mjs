// Unit tests for src/lib/billing/data.ts — run with:
//   node --test src/lib/billing/data.test.mjs
//
// Two layers, like lib/parent/data.test.mjs:
//   1. Stub-client tests — the injected fake records the exact PostgREST
//      calls, proving filters/guards are always applied.
//   2. Fake-server tests — a REAL @supabase/supabase-js client over real
//      HTTP against src/testing/fake-supabase.mjs, which emulates the
//      migration-08 trigger set (unique invoice_number, lifecycle
//      transitions, payment guards).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

import {
  createInvoice,
  deleteDraftInvoice,
  deletePayment,
  getInvoiceBundle,
  listBillableRegistrations,
  listInvoices,
  recordPayment,
  transitionInvoice,
  updateInvoiceDraft,
} from './data.ts'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

const REG_A = '11111111-0000-0000-0000-0000000000a1'
const INV_ID = '22222222-0000-0000-0000-0000000000aa'
const ADMIN_ID = '99999999-0000-0000-0000-0000000000aa'

const INVOICE = {
  id: INV_ID,
  created_at: '2026-12-01T08:00:00.000Z',
  invoice_number: 'INV-2026-AAAAAA',
  registration_id: REG_A,
  title: 'SPP Desember 2026',
  description: null,
  amount_idr: 1_500_000,
  due_date: '2026-12-31',
  status: 'SENT',
  created_by: ADMIN_ID,
  status_changed_by: null,
}

// --- stub layer -----------------------------------------------------------------

/* A chainable stub recording every PostgREST call; per-table queued results
   drive maybeSingle/single and terminal builder awaits. */
function stubClient({ tables = {}, queue = [] } = {}) {
  const calls = []
  const enqueued = [...queue]
  const builder = (table, method) => ({
    select: (...args) => (calls.push([method, 'select', ...args]), builder(table, method)),
    eq: (...args) => (calls.push([method, 'eq', ...args]), builder(table, method)),
    neq: (...args) => (calls.push([method, 'neq', ...args]), builder(table, method)),
    lt: (...args) => (calls.push([method, 'lt', ...args]), builder(table, method)),
    in: (...args) => (calls.push([method, 'in', ...args]), builder(table, method)),
    or: (...args) => (calls.push([method, 'or', ...args]), builder(table, method)),
    ilike: (...args) => (calls.push([method, 'ilike', ...args]), builder(table, method)),
    order: (...args) => (calls.push([method, 'order', ...args]), builder(table, method)),
    limit: (...args) => (calls.push([method, 'limit', ...args]), builder(table, method)),
    range: (...args) => (calls.push([method, 'range', ...args]), builder(table, method)),
    insert: (...args) => (calls.push([method, 'insert', ...args]), builder(table, method)),
    update: (...args) => (calls.push([method, 'update', ...args]), builder(table, method)),
    delete: () => (calls.push([method, 'delete']), builder(table, method)),
    maybeSingle: () =>
      Promise.resolve(enqueued.shift() ?? { data: (tables[table] ?? [])[0] ?? null, error: null }),
    single: () =>
      Promise.resolve(enqueued.shift() ?? { data: (tables[table] ?? [])[0] ?? null, error: null }),
    then: (onFulfilled, onRejected) =>
      Promise.resolve(
        enqueued.shift() ?? { data: tables[table] ?? [], error: null, count: (tables[table] ?? []).length }
      ).then(onFulfilled, onRejected),
  })
  return {
    calls,
    from(table) {
      calls.push(['from', table])
      return builder(table, 'read')
    },
  }
}

test('listInvoices maps OVERDUE to SENT + past due_date, plain statuses to eq', async () => {
  const client = stubClient({ tables: { invoices: [] } })
  await listInvoices(client, { status: 'OVERDUE', today: '2026-12-14' })
  assert.deepEqual(client.calls.find((c) => c[0] === 'read' && c[1] === 'eq'), ['read', 'eq', 'status', 'SENT'])
  assert.deepEqual(client.calls.find((c) => c[0] === 'read' && c[1] === 'lt'), ['read', 'lt', 'due_date', '2026-12-14'])

  const plain = stubClient({ tables: { invoices: [] } })
  await listInvoices(plain, { status: 'PAID' })
  assert.deepEqual(plain.calls.find((c) => c[0] === 'read' && c[1] === 'eq'), ['read', 'eq', 'status', 'PAID'])
  assert.equal(plain.calls.filter((c) => c[1] === 'lt').length, 0)
})

test('listInvoices resolves registration numbers into the OR filter', async () => {
  const client = stubClient({
    tables: { invoices: [] },
    queue: [{ data: [{ id: REG_A }], error: null }],
  })
  await listInvoices(client, { search: 'REG-2026' })
  const orCall = client.calls.find((c) => c[1] === 'or')
  assert.ok(orCall, 'or filter applied')
  assert.match(orCall[2], /invoice_number\.ilike\.%REG-2026%/)
  assert.match(orCall[2], /title\.ilike\.%REG-2026%/)
  assert.match(orCall[2], new RegExp(`registration_id\\.in\\.\\(${REG_A}\\)`))
})

test('transitionInvoice refuses an illegal move before any PostgREST call', async () => {
  const client = stubClient()
  await assert.rejects(
    transitionInvoice(client, INV_ID, 'VOID', 'SENT', ADMIN_ID),
    /tidak diizinkan/
  )
  assert.equal(client.calls.length, 0)
})

test('transitionInvoice writes a conditional update on the expected status', async () => {
  const client = stubClient({ queue: [{ data: [{ id: INV_ID }], error: null }] })
  await transitionInvoice(client, INV_ID, 'DRAFT', 'SENT', ADMIN_ID)
  assert.deepEqual(client.calls.find((c) => c[1] === 'update'), ['read', 'update', { status: 'SENT', status_changed_by: ADMIN_ID }])
  assert.deepEqual(
    client.calls.filter((c) => c[1] === 'eq'),
    [
      ['read', 'eq', 'id', INV_ID],
      ['read', 'eq', 'status', 'DRAFT'],
    ]
  )
})

test('transitionInvoice surfaces a raced status change as a clean error', async () => {
  const client = stubClient({ queue: [{ data: [], error: null }] })
  await assert.rejects(
    transitionInvoice(client, INV_ID, 'DRAFT', 'SENT', ADMIN_ID),
    /sudah berubah/
  )
})

test('updateInvoiceDraft is conditioned on status DRAFT', async () => {
  const client = stubClient({ queue: [{ data: [{ id: INV_ID }], error: null }] })
  await updateInvoiceDraft(client, INV_ID, {
    title: 'SPP',
    description: null,
    amountIdr: 1_000_000,
    dueDate: '2027-01-31',
  })
  assert.deepEqual(
    client.calls.filter((c) => c[1] === 'eq'),
    [
      ['read', 'eq', 'id', INV_ID],
      ['read', 'eq', 'status', 'DRAFT'],
    ]
  )
})

test('updateInvoiceDraft errors when the invoice left DRAFT', async () => {
  const client = stubClient({ queue: [{ data: [], error: null }] })
  await assert.rejects(
    updateInvoiceDraft(client, INV_ID, {
      title: 'SPP', description: null, amountIdr: 1, dueDate: '2027-01-31',
    }),
    /bukan draf lagi/
  )
})

test('recordPayment refuses to touch a non-SENT invoice', async () => {
  const client = stubClient()
  await assert.rejects(
    recordPayment(client, { ...INVOICE, status: 'DRAFT' }, {
      amountIdr: 1, paidOn: '2026-12-14', method: 'CASH', note: null,
    }, ADMIN_ID),
    /Terkirim/
  )
  assert.equal(client.calls.length, 0)
})

test('recordPayment refuses an amount that overpays the invoice', async () => {
  const client = stubClient({
    queue: [{ data: [{ amount_idr: 1_200_000 }], error: null }],
  })
  await assert.rejects(
    recordPayment(client, INVOICE, {
      amountIdr: 400_000, paidOn: '2026-12-14', method: 'CASH', note: null,
    }, ADMIN_ID),
    /sisa tagihan/
  )
  // The overpayment is refused before any insert reaches PostgREST.
  assert.equal(client.calls.filter((c) => c[1] === 'insert').length, 0)
})

test('recordPayment accepts an amount that exactly covers the remainder', async () => {
  const client = stubClient({
    queue: [
      { data: [{ amount_idr: 1_200_000 }], error: null },
      { data: null, error: null },
      { data: [{ amount_idr: 1_200_000 }, { amount_idr: 300_000 }], error: null },
      { data: [{ id: INV_ID }], error: null },
    ],
  })
  const result = await recordPayment(client, INVOICE, {
    amountIdr: 300_000, paidOn: '2026-12-14', method: 'CASH', note: null,
  }, ADMIN_ID)
  assert.equal(result.becamePaid, true)
  assert.equal(result.paidIdr, 1_500_000)
})

test('deleteDraftInvoice only deletes rows still in DRAFT', async () => {
  const client = stubClient({ queue: [{ data: [{ id: INV_ID }], error: null }] })
  await deleteDraftInvoice(client, INV_ID)
  assert.equal(client.calls.find((c) => c[1] === 'delete') !== undefined, true)
  assert.deepEqual(
    client.calls.filter((c) => c[1] === 'eq'),
    [
      ['read', 'eq', 'id', INV_ID],
      ['read', 'eq', 'status', 'DRAFT'],
    ]
  )
})

test('createInvoice retries on unique invoice_number collisions', async () => {
  const client = stubClient({
    queue: [
      { data: null, error: { code: '23505', message: 'duplicate key' } },
      { data: { ...INVOICE, invoice_number: 'INV-2026-BBBBBB' }, error: null },
    ],
  })
  let n = 0
  const invoice = await createInvoice(
    client,
    {
      registrationId: REG_A,
      title: 'SPP',
      description: null,
      amountIdr: 1_500_000,
      dueDate: '2026-12-31',
      createdBy: ADMIN_ID,
    },
    () => (n++ === 0 ? 'INV-2026-AAAAAA' : 'INV-2026-BBBBBB')
  )
  assert.equal(invoice.invoice_number, 'INV-2026-BBBBBB')
  assert.equal(client.calls.filter((c) => c[1] === 'insert').length, 2)
})

test('createInvoice gives up after repeated collisions', async () => {
  const client = stubClient({
    queue: Array.from({ length: 6 }, () => ({
      data: null,
      error: { code: '23505', message: 'duplicate key' },
    })),
  })
  await assert.rejects(
    createInvoice(
      client,
      { registrationId: REG_A, title: 'SPP', description: null, amountIdr: 1, dueDate: '2027-01-31', createdBy: ADMIN_ID },
      () => 'INV-2026-AAAAAA'
    ),
    /nomor invoice unik/
  )
})

// --- real client over real HTTP (fake Supabase server, still no live DB) --------

function seedInvoiceRow(overrides = {}) {
  return { ...INVOICE, ...overrides }
}

test('integration: full invoice lifecycle against the emulated triggers', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push({
      id: REG_A,
      registration_number: 'REG-2026-AAAAAA',
      child_full_name: 'Ayu Satu',
      parent_name: 'Ibu Ayu',
      created_at: '2026-12-01T08:00:00.000Z',
    })
    const client = createClient(fake.url, 'test-anon-key')

    // Create → DRAFT
    const invoice = await createInvoice(client, {
      registrationId: REG_A,
      title: 'SPP Desember 2026',
      description: null,
      amountIdr: 1_500_000,
      dueDate: '2026-12-31',
      createdBy: ADMIN_ID,
    })
    assert.equal(invoice.created_by, ADMIN_ID)
    assert.equal(invoice.status, 'DRAFT')
    assert.match(invoice.invoice_number, /^INV-\d{4}-[A-Z0-9]{6}$/)

    // Payment on a DRAFT is refused by the app check.
    await assert.rejects(
      recordPayment(client, invoice, {
        amountIdr: 1, paidOn: '2026-12-14', method: 'CASH', note: null,
      }, ADMIN_ID)
    )

    // Draft edit works; a forbidden transition does not.
    await updateInvoiceDraft(client, invoice.id, {
      title: 'SPP Desember 2026 (revisi)',
      description: 'koreksi',
      amountIdr: 1_600_000,
      dueDate: '2027-01-05',
    })
    await assert.rejects(transitionInvoice(client, invoice.id, 'DRAFT', 'PAID', ADMIN_ID))
    assert.equal((await getInvoiceBundle(client, invoice.id)).invoice.amount_idr, 1_600_000)

    // Publish → payments allowed → auto-PAID when covered.
    await transitionInvoice(client, invoice.id, 'DRAFT', 'SENT', ADMIN_ID)
    const sent = await getInvoiceBundle(client, invoice.id)
    const first = await recordPayment(client, sent.invoice, {
      amountIdr: 1_000_000, paidOn: '2026-12-14', method: 'TRANSFER', note: 'ref-1',
    }, ADMIN_ID)
    assert.equal(first.becamePaid, false)
    const second = await recordPayment(client, { ...sent.invoice }, {
      amountIdr: 600_000, paidOn: '2026-12-14', method: 'CASH', note: null,
    }, ADMIN_ID)
    assert.equal(second.becamePaid, true)
    assert.equal((await getInvoiceBundle(client, invoice.id)).invoice.status, 'PAID')

    // Draft delete is refused on a published invoice (app filter + trigger).
    await assert.rejects(deleteDraftInvoice(client, invoice.id), /draf/)

    // Content freeze: a published invoice's amount cannot be edited — the
    // app-layer draft guard fails first, and the trigger would too.
    await assert.rejects(
      updateInvoiceDraft(client, invoice.id, {
        title: 'x', description: null, amountIdr: 1, dueDate: '2027-01-31',
      })
    )

    // Payment correction reopens PAID → SENT when the cover is removed.
    const payments = (await getInvoiceBundle(client, invoice.id)).payments
    const removal = await deletePayment(client, payments[0].id, ADMIN_ID)
    assert.equal(removal.reopened, true)
    assert.equal((await getInvoiceBundle(client, invoice.id)).invoice.status, 'SENT')

    // VOID is terminal.
    await transitionInvoice(client, invoice.id, 'SENT', 'VOID', ADMIN_ID)
    await assert.rejects(transitionInvoice(client, invoice.id, 'VOID', 'SENT', ADMIN_ID))
    // A VOID invoice's remaining payment cannot be removed either.
    await assert.rejects(deletePayment(client, payments[1].id, ADMIN_ID), /tidak dapat dihapus/)
  } finally {
    await fake.close()
  }
})

test('integration: createInvoice retry survives a real unique collision', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.invoices.push(seedInvoiceRow())
    const client = createClient(fake.url, 'test-anon-key')
    let n = 0
    const invoice = await createInvoice(
      client,
      {
        registrationId: REG_A,
        title: 'SPP',
        description: null,
        amountIdr: 1,
        dueDate: '2027-01-31',
        createdBy: ADMIN_ID,
      },
      () => (n++ === 0 ? 'INV-2026-AAAAAA' : 'INV-2026-ZZZZZZ')
    )
    assert.equal(invoice.invoice_number, 'INV-2026-ZZZZZZ')
  } finally {
    await fake.close()
  }
})

test('integration: the overpayment guard refuses a payment past the balance', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.invoices.push(seedInvoiceRow()) // SENT, amount 1_500_000
    fake.tables.invoice_payments.push({
      id: 'pay-1', invoice_id: INV_ID, amount_idr: 1_200_000,
      paid_on: '2026-12-10', method: 'CASH', note: null, recorded_by: ADMIN_ID,
    })
    const client = createClient(fake.url, 'test-anon-key')

    // A raw insert (bypassing the app check) hits the emulated trigger.
    const { error } = await client.from('invoice_payments').insert({
      invoice_id: INV_ID, amount_idr: 400_000,
      paid_on: '2026-12-14', method: 'CASH', note: null,
    })
    assert.equal(error.code, '23514')
    assert.match(error.message, /payment_exceeds_balance/)

    // Exact cover is still allowed.
    const { error: ok } = await client.from('invoice_payments').insert({
      invoice_id: INV_ID, amount_idr: 300_000,
      paid_on: '2026-12-14', method: 'CASH', note: null,
    })
    assert.equal(ok, null)
  } finally {
    await fake.close()
  }
})

test('integration: a raced payment maps to a friendly Indonesian error', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.invoices.push(seedInvoiceRow()) // SENT, amount 1_500_000
    const client = createClient(fake.url, 'test-anon-key')

    // Simulate the migration-11 race: a rival payment lands between
    // recordPayment's balance read and its insert. The fake's guard then
    // raises 23514/payment_exceeds_balance like the real FOR UPDATE path.
    fake.overrides.push(({ method, path }) => {
      if (method === 'POST' && path === '/rest/v1/invoice_payments') {
        fake.tables.invoice_payments.push({
          id: 'pay-rival', invoice_id: INV_ID, amount_idr: 1_200_000,
          paid_on: '2026-12-14', method: 'TRANSFER', note: 'rival', recorded_by: ADMIN_ID,
        })
      }
    })
    await assert.rejects(
      recordPayment(client, INVOICE, {
        amountIdr: 400_000, paidOn: '2026-12-14', method: 'CASH', note: null,
      }, ADMIN_ID),
      /Jumlah melebihi sisa tagihan.*Muat ulang halaman/
    )
    // The losing payment was never appended — only the rival row exists.
    assert.equal(fake.tables.invoice_payments.length, 1)
  } finally {
    await fake.close()
  }
})

test('integration: a payment UPDATE that would overpay is refused first', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.invoices.push(seedInvoiceRow()) // SENT, amount 1_500_000
    fake.tables.invoice_payments.push({
      id: 'pay-1', invoice_id: INV_ID, amount_idr: 300_000,
      paid_on: '2026-12-10', method: 'CASH', note: null, recorded_by: ADMIN_ID,
    })
    const client = createClient(fake.url, 'test-anon-key')

    const { error } = await client
      .from('invoice_payments')
      .update({ amount_idr: 2_000_000 })
      .eq('id', 'pay-1')
    assert.equal(error.code, '23514')
    assert.match(error.message, /payment_exceeds_balance/)

    // A within-balance money-field change is still refused — but as
    // payment_immutable, matching the trigger's order.
    const { error: immutable } = await client
      .from('invoice_payments')
      .update({ amount_idr: 400_000 })
      .eq('id', 'pay-1')
    assert.equal(immutable.code, '23514')
    assert.match(immutable.message, /payment_immutable/)
  } finally {
    await fake.close()
  }
})

test('integration: listBillableRegistrations returns picker rows', async () => {
  const fake = await startFakeSupabase()
  try {
    fake.tables.registrations.push({
      id: REG_A,
      registration_number: 'REG-2026-AAAAAA',
      child_full_name: 'Ayu Satu',
      parent_name: 'Ibu Ayu',
      created_at: '2026-12-01T08:00:00.000Z',
    })
    const client = createClient(fake.url, 'test-anon-key')
    const rows = await listBillableRegistrations(client)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].registration_number, 'REG-2026-AAAAAA')
  } finally {
    await fake.close()
  }
})
