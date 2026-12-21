# Runbook Provisioning Klien Baru

Panduan ini menjelaskan cara meluncurkan template ini untuk satu klien sekolah
baru. Model deployment: **satu deploy per klien** — setiap klien mendapatkan
proyek Vercel, proyek Supabase, dan dataset Sanity sendiri dari codebase yang sama.

Tooling pendamping ada di `scripts/new-client/`:

- `check-env.mjs` — memvalidasi file env klien (nama variabel saja, nilai tidak pernah dicetak).
- `provision.mjs` — orkestrasi langkah-langkah di bawah. **Dry-run secara default**; eksekusi nyata hanya dengan `--apply`.
- `verify.mjs` — pemeriksaan read-only terhadap URL yang sudah deploy.

Konfigurasi klien dideskripsikan oleh `clients/<slug>.json`
(lihat `clients/example.json` dan `clients/schema.json`).

---

## 1. Prasyarat

| Prasyarat | Keterangan |
|---|---|
| Node.js >= 20 (direkomendasikan 22) | Untuk menjalankan tooling dan `npx` |
| Akun Supabase + organisasi | https://supabase.com/dashboard — perlu `supabase` CLI login (`supabase login`) |
| Akun Sanity | https://www.sanity.io/manage — perlu `npx sanity@6.20.0 login` |
| Akun Vercel (Hobby / tim) | https://vercel.com — login via `npx vercel@68.6.0 login` |
| `supabase` CLI | https://supabase.com/docs/guides/cli |
| Personal access token Supabase (opsional tapi direkomendasikan) | https://supabase.com/dashboard/account/tokens — dipakai langkah verifikasi RLS & konfigurasi Auth via Management API; ekspor sebagai `SUPABASE_ACCESS_TOKEN` di shell, **jangan** taruh di file repo |
| Akun Resend (opsional) | https://resend.com — hanya jika email notifikasi dipakai |
| Hak edit repo | Hanya untuk mengubah template; identitas klien diatur lewat env vars + Sanity, tanpa edit kode |

Versi CLI yang dipakai provisioning dipin: `sanity@6.20.0` (mengikuti versi di
repo) dan `vercel@68.6.0` (rilis >= 7 hari sebelum adopsi; perbarui dengan
sengaja, jangan pakai `latest`).

---

## 2. Akun & nilai yang harus dikumpulkan dulu

**Model kepemilikan:** arsitektur target adalah sumber daya **milik klien
yang terpisah** — setiap klien mendapat proyek Vercel, proyek Supabase, dan
proyek Sanity-nya sendiri, bukan satu proyek besar yang dibagi. Isi
`supabaseOrgId` / `vercelScope` / akun Sanity di `clients/<slug>.json`
dengan org/scope milik klien bila klien punya akun sendiri (operator
ditambahkan sebagai member), atau org operator bila sumber daya ditagihkan
lewat akun operator — keputusan owner per klien. Yang tidak bisa
dinegosiasikan: **tidak ada dua klien yang berbagi project ref Supabase,
project id Sanity, atau proyek Vercel yang sama.**

Sebelum mulai, siapkan:

1. **Slug klien** — huruf kecil, tanpa spasi (mis. `sekolah-ceria`). Dipakai
   untuk nama proyek Vercel/Supabase, folder `clients/<slug>/`, dan URL awal
   `https://<slug>.vercel.app`.
2. **Daftar email admin** — siapa yang boleh membuka `/admin` (masuk ke
   `ADMIN_EMAILS`).
3. **Email + password admin pertama** — user dibuat di Supabase Auth; password
   sementara lewat env `ADMIN_USER_PASSWORD` saat provisioning (tidak dicatat).
4. **`SUPABASE_DB_PASSWORD`** — password database untuk proyek baru, disediakan
   lewat env shell saat `provision.mjs --apply` (tidak dicatat di log).
5. **Proyek Sanity klien** — buat sekali di https://www.sanity.io/manage
   (atau `npx sanity@6.20.0 projects create`), lalu isi `sanityProjectId` di
   config. Datasetnya dibuat pada langkah 3.5.
6. File env klien `clients/<slug>/.env.local` — salin dari `.env.local.example`
   lalu isi nilai nyata. Folder `clients/<slug>/` diabaikan git; jangan commit.

Buat `clients/<slug>.json` dari `clients/example.json`, lalu:

```sh
node scripts/new-client/check-env.mjs clients/<slug>/.env.local
node scripts/new-client/provision.mjs --config clients/<slug>.json          # dry-run
node scripts/new-client/provision.mjs --config clients/<slug>.json --apply  # eksekusi
```

`provision.mjs` menjalankan langkah satu per satu dengan konfirmasi, memeriksa
idempotensi sebelum setiap mutasi, dan menulis log ke
`clients/<slug>/provision-log.md` (tanpa nilai rahasia).

---

## 3. Urutan langkah provisioning

Urutan ini penting — misalnya env vars Vercel tidak bisa diisi sebelum proyek
Supabase/Sanity ada, dan verifikasi RLS harus dilakukan sebelum go-live.

