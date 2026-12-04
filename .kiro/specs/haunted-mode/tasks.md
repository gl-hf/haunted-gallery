# Tasks — haunted-mode

Waves (see `.kiro/steering/kiro-workflow.md`): tasks in the same wave touch disjoint files and run in parallel.

- [x] 1. Theme and haunted contracts (Wave A)
  - `src/lib/theme.ts` (`resolveTheme`, `choiceExpiry`, `nextMidnight`, `themeBootScript`), `src/stores/theme.ts`,
    `src/haunted/contracts.ts`, `useBlink` stub, haunted SFX/layer ids in `src/sound/types.ts`.
  - Property tests for `resolveTheme` (choice wins until noon) and `nextMidnight` (strictly after, 00:00 local).
  - _Requirements: 2.1, 2.2, 2.8, 2.9_
  - Depends on: —

- [x] 2. Haunted tokens and theme toggle icon (Wave B)
  - Haunted block in `src/styles/tokens.css` (rich black, grain), grain layer, ghost icon in `ThemeToggle`, colour
    crossfade.
  - _Requirements: 1.1, 1.3, 1.4_
  - Depends on: 1

- [x] 3. Midnight scheduler, flicker and demo flags (Wave F)
  - `src/haunted/midnight.ts` (`msUntilMidnight`, `createMidnightScheduler`, flag parsing) + fake-timer tests;
    `Flicker.tsx` (≈ 1.2 s, ≤ 3 flashes/s; reduced motion: single 600 ms fade); visibility re-resolve; `?haunt=midnight`.
  - _Requirements: 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 9.2, 9.3_
  - Depends on: 1

- [x] 4. Ghost core: registry, state machine, steering, store (Wave F)
  - `ghosts/registry.ts` (`GHOST_COUNT = 7`, ids, `hostedGhosts`), `ghosts/machine.ts`, `ghosts/steering.ts`
    (`fleeStep`), `src/stores/ghosts.ts` (`hg:ghosts`, in-memory fallback).
  - Property tests: flee increases distance; caught is absorbing; one peeking ghost per host; caught ≤ 7.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1, 5.7, 9.1_
  - Depends on: 1

- [x] 5. Ghost drawing and DOM ghosts (Wave F)
  - `GhostSprite.tsx` (original SVG), `ghostTexture.ts` (shared 256px `CanvasTexture`), `DomGhost.tsx` (button,
    viewport-edge peek, flee/fade, catch dissolve).
  - _Requirements: 4.4, 4.5, 4.6, 4.8, 4.9, 4.10, 9.1_
  - Depends on: 4

- [x] 6. HauntedScene: flashlight, dust and 3D ghosts (Wave F)
  - `three/HauntedScene.tsx` (null in light), `SpotLight` on the cursor ray with preallocated raycaster/vectors,
    `three/Ghost3D.tsx` (1 draw call each, hidden catch button), dimmed ambient and denser fog.
  - _Requirements: 1.2, 3.1, 3.3, 4.2, 4.4, 4.5, 4.6, 4.10, 10.1, 10.2, 10.4_
  - Depends on: 4, 5

- [x] 7. HauntedOverlay: DOM flashlight, eyes, counter, unlock (Wave F)
  - `HauntedOverlay.tsx` (shared rAF loop, off in light / hidden / `/admin`), `FlashlightMask.tsx` + `flashlight.ts`
    (keyboard focus follow, touch widening, hidden while `data-canvas="on"`), `eyes.ts` (`pupilOffset`) + `Eyes.tsx`,
    `<Counter>` `SPIRITS NN —— 07`, unlock notice, DOM ghosts for `page` and WebGL fallbacks.
  - Property test: pupil offset clamped to 0.35·r.
  - _Requirements: 1.5, 3.2, 3.3, 3.4, 3.5, 3.6, 4.7, 4.8, 5.2, 5.3, 6.1, 6.2, 6.3, 6.4, 9.4, 10.3, 10.4_
  - Depends on: 3, 5

- [x] 8. Blinking portraits (Wave F)
  - `blink.ts` (`blinkSchedule(seed)`) + property test (4–12 s, 120 ms, seed-distinct), `useBlink.ts`, blink preloading;
    used by hall, clothesline and `ArtworkGrid`.
  - _Requirements: 7.1, 7.2, 7.3_
  - Depends on: 1

- [x] 9. Haunted sound patches (Wave F)
  - `src/sound/patches/haunted.ts`: drone, creak (hover, 400 ms limit), whisper, giggle (panned), catch, unlock,
    haunted `line-creak` voicing; `setTheme('haunted')` crossfade.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_
  - Depends on: 1

- [x] 10. Secret page (Wave F)
  - `src/app/(site)/secret/page.tsx` (server `getSecretArtwork()`, `noindex`) + client `SecretGate` (locked/unlocked,
    `RevealImage`, missing-artwork state).
  - _Requirements: 5.4, 5.5, 5.6_
  - Depends on: 4

- [x] 11. Haunted performance and reduced-motion pass (Wave G)
  - Verify draw calls (+1 per ghost), single SpotLight, no per-frame allocations, rAF stopped in light/hidden, reduced-motion
    fade/no strobe.
  - _Requirements: 9.1, 9.2, 9.3, 10.1, 10.2, 10.3, 10.4_
  - Depends on: 6, 7

- [x] 12. E2E coverage for haunted-mode (Wave G)
  - `e2e/haunted.spec.ts`: `?theme=haunted` before hydration, `?haunt=midnight`, ghost catch → unlock, `/secret` locked vs
    unlocked, reduced motion without flicker.
  - _Requirements: 2.7, 2.8, 4.6, 5.3, 5.4, 5.5, 9.2_
  - Depends on: 7, 10
