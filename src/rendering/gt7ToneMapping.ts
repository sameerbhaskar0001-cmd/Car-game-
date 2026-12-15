import * as THREE from 'three';

/**
 * GT7 SDR Color Volume Mapping — adapted from LibreCorsa (`gt7-tone-mapping.ts`)
 * implementing Polyphony Digital's SIGGRAPH 2025 tone-mapping operator:
 *   Rec.709 -> Rec.2020 -> GTToneMappingCurveV2 (power toe + linear midtone +
 *   convergent exponential shoulder) -> ITU-R BT.2100 ICtCp / PQ chroma fade
 *   (fadeStart=0.98, fadeEnd=1.16, blendRatio=0.6) -> SDR normalization -> Rec.709.
 *
 * Registered into Three.js via `installGt7ThreeToneMapping()` so every PBR material
 * and ShaderMaterial with `#include <tonemapping_fragment>` uses GT7 when
 * `renderer.toneMapping = THREE.CustomToneMapping`.
 */

export type Gt7Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface Gt7CurveCoefficients {
  readonly peakIntensity: number;
  readonly alpha: number;
  readonly midPoint: number;
  readonly linearSection: number;
  readonly linearLimit: number;
  readonly toeStrength: number;
  readonly k: number;
  readonly kA: number;
  readonly kB: number;
  readonly kC: number;
}

export interface Gt7ShaderConstants {
  readonly peakFb: number;
  readonly correction: number;
  readonly inputScale: number;
  readonly midPoint: number;
  readonly linearLimit: number;
  readonly toeStrength: number;
  readonly kA: number;
  readonly kB: number;
  readonly kC: number;
  readonly targetUcs: number;
  readonly blendRatio: number;
  readonly fadeStart: number;
  readonly fadeEnd: number;
}

export const GT7_REFERENCE_LUMINANCE = 100.0;
export const GT7_SDR_PAPER_WHITE = 250.0;
export const GT7_SDR_CORRECTION_FACTOR = 1.0 / 1.06;
export const GT7_SDR_TARGET_FB = GT7_SDR_PAPER_WHITE / GT7_REFERENCE_LUMINANCE; // 2.5
export const GT7_SDR_INPUT_SCALE = GT7_SDR_TARGET_FB;

export const GT7_CURVE_ALPHA = 0.25;
export const GT7_CURVE_MID_POINT = 0.538;
export const GT7_CURVE_LINEAR_SECTION = 0.444;
export const GT7_CURVE_TOE_STRENGTH = 1.28;
export const GT7_BLEND_RATIO = 0.6;
export const GT7_FADE_START = 0.98;
export const GT7_FADE_END = 1.16;

// SMPTE ST 2084 PQ EOTF constants (ITU-R BT.2100)
export const GT7_PQ = {
  m1: 2610.0 / 16384.0,
  m2: (2523.0 / 4096.0) * 128.0,
  c1: 3424.0 / 4096.0,
  c2: (2413.0 / 4096.0) * 32.0,
  c3: (2392.0 / 4096.0) * 32.0,
  peakNits: 10000.0,
} as const;

// Row-major ITU-R BT.709 <-> BT.2020 and BT.2020 <-> ICtCp LMS matrices
export const GT7_MATRICES = {
  rec709ToRec2020: [
    0.6274039, 0.3292830, 0.0433131,
    0.0690973, 0.9195404, 0.0113623,
    0.0163914, 0.0880133, 0.8955953,
  ] as Gt7Mat3,
  rec2020ToRec709: [
    1.6604910, -0.5876411, -0.0728499,
    -0.1245505, 1.1328999, -0.0083494,
    -0.0181508, -0.1005789, 1.1187297,
  ] as Gt7Mat3,
  // ITU-R BT.2100 Rec.2020 -> LMS (Dolby ICtCp crosstalk matrix)
  rec2020ToLms: [
    0.412109375, 0.52392578125, 0.06396484375,
    0.166748046875, 0.720458984375, 0.11279296875,
    0.024169921875, 0.075439453125, 0.900390625,
  ] as Gt7Mat3,
  lmsToRec2020: [
    3.4366066943330793, -2.5064521186562705, 0.0698454243231915,
    -0.7913295555989289, 1.9836004517922909, -0.192270896193362,
    -0.0259498996905927, -0.0989137147117265, 1.1248636144023192,
  ] as Gt7Mat3,
} as const;

