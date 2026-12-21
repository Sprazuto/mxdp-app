// Unit tests for src/content/defaults.ts — run with: npm test
// .mjs on purpose: Node strips types from the imported .ts module, and the
// file stays out of tsconfig's src/**/*.ts project typecheck.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  HOME_PAGE_DEFAULTS,
  programsFallback,
  resolveHomePage,
  teachersFallback,
} from './defaults.ts'

test('resolveHomePage(null) returns the defaults untouched', () => {
  assert.deepEqual(resolveHomePage(null), HOME_PAGE_DEFAULTS)
  assert.deepEqual(resolveHomePage(undefined), HOME_PAGE_DEFAULTS)
  assert.deepEqual(resolveHomePage({ _id: 'homePage' }), HOME_PAGE_DEFAULTS)
})

test('defaults stay neutral: {site} tokens, no unverifiable claims', () => {
  const json = JSON.stringify(HOME_PAGE_DEFAULTS)
  assert.ok(json.includes('{site}'))
  assert.ok(!json.includes('Kurikulum Merdeka'))
  assert.ok(!/sekolah ceria/i.test(json))
})

test('resolveHomePage treats empty and whitespace CMS values as missing', () => {
  const home = resolveHomePage({
    _id: 'homePage',
    hero: { badge: '   ', title: '', lede: '\n' },
    philosophy: { label: ' ', pillars: [] },
    environment: { items: null },
    admission: { steps: [], whatsappStep: { title: '', description: ' ' } },
  })
  assert.deepEqual(home, HOME_PAGE_DEFAULTS)
})

test('resolveHomePage merges partial CMS data over defaults', () => {
  const home = resolveHomePage({
    _id: 'homePage',
    hero: { title: 'Judul *baru* dari CMS' },
    philosophy: { quote: 'Kutipan CMS.' },
    admission: { hoursLabel: 'Jam operasional' },
    whatsapp: { visitMessage: 'Halo {site}, mau survei.' },
  })
  assert.equal(home.hero.title, 'Judul *baru* dari CMS')
  assert.equal(home.hero.badge, HOME_PAGE_DEFAULTS.hero.badge)
  assert.equal(home.philosophy.quote, 'Kutipan CMS.')
  assert.equal(home.philosophy.title, HOME_PAGE_DEFAULTS.philosophy.title)
  assert.equal(home.admission.hoursLabel, 'Jam operasional')
  assert.equal(home.admission.phoneLabel, HOME_PAGE_DEFAULTS.admission.phoneLabel)
  assert.equal(home.whatsapp.visitMessage, 'Halo {site}, mau survei.')
  assert.equal(
    home.whatsapp.contactMessage,
    HOME_PAGE_DEFAULTS.whatsapp.contactMessage
  )
})

test('resolveHomePage uses a full CMS document for every section', () => {
  const cms = {
    _id: 'homePage',
    hero: {
      badge: 'KB & TK',
      title: 'Tumbuh *ceria*',
      lede: '{site} menyambut anak.',
      primaryCta: 'Daftar',
      secondaryCta: 'Lihat program',
      cue: 'Cue *CMS*',
      scrollHint: 'Gulir',
    },
    philosophy: {
      label: 'Filosofi',
      title: 'Judul filosofi',
      body: 'Isi filosofi',
      quote: 'Kutipan',
      quoteAttribution: 'Tim {site}',
      pillars: [
        {
          icon: 'rocket',
          title: 'Pilar satu',
          description: 'Deskripsi satu',
          footnote: 'Catatan satu',
        },
      ],
    },
    programs: {
      label: 'Program',
      title: 'Judul program',
      body: 'Isi program',
      scrollHint: 'Geser',
      cardCta: 'Tanya',
      ctaTitle: 'Bingung?',
      ctaBody: 'Kami bantu',
      ctaButton: 'Hubungi',
    },
    environment: {
      label: 'Lingkungan',
      title: 'Judul lingkungan',
      body: 'Isi lingkungan',
      note: 'Catatan fasilitas',
      items: [
        { icon: 'tree', name: 'Taman', description: 'Taman bermain', image: null },
        { icon: 'book', name: 'Pojok baca', description: 'Buku cerita', image: null },
      ],
    },
    educators: { label: 'Guru', title: 'Judul guru', body: 'Isi guru' },
    safety: {
      label: 'Aman',
      title: 'Judul aman',
      lede: 'Lede aman',
      items: [{ icon: 'door', title: 'Gerbang', description: 'Terjaga' }],
    },
    admission: {
      label: 'Admisi',
      title: 'Judul admisi',
      body: 'Isi admisi',
      steps: [
        { title: 'Langkah 1', description: 'Isi 1' },
        { title: 'Langkah 2', description: 'Isi 2' },
      ],
      whatsappStep: { title: 'Sapa WA', description: 'Lewat WA' },
      hoursLabel: 'Jam',
      phoneLabel: 'Telp',
      emailLabel: 'Surel',
      addressLabel: 'Alamat',
      whatsappLabel: 'Chat WA',
      mapsLabel: 'Lihat Maps',
      emptyNote: 'Belum ada kontak',
      requirements: ['Fotokopi akta', 'Fotokopi KK'],
      scheduleNote: 'PPDB Maret–Juni',
      feeNote: 'Biaya sesuai ketetapan',
    },
    closing: {
      title: 'Judul penutup',
      lede: 'Lede penutup',
      primaryCta: 'Kunjungi',
      whatsappCta: 'WA kami',
    },
    whatsapp: { visitMessage: 'Pesan kunjung', contactMessage: 'Pesan tanya' },
  }
  const home = resolveHomePage(cms)
  assert.deepEqual(home.hero, cms.hero)
  assert.deepEqual(home.philosophy, cms.philosophy)
  assert.deepEqual(home.programs, cms.programs)
  assert.deepEqual(home.environment, {
    label: cms.environment.label,
    title: cms.environment.title,
    body: cms.environment.body,
    note: cms.environment.note,
    items: cms.environment.items,
  })
  assert.deepEqual(home.educators, cms.educators)
  assert.equal(home.profile, null)
  assert.deepEqual(home.safety, cms.safety)
  assert.deepEqual(home.admission, cms.admission)
  assert.deepEqual(home.closing, cms.closing)
  assert.deepEqual(home.whatsapp, cms.whatsapp)
})

