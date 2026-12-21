# Field Operasional CMS (jadwal / biaya / syarat)

Field Sanity opsional yang bisa diisi owner lewat Studio (`/studio`) tanpa
menyentuh kode. **Kosong = tidak dirender sama sekali** — desain situs tidak
berubah sampai field diisi.

| Dokumen Studio | Field | Render |
| --- | --- | --- |
| `Program` (tiap dokumen) | `schedule`, `fee`, `requirements[]` | blok `Jadwal / Biaya / Syarat` di kartu program |
| `Home Page` → `admission` | `requirements[]`, `scheduleNote`, `feeNote` | kartu "Syarat pendaftaran" + catatan Jadwal/Biaya di section Admisi |
| `Dokumen Legalitas` (tiap dokumen) | `title`, `summary`, `documentNumber`, `issuer`, `issuedDate`, `file`, `order` | kartu unduh di halaman `/legalitas` + tautan "Legalitas" di footer & bagian Profil beranda |

## Dokumen legalitas (`/legalitas`)

Tipe dokumen **`Dokumen Legalitas`** (`legalDocument`) memuat SK pendirian,
akreditasi, NPSN, yayasan, dan dokumen resmi lain. Semua field kecuali
`title` opsional — field kosong tidak dirender.

- **`file` kosong** → kartu bertanda *"Data registry"* menawarkan PDF
  **"Ringkasan Data Registry"** yang dibuat otomatis dari field nomor/
  penerbit/tanggal/ringkasan. Ini **bukan pindai dokumen** — labelnya
  menyatakan itu di halaman dan di dalam PDF.
- **`file` terisi** (PDF/gambar) → kartu bertanda *"Dokumen asli"* dan
  tombol unduh mengarah ke berkas tersebut.
- Tanpa satu pun dokumen terbit, `/legalitas` menampilkan status kosong
  dan tautan footer tidak muncul.

## Penanda internal `provenance` (contoh vs terverifikasi)

Kartu fasilitas, profil pendidik, dan poin keamanan membawa field internal
**`provenance`** ("Status konten (internal)") dengan dua nilai:

- **`contoh`** — isi masih generik/perkiraan; ganti dengan data nyata.
- **`terverifikasi`** — owner sudah mengganti/mengonfirmasi isi.

Field ini **tidak pernah tampil di situs publik** — ia hanya membuat entri
contoh berprefiks `(contoh)` di daftar Studio, supaya owner tahu mana yang
masih perlu diganti. Kosong = belum ditandai.

| Lokasi konten | Dokumen Studio | Cara edit |
| --- | --- | --- |
| Kartu fasilitas (9) | **Halaman Beranda** → *Bagian Lingkungan Belajar* → `items[]` | buka item → ganti Nama/Deskripsi/Foto → set `provenance` = `terverifikasi` |
| Profil pendidik (4 generik + kepsek) | daftar **Teacher** | buka dokumen → ganti Nama/Role/Foto/dst → set `provenance` = `terverifikasi` |
| Poin keamanan (7, incl. klaim CCTV & P3K) | **Halaman Beranda** → *Bagian Keamanan* → `items[]` | buka item → ganti Judul/Deskripsi sesuai fasilitas nyata → set `provenance` = `terverifikasi` |

Setelah publish, perubahan tampil di situs ≤ 1 jam (revalidate) atau seketika
lewat `/api/revalidate`.

## Alur edit

1. Buka `https://<domain>/studio` → login akun Sanity.
2. Program: buka dokumen **Program** → isi `Jadwal`, `Biaya`, `Syarat` →
   **Publish**. Admisi umum: buka **Home Page** → bagian *Admission* → isi
   `Requirements`, `Schedule note`, `Fee note` → **Publish**.
3. Perubahan tampil di situs ≤ 1 jam (revalidate) atau seketika lewat
   `/api/revalidate`.

Tulis nilai perkiraan dengan marker `(contoh — bukan ketetapan resmi)` selama
belum ada ketetapan owner — marker ikut dirender sehingga tidak bisa
disalahartikan sebagai angka resmi.

## Template contoh

Item struktur Studio **"Program — template contoh"** (`sanity/templates.ts`)
membuka draft program BARU yang sudah terisi nilai perkiraan bermarker
`(contoh)` — siap diedit visual lalu di-publish. `isActive` dimatikan, jadi
draft tidak tampil di situs sampai nilai nyata dimasukkan dan diaktifkan.
Template hanya berlaku saat dokumen dibuat — tidak pernah mengisi dokumen
yang sudah ada.

## Bukti render

`docs/screenshots/cms-content/` — `program-meta-demo-1440.png` (kartu program
dengan meta terisi vs kartu tanpa meta), `program-meta-demo-390.png` (mobile),
`admissions-info-demo-390.png` (kartu syarat + catatan Jadwal/Biaya),
`home-1440.png` (beranda merender data CMS live).
