import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff/auth'
import { isUuid } from '@/lib/admin/access'
import { formatDate } from '@/lib/admin/format'
import { getRombel, getStudent, staffDataClient } from '@/lib/staff/data'
import {
  getReport,
  getStaffNameMap,
} from '@/lib/staff/report-data'
import {
  periodSuggestions,
  PROGRESS_ASPECT_LABELS,
  PROGRESS_REPORT_STATUS_LABELS,
} from '@/lib/staff/report-utils'
import { childDisplayName } from '@/lib/registration-documents'
import { BackLink, StatusChip } from '@/components/admin/ui'
import { ProgressReportEditor } from '@/components/staff/ProgressReportEditor'
import { PROGRESS_REPORT_ASPECTS } from '@/types/report'

export const metadata: Metadata = { title: 'Laporan Perkembangan — Portal Staf' }

/* Report detail: the authoring guru (and peers on her rombel) get the
   editor; leaders get a read-only view. The row must resolve under RLS —
   an out-of-scope report 404s instead of leaking that it exists. */
export default async function ReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const identity = await requireStaff()
  const { id } = await params
  if (!isUuid(id)) notFound()

  const client = await staffDataClient(identity)
  const report = await getReport(client, id)
  if (!report) notFound()

  const [student, rombel, staffNames] = await Promise.all([
    getStudent(client, report.registration_id).catch(() => null),
    report.rombel_id ? getRombel(client, report.rombel_id).catch(() => null) : null,
    report.staff_id
      ? getStaffNameMap(client, [report.staff_id]).catch(() => new Map<string, string>())
      : new Map<string, string>(),
  ])
  const studentName = student
    ? childDisplayName(student.child_nickname, student.child_full_name)
    : '—'
  const authorName = report.staff_id ? staffNames.get(report.staff_id) : undefined
  const isGuru = identity.role === 'GURU' && !!identity.staff
  const backHref = isGuru && report.rombel_id
    ? `/staf/laporan/kelas/${report.rombel_id}`
    : '/staf/laporan'

  return (
    <div className="adm-detail">
      <BackLink href={backHref}>Laporan Perkembangan</BackLink>
      <h1>Laporan {studentName}</h1>
      <p className="stf-sub">
        {report.period}
        {rombel ? ` · ${rombel.name}` : ''}
        {authorName ? ` · ${authorName}` : ''}
      </p>

      {isGuru ? (
        <ProgressReportEditor
          report={report}
          periodSuggestions={periodSuggestions(rombel?.academic_year)}
        />
      ) : (
        <section className="mx-card adm-docs" aria-labelledby="stf-report-view">
          <div className="stf-report__head">
            <h2 id="stf-report-view">Isi laporan</h2>
            <StatusChip
              status={report.status}
              label={PROGRESS_REPORT_STATUS_LABELS[report.status]}
            />
          </div>
          <dl className="stf-profile stf-report__view">
            {PROGRESS_REPORT_ASPECTS.filter((a) => report.aspects[a]).map((aspect) => (
              <div key={aspect}>
                <dt>{PROGRESS_ASPECT_LABELS[aspect]}</dt>
                <dd>{report.aspects[aspect]}</dd>
              </div>
            ))}
            {report.notes && (
              <div>
                <dt>Catatan</dt>
                <dd>{report.notes}</dd>
              </div>
            )}
            <div>
              <dt>Diterbitkan</dt>
              <dd>{report.published_at ? formatDate(report.published_at) : 'Belum diterbitkan'}</dd>
            </div>
          </dl>
          {student && (
            <Link className="mx-link" href={`/staf/siswa/${student.id}`}>
              Profil siswa
            </Link>
          )}
        </section>
      )}
    </div>
  )
}
