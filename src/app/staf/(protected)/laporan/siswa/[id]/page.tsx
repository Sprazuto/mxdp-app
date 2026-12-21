import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { requireStaffRole } from '@/lib/staff/auth'
import { isUuid } from '@/lib/admin/access'
import { formatDate } from '@/lib/admin/format'
import {
  getRombel,
  getStudent,
  staffDataClient,
} from '@/lib/staff/data'
import { listReportsForStudent } from '@/lib/staff/report-data'
import {
  periodSuggestions,
  PROGRESS_REPORT_STATUS_LABELS,
} from '@/lib/staff/report-utils'
import { childDisplayName } from '@/lib/registration-documents'
import { BackLink, StatusChip } from '@/components/admin/ui'
import { ProgressReportEditor } from '@/components/staff/ProgressReportEditor'

export const metadata: Metadata = { title: 'Laporan Siswa — Portal Staf' }

/* Guru's per-student report list plus the new-report form. The student must
   resolve under RLS (her rombel) — an out-of-scope id 404s. */
export default async function StudentReportsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const identity = await requireStaffRole(['GURU'])
  const { id } = await params
  if (!isUuid(id)) notFound()

  const client = await staffDataClient(identity)
  const student = await getStudent(client, id)
  if (!student || !student.rombel_id) notFound()

  const [rombel, reports] = await Promise.all([
    getRombel(client, student.rombel_id),
    listReportsForStudent(client, student.id),
  ])
  const name = childDisplayName(student.child_nickname, student.child_full_name)

  return (
    <div className="adm-detail">
      <BackLink href={`/staf/laporan/kelas/${student.rombel_id}`}>
        Laporan {rombel?.name ?? 'Kelas'}
      </BackLink>
      <h1>Laporan {name}</h1>

      <section className="mx-card adm-docs" aria-labelledby="stf-report-list">
        <h2 id="stf-report-list">Riwayat laporan</h2>
        {reports.length === 0 ? (
          <p className="adm-docs__empty">Belum ada laporan untuk {name}.</p>
        ) : (
          <div className="adm-tablewrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Periode</th>
                  <th>Status</th>
                  <th>Diterbitkan</th>
                  <th>Diubah</th>
                  <th aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report.id}>
                    <td>{report.period}</td>
                    <td>
                      <StatusChip
                        status={report.status}
                        label={PROGRESS_REPORT_STATUS_LABELS[report.status]}
                      />
                    </td>
                    <td>{report.published_at ? formatDate(report.published_at) : '—'}</td>
                    <td>{formatDate(report.updated_at)}</td>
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
      </section>

      <ProgressReportEditor
        registrationId={student.id}
        periodSuggestions={periodSuggestions(rombel?.academic_year)}
      />
    </div>
  )
}
