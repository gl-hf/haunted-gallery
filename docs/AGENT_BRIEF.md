# Brief for implementation agents (read fully before coding)

Project: **Haunted Gallery** (Kiroween 2026 hackathon) at `d:\projects\art_space` (Windows, PowerShell).
A gallery platform: editorial layout/typography + cinematic motion/sound + a "haunted" mode.
Read `.kiro/steering/tech.md`, `.kiro/steering/structure.md`, `.kiro/steering/design-system.md`.

## Ground rules (several agents work in parallel on disjoint files)

1. Dependencies are installed. **Do NOT run `npm install` or add packages.** Available: next 16.5, react 19.3, three 0.187,
   @react-three/fiber 9.8, @react-three/drei 10.7, @react-three/postprocessing 3.2 (+ postprocessing 6), zustand 5, zod 4,
   tone 15, cmdk 1.1, tunnel-rat, @supabase/ssr, @supabase/supabase-js, sharp, tsx, vitest 5, @testing-library/react 16,
   @testing-library/user-event, @testing-library/jest-dom, jsdom, fast-check 4, @playwright/test.
2. **Do NOT run `next build`, `next dev`, `next start` or Playwright** (shared `.next`, ports). Allowed:
   `npx vitest run <your test files>`, `npx tsc --noEmit` (ignore errors in files owned by others, but report them),
   `npx eslint <your files>`.
3. Only create/modify files you own (listed in your task). Contract files (below) may only receive minimal **additive**
   changes when unavoidable — report them.
4. Colours: only CSS variables from `src/styles/tokens.css` in `.tsx`/`.css`. 3D code reads token values at runtime
   (`getComputedStyle(document.documentElement).getPropertyValue('--hall-wall')`, or `sceneColors()` from
   `src/scene/shell/sceneColors.ts`). GLSL may contain numeric constants.
5. Next 16 specifics: `params`/`searchParams` are Promises (`const { slug } = await params`), `cookies()` is async,
   middleware is `src/proxy.ts` exporting `proxy` (see `node_modules/next/dist/docs/app/getting-started/proxy.md`).
   Consult `node_modules/next/dist/docs/` when unsure.
6. 3D is client-only (`'use client'`, load heavy scene modules with `next/dynamic(..., { ssr: false })` from client components).
7. Sound: import `{ sound }` from `@/sound` and call `sound.play('ui-short')` etc. Never import `tone` outside `src/sound/`.
8. Reduced motion: `useReducedMotion()` from `@/lib/motion` (and `<html data-motion="reduced">`). Disable camera flights,
   particles, sway, ghost fleeing; keep crossfades.
9. Accessibility: real buttons/links, aria labels on icon buttons, visible focus (`:focus-visible` outline `var(--focus)`).
10. Write tests next to code (`*.test.ts(x)`), vitest globals are enabled, jsdom environment, `matchMedia` is polyfilled in
    `vitest.setup.ts`. Use fast-check for pure math/state machines.
11. TypeScript strict, no `any` unless unavoidable (then comment why). Keep code production-quality and readable.
12. Final reply: files created/changed, tests run + results, contract changes, open issues / anything other agents must know.

## Contract files (already exist — read them)

- `src/lib/data/types.ts` — Series, Artwork, SeriesWithWorks, ArtworkWithSeries, Artist, SearchEntry, Repository
- `src/lib/data/schemas.ts` — zod schemas, `parseTags`, `slugify`
- `src/lib/data/repository.ts` — `getRepository()`, `isSupabaseConfigured()`
- `src/lib/supabase/{env,server,client}.ts` — Supabase clients, `STORAGE_BUCKET = 'artworks'`
- `src/lib/theme.ts` — `Theme`, `resolveTheme`, `nextMidnight`, `themeBootScript`, `THEME_STORAGE_KEY`
- `src/stores/theme.ts` — `useThemeStore` (theme, choose, toggle, applyAuto, flickering, hydrate)
- `src/stores/scene.ts` — `useSceneStore` (phase loading|gate|entered, webgl, reducedMotion, activeSeriesIndex, focusedArtworkId, pointer)
- `src/lib/motion.ts` — `useReducedMotion`, `prefersReducedMotion`
- `src/sound/types.ts` — `SfxId`, `LayerId`, `SoundApi`; `src/sound/index.ts` exports `sound` + `useSoundState()`
- `src/components/ui/primitives.tsx` — `Counter`, `HintLabel`, `MonoText`, `RoundButton`, `ViewToggle`, `Pill`, `ArrowLink`, `pad2`
- `src/haunted/contracts.ts` — `GhostLocation`, `GhostSpot`, integration description
- `src/styles/tokens.css` — all design tokens (light + haunted)

