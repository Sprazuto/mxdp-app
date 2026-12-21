import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { Download } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import { buildRegistrationFollowUpMessage } from '@/lib/whatsapp/notify'
import { listRegistrations } from '@/lib/admin/data'
import { clampPage, firstParam } from '@/lib/admin/access'
import {
  formatDate,
  queryString,
  REGISTRATION_STATUS_LABELS,
} from '@/lib/admin/format'
import { AdminFilters } from '@/components/admin/AdminFilters'
import { AdminPagination, StatusChip, WaLink } from '@/components/admin/ui'
import { REGISTRATION_STATUSES, type RegistrationStatus } from '@/types/admin'

export const metadata: Metadata = { title: 'Pendaftaran PPDB — Panel Admin' }

const statusOptions = [
  { value: '', label: 'Semua status' },
  ...REGISTRATION_STATUSES.map((s) => ({ value: s, label: REGISTRATION_STATUS_LABELS[s] })),
]

export default async function RegistrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await requireAdmin()
  const sp = await searchParams
  const rawStatus = firstParam(sp.status)
  const status = (REGISTRATION_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : ''
  const q = firstParam(sp.q)
  const page = clampPage(sp.page)

  const result = await listRegistrations(createServiceRoleClient(), { status, search: q, page })
  const site = await getSite()
  const label = (s: string) => REGISTRATION_STATUS_LABELS[s as RegistrationStatus] ?? s

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Pendaftaran PPDB</h1>
        <p>{result.total} registrasi</p>
        <a
          className="mx-btn mx-btn--ghost adm-export"
          href={`/admin/export/registrations${queryString({ status, q })}`}
          download
        >
          <Download aria-hidden="true" /> Ekspor CSV
        </a>
      </div>

      <AdminFilters
        status={status}
        statusOptions={statusOptions}
        search={q}
        searchPlaceholder="Cari no. registrasi, nama…"
      />

      {result.rows.length === 0 ? (
        <p className="mx-card adm-empty">Tidak ada registrasi yang cocok.</p>
      ) : (
        <div className="mx-card adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">No. Registrasi</th>
                <th scope="col">Orang Tua</th>
                <th scope="col">Anak</th>
                <th scope="col">Tgl Lahir</th>
                <th scope="col">Program</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="No. Registrasi">
                    <Link className="adm-rowlink adm-mono" href={`/admin/registrations/${row.id}`}>
                      {row.registration_number}
                    </Link>
                  </td>
                  <td data-label="Orang Tua">
                    <span className="adm-phone">
                      {row.parent_name}
                      <WaLink
                        phone={row.parent_phone}
                        message={buildRegistrationFollowUpMessage({
                          siteName: site.fullName,
                          parentName: row.parent_name,
                          childName: row.child_full_name,
                          registrationNumber: row.registration_number,
                        })}
                      />
                    </span>
                  </td>
                  <td data-label="Anak">
                    {row.child_full_name}
                    {row.child_nickname ? ` (${row.child_nickname})` : ''}
                  </td>
                  <td data-label="Tgl Lahir">{formatDate(row.child_dob)}</td>
                  <td data-label="Program">{row.program_applied}</td>
                  <td data-label="Status">
                    <StatusChip status={row.status} label={label(row.status)} />
                  </td>
                  <td>
                    <Link className="mx-link" href={`/admin/registrations/${row.id}`}>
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
        basePath="/admin/registrations"
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        status={status}
        q={q}
      />
    </div>
  )
}
