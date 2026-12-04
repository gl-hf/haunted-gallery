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
3. Create a user under Authentication → Users, then `insert into admins(user_id) values ('<user uuid>');`.
4. Copy `.env.example` to `.env.local` and fill `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (and `SUPABASE_SERVICE_ROLE_KEY` for the seed script only).
5. `npm run seed:supabase`, then sign in at `/admin/login`.

Without these variables the public site uses `seed/seed.json` and `/admin` explains how to wake it up.
Details: `supabase/README.md`.

## Deploy (Vercel, free)

1. Push the repo to GitHub and import it in Vercel (framework preset: Next.js, no settings needed).
2. Optional: add the two `NEXT_PUBLIC_SUPABASE_*` variables (and `NEXT_PUBLIC_SITE_URL`) in Project → Settings →
   Environment Variables. Never add the service role key to Vercel.
3. Deploy. Every page is statically generated and revalidated every 60 s, so admin edits appear without a redeploy.

## How Kiro was used

- **Specs** — `.kiro/specs/gallery-core`, `immersive-scene`, `haunted-mode`: EARS requirements, design docs with
  diagrams and decisions, and dependency-annotated task lists.
- **Steering** — `.kiro/steering/`: `product`, `tech`, `structure` (always), `design-system` (on `.tsx/.css`),
  `three-performance` (on `src/scene/**`), `haunted-mode` (on `src/haunted/**`, `src/sound/**`), `kiro-workflow` (manual).
- **Hooks** — `.kiro/hooks/haunted-gallery.json`: `lint-on-save`, `token-guard`, `motion-and-sound-review` (agent prompt),
  `test-after-task`, `typecheck-on-stop`. Commands are plain Node scripts in `scripts/hooks/`.
- **Parallel waves** — tasks were grouped into waves of independent work owned by separate sub-agents, coordinated through
  contract files (types, schemas, tokens, sound API, haunted contracts) and `docs/AGENT_BRIEF.md`.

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
