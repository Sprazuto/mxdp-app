#!/usr/bin/env node
/**
 * provision.mjs — orkestrasi provisioning klien baru (satu deploy per klien).
 *
 * DRY-RUN secara default: hanya mencetak perintah/panggilan API yang akan
 * dijalankan. Eksekusi nyata memerlukan --apply dan konfirmasi per langkah.
 * Setiap langkah memeriksa idempotensi (sudah ada → dilewati) dan hasilnya
 * dicatat ke clients/<slug>/provision-log.md — nilai rahasia tidak pernah
 * dicetak ke stdout maupun log.
 *
 * Pemakaian:
 *   node scripts/new-client/provision.mjs --config clients/<slug>.json [--apply] [--yes]
 *
 * Kredensial provisioner lewat env shell (jangan taruh di repo):
 *   SUPABASE_ACCESS_TOKEN  — token personal untuk Management API
 *   SUPABASE_DB_PASSWORD   — password DB proyek Supabase baru
 *   VERCEL_TOKEN           — opsional; dipakai membaca project/org id lewat
 *                            REST API (fallback: `vercel project inspect`)
 *   ADMIN_USER_PASSWORD    — password sementara user admin (nama var bisa
 *                            diganti via adminUser.passwordEnvVar di config)
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import readline from 'node:readline/promises'
import { parseEnvFile, validateEnv } from './check-env.mjs'
import {
  tableFirstColumn,
  projectNamesFromList,
  PROVISIONER_ONLY_ENV,
  EXPECTED_MIGRATION_COUNT,
  registrationParentsGrantViolations,
} from './lib.mjs'

const SANITY_PIN = 'sanity@6.20.0'
const VERCEL_PIN = 'vercel@68.6.0'
const MGMT_API = 'https://api.supabase.com'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const ASSUME_YES = args.includes('--yes')
const configIdx = args.indexOf('--config')
const configPath = configIdx >= 0 ? args[configIdx + 1] : null

if (!configPath) {
  console.error('Pemakaian: node provision.mjs --config clients/<slug>.json [--apply] [--yes]')
  process.exit(2)
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })

async function confirm(question) {
  if (ASSUME_YES) return true
  const answer = await rl.question(`${question} [y/N] `)
  return answer.trim().toLowerCase() === 'y'
}

function run(cmd, cmdArgs, { input, env, cwd, capture = true } = {}) {
  return execFileSync(cmd, cmdArgs, {
    input,
    env,
    cwd,
    encoding: 'utf8',
    stdio: capture ? ['pipe', 'pipe', 'pipe'] : 'inherit',
  })
}

function loadConfig(path) {
  const cfg = JSON.parse(readFileSync(path, 'utf8'))?.client
  if (!cfg || typeof cfg !== 'object') {
    throw new Error(`Config ${path} tidak memuat objek "client" — lihat clients/example.json`)
  }
  const required = [
    'slug', 'displayName', 'productionUrl', 'vercelProjectName',
    'supabaseProjectName', 'supabaseOrgId', 'supabaseRegion',
    'sanityProjectId', 'sanityDataset', 'envFile', 'adminEmails', 'adminUser',
  ]
  const missing = required.filter((k) => cfg[k] === undefined || cfg[k] === null || cfg[k] === '')
  if (missing.length) throw new Error(`Config tidak lengkap: ${missing.join(', ')}`)
  if (!/^[a-z0-9][a-z0-9-]{0,48}$/.test(cfg.slug)) throw new Error('slug tidak valid')
  cfg.adminUser.passwordEnvVar ||= 'ADMIN_USER_PASSWORD'
  cfg.extraAuthRedirectUrls ||= ['http://localhost:3000']
  return cfg
}

const cfg = loadConfig(configPath)
const clientDir = resolve('clients', cfg.slug)
const logPath = resolve(clientDir, 'provision-log.md')
const statePath = resolve(clientDir, 'state.json')

let state = {}
if (existsSync(statePath)) {
  try { state = JSON.parse(readFileSync(statePath, 'utf8')) } catch { state = {} }
}
function saveState() {
  mkdirSync(clientDir, { recursive: true })
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n')
}
function log(line) {
  mkdirSync(clientDir, { recursive: true })
  appendFileSync(logPath, `${line}\n`)
}

// --- kredensial & env klien -------------------------------------------------

const envFilePath = resolve(cfg.envFile)
let clientEnv = new Map()
if (existsSync(envFilePath)) {
  clientEnv = parseEnvFile(readFileSync(envFilePath, 'utf8'))
}
const envValue = (name) => clientEnv.get(name)?.trim()

const MGMT_TOKEN = process.env.SUPABASE_ACCESS_TOKEN
const DB_PASSWORD = process.env.SUPABASE_DB_PASSWORD

async function managementApi(ref, method, path, body) {
  if (!MGMT_TOKEN) throw new Error('SUPABASE_ACCESS_TOKEN belum di-set di shell')
  const res = await fetch(`${MGMT_API}/v1/projects/${ref}${path}`, {
    method,
    headers: { Authorization: `Bearer ${MGMT_TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Management API ${method} ${path} → ${res.status}`)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

const runSql = (ref, query) =>
  managementApi(ref, 'POST', '/database/query', { query })

// --- langkah-langkah --------------------------------------------------------

const sanity = (...a) => run('npx', ['--yes', SANITY_PIN, ...a])
const vercel = (...a) => run('npx', ['--yes', VERCEL_PIN, ...a])
const supa = (...a) => run('supabase', a)

/**
 * Isi state.vercelProjectId/vercelOrgId tanpa `vercel link` di repo — link
 * menimpa .vercel/project.json checkout operator sehingga deploy berikutnya
 * dari repo ini bisa tertuju ke proyek klien. Sumber id, urutan prioritas:
 *   1. config (vercelProjectId / vercelOrgId) — escape hatch manual
 *   2. REST API dengan VERCEL_TOKEN (field `id` + `accountId`)
 *   3. `vercel link` di direktori sementara — .vercel/project.json memuat
 *      projectId + orgId; dir temp dihapus setelah dibaca
 *   4. output `vercel project inspect` (prj_… saja — tidak memuat org id)
 */
