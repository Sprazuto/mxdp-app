#!/usr/bin/env node
// verify-calendar-rls-live.mjs — live RLS proof for the academic calendar +
// activity agenda (migration 20).
//
// Signs in as the seeded kepala sekolah (euis.nurjamilah@mxdp.id), the
// seeded guru (sari.wulandari@mxdp.id), and optionally the dummy parent,
// then asserts through PostgREST + the calendar_agenda() RPC:
//   - staff (kepsek AND guru — every active staff role manages) can create,
//     read all, update, and delete calendar events
//   - a parent sees the relevant set only: public rows + school-wide
//     internal rows + rows scoped to her own child's rombel — never another
//     rombel's internal row — and cannot write
//   - anon sees is_public rows only (table and RPC) and cannot write
// Verification rows are titled "__RLS_VERIFY_*" and deleted at the end.
//
// Prereq: migration 20 applied + `node scripts/staff-seed.mjs seed` +
// `node scripts/calendar-seed.mjs` run. Config:
// NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY from env or
// .env.local / MXDP_ENV_FILE. Staff password from STAFF_SEED_PASSWORD or
// Keychain "MXDP Staff Seed (mxdp.vercel.app)"; parent password from
// Keychain "MXDP Dummy Parent (mxdp.vercel.app)" (optional — parent checks
// are skipped with a warning if unreadable). Never prints credentials.
//
// Output: PASS/FAIL lines only. Exit code 0 iff every check passes.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const GURU = { email: "sari.wulandari@mxdp.id" };
const KEPSEK = { email: "euis.nurjamilah@mxdp.id" };
const PARENT_EMAIL = "orangtua.dummy@example.com";
const KEYCHAIN_STAFF =
  process.env.MXDP_STAFF_KEYCHAIN ?? "MXDP Staff Seed (mxdp.vercel.app)";
const KEYCHAIN_PARENT = "MXDP Dummy Parent (mxdp.vercel.app)";

const T_PUBLIC = `__RLS_VERIFY_PUB_${Date.now()}__`;
const T_INTERNAL = `__RLS_VERIFY_INT_${Date.now()}__`;
const T_ROMBEL_OWN = `__RLS_VERIFY_OWN_${Date.now()}__`;
const T_ROMBEL_OTHER = `__RLS_VERIFY_OTH_${Date.now()}__`;

