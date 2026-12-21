import { Check } from 'lucide-react'
import { formatDateTimeWib } from '@/lib/staff/announcements'
import { isOwnMessage } from '@/lib/messaging/core'
import type { MessageSenderRole, ThreadMessage } from '@/types/message'

/* The bubble list shared by both portals — the viewer's own side always
   renders right-aligned ("msg-bubble--own"), the counterpart left.
   Presentational only: server component, no hooks. */
export function Conversation({
  messages,
  viewerRole,
}: {
  messages: ThreadMessage[]
  viewerRole: MessageSenderRole
}) {
  if (messages.length === 0) {
    return <p className="adm-docs__empty">Belum ada pesan dalam percakapan ini.</p>
  }
  return (
    <ol className="msg-list">
      {messages.map((m) => {
        const own = isOwnMessage(m.sender_role, viewerRole)
        return (
          <li key={m.id} className={`msg-bubble${own ? ' msg-bubble--own' : ''}`}>
            <p className="msg-bubble__meta">
              <span className="msg-bubble__sender">{own ? 'Anda' : m.sender_name}</span>
              <time dateTime={m.created_at}>{formatDateTimeWib(m.created_at)}</time>
            </p>
            <p className="msg-bubble__body">{m.body}</p>
            {own && m.read_at && (
              <p className="msg-bubble__read">
                <Check aria-hidden="true" /> Dibaca {formatDateTimeWib(m.read_at)}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}
