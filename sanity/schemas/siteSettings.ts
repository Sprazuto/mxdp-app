import { defineField, defineType } from 'sanity'

export const siteSettings = defineType({
  name: 'siteSettings',
  title: 'Site Settings',
  type: 'document',
  fields: [
    defineField({
      name: 'siteName',
      title: 'Site Name',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'tagline',
      title: 'Tagline',
      description: 'Baris kecil di bawah nama sekolah, contoh: Kelompok Bermain',
      type: 'string',
    }),
    defineField({
      name: 'siteDescription',
      title: 'Site Description',
      type: 'text',
      rows: 3,
    }),
    defineField({
      name: 'logo',
      title: 'Logo',
      type: 'image',
      options: { hotspot: true },
      fields: [
        defineField({
          name: 'alt',
          title: 'Alt Text',
          type: 'string',
        }),
      ],
    }),
    defineField({
      name: 'favicon',
      title: 'Favicon',
      type: 'image',
      options: { hotspot: true },
    }),
    defineField({
      name: 'theme',
      title: 'Brand Colors',
      description: 'Hex colors for the five pastel brand anchors. Leave empty to keep the defaults.',
      type: 'object',
      fields: (['pink', 'peach', 'mint', 'sky', 'lav'] as const).map((color) =>
        defineField({
          name: color,
          title: color === 'lav' ? 'Lavender' : color[0].toUpperCase() + color.slice(1),
          type: 'string',
          validation: (rule) =>
            rule.regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, {
              name: 'hex color (contoh: #ff9fc8)',
            }),
        })
      ),
    }),
    defineField({
      name: 'contactEmail',
      title: 'Contact Email',
      type: 'string',
      validation: (rule) => rule.email(),
    }),
    defineField({
      name: 'contactPhone',
      title: 'Contact Phone',
      type: 'string',
    }),
    defineField({
      name: 'whatsappNumber',
      title: 'WhatsApp Number',
      description: 'Format internasional tanpa tanda + atau spasi, contoh: 6281234567890',
      type: 'string',
      validation: (rule) =>
        rule.regex(/^[1-9]\d{7,14}$/, { name: 'nomor internasional' }),
    }),
    defineField({
      name: 'address',
      title: 'Address',
      type: 'text',
      rows: 3,
    }),
    defineField({
      name: 'mapsUrl',
      title: 'Google Maps URL',
      description:
        'Tautan listing Google Maps sekolah — menampilkan tombol "Buka di Google Maps".',
      type: 'url',
    }),
    defineField({
      name: 'operatingHours',
      title: 'Operating Hours',
      description: 'Contoh: Senin–Jumat, 07.30–15.00',
      type: 'string',
    }),
    defineField({
      name: 'socialMedia',
      title: 'Social Media',
      type: 'object',
      fields: [
        defineField({ name: 'instagram', title: 'Instagram URL', type: 'url' }),
        defineField({ name: 'facebook', title: 'Facebook URL', type: 'url' }),
        defineField({ name: 'youtube', title: 'YouTube URL', type: 'url' }),
        defineField({ name: 'tiktok', title: 'TikTok URL', type: 'url' }),
      ],
    }),
    defineField({
      name: 'seo',
      title: 'SEO Settings',
      type: 'object',
      fields: [
        defineField({
          name: 'defaultTitle',
          title: 'Default Title',
          type: 'string',
        }),
        defineField({
          name: 'defaultDescription',
          title: 'Default Description',
          type: 'text',
          rows: 3,
        }),
        defineField({
          name: 'ogImage',
          title: 'Open Graph Image',
          type: 'image',
          options: { hotspot: true },
        }),
      ],
    }),
  ],
})