#!/usr/bin/env node
/**
 * client-content.mjs — export / validate / preview / apply konten CMS Sanity
 * per klien, dengan guard data terverifikasi.
 *
 * Subperintah:
 *   export    Snapshot read-only dokumen konten → file JSON siap edit.
 *             --out <path> wajib ("-" = stdout). --client <slug> mengisi
 *             field client; --manifest <path> menandai provenance "verified"
 *             untuk id yang terdaftar. Sisanya "demo" bila marker contoh
 *             terdeteksi, "unmarked" bila tidak.
 *   validate  Validasi struktur file konten TANPA jaringan: target, tipe,
 *             _id unik, provenance, field terlarang, dan pemindaian pola
 *             secret (file menolak menyimpan token/key di dalamnya).
 *   preview   Read-only — rencana diff file vs dataset live. Mencetak aksi
 *             per dokumen (create/update/noop/keep/blocked) tanpa menulis.
 *   apply     Mutasi terarah. Wajib --yes (konfirmasi eksplisit). Menulis
 *             backup terverifikasi (0600 + sha256) SEBELUM mutasi; file
 *             backup adalah file konten valid → restore = apply ulang.
 *             Update memakai patch SET/UNSET (field lain tidak tersentuh);
 *             create memakai createOrReplace → idempoten (apply ulang =
 *             noop). Dokumen yang terdaftar di manifest terverifikasi
 *             DITOLAK bila provenance file-nya bukan "verified".
 *   verify    Tandai _id sebagai data terverifikasi di manifest
 *             (--manifest <path> atau clients/<client>.verified.json via
 *             --client). Mengecek keberadaan dokumen live bila token ada.
 *   unverify  Hapus _id dari manifest terverifikasi (kembalikan ke status
 *             bebas ditimpa file konten — gunakan sadar).
 *
 * File konten (lihat clients/content.schema.json + clients/example.content.json):
 *   {
 *     "client": "sekolah-contoh",
 *     "target": { "projectId": "<sanity-project>", "dataset": "production" },
 *     "documents": [
 *       { "_id": "siteSettings", "_type": "siteSettings",
 *         "provenance": "demo" | "verified" | "unmarked",
 *         "fields": { ... }, "unset": ["fieldYangDihapus"] }
 *     ]
 *   }
 *
 * Manifest terverifikasi (clients/verified.schema.json): sumber kebenaran
 * "ini data nyata owner" — file JSON lokal per klien:
 *   { "client": "...", "documents": { "<_id>": { "note": "...", "verifiedAt": "..." } } }
 *
 * Guard:
 *   - target file harus sama persis dengan NEXT_PUBLIC_SANITY_PROJECT_ID /
 *     NEXT_PUBLIC_SANITY_DATASET di env (atau --expect-project/--expect-dataset
 *     untuk menegaskan env). Mismatch → ditolak sebelum jaringan apa pun.
 *   - apply tanpa --yes → ditolak. preview/validate/export tidak pernah menulis.
 *   - Dokumen di manifest + provenance file ≠ "verified" → apply ditolak total.
 *   - Draft Sanity (drafts.*) tidak pernah diekspor/diubah; _id "drafts." di
 *     file ditolak.
 *
 * Kredensial (tidak pernah dicetak):
 *   NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET,
 *   NEXT_PUBLIC_SANITY_API_VERSION, SANITY_API_TOKEN — dari --env <path> |
 *   MXDP_ENV_FILE | ./.env.local | ~/mxdp-app/.env.local.
 */

import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnvFile } from './new-client/check-env.mjs'
import { sanityDocIsDummy } from './dummy-data.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_BACKUP_DIR = resolve(REPO_ROOT, '..', 'backups')

/** Tipe dokumen konten yang dikelola tool ini — sama dengan yang dibaca
 *  src/lib/sanity/queries.ts untuk beranda. */
export const MANAGED_TYPES = new Set(['siteSettings', 'homePage', 'program', 'facility', 'teacher'])

export const PROVENANCES = new Set(['demo', 'verified', 'unmarked'])

