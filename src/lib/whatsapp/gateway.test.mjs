// Unit tests for src/lib/whatsapp/gateway.ts — run with: node --test src/lib/whatsapp/gateway.test.mjs
// The limiter and the fetch call are injected so the dedupe → budget → send
// ordering and the provider wire formats are observable without Postgres or
// a live gateway.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  canSendWhatsapp,
  OPS_WA_BUDGET_KEY,
  OPS_WA_DAILY_BUDGET,
  resolveWaGateway,
  sendOperationalWhatsapp,
} from './gateway.ts'

const FONNTE_ENV = { WA_GATEWAY_PROVIDER: 'fonnte', WA_GATEWAY_TOKEN: 'tok' }
const WAHA_ENV = {
  WA_GATEWAY_PROVIDER: 'waha',
  WA_GATEWAY_URL: 'https://waha.example.com/',
  WA_GATEWAY_TOKEN: 'apikey',
}

const REQ = {
  to: '0812-3456-789',
  message: 'Halo Budi, tagihan INV-1 lunas.',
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

const okFetch = () => async () => ({ ok: true, status: 200 })

test('resolveWaGateway is OFF unless the provider env is set', () => {
  assert.equal(resolveWaGateway({}), null)
  assert.equal(resolveWaGateway({ WA_GATEWAY_PROVIDER: 'fonnte' }), null)
  assert.equal(resolveWaGateway({ WA_GATEWAY_PROVIDER: 'waha' }), null)
  assert.equal(resolveWaGateway({ WA_GATEWAY_PROVIDER: 'nonsense' }), null)
})

test('resolveWaGateway normalizes provider settings', () => {
  const fonnte = resolveWaGateway(FONNTE_ENV)
  assert.equal(fonnte.provider, 'fonnte')
  assert.equal(fonnte.url, 'https://api.fonnte.com/send')
  assert.equal(fonnte.token, 'tok')

  const waha = resolveWaGateway(WAHA_ENV)
  assert.equal(waha.provider, 'waha')
  assert.equal(waha.url, 'https://waha.example.com')
  assert.equal(waha.session, 'default')

  const session = resolveWaGateway({ ...WAHA_ENV, WA_GATEWAY_SESSION: 'prod' })
  assert.equal(session.session, 'prod')

  const hook = resolveWaGateway({
    WA_GATEWAY_PROVIDER: 'webhook',
    WA_GATEWAY_URL: 'https://hook.example.com/wa',
  })
  assert.equal(hook.provider, 'webhook')
  assert.equal(hook.token, null)
})

test('canSendWhatsapp needs a configured gateway and a dialable number', () => {
  assert.equal(canSendWhatsapp({}, '08123456'), false)
  assert.equal(canSendWhatsapp(FONNTE_ENV, ''), false)
  assert.equal(canSendWhatsapp(FONNTE_ENV, '0812 3456'), true)
})

test('unconfigured gateway or empty number skips without touching the limiter', async () => {
  const { calls, limit } = fakeLimit()
  const fetcher = okFetch()
  assert.equal(
    await sendOperationalWhatsapp(REQ, { env: {}, limit, fetch: fetcher }),
    'skipped'
  )
  assert.equal(
    await sendOperationalWhatsapp(
      { ...REQ, to: '  - ' },
      { env: FONNTE_ENV, limit, fetch: fetcher }
    ),
    'skipped'
  )
  assert.equal(calls.length, 0)
})

test('dedupe uses a namespaced wa: key so the email channel never collides', async () => {
  const { calls, limit } = fakeLimit({ 'wa:ops:test:dup': false })
  let sent = 0
  const fetcher = async () => { sent += 1; return { ok: true, status: 200 } }
  const outcome = await sendOperationalWhatsapp(
    { ...REQ, dedupeKey: 'ops:test:dup' },
    { env: FONNTE_ENV, limit, fetch: fetcher }
  )
  assert.equal(outcome, 'duplicate')
  assert.equal(sent, 0)
  // The raw email-channel key is untouched, the budget check never runs.
  assert.deepEqual(calls, [{ key: 'wa:ops:test:dup', n: 1, windowMs: 60_000 }])
})

test('exhausted daily budget yields rate-limited after the dedupe check', async () => {
  const { calls, limit } = fakeLimit({ [OPS_WA_BUDGET_KEY]: false })
  let sent = 0
  const fetcher = async () => { sent += 1; return { ok: true, status: 200 } }
  const outcome = await sendOperationalWhatsapp(REQ, {
    env: FONNTE_ENV,
    limit,
    fetch: fetcher,
  })
  assert.equal(outcome, 'rate-limited')
  assert.equal(sent, 0)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].key, 'wa:ops:test:1')
  assert.deepEqual(calls[1], {
    key: OPS_WA_BUDGET_KEY,
    n: OPS_WA_DAILY_BUDGET,
    windowMs: 24 * 60 * 60 * 1000,
  })
})

