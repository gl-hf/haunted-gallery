import fc from 'fast-check';
import { GLYPHS, SETTLED_GLYPH, scrambleGlyphs, settleGlyphs, shouldSkipGate } from './gate';

describe('scrambleGlyphs', () => {
  it('defaults to 10 glyphs', () => {
    expect(scrambleGlyphs(Math.random)).toHaveLength(10);
  });

  it('has the requested length and only "=-+" glyphs for any rand output', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 40 }), fc.integer({ min: 0, max: 40 }), (values, length) => {
        let i = 0;
        const rand = () => values[i++ % values.length];
        const out = scrambleGlyphs(rand, length);
        expect(out).toHaveLength(length);
        for (const ch of out) expect(GLYPHS).toContain(ch);
      }),
    );
  });

  it('survives a misbehaving rand (NaN, negatives, >= 1)', () => {
    const vals = [NaN, -3, 1, 7, Infinity];
    let i = 0;
    const out = scrambleGlyphs(() => vals[i++ % vals.length], 10);
    expect(out).toMatch(/^[=+-]{10}$/);
  });
});

describe('settleGlyphs', () => {
  const line = fc.stringMatching(/^[=+-]{1,20}$/);

  it('keeps length, 0 = unchanged, 1 = all settled', () => {
    fc.assert(
      fc.property(line, fc.double({ min: 0, max: 1, noNaN: true }), (l, a) => {
        expect(settleGlyphs(l, a)).toHaveLength(l.length);
        expect(settleGlyphs(l, 0)).toBe(l);
        expect(settleGlyphs(l, 1)).toBe(SETTLED_GLYPH.repeat(l.length));
      }),
    );
  });

  it('settles from the centre outwards and monotonically', () => {
    expect(settleGlyphs('++++++++++', 0.2)).toBe('++++--++++');
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (a, b) => {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const count = (x: string) => [...x].filter((c) => c === SETTLED_GLYPH).length;
        expect(count(settleGlyphs('++++++++++', hi))).toBeGreaterThanOrEqual(count(settleGlyphs('++++++++++', lo)));
      }),
    );
  });
});

describe('shouldSkipGate', () => {
  const base = { entered: null, search: '', pathname: '/' };
  it('shows the gate by default', () => expect(shouldSkipGate(base)).toBe(false));
  it('skips after entering this session', () => expect(shouldSkipGate({ ...base, entered: '1' })).toBe(true));
  it('ignores other storage values', () => expect(shouldSkipGate({ ...base, entered: '0' })).toBe(false));
  it('skips with ?gate=0', () => expect(shouldSkipGate({ ...base, search: '?theme=haunted&gate=0' })).toBe(true));
  it('does not skip with ?gate=1', () => expect(shouldSkipGate({ ...base, search: '?gate=1' })).toBe(false));
  it('skips under /admin', () => {
    expect(shouldSkipGate({ ...base, pathname: '/admin' })).toBe(true);
    expect(shouldSkipGate({ ...base, pathname: '/admin/series/new' })).toBe(true);
    expect(shouldSkipGate({ ...base, pathname: '/series/admin' })).toBe(false);
  });
});
