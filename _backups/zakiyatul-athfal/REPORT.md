# Zakiyatul Athfal — Work Log

## 2026-12-17 — Verifikasi foto resmi ke-2 + pencarian Instagram (task_cce164eddcdd)

**Foto resmi ke-2 `70010575-2.jpg` — TIDAK ditambahkan (duplikat).**
`foto_sekolah` di endpoint full-detail kini memuat 2 entri
(`.../70010575-2.jpg` dan `.../70010575-1.jpg`), tetapi file yang dilayani
identik byte-per-byte: MD5 `4130451ae215c5a68859d0ec1d4c6d6a` untuk keduanya
(1028×628, 79.640 B). Foto tersebut sudah ada di CMS sebagai kartu environment
"Gedung Sekolah" sejak task_51d6154ecd24 — menambahkannya lagi hanya membuat
duplikat. Salinan disimpan di `scripts/photos-src/real-70010575-2.jpg` sebagai
bukti. Isi foto: gedung + papan nama resmi (NPSN, IOP 421.1/1179.2-Disdik/2021)
+ banner pendaftaran (Bu Fera 0811-2153-894, Bu Lillis 0822-1695-0012) — konsisten
dengan data kontak yang sudah dipakai.

**Instagram — belum terverifikasi, URL diminta ke owner.**
Owner menyebut sekolah aktif di Instagram, tetapi akun tidak dapat ditemukan/
diverifikasi tanpa login:
- Pencarian web untuk variasi "Zakiyatul/Zakiyyatul Athfal", KB/RA, Pacet,
  Cipeujeuh, Bumi Padma, Majalaya, "Sarimekar Sejahtera", NPSN 70010575 →
  nol hasil Instagram/Facebook; hanya direktori data (Kemendikdasmen,
  DaftarSekolah, PaudPedia, exa.ai).
- Probe langsung `instagram.com/<handle>` (zakiyatulathfal,
  zakiyatul_athfal, kbzakiyatulathfal, zakiyatulathfalpacet, dst.) → Instagram
  melayani shell login yang identik untuk handle ada/tidak-ada; endpoint
  `web_profile_info` juga gated (404 untuk semua, termasuk handle kontrol).
- Mirror viewer (Dumpor, Greatfon, Imginn, Imgsed) → diblokir bot-check.
- `facebook.com/<handle>` → gated (title "Error" untuk semua).
- Twibbonize `zakiyatulathfal` → 404; `zakiyyatulathfal` adalah RA lain di
  Cilimus, Kuningan (NPSN 69736454) — BUKAN sekolah ini.
- Sekolah senama yang harus dihindari: RA/BA/TA Zakiyyatul Athfal Cilimus–
  Kuningan (NPSN 69736454), Twibbonize "RA Zakiyyatul Athfal" (2021).

Status: diblokir menunggu URL akun resmi dari owner untuk verifikasi identitas
(alamat/foto gedung/kontak) sebelum menautkan ke `siteSettings.socialMedia.instagram`
(field sudah ada, ter-render di footer + JSON-LD sameAs).

**Verifikasi publik (17 Des 2026):** `zakiyatul-athfal.pages.dev` dan
`mxdp.vercel.app` → HTTP 200; render menampilkan "Zakiyatul Athfal",
"Kelompok Bermain", "74", "Siswa (40 L · 34 P)", "PAUD Merdeka", "Pagi/5 hari",
"Gedung Sekolah". Wordmark/tagline/desain utuh.

### Tindak lanjut (task_c815ffc0931a) — Instagram resmi tertaut

Owner menjawab (item 196) dengan dua handle milik sekolah:
`kb.zakiyatulathfal` dan `koberzakiyatulathfal`. Diverifikasi langsung 17 Des
2026 via halaman publik `instagram.com/<handle>` (UA mobile) + halaman
`.../embed/` (memuat `graphql_media` tanpa login):

|| @kb.zakiyatulathfal | @koberzakiyatulathfal |
|---|---|---|
| Nama profil | Kober Zakiyatul Athfal | KOBER ZAKIYATUL ATHFAL |
| Followers/following/posts | 104 / 111 / **86** | 43 / 26 / **5** |
| Bio | "masa depan dimulai disini" · Happy • Creative • Religious · ✨AKREDITASI B✨ | Jl.raya majalaya-pacet km 07 desa cipeujeuh (PERUMAHAN BUMI PADMA) |
| Rentang posting | 21 Jul – 14 Okt 2026 (aktif) | 27 Mei – 15 Okt 2022 (lama/nonaktif) |

