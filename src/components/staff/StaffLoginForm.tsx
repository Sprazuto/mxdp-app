'use client'

import { useActionState } from 'react'
import { CircleAlert } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { staffSignIn, type StaffLoginState } from '@/lib/staff/actions'

const initialState: StaffLoginState = { error: null }

export function StaffLoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(staffSignIn, initialState)
  return (
    <form action={formAction} className="adm-login__form">
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="staf-email">Email</label>
        <input
          id="staf-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          placeholder="nama@sekolah.id"
        />
      </div>
      <div className="field">
        <label htmlFor="staf-password">Kata sandi</label>
        <input
          id="staf-password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          placeholder="••••••••"
        />
      </div>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
      <SubmitButton pending={pending} pendingLabel="Memeriksa…" className="mx-btn mx-btn--primary">
        Masuk
      </SubmitButton>
    </form>
  )
}
