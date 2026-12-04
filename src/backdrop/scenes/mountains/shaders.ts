/**
 * GLSL for the mountains backdrop. Colours are sRGB float literals (textures are sampled raw, output is written as-is).
 * Noise: one 256² tiling DataTexture whose RGBA channels hold value noise with 8/16/32/64 cells per repeat, so one tap
 * is a 4-octave fbm and every lookup is periodic (seamless pan). Layer outputs are premultiplied alpha.
 *
 * Performance: software GL (and many iGPUs) evaluate both sides of a branch, so day/night work is selected with
 * compile-time variants instead of `if (uNight …)`: SKY_DAY | SKY_MIX | SKY_NIGHT, GRADE (night grading on),
 * NIGHT_EXTRAS (stars + moon). The scene swaps variants only when the night value crosses 0 / 1.
 */

export const QUAD_VERT = /* glsl */ `
varying vec2 vPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xy;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/** Up to eight axis-aligned rects (x0, x1, y0, y1) in world units, one draw call. */
export const RECTS_VERT = /* glsl */ `
attribute vec2 aCorner;
attribute float aIdx;
uniform vec4 uRects[8];
varying vec2 vPos;
void main() {
  vec4 r = uRects[int(aIdx + 0.5)];
  vPos = vec2(mix(r.x, r.y, aCorner.x), mix(r.z, r.w, aCorner.y));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 0.0, 1.0);
}
`;

const NOISE = /* glsl */ `
uniform sampler2D uNoise;
float fbmT(vec2 p) { return dot(texture2D(uNoise, p), vec4(0.5, 0.27, 0.15, 0.08)); }
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

/** Night grade: desaturate, tint with moonlight, lift shadows to blue; warm sun rims become cold moon rims. */
const GRADE_FN = /* glsl */ `
vec3 gradeNight(vec3 c, float gain, vec3 lift, float rim, float night) {
#ifdef GRADE
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 n = mix(c, vec3(l), 0.55) * vec3(0.62, 0.71, 0.88) * gain + lift;
  n += clamp((c.r - c.b) * 2.2, 0.0, 1.0) * smoothstep(0.55, 0.85, l) * rim * vec3(0.62, 0.72, 0.92);
  return mix(c, n, night);
#else
  return c;
#endif
}
`;

/* ------------------------------------------------------------------------------------------------ back pass */

/**
 * Everything behind the cliff in one opaque pass, composited front to back: mid range → haze band → far range →
 * sky (+ stars and moon at night). No blending, no discard.
 */