test('resolveHomePage validates icon keys and drops empty items', () => {
  const home = resolveHomePage({
    _id: 'homePage',
    philosophy: {
      pillars: [
        {
          icon: 'bukan-ikon',
          title: 'Ikon tidak dikenal',
          description: '',
          footnote: '',
        },
        { icon: 'rocket', title: '', description: '', footnote: '' },
        {},
      ],
    },
    environment: {
      items: [
        { icon: 'tree', name: 'Hanya nama' },
        {},
      ],
    },
  })
  // First pillar: invalid icon falls back to the same-position default icon.
  assert.equal(home.philosophy.pillars.length, 2)
  assert.equal(home.philosophy.pillars[0].icon, HOME_PAGE_DEFAULTS.philosophy.pillars[0].icon)
  assert.equal(home.philosophy.pillars[0].title, 'Ikon tidak dikenal')
  // Second pillar keeps its valid icon, text fields fall back by position.
  assert.equal(home.philosophy.pillars[1].icon, 'rocket')
  assert.equal(
    home.philosophy.pillars[1].title,
    HOME_PAGE_DEFAULTS.philosophy.pillars[1].title
  )
  // Fully empty items are dropped; a CMS list can be shorter than defaults.
  assert.equal(home.environment.items.length, 1)
  assert.equal(home.environment.items[0].name, 'Hanya nama')
  assert.equal(
    home.environment.items[0].description,
    HOME_PAGE_DEFAULTS.environment.items[0].description
  )
})

test('resolveHomePage resolves a partial profile section or drops an empty one', () => {
  const home = resolveHomePage({
    _id: 'homePage',
    profile: {
      label: 'Profil Sekolah',
      title: 'Sekolah *asli*',
      facts: [
        { value: '70010575', label: 'NPSN' },
        { value: '', label: '   ' },
        { value: 'B', label: 'Akreditasi' },
      ],
    },
  })
  assert.deepEqual(home.profile, {
    label: 'Profil Sekolah',
    title: 'Sekolah *asli*',
    body: '',
    image: null,
    facts: [
      { value: '70010575', label: 'NPSN' },
      { value: 'B', label: 'Akreditasi' },
    ],
  })
  assert.equal(
    resolveHomePage({ _id: 'homePage', profile: { label: '  ', facts: [] } })
      .profile,
    null
  )
})

test('resolveHomePage falls back to defaults when CMS arrays empty out', () => {
  const home = resolveHomePage({
    _id: 'homePage',
    safety: { items: [{}, { icon: ' ', title: ' ' }] },
    admission: { steps: [] },
  })
  assert.deepEqual(home.safety.items, HOME_PAGE_DEFAULTS.safety.items)
  assert.deepEqual(home.admission.steps, HOME_PAGE_DEFAULTS.admission.steps)
})

test('resolveHomePage resolves optional admission operational info only when filled', () => {
  // Empty CMS → null/[]: the admissions info block renders nothing.
  const bare = resolveHomePage(null)
  assert.deepEqual(bare.admission.requirements, [])
  assert.equal(bare.admission.scheduleNote, null)
  assert.equal(bare.admission.feeNote, null)

  const home = resolveHomePage({
    _id: 'homePage',
    admission: {
      requirements: ['  Fotokopi akta kelahiran ', ' ', 'Fotokopi KK'],
      scheduleNote: ' PPDB dibuka Maret–Juni ',
      feeNote: 'Uang pangkal sesuai ketetapan resmi',
    },
  })
  assert.deepEqual(home.admission.requirements, [
    'Fotokopi akta kelahiran',
    'Fotokopi KK',
  ])
  assert.equal(home.admission.scheduleNote, 'PPDB dibuka Maret–Juni')
  assert.equal(home.admission.feeNote, 'Uang pangkal sesuai ketetapan resmi')
})

test('program and teacher fallbacks stay generic placeholders', () => {
  assert.equal(programsFallback.length, 4)
  assert.equal(teachersFallback.length, 4)
  for (const p of programsFallback) {
    assert.equal(p.thumbnail.asset._ref, 'placeholder')
    assert.ok(p.title && p.shortDescription && p.features.length)
  }
  for (const t of teachersFallback) {
    assert.equal(t.photo.asset._ref, 'placeholder')
    assert.ok(/^Pendidik /.test(t.name))
  }
})
