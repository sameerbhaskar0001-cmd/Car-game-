import * as THREE from 'three';

/**
 * Performance Rubber Tyre Tread & Sidewall Shader System
 * Directly adapted from LibreCorsa (`tyre-look.ts`) for Chase Master's
 * player Supercars and wheel meshes.
 *
 * Implements LibreCorsa's rubber surface physics:
 *  - Tread crown vs moulded sidewall zone separation (`treadMask`)
 *  - Progressive thermal matte / scrubbed wear darkening (`wear`, `heat`)
 *  - High-slip drift graining ridges (`grain`)
 *  - Overheated micro-blister roughness pitting (`blister`)
 *  - Off-line rubber marble / road dust pickup specks (`pickup`)
 *  - Subtle concentric sidewall rib & shoulder bevel shading
 *  - Distance anti-shimmer fade & quality tier toggle (`low` = off, `medium`/`high` = active)
 */

export interface TyreLook {
  wear: number;
  heat: number;
  grain: number;
  blister: number;
  pickup: number;
}

export const TYRE_LOOK: TyreLook = {
  wear: 0.14,
  heat: 0.18,
  grain: 0.0,
  blister: 0.0,
  pickup: 0.0,
};

export type TyreLookQualityTier = 'low' | 'medium' | 'high';

export interface TyreLookUniforms {
  uTyreWearHeat: { value: THREE.Vector4 }; // x=wear, y=heat, z=grain, w=blister
  uTyrePickup: { value: number };
  uTyreLookEnabled: { value: number };
}

const PATCHED_KEY = '__lc26TyreLookPatched';
const WORLD_TO_METERS = 1.0 / 0.003388;

// Global shared player tyre-look uniforms (zero per-frame allocations)
const registeredTyreUniforms = new Set<TyreLookUniforms>();
const globalPlayerTyreUniforms: TyreLookUniforms = createTyreLookUniforms();

export function createTyreLookUniforms(): TyreLookUniforms {
  const uniforms: TyreLookUniforms = {
    uTyreWearHeat: {
      value: new THREE.Vector4(TYRE_LOOK.wear, TYRE_LOOK.heat, TYRE_LOOK.grain, TYRE_LOOK.blister),
    },
    uTyrePickup: { value: TYRE_LOOK.pickup },
    uTyreLookEnabled: { value: 1.0 },
  };
  registeredTyreUniforms.add(uniforms);
  return uniforms;
}

export function getPlayerTyreLookUniforms(): TyreLookUniforms {
  return globalPlayerTyreUniforms;
}

export function writeTyreLook(u: TyreLookUniforms, look: TyreLook): void {
  u.uTyreWearHeat.value.set(
    THREE.MathUtils.clamp(look.wear, 0, 1),
    THREE.MathUtils.clamp(look.heat, 0, 1),
    THREE.MathUtils.clamp(look.grain, 0, 1),
    THREE.MathUtils.clamp(look.blister, 0, 1)
  );
  u.uTyrePickup.value = THREE.MathUtils.clamp(look.pickup, 0, 1);
}

export function setFieldTyreLook(u: TyreLookUniforms, speedNorm01: number): void {
  const s = THREE.MathUtils.clamp(speedNorm01, 0, 1);
  u.uTyreWearHeat.value.set(0.18 + s * 0.14, 0.20 + s * 0.32, s * 0.08, 0.0);
  u.uTyrePickup.value = 0.05;
}

export function setTyreLookQuality(tier: TyreLookQualityTier): void {
  const enabled = tier === 'low' ? 0.0 : 1.0;
  for (const u of registeredTyreUniforms) {
    u.uTyreLookEnabled.value = enabled;
  }
}

// Smooth live state accumulator for player tyres during racing (zero GC)
const livePlayerState: TyreLook = {
  wear: 0.14,
  heat: 0.18,
  grain: 0.0,
  blister: 0.0,
  pickup: 0.0,
};

/**
 * Updates live player tyre wear, thermal heat, drift graining, and dust pickup
 * smoothly from vehicle telemetry each frame.
 */