export const BACK_FRAG = /* glsl */ `
${NOISE}
${GRADE_FN}
uniform sampler2D uDay;
uniform sampler2D uNightTex;
uniform vec4 uRect;      // sky: tile width, y0, height, u offset
uniform float uShiftY;
uniform float uNight;
uniform float uTime;
uniform sampler2D uFarTex;
uniform vec4 uFarRect;
uniform float uFarShiftY;
uniform sampler2D uMidTex;
uniform vec4 uMidRect;
uniform float uMidShiftY;
uniform vec4 uGradeFar;  // gain, lift r, g, b
uniform vec4 uGradeMid;
uniform vec2 uRim;       // moon rim far, mid
uniform vec4 uBand;      // centre y, half height, tile width, u offset
uniform vec3 uBandDay;
uniform vec3 uBandNight;
uniform vec3 uBandAlpha; // day, night, seed
uniform float uBandShiftY;
varying vec2 vPos;

vec3 skyColour(float y) {
  float u = vPos.x / uRect.x + 0.5 + uRect.w;
  float v = (y - uRect.y) / uRect.z;
#if defined(SKY_DAY)
  vec3 col = texture2D(uDay, vec2(u, v)).rgb;
#elif defined(SKY_NIGHT)
  vec3 col = texture2D(uNightTex, vec2(u, v)).rgb;
#else
  vec3 col = mix(texture2D(uDay, vec2(u, v)).rgb, texture2D(uNightTex, vec2(u, v)).rgb, uNight);
#endif
#ifdef NIGHT_EXTRAS
  float extras = smoothstep(0.5, 1.0, uNight);
  float above = smoothstep(0.0, 0.18, y);
  // stars: one hash per cell (periodic over the tile) gives presence, position, brightness and twinkle;
  // the brightest 2 % get a larger core and a halo
  vec2 g = vec2(u * 300.0, v * 126.0);
  vec2 cell = floor(g);
  cell.x = mod(cell.x, 300.0);
  float h = hash12(cell);
  vec2 pos = fract(vec2(h * 37.13, h * 91.71)) * 0.7 + 0.15;
  float d = length(fract(g) - pos);
  float b = max(h - 0.7, 0.0) / 0.3;
  float tw = 0.6 + 0.4 * sin(uTime * (0.8 + 2.5 * fract(h * 13.7)) + h * 60.0);
  float big = step(0.985, h);
  float s = b * b * tw * (smoothstep(0.2 + big * 0.12, 0.0, d) + big * exp(-d * 7.0) * 0.35);
  col += vec3(0.92, 0.94, 1.0) * s * above * extras;
#endif
  return col;
}

void main() {
  // mid range (front); the textures' top rows are transparent and clamp upwards
  vec4 mid = texture2D(uMidTex, vec2(vPos.x / uMidRect.x + 0.5 + uMidRect.w, (vPos.y - uMidShiftY - uMidRect.y) / uMidRect.z));
  vec3 acc = gradeNight(mid.rgb / max(mid.a, 0.004), uGradeMid.x, uGradeMid.yzw, uRim.y, uNight) * mid.a;
  float cover = mid.a;
  // haze band between far and mid
  float yy = (vPos.y - uBandShiftY - uBand.x) / uBand.y;
  float n = fbmT(vec2(vPos.x / uBand.z + 0.5 + uBand.w + uTime * 0.0035, yy * 0.05 + uBandAlpha.z));
  float ba = exp(-yy * yy * 2.4) * smoothstep(0.3, 0.72, n) * mix(uBandAlpha.x, uBandAlpha.y, uNight);
  acc += (1.0 - cover) * mix(uBandDay, uBandNight, uNight) * ba;
  cover += (1.0 - cover) * ba;
  // far range
  vec4 far = texture2D(uFarTex, vec2(vPos.x / uFarRect.x + 0.5 + uFarRect.w, (vPos.y - uFarShiftY - uFarRect.y) / uFarRect.z));
  acc += (1.0 - cover) * gradeNight(far.rgb / max(far.a, 0.004), uGradeFar.x, uGradeFar.yzw, uRim.x, uNight) * far.a;
  cover += (1.0 - cover) * far.a;
  // sky
  acc += (1.0 - cover) * skyColour(vPos.y - uShiftY);
  gl_FragColor = vec4(acc, 1.0);
}
`;

/* ------------------------------------------------------------------------------------------------ birds */

export const BIRD_VERT = /* glsl */ `
attribute vec2 aCorner;
attribute float aIdx;
uniform vec4 uBirds[3]; // x, y, size, flap (-1..1)
varying vec2 vLocal;
varying float vFlap;
void main() {
  vec4 b = uBirds[int(aIdx + 0.5)];
  vLocal = aCorner;
  vFlap = b.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(b.xy + aCorner * b.z, 0.0, 1.0);
}
`;

export const BIRD_FRAG = /* glsl */ `
uniform float uAlpha;
uniform float uLine;    // stroke half width in local units
varying vec2 vLocal;
varying float vFlap;
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  vec2 q = vec2(abs(vLocal.x), vLocal.y);
  vec2 mid = vec2(0.45, 0.22 + 0.3 * vFlap);
  float d = min(sdSeg(q, vec2(0.0, -0.08), mid), sdSeg(q, mid, vec2(0.95, 0.05 + 0.6 * vFlap)));
  float a = smoothstep(uLine * 2.0, 0.0, d - uLine * 0.4) * uAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.25, 0.22, 0.27) * a, a);
}
`;

/* ------------------------------------------------------------------------------------------------ land layers */

