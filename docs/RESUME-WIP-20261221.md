# RESUME — pekerjaan MXDP yang diparkir (2026-12-21)

Semua worker dihentikan atas perintah owner karena kuota model habis. **Tidak ada pekerjaan yang hilang.**
Setiap jalur punya worktree hidup + commit WIP yang sudah di-push ke `origin`.

## Cara melanjutkan (untuk agent berikutnya)

1. Cek worktree masih ada: `git -C /Users/sprazuto/orca/workspaces/mxdp-app/<nama> log --oneline -3`
2. Lanjutkan di worktree itu (jangan bikin worktree baru — pekerjaan setengah jadi ada di sana).
3. Setelah selesai, buka PR ke `main` seperti biasa lalu tutup item Orca-nya.

Jangan `git rebase --abort` / hapus worktree. Kalau butuh model: config Devin sekarang `swe-2-flash-medium`
(`~/.config/devin/config.json` → `agent.model`).

## Status per jalur

| Item | Judul | Worktree | Branch | Commit WIP | PR |
|---|---|---|---|---|---|
| 241 | Pembayaran offline + verifikasi staf | `undine` | `Sprazuto/mxdp-pembayaran-offline` | `218ca6e` | — |
| 242 | Klaim anak oleh orang tua | `kelpfish` | `Sprazuto/mxdp-klaim-anak-via` | `ed65bc0` | — |
| 243 | Kalender akademik & agenda | `eider` | `Sprazuto/mxdp-kalender-akademik` | `6b00037` | — |
| 244 | Galeri/dokumentasi kegiatan | `seafan` | `Sprazuto/mxdp-galeri-dokumentasi-kegiatan` | `e946dd1` | — |
| 245 | Pesan dua arah ortu ↔ guru/staf | `squirrelfish` | `Sprazuto/mxdp-pesan-dua-arah` | `71c84f9` | **#69 MERGED** ✅ |
| 246 | Ekspor rekap absensi & keuangan | `manatee` | `Sprazuto/mxdp-ekspor-rekap-absensi` | `3110688` | **#68 MERGED** ✅ |
| 247 | Halaman legalitas publik | `selkie` | `wip/mxdp-halaman-legalitas-publik` | `3b9c1af` | **#67 OPEN — DIRTY (konflik)** |
| 248 | Tenant demo kedua (white-label) | `candlefish` | `Sprazuto/mxdp-tenant-demo-dua` | `3e1c5ff` | — |
| 249 | Audit performa/SEO lokal | `periwinkle` | `Sprazuto/mxdp-audit-seo-performa` | `f636bf5` | — |
| — | Fase lanjutan (CMS konten klien) | `butterflyray` | `Sprazuto/mxdp-fase-lanjutan` | `8410d04` | — |
| — | Zakiyatul Athfal (profil sekolah) | `mxdp-zakiyatul-athfal` | `fix/profile-photo-align-dec17` | `23d28dd` | — |

## Yang SUDAH selesai per jalur (jangan dikerjakan ulang)

### 241 — pembayaran offline (undine, 2556 baris, migrasi 018)
- `supabase/migrations/18_payment_submissions.sql` (261 baris) — tabel submission bukti bayar + RLS.
- Form ortu `components/parent/PaymentConfirmationForm.tsx`, panel staf `/staf/pembayaran`,
  form verifikasi `components/staff/SubmissionVerificationForm.tsx`, API route
  `api/staf/payment-proofs/[id]/route.ts`.
- Lib: `lib/billing/submission-core.ts` (+ test 124 baris), `submissions.ts`, `submission-actions.ts`.
- **Sisa:** migrasi 018 belum diterapkan ke DB live; uji RLS live belum; deploy kedua front belum.

### 242 — klaim anak (kelpfish, 1599 baris, migrasi 019)
- `supabase/migrations/19_registration_claim_codes.sql` (346 baris).
- `components/parent/ClaimChildForm.tsx`, `components/admin/ClaimCodePanel.tsx`, aksi admin/staf/ortu,
  `lib/claim.ts` + `claim-codes.ts` (+ test).
- **Sisa:** migrasi 019 belum live, uji RLS live, deploy.