export function computeGt7Curve(
  peakIntensity = GT7_SDR_TARGET_FB,
  alpha = GT7_CURVE_ALPHA,
  midPoint = GT7_CURVE_MID_POINT,
  linearSection = GT7_CURVE_LINEAR_SECTION,
  toeStrength = GT7_CURVE_TOE_STRENGTH
): Gt7CurveCoefficients {
  const k = (linearSection - 1.0) / (alpha - 1.0);
  const kA = peakIntensity * linearSection + peakIntensity * k;
  const kB = -peakIntensity * k * Math.exp(linearSection / k);
  const kC = -1.0 / (k * peakIntensity);
  return {
    peakIntensity,
    alpha,
    midPoint,
    linearSection,
    linearLimit: linearSection * peakIntensity,
    toeStrength,
    k,
    kA,
    kB,
    kC,
  };
}

function pqEncodeScalar(fb: number): number {
  const y = Math.max(fb, 0.0) * (GT7_REFERENCE_LUMINANCE / GT7_PQ.peakNits);
  if (y <= 1e-10) return 0.0;
  const ym = Math.pow(y, GT7_PQ.m1);
  return Math.pow((GT7_PQ.c1 + GT7_PQ.c2 * ym) / (1.0 + GT7_PQ.c3 * ym), GT7_PQ.m2);
}

function pqDecodeScalar(n: number): number {
  if (n <= 1e-10) return 0.0;
  const nm = Math.pow(n, 1.0 / GT7_PQ.m2);
  const num = Math.max(nm - GT7_PQ.c1, 0.0);
  const den = Math.max(GT7_PQ.c2 - GT7_PQ.c3 * nm, 1e-7);
  return Math.pow(num / den, 1.0 / GT7_PQ.m1) * (GT7_PQ.peakNits / GT7_REFERENCE_LUMINANCE);
}

export function evaluateGt7Curve(x: number, curve: Gt7CurveCoefficients): number {
  if (x <= 0.0) return 0.0;
  if (x >= curve.midPoint && x < curve.linearLimit) return x;
  if (x < curve.linearLimit) {
    const t = Math.min(Math.max(x / curve.midPoint, 0.0), 1.0);
    const wLinear = t * t * (3.0 - 2.0 * t);
    const toeMapped =
      x > 1e-10 ? curve.midPoint * Math.pow(x / curve.midPoint, curve.toeStrength) : 0.0;
    return toeMapped * (1.0 - wLinear) + x * wLinear;
  }
  return curve.kA + curve.kB * Math.exp(x * curve.kC);
}

export function gt7ShaderConstants(peakFb = GT7_SDR_TARGET_FB): Gt7ShaderConstants {
  const curve = computeGt7Curve(peakFb);
  return {
    peakFb,
    // Normalize [0, peakFb] back into SDR [0, 1] so linear 0.18 mid-grey stays ~0.18
    // while specular highlights roll softly to 1.0 without white clipping.
    correction: 1.0 / peakFb,
    inputScale: peakFb * GT7_SDR_CORRECTION_FACTOR,
    midPoint: curve.midPoint,
    linearLimit: curve.linearLimit,
    toeStrength: curve.toeStrength,
    kA: curve.kA,
    kB: curve.kB,
    kC: curve.kC,
    targetUcs: pqEncodeScalar(peakFb),
    blendRatio: GT7_BLEND_RATIO,
    fadeStart: GT7_FADE_START,
    fadeEnd: GT7_FADE_END,
  };
}

export const GT7_SDR_SHADER = gt7ShaderConstants(GT7_SDR_TARGET_FB);

function mulMat3(m: Gt7Mat3, r: number, g: number, b: number): [number, number, number] {
  return [
    m[0] * r + m[1] * g + m[2] * b,
    m[3] * r + m[4] * g + m[5] * b,
    m[6] * r + m[7] * g + m[8] * b,
  ];
}

