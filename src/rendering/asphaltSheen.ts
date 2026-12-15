import * as THREE from 'three';

/**
 * Asphalt Specular Sheen, Anti-Shimmer Roughness & Progressive Drying Line —
 * adapted from LibreCorsa (`asphalt-sheen.ts` & `racing-line-visual.ts`).
 *
 * Calibrated for Phase 1 Visual Polish (`WORLD_UNITS_PER_METER = 0.003388`):
 *  - Wet asphalt in `Light Rain` and `Heavy Storm` stays **deep dark charcoal-black and glossy**
 *    instead of washing out into a milky white grazing sheet
 *  - Exposes exact `applyAsphaltSheen`, `setAsphaltQuality`, `setAsphaltWetness`,
 *    `setAsphaltStandingWater`, `setAsphaltDryingLine`, `setAsphaltLighting`,
 *    `setAsphaltPlayerHeadlights`, and `advanceAsphaltRain` APIs consumed by `main.js` & track builders
 */

export const ASPHALT_SHEEN = {
  DRY_ROUGHNESS: 0.90,
  WET_ROUGHNESS: 0.14,
  PUDDLE_ROUGHNESS: 0.045,
  /** Deep charcoal-black wet tarmac darkening (eliminates milky white wet road!) */
  WET_ALBEDO: 0.28,
  DRIED_LINE_ROUGHNESS: 0.44,
  RUBBER_GROOVE_ALBEDO: 0.86,
  SHIMMER_START_WU: 0.14,
  SHIMMER_END_WU: 0.52,
  SHIMMER_FAR_ROUGHNESS: 0.56,
  WORLD_UNITS_PER_METER: 0.003388,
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
  uLc26QualityLevel: { value: number };
}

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
  uLc26QualityLevel: { value: 1.0 },
};

export function setAsphaltQuality(tier: 'low' | 'medium' | 'high' | string): void {
  const norm = String(tier || 'medium').toLowerCase();
  sharedAsphaltSheenUniforms.uLc26QualityLevel.value =
    norm === 'low' ? 0.0 : norm === 'high' ? 2.0 : 1.0;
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
  grooveOffsetM = 0.0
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
      roadHalfWidthM * ASPHALT_SHEEN.WORLD_UNITS_PER_METER;
  }
  sharedAsphaltSheenUniforms.uLc26GrooveOffsetM.value = Number(grooveOffsetM) || 0;
}

export function setAsphaltLighting(
  sunDir: THREE.Vector3 | null | undefined,
  sunColor: THREE.Color | null | undefined,
  skyReflectColor: THREE.Color | null | undefined
): void {
  if (sunDir) {
    sharedAsphaltSheenUniforms.uLc26SunDir.value.copy(sunDir).normalize();
    // Derive night factor smoothly from sun elevation when sunDir is updated
    const sunElev = THREE.MathUtils.clamp(sunDir.y, -0.3, 1.0);
    sharedAsphaltSheenUniforms.uLc26NightFactor.value = 1.0 - THREE.MathUtils.smoothstep(sunElev, 0.04, 0.24);
  }
  if (sunColor) {
    sharedAsphaltSheenUniforms.uLc26SunColor.value.copy(sunColor);
  }
  if (skyReflectColor) {
    const rain = sharedAsphaltSheenUniforms.uLc26RainIntensity.value;
    const night = sharedAsphaltSheenUniforms.uLc26NightFactor.value;
    // Restrained dark slate reflection tint in rain so wet tarmac stays glossy black, NEVER milky white!
    const reflectScale = THREE.MathUtils.lerp(0.56, 0.30, rain) * (1.0 - night * 0.50);
    sharedAsphaltSheenUniforms.uLc26SkyReflectCol.value.copy(skyReflectColor).multiplyScalar(reflectScale);
  }
}

export function setAsphaltPlayerHeadlights(
  playerPos: THREE.Vector3 | null | undefined,
  playerForward: THREE.Vector3 | null | undefined,
  headLevel: number
): void {
  if (playerPos) sharedAsphaltSheenUniforms.uLc26PlayerPos.value.copy(playerPos);
  if (playerForward) sharedAsphaltSheenUniforms.uLc26PlayerForward.value.copy(playerForward).normalize();
  sharedAsphaltSheenUniforms.uLc26HeadlightLevel.value = THREE.MathUtils.clamp(
    Number(headLevel) || 0,
    0,
    1
  );
}

export function advanceAsphaltRain(dt: number): void {
  sharedAsphaltSheenUniforms.uLc26Time.value += Math.min(Math.max(dt || 0, 0), 0.05);
}

