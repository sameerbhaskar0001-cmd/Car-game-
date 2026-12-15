import * as THREE from 'three';

/**
 * Pooled GPU-Animated Rain Streak System
 * Directly adapted from LibreCorsa (`rain-fx.ts`) for Chase Master's world scale
 * (`WORLD_UNITS_PER_METER = 0.003388`):
 *
 * - Single `InstancedBufferGeometry` mesh with pre-allocated pool (ZERO per-frame GC!)
 * - Quality-tiered streak budgets:
 *     low:    700  (minimal lightweight streaks)
 *     medium: 2800 (balanced mobile 60 FPS rain)
 *     high:   4800 (dense cinematic storm)
 * - Dual-box camera-following volume (near 26x14x26m + 30% far 80x30x80m sheets)
 * - Velocity-aligned streaks (combine 9 m/s drop terminal speed + wind + camera/car speed)
 * - Pixel-angle anti-aliasing (`uPixelAngle`) so streaks stay crisp without pixel-crawling
 * - Forward-scattered sun & player headlight beam illumination
 */

export type RainQualityTier = 'low' | 'medium' | 'high';

export const RAIN_STREAK_BUDGET: Record<RainQualityTier, number> = {
  low: 700,
  medium: 2800,
  high: 4800,
};

// Chase Master coordinate scale
const WU = 0.003388;

const BOX_NEAR_M = [26, 14, 26] as const;
const BOX_FAR_M = [80, 30, 80] as const;
const FAR_SHARE = 0.30;
const FALL_SPEED_MS = 9.2;
const DROP_LENGTH_M = 0.55;
const DROP_HALF_WIDTH_M = 0.0012;
const FADE_OUTER_M = 1.6;
const FADE_INNER_M = 0.55;
const STREAK_LIGHT = 0.92;
const BEAM_FORWARD_SCATTER = 0.55;

