/**
 * lib.mjs — helper murni untuk tooling provisioning (tanpa side effect,
 * aman diimpor dari node:test).
 */

/**
 * Ambil himpunan token kolom pertama dari output tabel CLI
 * (mis. `vercel env ls`, `vercel project ls`).
 *
 * Membandingkan nama harus PERSIS di kolom pertama — `startsWith` atau
 * `includes` salah (ADMIN_EMAIL akan dianggap ada padahal yang ada hanya
 * ADMIN_EMAILS). Baris prompt progres Vercel diawali `>` dan dilewati.
 */
export function tableFirstColumn(output) {
  const names = new Set()
  for (const line of output.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('>')) continue
    names.add(trimmed.split(/\s+/)[0])
  }
  return names
}

/**
 * Nama proyek dari output `vercel project ls`. Mode `--json` diprioritaskan
 * (bentuk `{projects: [{name, …}]}`); fallback parsing kolom pertama tabel
 * untuk output non-JSON (CLI lama/tty).
 */
export function projectNamesFromList(output) {
  try {
    const data = JSON.parse(output)
    const list = data?.projects ?? data
    if (Array.isArray(list)) {
      return new Set(list.map((p) => p?.name).filter(Boolean))
    }
  } catch { /* bukan JSON — fallback tabel */ }
  return tableFirstColumn(output)
}

/**
 * Env yang hanya milik provisioner — TIDAK boleh disalin ke env Vercel klien.
 * SUPABASE_ACCESS_TOKEN adalah token personal (menjangkau semua org akun);
 * membocorkannya ke proyek Vercel klien = kredensial lintas tenant.
 */
export const PROVISIONER_ONLY_ENV = new Set([
  'SUPABASE_ACCESS_TOKEN',
  'SUPABASE_DB_PASSWORD',
  'VERCEL_TOKEN',
  'ADMIN_USER_PASSWORD',
])

/** Jumlah file migrasi di supabase/migrations/ yang harus diterapkan. */
export const EXPECTED_MIGRATION_COUNT = 16

/**
 * Kolom registration_parents yang sah dibaca role `authenticated` — persis
 * yang direferensikan portal /dasbor (src/lib/parent/data.ts):
 * registration_id di SELECT list, parent_user_id di filter WHERE (privilege
 * kolom Postgres berlaku juga untuk kolom qual). Kolom audit `linked_by` dan
 * `linked_at` yang tidak dipakai portal TIDAK boleh terekspos (migrasi 12).
 */
export const REGISTRATION_PARENTS_READABLE = new Set(['registration_id', 'parent_user_id'])

/**
 * Periksa posture grant registration_parents untuk role `authenticated`.
 * @param {Array<{privilege_type?: string}|string>} tableGrants baris dari
 *   information_schema.role_table_grants (SELECT table-wide dilarang)
 * @param {Array<{column_name?: string}|string>} columnGrants baris dari
 *   information_schema.column_privileges untuk privilege_type='SELECT'
 * @returns {string[]} daftar pelanggaran — kosong berarti posture migrasi 12
 */
export function registrationParentsGrantViolations(tableGrants, columnGrants) {
  const violations = []
  for (const g of tableGrants ?? []) {
    const priv = typeof g === 'string' ? g : g.privilege_type
    if (priv === 'SELECT') violations.push('SELECT table-wide masih diberikan')
  }
  const cols = new Set((columnGrants ?? []).map((g) => (typeof g === 'string' ? g : g.column_name)))
  for (const col of REGISTRATION_PARENTS_READABLE) {
    if (!cols.has(col)) violations.push(`grant kolom ${col} hilang`)
  }
  for (const col of cols) {
    if (!REGISTRATION_PARENTS_READABLE.has(col)) violations.push(`kolom ${col} terekspos`)
  }
  return violations
}
