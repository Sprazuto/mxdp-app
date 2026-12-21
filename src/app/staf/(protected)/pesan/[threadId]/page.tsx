import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff/auth'
import { isUuid } from '@/lib/admin/access'
import { staffDataClient } from '@/lib/staff/data'
import {
  getThreadDetail,
  listThreadMessages,
  MessagingDataError,
} from '@/lib/messaging/data'
import {
  replyStaffMessageAction,
  staffSetThreadStatusAction,
} from '@/lib/messaging/actions'
import { formatDateTimeWib } from '@/lib/staff/announcements'
import { BackLink } from '@/components/admin/ui'
import { Conversation } from '@/components/messaging/Conversation'
import { ReplyForm } from '@/components/messaging/ReplyForm'
import { ThreadStatusToggle } from '@/components/messaging/ThreadStatusToggle'

export const metadata: Metadata = { title: 'Percakapan — Portal Staf' }

export default async function StaffPesanDetailPage({
  params,
}: {
  params: Promise<{ threadId: string }>
}) {
  const identity = await requireStaff()
  const { threadId } = await params
  if (!isUuid(threadId)) notFound()

  const supabase = await staffDataClient(identity)
  /* Under RLS an out-of-scope thread resolves to zero rows — a guru probing
     another rombel's conversation gets a plain 404, not a hint that the
     thread exists. */
  let detail = null
  try {
    detail = await getThreadDetail(supabase, threadId)
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[staf/pesan] thread detail load failed:', e.message)
  }
  if (!detail) notFound()

  /* Read receipt: opening the conversation stamps every PARENT message in
     it — the migration-22 UPDATE policy lets staff set read_at only on the
     other side's rows. Best-effort: log and continue. */
  const { error: readError } = await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('thread_id', threadId)
    .eq('sender_role', 'PARENT')
    .is('read_at', null)
  if (readError) console.error('[staf/pesan] mark-read failed:', readError.message)

  let messages = null
  try {
    messages = await listThreadMessages(supabase, threadId)
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[staf/pesan] messages load failed:', e.message)
  }

  return (
    <div className="adm-detail">
      <BackLink href="/staf/pesan">Semua pesan</BackLink>
      <div className="msg-head">
        <div className="msg-head__title">
          <h1>{detail.subject}</h1>
          <p className="msg-head__meta">
            {detail.parent_name} · {detail.child_name}
            {detail.rombel_name ? ` · ${detail.rombel_name}` : ''} · kpd.{' '}
            {detail.staff_name ?? 'Admin / Sekolah'} ·{' '}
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
            action={staffSetThreadStatusAction}
          />
        </div>
      </div>

      {messages === null ? (
        <p className="mx-card adm-empty" role="alert">
          Pesan belum bisa dimuat — muat ulang halaman ini.
        </p>
      ) : (
        <Conversation messages={messages} viewerRole="STAFF" />
      )}

      {detail.status === 'OPEN' ? (
        <ReplyForm threadId={detail.id} action={replyStaffMessageAction} />
      ) : (
        <p className="form-note" role="status">
          Percakapan ini ditutup — buka kembali untuk membalas.
        </p>
      )}
    </div>
  )
}
