import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { AlertCircle, LogOut, ShieldCheck } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { signOutParent } from '@/lib/parent/actions'
import { SubmitButton } from '@/components/submit-button'
import { listLinkedAttendance, listLinkedRegistrations } from '@/lib/parent/data'
import { listLinkedProgressReports } from '@/lib/parent/reports'
import { listVisibleActivities } from '@/lib/parent/activities'
import { CalendarDataError, listCalendarAgenda } from '@/lib/calendar-data'
import { calendarDateKey, calendarPhase, upcomingEvents } from '@/lib/calendar'
import { CalendarAgendaList } from '@/components/calendar-agenda-list'
import type { CalendarAgendaItem } from '@/types/calendar'
import {
  childDisplayName,
  registrationStatusCopy,
} from '@/lib/registration-documents'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from '@/lib/admin/format'
import type { LinkedAttendanceEntry, LinkedRegistration } from '@/types/parent'
import type { ParentProgressReport } from '@/types/report'
import {
  PROGRESS_ASPECT_LABELS,
} from '@/lib/staff/report-utils'
import { PROGRESS_REPORT_ASPECTS } from '@/types/report'
import type { ParentActivityView } from '@/types/activity'
import type { AttendanceStatus, RegistrationStatus } from '@/types/admin'

/* Per-request session verification is the authorization boundary — this page
   must never serve a prerendered/prerenderable shell. */
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Dasbor Orang Tua',
    description: `Pendaftaran PPDB yang tertaut ke akun Anda di ${site.name}.`,
    robots: 'noindex, nofollow',
  }
}

