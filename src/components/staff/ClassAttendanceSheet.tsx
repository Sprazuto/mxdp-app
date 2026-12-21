'use client'

import { useActionState, useMemo, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { CheckCheck, CircleAlert } from 'lucide-react'
import { classAttendanceAction, type StaffActionState } from '@/lib/staff/actions'
import { DatePicker, FormSelect } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import { StatusChip } from '@/components/admin/ui'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from '@/lib/admin/format'
import type { ClassAttendanceRow } from '@/types/staff'
import { ATTENDANCE_STATUSES } from '@/types/admin'

const initial: StaffActionState = { ok: false, error: null, message: null }

const sessionOptions = (
  Object.entries(ATTENDANCE_SESSION_LABELS) as [string, string][]
).map(([value, label]) => ({ value, label }))

/* Guru class sheet: date+session navigate the URL (the server refetches the
   sheet for that key); each student gets a 4-way status picker whose value
   rides into one FormData submit — untouched students send no status field
   and are skipped server-side, so partial sheets are safe. */
export function ClassAttendanceSheet({
  rombelId,
  date,
  session,
  rows,
}: {
  rombelId: string
  date: string
  session: string
  rows: ClassAttendanceRow[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [state, formAction, pending] = useActionState(classAttendanceAction, initial)
  const [navPending, startTransition] = useTransition()
  /* Local copy lets a guru tap statuses before saving; re-synced whenever the
     server hands back a different (date, session, rows) triple. */
  const [marks, setMarks] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.student.id, r.entry?.status ?? '']))
  )
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.student.id, r.entry?.notes ?? '']))
  )
  const [loadedKey, setLoadedKey] = useState(`${date}|${session}`)
  const key = `${date}|${session}`
  if (key !== loadedKey) {
    setLoadedKey(key)
    setMarks(Object.fromEntries(rows.map((r) => [r.student.id, r.entry?.status ?? ''])))
    setNotes(Object.fromEntries(rows.map((r) => [r.student.id, r.entry?.notes ?? ''])))
  }

  const marked = useMemo(() => Object.values(marks).filter(Boolean).length, [marks])

  const navigate = (nextDate: string, nextSession: string) => {
    const params = new URLSearchParams()
    if (nextDate) params.set('date', nextDate)
    if (nextSession) params.set('session', nextSession)
    startTransition(() => router.push(`${pathname}?${params.toString()}`))
  }

  const markAll = () => {
    setMarks(Object.fromEntries(rows.map((r) => [r.student.id, 'HADIR'])))
  }

  return (
    <section className="mx-card adm-docs" aria-labelledby="stf-sheet">
      <div className="stf-sheet__bar">
        <div className="field">
          <label htmlFor="sheet-date">Tanggal</label>
          <DatePicker
            id="sheet-date"
            value={date}
            onChange={(v) => navigate(v, session)}
            placeholder="Pilih tanggal"
          />
        </div>
        <div className="field">
          <label htmlFor="sheet-session">Sesi</label>
          <FormSelect
            id="sheet-session"
            value={session}
            onChange={(v) => navigate(date, v)}
            options={sessionOptions}
            placeholder="Pilih sesi"
          />
        </div>
        <button
          type="button"
          className="mx-btn mx-btn--ghost stf-sheet__allhadir"
          onClick={markAll}
          disabled={pending || navPending || rows.length === 0}
        >
          <CheckCheck aria-hidden="true" /> Semua hadir
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="adm-docs__empty">Belum ada siswa di rombel ini.</p>
      ) : (
        <form action={formAction}>
          <h2 id="stf-sheet" className="sr-only">
            Lembar absensi
          </h2>
          <input type="hidden" name="rombelId" value={rombelId} />
          <input type="hidden" name="attendanceDate" value={date} />
          <input type="hidden" name="session" value={session} />
          <ul className="stf-sheet__list">
            {rows.map((row) => {
              const id = row.student.id
              const current = marks[id] ?? ''
              return (
                <li key={id} className="stf-sheet__row">
                  <div className="stf-sheet__kid">
                    <span className="stf-sheet__name">
                      {row.student.child_full_name}
                      {row.student.child_nickname ? ` (${row.student.child_nickname})` : ''}
                    </span>
                    {row.entry && (
                      <StatusChip
                        status={row.entry.status}
                        label={
                          ATTENDANCE_STATUS_LABELS[
                            row.entry.status as keyof typeof ATTENDANCE_STATUS_LABELS
                          ] ?? row.entry.status
                        }
                      />
                    )}
                  </div>
                  <input type="hidden" name={`status_${id}`} value={current} />
                  <input type="hidden" name={`notes_${id}`} value={notes[id] ?? ''} />
                  <div className="stf-sheet__picker" role="group" aria-label={`Status ${row.student.child_full_name}`}>
                    {ATTENDANCE_STATUSES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className={`stf-pick${current === s ? ' is-on' : ''}`}
                        data-status={s}
                        aria-pressed={current === s}
                        onClick={() =>
                          setMarks((m) => ({ ...m, [id]: current === s ? '' : s }))
                        }
                        disabled={pending}
                      >
                        {ATTENDANCE_STATUS_LABELS[s]}
                      </button>
                    ))}
                  </div>
                  {(current === 'SAKIT' || current === 'IZIN') && (
                    <input
                      className="stf-sheet__note"
                      type="text"
                      maxLength={200}
                      placeholder="Catatan (opsional)"
                      value={notes[id] ?? ''}
                      onChange={(e) =>
                        setNotes((n) => ({ ...n, [id]: e.target.value }))
                      }
                      aria-label={`Catatan ${row.student.child_full_name}`}
                    />
                  )}
                </li>
              )
            })}
          </ul>
          <div className="stf-sheet__foot">
            <p>
              {marked} dari {rows.length} siswa ditandai
            </p>
            <SubmitButton
              pending={pending}
              pendingLabel="Menyimpan…"
              className="mx-btn mx-btn--primary"
            >
              Simpan absensi
            </SubmitButton>
          </div>
          {state.error && (
            <p className="field__err" role="alert">
              <CircleAlert aria-hidden="true" />
              {state.error}
            </p>
          )}
          {state.message && (
            <p className="adm-parents__ok" role="status">
              {state.message}
            </p>
          )}
        </form>
      )}
    </section>
  )
}
