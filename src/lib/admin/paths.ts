/** Pure path helpers shared by the proxy, the login form and server actions. */

export const ADMIN_HOME = '/admin/series';
export const ADMIN_LOGIN = '/admin/login';

/**
 * Accepts only same-origin admin paths for `?next=` so the login form cannot be used as an open redirect.
 * Anything else falls back to the admin home.
 */
export function safeAdminNext(next: string | null | undefined): string {
  if (!next) return ADMIN_HOME;
  if (!next.startsWith('/admin') || next.startsWith('//') || next.includes('\\')) return ADMIN_HOME;
  if (next === ADMIN_LOGIN || next.startsWith(`${ADMIN_LOGIN}?`) || next.startsWith(`${ADMIN_LOGIN}/`)) return ADMIN_HOME;
  // `/administrator` is not an admin route.
  const rest = next.slice('/admin'.length);
  if (rest !== '' && !/^[/?#]/.test(rest)) return ADMIN_HOME;
  return next;
}

/** True for routes the proxy lets through without a session. */
export function isPublicAdminPath(pathname: string): boolean {
  return pathname === ADMIN_LOGIN || pathname.startsWith(`${ADMIN_LOGIN}/`);
}

export function loginUrlFor(pathname: string, search = ''): string {
  return `${ADMIN_LOGIN}?next=${encodeURIComponent(safeAdminNext(`${pathname}${search}`))}`;
}
