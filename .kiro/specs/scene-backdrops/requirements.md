# Requirements — scene-backdrops

Visitors choose a landscape that surrounds the gallery: **Mountains with a waterfall** (default, priority), **Meadow
with sheep** or **Open space**. One full-viewport WebGL backdrop renders the chosen scene above the open-roof 3D hall
(the landscape turns with the room) and behind the clothesline. Light theme shows the scene by day, haunted theme the same
scene at night. Each scene has its own synthesized soundscape. This spec also records the fix for the sound bug
(sound lost after a reload, beds too quiet). It builds on `immersive-scene` (hall, clothesline, SoundManager, gate) and
`haunted-mode` (theme, ghosts). Contracts: `src/backdrop/contracts.ts`, `src/backdrop/runtime.ts`,
`src/stores/backdrop.ts`, `src/sound/types.ts`.

Glossary: **Backdrop** = the canvas rendered by `BackdropHost` through the backdrop runtime. **Scene** = one of
`mountains`, `meadow`, `space` (`BackdropSceneId`). **Pan** = `backdropLive.pan`, panorama offset in turns (0..1 wraps).
**Night** = `BackdropFrame.night`, 0 (day) … 1 (night). **Feature** = a scene object that exists once per panorama turn
(waterfall, flock, planet). **Positional source** = the scene's `AudioSourceHint`. **Opted in** = `localStorage`
`hg:sound` is `'on'`. **Reduced motion** = `prefers-reduced-motion: reduce`. **Immersive page** = `/` or `/series/[slug]`
in GALLERY view with WebGL available.

---

## 1. Scene picker

**User story:** As a visitor, I want to choose the landscape around the gallery, so that the visit matches my mood.

1.1 THE SYSTEM SHALL show a scene picker in the site header, between the search pill and the mute icon, offering
Mountains, Meadow and Open space in that order, with titles and captions from `SCENE_LABELS`.
1.2 THE SYSTEM SHALL implement the picker as a button that opens a menu of three `menuitemradio` items; the current scene
is `aria-checked="true"`; Enter/Space opens it, arrow keys move, Enter selects, Escape closes and returns focus to the button.
1.3 WHEN the visitor selects a scene THE SYSTEM SHALL call `useBackdropStore.setScene(id)`, which stores it in
`localStorage` `hg:scene` and sets `<html data-scene>`, and SHALL play `ui-long`.
1.4 WHEN a page loads THE SYSTEM SHALL set `<html data-scene>` before first paint (`sceneBootScript`) from, in order:
a valid `?scene=` value, a valid `hg:scene` value, `mountains` (`DEFAULT_SCENE`).
1.5 WHEN `?scene=` holds a valid scene id THE SYSTEM SHALL use it for that load only and SHALL NOT write `hg:scene`.
1.6 IF the stored or query value is not a scene id, or storage is blocked, THEN THE SYSTEM SHALL ignore it without throwing.
1.7 WHEN the scene changes THE SYSTEM SHALL keep rendering the previous scene until the new one has loaded, then swap it
without a blank frame.
1.8 THE SYSTEM SHALL NOT render the picker or the backdrop under `/admin`.

## 2. Backdrop canvas and page integration

**User story:** As a visitor, I want the landscape to surround the hall and the clothesline, so that the gallery feels
like a place outdoors.

2.1 THE SYSTEM SHALL mount one `BackdropHost` in `src/app/(site)/layout.tsx`, loaded with `next/dynamic({ ssr: false })`,
rendering one fixed full-viewport canvas behind all page content, `aria-hidden`, `pointer-events: none`.
2.2 WHILE an immersive page is shown THE SYSTEM SHALL set `useBackdropStore.visible` to `true` and show the backdrop;
on every other page, in LIST view and in the 2D fallback THE SYSTEM SHALL hide it, pause its loop and keep the page's `--bg`.
2.3 THE SYSTEM SHALL render the hall with an open roof: no ceiling mesh, a transparent canvas (clear alpha 0) and no fog
over the sky, so that at the walking pose at least the upper quarter of the viewport shows the backdrop.
2.4 WHILE the hall is shown THE SYSTEM SHALL write `backdropLive.pan = wrap(yaw) / 2π` every frame, so turning the camera
turns the landscape with the room; on other pages `pan` SHALL be 0.
2.5 THE SYSTEM SHALL draw each feature exactly once per panorama turn, so walking once round the hall meets the waterfall
(or the flock, or the planet) in one place.
2.6 THE SYSTEM SHALL render the clothesline on a transparent canvas so the backdrop shows behind the rope and prints, with
`pan` 0.
2.7 THE SYSTEM SHALL count backdrop texture loads toward the preloader progress (`onLoadStart` / `onLoadEnd`).
2.8 WHEN the pointer moves THE SYSTEM SHALL pass its NDC position to the runtime (`setPointer`); WHEN it leaves the
window THE SYSTEM SHALL return the target to (0, 0).

