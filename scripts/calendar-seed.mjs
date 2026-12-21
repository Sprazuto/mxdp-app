#!/usr/bin/env node
// calendar-seed.mjs — one-off seed for the academic calendar + activity
// agenda (migration 20): the 2026 school-year calendar — Indonesian
// national holidays, semester breaks, school events, and assessment weeks —
// tagged seed_tag='calendar-seed-2026' so selective cleanup stays possible.
// Idempotent: rows carrying the seed tag are deleted first, then replanted.
//
// Two deliberately non-public rows prove the audience model: an internal
// school-wide note (parents see it, anon does not) and a rombel-scoped
// parents' meeting (only that rombel's parents see it).
//
// Config: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_ACCESS_TOKEN from env or
// .env.local / MXDP_ENV_FILE. Runs through the Management API — never
// prints credentials.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = process.env.MXDP_ENV_FILE ?? join(ROOT, ".env.local");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined)
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "")).hostname.split(".")[0];

// Replant only our own tagged rows — anything a human edited via /staf is
// seed_tag-less and therefore never touched.
const cleanSql = `DELETE FROM public.calendar_events WHERE seed_tag = 'calendar-seed-2026';`;

// (title, kind, start, end, description, is_public, rombel name | null)
const sql = `
INSERT INTO public.calendar_events
    (title, kind, start_date, end_date, description, is_public, rombel_id, seed_tag)
SELECT x.title, x.kind, x.sd::date, x.ed::date, x.dsc, x.pub,
       r.id, 'calendar-seed-2026'
FROM (VALUES
    ('Tahun Baru 2026', 'LIBUR', '2026-01-01', '2026-01-01',
     'Libur nasional Tahun Baru 2026. Selamat tahun baru untuk seluruh keluarga besar sekolah.',
     true, NULL),
    ('Hari Pertama Semester Genap 2025/2026', 'KEGIATAN', '2026-01-05', '2026-01-05',
     'Siswa dan staf kembali masuk setelah libur semester ganjil. Kegiatan belajar mengajar normal pukul 07.30 WIB.',
     true, NULL),
    ('Rapat Koordinasi Guru — Semester Genap', 'LAINNYA', '2026-01-03', '2026-01-03',
     'Rapat internal guru pukul 13.00 WIB membahas rencana pembelajaran semester genap. Layanan administrasi tutup lebih awal.',
     false, NULL),
    ('Isra'' Mi''raj Nabi Muhammad SAW 1447 H', 'LIBUR', '2026-01-16', '2026-01-16',
     'Libur nasional memperingati Isra'' Mi''raj Nabi Muhammad SAW.',
     true, NULL),
    ('Tahun Baru Imlek 2577 Kongzili', 'LIBUR', '2026-02-17', '2026-02-17',
     'Libur nasional Tahun Baru Imlek 2577 Kongzili.',
     true, NULL),
    ('Pekan Projek Profil Pelajar Pancasila', 'KEGIATAN', '2026-03-02', '2026-03-06',
     'Sepekan projek lintas tema "Aku Cinta Indonesia" — anak-anak berkarya, bercerita, dan memamerkan hasilnya di hari Jumat.',
     true, NULL),
    ('Penilaian Tengah Semester Genap', 'UJIAN', '2026-03-09', '2026-03-13',
     'Pekan penilaian tengah semester genap — observasi dan hasil karya harian anak, tanpa tes tertulis. KBM berjalan normal.',
     true, NULL),
    ('Libur Idul Fitri 1447 H', 'LIBUR', '2026-03-16', '2026-03-27',
     'Libur sekolah menyambut Hari Raya Idul Fitri 1447 Hijriah (hari raya 20–21 Maret). Siswa masuk kembali Senin, 30 Maret 2026.',
     true, NULL),
    ('Hari Suci Nyepi — Tahun Baru Saka 1948', 'LIBUR', '2026-03-19', '2026-03-19',
     'Hari raya Nyepi, termasuk dalam rentang libur Idul Fitri sekolah.',
     true, NULL),
    ('Wafat Isa Almasih (Jumat Agung)', 'LIBUR', '2026-04-03', '2026-04-03',
     'Libur nasional memperingati wafatnya Isa Almasih.',
     true, NULL),
    ('Pertemuan Wali Murid TK A Melati', 'KEGIATAN', '2026-04-10', '2026-04-10',
     'Pertemuan wali murid rombel TK A Melati pukul 09.00 WIB — membahas tumbuh kembang anak semester genap. Mohon kehadiran orang tua.',
     false, 'TK A Melati'),
    ('Hari Kartini — Pentas Budaya Mini', 'KEGIATAN', '2026-04-21', '2026-04-21',
     'Anak-anak mengenakan busana daerah, menari, dan bernyanyi merayakan Hari Kartini. Orang tua dipersilakan hadir pukul 08.30 WIB.',
     true, NULL),
    ('Hari Buruh Internasional', 'LIBUR', '2026-05-01', '2026-05-01',
     'Libur nasional Hari Buruh Internasional.',
     true, NULL),
    ('Kenaikan Isa Almasih', 'LIBUR', '2026-05-14', '2026-05-14',
     'Libur nasional memperingati Kenaikan Isa Almasih.',
     true, NULL),
    ('Kunjungan Edukatif Montessori Anggrek', 'KEGIATAN', '2026-05-20', '2026-05-20',
     'Field trip rombel Montessori Anggrek ke kebun raya — berangkat 08.00 WIB, kembali 12.00 WIB. Bekal dan topi dari rumah.',
     true, 'Montessori Anggrek'),
    ('Hari Raya Idul Adha 1447 H', 'LIBUR', '2026-05-27', '2026-05-27',
     'Libur nasional Hari Raya Idul Adha 1447 Hijriah.',
     true, NULL),
    ('Hari Raya Waisak 2570 BE', 'LIBUR', '2026-05-31', '2026-05-31',
     'Hari Raya Waisak — jatuh pada hari Minggu, KBM tidak terpengaruh.',
     true, NULL),
    ('Hari Lahir Pancasila', 'LIBUR', '2026-06-01', '2026-06-01',
     'Libur nasional Hari Lahir Pancasila.',
     true, NULL),
    ('Penilaian Akhir Semester Genap', 'UJIAN', '2026-06-08', '2026-06-12',
     'Pekan penilaian akhir semester genap — portofolio dan observasi perkembangan anak sepanjang semester.',
     true, NULL),
    ('Tahun Baru Islam 1448 H', 'LIBUR', '2026-06-16', '2026-06-16',
     'Tahun Baru Islam 1448 Hijriah — termasuk masa libur akhir tahun ajaran.',
     true, NULL),
    ('Pembagian Rapor Semester Genap', 'KEGIATAN', '2026-06-19', '2026-06-19',
     'Pembagian rapor semester genap pukul 08.00–10.00 WIB di masing-masing rombel. Orang tua mengambil rapor kepada wali kelas.',
     true, NULL),
    ('Libur Akhir Tahun Ajaran 2025/2026', 'LIBUR', '2026-06-22', '2026-07-10',
     'Libur kenaikan kelas dan akhir tahun ajaran. Siswa baru dan lama masuk kembali Senin, 13 Juli 2026.',
     true, NULL),
    ('MPLS & Hari Pertama Tahun Ajaran 2026/2027', 'KEGIATAN', '2026-07-13', '2026-07-15',
     'Masa Pengenalan Lingkungan Sekolah untuk siswa baru dan penyambutan siswa lama — hadir pukul 08.00 WIB dengan seragam bebas rapi.',
     true, NULL),
    ('Lomba Agustusan & HUT RI ke-81', 'KEGIATAN', '2026-08-14', '2026-08-14',
     'Pekan kemerdekaan: lomba makan kerupuk, hias tumpeng mini, dan upacara bendera anak. Orang tua boleh menonton.',
     true, NULL),
    ('Hari Kemerdekaan RI ke-81', 'LIBUR', '2026-08-17', '2026-08-17',
     'Libur nasional Hari Kemerdekaan Republik Indonesia.',
     true, NULL),
    ('Maulid Nabi Muhammad SAW 1448 H', 'LIBUR', '2026-08-25', '2026-08-25',
     'Libur nasional memperingati Maulid Nabi Muhammad SAW.',
     true, NULL),
    ('Penilaian Tengah Semester Ganjil', 'UJIAN', '2026-09-21', '2026-09-25',
     'Pekan penilaian tengah semester ganjil — observasi dan hasil karya harian anak, tanpa tes tertulis.',
     true, NULL),
    ('Pekan Kreasi & Pentas Seni', 'KEGIATAN', '2026-12-05', '2026-12-05',
     'Pentas seni akhir semester ganjil — setiap rombel menampilkan satu pertunjukan. Panggung terbuka untuk orang tua pukul 09.00 WIB.',
     true, NULL),
    ('Penilaian Akhir Semester Ganjil', 'UJIAN', '2026-12-07', '2026-12-11',
     'Pekan penilaian akhir semester ganjil — portofolio dan observasi perkembangan anak sepanjang semester.',
     true, NULL),
    ('Pembagian Rapor Semester Ganjil', 'KEGIATAN', '2026-12-18', '2026-12-18',
     'Pembagian rapor semester ganjil pukul 08.00–10.00 WIB di masing-masing rombel.',
     true, NULL),
    ('Libur Semester Ganjil & Natal', 'LIBUR', '2026-12-21', '2027-01-03',
     'Libur semester ganjil meliputi Hari Raya Natal 25 Desember 2026 dan Tahun Baru 1 Januari 2027. Siswa masuk kembali Senin, 4 Januari 2027.',
     true, NULL),
    ('Hari Raya Natal 2026', 'LIBUR', '2026-12-25', '2026-12-25',
     'Hari Raya Natal — termasuk masa libur semester ganjil.',
     true, NULL)
) AS x(title, kind, sd, ed, dsc, pub, rombel_name)
LEFT JOIN public.rombel r ON r.name = x.rombel_name;`;

async function query(q) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: q }),
  });
  const text = await res.text();
  console.log("status:", res.status);
  console.log(text.slice(0, 3000));
  if (!res.ok) process.exit(1);
}

await query(cleanSql);
await query(sql);
console.log("--- calendar after seed:");
await query(`SELECT title, kind, start_date, end_date, is_public, rombel_id IS NOT NULL AS scoped FROM public.calendar_events ORDER BY start_date;`);
