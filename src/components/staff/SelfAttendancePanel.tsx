'use client'

import { useActionState, useState } from 'react'
import { CircleAlert, LogIn, LogOut } from 'lucide-react'
import {
  staffCheckInAction,
  staffCheckOutAction,
  staffLeaveAction,
  type StaffActionState,
} from '@/lib/staff/actions'
import { SubmitButton } from '@/components/submit-button'
import { DatePicker, FormSelect, todayIso } from '@/components/form-controls'
import type { StaffAttendanceEntry } from '@/types/staff'

const initial: StaffActionState = { ok: false, error: null, message: null }

const leaveOptions = [
  { value: 'SAKIT', label: 'Sakit' },
  { value: 'IZIN', label: 'Izin' },
]

/* Self check-in / check-out + izin-sakit form. All three post to server
   actions that re-verify the session and resolve "today" in Asia/Jakarta —
   the client never decides the work_date for check-in/out. */
export function SelfAttendancePanel({ today }: { today: StaffAttendanceEntry | null }) {
  const [inState, inAction, inPending] = useActionState(
    () => staffCheckInAction(),
    initial
  )
  const [outState, outAction, outPending] = useActionState(
    () => staffCheckOutAction(),
    initial
  )
  const [leaveState, leaveAction, leavePending] = useActionState(staffLeaveAction, initial)
  const [leaveDate, setLeaveDate] = useState(todayIso())
  const [leaveStatus, setLeaveStatus] = useState('SAKIT')

  const checkedIn = Boolean(today?.check_in_at)
  const checkedOut = Boolean(today?.check_out_at)
  /* CUTI can also sit here — written by an approved leave request. */
  const onLeave = today && !checkedIn && today.status !== 'HADIR'
  const onLeaveLabel =
    today?.status === 'SAKIT' ? 'sakit' : today?.status === 'IZIN' ? 'izin' : 'cuti'

  return (
    <div className="stf-self">
      <div className="stf-clock">
        {!checkedOut && (
          <form action={checkedIn ? outAction : inAction}>
            <SubmitButton
              pending={checkedIn ? outPending : inPending}
              pendingLabel="Mencatat…"
              className={`mx-btn ${checkedIn ? 'mx-btn--ghost' : 'mx-btn--primary'} stf-clock__btn`}
            >
              {checkedIn ? (
                <>
                  <LogOut aria-hidden="true" /> Absen Pulang
                </>
              ) : (
                <>
                  <LogIn aria-hidden="true" /> Absen Masuk
                </>
              )}
            </SubmitButton>
          </form>
        )}
        {onLeave && today && (
          <p className="stf-clock__note">
            Anda tercatat {onLeaveLabel} hari ini —
            bila ternyata hadir, gunakan tombol absen masuk.
          </p>
        )}
        {checkedOut && (
          <p className="stf-clock__note">Absensi hari ini sudah lengkap. Terima kasih!</p>
        )}
        {(inState.error || outState.error) && (
          <p className="field__err" role="alert">
            <CircleAlert aria-hidden="true" />
            {inState.error ?? outState.error}
          </p>
        )}
        {(inState.message || outState.message) && (
          <p className="adm-parents__ok" role="status">
            {inState.message ?? outState.message}
          </p>
        )}
      </div>

      <form action={leaveAction} className="adm-parents__form adm-att__form stf-leave">
        <h3>Catat sakit / izin</h3>
        <input type="hidden" name="leaveDate" value={leaveDate} />
        <input type="hidden" name="status" value={leaveStatus} />
        <div className="field">
          <label htmlFor="leave-date">Tanggal</label>
          <DatePicker
            id="leave-date"
            value={leaveDate}
            onChange={setLeaveDate}
            placeholder="Pilih tanggal"
          />
        </div>
        <div className="field">
          <label htmlFor="leave-status">Status</label>
          <FormSelect
            id="leave-status"
            value={leaveStatus}
            onChange={setLeaveStatus}
            options={leaveOptions}
            placeholder="Pilih status"
          />
        </div>
        <div className="field adm-att__notes-field">
          <label htmlFor="leave-notes">Catatan (opsional)</label>
          <textarea
            id="leave-notes"
            name="notes"
            rows={2}
            maxLength={1000}
            placeholder="Mis. izin keperluan keluarga"
          />
        </div>
        <div className="adm-att__submit">
          <SubmitButton
            pending={leavePending}
            pendingLabel="Menyimpan…"
            className="mx-btn mx-btn--ghost"
          >
            Simpan catatan
          </SubmitButton>
        </div>
        {leaveState.error && (
          <p className="field__err" role="alert">
            <CircleAlert aria-hidden="true" />
            {leaveState.error}
          </p>
        )}
        {leaveState.message && (
          <p className="adm-parents__ok" role="status">
            {leaveState.message}
          </p>
        )}
      </form>
    </div>
  )
}
