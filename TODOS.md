# Project Task Backlog & Todo List

## Phase 1: Core Setup & Public Profile
- [x] **Infrastructure & Configuration**
  - [x] Initialize Next.js 14 (App Router) with TypeScript & Tailwind CSS.
  - [x] Install Shadcn UI and configure `components.json`.
  - [x] Setup Sanity.io client in `lib/sanity/client.ts`.
  - [x] Setup Supabase client in `lib/supabase/client.ts`.
  - [x] Setup `.env.local` environment variable placeholders.

- [x] **CMS Schema & Dynamic Content**
  - [x] Define `siteSettings` schema in Sanity.
  - [x] Define `program` schema in Sanity.
  - [x] Define `facility` schema in Sanity.
  - [x] Define `teacher` schema in Sanity.

- [x] **Frontend Components & Pages**
  - [x] Build Header / Navigation Bar with Glassmorphism & Mobile Drawer.
  - [x] Build Hero Section with playful visual mask and CTA buttons.
  - [x] Build Educational Programs Grid with interactive hover states.
  - [x] Build Facilities & CCTV Safety section.
  - [x] Build Teacher Profiles carousel/grid.
  - [x] Build Interactive Contact Form connected to Supabase & Resend API.
  - [x] Integrate Leaflet/OpenStreetMap for campus location.

- [x] **SEO & Performance**
  - [x] Implement dynamic OpenGraph metadata in `layout.tsx`.
  - [x] Add structured JSON-LD data for Local Educational Institution.
  - [x] Run Lighthouse audit and optimize images via Cloudinary/Sanity.

## Phase 2: Database Setup, Sanity Studio Integration & Dynamic Detail Pages
- [x] **Supabase SQL Migration**
  - [x] Create `inquiries` table migration (`supabase/migrations/01_inquiries.sql`) with UUID, timestamps, form fields, and RLS policies for public INSERT.

- [x] **Sanity Studio Embedded Route**
  - [x] Create `/studio/[[...tool]]` route with `next-sanity/studio` integration.
  - [x] Create Sanity config (`sanity/sanity.config.ts`) with schema types.
  - [x] Configure route group structure to isolate Studio from public layout.

- [x] **Dynamic Detail Pages (RSC with Fallback Data)**
  - [x] Program Detail Page (`src/app/program/[slug]/page.tsx`): RSC, dynamic metadata, generateStaticParams, fallback data.
  - [x] Teacher Detail Page (`src/app/guru/[slug]/page.tsx`): RSC, dynamic metadata, generateStaticParams, fallback data.
  - [x] Fallback data module (`src/lib/fallback-data.ts`) with programs and teachers.

- [x] **Verification & Documentation**
  - [x] TypeScript strict mode (no `any`).
  - [x] `npm run build` passes (SSG/ISR works).
  - [x] Updated TODOS.md and PROGRESS.md.

## Phase 3: Digital Admission (PPDB) & Internal Admin Dashboard
- [x] **Supabase SQL Migration**
  - [x] Create `registrations` table migration (`supabase/migrations/02_ppdb_and_auth.sql`) with UUID, timestamps, registration_number, parent/child fields, program_applied, status enum, and RLS policies for public INSERT.

- [x] **PPDB Registration Form (Public)**
  - [x] Create `/ppdb` page with multi-step form (Parent Data → Child Data → Program Selection → Confirmation).
  - [x] Implement React Hook Form + Zod validation (`src/lib/validations/ppdb.ts`).
  - [x] Build form components with native Select, Input, Textarea, DatePicker.
  - [x] Create API route `/api/ppdb` for Supabase insert + Resend confirmation email.

- [x] **Admin Portal Dashboard**
  - [x] Create isolated `(admin)` route group layout.
  - [x] Build dashboard page with stats cards (Inquiries, PPDB totals, Verified, Accepted).
  - [x] Display Inquiries table with search, filter, and status badge/actions.
  - [x] Display Registrations (PPDB) table with search, filter, and status badge/actions.
  - [x] Use native `<select>` for status dropdowns (consistent with PPDB form).

- [x] **Verification & Documentation**
  - [x] TypeScript strict mode (no `any`).
  - [x] `npm run build` passes — all routes compile: `/`, `/ppdb`, `/dashboard`, `/studio`, `/program/[slug]`, `/guru/[slug]`, API routes.
  - [x] Updated TODOS.md and PROGRESS.md.

