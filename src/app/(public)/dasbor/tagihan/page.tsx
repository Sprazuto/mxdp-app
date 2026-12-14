import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { AlertCircle, ArrowLeft, ReceiptText } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { listParentInvoices } from '@/lib/billing/parent'
import {
  formatIdr,
  invoiceDisplayStatus,
  parentInvoiceStatusCopy,
  todayIso,
} from '@/lib/billing/core'
import { childDisplayName } from '@/lib/registration-documents'
import type { ParentInvoice } from '@/types/billing'
import type { InvoiceDisplayStatus } from '@/types/billing'

/* Per-request session verification is the authorization boundary — never
   prerendered. */
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Tagihan — Dasbor Orang Tua',
    description: `Tagihan sekolah untuk anak Anda di ${site.name}.`,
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

function InvoiceCard({ invoice, today }: { invoice: ParentInvoice; today: string }) {
  const display = invoiceDisplayStatus(invoice.status, invoice.due_date, today)
  const copy = parentInvoiceStatusCopy(display)
  return (
    <article className="form-card dasbor-card">
      <div className="status-card__head">
        <span className={`mx-chip ${TONE[display]}`}>{copy.label}</span>
      </div>
      <p className="status-card__explain">{copy.explanation}</p>
      <dl className="status-facts">
        <div>
          <dt>No. Invoice</dt>
          <dd>
            <span className="reg-no">{invoice.invoice_number}</span>
          </dd>
        </div>
        <div>
          <dt>Tagihan</dt>
          <dd>{invoice.title}</dd>
        </div>
        <div>
          <dt>Anak</dt>
          <dd>{childDisplayName(invoice.child_nickname, invoice.child_full_name)}</dd>
        </div>
        <div>
          <dt>Jumlah</dt>
          <dd>
            <strong>{formatIdr(invoice.amount_idr)}</strong>
          </dd>
        </div>
        <div>
          <dt>Jatuh Tempo</dt>
          <dd>{fmtDate(invoice.due_date)}</dd>
        </div>
      </dl>
      <Link className="mx-link" href={`/dasbor/tagihan/${invoice.id}`}>
        Lihat rincian
      </Link>
    </article>
  )
}

export default async function TagihanPage() {
  // The real boundary: every render re-verifies the session before any
  // invoice read; the proxy is only an optimistic gate.
  const user = await requireParent()
  const supabase = await createSupabaseAuthClient()

  let invoices: ParentInvoice[] | null = null
  try {
    // user.id comes from auth.getUser() — never from request input — and RLS
    // independently limits rows to this account's linked registrations,
    // non-DRAFT only.
    invoices = await listParentInvoices(supabase, user.id)
  } catch (e) {
    console.error('[dasbor/tagihan] invoice load failed:', e)
  }

  const today = todayIso()
  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead dasbor-lead">
          <div>
            <span className="sc-label">Dasbor Orang Tua</span>
            <h1 className="sc-display sc-display--lg">Tagihan</h1>
            <p className="sc-body">
              Daftar tagihan sekolah untuk anak yang tertaut ke akun{' '}
              <strong>{user.email}</strong>. Pembayaran dilakukan langsung ke
              sekolah — halaman ini hanya untuk melihat.
            </p>
          </div>
          <Link href="/dasbor" className="mx-link dasbor-lead__back">
            <ArrowLeft aria-hidden="true" /> Kembali ke dasbor
          </Link>
        </div>

        {invoices === null ? (
          <div className="form-state form-state--err" role="alert">
            <span className="form-state__icon">
              <AlertCircle aria-hidden="true" />
            </span>
            <h3>Data belum bisa dimuat</h3>
            <p>
              Terjadi kendala saat membaca tagihan Anda. Muat ulang halaman ini
              atau coba lagi nanti.
            </p>
          </div>
        ) : invoices.length === 0 ? (
          <div className="form-card parent-auth__card">
            <div className="form-state" role="status">
              <span className="form-state__icon">
                <ReceiptText aria-hidden="true" />
              </span>
              <h3>Belum ada tagihan</h3>
              <p>
                Tidak ada tagihan yang diterbitkan untuk anak Anda saat ini.
                Tagihan baru akan tampil di sini setelah diterbitkan oleh
                sekolah.
              </p>
            </div>
          </div>
        ) : (
          <div className="dasbor-grid">
            {invoices.map((invoice) => (
              <InvoiceCard key={invoice.id} invoice={invoice} today={today} />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
