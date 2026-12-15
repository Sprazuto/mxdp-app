import { expect, test } from '@playwright/test'

const widths = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

/* A fake-but-well-formed Supabase session cookie: the header check is an
   optimistic client-side hint (presence only — /dasbor re-verifies), so no
   live auth backend is needed to exercise the signed-in state. */
const SESSION_COOKIE = {
  name: 'sb-dummyparent-auth-token',
  value: 'playwright-session',
  domain: '127.0.0.1',
  path: '/',
}

for (const viewport of widths) {
  test.describe(`parent portal discovery @ ${viewport.width}px`, () => {
    test.use({ viewport })

    test('anonymous visitor sees a Masuk link', async ({ page }) => {
      await page.goto('/')
      if (viewport.width > 1060) {
        const link = page.locator('.site-header__ctas').getByRole('link', {
          name: 'Masuk',
        })
        await expect(link).toBeVisible()
        /* The CTA must be a comfortable tap target — the ghost button
           carries min-height 2.75rem (44px). */
        const box = await link.boundingBox()
        expect(box?.height).toBeGreaterThanOrEqual(40)
      } else {
        await page.getByRole('button', { name: 'Buka menu' }).click()
        const link = page.locator('.mnav').getByRole('link', { name: 'Masuk' })
        await expect(link).toBeVisible()
        const box = await link.boundingBox()
        expect(box?.height).toBeGreaterThanOrEqual(40)
      }
      await expect(
        page.locator('.site-footer').getByRole('link', {
          name: 'Masuk',
          exact: true,
        }),
      ).toBeAttached()
    })

    test('parent with a session cookie sees Dasbor instead', async ({
      context,
      page,
    }) => {
      await context.addCookies([SESSION_COOKIE])
      await page.goto('/')
      if (viewport.width > 1060) {
        const link = page.locator('.site-header__ctas').getByRole('link', {
          name: 'Dasbor',
        })
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute('href', '/dasbor')
        await expect(
          page.locator('.site-header__ctas').getByRole('link', { name: 'Masuk' }),
        ).toHaveCount(0)
      } else {
        await page.getByRole('button', { name: 'Buka menu' }).click()
        const link = page.locator('.mnav').getByRole('link', { name: 'Dasbor' })
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute('href', '/dasbor')
      }
    })
  })
}

test('status page offers Masuk for parents with an account', async ({
  page,
}) => {
  await page.goto('/pendaftaran/status')
  const link = page
    .locator('.status-lookup__auth')
    .getByRole('link', { name: 'Masuk' })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page).toHaveURL(/\/pendaftaran\/masuk/)
  await expect(
    page.getByRole('heading', { name: 'Masuk' }),
  ).toBeVisible()
})
