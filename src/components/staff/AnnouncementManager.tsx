'use client'

import { useActionState, useState } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, Megaphone, Pencil, Pin, PinOff, Plus, Trash2 } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { StatusChip } from '@/components/admin/ui'
import {
  createAnnouncementAction,
  deleteAnnouncementAction,
  toggleAnnouncementPinAction,
  updateAnnouncementAction,
} from '@/lib/staff/announcement-actions'
import type { StaffActionState } from '@/lib/staff/actions'
import {
  announcementPhase,
  formatDateTimeWib,
  toLocalInputWib,
} from '@/lib/staff/announcements'
import type { StaffAnnouncementWithAuthor } from '@/lib/staff/data'

const initial: StaffActionState = { ok: false, error: null, message: null }

const PHASE_CHIP: Record<string, { status: string; label: string }> = {
  scheduled: { status: 'SCHEDULED', label: 'Terjadwal' },
  live: { status: 'PUBLISHED', label: 'Tayang' },
  expired: { status: 'CLOSED', label: 'Berakhir' },
}

/* Shared field set for the create and edit forms — published_at/expires_at
   use the browser's native datetime-local; the server parses them as WIB
   wall time (announcements.ts) so staff never think in UTC. */
function AnnouncementFields({ item }: { item?: StaffAnnouncementWithAuthor }) {
  return (
    <>
      <div className="field">
        <label htmlFor={item ? `ann-t-${item.id}` : 'ann-t-new'}>Judul</label>
        <input
          id={item ? `ann-t-${item.id}` : 'ann-t-new'}
          name="title"
          type="text"
          required
          maxLength={200}
          defaultValue={item?.title ?? ''}
          placeholder="Mis. Rapat guru Jumat pagi"
        />
      </div>
      <div className="field">
        <label htmlFor={item ? `ann-b-${item.id}` : 'ann-b-new'}>Isi pengumuman</label>
        <textarea
          id={item ? `ann-b-${item.id}` : 'ann-b-new'}
          name="body"
          required
          maxLength={10000}
          rows={5}
          defaultValue={item?.body ?? ''}
          placeholder="Tulis pengumuman untuk seluruh staf…"
        />
      </div>
      <div className="adm-att__row stf-ann__row">
        <div className="field">
          <label htmlFor={item ? `ann-p-${item.id}` : 'ann-p-new'}>Terbit pada</label>
          <input
            id={item ? `ann-p-${item.id}` : 'ann-p-new'}
            name="published_at"
            type="datetime-local"
            defaultValue={item ? toLocalInputWib(item.published_at) : ''}
          />
          <p className="field__hint">Kosongkan untuk terbit sekarang.</p>
        </div>
        <div className="field">
          <label htmlFor={item ? `ann-e-${item.id}` : 'ann-e-new'}>Kedaluwarsa (opsional)</label>
          <input
            id={item ? `ann-e-${item.id}` : 'ann-e-new'}
            name="expires_at"
            type="datetime-local"
            defaultValue={item ? toLocalInputWib(item.expires_at) : ''}
          />
          <p className="field__hint">Pengumuman hilang dari papan setelah waktu ini.</p>
        </div>
        <label className="stf-ann__pin">
          <input type="checkbox" name="pinned" defaultChecked={item?.pinned ?? false} />
          <Pin aria-hidden="true" /> Sematkan di atas
        </label>
      </div>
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

function CreateAnnouncement() {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(createAnnouncementAction, initial)
  return (
    <div className="stf-ann__create">
      <button type="button" className="mx-btn mx-btn--primary" onClick={() => setOpen((v) => !v)}>
        <Plus aria-hidden="true" /> {open ? 'Tutup formulir' : 'Tulis pengumuman'}
      </button>
      {open && (
        <form action={formAction} className="adm-parents__form stf-ann__form">
          <AnnouncementFields />
          <SubmitButton pending={pending} pendingLabel="Menerbitkan…" className="mx-btn mx-btn--primary">
            Terbitkan pengumuman
          </SubmitButton>
          <ActionFeedback state={state} />
        </form>
      )}
    </div>
  )
}

function EditAnnouncement({ item, onDone }: { item: StaffAnnouncementWithAuthor; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(updateAnnouncementAction, initial)
  return (
    <form action={formAction} className="adm-parents__form stf-ann__form">
      <input type="hidden" name="id" value={item.id} />
      <AnnouncementFields item={item} />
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

function PinToggle({ item }: { item: StaffAnnouncementWithAuthor }) {
  const [state, formAction, pending] = useActionState(toggleAnnouncementPinAction, initial)
  return (
    <form action={formAction} className="stf-ann__inline">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="pinned" value={String(!item.pinned)} />
      <SubmitButton
        pending={pending}
        pendingLabel="…"
        className="mx-btn mx-btn--ghost"
        title={item.pinned ? 'Lepas sematan' : 'Sematkan'}
      >
        {item.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
        {item.pinned ? 'Lepas' : 'Sematkan'}
      </SubmitButton>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
    </form>
  )
}

function DeleteAnnouncement({ item }: { item: StaffAnnouncementWithAuthor }) {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(deleteAnnouncementAction, initial)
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
              Hapus pengumuman?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              “{item.title}” dihapus permanen dari papan seluruh staf.
              Tindakan ini tidak dapat dibatalkan.
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost" disabled={pending}>
                Kembali
              </AlertDialog.Close>
              <form action={formAction}>
                <input type="hidden" name="id" value={item.id} />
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

function AnnouncementRow({ item }: { item: StaffAnnouncementWithAuthor }) {
  const [editing, setEditing] = useState(false)
  const phase = PHASE_CHIP[announcementPhase(item)] ?? PHASE_CHIP.live
  return (
    <li className="mx-card stf-board__item">
      <header className="stf-board__head">
        <h3>
          {item.pinned && <Pin className="stf-board__pin" aria-label="Disematkan" />}
          {item.title}
        </h3>
        <p className="stf-board__meta">
          {item.author_name ?? 'Admin'} · {formatDateTimeWib(item.published_at)}
          {item.expires_at ? ` · s.d. ${formatDateTimeWib(item.expires_at)}` : ''}
        </p>
        <StatusChip status={phase.status} label={phase.label} />
      </header>
      {editing ? (
        <EditAnnouncement item={item} onDone={() => setEditing(false)} />
      ) : (
        <>
          <p className="stf-board__body">{item.body}</p>
          <div className="stf-ann__actions">
            <PinToggle item={item} />
            <button type="button" className="mx-btn mx-btn--ghost" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" /> Ubah
            </button>
            <DeleteAnnouncement item={item} />
          </div>
        </>
      )}
    </li>
  )
}

/* Leader management surface for /staf/pengumuman: create form plus every
   announcement (incl. scheduled/expired) with pin, edit, delete. */
export function AnnouncementManager({ items }: { items: StaffAnnouncementWithAuthor[] }) {
  return (
    <section className="mx-card adm-docs" aria-labelledby="stf-ann-manage">
      <h2 id="stf-ann-manage">
        <Megaphone aria-hidden="true" /> Kelola pengumuman
      </h2>
      <CreateAnnouncement />
      {items.length === 0 ? (
        <p className="adm-docs__empty">Belum ada pengumuman sama sekali.</p>
      ) : (
        <ul className="stf-board">
          {items.map((item) => (
            <AnnouncementRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  )
}
