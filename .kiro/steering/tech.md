---
inclusion: always
---

# Tech stack — Haunted Gallery

Chosen for: fast to build, free deploy (Vercel Hobby + Supabase free tier), strong demo video, good laptop performance.

| Area | Choice | Notes |
|---|---|---|
| App | Next.js 16.5 App Router, React 19.3, TypeScript strict | Turbopack is the default bundler. `params`/`searchParams`/`cookies()` are **async**. `middleware.ts` is now **`proxy.ts`**. Version-matched docs: `node_modules/next/dist/docs/`. |
| 3D | three 0.187, @react-three/fiber 9, @react-three/drei 10, @react-three/postprocessing 3 | Client-only, loaded with `next/dynamic({ ssr: false })`. |
| State | zustand 5 | Stores in `src/stores/`. DOM overlays and R3F scenes share state through them. |
| Styling | CSS Modules + CSS custom properties in `src/styles/tokens.css` | Themes switch with `<html data-theme="light|haunted">`. No CSS framework. |
| Fonts | `next/font/google`: Bebas Neue (display), Newsreader (serif), IBM Plex Mono (mono) | OFL. Free and open-licensed. |
| Data | `Repository` interface (`src/lib/data/types.ts`) with a static adapter (seed JSON) and a Supabase adapter | Supabase is used only when `NEXT_PUBLIC_SUPABASE_URL` + a public key are set: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (preferred) or the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` (read through `src/lib/supabase/env.ts`). Then the public site reads only from Supabase (`npm run seed:supabase` fills it). The site must always run without them. |
| Admin | Supabase Auth + Postgres + Storage, server actions validated with zod 4 | RLS: public read, `admins` allowlist write. |
| Sound | Tone.js 15, fully synthesized patches | Lazily imported after opt-in only. API in `src/sound/types.ts`. |
| Search | cmdk | Ctrl/⌘ K palette. |
| Tests | vitest 5 + jsdom + Testing Library, fast-check (property tests), Playwright (e2e, SwiftShader WebGL) | `npm test`, `npm run e2e`. |

## Rules

- Do not add dependencies without a reason recorded in the relevant spec `design.md`.
- Never create an `AudioContext` (or import `tone`) before the user opts in through the sound gate.
- Every 3D experience has a 2D fallback through `WebGLBoundary` and honours `prefers-reduced-motion`.
- Secrets (service role key) only in env vars and only in `scripts/`; never in client code or logs.
- Validate all admin input with the zod schemas in `src/lib/data/schemas.ts` on the server.

## Commands

```
npm run dev | build | start | lint | typecheck | test | e2e | seed:art | seed:supabase
```
