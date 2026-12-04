/**
 * GLSL for the meadow scene. All colour maths happens in display (sRGB) space: textures are uploaded as
 * NoColorSpace + premultiplied alpha and no colour-space conversion runs on output, like a painter's flat layers.
 * Colours are numeric literals (`vec3`) on purpose: shaders cannot read CSS tokens.
 */

const COMMON = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// Moonlit night grade: desaturate, tint with moon blue, lift towards the shadow blue, farther = hazier.
vec3 nightGrade(vec3 c, float depth) {
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  vec3 d = mix(c, vec3(l), 0.5);
  vec3 n = d * vec3(0.663, 0.733, 0.863) * 0.52;
  n = mix(n, vec3(0.102, 0.165, 0.227), 0.3);
  // atmospheric perspective at night: farther layers lighter and bluer
  return mix(n, vec3(0.24, 0.33, 0.5), pow(1.0 - depth, 1.2) * 0.6);
}
`;

export const quadVertex = /* glsl */ `
varying vec2 vUv;
varying vec2 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xy;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** Tiled land layer (or, without TILED, the once-per-turn feature quad). Wind on layers with uWind > 0. */
export const layerFragment = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uNoise;
uniform float uTile;
uniform float uShift;
uniform float uNight;
uniform float uTime;
uniform float uWind;
uniform float uDepth;
uniform vec2 uTexSize;
uniform vec3 uY; // texture y0, y1, vertical parallax offset
varying vec2 vUv;
varying vec2 vWorld;
${COMMON}
void main() {
#ifdef TILED
  // the quad may stop above the texture's bottom (hidden part), so v comes from world y
  float v = (vWorld.y - uY.z - uY.x) / (uY.y - uY.x);
  float px = vWorld.x + uShift;
  float u = px / uTile;
#else
  float v = vUv.y;
  float px = vWorld.x;
  float u = vUv.x;
#endif
  float g = 0.0;
  float w = 0.0;
  if (uWind > 0.0) {
    // gusts: two octaves of tiling noise travelling with the wind (left → right), slanted a little with depth
    // (R = low octave, G = a finer octave in the same texel: one fetch)
    float gx = px * 0.32 - uTime * 0.11 + v * 0.25;
    vec2 gn = texture2D(uNoise, vec2(gx, 0.31 + uTime * 0.004)).rg;
    g = gn.r * 0.65 + gn.g * 0.35;
    g = smoothstep(0.42, 0.85, g);
    w = v * v;
    float sway = 0.25 * sin(uTime * 1.7 + px * 19.0) + 0.12 * sin(uTime * 2.9 + px * 53.0) + 0.85 * g;
    u -= uWind * w * sway / uTile;
  }
  vec4 c = texture2D(uMap, vec2(u, v));
  if (c.a < 0.004) discard;
  vec3 col = c.rgb / c.a;
  // lighter travelling bands where the gust bends the grass and shows the paler undersides
  col += g * (0.35 + 0.65 * v) * vec3(0.075, 0.07, 0.03);
  // paper grain fixed to the texels (moves with the layer)
  col *= 1.0 + (hash12(floor(vec2(u, v) * uTexSize)) - 0.5) * 0.05;
  if (uNight > 0.0) {
    // top edge (texel above is more transparent): a cool moon rim instead of the warm sun rim
    float up = texture2D(uMap, vec2(u, v + 4.0 / uTexSize.y)).a / max(c.a, 0.001);
    float rim = clamp(1.0 - up, 0.0, 1.0);
    vec3 n = nightGrade(col, uDepth) + rim * vec3(0.1, 0.12, 0.17);
    n += g * (0.35 + 0.65 * v) * vec3(0.015, 0.02, 0.035);
    col = mix(col, n, uNight);
  }
  gl_FragColor = vec4(col * c.a, c.a);
}
`;

export const skyFragment = /* glsl */ `
uniform sampler2D uDay;
uniform sampler2D uNightTex;
uniform sampler2D uClouds;
uniform sampler2D uNoise;
uniform float uTile;
uniform float uCloudTile;
uniform float uShift;
uniform float uOffY;
uniform float uNight;
uniform float uTime;
uniform float uPx;      // scene units per device pixel
uniform vec2 uSkyY;     // y0, y1 of the sky texture
uniform vec2 uCloudY;   // y0, y1 of the cloud band
uniform vec3 uSun;      // screen x, y, radius
uniform vec3 uMoon;
uniform float uTurn;
varying vec2 vUv;
varying vec2 vWorld;
${COMMON}
void main() {
  float px = vWorld.x + uShift;
  float y = vWorld.y - uOffY;
  vec2 uv = vec2(px / uTile, (y - uSkyY.x) / (uSkyY.y - uSkyY.x));
  vec3 day = vec3(0.0);
  vec3 night = vec3(0.0);

  if (uNight < 1.0) {
    day = texture2D(uDay, uv).rgb;
    // sun: wide warm glow + soft disc
    float ds = length(vWorld - uSun.xy);
    day += vec3(1.0, 0.9, 0.7) * (0.22 * exp(-ds * 3.2) + 0.28 * exp(-ds * 11.0));
    day = mix(day, vec3(1.0, 0.985, 0.93), smoothstep(uSun.z, uSun.z * 0.8, ds));
  }

  if (uNight > 0.0) {
    night = texture2D(uNightTex, uv).rgb;
    // moon: halo + disc with soft maria from the noise texture
    float dm = length(vWorld - uMoon.xy);
    float extras = smoothstep(0.5, 1.0, uNight);
    night += vec3(0.62, 0.7, 0.9) * (0.12 * exp(-dm * 5.0) + 0.22 * exp(-dm * 16.0)) * extras;
    if (dm < uMoon.z * 1.2) {
      float maria = texture2D(uNoise, (vWorld - uMoon.xy) * 2.2 + 0.4).r;
      vec3 moonCol = vec3(0.953, 0.937, 0.878) - vec3(0.12, 0.11, 0.08) * smoothstep(0.45, 0.75, maria);
      night = mix(night, moonCol, smoothstep(uMoon.z, uMoon.z - uPx * 1.5, dm) * extras);
    }
    // stars: one hashed cell layer, periodic per turn, twinkling, fading into the horizon haze
    vec2 sp = vec2(px, y) * 80.0;
    vec2 cell = floor(sp);
    cell.x = mod(cell.x, uTurn * 80.0);
    float h = hash12(cell);
    if (h > 0.94) {
      vec2 pos = floor(sp) + 0.2 + 0.6 * vec2(hash12(cell + 7.1), hash12(cell + 3.7));
      float d = length(sp - pos) / 80.0 / uPx;
      float tw = 0.65 + 0.35 * sin(uTime * (1.0 + 2.0 * h) + h * 60.0);
      float b = smoothstep(1.6 + 1.6 * (h - 0.94) / 0.06, 0.0, d) * tw * (0.45 + 0.55 * (h - 0.94) / 0.06);
      night += vec3(0.95, 0.95, 1.0) * b * smoothstep(0.02, 0.2, y) * extras * smoothstep(uMoon.z * 1.1, uMoon.z * 2.5, dm);
    }
  }

  // clouds (premultiplied), drifting slowly with the wind
  float cv = (y - uCloudY.x) / (uCloudY.y - uCloudY.x);
  vec4 cl = vec4(0.0);
  if (cv > 0.0 && cv < 1.0) cl = texture2D(uClouds, vec2((px - uTime * 0.008) / uCloudTile, cv));
  day = day * (1.0 - cl.a) + cl.rgb;
  vec3 clc = cl.rgb / max(cl.a, 0.001);
  float cl_l = dot(clc, vec3(0.3, 0.59, 0.11));
  vec3 ncl = mix(vec3(0.09, 0.13, 0.24), vec3(0.3, 0.36, 0.52), smoothstep(0.88, 1.0, cl_l));
  night = mix(night, ncl, cl.a * 0.6);

  vec3 col = mix(day, night, uNight);
  col *= 1.0 + (hash12(floor(gl_FragCoord.xy)) - 0.5) * 0.025;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const sheepVertex = /* glsl */ `
attribute vec4 aInst;   // screen x, feet y, cell size, frame
attribute vec4 aInst2;  // facing (±1), haze 0..1, seed, unused
uniform vec2 uGrid;     // atlas cols, rows
uniform float uFeet;
varying vec2 vUv;
varying vec2 vCell;
varying float vHaze;
varying float vSeed;
void main() {
  vec2 world = aInst.xy + vec2(position.x, position.y - uFeet) * aInst.z;
  float cu = aInst2.x > 0.0 ? uv.x : 1.0 - uv.x;
  float col = mod(aInst.w, uGrid.x);
  float row = floor(aInst.w / uGrid.x + 0.001);
  vUv = vec2((col + cu) / uGrid.x, 1.0 - (row + 1.0 - uv.y) / uGrid.y);
  vCell = vec2(cu, uv.y);
  vHaze = aInst2.y;
  vSeed = aInst2.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 0.0, 1.0);
}
`;

export const sheepFragment = /* glsl */ `
uniform sampler2D uMap;
uniform float uNight;
uniform float uFeet;
varying vec2 vUv;
varying vec2 vCell;
varying float vHaze;
varying float vSeed;
${COMMON}
void main() {
  vec4 c = texture2D(uMap, vUv);
  // grass blades in front of the hooves
  // irregular blades of different heights (hash per blade), only over the hooves / the belly when lying
  float bx = vCell.x * 34.0 + vSeed * 13.0;
  float hb = hash12(vec2(floor(bx), vSeed * 31.0));
  float tri = 1.0 - abs(fract(bx) - 0.5) * 2.0;
  float line = uFeet - 0.02 + 0.045 * tri * hb * hb;
  c *= smoothstep(line - 0.004, line + 0.004, vCell.y);
  if (c.a < 0.004) discard;
  vec3 col = c.rgb / c.a;
  col = mix(col, vec3(0.86, 0.88, 0.74), vHaze * 0.22);
  // night: moonlit wool stays brighter than the grass
  float l = dot(col, vec3(0.3, 0.59, 0.11));
  vec3 n = mix(vec3(0.07, 0.09, 0.14), vec3(0.5, 0.56, 0.7), smoothstep(0.15, 1.0, l));
  n = mix(n, vec3(0.2, 0.28, 0.42), vHaze * 0.25);
  col = mix(col, n, uNight);
  gl_FragColor = vec4(col * c.a, c.a);
}
`;

export const fireflyVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uShift;
uniform float uOffY;
uniform float uPeriod;
uniform float uDpr;
uniform float uAlpha;
varying float vGlow;
void main() {
  float p = aSeed.x * uPeriod + 0.04 * sin(uTime * 0.35 + aSeed.w * 6.283);
  float x = (fract((p - uShift) / uPeriod + 0.5) - 0.5) * uPeriod;
  float y = mix(-0.46, -0.1, aSeed.y) + 0.018 * sin(uTime * (0.5 + aSeed.z) + aSeed.x * 40.0) + uOffY;
  float blink = 0.12 + 0.88 * pow(0.5 + 0.5 * sin(uTime * (0.9 + 1.3 * aSeed.w) + aSeed.z * 37.0), 2.0);
  vGlow = blink * uAlpha;
  gl_PointSize = (12.0 + 16.0 * (1.0 - aSeed.y)) * uDpr;
  gl_Position = projectionMatrix * viewMatrix * vec4(x, y, 0.0, 1.0);
}
`;

export const fireflyFragment = /* glsl */ `
varying float vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(0.22, 0.05, d);
  float halo = exp(-d * 3.0) * 0.75 * max(0.0, 1.0 - d);
  float a = (core + halo) * vGlow;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(1.0, 0.914, 0.627) * a, 0.0); // additive (premultiplied, alpha 0)
}
`;

export const ghostVertex = /* glsl */ `
attribute vec4 aGhost; // screen x, y, size, alpha
uniform float uTime;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
void main() {
  vUv = uv;
  vAlpha = aGhost.w;
  vSeed = aGhost.x * 3.1;
  vec2 world = aGhost.xy + position.xy * aGhost.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 0.0, 1.0);
}
`;

/** Original Kiro-style ghost: rounded white body, wavy hem, two oval eyes, faint purple glow. */
export const ghostFragment = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float body;
  if (p.y > 0.05) body = length(p - vec2(0.0, 0.05)) - 0.5;
  else {
    float hem = -0.55 + 0.07 * sin(p.x * 11.0 - uTime * 2.5 + vSeed);
    body = max(abs(p.x) - 0.5, hem - p.y);
  }
  float fill = smoothstep(0.025, -0.025, body);
  float glow = exp(-max(body, 0.0) * 7.0) * (1.0 - fill);
  vec2 e1 = (p - vec2(-0.17, 0.12)) / vec2(0.075, 0.12);
  vec2 e2 = (p - vec2(0.17, 0.12)) / vec2(0.075, 0.12);
  float eyes = smoothstep(1.1, 0.9, min(length(e1), length(e2)));
  vec3 col = mix(vec3(0.97, 0.96, 1.0), vec3(0.12, 0.09, 0.22), eyes);
  vec3 glowCol = vec3(0.48, 0.36, 1.0);
  float a = fill * vAlpha;
  vec3 rgb = col * a + glowCol * glow * vAlpha * 0.55;
  if (a + glow * vAlpha < 0.003) discard;
  gl_FragColor = vec4(rgb, a);
}
`;
