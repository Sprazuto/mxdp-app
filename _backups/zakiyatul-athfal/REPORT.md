# Zakiyatul Athfal — Work Log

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
