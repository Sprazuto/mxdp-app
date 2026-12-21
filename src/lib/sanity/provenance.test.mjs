// Unit tests for the internal `provenance` flag (sanity/schemas/provenance.ts)
// — the Studio-only field that tells generic content apart from
// owner-verified content on facility cards, educator profiles, and safety
// claims. Two guarantees under test: the schema actually exposes the field
// where UAT flagged generic content, and the flag never reaches previews or
// the resolved content the public page renders. Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'

import '../../testing/register-hooks.mjs'

const { homePage } = await import('../../../sanity/schemas/homePage.ts')
const { teacher } = await import('../../../sanity/schemas/teacher.ts')
const { PROVENANCE_VALUES, provenanceField } =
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

test('teacher schema carries the internal provenance flag', () => {
  const field = findField(teacher.fields, 'provenance')
  assert.ok(field, 'teacher schema has no provenance field')
  assert.equal(field.type, 'string')
  // The list preview shows the educator's name only — no marker prefix, and
  // provenance is not even selected for the preview.
  assert.equal(teacher.preview.prepare, undefined)
  assert.deepEqual(Object.keys(teacher.preview.select).sort(), [
    'media',
    'subtitle',
    'title',
  ])
})

test('homePage environment + safety items carry the flag', () => {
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
    // The card title field still maps to the preview `title` — unmodified.
    assert.ok(findField(item.fields, itemTitle))
    assert.equal(item.preview.prepare, undefined)
    assert.ok(!('provenance' in item.preview.select))
  }
})

test('resolveHomePage strips provenance from rendered items', () => {
  const home = resolveHomePage({
    _id: 'homePage',
    environment: {
      items: [
        {
          icon: 'sun',
          name: 'Ruang Kelas',
          description: 'Kelas terang.',
          provenance: 'contoh',
        },
      ],
    },
    safety: {
      items: [
        {
          icon: 'camera',
          title: 'Area terpantau',
          description: 'Sudut utama mudah diawasi.',
          provenance: 'contoh',
        },
      ],
    },
  })
  assert.equal(home.environment.items[0].name, 'Ruang Kelas')
  assert.equal(home.safety.items[0].title, 'Area terpantau')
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
