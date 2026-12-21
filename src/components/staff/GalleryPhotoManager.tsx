'use client'

import { useActionState, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  ImagePlus,
  Images,
  Star,
  Trash2,
} from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import {
  deleteGalleryPhotoAction,
  moveGalleryPhotoAction,
  setGalleryCoverAction,
  updateGalleryPhotoCaptionAction,
  uploadGalleryPhotoAction,
} from '@/lib/staff/gallery-actions'
import type { StaffActionState } from '@/lib/staff/actions'
import { compressGalleryImage } from '@/lib/gallery/compress'
import { GALLERY_CAPTION_MAX } from '@/lib/gallery/gallery'
import type { GalleryPhoto } from '@/types/gallery'

const initial: StaffActionState = { ok: false, error: null, message: null }

export interface GalleryManagedPhoto {
  photo: GalleryPhoto
  url: string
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

/* Multi-file upload: each picked file is compressed in the browser (max
   1600px, JPEG) then sent through the server action one at a time so a
   single failure never loses the batch's progress. */
function PhotoUploader({ albumId }: { albumId: string }) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleFiles(list: FileList | null) {
    const files = [...(list ?? [])]
    if (files.length === 0) return
    setBusy(true)
    setError(null)
    let done = 0
    const failures: string[] = []
    for (const file of files) {
      setStatus(`Memproses ${done + 1}/${files.length} — ${file.name}`)
      try {
        const { blob, width, height } = await compressGalleryImage(file)
        const fd = new FormData()
        fd.set('album_id', albumId)
        fd.set('file', new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' }))
        fd.set('width', String(width))
        fd.set('height', String(height))
        const result = await uploadGalleryPhotoAction(initial, fd)
        if (!result.ok) failures.push(`${file.name}: ${result.error ?? 'gagal'}`)
      } catch (e) {
        failures.push(`${file.name}: ${e instanceof Error ? e.message : 'gagal diproses'}`)
      }
      done += 1
    }
    setBusy(false)
    setStatus(null)
    setError(failures.length > 0 ? failures.join('; ') : null)
    if (inputRef.current) inputRef.current.value = ''
    router.refresh()
  }

  return (
    <div className="field">
      <label htmlFor="gal-upload">
        <ImagePlus aria-hidden="true" /> Unggah foto
      </label>
      <input
        ref={inputRef}
        id="gal-upload"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={busy}
        onChange={(e) => void handleFiles(e.target.files)}
      />
      <p className="field__hint">
        Bisa pilih banyak foto sekaligus — dikompres otomatis (maks. 1600px)
        sebelum diunggah.
      </p>
      {status && (
        <p className="gal-upload__status" role="status">
          {status}
        </p>
      )}
      {error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  )
}

function PhotoMove({
  photo,
  albumId,
  direction,
}: {
  photo: GalleryPhoto
  albumId: string
  direction: 'up' | 'down'
}) {
  const [, formAction, pending] = useActionState(moveGalleryPhotoAction, initial)
  const Icon = direction === 'up' ? ArrowUp : ArrowDown
  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={photo.id} />
      <input type="hidden" name="album_id" value={albumId} />
      <input type="hidden" name="direction" value={direction} />
      <SubmitButton
        pending={pending}
        pendingLabel="…"
        className="mx-btn mx-btn--ghost"
        title={direction === 'up' ? 'Geser ke awal' : 'Geser ke akhir'}
      >
        <Icon aria-hidden="true" />
      </SubmitButton>
    </form>
  )
}

function PhotoCover({
  photo,
  albumId,
  isCover,
}: {
  photo: GalleryPhoto
  albumId: string
  isCover: boolean
}) {
  const [, formAction, pending] = useActionState(setGalleryCoverAction, initial)
  /* The current cover is already marked by the tag on the thumbnail — no
     duplicate control in the tools row. */
  if (isCover) return null
  return (
    <form action={formAction}>
      <input type="hidden" name="album_id" value={albumId} />
      <input type="hidden" name="photo_id" value={photo.id} />
      <SubmitButton
        pending={pending}
        pendingLabel="…"
        className="mx-btn mx-btn--ghost"
        title="Jadikan sampul album"
      >
        <Star aria-hidden="true" /> Sampul
      </SubmitButton>
    </form>
  )
}

function PhotoDelete({ photo, albumId }: { photo: GalleryPhoto; albumId: string }) {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(deleteGalleryPhotoAction, initial)
  return (
    <>
      <button
        type="button"
        className="mx-btn mx-btn--ghost"
        title="Hapus foto"
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden="true" />
      </button>
      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Hapus foto?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              Foto ini dihapus permanen dari album dan penyimpanan.
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost" disabled={pending}>
                Kembali
              </AlertDialog.Close>
              <form action={formAction}>
                <input type="hidden" name="id" value={photo.id} />
                <input type="hidden" name="album_id" value={albumId} />
                <SubmitButton
                  pending={pending}
                  pendingLabel="Menghapus…"
                  className="mx-btn mx-btn--primary"
                >
                  Hapus
                </SubmitButton>
              </form>
            </div>
            {state.error && (
              <p className="field__err" role="alert">
                <CircleAlert aria-hidden="true" />
                {state.error}
              </p>
            )}
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  )
}

function PhotoCaption({ photo, albumId }: { photo: GalleryPhoto; albumId: string }) {
  const [state, formAction, pending] = useActionState(
    updateGalleryPhotoCaptionAction,
    initial
  )
  return (
    <form action={formAction} className="gal-photo__caption">
      <input type="hidden" name="id" value={photo.id} />
      <input type="hidden" name="album_id" value={albumId} />
      <div className="field">
        <label htmlFor={`cap-${photo.id}`} className="sr-only">
          Keterangan foto
        </label>
        <input
          id={`cap-${photo.id}`}
          name="caption"
          type="text"
          maxLength={GALLERY_CAPTION_MAX}
          defaultValue={photo.caption ?? ''}
          placeholder="Keterangan foto…"
        />
      </div>
      <SubmitButton
        pending={pending}
        pendingLabel="…"
        className="mx-btn mx-btn--ghost"
      >
        Simpan
      </SubmitButton>
      <ActionFeedback state={state} />
    </form>
  )
}

export function GalleryPhotoManager({
  albumId,
  coverPhotoId,
  photos,
}: {
  albumId: string
  coverPhotoId: string | null
  photos: GalleryManagedPhoto[]
}) {
  return (
    <section className="mx-card adm-docs" aria-labelledby="gal-photos">
      <h2 id="gal-photos">
        <Images aria-hidden="true" /> Foto album
      </h2>
      <PhotoUploader albumId={albumId} />
      {photos.length === 0 ? (
        <p className="adm-docs__empty">Belum ada foto di album ini.</p>
      ) : (
        <ul className="gal-grid" role="list">
          {photos.map(({ photo, url }) => (
            <li key={photo.id} className="gal-photo">
              <div className="gal-photo__frame">
                {/* eslint-disable-next-line @next/next/no-img-element -- Supabase-hosted; sized by .gal-photo__frame */}
                <img src={url} alt={photo.caption ?? 'Foto kegiatan'} loading="lazy" />
                {photo.id === coverPhotoId && (
                  <span className="mx-chip mx-chip--peach gal-photo__cover-tag">
                    <Star aria-hidden="true" /> Sampul
                  </span>
                )}
              </div>
              <div className="gal-photo__tools">
                <PhotoMove photo={photo} albumId={albumId} direction="up" />
                <PhotoMove photo={photo} albumId={albumId} direction="down" />
                <PhotoCover
                  photo={photo}
                  albumId={albumId}
                  isCover={photo.id === coverPhotoId}
                />
                <PhotoDelete photo={photo} albumId={albumId} />
              </div>
              <PhotoCaption photo={photo} albumId={albumId} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
