import { Pin } from 'lucide-react'
import { formatDateTimeWib } from '@/lib/staff/announcements'
import type { StaffAnnouncementFeedItem } from '@/types/staff'

/* Presentational board — pinned items first (already sorted by the data
   layer). Server component: no hooks, safe inside any RSC page. */
export function AnnouncementBoard({ items }: { items: StaffAnnouncementFeedItem[] }) {
  if (items.length === 0) {
    return <p className="adm-docs__empty">Belum ada pengumuman.</p>
  }
  return (
    <ul className="stf-board">
      {items.map((a) => (
        <li key={a.id}>
          <article className="mx-card stf-board__item">
            <header className="stf-board__head">
              <h3>
                {a.pinned && <Pin className="stf-board__pin" aria-label="Disematkan" />}
                {a.title}
              </h3>
              <p className="stf-board__meta">
                {a.author_name ?? 'Admin'} · {formatDateTimeWib(a.published_at)}
                {a.expires_at ? ` · s.d. ${formatDateTimeWib(a.expires_at)}` : ''}
              </p>
            </header>
            <p className="stf-board__body">{a.body}</p>
          </article>
        </li>
      ))}
    </ul>
  )
}
