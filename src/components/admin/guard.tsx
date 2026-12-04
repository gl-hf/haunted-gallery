import type { ReactElement } from 'react';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { getAdminContext, type AdminSupabase } from '@/lib/admin/auth';
import { ADMIN_LOGIN } from '@/lib/admin/paths';
import { ConfigureSupabaseNotice } from './ConfigureSupabaseNotice';
import { NotAdminNotice } from './NotAdminNotice';

/**
 * For admin server pages: returns the admin session, or the view to render instead
 * (static-mode notice, not-admin notice). Anonymous visitors are redirected to the login page
 * (normally the proxy already did that).
 */
export async function guardAdminPage(): Promise<
  { ok: true; user: User; supabase: AdminSupabase } | { ok: false; view: ReactElement }
> {
  const ctx = await getAdminContext();
  switch (ctx.status) {
    case 'unconfigured':
      return { ok: false, view: <ConfigureSupabaseNotice /> };
    case 'anonymous':
      return redirect(ADMIN_LOGIN);
    case 'forbidden':
      return { ok: false, view: <NotAdminNotice email={ctx.user.email} /> };
    case 'admin':
      return { ok: true, user: ctx.user, supabase: ctx.supabase };
  }
}
