# Requirements — haunted-mode

The Kiroween layer of Haunted Gallery: a rich-black theme that arrives at midnight, a flashlight, seven hidden Kiro
ghosts to catch, watching eyes, blinking portraits, haunted sound and a secret artwork. It builds on the theme system
(`src/lib/theme.ts`, `src/stores/theme.ts`), the scene integration contract (`src/haunted/contracts.ts`) and the sound
contract (`src/sound/types.ts`).

Glossary: **Haunted** = `<html data-theme="haunted">`. **Choice** = explicit theme picked with the toggle
(`hg:theme-choice`). **Ghost** = one of the 7 catchable Kiro spirits. **Location** = `hall` (`/`), `clothesline`
(`/series/*`) or `page` (other public 2D pages). **Reduced motion** = `prefers-reduced-motion: reduce`.

---

## 1. Haunted theme

**User story:** As a visitor, I want a dark version of the gallery with the same layout, so that the haunting feels like
the same place at night.

1.1 WHILE the theme is haunted THE SYSTEM SHALL apply the haunted token set (rich black `--bg` #050505, light `--fg`,
dark hairlines, `--grain-opacity` 0.07 grain) with the same layout and type as light.
1.2 WHILE the theme is haunted THE SYSTEM SHALL render 3D scenes with the haunted `--hall-*`, `--rope`, `--clip`,
`--reveal-line` and `--lattice` values, denser fog and ambient light ≤ 10% of the light theme.
1.3 WHILE the theme is haunted THE SYSTEM SHALL show a ghost icon in the theme toggle (sun/moon icon in light) with
`aria-label` naming the theme it switches to.
1.4 WHEN the theme changes THE SYSTEM SHALL update DOM and 3D colours without reload and crossfade them over `--dur`.
1.5 THE SYSTEM SHALL never apply haunted effects (flashlight, ghosts, eyes, flicker) under `/admin`.

## 2. Midnight auto-switch and overrides

**User story:** As a night-time visitor, I want the gallery to become haunted at midnight unless I said otherwise, so that
the twist feels alive but respects my choice.

2.1 WHILE no choice is active THE SYSTEM SHALL resolve the theme to haunted from 00:00 to 04:59 local time and to light
otherwise (`resolveTheme`).
2.2 WHEN the visitor picks a theme with the toggle THE SYSTEM SHALL store `{ theme, at }` in `hg:theme-choice` and that
choice SHALL win until the next local 12:00 after `at`.
2.3 WHILE the site is open THE SYSTEM SHALL schedule a timer for `nextMidnight(now)`; WHEN it fires and no choice is active
THE SYSTEM SHALL switch to haunted with a flicker transition (`applyAuto('haunted', { flicker: true })`), then re-arm for
the following midnight.
2.4 WHEN the timer fires while a choice is active THE SYSTEM SHALL keep the current theme and re-arm.
2.5 WHEN the document becomes visible again THE SYSTEM SHALL re-resolve the theme and re-arm the timer (covers sleep and
throttled timers).
2.6 THE SYSTEM SHALL play the flicker for ≈ 1.2 s as irregular dark/bright steps, then clear `flickering`.
2.7 WHEN the URL contains `?haunt=midnight` THE SYSTEM SHALL run the midnight transition ≈ 3 s after the visitor enters
(gate passed), regardless of clock and stored choice, without persisting a choice.
2.8 WHEN the URL contains `?theme=haunted` or `?theme=light` THE SYSTEM SHALL use that theme for the page load before
first paint, without persisting it, and SHALL NOT arm the midnight timer.
2.9 THE SYSTEM SHALL set the initial theme before first paint with `themeBootScript` so no light flash occurs at night.

## 3. Flashlight

**User story:** As a visitor in the dark, I want a flashlight that follows my cursor, so that I explore the gallery by
light.

