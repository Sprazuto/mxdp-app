'use client'

import { useActionState } from 'react'
import { CircleAlert, Link2, UserCheck } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { claimChildAction } from '@/lib/parent/claim-actions'
import type { ParentClaimState } from '@/types/claim'
import '../claim-code.css'

const initialState: ParentClaimState = { ok: false, error: null, childName: null }

/* "Tautkan anak dengan kode" — the parent's only self-service linking
   control. It redeems a staff-issued single-use code through the
   claim_registration_by_code RPC; the linked registration then appears in
   the list below automatically (the action revalidates /dasbor). */
export function ClaimChildForm() {
  const [state, formAction, pending] = useActionState(claimChildAction, initialState)

  return (
    <section className="form-card dasbor-claim" aria-labelledby="claim-title">
      <h2 id="claim-title" className="dasbor-claim__title">
        Tautkan anak dengan kode
      </h2>
      <p className="form-note">
        Punya kode dari sekolah? Masukkan di sini untuk menautkan pendaftaran
        anak ke akun Anda. Kode hanya bisa dipakai satu kali.
      </p>
      <form action={formAction} className="dasbor-claim__form">
        <div className="field">
          <label htmlFor="claim-code">Kode klaim</label>
          <input
            id="claim-code"
            name="code"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="ABCD-EFGH"
            maxLength={32}
            required
          />
        </div>
        <SubmitButton
          pending={pending}
          pendingLabel="Menautkan…"
          className="mx-btn mx-btn--primary"
        >
          <Link2 aria-hidden="true" />
          Tautkan anak
        </SubmitButton>
      </form>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="adm-parents__ok" role="status">
          <UserCheck aria-hidden="true" />
          {state.childName
            ? `${state.childName} tertaut ke akun Anda — lihat daftar di bawah.`
            : 'Pendaftaran tertaut ke akun Anda — lihat daftar di bawah.'}
        </p>
      )}
    </section>
  )
}
