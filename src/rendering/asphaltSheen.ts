import * as THREE from 'three';
import { sharedCloudShadowUniforms } from './physicalSky';
import {
  WORLD_UNITS_PER_METER,
  bindWorldScaleUniforms,
} from './worldScale';

/**
 * Full Wet Asphalt Sheen, Concentric Rain Ripples, Anisotropic Streetlamp Streaks,
 * Curved-Track UV Drying Line & Cloud Shadows — LibreCorsa Deep Upgrade Part 1.
 *
 * Calibrated strictly via centralized `worldScale.ts` (`WORLD_UNITS_PER_METER = 0.003388`,
 * `uMetersPerUnit = 295.16`) so puddle fields, expanding raindrop rings, streetlamp streaks,
 * and twin headlight pools match true physical meters across all biomes and tracks.
 */

export const ASPHALT_SHEEN = {
  DRY_ROUGHNESS: 0.90,
  WET_ROUGHNESS: 0.13,
  PUDDLE_ROUGHNESS: 0.04,
  /** Deep charcoal-black wet tarmac darkening (eliminates milky white wet road!) */
  WET_ALBEDO: 0.27,
  DRIED_LINE_ROUGHNESS: 0.44,
  RUBBER_GROOVE_ALBEDO: 0.84,
  SHIMMER_START_WU: 0.14,
  SHIMMER_END_WU: 0.54,
  SHIMMER_FAR_ROUGHNESS: 0.56,
  WORLD_UNITS_PER_METER,
} as const;

export interface AsphaltSheenUniforms {
  uLc26Wetness: { value: number };
  uLc26StandingWater: { value: number };
  uLc26RainIntensity: { value: number };
  uLc26NightFactor: { value: number };
  uLc26Time: { value: number };
  uLc26SunDir: { value: THREE.Vector3 };
  uLc26SunColor: { value: THREE.Color };
  uLc26SkyReflectCol: { value: THREE.Color };
  uLc26PlayerPos: { value: THREE.Vector3 };
  uLc26PlayerForward: { value: THREE.Vector3 };
  uLc26HeadlightLevel: { value: number };
  uLc26TrackHalfWidthWu: { value: number };
  uLc26DryingProgress: { value: number };
  uLc26RubberDensity: { value: number };
  uLc26GrooveOffsetM: { value: number };
  uLc26UseUvLateral: { value: number };
  uLc26StreetLampIntensity: { value: number };
  uLc26StreetLampColor: { value: THREE.Color };
  uLc26AheadTailPos: { value: THREE.Vector3 };
  uLc26AheadTailIntensity: { value: number };
  uLc26QualityLevel: { value: number };
  uLc26LampPositions: { value: THREE.Vector3[] };
  uLc26LampCount: { value: number };
}

export const MAX_ASPHALT_STREETLAMPS = 8;

export const sharedAsphaltSheenUniforms: AsphaltSheenUniforms = {
  uLc26Wetness: { value: 0.0 },
  uLc26StandingWater: { value: 0.0 },
  uLc26RainIntensity: { value: 0.0 },
  uLc26NightFactor: { value: 0.0 },
  uLc26Time: { value: 0.0 },
  uLc26SunDir: { value: new THREE.Vector3(0.3, 0.45, -0.84).normalize() },
  uLc26SunColor: { value: new THREE.Color(0xfff5e0) },
  uLc26SkyReflectCol: { value: new THREE.Color(0x526478) },
  uLc26PlayerPos: { value: new THREE.Vector3(0, 0, 0) },
  uLc26PlayerForward: { value: new THREE.Vector3(0, 0, -1) },
  uLc26HeadlightLevel: { value: 0.0 },
  uLc26TrackHalfWidthWu: { value: 0.0305 },
  uLc26DryingProgress: { value: 0.68 },
  uLc26RubberDensity: { value: 0.42 },
  uLc26GrooveOffsetM: { value: 0.0 },
  uLc26UseUvLateral: { value: 1.0 },
  uLc26StreetLampIntensity: { value: 0.0 },
  uLc26StreetLampColor: { value: new THREE.Color(0xffb45a) },
  uLc26AheadTailPos: { value: new THREE.Vector3(0, 0, 0) },
  uLc26AheadTailIntensity: { value: 0.0 },
  uLc26QualityLevel: { value: 1.0 },
  uLc26LampPositions: {
    value: Array.from({ length: MAX_ASPHALT_STREETLAMPS }, () => new THREE.Vector3()),
  },
  uLc26LampCount: { value: 0 },
};

