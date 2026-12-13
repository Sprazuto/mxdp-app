// Unit tests for src/lib/admin/data.ts — run with: node --test src/lib/admin/data.test.mjs
// The Supabase client is injected, so a chainable stub records the exact
// PostgREST calls each list/update function makes.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  AdminDataError,
  countByStatus,
  getInquiry,
  listInquiries,
  listRegistrations,
  updateInquiryStatus,
  updateRegistrationStatus,
} from './data.ts'

function fakeClient({ data = [], error = null, count = null } = {}) {
  const calls = { table: null, filters: [], ors: [], range: null, update: null, order: null }
  const builder = {
    select(cols, opts) {
      calls.select = { cols, opts }
      return builder
    },
    eq(col, val) {
      calls.filters.push([col, val])
      return builder
    },
    or(expr) {
      calls.ors.push(expr)
      return builder
    },
    order(col, opts) {
      calls.order = { col, opts }
      return builder
    },
    range(from, to) {
      calls.range = [from, to]
      return Promise.resolve({ data, error, count })
    },
    maybeSingle() {
      return Promise.resolve({ data: data[0] ?? null, error })
    },
    update(values) {
      calls.update = values
      return builder
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve({ data, error, count }).then(onFulfilled, onRejected)
    },
  }
  return {
    calls,
    from(table) {
      calls.table = table
      return builder
    },
  }
}

test('listInquiries applies status filter, ilike search and pagination', async () => {
  const client = fakeClient({ data: [{ id: '1' }], count: 42 })
  const result = await listInquiries(client, { status: 'NEW', search: 'budi', page: 2 })
  assert.equal(client.calls.table, 'inquiries')
  assert.deepEqual(client.calls.filters, [['status', 'NEW']])
  assert.match(client.calls.ors[0], /parent_name\.ilike\.%budi%/)
  assert.deepEqual(client.calls.range, [20, 39])
  assert.equal(result.total, 42)
  assert.equal(result.pageCount, 3)
  assert.equal(result.page, 2)
})

test('listInquiries sanitizes commas out of the .or() expression', async () => {
  const client = fakeClient({ data: [], count: 0 })
  await listInquiries(client, { search: 'a,b()' })
  const or = client.calls.ors[0]
  assert.ok(or)
  assert.doesNotMatch(or, /a,b|a b\)/)
  assert.match(or, /ilike\.%a b%/)
})

test('listInquiries clamps the page to the last page with rows', async () => {
  const client = fakeClient({ data: [], count: 10 })
  const result = await listInquiries(client, { page: 5 })
  assert.equal(result.page, 1)
  assert.equal(result.pageCount, 1)
})

test('listRegistrations searches registration_number and names', async () => {
  const client = fakeClient({ data: [], count: 0 })
  await listRegistrations(client, { status: 'PENDING', search: 'REG-2026' })
  assert.equal(client.calls.table, 'registrations')
  assert.match(client.calls.ors[0], /registration_number\.ilike\./)
  assert.match(client.calls.ors[0], /child_full_name\.ilike\./)
})

test('getInquiry returns null when the row is missing', async () => {
  const client = fakeClient({ data: [] })
  assert.equal(await getInquiry(client, 'missing-id'), null)
})

test('updateInquiryStatus rejects statuses outside the migration set', async () => {
  const client = fakeClient()
  await assert.rejects(() => updateInquiryStatus(client, 'x', 'BOGUS'), AdminDataError)
  assert.equal(client.calls.update, null)
})

test('updateInquiryStatus writes only the status column', async () => {
  const client = fakeClient()
  await updateInquiryStatus(client, 'id-1', 'CONTACTED')
  assert.deepEqual(client.calls.update, { status: 'CONTACTED' })
  assert.deepEqual(client.calls.filters, [['id', 'id-1']])
})

test('updateRegistrationStatus rejects statuses outside the CHECK constraint', async () => {
  const client = fakeClient()
  await assert.rejects(() => updateRegistrationStatus(client, 'x', 'CLOSED'), AdminDataError)
  await updateRegistrationStatus(client, 'x', 'ACCEPTED')
  assert.deepEqual(client.calls.update, { status: 'ACCEPTED' })
})

test('countByStatus tallies rows per status', async () => {
  const client = fakeClient({
    data: [{ status: 'NEW' }, { status: 'NEW' }, { status: 'CLOSED' }],
    count: 3,
  })
  const { total, byStatus } = await countByStatus(client, 'inquiries')
  assert.equal(total, 3)
  assert.deepEqual(byStatus, [
    { status: 'NEW', count: 2 },
    { status: 'CLOSED', count: 1 },
  ])
})

test('data layer surfaces Supabase errors as AdminDataError', async () => {
  const client = fakeClient({ error: { message: 'permission denied' } })
  await assert.rejects(() => listInquiries(client, {}), /permission denied/)
})
