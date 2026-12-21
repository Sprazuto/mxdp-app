import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireStaff } from '@/lib/staff/auth'
import { formatTimeWib, todayWibIso } from '@/lib/staff/access'
import {
  getSelfAttendance,
  listSelfAttendance,
  staffDataClient,
} from '@/lib/staff/data'
import { formatDate } from '@/lib/admin/format'
import { StatusChip } from '@/components/admin/ui'
import { SelfAttendancePanel } from '@/components/staff/SelfAttendancePanel'

export const metadata: Metadata = { title: 'Absen Saya — Portal Staf' }

const STATUS_LABELS: Record<string, string> = {
  HADIR: 'Hadir',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  CUTI: 'Cuti',
}

export default async function StaffAbsenPage() {
  const identity = await requireStaff()
  if (!identity.staff) redirect('/staf')
  const client = await staffDataClient(identity)
  const today = todayWibIso()
  const [entry, history] = await Promise.all([
    getSelfAttendance(client, identity.staff.id, today),
    listSelfAttendance(client, identity.staff.id),
  ])

  return (
    <div className="adm-detail">
      <h1>Absen Saya</h1>
      <section className="mx-card adm-docs" aria-labelledby="stf-today">
        <h2 id="stf-today">Hari ini — {formatDate(today)}</h2>
        <dl className="stf-times">
          <div>
            <dt>Masuk</dt>
            <dd>{formatTimeWib(entry?.check_in_at)}</dd>
          </div>
          <div>
            <dt>Pulang</dt>
            <dd>{formatTimeWib(entry?.check_out_at)}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              {entry ? (
                <StatusChip
                  status={entry.status}
                  label={STATUS_LABELS[entry.status] ?? entry.status}
                />
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
        <SelfAttendancePanel today={entry} />
      </section>

      <section className="mx-card adm-docs" aria-labelledby="stf-history">
        <h2 id="stf-history">Riwayat 14 hari terakhir</h2>
        {history.length === 0 ? (
          <p className="adm-docs__empty">Belum ada riwayat absensi.</p>
        ) : (
          <ul className="adm-att__list">
            {history.map((row) => (
              <li key={row.id}>
                <span className="adm-att__date">{formatDate(row.work_date)}</span>
                <StatusChip
                  status={row.status}
                  label={STATUS_LABELS[row.status] ?? row.status}
                />
                <span className="stf-hist__times">
                  {formatTimeWib(row.check_in_at)} – {formatTimeWib(row.check_out_at)}
                </span>
                {row.notes && <span className="adm-att__notes">{row.notes}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