export function updatePlayerTyreLook(
  dt: number,
  speedKmh: number,
  isDrifting: boolean,
  isOffRoad = false,
  isShowroom = false
): void {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  if (isShowroom) {
    // Crisp scrubbed showroom slicks with rich sidewall sheen
    livePlayerState.wear = THREE.MathUtils.lerp(livePlayerState.wear, 0.12, 1.0 - Math.exp(-safeDt * 4.0));
    livePlayerState.heat = THREE.MathUtils.lerp(livePlayerState.heat, 0.16, 1.0 - Math.exp(-safeDt * 4.0));
    livePlayerState.grain = THREE.MathUtils.lerp(livePlayerState.grain, 0.0, 1.0 - Math.exp(-safeDt * 6.0));
    livePlayerState.blister = THREE.MathUtils.lerp(livePlayerState.blister, 0.0, 1.0 - Math.exp(-safeDt * 6.0));
    livePlayerState.pickup = THREE.MathUtils.lerp(livePlayerState.pickup, 0.0, 1.0 - Math.exp(-safeDt * 6.0));
  } else {
    const speed01 = THREE.MathUtils.clamp(Math.abs(speedKmh) / 320.0, 0, 1);
    const targetHeat = THREE.MathUtils.clamp(0.18 + speed01 * 0.42 + (isDrifting ? 0.40 : 0.0), 0, 1);
    const targetGrain = isDrifting && speed01 > 0.2 ? 0.85 : 0.0;
    const targetBlister = isDrifting && livePlayerState.heat > 0.72 ? 0.55 : 0.0;
    const targetPickup = isOffRoad ? 0.75 : 0.04;

    livePlayerState.heat = THREE.MathUtils.lerp(
      livePlayerState.heat,
      targetHeat,
      1.0 - Math.exp(-safeDt * (isDrifting ? 2.4 : 0.7))
    );
    livePlayerState.wear = Math.min(0.85, livePlayerState.wear + safeDt * (isDrifting ? 0.018 : 0.0012) * speed01);
    livePlayerState.grain = THREE.MathUtils.lerp(
      livePlayerState.grain,
      targetGrain,
      1.0 - Math.exp(-safeDt * (isDrifting ? 3.2 : 0.9))
    );
    livePlayerState.blister = THREE.MathUtils.lerp(
      livePlayerState.blister,
      targetBlister,
      1.0 - Math.exp(-safeDt * 1.4)
    );
    livePlayerState.pickup = THREE.MathUtils.lerp(
      livePlayerState.pickup,
      targetPickup,
      1.0 - Math.exp(-safeDt * (isOffRoad ? 4.0 : 1.1))
    );
  }
  writeTyreLook(globalPlayerTyreUniforms, livePlayerState);
}

const TYRE_VERT_COMMON = /* glsl */ `
#include <common>
varying vec3 vLc26TyreObjPos;
varying vec3 vLc26TyreObjNorm;
varying vec3 vLc26TyreWorldPos;
`;

const TYRE_VERT_POS = /* glsl */ `
#include <begin_vertex>
vLc26TyreObjPos = position;
vLc26TyreObjNorm = normalize(normal + vec3(0.0, 1e-5, 0.0));
vLc26TyreWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

const TYRE_FRAG_COMMON = /* glsl */ `
#include <common>
uniform vec4 uTyreWearHeat;
uniform float uTyrePickup;
uniform float uTyreLookEnabled;
varying vec3 vLc26TyreObjPos;
varying vec3 vLc26TyreObjNorm;
varying vec3 vLc26TyreWorldPos;

