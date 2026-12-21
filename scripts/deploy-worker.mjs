// Deploys the SSR Worker with ONLY the env vars the app reads at runtime.
// `.env.local` also carries provisioning/tooling credentials (Supabase
// Management API, Cloudinary, Vercel tokens) that must never reach the
// deployment — filter by allowlist into .env.deploy, then `cf deploy`.
import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const ALLOWLIST = [
  'ADMIN_EMAIL',
  'GOOGLE_SITE_VERIFICATION',
  'NEXT_PUBLIC_DEMO_FORMS',
  'NEXT_PUBLIC_SANITY_API_VERSION',
  'NEXT_PUBLIC_SANITY_DATASET',
  'NEXT_PUBLIC_SANITY_PROJECT_ID',
  'NEXT_PUBLIC_SITE_NAME',
  'NEXT_PUBLIC_SITE_TAGLINE',
  'NEXT_PUBLIC_SITE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_WHATSAPP_NUMBER',
  'RESEND_API_KEY',
  'RESEND_FROM_EMAIL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'WA_GATEWAY_PROVIDER',
  'WA_GATEWAY_SESSION',
  'WA_GATEWAY_TOKEN',
  'WA_GATEWAY_URL',
  'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
  'TURNSTILE_HOSTNAMES',
  'TURNSTILE_SECRET_KEY',
]

const source = process.env.MXDP_ENV_FILE || '.env.local'
const lines = readFileSync(source, 'utf8').split('\n')
const kept = lines.filter((line) =>
  ALLOWLIST.some((key) => line.startsWith(`${key}=`))
)
const missing = ALLOWLIST.filter(
  (key) => !lines.some((line) => line.startsWith(`${key}=`))
)
if (missing.length) {
  console.warn(`[deploy-worker] keys not in ${source}: ${missing.join(', ')}`)
}
writeFileSync('.env.deploy', `${kept.join('\n').replace(/\n+$/, '')}\n`)
console.log(`[deploy-worker] .env.deploy written with ${kept.length} keys`)

const result = spawnSync(
  'npx',
  ['cf', 'deploy', '--secrets-file', '.env.deploy', ...process.argv.slice(2)],
  { stdio: 'inherit' }
)
process.exit(result.status ?? 1)
