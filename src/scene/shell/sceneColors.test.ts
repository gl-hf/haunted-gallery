import { Color } from 'three';
import { parseCssColor, sceneColors } from './sceneColors';

const srgbHex = (c: Color) => c.getHexString('srgb');

describe('parseCssColor', () => {
  it('parses hex (3/6/8 digits) with alpha', () => {
    expect(srgbHex(parseCssColor('#f2f2f0')!.color)).toBe('f2f2f0');
    expect(srgbHex(parseCssColor(' #fff ')!.color)).toBe('ffffff');
    const eight = parseCssColor('#11111080')!;
    expect(srgbHex(eight.color)).toBe('111110');
    expect(eight.alpha).toBeCloseTo(128 / 255, 3);
  });

  it('parses rgb()/rgba() in comma and space syntax', () => {
    const a = parseCssColor('rgba(17, 17, 16, 0.35)')!;
    expect(srgbHex(a.color)).toBe('111110');
    expect(a.alpha).toBeCloseTo(0.35);
    const b = parseCssColor('rgb(242 242 240 / 25%)')!;
    expect(srgbHex(b.color)).toBe('f2f2f0');
    expect(b.alpha).toBeCloseTo(0.25);
    expect(parseCssColor('rgb(1, 2, 3)')!.alpha).toBe(1);
  });

  it('returns null for empty or unknown values', () => {
    expect(parseCssColor('')).toBeNull();
    expect(parseCssColor('   ')).toBeNull();
    expect(parseCssColor('not-a-colour')).toBeNull();
    expect(parseCssColor('rgb(1)')).toBeNull();
  });
});

describe('sceneColors', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('style');
  });

  it('reads tokens from the root element and exposes rgba opacity', () => {
    const root = document.documentElement;
    root.style.setProperty('--hall-wall', '#fafaf8');
    root.style.setProperty('--lattice', 'rgba(17, 17, 16, 0.35)');
    const c = sceneColors();
    expect(srgbHex(c.hallWall)).toBe('fafaf8');
    expect(c.opacity.hallWall).toBe(1);
    expect(srgbHex(c.lattice)).toBe('111110');
    expect(c.opacity.lattice).toBeCloseTo(0.35);
  });

  it('falls back to grey for missing tokens and returns fresh objects', () => {
    const a = sceneColors();
    const b = sceneColors();
    expect(a.bg).toBeInstanceOf(Color);
    expect(a.bg).not.toBe(b.bg);
    expect(a.opacity.bg).toBe(1);
  });
});
