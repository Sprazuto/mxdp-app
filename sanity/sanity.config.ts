import { defineConfig } from 'sanity'
import { structureTool } from 'sanity/structure'
import type { StructureResolver } from 'sanity/structure'
import { schemaTypes, SINGLETON_TYPES } from './schemas/index'

const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || ''
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET || 'production'

const structure: StructureResolver = (S) =>
  S.list()
    .title('Konten')
    .items([
      S.listItem()
        .title('Pengaturan Situs')
        .id('siteSettings')
        .child(
          S.document().schemaType('siteSettings').documentId('siteSettings')
        ),
      S.listItem()
        .title('Halaman Beranda')
        .id('homePage')
        .child(S.document().schemaType('homePage').documentId('homePage')),
      S.divider(),
      ...S.documentTypeListItems().filter(
        (item) => !SINGLETON_TYPES.includes(item.getId() ?? '')
      ),
    ])

export default defineConfig({
  name: 'mxdp-studio',
  title: 'Studio Konten',

  projectId,
  dataset,

  plugins: [structureTool({ structure })],

  schema: {
    types: schemaTypes,
  },

  document: {
    newDocumentOptions: (prev, { creationContext }) =>
      creationContext.type === 'global'
        ? prev.filter(
            (item) => !SINGLETON_TYPES.includes(item.templateId)
          )
        : prev,
  },
})
