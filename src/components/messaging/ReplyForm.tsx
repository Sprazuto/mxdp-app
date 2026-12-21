'use client'

import { useActionState, useEffect, useRef } from 'react'
import { CircleAlert, Send } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { MESSAGE_BODY_MAX } from '@/lib/messaging/core'
import type { MessageActionState } from '@/lib/messaging/actions'

const initial: MessageActionState = { ok: false, error: null, message: null }

/* Reply composer shared by both portals — the server action is injected so
   the same component serves /dasbor/pesan and /staf/pesan. The textarea
   clears after a successful send. */
export function ReplyForm({
  threadId,
  action,
}: {
  threadId: string
  action: (prev: MessageActionState, formData: FormData) => Promise<MessageActionState>
}) {
  const [state, formAction, pending] = useActionState(action, initial)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (state.ok && areaRef.current) areaRef.current.value = ''
  }, [state])

  return (
    <form action={formAction} className="msg-reply">
      <input type="hidden" name="threadId" value={threadId} />
      <div className="field msg-reply__field">
        <label htmlFor={`reply-${threadId}`}>Balas pesan</label>
        <textarea
          ref={areaRef}
          id={`reply-${threadId}`}
          name="body"
          required
          maxLength={MESSAGE_BODY_MAX}
          rows={3}
          placeholder="Tulis balasan…"
        />
      </div>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" /> {state.error}
        </p>
      )}
      {state.message && (
        <p className="adm-parents__ok" role="status">
          {state.message}
        </p>
      )}
      <SubmitButton pending={pending} pendingLabel="Mengirim…" className="mx-btn mx-btn--primary msg-reply__send">
        <Send aria-hidden="true" /> Kirim balasan
      </SubmitButton>
    </form>
  )
}
