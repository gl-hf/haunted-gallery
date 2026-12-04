import { createClient } from '@supabase/supabase-js';
import { describeError, withFallback } from './fallback';
import { createStaticRepository } from './static';
import { createSupabaseRepository } from './supabase';
import type { Repository, SeriesWithWorks } from './types';

const series = (slug: string): SeriesWithWorks => ({
  id: slug,
  slug,
  title: slug,
  overline: '',
  year: 2026,
  description: '',
  sortOrder: 0,
  works: [],
});

/** A repository whose methods are all vi.fn mocks; `impl` overrides individual methods. */
function mockRepo(kind: Repository['kind'], impl: Partial<Omit<Repository, 'kind'>> = {}) {
  return {
    kind,
    listSeries: vi.fn(impl.listSeries ?? (async () => [series(`${kind}-series`)])),
    getSeries: vi.fn(impl.getSeries ?? (async (slug: string) => series(`${kind}-${slug}`))),
    getArtwork: vi.fn(impl.getArtwork ?? (async () => null)),
    getSecretArtwork: vi.fn(impl.getSecretArtwork ?? (async () => null)),
    listArtists: vi.fn(impl.listArtists ?? (async () => [])),
  };
}

const never = () => new Promise<never>(() => {});

describe('withFallback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the primary kind', () => {
    expect(withFallback(mockRepo('supabase'), mockRepo('static'), { log: () => {} }).kind).toBe('supabase');
  });

  it('passes a primary success through without calling the fallback', async () => {
    const primary = mockRepo('supabase');
    const fallback = mockRepo('static');
    const log = vi.fn();
    const repo = withFallback(primary, fallback, { log });
    await expect(repo.listSeries()).resolves.toEqual([series('supabase-series')]);
    await expect(repo.getSeries('a')).resolves.toEqual(series('supabase-a'));
    expect(primary.getSeries).toHaveBeenCalledWith('a');
    expect(fallback.listSeries).not.toHaveBeenCalled();
    expect(fallback.getSeries).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('passes a primary null (not found) through as a valid answer', async () => {
    const primary = mockRepo('supabase', { getSeries: async () => null });
    const fallback = mockRepo('static');
    const repo = withFallback(primary, fallback, { log: () => {} });
    await expect(repo.getSeries('missing')).resolves.toBeNull();
    expect(fallback.getSeries).not.toHaveBeenCalled();
  });

  it('serves the fallback result for the same call when the primary throws, and logs one line', async () => {
    const primary = mockRepo('supabase', {
      getSeries: async () => {
        throw new Error('connect ECONNREFUSED https://x.supabase.co/rest/v1/series?apikey=secret');
      },
    });
    const fallback = mockRepo('static');
    const log = vi.fn();
    const repo = withFallback(primary, fallback, { log });
    await expect(repo.getSeries('crew')).resolves.toEqual(series('static-crew'));
    expect(fallback.getSeries).toHaveBeenCalledWith('crew');
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0]![0] as string;
    expect(line).toBe('[data] supabase getSeries failed, serving static seed: connect ECONNREFUSED <url>');
    expect(line).not.toContain('secret');
  });

  it('falls back when the primary throws synchronously', async () => {
    const primary = mockRepo('supabase');
    primary.listSeries.mockImplementation(() => {
      throw new Error('not configured');
    });
    const repo = withFallback(primary, mockRepo('static'), { log: () => {} });
    await expect(repo.listSeries()).resolves.toEqual([series('static-series')]);
  });

  it('falls back when the primary does not answer within the timeout and clears its timer', async () => {
    vi.useFakeTimers();
    const primary = mockRepo('supabase', { listSeries: never });
    const fallback = mockRepo('static');
    const log = vi.fn();
    const repo = withFallback(primary, fallback, { timeoutMs: 4000, log });
    const result = repo.listSeries();
    await vi.advanceTimersByTimeAsync(3999);
    expect(fallback.listSeries).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual([series('static-series')]);
    expect(log).toHaveBeenCalledWith('[data] supabase listSeries failed, serving static seed: timed out after 4000 ms');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the timeout timer after a primary success', async () => {
    vi.useFakeTimers();
    const repo = withFallback(mockRepo('supabase'), mockRepo('static'), { log: () => {} });
    await repo.listSeries();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('propagates the error when the fallback fails too', async () => {
    const boom = async () => {
      throw new Error('boom');
    };
    const repo = withFallback(mockRepo('supabase', { listSeries: boom }), mockRepo('static', { listSeries: boom }), { log: () => {} });
    await expect(repo.listSeries()).rejects.toThrow('boom');
  });

  describe('circuit breaker', () => {
    it('skips the primary within the cooldown after a failure and retries after it', async () => {
      let t = 1_000;
      const primary = mockRepo('supabase');
      primary.listSeries.mockRejectedValueOnce(new Error('down'));
      const fallback = mockRepo('static');
      const log = vi.fn();
      const repo = withFallback(primary, fallback, { cooldownMs: 30_000, now: () => t, log });

      await expect(repo.listSeries()).resolves.toEqual([series('static-series')]);
      expect(primary.listSeries).toHaveBeenCalledTimes(1);

      // Within the window: every method goes straight to the fallback, nothing more is logged.
      t += 29_999;
      await expect(repo.listSeries()).resolves.toEqual([series('static-series')]);
      await expect(repo.getSeries('a')).resolves.toEqual(series('static-a'));
      expect(primary.listSeries).toHaveBeenCalledTimes(1);
      expect(primary.getSeries).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledTimes(1);

      // After the window: the primary is tried again and, now healthy, answers.
      t += 1;
      await expect(repo.listSeries()).resolves.toEqual([series('supabase-series')]);
      expect(primary.listSeries).toHaveBeenCalledTimes(2);
    });

    it('can be disabled with cooldownMs 0', async () => {
      const primary = mockRepo('supabase');
      primary.listSeries.mockRejectedValueOnce(new Error('down'));
      const repo = withFallback(primary, mockRepo('static'), { cooldownMs: 0, log: () => {} });
      await repo.listSeries();
      await expect(repo.listSeries()).resolves.toEqual([series('supabase-series')]);
      expect(primary.listSeries).toHaveBeenCalledTimes(2);
    });
  });

  it('serves the static seed when a real supabase-js client cannot reach the server', async () => {
    const client = createClient('https://example.invalid', 'key', {
      auth: { persistSession: false, autoRefreshToken: false },
      // postgrest-js retries rejected GETs (1 s, 2 s, 4 s backoff); off here so the error path, not the timeout, is tested.
      db: { retry: false },
      global: { fetch: () => Promise.reject(new Error('down')) },
    });
    const log = vi.fn();
    const repo = withFallback(createSupabaseRepository(client), createStaticRepository(), { log });
    const result = await repo.listSeries();
    expect(result).toHaveLength(3);
    expect(result.map((s) => s.slug)).toEqual((await createStaticRepository().listSeries()).map((s) => s.slug));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toMatch(/^\[data\] supabase listSeries failed, serving static seed: .*down/);
  });
});

describe('describeError', () => {
  it('redacts URLs, collapses whitespace and caps length', () => {
    expect(describeError(new Error('GET https://a.b/c?key=1\n failed'))).toBe('GET <url> failed');
    expect(describeError('plain')).toBe('plain');
    expect(describeError(new Error(''))).toBe('unknown error');
    expect(describeError(new Error('x'.repeat(500)))).toHaveLength(200);
  });
});
