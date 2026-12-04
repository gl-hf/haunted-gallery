/**
 * GLSL for the Open space backdrop. Constants come from `config.ts` so the shaders and the TS layout agree.
 * GLSL1 style (three.js maps texture2D / gl_FragColor for WebGL2). Colours are float literals (no hex in src/).
 */
import {
  BACK_NOISE_SCALE,
  FAR_CELLS,
  FIELD,
  FRONT_NOISE_SCALE,
  LAYERS,
  MID_CELLS,
  PLANET,
  TURN,
  layerWidth,
} from './config';

const f = (n: number) => n.toFixed(5);
const W_BACK = layerWidth(LAYERS.back);
const W_FRONT = layerWidth(LAYERS.front);
const W_MID = layerWidth(LAYERS.mid);
const W_NEAR = layerWidth(LAYERS.near);

/** hashes (Dave Hoskins, sin-free) + value noise that repeats every `period` cells in x */
const NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
float pnoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 fr = p - i;
  vec2 w = fr * fr * (3.0 - 2.0 * fr);
  float x0 = mod(i.x, period);
  float x1 = mod(i.x + 1.0, period);
  float a = hash12(vec2(x0, i.y));
  float b = hash12(vec2(x1, i.y));
  float c = hash12(vec2(x0, i.y + 1.0));
  float d = hash12(vec2(x1, i.y + 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}
// fbm: each octave doubles frequency and period, so the sum keeps the x period. y offsets break up grid alignment.
float fbm4(vec2 p, float period) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 4; k++) {
    s += a * pnoise(p, period);
    p = p * 2.0 + vec2(0.0, 13.7);
    period *= 2.0;
    a *= 0.5;
  }
  return s / 0.9375;
}
float fbm5(vec2 p, float period) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 5; k++) {
    s += a * pnoise(p, period);
    p = p * 2.0 + vec2(0.0, 13.7);
    period *= 2.0;
    a *= 0.5;
  }
  return s / 0.96875;
}
`;

/** clip-space full-screen quad (PlaneGeometry(2, 2)) */
export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * One-off bake of the nebula density field (rendered once into a render target, and again after a context
 * restore). u ∈ [0,1) is one tile of the back layer for R/A and one tile of the front layer for G/B.
 * Output: R = back clouds, G = front wisps, B = dust lanes, A = bright cores / clusters.
 */
export const BAKE_FRAG = /* glsl */ `
varying vec2 vUv;
${NOISE}
const float TAU = 6.28318530718;
void main() {
  float u = vUv.x;
  float y = mix(${f(FIELD.yMin)}, ${f(FIELD.yMax)}, vUv.y);

  // a meandering river of nebula across the tile (periodic in u)
  float bandY = 0.07 + 0.14 * sin(TAU * u + 0.8) + 0.06 * sin(TAU * 2.0 * u + 2.1);
  float bandW = 0.27 + 0.08 * sin(TAU * u + 1.0);
  float band = exp(-pow((y - bandY) / bandW, 2.0));

  // back layer: domain-warped fbm
  float Pb = ${f(W_BACK * BACK_NOISE_SCALE)};
  vec2 pb = vec2(u * ${f(W_BACK)}, y) * ${f(BACK_NOISE_SCALE)};
  vec2 q = vec2(fbm4(pb, Pb), fbm4(pb + vec2(5.2, 1.3), Pb));
  vec2 r = vec2(fbm4(pb * 2.0 + 1.7 * q + vec2(1.7, 9.2), Pb * 2.0), fbm4(pb * 2.0 + 1.7 * q + vec2(8.3, 2.8), Pb * 2.0));
  float nb = fbm5(pb + 0.9 * r + 0.4 * q, Pb);
  float back = smoothstep(0.32, 0.78, nb) * mix(0.3, 1.0, band);
  back = clamp(back + 0.25 * band * smoothstep(0.2, 0.6, nb), 0.0, 1.0);

  // cores: hottest part of the back clouds + a few compact star clusters
  float core = smoothstep(0.6, 0.84, nb) * band;
  float cl = pnoise(pb * 3.0 + 2.0 * r, Pb * 3.0);
  core = max(core, pow(cl, 9.0) * 1.5 * mix(0.4, 1.0, band));

  // front layer: wispy ridged filaments
  float Pf = ${f(W_FRONT * FRONT_NOISE_SCALE)};
  vec2 pf = vec2(u * ${f(W_FRONT)}, y) * ${f(FRONT_NOISE_SCALE)};
  vec2 qf = vec2(fbm4(pf + vec2(2.4, 7.7), Pf), fbm4(pf + vec2(9.1, 3.3), Pf));
  // stretched vertically in noise space = long horizontal brush strokes (x scale untouched, so it still wraps)
  float nf = fbm5(vec2(pf.x, pf.y * 1.7) + 2.0 * qf, Pf);
  float ridge = 1.0 - abs(2.0 * nf - 1.0);
  float mask = smoothstep(0.38, 0.72, fbm4(pf * 0.5 + qf * 0.5 + vec2(3.0, 0.0), Pf * 0.5));
  float front = pow(ridge, 3.0) * mask * mix(0.5, 1.0, band);

  // dust lanes: thin dark ridges where the nebula is
  float nd = fbm4(vec2(pf.x, pf.y * 3.2) + 2.0 * qf + vec2(4.4, 0.7), Pf);
  float dr = 1.0 - abs(2.0 * nd - 1.0);
  // lane width and strength vary along the lane, and lanes break up, so they read as brushed smoke, not tubes
  float thick = fbm4(pf * 0.5 + vec2(7.1, 2.2), Pf * 0.5);
  float dust = smoothstep(mix(0.95, 0.8, thick), 0.985, dr);
  dust *= smoothstep(0.3, 0.65, thick) * smoothstep(0.2, 0.7, band + 0.3 * back) * smoothstep(0.35, 0.6, nb);
  dust = max(dust, 0.35 * smoothstep(0.7, 0.95, dr) * smoothstep(0.45, 0.7, thick) * band);

  gl_FragColor = vec4(back, front, dust, clamp(core, 0.0, 1.0));
}
`;

/**
 * Half-resolution cloud pass (rendered every frame into a render target): sky gradient and coloured nebula from the
 * baked field. The clouds are soft, so a quarter of the pixels is enough. Output: rgb = colour,
 * a = (1 − dust) · (0.5 + 0.5 · core), which the composite reads for star density (clusters) and dust dimming.
 */
export const CLOUDS_FRAG = /* glsl */ `
uniform sampler2D uField;
uniform float uAspect;
uniform float uTime;
uniform float uNight;
uniform vec2 uParBack;
uniform vec2 uParFront;
uniform vec3 uPhase; // back, front, mid tile phase (tiles·pan + drift, wrapped)
varying vec2 vUv;
const float TAU = 6.28318530718;
const float FIELD_Y0 = ${f(FIELD.yMin)};
const float FIELD_DY = ${f(FIELD.yMax - FIELD.yMin)};

