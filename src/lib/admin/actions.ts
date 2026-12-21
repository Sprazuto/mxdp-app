'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { Resend } from 'resend'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import {
  checkLoginRateLimit,
  checkRateLimitDistributed,
  getClientIpFromHeaders,
} from '@/lib/rate-limit'
import { requireAdmin } from './auth'
import { isAdminEmail, isUuid } from './access'
import {
  AdminDataError,
  getInquiry,
  getRegistration,
  updateInquiryStatus,
  updateRegistrationStatus,
} from './data'
import {
  deleteAttendance,
  parseAttendanceInput,
  saveAttendance,
} from './attendance'
import {
  createDocumentSignedUrl,
  deleteRegistrationDocument,
  getRegistrationDocument,
} from './documents'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
  formatDate,
  INQUIRY_STATUS_LABELS,
  REGISTRATION_STATUS_LABELS,
} from './format'
import {
  findAuthUserByEmail,
  linkParentToRegistration,
  resolveOnboardingTarget,
  unlinkParentFromRegistration,
} from './parents'
import {
  buildOnboardingConfirmUrl,
  buildOnboardingDeliveryMessage,
  type OnboardingLinkType,
} from '@/lib/parent/onboarding'
import { PARENT_SET_PASSWORD_PATH } from '@/lib/parent/access'
import { resolveSiteUrl } from '@/lib/site'
import {
  buildStatusEmailHtml,
  buildStatusEmailSubject,
  buildStatusMessage,
  canEmailParent,
  waMessageHref,
  type NotifyTarget,
} from './notify'
import {
  ATTENDANCE_NOTIFY_WINDOW_MS,
  attendanceNotifyKey,
  buildAttendanceEmail,
} from '@/lib/notify/events'
import { sendOperationalEmail } from '@/lib/notify/send'
import {
  canSendWhatsapp,
  sendOperationalWhatsapp,
} from '@/lib/whatsapp/gateway'
import { buildAttendanceMessage } from '@/lib/whatsapp/notify'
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

  // App-level login throttle — GoTrue rate-limits /token by the serverless
  // egress IP, which does not isolate a brute-forcer. Keyed on the
  // normalized submitted email (hashed for the distributed store) plus the
  // trusted client IP; a denied attempt never reaches Supabase Auth.
  const throttle = await checkLoginRateLimit(
    email,
    getClientIpFromHeaders(await headers())
  )
  if (throttle.degraded) {
    console.warn('[admin-login] distributed login limiter unavailable; decision is instance-local only')
  }
  if (!throttle.allowed) {
    return { error: 'Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit.' }
  }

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
   phone. The admin types the auth account's email or — whenever email
   matching is ambiguous or the bounded scan cannot cover every account —
   its exact User ID (UUID from Authentication → Users). Email matches
   must be exactly one account; two same-email accounts never get a
   first-match guess. */
