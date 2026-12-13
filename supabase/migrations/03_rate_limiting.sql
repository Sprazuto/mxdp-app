-- Migration: 03_rate_limiting.sql
-- Description: Atomic cross-instance rate limiting for public form endpoints
--
-- Adds a fixed-window rate-limit counter table plus an RPC that increments
-- it in a single statement, so concurrent app instances share one counter
-- without races. Called from src/lib/rate-limit.ts via the Supabase
-- service_role key; never callable by the public anon key.
--
-- Apply manually via the Supabase SQL editor or `supabase db push`.
-- Until it is applied, the app degrades to instance-local rate limiting
-- (see src/lib/rate-limit.ts).

-- One row per bucket key (e.g. "contact:<sha256-of-ip>"). bucket_key holds
-- a hash, never a raw client IP.
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
    bucket_key TEXT PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL,
    request_count INTEGER NOT NULL DEFAULT 0
);

-- Enable Row Level Security and deliberately add NO policies: the table is
-- unreachable by anon/authenticated roles. Only service_role traffic (which
-- bypasses RLS) through check_rate_limit() may touch it.
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- Supports the probabilistic cleanup inside check_rate_limit().
CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_window_start
    ON public.rate_limit_buckets (window_start);

-- Atomic fixed-window check-and-increment.
-- Returns JSONB: { allowed, retry_after_seconds, remaining, request_count }.
CREATE OR REPLACE FUNCTION public.check_rate_limit(
    p_key TEXT,
    p_limit INTEGER,
    p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_now TIMESTAMPTZ := pg_catalog.now();
    v_count INTEGER;
    v_window_start TIMESTAMPTZ;
BEGIN
    -- Bound inputs so a bad caller cannot create oversized windows or keys.
    IF p_key IS NULL OR pg_catalog.length(p_key) = 0 OR pg_catalog.length(p_key) > 128
        OR p_limit IS NULL OR p_limit < 1 OR p_limit > 100000
        OR p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 86400 THEN
        RAISE EXCEPTION 'invalid rate limit parameters';
    END IF;

    -- Single-statement upsert: concurrent calls serialize on the row lock
    -- taken by INSERT ... ON CONFLICT, so increments are atomic across
    -- instances. Denied requests still count toward the window.
    INSERT INTO public.rate_limit_buckets AS bucket
        (bucket_key, window_start, request_count)
    VALUES (p_key, v_now, 1)
    ON CONFLICT (bucket_key) DO UPDATE
        SET window_start = CASE
                WHEN bucket.window_start + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
                    THEN v_now
                ELSE bucket.window_start
            END,
            request_count = CASE
                WHEN bucket.window_start + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
                    THEN 1
                ELSE bucket.request_count + 1
            END
    RETURNING request_count, window_start INTO v_count, v_window_start;

    -- Sweep dead buckets on ~1% of calls so the table stays bounded.
    -- Windows are capped at 86400s, so rows older than 2 days are all dead.
    IF pg_catalog.random() < 0.01 THEN
        DELETE FROM public.rate_limit_buckets
        WHERE window_start < v_now - INTERVAL '2 days';
    END IF;

    IF v_count <= p_limit THEN
        RETURN pg_catalog.jsonb_build_object(
            'allowed', TRUE,
            'retry_after_seconds', 0,
            'remaining', p_limit - v_count,
            'request_count', v_count
        );
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'allowed', FALSE,
        'retry_after_seconds', GREATEST(
            1,
            pg_catalog.ceil(EXTRACT(EPOCH FROM (
                v_window_start + pg_catalog.make_interval(secs => p_window_seconds) - v_now
            )))::INTEGER
        ),
        'remaining', 0,
        'request_count', v_count
    );
END;
$$;

-- Lock down execution: only service_role (the API route handlers' key) may
-- call it. Without this, anyone holding the public anon key could poison
-- counters for arbitrary keys and DoS legitimate visitors.
REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;
