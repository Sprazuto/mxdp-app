import { defineField } from 'sanity'
import type { PreviewValue } from 'sanity'

/* Internal provenance marker shared by content that can carry generic
   "(contoh)" placeholder values while the owner hasn't supplied real data.
   Studio-only: the public site never reads or renders this field — it exists
   so the owner can tell at a glance which entries still need replacing and
   mark them verified once done. `null`/unset = belum ditandai. */
export const PROVENANCE_VALUES = ['contoh', 'terverifikasi'] as const
export type Provenance = (typeof PROVENANCE_VALUES)[number]

export const provenanceField = () =>
  defineField({
    name: 'provenance',
    title: 'Status konten (internal)',
    type: 'string',
    description:
      'Penanda internal — tidak tampil di situs publik. Pilih "Contoh" selama isi masih generik/perkiraan; ubah ke "Terverifikasi" setelah diganti dengan data nyata.',
    options: {
      list: [
        { title: 'Contoh — ganti dengan data nyata', value: 'contoh' },
        { title: 'Terverifikasi owner', value: 'terverifikasi' },
      ],
      layout: 'radio',
    },
  })

/* Prefixes the Studio list preview with "(contoh)" so unverified entries are
   obvious before opening them. Never reaches the public site. */
export function withProvenancePreview(selection: {
  title?: string
  subtitle?: string
  media?: PreviewValue['media']
  provenance?: string | null
}): PreviewValue {
  const { provenance, title, subtitle, media } = selection
  return {
    title: provenance === 'contoh' ? `(contoh) ${title ?? ''}` : title,
    subtitle,
    media,
  }
}
