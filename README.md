# Haunted Gallery — Kiroween 2026

A gallery platform where artists exhibit works grouped into series. The layout is quiet and editorial, the
motion and sound are cinematic, and at midnight the whole museum turns into a haunted one.

- **Index** — a 3D curved gallery hall. Scroll or drag to walk round, click a painting to look closer, click again to open it.
- **Series** — works hang on a swaying clothesline; drag to run the line, change SWAY, or switch to LIST.
- **Artwork** — image left, big series title, artwork title, description with *Read more +*, author, year, tags.
- **Motion** — glitching ASCII preloader, sound gate, wireframe → solid reveal with a counting line lattice,
  synthesized layered sound (music, room, wind, per-action sounds, ducking, mute).
- **Haunted mode** — rich black, a flashlight that follows the cursor, 7 Kiro ghosts that peek and flee (catch them all
  to unlock `/secret`), watching eyes, blinking portraits, drone, creaks and whispers. Switches on automatically at
  local midnight; the theme toggle is always available.
- **Admin** — Supabase login and CRUD for series and artworks with client-side WebP resizing.

Kiroween 2026 category: **Costume Contest**. The live demo runs on the bundled seed, so it needs no login and no setup.

| | |
|---|---|
| ![The curved gallery hall by day](docs/screenshots/hall.webp) | ![Haunted mode: the hall draws itself as a wireframe before turning solid](docs/screenshots/hall-haunted-reveal.webp) |
| Index: the curved hall. Scroll or drag to walk round. | Haunted mode: the hall is redrawn as a wireframe, then turns solid. |
| ![A series hanging on the clothesline](docs/screenshots/clothesline.webp) | ![An artwork page in haunted mode, with a ghost peeking out](docs/screenshots/artwork-haunted.webp) |
| Series: prints on a swaying clothesline, with a SWAY slider. | Artwork page at night: watching eyes, and a ghost to catch. |
| ![The secret artwork, unlocked after catching all seven ghosts](docs/screenshots/secret.webp) | |
| `/secret` after catching all 7 ghosts: `SPIRITS 07 —— 07`. | |

## Quick start

```bash
npm install
npm run dev            # http://localhost:3000 — runs on the bundled seed, no backend needed
```

Demo flags (append to any URL):

| Flag | Effect |
|---|---|
| `?haunt=midnight` | 23:59:57 countdown, the lights flicker out, haunted mode begins |
| `?theme=haunted` / `?theme=light` | force a theme for this load |
| `?ghosts=now` | ghosts peek immediately and stay until caught |
| `?demo=unlock` | mark all 7 ghosts caught (then open `/secret`) |
| `?gate=0` | skip the preloader and sound gate |
| `?webgl=0` | force the 2D fallback grid |
| `?view=list` | LIST view on `/` and series pages |
| `/?focus=<artwork-slug>` | open the hall in front of a painting |

## Stack and why

| Area | Choice | Why |
|---|---|---|
| App | Next.js 16 App Router + TypeScript, React 19 | SSG for every public page, server actions for the admin, free Vercel deploy |
| 3D | three.js + react-three-fiber + drei + postprocessing | fastest way to build the hall, clothesline and reveal shader in React |
| State | zustand | shared by DOM overlays and R3F scenes without re-render storms |
| Styling | CSS Modules + design tokens (`src/styles/tokens.css`) | themes switch with one attribute; the token-guard hook keeps colours in one file |
| Data | `Repository` interface: static seed adapter **or** Supabase (Postgres, Storage, Auth, RLS) | the site works with zero setup (judges, tests, offline); Supabase lights up the admin |
| Sound | Tone.js, everything synthesized | no audio files to license or download; parameters follow input (creak pitch follows drag speed) |
| Tests | vitest + Testing Library + fast-check, Playwright (SwiftShader WebGL) | unit + property tests for all math, e2e for every flow |

Performance: 3D is lazy-loaded client-only, textures are 512px WebP, `dpr ≤ 1.5`, the frameloop idles when nothing
moves and stops when the tab is hidden, and every 3D view has a 2D fallback.

## Scripts

```bash
npm run lint | typecheck | test | build | start | e2e
npm run seed:art        # regenerate the placeholder artworks in public/seed (deterministic)
npm run seed:supabase   # upload seed content to Supabase (needs SUPABASE_SERVICE_ROLE_KEY)
```

`npm run e2e` expects a production build (`npm run build`); Playwright starts `next start` on port 3100.

