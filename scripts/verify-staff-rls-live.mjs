#!/usr/bin/env node
// verify-staff-rls-live.mjs — live RLS isolation proof for the staff portal.
//
// Signs in as the seeded guru (sari.wulandari@mxdp.id, owner of KB Ceria)
// and the seeded kepala sekolah (euis.nurjamilah@mxdp.id) via the GoTrue
// password grant with the anon key, then asserts through PostgREST:
//   - guru sees only HER OWN staff row, rombel, assignments, and students
//   - guru sees/writes attendance only for her rombel's students;
//     recorded_by/updated_by forgery is rejected
//   - guru cannot touch other staff's staff_attendance rows
//   - kepsek reads the full directory/rombels/students/attendance and gets
//     a non-null staff_ops_summary() while the guru gets NULL
//   - kepsek still cannot write student attendance (leader = read-only)
//   - the seeded dummy parent gets permission-denied on every staff table
//   - an unauthenticated (anon) session sees nothing
//
// Prereq: migration 13 applied + `node scripts/staff-seed.mjs seed` run.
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
  /* return=representation would demand SELECT on EVERY column — the
     migration deliberately grants only a narrowed column set, so writes
     ask for the default minimal return like the real app's supabase-js
     calls do. */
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

// --- kepsek: leader reads everything ------------------------------------------
const kStaff = await pg(kepsek, "staff?select=id,full_name,role&is_active=eq.true");
check("kepsek reads staff directory (>=7 rows)", kStaff.ok && kStaff.data.length >= 7,
  `status=${kStaff.status} rows=${kStaff.data?.length}`);
const kepsekRow = kStaff.data?.find((s) => s.role === "KEPALA_SEKOLAH");
const guruRow = kStaff.data?.find((s) => s.full_name?.startsWith("Sari"));

const kRombels = await pg(kepsek, "rombel?select=id,name");
check("kepsek reads all 5 rombels", kRombels.ok && kRombels.data.length >= 5,
  `status=${kRombels.status} rows=${kRombels.data?.length}`);
const otherRombel = kRombels.data?.find((r) => r.name !== GURU.rombelName);

const kStudents = await pg(kepsek,
  "registrations?select=id,rombel_id&status=eq.ACCEPTED&limit=200");
check("kepsek reads all accepted students (>=74)",
  kStudents.ok && kStudents.data.length >= 74,
  `status=${kStudents.status} rows=${kStudents.data?.length}`);
const otherStudent = kStudents.data?.find((s) => s.rombel_id === otherRombel?.id);

const kAtt = await pg(kepsek, "attendance_entries?select=id&limit=5");
check("kepsek reads student attendance", kAtt.ok,
  `status=${kAtt.status}`);

const kStaffAtt = await pg(kepsek, "staff_attendance?select=id&limit=5");
check("kepsek reads all staff attendance", kStaffAtt.ok,
  `status=${kStaffAtt.status}`);

const kSummary = await pg(kepsek, "rpc/staff_ops_summary", { method: "POST", body: {} });
check("kepsek gets ops summary (non-null counts)",
  kSummary.ok && kSummary.data && Number(kSummary.data.students_accepted) >= 74,
  `status=${kSummary.status} data=${JSON.stringify(kSummary.data)}`);

// kepsek cannot write student attendance — leaders are read-only
if (otherStudent) {
  const kWrite = await pg(kepsek, "attendance_entries", {
    method: "POST",
    body: {
      registration_id: otherStudent.id,
      attendance_date: "2099-01-05",
      session: "PAGI",
      status: "HADIR",
    },
  });
  check("kepsek INSERT student attendance denied", denied(kWrite),
    `status=${kWrite.status}`);
}

// --- guru: scoped to own rombel ------------------------------------------------
const gStaff = await pg(guru, "staff?select=id,full_name,role");
check("guru sees exactly her own staff row",
  gStaff.ok && gStaff.data.length === 1 && gStaff.data[0].role === "GURU",
  `status=${gStaff.status} rows=${JSON.stringify(gStaff.data)}`);

const gRombels = await pg(guru, "rombel?select=id,name");
check("guru sees only KB Ceria",
  gRombels.ok && gRombels.data.length === 1 && gRombels.data[0].name === GURU.rombelName,
  `rows=${JSON.stringify(gRombels.data)}`);
