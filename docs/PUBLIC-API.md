# Public API v1 (read-only)

REST API publik yang menyajikan **data yang sama persis dengan yang dirender
halaman situs** — dari Sanity CMS dengan fallback `src/content/defaults.ts`
saat CMS kosong/tidak terkonfigurasi. Cocok untuk integrator, widget
eksternal, atau aplikasi mobile pihak ketiga.

- **Sifat:** read-only. Hanya `GET`, `HEAD`, `OPTIONS`.
- **Base path:** `/api/public/v1`
- **Auth:** tidak ada — semua data sudah publik di situs.
- **Envelope sukses:** `{ "data": ... }`
- **Envelope error:** `{ "error": { "code": "<code>", "message": "<msg>" } }`

## Endpoint

| Method | Path | Isi |
| ------ | ---- | --- |
| GET | `/api/public/v1` | Indeks API: versi + daftar endpoint |
| GET | `/api/public/v1/site` | Identitas situs publik: nama, tagline, deskripsi, kontak (email/telepon/WhatsApp/alamat/peta/jam), logo/favicon, tema, sosial media, SEO |
| GET | `/api/public/v1/programs` | Daftar program aktif (seperti kartu program di homepage): judul, slug, deskripsi, kelompok usia, durasi, fitur, jadwal, biaya, syarat, `imageUrl` |
| GET | `/api/public/v1/admissions` | Alur admisi: langkah pendaftaran, syarat, catatan jadwal/biaya, label, dan kanal kontak publik (termasuk `whatsappVisitUrl` siap pakai) |

### Contoh

```sh
# Indeks API
curl -s https://<host>/api/public/v1 | jq

# Identitas & kontak situs
curl -s https://<host>/api/public/v1/site | jq '.data.contact'

# Daftar program
curl -s https://<host>/api/public/v1/programs | jq '.data[].title'

# Langkah admisi + kanal kontak
curl -s https://<host>/api/public/v1/admissions | jq '.data.steps'

# Validasi cache sisi klien (304 tanpa body)
ETAG=$(curl -sD- -o /dev/null https://<host>/api/public/v1/site | awk '/^etag:/ {print $2}' | tr -d '\r')
curl -s -o /dev/null -w '%{http_code}\n' -H "If-None-Match: $ETAG" https://<host>/api/public/v1/site
```

## Kebijakan

### CORS
`Access-Control-Allow-Origin: *` (tanpa credentials). Dipilih karena seluruh
payload sudah publik di HTML situs — API hanya membuatnya machine-readable.
Tidak ada cookie/session yang terlibat, sehingga wildcard tidak membuka
kebocoran apa pun. `OPTIONS` preflight menjawab `GET, HEAD, OPTIONS`.

### Caching & ETag
Setiap respons membawa:

- `ETag: "<sha256 body>"` — kirim balik via `If-None-Match` untuk `304`.
- `Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=600`
  — browser 60 detik, CDN 5 menit, stale-while-revalidate 10 menit.

Data di belakangnya tetap mengikuti ISR Sanity (`revalidate: 3600` +
webhook `/api/revalidate`), jadi publish konten baru tampak paling lambat
±5 menit di cache CDN.

### Rate limit
60 request/IP/menit (scope `public-api`), enforced terdistribusi via
`src/lib/rate-limit.ts` (Postgres RPC `check_rate_limit`, degrade ke
instance-local bila Supabase tidak tersedia). Saat terlampaui:

```json
{ "error": { "code": "rate_limited", "message": "Too many requests. Retry after the Retry-After interval." } }
```

dengan status `429` + header `Retry-After: <detik>`.

### Kode error

| Status | `error.code` | Arti |
| ------ | ------------ | ---- |
| 405 | `method_not_allowed` | API read-only; hanya GET/HEAD/OPTIONS |
| 429 | `rate_limited` | Budget per-IP habis; lihat `Retry-After` |
| 500 | `internal_error` | Kegagalan tak terduga; tidak ada detail internal yang bocor |

### Privasi & higienisasi
Serializer (`src/lib/public-api/serializers.ts`) membuang seluruh field
internal/provenance sebelum respons keluar: `_id`, `_type`, `_ref`,
`isActive`, `order`, objek gambar Sanity mentah, dan blok Portable Text.
Gambar hanya keluar sebagai URL CDN teresolusi. Token `{site}` di-copy
di-interpolasi dan marker `*emphasis*` dibersihkan, sehingga teks sama
persis dengan yang tampil di halaman.
