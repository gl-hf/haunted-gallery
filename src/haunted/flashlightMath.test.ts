import fc from 'fast-check';
import { flickerNoise, hasSceneMounted, smoothFactor } from './flashlightMath';

describe('flashlight helpers', () => {
  it('property: flicker stays within [0.8, 1]', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 1e5, noNaN: true }), (t) => {
      const v = flickerNoise(t);
      return v >= 0.8 && v <= 1;
    }));
  });

  it('property: smoothing factor is in [0, 1] and grows with dt', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1000, noNaN: true }), fc.double({ min: 0, max: 1000, noNaN: true }), (a, b) => {
        const fa = smoothFactor(a);
        const fb = smoothFactor(b);
        return fa >= 0 && fa <= 1 && (a <= b ? fa <= fb : fa >= fb);
      }),
    );
  });

  it('detects a mounted scene', () => {
    expect(hasSceneMounted(document)).toBe(false);
    document.documentElement.dataset.canvas = 'on';
    expect(hasSceneMounted(document)).toBe(true);
    delete document.documentElement.dataset.canvas;
    const el = document.createElement('div');
    el.dataset.testid = 'scene-root';
    document.body.appendChild(el);
    expect(hasSceneMounted(document)).toBe(true);
    el.remove();
  });
});