const ownRombelId = gRombels.data?.[0]?.id;

const gAssign = await pg(guru, "rombel_teachers?select=staff_id,rombel_id");
check("guru sees only her own assignment",
  gAssign.ok && gAssign.data.length >= 1 &&
    gAssign.data.every((a) => gRombels.data.some((r) => r.id === a.rombel_id)),
  `rows=${JSON.stringify(gAssign.data)}`);

const gStudents = await pg(guru,
  "registrations?select=id,rombel_id&status=eq.ACCEPTED&limit=200");
check("guru sees only her rombel's students",
  gStudents.ok &&
    gStudents.data.length > 0 &&
    gStudents.data.every((s) => s.rombel_id === ownRombelId),
  `status=${gStudents.status} rows=${gStudents.data?.length} otherRombel=${gStudents.data?.some((s) => s.rombel_id !== ownRombelId)}`);

const gAtt = await pg(guru,
  "attendance_entries?select=id,registration_id,attendance_date,session&limit=200");
const ownStudentIds = new Set(gStudents.data?.map((s) => s.id));
check("guru reads only own-class attendance rows",
  gAtt.ok && gAtt.data.every((e) => ownStudentIds.has(e.registration_id)),
  `status=${gAtt.status} outside=${gAtt.data?.filter((e) => !ownStudentIds.has(e.registration_id)).length}`);

const gSummary = await pg(guru, "rpc/staff_ops_summary", { method: "POST", body: {} });
check("guru gets NULL ops summary",
  gSummary.ok && (gSummary.data === null || gSummary.data === ""),
  `status=${gSummary.status} data=${JSON.stringify(gSummary.data)}`);

// guru CAN write her own class — and cannot write anywhere else. The
// positive proofs stay idempotent: UPDATE an existing seeded row to itself,
// and INSERT a duplicate key (a 409 conflict means the row passed the RLS
// WITH CHECK and only the unique constraint rejected it; an RLS denial
// surfaces as 403 instead).
const ownStudent = gStudents.data?.[0];
const existingEntry = gAtt.data?.find((e) => ownStudentIds.has(e.registration_id));
if (existingEntry) {
  const gUpd = await pg(guru, `attendance_entries?id=eq.${existingEntry.id}`, {
    method: "PATCH",
    body: { status: "HADIR" },
  });
  check("guru UPDATE own-class attendance allowed", gUpd.ok,
    `status=${gUpd.status} err=${JSON.stringify(gUpd.data).slice(0, 200)}`);
} else {
  check("guru UPDATE own-class attendance allowed", false, "no seeded entry to update");
}
if (existingEntry) {
  const guruUid = (await pg(guru, "staff?select=user_id")).data?.[0]?.user_id;
  const dup = await pg(guru, "attendance_entries", {
    method: "POST",
    body: {
      registration_id: existingEntry.registration_id,
      attendance_date: existingEntry.attendance_date,
      session: existingEntry.session,
      status: "HADIR",
      recorded_by: guruUid,
      updated_by: guruUid,
    },
  });
  check("guru INSERT own-class reaches constraint (409 ≠ RLS denial)",
    dup.status === 409,
    `status=${dup.status} err=${JSON.stringify(dup.data).slice(0, 200)}`);
}

if (otherStudent) {
  const gWriteOther = await pg(guru, "attendance_entries", {
    method: "POST",
    body: {
      registration_id: otherStudent.id,
      attendance_date: "2099-01-06",
      session: "PAGI",
      status: "ALPA",
      recorded_by: (await pg(guru, "staff?select=user_id")).data?.[0]?.user_id,
    },
  });
  check("guru INSERT other-class attendance denied", denied(gWriteOther),
    `status=${gWriteOther.status}`);
}

// forged recorded_by rejected even inside her own class
if (ownStudent && kepsekRow) {
  const kepsekUid = (await pg(kepsek, `staff?select=user_id&id=eq.${kepsekRow.id}`)).data?.[0]?.user_id;
  const forge = await pg(guru, "attendance_entries", {
    method: "POST",
    body: {
      registration_id: ownStudent.id,
      attendance_date: "2099-01-07",
      session: "PAGI",
      status: "HADIR",
      recorded_by: kepsekUid,
      updated_by: kepsekUid,
    },
  });
  check("guru forged recorded_by denied", denied(forge),
    `status=${forge.status}`);
}