## Supabase (optional, for the admin)

1. Create a free Supabase project.
2. Run `supabase/migrations/0001_init.sql` in the SQL editor (tables, RLS, `is_admin()`, `artworks` storage bucket).
3. Turn off public sign-ups (Authentication → Sign In / Providers → "Allow new users to sign up"), create a user under
   Authentication → Users, then
   `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`.
4. Copy `.env.example` to `.env.local` and fill `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   (preferred; older projects can use the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` instead), plus
   `SUPABASE_SERVICE_ROLE_KEY` for the seed script only.
5. `npm run seed:supabase`, then sign in at `/admin/login`. Once Supabase is configured the public site reads **only**
   from Supabase, so skipping this step leaves the gallery empty.

Without these variables the public site uses `seed/seed.json` and `/admin` explains how to wake it up.
Details: `supabase/README.md`.

## Deploy (Vercel, free)

1. Push the repo to GitHub and import it in Vercel (framework preset: Next.js, no settings needed).
2. Optional: add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`), and `NEXT_PUBLIC_SITE_URL`, in Project → Settings → Environment Variables.
   Never add the service role key to Vercel. For the public judge demo account also add `CRON_SECRET`
   (see `supabase/README.md`, step 6); `vercel.json` schedules the daily `/api/keepalive`.
3. Deploy. Every page is statically generated and revalidated every 60 s, so admin edits appear without a redeploy.

## How Kiro was used

Everything in this repository was built with Kiro. Every change went through specs, steering, hooks and
parallel sub-agents. All of it is checked in under [`.kiro/`](.kiro).

### Spec-driven development

The product is split into three specs, each with `requirements.md`, `design.md` and `tasks.md`:

| Spec | Scope | Size |
|---|---|---|
| [`gallery-core`](.kiro/specs/gallery-core) | data model, repository adapters, Supabase + RLS, pages, search, admin, deploy | 14 user stories, 75 EARS criteria, 14 tasks |
| [`immersive-scene`](.kiro/specs/immersive-scene) | preloader, sound gate, 3D shell + 2D fallback, reveal shader, hall, clothesline, sound engine | 12 stories, 73 criteria, 13 tasks |
| [`haunted-mode`](.kiro/specs/haunted-mode) | haunted theme, midnight switch, flashlight, 7 ghosts, eyes, blinking portraits, secret | 10 stories, 58 criteria, 12 tasks |

- **Requirements** use numbered EARS criteria (`WHEN … THE SYSTEM SHALL …`), so every behaviour has an ID such as
  `4.6`.
- **Design docs** have mermaid diagrams (8 across the three specs), a decision table with the reason for each choice,
  and a testing section.
- **Tasks** list `_Requirements: x.y_` and `Depends on:` for each item and are grouped into waves A–G
  ([`kiro-workflow.md`](.kiro/steering/kiro-workflow.md)). Tasks in one wave own disjoint files, so they can run at the
  same time.

How this compared with vibe coding: the spec was the contract between agents. A sub-agent building the ghosts only
needed `haunted-mode` requirements 4.x and `src/haunted/contracts.ts`, not the whole conversation. Requirement IDs also
made review mechanical: a task names the criteria it covers, and pure logic (hall layout, catenary rope, ghost flee
steering, midnight scheduler, theme resolution) has property tests with fast-check (29 files). The cost was up-front
time, which is why small fixes went through vibe coding instead.

### Vibe coding

Conversational sessions handled work that is easier to tune by feel than to specify:

- **Sound levels.** Kiro wrote [`scripts/probe-sound.mjs`](scripts/probe-sound.mjs), which taps every connection to the
  `AudioContext` output with an `AnalyserNode` and logs RMS levels through a scripted visit. The music and room beds
  measured about −43 dBFS, too quiet for laptop speakers, so they were raised by about 8 dB behind the limiter
  (`src/sound/engine.ts`).
- **Sound after reload.** A visitor who chose sound lost it after a reload, because the gate is skipped once entered.
  Kiro traced this to the browser's gesture requirement and added `resumeFromGesture`, which also resumes a context the
  OS suspended. Tests are in `SoundManager.test.ts`.
- **Supabase key formats.** New Supabase projects issue `sb_publishable_…` keys instead of JWT anon keys. Kiro made
  `src/lib/supabase/env.ts` accept both and updated the docs and tests.

### Steering

Seven files in [`.kiro/steering/`](.kiro/steering), using all three inclusion modes:

| File | Inclusion | What it keeps consistent |
|---|---|---|
| `product.md`, `tech.md`, `structure.md` | always | users, demo story, non-goals; stack and hard rules; file layout and contract files |
| `design-system.md` | fileMatch `src/**/*.tsx`, `src/**/*.css` | tokens only, type scale, layout measurements, motion |
| `three-performance.md` | fileMatch `src/scene/**` | no allocations in `useFrame`, `dpr ≤ 1.5`, idle frameloop, 2D fallback |
| `haunted-mode.md` | fileMatch `src/haunted/**`, `src/sound/**` | audio opt-in, effect budgets, storage keys, demo flags |
| `kiro-workflow.md` | manual (`#kiro-workflow`) | specs, waves, hooks, definition of done |

The biggest gain came from path-scoped steering. Rules about R3F frame budgets or the audio opt-in only load when Kiro
touches those folders, so the always-on context stays short and the specific rules are present when they matter. The
`tech.md` rules ("never import `tone` before the sound gate", "every 3D view has a 2D fallback") are short enough to be
followed on every edit.

### Agent hooks

Five hooks in [`.kiro/hooks/haunted-gallery.json`](.kiro/hooks/haunted-gallery.json). Command hooks call
dependency-free Node scripts in [`scripts/hooks/`](scripts/hooks) that read the hook event from STDIN, so the same checks
also run from a terminal.

| Hook | Trigger | Action | Why |
|---|---|---|---|
| `lint-on-save` | file save `\.(ts\|tsx\|mjs)$` | `eslint --fix` on the saved file; remaining problems go back to the agent | parallel agents never leave lint debt for each other |
| `token-guard` | file save in `src/` | flags raw hex/rgb colours outside `src/styles/tokens.css` | the haunted theme is a token swap, so one stray colour breaks it. The guard has its own tests (`token-guard.test.mts`) |
| `motion-and-sound-review` | file save in `src/scene`, `src/haunted`, `src/sound` | agent prompt: re-check reduced motion, sound opt-in, no allocations in `useFrame`, tokens | these rules are easy to break and hard to see in a diff |
| `test-after-task` | spec task completed | `vitest run` | a task is not done until the suite is green |
| `typecheck-on-stop` | agent stop | `tsc --noEmit` | catches cross-agent breakage at the end of every turn |

`typecheck-on-stop` paid off during the final day. Two sessions edited the admin and gallery code at the same time, and
the hook reported a prop added on one side before the other (`nextSortOrders`) and a duplicated import (`pad2`) before
either reached a commit.

### Parallel sub-agents

Waves of tasks were executed by separate sub-agents at the same time. Three things kept them from colliding:

- **Contract files** define module boundaries and may only change additively: `src/lib/data/types.ts`,
  `src/lib/data/schemas.ts`, `src/lib/theme.ts`, `src/sound/types.ts`, `src/haunted/contracts.ts`,
  `src/components/ui/primitives.tsx`, `src/styles/tokens.css` (listed in `structure.md`).
- **[`docs/AGENT_BRIEF.md`](docs/AGENT_BRIEF.md)** gives every sub-agent the same ground rules: own files only, no
  `npm install`, no builds or Playwright during a wave, run only your own tests.
- **Hooks** run the same checks for every agent, so quality does not depend on which agent wrote the code.

### MCP

Not used in this project.

## Demo video shot list (~2 min)

1. `/` — the ASCII preloader glitches, choose **ENTER WITH SOUND**.
2. The hall draws itself as white wireframe, the lattice counts up, everything turns solid; scroll round.
3. Click a painting (camera flies closer), click again → artwork page, *Read more +*.
4. Back to the series: drag the clothesline (creak), move SWAY, switch to LIST.
5. Ctrl K → "crew" → another series.
6. `/?haunt=midnight` — countdown, the lights flicker out, flashlight on the paintings, eyes in the corners, a portrait blinks.
7. A ghost peeks and flees; catch ghosts in the hall, on the line and on 2D pages → `SPIRITS 07 —— 07`.
8. `/secret` — the last spirit reveals itself.
9. `/admin` — upload a new work and see it hang in the hall.

## Credits

Fonts: Bebas Neue, Newsreader, IBM Plex Mono (SIL OFL). Placeholder art and ghosts are generated by
`scripts/generate-seed-art.ts`.

## License

[MIT](LICENSE)
