// Unit tests for src/lib/public-api/index.ts — run with: npm test
// The handler layer is web-standard Request/Response on purpose, so the
// full pipeline (rate limit → ETag → CORS → envelope) is exercisable here
// without next/server or a running app.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createPublicGetHandler,
  errorBody,
  methodNotAllowedResponse,
  optionsResponse,
  publicApiMethods,
} from './index.ts'

const allow = () => Promise.resolve({ allowed: true, retryAfterSeconds: 0, backend: 'memory', degraded: false })
const deny = (retry = 30) => async () =>
  ({ allowed: false, retryAfterSeconds: retry, backend: 'memory', degraded: false })

const req = (path = '/api/public/v1/site', headers = {}, method = 'GET') =>
  new Request(`https://example.test${path}`, { method, headers })

const get = (data = { hello: 'world' }, check = allow) =>
  createPublicGetHandler('test', async () => data, { checkRateLimit: check })

test('GET returns the { data } envelope with CORS, cache and ETag headers', async () => {
  const res = await get() (req())
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { data: { hello: 'world' } })
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
  assert.match(res.headers.get('cache-control'), /^public, max-age=60/)
  assert.match(res.headers.get('etag'), /^"[0-9a-f]{64}"$/)
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8')
})

test('If-None-Match with the issued ETag returns 304 with no body', async () => {
  const handler = get()
  const first = await handler(req())
  const etag = first.headers.get('etag')
  const res = await handler(req('/api/public/v1/site', { 'if-none-match': etag }))
  assert.equal(res.status, 304)
  assert.equal(await res.text(), '')
  assert.equal(res.headers.get('etag'), etag)
  // A different tag must not match.
  const miss = await handler(req('/api/public/v1/site', { 'if-none-match': '"deadbeef"' }))
  assert.equal(miss.status, 200)
})

test('rate-limited requests get the consistent error envelope + Retry-After', async () => {
  const res = await get({}, deny(42))(req())
  assert.equal(res.status, 429)
  assert.equal(res.headers.get('retry-after'), '42')
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(await res.json(), {
    error: { code: 'rate_limited', message: 'Too many requests. Retry after the Retry-After interval.' },
  })
})

test('the rate-limit key scopes per client IP', async () => {
  const keys = []
  const check = async (key) => {
    keys.push(key)
    return allow()
  }
  const handler = get({}, check)
  await handler(req('/x', { 'x-real-ip': '203.0.113.8' }))
  assert.equal(keys[0], 'public-api:203.0.113.8')
})

test('a throwing producer becomes a 500 error envelope, no internals leaked', async () => {
  const handler = createPublicGetHandler('test', async () => {
    throw new Error('secret-db-url leak risk')
  }, { checkRateLimit: allow })
  const res = await handler(req())
  assert.equal(res.status, 500)
  const body = await res.json()
  assert.equal(body.error.code, 'internal_error')
  assert.ok(!JSON.stringify(body).includes('secret-db-url'))
})

test('OPTIONS preflight allows read-only methods from any origin', async () => {
  const res = optionsResponse()
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
  assert.equal(res.headers.get('access-control-allow-methods'), 'GET, HEAD, OPTIONS')
})

test('write methods get a JSON 405 with Allow, not a framework default', async () => {
  const res = methodNotAllowedResponse()
  assert.equal(res.status, 405)
  assert.equal(res.headers.get('allow'), 'GET, HEAD, OPTIONS')
  assert.deepEqual((await res.json()).error.code, 'method_not_allowed')
})

test('publicApiMethods exports consistent handlers for every verb', async () => {
  const m = publicApiMethods('test', async () => ({ ok: true }), { checkRateLimit: allow })
  assert.equal((await m.GET(req())).status, 200)
  assert.equal((await m.HEAD(req(undefined, {}, 'HEAD'))).status, 200)
  assert.equal(await (await m.HEAD(req(undefined, {}, 'HEAD'))).text(), '')
  assert.equal(m.OPTIONS().status, 204)
  for (const verb of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal(m[verb]().status, 405)
  }
})

test('errorBody builds the stable error shape', () => {
  assert.deepEqual(errorBody('internal_error', 'boom'), {
    error: { code: 'internal_error', message: 'boom' },
  })
})
