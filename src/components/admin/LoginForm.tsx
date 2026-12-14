'use client'

import { useActionState } from 'react'
import { CircleAlert } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { signIn, type LoginState } from '@/lib/admin/actions'

const initialState: LoginState = { error: null }

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState)
  return (
    <form action={formAction} className="adm-login__form">
      <div className="field">
        <label htmlFor="admin-email">Email</label>
        <input
          id="admin-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          placeholder="admin@example.com"
        />
      </div>
      <div className="field">
        <label htmlFor="admin-password">Kata sandi</label>
        <input
          id="admin-password"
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
