#!/usr/bin/env node
// verify-announcements-rls-live.mjs — live RLS proof for the staff
// announcement board (migration 17).
//
// Signs in as the seeded kepala sekolah (euis.nurjamilah@mxdp.id), the
// seeded guru (sari.wulandari@mxdp.id), and optionally the dummy parent,
// then asserts through PostgREST + the staff_announcements_feed() RPC:
//   - kepsek (leader) can create, read all (incl. scheduled), update, pin,
//     and delete announcements — author forced to her own staff row
//   - guru reads only LIVE announcements (scheduled ones stay hidden) and
//     gets author names through the feed RPC — but cannot insert, update,
//     or delete anything
//   - the seeded dummy parent gets zero rows and every write denied
//   - an unauthenticated (anon) session gets nothing
// Verification rows are titled "__RLS_VERIFY_*" and deleted at the end.
//
// Prereq: migration 17 applied + `node scripts/staff-seed.mjs seed` run.
// Config: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY from env
// or .env.local / MXDP_ENV_FILE. Staff password from STAFF_SEED_PASSWORD or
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

const TITLE_LIVE = `__RLS_VERIFY_LIVE_${Date.now()}__`;
const TITLE_SCHED = `__RLS_VERIFY_SCHED_${Date.now()}__`;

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

