import { expect, test } from '@playwright/test';
import seed from '../seed/seed.json';
import { gotoSite } from './helpers';

/**
 * Supabase is configured but unreachable (build and server started with NEXT_PUBLIC_SUPABASE_URL pointing at a
 * dead address): the public site must still show the bundled seed. Run with E2E_OUTAGE=1.
 */
test.describe('Supabase outage → static seed', () => {
  test.skip(process.env.E2E_OUTAGE !== '1', 'Set E2E_OUTAGE=1 with a build whose Supabase URL is unreachable.');

  test('gallery, series, artwork and search still work from the seed', async ({ page, request }) => {
    test.setTimeout(120_000);
    const res = await gotoSite(page, '/gallery');
    expect(res?.status()).toBe(200);
    for (const s of seed.series) await expect(page.getByText(s.title, { exact: false }).first()).toBeVisible();

    const series = seed.series[0];
    expect((await gotoSite(page, `/series/${series.slug}`))?.status()).toBe(200);

    const work = seed.artworks.find((a) => !a.isSecret)!;
    expect((await gotoSite(page, `/artwork/${work.slug}`))?.status()).toBe(200);
    await expect(page.getByTestId('artwork-detail')).toContainText(work.title, { ignoreCase: true });
    await expect(page.getByTestId('artwork-detail').locator('img').first()).toHaveAttribute('src', /\/seed\//);

    const index = await (await request.get('/api/search-index')).json();
    expect(Array.isArray(index) && index.length).toBeGreaterThan(0);
  });
});
