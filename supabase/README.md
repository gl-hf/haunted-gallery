# Supabase setup (optional)

The site runs without Supabase: it falls back to the bundled static seed (`seed/seed.json` + `public/seed/`).
Supabase is only needed for the admin (login, CRUD, uploads) and for content that changes without a redeploy.

## 1. Create a project

1. Sign in at <https://supabase.com> and create a new project (free tier is enough).
2. Wait for the database to finish provisioning.

## 2. Run the migration

1. Open **SQL Editor → New query**.
2. Paste the contents of [`migrations/0001_init.sql`](migrations/0001_init.sql) and click **Run**.

This creates:

| Object | Purpose |
|---|---|
| `public.series`, `public.artworks` | Content. Anyone can `select`; only admins can insert/update/delete (RLS). |
| `public.admins` | Allowlist of `auth.users` ids allowed to write. A signed-in user can read only their own row. |
| `public.is_admin()` | `security definer` helper used by every write policy. |
| Storage bucket `artworks` | Public read; admin-only upload/update/delete. |

The script is idempotent (`if not exists`, `drop policy if exists`), so it is safe to run again.

## 3. Create the admin user

1. **Authentication → Users → Add user → Create new user**. Enter an email and password and tick
   *Auto Confirm User*. Public sign-up is not used by the site; you can disable it under
   **Authentication → Providers → Email**.
2. Copy the new user's **UID**.
3. In the SQL editor run:

   ```sql
   insert into public.admins (user_id) values ('<the-user-uuid>');
   ```

## 4. Environment variables

Find the values in **Project Settings → API** and put them in `.env.local` (copy `.env.example`):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
# Server/scripts only. Bypasses RLS. Never expose it to the browser or commit it.
SUPABASE_SERVICE_ROLE_KEY=<service_role key>
```

On Vercel add the two `NEXT_PUBLIC_*` variables in **Project → Settings → Environment Variables**.
The service role key is only needed on your machine for seeding; do not add it to Vercel.

The site switches to the Supabase adapter only when **both** `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` are set.

## 5. Upload the seed content

```bash
npm run seed:art        # only if public/seed/*.webp is missing (the files are committed)
npm run seed:supabase
```

`seed:supabase` reads `.env.local`, uploads every `public/seed/*.webp` to the `artworks` bucket under `seed/`
(upsert), then upserts the 3 series and 22 artworks (matched on `slug`) with the public storage URLs. Running it
again updates rows in place; it never creates duplicates.

## Troubleshooting

- **`Missing Supabase credentials`**: `.env.local` is missing `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY`.
- **`Bucket not found` / upload errors**: the migration has not been run (it creates the bucket).
- **Admin can sign in but cannot save**: the user's id is not in `public.admins`.
- **Site still shows the static seed**: `NEXT_PUBLIC_SUPABASE_ANON_KEY` is not set, or the dev server was not restarted.