### 3.1 Buat proyek Supabase

```sh
supabase projects create <slug> --org-id <ORG_ID> --region ap-southeast-1 --db-password "$SUPABASE_DB_PASSWORD"
```

Catat **project ref** dari output (atau `supabase projects list`). Region:
pilih yang terdekat dengan pengguna (Indonesia → `ap-southeast-1`).
Proyek baru butuh beberapa menit sampai aktif — tunggu status
`ACTIVE_HEALTHY` di `supabase projects list` sebelum menerapkan migrasi.

Ambil **anon key** dan **service_role key** untuk file env — dashboard
**Settings → API**, atau read-only lewat Management API:

```sh
curl "https://api.supabase.com/v1/projects/<REF>/api-keys" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN"
```

### 3.2 Terapkan migrasi `supabase/migrations/01..12`

**Jangan jalankan `supabase link`** — link menulis state ke `supabase/.temp/`
di checkout ini, sehingga perintah `supabase` berikutnya dari repo ini tertuju
ke proyek klien. Terapkan migrasi tanpa menautkan repo:

```sh
# Path A — push langsung ke DB klien (password lewat env shell, tidak dicatat):
supabase db push --db-url "postgresql://postgres:$SUPABASE_DB_PASSWORD@db.<REF>.supabase.co:5432/postgres"
```

Catatan: `db push` mengharapkan nama file berversi timestamp; jika gagal (atau
koneksi Postgres langsung tidak tersedia), gunakan Path B — terapkan tiap file
`01..12` lewat SQL editor dashboard atau Management API:

```sh
curl -X POST "https://api.supabase.com/v1/projects/<REF>/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\": \"<isi file migrasi>\"}"
```

Dua belas migrasi membuat: `inquiries` (01), `registrations` (02),
`rate_limit_buckets` + RPC `check_rate_limit` (03), penguncian RLS data
pelamar (04), `registration_documents` + bucket Storage privat
`ppdb-documents` (05), trigger batas dokumen atomik
`registration_documents_limit` (06), `registration_parents` — tabel
kepemilikan akun orang tua ↔ pendaftaran untuk dasbor `/dasbor` (07),
`invoices` + `invoice_payments` — tagihan internal + pembayaran manual (08),
`attendance_entries` — catatan kehadiran harian (09), `activity_posts` +
`activity_post_targets` — posting aktivitas harian untuk orang tua (10), dan
penguncian `FOR UPDATE` di trigger `invoice_payment_guard` — penjaga
kelebihan pembayaran atomik `payment_exceeds_balance` (11), dan grant SELECT
per-kolom pada `registration_parents` — hanya `registration_id` +
`parent_user_id` yang dibaca portal, sehingga kolom audit `linked_by` (dan
`linked_at`) tidak lagi bisa dipilih role `authenticated` (12).
`provision.mjs --apply` mencoba Path A lalu otomatis fallback ke Path B per
file; Management API juga cara yang dipakai saat migrasi 04 dan 05 pertama
kali diterapkan (lihat catatan di tiap file).

### 3.3 Verifikasi RLS & rate limiter

Jalankan SQL read-only ini (SQL editor atau Management API):

```sql
SELECT tablename, policyname, cmd FROM pg_policies
  WHERE schemaname = 'public' ORDER BY 1, 2;
SELECT proname FROM pg_proc WHERE proname = 'check_rate_limit';
SELECT relname, relrowsecurity FROM pg_class
  WHERE relname IN ('inquiries', 'registrations', 'rate_limit_buckets', 'registration_documents', 'registration_parents', 'invoices', 'invoice_payments', 'attendance_entries', 'activity_posts', 'activity_post_targets');
SELECT table_name, column_name FROM information_schema.column_privileges
  WHERE grantee = 'authenticated' AND privilege_type = 'SELECT'
    AND table_name IN ('invoices', 'invoice_payments', 'attendance_entries', 'activity_posts', 'activity_post_targets', 'registration_parents')
  ORDER BY 1, 2;
SELECT privilege_type FROM information_schema.role_table_grants
  WHERE grantee = 'authenticated' AND table_name = 'registration_parents';
SELECT id, public, file_size_limit, allowed_mime_types
  FROM storage.buckets WHERE id = 'ppdb-documents';
SELECT tgname FROM pg_trigger
  WHERE tgname IN ('invoice_lifecycle', 'invoice_payment_guard');
SELECT proname FROM pg_proc
  WHERE proname = 'enforce_invoice_payment_guard'
    AND prosrc LIKE '%payment_exceeds_balance%';
```

Yang diharapkan:

- `pg_policies` hanya berisi policy **INSERT** publik (`Allow public insert …`)
  untuk `inquiries` dan `registrations`, plus tujuh policy **SELECT** portal
  orang tua dari migrasi 07–10: `Parents read own registration links`
  (`registration_parents`), `Linked parents read own registrations`
  (`registrations`), `Linked parents read published invoices` (`invoices`),
  `Linked parents read payments of visible invoices` (`invoice_payments`),
  `Linked parents read own attendance` (`attendance_entries`), `Parents read
  published activities for linked registrations` (`activity_posts`) dan
  `Parents read activity targets for linked registrations`
  (`activity_post_targets`). Tidak ada policy UPDATE/DELETE.
