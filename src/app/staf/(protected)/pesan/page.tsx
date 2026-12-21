import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { requireStaff } from '@/lib/staff/auth'
import { isLeaderRole, STAFF_ROLE_LABELS } from '@/lib/staff/access'
import { formatDateTimeWib } from '@/lib/staff/announcements'
import { staffDataClient } from '@/lib/staff/data'
import {
  listStaffThreads as listInbox,
  MessagingDataError,
} from '@/lib/messaging/data'
import { messagePreview, unreadBadgeLabel } from '@/lib/messaging/core'
import type { StaffThreadItem } from '@/types/message'

export const metadata: Metadata = { title: 'Pesan — Portal Staf' }

export default async function StaffPesanPage() {
  const identity = await requireStaff()
  const client = await staffDataClient(identity)

  /* Migration 22 might not be applied yet — degrade to an honest empty
     state instead of crashing the inbox. */
  let threads: StaffThreadItem[] | null = null
  try {
    threads = await listInbox(client)
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[staf/pesan] inbox load failed:', e.message)
  }

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Pesan</h1>
        <p>
          Percakapan orang tua dengan{' '}
          {isLeaderRole(identity.role)
            ? 'seluruh staf sekolah'
            : `guru rombel Anda — masuk sebagai ${STAFF_ROLE_LABELS[identity.role]}`}
          .
        </p>
      </div>

      {threads === null ? (
        <p className="mx-card adm-empty" role="alert">
          Pesan belum bisa dimuat — muat ulang halaman ini atau coba lagi
          nanti.
        </p>
      ) : threads.length === 0 ? (
        <p className="mx-card adm-empty">Belum ada percakapan masuk.</p>
      ) : (
        <ul className="msg-thread-list">
          {threads.map((t) => {
            const unread = unreadBadgeLabel(t.unread_count)
            return (
              <li key={t.id}>
                <Link href={`/staf/pesan/${t.id}`} className="msg-thread">
                  <span className="msg-thread__top">
                    <span className="msg-thread__subject">{t.subject}</span>
                    {unread && (
                      <span className="msg-badge" aria-label={`${unread} pesan belum dibaca`}>
                        {unread}
                      </span>
                    )}
                    {t.status === 'CLOSED' && (
                      <span className="mx-chip mx-chip--lav">Ditutup</span>
                    )}
                  </span>
                  <span className="msg-thread__meta">
                    {t.parent_name} · {t.child_name}
                    {t.rombel_name ? ` · ${t.rombel_name}` : ''} · kpd.{' '}
                    {t.addressee_name}
                  </span>
                  {t.last_message_body && (
                    <span className="msg-thread__preview">
                      {messagePreview(t.last_message_body)}
                    </span>
                  )}
                  <span className="msg-thread__time">
                    {formatDateTimeWib(t.last_message_at ?? t.created_at)}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
