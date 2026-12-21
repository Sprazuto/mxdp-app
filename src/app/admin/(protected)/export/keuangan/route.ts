import type { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { todayWibIso } from '@/lib/staff/access'
import {
  csvDocument,
  monthToDateRange,
  parseDateRange,
  renderPrintableReport,
  reportResponse,
} from '@/lib/export/core'
import { buildFinanceReport, financeSubtitle } from '@/lib/export/finance'

/* GET /admin/export/keuangan?from=&to=&format=csv|html
   Same finance recap the staff portal serves leaders — here behind
   requireAdmin (ADMIN_EMAILS allowlist) for the /admin/billing surface. */
export async function GET(request: NextRequest) {
  await requireAdmin()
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
    console.error('[admin] finance export failed:', e)
    return new Response('Gagal mengekspor data.', { status: 500 })
  }
}