export function setAsphaltStreetLampPositions(
  positions: ReadonlyArray<THREE.Vector3> | null | undefined,
  count?: number
): void {
  if (!positions || positions.length === 0) {
    sharedAsphaltSheenUniforms.uLc26LampCount.value = 0;
    return;
  }
  const safeCount = Math.min(
    MAX_ASPHALT_STREETLAMPS,
    typeof count === 'number' ? Math.max(0, count) : positions.length
  );
  const targetArr = sharedAsphaltSheenUniforms.uLc26LampPositions.value;
  for (let i = 0; i < safeCount; i++) {
    if (positions[i]) {
      targetArr[i].copy(positions[i]);
    }
  }
  sharedAsphaltSheenUniforms.uLc26LampCount.value = safeCount;
}

export function setAsphaltQuality(tier: 'low' | 'medium' | 'high' | string): void {
  const norm = String(tier || 'medium').toLowerCase();
  sharedAsphaltSheenUniforms.uLc26QualityLevel.value =
    norm === 'low' ? 0.0 : norm === 'high' || norm === 'ultra' ? 2.0 : 1.0;
}

export function setAsphaltWetness(wetness: number): void {
  sharedAsphaltSheenUniforms.uLc26Wetness.value = THREE.MathUtils.clamp(Number(wetness) || 0, 0, 1);
}

export function setAsphaltStandingWater(standingWaterMm: number, rainIntensity = 0): void {
  sharedAsphaltSheenUniforms.uLc26StandingWater.value = THREE.MathUtils.clamp(
    (Number(standingWaterMm) || 0) / 2.4,
    0,
    1
  );
  sharedAsphaltSheenUniforms.uLc26RainIntensity.value = THREE.MathUtils.clamp(
    Number(rainIntensity) || 0,
    0,
    1
  );
}

export function setAsphaltDryingLine(
  dryingProgress01: number,
  rubberDensity01 = 0.4,
  roadHalfWidthM = 9.0,
  grooveOffsetM = 0.0,
  useUvLateral = true
): void {
  sharedAsphaltSheenUniforms.uLc26DryingProgress.value = THREE.MathUtils.clamp(
    Number(dryingProgress01) || 0,
    0,
    1
  );
  sharedAsphaltSheenUniforms.uLc26RubberDensity.value = THREE.MathUtils.clamp(
    Number(rubberDensity01) || 0,
    0,
    1
  );
  if (Number.isFinite(roadHalfWidthM) && roadHalfWidthM > 1.5) {
    sharedAsphaltSheenUniforms.uLc26TrackHalfWidthWu.value =
      roadHalfWidthM * WORLD_UNITS_PER_METER;
  }
  sharedAsphaltSheenUniforms.uLc26GrooveOffsetM.value = Number(grooveOffsetM) || 0;
  sharedAsphaltSheenUniforms.uLc26UseUvLateral.value = useUvLateral ? 1.0 : 0.0;
}

