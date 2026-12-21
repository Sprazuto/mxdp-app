/* Row shapes mirror supabase/migrations/22_parent_staff_messaging.sql
   column-for-column; keep in sync with the migration. */

export const MESSAGE_THREAD_STATUSES = ['OPEN', 'CLOSED'] as const
export type MessageThreadStatus = (typeof MESSAGE_THREAD_STATUSES)[number]

export const MESSAGE_SENDER_ROLES = ['PARENT', 'STAFF'] as const
export type MessageSenderRole = (typeof MESSAGE_SENDER_ROLES)[number]

/* message_threads — the column set granted to `authenticated`; audit
   columns and seed_tag stay service-role only. */
export interface MessageThread {
  id: string
  registration_id: string
  parent_user_id: string
  staff_id: string | null
  subject: string
  status: MessageThreadStatus
  created_at: string
  updated_at: string
}

/* messages — the granted column set. */
export interface MessageRow {
  id: string
  thread_id: string
  sender_role: MessageSenderRole
  sender_user_id: string
  sender_staff_id: string | null
  body: string
  read_at: string | null
  created_at: string
}

/* parent_message_recipients() RPC result — one row per legal addressee per
   linked child; staff_id NULL is the school inbox ('Admin / Sekolah'). */
export interface MessageRecipient {
  registration_id: string
  child_name: string
  staff_id: string | null
  label: string
  is_homeroom: boolean
}

/* parent_message_threads() RPC result — the parent inbox projection. */
export interface ParentThreadItem {
  id: string
  subject: string
  status: MessageThreadStatus
  created_at: string
  updated_at: string
  registration_id: string
  child_name: string
  counterpart_name: string
  last_message_at: string | null
  last_message_body: string | null
  unread_count: number
}

/* staff_message_threads() RPC result — the staff inbox projection. */
export interface StaffThreadItem {
  id: string
  subject: string
  status: MessageThreadStatus
  created_at: string
  updated_at: string
  registration_id: string
  parent_name: string
  child_name: string
  rombel_name: string | null
  addressee_name: string
  last_message_at: string | null
  last_message_body: string | null
  unread_count: number
}

/* message_thread_detail() RPC result — conversation header facts. */
export interface MessageThreadDetail {
  id: string
  subject: string
  status: MessageThreadStatus
  created_at: string
  registration_id: string
  child_name: string
  parent_name: string
  rombel_name: string | null
  staff_id: string | null
  staff_name: string | null
}

/* message_thread_messages() RPC result — one message with the sender's
   display name resolved inside the SECURITY DEFINER function. */
export interface ThreadMessage {
  id: string
  sender_role: MessageSenderRole
  sender_name: string
  body: string
  read_at: string | null
  created_at: string
}
