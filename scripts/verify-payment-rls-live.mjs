#!/usr/bin/env node
// verify-payment-rls-live.mjs — live RLS proof for payment_submissions
// (migration 18, offline-payment confirmation + staff verification).
//
// Signs in as the seeded dummy parent (orangtua.dummy@example.com, linked
// only to REG-DUMMY-001 / INV-DUMMY-001 SENT), the seeded kepala sekolah and
// a seeded guru via the GoTrue password grant with the anon key, then
// asserts through PostgREST:
//   - parent INSERTs a confirmation on her own payable invoice (positive)
//   - parent sees only her OWN submissions (positive)
//   - one-PENDING-per-invoice is enforced at the index level
//   - parent cannot file for unlinked/DRAFT invoices, cannot forge
//     parent_user_id or a pre-decided status, cannot UPDATE/DELETE, and
//     cannot select the internal seed_tag column
//   - kepsek (leader) reads every submission and verifies via
//     verify_payment_submission() RPC — the ONLY decision path; a raw
//     PostgREST PATCH is denied
//   - guru sees nothing and the RPC refuses her (insufficient_privilege)
//   - an unauthenticated (anon) session sees nothing, and the private
//     payment-proofs bucket does not list
//
// Prereq: migration 18 applied + `npm run dummy:seed` + staff-seed run.
// Config: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY from env
// or .env.local / MXDP_ENV_FILE. Parent password from Keychain
// "MXDP Dummy Parent (mxdp.vercel.app)"; staff password from
// STAFF_SEED_PASSWORD or Keychain "MXDP Staff Seed (mxdp.vercel.app)".
// Never prints credentials.
//
// Output: PASS/FAIL lines only. Exit code 0 iff every check passes.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// --- seeded fixture ids (shared with verify-parent-rls-live.mjs) -----------
const REG1_INVOICE_ID = "cea4d4d9-370d-4a53-9128-14387e303141"; // INV-DUMMY-001 SENT
const REG2_INVOICE_ID = "704ca2df-5bbb-4ede-b879-a5bc6a83e526"; // INV-DUMMY-002 (unlinked)
const REG1_DRAFT_INVOICE_ID = "1883843d-ce6a-4e4b-8117-0c5b041ce533"; // DRAFT
const DEMO_SUBMISSION_ID = "9d4c2a1e-6f7b-4c3d-8e5f-0a1b2c3d4e5f"; // payconf-seed

const PARENT_EMAIL =
  process.env.MXDP_DUMMY_PARENT_EMAIL ?? "orangtua.dummy@example.com";
const KEYCHAIN_PARENT =
  process.env.MXDP_DUMMY_PARENT_KEYCHAIN ?? "MXDP Dummy Parent (mxdp.vercel.app)";
const KEPSEK_EMAIL = "euis.nurjamilah@mxdp.id";
const GURU_EMAIL = "sari.wulandari@mxdp.id";
const KEYCHAIN_STAFF =
  process.env.MXDP_STAFF_KEYCHAIN ?? "MXDP Staff Seed (mxdp.vercel.app)";

// ---------------------------------------------------------------------------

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

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  loadDotenv(process.env.MXDP_ENV_FILE ?? join(ROOT, ".env.local"));
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !ANON_KEY) {
  check("env: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY present", false,
    "set env vars or MXDP_ENV_FILE/.env.local");
  report();
}

function keychain(service) {
  try {
    return execFileSync(
      "security",
      ["find-generic-password", "-s", service, "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  } catch {
    return null;
  }
}

async function signIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) return null;
  return body.access_token;
}

function rest(path, jwt, init = {}) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${jwt}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function selectRows(jwt, table, select, filter = "") {
  const res = await rest(
    `${table}?select=${encodeURIComponent(select)}${filter}`,
    jwt,
  );
  const body = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, rows: Array.isArray(body) ? body : null, body };
}

function denied(res) {
  return res.status === 401 || res.status === 403;
}

