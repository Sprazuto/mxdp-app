#!/usr/bin/env node
/**
 * check-env.mjs — validasi file env klien untuk provisioning.
 *
 * Memeriksa bahwa setiap variabel wajib ada dan formatnya masuk akal.
 * Hanya mencetak NAMA variabel yang hilang/invalid — nilai tidak pernah
 * dicetak, tidak peduli apapun isinya.
 *
 * Pemakaian:
 *   node scripts/new-client/check-env.mjs <path-ke-file-env>
 *   node scripts/new-client/check-env.mjs --list   # tampilkan spesifikasi
 *
 * Fungsi parsing/validasi diekspor agar bisa diuji dengan node:test.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PROVISIONER_ONLY_ENV } from './lib.mjs'

const RE = {
  email: /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/,
  url: /^https?:\/\/\S+$/,
  supabaseUrl: /^https:\/\/[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.supabase\.co\/?$/,
  // Kunci Supabase klasik berupa JWT (eyJ…); format baru sb_publishable_/sb_secret_.
  supabaseKey: /^(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|sb_(publishable|secret)_[A-Za-z0-9_-]+)$/,
  sanityProjectId: /^[a-z0-9][a-z0-9_-]{1,30}$/,
  sanityDataset: /^[a-z0-9][a-z0-9_-]*$/,
  sanityApiVersion: /^v?\d{4}-\d{2}-\d{2}$/,
  sanityToken: /^sk[A-Za-z0-9]{20,}$/,
  resendKey: /^re_[A-Za-z0-9_]{8,}$/,
  nonEmpty: /\S/,
}

function emailList(value) {
  const emails = value.split(',').map((e) => e.trim()).filter(Boolean)
  return emails.length > 0 && emails.every((e) => RE.email.test(e))
}

/**
 * Spesifikasi variabel. `required` = provisioning gagal tanpanya.
 * `check` mengembalikan string alasan saat invalid, null saat ok.
 */
export const ENV_SPEC = [
  { name: 'NEXT_PUBLIC_SUPABASE_URL', required: true, check: (v) => (RE.supabaseUrl.test(v) ? null : 'harus https://<ref>.supabase.co') },
  { name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', required: true, check: (v) => (RE.supabaseKey.test(v) ? null : 'harus key Supabase (JWT atau sb_publishable_…)') },
  { name: 'SUPABASE_SERVICE_ROLE_KEY', required: true, check: (v) => (RE.supabaseKey.test(v) ? null : 'harus key Supabase (JWT atau sb_secret_…)') },
  { name: 'ADMIN_EMAILS', required: true, check: (v) => (emailList(v) ? null : 'harus daftar email dipisah koma') },
  { name: 'NEXT_PUBLIC_SANITY_PROJECT_ID', required: true, check: (v) => (RE.sanityProjectId.test(v) ? null : 'id proyek Sanity (huruf kecil/angka)') },
  { name: 'NEXT_PUBLIC_SANITY_DATASET', required: true, check: (v) => (RE.sanityDataset.test(v) ? null : 'nama dataset (huruf kecil, mis. production)') },
  { name: 'NEXT_PUBLIC_SANITY_API_VERSION', required: true, check: (v) => (RE.sanityApiVersion.test(v) ? null : 'format YYYY-MM-DD') },
  { name: 'SANITY_API_TOKEN', required: false, check: (v) => (RE.sanityToken.test(v) ? null : 'token Sanity diawali sk…') },
  { name: 'RESEND_API_KEY', required: false, check: (v) => (RE.resendKey.test(v) ? null : 'key Resend diawali re_') },
  { name: 'RESEND_FROM_EMAIL', required: false, check: (v) => (RE.email.test(v) ? null : 'harus alamat email') },
  { name: 'ADMIN_EMAIL', required: false, check: (v) => (RE.email.test(v) ? null : 'harus alamat email') },
  { name: 'GOOGLE_SITE_VERIFICATION', required: false, check: (v) => (RE.nonEmpty.test(v) ? null : 'tidak boleh kosong bila di-set') },
  { name: 'NEXT_PUBLIC_SITE_URL', required: false, check: (v) => (RE.url.test(v) ? null : 'harus URL http(s)') },
  { name: 'NEXT_PUBLIC_SITE_NAME', required: false, check: (v) => (RE.nonEmpty.test(v) ? null : 'tidak boleh kosong') },
  { name: 'NEXT_PUBLIC_SITE_TAGLINE', required: false, check: (v) => (RE.nonEmpty.test(v) ? null : 'tidak boleh kosong') },
  { name: 'NEXT_PUBLIC_DEMO_FORMS', required: false, check: (v) => (/^(true|false)$/.test(v) ? null : "harus 'true' atau 'false'") },
  { name: 'NEXT_PUBLIC_APP_URL', required: false, check: (v) => (RE.url.test(v) ? null : 'harus URL http(s)') },
  { name: 'NEXT_PUBLIC_APP_NAME', required: false, check: (v) => (RE.nonEmpty.test(v) ? null : 'tidak boleh kosong') },
  { name: 'NEXT_PUBLIC_VERCEL_URL', required: false, check: (v) => (RE.nonEmpty.test(v) ? null : 'tidak boleh kosong') },
  { name: 'NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', required: false, check: (v) => (/^[a-z0-9_-]+$/i.test(v) ? null : 'cloud name Cloudinary') },
  { name: 'CLOUDINARY_API_KEY', required: false, check: (v) => (/^[A-Za-z0-9_-]+$/.test(v) ? null : 'API key Cloudinary') },
  { name: 'CLOUDINARY_API_SECRET', required: false, check: (v) => (/^[A-Za-z0-9_-]+$/.test(v) ? null : 'API secret Cloudinary') },
]

/**
 * Parse isi file dotenv → Map<name, value>.
 * Mendukung: komentar `#`, `export KEY=`, nilai kosong, nilai berkutip
 * '…'/"…" (tanpa escape processing — dotenv kita tidak memakainya), CRLF.
 * Baris tanpa `=` diabaikan.
 */
export function parseEnvFile(content) {
  const vars = new Map()
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!match) continue
    let value = match[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1)
    }
    vars.set(match[1], value)
  }
  return vars
}

