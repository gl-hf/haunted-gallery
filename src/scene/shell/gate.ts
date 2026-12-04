/**
 * Pure logic for the EntryGate (preloader glyphs, skip rules, timings) plus the inline boot
 * script that hides the server-rendered overlay before first paint when the gate will be skipped.
 */

export const GATE_STORAGE_KEY = 'hg:entered';
export const SOUND_PREF_KEY = 'hg:sound';
export const GLYPHS = '=-+';
export const GLYPH_COUNT = 10;
/** The glyph every position settles to (a dash line that becomes the exit hairline). */
export const SETTLED_GLYPH = '-';

export const GATE_TIMING = {
  /** Preloader glyph re-scramble interval. */
  tickMs: 60,
  minPreloadMs: 1400,
  minPreloadReducedMs: 400,
  /** Give up waiting for scenes after this. */
  capMs: 6000,
  /** pending must stay 0 this long (bridges gaps between a dynamic chunk and its Canvas mounting). */
  idleDebounceMs: 200,
  /** Final settle of the glyph line once everything is ready. */
  settleMs: 250,
  leaveMs: 600,
  leaveReducedMs: 200,
} as const;

/** `length` random glyphs from "=-+". `rand` returns [0, 1) like Math.random. */
export function scrambleGlyphs(rand: () => number, length: number = GLYPH_COUNT): string {
  const n = Math.max(0, Math.floor(length));
  let out = '';
  for (let i = 0; i < n; i++) {
    const r = rand();
    const idx = Math.min(GLYPHS.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * GLYPHS.length)));
    out += GLYPHS[idx];
  }
  return out;
}

/**
 * Settles a glyph line from the centre outwards: the `round(amount * length)` positions closest
 * to the centre become `SETTLED_GLYPH`. amount 0 → unchanged, 1 → all dashes.
 */
export function settleGlyphs(line: string, amount: number): string {
  const n = line.length;
  const a = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 1;
  const count = Math.round(a * n);
  if (count === 0) return line;
  const centre = (n - 1) / 2;
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => Math.abs(i - centre) - Math.abs(j - centre) || i - j);
  const settled = new Set(order.slice(0, count));
  let out = '';
  for (let i = 0; i < n; i++) out += settled.has(i) ? SETTLED_GLYPH : line[i];
  return out;
}

export interface GateSkipInput {
  /** sessionStorage['hg:entered'] */
  entered: string | null;
  /** location.search, e.g. "?gate=0" */
  search: string;
  pathname: string;
}

/** Skip when already entered this session, `?gate=0`, or anywhere under /admin. */
export function shouldSkipGate({ entered, search, pathname }: GateSkipInput): boolean {
  if (entered === '1') return true;
  if (new URLSearchParams(search).get('gate') === '0') return true;
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

/** Reads the live browser state for `shouldSkipGate` (storage may throw in privacy modes). */
export function readGateSkipInput(pathname?: string): GateSkipInput {
  let entered: string | null = null;
  try {
    entered = window.sessionStorage.getItem(GATE_STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
  return { entered, search: window.location.search, pathname: pathname ?? window.location.pathname };
}

export function markEntered(): void {
  try {
    window.sessionStorage.setItem(GATE_STORAGE_KEY, '1');
  } catch {
    /* storage blocked: the gate will show again next load */
  }
}

export function prefersSoundFromLastVisit(): boolean {
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) === 'on';
  } catch {
    return false;
  }
}

/**
 * Inline script rendered (server + hydration only) right before the overlay. Mirrors
 * `shouldSkipGate`; sets `<html data-gate="skip">` so CSS hides the overlay before first paint.
 */
export const gateBootScript = `(function(){try{var d=document.documentElement,p=location.pathname,e=null;try{e=sessionStorage.getItem('${GATE_STORAGE_KEY}')}catch(_){}if(e==='1'||new URLSearchParams(location.search).get('gate')==='0'||p==='/admin'||p.indexOf('/admin/')===0){d.dataset.gate='skip'}}catch(_){}})();`;
