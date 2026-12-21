#!/usr/bin/env node
// verify-schedule-rls-live.mjs — live RLS proof for public.teaching_schedules
// (migration 15): the weekly jadwal mengajar surface.
//
// Signs in as the seeded guru (sari.wulandari@mxdp.id — KB Ceria) and the
// seeded kepala sekolah (euis.nurjamilah@mxdp.id) via the GoTrue password
// grant with the anon key, then asserts through PostgREST:
//   - kepsek reads schedules across ALL rombels and can INSERT → UPDATE →
//     DELETE a throwaway row (leaders manage everything on this surface)
//   - the overlap trigger rejects a double-booked rombel AND a double-booked
//     guru, while a back-to-back slot on the same rombel is accepted
//   - guru reads only rows where she teaches or that belong to her rombels;
//     every write verb is denied
//   - the seeded dummy parent sees zero rows (authenticated grant, RLS void)
//   - an unauthenticated (anon) session is denied outright
//
// Prereq: migration 15 applied + `node scripts/staff-seed.mjs seed` and
// `node scripts/schedule-seed.mjs seed` run. Config: NEXT_PUBLIC_SUPABASE_URL
// + NEXT_PUBLIC_SUPABASE_ANON_KEY from env or .env.local / MXDP_ENV_FILE.
// Staff password from STAFF_SEED_PASSWORD or Keychain "MXDP Staff Seed
// (mxdp.vercel.app)"; parent password from Keychain "MXDP Dummy Parent
// (mxdp.vercel.app)" (optional). Never prints credentials.
//
// Output: PASS/FAIL lines only. Exit code 0 iff every check passes.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const GURU = { email: "sari.wulandari@mxdp.id", rombelName: "KB Ceria" };
const KEPSEK = { email: "euis.nurjamilah@mxdp.id" };
const PARENT_EMAIL = "orangtua.dummy@example.com";
const KEYCHAIN_STAFF =
  process.env.MXDP_STAFF_KEYCHAIN ?? "MXDP Staff Seed (mxdp.vercel.app)";
const KEYCHAIN_PARENT = "MXDP Dummy Parent (mxdp.vercel.app)";

