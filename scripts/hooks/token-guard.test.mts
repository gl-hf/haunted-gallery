import { describe, expect, it } from 'vitest';
// @ts-expect-error — plain .mjs hook script without type declarations
import { findRawColours } from './token-guard.mjs';
// @ts-expect-error — plain .mjs hook script without type declarations
import { extractPaths } from './lib.mjs';

describe('token-guard hook', () => {
  it('flags raw hex and rgb colours in UI files', () => {
    const src = `.a { color: #fff; }\n.b { background: rgba(0, 0, 0, .5); }\n.c { color: var(--fg); }`;
    const hits = findRawColours(src, 'src/components/x.module.css');
    expect(hits.map((h: { match: string }) => h.match)).toEqual(['#fff', 'rgba(0']);
  });

  it('allows the token file, svg, tests and opt-out lines', () => {
    expect(findRawColours('--bg: #f2f2f0;', 'src/styles/tokens.css')).toEqual([]);
    expect(findRawColours('fill="#000"', 'src/app/icon.svg')).toEqual([]);
    expect(findRawColours("const c = '#fff'; // token-guard-ignore", 'src/x.ts')).toEqual([]);
  });

  it('does not treat anchors as colours', () => {
    expect(findRawColours('<a href="#main">skip</a>', 'src/app/layout.tsx')).toEqual([]);
    expect(findRawColours('<a href="#add-work">x</a>', 'src/app/a.tsx')).toEqual([]);
  });

  it('extracts file paths from hook events of any shape', () => {
    const paths = extractPaths({ hook_event_name: 'PostFileSave', tool_input: { path: 'src/a.tsx' }, files: ['src/b.css'] });
    expect(paths.sort()).toEqual(['src/a.tsx', 'src/b.css']);
  });
});