async function resolveVercelIds() {
  if (state.vercelProjectId && state.vercelOrgId) return
  let prj = cfg.vercelProjectId
  let org = cfg.vercelOrgId
  if ((!prj || !org) && process.env.VERCEL_TOKEN) {
    const res = await fetch(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(cfg.vercelProjectName)}`,
      { headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}` } }
    )
    if (res.ok) {
      const data = await res.json()
      prj ||= data.id
      org ||= data.accountId
    }
  }
  if (!prj || !org) {
    const tmp = mkdtempSync(join(tmpdir(), 'mxdp-link-'))
    try {
      const linkArgs = ['--yes', VERCEL_PIN, 'link', '--project', cfg.vercelProjectName, '--yes']
      if (cfg.vercelScope) linkArgs.push('--scope', cfg.vercelScope)
      run('npx', linkArgs, { cwd: tmp })
      const pj = JSON.parse(readFileSync(join(tmp, '.vercel', 'project.json'), 'utf8'))
      prj ||= pj.projectId
      org ||= pj.orgId
    } catch { /* lanjut ke inspect */ } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  if (!prj || !org) {
    const out = vercel('project', 'inspect', cfg.vercelProjectName)
    prj ||= out.match(/prj_[A-Za-z0-9]+/)?.[0]
    org ||= out.match(/team_[A-Za-z0-9]+/)?.[0]
  }
  if (!prj || !org) {
    throw new Error(
      'VERCEL_PROJECT_ID/ORG_ID tidak terbaca — isi vercelProjectId & vercelOrgId ' +
      'di config, atau set VERCEL_TOKEN di shell'
    )
  }
  state.vercelProjectId = prj
  state.vercelOrgId = org
  saveState()
}

/** Env proses-anak yang menautkan perintah vercel ke proyek klien (tanpa .vercel/). */
async function vercelChildEnv() {
  await resolveVercelIds()
  return {
    ...process.env,
    VERCEL_ORG_ID: state.vercelOrgId,
    VERCEL_PROJECT_ID: state.vercelProjectId,
  }
}

