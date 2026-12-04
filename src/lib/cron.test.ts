import { isAuthorizedCron } from './cron';

const SECRET = 'a-long-enough-cron-secret-value';

describe('isAuthorizedCron', () => {
  it('accepts the exact bearer header', () => {
    expect(isAuthorizedCron(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it('rejects wrong, missing or differently sized headers', () => {
    expect(isAuthorizedCron(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isAuthorizedCron(`Bearer ${SECRET.slice(0, -1)}X`, SECRET)).toBe(false);
    expect(isAuthorizedCron(SECRET, SECRET)).toBe(false);
    expect(isAuthorizedCron(null, SECRET)).toBe(false);
    expect(isAuthorizedCron('', SECRET)).toBe(false);
  });

  it('never authorizes without a usable secret', () => {
    expect(isAuthorizedCron('Bearer ', '')).toBe(false);
    expect(isAuthorizedCron('Bearer undefined', undefined)).toBe(false);
    expect(isAuthorizedCron('Bearer short', 'short')).toBe(false);
  });
});
