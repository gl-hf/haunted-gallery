/**
 * Open space backdrop: a painterly, warm cosmos. Fully procedural (no texture downloads).
 *
 * Draw calls per frame (≤ 5): half-resolution cloud pass (sky + coloured nebula into a render target), full-resolution
 * composite (upscaled clouds, far + mid stars, shooting star), near star Points, ghosts (instanced, night only),
 * ringed planet. The expensive domain-warped fbm runs once at creation into a one-tile render target that repeats
 * in u, so per-frame cost is a few texture reads + hash-grid stars.
 * Panorama: every layer scrolls `TURN` units per hall turn (whole tiles), depth shows through mouse parallax.
 * Day/night blends continuously with `frame.night`; reduced motion is a complete still (no shooting star).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { AudioSourceHint, BackdropSceneModule } from '../contracts';
import { planetAudio } from './space/audio';
import {
  FIELD,
  LAYERS,
  NEAR_STAR_COUNT,
  NEAR_STAR_SEED,
  PARALLAX_Y,
  PLANET,
  SHOOTING_STAR_SEED,
  TURN,
  type LayerConfig,
} from './space/config';
import { GHOST_DATA, GHOST_INSTANCES, createNearStars } from './space/data';
import {
  BAKE_FRAG,
  CLOUDS_FRAG,
  FULLSCREEN_VERT,
  GHOST_FRAG,
  GHOST_VERT,
  NEBULA_FRAG,
  PLANET_FRAG,
  PLANET_VERT,
  STARS_FRAG,
  STARS_VERT,
} from './space/shaders';
import { createShootingStarScheduler } from './space/shootingStars';
import { layerX, smoothstep, wrap01 } from './space/wrap';

/** max ghost opacity (steering: decorative, ≤ 0.35) */
const GHOST_OPACITY = 0.33;

