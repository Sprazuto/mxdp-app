import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { requireStaffRole } from '@/lib/staff/auth'
import { isUuid } from '@/lib/admin/access'
import {
  getRombel,
  listRombelStudents,
  staffDataClient,
} from '@/lib/staff/data'
import { listReportsForStudents } from '@/lib/staff/report-data'
import { PROGRESS_REPORT_STATUS_LABELS } from '@/lib/staff/report-utils'
import { childDisplayName } from '@/lib/registration-documents'
import { BackLink, StatusChip } from '@/components/admin/ui'
import type { ProgressReport } from '@/types/report'

export const metadata: Metadata = { title: 'Laporan Kelas — Portal Staf' }

function latestReport(reports: ProgressReport[] | undefined): ProgressReport | null {
  return reports?.[0] ?? null
}

/* Guru's per-rombel report roster: every student, her latest report status,
   and a link into the student's report list/editor. RLS scopes both reads —
   an out-of-scope rombel id simply resolves nothing and 404s. */
export default async function ClassReportsPage({
  params,
}: {
  params: Promise<{ rombelId: string }>
}) {
  const identity = await requireStaffRole(['GURU'])
  const { rombelId } = await params
  if (!isUuid(rombelId)) notFound()

  const client = await staffDataClient(identity)
  const rombel = await getRombel(client, rombelId)
  if (!rombel) notFound()

  const students = await listRombelStudents(client, rombelId)
  const byStudent = await listReportsForStudents(
    client,
    students.map((s) => s.id)
  )

  return (
    <div className="adm-detail">
      <BackLink href="/staf/laporan">Laporan Perkembangan</BackLink>
      <h1>Laporan {rombel.name}</h1>
      {students.length === 0 ? (
        <p className="mx-card adm-empty">Belum ada siswa di rombel ini.</p>
      ) : (
        <div className="mx-card adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Siswa</th>
                <th>Laporan terbaru</th>
                <th>Jumlah</th>
                <th aria-label="Aksi" />
              </tr>
            </thead>
            <tbody>
              {students.map((student) => {
                const reports = byStudent.get(student.id)
                const latest = latestReport(reports)
                return (
                  <tr key={student.id}>
                    <td>
                      {childDisplayName(student.child_nickname, student.child_full_name)}
                    </td>
                    <td>
                      {latest ? (
                        <>
                          {latest.period}{' '}
                          <StatusChip
                            status={latest.status}
                            label={PROGRESS_REPORT_STATUS_LABELS[latest.status]}
                          />
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{reports?.length ?? 0}</td>
                    <td>
                      <Link className="mx-link" href={`/staf/laporan/siswa/${student.id}`}>
                        Kelola <ArrowRight aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
