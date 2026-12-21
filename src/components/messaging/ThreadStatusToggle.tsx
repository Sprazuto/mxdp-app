'use client'

import { useActionState } from 'react'
import { CircleAlert, Lock, LockOpen } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import type { MessageActionState } from '@/lib/messaging/actions'
import type { MessageThreadStatus } from '@/types/message'

const initial: MessageActionState = { ok: false, error: null, message: null }

/* Open/close toggle shared by both portals — the portal-specific server
   action is injected. A CLOSED thread accepts no replies until reopened
   (enforced by the migration-22 INSERT policy, not just this button). */
export function ThreadStatusToggle({
  threadId,
  status,
  action,
}: {
  threadId: string
  status: MessageThreadStatus
  action: (prev: MessageActionState, formData: FormData) => Promise<MessageActionState>
}) {
  const [state, formAction, pending] = useActionState(action, initial)
  const closing = status === 'OPEN'
  return (
    <form action={formAction} className="msg-status">
      <input type="hidden" name="threadId" value={threadId} />
      <input type="hidden" name="status" value={closing ? 'CLOSED' : 'OPEN'} />
      <SubmitButton
        pending={pending}
        pendingLabel="Menyimpan…"
        className="mx-btn mx-btn--ghost"
        title={closing ? 'Tutup percakapan' : 'Buka kembali percakapan'}
      >
        {closing ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
        {closing ? 'Tutup percakapan' : 'Buka kembali'}
      </SubmitButton>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" /> {state.error}
        </p>
      )}
    </form>
  )
}
