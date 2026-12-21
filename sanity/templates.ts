/* Named initial-value templates — picked explicitly in Studio's new-document
   flow. initialValue only applies at document creation, so these can never
   prefill or overwrite fields on documents that already exist (the verified
   Zakiyatul Athfal docs stay untouched). Values are plain operational
   estimates — no example markers — and `isActive: false` keeps a published
   draft out of the public query until the owner reviews it and flips it on. */
export const programOperationalTemplate = {
  id: 'program-operasional',
  title: 'Program — kerangka operasional',
  description:
    'Program baru dengan nilai jadwal/biaya/syarat perkiraan. Edit sebelum publish; isActive dimatikan.',
  schemaType: 'program',
  value: {
    title: 'Nama Program',
    shortDescription: 'Deskripsi singkat program — ganti dengan data nyata.',
    duration: '1 tahun ajaran',
    ageGroup: '3–5 tahun',
    features: ['Kemandirian & rutinitas harian'],
    schedule: 'Senin–Jumat, 07.30–11.30',
    fee: 'SPP Rp 350.000/bulan',
    requirements: [
      'Fotokopi akta kelahiran',
      'Fotokopi kartu keluarga',
      'Pas foto anak 3×4',
    ],
    isActive: false,
    order: 99,
  },
}

export const initialValueTemplates = [programOperationalTemplate]
