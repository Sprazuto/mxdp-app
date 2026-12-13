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
