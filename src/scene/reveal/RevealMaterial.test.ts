import { Vector3 } from 'three';
import { REVEAL_LIGHT_OFF, createRevealMaterial, setRevealLight, updateReveal } from './RevealMaterial';

describe('RevealMaterial', () => {
  it('exposes the documented uniforms with defaults and property accessors', () => {
    const m = createRevealMaterial();
    for (const name of ['uMap', 'uHasMap', 'uReveal', 'uLineColor', 'uBaseColor', 'uOpacity', 'uTime', 'uGrid', 'uHaunted', 'uLight', 'uLightRadius', 'uAmbient']) {
      expect(m.uniforms[name]).toBeDefined();
    }
    expect(m.uReveal).toBe(0);
    updateReveal(m, 0.4, 2);
    expect(m.uniforms.uReveal.value).toBe(0.4);
    expect(m.uniforms.uTime.value).toBe(2);
    expect(m.toneMapped).toBe(false);
    expect(m.transparent).toBe(true);
    expect(m.fog).toBe(true);
    m.dispose();
  });

  it('gives every instance its own uniform values', () => {
    const a = createRevealMaterial();
    const b = createRevealMaterial();
    a.uLineColor.setRGB(1, 0, 0);
    expect(b.uLineColor.r).toBe(1);
    expect(b.uLineColor.g).toBe(1);
    expect(a.uLight).not.toBe(b.uLight);
  });

  it('moves the haunted light pool and turns it off with null', () => {
    const m = createRevealMaterial();
    setRevealLight(m, new Vector3(1, 2, 3), 2.5);
    expect(m.uLight.toArray()).toEqual([1, 2, 3]);
    expect(m.uLightRadius).toBe(2.5);
    setRevealLight(m, null);
    expect(m.uLight.toArray()).toEqual([...REVEAL_LIGHT_OFF]);
  });

  it('keeps the GLSL phase constants in sync with revealPhases()', () => {
    const src = createRevealMaterial().fragmentShader;
    expect(src).toContain('smoothstep(0.0, 0.35, t)');
    expect(src).toContain('smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(0.55, 0.9, t))');
    expect(src).toContain('smoothstep(0.35, 0.5, t) * (1.0 - smoothstep(0.5, 0.8, t))');
    expect(src).toContain('smoothstep(0.5, 0.85, t)');
  });
});