// staff_attendance scoping: own only, write own only
const gSelfAtt = await pg(guru, "staff_attendance?select=id,staff_id");
check("guru sees only her own staff_attendance",
  gSelfAtt.ok && gSelfAtt.data.every((r) => r.staff_id === gStaff.data?.[0]?.id),
  `rows=${gSelfAtt.data?.length}`);
if (kepsekRow) {
  const gOtherAtt = await pg(guru, "staff_attendance", {
    method: "POST",
    body: { staff_id: kepsekRow.id, work_date: "2099-01-05", status: "HADIR" },
  });
  check("guru INSERT other staff's attendance denied", denied(gOtherAtt),
    `status=${gOtherAtt.status}`);
}
const gStaffUpdate = await pg(guru, `staff?id=eq.${gStaff.data?.[0]?.id}`, {
  method: "PATCH",
  body: { full_name: "Diretas" },
});
check("guru UPDATE staff denied", denied(gStaffUpdate) || (gStaffUpdate.ok && gStaffUpdate.data?.length === 0),
  `status=${gStaffUpdate.status}`);

// --- parent: zero staff access -------------------------------------------------
if (PARENT_PASSWORD) {
  const parent = await signIn(PARENT_EMAIL, PARENT_PASSWORD);
  if (!parent) {
    warn("dummy parent sign-in failed — parent negative checks skipped");
  } else {
    /* `authenticated` holds the narrowed column grant on staff tables (the
       staff app's own queries need it) — the RLS boundary is that a parent
       gets HTTP 200 with ZERO rows, never another user's data. */
    const parentProbes = [
      ["staff", "select=id&limit=1"],
      ["rombel", "select=id&limit=1"],
      ["rombel_teachers", "select=rombel_id&limit=1"],
      ["staff_attendance", "select=id&limit=1"],
      ["leave_requests", "select=id&limit=1"],
    ];
    for (const [table, q] of parentProbes) {
      const r = await pg(parent, `${table}?${q}`);
      check(`parent sees zero rows on ${table}`,
        r.ok && Array.isArray(r.data) && r.data.length === 0,
        `status=${r.status} rows=${Array.isArray(r.data) ? r.data.length : JSON.stringify(r.data)}`);
    }
    const pReg = await pg(parent,
      "registrations?select=id&registration_number=like.REG-2026-*&limit=5");
    check("parent sees zero seeded students",
      !pReg.ok || pReg.data.length === 0,
      `status=${pReg.status} rows=${pReg.data?.length}`);
  }
} else {
  warn("parent keychain password unreadable — parent negative checks skipped");
}

// --- leave_requests: owner CRUD-while-pending; leaders decide via RPC only ---
//
// Positive flow (guru files → kepsek approves) uses far-future 2099 dates
// so the row and the marked attendance never pollute a real rekap. It is
// re-runnable: each run files a fresh request.
const gLeave = await pg(guru, "leave_requests?select=id,staff_id,status");
check(
  "guru sees only her own leave_requests",
  gLeave.ok &&
    gLeave.data.every((r) => r.staff_id === gStaff.data?.[0]?.id),
  `status=${gLeave.status} rows=${JSON.stringify(gLeave.data).slice(0, 200)}`
);

// 2099-02-02..03 is Mon–Tue — two weekdays the RPC should mark.
const gFile = await pg(guru, "leave_requests", {
  method: "POST",
  body: {
    staff_id: gStaff.data?.[0]?.id,
    kind: "IZIN",
    start_date: "2099-02-02",
    end_date: "2099-02-03",
    reason: "Verifikasi RLS migrasi 14 — aman diputuskan",
  },
});
check("guru INSERT own leave request allowed", gFile.ok, `status=${gFile.status}`);

const gNew = await pg(
  guru,
  "leave_requests?select=id,status&order=created_at.desc&limit=1"
);
const newReq = gNew.data?.[0];
check(
  "filed request reads back as PENDING",
  gNew.ok && newReq?.status === "PENDING",
  `status=${gNew.status} row=${JSON.stringify(newReq)}`
);