const STATUS_TONE: Record<RegistrationStatus, string> = {
  PENDING: 'mx-chip--peach',
  VERIFIED: 'mx-chip--sky',
  ACCEPTED: 'mx-chip--mint',
  REJECTED: 'mx-chip--pink',
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

const ATTENDANCE_TONE: Record<AttendanceStatus, string> = {
  HADIR: 'mx-chip--mint',
  SAKIT: 'mx-chip--peach',
  IZIN: 'mx-chip--sky',
  ALPA: 'mx-chip--pink',
}

/* Read-only attendance strip — parents never write here (no grant, no
   policy, no controls). `null` means the read failed or migration 09 is
   not applied yet; the strip then degrades to a muted note instead of
   hiding the failure. */
function AttendanceStrip({
  entries,
}: {
  entries: LinkedAttendanceEntry[] | null
}) {
  return (
    <section className="dasbor-att" aria-label="Kehadiran">
      <h3 className="dasbor-att__title">Kehadiran</h3>
      {entries === null ? (
        <p className="dasbor-att__empty">Data kehadiran belum bisa dimuat.</p>
      ) : entries.length === 0 ? (
        <p className="dasbor-att__empty">Belum ada catatan kehadiran.</p>
      ) : (
        <ul className="dasbor-att__list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span className="dasbor-att__date">
                {fmtDate(entry.attendance_date)} ·{' '}
                {ATTENDANCE_SESSION_LABELS[entry.session] ?? entry.session}
              </span>
              <span
                className={`mx-chip ${ATTENDANCE_TONE[entry.status] ?? 'mx-chip--lav'}`}
              >
                {ATTENDANCE_STATUS_LABELS[entry.status] ?? entry.status}
              </span>
              {entry.notes && (
                <span className="dasbor-att__notes">{entry.notes}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* Read-only progress-report strip — parents never write here; only
   PUBLISHED reports for their own linked children resolve under
   migration-16 RLS. `null` means the read failed or the migration is not
   applied yet; the strip degrades to a muted note like AttendanceStrip. */
function ReportStrip({
  reports,
}: {
  reports: ParentProgressReport[] | null
}) {
  return (
    <section className="dasbor-att dasbor-rep" aria-label="Laporan perkembangan">
      <h3 className="dasbor-att__title">Laporan Perkembangan</h3>
      {reports === null ? (
        <p className="dasbor-att__empty">Laporan belum bisa dimuat.</p>
      ) : reports.length === 0 ? (
        <p className="dasbor-att__empty">Belum ada laporan yang diterbitkan.</p>
      ) : (
        <div>
          {reports.map((report) => (
            <details key={report.id} className="dasbor-rep__item">
              <summary>
                <span className="mx-chip mx-chip--lav">{report.period}</span>
                {report.published_at && (
                  <span className="dasbor-rep__meta">
                    Terbit {fmtDate(report.published_at)}
                  </span>
                )}
              </summary>
              <div className="dasbor-rep__body">
                <dl>
                  {PROGRESS_REPORT_ASPECTS.filter(
                    (aspect) => report.aspects[aspect]
                  ).map((aspect) => (
                    <div key={aspect}>
                      <dt>{PROGRESS_ASPECT_LABELS[aspect]}</dt>
                      <dd>{report.aspects[aspect]}</dd>
                    </div>
                  ))}
                </dl>
                {report.notes && (
                  <p className="dasbor-att__notes">{report.notes}</p>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  )
}

function ActivityCard({ activity }: { activity: ParentActivityView }) {
  return (
    <article className="form-card act-card">
      <div className="act-card__head">
        <span className="mx-chip mx-chip--sky">{fmtDate(activity.activity_date)}</span>
        {activity.childNames.map((name) => (
          <span key={name} className="mx-chip mx-chip--lav">
            {name}
          </span>
        ))}
      </div>
      <h3 className="act-card__title">{activity.title}</h3>
      <p className="act-card__body">{activity.body}</p>
    </article>
  )
}

function RegistrationCard({
  registration,
  attendance,
  reports,
}: {
  registration: LinkedRegistration
  attendance: LinkedAttendanceEntry[] | null
  reports: ParentProgressReport[] | null
}) {
  const copy = registrationStatusCopy(registration.status)
  const tone = STATUS_TONE[registration.status] ?? 'mx-chip--lav'
  return (
    <article className="form-card dasbor-card">
      <div className="status-card__head">
        <span className={`mx-chip ${tone}`}>{copy.label}</span>
      </div>
      <p className="status-card__explain">{copy.explanation}</p>
      <dl className="status-facts">
        <div>
          <dt>Nomor Registrasi</dt>
          <dd>
            <span className="reg-no">{registration.registration_number}</span>
          </dd>
        </div>
        <div>
          <dt>Nama Anak</dt>
          <dd>
            {childDisplayName(
              registration.child_nickname,
              registration.child_full_name
            )}
          </dd>
        </div>
        <div>
          <dt>Program</dt>
          <dd>{registration.program_applied}</dd>
        </div>
        <div>
          <dt>Tanggal Daftar</dt>
          <dd>{fmtDate(registration.created_at)}</dd>
        </div>
      </dl>
      <AttendanceStrip entries={attendance} />
      <ReportStrip reports={reports} />
    </article>
  )
}

export default async function DasborPage() {
  // The real boundary: every render re-verifies the session before any
  // linked-registration read; the proxy is only an optimistic gate.
  const user = await requireParent()
  const site = await getSite()

  const supabase = await createSupabaseAuthClient()
  let registrations: LinkedRegistration[] | null = null
  try {
    // user.id comes from auth.getUser() — never from request input — and RLS
    // independently limits the rows to this account's explicit links.
    registrations = await listLinkedRegistrations(supabase, user.id)
  } catch (e) {
    console.error('[dasbor] linked registrations load failed:', e)
  }

  // Independent read: a missing migration 09 or a failed attendance query
  // must never blank the registration cards it sits under.
  let attendance: LinkedAttendanceEntry[] | null = null
  try {
    attendance = await listLinkedAttendance(supabase, user.id)
  } catch (e) {
    console.error('[dasbor] linked attendance load failed:', e)
  }

  const ATTENDANCE_PER_CARD = 10
  const attendanceByRegistration = new Map<string, LinkedAttendanceEntry[]>()
  for (const entry of attendance ?? []) {
    const list = attendanceByRegistration.get(entry.registration_id) ?? []
    if (list.length < ATTENDANCE_PER_CARD) {
      list.push(entry)
      attendanceByRegistration.set(entry.registration_id, list)
    }
  }

  /* Read-only progress-report feed — the same independent-read contract as
     attendance: a missing migration 16 or a failed query degrades to a
     muted note, never blanks the registration cards. */
  let reports: ParentProgressReport[] | null = null
  if (registrations !== null && registrations.length > 0) {
    try {
      reports = await listLinkedProgressReports(supabase, user.id)
    } catch (e) {
      console.error('[dasbor] progress reports load failed:', e)
    }
  }
  const reportsByRegistration = new Map<string, ParentProgressReport[]>()
  for (const report of reports ?? []) {
    const list = reportsByRegistration.get(report.registration_id) ?? []
    list.push(report)
    reportsByRegistration.set(report.registration_id, list)
  }

  /* Read-only activity feed: posts the school published for the parent's
     linked registrations. Only queried when links loaded — a failed link
     read shows the registration error state, not a phantom empty feed.
     Migration 10 not applied yet → the data layer returns an empty list. */
  let activities: ParentActivityView[] | null = null
  if (registrations !== null && registrations.length > 0) {
    try {
      activities = await listVisibleActivities(supabase, user.id)
    } catch (e) {
      console.error('[dasbor] activities load failed:', e)
    }
  }

  /* Agenda sekolah — independent read like attendance/reports: the
     calendar_agenda() RPC already scopes to this family's relevant set
     (public + school-wide + their children's rombel), so a failed query
     degrades to a muted note and never blanks the rest of the page. Runs
     even without linked registrations — school-wide agenda still matters. */
  let agenda: CalendarAgendaItem[] | null = null
  try {
    agenda = await listCalendarAgenda(supabase)
  } catch (e) {
    if (!(e instanceof CalendarDataError)) throw e
    console.error('[dasbor] agenda load failed:', e)
  }
  const todayKey = calendarDateKey(new Date())
  const agendaUpcoming = agenda === null ? [] : upcomingEvents(agenda, todayKey)
  const agendaPast =
    agenda === null
      ? []
      : agenda
          .filter((item) => calendarPhase(item, todayKey) === 'past')
          .sort((a, b) => b.start_date.localeCompare(a.start_date))

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead dasbor-lead">
          <div>
            <span className="sc-label">Dasbor Orang Tua</span>
            <h1 className="sc-display sc-display--lg">Pendaftaran Anda</h1>
            <p className="sc-body">
              Masuk sebagai <strong>{user.email}</strong> — hanya pendaftaran
              yang ditautkan sekolah ke akun ini yang tampil di sini.
            </p>
          </div>
          <div className="dasbor-lead__side">
            <Link href="/dasbor/tagihan" className="mx-btn mx-btn--ghost">
              Lihat Tagihan
            </Link>
            <form action={signOutParent} className="dasbor-lead__logout">
              <SubmitButton pendingLabel="Keluar…" className="mx-btn mx-btn--ghost">
                <LogOut aria-hidden="true" />
                Keluar
              </SubmitButton>
            </form>
          </div>
        </div>

        {registrations === null ? (
          <div className="form-state form-state--err" role="alert">
            <span className="form-state__icon">
              <AlertCircle aria-hidden="true" />
            </span>
            <h3>Data belum bisa dimuat</h3>
            <p>
              Terjadi kendala saat membaca pendaftaran Anda. Muat ulang halaman
              ini atau coba lagi nanti — tidak ada data yang ditampilkan tanpa
              verifikasi.
            </p>
          </div>
        ) : registrations.length === 0 ? (
          <div className="form-card parent-auth__card">
            <div className="form-state" role="status">
              <span className="form-state__icon">
                <ShieldCheck aria-hidden="true" />
              </span>
              <h3>Belum ada pendaftaran tertaut</h3>
              <p>
                Akun Anda aktif, tetapi belum ditautkan ke pendaftaran PPDB mana
                pun. Tautan dibuat oleh tim admisi {site.name} setelah
                pendaftaran Anda diverifikasi — akun tidak bisa menautkan diri
                sendiri.
              </p>
              <Link href="/pendaftaran/status" className="mx-link">
                Cek status tanpa akun (nomor registrasi + WhatsApp)
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="dasbor-grid">
              {registrations.map((registration) => (
                <RegistrationCard
                  key={registration.id}
                  registration={registration}
                  attendance={
                    attendance === null
                      ? null
                      : (attendanceByRegistration.get(registration.id) ?? [])
                  }
                  reports={
                    reports === null
                      ? null
                      : (reportsByRegistration.get(registration.id) ?? [])
                  }
                />
              ))}
            </div>

            <section
              className="dasbor-acts"
              aria-labelledby="dasbor-acts-title"
            >
              <h2 id="dasbor-acts-title" className="dasbor-acts__title">
                Aktivitas Harian
              </h2>
              {activities === null ? (
                <p className="form-note" role="status">
                  Aktivitas belum bisa dimuat — muat ulang halaman ini atau
                  coba lagi nanti.
                </p>
              ) : activities.length === 0 ? (
                <p className="form-note">
                  Belum ada aktivitas yang dibagikan sekolah untuk anak Anda.
                </p>
              ) : (
                <div className="dasbor-acts__grid">
                  {activities.map((activity) => (
                    <ActivityCard key={activity.id} activity={activity} />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        <section
          className="dasbor-acts"
          aria-labelledby="dasbor-agenda-title"
        >
          <h2 id="dasbor-agenda-title" className="dasbor-acts__title">
            Agenda Sekolah
          </h2>
          {agenda === null ? (
            <p className="form-note" role="status">
              Agenda belum bisa dimuat — muat ulang halaman ini atau coba
              lagi nanti.
            </p>
          ) : agendaUpcoming.length === 0 && agendaPast.length === 0 ? (
            <p className="form-note">Belum ada agenda yang dijadwalkan.</p>
          ) : (
            <>
              <CalendarAgendaList
                items={agendaUpcoming}
                showInternal
                emptyNote="Belum ada agenda mendatang."
              />
              {agendaPast.length > 0 && (
                <>
                  <h3 className="dasbor-acts__title dasbor-agenda__past">
                    Sudah lewat
                  </h3>
                  <CalendarAgendaList items={agendaPast} showInternal />
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}
