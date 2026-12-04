/**
 * Admin authorization for server components and server actions.
 * The proxy only redirects anonymous visitors; this module (plus RLS) is the real security boundary.
 */
import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { supabaseEnv } from '@/lib/supabase/env';
import { ADMIN_LOGIN } from './paths';

export type AdminSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;
export type AdminAuthReason = 'unconfigured' | 'unauthenticated' | 'forbidden';

const MESSAGES: Record<AdminAuthReason, string> = {
  unconfigured: 'Supabase is not configured, so the admin is read-only.',
  unauthenticated: 'Please sign in again.',
  forbidden: 'This account is not an admin.',
};

export class AdminAuthError extends Error {
  readonly reason: AdminAuthReason;
  constructor(reason: AdminAuthReason) {
    super(MESSAGES[reason]);
    this.name = 'AdminAuthError';
    this.reason = reason;
  }
}

/** Pure check used by `requireAdmin` (and unit tests): a signed-in user that is listed in `admins`. */
export function assertAdmin<U extends { id: string }>(user: U | null | undefined, isAdmin: boolean): U {
  if (!user || !user.id) throw new AdminAuthError('unauthenticated');
  if (isAdmin !== true) throw new AdminAuthError('forbidden');
  return user;
}

export type AdminContext =
  | { status: 'unconfigured' }
  | { status: 'anonymous' }
  | { status: 'forbidden'; user: User }
  | { status: 'admin'; user: User; supabase: AdminSupabase; role: AdminRole };

/**
 * 'owner' = full rights. 'demo' = the shared judge account: RLS (0002_judge_demo.sql) blocks writes to the seed
 * exhibition, secret works and seed storage objects; the UI and server actions explain that instead of failing.
 */
export type AdminRole = 'owner' | 'demo';

/** Maps the `is_owner()` RPC result. Without migration 0002 the function does not exist and every admin is an owner. */
export function roleFromRpc(result: { data: unknown; error: { code?: string } | null }): AdminRole {
  if (!result.error) return result.data === true ? 'owner' : 'demo';
  return result.error.code === 'PGRST202' ? 'owner' : 'demo';
}

async function checkIsAdmin(supabase: AdminSupabase, userId: string): Promise<boolean> {
  const rpc = await supabase.rpc('is_admin');
  if (!rpc.error) return rpc.data === true;
  // Fallback when the RPC is unavailable: RLS lets a user read only their own admins row.
  const row = await supabase.from('admins').select('user_id').eq('user_id', userId).maybeSingle();
  if (row.error) {
    console.error('[admin] admin check failed:', row.error.code, row.error.message);
    return false;
  }
  return row.data !== null;
}

/** Resolves who is asking. Deduplicated per request so the layout and the page share one lookup. */
export const getAdminContext = cache(async (): Promise<AdminContext> => {
  if (!supabaseEnv()) return { status: 'unconfigured' };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { status: 'anonymous' };
  const isAdmin = await checkIsAdmin(supabase, data.user.id);
  if (!isAdmin) return { status: 'forbidden', user: data.user };
  const owner = await supabase.rpc('is_owner');
  if (owner.error && owner.error.code !== 'PGRST202') console.error('[admin] owner check failed:', owner.error.code, owner.error.message);
  return { status: 'admin', user: data.user, supabase, role: roleFromRpc(owner) };
});

/**
 * For server components and actions. Anonymous visitors are redirected to the login page;
 * signed-in non-admins and static mode throw `AdminAuthError`.
 */
export async function requireAdmin(): Promise<{ user: User; supabase: AdminSupabase; role: AdminRole }> {
  const ctx = await getAdminContext();
  if (ctx.status === 'unconfigured') throw new AdminAuthError('unconfigured');
  if (ctx.status === 'anonymous') redirect(ADMIN_LOGIN);
  if (ctx.status === 'forbidden') throw new AdminAuthError('forbidden');
  assertAdmin(ctx.user, true);
  return { user: ctx.user, supabase: ctx.supabase, role: ctx.role };
}
