import { OneShotScheduler } from './scheduler';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('OneShotScheduler', () => {
  it('fires every 8–30 s while running, never while stopped', () => {
    const fire = vi.fn();
    const s = new OneShotScheduler(fire, () => 0); // always the minimum delay: 8 s
    vi.advanceTimersByTime(60_000);
    expect(fire).not.toHaveBeenCalled();
    s.setRunning(true);
    vi.advanceTimersByTime(7999);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(16_000);
    expect(fire).toHaveBeenCalledTimes(3);
    s.setRunning(false);
    vi.advanceTimersByTime(60_000);
    expect(fire).toHaveBeenCalledTimes(3);
  });

  it('uses the maximum delay for rand → 1 and is idempotent', () => {
    const fire = vi.fn();
    const s = new OneShotScheduler(fire, () => 0.9999999);
    s.setRunning(true);
    s.setRunning(true); // does not re-arm or double-schedule
    vi.advanceTimersByTime(29_999);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
    s.stop();
  });

  it('can be stopped from inside the callback and survives a throwing callback', () => {
    let s: OneShotScheduler | null = null;
    const fire = vi.fn(() => s?.stop());
    s = new OneShotScheduler(fire, () => 0);
    s.setRunning(true);
    vi.advanceTimersByTime(40_000);
    expect(fire).toHaveBeenCalledTimes(1);

    const boom = vi.fn(() => {
      throw new Error('x');
    });
    const t = new OneShotScheduler(boom, () => 0);
    t.setRunning(true);
    expect(() => vi.advanceTimersByTime(8000)).toThrow('x');
    expect(t.running).toBe(true);
    vi.advanceTimersByTime(8000 - 1);
    expect(() => vi.advanceTimersByTime(1)).toThrow('x');
    t.stop();
  });
});