- Grant `SELECT` ke `authenticated` pada `invoices`/`invoice_payments`/
  `attendance_entries`/`activity_posts`/`registration_parents` bersifat
  **per-kolom** (migrasi 08–10 dan 12): kolom bisnis saja — kolom audit admin
  `created_by`,
  `status_changed_by` (`invoices`), `recorded_by` (`invoice_payments`),
  `created_at`, `updated_at`, `recorded_by`, `updated_by`
  (`attendance_entries`), `created_by`, `updated_at` (`activity_posts`) dan
  `linked_by`, `linked_at` (`registration_parents`) **tidak** muncul di
  `column_privileges`. Untuk `registration_parents`, `column_privileges` hanya
  berisi `registration_id` + `parent_user_id` dan `role_table_grants` kosong —
  tidak ada sisa grant table-wide dari migrasi 07 (migrasi 12).
- `check_rate_limit` ada (dipakai `src/lib/rate-limit.ts` via service role).
- Trigger `invoice_lifecycle` dan `invoice_payment_guard` ada; fungsi
  `enforce_invoice_payment_guard` memuat `payment_exceeds_balance` (migrasi
  11 — penjaga kelebihan pembayaran atomik di level DB).
- `relrowsecurity = true` untuk kesepuluh tabel; `rate_limit_buckets`,
  `registration_documents`, `invoices`, `invoice_payments`,
  `attendance_entries`, `activity_posts` dan `activity_post_targets` tanpa
  policy INSERT/UPDATE/DELETE sama sekali (hanya service_role yang menembus).
- Bucket `ppdb-documents` ada dengan `public = false` (privat — dokumen PPDB
  tidak pernah bisa dijangkau lewat URL publik), `file_size_limit = 4194304`
  (4 MiB), dan `allowed_mime_types` = `application/pdf`, `image/jpeg`,
  `image/png`, `image/webp`. Tidak ada policy `storage.objects` — hanya
  service_role yang membaca/menulis objeknya.

### 3.4 Matikan signup publik + set site_url & redirect allowlist

Konfigurasi Auth tidak bisa diekspresikan lewat SQL — gunakan dashboard
(**Authentication → Sign In / Providers** matikan *Allow new users to sign up*,
dan **URL Configuration**) atau Management API:

```sh
curl -X PATCH "https://api.supabase.com/v1/projects/<REF>/config/auth" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "disable_signup": true,
    "site_url": "https://<slug>.vercel.app",
    "uri_allow_list": "https://<slug>.vercel.app,https://<slug>.vercel.app/**,http://localhost:3000,http://localhost:3000/**"
  }'
```

`disable_signup: true` memastikan hanya akun yang dibuat owner yang ada;
`uri_allow_list` membatasi redirect auth ke domain klien + localhost dev.
Wildcard `/**` sudah mencakup `/pendaftaran/atur-sandi` — rute itu dipakai
sebagai `redirectTo` saat admin membuat tautan atur kata sandi orang tua
(lihat 3.15). Bila daftar dibuat per-path (tanpa wildcard), tambahkan
`https://<slug>.vercel.app/pendaftaran/atur-sandi` secara eksplisit —
`generateLink` menolak redirect_to yang tidak ada di allowlist.

### 3.5 Buat dataset Sanity (+ origin CORS)

Dataset `production` dibuat otomatis di proyek Sanity baru, jadi biasanya cukup
buat proyeknya. Jika perlu dataset baru di proyek yang sudah ada:

```sh
npx sanity@6.20.0 datasets list --project <PROJECT_ID>
npx sanity@6.20.0 datasets create production --project <PROJECT_ID>
```

Tambahkan origin CORS untuk domain klien (diperlukan agar Studio yang
ter-embed di `/studio` bisa mengakses API Sanity):

```sh
npx sanity@6.20.0 cors list --project <PROJECT_ID>
npx sanity@6.20.0 cors add https://<slug>.vercel.app --credentials --project <PROJECT_ID>
```

Jika klien punya domain kustom, tambahkan juga origin tersebut nanti.

### 3.6 Sesuaikan identitas situs lewat env vars

Identitas diatur lewat env vars di `clients/<slug>/.env.local` (disalin ke
Vercel pada langkah 3.7) — tidak ada edit kode per klien:

- `NEXT_PUBLIC_SITE_NAME` → nama sekolah klien (dipakai `SITE.name`/`fullName`
  sebagai fallback sebelum `siteSettings.siteName` terisi).
- `NEXT_PUBLIC_SITE_URL` → `https://<slug>.vercel.app` (dipakai `robots.ts`,
  `sitemap.ts`, canonical/OG URL). Bila kosong, fallback ke
  `https://${VERCEL_PROJECT_PRODUCTION_URL}` yang diisi otomatis Vercel,
  lalu `http://localhost:3000`.