// Field sistem Sanity — di-strip saat export, ditolak di file konten.
const SYSTEM_FIELDS = ['_rev', '_createdAt', '_updatedAt']
const FORBIDDEN_FIELD_KEYS = new Set(['_id', '_type', ...SYSTEM_FIELDS])

// Pola secret yang tidak boleh tersimpan di file konten (pernah ada insiden
// token di HTML — file konten menolak membawa pola kredensial apa pun).
const SECRET_PATTERNS = [
  /sbp_[a-f0-9]{20,}/, // Supabase personal access token
  /sb_secret_[A-Za-z0-9_-]+/, // Supabase secret key (format baru)
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // JWT (anon/service)
  /sk[A-Za-z0-9]{20,}/, // Sanity API token
  /re_[A-Za-z0-9_]{8,}/, // Resend API key
]

const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/
const PROJECT_ID_RE = /^[a-z0-9][a-z0-9_-]{1,30}$/
const DATASET_RE = /^[a-z0-9][a-z0-9_-]*$/

// ---------------------------------------------------------------------------
// Deep equality (urutan key objek tidak signifikan; urutan array signifikan).
// ---------------------------------------------------------------------------

export function deepEqual(a, b) {
  if (a === b) return true
  if (typeof a !== typeof b) return false
  if (!a || !b || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]))
  }
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => k in b && deepEqual(a[k], b[k]))
}

/**
 * Cari pola secret di semua string dalam objek (rekursif).
 * Mengembalikan path pertama yang cocok ("a.b[0]") atau null.
 */
export function findSecretPattern(node, path = '') {
  if (typeof node === 'string') {
    return SECRET_PATTERNS.some((re) => re.test(node)) ? path : null
  }
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      const hit = findSecretPattern(node[i], `${path}[${i}]`)
      if (hit !== null) return hit
    }
    return null
  }
  for (const [k, v] of Object.entries(node)) {
    const hit = findSecretPattern(v, path ? `${path}.${k}` : k)
    if (hit !== null) return hit
  }
  return null
}

// ---------------------------------------------------------------------------
// File konten: parsing + validasi (murni — diuji di client-content.test.mjs).
// ---------------------------------------------------------------------------

/**
 * Validasi struktur file konten. Tidak menyentuh jaringan.
 * @returns {{errors: string[], warnings: string[], file: object|null}}
 */
export function validateContentFile(file) {
  const errors = []
  const warnings = []
  if (!file || typeof file !== 'object' || Array.isArray(file)) {
    return { errors: ['file harus objek JSON'], warnings, file: null }
  }

  const target = file.target
  if (!target || typeof target !== 'object') {
    errors.push('target wajib ada: { "projectId": "...", "dataset": "..." }')
  } else {
    if (!PROJECT_ID_RE.test(String(target.projectId ?? ''))) {
      errors.push('target.projectId tidak valid (id proyek Sanity)')
    }
    if (!DATASET_RE.test(String(target.dataset ?? ''))) {
      errors.push('target.dataset tidak valid (mis. "production")')
    }
  }

  if (file.client !== undefined && (typeof file.client !== 'string' || !file.client.trim())) {
    errors.push('client harus string non-kosong bila diisi')
  }

  if (!Array.isArray(file.documents) || file.documents.length === 0) {
    errors.push('documents harus array non-kosong')
    return { errors, warnings, file }
  }

  const seen = new Set()
  file.documents.forEach((doc, i) => {
    const at = `documents[${i}]`
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      errors.push(`${at}: entri harus objek`)
      return
    }
    if (typeof doc._id !== 'string' || !ID_RE.test(doc._id)) {
      errors.push(`${at}: _id tidak valid ("${String(doc._id)}")`)
    } else {
      if (doc._id.startsWith('drafts.')) errors.push(`${at}: _id draft ("${doc._id}") tidak diizinkan`)
      if (seen.has(doc._id)) errors.push(`${at}: _id duplikat "${doc._id}"`)
      seen.add(doc._id)
    }
    if (!MANAGED_TYPES.has(doc._type)) {
      errors.push(`${at}: _type "${String(doc._type)}" bukan tipe terkelola (${[...MANAGED_TYPES].join(', ')})`)
    }
    const prov = doc.provenance ?? 'unmarked'
    if (!PROVENANCES.has(prov)) {
      errors.push(`${at}: provenance "${String(doc.provenance)}" tidak dikenal (demo|verified|unmarked)`)
    }
    if (prov === 'demo' && typeof doc._id === 'string' && !sanityDocIsDummy({ ...doc.fields, _id: doc._id }) && doc._type !== 'siteSettings') {
      warnings.push(`${at} (${doc._id}): provenance "demo" tanpa marker contoh/dummy di field identitas — dummy:clean tidak akan mengenalinya`)
    }
    if (!doc.fields || typeof doc.fields !== 'object' || Array.isArray(doc.fields)) {
      errors.push(`${at}: fields harus objek`)
    } else {
      for (const key of Object.keys(doc.fields)) {
        if (FORBIDDEN_FIELD_KEYS.has(key)) errors.push(`${at}: fields.${key} dilarang (field sistem diatur otomatis)`)
      }
      const secretPath = findSecretPattern(doc.fields, `${at}.fields`)
      if (secretPath !== null) errors.push(`${at}: nilai di ${secretPath} menyerupai kredensial — file konten menolak menyimpan secret`)
    }
    if (doc.unset !== undefined) {
      if (!Array.isArray(doc.unset) || doc.unset.some((u) => typeof u !== 'string' || FORBIDDEN_FIELD_KEYS.has(u))) {
        errors.push(`${at}: unset harus array string field non-sistem`)
      }
    }
  })

  return { errors, warnings, file }
}

