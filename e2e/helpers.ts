import type { Page } from '@playwright/test';

/** Adds `gate=0` (skip the preloader / sound gate) to `path`, keeping its query and hash. */
export function withGateOff(path: string): string {
  const url = new URL(path, 'http://e2e.local');
  url.searchParams.set('gate', '0');
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Navigate to a site page with the entry gate skipped and wait for the shell to be interactive. */
export async function gotoSite(page: Page, path: string) {
  const res = await page.goto(withGateOff(path));
  await page.locator('[data-site-header]').waitFor();
  return res;
}

/** Ctrl+K on Windows/Linux, ⌘K on macOS. */
export const searchShortcut = process.platform === 'darwin' ? 'Meta+k' : 'Control+k';
