# Requirements — immersive-scene

The immersive layer of Haunted Gallery: ASCII preloader, sound gate, 3D shell with 2D fallback, wireframe→solid
reveal, the curved gallery hall, the clothesline, layered sound, page transitions, reduced motion and performance.

Glossary: **Experience** = a full-viewport 3D scene with its DOM overlay (`HallExperience`, `ClotheslineExperience`).
**Gate** = the sound opt-in screen. **Reduced motion** = `prefers-reduced-motion: reduce` (`<html data-motion="reduced">`).

---

## 1. ASCII preloader

**User story:** As a visitor, I want a small, characterful loading state, so that waiting for 3D feels part of the show.

1.1 WHILE `useSceneStore.phase` is `loading` THE SYSTEM SHALL show a full-viewport `--preloader-bg` screen with one
centred line of 10 mono glyphs drawn from `=`, `-`, `+` (~12px, `--preloader-fg`).
1.2 WHILE the preloader is visible THE SYSTEM SHALL re-scramble the glyphs every animation frame and render a glow with an
RGB split (`--preloader-fringe-a` / `--preloader-fringe-b` offsets).
1.3 THE SYSTEM SHALL expose loading progress to assistive tech through `role="progressbar"` with `aria-valuenow`
(0–100) derived from drei `useProgress`.
1.4 WHEN all tracked assets have loaded and the preloader has been visible for at least 600 ms THE SYSTEM SHALL move to
`gate` (or to `entered` per 2.5).
1.5 IF loading has not completed after 8 s THEN THE SYSTEM SHALL proceed anyway; scenes keep streaming textures.
1.6 WHILE reduced motion is on THE SYSTEM SHALL re-scramble at most every 250 ms and drop the RGB-split jitter.

## 2. Sound gate

**User story:** As a visitor, I want to choose whether the site makes sound, so that it never surprises me.

2.1 WHILE `phase` is `gate` THE SYSTEM SHALL show two buttons, `ENTER WITH SOUND` and `ENTER IN SILENCE`, with focus on
the first.
2.2 WHEN the visitor activates `ENTER WITH SOUND` THE SYSTEM SHALL call `sound.enable(theme)` inside that click handler,
then set `phase` to `entered`.
2.3 WHEN the visitor activates `ENTER IN SILENCE` THE SYSTEM SHALL set `phase` to `entered` without importing `tone` or
creating an `AudioContext`.
2.4 WHEN `phase` becomes `entered` THE SYSTEM SHALL fade the gate out over `--dur-slow` and store `hg:entered` in
`sessionStorage`.
2.5 WHEN `hg:entered` is present on load THE SYSTEM SHALL skip the gate (preloader → `entered`) with sound off; the
mute toggle can enable it later.
2.6 THE SYSTEM SHALL not render the preloader or gate under `/admin`.

## 3. Scene shell and 2D fallback

**User story:** As a visitor on any device, I want the gallery to work even without WebGL, so that I can still see the art.

3.1 THE SYSTEM SHALL load each Experience with `next/dynamic(..., { ssr: false })` so 3D code is not in the server
bundle or in pages that do not use it.
3.2 THE SYSTEM SHALL render each Experience inside `<WebGLBoundary fallback={<ArtworkGrid …/>}>`.
3.3 WHILE rendering on the server or detecting WebGL THE SYSTEM SHALL render the fallback.
3.4 IF WebGL2/WebGL is unavailable, the 3D tree throws, or the context is lost and not restored within 2 s THEN THE SYSTEM
SHALL render the fallback and set `useSceneStore.webgl` to `false`.
3.5 THE SYSTEM SHALL render 3D through `SceneCanvas`, which applies the shared renderer settings in §12 and marks
`<html data-canvas="on">` while mounted.
3.6 THE SYSTEM SHALL read scene colours from tokens at runtime via `sceneColors()` and update them WHEN the theme changes.

## 4. Reveal (wireframe → solid) and lattice

**User story:** As a visitor, I want artworks to materialise like models being built, so that entering feels like an event.

4.1 WHEN a scene becomes visible after `entered` THE SYSTEM SHALL play the reveal on each painting: glowing
`--reveal-line` wireframe drawn top-down behind a vertical mask → emissive white fill → textured solid with faint glowing
seams, total ≈ 1.8 s, staggered per painting by ≤ 60 ms.
4.2 WHILE the reveal plays THE SYSTEM SHALL draw a full-screen isometric lattice of 1px `--lattice` lines with up to 24
two-digit mono labels counting up from `00`, then fade lattice and labels out as the solid appears.
4.3 WHEN the reveal finishes THE SYSTEM SHALL push the camera in by ~15% over 1.2 s (hall only).
4.4 WHEN the artwork page mounts THE SYSTEM SHALL play the DOM `RevealImage` equivalent: outline drawn top-down, flash,
image fade-in (≈ 1.2 s).
4.5 IF a texture has not loaded when its reveal starts THEN THE SYSTEM SHALL hold that painting in the wireframe stage
until it loads.
4.6 WHILE reduced motion is on THE SYSTEM SHALL skip wireframe, lattice and camera push and crossfade to the solid
over `--dur-slow`.