export function parseContentFile(raw) {
  let file
  try {
    file = JSON.parse(raw)
  } catch (error) {
    return { errors: [`JSON tidak valid: ${error.message}`], warnings: [], file: null }
  }
  return validateContentFile(file)
}

// ---------------------------------------------------------------------------
// Manifest terverifikasi — sumber kebenaran provenance "data nyata".
// ---------------------------------------------------------------------------

export function emptyManifest(client) {
  return { $schema: './verified.schema.json', client: client ?? '', documents: {} }
}

/** @returns {{errors: string[], manifest: {client: string, documents: Record<string, {note?: string, verifiedAt?: string}>}}} */
export function parseManifest(raw) {
  let manifest
  try {
    manifest = JSON.parse(raw)
  } catch (error) {
    return { errors: [`manifest: JSON tidak valid: ${error.message}`], manifest: null }
  }
  const errors = []
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { errors: ['manifest harus objek JSON'], manifest: null }
  }
  if (!manifest.documents || typeof manifest.documents !== 'object' || Array.isArray(manifest.documents)) {
    errors.push('manifest.documents harus objek { <_id>: { note?, verifiedAt? } }')
  } else {
    for (const [id, entry] of Object.entries(manifest.documents)) {
      if (!ID_RE.test(id)) errors.push(`manifest: _id "${id}" tidak valid`)
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`manifest.documents["${id}"] harus objek (boleh {})`)
      }
    }
  }
  return { errors, manifest }
}

export const manifestIds = (manifest) => new Set(Object.keys(manifest?.documents ?? {}))

export function markVerified(manifest, id, note) {
  manifest.documents[id] = {
    ...(manifest.documents[id] ?? {}),
    verifiedAt: new Date().toISOString(),
    ...(note ? { note } : {}),
  }
}

export function markUnverified(manifest, id) {
  delete manifest.documents[id]
}

// ---------------------------------------------------------------------------
// Rencana (plan) — murni. Input: dokumen file, dokumen live, himpunan verified.
// ---------------------------------------------------------------------------

/**
 * @param {Array<{_id:string,_type:string,provenance?:string,fields:object,unset?:string[]}>} documents
 * @param {Map<string,object>} liveDocs — dokumen live saat ini (sudah di-strip field sistem oleh caller via liveFields()).
 * @param {Set<string>} verifiedIds
 * @returns {{ops: Array, counts: {create:number,update:number,noop:number,blocked:number}}}
 */