export function setAsphaltLighting(
  sunDir: THREE.Vector3 | null | undefined,
  sunColor: THREE.Color | null | undefined,
  skyReflectColor: THREE.Color | null | undefined,
  streetLampIntensity?: number,
  streetLampHex?: number
): void {
  if (sunDir) {
    sharedAsphaltSheenUniforms.uLc26SunDir.value.copy(sunDir).normalize();
    const sunElev = THREE.MathUtils.clamp(sunDir.y, -0.3, 1.0);
    sharedAsphaltSheenUniforms.uLc26NightFactor.value =
      1.0 - THREE.MathUtils.smoothstep(sunElev, 0.04, 0.24);
  }
  if (sunColor) {
    sharedAsphaltSheenUniforms.uLc26SunColor.value.copy(sunColor);
  }
  if (skyReflectColor) {
    const rain = sharedAsphaltSheenUniforms.uLc26RainIntensity.value;
    const night = sharedAsphaltSheenUniforms.uLc26NightFactor.value;
    // Restrained dark slate reflection tint so wet tarmac stays glossy dark charcoal, never milky white!
    const reflectScale = THREE.MathUtils.lerp(0.54, 0.28, rain) * (1.0 - night * 0.48);
    sharedAsphaltSheenUniforms.uLc26SkyReflectCol.value
      .copy(skyReflectColor)
      .multiplyScalar(reflectScale);
  }
  if (typeof streetLampIntensity === 'number') {
    sharedAsphaltSheenUniforms.uLc26StreetLampIntensity.value = THREE.MathUtils.clamp(
      streetLampIntensity,
      0,
      1.5
    );
  }
  if (typeof streetLampHex === 'number') {
    sharedAsphaltSheenUniforms.uLc26StreetLampColor.value.setHex(streetLampHex);
  }
}

export function setAsphaltPlayerHeadlights(
  playerPos: THREE.Vector3 | null | undefined,
  playerForward: THREE.Vector3 | null | undefined,
  headLevel: number,
  aheadTailPos?: THREE.Vector3 | null,
  aheadTailIntensity = 0
): void {
  if (playerPos) sharedAsphaltSheenUniforms.uLc26PlayerPos.value.copy(playerPos);
  if (playerForward) sharedAsphaltSheenUniforms.uLc26PlayerForward.value.copy(playerForward).normalize();
  sharedAsphaltSheenUniforms.uLc26HeadlightLevel.value = THREE.MathUtils.clamp(
    Number(headLevel) || 0,
    0,
    1
  );
  if (aheadTailPos && aheadTailIntensity > 0.02) {
    sharedAsphaltSheenUniforms.uLc26AheadTailPos.value.copy(aheadTailPos);
    sharedAsphaltSheenUniforms.uLc26AheadTailIntensity.value = THREE.MathUtils.clamp(
      aheadTailIntensity,
      0,
      1
    );
  } else {
    sharedAsphaltSheenUniforms.uLc26AheadTailIntensity.value = 0.0;
  }
}

export function advanceAsphaltRain(dt: number): void {
  sharedAsphaltSheenUniforms.uLc26Time.value += Math.min(Math.max(dt || 0, 0), 0.05);
}

/**
 * Patches any road MeshStandardMaterial / MeshPhysicalMaterial with:
 *  - Smooth dark-charcoal scanned-asphalt micro-grain (zero gravel/bubble-wrap)
 *  - Expanding concentric raindrop splash ripples (`lc26Ripples`) in real meters
 *  - Anisotropic GGX vertical wet-road specular streaks (streetlamps + ahead taillights + player beams)
 *  - Curved-track UV lateral drying-line & rubbered racing groove
 *  - Animated cloud shadow modulation on `High` quality
 *  - Single deterministic `customProgramCacheKey` across all biomes/tracks
 */
