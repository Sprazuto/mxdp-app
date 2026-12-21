/* Optional WhatsApp gateway sender — an ADDITIVE channel next to the ops
   email path in lib/notify/send.ts. OFF unless WA_GATEWAY_PROVIDER is set:
   no env, no sends, zero behavior change. Same contract as the email
   sender — the committed write already happened, so every failure mode
   degrades to a logged outcome and this module never throws.

   Configuration is env-only so enabling or switching providers never
   needs a code change:

     WA_GATEWAY_PROVIDER   'fonnte' | 'waha' | 'webhook'  (unset = OFF)
     WA_GATEWAY_TOKEN      Fonnte device token / WAHA API key / webhook bearer
     WA_GATEWAY_URL        WAHA base URL or webhook endpoint. Fonnte defaults
                           to https://api.fonnte.com/send — override only for
                           a compatible self-hosted relay.
     WA_GATEWAY_SESSION    WAHA session name (default 'default')

   All three providers are plain HTTPS POSTs over `fetch` — no SDK and no
   paid dependency is bundled. Fonnte and WAHA both run on free tiers.

   Idempotent + rate-aware, mirroring sendOperationalEmail:
     1. dedupe  — the caller's deterministic key is namespaced (`wa:`) and
        consumed through the Postgres fixed-window counter (limit=1), so an
        email dedupe can never suppress a WhatsApp send and vice versa.
     2. budget  — a shared daily ceiling (OPS_WA_DAILY_BUDGET) keeps gateway
        sends inside free-tier quotas. */
import {
  checkRateLimitDistributed,
  type DistributedRateLimitResult,
} from '../rate-limit.ts'
import { hasWaNumber, normalizeWaNumber } from './notify.ts'

export const OPS_WA_DAILY_BUDGET = 60
export const OPS_WA_BUDGET_KEY = 'ops-wa-budget'
export const OPS_WA_BUDGET_WINDOW_MS = 24 * 60 * 60 * 1000

const FONNTE_DEFAULT_URL = 'https://api.fonnte.com/send'
const SEND_TIMEOUT_MS = 10_000

export type WaGatewayProvider = 'fonnte' | 'waha' | 'webhook'

export interface WaGatewayConfig {
  provider: WaGatewayProvider
  url: string
  token: string | null
  session: string
}

const nonEmpty = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/* null = channel OFF. A provider id without its required settings resolves
   to OFF as well — a half-configured gateway must never send. */
export function resolveWaGateway(
  env: Record<string, string | undefined>
): WaGatewayConfig | null {
  const provider = env.WA_GATEWAY_PROVIDER?.trim().toLowerCase()
  const token = nonEmpty(env.WA_GATEWAY_TOKEN)
  const url = nonEmpty(env.WA_GATEWAY_URL)?.replace(/\/+$/, '')
  switch (provider) {
    case 'fonnte':
      if (!token) return null
      return {
        provider,
        url: url ?? FONNTE_DEFAULT_URL,
        token,
        session: 'default',
      }
    case 'waha': {
      if (!url) return null
      return {
        provider,
        url,
        token,
        session: nonEmpty(env.WA_GATEWAY_SESSION) ?? 'default',
      }
    }
    case 'webhook':
      if (!url) return null
      return { provider, url, token, session: 'default' }
    default:
      return null
  }
}

/* WA delivery is only possible when the gateway is fully configured AND the
   record carries a dialable number — the send decision reads this so a
   misconfigured env can never claim a send that could not happen. */
export function canSendWhatsapp(
  env: Record<string, string | undefined>,
  phone: string | null | undefined
): boolean {
  return resolveWaGateway(env) !== null && hasWaNumber(phone)
}

export type WaSendOutcome =
  | 'sent'
  | 'skipped' // gateway not configured or no usable number
  | 'duplicate' // same event already consumed its dedupe key
  | 'rate-limited' // daily ops WA budget exhausted
  | 'failed' // gateway rejected/errored

export interface OpsWaRequest {
  to: string | null | undefined
  message: string
  dedupeKey: string
  dedupeWindowMs: number
}

/* Provider request shapes — kept tiny and data-only so unit tests can assert
   the exact wire format without a live gateway. */
function gatewayRequest(
  config: WaGatewayConfig,
  digits: string,
  message: string
): { url: string; init: RequestInit } {
  switch (config.provider) {
    case 'fonnte':
      return {
        url: config.url,
        init: {
          method: 'POST',
          headers: {
            Authorization: config.token ?? '',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ target: digits, message }).toString(),
        },
      }
    case 'waha':
      return {
        url: `${config.url}/api/sendText`,
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(config.token ? { 'X-Api-Key': config.token } : {}),
          },
          body: JSON.stringify({
            session: config.session,
            chatId: `${digits}@c.us`,
            text: message,
          }),
        },
      }
    case 'webhook':
      return {
        url: config.url,
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(config.token
              ? { Authorization: `Bearer ${config.token}` }
              : {}),
          },
          body: JSON.stringify({ to: digits, message }),
        },
      }
  }
}

/* Injectable seams so unit tests can observe ordering (dedupe → budget →
   send) and the exact request without Postgres or a live gateway. */
export interface OpsWaDeps {
  limit?: (
    key: string,
    limit: number,
    windowMs: number
  ) => Promise<DistributedRateLimitResult>
  fetch?: (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number }>
  env?: Record<string, string | undefined>
}

export async function sendOperationalWhatsapp(
  req: OpsWaRequest,
  deps: OpsWaDeps = {}
): Promise<WaSendOutcome> {
  const env = deps.env ?? process.env
  const config = resolveWaGateway(env)
  const digits = normalizeWaNumber(req.to)
  if (!config || !digits) {
    return 'skipped'
  }
  const limit = deps.limit ?? checkRateLimitDistributed

  const dedupe = await limit(`wa:${req.dedupeKey}`, 1, req.dedupeWindowMs)
  if (dedupe.degraded) {
    console.warn(
      '[wa-gateway] distributed limiter unavailable; dedupe decision is instance-local only'
    )
  }
  if (!dedupe.allowed) {
    return 'duplicate'
  }

  const budget = await limit(
    OPS_WA_BUDGET_KEY,
    OPS_WA_DAILY_BUDGET,
    OPS_WA_BUDGET_WINDOW_MS
  )
  if (!budget.allowed) {
    console.warn(
      `[wa-gateway] daily ops WA budget exhausted (${OPS_WA_DAILY_BUDGET}/24h); ` +
        `dropped message to ${digits} — retry after ${budget.retryAfterSeconds}s`
    )
    return 'rate-limited'
  }

  const call =
    deps.fetch ??
    ((url: string, init: RequestInit) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }))
  const { url, init } = gatewayRequest(config, digits, req.message)

  try {
    const res = await call(url, init)
    if (!res.ok) {
      console.error(`[wa-gateway] ${config.provider} rejected send: HTTP ${res.status}`)
      return 'failed'
    }
    return 'sent'
  } catch (e) {
    console.error(`[wa-gateway] ${config.provider} send error:`, e)
    return 'failed'
  }
}
