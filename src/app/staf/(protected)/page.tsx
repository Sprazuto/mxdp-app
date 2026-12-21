import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  GraduationCap,
  Megaphone,
  Pin,
  Users,
  Wallet,
} from 'lucide-react'
import { requireStaff } from '@/lib/staff/auth'
import {
  formatIdr,
  formatTimeWib,
  isLeaderRole,
  STAFF_ROLE_LABELS,
  todayWibIso,
} from '@/lib/staff/access'
import { formatDateTimeWib } from '@/lib/staff/announcements'
import {
  countStudentsByRombel,
  getDailyRecap,
  getOpsSummary,
  getSelfAttendance,
  listMyRombels,
  listVisibleAnnouncements,
  staffDataClient,
  StaffDataError,
} from '@/lib/staff/data'
import { StatusChip } from '@/components/admin/ui'

export const metadata: Metadata = { title: 'Beranda — Portal Staf' }

const STAFF_STATUS_LABELS: Record<string, string> = {
  HADIR: 'Hadir',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  CUTI: 'Cuti',
}

function formatDateId(iso: string): string {
  const d = new Date(`${iso}T00:00:00+07:00`)
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })
}

export default async function StaffDashboardPage() {
  const identity = await requireStaff()
  const client = await staffDataClient(identity)
  const today = todayWibIso()
  const leader = isLeaderRole(identity.role)

  /* One degraded notice for the whole dashboard — if migration 13 is only
     partially applied, cards fall back instead of crashing the page. */
  const safe = async <T,>(
    p: Promise<T>,
    fallback: T
  ): Promise<{ v: T; failed: boolean }> => {
    try {
      return { v: await p, failed: false }
    } catch (e) {
      if (!(e instanceof StaffDataError)) throw e
      return { v: fallback, failed: true }
    }
  }

  const self = identity.staff
    ? await safe(getSelfAttendance(client, identity.staff.id, today), null)
    : { v: null, failed: false }
  const rmb =
    identity.role === 'GURU' && identity.staff
      ? await safe(listMyRombels(client, identity.staff.id), [])
      : { v: [], failed: false }
  const sum = leader
    ? await safe(getOpsSummary(client), null)
    : { v: null, failed: false }
  const counts =
    rmb.v.length > 0
      ? await safe(countStudentsByRombel(client), new Map<string, number>())
      : { v: new Map<string, number>(), failed: false }
  const ann = await safe(listVisibleAnnouncements(client, leader), [])
  const recap = leader
    ? await safe(getDailyRecap(client, today), null)
    : { v: null, failed: false }

  const selfEntry = self.v
  const rombels = rmb.v
  const summary = sum.v
  const rombelCounts = counts.v
  const announcements = ann.v
  const dailyRecap = recap.v
  const loadError =
    self.failed || rmb.failed || sum.failed || counts.failed || ann.failed || recap.failed

  const name = identity.staff?.full_name ?? identity.user.email ?? 'Staf'

  return (
    <div className="adm-dash">
      <h1>Selamat datang, {name}</h1>
      <p className="stf-sub">
        {STAFF_ROLE_LABELS[identity.role]} · {formatDateId(today)}
      </p>

      {loadError && (
        <p className="mx-card adm-empty" role="alert">
          Sebagian data belum bisa dimuat — skema portal staf mungkin belum
          diterapkan sepenuhnya.
        </p>
      )}

      <div className="adm-dash__grid stf-grid">
        <section className="mx-card adm-dash__card" aria-labelledby="stf-ann">
          <div className="adm-dash__head">
            <span className="adm-dash__icon">
              <Megaphone aria-hidden="true" />
            </span>
            <div>
              <h2 id="stf-ann">Pengumuman</h2>
              <p>Informasi resmi untuk seluruh staf.</p>
            </div>
            <strong className="adm-dash__total">{announcements.length}</strong>
          </div>
          {announcements.length === 0 ? (
            <p className="adm-empty">Belum ada pengumuman aktif.</p>
          ) : (
            <ul className="adm-dash__statuses stf-ann__peek">
              {announcements.slice(0, 3).map((a) => (
                <li key={a.id}>
                  <span>
                    {a.pinned && <Pin className="stf-board__pin" aria-label="Disematkan" />}
                    {a.title}
                  </span>
                  <span>{formatDateTimeWib(a.published_at)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link className="mx-link" href="/staf/pengumuman">
            Buka papan pengumuman <ArrowRight aria-hidden="true" />
          </Link>
        </section>

        {identity.staff && (
          <section className="mx-card adm-dash__card" aria-labelledby="stf-self">
            <div className="adm-dash__head">
              <span className="adm-dash__icon">
                <Clock aria-hidden="true" />
              </span>
              <div>
                <h2 id="stf-self">Absensi saya hari ini</h2>
                <p>
                  {selfEntry?.check_in_at
                    ? `Masuk ${formatTimeWib(selfEntry.check_in_at)}${
                        selfEntry.check_out_at
                          ? ` · Pulang ${formatTimeWib(selfEntry.check_out_at)}`
                          : ' · Belum absen pulang'
                      }`
                    : selfEntry
                      ? 'Tercatat tidak masuk hari ini'
                      : 'Belum ada catatan hari ini'}
                </p>
              </div>
              {selfEntry && (
                <StatusChip
                  status={selfEntry.status}
                  label={STAFF_STATUS_LABELS[selfEntry.status] ?? selfEntry.status}
                />
              )}
            </div>
            <Link className="mx-link" href="/staf/absen">
              Buka absensi saya <ArrowRight aria-hidden="true" />
            </Link>
          </section>
        )}

        {rombels.map((rombel) => {
          const total = rombelCounts.get(rombel.id) ?? 0
          return (
            <section
              key={rombel.id}
              className="mx-card adm-dash__card"
              aria-labelledby={`stf-r-${rombel.id}`}
            >
              <div className="adm-dash__head">
                <span className="adm-dash__icon">
                  <Users aria-hidden="true" />
                </span>
                <div>
                  <h2 id={`stf-r-${rombel.id}`}>{rombel.name}</h2>
                  <p>
                    {total} siswa{rombel.program ? ` · ${rombel.program}` : ''}
                  </p>
                </div>
                <strong className="adm-dash__total">{total}</strong>
              </div>
              <Link className="mx-link" href={`/staf/kelas/${rombel.id}`}>
                Absen kelas <ArrowRight aria-hidden="true" />
              </Link>
            </section>
          )
        })}

        {identity.role === 'GURU' && rombels.length === 0 && !loadError && (
          <p className="mx-card adm-empty">
            Anda belum ditugaskan ke rombel mana pun — hubungi kepala sekolah
            atau admin.
          </p>
        )}

        {leader && dailyRecap && (
          <section className="mx-card adm-dash__card" aria-labelledby="stf-recap-today">
            <div className="adm-dash__head">
              <span className="adm-dash__icon">
                <ClipboardCheck aria-hidden="true" />
              </span>
              <div>
                <h2 id="stf-recap-today">Rekap hari ini</h2>
                <p>Kehadiran staf dan siswa hari ini.</p>
              </div>
            </div>
            <ul className="adm-dash__statuses">
              <li>
                <span>Staf · Hadir</span>
                <span>
                  {dailyRecap.staffByStatus.HADIR}/{dailyRecap.staffTotal}
                </span>
              </li>
              <li>
                <span>Staf · Sakit / Izin</span>
                <span>
                  {dailyRecap.staffByStatus.SAKIT} / {dailyRecap.staffByStatus.IZIN}
                </span>
              </li>
              <li>
                <span>Staf · Belum absen</span>
                <span>{dailyRecap.staffUnrecorded}</span>
              </li>
              <li>
                <span>Siswa · Hadir</span>
                <span>
                  {dailyRecap.studentByStatus.HADIR}/{dailyRecap.studentTotal}
                </span>
              </li>
              <li>
                <span>Siswa · Sakit / Izin / Alpa</span>
                <span>
                  {dailyRecap.studentByStatus.SAKIT} / {dailyRecap.studentByStatus.IZIN} /{' '}
                  {dailyRecap.studentByStatus.ALPA}
                </span>
              </li>
              <li>
                <span>Siswa · Belum diabsen</span>
                <span>{dailyRecap.studentUnrecorded}</span>
              </li>
            </ul>
            <Link className="mx-link" href="/staf/rekap">
              Rekap lengkap <ArrowRight aria-hidden="true" />
            </Link>
          </section>
        )}

        {leader && summary && (
          <>
            <section className="mx-card adm-dash__card" aria-labelledby="stf-students">
              <div className="adm-dash__head">
                <span className="adm-dash__icon">
                  <GraduationCap aria-hidden="true" />
                </span>
                <div>
                  <h2 id="stf-students">Siswa</h2>
                  <p>Siswa diterima dan penempatan rombel.</p>
                </div>
                <strong className="adm-dash__total">{summary.students_accepted}</strong>
              </div>
              <ul className="adm-dash__statuses">
                <li>
                  <span>Terisi rombel</span>
                  <span>{summary.students_assigned_rombel}</span>
                </li>
                <li>
                  <span>Pendaftar menunggu</span>
                  <span>{summary.registrations_pending}</span>
                </li>
                <li>
                  <span>Terverifikasi</span>
                  <span>{summary.registrations_verified}</span>
                </li>
              </ul>
              <Link className="mx-link" href="/staf/siswa">
                Daftar siswa <ArrowRight aria-hidden="true" />
              </Link>
            </section>

            <section className="mx-card adm-dash__card" aria-labelledby="stf-ops">
              <div className="adm-dash__head">
                <span className="adm-dash__icon">
                  <ClipboardList aria-hidden="true" />
                </span>
                <div>
                  <h2 id="stf-ops">Operasional</h2>
                  <p>Lead, kehadiran staf, dan tagihan berjalan.</p>
                </div>
              </div>
              <ul className="adm-dash__statuses">
                <li>
                  <span>Staf aktif</span>
                  <span>{summary.staff_active}</span>
                </li>
                <li>
                  <span>Staf hadir hari ini</span>
                  <span>{summary.staff_present_today}</span>
                </li>
                <li>
                  <span>Inquiry baru</span>
                  <span>{summary.inquiries_new}</span>
                </li>
                <li>
                  <span>Inquiry terbuka</span>
                  <span>{summary.inquiries_open}</span>
                </li>
              </ul>
              <Link className="mx-link" href="/staf/rekap">
                Rekap kehadiran <ArrowRight aria-hidden="true" />
              </Link>
            </section>

            <section className="mx-card adm-dash__card" aria-labelledby="stf-billing">
              <div className="adm-dash__head">
                <span className="adm-dash__icon">
                  <Wallet aria-hidden="true" />
                </span>
                <div>
                  <h2 id="stf-billing">Tagihan</h2>
                  <p>Ringkasan invoice terkirim dan terbayar.</p>
                </div>
              </div>
              <ul className="adm-dash__statuses">
                <li>
                  <span>Invoice terkirim</span>
                  <span>{summary.invoices_sent}</span>
                </li>
                <li>
                  <span>Invoice lunas</span>
                  <span>{summary.invoices_paid}</span>
                </li>
                <li>
                  <span>Outstanding</span>
                  <span>{formatIdr(summary.invoices_outstanding_idr)}</span>
                </li>
              </ul>
            </section>
          </>
        )}
      </div>
    </div>
  )
}