float softTerrace(float x, float steps) {
  float t = x * steps;
  float i = floor(t);
  return (i + smoothstep(0.3, 0.7, t - i)) / steps;
}

void main() {
  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
  float n = uNight;

  // --- sample the baked field in two depth frames
  vec2 pb = p + uParBack;
  float ub = pb.x / ${f(W_BACK)} + uPhase.x;
  vec4 fb = texture2D(uField, vec2(ub, (pb.y - FIELD_Y0) / FIELD_DY));
  // density a little higher up: where it is thinner we are on a cloud's top edge (lit from above)
  float backUp = texture2D(uField, vec2(ub, (pb.y + 0.018 - FIELD_Y0) / FIELD_DY)).r;
  vec2 pf = p + uParFront;
  float uf = pf.x / ${f(W_FRONT)} + uPhase.y;
  vec4 ff = texture2D(uField, vec2(uf, (pf.y - FIELD_Y0) / FIELD_DY));
  float back = fb.r;
  float core = fb.a;
  float front = ff.g;
  float dust = ff.b;

  // large hue regions (periodic in u): 0 = rose, 0.5 = periwinkle, 1 = teal
  float hue = 0.5 + 0.32 * sin(TAU * ub + 1.7 * pb.y + 0.4) + 0.18 * sin(TAU * 3.0 * ub + 2.3);
  float hue2 = 0.5 + 0.5 * sin(TAU * 2.0 * uf - 2.0 * pf.y + 1.1);

  // --- sky: deep blue by day, near-black indigo by night
  float gy = vUv.y;
  vec3 skyD = mix(vec3(0.24, 0.31, 0.62), vec3(0.07, 0.12, 0.34), smoothstep(0.0, 1.0, gy));
  vec3 skyN = mix(vec3(0.04, 0.035, 0.11), vec3(0.012, 0.014, 0.05), smoothstep(0.0, 1.0, gy));
  vec3 col = mix(skyD, skyN, n);

  // --- back clouds: soft painted layers (day pastel rose / periwinkle / teal; night violet / deep teal)
  float b = mix(back, softTerrace(back, 5.0), 0.6);
  vec3 roseD = vec3(0.93, 0.62, 0.78), periD = vec3(0.66, 0.7, 0.95), tealD = vec3(0.45, 0.78, 0.82);
  vec3 roseN = vec3(0.42, 0.17, 0.55), periN = vec3(0.23, 0.11, 0.43), tealN = vec3(0.055, 0.35, 0.48);
  vec3 cRose = mix(roseD, roseN, n), cPeri = mix(periD, periN, n), cTeal = mix(tealD, tealN, n);
  vec3 cloud = mix(mix(cRose, cPeri, smoothstep(0.25, 0.55, hue)), cTeal, smoothstep(0.55, 0.85, hue));
  col = mix(col, cloud * mix(0.72, 1.0, b), b * mix(0.8, 0.75, n));
  col += cloud * b * b * mix(0.14, 0.12, n);
  // painted rim light on the upper edges of the cloud banks
  float rim = smoothstep(0.02, 0.12, back - backUp) * smoothstep(0.1, 0.4, back);
  col += mix(vec3(1.0, 0.86, 0.74), vec3(0.55, 0.62, 1.0), n) * rim * mix(0.22, 0.16, n);

  // --- front wisps: peach / blush highlights by day, lilac / cyan by night
  float fr = mix(front, softTerrace(front, 3.0), 0.45);
  vec3 cFD = mix(vec3(1.0, 0.86, 0.7), vec3(0.97, 0.78, 0.86), hue2);
  vec3 cFN = mix(vec3(0.6, 0.42, 0.92), vec3(0.25, 0.72, 0.85), hue2);
  col = mix(col, mix(cFD, cFN, n), fr * mix(0.6, 0.55, n));

  // --- dark dust lanes (deep blue-plum, crisp-ish edge)
  vec3 dustCol = mix(vec3(0.13, 0.12, 0.3), vec3(0.012, 0.01, 0.035), n);
  float du = smoothstep(0.1, 0.85, dust);
  col = mix(col, dustCol, du * mix(0.5, 0.8, n));

  // --- bright cores (slow breathing)
  float breathe = 0.9 + 0.1 * sin(uTime * 0.25 + TAU * ub);
  vec3 coreCol = mix(vec3(1.0, 0.93, 0.8), vec3(0.8, 0.86, 1.0), n);
  col += coreCol * core * core * mix(0.85, 1.1, n) * breathe * (1.0 - 0.7 * du);

  // night: a touch more contrast
  col = mix(col, col * col * 1.6, 0.25 * n);

  // alpha: how much the dust hides the stars behind it
  gl_FragColor = vec4(max(col, 0.0), 1.0 - 0.8 * du);
}
`;

/**
 * Full-resolution composite: upscaled clouds, far + mid hash-grid stars (kept pixel-sharp), shooting star, vignette
 * and grain.
 */
export const NEBULA_FRAG = /* glsl */ `
uniform sampler2D uClouds;
uniform sampler2D uField;
uniform float uAspect;
uniform float uTime;
uniform float uNight;
uniform float uPx;   // drawing-buffer px per view-height unit
uniform float uDpr;
uniform vec2 uParBack;
uniform vec2 uParMid;
uniform vec3 uPhase; // back, front, mid tile phase (tiles·pan + drift, wrapped)
uniform vec4 uShootA; // start xy (view units), dir xy
uniform vec4 uShootB; // progress, travel, trail, active
varying vec2 vUv;
${NOISE}
const float TAU = 6.28318530718;
const float FIELD_Y0 = ${f(FIELD.yMin)};
const float FIELD_DY = ${f(FIELD.yMax - FIELD.yMin)};

