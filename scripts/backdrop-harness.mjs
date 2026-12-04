// Visual QA for scene backdrops without Next.js.
// Bundles src/backdrop/harness.ts with esbuild, serves it + public/ on a local port, and screenshots
// day / night / parallax / reduced-motion variants with Playwright (SwiftShader, so fps is a lower bound).
//
//   node scripts/backdrop-harness.mjs <scene> [--port 4101] [--out test-results/backdrops] [--shots day,night,...]
//
// Prints fps per shot and any console / page errors. Exit code 1 when a shot errors.
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const args = process.argv.slice(2);
const scene = args[0];
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
if (!scene) {
  console.error('usage: node scripts/backdrop-harness.mjs <mountains|meadow|space> [--port N] [--shots day,night]');
  process.exit(2);
}
const root = process.cwd();
const port = Number(opt('port', 4100 + ['mountains', 'meadow', 'space'].indexOf(scene) + 1));
const out = path.resolve(opt('out', 'test-results/backdrops'));
const width = Number(opt('width', 1440));
const height = Number(opt('height', 900));
fs.mkdirSync(out, { recursive: true });

const ALL = {
  day: 'night=0&t=3',
  night: 'night=1&t=3',
  'day-left': 'night=0&t=3&px=-1&py=0.3',
  'day-right': 'night=0&t=3&px=1&py=-0.3',
  'night-later': 'night=1&t=6',
  'pan-quarter': 'night=0&t=3&pan=0.25',
  'pan-half': 'night=0&t=3&pan=0.5',
  reduced: 'night=0&t=1&reduced=1',
  // meadow: cursor placed on a grazing sheep from the start, shot mid-flight
  flee: 'night=0&t=0.5&px=-0.167&py=-0.58',
};
const shots = (opt('shots', 'day,night,day-left,pan-half') ?? '').split(',').filter((s) => ALL[s]);

const bundleDir = path.join(root, 'tmp', `harness-${scene}`);
fs.mkdirSync(bundleDir, { recursive: true });
await build({
  entryPoints: [path.join(root, 'src/backdrop/harness.ts')],
  bundle: true,
  format: 'esm',
  splitting: true,
  outdir: bundleDir,
  sourcemap: 'inline',
  target: 'es2022',
  alias: { '@': path.join(root, 'src') },
  define: { 'process.env.NODE_ENV': '"development"' },
  loader: { '.glsl': 'text', '.vert': 'text', '.frag': 'text' },
  logLevel: 'warning',
});
fs.writeFileSync(
  path.join(bundleDir, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100vw;height:100vh}</style></head><body><canvas id="c"></canvas><script type="module" src="/__harness/harness.js"></script></body></html>`,
);

const types = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file;
  if (url.pathname === '/' || url.pathname === '/index.html') file = path.join(bundleDir, 'index.html');
  else if (url.pathname.startsWith('/__harness/')) file = path.join(bundleDir, url.pathname.slice('/__harness/'.length));
  else file = path.join(root, 'public', decodeURIComponent(url.pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    return res.end('not found');
  }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(port, r));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
for (const name of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${port}/?scene=${scene}&${ALL[name]}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  const result = await page.evaluate(() => ({ error: window.__error, fps: window.__fps }));
  const file = path.join(out, `${scene}-${name}.png`);
  await page.screenshot({ path: file });
  if (result.error) errors.push(result.error);
  console.log(`${name.padEnd(12)} fps=${result.fps ?? '?'}  ${path.relative(root, file)}${errors.length ? '\n  ERRORS:\n  ' + errors.join('\n  ') : ''}`);
  if (errors.length) failed = true;
  await page.close();
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
