import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { NavLink as Link } from '@/components/nav-link'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { isUuid } from '@/lib/admin/access'
import {
  getThreadDetail,
  listThreadMessages,
  MessagingDataError,
} from '@/lib/messaging/data'
import {
  parentSetThreadStatusAction,
  replyParentMessageAction,
} from '@/lib/messaging/actions'
import { Conversation } from '@/components/messaging/Conversation'
import { ReplyForm } from '@/components/messaging/ReplyForm'
import { ThreadStatusToggle } from '@/components/messaging/ThreadStatusToggle'
import { formatDateTimeWib } from '@/lib/staff/announcements'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Percakapan — Dasbor Orang Tua',
    description: `Percakapan Anda dengan guru atau admin ${site.name}.`,
    robots: 'noindex, nofollow',
  }
}

export default async function PesanDetailPage({
  params,
}: {
  params: Promise<{ threadId: string }>
}) {
  await requireParent()
  const { threadId } = await params
  if (!isUuid(threadId)) notFound()

  const supabase = await createSupabaseAuthClient()
  /* A thread the parent may not see is indistinguishable from a missing one
     — notFound leaks no existence detail (same contract as the invoice
     detail page). */
  let detail = null
  try {
    detail = await getThreadDetail(supabase, threadId)
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[pesan] thread detail load failed:', e.message)
  }
  if (!detail) notFound()

  /* Read receipt: opening the conversation stamps every STAFF message in it
     — the migration-22 UPDATE policy lets the parent set read_at only on
     the other side's rows. Runs before the message fetch so the list shows
     fresh state; a failure is logged, never fatal. */
  const now = new Date().toISOString()
  const { error: readError } = await supabase
    .from('messages')
    .update({ read_at: now })
    .eq('thread_id', threadId)
    .eq('sender_role', 'STAFF')
    .is('read_at', null)
  if (readError) console.error('[pesan] mark-read failed:', readError.message)

  let messages = null
  try {
    messages = await listThreadMessages(supabase, threadId)
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[pesan] messages load failed:', e.message)
  }

  const counterpart = detail.staff_name ?? 'Admin / Sekolah'

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="msg-head">
          <Link href="/dasbor/pesan" className="mx-link adm-back">
            <ArrowLeft aria-hidden="true" /> Semua pesan
          </Link>
          <div className="msg-head__title">
            <h1 className="sc-display">{detail.subject}</h1>
            <p className="sc-body">
              Kepada <strong>{counterpart}</strong> · Anak: {detail.child_name}
              {detail.rombel_name ? ` · ${detail.rombel_name}` : ''} ·{' '}
              {formatDateTimeWib(detail.created_at)}
            </p>
          </div>
          <div className="msg-head__side">
            {detail.status === 'CLOSED' && (
              <span className="mx-chip mx-chip--lav">Ditutup</span>
            )}
            <ThreadStatusToggle
              threadId={detail.id}
              status={detail.status}
              action={parentSetThreadStatusAction}
            />
          </div>
        </div>

        {messages === null ? (
          <p className="form-note" role="alert">
            Pesan belum bisa dimuat — muat ulang halaman ini.
          </p>
        ) : (
          <Conversation messages={messages} viewerRole="PARENT" />
        )}

        {detail.status === 'OPEN' ? (
          <ReplyForm threadId={detail.id} action={replyParentMessageAction} />
        ) : (
          <p className="form-note" role="status">
            Percakapan ini ditutup — buka kembali untuk membalas.
          </p>
        )}
      </div>
    </main>
  )
}
