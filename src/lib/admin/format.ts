/**
 * Server-safe copy of `pad2` from `@/components/ui/primitives` (that module is a client module,
 * so its functions cannot be called from server components).
 */
export const pad2 = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');
