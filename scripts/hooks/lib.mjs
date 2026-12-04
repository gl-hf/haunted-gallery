// Shared helpers for Kiro hook commands. Hooks receive the event as JSON on STDIN.
import fs from 'node:fs';
import path from 'node:path';

export async function readStdinJson() {
  if (process.stdin.isTTY) return {};
  const chunks = [];
  try {
    for await (const c of process.stdin) chunks.push(c);
  } catch {
    return {};
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

const PATH_KEYS = new Set(['path', 'file_path', 'filePath', 'file', 'paths', 'files']);

/** Collect every file path mentioned in the hook event (field names differ between triggers). */
export function extractPaths(event) {
  const out = new Set();
  const visit = (v, key) => {
    if (typeof v === 'string') {
      if (PATH_KEYS.has(key) && v.length < 1024) out.add(v);
    } else if (Array.isArray(v)) {
      v.forEach((x) => visit(x, key));
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) visit(x, k);
    }
  };
  visit(event, '');
  return [...out];
}

/** Paths from argv (after the script name) + STDIN event, resolved and filtered to existing files in the repo. */
export async function targetFiles(root = process.cwd()) {
  const fromArgs = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const event = fromArgs.length ? {} : await readStdinJson();
  const candidates = [...fromArgs, ...extractPaths(event)];
  return candidates
    .map((p) => path.resolve(root, p))
    .filter((p) => p.startsWith(root) && fs.existsSync(p) && fs.statSync(p).isFile());
}

export const rel = (p, root = process.cwd()) => path.relative(root, p).split(path.sep).join('/');