/** CPU reference evaluation of GT7 SDR tone mapping for calibration / testing */
export function gt7ToneMapSdr(
  linearR: number,
  linearG: number,
  linearB: number
): [number, number, number] {
  const s = GT7_SDR_SHADER;
  const curve = computeGt7Curve(s.peakFb);
  const sr = Number.isFinite(linearR) ? Math.max(linearR, 0) * s.inputScale : 0;
  const sg = Number.isFinite(linearG) ? Math.max(linearG, 0) * s.inputScale : 0;
  const sb = Number.isFinite(linearB) ? Math.max(linearB, 0) * s.inputScale : 0;

  const [r2020, g2020, b2020] = mulMat3(GT7_MATRICES.rec709ToRec2020, sr, sg, sb);
  const [l, m, sv] = mulMat3(GT7_MATRICES.rec2020ToLms, r2020, g2020, b2020);
  const lp = pqEncodeScalar(l);
  const mp = pqEncodeScalar(m);
  const sp = pqEncodeScalar(sv);
  const intensity = 0.5 * (lp + mp);

  const skr = evaluateGt7Curve(r2020, curve);
  const skg = evaluateGt7Curve(g2020, curve);
  const skb = evaluateGt7Curve(b2020, curve);
  const [skL, skM] = mulMat3(GT7_MATRICES.rec2020ToLms, skr, skg, skb);
  const skewedIntensity = 0.5 * (pqEncodeScalar(skL) + pqEncodeScalar(skM));

  const ucsNorm = intensity / s.targetUcs;
  const ft = Math.min(Math.max((ucsNorm - s.fadeStart) / (s.fadeEnd - s.fadeStart), 0), 1);
  const chromaScale = 1.0 - ft * ft * (3.0 - 2.0 * ft);

  const [scR, scG, scB] = mulMat3(
    GT7_MATRICES.lmsToRec2020,
    pqDecodeScalar(skewedIntensity + chromaScale * (lp - intensity)),
    pqDecodeScalar(skewedIntensity + chromaScale * (mp - intensity)),
    pqDecodeScalar(skewedIntensity + chromaScale * (sp - intensity))
  );

  const br = (skr * (1.0 - s.blendRatio) + scR * s.blendRatio);
  const bg = (skg * (1.0 - s.blendRatio) + scG * s.blendRatio);
  const bb = (skb * (1.0 - s.blendRatio) + scB * s.blendRatio);

  const out2020R = s.correction * Math.min(br, s.peakFb);
  const out2020G = s.correction * Math.min(bg, s.peakFb);
  const out2020B = s.correction * Math.min(bb, s.peakFb);

  const [outR, outG, outB] = mulMat3(GT7_MATRICES.rec2020ToRec709, out2020R, out2020G, out2020B);
  return [
    Math.min(Math.max(outR, 0), 1),
    Math.min(Math.max(outG, 0), 1),
    Math.min(Math.max(outB, 0), 1),
  ];
}

// ---------------------------------------------------------------------------
// GLSL Shader Generator (Compatible with BOTH GLSL ES 3.00 and GLSL ES 1.00)
// ---------------------------------------------------------------------------

const f = (x: number): string => {
  const s = x.toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
};

const glslMat3 = (m: Gt7Mat3): string =>
  `mat3(${[m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]].map(f).join(', ')})`;

const SDR = GT7_SDR_SHADER;

