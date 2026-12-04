import fc from 'fast-check';
import { parseView, withView } from './ViewSwitch';

describe('view query helpers', () => {
  it('parses only "list" as list', () => {
    expect(parseView('list')).toBe('list');
    expect(parseView('gallery')).toBe('gallery');
    expect(parseView(null)).toBe('gallery');
    expect(parseView('LIST')).toBe('gallery');
  });

  it('sets and removes view while keeping other params', () => {
    expect(withView('?gate=0', 'list')).toBe('?gate=0&view=list');
    expect(withView('?gate=0&view=list', 'gallery')).toBe('?gate=0');
    expect(withView('?view=list', 'gallery')).toBe('');
    expect(withView('', 'list')).toBe('?view=list');
  });

  it('round-trips through parseView', () => {
    fc.assert(
      fc.property(fc.constantFrom('gallery' as const, 'list' as const), fc.dictionary(fc.constantFrom('a', 'gate', 'focus'), fc.string()), (view, extra) => {
        const base = new URLSearchParams(extra).toString();
        const out = new URLSearchParams(withView(base, view));
        expect(parseView(out.get('view'))).toBe(view);
        for (const [k, v] of Object.entries(extra)) expect(out.get(k)).toBe(v);
      }),
    );
  });
});