## 5. Curved gallery hall — layout and walking (`/`)

**User story:** As a visitor, I want to walk around a round room of paintings, so that the home page feels like a gallery.

5.1 THE SYSTEM SHALL render a cylindrical room viewed from its centre with arched round-top niches on the wall, one
unframed painting per niche facing the centre, soft fog (`--hall-fog`) and the wall/ceiling/floor tokens.
5.2 THE SYSTEM SHALL place paintings grouped by series in contiguous angular sectors, in repository order, with no two
niches overlapping.
5.3 THE SYSTEM SHALL show a placard at the lower corner of each painting: artist (serif), title (italic, truncated),
series (mono caps).
5.4 WHEN the visitor scrolls (wheel/trackpad) or drags horizontally THE SYSTEM SHALL rotate the camera around the room;
the angle wraps continuously in [0, 2π) and moves monotonically in the input direction.
5.5 THE SYSTEM SHALL ease the camera toward the target angle with critically damped smoothing (no overshoot).
5.6 WHILE the camera faces a series sector THE SYSTEM SHALL set `useSceneStore.activeSeriesIndex` to that series.
5.7 THE SYSTEM SHALL show faint right-aligned hints `SCROLL OR DRAG TO WALK ROUND` and `CLICK A PAINTING TO LOOK CLOSER`.

## 6. Curved gallery hall — interaction and overlay

6.1 WHEN the visitor clicks a painting THE SYSTEM SHALL fly the camera to look closer at it, set `focusedArtworkId`,
play `click` and duck music.
6.2 WHEN the visitor clicks the focused painting again THE SYSTEM SHALL play `enter` and navigate to `/artwork/<slug>`.
6.3 WHEN the visitor presses Escape, clicks empty space or scrolls while a painting is focused THE SYSTEM SHALL return
the camera to the walking position, clear `focusedArtworkId`, play `leave` and unduck.
6.4 THE SYSTEM SHALL show a centred overlay for the active series: mono overline, title (display 38, max 470px) and an
`ENTER THE COLLECTION →` link to `/series/<slug>`; WHEN the active series changes THE SYSTEM SHALL crossfade the overlay and
play `text`.
6.5 THE SYSTEM SHALL show 44px round prev/next buttons bottom-right that rotate to the previous/next series sector
(wrapping); ArrowLeft/ArrowRight SHALL do the same and Enter SHALL open the focused painting.
6.6 THE SYSTEM SHALL make paintings reachable by keyboard: Tab cycles visually hidden buttons for the active series,
focusing one looks closer at it.
6.7 WHILE reduced motion is on THE SYSTEM SHALL cut (crossfade) between camera positions instead of flying.

## 7. Clothesline — rope and physics (`/series/[slug]`)

**User story:** As a visitor, I want a series to hang on a line I can run, so that browsing is tactile.

7.1 THE SYSTEM SHALL draw a 1px `--rope` line across the viewport following a catenary between two anchors at equal
height (≈ 188px from the top at 1440×900) that sags ≈ 68px at the centre of the visible span.
7.2 THE SYSTEM SHALL hang one unframed print per work from black `--clip` clips (~5×22px) spaced ≈ 423px at 1440 wide,
prints ≈ 280×380 (portrait) or proportional, each tilted by a stable pseudo-random −3°…3° (|tilt| ≥ 1°).
7.3 THE SYSTEM SHALL animate each print with a damped spring around its clip, excited by line velocity and the SWAY
amount, so motion is bounded and settles when input stops.
7.4 WHEN the visitor drags horizontally (pointer or touch) THE SYSTEM SHALL move the line with the pointer and continue
with inertia after release, clamped with a soft edge at the first and last print.
7.5 WHILE the line is dragged THE SYSTEM SHALL drive the `line-creak` sound layer with intensity proportional to line
speed (0 when still).

## 8. Clothesline — overlay and controls

