// Unit tests for src/lib/notify/send.ts — run with: node --test src/lib/notify/send.test.mjs
// The limiter and the Resend call are injected so the dedupe → budget → send
// ordering is observable without Postgres or the Resend API.
import test from 'node:test'
import assert from 'node:assert/strict'

import { sendOperationalEmail } from './send.ts'

const ENV = { RESEND_API_KEY: 're_test', RESEND_FROM_EMAIL: 'noreply@x.id' }

const REQ = {
  to: 'parent@x.id',
  subject: 'Kehadiran Ani: Sakit',
  html: '<p>html</p>',
  dedupeKey: 'ops:test:1',
  dedupeWindowMs: 60_000,
}

function fakeLimit(allowedByKey = {}) {
  const calls = []
  const limit = async (key, n, windowMs) => {
    calls.push({ key, n, windowMs })
    const allowed = allowedByKey[key] ?? true
    return { allowed, retryAfterSeconds: allowed ? 0 : 60, backend: 'memory', degraded: false }
  }
  return { calls, limit }
}

test('missing Resend env or recipient short-circuits to skipped without touching the limiter', async () => {
  const { calls, limit } = fakeLimit()
  const send = async () => ({ error: null })
  assert.equal(
    await sendOperationalEmail(REQ, { env: {}, limit, send }),
    'skipped'
  )
  assert.equal(
    await sendOperationalEmail({ ...REQ, to: null }, { env: ENV, limit, send }),
    'skipped'
  )
  assert.equal(calls.length, 0)
})

test('first event sends; the identical event is a duplicate', async () => {
  const { calls, limit } = fakeLimit({ 'ops:test:dup': false })
  let sent = 0
  const send = async () => { sent += 1; return { error: null } }
  const outcome = await sendOperationalEmail(
    { ...REQ, dedupeKey: 'ops:test:dup' },
    { env: ENV, limit, send }
  )
  assert.equal(outcome, 'duplicate')
  assert.equal(sent, 0)
  // Dedupe fires limit=1 and the budget check is never reached.
  assert.deepEqual(calls, [{ key: 'ops:test:dup', n: 1, windowMs: 60_000 }])
})

test('exhausted daily budget yields rate-limited after the dedupe check', async () => {
  const { calls, limit } = fakeLimit({ 'ops-email-budget': false })
  let sent = 0
  const send = async () => { sent += 1; return { error: null } }
  const outcome = await sendOperationalEmail(REQ, { env: ENV, limit, send })
  assert.equal(outcome, 'rate-limited')
  assert.equal(sent, 0)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].key, 'ops:test:1')
  assert.equal(calls[1].key, 'ops-email-budget')
})

test('successful send passes from/to/subject/html through and reports sent', async () => {
  const { limit } = fakeLimit()
  const seen = []
  const send = async (msg) => { seen.push(msg); return { error: null } }
  const outcome = await sendOperationalEmail(
    { ...REQ, to: [' a@x.id ', 'a@x.id', 'b@x.id'] },
    { env: ENV, limit, send }
  )
  assert.equal(outcome, 'sent')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].from, 'noreply@x.id')
  assert.deepEqual(seen[0].to, ['a@x.id', 'b@x.id'])
  assert.equal(seen[0].subject, REQ.subject)
})

test('a Resend API error reports failed, never throws', async () => {
  const { limit } = fakeLimit()
  const outcome = await sendOperationalEmail(REQ, {
    env: ENV,
    limit,
    send: async () => ({ error: { message: 'invalid key' } }),
  })
  assert.equal(outcome, 'failed')
})

test('a throwing send reports failed, never throws', async () => {
  const { limit } = fakeLimit()
  const outcome = await sendOperationalEmail(REQ, {
    env: ENV,
    limit,
    send: async () => { throw new Error('network down') },
  })
  assert.equal(outcome, 'failed')
})
