'use client'

import { useActionState } from 'react'
import { CircleAlert } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { signInParent, type ParentLoginState } from '@/lib/parent/actions'

const initialState: ParentLoginState = { error: null }

export function ParentLoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signInParent, initialState)
  return (
    <form action={formAction} className="adm-login__form">
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="parent-email">Email</label>
        <input
          id="parent-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          placeholder="anda@email.com"
        />
      </div>
      <div className="field">
        <label htmlFor="parent-password">Kata sandi</label>
        <input
          id="parent-password"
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
