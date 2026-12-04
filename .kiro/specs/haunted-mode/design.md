# Design — haunted-mode

## Overview

Haunted mode is a theme plus a set of effects that mount only while `theme === 'haunted'`. Colours come from the
haunted token block, so pages need no changes. Effects split into two hosts defined by `src/haunted/contracts.ts`:

- `HauntedScene` (inside each R3F `<Canvas>`): flashlight `SpotLight`, dust, 3D ghosts at the scene's `GhostSpot`s.
- `HauntedOverlay` (once in the site layout): midnight scheduler + flicker, DOM flashlight mask, watching eyes, DOM ghosts
  on 2D pages and WebGL fallbacks, ghost counter, unlock notice.

All decisions (theme resolution, scheduling, ghost behaviour, pupil and blink maths) are pure functions with property tests;
components only render state.

## Architecture

### Components

```mermaid
flowchart TD
  Boot[themeBootScript in layout head] --> HTML[html data-theme]
  ThemeStore[(useThemeStore)] --> HTML
  Toggle[ThemeToggle] -->|choose| ThemeStore
  subgraph Overlay["HauntedOverlay (site layout)"]
    Mid[midnight.ts scheduler] -->|applyAuto haunted, flicker| ThemeStore
    Flicker[Flicker layer]
    Mask[FlashlightMask DOM]
    Eyes[Eyes]
    DomG[DomGhost x n]
    Count[Ghost counter + unlock notice]
    RAF[shared rAF loop]
  end
  subgraph Canvas["Scene canvas (hall / clothesline)"]
    HS[HauntedScene] --> Spot[SpotLight on cursor ray]
    HS --> G3[Ghost3D x n]
    Blink[useBlink per portrait]
  end
  GhostStore[("useGhostStore<br/>hg:ghosts")]
  Machine["ghosts/machine.ts"]
  Registry["ghosts/registry.ts<br/>GHOST_COUNT = 7"]
  Secret["/secret page"]
  Sound[sound singleton]
  RAF --> Mask & Eyes & DomG
  DomG & G3 --> Machine
  DomG & G3 --> Registry
  DomG & G3 -->|catch| GhostStore
  GhostStore --> Count
  GhostStore --> Secret
  DomG & G3 -->|giggle / catch| Sound
  Count -->|unlock| Sound
  ThemeStore -->|setTheme| Sound
```

Files (per `.kiro/steering/structure.md`):

| Path | Responsibility |
|---|---|
| `src/haunted/contracts.ts` | `GhostLocation`, `GhostSpot` (contract) |
| `src/haunted/HauntedOverlay.tsx` | DOM host; mounts effects only while haunted and outside `/admin` |
| `src/haunted/three/HauntedScene.tsx`, `three/Ghost3D.tsx` | spotlight, dust, 3D ghosts |
| `src/haunted/ghosts/registry.ts` | ghost ids, locations, `hostedGhosts(location, caught)` |
| `src/haunted/ghosts/machine.ts`, `steering.ts` | pure state machine; `fleeStep` |
| `src/haunted/ghosts/GhostSprite.tsx`, `ghostTexture.ts`, `DomGhost.tsx` | original SVG drawing; shared `CanvasTexture`; DOM ghost button |
| `src/haunted/eyes.ts`, `Eyes.tsx` | `pupilOffset`; eyes component |
| `src/haunted/flashlight.ts`, `FlashlightMask.tsx` | smoothing + cursor ray helpers; DOM mask |
| `src/haunted/midnight.ts`, `Flicker.tsx` | `msUntilMidnight`, `createMidnightScheduler`, demo flag parsing; flicker layer |
| `src/haunted/blink.ts`, `useBlink.ts` | seeded `blinkSchedule`; hook (contract name kept) |
| `src/stores/ghosts.ts` | `useGhostStore` (caught, catch, hydrate, allCaught) |
| `src/app/(site)/secret/page.tsx` + `SecretGate` | server fetch of `getSecretArtwork()`, client unlock gate |
| `src/sound/patches/haunted.ts` | drone, creak, whisper, giggle, catch, unlock, haunted line-creak voicing |

