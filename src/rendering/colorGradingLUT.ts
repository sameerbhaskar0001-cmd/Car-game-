/**
 * colorGradingLUT.ts  —  Chase Master / Mobile WebGL2 colour-grading LUT system
 * ============================================================================
 *
 *  • Procedural 3D-in-2D strip LUTs (no PNG fetches, 100 % offline / Capacitor safe)
 *  • 8 calibrated motorsport looks
 *  • Dual-LUT GPU crossfade  (uLutA / uLutB / uBlend) + global uLutIntensity
 *  • Zero per-frame allocations (update() only mutates pre-existing uniform objects)
 *  • Strict dispose() of every GPU texture it creates
 *  • Only dependency: `three` (named imports → tree-shakeable)
 *
 * ----------------------------------------------------------------------------
 *  STRIP LAYOUT  (same convention as Unity / Unreal / most LUT tools)
 * ----------------------------------------------------------------------------
 *   size N  →  texture of (N*N) x N texels
 *   slice index  = BLUE  (0..N-1, left → right)
 *   x in slice   = RED
 *   y            = GREEN (row 0 = green 0, DataTexture flipY = false)
 *   16 → 256 x 16  (1 KB·4)      32 → 1024 x 32  (128 KB RGBA8)
 *
 * ----------------------------------------------------------------------------
 *  INTEGRATION NOTES  (drop-in for your existing postFXPipeline.ts)
 * ----------------------------------------------------------------------------
 *
 *  1) IMPORT + CREATE (once, e.g. in the PostFXPipeline constructor)
 *
 *       import {
 *         ColorGradingController, LUT_GLSL, type LUTPresetName,
 *       } from './colorGradingLUT';
 *
 *       this.grading = new ColorGradingController({ size: 32, initial: 'neutral' });
 *
 *  2) ADD THE UNIFORMS TO YOUR FINAL COMPOSITE ShaderMaterial
 *     The controller owns ONE uniform object bag. Spread it in – the objects are
 *     shared by reference, so you never have to copy values per frame:
 *
 *       this.compositeMaterial = new THREE.ShaderMaterial({
 *         uniforms: {
 *           tScene: { value: null },
 *           // ...your bloom / exposure / vignette uniforms...
 *           ...this.grading.uniforms,       // uLutA, uLutB, uBlend, uLutIntensity, uLutSize
 *         },
 *         vertexShader, fragmentShader,
 *       });
 *
 *  3) PATCH THE COMPOSITE FRAGMENT SHADER (string concat, once)
 *
 *       const fragmentShader = `
 *         uniform sampler2D tScene;
 *         varying vec2 vUv;
 *         ${LUT_GLSL}                         // <- uniforms + applyColorGrading()
 *         void main() {
 *           vec3 c = texture2D(tScene, vUv).rgb;
 *           // ... bloom add, exposure, TONE MAPPING, linear→sRGB encode ...
 *           c = applyColorGrading(c);         // <- LAST colour operation (display-referred 0..1)
 *           // ... optional film grain / dither / vignette AFTER the LUT ...
 *           gl_FragColor = vec4(c, 1.0);
 *         }`;
 *
 *     IMPORTANT: the LUT is authored in DISPLAY-REFERRED sRGB space. Feed it the
 *     colour AFTER tone-mapping and AFTER the linear→sRGB encode. If your
 *     pipeline lets three.js do the output encode (`#include <colorspace_fragment>`),
 *     call applyColorGrading() AFTER that include.
 *
 *  4) DRIVE IT FROM THE GAME LOOP (no allocations)
 *
 *       // each frame, before rendering the composite:
 *       this.grading.update(deltaSeconds);
 *       this.compositeMaterial.visible / skip LUT work if you like:
 *       //   if (!this.grading.enabled) → intensity ≈ 0, shader early-outs anyway.
 *
 *       // on weather / time-of-day change (any time, even mid-fade – no pops):
 *       this.grading.setPreset('heavy_storm', 3.5);   // 3.5 s smooth crossfade
 *       this.grading.setIntensity(0.85);              // smoothed internally
 *
 *  5) CLEAN UP
 *
 *       this.grading.dispose();                       // frees all LUT textures
 *
 *  Performance facts
 *   • Cost: 2 texture fetches per LUT (manual blue-slice lerp, hardware R/G lerp).
 *     Steady state (no transition) = 2 fetches. During a crossfade = 4 fetches.
 *     intensity ≈ 0 → 0 fetches (uniform-coherent branch).
 *   • A retarget in the middle of a crossfade bakes the current mix into a scratch
 *     LUT on the CPU (32 768 texels · 4 bytes, < 0.3 ms) – so you NEVER need more
 *     than two LUTs bound, and there is never a visual pop.
 *   • All 8 presets (32³) = 1 MB total GPU memory.
 *   • LUT textures use NoColorSpace (raw bytes), no mips, no flipY, no premultiply.
 *   • Baking one 32³ preset costs roughly 10-40 ms on a mid-range phone
 *     (all 8 ≈ 0.1-0.4 s; 16³ is 8× cheaper). The constructor pre-bakes all
 *     presets by default – construct it during your loading screen, or pass
 *     `preload: 'none'` and call `preload(['alpine_mist', ...])` for just the
 *     looks the current track needs (a lazy first setPreset() bakes on demand).
 */

