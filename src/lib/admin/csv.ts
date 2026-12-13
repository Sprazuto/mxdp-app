/* CSV export helpers — pure (no next/* or supabase imports) so the escaping
   rules stay unit-testable under plain `node --test`. */

/* UTF-8 BOM so Excel auto-detects the encoding and opens Indonesian text
   (accents, non-ASCII names) without a broken "import data" detour. */
export const CSV_BOM = '\uFEFF'

/* RFC 4180: quote fields containing the delimiter, quotes or line breaks;
   embedded quotes are doubled. */
export function csvField(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[]
): string {
  const lines = [headers, ...rows].map((fields) => fields.map(csvField).join(','))
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`
}

const pad = (n: number) => String(n).padStart(2, '0')

export function csvFileName(base: string, date = new Date()): string {
  return `${base}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.csv`
}
