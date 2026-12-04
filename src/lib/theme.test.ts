import fc from 'fast-check';
import { choiceExpiry, isHauntingHour, nextMidnight, parseChoice, resolveTheme, type Theme, type ThemeChoice } from './theme';

const HOUR = 3_600_000;
const FROM = new Date(2020, 0, 1).getTime();
const TO = new Date(2035, 11, 31).getTime();

const themeArb = fc.constantFrom<Theme>('light', 'haunted');
const instantArb = fc.integer({ min: FROM, max: TO });
const fracArb = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });

/** Run `fn` with the process time zone switched (Node re-reads process.env.TZ at runtime). */
function inZone(tz: string, fn: () => void) {
  const prev = process.env.TZ;
  process.env.TZ = tz;
  try {
    fn();
  } finally {
    if (prev === undefined) delete process.env.TZ;
    else process.env.TZ = prev;
  }
}

const ZONES = ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'Australia/Sydney', 'Asia/Kolkata'];

describe('resolveTheme', () => {
  it('a user choice wins until the next local noon', () => {
    fc.assert(
      fc.property(themeArb, instantArb, fracArb, (theme, at, frac) => {
        const expiry = choiceExpiry(at);
        const now = new Date(at + Math.floor(frac * (expiry - at)));
        expect(resolveTheme({ theme, at }, now)).toBe(theme);
      }),
    );
  });

  it('after the next noon the clock decides again', () => {
    fc.assert(
      fc.property(themeArb, instantArb, fc.integer({ min: 0, max: 48 * HOUR }), (theme, at, after) => {
        const now = new Date(choiceExpiry(at) + after);
        expect(resolveTheme({ theme, at }, now)).toBe(isHauntingHour(now) ? 'haunted' : 'light');
      }),
    );
  });

  it('the expiry is a local 12:00 strictly after the choice, within ~a day', () => {
    for (const tz of ZONES) {
      inZone(tz, () => {
        fc.assert(
          fc.property(instantArb, (at) => {
            const exp = choiceExpiry(at);
            const d = new Date(exp);
            expect(exp).toBeGreaterThan(at);
            expect(exp - at).toBeLessThanOrEqual(25 * HOUR);
            expect([d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([12, 0, 0]);
          }),
          { numRuns: 200 },
        );
      });
    }
  });

  it('without a choice: haunted from 00:00 to 04:59, light otherwise', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2020, max: 2035 }), fc.integer({ min: 0, max: 11 }), fc.integer({ min: 1, max: 28 }), fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }), (y, m, d, h, min) => {
        const now = new Date(y, m, d, h, min);
        const expected: Theme = now.getHours() < 5 ? 'haunted' : 'light';
        expect(resolveTheme(null, now)).toBe(expected);
      }),
    );
    expect(resolveTheme(null, new Date(2026, 9, 31, 0, 0))).toBe('haunted');
    expect(resolveTheme(null, new Date(2026, 9, 31, 4, 59, 59))).toBe('haunted');
    expect(resolveTheme(null, new Date(2026, 9, 31, 5, 0))).toBe('light');
    expect(resolveTheme(null, new Date(2026, 9, 31, 23, 59))).toBe('light');
  });

  it('ignores invalid or future-dated choices', () => {
    const now = new Date(2026, 9, 31, 14, 0);
    expect(resolveTheme({ theme: 'haunted', at: Number.NaN }, now)).toBe('light');
    expect(resolveTheme({ theme: 'haunted', at: now.getTime() + 10 * 60_000 }, now)).toBe('light');
    expect(resolveTheme({ theme: 'dark' as Theme, at: now.getTime() }, now)).toBe('light');
    expect(resolveTheme({ theme: 'haunted', at: now.getTime() - 1000 }, now)).toBe('haunted');
  });
});

describe('nextMidnight', () => {
  const check = (now: Date) => {
    const nm = nextMidnight(now);
    expect(nm.getTime()).toBeGreaterThan(now.getTime());
    expect([nm.getHours(), nm.getMinutes(), nm.getSeconds(), nm.getMilliseconds()]).toEqual([0, 0, 0, 0]);
    expect(nm.getTime() - now.getTime()).toBeLessThanOrEqual(25 * HOUR);
    // No midnight is skipped: one ms earlier is still the same calendar day as `now`.
    const before = new Date(nm.getTime() - 1);
    expect([before.getFullYear(), before.getMonth(), before.getDate()]).toEqual([now.getFullYear(), now.getMonth(), now.getDate()]);
  };

  it('is strictly after now and at 00:00 local, in several time zones', () => {
    for (const tz of ZONES) {
      inZone(tz, () => {
        fc.assert(
          fc.property(instantArb, (t) => check(new Date(t))),
          { numRuns: 300 },
        );
      });
    }
  });

  it('handles the 2026 DST switch days (2026-03-29, 2026-10-25) at every minute offset', () => {
    for (const tz of ['Europe/Berlin', 'Europe/London', 'UTC']) {
      inZone(tz, () => {
        for (const [m, d] of [
          [2, 29],
          [9, 25],
        ] as const) {
          const start = new Date(2026, m, d, 0, 0, 0, 0).getTime();
          const end = new Date(2026, m, d + 1, 0, 0, 0, 0).getTime();
          fc.assert(
            fc.property(fc.integer({ min: start, max: end - 1 }), (t) => {
              const now = new Date(t);
              check(now);
              expect(nextMidnight(now).getTime()).toBe(end);
            }),
            { numRuns: 200 },
          );
        }
      });
    }
  });

  it('knows the DST days are 23h / 25h long in Berlin', () => {
    inZone('Europe/Berlin', () => {
      expect(nextMidnight(new Date(2026, 2, 29, 0, 0)).getTime() - new Date(2026, 2, 29, 0, 0).getTime()).toBe(23 * HOUR);
      expect(nextMidnight(new Date(2026, 9, 25, 0, 0)).getTime() - new Date(2026, 9, 25, 0, 0).getTime()).toBe(25 * HOUR);
    });
  });

  it('from exactly midnight returns the following midnight', () => {
    const now = new Date(2026, 9, 31, 0, 0, 0, 0);
    expect(nextMidnight(now).getTime()).toBe(new Date(2026, 10, 1).getTime());
  });
});

describe('parseChoice', () => {
  it('round-trips a valid choice', () => {
    fc.assert(
      fc.property(themeArb, fc.integer({ min: 0, max: TO }), (theme, at) => {
        const c: ThemeChoice = { theme, at };
        expect(parseChoice(JSON.stringify(c))).toEqual(c);
      }),
    );
  });

  it('rejects garbage', () => {
    for (const raw of [null, '', 'null', '[]', '{}', '"haunted"', '{', '{"theme":"dark","at":1}', '{"theme":"light","at":"1"}', '{"theme":"light"}', '{"at":5}', 'undefined']) {
      expect(parseChoice(raw)).toBeNull();
    }
  });

  it('never throws and only returns well-formed choices', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json()), (raw) => {
        const out = parseChoice(raw);
        if (out !== null) {
          expect(['light', 'haunted']).toContain(out.theme);
          expect(typeof out.at).toBe('number');
        }
      }),
    );
  });
});
