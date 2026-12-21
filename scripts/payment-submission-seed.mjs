#!/usr/bin/env node
/**
 * payment-submission-seed.mjs — seed / status / clean untuk data demo
 * payment_submissions (konfirmasi "sudah bayar" orang tua, migrasi 18).
 *
 * Subperintah:
 *   seed    Idempoten — mengunggah foto bukti demo (PNG struk transfer yang
 *           digenerate) ke bucket privat `payment-proofs` dan membuat SATU
 *           submission PENDING pada INV-DUMMY-001 atas nama akun orang tua
 *           dummy (orangtua.dummy@example.com ↔ REG-DUMMY-001). Baris diberi
 *           seed_tag 'payconf-seed' agar clean selektif.
 *   status  Read-only — jumlah baris demo + objek storage.
 *   clean   Menghapus HANYA baris/objek bermarker. Wajib --yes.
 *
 * Prasyarat: migrasi 18 diterapkan + dummy-data.mjs seed sudah jalan
 * (INV-DUMMY-001 SENT + tautan orang tua).
 *
 * Kredensial (tidak pernah dicetak):
 *   SUPABASE_ACCESS_TOKEN — Management API; fallback: item Keychain
 *     "Supabase CLI" (akun "supabase").
 *   File env: --env <path> | MXDP_ENV_FILE | ./.env.local —
 *     NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (storage).
 */