export function applyAsphaltSheen<T extends THREE.MeshStandardMaterial>(
  material: T,
  _tag = 'lc26_asphalt_sheen_v6'
): T {
  if (!material || material.userData?.lc26AsphaltSheenPatched) {
    return material;
  }

  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);

  // Single deterministic program key across all highways & curved tracks (zero recompile stalls!)
  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return `${base}|lc26_asphalt_sheen_v6`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') {
      prevCompile(shader, renderer);
    }

    bindWorldScaleUniforms(shader.uniforms);
    shader.uniforms.uLc26Wetness = sharedAsphaltSheenUniforms.uLc26Wetness;
    shader.uniforms.uLc26StandingWater = sharedAsphaltSheenUniforms.uLc26StandingWater;
    shader.uniforms.uLc26RainIntensity = sharedAsphaltSheenUniforms.uLc26RainIntensity;
    shader.uniforms.uLc26NightFactor = sharedAsphaltSheenUniforms.uLc26NightFactor;
    shader.uniforms.uLc26Time = sharedAsphaltSheenUniforms.uLc26Time;
    shader.uniforms.uLc26SunDir = sharedAsphaltSheenUniforms.uLc26SunDir;
    shader.uniforms.uLc26SunColor = sharedAsphaltSheenUniforms.uLc26SunColor;
    shader.uniforms.uLc26SkyReflectCol = sharedAsphaltSheenUniforms.uLc26SkyReflectCol;
    shader.uniforms.uLc26PlayerPos = sharedAsphaltSheenUniforms.uLc26PlayerPos;
    shader.uniforms.uLc26PlayerForward = sharedAsphaltSheenUniforms.uLc26PlayerForward;
    shader.uniforms.uLc26HeadlightLevel = sharedAsphaltSheenUniforms.uLc26HeadlightLevel;
    shader.uniforms.uLc26TrackHalfWidthWu = sharedAsphaltSheenUniforms.uLc26TrackHalfWidthWu;
    shader.uniforms.uLc26DryingProgress = sharedAsphaltSheenUniforms.uLc26DryingProgress;
    shader.uniforms.uLc26RubberDensity = sharedAsphaltSheenUniforms.uLc26RubberDensity;
    shader.uniforms.uLc26GrooveOffsetM = sharedAsphaltSheenUniforms.uLc26GrooveOffsetM;
    shader.uniforms.uLc26UseUvLateral = sharedAsphaltSheenUniforms.uLc26UseUvLateral;
    shader.uniforms.uLc26StreetLampIntensity = sharedAsphaltSheenUniforms.uLc26StreetLampIntensity;
    shader.uniforms.uLc26StreetLampColor = sharedAsphaltSheenUniforms.uLc26StreetLampColor;
    shader.uniforms.uLc26AheadTailPos = sharedAsphaltSheenUniforms.uLc26AheadTailPos;
    shader.uniforms.uLc26AheadTailIntensity = sharedAsphaltSheenUniforms.uLc26AheadTailIntensity;
    shader.uniforms.uLc26QualityLevel = sharedAsphaltSheenUniforms.uLc26QualityLevel;
    shader.uniforms.uLc26LampPositions = sharedAsphaltSheenUniforms.uLc26LampPositions;
    shader.uniforms.uLc26LampCount = sharedAsphaltSheenUniforms.uLc26LampCount;

    // Animated volumetric cloud shadows synchronized with physicalSky.ts
    shader.uniforms.uLc26CloudShadowTex = sharedCloudShadowUniforms.uLc26CloudShadowTex;
    shader.uniforms.uLc26CloudShadowOffset = sharedCloudShadowUniforms.uLc26CloudShadowOffset;
    shader.uniforms.uLc26CloudShadowScale = sharedCloudShadowUniforms.uLc26CloudShadowScale;
    shader.uniforms.uLc26CloudShadowCoverage = sharedCloudShadowUniforms.uLc26CloudShadowCoverage;
    shader.uniforms.uLc26CloudShadowStrength = sharedCloudShadowUniforms.uLc26CloudShadowStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vLc26WorldPos;