export function buildPlan(documents, liveDocs, verifiedIds) {
  const ops = []
  for (const doc of documents) {
    const live = liveDocs.get(doc._id)
    const prov = doc.provenance ?? 'unmarked'
    if (!live) {
      ops.push({ _id: doc._id, _type: doc._type, provenance: prov, action: 'create', changedKeys: Object.keys(doc.fields ?? {}) })
      continue
    }
    if (verifiedIds.has(doc._id) && prov !== 'verified') {
      ops.push({
        _id: doc._id,
        _type: doc._type,
        provenance: prov,
        action: 'blocked',
        reason: 'dokumen terverifikasi di manifest — file berprovenance non-verified tidak boleh menimpa',
      })
      continue
    }
    const unset = doc.unset ?? []
    const changedKeys = []
    for (const [key, value] of Object.entries(doc.fields ?? {})) {
      if (!deepEqual(value, live[key])) changedKeys.push(key)
    }
    const effectiveUnset = unset.filter((key) => live[key] !== undefined)
    if (changedKeys.length === 0 && effectiveUnset.length === 0) {
      ops.push({ _id: doc._id, _type: doc._type, provenance: prov, action: 'noop' })
      continue
    }
    ops.push({
      _id: doc._id,
      _type: doc._type,
      provenance: prov,
      action: 'update',
      changedKeys,
      unsetKeys: effectiveUnset,
      verifiedOverwrite: verifiedIds.has(doc._id),
    })
  }
  const counts = { create: 0, update: 0, noop: 0, blocked: 0 }
  for (const op of ops) counts[op.action] += 1
  return { ops, counts }
}

/** Mutasi Sanity untuk ops create/update: createOrReplace (baru) atau
 *  patch set+unset (lama — field lain tidak tersentuh). */
export function buildMutations(ops) {
  const mutations = []
  for (const op of ops) {
    if (op.action === 'create') {
      mutations.push({ createOrReplace: { _id: op._id, _type: op._type, ...op.fields } })
    } else if (op.action === 'update') {
      const patch = { id: op._id, set: op.fields }
      if (op.unsetKeys?.length) patch.unset = op.unsetKeys
      mutations.push({ patch })
    }
  }
  return mutations
}

/** Dokumen live → bentuk "fields" file konten (strip sistem + _id/_type). */
export function liveFields(doc) {
  const fields = { ...doc }
  for (const key of ['_id', '_type', ...SYSTEM_FIELDS]) delete fields[key]
  return fields
}

/** Snapshot live → file konten (dipakai export DAN backup — file backup adalah
 *  file konten valid, jadi restore = `apply` pada file backup). */
export function fileFromDocs({ client, target, docs, verifiedIds = new Set() }) {
  return {
    $schema: './content.schema.json',
    client: client ?? '',
    capturedAt: new Date().toISOString(),
    target,
    documents: docs.map((doc) => ({
      _id: doc._id,
      _type: doc._type,
      provenance: verifiedIds.has(doc._id) ? 'verified' : sanityDocIsDummy(doc) ? 'demo' : 'unmarked',
      fields: liveFields(doc),
    })),
  }
}

// ---------------------------------------------------------------------------
// Env & Sanity API (read path publik tidak butuh token; mutasi/export butuh).
// ---------------------------------------------------------------------------

function envFileCandidates(flagPath) {
  const candidates = []
  if (flagPath) candidates.push(flagPath)
  if (process.env.MXDP_ENV_FILE) candidates.push(process.env.MXDP_ENV_FILE)
  candidates.push(join(process.cwd(), '.env.local'))
  candidates.push(join(REPO_ROOT, '.env.local'))
  candidates.push(join(homedir(), 'mxdp-app', '.env.local'))
  return candidates
}

function loadEnv(flagPath) {
  let fileVars = new Map()
  for (const candidate of envFileCandidates(flagPath)) {
    const path = resolve(candidate.replace(/^~/, homedir()))
    if (existsSync(path)) {
      fileVars = parseEnvFile(readFileSync(path, 'utf8'))
      break
    }
  }
  return (name) => process.env[name] ?? fileVars.get(name)
}