### Theme resolution

```mermaid
flowchart LR
  Q{"?theme=light or haunted"} -->|yes| UseQ["use it, no persist, no scheduler"]
  Q -->|no| C{"choice active?<br/>now before next noon after at"}
  C -->|yes| UseC[choice.theme]
  C -->|no| H{"00:00–04:59 local?"}
  H -->|yes| Haunted[haunted]
  H -->|no| Light[light]
```

`createMidnightScheduler({ now, getChoice, onMidnight, setTimer })` arms `setTimeout(nextMidnight(now) − now)`; on fire it
checks `isChoiceActive` and either calls `onMidnight()` (flicker + `applyAuto('haunted')`) or does nothing, then re-arms.
`visibilitychange` → `hydrate()` + re-arm. `?haunt=midnight` → `onMidnight()` 3 s after `phase === 'entered'`.

### Ghost state machine

```mermaid
stateDiagram-v2
  [*] --> hidden
  hidden --> peek: wait 5–14 s elapsed ∧ spot on screen ∧ no other ghost of this host peeking
  peek --> hidden: 3.5 s peek timeout (retreat)
  peek --> flee: cursor within 140 px
  peek --> caught: click / tap
  flee --> hidden: faded out (≤ 0.7 s)
  caught --> [*]
  note right of flee: reduced motion → fade in place, no movement
```

`step(state, event, ctx)` is pure: events `tick(dt)`, `pointer(distancePx)`, `click`, `visible(boolean)`; `ctx` holds a
seeded RNG and the reduced-motion flag. Timers are durations inside the state, so a hidden tab simply stops ticking.

`fleeStep(p, cursor, speed, dt, wobble)`: `dir = normalize(p − cursor)` (random unit vector if coincident),
`p' = p + dir·speed·dt + perp(dir)·wobble`. The radial component grows the distance and the perpendicular component
cannot shrink it, so `|p' − cursor| > |p − cursor|` for `speed·dt > 0`.

### Ghost placement

| Location | Ghosts | Host | Spot |
|---|---|---|---|
| `hall` (`/`) | `hall-1`, `hall-2` | `HauntedScene` | `GhostSpot`s from `HallExperience` (behind painting edges) |
| `clothesline` (`/series/*`) | `line-1..3`, lowest uncaught per visit | `HauntedScene` | behind a print, side from `GhostSpot.side` |
| `page` (`/gallery`, `/artists`, `/info`, `/artwork/*`) | `page-1..2`, lowest uncaught per visit | `HauntedOverlay` | seeded viewport edge position |
| WebGL fallback on `/` or `/series/*` | that location's ghosts | `HauntedOverlay` | viewport edge |

Any series page can yield a clothesline ghost, so the hunt does not depend on specific series slugs or on the number of
series created in the admin.

### Rendering budgets

- Ghost body: SVG path drawn once into a 256px `CanvasTexture` shared by all 3D ghosts; each `Ghost3D` is one plane mesh
  (1 draw call), own material only for opacity.
- Flashlight: one `SpotLight` (no shadows) + its target object; the cursor ray is computed with preallocated
  `Raycaster`/`Vector3`.
- DOM effects: one rAF loop in `HauntedOverlay` writes `--fx/--fy`, pupil transforms and DOM ghost transforms directly;
  no React state per frame.
- Light theme: `HauntedScene` returns `null`, `HauntedOverlay` mounts only the scheduler.

## Data and storage

No database tables. The secret artwork is the seed/Supabase row with `is_secret = true` (`the-last-spirit`).

| Key | Storage | Shape | Owner |
|---|---|---|---|
| `hg:theme-choice` | localStorage | `{ theme: 'light'\|'haunted', at: number }` | `src/lib/theme.ts` |
| `hg:ghosts` | localStorage | `{ v: 1, caught: string[] }` | `src/stores/ghosts.ts` |
| `hg:muted` | localStorage | `'1'` / `'0'` | `src/sound/index.ts` |
| `hg:entered` | sessionStorage | `'1'` | `EntryGate` |