float lc26TyreHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
`;

const TYRE_FRAG_COLOR = /* glsl */ `
#include <color_fragment>
float lc26TyreTreadMask = 0.0;
float lc26TyreFade = 0.0;
if (uTyreLookEnabled > 0.5) {
  float tyreDistM = length(cameraPosition - vLc26TyreWorldPos) * ${WORLD_TO_METERS.toFixed(4)};
  lc26TyreFade = 1.0 - smoothstep(6.0, 26.0, tyreDistM);
  if (lc26TyreFade > 0.01) {
    // Separate tread crown (radial normal) from sidewall (lateral axle normal)
    vec3 absN = abs(normalize(vLc26TyreObjNorm));
    float sideAlign = max(absN.x, 0.0);
    lc26TyreTreadMask = smoothstep(0.68, 0.25, sideAlign);
    float sidewallMask = 1.0 - lc26TyreTreadMask;

    float wear = uTyreWearHeat.x;
    float heat = uTyreWearHeat.y;
    float grain = uTyreWearHeat.z;
    float pickup = uTyrePickup;

    // Subtle circumferential performance tread sipes & grooves on the crown
    vec2 treadCoord = vec2(atan(vLc26TyreObjPos.y, vLc26TyreObjPos.z) * 18.0, vLc26TyreObjPos.x * 95.0);
    float grooveLine = smoothstep(0.76, 0.95, abs(sin(treadCoord.y * 1.45)));
    float sipeBlock = smoothstep(0.62, 0.92, sin(treadCoord.x * 2.5 + floor(treadCoord.y) * 0.7));
    float treadPattern = (grooveLine * 0.14 + sipeBlock * 0.06) * lc26TyreTreadMask;

    // Scrubbed hot rubber darkens slightly in center crown, while graining adds subtle warm-gray bands
    float grainNoise = lc26TyreHash(floor(treadCoord * vec2(0.8, 3.2)));
    float grainBand = smoothstep(0.45, 0.85, grainNoise) * grain * lc26TyreTreadMask;
    float pickupSpeck = smoothstep(0.84, 0.98, lc26TyreHash(floor(treadCoord * 4.5))) * pickup * lc26TyreTreadMask;

    // Subtle moulded concentric sidewall rib detail (keeps sidewall rich dark vulcanized rubber)
    float radSide = length(vLc26TyreObjPos.yz) * 140.0;
    float sideRib = sin(radSide * 6.2831) * 0.04 * sidewallMask;

    vec3 rubberBase = diffuseColor.rgb;
    rubberBase *= (1.0 - treadPattern * lc26TyreFade - wear * 0.14 * lc26TyreTreadMask * lc26TyreFade);
    rubberBase += vec3(0.035, 0.032, 0.030) * (grainBand * 0.85 + heat * 0.16 * lc26TyreTreadMask) * lc26TyreFade;
    rubberBase = mix(rubberBase, vec3(0.16, 0.14, 0.12), pickupSpeck * 0.45 * lc26TyreFade);
    rubberBase *= (1.0 + sideRib * lc26TyreFade);
    diffuseColor.rgb = max(rubberBase, vec3(0.015));
  }
}
`;

const TYRE_FRAG_ROUGHNESS = /* glsl */ `
#include <roughnessmap_fragment>
if (uTyreLookEnabled > 0.5 && lc26TyreFade > 0.01) {
  float wearR = uTyreWearHeat.x;
  float heatR = uTyreWearHeat.y;
  float grainR = uTyreWearHeat.z;
  float blisterR = uTyreWearHeat.w;

  // Performance tyre sidewall stays slightly satin (0.74) while scrubbed hot tread goes velvety matte (0.90+)
  float targetTreadRough = clamp(0.82 + wearR * 0.08 + heatR * 0.05 + grainR * 0.04, 0.72, 0.96);
  float targetSideRough = 0.72;
  float blendedRough = mix(targetSideRough, targetTreadRough, lc26TyreTreadMask);

  // Subtle blister micro-pitting when overheated
  if (blisterR > 0.02 && lc26TyreTreadMask > 0.2) {
    float pit = smoothstep(0.82, 0.98, lc26TyreHash(floor(vLc26TyreObjPos.yz * 280.0)));
    blendedRough = clamp(blendedRough + pit * blisterR * 0.10, 0.70, 0.98);
  }
  roughnessFactor = mix(roughnessFactor, blendedRough, lc26TyreFade * 0.85);
}
`;

/**
 * Patches any rubber tyre MeshStandardMaterial / MeshPhysicalMaterial with LibreCorsa's
 * tread wear/heat, graining, blister, pickup, and performance sidewall rib detail.
 */
export function patchTyreLook(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | null | undefined,
  uniforms: TyreLookUniforms = globalPlayerTyreUniforms
): void {
  if (!mat || !mat.isMaterial) return;
  if (mat.userData && mat.userData[PATCHED_KEY]) return;
  if (!mat.userData) mat.userData = {};
  mat.userData[PATCHED_KEY] = true;

  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;

  mat.customProgramCacheKey = () => {
    const base = typeof prevCacheKey === 'function' ? prevCacheKey.call(mat) : '';
    return base ? `${base}_lc26_tyre_look_v1` : 'lc26_tyre_look_v1';
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === 'function') {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }

    shader.uniforms.uTyreWearHeat = uniforms.uTyreWearHeat;
    shader.uniforms.uTyrePickup = uniforms.uTyrePickup;
    shader.uniforms.uTyreLookEnabled = uniforms.uTyreLookEnabled;

    if (!shader.vertexShader.includes('vLc26TyreObjPos')) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', TYRE_VERT_COMMON)
        .replace('#include <begin_vertex>', TYRE_VERT_POS);
    }

    if (!shader.fragmentShader.includes('uTyreWearHeat')) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', TYRE_FRAG_COMMON)
        .replace('#include <color_fragment>', TYRE_FRAG_COLOR)
        .replace('#include <roughnessmap_fragment>', TYRE_FRAG_ROUGHNESS);
    }
  };

  mat.needsUpdate = true;
}
