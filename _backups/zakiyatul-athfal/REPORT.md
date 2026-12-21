# Zakiyatul Athfal — Work Log

## 2026-12-21 — Hapus semua penanda "contoh" dari tampilan (task_d3262a88c54d)

CMS backup before mutation: `sanity-dataset-20261221-pre-marker-cleanup.json` (42 docs).

Keputusan owner: konten dummy boleh tetap untuk show, tapi TIDAK ada penanda
"contoh"/"dummy" yang terlihat di mana pun — termasuk preview Studio. Migrasi
`scripts/clean-contoh-markers.mjs` menulis ulang string field yang memuat
marker "(contoh …)" menjadi teks wajar tanpa marker:

- `homePage.admission.feeNote` — "(contoh — bukan ketetapan resmi)" dihapus
- `homePage.admission.scheduleNote` — "(contoh — bukan jadwal resmi)" dihapus
- `homePage.admission.requirements[0..2]` — sufiks "(contoh)" dihapus
- `program-contoh-kelompok-bermain` — `schedule`, `fee`, `requirements[0..2]`
- `program-contoh-tk-a` — `schedule`, `fee`, `requirements[0..2]`
- `program-contoh-tk-b` — `schedule`, `fee`, `requirements[0..2]`
- `program-montessori` — `schedule`, `fee`, `requirements[0..2]`

Yang SENGAJA dipertahankan: field internal `provenance` (16 item `contoh` +
`terverifikasi`), `_id` dokumen `program-contoh-*` (tidak pernah dirender —
slug bersih), seluruh nilai terverifikasi. Kode: prefiks preview `(contoh)`
(`withProvenancePreview`) dihapus dari `provenance.ts`/`homePage.ts`/
`teacher.ts`; field provenance tetap ada dengan label netral "Status konten";
`provenance` dikeluarkan dari proyeksi GROQ publik teacher; template Studio
diganti `programOperationalTemplate` (judul & nilai bebas marker, `isActive:
false` tetap menjaga draft keluar dari query publik).

---

## 2026-12-21 — Penanda `provenance` konten contoh (task_411a0e1236be)

CMS backup before mutation: `sanity-dataset-20261221-pre-contoh-provenance.json` (42 docs).

UAT menginventaris konten generik yang masih tampil: 9 kartu fasilitas
(`homePage.environment.items[]`), 4 profil pendidik non-kepsek (dokumen
`teacher`), dan klaim keamanan belum terverifikasi (`homePage.safety.items[]`,
incl. "Pengawasan CCTV" dan "P3K & pertolongan pertama").

Field internal baru `provenance` (`sanity/schemas/provenance.ts`) — nilai
`contoh` / `terverifikasi`, hanya tampil di Studio (prefiks `(contoh)` pada
preview), tidak pernah dirender publik. Migrasi
`scripts/update-contoh-provenance.mjs` menandai:

- 9 item `environment.items[]` → `contoh`
- 7 item `safety.items[]` → `contoh`
- 4 dokumen teacher generik → `contoh`
- `teacher-kepala-sekolah` → `terverifikasi`

Field verified (identitas, statistik, kontak, foto, data kepsek) tidak
disentuh — hanya marker aditif yang ditulis. Script idempotent: marker
`terverifikasi` owner tidak pernah diturunkan.

---

## 2026-12-17 — Aset asli sekolah (task_51d6154ecd24)

CMS backup before mutation: `sanity-dataset-20261217-pre-real-assets.json` (24 docs).

Owner meminta memprioritaskan data/gambar ASLI sekolah sebelum stok generik.
Hasil riset sumber publik:

| Sumber | Hasil |
|---|---|
| Profil Sekolah Kita Kemendikdasmen (sekolah.data.kemendikdasmen.go.id, NPSN 70010575) | **1 foto asli**: gedung + papan nama resmi sekolah — `file.data.kemendikdasmen.go.id/sekolahkita/70/7001/70010575-1.jpg` (diunggah operator sekolah; dipakai sebagai foto resmi milik sekolah) |
| Google Maps / Business listing | Listing ada (-7.0906336, 107.7133233) — **nol foto pengguna**; hanya thumbnail Street View (hak cipta Google, tidak dipakai) |
| Paudpedia, DaftarSekolah.net, sekolah.bandungkab.go.id, referensi Kemendikdasmen | Data teks saja, tidak ada foto |
| Facebook / Instagram / berita lokal / Twibbonize | Tidak ditemukan akun/halaman sekolah ini ("RA Zakiyyatul Athfal" di Twibbonize adalah sekolah lain di Aceh) |

