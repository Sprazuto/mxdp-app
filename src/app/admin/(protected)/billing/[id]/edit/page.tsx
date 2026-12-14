import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { BillingDataError, getInvoiceBundle } from '@/lib/billing/data'
import { BackLink } from '@/components/admin/ui'
import { InvoiceForm } from '@/components/admin/InvoiceForm'

export const metadata: Metadata = { title: 'Ubah Draf Invoice — Panel Admin' }

export default async function EditInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params
  const bundle = await getInvoiceBundle(createServiceRoleClient(), id).catch((e) => {
    if (e instanceof BillingDataError) return null
    throw e
  })
  if (!bundle) notFound()
  // Only drafts are editable — a published invoice is frozen; bounce anything
  // else back to its detail page rather than rendering a dead-end form.
  if (bundle.invoice.status !== 'DRAFT') redirect(`/admin/billing/${id}`)

  const { invoice, registration } = bundle
  return (
    <div className="adm-detail">
      <BackLink href={`/admin/billing/${invoice.id}`}>Detail invoice</BackLink>
      <div className="adm-detail__head">
        <h1 className="adm-mono">{invoice.invoice_number}</h1>
      </div>
      <div className="mx-card adm-form-card">
        <InvoiceForm
          mode="edit"
          invoiceId={invoice.id}
          registrations={[]}
          initial={{
            registrationId: invoice.registration_id,
            registrationLabel: registration
              ? `${registration.registration_number} — ${registration.child_full_name}`
              : invoice.registration_id,
            title: invoice.title,
            amount: invoice.amount_idr.toLocaleString('id-ID'),
            dueDate: invoice.due_date,
            description: invoice.description ?? '',
          }}
        />
      </div>
    </div>
  )
}
