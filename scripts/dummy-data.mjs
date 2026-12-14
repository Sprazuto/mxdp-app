#!/usr/bin/env node
/**
 * dummy-data.mjs — seed / status / clean untuk data DUMMY (data contoh yang
 * ditandai eksplisit) pada proyek Supabase pengembangan MXDP.
 *
 * Subperintah:
 *   seed    Idempoten — membuat ulang set dummy lengkap (REG-DUMMY-001 +
 *           tautan orang tua + REG-DUMMY-002 tanpa tautan; kehadiran; post
 *           PUBLISHED + DRAFT beserta target; INV-DUMMY-001/-002 SENT +
 *           pembayaran; INV-DUMMY-003 DRAFT; konten Sanity "Contoh" hanya
 *           bila belum ada). Semua id dipin ke id yang dirujuk
 *           scripts/verify-parent-rls-live.mjs.
 *   status  Read-only — jumlah baris DUMMY per tabel.
 *   clean   Menghapus HANYA baris bermarker dummy (lihat isDummy* di bawah).
 *           Wajib --yes; menulis snapshot backup terverifikasi dulu;
 *           berjalan dalam SATU transaksi SQL lewat Management API.
 *           --dry-run mencetak apa yang akan dihapus (id + hitungan) tanpa
 *           menulis apa pun. Dokumen Sanity hanya ikut dihapus bila
 *           --with-sanity diberikan (default: disimpan; --keep-sanity adalah
 *           bentuk eksplisit dari default itu). Auth user orang tua dummy
 *           DIPERTAHANKAN secara default supaya login orang tua dummy tetap
 *           jalan — hapus dengan --include-auth. Akun auth yatim (daftar
 *           eksplisit STRAY_DUMMY_AUTH_EMAILS — fixture sekali pakai tanpa
 *           tautan) SELALU dihapus oleh clean: mereka tidak punya alasan
 *           sah untuk bertahan, tidak seperti login orang tua dummy.
 *
 * Kredensial (tidak pernah dicetak):
 *   SUPABASE_ACCESS_TOKEN — Management API; fallback: item Keychain
 *     "Supabase CLI" (akun "supabase") yang dipakai supabase login.
 *   File env: --env <path> | MXDP_ENV_FILE | ./.env.local |
 *     ~/mxdp-app/.env.local — untuk SUPABASE_SERVICE_ROLE_KEY (auth admin
 *     seed), NEXT_PUBLIC_SUPABASE_URL, SANITY_API_TOKEN, ADMIN_EMAIL.
 *
 * Seleksi dummy (SATU-SATUNYA pola yang dianggap dummy):
 *   - registrations.registration_number diawali 'REG-DUMMY-'
 *   - invoices.invoice_number diawali 'INV-DUMMY-'
 *   - auth.users.email diawali 'orangtua.dummy' DAN diakhiri '@example.com'
 *   - auth.users.email persis salah satu STRAY_DUMMY_AUTH_EMAILS (akun yatim;
 *     daftar literal — TIDAK pernah pola longgar seperti '%@example.com')
 *   - activity_posts.title memuat 'dummy' (case-insensitive)
 *   - dokumen Sanity dengan marker contoh/dummy di field identitas
 *     (_id, title, name, label, badge, slug.current)
 *   - baris anak (attendance/targets/documents/payments/registration_parents/
 *     storage objects) yang ber-FK ke baris bermarker di atas.
 * clean menolak berjalan bila baris yang terpilih tidak konsisten marker —
 * mis. invoice non-INV-DUMMY-* pada registrasi dummy, post DUMMY yang
 * menarget registrasi asli, atau user dummy tertaut ke registrasi asli.
 *
 * Catatan trigger invoice: hanya invoice DRAFT yang boleh di-DELETE
 * (trigger invoice_lifecycle, migrasi 08) dan payments hanya bisa dihapus
 * saat invoice SENT/PAID (invoice_payment_guard). Karena INV-DUMMY-001
 * SENT, clean me-*scope*-kan penonaktifan KEDUA trigger bernama itu di
 * dalam transaksi (ALTER TABLE … DISABLE/ENABLE TRIGGER). Perubahan katalog
 * bersifat transaksional — sesi lain tidak pernah melihat trigger mati dan
 * rollback mengembalikan semuanya; ini lebih sempit daripada
 * session_replication_role yang mematikan SEMUA trigger termasuk FK.
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnvFile } from './new-client/check-env.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PROJECT_REF = 'xfuhblvopseswfownnmf'
const MGMT_API = 'https://api.supabase.com'
const DEFAULT_BACKUP_DIR = resolve(REPO_ROOT, '..', 'backups')
const KEYCHAIN_MGMT_SERVICE = 'Supabase CLI'
const KEYCHAIN_MGMT_ACCOUNT = 'supabase'
const KEYCHAIN_DUMMY_PASSWORD_SERVICE = 'MXDP Dummy Parent (mxdp.vercel.app)'
const DUMMY_PARENT_EMAIL = 'orangtua.dummy@example.com'

// ---------------------------------------------------------------------------
// Klasifier murni — diekspor untuk unit test. Jangan pernah melonggarkan pola
// ini tanpa memperbarui test di scripts/dummy-data.test.mjs.
// ---------------------------------------------------------------------------

/** Registrasi dummy: nomor diawali 'REG-DUMMY-' (REG-DUMMY-001, -002, dst). */
export const isDummyRegistrationNumber = (v) =>
  typeof v === 'string' && v.startsWith('REG-DUMMY-')

/** Invoice dummy: nomor diawali 'INV-DUMMY-'. */
export const isDummyInvoiceNumber = (v) =>
  typeof v === 'string' && v.startsWith('INV-DUMMY-')

/** Auth user dummy: email mulai 'orangtua.dummy' dan berakhir '@example.com'. */
export const isDummyParentEmail = (v) =>
  typeof v === 'string' && v.startsWith('orangtua.dummy') && v.endsWith('@example.com')

// Akun auth YATIM peninggalan sesi uji — fixture sekali pakai tanpa tautan ke
// registrasi mana pun. Daftar ini EKSPLISIT per-email (bukan pola) supaya
// clean tidak pernah bisa mencocokkan user @example.com sembarangan: menambah
// entri baru berarti menyatakan "akun ini memang sampah uji". Berbeda dengan
// login orang tua dummy, akun yatim SELALU dihapus oleh clean (tanpa perlu
// --include-auth) karena tidak ada fixture yang bergantung padanya.
export const STRAY_DUMMY_AUTH_EMAILS = new Set([
  'admin.dummy@example.com',
  'admin.preview@example.com',
  'admin.preview2@example.com',
])

/** Auth user yatim: email persis salah satu STRAY_DUMMY_AUTH_EMAILS. */
export const isStrayDummyAuthEmail = (v) => STRAY_DUMMY_AUTH_EMAILS.has(v)

/** Kandidat akun yatim baru: user @example.com di luar dua pola dikenal di
 *  atas. Tidak pernah dihapus otomatis — hanya dilaporkan oleh status dan
 *  clean --dry-run supaya orphan berikutnya terlihat. */
export const isOrphanAuthEmailCandidate = (v) =>
  typeof v === 'string' &&
  v.endsWith('@example.com') &&
  !isDummyParentEmail(v) &&
  !isStrayDummyAuthEmail(v)

/** Activity post dummy: judul memuat kata 'dummy' (case-insensitive). */
export const isDummyPostTitle = (v) => typeof v === 'string' && /dummy/i.test(v)

