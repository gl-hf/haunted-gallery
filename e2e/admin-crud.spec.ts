import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { withGateOff } from './helpers';

/**
 * Full admin round trip against a real Supabase project (writes data, then deletes it again):
 * sign in → create series → create artwork with a browser-encoded upload → visible on the public site →
 * edit → delete artwork → delete series → sign out.
 *
 * Runs only with E2E_SUPABASE=1 and E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD of a user listed in `admins`.
 */
const supabaseMode = process.env.E2E_SUPABASE === '1';
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

const IMAGE = path.join(process.cwd(), 'public', 'seed', 'the-navigator.webp');

async function signIn(page: Page) {
  await page.goto('/admin/login?next=/admin/series');
  await page.getByLabel('Email').fill(email!);
  await page.getByLabel('Password').fill(password!);
  await page.getByRole('button', { name: /sign in/i }).click();
  // Match the pathname: the login URL itself ends in `?next=/admin/series`.
  await page.waitForURL((url) => url.pathname === '/admin/series');
}

/** Two-step delete: the first click arms the button, the second confirms. */
async function confirmDelete(page: Page, kind: 'series' | 'artwork', name: string) {
  await page.getByRole('button', { name: `Delete ${kind} ${name}` }).click();
  await page.getByRole('button', { name: /confirm/i }).click();
}

test.describe('admin — CRUD round trip (Supabase)', () => {
  test.skip(!supabaseMode || !email || !password, 'Set E2E_SUPABASE=1, E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.');

  test('series and artwork: create, show on site, edit, delete', async ({ page }) => {
    test.setTimeout(180_000);
    const stamp = Date.now().toString(36);
    const seriesTitle = `E2E Series ${stamp}`;
    const seriesSlug = `e2e-series-${stamp}`;
    const artTitle = `E2E Work ${stamp}`;
    const artSlug = `e2e-work-${stamp}`;

    await signIn(page);

    // --- create series (slug is prefilled from the title)
    await page.goto('/admin/series/new');
    await page.getByLabel('Title').fill(seriesTitle);
    await expect(page.getByLabel('Slug')).toHaveValue(seriesSlug);
    await page.getByLabel('Year').fill('2026');
    await page.getByRole('button', { name: /create series/i }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/series\\?saved=${seriesSlug}$`));
    await expect(page.getByTestId('admin-flash')).toContainText(new RegExp(seriesSlug, 'i'));
    const seriesHref = await page.getByRole('link', { name: seriesTitle }).first().getAttribute('href');
    const seriesId = seriesHref!.split('/').pop()!;

    // --- create artwork with an image encoded in the browser and uploaded to Storage
    await page.goto(`/admin/artworks/new?series=${seriesId}`);
    await page.locator('input[type="file"]').first().setInputFiles(IMAGE);
    await expect(page.getByText(/encoding…/i)).toHaveCount(0, { timeout: 30_000 });
    await page.getByLabel('Title').fill(artTitle);
    await expect(page.getByLabel('Slug')).toHaveValue(artSlug);
    await page.getByLabel('Author').fill('E2E Robot');
    await page.getByLabel('Year').fill('2026');
    await page.getByRole('button', { name: /create artwork/i }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/artworks\\?series=${seriesId}&saved=${artSlug}$`), { timeout: 60_000 });
    const row = page.getByRole('row', { name: new RegExp(artTitle) });
    await expect(row).toBeVisible();
    await expect(row.locator('img')).toHaveAttribute('src', /\/storage\/v1\/object\/public\/artworks\//);

    // --- visible on the public site without a redeploy
    let res = await page.goto(withGateOff(`/artwork/${artSlug}`));
    expect(res?.status()).toBe(200);
    await expect(page.getByTestId('artwork-detail')).toContainText(artTitle, { ignoreCase: true });
    res = await page.goto(withGateOff(`/series/${seriesSlug}`));
    expect(res?.status()).toBe(200);

    // --- edit
    await page.goto(`/admin/artworks?series=${seriesId}`);
    await page.getByRole('link', { name: artTitle }).first().click();
    await expect(page.getByLabel('Title')).toHaveValue(artTitle);
    await page.getByLabel('Title').fill(`${artTitle} Edited`);
    await page.getByRole('button', { name: /save artwork/i }).click();
    await expect(page).toHaveURL(/saved=/, { timeout: 60_000 });
    await page.goto(withGateOff(`/artwork/${artSlug}`));
    await expect(page.getByTestId('artwork-detail')).toContainText(`${artTitle} Edited`, { ignoreCase: true });

    // --- delete artwork, then series
    await page.goto(`/admin/artworks?series=${seriesId}`);
    await confirmDelete(page, 'artwork', `${artTitle} Edited`);
    await expect(page).toHaveURL(/deleted=artwork/);
    await expect(page.getByRole('link', { name: `${artTitle} Edited` })).toHaveCount(0);

    await page.goto('/admin/series');
    await confirmDelete(page, 'series', seriesTitle);
    await expect(page).toHaveURL(/deleted=series/);
    await expect(page.getByRole('link', { name: seriesTitle })).toHaveCount(0);

    res = await page.goto(withGateOff(`/series/${seriesSlug}`));
    expect(res?.status()).toBe(404);

    // --- sign out
    await page.goto('/admin/series');
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
  });
});
