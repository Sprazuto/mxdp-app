/* Shared report plumbing for the recap exports (/staf/export/* and
   /admin/export/keuangan). Pure — no next/* or supabase imports — so the
   range validation, CSV composition and printable-HTML rendering stay
   unit-testable under plain `node --test`. */
import { CSV_BOM, csvField, csvFileName } from '../admin/csv.ts'
import { isIsoDate } from '../billing/core.ts'

/* PostgREST failures from the export data layers — mirrors
   AdminDataError/BillingDataError but lives here so lib/export never
   drags next/* or @/ imports into the unit tests. */
export class ExportDataError extends Error {}

/* One school year is the largest recap anyone legitimately pulls; the cap
   keeps a hand-typed range from streaming an unbounded PostgREST scan. */
export const REPORT_RANGE_MAX_DAYS = 400

export interface DateRange {
  from: string
  to: string
}

export type RangeParse =
  | { ok: true; value: DateRange }
  | { ok: false; error: string }

function daySpan(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  )
}

/* Validates the ?from=&to= pair before it reaches PostgREST — real calendar
   dates, ordered, and bounded. Bad input is a 400, never a silent clamp. */
export function parseDateRange(fromRaw: string, toRaw: string): RangeParse {
  const from = fromRaw.trim()
  const to = toRaw.trim()
  if (!isIsoDate(from) || !isIsoDate(to)) {
    return { ok: false, error: 'Rentang tanggal tidak valid (YYYY-MM-DD).' }
  }
  if (from > to) {
    return { ok: false, error: 'Tanggal mulai harus sebelum tanggal akhir.' }
  }
  if (daySpan(from, to) > REPORT_RANGE_MAX_DAYS) {
    return {
      ok: false,
      error: `Rentang maksimal ${REPORT_RANGE_MAX_DAYS} hari.`,
    }
  }
  return { ok: true, value: { from, to } }
}

/* Default recap window when the caller omits ?from/&to: the current
   calendar month through today (the dates are already WIB-computed by the
   caller — the school runs on Jakarta business days). */
export function monthToDateRange(today: string): DateRange {
  return { from: `${today.slice(0, 7)}-01`, to: today }
}

/* ------------------------------------------------------------- document */

export interface ReportSection {
  /* Optional block header rendered as a lone first-column line in CSV and
     an <h2> in the printable HTML (e.g. "INVOICE" / "PEMBAYARAN"). */
  heading?: string
  headers: readonly string[]
  rows: readonly (readonly (string | number | null | undefined)[])[]
}

/* A report may carry more than one table (the finance recap is invoice +
   payment blocks): each section is its own header row + rows, separated by
   a blank line so Excel reads them as distinct blocks. */
export function csvDocument(sections: readonly ReportSection[]): string {
  const blocks = sections.map((section) => {
    const lines: string[] = []
    if (section.heading) lines.push(csvField(section.heading))
    for (const fields of [section.headers, ...section.rows]) {
      lines.push(fields.map(csvField).join(','))
    }
    return lines.join('\r\n')
  })
  return `${CSV_BOM}${blocks.join('\r\n\r\n')}\r\n`
}

/* ----------------------------------------------------------- printable */

export function escapeHtml(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value)
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/* The "PDF" path: a self-contained, print-friendly document — the browser's
   own Print → Save as PDF does the conversion, so no PDF library ships.
   Every cell passes through escapeHtml: report content is DB data. */
export function renderPrintableReport({
  title,
  subtitle,
  sections,
  generatedAt,
}: {
  title: string
  subtitle: string
  sections: readonly ReportSection[]
  generatedAt: Date
}): string {
  const body = sections
    .map((section) => {
      const head = section.headers
        .map((h) => `<th scope="col">${escapeHtml(h)}</th>`)
        .join('')
      const rows = section.rows
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
        )
        .join('')
      return `<section>${section.heading ? `<h2>${escapeHtml(section.heading)}</h2>` : ''}<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></section>`
    })
    .join('')
  const stamp = generatedAt.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  })
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 landscape; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1f2937; margin: 0; padding: 24px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .subtitle { margin: 0; color: #4b5563; font-size: 13px; }
  h2 { font-size: 14px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .04em; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  th, td { border: 1px solid #d1d5db; padding: 4px 7px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; }
  tr { break-inside: avoid; }
  footer { margin-top: 18px; color: #6b7280; font-size: 11px; }
  .print-btn { padding: 8px 14px; font: inherit; font-weight: 600; border: 1px solid #9ca3af; border-radius: 8px; background: #fff; cursor: pointer; }
  @media print { .print-btn { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<header>
  <div>
    <h1>${escapeHtml(title)}</h1>
    <p class="subtitle">${escapeHtml(subtitle)}</p>
  </div>
  <button class="print-btn" type="button" onclick="window.print()">Cetak / Simpan sebagai PDF</button>
</header>
${body}
<footer>Dicetak ${escapeHtml(stamp)} WIB — dokumen internal, hanya untuk keperluan administrasi sekolah.</footer>
<script>window.addEventListener('load', function () { window.print() })</script>
</body>
</html>`
}

/* ------------------------------------------------------------- response */

/* One response shape for both formats: CSV downloads as an attachment;
   the printable HTML renders inline so the browser can print it. */
export function reportResponse(
  format: string,
  fileBase: string,
  csv: string,
  html: string
): Response {
  if (format === 'html') {
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    })
  }
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${csvFileName(fileBase)}"`,
      'Cache-Control': 'no-store',
    },
  })
}
