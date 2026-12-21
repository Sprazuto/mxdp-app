import type { Metadata } from 'next'
import { CalendarDays } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client'
import { CalendarDataError, listCalendarAgenda } from '@/lib/calendar-data'
import { calendarDateKey, upcomingEvents } from '@/lib/calendar'
import { CalendarAgendaList } from '@/components/calendar-agenda-list'
import type { CalendarAgendaItem } from '@/types/calendar'

/* The agenda reads live from Supabase on every request — a staff edit shows
   up immediately, no revalidation window. RLS scopes the anon caller to
   is_public rows only; internal and rombel-internal entries never leave the
   database for this page. */
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Agenda Sekolah',
    description: `Kalender akademik dan agenda kegiatan ${site.name} — hari libur, kegiatan sekolah, dan jadwal penilaian.`,
  }
}

export default async function AgendaPage() {
  const site = await getSite()
  let items: CalendarAgendaItem[] | null = null
  if (isSupabaseConfigured()) {
    try {
      items = await listCalendarAgenda(createSupabaseServerClient())
    } catch (e) {
      if (!(e instanceof CalendarDataError)) throw e
      items = null
    }
  }
  const upcoming = items === null ? [] : upcomingEvents(items, calendarDateKey(new Date()))

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead">
          <span className="sc-label">Kalender Akademik</span>
          <h1 className="sc-display sc-display--lg">Agenda Sekolah</h1>
          <p className="sc-body">
            Jadwal libur, kegiatan, dan penilaian {site.name} — agenda yang
            sedang berlangsung ditandai, sisanya tampil urut dari yang
            terdekat.
          </p>
        </div>

        <section className="form-card" aria-labelledby="agenda-list-title">
          <h2 id="agenda-list-title" className="sr-only">
            Daftar agenda
          </h2>
          {items === null ? (
            <p className="form-note" role="status">
              Agenda belum bisa dimuat — muat ulang halaman ini atau coba lagi
              nanti.
            </p>
          ) : upcoming.length === 0 ? (
            <p className="form-note">
              <CalendarDays aria-hidden="true" /> Belum ada agenda mendatang —
              kalender diperbarui berkala oleh sekolah.
            </p>
          ) : (
            <CalendarAgendaList items={upcoming} />
          )}
        </section>
      </div>
    </main>
  )
}
