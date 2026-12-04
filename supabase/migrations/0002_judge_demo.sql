-- Haunted Gallery: public judge demo account.
-- Run once in the Supabase SQL editor after 0001_init.sql. Safe to re-run.
--
-- * admins.role: 'owner' (full rights) or 'demo' (shared judge account).
-- * series/artworks.is_seed: rows of the original exhibition. A demo admin cannot insert, update or delete them,
--   cannot create secret works, and cannot overwrite or delete storage objects under `seed/`.
-- * private.* holds a snapshot of the seed rows and the keepalive secret hash. The `private` schema is not exposed
--   through the API.
-- * public.keepalive(secret): called once a day by the Vercel cron (/api/keepalive). Checks the secret, does a light
--   select and re-inserts seed rows that were deleted.
-- * public.demo_setup(...): service_role only; used by `npm run setup:judge`.
-- * A trigger on auth.users keeps the demo account's email and password fixed, so a judge cannot lock the others out.

create extension if not exists pgcrypto;  -- digest() for the keepalive secret (Supabase keeps it in extensions)

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Roles and seed flags
-- ---------------------------------------------------------------------------

alter table public.admins add column if not exists role text not null default 'owner';
do $$ begin
  alter table public.admins add constraint admins_role_check check (role in ('owner', 'demo'));
exception when duplicate_object then null; end $$;

alter table public.series   add column if not exists is_seed boolean not null default false;
alter table public.artworks add column if not exists is_seed boolean not null default false;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role = 'owner');
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Write policies: owners as before; demo admins only on non-seed rows (and no secret works)
-- ---------------------------------------------------------------------------

drop policy if exists "series: admin insert" on public.series;
drop policy if exists "series: admin update" on public.series;
drop policy if exists "series: admin delete" on public.series;
create policy "series: admin insert" on public.series for insert to authenticated
  with check (public.is_owner() or (public.is_admin() and not is_seed));
create policy "series: admin update" on public.series for update to authenticated
  using (public.is_owner() or (public.is_admin() and not is_seed))
  with check (public.is_owner() or (public.is_admin() and not is_seed));
create policy "series: admin delete" on public.series for delete to authenticated
  using (public.is_owner() or (public.is_admin() and not is_seed));

drop policy if exists "artworks: admin insert" on public.artworks;
drop policy if exists "artworks: admin update" on public.artworks;
drop policy if exists "artworks: admin delete" on public.artworks;
create policy "artworks: admin insert" on public.artworks for insert to authenticated
  with check (public.is_owner() or (public.is_admin() and not is_seed and not is_secret));
create policy "artworks: admin update" on public.artworks for update to authenticated
  using (public.is_owner() or (public.is_admin() and not is_seed))
  with check (public.is_owner() or (public.is_admin() and not is_seed and not is_secret));
create policy "artworks: admin delete" on public.artworks for delete to authenticated
  using (public.is_owner() or (public.is_admin() and not is_seed));

-- Storage: demo admins may upload new objects, but not overwrite or delete the seed images.
drop policy if exists "artworks bucket: admin update" on storage.objects;
drop policy if exists "artworks bucket: admin delete" on storage.objects;
create policy "artworks bucket: admin update" on storage.objects for update to authenticated
  using (bucket_id = 'artworks' and (public.is_owner() or (public.is_admin() and name not like 'seed/%')))
  with check (bucket_id = 'artworks' and (public.is_owner() or (public.is_admin() and name not like 'seed/%')));
create policy "artworks bucket: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'artworks' and (public.is_owner() or (public.is_admin() and name not like 'seed/%')));

-- ---------------------------------------------------------------------------
-- Private settings and seed snapshot
-- ---------------------------------------------------------------------------

create table if not exists private.settings (
  key   text primary key,
  value text not null
);

create table if not exists private.seed_series (like public.series including defaults);
create table if not exists private.seed_artworks (like public.artworks including defaults);
alter table private.seed_series   drop constraint if exists seed_series_pkey;
alter table private.seed_artworks drop constraint if exists seed_artworks_pkey;
alter table private.seed_series   add constraint seed_series_pkey primary key (id);
alter table private.seed_artworks add constraint seed_artworks_pkey primary key (id);

-- ---------------------------------------------------------------------------
-- Demo account: email and password stay as configured by `npm run setup:judge`
-- ---------------------------------------------------------------------------

create or replace function private.pin_demo_account()
returns trigger
language plpgsql
security definer
set search_path = private, pg_temp
as $$
declare
  demo_id  uuid;
  pin_hash text;
  pin_mail text;
