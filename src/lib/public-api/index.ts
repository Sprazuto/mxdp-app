import { checkRateLimitDistributed, getClientIpFromHeaders } from '../rate-limit.ts'
import type { CheckRateLimitDistributedDeps, DistributedRateLimitResult } from '../rate-limit.ts'

/* Shared plumbing for the read-only public API under /api/public/v1.
 *
 * Deliberately built on the web-standard Request/Response APIs instead of
 * NextRequest/NextResponse so the whole request pipeline — rate limiting,
 * ETag/304, CORS, error envelope — runs identically on the Vercel (Node)
 * and Cloudflare Workers fronts, and stays unit-testable via `node --test`
 * without pulling next/server into the test runner.
 *
 * CORS decision: `Access-Control-Allow-Origin: *`, no credentials. The API
 * only serves data that is already rendered publicly on the site, so any
 * origin may read it — that is the point of a public API. Credentialed
 * cross-origin requests are impossible here (no cookies are set or read),
 * so `*` leaks nothing a browser could not already scrape from the HTML.
 *
 * Consistent envelope: success `{ data: ... }`, failure
 * `{ error: { code, message } }`. Codes are stable machine-readable strings;
 * messages are English because consumers are integrators, not end users.
 */

export const PUBLIC_API_VERSION = 'v1'

/* Per-IP budget shared by every /api/public/v1/* endpoint. Generous for
   legitimate consumers, tight enough to brake scrapers; enforced atomically
   in Postgres when Supabase is configured, instance-local otherwise
   (degraded mode is logged, never silently disabled — see lib/rate-limit). */
const RATE_LIMIT = { limit: 60, windowMs: 60_000 }
const RATE_LIMIT_SCOPE = 'public-api'

/* CDN-friendly caching: browsers may reuse a response for 60s, shared
   caches (Vercel CDN / Cloudflare) for 5min, and may serve stale for 10min
   while revalidating. Sanity reads behind the handlers carry their own
   3600s ISR cache, so origin load stays flat even on cache misses. */
const CACHE_CONTROL = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'If-None-Match, Content-Type',
  'Access-Control-Max-Age': '86400',
}

export type PublicApiErrorCode =
  | 'rate_limited'
  | 'method_not_allowed'
  | 'internal_error'

export type PublicApiError = {
  error: { code: PublicApiErrorCode; message: string }
}

export function errorBody(code: PublicApiErrorCode, message: string): PublicApiError {
  return { error: { code, message } }
}

export type PublicApiDeps = {
  /** Test override for the distributed rate-limit decision. */
  checkRateLimit?: (
    key: string,
    limit: number,
    windowMs: number,
    deps?: CheckRateLimitDistributedDeps
  ) => Promise<DistributedRateLimitResult>
  /** Test override for the clock (used nowhere yet — reserved). */
}

async function etagFor(body: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return `"${hex}"`
}

function corsHeaders(extra?: Record<string, string>): Record<string, string> {
  return { ...CORS_HEADERS, ...extra }
}

function jsonResponse(
  body: string,
  status: number,
  headers: Record<string, string>
): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  })
}

async function respond(
  request: Request,
  payload: unknown,
  headOnly: boolean
): Promise<Response> {
  const body = JSON.stringify({ data: payload })
  const etag = await etagFor(body)
  const headers = corsHeaders({ 'Cache-Control': CACHE_CONTROL, ETag: etag })

  /* Strong comparison only — we always emit strong etags, and a weak
     If-None-Match comparison still matches on the tag value. */
  const candidates = (request.headers.get('if-none-match') ?? '')
    .split(',')
    .map((t) => t.trim())
  if (candidates.includes(etag) || candidates.includes(`W/${etag}`) || candidates.includes('*')) {
    return new Response(null, { status: 304, headers })
  }
  return jsonResponse(headOnly ? '' : body, 200, headers)
}

export function optionsResponse(): Response {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export function methodNotAllowedResponse(): Response {
  return jsonResponse(
    JSON.stringify(errorBody('method_not_allowed', 'Method not allowed. This API is read-only.')),
    405,
    corsHeaders({ Allow: 'GET, HEAD, OPTIONS' })
  )
}

/**
 * Wraps a read-only data producer into a full GET/HEAD handler: rate limit
 * → produce payload → ETag/304 → CORS + cache headers. Any throw becomes a
 * consistent 500 envelope; nothing internal leaks into the response body.
 */
export function createPublicGetHandler(
  scope: string,
  getData: () => Promise<unknown>,
  deps?: PublicApiDeps
): (request: Request) => Promise<Response> {
  const check = deps?.checkRateLimit ?? checkRateLimitDistributed
  return async (request: Request) => {
    try {
      const ip = getClientIpFromHeaders(request.headers)
      const rate = await check(
        `${RATE_LIMIT_SCOPE}:${ip}`,
        RATE_LIMIT.limit,
        RATE_LIMIT.windowMs
      )
      if (rate.degraded) {
        console.warn(
          `[public-api/${scope}] distributed rate limiter unavailable; decision is instance-local only`
        )
      }
      if (!rate.allowed) {
        return jsonResponse(
          JSON.stringify(
            errorBody('rate_limited', 'Too many requests. Retry after the Retry-After interval.')
          ),
          429,
          corsHeaders({ 'Retry-After': String(rate.retryAfterSeconds) })
        )
      }
      return await respond(request, await getData(), request.method === 'HEAD')
    } catch (error) {
      console.error(`[public-api/${scope}] handler failed:`, error)
      return jsonResponse(
        JSON.stringify(errorBody('internal_error', 'Internal server error')),
        500,
        corsHeaders()
      )
    }
  }
}

/** Method exports every public route file re-uses so non-GET verbs get the
 *  same JSON error envelope instead of a bare framework 405. */
export function publicApiMethods(
  scope: string,
  getData: () => Promise<unknown>,
  deps?: PublicApiDeps
): {
  GET: (request: Request) => Promise<Response>
  HEAD: (request: Request) => Promise<Response>
  OPTIONS: () => Response
  POST: () => Response
  PUT: () => Response
  PATCH: () => Response
  DELETE: () => Response
} {
  const handler = createPublicGetHandler(scope, getData, deps)
  return {
    GET: handler,
    HEAD: handler,
    OPTIONS: optionsResponse,
    POST: methodNotAllowedResponse,
    PUT: methodNotAllowedResponse,
    PATCH: methodNotAllowedResponse,
    DELETE: methodNotAllowedResponse,
  }
}
