'use client'

import { useActionState, useState } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, Images, Plus, Trash2 } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import {
  createGalleryAlbumAction,
  deleteGalleryAlbumAction,
  updateGalleryAlbumAction,
} from '@/lib/staff/gallery-actions'
import type { StaffActionState } from '@/lib/staff/actions'
import {
  GALLERY_DESCRIPTION_MAX,
  GALLERY_TITLE_MAX,
  GALLERY_VISIBILITY_LABELS,
} from '@/lib/gallery/gallery'
import { todayLocalIso } from '@/lib/staff/access'
import type { GalleryAlbum } from '@/types/gallery'

const initial: StaffActionState = { ok: false, error: null, message: null }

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

/* Shared field set for the create and edit forms. `idPrefix` keeps label/
   input pairs unique when several forms render on one page. */
function AlbumFields({
  album,
  idPrefix,
}: {
  album?: GalleryAlbum
  idPrefix: string
}) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-title`}>Judul kegiatan</label>
        <input
          id={`${idPrefix}-title`}
          name="title"
          type="text"
          required
          maxLength={GALLERY_TITLE_MAX}
          defaultValue={album?.title ?? ''}
          placeholder="Mis. Outing class ke taman kota"
        />
      </div>
      <div className="adm-att__row stf-ann__row">
        <div className="field">
          <label htmlFor={`${idPrefix}-date`}>Tanggal kegiatan</label>
          <input
            id={`${idPrefix}-date`}
            name="event_date"
            type="date"
            required
            defaultValue={album?.event_date ?? todayLocalIso()}
          />
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-vis`}>Visibilitas</label>
          <select
            id={`${idPrefix}-vis`}
            name="visibility"
            defaultValue={album?.visibility ?? 'orang_tua'}
          >
            <option value="orang_tua">
              {GALLERY_VISIBILITY_LABELS.orang_tua} — hanya orang tua yang masuk
            </option>
            <option value="public">
              {GALLERY_VISIBILITY_LABELS.public} — tampil di /galeri
            </option>
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-desc`}>Deskripsi (opsional)</label>
        <textarea
          id={`${idPrefix}-desc`}
          name="description"
          maxLength={GALLERY_DESCRIPTION_MAX}
          rows={3}
          defaultValue={album?.description ?? ''}
          placeholder="Ceritakan singkat kegiatannya…"
        />
      </div>
    </>
  )
}

export function GalleryAlbumCreate() {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(
    createGalleryAlbumAction,
    initial
  )
  return (
    <div className="stf-ann__create">
      <button
        type="button"
        className="mx-btn mx-btn--primary"
        onClick={() => setOpen((v) => !v)}
      >
        <Plus aria-hidden="true" /> {open ? 'Tutup formulir' : 'Buat album'}
      </button>
      {open && (
        <form action={formAction} className="adm-parents__form stf-ann__form">
          <AlbumFields idPrefix="gal-new" />
          <SubmitButton
            pending={pending}
            pendingLabel="Membuat…"
            className="mx-btn mx-btn--primary"
          >
            Buat album
          </SubmitButton>
          <ActionFeedback state={state} />
        </form>
      )}
    </div>
  )
}

export function GalleryAlbumEditor({ album }: { album: GalleryAlbum }) {
  const [state, formAction, pending] = useActionState(
    updateGalleryAlbumAction,
    initial
  )
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [delState, delAction, delPending] = useActionState(
    deleteGalleryAlbumAction,
    initial
  )
  return (
    <section className="mx-card adm-docs" aria-labelledby="gal-edit">
      <h2 id="gal-edit">
        <Images aria-hidden="true" /> Detail album
      </h2>
      <form action={formAction} className="adm-parents__form stf-ann__form">
        <input type="hidden" name="id" value={album.id} />
        <AlbumFields album={album} idPrefix="gal-edit" />
        <div className="adm-dialog__actions">
          <button
            type="button"
            className="mx-btn mx-btn--ghost adm-docs__delete"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 aria-hidden="true" /> Hapus album
          </button>
          <SubmitButton
            pending={pending}
            pendingLabel="Menyimpan…"
            className="mx-btn mx-btn--primary"
          >
            Simpan perubahan
          </SubmitButton>
        </div>
        <ActionFeedback state={state} />
      </form>

      <AlertDialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Hapus album?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              “{album.title}” beserta seluruh fotonya dihapus permanen dari
              penyimpanan. Tindakan ini tidak dapat dibatalkan.
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close
                className="mx-btn mx-btn--ghost"
                disabled={delPending}
              >
                Kembali
              </AlertDialog.Close>
              <form action={delAction}>
                <input type="hidden" name="id" value={album.id} />
                <SubmitButton
                  pending={delPending}
                  pendingLabel="Menghapus…"
                  className="mx-btn mx-btn--primary"
                >
                  Hapus permanen
                </SubmitButton>
              </form>
            </div>
            {delState.error && (
              <p className="field__err" role="alert">
                <CircleAlert aria-hidden="true" />
                {delState.error}
              </p>
            )}
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </section>
  )
}
