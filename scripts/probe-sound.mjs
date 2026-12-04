// Sound QA: taps every connection to the AudioContext destination with an AnalyserNode and logs the
// output level (RMS, dBFS) through a scripted visit. Usage: node scripts/probe-sound.mjs [baseUrl]
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  const w = window;
  w.__taps = [];
  const Native = w.AudioContext;
  if (!Native) return;
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode) {
      const c = dest.context;
      if (!c.__tap) {
        c.__tap = c.createAnalyser();
        c.__tap.fftSize = 2048;
        if (!(c instanceof OfflineAudioContext)) w.__taps.push(c.__tap);
      }
      origConnect.call(this, c.__tap);
    }
    return origConnect.call(this, dest, ...rest);
  };
  w.__level = () => {
    let best = -Infinity;
    const states = [];
    for (const a of w.__taps) {
      states.push(a.context.state);
      if (a.context.state !== 'running') continue;
      const buf = new Float32Array(a.fftSize);
      a.getFloatTimeDomainData(buf);
      let s = 0;
      for (const v of buf) s += v * v;
      const db = 20 * Math.log10(Math.sqrt(s / buf.length) || 1e-9);
      best = Math.max(best, db);
    }
    return { db: Math.round(best), contexts: w.__taps.length, states: states.join(',') };
  };
});
const page = await ctx.newPage();
page.on('console', (m) => {
  if (/sound|audio|tone/i.test(m.text())) console.log('  console:', m.type(), m.text().slice(0, 200));
});
page.on('pageerror', (e) => console.log('  pageerror:', e.message));

async function measure(label, ms = 2500) {
  let peak = -Infinity;
  let info;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    info = await page.evaluate(() => window.__level());
    peak = Math.max(peak, info.db);
    await page.waitForTimeout(200);
  }
  console.log(`${label.padEnd(44)} peak ${String(peak).padStart(5)} dBFS   contexts=${info.contexts} [${info.states}]`);
}

await page.goto(BASE + '/?theme=light');
await page.getByRole('button', { name: /enter with sound/i }).click({ timeout: 20000 });
await measure('after ENTER WITH SOUND (hall)', 4000);
await page.mouse.move(700, 450);
await page.mouse.wheel(0, 600);
await measure('scroll in hall');
await measure('idle 2.5s');
await page.getByRole('link', { name: /enter the collection/i }).click();
await page.waitForURL(/\/series\//);
await measure('client nav -> series', 4000);
await page.getByRole('link', { name: 'Info' }).first().click();
await page.waitForURL(/\/info/);
await measure('client nav -> info');
await page.getByRole('button', { name: /haunted mode/i }).click();
await measure('theme -> haunted', 4000);
await page.getByRole('button', { name: /light mode/i }).click();
await measure('theme -> light', 4000);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
});
await measure('tab hidden', 1500);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  document.dispatchEvent(new Event('visibilitychange'));
});
await measure('tab visible again');
await page.waitForTimeout(25000);
await measure('after 25s idle');
await page.getByRole('link', { name: 'Index' }).first().click();
await page.waitForURL((u) => u.pathname === '/');
await measure('client nav -> index', 4000);
await page.reload();
await page.waitForTimeout(2000);
await measure('after page reload (no gesture yet)');
await page.mouse.click(700, 120);
await measure('after reload + first click');
await browser.close();
