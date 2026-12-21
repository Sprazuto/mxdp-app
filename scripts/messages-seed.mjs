#!/usr/bin/env node
// messages-seed.mjs — one-off seed for parent ↔ staff messaging (migration
// 22): three realistic demo threads tagged seed_tag='pesan-seed-2026' so
// selective cleanup stays possible. Idempotent: pinned UUIDs + ON CONFLICT
// DO NOTHING everywhere.
//
// Fixture layout (aligned with dummy-data.mjs + staff-seed.mjs):
//   - REG-DUMMY-001 (linked to orangtua.dummy@example.com) is assigned to
//     rombel KB Ceria so wali kelas Sari Wulandari is a legal addressee.
//   - orangtua.dummy2@example.com is created (auth admin API) and linked to
//     REG-DUMMY-002 — the deliberately "other child" fixture — which is
//     assigned to TK A Melati (wali kelas Maya Kusuma). Its password is the
//     same seeded-credential STAFF_SEED_PASSWORD / Keychain "MXDP Staff
//     Seed" so the live RLS verify can sign in as parent B.
//   - Thread 1: dummy parent ↔ Sari (KB Ceria) — last parent message is
//     UNREAD for the teacher (staff badge demo).
//   - Thread 2: dummy parent → school inbox (staff_id NULL) — the kepsek
//     reply is UNREAD for the parent (parent badge demo).
//   - Thread 3: dummy2 ↔ Maya (TK A Melati) — the "other parent" fixture
//     for cross-parent and cross-rombel RLS proofs.
//
// Config: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_ACCESS_TOKEN +
// SUPABASE_SERVICE_ROLE_KEY from env or .env.local / MXDP_ENV_FILE. Never
// prints credentials.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const DUMMY1_EMAIL = "orangtua.dummy@example.com";
const DUMMY2_EMAIL = "orangtua.dummy2@example.com";
const REG1 = "8ef7e7fa-e64f-4891-b28f-2bcc63f75d33"; // REG-DUMMY-001
const REG2 = "fd013195-d23c-4b70-b44e-6f41b5b2beb3"; // REG-DUMMY-002
const ROM_KB_CERIA = "077b2603-d19f-4ab4-a95c-b5abae56f6d4";
const ROM_TKA_MELATI = "3fc4330a-c1b7-422a-8d56-46455d1cf630";
const SEED_TAG = "pesan-seed-2026";