// one star per cell (centre kept away from the cell edge so the dot never clips)
float starCell(vec2 g, float period, float cellPx, float density, float radiusPx, out vec3 tint) {
  vec2 cell = floor(g);
  vec3 h = hash32(vec2(mod(cell.x, period), cell.y));
  tint = vec3(0.0);
  if (h.x > density) return 0.0;
  tint = mix(vec3(1.0, 0.9, 0.8), vec3(0.86, 0.9, 1.0), h.z);
  vec2 pos = 0.25 + 0.5 * h.yz;
  float d = length(g - cell - pos) * cellPx;
  float b = h.x / max(density, 1e-4);
  float tw = 0.6 + 0.4 * sin(uTime * (0.7 + 2.6 * h.y) + TAU * h.z);
  return exp(-d * d / (radiusPx * radiusPx)) * (0.2 + 0.8 * (1.0 - b) * (1.0 - b)) * tw;
}

void main() {
  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
  float n = uNight;
  vec4 cl = texture2D(uClouds, vUv);
  vec3 col = cl.rgb;

  // --- far stars (back frame, dense, denser inside the clusters baked in the field's alpha)
  vec2 pb = p + uParBack;
  float ub = pb.x / ${f(W_BACK)} + uPhase.x;
  float core = texture2D(uField, vec2(ub, (pb.y - FIELD_Y0) / FIELD_DY)).a;
  vec3 tint;
  float farCellPx = ${f(W_BACK / FAR_CELLS)} * uPx;
  vec2 gFar = vec2(ub * ${f(FAR_CELLS)}, pb.y * ${f(FAR_CELLS / W_BACK)});
  float sFar = starCell(gFar, ${f(FAR_CELLS)}, farCellPx, 0.1 + 0.55 * core, 0.75 * uDpr, tint);
  float starVis = mix(0.5, 1.0, n) * cl.a;
  vec3 starN = vec3(0.96, 0.95, 1.0);
  col += mix(tint, starN, n) * sFar * starVis * 0.9;

  // --- mid stars
  vec2 pm = p + uParMid;
  float um = pm.x / ${f(W_MID)} + uPhase.z;
  float midCellPx = ${f(W_MID / MID_CELLS)} * uPx;
  vec2 gMid = vec2(um * ${f(MID_CELLS)}, pm.y * ${f(MID_CELLS / W_MID)});
  float sMid = starCell(gMid, ${f(MID_CELLS)}, midCellPx, 0.22, 1.25 * uDpr, tint);
  col += mix(tint, starN, n) * sMid * starVis * 1.1;

  // --- shooting star
  if (uShootB.w > 0.5) {
    float pr = uShootB.x;
    vec2 dir = uShootA.zw;
    float e = 1.0 - (1.0 - pr) * (1.0 - pr);
    vec2 head = uShootA.xy + dir * uShootB.y * e;
    vec2 tail = head - dir * uShootB.z * (0.25 + 0.75 * sin(3.14159 * min(pr * 1.3, 1.0)));
    vec2 pa = p - tail, ba = head - tail;
    float hh = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    float d = length(pa - ba * hh) * uPx;
    float w = 1.1 * uDpr;
    float fade = sin(3.14159 * pr);
    float s = (exp(-d * d / (w * w)) + 0.25 * exp(-d / (6.0 * uDpr))) * hh * hh * fade;
    col += vec3(1.0, 0.95, 0.86) * s;
  }

  // --- vignette + paper grain (also dithers 8-bit banding)
  vec2 vq = vUv - 0.5;
  col *= 1.0 - mix(0.16, 0.32, n) * dot(vq, vq) * 2.0;
  col += (hash12(gl_FragCoord.xy) - 0.5) * 0.04 * mix(1.0, 0.6, n);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

/** Near bright stars as Points; x is wrapped in the vertex shader so the layer repeats once per tile. */
export const STARS_VERT = /* glsl */ `
attribute vec4 aStar; // size, phase, tint, sparkle
uniform float uPhase;
uniform vec2 uPar;
uniform float uPx;
uniform float uTime;
uniform float uNight;
varying vec3 vColor;
varying float vBright;
varying float vSpark;
void main() {
  float x = (fract(position.x - uPhase + 0.5) - 0.5) * ${f(W_NEAR)} - uPar.x;
  float y = position.y - uPar.y;
  float tw = 0.5 + 0.5 * sin(uTime * (0.9 + 1.7 * aStar.y) + 6.2831 * aStar.y);
  vBright = mix(0.6, 1.0, uNight) * (0.7 + 0.3 * tw);
  vSpark = aStar.w * (0.55 + 0.45 * tw);
  vColor = mix(mix(vec3(1.0, 0.9, 0.78), vec3(0.84, 0.9, 1.0), aStar.z), vec3(0.96, 0.95, 1.0), uNight * 0.6);
  gl_PointSize = max(2.0, aStar.x * uPx);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, 0.0, 1.0);
}
`;

export const STARS_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vBright;
varying float vSpark;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  float core = exp(-r2 * 70.0);
  float halo = exp(-r2 * 9.0) * 0.22;
  float sx = exp(-abs(c.y) * 55.0) * max(0.0, 1.0 - abs(c.x));
  float sy = exp(-abs(c.x) * 55.0) * max(0.0, 1.0 - abs(c.y));
  float a = (core + halo + (sx + sy) * 0.75 * vSpark) * vBright;
  gl_FragColor = vec4(vColor, clamp(a, 0.0, 1.0));
}
`;

/** Ghosts: instanced quads, slowly tumbling like far-away astronauts, faint purple glow. SDF drawing (original). */
export const GHOST_VERT = /* glsl */ `
attribute vec4 aGhost; // u (turns), y, size, phase
uniform float uPan;
uniform float uTime;
uniform vec2 uPar;
varying vec2 vUv;
varying float vPhase;
void main() {
  vUv = uv;
  vPhase = aGhost.w;
  float spin = fract(aGhost.w * 7.0) > 0.5 ? 1.0 : -1.0;
  float ang = 0.5 * sin(uTime * 0.11 + 6.2831 * aGhost.w) + spin * uTime * 0.035;
  float ca = cos(ang), sa = sin(ang);
  vec2 lp = position.xy * aGhost.z;
  lp = vec2(ca * lp.x - sa * lp.y, sa * lp.x + ca * lp.y);
  float u = aGhost.x + uTime * ${f(LAYERS.ghosts.drift)} * (0.6 + aGhost.w);
  float x = (fract(u - uPan + 0.5) - 0.5) * ${f(TURN)} - uPar.x;
  float y = aGhost.y + 0.012 * sin(uTime * 0.37 + 9.0 * aGhost.w) - uPar.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(x + lp.x, y + lp.y, 0.0, 1.0);
}
`;

export const GHOST_FRAG = /* glsl */ `
uniform float uOpacity; // already includes the night fade, ≤ 0.35
uniform float uTime;
varying vec2 vUv;
varying float vPhase;
float sdBody(vec2 q) {
  float r = 0.24;
  vec2 c = vec2(0.0, 0.06);
  float head = length(q - c) - r;
  float hem = -0.25 + 0.035 * sin(q.x * 27.0 + uTime * 1.6 + 6.2831 * vPhase);
  vec2 b = vec2(abs(q.x) - r, max(q.y - c.y, hem - q.y));
  float box = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0);
  return min(head, box);
}
void main() {
  vec2 q = vUv - 0.5;
  float d = sdBody(q);
  float aa = 0.012;
  float body = 1.0 - smoothstep(-aa, aa, d);
  vec2 e1 = (q - vec2(-0.085, 0.07)) / vec2(0.036, 0.055);
  vec2 e2 = (q - vec2(0.085, 0.07)) / vec2(0.036, 0.055);
  float eyes = 1.0 - smoothstep(0.75, 1.0, min(length(e1), length(e2)));
  vec3 white = mix(vec3(0.8, 0.82, 0.96), vec3(1.0), smoothstep(-0.25, 0.25, q.y));
  vec3 col = mix(white, vec3(0.1, 0.08, 0.2), eyes);
  float glow = exp(-max(d, 0.0) * 14.0) * (1.0 - body);
  vec3 glowCol = vec3(0.62, 0.52, 1.0);
  float a = (body + glow * 0.6) * uOpacity;
  vec3 c = (col * body + glowCol * glow * 0.6) * uOpacity;
  gl_FragColor = vec4(c, a); // premultiplied
}
`;

/** Ringed planet in one quad: shaded banded sphere, rim light, atmosphere halo, tilted rings with mutual shadows. */
export const PLANET_FRAG = /* glsl */ `
uniform float uNight;
uniform float uTime;
varying vec2 vUv;
${NOISE}
const float QS = ${f(PLANET.quad)};
const float R_IN = 1.38;
const float R_OUT = 2.25;

