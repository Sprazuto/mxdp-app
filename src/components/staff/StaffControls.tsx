'use client'

import { useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { DatePicker, FormSelect, type SelectOption } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'

/* Rombel filter + free-text search for /staf/siswa — same navigate-on-change
   pattern as AdminFilters, but the select param is `rombel`. */
export function StaffFilters({
  rombel,
  rombelOptions,
  search,
}: {
  rombel: string
  rombelOptions: SelectOption[]
  search: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [term, setTerm] = useState(search)
  const [pending, startTransition] = useTransition()

  const apply = (nextRombel: string, nextSearch: string) => {
    const params = new URLSearchParams()
    if (nextRombel) params.set('rombel', nextRombel)
    const trimmed = nextSearch.trim()
    if (trimmed) params.set('q', trimmed)
    const href = params.size ? `${pathname}?${params.toString()}` : pathname
    startTransition(() => router.push(href))
  }

  return (
    <form
      className="adm-filters"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        apply(rombel, term)
      }}
    >
      <div className="field adm-filters__status">
        <label htmlFor="filter-rombel">Rombel</label>
        <FormSelect
          id="filter-rombel"
          value={rombel}
          onChange={(v) => apply(v, term)}
          options={rombelOptions}
          placeholder="Semua rombel"
        />
      </div>
      <div className="field adm-filters__search">
        <label htmlFor="filter-q">Pencarian</label>
        <div className="adm-search">
          <input
            id="filter-q"
            name="q"
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Cari nama anak, orang tua…"
          />
          <SubmitButton pending={pending} className="mx-btn mx-btn--ghost" aria-label="Cari">
            <Search aria-hidden="true" />
          </SubmitButton>
        </div>
      </div>
    </form>
  )
}

/* Date + session pickers for /staf/rekap — navigating the URL lets the
   server page refetch the chosen day. */
export function RekapControls({ date, session }: { date: string; session: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()

  const navigate = (nextDate: string, nextSession: string) => {
    const params = new URLSearchParams()
    if (nextDate) params.set('date', nextDate)
    if (nextSession) params.set('session', nextSession)
    startTransition(() => router.push(`${pathname}?${params.toString()}`))
  }

  return (
    <div className="stf-sheet__bar" aria-busy={pending || undefined}>
      <div className="field">
        <label htmlFor="rekap-date">Tanggal</label>
        <DatePicker
          id="rekap-date"
          value={date}
          onChange={(v) => navigate(v, session)}
          placeholder="Pilih tanggal"
        />
      </div>
      <div className="field">
        <label htmlFor="rekap-session">Sesi</label>
        <FormSelect
          id="rekap-session"
          value={session}
          onChange={(v) => navigate(date, v)}
          options={[
            { value: 'PAGI', label: 'Pagi' },
            { value: 'SIANG', label: 'Siang' },
          ]}
          placeholder="Pilih sesi"
        />
      </div>
    </div>
  )
}
