// Renders the Devpost cover (3:2) and square logo from logo.html. Usage: node submission/render-logo.mjs
import { chromium } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 2100 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, 'logo.html')).href, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const fonts = await page.evaluate(() => ['Bebas Neue', 'IBM Plex Mono', 'Newsreader'].map((f) => `${f}: ${document.fonts.check(`40px "${f}"`)}`));
console.log(fonts.join(', '));
await page.locator('#cover').screenshot({ path: path.join(dir, 'cover-3x2.png') });
await page.locator('#mark').screenshot({ path: path.join(dir, 'logo-square.png') });
await browser.close();
console.log('done');
