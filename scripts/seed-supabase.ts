/**
 * Uploads the bundled seed to Supabase: images -> storage bucket `artworks` (path `seed/<file>.webp`),
 * then upserts series and artworks (matched on slug) with public image URLs. Idempotent: safe to re-run.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (env or .env.local).
 * The service role key bypasses RLS: keep it in env files only, never in client code.
 *
 * Usage: npm run seed:supabase
 */
import { existsSync, readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { seedSchema } from '../src/lib/data/schemas';
import { applyEnv, artworkToRow, parseEnvFile, seriesToRow, storagePathFor } from './seed-art/supabase-seed';

const ROOT = process.cwd();
const BUCKET = 'artworks';
const IMAGE_DIR = path.join(ROOT, 'public', 'seed');

function loadEnvLocal() {
  for (const name of ['.env.local', '.env']) {
    const file = path.join(ROOT, name);
    if (existsSync(file)) {
      applyEnv(parseEnvFile(readFileSync(file, 'utf8')));
      console.log(`Loaded ${name}`);
    }
  }
}

function fail(message: string): never {
  console.error(`\nerror: ${message}\n`);
  process.exit(1);
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    fail(
      [
        'Missing Supabase credentials.',
        'Set these in .env.local (see .env.example and supabase/README.md):',
        '  NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co',
        '  SUPABASE_SERVICE_ROLE_KEY=<service role key from Project Settings > API>',
        'Then run the migration supabase/migrations/0001_init.sql and try again.',
      ].join('\n'),
    );
  }

  const seed = seedSchema.parse(JSON.parse(await readFile(path.join(ROOT, 'seed', 'seed.json'), 'utf8')));
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(`Seeding ${new URL(url).host}: ${seed.series.length} series, ${seed.artworks.length} artworks\n`);

  // 1. Images.
  const referenced = new Set(seed.artworks.flatMap((a) => [a.imageUrl, a.thumbUrl, a.blinkUrl].filter((u): u is string => Boolean(u))));
  const files = (await readdir(IMAGE_DIR)).filter((f) => f.endsWith('.webp')).sort();
  const missing = [...referenced].filter((u) => !files.includes(path.basename(u)));
  if (missing.length) fail(`Seed references images that do not exist in public/seed: ${missing.join(', ')}\nRun "npm run seed:art" first.`);

  console.log(`Uploading ${files.length} images to bucket "${BUCKET}"...`);
  let uploaded = 0;
  for (const file of files) {
    const objectPath = storagePathFor(`/seed/${file}`);
    const body = await readFile(path.join(IMAGE_DIR, file));
    const { error } = await db.storage.from(BUCKET).upload(objectPath, body, { contentType: 'image/webp', upsert: true, cacheControl: '3600' });
    if (error) fail(`Upload failed for ${objectPath}: ${error.message}\nDid you run the migration (it creates the bucket)?`);
    uploaded++;
    process.stdout.write(`\r  ${uploaded}/${files.length} ${objectPath.padEnd(48)}`);
  }
  process.stdout.write('\n');
  const publicUrl = (localUrl: string) => db.storage.from(BUCKET).getPublicUrl(storagePathFor(localUrl)).data.publicUrl;

  // 2. Series (upsert on slug, keep existing uuids).
  const seriesResult = await db.from('series').upsert(seed.series.map(seriesToRow), { onConflict: 'slug' }).select('id, slug');
  if (seriesResult.error) fail(`Series upsert failed: ${seriesResult.error.message}`);
  const uuidBySlug = new Map((seriesResult.data ?? []).map((r: { id: string; slug: string }) => [r.slug, r.id]));
  const uuidBySeedId = new Map(seed.series.map((s) => [s.id, uuidBySlug.get(s.slug)]));
  console.log(`ok  ${seriesResult.data?.length ?? 0} series upserted`);

  // 3. Artworks (upsert on slug).
  const rows = seed.artworks.map((a) => {
    const seriesUuid = uuidBySeedId.get(a.seriesId);
    if (!seriesUuid) fail(`Artwork "${a.slug}" points at unknown series "${a.seriesId}"`);
    return artworkToRow(a, seriesUuid, publicUrl);
  });
  const artworkResult = await db.from('artworks').upsert(rows, { onConflict: 'slug' }).select('slug');
  if (artworkResult.error) fail(`Artwork upsert failed: ${artworkResult.error.message}`);
  console.log(`ok  ${artworkResult.data?.length ?? 0} artworks upserted (${seed.artworks.filter((a) => a.isSecret).length} secret)`);

  console.log('\nDone. Set NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or legacy NEXT_PUBLIC_SUPABASE_ANON_KEY) to make the site read from Supabase.');
}

main().catch((err: unknown) => {
  fail(err instanceof Error ? err.message : String(err));
});
