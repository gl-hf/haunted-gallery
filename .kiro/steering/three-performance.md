---
inclusion: fileMatch
fileMatchPattern: "src/scene/**"
---

# React Three Fiber performance rules

Spec: `.kiro/specs/immersive-scene/`. Target: steady 60 fps on an integrated-GPU laptop at 1440×900.

## Frame loop

- Never call `setState` (React or zustand `set`) inside `useFrame`. Mutate refs (`mesh.current.rotation.y = …`) and read
  stores with `useSceneStore.getState()`.
- Reuse objects: allocate `Vector3`, `Quaternion`, `Color`, `Raycaster`, `Matrix4` once (module scope or `useMemo`) and use
  `.set()` / `.copy()`. No `new` and no array/closure creation per frame.
- Use `delta` from `useFrame`, clamped to ≤ 1/20 s; physics uses fixed substeps (`physics.ts`).
- `SceneCanvas` pauses the loop (`frameloop="never"`) while `document.hidden` or the canvas is off-screen, and switches to
  `frameloop="demand"` once nothing animates (reveal done, springs settled, no input). Call `invalidate()` on input.

## Renderer

- `dpr={[1, 1.5]}`; no shadow maps; `powerPreference: 'high-performance'`; antialias on, postprocessing limited to one
  bloom pass during the reveal, removed afterwards.
- Read colours from tokens with `sceneColors()`; never hard-code theme colours in TSX (GLSL numeric constants are fine).

## Textures and geometry

- 3D textures use the 512px `thumbUrl` WebP, `SRGBColorSpace`, mipmaps on, `anisotropy` ≤ 4.
- Share geometries and materials between paintings; one compiled `RevealMaterial` program.
- Lattice lines are one instanced or batched mesh; counting labels use a digit atlas on instanced quads (no font fetch).
- Dispose geometries, materials and textures you create on unmount (`useEffect` cleanup or `dispose={null}` only for shared
  resources owned elsewhere).
- Budget: < 60 draw calls in the hall; + 1 per ghost; one `SpotLight` for the flashlight.

## Loading and fallback

- Experiences are loaded with `next/dynamic(..., { ssr: false })` from client components; never import three in server code.
- Wrap loading parts in `<Suspense>`; the preloader reads drei `useProgress` (DefaultLoadingManager), so load textures
  through drei/three loaders, not `fetch`.
- Every Experience sits inside `<WebGLBoundary fallback={<ArtworkGrid …/>}>`: fallback during SSR/detection, without WebGL,
  on render errors and on unrecovered context loss.

## Reduced motion

- With `useReducedMotion()` true: no camera flights or push, no lattice/particles, no sway or inertia; use crossfades
  (`--dur-slow`) and direct jumps. React to runtime changes without remounting the canvas.

## Testing

- Put maths in plain `.ts` (`hall/layout.ts`, `clothesline/physics.ts`, `reveal/timeline.ts`) with fast-check properties;
  components should not contain untested maths.
