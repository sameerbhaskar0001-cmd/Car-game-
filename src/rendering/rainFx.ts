import * as THREE from 'three';
import { WORLD_UNITS_PER_METER } from './worldScale';

/**
 * GPU Instanced Falling Rain Streaks with Canopy / Tunnel / Overpass Occlusion
 * Adapted from LibreCorsa (`rain-fx.ts`) for Chase Master (`WORLD_UNITS_PER_METER = 0.003388`).
 *
 * Deep Upgrade Part 2:
 *  - Finer, translucent, motion-stretched raindrops whose angle, length, and opacity respond
 *    smoothly to player speed (`carSpeedMs`), wind, and Light Rain vs Heavy Storm intensity.
 *  - Calibrated night-sky damping (`uNightFactor`) prevents bright white glare streaks against
 *    dark Midnight skies while keeping gentle silver headlight & streetlamp scatter.
 *  - Up to 8 GPU AABB canopy/tunnel/overpass occlusion boxes (`setOcclusionZones`) with soft
 *    1.4m portal feathering so rain automatically clips/hides underneath covered structures!
 */

const WU = WORLD_UNITS_PER_METER;
export const MAX_RAIN_OCCLUSION_ZONES = 8;

const BOX_HALF_X_M = 21.0;
const BOX_HALF_Y_M = 13.0;
const BOX_HALF_Z_M = 24.0;
const BOX_SIZE_X = BOX_HALF_X_M * 2 * WU;
const BOX_SIZE_Y = BOX_HALF_Y_M * 2 * WU;
const BOX_SIZE_Z = BOX_HALF_Z_M * 2 * WU;

const FALL_SPEED_M = 10.6;
const STREAK_TIME_S = 0.044;
const DROP_HALF_WIDTH_M = 0.00145;

const BASE_RAIN_ALPHA = 0.22;
const HEAVY_RAIN_ALPHA = 0.48;
const HEADLIGHT_SCATTER_GAIN = 1.15; // Soft non-glaring headlight scatter in Midnight

const MIN_RAIN_CAM_DIST_M = 1.65;
const MAX_RAIN_CAM_DIST_M = 28.0;

