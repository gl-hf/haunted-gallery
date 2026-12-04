/**
 * Pure vertex data for the hall's batched meshes (one draw call each):
 * - all niches: tall round-top alcoves bent onto the cylinder wall, UV 0..1 per niche
 *   (u across, v bottom → top) so the RevealMaterial wireframe and top-down mask work per niche;
 * - all placards: flat quads below each painting's lower-right corner, UVs into a placard atlas.
 */
import { HALL, type HallItem, type HallLayout } from './layout';

export interface MeshData {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array | Uint32Array;
}

/** Columns across a niche and rows of its straight part / arch part. */
export const NICHE_GRID = { cols: 8, rectRows: 4, archRows: 14 } as const;

function indexArray(count: number, vertexCount: number): Uint16Array | Uint32Array {
  return vertexCount > 65535 ? new Uint32Array(count) : new Uint16Array(count);
}

/** Half width of a niche at local height `y` (0 = niche floor). */
export function nicheHalfWidth(item: Pick<HallItem, 'nicheWidth' | 'nicheHeight'>, y: number): number {
  const r = item.nicheWidth / 2;
  const rectTop = item.nicheHeight - r;
  if (y <= rectTop) return r;
  const dy = Math.min(r, y - rectTop);
  return Math.sqrt(Math.max(0, r * r - dy * dy));
}

export function buildNicheGeometry(layout: HallLayout): MeshData {
  const { cols, rectRows, archRows } = NICHE_GRID;
  const rows = rectRows + archRows;
  const perNiche = (cols + 1) * (rows + 1);
  const n = layout.items.length;
  const vertexCount = perNiche * n;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = indexArray(n * cols * rows * 6, vertexCount);
  const rho = layout.radius - HALL.nicheInset;
  let v = 0;
  let k = 0;
  layout.items.forEach((item, ni) => {
    const r = item.nicheWidth / 2;
    const rectTop = item.nicheHeight - r;
    for (let j = 0; j <= rows; j++) {
      // straight part: evenly in y; arch: evenly in angle, so the silhouette is a smooth semicircle
      let y: number;
      let hw: number;
      if (j <= rectRows) {
        y = (rectTop * j) / rectRows;
        hw = r;
      } else {
        const phi = ((j - rectRows) / archRows) * (Math.PI / 2);
        y = rectTop + r * Math.sin(phi);
        hw = r * Math.cos(phi);
      }
      if (j === rows) hw = 0;
      for (let i = 0; i <= cols; i++) {
        const x = -hw + (2 * hw * i) / cols;
        const a = item.angle + x / rho;
        positions[v * 3] = rho * Math.sin(a);
        positions[v * 3 + 1] = HALL.nicheBase + y;
        positions[v * 3 + 2] = -rho * Math.cos(a);
        uvs[v * 2] = x / item.nicheWidth + 0.5;
        uvs[v * 2 + 1] = y / item.nicheHeight;
        v++;
      }
    }
    const base = ni * perNiche;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = base + j * (cols + 1) + i;
        const b = a + 1;
        const c = a + cols + 1;
        const d = c + 1;
        // counter-clockwise seen from the room centre
        indices[k++] = a;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = d;
        indices[k++] = c;
      }
    }
  });
  return { positions, uvs, indices };
}

/** Placard atlas grid for `count` placards. */
export function placardAtlasGrid(count: number): { cols: number; rows: number } {
  const cols = Math.max(1, Math.min(6, count));
  return { cols, rows: Math.max(1, Math.ceil(count / cols)) };
}

/** Centre of the placard of `item` (world): under the painting, right-aligned with its right edge. */
export function placardCenter(item: HallItem): [number, number, number] {
  const [x, y, z] = item.position;
  const rx = Math.cos(item.angle);
  const rz = Math.sin(item.angle);
  const along = item.width / 2 - HALL.placardWidth / 2;
  const down = item.height / 2 + HALL.placardGap + HALL.placardHeight / 2;
  return [x + rx * along, y - down, z + rz * along];
}

export function buildPlacardGeometry(layout: HallLayout): MeshData {
  const n = layout.items.length;
  const { cols, rows } = placardAtlasGrid(n);
  const positions = new Float32Array(n * 4 * 3);
  const uvs = new Float32Array(n * 4 * 2);
  const indices = indexArray(n * 6, n * 4);
  const hw = HALL.placardWidth / 2;
  const hh = HALL.placardHeight / 2;
  layout.items.forEach((item, i) => {
    const [cx, cy, cz] = placardCenter(item);
    const rx = Math.cos(item.angle);
    const rz = Math.sin(item.angle);
    const col = i % cols;
    const row = Math.floor(i / cols);
    const u0 = col / cols;
    const u1 = (col + 1) / cols;
    // canvas row 0 is at the top; texture v = 1 is the top (flipY)
    const v1 = 1 - row / rows;
    const v0 = 1 - (row + 1) / rows;
    const corners: [number, number, number, number][] = [
      [-hw, -hh, u0, v0],
      [hw, -hh, u1, v0],
      [-hw, hh, u0, v1],
      [hw, hh, u1, v1],
    ];
    corners.forEach(([dx, dy, u, v], c) => {
      const p = (i * 4 + c) * 3;
      positions[p] = cx + rx * dx;
      positions[p + 1] = cy + dy;
      positions[p + 2] = cz + rz * dx;
      const q = (i * 4 + c) * 2;
      uvs[q] = u;
      uvs[q + 1] = v;
    });
    const b = i * 4;
    indices.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6);
  });
  return { positions, uvs, indices };
}
