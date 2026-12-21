import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  MessageRecipient,
  MessageThreadDetail,
  ParentThreadItem,
  StaffThreadItem,
  ThreadMessage,
} from '@/types/message'

export class MessagingDataError extends Error {}

/* Every read goes through the migration-22 SECURITY DEFINER RPCs — they
   resolve display names (staff rows a parent/guru cannot join) and enforce
   the caller's audience internally, returning zero rows to anyone outside
   it. The raw tables stay protected by their own RLS policies. */
type QueryClient = Pick<SupabaseClient, 'from'> & Partial<Pick<SupabaseClient, 'rpc'>>

export async function listParentRecipients(client: QueryClient): Promise<MessageRecipient[]> {
  if (!client.rpc) return []
  const { data, error } = await client.rpc('parent_message_recipients')
  if (error) throw new MessagingDataError(error.message)
  return (data ?? []) as MessageRecipient[]
}

export async function listParentThreads(client: QueryClient): Promise<ParentThreadItem[]> {
  if (!client.rpc) return []
  const { data, error } = await client.rpc('parent_message_threads')
  if (error) throw new MessagingDataError(error.message)
  return (data ?? []) as ParentThreadItem[]
}

export async function listStaffThreads(client: QueryClient): Promise<StaffThreadItem[]> {
  if (!client.rpc) return []
  const { data, error } = await client.rpc('staff_message_threads')
  if (error) throw new MessagingDataError(error.message)
  return (data ?? []) as StaffThreadItem[]
}

/* Header facts for one thread — null when the thread does not exist or the
   caller may not see it (the RPC returns zero rows either way). */
export async function getThreadDetail(
  client: QueryClient,
  threadId: string
): Promise<MessageThreadDetail | null> {
  if (!client.rpc) return null
  const { data, error } = await client.rpc('message_thread_detail', {
    p_thread_id: threadId,
  })
  if (error) throw new MessagingDataError(error.message)
  return ((data ?? []) as MessageThreadDetail[])[0] ?? null
}

export async function listThreadMessages(
  client: QueryClient,
  threadId: string
): Promise<ThreadMessage[]> {
  if (!client.rpc) return []
  const { data, error } = await client.rpc('message_thread_messages', {
    p_thread_id: threadId,
  })
  if (error) throw new MessagingDataError(error.message)
  return (data ?? []) as ThreadMessage[]
}

export async function getUnreadMessageCount(client: QueryClient): Promise<number> {
  if (!client.rpc) return 0
  const { data, error } = await client.rpc('message_unread_count')
  if (error) throw new MessagingDataError(error.message)
  return typeof data === 'number' ? data : 0
}
