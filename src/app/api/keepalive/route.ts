/**
 * Daily Vercel cron (vercel.json). Keeps the free Supabase project awake with a light query and re-inserts seed
 * rows that were deleted, through the `keepalive(secret)` SQL function (0002_judge_demo.sql). Uses only the public
 * key: the function itself checks sha256(CRON_SECRET), so no service_role key is needed on Vercel.
 */
import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isAuthorizedCron } from '@/lib/cron';
import { supabaseEnv } from '@/lib/supabase/env';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

interface KeepaliveResult {
  ok: boolean;
  restored_series: number;
  restored_artworks: number;
  artworks: number;
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!isAuthorizedCron(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401, headers: NO_STORE });
  }
  const env = supabaseEnv();
  if (!env) return NextResponse.json({ ok: true, skipped: 'static mode' }, { headers: NO_STORE });

  const db = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc('keepalive', { secret });
  if (error) {
    console.error('[keepalive] failed:', error.code, error.message);
    return NextResponse.json({ ok: false, error: 'keepalive failed' }, { status: 502, headers: NO_STORE });
  }

  const result = data as KeepaliveResult;
  if (result.restored_series > 0 || result.restored_artworks > 0) {
    for (const path of ['/', '/gallery', '/artists', '/secret', '/api/search-index']) revalidatePath(path);
    revalidatePath('/(site)/series/[slug]', 'page');
    revalidatePath('/(site)/artwork/[slug]', 'page');
  }
  return NextResponse.json(result, { headers: NO_STORE });
}
