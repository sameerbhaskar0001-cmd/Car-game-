import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {
  normalizePhase1TimeOfDay,
  normalizePhase1Weather,
  type Phase1TimeOfDay,
  type Phase1WeatherMode,
} from './lightingLook';

/**
 * Nitro Highway Layered Post-Processing & Quality Tier Budget (TypeScript adaptation of
 * renderer.js + graphics.js + lighting.js calibrated for Chase Master GT7 tone mapping).
 *
 * - Subtle filmic S-curve contrast & split-tone shadow/highlight grade for Midnight, Twilight,
 *   Sunset, and Wet Rainstorm tracks (zero milky washout, center corridor stays razor-sharp)
 * - Peripheral high-speed radial velocity blur & subtle nitro edge pulse on Medium/High
 * - Strict mobile DPR cap (<= 1.5) and quality-budgeted prop/bloom/shadow densities
 */
export interface NitroQualityProfile {
  readonly id: 'low' | 'medium' | 'high';
  readonly maxMobileDpr: number;
  readonly maxDesktopDpr: number;
  readonly bloomStrengthScale: number;
  readonly useColorGrade: boolean;
  readonly motionBlurStrength: number;
  readonly propDensityScale: number;
  readonly streetlightIntervalMult: number;
  readonly gantryIntervalMult: number;
  readonly overpassIntervalMult: number;
  readonly chevronDensityScale: number;
}

export const NITRO_QUALITY_PROFILES: Record<'low' | 'medium' | 'high', NitroQualityProfile> = {
  low: {
    id: 'low',
    maxMobileDpr: 1.0,
    maxDesktopDpr: 1.35,
    bloomStrengthScale: 0.0,
    useColorGrade: false,
    motionBlurStrength: 0.0,
    propDensityScale: 0.55,
    streetlightIntervalMult: 1.5,
    gantryIntervalMult: 1.5,
    overpassIntervalMult: 1.6,
    chevronDensityScale: 0.5,
  },
  medium: {
    id: 'medium',
    maxMobileDpr: 1.25,
    maxDesktopDpr: 1.75,
    bloomStrengthScale: 0.84,
    useColorGrade: true,
    motionBlurStrength: 0.14,
    propDensityScale: 0.8,
    streetlightIntervalMult: 1.15,
    gantryIntervalMult: 1.15,
    overpassIntervalMult: 1.2,
    chevronDensityScale: 0.78,
  },
  high: {
    id: 'high',
    maxMobileDpr: 1.5,
    maxDesktopDpr: 2.0,
    bloomStrengthScale: 1.0,
    useColorGrade: true,
    motionBlurStrength: 0.22,
    propDensityScale: 1.0,
    streetlightIntervalMult: 1.0,
    gantryIntervalMult: 1.0,
    overpassIntervalMult: 1.0,
    chevronDensityScale: 1.0,
  },
};

export function resolveNitroQualityProfile(
  quality?: string | null
): NitroQualityProfile {
  const norm = String(quality || 'medium').toLowerCase();
  if (norm === 'low') return NITRO_QUALITY_PROFILES.low;
  if (norm === 'high' || norm === 'ultra' || norm === 'extreme') {
    return NITRO_QUALITY_PROFILES.high;
  }
  return NITRO_QUALITY_PROFILES.medium;
}

export interface NitroGradePreset {
  readonly contrast: number;
  readonly saturation: number;
  readonly warmth: number;
  readonly vignette: number;
  readonly shadowTint: readonly [number, number, number];
  readonly highlightTint: readonly [number, number, number];
}

const GRADE_PRESETS_BY_TOD: Record<Phase1TimeOfDay, NitroGradePreset> = {
  dawn: {
    contrast: 1.03,
    saturation: 1.05,
    warmth: 0.025,
    vignette: 0.1,
    shadowTint: [0.96, 0.96, 1.04],
    highlightTint: [1.04, 1.0, 0.96],
  },
  morning: {
    contrast: 1.03,
    saturation: 1.04,
    warmth: 0.015,
    vignette: 0.08,
    shadowTint: [0.98, 0.99, 1.02],
    highlightTint: [1.02, 1.01, 0.99],
  },
  noon: {
    contrast: 1.04,
    saturation: 1.05,
    warmth: 0.01,
    vignette: 0.08,
    shadowTint: [0.97, 0.99, 1.03],
    highlightTint: [1.02, 1.01, 0.99],
  },
  golden_hour: {
    contrast: 1.05,
    saturation: 1.08,
    warmth: 0.04,
    vignette: 0.11,
    shadowTint: [0.96, 0.95, 1.04],
    highlightTint: [1.05, 1.0, 0.94],
  },
  sunset: {
    contrast: 1.06,
    saturation: 1.1,
    warmth: 0.055,
    vignette: 0.12,
    shadowTint: [0.95, 0.93, 1.05],
    highlightTint: [1.06, 0.99, 0.92],
  },
  twilight: {
    contrast: 1.07,
    saturation: 1.08,
    warmth: -0.02,
    vignette: 0.14,
    shadowTint: [0.93, 0.96, 1.07],
    highlightTint: [1.05, 1.0, 0.96],
  },
  midnight: {
    contrast: 1.09,
    saturation: 1.1,
    warmth: -0.025,
    vignette: 0.16,
    shadowTint: [0.92, 0.96, 1.08],
    highlightTint: [1.05, 1.01, 0.97],
  },
};

