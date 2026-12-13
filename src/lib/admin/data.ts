import type { SupabaseClient } from '@supabase/supabase-js'
import {
  INQUIRY_STATUSES,
  REGISTRATION_STATUSES,
  type Inquiry,
  type InquiryStatus,
  type Registration,
  type RegistrationStatus,
} from '../../types/admin.ts'
import { sanitizeSearch } from './access.ts'

export const ADMIN_PAGE_SIZE = 20

export interface ListQuery {
  status?: string
  search?: string
  page?: number
}

export interface ListResult<Row> {
  rows: Row[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export class AdminDataError extends Error {}

const INQUIRY_SEARCH_COLUMNS = ['parent_name', 'child_name', 'phone_number', 'email']
const REGISTRATION_SEARCH_COLUMNS = [
  'registration_number',
  'parent_name',
  'parent_phone',
  'child_full_name',
]

/* The injected client keeps this layer unit-testable with a stub and lets
   callers decide between service-role (production) or a fake (tests). */
type QueryClient = Pick<SupabaseClient, 'from'>

interface Page<Row> {
  rows: Row[]
  total: number
  pageCount: number
}

/* Runs a filtered/ranged select; when the requested page is past the last
   page, re-queries the real last page so callers never render an empty
   "page N of M" state. */
async function selectPage<Row>(
  build: () => {
    range: (from: number, to: number) => PromiseLike<{
      data: Row[] | null
      error: { message: string } | null
      count: number | null
    }>
  },
  page: number,
  pageSize: number
): Promise<Page<Row>> {
  const fetchRange = async (p: number) => {
    const from = (p - 1) * pageSize
    const { data, error, count } = await build().range(from, from + pageSize - 1)
    if (error) throw new AdminDataError(error.message)
    return { rows: data ?? [], total: count ?? 0 }
  }
  let { rows, total } = await fetchRange(page)
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  if (page > pageCount) {
    const again = await fetchRange(pageCount)
    rows = again.rows
    total = again.total
    return { rows, total, pageCount }
  }
  return { rows, total, pageCount: Math.max(1, pageCount) }
}

/* Shared filter application: list pages page through this with `selectPage`,
   CSV exports take the same filters but a single bounded range. */
function filteredInquiries(client: QueryClient, status: string | undefined, term: string) {
  let query = client
    .from('inquiries')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
  if (status) query = query.eq('status', status)
  if (term) {
    query = query.or(INQUIRY_SEARCH_COLUMNS.map((c) => `${c}.ilike.%${term}%`).join(','))
  }
  return query
}

function filteredRegistrations(client: QueryClient, status: string | undefined, term: string) {
  let query = client
    .from('registrations')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
  if (status) query = query.eq('status', status)
  if (term) {
    query = query.or(REGISTRATION_SEARCH_COLUMNS.map((c) => `${c}.ilike.%${term}%`).join(','))
  }
  return query
}

export async function listInquiries(
  client: QueryClient,
  { status, search, page = 1 }: ListQuery,
  pageSize = ADMIN_PAGE_SIZE
): Promise<ListResult<Inquiry>> {
  const term = sanitizeSearch(search ?? '')
  const result = await selectPage<Inquiry>(
    () => filteredInquiries(client, status, term),
    page,
    pageSize
  )
  return { ...result, page: Math.min(page, result.pageCount), pageSize }
}

export async function getInquiry(client: QueryClient, id: string): Promise<Inquiry | null> {
  const { data, error } = await client.from('inquiries').select('*').eq('id', id).maybeSingle()
  if (error) throw new AdminDataError(error.message)
  return (data as Inquiry | null) ?? null
}

export async function updateInquiryStatus(
  client: QueryClient,
  id: string,
  status: InquiryStatus
): Promise<void> {
  if (!INQUIRY_STATUSES.includes(status)) {
    throw new AdminDataError(`Status inquiry tidak dikenal: ${status}`)
  }
  const { error } = await client.from('inquiries').update({ status }).eq('id', id)
  if (error) throw new AdminDataError(error.message)
}

export async function listRegistrations(
  client: QueryClient,
  { status, search, page = 1 }: ListQuery,
  pageSize = ADMIN_PAGE_SIZE
): Promise<ListResult<Registration>> {
  const term = sanitizeSearch(search ?? '')
  const result = await selectPage<Registration>(
    () => filteredRegistrations(client, status, term),
    page,
    pageSize
  )
  return { ...result, page: Math.min(page, result.pageCount), pageSize }
}

export async function getRegistration(
  client: QueryClient,
  id: string
): Promise<Registration | null> {
  const { data, error } = await client
    .from('registrations')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new AdminDataError(error.message)
  return (data as Registration | null) ?? null
}

export async function updateRegistrationStatus(
  client: QueryClient,
  id: string,
  status: RegistrationStatus
): Promise<void> {
  if (!REGISTRATION_STATUSES.includes(status)) {
    throw new AdminDataError(`Status registrasi tidak dikenal: ${status}`)
  }
  const { error } = await client.from('registrations').update({ status }).eq('id', id)
  if (error) throw new AdminDataError(error.message)
}

/* Single bounded read for CSV export — the filtered query minus pagination,
   hard-capped so a huge table cannot turn an export into a memory problem. */
export const EXPORT_MAX_ROWS = 5000

export async function exportInquiries(
  client: QueryClient,
  { status, search }: ListQuery
): Promise<Inquiry[]> {
  const term = sanitizeSearch(search ?? '')
  const { data, error } = await filteredInquiries(client, status, term).range(
    0,
    EXPORT_MAX_ROWS - 1
  )
  if (error) throw new AdminDataError(error.message)
  return (data ?? []) as Inquiry[]
}

export async function exportRegistrations(
  client: QueryClient,
  { status, search }: ListQuery
): Promise<Registration[]> {
  const term = sanitizeSearch(search ?? '')
  const { data, error } = await filteredRegistrations(client, status, term).range(
    0,
    EXPORT_MAX_ROWS - 1
  )
  if (error) throw new AdminDataError(error.message)
  return (data ?? []) as Registration[]
}

/* Dashboard summary: counts are cheap here because applicant tables are
   small; one row-less query per table keeps it two round-trips. */
export interface StatusCount {
  status: string
  count: number
}

export async function countByStatus(
  client: QueryClient,
  table: 'inquiries' | 'registrations'
): Promise<{ total: number; byStatus: StatusCount[] }> {
  const { data, error, count } = await client.from(table).select('status', { count: 'exact' })
  if (error) throw new AdminDataError(error.message)
  const tally = new Map<string, number>()
  for (const row of (data ?? []) as { status: string }[]) {
    tally.set(row.status, (tally.get(row.status) ?? 0) + 1)
  }
  return {
    total: count ?? 0,
    byStatus: [...tally.entries()].map(([status, n]) => ({ status, count: n })),
  }
}
