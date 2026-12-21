import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { requireStaffRole } from '@/lib/staff/auth'
import { STAFF_LEADER_ROLES } from '@/lib/staff/access'
import { clampPage, firstParam, isUuid } from '@/lib/admin/access'
import { formatDate, queryString } from '@/lib/admin/format'
import { listAllRombels, listStudents, staffDataClient } from '@/lib/staff/data'
import { StaffFilters } from '@/components/staff/StaffControls'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export const metadata: Metadata = { title: 'Siswa — Portal Staf' }

export default async function StaffSiswaPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const identity = await requireStaffRole(STAFF_LEADER_ROLES)
  const sp = await searchParams
  const rombel = isUuid(firstParam(sp.rombel)) ? firstParam(sp.rombel) : ''
  const q = firstParam(sp.q)
  const page = clampPage(sp.page)

  const client = await staffDataClient(identity)
  const [rombels, result] = await Promise.all([
    listAllRombels(client),
    listStudents(client, { rombelId: rombel || undefined, search: q, page }),
  ])
  const rombelName = (id: string | null) =>
    rombels.find((r) => r.id === id)?.name ?? '—'

  const rombelOptions = [
    { value: '', label: 'Semua rombel' },
    ...rombels.map((r) => ({ value: r.id, label: r.name })),
  ]

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Siswa</h1>
        <p>{result.total} siswa diterima</p>
      </div>

      <StaffFilters rombel={rombel} rombelOptions={rombelOptions} search={q} />

      {result.rows.length === 0 ? (
        <p className="mx-card adm-empty">Tidak ada siswa yang cocok.</p>
      ) : (
        <div className="mx-card adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Anak</th>
                <th scope="col">Rombel</th>
                <th scope="col">Program</th>
                <th scope="col">Tgl Lahir</th>
                <th scope="col">Orang Tua</th>
                <th scope="col">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="Anak">
                    <Link className="adm-rowlink" href={`/staf/siswa/${row.id}`}>
                      {row.child_full_name}
                    </Link>
                    {row.child_nickname ? ` (${row.child_nickname})` : ''}
                  </td>
                  <td data-label="Rombel">{rombelName(row.rombel_id)}</td>
                  <td data-label="Program">{row.program_applied}</td>
                  <td data-label="Tgl Lahir">{formatDate(row.child_dob)}</td>
                  <td data-label="Orang Tua">{row.parent_name}</td>
                  <td>
                    <Link className="mx-link" href={`/staf/siswa/${row.id}`}>
                      Profil
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <StaffPager
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        rombel={rombel}
        q={q}
      />
    </div>
  )
}

/* AdminPagination hardcodes status+q params; the staff list pages on
   rombel+q, so it gets its own pager in the same markup/classes. */
function StaffPager({
  page,
  pageCount,
  total,
  rombel,
  q,
}: {
  page: number
  pageCount: number
  total: number
  rombel: string
  q: string
}) {
  if (pageCount <= 1 && total === 0) return null
  const href = (p: number) => `/staf/siswa${queryString({ rombel, q, page: p })}`
  return (
    <nav className="adm-pager" aria-label="Navigasi halaman">
      {page > 1 ? (
        <Link className="mx-btn mx-btn--ghost" href={href(page - 1)}>
          <ChevronLeft aria-hidden="true" /> Sebelumnya
        </Link>
      ) : (
        <span className="mx-btn mx-btn--ghost" aria-disabled="true">
          <ChevronLeft aria-hidden="true" /> Sebelumnya
        </span>
      )}
      <p className="adm-pager__info">
        Halaman {page} dari {pageCount} · {total} data
      </p>
      {page < pageCount ? (
        <Link className="mx-btn mx-btn--ghost" href={href(page + 1)}>
          Berikutnya <ChevronRight aria-hidden="true" />
        </Link>
      ) : (
        <span className="mx-btn mx-btn--ghost" aria-disabled="true">
          Berikutnya <ChevronRight aria-hidden="true" />
        </span>
      )}
    </nav>
  )
}
