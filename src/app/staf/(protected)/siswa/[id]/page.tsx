import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireStaffRole } from '@/lib/staff/auth'
import { STAFF_LEADER_ROLES } from '@/lib/staff/access'
import { isUuid } from '@/lib/admin/access'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
  formatDate,
} from '@/lib/admin/format'
import {
  getRombel,
  getStudent,
  listStudentAttendance,
  staffDataClient,
} from '@/lib/staff/data'
import { getSite } from '@/lib/site-server'
import { getActiveClaimCode, toClaimCodeGrantView } from '@/lib/claim-codes'
import { staffClaimCodeAction } from '@/lib/staff/claim-code-actions'
import { BackLink, StatusChip } from '@/components/admin/ui'
import { ClaimCodePanel } from '@/components/admin/ClaimCodePanel'
import type { AttendanceSession, AttendanceStatus } from '@/types/admin'

export const metadata: Metadata = { title: 'Profil Siswa — Portal Staf' }

export default async function StaffStudentPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const identity = await requireStaffRole(STAFF_LEADER_ROLES)
  const { id } = await params
  if (!isUuid(id)) notFound()

  const client = await staffDataClient(identity)
  const student = await getStudent(client, id)
  if (!student) notFound()

  const [rombel, attendance] = await Promise.all([
    student.rombel_id ? getRombel(client, student.rombel_id) : null,
    listStudentAttendance(client, id),
  ])
  // Claim-code read runs under the caller's identity (staff leader →
  // authenticated RPC gate; admin-fallback → service role). Pre-migration-19
  // it degrades to the panel's unavailable note instead of a page error.
  const site = await getSite()
  const activeClaimCode = await getActiveClaimCode(client, id)
    .then((code) =>
      code ? toClaimCodeGrantView(site.fullName, student.parent_phone, code) : null
    )
    .catch((e) => {
      console.warn('[staf] claim code unavailable (migration 19?):', e)
      return undefined
    })

  return (
    <div className="adm-detail">
      <BackLink href="/staf/siswa">Daftar Siswa</BackLink>
      <h1>{student.child_full_name}</h1>
      <section className="mx-card adm-docs" aria-labelledby="stf-profile">
        <h2 id="stf-profile">Profil ringkas</h2>
        <dl className="stf-profile">
          <div>
            <dt>No. registrasi</dt>
            <dd className="adm-mono">{student.registration_number}</dd>
          </div>
          <div>
            <dt>Nama panggilan</dt>
            <dd>{student.child_nickname ?? '—'}</dd>
          </div>
          <div>
            <dt>Tanggal lahir</dt>
            <dd>{formatDate(student.child_dob)}</dd>
          </div>
          <div>
            <dt>Jenis kelamin</dt>
            <dd>{student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</dd>
          </div>
          <div>
            <dt>Program</dt>
            <dd>{student.program_applied}</dd>
          </div>
          <div>
            <dt>Rombel</dt>
            <dd>{rombel?.name ?? 'Belum ditempatkan'}</dd>
          </div>
          <div>
            <dt>Orang tua</dt>
            <dd>{student.parent_name}</dd>
          </div>
        </dl>
      </section>

      <section className="mx-card adm-docs adm-att" aria-labelledby="stf-studatt">
        <h2 id="stf-studatt">Kehadiran terakhir</h2>
        {attendance.length === 0 ? (
          <p className="adm-docs__empty">Belum ada catatan kehadiran.</p>
        ) : (
          <ul className="adm-att__list">
            {attendance.map((entry) => (
              <li key={entry.id}>
                <span className="adm-att__date">
                  {formatDate(entry.attendance_date)}
                  <span className="adm-att__session">
                    {ATTENDANCE_SESSION_LABELS[entry.session as AttendanceSession] ??
                      entry.session}
                  </span>
                </span>
                <StatusChip
                  status={entry.status}
                  label={
                    ATTENDANCE_STATUS_LABELS[entry.status as AttendanceStatus] ??
                    entry.status
                  }
                />
                {entry.notes && <span className="adm-att__notes">{entry.notes}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ClaimCodePanel
        registrationId={student.id}
        active={activeClaimCode}
        action={staffClaimCodeAction}
      />
    </div>
  )
}
