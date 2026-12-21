import { expect, test } from '@playwright/test'

/* E2E for the read-only public API (/api/public/v1/*). Asserts the JSON
   envelope, caching headers, CORS policy and error shape against the real
   built app — the same contract integrators rely on. Runs fully against
   fallback content, so it needs no Sanity or Supabase env. */

const ENDPOINTS = ['/api/public/v1/site', '/api/public/v1/programs', '/api/public/v1/admissions']

for (const path of ENDPOINTS) {
  test(`GET ${path} returns data with caching + CORS headers`, async ({ request }) => {
    const res = await request.get(path)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('application/json')
    expect(res.headers()['access-control-allow-origin']).toBe('*')
    expect(res.headers()['cache-control']).toContain('public')
    expect(res.headers()['etag']).toMatch(/^"[0-9a-f]{64}"$/)

    const body = await res.json()
    expect(body).toHaveProperty('data')
    expect(body).not.toHaveProperty('error')
  })

  test(`GET ${path} honors If-None-Match with a 304`, async ({ request }) => {
    const first = await request.get(path)
    const etag = first.headers()['etag']
    const second = await request.get(path, { headers: { 'if-none-match': etag } })
    expect(second.status()).toBe(304)
    expect(await second.text()).toBe('')
  })

  test(`${path} rejects writes with the JSON 405 envelope`, async ({ request }) => {
    const res = await request.post(path, { data: {} })
    expect(res.status()).toBe(405)
    expect(res.headers()['allow']).toContain('GET')
    expect((await res.json()).error.code).toBe('method_not_allowed')
  })
}

test('GET /api/public/v1 lists the available endpoints', async ({ request }) => {
  const res = await request.get('/api/public/v1')
  expect(res.status()).toBe(200)
  const body = await res.json()
  expect(body.data.version).toBe('v1')
  const paths = body.data.endpoints.map((e: { path: string }) => e.path)
  for (const p of ENDPOINTS) expect(paths).toContain(p)
})

test('site payload carries only public fields — no internals or provenance', async ({
  request,
}) => {
  const res = await request.get('/api/public/v1/site')
  const body = await res.json()
  const site = body.data
  expect(site).toHaveProperty('name')
  expect(site).toHaveProperty('contact')
  expect(site).not.toHaveProperty('demoForms')
  // Nothing internal leaks anywhere in the payload.
  const raw = JSON.stringify(body)
  for (const marker of ['_rev', '_type', 'service_role', 'SUPABASE', 'SANITY_API_TOKEN']) {
    expect(raw).not.toContain(marker)
  }
})

test('programs payload strips Sanity internals and resolves text', async ({ request }) => {
  const res = await request.get('/api/public/v1/programs')
  const body = await res.json()
  expect(Array.isArray(body.data)).toBe(true)
  expect(body.data.length).toBeGreaterThan(0)
  for (const program of body.data) {
    expect(program).toHaveProperty('title')
    expect(program).toHaveProperty('slug')
    for (const internal of ['_id', '_type', 'isActive', 'order', 'thumbnail', 'fullDescription']) {
      expect(program).not.toHaveProperty(internal)
    }
    expect(JSON.stringify(program)).not.toContain('{site}')
  }
})

test('admissions payload exposes steps and public contact channels', async ({ request }) => {
  const res = await request.get('/api/public/v1/admissions')
  const body = await res.json()
  expect(Array.isArray(body.data.steps)).toBe(true)
  expect(body.data.steps.length).toBeGreaterThan(0)
  expect(body.data).toHaveProperty('contact')
  const raw = JSON.stringify(body)
  expect(raw).not.toContain('{site}')
  expect(raw).not.toContain('*')
})

test('OPTIONS preflight permits cross-origin reads', async ({ request }) => {
  const res = await request.fetch('/api/public/v1/site', { method: 'OPTIONS' })
  expect(res.status()).toBe(204)
  expect(res.headers()['access-control-allow-origin']).toBe('*')
  expect(res.headers()['access-control-allow-methods']).toContain('GET')
})
