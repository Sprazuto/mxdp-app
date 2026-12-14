import { revalidateTag } from 'next/cache'
import { parseBody } from 'next-sanity/webhook'
import { NextRequest, NextResponse } from 'next/server'
import { tagsForType } from '@/lib/sanity/tags'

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
  return NextResponse.json({ revalidated: true, type: body?._type ?? null, tags })
}
