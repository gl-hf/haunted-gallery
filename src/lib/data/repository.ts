import type { Repository } from './types';
import { createStaticRepository } from './static';
import { createSupabaseRepository } from './supabase';

/** True when the public Supabase env vars are present. */
export function isSupabaseConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY));
}

let cached: Repository | null = null;

/**
 * Picks the data adapter: Supabase when configured, the bundled static seed otherwise.
 * The site must always work with the static adapter (offline dev, tests, demo safety).
 */
export function getRepository(): Repository {
  if (cached) return cached;
  cached = isSupabaseConfigured() ? createSupabaseRepository() : createStaticRepository();
  return cached;
}

/** Test helper. */
export function resetRepositoryCache() {
  cached = null;
}
