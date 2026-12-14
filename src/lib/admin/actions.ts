'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { Resend } from 'resend'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import { requireAdmin } from './auth'
import { isAdminEmail } from './access'
import {
  AdminDataError,
  getInquiry,
  getRegistration,
  updateInquiryStatus,
  updateRegistrationStatus,
} from './data'
import {
  createDocumentSignedUrl,
  deleteRegistrationDocument,
  getRegistrationDocument,
} from './documents'
import { INQUIRY_STATUS_LABELS, REGISTRATION_STATUS_LABELS } from './format'
import {
  findAuthUserByEmail,
  linkParentToRegistration,
  unlinkParentFromRegistration,
} from './parents'
import {
  buildStatusEmailHtml,
  buildStatusEmailSubject,
  buildStatusMessage,
  canEmailParent,
  waMessageHref,
  type NotifyTarget,
} from './notify'
import type {
  InquiryStatus,
  RegistrationStatus,
} from '@/types/admin'

export interface LoginState {
  error: string | null
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  if (!email || !password) return { error: 'Email dan kata sandi wajib diisi.' }
  if (!isSupabaseConfigured()) return { error: 'Layanan belum dikonfigurasi.' }

  const supabase = await createSupabaseAuthClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error: 'Email atau kata sandi salah.' }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    await supabase.auth.signOut()
    return { error: 'Akun ini tidak memiliki akses Panel Admin.' }
  }
  redirect('/admin')
}

export async function signOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseAuthClient()
    await supabase.auth.signOut()
  }
  redirect('/admin/login')
}

export type EmailOutcome = 'sent' | 'skipped' | 'failed' | null

export interface UpdateStatusState {
  ok: boolean
  error: string | null
  /* Prefilled wa.me link shown right after a successful update — always
     offered, built server-side so the message carries the site name. */
  waHref: string | null
  emailOutcome: EmailOutcome
}

async function sendStatusEmail(
  target: NotifyTarget,
  statusLabel: string,
  status: string,
  siteName: string
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.RESEND_FROM_EMAIL
  if (!apiKey || !from || !target.email) return false
  try {
    const resend = new Resend(apiKey)
    const { error } = await resend.emails.send({
      from,
      to: target.email,
      subject: buildStatusEmailSubject(target, statusLabel),
      html: buildStatusEmailHtml(siteName, target, statusLabel, status),
    })
    if (error) {
      console.error('[admin] status email failed:', error.message)
      return false
    }
    return true
  } catch (e) {
    console.error('[admin] status email error:', e)
    return false
  }
}

async function notifyResult(
  target: NotifyTarget,
  status: string,
  notifyEmail: boolean
): Promise<Pick<UpdateStatusState, 'waHref' | 'emailOutcome'>> {
  const labels: Record<string, string> =
    target.kind === 'registration' ? REGISTRATION_STATUS_LABELS : INQUIRY_STATUS_LABELS
  const statusLabel = labels[status] ?? status
  const site = await getSite()
  const waLink = waMessageHref(
    target.phone,
    buildStatusMessage(site.fullName, target, statusLabel, status)
  )
  if (!notifyEmail) return { waHref: waLink, emailOutcome: null }
  if (!canEmailParent(process.env, target.email)) {
    console.warn(
      `[admin] status email skipped for ${target.kind} ${target.ref || target.parentName}: ` +
        'Resend is not configured or the record has no email'
    )
    return { waHref: waLink, emailOutcome: 'skipped' }
  }
  const sent = await sendStatusEmail(target, statusLabel, status, site.fullName)
  return { waHref: waLink, emailOutcome: sent ? 'sent' : 'failed' }
}

function statusError(e: unknown): string {
  return e instanceof AdminDataError ? e.message : 'Gagal memperbarui status.'
}

/* The status update is the committed fact; notification building happens
   after and can never turn a successful save into an error state. */
export async function updateInquiryStatusAction(
  id: string,
  status: string,
  opts?: { notifyEmail?: boolean }
): Promise<UpdateStatusState> {
  await requireAdmin()
  const client = createServiceRoleClient()
  try {
    await updateInquiryStatus(client, id, status as InquiryStatus)
  } catch (e) {
    return { ok: false, error: statusError(e), waHref: null, emailOutcome: null }
  }
  revalidatePath('/admin/inquiries')
  revalidatePath(`/admin/inquiries/${id}`)

  let notify: Pick<UpdateStatusState, 'waHref' | 'emailOutcome'> = {
    waHref: null,
    emailOutcome: null,
  }
  try {
    const inquiry = await getInquiry(client, id)
    if (inquiry) {
      notify = await notifyResult(
        {
          kind: 'inquiry',
          ref: inquiry.id,
          parentName: inquiry.parent_name,
          email: inquiry.email,
          phone: inquiry.phone_number,
        },
        status,
        opts?.notifyEmail === true
      )
    }
  } catch (e) {
    console.error('[admin] notification build failed:', e)
  }
  return { ok: true, error: null, ...notify }
}

