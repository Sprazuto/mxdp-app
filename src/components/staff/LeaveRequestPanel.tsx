'use client'

import { useActionState, useState } from 'react'
import { CircleAlert, Send } from 'lucide-react'
import {
  cancelLeaveRequestAction,
  submitLeaveRequestAction,
  type StaffActionState,
} from '@/lib/staff/actions'
import {
  countLeaveWeekdays,
  LEAVE_KIND_LABELS,
} from '@/lib/staff/leave'
import { SubmitButton } from '@/components/submit-button'
import { DatePicker, FormSelect, todayIso } from '@/components/form-controls'
import { LEAVE_KINDS } from '@/types/staff'

const initial: StaffActionState = { ok: false, error: null, message: null }

const kindOptions = LEAVE_KINDS.map((k) => ({ value: k, label: LEAVE_KIND_LABELS[k] }))

/* Guru/staff self-service form: kind + date range + reason + optional
   attachment link. All writes re-verify the session server-side and the
   migration-14 RLS forces staff_id to the caller's own staff row. */
export function LeaveRequestPanel() {
  const [state, action, pending] = useActionState(submitLeaveRequestAction, initial)
  const [kind, setKind] = useState('IZIN')
  const [startDate, setStartDate] = useState(todayIso())
  const [endDate, setEndDate] = useState(todayIso())

  const weekdays = countLeaveWeekdays(startDate, endDate)

  return (
    <form action={action} className="adm-parents__form adm-att__form stf-leave">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="startDate" value={startDate} />
      <input type="hidden" name="endDate" value={endDate} />
      <div className="field">
        <label htmlFor="leave-kind">Jenis pengajuan</label>
        <FormSelect
          id="leave-kind"
          value={kind}
          onChange={setKind}
          options={kindOptions}
          placeholder="Pilih jenis"
        />
      </div>
      <div className="field">
        <label htmlFor="leave-start">Tanggal mulai</label>
        <DatePicker
          id="leave-start"
          value={startDate}
          onChange={(v) => {
            setStartDate(v)
            if (v && endDate < v) setEndDate(v)
          }}
          placeholder="Pilih tanggal"
        />
      </div>
      <div className="field">
        <label htmlFor="leave-end">Tanggal selesai</label>
        <DatePicker
          id="leave-end"
          value={endDate}
          onChange={setEndDate}
          placeholder="Pilih tanggal"
          min={startDate}
        />
      </div>
      <div className="field adm-att__notes-field">
        <label htmlFor="leave-reason">Alasan</label>
        <textarea
          id="leave-reason"
          name="reason"
          rows={2}
          maxLength={2000}
          required
          placeholder="Mis. keperluan keluarga di luar kota"
        />
      </div>
      <div className="field adm-att__notes-field">
        <label htmlFor="leave-attachment">Tautan lampiran (opsional)</label>
        <input
          id="leave-attachment"
          name="attachmentUrl"
          type="text"
          inputMode="url"
          maxLength={500}
          placeholder="https://… (surat dokter, undangan, dsb.)"
        />
      </div>
      <p className="stf-clock__note">
        {weekdays > 0
          ? `${weekdays} hari kerja akan ditandai di absensi bila disetujui.`
          : 'Rentang tanggal belum valid.'}
      </p>
      <div className="adm-att__submit">
        <SubmitButton
          pending={pending}
          pendingLabel="Mengirim…"
          className="mx-btn mx-btn--primary"
        >
          <Send aria-hidden="true" /> Kirim pengajuan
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

/* Withdraw button for a still-pending own request (R pada "CRUD" covers
   edit via delete+refile; D lives here). */
export function CancelLeaveButton({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(cancelLeaveRequestAction, initial)
  return (
    <form action={action} className="stf-cancel">
      <input type="hidden" name="requestId" value={requestId} />
      <SubmitButton
        pending={pending}
        pendingLabel="Membatalkan…"
        className="mx-btn mx-btn--ghost adm-att__delete"
      >
        Batalkan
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
