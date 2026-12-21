#!/usr/bin/env node
// verify-parent-rls-live.mjs — live RLS isolation proof for the parent portal.
//
// Signs in as the seeded dummy parent (orangtua.dummy@example.com, linked only
// to REG-DUMMY-001) via the GoTrue password grant with the anon key, then
// queries every parent-facing table through PostgREST and asserts:
//   - the parent sees only REG-DUMMY-001 rows, never REG-DUMMY-002
//   - DRAFT invoices and non-PUBLISHED posts stay hidden
//   - audit columns (created_by, status_changed_by, recorded_by, updated_by)
//     and parent PII columns are not selectable (permission error)
//   - INSERT/UPDATE/DELETE attempts are rejected
//   - an unauthenticated (anon) session sees nothing
//
// Config: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY from the
// environment, or from a dotenv file (repo-root .env.local, or the path in
// MXDP_ENV_FILE). The parent password is read from macOS Keychain at runtime
// (service 'MXDP Dummy Parent (mxdp.vercel.app)') and is never printed.
//
// Output: PASS/FAIL lines only. Exit code 0 iff every check passes.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// --- seeded fixture ids (backups/mxdp-dummy-seed-ids-*.json, not secrets) ---
const REG1_ID = "8ef7e7fa-e64f-4891-b28f-2bcc63f75d33"; // REG-DUMMY-001 (linked)
const REG2_ID = "fd013195-d23c-4b70-b44e-6f41b5b2beb3"; // REG-DUMMY-002 (unlinked)
const REG2_ATTENDANCE_ID = "bf4e65ed-ed68-4bc9-bab1-b811c661fbbe";
const REG2_POST_ID = "33f88d49-8e78-4f3b-b5f6-c241c22dc5cb";
const REG1_DRAFT_POST_ID = "527ca8a4-a91d-4875-9a79-505539e8fece";
const REG1_POST_IDS = [
  "7e47a6c5-a277-4e34-a1db-771345a22f55",
  "813b3b2b-6928-4202-8f1a-c7f377e25756",
];
const REG1_INVOICE_ID = "cea4d4d9-370d-4a53-9128-14387e303141"; // INV-DUMMY-001
const REG2_INVOICE_ID = "704ca2df-5bbb-4ede-b879-a5bc6a83e526"; // INV-DUMMY-002
const REG1_DRAFT_INVOICE_ID = "1883843d-ce6a-4e4b-8117-0c5b041ce533"; // INV-DUMMY-003
const REG1_PAYMENT_ID = "c419347c-dc6a-4ec3-8e0f-f9d3bac55a01";
const REG2_PAYMENT_ID = "2ac10d38-60b9-4771-a04d-7ae809e40eb5";

const PARENT_EMAIL =
  process.env.MXDP_DUMMY_PARENT_EMAIL ?? "orangtua.dummy@example.com";
const KEYCHAIN_SERVICE =
  process.env.MXDP_DUMMY_PARENT_KEYCHAIN ?? "MXDP Dummy Parent (mxdp.vercel.app)";

// ---------------------------------------------------------------------------

