'use client'

import { useActionState, useState } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, Trash2 } from 'lucide-react'
import {
  deleteDraftInvoiceAction,
  type BillingActionState,
} from '@/lib/billing/actions'

const initialState: BillingActionState = { ok: false, error: null }

/* Draft cleanup — the only delete path for invoices. Once published, the
   lifecycle trigger refuses deletes and the button is not even rendered. */
export function DeleteDraftButton({ invoiceId }: { invoiceId: string }) {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(
    deleteDraftInvoiceAction,
    initialState
  )

  return (
    <>
      <button
        type="button"
        className="mx-btn mx-btn--ghost adm-docs__delete"
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden="true" /> Hapus Draf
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
              Hapus draf invoice?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              Draf dihapus permanen dan tidak pernah terlihat orang tua.
              Tindakan ini tidak dapat dibatalkan.
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost">Kembali</AlertDialog.Close>
              <form action={formAction}>
                <input type="hidden" name="invoiceId" value={invoiceId} />
                <button type="submit" className="mx-btn mx-btn--primary" disabled={pending}>
                  {pending ? 'Menghapus…' : 'Hapus permanen'}
                </button>
              </form>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  )
}
