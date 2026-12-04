// Sound probe: taps the AudioContext output with an AnalyserNode and measures the real output level (dBFS) through a
// scripted visit, then asserts which scenarios must be audible. Reproduces the "sound stops working" bug:
//   - after a reload the entry gate is skipped (hg:entered), so audio never came back although the visitor chose sound;
//   - an AudioContext suspended by the browser/OS (device switch, long background) was never resumed.
// Also reads the dev overlay (?sounddebug=1 → window.__hgSoundDebug) for context state and bus gains.
//
//   node scripts/probe-sound.mjs [baseUrl]        exit 0 = every assertion passed
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const AUDIBLE_DB = -60;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  const w = window;
  w.__taps = [];
  if (!w.AudioContext) return;
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode && !(dest.context instanceof OfflineAudioContext)) {
      const c = dest.context;
      if (!c.__tap) {
        c.__tap = c.createAnalyser();
        c.__tap.fftSize = 2048;
        w.__taps.push(c.__tap);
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
      best = Math.max(best, 20 * Math.log10(Math.sqrt(s / buf.length) || 1e-9));
    }
    const dbg = w.__hgSoundDebug ? w.__hgSoundDebug() : null;
    return { db: Math.round(best), contexts: w.__taps.length, states: states.join(','), overlay: dbg ? `${dbg.state} master=${dbg.master?.toFixed?.(2) ?? '-'}` : 'n/a' };
  };
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('  pageerror:', e.message));
page.on('console', (m) => {
  if (m.type() === 'warning' && /\[sound\]/.test(m.text())) console.log('  console:', m.text().slice(0, 200));
});

const results = [];
async function measure(label, expect, ms = 2500) {
  let peak = -Infinity;
  let info;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    info = await page.evaluate(() => window.__level());
    peak = Math.max(peak, info.db);
    await page.waitForTimeout(200);
  }
  const ok = expect === 'sound' ? peak > AUDIBLE_DB : expect === 'silent' ? peak <= AUDIBLE_DB : true;
  results.push({ label, ok, peak, expect });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(46)} ${String(peak).padStart(5)} dBFS  expect=${expect.padEnd(6)} ctx=[${info.states}] overlay=${info.overlay}`);
}

await page.goto(BASE + '/?theme=light&sounddebug=1');
await page.getByRole('button', { name: /enter with sound/i }).click({ timeout: 30000 });
await measure('ENTER WITH SOUND (hall)', 'sound', 4000);
await page.mouse.move(700, 450);
await page.mouse.wheel(0, 600);
await measure('scroll in hall', 'sound');
await page.getByRole('link', { name: /enter the collection/i }).first().click();
await page.waitForURL(/\/series\//);
await measure('client nav -> series (clothesline)', 'sound', 3000);
await page.getByRole('link', { name: 'Info' }).first().click();
await page.waitForURL(/\/info/);
await measure('client nav -> info', 'sound');
await page.getByRole('button', { name: /haunted mode/i }).click();
await measure('theme -> haunted', 'sound', 3500);
await page.getByRole('button', { name: /light mode/i }).click();
await measure('theme -> light', 'sound', 3500);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
});
await measure('tab hidden (master fades out)', 'any', 1500);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  document.dispatchEvent(new Event('visibilitychange'));
});
await measure('tab visible again', 'sound');
// The OS/browser suspends the context (Bluetooth switch, long background tab).
await page.evaluate(() => Promise.all(window.__taps.map((a) => a.context.suspend())));
await measure('context suspended by the OS', 'silent', 1200);
await page.mouse.click(700, 300);
await measure('suspended -> first click resumes', 'sound', 3000);
await page.waitForTimeout(20000);
await measure('after 20 s idle', 'sound');
await page.getByRole('link', { name: 'Index' }).first().click();
await page.waitForURL((u) => u.pathname === '/');
await measure('client nav -> index', 'sound', 3000);
await page.reload();
await page.waitForTimeout(2500);
await measure('page reload, no gesture yet', 'silent', 1500);
await page.mouse.click(700, 300);
await measure('reload -> first click restores sound', 'sound', 4000);

// Visitor who chose silence must stay silent after a reload + click.
const quiet = await ctx.newPage();
await quiet.addInitScript(() => sessionStorage.clear());
await quiet.goto(BASE + '/?theme=light');
await quiet.getByRole('button', { name: /enter in silence/i }).click({ timeout: 30000 });
await quiet.reload();
await quiet.waitForTimeout(1500);
await quiet.mouse.click(700, 300);
await quiet.waitForTimeout(2000);
const silentLevel = await quiet.evaluate(() => window.__level());
const silentOk = silentLevel.contexts === 0 || silentLevel.db <= AUDIBLE_DB;
results.push({ label: 'chose silence -> reload + click stays silent', ok: silentOk });
console.log(`${silentOk ? 'PASS' : 'FAIL'}  ${'chose silence -> reload + click stays silent'.padEnd(46)} contexts=${silentLevel.contexts} ${silentLevel.db} dBFS`);

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
