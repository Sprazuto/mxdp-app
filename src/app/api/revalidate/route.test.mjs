// Tests for POST /api/revalidate — run with:
//   node --test src/app/api/revalidate/route.test.mjs
// Real code paths: the route, next-sanity's parseBody and @sanity/webhook's
// HMAC check. Only next/cache is stubbed (test-resolve-hooks.mjs →
// next-cache.stub.mjs) because the real revalidate* functions require a Next
// work store.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { register } from 'node:module'

import '../../../testing/register-hooks.mjs'
register('./test-resolve-hooks.mjs', import.meta.url)

const { NextRequest } = await import('next/server.js')
const { POST } = await import('./route.ts')
const { SANITY_TAGS, tagsForType } = await import('../../../lib/sanity/tags.ts')
const cache = await import('./next-cache.stub.mjs')

const SECRET = 'test-webhook-secret-not-real'

function webhookRequest(payload, { secret = SECRET, signature = true } = {}) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload)
  const headers = { 'content-type': 'application/json' }
  if (signature) {
    const t = Date.now()
    const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('base64url')
    headers['sanity-webhook-signature'] = `t=${t},v1=${v1}`
  }
  return new NextRequest('http://localhost/api/revalidate', { method: 'POST', body, headers })
}

test.beforeEach(() => {
  cache.calls.length = 0
  process.env.SANITY_REVALIDATE_SECRET = SECRET
})

test('tagsForType maps every Sanity type the site fetches to its cache tag', () => {
  assert.deepEqual(Object.keys(SANITY_TAGS).sort(), [
    'facility',
    'homePage',
    'legalDocument',
    'program',
    'siteSettings',
    'teacher',
  ])
  for (const [type, tag] of Object.entries(SANITY_TAGS)) {
    assert.deepEqual(tagsForType(type), [tag])
  }
  assert.deepEqual(tagsForType('author'), [])
  assert.deepEqual(tagsForType(undefined), [])
  assert.deepEqual(tagsForType(null), [])
})

test('missing SANITY_REVALIDATE_SECRET returns 500 without revalidating', async () => {
  delete process.env.SANITY_REVALIDATE_SECRET
  const res = await POST(webhookRequest({ _type: 'homePage' }))
  assert.equal(res.status, 500)
  assert.equal(cache.calls.length, 0)
})

test('missing signature header is rejected with 401', async () => {
  const res = await POST(webhookRequest({ _type: 'homePage' }, { signature: false }))
  assert.equal(res.status, 401)
  assert.equal(cache.calls.length, 0)
})

test('signature computed with the wrong secret is rejected with 401', async () => {
  const res = await POST(webhookRequest({ _type: 'homePage' }, { secret: 'attacker-secret' }))
  assert.equal(res.status, 401)
  assert.equal(cache.calls.length, 0)
})

test('signature over a tampered body is rejected with 401', async () => {
  const body = JSON.stringify({ _type: 'homePage' })
  const t = Date.now()
  const v1 = createHmac('sha256', SECRET).update(`${t}.${body}`).digest('base64url')
  const tampered = new NextRequest('http://localhost/api/revalidate', {
    method: 'POST',
    body: JSON.stringify({ _type: 'siteSettings' }),
    headers: { 'content-type': 'application/json', 'sanity-webhook-signature': `t=${t},v1=${v1}` },
  })
  const res = await POST(tampered)
  assert.equal(res.status, 401)
  assert.equal(cache.calls.length, 0)
})

test('valid homePage payload revalidates the sanity:homePage tag with expire:0', async () => {
  const res = await POST(webhookRequest({ _id: 'homePage', _type: 'homePage' }))
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.revalidated, true)
  assert.deepEqual(json.tags, ['sanity:homePage'])
  assert.deepEqual(cache.calls, [{ fn: 'revalidateTag', tag: 'sanity:homePage', profile: { expire: 0 } }])
})

test('content notification is reported on the response and skipped without Resend env', async () => {
  delete process.env.RESEND_API_KEY
  delete process.env.RESEND_FROM_EMAIL
  delete process.env.ADMIN_EMAIL
  const res = await POST(webhookRequest({ _id: 't1', _type: 'teacher' }))
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.revalidated, true)
  assert.equal(json.notify, 'skipped')
})

test('a notification outcome never turns a successful revalidation into an error', async () => {
  delete process.env.ADMIN_EMAIL
  const res = await POST(webhookRequest({ _id: 'f1', _type: 'facility' }))
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.revalidated, true)
  assert.ok(typeof json.notify === 'string')
  assert.deepEqual(cache.calls, [{ fn: 'revalidateTag', tag: 'sanity:facility', profile: { expire: 0 } }])
})

test('valid program payload revalidates only the sanity:program tag', async () => {
  const res = await POST(webhookRequest({ _id: 'prog-1', _type: 'program' }))
  assert.equal(res.status, 200)
  assert.deepEqual(cache.calls, [{ fn: 'revalidateTag', tag: 'sanity:program', profile: { expire: 0 } }])
})

test('valid payload with an unmapped _type is a 200 no-op', async () => {
  const res = await POST(webhookRequest({ _id: 'a1', _type: 'author' }))
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.revalidated, false)
  assert.equal(cache.calls.length, 0)
})
