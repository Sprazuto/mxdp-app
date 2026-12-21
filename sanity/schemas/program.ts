import { defineField, defineType } from 'sanity'

export const program = defineType({
  name: 'program',
  title: 'Educational Program',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'Program Title',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      options: { source: 'title', maxLength: 96 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'shortDescription',
      title: 'Short Description',
      type: 'text',
      rows: 3,
      validation: (rule) => rule.max(200),
    }),
    defineField({
      name: 'fullDescription',
      title: 'Full Description',
      type: 'array',
      of: [
        { type: 'block' },
        {
          type: 'image',
          options: { hotspot: true },
          fields: [{ name: 'alt', title: 'Alt Text', type: 'string' }],
        },
      ],
    }),
    defineField({
      name: 'thumbnail',
      title: 'Thumbnail',
      type: 'image',
      options: { hotspot: true },
      fields: [
        defineField({
          name: 'alt',
          title: 'Alt Text',
          type: 'string',
        }),
      ],
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'duration',
      title: 'Duration',
      type: 'string',
      description: 'e.g., "6 months", "1 year"',
    }),
    defineField({
      name: 'ageGroup',
      title: 'Age Group',
      type: 'string',
      description: 'e.g., "3-5 years", "6-12 years"',
    }),
    defineField({
      name: 'features',
      title: 'Key Features',
      type: 'array',
      of: [{ type: 'string' }],
      options: { layout: 'tags' },
    }),
    defineField({
      name: 'schedule',
      title: 'Jadwal',
      description:
        'Opsional — contoh: "Senin–Jumat 07.30–11.30". Kosongkan sampai jadwal resmi terverifikasi owner.',
      type: 'string',
    }),
    defineField({
      name: 'fee',
      title: 'Biaya',
      description:
        'Opsional — contoh: "SPP Rp 350.000/bulan". Hanya isi angka resmi yang disetujui owner.',
      type: 'string',
    }),
    defineField({
      name: 'requirements',
      title: 'Syarat Pendaftaran',
      description:
        'Opsional — daftar syarat khusus program ini, mis. "Fotokopi akta kelahiran".',
      type: 'array',
      of: [{ type: 'string' }],
      options: { layout: 'tags' },
    }),
    defineField({
      name: 'isActive',
      title: 'Active',
      type: 'boolean',
      initialValue: true,
    }),
    defineField({
      name: 'order',
      title: 'Display Order',
      type: 'number',
      initialValue: 0,
    }),
  ],
  preview: {
    select: {
      title: 'title',
      media: 'thumbnail',
      subtitle: 'ageGroup',
    },
  },
})