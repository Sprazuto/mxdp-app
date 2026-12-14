'use client'

import { useActionState, useState } from 'react'
import { CircleAlert, Eye, EyeOff } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import {
  completeParentOnboarding,
  type ParentOnboardingState,
} from '@/lib/parent/actions'
import { PASSWORD_MIN_LENGTH } from '@/lib/parent/access'

const initialState: ParentOnboardingState = { error: null }

/* Set-password form for the admin-issued invite/recovery flow. Validation
   mirrors the server-side policy (the server action re-checks everything —
   the hints here are UX, not enforcement). */
export function SetPasswordForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(
    completeParentOnboarding,
    initialState
  )
  const [show, setShow] = useState(false)

  return (
    <form action={formAction} className="adm-login__form">
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="parent-new-password">Kata sandi baru</label>
        <div className="field__password">
          <input
            id="parent-new-password"
            name="password"
            type={show ? 'text' : 'password'}
            required
            autoComplete="new-password"
            minLength={PASSWORD_MIN_LENGTH}
            aria-describedby="parent-password-hint"
            placeholder="••••••••••"
          />
          <button
            type="button"
            className="field__toggle"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            aria-pressed={show}
          >
            {show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
        </div>
        <p id="parent-password-hint" className="field__hint">
          Minimal {PASSWORD_MIN_LENGTH} karakter, mengandung huruf dan angka.
        </p>
      </div>
      <div className="field">
        <label htmlFor="parent-confirm-password">Ulangi kata sandi baru</label>
        <input
          id="parent-confirm-password"
          name="passwordConfirm"
          type={show ? 'text' : 'password'}
          required
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          placeholder="••••••••••"
        />
      </div>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
      <SubmitButton pending={pending} pendingLabel="Menyimpan…" className="mx-btn mx-btn--primary">
        Simpan kata sandi
      </SubmitButton>
    </form>
  )
}
