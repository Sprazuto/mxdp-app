'use client'

import { useActionState } from 'react'
import { CircleAlert, Send } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { createParentThreadAction, type MessageActionState } from '@/lib/messaging/actions'
import {
  encodeRecipient,
  MESSAGE_BODY_MAX,
  MESSAGE_SUBJECT_MAX,
} from '@/lib/messaging/core'
import type { MessageRecipient } from '@/types/message'

const initial: MessageActionState = { ok: false, error: null, message: null }

/* Parent "pesan baru" composer — one select carries every legal addressee
   per linked child (rombel teachers + the school inbox). The migration-22
   WITH CHECK re-validates the same choice server-side; the select only
   keeps honest parents from typing UUIDs. */
export function NewThreadForm({ recipients }: { recipients: MessageRecipient[] }) {
  const [state, formAction, pending] = useActionState(createParentThreadAction, initial)

  /* Group options per child so a multi-child parent never mixes them up. */
  const byChild = new Map<string, { name: string; options: MessageRecipient[] }>()
  for (const r of recipients) {
    const group = byChild.get(r.registration_id) ?? { name: r.child_name, options: [] }
    group.options.push(r)
    byChild.set(r.registration_id, group)
  }

  return (
    <form action={formAction} className="msg-compose">
      <div className="field">
        <label htmlFor="msg-recipient">Kepada</label>
        <select id="msg-recipient" name="recipient" required defaultValue="">
          <option value="" disabled>
            Pilih tujuan…
          </option>
          {[...byChild.entries()].map(([registrationId, group]) => (
            <optgroup key={registrationId} label={`Anak: ${group.name}`}>
              {group.options.map((r) => (
                <option
                  key={`${registrationId}-${r.staff_id ?? 'inbox'}`}
                  value={encodeRecipient(registrationId, r.staff_id)}
                >
                  {r.staff_id === null
                    ? r.label
                    : `${r.label}${r.is_homeroom ? ' (wali kelas)' : ''}`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p className="field__hint">
          Guru kelas anak Anda atau admin sekolah yang bisa dihubungi.
        </p>
      </div>
      <div className="field">
        <label htmlFor="msg-subject">Perihal</label>
        <input
          id="msg-subject"
          name="subject"
          type="text"
          required
          maxLength={MESSAGE_SUBJECT_MAX}
          placeholder="Mis. Pertanyaan jadwal atau perkembangan anak"
        />
      </div>
      <div className="field">
        <label htmlFor="msg-body">Pesan</label>
        <textarea
          id="msg-body"
          name="body"
          required
          maxLength={MESSAGE_BODY_MAX}
          rows={5}
          placeholder="Tulis pesan Anda…"
        />
      </div>
      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" /> {state.error}
        </p>
      )}
      <SubmitButton pending={pending} pendingLabel="Mengirim…" className="mx-btn mx-btn--primary">
        <Send aria-hidden="true" /> Kirim pesan
      </SubmitButton>
    </form>
  )
}