export async function updateRegistrationStatusAction(
  id: string,
  status: string,
  opts?: { notifyEmail?: boolean }
): Promise<UpdateStatusState> {
  await requireAdmin()
  const client = createServiceRoleClient()
  try {
    await updateRegistrationStatus(client, id, status as RegistrationStatus)
  } catch (e) {
    return { ok: false, error: statusError(e), waHref: null, emailOutcome: null }
  }
  revalidatePath('/admin/registrations')
  revalidatePath(`/admin/registrations/${id}`)

  let notify: Pick<UpdateStatusState, 'waHref' | 'emailOutcome'> = {
    waHref: null,
    emailOutcome: null,
  }
  try {
    const registration = await getRegistration(client, id)
    if (registration) {
      notify = await notifyResult(
        {
          kind: 'registration',
          ref: registration.registration_number,
          parentName: registration.parent_name,
          email: registration.parent_email,
          phone: registration.parent_phone,
        },
        status,
        opts?.notifyEmail === true
      )
    }
  } catch (e) {
    console.error('[admin] notification build failed:', e)
  }
  return { ok: true, error: null, ...notify }
}

export interface ParentLinkState {
  ok: boolean
  error: string | null
  message: string | null
}

/* Admin-controlled parent linking — the ONLY path that connects an
   auth.users account to a registration for portal access (migration 07).
   No parent-facing claim flow exists: there is no signup, no invitation
   email, and nothing here matches on the registration's stored email or
   phone. The admin types the auth account's email; it is matched exactly
   (case-insensitive) against auth.users and the link row records which
   admin created it. */
export async function parentLinkAction(
  _prev: ParentLinkState,
  formData: FormData
): Promise<ParentLinkState> {
  const admin = await requireAdmin()
  const intent = String(formData.get('intent') ?? '')
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  if (!registrationId) return { ok: false, error: 'Registrasi tidak valid.', message: null }

  const client = createServiceRoleClient()
  const registration = await getRegistration(client, registrationId)
  if (!registration) {
    return { ok: false, error: 'Registrasi tidak ditemukan.', message: null }
  }

  if (intent === 'link') {
    const email = String(formData.get('email') ?? '').trim()
    if (!email) {
      return { ok: false, error: 'Email akun orang tua wajib diisi.', message: null }
    }
    try {
      const user = await findAuthUserByEmail(client, email)
      if (!user) {
        return {
          ok: false,
          error:
            'Akun orang tua tidak ditemukan. Buat akun di Supabase Auth ' +
            '(Authentication → Users → Add user), lalu tautkan ulang.',
          message: null,
        }
      }
      // Idempotent: re-linking the same pair is a no-op (PK conflict ignored).
      await linkParentToRegistration(client, registrationId, user.id, admin.id)
    } catch (e) {
      return {
        ok: false,
        error: e instanceof AdminDataError ? e.message : 'Gagal menautkan akun.',
        message: null,
      }
    }
    revalidatePath(`/admin/registrations/${registrationId}`)
    return {
      ok: true,
      error: null,
      message: `Akun ${email} tertaut ke ${registration.registration_number}.`,
    }
  }

  if (intent === 'unlink') {
    const parentUserId = String(formData.get('parentUserId') ?? '').trim()
    if (!parentUserId) {
      return { ok: false, error: 'Data tautan tidak valid.', message: null }
    }
    try {
      await unlinkParentFromRegistration(client, registrationId, parentUserId)
    } catch (e) {
      return {
        ok: false,
        error: e instanceof AdminDataError ? e.message : 'Gagal melepas tautan.',
        message: null,
      }
    }
    revalidatePath(`/admin/registrations/${registrationId}`)
    return { ok: true, error: null, message: 'Tautan akun dilepas.' }
  }

  return { ok: false, error: 'Aksi tidak dikenal.', message: null }
}

export interface DocumentActionState {
  ok: boolean
  error: string | null
  url?: string
}

/* Signed URLs are minted on demand (60 s TTL) so document lists never ship
   long-lived links to private PPDB files. */
export async function createDocumentDownloadUrlAction(
  documentId: string
): Promise<DocumentActionState> {
  await requireAdmin()
  try {
    const client = createServiceRoleClient()
    const doc = await getRegistrationDocument(client, documentId)
    if (!doc) return { ok: false, error: 'Dokumen tidak ditemukan.' }
    const url = await createDocumentSignedUrl(client, doc.storage_path)
    return { ok: true, error: null, url }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof AdminDataError ? e.message : 'Gagal membuat tautan unduhan.',
    }
  }
}

export async function deleteDocumentAction(documentId: string): Promise<DocumentActionState> {
  await requireAdmin()
  try {
    const client = createServiceRoleClient()
    const doc = await getRegistrationDocument(client, documentId)
    if (!doc) return { ok: false, error: 'Dokumen tidak ditemukan.' }
    await deleteRegistrationDocument(client, doc)
    revalidatePath(`/admin/registrations/${doc.registration_id}`)
    return { ok: true, error: null }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof AdminDataError ? e.message : 'Gagal menghapus dokumen.',
    }
  }
}
