'use client'

import { useActionState, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, Trash2 } from 'lucide-react'
import {
  deletePaymentAction,
  recordPaymentAction,
  type PaymentFormState,
} from '@/lib/billing/actions'
import {
  formatIdr,
  isPaymentMethod,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  todayIso,
} from '@/lib/billing/core'
import { formatDate } from '@/lib/admin/format'
import { DatePicker, FormSelect } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import type { InvoicePayment, InvoiceStatus } from '@/types/billing'

const initialState: PaymentFormState = {
  ok: false,
  error: null,
  paidIdr: null,
  becamePaid: false,
}

/* Manual payment ledger: record + correction, admin-only (no gateway, no
   parent write path anywhere). The record form is only offered while the
   invoice is SENT — mirroring the invoice_not_payable trigger. */
export function PaymentSection({
  invoiceId,
  status,
  payments,
  remainingIdr,
}: {
  invoiceId: string
  status: InvoiceStatus
  payments: InvoicePayment[]
  remainingIdr: number
}) {
  return (
    <section className="mx-card adm-docs" aria-labelledby="adm-payments-title">
      <h2 id="adm-payments-title">Pembayaran Tercatat</h2>
      {payments.length === 0 ? (
        <p className="adm-docs__empty">Belum ada pembayaran tercatat.</p>
      ) : (
        <PaymentList payments={payments} status={status} />
      )}
      {status === 'SENT' && (
        <PaymentForm invoiceId={invoiceId} remainingIdr={remainingIdr} />
      )}
    </section>
  )
}

function PaymentList({
  payments,
  status,
}: {
  payments: InvoicePayment[]
  status: InvoiceStatus
}) {
  const router = useRouter()
  const [confirmPayment, setConfirmPayment] = useState<InvoicePayment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const canDelete = status === 'SENT' || status === 'PAID'

  const remove = () => {
    const payment = confirmPayment
    if (!payment) return
    setError(null)
    startTransition(async () => {
      const result = await deletePaymentAction(payment.id)
      if (result.ok) {
        setConfirmPayment(null)
        router.refresh()
      } else {
        setError(result.error ?? 'Gagal menghapus pembayaran.')
      }
    })
  }

  return (
    <>
      <ul className="adm-docs__list">
        {payments.map((p) => (
          <li key={p.id} className="adm-docs__row">
            <span className="mx-chip mx-chip--mint adm-docs__kind">
              {isPaymentMethod(p.method) ? PAYMENT_METHOD_LABELS[p.method] : p.method}
            </span>
            <span className="adm-docs__name">{formatIdr(p.amount_idr)}</span>
            <span className="adm-docs__meta">
              {formatDate(p.paid_on)}
              {p.note ? ` · ${p.note}` : ''}
            </span>
            {canDelete && (
              <span className="adm-docs__actions">
                <button
                  type="button"
                  className="mx-btn mx-btn--ghost adm-docs__delete"
                  disabled={pending}
                  onClick={() => setConfirmPayment(p)}
                >
                  <Trash2 aria-hidden="true" /> Hapus
                </button>
              </span>
            )}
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
        open={confirmPayment !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmPayment(null)
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Hapus catatan pembayaran?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              {confirmPayment
                ? `Pembayaran ${formatIdr(confirmPayment.amount_idr)} tanggal ${formatDate(confirmPayment.paid_on)} akan dihapus. Bila total tidak lagi menutup tagihan, invoice kembali ke status Terkirim.`
                : ''}
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost" disabled={pending}>Batal</AlertDialog.Close>
              <SubmitButton
                type="button"
                pending={pending}
                pendingLabel="Menghapus…"
                className="mx-btn mx-btn--primary"
                onClick={remove}
              >
                Hapus
              </SubmitButton>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  )
}

function PaymentForm({
  invoiceId,
  remainingIdr,
}: {
  invoiceId: string
  remainingIdr: number
}) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    async (prev: PaymentFormState, formData: FormData) => {
      const result = await recordPaymentAction(prev, formData)
      if (result.ok) router.refresh()
      return result
    },
    initialState
  )
  const [method, setMethod] = useState<string>('CASH')
  const [paidOn, setPaidOn] = useState(todayIso())

  return (
    <form action={formAction} className="adm-payment-form">
      <h3>Catat Pembayaran</h3>
      <p className="adm-status__hint">
        Sisa tagihan {formatIdr(remainingIdr)} — invoice otomatis menjadi Lunas
        bila total pembayaran menutup tagihan.
      </p>
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="method" value={method} />
      <input type="hidden" name="paidOn" value={paidOn} />
      <div className="field-row">
        <div className="field">
          <label htmlFor="pay-amount">Jumlah dibayar (Rp)</label>
          <input
            id="pay-amount"
            name="amount"
            type="text"
            inputMode="numeric"
            required
            defaultValue={String(remainingIdr)}
            placeholder="mis. 500.000"
          />
        </div>
        <div className="field">
          <label htmlFor="pay-date">Tanggal bayar</label>
          <DatePicker
            id="pay-date"
            value={paidOn}
            onChange={setPaidOn}
            placeholder="Pilih tanggal"
            max={todayIso()}
            initialView={paidOn}
          />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="pay-method">Metode</label>
          <FormSelect
            id="pay-method"
            value={method}
            onChange={setMethod}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
            placeholder="Pilih metode"
          />
        </div>
        <div className="field">
          <label htmlFor="pay-note">
            Catatan <span className="opt">(opsional)</span>
          </label>
          <input
            id="pay-note"
            name="note"
            type="text"
            maxLength={200}
            placeholder="mis. no. referensi transfer"
          />
        </div>
      </div>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="adm-flash adm-flash--ok" role="status">
          Pembayaran tercatat{state.becamePaid ? ' — invoice kini Lunas.' : '.'}
        </p>
      )}
      <SubmitButton
        pending={pending}
        pendingLabel="Menyimpan…"
        className="mx-btn mx-btn--primary"
      >
        Catat Pembayaran
      </SubmitButton>
    </form>
  )
}
