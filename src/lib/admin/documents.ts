import type { SupabaseClient } from '@supabase/supabase-js'
import type { RegistrationDocument } from '../../types/admin.ts'
import { AdminDataError } from './data.ts'

export const DOCUMENTS_BUCKET = 'ppdb-documents'

/* Spec calls for a 60-second signed URL minted on demand — never pre-rendered
   into document lists because the objects live in a private bucket. */
export const SIGNED_URL_TTL_SECONDS = 60

type QueryClient = Pick<SupabaseClient, 'from'>
type StorageClient = Pick<SupabaseClient, 'from' | 'storage'>

/* Migration 05 may not be applied yet while the sibling worker ships it —
   a missing table must read as an empty list, not a crashed detail page.
   PostgREST reports PGRST205 ("not in the schema cache"), Postgres 42P01. */
function isMissingTable(error: { code?: string; message: string }): boolean {
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    (/registration_documents/.test(error.message) &&
      /not find|does not exist|schema cache/i.test(error.message))
  )
}

export async function listRegistrationDocuments(
  client: QueryClient,
  registrationId: string
): Promise<RegistrationDocument[]> {
  const { data, error } = await client
    .from('registration_documents')
    .select('*')
    .eq('registration_id', registrationId)
    .order('created_at', { ascending: false })
  if (error) {
    if (isMissingTable(error)) return []
    throw new AdminDataError(error.message)
  }
  return (data ?? []) as RegistrationDocument[]
}

export async function getRegistrationDocument(
  client: QueryClient,
  id: string
): Promise<RegistrationDocument | null> {
  const { data, error } = await client
    .from('registration_documents')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new AdminDataError(error.message)
  return (data as RegistrationDocument | null) ?? null
}

export async function createDocumentSignedUrl(
  client: StorageClient,
  storagePath: string
): Promise<string> {
  const { data, error } = await client.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS, { download: true })
  if (error || !data?.signedUrl) {
    throw new AdminDataError(error?.message ?? 'Gagal membuat tautan unduhan.')
  }
  return data.signedUrl
}

export async function deleteRegistrationDocument(
  client: StorageClient,
  doc: RegistrationDocument
): Promise<void> {
  const { error: storageError } = await client.storage
    .from(DOCUMENTS_BUCKET)
    .remove([doc.storage_path])
  if (storageError) throw new AdminDataError(storageError.message)
  const { error } = await client.from('registration_documents').delete().eq('id', doc.id)
  if (error) throw new AdminDataError(error.message)
}
