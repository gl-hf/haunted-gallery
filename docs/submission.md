# Devpost submission — Haunted Gallery

Copy each block into the matching Devpost field.

## Project name

Haunted Gallery

## Elevator pitch (≤ 200 chars)

An art gallery that haunts itself: calm white walls by day; at midnight the lights die, a flashlight follows your cursor and seven Kiro ghosts hide in the art.

## Category

Costume Contest

## Try it out

- Live demo: https://haunted-gallery05.vercel.app
- Code: https://github.com/gl-hf/haunted-gallery
- Video: <YOUTUBE URL>

## About the project

### Inspiration

Artist portfolio sites tend to be either quiet and beautiful or loud and immersive. We wanted both in one place: the
calm layout of a minimalist gallery with the camera moves and sound of an interactive 3D site. Then we let Halloween in
at midnight, as a second costume for the same museum.

### What it does

- **Index**: a curved 3D gallery hall. Scroll or drag to walk round, click a painting to look closer, click again to
  open it.
- **Series**: prints hang on a catenary clothesline that sways. You can drag it with inertia, change the SWAY, or switch
  to a LIST view.
- **Artwork page**: series title, artwork title, description with *Read more +*, author, year and tags.
- **Entry**: a glitching ASCII preloader and a sound gate (ENTER WITH SOUND / ENTER IN SILENCE). The hall then appears
  as a glowing wireframe and turns solid.
- **Sound**: every sound is synthesized in the browser with Tone.js (music bed, room tone, wind, creaks whose pitch
  follows drag speed, ducking, mute). There are no audio files, so nothing needs licensing.
- **Haunted mode** (the costume): it switches on at local midnight, or at once with `?haunt=midnight`.
  - The lights flicker out, and a flashlight follows the cursor through the 3D hall.
  - Eyes in the dark follow you, and portraits blink.
  - Seven Kiro ghosts peek out of the hall, the clothesline and the 2D pages, then flee. Catch all seven
    (`SPIRITS 07 —— 07`) to unlock a secret artwork on `/secret`.
- **Admin** (shown in the video): Supabase login, CRUD for series and artworks, and WebP resizing in the browser.
  Changes appear in the hall without a redeploy.
- **Accessibility**: every 3D view has a 2D fallback, `prefers-reduced-motion` is respected, the site works with the
  keyboard, and Ctrl/⌘ K opens search.

### How we built it

Next.js 16 App Router with React 19 and TypeScript; three.js with react-three-fiber, drei and postprocessing; zustand;
CSS Modules with design tokens (the haunted theme is a token swap); Tone.js; cmdk; Supabase (Postgres, Auth, Storage,
RLS) behind a `Repository` interface with a static seed adapter, so the public site runs with no backend; vitest,
Testing Library, fast-check property tests and Playwright with SwiftShader WebGL.

All of it was built with Kiro. See "How Kiro was used" below.

### Challenges we ran into

- Keeping the 3D views smooth on laptops: no allocations in the frame loop, `dpr ≤ 1.5`, a frame loop that idles when
  nothing moves, and 512px WebP textures.
- Browser audio rules. The `AudioContext` may only start after a user gesture, and it has to come back after a reload
  or when the OS suspends it.
- Several Kiro agents worked in parallel on one codebase without breaking each other's work (see contract files below).

### Accomplishments we're proud of

- The midnight transition: the countdown, the flicker, then the flashlight on the paintings.
- 624 unit and property tests and 5 Playwright suites. The pure logic (hall layout, rope physics, ghost flee steering,
  midnight scheduler) is property-tested.
- The live site needs no setup at all.

### What we learned

Specs pay off as soon as more than one agent works on the code. Steering scoped to file paths keeps the agent's
context small while the rules for 3D and sound stay in force.

### What's next

Multi-artist galleries, more scene backdrops, and haunted sound driven by where the visitor is in the hall.

## Built with

nextjs, react, typescript, three.js, react-three-fiber, tone.js, zustand, supabase, postgresql, vitest, playwright,
fast-check, vercel, kiro

## Testing instructions

No login and no setup. Open the live demo and choose ENTER WITH SOUND.

| Add to any URL | Effect |
|---|---|
| `?haunt=midnight` | jump to the midnight transition and haunted mode |
| `?ghosts=now` | ghosts peek immediately |
| `?demo=unlock` | mark all 7 ghosts caught, then open `/secret` |
| `?gate=0` | skip the preloader and sound gate |
| `?webgl=0` | force the 2D fallback |
| `?view=list` | LIST view |

The live demo runs on the bundled seed. The admin needs a Supabase project, so it is shown in the video; local setup is
in the README ("Supabase") and `supabase/README.md`.

The project was built from scratch during the Kiroween 2026 submission period.

## How Kiro was used

Everything was built with Kiro, starting from one kickoff prompt (`docs/kickoff-prompt.md`). Specs, steering and hooks
are all checked in under `.kiro/`.

**Spec-driven development.** The project has three specs (`gallery-core`, `immersive-scene`, `haunted-mode`), each with
`requirements.md`, `design.md` and `tasks.md`. Together they hold 36 user stories, 206 numbered EARS criteria, 39 tasks
and 8 mermaid diagrams. Every task lists the requirement IDs it covers and its dependencies, and tasks are grouped into
waves A–G. Tasks in one wave own disjoint files, so separate Kiro sub-agents built them at the same time. Compared with
vibe coding, the spec became the contract between agents: the agent building the ghosts needed only requirements 4.x
and `src/haunted/contracts.ts`, not the whole conversation.

**Vibe coding** was used for work that is easier to tune by feel. Kiro wrote `scripts/probe-sound.mjs`, which measures
the real output level of each audio connection; the beds measured about −43 dBFS and were raised by about 8 dB. Kiro
also traced why sound was lost after a reload (the browser's gesture rule) and fixed it, and added support for Supabase's
new publishable keys.

**Steering.** There are seven files using all three inclusion modes. `product`, `tech` and `structure` are always
included. `design-system` loads for `src/**/*.tsx` and `src/**/*.css`, `three-performance` for `src/scene/**`, and
`haunted-mode` for `src/haunted/**` and `src/sound/**`. `kiro-workflow` is manual. Scoping by path made the biggest
difference: the frame-budget and audio opt-in rules load only when Kiro touches those folders, so the always-on context
stays short.

**Agent hooks.** There are five hooks in `.kiro/hooks/haunted-gallery.json`:
- `lint-on-save` runs `eslint --fix` on each saved file.
- `token-guard` blocks raw colours outside `tokens.css`, because the haunted theme is a token swap. The guard has its
  own tests.
- `motion-and-sound-review` is an agent prompt that re-checks reduced motion, the sound opt-in and frame-loop rules
  after edits to scene or sound code.
- `test-after-task` runs vitest after each spec task.
- `typecheck-on-stop` runs `tsc` at the end of every turn.

The command hooks are plain Node scripts in `scripts/hooks/`, so they also run from a terminal. On the last day,
`typecheck-on-stop` caught cross-session breakage (a prop added on one side only, and a duplicated import) before it
reached a commit.

**Parallel sub-agents.** Seven contract files (data types, zod schemas, theme, sound API, haunted contracts, UI
primitives, design tokens) may only change additively. With `docs/AGENT_BRIEF.md` and the shared hooks, they let
several agents build at once without collisions.

**MCP:** not used.
