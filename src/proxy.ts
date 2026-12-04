/**
 * Admin proxy: refreshes the Supabase session cookies and sends anonymous visitors to the login page.
 * It is an optimisation only; server actions and RLS re-check admin rights (`getAdminContext` calls `getUser()`).
 * Without Supabase env vars it passes everything through so the admin pages can show the setup notice.
 */
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseEnv } from '@/lib/supabase/env';
import { isPublicAdminPath, loginUrlFor } from '@/lib/admin/paths';

/** Header Next.js sets on server-action (Server Function) POSTs. */
const ACTION_HEADER = 'next-action';

export async function proxy(request: NextRequest) {
  const env = supabaseEnv();
  if (!env) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  // Do not run code between createServerClient and getClaims(): getClaims() refreshes an expired session (writing the
  // cookies above) and verifies the JWT signature locally against the project's asymmetric (ES256) signing keys.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const { pathname, search } = request.nextUrl;
  // Server-action POSTs pass through without a session: the action itself re-checks and returns
  // "Your session expired…" so the form keeps what the admin typed. Their cookies are still refreshed above.
  const isServerAction = request.method === 'POST' && request.headers.has(ACTION_HEADER);
  if (!signedIn && !isServerAction && !isPublicAdminPath(pathname)) {
    const redirect = NextResponse.redirect(new URL(loginUrlFor(pathname, search), request.url));
    // Keep any refreshed/cleared auth cookies on the redirect.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set('Cache-Control', 'private, no-store');
    return redirect;
  }
  return response;
}

export const config = {
  // `:path*` also matches `/admin` itself.
  matcher: '/admin/:path*',
};
