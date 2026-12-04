---
inclusion: fileMatch
fileMatchPattern: ["src/haunted/**", "src/sound/**"]
---

# Haunted mode and sound rules

Spec: `.kiro/specs/haunted-mode/` (requirements, design, tasks). Contracts: #[[file:src/haunted/contracts.ts]],
#[[file:src/sound/types.ts]], #[[file:src/lib/theme.ts]].

## Audio

- Sound is opt-in. Nothing plays until the visitor chooses `ENTER WITH SOUND` at the gate or enables it from the mute toggle.
- Never create an `AudioContext` and never import `tone` before `sound.enable()` runs inside a user gesture. `tone` is
  imported only in `src/sound/` (dynamic `import()` inside `enable()`).
- Every `play` / `setLayer` call is a no-op while disabled or muted. Mute ramps the master to silence within 100 ms and
  persists `hg:muted`.
- Everything is synthesized with Tone.js. No audio files.
- Haunted ambience = drone + wind (`setTheme('haunted')`). Hover creak at most once per 400 ms; `whisper` on artwork open;
  `giggle` on peek (panned); `catch` and `unlock` stings; `line-creak` while dragging the clothesline.

## Effects

- Haunted effects render only while `theme === 'haunted'`, after `phase === 'entered'`, and never under `/admin`.
  In light theme `HauntedScene` returns `null` and `HauntedOverlay` runs only the midnight scheduler.
- Ghost count is a constant: `GHOST_COUNT = 7` (`hall-1`, `hall-2`, `line-1..3`, `page-1..2`). Do not add or remove ghosts
  without updating the spec, the registry and the tests.
- Ghosts are original drawings (white rounded body, wavy hem, two oval eyes, faint `--accent` glow), never the Kiro logo.
- Ghost behaviour lives in the pure state machine `src/haunted/ghosts/machine.ts`; components render state only.
- Decorative effects are `aria-hidden` and `pointer-events: none`; catchable ghosts are real `<button>`s.

## Reduced motion

- Ghosts fade out in place instead of fleeing; peeks fade in without bobbing.
- The midnight flicker becomes a single 600 ms fade. No effect flashes more than 3 times per second.
- Read the flag from `useReducedMotion()` / `useSceneStore.reducedMotion`; react to runtime changes.

## Performance budgets

- At most 1 extra draw call per 3D ghost (one plane mesh, shared `CanvasTexture`).
- The flashlight is exactly one `SpotLight` per scene, no shadows.
- No allocations in `useFrame` or rAF callbacks: preallocate `Vector3`, `Raycaster`, `Color`, arrays.
- DOM effects share one rAF loop in `HauntedOverlay`, write styles/CSS variables directly, and stop when the theme is
  light or the document is hidden.

## Storage keys

| Key | Where | Shape |
|---|---|---|
| `hg:theme-choice` | localStorage | `{ theme, at }`, wins until the next local noon |
| `hg:ghosts` | localStorage | `{ v: 1, caught: string[] }` |
| `hg:muted` | localStorage | `'1'` / `'0'` |
| `hg:entered` | sessionStorage | `'1'` (gate passed this session) |

Malformed values are ignored, never thrown.

## Demo flags

- `?haunt=midnight`: run the midnight flicker + switch to haunted ≈ 3 s after entering; ignores clock and stored choice;
  persists nothing.
- `?theme=haunted|light`: per-load override applied by `themeBootScript` before first paint; persists nothing and disables
  the midnight timer for that load.
