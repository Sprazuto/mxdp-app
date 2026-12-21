#!/usr/bin/env node
// claim-codes-seed.mjs — demo claim code for migration 19.
//
// Seeds ONE active claim code for the unlinked dummy registration
// REG-DUMMY-002, so the "Tautkan anak dengan kode" flow can be demoed end
// to end by hand: sign in to /dasbor as the dummy parent
// (orangtua.dummy@example.com), submit the code, REG-DUMMY-002 links.
// The code is single-use — re-run `dummy:clean`+`dummy:seed`, or mint a
// fresh code from the admin/staff panel, to demo again.
//
// The code is written as a direct INSERT (Management API runs as the
// postgres role — no JWT, so the staff-leader RPC gate does not apply and
// the RPC itself would refuse). Idempotent: re-running only reports the
// existing active code.
//
// Config: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_ACCESS_TOKEN from env or
// .env.local / MXDP_ENV_FILE. Never prints credentials.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

for (const line of [process.env.MXDP_ENV_FILE ?? join(ROOT, ".env.local")].flatMap((p) =>
  existsSync(p) ? readFileSync(p, "utf8").split("\n") : [],
)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined)
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!SUPABASE_URL || !TOKEN) {
  console.error("missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_ACCESS_TOKEN");
  process.exit(1);
}
const ref = new URL(SUPABASE_URL).hostname.split(".")[0];

const DEMO_CODE = "KLAIM123"; // 8 chars, claim-alphabet safe (no 0/O/I/L)

async function query(q) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: q }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`query failed ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const reg = await query(
  `SELECT id, registration_number FROM public.registrations
    WHERE registration_number = 'REG-DUMMY-002' LIMIT 1;`,
);
if (!reg.length) {
  console.error("REG-DUMMY-002 tidak ditemukan — jalankan `npm run dummy:seed` dulu.");
  process.exit(1);
}
const regId = reg[0].id;

await query(
  `INSERT INTO public.registration_claim_codes (registration_id, code, expires_at)
   SELECT '${regId}', '${DEMO_CODE}', now() + interval '30 days'
   WHERE NOT EXISTS (
     SELECT 1 FROM public.registration_claim_codes
      WHERE registration_id = '${regId}'
        AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
   );`,
);

const active = await query(
  `SELECT code, expires_at, used_at IS NOT NULL AS used
     FROM public.registration_claim_codes
    WHERE registration_id = '${regId}'
      AND revoked_at IS NULL
    ORDER BY created_at DESC LIMIT 3;`,
);
console.log(`REG-DUMMY-002 (${regId}) claim codes:`);
console.log(JSON.stringify(active, null, 2));
console.log(
  active.some((r) => !r.used)
    ? `Demo: masuk /dasbor sebagai ${process.env.MXDP_DUMMY_PARENT_EMAIL ?? "orangtua.dummy@example.com"} → "Tautkan anak dengan kode" → ${active.find((r) => !r.used)?.code}`
    : "Tidak ada kode aktif (sudah dipakai) — buat ulang lewat panel admin/staf.",
);
