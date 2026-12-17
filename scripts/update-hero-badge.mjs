/* Owner design feedback (2026-12-17): the hero chip should read exactly
 * "masa depan dimulai disini" (the school's own tagline from its official
 * Instagram bio @kb.zakiyatulathfal), replacing "Montessori sampai Siap SD ·
 * Pacet, Kab. Bandung". Only homePage.hero.badge changes — program lists,
 * SEO and other copy stay untouched.
 * Backup before this run:
 *   _backups/zakiyatul-athfal/sanity-dataset-20261217-pre-hero-badge.json
 * Run: node scripts/update-hero-badge.mjs */
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=')
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()]
    })
)
const PID = env.NEXT_PUBLIC_SANITY_PROJECT_ID
const DS = env.NEXT_PUBLIC_SANITY_DATASET
const TOKEN = env.SANITY_API_TOKEN
if (!PID || !DS || !TOKEN) throw new Error('missing sanity env')
const API = `https://${PID}.api.sanity.io/v2024-01-01/data`

const mutations = [
  {
    patch: {
      id: 'homePage',
      set: { 'hero.badge': 'masa depan dimulai disini' },
    },
  },
]

const res = await fetch(`${API}/mutate/${DS}`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${TOKEN}`,
  },
  body: JSON.stringify({ mutations }),
})
const body = await res.json().catch(() => ({}))
if (!res.ok) {
  console.error('mutation failed', res.status, body)
  process.exit(1)
}
console.log('homePage.hero.badge ->', JSON.stringify(body?.results?.[0]?.document?.hero?.badge))
console.log('done.')