- `NEXT_PUBLIC_SITE_TAGLINE` → tagline untuk title metadata/OG default.
- `NEXT_PUBLIC_DEMO_FORMS` → biarkan `true` untuk deploy pertama; set `false`
  saat go-live (lihat 3.11).

Nilai yang dioverride Sanity `siteSettings` (nama, deskripsi, kontak, sosmed,
SEO) boleh diisi nanti lewat Studio — `resolveSite()` menjatuhkan balik ke
`SITE` untuk field yang kosong.

### 3.7 Buat proyek Vercel + env vars

```sh
npx vercel@68.6.0 project create <slug>
```

**Jangan jalankan `vercel link` di repo ini** — link menimpa
`.vercel/project.json` checkout Anda, sehingga deploy berikutnya dari repo ini
tertuju ke proyek klien. `provision.mjs` malah menautkan perintah lewat env
proses anak `VERCEL_ORG_ID` + `VERCEL_PROJECT_ID`, yang id-nya dibaca dari
config (`vercelProjectId`/`vercelOrgId`), REST API dengan `VERCEL_TOKEN`, atau
`vercel link` yang dijalankan di direktori sementara (`.vercel/project.json`
di sana dibaca lalu dihapus) — `.vercel/` checkout ini tidak disentuh.

Hubungkan repo Git klien (fork/branch klien) di dashboard
**Settings → Git**, lalu isi semua env var wajib dari
`clients/<slug>/.env.local` ke environment **Production** (dan Preview bila
perlu). `provision.mjs --apply` melakukan ini lewat
`vercel env add <NAMA> -e production` dengan nilai di-pipe persis via stdin —
nilai tidak pernah muncul di argv/log. Variabel khusus provisioner
(`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `VERCEL_TOKEN`,
`ADMIN_USER_PASSWORD`) otomatis **dilewati** — tidak pernah disalin ke proyek
Vercel klien.

### 3.8 Deploy pertama

```sh
VERCEL_ORG_ID=<org> VERCEL_PROJECT_ID=<prj> npx vercel@68.6.0 deploy --prod
```

(env linkage yang sama seperti langkah env vars — tanpa `.vercel/` di repo)
atau push ke branch yang terhubung. Deploy pertama aman dengan
`NEXT_PUBLIC_DEMO_FORMS=true` — form publik menjawab 503 tanpa menulis apa
pun.

### 3.9 Buat user admin + `ADMIN_EMAILS`

Signup publik sudah mati, jadi user dibuat via Auth Admin API dengan service
key (dilakukan `provision.mjs`, atau manual di dashboard **Authentication →
Users → Add user**):

```sh
curl -X POST "<NEXT_PUBLIC_SUPABASE_URL>/auth/v1/admin/users" \
  -H "apikey: <SUPABASE_SERVICE_ROLE_KEY>" \
  -H "Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@klien.id","password":"<sementara>","email_confirm":true}'
```

Pastikan email yang sama ada di `ADMIN_EMAILS` (env var, comma-separated) —
`isAdminEmail()` di `src/lib/admin/access.ts` adalah gerbang `/admin`.

Akun **orang tua** (untuk `/pendaftaran/masuk` + `/dasbor`) dibuat lewat
bagian *Akun Orang Tua* pada halaman detail pendaftaran admin — atau
manual via Auth Admin API/dashboard — tanpa `ADMIN_EMAILS`. Alurnya dua
langkah: **Periksa akun** menampilkan akun yang akan dituju (undangan
untuk email baru, pemulihan hanya untuk akun yang sudah tertaut ke
pendaftaran itu), lalu **Buat tautan atur kata sandi** — dengan centang
"penerima sudah diverifikasi" — menerbitkan tautan
`/pendaftaran/atur-sandi?token_hash=…&type=…` sekali pakai yang tampil
sekali di dialog. Admin mengirimnya lewat tombol **Kirim via WhatsApp**
(wa.me ke nomor WhatsApp pada registrasi, nomor `0…` dinormalkan ke `62…`)
atau menyalin pesan siap-kirim; tidak ada email yang dikirim karena sender
Resend belum terverifikasi. Detail alurnya ada di bagian **3.15**. Login
tidak menampilkan apa pun sampai admin menautkan akun ke pendaftaran lewat
bagian yang sama; tidak ada auto-linking berdasarkan email/telepon.

### 3.10 Isi konten Sanity

Buka `https://<slug>.vercel.app/studio`, login dengan akun Sanity owner, isi:

- **siteSettings** (singleton) — nama situs, deskripsi, logo + favicon,
  warna tema (5 anchor pastel, opsional), kontak
  (email/telepon/WhatsApp/alamat/jam), sosial media, SEO default + ogImage.
- **homePage** (singleton "Halaman Beranda") — semua salinan beranda: hero,
  filosofi, dan bagian lain; tulis `{site}` untuk menyisipkan nama sekolah.