const results = [];
function check(name, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}\t${name}${ok ? "" : ` — ${detail}`}`);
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

function parentPassword() {
  try {
    return execFileSync(
      "security",
      ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  } catch {
    check("keychain: dummy parent password readable", false,
      `security find-generic-password -s '${KEYCHAIN_SERVICE}' failed`);
    report();
  }
}

async function signIn() {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: PARENT_EMAIL, password: parentPassword() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    check("auth: dummy parent password grant", false, `HTTP ${res.status}`);
    report();
  }
  check("auth: dummy parent password grant", true);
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

async function selectRows(jwt, table, select) {
  const res = await rest(`${table}?select=${encodeURIComponent(select)}`, jwt);
  const body = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, rows: Array.isArray(body) ? body : null, body };
}

function every(rows, pred) {
  return rows.length > 0 && rows.every(pred);
}

async function run(jwt) {
  // --- positive visibility: own linked child -------------------------------
  const regs = await selectRows(jwt, "registrations", "id,registration_number,child_full_name,status");
  check(
    "registrations: sees only REG-DUMMY-001",
    regs.ok && every(regs.rows, (r) => r.id === REG1_ID && r.registration_number === "REG-DUMMY-001"),
    regs.ok ? `rows=${JSON.stringify(regs.rows)}` : `HTTP ${regs.status}`,
  );

  const links = await selectRows(jwt, "registration_parents", "registration_id,parent_user_id");
  check(
    "registration_parents: sees only own link rows",
    links.ok && every(links.rows, (r) => r.registration_id === REG1_ID),
    links.ok ? `rows=${JSON.stringify(links.rows)}` : `HTTP ${links.status}`,
  );

  const att = await selectRows(jwt, "attendance_entries", "id,registration_id,attendance_date,session,status,notes");
  check(
    "attendance_entries: sees only REG-DUMMY-001 rows",
    att.ok &&
      every(att.rows, (r) => r.registration_id === REG1_ID) &&
      !att.rows.some((r) => r.id === REG2_ATTENDANCE_ID || r.registration_id === REG2_ID),
    att.ok ? `rows=${JSON.stringify(att.rows)}` : `HTTP ${att.status}`,
  );

  const posts = await selectRows(jwt, "activity_posts", "id,activity_date,title,status,published_at");
  check(
    "activity_posts: sees only PUBLISHED posts for REG-DUMMY-001",
    posts.ok &&
      every(posts.rows, (r) => r.status === "PUBLISHED") &&
      REG1_POST_IDS.every((id) => posts.rows.some((r) => r.id === id)) &&
      !posts.rows.some((r) => r.id === REG2_POST_ID || r.id === REG1_DRAFT_POST_ID),
    posts.ok ? `rows=${JSON.stringify(posts.rows)}` : `HTTP ${posts.status}`,
  );

  const targets = await selectRows(jwt, "activity_post_targets", "post_id,registration_id");
  check(
    "activity_post_targets: sees only targets for REG-DUMMY-001",
    targets.ok &&
      every(targets.rows, (r) => r.registration_id === REG1_ID) &&
      !targets.rows.some((r) => r.post_id === REG2_POST_ID),
    targets.ok ? `rows=${JSON.stringify(targets.rows)}` : `HTTP ${targets.status}`,
  );

  const inv = await selectRows(jwt, "invoices", "id,invoice_number,status,amount_idr");
  check(
    "invoices: sees only non-DRAFT invoices for REG-DUMMY-001",
    inv.ok &&
      every(inv.rows, (r) => r.id === REG1_INVOICE_ID && r.status !== "DRAFT") &&
      !inv.rows.some((r) => r.id === REG2_INVOICE_ID || r.id === REG1_DRAFT_INVOICE_ID),
    inv.ok ? `rows=${JSON.stringify(inv.rows)}` : `HTTP ${inv.status}`,
  );

  const pays = await selectRows(jwt, "invoice_payments", "id,invoice_id,amount_idr,paid_on,method");
  check(
    "invoice_payments: sees only payments of REG-DUMMY-001 invoices",
    pays.ok &&
      every(pays.rows, (r) => r.id === REG1_PAYMENT_ID && r.invoice_id === REG1_INVOICE_ID) &&
      !pays.rows.some((r) => r.id === REG2_PAYMENT_ID || r.invoice_id === REG2_INVOICE_ID),
    pays.ok ? `rows=${JSON.stringify(pays.rows)}` : `HTTP ${pays.status}`,
  );

  const docs = await selectRows(jwt, "registration_documents", "id");
  check(
    "registration_documents: not readable by parent",
    !docs.ok,
    `unexpected HTTP ${docs.status} rows=${JSON.stringify(docs.rows)}`,
  );

  /* Migration 13 deliberately widened the authenticated column grant on
     registrations: a parent may select her own rows' parent_name,
     parent_phone, child_dob, gender (data she supplied) — row scoping via
     registration_parents is what isolates her from other families. Assert
     that posture positively instead of expecting denial. */
  const ownPii = await selectRows(
    jwt, "registrations",
    "id,parent_name,parent_phone,child_dob,gender",
  );
  check(
    "registrations PII columns: selectable, still row-scoped to REG-DUMMY-001",
    ownPii.ok &&
      every(ownPii.rows, (r) => r.id === REG1_ID) &&
      !ownPii.rows.some((r) => r.id === REG2_ID),
    ownPii.ok ? `rows=${JSON.stringify(ownPii.rows)}` : `HTTP ${ownPii.status}`,
  );

  // --- column-level grant checks: non-granted columns must error -----------
  const deniedColumns = [
    ["registration_parents", "linked_by"],
    ["registrations", "parent_email"],
    ["registrations", "notes"],
    ["invoices", "created_by"],
    ["invoices", "status_changed_by"],
    ["invoice_payments", "recorded_by"],
    ["attendance_entries", "recorded_by"],
    ["attendance_entries", "updated_by"],
    ["activity_posts", "created_by"],
    ["activity_posts", "updated_at"],
  ];
  for (const [table, col] of deniedColumns) {
    const r = await selectRows(jwt, table, col);
    check(`${table}.${col}: not selectable`, !r.ok, `unexpected HTTP ${r.status}`);
  }

  // --- write attempts must be rejected --------------------------------------
  const writes = [
    ["attendance_entries INSERT", "POST", "attendance_entries",
      { registration_id: REG1_ID, attendance_date: "2026-12-14", session: "PAGI", status: "HADIR" }],
    ["registrations UPDATE", "PATCH", `registrations?id=eq.${REG1_ID}`, { status: "REJECTED" }],
    ["invoices DELETE", "DELETE", `invoices?id=eq.${REG1_INVOICE_ID}`, null],
    ["registration_parents INSERT", "POST", "registration_parents",
      { registration_id: REG2_ID, parent_user_id: "09008dd4-26e4-4e02-af98-ba3eef2f6b3a" }],
    ["invoice_payments INSERT", "POST", "invoice_payments",
      { invoice_id: REG1_INVOICE_ID, amount_idr: 1, paid_on: "2026-12-14", method: "CASH" }],
    ["activity_posts UPDATE", "PATCH", `activity_posts?id=eq.${REG1_POST_IDS[0]}`, { status: "DRAFT" }],
  ];
  for (const [name, method, path, body] of writes) {
    const res = await rest(path, jwt, {
      method,
      headers: { Prefer: "return=minimal" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    await res.text().catch(() => "");
    check(`${name}: rejected`, res.status === 401 || res.status === 403, `HTTP ${res.status}`);
  }

  // --- storage: private bucket must not list --------------------------------
  const storage = await fetch(
    `${SUPABASE_URL}/storage/v1/object/list/ppdb-documents`,
    {
      method: "POST",
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: "", limit: 10 }),
    },
  );
  const storageBody = await storage.json().catch(() => null);
  check(
    "storage ppdb-documents: parent cannot list objects",
    !storage.ok || (Array.isArray(storageBody) && storageBody.length === 0),
    `HTTP ${storage.status} body=${JSON.stringify(storageBody)?.slice(0, 200)}`,
  );

  // --- anon session sees nothing ---------------------------------------------
  for (const table of ["registrations", "registration_parents", "attendance_entries",
    "activity_posts", "activity_post_targets", "invoices", "invoice_payments",
    "registration_documents"]) {
    const r = await selectRows(ANON_KEY, table, "*");
    check(
      `anon ${table}: no rows / no access`,
      !r.ok || (Array.isArray(r.rows) && r.rows.length === 0),
      `HTTP ${r.status} rows=${JSON.stringify(r.rows)?.slice(0, 200)}`,
    );
  }
}

function report() {
  const fail = results.filter((r) => !r).length;
  console.log(`RESULT\tpass=${results.length - fail} fail=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

const jwt = await signIn();
await run(jwt);
report();