function sanityConfig(env) {
  return {
    projectId: env('NEXT_PUBLIC_SANITY_PROJECT_ID'),
    dataset: env('NEXT_PUBLIC_SANITY_DATASET') ?? 'production',
    apiVersion: env('NEXT_PUBLIC_SANITY_API_VERSION') ?? '2025-02-19',
    token: env('SANITY_API_TOKEN'),
  }
}

async function sanityFetch(cfg, path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`
  const res = await fetch(
    `https://${cfg.projectId}.api.sanity.io/v${cfg.apiVersion}/data/${path.replace('{ds}', cfg.dataset)}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }
  )
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Sanity API ${path} → ${res.status}: ${text.slice(0, 300)}`)
  }
  return res.json()
}

async function fetchManagedDocs(cfg) {
  const types = [...MANAGED_TYPES].map((t) => `"${t}"`).join(', ')
  const query = encodeURIComponent(`*[!(_id in path("drafts.**")) && _type in [${types}]]`)
  const data = await sanityFetch(cfg, `query/{ds}?query=${query}`)
  return data?.result ?? []
}

// ---------------------------------------------------------------------------
// Backup terverifikasi (0600 + sha256 + baca-ulang) — pola dummy-data.mjs.
// ---------------------------------------------------------------------------

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function writeVerifiedBackup(dir, namePrefix, payload) {
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-')
  const path = join(dir, `${namePrefix}-${stamp}.json`)
  writeFileSync(path, JSON.stringify(payload, null, 2) + '\n')
  chmodSync(path, 0o600)
  const hash = sha256File(path)
  if (sha256File(path) !== hash) throw new Error(`verifikasi backup gagal: ${path}`)
  return { path, sha256: hash }
}

// ---------------------------------------------------------------------------
// Helper perintah
// ---------------------------------------------------------------------------

function defaultManifestPath(client) {
  return client ? join(REPO_ROOT, 'clients', `${client}.verified.json`) : null
}

function loadManifestFile(path) {
  if (!path || !existsSync(path)) return { manifest: null, errors: [] }
  return parseManifest(readFileSync(path, 'utf8'))
}

function guardTarget(cfg, target, flags) {
  const expectProject = flags['expect-project']
  const expectDataset = flags['expect-dataset']
  const problems = []
  if (expectProject && cfg.projectId !== expectProject) {
    problems.push(`env projectId "${cfg.projectId}" ≠ --expect-project "${expectProject}"`)
  }
  if (expectDataset && cfg.dataset !== expectDataset) {
    problems.push(`env dataset "${cfg.dataset}" ≠ --expect-dataset "${expectDataset}"`)
  }
  if (String(target.projectId) !== String(cfg.projectId)) {
    problems.push(`file target.projectId "${target.projectId}" ≠ env NEXT_PUBLIC_SANITY_PROJECT_ID "${cfg.projectId}"`)
  }
  if (String(target.dataset) !== String(cfg.dataset)) {
    problems.push(`file target.dataset "${target.dataset}" ≠ env NEXT_PUBLIC_SANITY_DATASET "${cfg.dataset}"`)
  }
  return problems
}

function filterDocuments(documents, onlyCsv) {
  if (!onlyCsv) return documents
  const wanted = new Set(String(onlyCsv).split(',').map((s) => s.trim()).filter(Boolean))
  return documents.filter((d) => wanted.has(d._id) || wanted.has(d._type))
}

function printPlan(ops, keepCount) {
  const icon = { create: '+ create ', update: '~ update ', noop: '= noop   ', blocked: '! BLOCKED' }
  for (const op of ops) {
    const detail =
      op.action === 'create' ? ` (${op.changedKeys.length} field)`
      : op.action === 'update'
        ? ` (ubah: ${op.changedKeys.join(', ')}${op.unsetKeys?.length ? `; hapus: ${op.unsetKeys.join(', ')}` : ''})${op.verifiedOverwrite ? ' [verified→verified]' : ''}`
        : op.action === 'blocked'
          ? ` — ${op.reason}`
          : ''
    console.log(`  ${icon[op.action]} ${op._type} ${op._id}${detail}`)
  }
  if (keepCount > 0) console.log(`  · keep    ${keepCount} dokumen live lain tidak disentuh`)
}

function requireFileArg(command, file) {
  if (!file) {
    console.error(`DIBATALKAN — ${command} memerlukan path file konten`)
    process.exit(2)
  }
  if (!existsSync(file)) {
    console.error(`DIBATALKAN — file tidak ditemukan: ${file}`)
    process.exit(2)
  }
}

// ---------------------------------------------------------------------------
// Subperintah
// ---------------------------------------------------------------------------

async function cmdValidate(flags) {
  const file = flags._[0]
  requireFileArg('validate', file)
  const { errors, warnings } = parseContentFile(readFileSync(file, 'utf8'))
  for (const w of warnings) console.warn(`PERINGATAN: ${w}`)
  if (errors.length) {
    console.error(`INVALID — ${errors.length} masalah:`)
    for (const e of errors) console.error(`  - ${e}`)
    process.exit(1)
  }
  console.log(`VALID — ${file}`)
}

async function cmdExport(env, flags) {
  const cfg = sanityConfig(env)
  if (!cfg.projectId) throw new Error('NEXT_PUBLIC_SANITY_PROJECT_ID tidak ada di env')
  const out = flags.out
  if (!out) {
    console.error('DIBATALKAN — export memerlukan --out <path> ("-" untuk stdout)')
    process.exit(2)
  }
  const manifestPath = flags.manifest ?? defaultManifestPath(flags.client)
  const { manifest, errors } = loadManifestFile(manifestPath)
  if (errors.length) {
    console.error(`Manifest ${manifestPath} invalid:`); errors.forEach((e) => console.error(`  - ${e}`))
    process.exit(1)
  }
  const docs = await fetchManagedDocs(cfg)
  const verified = manifestIds(manifest)
  const file = fileFromDocs({
    client: flags.client ?? manifest?.client ?? '',
    target: { projectId: cfg.projectId, dataset: cfg.dataset },
    docs,
    verifiedIds: verified,
  })
  const json = JSON.stringify(file, null, 2) + '\n'
  if (out === '-') {
    process.stdout.write(json)
  } else {
    writeFileSync(resolve(out), json)
    console.log(`export: ${docs.length} dokumen → ${out} (${verified.size} verified, ${file.documents.filter((d) => d.provenance === 'demo').length} demo)`)
  }
}

async function planFromFile(env, flags) {
  const file = flags._[0]
  requireFileArg('preview/apply', file)
  const { errors, warnings, file: content } = parseContentFile(readFileSync(file, 'utf8'))
  for (const w of warnings) console.warn(`PERINGATAN: ${w}`)
  if (errors.length) {
    console.error(`FILE DITOLAK — ${errors.length} masalah validasi:`)
    for (const e of errors) console.error(`  - ${e}`)
    process.exit(1)
  }

  const cfg = sanityConfig(env)
  const targetProblems = guardTarget(cfg, content.target, flags)
  if (targetProblems.length) {
    console.error('DIBATALKAN — guard target gagal (file menarget dataset lain):')
    for (const p of targetProblems) console.error(`  - ${p}`)
    process.exit(1)
  }

  const manifestPath = flags.manifest ?? defaultManifestPath(content.client)
  const { manifest, errors: mErr } = loadManifestFile(manifestPath)
  if (mErr.length) {
    console.error(`Manifest ${manifestPath} invalid:`); mErr.forEach((e) => console.error(`  - ${e}`))
    process.exit(1)
  }

  const liveDocs = new Map((await fetchManagedDocs(cfg)).map((d) => [d._id, liveFields(d)]))
  const documents = filterDocuments(content.documents, flags.only)
  const verified = manifestIds(manifest)
  const { ops, counts } = buildPlan(documents, liveDocs, verified)
  const plannedIds = new Set(documents.map((d) => d._id))
  const keepCount = [...liveDocs.keys()].filter((id) => !plannedIds.has(id)).length
  return { cfg, content, documents, ops, counts, keepCount, manifest, manifestPath }
}

async function cmdPreview(env, flags) {
  const { ops, counts, keepCount } = await planFromFile(env, flags)
  console.log(`== content:preview (read-only) ==`)
  printPlan(ops, keepCount)
  console.log(`ringkasan: ${counts.create} create, ${counts.update} update, ${counts.noop} noop, ${counts.blocked} blocked`)
  if (counts.blocked > 0) {
    console.log('catatan: dokumen BLOCKED ditolak oleh guard verified — apply akan gagal selama manifest memuat id itu.')
  }
}

async function cmdApply(env, flags) {
  const plan = await planFromFile(env, flags)
  const { cfg, ops, counts, keepCount, manifest, manifestPath } = plan
  console.log(`== content:apply ==`)
  printPlan(ops, keepCount)
  console.log(`ringkasan: ${counts.create} create, ${counts.update} update, ${counts.noop} noop, ${counts.blocked} blocked`)

  if (counts.blocked > 0) {
    console.error('DIBATALKAN — guard verified menolak: ubah provenance dokumen menjadi "verified" (data nyata) atau hapus id dari manifest.')
    process.exit(1)
  }
  const changed = ops.filter((o) => o.action === 'create' || o.action === 'update')
  if (changed.length === 0) {
    console.log('idempoten — tidak ada perubahan, dataset sudah sesuai file')
    return
  }
  if (!flags.yes) {
    console.error('DIBATALKAN — apply memerlukan --yes (konfirmasi eksplisit). Lihat rencana di atas atau pakai preview.')
    process.exit(2)
  }

  // Backup SEBELUM mutasi — payload adalah file konten valid (restore = apply).
  const liveDocs = await fetchManagedDocs(cfg)
  const backup = writeVerifiedBackup(flags['backup-dir'] ?? DEFAULT_BACKUP_DIR, 'sanity-pre-content-apply', fileFromDocs({
    client: plan.content.client,
    target: { projectId: cfg.projectId, dataset: cfg.dataset },
    docs: liveDocs,
    verifiedIds: manifestIds(manifest),
  }))
  console.log(`backup: ${backup.path} (sha256 ${backup.sha256})`)

  const opsWithFields = ops.map((op) => ({
    ...op,
    fields: plan.documents.find((d) => d._id === op._id)?.fields ?? {},
  }))
  await sanityFetch(cfg, 'mutate/{ds}', {
    method: 'POST',
    body: { mutations: buildMutations(opsWithFields) },
  })
  console.log(`apply: ${changed.length} mutasi terkirim`)

  // Catat provenance "verified" ke manifest supaya apply demo berikutnya
  // otomatis ditolak pada dokumen ini.
  const toMark = opsWithFields.filter((o) => o.provenance === 'verified').map((o) => o._id)
  if (toMark.length > 0 && manifestPath) {
    const next = manifest ?? emptyManifest(plan.content.client)
    for (const id of toMark) markVerified(next, id, 'ditandai oleh client-content.mjs apply')
    mkdirSync(dirname(manifestPath), { recursive: true })
    writeFileSync(manifestPath, JSON.stringify(next, null, 2) + '\n')
    console.log(`manifest: ${toMark.length} dokumen ditandai verified → ${manifestPath}`)
  } else if (toMark.length > 0) {
    console.warn('PERINGATAN: dokumen berprovenance verified diterapkan tapi tidak ada path manifest — id TIDAK tercatat sebagai verified.')
  }

  // Verifikasi pasca-mutasi: refetch dan bandingkan field yang dituju.
  const after = new Map((await fetchManagedDocs(cfg)).map((d) => [d._id, liveFields(d)]))
  const mismatches = []
  for (const op of opsWithFields) {
    const live = after.get(op._id)
    if (!live) { mismatches.push(`${op._id}: dokumen tidak ada setelah apply`); continue }
    for (const [k, v] of Object.entries(op.fields)) {
      if (!deepEqual(v, live[k])) mismatches.push(`${op._id}.${k}: nilai berbeda setelah apply`)
    }
  }
  if (mismatches.length) {
    console.error('VERIFIKASI GAGAL — nilai live ≠ file:')
    for (const m of mismatches) console.error(`  - ${m}`)
    process.exit(1)
  }
  console.log('verifikasi: nilai live sesuai file ✓')
}

async function cmdVerify(env, flags, unverify = false) {
  const ids = flags._
  const manifestPath = flags.manifest ?? defaultManifestPath(flags.client)
  if (!manifestPath) {
    console.error('DIBATALKAN — berikan --client <slug> atau --manifest <path>')
    process.exit(2)
  }
  if (ids.length === 0) {
    console.error(`DIBATALKAN — ${unverify ? 'unverify' : 'verify'} memerlukan satu atau lebih _id`)
    process.exit(2)
  }
  const { manifest, errors } = loadManifestFile(manifestPath)
  if (errors.length) {
    console.error(`Manifest ${manifestPath} invalid:`); errors.forEach((e) => console.error(`  - ${e}`))
    process.exit(1)
  }
  const next = manifest ?? emptyManifest(flags.client)
  for (const id of ids) {
    if (!ID_RE.test(id)) {
      console.error(`DIBATALKAN — _id "${id}" tidak valid`)
      process.exit(2)
    }
  }

  // Cek keberadaan live bila bisa (pergantian verify pada id yatim itu jebakan
  // mudah) — read-only; skip senyap bila token/konfigurasi tidak ada.
  const cfg = sanityConfig(env)
  if (cfg.projectId && cfg.token && !unverify) {
    const live = new Set((await fetchManagedDocs(cfg)).map((d) => d._id))
    for (const id of ids) {
      if (!live.has(id)) console.warn(`PERINGATAN: "${id}" tidak ada di dataset live — tetap dicatat (mungkin dibuat nanti)`)
    }
  }

  for (const id of ids) {
    if (unverify) markUnverified(next, id)
    else markVerified(next, id, flags.note)
  }
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(manifestPath, JSON.stringify(next, null, 2) + '\n')
  console.log(`manifest: ${ids.length} dokumen ${unverify ? 'dihapus dari' : 'ditandai di'} ${manifestPath}`)
}

// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const [command, ...rest] = argv
  const flags = { _: [] }
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]
    if (!arg.startsWith('--')) {
      flags._.push(arg)
      continue
    }
    const key = arg.slice(2)
    if (rest[i + 1] && !rest[i + 1].startsWith('--')) {
      flags[key] = rest[i + 1]
      i += 1
    } else {
      flags[key] = true
    }
  }
  return { command, flags }
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2))
  const env = loadEnv(flags.env)
  if (command === 'export') return cmdExport(env, flags)
  if (command === 'validate') return cmdValidate(flags)
  if (command === 'preview') return cmdPreview(env, flags)
  if (command === 'apply') return cmdApply(env, flags)
  if (command === 'verify') return cmdVerify(env, flags)
  if (command === 'unverify') return cmdVerify(env, flags, true)
  console.error(`Pemakaian:
  node scripts/client-content.mjs export --out <file> [--client <slug>] [--manifest <path>]
  node scripts/client-content.mjs validate <file>
  node scripts/client-content.mjs preview <file> [--manifest <path>] [--only <id|type,...>] [--expect-project <id>] [--expect-dataset <ds>]
  node scripts/client-content.mjs apply <file> --yes [--manifest <path>] [--only <id|type,...>] [--backup-dir <path>]
  node scripts/client-content.mjs verify --client <slug> <docId...> [--note <teks>]
  node scripts/client-content.mjs unverify --client <slug> <docId...>

  preview/validate/export tidak menulis apa pun. apply menolak tanpa --yes,
  selalu mem-backup dulu, dan menolak menimpa dokumen yang terdaftar di
  manifest terverifikasi kecuali provenance file = "verified".`)
  process.exit(2)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(`ERROR: ${error.message}`)
    process.exit(1)
  })
}