### Phase 3 (lanjutan): Parent Portal & Kehadiran
- [x] **Parent Auth Foundation** — admin-linked parent accounts via `registration_parents` (migration 07), column-scoped RLS reads, parent login at `/pendaftaran/masuk`, dashboard at `/dasbor`.
- [x] **Parent Onboarding** — admin-issued single-use invite/recovery links (`parentOnboardingAction`), scanner-safe `/auth/confirm` interstitial + HMAC-signed staging cookie, `/dasbor/sandi` set-password flow.
- [x] **Attendance (Kehadiran)** — `attendance_entries` table (migration 09): date/session/status/notes + audit columns (`recorded_by`, `updated_by`, `created_at`, `updated_at`); UNIQUE per (registration, date, session). Admin workflow on the registration detail page (`AttendancePanel` — custom DatePicker/FormSelect). Parent read-only strip on `/dasbor` scoped by link rows; parents have no write grant/policy. Idempotent migration with least-privilege RLS + column grant — **not yet applied live**.

## Phase 4: Enterprise Playful-Luxury Visual Overhaul (DESIGN-POLICY.md)
- [x] **Design System Foundation**
  - [x] Create `FloatingOrnaments.tsx` component with stars, clouds, bubbles, and doodle animations.
  - [x] Add custom animations to `globals.css` (float, float-slow, pulse-slow, doodle).
  - [x] Define color palette: Minty Emerald, Bubblegum Pink, Butter Yellow, Peach Coral, Lavender Purple.
  - [x] Establish claymorphism & 3D depth patterns (border-b-4 buttons, thick borders, layered shadows).

- [x] **HeroSection.tsx** - Complete redesign
  - [x] Multi-tone diagonal gradient background with polka-dot texture.
  - [x] Giant H1 with font-black and gradient text highlights.
  - [x] 3D Push Buttons (primary: amber/orange, secondary: emerald glassmorphic).
  - [x] Stats cards with tilt angles, 3D icons, floating star ornaments.
  - [x] FloatingOrnaments integration (30 particles).

- [x] **ProgramsSection.tsx** - Complete redesign
  - [x] 4 program cards with distinct themes (Emerald, Pink, Amber, Purple).
  - [x] Alternating tilt angles (rotate-1, -rotate-1, etc.).
  - [x] 3D checkmark bullets, claymorphic cards with thick borders.
  - [x] 3D Push Button CTAs with border-b-4 and glow shadows.
  - [x] FloatingOrnaments per card (6 particles each).

- [x] **FacilitiesSection.tsx** - Complete redesign
  - [x] Polaroid-style facility cards with 6 distinct color themes.
  - [x] CCTV LIVE badge with pulsing animation.
  - [x] Safety section in dark playful mode (slate-900) with glowing shields.
  - [x] FloatingOrnaments throughout both sections.

- [x] **TeachersSection.tsx** - Complete redesign
  - [x] Teacher cards with thick patterned pastel border circles.
  - [x] Speech bubble micro-interaction on hover ("Halo! Mari Belajar Bersama 👋").
  - [x] Pastel pill specialty tags with icons.
  - [x] 3D Push Button "Lihat Profil" with theme-matched colors.
  - [x] FloatingOrnaments per card.

- [x] **ContactSection.tsx** - Complete redesign
  - [x] White Clay Container form (bg-white border-4 border-amber-200 rounded-[40px]).
  - [x] Jumbo inputs (h-16, rounded-[16px], thick borders, pastel bg).
  - [x] Focus states with purple/pink glow rings.
  - [x] Labels with emoji prefixes (👤, 👶, 📱, 📅, 📧).
  - [x] Campus Map in giant rounded frame (rounded-[36px] border-8).
  - [x] 3D Push Buttons for submit and WhatsApp CTAs.

- [x] **PPDBForm.tsx** - Complete redesign
  - [x] Multi-step form with themed progress indicators.
  - [x] Native select dropdowns with 3D styling.
  - [x] Form inputs matching ContactSection design language.
  - [x] Success/Error states with claymorphic containers.
  - [x] FloatingOrnaments throughout.

- [x] **CampusMap.tsx** - Updated styling
  - [x] Rounded-[24px] container with enhanced shadow.
  - [x] Updated control buttons with new design language.

