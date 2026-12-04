/**
 * Meadow with sheep: warm painted layers (sky + clouds, far hills, rolling hills, the lone-tree hill, meadow, grass
 * bank), wind in the grass, a small flock that grazes, wanders and bolts from the cursor, and at night a moonlit grade
 * with stars, fireflies, the flock asleep in a huddle and a few faint Kiro ghosts over the far hills.
 *
 * 9 draw calls: sky, far, mid, ghosts, feature hill, meadow, sheep (instanced), bank, fireflies.
 * Art: scripts/backdrops/meadow.ts → public/backdrops/meadow/. Geometry shared through ./meadow/config.ts.
 */
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  ShaderMaterial,
  type Texture,
} from 'three';
import type { AudioSourceHint, BackdropFrame, BackdropSceneModule } from '../contracts';
import { ATLAS, FEATURE, FLOCK, LAYERS, NIGHT, SKY, TURN, featureTexHeight, texHeight, tileWidth } from './meadow/config';
import { createFlock, depthScale, freezeFlock, panoramaToScreenX, pointerToPanorama, settleFlock, stepFlock, type FlockCursor } from './meadow/flock';
import { createNoiseTexture } from './meadow/noiseTexture';
import { audioHint, featureScreenX, layerShift } from './meadow/panorama';
import {
  fireflyFragment,
  fireflyVertex,
  ghostFragment,
  ghostVertex,
  layerFragment,
  quadVertex,
  sheepFragment,
  sheepVertex,
  skyFragment,
} from './meadow/shaders';

const BASE = '/backdrops/meadow/';
const SEED = 0x5eeb;
/** the sky quad stops where the far hills always cover it (fill rate) */
const SKY_BOTTOM = -0.07;
const SKY_TOP = 0.53;

function prepare(tex: Texture, repeat: boolean, mipmaps = true): Texture {
  tex.colorSpace = NoColorSpace; // colour maths stays in display space (see shaders.ts)
  tex.premultiplyAlpha = true; // no dark fringes when filtering transparent edges
  tex.wrapS = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  tex.generateMipmaps = mipmaps;
  tex.needsUpdate = true;
  return tex;
}

const premultiplied = { transparent: true, premultipliedAlpha: true, blending: NormalBlending, depthTest: false, depthWrite: false } as const;

