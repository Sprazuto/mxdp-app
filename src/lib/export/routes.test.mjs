// Fail-closed boundary tests for the recap export route handlers — run with:
//   node --test src/lib/export/routes.test.mjs
//
// Every route calls its role gate (requireAdmin / requireStaffRole leaders)
// before touching data; outside an authenticated request context `cookies()`
// throws — and, crucially, BEFORE any Supabase call, which the fake server's
// request log proves. Anonymous parents and visitors can never reach the
// CSV/print payloads: not through the proxy (e2e/export-recap.spec.ts) and
// not through the handler boundary.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../testing/register-hooks.mjs'
import { startFakeSupabase } from '../../testing/fake-supabase.mjs'

const fake = await startFakeSupabase()
process.env.NEXT_PUBLIC_SUPABASE_URL = fake.url
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
process.env.ADMIN_EMAILS = 'admin@example.id'

const { NextRequest } = await import('next/server.js')
const { GET: getAbsensiSiswa } = await import(
  '../../app/staf/(protected)/export/absensi-siswa/route.ts'
)
const { GET: getAbsensiStaf } = await import(
  '../../app/staf/(protected)/export/absensi-staf/route.ts'
)
const { GET: getKeuanganStaf } = await import(
  '../../app/staf/(protected)/export/keuangan/route.ts'
)
const { GET: getKeuanganAdmin } = await import(
  '../../app/admin/(protected)/export/keuangan/route.ts'
)

const ROUTES = [
  ['/staf/export/absensi-siswa?from=2026-12-01&to=2026-12-21&rombel=not-a-uuid', getAbsensiSiswa],
  ['/staf/export/absensi-staf?from=2026-12-01&to=2026-12-21', getAbsensiStaf],
  ['/staf/export/keuangan?from=2026-12-01&to=2026-12-21', getKeuanganStaf],
  ['/admin/export/keuangan?from=2026-12-01&to=2026-12-21&format=html', getKeuanganAdmin],
]

const OUTSIDE_REQUEST_SCOPE = /outside a request scope|NEXT_REDIRECT/

test.after(() => fake.close())

for (const [path, handler] of ROUTES) {
  test(`${path} rejects without a session and touches nothing`, async () => {
    const before = fake.requests.length
    await assert.rejects(
      () => handler(new NextRequest(`http://localhost${path}`)),
      OUTSIDE_REQUEST_SCOPE
    )
    assert.equal(fake.requests.length, before)
  })
}
