/** A 256×256 tiling value-noise texture (2 octaves), built once per scene; periodic by construction. */
import { DataTexture, LinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';

export function buildNoise(size: number, values: (i: number) => number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const octave = (cells: number, seedOffset: number) => {
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) lattice[i] = values(i + seedOffset);
    return (x: number, y: number) => {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const at = (i: number, j: number) => lattice[(j % cells) * cells + (i % cells)];
      const a = at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx;
      const b = at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx;
      return a * (1 - sy) + b * sy;
    };
  };
  const o1 = octave(8, 0);
  const o2 = octave(16, 1000);
  const o3 = octave(32, 3000);
  const g1 = octave(16, 5000);
  const g2 = octave(32, 7000);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = o1(x, y) * 0.55 + o2(x, y) * 0.3 + o3(x, y) * 0.15;
      // G: an independent, finer noise (a second octave available from the same fetch)
      const fine = g1(x, y) * 0.6 + g2(x, y) * 0.4;
      const k = (y * size + x) * 4;
      data[k] = data[k + 2] = Math.round(n * 255);
      data[k + 1] = Math.round(fine * 255);
      data[k + 3] = 255;
    }
  }
  return data;
}

export function createNoiseTexture(seed: number): DataTexture {
  // integer hash → 0..1 (deterministic)
  const values = (i: number) => {
    let h = Math.imul(i ^ seed, 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const size = 256;
  const tex = new DataTexture(buildNoise(size, values), size, size, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