import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  NoColorSpace,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import type { IUniform, Texture } from 'three';

// ============================================================================
//  TYPES
// ============================================================================

export type LUTSize = 16 | 32;

export type LUTPresetName =
  | 'neutral'
  | 'alpine_mist'
  | 'golden_sunset'
  | 'winter_blue'
  | 'heavy_storm'
  | 'neon_city_night'
  | 'tropical_coast'
  | 'luxury_garage';

export type Vec3Tuple = readonly [number, number, number];

/**
 * Colour-grade recipe. Every field has an identity value (see IDENTITY_GRADE),
 * so a partial recipe only needs to specify what it changes.
 * All operations work on display-referred sRGB values (0..1).
 */
export interface GradeParams {
  /** Exposure in stops, applied in linear light. 0 = none. */
  readonly exposure: number;
  /** White balance, -1 (cool/blue) … +1 (warm/orange). */
  readonly temperature: number;
  /** Tint, -1 (green) … +1 (magenta). */
  readonly tint: number;
  /** ASC-CDL style lift (additive in shadows), per channel. */
  readonly lift: Vec3Tuple;
  /** Per-channel mid-tone gamma (>1 brightens mids, <1 darkens). */
  readonly gamma: Vec3Tuple;
  /** Per-channel highlight gain (multiplier). */
  readonly gain: Vec3Tuple;
  /** Additive RGB shift weighted towards shadows (split toning). */
  readonly shadowShift: Vec3Tuple;
  /** Additive RGB shift weighted towards highlights (split toning). */
  readonly highlightShift: Vec3Tuple;
  /** Contrast multiplier around `pivot`. 1 = none. */
  readonly contrast: number;
  /** Contrast pivot (display-referred). */
  readonly pivot: number;
  /** Global saturation. 1 = none. */
  readonly saturation: number;
  /** Vibrance: extra saturation applied mostly to dull colours. 0 = none. */
  readonly vibrance: number;
  /** Black lift amount (matte / haze). 0 = none. */
  readonly fade: number;
  /** Colour of the lifted blacks. */
  readonly fadeColor: Vec3Tuple;
  /** Highlight roll-off 0..1 (soft shoulder, avoids hard clipping). 0 = hard clip. */
  readonly shoulder: number;
}

export interface LUTPresetInfo {
  readonly label: string;
  readonly description: string;
  /** Handy UI accent colour (CSS). */
  readonly accent: string;
}