/** A tiled land layer (or the FEATURE cliff), optional haze band composited in front (BAND_FRONT) or behind (BAND_BACK). */
export const LAYER_FRAG = /* glsl */ `
${NOISE}
${GRADE_FN}
uniform sampler2D uTex;
uniform vec4 uRect;      // width, y0, height, u offset (tiled) | centre x (FEATURE)
uniform float uShiftY;
uniform float uNight;
uniform vec3 uNightLift;
uniform float uNightGain;
uniform float uMoonRim;
uniform float uTime;
#if defined(BAND_FRONT) || defined(BAND_BACK)
uniform vec4 uBand;      // centre y, half height, tile width, u offset
uniform vec3 uBandDay;
uniform vec3 uBandNight;
uniform vec3 uBandAlpha; // day, night, seed
uniform float uBandShiftY;
#endif
varying vec2 vPos;

void main() {
  float y = vPos.y - uShiftY;
#ifdef FEATURE
  float u = (vPos.x - uRect.w) / uRect.x + 0.5;
#else
  float u = vPos.x / uRect.x + 0.5 + uRect.w;
#endif
  float v = (y - uRect.y) / uRect.z;
  vec4 t = texture2D(uTex, vec2(u, v)) * step(v, 1.0);
  vec4 outC = vec4(gradeNight(t.rgb / max(t.a, 0.004), uNightGain, uNightLift, uMoonRim, uNight) * t.a, t.a);
#if defined(BAND_FRONT) || defined(BAND_BACK)
  float yy = (vPos.y - uBandShiftY - uBand.x) / uBand.y;
  float n = fbmT(vec2(vPos.x / uBand.z + 0.5 + uBand.w + uTime * 0.0035, yy * 0.05 + uBandAlpha.z));
  float ba = exp(-yy * yy * 2.4) * smoothstep(0.3, 0.72, n) * mix(uBandAlpha.x, uBandAlpha.y, uNight);
  vec4 b = vec4(mix(uBandDay, uBandNight, uNight) * ba, ba);
#endif
#ifdef BAND_FRONT
  outC = b + outC * (1.0 - b.a);
#endif
#ifdef BAND_BACK
  outC = outC + b * (1.0 - outC.a);
#endif
  if (outC.a < 0.004) discard;
  gl_FragColor = outC;
}
`;

/* ------------------------------------------------------------------------------------------------ waterfall */

/**
 * Animated water over the cliff, on a small quad covering FALLS.mask: the falling sheet (noise stretched ~1:10 and
 * scrolled in time-of-flight, so it accelerates downwards), white edges and lip, aerated foot, and churning foam in
 * the plunge pool. Night keeps a cool moonlit sheen on the streak cores.
 */
