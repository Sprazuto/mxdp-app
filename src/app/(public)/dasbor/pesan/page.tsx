import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { ArrowLeft, MessageSquarePlus } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import {
  listParentRecipients,
  listParentThreads,
  MessagingDataError,
} from '@/lib/messaging/data'
import { messagePreview, unreadBadgeLabel } from '@/lib/messaging/core'
import { formatDateTimeWib } from '@/lib/staff/announcements'
import type { ParentThreadItem } from '@/types/message'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Pesan — Dasbor Orang Tua',
    description: `Percakapan Anda dengan guru dan staf ${site.name}.`,
    robots: 'noindex, nofollow',
  }
}

export default async function PesanPage() {
  // The real boundary: every render re-verifies the session before any
  // messaging read; the proxy is only an optimistic gate.
  await requireParent()
  const supabase = await createSupabaseAuthClient()

  /* Independent reads — a missing migration 22 or a failed RPC degrades to
     an honest note, never a crashed page. */
  let threads: ParentThreadItem[] | null = null
  try {
    threads = await listParentThreads(supabase)
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[pesan] thread list load failed:', e.message)
  }
  let canCompose = false
  try {
    canCompose = (await listParentRecipients(supabase)).length > 0
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[pesan] recipients load failed:', e)
  }

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead dasbor-lead">
          <div>
            <span className="sc-label">Dasbor Orang Tua</span>
            <h1 className="sc-display sc-display--lg">Pesan</h1>
            <p className="sc-body">
              Percakapan antara Anda dan guru kelas atau admin sekolah tentang
              anak Anda.
            </p>
          </div>
          <div className="dasbor-lead__side">
            {canCompose && (
              <Link href="/dasbor/pesan/baru" className="mx-btn mx-btn--primary">
                <MessageSquarePlus aria-hidden="true" /> Pesan Baru
              </Link>
            )}
            <Link href="/dasbor" className="mx-btn mx-btn--ghost">
              <ArrowLeft aria-hidden="true" /> Dasbor
            </Link>
          </div>
        </div>

        {threads === null ? (
          <div className="form-state form-state--err" role="alert">
            <h3>Pesan belum bisa dimuat</h3>
            <p>
              Terjadi kendala saat membaca percakapan Anda — muat ulang
              halaman ini atau coba lagi nanti.
            </p>
          </div>
        ) : threads.length === 0 ? (
          <div className="form-card parent-auth__card">
            <div className="form-state" role="status">
              <h3>Belum ada percakapan</h3>
              <p>
                Mulai percakapan baru untuk menghubungi guru kelas anak Anda
                atau admin sekolah.
              </p>
            </div>
          </div>
        ) : (
          <ul className="msg-thread-list">
            {threads.map((t) => {
              const unread = unreadBadgeLabel(t.unread_count)
              return (
                <li key={t.id}>
                  <Link href={`/dasbor/pesan/${t.id}`} className="msg-thread">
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
                      {t.counterpart_name} · {t.child_name}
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
    </main>
  )
}
