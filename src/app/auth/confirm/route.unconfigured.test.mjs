// /auth/confirm without Supabase env — run with:
//   node --test src/app/auth/confirm/route.unconfigured.test.mjs
//
// Separate process on purpose: isSupabaseConfigured() captures env at
// module load, so the unconfigured case cannot share a file with the
// configured tests.
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../../testing/register-hooks.mjs'

delete process.env.NEXT_PUBLIC_SUPABASE_URL
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
delete process.env.SUPABASE_SERVICE_ROLE_KEY

const { NextRequest } = await import('next/server.js')
const { GET } = await import('./route.ts')

test('missing Supabase env redirects to the config notice', async () => {
  const response = await GET(
    new NextRequest('http://localhost:3000/auth/confirm?token_hash=some-token-1&type=invite')
  )
  assert.equal(response.status, 307)
  assert.equal(
    response.headers.get('location'),
    'http://localhost:3000/pendaftaran/masuk?error=config'
  )
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
})