varying vec2 vLc26RoadUv;
`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLc26RoadUv = uv;
`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 lc26Wp = modelMatrix * vec4(transformed, 1.0);
vLc26WorldPos = lc26Wp.xyz;
`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vLc26WorldPos;
varying vec2 vLc26RoadUv;
uniform float uMetersPerUnit;
uniform float uWorldUnitsPerMeter;
uniform float uLc26Wetness;
uniform float uLc26StandingWater;
uniform float uLc26RainIntensity;
uniform float uLc26NightFactor;
uniform float uLc26Time;
uniform vec3 uLc26SunDir;
uniform vec3 uLc26SunColor;
uniform vec3 uLc26SkyReflectCol;
uniform vec3 uLc26PlayerPos;
uniform vec3 uLc26PlayerForward;
uniform float uLc26HeadlightLevel;
uniform float uLc26TrackHalfWidthWu;
uniform float uLc26DryingProgress;
uniform float uLc26RubberDensity;
uniform float uLc26GrooveOffsetM;
uniform float uLc26UseUvLateral;
uniform float uLc26StreetLampIntensity;
uniform vec3 uLc26StreetLampColor;
uniform vec3 uLc26AheadTailPos;
uniform float uLc26AheadTailIntensity;
uniform float uLc26QualityLevel;
uniform vec3 uLc26LampPositions[8];
uniform int uLc26LampCount;
uniform sampler2D uLc26CloudShadowTex;
uniform vec2 uLc26CloudShadowOffset;
uniform float uLc26CloudShadowScale;
uniform float uLc26CloudShadowCoverage;
uniform float uLc26CloudShadowStrength;

float lc26Hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

vec2 lc26Hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float lc26Noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(lc26Hash21(i), lc26Hash21(i + vec2(1.0, 0.0)), u.x),
    mix(lc26Hash21(i + vec2(0.0, 1.0)), lc26Hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Broad, smooth rainwater sheet variation in real meters (zero bubble-wrap!)
float lc26PuddleField(vec2 worldMeters) {
  float n1 = lc26Noise(worldMeters * 0.040);
  float n2 = lc26Noise(worldMeters * 0.098 + vec2(13.7, 5.2));
  return n1 * 0.74 + n2 * 0.26;
}

// Fine scanned-asphalt aggregate micro-grain (subtle smooth tarmac texture, never coarse gravel)
float lc26MicroGrain(vec2 worldMeters) {
  return lc26Noise(worldMeters * 2.8) * 0.6 + lc26Noise(worldMeters * 6.4 + vec2(7.1, 3.3)) * 0.4;
}

// Genuine LibreCorsa expanding concentric raindrop splash ripples in real meters (2 staggered layers)
vec2 lc26Ripples(vec2 worldMeters, float t) {
  vec2 grad = vec2(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 1.65 : 2.55;
    vec2 p = worldMeters * scale + vec2(float(layer) * 17.3, float(layer) * 9.1);
    vec2 cell = floor(p);
    vec2 local = fract(p);
    vec2 rnd = lc26Hash22(cell + float(layer) * 41.7);
    float life = fract(t * (0.95 + rnd.x * 0.55) + rnd.y);
    vec2 center = 0.20 + rnd * 0.60;
    vec2 d = local - center;
    float dist = length(d) + 1e-4;
    float radius = life * 0.44;
    float ringEnv = exp(-pow((dist - radius) * 14.0, 2.0)) * (1.0 - life) * smoothstep(0.0, 0.12, life);
    float wave = sin((dist - radius) * 38.0) * ringEnv;
    grad += (d / dist) * wave;
  }
  return grad;
}

// Curved-track & highway UV-aware racing-line / progressive drying-groove mask
float lc26DryingLineMask(float latM, vec2 worldMeters, float trackHalfM) {
  float laneCenterM = clamp(trackHalfM * 0.44, 2.0, 4.8);
  float xShift = latM - uLc26GrooveOffsetM * 0.28;
  float dLeftLane = abs(xShift + laneCenterM);
  float dRightLane = abs(xShift - laneCenterM);
  float dCenterFast = abs(xShift);
  float wheelPairL = exp(-pow((dLeftLane - 0.85) / 0.54, 2.0)) + exp(-pow((dLeftLane + 0.85) / 0.54, 2.0));
  float wheelPairR = exp(-pow((dRightLane - 0.85) / 0.54, 2.0)) + exp(-pow((dRightLane + 0.85) / 0.54, 2.0));
  float wheelPairC = exp(-pow((dCenterFast - 0.85) / 0.58, 2.0)) * 0.56;
  float roadMask = 1.0 - smoothstep(trackHalfM * 0.82, trackHalfM * 1.02, abs(latM));
  float groovePatch = 0.90 + 0.10 * lc26Noise(worldMeters * vec2(0.045, 0.024));
  return clamp((wheelPairL + wheelPairR + wheelPairC) * roadMask * groovePatch, 0.0, 1.0);
}
`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 lc26RoadMeters = vLc26WorldPos.xz * uMetersPerUnit;
float lc26TrackHalfM = uLc26TrackHalfWidthWu * uMetersPerUnit;
// Use curved-track UV lateral coordinate [0..1] when available so drying grooves curve around corners!
float lc26UvLatM = (vLc26RoadUv.x - 0.5) * 2.0 * lc26TrackHalfM;
float lc26LatMeters = mix(lc26RoadMeters.x, lc26UvLatM, step(0.5, uLc26UseUvLateral));

