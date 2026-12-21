import type { Metadata } from 'next'
import { requireStaff } from '@/lib/staff/auth'
import {
  listAllRombels,
  staffDataClient,
} from '@/lib/staff/data'
import { CalendarDataError, listCalendarEvents } from '@/lib/calendar-data'
import { calendarDateKey, upcomingEvents } from '@/lib/calendar'
import { CalendarManager } from '@/components/staff/CalendarManager'
import { CalendarAgendaList } from '@/components/calendar-agenda-list'
import type { CalendarAgendaItem } from '@/types/calendar'

export const metadata: Metadata = { title: 'Agenda & Kalender — Portal Staf' }

export default async function StaffAgendaPage() {
  const identity = await requireStaff()
  const client = await staffDataClient(identity)

  /* Migration 20 might not be applied yet — degrade to an honest empty
     state instead of crashing the page (same contract as pengumuman). */
  let items: CalendarAgendaItem[] = []
  let rombels: { id: string; name: string }[] = []
  let failed = false
  try {
    const [events, rombelRows] = await Promise.all([
      listCalendarEvents(client),
      listAllRombels(client),
    ])
    items = events
    rombels = rombelRows.map((r) => ({ id: r.id, name: r.name }))
  } catch (e) {
    if (!(e instanceof CalendarDataError)) throw e
    failed = true
  }

  const upcoming = upcomingEvents(items, calendarDateKey(new Date()))

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Agenda &amp; Kalender Akademik</h1>
        <p>Kelola kalender sekolah — agenda publik tampil di situs, semuanya tampil di dasbor orang tua.</p>
      </div>
      {failed ? (
        <p className="mx-card adm-empty" role="alert">
          Kalender akademik belum bisa dimuat — skema mungkin belum
          diterapkan sepenuhnya.
        </p>
      ) : (
        <>
          <CalendarManager items={items} rombels={rombels} />

          <section className="mx-card adm-docs" aria-labelledby="stf-cal-upcoming">
            <h2 id="stf-cal-upcoming">Agenda mendatang</h2>
            <CalendarAgendaList
              items={upcoming}
              showInternal
              emptyNote="Belum ada agenda mendatang."
            />
          </section>
        </>
      )}
    </div>
  )
}
