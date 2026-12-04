import fc from 'fast-check';
import {
  OVERSCROLL,
  beginDrag,
  createLine,
  cursorFor,
  endDrag,
  frameLine,
  goTo,
  moveDrag,
  stepBy,
  takeCreakChange,
  takeNearestChange,
  wheelLine,
  type LineController,
} from './lineController';
import { MAX_SWING } from './physics';

const POS = [0, 2, 4, 6, 8, 10, 12];
const K = 1 / 200; // world units per px

function run(line: LineController, seconds: number, opts = { reduced: false, sway: 0.5 }, t0 = 1000) {
  let t = t0;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    t += 1000 / 60;
    frameLine(line, 1 / 60, { ...opts, now: t });
  }
  return t;
}

/** Drag by `dx` px in `steps` moves of 16 ms each, starting at t. Returns the release time. */
function drag(line: LineController, dx: number, steps = 10, t = 0, reduced = false) {
  beginDrag(line, 1, 700, 400, t);
  for (let i = 1; i <= steps; i++) {
    moveDrag(line, 1, 700 + (dx * i) / steps, 400, t + i * 16, K);
    frameLine(line, 1 / 60, { reduced, sway: 0.5, now: t + i * 16 });
  }
  endDrag(line, 1, t + steps * 16 + 4, reduced);
  return t + steps * 16 + 4;
}

describe('line controller', () => {
  it('starts centred on the first print', () => {
    const line = createLine(POS);
    expect(line.state.scroll).toBe(0);
    expect(takeNearestChange(line)).toBe(0);
    expect(takeNearestChange(line)).toBe(-1);
  });

  it('dragging left runs the line forward, glides with inertia and snaps onto a print', () => {
    const line = createLine(POS);
    const t = drag(line, -500);
    expect(line.drag.moved).toBe(true);
    const released = line.state.scroll;
    expect(released).toBeCloseTo(2.5, 5);
    expect(line.mode).toBe('glide');
    run(line, 4, undefined, t);
    expect(line.mode).toBe('idle');
    expect(line.state.scroll).toBeGreaterThan(released); // inertia carried it further
    expect(POS).toContain(line.state.scroll);
    expect(line.nearest).toBeGreaterThanOrEqual(1);
  });

  it('a press without travel is a click and does not move the line', () => {
    const line = createLine(POS);
    beginDrag(line, 1, 100, 100, 0);
    moveDrag(line, 1, 103, 102, 16, K);
    expect(endDrag(line, 1, 20, false)).toBe(false);
    run(line, 2);
    expect(line.state.scroll).toBe(0);
  });

  it('pressing a fast-moving line stops it without counting as a click', () => {
    const line = createLine(POS);
    const t = drag(line, -900, 6);
    run(line, 0.05, undefined, t);
    beginDrag(line, 2, 50, 50, t + 60);
    expect(line.drag.moved).toBe(true);
    expect(line.state.velocity).toBe(0);
  });

  it('keeps the line within the soft edges however hard it is flung', () => {
    fc.assert(
      fc.property(fc.integer({ min: -4000, max: 4000 }), fc.integer({ min: 1, max: 20 }), (dx, steps) => {
        const line = createLine(POS);
        let t = drag(line, dx, steps);
        for (let i = 0; i < 300; i++) {
          t += 16;
          frameLine(line, 1 / 60, { reduced: false, sway: 1, now: t });
          expect(line.state.scroll).toBeGreaterThanOrEqual(-OVERSCROLL - 1e-9);
          expect(line.state.scroll).toBeLessThanOrEqual(12 + OVERSCROLL + 1e-9);
          for (const s of line.springs) expect(Math.abs(s.angle)).toBeLessThanOrEqual(MAX_SWING + 1e-12);
        }
        expect(line.state.scroll).toBeGreaterThanOrEqual(-1e-3);
        expect(line.state.scroll).toBeLessThanOrEqual(12 + 1e-3);
      }),
      { numRuns: 60 },
    );
  });

  it('prints swing while the line moves and settle with SWAY 0', () => {
    const line = createLine(POS);
    const t = drag(line, -600);
    run(line, 0.3, { reduced: false, sway: 0.5 }, t);
    expect(line.springs.some((s) => Math.abs(s.angle) > 0.01)).toBe(true);
    run(line, 8, { reduced: false, sway: 0 }, t + 400);
    expect(frameLine(line, 1 / 60, { reduced: false, sway: 0, now: t + 9000 })).toBe(false);
  });

  it('arrow steps run to the neighbouring print and stop at the ends', () => {
    const line = createLine(POS);
    stepBy(line, 1, false);
    stepBy(line, 1, false); // queued on top of the current target
    run(line, 3);
    expect(line.state.scroll).toBe(4);
    stepBy(line, -1, true);
    expect(line.state.scroll).toBe(2);
    goTo(line, 99, true);
    expect(line.state.scroll).toBe(12);
    stepBy(line, 1, true);
    expect(line.state.scroll).toBe(12);
  });

  it('wheel scrolls directly, then snaps after a quiet moment', () => {
    const line = createLine(POS);
    wheelLine(line, 260, K, 1000, false);
    expect(line.state.scroll).toBeCloseTo(1.3);
    run(line, 3, undefined, 1000);
    expect(line.state.scroll).toBe(2);
  });

  it('reduced motion: no inertia, no sway, no overscroll after release', () => {
    const line = createLine(POS);
    drag(line, -500, 10, 0, true);
    expect(line.mode).toBe('idle');
    const at = line.state.scroll;
    run(line, 2, { reduced: true, sway: 1 });
    expect(line.state.scroll).toBe(at);
    expect(line.springs.every((s) => s.angle === 0)).toBe(true);
    drag(line, 3000, 4, 5000, true);
    expect(line.state.scroll).toBe(0);
  });

  it('drives line-creak only while dragging and the cursor reflects the state', () => {
    const line = createLine(POS);
    expect(cursorFor(line)).toBe('grab');
    beginDrag(line, 1, 0, 0, 0);
    for (let i = 1; i <= 5; i++) {
      moveDrag(line, 1, -i * 40, 0, i * 16, K);
      frameLine(line, 1 / 60, { reduced: false, sway: 0.5, now: i * 16 });
    }
    expect(cursorFor(line)).toBe('grabbing');
    const level = takeCreakChange(line);
    expect(level).toBeGreaterThan(0);
    expect(level).toBeLessThanOrEqual(1);
    endDrag(line, 1, 90, false);
    expect(takeCreakChange(line)).toBe(0);
    expect(takeCreakChange(line)).toBe(-1);
  });

  it('handles an empty line', () => {
    const line = createLine([]);
    stepBy(line, 1, false);
    expect(frameLine(line, 1 / 60, { reduced: false, sway: 0, now: 0 })).toBe(false);
    expect(line.mode).toBe('idle');
    expect(takeNearestChange(line)).toBe(-1);
  });
});
