import type { Metadata } from 'next'
import { ImageIcon, Wallet } from 'lucide-react'
import { requireStaffRole } from '@/lib/staff/auth'
import { STAFF_LEADER_ROLES } from '@/lib/staff/access'
import { staffDataClient, StaffDataError } from '@/lib/staff/data'
import { createServiceRoleClient } from '@/lib/supabase/service'
import {
  listDecidedSubmissions,
  listSubmissionQueue,
  SubmissionDataError,
  submissionInvoiceLabels,
} from '@/lib/billing/submissions'
import {
  SUBMISSION_STATUS_LABELS,
} from '@/lib/billing/submission-core'
import { formatIdr } from '@/lib/billing/core'
import { formatDateTime } from '@/lib/admin/format'
import { StatusChip } from '@/components/admin/ui'
import { SubmissionVerificationForm } from '@/components/staff/SubmissionVerificationForm'
import type { PaymentSubmission } from '@/types/payment-submissions'

export const metadata: Metadata = { title: 'Verifikasi Pembayaran — Portal Staf' }

export const dynamic = 'force-dynamic'

interface QueueRow {
  submission: PaymentSubmission
  invoiceNumber: string
  invoiceTitle: string
  amountIdr: number
  paidIdr: number
  registrationNumber: string
  childName: string
  parentName: string
}

export default async function StaffPaymentsPage() {
  // Leader-only surface — a guru deep-linking here lands back on /staf;
  // the migration-18 policies + verify RPC are the real boundary.
  const identity = await requireStaffRole(STAFF_LEADER_ROLES)
  const client = await staffDataClient(identity)
  const service = createServiceRoleClient()

  /* Same degrade contract as /staf/cuti: a not-yet-applied migration 18
     surfaces as an honest notice, not a crash. */
  const safe = async <T,>(p: Promise<T>, fallback: T): Promise<{ v: T; failed: boolean }> => {
    try {
      return { v: await p, failed: false }
    } catch (e) {
      if (!(e instanceof SubmissionDataError) && !(e instanceof StaffDataError)) throw e
      return { v: fallback, failed: true }
    }
  }

  const pending = await safe(listSubmissionQueue(client), [])
  const decided = await safe(listDecidedSubmissions(client), [])

  // Invoice + registration labels are a service-role read — leaders hold
  // no authenticated row grants on those tables (migration-13), and the
  // RLS boundary already scoped which submission rows we may see.
  const labels = await safe(
    submissionInvoiceLabels(service, [
      ...new Set(
        [...pending.v, ...decided.v].map((s) => s.invoice_id)
      ),
    ]),
    new Map()
  )

  const rows: QueueRow[] = pending.v.map((submission) => {
    const label = labels.v.get(submission.invoice_id)
    return {
      submission,
      invoiceNumber: label?.invoice.invoice_number ?? '—',
      invoiceTitle: label?.invoice.title ?? '—',
      amountIdr: label?.invoice.amount_idr ?? 0,
      paidIdr: label?.paidIdr ?? 0,
      registrationNumber: label?.registration?.registration_number ?? '—',
      childName: label?.registration?.child_full_name ?? '—',
      parentName: label?.registration?.parent_name ?? '—',
    }
  })

  const loadError = pending.failed || decided.failed || labels.failed

  return (
    <div className="adm-detail">
      <h1>Verifikasi Pembayaran</h1>
      <p className="stf-sub">
        Konfirmasi &ldquo;sudah bayar&rdquo; dari orang tua — periksa bukti,
        lalu setujui (pembayaran dicatat ke invoice) atau tolak dengan
        catatan.
      </p>

      {loadError && (
        <p className="mx-card adm-empty" role="alert">
          Data konfirmasi belum bisa dimuat — skema pembayaran mungkin belum
          diterapkan sepenuhnya.
        </p>
      )}

      <section className="adm-docs stf-leave-section" aria-labelledby="stf-payqueue">
        <h2 id="stf-payqueue">
          <Wallet aria-hidden="true" /> Antrean verifikasi
        </h2>
        {rows.length === 0 && !pending.failed ? (
          <p className="adm-docs__empty">Tidak ada konfirmasi menunggu verifikasi.</p>
        ) : (
          <ul className="stf-req-grid">
            {rows.map((row) => {
              const remaining = row.amountIdr - row.paidIdr
              return (
                <li key={row.submission.id} className="mx-card adm-dash__card stf-req">
                  <div className="adm-dash__head">
                    <div>
                      <h2>{row.invoiceNumber}</h2>
                      <p>
                        {row.childName} · {row.parentName} · {row.registrationNumber}
                      </p>
                    </div>
                    <StatusChip
                      status={row.submission.status}
                      label={SUBMISSION_STATUS_LABELS[row.submission.status]}
                    />
                  </div>
                  <dl className="stf-times stf-req__meta">
                    <div>
                      <dt>Tagihan</dt>
                      <dd>{row.invoiceTitle}</dd>
                    </div>
                    <div>
                      <dt>Sisa tagihan</dt>
                      <dd>{formatIdr(remaining)}</dd>
                    </div>
                    <div>
                      <dt>Dikonfirmasi</dt>
                      <dd>{formatDateTime(row.submission.created_at)}</dd>
                    </div>
                  </dl>
                  {row.submission.note && (
                    <p className="stf-req__reason">{row.submission.note}</p>
                  )}
                  <p>
                    <a
                      className="mx-link"
                      href={`/api/staf/payment-proofs/${row.submission.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ImageIcon aria-hidden="true" /> Lihat bukti pembayaran
                    </a>
                  </p>
                  {identity.staff ? (
                    <SubmissionVerificationForm
                      submissionId={row.submission.id}
                      remainingIdr={Math.max(0, remaining)}
                    />
                  ) : (
                    <p className="stf-clock__note">
                      Masuk dengan akun staf admin/kepala sekolah untuk memverifikasi.
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {decided.v.length > 0 && (
        <section className="adm-docs stf-leave-section" aria-labelledby="stf-decided">
          <h2 id="stf-decided">Verifikasi terakhir</h2>
          <ul className="stf-req-grid">
            {decided.v.map((row) => {
              const label = labels.v.get(row.invoice_id)
              return (
                <li key={row.id} className="mx-card adm-dash__card stf-req">
                  <div className="adm-dash__head">
                    <div>
                      <h2>{label?.invoice.invoice_number ?? '—'}</h2>
                      <p>
                        {label?.registration?.child_full_name ?? '—'} ·{' '}
                        {label?.registration?.parent_name ?? '—'}
                      </p>
                    </div>
                    <StatusChip
                      status={row.status}
                      label={SUBMISSION_STATUS_LABELS[row.status]}
                    />
                  </div>
                  <p className="stf-clock__note">
                    {row.verifier?.full_name ? `oleh ${row.verifier.full_name}` : ''}
                    {row.verified_at ? ` · ${formatDateTime(row.verified_at)}` : ''}
                    {row.staff_note ? ` — ${row.staff_note}` : ''}
                  </p>
                  <p>
                    <a
                      className="mx-link"
                      href={`/api/staf/payment-proofs/${row.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ImageIcon aria-hidden="true" /> Bukti pembayaran
                    </a>
                  </p>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
