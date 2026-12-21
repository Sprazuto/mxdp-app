import type { NextRequest } from 'next/server'
import { requireStaffRole } from '@/lib/staff/auth'
import { STAFF_LEADER_ROLES, todayWibIso } from '@/lib/staff/access'
import { createServiceRoleClient } from '@/lib/supabase/service'
import {
  csvDocument,
  monthToDateRange,
  parseDateRange,
  renderPrintableReport,
  reportResponse,
} from '@/lib/export/core'
import { buildFinanceReport, financeSubtitle } from '@/lib/export/finance'

/* GET /staf/export/keuangan?from=&to=&format=csv|html
   Leader-only: requireStaffRole redirects guru/parents/anon before any
   read. The reads then use the service role deliberately — migration 08
   grants invoice SELECTs to linked parents only, so a staff session's own
   auth client would return an empty ledger; the leader gate above is the
   authorization boundary here, the same trust level the admin-fallback
   session already operates at. */
export async function GET(request: NextRequest) {
  await requireStaffRole(STAFF_LEADER_ROLES)
  const sp = request.nextUrl.searchParams

  const today = todayWibIso()
  const fallback = monthToDateRange(today)
  const range = parseDateRange(
    sp.get('from') || fallback.from,
    sp.get('to') || fallback.to
  )
  if (!range.ok) return new Response(range.error, { status: 400 })

  try {
    const report = await buildFinanceReport(
      createServiceRoleClient(),
      range.value,
      today
    )
    const subtitle = financeSubtitle(range.value)
    return reportResponse(
      sp.get('format') ?? '',
      'rekap-keuangan',
      csvDocument(report.sections),
      renderPrintableReport({
        title: 'Rekap Keuangan',
        subtitle,
        sections: report.sections,
        generatedAt: new Date(),
      })
    )
  } catch (e) {
    console.error('[staf] finance export failed:', e)
    return new Response('Gagal mengekspor data.', { status: 500 })
  }
}
