#!/usr/bin/env node
// verify-claim-rls-live.mjs — live proof for migration 19 (parent claims a
// child via a staff-issued single-use code).
//
// Fixtures are self-contained and cleaned up: the script creates a throwaway
// registration (seed_tag='claim-verify') plus three claim codes (valid,
// expired, already-used) via the Management API, signs in as the seeded
// dummy parent through the GoTrue password grant with the anon key, and
// asserts through PostgREST:
//   - the claim_codes TABLE is unreachable (no grants) for authenticated
//     and anon roles
//   - claim_registration_by_code is denied for anon; create/get RPCs are
//     denied for a parent account (RPC gate: staff leaders only)
//   - wrong → invalid_code, expired → expired_code, used → already_used
//   - a valid code links the temp registration to the parent (visible in
//     the parent's own registration read, alongside REG-DUMMY-001; the
//     unlinked REG-DUMMY-002 stays invisible)
//   - a consumed code cannot be replayed (already_used)
//   - 5 failures / 10 min: the 6th wrong attempt returns rate_limited
//   - cleanup removes the temp registration, its codes, the new link row
//     and the rate-limit bucket; the REG-DUMMY-* fixtures are untouched
//
// Config: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY +
// SUPABASE_ACCESS_TOKEN from env or .env.local / MXDP_ENV_FILE. The parent
// password is read from macOS Keychain (service 'MXDP Dummy Parent
// (mxdp.vercel.app)') and never printed.
//
// Output: PASS/FAIL lines only. Exit code 0 iff every check passes.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const REG1_ID = "8ef7e7fa-e64f-4891-b28f-2bcc63f75d33"; // REG-DUMMY-001 (linked)
const REG2_ID = "fd013195-d23c-4b70-b44e-6f41b5b2beb3"; // REG-DUMMY-002 (unlinked)

const PARENT_EMAIL =
  process.env.MXDP_DUMMY_PARENT_EMAIL ?? "orangtua.dummy@example.com";
const KEYCHAIN_SERVICE =
  process.env.MXDP_DUMMY_PARENT_KEYCHAIN ?? "MXDP Dummy Parent (mxdp.vercel.app)";

const SEED_TAG = "claim-verify";
const CODE_VALID = "T5STCL41";
const CODE_EXPIRED = "T5STCL42";
const CODE_USED = "T5STCL43";
const CODE_WRONG = "ZZZZZZ99";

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

if (
  !process.env.NEXT_PUBLIC_SUPABASE_URL ||
  !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  !process.env.SUPABASE_ACCESS_TOKEN
) {
  loadDotenv(process.env.MXDP_ENV_FILE ?? join(ROOT, ".env.local"));
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!SUPABASE_URL || !ANON_KEY || !TOKEN) {
  check("env: SUPABASE_URL + ANON_KEY + ACCESS_TOKEN present", false,
    "set env vars or MXDP_ENV_FILE/.env.local");
  report();
}
const REF = new URL(SUPABASE_URL).hostname.split(".")[0];

