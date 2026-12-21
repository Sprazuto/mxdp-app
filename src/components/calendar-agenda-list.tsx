import './calendar-agenda.css'
import { CalendarDays, Users } from 'lucide-react'
import type { CalendarAgendaItem } from '@/types/calendar'
import { CALENDAR_EVENT_KIND_LABELS } from '@/types/calendar'
import {
  audienceLabel,
  CALENDAR_KIND_TONE,
  calendarDateKey,
  calendarPhase,
  formatEventDateRange,
} from '@/lib/calendar'

/* Shared read-only agenda list — the same pastel card feed renders on the
   public /agenda page, the parent dashboard, and /staf/agenda. Server
   component: no client JS ships for it. `todayKey` is injected by the
   caller so SSR and tests share one clock source. */
export function CalendarAgendaList({
  items,
  todayKey,
  emptyNote = 'Belum ada agenda yang dijadwalkan.',
  showInternal = false,
}: {
  items: CalendarAgendaItem[]
  todayKey?: string
  emptyNote?: string
  /* Staff/parent surfaces set this so internal (is_public=false) entries get
     a visible marker; the public page leaves it off — anon never sees those
     rows anyway. */
  showInternal?: boolean
}) {
  const today = todayKey ?? calendarDateKey(new Date())
  if (items.length === 0) {
    return <p className="agenda-list__empty">{emptyNote}</p>
  }
  return (
    <ul className="agenda-list">
      {items.map((item) => {
        const phase = calendarPhase(item, today)
        return (
          <li key={item.id} className="agenda-item" data-kind={item.kind.toLowerCase()}>
            <div className="agenda-item__date" aria-hidden="true">
              <CalendarDays />
              <span>{formatEventDateRange(item.start_date, item.end_date)}</span>
            </div>
            <div className="agenda-item__body">
              <div className="agenda-item__chips">
                <span className={`mx-chip ${CALENDAR_KIND_TONE[item.kind]}`}>
                  {CALENDAR_EVENT_KIND_LABELS[item.kind]}
                </span>
                {phase === 'ongoing' && (
                  <span className="mx-chip mx-chip--lav">Berlangsung</span>
                )}
                {showInternal && !item.is_public && (
                  <span className="mx-chip mx-chip--peach">Internal</span>
                )}
              </div>
              <h3 className="agenda-item__title">{item.title}</h3>
              {item.description ? (
                <p className="agenda-item__desc">{item.description}</p>
              ) : null}
              <p className="agenda-item__scope">
                <Users aria-hidden="true" />
                {audienceLabel(item)}
              </p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
