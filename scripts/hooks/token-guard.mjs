#!/usr/bin/env node
// Kiro hook: flags raw colours (hex / rgb() / hsl()) in UI code outside src/styles/tokens.css.
// Usage: STDIN hook event | node scripts/hooks/token-guard.mjs        (checks the saved file)
//        node scripts/hooks/token-guard.mjs --all                      (scans src/)
//        node scripts/hooks/token-guard.mjs path/to/file.tsx
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rel, targetFiles } from './lib.mjs';

/** Files where raw colours are legitimate. */
export const ALLOW = [
  /^src\/styles\/tokens\.css$/,
  /^src\/components\/site\/themeColor\.ts$/, // viewport.themeColor cannot read CSS variables
  /\.svg$/,
  /\.test\.(ts|tsx)$/,
  /^scripts\//,
];

const CHECKED = /^src\/.*\.(tsx|ts|css)$/;
const COLOUR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?)\(\s*\d/g;

/** Lines to ignore: GLSL numeric colours, comments that explain a token, explicit opt-out. */
function ignorable(line) {
  return /token-guard-ignore/.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line);
}

export function findRawColours(source, file) {
  const rf = file.split(path.sep).join('/');
  if (!CHECKED.test(rf) || ALLOW.some((r) => r.test(rf))) return [];
  const hits = [];
  source.split(/\r?\n/).forEach((line, i) => {
    if (ignorable(line)) return;
    for (const m of line.matchAll(COLOUR)) {
      // `#` followed by a word char that is not part of the hex run (e.g. href="#main") is not a colour
      const next = line[m.index + m[0].length] ?? '';
      if (m[0].startsWith('#') && /[\w-]/.test(next)) continue;
      hits.push({ line: i + 1, match: m[0], text: line.trim() });
    }
  });
  return hits;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

async function main() {
  const root = process.cwd();
  const files = process.argv.includes('--all') ? walk(path.join(root, 'src')) : await targetFiles(root);
  let total = 0;
  for (const f of files) {
    const r = rel(f, root);
    const hits = findRawColours(fs.readFileSync(f, 'utf8'), r);
    for (const h of hits) {
      total++;
      console.error(`${r}:${h.line}  raw colour ${h.match}  →  use a CSS variable from src/styles/tokens.css`);
    }
  }
  if (total) {
    console.error(`\ntoken-guard: ${total} raw colour(s). Add a token to src/styles/tokens.css and reference it with var(--…).`);
    process.exit(1);
  }
  console.log(`token-guard: ok (${files.length} file(s) checked)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
