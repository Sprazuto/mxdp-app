'use client'

import { useActionState, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CircleAlert, X } from 'lucide-react'
import {
  verifyPaymentSubmissionAction,
  type VerifySubmissionState,
} from '@/lib/billing/submission-actions'
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  todayIso,
} from '@/lib/billing/core'
import { SUBMISSION_STAFF_NOTE_MAX } from '@/lib/billing/submission-core'
import { DatePicker, FormSelect } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'

const initial: VerifySubmissionState = { ok: false, error: null, message: null }

/* Admin/kepsek verification form — one per pending submission. The clicked
   button's name/value supplies `decision` so Setujui and Tolak share the
   same staff-note field. On approval the action records the payment
   through the existing recordPayment ledger path (amount/method/date
   below feed it verbatim); on rejection the note is required — it is what
   the parent reads on their dashboard. */
export function SubmissionVerificationForm({
  submissionId,
  remainingIdr,
}: {
  submissionId: string
  remainingIdr: number
}) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    async (prev: VerifySubmissionState, formData: FormData) => {
      const result = await verifyPaymentSubmissionAction(prev, formData)
      if (result.ok) router.refresh()
      return result
    },
    initial
  )
  const [method, setMethod] = useState<string>('TRANSFER')
  const [paidOn, setPaidOn] = useState(todayIso())

  return (
    <form action={formAction} className="stf-decide">
      <input type="hidden" name="submissionId" value={submissionId} />
      <input type="hidden" name="method" value={method} />
      <input type="hidden" name="paidOn" value={paidOn} />
      <div className="field-row">
        <div className="field">
          <label htmlFor={`amount-${submissionId}`}>Jumlah diterima (Rp)</label>
          <input
            id={`amount-${submissionId}`}
            name="amount"
            type="text"
            inputMode="numeric"
            defaultValue={String(remainingIdr)}
            placeholder="mis. 200.000"
          />
        </div>
        <div className="field">
          <label htmlFor={`paid-${submissionId}`}>Tanggal bayar</label>
          <DatePicker
            id={`paid-${submissionId}`}
            value={paidOn}
            onChange={setPaidOn}
            placeholder="Pilih tanggal"
            max={todayIso()}
            initialView={paidOn}
          />
        </div>
        <div className="field">
          <label htmlFor={`method-${submissionId}`}>Metode</label>
          <FormSelect
            id={`method-${submissionId}`}
            value={method}
            onChange={setMethod}
            options={PAYMENT_METHODS.map((m) => ({
              value: m,
              label: PAYMENT_METHOD_LABELS[m],
            }))}
            placeholder="Pilih metode"
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`notes-${submissionId}`}>
          Catatan staf <span className="opt">(wajib bila menolak)</span>
        </label>
        <textarea
          id={`notes-${submissionId}`}
          name="staffNote"
          rows={2}
          maxLength={SUBMISSION_STAFF_NOTE_MAX}
          placeholder="Mis. bukti transfer sesuai; atau alasan penolakan untuk orang tua"
        />
      </div>
      <div className="adm-att__submit stf-decide__btns">
        <SubmitButton
          name="decision"
          value="APPROVED"
          pending={pending}
          pendingLabel="Memproses…"
          className="mx-btn mx-btn--primary"
        >
          <Check aria-hidden="true" /> Setujui &amp; Catat Pembayaran
        </SubmitButton>
        <SubmitButton
          name="decision"
          value="REJECTED"
          pending={pending}
          pendingLabel="Memproses…"
          className="mx-btn mx-btn--ghost adm-att__delete"
        >
          <X aria-hidden="true" /> Tolak
        </SubmitButton>
      </div>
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
    </form>
  )
}
