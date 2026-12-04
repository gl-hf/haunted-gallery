// QA: screenshots of each backdrop scene behind the hall and the clothesline, day and night, plus page errors.
//   node scripts/shoot-scenes.mjs [baseUrl]
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:3200';
fs.mkdirSync('test-results/scenes', { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
let errors = 0;
for (const scene of ['mountains', 'meadow', 'space']) {
  for (const [page_, path] of [
    ['hall', '/'],
    ['line', '/series/kiro-2025-first-haunting'],
  ]) {
    for (const theme of ['light', 'haunted']) {
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
      await page.goto(`${BASE}${path}?gate=0&scene=${scene}&theme=${theme}`);
      await page.mouse.move(700, 400);
      await page.waitForTimeout(9000);
      const host = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="backdrop-host"]');
        return el ? getComputedStyle(el).opacity : 'missing';
      });
      const name = `${scene}-${page_}-${theme}`;
      await page.screenshot({ path: `test-results/scenes/${name}.png` });
      console.log(`${name.padEnd(26)} backdrop opacity=${host}${errs.length ? '  ERRORS: ' + errs.slice(0, 3).join(' | ') : ''}`);
      errors += errs.length;
      await page.close();
    }
  }
}
await browser.close();
process.exit(errors ? 1 : 0);
