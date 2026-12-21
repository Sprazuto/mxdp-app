import { NavLink as Link } from '@/components/nav-link'
import { ArrowLeft, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react'
import { queryString } from '@/lib/admin/format'
import { waHref } from '@/lib/admin/access'
import { hasWaNumber, waChatHref } from '@/lib/whatsapp/notify'

const CHIP_BY_STATUS: Record<string, string> = {
  NEW: 'mx-chip--pink',
  CONTACTED: 'mx-chip--sky',
  SCHEDULED: 'mx-chip--peach',
  VISITED: 'mx-chip--mint',
  CLOSED: 'mx-chip--lav',
  PENDING: 'mx-chip--peach',
  VERIFIED: 'mx-chip--sky',
  ACCEPTED: 'mx-chip--mint',
  REJECTED: 'mx-chip--pink',
  DRAFT: 'mx-chip--lav',
  SENT: 'mx-chip--sky',
  OVERDUE: 'mx-chip--peach',
  PAID: 'mx-chip--mint',
  VOID: 'mx-chip--pink',
  HADIR: 'mx-chip--mint',
  SAKIT: 'mx-chip--peach',
  IZIN: 'mx-chip--sky',
  CUTI: 'mx-chip--lav',
  ALPA: 'mx-chip--pink',
  APPROVED: 'mx-chip--mint',
  PUBLISHED: 'mx-chip--mint',
}

export function StatusChip({ status, label }: { status: string; label: string }) {
  return (
    <span className={`mx-chip ${CHIP_BY_STATUS[status] ?? ''}`} data-status={status}>
      {label}
    </span>
  )
}

/* "Hubungi via WA" — opens wa.me in a new tab with an optional prefilled
   message (child name + context, built server-side). Hidden when the record
   carries no usable digits so no dead wa.me/ link ever renders. */
export function WaLink({ phone, message }: { phone: string; message?: string }) {
  if (!hasWaNumber(phone)) return null
  const href = message ? waChatHref(phone, message) : waHref(phone)
  return (
    <a className="adm-wa" href={href} target="_blank" rel="noopener noreferrer">
      <MessageCircle aria-hidden="true" />
      <span>WhatsApp</span>
    </a>
  )
}

export function AdminPagination({
  basePath,
  page,
  pageCount,
  total,
  status,
  q,
}: {
  basePath: string
  page: number
  pageCount: number
  total: number
  status: string
  q: string
}) {
  if (pageCount <= 1 && total === 0) return null
  const href = (p: number) => `${basePath}${queryString({ status, q, page: p })}`
  return (
    <nav className="adm-pager" aria-label="Navigasi halaman">
      {page > 1 ? (
        <Link className="mx-btn mx-btn--ghost" href={href(page - 1)}>
          <ChevronLeft aria-hidden="true" /> Sebelumnya
        </Link>
      ) : (
        <span className="mx-btn mx-btn--ghost" aria-disabled="true">
          <ChevronLeft aria-hidden="true" /> Sebelumnya
        </span>
      )}
      <p className="adm-pager__info">
        Halaman {page} dari {pageCount} · {total} data
      </p>
      {page < pageCount ? (
        <Link className="mx-btn mx-btn--ghost" href={href(page + 1)}>
          Berikutnya <ChevronRight aria-hidden="true" />
        </Link>
      ) : (
        <span className="mx-btn mx-btn--ghost" aria-disabled="true">
          Berikutnya <ChevronRight aria-hidden="true" />
        </span>
      )}
    </nav>
  )
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link className="mx-link adm-back" href={href}>
      <ArrowLeft aria-hidden="true" /> {children}
    </Link>
  )
}
