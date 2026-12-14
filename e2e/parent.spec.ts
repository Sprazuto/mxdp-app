import { expect, test } from '@playwright/test'

const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

for (const viewport of widths) {
  test.describe(`parent portal @ ${viewport.width}px`, () => {
    test.use({ viewport })

    test('login page renders the email+password form', async ({ page }) => {
      await page.goto('/pendaftaran/masuk')
      await expect(
        page.getByRole('heading', { name: 'Masuk' }),
      ).toBeVisible()
      await expect(page.locator('#parent-email')).toBeVisible()
      await expect(page.locator('#parent-password')).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Masuk', exact: true }),
      ).toBeVisible()
    })

    test('signed-out /dasbor redirects to the parent login page', async ({
      request,
    }) => {
      const response = await request.get('/dasbor', { maxRedirects: 0 })
      expect(response.status()).toBe(307)
      expect(response.headers().location ?? '').toContain('/pendaftaran/masuk')
    })
  })
}

/* A crafted ?next= must never become an open redirect. The page renders the
   value into the form only after server-side sanitization, so a hostile
   target degrades to the /dasbor default. */
test('malicious ?next= falls back to /dasbor in the login form', async ({
  page,
}) => {
  for (const hostile of [
    '//evil.example',
    'https://evil.example',
    '/admin',
    '/%2f%2fevil.example',
    'javascript:alert(1)',
  ]) {
    await page.goto(`/pendaftaran/masuk?next=${encodeURIComponent(hostile)}`)
    await expect(page.locator('input[name="next"]')).toHaveValue('/dasbor')
  }
})

test('parent login page is noindexed and carries the client brand', async ({
  page,
}) => {
  await page.goto('/pendaftaran/masuk')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/,
  )
  const text = await page.evaluate(
    () => `${document.title} ${document.body.innerText}`,
  )
  expect(/\bMXDP\b/.test(text)).toBe(false)
})
