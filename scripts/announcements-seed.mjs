#!/usr/bin/env node
// announcements-seed.mjs — one-off seed for the staff announcement board
// (migration 17): 3 realistic announcements authored by the seeded kepala
// sekolah, tagged seed_tag='staff-seed-2026' so `staff-seed.mjs clean`-style
// selective cleanup stays possible. Idempotent via ON CONFLICT DO NOTHING.
//
// Applied live on 2026-12-21 alongside migration 17. Re-running against the
// live project is harmless but normally unnecessary.
//
// Config: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_ACCESS_TOKEN from env or
// .env.local / MXDP_ENV_FILE. Runs through the Management API — never
// prints credentials.

import { readFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined)
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "")).hostname.split(".")[0];

const sql = `
INSERT INTO public.staff_announcements
    (author_staff_id, title, body, pinned, published_at, expires_at, seed_tag, created_by, updated_by)
SELECT s.id, x.title, x.body, x.pinned, x.published_at, x.expires_at, 'staff-seed-2026', s.user_id, s.user_id
FROM (SELECT id, user_id FROM public.staff WHERE role = 'KEPALA_SEKOLAH' AND is_active LIMIT 1) s
CROSS JOIN (VALUES
    ('Libur Semester Ganjil & Tahun Baru',
     'Kegiatan belajar mengajar terakhir semester ganjil adalah Kamis, 24 Desember 2026. Libur semester berlangsung 26 Desember 2026 sampai 4 Januari 2027 — siswa dan staf masuk kembali Senin, 5 Januari 2027. Mohon seluruh administrasi kelas (nilai, catatan perkembangan) diselesaikan sebelum hari Kamis.',
     true, now() - interval '2 days', '2027-01-05T23:59:00+07:00'::timestamptz),
    ('Pembagian Rapor Semester Ganjil — Kamis, 24 Desember 2026',
     'Pembagian rapor semester ganjil dilaksanakan Kamis, 24 Desember 2026 pukul 08.00–10.00 WIB di masing-masing rombel. Wali kelas mohon memastikan seluruh penilaian dan catatan anekdot sudah final di buku rapor paling lambat Rabu sore. Orang tua mengambil rapor langsung kepada wali kelas.',
     true, now() - interval '1 day', '2026-12-25T12:00:00+07:00'::timestamptz),
    ('Rapat Koordinasi Staf — Persiapan Semester Genap',
     'Seluruh guru dan staf diundang rapat koordinasi Rabu, 23 Desember 2026 pukul 13.00 WIB di ruang guru. Agenda: evaluasi semester ganjil, pembagian tugas pentas seni akhir tahun, dan rancangan kegiatan semester genap. Kehadiran wajib; yang berhalangan mohon izin tertulis kepada kepala sekolah.',
     false, now() - interval '5 hours', '2026-12-23T18:00:00+07:00'::timestamptz)
) AS x(title, body, pinned, published_at, expires_at)
ON CONFLICT DO NOTHING;`;

async function query(q) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: q }),
  });
  const text = await res.text();
  console.log("status:", res.status);
  console.log(text.slice(0, 3000));
}

await query(sql);
console.log("--- board after seed:");
await query(`SELECT id, title, pinned, published_at, expires_at, seed_tag FROM public.staff_announcements ORDER BY pinned DESC, published_at DESC;`);
