# Field Operasional CMS (jadwal / biaya / syarat)

Field Sanity opsional yang bisa diisi owner lewat Studio (`/studio`) tanpa
menyentuh kode. **Kosong = tidak dirender sama sekali** — desain situs tidak
berubah sampai field diisi.

| Dokumen Studio | Field | Render |
| --- | --- | --- |
| `Program` (tiap dokumen) | `schedule`, `fee`, `requirements[]` | blok `Jadwal / Biaya / Syarat` di kartu program |
| `Home Page` → `admission` | `requirements[]`, `scheduleNote`, `feeNote` | kartu "Syarat pendaftaran" + catatan Jadwal/Biaya di section Admisi |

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