8.1 THE SYSTEM SHALL show bottom-left the series title (display 32), `N WORKS — TAP TO OPEN` (mono) and a SWAY slider
(70px track, 0–1, default 0.5, `aria-label="Sway"`).
8.2 WHEN the SWAY value changes THE SYSTEM SHALL scale spring excitation and idle wind sway accordingly (0 = still).
8.3 THE SYSTEM SHALL show bottom-right a `<Counter>` `01 —— N` for the print nearest the viewport centre and the hint
`DRAG TO RUN THE LINE`.
8.4 WHEN the visitor taps/clicks a print without dragging (movement < 6px) THE SYSTEM SHALL play `enter` and navigate to
`/artwork/<slug>`.
8.5 THE SYSTEM SHALL show the GALLERY/LIST `<ViewToggle>` top-right, 11px below the header.
8.6 THE SYSTEM SHALL support ArrowLeft/ArrowRight to step one print and Enter to open the centred print.
8.7 WHILE reduced motion is on THE SYSTEM SHALL disable sway and inertia (drag moves directly; arrows jump).

## 9. Layered sound

**User story:** As a visitor who opted in, I want subtle layered sound, so that the gallery feels alive.

9.1 THE SYSTEM SHALL implement `SoundApi` (`src/sound/types.ts`) as the singleton `sound` in `src/sound/index.ts`.
9.2 THE SYSTEM SHALL import `tone` only inside `sound.enable()` via dynamic `import()` and SHALL NOT create an
`AudioContext` before it.
9.3 THE SYSTEM SHALL route audio through three buses (`music`, `ambient`, `sfx`) into a master gain.
9.4 THE SYSTEM SHALL synthesize every layer and effect with Tone.js (no audio files): music pad, room tone, wind, drone,
line creak, and one-shots `ui-short`, `ui-long`, `click`, `enter`, `leave`, `text`, `logo` (+ haunted ones in `haunted-mode`).
9.5 WHEN `setTheme('light')` is called THE SYSTEM SHALL crossfade ambient to music + room + wind over 2 s.
9.6 WHEN `duck(true)` is called THE SYSTEM SHALL ramp the music bus to −9 dB relative over 300 ms; `duck(false)` restores it.
9.7 WHEN `setMuted(true)` is called THE SYSTEM SHALL ramp the master to silence within 100 ms and persist `hg:muted` in
`localStorage`; the stored value SHALL apply on the next `enable()`.
9.8 WHILE sound is not enabled or is muted THE SYSTEM SHALL treat `play` and `setLayer` as no-ops.
9.9 THE SYSTEM SHALL rate-limit identical one-shots (`ui-short` ≥ 60 ms apart, others ≥ 30 ms) and cap concurrent voices
per effect.
9.10 WHEN the document becomes hidden THE SYSTEM SHALL fade the master out and resume WHEN it becomes visible.
9.11 THE SYSTEM SHALL play `ui-short` on link/button hover, `ui-long` on toggles and `logo` on logo hover through shared
primitives and the header.

## 10. Page transitions

10.1 WHEN the visitor navigates between site pages THE SYSTEM SHALL crossfade the outgoing and incoming page over
`--dur` (View Transitions API where supported, otherwise a fade-in of the new page).
10.2 THE SYSTEM SHALL keep the header mounted across navigations and SHALL NOT reload the document.
10.3 WHEN an Experience mounts after navigation THE SYSTEM SHALL start its camera from the reveal pose so the change
reads as a camera move rather than a cut.

## 11. Reduced motion

11.1 WHILE reduced motion is on THE SYSTEM SHALL disable camera flights, camera push, particles, lattice, sway and inertia,
and keep crossfades (`--dur-slow` = 200 ms).
11.2 WHEN the OS setting changes at runtime THE SYSTEM SHALL apply it without reload (`useReducedMotion`,
`useSceneStore.reducedMotion`).

## 12. Performance

**User story:** As a visitor on a laptop, I want smooth 60 fps without fans spinning, so that the experience stays pleasant.

12.1 THE SYSTEM SHALL cap device pixel ratio at `[1, 1.5]`.
12.2 THE SYSTEM SHALL use the 512px `thumbUrl` WebP for all 3D textures, with mipmaps and anisotropy ≤ 4.
12.3 WHEN the document is hidden or the canvas is off-screen THE SYSTEM SHALL pause the frame loop; WHILE nothing animates
(no input, springs settled, reveal done) THE SYSTEM SHALL switch to `frameloop="demand"`.
12.4 WHEN an Experience unmounts THE SYSTEM SHALL dispose its geometries, materials and textures.
12.5 THE SYSTEM SHALL render the lattice with one instanced/batched draw call and paintings with shared geometry.
12.6 THE SYSTEM SHALL keep the hall under 60 draw calls and the initial JS for `/` (excluding the lazy 3D chunk) under
200 KB gzipped.
12.7 THE SYSTEM SHALL keep postprocessing to a single pass (bloom during the reveal only) and disable it after the reveal.
