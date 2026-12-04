# Design — gallery-core

## Overview

Next.js 16.5 App Router site with two data adapters behind one `Repository` interface. Public pages are server
components that fetch through `getRepository()` and hand plain data to client experiences (3D hall, clothesline,
palette). The admin is a separate route group with its own layout, Supabase Auth and zod-validated server actions.
Without Supabase env vars everything runs from `seed/seed.json`, so local dev, tests, CI and the demo never depend on a
network service.

## Architecture

### Components

```mermaid
flowchart TD
  subgraph Browser
    Header[Header: nav, search pill, MuteToggle, ThemeToggle]
    Palette[SearchPalette cmdk]
    Pages["(site) pages"]
    Exp["HallExperience / ClotheslineExperience<br/>next/dynamic ssr:false"]
    Grid[ArtworkGrid 2D fallback]
    AdminUI[Admin forms + client WebP resize]
    Stores[(zustand: theme, scene, ghosts)]
  end
  subgraph Server["Next.js server / Vercel functions"]
    RSC[Server components]
    API["/api/search-index"]
    Actions[Admin server actions + zod]
    Proxy[src/proxy.ts session refresh + /admin guard]
    Repo{{getRepository}}
    Static[static adapter<br/>seed/seed.json]
    Supa[Supabase adapter]
  end
  subgraph Supabase[Supabase free tier]
    PG[(Postgres + RLS)]
    ST[(Storage bucket artworks)]
    Auth[Auth]
  end
  Pages --> RSC --> Repo
  API --> Repo
  Repo -->|env vars missing| Static
  Repo -->|env vars set| Supa --> PG
  Pages --> Exp
  Pages --> Grid
  Exp -. WebGLBoundary fallback .-> Grid
  Header --> Palette -->|fetch once| API
  Header --> Stores
  Exp --> Stores
  AdminUI --> Actions --> PG
  AdminUI -->|browser upload, admin session, storage RLS| ST
  Actions -->|cleanup of replaced/deleted objects| ST
  Proxy --> Auth
  Actions --> Auth
```

### Route map

| Route | Kind | Data | Notes |
|---|---|---|---|
| `/` | RSC + client hall | `listSeries()` | `?view=list` renders `SeriesList` server-side |
| `/gallery` | RSC | `listSeries()` | rows + `ArtworkGrid` per series |
| `/series/[slug]` | RSC + client clothesline | `getSeries()` | `generateStaticParams`, `notFound()` |
| `/artwork/[slug]` | RSC | `getArtwork()` | `ArtworkDetail`, `ReadMore`, `RevealImage` |
| `/artists` | RSC | `listArtists()` | anchors by author slug |
| `/info` | RSC | — | static copy |
| `/secret` | RSC + client gate | `getSecretArtwork()` | see `haunted-mode` |
| `/api/search-index` | Route handler | all of the above | `SearchEntry[]`, `revalidate = 60` |
| `/admin`, `/admin/login`, `/admin/series/*`, `/admin/artworks/*` | RSC + server actions | Supabase server client | own layout, no gate/3D |

`params` and `searchParams` are awaited (`const { slug } = await params`). The view toggle lives in the URL
(`?view=list`) so it is shareable and the server can render the list without JS.

### Admin upload sequence

The browser uploads the images itself with the admin's cookie session (storage RLS allows writes to the `artworks`
bucket only when `is_admin()`), so image bytes never pass through a server action or Vercel's request-body limit.
The server action receives URLs and dimensions only, re-checks the session, validates and writes the row.

