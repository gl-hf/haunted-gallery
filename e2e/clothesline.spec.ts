import { expect, test } from '@playwright/test';
import { gotoSite } from './helpers';

/** Clothesline series page (spec immersive-scene §7–8). Runs with SwiftShader WebGL (playwright.config.ts). */
const SERIES = { slug: 'kiro-2025-first-haunting', title: 'Kiro 2025: First Haunting', works: 7 };

test.describe('clothesline', () => {
  test('shows the 3D line with its overlay', async ({ page }) => {
    await gotoSite(page, `/series/${SERIES.slug}?theme=light`);
    await expect(page.getByTestId('scene-root').locator('canvas')).toBeVisible();
    const overlay = page.getByTestId('clothesline-overlay');
    await expect(overlay).toBeVisible();
    await expect(overlay.getByText(SERIES.title)).toBeVisible();
    await expect(overlay).toContainText(`${SERIES.works} WORKS`);
    await expect(overlay).toContainText('DRAG TO RUN THE LINE');
    await expect(page.getByRole('slider', { name: 'Sway' })).toBeVisible();
    await expect(page.getByTestId('clothesline-counter')).toHaveAttribute('data-current', '1');
  });

  test('dragging the line left moves the counter past 01', async ({ page }) => {
    await gotoSite(page, `/series/${SERIES.slug}?theme=light`);
    const canvas = page.getByTestId('scene-root').locator('canvas');
    await expect(canvas).toBeVisible();
    const counter = page.getByTestId('clothesline-counter');
    await expect(counter).toHaveAttribute('data-current', '1');
    const box = await canvas.boundingBox();
    if (!box) throw new Error('canvas has no box');
    const y = box.y + box.height * 0.35;
    await page.mouse.move(box.x + box.width * 0.75, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, y, { steps: 14 });
    await page.mouse.up();
    await expect(counter).not.toHaveAttribute('data-current', '1');
    // the drag did not open an artwork
    await expect(page).toHaveURL(new RegExp(`/series/${SERIES.slug}`));
  });

  test('arrow keys step along the line', async ({ page }) => {
    await gotoSite(page, `/series/${SERIES.slug}?theme=light`);
    await expect(page.getByTestId('scene-root').locator('canvas')).toBeVisible();
    const counter = page.getByTestId('clothesline-counter');
    await expect(counter).toHaveAttribute('data-current', '1');
    // keys reach the line while focus is on the document (not inside a control)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await expect(counter).toHaveAttribute('data-current', '2');
  });

  test('LIST toggle shows the works list', async ({ page }) => {
    await gotoSite(page, `/series/${SERIES.slug}`);
    await page.getByRole('group', { name: 'Series view' }).getByRole('button', { name: 'LIST' }).click();
    await expect(page).toHaveURL(/[?&]view=list/);
    const list = page.getByTestId('series-works-list');
    await expect(list).toBeVisible();
    await expect(list.getByRole('link')).toHaveCount(SERIES.works);
    await expect(page.getByTestId('clothesline-overlay')).toHaveCount(0);
  });

  test('?webgl=0 shows the 2D fallback grid', async ({ page }) => {
    await gotoSite(page, `/series/${SERIES.slug}?webgl=0`);
    await expect(page.getByTestId('artwork-grid')).toBeVisible();
    await expect(page.getByTestId('scene-root')).toHaveCount(0);
  });
});
