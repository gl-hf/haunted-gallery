import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { withGateOff } from './helpers';

/**
 * Shared judge account on a real Supabase project (0002_judge_demo.sql + `npm run setup:judge`).
 * Each test gets a fresh browser context (no cookies, no storage).
 * Run with E2E_JUDGE=1, JUDGE_EMAIL, JUDGE_PASSWORD (and CRON_SECRET for the keepalive check).
 */
const enabled = process.env.E2E_JUDGE === '1';
const email = process.env.JUDGE_EMAIL;
const password = process.env.JUDGE_PASSWORD;
const IMAGE = path.join(process.cwd(), 'public', 'seed', 'the-navigator.webp');

async function signIn(page: Page) {
  await page.goto('/admin/login?next=/admin/artworks');
  await page.getByLabel('Email').fill(email!);
  await page.getByLabel('Password').fill(password!);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname === '/admin/artworks');
}

async function confirmDelete(page: Page, kind: 'series' | 'artwork', name: string) {
  await page.getByRole('button', { name: `Delete ${kind} ${name}` }).click();
  await page.getByRole('button', { name: /confirm/i }).click();
}

test.describe('judge demo account', () => {
  test.skip(!enabled || !email || !password, 'Set E2E_JUDGE=1, JUDGE_EMAIL and JUDGE_PASSWORD.');

  test('signs in, uploads a work, cannot delete the seed, can delete its own work', async ({ page }) => {
    test.setTimeout(180_000);
    const stamp = Date.now().toString(36);
    const title = `Judge Upload ${stamp}`;
    const slug = `judge-upload-${stamp}`;

    await signIn(page);
    await expect(page.getByTestId('demo-banner')).toBeVisible();

    // Upload a new work into the first (seed) series.
    await page.goto('/admin/artworks/new');
    await page.locator('input[type="file"]').first().setInputFiles(IMAGE);
    await expect(page.getByText(/encoding…/i)).toHaveCount(0, { timeout: 30_000 });
    await page.getByLabel('Title').fill(title);
    await expect(page.getByLabel('Slug')).toHaveValue(slug);
    await page.getByLabel('Author').fill('A Judge');
    await page.getByLabel('Year').fill('2026');
    await page.getByRole('button', { name: /create artwork/i }).click();
    await page.waitForURL((url) => url.pathname === '/admin/artworks', { timeout: 60_000 });
    const row = page.getByRole('row', { name: new RegExp(title) });
    await expect(row).toBeVisible();
    await expect(row.locator('img')).toHaveAttribute('src', /\/storage\/v1\/object\/public\/artworks\//);

    // Visible on the public site without a redeploy.
    const res = await page.goto(withGateOff(`/artwork/${slug}`));
    expect(res?.status()).toBe(200);
    await expect(page.getByTestId('artwork-detail')).toContainText(title, { ignoreCase: true });

    // Deleting a seed work is refused with an explanation, and the work stays.
    await page.goto('/admin/artworks');
    await confirmDelete(page, 'artwork', 'The Spec Reader');
    await expect(page.getByRole('alert').filter({ hasText: /protected/i })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('link', { name: 'The Spec Reader' })).toBeVisible();
    expect((await page.goto(withGateOff('/artwork/the-spec-reader')))?.status()).toBe(200);

    // Deleting a seed series is refused too.
    await page.goto('/admin/series');
    const seedSeries = page.getByRole('button', { name: /^Delete series / }).first();
    await seedSeries.click();
    await page.getByRole('button', { name: /confirm/i }).click();
    await expect(page.getByRole('alert').filter({ hasText: /protected/i })).toBeVisible();

    // Editing a seed work is refused.
    await page.goto('/admin/artworks');
    await page.getByRole('link', { name: 'The Spec Reader' }).first().click();
    await page.getByLabel('Title').fill('Vandalised');
    await page.getByRole('button', { name: /save artwork/i }).click();
    await expect(page.getByText(/protected and cannot be edited/i)).toBeVisible();

    // Its own work can be deleted.
    await page.goto('/admin/artworks');
    await confirmDelete(page, 'artwork', title);
    await page.waitForURL((url) => url.pathname === '/admin/artworks');
    await expect(page.getByRole('link', { name: title })).toHaveCount(0);
    expect((await page.goto(withGateOff(`/artwork/${slug}`)))?.status()).toBe(404);
  });

  test('keepalive needs the cron secret', async ({ request }) => {
    expect((await request.get('/api/keepalive')).status()).toBe(401);
    expect((await request.get('/api/keepalive', { headers: { authorization: 'Bearer wrong-wrong-wrong-wrong' } })).status()).toBe(401);
    const secret = process.env.CRON_SECRET;
    test.skip(!secret, 'Set CRON_SECRET to check the authorized call.');
    const ok = await request.get('/api/keepalive', { headers: { authorization: `Bearer ${secret}` } });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true });
  });
});
