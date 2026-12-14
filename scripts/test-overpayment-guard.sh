#!/usr/bin/env bash
# Concurrency proof for migration 11 (invoice_payment_guard overpayment check).
#
# Spins up a throwaway postgres:17 container, stubs the minimal Supabase
# surface migrations 08/11 touch (auth schema/uid(), registrations,
# registration_parents, the three built-in roles), applies the real migration
# files, then races THREE concurrent payment transactions against one SENT
# invoice whose open balance only fits two of them.
#
# Invoice: 350_000 total, 150_000 already paid -> 200_000 open.
# Racers: 150_000, 100_000, 50_000 — each fits individually, any two fit
# together, all three never do. Expected: exactly one loser raises
# 23514 'payment_exceeds_balance' and final SUM(amount_idr) <= 350_000.
#
# Usage: bash scripts/test-overpayment-guard.sh
set -euo pipefail

IMAGE=postgres:17
NAME="mxdp-payguard-$$"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
INV="22222222-2222-4222-8222-222222222222"

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

sql() { docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }

echo "== starting $IMAGE container $NAME"
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test "$IMAGE" >/dev/null
for _ in $(seq 1 30); do
  docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 1
done

echo "== stubbing the Supabase surface the migrations reference"
sql <<'SQL'
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE TABLE public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number text
);
CREATE TABLE public.registration_parents (
  registration_id uuid,
  parent_user_id uuid
);
DO $do$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $do$;
DO $do$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $do$;
DO $do$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $do$;
SQL

echo "== applying migrations 08 + 11 (twice — idempotency check)"
for f in 08_billing_invoices.sql 11_invoice_overpayment_guard.sql; do
  sql < "$ROOT/supabase/migrations/$f" >/dev/null
  sql < "$ROOT/supabase/migrations/$f" >/dev/null
done

echo "== verifying the trigger/function are installed"
sql -At <<'SQL'
SELECT tgname FROM pg_trigger WHERE tgname IN ('invoice_lifecycle','invoice_payment_guard') ORDER BY 1;
SELECT proname FROM pg_proc
 WHERE proname = 'enforce_invoice_payment_guard' AND prosrc LIKE '%payment_exceeds_balance%';
SQL

echo "== seeding a SENT invoice (total 350k, paid 150k -> open 200k)"
sql <<SQL
INSERT INTO public.registrations (id, registration_number)
VALUES ('11111111-1111-4111-8111-111111111111', 'REG-DUMMY-RACE');
INSERT INTO public.invoices (id, invoice_number, registration_id, title, amount_idr, due_date, status)
VALUES ('$INV', 'INV-DUMMY-RACE', '11111111-1111-4111-8111-111111111111',
        'Race test', 350000, '2026-12-31', 'SENT');
INSERT INTO public.invoice_payments (invoice_id, amount_idr, paid_on, method)
VALUES ('$INV', 150000, '2026-12-01', 'CASH');
SQL

# Each racer opens a transaction, inserts, then sleeps while holding the
# invoice-row FOR UPDATE lock — guaranteeing the other two queue on the lock
# and re-evaluate the committed balance after release.
race() {
  local amount="$1" tag="$2"
  {
    sql <<SQL 2>&1
BEGIN;
INSERT INTO public.invoice_payments (invoice_id, amount_idr, paid_on, method)
VALUES ('$INV', $amount, '2026-12-14', 'CASH');
SELECT pg_sleep(0.4);
COMMIT;
SQL
    echo "exit=$?"
  } > "$TMP/$tag.out"
}

echo "== racing three payments (150k, 100k, 50k) on open balance 200k"
race 150000 r150 & race 100000 r100 & race 50000 r50 &
wait

echo "== racer verdicts"
for tag in r150 r100 r50; do
  if grep -q "payment_exceeds_balance" "$TMP/$tag.out"; then
    echo "  $tag: REFUSED (payment_exceeds_balance, SQLSTATE 23514)"
  elif grep -q "COMMIT" "$TMP/$tag.out"; then
    echo "  $tag: committed"
  else
    echo "  $tag: unexpected output"; cat "$TMP/$tag.out"
  fi
done

losers=$(grep -l "payment_exceeds_balance" "$TMP"/r*.out | wc -l | tr -d ' ')
winners=$(grep -l "exit=0" "$TMP"/r*.out | wc -l | tr -d ' ')

echo "== final ledger"
read -r count sum < <(sql -At <<SQL
SELECT count(*) || ' ' || COALESCE(sum(amount_idr),0)
  FROM public.invoice_payments WHERE invoice_id = '$INV';
SQL
)
echo "  payments=$count total=${sum} (invoice cap 350000)"

fail=0
[ "$losers" = "1" ]  || { echo "FAIL: expected exactly 1 refused racer, got $losers"; fail=1; }
[ "$winners" = "2" ] || { echo "FAIL: expected exactly 2 committed racers, got $winners"; fail=1; }
[ "$count" = "3" ]  || { echo "FAIL: expected 3 ledger rows (seed + 2 winners), got $count"; fail=1; }
[ "$sum" -le 350000 ] || { echo "FAIL: ledger total $sum exceeds invoice amount"; fail=1; }

if [ "$fail" = "0" ]; then
  echo "PASS: concurrent overpayment impossible — losers serialize on FOR UPDATE and see the committed balance."
else
  exit 1
fi
