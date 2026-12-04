#!/usr/bin/env node
// Kiro hook: runs a named project check and prints only a short tail on failure so the agent gets actionable output.
// Usage: node scripts/hooks/run-checks.mjs test|typecheck|tokens
import { spawnSync } from 'node:child_process';

const CHECKS = {
  test: ['npx', ['vitest', 'run', '--reporter=dot']],
  typecheck: ['npx', ['tsc', '--noEmit']],
  tokens: ['node', ['scripts/hooks/token-guard.mjs', '--all']],
};

const name = process.argv[2];
const check = CHECKS[name];
if (!check) {
  console.error(`run-checks: unknown check "${name}" (use: ${Object.keys(CHECKS).join(', ')})`);
  process.exit(2);
}
const [cmd, args] = check;
const r = spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 32 * 1024 * 1024 });
const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split(/\r?\n/);
if (r.status !== 0) {
  console.error(out.slice(-60).join('\n'));
  console.error(`\n${name}: FAILED — fix the problems above before continuing.`);
  process.exit(1);
}
console.log(`${name}: ok`);
