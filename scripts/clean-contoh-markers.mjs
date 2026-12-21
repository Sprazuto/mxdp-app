/* Owner decision (2026-12-21): nothing on the public site may read as
 * "contoh" — dummy content is allowed to stay for the show, but every
 * "(contoh …)" marker string inside FIELD VALUES goes away. This script:
 *   1. exports a full dataset backup to _backups/zakiyatul-athfal/
 *   2. scans every document for parenthesized contoh markers such as
 *      "(contoh)", "(contoh — bukan jadwal resmi)", "(contoh — bukan
 *      ketetapan resmi)" and rewrites those strings without the marker
 *      (program schedule/fee/requirements, admission requirements/
 *      scheduleNote/feeNote, and any other field carrying one)
 *   3. writes each changed top-level field via one patch per document
 * The internal `provenance` field (value "contoh"/"terverifikasi") is NOT a
 * rendered marker — it is untouched, as are document _ids and every value
 * that carries no parenthesized marker.
 * Run: node scripts/clean-contoh-markers.mjs [--dry-run] */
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
const backupPath = `_backups/zakiyatul-athfal/sanity-dataset-${stamp}-pre-marker-cleanup.json`
const docs = await get('*[] | order(_id asc)')
mkdirSync(dirname(backupPath), { recursive: true })
writeFileSync(backupPath, JSON.stringify(docs, null, 2))
console.log(`backup -> ${backupPath} (${docs.length} docs)`)

/* -------------------------------------------------- 2. clean strings ----- */
/* Parenthesized marker anywhere in the string: "(contoh)", "(contoh — bukan
   jadwal resmi)", "(Contoh — bukan ketetapan resmi)". The surrounding space
   and leftover whitespace collapse afterwards. */
const MARKER_RE = /\s*\(\s*contoh\b[^)]*\)/gi

const cleanString = (s) =>
  s
    .replace(MARKER_RE, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim()

const cleanNode = (node) => {
  if (typeof node === 'string') return cleanString(node)
  if (Array.isArray(node)) return node.map(cleanNode)
  if (node && typeof node === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(node)) {
      /* provenance is the internal Studio flag — never a public marker. */
      out[k] = k === 'provenance' ? v : cleanNode(v)
    }
    return out
  }
  return node
}

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const mutations = []
for (const doc of docs) {
  const cleaned = cleanNode(doc)
  const set = {}
  for (const [k, v] of Object.entries(cleaned)) {
    if (k.startsWith('_')) continue
    if (!equal(v, doc[k])) set[k] = v
  }
  if (Object.keys(set).length) {
    mutations.push({ patch: { id: doc._id, set } })
    console.log(`\n${doc._id} (${doc._type})`)
    for (const [k, v] of Object.entries(set)) {
      console.log(`  ${k}: ${JSON.stringify(doc[k])}\n     -> ${JSON.stringify(v)}`)
    }
  }
}

console.log(`\nmutations: ${mutations.length} patch(es)`)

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
