// Unit tests for src/lib/rate-limit.ts — run with: node --test src/lib/rate-limit.test.mjs
// .mjs on purpose: Node strips types from the imported .ts module, and the
// file stays out of tsconfig's src/**/*.ts project typecheck.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  checkRateLimit,
  checkRateLimitDistributed,
  getClientIp,
  resetRateLimitState,
} from './rate-limit.ts'

const fakeClient = (rpc) => ({ rpc })

const ok = (overrides = {}) => ({
  data: { allowed: true, retry_after_seconds: 0, remaining: 4, request_count: 1, ...overrides },
  error: null,
})

const fakeRequest = (headers) => ({ headers: new Headers(headers) })

test.beforeEach(() => resetRateLimitState())

test('local limiter allows up to the limit then denies', () => {
  for (let i = 0; i < 5; i++) {
    assert.equal(checkRateLimit('local:1', 5, 60_000).allowed, true)
  }
  const denied = checkRateLimit('local:1', 5, 60_000)
  assert.equal(denied.allowed, false)
  assert.ok(denied.retryAfterSeconds >= 1 && denied.retryAfterSeconds <= 60)
})

test('local limiter resets after the window', async () => {
  assert.equal(checkRateLimit('local:2', 1, 40).allowed, true)
  assert.equal(checkRateLimit('local:2', 1, 40).allowed, false)
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.equal(checkRateLimit('local:2', 1, 40).allowed, true)
})

test('local limiter fails closed for new keys when bucket map is full', () => {
  for (let i = 0; i < 5000; i++) {
    checkRateLimit(`flood:${i}`, 5, 60_000)
  }
  const result = checkRateLimit('flood:new', 5, 60_000)
  assert.equal(result.allowed, false)
  assert.equal(result.retryAfterSeconds, 60)
  // Existing keys still work.
  assert.equal(checkRateLimit('flood:0', 5, 60_000).allowed, true)
})

test('getClientIp prefers platform-set headers and the last XFF hop', () => {
  assert.equal(
    getClientIp(fakeRequest({ 'x-real-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' })),
    '203.0.113.9'
  )
  assert.equal(
    getClientIp(fakeRequest({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 198.51.100.7' })),
    '198.51.100.7'
  )
  assert.equal(getClientIp(fakeRequest({})), 'unknown')
})

test('distributed: allowed response maps through and hashes the key', async () => {
  /** @type {{ name: string, args: Record<string, unknown> }[]} */
  const calls = []
  const client = fakeClient(async (name, args) => {
    calls.push({ name, args })
    return ok()
  })

  const result = await checkRateLimitDistributed('contact:203.0.113.9', 5, 60_000, { client })
  assert.equal(result.allowed, true)
  assert.equal(result.backend, 'supabase')
  assert.equal(result.degraded, false)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'check_rate_limit')
  assert.equal(calls[0].args.p_limit, 5)
  assert.equal(calls[0].args.p_window_seconds, 60)
  assert.match(calls[0].args.p_key, /^contact:[0-9a-f]{64}$/)
  assert.ok(!String(calls[0].args.p_key).includes('203.0.113.9'))
})

test('distributed: denied response returns retryAfterSeconds', async () => {
  const client = fakeClient(async () => ok({ allowed: false, retry_after_seconds: 42, remaining: 0 }))
  const result = await checkRateLimitDistributed('ppdb:192.0.2.1', 5, 60_000, { client })
  assert.equal(result.allowed, false)
  assert.equal(result.backend, 'supabase')
  assert.equal(result.degraded, false)
  assert.equal(result.retryAfterSeconds, 42)
})

test('degraded: no client available falls back to local allow', async () => {
  const result = await checkRateLimitDistributed('contact:10.0.0.1', 5, 60_000, { client: null })
  assert.equal(result.allowed, true)
  assert.equal(result.backend, 'memory')
  assert.equal(result.degraded, true)
})

test('degraded: RPC error falls back to local decision, never unlimited', async () => {
  const client = fakeClient(async () => ({ data: null, error: { code: 'PGRST999', message: 'boom' } }))
  const results = []
  for (let i = 0; i < 6; i++) {
    results.push(await checkRateLimitDistributed('contact:10.0.0.2', 5, 60_000, { client }))
  }
  // First 5 allowed (degraded local), 6th denied by the local brake.
  assert.equal(results.slice(0, 5).every((r) => r.allowed && r.degraded), true)
  assert.equal(results[5].allowed, false)
  assert.equal(results[5].backend, 'memory')
  // A local deny never consults the distributed layer, so it is not
  // flagged degraded — the RPC failure state is simply unknown to it.
  assert.equal(results[5].degraded, false)
})

test('degraded: thrown RPC error also falls back to local', async () => {
  const client = fakeClient(async () => {
    throw new Error('network down')
  })
  const result = await checkRateLimitDistributed('contact:10.0.0.3', 5, 60_000, { client })
  assert.equal(result.allowed, true)
  assert.equal(result.backend, 'memory')
  assert.equal(result.degraded, true)
})

test('malformed RPC payload falls back to local instead of trusting it', async () => {
  const client = fakeClient(async () => ({ data: { unexpected: true }, error: null }))
  const result = await checkRateLimitDistributed('contact:10.0.0.4', 5, 60_000, { client })
  assert.equal(result.allowed, true)
  assert.equal(result.backend, 'memory')
  assert.equal(result.degraded, true)
})

test('deterministic failure (function missing) is cached and stops retrying', async () => {
  let rpcCalls = 0
  const missing = fakeClient(async () => {
    rpcCalls++
    return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
  })

  const first = await checkRateLimitDistributed('contact:10.0.0.5', 5, 60_000, { client: missing })
  assert.equal(first.degraded, true)
  assert.equal(rpcCalls, 1)

  // While backed off, no further RPC calls are made even for other keys.
  const second = await checkRateLimitDistributed('ppdb:10.0.0.6', 5, 60_000, { client: missing })
  assert.equal(second.degraded, true)
  assert.equal(rpcCalls, 1)
})
