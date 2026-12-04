/**
 * Shared judge demo account. The real boundary is RLS (supabase/migrations/0002_judge_demo.sql); these checks
 * let the server actions explain a refusal instead of reporting "no longer exists" when RLS filters the row out.
 */
import type { AdminRole } from './auth';

export const DEMO_MESSAGES = {
  seedDelete: 'Demo account: the original exhibition is protected and cannot be deleted. Try it on a work you added.',
  seedEdit: 'Demo account: the original exhibition is protected and cannot be edited. Add your own work and edit that.',
  secret: 'Demo account: secret works are reserved for the ghost hunt.',
} as const;

export type DemoAction = 'delete' | 'edit';

/** Message to return when a demo admin targets a protected seed row, or null when the action may proceed. */
export function demoSeedBlock(role: AdminRole, row: { is_seed?: boolean | null } | null | undefined, action: DemoAction): string | null {
  if (role !== 'demo' || !row?.is_seed) return null;
  return action === 'delete' ? DEMO_MESSAGES.seedDelete : DEMO_MESSAGES.seedEdit;
}