Keduanya cocok dengan sekolah (nama, alamat Bumi Padma–Cipeujeuh–Pacet,
akreditasi B) — konsisten dengan konfirmasi owner. **@kb.zakiyatulathfal**
adalah akun aktif/utama; **@koberzakiyatulathfal** adalah akun lama (terakhir
posting Okt 2022).

Bukti identitas: bio akun lama mencantumkan alamat persis sekolah; bio akun
aktif mencantumkan "AKREDITASI B"; posting akun aktif menyebut "KB Zakiyatul
Athfal" + hashtag #kbzakiyatulathfal pada kegiatan sekolah (cooking class
sop buah 14 Okt 2026, outing class ke Lanud Husein Sastranegara & Museum
Geologi 16 Sep 2026, Maulid Nabi 28 Agu 2026, lomba HUT RI ke-81, 19–20 Agu
2026).

CMS backup before mutation: `sanity-dataset-20261217-pre-instagram.json`
(26 docs: homePage, siteSettings, 4 program, 5 teacher, 15 imageAsset).

Perubahan CMS:
- `siteSettings.socialMedia.instagram` =
  `https://www.instagram.com/kb.zakiyatulathfal/` (akun aktif utama).
  Field sudah ada; ter-render otomatis di footer + JSON-LD `sameAs`.

Tidak ditambahkan/diubah:
- Akun lama @koberzakiyatulathfal tidak ditautkan (nonaktif sejak 2022;
  hanya satu field `instagram` yang tersedia — didokumentasikan di sini).
- **Tidak ada foto Instagram yang dipakai**: seluruh aset visual posting
  menampilkan anak-anak (identitas anak tidak boleh dikumpulkan/dipakai);
  flyer PPDB 2022/2023 juga memuat foto wisuda anak. Foto Kemendikdasmen
  ke-2 tidak ditambahkan (duplikat, sesuai temuan sebelumnya).
- `contactPhone` TIDAK diubah walau flyer 2022 mencantumkan nomor berbeda
  (Bu Fera 08112188894 / Bu Lilis 081214088464 vs banner foto resmi
  0811-2153-894 / 0822-1695-0012) — divergensi dicatat untuk verifikasi owner.
- Data fasilitas dari flyer resmi (1 Aula, 2 Ruang Kelas, 1 Ruang Kantor,
  Sarana bermain, Pantri, Ruang Tunggu Bunda, Wifi/Internet Gratis) konsisten
  dengan Dapodik (ruang_kelas_baik=2, akses_internet=Wireless) — dicatat,
  tidak diubah ke kartu environment agar tetap dalam scope.

Verifikasi publik (17 Des 2026, setelah mutasi):
- `zakiyatul-athfal.pages.dev` — HTTP 200; `instagram.com/kb.zakiyatulathfal/`
  muncul di render (footer + JSON-LD); wordmark/tagline/data utuh.
- `mxdp.vercel.app` — hasil identik.

### Tinjau ulang aset resmi (task_7e3e464ca150) — logo resmi terpasang

Ditinjau ulang seluruh aset yang dapat diakses publik tanpa login dari kedua
akun Instagram resmi (profil + halaman `/embed/`). Hasil kategorisasi:

**Dipakai (dasar jelas — aset identitas resmi sekolah):**
- **Logo resmi** = foto profil @kb.zakiyatulathfal: logo lingkar "KELOMPOK
  BERMAIN ZAKIYATUL ATHFAL — Masa Depan Dimulai Disini" (150×150, satu-satunya
  turunan yang dilayani CDN Instagram tanpa login). Logo adalah aset identitas
  resmi sekolah di akun resmi yang dikonfirmasi owner — basis penggunaan
  untuk situs sekolah jelas.
- CMS backup before mutation:
  `sanity-dataset-20261217-pre-official-logo.json` (26 docs).
- Perubahan: `siteSettings.logo` + `siteSettings.favicon` ← asset
  `image-8896af120a8e0b902ffa3ab8c28fbc6038417b82-150x150-jpg`
  (alt: "Logo resmi Kelompok Bermain Zakiyatul Athfal"). Kedua field sudah
  ada dan ter-wire: logo → `wordmark__mark` (2.5rem ≈40px, 150px = ~3.75x
  DPR, tajam), favicon → `icons.icon` (menggantikan fallback `/logo.png`).
  Sumber disimpan: `scripts/photos-src/real-logo-ig-kb.zakiyatulathfal.jpg`.
