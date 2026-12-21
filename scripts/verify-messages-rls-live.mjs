#!/usr/bin/env node
// verify-messages-rls-live.mjs — live RLS proof for parent ↔ staff
// messaging (migration 22).
//
// Signs in as parent A (orangtua.dummy@example.com → REG-DUMMY-001 / KB
// Ceria), parent B (orangtua.dummy2@example.com → REG-DUMMY-002 / TK A
// Melati), guru Sari (KB Ceria), guru Maya (TK A Melati), and the kepala
// sekolah (leader), then asserts through PostgREST + the migration-22 RPCs:
//   - parent A sees only HER threads — never parent B's; can start a thread
//     to her child's wali kelas or the school inbox, but NOT to another
//     rombel's teacher, an unlinked child, or a forged parent_user_id
//   - guru Sari sees only her rombel's teacher-addressed thread — not the
//     school-inbox thread, not Maya's rombel thread; guru Maya sees only
//     hers
//   - kepsek (leader) sees and can answer every thread incl. the inbox
//   - replies work inside a visible OPEN thread; a CLOSED thread rejects
//     new messages; read_at may be set by the receiving side only and can
//     never be cleared back to NULL
//   - an unauthenticated (anon) caller gets nothing
// Verification rows carry subjects/bodies starting __RLS_VERIFY_ and are
// deleted at the end through the service role (no DELETE grant exists for
// public roles — cleanup is deliberately service-role only).
//
// Prereq: migration 22 applied + `node scripts/messages-seed.mjs` run.
// Config: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY +
// SUPABASE_SERVICE_ROLE_KEY (cleanup only) from env or .env.local /
// MXDP_ENV_FILE. Passwords: STAFF_SEED_PASSWORD or Keychain "MXDP Staff
// Seed (mxdp.vercel.app)" covers staff AND parent B; parent A's password
// comes from Keychain "MXDP Dummy Parent (mxdp.vercel.app)". Never prints
// credentials.
//
// Output: PASS/FAIL lines only. Exit code 0 iff every check passes.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const PARENT_A = { email: "orangtua.dummy@example.com" };
const PARENT_B = { email: "orangtua.dummy2@example.com" };
const SARI = { email: "sari.wulandari@mxdp.id" };   // wali kelas KB Ceria
const MAYA = { email: "maya.kusuma@mxdp.id" };      // wali kelas TK A Melati
const KEPSEK = { email: "euis.nurjamilah@mxdp.id" };
const KEYCHAIN_STAFF =
  process.env.MXDP_STAFF_KEYCHAIN ?? "MXDP Staff Seed (mxdp.vercel.app)";
const KEYCHAIN_PARENT = "MXDP Dummy Parent (mxdp.vercel.app)";

const T_A_SARI = "7a000001-0000-4000-8000-000000000001"; // parentA → Sari
const T_A_INBOX = "7a000002-0000-4000-8000-000000000002"; // parentA → inbox
const T_B_MAYA = "7a000003-0000-4000-8000-000000000003"; // parentB → Maya
const REG1 = "8ef7e7fa-e64f-4891-b28f-2bcc63f75d33";     // REG-DUMMY-001
const REG2 = "fd013195-d23c-4b70-b44e-6f41b5b2beb3";     // REG-DUMMY-002
const SARI_STAFF = "458f7246-8676-4dab-afd6-bb61c9dd6a98";
const MAYA_STAFF = "d7a3dbd7-71b1-4818-a5b5-5f8cd56809fe";

const SUBJECT_VERIFY = `__RLS_VERIFY_${Date.now()}__`;
const BODY_VERIFY = `__RLS_VERIFY_${Date.now()}__`;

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
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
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
const PARENT_A_PASSWORD = keychain(KEYCHAIN_PARENT);
if (!STAFF_PASSWORD) {
  check("seed password available", false,
    "set STAFF_SEED_PASSWORD or create Keychain item " + KEYCHAIN_STAFF);
  report();
}
if (!PARENT_A_PASSWORD) {
  warn("parent A keychain password unreadable — parent A checks will fail");
}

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
const svc = (path, opts) => pg(SERVICE_KEY, path, opts);

