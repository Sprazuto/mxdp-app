'use client'

import { useActionState, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import {
  createInvoiceAction,
  updateInvoiceDraftAction,
  type InvoiceFormState,
} from '@/lib/billing/actions'
import {
  INVOICE_DESCRIPTION_MAX,
  INVOICE_TITLE_MAX,
  todayIso,
} from '@/lib/billing/core'
import { DatePicker, FormSelect, type SelectOption } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'

const initialState: InvoiceFormState = { ok: false, error: null }

export interface InvoiceFormInitial {
  registrationId?: string
  registrationLabel?: string
  title?: string
  amount?: string
  dueDate?: string
  description?: string
}

/* Shared create/draft-edit form. In edit mode the registration is fixed —
   retargeting a published invoice would corrupt the ledger, so drafts are
   edited and sent invoices are voided, never repointed. */
export function InvoiceForm({
  mode,
  invoiceId,
  registrations,
  initial = {},
}: {
  mode: 'create' | 'edit'
  invoiceId?: string
  registrations: SelectOption[]
  initial?: InvoiceFormInitial
}) {
  const action = mode === 'create' ? createInvoiceAction : updateInvoiceDraftAction
  const [state, formAction, pending] = useActionState(action, initialState)
  const [registrationId, setRegistrationId] = useState(initial.registrationId ?? '')
  const [dueDate, setDueDate] = useState(initial.dueDate ?? '')

  return (
    <form action={formAction} className="adm-invoice-form">
      {mode === 'edit' && <input type="hidden" name="invoiceId" value={invoiceId} />}

      <div className="field">
        <label htmlFor="inv-registration">Registrasi PPDB</label>
        {mode === 'create' ? (
          <>
            <input type="hidden" name="registrationId" value={registrationId} required />
            <FormSelect
              id="inv-registration"
              value={registrationId}
              onChange={setRegistrationId}
              options={registrations}
              placeholder="Pilih registrasi"
              ariaLabel="Registrasi PPDB"
            />
          </>
        ) : (
          <>
            <input type="hidden" name="registrationId" value={initial.registrationId} />
            <p className="adm-invoice-form__fixed">{initial.registrationLabel}</p>
          </>
        )}
      </div>

      <div className="field">
        <label htmlFor="inv-title">Judul tagihan</label>
        <input
          id="inv-title"
          name="title"
          type="text"
          required
          maxLength={INVOICE_TITLE_MAX}
          defaultValue={initial.title ?? ''}
          placeholder="mis. SPP Januari 2027"
        />
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor="inv-amount">Jumlah (Rp)</label>
          <input
            id="inv-amount"
            name="amount"
            type="text"
            inputMode="numeric"
            required
            defaultValue={initial.amount ?? ''}
            placeholder="mis. 1.500.000"
            aria-describedby="inv-amount-hint"
          />
          <p id="inv-amount-hint" className="field__hint">
            Rupiah penuh tanpa desimal — titik ribuan boleh dipakai.
          </p>
        </div>
        <div className="field">
          <label htmlFor="inv-due">Jatuh tempo</label>
          <input type="hidden" name="dueDate" value={dueDate} required />
          <DatePicker
            id="inv-due"
            value={dueDate}
            onChange={setDueDate}
            placeholder="Pilih tanggal"
            initialView={initial.dueDate ?? todayIso()}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="inv-description">
          Keterangan <span className="opt">(opsional)</span>
        </label>
        <textarea
          id="inv-description"
          name="description"
          maxLength={INVOICE_DESCRIPTION_MAX}
          defaultValue={initial.description ?? ''}
          placeholder="Rincian untuk orang tua, mis. komponen biaya"
        />
      </div>

      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="adm-flash adm-flash--ok" role="status">
          Perubahan draf tersimpan.
        </p>
      )}

      <SubmitButton
        pending={pending}
        pendingLabel="Menyimpan…"
        className="mx-btn mx-btn--primary"
      >
        {mode === 'create' ? 'Buat Invoice (Draf)' : 'Simpan Draf'}
      </SubmitButton>
    </form>
  )
}