const results = [];
function check(name, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}\t${name}${ok ? "" : ` — ${detail}`}`);
}
function warn(msg) {
  console.log(`WARN\t${msg}`);
}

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
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !ANON_KEY) {
  check("env configured", false, "missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY");
  report();
}

function keychain(service) {
  try {
    const out = execFileSync(
      "security",
      ["find-generic-password", "-s", service, "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return out.trim() || null;
  } catch {
    return null;
  }
}
const STAFF_PASSWORD = process.env.STAFF_SEED_PASSWORD ?? keychain(KEYCHAIN_STAFF);
if (!STAFF_PASSWORD) {
  check("staff password available", false,
    "set STAFF_SEED_PASSWORD or create Keychain item " + KEYCHAIN_STAFF);
  report();
}
const PARENT_PASSWORD = keychain(KEYCHAIN_PARENT);

async function signIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return null;
  const body = await res.json();
  return body.access_token ?? null;
}

async function pg(token, path, { method = "GET", body, count = false } = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(count ? { Prefer: "count=exact" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return {
    ok: res.ok,
    status: res.status,
    data,
    count: res.headers.get("content-range")?.split("/")[1],
  };
}
const denied = (r) => !r.ok && (r.status === 401 || r.status === 403);
const rejected = (r) => !r.ok && (r.status === 400 || r.status === 409);

function report() {
  const fail = results.filter((r) => !r).length;
  console.log(`\n${results.length - fail}/${results.length} checks passed`);
  process.exit(fail === 0 ? 0 : 1);
}

// --- sign in ----------------------------------------------------------------
const guru = await signIn(GURU.email, STAFF_PASSWORD);
const kepsek = await signIn(KEPSEK.email, STAFF_PASSWORD);
check(`guru sign-in (${GURU.email})`, !!guru);
check(`kepsek sign-in (${KEPSEK.email})`, !!kepsek);
if (!guru || !kepsek) {
  warn("cannot continue without both staff sessions — run staff-seed.mjs seed first");
  report();
}

// --- fixture lookups ----------------------------------------------------------
const kRombels = await pg(kepsek, "rombel?select=id,name");
const kStaff = await pg(kepsek, "staff?select=id,full_name,role&is_active=eq.true");
const guruRow = kStaff.data?.find((s) => s.full_name?.startsWith("Sari"));
const otherRombel = kRombels.data?.find((r) => r.name !== GURU.rombelName);
check("kepsek resolves rombel + staff fixtures",
  kRombels.ok && kStaff.ok && !!guruRow && !!otherRombel,
  `rombels=${kRombels.data?.length} staff=${kStaff.data?.length}`);

// --- kepsek: leader reads everything ------------------------------------------
const kSched = await pg(kepsek, "teaching_schedules?select=id,staff_id,rombel_id,day_of_week,start_time,end_time,subject&limit=500");
const kRombelIds = new Set(kSched.data?.map((r) => r.rombel_id));
check("kepsek reads schedules across all rombels",
  kSched.ok && kSched.data.length > 0 && kRombelIds.size >= 5,
  `status=${kSched.status} rows=${kSched.data?.length} rombels=${kRombelIds.size}`);

// --- kepsek: full CRUD on a throwaway row -------------------------------------
const ownRombel = kRombels.data?.find((r) => r.name === GURU.rombelName);
let tempId = null;
if (guruRow && ownRombel) {
  /* 15:30 sits outside every seeded plan — guaranteed free for both the
     teacher and the rombel on day 5. */
  const ins = await pg(kepsek, "teaching_schedules", {
    method: "POST",
    body: {
      staff_id: guruRow.id,
      rombel_id: ownRombel.id,
      day_of_week: 5,
      start_time: "15:30",
      end_time: "16:00",
      subject: "Uji RLS (hapus)",
    },
  });
  tempId = Array.isArray(ins.data) ? ins.data[0]?.id : ins.data?.id;
  /* default minimal return → locate the row back via a scoped GET */
  if (!tempId && ins.ok) {
    const find = await pg(kepsek,
      `teaching_schedules?select=id&rombel_id=eq.${ownRombel.id}&day_of_week=eq.5&start_time=eq.15:30:00`);
    tempId = find.data?.[0]?.id ?? null;
  }
  check("kepsek INSERT schedule allowed", ins.ok, `status=${ins.status} ${JSON.stringify(ins.data).slice(0,160)}`);

  if (tempId) {
    const upd = await pg(kepsek, `teaching_schedules?id=eq.${tempId}`, {
      method: "PATCH",
      body: { subject: "Uji RLS (ubah)", updated_at: new Date().toISOString() },
    });
    check("kepsek UPDATE schedule allowed", upd.ok, `status=${upd.status}`);
  } else {
    check("kepsek UPDATE schedule allowed", false, "temp row id not found");
  }
}

// --- overlap guard -------------------------------------------------------------
const seeded = kSched.data?.find((r) => r.staff_id === guruRow?.id && r.rombel_id === ownRombel?.id);
const anotherGuru = kStaff.data?.find((s) => s.role === "GURU" && s.id !== guruRow?.id);
if (seeded) {
  const clashRombel = await pg(kepsek, "teaching_schedules", {
    method: "POST",
    body: {
      staff_id: anotherGuru?.id ?? guruRow.id,
      rombel_id: seeded.rombel_id,
      day_of_week: seeded.day_of_week,
      start_time: shiftMinutes(seeded.start_time, -15),
      end_time: shiftMinutes(seeded.end_time, 15),
      subject: "Uji bentrok rombel",
    },
  });
  check("overlap on same rombel rejected", rejected(clashRombel),
    `status=${clashRombel.status}`);

  const clashGuru = await pg(kepsek, "teaching_schedules", {
    method: "POST",
    body: {
      staff_id: guruRow.id,
      rombel_id: otherRombel.id,
      day_of_week: seeded.day_of_week,
      start_time: seeded.start_time.slice(0, 5),
      end_time: seeded.end_time.slice(0, 5),
      subject: "Uji bentrok guru",
    },
  });
  check("overlap on same guru rejected", rejected(clashGuru),
    `status=${clashGuru.status}`);

  /* Back-to-back must NOT clash (half-open ranges). The seeded plan is
     contiguous, so the probe rides on the throwaway 15:30–16:00 row's tail —
     any later window would hit the next seeded slot. */
  if (tempId) {
    const backToBack = await pg(kepsek, "teaching_schedules", {
      method: "POST",
      body: {
        staff_id: guruRow.id,
        rombel_id: seeded.rombel_id,
        day_of_week: 5,
        start_time: "16:00",
        end_time: "16:20",
        subject: "Uji berurutan",
      },
    });
    check("back-to-back slot on same rombel allowed", backToBack.ok,
      `status=${backToBack.status} ${JSON.stringify(backToBack.data).slice(0,160)}`);
    if (backToBack.ok) {
      const btbId = (await pg(kepsek,
        `teaching_schedules?select=id&rombel_id=eq.${seeded.rombel_id}&day_of_week=eq.5&start_time=eq.16:00:00`)).data?.[0]?.id;
      if (btbId) await pg(kepsek, `teaching_schedules?id=eq.${btbId}`, { method: "DELETE" });
    }
  }
} else {
  check("overlap guard checks", false, "no seeded row for guru/rombel fixture");
}

function shiftMinutes(hhmmss, delta) {
  const [h, m] = hhmmss.split(":").map(Number);
  const total = h * 60 + m + delta;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// kepsek DELETE: remove the throwaway row
if (tempId) {
  const del = await pg(kepsek, `teaching_schedules?id=eq.${tempId}`, { method: "DELETE" });
  check("kepsek DELETE schedule allowed", del.ok, `status=${del.status}`);
}

// --- guru: scoped reads, no writes ---------------------------------------------
const gSched = await pg(guru, "teaching_schedules?select=id,staff_id,rombel_id,day_of_week,start_time,end_time,subject&limit=500");
const gRombelIds = new Set(kRombels.data?.filter((r) => r.name === GURU.rombelName).map((r) => r.id));
check("guru reads schedules (>0 rows)",
  gSched.ok && gSched.data.length > 0,
  `status=${gSched.status} rows=${gSched.data?.length}`);
check("guru sees only own rows or her rombels'",
  gSched.ok && gSched.data.every((r) => r.staff_id === guruRow?.id || gRombelIds.has(r.rombel_id)),
  `outside=${gSched.data?.filter((r) => r.staff_id !== guruRow?.id && !gRombelIds.has(r.rombel_id)).length}`);
check("guru sees her own rombel's rows (incl. other teachers)",
  gSched.ok && gSched.data.some((r) => gRombelIds.has(r.rombel_id)),
  `rows=${gSched.data?.length}`);

if (guruRow && otherRombel) {
  const gIns = await pg(guru, "teaching_schedules", {
    method: "POST",
    body: {
      staff_id: guruRow.id,
      rombel_id: otherRombel.id,
      day_of_week: 5,
      start_time: "17:00",
      end_time: "17:30",
      subject: "Uji tulis guru",
    },
  });
  check("guru INSERT schedule denied", denied(gIns), `status=${gIns.status}`);

  /* RLS UPDATE/DELETE on a visible-but-not-writable row silently matches 0
     rows (204, no error) — the proof is the row being untouched afterwards. */
  const probe = gSched.data?.[0];
  if (probe) {
    const gUpd = await pg(guru, `teaching_schedules?id=eq.${probe.id}`, {
      method: "PATCH",
      body: { subject: "Diretas" },
    });
    const after = await pg(kepsek, `teaching_schedules?id=eq.${probe.id}&select=subject`);
    check("guru UPDATE schedule has no effect",
      denied(gUpd) || (gUpd.status === 204 && after.data?.[0]?.subject === probe.subject),
      `status=${gUpd.status} subject=${after.data?.[0]?.subject}`);

    const gDel = await pg(guru, `teaching_schedules?id=eq.${probe.id}`, {
      method: "DELETE",
    });
    const stillThere = await pg(kepsek, `teaching_schedules?id=eq.${probe.id}&select=id`);
    check("guru DELETE schedule has no effect",
      denied(gDel) || (gDel.status === 204 && stillThere.data?.length === 1),
      `status=${gDel.status} remaining=${stillThere.data?.length}`);
  }
}

// --- parent: zero access --------------------------------------------------------
if (PARENT_PASSWORD) {
  const parent = await signIn(PARENT_EMAIL, PARENT_PASSWORD);
  if (!parent) {
    warn("dummy parent sign-in failed — parent negative checks skipped");
  } else {
    const p = await pg(parent, "teaching_schedules?select=id&limit=1");
    check("parent sees zero teaching_schedules rows",
      p.ok && Array.isArray(p.data) && p.data.length === 0,
      `status=${p.status} rows=${Array.isArray(p.data) ? p.data.length : JSON.stringify(p.data)}`);
  }
} else {
  warn("parent keychain password unreadable — parent negative checks skipped");
}

// --- anon: nothing ---------------------------------------------------------------
{
  const res = await fetch(`${SUPABASE_URL}/rest/v1/teaching_schedules?select=id&limit=1`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
  });
  check("anon denied on teaching_schedules", res.status === 401 || res.status === 403,
    `status=${res.status}`);
}

report();