- Verifikasi publik (17 Des 2026): kedua situs me-render
  `<img class="wordmark__mark" src=".../8896af...150x150.jpg">` di header dan
  `rel="icon"` → URL Sanity CDN yang sama. pages.dev sempat cache ~1 menit.
  Wordmark/tagline/desain lain utuh.

**Butuh izin owner sebelum disalin (foto kegiatan resmi, anak teridentifikasi):**
Foto-foto kegiatan sekolah yang diterbitkan resmi tetapi memuat wajah anak —
tidak disalin tanpa persetujuan eksplisit owner (hak pakai + konteks persetujuan
orang tua belum jelas; publik ≠ bebas lisensi):
- @kb.zakiyatulathfal (aktif): instagram.com/p/Dedy2rMGHkd (cooking class sop
  buah, 14 Okt 2026), /p/DdXk62jEzvi (outing class Lanud Husein + Museum
  Geologi, 17 Sep 2026), /p/DcvBCNVGMoo (Maulid Nabi, 1 Sep 2026),
  /p/DcQnLJDmDMk (lomba HUT RI-81, 20 Agu 2026), /p/DbUrxitGORS (28 Jul 2026),
  /p/DbDJ7aHmFro (21 Jul 2026).
- @koberzakiyatulathfal (lama): instagram.com/p/CeDhHHwLzwf (cooking class,
  27 Mei 2022 — termasuk foto suasana ruang rak sepatu), /p/CjuKP6zvtx5
  (Maulid, 15 Okt 2022), /p/Ce8B7FeLhbu (pelepasan & pentas kreasi, 18 Jun
  2022), /p/Ce3ST2xrPCQ (flyer PPDB 2022/2023 — grafis, tetapi memuat foto
  wisuda anak), /p/Ce8A6j8MD6D (video pelepasan, 18 Jun 2022).
- Opsi tanpa menyalin: embed resmi/tautan posting (perlu keputusan owner/kode).
- Avatar @koberzakiyatulathfal TIDAK layak: kolase foto wisuda anak.

**Tidak dapat diakses tanpa login:**
- Halaman embed profil hanya mengekspos ~6 posting terbaru; ~80 posting lama
  @kb.zakiyatulathfal (dari total 86) tidak terlihat — mungkin memuat foto
  gedung/ruangan lain. Perlu login/akses owner untuk menelusuri arsip.

**Divergensi kontak (dicatat, TIDAK diubah):**
- CMS saat ini (dari banner pada foto resmi Kemendikdasmen 70010575-1.jpg):
  Bu Fera 0811-2153-894 / Bu Lillis 0822-1695-0012.
- Flyer PPDB TA 2022/2023 (posting @koberzakiyatulathfal, 16 Jun 2022,
  /p/Ce3ST2xrPCQ): "BU FERA: 08112188894" / "BU LILIS: 081214088464".
- Nomor berbeda; kontak CMS dipertahankan (sumber lebih baru + foto resmi
  gedung). Perlu konfirmasi owner nomor mana yang aktif.

### Pemasangan foto kegiatan resmi (task_dffcefd389e4)

**Izin owner:** "Sudah, gunakan foto layak" (item 196) — eksplisit mengizinkan
foto kegiatan resmi sekolah untuk situs.

CMS backup before mutation: `sanity-dataset-20261217-pre-ig-photos.json`
(27 docs).

**Ketersediaan sumber:** 6 posting terbaru @kb.zakiyatulathfal (akun aktif)
semuanya video — `display_url` hanya melayani bingkai kosong dan `video_url`
tidak terekspos tanpa login, jadi tidak ada still yang dapat diperoleh dari
akun aktif. Foto still yang dapat diakses berasal dari posting akun lama
@koberzakiyatulathfal — konteks tetap tepat: cooking class adalah kegiatan
berulang yang masih berjalan (dilakukan lagi 14 Okt 2026 di akun aktif).
~80 posting lama akun aktif tidak terlihat tanpa login.

**3 foto asli dipasang** (semua dari posting instagram.com/p/CeDhHHwLzwf/
"Kegiatan cooking class Kober Zakiyatul Athfal", 27 Mei 2022, 1080×1080):

| Slot kartu environment | Asset Sanity | Isi foto (sesuai nama kartu) |
|---|---|---|
| Ruang Kelas Cerah | `image-3c97415e…-1080x1080-webp` | Kelas terang: anak-anak di meja warna-warni dekat jendela |
| Sudut Makan Bersama | `image-2f17327c…-1080x1080-webp` | Anak-anak makan bersama hasil cooking class di meja kelas |
| Studio Seni & Kreasi | `image-907ef16a…-1080x1080-webp` | Proyek tangan kecil: membentuk adonan donat di meja karya bersama guru |

