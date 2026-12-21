import { defineField, defineType } from 'sanity'
import { HOME_ICON_KEYS, HOME_ICON_LABELS } from '../../src/content/icons'
import { provenanceField, withProvenancePreview } from './provenance'

const iconOptions = HOME_ICON_KEYS.map((key) => ({
  title: HOME_ICON_LABELS[key],
  value: key,
}))

const iconField = () =>
  defineField({
    name: 'icon',
    title: 'Ikon',
    type: 'string',
    options: { list: iconOptions, layout: 'dropdown' },
  })

const SITE_HINT = 'Tulis {site} untuk menampilkan nama sekolah.'
const EM_HINT = 'Tandai *kata* dengan bintang untuk huruf miring.'

const str = (name: string, title: string, description?: string) =>
  defineField({ name, title, type: 'string', description })

const txt = (name: string, title: string, description?: string) =>
  defineField({ name, title, type: 'text', rows: 3, description })

export const homePage = defineType({
  name: 'homePage',
  title: 'Halaman Beranda',
  type: 'document',
  fields: [
    defineField({
      name: 'hero',
      title: 'Bagian Pembuka (Hero)',
      type: 'object',
      fields: [
        str('badge', 'Lencana kecil di atas judul'),
        str('title', 'Judul utama', EM_HINT),
        txt('lede', 'Paragraf pembuka', SITE_HINT),
        str('primaryCta', 'Tombol utama'),
        str('secondaryCta', 'Tombol kedua'),
        str('cue', 'Kalimat penutup adegan hero', EM_HINT),
        str('scrollHint', 'Petunjuk gulir'),
      ],
    }),
    defineField({
      name: 'philosophy',
      title: 'Bagian Filosofi',
      type: 'object',
      fields: [
        str('label', 'Label kecil'),
        str('title', 'Judul'),
        txt('body', 'Paragraf', `${SITE_HINT} ${EM_HINT}`),
        txt('quote', 'Kutipan', 'Tulis lengkap dengan tanda kutip.'),
        str('quoteAttribution', 'Atribusi kutipan', SITE_HINT),
        defineField({
          name: 'pillars',
          title: 'Pilar',
          type: 'array',
          of: [
            {
              type: 'object',
              fields: [
                iconField(),
                str('title', 'Judul'),
                txt('description', 'Deskripsi'),
                str('footnote', 'Catatan kaki'),
              ],
              preview: { select: { title: 'title' } },
            },
          ],
        }),
      ],
    }),
    defineField({
      name: 'profile',
      title: 'Bagian Profil Sekolah',
      description:
        'Bagian opsional — hanya tampil di beranda bila diisi.',
      type: 'object',
      fields: [
        str('label', 'Label kecil'),
        str('title', 'Judul', EM_HINT),
        txt('body', 'Paragraf', `${SITE_HINT} ${EM_HINT}`),
        defineField({
          name: 'image',
          title: 'Foto utama',
          type: 'image',
          options: { hotspot: true },
          fields: [
            { name: 'alt', title: 'Teks alternatif (alt)', type: 'string' },
          ],
        }),
        defineField({
          name: 'facts',
          title: 'Fakta & Angka',
          type: 'array',
          of: [
            {
              type: 'object',
              fields: [
                str('value', 'Nilai', 'Contoh: 70010575, B, 2021, 75'),
                str('label', 'Label', 'Contoh: NPSN, Akreditasi, Siswa'),
              ],
              preview: {
                select: { title: 'value', subtitle: 'label' },
              },
            },
          ],
        }),
      ],
    }),
    defineField({
      name: 'programs',
      title: 'Bagian Program',
      type: 'object',
      fields: [
        str('label', 'Label kecil'),
        str('title', 'Judul'),
        txt('body', 'Paragraf'),
        str('scrollHint', 'Petunjuk geser'),
        str('cardCta', 'Tautan pada kartu program'),
        str('ctaTitle', 'Judul kartu ajakan'),
        txt('ctaBody', 'Isi kartu ajakan'),
        str('ctaButton', 'Tombol kartu ajakan'),
      ],
    }),
    defineField({
      name: 'environment',
      title: 'Bagian Lingkungan Belajar',
      type: 'object',
      fields: [
        str('label', 'Label kecil'),
        str('title', 'Judul'),
        txt('body', 'Paragraf', SITE_HINT),
        txt('note', 'Catatan bawah'),
        defineField({
          name: 'items',
          title: 'Ruang & Fasilitas',
          type: 'array',
          of: [
            {
              type: 'object',
              fields: [
                iconField(),
                str('name', 'Nama'),
                txt('description', 'Deskripsi'),
                defineField({
                  name: 'image',
                  title: 'Foto',
                  type: 'image',
                  options: { hotspot: true },
                  fields: [
                    { name: 'alt', title: 'Teks alternatif (alt)', type: 'string' },
                  ],
                }),
                provenanceField(),
              ],
              preview: {
                select: { title: 'name', media: 'image', provenance: 'provenance' },
                prepare: withProvenancePreview,
              },
            },
          ],
        }),
      ],
    }),
    defineField({
      name: 'educators',
      title: 'Bagian Tim Pendidik',
      type: 'object',
      fields: [
        str('label', 'Label kecil'),
        str('title', 'Judul'),
        txt('body', 'Paragraf'),
      ],
    }),
    defineField({
      name: 'safety',
      title: 'Bagian Keamanan',
      type: 'object',
      fields: [
        str('label', 'Label kecil'),
        str('title', 'Judul', EM_HINT),
        txt('lede', 'Paragraf'),
        defineField({
          name: 'items',
          title: 'Poin Keamanan',
          type: 'array',
          of: [
            {
              type: 'object',
              fields: [
                iconField(),
                str('title', 'Judul'),
                txt('description', 'Deskripsi'),
                provenanceField(),
              ],
              preview: {
                select: { title: 'title', provenance: 'provenance' },
                prepare: withProvenancePreview,
              },
            },
          ],
        }),
      ],
    }),
    defineField({
      name: 'admission',
      title: 'Bagian Admisi',
      type: 'object',
      fields: [
        str('label', 'Label kecil'),
        str('title', 'Judul'),
        txt('body', 'Paragraf'),
        defineField({
          name: 'steps',
          title: 'Langkah-langkah',
          type: 'array',
          of: [
            {
              type: 'object',
              fields: [str('title', 'Judul'), txt('description', 'Deskripsi')],
              preview: { select: { title: 'title' } },
            },
          ],
        }),
        defineField({
          name: 'whatsappStep',
          title: 'Langkah pertama (versi WhatsApp)',
          description:
            'Menggantikan langkah pertama saat nomor WhatsApp sekolah tersedia.',
          type: 'object',
          fields: [str('title', 'Judul'), txt('description', 'Deskripsi')],
        }),
        str('hoursLabel', 'Label jam kunjungan'),
        str('phoneLabel', 'Label telepon'),
        str('emailLabel', 'Label email'),
        str('addressLabel', 'Label alamat'),
        str('whatsappLabel', 'Label tombol WhatsApp'),
        str('mapsLabel', 'Label tombol Google Maps'),
        txt('emptyNote', 'Catatan saat belum ada kontak langsung'),
        defineField({
          name: 'requirements',
          title: 'Syarat Pendaftaran',
          description:
            'Opsional — daftar syarat admisi umum, mis. "Fotokopi akta kelahiran". Tampil hanya bila diisi.',
          type: 'array',
          of: [{ type: 'string' }],
          options: { layout: 'tags' },
        }),
        txt(
          'scheduleNote',
          'Catatan jadwal admisi',
          'Opsional — contoh: "PPDB dibuka Maret–Juni". Tampil hanya bila diisi.'
        ),
        txt(
          'feeNote',
          'Catatan biaya',
          'Opsional — contoh: "Uang pangkal Rp …, SPP Rp …/bulan". Hanya angka resmi yang disetujui owner.'
        ),
      ],
    }),
    defineField({
      name: 'closing',
      title: 'Bagian Penutup',
      type: 'object',
      fields: [
        str('title', 'Judul'),
        txt('lede', 'Paragraf'),
        str('primaryCta', 'Tombol utama'),
        str('whatsappCta', 'Tombol WhatsApp'),
      ],
    }),
    defineField({
      name: 'whatsapp',
      title: 'Pesan WhatsApp Otomatis',
      type: 'object',
      fields: [
        txt('visitMessage', 'Pesan jadwal kunjungan', SITE_HINT),
        txt('contactMessage', 'Pesan pertanyaan umum', SITE_HINT),
      ],
    }),
  ],
  preview: { prepare: () => ({ title: 'Halaman Beranda' }) },
})
