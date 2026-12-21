# Laporan — 6 Koreksi Desain Owner (17 Des)

Branch: `fix/design-feedback-dec17` (berbasis `feat/profile-real-assets` = state setelah PR #49 merge).
Tidak ada commit/push/PR/deploy — semua perubahan hanya di working tree. Satu-satunya perubahan yang sudah live adalah patch teks chip di CMS Sanity (dengan backup).

Verifikasi: build produksi `next build` + `next start` (port 3417), Playwright, dan DOM/screenshot.
Screenshot bukti: `_backups/zakiyatul-athfal/shots-dec17/`.

## 1. Glitch awan hero — `path:nth-of-type(2)` pada `.hero-cloud--2`

- **Akar masalah:** path bayangan lavender di `src/components/illustrations.tsx` (`Cloud`, ~line 56) memakai `transform="translate(0 10) scale(1 0.22)"`. Squash di-anchor ke origin viewBox (y≈0), sehingga bayangan yang seharusnya pipih di BAWAH awan malah ter-render sebagai band lavender melintasi bagian ATAS awan (live DOM: path y 187–198 di dalam svg y 180–238; terlihat jelas di screenshot).
- **Fix:** `translate(0 51.5)` — range y path 6–66 × 0.22 → 52.8–66, bayangan menempel di tepi bawah awan.
- **Bukti:** `shots-dec17/d17-hero-1440.png` (awan bersih); test "cloud shadow hugs the bottom of the cloud" pass.

## 2. Hero chip → "masa depan dimulai disini"

- **Sumber:** CMS Sanity `homePage.hero.badge` (bukan hardcode). Teks lama: "Montessori sampai Siap SD · Pacet, Kab. Bandung".
- **Backup:** dataset Sanity diekspor ke `_backups/zakiyatul-athfal/sanity-dataset-backup-*.json` (42 docs) sebelum mutasi; script `scripts/update-hero-badge.mjs` mem-patch hanya field `hero.badge` — program/SEO/deskripsi tidak disentuh (diverifikasi query pasca-patch).
- **Efek live:** dataset ini shared — kedua frontend (zakiyatul-athfal.pages.dev dan mxdp.vercel.app) membaca dokumen yang sama, jadi teks chip berubah di kedua situs setelah revalidate (route `/` ISR 1 jam, atau instan via webhook `/api/revalidate`).
- **Bukti:** `shots-dec17/d17-hero-1440.png` menampilkan chip "masa depan dimulai disini".

## 3. `figure.profile-photo` — berdampingan desktop, tumpuk mobile

- **Akar masalah:** di 1440 foto memang sudah di kiri teks, tapi `.profile-grid` di-collapse ke 1 kolom pada breakpoint `@media (max-width: 1060px)` (`globals.css` lama :1564) — owner melihat foto raksasa bertumpuk di atas teks pada viewport ~1024 (iPad/laptop kecil = "desktop").
- **Fix:** rule 1-kolom dipindah dari blok ≤1060px ke blok mobile ≤860px; `.profile-grid` tetap 2 kolom di 861–1060.
- **Bukti:** 1024 → `grid-template-columns: 428.8px 428.8px` (`shots-dec17/d17-profile-1024.png`, foto kiri / teks kanan); 390 → 1 kolom rapi tanpa horizontal overflow.

## 4. Tab "Jadwalkan Kunjungan" — ikon+teks terpusat

- **Akar masalah:** reset global `svg { display: block; max-width: 100% }` (`globals.css:184`) membuat svg lucide `CalendarDays` menjadi baris block sendiri — ikon menempel kiri-atas dan teks terpusat di baris bawah (grup ~16px kiri dari tengah tombol).
- **Fix:** `.form-tabs button` → `inline-flex; align-items:center; justify-content:center; gap:.45em; line-height:1.25; text-wrap:balance` + `.form-tabs button svg { width:1em; height:1em; flex:none }`; inline style `verticalAlign` pada ikon di `admission-forms.tsx:613` dihapus (ditangani flex).
- **Bukti:** delta pusat grup vs pusat tombol = 0 di 1440 (`d17-tabs-1440.png`). Di 390 label memang perlu ~159px vs ~125px tersedia → wrap 2 baris tak terhindarkan; kini wrap-nya balance & tetap terpusat (`d17-tabs-390.png`).

## 5. `#kunjung` sticky dalam section induk

- **Fix:** wrapper kolom kanan `.admissions-grid` diberi class `admissions-form-col` (`page.tsx:682`) dengan `position: sticky; top: calc(var(--mx-header-h) + var(--sc-5))` hanya pada `@media (min-width: 861px)` (`globals.css`). Sticky — bukan fixed — jadi grid row membatasi range dan kartu lepas di akhir section; tidak ada inner scroll/trap.
- **Bukti:** @1440 kolom pin di viewport selama kolom langkah scroll lalu release di ujung section; @1024 grid sudah 1 kolom → sticky tanpa range (aman); @390 statis, tidak ada overflow/jebakan scroll.

## 6. Footer telepon — dua link `tel:` terpisah

- **Akar masalah:** CMS `contactPhone` adalah satu string `"0811-2153-894 (Bu Fera) / 0822-1695-0012 (Bu Lillis)"` yang di-render sebagai SATU anchor `tel:0811-2153-894(BuFera)/0822-1695-0012(BuLillis)` — tidak bisa di-dial.
- **Fix:** helper baru `phoneEntries()` di `src/lib/site.ts` — split pada `/ ; |`, tiap segmen jadi link `tel:` sendiri (digit-only untuk href, label asli dipertahankan; segmen tanpa nomor jadi teks biasa). Dipakai di `site-footer.tsx` (footer) dan `page.tsx` (kartu kontak admisi `.contact-card__row` — `a` dibuat `display:block` agar dua nomor tampil dua baris). String satu nomor tetap menghasilkan satu link → white-label klien tidak rusak.
- **Bukti:** DOM footer: `0811-2153-894 (Bu Fera) -> tel:08112153894` dan `0822-1695-0012 (Bu Lillis) -> tel:082216950012` (`d17-footer-1440.png`). Unit test baru di `src/lib/site.test.mjs` (+43 baris) untuk split/tel/edge cases.

## File berubah

```
src/components/illustrations.tsx   +1/-1  cloud shadow translate 10 → 51.5
src/app/globals.css                +17/-3 tab flex-center, sticky ≥861px, profile-grid breakpoint
src/lib/site.ts                    +24    phoneEntries()
src/components/site-footer.tsx     +18/-7 dua tel links
src/app/(public)/page.tsx          +10/-2 contact-card tel links + .admissions-form-col
src/components/admission-forms.tsx +1/-1  hapus inline icon style
src/lib/site.test.mjs              +43    unit test phoneEntries
e2e/design-dec17.spec.ts           NEW    8 test regresi (1440/1024/390)
e2e/visual.spec.ts-snapshots/*.png        4 baseline di-regenerate (prod build)
playwright.config.ts               +1/-1  PLAYWRIGHT_PORT override
scripts/update-hero-badge.mjs      NEW    script patch CMS badge
```

## Hasil test (produksi build :3417)

- `npx playwright test e2e/design-dec17.spec.ts` → **8/8 pass**
- `npx playwright test e2e/visual.spec.ts` → **4/4 pass** (baseline darwin di-regenerate; diff = perubahan tab yang memang diminta. Catatan: di dev server test form-card-1440 sempat timeout di `waitForFunction` reveal — itu quirk IntersectionObserver ScrollCraft di dev/StrictMode, bukan regresi; di prod build pass)
- `npm test` (node --test) → **332/332 pass**
- `npx tsc --noEmit` → clean
- `eslint` pada file yang disentuh → clean (warning `<img>` pre-existing saja)

## Catatan

- Tidak ada commit/push/PR/deploy sesuai instruksi. File `_backups/zakiyatul-athfal/REPORT.md` yang sudah modified + file backup/foto untracked lain milik task sebelumnya tidak disentuh.
- Publikasi ke live menunggu deploy (atau revalidate untuk chip CMS yang sudah ter-patch — berlaku untuk kedua situs).

---

# Publikasi (17 Des ~03:38 UTC)

- **PR:** https://github.com/Sprazuto/mxdp-app/pull/50 — squash-merged
- **Merge SHA:** `dad7714c757921598d770045fd9b857001092068` (on `main`)
- **CI:** PR checks all pass — Typecheck/lint/unit/build ✓, Playwright Chromium ✓ (104 pass, 2 skip CMS-gated), Vercel preview ✓. Main CI run 49969276295 success. (Percobaan pertama gagal pada baseline linux + asumsi env CMS di spec baru — diperbaiki commit `a492b71`: spec dibuat env-tolerant, baseline linux form-card di-promote dari actual CI.)
- **Cloudflare:** `npm run deploy:vinext` → `cf deploy` → Worker `mxdp-zakiyatul-athfal` version `7429bddf-5eeb-401c-bef7-9846b6075a71` live di mxdp-zakiyatul-athfal.umikami.workers.dev. zakiyatul-athfal.pages.dev = Pages project proxy (`pages-proxy/_worker.js`) ke Worker tsb — tidak perlu redeploy terpisah.
- **Vercel:** mxdp.vercel.app auto-deploy dari main — marker kode baru terverifikasi live.

## Verifikasi live (DOM metrics via headless Chromium)

| Cek | pages.dev @1440 | pages.dev @390 | vercel @1440 | vercel @390 |
|---|---|---|---|---|
| Chip "masa depan dimulai disini" | ✓ | ✓ | ✓ | ✓ |
| Cloud shadow di paruh bawah | ✓ (222.7>208.8) | ✓ | ✓ | ✓ |
| Tab icon+text center delta | 0.008px | wrap 2 baris balance | 0.008px | 12.75px (wrap) |
| #kunjung sticky | sticky top:96, pin→release | static | sticky | static |
| Profile grid | 2 kol | 1 kol | 2 kol (536×2) | 1 kol |
| Footer tel links | 2 | 2 | 2 | 2 |
| Horizontal overflow | none | none | none | none |

Screenshot: /tmp/live-hero-1440.png, live-tabs-{1440,390}.png, live-footer-1440.png, live-profile-1024.png (juga disalin ke `_backups/zakiyatul-athfal/shots-dec17/`).
