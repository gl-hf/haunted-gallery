import { getRepository, isSupabaseConfigured, resetRepositoryCache } from './repository';

describe('isSupabaseConfigured', () => {
  it('is true only when both public env vars are set', () => {
    expect(isSupabaseConfigured({})).toBe(false);
    expect(isSupabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co' })).toBe(false);
    expect(isSupabaseConfigured({ NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' })).toBe(false);
    expect(isSupabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' })).toBe(false);
    expect(isSupabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' })).toBe(true);
  });

  it('accepts the publishable key instead of the legacy anon key', () => {
    expect(isSupabaseConfigured({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' })).toBe(false);
    expect(
      isSupabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' }),
    ).toBe(true);
  });
});

describe('getRepository', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetRepositoryCache();
  });

  it('falls back to the static seed without Supabase env', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', '');
    resetRepositoryCache();
    expect(getRepository().kind).toBe('static');
    expect(getRepository()).toBe(getRepository());
  });

  it('uses Supabase when both env vars are set (client is created lazily, no network here)', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    resetRepositoryCache();
    expect(getRepository().kind).toBe('supabase');
  });
});
