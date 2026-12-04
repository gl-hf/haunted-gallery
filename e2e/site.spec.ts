import { expect, test } from '@playwright/test';
import { gotoSite, searchShortcut } from './helpers';

const FIRST_SERIES = { slug: 'kiro-2025-first-haunting', title: 'Kiro 2025: First Haunting' };
const CREW_SERIES = { slug: 'kiro-2026-crew-of-spirits', title: 'Kiro 2026: Crew of Spirits' };

test.describe('site shell', () => {
  test('header nav reaches every section', async ({ page }) => {
    await gotoSite(page, '/info');
    const nav = page.getByRole('navigation', { name: 'Main' });

    await nav.getByRole('link', { name: 'Gallery' }).click();
    await expect(page).toHaveURL(/\/gallery$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Gallery' })).toBeVisible();

    await nav.getByRole('link', { name: 'Artists' }).click();
    await expect(page).toHaveURL(/\/artists$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Artists' })).toBeVisible();

    await nav.getByRole('link', { name: 'Info' }).click();
    await expect(page).toHaveURL(/\/info$/);

    await nav.getByRole('link', { name: 'Index' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(nav.getByRole('link', { name: 'Index' })).toHaveAttribute('aria-current', 'page');
  });

  test('theme toggle switches data-theme on <html>', async ({ page }) => {
    await gotoSite(page, '/gallery?theme=light');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');

    await page.getByRole('button', { name: 'Switch to haunted mode' }).click();
    await expect(html).toHaveAttribute('data-theme', 'haunted');

    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });

  test('index LIST view shows series rows and is kept in the URL', async ({ page }) => {
    await gotoSite(page, '/');
    await page.getByRole('group', { name: 'Index view' }).getByRole('button', { name: 'LIST' }).click();
    await expect(page).toHaveURL(/[?&]view=list/);

    const list = page.getByTestId('series-list');
    await expect(list).toBeVisible();
    await expect(list.getByRole('link')).toHaveCount(3);
    await expect(list.getByRole('link', { name: new RegExp(CREW_SERIES.title, 'i') })).toContainText('TAP TO OPEN');

    await page.reload();
    await expect(page.getByTestId('series-list')).toBeVisible();
  });

  test('series LIST view lists works and opens an artwork', async ({ page }) => {
    await gotoSite(page, `/series/${FIRST_SERIES.slug}?view=list`);
    const works = page.getByTestId('series-works-list');
    await expect(works).toBeVisible();
    const rows = works.getByRole('link');
    expect(await rows.count()).toBeGreaterThan(0);

    await rows.first().click();
    await expect(page).toHaveURL(/\/artwork\/[a-z0-9-]+/);
    const detail = page.getByTestId('artwork-detail');
    await expect(detail).toBeVisible();
    await expect(detail.getByText(FIRST_SERIES.title, { exact: true }).first()).toBeVisible();
    await expect(detail.getByRole('link', { name: `← ${FIRST_SERIES.title}` })).toHaveAttribute('href', `/series/${FIRST_SERIES.slug}`);
  });

  test('Read more expands the description', async ({ page }) => {
    await gotoSite(page, `/series/${FIRST_SERIES.slug}?view=list`);
    await page.getByTestId('series-works-list').getByRole('link').first().click();
    const more = page.getByRole('button', { name: 'Read more +' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(page.getByRole('button', { name: 'Read less −' })).toHaveAttribute('aria-expanded', 'true');
  });

  test('Ctrl+K search for "crew" + Enter opens the series', async ({ page }) => {
    await gotoSite(page, '/gallery');
    await page.keyboard.press(searchShortcut);
    const input = page.getByTestId('search-input');
    await expect(input).toBeVisible();
    await input.fill('crew');
    await expect(page.getByTestId('search-results').getByText(CREW_SERIES.title, { exact: true })).toBeVisible();
    await input.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/series/${CREW_SERIES.slug}`));
  });

  test('search pill opens the palette and Esc closes it', async ({ page }) => {
    await gotoSite(page, '/info');
    await page.getByTestId('search-button').click();
    await expect(page.getByTestId('search-input')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('search-input')).toBeHidden();
  });

  test('artists and info pages render', async ({ page }) => {
    await gotoSite(page, '/artists');
    await expect(page.getByRole('heading', { level: 1, name: 'Artists' })).toBeVisible();
    expect(await page.locator('section[id]').count()).toBeGreaterThan(0);

    await gotoSite(page, '/info');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Haunted');
    await expect(page.getByRole('heading', { name: 'How to haunt' })).toBeVisible();
  });

  test('unknown routes show the empty room', async ({ page }) => {
    const res = await gotoSite(page, '/this-room-does-not-exist');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: /this room is empty/i })).toBeVisible();
  });
});