export interface RainFxHandle {
  readonly mesh: THREE.Mesh;
  setQuality: (tier: RainQualityTier) => void;
  setIntensity: (rain01: number, windSpeedMs?: number) => void;
  setLighting: (
    sunDir: THREE.Vector3 | null,
    sunCol: THREE.Color | null,
    skyLum: number,
    headlightOn01: number
  ) => void;
  setVisible: (visible: boolean) => void;
  update: (
    dt: number,
    camera: THREE.PerspectiveCamera,
    playerPos?: THREE.Vector3 | null,
    playerForward?: THREE.Vector3 | null,
    rendererHeightPx?: number
  ) => void;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RAIN_VERTEX_SHADER = /* glsl */ `
attribute vec3 aSeed;
attribute float aKind;

uniform vec3 uCamPos;
uniform vec3 uCamVel;
uniform vec3 uWindVel;
uniform vec3 uBoxNear;
uniform vec3 uBoxFar;
uniform float uTime;
uniform float uFallSpeed;
uniform float uLength;
uniform float uHalfWidth;
uniform float uPixelAngle;
uniform float uFadeInner;
uniform float uFadeOuter;
uniform float uIntensity;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSkyLum;
uniform float uHeadlightOn;
uniform vec3 uCarPos;
uniform vec3 uCarFwd;

varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;

void main() {
  vUv = uv;
  bool isFar = aKind > 0.5;
  vec3 box = isFar ? uBoxFar : uBoxNear;
  float speedJitter = 0.84 + 0.32 * fract(aSeed.x * 13.7 + aSeed.y * 7.3);

  // Drop velocity in world units/sec (gravity + wind)
  vec3 dropVel = vec3(uWindVel.x, -uFallSpeed * speedJitter, uWindVel.z);

  // Wrap rain volume seamlessly around the moving camera in GPU space (zero CPU loop!)
  vec3 worldBase = aSeed * box + dropVel * uTime;
  vec3 local = mod(worldBase - uCamPos, box) - box * 0.5;
  vec3 center = uCamPos + local;

  // Relative velocity of raindrop vs moving camera creates realistic high-speed slanted streaks
  vec3 relVel = dropVel - uCamVel * 0.65;
  float relSpeed = max(length(relVel), 1e-5);
  vec3 axis = relVel / relSpeed;

  vec3 toCam = uCamPos - center;
  float dist = max(length(toCam), 1e-5);
  vec3 viewDir = toCam / dist;

  // Ribbon side vector perpendicular to streak direction & camera view ray
  vec3 side = cross(axis, viewDir);
  float sideLen = length(side);
  side = sideLen > 1e-4 ? (side / sideLen) : vec3(1.0, 0.0, 0.0);

  // Pixel-angle floor guarantees crisp anti-aliased streaks at all distances (LibreCorsa rain-fx.ts)
  float minHalfW = max(uHalfWidth, dist * uPixelAngle * 0.78);
  float widthRatio = uHalfWidth / minHalfW;
  float streakLen = uLength * clamp(relSpeed / max(uFallSpeed, 1e-5), 0.75, 2.8) * (isFar ? 1.45 : 1.0);

  vec3 worldPos = center + side * (position.x * minHalfW * 2.0) + axis * (position.y * streakLen);

  // Soft edge fade near box boundaries and right in front of the lens
  vec3 edge = 1.0 - abs(local) / (box * 0.5);
  float boxFade = smoothstep(0.0, 0.18, min(edge.x, min(edge.y, edge.z)));
  float lensFade = smoothstep(uFadeInner, uFadeOuter, dist);
  float farFade = isFar ? smoothstep(box.x * 0.48, box.x * 0.16, dist) * 0.55 : 1.0;

  // Sun forward scattering + ambient sky illumination
  float sunCos = max(0.0, dot(-viewDir, normalize(uSunDir)));
  vec3 litCol = vec3(0.74, 0.84, 0.96) * max(0.24, uSkyLum) + uSunCol * (pow(sunCos, 5.0) * 0.45);

  // Headlight beam illumination in front of the player car (makes night & storm rain pop!)
  if (uHeadlightOn > 0.05) {
    vec3 fromCar = center - uCarPos;
    float ahead = dot(fromCar, uCarFwd);
    float coneDist = max(0.0, ahead);
    if (coneDist > 0.002 && coneDist < 0.24) {
      vec3 perp = fromCar - uCarFwd * ahead;
      float rNorm = length(perp) / (0.006 + coneDist * 0.36);
      float beamCone = exp(-rNorm * rNorm * 1.4) * exp(-coneDist * 9.5);
      litCol += vec3(1.0, 0.98, 0.92) * (beamCone * uHeadlightOn * ${BEAM_FORWARD_SCATTER.toFixed(2)} * 2.4);
    }
  }

  vColor = litCol * ${STREAK_LIGHT.toFixed(2)};
  vAlpha = clamp(boxFade * lensFade * farFade * sqrt(widthRatio) * uIntensity * (isFar ? 0.48 : 0.74), 0.0, 0.85);

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const RAIN_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;

void main() {
  if (vAlpha < 0.005) discard;
  // Soft tapered teardrop profile along streak length & crisp cross-section
  float across = smoothstep(0.5, 0.06, abs(vUv.x - 0.5));
  float along = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
  float alpha = across * along * vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor, alpha);
}
`;

export function createRainFx(scene?: THREE.Scene | null): RainFxHandle {
  const maxDrops = RAIN_STREAK_BUDGET.high;

  // Base unit quad for each instanced raindrop streak
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const seeds = new Float32Array(maxDrops * 3);
  const kinds = new Float32Array(maxDrops);
  const rand = mulberry32(20260711);

  for (let i = 0; i < maxDrops; i++) {
    seeds[i * 3 + 0] = rand();
    seeds[i * 3 + 1] = rand();
    seeds[i * 3 + 2] = rand();
    kinds[i] = rand() < FAR_SHARE ? 1.0 : 0.0;
  }

  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 1));
  geo.instanceCount = RAIN_STREAK_BUDGET.medium;

  const uniforms: Record<string, THREE.IUniform> = {
    uCamPos: { value: new THREE.Vector3() },
    uCamVel: { value: new THREE.Vector3() },
    uWindVel: { value: new THREE.Vector3(2.2 * WU, 0, 1.1 * WU) },
    uBoxNear: { value: new THREE.Vector3(BOX_NEAR_M[0] * WU, BOX_NEAR_M[1] * WU, BOX_NEAR_M[2] * WU) },
    uBoxFar: { value: new THREE.Vector3(BOX_FAR_M[0] * WU, BOX_FAR_M[1] * WU, BOX_FAR_M[2] * WU) },
    uTime: { value: 0.0 },
    uFallSpeed: { value: FALL_SPEED_MS * WU },
    uLength: { value: DROP_LENGTH_M * WU },
    uHalfWidth: { value: DROP_HALF_WIDTH_M * WU },
    uPixelAngle: { value: 0.0012 },
    uFadeInner: { value: FADE_INNER_M * WU },
    uFadeOuter: { value: FADE_OUTER_M * WU },
    uIntensity: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.3, 0.5, -0.8).normalize() },
    uSunCol: { value: new THREE.Color(0xfff5e0) },
    uSkyLum: { value: 0.65 },
    uHeadlightOn: { value: 0.0 },
    uCarPos: { value: new THREE.Vector3() },
    uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: RAIN_VERTEX_SHADER,
    fragmentShader: RAIN_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'LibreCorsaRainFx';
  mesh.frustumCulled = false;
  mesh.renderOrder = 16;
  mesh.visible = false;

  if (scene) {
    scene.add(mesh);
  }

  let currentBudget = RAIN_STREAK_BUDGET.medium;
  let targetIntensity = 0.0;
  let currentIntensity = 0.0;
  let targetWindMs = 10.0;
  let globalVisible = true;
  let rainTime = 0.0;
  let hasPrevCam = false;
  const _prevCamPos = new THREE.Vector3();
  const _camVelScratch = new THREE.Vector3();

  function setQuality(tier: RainQualityTier): void {
    currentBudget = RAIN_STREAK_BUDGET[tier] ?? RAIN_STREAK_BUDGET.medium;
    syncInstanceCount();
  }

  function syncInstanceCount(): void {
    // Scale active streak instances smoothly with rain intensity so Light Rain uses fewer draws than Heavy Storm
    const activeFrac = THREE.MathUtils.clamp(0.35 + currentIntensity * 0.65, 0.0, 1.0);
    geo.instanceCount = Math.max(0, Math.floor(currentBudget * activeFrac));
  }

  function setIntensity(rain01: number, windSpeedMs = 11.0): void {
    targetIntensity = THREE.MathUtils.clamp(Number(rain01) || 0, 0, 1);
    targetWindMs = Math.max(0, Number(windSpeedMs) || 0);
  }

  function setLighting(
    sunDir: THREE.Vector3 | null,
    sunCol: THREE.Color | null,
    skyLum: number,
    headlightOn01: number
  ): void {
    if (sunDir) (uniforms.uSunDir.value as THREE.Vector3).copy(sunDir).normalize();
    if (sunCol) (uniforms.uSunCol.value as THREE.Color).copy(sunCol);
    uniforms.uSkyLum.value = THREE.MathUtils.clamp(skyLum, 0.15, 1.25);
    uniforms.uHeadlightOn.value = THREE.MathUtils.clamp(headlightOn01, 0, 1);
  }

  function setVisible(visible: boolean): void {
    globalVisible = Boolean(visible);
    if (!globalVisible) {
      mesh.visible = false;
      hasPrevCam = false;
    }
  }

  function update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    playerPos?: THREE.Vector3 | null,
    playerForward?: THREE.Vector3 | null,
    rendererHeightPx = 720
  ): void {
    if (!globalVisible) {
      mesh.visible = false;
      return;
    }

    const safeDt = Math.min(Math.max(dt, 0.001), 0.08);
    const dampT = 1.0 - Math.exp(-safeDt * 4.5);
    currentIntensity = THREE.MathUtils.lerp(currentIntensity, targetIntensity, dampT);

    if (currentIntensity < 0.005) {
      mesh.visible = false;
      hasPrevCam = false;
      return;
    }

    mesh.visible = true;
    rainTime = (rainTime + safeDt) % 1000.0;
    uniforms.uTime.value = rainTime;
    uniforms.uIntensity.value = currentIntensity;
    syncInstanceCount();

    const camPos = camera.position;
    if (hasPrevCam) {
      _camVelScratch.subVectors(camPos, _prevCamPos).divideScalar(safeDt);
      // Guard against teleports / race restarts creating giant streak spikes
      const maxSpeedWu = 120.0 * WU;
      const vLen = _camVelScratch.length();
      if (vLen > maxSpeedWu) {
        _camVelScratch.multiplyScalar(maxSpeedWu / vLen);
      }
      (uniforms.uCamVel.value as THREE.Vector3).lerp(_camVelScratch, 0.35);
    } else {
      (uniforms.uCamVel.value as THREE.Vector3).set(0, 0, 0);
      hasPrevCam = true;
    }
    _prevCamPos.copy(camPos);
    (uniforms.uCamPos.value as THREE.Vector3).copy(camPos);

    // Crosswind vector scaled to Chase Master world units
    (uniforms.uWindVel.value as THREE.Vector3).set(
      targetWindMs * 0.24 * WU,
      0,
      targetWindMs * 0.14 * WU
    );

    if (playerPos) {
      (uniforms.uCarPos.value as THREE.Vector3).copy(playerPos);
    } else {
      (uniforms.uCarPos.value as THREE.Vector3).copy(camPos);
    }
    if (playerForward) {
      (uniforms.uCarFwd.value as THREE.Vector3).copy(playerForward).normalize();
    }

    const fovRad = ((camera.fov || 54) * Math.PI) / 180;
    const hPx = Math.max(240, rendererHeightPx || window.innerHeight || 720);
    uniforms.uPixelAngle.value = (2.0 * Math.tan(fovRad * 0.5)) / hPx;
  }

  function dispose(): void {
    geo.dispose();
    baseQuad.dispose();
    mat.dispose();
    if (mesh.parent) {
      mesh.parent.remove(mesh);
    }
  }

  return {
    mesh,
    setQuality,
    setIntensity,
    setLighting,
    setVisible,
    update,
    dispose,
  };
}