const results = [];
function check(name, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}\t${name}${ok ? "" : ` — ${detail}`}`);
}
function warn(msg) {
  console.log(`WARN\t${msg}`);
}
function report() {
  const fail = results.filter((r) => !r).length;
  console.log(`\n${results.length - fail}/${results.length} checks passed`);
  process.exit(fail === 0 ? 0 : 1);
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

async function pg(token, path, { method = "GET", body } = {}) {
  /* default minimal return like the app's supabase-js calls. */
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}
const denied = (r) => !r.ok && (r.status === 401 || r.status === 403);

async function agendaRpc(token) {
  return pg(token, "rpc/calendar_agenda", { method: "POST", body: {} });
}

// --- sign in -------------------------------------------------------------------
const guru = await signIn(GURU.email, STAFF_PASSWORD);
const kepsek = await signIn(KEPSEK.email, STAFF_PASSWORD);
check(`guru sign-in (${GURU.email})`, !!guru);
check(`kepsek sign-in (${KEPSEK.email})`, !!kepsek);
if (!guru || !kepsek) {
  warn("cannot continue without both staff sessions — run staff-seed.mjs seed first");
  report();
}

// --- kepsek positive write path --------------------------------------------------
const insPub = await pg(kepsek, "calendar_events", {
  method: "POST",
  body: {
    title: T_PUBLIC,
    kind: "KEGIATAN",
    start_date: "2026-11-02",
    end_date: "2026-11-02",
    description: "Verifikasi RLS otomatis — aman dihapus.",
    is_public: true,
  },
});
check("kepsek INSERT public event allowed (201)", insPub.status === 201,
  `status=${insPub.status} err=${JSON.stringify(insPub.data).slice(0, 200)}`);

const insInt = await pg(kepsek, "calendar_events", {
  method: "POST",
  body: {
    title: T_INTERNAL,
    kind: "LAINNYA",
    start_date: "2026-11-03",
    end_date: "2026-11-04",
    description: "Internal — tidak untuk anon.",
    is_public: false,
  },
});
check("kepsek INSERT internal event allowed (201)", insInt.status === 201,
  `status=${insInt.status} err=${JSON.stringify(insInt.data).slice(0, 200)}`);

const kMine = await pg(kepsek,
  "calendar_events?select=id,title&title=like.__RLS_VERIFY_*");
const pubId = kMine.data?.find((r) => r.title === T_PUBLIC)?.id ?? null;
const intId = kMine.data?.find((r) => r.title === T_INTERNAL)?.id ?? null;
check("kepsek reads BOTH verify rows (staff sees all)",
  kMine.ok && !!pubId && !!intId,
  `status=${kMine.status} rows=${JSON.stringify(kMine.data)}`);

if (pubId) {
  const upd = await pg(kepsek, `calendar_events?id=eq.${pubId}`, {
    method: "PATCH",
    body: { description: "Diubah oleh kepsek.", updated_at: new Date().toISOString() },
  });
  check("kepsek UPDATE event allowed", upd.status === 204, `status=${upd.status}`);
}

// --- guru manages too (all staff roles per migration 20) --------------------------
const gIns = await pg(guru, "calendar_events", {
  method: "POST",
  body: {
    title: "__RLS_VERIFY_GURU__",
    kind: "LAINNYA",
    start_date: "2026-11-05",
    end_date: "2026-11-05",
    is_public: false,
  },
});
check("guru INSERT event allowed (staff manage)", gIns.status === 201,
  `status=${gIns.status} err=${JSON.stringify(gIns.data).slice(0, 200)}`);
if (gIns.status === 201) {
  const gRow = (await pg(guru,
    "calendar_events?select=id&title=eq.__RLS_VERIFY_GURU__")).data?.[0];
  if (gRow?.id) {
    await pg(guru, `calendar_events?id=eq.${gRow.id}`, { method: "DELETE" });
  }
}

const gList = await pg(guru,
  "calendar_events?select=id,title&title=like.__RLS_VERIFY_*");
check("guru reads ALL verify rows incl. internal (staff sees all)",
  gList.ok && gList.data.length >= 2,
  `status=${gList.status} rows=${JSON.stringify(gList.data).slice(0, 300)}`);

// --- parent: relevant set only -----------------------------------------------------
// Set up parent-visible fixtures once the parent's own rombel is known.
let ownRombelId = null;
let otherRombelId = null;
let parent = null;
if (PARENT_PASSWORD) parent = await signIn(PARENT_EMAIL, PARENT_PASSWORD);

// A school-wide internal row already exists (T_INTERNAL). Now plant one row
// on the parent's own rombel and one on another rombel — both internal.
if (parent) {
  const links = await pg(parent,
    "registration_parents?select=registration_id&limit=50");
  const regIds = (links.data ?? []).map((r) => r.registration_id);
  if (regIds.length > 0) {
    const regs = await pg(parent,
      `registrations?select=id,rombel_id&id=in.(${regIds.join(",")})`);
    ownRombelId = regs.data?.find((r) => r.rombel_id)?.rombel_id ?? null;
  }
}
// Any rombel that is not the parent's own — staff can read the directory.
const rombelRows = (await pg(kepsek, "rombel?select=id&order=name&limit=50")).data ?? [];
otherRombelId = rombelRows.map((r) => r.id).find((id) => id !== ownRombelId) ?? null;

let ownId = null;
let otherId = null;
if (ownRombelId) {
  const r = await pg(kepsek, "calendar_events", {
    method: "POST",
    body: {
      title: T_ROMBEL_OWN, kind: "KEGIATAN",
      start_date: "2026-11-09", end_date: "2026-11-09",
      is_public: false, rombel_id: ownRombelId,
    },
  });
  check("kepsek INSERT own-rombel internal event allowed", r.status === 201,
    `status=${r.status} err=${JSON.stringify(r.data).slice(0, 200)}`);
}
if (otherRombelId) {
  const r = await pg(kepsek, "calendar_events", {
    method: "POST",
    body: {
      title: T_ROMBEL_OTHER, kind: "KEGIATAN",
      start_date: "2026-11-10", end_date: "2026-11-10",
      is_public: false, rombel_id: otherRombelId,
    },
  });
  check("kepsek INSERT other-rombel internal event allowed", r.status === 201,
    `status=${r.status} err=${JSON.stringify(r.data).slice(0, 200)}`);
}
const ids = (await pg(kepsek,
  "calendar_events?select=id,title&title=like.__RLS_VERIFY_*")).data ?? [];
for (const row of ids) {
  if (row.title === T_ROMBEL_OWN) ownId = row.id;
  if (row.title === T_ROMBEL_OTHER) otherId = row.id;
}

if (parent) {
  const pList = await pg(parent,
    "calendar_events?select=id,title,is_public&title=like.__RLS_VERIFY_*");
  const pTitles = (pList.data ?? []).map((r) => r.title);
  check("parent sees public + school-wide internal rows",
    pList.ok && pTitles.includes(T_PUBLIC) && pTitles.includes(T_INTERNAL),
    `status=${pList.status} rows=${JSON.stringify(pList.data)}`);
  if (ownId) {
    check("parent sees own-rombel internal row",
      pTitles.includes(T_ROMBEL_OWN),
      `rows=${JSON.stringify(pList.data)}`);
  } else {
    warn("no rombel linked to the dummy parent — own-rombel positive check skipped");
  }
  if (otherId && ownId !== otherId) {
    check("parent does NOT see other-rombel internal row",
      !pTitles.includes(T_ROMBEL_OTHER),
      `rows=${JSON.stringify(pList.data)}`);
  }
  const pIns = await pg(parent, "calendar_events", {
    method: "POST",
    body: { title: "x", kind: "LAINNYA", start_date: "2026-01-01", end_date: "2026-01-01" },
  });
  check("parent INSERT denied", denied(pIns), `status=${pIns.status}`);
  if (pubId) {
    const pUpd = await pg(parent, `calendar_events?id=eq.${pubId}`, {
      method: "PATCH", body: { title: "Diretas orang tua" },
    });
    const reread = await pg(kepsek, `calendar_events?select=title&id=eq.${pubId}`);
    check("parent UPDATE silently denied (row unchanged)",
      reread.ok && reread.data?.[0]?.title === T_PUBLIC,
      `patch=${pUpd.status} after=${JSON.stringify(reread.data)}`);
    const pDel = await pg(parent, `calendar_events?id=eq.${pubId}`, { method: "DELETE" });
    const reread2 = await pg(kepsek, `calendar_events?select=id&id=eq.${pubId}`);
    check("parent DELETE silently denied (row survives)",
      reread2.ok && reread2.data?.length === 1,
      `delete=${pDel.status} after=${JSON.stringify(reread2.data)}`);
  }
  const pRpc = await agendaRpc(parent);
  const pRpcTitles = (pRpc.data ?? []).map((r) => r.title);
  check("parent RPC shows public + internal relevant, hides other rombel",
    pRpc.ok &&
      pRpcTitles.includes(T_PUBLIC) &&
      pRpcTitles.includes(T_INTERNAL) &&
      (ownId === null || pRpcTitles.includes(T_ROMBEL_OWN)) &&
      (otherId === null || !pRpcTitles.includes(T_ROMBEL_OTHER)),
    `status=${pRpc.status} data=${JSON.stringify(pRpc.data).slice(0, 300)}`);
} else {
  warn("parent sign-in unavailable — parent checks skipped");
}

// --- staff RPC returns rombel names ------------------------------------------------
const sRpc = await agendaRpc(kepsek);
check("kepsek RPC returns rows incl. internal",
  sRpc.ok && (sRpc.data ?? []).some((r) => r.title === T_INTERNAL),
  `status=${sRpc.status}`);

// --- anon: public rows only ---------------------------------------------------------
{
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/calendar_events?select=id,title,is_public&is_public=eq.false&limit=5`,
    { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` } }
  );
  const rows = await res.json().catch(() => null);
  check("anon sees ZERO internal rows on the table",
    res.ok && Array.isArray(rows) && rows.length === 0,
    `status=${res.status} rows=${JSON.stringify(rows).slice(0, 200)}`);

  const res2 = await fetch(
    `${SUPABASE_URL}/rest/v1/calendar_events?select=id,title&title=eq.${T_INTERNAL}`,
    { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` } }
  );
  const rows2 = await res2.json().catch(() => null);
  check("anon cannot see the internal verify row",
    res2.ok && Array.isArray(rows2) && rows2.length === 0,
    `status=${res2.status}`);

  const ins = await fetch(`${SUPABASE_URL}/rest/v1/calendar_events`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "x", kind: "LAINNYA", start_date: "2026-01-01", end_date: "2026-01-01" }),
  });
  check("anon INSERT denied", !ins.ok, `status=${ins.status}`);

  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/calendar_agenda`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  const rpcRows = await rpc.json().catch(() => null);
  check("anon RPC returns only public rows",
    rpc.ok && Array.isArray(rpcRows) &&
      rpcRows.length > 0 &&
      rpcRows.every((r) => r.is_public === true) &&
      !rpcRows.some((r) => r.title === T_INTERNAL),
    `status=${rpc.status} rows=${JSON.stringify(rpcRows).slice(0, 200)}`);
}

// --- audit columns stay service-role only --------------------------------------------
{
  const r = await pg(kepsek,
    "calendar_events?select=seed_tag&limit=1");
  check("seed_tag not selectable by staff (service-role only)",
    !r.ok, `status=${r.status} data=${JSON.stringify(r.data).slice(0, 160)}`);
}

// --- cleanup: kepsek deletes the verify rows ------------------------------------------
for (const id of [pubId, intId, ownId, otherId].filter(Boolean)) {
  const del = await pg(kepsek, `calendar_events?id=eq.${id}`, { method: "DELETE" });
  check(`kepsek DELETE verify row ${id.slice(0, 8)} (cleanup)`, del.status === 204,
    `status=${del.status}`);
}

report();
