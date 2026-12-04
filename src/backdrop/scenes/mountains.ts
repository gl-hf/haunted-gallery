/**
 * Mountains with a waterfall: the default, hero backdrop (spec scene-backdrops, task 7).
 *
 * Draw order (9 draw calls at night, 7 by day):
 *   back      one opaque pass: mid range → haze band → far range → sky (day/night crossfade, stars, moon)
 *   birds     three tiny V strokes (day)
 *   ghosts    three faint Kiro ghosts over the valley (night)
 *   cliff     the waterfall massif, a feature placed once per panorama turn, with animated water
 *   plume     rising, drifting mist above the plunge pool
 *   hills     forest hills with the valley mist band behind them
 *   near      ground + rocks; the tall framing pines are drawn as column rects of the same layer
 *   fireflies (night)
 * Every tiled layer scrolls a whole number of tiles per panorama turn; night is a grade of the day textures (only the
 * sky has a night asset). Geometry is kept tight (cliff hull, pine columns) and the back layers are composited in
 * one pass because fragment work dominates on weak GPUs.
 * Maths lives in `mountains/pan.ts`, geometry shared with the art generator in `mountains/layout.ts`.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  Mesh,
  NoColorSpace,
  NormalBlending,
  PlaneGeometry,
  Points,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
  type Object3D,
  type Texture,
} from 'three';
import type { AudioSourceHint, BackdropFrame, BackdropSceneInstance, BackdropSceneModule } from '../contracts';
import {
  CLIFF_CUT_Y,
  CLIFF_PHASE,
  CLIFF_PROFILE,
  FALLS,
  NEAR_GROUND_TOP,
  NEAR_SECTION_Y,
  NEAR_TALL_GROUPS,
  TURN,
  layer,
  profileY,
  type MountainLayerSpec,
} from './mountains/layout';
import { tilingNoise } from './mountains/noise';
import { featureX, layerOffset, parallaxShiftY, parallaxTiles, waterfallAudio, wrapSigned } from './mountains/pan';
import {
  BACK_FRAG,
  BIRD_FRAG,
  BIRD_VERT,
  FIREFLY_FRAG,
  FIREFLY_VERT,
  GHOST_FRAG,
  GHOST_VERT,
  LAYER_FRAG,
  MOON_FRAG,
  PLUME_FRAG,
  QUAD_VERT,
  RECTS_VERT,
  WATER_FRAG,
} from './mountains/shaders';

const BASE = '/backdrops/mountains/';
const TEXTURES = ['sky-day', 'sky-night', 'far', 'midfar', 'cliff', 'hills', 'near', 'falls-mask'] as const;
type TexName = (typeof TEXTURES)[number];
const FIREFLIES = 48;
const GHOSTS = 3;
const BIRDS = 3;
const BAND_TILE = TURN / 3;
/** Tile u of the moon (in view at pan 0, upper right) and its screen y. */
const MOON = { u: 0.5 + 0.56 / layer('sky').width, y: 0.315 };

/** Night grade per land layer: farther = more lift (moonlit haze), nearer = darker, near-silhouette foreground. */
const GRADE = {
  far: { gain: 0.56, lift: [0.07, 0.1, 0.19], rim: 0.55 },
  midfar: { gain: 0.42, lift: [0.05, 0.07, 0.15], rim: 0.5 },
  cliff: { gain: 0.3, lift: [0.03, 0.045, 0.11], rim: 0.45 },
  hills: { gain: 0.24, lift: [0.025, 0.035, 0.08], rim: 0.25 },
  near: { gain: 0.11, lift: [0.012, 0.016, 0.04], rim: 0.18 },
} as const;

const GHOST_BASE = [-0.62, 0.58, 1.1] as const;
const GHOST_Y = [0.05, 0.11, 0.0] as const;
const GHOST_SIZE = [0.026, 0.019, 0.022] as const;