float lc26PuddleRaw = lc26PuddleField(lc26RoadMeters);
float lc26GrooveMask = lc26DryingLineMask(lc26LatMeters, lc26RoadMeters, lc26TrackHalfM);
float lc26DryingMask = lc26GrooveMask * uLc26DryingProgress * smoothstep(0.08, 0.35, uLc26Wetness);
float lc26PuddleThresh = mix(0.74, 0.37, uLc26StandingWater);
float lc26PuddleMask = smoothstep(lc26PuddleThresh, lc26PuddleThresh + 0.24, lc26PuddleRaw) * uLc26StandingWater * (1.0 - lc26DryingMask * 0.72);

// Smooth fine-aggregate tarmac variation (very gentle — never noisy gravel!)
float lc26Grain = (lc26MicroGrain(lc26RoadMeters) - 0.5) * 0.055;
// Deep charcoal-black wet asphalt darkening + rubbered racing groove
float lc26DryDarken = mix(1.0, ${ASPHALT_SHEEN.RUBBER_GROOVE_ALBEDO.toFixed(2)}, lc26GrooveMask * (0.30 + 0.34 * uLc26RubberDensity));
float lc26EffectiveWet = clamp(uLc26Wetness * (1.0 - lc26DryingMask * 0.60), 0.0, 1.0);
float lc26WetDarken = mix(1.0, ${ASPHALT_SHEEN.WET_ALBEDO.toFixed(2)}, lc26EffectiveWet);
lc26WetDarken *= mix(1.0, 0.72, lc26PuddleMask);

// Animated cloud shadow modulation across sunlit tarmac on High quality
float lc26CloudShade = 1.0;
if (uLc26CloudShadowStrength > 0.01) {
  vec2 csUv = lc26RoadMeters * uLc26CloudShadowScale + uLc26CloudShadowOffset;
  vec4 csLut = texture2D(uLc26CloudShadowTex, csUv);
  float csShape = mix(csLut.r, csLut.a, 0.45);
  float csThresh = mix(0.74, 0.28, clamp(uLc26CloudShadowCoverage, 0.0, 1.0));
  float csMask = smoothstep(csThresh - 0.14, csThresh + 0.24, csShape);
  lc26CloudShade = 1.0 - csMask * uLc26CloudShadowStrength;
}

