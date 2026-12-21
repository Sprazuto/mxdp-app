/* Named initial-value templates — picked explicitly in Studio's new-document
   flow. initialValue only applies at document creation, so these can never
   prefill or overwrite fields on documents that already exist (the verified
   Zakiyatul Athfal docs stay untouched). Every user-facing string carries a
   "(contoh)" marker so perkiraan data never reads as a ketetapan resmi, and
   `isActive: false` keeps a published draft out of the public query until the
   owner replaces the values and flips it on. */
export const programContohTemplate = {
  id: 'program-contoh-operasional',
  title: 'Program — template contoh',
  description:
    'Program baru dengan nilai jadwal/biaya/syarat perkiraan bertanda "(contoh)". Edit sebelum publish; isActive dimatikan.',
  schemaType: 'program',
  value: {
    title: '(Contoh) Nama Program',
    shortDescription:
      '(Contoh) Deskripsi singkat program — ganti dengan data nyata.',
    duration: '1 tahun ajaran (contoh)',
    ageGroup: '3–5 tahun (contoh)',
    features: ['(Contoh) Kemandirian & rutinitas harian'],
    schedule: 'Senin–Jumat, 07.30–11.30 (contoh — bukan jadwal resmi)',
    fee: 'SPP Rp 350.000/bulan (contoh — bukan ketetapan resmi)',
    requirements: [
      'Fotokopi akta kelahiran (contoh)',
      'Fotokopi kartu keluarga (contoh)',
      'Pas foto anak 3×4 (contoh)',
    ],
    isActive: false,
    order: 99,
  },
}

export const initialValueTemplates = [programContohTemplate]
