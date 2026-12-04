// Visual QA: captures key pages of a running build and reports console errors.
// Usage: npx next start -p 3100  (in another terminal), then: node scripts/screenshots.mjs [baseUrl]
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:3100';
const OUT = path.resolve('test-results/screens');
fs.mkdirSync(OUT, { recursive: true });

const shots = [
  ['gate', '/', { wait: 2500, gate: true }],
  ['home', '/?gate=0', { wait: 7000 }],
  ['home-haunted', '/?gate=0&theme=haunted', { wait: 7000, mouse: [900, 420] }],
  ['series', '/series/kiro-2025-first-haunting?gate=0', { wait: 6000 }],
  ['series-haunted', '/series/kiroween-2025-night-of-specs?gate=0&theme=haunted', { wait: 6000, mouse: [700, 400] }],
  ['series-list', '/series/kiro-2026-crew-of-spirits?gate=0&view=list', { wait: 1500 }],
  ['artwork', '/artwork/the-spec-reader?gate=0', { wait: 2500 }],
  ['artwork-haunted', '/artwork/crew-of-spirits?gate=0&theme=haunted&ghosts=now', { wait: 3000, mouse: [500, 400] }],
  ['gallery', '/gallery?gate=0', { wait: 1500 }],
  ['index-list', '/?gate=0&view=list', { wait: 1500 }],
  ['artists', '/artists?gate=0', { wait: 1500 }],
  ['info', '/info?gate=0', { wait: 1500 }],
  ['secret', '/secret?gate=0&demo=unlock&theme=haunted', { wait: 3000 }],
  ['admin', '/admin', { wait: 1000 }],
  ['fallback', '/?gate=0&webgl=0', { wait: 1500 }],
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const errors = [];
for (const [name, url, opts] of shots) {
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${name}] ${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message.slice(0, 300)}`));
  if (opts.gate) await page.addInitScript(() => sessionStorage.clear());
  const forced = process.env.THEME && !url.includes('theme=') ? (url.includes('?') ? '&' : '?') + 'theme=' + process.env.THEME : '';
  await page.goto(BASE + url + forced, { waitUntil: 'load' });
  if (opts.mouse) {
    await page.mouse.move(opts.mouse[0] - 200, opts.mouse[1]);
    await page.mouse.move(opts.mouse[0], opts.mouse[1], { steps: 8 });
  }
  await page.waitForTimeout(opts.wait);
  await page.screenshot({ path: path.join(OUT, `${name}${process.env.THEME ? '-' + process.env.THEME : ''}.png`) });
  console.log('shot', name);
  await page.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'console.txt'), errors.join('\n'));
console.log(`\n${errors.length} console errors/warnings`);
console.log(errors.slice(0, 60).join('\n'));