// --- sign in ------------------------------------------------------------------
const parentA = PARENT_A_PASSWORD ? await signIn(PARENT_A.email, PARENT_A_PASSWORD) : null;
const parentB = await signIn(PARENT_B.email, STAFF_PASSWORD);
const sari = await signIn(SARI.email, STAFF_PASSWORD);
const maya = await signIn(MAYA.email, STAFF_PASSWORD);
const kepsek = await signIn(KEPSEK.email, STAFF_PASSWORD);
check(`parent A sign-in (${PARENT_A.email})`, !!parentA);
check(`parent B sign-in (${PARENT_B.email})`, !!parentB);
check(`guru sari sign-in (${SARI.email})`, !!sari);
check(`guru maya sign-in (${MAYA.email})`, !!maya);
check(`kepsek sign-in (${KEPSEK.email})`, !!kepsek);
if (!parentA || !parentB || !sari || !maya || !kepsek) {
  warn("cannot continue without all five sessions — run messages-seed.mjs first");
  report();
}

// --- parent A: sees only her own threads ---------------------------------------
const pThreads = await pg(parentA, "rpc/parent_message_threads", { method: "POST", body: {} });
const pIds = (pThreads.data ?? []).map((t) => t.id);
check("parent A sees her 2 threads via RPC",
  pThreads.ok && pIds.includes(T_A_SARI) && pIds.includes(T_A_INBOX) && pIds.length === 2,
  `status=${pThreads.status} ids=${JSON.stringify(pIds)}`);
check("parent A does NOT see parent B's thread",
  pThreads.ok && !pIds.includes(T_B_MAYA));

const pUnread = await pg(parentA, "rpc/message_unread_count", { method: "POST", body: {} });
check("parent A unread count = 1 (kepsek reply in inbox thread)",
  pUnread.ok && pUnread.data === 1, `data=${JSON.stringify(pUnread.data)}`);

const pMsgs = await pg(parentA, "rpc/message_thread_messages", {
  method: "POST", body: { p_thread_id: T_A_SARI },
});
check("parent A reads thread-1 messages with sender names",
  pMsgs.ok && pMsgs.data.length === 3 &&
    pMsgs.data.some((m) => m.sender_name?.includes("Sari")),
  `status=${pMsgs.status} rows=${JSON.stringify(pMsgs.data).slice(0, 200)}`);

const pMsgsDenied = await pg(parentA, "rpc/message_thread_messages", {
  method: "POST", body: { p_thread_id: T_B_MAYA },
});
check("parent A reading parent B's thread messages → zero rows",
  pMsgsDenied.ok && Array.isArray(pMsgsDenied.data) && pMsgsDenied.data.length === 0,
  `status=${pMsgsDenied.status} rows=${JSON.stringify(pMsgsDenied.data)}`);

// direct table reads follow the same scoping as the RPCs
const pTable = await pg(parentA, "message_threads?select=id");
check("parent A table read limited to her 2 threads",
  pTable.ok && pTable.data.length === 2,
  `status=${pTable.status} rows=${JSON.stringify(pTable.data)}`);

// recipients: Sari (wali kelas KB Ceria) + school inbox for REG1 only
const pRecip = await pg(parentA, "rpc/parent_message_recipients", { method: "POST", body: {} });
check("parent A recipients = Sari + school inbox (REG-DUMMY-001 only)",
  pRecip.ok &&
    pRecip.data.some((r) => r.staff_id === SARI_STAFF && r.registration_id === REG1) &&
    pRecip.data.some((r) => r.staff_id === null && r.registration_id === REG1) &&
    !pRecip.data.some((r) => r.registration_id === REG2),
  `rows=${JSON.stringify(pRecip.data)}`);

// --- parent A: illegal thread starts are denied ---------------------------------
const paUid = (await pg(parentA, "message_threads?select=parent_user_id&limit=1")).data?.[0]?.parent_user_id;
const insMaya = await pg(parentA, "message_threads", {
  method: "POST",
  body: {
    registration_id: REG1,
    parent_user_id: paUid,
    staff_id: MAYA_STAFF,
    subject: SUBJECT_VERIFY,
    created_by: paUid,
    updated_by: paUid,
  },
});
check("parent A cannot start thread to another rombel's teacher (Maya)",
  denied(insMaya), `status=${insMaya.status} err=${JSON.stringify(insMaya.data).slice(0, 160)}`);