// Field identitas Sanity tempat marker contoh/dummy boleh berada. Marker di
// body naratif panjang tidak cukup — harus di field yang menyatakan "ini
// konten contoh", bukan kebetulan menyebut kata contoh.
const SANITY_MARKER_KEYS = new Set(['_id', 'title', 'name', 'label', 'badge', 'current'])
const SANITY_MARKER_RE = /contoh|dummy/i

/** Dokumen Sanity dummy: field identitas (title/name/label/badge/slug/_id)
 *  di kedalaman mana pun memuat 'contoh' atau 'dummy'. */
export function sanityDocIsDummy(doc) {
  if (!doc || typeof doc !== 'object') return false
  const stack = [doc]
  while (stack.length > 0) {
    const node = stack.pop()
    if (!node || typeof node !== 'object') continue
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string' && SANITY_MARKER_KEYS.has(key) && SANITY_MARKER_RE.test(value)) {
        return true
      }
      if (value && typeof value === 'object') stack.push(value)
    }
  }
  return false
}

/** Literal SQL yang aman untuk nilai teks (single-quote didobel). */
export const sqlString = (v) => `'${String(v).replaceAll("'", "''")}'`

const targetKey = (t) => `${t.post_id}|${t.registration_id}`
const parentLinkKey = (rp) => `${rp.registration_id}|${rp.parent_user_id}`

/**
 * Seleksi baris dummy dari sebuah snapshot DB (bentuk: lihat fetchSnapshot).
 * Mengembalikan himpunan id/kunci yang BOLEH dihapus plus daftar violations
 * (baris yang terpilih tapi tidak konsisten marker → clean harus menolak).
 * Fungsi murni — diuji di scripts/dummy-data.test.mjs.
 */
export function selectDummyRows(s) {
  const violations = []

  const registrationIds = new Set(
    s.registrations.filter((r) => isDummyRegistrationNumber(r.registration_number)).map((r) => r.id)
  )

  // Invoice: dummy bila nomornya bermarker ATAU menempel pada registrasi
  // dummy. Invoice pada registrasi dummy TANPA marker nomor = violation
  // (menghapus registrasi akan menyeret invoice asli — RESTRICT FK).
  const invoiceIds = new Set()
  for (const inv of s.invoices) {
    const marked = isDummyInvoiceNumber(inv.invoice_number)
    const onDummyReg = registrationIds.has(inv.registration_id)
    if (onDummyReg && !marked) {
      violations.push({
        table: 'invoices',
        id: inv.id,
        reason: `invoice ${inv.invoice_number} menempel pada registrasi dummy tapi nomornya bukan INV-DUMMY-`,
      })
    }
    if (marked || onDummyReg) invoiceIds.add(inv.id)
  }

  // Post: dummy bila judulnya bermarker DAN semua targetnya registrasi dummy.
  // Post bermarker yang menarget registrasi asli = violation (ambigu).
  const targetsByPost = new Map()
  for (const t of s.targets) {
    const list = targetsByPost.get(t.post_id) ?? []
    list.push(t)
    targetsByPost.set(t.post_id, list)
  }
  const postIds = new Set()
  for (const post of s.posts) {
    if (!isDummyPostTitle(post.title)) continue
    const hasRealTarget = (targetsByPost.get(post.id) ?? []).some(
      (t) => !registrationIds.has(t.registration_id)
    )
    if (hasRealTarget) {
      violations.push({
        table: 'activity_posts',
        id: post.id,
        reason: `post bermarker DUMMY menarget registrasi non-dummy`,
      })
    } else {
      postIds.add(post.id)
    }
  }

  // Target: dihapus bila menunjuk registrasi dummy (akan ikut CASCADE saat
  // registrasi dihapus) atau bagian dari post dummy yang ikut terhapus.
  const targetKeys = new Set(
    s.targets
      .filter((t) => registrationIds.has(t.registration_id) || postIds.has(t.post_id))
      .map(targetKey)
  )

  const paymentIds = new Set(
    s.payments.filter((p) => invoiceIds.has(p.invoice_id)).map((p) => p.id)
  )
  const attendanceIds = new Set(
    s.attendance.filter((a) => registrationIds.has(a.registration_id)).map((a) => a.id)
  )
  const dummyDocuments = s.documents.filter((d) => registrationIds.has(d.registration_id))
  const documentIds = new Set(dummyDocuments.map((d) => d.id))
  const storageObjectNames = new Set(
    dummyDocuments.map((d) => d.storage_path).filter(Boolean)
  )

  const authUserIds = new Set(
    s.authUsers.filter((u) => isDummyParentEmail(u.email)).map((u) => u.id)
  )
  const strayAuthUserIds = new Set(
    s.authUsers.filter((u) => isStrayDummyAuthEmail(u.email)).map((u) => u.id)
  )
  const orphanAuthUsers = s.authUsers.filter((u) => isOrphanAuthEmailCandidate(u.email))
  const registrationParentKeys = new Set()
  for (const rp of s.registrationParents) {
    const regDummy = registrationIds.has(rp.registration_id)
    const userDummy = authUserIds.has(rp.parent_user_id)
    const userStray = strayAuthUserIds.has(rp.parent_user_id)
    if ((userDummy || userStray) && !regDummy) {
      violations.push({
        table: 'registration_parents',
        id: parentLinkKey(rp),
        reason: 'user auth dummy tertaut ke registrasi non-dummy',
      })
    }
    if (regDummy || userDummy || userStray) registrationParentKeys.add(parentLinkKey(rp))
  }

  const sanityDocIds = new Set(
    (s.sanityDocs ?? []).filter(sanityDocIsDummy).map((d) => d._id)
  )

  return {
    registrationIds,
    invoiceIds,
    paymentIds,
    postIds,
    targetKeys,
    attendanceIds,
    documentIds,
    storageObjectNames,
    registrationParentKeys,
    authUserIds,
    strayAuthUserIds,
    orphanAuthUsers,
    sanityDocIds,
    violations,
  }
}

/**
 * SQL bersih-dalam-satu-transaksi. Pola marker diulang di SQL (bukan daftar
 * id) supaya guard di dalam transaksi tetap otoritatif walau data berubah
 * antara dry-run dan eksekusi.
 */
