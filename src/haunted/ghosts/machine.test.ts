import fc from 'fast-check';
import { mulberry32 } from '../random';
import { ghostConfig, initialGhostState, isCatchable, step, type GhostContext, type GhostEvent, type GhostState } from './machine';

const ctx = (over: Partial<GhostContext> = {}): GhostContext => ({ rand: mulberry32(1), reducedMotion: false, ...over });

function run(s: GhostState, events: GhostEvent[], c: GhostContext) {
  return events.reduce((acc, e) => step(acc, e, c), s);
}

describe('ghost machine', () => {
  it('starts hidden with a 5–14 s wait', () => {
    const s = initialGhostState(ctx());
    expect(s.phase).toBe('hidden');
    expect(s.wait).toBeGreaterThanOrEqual(5000);
    expect(s.wait).toBeLessThanOrEqual(14000);
  });

  it('hidden -> peek after the wait, only when on screen and not blocked', () => {
    const c = ctx();
    let s = initialGhostState(c, false);
    s = step(s, { type: 'tick', dt: 20000 }, c);
    expect(s.phase).toBe('hidden'); // off screen
    s = step(s, { type: 'tick', dt: 16, blocked: true }, c);
    s = step(s, { type: 'visible', visible: true }, c);
    s = step(s, { type: 'tick', dt: 16, blocked: true }, c);
    expect(s.phase).toBe('hidden'); // another ghost peeks
    s = step(s, { type: 'tick', dt: 16 }, c);
    expect(s.phase).toBe('peek');
  });

  it('peek -> hidden after the 3.5 s timeout with a fresh wait', () => {
    const c = ctx();
    let s: GhostState = { phase: 'peek', elapsed: 0, wait: 0, onScreen: true };
    s = step(s, { type: 'tick', dt: 3400 }, c);
    expect(s.phase).toBe('peek');
    s = step(s, { type: 'tick', dt: 200 }, c);
    expect(s.phase).toBe('hidden');
    expect(s.wait).toBeGreaterThanOrEqual(5000);
  });

  it('peek -> flee when the pointer comes within 140 px; flee -> hidden after 0.7 s', () => {
    const c = ctx();
    let s: GhostState = { phase: 'peek', elapsed: 100, wait: 0, onScreen: true };
    s = step(s, { type: 'pointer', distance: 200 }, c);
    expect(s.phase).toBe('peek');
    s = step(s, { type: 'pointer', distance: 139 }, c);
    expect(s.phase).toBe('flee');
    s = step(s, { type: 'tick', dt: 650 }, c);
    expect(s.phase).toBe('flee');
    s = step(s, { type: 'tick', dt: 60 }, c);
    expect(s.phase).toBe('hidden');
  });

  it('reduced motion: the flee fade is slower so the ghost stays catchable', () => {
    const c = ctx({ reducedMotion: true });
    let s: GhostState = { phase: 'flee', elapsed: 0, wait: 0, onScreen: true };
    s = step(s, { type: 'tick', dt: 900 }, c);
    expect(s.phase).toBe('flee');
    s = step(s, { type: 'click' }, c);
    expect(s.phase).toBe('caught');
  });

  it('click catches during peek and flee, not while hidden', () => {
    const c = ctx();
    expect(step({ phase: 'hidden', elapsed: 0, wait: 9000, onScreen: true }, { type: 'click' }, c).phase).toBe('hidden');
    expect(step({ phase: 'peek', elapsed: 0, wait: 0, onScreen: true }, { type: 'click' }, c).phase).toBe('caught');
    expect(step({ phase: 'flee', elapsed: 0, wait: 0, onScreen: true }, { type: 'click' }, c).phase).toBe('caught');
  });

  it('stay mode (?ghosts=now): peeks immediately and never times out or flees', () => {
    const c = ctx({ config: ghostConfig({ stay: true }) });
    let s = initialGhostState(c, false);
    expect(s.wait).toBe(0);
    s = step(s, { type: 'tick', dt: 16 }, c);
    expect(s.phase).toBe('peek');
    s = run(s, [{ type: 'pointer', distance: 0 }, { type: 'tick', dt: 60_000 }], c);
    expect(s.phase).toBe('peek');
    expect(isCatchable(s)).toBe(true);
  });

  it('step is pure (does not mutate its input)', () => {
    const c = ctx();
    const s: GhostState = { phase: 'peek', elapsed: 0, wait: 0, onScreen: true };
    const copy = { ...s };
    step(s, { type: 'click' }, c);
    expect(s).toEqual(copy);
  });

  const eventArb: fc.Arbitrary<GhostEvent> = fc.oneof(
    fc.record({ type: fc.constant('tick' as const), dt: fc.double({ min: -10, max: 20000, noNaN: true }), blocked: fc.boolean() }),
    fc.record({ type: fc.constant('visible' as const), visible: fc.boolean() }),
    fc.record({ type: fc.constant('pointer' as const), distance: fc.double({ min: 0, max: 2000, noNaN: true }) }),
    fc.constant({ type: 'click' as const }),
  );

  it('property: caught is absorbing', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), fc.array(eventArb, { maxLength: 60 }), fc.boolean(), (before, after, reduced) => {
        const c = ctx({ reducedMotion: reduced });
        let s = run(initialGhostState(c), before, c);
        if (s.phase !== 'caught') s = { ...s, phase: 'caught' };
        return run(s, after, c).phase === 'caught';
      }),
    );
  });

  it('property: only a click reaches caught, and only from peek or flee', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 80 }), (events) => {
        const c = ctx();
        let s = initialGhostState(c);
        for (const e of events) {
          const n = step(s, e, c);
          if (n.phase === 'caught' && s.phase !== 'caught' && !(e.type === 'click' && isCatchable(s))) return false;
          if (s.phase === 'hidden' && n.phase === 'flee') return false;
          s = n;
        }
        return true;
      }),
    );
  });

  it('property: at most one ghost of a host peeks when hosts pass `blocked`', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 1 }), eventArb), { maxLength: 80 }), (events) => {
        const c = ctx();
        const ghosts = [initialGhostState(c), initialGhostState(c)];
        for (const [i, e] of events) {
          const other = ghosts[1 - i];
          const ev = e.type === 'tick' ? { ...e, blocked: other.phase === 'peek' || other.phase === 'flee' } : e;
          ghosts[i] = step(ghosts[i], ev, c);
          const showing = ghosts.filter((g) => g.phase === 'peek' || g.phase === 'flee').length;
          if (showing > 1) return false;
        }
        return true;
      }),
    );
  });
});
