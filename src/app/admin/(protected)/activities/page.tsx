import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { Plus } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import {
  isMissingActivityTable,
  listActivityPosts,
} from '@/lib/admin/activities'
import { clampPage, firstParam } from '@/lib/admin/access'
import {
  ACTIVITY_STATUS_LABELS,
  formatDate,
} from '@/lib/admin/format'
import { AdminFilters } from '@/components/admin/AdminFilters'
import { AdminPagination, StatusChip } from '@/components/admin/ui'
import { AdminDataError } from '@/lib/admin/data'
import { ACTIVITY_STATUSES } from '@/types/activity'

export const metadata: Metadata = { title: 'Aktivitas Harian — Panel Admin' }

const statusOptions = [
  { value: '', label: 'Semua status' },
  ...ACTIVITY_STATUSES.map((s) => ({ value: s, label: ACTIVITY_STATUS_LABELS[s] })),
]

export default async function ActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await requireAdmin()
  const sp = await searchParams
  const rawStatus = firstParam(sp.status)
  const status = (ACTIVITY_STATUSES as readonly string[]).includes(rawStatus)
    ? rawStatus
    : ''
  const q = firstParam(sp.q)
  const page = clampPage(sp.page)

  /* Degrades honestly pre-migration-10: the section shows an unavailable
     note instead of taking the whole admin area down. */
  const result = await listActivityPosts(createServiceRoleClient(), {
    status,
    search: q,
    page,
  }).catch((e) => {
    if (e instanceof AdminDataError && isMissingActivityTable(e)) return null
    throw e
  })

  if (result === null) {
    return (
      <div className="adm-list">
        <div className="adm-list__head">
          <h1>Aktivitas Harian</h1>
        </div>
        <p className="mx-card adm-empty">
          Aktivitas harian belum tersedia — migrasi 10_daily_activities.sql
          belum diterapkan.
        </p>
      </div>
    )
  }

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Aktivitas Harian</h1>
        <p>{result.total} kiriman</p>
        <Link className="mx-btn mx-btn--primary adm-export" href="/admin/activities/new">
          <Plus aria-hidden="true" /> Buat Aktivitas
        </Link>
      </div>

      <AdminFilters
        status={status}
        statusOptions={statusOptions}
        search={q}
        searchPlaceholder="Cari judul, isi…"
      />

      {result.rows.length === 0 ? (
        <p className="mx-card adm-empty">Belum ada aktivitas yang cocok.</p>
      ) : (
        <div className="mx-card adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Tanggal</th>
                <th scope="col">Judul</th>
                <th scope="col">Sasaran</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="Tanggal">{formatDate(row.activity_date)}</td>
                  <td data-label="Judul">
                    <Link className="adm-rowlink" href={`/admin/activities/${row.id}`}>
                      {row.title}
                    </Link>
                  </td>
                  <td data-label="Sasaran">
                    {result.targetCounts[row.id] ?? 0} pendaftaran
                  </td>
                  <td data-label="Status">
                    <StatusChip
                      status={row.status}
                      label={ACTIVITY_STATUS_LABELS[row.status] ?? row.status}
                    />
                  </td>
                  <td>
                    <Link className="mx-link" href={`/admin/activities/${row.id}`}>
                      Ubah
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminPagination
        basePath="/admin/activities"
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        status={status}
        q={q}
      />
    </div>
  )
}
