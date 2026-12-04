/** CONTRACT FILE: Supabase env access. Public values only; the service role key is used by scripts only. */

/**
 * The public client key. New Supabase projects issue a publishable key (`sb_publishable_…`);
 * older ones a legacy JWT anon key. Either works with supabase-js, so accept both.
 * Literal `process.env.NEXT_PUBLIC_*` reads are required for Next.js to inline them in client bundles.
 */
function publicKey(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined;
}

export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = publicKey();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export const STORAGE_BUCKET = 'artworks';