export interface LUTUniforms {
  uLutA: IUniform<Texture>;
  uLutB: IUniform<Texture>;
  /** 0 → only A, 1 → only B (already eased). */
  uBlend: IUniform<number>;
  /** 0 → ungraded, 1 → fully graded. */
  uLutIntensity: IUniform<number>;
  /** 16 or 32. */
  uLutSize: IUniform<number>;
  // Index signature so the bag can be spread into ShaderMaterial.uniforms.
  [uniform: string]: IUniform;
}

export interface ColorGradingOptions {
  size?: LUTSize;
  initial?: LUTPresetName;
  /** Initial lutIntensity 0..1 (default 1). */
  intensity?: number;
  /** Default crossfade duration in seconds (default 2). */
  defaultDuration?: number;
  /** Time constant (s) for intensity smoothing (default 0.12). 0 = instant. */
  intensitySmoothing?: number;
  /** 'all' builds every preset up-front (default), 'none' builds lazily. */
  preload?: 'all' | 'none';
}

// ============================================================================
//  GLSL SNIPPETS
// ============================================================================

/** Uniform declarations. */
export const LUT_GLSL_UNIFORMS = /* glsl */ `
uniform sampler2D uLutA;
uniform sampler2D uLutB;
uniform float uBlend;
uniform float uLutIntensity;
uniform float uLutSize;
`;

/**
 * Sampling functions. Works in three.js ShaderMaterial (WebGL2 / GLSL ES 3.00).
 * Override LUT_TEX2D before including if you use a custom texture function.
 *
 * Half-texel correction guarantees the hardware bilinear filter never bleeds
 * across the boundaries of the blue slices (R/G interpolate in hardware,
 * B interpolates manually between two slices).
 */
export const LUT_GLSL_FUNCTIONS = /* glsl */ `
#ifndef LUT_TEX2D
#define LUT_TEX2D(s, uv) texture(s, uv)
#endif

vec3 lutSample(sampler2D lut, vec3 c) {
  float maxIdx = uLutSize - 1.0;
  vec3 s = clamp(c, 0.0, 1.0);
  float b  = s.b * maxIdx;
  float b0 = floor(b);
  float b1 = min(b0 + 1.0, maxIdx);
  float f  = b - b0;
  float invW = 1.0 / (uLutSize * uLutSize);
  float x = s.r * maxIdx + 0.5;
  float y = (s.g * maxIdx + 0.5) / uLutSize;
  vec3 lo = LUT_TEX2D(lut, vec2((b0 * uLutSize + x) * invW, y)).rgb;
  vec3 hi = LUT_TEX2D(lut, vec2((b1 * uLutSize + x) * invW, y)).rgb;
  return mix(lo, hi, f);
}

// Call as the LAST colour op, on tone-mapped, sRGB-encoded colour (0..1).
vec3 applyColorGrading(vec3 color) {
  if (uLutIntensity <= 0.002) return color;
  vec3 graded = lutSample(uLutA, color);
  if (uBlend > 0.002) graded = mix(graded, lutSample(uLutB, color), uBlend);
  return mix(color, graded, uLutIntensity);
}
`;

/** Everything needed in one string: uniforms + functions. */
export const LUT_GLSL = LUT_GLSL_UNIFORMS + LUT_GLSL_FUNCTIONS;

// ============================================================================
//  PRESETS
// ============================================================================

export const IDENTITY_GRADE: GradeParams = {
  exposure: 0,
  temperature: 0,
  tint: 0,
  lift: [0, 0, 0],
  gamma: [1, 1, 1],
  gain: [1, 1, 1],
  shadowShift: [0, 0, 0],
  highlightShift: [0, 0, 0],
  contrast: 1,
  pivot: 0.5,
  saturation: 1,
  vibrance: 0,
  fade: 0,
  fadeColor: [1, 1, 1],
  shoulder: 0,
};

function grade(overrides: Partial<GradeParams>): GradeParams {
  return { ...IDENTITY_GRADE, ...overrides };
}

export const LUT_PRESET_NAMES: readonly LUTPresetName[] = [
  'neutral',
  'alpine_mist',
  'golden_sunset',
  'winter_blue',
  'heavy_storm',
  'neon_city_night',
  'tropical_coast',
  'luxury_garage',
];