import { execFileSync } from 'node:child_process'
import { deflateSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PROJECT_REF = 'xfuhblvopseswfownnmf'
const MGMT_API = 'https://api.supabase.com'
const KEYCHAIN_MGMT_SERVICE = 'Supabase CLI'
const KEYCHAIN_MGMT_ACCOUNT = 'supabase'

const BUCKET = 'payment-proofs'
const SEED_TAG = 'payconf-seed'
// INV-DUMMY-001 (SENT, sisa Rp200.000) milik REG-DUMMY-001 — invoice contoh
// yang tertaut ke akun orang tua dummy. Pin id agar seed idempoten.
const DEMO_INVOICE_ID = 'cea4d4d9-370d-4a53-9128-14387e303141'
const DEMO_SUBMISSION_ID = '9d4c2a1e-6f7b-4c3d-8e5f-0a1b2c3d4e5f'
const DEMO_PARENT_EMAIL = 'orangtua.dummy@example.com'
const DEMO_STORAGE_PATH = `${DEMO_INVOICE_ID}/${DEMO_SUBMISSION_ID}.png`

// ---------------------------------------------------------------------------
// Env loader (sama gaya dengan dummy-data.mjs)
// ---------------------------------------------------------------------------

function loadDotenv(path) {
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
}

const args = process.argv.slice(2)
const envFlag = args.indexOf('--env')
const envPath =
  envFlag >= 0 && args[envFlag + 1]
    ? resolve(args[envFlag + 1])
    : process.env.MXDP_ENV_FILE ?? join(REPO_ROOT, '.env.local')
loadDotenv(envPath)

const getEnv = (key) => process.env[key]

function managementToken() {
  if (getEnv('SUPABASE_ACCESS_TOKEN')) return getEnv('SUPABASE_ACCESS_TOKEN')
  try {
    return execFileSync(
      'security',
      ['find-generic-password', '-s', KEYCHAIN_MGMT_SERVICE, '-a', KEYCHAIN_MGMT_ACCOUNT, '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim()
  } catch {
    throw new Error(
      'SUPABASE_ACCESS_TOKEN tidak ada di env dan keychain Supabase CLI tidak terbaca'
    )
  }
}

async function runSql(query) {
  const res = await fetch(`${MGMT_API}/v1/projects/${PROJECT_REF}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${managementToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`database/query → ${res.status}: ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : null
}

// ---------------------------------------------------------------------------
// PNG struk-transfer demo — digenerate (bukan berkas eksternal) agar seed
// mandiri. Latar terang + garis-garis abu menyerupai teks struk + satu
// blok "nominal". PNG valid: signature + IHDR + IDAT(deflate) + IEND.
// ---------------------------------------------------------------------------

function crc32(buf) {
  let table = crc32.table
  if (!table) {
    table = crc32.table = new Int32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c
    }
  }
  let c = -1
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function demoProofPng(width = 420, height = 560) {
  const px = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1)
    px[row] = 0 // filter: none
    for (let x = 0; x < width; x++) {
      const o = row + 1 + x * 3
      // Kertas struk: hampir putih dengan garis header gelap, beberapa baris
      // "teks" abu-abu, dan blok total yang lebih gelap.
      let v = 248
      if (y >= 40 && y < 64 && x > 60 && x < width - 60) v = 70
      const line = [110, 140, 170, 200, 230, 260, 330, 360]
      for (const ly of line) {
        if (y >= ly && y < ly + 12 && x > 40 && x < width - 40 - ((ly / 10) % 90)) {
          v = 120
        }
      }
      if (y >= 420 && y < 470 && x > 40 && x < width - 40) v = 90
      px[o] = v
      px[o + 1] = v
      px[o + 2] = v
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(px, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------------------------------------------------------------------------
// Storage upload via REST (service role — bucket privat tanpa policy publik)
// ---------------------------------------------------------------------------

async function uploadProof(bytes) {
  const base = getEnv('NEXT_PUBLIC_SUPABASE_URL')?.replace(/\/$/, '')
  const key = getEnv('SUPABASE_SERVICE_ROLE_KEY')
  if (!base || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY dibutuhkan untuk upload bukti')
  }
  const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${DEMO_STORAGE_PATH}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      'Content-Type': 'image/png',
      'x-upsert': 'true',
    },
    body: bytes,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`storage upload → ${res.status}: ${text.slice(0, 200)}`)
  }
}

async function deleteStorageObjects(paths) {
  const base = getEnv('NEXT_PUBLIC_SUPABASE_URL')?.replace(/\/$/, '')
  const key = getEnv('SUPABASE_SERVICE_ROLE_KEY')
  if (!base || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY dibutuhkan untuk menghapus storage object')
  }
  for (const name of paths) {
    const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${name}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${key}`, apikey: key },
    })
    if (!res.ok && res.status !== 404) {
      throw new Error(`hapus storage object ${name} → ${res.status}`)
    }
  }
}

// ---------------------------------------------------------------------------
// Subperintah
// ---------------------------------------------------------------------------

async function status() {
  const rows = await runSql(
    `SELECT id, invoice_id, status, bukti_url, created_at FROM public.payment_submissions WHERE seed_tag = '${SEED_TAG}' ORDER BY created_at`
  )
  console.log(`payment_submissions (seed_tag='${SEED_TAG}'): ${rows.length}`)
  for (const r of rows) {
    console.log(`  ${r.id} → invoice ${r.invoice_id} [${r.status}] ${r.bukti_url}`)
  }
  return rows
}

async function seed() {
  // Orang tua dummy → parent_user_id (auth.users), dan invoice harus SENT.
  const ctx = await runSql(
    `SELECT
       (SELECT u.id FROM auth.users u WHERE u.email = '${DEMO_PARENT_EMAIL}') AS parent_id,
       (SELECT i.status FROM public.invoices i WHERE i.id = '${DEMO_INVOICE_ID}') AS invoice_status`
  )
  const parentId = ctx[0]?.parent_id
  const invoiceStatus = ctx[0]?.invoice_status
  if (!parentId) {
    throw new Error(
      `Akun ${DEMO_PARENT_EMAIL} tidak ditemukan — jalankan 'npm run dummy:seed' dulu`
    )
  }
  if (invoiceStatus !== 'SENT') {
    throw new Error(
      `INV-DUMMY-001 berstatus ${invoiceStatus ?? 'null'} — butuh SENT (jalankan dummy:seed)`
    )
  }

  const png = demoProofPng()
  console.log(`bukti demo: ${png.length} byte PNG → ${BUCKET}/${DEMO_STORAGE_PATH}`)
  await uploadProof(png)

  const res = await runSql(
    `INSERT INTO public.payment_submissions
       (id, invoice_id, parent_user_id, note, bukti_url, status, seed_tag)
     VALUES (
       '${DEMO_SUBMISSION_ID}',
       '${DEMO_INVOICE_ID}',
       '${parentId}',
       'DUMMY — contoh konfirmasi: transfer BCA sisa SPP Des Rp200.000 (20/12)',
       '${DEMO_STORAGE_PATH}',
       'PENDING',
       '${SEED_TAG}'
     )
     ON CONFLICT (id) DO UPDATE
       SET status = 'PENDING',
           verified_by = NULL,
           verified_at = NULL,
           staff_note = NULL,
           updated_at = NOW()
     WHERE public.payment_submissions.status <> 'PENDING'
     RETURNING id`
  )
  if (res?.length) {
    console.log(`seed: submission ${DEMO_SUBMISSION_ID} PENDING pada INV-DUMMY-001`)
  } else {
    console.log('seed: submission demo sudah PENDING — idempoten, tidak ada perubahan')
  }
}

async function clean(yes) {
  if (!yes) {
    console.error('clean membutuhkan --yes (menghapus baris + objek storage bermarker)')
    process.exit(1)
  }
  const rows = await runSql(
    `SELECT id, bukti_url FROM public.payment_submissions WHERE seed_tag = '${SEED_TAG}'`
  )
  const paths = rows.map((r) => r.bukti_url).filter(Boolean)
  if (paths.length > 0) {
    await deleteStorageObjects(paths)
    console.log(`storage: ${paths.length} objek dihapus`)
  }
  const deleted = await runSql(
    `DELETE FROM public.payment_submissions WHERE seed_tag = '${SEED_TAG}' RETURNING id`
  )
  console.log(`clean: ${deleted.length} baris payment_submissions dihapus`)
}

const cmd = args[0]
try {
  if (cmd === 'seed') await seed()
  else if (cmd === 'status') await status()
  else if (cmd === 'clean') await clean(args.includes('--yes'))
  else {
    console.log('usage: payment-submission-seed.mjs seed|status|clean [--yes] [--env <path>]')
    process.exit(cmd ? 1 : 0)
  }
} catch (e) {
  console.error(`error: ${e.message}`)
  process.exit(1)
}