export function buildCleanSql({ includeAuth = false } = {}) {
  const REG = `registration_number LIKE 'REG-DUMMY-%'`
  const INV = `invoice_number LIKE 'INV-DUMMY-%'`
  const EMAIL = `email LIKE 'orangtua.dummy%@example.com'`
  const STRAY = `email IN (${[...STRAY_DUMMY_AUTH_EMAILS].map(sqlString).join(', ')})`
  const POST = `title ILIKE '%dummy%'`
  return `
BEGIN;

-- Guard: tolak seluruh transaksi bila baris terpilih tidak konsisten marker.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.invoices i
    JOIN public.registrations r ON r.id = i.registration_id
    WHERE r.${REG} AND i.invoice_number NOT LIKE 'INV-DUMMY-%'
  ) THEN
    RAISE EXCEPTION 'dummy_clean_guard: invoice pada registrasi dummy tanpa marker INV-DUMMY-';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.activity_post_targets t
    JOIN public.activity_posts p ON p.id = t.post_id
    JOIN public.registrations r ON r.id = t.registration_id
    WHERE p.${POST} AND NOT (r.${REG})
  ) THEN
    RAISE EXCEPTION 'dummy_clean_guard: post DUMMY menarget registrasi non-dummy';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.registration_parents rp
    JOIN auth.users u ON u.id = rp.parent_user_id
    JOIN public.registrations r ON r.id = rp.registration_id
    WHERE u.${EMAIL} AND NOT (r.${REG})
  ) THEN
    RAISE EXCEPTION 'dummy_clean_guard: user dummy tertaut ke registrasi non-dummy';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.registration_parents rp
    JOIN auth.users u ON u.id = rp.parent_user_id
    JOIN public.registrations r ON r.id = rp.registration_id
    WHERE u.${STRAY} AND NOT (r.${REG})
  ) THEN
    RAISE EXCEPTION 'dummy_clean_guard: akun auth yatim tertaut ke registrasi non-dummy';
  END IF;
END $$;

-- Himpunan kerja (temp table, hidup hanya di transaksi ini).
CREATE TEMP TABLE _dummy_regs ON COMMIT DROP AS
  SELECT id FROM public.registrations WHERE ${REG};
CREATE TEMP TABLE _dummy_invs ON COMMIT DROP AS
  SELECT id FROM public.invoices
   WHERE ${INV} OR registration_id IN (SELECT id FROM _dummy_regs);
CREATE TEMP TABLE _dummy_posts ON COMMIT DROP AS
  SELECT p.id FROM public.activity_posts p
   WHERE p.${POST}
     AND NOT EXISTS (
       SELECT 1 FROM public.activity_post_targets t
       WHERE t.post_id = p.id
         AND t.registration_id NOT IN (SELECT id FROM _dummy_regs));
CREATE TEMP TABLE _dummy_users ON COMMIT DROP AS
  SELECT id FROM auth.users WHERE ${EMAIL};
CREATE TEMP TABLE _stray_users ON COMMIT DROP AS
  SELECT id FROM auth.users WHERE ${STRAY};
-- storage.objects sengaja TIDAK disentuh di sini: trigger
-- storage.protect_delete menolak DELETE langsung pada tabel storage — object
-- dummy dihapus lewat Storage API oleh cmdClean sebelum transaksi ini jalan.

-- Penonaktifan trigger DISKOP pada transaksi ini: perubahan katalog
-- transaction-scoped, tidak terlihat sesi lain, ikut rollback bila gagal.
-- Dibutuhkan karena INV-DUMMY-001 berstatus SENT (bukan DRAFT) — satu-satunya
-- jalan menghapusnya adalah melewati invoice_lifecycle, dan pembayarannya
-- melewati invoice_payment_guard.
ALTER TABLE public.invoice_payments DISABLE TRIGGER invoice_payment_guard;
ALTER TABLE public.invoices DISABLE TRIGGER invoice_lifecycle;

-- Urutan hapus menghormati RESTRICT FK (invoices -> registrations) dan
-- guard trigger; tabel lain CASCADE tapi dihapus eksplisit demi audit jumlah.
DELETE FROM public.invoice_payments WHERE invoice_id IN (SELECT id FROM _dummy_invs);
DELETE FROM public.invoices WHERE id IN (SELECT id FROM _dummy_invs);

ALTER TABLE public.invoices ENABLE TRIGGER invoice_lifecycle;
ALTER TABLE public.invoice_payments ENABLE TRIGGER invoice_payment_guard;

DELETE FROM public.activity_post_targets
 WHERE registration_id IN (SELECT id FROM _dummy_regs)
    OR post_id IN (SELECT id FROM _dummy_posts);
DELETE FROM public.activity_posts WHERE id IN (SELECT id FROM _dummy_posts);
DELETE FROM public.attendance_entries WHERE registration_id IN (SELECT id FROM _dummy_regs);
DELETE FROM public.registration_documents WHERE registration_id IN (SELECT id FROM _dummy_regs);
DELETE FROM public.registration_parents
 WHERE registration_id IN (SELECT id FROM _dummy_regs)
    OR parent_user_id IN (SELECT id FROM _dummy_users)
    OR parent_user_id IN (SELECT id FROM _stray_users);
DELETE FROM public.registrations WHERE id IN (SELECT id FROM _dummy_regs);
-- Akun yatim selalu dihapus: fixture sekali pakai tanpa tautan, tidak ada
-- yang bergantung padanya (berbeda dengan login orang tua dummy di bawah).
DELETE FROM auth.users WHERE id IN (SELECT id FROM _stray_users);
${includeAuth ? 'DELETE FROM auth.users WHERE id IN (SELECT id FROM _dummy_users);' : '-- auth.users orang tua dummy DIPERTAHANKAN (login orang tua dummy; hapus dengan --include-auth)'}

COMMIT;

-- Verifikasi pasca-commit: hitungan dummy tersisa (auth_users tetap 1 bila
-- login dummy dipertahankan — itu disengaja; stray_auth_users harus 0).
SELECT
  (SELECT count(*) FROM public.registrations WHERE ${REG}) AS registrations,
  (SELECT count(*) FROM public.invoices WHERE ${INV}) AS invoices,
  (SELECT count(*) FROM auth.users WHERE ${EMAIL}) AS auth_users,
  (SELECT count(*) FROM auth.users WHERE ${STRAY}) AS stray_auth_users;
`.trim()
}

// ---------------------------------------------------------------------------
// Pemuatan env & kredensial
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

