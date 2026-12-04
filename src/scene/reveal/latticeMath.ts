/**
 * Pure geometry for the reveal lattice: isometric line motifs (cube corners, zig-zags, triangles)
 * snapped to a cubic grid inside a cylindrical shell, plus label anchors. Deterministic per seed.
 *
 * Output is laid out for a single `LineSegments` draw call whose vertex shader "grows" each
 * segment from its start point (see `segmentGrowth`, mirrored in Lattice.tsx GLSL).
 */

export interface LatticeOptions {
  /** Outer radius of the cylindrical shell (world units). */
  radius: number;
  /** Total height, centred on y = 0. */
  height: number;
  /** Number of motifs (each 3–4 segments). */
  count: number;
  /** Inner radius (keeps lines off the camera). Default radius * 0.3. */
  innerRadius?: number;
  /** Grid step. Default radius / 6. */
  cell?: number;
  /** Number of counting labels. Default 24. */
  labels?: number;
  seed?: number;
}

export interface LatticeLabel {
  position: [number, number, number];
  /** Starting two-digit value 0..99. */
  base: number;
  /** How much the value counts up over the growth. */
  span: number;
  /** 0..1 growth delay (same unit as segments). */
  delay: number;
}

export interface LatticeData {
  /** 2 vertices per segment: [start, end]. xyz each. */
  positions: Float32Array;
  /** Segment start point repeated for both vertices (xyz). */
  starts: Float32Array;
  /** Per-vertex growth delay 0..1 (same for both vertices of a segment). */
  delays: Float32Array;
  segmentCount: number;
  labels: LatticeLabel[];
}

/** mulberry32: tiny deterministic PRNG returning [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How much of a segment with `delay` is drawn at lattice growth `grow` (both 0..1). Monotonic in grow; 1 at grow = 1. */
export function segmentGrowth(grow: number, delay: number): number {
  const g = (grow - delay * 0.7) / 0.3;
  return Math.min(1, Math.max(0, g));
}

/** Two-digit label value at growth `grow`. */
export function labelValue(base: number, span: number, grow: number): number {
  const g = Math.min(1, Math.max(0, Number.isFinite(grow) ? grow : 1));
  return Math.floor(base + span * g) % 100;
}

type V3 = [number, number, number];

export function buildLattice(opts: LatticeOptions): LatticeData {
  const radius = Math.max(1e-3, opts.radius);
  const height = Math.max(0, opts.height);
  const count = Math.max(0, Math.floor(opts.count));
  const inner = Math.min(radius, Math.max(0, opts.innerRadius ?? radius * 0.3));
  const cell = Math.max(1e-3, opts.cell ?? radius / 6);
  const labelCount = Math.max(0, Math.floor(opts.labels ?? 24));
  const rand = mulberry32(opts.seed ?? 1);

  const segs: { a: V3; b: V3; delay: number }[] = [];
  const vertices: { p: V3; delay: number }[] = [];
  const snap = (v: number) => Math.round(v / cell) * cell;
  const maxDist = Math.hypot(radius, height / 2) || 1;

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(inner * inner + rand() * (radius * radius - inner * inner));
    const v: V3 = [snap(Math.cos(theta) * r), snap((rand() - 0.5) * height), snap(Math.sin(theta) * r)];
    const delay = Math.min(1, (Math.hypot(v[0], v[1], v[2]) / maxDist) * 0.75 + rand() * 0.25);
    const sx = rand() < 0.5 ? -1 : 1;
    const sy = rand() < 0.5 ? -1 : 1;
    const sz = rand() < 0.5 ? -1 : 1;
    const add = (p: V3, dx: number, dy: number, dz: number): V3 => [p[0] + dx * cell, p[1] + dy * cell, p[2] + dz * cell];
    const kind = rand();
    if (kind < 0.4) {
      // cube corner: three edges from one vertex
      const x = add(v, sx, 0, 0);
      const y = add(v, 0, sy, 0);
      const z = add(v, 0, 0, sz);
      segs.push({ a: v, b: x, delay }, { a: v, b: y, delay }, { a: v, b: z, delay });
      vertices.push({ p: v, delay }, { p: x, delay }, { p: y, delay }, { p: z, delay });
    } else if (kind < 0.7) {
      // zig-zag along X or Z
      const alongX = rand() < 0.5;
      const n = 3 + Math.floor(rand() * 2);
      let prev = v;
      vertices.push({ p: v, delay });
      for (let k = 1; k <= n; k++) {
        const next = alongX ? add(v, sx * k, k % 2 ? sy : 0, 0) : add(v, 0, k % 2 ? sy : 0, sz * k);
        segs.push({ a: prev, b: next, delay: Math.min(1, delay + k * 0.02) });
        vertices.push({ p: next, delay });
        prev = next;
      }
    } else {
      // right triangle with a diagonal (the isometric "folded" look)
      const alongX = rand() < 0.5;
      const a = alongX ? add(v, sx, 0, 0) : add(v, 0, 0, sz);
      const b = add(v, 0, sy, 0);
      segs.push({ a: v, b: a, delay }, { a, b, delay }, { a: b, b: v, delay });
      vertices.push({ p: v, delay }, { p: a, delay }, { p: b, delay });
    }
  }

  const n = segs.length;
  const positions = new Float32Array(n * 6);
  const starts = new Float32Array(n * 6);
  const delays = new Float32Array(n * 2);
  segs.forEach((sg, i) => {
    positions.set(sg.a, i * 6);
    positions.set(sg.b, i * 6 + 3);
    starts.set(sg.a, i * 6);
    starts.set(sg.a, i * 6 + 3);
    delays[i * 2] = sg.delay;
    delays[i * 2 + 1] = sg.delay;
  });

  // Labels at distinct vertices, chosen deterministically.
  const labels: LatticeLabel[] = [];
  const used = new Set<string>();
  const pool = vertices.slice();
  for (let i = 0; i < pool.length && labels.length < labelCount; i++) {
    const j = i + Math.floor(rand() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    const { p, delay } = pool[i];
    const k = p.map((c) => c.toFixed(4)).join(',');
    if (used.has(k)) continue;
    used.add(k);
    labels.push({ position: [p[0], p[1], p[2]], base: Math.floor(rand() * 60), span: 12 + Math.floor(rand() * 30), delay });
  }

  return { positions, starts, delays, segmentCount: n, labels };
}
