/**
 * Mutation helpers for three.js objects held in hooks.
 *
 * three.js objects are mutable by design and R3F code updates them in effects and `useFrame`.
 * The React Compiler lint rule `react-hooks/immutability` rejects direct assignments to values
 * that came from hooks (`material.uniforms.uX.value = 1` on a `useMemo` result). Routing the
 * write through a function keeps the intent explicit and the linter quiet. Never call these
 * during render; effects and frame callbacks only.
 *
 * ```ts
 * useEffect(() => setUniforms(material, { uOpacity: o, uNear: n }), [material, o, n]);
 * useFrame(() => setUniform(material, 'uGrow', progress.current)); // no per-frame allocation
 * ```
 */
import type { ShaderMaterial } from 'three';

/** Sets one uniform value. Allocation-free: use this inside `useFrame`. */
export function setUniform(material: ShaderMaterial, name: string, value: unknown): void {
  const u = material.uniforms[name];
  if (u) u.value = value;
  else material.uniforms[name] = { value };
}

/** Sets `material.uniforms[name].value` for each entry (creating missing uniforms). Allocation-free for existing ones. */
export function setUniforms(material: ShaderMaterial, values: Record<string, unknown>): void {
  for (const name in values) {
    const u = material.uniforms[name];
    if (u) u.value = values[name];
    else material.uniforms[name] = { value: values[name] };
  }
}

/** `Object.assign` with a name that says what it is for (setters such as drei shaderMaterial uniforms run). */
export function assignProps<T extends object>(target: T, values: Partial<T>): T {
  return Object.assign(target, values);
}