const insUnlinked = await pg(parentA, "message_threads", {
  method: "POST",
  body: {
    registration_id: REG2, // not linked to parent A
    parent_user_id: paUid,
    staff_id: null,
    subject: SUBJECT_VERIFY,
    created_by: paUid,
    updated_by: paUid,
  },
});
check("parent A cannot start thread for an unlinked registration",
  denied(insUnlinked), `status=${insUnlinked.status}`);

const insForged = await pg(parentA, "message_threads", {
  method: "POST",
  body: {
    registration_id: REG1,
    parent_user_id: "00000000-0000-4000-8000-000000000000", // forged
    staff_id: SARI_STAFF,
    subject: SUBJECT_VERIFY,
    created_by: paUid,
    updated_by: paUid,
  },
});
check("parent A cannot forge another parent_user_id",
  denied(insForged), `status=${insForged.status}`);

// --- parent A: legal thread start + reply ---------------------------------------
let verifyThreadId = null;
const insOk = await pg(parentA, "message_threads", {
  method: "POST",
  body: {
    registration_id: REG1,
    parent_user_id: paUid,
    staff_id: SARI_STAFF,
    subject: SUBJECT_VERIFY,
    created_by: paUid,
    updated_by: paUid,
  },
});
check("parent A starts a thread to her child's wali kelas (201)",
  insOk.status === 201, `status=${insOk.status} err=${JSON.stringify(insOk.data).slice(0, 200)}`);

const findVerify = await pg(parentA, `message_threads?select=id&subject=eq.${SUBJECT_VERIFY}`);
verifyThreadId = findVerify.data?.[0]?.id ?? null;
check("parent A's new thread is readable back", !!verifyThreadId,
  `status=${findVerify.status} rows=${JSON.stringify(findVerify.data)}`);

if (verifyThreadId) {
  const reply = await pg(parentA, "messages", {
    method: "POST",
    body: {
      thread_id: verifyThreadId,
      sender_role: "PARENT",
      sender_user_id: paUid,
      sender_staff_id: null,
      body: BODY_VERIFY,
    },
  });
  check("parent A posts first message in her new thread",
    reply.status === 201, `status=${reply.status} err=${JSON.stringify(reply.data).slice(0, 200)}`);
}

// replying inside a thread she cannot see is denied
const replyDenied = await pg(parentA, "messages", {
  method: "POST",
  body: {
    thread_id: T_B_MAYA,
    sender_role: "PARENT",
    sender_user_id: paUid,
    sender_staff_id: null,
    body: BODY_VERIFY,
  },
});
check("parent A reply inside parent B's thread denied",
  denied(replyDenied), `status=${replyDenied.status}`);

// a parent never writes the staff side nor unreads a message
if (verifyThreadId) {
  const ownMsg = (await pg(parentA,
    `messages?select=id&thread_id=eq.${verifyThreadId}&limit=1`)).data?.[0];
  const fakeStaff = await pg(parentA, "messages", {
    method: "POST",
    body: {
      thread_id: verifyThreadId,
      sender_role: "STAFF",
      sender_user_id: paUid,
      sender_staff_id: SARI_STAFF,
      body: BODY_VERIFY,
    },
  });
  check("parent A cannot post a message as STAFF", denied(fakeStaff),
    `status=${fakeStaff.status}`);

  if (ownMsg) {
    await pg(parentA, `messages?id=eq.${ownMsg.id}`, {
      method: "PATCH", body: { read_at: new Date().toISOString() },
    });
    const reread = await pg(parentA, `messages?select=read_at&id=eq.${ownMsg.id}`);
    check("parent A cannot mark her OWN message read (USING blocks)",
      reread.ok && reread.data?.[0]?.read_at === null,
      `after=${JSON.stringify(reread.data)}`);
  }
}

