import type { Metadata } from 'next'
import { CalendarOff, ClipboardCheck } from 'lucide-react'
import { requireStaff } from '@/lib/staff/auth'
import { isLeaderRole } from '@/lib/staff/access'
import {
  countLeaveWeekdays,
  LEAVE_KIND_LABELS,
  LEAVE_STATUS_LABELS,
  safeAttachmentHref,
} from '@/lib/staff/leave'
import {
  listDecidedLeaveRequests,
  listLeaveQueue,
  listMyLeaveRequests,
  staffDataClient,
  StaffDataError,
} from '@/lib/staff/data'
import { formatDate, formatDateTime } from '@/lib/admin/format'
import { StatusChip } from '@/components/admin/ui'
import {
  CancelLeaveButton,
  LeaveRequestPanel,
} from '@/components/staff/LeaveRequestPanel'
import { LeaveDecisionForm } from '@/components/staff/LeaveDecisionForm'
import type { LeaveRequestRow } from '@/types/staff'

export const metadata: Metadata = { title: 'Cuti & Izin — Portal Staf' }

function rangeLabel(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} — ${formatDate(end)}`
}

/* One request card for the leader queue / decided list — requester name,
   kind chip, date range, reason, optional attachment, then the decision
   form or the recorded outcome. */
function RequestCard({
  row,
  children,
}: {
  row: LeaveRequestRow
  children?: React.ReactNode
}) {
  const href = safeAttachmentHref(row.attachment_url)
  const weekdays = countLeaveWeekdays(row.start_date, row.end_date)
  return (
    <li className="mx-card adm-dash__card stf-req">
      <div className="adm-dash__head">
        <div>
          <h2>{row.staff?.full_name ?? 'Staf'}</h2>
          <p>{row.staff?.position ?? row.staff?.role ?? ''}</p>
        </div>
        <StatusChip status={row.kind} label={LEAVE_KIND_LABELS[row.kind] ?? row.kind} />
      </div>
      <dl className="stf-times stf-req__meta">
        <div>
          <dt>Tanggal</dt>
          <dd>{rangeLabel(row.start_date, row.end_date)}</dd>
        </div>
        <div>
          <dt>Hari kerja</dt>
          <dd>{weekdays}</dd>
        </div>
        <div>
          <dt>Diajukan</dt>
          <dd>{formatDateTime(row.created_at)}</dd>
        </div>
      </dl>
      <p className="stf-req__reason">{row.reason}</p>
      {href && (
        <a className="mx-link" href={href} target="_blank" rel="noopener noreferrer">
          Lampiran
        </a>
      )}
      {children}
    </li>
  )
}

export default async function StaffLeavePage() {
  const identity = await requireStaff()
  const leader = isLeaderRole(identity.role)
  const client = await staffDataClient(identity)

  /* Same degrade contract as the dashboard: if migration 14 is not applied
     yet the sections fall back to an honest notice instead of crashing. */
  const safe = async <T,>(p: Promise<T>, fallback: T): Promise<{ v: T; failed: boolean }> => {
    try {
      return { v: await p, failed: false }
    } catch (e) {
      if (!(e instanceof StaffDataError)) throw e
      return { v: fallback, failed: true }
    }
  }

  const mine = identity.staff
    ? await safe(listMyLeaveRequests(client, identity.staff.id), [])
    : { v: [], failed: false }
  const queue = leader ? await safe(listLeaveQueue(client), []) : { v: [], failed: false }
  const decided = leader
    ? await safe(listDecidedLeaveRequests(client), [])
    : { v: [], failed: false }
  const loadError = mine.failed || queue.failed || decided.failed

  return (
    <div className="adm-detail">
      <h1>Cuti &amp; Izin</h1>
      <p className="stf-sub">
        {leader
          ? 'Persetujuan pengajuan cuti, izin, dan sakit staf.'
          : 'Ajukan cuti, izin, atau sakit — keputusan kepala sekolah otomatis menandai absensi Anda.'}
      </p>

      {loadError && (
        <p className="mx-card adm-empty" role="alert">
          Data pengajuan belum bisa dimuat — skema cuti/izin mungkin belum
          diterapkan sepenuhnya.
        </p>
      )}

      {leader && (
        <section className="adm-docs stf-leave-section" aria-labelledby="stf-queue">
          <h2 id="stf-queue">
            <ClipboardCheck aria-hidden="true" /> Antrean persetujuan
          </h2>
          {queue.v.length === 0 && !queue.failed ? (
            <p className="adm-docs__empty">Tidak ada pengajuan menunggu keputusan.</p>
          ) : (
            <ul className="stf-req-grid">
              {queue.v.map((row) => (
                <RequestCard key={row.id} row={row}>
                  {identity.staff ? (
                    <LeaveDecisionForm requestId={row.id} />
                  ) : (
                    <p className="stf-clock__note">
                      Masuk dengan akun staf kepala sekolah/admin untuk memutuskan.
                    </p>
                  )}
                </RequestCard>
              ))}
            </ul>
          )}
        </section>
      )}

      {identity.staff && (
        <section className="mx-card adm-docs" aria-labelledby="stf-file">
          <h2 id="stf-file">
            <CalendarOff aria-hidden="true" /> Ajukan cuti / izin
          </h2>
          <LeaveRequestPanel />
        </section>
      )}

      {identity.staff && (
        <section className="mx-card adm-docs" aria-labelledby="stf-mine">
          <h2 id="stf-mine">Riwayat pengajuan saya</h2>
          {mine.v.length === 0 && !mine.failed ? (
            <p className="adm-docs__empty">Belum ada pengajuan.</p>
          ) : (
            <ul className="adm-att__list">
              {mine.v.map((row) => (
                <li key={row.id}>
                  <span className="adm-att__date">
                    {rangeLabel(row.start_date, row.end_date)}
                  </span>
                  <StatusChip status={row.kind} label={LEAVE_KIND_LABELS[row.kind] ?? row.kind} />
                  <StatusChip
                    status={row.status}
                    label={LEAVE_STATUS_LABELS[row.status] ?? row.status}
                  />
                  <span className="adm-att__notes">{row.reason}</span>
                  {row.status !== 'PENDING' && row.decision_notes && (
                    <span className="adm-att__notes">
                      Catatan: {row.decision_notes}
                    </span>
                  )}
                  {row.status === 'PENDING' && <CancelLeaveButton requestId={row.id} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {leader && decided.v.length > 0 && (
        <section className="adm-docs stf-leave-section" aria-labelledby="stf-decided">
          <h2 id="stf-decided">Keputusan terakhir</h2>
          <ul className="stf-req-grid">
            {decided.v.map((row) => (
              <RequestCard key={row.id} row={row}>
                <p className="stf-clock__note">
                  <StatusChip
                    status={row.status}
                    label={LEAVE_STATUS_LABELS[row.status] ?? row.status}
                  />{' '}
                  {row.decider?.full_name ? `oleh ${row.decider.full_name}` : ''}
                  {row.decided_at ? ` · ${formatDateTime(row.decided_at)}` : ''}
                  {row.decision_notes ? ` — ${row.decision_notes}` : ''}
                </p>
              </RequestCard>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