### 243 — kalender akademik (eider, 1944 baris, migrasi 020)
- `supabase/migrations/20_calendar_events.sql` (234 baris) — nomor 20 sah; repo ini baru sampai 17 sebelum
  gelombang ini (18 pembayaran, 19 klaim, 20 kalender, 21 galeri, 22 pesan).
- `components/staff/CalendarManager.tsx`, `calendar-agenda-list.tsx`, `lib/calendar.ts` (+ test),
  `lib/staff/calendar-actions.ts`, halaman `/staf/agenda` + section di `/dasbor`.
- **Sisa:** migrasi belum live, RLS live, deploy.

### 244 — galeri (seafan, 3280 baris, migrasi 021)
- `supabase/migrations/21_gallery.sql` (284 baris) + storage bucket policy.
- `components/staff/GalleryAlbumForms.tsx`, `GalleryPhotoManager.tsx`, `GalleryLightbox.tsx`,
  `lib/gallery/{gallery,data,urls,compress}.ts` (+ test), `lib/staff/gallery-actions.ts` (428 baris).
- **Sisa:** bucket storage + migrasi live, uji unggah nyata, deploy.

### 247 — legalitas (selkie) — PR #67 OPEN, KONFLIK
- Branch worker sedang **rebase** ke `Sprazuto/mxdp-halaman-legalitas-publik` dan berhenti (`HEAD` detached).
  Commit WIP diselamatkan sebagai `wip/mxdp-halaman-legalitas-publik` (`3b9c1af`, sudah di-push).
- **Langkah pertama saat lanjut:** selesaikan rebase/fetch ulang di `selkie`, atau buat branch baru dari
  `origin/main` + cherry-pick `3b9c1af`, lalu perbaiki konflik PR #67 (status DIRTY).

### 248 — tenant demo (candlefish) — **SUDAH LIVE PUBLIK**
- **Demo live: https://mxdp-demo.vercel.app** (Sanity dataset terpisah `mxdp-demo`).
- `docs/DEMO-TENANT.md` (73 baris runbook), `scripts/demo-tenant-seed.mjs` (547 baris),
  `scripts/new-client/provision.mjs` (+82), ketiga halaman login diberi status nonaktif rapi.
- **Keputusan owner:** demo publik TANPA DB — jangan buat project Supabase kedua. Sisa pekerjaan hanya
  verifikasi isolasi dua arah + laporan URL (sudah live).

### 249 — audit performa/SEO (periwinkle, 240 baris)
- `lib/site.ts` (+62) helper SEO, `JsonLd.tsx` (+31) structured data, `lazy-admission-forms.tsx`
  (dynamic import form PPDB), `profile-map*.tsx` (peta lazy), `turnstile-widget.tsx` (lazy),
  `lib/geo.ts`, `robots.ts`, `globals.css` (+12).
- **Sisa:** jalankan Lighthouse lokal di kedua host, catat skor sebelum/sesudah di PR, deploy.

### butterflyray — fase lanjutan CMS
- `scripts/client-content.mjs` (762 baris!) + 285 baris test — tooling konten per-klien dari Sanity.
- `sanity/schemas/{homePage,program}.ts`, `sanity/templates.ts`, `sanity.config.ts`,
  `src/content/defaults.ts` (+ test), `src/lib/sanity/queries.ts`, halaman publik disesuaikan.
- **Sisa:** jalankan tooling ke klien nyata, verifikasi build, PR.

### mxdp-zakiyatul-athfal — profil sekolah (bukan item Orca, kerja lepas)
- `fix/profile-photo-align-dec17`: perbaikan foto profil + `scripts/update-dapodik-2026.mjs`,
  banyak `_backups/` (dataset Sanity pra-perubahan) ikut ter-commit.

## Aturan yang tetap berlaku

- Migrasi 018–021 **belum pernah diterapkan** ke DB live mana pun. Jangan klaim "live" sebelum
  `supabase migration list` membuktikan versinya tercatat.
- Item Orca 241–249 semuanya `Waiting` dengan catatan cara melanjutkan; ubah ke `In progress` saat
  benar-benar dipegang worker.
- Jangan sentuh `main` langsung; PR seperti biasa.
