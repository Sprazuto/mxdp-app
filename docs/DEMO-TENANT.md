# Tenant Demo Kedua — KB Cerita Ceria (white-label proof)

Catatan eksekusi runbook `docs/NEW-CLIENT.md` (PR #54) untuk tenant demo
fiktif **KB Cerita Ceria** (`mxdp-demo`), dikerjakan 2026-12-21 di branch
`Sprazuto/mxdp-tenant-demo-dua`.

Status per langkah runbook (§3):

| Runbook | Status | Keterangan |
|---|---|---|
| §3.1 Proyek Supabase | **BLOCKED** | `supabase projects create mxdp-demo` → `Forbidden`; PAT `SUPABASE_ACCESS_TOKEN` yang ada hanya punya scope baca (projects list + api-keys GET lolos, POST /v1/projects ditolak). Kuota free tier memungkinkan 2 proyek aktif, jadi blokirnya scope token, bukan kuota. Menunggu PAT ber-scope write atau pembuatan manual via dashboard. |
| §3.2 Migrasi | pending | Akan diterapkan 01–**17** (runbook masih menyebut 01–12 — lihat gap). |
| §3.3 Verifikasi RLS | pending | Mengikuti §3.2. |
| §3.4 Auth config | pending | `disable_signup`, `site_url`, `uri_allow_list` via Management API. |
| §3.5 Dataset Sanity + CORS | done | Dataset `demo` di project Sanity `soxlvdnq` (sama dengan tenant zakiyatul — deviasi yang diizinkan task: dataset terpisah, bukan project terpisah). Origin `https://mxdp-demo.vercel.app` sudah di CORS dengan `allowCredentials`. |
| §3.6 Env identity | done | `NEXT_PUBLIC_SITE_NAME=KB Cerita Ceria`, `NEXT_PUBLIC_SITE_URL=https://mxdp-demo.vercel.app`, `NEXT_PUBLIC_DEMO_FORMS=true`. |
| §3.7 Proyek Vercel + env | done (sebagian) | Proyek `mxdp-demo` (prj_QygqlgH4Ikrc1fANczZcI0exULPp, team_zbwxiPlX4LML3aCZt0C1oMQl) dibuat & env non-Supabase terisi. Env Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) **belum** — menunggu §3.1. |
| §3.8 Deploy pertama | done | `mxdp-demo.vercel.app` live (HTTP 200). Deploy via `vercel deploy --prod` dengan linkage `VERCEL_ORG_ID`/`VERCEL_PROJECT_ID`; `.vercel/` repo tidak disentuh. |
| §3.9 User admin | pending | Menunggu Supabase (§3.1). `ADMIN_EMAILS=admin@mxdp.id` sudah terisi di Vercel. |
| §3.10 Konten Sanity | done | `scripts/demo-tenant-seed.mjs --env clients/mxdp-demo/.env.local` mengisi dataset `demo`: siteSettings, homePage (semua bagian), 3 program, 4 facility, 4 teacher, 8 aset gambar pastel buatan lokal. Guard script menolak dataset `production`. Total 33 dokumen. |
| §3.11 Demo forms | done | `NEXT_PUBLIC_DEMO_FORMS=true` — `POST /api/contact` menjawab mode demo tanpa menulis. Dipertahankan `true` selama tenant demo (form tidak boleh menulis ke mana pun). |
| §3.13 verify.mjs | pending | Jalankan setelah Supabase env terisi. |
| §3.14 Webhook revalidate | pending | `SANITY_REVALIDATE_SECRET` sudah di Vercel; webhook GROQ di dataset `demo` belum dibuat. |
| §3.15 Onboarding orang tua | pending | Mengikuti Supabase. |

## Gap runbook yang ditemukan

1. **Migrasi kedaluwarsa**: runbook & `EXPECTED_MIGRATION_COUNT` menyebut
   migrasi 01–12, tetapi `supabase/migrations/` kini berisi 01–**17**
   (staff roles, cuti, jadwal mengajar, laporan perkembangan, pengumuman).
   `provision.mjs` menerapkan semua file `.sql` yang ada (benar), tetapi
   teks runbook §3.2/§5 masih "01..12" dan query verifikasi §3.3 tidak
   mencakup tabel migrasi 13–17 (`staff`, `leave_requests`,
   `teaching_schedules`, `progress_reports`, `staff_announcements`).
2. **`sanity` step butuh login interaktif**: `provision.mjs` langkah
   `sanity-dataset-cors` memanggil `npx sanity datasets/cors` yang gagal
   tanpa `sanity login` (browser). Padahal `SANITY_API_TOKEN` di file env
   klien cukup untuk Management API. **Diperbaiki**: step kini mencoba
   Management API dulu bila token ada, fallback ke CLI.
3. **Api-keys Supabase tidak di-fetch otomatis**: setelah `projects create`,
   `provision.mjs` tidak mengambil anon/service_role key — operator harus
   mengisi `clients/<slug>/.env.local` manual (Management API
   `GET /v1/projects/<ref>/api-keys`) sebelum langkah `vercel-project`,
   kalau tidak env Supabase tidak pernah sampai ke Vercel.
4. **Urutan env vs deploy**: file env klien divalidasi (`env-check`) sebelum
   proyek Supabase ada, sehingga variabel Supabase selalu "belum valid" pada
   pass pertama — harmless (hanya peringatan), tapi membingungkan.
5. **`supabase projects create` butuh PAT scope write** — layak dicatat di
   §1 prasyarat: token hanya-baca tidak bisa membuat proyek.

## Isolasi yang sudah terbukti

- **Sanity (CMS)**: dataset `demo` vs `production` di project `soxlvdnq`.
  - `siteSettings.siteName`: production = "Zakiyatul Athfal", demo = "KB Cerita Ceria".
  - Query `name match '*Cerita*'` di production → `[]`; `'*Zakiyatul*'` di demo → `[]`.
  - Halaman live: `mxdp.vercel.app` hanya memuat "Zakiyatul" (0 "Cerita Ceria");
    `mxdp-demo.vercel.app` hanya "Cerita Ceria" (0 "Zakiyatul").
- **Vercel**: proyek terpisah `mxdp-demo`, env `NEXT_PUBLIC_SITE_*` menunjuk
  identitas demo; tidak ada `.vercel/` link di repo.
- **Supabase**: BELUM — menunggu project terpisah (lihat blocker di atas).
  Demo tidak boleh pointing ke project `xfuhblvopseswfownnmf` (itu data
  zakiyatul).

## Deviasi yang disetujui task

- Dataset Sanity `demo` berada di **project Sanity yang sama** (`soxlvdnq`)
  dengan tenant zakiyatul, bukan project Sanity baru — task mengizinkan
  "dataset demo di project Sanity yang ada bila free-tier mengizinkan".
  Runbook §2 menyebut project id Sanity tidak boleh dibagi; untuk demo
  ini disimpang secara sadar. Konsekuensi: token Sanity & Studio sama,
  isolasi konten murni level dataset.
- `NEXT_PUBLIC_DEMO_FORMS` dibiarkan `true` (bukan go-live) — tenant demo
  tidak menulis form ke DB mana pun.
