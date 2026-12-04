import { timingSafeEqual } from 'node:crypto';

/**
 * Vercel cron requests carry `Authorization: Bearer <CRON_SECRET>`. Constant-time compare; a missing or short
 * secret never authorizes (so a forgotten env var cannot open the endpoint).
 */
export function isAuthorizedCron(authorization: string | null | undefined, secret: string | null | undefined): boolean {
  if (!secret || secret.length < 16 || !authorization) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
