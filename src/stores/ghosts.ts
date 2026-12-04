'use client';
/**
 * Ghost hunt progress (requirements 5.1, 5.3, 5.7).
 * Persisted in localStorage `hg:ghosts` as `{ v: 1, caught: string[] }`; unknown ids and malformed values are
 * ignored. When storage is blocked, progress lives in memory for the session (`persistent: false`).
 */
import { create } from 'zustand';
import { sound } from '@/sound';
import { GHOST_COUNT, GHOST_IDS, isGhostId, type GhostId } from '@/haunted/ghosts/registry';

export { GHOST_IDS, GHOSTS_BY_LOCATION, type GhostId } from '@/haunted/ghosts/registry';

export const GHOSTS_STORAGE_KEY = 'hg:ghosts';
export const GHOST_TOTAL = GHOST_COUNT;
/** Delay between the catch sting and the unlock sting so they don't mask each other. */
export const UNLOCK_STING_DELAY_MS = 450;

interface GhostStoreState {
  caught: GhostId[];
  /** all 7 caught */
  unlocked: boolean;
  /** storage has been read */
  hydrated: boolean;
  /** false when localStorage is unavailable (progress kept in memory only) */
  persistent: boolean;
  /** last catch, for HUD feedback */
  lastCaught: { id: GhostId; at: number } | null;
  hydrate: () => void;
  /** Idempotent. Returns true when the ghost was newly caught. */
  catchGhost: (id: string) => boolean;
  /** Demo shortcut (`?demo=unlock`): marks every ghost caught, silently. */
  unlockAll: () => void;
  reset: () => void;
}

/** Normalises any stored value into registry-ordered unique ghost ids. */
export function parseGhosts(raw: string | null): GhostId[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object') return [];
    const obj = v as { v?: unknown; caught?: unknown };
    if (obj.v !== undefined && obj.v !== 1) return [];
    if (!Array.isArray(obj.caught)) return [];
    const set = new Set(obj.caught.filter(isGhostId));
    return GHOST_IDS.filter((id) => set.has(id));
  } catch {
    return [];
  }
}

export function serializeGhosts(caught: readonly GhostId[]): string {
  return JSON.stringify({ v: 1, caught });
}

function readStorage(): { caught: GhostId[]; persistent: boolean } {
  try {
    const raw = window.localStorage.getItem(GHOSTS_STORAGE_KEY);
    return { caught: parseGhosts(raw), persistent: true };
  } catch {
    return { caught: [], persistent: false };
  }
}

function writeStorage(caught: readonly GhostId[]): boolean {
  try {
    window.localStorage.setItem(GHOSTS_STORAGE_KEY, serializeGhosts(caught));
    return true;
  } catch {
    return false;
  }
}

const ordered = (ids: Iterable<GhostId>) => {
  const set = new Set(ids);
  return GHOST_IDS.filter((id) => set.has(id));
};

export const useGhostStore = create<GhostStoreState>((set, get) => ({
  caught: [],
  unlocked: false,
  hydrated: false,
  persistent: true,
  lastCaught: null,
  hydrate: () => {
    if (typeof window === 'undefined') return;
    const { caught, persistent } = readStorage();
    // Keep anything caught in memory before hydration (e.g. storage blocked mid-session).
    const merged = ordered([...caught, ...get().caught]);
    set({ caught: merged, unlocked: merged.length >= GHOST_TOTAL, hydrated: true, persistent });
  },
  catchGhost: (id) => {
    if (!isGhostId(id)) return false;
    if (!get().hydrated) get().hydrate();
    const prev = get().caught;
    if (prev.includes(id)) return false;
    const caught = ordered([...prev, id]);
    const persistent = writeStorage(caught);
    const unlocked = caught.length >= GHOST_TOTAL;
    set({ caught, unlocked, persistent, lastCaught: { id, at: Date.now() } });
    sound.play('catch');
    if (unlocked) setTimeout(() => sound.play('unlock'), UNLOCK_STING_DELAY_MS);
    return true;
  },
  unlockAll: () => {
    const caught = [...GHOST_IDS];
    const persistent = writeStorage(caught);
    set({ caught, unlocked: true, hydrated: true, persistent });
  },
  reset: () => {
    let persistent = true;
    try {
      window.localStorage.removeItem(GHOSTS_STORAGE_KEY);
    } catch {
      persistent = false;
    }
    set({ caught: [], unlocked: false, persistent, lastCaught: null });
  },
}));

/** Caught ids without touching store state (safe during render): store value if hydrated, else storage. */
export function readCaughtSnapshot(): GhostId[] {
  const st = useGhostStore.getState();
  if (st.hydrated || typeof window === 'undefined') return st.caught;
  return ordered([...readStorage().caught, ...st.caught]);
}

export const selectCaughtCount = (s: GhostStoreState) => s.caught.length;
export const selectAllCaught = (s: GhostStoreState) => s.caught.length >= GHOST_TOTAL;
export const selectIsCaught = (id: string) => (s: GhostStoreState) => (s.caught as string[]).includes(id);