- [x] **Home Page (/(public)/page.tsx)** - CTA section redesign
  - [x] Consistent gradient background, 3D buttons, floating ornaments.
  - [x] Trust indicators with Shield/Sparkles icons.

- [x] **PPDB Page (/(public)/ppdb/page.tsx)** - Full page redesign
  - [x] Hero header with themed gradient, floating ornaments.
  - [x] Info cards with distinct themes and hover effects.
  - [x] Form container matching new design language.

- [x] **Verification**
  - [x] TypeScript strict mode (no `any`).
  - [x] `npm run build` passes — all 19 routes compile successfully.
  - [x] Zero sharp corners (minimum rounded-[16px] to rounded-[40px]).
  - [x] All buttons are 3D Push Buttons with depth.
  - [x] Rich floating ornaments on every section.
  - [x] Playful typography with font-black and gradient highlights.
  - [x] Updated TODOS.md and PROGRESS.md.
## Phase 3 (continued): Parent Portal & Internal Billing
- [x] **Parent Auth Foundation (PR #17)**
  - [x] `registration_parents` ownership table (migration 07) — admin-controlled linking only.
  - [x] `/dasbor` parent dashboard with linked-registration cards (RLS + column grant).

- [x] **Parent Onboarding (PR #18)**
  - [x] Admin-issued invite/recovery links via GoTrue `generateLink` + `/auth/confirm` two-step redemption.
  - [x] `/dasbor/sandi` set-password flow with signed, user-bound grant cookie.

- [x] **Billing Increment (internal invoices + manual payments)**
  - [x] `invoices` + `invoice_payments` tables (migration 08) with lifecycle/payment guard triggers, least-privilege SELECT-only grants for `authenticated`, DRAFT hidden from parents.
  - [x] Admin: `/admin/billing` list (status/OVERDUE filter, search, pagination), `/admin/billing/new` + `/admin/billing/[id]/edit` draft forms, `/admin/billing/[id]` detail with status transitions and manual payment ledger.
  - [x] Parent: `/dasbor/tagihan` list + `/dasbor/tagihan/[id]` read-only detail for linked children.
  - [x] Unit tests for amount parsing, strict dates, transitions, and parent access scoping; e2e auth-gate specs.

## Phase 3 (continued): Parent Engagement Increments
- [x] **Daily Activities Increment (migration 10)**
  - [x] `activity_posts` + `activity_post_targets` tables with least-privilege RLS/grants — parents read only PUBLISHED posts targeted at their explicitly linked registrations; writes are service-role/admin-only.
  - [x] Admin authoring: `/admin/activities` list/new/edit/delete with custom controls (DatePicker, FormSelect, Checkbox target picker).
  - [x] Parent `/dasbor` read-only "Aktivitas Harian" feed with per-child target chips.
  - [x] Unit (stub + fake-server) and mock e2e coverage; live apply/deployment intentionally left to owner.

## Phase 5 (lanjutan): Content Lifecycle Tooling & Data Safety
- [x] **`scripts/client-content.mjs`** — CLI konten CMS per klien:
  `export` (read-only snapshot → file JSON), `validate` (struktur + pola secret, offline),
  `preview` (diff plan vs live), `apply` (patch SET/UNSET, backup terverifikasi,
  idempoten, wajib `--yes`), `verify`/`unverify` (manifest data terverifikasi).
  npm: `content:export|validate|preview|apply|verify`.
- [x] **Guard data terverifikasi** — manifest `clients/<slug>.verified.json`
  (gitignored); apply menolak menimpa id verified oleh file berprovenance
  non-`verified`; guard target projectId/dataset vs env; `_id` `drafts.` ditolak;
  tool tidak pernah delete (dokumen lain `keep`).
- [x] **Format & template** — `clients/content.schema.json`,
  `clients/verified.schema.json`, `clients/example.content.json` (seed demo
  realistis, semua provenance `demo` + marker "(Contoh)" agar ikut
  `dummy:clean --with-sanity`; biaya/jadwal/durasi ditandai "contoh — bukan
  ketetapan resmi").
- [x] **Dokumentasi** — `docs/CLIENT-CONTENT.md` (runbook perintah), pointer di
  `docs/NEW-CLIENT.md` §3.10.
- [x] **Tes** — `scripts/client-content.test.mjs` 17 kasus: validasi, manifest,
  plan create/update/noop/blocked, idempotensi, skenario dummy→nyata,
  regresi guard.

## Phase 5 (lanjutan): CMS-Editable Operational Fields
- [x] **Schema Sanity** — `program.ts`: `schedule`, `fee`, `requirements[]`;
  `homePage.ts` → `admission`: `requirements[]`, `scheduleNote`, `feeNote`.
  Semua optional — edit lewat Studio tanpa menyentuh kode.
- [x] **Types + query + resolver** — `src/types/index.ts`,
  `src/lib/sanity/queries.ts` (proyeksi baru), `src/content/defaults.ts`
  (empty→null/[], filter string kosong).
- [x] **Render kondisional** — blok `program-card__meta` (Jadwal/Biaya/Syarat)
  per kartu dan `admissions-info` di section Admisi; hanya tampil bila field
  terisi — desain tidak berubah untuk konten yang belum diisi.
- [x] **Redirect `/ppdb` → `/#kunjung`** (permanent, `next.config.mjs`) —
  rute PPDB lama kembali hidup menuju section kunjungan/formulir.
- [x] **Tes + bukti** — `defaults.test.mjs` (field baru + full-doc),
  `e2e/smoke.spec.ts` regresi redirect `/ppdb`; screenshot bukti render di
  `docs/screenshots/cms-content/`.

## Phase 5 (lanjutan): Template contoh + fixture proof
- [x] **`sanity/templates.ts`** — `initialValueTemplate` "Program — template
  contoh": nilai jadwal/biaya/syarat/durasi/umur perkiraan bermarker `(contoh)`,
  `isActive: false`; hanya berlaku saat dokumen dibuat — dokumen existing tidak
  pernah terisi. Terdaftar di `sanity.config.ts` + item desk tersendiri.
- [x] **`resolvePrograms`** di `defaults.ts` — normalisasi field opsional
  (blank → null/[]) + fallback saat CMS kosong; dipakai `page.tsx`.
- [x] **Fixture integration tests** — `src/lib/sanity/cms-fixtures.test.mjs`:
  fixture Sanity yang dimock eksplisit (bentuk = hasil query asli) → resolver →
  gate render program-card__meta/admissions-info + kontrak template.
- [x] **Fix brand-guard e2e** — `expectedSiteName()` mengikuti urutan
  `resolveSite` (env → CMS siteName via read-only query API → fallback
  "Sekolah Ceria"); assert tidak dilonggarkan. Repro gagal → pass di kedua mode.
- [x] **Visual drift terverifikasi pre-existing** — 3 snapshot `visual.spec`
  gagal identik pada build HEAD tanpa perubahan (variansi AA font + 1px),
  bukan regresi patch ini.

## Phase 6: Public API
- [x] **`GET /api/public/v1/{site,programs,admissions}`** — REST read-only
  menyajikan data publik yang sama dengan halaman (Sanity + fallback),
  field internal/provenance dibersihkan serializer; envelope `{data}` /
  `{error:{code,message}}`, ETag + `If-None-Match`→304, CORS `*` read-only,
  rate limit `public-api:<ip>` via limiter terdistribusi; indeks di
  `GET /api/public/v1`. Dok: `docs/PUBLIC-API.md`.

## Phase 6 (lanjutan): Pengajuan Cuti/Izin Staf + Approval Kepsek
- [x] **Migrasi `14_leave_requests.sql`** — tabel `leave_requests`
  (staff_id, kind CUTI/IZIN/SAKIT, rentang tanggal ≤62 hari, alasan,
  lampiran opsional, status PENDING/APPROVED/REJECTED, decided_by/at +
  catatan kepsek); RLS: pemilik CRUD selama PENDING, leader baca semua,
  orang tua/anon nol; `staff_attendance.status` +CUTI.
- [x] **`decide_leave_request()` RPC** — satu-satunya jalur keputusan
  (SECURITY DEFINER): mencatat keputusan DAN menandai hari kerja terkait
  di `staff_attendance` secara atomik (tidak menimpa check-in tercatat,
  akhir pekan dilewati).
- [x] **`/staf/cuti`** — form pengajuan + riwayat status untuk staf;
  antrean persetujuan + keputusan terakhir untuk kepsek/admin
  (Setujui/Tolak + catatan); tautan nav baru "Cuti & Izin".
- [x] **Seed + verifikasi** — `staff-seed.mjs` mengisi 5 pengajuan
  realistis; `verify-staff-rls-live.mjs` +18 cek (positif+negatif).