async function sql(query) {
  const res = await fetch(
    `https://api.supabase.com/v1/projects/${REF}/database/query`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    }
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`management query failed ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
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
  return { jwt: body.access_token, userId: body.user?.id };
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

async function rpc(jwt, fn, args) {
  const res = await rest(`rpc/${fn}`, jwt, {
    method: "POST",
    body: JSON.stringify(args),
  });
  const body = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body };
}

async function claim(jwt, code) {
  const r = await rpc(jwt, "claim_registration_by_code", { p_code: code });
  return { ...r, body: r.body ?? {} };
}

// ---------------------------------------------------------------------------

const { jwt, userId } = await signIn();
let tempRegId = null;

try {
  // --- fixtures --------------------------------------------------------------
  await sql(`DELETE FROM public.registrations WHERE seed_tag='${SEED_TAG}';`);
  const inserted = await sql(
    `INSERT INTO public.registrations
       (registration_number, parent_name, parent_phone, child_full_name,
        child_dob, gender, program_applied, status, seed_tag)
     VALUES ('REG-CLAIM-VERIFY', 'Verifikasi Klaim', '081200000000',
             'Anak Verifikasi', '2022-01-01', 'L', 'TK A', 'PENDING', '${SEED_TAG}')
     RETURNING id;`
  );
  tempRegId = inserted[0]?.id;
  check("fixture: temp registration inserted", Boolean(tempRegId));

  await sql(
    `INSERT INTO public.registration_claim_codes
       (registration_id, code, expires_at, used_by, used_at)
     VALUES
       ('${tempRegId}', '${CODE_VALID}', now() + interval '7 days', NULL, NULL),
       ('${tempRegId}', '${CODE_EXPIRED}', now() - interval '1 hour', NULL, NULL),
       ('${tempRegId}', '${CODE_USED}', now() + interval '7 days',
        '${userId}', now() - interval '1 hour');`
  );
  check("fixture: valid + expired + used claim codes inserted", true);

  // deterministic rate-limit window for THIS user
  await sql(`DELETE FROM public.rate_limit_buckets WHERE bucket_key='claim:${userId}';`);

  // --- table + RPC surface lockdown ------------------------------------------
  const tableRead = await rest("registration_claim_codes?select=code", jwt);
  check("claim_codes table: not readable by parent", !tableRead.ok,
    `unexpected HTTP ${tableRead.status}`);

  const tableReadAnon = await rest("registration_claim_codes?select=code", ANON_KEY);
  check("claim_codes table: not readable by anon", !tableReadAnon.ok,
    `unexpected HTTP ${tableReadAnon.status}`);

  const claimAnon = await rpc(ANON_KEY, "claim_registration_by_code", { p_code: CODE_VALID });
  check("claim RPC: denied for anon", !claimAnon.ok, `unexpected HTTP ${claimAnon.status}`);

  const createAsParent = await rpc(jwt, "create_registration_claim_code", {
    p_registration_id: tempRegId, p_ttl_seconds: 3600, p_created_by: userId,
  });
  check("create RPC: denied for parent (staff-leader gate)", !createAsParent.ok,
    `unexpected HTTP ${createAsParent.status} body=${JSON.stringify(createAsParent.body)?.slice(0, 160)}`);

  const getAsParent = await rpc(jwt, "get_registration_claim_code", { p_registration_id: tempRegId });
  check("get-active-code RPC: denied for parent", !getAsParent.ok,
    `unexpected HTTP ${getAsParent.status}`);

  // --- failure modes (each consumes one of the 5-attempt window) -------------
  const wrong = await claim(jwt, CODE_WRONG);
  check("wrong code: rejected invalid_code",
    wrong.ok && wrong.body?.ok === false && wrong.body?.error === "invalid_code",
    `HTTP ${wrong.status} body=${JSON.stringify(wrong.body)?.slice(0, 160)}`);

  const expired = await claim(jwt, CODE_EXPIRED);
  check("expired code: rejected expired_code",
    expired.ok && expired.body?.ok === false && expired.body?.error === "expired_code",
    `HTTP ${expired.status} body=${JSON.stringify(expired.body)?.slice(0, 160)}`);

  const reused = await claim(jwt, CODE_USED);
  check("already-used code: rejected already_used",
    reused.ok && reused.body?.ok === false && reused.body?.error === "already_used",
    `HTTP ${reused.status} body=${JSON.stringify(reused.body)?.slice(0, 160)}`);

  // --- happy path: valid code links the temp registration ---------------------
  const good = await claim(jwt, CODE_VALID);
  check("valid code: claim succeeds",
    good.ok && good.body?.ok === true && good.body?.registration_id === tempRegId,
    `HTTP ${good.status} body=${JSON.stringify(good.body)?.slice(0, 160)}`);

  const replay = await claim(jwt, CODE_VALID);
  check("replayed code: rejected already_used (single-use)",
    replay.ok && replay.body?.ok === false && replay.body?.error === "already_used",
    `HTTP ${replay.status} body=${JSON.stringify(replay.body)?.slice(0, 160)}`);

  // --- the new link is scoped; another family's child stays invisible --------
  const regs = await rest(
    "registrations?select=id,registration_number,child_full_name", jwt);
  const regRows = await regs.json().catch(() => null);
  check(
    "registrations: parent sees REG-DUMMY-001 + claimed temp reg only",
    regs.ok &&
      Array.isArray(regRows) &&
      regRows.every((r) => r.id === REG1_ID || r.id === tempRegId) &&
      regRows.some((r) => r.id === tempRegId) &&
      !regRows.some((r) => r.id === REG2_ID),
    `HTTP ${regs.status} rows=${JSON.stringify(regRows)?.slice(0, 300)}`,
  );

  const links = await rest(
    `registration_parents?select=registration_id,parent_user_id`, jwt);
  const linkRows = await links.json().catch(() => null);
  check(
    "registration_parents: link row created for claimed registration",
    links.ok && Array.isArray(linkRows) &&
      linkRows.some((r) => r.registration_id === tempRegId && r.parent_user_id === userId),
    `HTTP ${links.status} rows=${JSON.stringify(linkRows)?.slice(0, 300)}`,
  );

  // --- rate limit: 5 failures then locked -------------------------------------
  const f5 = await claim(jwt, CODE_WRONG);      // 5th failure — still answered
  const f6 = await claim(jwt, CODE_WRONG);      // 6th attempt — rate_limited
  check("5th wrong attempt: still a normal rejection",
    f5.ok && f5.body?.ok === false && f5.body?.error === "invalid_code",
    `HTTP ${f5.status} body=${JSON.stringify(f5.body)?.slice(0, 160)}`);
  check("6th attempt in window: rate_limited",
    f6.ok && f6.body?.ok === false && f6.body?.error === "rate_limited" &&
      (f6.body?.retry_after_seconds ?? 0) > 0,
    `HTTP ${f6.status} body=${JSON.stringify(f6.body)?.slice(0, 160)}`);
} finally {
  // --- cleanup: the REG-DUMMY-* fixtures are untouched -------------------------
  try {
    await sql(`DELETE FROM public.registrations WHERE seed_tag='${SEED_TAG}';`);
    await sql(`DELETE FROM public.rate_limit_buckets WHERE bucket_key='claim:${userId}';`);
    console.log("cleanup: temp registration, codes, link row + rate bucket removed");
  } catch (e) {
    check("cleanup: temp fixtures removed", false, e.message);
  }
}

function report() {
  const fail = results.filter((r) => !r).length;
  console.log(`RESULT\tpass=${results.length - fail} fail=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

report();
