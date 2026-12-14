'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, Send, CheckCircle2, Ban } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { transitionInvoiceAction } from '@/lib/billing/actions'
import { allowedInvoiceTransitions } from '@/lib/billing/core'
import type { InvoiceStatus } from '@/types/billing'

const TRANSITION_BUTTON: Record<string, { label: string; icon: React.ReactNode; danger: boolean }> = {
  SENT: { label: 'Terbitkan (orang tua bisa melihat)', icon: <Send aria-hidden="true" />, danger: false },
  PAID: { label: 'Tandai Lunas', icon: <CheckCircle2 aria-hidden="true" />, danger: false },
  VOID: { label: 'Batalkan Invoice', icon: <Ban aria-hidden="true" />, danger: true },
}

/* Forward-only status control. Transitions are buttons (not a select) so
   each move is explicit; VOID requires a confirm because it is terminal. */
export function InvoiceStatusControls({
  invoiceId,
  status,
}: {
  invoiceId: string
  status: InvoiceStatus
}) {
  const router = useRouter()
  const [confirmVoid, setConfirmVoid] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const apply = (to: InvoiceStatus) => {
    setError(null)
    startTransition(async () => {
      const result = await transitionInvoiceAction(invoiceId, to)
      if (result.ok) {
        setConfirmVoid(false)
        router.refresh()
      } else {
        setError(result.error ?? 'Gagal memperbarui status.')
      }
    })
  }

  const transitions = allowedInvoiceTransitions(status).filter(
    // PAID → SENT exists for the payment-correction path only — no manual
    // reopen button; deleting a recorded payment reopens the invoice.
    (to) => !(status === 'PAID' && to === 'SENT')
  )

  return (
    <div className="adm-status">
      <p className="adm-status__hint">
        {status === 'DRAFT'
          ? 'Draf belum terlihat orang tua — terbitkan setelah data benar.'
          : status === 'SENT'
            ? 'Invoice sudah terlihat orang tua. Catat pembayaran di bawah, atau tandai lunas.'
            : status === 'PAID'
              ? 'Invoice lunas. Menghapus catatan pembayaran akan membuka kembali status Terkirim.'
              : 'Invoice dibatalkan dan tidak dapat diubah lagi.'}
      </p>
      {transitions.map((to) => {
        const conf = TRANSITION_BUTTON[to]
        if (!conf) return null
        if (to === 'VOID') {
          return (
            <button
              key={to}
              type="button"
              className="mx-btn mx-btn--ghost adm-docs__delete"
              disabled={pending}
              onClick={() => setConfirmVoid(true)}
            >
              {conf.icon} {conf.label}
            </button>
          )
        }
        return (
          <SubmitButton
            key={to}
            type="button"
            pending={pending}
            className="mx-btn mx-btn--primary"
            onClick={() => apply(to)}
          >
            {conf.icon} {conf.label}
          </SubmitButton>
        )
      })}
      {error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      )}

      <AlertDialog.Root open={confirmVoid} onOpenChange={(open) => !open && setConfirmVoid(false)}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Batalkan invoice?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              Status menjadi Batal secara permanen — invoice tidak lagi dapat
              diterbitkan atau dihapus. Orang tua tetap dapat melihat riwayatnya.
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost" disabled={pending}>Kembali</AlertDialog.Close>
              <SubmitButton
                type="button"
                pending={pending}
                pendingLabel="Memproses…"
                className="mx-btn mx-btn--primary"
                onClick={() => apply('VOID')}
              >
                Ya, batalkan
              </SubmitButton>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  )
}