export const meadowScene: BackdropSceneModule = {
  id: 'meadow',
  async create({ scene, renderer, loadTexture }) {
    const load = (name: string) => loadTexture(BASE + name);
    const [skyDay, skyNight, clouds, featureTex, atlas, ...layerTex] = await Promise.all([
      load(SKY.day),
      load(SKY.night),
      load(SKY.clouds.file),
      load(FEATURE.file),
      load(ATLAS.file),
      ...LAYERS.map((l) => load(l.file)),
    ]);
    prepare(skyDay, true, false);
    prepare(skyNight, true, false);
    prepare(clouds, true, false);
    prepare(featureTex, false);
    prepare(atlas, false);
    // ~1 texel per pixel at 900 px viewport height: bilinear is enough (and much cheaper than trilinear)
    layerTex.forEach((t) => prepare(t, true, false));
    const noise = createNoiseTexture(SEED);

    const geometries: BufferGeometry[] = [];
    const materials: ShaderMaterial[] = [];
    const meshes: (Mesh | Points)[] = [];
    const textures: Texture[] = [skyDay, skyNight, clouds, featureTex, atlas, noise, ...layerTex];
    const add = <T extends Mesh | Points>(obj: T, order: number): T => {
      obj.renderOrder = order;
      obj.frustumCulled = false;
      scene.add(obj);
      meshes.push(obj);
      return obj;
    };
    const unitPlane = new PlaneGeometry(1, 1);
    geometries.push(unitPlane);

    // ---- sky ---------------------------------------------------------------------------------------------------
    const skyMat = new ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: skyFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uDay: { value: skyDay },
        uNightTex: { value: skyNight },
        uClouds: { value: clouds },
        uNoise: { value: noise },
        uTile: { value: tileWidth(SKY) },
        uCloudTile: { value: tileWidth(SKY.clouds) },
        uShift: { value: 0 },
        uOffY: { value: 0 },
        uNight: { value: 0 },
        uTime: { value: 0 },
        uPx: { value: 0.001 },
        uSkyY: { value: [SKY.y0, SKY.y1] },
        uCloudY: { value: [SKY.clouds.y0, SKY.clouds.y1] },
        uSun: { value: [0, SKY.sun.y, SKY.sun.r] },
        uMoon: { value: [0, SKY.moon.y, SKY.moon.r] },
        uTurn: { value: TURN },
      },
    });
    materials.push(skyMat);
    const sky = add(new Mesh(unitPlane, skyMat), 0);
    sky.position.set(0, (SKY_TOP + SKY_BOTTOM) / 2, -10);

    // ---- land layers -------------------------------------------------------------------------------------------
    const layerMat = (map: Texture, tile: number, depth: number, wind: number, size: [number, number], tiled: boolean) => {
      const m = new ShaderMaterial({
        ...premultiplied,
        vertexShader: quadVertex,
        fragmentShader: layerFragment,
        defines: tiled ? { TILED: '' } : {},
        uniforms: {
          uMap: { value: map },
          uNoise: { value: noise },
          uTile: { value: tile },
          uShift: { value: 0 },
          uNight: { value: 0 },
          uTime: { value: 0 },
          uWind: { value: wind },
          uDepth: { value: depth },
          uTexSize: { value: size },
          uY: { value: [0, 1, 0] },
        },
      });
      materials.push(m);
      return m;
    };
    const ORDER: Record<string, number> = { far: 1, mid: 3, meadow: 5, bank: 7 };
    const layers = LAYERS.map((l, i) => {
      const mesh = add(new Mesh(unitPlane, layerMat(layerTex[i], tileWidth(l), l.depth, l.wind, [l.texWidth, texHeight(l)], true)), ORDER[l.id]);
      mesh.position.z = -9 + l.depth * 8;
      const mat = mesh.material as ShaderMaterial;
      mat.uniforms.uY.value = [l.y0, l.y1, 0];
      return { spec: l, mesh, mat };
    });
    const meadowLayer = layers.find((l) => l.spec.id === 'meadow')!;

    const featureMat = layerMat(featureTex, FEATURE.width, FEATURE.depth, 0, [FEATURE.texWidth, featureTexHeight()], false);
    const feature = add(new Mesh(unitPlane, featureMat), 4);
    feature.scale.set(FEATURE.width, FEATURE.y1 - FEATURE.y0, 1);

    // ---- ghosts (instanced quads, faint, night only) ------------------------------------------------------------
    const ghostGeo = new InstancedBufferGeometry();
    ghostGeo.index = unitPlane.index;
    ghostGeo.setAttribute('position', unitPlane.getAttribute('position'));
    ghostGeo.setAttribute('uv', unitPlane.getAttribute('uv'));
    const ghostData = new Float32Array(NIGHT.ghosts.length * 4);
    const ghostAttr = new InstancedBufferAttribute(ghostData, 4);
    ghostGeo.setAttribute('aGhost', ghostAttr);
    ghostGeo.instanceCount = NIGHT.ghosts.length;
    geometries.push(ghostGeo);
    const ghostMat = new ShaderMaterial({ ...premultiplied, vertexShader: ghostVertex, fragmentShader: ghostFragment, uniforms: { uTime: { value: 0 } } });
    materials.push(ghostMat);
    const ghosts = add(new Mesh(ghostGeo, ghostMat), 2);

    // ---- sheep (one instanced draw) -------------------------------------------------------------------------------
    const flock = createFlock(SEED);
    const sheepGeo = new InstancedBufferGeometry();
    const sheepQuad = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    geometries.push(sheepQuad);
    sheepGeo.index = sheepQuad.index;
    sheepGeo.setAttribute('position', sheepQuad.getAttribute('position'));
    sheepGeo.setAttribute('uv', sheepQuad.getAttribute('uv'));
    const inst = new Float32Array(FLOCK.count * 4);
    const inst2 = new Float32Array(FLOCK.count * 4);
    const instAttr = new InstancedBufferAttribute(inst, 4);
    const inst2Attr = new InstancedBufferAttribute(inst2, 4);
    sheepGeo.setAttribute('aInst', instAttr);
    sheepGeo.setAttribute('aInst2', inst2Attr);
    sheepGeo.instanceCount = FLOCK.count;
    geometries.push(sheepGeo);
    const sheepMat = new ShaderMaterial({
      ...premultiplied,
      vertexShader: sheepVertex,
      fragmentShader: sheepFragment,
      uniforms: { uMap: { value: atlas }, uNight: { value: 0 }, uFeet: { value: ATLAS.feet }, uGrid: { value: [ATLAS.cols, ATLAS.rows] } },
    });
    materials.push(sheepMat);
    add(new Mesh(sheepGeo, sheepMat), 6);
    const order = new Int32Array(FLOCK.count);
    const screenX = new Float32Array(FLOCK.count);

    // ---- fireflies (points, additive) -----------------------------------------------------------------------------
    const ffGeo = new BufferGeometry();
    const ffSeed = new Float32Array(NIGHT.fireflies * 4);
    let r = SEED;
    const rand = () => {
      r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
      return r / 4294967296;
    };
    for (let i = 0; i < ffSeed.length; i++) ffSeed[i] = rand();
    ffGeo.setAttribute('aSeed', new BufferAttribute(ffSeed, 4));
    ffGeo.setAttribute('position', new BufferAttribute(new Float32Array(NIGHT.fireflies * 3), 3));
    geometries.push(ffGeo);
    const ffMat = new ShaderMaterial({
      transparent: true,
      premultipliedAlpha: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
      vertexShader: fireflyVertex,
      fragmentShader: fireflyFragment,
      uniforms: {
        uTime: { value: 0 },
        uShift: { value: 0 },
        uOffY: { value: 0 },
        uPeriod: { value: tileWidth(meadowLayer.spec) },
        uDpr: { value: 1 },
        uAlpha: { value: 0 },
      },
    });
    materials.push(ffMat);
    const fireflies = add(new Points(ffGeo, ffMat), 8);

    // ---- per-frame state (preallocated) ----------------------------------------------------------------------------
    const cursor: FlockCursor = { x: 0, y: 0, active: false };
    const hint: AudioSourceHint = { pan: 0, proximity: 0 };
    let stepped = false;
    let frozen = false;
    let aspect = 1;

    const resize = (_w: number, h: number, a: number) => {
      aspect = a;
      const wide = a + 0.12; // cover the viewport plus parallax travel
      sky.scale.set(wide, SKY_TOP - SKY_BOTTOM, 1);
      for (const l of layers) l.mesh.scale.set(wide, l.spec.y1 - l.spec.yb, 1);
      const dpr = renderer.getPixelRatio();
      skyMat.uniforms.uPx.value = 1 / (h * dpr);
      ffMat.uniforms.uDpr.value = dpr;
    };

    const update = (f: BackdropFrame) => {
      const t = f.time;
      const night = f.night;
      const k = Math.min(1, Math.max(0, (night - 0.5) / 0.5));
      const extras = k * k * (3 - 2 * k); // smoothstep(0.5, 1, night)

      // sky
      const su = skyMat.uniforms;
      su.uShift.value = layerShift(f.pan, f.parallax.x, SKY.parallaxX, aspect);
      su.uOffY.value = f.parallax.y * SKY.parallaxY;
      su.uNight.value = night;
      su.uTime.value = t;
      su.uSun.value[0] = featureScreenX(SKY.sun.phase, su.uShift.value);
      su.uMoon.value[0] = featureScreenX(SKY.moon.phase, su.uShift.value);
      su.uSun.value[1] = SKY.sun.y + su.uOffY.value;
      su.uMoon.value[1] = SKY.moon.y + su.uOffY.value;

      // land layers
      for (const l of layers) {
        const u = l.mat.uniforms;
        u.uShift.value = layerShift(f.pan, f.parallax.x, l.spec.parallaxX, aspect);
        u.uNight.value = night;
        u.uTime.value = t;
        const offY = f.parallax.y * l.spec.parallaxY;
        u.uY.value[2] = offY;
        l.mesh.position.y = (l.spec.yb + l.spec.y1) / 2 + offY;
      }
      const fShift = layerShift(f.pan, f.parallax.x, FEATURE.parallaxX, aspect);
      feature.position.x = featureScreenX(FEATURE.phase, fShift);
      feature.position.y = (FEATURE.y0 + FEATURE.y1) / 2 + f.parallax.y * FEATURE.parallaxY;
      featureMat.uniforms.uNight.value = night;

      // ghosts over the far hills
      const farSpec = layers[0].spec;
      const farShift = layerShift(f.pan, f.parallax.x, farSpec.parallaxX, aspect);
      ghosts.visible = extras > 0.001;
      if (ghosts.visible) {
        for (let i = 0; i < NIGHT.ghosts.length; i++) {
          const g = NIGHT.ghosts[i];
          ghostData[i * 4] = featureScreenX(g.phase, farShift) + 0.05 * Math.sin(t * 0.13 + i * 2.1);
          ghostData[i * 4 + 1] = g.y + 0.012 * Math.sin(t * 0.8 + i * 1.7) + f.parallax.y * farSpec.parallaxY;
          ghostData[i * 4 + 2] = g.size;
          ghostData[i * 4 + 3] = 0.3 * extras * (0.75 + 0.25 * Math.sin(t * 0.5 + i * 3.3));
        }
        ghostAttr.needsUpdate = true;
        ghostMat.uniforms.uTime.value = t;
      }

      // flock
      const ms = meadowLayer.spec;
      const mShift = meadowLayer.mat.uniforms.uShift.value as number;
      const mOffY = f.parallax.y * ms.parallaxY;
      const isNight = night > 0.5;
      if (f.reducedMotion) {
        if (!frozen || !stepped) freezeFlock(flock, isNight);
        frozen = true;
      } else {
        if (!stepped && isNight) settleFlock(flock);
        frozen = false;
        pointerToPanorama(f.pointer.x, f.pointer.y, aspect, mShift, mOffY, FLOCK.period, cursor);
        cursor.active = f.pointer.x !== 0 || f.pointer.y !== 0;
        stepFlock(flock, f.dt, cursor, isNight);
      }
      stepped = true;
      const sheep = flock.sheep;
      for (let i = 0; i < sheep.length; i++) {
        order[i] = i;
        screenX[i] = panoramaToScreenX(sheep[i].x, mShift, FLOCK.period);
      }
      // far (higher y) first; insertion sort, no allocation
      for (let i = 1; i < order.length; i++) {
        const k = order[i];
        let j = i - 1;
        while (j >= 0 && sheep[order[j]].y < sheep[k].y) {
          order[j + 1] = order[j];
          j--;
        }
        order[j + 1] = k;
      }
      for (let n = 0; n < order.length; n++) {
        const s = sheep[order[n]];
        const scale = depthScale(s.y, flock.opts);
        const tFar = (1 - scale) / (1 - flock.opts.farScale);
        inst[n * 4] = screenX[order[n]];
        inst[n * 4 + 1] = s.y + mOffY;
        inst[n * 4 + 2] = FLOCK.sizeNear * scale;
        inst[n * 4 + 3] = s.frame;
        inst2[n * 4] = s.facing;
        inst2[n * 4 + 1] = tFar;
        inst2[n * 4 + 2] = s.seed;
      }
      instAttr.needsUpdate = true;
      inst2Attr.needsUpdate = true;
      sheepMat.uniforms.uNight.value = night;

      // fireflies
      fireflies.visible = extras > 0.001;
      if (fireflies.visible) {
        const fu = ffMat.uniforms;
        fu.uTime.value = t;
        fu.uShift.value = mShift;
        fu.uOffY.value = mOffY;
        fu.uAlpha.value = extras;
      }
    };

    return {
      update,
      resize,
      audioSource(f) {
        // the most central sheep (nearest to the middle of the view); off-screen ones give |pan| > 1
        let best = 0;
        for (let i = 1; i < screenX.length; i++) if (Math.abs(screenX[i]) < Math.abs(screenX[best])) best = i;
        audioHint(screenX[best], f.aspect, FLOCK.sizeNear * 0.4, hint);
        return hint;
      },
      dispose() {
        for (const m of meshes) m.removeFromParent();
        for (const g of geometries) g.dispose();
        for (const m of materials) m.dispose();
        for (const t of textures) t.dispose();
      },
    };
  },
};
