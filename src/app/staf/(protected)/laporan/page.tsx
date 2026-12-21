import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { ArrowRight, Users } from 'lucide-react'
import { requireStaff } from '@/lib/staff/auth'
import {
  countStudentsByRombel,
  listMyRombels,
  staffDataClient,
} from '@/lib/staff/data'
import {
  getRombelNameMap,
  getStaffNameMap,
  getStudentNameMap,
  listRecentReports,
} from '@/lib/staff/report-data'
import { PROGRESS_REPORT_STATUS_LABELS } from '@/lib/staff/report-utils'
import { formatDate } from '@/lib/admin/format'
import { StatusChip } from '@/components/admin/ui'

export const metadata: Metadata = { title: 'Laporan Perkembangan — Portal Staf' }

/* Guru lands on rombel cards (she writes inside her own classes); leaders
   land on the school-wide recent list — read-only observation. */
export default async function StaffReportsPage() {
  const identity = await requireStaff()
  const client = await staffDataClient(identity)

  if (identity.role === 'GURU' && identity.staff) {
    const [rombels, counts] = await Promise.all([
      listMyRombels(client, identity.staff.id),
      countStudentsByRombel(client),
    ])
    return (
      <div className="adm-list">
        <div className="adm-list__head">
          <h1>Laporan Perkembangan</h1>
          <p>Pilih rombel untuk menulis laporan per siswa.</p>
        </div>
        {rombels.length === 0 ? (
          <p className="mx-card adm-empty">
            Anda belum ditugaskan ke rombel mana pun — hubungi kepala sekolah
            atau admin.
          </p>
        ) : (
          <div className="stf-rombel-grid">
            {rombels.map((rombel) => (
              <section key={rombel.id} className="mx-card adm-dash__card">
                <div className="adm-dash__head">
                  <span className="adm-dash__icon">
                    <Users aria-hidden="true" />
                  </span>
                  <div>
                    <h2>{rombel.name}</h2>
                    <p>
                      {counts.get(rombel.id) ?? 0} siswa
                      {rombel.program ? ` · ${rombel.program}` : ''}
                      {rombel.academic_year ? ` · ${rombel.academic_year}` : ''}
                    </p>
                  </div>
                </div>
                <Link className="mx-link" href={`/staf/laporan/kelas/${rombel.id}`}>
                  Laporan siswa <ArrowRight aria-hidden="true" />
                </Link>
              </section>
            ))}
          </div>
        )}
      </div>
    )
  }

  /* Leaders (kepsek/admin): the school-wide report feed, read-only. */
  const reports = await listRecentReports(client).catch(() => [])
  const studentIds = [...new Set(reports.map((r) => r.registration_id))]
  const rombelIds = [
    ...new Set(reports.map((r) => r.rombel_id).filter((s): s is string => !!s)),
  ]
  const staffIds = [
    ...new Set(reports.map((r) => r.staff_id).filter((s): s is string => !!s)),
  ]
  const [studentNames, rombelNames, staffNames] = await Promise.all([
    getStudentNameMap(client, studentIds).catch(() => new Map<string, string>()),
    getRombelNameMap(client, rombelIds).catch(() => new Map<string, string>()),
    getStaffNameMap(client, staffIds).catch(() => new Map<string, string>()),
  ])

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Laporan Perkembangan</h1>
        <p>{reports.length} laporan terbaru — baca saja.</p>
      </div>
      {reports.length === 0 ? (
        <p className="mx-card adm-empty">Belum ada laporan perkembangan.</p>
      ) : (
        <div className="mx-card adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Periode</th>
                <th>Siswa</th>
                <th>Rombel</th>
                <th>Penulis</th>
                <th>Status</th>
                <th>Diterbitkan</th>
                <th aria-label="Aksi" />
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => (
                <tr key={report.id}>
                  <td>{report.period}</td>
                  <td>{studentNames.get(report.registration_id) ?? '—'}</td>
                  <td>
                    {report.rombel_id
                      ? (rombelNames.get(report.rombel_id) ?? '—')
                      : '—'}
                  </td>
                  <td>
                    {report.staff_id
                      ? (staffNames.get(report.staff_id) ?? '—')
                      : '—'}
                  </td>
                  <td>
                    <StatusChip
                      status={report.status}
                      label={PROGRESS_REPORT_STATUS_LABELS[report.status]}
                    />
                  </td>
                  <td>{report.published_at ? formatDate(report.published_at) : '—'}</td>
                  <td>
                    <Link className="mx-link" href={`/staf/laporan/${report.id}`}>
                      Buka <ArrowRight aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
