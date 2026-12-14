import type { NextRequest } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Two-layer rate limiter for the public form endpoints.
 *
 * Layer 1 — in-memory (`checkRateLimit`): a cheap per-instance brake.
 *   State lives in a module-level Map inside ONE running server instance;
 *   serverless cold starts reset it and concurrent instances do NOT share
 *   counters. It absorbs bursts but is not cross-instance protection.
 *
 * Layer 2 — distributed (`checkRateLimitDistributed`): an atomic
 *   fixed-window counter stored in Postgres and mutated through the
 *   `public.check_rate_limit` RPC (supabase/migrations/03_rate_limiting.sql).
 *   Because the increment is a single INSERT ... ON CONFLICT statement,
 *   counts are race-free across all server instances. The RPC is executed
 *   with SUPABASE_SERVICE_ROLE_KEY and is executable by the service_role
 *   only — the public anon key cannot call it or reach the table.
 *
 * Degradation policy (honest, not silent fail-open):
 *   - If Supabase is not configured, the migration has not been applied,
 *     or the RPC fails, the decision falls back to the instance-local
 *     limiter and the result is marked `degraded: true` so routes can log
 *     it. Rate limiting is never silently disabled; it degrades to the
 *     weaker local brake.
 *   - This is still not a WAF. For a hard boundary put an edge rule
 *     (e.g. Vercel WAF / Cloudflare) and/or a captcha such as Turnstile
 *     in front of the endpoints.
 *
 * Client IP: prefers headers set by the platform edge (`x-real-ip`,
 * `x-vercel-forwarded-for`) and otherwise the LAST `x-forwarded-for` hop —
 * the first hop is client-supplied and trivially spoofable. IPs are hashed
 * before being sent to the distributed store so the table never holds raw
 * client addresses.
 */

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()

/** Prevent unbounded memory growth if many distinct keys appear. */
const MAX_BUCKETS = 5000

/** RPC name created by supabase/migrations/03_rate_limiting.sql. */
const RPC_FUNCTION = 'check_rate_limit'

/** How long to skip the RPC after a deterministic failure (e.g. function
 *  missing or permission denied), before probing again. */
const RPC_RETRY_BACKOFF_MS = 60_000

/** Network timeout for the distributed check; a hanging Supabase call must
 *  not stall the form submission. */
const RPC_TIMEOUT_MS = 4_000

export type RateLimitResult = {
  allowed: boolean
  /** Seconds the client should wait before retrying (0 when allowed). */
  retryAfterSeconds: number
}

export type DistributedRateLimitResult = RateLimitResult & {
  /** Which layer produced the final decision. */
  backend: 'supabase' | 'memory'
  /**
   * True when the distributed layer could not be consulted (Supabase env
   * missing, migration not applied, or RPC failure) and the decision is
   * instance-local only. Routes should log this — it is a degraded state,
   * not distributed protection.
   */
  degraded: boolean
}

export function getClientIp(request: Pick<NextRequest, 'headers'>): string {
  return getClientIpFromHeaders(request.headers)
}

/* Same trusted-IP policy as getClientIp, for callers that only have a
   Headers object — e.g. `await headers()` inside a server action, where no
   NextRequest exists. */
export function getClientIpFromHeaders(headers: Headers): string {
  // x-real-ip is set by the platform edge (Vercel/nginx) to the true
  // connecting IP and is not client-controlled.
  const realIp = headers.get('x-real-ip')?.trim()
  if (realIp) return realIp

  // The last XFF hop is appended by the platform edge; earlier hops are
  // client-supplied and spoofable. x-vercel-forwarded-for is the chain
  // Vercel itself computed.
  for (const header of ['x-vercel-forwarded-for', 'x-forwarded-for']) {
    const value = headers.get(header)
    if (!value) continue
    const hops = value.split(',').map((hop) => hop.trim()).filter(Boolean)
    const last = hops[hops.length - 1]
    if (last) return last
  }

  return 'unknown'
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now()

  if (buckets.size >= MAX_BUCKETS) {
    for (const [k, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(k)
    }
    // If still full after sweeping, fail closed for new keys only.
    if (buckets.size >= MAX_BUCKETS && !buckets.has(key)) {
      return { allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1000) }
    }
  }

  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { allowed: true, retryAfterSeconds: 0 }
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    }
  }

  bucket.count += 1
  return { allowed: true, retryAfterSeconds: 0 }
}

type CheckRateLimitRpcPayload = {
  allowed: boolean
  retry_after_seconds: number
  remaining: number
  request_count: number
}

let serviceClient: SupabaseClient | null | undefined
let rpcUnavailableUntil = 0

function getServiceRoleClient(): SupabaseClient | null {
  if (serviceClient !== undefined) return serviceClient

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  serviceClient =
    url && serviceRoleKey
      ? createClient(url, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: {
            fetch: (input, init) =>
              fetch(input, { ...init, signal: AbortSignal.timeout(RPC_TIMEOUT_MS) }),
          },
        })
      : null

  return serviceClient
}

/** Hash the client-identifying part of a key (`scope:1.2.3.4` →
 *  `scope:<sha256>`) so the bucket table never stores raw IPs. */
async function hashDistributedKey(key: string): Promise<string> {
  const separator = key.indexOf(':')
  const scope = separator > 0 ? key.slice(0, separator) : 'key'
  const identity = separator > 0 ? key.slice(separator + 1) : key
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity))
  const hex = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  return `${scope}:${hex}`
}

