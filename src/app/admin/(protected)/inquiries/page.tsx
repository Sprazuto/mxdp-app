import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { Download } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import { buildInquiryFollowUpMessage } from '@/lib/whatsapp/notify'
import { listInquiries } from '@/lib/admin/data'
import { clampPage, firstParam } from '@/lib/admin/access'
import {
  formatDate,
  formatDateTime,
  queryString,
  INQUIRY_STATUS_LABELS,
} from '@/lib/admin/format'
import { AdminFilters } from '@/components/admin/AdminFilters'
import { AdminPagination, StatusChip, WaLink } from '@/components/admin/ui'
import { INQUIRY_STATUSES, type InquiryStatus } from '@/types/admin'

export const metadata: Metadata = { title: 'Inquiries — Panel Admin' }

const statusOptions = [
  { value: '', label: 'Semua status' },
  ...INQUIRY_STATUSES.map((s) => ({ value: s, label: INQUIRY_STATUS_LABELS[s] })),
]

export default async function InquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await requireAdmin()
  const sp = await searchParams
  const rawStatus = firstParam(sp.status)
  const status = (INQUIRY_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : ''
  const q = firstParam(sp.q)
  const page = clampPage(sp.page)

  const result = await listInquiries(createServiceRoleClient(), { status, search: q, page })
  const site = await getSite()
  const label = (s: string) => INQUIRY_STATUS_LABELS[s as InquiryStatus] ?? s

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Inquiries</h1>
        <p>{result.total} permintaan kunjungan</p>
        <a
          className="mx-btn mx-btn--ghost adm-export"
          href={`/admin/export/inquiries${queryString({ status, q })}`}
          download
        >
          <Download aria-hidden="true" /> Ekspor CSV
        </a>
      </div>

      <AdminFilters status={status} statusOptions={statusOptions} search={q} />

      {result.rows.length === 0 ? (
        <p className="mx-card adm-empty">Tidak ada inquiry yang cocok.</p>
      ) : (
        <div className="mx-card adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Masuk</th>
                <th scope="col">Orang Tua</th>
                <th scope="col">Anak</th>
                <th scope="col">Usia</th>
                <th scope="col">Telepon</th>
                <th scope="col">Kunjungan</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="Masuk">{formatDateTime(row.created_at)}</td>
                  <td data-label="Orang Tua">
                    <Link className="adm-rowlink" href={`/admin/inquiries/${row.id}`}>
                      {row.parent_name}
                    </Link>
                  </td>
                  <td data-label="Anak">{row.child_name ?? '—'}</td>
                  <td data-label="Usia">{row.child_age ?? '—'}</td>
                  <td data-label="Telepon">
                    <span className="adm-phone">
                      {row.phone_number}
                      <WaLink
                        phone={row.phone_number}
                        message={buildInquiryFollowUpMessage({
                          siteName: site.fullName,
                          parentName: row.parent_name,
                          childName: row.child_name,
                          childAge: row.child_age,
                        })}
                      />
                    </span>
                  </td>
                  <td data-label="Kunjungan">{formatDate(row.preferred_visit_date)}</td>
                  <td data-label="Status">
                    <StatusChip status={row.status} label={label(row.status)} />
                  </td>
                  <td>
                    <Link className="mx-link" href={`/admin/inquiries/${row.id}`}>
                      Detail
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminPagination
        basePath="/admin/inquiries"
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        status={status}
        q={q}
      />
    </div>
  )
}
