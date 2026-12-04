---
inclusion: fileMatch
fileMatchPattern: ["src/**/*.tsx", "src/**/*.css"]
---

# Design system (editorial layout × cinematic motion)

Quiet editorial layout, cinematic motion. Every asset is original.

## Colour

- Use only CSS variables from #[[file:src/styles/tokens.css]]. No raw hex/rgb in components (the `token-guard` hook flags it).
- Light: bg `--bg` #F2F2F0, text `--fg` #111110, 1px `--hairline` borders. Haunted: rich black `#050505`, faint grain, same layout.
- 3D code reads tokens with `sceneColors()` so scenes follow the theme.

## Type

| Role | Font | Size / tracking |
|---|---|---|
| Display (titles) | `--font-display` condensed caps, weight 400, line-height .95 | 20 / 32 (series) / 38 (hall) / 72 (artwork) / 116 (hero) |
| Body | `--font-serif` | 17px / 1.25; nav 18px |
| Captions, counters, hints | `--font-mono` uppercase | 10px, letter-spacing .25em (hints .3em, toggles .2em) |

Display text is always uppercase. Captions read like `11 WORKS — TAP TO OPEN`, counters like `01 —— 19` (use `<Counter>`), hints like `DRAG TO RUN THE LINE` (use `<HintLabel>`).

## Layout

- Header 66px, 1px bottom hairline, side padding 26px: logo · nav (Index, Gallery, Artists, Info) · search pill 184×26 with `Ctrl K` chip · mute icon · theme icon.
- GALLERY/LIST toggle: pill top-right, 11px below the header (`<ViewToggle>`).
- Hall overlay: centred title (display 38, max 470px) + `ENTER THE COLLECTION →`; prev/next 44px round buttons bottom-right; faint hints right-aligned.
- Clothesline overlay: bottom-left title + caption + SWAY slider; bottom-right counter + hint.
- Artwork page: image column ~517px, 72px gutter, info column; series title display 72, artwork title display 32, serif description with `Read more +`, then author, year, tag pills.
- Lists: hairline rows, title in display caps left, mono count right.

## Motion

- Preloader: one centred line of 10 glitching `= - +` glyphs with RGB-split glow.
- Reveal: glowing white wireframe drawn top-down → emissive flash → solid, with thin-line lattice + counting numeric labels that fade out.
- Page changes crossfade; scenes move the camera instead of cutting.
- `prefers-reduced-motion`: no camera flights, particles, sway or ghost fleeing; keep crossfades.
