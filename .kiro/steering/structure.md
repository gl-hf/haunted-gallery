---
inclusion: always
---

# Project structure

```
src/
  app/
    layout.tsx               root <html>: fonts, tokens, theme boot script (no-flash)
    (site)/                  public site: Header, Footer, EntryGate, HauntedOverlay, SoundBridge, SearchPalette
      page.tsx               Index: 3D curved hall (GALLERY) / series list (LIST)
      gallery/page.tsx       all series as list rows + 2D grid
      series/[slug]/page.tsx clothesline (GALLERY) / list (LIST)
      artwork/[slug]/page.tsx
      artists/page.tsx  info/page.tsx  secret/page.tsx
    admin/                   login + CRUD (own layout, no 3D, no gate)
    api/search-index/route.ts
  components/
    ui/primitives.tsx        Counter, HintLabel, RoundButton, ViewToggle, Pill, ArrowLink   (contract)
    site/                    Header, Footer, ThemeToggle, MuteToggle, SearchPalette
    gallery/                 ArtworkGrid (also the WebGL fallback), SeriesList, ReadMore, ArtworkDetail
  scene/
    shell/                   SceneCanvas, WebGLBoundary, detectWebGL, EntryGate (preloader + sound gate), sceneColors
    reveal/                  RevealMaterial (wireframe -> solid shader), useRevealTimeline, Lattice, RevealImage
    hall/                    HallExperience (3D curved hall + overlays) and pure layout math
    clothesline/             ClotheslineExperience (rope, clips, sway) and pure physics math
  haunted/                   contracts.ts, HauntedOverlay, three/HauntedScene, ghosts/, eyes, flashlight, midnight, useBlink
  sound/                     types.ts (contract), index.ts (sound singleton), patches/, SoundBridge
  stores/                    theme.ts, scene.ts, ghosts.ts
  lib/                       theme.ts (resolveTheme), motion.ts, data/ (types, schemas, repository, static, supabase), supabase/
  styles/tokens.css          ALL colours live here
seed/seed.json               static content (3 ghost-era series + 1 secret work)
public/seed/                 generated WebP art (detail, -thumb, -blink)
scripts/                     generate-seed-art.ts, seed-supabase.ts, hooks/*.mjs (Kiro hook commands)
supabase/migrations/         SQL schema + RLS + storage policies
e2e/                         Playwright specs
.kiro/specs/                 gallery-core, immersive-scene, haunted-mode
```

## Conventions

- Contract files (`src/lib/data/types.ts`, `schemas.ts`, `src/lib/theme.ts`, `src/sound/types.ts`, `src/haunted/contracts.ts`, `src/components/ui/primitives.tsx`, `src/styles/tokens.css`) define module boundaries. Change them additively.
- Pure logic (layout math, physics, state machines, schedulers) lives in plain `.ts` files next to the component and gets unit + property tests (`*.test.ts`).
- Client components start with `'use client'`. Server components fetch through `getRepository()`.
- Path alias `@/` → `src/`.
- Tests sit next to the code: `foo.ts` → `foo.test.ts`.