## 3. Painted style, layers and parallax

**User story:** As a visitor, I want the backdrop to look hand-painted and deep, so that it feels like an illustration I
can step into.

3.1 THE SYSTEM SHALL render scenes in a warm, flat, hand-painted style after Alto's Odyssey, Firewatch and Ghibli
backgrounds: layered silhouettes with atmospheric perspective (each farther layer lighter, bluer and hazier), large soft
gradient skies, sun glow, rim light on ridges, subtle paper grain and a few crisp details. It SHALL use no photos, no
video, no AI-generated images and no copied art.
3.2 THE SYSTEM SHALL compose the Mountains and Meadow scenes from 4–6 texture layers (sky plus 3–5 depth layers, each
transparent above its ridge) plus shader effect quads; Open space SHALL be procedural (shaders) with at most 2 small textures.
3.3 THE SYSTEM SHALL load each layer as AVIF where the browser decodes it, else WebP (`ctx.loadTexture`), from
`public/backdrops/<scene>/`, generated by `npm run seed:backdrops`.
3.4 THE SYSTEM SHALL offset each layer by `frame.parallax` scaled by its depth: about 2–3 % of the viewport width for the
nearest layer down to about 0.3 % for the sky, with vertical offsets at most half the horizontal ones.
3.5 THE SYSTEM SHALL tile every layer seamlessly horizontally and scroll it by a whole number of tiles per panorama turn,
so the picture at `pan` and at `pan + 1` is identical and no seam is visible while turning.
3.6 THE SYSTEM SHALL cover the viewport without empty edges for aspect ratios from 0.5 to 2.6.

## 4. Mountains with waterfall (default)

**User story:** As a visitor, I want a high mountain pass with a big waterfall, so that the gallery opens onto a
breathtaking view.

4.1 THE SYSTEM SHALL draw a soft sky with sun glow, a far blue-hazed range, a mid range with snow caps and rim light, a
cliff carrying the waterfall, and a near layer of pines and rocks.
4.2 THE SYSTEM SHALL draw one tall waterfall per panorama turn falling from a high cliff, its top above the hall's wall
line at the walking pose, with flowing water (scrolling noise streaks), foam at the base and a rising, drifting mist plume.
4.3 THE SYSTEM SHALL drift soft mist bands between depth layers and let a few small bird silhouettes cross the sky now
and then.
4.4 THE SYSTEM SHALL report the waterfall through `audioSource()`: `pan` = its screen x divided by `aspect / 2` (beyond
±1 when off-screen) and `proximity` in [0, 1], highest when it is centred and 0 when it is out of view.
4.5 WHILE it is night THE SYSTEM SHALL keep a faint moonlit sheen on the falling water and the mist.

## 5. Meadow with sheep

**User story:** As a visitor, I want a quiet meadow with a few sheep I can startle, so that the backdrop feels alive and
playful.

5.1 THE SYSTEM SHALL draw a big sky with soft cumulus, distant hills, a rolling meadow with a lone tree, and a near layer
of tall grass.
5.2 THE SYSTEM SHALL animate wind in the grass with noise-driven gusts that travel across the meadow.
5.3 THE SYSTEM SHALL show 5–9 procedurally generated sheep that walk slowly, stop to graze (head down) and idle, each with
its own pace and timing.
5.4 WHEN the pointer comes within the flee radius of a sheep THE SYSTEM SHALL make it run away from the pointer, faster
than its walking speed, and return to grazing after the pointer has left.
5.5 THE SYSTEM SHALL keep every sheep inside the meadow's ground band at all times, including while fleeing.
5.6 THE SYSTEM SHALL report the centre of the flock through `audioSource()`.
5.7 WHILE it is night THE SYSTEM SHALL show fireflies over the grass and the sheep resting in a huddle.

## 6. Open space

**User story:** As a visitor, I want to float in open space, so that the gallery feels like a station among the stars.

6.1 THE SYSTEM SHALL render, procedurally, a two-hue nebula, a star field on 2–3 depth layers with twinkle, and one planet
per panorama turn with terminator shading and an atmosphere rim.
6.2 THE SYSTEM SHALL show occasional shooting stars, at most one per 8 s.
6.3 WHILE it is day THE SYSTEM SHALL use a brighter pastel palette that sits with the light theme; at night a deeper,
more saturated palette with more visible stars.
6.4 THE SYSTEM SHALL report the planet through `audioSource()`.

