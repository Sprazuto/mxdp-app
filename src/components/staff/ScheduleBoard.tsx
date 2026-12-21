'use client'

import { useActionState, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  scheduleDeleteAction,
  scheduleSaveAction,
} from '@/lib/staff/schedule-actions'
import type { StaffActionState } from '@/lib/staff/actions'
import { FormSelect } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import {
  buildWeekGrid,
  findScheduleConflict,
  formatScheduleRange,
  isScheduleTime,
} from '@/lib/staff/schedule'
import {
  SCHEDULE_DAYS,
  SCHEDULE_DAY_LABELS,
  type ScheduleDay,
  type ScheduleGridEntry,
} from '@/types/teaching-schedule'

const idle: StaffActionState = { ok: false, error: null, message: null }

export interface ScheduleScope {
  id: string
  name: string
}

interface EditState {
  id: string | null
  day: ScheduleDay
  staff_id: string
  rombel_id: string
  start_time: string
  end_time: string
  subject: string
}

const dayOptions = SCHEDULE_DAYS.map((d) => ({
  value: String(d),
  label: SCHEDULE_DAY_LABELS[d],
}))

/* Weekly jadwal mengajar board. Leaders (kepsek/admin) get the scope picker
   (per rombel or per guru), a per-day "+ Tambah" slot, and edit/delete on
   every entry; a guru gets the same grid read-only. Entries carry the
   counterpart display name resolved server-side. */
