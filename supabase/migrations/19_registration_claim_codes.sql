-- Migration: 19_registration_claim_codes.sql
-- Description: Staff-issued, single-use claim codes so a parent can link a
--   registration to her own portal account (anak tertaut via kode).
--
-- Context: migration 07 made public.registration_parents the ONLY source of
--   truth for parent→registration visibility, and deliberately gave parents
--   no self-service path — only admins could link. This migration adds a
--   controlled self-service path: a staff leader (ADMIN/KEPALA_SEKOLAH, or
--   the service-role admin panel) mints a short, expiring, single-use code
--   for one registration; the school hands it to the verified parent
--   out-of-band (WhatsApp); the parent redeems it once from /dasbor. The
--   redemption writes the same registration_parents row an admin would.
--
-- Table:
--   public.registration_claim_codes — RLS enabled, ZERO policies, zero
--   grants for anon/authenticated. The table itself is unreachable for
--   every public role; all access flows through the SECURITY DEFINER RPCs
--   below or the service role.
--
-- RPCs (SECURITY DEFINER, search_path pinned):
--   create_registration_claim_code(registration_id, ttl_seconds, created_by)
--     — service_role OR active staff leader only; revokes any still-active
--     codes for the registration (one live code per registration at a
--     time) and returns the freshly minted code for the admin/staff to
--     relay. The code is random, 8 chars from a 31-symbol unambiguous
--     alphabet (~8.5e11 space).
--   get_registration_claim_code(registration_id)
--     — same gate; returns the currently active code (or null) so the
--     panel can redisplay it without minting a new one.
--   claim_registration_by_code(code)
--     — `authenticated` only; resolves the caller from auth.uid(). Wrong,
--     revoked, expired or already-used codes all FAIL and are rate-limited
--     through public.rate_limit_buckets (5 failures / 10 min per account,
--     incremented only on failure — successful redemption never burns
--     budget). On success the code is consumed (used_by/used_at) BEFORE any
--     retry is possible and the link row is upserted idempotently.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE and repeatable
-- GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-17 — do not `supabase link`).

-- ===========================================================================
-- 1. Table
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.registration_claim_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
    -- Raw code is stored plaintext on purpose: the staff member must be
    -- able to read it back to hand it to the parent (it is a bearer token
    -- whose delivery channel is WhatsApp). The table has no public-role
    -- grants, so only service_role / the gated RPCs can ever read it.
    code TEXT NOT NULL UNIQUE,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    expires_at TIMESTAMPTZ NOT NULL,
    used_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    used_at TIMESTAMPTZ,
    -- Set when a newer code supersedes this one (or staff revoke it).
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_claim_codes_registration
    ON public.registration_claim_codes (registration_id);

ALTER TABLE public.registration_claim_codes ENABLE ROW LEVEL SECURITY;

-- No policies at all: the table is unreachable by anon/authenticated.
REVOKE ALL ON public.registration_claim_codes FROM anon;
REVOKE ALL ON public.registration_claim_codes FROM authenticated;

-- ===========================================================================
-- 2. Shared gate: service_role or an ACTIVE staff leader (ADMIN /
--    KEPALA_SEKOLAH). Parents, guru and anonymous callers are refused.
--    current_staff_role() resolves NULL for all of them, so the COALESCE
--    keeps the NULL-comparison from silently passing.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.caller_can_issue_claim_codes()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.role() = 'service_role'
        OR COALESCE(public.current_staff_role(), '') IN ('ADMIN', 'KEPALA_SEKOLAH')
$$;

REVOKE ALL ON FUNCTION public.caller_can_issue_claim_codes() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.caller_can_issue_claim_codes() FROM anon;
GRANT EXECUTE ON FUNCTION public.caller_can_issue_claim_codes() TO authenticated, service_role;

