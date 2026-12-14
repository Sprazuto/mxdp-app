import { NavLink as Link } from '@/components/nav-link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { MessageCircle, Pencil } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import { BillingDataError, getInvoiceBundle } from '@/lib/billing/data'
import {
  buildInvoiceReceiptMessage,
  buildInvoiceReminderMessage,
  hasWaNumber,
  waChatHref,
} from '@/lib/whatsapp/notify'
import {
  formatIdr,
  INVOICE_DISPLAY_STATUS_LABELS,
  invoiceDisplayStatus,
  paymentTotals,
  todayIso,
} from '@/lib/billing/core'
import { formatDate, formatDateTime } from '@/lib/admin/format'
import { BackLink, StatusChip } from '@/components/admin/ui'
import { InvoiceStatusControls } from '@/components/admin/InvoiceStatusControls'
import { PaymentSection } from '@/components/admin/PaymentSection'
import { DeleteDraftButton } from '@/components/admin/DeleteDraftButton'

export const metadata: Metadata = { title: 'Detail Invoice — Panel Admin' }

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params
  const bundle = await getInvoiceBundle(createServiceRoleClient(), id).catch(
    (e) => {
      if (e instanceof BillingDataError) return null
      throw e
    }
  )
  if (!bundle) notFound()

  const { invoice, registration, payments } = bundle
  const today = todayIso()
  const display = invoiceDisplayStatus(invoice.status, invoice.due_date, today)
  const { paidIdr, remainingIdr } = paymentTotals(invoice.amount_idr, payments)

  /* Admin-initiated WhatsApp notice — a wa.me link the admin chooses to open;
     nothing is sent automatically. Shown for open (SENT/OVERDUE — SENT also
     covers partially-paid balances via remainingIdr) and PAID invoices. */
  let waNotifyHref: string | null = null
  const notifiable = display === 'SENT' || display === 'OVERDUE' || display === 'PAID'
  if (notifiable && registration && hasWaNumber(registration.parent_phone)) {
    const site = await getSite()
    const invoiceUrl = `${site.url}/dasbor/tagihan/${invoice.id}`
    const base = {
      siteName: site.name,
      parentName: registration.parent_name,
      childName: registration.child_full_name,
      invoiceNumber: invoice.invoice_number,
      invoiceUrl,
    }
    waNotifyHref =
      display === 'PAID'
        ? waChatHref(
            registration.parent_phone,
            buildInvoiceReceiptMessage({ ...base, amountIdr: formatIdr(invoice.amount_idr) })
          )
        : waChatHref(
            registration.parent_phone,
            buildInvoiceReminderMessage({
              ...base,
              amountDueIdr: formatIdr(remainingIdr),
              dueDateLabel: formatDate(invoice.due_date),
              overdue: display === 'OVERDUE',
            })
          )
  }

  const fields: [string, React.ReactNode][] = [
    ['No. Invoice', <span key="n" className="adm-mono">{invoice.invoice_number}</span>],
    ['Dibuat', formatDateTime(invoice.created_at)],
    [
      'Registrasi',
      registration ? (
        <Link key="r" className="mx-link" href={`/admin/registrations/${invoice.registration_id}`}>
          <span className="adm-mono">{registration.registration_number}</span> —{' '}
          {registration.child_full_name}
        </Link>
      ) : (
        <span key="r" className="adm-mono">{invoice.registration_id}</span>
      ),
    ],
    ['Orang Tua', registration?.parent_name ?? '—'],
    ['Judul', invoice.title],
    ['Jumlah', <strong key="a">{formatIdr(invoice.amount_idr)}</strong>],
    ['Terbayar', formatIdr(paidIdr)],
    ['Sisa', <strong key="s">{formatIdr(remainingIdr)}</strong>],
    ['Jatuh Tempo', formatDate(invoice.due_date)],
    ['Keterangan', invoice.description ?? '—'],
  ]

  return (
    <div className="adm-detail">
      <BackLink href="/admin/billing">Semua tagihan</BackLink>
      <div className="adm-detail__head">
        <h1 className="adm-mono">{invoice.invoice_number}</h1>
        <StatusChip status={display} label={INVOICE_DISPLAY_STATUS_LABELS[display]} />
        {invoice.status === 'DRAFT' && (
          <Link className="mx-btn mx-btn--ghost adm-invoice-edit" href={`/admin/billing/${invoice.id}/edit`}>
            <Pencil aria-hidden="true" /> Ubah Draf
          </Link>
        )}
      </div>

      <div className="adm-detail__grid">
        <dl className="mx-card adm-fields">
          {fields.map(([label, value]) => (
            <div key={label} className="adm-fields__row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mx-card adm-detail__side">
          <InvoiceStatusControls invoiceId={invoice.id} status={invoice.status} />
          {invoice.status === 'DRAFT' && <DeleteDraftButton invoiceId={invoice.id} />}
          {waNotifyHref && (
            <div className="adm-wanotify">
              <a
                className="adm-wa adm-wa--cta"
                href={waNotifyHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle aria-hidden="true" />
                <span>Kabari via WhatsApp</span>
              </a>
            </div>
          )}
        </div>
      </div>

      <PaymentSection
        invoiceId={invoice.id}
        status={invoice.status}
        payments={payments}
        remainingIdr={remainingIdr}
      />
    </div>
  )
}