diffuseColor.rgb *= (lc26WetDarken * lc26DryDarken * lc26CloudShade + lc26Grain * (1.0 - lc26PuddleMask * 0.85));
`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float lc26CamDist = length(cameraPosition - vLc26WorldPos);
float lc26ShimmerT = smoothstep(${ASPHALT_SHEEN.SHIMMER_START_WU.toFixed(4)}, ${ASPHALT_SHEEN.SHIMMER_END_WU.toFixed(4)}, lc26CamDist);
float lc26WetRough = mix(roughnessFactor, ${ASPHALT_SHEEN.WET_ROUGHNESS.toFixed(3)}, uLc26Wetness);
lc26WetRough = mix(lc26WetRough, ${ASPHALT_SHEEN.DRIED_LINE_ROUGHNESS.toFixed(3)}, lc26DryingMask * 0.80);
lc26WetRough = mix(lc26WetRough, ${ASPHALT_SHEEN.PUDDLE_ROUGHNESS.toFixed(3)}, lc26PuddleMask * 0.90);
float lc26MinFarRough = mix(${ASPHALT_SHEEN.SHIMMER_FAR_ROUGHNESS.toFixed(3)}, 0.30, uLc26Wetness);
roughnessFactor = mix(lc26WetRough, max(lc26WetRough, lc26MinFarRough), lc26ShimmerT);
`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
  vec3 lc26V = normalize(cameraPosition - vLc26WorldPos);
  vec2 lc26RippleGrad = vec2(0.0);
  if (uLc26RainIntensity > 0.06 && lc26PuddleMask > 0.05 && lc26ShimmerT < 0.85 && uLc26QualityLevel >= 0.5) {
    lc26RippleGrad = lc26Ripples(lc26RoadMeters, uLc26Time) * (0.026 * uLc26RainIntensity * lc26PuddleMask * (1.0 - lc26ShimmerT));
  }
  vec3 lc26N = normalize(vec3(lc26RippleGrad.x, 1.0, lc26RippleGrad.y));
  float lc26NV = clamp(dot(lc26N, lc26V), 0.0, 1.0);

  // Smooth extreme grazing roll-off so wet asphalt stays deep charcoal-black instead of turning milky white!
  float lc26GrazingGuard = smoothstep(0.032, 0.24, lc26NV);
  float lc26Fresnel = (0.02 + 0.98 * pow(1.0 - lc26NV, 4.8)) * lc26GrazingGuard;

  // 1. Localized glossy puddle sky sheen (clean dark tarmac contrast between puddles)
  float lc26WetBoost = uLc26Wetness * (1.0 - lc26ShimmerT * 0.74) * (1.0 - lc26DryingMask * 0.65);
  vec3 lc26BaseRoadColor = gl_FragColor.rgb;
  float lc26PuddleSheen = lc26Fresnel * lc26WetBoost * (0.045 + 0.25 * lc26PuddleMask);
  gl_FragColor.rgb += uLc26SkyReflectCol * lc26PuddleSheen;

  // 2. Crisp directional sun/moon reflection streak across wet puddles
  if (uLc26Wetness > 0.08) {
    vec3 lc26H = normalize(normalize(uLc26SunDir) + lc26V);
    float lc26SpecPow = mix(48.0, 175.0, lc26PuddleMask);
    float lc26SunSpec = pow(max(dot(lc26N, lc26H), 0.0), lc26SpecPow) * lc26WetBoost * (0.12 + 0.38 * lc26PuddleMask);
    gl_FragColor.rgb += uLc26SunColor * lc26SunSpec * (1.0 - uLc26RainIntensity * 0.55);
  }

  // 3. Anisotropic vertical GGX specular streaks from active streetlamps (or periodic spacing fallback)
  if (uLc26Wetness > 0.14 && uLc26StreetLampIntensity > 0.05) {
    float lampStreak = 0.0;
    float streakRipple = 0.85 + 0.30 * sin(lc26RoadMeters.y * 2.4 + lc26RippleGrad.y * 28.0);
    if (uLc26LampCount > 0) {
      for (int li = 0; li < 8; li++) {
        if (li >= uLc26LampCount) break;
        vec2 lampXZ = uLc26LampPositions[li].xz * uMetersPerUnit;
        float dxL = abs(lc26RoadMeters.x - lampXZ.x);
        float dzL = abs(lc26RoadMeters.y - lampXZ.y);
        float latTight = exp(-pow(dxL / mix(3.4, 2.2, lc26PuddleMask), 2.0));
        float longStretch = exp(-pow(dzL / mix(10.5, 17.0, lc26PuddleMask), 2.0));
        lampStreak += latTight * longStretch;
      }
      lampStreak = clamp(lampStreak, 0.0, 1.35) * streakRipple * lc26Fresnel * lc26WetBoost * (0.42 + 0.58 * lc26PuddleMask);
    } else {
      float lampSpacingM = 38.0;
      float alongCoordM = lc26RoadMeters.y;
      float nearestZ = (floor(alongCoordM / lampSpacingM + 0.5)) * lampSpacingM;
      float dzLamp = abs(alongCoordM - nearestZ);
      float lampSideX = lc26TrackHalfM * 0.92;
      float dxL = abs(lc26LatMeters + lampSideX);
      float dxR = abs(lc26LatMeters - lampSideX);
      float dxMin = min(dxL, dxR);
      float latTight = exp(-pow(dxMin / mix(2.2, 1.35, lc26PuddleMask), 2.0));
      float longStretch = exp(-pow(dzLamp / mix(8.5, 14.5, lc26PuddleMask), 2.0));
      lampStreak = latTight * longStretch * streakRipple * lc26Fresnel * lc26WetBoost * (0.36 + 0.64 * lc26PuddleMask);
    }
    gl_FragColor.rgb += uLc26StreetLampColor * lampStreak * uLc26StreetLampIntensity * 0.88;
  }

  // 4. Wet tarmac crimson taillight reflection streak under closest rival/traffic ahead
  if (uLc26Wetness > 0.14 && uLc26AheadTailIntensity > 0.04) {
    vec3 toTail = vLc26WorldPos - uLc26AheadTailPos;
    vec3 fwdTail = normalize(vec3(uLc26PlayerForward.x, 0.0, uLc26PlayerForward.z));
    vec3 rightTail = vec3(-fwdTail.z, 0.0, fwdTail.x);
    float tailBehindM = -dot(toTail, fwdTail) * uMetersPerUnit;
    float tailLatM = dot(toTail, rightTail) * uMetersPerUnit;
    if (tailBehindM > 0.3 && tailBehindM < 18.0 && abs(tailLatM) < 4.5) {
      float tailLatEnv = exp(-pow((abs(tailLatM) - 0.58) / 0.68, 2.0));
      float tailLongEnv = exp(-tailBehindM * 0.16) * smoothstep(0.3, 1.6, tailBehindM);
      float tailStreak = tailLatEnv * tailLongEnv * uLc26AheadTailIntensity * lc26WetBoost * (0.42 + 0.58 * lc26PuddleMask);
      gl_FragColor.rgb += vec3(1.15, 0.12, 0.07) * tailStreak * (0.45 + 0.55 * uLc26NightFactor);
    }
  }

  // 5. Crisp twin forward low-beam headlight pools strictly in Twilight, Midnight, or Rain (never bright daylight!)
  if (uLc26HeadlightLevel > 0.08 && (uLc26NightFactor > 0.45 || uLc26RainIntensity > 0.18)) {
    vec3 lc26ToFrag = vLc26WorldPos - uLc26PlayerPos;
    vec3 lc26Fwd = normalize(vec3(uLc26PlayerForward.x, 0.0, uLc26PlayerForward.z));
    vec3 lc26Right = vec3(-lc26Fwd.z, 0.0, lc26Fwd.x);
    float lc26AheadM = dot(lc26ToFrag, lc26Fwd) * uMetersPerUnit;
    float lc26LatM = dot(lc26ToFrag, lc26Right) * uMetersPerUnit;
    if (lc26AheadM > 1.8 && lc26AheadM < 34.0) {
      float lc26Spread = 0.76 + lc26AheadM * 0.135;
      float lc26BeamL = exp(-pow((lc26LatM + 0.68) / lc26Spread, 2.0));
      float lc26BeamR = exp(-pow((lc26LatM - 0.68) / lc26Spread, 2.0));
      float lc26Twin = clamp((lc26BeamL + lc26BeamR) * 0.68, 0.0, 1.0);
      float lc26Range = smoothstep(1.8, 5.2, lc26AheadM) * (1.0 - smoothstep(12.0, 34.0, lc26AheadM));
      float lc26WetMult = mix(0.24, 0.62 + 0.38 * lc26PuddleMask, uLc26Wetness);
      float lc26BeamPower = lc26Twin * lc26Range * uLc26HeadlightLevel * lc26WetMult * (0.36 + 0.64 * uLc26NightFactor);
      gl_FragColor.rgb += vec3(0.95, 0.97, 1.0) * lc26BeamPower * 0.64;
    }
  }
  vec3 lc26AddedRoadLight = max(gl_FragColor.rgb - lc26BaseRoadColor, vec3(0.0));
  float lc26AddedEnergy = max(max(lc26AddedRoadLight.r, lc26AddedRoadLight.g), lc26AddedRoadLight.b);
  float lc26EnergyScale = 0.42 / (0.42 + lc26AddedEnergy);
  gl_FragColor.rgb = lc26BaseRoadColor + lc26AddedRoadLight * lc26EnergyScale;
}
#include <dithering_fragment>`
      );
  };

  material.userData = {
    ...(material.userData || {}),
    lc26AsphaltSheenPatched: true,
  };
  material.needsUpdate = true;
  return material;
}

export const patchAsphaltSheenMaterial = applyAsphaltSheen;