export const GT7_TONE_MAPPING_GLSL = /* glsl */ `
#ifndef GT7_TONE_MAPPING_INCLUDED
#define GT7_TONE_MAPPING_INCLUDED
const float GT7_PEAK_FB = ${f(SDR.peakFb)};
const float GT7_SDR_CORRECTION = ${f(SDR.correction)};
const float GT7_INPUT_SCALE = ${f(SDR.inputScale)};
const float GT7_MID_POINT = ${f(SDR.midPoint)};
const float GT7_LINEAR_LIMIT = ${f(SDR.linearLimit)};
const float GT7_TOE_STRENGTH = ${f(SDR.toeStrength)};
const float GT7_KA = ${f(SDR.kA)};
const float GT7_KB = ${f(SDR.kB)};
const float GT7_KC = ${f(SDR.kC)};
const float GT7_TARGET_UCS = ${f(SDR.targetUcs)};
const float GT7_BLEND_RATIO = ${f(SDR.blendRatio)};
const float GT7_FADE_START = ${f(SDR.fadeStart)};
const float GT7_FADE_END = ${f(SDR.fadeEnd)};

const float GT7_PQ_M1 = ${f(GT7_PQ.m1)};
const float GT7_PQ_M2 = ${f(GT7_PQ.m2)};
const float GT7_PQ_INV_M1 = ${f(1.0 / GT7_PQ.m1)};
const float GT7_PQ_INV_M2 = ${f(1.0 / GT7_PQ.m2)};
const float GT7_PQ_C1 = ${f(GT7_PQ.c1)};
const float GT7_PQ_C2 = ${f(GT7_PQ.c2)};
const float GT7_PQ_C3 = ${f(GT7_PQ.c3)};
const float GT7_FB_TO_PQ = ${f(GT7_REFERENCE_LUMINANCE / GT7_PQ.peakNits)};
const float GT7_PQ_TO_FB = ${f(GT7_PQ.peakNits / GT7_REFERENCE_LUMINANCE)};

const mat3 GT7_REC709_TO_REC2020 = ${glslMat3(GT7_MATRICES.rec709ToRec2020)};
const mat3 GT7_REC2020_TO_REC709 = ${glslMat3(GT7_MATRICES.rec2020ToRec709)};
const mat3 GT7_REC2020_TO_LMS = ${glslMat3(GT7_MATRICES.rec2020ToLms)};
const mat3 GT7_LMS_TO_REC2020 = ${glslMat3(GT7_MATRICES.lmsToRec2020)};

vec3 gt7SafePow(vec3 v, float p) {
  return pow(max(v, vec3(1e-10)), vec3(p)) * step(vec3(1e-10), v);
}

vec3 gt7PqEncode3(vec3 fb) {
  vec3 y = max(fb, vec3(0.0)) * GT7_FB_TO_PQ;
  vec3 ym = gt7SafePow(y, GT7_PQ_M1);
  return pow((GT7_PQ_C1 + GT7_PQ_C2 * ym) / (1.0 + GT7_PQ_C3 * ym), vec3(GT7_PQ_M2)) * step(vec3(1e-10), y);
}

vec3 gt7PqDecode3(vec3 n) {
  vec3 nm = gt7SafePow(n, GT7_PQ_INV_M2);
  vec3 num = max(nm - GT7_PQ_C1, vec3(0.0));
  vec3 den = max(GT7_PQ_C2 - GT7_PQ_C3 * nm, vec3(1e-7));
  return gt7SafePow(num / den, GT7_PQ_INV_M1) * GT7_PQ_TO_FB;
}

vec2 gt7PqEncode2(vec2 fb) {
  vec2 y = max(fb, vec2(0.0)) * GT7_FB_TO_PQ;
  vec2 ym = pow(max(y, vec2(1e-10)), vec2(GT7_PQ_M1)) * step(vec2(1e-10), y);
  return pow((GT7_PQ_C1 + GT7_PQ_C2 * ym) / (1.0 + GT7_PQ_C3 * ym), vec2(GT7_PQ_M2)) * step(vec2(1e-10), y);
}

float gt7EvaluateCurve(float x) {
  if (x <= 0.0) return 0.0;
  if (x >= GT7_MID_POINT && x < GT7_LINEAR_LIMIT) return x;
  if (x < GT7_LINEAR_LIMIT) {
    float wLinear = smoothstep(0.0, GT7_MID_POINT, x);
    float toeMapped = (x > 1e-10) ? (GT7_MID_POINT * pow(x / GT7_MID_POINT, GT7_TOE_STRENGTH)) : 0.0;
    return mix(toeMapped, x, wLinear);
  }
  return GT7_KA + GT7_KB * exp(x * GT7_KC);
}

vec3 gt7ToneMapSdr(vec3 linearRec709) {
#if __VERSION__ >= 300
  vec3 safeIn = any(equal(floatBitsToUint(linearRec709) & uvec3(0x7f800000u), uvec3(0x7f800000u)))
    ? vec3(0.0)
    : max(linearRec709, vec3(0.0));
#else
  vec3 safeIn = clamp(max(linearRec709, vec3(0.0)), vec3(0.0), vec3(65504.0));
#endif
  vec3 rgb2020 = GT7_REC709_TO_REC2020 * (safeIn * GT7_INPUT_SCALE);
  vec3 lmsP = gt7PqEncode3(GT7_REC2020_TO_LMS * rgb2020);
  float intensity = 0.5 * (lmsP.x + lmsP.y);
  vec3 skewed = vec3(
    gt7EvaluateCurve(rgb2020.r),
    gt7EvaluateCurve(rgb2020.g),
    gt7EvaluateCurve(rgb2020.b)
  );
  vec2 skewedLmP = gt7PqEncode2((GT7_REC2020_TO_LMS * skewed).xy);
  float skewedIntensity = 0.5 * (skewedLmP.x + skewedLmP.y);
  float chromaScale = 1.0 - smoothstep(GT7_FADE_START, GT7_FADE_END, intensity / GT7_TARGET_UCS);
  vec3 scaled = GT7_LMS_TO_REC2020 * gt7PqDecode3(vec3(skewedIntensity) + chromaScale * (lmsP - vec3(intensity)));
  vec3 blended = mix(skewed, scaled, GT7_BLEND_RATIO);
  vec3 out2020 = GT7_SDR_CORRECTION * min(blended, vec3(GT7_PEAK_FB));
  return clamp(GT7_REC2020_TO_REC709 * out2020, 0.0, 1.0);
}
#endif
`;