export const spaceScene: BackdropSceneModule = {
  id: 'space',
  async create({ renderer, scene }) {
    // --- bake the nebula density field (one tile, repeats in u) -------------------------------------------------
    const field = new WebGLRenderTarget(FIELD.width, FIELD.height, {
      format: RGBAFormat,
      type: UnsignedByteType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    });
    field.texture.wrapS = RepeatWrapping;
    field.texture.wrapT = ClampToEdgeWrapping;

    const quadGeo = new PlaneGeometry(2, 2);
    const bakeMat = new ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader: BAKE_FRAG, depthTest: false, depthWrite: false });
    const bakeMesh = new Mesh(quadGeo, bakeMat);
    bakeMesh.frustumCulled = false;
    const bakeScene = new Scene();
    bakeScene.add(bakeMesh);
    const bakeCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const bake = () => {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(field);
      renderer.render(bakeScene, bakeCam);
      renderer.setRenderTarget(prev);
    };
    bake();
    // render-target contents are lost with the GL context: re-bake once it is restored
    const canvas = renderer.domElement;
    const onRestored = () => bake();
    canvas.addEventListener('webglcontextrestored', onRestored);

    // --- clouds at half resolution (soft, so a quarter of the pixels is enough; re-rendered every frame) ------
    const parBack = new Vector2();
    const parFront = new Vector2();
    const parMid = new Vector2();
    const phase = new Vector3();
    const clouds = new WebGLRenderTarget(1, 1, {
      format: RGBAFormat,
      type: UnsignedByteType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    });
    const cloudsMat = new ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: CLOUDS_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uField: { value: field.texture },
        uAspect: { value: 1 },
        uTime: { value: 0 },
        uNight: { value: 0 },
        uParBack: { value: parBack },
        uParFront: { value: parFront },
        uPhase: { value: phase },
      },
    });
    const cloudsMesh = new Mesh(quadGeo, cloudsMat);
    cloudsMesh.frustumCulled = false;
    const cloudsScene = new Scene();
    cloudsScene.add(cloudsMesh);
    const renderClouds = () => {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(clouds);
      renderer.render(cloudsScene, bakeCam);
      renderer.setRenderTarget(prev);
    };

    // --- nebula composite (full resolution: clouds + sharp hash-grid stars) ------------------------------------
    const shootA = new Vector4();
    const shootB = new Vector4();
    const nebulaMat = new ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: NEBULA_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uClouds: { value: clouds.texture },
        uField: { value: field.texture },
        uAspect: { value: 1 },
        uTime: { value: 0 },
        uNight: { value: 0 },
        uPx: { value: 900 },
        uDpr: { value: 1 },
        uParBack: { value: parBack },
        uParMid: { value: parMid },
        uPhase: { value: phase },
        uShootA: { value: shootA },
        uShootB: { value: shootB },
      },
    });
    const nebula = new Mesh(quadGeo, nebulaMat);
    nebula.frustumCulled = false;
    nebula.renderOrder = 0;

    // --- near stars (Points) -----------------------------------------------------------------------------------
    const near = createNearStars(NEAR_STAR_COUNT, NEAR_STAR_SEED);
    const starsGeo = new BufferGeometry();
    starsGeo.setAttribute('position', new BufferAttribute(near.positions, 3));
    starsGeo.setAttribute('aStar', new BufferAttribute(near.data, 4));
    const parNear = new Vector2();
    const starsMat = new ShaderMaterial({
      vertexShader: STARS_VERT,
      fragmentShader: STARS_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPhase: { value: 0 },
        uPar: { value: parNear },
        uPx: { value: 900 },
        uTime: { value: 0 },
        uNight: { value: 0 },
      },
    });
    const stars = new Points(starsGeo, starsMat);
    stars.frustumCulled = false;
    stars.renderOrder = 1;

    // --- ghosts (instanced quads, night only) ------------------------------------------------------------------
    const ghostBase = new PlaneGeometry(1, 1);
    const ghostGeo = new InstancedBufferGeometry();
    ghostGeo.index = ghostBase.index;
    ghostGeo.setAttribute('position', ghostBase.getAttribute('position'));
    ghostGeo.setAttribute('uv', ghostBase.getAttribute('uv'));
    ghostGeo.setAttribute('aGhost', new InstancedBufferAttribute(new Float32Array(GHOST_DATA), 4));
    ghostGeo.instanceCount = GHOST_INSTANCES;
    const parGhost = new Vector2();
    const premultiplied = {
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
    } as const;
    const ghostMat = new ShaderMaterial({
      ...premultiplied,
      vertexShader: GHOST_VERT,
      fragmentShader: GHOST_FRAG,
      uniforms: { uPan: { value: 0 }, uTime: { value: 0 }, uPar: { value: parGhost }, uOpacity: { value: 0 } },
    });
    const ghosts = new Mesh(ghostGeo, ghostMat);
    ghosts.frustumCulled = false;
    ghosts.renderOrder = 2;

    // --- ringed planet (the landmark, once per turn) -----------------------------------------------------------
    const planetGeo = new PlaneGeometry(1, 1);
    const planetMat = new ShaderMaterial({
      ...premultiplied,
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: { uNight: { value: 0 }, uTime: { value: 0 } },
    });
    const planet = new Mesh(planetGeo, planetMat);
    planet.frustumCulled = false;
    planet.renderOrder = 3;
    const planetSize = PLANET.radius * PLANET.quad;
    planet.scale.set(planetSize, planetSize, 1);

    scene.add(nebula, stars, ghosts, planet);

    const shooting = createShootingStarScheduler(SHOOTING_STAR_SEED);
    const audio: AudioSourceHint = { pan: 0, proximity: 0 };
    let aspect = 1;
    const tilePhase = (l: LayerConfig, pan: number, time: number) => wrap01(l.tiles * pan + time * l.drift);

    return {
      update(frame) {
        const { time, night } = frame;
        const pan = wrap01(frame.pan);
        // parallax config is a fraction of the viewport width → view-height units
        const px = frame.parallax.x * aspect;
        const py = frame.parallax.y * aspect * PARALLAX_Y;

        const nu = nebulaMat.uniforms;
        nu.uTime.value = time;
        nu.uNight.value = night;
        parBack.set(px * LAYERS.back.parallax, py * LAYERS.back.parallax);
        parFront.set(px * LAYERS.front.parallax, py * LAYERS.front.parallax);
        parMid.set(px * LAYERS.mid.parallax, py * LAYERS.mid.parallax);
        phase.set(tilePhase(LAYERS.back, pan, time), tilePhase(LAYERS.front, pan, time), tilePhase(LAYERS.mid, pan, time));
        const cu = cloudsMat.uniforms;
        cu.uTime.value = time;
        cu.uNight.value = night;
        renderClouds();

        const s = shooting.update(time);
        if (s.active && !frame.reducedMotion) {
          shootA.set(s.x * aspect, s.y, s.dirX, s.dirY);
          shootB.set(s.progress, s.travel, s.trail, 1);
        } else {
          shootB.w = 0;
        }

        const su = starsMat.uniforms;
        su.uTime.value = time;
        su.uNight.value = night;
        su.uPhase.value = tilePhase(LAYERS.near, pan, time);
        parNear.set(px * LAYERS.near.parallax, py * LAYERS.near.parallax);

        const ghostFade = smoothstep(0.5, 1, night);
        ghosts.visible = ghostFade > 0.001;
        const gu = ghostMat.uniforms;
        gu.uTime.value = time;
        gu.uOpacity.value = ghostFade * GHOST_OPACITY;
        gu.uPan.value = pan;
        parGhost.set(px * LAYERS.ghosts.parallax, py * LAYERS.ghosts.parallax);

        planetMat.uniforms.uNight.value = night;
        planetMat.uniforms.uTime.value = time;
        planet.position.x = layerX(PLANET.u, pan, 0, TURN, px * LAYERS.planet.parallax);
        planet.position.y = PLANET.y + 0.004 * Math.sin(time * 0.06) - py * LAYERS.planet.parallax;
        // skip the planet's draw call while it is round the back of the panorama
        planet.visible = Math.abs(planet.position.x) < aspect / 2 + planetSize / 2;
      },
      resize(w, h, a) {
        aspect = a;
        const dpr = renderer.getPixelRatio();
        clouds.setSize(Math.max(1, Math.ceil((w * dpr) / 2)), Math.max(1, Math.ceil((h * dpr) / 2)));
        cloudsMat.uniforms.uAspect.value = a;
        nebulaMat.uniforms.uAspect.value = a;
        nebulaMat.uniforms.uPx.value = h * dpr;
        nebulaMat.uniforms.uDpr.value = dpr;
        starsMat.uniforms.uPx.value = h * dpr;
      },
      audioSource(frame) {
        return planetAudio(frame.pan, frame.parallax.x, frame.aspect, audio);
      },
      dispose() {
        canvas.removeEventListener('webglcontextrestored', onRestored);
        nebula.removeFromParent();
        stars.removeFromParent();
        ghosts.removeFromParent();
        planet.removeFromParent();
        quadGeo.dispose();
        bakeMat.dispose();
        nebulaMat.dispose();
        cloudsMat.dispose();
        clouds.dispose();
        starsGeo.dispose();
        starsMat.dispose();
        ghostGeo.dispose();
        ghostBase.dispose();
        ghostMat.dispose();
        planetGeo.dispose();
        planetMat.dispose();
        field.dispose();
      },
    };
  },
};
