import type { Metadata } from 'next'
import { requireStaffRole } from '@/lib/staff/auth'
import { formatTimeWib, STAFF_LEADER_ROLES, todayWibIso } from '@/lib/staff/access'
import { firstParam } from '@/lib/admin/access'
import { isAttendanceDate } from '@/lib/admin/attendance'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
  formatDate,
} from '@/lib/admin/format'
import {
  countStudentsByRombel,
  listAllRombels,
  listAttendanceForDate,
  listStaffAttendanceForDate,
  listStaffDirectory,
  listStudentRombelMap,
  staffDataClient,
} from '@/lib/staff/data'
import { RekapControls } from '@/components/staff/StaffControls'
import { ReportDownload } from '@/components/report-download'
import { monthToDateRange } from '@/lib/export/core'
import { StatusChip } from '@/components/admin/ui'
import {
  ATTENDANCE_SESSIONS,
  ATTENDANCE_STATUSES,
  type AttendanceSession,
} from '@/types/admin'

export const metadata: Metadata = { title: 'Rekap — Portal Staf' }

const STAFF_STATUS_LABELS: Record<string, string> = {
  HADIR: 'Hadir',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  CUTI: 'Cuti',
}

export default async function StaffRekapPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const identity = await requireStaffRole(STAFF_LEADER_ROLES)
  const sp = await searchParams
  const date = isAttendanceDate(firstParam(sp.date)) ? firstParam(sp.date) : todayWibIso()
  const rawSession = firstParam(sp.session)
  const session = (ATTENDANCE_SESSIONS as readonly string[]).includes(rawSession)
    ? (rawSession as AttendanceSession)
    : 'PAGI'

  const client = await staffDataClient(identity)
  const [staff, staffEntries, rombels, rombelMap, dayEntries] = await Promise.all([
    listStaffDirectory(client),
    listStaffAttendanceForDate(client, date),
    listAllRombels(client),
    listStudentRombelMap(client),
    listAttendanceForDate(client, date, session),
  ])
  const totals = await countStudentsByRombel(client)

  const staffEntryBy = new Map(staffEntries.map((e) => [e.staff_id, e]))

  /* Per-rombel status tallies for the chosen date+session. */
  const recap = rombels.map((rombel) => {
    const byStatus: Record<string, number> = {}
    let recorded = 0
    for (const e of dayEntries) {
      if (rombelMap.get(e.registration_id) !== rombel.id) continue
      recorded += 1
      byStatus[e.status] = (byStatus[e.status] ?? 0) + 1
    }
    return { rombel, total: totals.get(rombel.id) ?? 0, recorded, byStatus }
  })

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Rekap Kehadiran</h1>
        <p>
          {formatDate(date)} · Sesi {ATTENDANCE_SESSION_LABELS[session]}
        </p>
      </div>

      <RekapControls date={date} session={session} />

      <ReportDownload
        title="Unduh Rekap"
        defaultFrom={monthToDateRange(todayWibIso()).from}
        defaultTo={todayWibIso()}
        rombelOptions={rombels.map((r) => ({ value: r.id, label: r.name }))}
        reports={[
          {
            id: 'absensi-siswa',
            label: 'Absensi siswa per rombel',
            path: '/staf/export/absensi-siswa',
            usesRombel: true,
            usesSession: true,
          },
          {
            id: 'absensi-staf',
            label: 'Absensi staf',
            path: '/staf/export/absensi-staf',
          },
          {
            id: 'keuangan',
            label: 'Keuangan (invoice & pembayaran)',
            path: '/staf/export/keuangan',
          },
        ]}
      />

      <section className="mx-card adm-docs" aria-labelledby="stf-recap-rombel">
        <h2 id="stf-recap-rombel">Per rombel</h2>
        <div className="adm-tablewrap stf-nopad">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Rombel</th>
                <th scope="col">Siswa</th>
                <th scope="col">Tercatat</th>
                {ATTENDANCE_STATUSES.map((s) => (
                  <th scope="col" key={s}>
                    {ATTENDANCE_STATUS_LABELS[s]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recap.map(({ rombel, total, recorded, byStatus }) => (
                <tr key={rombel.id}>
                  <td data-label="Rombel">{rombel.name}</td>
                  <td data-label="Siswa">{total}</td>
                  <td data-label="Tercatat">{recorded}</td>
                  {ATTENDANCE_STATUSES.map((s) => (
                    <td data-label={ATTENDANCE_STATUS_LABELS[s]} key={s}>
                      {byStatus[s] ?? 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mx-card adm-docs" aria-labelledby="stf-recap-staff">
        <h2 id="stf-recap-staff">Kehadiran staf</h2>
        {staff.length === 0 ? (
          <p className="adm-docs__empty">Belum ada staf terdaftar.</p>
        ) : (
          <div className="adm-tablewrap stf-nopad">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Peran</th>
                  <th scope="col">Status</th>
                  <th scope="col">Masuk</th>
                  <th scope="col">Pulang</th>
                  <th scope="col">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => {
                  const entry = staffEntryBy.get(member.id)
                  return (
                    <tr key={member.id}>
                      <td data-label="Nama">{member.full_name}</td>
                      <td data-label="Peran">{member.position ?? member.role}</td>
                      <td data-label="Status">
                        {entry ? (
                          <StatusChip
                            status={entry.status}
                            label={STAFF_STATUS_LABELS[entry.status] ?? entry.status}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label="Masuk">{formatTimeWib(entry?.check_in_at)}</td>
                      <td data-label="Pulang">{formatTimeWib(entry?.check_out_at)}</td>
                      <td data-label="Catatan">{entry?.notes ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
