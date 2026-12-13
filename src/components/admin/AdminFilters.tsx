'use client'

import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { FormSelect, type SelectOption } from '@/components/form-controls'

export function AdminFilters({
  status,
  statusOptions,
  search,
  statusLabel = 'Status',
  searchLabel = 'Pencarian',
  searchPlaceholder = 'Cari nama, telepon…',
}: {
  status: string
  statusOptions: SelectOption[]
  search: string
  statusLabel?: string
  searchLabel?: string
  searchPlaceholder?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [term, setTerm] = useState(search)

  const apply = (nextStatus: string, nextSearch: string) => {
    const params = new URLSearchParams()
    if (nextStatus) params.set('status', nextStatus)
    const trimmed = nextSearch.trim()
    if (trimmed) params.set('q', trimmed)
    router.push(params.size ? `${pathname}?${params.toString()}` : pathname)
  }

  return (
    <form
      className="adm-filters"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        apply(status, term)
      }}
    >
      <div className="field adm-filters__status">
        <label htmlFor="filter-status">{statusLabel}</label>
        <FormSelect
          id="filter-status"
          value={status}
          onChange={(v) => apply(v, term)}
          options={statusOptions}
          placeholder="Semua status"
        />
      </div>
      <div className="field adm-filters__search">
        <label htmlFor="filter-q">{searchLabel}</label>
        <div className="adm-search">
          <input
            id="filter-q"
            name="q"
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={searchPlaceholder}
          />
          <button type="submit" className="mx-btn mx-btn--ghost" aria-label="Cari">
            <Search aria-hidden="true" />
          </button>
        </div>
      </div>
    </form>
  )
}