/**
 * Patches any road MeshStandardMaterial / MeshPhysicalMaterial with dark-glossy wet asphalt sheen,
 * anti-shimmer roughness, puddle mask, drying racing-line tracks, and crisp twin headlight road pools.
 */
export function applyAsphaltSheen<T extends THREE.MeshStandardMaterial>(
  material: T,
  tag = 'asphalt_sheen_v3'
): T {
  if (!material || material.userData?.lc26AsphaltSheenPatched) {
    return material;
  }

  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return `${base}|${tag}`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') {
      prevCompile(shader, renderer);
    }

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

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vLc26WorldPos;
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

float lc26Hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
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

float lc26PuddleField(vec2 worldMeters) {
  float n1 = lc26Noise(worldMeters * 0.075);
  float n2 = lc26Noise(worldMeters * 0.21 + vec2(13.7, 5.2));
  return n1 * 0.65 + n2 * 0.35;
}

float lc26DryingLineMask(vec2 worldMeters, float trackHalfM) {
  float laneCenterM = clamp(trackHalfM * 0.44, 2.2, 4.8);
  float xShift = worldMeters.x - uLc26GrooveOffsetM * 0.25;
  float dLeftLane = abs(xShift + laneCenterM);
  float dRightLane = abs(xShift - laneCenterM);
  float dCenterFast = abs(xShift);
  float wheelPairL = exp(-pow((dLeftLane - 0.85) / 0.56, 2.0)) + exp(-pow((dLeftLane + 0.85) / 0.56, 2.0));
  float wheelPairR = exp(-pow((dRightLane - 0.85) / 0.56, 2.0)) + exp(-pow((dRightLane + 0.85) / 0.56, 2.0));
  float wheelPairC = exp(-pow((dCenterFast - 0.85) / 0.60, 2.0)) * 0.55;
  float roadMask = 1.0 - smoothstep(trackHalfM * 0.82, trackHalfM * 1.02, abs(worldMeters.x));
  float groovePatch = 0.86 + 0.14 * lc26Noise(worldMeters * vec2(0.08, 0.04));
  return clamp((wheelPairL + wheelPairR + wheelPairC) * roadMask * groovePatch, 0.0, 1.0);
}
`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 lc26RoadMeters = vLc26WorldPos.xz / ${ASPHALT_SHEEN.WORLD_UNITS_PER_METER.toFixed(6)};
float lc26TrackHalfM = uLc26TrackHalfWidthWu / ${ASPHALT_SHEEN.WORLD_UNITS_PER_METER.toFixed(6)};
float lc26PuddleRaw = lc26PuddleField(lc26RoadMeters);
float lc26GrooveMask = lc26DryingLineMask(lc26RoadMeters, lc26TrackHalfM);
float lc26DryingMask = lc26GrooveMask * uLc26DryingProgress * smoothstep(0.08, 0.35, uLc26Wetness);
float lc26PuddleThresh = mix(0.76, 0.40, uLc26StandingWater);
float lc26PuddleMask = smoothstep(lc26PuddleThresh, lc26PuddleThresh + 0.14, lc26PuddleRaw) * uLc26StandingWater * (1.0 - lc26DryingMask * 0.72);
// Deep charcoal-black wet asphalt darkening (eliminates milky white rain road!)
float lc26DryDarken = mix(1.0, ${ASPHALT_SHEEN.RUBBER_GROOVE_ALBEDO.toFixed(2)}, lc26GrooveMask * (0.28 + 0.32 * uLc26RubberDensity));
float lc26EffectiveWet = clamp(uLc26Wetness * (1.0 - lc26DryingMask * 0.58), 0.0, 1.0);
float lc26WetDarken = mix(1.0, ${ASPHALT_SHEEN.WET_ALBEDO.toFixed(2)}, lc26EffectiveWet);
lc26WetDarken *= mix(1.0, 0.70, lc26PuddleMask);
diffuseColor.rgb *= lc26WetDarken * lc26DryDarken;
`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float lc26CamDist = length(cameraPosition - vLc26WorldPos);
float lc26ShimmerT = smoothstep(${ASPHALT_SHEEN.SHIMMER_START_WU.toFixed(4)}, ${ASPHALT_SHEEN.SHIMMER_END_WU.toFixed(4)}, lc26CamDist);
float lc26WetRough = mix(roughnessFactor, ${ASPHALT_SHEEN.WET_ROUGHNESS.toFixed(3)}, uLc26Wetness);
lc26WetRough = mix(lc26WetRough, ${ASPHALT_SHEEN.DRIED_LINE_ROUGHNESS.toFixed(3)}, lc26DryingMask * 0.78);
lc26WetRough = mix(lc26WetRough, ${ASPHALT_SHEEN.PUDDLE_ROUGHNESS.toFixed(3)}, lc26PuddleMask * 0.90);
float lc26MinFarRough = mix(${ASPHALT_SHEEN.SHIMMER_FAR_ROUGHNESS.toFixed(3)}, 0.30, uLc26Wetness);
roughnessFactor = mix(lc26WetRough, max(lc26WetRough, lc26MinFarRough), lc26ShimmerT);
`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
  vec3 lc26V = normalize(cameraPosition - vLc26WorldPos);
  float lc26Ripple = 0.0;
  if (uLc26RainIntensity > 0.05 && lc26PuddleMask > 0.05) {
    float rCell = sin(lc26RoadMeters.x * 16.0 + uLc26Time * 11.0) * cos(lc26RoadMeters.y * 16.0 - uLc26Time * 9.5);
    lc26Ripple = rCell * 0.022 * uLc26RainIntensity * lc26PuddleMask;
  }
  vec3 lc26N = normalize(vec3(lc26Ripple, 1.0, -lc26Ripple * 0.8));
  float lc26NV = clamp(dot(lc26N, lc26V), 0.0, 1.0);

  // Smooth extreme grazing roll-off so distant wet asphalt stays deep charcoal-black instead of turning white!
  float lc26GrazingGuard = smoothstep(0.035, 0.24, lc26NV);
  float lc26Fresnel = (0.02 + 0.98 * pow(1.0 - lc26NV, 4.8)) * lc26GrazingGuard;

  // 1. Localized glossy puddle sky sheen (keeps dark charcoal tarmac cleanly contrasted between puddles)
  float lc26WetBoost = uLc26Wetness * (1.0 - lc26ShimmerT * 0.74) * (1.0 - lc26DryingMask * 0.65);
  float lc26PuddleSheen = lc26Fresnel * lc26WetBoost * (0.05 + 0.26 * lc26PuddleMask);
  gl_FragColor.rgb += uLc26SkyReflectCol * lc26PuddleSheen;

  // 2. Crisp directional sun/moon reflection streak across wet puddles
  if (uLc26Wetness > 0.08) {
    vec3 lc26H = normalize(normalize(uLc26SunDir) + lc26V);
    float lc26SpecPow = mix(46.0, 180.0, lc26PuddleMask);
    float lc26SunSpec = pow(max(dot(lc26N, lc26H), 0.0), lc26SpecPow) * lc26WetBoost * (0.14 + 0.40 * lc26PuddleMask);
    gl_FragColor.rgb += uLc26SunColor * lc26SunSpec * (1.0 - uLc26RainIntensity * 0.58);
  }

  // 3. Crisp twin forward low-beam headlight pools on dark & wet asphalt
  if (uLc26HeadlightLevel > 0.04) {
    vec3 lc26ToFrag = vLc26WorldPos - uLc26PlayerPos;
    vec3 lc26Fwd = normalize(vec3(uLc26PlayerForward.x, 0.0, uLc26PlayerForward.z));
    vec3 lc26Right = vec3(-lc26Fwd.z, 0.0, lc26Fwd.x);
    float lc26AheadM = dot(lc26ToFrag, lc26Fwd) / ${ASPHALT_SHEEN.WORLD_UNITS_PER_METER.toFixed(6)};
    float lc26LatM = dot(lc26ToFrag, lc26Right) / ${ASPHALT_SHEEN.WORLD_UNITS_PER_METER.toFixed(6)};
    if (lc26AheadM > 1.8 && lc26AheadM < 34.0) {
      float lc26Spread = 0.76 + lc26AheadM * 0.135;
      float lc26BeamL = exp(-pow((lc26LatM + 0.68) / lc26Spread, 2.0));
      float lc26BeamR = exp(-pow((lc26LatM - 0.68) / lc26Spread, 2.0));
      float lc26Twin = clamp((lc26BeamL + lc26BeamR) * 0.68, 0.0, 1.0);
      float lc26Range = smoothstep(1.8, 5.2, lc26AheadM) * (1.0 - smoothstep(12.0, 34.0, lc26AheadM));
      float lc26WetMult = mix(0.24, 0.60 + 0.36 * lc26PuddleMask, uLc26Wetness);
      float lc26BeamPower = lc26Twin * lc26Range * uLc26HeadlightLevel * lc26WetMult * (0.36 + 0.64 * uLc26NightFactor);
      gl_FragColor.rgb += vec3(0.95, 0.97, 1.0) * lc26BeamPower * 0.62;
    }
  }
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
