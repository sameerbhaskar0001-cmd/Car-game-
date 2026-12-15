import * as THREE from 'three';

/**
 * Tyre Water Spray & Mist System — adapted from LibreCorsa (`tyre-spray.ts`).
 *
 * Renders soft, camera-facing procedural mist plumes kicked up behind the player Supercar
 * and nearby traffic vehicles during `Light Rain` and `Heavy Storm`:
 *  - Pre-allocated zero-GC instanced ring pool scaled by Graphics Quality (`Low`/`Medium`/`High`)
 *  - Tileable 64×64 2-octave procedural value-noise puff texture (zero external assets)
 *  - World-scale aligned to Chase Master (`WORLD_UNITS_PER_METER = 0.003388`)
 *  - Rear taillight / brake-light ruby scatter through the mist plume + scene FogExp2 fade
 */

const WORLD_UNITS_PER_METER = 0.003388;

export type TyreSprayQualityTier = 'low' | 'medium' | 'high';

const MAX_PARTICLES = 360;
const BUDGET_BY_QUALITY: Record<TyreSprayQualityTier, number> = {
  low: 90,
  medium: 210,
  high: 360,
};

const MIN_SPEED_MS = 9.0; // ~32 km/h threshold before tyres lift visible mist
const FULL_SPEED_MS = 58.0; // ~208 km/h full dense rooster tail
const GRAVITY_MS2 = 4.2;

export interface TyreSprayVehicleInput {
  /** World-space vehicle center (WU) */
  x: number;
  y: number;
  z: number;
  /** Unit forward direction */
  fx: number;
  fy: number;
  fz: number;
  /** Unit right direction */
  rx: number;
  ry: number;
  rz: number;
  /** Road surface Y under this vehicle (WU) */
  groundY: number;
  /** Speed in meters/second */
  speedMs: number;
  /** Brake/taillight glow strength [0..1] */
  tailGlow: number;
  /** Whether this emitter is the player car (gets full twin rear jets + diffuser rooster tail) */
  isPlayer: boolean;
}

function buildSprayNoiseTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const hash = (ix: number, iy: number, period: number, seed: number): number => {
    const x = ((ix % period) + period) % period;
    const y = ((iy % period) + period) % period;
    let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const sample = (u: number, v: number, freq: number, seed: number): number => {
    const fx = u * freq;
    const fy = v * freq;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = hash(x0, y0, freq, seed);
    const b = hash(x0 + 1, y0, freq, seed);
    const c = hash(x0, y0 + 1, freq, seed);
    const d = hash(x0 + 1, y0 + 1, freq, seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = sample(u, v, 4, 17);
      const n2 = sample(u, v, 8, 53);
      const val = Math.round((n1 * 0.65 + n2 * 0.35) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const VERT_SHADER = /* glsl */ `
  attribute vec3 aPos;
  attribute float aSizeWu;
  attribute float aOpacity;
  attribute float aSpin;
  attribute float aGroundY;
  attribute float aTailScatter;

  uniform float uWu;

  varying vec2 vUv;
  varying float vOpacity;
  varying float vHeightM;
  varying float vDistWu;
  varying float vTailScatter;

  void main() {
    vUv = uv;
    vOpacity = aOpacity;
    vTailScatter = aTailScatter;

    // Extract camera right & up vectors from viewMatrix for zero-allocation camera billboarding
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

    float cs = cos(aSpin);
    float sn = sin(aSpin);
    vec2 rotPos = vec2(
      position.x * cs - position.y * sn,
      position.x * sn + position.y * cs
    );

    vec3 worldPos = aPos + (camRight * rotPos.x + camUp * rotPos.y) * aSizeWu;
    vHeightM = (worldPos.y - aGroundY) / uWu;
    vDistWu = length(cameraPosition - worldPos);

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const FRAG_SHADER = /* glsl */ `
  uniform sampler2D uNoiseMap;
  uniform vec3 uMistColor;
  uniform vec3 uTailColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying float vOpacity;
  varying float vHeightM;
  varying float vDistWu;
  varying float vTailScatter;

  void main() {
    if (vOpacity <= 0.002) discard;

    vec2 centered = vUv * 2.0 - 1.0;
    float r2 = dot(centered, centered);
    if (r2 >= 1.0) discard;

    // Soft radial puff envelope modulated by tileable 2-octave noise
    float radial = pow(1.0 - r2, 1.65);
    float noise = texture2D(uNoiseMap, vUv * 1.15).r;
    float density = radial * mix(0.58, 1.25, noise);

    // Feather smoothly right at the asphalt plane so billboard quads never show hard floor cuts
    float roadFade = smoothstep(-0.04, 0.24, vHeightM);

    // Scene FogExp2 attenuation in world units
    float fogFactor = exp(-pow(vDistWu * uFogDensity, 2.0));

    float alpha = clamp(density * vOpacity * roadFade * fogFactor, 0.0, 0.62);
    if (alpha < 0.003) discard;

    // Subtle ruby-red brake/taillight glow scattering through the wake directly behind the car
    vec3 col = mix(uMistColor, uTailColor, clamp(vTailScatter * 0.55, 0.0, 0.55));
    gl_FragColor = vec4(col, alpha);
  }
`;

export class TyreSpray {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly noiseTex: THREE.DataTexture;

  private readonly posArr: Float32Array;
  private readonly sizeArr: Float32Array;
  private readonly opacityArr: Float32Array;
  private readonly spinArr: Float32Array;
  private readonly groundYArr: Float32Array;
  private readonly tailScatterArr: Float32Array;

  private readonly posAttr: THREE.InstancedBufferAttribute;
  private readonly sizeAttr: THREE.InstancedBufferAttribute;
  private readonly opacityAttr: THREE.InstancedBufferAttribute;
  private readonly spinAttr: THREE.InstancedBufferAttribute;
  private readonly groundYAttr: THREE.InstancedBufferAttribute;
  private readonly tailScatterAttr: THREE.InstancedBufferAttribute;

  // CPU simulation state (parallel typed arrays — zero GC)
  private readonly px = new Float32Array(MAX_PARTICLES);
  private readonly py = new Float32Array(MAX_PARTICLES);
  private readonly pz = new Float32Array(MAX_PARTICLES);
  private readonly vx = new Float32Array(MAX_PARTICLES);
  private readonly vy = new Float32Array(MAX_PARTICLES);
  private readonly vz = new Float32Array(MAX_PARTICLES);
  private readonly age = new Float32Array(MAX_PARTICLES);
  private readonly life = new Float32Array(MAX_PARTICLES);
  private readonly startSizeWu = new Float32Array(MAX_PARTICLES);
  private readonly endSizeWu = new Float32Array(MAX_PARTICLES);
  private readonly baseAlpha = new Float32Array(MAX_PARTICLES);
  private readonly spin = new Float32Array(MAX_PARTICLES);
  private readonly spinRate = new Float32Array(MAX_PARTICLES);
  private readonly groundY = new Float32Array(MAX_PARTICLES);
  private readonly tailGlow = new Float32Array(MAX_PARTICLES);

  private readonly wu: number;
  private budget = BUDGET_BY_QUALITY.medium;
  private cursor = 0;
  private spawnAccumPlayer = 0;
  private spawnAccumTraffic = 0;
  private rngState = 0x51a7c3d1;

  constructor(worldUnitsPerMeter = WORLD_UNITS_PER_METER) {
    this.wu = worldUnitsPerMeter;
    this.noiseTex = buildSprayNoiseTexture();

    const quad = new THREE.PlaneGeometry(1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = quad.index;
    instGeo.attributes.position = quad.attributes.position;
    instGeo.attributes.uv = quad.attributes.uv;
    quad.dispose();

    this.posArr = new Float32Array(MAX_PARTICLES * 3);
    this.sizeArr = new Float32Array(MAX_PARTICLES);
    this.opacityArr = new Float32Array(MAX_PARTICLES);
    this.spinArr = new Float32Array(MAX_PARTICLES);
    this.groundYArr = new Float32Array(MAX_PARTICLES);
    this.tailScatterArr = new Float32Array(MAX_PARTICLES);

    this.posAttr = new THREE.InstancedBufferAttribute(this.posArr, 3);
    this.sizeAttr = new THREE.InstancedBufferAttribute(this.sizeArr, 1);
    this.opacityAttr = new THREE.InstancedBufferAttribute(this.opacityArr, 1);
    this.spinAttr = new THREE.InstancedBufferAttribute(this.spinArr, 1);
    this.groundYAttr = new THREE.InstancedBufferAttribute(this.groundYArr, 1);
    this.tailScatterAttr = new THREE.InstancedBufferAttribute(this.tailScatterArr, 1);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.opacityAttr.setUsage(THREE.DynamicDrawUsage);
    this.spinAttr.setUsage(THREE.DynamicDrawUsage);
    this.groundYAttr.setUsage(THREE.DynamicDrawUsage);
    this.tailScatterAttr.setUsage(THREE.DynamicDrawUsage);

    instGeo.setAttribute('aPos', this.posAttr);
    instGeo.setAttribute('aSizeWu', this.sizeAttr);
    instGeo.setAttribute('aOpacity', this.opacityAttr);
    instGeo.setAttribute('aSpin', this.spinAttr);
    instGeo.setAttribute('aGroundY', this.groundYAttr);
    instGeo.setAttribute('aTailScatter', this.tailScatterAttr);
    instGeo.instanceCount = 0;

    this.geometry = instGeo;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      uniforms: {
        uWu: { value: worldUnitsPerMeter },
        uNoiseMap: { value: this.noiseTex },
        uMistColor: { value: new THREE.Color(0xc8d4e0) },
        uTailColor: { value: new THREE.Color(0xff2d24) },
        uFogDensity: { value: 0.28 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: true,
    });

    this.mesh = new THREE.Mesh(instGeo, this.material);
    this.mesh.name = 'TyreWaterSprayInstanced';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  private rand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) % 10000) * 0.0001;
  }

  setQualityTier(tier: TyreSprayQualityTier): void {
    this.budget = BUDGET_BY_QUALITY[tier] ?? BUDGET_BY_QUALITY.medium;
    if (this.cursor >= this.budget) this.cursor = 0;
  }

  clear(): void {
    this.age.fill(0);
    this.life.fill(0);
    this.mesh.visible = false;
    this.geometry.instanceCount = 0;
  }

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    lifeSec: number,
    startM: number,
    endM: number,
    alpha: number,
    groundY: number,
    tailGlow: number
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.budget;

    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.age[i] = 0;
    this.life[i] = lifeSec;
    this.startSizeWu[i] = startM * this.wu;
    this.endSizeWu[i] = endM * this.wu;
    this.baseAlpha[i] = alpha;
    this.spin[i] = this.rand() * Math.PI * 2;
    this.spinRate[i] = (this.rand() - 0.5) * 2.4;
    this.groundY[i] = groundY;
    this.tailGlow[i] = tailGlow;
  }

  update(
    dt: number,
    vehicles: readonly TyreSprayVehicleInput[],
    vehicleCount: number,
    roadWetness: number,
    rainIntensity: number,
    nightFactor: number,
    fogDensity: number,
    visible: boolean
  ): void {
    if (!visible || (roadWetness <= 0.25 && rainIntensity <= 0.05)) {
      if (this.mesh.visible) this.clear();
      return;
    }

    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    const sprayStrength = THREE.MathUtils.clamp(
      Math.max(rainIntensity, (roadWetness - 0.25) * 1.15),
      0,
      1
    );
    const wu = this.wu;

    // Tint mist realistically by time of day (silver-grey by day, dark slate-blue at night)
    const mistCol = this.material.uniforms.uMistColor.value as THREE.Color;
    const dayLum = THREE.MathUtils.lerp(0.76, 0.22, nightFactor);
    mistCol.setRGB(dayLum * 0.92, dayLum * 0.97, dayLum * 1.05);
    this.material.uniforms.uFogDensity.value = Math.max(0.02, fogDensity);

    // 1. Emit new puffs from player + nearest moving traffic cars
    const playerRate = (38 + sprayStrength * 85) * (this.budget / BUDGET_BY_QUALITY.high);
    const trafficRate = (12 + sprayStrength * 28) * (this.budget / BUDGET_BY_QUALITY.high);

    for (let vIdx = 0; vIdx < vehicleCount; vIdx++) {
      const v = vehicles[vIdx];
      if (!v || v.speedMs < MIN_SPEED_MS) continue;

      const speedFrac = THREE.MathUtils.clamp(
        (v.speedMs - MIN_SPEED_MS) / (FULL_SPEED_MS - MIN_SPEED_MS),
        0,
        1
      );
      if (speedFrac <= 0.01) continue;

      if (v.isPlayer) {
        this.spawnAccumPlayer += clampedDt * playerRate * speedFrac;
        const count = Math.min(10, Math.floor(this.spawnAccumPlayer));
        this.spawnAccumPlayer -= count;

        for (let k = 0; k < count; k++) {
          const modeRoll = this.rand();
          const side = modeRoll < 0.42 ? -1 : modeRoll < 0.84 ? 1 : 0; // L rear wheel, R rear wheel, or center diffuser rooster-tail
          const latM = side === 0 ? (this.rand() - 0.5) * 1.15 : side * (0.78 + (this.rand() - 0.5) * 0.24);
          const backM = side === 0 ? 2.15 + this.rand() * 0.45 : 1.55 + this.rand() * 0.45;
          const upM = side === 0 ? 0.28 + this.rand() * 0.24 : 0.14 + this.rand() * 0.22;

          // Mist trails behind the car with slight upward rooster-tail lift and outward wake curl
          const trailingSpeedMs = v.speedMs * (0.48 + this.rand() * 0.16);
          const liftMs = (side === 0 ? 1.85 : 1.15) + speedFrac * (side === 0 ? 2.1 : 1.2) + this.rand() * 0.7;
          const lateralMs = (side === 0 ? (this.rand() - 0.5) * 1.4 : side * (0.55 + this.rand() * 0.85));

          const sx = v.x - v.fx * (backM * wu) + v.rx * (latM * wu);
          const sy = v.groundY + upM * wu;
          const sz = v.z - v.fz * (backM * wu) + v.rz * (latM * wu);

          const svx = (v.fx * trailingSpeedMs + v.rx * lateralMs) * wu;
          const svy = liftMs * wu;
          const svz = (v.fz * trailingSpeedMs + v.rz * lateralMs) * wu;

          const startM = side === 0 ? 0.72 + this.rand() * 0.35 : 0.48 + this.rand() * 0.28;
          const endM = startM + (1.65 + speedFrac * 1.85);
          const lifeSec = 0.26 + this.rand() * 0.24;
          const alpha = (0.14 + sprayStrength * 0.24) * (0.55 + speedFrac * 0.45);

          this.spawnPuff(sx, sy, sz, svx, svy, svz, lifeSec, startM, endM, alpha, v.groundY, v.tailGlow);
        }
      } else {
        this.spawnAccumTraffic += clampedDt * trafficRate * speedFrac;
        const count = Math.min(3, Math.floor(this.spawnAccumTraffic));
        this.spawnAccumTraffic -= count;

        for (let k = 0; k < count; k++) {
          const side = this.rand() < 0.5 ? -1 : 1;
          const latM = side * (0.76 + (this.rand() - 0.5) * 0.22);
          const backM = 1.65 + this.rand() * 0.4;
          const upM = 0.18 + this.rand() * 0.2;

          const trailingSpeedMs = v.speedMs * 0.45;
          const liftMs = 1.1 + speedFrac * 1.3;
          const lateralMs = side * (0.45 + this.rand() * 0.55);

          const sx = v.x - v.fx * (backM * wu) + v.rx * (latM * wu);
          const sy = v.groundY + upM * wu;
          const sz = v.z - v.fz * (backM * wu) + v.rz * (latM * wu);

          const svx = (v.fx * trailingSpeedMs + v.rx * lateralMs) * wu;
          const svy = liftMs * wu;
          const svz = (v.fz * trailingSpeedMs + v.rz * lateralMs) * wu;

          const startM = 0.55 + this.rand() * 0.25;
          const endM = startM + 1.85;
          const lifeSec = 0.28 + this.rand() * 0.22;
          const alpha = (0.12 + sprayStrength * 0.20) * (0.5 + speedFrac * 0.5);

          this.spawnPuff(sx, sy, sz, svx, svy, svz, lifeSec, startM, endM, alpha, v.groundY, v.tailGlow);
        }
      }
    }

    // 2. Integrate live puffs and pack active instances tightly
    const gravWu = GRAVITY_MS2 * wu;
    const drag = Math.exp(-clampedDt * 2.6);
    let activeCount = 0;

    for (let i = 0; i < this.budget; i++) {
      const l = this.life[i];
      if (l <= 0) continue;

      const a = this.age[i] + clampedDt;
      if (a >= l) {
        this.life[i] = 0;
        continue;
      }
      this.age[i] = a;

      this.vx[i] *= drag;
      this.vz[i] *= drag;
      this.vy[i] = (this.vy[i] - gravWu * clampedDt) * drag;

      this.px[i] += this.vx[i] * clampedDt;
      this.py[i] = Math.max(this.groundY[i] + 0.05 * wu, this.py[i] + this.vy[i] * clampedDt);
      this.pz[i] += this.vz[i] * clampedDt;
      this.spin[i] += this.spinRate[i] * clampedDt;

      const t = a / l;
      const fadeIn = Math.min(1.0, t * 5.0);
      const fadeOut = (1.0 - t) * (1.0 - t);
      const curAlpha = this.baseAlpha[i] * fadeIn * fadeOut;
      if (curAlpha <= 0.002) continue;

      const i3 = activeCount * 3;
      this.posArr[i3 + 0] = this.px[i];
      this.posArr[i3 + 1] = this.py[i];
      this.posArr[i3 + 2] = this.pz[i];
      this.sizeArr[activeCount] = this.startSizeWu[i] + (this.endSizeWu[i] - this.startSizeWu[i]) * Math.sqrt(t);
      this.opacityArr[activeCount] = curAlpha;
      this.spinArr[activeCount] = this.spin[i];
      this.groundYArr[activeCount] = this.groundY[i];
      this.tailScatterArr[activeCount] = this.tailGlow[i] * (1.0 - t * 0.65);
      activeCount++;
    }

    if (activeCount === 0) {
      this.mesh.visible = false;
      this.geometry.instanceCount = 0;
      return;
    }

    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.opacityAttr.needsUpdate = true;
    this.spinAttr.needsUpdate = true;
    this.groundYAttr.needsUpdate = true;
    this.tailScatterAttr.needsUpdate = true;

    this.geometry.instanceCount = activeCount;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.noiseTex.dispose();
  }
}