/** n quads in one geometry with attributes aCorner (0..1, or −1..1 when signed) and aIdx. */
function quadBatch(count: number, signed: boolean): BufferGeometry {
  const g = new BufferGeometry();
  const corners = new Float32Array(count * 8);
  const idx = new Float32Array(count * 4);
  const index: number[] = [];
  const lo = signed ? -1 : 0;
  const c = [lo, lo, 1, lo, 1, 1, lo, 1];
  for (let q = 0; q < count; q++) {
    corners.set(c, q * 8);
    idx.fill(q, q * 4, q * 4 + 4);
    const o = q * 4;
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(count * 12), 3));
  g.setAttribute('aCorner', new BufferAttribute(corners, 2));
  g.setAttribute('aIdx', new BufferAttribute(idx, 1));
  g.setIndex(index);
  return g;
}

/** Strip mesh hugging the massif: from the silhouette (+ margin for pines and noise) down to CLIFF_CUT_Y. */
function cliffHull(width: number): BufferGeometry {
  const n = 96;
  const pos = new Float32Array((n + 1) * 6);
  for (let i = 0; i <= n; i++) {
    const x = -width / 2 + (width * i) / n;
    // max over the neighbourhood so the hull never undercuts the silhouette between samples
    const top = Math.max(profileY(CLIFF_PROFILE, x - width / n), profileY(CLIFF_PROFILE, x), profileY(CLIFF_PROFILE, x + width / n)) + 0.075;
    pos.set([x, Math.max(top, CLIFF_CUT_Y + 0.01), 0, x, CLIFF_CUT_Y, 0], i * 6);
  }
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const mountainsScene: BackdropSceneModule = {
  id: 'mountains',
  async create(ctx): Promise<BackdropSceneInstance> {
    const loaded = await Promise.all(TEXTURES.map((n) => ctx.loadTexture(BASE + n)));
    const tex = Object.fromEntries(TEXTURES.map((n, i) => [n, loaded[i]])) as Record<TexName, Texture>;
    for (const n of TEXTURES) {
      const t = tex[n];
      t.colorSpace = NoColorSpace; // raw sRGB in, raw out: the painted colours stay exactly as authored
      t.generateMipmaps = false; // shown near 1:1; no mips also means no wrap/edge seams
      t.minFilter = LinearFilter;
      t.magFilter = LinearFilter;
      t.wrapS = n === 'cliff' || n === 'falls-mask' ? ClampToEdgeWrapping : RepeatWrapping;
      t.wrapT = ClampToEdgeWrapping;
      t.premultiplyAlpha = !(n === 'sky-day' || n === 'sky-night' || n === 'falls-mask');
      t.needsUpdate = true;
    }

    const noise = new DataTexture(tilingNoise(256), 256, 256, RGBAFormat);
    noise.wrapS = RepeatWrapping;
    noise.wrapT = RepeatWrapping;
    noise.magFilter = LinearFilter;
    noise.minFilter = LinearFilter;
    noise.needsUpdate = true;

    const quad = new PlaneGeometry(1, 1);
    const geometries: BufferGeometry[] = [quad];
    const materials: ShaderMaterial[] = [];
    const objects: Object3D[] = [];
    const shared = { uNoise: { value: noise }, uTime: { value: 0 }, uNight: { value: 0 } };

    let order = 0;
    const add = <T extends Object3D>(o: T): T => {
      o.renderOrder = order++;
      o.frustumCulled = false;
      ctx.scene.add(o);
      objects.push(o);
      return o;
    };
    const material = (frag: string, uniforms: Record<string, IUniform>, opts: { defines?: Record<string, string>; vert?: string; additive?: boolean; opaque?: boolean } = {}) => {
      const m = new ShaderMaterial({
        vertexShader: opts.vert ?? QUAD_VERT,
        fragmentShader: frag,
        uniforms: { ...uniforms, uNoise: shared.uNoise, uTime: shared.uTime, uNight: shared.uNight },
        defines: opts.defines,
        transparent: !opts.opaque,
        premultipliedAlpha: true,
        blending: opts.additive ? AdditiveBlending : NormalBlending,
        depthTest: false,
        depthWrite: false,
      });
      materials.push(m);
      return m;
    };
    const bandUniforms = (y: number, half: number, day: [number, number, number], night: [number, number, number], alpha: [number, number, number]) => ({
      uBand: { value: new Vector4(y, half, BAND_TILE, 0) },
      uBandDay: { value: new Vector3(...day) },
      uBandNight: { value: new Vector3(...night) },
      uBandAlpha: { value: new Vector3(...alpha) },
      uBandShiftY: { value: 0 },
    });
    const BAND_FAR_PARALLAX = 0.008;
    const BAND_VALLEY_PARALLAX = 0.017;

    // ---------------------------------------------------------------- back: sky + far + haze band + mid range
    const sky = layer('sky');
    const far = layer('far');
    const mid = layer('midfar');
    const farBand = bandUniforms(0.015, 0.05, [0.98, 0.89, 0.8], [0.3, 0.37, 0.56], [0.5, 0.42, 0.13]);
    const backU = {
      uDay: { value: tex['sky-day'] },
      uNightTex: { value: tex['sky-night'] },
      uRect: { value: new Vector4(sky.width, sky.y0, sky.height, 0) },
      uShiftY: { value: 0 },
      uFarTex: { value: tex.far },
      uFarRect: { value: new Vector4(far.width, far.y0, far.height, 0) },
      uFarShiftY: { value: 0 },
      uMidTex: { value: tex.midfar },
      uMidRect: { value: new Vector4(mid.width, mid.y0, mid.height, 0) },
      uMidShiftY: { value: 0 },
      uGradeFar: { value: new Vector4(GRADE.far.gain, ...GRADE.far.lift) },
      uGradeMid: { value: new Vector4(GRADE.midfar.gain, ...GRADE.midfar.lift) },
      uRim: { value: new Vector2(GRADE.far.rim, GRADE.midfar.rim) },
      ...farBand,
    };
    const back = add(new Mesh(quad, material(BACK_FRAG, backU, { opaque: true })));
    // below y ≈ -0.36 the mid range is hidden by the hills and the near ground
    back.position.y = 0.1;
    back.scale.y = 0.92;

    // ---------------------------------------------------------------- birds (day)
    const birdGeo = quadBatch(BIRDS, true);
    geometries.push(birdGeo);
    const birdU = { uBirds: { value: Array.from({ length: BIRDS }, () => new Vector4()) }, uAlpha: { value: 0 }, uLine: { value: 0.1 } };
    const birds = add(new Mesh(birdGeo, material(BIRD_FRAG, birdU, { vert: BIRD_VERT })));

    // ---------------------------------------------------------------- moon (night)
    const MOON_HALF = 0.3;
    const moonU = { uMoon: { value: new Vector3() }, uUnitPx: { value: 1 / 900 }, uHalf: { value: MOON_HALF } };
    const moon = add(new Mesh(quad, material(MOON_FRAG, moonU)));
    moon.scale.set(MOON_HALF * 2, MOON_HALF * 2, 1);

    // ---------------------------------------------------------------- ghosts (night), over the valley behind the cliff
    const ghostGeo = quadBatch(GHOSTS, true);
    geometries.push(ghostGeo);
    const ghostU = { uGhosts: { value: Array.from({ length: GHOSTS }, () => new Vector4()) } };
    const ghosts = add(new Mesh(ghostGeo, material(GHOST_FRAG, ghostU, { vert: GHOST_VERT })));

    // ---------------------------------------------------------------- land layers in front
    type FrontId = 'cliff' | 'hills' | 'near';
    const landUniforms = (id: FrontId) => {
      const spec = layer(id);
      const g = GRADE[id];
      return {
        uTex: { value: tex[id] },
        uRect: { value: new Vector4(spec.width, spec.y0, spec.height, 0) },
        uShiftY: { value: 0 },
        uNightLift: { value: new Vector3(...g.lift) },
        uNightGain: { value: g.gain },
        uMoonRim: { value: g.rim },
      };
    };

    const cliffSpec = layer('cliff');
    const hull = cliffHull(cliffSpec.width);
    geometries.push(hull);
    const cliffU = landUniforms('cliff');
    const cliff = add(new Mesh(hull, material(LAYER_FRAG, cliffU, { defines: { FEATURE: '' } })));

    // animated water on a small quad over the falls mask
    const mk = FALLS.mask;
    const waterU = {
      uMask: { value: tex['falls-mask'] },
      uMaskRect: { value: new Vector4(mk.x0, mk.y0, mk.x1, mk.y1) },
      uFalls: { value: new Vector4(FALLS.x, FALLS.lipY, FALLS.poolY, FALLS.pool.halfWidth) },
      uFallsW: { value: new Vector3(FALLS.topHalfWidth, FALLS.bottomHalfWidth, FALLS.pool.halfHeight) },
      uOrigin: { value: new Vector2() },
    };
    const water = add(new Mesh(quad, material(WATER_FRAG, waterU)));
    water.scale.set(mk.x1 - mk.x0, mk.y1 - mk.y0, 1);

    const plumeU = { uCenter: { value: new Vector3(0, FALLS.poolY, 0) } };
    const plume = add(new Mesh(quad, material(PLUME_FRAG, plumeU)));
    plume.scale.set(0.62, 0.5, 1);

    const hillsSpec = layer('hills');
    const valleyBand = bandUniforms(-0.215, 0.065, [0.96, 0.95, 0.93], [0.36, 0.44, 0.64], [0.42, 0.5, 0.61]);
    const hillsU = { ...landUniforms('hills'), ...valleyBand };
    const hills = add(new Mesh(quad, material(LAYER_FRAG, hillsU, { defines: { BAND_BACK: '' } })));
    hills.position.y = (-0.53 + -0.09) / 2;
    hills.scale.y = 0.44;

    const nearSpec = layer('near');
    const nearU = landUniforms('near');
    const near = add(new Mesh(quad, material(LAYER_FRAG, nearU)));
    // tall pines: the near layer above the ground line, only inside the pine column groups
    // (2 groups × 2 wrapped copies × 2 sections: trunk zone and narrower crowns)
    const pineGeo = quadBatch(8, false);
    geometries.push(pineGeo);
    const pineRects = { value: Array.from({ length: 8 }, () => new Vector4()) };
    add(new Mesh(pineGeo, material(LAYER_FRAG, { ...nearU, uRects: pineRects, uZ: { value: 0 } }, { vert: RECTS_VERT })));

    // ---------------------------------------------------------------- fireflies (night)
    const flyGeo = new BufferGeometry();
    {
      const seeds = new Float32Array(FIREFLIES * 3);
      let s = 1234567;
      for (let i = 0; i < seeds.length; i++) {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        seeds[i] = s / 4294967296;
      }
      flyGeo.setAttribute('position', new BufferAttribute(new Float32Array(FIREFLIES * 3), 3));
      flyGeo.setAttribute('aSeed', new BufferAttribute(seeds, 3));
    }
    geometries.push(flyGeo);
    const flyU = { uSpan: { value: 2 }, uShift: { value: 0 }, uPx: { value: 900 } };
    const fireflies = add(new Points(flyGeo, material(FIREFLY_FRAG, flyU, { vert: FIREFLY_VERT, additive: true })));

    // compile-time day / crossfade / night variants (programs are cached, so switching back and forth is free)
    const BACK_DEFS = [{ SKY_DAY: '' }, { SKY_MIX: '', GRADE: '', NIGHT_EXTRAS: '' }, { SKY_NIGHT: '', GRADE: '', NIGHT_EXTRAS: '' }];
    const backMat = back.material as ShaderMaterial;
    const graded = objects
      .filter((o): o is Mesh => o instanceof Mesh && (o.material as ShaderMaterial).fragmentShader === LAYER_FRAG)
      .map((o) => {
        const m = o.material as ShaderMaterial;
        const day = { ...m.defines };
        return { m, day, night: { ...day, GRADE: '' } };
      });
    let variantKey = -1;
    const setVariant = (night: number) => {
      const k = night < 0.001 ? 0 : night > 0.999 ? 2 : 1;
      if (k === variantKey) return;
      variantKey = k;
      backMat.defines = BACK_DEFS[k];
      backMat.needsUpdate = true;
      for (const g of graded) {
        g.m.defines = k ? g.night : g.day;
        g.m.needsUpdate = true;
      }
    };

    const hint: AudioSourceHint = { pan: 0, proximity: 0 };
    const size = new Vector2();
    let unitPx = 1 / 900;

    const tiled = (spec: MountainLayerSpec, f: BackdropFrame) => layerOffset(f.pan, spec.repeats, f.parallax.x, parallaxTiles(spec, f.aspect));
    const bandOffset = (parallax: number, f: BackdropFrame) => layerOffset(f.pan, 3, f.parallax.x, (parallax * f.aspect) / BAND_TILE);

    const PROF = new URLSearchParams(location.search); // TEMP
    if (PROF.get('extras')) (back.material as ShaderMaterial).defines = { NIGHT_EXTRAS: '' };
    if (PROF.get('nearest')) for (const n of TEXTURES) { tex[n].minFilter = 1003; tex[n].magFilter = 1003; tex[n].needsUpdate = true; }
    if (PROF.get('simple')) (back.material as ShaderMaterial).fragmentShader = 'uniform sampler2D uDay; uniform vec4 uRect; varying vec2 vPos; void main(){ gl_FragColor = vec4(texture2D(uDay, vec2(vPos.x / uRect.x + 0.5, (vPos.y - uRect.y)/uRect.z)).rgb, 1.0); }';
    if (PROF.get('flat')) (back.material as ShaderMaterial).fragmentShader = 'varying vec2 vPos; void main(){ gl_FragColor = vec4(vPos, 0.5, 1.0); }';
    for (const i of (PROF.get('hide') ?? '').split(',').filter(Boolean).map(Number)) objects[i]?.removeFromParent();
    return {
      update(f: BackdropFrame) {
        const aspect = f.aspect;
        const t = f.time;
        const px = f.parallax.x;
        const py = f.parallax.y;
        shared.uTime.value = t;
        shared.uNight.value = f.night;

        // back pass
        backU.uRect.value.w = tiled(sky, f);
        backU.uShiftY.value = parallaxShiftY(sky, aspect, py);
        backU.uFarRect.value.w = tiled(far, f);
        backU.uFarShiftY.value = parallaxShiftY(far, aspect, py);
        backU.uMidRect.value.w = tiled(mid, f);
        backU.uMidShiftY.value = parallaxShiftY(mid, aspect, py);
        farBand.uBand.value.w = bandOffset(BAND_FAR_PARALLAX, f);
        farBand.uBandShiftY.value = -py * BAND_FAR_PARALLAX * aspect * 0.5;

        // waterfall cliff (feature) and its plume
        const cShift = parallaxShiftY(cliffSpec, aspect, py);
        const cx = featureX(f.pan, CLIFF_PHASE, px, cliffSpec.parallax * aspect);
        cliffU.uRect.value.w = cx;
        cliffU.uShiftY.value = cShift;
        cliff.position.set(cx, cShift, 0);
        water.position.set(cx + (mk.x0 + mk.x1) / 2, (mk.y0 + mk.y1) / 2 + cShift, 0);
        waterU.uOrigin.value.set(cx, cShift);
        setVariant(f.night);
        plume.position.set(cx + FALLS.x, FALLS.poolY + 0.17 + cShift, 0);
        plumeU.uCenter.value.set(cx + FALLS.x, FALLS.poolY, cShift);

        // hills + valley band
        hillsU.uRect.value.w = tiled(hillsSpec, f);
        hillsU.uShiftY.value = parallaxShiftY(hillsSpec, aspect, py);
        valleyBand.uBand.value.w = bandOffset(BAND_VALLEY_PARALLAX, f);
        valleyBand.uBandShiftY.value = -py * BAND_VALLEY_PARALLAX * aspect * 0.5;

        // near layer: ground quad and pine columns split at the (shifted) ground line
        nearU.uRect.value.w = tiled(nearSpec, f);
        const nShift = parallaxShiftY(nearSpec, aspect, py);
        nearU.uShiftY.value = nShift;
        const split = NEAR_GROUND_TOP + nShift;
        near.position.y = (-0.6 + split) / 2;
        near.scale.y = split + 0.6;
        const nOff = nearU.uRect.value.w * nearSpec.width;
        const section = NEAR_SECTION_Y + nShift;
        const r = pineRects.value;
        for (let g = 0; g < NEAR_TALL_GROUPS.length; g++) {
          const grp = NEAR_TALL_GROUPS[g];
          const gc = (grp.x0 + grp.x1) / 2;
          // screen shift of the group's nearest copy, and of the copy on the other side
          const a = wrapSigned((gc - nOff) / nearSpec.width) * nearSpec.width - gc;
          const b = a - Math.sign(a + gc || 1) * nearSpec.width;
          r[g * 4].set(a + grp.x0, a + grp.x1, split, section);
          r[g * 4 + 1].set(a + grp.ux0, a + grp.ux1, section, 0.56);
          r[g * 4 + 2].set(b + grp.x0, b + grp.x1, split, section);
          r[g * 4 + 3].set(b + grp.ux0, b + grp.ux1, section, 0.56);
        }

        // birds by day: tiny Vs drifting with the sky
        const dayVis = 1 - clamp01(f.night / 0.5);
        birds.visible = dayVis > 0.001;
        if (birds.visible) {
          birdU.uAlpha.value = dayVis * 0.85;
          for (let i = 0; i < BIRDS; i++) {
            const bu = 0.6 + i * 0.022 + t * 0.0028 * (1 + i * 0.25);
            const x = wrapSigned(bu - 0.5 - backU.uRect.value.w) * sky.width;
            const y = 0.375 + i * 0.022 - i * i * 0.009 + 0.006 * Math.sin(t * 0.6 + i * 2) + backU.uShiftY.value;
            birdU.uBirds.value[i].set(x, y, 0.0085 - i * 0.0012, Math.sin(t * 6.5 + i * 1.7));
          }
          birdU.uLine.value = (unitPx * 0.55) / 0.0075;
        }

        // night extras fade in with smoothstep(0.5, 1, night)
        const nv = clamp01((f.night - 0.5) / 0.5);
        const fade = nv * nv * (3 - 2 * nv);
        ghosts.visible = fade > 0.001;
        fireflies.visible = fade > 0.001;
        moon.visible = fade > 0.001;
        if (moon.visible) {
          const mx = wrapSigned(MOON.u - 0.5 - backU.uRect.value.w) * sky.width;
          const my = MOON.y + backU.uShiftY.value;
          moon.position.set(mx, my, 0);
          moonU.uMoon.value.set(mx, my, fade);
        }
        if (ghosts.visible) {
          const midShift = (f.pan * TURN + px * mid.parallax * aspect) / mid.width;
          for (let i = 0; i < GHOSTS; i++) {
            const x = GHOST_BASE[i] + t * (0.006 + i * 0.002) * (i === 1 ? -1 : 1) + 0.03 * Math.sin(t * 0.21 + i * 2);
            const wx = wrapSigned(x / mid.width - midShift) * mid.width;
            const y = GHOST_Y[i] + 0.012 * Math.sin(t * 0.55 + i * 1.7) + backU.uMidShiftY.value;
            const edge = 1 - clamp01((Math.abs(wx) - 1.15) / 0.15);
            ghostU.uGhosts.value[i].set(wx, y, GHOST_SIZE[i], 0.33 * fade * edge * (0.85 + 0.15 * Math.sin(t * 0.8 + i)));
          }
          flyU.uShift.value = f.pan * TURN + px * nearSpec.parallax * aspect;
        }
      },
      resize(_w, _h, a) {
        ctx.renderer.getDrawingBufferSize(size);
        const pxPerUnit = Math.max(1, size.y);
        unitPx = 1 / pxPerUnit;
        moonU.uUnitPx.value = unitPx;
        flyU.uPx.value = pxPerUnit;
        flyU.uSpan.value = a + 0.4;
        back.scale.x = a + 0.3;
        hills.scale.x = a + 0.3;
        near.scale.x = a + 0.3;
      },
      audioSource(f) {
        return waterfallAudio(hint, f.pan, f.aspect, CLIFF_PHASE, f.parallax.x, cliffSpec.parallax * f.aspect);
      },
      dispose() {
        for (const o of objects) o.removeFromParent();
        for (const g of geometries) g.dispose();
        for (const m of materials) m.dispose();
        for (const n of TEXTURES) tex[n].dispose();
        noise.dispose();
      },
    };
  },
};
