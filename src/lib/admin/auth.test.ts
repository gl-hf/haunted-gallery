import { AdminAuthError, assertAdmin } from './auth';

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
