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
    expect(getRepository()).toBe(getRepository());
  });

  it('serves the static seed when Supabase is configured but fails', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_x');
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('down'))));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // postgrest-js retries rejected GETs with backoff, so the 4 s fallback timeout is what fires; fake the clock.
    vi.useFakeTimers();
    try {
      resetRepositoryCache();
      const repo = getRepository();
      expect(repo.kind).toBe('supabase');
      const result = repo.listSeries();
      await vi.advanceTimersByTimeAsync(4000);
      await expect(result).resolves.toHaveLength(3);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[data\] supabase listSeries failed, serving static seed: /));
    } finally {
      vi.useRealTimers();
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
