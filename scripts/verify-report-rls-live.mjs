#!/usr/bin/env node
// verify-report-rls-live.mjs — live RLS isolation proof for progress_reports
// (migration 16), the laporan perkembangan table.
//
// Signs in as the seeded guru (sari.wulandari@mxdp.id, wali kelas KB Ceria),
// the seeded kepala sekolah (euis.nurjamilah@mxdp.id), and the seeded dummy
// parent (orangtua.dummy@example.com, linked only to REG-DUMMY-001) via the
// GoTrue password grant with the anon key, then asserts through PostgREST:
//   - guru sees only her rombel's reports (or rows she authored)
//   - guru can create/update/publish/delete a draft in her own rombel, but
//     cannot write a forged-staff report, another rombel's student, or
//     delete a published row
//   - kepsek reads every report but cannot write any
//   - the parent sees only PUBLISHED reports for her linked child — the
//     seeded draft and the unlinked child's report stay invisible
//   - an unauthenticated (anon) session sees nothing
//
// Prereq: migration 16 applied + `node scripts/staff-seed.mjs seed` +
// `node scripts/report-seed.mjs seed` run. Config:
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

const GURU = { email: "sari.wulandari@mxdp.id", rombelName: "KB Ceria" };
const OTHER_ROMBEL = "KB Pelangi";
const KEPSEK = { email: "euis.nurjamilah@mxdp.id" };
const PARENT_EMAIL = "orangtua.dummy@example.com";
const REG1_ID = "8ef7e7fa-e64f-4891-b28f-2bcc63f75d33"; // REG-DUMMY-001 (linked)
const VERIFY_PERIOD = "VERIFY-RLS-2099";
const PARENT_DRAFT_PERIOD = "VERIFY-DRAFT-JANGAN-TERBIT";
const REG2_PERIOD = "VERIFY-REG2-JANGAN-LIHAT";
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
const every = (rows, fn) => rows.length > 0 && rows.every(fn);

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
  /* default minimal return — column-narrowed grants reject
     return=representation on writes, same as the app's supabase-js calls. */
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

// --- sign in ----------------------------------------------------------------
const guru = await signIn(GURU.email, STAFF_PASSWORD);
const kepsek = await signIn(KEPSEK.email, STAFF_PASSWORD);
check(`guru sign-in (${GURU.email})`, !!guru);
check(`kepsek sign-in (${KEPSEK.email})`, !!kepsek);
if (!guru || !kepsek) {
  warn("cannot continue without both staff sessions — run staff-seed.mjs seed first");
  report();
}

// --- fixtures via leader read ------------------------------------------------
const ownRombel = await pg(guru, `rombel?name=eq.${encodeURIComponent(GURU.rombelName)}&select=id`);
const otherRombel = await pg(kepsek, `rombel?name=eq.${encodeURIComponent(OTHER_ROMBEL)}&select=id`);
const guruStaffRow = await pg(guru, "staff?select=id&limit=1");
const allReports = await pg(kepsek, "progress_reports?select=id,registration_id,rombel_id,staff_id,period,status");
check("kepsek reads all progress_reports", allReports.ok && allReports.data.length >= 3,
  allReports.ok ? `rows=${allReports.data.length}` : `HTTP ${allReports.status}`);

const ownRombelId = ownRombel.data?.[0]?.id;
const otherRombelId = otherRombel.data?.[0]?.id;
const guruStaffId = guruStaffRow.data?.[0]?.id;
check("guru resolves her rombel + staff row", !!ownRombelId && !!guruStaffId,
  `rombel=${ownRombelId} staff=${guruStaffId}`);
check("kepsek resolves the other rombel", !!otherRombelId, `rombel=${otherRombelId}`);
if (!ownRombelId || !guruStaffId || !otherRombelId) report();

const foreignReport = allReports.data.find((r) => r.rombel_id === otherRombelId);
check("a report exists in another rombel", !!foreignReport,
  "seed report-seed.mjs first");
if (!foreignReport) report();

const foreignStudent = await pg(
  kepsek,
  `registrations?rombel_id=eq.${otherRombelId}&status=eq.ACCEPTED&select=id&limit=1`
);
const foreignStudentId = foreignStudent.data?.[0]?.id;

