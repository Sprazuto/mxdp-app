'use client'

import { useActionState, useState } from 'react'
import { CircleAlert, Pencil, Plus, Trash2 } from 'lucide-react'
import { attendanceEntryAction, type AttendanceEntryState } from '@/lib/admin/actions'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
  formatDate,
} from '@/lib/admin/format'
import { DatePicker, FormSelect, todayIso } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import { StatusChip } from '@/components/admin/ui'
import type { AttendanceEntry, AttendanceSession, AttendanceStatus } from '@/types/admin'

const initialState: AttendanceEntryState = { ok: false, error: null, message: null }

const sessionOptions = (
  Object.entries(ATTENDANCE_SESSION_LABELS) as [AttendanceSession, string][]
).map(([value, label]) => ({ value, label }))

const statusOptions = (
  Object.entries(ATTENDANCE_STATUS_LABELS) as [AttendanceStatus, string][]
).map(([value, label]) => ({ value, label }))

/* Admin attendance surface on the registration detail page — the ONLY
   write path for attendance_entries (migration 09). One row per
   (date, session): "Simpan" upserts the key, "Ubah" prefills the form,
   "Hapus" removes the row. The custom DatePicker/FormSelect controls
   render no native inputs, so hidden inputs carry their values into the
   posted FormData. */
export function AttendancePanel({
  registrationId,
  entries,
}: {
  registrationId: string
  entries: AttendanceEntry[] | null
}) {
  const [state, formAction, pending] = useActionState(attendanceEntryAction, initialState)
  const [date, setDate] = useState(todayIso())
  const [session, setSession] = useState<string>('PAGI')
  const [status, setStatus] = useState<string>('HADIR')
  const [notes, setNotes] = useState('')
  const [editingKey, setEditingKey] = useState<string | null>(null)

  if (entries === null) {
    return (
      <section className="mx-card adm-docs adm-att" aria-labelledby="adm-att-title">
        <h2 id="adm-att-title">Kehadiran</h2>
        <p className="adm-docs__empty">
          Kehadiran belum tersedia — migrasi 09_attendance.sql belum diterapkan.
        </p>
      </section>
    )
  }

  const reset = () => {
    setDate(todayIso())
    setSession('PAGI')
    setStatus('HADIR')
    setNotes('')
    setEditingKey(null)
  }

  const edit = (entry: AttendanceEntry) => {
    setDate(entry.attendance_date)
    setSession(entry.session)
    setStatus(entry.status)
    setNotes(entry.notes ?? '')
    setEditingKey(`${entry.attendance_date}|${entry.session}`)
  }

  return (
    <section className="mx-card adm-docs adm-att" aria-labelledby="adm-att-title">
      <h2 id="adm-att-title">Kehadiran</h2>
      {entries.length === 0 ? (
        <p className="adm-docs__empty">Belum ada catatan kehadiran.</p>
      ) : (
        <ul className="adm-att__list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span className="adm-att__date">
                {formatDate(entry.attendance_date)}
                <span className="adm-att__session">
                  {ATTENDANCE_SESSION_LABELS[entry.session] ?? entry.session}
                </span>
              </span>
              <StatusChip
                status={entry.status}
                label={ATTENDANCE_STATUS_LABELS[entry.status] ?? entry.status}
              />
              {entry.notes && <span className="adm-att__notes">{entry.notes}</span>}
              <span className="adm-att__actions">
                <button
                  type="button"
                  className="mx-btn mx-btn--ghost adm-att__edit"
                  onClick={() => edit(entry)}
                  disabled={pending}
                >
                  <Pencil aria-hidden="true" /> Ubah
                </button>
                <form action={formAction}>
                  <input type="hidden" name="intent" value="delete" />
                  <input type="hidden" name="registrationId" value={registrationId} />
                  <input type="hidden" name="entryId" value={entry.id} />
                  <SubmitButton
                    pending={pending}
                    className="mx-btn mx-btn--ghost adm-att__delete"
                  >
                    <Trash2 aria-hidden="true" /> Hapus
                  </SubmitButton>
                </form>
              </span>
            </li>
          ))}
        </ul>
      )}

      <form action={formAction} className="adm-parents__form adm-att__form">
        <input type="hidden" name="intent" value="save" />
        <input type="hidden" name="registrationId" value={registrationId} />
        {/* Custom controls are fully controlled — hidden inputs submit the
            values so the action reads plain FormData. */}
        <input type="hidden" name="attendanceDate" value={date} />
        <input type="hidden" name="session" value={session} />
        <input type="hidden" name="status" value={status} />
        <div className="field">
          <label htmlFor="att-date">Tanggal</label>
          <DatePicker
            id="att-date"
            value={date}
            onChange={(v) => {
              setDate(v)
              setEditingKey(null)
            }}
            placeholder="Pilih tanggal"
          />
        </div>
        <div className="field">
          <label htmlFor="att-session">Sesi</label>
          <FormSelect
            id="att-session"
            value={session}
            onChange={setSession}
            options={sessionOptions}
            placeholder="Pilih sesi"
          />
        </div>
        <div className="field">
          <label htmlFor="att-status">Status</label>
          <FormSelect
            id="att-status"
            value={status}
            onChange={setStatus}
            options={statusOptions}
            placeholder="Pilih status"
          />
        </div>
        <div className="field adm-att__notes-field">
          <label htmlFor="att-notes">Catatan (tampil ke orang tua)</label>
          <textarea
            id="att-notes"
            name="notes"
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Opsional — mis. alasan izin"
          />
        </div>
        <div className="adm-att__submit">
          <SubmitButton
            pending={pending}
            pendingLabel="Menyimpan…"
            className="mx-btn mx-btn--primary"
          >
            <Plus aria-hidden="true" />
            {editingKey ? 'Simpan perubahan' : 'Simpan kehadiran'}
          </SubmitButton>
          {editingKey && (
            <button
              type="button"
              className="mx-btn mx-btn--ghost"
              onClick={reset}
              disabled={pending}
            >
              Catatan baru
            </button>
          )}
        </div>
      </form>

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
      <p className="form-note adm-parents__note">
        Satu catatan per tanggal dan sesi — menyimpan kombinasi yang sama
        menimpa catatan sebelumnya. Catatan di sini juga tampil di dasbor
        orang tua yang tertaut.
      </p>
    </section>
  )
}