```mermaid
sequenceDiagram
  actor A as Admin
  participant F as ArtworkForm (client)
  participant W as resizeToWebp (canvas)
  participant St as Storage artworks (RLS)
  participant SA as saveArtwork (server action)
  participant Au as Supabase Auth
  participant DB as Postgres (RLS)
  A->>F: pick image (+ optional blink)
  F->>W: createImageBitmap(file)
  W-->>F: detail.webp 2048px, thumb.webp 512px (+ blink 512px)
  F->>F: check MIME, decode ok, total ≤ 4 MB
  A->>F: submit
  F->>St: upload <series-slug>/<slug>-<ts>.webp, -thumb.webp, -blink.webp (browser client, admin session)
  alt an upload fails
    F->>St: remove objects already uploaded in this submit
    F-->>A: error message
  else uploaded
    F->>SA: FormData(fields, imageUrl, thumbUrl, blinkUrl, width, height)
    SA->>Au: getUser() from cookies
    SA->>DB: select is_admin()
    SA->>SA: parseArtworkForm (artworkInputSchema, URLs must be in the bucket or already on the row)
    alt session expired / not admin / invalid / DB error
      SA-->>F: { ok:false, message, fieldErrors? }
      F->>St: remove objects uploaded in this submit
    else valid
      SA->>DB: insert/update artworks row (urls, width, height)
      SA->>St: remove replaced objects (edit only, after the row update)
      SA->>SA: revalidatePath(public routes + /admin)
      SA-->>F: redirect /admin/artworks?series=<id>&saved=<slug>
    end
  end
```

The client rolls back only on a failed upload or an explicit `{ ok:false }` from the action (validation or database
failure). If the call to the action fails in transit, the row may already be saved, so the objects are left in place.

## Data model

```sql
create table public.series (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text not null check (char_length(title) between 1 and 120),
  overline    text not null default '',
  year        int  not null,
  description text not null default '',
  sort_order  int  not null default 0 check (sort_order >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.artworks (
  id          uuid primary key default gen_random_uuid(),
  series_id   uuid not null references public.series(id) on delete cascade,
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text not null check (char_length(title) between 1 and 120),
  description text not null default '',
  author      text not null,
  year        int  not null,
  tags        text[] not null default '{}',
  image_url   text not null,
  thumb_url   text not null,
  blink_url   text,
  width       int  not null check (width > 0),
  height      int  not null check (height > 0),
  sort_order  int  not null default 0 check (sort_order >= 0),
  is_secret   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index artworks_series_sort on public.artworks (series_id, sort_order);

create table public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create function public.is_admin() returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
```

RLS (all three tables enabled):

| Table | select | insert / update / delete |
|---|---|---|
| `series` | `anon, authenticated` using `true` | `authenticated` with `is_admin()` |
| `artworks` | `anon, authenticated` using `true` | `authenticated` with `is_admin()` |
| `admins` | `authenticated` using `user_id = auth.uid()` | none (managed in SQL editor) |

Storage: bucket `artworks` (`public = true`, so public URLs need no signed links). Policies on `storage.objects`:
insert/update/delete for `authenticated` where `bucket_id = 'artworks' and public.is_admin()`. Object keys
(`artworkObjectKeys` in `src/lib/admin/storage.ts`): `<series-slug>/<slug>-<timestamp>.webp` (2048px),
`-thumb.webp` (512px), `-blink.webp`; seed images live under `seed/`.

Mapping: `image_url → imageUrl`, `thumb_url → thumbUrl`, `blink_url → blinkUrl`, `sort_order → sortOrder`,
`is_secret → isSecret`, `series_id → seriesId`. Rows pass through `artworkSchema` / `seriesSchema` before use.

## Key decisions