Demo flags: `?haunt=midnight` (simulated midnight 3 s after entering), `?theme=haunted|light` (per-load override).

## Key decisions

| Decision | Rationale |
|---|---|
| Theme as a token swap on `<html data-theme>` + boot script | No layout code changes, no flash of the wrong theme. |
| Explicit choice wins until next local noon | "For the rest of the night": a visitor who switches to light at 00:30 is not overridden; tomorrow night haunts again. |
| One `setTimeout` to the next midnight + re-resolve on visibility | Cheap; recovers from sleep and timer throttling without polling. |
| Flashlight as one `SpotLight` on the cursor ray (3D) and a CSS radial mask (2D) | One light keeps the shader cost fixed; the CSS mask is GPU-composited and needs no canvas on 2D pages. |
| Ghosts as original drawings | Avoids using the Kiro logo asset; one SVG path serves DOM and 3D. |
| Pure state machine with seeded RNG | Deterministic tests; same logic for DOM and 3D ghosts. |
| Client-side secret unlock | It is an easter egg, not protected content; RLS keeps the row publicly readable and the page hides it until progress says so. A visitor who inspects the payload can find it, which is acceptable. |
| Ghosts hosted "lowest uncaught per visit" | Hunt is always completable regardless of series count or WebGL support. |
| Synthesized haunted patches in Tone.js | Same zero-licensing, lazy-loaded engine as the light theme. |

No new dependencies.

## Error handling

- Malformed `hg:ghosts` / `hg:theme-choice` → treated as empty / no choice; rewritten on next write.
- `localStorage` blocked → in-memory progress, a one-line notice on `/secret` that progress will not persist.
- Secret artwork missing from the repository → `/secret` shows "The last spirit has wandered off." instead of crashing.
- Blink image fails to load → `useBlink` keeps returning `false` for that portrait.
- Sound disabled or muted → all haunted sound calls are no-ops (facade contract).

## Testing strategy

Unit (vitest): `HauntedOverlay` renders nothing in light theme and under `/admin`; ghost store hydrate/catch/ignore unknown
ids; `/secret` gate locked vs unlocked; `?haunt=midnight` and `?theme=` parsing; scheduler with fake timers (fires at
midnight, respects active choice, re-arms); reduced-motion flee renders as fade.

Property-based (fast-check):
- **resolveTheme — user choice wins:** for any valid choice made at `at` and any `now` in `[at, choiceExpiry(at))`,
  `resolveTheme(choice, now) === choice.theme`; for `now ≥ choiceExpiry(at)` it equals the clock rule.
- **nextMidnight:** for any `now`, the result is strictly after `now`, at most 25 h later, and has
  `getHours() === getMinutes() === getSeconds() === getMilliseconds() === 0` in local time.
- **Flee increases distance:** for any ghost position, cursor position, `speed·dt > 0` and wobble,
  `|fleeStep(...) − cursor| > |p − cursor|`.
- **Pupil offset clamped:** for any eye centre, cursor and radius `r > 0`, `|pupilOffset| ≤ 0.35·r`, and the offset points
  toward the cursor.
- **Blink interval in range:** for any seed, every interval of `blinkSchedule(seed)` is in [4000, 12000] ms and every blink
  lasts 120 ms; two different seeds produce different sequences.
- **Ghost machine:** from any reachable state and event sequence, `caught` is absorbing, at most one ghost per host
  peeks, and the number of caught ids never exceeds `GHOST_COUNT`.

E2E (Playwright): `/?theme=haunted` renders `data-theme="haunted"` before hydration; `/?haunt=midnight` switches to
haunted within 5 s after entering; seeding `hg:ghosts` with 6 ids then catching the page ghost on `/info` (clock and RNG
stubbed) shows the unlock notice; `/secret` is locked with an empty store and shows `the-last-spirit` with a full one;
emulated reduced motion shows no flicker.
