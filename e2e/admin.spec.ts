import { expect, test } from '@playwright/test';

/**
 * Admin e2e.
 * - Static mode (default, no Supabase env vars): every admin page shows the setup notice.
 * - Supabase mode (E2E_SUPABASE=1, server started with Supabase env vars): proxy redirect + optional sign-in
 *   with E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD.
 */
const supabaseMode = process.env.E2E_SUPABASE === '1';

test.describe('admin — static mode', () => {
  test.skip(supabaseMode, 'Runs only without Supabase (E2E_SUPABASE unset).');

  for (const path of ['/admin', '/admin/login', '/admin/series', '/admin/artworks/new']) {
    test(`${path} shows the Supabase notice`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBeLessThan(400);
      const notice = page.getByTestId('supabase-notice');
      await expect(notice).toBeVisible();
      await expect(notice.getByRole('heading', { level: 1 })).toHaveText(/admin is sleeping/i);
      await expect(page.getByRole('textbox')).toHaveCount(0);
    });
  }

  test('admin has no 3D, no entry gate and is not indexed', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByTestId('supabase-notice')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /enter with sound/i })).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});

test.describe('admin — Supabase mode', () => {
  test.skip(!supabaseMode, 'Set E2E_SUPABASE=1 and Supabase env vars to run.');

  test('anonymous visitors are sent to the login page', async ({ page }) => {
    await page.goto('/admin/series');
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fseries/);
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
  });

  test('wrong credentials show an inline error', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Email').fill('nobody@example.com');
    await page.getByLabel('Password').fill('definitely-wrong');
    await page.getByRole('button', { name: /sign in/i }).click();
    // Exclude Next's route announcer, which also has role="alert".
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toContainText(/wrong email or password|could not sign in/i);
  });

  test('an admin can sign in and see the series list', async ({ page }) => {
    const email = process.env.E2E_ADMIN_EMAIL;
    const password = process.env.E2E_ADMIN_PASSWORD;
    test.skip(!email || !password, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.');
    await page.goto('/admin/login?next=/admin/series');
    await page.getByLabel('Email').fill(email!);
    await page.getByLabel('Password').fill(password!);
    await page.getByRole('button', { name: /sign in/i }).click();
    // Match the pathname: the login URL itself ends in `?next=/admin/series`.
    await page.waitForURL((url) => url.pathname === '/admin/series');
    await expect(page.getByRole('heading', { level: 1, name: /series/i })).toBeVisible();
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
  });
});
