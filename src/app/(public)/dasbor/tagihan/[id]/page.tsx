import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { getParentInvoice } from '@/lib/billing/parent'
import {
  formatIdr,
  invoiceDisplayStatus,
  parentInvoiceStatusCopy,
  paymentTotals,
  PAYMENT_METHOD_LABELS,
  todayIso,
} from '@/lib/billing/core'
import { isUuid } from '@/lib/admin/access'
import { childDisplayName } from '@/lib/registration-documents'
import type { InvoiceDisplayStatus } from '@/types/billing'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Rincian Tagihan — Dasbor Orang Tua',
    description: `Rincian tagihan sekolah untuk anak Anda di ${site.name}.`,
    robots: 'noindex, nofollow',
  }
}

const TONE: Record<InvoiceDisplayStatus, string> = {
  DRAFT: 'mx-chip--lav',
  SENT: 'mx-chip--sky',
  OVERDUE: 'mx-chip--peach',
  PAID: 'mx-chip--mint',
  VOID: 'mx-chip--pink',
}

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export default async function TagihanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  // The real boundary: session re-verified before any invoice read. An
  // invoice that is not visible to this account is indistinguishable from a
  // missing one — notFound leaks no existence detail.
  const user = await requireParent()
  const { id } = await params
  if (!isUuid(id)) notFound()

  const supabase = await createSupabaseAuthClient()
  const detail = await getParentInvoice(supabase, user.id, id).catch((e) => {
    console.error('[dasbor/tagihan] invoice detail load failed:', e)
    return null
  })
  if (!detail) notFound()

  const { invoice, payments } = detail
  const today = todayIso()
  const display = invoiceDisplayStatus(invoice.status, invoice.due_date, today)
  const copy = parentInvoiceStatusCopy(display)
  const { paidIdr, remainingIdr } = paymentTotals(invoice.amount_idr, payments)

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <Link href="/dasbor/tagihan" className="mx-link dasbor-back">
          <ArrowLeft aria-hidden="true" /> Semua tagihan
        </Link>
        <div className="form-card dasbor-card dasbor-card--wide">
          <div className="status-card__head">
            <span className={`mx-chip ${TONE[display]}`}>{copy.label}</span>
          </div>
          <p className="status-card__explain">{copy.explanation}</p>
          <h1 className="sc-display tagihan-title">{invoice.title}</h1>
          <dl className="status-facts">
            <div>
              <dt>No. Invoice</dt>
              <dd>
                <span className="reg-no">{invoice.invoice_number}</span>
              </dd>
            </div>
            <div>
              <dt>Anak</dt>
              <dd>{childDisplayName(invoice.child_nickname, invoice.child_full_name)}</dd>
            </div>
            <div>
              <dt>Jumlah Tagihan</dt>
              <dd>
                <strong>{formatIdr(invoice.amount_idr)}</strong>
              </dd>
            </div>
            <div>
              <dt>Jatuh Tempo</dt>
              <dd>{fmtDate(invoice.due_date)}</dd>
            </div>
            {invoice.description && (
              <div>
                <dt>Keterangan</dt>
                <dd>{invoice.description}</dd>
              </div>
            )}
            <div>
              <dt>Sudah Dibayar</dt>
              <dd>{formatIdr(paidIdr)}</dd>
            </div>
            {display !== 'VOID' && (
              <div>
                <dt>Sisa</dt>
                <dd>
                  <strong>{formatIdr(remainingIdr)}</strong>
                </dd>
              </div>
            )}
          </dl>

          <section aria-labelledby="tagihan-payments" className="tagihan-payments">
            <h2 id="tagihan-payments">Riwayat Pembayaran</h2>
            {payments.length === 0 ? (
              <p className="status-card__explain">Belum ada pembayaran yang tercatat.</p>
            ) : (
              <ul className="tagihan-payments__list">
                {payments.map((p) => (
                  <li key={p.id}>
                    <span className="mx-chip mx-chip--mint">
                      {PAYMENT_METHOD_LABELS[p.method] ?? p.method}
                    </span>
                    <span className="tagihan-payments__amount">{formatIdr(p.amount_idr)}</span>
                    <span className="tagihan-payments__meta">
                      {fmtDate(p.paid_on)}
                      {p.note ? ` · ${p.note}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="form-note tagihan-note">
            Pembayaran dilakukan langsung ke sekolah (tunai atau transfer) dan
            dicatat oleh petugas — tidak ada pembayaran lewat halaman ini.
          </p>
        </div>
      </div>
    </main>
  )
}