- **program** — program sekolah yang tampil di beranda (`isActive`, `order`).
- **facility** — fasilitas/lingkungan.
- **teacher** — profil pendidik.

Beranda disusun dari `homePage` + `siteSettings` + `program`/`facility`/
`teacher` (lihat `src/lib/sanity/queries.ts`); sampai dokumen diisi, halaman
memakai fallback di `src/content/defaults.ts`.

**Alternatif CLI:** konten juga bisa dikelola lewat file JSON per klien —
`scripts/client-content.mjs` menyediakan `export`/`validate`/`preview`/
`apply` dengan guard target, backup terverifikasi, dan manifest data
verified (`content:verify`). Mulai dari `clients/example.content.json`
(semua provenance `demo`), lalu tandai data nyata. Lihat
`docs/CLIENT-CONTENT.md`.

### 3.11 Matikan mode demo form

Saat konten siap dan form sudah diuji, set `NEXT_PUBLIC_DEMO_FORMS=false`
di environment Vercel lalu redeploy. Sejak saat itu `POST /api/contact` dan
`/api/ppdb` menulis ke Supabase + mengirim email Resend.

### 3.12 Opsional: domain Resend

1. Tambahkan domain klien di https://resend.com/domains — Resend memberi
   beberapa record DNS (DKIM TXT, SPF MX/TXT; DMARC opsional).
2. Pasang record tersebut di DNS provider domain klien, lalu klik
   **Verify** — propagasi biasanya < 1 jam.
3. Set `RESEND_FROM_EMAIL` ke alamat pada domain tersebut (mis.
   `noreply@<domain-klien>`) di env Vercel, lalu redeploy.

Tanpa ini email tetap terkirim dari domain default Resend, atau notifikasi
dilewati bila `RESEND_API_KEY` kosong (form tetap tersimpan — lihat handler
API). Satu domain Resend boleh dipakai beberapa proyek, tetapi idealnya
tiap klien memverifikasi domainnya sendiri agar reputasi pengirim tidak
bercampur.

### 3.13 Jalankan verifikasi pasca-deploy

```sh
node scripts/new-client/verify.mjs https://<slug>.vercel.app
```

Memeriksa: beranda 200 & tidak mengandung `MXDP`, `/admin` → 307 ke login,
`robots.txt`/`sitemap.xml`, header CSP, dan respons mode demo/live API tanpa
membuat baris apa pun.

### 3.14 Webhook revalidasi Sanity → `/api/revalidate`

Fetch Sanity di `src/lib/sanity/queries.ts` memakai ISR `revalidate: 3600` plus
cache tag per `_type` (lihat `src/lib/sanity/tags.ts`). Webhook ini memanggil
`POST /api/revalidate` saat konten berubah sehingga publish terlihat dalam
hitungan detik, bukan menunggu hingga 1 jam:

1. Buat secret acak kuat (mis. `openssl rand -base64 32`), lalu isi
   `SANITY_REVALIDATE_SECRET` di Vercel untuk environment **Production** dan
   **Preview** — nilai di-pipe via stdin (`vercel env add`), jangan pernah
   di-echo atau dicatat. Redeploy production setelah env terisi.
2. Buat GROQ webhook pada proyek/dataset Sanity klien (management API
   `POST https://api.sanity.io/v2021-06-07/hooks/projects/<PROJECT_ID>` dengan
   `SANITY_API_TOKEN`, atau **API → Webhooks** di sanity.io/manage):
   - `url`: `https://<slug>.vercel.app/api/revalidate`, `httpMethod: POST`
   - `dataset`: `production`, `secret`: nilai yang sama dengan langkah 1
   - `filter`: `{ "_type": ["homePage", "siteSettings", "program", "facility", "teacher"] }`
   - `triggerOn`: `["create", "update", "delete"]`
3. Uji: edit field teks kecil di Studio, publish, lalu muat beranda produksi —
   perubahan harus terlihat dalam ±1 menit (route menunggu ~3 detik untuk
   eventual consistency Content Lake sebelum menjawab). Respons 401 berarti
   secret webhook ≠ env; 500 berarti env belum terisi/deploy.

### 3.15 Onboarding orang tua via tautan WhatsApp (tanpa email)

Sender email belum terverifikasi, jadi kredensial orang tua **tidak pernah
dikirim lewat email** — admin membuat tautan atur kata sandi satu-kali dan
mengirimnya manual lewat WhatsApp.

- **Pembuatan (admin):** di halaman detail registrasi → bagian *Akun Orang
  Tua* → *Tautan Atur Kata Sandi*. **Periksa akun** menampilkan target
  (undangan = akun baru dibuat `generateLink('invite')`; pemulihan =
  `generateLink('recovery')`, hanya untuk akun yang sudah tertaut ke
  registrasi itu; tombol *Atur kata sandi* di tiap baris akun tertaut
  mempersingkat alur yang sama). **Buat tautan atur kata sandi** (dengan
  centang verifikasi penerima) menerbitkan
  `https://<slug>.vercel.app/pendaftaran/atur-sandi?token_hash=…&type=…`
  yang tampil **sekali** di dialog kaca: tombol *Salin*, *Salin pesan*, dan
  *Kirim via WhatsApp* (`wa.me/<nomor WA pada registrasi>?text=<pesan>`,
  `0…` → `62…`). Rate limit berlaku per admin; tautan tidak pernah
  dicatat/dilog.