async function pg(token, path, { method = "GET", body } = {}) {
  /* default minimal return like the app's supabase-js calls —
     return=representation would demand SELECT on every column while the
     migration deliberately grants a narrowed set. */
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

function report() {
  const fail = results.filter((r) => !r).length;
  console.log(`\n${results.length - fail}/${results.length} checks passed`);
  process.exit(fail === 0 ? 0 : 1);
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

// kepsek's staff row + auth uid — needed for a policy-legal INSERT
// (author_staff_id = current_staff_id(), created_by/updated_by = auth.uid()).
const kRow = (await pg(kepsek, "staff?select=id,user_id,full_name&role=eq.KEPALA_SEKOLAH&limit=1"))
  .data?.[0];
check("kepsek staff row readable", !!kRow?.id && !!kRow?.user_id);

// --- kepsek positive write path -------------------------------------------------
let liveId = null;
let schedId = null;
if (kRow) {
  const insLive = await pg(kepsek, "staff_announcements", {
    method: "POST",
    body: {
      author_staff_id: kRow.id,
      title: TITLE_LIVE,
      body: "Verifikasi RLS otomatis — aman dihapus.",
      pinned: true,
      created_by: kRow.user_id,
      updated_by: kRow.user_id,
    },
  });
  check("kepsek INSERT announcement allowed (201)", insLive.status === 201,
    `status=${insLive.status} err=${JSON.stringify(insLive.data).slice(0, 200)}`);

  const insSched = await pg(kepsek, "staff_announcements", {
    method: "POST",
    body: {
      author_staff_id: kRow.id,
      title: TITLE_SCHED,
      body: "Terjadwal — belum boleh tampil untuk non-leader.",
      published_at: new Date(Date.now() + 86_400_000).toISOString(),
      created_by: kRow.user_id,
      updated_by: kRow.user_id,
    },
  });
  check("kepsek INSERT scheduled announcement allowed", insSched.status === 201,
    `status=${insSched.status} err=${JSON.stringify(insSched.data).slice(0, 200)}`);

  const mine = await pg(kepsek,
    `staff_announcements?select=id,title&title=like.__RLS_VERIFY_*`);
  liveId = mine.data?.find((r) => r.title === TITLE_LIVE)?.id ?? null;
  schedId = mine.data?.find((r) => r.title === TITLE_SCHED)?.id ?? null;
  check("kepsek reads BOTH live + scheduled rows (leader sees all)",
    mine.ok && !!liveId && !!schedId,
    `status=${mine.status} rows=${JSON.stringify(mine.data)}`);
}

// forged authorship must be rejected even by a leader
if (kRow) {
  const forge = await pg(kepsek, "staff_announcements", {
    method: "POST",
    body: {
      author_staff_id: null,
      title: "__RLS_VERIFY_FORGED__",
      body: "x",
      created_by: kRow.user_id,
      updated_by: kRow.user_id,
    },
  });
  check("kepsek INSERT with author_staff_id=NULL denied (WITH CHECK)",
    denied(forge), `status=${forge.status}`);
}

if (liveId) {
  const upd = await pg(kepsek, `staff_announcements?id=eq.${liveId}`, {
    method: "PATCH",
    body: { pinned: false, updated_by: kRow.user_id },
  });
  check("kepsek UPDATE (unpin) allowed", upd.status === 204,
    `status=${upd.status}`);
}

// --- guru: read the live window only ---------------------------------------------
const gList = await pg(guru,
  "staff_announcements?select=id,title,pinned&title=like.__RLS_VERIFY_*");
check("guru sees ONLY the live verify row (scheduled hidden)",
  gList.ok && gList.data.length === 1 && gList.data[0].title === TITLE_LIVE,
  `status=${gList.status} rows=${JSON.stringify(gList.data)}`);

const gFeed = await pg(guru, "rpc/staff_announcements_feed", { method: "POST", body: {} });
const feedLive = gFeed.data?.find?.((r) => r.title === TITLE_LIVE);
check("guru feed RPC returns the live row with author name",
  gFeed.ok && !!feedLive && feedLive.author_name === kRow?.full_name,
  `status=${gFeed.status} row=${JSON.stringify(feedLive)}`);
check("guru feed RPC hides the scheduled row",
  gFeed.ok && !gFeed.data?.some?.((r) => r.title === TITLE_SCHED),
  `data=${JSON.stringify(gFeed.data).slice(0, 300)}`);

// --- guru: writes denied -----------------------------------------------------------
const gRow = (await pg(guru, "staff?select=id,user_id&limit=1")).data?.[0];
const gIns = await pg(guru, "staff_announcements", {
  method: "POST",
  body: {
    author_staff_id: gRow?.id ?? null,
    title: "__RLS_VERIFY_GURU__",
    body: "x",
    created_by: gRow?.user_id,
    updated_by: gRow?.user_id,
  },
});
check("guru INSERT announcement denied", denied(gIns), `status=${gIns.status}`);

// UPDATE/DELETE return 204 under minimal return even when RLS filters every
// row — prove denial by re-reading the row as kepsek afterwards.
if (liveId) {
  const gUpd = await pg(guru, `staff_announcements?id=eq.${liveId}`, {
    method: "PATCH",
    body: { title: "Diretas guru", updated_by: gRow?.user_id },
  });
  const reread = await pg(kepsek, `staff_announcements?select=title&id=eq.${liveId}`);
  check("guru UPDATE announcement silently denied (row unchanged)",
    reread.ok && reread.data?.[0]?.title === TITLE_LIVE,
    `patch=${gUpd.status} after=${JSON.stringify(reread.data)}`);

  const gDel = await pg(guru, `staff_announcements?id=eq.${liveId}`, { method: "DELETE" });
  const reread2 = await pg(kepsek, `staff_announcements?select=id&id=eq.${liveId}`);
  check("guru DELETE announcement silently denied (row survives)",
    reread2.ok && reread2.data?.length === 1,
    `delete=${gDel.status} after=${JSON.stringify(reread2.data)}`);
}

// --- parent: zero access -----------------------------------------------------------
if (PARENT_PASSWORD) {
  const parent = await signIn(PARENT_EMAIL, PARENT_PASSWORD);
  if (!parent) {
    warn("dummy parent sign-in failed — parent negative checks skipped");
  } else {
    const pSel = await pg(parent, "staff_announcements?select=id&limit=1");
    check("parent sees zero announcement rows",
      pSel.ok && Array.isArray(pSel.data) && pSel.data.length === 0,
      `status=${pSel.status} rows=${JSON.stringify(pSel.data)}`);
    const pIns = await pg(parent, "staff_announcements", {
      method: "POST",
      body: { title: "x", body: "x" },
    });
    check("parent INSERT announcement denied", denied(pIns), `status=${pIns.status}`);
    const pFeed = await pg(parent, "rpc/staff_announcements_feed", { method: "POST", body: {} });
    check("parent feed RPC returns nothing",
      pFeed.ok && Array.isArray(pFeed.data) && pFeed.data.length === 0,
      `status=${pFeed.status} data=${JSON.stringify(pFeed.data).slice(0, 120)}`);
  }
} else {
  warn("parent keychain password unreadable — parent negative checks skipped");
}

// --- anon: nothing ------------------------------------------------------------------
{
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/staff_announcements?select=id&limit=1`,
    { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` } }
  );
  check("anon denied on staff_announcements", res.status === 401 || res.status === 403,
    `status=${res.status}`);
  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/staff_announcements_feed`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  check("anon denied on staff_announcements_feed()", !rpc.ok,
    `status=${rpc.status}`);
}

// --- cleanup: kepsek deletes both verify rows ----------------------------------------
if (liveId) {
  const del = await pg(kepsek, `staff_announcements?id=eq.${liveId}`, { method: "DELETE" });
  check("kepsek DELETE announcement allowed (cleanup live row)", del.status === 204,
    `status=${del.status}`);
}
if (schedId) {
  const del = await pg(kepsek, `staff_announcements?id=eq.${schedId}`, { method: "DELETE" });
  check("kepsek DELETE scheduled row (cleanup)", del.status === 204,
    `status=${del.status}`);
}

report();
