import fc from 'fast-check';
import { checkEncodedBudget, coverCrop, fitWithin, MAX_ENCODED_BYTES, MAX_SOURCE_BYTES, sameAspect, validateImageFile } from './image';

const dim = fc.integer({ min: 1, max: 20000 });
const edge = fc.integer({ min: 16, max: 4096 });

describe('fitWithin', () => {
  it('scales the long edge down to maxEdge', () => {
    expect(fitWithin(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3000, 4000, 512)).toEqual({ width: 384, height: 512 });
  });

  it('does not upscale small images', () => {
    expect(fitWithin(300, 200, 2048)).toEqual({ width: 300, height: 200 });
  });

  it('throws on invalid sizes', () => {
    expect(() => fitWithin(0, 10, 10)).toThrow(RangeError);
    expect(() => fitWithin(10, Number.NaN, 10)).toThrow(RangeError);
    expect(() => fitWithin(10, 10, -1)).toThrow(RangeError);
  });

  it('never exceeds maxEdge', () => {
    fc.assert(
      fc.property(dim, dim, edge, (w, h, max) => {
        const r = fitWithin(w, h, max);
        expect(r.width).toBeLessThanOrEqual(max);
        expect(r.height).toBeLessThanOrEqual(max);
        expect(r.width).toBeGreaterThanOrEqual(1);
        expect(r.height).toBeGreaterThanOrEqual(1);
      }),
    );
  });

  it('never upscales', () => {
    fc.assert(
      fc.property(dim, dim, edge, (w, h, max) => {
        const r = fitWithin(w, h, max);
        expect(r.width).toBeLessThanOrEqual(w);
        expect(r.height).toBeLessThanOrEqual(h);
      }),
    );
  });

  it('keeps the aspect ratio within 1px and the long edge at min(max, long)', () => {
    fc.assert(
      fc.property(dim, dim, edge, (w, h, max) => {
        const r = fitWithin(w, h, max);
        const scale = Math.min(1, max / Math.max(w, h));
        expect(Math.abs(r.width - w * scale)).toBeLessThanOrEqual(1);
        expect(Math.abs(r.height - h * scale)).toBeLessThanOrEqual(1);
        expect(Math.max(r.width, r.height)).toBe(Math.min(max, Math.max(w, h)));
      }),
    );
  });

  it('returns whole pixels', () => {
    fc.assert(
      fc.property(dim, dim, edge, (w, h, max) => {
        const r = fitWithin(w, h, max);
        expect(Number.isInteger(r.width) && Number.isInteger(r.height)).toBe(true);
      }),
    );
  });
});

describe('coverCrop', () => {
  it('crops to the target aspect, centred, inside the source', () => {
    fc.assert(
      fc.property(dim, dim, dim, dim, (sw, sh, tw, th) => {
        const c = coverCrop({ width: sw, height: sh }, { width: tw, height: th });
        expect(c.sx).toBeGreaterThanOrEqual(-1e-6);
        expect(c.sy).toBeGreaterThanOrEqual(-1e-6);
        expect(c.sx + c.sw).toBeLessThanOrEqual(sw + 1e-6);
        expect(c.sy + c.sh).toBeLessThanOrEqual(sh + 1e-6);
        expect(c.sw / c.sh).toBeCloseTo(tw / th, 3);
      }),
    );
  });
});

describe('validateImageFile', () => {
  it('accepts images up to 15 MB', () => {
    expect(validateImageFile({ type: 'image/jpeg', size: 1024 })).toBeNull();
    expect(validateImageFile({ type: 'image/png', size: MAX_SOURCE_BYTES })).toBeNull();
  });

  it('rejects non-images, empty and oversized files', () => {
    expect(validateImageFile({ type: 'application/pdf', size: 10 })).toMatch(/image file/);
    expect(validateImageFile({ type: '', size: 10 })).toMatch(/image file/);
    expect(validateImageFile({ type: 'image/png', size: 0 })).toMatch(/empty/);
    expect(validateImageFile({ type: 'image/png', size: MAX_SOURCE_BYTES + 1 })).toMatch(/15 MB/);
  });
});

describe('checkEncodedBudget', () => {
  it('flags payloads over the limit', () => {
    const half = new Blob([new Uint8Array(MAX_ENCODED_BYTES / 2)]);
    expect(checkEncodedBudget([half, half, null])).toBeNull();
    expect(checkEncodedBudget([half, half, new Blob(['x'])])).toMatch(/limit/);
  });
});

describe('sameAspect', () => {
  it('accepts the same shape at different sizes and within 1%', () => {
    expect(sameAspect({ width: 1600, height: 2000 }, { width: 410, height: 512 })).toBe(true);
    expect(sameAspect({ width: 1000, height: 1000 }, { width: 1009, height: 1000 })).toBe(true);
  });
  it('rejects a different shape and invalid sizes', () => {
    expect(sameAspect({ width: 1600, height: 2000 }, { width: 2000, height: 1600 })).toBe(false);
    expect(sameAspect({ width: 1000, height: 1000 }, { width: 1030, height: 1000 })).toBe(false);
    expect(sameAspect({ width: 0, height: 1000 }, { width: 1000, height: 1000 })).toBe(false);
  });
  it('is symmetric and true for any size scaled by itself', () => {
    fc.assert(
      fc.property(dim, dim, fc.integer({ min: 1, max: 8 }), (w, h, k) => {
        expect(sameAspect({ width: w, height: h }, { width: w * k, height: h * k })).toBe(true);
        const other = { width: h, height: w + h };
        expect(sameAspect({ width: w, height: h }, other)).toBe(sameAspect(other, { width: w, height: h }));
      }),
    );
  });
});
