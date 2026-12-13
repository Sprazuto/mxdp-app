#!/usr/bin/env node
/**
 * verify.mjs — pemeriksaan read-only pasca-deploy terhadap URL klien.
 *
 * Yang diperiksa:
 *   - GET /               → 200, HTML tidak mengandung "MXDP"
 *   - GET /admin          → 307 redirect ke /admin/login (tidak di-follow)
 *   - GET /robots.txt     → 200, berisi Disallow + Sitemap
 *   - GET /sitemap.xml    → 200, dokumen <urlset>
 *   - header CSP di /     → ada dan membuka default-src 'self'
 *   - POST /api/contact   → {}: 503 "mode demo" ATAU 400 (live, validasi
 *                           menolak sebelum insert — tidak ada baris dibuat)
 *   - POST /api/ppdb      → sama
 *
 * Pemakaian:
 *   node scripts/new-client/verify.mjs https://<domain-klien>
 */

const target = process.argv[2]?.replace(/\/+$/, '')
if (!target || !/^https?:\/\//.test(target)) {
  console.error('Pemakaian: node verify.mjs https://<domain-klien>')
  process.exit(2)
}

const results = []
const record = (name, pass, detail) => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

async function get(path, init) {
  return fetch(`${target}${path}`, { redirect: 'manual', ...init })
}

async function main() {
  // 1) Beranda 200 + brand
  try {
    const res = await get('/')
    const html = await res.text()
    record('GET / → 200', res.status === 200, `status ${res.status}`)
    record('brand: tanpa "MXDP"', !html.includes('MXDP'),
      html.includes('MXDP') ? 'string MXDP ditemukan di HTML' : 'bersih')
    record(
      'header CSP',
      (res.headers.get('content-security-policy') ?? '').startsWith("default-src 'self'"),
      'default-src \'self\' …'
    )
  } catch (err) {
    record('GET / → 200', false, err.message)
  }

  // 2) /admin → 307 ke /admin/login
  try {
    const res = await get('/admin')
    const location = res.headers.get('location') ?? ''
    record(
      'GET /admin → 307 /admin/login',
      res.status === 307 && location.includes('/admin/login'),
      `status ${res.status} → ${location || '(tanpa Location)'}`
    )
  } catch (err) {
    record('GET /admin → 307 /admin/login', false, err.message)
  }

  // 3) robots.txt
  try {
    const res = await get('/robots.txt')
    const body = await res.text()
    record(
      'GET /robots.txt',
      res.status === 200 && body.includes('Disallow') && body.includes('Sitemap:'),
      `status ${res.status}`
    )
  } catch (err) {
    record('GET /robots.txt', false, err.message)
  }

  // 4) sitemap.xml
  try {
    const res = await get('/sitemap.xml')
    const body = await res.text()
    record('GET /sitemap.xml', res.status === 200 && body.includes('<urlset'), `status ${res.status}`)
  } catch (err) {
    record('GET /sitemap.xml', false, err.message)
  }

  // 5) Mode demo/live API — POST body kosong: validasi menolak sebelum insert.
  for (const api of ['/api/contact', '/api/ppdb']) {
    try {
      const res = await fetch(`${target}${api}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const body = await res.json().catch(() => ({}))
      if (res.status === 503 && /mode demo/i.test(body.message ?? '')) {
        record(`POST ${api} → mode DEMO`, true, '503 — form demo, tidak ada baris ditulis')
      } else if (res.status === 400) {
        record(`POST ${api} → mode LIVE`, true, '400 — validasi menolak sebelum insert')
      } else if (res.status === 429) {
        record(`POST ${api} → mode LIVE`, true, '429 — rate limiter aktif')
      } else {
        record(`POST ${api}`, false, `status tak terduga ${res.status}`)
      }
    } catch (err) {
      record(`POST ${api}`, false, err.message)
    }
  }

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} pemeriksaan lolos untuk ${target}`)
  if (failed.length) process.exit(1)
}

main().catch((err) => {
  console.error(`Error: ${err.message}`)
  process.exit(1)
})
