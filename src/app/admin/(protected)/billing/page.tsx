import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { Plus } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { listInvoices } from '@/lib/billing/data'
import { clampPage, firstParam } from '@/lib/admin/access'
import { formatDate } from '@/lib/admin/format'
import {
  formatIdr,
  INVOICE_DISPLAY_STATUS_LABELS,
  INVOICE_STATUSES,
  invoiceDisplayStatus,
  todayIso,
} from '@/lib/billing/core'
import { AdminFilters } from '@/components/admin/AdminFilters'
import { AdminPagination, StatusChip } from '@/components/admin/ui'
import { ReportDownload } from '@/components/report-download'
import { monthToDateRange } from '@/lib/export/core'

export const metadata: Metadata = { title: 'Tagihan — Panel Admin' }

const statusOptions = [
  { value: '', label: 'Semua status' },
  ...INVOICE_STATUSES.map((s) => ({ value: s, label: INVOICE_DISPLAY_STATUS_LABELS[s] })),
  { value: 'OVERDUE', label: INVOICE_DISPLAY_STATUS_LABELS.OVERDUE },
]
const FILTERABLE = [...INVOICE_STATUSES, 'OVERDUE'] as const

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await requireAdmin()
  const sp = await searchParams
  const rawStatus = firstParam(sp.status)
  const status = (FILTERABLE as readonly string[]).includes(rawStatus) ? rawStatus : ''
  const q = firstParam(sp.q)
  const page = clampPage(sp.page)

  const today = todayIso()
  // Degrades honestly pre-migration-08: a missing table shows an unavailable
  // note instead of taking the page down.
  const result = await listInvoices(
    createServiceRoleClient(),
    { status, search: q, page, today }
  ).catch((e) => {
    console.warn('[admin] invoice list unavailable (migration 08?):', e)
    return null
  })

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Tagihan</h1>
        <p>{result ? `${result.total} invoice` : 'Belum tersedia'}</p>
        <Link className="mx-btn mx-btn--primary adm-export" href="/admin/billing/new">
          <Plus aria-hidden="true" /> Buat Invoice
        </Link>
      </div>

      <AdminFilters
        status={status}
        statusOptions={statusOptions}
        search={q}
        searchPlaceholder="Cari no. invoice, judul, registrasi…"
      />

      {result === null ? (
        <p className="mx-card adm-empty">
          Daftar tagihan belum tersedia — migrasi 08_billing_invoices.sql belum
          diterapkan.
        </p>
      ) : result.rows.length === 0 ? (
        <p className="mx-card adm-empty">Tidak ada invoice yang cocok.</p>
      ) : (
        <div className="mx-card adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">No. Invoice</th>
                <th scope="col">Registrasi / Anak</th>
                <th scope="col">Judul</th>
                <th scope="col">Jatuh Tempo</th>
                <th scope="col">Total</th>
                <th scope="col">Terbayar</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => {
                const display = invoiceDisplayStatus(row.status, row.due_date, today)
                return (
                  <tr key={row.id}>
                    <td data-label="No. Invoice">
                      <Link className="adm-rowlink adm-mono" href={`/admin/billing/${row.id}`}>
                        {row.invoice_number}
                      </Link>
                    </td>
                    <td data-label="Registrasi / Anak">
                      <span className="adm-mono">{row.registration_number}</span>
                      <br />
                      {row.child_full_name}
                    </td>
                    <td data-label="Judul">{row.title}</td>
                    <td data-label="Jatuh Tempo">{formatDate(row.due_date)}</td>
                    <td data-label="Total">{formatIdr(row.amount_idr)}</td>
                    <td data-label="Terbayar">{formatIdr(row.paid_idr)}</td>
                    <td data-label="Status">
                      <StatusChip status={display} label={INVOICE_DISPLAY_STATUS_LABELS[display]} />
                    </td>
                    <td>
                      <Link className="mx-link" href={`/admin/billing/${row.id}`}>
                        Detail
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {result && (
        <AdminPagination
          basePath="/admin/billing"
          page={result.page}
          pageCount={result.pageCount}
          total={result.total}
          status={status}
          q={q}
        />
      )}

      <ReportDownload
        title="Unduh Rekap Keuangan"
        defaultFrom={monthToDateRange(today).from}
        defaultTo={today}
        reports={[
          {
            id: 'keuangan',
            label: 'Invoice & pembayaran',
            path: '/admin/export/keuangan',
          },
        ]}
      />
    </div>
  )
}