export const WATER_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uMask;
uniform vec4 uMaskRect;  // x0, y0, x1, y1 (feature coords)
uniform vec4 uFalls;     // x, lipY, poolY, pool half width
uniform vec3 uFallsW;    // top half width, bottom half width, pool half height
uniform vec2 uOrigin;    // feature centre x, vertical parallax shift
uniform float uNight;
uniform float uTime;
varying vec2 vPos;
void main() {
  vec2 lp = vec2(vPos.x - uOrigin.x, vPos.y - uOrigin.y);
  float m = texture2D(uMask, (lp - uMaskRect.xy) / (uMaskRect.zw - uMaskRect.xy)).r;
  if (m < 0.004) discard;
  float across = lp.x - uFalls.x;
  float fallT = clamp((uFalls.y - lp.y) / (uFalls.y - uFalls.z), 0.0, 1.0);
  float hw = mix(uFallsW.x, uFallsW.y, pow(fallT, 0.85));
  float tau = sqrt(fallT);
  vec2 p = vec2(across * 3.1, tau * 0.12 - uTime * 0.09);
  vec4 nz = texture2D(uNoise, p);
  vec4 nz2 = texture2D(uNoise, p * vec2(1.7, 1.4) + vec2(0.37, -uTime * 0.05));
  float streak = nz.b * 0.55 + nz2.a * 0.3 + nz.g * 0.15;
  float core = smoothstep(0.42, 0.76, streak);
  float edge = smoothstep(0.55, 1.0, abs(across) / hw);
  float lip = smoothstep(0.07, 0.0, fallT);
  float aer = smoothstep(0.55, 1.0, fallT);
  vec3 shadowW = mix(vec3(0.53, 0.72, 0.8), vec3(0.2, 0.28, 0.43), uNight);
  vec3 brightW = mix(vec3(0.95, 0.98, 0.99), vec3(0.74, 0.82, 0.98), uNight);
  vec3 wc = mix(shadowW, brightW, clamp(0.2 + core * 0.8 + edge * 0.55 + lip + aer * 0.55, 0.0, 1.0));
  wc += vec3(0.81, 0.88, 1.0) * core * 0.16 * uNight;
  float wa = m * (0.82 + 0.18 * core) * (1.0 - edge * 0.2);
  // plunge pool
  float pool = smoothstep(uFalls.z + 0.012, uFalls.z - 0.004, lp.y);
  vec2 q = vec2(across / uFalls.w, (lp.y - uFalls.z) / uFallsW.z);
  float r = length(q);
  float churn = texture2D(uNoise, vec2(across * 2.4 + 0.08 * sin(uTime * 0.5), (lp.y - uFalls.z) * 10.0 - uTime * 0.06)).b;
  float foam = smoothstep(0.45, 0.68, churn) * (1.0 - smoothstep(0.3, 1.0, r)) + (1.0 - smoothstep(0.0, 0.5, r)) * 0.95;
  vec3 poolC = mix(mix(vec3(0.38, 0.6, 0.68), vec3(0.12, 0.18, 0.31), uNight), brightW, clamp(foam, 0.0, 1.0));
  wc = mix(wc, poolC, pool);
  wa = clamp(mix(wa, m, pool), 0.0, 1.0);
  gl_FragColor = vec4(wc * wa, wa);
}
`;

/* ------------------------------------------------------------------------------------------------ mist plume */

export const PLUME_FRAG = /* glsl */ `
${NOISE}
uniform vec3 uCenter;   // falls x, pool y, vertical parallax shift
uniform float uNight;
uniform float uTime;
varying vec2 vPos;
void main() {
  float dx = vPos.x - uCenter.x;
  float rise = vPos.y - uCenter.z - uCenter.y;
  float spread = 0.06 + max(rise, 0.0) * 0.7;
  float prof = exp(-(dx * dx) / (spread * spread)) * smoothstep(-0.03, 0.012, rise) * exp(-max(rise, 0.0) * 7.0);
  // veil hugging the lower part of the falling sheet
  float veil = exp(-(dx * dx) / 0.003) * smoothstep(-0.02, 0.04, rise) * (1.0 - smoothstep(0.06, 0.22, rise)) * 0.32;
  vec2 p = vec2(dx * 1.7 + uTime * 0.004, rise * 1.1 - uTime * 0.028);
  vec4 nz = texture2D(uNoise, p);
  float n = dot(nz, vec4(0.42, 0.3, 0.18, 0.1));
  float n2 = dot(nz.gbar, vec4(0.4, 0.3, 0.2, 0.1)); // decorrelated octave mix: a second, finer layer of puffs
  float mist = prof * (0.3 + smoothstep(0.36, 0.7, n) * 0.75 + smoothstep(0.5, 0.8, n2) * 0.25) + veil;
  vec3 col = mix(vec3(0.98, 0.98, 0.97), vec3(0.6, 0.68, 0.86), uNight);
  float a = clamp(mist, 0.0, 1.0) * mix(0.75, 0.55, uNight);
  if (a < 0.004) discard;
  gl_FragColor = vec4(col * a, a);
}
`;

/* ------------------------------------------------------------------------------------------------ night extras */

/** Moon disc (soft maria, faint terminator) with a halo, on a sprite quad centred on the moon. Additive. */
export const MOON_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uMoon;     // centre x, y, visibility
uniform float uUnitPx;
uniform float uHalf;    // quad half size
varying vec2 vPos;
void main() {
  vec2 md = vPos - uMoon.xy;
  float d = length(md);
  float r = 0.03;
  float fade = 1.0 - smoothstep(uHalf * 0.6, uHalf, d);
  vec3 halo = vec3(0.62, 0.71, 0.88) * (exp(-d * 15.0) * 0.42 + exp(-d * 5.0) * 0.14) * fade;
  float disc = smoothstep(r, r - 1.5 * uUnitPx, d);
  float maria = dot(texture2D(uNoise, md * 2.2 + 0.31), vec4(0.5, 0.27, 0.15, 0.08));
  vec3 moon = vec3(0.953, 0.937, 0.878) * mix(0.8, 1.02, smoothstep(0.35, 0.7, maria));
  moon *= 1.0 - 0.22 * smoothstep(0.0, r, dot(md, vec2(0.7, 0.7)));
  // the disc replaces what is behind it: additive halo + (moon - halo) inside the disc, alpha = disc
  vec3 c = mix(halo, moon, disc) * uMoon.z;
  gl_FragColor = vec4(c, disc * uMoon.z);
}
`;

