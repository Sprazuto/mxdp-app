'use client'

import { useActionState, useState } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CalendarPlus, CircleAlert, Pencil, Trash2 } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import {
  calendarDeleteAction,
  calendarSaveAction,
} from '@/lib/staff/calendar-actions'
import type { StaffActionState } from '@/lib/staff/actions'
import {
  CALENDAR_DESCRIPTION_MAX,
  CALENDAR_KIND_TONE,
  CALENDAR_TITLE_MAX,
  formatEventDateRange,
} from '@/lib/calendar'
import type { CalendarAgendaItem } from '@/types/calendar'
import {
  CALENDAR_EVENT_KINDS,
  CALENDAR_EVENT_KIND_LABELS,
} from '@/types/calendar'

const initial: StaffActionState = { ok: false, error: null, message: null }

/* Shared field set for the create and edit forms — native date inputs keep
   the value shape ("YYYY-MM-DD") identical to what the DATE column stores,
   so the action needs no timezone juggling. */
function EventFields({
  item,
  rombels,
}: {
  item?: CalendarAgendaItem
  rombels: { id: string; name: string }[]
}) {
  const p = item ? `cal-${item.id}` : 'cal-new'
  return (
    <>
      <div className="field">
        <label htmlFor={`${p}-t`}>Judul</label>
        <input
          id={`${p}-t`}
          name="title"
          type="text"
          required
          maxLength={CALENDAR_TITLE_MAX}
          defaultValue={item?.title ?? ''}
          placeholder="Mis. Libur Idul Fitri"
        />
      </div>
      <div className="adm-att__row stf-ann__row">
        <div className="field">
          <label htmlFor={`${p}-k`}>Jenis</label>
          <select id={`${p}-k`} name="kind" defaultValue={item?.kind ?? 'KEGIATAN'}>
            {CALENDAR_EVENT_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {CALENDAR_EVENT_KIND_LABELS[kind]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${p}-r`}>Rombel (opsional)</label>
          <select id={`${p}-r`} name="rombelId" defaultValue={item?.rombel_id ?? ''}>
            <option value="">Semua rombel</option>
            {rombels.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="adm-att__row stf-ann__row">
        <div className="field">
          <label htmlFor={`${p}-s`}>Tanggal mulai</label>
          <input
            id={`${p}-s`}
            name="startDate"
            type="date"
            required
            defaultValue={item?.start_date ?? ''}
          />
        </div>
        <div className="field">
          <label htmlFor={`${p}-e`}>Tanggal selesai</label>
          <input
            id={`${p}-e`}
            name="endDate"
            type="date"
            defaultValue={item?.end_date ?? ''}
          />
          <p className="field__hint">Sama dengan tanggal mulai bila satu hari.</p>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${p}-d`}>Deskripsi (opsional)</label>
        <textarea
          id={`${p}-d`}
          name="description"
          maxLength={CALENDAR_DESCRIPTION_MAX}
          rows={3}
          defaultValue={item?.description ?? ''}
          placeholder="Detail kegiatan untuk orang tua dan pengunjung…"
        />
      </div>
      <label className="stf-ann__pin">
        <input type="checkbox" name="isPublic" defaultChecked={item?.is_public ?? true} />
        Tampilkan di situs publik
      </label>
    </>
  )
}

function ActionFeedback({ state }: { state: StaffActionState }) {
  return (
    <>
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
    </>
  )
}

function CreateEvent({ rombels }: { rombels: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(calendarSaveAction, initial)
  return (
    <div className="stf-ann__create">
      <button type="button" className="mx-btn mx-btn--primary" onClick={() => setOpen((v) => !v)}>
        <CalendarPlus aria-hidden="true" /> {open ? 'Tutup formulir' : 'Tambah agenda'}
      </button>
      {open && (
        <form action={formAction} className="adm-parents__form stf-ann__form">
          <EventFields rombels={rombels} />
          <SubmitButton pending={pending} pendingLabel="Menyimpan…" className="mx-btn mx-btn--primary">
            Simpan agenda
          </SubmitButton>
          <ActionFeedback state={state} />
        </form>
      )}
    </div>
  )
}

function EditEvent({
  item,
  rombels,
  onDone,
}: {
  item: CalendarAgendaItem
  rombels: { id: string; name: string }[]
  onDone: () => void
}) {
  const [state, formAction, pending] = useActionState(calendarSaveAction, initial)
  return (
    <form action={formAction} className="adm-parents__form stf-ann__form">
      <input type="hidden" name="eventId" value={item.id} />
      <EventFields item={item} rombels={rombels} />
      <div className="adm-dialog__actions">
        <button type="button" className="mx-btn mx-btn--ghost" onClick={onDone} disabled={pending}>
          Batal
        </button>
        <SubmitButton pending={pending} pendingLabel="Menyimpan…" className="mx-btn mx-btn--primary">
          Simpan perubahan
        </SubmitButton>
      </div>
      <ActionFeedback state={state} />
    </form>
  )
}

function DeleteEvent({ item }: { item: CalendarAgendaItem }) {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(calendarDeleteAction, initial)
  return (
    <>
      <button
        type="button"
        className="mx-btn mx-btn--ghost adm-docs__delete"
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden="true" /> Hapus
      </button>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Hapus agenda?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              “{item.title}” dihapus permanen dari kalender sekolah.
              Tindakan ini tidak dapat dibatalkan.
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost" disabled={pending}>
                Kembali
              </AlertDialog.Close>
              <form action={formAction}>
                <input type="hidden" name="eventId" value={item.id} />
                <SubmitButton
                  pending={pending}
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
    </>
  )
}

function EventRow({
  item,
  rombels,
}: {
  item: CalendarAgendaItem
  rombels: { id: string; name: string }[]
}) {
  const [editing, setEditing] = useState(false)
  return (
    <li className="mx-card stf-board__item">
      <header className="stf-board__head">
        <h3>{item.title}</h3>
        <p className="stf-board__meta">
          {formatEventDateRange(item.start_date, item.end_date)} ·{' '}
          {item.rombel_name ?? 'Semua rombel'}
        </p>
        <span className={`mx-chip ${CALENDAR_KIND_TONE[item.kind]}`}>
          {CALENDAR_EVENT_KIND_LABELS[item.kind]}
        </span>
        {!item.is_public && <span className="mx-chip mx-chip--peach">Internal</span>}
      </header>
      {editing ? (
        <EditEvent item={item} rombels={rombels} onDone={() => setEditing(false)} />
      ) : (
        <>
          {item.description ? <p className="stf-board__body">{item.description}</p> : null}
          <div className="stf-ann__actions">
            <button type="button" className="mx-btn mx-btn--ghost" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" /> Ubah
            </button>
            <DeleteEvent item={item} />
          </div>
        </>
      )}
    </li>
  )
}

/* Management surface for /staf/agenda: create form plus every calendar
   entry with edit + delete. Every staff role may manage (migration 20) —
   the list itself is the full table, already RLS-scoped server-side. */
export function CalendarManager({
  items,
  rombels,
}: {
  items: CalendarAgendaItem[]
  rombels: { id: string; name: string }[]
}) {
  return (
    <section className="mx-card adm-docs" aria-labelledby="stf-cal-manage">
      <h2 id="stf-cal-manage">
        <CalendarPlus aria-hidden="true" /> Kelola agenda
      </h2>
      <CreateEvent rombels={rombels} />
      {items.length === 0 ? (
        <p className="adm-docs__empty">Belum ada agenda sama sekali.</p>
      ) : (
        <ul className="stf-board">
          {items.map((item) => (
            <EventRow key={item.id} item={item} rombels={rombels} />
          ))}
        </ul>
      )}
    </section>
  )
}
