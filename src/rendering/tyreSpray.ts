import * as THREE from 'three';
import { WORLD_UNITS_PER_METER } from './worldScale';

/**
 * Wet-Road Tyre Rooster-Tail Spray + Sideward Puddle-Splash Wet Wakes
 * Adapted from LibreCorsa (`tyre-spray.ts`) for Chase Master (`WORLD_UNITS_PER_METER = 0.003388`).
 *
 * Deep Upgrade Part 2:
 *  - Rear diffuser mist + rear tyre rooster-tail plumes (speed & wetness scaled)
 *  - Dedicated low, fast SIDEWARD PUDDLE-SPLASH WET WAKES fanning outward laterally
 *    (`±3.2 .. 5.8 m/s`) from BOTH front and rear tyres whenever driving across wet roads /
 *    standing water in `Light Rain` and `Heavy Storm`!
 *  - Single zero-GC instanced draw call (`MAX_PUFFS = 280`), soft radial FBM mist shader,
 *    taillight red-glow tinting on rear plumes and crisp silver-white water splash on side wakes.
 */

const WU = WORLD_UNITS_PER_METER;
const MAX_PUFFS = 280;
const MEDIUM_MAX_PUFFS = 180;
const LOW_MAX_PUFFS = 85;
const MIN_SPRAY_SPEED_MS = 9.0; // ~32 km/h

export interface TyreSprayVehicle {
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  fz: number;
  rx: number;
  ry: number;
  rz: number;
  speedMs: number;
  tailGlow: number;
  isPlayer: boolean;
}

const VERT_SHADER = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aVel;
attribute vec4 aMeta; // x = age, y = life, z = baseSizeWu, w = opacity
attribute vec4 aStyle; // x = seed, y = tailGlow, z = wakeFlag (0 = mist plume, 1 = puddle splash wake), w = growRate

uniform float uTime;

varying vec2 vUv;
varying float vLifeT;
varying float vAlpha;
varying float vSeed;
varying float vTailGlow;
varying float vWakeFlag;

