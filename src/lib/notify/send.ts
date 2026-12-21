/* Server-side sender for operational event notifications. Keeps the same
   contract as the status-email path in lib/admin/actions.ts: the committed
   write already happened, so this can never turn a successful save into an
   error — every failure mode degrades to a logged outcome.

   Idempotent + rate-aware:
     1. dedupe  — the event's deterministic key is consumed through the
        Postgres fixed-window counter (check_rate_limit RPC, limit=1) before
        anything is sent, so retries/duplicate submits cannot double-mail.
     2. budget  — a shared daily ceiling (OPS_EMAIL_DAILY_BUDGET) keeps all
        operational mail comfortably inside Resend Free's 100/day, leaving
        headroom for user-initiated transactional mail.
   Both checks go through checkRateLimitDistributed, which degrades to the
   instance-local limiter when Supabase is unreachable — the weaker brake
   still applies, never silently disabled. */
import { Resend } from 'resend'
import { checkRateLimitDistributed, type DistributedRateLimitResult } from '../rate-limit.ts'
import {
  canSendOpsEmail,
  normalizeRecipients,
  OPS_BUDGET_KEY,
  OPS_BUDGET_WINDOW_MS,
  OPS_EMAIL_DAILY_BUDGET,
} from './events.ts'

export type OpsSendOutcome =
  | 'sent'
  | 'skipped' // Resend not configured or no usable recipient
  | 'duplicate' // same event already consumed its dedupe key
  | 'rate-limited' // daily ops budget exhausted
  | 'failed' // Resend API rejected/errored

export interface OpsEmailRequest {
  to: string | Array<string | null | undefined> | null | undefined
  subject: string
  html: string
  dedupeKey: string
  dedupeWindowMs: number
}

/* Injectable seams so unit tests can observe ordering (dedupe → budget →
   send) without Postgres or the Resend API. */
export interface OpsSendDeps {
  limit?: (
    key: string,
    limit: number,
    windowMs: number
  ) => Promise<DistributedRateLimitResult>
  send?: (req: {
    from: string
    to: string[]
    subject: string
    html: string
  }) => Promise<{ error: { message: string } | null }>
  env?: Record<string, string | undefined>
}

export async function sendOperationalEmail(
  req: OpsEmailRequest,
  deps: OpsSendDeps = {}
): Promise<OpsSendOutcome> {
  const env = deps.env ?? process.env
  if (!canSendOpsEmail(env, req.to)) {
    return 'skipped'
  }
  const limit = deps.limit ?? checkRateLimitDistributed

  const dedupe = await limit(req.dedupeKey, 1, req.dedupeWindowMs)
  if (dedupe.degraded) {
    console.warn('[notify] distributed limiter unavailable; dedupe decision is instance-local only')
  }
  if (!dedupe.allowed) {
    return 'duplicate'
  }

  const budget = await limit(OPS_BUDGET_KEY, OPS_EMAIL_DAILY_BUDGET, OPS_BUDGET_WINDOW_MS)
  if (!budget.allowed) {
    console.warn(
      `[notify] daily ops email budget exhausted (${OPS_EMAIL_DAILY_BUDGET}/24h); ` +
        `dropped "${req.subject}" — retry after ${budget.retryAfterSeconds}s`
    )
    return 'rate-limited'
  }

  const from = env.RESEND_FROM_EMAIL as string
  const to = normalizeRecipients(req.to)
  const send =
    deps.send ??
    ((message: { from: string; to: string[]; subject: string; html: string }) =>
      new Resend(env.RESEND_API_KEY as string).emails.send(message))

  try {
    const { error } = await send({ from, to, subject: req.subject, html: req.html })
    if (error) {
      console.error(`[notify] send failed for "${req.subject}":`, error.message)
      return 'failed'
    }
    return 'sent'
  } catch (e) {
    console.error(`[notify] send error for "${req.subject}":`, e)
    return 'failed'
  }
}