3.1 WHILE haunted and a 3D scene is mounted THE SYSTEM SHALL light it with one `SpotLight` placed at the camera and aimed
along the cursor ray (narrow cone, soft penumbra, no shadows).
3.2 WHILE haunted on a page without a mounted canvas (`<html data-canvas>` absent) THE SYSTEM SHALL draw a fixed,
pointer-transparent DOM mask that is clear in a ~240px radius around the cursor and darkened outside.
3.3 THE SYSTEM SHALL follow the cursor with light smoothing (≈ 80 ms) and update position through CSS variables / refs
without React re-renders per frame.
3.4 WHEN focus moves by keyboard THE SYSTEM SHALL move the light to the focused element so keyboard users can read it.
3.5 IF the primary pointer is coarse (touch) THEN THE SYSTEM SHALL centre the light on the last touch point and widen the
radius by 50%.
3.6 THE SYSTEM SHALL keep text inside the light radius at the haunted text contrast (no extra dimming in the clear area).

## 4. Kiro ghosts — behaviour

**User story:** As a curious visitor, I want small ghosts that peek out and flee from my cursor, so that the gallery has
something to hunt.

4.1 THE SYSTEM SHALL define exactly 7 ghosts (`GHOST_COUNT = 7`): `hall-1`, `hall-2` (hall), `line-1`, `line-2`,
`line-3` (clothesline), `page-1`, `page-2` (2D pages).
4.2 WHILE haunted and `phase === 'entered'` THE SYSTEM SHALL run each present ghost through the state machine
`hidden → peek → flee → hidden`, with `caught` as a terminal state.
4.3 WHILE hidden THE SYSTEM SHALL wait a random 5–14 s and then peek only IF its hiding spot is on screen.
4.4 WHILE peeking THE SYSTEM SHALL show the ghost partly emerging from its spot (behind a painting edge in 3D, from a
viewport edge on 2D pages) for up to 3.5 s, play `giggle` once and then return to hidden.
4.5 WHEN the cursor comes within the flee radius (140px on screen) of a peeking ghost THE SYSTEM SHALL switch it to flee:
it moves away from the cursor with steering that increases their distance every step, fades out within 0.7 s and
becomes hidden.
4.6 WHEN the visitor clicks or taps a peeking ghost THE SYSTEM SHALL mark it caught, play `catch`, show a short dissolve
(≤ 600 ms) and never show that ghost again.
4.7 THE SYSTEM SHALL host both hall ghosts on `/` (one peeking at a time), the lowest-numbered uncaught clothesline ghost
on each series page visit, and the lowest-numbered uncaught page ghost on each visit to `/gallery`, `/artists`, `/info`
or `/artwork/*`.
4.8 IF WebGL is unavailable on `/` or a series page THEN THE SYSTEM SHALL render that location's ghosts as DOM ghosts over
the 2D fallback so the hunt stays completable.
4.9 THE SYSTEM SHALL draw ghosts as original artwork (rounded white body, wavy hem, two oval eyes, faint `--accent` glow),
not the official Kiro logo.
4.10 THE SYSTEM SHALL render each DOM ghost as a `<button>` labelled "Catch the ghost" and each 3D ghost with an
equivalent visually hidden button while it peeks.

## 5. Ghost hunt progress and secret

**User story:** As a ghost hunter, I want my catches remembered and a reward at the end, so that the hunt is worth it.

5.1 THE SYSTEM SHALL persist caught ghost ids in `localStorage` key `hg:ghosts` as `{ "v": 1, "caught": string[] }`,
ignoring unknown ids and malformed values.
5.2 WHILE haunted THE SYSTEM SHALL show a small mono counter `SPIRITS 03 —— 07` (`<Counter>`) at the bottom centre that
updates on each catch.
5.3 WHEN the 7th ghost is caught THE SYSTEM SHALL play `unlock` and show a notice linking to `/secret`
("THE LAST SPIRIT AWAITS →").
5.4 WHEN `/secret` loads and all 7 ghosts are caught THE SYSTEM SHALL show the secret artwork `the-last-spirit` with the
reveal (`RevealImage`), its title, description, author and year.
5.5 WHEN `/secret` loads and fewer than 7 ghosts are caught THE SYSTEM SHALL show a locked state with the count and the hint
"Some spirits only come out at night." and SHALL NOT render the secret image.
5.6 THE SYSTEM SHALL keep `/secret` out of navigation, search, sitemap and lists and mark it `noindex`.
5.7 IF `localStorage` is unavailable THEN THE SYSTEM SHALL keep progress in memory for the session.