const CUSTOM_TONEMAPPING_STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
let threeCustomInstalled = false;

/**
 * Installs GT7 SDR tone mapping into `THREE.ShaderChunk.tonemapping_pars_fragment`
 * so `renderer.toneMapping = THREE.CustomToneMapping` applies Polyphony's GT7 filmic
 * curve across all materials and post-processing passes. Idempotent.
 */
export function installGt7ThreeToneMapping(): boolean {
  if (threeCustomInstalled) return true;
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (!chunk) return false;
  if (chunk.includes('gt7ToneMapSdr')) {
    threeCustomInstalled = true;
    return true;
  }
  if (!chunk.includes(CUSTOM_TONEMAPPING_STUB)) {
    // Fallback regex in case Three.js whitespace differs slightly across versions
    const regex = /vec3\s+CustomToneMapping\s*\(\s*vec3\s+color\s*\)\s*\{\s*return\s+color;\s*\}/;
    if (!regex.test(chunk)) {
      console.warn('[gt7ToneMapping] CustomToneMapping stub not found; keeping fallback.');
      return false;
    }
    THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(
      regex,
      `${GT7_TONE_MAPPING_GLSL}\nvec3 CustomToneMapping( vec3 color ) { return gt7ToneMapSdr( color * toneMappingExposure ); }`
    );
    threeCustomInstalled = true;
    return true;
  }
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(
    CUSTOM_TONEMAPPING_STUB,
    `${GT7_TONE_MAPPING_GLSL}\nvec3 CustomToneMapping( vec3 color ) { return gt7ToneMapSdr( color * toneMappingExposure ); }`
  );
  threeCustomInstalled = true;
  return true;
}

export function isGt7ToneMappingInstalled(): boolean {
  return threeCustomInstalled;
}

/**
 * Calibrated linear HDR emissive target luminance values paired with the GT7 Uchimura
 * roll-off shoulder (`P = 1.0`, `m = 0.22`) so flush taillights, brake lights, streetlamps,
 * and tunnel lights trigger clean soft HDR glow without clipping white paint or sky clouds.
 */
export const GT7_HDR_GLOW_TARGETS = {
  BLOOM_THRESHOLD_NIGHT: 1.12,
  BLOOM_THRESHOLD_WET_DAY: 1.18,
  TAILLIGHT_EMISSIVE: 2.2,
  BRAKELIGHT_EMISSIVE: 3.4,
  STREETLAMP_EMISSIVE: 2.8,
  TUNNELLAMP_EMISSIVE: 2.4,
} as const;

