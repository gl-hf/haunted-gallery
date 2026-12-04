/**
 * Tiling value-noise texels for the shaders: a size² RGBA8 array whose channels hold smooth value noise with
 * 8 / 16 / 32 / 64 cells per repeat (R / G / B / A). Every channel tiles, so one RepeatWrapping lookup is a seamless
 * 4-octave fbm. Deterministic (integer hash), built once at scene creation.
 */
const CELLS = [8, 16, 32, 64] as const;

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function tilingNoise(size = 256): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    const cells = CELLS[c];
    const k = size / cells;
    for (let y = 0; y < size; y++) {
      const gy = y / k;
      const iy = Math.floor(gy);
      const fy = gy - iy;
      const uy = fy * fy * (3 - 2 * fy);
      const y0 = iy % cells;
      const y1 = (iy + 1) % cells;
      for (let x = 0; x < size; x++) {
        const gx = x / k;
        const ix = Math.floor(gx);
        const fx = gx - ix;
        const ux = fx * fx * (3 - 2 * fx);
        const x0 = ix % cells;
        const x1 = (ix + 1) % cells;
        const a = hash(x0, y0, c);
        const b = hash(x1, y0, c);
        const d = hash(x0, y1, c);
        const e = hash(x1, y1, c);
        const v = (a + (b - a) * ux) * (1 - uy) + (d + (e - d) * ux) * uy;
        out[(y * size + x) * 4 + c] = Math.round(v * 255);
      }
    }
  }
  return out;
}