## 6. Watching eyes

**User story:** As a visitor, I want to feel watched from the dark corners, so that the atmosphere is uneasy.

6.1 WHILE haunted THE SYSTEM SHALL show 2–4 pairs of eyes in dark viewport corners outside the main content, as
decorative (`aria-hidden`) DOM elements.
6.2 THE SYSTEM SHALL move each pupil toward the cursor with an offset clamped to 35% of the eye radius.
6.3 THE SYSTEM SHALL blink each pair for ≈ 140 ms at independent random intervals of 3–9 s.
6.4 IF the viewport is narrower than 700px THEN THE SYSTEM SHALL hide the eyes.

## 7. Blinking portraits

7.1 WHILE haunted and an artwork has a `blinkUrl` THE SYSTEM SHALL swap its displayed image to `blinkUrl` for ≈ 120 ms at
random intervals of 4–12 s (`useBlink(enabled, seed)`), in the hall, on the clothesline and in 2D grids.
7.2 THE SYSTEM SHALL derive each portrait's interval sequence from its seed so portraits do not blink in sync.
7.3 THE SYSTEM SHALL preload blink images before the first blink so the swap never shows a blank frame.

## 8. Haunted sound

**User story:** As a visitor who opted in, I want the haunting to be heard, so that the dark theme is complete.

8.1 WHEN the theme becomes haunted THE SYSTEM SHALL crossfade ambient to drone + wind (`sound.setTheme('haunted')`) over 2 s.
8.2 WHILE haunted THE SYSTEM SHALL play `creak` on painting and link hover instead of `ui-short`, at most once per 400 ms.
8.3 WHEN an artwork opens while haunted THE SYSTEM SHALL play `whisper`.
8.4 WHILE the clothesline is dragged in haunted THE SYSTEM SHALL drive `line-creak` with a lower, louder haunted voicing.
8.5 WHEN a ghost peeks THE SYSTEM SHALL play `giggle` panned toward the ghost's screen side; WHEN caught, `catch`; WHEN all
are caught, `unlock`.
8.6 THE SYSTEM SHALL produce no sound unless the visitor opted in at the gate or via the mute toggle, and none while muted.

## 9. Reduced motion and accessibility

9.1 WHILE reduced motion is on THE SYSTEM SHALL fade a ghost out in place instead of fleeing and SHALL keep the peek
static (fade-in, no bobbing).
9.2 WHILE reduced motion is on THE SYSTEM SHALL replace the midnight flicker with a single 600 ms fade (no strobe).
9.3 THE SYSTEM SHALL never flash more than 3 times per second in any effect.
9.4 THE SYSTEM SHALL keep all content readable and operable in haunted mode with keyboard and screen readers; decorative
effects are `aria-hidden` and pointer-transparent.

## 10. Performance

10.1 THE SYSTEM SHALL add at most one draw call per 3D ghost and exactly one `SpotLight` per scene for the flashlight.
10.2 THE SYSTEM SHALL not allocate objects in per-frame loops (reuse vectors, colours and arrays).
10.3 THE SYSTEM SHALL drive DOM effects (flashlight mask, eyes, DOM ghosts) from one shared `requestAnimationFrame` loop
writing styles directly, and SHALL stop it when the theme is light or the document is hidden.
10.4 THE SYSTEM SHALL render nothing and run no timers for haunted effects WHILE the theme is light, except the midnight
scheduler.
