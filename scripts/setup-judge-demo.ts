/**
 * Sets up the shared judge demo account (needs supabase/migrations/0002_judge_demo.sql applied):
 *  1. unlocks the pinned demo credentials,
 *  2. creates or updates the Auth user JUDGE_EMAIL with JUDGE_PASSWORD (confirmed, no email sent),
 *  3. calls public.demo_setup: registers the user as a 'demo' admin, marks the seed rows (slugs from seed/seed.json),
 *     snapshots them for the keepalive restore, stores sha256(CRON_SECRET) and pins the demo email/password.
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JUDGE_EMAIL, JUDGE_PASSWORD, CRON_SECRET (env or .env.local).
 * Never prints secrets. Idempotent. Usage: npm run setup:judge
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import seed from '../seed/seed.json';
import { applyEnv, parseEnvFile } from './seed-art/supabase-seed';

function fail(message: string): never {
  console.error(`\nerror: ${message}\n`);
  process.exit(1);
}

async function main() {
  for (const name of ['.env.local', '.env']) {
    const file = path.join(process.cwd(), name);
    if (existsSync(file)) applyEnv(parseEnvFile(readFileSync(file, 'utf8')));
  }
  const env = process.env;
  const missing = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'JUDGE_EMAIL', 'JUDGE_PASSWORD', 'CRON_SECRET'].filter(
    (k) => !env[k],
  );
  if (missing.length) fail(`missing ${missing.join(', ')} (set them in .env.local)`);
  if (env.JUDGE_PASSWORD!.length < 12) fail('JUDGE_PASSWORD must be at least 12 characters');
  if (env.CRON_SECRET!.length < 32) fail('CRON_SECRET must be at least 32 characters');

  const email = env.JUDGE_EMAIL!.trim().toLowerCase();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const setupArgs = {
    demo_email: email,
    keepalive_secret_sha256: createHash('sha256').update(env.CRON_SECRET!).digest('hex'),
    seed_series_slugs: seed.series.map((s) => s.slug),
    seed_artwork_slugs: seed.artworks.map((a) => a.slug),
  };

  const unlock = await db.rpc('demo_setup', { ...setupArgs, unlock_only: true });
  if (unlock.error) fail(`demo_setup (unlock) failed: ${unlock.error.message}. Is 0002_judge_demo.sql applied?`);

  let userId: string | null = null;
  for (let page = 1; !userId; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`listUsers failed: ${error.message}`);
    userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
    if (data.users.length < 200) break;
  }
  if (userId) {
    const { error } = await db.auth.admin.updateUserById(userId, { password: env.JUDGE_PASSWORD!, email_confirm: true });
    if (error) fail(`updating ${email} failed: ${error.message}`);
    console.log(`ok  updated demo user ${email}`);
  } else {
    const { error } = await db.auth.admin.createUser({ email, password: env.JUDGE_PASSWORD!, email_confirm: true });
    if (error) fail(`creating ${email} failed: ${error.message}`);
    console.log(`ok  created demo user ${email}`);
  }

  const setup = await db.rpc('demo_setup', { ...setupArgs, unlock_only: false });
  if (setup.error) fail(`demo_setup failed: ${setup.error.message}`);
  console.log('ok  demo_setup', JSON.stringify(setup.data));
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