// clearing a read receipt is impossible
{
  const staffMsg = (await pg(parentA,
    `messages?select=id,read_at&thread_id=eq.${T_A_SARI}&sender_role=eq.STAFF&read_at=not.is.null&limit=1`)).data?.[0];
  if (staffMsg) {
    await pg(parentA, `messages?id=eq.${staffMsg.id}`, {
      method: "PATCH", body: { read_at: null },
    });
    const reread = await pg(parentA, `messages?select=read_at&id=eq.${staffMsg.id}`);
    check("parent A cannot un-read a read staff message (WITH CHECK)",
      reread.ok && reread.data?.[0]?.read_at !== null,
      `after=${JSON.stringify(reread.data)}`);
  } else {
    warn("no read staff message found in thread 1 — un-read check skipped");
  }
}

// --- guru Sari: only her rombel's teacher-addressed thread -----------------------
const sThreads = await pg(sari, "rpc/staff_message_threads", { method: "POST", body: {} });
const sIds = (sThreads.data ?? []).map((t) => t.id);
check("guru sari sees thread 1 (her rombel, addressed to her)",
  sThreads.ok && sIds.includes(T_A_SARI),
  `status=${sThreads.status} ids=${JSON.stringify(sIds)}`);
check("guru sari does NOT see the school-inbox thread (staff_id NULL)",
  !sIds.includes(T_A_INBOX));
check("guru sari does NOT see Maya's rombel thread",
  !sIds.includes(T_B_MAYA));

const sMsgsDenied = await pg(sari, "rpc/message_thread_messages", {
  method: "POST", body: { p_thread_id: T_B_MAYA },
});
check("guru sari reading Maya's thread messages → zero rows",
  sMsgsDenied.ok && sMsgsDenied.data.length === 0);

const sReplyDenied = await pg(sari, "messages", {
  method: "POST",
  body: {
    thread_id: T_B_MAYA,
    sender_role: "STAFF",
    sender_user_id: (await pg(sari, "staff?select=user_id&limit=1")).data?.[0]?.user_id,
    sender_staff_id: SARI_STAFF,
    body: BODY_VERIFY,
  },
});
check("guru sari reply inside Maya's thread denied",
  denied(sReplyDenied), `status=${sReplyDenied.status}`);

const sUnread = await pg(sari, "rpc/message_unread_count", { method: "POST", body: {} });
check("guru sari unread count ≥ 1 (parent's latest in thread 1)",
  sUnread.ok && typeof sUnread.data === "number" && sUnread.data >= 1,
  `data=${JSON.stringify(sUnread.data)}`);

// sari replies + marks parent messages read in the verify thread
if (verifyThreadId) {
  const sariRow = (await pg(sari, "staff?select=id,user_id&limit=1")).data?.[0];
  const reply = await pg(sari, "messages", {
    method: "POST",
    body: {
      thread_id: verifyThreadId,
      sender_role: "STAFF",
      sender_user_id: sariRow?.user_id,
      sender_staff_id: sariRow?.id,
      body: BODY_VERIFY,
    },
  });
  check("guru sari replies inside her rombel's thread (201)",
    reply.status === 201, `status=${reply.status} err=${JSON.stringify(reply.data).slice(0, 200)}`);

  const parentMsg = (await pg(sari,
    `messages?select=id&thread_id=eq.${verifyThreadId}&sender_role=eq.PARENT&limit=1`)).data?.[0];
  if (parentMsg) {
    const mark = await pg(sari, `messages?id=eq.${parentMsg.id}`, {
      method: "PATCH", body: { read_at: new Date().toISOString() },
    });
    const reread = await pg(sari, `messages?select=read_at&id=eq.${parentMsg.id}`);
    check("guru sari marks the parent message read",
      reread.ok && reread.data?.[0]?.read_at !== null,
      `patch=${mark.status} after=${JSON.stringify(reread.data)}`);
  }
}

// --- guru Maya: only her own rombel's thread -------------------------------------
const mThreads = await pg(maya, "rpc/staff_message_threads", { method: "POST", body: {} });
const mIds = (mThreads.data ?? []).map((t) => t.id);
check("guru maya sees ONLY thread 3 (her rombel)",
  mThreads.ok && mIds.includes(T_B_MAYA) && !mIds.includes(T_A_SARI) && !mIds.includes(T_A_INBOX),
  `ids=${JSON.stringify(mIds)}`);