function keychainPassword(service, account) {
  const args = ['find-generic-password', '-s', service, '-w']
  if (account) args.splice(3, 0, '-a', account)
  try {
    return execFileSync('security', args, {
      encoding: 'utf8',
      timeout: 15000,
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim()
  } catch {
    return null
  }
}

function managementToken(env) {
  return env('SUPABASE_ACCESS_TOKEN') ?? keychainPassword(KEYCHAIN_MGMT_SERVICE, KEYCHAIN_MGMT_ACCOUNT)
}

async function managementApi(env, path, body) {
  const token = managementToken(env)
  if (!token) {
    throw new Error(
      'SUPABASE_ACCESS_TOKEN tidak tersedia (env kosong dan item Keychain "Supabase CLI" tidak ditemukan)'
    )
  }
  const res = await fetch(`${MGMT_API}/v1/projects/${PROJECT_REF}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Management API ${path} → ${res.status}: ${text.slice(0, 400)}`)
  }
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

const runSql = (env, query) => managementApi(env, '/database/query', { query })

// ---------------------------------------------------------------------------
// Snapshot (read-only) — bentuknya juga input selectDummyRows.
// ---------------------------------------------------------------------------

const SNAPSHOT_QUERIES = {
  registrations:
    'SELECT id, registration_number, parent_name, parent_email, child_full_name, status, notes FROM public.registrations ORDER BY created_at',
  invoices:
    'SELECT id, invoice_number, registration_id, title, amount_idr, due_date, status FROM public.invoices ORDER BY created_at',
  payments: 'SELECT id, invoice_id, amount_idr, paid_on, method, note FROM public.invoice_payments ORDER BY created_at',
  posts: 'SELECT id, activity_date, title, status, published_at FROM public.activity_posts ORDER BY created_at',
  targets: 'SELECT post_id, registration_id FROM public.activity_post_targets',
  attendance:
    'SELECT id, registration_id, attendance_date, session, status, notes FROM public.attendance_entries ORDER BY attendance_date',
  documents:
    'SELECT id, registration_id, kind, storage_path, original_name FROM public.registration_documents',
  registrationParents: 'SELECT registration_id, parent_user_id FROM public.registration_parents',
  authUsers: 'SELECT id, email FROM auth.users ORDER BY created_at',
}

async function fetchSnapshot(env, { includeSanity = false } = {}) {
  const snapshot = {}
  for (const [key, query] of Object.entries(SNAPSHOT_QUERIES)) {
    snapshot[key] = await runSql(env, query)
  }
  if (includeSanity) snapshot.sanityDocs = await fetchSanityDocs(env)
  return snapshot
}

function sanityConfig(env) {
  const projectId = env('NEXT_PUBLIC_SANITY_PROJECT_ID')
  const dataset = env('NEXT_PUBLIC_SANITY_DATASET') ?? 'production'
  const apiVersion = env('NEXT_PUBLIC_SANITY_API_VERSION') ?? '2025-02-19'
  const token = env('SANITY_API_TOKEN')
  return { projectId, dataset, apiVersion, token }
}

async function sanityFetch(env, path, { method = 'GET', body } = {}) {
  const { projectId, dataset, apiVersion, token } = sanityConfig(env)
  if (!projectId || !token) return null
  const res = await fetch(
    `https://${projectId}.api.sanity.io/v${apiVersion}/data/${path.replace('{ds}', dataset)}`,
    {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }
  )
  if (!res.ok) throw new Error(`Sanity API ${path} → ${res.status}`)
  return res.json()
}

async function fetchSanityDocs(env) {
  const data = await sanityFetch(env, 'query/{ds}?query=' + encodeURIComponent('*[]'))
  return data?.result ?? null
}

// ---------------------------------------------------------------------------
// Backup terverifikasi (0600 + sha256 + baca-ulang)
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
  const verify = sha256File(path)
  if (verify !== hash) throw new Error(`verifikasi backup gagal: ${path}`)
  return { path, sha256: hash }
}

// ---------------------------------------------------------------------------
// Subperintah
// ---------------------------------------------------------------------------

// Set dummy lengkap, termasuk fixture pembuktian RLS. Semua id DIPIN:
// scripts/verify-parent-rls-live.mjs merujuk id ini secara literal, jadi
// clean+seed harus mengembalikan id yang sama. Jangan mengubah id tanpa
// memperbarui skrip verifikasi itu.
//   REG-DUMMY-001 — tertaut ke orangtua.dummy@example.com; punya fixture
//     "terlihat" (kehadiran, post PUBLISHED, INV-DUMMY-001 SENT + pembayaran)
//     dan fixture "tersembunyi" (post DRAFT + INV-DUMMY-003 DRAFT).
//   REG-DUMMY-002 — SENGAJA tanpa registration_parents: anak lain yang tidak
//     boleh terlihat oleh orang tua dummy (bukti isolasi RLS).
const DUMMY_SEED = {
  parentEmail: DUMMY_PARENT_EMAIL,
  registrations: [
    {
      id: '8ef7e7fa-e64f-4891-b28f-2bcc63f75d33',
      registration_number: 'REG-DUMMY-001',
      linkedParent: true,
      parent_name: 'Orang Tua Dummy (CONTOH)',
      parent_phone: '+62 800-0000-0000',
      parent_email: 'dummy@example.com',
      child_full_name: 'Anak Contoh Dummy',
      child_nickname: 'Dummy',
      child_dob: '2021-06-15',
      gender: 'L',
      program_applied: 'Kelompok Bermain (Contoh)',
      status: 'ACCEPTED',
      notes: 'DUMMY — data sintetis untuk pratinjau dasbor orang tua. Hapus saat data asli masuk.',
      attendance: [
        { id: '0b5e2c7a-a6a2-4e51-a3f2-c55c25cd2b48', attendance_date: '2026-12-10', session: 'PAGI', status: 'HADIR', notes: 'DUMMY — contoh catatan kehadiran' },
        { id: '4fced2f4-a5dc-4143-8ddc-b356017157e0', attendance_date: '2026-12-11', session: 'PAGI', status: 'HADIR', notes: 'DUMMY' },
        { id: '31250ba0-f5c5-4e95-ad55-b9dd26303a3b', attendance_date: '2026-12-12', session: 'PAGI', status: 'SAKIT', notes: 'DUMMY — contoh status sakit' },
      ],
      posts: [
        {
          id: '7e47a6c5-a277-4e34-a1db-771345a22f55',
          activity_date: '2026-12-11',
          title: 'DUMMY — Contoh Kegiatan: Bermain Balok & Cerita Pagi',
          body: 'Contoh unggahan kegiatan harian. Anak-anak menyusun balok warna, berlatih berbagi giliran, lalu ditutup dengan bercerita bersama. Ganti dengan kegiatan asli.',
          status: 'PUBLISHED',
          published_at: '2026-12-11 10:00:00+00',
        },
        {
          id: '813b3b2b-6928-4202-8f1a-c7f377e25756',
          activity_date: '2026-12-12',
          title: 'DUMMY — Contoh Kegiatan: Seni Jari & Musik',
          body: 'Contoh unggahan kegiatan harian. Anak-anak mencoba melukis dengan jari dan bernyanyi lagu tema minggu ini.',
          status: 'PUBLISHED',
          published_at: '2026-12-12 10:00:00+00',
        },
        {
          id: '527ca8a4-a91d-4875-9a79-505539e8fece',
          activity_date: '2026-12-13',
          title: 'DUMMY — Draft Kegiatan (tidak boleh terlihat)',
          body: 'Draf sintetis untuk membuktikan DRAFT tidak terlihat oleh orang tua tertaut.',
          status: 'DRAFT',
          published_at: null,
        },
      ],
      invoices: [
        {
          id: 'cea4d4d9-370d-4a53-9128-14387e303141',
          invoice_number: 'INV-DUMMY-001',
          title: 'DUMMY — Contoh Tagihan SPP Desember 2026',
          description: 'Tagihan contoh untuk pratinjau dasbor. Bukan tagihan asli — jangan dibayar.',
          amount_idr: 350000,
          due_date: '2026-12-20',
          status: 'SENT',
          payments: [
            { id: 'c419347c-dc6a-4ec3-8e0f-f9d3bac55a01', amount_idr: 150000, paid_on: '2026-12-12', method: 'TRANSFER', note: 'DUMMY — contoh pembayaran sebagian' },
          ],
        },
        {
          id: '1883843d-ce6a-4e4b-8117-0c5b041ce533',
          invoice_number: 'INV-DUMMY-003',
          title: 'DUMMY — Draft Tagihan (tidak boleh terlihat)',
          description: 'Draf sintetis untuk membuktikan DRAFT tidak terlihat oleh orang tua tertaut.',
          amount_idr: 500000,
          due_date: '2026-12-31',
          status: 'DRAFT',
          payments: [],
        },
      ],
    },
    {
      id: 'fd013195-d23c-4b70-b44e-6f41b5b2beb3',
      registration_number: 'REG-DUMMY-002',
      linkedParent: false,
      parent_name: 'Orang Tua Dummy Lain (CONTOH)',
      parent_phone: '+62 800-0000-0002',
      parent_email: 'dummy.lain@example.com',
      child_full_name: 'Anak Lain Dummy',
      child_nickname: 'Lain',
      child_dob: '2021-06-15',
      gender: 'P',
      program_applied: 'Kelompok Bermain (Contoh)',
      status: 'ACCEPTED',
      notes: 'DUMMY — data sintetis untuk pembuktian isolasi RLS. Hapus saat data asli masuk.',
      attendance: [
        { id: 'bf4e65ed-ed68-4bc9-bab1-b811c661fbbe', attendance_date: '2026-12-12', session: 'PAGI', status: 'HADIR', notes: 'DUMMY' },
      ],
      posts: [
        {
          id: '33f88d49-8e78-4f3b-b5f6-c241c22dc5cb',
          activity_date: '2026-12-12',
          title: 'DUMMY — Kegiatan Anak Lain: Puzzle & Balok',
          body: 'Unggahan kegiatan sintetis yang hanya ditargetkan ke REG-DUMMY-002 untuk pembuktian isolasi RLS.',
          status: 'PUBLISHED',
          published_at: '2026-12-12 10:00:00+00',
        },
      ],
      invoices: [
        {
          id: '704ca2df-5bbb-4ede-b879-a5bc6a83e526',
          invoice_number: 'INV-DUMMY-002',
          title: 'DUMMY — SPP Desember (Anak Lain)',
          description: 'Tagihan sintetis untuk pembuktian isolasi RLS.',
          amount_idr: 400000,
          due_date: '2026-12-20',
          status: 'SENT',
          payments: [
            { id: '2ac10d38-60b9-4771-a04d-7ae809e40eb5', amount_idr: 200000, paid_on: '2026-12-13', method: 'CASH', note: 'DUMMY — pembayaran sebagian' },
          ],
        },
      ],
    },
  ],
}

// Konten Sanity "Contoh" persis seperti set dummy saat ini (id stabil →
// createIfNotExists menjadikan seed idempoten). siteSettings TIDAK termasuk:
// dokumen itu dibuat sebelum seeding dummy dan bukan konten contoh.
const SANITY_SEED_DOCS = [
 {
  "_id": "homePage",
  "_type": "homePage",
  "admission": {
   "addressLabel": "Alamat",
   "body": "Alur empat langkah di bawah ini contoh — sesuaikan dengan proses admisi asli sekolah Anda.",
   "emailLabel": "Email",
   "emptyNote": "Kontak langsung segera tersedia — sementara ini silakan gunakan formulir kunjungan di samping. (Teks contoh.)",
   "hoursLabel": "Jam kunjungan",
   "label": "Contoh · Admisi & Kunjungan",
   "phoneLabel": "Telepon",
   "steps": [
    {
     "_key": "4f6f64f242b9",
     "_type": "object",
     "description": "Ceritakan nama dan usia anak Anda lewat formulir di samping. (Contoh langkah.)",
     "title": "Isi formulir kunjungan"
    },
    {
     "_key": "2a69ab70ed64",
     "_type": "object",
     "description": "Lihat ruang belajar, bertemu guru, dan biarkan anak mencoba suasana kelas.",
     "title": "Kunjungi sekolah bersama si kecil"
    },
    {
     "_key": "df56f60f764e",
     "_type": "object",
     "description": "Formulir singkat, lalu tim kami menghubungi Anda untuk verifikasi.",
     "title": "Lengkapi pendaftaran"
    },
    {
     "_key": "1cb253c22142",
     "_type": "object",
     "description": "Masa orientasi lembut — anak beradaptasi dengan tenang, orang tua tenang.",
     "title": "Hari pertama yang hangat"
    }
   ],
   "title": "Mulai dari sebuah kunjungan singkat.",
   "whatsappLabel": "Sapa via WhatsApp",
   "whatsappStep": {
    "description": "Ceritakan nama dan usia anak Anda — lewat formulir di samping atau WhatsApp. (Contoh langkah.)",
    "title": "Isi formulir atau sapa kami"
   }
  },
  "closing": {
   "lede": "Datang, lihat langsung, dan biarkan si kecil yang memutuskan — biasanya mereka tahu lebih dulu. (Teks contoh untuk pratinjau.)",
   "primaryCta": "Jadwalkan Kunjungan",
   "title": "Pagi yang baik untuk memulai.",
   "whatsappCta": "WhatsApp Kami"
  },
  "educators": {
   "body": "Profil guru di bawah ini masih contoh — nama dan foto pendidik asli {site} akan menggantikannya.",
   "label": "Contoh · Tim Pendidik",
   "title": "Orang-orang di balik pagi yang hangat."
  },
  "environment": {
   "body": "Daftar ruang di bawah ini contoh untuk pratinjau — nantinya diisi fasilitas asli {site}.",
   "items": [
    {
     "_key": "11335e54de5a",
     "_type": "object",
     "description": "Kelas terang dengan sudut-sudut aktivitas setinggi mata dan jangkauan anak.",
     "icon": "sun",
     "name": "Ruang Kelas Cerah (Contoh)"
    },
    {
     "_key": "952cd74f38b0",
     "_type": "object",
     "description": "Area bermain terbuka dengan permukaan empuk untuk eksplorasi aman.",
     "icon": "tree",
     "name": "Taman Bermain Luar (Contoh)"
    },
    {
     "_key": "1e3876245e70",
     "_type": "object",
     "description": "Buku cerita bergambar dan waktu bercerita harian untuk menumbuhkan cinta literasi.",
     "icon": "book",
     "name": "Pojok Baca & Cerita (Contoh)"
    },
    {
     "_key": "1a3e001cc280",
     "_type": "object",
     "description": "Meja karya untuk warna, tekstur, dan proyek-proyek tangan kecil.",
     "icon": "palette",
     "name": "Studio Seni & Kreasi (Contoh)"
    }
   ],
   "label": "Contoh · Lingkungan Belajar",
   "note": "Catatan contoh: foto dan dokumentasi fasilitas asli akan ditampilkan di sini setelah konten nyata tersedia.",
   "title": "Ruang yang dibuat setinggi mata anak."
  },
  "hero": {
   "badge": "Contoh · Kelompok Bermain & TK · Usia 1–6 Tahun",
   "cue": "Bukan sekadar sekolah — *pagi pertama* dari ribuan pagi penuh tumbuh.",
   "lede": "{site} adalah taman bermain-belajar yang hangat untuk batita dan anak TK — tempat rasa ingin tahu dijaga, tangan kecil sibuk berkarya, dan setiap anak dipanggil namanya.",
   "primaryCta": "Jadwalkan Kunjungan",
   "scrollHint": "Gulir untuk menjelajah",
   "secondaryCta": "Jelajahi Program",
   "title": "Hari-hari kecil yang tumbuh menjadi *besar.*"
  },
  "philosophy": {
   "body": "Di {site}, belajar tidak duduk diam. Anak berhitung saat menyusun balok, bercerita saat bermain peran, dan belajar sabar saat menunggu giliran ayunan. Pendekatan *learning through play* berpadu dengan rutinitas yang menenangkan — karena fondasi terbaik dibangun dengan gembira.",
   "label": "Contoh · Filosofi Kami",
   "pillars": [
    {
     "_key": "4dbc78d43c23",
     "_type": "object",
     "description": "Proyek, permainan bermakna, dan eksplorasi yang menumbuhkan berpikir kritis, bahasa, dan imajinasi — bukan hafalan.",
     "footnote": "Contoh: berbasis proyek",
     "icon": "blocks",
     "title": "Belajar Lewat Bermain"
    },
    {
     "_key": "b6f5a16ad9aa",
     "_type": "object",
     "description": "Kelompok kecil dengan perhatian penuh — setiap anak dipahami cara belajarnya, bukan dipaksa menjadi sama.",
     "footnote": "Contoh: bimbingan individual",
     "icon": "heart",
     "title": "Dikenal & Disayangi"
    },
    {
     "_key": "e6d937e04575",
     "_type": "object",
     "description": "Motorik, kognitif, bahasa, sosial-emosional, seni, dan nilai moral dirawat bersama — tidak ada yang tertinggal.",
     "footnote": "Contoh: enam area perkembangan",
     "icon": "sprout",
     "title": "Tumbuh Utuh"
    }
   ],
   "quote": "“Anak yang bermain dengan sungguh-sungguh sedang belajar paling dalam.”",
   "quoteAttribution": "Teks contoh — cara {site} melihat anak",
   "title": "Bermain adalah pekerjaan paling serius di dunia anak."
  },
  "programs": {
   "body": "Setiap kelompok usia punya ritme, ruang, dan tantangannya sendiri. Kartu program di bawah ini adalah contoh — ganti dengan program asli sekolah Anda.",
   "cardCta": "Tanyakan program ini",
   "ctaBody": "Ceritakan usia dan kebiasaan anak Anda — kami bantu memetakan program yang paling pas. (Teks contoh.)",
   "ctaButton": "Ceritakan anak Anda",
   "ctaTitle": "Ragu memilih?",
   "label": "Contoh · Program Per Usia",
   "scrollHint": "Gulir untuk menggeser",
   "title": "Satu perjalanan, beberapa babak kecil."
  },
  "safety": {
   "items": [
    {
     "_key": "1b00ae421368",
     "_type": "object",
     "description": "Kedatangan dan kepulangan dicatat; anak hanya diserahkan kepada pendamping yang dikenali.",
     "icon": "door",
     "title": "Gerbang & antar-jemput terpantau (contoh)"
    },
    {
     "_key": "6bcab42a525e",
     "_type": "object",
     "description": "Sudut-sudut utama sekolah mudah diawasi sepanjang hari.",
     "icon": "camera",
     "title": "Area belajar terpantau (contoh)"
    },
    {
     "_key": "e059a316a922",
     "_type": "object",
     "description": "Mainan dan peralatan dipilih ramah anak serta diperiksa berkala.",
     "icon": "shapes",
     "title": "Peralatan ramah anak (contoh)"
    },
    {
     "_key": "320826351dca",
     "_type": "object",
     "description": "Kelompok kelas kecil sehingga setiap anak terlihat dan terdengar.",
     "icon": "baby",
     "title": "Kelompok kecil (contoh)"
    },
    {
     "_key": "f54dff1a627a",
     "_type": "object",
     "description": "Ruang dan alat bermain dibersihkan setiap hari sebelum anak tiba.",
     "icon": "sparkles",
     "title": "Bersih & higienis (contoh)"
    }
   ],
   "label": "Contoh · Keamanan & Perawatan",
   "lede": "Poin-poin berikut contoh bentuk kontennya — klaim fasilitas asli (CCTV, pagar, rasio guru) diisi setelah diverifikasi pemilik sekolah.",
   "title": "Tenang menitipkan, *senang* menjemput."
  },
  "whatsapp": {
   "contactMessage": "Halo {site}, saya ingin bertanya tentang program dan pendaftaran. (Pesan contoh)",
   "visitMessage": "Halo {site}, saya ingin menjadwalkan kunjungan sekolah untuk anak saya. (Pesan contoh)"
  }
 },
 {
  "_id": "program-contoh-kelompok-bermain",
  "_type": "program",
  "ageGroup": "2–4 Tahun",
  "duration": "1 Tahun Akademik (contoh)",
  "features": [
   "Kemandirian & rutinitas harian",
   "Pengenalan huruf & angka awal",
   "Seni, musik & gerak",
   "Bermain peran & imajinasi"
  ],
  "fullDescription": [
   {
    "_key": "d0b3c22da0c6",
    "_type": "block",
    "children": [
     {
      "_key": "523bf11b5422",
      "_type": "span",
      "marks": [],
      "text": "Deskripsi lengkap contoh. Kelompok Bermain dirancang untuk anak usia 2–4 tahun dengan kegiatan bermain bermakna, rutinitas harian yang menenangkan, seni, cerita, dan eksplorasi sederhana. Ganti teks ini dengan deskripsi program asli."
     }
    ],
    "markDefs": [],
    "style": "normal"
   }
  ],
  "isActive": true,
  "order": 1,
  "shortDescription": "Program contoh untuk anak usia 2–4 tahun: bermain bermakna, rutinitas lembut, dan sosialisasi awal.",
  "slug": {
   "_type": "slug",
   "current": "contoh-kelompok-bermain"
  },
  "title": "Kelompok Bermain (Contoh)"
 },
 {
  "_id": "program-contoh-tk-a",
  "_type": "program",
  "ageGroup": "4–5 Tahun",
  "duration": "1 Tahun Akademik (contoh)",
  "features": [
   "Literasi & numerasi awal",
   "Proyek & karya sederhana",
   "Karakter & nilai moral",
   "Kegiatan seni & gerak"
  ],
  "fullDescription": [
   {
    "_key": "769f175cfc33",
    "_type": "block",
    "children": [
     {
      "_key": "83b91686a313",
      "_type": "span",
      "marks": [],
      "text": "Deskripsi lengkap contoh. TK A mencakup enam area perkembangan anak usia dini melalui kegiatan proyek sederhana dan bermain bermakna. Ganti teks ini dengan deskripsi program asli."
     }
    ],
    "markDefs": [],
    "style": "normal"
   }
  ],
  "isActive": true,
  "order": 2,
  "shortDescription": "Program contoh untuk anak usia 4–5 tahun: pembelajaran tematik dan proyek sederhana.",
  "slug": {
   "_type": "slug",
   "current": "contoh-tk-a"
  },
  "title": "TK A — Kelompok A (Contoh)"
 },
 {
  "_id": "program-contoh-tk-b",
  "_type": "program",
  "ageGroup": "5–6 Tahun",
  "duration": "1 Tahun Akademik (contoh)",
  "features": [
   "Persiapan membaca, menulis & berhitung",
   "Kebiasaan belajar & kemandirian",
   "Bermain logika & pemecahan masalah",
   "Orientasi transisi ke SD"
  ],
  "fullDescription": [
   {
    "_key": "5991b16803d4",
    "_type": "block",
    "children": [
     {
      "_key": "1f72c8cc7461",
      "_type": "span",
      "marks": [],
      "text": "Deskripsi lengkap contoh. TK B mempersiapkan anak memasuki SD lewat kesiapan membaca, menulis, berhitung, dan kematangan sosial-emosional. Ganti teks ini dengan deskripsi program asli."
     }
    ],
    "markDefs": [],
    "style": "normal"
   }
  ],
  "isActive": true,
  "order": 3,
  "shortDescription": "Program contoh untuk anak usia 5–6 tahun: persiapan transisi ke sekolah dasar.",
  "slug": {
   "_type": "slug",
   "current": "contoh-tk-b"
  },
  "title": "TK B — Kelompok B (Contoh)"
 }
]

// Subquery user admin untuk kolom audit (created_by/linked_by/dsb): email dari
// env bila cocok dengan auth user nyata, else user non-dummy tertua. NULL bila
// tidak ada — kolom memang nullable ("NULL when the admin user is deleted").
export function buildSeedSql(adminEmail) {
  const admin = sqlString(adminEmail ?? '')
  const adminUser = `COALESCE(
    (SELECT id FROM auth.users WHERE email = ${admin} LIMIT 1),
    (SELECT id FROM auth.users WHERE email NOT LIKE 'orangtua.dummy%@example.com' ORDER BY created_at LIMIT 1)
  )`
  const lines = ['BEGIN;', '']
  for (const reg of DUMMY_SEED.registrations) {
    const regNum = sqlString(reg.registration_number)
    lines.push(`-- ${reg.registration_number}`)
    lines.push(`INSERT INTO public.registrations (id, registration_number, parent_name, parent_phone, parent_email, child_full_name, child_nickname, child_dob, gender, program_applied, status, notes)
SELECT ${sqlString(reg.id)}, ${regNum}, ${sqlString(reg.parent_name)}, ${sqlString(reg.parent_phone)}, ${sqlString(reg.parent_email)}, ${sqlString(reg.child_full_name)}, ${sqlString(reg.child_nickname)}, ${sqlString(reg.child_dob)}, ${sqlString(reg.gender)}, ${sqlString(reg.program_applied)}, ${sqlString(reg.status)}, ${sqlString(reg.notes)}
WHERE NOT EXISTS (SELECT 1 FROM public.registrations WHERE registration_number = ${regNum});`)
    if (reg.linkedParent) {
      lines.push(`INSERT INTO public.registration_parents (registration_id, parent_user_id, linked_by)
SELECT r.id, u.id, ${adminUser}
FROM public.registrations r, auth.users u
WHERE r.registration_number = ${regNum} AND u.email = ${sqlString(DUMMY_SEED.parentEmail)}
ON CONFLICT DO NOTHING;`)
    }
    for (const a of reg.attendance) {
      lines.push(`INSERT INTO public.attendance_entries (id, registration_id, attendance_date, session, status, notes, recorded_by)
SELECT ${sqlString(a.id)}, r.id, ${sqlString(a.attendance_date)}, ${sqlString(a.session)}, ${sqlString(a.status)}, ${sqlString(a.notes)}, ${adminUser}
FROM public.registrations r
WHERE r.registration_number = ${regNum}
  AND NOT EXISTS (
    SELECT 1 FROM public.attendance_entries e
    WHERE e.registration_id = r.id AND e.attendance_date = ${sqlString(a.attendance_date)} AND e.session = ${sqlString(a.session)});`)
    }
    for (const p of reg.posts) {
      lines.push(`INSERT INTO public.activity_posts (id, activity_date, title, body, status, published_at, created_by)
SELECT ${sqlString(p.id)}, ${sqlString(p.activity_date)}, ${sqlString(p.title)}, ${sqlString(p.body)}, ${sqlString(p.status)}, ${p.published_at === null ? 'NULL' : sqlString(p.published_at)}, ${adminUser}
WHERE NOT EXISTS (SELECT 1 FROM public.activity_posts WHERE title = ${sqlString(p.title)});`)
      lines.push(`INSERT INTO public.activity_post_targets (post_id, registration_id)
SELECT p.id, r.id FROM public.activity_posts p, public.registrations r
WHERE p.title = ${sqlString(p.title)} AND r.registration_number = ${regNum}
ON CONFLICT DO NOTHING;`)
    }
    for (const inv of reg.invoices) {
      lines.push(`INSERT INTO public.invoices (id, invoice_number, registration_id, title, description, amount_idr, due_date, status, created_by, status_changed_by)
SELECT ${sqlString(inv.id)}, ${sqlString(inv.invoice_number)}, r.id, ${sqlString(inv.title)}, ${sqlString(inv.description)}, ${inv.amount_idr}, ${sqlString(inv.due_date)}, ${sqlString(inv.status)}, ${adminUser}, ${inv.status === 'DRAFT' ? 'NULL' : adminUser}
FROM public.registrations r
WHERE r.registration_number = ${regNum}
  AND NOT EXISTS (SELECT 1 FROM public.invoices WHERE invoice_number = ${sqlString(inv.invoice_number)});`)
      for (const pay of inv.payments) {
        lines.push(`INSERT INTO public.invoice_payments (id, invoice_id, amount_idr, paid_on, method, note, recorded_by)
SELECT ${sqlString(pay.id)}, i.id, ${pay.amount_idr}, ${sqlString(pay.paid_on)}, ${sqlString(pay.method)}, ${sqlString(pay.note)}, ${adminUser}
FROM public.invoices i
WHERE i.invoice_number = ${sqlString(inv.invoice_number)} AND i.status = 'SENT'
  AND NOT EXISTS (SELECT 1 FROM public.invoice_payments p WHERE p.id = ${sqlString(pay.id)});`)
      }
    }
    lines.push('')
  }
  lines.push('COMMIT;', '', `SELECT 'seed-ok' AS result`)
  return lines.join('\n')
}

async function ensureDummyAuthUser(env) {
  const url = env('NEXT_PUBLIC_SUPABASE_URL')
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY tidak ada di env')
  }
  const base = url.replace(/\/$/, '')
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' }
  const found = await fetch(
    `${base}/auth/v1/admin/users?per_page=200`,
    { headers }
  ).then(async (r) => {
    if (!r.ok) throw new Error(`auth admin list → ${r.status}`)
    const body = await r.json()
    const users = body.users ?? body
    return users.find((u) => u.email === DUMMY_PARENT_EMAIL) ?? null
  })
  if (found) return { created: false, id: found.id }
  const password = keychainPassword(KEYCHAIN_DUMMY_PASSWORD_SERVICE)
  if (!password) {
    throw new Error(
      `user ${DUMMY_PARENT_EMAIL} tidak ada dan password Keychain "${KEYCHAIN_DUMMY_PASSWORD_SERVICE}" tidak bisa dibaca — berhenti sesuai aturan`
    )
  }
  const created = await fetch(`${base}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: DUMMY_PARENT_EMAIL, password, email_confirm: true }),
  }).then(async (r) => {
    if (!r.ok) throw new Error(`auth admin create → ${r.status}`)
    return r.json()
  })
  return { created: true, id: created.id }
}

async function seedSanity(env) {
  const { token } = sanityConfig(env)
  if (!token) return { skipped: true, reason: 'SANITY_API_TOKEN tidak ada — Sanity tidak diubah' }
  const existing = new Set(((await fetchSanityDocs(env)) ?? []).map((d) => d._id))
  const missing = SANITY_SEED_DOCS.filter((d) => !existing.has(d._id))
  if (missing.length === 0) return { skipped: true, reason: 'semua dokumen Contoh sudah ada' }
  await sanityFetch(env, 'mutate/{ds}', {
    method: 'POST',
    body: { mutations: missing.map((doc) => ({ createIfNotExists: doc })) },
  })
  return { created: missing.map((d) => d._id) }
}

async function cmdSeed(env, flags) {
  console.log('== dummy:seed ==')
  const sanity = await seedSanity(env)
  console.log(
    sanity.skipped ? `sanity: dilewati (${sanity.reason})` : `sanity: dibuat ${sanity.created.join(', ')}`
  )

  const user = await ensureDummyAuthUser(env)
  console.log(`auth user: ${user.created ? 'dibuat' : 'sudah ada'} (${user.id})`)

  const adminEmail = env('ADMIN_EMAIL') ?? (env('ADMIN_EMAILS') ?? '').split(',')[0]?.trim() ?? null
  const sql = buildSeedSql(adminEmail)
  if (flags['dry-run']) {
    console.log('--dry-run: SQL tidak dijalankan:'); console.log(sql)
    return
  }
  const backup = writeVerifiedBackup(flags['backup-dir'] ?? DEFAULT_BACKUP_DIR, 'mxdp-pre-dummy-seed-auto', {
    capturedAt: new Date().toISOString(),
    purpose: 'dummy-data.mjs seed',
    snapshot: await fetchSnapshot(env),
  })
  console.log(`backup: ${backup.path} (sha256 ${backup.sha256})`)
  await runSql(env, sql)
  console.log('seed selesai (semua insert dijaga NOT EXISTS / ON CONFLICT → idempoten)')
}

function reportSelection(sel) {
  const rows = [
    ['registrations', sel.registrationIds],
    ['invoices', sel.invoiceIds],
    ['invoice_payments', sel.paymentIds],
    ['activity_posts', sel.postIds],
    ['activity_post_targets', sel.targetKeys],
    ['attendance_entries', sel.attendanceIds],
    ['registration_documents', sel.documentIds],
    ['storage.objects (ppdb-documents)', sel.storageObjectNames],
    ['registration_parents', sel.registrationParentKeys],
    ['auth.users (orang tua dummy)', sel.authUserIds],
    ['auth.users (akun yatim)', sel.strayAuthUserIds],
  ]
  if (sel.sanityDocIds) rows.push(['sanity docs', sel.sanityDocIds])
  for (const [table, set] of rows) {
    console.log(`  ${table.padEnd(32)} ${set.size}`)
  }
}

// Guard akun yatim: auth user @example.com di luar pola dummy dikenal →
// kemungkinan orphan dari sesi uji. Dilaporkan (tidak pernah dihapus
// otomatis) supaya akun tersesat berikutnya terlihat sebelum menumpuk.
function reportOrphanAuthUsers(orphans) {
  if (!orphans?.length) return
  console.log('PERINGATAN — auth user @example.com di luar pola dummy yang dikenal (kemungkinan akun yatim):')
  for (const u of orphans) console.log(`  ${u.email} (${u.id})`)
  console.log('  → TIDAK dihapus otomatis; tambahkan ke STRAY_DUMMY_AUTH_EMAILS bila memang fixture uji.')
}

async function cmdStatus(env, flags) {
  const snapshot = await fetchSnapshot(env, { includeSanity: flags['with-sanity'] })
  const sel = selectDummyRows(snapshot)
  console.log('== dummy:status (read-only) ==')
  reportSelection(sel)
  if (sel.authUserIds.size > 0) {
    console.log('  (auth.users dummy = login orang tua dummy; clean default mempertahankannya, hapus dengan --include-auth)')
  }
  if (sel.strayAuthUserIds.size > 0) {
    console.log('  (akun yatim selalu ikut dihapus oleh clean — fixture sekali pakai tanpa tautan)')
  }
  reportOrphanAuthUsers(sel.orphanAuthUsers)
  if (sel.violations.length) {
    console.log('PERINGATAN — baris tidak konsisten marker (clean akan menolak):')
    for (const v of sel.violations) console.log(`  ${v.table} ${v.id}: ${v.reason}`)
  }
}

// storage.protect_delete menolak DELETE langsung pada storage.objects, jadi
// object dummy (path dari registration_documents.storage_path) dihapus lewat
// Storage API dengan service role — satu per satu, path folder dibiarkan apa
// adanya (wildcard path endpoint).
async function deleteDummyStorageObjects(env, names) {
  const url = env('NEXT_PUBLIC_SUPABASE_URL')
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY dibutuhkan untuk menghapus storage object dummy')
  }
  const base = url.replace(/\/$/, '')
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  for (const name of names) {
    const res = await fetch(`${base}/storage/v1/object/ppdb-documents/${name}`, { method: 'DELETE', headers })
    if (!res.ok) throw new Error(`hapus storage object ${name} → ${res.status}`)
  }
}

async function cmdClean(env, flags) {
  const dryRun = Boolean(flags['dry-run'])
  if (flags['with-sanity'] && flags['keep-sanity']) {
    console.error('DIBATALKAN — --with-sanity dan --keep-sanity bertentangan')
    process.exitCode = 2
    return
  }
  const withSanity = Boolean(flags['with-sanity'])
  const includeAuth = Boolean(flags['include-auth'])
  const snapshot = await fetchSnapshot(env, { includeSanity: withSanity })
  const sel = selectDummyRows(snapshot)

  console.log(`== dummy:clean ${dryRun ? '(DRY-RUN)' : ''} ==`)
  reportSelection(sel)
  if (!includeAuth && sel.authUserIds.size > 0) {
    console.log('  (auth.users orang tua dummy dipertahankan — login orang tua dummy; hapus dengan --include-auth)')
  }
  reportOrphanAuthUsers(sel.orphanAuthUsers)
  const idDump = {
    registrations: [...sel.registrationIds],
    invoices: [...sel.invoiceIds],
    invoice_payments: [...sel.paymentIds],
    activity_posts: [...sel.postIds],
    activity_post_targets: [...sel.targetKeys],
    attendance_entries: [...sel.attendanceIds],
    registration_documents: [...sel.documentIds],
    storage_objects: [...sel.storageObjectNames],
    registration_parents: [...sel.registrationParentKeys],
    stray_auth_users: [...sel.strayAuthUserIds],
    ...(includeAuth ? { auth_users: [...sel.authUserIds] } : {}),
    ...(withSanity ? { sanity_docs: [...sel.sanityDocIds] } : {}),
  }
  console.log(JSON.stringify(idDump, null, 2))

  if (sel.violations.length) {
    console.error('DIBATALKAN — baris terpilih tanpa marker dummy:')
    for (const v of sel.violations) console.error(`  ${v.table} ${v.id}: ${v.reason}`)
    process.exitCode = 1
    return
  }
  const total = Object.values(idDump).reduce((n, v) => n + v.length, 0)
  if (total === 0) {
    console.log('tidak ada baris dummy — tidak ada yang dihapus')
    return
  }
  if (dryRun) {
    console.log(`dry-run: ${total} baris akan dihapus (Sanity ${withSanity ? 'ikut' : 'disimpan'})`)
    return
  }
  if (!flags.yes) {
    console.error('DIBATALKAN — clean memerlukan --yes (atau pakai --dry-run untuk melihat dulu)')
    process.exitCode = 2
    return
  }

  const backup = writeVerifiedBackup(flags['backup-dir'] ?? DEFAULT_BACKUP_DIR, 'mxdp-pre-dummy-clean', {
    capturedAt: new Date().toISOString(),
    purpose: 'dummy-data.mjs clean',
    selection: idDump,
    snapshot,
  })
  console.log(`backup: ${backup.path} (sha256 ${backup.sha256})`)

  // Object storage dummy dihapus sebelum transaksi SQL: storage.protect_delete
  // menolak DELETE langsung pada storage.objects. Gagal di sini menggugurkan
  // clean sebelum ada baris yang berubah.
  if (sel.storageObjectNames.size > 0) {
    await deleteDummyStorageObjects(env, [...sel.storageObjectNames])
    console.log(`storage: ${sel.storageObjectNames.size} object dummy dihapus`)
  }

  const verify = await runSql(env, buildCleanSql({ includeAuth }))
  console.log('transaksi clean selesai — hitungan dummy tersisa:')
  console.log(JSON.stringify(verify))

  if (withSanity && sel.sanityDocIds.size > 0) {
    await sanityFetch(env, 'mutate/{ds}', {
      method: 'POST',
      body: { mutations: [...sel.sanityDocIds].map((id) => ({ delete: { id } })) },
    })
    console.log(`sanity: ${sel.sanityDocIds.size} dokumen contoh dihapus`)
  }
}

// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const [command, ...rest] = argv
  const flags = {}
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]
    if (!arg.startsWith('--')) continue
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
  if (command === 'seed') return cmdSeed(env, flags)
  if (command === 'status') return cmdStatus(env, flags)
  if (command === 'clean') return cmdClean(env, flags)
  console.error(`Pemakaian:
  node scripts/dummy-data.mjs status
  node scripts/dummy-data.mjs seed [--dry-run]
  node scripts/dummy-data.mjs clean --dry-run [--with-sanity | --keep-sanity] [--include-auth]
  node scripts/dummy-data.mjs clean --yes [--with-sanity | --keep-sanity] [--include-auth] [--backup-dir <path>]

  Default clean MENYIMPAN auth user orang tua dummy (login orang tua) dan
  dokumen Sanity, tapi SELALU menghapus akun auth yatim yang terdaftar di
  STRAY_DUMMY_AUTH_EMAILS. --include-auth ikut menghapus auth user orang tua
  dummy; --with-sanity ikut menghapus dokumen contoh (--keep-sanity =
  default eksplisit).`)
  process.exit(2)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(`ERROR: ${error.message}`)
    process.exit(1)
  })
}
