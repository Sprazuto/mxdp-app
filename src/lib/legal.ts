import type { LegalDocument, LegalDocumentItem } from '@/types'

const nonEmpty = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/* Normalizes legalDocument docs for the public /legalitas page. Documents
   with no title are dropped (an unnamed card renders nothing useful), blank
   fields collapse to null, the Studio-only `provenance` flag never reaches
   the render shape, and the file asset flattens to a direct CDN URL. When
   `fileUrl` is null the card offers the generated ringkasan PDF instead —
   data from the registry fields, never posed as a scan of the original. */
export function resolveLegalDocuments(
  cms: LegalDocument[] | null | undefined
): LegalDocumentItem[] {
  return (cms ?? [])
    .filter((doc) => nonEmpty(doc?.title))
    .map((doc) => ({
      id: doc._id,
      title: nonEmpty(doc.title) as string,
      summary: nonEmpty(doc.summary),
      documentNumber: nonEmpty(doc.documentNumber),
      issuer: nonEmpty(doc.issuer),
      issuedDate: nonEmpty(doc.issuedDate),
      fileUrl: nonEmpty(doc.file?.asset?.url),
      fileName:
        nonEmpty(doc.file?.asset?.originalFilename) ??
        nonEmpty(doc.title),
    }))
}

/* "2021-04-15" → "15 April 2021". Returns null for blank/unparseable input
   so cards can skip the row entirely. */
export function formatLegalDate(
  iso: string | null | undefined
): string | null {
  const value = nonEmpty(iso)
  if (!value) return null
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

const SLUG_FALLBACK = 'dokumen'

/* Filename for the generated ringkasan PDF — ASCII slug of the document
   title so the saved file reads cleanly on any OS. */
export function ringkasanFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `ringkasan-${slug || SLUG_FALLBACK}.pdf`
}
