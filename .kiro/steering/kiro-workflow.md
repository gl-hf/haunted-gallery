---
inclusion: manual
---

# Kiro workflow for Haunted Gallery

Include with `#kiro-workflow` when planning work, splitting tasks between agents or adding hooks.

## Specs

Three feature specs in `.kiro/specs/`, each with `requirements.md` (user stories + numbered EARS criteria),
`design.md` (architecture, diagrams, decisions, testing) and `tasks.md` (checkbox tasks):

| Spec | Scope |
|---|---|
| `gallery-core` | data model, repository adapters, Supabase + RLS, site shell, pages, search, admin, deploy |
| `immersive-scene` | preloader, sound gate, scene shell + fallback, reveal, hall, clothesline, SoundManager, transitions, performance |
| `haunted-mode` | haunted theme, midnight switch, flashlight, ghosts, eyes, blinking portraits, haunted sound, secret |
| `scene-backdrops` | scene picker, backdrop runtime, Mountains / Meadow / Open space, day/night, wall tint, scene sound, sound bug fix |

Rules:
- Every task lists `_Requirements: x.y_` and `Depends on:`. Do not start a task before its dependencies are done.
- Requirement changes go into `requirements.md` first, then `design.md`, then `tasks.md`. Code follows the spec, not the
  other way round.
- Mark a task `- [x]` only after its tests, lint and typecheck pass.
- New dependencies need a reason in the relevant `design.md` (see `tech.md`).

## Steering

| File | Inclusion | Purpose |
|---|---|---|
| `product.md` | always | purpose, users, features, demo story, non-goals |
| `tech.md` | always | stack, rules, commands |
| `structure.md` | always | file layout and conventions |
| `design-system.md` | `src/**/*.tsx`, `src/**/*.css` | tokens, type, layout, motion |
| `three-performance.md` | `src/scene/**` | R3F performance rules |
| `haunted-mode.md` | `src/haunted/**`, `src/sound/**` | audio opt-in, effects, budgets, storage keys, demo flags |
| `backdrops.md` | `src/backdrop/**`, `scripts/backdrops/**` | painted style, tiling, depth factors, budgets, harness, night grading |
| `kiro-workflow.md` | manual | this file |

## Task waves

Tasks in one wave own disjoint files and run in parallel (one agent per task). Contract files are changed only
additively and any change is reported to the other agents.

| Wave | Content |
|---|---|
| A | docs + setup: steering, specs, project scaffold, contract files, stubs |
| B | design tokens, fonts/root layout, seed content + art, static repository |
| C | public pages + site shell, Supabase schema/adapter, scene shell (canvas, boundary, preloader, gate), SoundManager |
| D | search, admin (auth, series, artworks + upload), hall layout + experience |
| E | reveal shader + lattice, clothesline physics + experience, page transitions |
| F | haunted: midnight, ghosts, HauntedScene, HauntedOverlay, eyes, blink, haunted sound, secret page |
| G | performance and reduced-motion passes, e2e suites, deploy |

Agent ground rules for parallel waves are in `docs/AGENT_BRIEF.md` (no `npm install`, no `next build`/`dev` or Playwright
during parallel work, only run your own tests).

## Hooks

All hooks are defined in `.kiro/hooks/haunted-gallery.json` (schema `v1`). Command hooks call dependency-free Node scripts in
`scripts/hooks/` that read the hook event from STDIN, so they also run from a terminal and in CI.

| Hook | Trigger | Action |
|---|---|---|
| `lint-on-save` | PostFileSave `\.(ts|tsx|mjs)$` | `node scripts/hooks/lint-file.mjs` → `eslint --fix` on the saved file, problems go back to the agent |
| `token-guard` | PostFileSave `src/**/*.{tsx,ts,css}` | `node scripts/hooks/token-guard.mjs` → flags raw hex/rgb outside `tokens.css` |
| `motion-and-sound-review` | PostFileSave `src/(scene|haunted|sound)/` | agent prompt: re-check reduced motion, sound opt-in, frame budgets, tokens |
| `test-after-task` | PostTaskExec | `node scripts/hooks/run-checks.mjs test` (vitest) |
| `typecheck-on-stop` | Stop | `node scripts/hooks/run-checks.mjs typecheck` (`tsc --noEmit`) |

- From a terminal: `node scripts/hooks/token-guard.mjs --all`, `node scripts/hooks/lint-file.mjs src/lib/theme.ts`,
  `node scripts/hooks/run-checks.mjs test|typecheck|tokens`.
- A hook script exits non-zero with one line per finding; fix the finding instead of disabling the hook.
- Legitimate raw colours (token fallbacks) carry a `// token-guard-ignore` comment.
## Definition of done (per task)

`npx vitest run <task tests>`, `npx eslint <task files>`, `npx tsc --noEmit` clean for owned files; after a wave:
`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`, then a git commit per finished task.
