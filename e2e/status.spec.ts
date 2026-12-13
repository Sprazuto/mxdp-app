import { expect, test } from '@playwright/test'

const NATIVE_CONTROLS =
  'select:visible, input[type="date"]:visible, input[type="number"]:visible, input[type="file"]:visible'

const MOCK_VIEW = {
  registrationNumber: 'REG-2026-ABC123',
  childName: 'Ayu',
  program: 'Kelompok Bermain',
  status: 'PENDING',
  createdAt: '2026-12-01T08:00:00.000Z',
  documents: [],
}

test('status page renders the lookup form with no native controls', async ({
  page,
}) => {
  await page.goto('/pendaftaran/status')
  await expect(
    page.getByRole('heading', { name: 'Cek Status Pendaftaran' }),
  ).toBeVisible()
  await expect(page.locator('input[id^="st-reg"]')).toBeVisible()
  await expect(page.locator('input[id^="st-phone"]')).toBeVisible()
  await expect(page.locator(NATIVE_CONTROLS)).toHaveCount(0)
})

test('failed lookup shows the generic error and keeps the form', async ({
  page,
}) => {
  await page.route('**/api/ppdb/status', (route) =>
    route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({
        message:
          'Nomor registrasi atau nomor WhatsApp tidak cocok. Periksa kembali data Anda.',
      }),
    }),
  )

  await page.goto('/pendaftaran/status')
  await page.locator('input[id^="st-reg"]').fill('REG-2026-NOPE99')
  await page.locator('input[id^="st-phone"]').fill('0812 3456 7890')
  await page.getByRole('button', { name: 'Cek Status Pendaftaran' }).click()

  await expect(page.locator('.field__err', { hasText: 'tidak cocok' })).toBeVisible()
  await expect(page.locator('input[id^="st-reg"]')).toBeVisible()
})

test('demo mode: upload shows demo panel and sends no POST to storage', async ({
  page,
}) => {
  const posts: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST') posts.push(req.url())
  })

  // Intercept the credential lookup — the demo deploy has no real
  // registrations, and this test only exercises the upload surface.
  await page.route('**/api/ppdb/status', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_VIEW),
    }),
  )

  await page.goto('/pendaftaran/status')
  await page.locator('input[id^="st-reg"]').fill(MOCK_VIEW.registrationNumber)
  await page.locator('input[id^="st-phone"]').fill('0812 3456 7890')
  await page.getByRole('button', { name: 'Cek Status Pendaftaran' }).click()

  await expect(page.locator('.mx-chip', { hasText: 'Menunggu Verifikasi' })).toBeVisible()
  await expect(page.getByText(MOCK_VIEW.registrationNumber)).toBeVisible()
  await expect(page.locator(NATIVE_CONTROLS)).toHaveCount(0)

  await page.locator('button.mx-select').click()
  await page
    .locator('.mx-select__item', { hasText: 'Akta Kelahiran' })
    .click()

  await page.locator('input[type="file"]').setInputFiles({
    name: 'akta.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 demo'),
  })

  await page.getByRole('button', { name: 'Unggah Dokumen' }).click()
  await expect(page.getByText('Formulir masih versi demo')).toBeVisible()

  const storagePosts = posts.filter((u) => !u.endsWith('/api/ppdb/status'))
  expect(storagePosts).toEqual([])
})
