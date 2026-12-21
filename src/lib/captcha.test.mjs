// Unit tests for src/lib/captcha.ts — run with: node --test src/lib/captcha.test.mjs
// .mjs on purpose: Node strips types from the imported .ts module, and the
// file stays out of tsconfig's src/**/*.ts project typecheck.
import test from 'node:test'
import assert from 'node:assert/strict'

import { expectedTurnstileHostnames, verifyTurnstileToken } from './captcha.ts'

const SECRET = 'test-secret'
const HOSTNAMES = new Set(['mxdp.vercel.app'])

const siteverify = (payload) => async () => ({
  ok: true,
  json: async () => payload,
})

const okPayload = {
  success: true,
  action: 'contact',
  hostname: 'mxdp.vercel.app',
}

test('unconfigured: missing secret fails closed', async () => {
  const res = await verifyTurnstileToken('tok', {
    action: 'contact',
    secret: '',
    hostnames: HOSTNAMES,
    fetchImpl: siteverify(okPayload),
  })
  assert.deepEqual(res, { ok: false, reason: 'unconfigured' })
})

test('unconfigured: empty hostname allowlist fails closed', async () => {
  const res = await verifyTurnstileToken('tok', {
    action: 'contact',
    secret: SECRET,
    hostnames: new Set(),
    fetchImpl: siteverify(okPayload),
  })
  assert.deepEqual(res, { ok: false, reason: 'unconfigured' })
})

test('missing_token: absent, empty, and oversized tokens rejected without a network call', async () => {
  let called = 0
  const fetchImpl = async () => {
    called += 1
    return { ok: true, json: async () => okPayload }
  }
  for (const token of [undefined, null, '', 42, 'x'.repeat(2049)]) {
    const res = await verifyTurnstileToken(token, {
      action: 'contact',
      secret: SECRET,
      hostnames: HOSTNAMES,
      fetchImpl,
    })
    assert.deepEqual(res, { ok: false, reason: 'missing_token' })
  }
  assert.equal(called, 0)
})

test('ok: siteverify success with matching action and hostname passes', async () => {
  const res = await verifyTurnstileToken('tok', {
    action: 'contact',
    remoteip: '1.2.3.4',
    secret: SECRET,
    hostnames: HOSTNAMES,
    fetchImpl: siteverify(okPayload),
  })
  assert.deepEqual(res, { ok: true })
})

test('rejected: success=false', async () => {
  const res = await verifyTurnstileToken('tok', {
    action: 'contact',
    secret: SECRET,
    hostnames: HOSTNAMES,
    fetchImpl: siteverify({ ...okPayload, success: false }),
  })
  assert.deepEqual(res, { ok: false, reason: 'rejected' })
})

test('rejected: wrong action (contact token replayed on ppdb)', async () => {
  const res = await verifyTurnstileToken('tok', {
    action: 'ppdb',
    secret: SECRET,
    hostnames: HOSTNAMES,
    fetchImpl: siteverify(okPayload),
  })
  assert.deepEqual(res, { ok: false, reason: 'rejected' })
})

test('rejected: hostname outside the allowlist (localhost-solved token on prod)', async () => {
  const res = await verifyTurnstileToken('tok', {
    action: 'contact',
    secret: SECRET,
    hostnames: HOSTNAMES,
    fetchImpl: siteverify({ ...okPayload, hostname: 'localhost' }),
  })
  assert.deepEqual(res, { ok: false, reason: 'rejected' })
})

test('upstream: non-2xx and thrown fetch both fail closed', async () => {
  const badStatus = await verifyTurnstileToken('tok', {
    action: 'contact',
    secret: SECRET,
    hostnames: HOSTNAMES,
    fetchImpl: async () => ({ ok: false, status: 500 }),
  })
  assert.deepEqual(badStatus, { ok: false, reason: 'upstream' })

  const threw = await verifyTurnstileToken('tok', {
    action: 'contact',
    secret: SECRET,
    hostnames: HOSTNAMES,
    fetchImpl: async () => {
      throw new Error('network down')
    },
  })
  assert.deepEqual(threw, { ok: false, reason: 'upstream' })
})

test('siteverify request shape: form-encoded secret+response+remoteip', async () => {
  let captured
  const impl = async (url, req) => {
    captured = { url, body: req.body.toString() }
    return { ok: true, json: async () => okPayload }
  }
  await verifyTurnstileToken('tok', {
    action: 'contact',
    remoteip: '1.2.3.4',
    secret: SECRET,
    hostnames: HOSTNAMES,
    fetchImpl: impl,
  })
  assert.match(captured.url, /siteverify$/)
  const params = new URLSearchParams(captured.body)
  assert.equal(params.get('secret'), SECRET)
  assert.equal(params.get('response'), 'tok')
  assert.equal(params.get('remoteip'), '1.2.3.4')
})

test('expectedTurnstileHostnames: trims, lowercases, drops blanks', () => {
  const set = expectedTurnstileHostnames({
    TURNSTILE_HOSTNAMES: ' Mxdp.Vercel.App , ,zakiyatul-athfal.pages.dev ',
  })
  assert.deepEqual(
    [...set].sort(),
    ['mxdp.vercel.app', 'zakiyatul-athfal.pages.dev']
  )
})
