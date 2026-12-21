import { revalidateTag } from 'next/cache'
import { parseBody } from 'next-sanity/webhook'
import { NextRequest, NextResponse } from 'next/server'
import { tagsForType } from '@/lib/sanity/tags'
import {
  buildContentEmail,
  CONTENT_NOTIFY_WINDOW_MS,
  contentNotifyKey,
} from '@/lib/notify/events'
import { sendOperationalEmail, type OpsSendOutcome } from '@/lib/notify/send'
import { getSite } from '@/lib/site-server'

// Sanity GROQ webhook target (create/update/delete). Verifies the
// `sanity-webhook-signature` HMAC against SANITY_REVALIDATE_SECRET and expires
// only the cache tags of the affected document type; the 3600s ISR fallback in
// src/lib/sanity/queries.ts still applies between webhooks.
export async function POST(request: NextRequest) {
  const secret = process.env.SANITY_REVALIDATE_SECRET
  if (!secret) {
    return NextResponse.json({ message: 'SANITY_REVALIDATE_SECRET is not configured' }, { status: 500 })
  }

  const { body, isValidSignature } = await parseBody<{ _type?: string }>(request, secret)
  if (isValidSignature !== true) {
    return NextResponse.json({ message: 'Invalid signature' }, { status: 401 })
  }

  const tags = tagsForType(body?._type)
  if (tags.length === 0) {
    return NextResponse.json({ revalidated: false, type: body?._type ?? null })
  }

  for (const tag of tags) {
    revalidateTag(tag, { expire: 0 })
  }

  // Ops notification: one admin email per document type per hour — Sanity
  // fires a webhook per mutation, so bursts of Studio edits collapse into a
  // single "content changed" ping (dedupe via the Postgres counter; see
  // lib/notify/send.ts). The send result is reported, never thrown — a mail
  // failure must not turn a successful revalidation into a webhook error.
  const notify = await notifyContentPublished(body?._type ?? 'unknown', tags)
  return NextResponse.json({ revalidated: true, type: body?._type ?? null, tags, notify })
}

async function notifyContentPublished(
  docType: string,
  tags: string[]
): Promise<OpsSendOutcome> {
  try {
    const site = await getSite()
    const email = buildContentEmail(site.fullName, {
      docType,
      tags,
      at: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
    })
    const outcome = await sendOperationalEmail({
      to: process.env.ADMIN_EMAIL,
      subject: email.subject,
      html: email.html,
      dedupeKey: contentNotifyKey(docType),
      dedupeWindowMs: CONTENT_NOTIFY_WINDOW_MS,
    })
    if (outcome !== 'sent') {
      console.warn(`[revalidate] content notification for ${docType}: ${outcome}`)
    }
    return outcome
  } catch (e) {
    console.error('[revalidate] content notification failed:', e)
    return 'failed'
  }
}
