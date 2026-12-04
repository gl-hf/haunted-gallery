import { expect, test, type Page } from '@playwright/test';
import { gotoSite } from './helpers';

/**
 * Curved gallery hall on `/` (immersive-scene requirements 3.2–3.4, 5.x, 6.x, 11.1).
 * WebGL runs on SwiftShader (see playwright.config.ts). `?theme=light` keeps the run independent of the
 * clock (haunted mode would start after midnight); `gate=0` skips the preloader / sound gate.
 */
const SERIES = [
  { slug: 'kiro-2025-first-haunting', title: 'Kiro 2025: First Haunting' },
  { slug: 'kiroween-2025-night-of-specs', title: 'Kiroween 2025: Night of Specs' },
  { slug: 'kiro-2026-crew-of-spirits', title: 'Kiro 2026: Crew of Spirits' },
];

const title = (page: Page) => page.getByTestId('hall-title');

async function openHall(page: Page, query = '') {
  await gotoSite(page, `/?theme=light${query}`);
  await expect(page.locator('[data-testid="scene-root"] canvas')).toBeVisible();
  await expect(page.getByTestId('hall-overlay')).toBeVisible();
}

test.describe('hall', () => {
  test('renders the 3D hall with the first series and walks to the next one', async ({ page }) => {
    await openHall(page);
    await expect(page.getByTestId('scene-root')).toHaveAttribute('aria-label', /paintings in 3 series/);
    await expect(title(page)).toHaveText(SERIES[0].title);

    await page.getByRole('button', { name: 'Next series' }).click();
    await expect(title(page)).toHaveText(SERIES[1].title);
    await page.getByRole('button', { name: 'Previous series' }).click();
    await page.getByRole('button', { name: 'Previous series' }).click();
    await expect(title(page)).toHaveText(SERIES[2].title);
  });

  test('ENTER THE COLLECTION opens the active series', async ({ page }) => {
    await openHall(page);
    await page.getByRole('button', { name: 'Next series' }).click();
    await expect(title(page)).toHaveText(SERIES[1].title);
    await page.getByRole('link', { name: 'ENTER THE COLLECTION →' }).click();
    await expect(page).toHaveURL(new RegExp(`/series/${SERIES[1].slug}`));
  });

  test('keyboard: PageDown changes series, Enter looks closer then opens, Escape steps back', async ({ page }) => {
    await openHall(page);
    await page.keyboard.press('PageDown');
    await expect(title(page)).toHaveText(SERIES[1].title);
    await page.keyboard.press('Enter');
    await expect(page.getByText('CLICK AGAIN TO OPEN · ESC TO STEP BACK')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('CLICK A PAINTING TO LOOK CLOSER')).toBeVisible();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/artwork\/[a-z0-9-]+/);
  });

  test('?focus=<slug> starts in front of that painting and Enter opens it', async ({ page }) => {
    await openHall(page, '&focus=the-first-apparition');
    await expect(page.getByText('CLICK AGAIN TO OPEN · ESC TO STEP BACK')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/artwork\/the-first-apparition/);
  });

  test('every painting is reachable through the hidden list of links', async ({ page }) => {
    await openHall(page);
    const links = page.getByRole('navigation', { name: 'Paintings in the hall' }).getByRole('link');
    expect(await links.count()).toBeGreaterThan(10);
    await expect(links.first()).toHaveAttribute('href', /^\/artwork\//);
  });

  test('?webgl=0 shows the 2D fallback grid instead', async ({ page }) => {
    await gotoSite(page, '/?theme=light&webgl=0');
    await expect(page.getByTestId('artwork-grid')).toBeVisible();
    await expect(page.getByTestId('hall-overlay')).toHaveCount(0);
  });
});

test.describe('hall with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the overlay still works: next series and enter the collection', async ({ page }) => {
    await openHall(page);
    await expect(title(page)).toHaveText(SERIES[0].title);
    await page.getByRole('button', { name: 'Next series' }).click();
    await expect(title(page)).toHaveText(SERIES[1].title);
    await page.getByRole('link', { name: 'ENTER THE COLLECTION →' }).click();
    await expect(page).toHaveURL(new RegExp(`/series/${SERIES[1].slug}`));
  });
});