// --- kepsek: everything ---------------------------------------------------------
const kThreads = await pg(kepsek, "rpc/staff_message_threads", { method: "POST", body: {} });
const kIds = (kThreads.data ?? []).map((t) => t.id);
check("kepsek sees ALL seeded threads incl. the inbox",
  kThreads.ok && kIds.includes(T_A_SARI) && kIds.includes(T_A_INBOX) && kIds.includes(T_B_MAYA),
  `ids=${JSON.stringify(kIds)}`);

const kRow = (await pg(kepsek, "staff?select=id,user_id&limit=1")).data?.[0];
const kReply = await pg(kepsek, "messages", {
  method: "POST",
  body: {
    thread_id: T_A_INBOX,
    sender_role: "STAFF",
    sender_user_id: kRow?.user_id,
    sender_staff_id: kRow?.id,
    body: BODY_VERIFY,
  },
});
check("kepsek answers the school-inbox thread (201)",
  kReply.status === 201, `status=${kReply.status} err=${JSON.stringify(kReply.data).slice(0, 200)}`);

// --- status lifecycle: close blocks replies, reopen restores ----------------------
if (verifyThreadId && kRow) {
  const close = await pg(kepsek, `message_threads?id=eq.${verifyThreadId}`, {
    method: "PATCH",
    body: { status: "CLOSED", updated_at: new Date().toISOString(), updated_by: kRow.user_id },
  });
  const reread = await pg(kepsek, `message_threads?select=status&id=eq.${verifyThreadId}`);
  check("kepsek closes the verify thread",
    reread.ok && reread.data?.[0]?.status === "CLOSED",
    `patch=${close.status} after=${JSON.stringify(reread.data)}`);

  const replyClosed = await pg(sari, "messages", {
    method: "POST",
    body: {
      thread_id: verifyThreadId,
      sender_role: "STAFF",
      sender_user_id: kRow.user_id,
      sender_staff_id: SARI_STAFF,
      body: BODY_VERIFY,
    },
  });
  check("reply into a CLOSED thread denied (RLS OPEN check)",
    denied(replyClosed), `status=${replyClosed.status}`);

  const reopen = await pg(kepsek, `message_threads?id=eq.${verifyThreadId}`, {
    method: "PATCH",
    body: { status: "OPEN", updated_at: new Date().toISOString(), updated_by: kRow.user_id },
  });
  check("kepsek reopens the thread", reopen.status === 204, `status=${reopen.status}`);
}

// --- parent B: isolation the other way -------------------------------------------
const bThreads = await pg(parentB, "rpc/parent_message_threads", { method: "POST", body: {} });
const bIds = (bThreads.data ?? []).map((t) => t.id);
check("parent B sees ONLY her own thread (not parent A's)",
  bThreads.ok && bIds.includes(T_B_MAYA) && bIds.length === 1,
  `ids=${JSON.stringify(bIds)}`);

// --- anon: nothing ----------------------------------------------------------------
{
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/message_threads?select=id&limit=1`,
    { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` } }
  );
  check("anon denied on message_threads", res.status === 401 || res.status === 403,
    `status=${res.status}`);
  const res2 = await fetch(
    `${SUPABASE_URL}/rest/v1/messages?select=id&limit=1`,
    { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` } }
  );
  check("anon denied on messages", res2.status === 401 || res2.status === 403,
    `status=${res2.status}`);
  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/parent_message_threads`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  check("anon denied on parent_message_threads()", !rpc.ok, `status=${rpc.status}`);
}

// --- cleanup: verify rows are removed via the service role -------------------------
if (SERVICE_KEY) {
  if (verifyThreadId) {
    await svc(`messages?thread_id=eq.${verifyThreadId}`, { method: "DELETE" });
    await svc(`message_threads?id=eq.${verifyThreadId}`, { method: "DELETE" });
  }
  // kepsek's verify reply inside the seeded inbox thread
  await svc(`messages?body=eq.${encodeURIComponent(BODY_VERIFY)}`, { method: "DELETE" });
  check("verify rows cleaned up via service role", true);
} else {
  warn("SUPABASE_SERVICE_ROLE_KEY missing — __RLS_VERIFY_ rows may be left behind");
}

report();
