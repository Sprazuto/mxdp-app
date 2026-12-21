'use client'

import { useActionState } from 'react'
import { Check, CircleAlert, X } from 'lucide-react'
import {
  decideLeaveRequestAction,
  type StaffActionState,
} from '@/lib/staff/actions'
import { SubmitButton } from '@/components/submit-button'

const initial: StaffActionState = { ok: false, error: null, message: null }

/* Kepsek/admin decision form — one form per pending request. The clicked
   button's name/value supplies `decision`, so both Setujui and Tolak share
   the same notes field. The server action calls decide_leave_request()
   which records the decision and marks staff_attendance atomically. */
export function LeaveDecisionForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(decideLeaveRequestAction, initial)
  return (
    <form action={action} className="stf-decide">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="field">
        <label htmlFor={`notes-${requestId}`}>Catatan kepala sekolah (opsional)</label>
        <textarea
          id={`notes-${requestId}`}
          name="notes"
          rows={2}
          maxLength={1000}
          placeholder="Mis. disetujui, tugas dialihkan ke guru pendamping"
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
          <Check aria-hidden="true" /> Setujui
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
