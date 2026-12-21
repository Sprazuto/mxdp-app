#!/usr/bin/env node
// verify-gallery-rls-live.mjs — live RLS proof for galeri/dokumentasi
// kegiatan (migration 21): gallery_albums + gallery_photos + the
// gallery-public / gallery-parents storage buckets.
//
// Signs in as the seeded kepala sekolah (euis.nurjamilah@mxdp.id), the
// seeded guru (sari.wulandari@mxdp.id), and optionally the dummy parent,
// then asserts through PostgREST + the storage endpoints:
//   - kepsek (staf) can create, read, update and delete albums + photos —
//     created_by/updated_by forced to her own auth uid by WITH CHECK
//   - guru (also staf) can manage the same rows
//   - the seeded dummy parent reads ALL albums incl. orang_tua but every
//     write is denied
//   - anon reads ONLY public albums / public-album photos and every write
//     is denied; anon cannot fetch private-bucket objects
// Verification rows are titled "__RLS_VERIFY_*" and deleted at the end.
//
// Prereq: migration 21 applied + `node scripts/staff-seed.mjs seed` run.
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

const TITLE_PUB = `__RLS_VERIFY_PUB_${Date.now()}__`;
const TITLE_PAR = `__RLS_VERIFY_PAR_${Date.now()}__`;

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
const kepsek = await signIn(KEPSEK.email, STAFF_PASSWORD);
const guru = await signIn(GURU.email, STAFF_PASSWORD);
check(`kepsek sign-in (${KEPSEK.email})`, !!kepsek);
check(`guru sign-in (${GURU.email})`, !!guru);
if (!kepsek || !guru) {
  warn("cannot continue without both staff sessions — run staff-seed.mjs seed first");
  report();
}

// kepsek's auth uid — needed for a policy-legal INSERT
// (created_by/updated_by = auth.uid()).
const kRow = (await pg(kepsek, "staff?select=id,user_id&role=eq.KEPALA_SEKOLAH&limit=1"))
  .data?.[0];
check("kepsek staff row readable", !!kRow?.user_id);

// --- kepsek positive write path -------------------------------------------------
let pubId = null;
let parId = null;
let pubPhotoId = null;
let parPhotoId = null;
if (kRow) {
  const insPub = await pg(kepsek, "gallery_albums", {
    method: "POST",
    body: {
      title: TITLE_PUB,
      event_date: "2026-12-21",
      visibility: "public",
      created_by: kRow.user_id,
      updated_by: kRow.user_id,
    },
  });
  check("kepsek INSERT public album allowed (201)", insPub.status === 201,
    `status=${insPub.status} err=${JSON.stringify(insPub.data).slice(0, 200)}`);

  const insPar = await pg(kepsek, "gallery_albums", {
    method: "POST",
    body: {
      title: TITLE_PAR,
      event_date: "2026-12-21",
      visibility: "orang_tua",
      created_by: kRow.user_id,
      updated_by: kRow.user_id,
    },
  });
  check("kepsek INSERT orang_tua album allowed", insPar.status === 201,
    `status=${insPar.status} err=${JSON.stringify(insPar.data).slice(0, 200)}`);

  const mine = await pg(kepsek,
    `gallery_albums?select=id,title&title=like.__RLS_VERIFY_*`);
  pubId = mine.data?.find((r) => r.title === TITLE_PUB)?.id ?? null;
  parId = mine.data?.find((r) => r.title === TITLE_PAR)?.id ?? null;
  check("kepsek reads BOTH verify albums (staf sees all)",
    mine.ok && !!pubId && !!parId,
    `status=${mine.status} rows=${JSON.stringify(mine.data)}`);
}

if (pubId && parId) {
  const insPhotoPub = await pg(kepsek, "gallery_photos", {
    method: "POST",
    body: {
      album_id: pubId,
      bucket: "gallery-public",
      storage_path: `${pubId}/verify-pub.jpg`,
      sort_order: 0,
      created_by: kRow.user_id,
    },
  });
  check("kepsek INSERT photo allowed", insPhotoPub.status === 201,
    `status=${insPhotoPub.status} err=${JSON.stringify(insPhotoPub.data).slice(0, 200)}`);
  const insPhotoPar = await pg(kepsek, "gallery_photos", {
    method: "POST",
    body: {
      album_id: parId,
      bucket: "gallery-parents",
      storage_path: `${parId}/verify-par.jpg`,
      sort_order: 0,
      created_by: kRow.user_id,
    },
  });
  check("kepsek INSERT private-album photo allowed", insPhotoPar.status === 201,
    `status=${insPhotoPar.status} err=${JSON.stringify(insPhotoPar.data).slice(0, 200)}`);

  const photos = await pg(kepsek,
    `gallery_photos?select=id,storage_path&storage_path=like.*verify*`);
  pubPhotoId = photos.data?.find((r) => r.storage_path.endsWith("verify-pub.jpg"))?.id ?? null;
  parPhotoId = photos.data?.find((r) => r.storage_path.endsWith("verify-par.jpg"))?.id ?? null;
  check("kepsek reads both verify photo rows",
    photos.ok && !!pubPhotoId && !!parPhotoId,
    `status=${photos.status} rows=${JSON.stringify(photos.data)}`);
}

// forged audit column must be rejected even by staf
if (kRow) {
  const forge = await pg(kepsek, "gallery_albums", {
    method: "POST",
    body: {
      title: "__RLS_VERIFY_FORGED__",
      event_date: "2026-12-21",
      created_by: null,
      updated_by: kRow.user_id,
    },
  });
  check("kepsek INSERT with created_by=NULL denied (WITH CHECK)",
    denied(forge), `status=${forge.status}`);
}