// --- guru reads ---------------------------------------------------------------
const guruReports = await pg(guru, "progress_reports?select=id,rombel_id,staff_id,status");
check(
  "guru sees only own-rombel/own-authored reports",
  guruReports.ok && every(guruReports.data, (r) => r.rombel_id === ownRombelId || r.staff_id === guruStaffId),
  guruReports.ok ? `rows=${JSON.stringify(guruReports.data.map((r) => r.rombel_id))}` : `HTTP ${guruReports.status}`
);

const peek = await pg(guru, `progress_reports?id=eq.${foreignReport.id}&select=id`);
check("guru cannot read another rombel's report by id",
  peek.ok && peek.data.length === 0, `HTTP ${peek.status} ${JSON.stringify(peek.data)}`);

// --- guru write: positive cycle in own rombel ---------------------------------
const ownStudents = await pg(
  guru,
  `registrations?rombel_id=eq.${ownRombelId}&status=eq.ACCEPTED&select=id&limit=1`
);
const ownStudentId = ownStudents.data?.[0]?.id;
check("guru resolves a student in her rombel", !!ownStudentId);

// clean previous verify run — unpublish first (delete is draft-only);
// failures are harmless.
await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}`,
  { method: "PATCH", body: { status: "DRAFT" } });
await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}`,
  { method: "DELETE" });

const ins = await pg(guru, "progress_reports", {
  method: "POST",
  body: {
    registration_id: ownStudentId,
    rombel_id: ownRombelId,
    staff_id: guruStaffId,
    period: VERIFY_PERIOD,
    aspects: { MOTORIK: "Verifikasi tulis guru." },
    status: "DRAFT",
  },
});
check("guru inserts a draft report in own rombel", ins.ok, `HTTP ${ins.status}`);

const upd = await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}`,
  { method: "PATCH", body: { aspects: { MOTORIK: "Verifikasi ubah guru." }, notes: "ok" } });
check("guru updates her draft", upd.ok, `HTTP ${upd.status}`);

const pub = await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}`,
  { method: "PATCH", body: { status: "PUBLISHED", published_at: new Date().toISOString() } });
check("guru publishes her report", pub.ok, `HTTP ${pub.status}`);

const delPub = await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}&status=eq.PUBLISHED`,
  { method: "DELETE" });
const stillThere = await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}&select=id`);
check("guru cannot delete a published report",
  delPub.ok && stillThere.ok && stillThere.data.length === 1,
  `delete HTTP ${delPub.status}, row=${stillThere.data.length}`);

const unpub = await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}`,
  { method: "PATCH", body: { status: "DRAFT" } });
const delDraft = await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}`,
  { method: "DELETE" });
const gone = await pg(guru,
  `progress_reports?registration_id=eq.${ownStudentId}&period=eq.${encodeURIComponent(VERIFY_PERIOD)}&select=id`);
check("guru unpublishes + deletes her draft",
  unpub.ok && delDraft.ok && gone.ok && gone.data.length === 0,
  `unpub ${unpub.status} del ${delDraft.status} left=${gone.data?.length}`);

// --- guru write: negatives ------------------------------------------------------
const forge = await pg(guru, "progress_reports", {
  method: "POST",
  body: {
    registration_id: ownStudentId,
    rombel_id: ownRombelId,
    staff_id: "00000000-0000-0000-0000-000000000000",
    period: VERIFY_PERIOD,
    aspects: { MOTORIK: "forge" },
    status: "DRAFT",
  },
});
check("guru cannot forge another staff_id", denied(forge), `HTTP ${forge.status}`);

if (foreignStudentId) {
  const xrombel = await pg(guru, "progress_reports", {
    method: "POST",
    body: {
      registration_id: foreignStudentId,
      rombel_id: otherRombelId,
      staff_id: guruStaffId,
      period: VERIFY_PERIOD,
      aspects: { MOTORIK: "cross-rombel" },
      status: "DRAFT",
    },
  });
  check("guru cannot write another rombel's student", denied(xrombel), `HTTP ${xrombel.status}`);

  const hijack = await pg(guru, "progress_reports", {
    method: "POST",
    body: {
      registration_id: foreignStudentId,
      rombel_id: ownRombelId, // her rombel on a foreign student — EXISTS must fail
      staff_id: guruStaffId,
      period: VERIFY_PERIOD,
      aspects: { MOTORIK: "hijack" },
      status: "DRAFT",
    },
  });
  check("guru cannot attach her rombel to a foreign student", denied(hijack), `HTTP ${hijack.status}`);
}

