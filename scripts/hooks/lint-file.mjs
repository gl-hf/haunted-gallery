#!/usr/bin/env node
// Kiro hook: runs `eslint --fix` on the saved TypeScript file(s) and reports remaining problems to the agent.
import { spawnSync } from 'node:child_process';
import { rel, targetFiles } from './lib.mjs';

const files = (await targetFiles()).filter((f) => /\.(ts|tsx|mjs)$/.test(f) && !/[\\/](node_modules|\.next|refs)[\\/]/.test(f));
if (!files.length) {
  console.log('lint-file: nothing to lint');
  process.exit(0);
}
// Files are validated to exist inside the repo (targetFiles); quote them because Windows needs a shell to run npx.
const quoted = files.map((f) => `"${f.replace(/"/g, '')}"`);
const r = spawnSync(`npx eslint --fix --max-warnings=0 ${quoted.join(' ')}`, { stdio: 'pipe', encoding: 'utf8', shell: true });
if (r.status !== 0) {
  console.error(r.stdout || r.stderr);
  console.error(`lint-file: fix the ESLint problems above in ${files.map((f) => rel(f)).join(', ')}`);
  process.exit(1);
}
console.log(`lint-file: ok (${files.map((f) => rel(f)).join(', ')})`);
