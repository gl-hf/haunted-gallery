import fc from 'fast-check';

const play = vi.fn();
vi.mock('@/sound', () => ({ sound: { play: (...args: unknown[]) => play(...args) } }));

import { GHOST_IDS, GHOST_TOTAL, GHOSTS_STORAGE_KEY, parseGhosts, selectAllCaught, selectCaughtCount, useGhostStore } from './ghosts';

function fresh() {
  useGhostStore.setState({ caught: [], unlocked: false, hydrated: false, persistent: true, lastCaught: null });
}

describe('ghost store', () => {
  beforeEach(() => {
    localStorage.clear();
    play.mockClear();
    fresh();
  });

  it('persists catches as { v: 1, caught } and rehydrates them', () => {
    useGhostStore.getState().hydrate();
    expect(useGhostStore.getState().catchGhost('page-1')).toBe(true);
    expect(JSON.parse(localStorage.getItem(GHOSTS_STORAGE_KEY)!)).toEqual({ v: 1, caught: ['page-1'] });
    fresh();
    useGhostStore.getState().hydrate();
    expect(useGhostStore.getState().caught).toEqual(['page-1']);
  });

  it('catchGhost is idempotent and plays the catch sting once', () => {
    const st = useGhostStore.getState();
    expect(st.catchGhost('hall-1')).toBe(true);
    expect(useGhostStore.getState().catchGhost('hall-1')).toBe(false);
    expect(useGhostStore.getState().caught).toEqual(['hall-1']);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('catch');
  });

  it('hydrates lazily before the first catch (does not overwrite stored progress)', () => {
    localStorage.setItem(GHOSTS_STORAGE_KEY, JSON.stringify({ v: 1, caught: ['line-2'] }));
    useGhostStore.getState().catchGhost('page-2');
    expect(useGhostStore.getState().caught).toEqual(['line-2', 'page-2']);
  });

  it('ignores unknown ids', () => {
    expect(useGhostStore.getState().catchGhost('ghost-99')).toBe(false);
    expect(useGhostStore.getState().caught).toEqual([]);
  });

  it('unlocks at 7 and plays the unlock sting', () => {
    vi.useFakeTimers();
    try {
      for (const id of GHOST_IDS) useGhostStore.getState().catchGhost(id);
      expect(selectCaughtCount(useGhostStore.getState())).toBe(GHOST_TOTAL);
      expect(useGhostStore.getState().unlocked).toBe(true);
      expect(selectAllCaught(useGhostStore.getState())).toBe(true);
      vi.runAllTimers();
      expect(play).toHaveBeenLastCalledWith('unlock');
      expect(play.mock.calls.filter((c) => c[0] === 'unlock')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('unlockAll and reset', () => {
    useGhostStore.getState().unlockAll();
    expect(useGhostStore.getState().caught).toHaveLength(7);
    expect(useGhostStore.getState().unlocked).toBe(true);
    useGhostStore.getState().reset();
    expect(useGhostStore.getState().caught).toEqual([]);
    expect(localStorage.getItem(GHOSTS_STORAGE_KEY)).toBeNull();
  });

  it('keeps progress in memory when storage is blocked', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      useGhostStore.getState().catchGhost('page-1');
      expect(useGhostStore.getState().caught).toEqual(['page-1']);
      expect(useGhostStore.getState().persistent).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('parseGhosts ignores malformed values', () => {
    expect(parseGhosts(null)).toEqual([]);
    expect(parseGhosts('nope')).toEqual([]);
    expect(parseGhosts('{"v":2,"caught":["page-1"]}')).toEqual([]);
    expect(parseGhosts('{"v":1,"caught":"page-1"}')).toEqual([]);
    expect(parseGhosts('{"v":1,"caught":["page-2","x","page-2",3,"hall-1"]}')).toEqual(['hall-1', 'page-2']);
  });

  it('property: caught count never exceeds 7 and contains only known unique ids', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.constantFrom(...GHOST_IDS), fc.string()), { maxLength: 40 }), (ids) => {
        localStorage.clear();
        fresh();
        for (const id of ids) useGhostStore.getState().catchGhost(id);
        const { caught } = useGhostStore.getState();
        return caught.length <= GHOST_TOTAL && new Set(caught).size === caught.length && caught.every((id) => GHOST_IDS.includes(id));
      }),
    );
  });
});
