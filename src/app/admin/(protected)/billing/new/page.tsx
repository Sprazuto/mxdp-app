import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { listBillableRegistrations } from '@/lib/billing/data'
import { firstParam, isUuid } from '@/lib/admin/access'
import { BackLink } from '@/components/admin/ui'
import { InvoiceForm } from '@/components/admin/InvoiceForm'

export const metadata: Metadata = { title: 'Buat Invoice — Panel Admin' }

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await requireAdmin()
  const sp = await searchParams
  const preselect = firstParam(sp.reg)
  const registrations = await listBillableRegistrations(createServiceRoleClient())
  const options = registrations.map((r) => ({
    value: r.id,
    label: `${r.registration_number} — ${r.child_full_name} (${r.parent_name})`,
  }))
  const initial = options.some((o) => o.value === preselect) && isUuid(preselect)
    ? { registrationId: preselect }
    : {}

  return (
    <div className="adm-detail">
      <BackLink href="/admin/billing">Semua tagihan</BackLink>
      <div className="adm-detail__head">
        <h1>Buat Invoice</h1>
      </div>
      <div className="mx-card adm-form-card">
        {registrations.length === 0 ? (
          <p className="adm-docs__empty">
            Belum ada registrasi PPDB — invoice selalu tertaut ke satu registrasi.
          </p>
        ) : (
          <InvoiceForm mode="create" registrations={options} initial={initial} />
        )}
      </div>
    </div>
  )
}
