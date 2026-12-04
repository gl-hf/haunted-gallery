# Tasks — gallery-core

Waves (see `.kiro/steering/kiro-workflow.md`): tasks in the same wave touch disjoint files and run in parallel.

- [x] 1. Project setup and contracts (Wave A)
  - Next 16.5 app, TS strict, ESLint, vitest + jsdom + fast-check, Playwright with SwiftShader.
  - Contract files: `src/lib/data/types.ts`, `schemas.ts`, `repository.ts`, `src/lib/supabase/{env,server,client}.ts`,
    `src/components/ui/primitives.tsx`, `src/styles/tokens.css`; module stubs with stable export names.
  - Steering (`tech.md`, `structure.md`, `design-system.md`) and the three specs.
  - _Requirements: 1.1, 3.8, 14.5_
  - Depends on: —

- [x] 2. Design tokens, fonts and root layout (Wave B)
  - `src/styles/tokens.css` light + haunted values; `src/app/layout.tsx` with Bebas Neue, Newsreader, IBM Plex Mono via
    `next/font/google` and the inline `themeBootScript`.
  - _Requirements: 3.7, 3.8_
  - Depends on: 1

- [x] 3. Seed content and art generator (Wave B)
  - `seed/seed.json` (3 series, placeholder works, `the-last-spirit` secret) and `scripts/generate-seed-art.ts`
    (sharp → `public/seed/<slug>.webp`, `-thumb.webp`, `-blink.webp`; original ghost drawings).
  - _Requirements: 1.4, 1.8_
  - Depends on: 1

- [x] 4. Static repository (Wave B)
  - `src/lib/data/static.ts`: parse with `seedSchema`, shared sort/filter helpers, `listArtists` grouping.
  - Unit + property tests (ordering, secret exclusion, null on miss).
  - _Requirements: 1.2, 1.3, 1.5, 1.6, 1.7_
  - Depends on: 1, 3

- [x] 5. Supabase schema, RLS and storage (Wave C)
  - `supabase/migrations/*_init.sql`: tables, index, `is_admin()`, RLS policies, `artworks` bucket + object policies.
  - _Requirements: 2.3, 2.4, 2.5, 14.3_
  - Depends on: 1

- [x] 6. Supabase adapter and seeding script (Wave C)
  - `src/lib/data/supabase.ts` with row mapping + zod validation, `RepositoryError`.
  - `scripts/seed-supabase.ts` idempotent upsert by slug using `SUPABASE_SERVICE_ROLE_KEY` (scripts only).
  - _Requirements: 2.1, 2.2, 2.6, 2.7, 2.8_
  - Depends on: 4, 5

- [x] 7. Site shell (Wave C)
  - `src/app/(site)/layout.tsx`, `src/components/site/{Header,Footer,ThemeToggle,MuteToggle}.tsx`, skip link,
    `error.tsx`, `not-found.tsx`.
  - Mounts `EntryGate`, `HauntedOverlay`, `SoundBridge`, `SearchPalette` once.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.9_
  - Depends on: 2

- [x] 8. Public pages and 2D components (Wave C)
  - `src/components/gallery/{ArtworkGrid,SeriesList,ReadMore,ArtworkDetail}.tsx`.
  - Pages: `/`, `/gallery`, `/series/[slug]`, `/artwork/[slug]`, `/artists`, `/info`; `?view=list`; metadata;
    `generateStaticParams`; `notFound()` for unknown and secret slugs.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 6.1, 6.2, 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.1, 10.1_
  - Depends on: 4, 7

- [x] 9. Search (Wave D)
  - `src/lib/data/search.ts` (`buildSearchIndex`) + tests; `src/app/api/search-index/route.ts`;
    `src/components/site/SearchPalette.tsx` (cmdk, Ctrl/⌘ K, lazy fetch, empty state).
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_
  - Depends on: 4, 7

- [x] 10. Admin auth and guard (Wave D)
  - `src/proxy.ts` (session refresh, `/admin/*` redirect), `src/app/admin/layout.tsx`, `/admin/login`, sign-out
    action, not-admin and static-mode states.
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_
  - Depends on: 5, 6

- [x] 11. Admin series CRUD (Wave D)
  - List, create, edit, delete with confirmation; server actions validated with `seriesInputSchema`; unique-slug error;
    `revalidatePath`.
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 13.9_
  - Depends on: 10

- [x] 12. Admin artwork CRUD with client-side WebP upload (Wave D)
  - `resize.ts` (`fitWithin`, `resizeToWebp` 2048/512, 4 MB guard) + property tests; artwork form with tags, sort
    order, secret flag, optional blink image; `saveArtwork`/`deleteArtwork` actions with rollback and replaced-object cleanup.
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9_
  - Depends on: 10, 11

- [x] 13. E2E coverage for gallery-core (Wave G)
  - `e2e/navigation.spec.ts`, `e2e/search.spec.ts`, `e2e/artwork.spec.ts`, `e2e/admin-static.spec.ts`.
  - _Requirements: 3.2, 4.1, 4.4, 5.2, 7.2, 8.2, 8.3, 8.5, 11.4_
  - Depends on: 8, 9, 10

- [x] 14. Deploy (Wave G)
  - Vercel project (no env vars = static mode), optional Supabase env vars, `README.md` deploy + first-admin SQL
    (`insert into admins(user_id) select id from auth.users where email = '…'`); full lint/typecheck/test/build pass.
  - _Requirements: 14.1, 14.2, 14.4, 14.5_
  - Depends on: 12, 13
