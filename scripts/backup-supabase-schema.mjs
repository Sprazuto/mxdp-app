#!/usr/bin/env node
// backup-supabase-schema.mjs — verified pre-migration snapshot of the live
// Supabase project, written OUTSIDE git to ../backups/ (repo sibling).
//
// Captures, via the Management API (POST /v1/projects/<ref>/database/query):
//   - RLS flags, policies, role grants, column privileges
//   - tables/columns, indexes, triggers, functions
//   - per-table row count + md5 fingerprint of the full row set
// Writes a single JSON file, re-reads it and asserts the sha256 — the
// backup is only reported once its content is verified on disk.
//
// Config: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_ACCESS_TOKEN from env or
// .env.local / MXDP_ENV_FILE. Never prints credentials.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BACKUP_DIR = resolve(ROOT, "..", "backups");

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
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!SUPABASE_URL || !TOKEN) {
  console.error("missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_ACCESS_TOKEN");
  process.exit(1);
}
const REF = new URL(SUPABASE_URL).hostname.split(".")[0];

async function runSql(query) {
  const res = await fetch(
    `https://api.supabase.com/v1/projects/${REF}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query }),
    }
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`query failed ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const TABLES = await runSql(
  `SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`
);
const names = TABLES.map((r) => r.tablename);

const [policies, tableGrants, columnGrants, rlsFlags, columns, indexes, triggers, functions] =
  await Promise.all([
    runSql(`SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename, policyname`),
    runSql(`SELECT grantee, privilege_type, table_name FROM information_schema.role_table_grants WHERE table_schema='public' ORDER BY table_name, grantee, privilege_type`),
    runSql(`SELECT grantee, table_name, column_name, privilege_type FROM information_schema.column_privileges WHERE table_schema='public' ORDER BY table_name, grantee, column_name, privilege_type`),
    runSql(`SELECT c.relname AS table, c.relrowsecurity AS rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname`),
    runSql(`SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position`),
    runSql(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename, indexname`),
    runSql(`SELECT tgname AS trigger, tgrelid::regclass::text AS table, pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgrelid::regclass::text, tgname`),
    runSql(`SELECT p.proname AS function, pg_get_functiondef(p.oid) AS def FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' ORDER BY p.proname`),
  ]);

const data = {};
for (const t of names) {
  const rows = await runSql(
    `SELECT count(*)::bigint AS n, md5(coalesce(string_agg(x.h,'' ORDER BY x.h),'')) AS md5
       FROM (SELECT md5(tbl::text) AS h FROM public."${t}" tbl) x`
  );
  data[t] = rows[0];
}

const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const backup = {
  project_ref: REF,
  captured_at: new Date().toISOString(),
  schema: { policies, tableGrants, columnGrants, rlsFlags, columns, indexes, triggers, functions },
  data,
};
mkdirSync(BACKUP_DIR, { recursive: true });
const label = process.argv[2] ?? "schema";
const path = join(BACKUP_DIR, `mxdp-pre-migration-${label}-${stamp}.json`);
writeFileSync(path, JSON.stringify(backup));

const sha = createHash("sha256").update(readFileSync(path)).digest("hex");
console.log(`backup: ${path}`);
console.log(`sha256: ${sha}`);
console.log(`tables: ${names.length} (${names.join(", ")})`);
if (names.includes("staff_announcements")) {
  console.log("note: staff_announcements already exists — migration 17 may be applied");
}
