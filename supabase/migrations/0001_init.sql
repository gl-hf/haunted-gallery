-- Haunted Gallery: schema, row-level security and storage policies.
-- Run once in the Supabase SQL editor (or `supabase db push`). Safe to re-run.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.series (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title       text not null check (char_length(title) between 1 and 120),
  overline    text not null default '' check (char_length(overline) <= 80),
  year        integer not null check (year between 1900 and 2100),
  description text not null default '' check (char_length(description) <= 4000),
  sort_order  integer not null default 0 check (sort_order >= 0),
  created_at  timestamptz not null default now()
);

create table if not exists public.artworks (
  id          uuid primary key default gen_random_uuid(),
  series_id   uuid not null references public.series (id) on delete cascade,
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title       text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 8000),
  author      text not null check (char_length(author) between 1 and 120),
  year        integer not null check (year between 1900 and 2100),
  tags        text[] not null default '{}' check (cardinality(tags) <= 12),
  image_url   text not null,
  thumb_url   text not null,
  blink_url   text,
  width       integer not null check (width > 0),
  height      integer not null check (height > 0),
  sort_order  integer not null default 0 check (sort_order >= 0),
  is_secret   boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Allowlist of users who may write. Rows are added by hand in the SQL editor.
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists series_sort_idx on public.series (sort_order);
create index if not exists artworks_series_sort_idx on public.artworks (series_id, sort_order);
create index if not exists artworks_secret_idx on public.artworks (is_secret) where is_secret;
create index if not exists artworks_author_idx on public.artworks (author);

-- ---------------------------------------------------------------------------
-- Helper: is the current user an admin?
-- security definer so policies can read `admins` regardless of its own RLS;
-- search_path pinned to avoid hijacking.
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.series   enable row level security;
alter table public.artworks enable row level security;
alter table public.admins   enable row level security;

-- series: anyone reads, admins write.
drop policy if exists "series: public read"  on public.series;
drop policy if exists "series: admin insert" on public.series;
drop policy if exists "series: admin update" on public.series;
drop policy if exists "series: admin delete" on public.series;
create policy "series: public read"  on public.series for select using (true);
create policy "series: admin insert" on public.series for insert to authenticated with check (public.is_admin());
create policy "series: admin update" on public.series for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "series: admin delete" on public.series for delete to authenticated using (public.is_admin());

-- artworks: anyone reads (the secret work is an easter egg, not confidential), admins write.
drop policy if exists "artworks: public read"  on public.artworks;
drop policy if exists "artworks: admin insert" on public.artworks;
drop policy if exists "artworks: admin update" on public.artworks;
drop policy if exists "artworks: admin delete" on public.artworks;
create policy "artworks: public read"  on public.artworks for select using (true);
create policy "artworks: admin insert" on public.artworks for insert to authenticated with check (public.is_admin());
create policy "artworks: admin update" on public.artworks for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "artworks: admin delete" on public.artworks for delete to authenticated using (public.is_admin());

-- admins: a signed-in user can only see their own row (lets the admin UI check access). No client writes.
drop policy if exists "admins: read own row" on public.admins;
create policy "admins: read own row" on public.admins for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Storage: public bucket `artworks`
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('artworks', 'artworks', true, 10485760, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "artworks bucket: public read"  on storage.objects;
drop policy if exists "artworks bucket: admin insert" on storage.objects;
drop policy if exists "artworks bucket: admin update" on storage.objects;
drop policy if exists "artworks bucket: admin delete" on storage.objects;
create policy "artworks bucket: public read"  on storage.objects for select using (bucket_id = 'artworks');
create policy "artworks bucket: admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'artworks' and public.is_admin());
create policy "artworks bucket: admin update" on storage.objects for update to authenticated using (bucket_id = 'artworks' and public.is_admin()) with check (bucket_id = 'artworks' and public.is_admin());
create policy "artworks bucket: admin delete" on storage.objects for delete to authenticated using (bucket_id = 'artworks' and public.is_admin());
