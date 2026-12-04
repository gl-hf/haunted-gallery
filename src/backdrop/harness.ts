/**
 * Visual QA harness entry (bundled by scripts/backdrop-harness.mjs with esbuild, no Next.js).
 * URL params: scene=mountains|meadow|space, night=0|1, t=<seconds to simulate before the screenshot>,
 * px=<-1..1>, py=<-1..1> (pointer), pan=<turns>, reduced=1.
 * Sets window.__ready = true once the scene has loaded and simulated `t` seconds.
 */
import { isSceneId, type BackdropSceneModule } from './contracts';
import { createBackdropRuntime } from './runtime';
import { loadSceneModule } from './registry';

const q = new URLSearchParams(location.search);
const id = q.get('scene');
const night = Number(q.get('night') ?? 0);
const t = Number(q.get('t') ?? 2);
const px = Number(q.get('px') ?? 0);
const py = Number(q.get('py') ?? 0);
const pan = Number(q.get('pan') ?? 0);
const reduced = q.get('reduced') === '1';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const w = window as unknown as { __ready?: boolean; __error?: string; __fps?: number };

async function main() {
  if (!isSceneId(id)) throw new Error(`unknown scene ${id}`);
  const rt = createBackdropRuntime({ canvas, night, reducedMotion: reduced, getPan: () => pan });
  rt.setPointer(px, py);
  const mod: BackdropSceneModule = await loadSceneModule(id);
  await rt.setScene(mod);
  // let it run in real time for `t` seconds (animations, parallax settle)
  await new Promise((r) => setTimeout(r, t * 1000));
  // measure fps over 1 s
  let frames = 0;
  const start = performance.now();
  await new Promise<void>((r) => {
    const tick = () => {
      frames++;
      if (performance.now() - start < 1000) requestAnimationFrame(tick);
      else r();
    };
    requestAnimationFrame(tick);
  });
  w.__fps = frames;
  w.__ready = true;
}

main().catch((e: unknown) => {
  w.__error = String(e instanceof Error ? e.stack ?? e.message : e);
  w.__ready = true;
});