- **Penebusan (orang tua):** GET `/pendaftaran/atur-sandi` meneruskan token
  ke `/auth/confirm`, yang **tidak pernah menebus pada GET** (preview link
  WhatsApp/scanner aman) — token diparkir di cookie `SameSite=Strict`
  HttpOnly bertanda tangan dan hanya POST "Lanjutkan" yang memanggil
  `verifyOtp`. Sukses → session + grant `mx-po` → formulir atur kata sandi
  (minimal 10 karakter, huruf+angka) → `updateUser({password})` → redirect
  `/dasbor`. Tautan kedaluwarsa/invalid → pesan ramah di
  `/pendaftaran/masuk?error=tautan`. Jalur lama `/dasbor/sandi`
  dialihkan permanen.
- **Prasyarat konfigurasi:** `disable_signup: true` tetap aktif (akun hanya
  dibuat admin/invite flow ini); `uri_allow_list` harus memuat
  `https://<slug>.vercel.app/**` (sudah mencakup
  `/pendaftaran/atur-sandi` — lihat 3.4) karena `generateLink` menerima
  `redirectTo` ke rute itu; `SUPABASE_SERVICE_ROLE_KEY` wajib ada (kunci
  HMAC untuk cookie staging + grant).

Dua jebakan platform yang sempat memutus alur ini (sekarang teratasi —
jangan diubah balik): (1) halaman terproteksi `/admin` wajib
`export const dynamic = 'force-dynamic'` — tanpa itu `next build`
me-prerender halaman dengan cookie kosong dan membekukan redirect
"belum login" ke output statis, sehingga admin yang sudah login loop
dengan proxy; (2) `Referrer-Policy: no-referrer` pada `/auth/confirm`
membuat Chromium mengirim `Origin: null` pada POST formulir lanjutan,
sehingga CSRF check menolak klik sah — POST sekarang menerima
`Origin: null` karena boundary sesungguhnya adalah cookie staging
`SameSite=Strict`, bukan header Origin.

---

## 4. Tabel environment variables

Dibaca langsung dari kode (`process.env.*`). `Publik?` = dikirim ke browser
(prefiks `NEXT_PUBLIC_` atau dipakai di client bundle).

| Nama | Scope | Sumber | Wajib? | Publik? |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Server + client | Supabase → Settings → API (`https://<ref>.supabase.co`) | **Wajib** | Ya |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Server + client | Supabase → Settings → API (anon/public key, JWT `eyJ…`) | **Wajib** | Ya — aman karena RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server saja | Supabase → Settings → API (service_role, JWT `eyJ…`) | **Wajib** | Tidak — **rahasia**, bypass RLS |
| `ADMIN_EMAILS` | Server saja | Owner — daftar email admin comma-separated | **Wajib** untuk `/admin` | Tidak |
| `NEXT_PUBLIC_SANITY_PROJECT_ID` | Server + client + Studio | https://www.sanity.io/manage → project | **Wajib** | Ya |
| `NEXT_PUBLIC_SANITY_DATASET` | Server + client + Studio | Dataset Sanity (`production`) | **Wajib** | Ya |
| `NEXT_PUBLIC_SANITY_API_VERSION` | Server + client | Tanggal API `YYYY-MM-DD` (default kode `2024-01-01`) | **Wajib** (eksplisit per klien) | Ya |
| `SANITY_API_TOKEN` | Server/tooling | sanity.io/manage → API → Tokens | Opsional — tidak dibaca kode app saat ini; dipakai tooling seed/import | Tidak — rahasia |
| `SANITY_REVALIDATE_SECRET` | Server saja | Dibuat acak oleh operator (langkah 3.14); harus sama dengan `secret` webhook Sanity | **Wajib** agar webhook `/api/revalidate` aktif (tanpa ini route menjawab 500) | Tidak — rahasia |
| `RESEND_API_KEY` | Server saja | https://resend.com/api-keys (`re_…`) | Opsional — tanpa ini form tersimpan tapi email dilewati | Tidak — rahasia |
| `RESEND_FROM_EMAIL` | Server saja | Alamat pada domain terverifikasi Resend | Opsional (dibutuhkan agar email terkirim) | Tidak |
| `ADMIN_EMAIL` | Server saja | Email penerima notifikasi form | Opsional (dibutuhkan agar notifikasi admin terkirim) | Tidak |
| `GOOGLE_SITE_VERIFICATION` | Server (metadata) | Google Search Console | Opsional | Tidak |
| `NEXT_PUBLIC_SITE_URL` | Server (metadata) | Origin publik situs untuk canonical/OG/sitemap/robots; fallback `https://${VERCEL_PROJECT_PRODUCTION_URL}` lalu `http://localhost:3000` | Opsional — direkomendasikan per klien | Ya |
| `NEXT_PUBLIC_SITE_NAME` | Server + client | Nama sekolah — fallback `SITE.name`/`fullName` sebelum `siteSettings.siteName` terisi | Opsional — direkomendasikan per klien | Ya |
| `NEXT_PUBLIC_SITE_TAGLINE` | Server + client | Tagline untuk title metadata/OG default | Opsional | Ya |
| `NEXT_PUBLIC_DEMO_FORMS` | Server + client | `true`/`false`; `false` mengaktifkan submit form nyata | Opsional — default `true` | Ya |
| `NEXT_PUBLIC_APP_URL` | — | URL situs | Opsional — dideklarasikan di template; kode saat ini memakai `SITE.url` | Ya |
| `NEXT_PUBLIC_APP_NAME` | — | Nama aplikasi | Opsional — dideklarasikan di template; belum dibaca kode | Ya |
| `NEXT_PUBLIC_VERCEL_URL` | — | Diisi otomatis oleh Vercel | Opsional — jangan set manual | Ya |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | — | Cloudinary console | Opsional — dicadangkan; belum dibaca kode | Ya |
| `CLOUDINARY_API_KEY` | — | Cloudinary console | Opsional — dicadangkan; belum dibaca kode | Tidak — rahasia |
| `CLOUDINARY_API_SECRET` | — | Cloudinary console | Opsional — dicadangkan; belum dibaca kode | Tidak — rahasia |