-- ===========================================================================
-- 3. Mint a claim code (staff leaders / service role only)
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.create_registration_claim_code(
    p_registration_id UUID,
    p_ttl_seconds INTEGER DEFAULT NULL,
    p_created_by UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ttl INTEGER := COALESCE(p_ttl_seconds, 7 * 86400);
    v_now TIMESTAMPTZ := pg_catalog.now();
    v_code TEXT;
    v_row public.registration_claim_codes%ROWTYPE;
    v_reg RECORD;
BEGIN
    IF NOT public.caller_can_issue_claim_codes() THEN
        RAISE EXCEPTION 'claim codes can only be issued by staff leaders';
    END IF;
    -- Bound the lifetime: at least 1 hour so a just-minted code is usable,
    -- at most 30 days so a leaked code cannot linger forever.
    IF v_ttl < 3600 OR v_ttl > 2592000 THEN
        RAISE EXCEPTION 'claim code ttl out of bounds';
    END IF;

    SELECT id, registration_number, child_full_name INTO v_reg
        FROM public.registrations WHERE id = p_registration_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'registration not found';
    END IF;

    -- One live code per registration: minting a new one revokes every
    -- still-active predecessor so a stale code in an old chat dies.
    UPDATE public.registration_claim_codes
        SET revoked_at = v_now
        WHERE registration_id = p_registration_id
          AND used_at IS NULL
          AND revoked_at IS NULL;

    -- 31-symbol alphabet without lookalikes (no 0/O, 1/I/L); 8 chars.
    -- Retry on the astronomically unlikely unique collision.
    FOR attempt IN 1..8 LOOP
        SELECT pg_catalog.string_agg(
                   pg_catalog.substr(
                       'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
                       pg_catalog.get_byte(b, 0) % 31 + 1,
                       1
                   ),
                   ''
               )
          INTO v_code
          FROM pg_catalog.gen_random_bytes(8) AS b;
        BEGIN
            INSERT INTO public.registration_claim_codes
                (registration_id, code, created_by, expires_at)
            VALUES (
                p_registration_id,
                v_code,
                COALESCE(p_created_by, auth.uid()),
                v_now + pg_catalog.make_interval(secs => v_ttl)
            )
            RETURNING * INTO v_row;
            EXIT;
        EXCEPTION WHEN unique_violation THEN
            v_row := NULL;
        END;
    END LOOP;
    IF v_row IS NULL THEN
        RAISE EXCEPTION 'could not allocate a claim code';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'ok', TRUE,
        'code', v_row.code,
        'expires_at', v_row.expires_at,
        'registration_id', v_row.registration_id,
        'registration_number', v_reg.registration_number,
        'child_full_name', v_reg.child_full_name
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_registration_claim_code(UUID, INTEGER, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.create_registration_claim_code(UUID, INTEGER, UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_registration_claim_code(UUID, INTEGER, UUID) TO authenticated, service_role;

-- ===========================================================================
-- 4. Read back the active code (staff leaders / service role only)
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.get_registration_claim_code(
    p_registration_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_row RECORD;
BEGIN
    IF NOT public.caller_can_issue_claim_codes() THEN
        RAISE EXCEPTION 'claim codes can only be read by staff leaders';
    END IF;
    SELECT code, expires_at INTO v_row
        FROM public.registration_claim_codes
        WHERE registration_id = p_registration_id
          AND used_at IS NULL
          AND revoked_at IS NULL
          AND expires_at > pg_catalog.now()
        ORDER BY created_at DESC
        LIMIT 1;
    IF NOT FOUND THEN
        RETURN pg_catalog.jsonb_build_object('ok', TRUE, 'code', NULL);
    END IF;
    RETURN pg_catalog.jsonb_build_object(
        'ok', TRUE,
        'code', v_row.code,
        'expires_at', v_row.expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_registration_claim_code(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_registration_claim_code(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_registration_claim_code(UUID) TO authenticated, service_role;

-- ===========================================================================
-- 5. Redeem a claim code (any signed-in parent; single-use; rate-limited)
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.claim_registration_by_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_now TIMESTAMPTZ := pg_catalog.now();
    v_key TEXT;
    v_code TEXT;
    v_row public.registration_claim_codes%ROWTYPE;
    v_reg RECORD;
    v_attempts INTEGER;
    v_window_start TIMESTAMPTZ;
    v_limit CONSTANT INTEGER := 5;
    v_window_secs CONSTANT INTEGER := 600;
    v_inserted INTEGER;
BEGIN
    IF v_uid IS NULL THEN
        RETURN pg_catalog.jsonb_build_object('ok', FALSE, 'error', 'unauthenticated');
    END IF;

    -- Normalize: codes may arrive with spaces/dashes/case from the WA
    -- message or the display format — strip anything non-alphanumeric.
    v_code := pg_catalog.upper(
        pg_catalog.regexp_replace(COALESCE(p_code, ''), '[^A-Za-z0-9]', '', 'g')
    );
    IF pg_catalog.length(v_code) = 0 OR pg_catalog.length(v_code) > 32 THEN
        RETURN pg_catalog.jsonb_build_object('ok', FALSE, 'error', 'invalid_code');
    END IF;

    -- Failure-window pre-check WITHOUT incrementing: denied callers do not
    -- extend their own lockout, and successful redemption never counts.
    v_key := 'claim:' || v_uid::text;
    SELECT request_count, window_start INTO v_attempts, v_window_start
        FROM public.rate_limit_buckets
        WHERE bucket_key = v_key;
    IF v_window_start IS NOT NULL
       AND v_window_start + pg_catalog.make_interval(secs => v_window_secs) > v_now
       AND v_attempts >= v_limit THEN
        RETURN pg_catalog.jsonb_build_object(
            'ok', FALSE,
            'error', 'rate_limited',
            'retry_after_seconds', GREATEST(
                1,
                pg_catalog.ceil(EXTRACT(EPOCH FROM (
                    v_window_start + pg_catalog.make_interval(secs => v_window_secs) - v_now
                )))::INTEGER
            )
        );
    END IF;

    SELECT * INTO v_row
        FROM public.registration_claim_codes
        WHERE code = v_code
        FOR UPDATE;

    IF NOT FOUND OR v_row.revoked_at IS NOT NULL THEN
        PERFORM public.check_rate_limit(v_key, v_limit, v_window_secs);
        RETURN pg_catalog.jsonb_build_object('ok', FALSE, 'error', 'invalid_code');
    END IF;
    IF v_row.expires_at <= v_now THEN
        PERFORM public.check_rate_limit(v_key, v_limit, v_window_secs);
        RETURN pg_catalog.jsonb_build_object('ok', FALSE, 'error', 'expired_code');
    END IF;
    IF v_row.used_at IS NOT NULL THEN
        PERFORM public.check_rate_limit(v_key, v_limit, v_window_secs);
        RETURN pg_catalog.jsonb_build_object('ok', FALSE, 'error', 'already_used');
    END IF;

    -- Consume FIRST inside the row lock: a concurrent second redemption of
    -- the same code serializes here and then sees used_at set above.
    UPDATE public.registration_claim_codes
        SET used_by = v_uid, used_at = v_now
        WHERE id = v_row.id;

    -- Idempotent link: the code's staff issuer is recorded as linked_by —
    -- the code IS that leader's authorization for this self-service link.
    INSERT INTO public.registration_parents
        (registration_id, parent_user_id, linked_by)
    VALUES (v_row.registration_id, v_uid, v_row.created_by)
    ON CONFLICT (registration_id, parent_user_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    SELECT registration_number, child_full_name INTO v_reg
        FROM public.registrations WHERE id = v_row.registration_id;

    RETURN pg_catalog.jsonb_build_object(
        'ok', TRUE,
        'registration_id', v_row.registration_id,
        'registration_number', v_reg.registration_number,
        'child_full_name', v_reg.child_full_name,
        'already_linked', v_inserted = 0
    );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_registration_by_code(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.claim_registration_by_code(TEXT) FROM anon, service_role;
GRANT EXECUTE ON FUNCTION public.claim_registration_by_code(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- Rollback (manual):
--
--   DROP FUNCTION IF EXISTS public.claim_registration_by_code(TEXT);
--   DROP FUNCTION IF EXISTS public.get_registration_claim_code(UUID);
--   DROP FUNCTION IF EXISTS public.create_registration_claim_code(UUID, INTEGER, UUID);
--   DROP FUNCTION IF EXISTS public.caller_can_issue_claim_codes();
--   DROP TABLE IF EXISTS public.registration_claim_codes;
--
--   Links written through claim codes live in registration_parents — the
--   same table the admin flow writes — and are deliberately NOT removed by
--   rollback (they are real, staff-authorized links).
-- ---------------------------------------------------------------------------