function loadDotenv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined)
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadDotenv(process.env.MXDP_ENV_FILE ?? join(ROOT, ".env.local"));

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !TOKEN || !SERVICE_KEY) {
  console.error("missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_ACCESS_TOKEN / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const ref = new URL(SUPABASE_URL).hostname.split(".")[0];

function seedPassword() {
  if (process.env.STAFF_SEED_PASSWORD) return process.env.STAFF_SEED_PASSWORD;
  try {
    const out = execFileSync(
      "security",
      ["find-generic-password", "-s", "MXDP Staff Seed (mxdp.vercel.app)", "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return out.trim() || null;
  } catch {
    return null;
  }
}

async function query(q) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: q }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`query failed ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

// --- auth: ensure orangtua.dummy2 exists -------------------------------------
const password = seedPassword();
if (!password) {
  console.error("STAFF_SEED_PASSWORD / Keychain 'MXDP Staff Seed' tidak bisa dibaca");
  process.exit(1);
}
const H = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" };
const usersRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=200`, { headers: H });
if (!usersRes.ok) throw new Error(`auth admin list → ${usersRes.status}`);
const users = (await usersRes.json()).users ?? [];
const existing2 = users.find((u) => u.email === DUMMY2_EMAIL);
if (existing2) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${existing2.id}`, {
    method: "PUT", headers: H, body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(`auth admin update ${DUMMY2_EMAIL} → ${res.status}`);
  console.log(`auth ${DUMMY2_EMAIL}: sudah ada (password disinkron)`);
} else {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      email: DUMMY2_EMAIL,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Orang Tua Dummy Lain (CONTOH)", seed_tag: SEED_TAG },
    }),
  });
  if (!res.ok) throw new Error(`auth admin create ${DUMMY2_EMAIL} → ${res.status}: ${(await res.text()).slice(0, 200)}`);
  console.log(`auth ${DUMMY2_EMAIL}: dibuat`);
}

// --- sql: rombel assignment + parent link + threads --------------------------
await query(`
-- dummy children get rombels so teacher-addressed threads are legal
UPDATE public.registrations SET rombel_id = '${ROM_KB_CERIA}'
 WHERE id = '${REG1}' AND (rombel_id IS NULL OR rombel_id <> '${ROM_KB_CERIA}');
UPDATE public.registrations SET rombel_id = '${ROM_TKA_MELATI}'
 WHERE id = '${REG2}' AND (rombel_id IS NULL OR rombel_id <> '${ROM_TKA_MELATI}');

-- parent B link (REG-DUMMY-002 was deliberately unlinked until now)
INSERT INTO public.registration_parents (registration_id, parent_user_id, linked_by)
SELECT '${REG2}', u.id, NULL FROM auth.users u WHERE u.email = '${DUMMY2_EMAIL}'
ON CONFLICT (registration_id, parent_user_id) DO NOTHING;
`);

await query(`
INSERT INTO public.message_threads
    (id, registration_id, parent_user_id, staff_id, subject, status, seed_tag, created_at, updated_at, created_by, updated_by)
SELECT * FROM (VALUES
    ('7a000001-0000-4000-8000-000000000001'::uuid, '${REG1}'::uuid,
     (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}'),
     '458f7246-8676-4dab-afd6-bb61c9dd6a98'::uuid,
     'Penyesuaian hari-hari pertama Dummy', 'OPEN', '${SEED_TAG}',
     now() - interval '2 days', now() - interval '7 hours',
     (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}'),
     (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}')),
    ('7a000002-0000-4000-8000-000000000002'::uuid, '${REG1}'::uuid,
     (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}'),
     NULL,
     'Jadwal pembayaran SPP bulan Januari', 'OPEN', '${SEED_TAG}',
     now() - interval '1 day', now() - interval '10 hours',
     (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}'),
     (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}')),
    ('7a000003-0000-4000-8000-000000000003'::uuid, '${REG2}'::uuid,
     (SELECT id FROM auth.users WHERE email = '${DUMMY2_EMAIL}'),
     'd7a3dbd7-71b1-4818-a5b5-5f8cd56809fe'::uuid,
     'Izin tidak masuk Kamis besok', 'OPEN', '${SEED_TAG}',
     now() - interval '5 hours', now() - interval '5 hours',
     (SELECT id FROM auth.users WHERE email = '${DUMMY2_EMAIL}'),
     (SELECT id FROM auth.users WHERE email = '${DUMMY2_EMAIL}'))
) AS x(id, registration_id, parent_user_id, staff_id, subject, status, seed_tag, created_at, updated_at, created_by, updated_by)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.messages
    (id, thread_id, sender_role, sender_user_id, sender_staff_id, body, read_at, seed_tag, created_at)
SELECT * FROM (VALUES
    -- Thread 1: parent ↔ Sari (wali kelas KB Ceria); last parent msg unread for staff
    ('7a100001-0000-4000-8000-000000000001'::uuid, '7a000001-0000-4000-8000-000000000001'::uuid,
     'PARENT', (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}'), NULL,
     'Assalamu''alaikum Bu Sari, mohon info bagaimana perkembangan Dummy selama dua hari pertama di KB Ceria. Di rumah ia bercerita senang sekali, tapi pagi ini sempat menangis saat diantar.',
     now() - interval '1 day 23 hours', '${SEED_TAG}', now() - interval '2 days'),
    ('7a100001-0000-4000-8000-000000000002'::uuid, '7a000001-0000-4000-8000-000000000001'::uuid,
     'STAFF', (SELECT user_id FROM public.staff WHERE id = '458f7246-8676-4dab-afd6-bb61c9dd6a98'),
     '458f7246-8676-4dab-afd6-bb61c9dd6a98'::uuid,
     'Wa''alaikumsalam, Ibu/Bapak. Alhamdulillah Dummy cepat beradaptasi — hari pertama memang sempat mencari orang tua saat transisi kegiatan, tapi hari kedua sudah berani bermain dan makan sendiri. Menangis saat berpisah itu wajar di minggu pertama, insyaAllah segera terbiasa.',
     now() - interval '1 day 8 hours', '${SEED_TAG}', now() - interval '1 day 20 hours'),
    ('7a100001-0000-4000-8000-000000000003'::uuid, '7a000001-0000-4000-8000-000000000001'::uuid,
     'PARENT', (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}'), NULL,
     'Terima kasih banyak atas infonya, Bu. Lega sekali rasanya. Kalau ada yang perlu kami latih di rumah, mohon diinfokan ya.',
     NULL, '${SEED_TAG}', now() - interval '7 hours'),

    -- Thread 2: parent → school inbox (staff_id NULL); kepsek reply unread for parent
    ('7a100002-0000-4000-8000-000000000001'::uuid, '7a000002-0000-4000-8000-000000000002'::uuid,
     'PARENT', (SELECT id FROM auth.users WHERE email = '${DUMMY1_EMAIL}'), NULL,
     'Selamat pagi, mohon konfirmasi apakah SPP bulan Januari sudah bisa dibayarkan melalui invoice yang diterbitkan kemarin? Terima kasih.',
     now() - interval '10 hours', '${SEED_TAG}', now() - interval '1 day'),
    ('7a100002-0000-4000-8000-000000000002'::uuid, '7a000002-0000-4000-8000-000000000002'::uuid,
     'STAFF', (SELECT user_id FROM public.staff WHERE id = 'ba33cadf-2b78-470b-86be-ff38fbbd8c61'),
     'ba33cadf-2b78-470b-86be-ff38fbbd8c61'::uuid,
     'Selamat siang, benar — invoice SPP Januari sudah diterbitkan dan dapat dibayarkan sampai tanggal 10. Silakan sampaikan di percakapan ini bila ada kendala saat pembayaran.',
     NULL, '${SEED_TAG}', now() - interval '10 hours'),

    -- Thread 3: parent B ↔ Maya (wali kelas TK A Melati); unread for Maya
    ('7a100003-0000-4000-8000-000000000001'::uuid, '7a000003-0000-4000-8000-000000000003'::uuid,
     'PARENT', (SELECT id FROM auth.users WHERE email = '${DUMMY2_EMAIL}'), NULL,
     'Assalamu''alaikum Bu Maya, Anak Lain izin tidak masuk Kamis besok karena ada acara keluarga di luar kota. Mohon dicatat ya, terima kasih.',
     NULL, '${SEED_TAG}', now() - interval '5 hours')
) AS x(id, thread_id, sender_role, sender_user_id, sender_staff_id, body, read_at, seed_tag, created_at)
ON CONFLICT (id) DO NOTHING;
`);

console.log("--- threads after seed:");
console.log(JSON.stringify(await query(`
SELECT t.id, t.subject, t.status, t.seed_tag, r.registration_number,
       s.full_name AS addressee, count(m.id) AS messages
  FROM public.message_threads t
  JOIN public.registrations r ON r.id = t.registration_id
  LEFT JOIN public.staff s ON s.id = t.staff_id
  LEFT JOIN public.messages m ON m.thread_id = t.id
 GROUP BY t.id, t.subject, t.status, t.seed_tag, r.registration_number, s.full_name
 ORDER BY t.created_at`), null, 2));