const noRombelKid = await pg(guru, "progress_reports", {
  method: "POST",
  body: {
    registration_id: REG1_ID, // no rombel — not her student
    rombel_id: null,
    staff_id: guruStaffId,
    period: VERIFY_PERIOD,
    aspects: { MOTORIK: "no-rombel" },
    status: "DRAFT",
  },
});
check("guru cannot write a student outside any of her rombels", denied(noRombelKid), `HTTP ${noRombelKid.status}`);

const editForeign = await pg(guru, `progress_reports?id=eq.${foreignReport.id}`, {
  method: "PATCH",
  body: { notes: "tampered" },
});
const foreignAfter = await pg(kepsek, `progress_reports?id=eq.${foreignReport.id}&select=notes`);
check("guru cannot edit another rombel's report",
  editForeign.ok && (foreignAfter.data?.[0]?.notes ?? null) !== "tampered",
  `patch HTTP ${editForeign.status}`);

// --- kepsek write: denied (leader = read-only) ---------------------------------
const kepsekWrite = await pg(kepsek, "progress_reports", {
  method: "POST",
  body: {
    registration_id: ownStudentId,
    rombel_id: ownRombelId,
    staff_id: guruStaffId,
    period: VERIFY_PERIOD,
    aspects: { MOTORIK: "kepsek" },
    status: "DRAFT",
  },
});
check("kepsek cannot write reports", denied(kepsekWrite), `HTTP ${kepsekWrite.status}`);

// --- parent --------------------------------------------------------------------
if (!PARENT_PASSWORD) {
  warn("parent password unreadable — parent checks skipped (Keychain: " + KEYCHAIN_PARENT + ")");
} else {
  const parent = await signIn(PARENT_EMAIL, PARENT_PASSWORD);
  check(`parent sign-in (${PARENT_EMAIL})`, !!parent);
  if (parent) {
    const rows = await pg(parent, "progress_reports?select=id,registration_id,status,period");
    check(
      "parent sees only PUBLISHED reports for her linked child",
      rows.ok && every(rows.data, (r) => r.registration_id === REG1_ID && r.status === "PUBLISHED"),
      rows.ok ? `rows=${JSON.stringify(rows.data)}` : `HTTP ${rows.status}`
    );

    const draft = await pg(parent,
      `progress_reports?period=eq.${encodeURIComponent(PARENT_DRAFT_PERIOD)}&select=id`);
    check("parent cannot see her own child's draft report",
      draft.ok && draft.data.length === 0, `HTTP ${draft.status} ${JSON.stringify(draft.data)}`);

    const other = await pg(parent,
      `progress_reports?period=eq.${encodeURIComponent(REG2_PERIOD)}&select=id`);
    check("parent cannot see another child's published report",
      other.ok && other.data.length === 0, `HTTP ${other.status} ${JSON.stringify(other.data)}`);

    const pwrite = await pg(parent, "progress_reports", {
      method: "POST",
      body: { registration_id: REG1_ID, period: "X", aspects: {}, status: "DRAFT" },
    });
    check("parent cannot insert a report", denied(pwrite), `HTTP ${pwrite.status}`);

    /* Mutations on RLS-invisible rows silently affect nothing — assert the
       data itself is unchanged via the leader read instead of the status. */
    await pg(parent, `progress_reports?registration_id=eq.${REG1_ID}`,
      { method: "PATCH", body: { notes: "tampered" } });
    await pg(parent, `progress_reports?registration_id=eq.${REG1_ID}`,
      { method: "DELETE" });
    const after = await pg(kepsek,
      `progress_reports?registration_id=eq.${REG1_ID}&select=id,notes,status`);
    check("parent update/delete attempts change nothing",
      after.ok && every(after.data, (r) => r.notes !== "tampered") &&
        after.data.some((r) => r.status === "DRAFT"),
      `HTTP ${after.status} ${JSON.stringify(after.data)}`);
  }
}

// --- anon ----------------------------------------------------------------------
const anonRows = await fetch(`${SUPABASE_URL}/rest/v1/progress_reports?select=id`, {
  headers: { apikey: ANON_KEY },
});
const anonBody = await anonRows.json().catch(() => null);
check("anon sees nothing on progress_reports",
  !anonRows.ok || (Array.isArray(anonBody) && anonBody.length === 0),
  `HTTP ${anonRows.status}`);

report();