Variabel provisioner (bukan env app; hanya di shell saat menjalankan
`provision.mjs --apply`, jangan pernah masuk file repo):

| Nama | Dipakai untuk |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | Management API — verifikasi RLS (read-only) & PATCH config Auth. Setiap klien memakai token provisioner-nya sendiri (personal access token akun operator, bukan token project) |
| `SUPABASE_DB_PASSWORD` | Password DB proyek Supabase baru |
| `VERCEL_TOKEN` | Opsional — membaca project/org id Vercel lewat REST API |
| `ADMIN_USER_PASSWORD` | Password sementara user admin pertama |

---

## 5. Checklist go-live

- [ ] Migrasi 01–12 terpasang; verifikasi SQL 3.3 lolos (RLS on, hanya INSERT publik, RPC ada, bucket `ppdb-documents` privat, trigger `invoice_payment_guard` memuat `payment_exceeds_balance`, `registration_parents.linked_by` tanpa grant untuk `authenticated`)
- [ ] `disable_signup: true`, `site_url` & `uri_allow_list` = domain klien (+localhost dev)
- [ ] Dataset Sanity `production` ada; origin CORS domain klien terdaftar
- [ ] `NEXT_PUBLIC_SITE_NAME`, `NEXT_PUBLIC_SITE_URL` = identitas & domain klien di env Vercel
- [ ] Semua env var **wajib** terisi di Vercel (Production)
- [ ] User admin dibuat + emailnya ada di `ADMIN_EMAILS`; login `/admin` berhasil
- [ ] `siteSettings` terisi (nama, kontak asli terverifikasi owner, SEO, ogImage) + `homePage` + minimal satu `program`/`facility`/`teacher`
- [ ] `NEXT_PUBLIC_DEMO_FORMS=false` + redeploy
- [ ] `verify.mjs` lolos pada domain final (mode API dilaporkan `LIVE`)
- [ ] Domain Resend terverifikasi jika email notifikasi dipakai
- [ ] Tidak ada string `MXDP` di UI publik, `/admin`, `/studio`
- [ ] Domain kustom (jika ada): DNS → Vercel, tambah origin CORS Sanity, update `NEXT_PUBLIC_SITE_URL` + `site_url`/allowlist Supabase
- [ ] **Checklist isolasi §6 lolos** — tidak ada resource/env/kredensial yang dibagi antar klien
- [ ] Backup baseline ada sebelum go-live: `supabase db dump` + export dataset Sanity (§7.3/§7.4)

---

## 6. Verifikasi isolasi antar-klien

Isolasi sudah struktural — tiap klien punya proyek Vercel, proyek Supabase,
dan proyek Sanity sendiri, jadi tidak ada tabel/dataset bersama. Bagian ini
**membuktikan** itu sebelum go-live; semua langkah read-only terhadap
klien lain.

