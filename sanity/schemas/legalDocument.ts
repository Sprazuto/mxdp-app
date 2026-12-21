import { defineField, defineType } from 'sanity'
import { provenanceField } from './provenance'

/* Official documents shown on the public /legalitas page — SK pendirian,
   akreditasi, NPSN, yayasan, and anything else the owner wants to publish.
   Everything except `title` is optional; fields left blank simply don't
   render. `file` is the real document the owner uploads (PDF or image);
   while it is empty the public card offers a generated ringkasan PDF built
   from the registry data fields — clearly labelled as data, never posed as
   a scan of the original. */
export const legalDocument = defineType({
  name: 'legalDocument',
  title: 'Dokumen Legalitas',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'Nama dokumen',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'summary',
      title: 'Ringkasan',
      description:
        'Satu-dua kalimat yang tampil di kartu — isi data registry yang diketahui, jangan mengarang isi dokumen.',
      type: 'text',
      rows: 3,
    }),
    defineField({
      name: 'documentNumber',
      title: 'Nomor dokumen',
      description: 'Contoh: 421.1/1179.2-Disdik/2021 atau 70010575 (NPSN).',
      type: 'string',
    }),
    defineField({
      name: 'issuer',
      title: 'Penerbit',
      description: 'Instansi yang menerbitkan, contoh: Dinas Pendidikan.',
      type: 'string',
    }),
    defineField({
      name: 'issuedDate',
      title: 'Tanggal terbit',
      type: 'date',
    }),
    defineField({
      name: 'file',
      title: 'Berkas dokumen asli',
      description:
        'Unggah PDF atau gambar dokumen asli di sini. Selama kosong, kartu publik menawarkan "Ringkasan data registry" (PDF otomatis berisi nomor/penerbit/tanggal) — bukan salinan dokumen.',
      type: 'file',
      options: { accept: '.pdf,.jpg,.jpeg,.png,.webp' },
    }),
    defineField({
      name: 'order',
      title: 'Urutan',
      type: 'number',
      initialValue: 99,
    }),
    provenanceField(),
  ],
  orderings: [
    {
      title: 'Urutan tampil',
      name: 'orderAsc',
      by: [{ field: 'order', direction: 'asc' }],
    },
  ],
  preview: {
    select: { title: 'title', subtitle: 'documentNumber' },
  },
})
