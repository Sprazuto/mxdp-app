# Runbook Konten CMS per Klien (`client-content.mjs`)

Alur aman untuk mengganti konten Sanity (siteSettings, homePage, program,
facility, teacher) lewat file JSON — tanpa membuka Studio bila tidak perlu.
Kredensial dibaca dari `--env <path>` | `MXDP_ENV_FILE` | `./.env.local` |
`~/mxdp-app/.env.local`; nilai tidak pernah dicetak.

## Perintah

```sh
npm run content:export -- --out clients/<slug>.content.json --client <slug>
npm run content:validate -- <file>
npm run content:preview -- <file>
npm run content:apply -- <file> --yes
npm run content:verify -- --client <slug> <docId...> [--note "<teks>"]
node scripts/client-content.mjs unverify --client <slug> <docId...>
```

- **export** (read-only): dump dokumen live → file konten siap edit. Id yang
  terdaftar di manifest ditandai `provenance: "verified"`; dokumen bermarker
  contoh/dummy ditandai `"demo"`; sisanya `"unmarked"`.
- **validate**: cek struktur offline — target, tipe, `_id` unik, provenance,
  field terlarang, dan pola secret (file menolak menyimpan token/key).
- **preview** (read-only): rencana diff per dokumen — `create`, `update`
  (daftar field yang berubah), `noop`, `blocked`, `keep` (live lain tidak
  disentuh — tool tidak pernah delete).
- **apply**: butuh `--yes`. Backup terverifikasi (0600 + sha256) ditulis ke
  `../backups/` SEBELUM mutasi; file backup adalah file konten valid, jadi
  **restore = `content:apply <backup>`**. Update memakai patch SET/UNSET
  (field lain aman); create memakai `createOrReplace` → apply ulang = noop
  (idempoten). Setelah apply, nilai live diverifikasi ulang terhadap file.
- **verify / unverify**: menandai `_id` di `clients/<slug>.verified.json`
  (gitignored, per klien).

## Format file

Lihat `clients/content.schema.json` dan template siap-salin
`clients/example.content.json`:

```json
{
  "client": "<slug>",
  "target": { "projectId": "<id-proyek>", "dataset": "production" },
  "documents": [
    { "_id": "siteSettings", "_type": "siteSettings",
      "provenance": "demo",
      "fields": { "siteName": "..." },
      "unset": ["fieldYangDihapus"] }
  ]
}
```

## Guard

- **Target**: `target.projectId`/`dataset` di file harus sama persis dengan env;
  `--expect-project`/`--expect-dataset` menegaskan sisi env. Mismatch → ditolak
  sebelum jaringan.
- **Verified**: `_id` yang terdaftar di `clients/<slug>.verified.json` ditolak
  bila provenance file ≠ `verified` — data perkiraan tidak bisa menimpa data
  nyata. Memperbarui data verified → ubah provenance dokumen itu menjadi
  `"verified"` di file (lalu `--yes`), atau edit via Studio.
- **Konfirmasi**: apply menolak tanpa `--yes`; tidak ada flag yang mem-bypass.
- **Drafts & scope**: `_id` berawalan `drafts.` ditolak; draft Sanity tidak
  pernah diekspor/diubah. `--only <id|type>` membatasi apply ke subset.

## Alur demo → data nyata

1. Isi dataset baru dengan perkiraan: salin `example.content.json`, isi
   `target`, `content:validate`, `content:preview`, `content:apply --yes`.
   Semua doc berprovenance `demo` dan bermarker "(Contoh)" → ikut terhapus
   oleh `dummy:clean --with-sanity`.
2. Saat data nyata tiba: `content:export` (foto kondisi live), edit nilai di
   file hasil export, set `provenance: "verified"` untuk dokumen nyata,
   `content:apply <file> --yes` — apply mencatat id-nya ke manifest verified.
3. Mulai titik itu, file demo mana pun yang menyentuh id verified ditolak.

## Mengelola lewat Studio (alternatif UI)

`/studio` tetap cara termudah mengedit satu-dua field: deploy → buka
`https://<domain>/studio`, login akun Sanity owner. Field kosong di
siteSettings/homePage otomatis jatuh ke fallback `src/content/defaults.ts` /
`SITE`, jadi mengisi CMS optional bersifat inkremental.

## Field operasional (jadwal / biaya / syarat)

Field baru — **semua optional, kosong = tidak dirender sama sekali**:

| Dokumen Studio | Field | Render |
| --- | --- | --- |
| `Program` (tiap dokumen) | `schedule`, `fee`, `requirements[]` | blok `Jadwal / Biaya / Syarat` di kartu program |
| `Home Page` → `admission` | `requirements[]`, `scheduleNote`, `feeNote` | kartu "Syarat pendaftaran" + catatan Jadwal/Biaya di section Admisi |

Alur edit (tanpa terminal):

1. Buka `https://<domain>/studio` → login akun Sanity.
2. Untuk jadwal/biaya program: buka dokumen **Program** → isi `Jadwal`,
   `Biaya`, `Syarat` → **Publish**. Untuk syarat umum pendaftaran: buka
   **Home Page** → bagian *Admission* → isi `Requirements`, `Schedule
   note`, `Fee note` → **Publish**.
3. Perubahan tampil di situs ≤ 1 jam (revalidate) atau seketika lewat
   `/api/revalidate`.

Tulis nilai perkiraan dengan marker `(contoh — bukan ketetapan resmi)`
selama belum ada ketetapan owner — marker ikut dirender sehingga tidak
bisa disalahartikan sebagai angka resmi.

**Template contoh:** di Studio ada item struktur *"Program — template
contoh"* (`sanity/templates.ts`). Membukanya membuat draft program BARU
yang sudah terisi nilai perkiraan bermarker `(contoh)` — jadwal, biaya,
syarat, durasi, umur — siap diedit visual lalu di-publish. `isActive`
dimatikan, jadi draft tidak tampil di situs sampai nilai nyata dimasukkan
dan diaktifkan. Template hanya berlaku saat dokumen dibuat — tidak pernah
mengisi dokumen yang sudah ada.

**Status verifikasi:** edit authenticated via Studio belum terverifikasi
manual (butuh login akun Sanity owner — tidak di-workaround). Yang sudah
dibuktikan otomatis: fixture Sanity yang dimock eksplisit → resolver →
gate render (`src/lib/sanity/cms-fixtures.test.mjs`), dan screenshot
render di bawah.

Bukti render: `docs/screenshots/cms-content/` —
`program-meta-demo-1440.png` (kartu program dengan meta terisi vs kartu
tanpa meta di sebelahnya), `program-meta-demo-390.png` (tampilan mobile),
`admissions-info-demo-390.png` (kartu syarat + catatan Jadwal/Biaya),
`home-1440.png` (beranda merender data CMS live).
