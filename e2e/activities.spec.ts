import { expect, test } from '@playwright/test'

/* Daily-activities admin routes are auth-gated twice like every /admin page:
   the proxy redirects obvious signed-out visitors, and requireAdmin() inside
   the page/actions is the real boundary. A signed-out request must never see
   post content, the target picker or authoring affordances. These specs run
   WITHOUT Supabase env — they cover the unauthenticated surface only; the
   authorized data paths are exercised by the fake-server unit tests, not
   here. */
const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

for (const viewport of widths) {
  test.describe(`admin activities @ ${viewport.width}px`, () => {
    test.use({ viewport })

    for (const path of [
      '/admin/activities',
      '/admin/activities/new',
      '/admin/activities/11111111-2222-3333-4444-555555555555',
    ]) {
      test(`signed-out ${path} redirects to login and never renders the form`, async ({
        request,
      }) => {
        const response = await request.get(path, { maxRedirects: 0 })
        expect(response.status()).toBe(307)
        expect(response.headers().location ?? '').toContain('/admin/login')
        const body = await response.text()
        expect(body).not.toContain('adm-actform')
        expect(body).not.toContain('act-targets')
        expect(body).not.toContain('Buat Aktivitas')
        // The per-target WhatsApp notice list must never leak signed out.
        expect(body).not.toContain('adm-wanotify')
        expect(body).not.toContain('Kabari via WhatsApp')
      })
    }
  })
}