Kriteria pemilihan: foto tajam 1080px, kegiatan pendidikan biasa, ruang/aspek
yang dinamai kartu benar-benar terlihat di foto (tidak mengeklaim fasilitas
yang tidak tampak), tanpa nama/identitas anak di alt maupun caption CMS.
Slot lain tetap stok karena tidak ada foto asli yang cocok (taman bermain,
pojok baca, balok, toilet, area istirahat); foto panggung/wisuda tidak
dipakai untuk kartu ruangan. File sumber: `scripts/photos-src/real-ig-20220527-*.jpg`.

Render memakai pipeline yang sama: `urlFor` `fit('crop')` + `crop('entropy')`,
`auto('format')` (webp), `w=960&h=640`, lazy loading, width/height tetap
(tanpa CLS). Alt deskriptif menyebut aktivitas + "foto resmi Instagram
sekolah, Mei 2022" — tidak mengklaim ruangan yang tidak terlihat.

Verifikasi publik (17 Des 2026): ketiga URL asset muncul di HTML
`zakiyatul-athfal.pages.dev` dan `mxdp.vercel.app` dengan parameter crop
yang benar; nama kartu dan alt tampil; logo, wordmark, tagline, program,
kontak utuh.

## 2026-12-17 — Refresh data Dapodik semester gasal 2026/2027 (task_91ccc0057fec)

CMS backup before mutation: `sanity-dataset-20261217-pre-dapodik-refresh.json` (26 docs).
Script: `scripts/update-dapodik-2026.mjs`.

Sumber (diverifikasi langsung 17 Des 2026, bukan indeks pencarian):
- `GET https://sekolah.data.kemendikdasmen.go.id/v1/sekolah-service/sekolah/full-detail/30581051-C82B-464D-8808-49CE70CCC12E`
- `GET .../sekolah/peserta-didik/30581051-C82B-464D-8808-49CE70CCC12E`
- `GET .../sekolah/rombongan-belajar/30581051-C82B-464D-8808-49CE70CCC12E`
- `GET .../sekolah/akreditasi/30581051-C82B-464D-8808-49CE70CCC12E`

Periode data resmi: `semester_id 20261` — "2026/2027 Gasal" (entri kurikulum
tercatat pada semester_id 20251).

| Fakta | Nilai endpoint live |
|---|---|
| Kurikulum | Kurikulum PAUD Merdeka |
| Waktu penyelenggaraan | Pagi/5 hari (tanpa jam/hari spesifik) |
| Peserta didik | 74 = 40 L + 34 P (semester 20261, semua di rombel KB) |
| Rombel | 5 (rombel_kb=5) — rasio siswa/rombel 15 |
| Luas tanah milik | 126 m² |
| Guru (PTK) | 6 (semua perempuan); rasio siswa/guru 13 |
| Akreditasi | B (tahun 2023) |
| Ruang kelas baik | 2 |

Catatan divergensi: indeks pencarian menyebut 35 siswa perempuan (total 75);
endpoint live resmi menunjukkan **34 P / total 74** pada semester 20261.
Nilai CMS mengikuti endpoint live. Fakta `Siswa` di `homePage.profile` diubah
75 → 74 dengan label "Siswa (40 L · 34 P)".

Perubahan CMS:
- `homePage.profile.facts`: ditambah Kurikulum, Penyelenggaraan, Luas Tanah,
  dan Data per Semester; siswa dikoreksi ke 74.
- `homePage.profile.body`: menyebut Kurikulum PAUD Merdeka + belajar pagi
  5 hari sepekan.
- `siteSettings.operatingHours`: "Pagi/5 hari" (sebelumnya kosong).

Tidak diubah: wordmark "Zakiyatul Athfal", tagline "Kelompok Belajar",
program Montessori, fasilitas, staf, dan kontak.

Temuan tambahan (belum dipakai): endpoint `foto_sekolah` kini memuat foto resmi
kedua `70010575-2.jpg` (papan nama + banner pendaftaran) — tersedia bila owner
ingin menambah foto asli.

Verifikasi publik (17 Des 2026, setelah mutasi):
- `zakiyatul-athfal.pages.dev` — render menampilkan `74`, "Siswa (40 L · 34 P)",
  "PAUD Merdeka", "Pagi/5 hari", "126 m²", "Gasal 2026/2027"; wordmark/tagline/
  Montessori utuh; tidak ada sisa "75".
- `mxdp.vercel.app` — hasil identik.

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
