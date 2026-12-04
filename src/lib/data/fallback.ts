/**
 * Resilience wrapper for the public site: every read goes to the primary adapter (Supabase) with a timeout and falls
 * back to a second adapter (the bundled static seed) when the primary throws or does not answer in time.
 * `null` (not found) from the primary is a valid answer and is returned as is.
 */
import type { Repository } from './types';

export interface FallbackOptions {
  /** Per-call timeout for the primary, in ms. Default 4000. */
  timeoutMs?: number;
  /** After a primary failure, skip the primary for this long (ms) and serve the fallback directly. Default 30000. 0 disables. */
  cooldownMs?: number;
  /** Clock used by the circuit breaker. Default `Date.now`. */
  now?: () => number;
  /** One line per primary failure. Default `console.warn`. */
  log?: (msg: string) => void;
}

type Method = Exclude<keyof Repository, 'kind'>;

export const DEFAULT_TIMEOUT_MS = 4000;
export const DEFAULT_COOLDOWN_MS = 30_000;

class TimeoutError extends Error {
  constructor(ms: number) {
    super(`timed out after ${ms} ms`);
    this.name = 'TimeoutError';
  }
}

/** Rejects with a TimeoutError if `promise` has not settled within `ms`. The timer is always cleared. */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Short, log-safe error text: URLs (which may carry query params) are redacted and the line is capped. */
export function describeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const safe = raw.replace(/https?:\/\/\S+/gi, '<url>').replace(/\s+/g, ' ').trim();
  return safe.length > 200 ? `${safe.slice(0, 197)}...` : safe || 'unknown error';
}

export function withFallback(primary: Repository, fallback: Repository, opts: FallbackOptions = {}): Repository {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cooldownMs = opts.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((msg: string) => console.warn(msg));
  /** Primary is skipped while `now() < openUntil`. */
  let openUntil = -Infinity;

  /** Runs `run` against the primary (with timeout) and, on failure or while the breaker is open, against the fallback. */
  const guard = async <T>(method: Method, run: (repo: Repository) => Promise<T>): Promise<T> => {
    if (now() < openUntil) return run(fallback);
    try {
      // Promise.resolve().then() also turns a synchronous throw (e.g. missing env) into a rejection.
      return await withTimeout(Promise.resolve().then(() => run(primary)), timeoutMs);
    } catch (err) {
      if (cooldownMs > 0) openUntil = now() + cooldownMs;
      log(`[data] supabase ${method} failed, serving static seed: ${describeError(err)}`);
      return run(fallback);
    }
  };

  return {
    kind: primary.kind,
    listSeries: () => guard('listSeries', (r) => r.listSeries()),
    getSeries: (slug) => guard('getSeries', (r) => r.getSeries(slug)),
    getArtwork: (slug) => guard('getArtwork', (r) => r.getArtwork(slug)),
    getSecretArtwork: () => guard('getSecretArtwork', (r) => r.getSecretArtwork()),
    listArtists: () => guard('listArtists', (r) => r.listArtists()),
  };
}