/**
 * Validasi Map variabel terhadap ENV_SPEC.
 * @returns {{missing: string[], invalid: {name: string, reason: string}[]}}
 */
export function validateEnv(vars, spec = ENV_SPEC) {
  const missing = []
  const invalid = []
  for (const entry of spec) {
    const value = vars.get(entry.name)
    const isSet = typeof value === 'string' && value.trim().length > 0
    if (!isSet) {
      if (entry.required) missing.push(entry.name)
      continue
    }
    const reason = entry.check?.(value.trim())
    if (reason) invalid.push({ name: entry.name, reason })
  }
  return { missing, invalid }
}

function main() {
  const args = process.argv.slice(2)
  if (args.includes('--list')) {
    for (const e of ENV_SPEC) {
      console.log(`${e.required ? 'WAJIB   ' : 'opsional'} ${e.name}`)
    }
    return
  }
  const envPath = args.find((a) => !a.startsWith('-'))
  if (!envPath) {
    console.error('Pemakaian: node scripts/new-client/check-env.mjs <file-env>')
    process.exit(2)
  }
  let content
  try {
    content = readFileSync(envPath, 'utf8')
  } catch {
    console.error(`Tidak bisa membaca file env: ${envPath}`)
    process.exit(2)
  }
  const vars = parseEnvFile(content)
  for (const name of vars.keys()) {
    if (PROVISIONER_ONLY_ENV.has(name) && vars.get(name)?.trim()) {
      console.log(`INFO      ${name} — khusus provisioner; tidak disalin ke Vercel`)
    }
  }
  const { missing, invalid } = validateEnv(vars)
  if (missing.length === 0 && invalid.length === 0) {
    console.log(`OK — ${envPath} memuat semua variabel wajib dengan format valid.`)
    return
  }
  for (const name of missing) console.log(`HILANG    ${name}`)
  for (const { name, reason } of invalid) console.log(`INVALID   ${name} — ${reason}`)
  process.exit(1)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
}