test('fonnte sends form-encoded target+message with the token header', async () => {
  const { limit } = fakeLimit()
  const seen = []
  const fetcher = async (url, init) => {
    seen.push({ url, init })
    return { ok: true, status: 200 }
  }
  const outcome = await sendOperationalWhatsapp(REQ, {
    env: FONNTE_ENV,
    limit,
    fetch: fetcher,
  })
  assert.equal(outcome, 'sent')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, 'https://api.fonnte.com/send')
  assert.equal(seen[0].init.method, 'POST')
  assert.equal(seen[0].init.headers.Authorization, 'tok')
  const body = new URLSearchParams(seen[0].init.body)
  assert.equal(body.get('target'), '628123456789')
  assert.equal(body.get('message'), REQ.message)
})

test('waha posts chatId/session/text as JSON to /api/sendText', async () => {
  const { limit } = fakeLimit()
  const seen = []
  const fetcher = async (url, init) => {
    seen.push({ url, init })
    return { ok: true, status: 200 }
  }
  const outcome = await sendOperationalWhatsapp(REQ, {
    env: { ...WAHA_ENV, WA_GATEWAY_SESSION: 'prod' },
    limit,
    fetch: fetcher,
  })
  assert.equal(outcome, 'sent')
  assert.equal(seen[0].url, 'https://waha.example.com/api/sendText')
  assert.equal(seen[0].init.headers['X-Api-Key'], 'apikey')
  const body = JSON.parse(seen[0].init.body)
  assert.equal(body.session, 'prod')
  assert.equal(body.chatId, '628123456789@c.us')
  assert.equal(body.text, REQ.message)
})

test('webhook posts {to,message} JSON with optional bearer token', async () => {
  const { limit } = fakeLimit()
  const seen = []
  const fetcher = async (url, init) => {
    seen.push({ url, init })
    return { ok: true, status: 200 }
  }
  const outcome = await sendOperationalWhatsapp(REQ, {
    env: {
      WA_GATEWAY_PROVIDER: 'webhook',
      WA_GATEWAY_URL: 'https://hook.example.com/wa',
      WA_GATEWAY_TOKEN: 'secret',
    },
    limit,
    fetch: fetcher,
  })
  assert.equal(outcome, 'sent')
  assert.equal(seen[0].url, 'https://hook.example.com/wa')
  assert.equal(seen[0].init.headers.Authorization, 'Bearer secret')
  const body = JSON.parse(seen[0].init.body)
  assert.equal(body.to, '628123456789')
  assert.equal(body.message, REQ.message)
})

test('a non-2xx gateway response reports failed, never throws', async () => {
  const { limit } = fakeLimit()
  const outcome = await sendOperationalWhatsapp(REQ, {
    env: FONNTE_ENV,
    limit,
    fetch: async () => ({ ok: false, status: 401 }),
  })
  assert.equal(outcome, 'failed')
})

test('a throwing fetch reports failed, never throws', async () => {
  const { limit } = fakeLimit()
  const outcome = await sendOperationalWhatsapp(REQ, {
    env: FONNTE_ENV,
    limit,
    fetch: async () => { throw new Error('network down') },
  })
  assert.equal(outcome, 'failed')
})