if (newReq) {
  // owner may edit her pending request …
  const gEdit = await pg(guru, `leave_requests?id=eq.${newReq.id}`, {
    method: "PATCH",
    body: { reason: "Verifikasi RLS migrasi 14 — alasan direvisi" },
  });
  check("guru UPDATE own pending reason allowed", gEdit.ok, `status=${gEdit.status}`);

  // … but never touch decision columns (no UPDATE grant on status)
  const gPatchStatus = await pg(guru, `leave_requests?id=eq.${newReq.id}`, {
    method: "PATCH",
    body: { status: "APPROVED" },
  });
  check("guru PATCH status denied", denied(gPatchStatus), `status=${gPatchStatus.status}`);

  // … nor decide, even on her own request
  const gDecide = await pg(guru, "rpc/decide_leave_request", {
    method: "POST",
    body: { p_request_id: newReq.id, p_status: "APPROVED", p_notes: null },
  });
  check("guru decide_leave_request denied", !gDecide.ok, `status=${gDecide.status}`);

  // nor file a request for someone else
  if (kepsekRow) {
    const insOther = await pg(guru, "leave_requests", {
      method: "POST",
      body: {
        staff_id: kepsekRow.id,
        kind: "CUTI",
        start_date: "2099-02-02",
        end_date: "2099-02-02",
        reason: "forged staff_id",
      },
    });
    check("guru INSERT for other staff denied", denied(insOther), `status=${insOther.status}`);
  }

  // kepsek sees it in the pending queue …
  const kQueue = await pg(kepsek, "leave_requests?select=id&status=eq.PENDING");
  check(
    "kepsek reads pending queue incl. guru's request",
    kQueue.ok && kQueue.data.some((r) => r.id === newReq.id),
    `status=${kQueue.status} rows=${kQueue.data?.length}`
  );

  // … and approves it through the RPC — which must mark staff_attendance.
  const kDecide = await pg(kepsek, "rpc/decide_leave_request", {
    method: "POST",
    body: { p_request_id: newReq.id, p_status: "APPROVED", p_notes: "Verifikasi RLS" },
  });
  check(
    "kepsek decide_leave_request APPROVED",
    kDecide.ok && kDecide.data?.status === "APPROVED" && kDecide.data?.days_marked === 2,
    `status=${kDecide.status} data=${JSON.stringify(kDecide.data)}`
  );

  const marked = await pg(
    kepsek,
    `staff_attendance?select=work_date,status&staff_id=eq.${gStaff.data[0].id}` +
      "&work_date=in.(2099-02-02,2099-02-03)"
  );
  check(
    "approved weekdays marked IZIN in staff_attendance",
    marked.ok && marked.data?.length === 2 && marked.data.every((r) => r.status === "IZIN"),
    `status=${marked.status} rows=${JSON.stringify(marked.data)}`
  );

  // Decisions are one-way: re-deciding must fail …
  const reDecide = await pg(kepsek, "rpc/decide_leave_request", {
    method: "POST",
    body: { p_request_id: newReq.id, p_status: "REJECTED", p_notes: null },
  });
  check("re-deciding a decided request denied", !reDecide.ok, `status=${reDecide.status}`);

  // … and there is no direct leader UPDATE path (status column ungranted +
  // no UPDATE policy for non-owners).
  const kPatch = await pg(kepsek, `leave_requests?id=eq.${newReq.id}`, {
    method: "PATCH",
    body: { status: "REJECTED" },
  });
  check("kepsek direct PATCH leave_requests denied", !kPatch.ok, `status=${kPatch.status}`);

  // The owner can't delete a decided row either — RLS-scoped DELETE returns
  // 204 even on a miss, so verify the row still reads back.
  await pg(guru, `leave_requests?id=eq.${newReq.id}`, { method: "DELETE" });
  const stillThere = await pg(kepsek, `leave_requests?select=id&id=eq.${newReq.id}`);
  check(
    "guru DELETE decided request blocked (row survives)",
    stillThere.ok && stillThere.data?.length === 1,
    `status=${stillThere.status}`
  );
}

// --- anon: nothing ---------------------------------------------------------------
for (const table of ["staff", "rombel", "staff_attendance", "leave_requests"]) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=id&limit=1`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
  });
  check(`anon denied on ${table}`, res.status === 401 || res.status === 403,
    `status=${res.status}`);
}

report();