export const GHOST_VERT = /* glsl */ `
attribute vec2 aCorner;
attribute float aIdx;
uniform vec4 uGhosts[3]; // x, y, size, alpha
varying vec2 vLocal;
varying float vAlpha;
varying float vIdx;
void main() {
  vec4 g = uGhosts[int(aIdx + 0.5)];
  vLocal = aCorner * 1.6;
  vAlpha = g.w;
  vIdx = aIdx;
  gl_Position = projectionMatrix * viewMatrix * vec4(g.xy + aCorner * g.z * 1.6, 0.0, 1.0);
}
`;

/** Original Kiro-style ghost: rounded body, wavy hem, two oval eyes, faint purple glow. */
export const GHOST_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vLocal;
varying float vAlpha;
varying float vIdx;
void main() {
  vec2 p = vLocal;
  float hem = -0.58 + 0.07 * sin(p.x * 10.0 + uTime * 2.4 + vIdx * 2.0);
  float dCirc = length(p - vec2(0.0, 0.1)) - 0.55;
  float dBox = max(abs(p.x) - 0.55, max(p.y - 0.1, hem - p.y));
  float d = min(dCirc, dBox);
  float body = smoothstep(0.05, -0.05, d);
  vec2 e1 = (p - vec2(-0.19, 0.13)) / vec2(0.085, 0.13);
  vec2 e2 = (p - vec2(0.19, 0.13)) / vec2(0.085, 0.13);
  float eyes = smoothstep(1.1, 0.9, min(length(e1), length(e2)));
  float glow = exp(-max(d, 0.0) * 5.0) * 0.45 * (1.0 - body);
  vec3 col = mix(vec3(0.96, 0.96, 1.0), vec3(0.12, 0.09, 0.2), eyes);
  vec3 outC = col * body + vec3(0.62, 0.45, 0.95) * glow;
  float a = (body + glow * 0.8) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(outC * vAlpha, a);
}
`;

export const FIREFLY_VERT = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform float uSpan;
uniform float uShift;
uniform float uPx;      // device px per screen unit
uniform float uNight;
varying float vA;
void main() {
  float t = uTime;
  float x = aSeed.x * uSpan + 0.05 * sin(t * 0.23 + aSeed.y * 20.0) + 0.03 * sin(t * 0.61 + aSeed.z * 13.0);
  x = mod(x - uShift + uSpan * 0.5, uSpan) - uSpan * 0.5;
  float y = -0.47 + aSeed.y * aSeed.y * 0.3 + 0.025 * sin(t * 0.37 + aSeed.x * 30.0) + 0.012 * sin(t * 1.1 + aSeed.z * 9.0);
  float blink = 0.5 + 0.5 * sin(t * (0.9 + aSeed.z * 1.8) + aSeed.x * 40.0);
  vA = (0.25 + 0.75 * smoothstep(0.3, 0.95, blink)) * smoothstep(0.5, 1.0, uNight);
  gl_PointSize = uPx * (0.011 + 0.009 * aSeed.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(x, y, 0.0, 1.0);
}
`;

export const FIREFLY_FRAG = /* glsl */ `
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float g = exp(-d * d * 5.0) * 0.55 + smoothstep(0.28, 0.0, d);
  float a = g * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.5) * a, a);
}
`;