## 7. Day and night

**User story:** As a visitor, I want the haunted theme to turn the same landscape into night, so that midnight feels like
time passing in one place.

7.1 WHEN the theme is light THE SYSTEM SHALL target `night = 0`; WHEN it is haunted, `night = 1`; it SHALL ease between them
over 2.5 s (`NIGHT_EASE_S`, ease-in-out) and blend every effect continuously.
7.2 WHEN a page loads in the haunted theme THE SYSTEM SHALL start at `night = 1` without easing.
7.3 THE SYSTEM SHALL derive night from the day layers by colour grading (darker, cooler, desaturated, moonlit rims) plus
a separate night sky with a moon and twinkling stars; land layers SHALL NOT have separate night textures.
7.4 WHILE it is night THE SYSTEM SHALL show fireflies (Mountains near the forest, Meadow over the grass) and 2–4 faint
drifting Kiro ghosts (original drawing per `haunted-mode`, opacity ≤ 0.35); these ghosts are decoration, not catchable,
and do not count toward `GHOST_COUNT`.

## 8. Gallery wall tint

**User story:** As a visitor, I want the hall walls to pick up the colour of the landscape, so that inside and outside
read as one place.

8.1 THE SYSTEM SHALL define `--scene-tint` per `[data-scene]` and theme in `src/styles/tokens.css`, and
`--hall-wall-tinted: color-mix(in oklch, var(--hall-wall) 85%, var(--scene-tint))` (a 15 % tint).
8.2 THE SYSTEM SHALL paint the hall wall and niches with `--hall-wall-tinted` through `sceneColors()`.
8.3 WHEN the scene or the theme changes THE SYSTEM SHALL move the wall colour to the new value smoothly over `--dur-slow`
(900 ms; 200 ms under reduced motion), without rebuilding textures every frame.
8.4 IF the browser does not support `color-mix()` in OKLCH THEN THE SYSTEM SHALL use the untinted `--hall-wall`.

## 9. Scene sound

**User story:** As a visitor who chose sound, I want to hear the place I picked, so that the landscape feels present.

9.1 WHILE sound is enabled and a backdrop is visible THE SYSTEM SHALL play the current scene's soundscape in three
layers: a **bed**, one **positional source** and **random one-shots**:

| Scene | Bed | Positional source | One-shots (day / night) |
|---|---|---|---|
| Mountains | valley wind + distant river | waterfall roar | bird calls, falling pebbles / owl |
| Meadow | breeze in grass + insects | sheep bells | bleats, lark / crickets swell, owl |
| Open space | slow deep pad | planet hum | radio blips, glassy chimes / lower, sparser chimes |

9.2 THE SYSTEM SHALL pan the positional source by `clamp(hint.pan, −1, 1)` and raise its gain and low-pass cutoff with
`hint.proximity`, with ramps of at least 100 ms; WHEN the hint is `null` the source SHALL fall to its distant level.
9.3 THE SYSTEM SHALL feed `backdropLive.source` to `SoundManager.setSceneSource(hint)` at most 10 times per second.
9.4 THE SYSTEM SHALL schedule one-shots with a random delay in [8, 30] s between them, a random stereo position and a
pick from the scene's day or night pool; none SHALL fire while muted, paused or hidden.
9.5 THE SYSTEM SHALL send all scene layers to one shared reverb.
9.6 WHEN the scene changes THE SYSTEM SHALL crossfade the old soundscape out and the new one in over 2–3 s and dispose
the old voices after the fade.
9.7 WHEN the theme changes THE SYSTEM SHALL crossfade to the scene's night or day voicing over `THEME_CROSSFADE_S` (2 s).
9.8 WHEN no backdrop is visible THE SYSTEM SHALL stop the positional source and one-shots and fade the bed to silence
over 2.5 s.
9.9 THE SYSTEM SHALL synthesize every scene sound with Tone.js (no audio files, no third-party samples), route it through
the ambient bus, and apply opt-in, mute, pause and ducking rules from `immersive-scene` §9 and `haunted-mode`.

## 10. Sound reliability (bug fix)

**User story:** As a visitor who chose sound, I want it to keep working after a reload or a background tab, so that I do
not lose sound without knowing why.