const NITRO_CINEMATIC_SHADER = {
  name: 'NitroCinematicGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVelocityBlur: { value: 0.0 },
    uContrast: { value: 1.05 },
    uSaturation: { value: 1.06 },
    uWarmth: { value: 0.01 },
    uShadowTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uHighlightTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uVignette: { value: 0.12 },
    uAberration: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVelocityBlur;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uAberration;
    varying vec2 vUv;

    vec3 safeCol(vec3 c) {
      float r = (c.r >= 0.0 && c.r <= 65000.0) ? c.r : 0.0;
      float g = (c.g >= 0.0 && c.g <= 65000.0) ? c.g : 0.0;
      float b = (c.b >= 0.0 && c.b <= 65000.0) ? c.b : 0.0;
      return vec3(r, g, b);
    }

    void main() {
      vec2 center = vec2(0.5, 0.46);
      vec2 dir = vUv - center;
      float dist = length(dir);

      // Keep central driving corridor razor-sharp (zero blur for dist < 0.26)
      float edgeMask = smoothstep(0.26, 0.80, dist);
      float blurAmt = uVelocityBlur * edgeMask;

      vec3 col;
      if (blurAmt > 0.0008) {
        vec2 stepVec = dir * (blurAmt * 0.024);
        vec3 acc = safeCol(texture2D(tDiffuse, vUv).rgb) * 0.36;
        acc += safeCol(texture2D(tDiffuse, vUv - stepVec * 0.55).rgb) * 0.25;
        acc += safeCol(texture2D(tDiffuse, vUv - stepVec * 1.1).rgb) * 0.21;
        acc += safeCol(texture2D(tDiffuse, vUv - stepVec * 1.65).rgb) * 0.18;
        col = acc;
      } else {
        col = safeCol(texture2D(tDiffuse, vUv).rgb);
      }

      if (uAberration > 0.0008) {
        vec2 abOffset = dir * (uAberration * edgeMask * 0.0045);
        vec3 sR = safeCol(texture2D(tDiffuse, vUv + abOffset).rgb);
        vec3 sB = safeCol(texture2D(tDiffuse, vUv - abOffset).rgb);
        col.r = mix(col.r, sR.r, 0.55);
        col.b = mix(col.b, sB.b, 0.55);
      }

      // Split-tone contrast & saturation calibrated for GT7 output (preserves deep shadows & crisp highlights)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col *= mix(uShadowTint, uHighlightTint, smoothstep(0.10, 0.84, luma));
      col.r *= 1.0 + uWarmth;
      col.b *= 1.0 - uWarmth * 0.65;

      // Gentle filmic S-curve around mid-grey without clipping bright headlights/taillights
      col = (col - 0.5) * uContrast + 0.5;
      col = clamp(safeCol(col), vec3(0.0), vec3(1.0));

      float vig = 1.0 - smoothstep(0.48, 1.10, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(safeCol(col), 1.0);
    }
  `,
};

export function createCinematicGradePass(): ShaderPass {
  const pass = new ShaderPass(NITRO_CINEMATIC_SHADER);
  pass.material.customProgramCacheKey = () => 'nitro_cinematic_grade_v1';
  pass.enabled = false;
  return pass;
}

export function updateCinematicGradePass(
  pass: ShaderPass | null | undefined,
  tod?: string | null,
  weather?: string | null,
  quality?: string | null,
  speedRatio = 0,
  nitroActive = false
): void {
  if (!pass || !pass.uniforms) return;
  const profile = resolveNitroQualityProfile(quality);
  if (!profile.useColorGrade) {
    pass.enabled = false;
    return;
  }

  const safeTod: Phase1TimeOfDay = normalizePhase1TimeOfDay(tod);
  const safeWeather: Phase1WeatherMode = normalizePhase1Weather(weather);
  const preset = GRADE_PRESETS_BY_TOD[safeTod] || GRADE_PRESETS_BY_TOD.noon;

  const isStorm = safeWeather === 'heavy_storm';
  const isLightRain = safeWeather === 'light_rain';
  const isWet = isStorm || isLightRain;

  const contrast = preset.contrast + (isStorm ? 0.03 : isLightRain ? 0.015 : 0.0);
  const saturation = preset.saturation * (isStorm ? 0.95 : isLightRain ? 0.98 : 1.0);
  const warmth = preset.warmth + (isWet ? -0.025 : 0.0);
  const vignette = Math.min(0.20, preset.vignette + (nitroActive ? 0.035 : 0.0) + (isStorm ? 0.02 : 0.0));

  const highSpeed = Math.max(0, Math.min(1, (speedRatio - 0.56) / 0.44));
  const velocityBlur = (highSpeed * 0.58 + (nitroActive ? 0.28 : 0.0)) * profile.motionBlurStrength;
  const aberration = nitroActive ? 0.36 * (profile.motionBlurStrength / 0.22) : highSpeed * 0.09 * (profile.motionBlurStrength / 0.22);

  pass.enabled = true;
  pass.uniforms.uVelocityBlur.value = velocityBlur;
  pass.uniforms.uAberration.value = aberration;
  pass.uniforms.uContrast.value = contrast;
  pass.uniforms.uSaturation.value = saturation;
  pass.uniforms.uWarmth.value = warmth;
  pass.uniforms.uVignette.value = vignette;

  const st = pass.uniforms.uShadowTint.value as THREE.Vector3;
  const ht = pass.uniforms.uHighlightTint.value as THREE.Vector3;
  st.set(
    preset.shadowTint[0] * (isWet ? 0.96 : 1.0),
    preset.shadowTint[1] * (isWet ? 0.98 : 1.0),
    preset.shadowTint[2] * (isWet ? 1.04 : 1.0)
  );
  ht.set(preset.highlightTint[0], preset.highlightTint[1], preset.highlightTint[2]);
}
