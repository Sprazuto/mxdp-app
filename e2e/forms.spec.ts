import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const NATIVE_CONTROLS = 'select, input[type="date"], input[type="number"]'

async function openFormCard(page: Page): Promise<Locator> {
  await page.goto('/')
  const card = page.locator('.form-card')
  await card.scrollIntoViewIfNeeded()
  return card
}

async function selectTab(card: Locator, name: 'Jadwalkan Kunjungan' | 'Formulir PPDB') {
  await card.getByRole('tab', { name }).click()
}

async function exerciseFormSelect(card: Locator, optionName: RegExp | string) {
  const trigger = card.locator('button.mx-select').first()
  await trigger.click()
  const popup = card.page().locator('.mx-select__popup')
  await expect(popup).toBeVisible()
  await card.page().keyboard.press('Escape')
  await expect(popup).toBeHidden()

  await trigger.click()
  await popup.locator('.mx-select__item', { hasText: optionName }).first().click()
  await expect(popup).toBeHidden()
}

async function exerciseDatePicker(card: Locator) {
  const trigger = card.locator('button.mx-date').first()
  await trigger.click()
  const popup = card.page().locator('.mx-cal')
  await expect(popup).toBeVisible()
  await card.page().keyboard.press('Escape')
  await expect(popup).toBeHidden()

  await trigger.click()
  await popup.locator('.mx-cal__day:not([disabled])').first().click()
  await expect(popup).toBeHidden()
}

test('form guard: no native select/date/number controls in either tab', async ({
  page,
}) => {
  const card = await openFormCard(page)

  await expect(card.locator(NATIVE_CONTROLS)).toHaveCount(0)
  await exerciseFormSelect(card, '3 tahun')
  await exerciseDatePicker(card)

  await selectTab(card, 'Formulir PPDB')
  await expect(card.locator(NATIVE_CONTROLS)).toHaveCount(0)
  await exerciseFormSelect(card, /\w+/) // first program option
  await exerciseDatePicker(card)
})

test('demo mode: valid visit form shows demo panel and sends no POST', async ({
  page,
}) => {
  const posts: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST') posts.push(req.url())
  })

  const card = await openFormCard(page)

  await card.locator('input[id^="visit-parentName"]').fill('Budi Santoso')
  await card.locator('input[id^="visit-whatsapp"]').fill('0812 3456 7890')
  await card.locator('input[id^="visit-childName"]').fill('Ayu')

  await card.locator('button.mx-select').first().click()
  await page
    .locator('.mx-select__popup .mx-select__item', { hasText: '3 tahun' })
    .click()

  await card.locator('button.mx-date').first().click()
  await page.locator('.mx-cal .mx-cal__day:not([disabled])').first().click()

  await card.getByRole('button', { name: 'Kirim Permintaan Kunjungan' }).click()

  await expect(page.getByText('Formulir masih versi demo')).toBeVisible()
  expect(posts).toEqual([])
})

test('demo gate: POST /api/contact without a captcha token is rejected before any write', async ({
  request,
}) => {
  /* Demo mode (CI default) must still short-circuit — the captcha check
     lives behind it, so a tokenless POST gets the demo 503, never a write. */
  const res = await request.post('/api/contact', {
    data: { parentName: 'Budi', whatsapp: '081234567890' },
  })
  expect(res.status()).toBe(503)
  const body = (await res.json()) as { message?: string }
  expect(body.message).toContain('demo')
})