10.1 WHEN the visitor enables sound (gate or mute toggle) THE SYSTEM SHALL store `localStorage` `hg:sound = 'on'`; WHEN
they choose silence or `disable()` runs, `'off'`.
10.2 WHEN a page loads with `hg:entered` set (gate skipped) and `hg:sound` is `'on'` THE SYSTEM SHALL enable sound on
the visitor's first `pointerdown`, `keydown` or `touchend` (capture phase), and SHALL NOT create an `AudioContext` before
that gesture.
10.3 IF `hg:sound` is `'off'` or absent THEN THE SYSTEM SHALL NOT enable sound from any gesture.
10.4 WHILE sound is enabled, IF the `AudioContext` is not running (suspended or interrupted) THEN THE SYSTEM SHALL try to
resume it WHEN the document becomes visible and on the next gesture, and restart the Transport if it stopped.
10.5 THE SYSTEM SHALL keep exactly one `SoundManager` per app, cached on `globalThis.__hauntedGallerySound`, so hot
module reload, remounts, client navigation and duplicated chunks reuse it; there SHALL be at most one `AudioContext`.
10.6 WHEN `enable()` is called while a start is in flight THE SYSTEM SHALL return the same promise; IF the context has not
started after 4 s THEN THE SYSTEM SHALL stay silent, warn once, and allow a later gesture to retry.
10.7 THE SYSTEM SHALL keep the ambient beds audible on laptop speakers: the bus gains SHALL lift the beds from the
measured ≈ −43 dBFS by at least 6 dB, and the −1 dB limiter SHALL keep peaks below 0 dBFS.
10.8 WHEN the URL has `?sounddebug=1` (remembered in `sessionStorage` `hg:sound-debug`, cleared by `?sounddebug=0`) or in
`next dev` THE SYSTEM SHALL show a dev overlay with context state and time, enabled / muted / preference, master gain,
duck dB, each bus gain and RMS level, output level, and layer and voice counts; it SHALL poll at 5 Hz without React
re-renders, be `aria-hidden`, build meters only while shown, and expose `window.__hgSoundDebug()`.
10.9 THE SYSTEM SHALL provide `node scripts/probe-sound.mjs [baseUrl]`, a Playwright probe that taps every connection to
the audio destination with an `AnalyserNode` and logs peak dBFS, context count and context states for: gate with sound,
hall scroll, idle, client navigation (series, info, index), theme to haunted and back, tab hidden and visible, 25 s idle,
reload before any gesture, and reload followed by the first click.

## 11. Reduced motion and fallbacks

**User story:** As a visitor who is sensitive to motion or on a weak device, I want a calm picture that still works, so
that the backdrop never gets in my way.

11.1 WHILE reduced motion is on THE SYSTEM SHALL freeze `frame.time`, set parallax to 0, stop water flow, grass wind,
sheep, mist, birds, shooting stars and ghost drift, and show each scene as a complete still picture.
11.2 WHILE reduced motion is on THE SYSTEM SHALL render only when something changes (night ease, resize, scene swap, or a
new `pan` from the hall) and otherwise keep the loop stopped.
11.3 WHEN the OS motion setting changes at runtime THE SYSTEM SHALL apply it without reload.
11.4 IF WebGL is unavailable, the backdrop context cannot be created, or it is lost and not restored within 2 s THEN THE
SYSTEM SHALL show a static CSS gradient for the current scene and theme (tokens in `tokens.css`) instead of the canvas.
11.5 IF a scene module or its textures fail to load THEN THE SYSTEM SHALL warn once and show the same CSS gradient.
11.6 THE SYSTEM SHALL keep the backdrop decorative (no focusable elements) and SHALL NOT flash more than 3 times per second.

## 12. Performance

**User story:** As a visitor on a laptop, I want the landscape to stay smooth next to the 3D hall, so that the gallery
never stutters.

12.1 THE SYSTEM SHALL hold 60 fps on an average laptop iGPU at 1440×900 with the hall and the backdrop together, with the
backdrop's device pixel ratio capped at 1.5.
12.2 THE SYSTEM SHALL keep each scene to at most 12 draw calls and at most 6 MB of texture download in the served format,
with layer textures ≤ 2560×1024 and the sky ≤ 1024×512.
12.3 THE SYSTEM SHALL allocate nothing in `update()` and keep full-screen shaders to 3–5 noise octaves (never more than 8).
12.4 WHEN the document is hidden or no backdrop is visible THE SYSTEM SHALL stop the backdrop's animation loop, and
resume it when both change back.
12.5 THE SYSTEM SHALL load each scene module as its own lazy chunk and download only the selected scene's textures.
12.6 WHEN a scene is swapped out or the host unmounts THE SYSTEM SHALL dispose every geometry, material and texture it
created.
12.7 THE SYSTEM SHALL reach at least 20 fps for every shot of the visual QA harness (SwiftShader software GL).
