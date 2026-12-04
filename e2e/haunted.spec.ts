import { expect, test, type Page } from '@playwright/test';
import { gotoSite } from './helpers';

/**
 * Haunted mode e2e (requirements 2.7, 2.8, 4.6, 5.3–5.5, 9.2).
 * Flags: `gate=0` skips the entry gate (added by gotoSite), `theme=haunted` forces the theme for one load,
 * `ghosts=now` makes ghosts peek immediately and stay until caught, `demo=unlock` marks all 7 caught,
 * `haunt=midnight` simulates midnight 3 s after entering.
 */

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const counter = (page: Page) => page.getByTestId('ghost-counter');

test.describe('haunted mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      // fresh hunt per test, but keep storage between navigations inside a test
      if (!sessionStorage.getItem('e2e:init')) {
        localStorage.removeItem('hg:ghosts');
        localStorage.removeItem('hg:theme-choice');
        sessionStorage.setItem('e2e:init', '1');
      }
    });
  });

  test('?theme=haunted applies before hydration and persists nothing', async ({ page }) => {
    // The SSR markup already carries data-theme="light"; the inline boot script in <head> rewrites it synchronously,
    // so by DOMContentLoaded (before hydration) the override must be in place.
    await page.goto('/gallery?gate=0&theme=haunted', { waitUntil: 'domcontentloaded' });
    expect(await theme(page)).toBe('haunted');
    expect(await page.evaluate(() => localStorage.getItem('hg:theme-choice'))).toBeNull();
  });

  test('eyes, counter and DOM ghosts on a 2D page; catching increases the counter', async ({ page }) => {
    await gotoSite(page, '/gallery?theme=haunted&ghosts=now');
    await expect(page.getByTestId('haunt-eyes')).toHaveCount(4);
    await expect(page.getByTestId('haunt-flashlight')).toBeAttached();
    await expect(counter(page)).toContainText('SPIRITS');
    await expect(counter(page)).toContainText('00');

    const first = page.getByTestId('ghost-page-1');
    await expect(first).toBeVisible();
    await expect(first).toHaveAccessibleName('Catch the ghost');
    await first.click();
    await expect(counter(page)).toContainText('01');
    await expect(page.getByTestId('ghost-page-1')).toHaveCount(0, { timeout: 5000 });

    // one page ghost per visit: the next one waits on another page
    await gotoSite(page, '/info?theme=haunted&ghosts=now');
    await expect(counter(page)).toContainText('01');
    const second = page.getByTestId('ghost-page-2');
    await expect(second).toBeVisible();
    await second.click();
    await expect(counter(page)).toContainText('02');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hg:ghosts') ?? '{}'))).toEqual({
      v: 1,
      caught: ['page-1', 'page-2'],
    });
  });

  test('a ghost can be caught with the keyboard', async ({ page }) => {
    await gotoSite(page, '/artists?theme=haunted&ghosts=now');
    const ghost = page.getByTestId('ghost-page-1');
    await expect(ghost).toBeVisible();
    await ghost.focus();
    await page.keyboard.press('Enter');
    await expect(counter(page)).toContainText('01');
  });

  test('/secret is locked with an empty hunt', async ({ page }) => {
    await gotoSite(page, '/secret');
    await expect(page.getByTestId('secret-locked')).toBeVisible();
    await expect(page.getByRole('heading', { name: /the last spirit is hiding/i })).toBeVisible();
    await expect(page.getByText(/00 —— 07 FOUND/)).toBeVisible();
    await expect(page.getByTestId('secret-artwork')).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('?demo=unlock, then /secret reveals the last spirit', async ({ page }) => {
    await gotoSite(page, '/gallery?theme=haunted&demo=unlock');
    await expect(counter(page)).toContainText('07');
    const awaits = page.getByRole('link', { name: /the last spirit awaits/i });
    await expect(awaits).toBeVisible();
    await gotoSite(page, '/secret');
    await expect(page.getByTestId('secret-artwork')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Last Spirit' })).toBeVisible();
  });

  test('?haunt=midnight counts down and switches to haunted', async ({ page }) => {
    await gotoSite(page, '/gallery?haunt=midnight&theme=light');
    // ?theme=light keeps the boot theme light regardless of the machine clock
    expect(await theme(page)).toBe('light');
    await expect(page.getByTestId('midnight-hud')).toBeVisible();
    await expect(page.getByTestId('midnight-hud')).toContainText('23:59');
    await expect.poll(() => theme(page), { timeout: 6000 }).toBe('haunted');
    await expect(page.getByTestId('midnight-hud')).toContainText('00:00:00');
    expect(await page.evaluate(() => localStorage.getItem('hg:theme-choice'))).toBeNull();
  });
});

test.describe('haunted mode — reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('ghosts can still be caught', async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('hg:ghosts'));
    await gotoSite(page, '/gallery?theme=haunted&ghosts=now');
    const ghost = page.getByTestId('ghost-page-1');
    await expect(ghost).toBeVisible();
    await ghost.click();
    await expect(counter(page)).toContainText('01');
  });

  test('the midnight flicker is a single short fade', async ({ page }) => {
    // The fade only lives for 600 ms, so read its animation the moment it is inserted (a detached node has no
    // computed style, which made a locator-based read racy).
    await page.addInitScript(() => {
      new MutationObserver((_m, obs) => {
        const el = document.querySelector('[data-testid="haunt-flicker"]');
        if (!el) return;
        (window as unknown as { __flicker: string }).__flicker = getComputedStyle(el).animationDuration;
        obs.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    await gotoSite(page, '/gallery?haunt=midnight&theme=light');
    const flicker = page.getByTestId('haunt-flicker');
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __flicker?: string }).__flicker ?? null), { timeout: 8000 })
      .toBe('0.6s');
    await expect.poll(() => theme(page)).toBe('haunted');
    await expect(flicker).toHaveCount(0, { timeout: 3000 });
  });
});
