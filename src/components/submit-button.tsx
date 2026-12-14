'use client'

import { useFormStatus } from 'react-dom'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { useNavPendingBridge } from '@/components/nav-progress'

export type SubmitButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /* For submissions that bypass form status — useTransition callers and
     plain fetch handlers pass their own pending flag. Inside a real <form>
     useFormStatus already reports the enclosing submission, so the prop is
     only needed outside that path. */
  pending?: boolean
  /* Indonesian progress copy, e.g. 'Menyimpan…'. Falls back to the idle
     children when omitted. */
  pendingLabel?: ReactNode
}

/* The one submit affordance for every form/action in the app. While the
   submission is in flight the button disables itself (a disabled submit
   also blocks Enter-key implicit submission), shows the spinner plus the
   progress label, and marks itself aria-busy — a second click or Enter
   press cannot double-fire. */
export function SubmitButton({
  pending,
  pendingLabel,
  disabled,
  children,
  type = 'submit',
  ...rest
}: SubmitButtonProps) {
  const { pending: formPending } = useFormStatus()
  const busy = Boolean(pending) || formPending
  /* One visual language: while this action is in flight the top pastel
     progress bar runs too — same signal as route navigation. */
  useNavPendingBridge(busy)
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <Loader2 className="spin" aria-hidden="true" />}
      {busy && pendingLabel !== undefined ? pendingLabel : children}
    </button>
  )
}
