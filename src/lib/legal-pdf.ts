import type { LegalDocumentItem } from '@/types'
import { formatLegalDate } from './legal.ts'

/* Dependency-free single-page A4 PDF for the "Ringkasan Data Registry"
   download — the honest stand-in shown while a legalDocument has no real
   file uploaded. It renders only the registry fields the owner published
   (nomor, penerbit, tanggal, ringkasan) under a header that states plainly
   it is data, not a scan of the original document. Latin text is written
   in WinAnsi; characters outside it degrade to '?' rather than breaking
   the file. */

const PAGE_W = 595
const PAGE_H = 842
const MARGIN = 56
const BODY_W = PAGE_W - MARGIN * 2

const WINANSI_MAP: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '‚': ',',
  '“': '"',
  '”': '"',
  '„': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  '•': '-',
  '→': '->',
  '×': 'x',
}

function toWinAnsi(text: string): string {
  let out = ''
  for (const ch of text) {
    if (ch >= ' ' && ch <= '~') {
      out += ch
      continue
    }
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0xa0 && code <= 0xff) {
      out += ch
      continue
    }
    out += WINANSI_MAP[ch] ?? '?'
  }
  return out
}

const esc = (text: string): string =>
  toWinAnsi(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

const txt = (x: number, y: number, size: number, text: string, font = 'F1'): string =>
  `BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${esc(text)}) Tj ET`

/* Naive width estimate — Helvetica averages ~0.5em per glyph; good enough
   for wrapping prose that never needs to be typographically exact. */
function wrap(text: string, size: number, width = BODY_W): string[] {
  const max = Math.floor(width / (size * 0.52))
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (next.length > max && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

export interface RegistryPdfInput {
  siteName: string
  doc: LegalDocumentItem
}

export function buildRegistrySummaryPdf({ siteName, doc }: RegistryPdfInput): Uint8Array {
  const ops: string[] = []

  /* Header band + rule. */
  ops.push('0.93 0.96 0.94 rg 0 762 595 80 re f')
  ops.push('0.20 0.45 0.38 RG 2 w 56 762 m 539 762 l S')

  let y = 800
  ops.push('0.35 0.38 0.36 rg')
  ops.push(txt(MARGIN, y, 8, siteName.toUpperCase()))
  y -= 22
  ops.push('0.10 0.12 0.11 rg')
  for (const line of wrap('Ringkasan Data Registry', 20)) {
    ops.push(txt(MARGIN, y, 20, line, 'F2'))
    y -= 24
  }
  y -= 8
  for (const line of wrap(doc.title, 12)) {
    ops.push(txt(MARGIN, y, 12, line, 'F2'))
    y -= 16
  }

  /* Fact rows. */
  y = Math.min(y - 16, 700)
  const rows: Array<[string, string | null]> = [
    ['Nomor dokumen', doc.documentNumber],
    ['Penerbit', doc.issuer],
    ['Tanggal terbit', formatLegalDate(doc.issuedDate)],
  ]
  for (const [label, value] of rows) {
    if (!value) continue
    ops.push('0.55 0.58 0.56 rg')
    ops.push(txt(MARGIN, y, 8, label.toUpperCase()))
    ops.push('0.10 0.12 0.11 rg')
    const lines = wrap(value, 11)
    for (const line of lines) {
      ops.push(txt(MARGIN + 140, y, 11, line))
      y -= 15
    }
    y -= 8
    ops.push('0.88 0.88 0.86 RG 0.5 w 56 ' + (y + 8) + ' m 539 ' + (y + 8) + ' l S')
    y -= 6
  }

  if (doc.summary) {
    y -= 6
    ops.push('0.55 0.58 0.56 rg')
    ops.push(txt(MARGIN, y, 8, 'RINGKASAN'))
    y -= 15
    ops.push('0.16 0.18 0.17 rg')
    for (const line of wrap(doc.summary, 10)) {
      ops.push(txt(MARGIN, y, 10, line))
      y -= 14
    }
  }

  /* Footer note — the honest-label block. Keep it near the bottom. */
  y = Math.min(y - 28, 132)
  ops.push('0.95 0.95 0.93 rg 56 ' + (y - 14) + ' 483 74 re f')
  let ny = y + 42
  ops.push('0.32 0.35 0.33 rg')
  for (const line of wrap(
    'Catatan: berkas ini adalah ringkasan data registry yang diterbitkan ' +
      'oleh ' +
      siteName +
      ' — bukan pindai atau salinan dokumen asli. Dokumen resmi ' +
      'ditambahkan ke halaman ini setelah berkasnya diunggah.',
    9
  )) {
    ops.push(txt(MARGIN + 12, ny, 9, line))
    ny -= 12
  }
  ops.push('0.55 0.58 0.56 rg')
  ops.push(txt(MARGIN, 40, 8, `Diterbitkan ${formatLegalDate(new Date().toISOString().slice(0, 10))}`))

  const content = ops.join('\n')

  /* Assemble the file: catalog → pages → page → font(×2) → content. */
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      '/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ]

  const chunks: string[] = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n']
  const offsets: number[] = []
  let pos = chunks[0].length
  objects.forEach((body, i) => {
    const chunk = `${i + 1} 0 obj\n${body}\nendobj\n`
    offsets.push(pos)
    chunks.push(chunk)
    pos += chunk.length
  })
  const xrefPos = pos
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`
  }
  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefPos}\n%%EOF\n`
  chunks.push(xref, trailer)

  const bytes: number[] = []
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) bytes.push(chunk.charCodeAt(i) & 0xff)
  }
  return new Uint8Array(bytes)
}
