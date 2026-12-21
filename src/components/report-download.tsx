'use client'

import { useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { DatePicker, FormSelect, type SelectOption } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'

export interface ReportEndpoint {
  id: string
  label: string
  path: string
  /* The rombel/session pickers only apply to the student-attendance
     report; other endpoints ignore them. */
  usesRombel?: boolean
  usesSession?: boolean
}

const SESSION_OPTIONS: SelectOption[] = [
  { value: 'PAGI', label: 'Pagi' },
  { value: 'SIANG', label: 'Siang' },
]

/* Date-range + download buttons shared by the staff rekap page and the
   admin billing page. The CSV is fetched then saved via a blob anchor so
   the button can hold an honest "Memproses…" state and surface failures;
   the PDF path is a printable-HTML document the browser prints to PDF. */
export function ReportDownload({
  title = 'Unduh Rekap',
  defaultFrom,
  defaultTo,
  rombelOptions,
  reports,
}: {
  title?: string
  defaultFrom: string
  defaultTo: string
  rombelOptions?: SelectOption[]
  reports: ReportEndpoint[]
}) {
  const [from, setFrom] = useState(defaultFrom)
  const [to, setTo] = useState(defaultTo)
  const [rombel, setRombel] = useState('')
  const [session, setSession] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  const paramsFor = (report: ReportEndpoint, format?: string) => {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (report.usesRombel && rombel) params.set('rombel', rombel)
    if (report.usesSession && session) params.set('session', session)
    if (format) params.set('format', format)
    return params.toString()
  }

  const download = async (report: ReportEndpoint) => {
    setBusy(report.id)
    setError('')
    try {
      const res = await fetch(`${report.path}?${paramsFor(report)}`)
      if (!res.ok) throw new Error(String(res.status))
      const blob = await res.blob()
      const disposition = res.headers.get('content-disposition') ?? ''
      const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `${report.id}.csv`
      const href = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = href
      anchor.download = name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(href)
    } catch {
      setError(`Gagal mengunduh ${report.label.toLowerCase()} — coba lagi.`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="mx-card adm-docs" aria-labelledby="report-download">
      <h2 id="report-download">{title}</h2>
      <div className="stf-sheet__bar">
        <div className="field">
          <label htmlFor="report-from">Dari tanggal</label>
          <DatePicker
            id="report-from"
            value={from}
            onChange={setFrom}
            placeholder="Tanggal mulai"
          />
        </div>
        <div className="field">
          <label htmlFor="report-to">Sampai tanggal</label>
          <DatePicker
            id="report-to"
            value={to}
            onChange={setTo}
            placeholder="Tanggal akhir"
          />
        </div>
        {rombelOptions && (
          <div className="field">
            <label htmlFor="report-rombel">Rombel (absensi siswa)</label>
            <FormSelect
              id="report-rombel"
              value={rombel}
              onChange={setRombel}
              options={rombelOptions}
              placeholder="Semua rombel"
            />
          </div>
        )}
        {reports.some((r) => r.usesSession) && (
          <div className="field">
            <label htmlFor="report-session">Sesi (absensi siswa)</label>
            <FormSelect
              id="report-session"
              value={session}
              onChange={setSession}
              options={SESSION_OPTIONS}
              placeholder="Semua sesi"
            />
          </div>
        )}
      </div>
      <ul className="adm-docs__list">
        {reports.map((report) => (
          <li className="adm-docs__row" key={report.id}>
            <span className="adm-docs__name">{report.label}</span>
            <a
              className="mx-btn mx-btn--ghost"
              href={`${report.path}?${paramsFor(report, 'html')}`}
              target="_blank"
              rel="noreferrer"
            >
              <Printer aria-hidden="true" /> PDF
            </a>
            <SubmitButton
              type="button"
              pending={busy === report.id}
              pendingLabel="Memproses…"
              className="mx-btn mx-btn--primary"
              onClick={() => void download(report)}
            >
              <Download aria-hidden="true" /> CSV
            </SubmitButton>
          </li>
        ))}
      </ul>
      {error && (
        <p className="adm-docs__empty" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