Stub files exist for modules owned by other agents (same export names must be kept):
`src/scene/shell/WebGLBoundary.tsx` (`WebGLBoundary`), `src/scene/shell/EntryGate.tsx` (`EntryGate`),
`src/scene/reveal/RevealImage.tsx` (`RevealImage`), `src/scene/hall/HallExperience.tsx` (`HallExperience`, default),
`src/scene/clothesline/ClotheslineExperience.tsx` (`ClotheslineExperience`, default),
`src/haunted/three/HauntedScene.tsx` (`HauntedScene`), `src/haunted/HauntedOverlay.tsx` (`HauntedOverlay`),
`src/haunted/useBlink.ts` (`useBlink`), `src/sound/SoundBridge.tsx` (`SoundBridge`),
`src/lib/data/static.ts` (`createStaticRepository`), `src/lib/data/supabase.ts` (`createSupabaseRepository`).

## Seed content conventions

- Series slugs: `kiro-2025-first-haunting`, `kiroween-2025-night-of-specs`, `kiro-2026-crew-of-spirits`.
- Images: `/seed/<artwork-slug>.webp` (detail, 1600px long edge), `/seed/<artwork-slug>-thumb.webp` (512px),
  `/seed/<artwork-slug>-blink.webp` (512px, eyes closed). Portrait 4:5 or landscape 4:3.
- Secret artwork slug: `the-last-spirit` (isSecret: true, in `kiro-2026-crew-of-spirits`). Never listed; shown on `/secret`.
- Kiro ghosts: original drawings (rounded white ghost body with a wavy hem, two oval eyes, optional tiny purple glow);
  NOT the official Kiro logo asset.

## Layout measurements (1440×900)

Header 66px + 1px hairline; nav serif 18px; search pill 184×26 rounded with "Ctrl K" chip; icons 18px stroke 1.25.
Toggle pill 145×31, active segment inverse colours, mono 10px .2em. Hall: cylindrical room viewed from inside, arched
round-top niches, unframed paintings facing the centre, small placard (artist serif / italic title truncated / series mono caps)
at the lower corner of each painting; centred overlay: mono overline, title display 38px lh .95 max 470px,
"ENTER THE COLLECTION →" mono 11px underlined; 44px round prev/next bottom-right; hints right-aligned, faint:
"SCROLL OR DRAG TO WALK ROUND" / "CLICK A PAINTING TO LOOK CLOSER". Clothesline: 1px rope from (0,188) to (1440,188)
sagging ~68px at centre, black clips ~5×22 every ~423px, unframed prints ~280×380 (portrait) tilted ±1–3°;
bottom-left: title display 32 + "N WORKS — TAP TO OPEN" mono + SWAY slider (70px track); bottom-right: "01 —— N"
counter + "DRAG TO RUN THE LINE". Artwork page: image col ~517px, gutter 72px, info col; "← Series" back link serif 16 muted;
series title display 72 lh .97; artwork title display 32; description serif 17/1.25 clamped with italic "Read more +";
then author / year / tags.

## Motion and sound

Preloader: single centred line of 10 mono glyphs from `= - +`, ~12px white, glow + RGB split (cyan/lavender fringes),
re-scrambles every frame, background `--preloader-bg`. Reveal: vignette → sparkle at the model top → glowing white
wireframe drawn top-down behind a vertical mask → full-screen lattice of 1px lines (isometric) with tiny two-digit mono labels
counting up → white emissive fill with bloom → matte shaded solid with glowing seams → lattice/labels fade, camera
pushes in ~15%. Sound set: wind, room, music, ui-short, ui-long, click, enter, leave, text, logo. Music only after opt-in
("ENTER WITH SOUND" / "ENTER IN SILENCE"), global mute, ducking when an item is open.