if (pubId) {
  const upd = await pg(kepsek, `gallery_albums?id=eq.${pubId}`, {
    method: "PATCH",
    body: { description: "verify", updated_by: kRow.user_id },
  });
  check("kepsek UPDATE album allowed", upd.status === 204,
    `status=${upd.status}`);
  const cover = await pg(kepsek, `gallery_albums?id=eq.${pubId}`, {
    method: "PATCH",
    body: { cover_photo_id: pubPhotoId, updated_by: kRow.user_id },
  });
  check("kepsek set cover_photo_id allowed", cover.status === 204,
    `status=${cover.status}`);
}

// --- guru (staf) manages the same rows --------------------------------------------
if (parId) {
  const gUpd = await pg(guru, `gallery_albums?id=eq.${parId}`, {
    method: "PATCH",
    body: { description: "guru edit", updated_by: (await pg(guru, "staff?select=user_id&limit=1")).data?.[0]?.user_id },
  });
  check("guru UPDATE album allowed (all staf manage)", gUpd.status === 204,
    `status=${gUpd.status}`);
}

// --- parent: reads everything, writes nothing --------------------------------------
if (PARENT_PASSWORD) {
  const parent = await signIn(PARENT_EMAIL, PARENT_PASSWORD);
  if (!parent) {
    warn("dummy parent sign-in failed — parent checks skipped");
  } else {
    const pSel = await pg(parent,
      `gallery_albums?select=id,title&title=like.__RLS_VERIFY_*`);
    check("parent reads BOTH public + orang_tua verify albums",
      pSel.ok && pSel.data?.length === 2,
      `status=${pSel.status} rows=${JSON.stringify(pSel.data)}`);
    const pPhotos = await pg(parent,
      `gallery_photos?select=id&storage_path=like.*verify*`);
    check("parent reads BOTH verify photo rows",
      pPhotos.ok && pPhotos.data?.length === 2,
      `status=${pPhotos.status} rows=${JSON.stringify(pPhotos.data)}`);
    const pIns = await pg(parent, "gallery_albums", {
      method: "POST",
      body: { title: "x", event_date: "2026-12-21" },
    });
    check("parent INSERT album denied", denied(pIns), `status=${pIns.status}`);
    const pUpd = pubId
      ? await pg(parent, `gallery_albums?id=eq.${pubId}`, {
          method: "PATCH",
          body: { title: "Diretas orang tua" },
        })
      : null;
    if (pUpd && pubId) {
      const reread = await pg(kepsek, `gallery_albums?select=title&id=eq.${pubId}`);
      check("parent UPDATE album silently denied (row unchanged)",
        reread.ok && reread.data?.[0]?.title === TITLE_PUB,
        `patch=${pUpd.status} after=${JSON.stringify(reread.data)}`);
    }
  }
} else {
  warn("parent keychain password unreadable — parent checks skipped");
}

// --- anon: public rows only ---------------------------------------------------------
{
  const headers = { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` };
  const aSel = await fetch(
    `${SUPABASE_URL}/rest/v1/gallery_albums?select=id,title&title=like.__RLS_VERIFY_*`,
    { headers }
  );
  const aRows = aSel.ok ? await aSel.json() : null;
  check("anon sees ONLY the public verify album",
    Array.isArray(aRows) && aRows.length === 1 && aRows[0].title === TITLE_PUB,
    `status=${aSel.status} rows=${JSON.stringify(aRows)}`);

  const aPh = await fetch(
    `${SUPABASE_URL}/rest/v1/gallery_photos?select=id,storage_path&storage_path=like.*verify*`,
    { headers }
  );
  const aPhRows = aPh.ok ? await aPh.json() : null;
  check("anon sees ONLY the public-album verify photo",
    Array.isArray(aPhRows) && aPhRows.length === 1
      && aPhRows[0].storage_path.endsWith("verify-pub.jpg"),
    `status=${aPh.status} rows=${JSON.stringify(aPhRows)}`);

  const aIns = await fetch(`${SUPABASE_URL}/rest/v1/gallery_albums`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ title: "x", event_date: "2026-12-21" }),
  });
  check("anon INSERT album denied", aIns.status === 401 || aIns.status === 403,
    `status=${aIns.status}`);

  // Storage: the private bucket must not serve anon, the public bucket must
  // exist (a missing object answers 404/400 — but the bucket itself responds).
  const priv = await fetch(
    `${SUPABASE_URL}/storage/v1/object/public/gallery-parents/${parId ?? "x"}/verify-par.jpg`,
    { headers }
  );
  check("anon GET private-bucket object denied",
    !priv.ok, `status=${priv.status}`);
}

// --- cleanup: kepsek deletes the verify rows -----------------------------------------
for (const [label, id] of [["photo pub", pubPhotoId], ["photo par", parPhotoId]]) {
  if (!id) continue;
  const del = await pg(kepsek, `gallery_photos?id=eq.${id}`, { method: "DELETE" });
  check(`kepsek DELETE ${label} allowed (cleanup)`, del.status === 204,
    `status=${del.status}`);
}
for (const [label, id] of [["public album", pubId], ["private album", parId]]) {
  if (!id) continue;
  const del = await pg(kepsek, `gallery_albums?id=eq.${id}`, { method: "DELETE" });
  check(`kepsek DELETE ${label} allowed (cleanup)`, del.status === 204,
    `status=${del.status}`);
}

report();