Data asli yang dipakai (semua tercatat publik):
- **Foto gedung resmi** → kartu environment ke-9 "Gedung Sekolah" (foto asli pertama di situs).
- **Kepala Sekolah: Euis Nurjamilah, S.Ag** (Dapodik via daftarsekolah.net) → dokumen `teacher-kepala-sekolah`, badge inisial — nama asli TIDAK dipasangkan dengan foto stok.
- **Kontak pendaftaran** dari banner sekolah di foto resmi: `contactPhone` = 0811-2153-894 (Bu Fera) / 0822-1695-0012 (Bu Lillis); `whatsappNumber` = 628112153894. Owner perlu memverifikasi nomor ini masih aktif.
- Fakta registry lain yang sudah dipakai sebelumnya: NPSN 70010575, akreditasi B, yayasan Sarimekar Sejahtera, SK 421.1/1179.2-Disdik/2021, berdiri 15 Apr 2021.

Stok generik tetap dipakai untuk 8 slot ruangan + 4 potret pendidik karena
tidak ada foto asli interior/guru yang tersedia (plan B per instruksi).

---

## 2026-12-16 — Foto lisensi-bebas untuk slot visual (task_a607cbc11130)

CMS backup before mutation: `sanity-dataset-20261216-pre-photos.json` (6 docs).

All imagery below is license-free stock — **no photo depicts or claims to depict
the actual school, staff, or students of Zakiyatul Athfal**. Replace with real
photos when available (same Sanity fields: `environment.items[].image`,
`teacher[].photo`). Source files are also kept in `scripts/photos-src/`.

### Kartu Lingkungan Belajar (homePage.environment.items[].image)

| Slot | File | Sumber | Lisensi |
|---|---|---|---|
| Ruang Kelas Cerah | unsplash-1567746455504-cb3213f8f5b8.jpg | Unsplash photo-1567746455504-cb3213f8f5b8 | Unsplash License |
| Taman Bermain Luar | flickr-a2e51591-playground.jpg | Flickr "Playground" — dadblunders, flickr.com/photos/17176594@N06/7246875624 | CC BY 2.0 |
| Pojok Baca & Cerita | flickr-f3129734-books.jpg | Flickr "Picture Books" — Enokson, flickr.com/photos/47823583@N03/4385119849 | CC BY 2.0 |
| Studio Seni & Kreasi | unsplash-1503454537195-1dcabb73ffb9.jpg | Unsplash photo-1503454537195-1dcabb73ffb9 | Unsplash License |
| Sudut Balok & Mainan Edukasi | unsplash-1587654780291-39c9404d746b.jpg | Unsplash photo-1587654780291-39c9404d746b | Unsplash License |
| Sudut Makan Bersama | flickr-ce1ae76b-snack.jpg | Flickr "Snack time!" — quinn.anya, flickr.com/photos/53326337@N00/46346461531 | CC BY-SA 2.0 |
| Toilet & Sanitasi Anak | flickr-81e3eb64-handwash.jpg | Flickr "washing child's hands" — joguldi, flickr.com/photos/55573153@N00/409575025 | CC BY 2.0 |
| Area Istirahat | flickr-d24dde17-nap.jpg | Flickr "sleeping preschooler" — sdminor81, flickr.com/photos/47319616@N00/2652965431 | CC BY 2.0 |

### Foto Pendidik (teacher[].photo)

| Dokumen | File | Sumber | Lisensi |
|---|---|---|---|
| teacher-montessori (Ibu Ratna Dewi) | unsplash-1573497019940-1c28c88b4f3e.jpg | Unsplash photo-1573497019940-1c28c88b4f3e | Unsplash License |
| teacher-kelompok-bermain (Ibu Sari Wulandari) | unsplash-1544005313-94ddf0286df2.jpg | Unsplash photo-1544005313-94ddf0286df2 | Unsplash License |
| teacher-tk-a (Ibu Maya Kusuma) | unsplash-1567532939604-b6b5b0db2604.jpg | Unsplash photo-1567532939604-b6b5b0db2604 | Unsplash License |
| teacher-tk-b (Ibu Dian Puspita) | unsplash-1580489944761-15a19d654956.jpg | Unsplash photo-1580489944761-15a19d654956 | Unsplash License |

Catatan: Unsplash License mengizinkan penggunaan bebas tanpa atribusi; CC BY /
CC BY-SA mengharuskan atribusi (dokumen ini adalah catatan atribusinya) dan,
untuk BY-SA, pembagian lisensi yang sama pada adaptasi.

### Teknis

- Gambar disimpan sebagai asset Sanity; URL dibangun via `urlFor()` dengan
  `auto('format')` (webp/avif otomatis), `fit('crop')` + `crop('entropy')`,
  `loading="lazy"`, `decoding="async"`, dan atribut width/height (anti-CLS).
- Semua gambar berada di bawah fold — hero (LCP) tetap ScrollCraft art.
- Skema: `homePage.environment.items[]` mendapat field `image` opsional
  (hotspot + alt). Render fallback tetap ikon chip bila `image` kosong.
- 4 dokumen `teacher` dibuat (nama pendidik rekaan netral per keputusan owner);
  sebelumnya bagian ini dirender dari `teachersFallback` (badge inisial).
  `EducatorBadge` tetap dipakai saat `photo` kosong.