export async function parentLinkAction(
  _prev: ParentLinkState,
  formData: FormData
): Promise<ParentLinkState> {
  const admin = await requireAdmin()
  const intent = String(formData.get('intent') ?? '')
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  // Format gate before PostgREST — a malformed id must become a form error,
  // not a 500 from "invalid input syntax" bubbling out of getRegistration.
  if (!isUuid(registrationId)) {
    return { ok: false, error: 'Registrasi tidak valid.', message: null }
  }

  const client = createServiceRoleClient()
  let registration
  try {
    registration = await getRegistration(client, registrationId)
  } catch (e) {
    return {
      ok: false,
      error: e instanceof AdminDataError ? e.message : 'Gagal memuat registrasi.',
      message: null,
    }
  }
  if (!registration) {
    return { ok: false, error: 'Registrasi tidak ditemukan.', message: null }
  }

  if (intent === 'link') {
    const email = String(formData.get('email') ?? '').trim()
    const parentUserId = String(formData.get('parentUserId') ?? '').trim()
    if (!email && !parentUserId) {
      return { ok: false, error: 'Isi email akun atau User ID orang tua.', message: null }
    }
    let user: { id: string; email?: string | null }
    try {
      if (parentUserId) {
        // Explicit UUID linking — the fallback when email matching is
        // ambiguous or the bounded user scan is incomplete. The account
        // must resolve in Auth before it can be linked.
        if (!isUuid(parentUserId)) {
          return { ok: false, error: 'User ID harus berupa UUID.', message: null }
        }
        const { data, error } = await client.auth.admin.getUserById(parentUserId)
        if (error || !data?.user) {
          return { ok: false, error: 'User ID tidak ditemukan di Supabase Auth.', message: null }
        }
        user = data.user
      } else {
        const lookup = await findAuthUserByEmail(client, email)
        if (lookup.kind === 'none') {
          return {
            ok: false,
            error:
              'Akun orang tua tidak ditemukan. Buat akun di Supabase Auth ' +
              '(Authentication → Users → Add user), lalu tautkan ulang.',
            message: null,
          }
        }
        if (lookup.kind === 'ambiguous') {
          return {
            ok: false,
            error:
              `${lookup.count} akun memakai email ini — tautkan dengan User ID ` +
              '(Authentication → Users → salin UUID) supaya akun yang benar terpilih.',
            message: null,
          }
        }
        if (lookup.kind === 'incomplete') {
          return {
            ok: false,
            error:
              'Pencarian akun tidak mencakup semua pengguna (>500 akun). ' +
              'Tautkan dengan User ID (Authentication → Users → salin UUID).',
            message: null,
          }
        }
        user = lookup.user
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
      // Show the resolved account (email when known, else its UUID) so the
      // admin sees exactly which auth user was linked.
      message: `Akun ${user.email ?? user.id} tertaut ke ${registration.registration_number}.`,
    }
  }

  if (intent === 'unlink') {
    const parentUserId = String(formData.get('parentUserId') ?? '').trim()
    if (!isUuid(parentUserId)) {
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

export interface ParentOnboardingLinkState {
  ok: boolean
  error: string | null
  /* The resolved target, shown to the admin for explicit confirmation
     BEFORE any credential is minted. Display state only — the confirm
     submit re-resolves from the posted identifiers, never trusts this. */
  pending: {
    kind: OnboardingLinkType
    email: string
    userId: string | null
    registrationNumber: string
  } | null
  /* The one-time credential handoff shown ONCE to the admin. The raw token
     lives only in this URL inside the action response — never written to a
     table, never logged. */
  grant: {
    url: string
    message: string
    /* Prefilled wa.me deep link for the registration's own WhatsApp number,
     * or null when the record carries no phone. Safe to build BECAUSE the
     * link's GET never redeems (see /auth/confirm) — a platform preview
     * fetch only renders the interstitial. */
    waHref: string | null
    userId: string
    email: string | null
    kind: OnboardingLinkType
  } | null
}

/* Admin-issued invite/recovery link — the ONLY way a parent gets portal
   credentials. Two explicit steps: "resolve" shows the exact account the
   request would act on; "confirm" (verified-recipient checkbox required)
   re-resolves server-side and only then mints the single-use link.
   Delivery is out-of-band by hand: the URL is a bearer credential, shown
   once in a dialog with a copy + prefilled wa.me handoff — a WhatsApp
   link-preview fetch is harmless because /pendaftaran/atur-sandi and
   /auth/confirm never redeem a token on GET.
   - New account  → generateLink('invite') creates the auth user; when the
     registration carries a verified parent email only that address may be
     targeted.
   - Existing one → generateLink('recovery') — requires the account to be
     already linked to THIS registration; admin accounts are refused.
   Linking the account to THIS registration remains a separate, explicit
   admin decision — nothing here auto-links by email/phone. */
export async function parentOnboardingAction(
  _prev: ParentOnboardingLinkState,
  formData: FormData
): Promise<ParentOnboardingLinkState> {
  const fail = (
    error: string,
    pending: ParentOnboardingLinkState['pending'] = null
  ): ParentOnboardingLinkState => ({ ok: false, error, pending, grant: null })

  const admin = await requireAdmin()
  const intent = String(formData.get('intent') ?? 'resolve')
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  if (!isUuid(registrationId)) {
    return fail('Registrasi tidak valid.')
  }
  const email = String(formData.get('email') ?? '').trim()
  const parentUserId = String(formData.get('parentUserId') ?? '').trim()
  if (!email && !parentUserId) {
    return fail('Isi email akun atau User ID orang tua.')
  }

  const client = createServiceRoleClient()
  let registration
  try {
    registration = await getRegistration(client, registrationId)
  } catch (e) {
    return fail(
      e instanceof AdminDataError ? e.message : 'Gagal memuat registrasi.'
    )
  }
  if (!registration) {
    return fail('Registrasi tidak ditemukan.')
  }

  // Bounded per admin — a compromised/admin-misuse loop cannot mint links
  // unboundedly without tripping the distributed limiter.
  const throttle = await checkRateLimitDistributed(
    `admin-onboard:${admin.id}`,
    20,
    10 * 60 * 1000
  )
  if (throttle.degraded) {
    console.warn('[admin-onboarding] distributed limiter unavailable; decision is instance-local only')
  }
  if (!throttle.allowed) {
    return fail('Terlalu banyak tautan dibuat. Coba lagi dalam beberapa menit.')
  }

  let target
  try {
    target = await resolveOnboardingTarget(
      client,
      registration,
      email,
      parentUserId
    )
  } catch (e) {
    return fail(
      e instanceof AdminDataError ? e.message : 'Gagal memeriksa akun.'
    )
  }
  if (!target.ok) {
    return fail(target.error)
  }

  const pending = {
    kind: target.kind,
    email: target.email,
    userId: target.userId,
    registrationNumber: registration.registration_number,
  }

  // Step 1 — resolve only: show the target, mint nothing.
  if (intent !== 'confirm') {
    return { ok: true, error: null, pending, grant: null }
  }
  // Step 2 — explicit verified-recipient confirmation is mandatory; the
  // admin must affirm the channel out loud before a bearer credential
  // exists.
  if (String(formData.get('verified')) !== 'on') {
    return fail(
      'Centang dulu konfirmasi bahwa penerima sudah diverifikasi lewat kanal resmi.',
      pending
    )
  }

  // generateLink performs the GoTrue-side work: 'invite' creates the auth
  // user, 'recovery' requires it to exist. The returned hashed_token is
  // single-use and expires server-side — we only embed it in OUR
  // /pendaftaran/atur-sandi URL. redirectTo points at the same route so a
  // Supabase-side action_link redirect would land there too; it must be on
  // the project's auth allowlist (see docs/NEW-CLIENT.md).
  const origin = resolveSiteUrl()
  const { data, error } = await client.auth.admin.generateLink(
    target.kind === 'invite'
      ? {
          type: 'invite',
          email: target.email,
          options: { redirectTo: `${origin}${PARENT_SET_PASSWORD_PATH}` },
        }
      : {
          type: 'recovery',
          email: target.email,
          options: { redirectTo: `${origin}${PARENT_SET_PASSWORD_PATH}` },
        }
  )
  if (error || !data?.properties?.hashed_token || !data.user) {
    console.error('[admin-onboarding] generateLink failed:', error?.message ?? 'no token returned')
    return fail('Gagal membuat tautan. Coba lagi.', pending)
  }
  const url = buildOnboardingConfirmUrl(origin, {
    tokenHash: data.properties.hashed_token,
    type: target.kind,
  })
  const site = await getSite()
  const message = buildOnboardingDeliveryMessage(site.fullName, url, target.kind)

  return {
    ok: true,
    error: null,
    pending: null,
    grant: {
      url,
      message,
      waHref: registration.parent_phone.trim()
        ? waMessageHref(registration.parent_phone, message)
        : null,
      userId: data.user.id,
      email: data.user.email ?? target.email,
      kind: target.kind,
    },
  }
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

export interface AttendanceEntryState {
  ok: boolean
  error: string | null
  message: string | null
}

/* Admin attendance workflow (migration 09). The ONLY write path for
   attendance_entries — parents have no INSERT/UPDATE/DELETE grant or
   policy, so this service-role write after requireAdmin() is the whole
   surface. intents:
     'save'   → one row per (registration, date, session): creating a new
                key inserts, re-saving an existing key updates it — edits
                never duplicate a day.
     'delete' → remove one entry, scoped by its registration_id so a forged
                entry id cannot reach another child's row.
   The registration must resolve first — a wrong-UUID id becomes a clean
   form error, not a PostgREST 500, and attendance for a deleted/unknown
   registration is refused outright. */
export async function attendanceEntryAction(
  _prev: AttendanceEntryState,
  formData: FormData
): Promise<AttendanceEntryState> {
  const fail = (error: string): AttendanceEntryState => ({
    ok: false,
    error,
    message: null,
  })

  const admin = await requireAdmin()
  const intent = String(formData.get('intent') ?? '')
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  if (!isUuid(registrationId)) {
    return fail('Registrasi tidak valid.')
  }

  const client = createServiceRoleClient()
  let registration
  try {
    registration = await getRegistration(client, registrationId)
  } catch (e) {
    return fail(
      e instanceof AdminDataError ? e.message : 'Gagal memuat registrasi.'
    )
  }
  if (!registration) {
    return fail('Registrasi tidak ditemukan.')
  }

  if (intent === 'delete') {
    const entryId = String(formData.get('entryId') ?? '').trim()
    if (!isUuid(entryId)) {
      return fail('Catatan kehadiran tidak valid.')
    }
    try {
      await deleteAttendance(client, registrationId, entryId)
    } catch (e) {
      return fail(
        e instanceof AdminDataError ? e.message : 'Gagal menghapus catatan.'
      )
    }
    revalidatePath(`/admin/registrations/${registrationId}`)
    return { ok: true, error: null, message: 'Catatan kehadiran dihapus.' }
  }

  if (intent !== 'save') {
    return fail('Aksi tidak dikenal.')
  }

  const parsed = parseAttendanceInput({
    date: String(formData.get('attendanceDate') ?? ''),
    session: String(formData.get('session') ?? ''),
    status: String(formData.get('status') ?? ''),
    notes: String(formData.get('notes') ?? ''),
  })
  if (!parsed.ok) {
    return fail(parsed.error)
  }
  try {
    await saveAttendance(client, registrationId, parsed.value, admin.id)
  } catch (e) {
    return fail(
      e instanceof AdminDataError ? e.message : 'Gagal menyimpan kehadiran.'
    )
  }
  revalidatePath(`/admin/registrations/${registrationId}`)
  // Parent email on the committed attendance fact — one per
  // (registration, date, session, status); re-saving the identical state
  // is deduped, a status correction produces a new fact and a new mail.
  // Failures log only; the saved entry is already the committed result.
  try {
    const site = await getSite()
    const built = buildAttendanceEmail(site.fullName, {
      parentName: registration.parent_name,
      childName: registration.child_full_name,
      registrationNumber: registration.registration_number,
      date: parsed.value.attendance_date,
      session: parsed.value.session,
      status: parsed.value.status,
      notes: parsed.value.notes,
    })
    const dedupeKey = attendanceNotifyKey(
      registrationId,
      parsed.value.attendance_date,
      parsed.value.session,
      parsed.value.status
    )
    const outcome = await sendOperationalEmail({
      to: registration.parent_email,
      subject: built.subject,
      html: built.html,
      dedupeKey,
      dedupeWindowMs: ATTENDANCE_NOTIFY_WINDOW_MS,
    })
    if (outcome !== 'sent') {
      console.warn(
        `[admin] attendance email for ${registration.registration_number}: ${outcome}`
      )
    }
    /* Optional WhatsApp channel — OFF unless WA_GATEWAY_* env is configured;
       namespaced dedupe keeps it independent from the email send. */
    if (canSendWhatsapp(process.env, registration.parent_phone)) {
      const waOutcome = await sendOperationalWhatsapp({
        to: registration.parent_phone,
        message: buildAttendanceMessage({
          siteName: site.fullName,
          parentName: registration.parent_name,
          childName: registration.child_full_name,
          dateLabel: formatDate(parsed.value.attendance_date),
          sessionLabel: ATTENDANCE_SESSION_LABELS[parsed.value.session],
          statusLabel: ATTENDANCE_STATUS_LABELS[parsed.value.status],
          notes: parsed.value.notes,
        }),
        dedupeKey,
        dedupeWindowMs: ATTENDANCE_NOTIFY_WINDOW_MS,
      })
      if (waOutcome !== 'sent') {
        console.warn(
          `[admin] attendance whatsapp for ${registration.registration_number}: ${waOutcome}`
        )
      }
    }
  } catch (e) {
    console.error('[admin] attendance notification failed:', e)
  }
  return { ok: true, error: null, message: 'Kehadiran tersimpan.' }
}
