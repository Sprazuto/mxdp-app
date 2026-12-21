// Unit tests for the internal `provenance` marker (sanity/schemas/provenance.ts)
// — the Studio-only flag that tells generic contoh content apart from
// owner-verified content on facility cards, educator profiles, and safety
// claims. Two guarantees under test: the schema actually exposes the field
// where UAT flagged generic content, and the marker never reaches the
// resolved content the public page renders. Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../testing/register-hooks.mjs'

const { homePage } = await import('../../../sanity/schemas/homePage.ts')
const { teacher } = await import('../../../sanity/schemas/teacher.ts')
const { PROVENANCE_VALUES, provenanceField, withProvenancePreview } =
  await import('../../../sanity/schemas/provenance.ts')
const { resolveHomePage, HOME_PAGE_DEFAULTS } =
  await import('../../content/defaults.ts')

const findField = (fields, name) => fields?.find((f) => f.name === name)

test('provenance field offers exactly the contoh/terverifikasi states', () => {
  const field = provenanceField()
  assert.equal(field.name, 'provenance')
  assert.equal(field.type, 'string')
  const values = field.options.list.map((o) => o.value)
  assert.deepEqual(values, [...PROVENANCE_VALUES])
  assert.deepEqual(values, ['contoh', 'terverifikasi'])
  // Internal-only contract is spelled out where owners read it.
  assert.match(field.description ?? '', /tidak tampil di situs publik/i)
})

test('teacher schema carries the internal provenance marker', () => {
  const field = findField(teacher.fields, 'provenance')
  assert.ok(field, 'teacher schema has no provenance field')
  assert.equal(field.type, 'string')
  // Studio list preview surfaces "(contoh)" on unverified educator profiles.
  const preview = teacher.preview.prepare({
    title: 'Ibu Contoh',
    subtitle: 'Pendamping kelompok',
    provenance: 'contoh',
  })
  assert.equal(preview.title, '(contoh) Ibu Contoh')
  assert.equal(preview.subtitle, 'Pendamping kelompok')
  const verified = teacher.preview.prepare({
    title: 'Ibu Nyata',
    provenance: 'terverifikasi',
  })
  assert.equal(verified.title, 'Ibu Nyata')
})

test('homePage environment + safety items carry the marker', () => {
  for (const [section, itemTitle] of [
    ['environment', 'name'],
    ['safety', 'title'],
  ]) {
    const sectionFields = findField(homePage.fields, section)?.fields
    const items = findField(sectionFields, 'items')
    assert.ok(items, `homePage.${section}.items missing`)
    const item = items.of[0]
    assert.ok(
      findField(item.fields, 'provenance'),
      `homePage.${section}.items[] has no provenance field`
    )
    // The card title field is still present — the select maps it to `title`
    // before prepare runs.
    assert.ok(findField(item.fields, itemTitle))
    const preview = item.preview.prepare({
      title: 'Kartu contoh',
      provenance: 'contoh',
    })
    assert.equal(preview.title, '(contoh) Kartu contoh')
  }
})

test('withProvenancePreview only prefixes unverified entries', () => {
  assert.equal(
    withProvenancePreview({ title: 'A', provenance: 'contoh' }).title,
    '(contoh) A'
  )
  assert.equal(
    withProvenancePreview({ title: 'B', provenance: 'terverifikasi' }).title,
    'B'
  )
  assert.equal(withProvenancePreview({ title: 'C' }).title, 'C')
  assert.equal(withProvenancePreview({ provenance: 'contoh' }).title, '(contoh) ')
  // The marker itself is not forwarded to the preview output.
  assert.ok(!('provenance' in withProvenancePreview({ title: 'A', provenance: 'contoh' })))
})

test('resolveHomePage strips provenance from rendered items', () => {
  const home = resolveHomePage({
    _id: 'homePage',
    environment: {
      items: [
        {
          icon: 'sun',
          name: 'Ruang Contoh',
          description: 'Masih generik.',
          provenance: 'contoh',
        },
      ],
    },
    safety: {
      items: [
        {
          icon: 'camera',
          title: 'Pengawasan CCTV',
          description: 'Klaim belum terverifikasi.',
          provenance: 'contoh',
        },
      ],
    },
  })
  assert.equal(home.environment.items[0].name, 'Ruang Contoh')
  assert.equal(home.safety.items[0].title, 'Pengawasan CCTV')
  // The public render shape carries no provenance key at all.
  assert.ok(!('provenance' in home.environment.items[0]))
  assert.ok(!('provenance' in home.safety.items[0]))
})

test('a provenance-only item still counts as empty', () => {
  // provenance alone must not keep an otherwise-blank CMS item alive —
  // hasText only looks at the visible fields.
  const home = resolveHomePage({
    _id: 'homePage',
    environment: { items: [{ provenance: 'contoh' }] },
    safety: { items: [{ provenance: 'contoh' }] },
  })
  assert.deepEqual(
    home.environment.items,
    HOME_PAGE_DEFAULTS.environment.items
  )
  assert.deepEqual(home.safety.items, HOME_PAGE_DEFAULTS.safety.items)
})