void main() {
  float age = aMeta.x;
  float life = max(aMeta.y, 1e-4);
  float t = clamp(age / life, 0.0, 1.0);
  if (aMeta.w <= 0.002 || t >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = uv;
    vLifeT = 1.0;
    vAlpha = 0.0;
    vSeed = 0.0;
    vTailGlow = 0.0;
    vWakeFlag = 0.0;
    return;
  }

  float isWake = aStyle.z;
  float grow = 1.0 + t * aStyle.w;
  float size = aMeta.z * grow;

  // Camera-facing billboard quad (wakes stretch subtly wider horizontally like a real splash sheet)
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

  float rot = aStyle.x * 6.28318 + age * mix(1.3, 2.6, isWake) * (aStyle.x > 0.5 ? 1.0 : -1.0);
  float cr = cos(rot);
  float sr = sin(rot);
  vec2 q = position.xy;
  vec2 rq = vec2(q.x * cr - q.y * sr, q.x * sr + q.y * cr);

  float stretchX = mix(1.0, 1.38, isWake);
  float stretchY = mix(1.0, 0.78, isWake);
  vec3 worldPos = aPos + camRight * (rq.x * size * stretchX) + camUp * (rq.y * size * stretchY);

  vUv = uv;
  vLifeT = t;
  // Crisp fast fade-in, smooth dissipation
  float env = smoothstep(0.0, mix(0.14, 0.08, isWake), t) * pow(1.0 - t, mix(1.45, 1.85, isWake));
  vAlpha = aMeta.w * env;
  vSeed = aStyle.x;
  vTailGlow = aStyle.y * (1.0 - t * 0.72) * (1.0 - isWake * 0.75);
  vWakeFlag = isWake;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const FRAG_SHADER = /* glsl */ `
uniform vec3 uMistColor;
uniform vec3 uSunColor;
uniform vec3 uTailColor;
uniform float uNightFactor;

varying vec2 vUv;
varying float vLifeT;
varying float vAlpha;
varying float vSeed;
varying float vTailGlow;
varying float vWakeFlag;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  if (vAlpha <= 0.003) discard;

  vec2 d = vUv - vec2(0.5);
  float r = length(d) * 2.0;
  if (r > 1.0) discard;

  // Higher-frequency droplet speckle on sideward puddle wakes, softer billowing FBM on rooster-tail
  float freq = mix(3.4, 5.8, vWakeFlag);
  vec2 nuv = vUv * freq + vec2(vSeed * 11.3, vLifeT * 1.9);
  float n = vnoise(nuv) * 0.62 + vnoise(nuv * 2.15 + 3.1) * 0.38;

  float radial = pow(max(0.0, 1.0 - r), mix(1.65, 1.35, vWakeFlag));
  float puff = radial * mix(0.54, 1.18, n);
  float a = clamp(vAlpha * puff, 0.0, 0.44);
  if (a < 0.004) discard;

  // Subtle top-lit volumetric puff shading
  float topLit = clamp(0.55 + (vUv.y - 0.5) * 0.72, 0.15, 1.0);
  vec3 nightClampMist = mix(uMistColor, vec3(0.32, 0.39, 0.48), uNightFactor * 0.78);
  vec3 wakeCol = mix(nightClampMist * 1.16, uSunColor * 0.96, mix(0.28, 0.12, uNightFactor));
  vec3 mistCol = mix(nightClampMist * 0.72, uSunColor * 0.90, topLit * mix(0.45, 0.18, uNightFactor));
  vec3 col = mix(mistCol, wakeCol, vWakeFlag);

  // SHUTO-style crimson taillight & brake scatter inside rear rooster-tail plumes (works dusk, rain & night!)
  float brakeScatter = clamp(vTailGlow * (0.42 + 0.44 * uNightFactor), 0.0, 0.78);
  col = mix(col, uTailColor, brakeScatter) + vec3(0.24, 0.02, 0.015) * vTailGlow * (1.0 - vWakeFlag);
  // Bound brightness so wet spray never over-blooms in Midnight
  col = min(col, vec3(0.95));

  gl_FragColor = vec4(col, a);
}
`;

export class TyreSpraySystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;

  private readonly posArr = new Float32Array(MAX_PUFFS * 3);
  private readonly velArr = new Float32Array(MAX_PUFFS * 3);
  private readonly metaArr = new Float32Array(MAX_PUFFS * 4);
  private readonly styleArr = new Float32Array(MAX_PUFFS * 4);

  private readonly posAttr: THREE.InstancedBufferAttribute;
  private readonly velAttr: THREE.InstancedBufferAttribute;
  private readonly metaAttr: THREE.InstancedBufferAttribute;
  private readonly styleAttr: THREE.InstancedBufferAttribute;

  private activeBudget = MEDIUM_MAX_PUFFS;
  private cursor = 0;
  private emitCarry = 0;
  private wakeCarry = 0;
  private elapsed = 0;
  private rng = 4201337;

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.posAttr = new THREE.InstancedBufferAttribute(this.posArr, 3);
    this.velAttr = new THREE.InstancedBufferAttribute(this.velArr, 3);
    this.metaAttr = new THREE.InstancedBufferAttribute(this.metaArr, 4);
    this.styleAttr = new THREE.InstancedBufferAttribute(this.styleArr, 4);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.velAttr.setUsage(THREE.DynamicDrawUsage);
    this.metaAttr.setUsage(THREE.DynamicDrawUsage);
    this.styleAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('aPos', this.posAttr);
    geo.setAttribute('aVel', this.velAttr);
    geo.setAttribute('aMeta', this.metaAttr);
    geo.setAttribute('aStyle', this.styleAttr);

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMistColor: { value: new THREE.Color(0x9fb2c6) },
        uSunColor: { value: new THREE.Color(0xdbe8f5) },
        uTailColor: { value: new THREE.Color(0xe62030) },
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

    this.mesh = new THREE.InstancedMesh(geo, this.mat, MAX_PUFFS);
    this.mesh.name = 'LibreCorsaTyreSprayAndWakes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.visible = false;

    const identity = new THREE.Matrix4();
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.mesh.setMatrixAt(i, identity);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private rand(): number {
    this.rng = (this.rng * 1664525 + 1013904223) >>> 0;
    return this.rng / 4294967296;
  }

  public setQualityTier(tier: 'low' | 'medium' | 'high' | string): void {
    const norm = String(tier || 'medium').toLowerCase();
    this.activeBudget =
      norm === 'low' ? LOW_MAX_PUFFS : norm === 'high' ? MAX_PUFFS : MEDIUM_MAX_PUFFS;
  }

  public clear(): void {
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.metaArr[i * 4 + 3] = 0.0;
    }
    this.metaAttr.needsUpdate = true;
    this.mesh.visible = false;
  }

  private spawnPuff(
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    baseSizeWu: number,
    opacity: number,
    tailGlow: number,
    isWake: number,
    growRate: number
  ): void {
    const i = this.cursor % this.activeBudget;
    this.cursor = (this.cursor + 1) % this.activeBudget;

    const i3 = i * 3;
    const i4 = i * 4;
    this.posArr[i3 + 0] = px;
    this.posArr[i3 + 1] = py;
    this.posArr[i3 + 2] = pz;

    this.velArr[i3 + 0] = vx;
    this.velArr[i3 + 1] = vy;
    this.velArr[i3 + 2] = vz;

    this.metaArr[i4 + 0] = 0.0;
    this.metaArr[i4 + 1] = life;
    this.metaArr[i4 + 2] = baseSizeWu;
    this.metaArr[i4 + 3] = opacity;

    this.styleArr[i4 + 0] = this.rand();
    this.styleArr[i4 + 1] = tailGlow;
    this.styleArr[i4 + 2] = isWake;
    this.styleArr[i4 + 3] = growRate;
  }

  public update(
    dt: number,
    vehicles: readonly TyreSprayVehicle[],
    vehicleCount: number,
    wetness01: number,
    rainIntensity01: number,
    nightFactor: number,
    _fogDensity: number,
    visible: boolean,
    standingWaterMm = 0.0
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.elapsed += safeDt;
    this.mat.uniforms.uTime.value = this.elapsed;
    this.mat.uniforms.uNightFactor.value = nightFactor;

    if (!visible) {
      this.mesh.visible = false;
      return;
    }

    const wet = Math.max(0, Math.min(1, wetness01));
    const rain = Math.max(0, Math.min(1, rainIntensity01));
    const waterDepth01 = Math.min(1.0, Math.max(wet * 0.72, standingWaterMm / 1.8));
    const sprayFactor = Math.max(wet * 0.85, rain);

    // Update sky/ambient tint for wet mist
    const mistCol = this.mat.uniforms.uMistColor.value as THREE.Color;
    const bright = 0.78 - nightFactor * 0.44 - rain * 0.10;
    mistCol.setRGB(bright * 0.88, bright * 0.94, bright);

    // 1. Emit rear rooster-tail mist plumes + sideward puddle-splash wet wakes
    if (sprayFactor > 0.16 && vehicleCount > 0) {
      const budgetRatio = this.activeBudget / MAX_PUFFS;
      for (let vIdx = 0; vIdx < vehicleCount; vIdx++) {
        const v = vehicles[vIdx];
        if (!v || v.speedMs < MIN_SPRAY_SPEED_MS) continue;

        const speedNorm = Math.min(1.0, (v.speedMs - MIN_SPRAY_SPEED_MS) / 52.0);
        // A. Rear tyre rooster-tail + diffuser vortex mist
        const baseRate = (v.isPlayer ? 44 : 20) * budgetRatio * sprayFactor * (0.35 + 0.65 * speedNorm);
        this.emitCarry += baseRate * safeDt;
        const count = Math.min(4, Math.floor(this.emitCarry));
        this.emitCarry -= count;

        for (let k = 0; k < count; k++) {
          const side = this.rand() < 0.5 ? -1 : 1;
          const isCenterDiffuser = this.rand() < 0.24;
          const latOffM = isCenterDiffuser ? (this.rand() - 0.5) * 0.55 : side * (0.76 + (this.rand() - 0.5) * 0.18);
          const rearOffM = -(1.98 + this.rand() * 0.42);
          const heightM = 0.18 + this.rand() * 0.24;

          const px = v.x + v.fx * (rearOffM * WU) + v.rx * (latOffM * WU);
          const py = v.y + heightM * WU;
          const pz = v.z + v.fz * (rearOffM * WU) + v.rz * (latOffM * WU);

          const backSpeedMs = v.speedMs * (0.28 + this.rand() * 0.22);
          const outLatMs = (isCenterDiffuser ? (this.rand() - 0.5) * 1.4 : side * (0.9 + this.rand() * 1.3));
          const upMs = 1.4 + speedNorm * 2.2 + this.rand() * 0.9;

          const vx = (-v.fx * backSpeedMs + v.rx * outLatMs) * WU;
          const vy = upMs * WU;
          const vz = (-v.fz * backSpeedMs + v.rz * outLatMs) * WU;

          const life = 0.34 + speedNorm * 0.26 + this.rand() * 0.18;
          const sizeWu = (0.58 + speedNorm * 0.52 + this.rand() * 0.24) * WU;
          const opacity = (v.isPlayer ? 0.28 : 0.22) * sprayFactor * (0.45 + 0.55 * speedNorm);

          this.spawnPuff(px, py, pz, vx, vy, vz, life, sizeWu, opacity, v.tailGlow, 0.0, 2.68);
        }

        // B. Sideward Puddle-Splash Wet Wakes (low, fast outward-fanning water ribbons from front & rear tyres!)
        if (waterDepth01 > 0.42 && (v.isPlayer || vIdx <= 2)) {
          const wakeRate = (v.isPlayer ? 36 : 14) * budgetRatio * waterDepth01 * (0.40 + 0.60 * speedNorm);
          this.wakeCarry += wakeRate * safeDt;
          const wakeCount = Math.min(4, Math.floor(this.wakeCarry));
          this.wakeCarry -= wakeCount;

          for (let w = 0; w < wakeCount; w++) {
            const side = this.rand() < 0.5 ? -1 : 1;
            const isFrontAxle = this.rand() < 0.54;
            const longOffM = isFrontAxle ? 1.32 + (this.rand() - 0.5) * 0.25 : -1.42 + (this.rand() - 0.5) * 0.25;
            const latOffM = side * (0.88 + this.rand() * 0.14);
            const heightM = 0.08 + this.rand() * 0.10;

            const px = v.x + v.fx * (longOffM * WU) + v.rx * (latOffM * WU);
            const py = v.y + heightM * WU;
            const pz = v.z + v.fz * (longOffM * WU) + v.rz * (latOffM * WU);

            // Fast outward-fanning lateral spray sheet + rearward slipstream sweep
            const outSplashMs = side * (3.2 + speedNorm * 2.6 + this.rand() * 1.1);
            const backSlipMs = v.speedMs * (0.14 + this.rand() * 0.14);
            const upSplashMs = 1.05 + speedNorm * 1.45 + this.rand() * 0.65;

            const vx = (-v.fx * backSlipMs + v.rx * outSplashMs) * WU;
            const vy = upSplashMs * WU;
            const vz = (-v.fz * backSlipMs + v.rz * outSplashMs) * WU;

            const life = 0.22 + speedNorm * 0.14 + this.rand() * 0.09;
            const sizeWu = (0.38 + speedNorm * 0.34 + this.rand() * 0.16) * WU;
            const opacity = (v.isPlayer ? 0.34 : 0.24) * waterDepth01 * (0.48 + 0.52 * speedNorm);

            this.spawnPuff(px, py, pz, vx, vy, vz, life, sizeWu, opacity, 0.0, 1.0, 1.55);
          }
        }
      }
    }

    // 2. Integrate active mist puffs & puddle-splash wakes
    let anyAlive = false;
    const mistDrag = Math.exp(-safeDt * 2.5);
    const wakeDrag = Math.exp(-safeDt * 3.8);
    const mistGrav = -1.65 * WU * safeDt;
    const wakeGrav = -5.40 * WU * safeDt;

    for (let i = 0; i < this.activeBudget; i++) {
      const i4 = i * 4;
      const op = this.metaArr[i4 + 3];
      if (op <= 0.002) continue;

      const age = this.metaArr[i4 + 0] + safeDt;
      const life = this.metaArr[i4 + 1];
      if (age >= life) {
        this.metaArr[i4 + 3] = 0.0;
        continue;
      }
      this.metaArr[i4 + 0] = age;

      const isWake = this.styleArr[i4 + 2] > 0.5;
      const drag = isWake ? wakeDrag : mistDrag;
      const grav = isWake ? wakeGrav : mistGrav;

      const i3 = i * 3;
      this.velArr[i3 + 0] *= drag;
      this.velArr[i3 + 1] = this.velArr[i3 + 1] * drag + grav;
      this.velArr[i3 + 2] *= drag;

      this.posArr[i3 + 0] += this.velArr[i3 + 0] * safeDt;
      this.posArr[i3 + 1] += this.velArr[i3 + 1] * safeDt;
      this.posArr[i3 + 2] += this.velArr[i3 + 2] * safeDt;
      anyAlive = true;
    }

    this.mesh.count = this.activeBudget;
    this.mesh.visible = anyAlive;
    if (anyAlive) {
      this.posAttr.needsUpdate = true;
      this.metaAttr.needsUpdate = true;
      this.styleAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

export { TyreSpraySystem as TyreSpray };