export interface RainOcclusionZone {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

const VERT_SHADER = /* glsl */ `
attribute vec3 aOffset;
attribute float aSpeed;
attribute float aPhase;

uniform vec3 uAnchor;
uniform vec3 uBoxSize;
uniform vec3 uBoxHalf;
uniform float uTime;
uniform float uFallSpeed;
uniform float uStreakTime;
uniform vec2 uWindXZ;
uniform vec3 uCarVel;
uniform float uCarSpeedMs;
uniform float uHalfWidth;
uniform float uPixelAngle;
uniform float uMinDist;
uniform float uMaxDist;
uniform float uIntensity;
uniform float uWuPerMeter;
uniform int uOccludeCount;
uniform vec3 uOccludeMin[${MAX_RAIN_OCCLUSION_ZONES}];
uniform vec3 uOccludeMax[${MAX_RAIN_OCCLUSION_ZONES}];

varying vec2 vQuadUv;
varying float vFade;
varying float vHeadlightLit;
varying float vPhase;

uniform vec3 uCarPos;
uniform vec3 uCarFwd;
uniform float uHeadlights;

void main() {
  float fallDist = uTime * uFallSpeed * aSpeed;
  float windX = uTime * uWindXZ.x * (0.78 + 0.40 * aPhase);
  float windZ = uTime * uWindXZ.y * (0.78 + 0.40 * aPhase);

  vec3 local = aOffset + vec3(windX, -fallDist, windZ);
  vec3 rel = mod(local - uAnchor + uBoxHalf, uBoxSize) - uBoxHalf;
  vec3 worldCenter = uAnchor + rel;

  // Test against active tunnel / overpass / canopy occlusion AABBs with 1.4m soft portal feather
  float canopyMask = 1.0;
  float feather = 1.4 * uWuPerMeter;
  for (int i = 0; i < ${MAX_RAIN_OCCLUSION_ZONES}; i++) {
    if (i >= uOccludeCount) break;
    vec3 bMin = uOccludeMin[i];
    vec3 bMax = uOccludeMax[i];
    // Signed distance inside box (negative inside, positive outside)
    vec3 dLo = bMin - worldCenter;
    vec3 dHi = worldCenter - bMax;
    float outside = max(max(max(dLo.x, dHi.x), max(dLo.y, dHi.y)), max(dLo.z, dHi.z));
    if (outside <= 0.0) {
      canopyMask = 0.0;
      break;
    } else if (outside < feather) {
      canopyMask *= smoothstep(0.0, feather, outside);
    }
  }

  if (canopyMask <= 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vFade = 0.0;
    vHeadlightLit = 0.0;
    vQuadUv = uv;
    vPhase = aPhase;
    return;
  }

  // Relative motion streak vector: wind + falling velocity + aerodynamic car slipstream stretch
  float speedStretch = 1.0 + clamp(uCarSpeedMs / 55.0, 0.0, 1.15);
  vec3 dropVel = vec3(uWindXZ.x, -uFallSpeed * aSpeed, uWindXZ.y) - uCarVel * 0.42;
  vec3 streakVec = dropVel * (uStreakTime * (0.68 + 0.38 * uIntensity) * mix(0.88, 1.18, aPhase) * speedStretch);

  vec3 toCam = cameraPosition - worldCenter;
  float dist = length(toCam);
  vec3 viewDir = toCam / max(dist, 1e-5);

  vec3 streakDir = normalize(streakVec + vec3(0.0, -1e-6, 0.0));
  vec3 sideAxis = cross(streakDir, viewDir);
  float sideLen = length(sideAxis);
  sideAxis = sideLen > 1e-4 ? sideAxis / sideLen : vec3(1.0, 0.0, 0.0);

  // Fine sub-pixel-aware streak half-width (never fat artificial lines on mobile!)
  float minHalfW = max(uHalfWidth, dist * uPixelAngle * 0.52);
  float halfW = minHalfW * mix(0.75, 1.15, aPhase);

  vec3 worldPos = worldCenter
    + sideAxis * (position.x * halfW * 2.0)
    + streakVec * position.y;

  vQuadUv = uv;
  vPhase = aPhase;

  // Distance & box-boundary fade (prevents pops near the windshield or far horizon)
  float nearFade = smoothstep(uMinDist, uMinDist * 2.25, dist);
  float farFade = 1.0 - smoothstep(uMaxDist * 0.58, uMaxDist, dist);
  vec3 normRel = abs(rel) / max(uBoxHalf, vec3(1e-5));
  float boxFade = 1.0 - smoothstep(0.74, 0.99, max(normRel.x, max(normRel.y, normRel.z)));
  vFade = nearFade * farFade * boxFade * canopyMask;

  // Soft headlight cone scatter ahead of player car (clamped so Midnight drops never glare white)
  vec3 fromCar = worldCenter - uCarPos;
  float fwdDist = dot(fromCar, uCarFwd);
  float latDist = length(fromCar - uCarFwd * fwdDist);
  float coneR = max(0.004, fwdDist * 0.34);
  float inCone = smoothstep(0.005, 0.022, fwdDist)
    * (1.0 - smoothstep(0.045, 0.135, fwdDist))
    * (1.0 - smoothstep(coneR * 0.52, coneR * 1.18, latDist));
  vHeadlightLit = inCone * uHeadlights;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const FRAG_SHADER = /* glsl */ `
uniform vec3 uSkyTint;
uniform vec3 uSunTint;
uniform float uAlpha;
uniform float uNightFactor;

varying vec2 vQuadUv;
varying float vFade;
varying float vHeadlightLit;
varying float vPhase;

void main() {
  if (vFade <= 0.004 || uAlpha <= 0.002) discard;

  // Tapered teardrop cross-section + SHUTO double-ended diamond fade for crisp rain streaks
  float across = 1.0 - abs(vQuadUv.x * 2.0 - 1.0);
  float shutoTaper = across * (1.0 - abs(2.0 * vQuadUv.y - 1.0));
  across = pow(clamp(across, 0.0, 1.0), 1.50);
  float along = smoothstep(0.0, 0.22, vQuadUv.y) * smoothstep(1.0, 0.36, vQuadUv.y);
  // Subtle droplet bead slightly brighter near the leading bottom tip
  float bead = 0.80 + 0.42 * smoothstep(0.55, 0.12, vQuadUv.y);
  float shape = mix(across * along, shutoTaper, 0.38);

  // Night-calibrated translucent silver-slate color: avoids harsh white glare against Midnight skies
  vec3 dayCol = mix(uSkyTint, uSunTint, 0.28 + 0.18 * vPhase);
  vec3 nightAmbientCol = vec3(0.32, 0.40, 0.54);
  vec3 baseCol = mix(dayCol, nightAmbientCol, uNightFactor * 0.78);

  // Soft warm-silver scatter inside headlight beam (bounded < 0.92 so drops never trigger bloom!)
  vec3 headCol = vec3(0.76, 0.85, 0.96);
  vec3 col = baseCol * mix(0.74, 0.44, uNightFactor) + headCol * (vHeadlightLit * ${HEADLIGHT_SCATTER_GAIN.toFixed(2)} * 0.46);
  col = min(col, vec3(0.90));

  float nightAlphaDamp = mix(1.0, 0.68, uNightFactor);
  float a = uAlpha * vFade * shape * bead * (nightAlphaDamp + vHeadlightLit * 0.62);
  a = clamp(a, 0.0, 0.52);
  if (a < 0.004) discard;

  gl_FragColor = vec4(col, a);
}
`;

export class RainFx {
  public readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly maxInstances: number;
  private readonly prevCarPos = new THREE.Vector3();
  private readonly carVel = new THREE.Vector3();
  private readonly occludeMinArr: THREE.Vector3[];
  private readonly occludeMaxArr: THREE.Vector3[];
  private hasPrevCarPos = false;
  private rainIntensity = 0.0;
  private windSpeedMs = 6.0;
  private qualityCap = 1.0;
  private elapsed = 0.0;
  private nightFactor = 0.0;

  constructor(maxInstances = 2000) {
    this.maxInstances = maxInstances;
    this.occludeMinArr = Array.from({ length: MAX_RAIN_OCCLUSION_ZONES }, () => new THREE.Vector3());
    this.occludeMaxArr = Array.from({ length: MAX_RAIN_OCCLUSION_ZONES }, () => new THREE.Vector3());

    const quad = new THREE.PlaneGeometry(1, 1);
    const offsets = new Float32Array(maxInstances * 3);
    const speeds = new Float32Array(maxInstances);
    const phases = new Float32Array(maxInstances);

    let seed = 918273645;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < maxInstances; i++) {
      offsets[i * 3 + 0] = (rand() - 0.5) * BOX_SIZE_X;
      offsets[i * 3 + 1] = (rand() - 0.5) * BOX_SIZE_Y;
      offsets[i * 3 + 2] = (rand() - 0.5) * BOX_SIZE_Z;
      speeds[i] = 0.80 + rand() * 0.42;
      phases[i] = rand();
    }

    quad.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    quad.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speeds, 1));
    quad.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uAnchor: { value: new THREE.Vector3() },
        uBoxSize: { value: new THREE.Vector3(BOX_SIZE_X, BOX_SIZE_Y, BOX_SIZE_Z) },
        uBoxHalf: { value: new THREE.Vector3(BOX_SIZE_X * 0.5, BOX_SIZE_Y * 0.5, BOX_SIZE_Z * 0.5) },
        uTime: { value: 0 },
        uFallSpeed: { value: FALL_SPEED_M * WU },
        uStreakTime: { value: STREAK_TIME_S },
        uWindXZ: { value: new THREE.Vector2(1.4 * WU, 0.8 * WU) },
        uCarVel: { value: new THREE.Vector3() },
        uCarSpeedMs: { value: 0.0 },
        uHalfWidth: { value: DROP_HALF_WIDTH_M * WU },
        uPixelAngle: { value: 0.0012 },
        uMinDist: { value: MIN_RAIN_CAM_DIST_M * WU },
        uMaxDist: { value: MAX_RAIN_CAM_DIST_M * WU },
        uIntensity: { value: 0.0 },
        uWuPerMeter: { value: WU },
        uOccludeCount: { value: 0 },
        uOccludeMin: { value: this.occludeMinArr },
        uOccludeMax: { value: this.occludeMaxArr },
        uCarPos: { value: new THREE.Vector3() },
        uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
        uHeadlights: { value: 0.0 },
        uSkyTint: { value: new THREE.Color(0x9ab0c8) },
        uSunTint: { value: new THREE.Color(0xc8d8e8) },
        uAlpha: { value: 0.0 },
        uNightFactor: { value: 0.0 },
      },
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
    });

    this.mesh = new THREE.InstancedMesh(quad, this.material, maxInstances);
    this.mesh.name = 'LibreCorsaRainFx';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 22;
    this.mesh.visible = false;

    const identity = new THREE.Matrix4();
    for (let i = 0; i < maxInstances; i++) {
      this.mesh.setMatrixAt(i, identity);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public setQualityTier(tier: 'low' | 'medium' | 'high' | string): void {
    const norm = String(tier || 'medium').toLowerCase();
    this.qualityCap = norm === 'low' ? 0.40 : norm === 'high' ? 1.0 : 0.72;
  }

  public setWeather(rainIntensity01: number, windSpeedMs = 8.0): void {
    this.rainIntensity = Math.max(0, Math.min(1, Number(rainIntensity01) || 0));
    this.windSpeedMs = Math.max(0, Number(windSpeedMs) || 6.0);
    const windAng = 0.62;
    const crossWind = this.windSpeedMs * 0.24 * WU;
    (this.material.uniforms.uWindXZ.value as THREE.Vector2).set(
      Math.cos(windAng) * crossWind,
      Math.sin(windAng) * crossWind
    );
    this.material.uniforms.uIntensity.value = this.rainIntensity;
    this.material.uniforms.uAlpha.value =
      this.rainIntensity > 0.01
        ? BASE_RAIN_ALPHA + (HEAVY_RAIN_ALPHA - BASE_RAIN_ALPHA) * this.rainIntensity
        : 0.0;

    const activeCount = Math.floor(
      this.maxInstances * this.qualityCap * Math.pow(this.rainIntensity, 0.78)
    );
    this.mesh.count = activeCount;
    this.mesh.visible = activeCount > 0;
  }

  /**
   * Passes up to 8 active tunnel / overpass / canopy world-space AABBs (zero-GC).
   * Rain streaks inside these volumes smoothly clip/vanish with 1.4m portal feathering.
   */
  public setOcclusionZones(zones: readonly RainOcclusionZone[] | null, count?: number): void {
    if (!zones || zones.length === 0) {
      this.material.uniforms.uOccludeCount.value = 0;
      return;
    }
    const n = Math.min(
      MAX_RAIN_OCCLUSION_ZONES,
      typeof count === 'number' ? Math.max(0, Math.min(count, zones.length)) : zones.length
    );
    for (let i = 0; i < n; i++) {
      const z = zones[i];
      if (!z) continue;
      this.occludeMinArr[i].set(z.minX, z.minY, z.minZ);
      this.occludeMaxArr[i].set(z.maxX, z.maxY, z.maxZ);
    }
    this.material.uniforms.uOccludeCount.value = n;
  }

  public setLighting(
    sunDir: THREE.Vector3 | null,
    sunColor: THREE.Color | null,
    ambientIntensity = 0.55,
    headlightLevel = 0.0,
    nightFactor = 0.0
  ): void {
    this.nightFactor = Math.max(0, Math.min(1, Number(nightFactor) || 0));
    const elev = sunDir ? Math.max(0, sunDir.y) : 0.3;
    const dayBlend = Math.min(1, elev * 2.2) * Math.min(1, ambientIntensity * 1.15);
    const skyTint = this.material.uniforms.uSkyTint.value as THREE.Color;
    skyTint.setRGB(
      0.32 + dayBlend * 0.42,
      0.38 + dayBlend * 0.42,
      0.48 + dayBlend * 0.36
    );
    const sunTint = this.material.uniforms.uSunTint.value as THREE.Color;
    if (sunColor) {
      sunTint.copy(sunColor).lerp(skyTint, 0.48);
    } else {
      sunTint.copy(skyTint);
    }
    this.material.uniforms.uHeadlights.value = Math.max(0, Math.min(1, headlightLevel));
    this.material.uniforms.uNightFactor.value = this.nightFactor;
  }

  public setVisible(visible: boolean): void {
    this.mesh.visible = visible && this.mesh.count > 0;
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    carPos?: THREE.Vector3 | null,
    carFwd?: THREE.Vector3 | null,
    viewportHeightPx = 720
  ): void {
    if (!this.mesh.visible || this.rainIntensity <= 0.01) return;
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.elapsed += safeDt;
    this.material.uniforms.uTime.value = this.elapsed;

    // Anchor rain volume slightly ahead of camera so drops continuously fill the windscreen
    const anchor = this.material.uniforms.uAnchor.value as THREE.Vector3;
    anchor.copy(camera.position);
    if (carFwd) {
      anchor.addScaledVector(carFwd, 6.5 * WU);
    }

    if (carPos) {
      (this.material.uniforms.uCarPos.value as THREE.Vector3).copy(carPos);
      if (this.hasPrevCarPos) {
        this.carVel.subVectors(carPos, this.prevCarPos).divideScalar(safeDt);
        // Clamp velocity spikes across teleports/respawns
        const maxVelWu = 95.0 * WU;
        const speedWu = this.carVel.length();
        if (speedWu > maxVelWu) {
          this.carVel.multiplyScalar(maxVelWu / speedWu);
        }
        (this.material.uniforms.uCarVel.value as THREE.Vector3).copy(this.carVel);
        this.material.uniforms.uCarSpeedMs.value = Math.min(95.0, speedWu / WU);
      }
      this.prevCarPos.copy(carPos);
      this.hasPrevCarPos = true;
    } else {
      (this.material.uniforms.uCarVel.value as THREE.Vector3).set(0, 0, 0);
      this.material.uniforms.uCarSpeedMs.value = 0.0;
    }

    if (carFwd) {
      (this.material.uniforms.uCarFwd.value as THREE.Vector3).copy(carFwd).normalize();
    }

    const fovRad = THREE.MathUtils.degToRad(camera.fov || 55);
    const pxAngle = (2.0 * Math.tan(fovRad * 0.5)) / Math.max(240, viewportHeightPx);
    this.material.uniforms.uPixelAngle.value = pxAngle;
  }

  public setQuality(tier: 'low' | 'medium' | 'high' | string): void {
    this.setQualityTier(tier);
  }

  public setIntensity(rainIntensity01: number, windSpeedMs = 8.0): void {
    this.setWeather(rainIntensity01, windSpeedMs);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

export function createRainFx(scene: THREE.Scene, maxInstances = 2000): RainFx {
  const fx = new RainFx(maxInstances);
  scene.add(fx.mesh);
  return fx;
}

