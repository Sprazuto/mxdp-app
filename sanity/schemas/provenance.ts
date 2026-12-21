import { defineField } from 'sanity'

/* Internal provenance flag shared by content that can carry generic
   placeholder values while the owner hasn't supplied real data.
   Studio-only: the public site never reads or renders this field — it exists
   so the owner can tell which entries still need replacing and mark them
   verified once done. `null`/unset = belum ditandai. It never alters list
   preview titles or any rendered output. */
export const PROVENANCE_VALUES = ['contoh', 'terverifikasi'] as const
export type Provenance = (typeof PROVENANCE_VALUES)[number]

export const provenanceField = () =>
  defineField({
    name: 'provenance',
    title: 'Status konten',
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
