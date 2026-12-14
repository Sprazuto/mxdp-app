import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertCircle, LogOut, ShieldCheck } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { signOutParent } from '@/lib/parent/actions'
import { listLinkedAttendance, listLinkedRegistrations } from '@/lib/parent/data'
import {
  childDisplayName,
  registrationStatusCopy,
} from '@/lib/registration-documents'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from '@/lib/admin/format'
import type { LinkedAttendanceEntry, LinkedRegistration } from '@/types/parent'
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

function RegistrationCard({
  registration,
  attendance,
}: {
  registration: LinkedRegistration
  attendance: LinkedAttendanceEntry[] | null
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
              <button type="submit" className="mx-btn mx-btn--ghost">
                <LogOut aria-hidden="true" />
                Keluar
              </button>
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
              />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