const steps = [
  {
    id: 'preflight',
    title: 'Preflight: CLI & kredensial tersedia',
    describe: () => [
      `supabase --version`,
      `npx --yes ${SANITY_PIN} --version   (butuh \`sanity login\`)`,
      `npx --yes ${VERCEL_PIN} --version   (butuh \`vercel login\`)`,
      `env: SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD`,
    ],
    async check() {
      try {
        run('supabase', ['--version'])
        sanity('--version')
        vercel('--version')
        return 'pending'
      } catch (err) {
        throw new Error(`CLI tidak tersedia: ${err.message}`)
      }
    },
    async run() {
      if (!MGMT_TOKEN) console.log('  ! SUPABASE_ACCESS_TOKEN kosong — langkah Management API akan dilewati/diminta manual')
      if (!DB_PASSWORD) console.log('  ! SUPABASE_DB_PASSWORD kosong — dibutuhkan saat create project')
    },
  },
  {
    id: 'env-check',
    title: 'Validasi file env klien',
    describe: () => [`node scripts/new-client/check-env.mjs ${cfg.envFile}`],
    async check() {
      if (!existsSync(envFilePath)) throw new Error(`File env tidak ada: ${cfg.envFile}`)
      const { missing, invalid } = validateEnv(clientEnv)
      if (missing.length || invalid.length) {
        throw new Error(
          `Env belum valid — hilang: ${missing.join(', ') || '-'}; ` +
          `invalid: ${invalid.map((i) => i.name).join(', ') || '-'}`
        )
      }
      return 'pending'
    },
    async run() {
      console.log('  Semua variabel wajib terisi dengan format valid.')
    },
  },
  {
    id: 'supabase-project',
    title: 'Buat proyek Supabase',
    describe: () => [
      `supabase projects list   # cari "${cfg.supabaseProjectName}" → project ref`,
      `supabase projects create ${cfg.supabaseProjectName} --org-id ${cfg.supabaseOrgId} --region ${cfg.supabaseRegion} --db-password "$SUPABASE_DB_PASSWORD"`,
    ],
    async check() {
      const out = supa('projects', 'list', '--output', 'json')
      const found = JSON.parse(out).find((p) => p.name === cfg.supabaseProjectName)
      if (found) {
        state.supabaseProjectRef = found.id
        saveState()
        return 'done'
      }
      return 'pending'
    },
    async run() {
      if (!DB_PASSWORD) throw new Error('SUPABASE_DB_PASSWORD wajib di-set di shell')
      const out = supa('projects', 'create', cfg.supabaseProjectName,
        '--org-id', cfg.supabaseOrgId, '--region', cfg.supabaseRegion,
        '--db-password', DB_PASSWORD)
      const match = out.match(/\b[a-z]{20}\b/) // project ref = 20 huruf kecil
      const listed = JSON.parse(supa('projects', 'list', '--output', 'json'))
      const found = listed.find((p) => p.name === cfg.supabaseProjectName)
      state.supabaseProjectRef = found?.id ?? match?.[0] ?? null
      if (!state.supabaseProjectRef) throw new Error('project ref tidak ditemukan setelah create')
      saveState()
      console.log(`  Project ref tercatat di clients/${cfg.slug}/state.json`)
    },
  },
  {
    id: 'supabase-migrations',
    title: `Terapkan migrasi supabase/migrations/01..${EXPECTED_MIGRATION_COUNT}`,
    describe: (ref) => [
      `# TANPA \`supabase link\` — link menulis state ke supabase/.temp/ repo ini`,
      `# sehingga perintah supabase berikutnya dari checkout ini salah proyek.`,
      `supabase db push --db-url "postgresql://postgres:$SUPABASE_DB_PASSWORD@db.${ref}.supabase.co:5432/postgres"`,
      `#  (butuh nama file migrasi berversi timestamp; fallback bila gagal:)`,
      `POST ${MGMT_API}/v1/projects/${ref}/database/query   # tiap file 01..${EXPECTED_MIGRATION_COUNT}, Bearer $SUPABASE_ACCESS_TOKEN`,
      `#  verifikasi: SELECT pada supabase_migrations.schema_migrations atau to_regclass(...)`,
    ],
    async check(ref) {
      if (!state.supabaseProjectRef) return 'pending'
      try {
        const rows = await runSql(ref,
          `SELECT count(*) AS n FROM supabase_migrations.schema_migrations`)
        if (rows?.[0] && Number(rows[0].n) >= EXPECTED_MIGRATION_COUNT) return 'done'
      } catch { /* ledger belum ada (schema tak dibuat) atau token tak ada */ }
      try {
        const rows = await runSql(ref, `SELECT
          to_regclass('public.inquiries') AS t1,
          to_regclass('public.registrations') AS t2,
          to_regclass('public.rate_limit_buckets') AS t3,
          to_regclass('public.registration_documents') AS t4,
          to_regclass('public.registration_parents') AS t5,
          to_regclass('public.invoices') AS t6,
          to_regclass('public.invoice_payments') AS t7,
          to_regclass('public.attendance_entries') AS t8,
          to_regclass('public.activity_posts') AS t9,
          to_regclass('public.activity_post_targets') AS t10,
          (SELECT count(*) FROM pg_proc WHERE proname = 'check_rate_limit') AS rpc,
          (SELECT count(*) FROM storage.buckets WHERE id = 'ppdb-documents') AS bucket,
          (SELECT count(*) FROM pg_trigger WHERE tgname = 'registration_documents_limit') AS trg,
          (SELECT count(*) FROM pg_trigger WHERE tgname IN ('invoice_lifecycle','invoice_payment_guard')) AS trg2,
          (SELECT count(*) FROM pg_proc WHERE proname = 'enforce_invoice_payment_guard'
            AND prosrc LIKE '%payment_exceeds_balance%') AS trg3,
          (SELECT count(*) FROM information_schema.role_table_grants
            WHERE grantee='authenticated' AND table_name='registration_parents') AS rp_wide,
          (SELECT count(*) FROM information_schema.column_privileges
            WHERE grantee='authenticated' AND table_name='registration_parents'
            AND privilege_type='SELECT' AND column_name IN
            ('registration_id','parent_user_id')) AS rp_cols,
          (SELECT count(*) FROM information_schema.column_privileges
            WHERE grantee='authenticated' AND table_name='registration_parents'
            AND column_name IN ('linked_by','linked_at')) AS rp_audit`)
        if (rows?.[0]?.t1 && rows?.[0]?.t2 && rows?.[0]?.t3 && rows?.[0]?.t4 && rows?.[0]?.t5
          && rows?.[0]?.t6 && rows?.[0]?.t7 && rows?.[0]?.t8
          && rows?.[0]?.t9 && rows?.[0]?.t10
          && Number(rows[0].rpc) >= 1 && Number(rows[0].bucket) >= 1
          && Number(rows[0].trg) >= 1 && Number(rows[0].trg2) >= 2
          && Number(rows[0].trg3) >= 1
          && Number(rows[0].rp_wide) === 0
          && Number(rows[0].rp_cols) === 2
          && Number(rows[0].rp_audit) === 0) {
          return 'done'
        }
        return 'pending'
      } catch { return 'unknown' }
    },
    async run(ref) {
      if (DB_PASSWORD) {
        const dbUrl =
          `postgresql://postgres:${encodeURIComponent(DB_PASSWORD)}@db.${ref}.supabase.co:5432/postgres`
        try {
          // Output tidak dicetak; pesan error ditelan agar db-url (password)
          // tidak pernah muncul via err.message.
          run('supabase', ['db', 'push', '--db-url', dbUrl])
          console.log('  Migrasi diterapkan via db push --db-url.')
          log('- Migrasi via supabase db push --db-url (repo tidak di-link)')
          return
        } catch {
          console.log('  ! db push --db-url gagal — fallback Management API per file')
        }
      }
      if (!MGMT_TOKEN) {
        throw new Error(
          'Butuh SUPABASE_DB_PASSWORD (db push --db-url) atau SUPABASE_ACCESS_TOKEN (Management API)'
        )
      }
      const dir = resolve('supabase/migrations')
      const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
      const applied = new Set(state.appliedMigrations ?? [])
      for (const f of files) {
        if (applied.has(f)) continue
        await runSql(ref, readFileSync(join(dir, f), 'utf8'))
        applied.add(f)
        state.appliedMigrations = [...applied]
        saveState()
        console.log(`  ${f} diterapkan via Management API.`)
        log(`- Migrasi ${f} via Management API`)
      }
    },
  },
  {
    id: 'supabase-verify-rls',
    title: 'Verifikasi RLS, rate limiter & bucket dokumen (read-only)',
    describe: (ref) => [
      `POST ${MGMT_API}/v1/projects/${ref}/database/query  (Bearer $SUPABASE_ACCESS_TOKEN)`,
      `  SELECT policies pg_policies — INSERT publik + 7 SELECT orang-tua`,
      `  SELECT pg_proc — check_rate_limit ada`,
      `  SELECT pg_class — relrowsecurity = true untuk 10 tabel`,
      `  SELECT storage.buckets — ppdb-documents privat, 4 MiB, 4 mime`,
      `  SELECT role_table_grants — authenticated: tanpa UPDATE/DELETE`,
      `  SELECT column_privileges — kolom audit billing/kehadiran/aktivitas tanpa grant`,
      `  SELECT column_privileges — registration_parents: hanya registration_id`,
      `    + parent_user_id; linked_by/linked_at tanpa grant (migrasi 12)`,
    ],
    async check() { return 'pending' }, // read-only — selalu jalankan
    async run(ref) {
      const policies = await runSql(ref,
        `SELECT tablename, policyname, cmd FROM pg_policies WHERE schemaname='public' ORDER BY 1,2`)
      // Sejak migrasi 07–10, tujuh policy SELECT sah ada untuk portal orang
      // tua; selain itu hanya INSERT publik yang boleh ada.
      const parentSelects = new Set([
        'Parents read own registration links',
        'Linked parents read own registrations',
        'Linked parents read published invoices',
        'Linked parents read payments of visible invoices',
        'Linked parents read own attendance',
        'Parents read published activities for linked registrations',
        'Parents read activity targets for linked registrations',
      ])
      const unexpected = policies.filter(
        (p) => p.cmd !== 'INSERT' && !(p.cmd === 'SELECT' && parentSelects.has(p.policyname))
      )
      if (unexpected.length) {
        throw new Error(`Policy tak dikenal masih ada: ${unexpected.map((p) => p.policyname).join(', ')}`)
      }
      for (const name of parentSelects) {
        if (!policies.some((p) => p.policyname === name && p.cmd === 'SELECT')) {
          throw new Error(`Policy SELECT orang tua hilang: ${name} — migrasi 07?`)
        }
      }
      const rpc = await runSql(ref,
        `SELECT proname FROM pg_proc WHERE proname='check_rate_limit'`)
      if (!rpc.length) throw new Error('RPC check_rate_limit tidak ditemukan — migrasi 03?')
      const rls = await runSql(ref,
        `SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('inquiries','registrations','rate_limit_buckets','registration_documents','registration_parents','invoices','invoice_payments','attendance_entries','activity_posts','activity_post_targets')`)
      const off = rls.filter((r) => !r.relrowsecurity)
      if (off.length) throw new Error(`RLS mati pada: ${off.map((r) => r.relname).join(', ')}`)
      const grants = await runSql(ref,
        `SELECT privilege_type FROM information_schema.role_table_grants
         WHERE grantee='authenticated' AND table_name='registrations'`)
      const forbidden = (grants ?? []).filter((g) => g.privilege_type !== 'SELECT' && g.privilege_type !== 'INSERT')
      if (forbidden.length) {
        throw new Error(`Grant berlebih pada registrations: ${forbidden.map((g) => g.privilege_type).join(', ')}`)
      }
      // Migrasi 08–10 memberi authenticated SELECT per-kolom pada tabel
      // billing/attendance/activities — kolom audit admin harus TANPA
      // privilege, kolom bisnis harus ada.
      const auditGrants = await runSql(ref,
        `SELECT table_name, column_name FROM information_schema.column_privileges
         WHERE grantee='authenticated' AND privilege_type='SELECT'
           AND ((table_name='invoices' AND column_name IN ('created_by','status_changed_by'))
             OR (table_name='invoice_payments' AND column_name='recorded_by')
             OR (table_name='attendance_entries' AND column_name IN ('created_at','updated_at','recorded_by','updated_by'))
             OR (table_name='activity_posts' AND column_name IN ('created_by','updated_at'))
             OR (table_name='registration_parents' AND column_name IN ('linked_by','linked_at')))`)
      if ((auditGrants ?? []).length) {
        throw new Error(
          `Kolom audit terekspos: ${auditGrants.map((g) => `${g.table_name}.${g.column_name}`).join(', ')}`)
      }
      // Migrasi 12: SELECT pada registration_parents hanya per-kolom —
      // registration_id + parent_user_id yang dibaca portal; tanpa grant
      // table-wide sehingga linked_by/linked_at tertutup.
      const rpWide = await runSql(ref,
        `SELECT privilege_type FROM information_schema.role_table_grants
         WHERE grantee='authenticated' AND table_name='registration_parents'`)
      const rpCols = await runSql(ref,
        `SELECT column_name FROM information_schema.column_privileges
         WHERE grantee='authenticated' AND privilege_type='SELECT'
           AND table_name='registration_parents'`)
      const rpViolations = registrationParentsGrantViolations(rpWide, rpCols)
      if (rpViolations.length) {
        throw new Error(`registration_parents: ${rpViolations.join(', ')} — migrasi 12?`)
      }
      const invoiceCols = await runSql(ref,
        `SELECT column_name FROM information_schema.column_privileges
         WHERE grantee='authenticated' AND privilege_type='SELECT' AND table_name='invoices'`)
      for (const col of ['invoice_number', 'amount_idr', 'due_date', 'status']) {
        if (!(invoiceCols ?? []).some((c) => c.column_name === col)) {
          throw new Error(`Grant kolom invoices.${col} hilang untuk authenticated — migrasi 08?`)
        }
      }
      const attCols = await runSql(ref,
        `SELECT column_name FROM information_schema.column_privileges
         WHERE grantee='authenticated' AND privilege_type='SELECT' AND table_name='attendance_entries'`)
      for (const col of ['registration_id', 'attendance_date', 'session', 'status', 'notes']) {
        if (!(attCols ?? []).some((c) => c.column_name === col)) {
          throw new Error(`Grant kolom attendance_entries.${col} hilang untuk authenticated — migrasi 09?`)
        }
      }
      const actCols = await runSql(ref,
        `SELECT column_name FROM information_schema.column_privileges
         WHERE grantee='authenticated' AND privilege_type='SELECT' AND table_name='activity_posts'`)
      for (const col of ['activity_date', 'title', 'body', 'status', 'published_at']) {
        if (!(actCols ?? []).some((c) => c.column_name === col)) {
          throw new Error(`Grant kolom activity_posts.${col} hilang untuk authenticated — migrasi 10?`)
        }
      }
      const bucket = await runSql(ref,
        `SELECT id, public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id='ppdb-documents'`)
      if (!bucket.length) throw new Error('Bucket ppdb-documents tidak ditemukan — migrasi 05?')
      const b = bucket[0]
      if (b.public !== false) throw new Error('Bucket ppdb-documents harus privat (public=false)')
      if (Number(b.file_size_limit) !== 4194304) throw new Error('Bucket ppdb-documents file_size_limit harus 4194304')
      const mimes = b.allowed_mime_types ?? []
      for (const m of ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']) {
        if (!mimes.includes(m)) throw new Error(`Bucket ppdb-documents: mime ${m} tidak diizinkan`)
      }
      console.log('  RLS aktif, hanya INSERT publik, RPC ada, bucket ppdb-documents privat.')
      log(`- RLS/limiter/bucket terverifikasi: ${policies.length} policy INSERT, RPC ada, bucket privat`)
    },
  },
  {
    id: 'supabase-auth-config',
    title: 'Auth: disable_signup + site_url + redirect allowlist',
    describe: (ref) => {
      const allow = [cfg.productionUrl, `${cfg.productionUrl}/**`,
        ...cfg.extraAuthRedirectUrls.flatMap((u) => [u, `${u}/**`])].join(',')
      return [
        `GET  ${MGMT_API}/v1/projects/${ref}/config/auth`,
        `PATCH …/config/auth {"disable_signup":true,"site_url":"${cfg.productionUrl}","uri_allow_list":"${allow}"}`,
      ]
    },
    async check(ref) {
      try {
        const current = await managementApi(ref, 'GET', '/config/auth')
        return current.disable_signup === true && current.site_url === cfg.productionUrl
          ? 'done' : 'pending'
      } catch { return 'unknown' }
    },
    async run(ref) {
      const allow = [cfg.productionUrl, `${cfg.productionUrl}/**`,
        ...cfg.extraAuthRedirectUrls.flatMap((u) => [u, `${u}/**`])].join(',')
      await managementApi(ref, 'PATCH', '/config/auth', {
        disable_signup: true,
        site_url: cfg.productionUrl,
        uri_allow_list: allow,
      })
      console.log('  disable_signup=true, site_url & allowlist diset.')
      log(`- Auth config: signup mati, site_url=${cfg.productionUrl}`)
    },
  },
  {
    id: 'sanity-dataset-cors',
    title: 'Dataset Sanity + origin CORS',
    describe: () => [
      `npx --yes ${SANITY_PIN} datasets list --project ${cfg.sanityProjectId}`,
      `npx --yes ${SANITY_PIN} datasets create ${cfg.sanityDataset} --project ${cfg.sanityProjectId}   # bila belum ada`,
      `npx --yes ${SANITY_PIN} cors list --project ${cfg.sanityProjectId}`,
      `npx --yes ${SANITY_PIN} cors add ${cfg.productionUrl} --credentials --project ${cfg.sanityProjectId}`,
      `# fallback tanpa \`sanity login\`: Management API memakai SANITY_API_TOKEN`,
      `#   GET/POST https://api.sanity.io/v2021-06-07/projects/${'<id>'}/datasets|cors`,
    ],
    // CLI butuh login interaktif; SANITY_API_TOKEN (sudah ada di file env
    // klien) bisa dipakai langsung ke Management API untuk datasets + cors.
    async sanityState() {
      const token = envValue('SANITY_API_TOKEN')
      if (token) {
        const h = { Authorization: `Bearer ${token}` }
        const base = `https://api.sanity.io/v2021-06-07/projects/${cfg.sanityProjectId}`
        const [dsRes, corsRes] = await Promise.all([
          fetch(`${base}/datasets`, { headers: h }),
          fetch(`${base}/cors`, { headers: h }),
        ])
        if (dsRes.ok && corsRes.ok) {
          const datasets = await dsRes.json()
          const cors = await corsRes.json()
          return {
            via: 'api',
            hasDs: datasets.some((d) => d.name === cfg.sanityDataset),
            hasCors: (cors ?? []).some(
              (c) => c.origin === cfg.productionUrl && c.deletedAt == null
            ),
          }
        }
      }
      const datasets = sanity('datasets', 'list', '--project', cfg.sanityProjectId)
      const cors = sanity('cors', 'list', '--project', cfg.sanityProjectId)
      return {
        via: 'cli',
        hasDs: datasets.split('\n').some((l) => l.trim() === cfg.sanityDataset),
        hasCors: cors.includes(cfg.productionUrl),
      }
    },
    async check() {
      const s = await this.sanityState()
      state._sanity = s
      return s.hasDs && s.hasCors ? 'done' : 'pending'
    },
    async run() {
      if (!state._sanity) state._sanity = await this.sanityState()
      if (!state._sanity.hasDs) {
        if (state._sanity.via === 'api') {
          const res = await fetch(
            `https://api.sanity.io/v2021-06-07/projects/${cfg.sanityProjectId}/datasets`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${envValue('SANITY_API_TOKEN')}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ name: cfg.sanityDataset }),
            }
          )
          if (!res.ok) throw new Error(`Sanity API datasets create → ${res.status}`)
        } else {
          sanity('datasets', 'create', cfg.sanityDataset, '--project', cfg.sanityProjectId)
        }
        console.log(`  Dataset ${cfg.sanityDataset} dibuat.`)
      }
      if (!state._sanity.hasCors) {
        if (state._sanity.via === 'api') {
          const res = await fetch(
            `https://api.sanity.io/v2021-06-07/projects/${cfg.sanityProjectId}/cors`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${envValue('SANITY_API_TOKEN')}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                origin: cfg.productionUrl,
                allowCredentials: true,
              }),
            }
          )
          if (!res.ok) throw new Error(`Sanity API cors add → ${res.status}`)
        } else {
          sanity('cors', 'add', cfg.productionUrl, '--credentials', '--project', cfg.sanityProjectId)
        }
        console.log('  Origin CORS ditambahkan.')
      }
      log(`- Sanity: dataset ${cfg.sanityDataset} siap, CORS ${cfg.productionUrl}`)
    },
  },
  {
    id: 'vercel-project',
    title: 'Proyek Vercel + env vars',
    describe: () => [
      `npx --yes ${VERCEL_PIN} project create ${cfg.vercelProjectName}${cfg.vercelScope ? ` --scope ${cfg.vercelScope}` : ''}`,
      `# JANGAN \`vercel link\` di repo ini — .vercel/project.json checkout operator`,
      `# akan tertimpa dan deploy berikutnya salah proyek. Sebagai gantinya id`,
      `# dibaca (config / VERCEL_TOKEN API / link di dir temp) lalu`,
      `# proses anak berjalan dengan VERCEL_ORG_ID + VERCEL_PROJECT_ID:`,
      `VERCEL_ORG_ID=<org> VERCEL_PROJECT_ID=<prj> npx --yes ${VERCEL_PIN} env ls -e production`,
      `… env add <NAMA> -e production   # nilai di-pipe persis (tanpa newline) dari ${cfg.envFile}`,
      `# variabel khusus provisioner (${[...PROVISIONER_ONLY_ENV].join(', ')}) TIDAK disalin`,
      `# hubungkan repo Git di dashboard: Settings → Git`,
    ],
    async check() {
      try {
        const names = projectNamesFromList(vercel('project', 'ls', '--json'))
        return names.has(cfg.vercelProjectName) ? 'done' : 'pending'
      } catch { return 'unknown' }
    },
    async run() {
      const names = projectNamesFromList(vercel('project', 'ls', '--json'))
      if (!names.has(cfg.vercelProjectName)) {
        const addArgs = ['project', 'create', cfg.vercelProjectName]
        if (cfg.vercelScope) addArgs.push('--scope', cfg.vercelScope)
        vercel(...addArgs)
      }
      const childEnv = await vercelChildEnv()
      const existing = tableFirstColumn(
        run('npx', ['--yes', VERCEL_PIN, 'env', 'ls', '-e', 'production'], { env: childEnv })
      )
      // Env khusus provisioner tidak boleh bocor ke proyek Vercel klien.
      const skipped = new Set([...PROVISIONER_ONLY_ENV, cfg.adminUser.passwordEnvVar])
      const added = []
      for (const [name, value] of clientEnv) {
        if (skipped.has(name) || !value || existing.has(name)) continue
        execFileSync('npx', ['--yes', VERCEL_PIN, 'env', 'add', name, '-e', 'production'],
          { input: value, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'] })
        added.push(name)
      }
      console.log(`  Env vars diset: ${added.length ? added.join(', ') : '(tidak ada yang baru)'}`)
      const dropped = [...clientEnv.keys()].filter((n) => skipped.has(n) && clientEnv.get(n))
      if (dropped.length) {
        console.log(`  Dilewati (khusus provisioner, tidak disalin ke Vercel): ${dropped.join(', ')}`)
        log(`- Env provisioner dilewati: ${dropped.join(', ')}`)
      }
      log(`- Vercel: proyek ${cfg.vercelProjectName}, env diset: ${added.join(', ') || 'sudah lengkap'}`)
      console.log('  ! Hubungkan repo Git klien di dashboard Vercel (Settings → Git).')
    },
  },
  {
    id: 'deploy',
    title: 'Deploy pertama',
    describe: () => [
      `VERCEL_ORG_ID=<org> VERCEL_PROJECT_ID=<prj> npx --yes ${VERCEL_PIN} deploy --prod`,
      `# env linkage sama seperti langkah env vars — .vercel/ tidak disentuh`,
      `# atau push ke branch Git yang terhubung ke proyek`,
    ],
    async check() { return 'pending' },
    async run() {
      const childEnv = await vercelChildEnv()
      const out = run('npx', ['--yes', VERCEL_PIN, 'deploy', '--prod'], { env: childEnv })
      state.lastDeploy = new Date().toISOString()
      saveState()
      const url = out.trim().split('\n').pop()
      console.log(`  Deploy: ${url}`)
      log(`- Deploy pertama: ${url}`)
    },
  },
  {
    id: 'admin-user',
    title: 'Buat user admin + pastikan ADMIN_EMAILS',
    describe: () => [
      `POST <NEXT_PUBLIC_SUPABASE_URL>/auth/v1/admin/users`,
      `  {"email":"${cfg.adminUser.email}","password":"$${cfg.adminUser.passwordEnvVar}","email_confirm":true}`,
      `  header: apikey + Authorization Bearer <SUPABASE_SERVICE_ROLE_KEY>`,
      `# pastikan ${cfg.adminUser.email} tercakup di ADMIN_EMAILS`,
    ],
    async check() {
      const url = envValue('NEXT_PUBLIC_SUPABASE_URL')
      const key = envValue('SUPABASE_SERVICE_ROLE_KEY')
      if (!url || !key) return 'unknown'
      const res = await fetch(`${url}/auth/v1/admin/users`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      })
      if (!res.ok) return 'unknown'
      const { users } = await res.json()
      return users.some((u) => u.email === cfg.adminUser.email) ? 'done' : 'pending'
    },
    async run() {
      const url = envValue('NEXT_PUBLIC_SUPABASE_URL')
      const key = envValue('SUPABASE_SERVICE_ROLE_KEY')
      const password = process.env[cfg.adminUser.passwordEnvVar]
      if (!url || !key) throw new Error('Supabase env belum terisi di file env klien')
      if (!password) throw new Error(`Password admin: set env ${cfg.adminUser.passwordEnvVar} di shell`)
      if (!cfg.adminEmails.includes(cfg.adminUser.email)) {
        console.log(`  ! ${cfg.adminUser.email} tidak ada di adminEmails config — cek ADMIN_EMAILS`)
      }
      const res = await fetch(`${url}/auth/v1/admin/users`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cfg.adminUser.email, password, email_confirm: true }),
      })
      if (!res.ok) throw new Error(`Gagal membuat user admin: HTTP ${res.status}`)
      console.log(`  User admin ${cfg.adminUser.email} dibuat.`)
      log(`- User admin ${cfg.adminUser.email} dibuat (password tidak dicatat)`)
    },
  },
  {
    id: 'manual-checklist',
    title: 'Langkah manual tersisa',
    describe: () => [
      `# isi konten di ${cfg.productionUrl}/studio: siteSettings, homePage, program, facility, teacher`,
      `#   (atau CLI client-content — NEW-CLIENT.md §3.10 / docs/CLIENT-CONTENT.md)`,
      `# pastikan NEXT_PUBLIC_SITE_NAME=${cfg.displayName} + NEXT_PUBLIC_SITE_URL=${cfg.productionUrl} di ${cfg.envFile}`,
      `# webhook revalidasi Sanity → NEW-CLIENT.md §3.14`,
      `# saat go-live: NEXT_PUBLIC_DEMO_FORMS=false → redeploy`,
      `# opsional: verifikasi domain Resend${cfg.resendDomain ? ` (${cfg.resendDomain})` : ''}`,
      `node scripts/new-client/verify.mjs ${cfg.productionUrl}`,
      `# checklist isolasi antar-klien → NEW-CLIENT.md §6; rollback → §7`,
    ],
    async check() { return 'pending' },
    async run() {
      log(`- Checklist manual diberikan ke operator`)
    },
  },
]

