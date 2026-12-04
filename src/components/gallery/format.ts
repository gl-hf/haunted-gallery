/**
 * Server-safe formatting helpers. (`pad2` in ui/primitives lives in a 'use client' module,
 * so server components cannot call it.)
 */
export const pad2 = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

export function worksCount(n: number): string {
  return `${n} ${n === 1 ? 'WORK' : 'WORKS'}`;
}

export function worksCaption(n: number): string {
  return `${worksCount(n)} — TAP TO OPEN`;
}