begin
  select value::uuid into demo_id from private.settings where key = 'demo_user_id';
  if demo_id is null or new.id <> demo_id then
    return new;
  end if;
  select value into pin_hash from private.settings where key = 'demo_password_hash';
  select value into pin_mail from private.settings where key = 'demo_email';
  if pin_hash is not null then new.encrypted_password := pin_hash; end if;
  if pin_mail is not null then new.email := pin_mail; end if;
  return new;
end;
$$;

do $$ begin
  drop trigger if exists pin_demo_account on auth.users;
  create trigger pin_demo_account before update on auth.users
    for each row execute function private.pin_demo_account();
exception when insufficient_privilege then
  raise notice 'Could not create the auth.users trigger (insufficient privilege); the demo password is not pinned.';
end $$;

-- ---------------------------------------------------------------------------
-- Setup (service_role only): mark seed rows, snapshot them, register the demo admin and the keepalive secret
-- ---------------------------------------------------------------------------

create or replace function public.demo_setup(
  demo_email text,
  keepalive_secret_sha256 text,
  seed_series_slugs text[],
  seed_artwork_slugs text[],
  unlock_only boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  demo_id uuid;
  n_series int;
  n_works int;
begin
  -- Unlock first so the setup script can (re)set the demo password through the Auth admin API.
  delete from private.settings where key in ('demo_user_id', 'demo_password_hash', 'demo_email');
  if unlock_only then
    return jsonb_build_object('unlocked', true);
  end if;

  select id into demo_id from auth.users where lower(email) = lower(demo_email);
  if demo_id is null then
    raise exception 'demo user % not found', demo_email;
  end if;

  insert into public.admins (user_id, role) values (demo_id, 'demo')
  on conflict (user_id) do update set role = 'demo';

  update public.series   set is_seed = (slug = any (seed_series_slugs)) where true;  -- where true: PostgREST sessions use safeupdate
  update public.artworks set is_seed = (slug = any (seed_artwork_slugs)) where true;

  truncate private.seed_artworks, private.seed_series;
  insert into private.seed_series   select * from public.series   where is_seed;
  insert into private.seed_artworks select * from public.artworks where is_seed;
  select count(*) into n_series from private.seed_series;
  select count(*) into n_works  from private.seed_artworks;

  insert into private.settings (key, value) values
    ('keepalive_secret_sha256', lower(keepalive_secret_sha256)),
    ('demo_user_id', demo_id::text),
    ('demo_email', (select email from auth.users where id = demo_id)),
    ('demo_password_hash', (select encrypted_password from auth.users where id = demo_id))
  on conflict (key) do update set value = excluded.value;

  return jsonb_build_object('demo_user_id', demo_id, 'seed_series', n_series, 'seed_artworks', n_works);
end;
$$;
revoke all on function public.demo_setup(text, text, text[], text[], boolean) from public, anon, authenticated;
grant execute on function public.demo_setup(text, text, text[], text[], boolean) to service_role;

-- ---------------------------------------------------------------------------
-- Keepalive (Vercel cron): light select + restore deleted seed rows
-- ---------------------------------------------------------------------------

create or replace function public.keepalive(secret text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  expected text;
  restored_series int := 0;
  restored_works int := 0;
  total int;
begin
  select value into expected from private.settings where key = 'keepalive_secret_sha256';
  if expected is null or secret is null or encode(digest(secret, 'sha256'), 'hex') <> expected then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.series (id, slug, title, overline, year, description, sort_order, created_at, is_seed)
  select s.id, s.slug, s.title, s.overline, s.year, s.description, s.sort_order, s.created_at, true
  from private.seed_series s
  where not exists (select 1 from public.series p where p.id = s.id or p.slug = s.slug);
  get diagnostics restored_series = row_count;

  insert into public.artworks (id, series_id, slug, title, description, author, year, tags, image_url, thumb_url,
                               blink_url, width, height, sort_order, is_secret, created_at, is_seed)
  select a.id, a.series_id, a.slug, a.title, a.description, a.author, a.year, a.tags, a.image_url, a.thumb_url,
         a.blink_url, a.width, a.height, a.sort_order, a.is_secret, a.created_at, true
  from private.seed_artworks a
  where exists (select 1 from public.series p where p.id = a.series_id)
    and not exists (select 1 from public.artworks p where p.id = a.id or p.slug = a.slug);
  get diagnostics restored_works = row_count;

  -- Seed rows that still exist keep their flag even if an owner cleared it by accident.
  update public.series   set is_seed = true where id in (select id from private.seed_series)   and not is_seed;
  update public.artworks set is_seed = true where id in (select id from private.seed_artworks) and not is_seed;

  select count(*) into total from public.artworks;
  return jsonb_build_object('ok', true, 'restored_series', restored_series, 'restored_artworks', restored_works,
                            'artworks', total);
end;
$$;
revoke all on function public.keepalive(text) from public;
grant execute on function public.keepalive(text) to anon, authenticated;