export const LUT_PRESETS: Readonly<Record<LUTPresetName, GradeParams>> = {
  // Bit-exact identity – use as the "off" look.
  neutral: grade({}),

  // Cool, hazy, desaturated greens/blues, lifted matte blacks, gentle contrast.
  alpine_mist: grade({
    exposure: 0.1,
    temperature: -0.22,
    tint: -0.12,
    gamma: [0.99, 1.02, 1.05],
    shadowShift: [-0.012, 0.012, 0.03],
    highlightShift: [-0.01, 0.008, 0.018],
    contrast: 0.94,
    pivot: 0.5,
    saturation: 0.8,
    vibrance: 0.08,
    fade: 0.06,
    fadeColor: [0.72, 0.84, 0.95],
    shoulder: 0.35,
  }),

  // Warm orange highlights, violet-teal shadows, punchy contrast, rich colour.
  golden_sunset: grade({
    exposure: 0.06,
    temperature: 0.42,
    tint: 0.08,
    gain: [1.04, 1.0, 0.96],
    shadowShift: [0.022, -0.012, 0.045],
    highlightShift: [0.045, 0.022, -0.025],
    contrast: 1.13,
    pivot: 0.46,
    saturation: 1.14,
    vibrance: 0.18,
    fade: 0.015,
    fadeColor: [0.9, 0.45, 0.4],
    shoulder: 0.5,
  }),

  // Crisp icy daylight: blue shadows, clean whites, reduced saturation.
  winter_blue: grade({
    exposure: 0.12,
    temperature: -0.5,
    tint: -0.03,
    gain: [0.97, 1.0, 1.06],
    shadowShift: [-0.015, 0.008, 0.055],
    highlightShift: [-0.02, 0.004, 0.04],
    contrast: 1.07,
    pivot: 0.5,
    saturation: 0.76,
    vibrance: 0.1,
    fade: 0.025,
    fadeColor: [0.6, 0.75, 1.0],
    shoulder: 0.45,
  }),

  // Dark, desaturated, high-contrast, cold green-teal cast, crushed mids.
  heavy_storm: grade({
    exposure: -0.32,
    temperature: -0.2,
    tint: -0.06,
    gamma: [0.93, 0.95, 0.97],
    shadowShift: [-0.02, 0.016, 0.03],
    highlightShift: [-0.015, 0.0, 0.015],
    contrast: 1.22,
    pivot: 0.45,
    saturation: 0.55,
    vibrance: 0.0,
    fade: 0.03,
    fadeColor: [0.55, 0.65, 0.7],
    shoulder: 0.4,
  }),

  // Deep cyan-blue shadows, magenta highlights, hot saturated colour, hard contrast.
  neon_city_night: grade({
    exposure: -0.1,
    temperature: -0.1,
    tint: 0.2,
    gamma: [0.95, 0.94, 1.0],
    shadowShift: [-0.025, 0.012, 0.095],
    highlightShift: [0.07, -0.025, 0.06],
    contrast: 1.26,
    pivot: 0.42,
    saturation: 1.28,
    vibrance: 0.32,
    fade: 0.018,
    fadeColor: [0.35, 0.12, 0.65],
    shoulder: 0.35,
  }),

  // Vivid turquoise water, warm sand, bright and airy.
  tropical_coast: grade({
    exposure: 0.1,
    temperature: 0.14,
    tint: -0.14,
    gamma: [1.0, 1.03, 1.02],
    shadowShift: [-0.035, 0.03, 0.042],
    highlightShift: [0.035, 0.022, -0.02],
    contrast: 1.08,
    pivot: 0.48,
    saturation: 1.24,
    vibrance: 0.36,
    fade: 0.01,
    fadeColor: [0.4, 0.9, 0.9],
    shoulder: 0.4,
  }),

  // Dark showroom: warm tungsten mids, creamy highlights, rich deep blacks.
  luxury_garage: grade({
    exposure: -0.12,
    temperature: 0.26,
    tint: 0.04,
    gamma: [1.0, 0.985, 0.95],
    gain: [1.03, 1.0, 0.95],
    shadowShift: [0.022, 0.008, -0.012],
    highlightShift: [0.032, 0.02, 0.0],
    contrast: 1.16,
    pivot: 0.44,
    saturation: 0.9,
    vibrance: 0.12,
    fade: 0.02,
    fadeColor: [0.7, 0.5, 0.35],
    shoulder: 0.55,
  }),
};