async function run() {
  // --- sign in ---------------------------------------------------------------
  const parentPw = keychain(KEYCHAIN_PARENT);
  if (!parentPw) {
    check("keychain: dummy parent password readable", false,
      `security find-generic-password -s '${KEYCHAIN_PARENT}' failed`);
    report();
  }
  const parentJwt = await signIn(PARENT_EMAIL, parentPw);
  check("auth: dummy parent password grant", parentJwt !== null);
  if (!parentJwt) report();

  const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${parentJwt}` },
  });
  const me = await meRes.json().catch(() => ({}));
  const parentUid = me.id;
  check("auth: parent user id resolved", Boolean(parentUid));
  if (!parentUid) report();

  const staffPw = process.env.STAFF_SEED_PASSWORD ?? keychain(KEYCHAIN_STAFF);
  let kepsekJwt = null;
  let guruJwt = null;
  if (!staffPw) {
    warn("staff seed password unreadable — kepsek/guru checks skipped");
  } else {
    kepsekJwt = await signIn(KEPSEK_EMAIL, staffPw);
    guruJwt = await signIn(GURU_EMAIL, staffPw);
    check("auth: kepsek password grant", kepsekJwt !== null);
    check("auth: guru password grant", guruJwt !== null);
  }

  /* A genuinely different auth.users id for the parent_user_id forgery —
     the dummy parent's own uid would pass that clause and only trip the
     unique-PENDING index, proving nothing about ownership. */
  let otherUid = null;
  if (kepsekJwt) {
    const kme = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${kepsekJwt}` },
    });
    otherUid = (await kme.json().catch(() => ({}))).id ?? null;
  }

  // INSERT ... return=representation needs SELECT on every returned column;
  // seed_tag is deliberately ungranted, so scope the projection to the
  // granted set — same columns the app's insert().select() sends.
  const INSERT_SELECT =
    "id,invoice_id,parent_user_id,note,bukti_url,status,verified_by," +
    "verified_at,staff_note,created_at,updated_at";

  // --- parent negative writes first (nothing PENDING created yet) ------------
  const forgeries = [
    ...(otherUid
      ? [["INSERT parent_user_id orang lain", {
          invoice_id: REG1_INVOICE_ID,
          parent_user_id: otherUid,
          bukti_url: "rls-test/x.png",
        }]]
      : []),
    ["INSERT invoice tak tertaut (INV-DUMMY-002)", {
      invoice_id: REG2_INVOICE_ID,
      parent_user_id: parentUid,
      bukti_url: "rls-test/x.png",
    }],
    ["INSERT invoice DRAFT (INV-DUMMY-003)", {
      invoice_id: REG1_DRAFT_INVOICE_ID,
      parent_user_id: parentUid,
      bukti_url: "rls-test/x.png",
    }],
    ["INSERT status ter-verifikasi (kolom tak di-grant)", {
      invoice_id: REG1_INVOICE_ID,
      parent_user_id: parentUid,
      bukti_url: "rls-test/x.png",
      status: "APPROVED",
    }],
  ];
  const insertPath = `payment_submissions?select=${encodeURIComponent(INSERT_SELECT)}`;
  for (const [name, body] of forgeries) {
    const res = await rest(insertPath, parentJwt, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(body),
    });
    await res.text().catch(() => "");
    check(`${name}: rejected`, denied(res), `HTTP ${res.status}`);
  }

  // --- parent positive INSERT (own SENT invoice) -----------------------------
  // If the payconf-seed demo already holds the PENDING slot the unique index
  // answers 23505 → the index itself is what we prove in that branch.
  const pendingRes = await rest(insertPath, parentJwt, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      invoice_id: REG1_INVOICE_ID,
      parent_user_id: parentUid,
      note: "RLS test — konfirmasi sementara, otomatis diverifikasi",
      bukti_url: "rls-test/proof.png",
    }),
  });
  const pendingBody = await pendingRes.json().catch(() => null);
  let targetId = null; // the PENDING row kepsek will decide
  if (pendingRes.status === 201) {
    check("INSERT konfirmasi sendiri (invoice SENT+tertaut): allowed", true);
    targetId = Array.isArray(pendingBody) ? pendingBody[0]?.id : pendingBody?.id;
  } else {
    check(
      "INSERT konfirmasi kedua: ditolak unique-index satu PENDING",
      pendingRes.status === 409,
      `HTTP ${pendingRes.status} ${JSON.stringify(pendingBody)?.slice(0, 200)}`,
    );
    const existing = await selectRows(
      parentJwt, "payment_submissions", "id,status",
    );
    targetId = (existing.rows ?? []).find((r) => r.status === "PENDING")?.id
      ?? DEMO_SUBMISSION_ID;
  }

  // --- parent read isolation --------------------------------------------------
  const own = await selectRows(
    parentJwt, "payment_submissions",
    "id,invoice_id,parent_user_id,note,status,verified_at,staff_note",
  );
  check(
    "parent: hanya melihat submission miliknya",
    own.ok && own.rows !== null &&
      own.rows.every((r) => r.parent_user_id === parentUid),
    own.ok ? `rows=${JSON.stringify(own.rows)?.slice(0, 300)}` : `HTTP ${own.status}`,
  );

  const seedCol = await selectRows(parentJwt, "payment_submissions", "seed_tag");
  check("seed_tag: tidak bisa di-select", !seedCol.ok, `HTTP ${seedCol.status}`);

  // --- parent UPDATE/DELETE must be refused ------------------------------------
  const patch = await rest(`payment_submissions?id=eq.${targetId}`, parentJwt, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ status: "APPROVED" }),
  });
  await patch.text().catch(() => "");
  // No UPDATE grant → 42501 → PostgREST 401/403; some PostgREST versions
  // answer 200/204 with zero rows when RLS hides them — prove no change.
  const afterPatch = await selectRows(parentJwt, "payment_submissions", "id,status");
  const patched = (afterPatch.rows ?? []).find((r) => r.id === targetId);
  check(
    "PATCH status sendiri: tidak berubah",
    denied(patch) || !patched || patched.status === "PENDING",
    `HTTP ${patch.status} row=${JSON.stringify(patched)}`,
  );

  const del = await rest(`payment_submissions?id=eq.${targetId}`, parentJwt, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
  await del.text().catch(() => "");
  const afterDel = await selectRows(parentJwt, "payment_submissions", "id");
  check(
    "DELETE submission sendiri: baris tetap ada",
    denied(del) || (afterDel.rows ?? []).some((r) => r.id === targetId),
    `HTTP ${del.status}`,
  );

  // --- storage: private bucket must not list ----------------------------------
  const storage = await fetch(
    `${SUPABASE_URL}/storage/v1/object/list/payment-proofs`,
    {
      method: "POST",
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${parentJwt}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: "", limit: 10 }),
    },
  );
  const storageBody = await storage.json().catch(() => null);
  check(
    "storage payment-proofs: parent cannot list objects",
    !storage.ok || (Array.isArray(storageBody) && storageBody.length === 0),
    `HTTP ${storage.status} body=${JSON.stringify(storageBody)?.slice(0, 200)}`,
  );

  // --- kepsek: leader read + RPC-only verify ------------------------------------
  if (kepsekJwt) {
    const all = await selectRows(
      kepsekJwt, "payment_submissions",
      "id,invoice_id,parent_user_id,status,verified_by,staff_note",
    );
    check(
      "kepsek: membaca semua submission (leader)",
      all.ok && (all.rows ?? []).some((r) => r.id === targetId),
      all.ok ? `rows=${JSON.stringify(all.rows)?.slice(0, 300)}` : `HTTP ${all.status}`,
    );

    // A raw PATCH must NOT verify — the RPC is the only decision path.
    const rawPatch = await rest(`payment_submissions?id=eq.${targetId}`, kepsekJwt, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ status: "REJECTED", staff_note: "x" }),
    });
    await rawPatch.text().catch(() => "");
    const stillPending = await selectRows(
      kepsekJwt, "payment_submissions", "id,status", `&id=eq.${targetId}`,
    );
    check(
      "kepsek PATCH langsung: ditolak (verify lewat RPC saja)",
      denied(rawPatch) ||
        (stillPending.rows ?? [])[0]?.status === "PENDING",
      `HTTP ${rawPatch.status} row=${JSON.stringify(stillPending.rows)}`,
    );

    // REJECTED without a note is refused inside the RPC.
    const noNote = await rest("rpc/verify_payment_submission", kepsekJwt, {
      method: "POST",
      body: JSON.stringify({ p_submission_id: targetId, p_status: "REJECTED" }),
    });
    const noNoteBody = await noNote.json().catch(() => null);
    check(
      "RPC REJECTED tanpa catatan: ditolak",
      !noNote.ok,
      `HTTP ${noNote.status} ${JSON.stringify(noNoteBody)?.slice(0, 200)}`,
    );

    const rpc = await rest("rpc/verify_payment_submission", kepsekJwt, {
      method: "POST",
      body: JSON.stringify({
        p_submission_id: targetId,
        p_status: "REJECTED",
        p_notes: "RLS test — bukti demo tidak valid",
      }),
    });
    const rpcBody = await rpc.json().catch(() => null);
    check(
      "kepsek RPC verify_payment_submission(REJECTED): berhasil",
      rpc.ok && rpcBody?.status === "REJECTED",
      `HTTP ${rpc.status} ${JSON.stringify(rpcBody)?.slice(0, 200)}`,
    );

    const decidedRow = await selectRows(
      kepsekJwt, "payment_submissions", "id,status,staff_note,verified_at",
      `&id=eq.${targetId}`,
    );
    check(
      "submission kini REJECTED + catatan terbaca",
      (decidedRow.rows ?? [])[0]?.status === "REJECTED" &&
        (decidedRow.rows ?? [])[0]?.staff_note?.includes("RLS test"),
      `rows=${JSON.stringify(decidedRow.rows)?.slice(0, 200)}`,
    );
  }

  // --- guru: non-leader sees/decides nothing ------------------------------------
  if (guruJwt) {
    const guruRows = await selectRows(guruJwt, "payment_submissions", "id");
    check(
      "guru: tidak melihat submission apa pun",
      guruRows.ok && (guruRows.rows ?? []).length === 0,
      guruRows.ok ? `rows=${JSON.stringify(guruRows.rows)}` : `HTTP ${guruRows.status}`,
    );
    const guruRpc = await rest("rpc/verify_payment_submission", guruJwt, {
      method: "POST",
      body: JSON.stringify({
        p_submission_id: targetId,
        p_status: "APPROVED",
      }),
    });
    await guruRpc.text().catch(() => "");
    check("guru RPC verify: insufficient_privilege", !guruRpc.ok, `HTTP ${guruRpc.status}`);
    const guruInsert = await rest(insertPath, guruJwt, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        invoice_id: REG1_INVOICE_ID,
        parent_user_id: parentUid,
        bukti_url: "rls-test/guru.png",
      }),
    });
    await guruInsert.text().catch(() => "");
    check("guru INSERT sebagai parent: rejected", denied(guruInsert), `HTTP ${guruInsert.status}`);
  }

  // --- anon session sees nothing ------------------------------------------------
  const anonRows = await selectRows(ANON_KEY, "payment_submissions", "*");
  check(
    "anon payment_submissions: no rows / no access",
    !anonRows.ok || (Array.isArray(anonRows.rows) && anonRows.rows.length === 0),
    `HTTP ${anonRows.status} rows=${JSON.stringify(anonRows.rows)?.slice(0, 200)}`,
  );
}

function report() {
  const fail = results.filter((r) => !r).length;
  console.log(`RESULT\tpass=${results.length - fail} fail=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

await run();
report();
