import type { User } from '@supabase/supabase-js';
import { actionAuthResult, AdminAuthError, assertAdmin, SESSION_EXPIRED_MESSAGE, type AdminContext, type AdminSupabase } from './auth';

describe('assertAdmin', () => {
  it('rejects a missing user as unauthenticated', () => {
    expect(() => assertAdmin(null, true)).toThrow(AdminAuthError);
    try {
      assertAdmin(undefined, true);
    } catch (e) {
      expect((e as AdminAuthError).reason).toBe('unauthenticated');
    }
  });

  it('rejects a user with an empty id', () => {
    expect(() => assertAdmin({ id: '' }, true)).toThrow(/sign in/i);
  });

  it('rejects a signed-in non-admin as forbidden', () => {
    try {
      assertAdmin({ id: 'u1' }, false);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(AdminAuthError);
      expect((e as AdminAuthError).reason).toBe('forbidden');
      expect((e as Error).message).toBe('This account is not an admin.');
    }
  });

  it('returns the user for admins', () => {
    const user = { id: 'u1', email: 'a@b.c' };
    expect(assertAdmin(user, true)).toBe(user);
  });
});

describe('actionAuthResult', () => {
  const user = { id: 'u1' } as User;
  const supabase = {} as AdminSupabase;

  it('returns the session-expired message instead of redirecting anonymous requests', () => {
    expect(actionAuthResult({ status: 'anonymous' })).toEqual({ ok: false, message: SESSION_EXPIRED_MESSAGE });
    expect(SESSION_EXPIRED_MESSAGE).toBe('Your session expired. Sign in again in another tab, then save.');
  });

  it('rejects non-admins and static mode with a message', () => {
    expect(actionAuthResult({ status: 'forbidden', user })).toEqual({ ok: false, message: 'This account is not an admin.' });
    expect(actionAuthResult({ status: 'unconfigured' })).toMatchObject({ ok: false, message: expect.stringMatching(/not configured/) });
  });

  it('passes the client through for admins', () => {
    const ctx: AdminContext = { status: 'admin', user, supabase };
    const result = actionAuthResult(ctx);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.supabase).toBe(supabase);
  });
});