function isDeterministicRpcError(code: string | undefined, message: string | undefined): boolean {
  // PGRST202: function not in schema cache (migration not applied).
  // 42501: EXECUTE revoked / insufficient privilege (misconfigured grants).
  // PGRST301: invalid credentials (bad service role key).
  if (code === 'PGRST202' || code === '42501' || code === 'PGRST301') return true
  return Boolean(message?.includes('Could not find the function'))
}

export type CheckRateLimitDistributedDeps = {
  /**
   * Overrides the service-role Supabase client (used by tests to inject a
   * fake). Pass `null` to force the local-only path.
   */
  client?: SupabaseClient | null
}

/**
 * Fixed-window rate limit enforced atomically in Postgres when available.
 * Always runs the local brake first; the distributed layer then enforces
 * the same window across every server instance.
 */
export async function checkRateLimitDistributed(
  key: string,
  limit: number,
  windowMs: number,
  deps?: CheckRateLimitDistributedDeps
): Promise<DistributedRateLimitResult> {
  // Layer 1: local burst brake. This also keeps the local counter warm in
  // case the distributed layer degrades mid-traffic.
  const local = checkRateLimit(key, limit, windowMs)

  const client = deps?.client !== undefined ? deps.client : getServiceRoleClient()
  const distributedAvailable = client !== null && Date.now() >= rpcUnavailableUntil

  if (!local.allowed) {
    return { ...local, backend: 'memory', degraded: !distributedAvailable }
  }
  if (!distributedAvailable) {
    return { ...local, backend: 'memory', degraded: true }
  }

  const windowSeconds = Math.max(1, Math.round(windowMs / 1000))
  const rpcArgs = {
    p_key: await hashDistributedKey(key),
    p_limit: limit,
    p_window_seconds: windowSeconds,
  }

  let data: CheckRateLimitRpcPayload | null = null
  try {
    const response = await client.rpc(RPC_FUNCTION, rpcArgs)
    if (response.error) {
      if (isDeterministicRpcError(response.error.code, response.error.message)) {
        rpcUnavailableUntil = Date.now() + RPC_RETRY_BACKOFF_MS
        console.error(
          `[rate-limit] distributed limiter unavailable (${response.error.code}: ${response.error.message}); ` +
            'apply supabase/migrations/03_rate_limiting.sql. Falling back to instance-local limiting.'
        )
      } else {
        console.warn(
          `[rate-limit] distributed check failed (${response.error.code ?? 'no-code'}: ${response.error.message}); ` +
            'falling back to instance-local limiting'
        )
      }
      return { ...local, backend: 'memory', degraded: true }
    }
    data = response.data as CheckRateLimitRpcPayload | null
  } catch (error) {
    console.warn(
      '[rate-limit] distributed check threw; falling back to instance-local limiting:',
      error instanceof Error ? error.message : error
    )
    return { ...local, backend: 'memory', degraded: true }
  }

  if (!data || typeof data.allowed !== 'boolean') {
    console.warn('[rate-limit] unexpected RPC payload; falling back to instance-local limiting')
    return { ...local, backend: 'memory', degraded: true }
  }

  return {
    allowed: data.allowed,
    retryAfterSeconds: data.allowed
      ? 0
      : Math.max(1, Math.ceil(typeof data.retry_after_seconds === 'number' ? data.retry_after_seconds : 0)),
    backend: 'supabase',
    degraded: false,
  }
}

/* Login throttling — shared by the admin and parent sign-in actions.
   GoTrue's own /token limit keys on the request source IP, which from a
   server action is the serverless egress IP; it neither isolates a
   brute-forcer nor shields legit users from collective throttling. These
   two keys close that gap at the app layer:
     - login-id:<normalized email> — the account-protection budget; an
       attacker cannot evade it by rotating IPs. 5 tries per 10 min.
     - login-ip:<client ip> — a looser per-source budget (20/10min) that
       slows credential stuffing across accounts without letting one
       account's failures affect another source's other accounts.
   Both are hashed before they reach the distributed store (same as IPs)
   so the bucket table never holds raw emails or addresses. Fail-closed
   posture matches the routes: the local brake still applies when the RPC
   layer is degraded — it is never skipped. */
const LOGIN_WINDOW_MS = 10 * 60 * 1000
const LOGIN_IDENTITY_LIMIT = 5
const LOGIN_IP_LIMIT = 20

export async function checkLoginRateLimit(
  email: string,
  clientIp: string,
  deps?: CheckRateLimitDistributedDeps
): Promise<DistributedRateLimitResult> {
  const identity = email.trim().toLowerCase()
  const byIdentity = await checkRateLimitDistributed(
    `login-id:${identity}`,
    LOGIN_IDENTITY_LIMIT,
    LOGIN_WINDOW_MS,
    deps
  )
  if (!byIdentity.allowed) return byIdentity
  return checkRateLimitDistributed(`login-ip:${clientIp}`, LOGIN_IP_LIMIT, LOGIN_WINDOW_MS, deps)
}

/** Test/maintenance helper: clears the local buckets and the cached
 *  RPC-unavailable state. Not used by request handling. */
export function resetRateLimitState(): void {
  buckets.clear()
  rpcUnavailableUntil = 0
}