export function ScheduleBoard({
  canManage,
  mode,
  scopeId,
  rombels,
  teachers,
  entries,
}: {
  canManage: boolean
  mode: 'rombel' | 'guru'
  scopeId: string | null
  rombels: ScheduleScope[]
  teachers: ScheduleScope[]
  entries: ScheduleGridEntry[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [navPending, startTransition] = useTransition()
  const [editing, setEditing] = useState<EditState | null>(null)
  const [deleting, setDeleting] = useState<ScheduleGridEntry | null>(null)
  const [saveState, saveAction, savePending] = useActionState(scheduleSaveAction, idle)
  const [delState, delAction, delPending] = useActionState(scheduleDeleteAction, idle)

  /* Adjust-state-during-render (same pattern as ClassAttendanceSheet):
     when a save/delete action resolves ok, close its form once — keyed on
     the action-state object so reopening the form can't self-close. */
  const [handledSave, setHandledSave] = useState<StaffActionState>(idle)
  if (saveState !== handledSave) {
    setHandledSave(saveState)
    if (saveState.ok) setEditing(null)
  }
  const [handledDel, setHandledDel] = useState<StaffActionState>(idle)
  if (delState !== handledDel) {
    setHandledDel(delState)
    if (delState.ok) setDeleting(null)
  }

  const grid = buildWeekGrid(entries)
  const scopeOptions = mode === 'rombel' ? rombels : teachers

  const navigate = (nextMode: 'rombel' | 'guru', nextId: string) => {
    startTransition(() =>
      router.push(`${pathname}?mode=${nextMode}&id=${nextId}`)
    )
  }

  const openNew = (day: ScheduleDay) => {
    /* In rombel mode prefill the teacher already holding a slot that day
       (usually the wali kelas) — a fresh rombel falls back to first pick. */
    const dayTeacher =
      mode === 'rombel'
        ? (grid.get(day)?.[0]?.staff_id ?? entries[0]?.staff_id)
        : undefined
    setEditing({
      id: null,
      day,
      staff_id:
        mode === 'guru' && scopeId
          ? scopeId
          : dayTeacher ?? teachers[0]?.id ?? '',
      rombel_id:
        mode === 'rombel' && scopeId
          ? scopeId
          : rombels[0]?.id ?? '',
      start_time: '',
      end_time: '',
      subject: '',
    })
  }

  const openEdit = (e: ScheduleGridEntry) =>
    setEditing({
      id: e.id,
      day: e.day_of_week,
      staff_id: e.staff_id,
      rombel_id: e.rombel_id,
      start_time: e.start_time.slice(0, 5),
      end_time: e.end_time.slice(0, 5),
      subject: e.subject ?? '',
    })

  /* Pre-warning only — the entries shown cover just the current scope, and
     the migration-15 trigger stays the authoritative check. */
  const preConflict =
    editing &&
    isScheduleTime(editing.start_time) &&
    isScheduleTime(editing.end_time)
      ? findScheduleConflict(
          entries,
          {
            staff_id: editing.staff_id,
            rombel_id: editing.rombel_id,
            day_of_week: editing.day,
            start_time: editing.start_time,
            end_time: editing.end_time,
          },
          editing.id ?? undefined
        )
      : null

  return (
    <div className="stf-board">
      {canManage && (
        <div className="stf-board__bar">
          <div className="stf-scope" role="group" aria-label="Tampilan jadwal">
            <button
              type="button"
              className={`stf-tab${mode === 'rombel' ? ' is-on' : ''}`}
              aria-pressed={mode === 'rombel'}
              disabled={navPending}
              onClick={() => rombels[0] && navigate('rombel', rombels[0].id)}
            >
              Per rombel
            </button>
            <button
              type="button"
              className={`stf-tab${mode === 'guru' ? ' is-on' : ''}`}
              aria-pressed={mode === 'guru'}
              disabled={navPending}
              onClick={() => teachers[0] && navigate('guru', teachers[0].id)}
            >
              Per guru
            </button>
          </div>
          <div className="field stf-board__pick">
            <label htmlFor="stf-scope">
              {mode === 'rombel' ? 'Rombel' : 'Guru'}
            </label>
            <FormSelect
              id="stf-scope"
              value={scopeId ?? ''}
              onChange={(v) => navigate(mode, v)}
              options={scopeOptions.map((o) => ({ value: o.id, label: o.name }))}
              placeholder={mode === 'rombel' ? 'Pilih rombel' : 'Pilih guru'}
            />
          </div>
        </div>
      )}

      <div className="stf-week">
        {SCHEDULE_DAYS.map((day) => {
          const slots = grid.get(day) ?? []
          return (
            <section key={day} className="stf-day" aria-label={SCHEDULE_DAY_LABELS[day]}>
              <h3>{SCHEDULE_DAY_LABELS[day]}</h3>
              {slots.length === 0 ? (
                <p className="stf-day__empty">—</p>
              ) : (
                <ul>
                  {slots.map((slot) => (
                    <li key={slot.id} className="stf-slot">
                      <span className="stf-slot__time">
                        {formatScheduleRange(slot.start_time, slot.end_time)}
                      </span>
                      {slot.subject && (
                        <span className="stf-slot__subject">{slot.subject}</span>
                      )}
                      <span className="stf-slot__who">
                        {mode === 'rombel'
                          ? slot.staff_name ?? '—'
                          : slot.rombel_name ?? '—'}
                      </span>
                      {canManage && (
                        <span className="stf-slot__actions">
                          <button
                            type="button"
                            className="stf-iconbtn"
                            aria-label={`Ubah jadwal ${slot.subject ?? formatScheduleRange(slot.start_time, slot.end_time)}`}
                            onClick={() => openEdit(slot)}
                          >
                            <Pencil aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="stf-iconbtn stf-iconbtn--danger"
                            aria-label={`Hapus jadwal ${slot.subject ?? formatScheduleRange(slot.start_time, slot.end_time)}`}
                            onClick={() => setDeleting(slot)}
                          >
                            <Trash2 aria-hidden="true" />
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canManage && (
                <button
                  type="button"
                  className="stf-add"
                  onClick={() => openNew(day)}
                >
                  <Plus aria-hidden="true" /> Tambah
                </button>
              )}
            </section>
          )
        })}
      </div>

      {canManage && editing && (
        <section className="mx-card stf-form" aria-labelledby="stf-form-title">
          <h2 id="stf-form-title">
            {editing.id ? 'Ubah jadwal' : 'Tambah jadwal'} —{' '}
            {SCHEDULE_DAY_LABELS[editing.day]}
          </h2>
          <form action={saveAction} className="adm-att__form">
            {editing.id && (
              <input type="hidden" name="scheduleId" value={editing.id} />
            )}
            <div className="field">
              <label htmlFor="stf-f-rombel">Rombel</label>
              <FormSelect
                id="stf-f-rombel"
                value={editing.rombel_id}
                onChange={(v) => setEditing({ ...editing, rombel_id: v })}
                options={rombels.map((r) => ({ value: r.id, label: r.name }))}
                placeholder="Pilih rombel"
              />
            </div>
            <div className="field">
              <label htmlFor="stf-f-guru">Guru</label>
              <FormSelect
                id="stf-f-guru"
                value={editing.staff_id}
                onChange={(v) => setEditing({ ...editing, staff_id: v })}
                options={teachers.map((t) => ({ value: t.id, label: t.name }))}
                placeholder="Pilih guru"
              />
            </div>
            <div className="field">
              <label htmlFor="stf-f-day">Hari</label>
              <FormSelect
                id="stf-f-day"
                value={String(editing.day)}
                onChange={(v) =>
                  setEditing({ ...editing, day: Number(v) as ScheduleDay })
                }
                options={dayOptions}
                placeholder="Pilih hari"
              />
            </div>
            <div className="field">
              <label htmlFor="stf-f-start">Jam mulai</label>
              <input
                id="stf-f-start"
                type="time"
                required
                value={editing.start_time}
                onChange={(e) =>
                  setEditing({ ...editing, start_time: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="stf-f-end">Jam selesai</label>
              <input
                id="stf-f-end"
                type="time"
                required
                value={editing.end_time}
                onChange={(e) =>
                  setEditing({ ...editing, end_time: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="stf-f-subject">
                Mapel / aktivitas <span className="opt">(opsional)</span>
              </label>
              <input
                id="stf-f-subject"
                type="text"
                maxLength={120}
                value={editing.subject}
                onChange={(e) =>
                  setEditing({ ...editing, subject: e.target.value })
                }
                placeholder="mis. Calistung, Bermain Sentra"
              />
            </div>
            {/* selects ride FormData as hidden inputs — FormSelect is a
                controlled widget, not a native <select> */}
            <input type="hidden" name="staffId" value={editing.staff_id} />
            <input type="hidden" name="rombelId" value={editing.rombel_id} />
            <input type="hidden" name="dayOfWeek" value={editing.day} />
            <input type="hidden" name="startTime" value={editing.start_time} />
            <input type="hidden" name="endTime" value={editing.end_time} />
            <input type="hidden" name="subject" value={editing.subject} />
            {preConflict && (
              <p className="field__err stf-form__conflict" role="alert">
                <CircleAlert aria-hidden="true" />
                {preConflict.kind === 'rombel'
                  ? 'Rombel ini sudah punya jadwal lain pada jam tersebut.'
                  : 'Guru ini sudah punya jadwal lain pada jam tersebut.'}
              </p>
            )}
            <div className="adm-att__submit">
              <SubmitButton
                pending={savePending}
                pendingLabel="Menyimpan…"
                className="mx-btn mx-btn--primary"
              >
                {editing.id ? 'Simpan perubahan' : 'Tambah jadwal'}
              </SubmitButton>
              <button
                type="button"
                className="mx-btn mx-btn--ghost"
                disabled={savePending}
                onClick={() => setEditing(null)}
              >
                Batal
              </button>
            </div>
            {saveState.error && (
              <p className="field__err" role="alert">
                <CircleAlert aria-hidden="true" />
                {saveState.error}
              </p>
            )}
          </form>
        </section>
      )}

      {delState.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {delState.error}
        </p>
      )}
      <AlertDialog.Root
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Hapus jadwal ini?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              {deleting
                ? `${SCHEDULE_DAY_LABELS[deleting.day_of_week]} ${formatScheduleRange(deleting.start_time, deleting.end_time)}${
                    deleting.subject ? ` · ${deleting.subject}` : ''
                  } — dihapus permanen. Tindakan ini tidak dapat dibatalkan.`
                : ''}
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close
                className="mx-btn mx-btn--ghost"
                disabled={delPending}
              >
                Kembali
              </AlertDialog.Close>
              <form action={delAction}>
                <input
                  type="hidden"
                  name="scheduleId"
                  value={deleting?.id ?? ''}
                />
                <SubmitButton
                  pending={delPending}
                  pendingLabel="Menghapus…"
                  className="mx-btn mx-btn--primary"
                >
                  Hapus permanen
                </SubmitButton>
              </form>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  )
}