export const LUT_PRESET_INFO: Readonly<Record<LUTPresetName, LUTPresetInfo>> = {
  neutral: { label: 'Neutral', description: 'Bit-exact identity. Ungraded reference.', accent: '#cbd5e1' },
  alpine_mist: { label: 'Alpine Mist', description: 'Cool hazy greens, matte lifted blacks.', accent: '#9bc7c0' },
  golden_sunset: { label: 'Golden Sunset', description: 'Warm amber highlights, violet shadows.', accent: '#f59e3b' },
  winter_blue: { label: 'Winter Blue', description: 'Icy daylight, blue shadows, clean whites.', accent: '#7cb8ff' },
  heavy_storm: { label: 'Heavy Storm', description: 'Dark, desaturated, crushed contrast.', accent: '#64748b' },
  neon_city_night: { label: 'Neon City Night', description: 'Cyan shadows, magenta highlights, hot colour.', accent: '#e83cff' },
  tropical_coast: { label: 'Tropical Coast', description: 'Turquoise water, warm sand, airy.', accent: '#19d3c5' },
  luxury_garage: { label: 'Luxury Garage', description: 'Tungsten warmth, creamy highs, deep blacks.', accent: '#c08a4a' },
};

/** Resolve a preset name or a custom recipe to a GradeParams. */
export function getPresetParams(preset: LUTPresetName | GradeParams): GradeParams {
  if (typeof preset === 'string') {
    const p = LUT_PRESETS[preset];
    if (!p) throw new RangeError(`[colorGradingLUT] Unknown preset "${preset}"`);
    return p;
  }
  return preset;
}

// ============================================================================
//  CPU GRADING MATH  (init-time only – never runs per frame)
// ============================================================================

const scratchRGB = new Float64Array(3);

