/* UAT follow-up (2026-12-21): the 9 facility cards, 4 non-kepsek educator
 * profiles, and the safety claims on the live site are still generic
 * placeholder content. The new `provenance` field (sanity/schemas/provenance.ts)
 * marks that internally — "(contoh)" shows in Studio previews only, never on
 * the public site. This script:
 *   1. exports a full dataset backup to _backups/zakiyatul-athfal/
 *   2. sets provenance="contoh" on every generic entry that is not already
 *      marked "terverifikasi" — all environment.items[], all safety.items[],
 *      and the four invented educator profiles
 *   3. marks teacher-kepala-sekolah "terverifikasi" (verified via Dapodik)
 * Verified fields (identity, stats, contacts, photos, kepsek data) are never
 * touched — only the additive provenance marker is written.
 * Run: node scripts/update-contoh-provenance.mjs [--dry-run] */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const DRY_RUN = process.argv.includes('--dry-run')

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

const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${TOKEN}`,
}

const get = async (query) => {
  const res = await fetch(
    `${API}/query/${DS}?query=${encodeURIComponent(query)}`,
    { headers }
  )
  const body = await res.json()
  if (!res.ok) throw new Error(`query failed ${res.status}: ${JSON.stringify(body)}`)
  return body.result
}

/* ------------------------------------------------------- 1. backup ------- */
const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '')
const backupPath = `_backups/zakiyatul-athfal/sanity-dataset-${stamp}-pre-contoh-provenance.json`
const docs = await get('*[]')
mkdirSync(dirname(backupPath), { recursive: true })
writeFileSync(backupPath, JSON.stringify(docs, null, 2))
console.log(`backup -> ${backupPath} (${docs.length} docs)`)

/* ----------------------------------------------------- 2. build sets ----- */
const [homePage, teachers] = await Promise.all([
  get('*[_type == "homePage"][0]{_id, "env": environment.items, "safety": safety.items}'),
  get('*[_type == "teacher"]{_id, provenance}'),
])

const set = {}
const skipped = []

const markItems = (section, items) => {
  for (const item of items ?? []) {
    if (item.provenance === 'terverifikasi') {
      skipped.push(`${section}.${item._key}`)
      continue
    }
    set[`${section}[_key=="${item._key}"].provenance`] = 'contoh'
  }
}
markItems('environment.items', homePage?.env)
markItems('safety.items', homePage?.safety)

/* Per-document patches: homePage array items ride on one patch; each teacher
   gets its own patch. Never downgrade an already-'terverifikasi' marker —
   the owner's confirmations are sticky. */
const VERIFIED_TEACHERS = new Set(['teacher-kepala-sekolah'])
const teacherPatches = []
for (const t of teachers ?? []) {
  const value = VERIFIED_TEACHERS.has(t._id) ? 'terverifikasi' : 'contoh'
  if (t.provenance === value || (t.provenance === 'terverifikasi' && value === 'contoh')) {
    skipped.push(`teacher.${t._id}`)
    continue
  }
  teacherPatches.push({ patch: { id: t._id, set: { provenance: value } } })
}

const mutations = []
if (Object.keys(set).length) {
  mutations.push({ patch: { id: 'homePage', set } })
}
mutations.push(...teacherPatches)

if (skipped.length) console.log('skipped (already marked):', skipped.join(', '))
console.log(`mutations: ${mutations.length} patch(es)`)
for (const m of mutations) console.log(JSON.stringify(m, null, 2))

if (DRY_RUN) {
  console.log('dry run — nothing written.')
  process.exit(0)
}
if (!mutations.length) {
  console.log('nothing to patch.')
  process.exit(0)
}

const res = await fetch(`${API}/mutate/${DS}`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ mutations }),
})
const body = await res.json().catch(() => ({}))
if (!res.ok) {
  console.error('mutation failed', res.status, body)
  process.exit(1)
}
console.log(`patched ${body?.results?.length ?? 0} document(s). done.`)