| Decision | Rationale |
|---|---|
| Next.js 16 App Router + React 19 + TS strict | Server components give fast first paint for 2D content; server actions remove a separate API for admin; first-class Vercel deploy. |
| Vercel Hobby + Supabase free tier | Both free; Supabase covers Auth, Postgres, Storage and RLS in one service. |
| `Repository` interface with static and Supabase adapters, chosen by env vars | The site must never depend on a live backend: judges, CI and offline dev get the seed. Both adapters share sort/filter helpers so behaviour is identical. |
| CSS Modules + tokens, no CSS framework | The design is a small set of exact measurements; tokens make the haunted theme a variable swap. |
| cmdk for the palette | Accessible combobox semantics and fuzzy filtering in ~10 KB; no index server needed for a few hundred entries. |
| Search index served by a cached route handler, fetched on first open | Keeps the index out of every page payload; works with both adapters. |
| View state in `?view=list` | Shareable, server-renderable, back button works. |
| Client-side WebP resize (2048 + 512) before upload | Free tier storage/bandwidth stay small; no server image processing (sharp stays a dev/script dependency); 512px thumbs double as 3D textures. |
| Browser uploads straight to Storage with the admin session; the server action validates and writes the row (client caps the encoded payload at 4 MB) | Image bytes skip the server action and Vercel's 4.5 MB request-body limit. Storage RLS (`is_admin()`) guards the upload; the action re-checks the session, validates with zod and accepts only bucket URLs. The client removes its uploads when the action reports a validation or database failure. |
| Pre-sized images rendered with `<img>`/`next/image unoptimized` | Avoids Vercel image-optimisation quota; sizes are already right. |
| RLS public read of all rows, secret filtering in adapters | The secret work is an easter egg, not confidential data (see `haunted-mode` design); keeps `getSecretArtwork()` working with the anon key. |
| `proxy.ts` only refreshes the session (`getClaims()`, verified locally against the asymmetric signing keys) and redirects page requests; server-action POSTs pass through; server code re-checks with `getUser()` + `is_admin()` | Proxy is an optimisation, RLS and action checks are the security boundary. Letting actions through means an expired session returns a message to the form instead of a redirect that discards the input. |

No dependencies beyond those already in `package.json` are required by this spec.

## Error handling

- Seed invalid → static adapter throws with the zod issue path at build time.
- Supabase read failure → adapter throws a typed `RepositoryError`; route `error.tsx` shows a minimal "The gallery is
  resting. Try again." with a retry button; the header still renders.
- Unknown or secret slug → `notFound()`; `not-found.tsx` in the site style.
- Admin action result type `{ ok: true } | { ok: false; message: string; fieldErrors?: Record<string, string[]> }`.
  Postgres `23505` (unique) maps to "Slug already in use". Other errors map to a generic message; details go to
  `console.error` on the server without tokens.
- Upload rollback (client): keys uploaded in the submit are tracked and removed if a later upload fails or the action
  returns `{ ok:false }`.
- Expired session during a save: the action returns "Your session expired. Sign in again in another tab, then save."
  and the form keeps its input.
- Successful save/delete redirects to the list with `?saved=<slug>` or `?deleted=series|artwork`; the list re-validates
  the value (slug characters, at most 80) and shows a `role="status"` line (`FlashNotice`).
- Secret work: `saveArtwork` rejects a second secret work with a field error on `isSecret`.
- Search fetch failure → palette shows "Search is unavailable" and retries on next open.

## Testing strategy

Unit (vitest, jsdom):
- static adapter: ordering, secret exclusion, null on miss, `listArtists` grouping (`static.test.ts`).
- Supabase adapter row mapping with a fake client (`supabase.test.ts`).
- `isSupabaseConfigured` and adapter switch (`repository.test.ts`).
- `buildSearchIndex` (`src/lib/data/search.test.ts`), `parseTags`, `slugify` (`schemas.test.ts`).
- `fitWithin(w, h, max)` resize math and the size guard (`src/app/admin/resize.test.ts`).
- Components: `ReadMore` toggles `aria-expanded`; `Header` marks `aria-current`; `SearchPalette` opens on Ctrl K and
  closes on Escape; admin forms show field errors.

Property-based (fast-check):
- For any generated seed, `listSeries` output is sorted by `(sortOrder, title)` and contains no secret work.
- For any generated seed, the search index contains no entry whose href points to a secret work.
- `slugify(x)` always matches `slugSchema` or is empty; `slugify(slugify(x)) === slugify(x)`.
- `parseTags` output is lowercase, trimmed, unique, ≤ 12 items.
- `fitWithin(w, h, max)` never upscales, keeps aspect ratio within 1px and the long edge equals `min(max, long edge)`.

E2E (Playwright, static mode, SwiftShader WebGL):
- Header nav reaches every page; `aria-current` follows the route.
- Ctrl K opens search, typing a seed title and Enter navigates to it.
- GALLERY/LIST toggle on `/` and `/series/<slug>` updates `?view=list` and shows rows.
- Artwork page shows series title, artwork title, author, year, tags; `Read more +` expands.
- `/artwork/the-last-spirit` returns 404; `/admin` shows the static-mode notice.