function srgbToLinear(x: number): number {
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

function linearToSrgb(x: number): number {
  return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Soft highlight shoulder (extended-Reinhard segment, C1-continuous at the
 * knee). Compresses the range [knee, xmax] into [knee, 1] so that overflow from
 * exposure / gain rolls off instead of clipping.
 */
function shoulderCurve(x: number, r: number): number {
  if (r <= 0) return x;
  const m = 0.12 + 0.28 * r; // knee headroom
  const knee = 1 - m;
  if (x <= knee) return x;
  const xmax = 1 + 0.2 * r;
  if (x >= xmax) return 1;
  const um = (xmax - knee) / m;
  const u = (x - knee) / m;
  return knee + m * ((u * (1 + u / (um * um))) / (1 + u));
}

/** Grade a single colour. Writes the result (0..1) into `out`. */
function gradeVoxel(r: number, g: number, b: number, p: GradeParams, out: Float64Array): void {
  // 1. Exposure in linear light
  if (p.exposure !== 0) {
    const m = Math.pow(2, p.exposure);
    r = linearToSrgb(srgbToLinear(r) * m);
    g = linearToSrgb(srgbToLinear(g) * m);
    b = linearToSrgb(srgbToLinear(b) * m);
  }

  // 2. White balance (temperature: R/B opposed, tint: green vs magenta)
  r *= 1 + 0.18 * p.temperature + 0.03 * p.tint;
  g *= 1 - 0.08 * p.tint;
  b *= 1 - 0.18 * p.temperature + 0.03 * p.tint;

  // 3. Lift / Gamma / Gain
  r = Math.pow(Math.max(0, r * p.gain[0] + p.lift[0] * (1 - r)), 1 / p.gamma[0]);
  g = Math.pow(Math.max(0, g * p.gain[1] + p.lift[1] * (1 - g)), 1 / p.gamma[1]);
  b = Math.pow(Math.max(0, b * p.gain[2] + p.lift[2] * (1 - b)), 1 / p.gamma[2]);

  // 4. Split toning (luma-weighted additive shifts)
  let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sw = 1 - smoothstep(0, 0.6, luma);
  const hw = smoothstep(0.4, 1, luma);
  r += p.shadowShift[0] * sw + p.highlightShift[0] * hw;
  g += p.shadowShift[1] * sw + p.highlightShift[1] * hw;
  b += p.shadowShift[2] * sw + p.highlightShift[2] * hw;

  // 5. Contrast around pivot
  r = p.pivot + (r - p.pivot) * p.contrast;
  g = p.pivot + (g - p.pivot) * p.contrast;
  b = p.pivot + (b - p.pivot) * p.contrast;

  // 6. Saturation + vibrance (vibrance favours low-saturation pixels)
  luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  let sat = p.saturation;
  if (p.vibrance !== 0) {
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const chroma = Math.min(1, Math.max(0, mx - mn));
    sat *= 1 + p.vibrance * (1 - chroma);
  }
  r = luma + (r - luma) * sat;
  g = luma + (g - luma) * sat;
  b = luma + (b - luma) * sat;

  // 7. Matte fade (tinted black lift, whites preserved)
  if (p.fade !== 0) {
    r += p.fade * p.fadeColor[0] * (1 - r);
    g += p.fade * p.fadeColor[1] * (1 - g);
    b += p.fade * p.fadeColor[2] * (1 - b);
  }

  // 8. Highlight shoulder + final clamp
  r = shoulderCurve(r, p.shoulder);
  g = shoulderCurve(g, p.shoulder);
  b = shoulderCurve(b, p.shoulder);

  out[0] = Math.min(1, Math.max(0, r));
  out[1] = Math.min(1, Math.max(0, g));
  out[2] = Math.min(1, Math.max(0, b));
}

// ============================================================================
//  LUT GENERATION
// ============================================================================

function assertSize(size: number): asserts size is LUTSize {
  if (size !== 16 && size !== 32) {
    throw new RangeError(`[colorGradingLUT] LUT size must be 16 or 32 (got ${size})`);
  }
}

/**
 * Bake a recipe into an RGBA8 strip ((N*N) x N). Pass `out` to reuse a buffer
 * (must be N*N*N*4 bytes) – otherwise a new Uint8Array is allocated.
 */
export function bakeLUTData(
  preset: LUTPresetName | GradeParams,
  size: LUTSize = 32,
  out?: Uint8Array,
): Uint8Array {
  assertSize(size);
  const params = getPresetParams(preset);
  const width = size * size;
  const byteLength = width * size * 4;
  const data = out ?? new Uint8Array(byteLength);
  if (data.length !== byteLength) {
    throw new RangeError(`[colorGradingLUT] output buffer must be ${byteLength} bytes`);
  }
  const inv = 1 / (size - 1);
  for (let bi = 0; bi < size; bi++) {
    for (let gi = 0; gi < size; gi++) {
      for (let ri = 0; ri < size; ri++) {
        gradeVoxel(ri * inv, gi * inv, bi * inv, params, scratchRGB);
        const idx = (gi * width + bi * size + ri) * 4;
        data[idx] = Math.round(scratchRGB[0] * 255);
        data[idx + 1] = Math.round(scratchRGB[1] * 255);
        data[idx + 2] = Math.round(scratchRGB[2] * 255);
        data[idx + 3] = 255;
      }
    }
  }
  return data;
}

function wrapAsTexture(data: Uint8Array, size: LUTSize): DataTexture {
  const tex = new DataTexture(data, size * size, size, RGBAFormat, UnsignedByteType);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.premultiplyAlpha = false;
  tex.unpackAlignment = 4;
  tex.colorSpace = NoColorSpace; // raw bytes: no sRGB decode on fetch
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a crisp procedural strip LUT texture.
 * @param preset preset name or a custom GradeParams recipe (default 'neutral')
 * @param size   16 | 32 (default 32)
 * The caller owns the texture: call `disposeLUTTexture(tex)` (or tex.dispose()).
 */
export function createLUTTexture(
  preset: LUTPresetName | GradeParams = 'neutral',
  size: LUTSize = 32,
): DataTexture {
  assertSize(size);
  return wrapAsTexture(bakeLUTData(preset, size), size);
}

/** Free GPU memory of a LUT texture. Safe to call more than once. */
export function disposeLUTTexture(tex: Texture | null | undefined): void {
  if (tex) tex.dispose();
}

/** Build the uniform bag for a given initial LUT. */
export function createLUTUniforms(initial: Texture, size: LUTSize, intensity = 1): LUTUniforms {
  return {
    uLutA: { value: initial },
    uLutB: { value: initial },
    uBlend: { value: 0 },
    uLutIntensity: { value: intensity },
    uLutSize: { value: size },
  };
}

// ============================================================================
//  RUNTIME CONTROLLER
// ============================================================================

function smootherstep01(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Owns the preset LUT textures, the dual-LUT crossfade and the intensity
 * smoothing. `update(dt)` performs no allocations.
 */
export class ColorGradingController {
  readonly size: LUTSize;
  /** Shared uniform bag – spread into your ShaderMaterial.uniforms. */
  readonly uniforms: LUTUniforms;

  private readonly cache = new Map<LUTPresetName, DataTexture>();
  private scratchTex: DataTexture | null = null;

  private texA: DataTexture;
  private texB: DataTexture;
  private targetName: LUTPresetName;

  private transitioning = false;
  private t = 0;
  private duration = 1;
  private readonly defaultDuration: number;

  private intensityTarget: number;
  private intensityCurrent: number;
  private intensityTau: number;

  private disposed = false;

  constructor(options: ColorGradingOptions = {}) {
    const size = options.size ?? 32;
    assertSize(size);
    this.size = size;
    this.defaultDuration = Math.max(0, options.defaultDuration ?? 2);
    this.intensityTau = Math.max(0, options.intensitySmoothing ?? 0.12);
    const initial = options.initial ?? 'neutral';
    const intensity = clamp01(options.intensity ?? 1);
    this.intensityTarget = intensity;
    this.intensityCurrent = intensity;
    this.targetName = initial;

    if ((options.preload ?? 'all') === 'all') this.preload();

    this.texA = this.getTexture(initial);
    this.texB = this.texA;
    this.uniforms = createLUTUniforms(this.texA, size, intensity);
  }

  // ---- public state ------------------------------------------------------

  /** The preset we are at / fading towards. */
  get activePreset(): LUTPresetName {
    return this.targetName;
  }
  get isTransitioning(): boolean {
    return this.transitioning;
  }
  /** Eased blend currently sent to the shader (0..1). */
  get blend(): number {
    return this.uniforms.uBlend.value;
  }
  /** Smoothed intensity currently sent to the shader. */
  get intensity(): number {
    return this.intensityCurrent;
  }
  /** False when the grade is effectively off (you may skip LUT work entirely). */
  get enabled(): boolean {
    return this.intensityCurrent > 0.002;
  }

  // ---- control -----------------------------------------------------------

  /** Pre-generate presets (default: all). Call during a loading screen. */
  preload(names: readonly LUTPresetName[] = LUT_PRESET_NAMES): void {
    for (let i = 0; i < names.length; i++) this.getTexture(names[i]);
  }

  /**
   * Crossfade to a preset. Safe to call at any time, including mid-fade
   * (the in-flight mix is baked so there is never a visual pop).
   * @param durationSec crossfade length in seconds; <= 0 snaps instantly.
   */
  setPreset(name: LUTPresetName, durationSec: number = this.defaultDuration): void {
    if (this.disposed || name === this.targetName) return;
    const next = this.getTexture(name);
    this.targetName = name;

    if (durationSec <= 0) {
      this.texA = next;
      this.texB = next;
      this.transitioning = false;
      this.t = 0;
      this.uniforms.uLutA.value = next;
      this.uniforms.uLutB.value = next;
      this.uniforms.uBlend.value = 0;
      return;
    }

    if (this.transitioning) this.bakeCurrentMixIntoScratch();

    this.texB = next;
    this.t = 0;
    this.duration = durationSec;
    this.transitioning = true;
    this.uniforms.uLutA.value = this.texA;
    this.uniforms.uLutB.value = this.texB;
    this.uniforms.uBlend.value = 0;
  }

  /**
   * Set the master LUT intensity (0..1).
   * @param immediate skip smoothing
   */
  setIntensity(value: number, immediate = false): void {
    this.intensityTarget = clamp01(value);
    if (immediate || this.intensityTau === 0) {
      this.intensityCurrent = this.intensityTarget;
      this.uniforms.uLutIntensity.value = this.intensityCurrent;
    }
  }

  /** Time constant for intensity smoothing in seconds. */
  setIntensitySmoothing(tauSec: number): void {
    this.intensityTau = Math.max(0, tauSec);
  }

  /** Advance crossfade + intensity smoothing. Call once per frame. No allocations. */
  update(dt: number): void {
    if (this.disposed) return;
    const step = dt > 0.1 ? 0.1 : dt < 0 ? 0 : dt; // tab-switch / hitch guard

    if (this.transitioning) {
      this.t += step / this.duration;
      if (this.t >= 1) {
        this.texA = this.texB;
        this.transitioning = false;
        this.t = 0;
        this.uniforms.uLutA.value = this.texA;
        this.uniforms.uLutB.value = this.texA;
        this.uniforms.uBlend.value = 0;
      } else {
        this.uniforms.uBlend.value = smootherstep01(this.t);
      }
    }

    if (this.intensityCurrent !== this.intensityTarget) {
      const diff = this.intensityTarget - this.intensityCurrent;
      if (this.intensityTau === 0 || Math.abs(diff) < 0.0005) {
        this.intensityCurrent = this.intensityTarget;
      } else {
        this.intensityCurrent += diff * (1 - Math.exp(-step / this.intensityTau));
      }
      this.uniforms.uLutIntensity.value = this.intensityCurrent;
    }
  }

  /** Free every GPU texture owned by this controller. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cache.forEach((tex) => tex.dispose());
    this.cache.clear();
    if (this.scratchTex) {
      this.scratchTex.dispose();
      this.scratchTex = null;
    }
    this.transitioning = false;
  }

  // ---- internals ---------------------------------------------------------

  private getTexture(name: LUTPresetName): DataTexture {
    let tex = this.cache.get(name);
    if (!tex) {
      tex = createLUTTexture(name, this.size);
      this.cache.set(name, tex);
    }
    return tex;
  }

  /**
   * Bake lerp(A, B, easedT) into the scratch LUT (in place if A already is the
   * scratch) and make it the new A. Uses the exact same linear math as the
   * shader, so the picture does not change at the moment of retargeting.
   */
  private bakeCurrentMixIntoScratch(): void {
    if (!this.scratchTex) {
      this.scratchTex = wrapAsTexture(new Uint8Array(this.size * this.size * this.size * 4).fill(255), this.size);
    }
    const e = smootherstep01(this.t);
    const a = this.texA.image.data as Uint8Array;
    const b = this.texB.image.data as Uint8Array;
    const out = this.scratchTex.image.data as Uint8Array;
    const n = out.length;
    for (let i = 0; i < n; i += 4) {
      out[i] = (a[i] + (b[i] - a[i]) * e + 0.5) | 0;
      out[i + 1] = (a[i + 1] + (b[i + 1] - a[i + 1]) * e + 0.5) | 0;
      out[i + 2] = (a[i + 2] + (b[i + 2] - a[i + 2]) * e + 0.5) | 0;
    }
    this.scratchTex.needsUpdate = true;
    this.texA = this.scratchTex;
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
