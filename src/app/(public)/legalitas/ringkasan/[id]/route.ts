import { getLegalDocuments } from '@/lib/sanity'
import { resolveLegalDocuments, ringkasanFileName } from '@/lib/legal'
import { buildRegistrySummaryPdf } from '@/lib/legal-pdf'
import { getSite } from '@/lib/site-server'

/* Serves the generated "Ringkasan Data Registry" PDF for a legalDocument
   that has no real file uploaded yet — verified registry fields only,
   clearly labelled as data rather than a scan. Documents with an uploaded
   file and unknown ids both 404: the summary is a stand-in, not an
   alternate copy of the real thing. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const docs = resolveLegalDocuments(
    await getLegalDocuments().catch(() => [])
  )
  const doc = docs.find((d) => d.id === id)
  if (!doc || doc.fileUrl) {
    return new Response('Not found', { status: 404 })
  }
  const site = await getSite()
  const pdf = buildRegistrySummaryPdf({ siteName: site.name, doc })
  return new Response(pdf.buffer as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${ringkasanFileName(doc.title)}"`,
      'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
    },
  })
}