float ringDensity(float rr) {
  float m = smoothstep(R_IN, R_IN + 0.05, rr) * (1.0 - smoothstep(R_OUT - 0.08, R_OUT, rr));
  float bands = 0.6 + 0.25 * sin(rr * 41.0) + 0.15 * sin(rr * 97.0 + 1.3);
  float gap = smoothstep(0.02, 0.06, abs(rr - 1.83)); // Cassini-like gap
  float inner = mix(0.45, 1.0, smoothstep(R_IN, 1.7, rr));
  return m * bands * gap * inner;
}

void main() {
  vec2 q = (vUv - 0.5) * QS; // planet radius = 1
  float n = uNight;
  vec3 L = normalize(vec3(-0.72, 0.5, 0.48));

  // ring plane normal: inclined toward the viewer, then rolled
  float inc = 0.3, roll = -0.36;
  vec3 nr = vec3(0.0, cos(inc), sin(inc));
  nr = vec3(cos(roll) * nr.x - sin(roll) * nr.y, sin(roll) * nr.x + cos(roll) * nr.y, nr.z);

  float rq2 = dot(q, q);
  float rq = sqrt(rq2);

  // --- atmosphere halo (behind everything): periwinkle by day, cyan by night
  vec3 haloCol = mix(vec3(0.48, 0.6, 0.85), vec3(0.4, 0.85, 0.95), n);
  float side = 0.55 + 0.45 * dot(normalize(q + 1e-5), normalize(L.xy));
  float halo = exp(-max(rq - 1.0, 0.0) * 7.0) * smoothstep(0.9, 1.0, rq) * mix(0.6, 0.7, n) * side;
  vec4 acc = vec4(haloCol * halo, halo); // premultiplied

  // --- ring sample (most of the quad is empty: halo-only early out keeps the planet cheap)
  if (rq > 1.0 && abs(dot(vec3(q, 0.0), nr)) > R_OUT * nr.z + 0.02) {
    gl_FragColor = acc;
    return;
  }
  float zr = -(nr.x * q.x + nr.y * q.y) / nr.z;
  vec3 P = vec3(q, zr);
  float pr = length(P);
  float ring = ringDensity(pr);
  float sp = -dot(P, L);
  float ringShadow = (sp > 0.0) ? smoothstep(0.9, 1.05, length(P + sp * L)) : 1.0;
  vec3 ringLit = mix(vec3(1.0, 0.88, 0.74), vec3(0.78, 0.76, 0.95), n);
  vec3 ringDark = mix(vec3(0.32, 0.26, 0.42), vec3(0.08, 0.07, 0.16), n);
  vec3 ringCol = mix(ringDark, ringLit * (0.8 + 0.2 * sin(pr * 23.0)), ringShadow);
  float ringA = ring * mix(0.85, 0.75, n);

  // --- sphere
  float disk = 1.0 - smoothstep(1.0 - 0.012 * QS, 1.0, rq);
  vec3 pCol = vec3(0.0);
  float zs = -1.0;
  if (rq < 1.0) {
    zs = sqrt(1.0 - rq2);
    vec3 N = vec3(q, zs);
    // bands follow the ring plane (latitude around the ring normal)
    float lat = dot(N, nr);
    vec3 ax = normalize(cross(nr, vec3(0.0, 0.0, 1.0)));
    float lon = atan(dot(N, ax), N.z) + uTime * 0.02;
    float w = pnoise(vec2(lat * 9.0, lon * 2.0), 1000.0) - 0.5;
    float bnd = lat * 5.5 + w * 0.9;
    float t = smoothstep(0.15, 0.85, fract(bnd)); // painted band edges
    vec3 bA = mix(vec3(0.91, 0.66, 0.48), vec3(0.72, 0.68, 0.92), n);
    vec3 bB = mix(vec3(0.86, 0.5, 0.48), vec3(0.42, 0.44, 0.72), n);
    vec3 bC = mix(vec3(1.0, 0.88, 0.74), vec3(0.85, 0.86, 0.98), n);
    float sel = fract(floor(bnd) * 0.618);
    vec3 albedo = mix(mix(bA, bB, step(0.5, sel)), bC, t * 0.5);
    float dif = dot(N, L);
    float lam = smoothstep(-0.2, 0.75, dif);
    lam = mix(lam, floor(lam * 3.0 + 0.5) / 3.0, 0.15);
    vec3 shadowCol = mix(vec3(0.22, 0.17, 0.38), vec3(0.03, 0.03, 0.09), n);
    pCol = mix(shadowCol, albedo, lam);
    // warm terminator glow
    pCol += mix(vec3(0.5, 0.2, 0.14), vec3(0.15, 0.1, 0.3), n) * exp(-pow(dif / 0.18, 2.0)) * 0.3;
    // ring shadow on the planet
    float tl = -dot(nr, N) / dot(nr, L);
    if (tl > 0.0) pCol *= 1.0 - 0.55 * ringDensity(length(N + tl * L)) * lam;
    // rim light (back-lit atmosphere)
    float fres = pow(1.0 - zs, 2.5);
    vec3 rimCol = mix(vec3(0.62, 0.74, 1.0), vec3(0.4, 0.9, 1.0), n);
    pCol += rimCol * fres * mix(0.6, 0.9, n) * (0.35 + 0.65 * smoothstep(-0.6, 0.4, dif));
  }

  // --- composite: the far half of the ring hides behind the disk
  float ringInFront = (rq >= 1.0) ? 1.0 : step(zs, zr);
  vec4 ringP = vec4(ringCol * ringA, ringA);
  vec4 planetP = vec4(pCol * disk, disk);
  vec4 c = acc;
  vec4 rb = ringP * (1.0 - ringInFront);
  c = rb + c * (1.0 - rb.a);
  c = planetP + c * (1.0 - planetP.a);
  vec4 rf = ringP * ringInFront;
  c = rf + c * (1.0 - rf.a);
  gl_FragColor = c;
}
`;

export const PLANET_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