// --- runner -----------------------------------------------------------------

function ref() {
  return state.supabaseProjectRef ?? '<project-ref>'
}

async function main() {
  console.log(`Provisioning klien: ${cfg.displayName} (${cfg.slug})`)
  console.log(APPLY ? 'Mode: APPLY — setiap langkah dimintai konfirmasi.' : 'Mode: DRY-RUN — hanya mencetak rencana.')
  if (APPLY) {
    mkdirSync(clientDir, { recursive: true })
    if (!existsSync(logPath)) {
      writeFileSync(logPath, `# Provision log — ${cfg.slug}\n\nMulai: ${new Date().toISOString()}\n\n`)
    }
  }

  for (const [i, step] of steps.entries()) {
    console.log(`\n[${i + 1}/${steps.length}] ${step.title}`)
    for (const line of step.describe(ref())) console.log(`    ${line}`)
    if (!APPLY) continue

    let status = 'unknown'
    try {
      status = await step.check(ref())
    } catch (err) {
      console.log(`    ! pemeriksaan idempotensi gagal: ${err.message}`)
      log(`- [${step.id}] check gagal: ${err.message}`)
    }
    if (status === 'done') {
      console.log('    ✓ sudah selesai — dilewati (idempotent)')
      log(`- [${step.id}] dilewati: sudah selesai`)
      continue
    }

    if (!(await confirm('    Jalankan langkah ini?'))) {
      console.log('    dilewati oleh operator')
      log(`- [${step.id}] dilewati operator`)
      continue
    }
    try {
      await step.run(ref())
      log(`- [${step.id}] OK ${new Date().toISOString()}`)
    } catch (err) {
      console.log(`    ✗ GAGAL: ${err.message}`)
      log(`- [${step.id}] GAGAL: ${err.message}`)
      console.log('    Perbaiki lalu jalankan ulang — langkah sebelumnya idempotent.')
      break
    }
  }

  if (!APPLY) {
    console.log('\nDry-run selesai. Jalankan ulang dengan --apply untuk eksekusi (konfirmasi per langkah).')
  } else {
    log(`\nSelesai: ${new Date().toISOString()}\n`)
    console.log(`\nLog tertulis di ${logPath}`)
  }
  rl.close()
}

main().catch((err) => {
  console.error(`Error: ${err.message}`)
  rl.close()
  process.exit(1)
})
