'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, Download, Trash2 } from 'lucide-react'
import { createDocumentDownloadUrlAction, deleteDocumentAction } from '@/lib/admin/actions'

export interface DocumentView {
  id: string
  kindLabel: string
  name: string
  sizeLabel: string
  dateLabel: string
}

export function DocumentList({ documents }: { documents: DocumentView[] }) {
  const router = useRouter()
  const [confirmDoc, setConfirmDoc] = useState<DocumentView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const download = (doc: DocumentView) => {
    setError(null)
    startTransition(async () => {
      const result = await createDocumentDownloadUrlAction(doc.id)
      if (result.ok && result.url) {
        window.open(result.url, '_blank', 'noopener')
      } else {
        setError(result.error ?? 'Gagal membuat tautan unduhan.')
      }
    })
  }

  const remove = () => {
    const doc = confirmDoc
    if (!doc) return
    setError(null)
    startTransition(async () => {
      const result = await deleteDocumentAction(doc.id)
      if (result.ok) {
        setConfirmDoc(null)
        router.refresh()
      } else {
        setError(result.error ?? 'Gagal menghapus dokumen.')
      }
    })
  }

  return (
    <>
      <ul className="adm-docs__list">
        {documents.map((doc) => (
          <li key={doc.id} className="adm-docs__row">
            <span className="mx-chip mx-chip--sky adm-docs__kind">{doc.kindLabel}</span>
            <span className="adm-docs__name" title={doc.name}>
              {doc.name}
            </span>
            <span className="adm-docs__meta">
              {doc.sizeLabel} · {doc.dateLabel}
            </span>
            <span className="adm-docs__actions">
              <button
                type="button"
                className="mx-btn mx-btn--ghost"
                disabled={pending}
                onClick={() => download(doc)}
              >
                <Download aria-hidden="true" /> Unduh
              </button>
              <button
                type="button"
                className="mx-btn mx-btn--ghost adm-docs__delete"
                disabled={pending}
                onClick={() => setConfirmDoc(doc)}
              >
                <Trash2 aria-hidden="true" /> Hapus
              </button>
            </span>
          </li>
        ))}
      </ul>
      {error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      )}

      <AlertDialog.Root
        open={confirmDoc !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDoc(null)
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Hapus dokumen?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              {confirmDoc
                ? `“${confirmDoc.name}” akan dihapus permanen dari penyimpanan. Tindakan ini tidak dapat dibatalkan.`
                : ''}
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost">
                Batal
              </AlertDialog.Close>
              <button
                type="button"
                className="mx-btn mx-btn--primary"
                disabled={pending}
                onClick={remove}
              >
                {pending ? 'Menghapus…' : 'Hapus'}
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  )
}