| Batas | Yang dibuktikan | Cara verifikasi |
|---|---|---|
| Database | Project ref unik per klien | Bandingkan host `NEXT_PUBLIC_SUPABASE_URL` antar file env; atau decode payload anon key — field `ref` harus = ref klien sendiri: `node -e 'const k=process.env.ANON; console.log(JSON.parse(Buffer.from(k.split(".")[1],"base64url").toString()).ref)'` |
| Kredensial silang | Key klien A tidak berlaku di B | `curl -i "<URL-B>/rest/v1/inquiries?select=id&limit=1" -H "apikey: <ANON_KEY_A>"` → error auth (key terikat project) |
| Env Vercel | Tidak ada nilai klien lain | `vercel env ls -e production` per proyek (dengan linkage env §3.7) — semua `*_SUPABASE_URL`/`SANITY_PROJECT_ID` menunjuk resource klien sendiri; tidak ada `SUPABASE_ACCESS_TOKEN` |
| CMS | Dataset & CORS per klien | `npx sanity@6.20.0 cors list --project <ID>` hanya memuat origin domain klien ini; `datasets list` hanya `production` |
| Auth | Redirect hanya domain klien | `GET https://api.supabase.com/v1/projects/<REF>/config/auth` → `site_url` + `uri_allow_list` hanya domain klien (+localhost dev) |
| Admin | `ADMIN_EMAILS` per klien | Email admin klien A tidak boleh ada di `ADMIN_EMAILS` klien B |
| In-tenant (RLS) | Orang tua hanya membaca pendaftaran tertaut | Verifikasi SQL §3.3 + uji fungsional dua-akun di bawah |
| Checkout bersama | Tidak ada link tersisa | Tidak ada `.vercel/` atau `supabase/.temp/` di repo yang menunjuk proyek klien (dua-duanya gitignored); `git status` bersih |

**Uji fungsional isolasi in-tenant** (perlu dua akun uji di proyek klien):
admin menautkan orang tua A ke registrasi A dan orang tua B ke registrasi
B lewat fitur *Akun Orang Tua*; login sebagai A di `/pendaftaran/masuk` →
`/dasbor` hanya menampilkan registrasi A. `scripts/verify-parent-rls-live.mjs`
mengotomatisasi pola ini untuk tenant pertama (fixture dummy + Keychain —
untuk klien baru, replikasi polanya dengan akun uji klien tersebut).

## 7. Rollback & teardown

### 7.1 Provisioning terputus di tengah

Semua langkah `provision.mjs` idempoten — jalankan ulang perintah yang
sama; langkah yang sudah selesai dilewati berdasarkan pemeriksaan `check`
+ `state.json`. Jejak ada di `clients/<slug>/provision-log.md`. Tidak ada
yang perlu "dibatalkan" — resource yang sudah jadi langsung dipakai.

### 7.2 Rollback deploy bermasalah

```sh
VERCEL_ORG_ID=<org> VERCEL_PROJECT_ID=<prj> npx vercel@68.6.0 rollback <deployment-url>
```

atau dashboard Vercel → Deployments → ⋯ → Instant Rollback. Linkage env
yang sama seperti §3.7 — `.vercel/` tidak disentuh.

### 7.3 Rollback migrasi database

Backup **sebelum** menerapkan migrasi apa pun pada proyek yang sudah live:

```sh
supabase db dump --db-url "postgresql://postgres:$SUPABASE_DB_PASSWORD@db.<REF>.supabase.co:5432/postgres" -f clients/<slug>/backup-<tanggal>.sql
```

Migrasi template bersifat additive/maju; rollback = pulihkan dump atau
terapkan migrasi korektif baru. Jangan mengedit file migrasi yang sudah
diterapkan di mana pun. Free tier tidak punya point-in-time recovery —
dump berkala adalah satu-satunya jaring pengaman.

### 7.4 Rollback konten CMS

- **Via tooling** — `content:apply` pada file backup yang ditulis otomatis
  sebelum mutasi (`../backups/`); restore = apply file backup itu. Detail:
  `docs/CLIENT-CONTENT.md`.
- **Via Studio** — riwayat revisi dokumen.
- **Sebelum operasi besar** — `npx sanity@6.20.0 datasets export production --project <ID>`.

### 7.5 Teardown klien penuh (destruktif — butuh persetujuan tertulis owner)

Urutan terbalik provisioning; arsipkan dulu dump DB + export dataset:

```sh
# 1. Lepas domain kustom (bila ada) — Vercel → Domains
# 2. Hapus webhook revalidasi Sanity:
npx sanity@6.20.0 hooks list --project <ID>
npx sanity@6.20.0 hooks delete <NAMA_WEBHOOK> --project <ID>
# 3. Hapus proyek Vercel:
VERCEL_ORG_ID=<org> VERCEL_PROJECT_ID=<prj> npx vercel@68.6.0 project delete <slug> --confirm-name <slug>
# 4. Hapus proyek Supabase (MENGHAPUS SEMUA DATA):
curl -X DELETE "https://api.supabase.com/v1/projects/<REF>" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN"
# 5. Hapus dataset Sanity (atau seluruh proyek di sanity.io/manage):
npx sanity@6.20.0 datasets delete production --force --project <ID>
# 6. Hapus domain Resend di resend.com/domains (bila dipakai)
# 7. Backup lalu hapus folder clients/<slug>/ (state.json + log)
```

Setelah teardown, jalankan ulang checklist §6 pada klien yang tersisa untuk
memastikan tidak ada sisa env/kredensial klien yang dihapus di proyek lain.
