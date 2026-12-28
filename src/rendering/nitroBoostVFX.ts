/**
 * nitroBoostVFX.ts — Chase Master mobile WebGL2 nitro / boost VFX.
 *
 * Features
 *  1. Four boost tiers: blue_standard, purple_overdrive, orange_combustion, white_hot_max.
 *  2. Multi-exhaust jet flame cones (GLSL: fresnel core + flickering noise tongue + mach diamonds),
 *     AdditiveBlending, depthWrite:false, HDR core tuned for selective bloom (threshold >= 0.92).
 *  3. Activation shockwave rings + ground-hugging light pool (Y = +0.004 * carLen).
 *  4. Gear-shift backfire / decel pop (`triggerShiftFlame()`), orange-blue crackle + pooled sparks.
 *
 * Scale rules
 *  - NOTHING here assumes 1 unit = 1 metre. Every size is `carLen * fraction`; every physical speed is
 *    `metres/second * worldScale` (WORLD_UNITS_PER_METER = 0.003388 by default).
 *
 * Mobile rules
 *  - All meshes, materials, geometry, rings, sparks, colours and scratch vectors are allocated in the
 *    constructor. `update()` / `triggerShiftFlame()` / `setActive()` allocate nothing.
 *  - No full-screen distortion passes. Rendering = a handful of small additive draw calls.
 *  - `dispose()` removes every object from the scene graph and frees all GPU resources.
 */
import * as THREE from 'three';

/* ------------------------------------------------------------------------------------------------ */
/* Public constants & types                                                                         */
/* ------------------------------------------------------------------------------------------------ */

/** World units per real-world metre in Chase Master. A ~6.2 m supercar is ~0.021 units long. */
export const WORLD_UNITS_PER_METER = 0.003388;

/** Default luminance threshold of the selective bloom pass the VFX is tuned for. */
export const DEFAULT_BLOOM_THRESHOLD = 0.92;

export type NitroTier = 'blue_standard' | 'purple_overdrive' | 'orange_combustion' | 'white_hot_max';

export const NITRO_TIER_ORDER: ReadonlyArray<NitroTier> = [
  'blue_standard',
  'purple_overdrive',
  'orange_combustion',
  'white_hot_max',
];

export type NitroQuality = 'low' | 'medium' | 'high';
export type ShiftDirection = 'up' | 'down';

/** Visual definition of one boost tier. All lengths are fractions of `carLen`. */
export interface NitroTierStyle {
  /** sRGB hex of the white-hot core. */
  core: number;
  /** sRGB hex of the mid body of the flame. */
  mid: number;
  /** sRGB hex of the outer tongue / fresnel rim. */
  edge: number;
  /** Core luminance as a multiple of bloomThreshold (>1 => blooms). */
  coreHdr: number;
  /** Mid luminance as a multiple of bloomThreshold (~1 => borderline bloom). */
  midHdr: number;
  /** Edge luminance as a multiple of bloomThreshold (<1 => never blooms). */
  edgeHdr: number;
  /** Flame length at full boost, in carLen. */
  flameLength: number;
  /** Flame nozzle radius, in carLen. */
  flameRadius: number;
  /** Noise scroll speed (higher = more violent flicker). */
  noiseSpeed: number;
  /** Tongue break-up amount. */
  turbulence: number;
  /** Mach-diamond strength 0..1. */
  diamonds: number;
  /** Vertex wobble amount. */
  wobble: number;
  /** Ember sparks per second per exhaust while boosting. */
  sparkRate: number;
  /** Activation shockwave size multiplier. */
  shockwave: number;
  /** Ground glow strength 0..1. */
  glow: number;
}

export type NitroTierTable = Record<NitroTier, NitroTierStyle>;

export const NITRO_TIER_STYLES: Readonly<NitroTierTable> = {
  blue_standard: {
    core: 0xdff0ff,
    mid: 0x2f8cff,
    edge: 0x1238ff,
    coreHdr: 1.45,
    midHdr: 0.95,
    edgeHdr: 0.62,
    flameLength: 0.3,
    flameRadius: 0.026,
    noiseSpeed: 4.2,
    turbulence: 0.7,
    diamonds: 0.55,
    wobble: 0.1,
    sparkRate: 6,
    shockwave: 0.8,
    glow: 0.5,
  },
  purple_overdrive: {
    core: 0xf6e4ff,
    mid: 0xb34bff,
    edge: 0x5a1cff,
    coreHdr: 1.6,
    midHdr: 1.0,
    edgeHdr: 0.64,
    flameLength: 0.4,
    flameRadius: 0.03,
    noiseSpeed: 5.0,
    turbulence: 0.85,
    diamonds: 0.65,
    wobble: 0.13,
    sparkRate: 11,
    shockwave: 1.0,
    glow: 0.58,
  },
  orange_combustion: {
    core: 0xfff4c8,
    mid: 0xff7a18,
    edge: 0xe02a00,
    coreHdr: 1.8,
    midHdr: 1.05,
    edgeHdr: 0.66,
    flameLength: 0.5,
    flameRadius: 0.034,
    noiseSpeed: 6.2,
    turbulence: 1.0,
    diamonds: 0.4,
    wobble: 0.17,
    sparkRate: 18,
    shockwave: 1.2,
    glow: 0.66,
  },
  white_hot_max: {
    core: 0xffffff,
    mid: 0xcfe4ff,
    edge: 0x78a8ff,
    coreHdr: 2.3,
    midHdr: 1.2,
    edgeHdr: 0.7,
    flameLength: 0.62,
    flameRadius: 0.038,
    noiseSpeed: 7.4,
    turbulence: 1.1,
    diamonds: 0.85,
    wobble: 0.2,
    sparkRate: 28,
    shockwave: 1.5,
    glow: 0.75,
  },
};

/** One exhaust tip. Coordinates are in the local space of `carRoot` (world units). */
export interface NitroExhaustSocket {
  /** Rear opening of the pipe, local to carRoot. */
  position: THREE.Vector3;
  /** Flame direction, local to carRoot. Defaults to `rearDirection`. */
  direction?: THREE.Vector3;
  /** Multiplies the tier flame radius for this pipe (default 1). */
  radiusScale?: number;
  /** Multiplies the tier flame length for this pipe (default 1). */
  lengthScale?: number;
}

export interface NitroBoostVFXOptions {
  /**
   * World-space root that receives the spark pool (world-space sparks stay behind the moving car).
   * Must have an identity transform (the normal game `scene`).
   */
  scene: THREE.Object3D;
  /** Unscaled car pivot. Its origin must sit on the road surface. The flame group is parented here. */
  carRoot: THREE.Object3D;
  /** Car length in WORLD UNITS (e.g. ~0.0213). Every dimension is derived from this. */
  carLen: number;
  /** Exhaust sockets (any count, any position) in carRoot-local space. */
  sockets: ReadonlyArray<NitroExhaustSocket>;
  /** World units per metre. Default WORLD_UNITS_PER_METER. */
  worldScale?: number;
  /** Unit vector pointing out of the rear of the car, in carRoot-local space. Default (0,0,-1). */
  rearDirection?: THREE.Vector3;
  /** Bloom luminance threshold the HDR levels are tuned for. Default 0.92. */
  bloomThreshold?: number;
  /** Geometry / noise / spark budget. Default 'medium'. */
  quality?: NitroQuality;
  /** Starting tier. Default 'blue_standard'. */
  initialTier?: NitroTier;
  /** Per-tier style patches. */
  tierOverrides?: Partial<Record<NitroTier, Partial<NitroTierStyle>>>;
  /** Override spark pool size. */
  maxSparks?: number;
  /** Ground glow height in carRoot-local Y. Default 0.004 * carLen. */
  groundY?: number;
  /** Centre of the rear bumper at ground level (carRoot-local). Default: derived from the sockets. */
  bumperPosition?: THREE.Vector3;
  /** Sparks inherit the car's measured world velocity. Default true. */
  inheritCarVelocity?: boolean;
  /** Drawing-buffer height in pixels, used for spark point sizes. Call setViewportHeight() on resize. */
  viewportHeightPx?: number;
  /** Disables expanding shockwave rings/domes (used for clean Garage exhaust previews). */
  disableShockwave?: boolean;
}

/* ------------------------------------------------------------------------------------------------ */
/* Socket helpers for arbitrary GLB cars                                                            */
/* ------------------------------------------------------------------------------------------------ */

const DEFAULT_SOCKET_NAME = /exhaust|tailpipe|tail_pipe|muffler|nitro_socket/i;

/**
 * Finds exhaust sockets in a loaded GLB by node name (empties / pipe-tip nodes) and converts them to
 * carRoot-local sockets. Falls back to two bumper-level sockets estimated from the bounding box.
 * Setup-time helper (allocates); do not call per frame.
 */
export function collectExhaustSockets(
  carRoot: THREE.Object3D,
  carLen: number,
  nameMatcher: RegExp = DEFAULT_SOCKET_NAME,
  rearDirection: THREE.Vector3 = new THREE.Vector3(0, 0, -1),
): NitroExhaustSocket[] {
  carRoot.updateWorldMatrix(true, true);
  const found: THREE.Object3D[] = [];
  carRoot.traverse((o) => {
    if (o === carRoot || !nameMatcher.test(o.name)) return;
    let p: THREE.Object3D | null = o.parent;
    while (p && p !== carRoot) {
      if (nameMatcher.test(p.name)) return; // keep only the outermost matching node
      p = p.parent;
    }
    found.push(o);
  });

  const out: NitroExhaustSocket[] = [];
  const wp = new THREE.Vector3();
  for (let i = 0; i < found.length; i++) {
    found[i].getWorldPosition(wp);
    out.push({ position: carRoot.worldToLocal(wp.clone()) });
  }
  if (out.length > 0) return out;

  const box = new THREE.Box3().setFromObject(carRoot);
  const size = box.getSize(new THREE.Vector3());
  const centre = carRoot.worldToLocal(box.getCenter(new THREE.Vector3()));
  const rear = rearDirection.clone().normalize();
  const lateral = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), rear).normalize();
  const baseY = centre.y - size.y * 0.5 + size.y * 0.125;
  for (let s = -1; s <= 1; s += 2) {
    const p = centre.clone().addScaledVector(rear, carLen * 0.5).addScaledVector(lateral, s * size.x * 0.215);
    p.y = baseY;
    out.push({ position: p });
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------ */
/* Shaders                                                                                          */
/* ------------------------------------------------------------------------------------------------ */

const FLAME_VERT = /* glsl */ `
uniform float uTime;
uniform float uWobble;
uniform float uSeed;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  float v = uv.y;
  vec3 p = position;
  float w = 0.5 * sin(uTime * 23.0 + v * 9.0 + uSeed * 6.2831)
          + 0.5 * sin(uTime * 37.0 - v * 14.0 + uSeed * 11.0);
  // Radial pulse only (zero asymmetric lateral/vertical skew so left & right jets stay dead-straight)
  p.xy *= 1.0 + w * uWobble * v;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const FLAME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uSeed;
uniform float uNoiseSpeed;
uniform float uTurb;
uniform float uDiamonds;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uEdge;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// value noise, periodic in x so the cone has no seam
float pnoise(vec2 p, float per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, per);
  float x1 = mod(i.x + 1.0, per);
  float a = hash21(vec2(x0, i.y));
  float b = hash21(vec2(x1, i.y));
  float c = hash21(vec2(x0, i.y + 1.0));
  float d = hash21(vec2(x1, i.y + 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p, float per) {
  float s = 0.0;
  float a = 0.5;
  float tot = 0.0;
  for (int i = 0; i < NOISE_OCTAVES; i++) {
    s += a * pnoise(p, per);
    tot += a;
    p = vec2(p.x * 2.0, p.y * 2.0 + 17.0);
    per *= 2.0;
    a *= 0.5;
  }
  return s / tot;
}

void main() {
  float v = clamp(vUv.y, 0.0, 1.0);
  float u = vUv.x;
  vec3 n = normalize(vN);
  vec3 vd = normalize(vV);
  float ndv = clamp(abs(dot(n, vd)), 0.0, 1.0);
  float fres = pow(max(1.0 - ndv, 1e-4), 2.0);
  float axis = pow(max(ndv, 1e-4), 1.5);

  // flickering noise tongue scrolling away from the nozzle
  vec2 np = vec2(u * 6.0 + floor(uSeed * 6.0), v * 3.2 - uTime * uNoiseSpeed);
  float nz = fbm(np, 6.0);
  float body = (1.0 - v) * 1.25 + (nz - 0.5) * uTurb;
  float tongue = smoothstep(0.02, 0.45, body);
  float nozzle = smoothstep(0.0, 0.05, v);

  // mach diamonds: bright beads inside the core
  float dia = 1.0 + uDiamonds * pow(max(1e-4, sin(v * 34.0 - uTime * 3.0 + uSeed * 6.0)), 6.0) * (1.0 - v);
  float heat = axis * (1.0 - v * 0.8) * (0.65 + 0.7 * nz) * dia;
  heat = clamp(heat, 0.0, 1.0);

  // layered colour: edge -> mid -> core (mix chain so luminance stays per-layer for selective bloom)
  vec3 col = uEdge;
  col = mix(col, uMid, smoothstep(0.18, 0.55, heat));
  col = mix(col, uCore, smoothstep(0.5, 0.85, heat));
  col = clamp(col, vec3(0.0), vec3(12.0));

  float alpha = tongue * nozzle * (0.35 + 0.65 * smoothstep(0.0, 0.5, heat + fres * 0.4)) * uIntensity;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

const RING_VERT = /* glsl */ `
varying float vR;
void main() {
  vR = clamp((length(position.xy) - 0.8) / 0.2, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RING_FRAG = /* glsl */ `
uniform float uProgress;
uniform float uAlpha;
uniform vec3 uColor;
varying float vR;
void main() {
  float r = clamp(vR, 0.0, 1.0);
  float p = clamp(uProgress, 0.0, 1.0);
  if (p >= 0.999 || r <= 0.001) discard;
  float lead = pow(max(r, 1e-4), 2.5);
  float soft = 1.0 - smoothstep(0.85, 1.0, r);
  float fade = pow(max(1.0 - p, 1e-4), 1.6);
  gl_FragColor = vec4(clamp(uColor, vec3(0.0), vec3(12.0)), clamp(lead * soft * fade * uAlpha, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

const GLOW_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GLOW_FRAG = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r >= 0.999) discard;
  float fall = pow(max(1.0 - r, 1e-4), 2.2);
  float nearCar = 0.55 + 0.45 * smoothstep(-1.0, 1.0, p.y);
  float flick = 0.92 + 0.08 * sin(uTime * 41.0) * sin(uTime * 23.0 + 1.3);
  gl_FragColor = vec4(clamp(uColor, vec3(0.0), vec3(12.0)), clamp(fall * nearCar * flick * uIntensity, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

const SPARK_VERT = /* glsl */ `
attribute vec2 aSpark;   // x = world size, y = age01 (>=1 means dead)
attribute vec3 aColor;
uniform float uViewportH;
uniform float uMinPx;
uniform float uMaxPx;
varying vec3 vCol;
varying float vLife;
void main() {
  vLife = aSpark.y;
  vCol = aColor;
  if (aSpark.y >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float s = aSpark.x * (1.0 - aSpark.y * 0.55);
  float px = s * projectionMatrix[1][1] * uViewportH * 0.5 / max(-mv.z, 1e-6);
  gl_PointSize = clamp(px, uMinPx, uMaxPx);
  gl_Position = projectionMatrix * mv;
}
`;

const SPARK_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vLife;
void main() {
  if (vLife >= 0.999) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.15, 1.0, d)) * pow(max(1.0 - clamp(vLife, 0.0, 1.0), 1e-4), 0.8);
  if (a < 0.01) discard;
  // spark starts hot (colour boosted) and cools to its base colour
  vec3 c = clamp(vCol * (1.0 + 0.8 * (1.0 - smoothstep(0.0, 0.35, vLife))), vec3(0.0), vec3(12.0));
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------------------------------------ */
/* Internal types                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

type FlameMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

interface FlameUnit {
  mesh: FlameMesh;
  uIntensity: THREE.IUniform<number>;
  phase: number;
}

interface BackfireUnit {
  mesh: FlameMesh;
  uIntensity: THREE.IUniform<number>;
  uMid: THREE.IUniform<THREE.Color>;
  age: number;
  active: boolean;
  lenMul: number;
  popTime: Float32Array;
  popPower: Float32Array;
}

interface RingUnit {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  uProgress: THREE.IUniform<number>;
  uAlpha: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
  age: number;
  life: number;
  maxRadius: number;
  active: boolean;
}

interface CurrentStyle {
  length: number;
  radius: number;
  noiseSpeed: number;
  turbulence: number;
  diamonds: number;
  wobble: number;
  sparkRate: number;
  shockwave: number;
  glow: number;
}

interface QualityProfile {
  radial: number;
  rings: number;
  octaves: number;
  sparks: number;
}

const QUALITY: Record<NitroQuality, QualityProfile> = {
  low: { radial: 10, rings: 8, octaves: 1, sparks: 32 },
  medium: { radial: 14, rings: 10, octaves: 2, sparks: 64 },
  high: { radial: 20, rings: 14, octaves: 3, sparks: 96 },
};

const RING_POOL = 3;
const POPS = 3;
const SPARK_KIND_TIER = 0;
const SPARK_KIND_ORANGE = 1;
const SPARK_KIND_BLUE = 2;

/* ------------------------------------------------------------------------------------------------ */
/* Small pure helpers                                                                               */
/* ------------------------------------------------------------------------------------------------ */

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function luma(c: THREE.Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Sets `out` to `hex` (sRGB -> linear) rescaled so its luminance equals `targetLuma` (HDR allowed). */
function setHdrColor(out: THREE.Color, hex: number, targetLuma: number): THREE.Color {
  out.setHex(hex);
  const l = Math.max(luma(out), 1e-3);
  return out.multiplyScalar(targetLuma / l);
}

/** Unit flame cone along +Z: uv.x = around, uv.y = 0 (nozzle) .. 1 (tip). Sleek tapered jet plume. */
function flameProfile(v: number): number {
  const c = v < 0 ? 0 : v > 1 ? 1 : v;
  const nozzle = 0.72 + 0.28 * Math.sin(Math.min(c / 0.14, 1) * Math.PI * 0.5);
  const taper = Math.pow(Math.max(1 - c, 0), 1.08);
  return nozzle * taper;
}

function buildFlameGeometry(radial: number, rings: number): THREE.BufferGeometry {
  const cols = radial + 1;
  const rows = rings + 1;
  const pos = new Float32Array(cols * rows * 3);
  const nor = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const eps = 0.01;
  let k = 0;
  let t = 0;
  for (let j = 0; j < rows; j++) {
    const v = j / rings;
    const r = flameProfile(v);
    const dr = (flameProfile(v + eps) - flameProfile(v - eps)) / (2 * eps);
    for (let i = 0; i < cols; i++) {
      const u = i / radial;
      const a = u * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos[k] = c * r;
      pos[k + 1] = s * r;
      pos[k + 2] = v;
      const inv = 1 / Math.sqrt(1 + dr * dr);
      nor[k] = c * inv;
      nor[k + 1] = s * inv;
      nor[k + 2] = -dr * inv;
      uvs[t++] = u;
      uvs[t++] = v;
      k += 3;
    }
  }
  const idx = new Uint16Array(radial * rings * 6);
  let q = 0;
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < radial; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx[q++] = a;
      idx[q++] = c;
      idx[q++] = b;
      idx[q++] = b;
      idx[q++] = c;
      idx[q++] = d;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  // Unit-space bounds; meshes are scaled by (R, R, L). Keep a generous sphere so culling is conservative.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.5), 1.2);
  return g;
}

let _sharedNozzleCoronaTex: THREE.CanvasTexture | null = null;
function getSharedNozzleCoronaTexture(): THREE.CanvasTexture {
  if (_sharedNozzleCoronaTex) return _sharedNozzleCoronaTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.88)');
    grad.addColorStop(0.58, 'rgba(255,255,255,0.34)');
    grad.addColorStop(0.84, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  _sharedNozzleCoronaTex = new THREE.CanvasTexture(canvas);
  _sharedNozzleCoronaTex.colorSpace = THREE.SRGBColorSpace;
  return _sharedNozzleCoronaTex;
}

/* ------------------------------------------------------------------------------------------------ */
/* NitroBoostVFX                                                                                    */
/* ------------------------------------------------------------------------------------------------ */

export class NitroBoostVFX {
  /** Group parented to carRoot (flames, backfire, rings, ground glow). */
  public readonly root: THREE.Group;
  /** World-space spark points (parented to options.scene). */
  public readonly sparkPoints: THREE.Points;

  private readonly scene: THREE.Object3D;
  private readonly carRoot: THREE.Object3D;
  private readonly carLen: number;
  private readonly worldScale: number;
  private readonly bloomThreshold: number;
  private readonly inheritVel: boolean;
  private readonly disableShockwave: boolean;
  private readonly styles: NitroTierTable;

  // sockets (carRoot-local)
  private readonly socketPos: THREE.Vector3[] = [];
  private readonly socketDir: THREE.Vector3[] = [];
  private readonly socketRad: number[] = [];
  private readonly socketLen: number[] = [];
  private readonly socketCount: number;

  // shared uniforms
  private readonly uTime: THREE.IUniform<number> = { value: 0 };
  private readonly uCore: THREE.IUniform<THREE.Color> = { value: new THREE.Color() };
  private readonly uMid: THREE.IUniform<THREE.Color> = { value: new THREE.Color() };
  private readonly uEdge: THREE.IUniform<THREE.Color> = { value: new THREE.Color() };
  private readonly uNoiseSpeed: THREE.IUniform<number> = { value: 4 };
  private readonly uTurb: THREE.IUniform<number> = { value: 0.8 };
  private readonly uDiamonds: THREE.IUniform<number> = { value: 0.5 };
  private readonly uWobble: THREE.IUniform<number> = { value: 0.1 };
  private readonly uViewportH: THREE.IUniform<number> = { value: 720 };

  // targets for colour lerp
  private readonly tCore = new THREE.Color();
  private readonly tMid = new THREE.Color();
  private readonly tEdge = new THREE.Color();

  // geometry / materials
  private readonly flameGeo: THREE.BufferGeometry;
  private readonly ringGeo: THREE.BufferGeometry;
  private readonly glowGeo: THREE.BufferGeometry;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkMat: THREE.ShaderMaterial;
  private readonly glowMat: THREE.ShaderMaterial;
  private readonly glowMesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly uGlowIntensity: THREE.IUniform<number>;
  private readonly nozzleCoronaMat: THREE.SpriteMaterial;
  private readonly nozzleCoronas: THREE.Sprite[] = [];

  private readonly flames: FlameUnit[] = [];
  private readonly backfires: BackfireUnit[] = [];
  private readonly rings: RingUnit[] = [];

  // rings / glow placement
  private readonly ringPos = new THREE.Vector3();
  private readonly ringQuat = new THREE.Quaternion();

  // sparks (struct-of-arrays pool)
  private readonly sparkMax: number;
  private readonly sPos: Float32Array;
  private readonly sVel: Float32Array;
  private readonly sCol: Float32Array;
  private readonly sMeta: Float32Array; // x=size, y=age01
  private readonly sAge: Float32Array;
  private readonly sLife: Float32Array;
  private readonly sAlive: Uint8Array;
  private sparkCursor = 0;
  private sparkAlive = 0;
  private sparkDirty = false;
  private sparkAcc = 0;
  private sparkRR = 0;
  private readonly sparkGravity: number;

  // scratch (no per-frame allocation)
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpD = new THREE.Vector3();
  private readonly tmpT = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpE = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();
  private readonly carVel = new THREE.Vector3();
  private readonly prevCarPos = new THREE.Vector3();
  private hasPrevPos = false;

  // state
  private tier: NitroTier;
  private active = false;
  private level = 0;
  private intensity = 1;
  private kick = 0;
  private shiftGlow = 0;
  private time = 0;
  private disposed = false;
  private readonly cur: CurrentStyle;

  constructor(opts: NitroBoostVFXOptions) {
    if (!(opts.carLen > 0)) throw new Error('NitroBoostVFX: carLen must be > 0 (world units).');
    if (opts.sockets.length === 0) throw new Error('NitroBoostVFX: at least one exhaust socket is required.');

    this.scene = opts.scene;
    this.carRoot = opts.carRoot;
    this.carLen = opts.carLen;
    this.worldScale = opts.worldScale ?? WORLD_UNITS_PER_METER;
    this.bloomThreshold = opts.bloomThreshold ?? DEFAULT_BLOOM_THRESHOLD;
    this.inheritVel = opts.inheritCarVelocity ?? true;
    this.disableShockwave = opts.disableShockwave ?? false;
    this.tier = opts.initialTier ?? 'blue_standard';
    this.socketCount = opts.sockets.length;
    this.uViewportH.value = opts.viewportHeightPx ?? 720;

    // merge style overrides into a private copy
    const styles = {} as NitroTierTable;
    for (let i = 0; i < NITRO_TIER_ORDER.length; i++) {
      const t = NITRO_TIER_ORDER[i];
      styles[t] = Object.assign({}, NITRO_TIER_STYLES[t], opts.tierOverrides?.[t]);
    }
    this.styles = styles;

    const q = QUALITY[opts.quality ?? 'medium'];
    const carLen = this.carLen;
    const rear = (opts.rearDirection ?? new THREE.Vector3(0, 0, -1)).clone().normalize();

    // ---- sockets
    const centroid = new THREE.Vector3();
    for (let i = 0; i < opts.sockets.length; i++) {
      const s = opts.sockets[i];
      this.socketPos.push(s.position.clone());
      this.socketDir.push((s.direction ?? rear).clone().normalize());
      this.socketRad.push(s.radiusScale ?? 1);
      this.socketLen.push(s.lengthScale ?? 1);
      centroid.add(s.position);
    }
    centroid.multiplyScalar(1 / opts.sockets.length);

    // ---- initial style
    const st = this.styles[this.tier];
    this.cur = {
      length: st.flameLength,
      radius: st.flameRadius,
      noiseSpeed: st.noiseSpeed,
      turbulence: st.turbulence,
      diamonds: st.diamonds,
      wobble: st.wobble,
      sparkRate: st.sparkRate,
      shockwave: st.shockwave,
      glow: st.glow,
    };
    this.computeTierColors(this.tier);
    this.uCore.value.copy(this.tCore);
    this.uMid.value.copy(this.tMid);
    this.uEdge.value.copy(this.tEdge);

    // ---- geometry
    this.flameGeo = buildFlameGeometry(q.radial, q.rings);
    this.ringGeo = new THREE.RingGeometry(0.8, 1, 40, 1);
    this.glowGeo = new THREE.PlaneGeometry(1, 1);
    this.glowGeo.rotateX(-Math.PI / 2);

    this.root = new THREE.Group();
    this.root.name = 'NitroBoostVFX';
    this.carRoot.add(this.root);

    const zAxis = new THREE.Vector3(0, 0, 1);
    const defines = { NOISE_OCTAVES: q.octaves };
    const thr = this.bloomThreshold;

    // ---- flames + backfires (one pair per exhaust)
    const bfCore = setHdrColor(new THREE.Color(), 0xd6e6ff, thr * 1.8);
    const bfMid = setHdrColor(new THREE.Color(), 0xff8a2a, thr * 1.2);
    const bfEdge = setHdrColor(new THREE.Color(), 0xff3a00, thr * 0.8);

    for (let i = 0; i < this.socketCount; i++) {
      const seed = (i * 0.37 + 0.13) % 1;
      const quat = new THREE.Quaternion().setFromUnitVectors(zAxis, this.socketDir[i]);

      // main jet
      const uIntensity: THREE.IUniform<number> = { value: 0 };
      const mat = new THREE.ShaderMaterial({
        defines,
        uniforms: {
          uTime: this.uTime,
          uCore: this.uCore,
          uMid: this.uMid,
          uEdge: this.uEdge,
          uNoiseSpeed: this.uNoiseSpeed,
          uTurb: this.uTurb,
          uDiamonds: this.uDiamonds,
          uWobble: this.uWobble,
          uIntensity,
          uSeed: { value: seed },
        },
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      });
      const mesh: FlameMesh = new THREE.Mesh(this.flameGeo, mat);
      mesh.name = 'nitro_flame_' + i;
      mesh.position.copy(this.socketPos[i]);
      mesh.quaternion.copy(quat);
      mesh.renderOrder = 10;
      mesh.visible = false;
      this.root.add(mesh);
      this.flames.push({ mesh, uIntensity, phase: seed * 6.2831 });

      // coaxial bright white-hot inner spear (reuses flameGeo, zero extra geometry allocation)
      const coreMesh: FlameMesh = new THREE.Mesh(this.flameGeo, mat);
      coreMesh.name = 'nitro_flame_core_' + i;
      coreMesh.position.copy(this.socketPos[i]);
      coreMesh.quaternion.copy(quat);
      coreMesh.renderOrder = 11;
      coreMesh.visible = false;
      this.root.add(coreMesh);
      this.flames.push({ mesh: coreMesh, uIntensity, phase: (seed + 0.25) * 6.2831 });

      // backfire flame (own colours: blue-white core, orange body)
      const bIntensity: THREE.IUniform<number> = { value: 0 };
      const bMid: THREE.IUniform<THREE.Color> = { value: bfMid.clone() };
      const bmat = new THREE.ShaderMaterial({
        defines,
        uniforms: {
          uTime: this.uTime,
          uCore: { value: bfCore.clone() },
          uMid: bMid,
          uEdge: { value: bfEdge.clone() },
          uNoiseSpeed: { value: 9 },
          uTurb: { value: 1.15 },
          uDiamonds: { value: 0 },
          uWobble: { value: 0.32 },
          uIntensity: bIntensity,
          uSeed: { value: (seed + 0.5) % 1 },
        },
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      });
      const bmesh: FlameMesh = new THREE.Mesh(this.flameGeo, bmat);
      bmesh.name = 'nitro_backfire_' + i;
      bmesh.position.copy(this.socketPos[i]);
      bmesh.quaternion.copy(quat);
      bmesh.renderOrder = 11;
      bmesh.visible = false;
      this.root.add(bmesh);
      this.backfires.push({
        mesh: bmesh,
        uIntensity: bIntensity,
        uMid: bMid,
        age: 0,
        active: false,
        lenMul: 1,
        popTime: new Float32Array(POPS),
        popPower: new Float32Array(POPS),
      });
    }

    // ---- nozzle ignition coronas (soft radial heat flare fusing flames into tailpipe mouths)
    this.nozzleCoronaMat = new THREE.SpriteMaterial({
      map: getSharedNozzleCoronaTexture(),
      color: new THREE.Color(0xffffff),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      fog: false,
    });
    for (let i = 0; i < this.socketCount; i++) {
      const corona = new THREE.Sprite(this.nozzleCoronaMat);
      corona.name = 'nitro_nozzle_corona_' + i;
      corona.position.copy(this.socketPos[i]);
      corona.renderOrder = 12;
      corona.visible = false;
      this.root.add(corona);
      this.nozzleCoronas.push(corona);
    }

    // ---- shockwave placement: crisp small pulse cleanly behind the exhaust tips (never clips license plate!)
    this.ringPos.copy(centroid).addScaledVector(rear, carLen * 0.14);
    this.ringQuat.setFromUnitVectors(zAxis, rear);
    for (let i = 0; i < RING_POOL; i++) {
      const uProgress: THREE.IUniform<number> = { value: 1 };
      const uAlpha: THREE.IUniform<number> = { value: 1 };
      const uColor: THREE.IUniform<THREE.Color> = { value: new THREE.Color() };
      const rmat = new THREE.ShaderMaterial({
        uniforms: { uProgress, uAlpha, uColor },
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      });
      const rmesh = new THREE.Mesh(this.ringGeo, rmat);
      rmesh.name = 'nitro_shockwave_' + i;
      rmesh.position.copy(this.ringPos);
      rmesh.quaternion.copy(this.ringQuat);
      rmesh.renderOrder = 12;
      rmesh.visible = false;
      rmesh.frustumCulled = false;
      this.root.add(rmesh);
      this.rings.push({ mesh: rmesh, uProgress, uAlpha, uColor, age: 0, life: 0.34, maxRadius: carLen * 0.24, active: false });
    }

    // ---- ground glow pool under the rear bumper (Y = +0.004 * carLen)
    const groundY = opts.groundY ?? 0.004 * carLen;
    this.uGlowIntensity = { value: 0 };
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime, uIntensity: this.uGlowIntensity, uColor: { value: new THREE.Color() } },
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.glowMesh = new THREE.Mesh(this.glowGeo, this.glowMat);
    this.glowMesh.name = 'nitro_ground_glow';
    this.glowMesh.renderOrder = 5;
    this.glowMesh.frustumCulled = false;
    this.glowMesh.visible = false;
    const bumper = opts.bumperPosition ?? centroid;
    // local +Z of the plane points away from the car (rear axis)
    this.glowMesh.position.set(bumper.x, groundY, bumper.z).addScaledVector(rear, carLen * 0.1);
    this.glowMesh.position.y = groundY;
    this.glowMesh.rotation.y = Math.atan2(rear.x, rear.z);
    this.glowMesh.scale.set(carLen * 0.55, 1, carLen * 0.7);
    this.root.add(this.glowMesh);

    // ---- sparks (world space, pooled)
    const n = Math.max(8, Math.floor(opts.maxSparks ?? q.sparks));
    this.sparkMax = n;
    this.sPos = new Float32Array(n * 3);
    this.sVel = new Float32Array(n * 3);
    this.sCol = new Float32Array(n * 3);
    this.sMeta = new Float32Array(n * 2);
    this.sAge = new Float32Array(n);
    this.sLife = new Float32Array(n);
    this.sAlive = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.sMeta[i * 2 + 1] = 1;
    this.sparkGeo = new THREE.BufferGeometry();
    const aPos = new THREE.BufferAttribute(this.sPos, 3).setUsage(THREE.DynamicDrawUsage);
    const aCol = new THREE.BufferAttribute(this.sCol, 3).setUsage(THREE.DynamicDrawUsage);
    const aMeta = new THREE.BufferAttribute(this.sMeta, 2).setUsage(THREE.DynamicDrawUsage);
    this.sparkGeo.setAttribute('position', aPos);
    this.sparkGeo.setAttribute('aColor', aCol);
    this.sparkGeo.setAttribute('aSpark', aMeta);
    this.sparkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.sparkMat = new THREE.ShaderMaterial({
      uniforms: {
        uViewportH: this.uViewportH,
        uMinPx: { value: 1.6 },
        uMaxPx: { value: 22 },
      },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.name = 'nitro_sparks';
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 13;
    this.scene.add(this.sparkPoints);

    // physical gravity in world units (m/s^2 * worldScale), slightly exaggerated for readability
    this.sparkGravity = 9.81 * this.worldScale * 2.0;
  }

  /* ------------------------------------------------------------------------------------------ */
  /* Public API                                                                                   */
  /* ------------------------------------------------------------------------------------------ */

  /** Current tier. */
  getTier(): NitroTier {
    return this.tier;
  }

  /** True while nitro is switched on. */
  isActive(): boolean {
    return this.active;
  }

  /** Smoothed 0..1 flame level (useful for camera FOV kick / audio). */
  getLevel(): number {
    return this.level;
  }

  /**
   * Switches colour mode. Colours / shape blend smoothly. If nitro is running and the tier changes,
   * a shockwave + ignition kick fires (tier-up feel). Pass `instant` to snap (e.g. garage preview).
   */
  setTier(tier: NitroTier, instant = false): void {
    if (this.disposed) return;
    const changed = tier !== this.tier;
    this.tier = tier;
    this.computeTierColors(tier);
    if (instant) {
      const s = this.styles[tier];
      this.cur.length = s.flameLength;
      this.cur.radius = s.flameRadius;
      this.cur.noiseSpeed = s.noiseSpeed;
      this.cur.turbulence = s.turbulence;
      this.cur.diamonds = s.diamonds;
      this.cur.wobble = s.wobble;
      this.cur.sparkRate = s.sparkRate;
      this.cur.shockwave = s.shockwave;
      this.cur.glow = s.glow;
      this.uCore.value.copy(this.tCore);
      this.uMid.value.copy(this.tMid);
      this.uEdge.value.copy(this.tEdge);
    } else if (changed && this.active) {
      this.kick = Math.max(this.kick, 0.7);
      if (!this.disableShockwave) this.spawnShockwave(0.8);
    }
  }

  /** Overall strength multiplier 0..1 (e.g. partial boost). */
  setIntensity(value: number): void {
    this.intensity = clamp01(value);
  }

  /** Turns nitro on/off. The rising edge fires the activation shockwave + ground-glow flash. */
  setActive(on: boolean): void {
    if (this.disposed || on === this.active) return;
    this.active = on;
    if (on) {
      this.kick = 1;
      if (!this.disableShockwave) this.spawnShockwave(1);
    }
  }

  /** Immediately ignites or extinguishes nitro on frame 1 (ideal for crisp Garage color previews). */
  setInstantActive(on: boolean): void {
    if (this.disposed) return;
    this.active = on;
    this.level = on ? this.intensity : 0;
    this.kick = on ? 0.45 : 0;
    if (!on) {
      this.stopImmediate();
      return;
    }
    this.updateFlames(0.35);
    this.updateGlow();
  }

  /** Immediately kills all visible flames, backfires, rings, glow, and sparks (zero fade linger). */
  stopImmediate(): void {
    if (this.disposed) return;
    this.active = false;
    this.level = 0;
    this.kick = 0;
    this.shiftGlow = 0;
    this.sparkAcc = 0;
    for (let i = 0; i < this.flames.length; i++) {
      this.flames[i].mesh.visible = false;
      this.flames[i].uIntensity.value = 0;
    }
    for (let i = 0; i < this.backfires.length; i++) {
      this.backfires[i].active = false;
      this.backfires[i].mesh.visible = false;
      this.backfires[i].uIntensity.value = 0;
    }
    for (let i = 0; i < this.nozzleCoronas.length; i++) {
      this.nozzleCoronas[i].visible = false;
    }
    this.nozzleCoronaMat.opacity = 0;
    for (let i = 0; i < this.rings.length; i++) {
      this.rings[i].active = false;
      this.rings[i].mesh.visible = false;
      this.rings[i].uProgress.value = 1;
    }
    this.glowMesh.visible = false;
    this.uGlowIntensity.value = 0;
    for (let i = 0; i < this.sparkMax; i++) {
      this.sAlive[i] = 0;
      this.sMeta[i * 2 + 1] = 1;
    }
    this.sparkAlive = 0;
    this.sparkDirty = false;
    (this.sparkGeo.getAttribute('aSpark') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Fires only the expanding ring burst (e.g. perfect-start or pickup). */
  triggerShockwave(strength = 1): void {
    if (this.disposed || this.disableShockwave) return;
    this.kick = Math.max(this.kick, 0.6 * strength);
    this.spawnShockwave(strength);
  }

  /**
   * Gear-shift backfire / decel pop. Upshift = one sharp bang + echo; downshift = 3-pop crackle.
   * Works with or without nitro running. Zero allocation.
   */
  triggerShiftFlame(direction: ShiftDirection = 'up', intensity = 1): void {
    if (this.disposed) return;
    const k = Math.min(Math.max(intensity, 0), 2);
    if (k <= 0) return;
    const up = direction === 'up';
    for (let i = 0; i < this.backfires.length; i++) {
      const b = this.backfires[i];
      const stagger = Math.random() * 0.03;
      b.age = 0;
      b.active = true;
      b.lenMul = 0.8 + Math.random() * 0.5;
      if (up) {
        b.popTime[0] = stagger;
        b.popPower[0] = k;
        b.popTime[1] = stagger + 0.05 + Math.random() * 0.025;
        b.popPower[1] = 0.5 * k;
        b.popTime[2] = 0;
        b.popPower[2] = 0;
      } else {
        b.popTime[0] = stagger;
        b.popPower[0] = 0.7 * k;
        b.popTime[1] = stagger + 0.06 + Math.random() * 0.04;
        b.popPower[1] = 0.95 * k;
        b.popTime[2] = b.popTime[1] + 0.07 + Math.random() * 0.05;
        b.popPower[2] = 0.6 * k;
      }
      // orange-blue crackle: blend the body colour toward blue on some pops
      const blue = up ? Math.random() * 0.25 : Math.random() * 0.7;
      setHdrColor(this.tmpC, 0xff8a2a, this.bloomThreshold * 1.2);
      b.uMid.value.copy(this.tmpC);
      setHdrColor(this.tmpC, 0x3a7bff, this.bloomThreshold * 1.2);
      b.uMid.value.lerp(this.tmpC, blue);
    }
    this.shiftGlow = Math.max(this.shiftGlow, 0.55 * k);

    const count = Math.round((up ? 9 : 13) * k);
    for (let n = 0; n < count; n++) {
      const kind = Math.random() < 0.7 ? SPARK_KIND_ORANGE : SPARK_KIND_BLUE;
      this.emitSpark(n % this.socketCount, 7 + Math.random() * 10, 0.45, 0.6 + Math.random() * 0.8, kind, 0.2, 0.55);
    }
  }

  /** Call on resize with the drawing-buffer height in pixels (renderer height * pixelRatio). */
  setViewportHeight(px: number): void {
    this.uViewportH.value = Math.max(1, px);
  }

  /**
   * Per-frame update. `dt` in seconds, `speedNorm` 0..1 (optional) lengthens the jet slightly with speed.
   */
  update(dt: number, speedNorm = 0): void {
    if (this.disposed) return;
    if (!(dt > 0)) return;
    if (dt > 0.05) dt = 0.05;

    this.time += dt;
    if (this.time > 1024) this.time -= 1024;
    this.uTime.value = this.time;

    // measure car world velocity (for spark inheritance)
    this.carRoot.updateWorldMatrix(true, false);
    const me = this.carRoot.matrixWorld.elements;
    this.tmpE.set(me[12], me[13], me[14]);
    if (this.hasPrevPos) {
      this.carVel.copy(this.tmpE).sub(this.prevCarPos).multiplyScalar(1 / dt);
      // reject teleports (> ~60 m/s * 4 in world units) to avoid spark spikes
      const maxV = 240 * this.worldScale;
      if (this.carVel.lengthSq() > maxV * maxV) this.carVel.set(0, 0, 0);
    }
    this.prevCarPos.copy(this.tmpE);
    this.hasPrevPos = true;

    // level (fast ignite, slightly slower cut-off)
    const target = this.active ? this.intensity : 0;
    const rate = target > this.level ? 14 : 7;
    this.level += (target - this.level) * (1 - Math.exp(-rate * dt));
    if (this.level < 0.002 && target === 0) this.level = 0;
    this.kick = this.kick > 0 ? Math.max(0, this.kick - dt * 3.2) : 0;
    this.shiftGlow = this.shiftGlow > 0 ? Math.max(0, this.shiftGlow - dt * 5) : 0;

    // blend tier style
    const s = this.styles[this.tier];
    const kk = 1 - Math.exp(-dt * 8);
    this.cur.length += (s.flameLength - this.cur.length) * kk;
    this.cur.radius += (s.flameRadius - this.cur.radius) * kk;
    this.cur.noiseSpeed += (s.noiseSpeed - this.cur.noiseSpeed) * kk;
    this.cur.turbulence += (s.turbulence - this.cur.turbulence) * kk;
    this.cur.diamonds += (s.diamonds - this.cur.diamonds) * kk;
    this.cur.wobble += (s.wobble - this.cur.wobble) * kk;
    this.cur.sparkRate += (s.sparkRate - this.cur.sparkRate) * kk;
    this.cur.shockwave += (s.shockwave - this.cur.shockwave) * kk;
    this.cur.glow += (s.glow - this.cur.glow) * kk;
    const ck = 1 - Math.exp(-dt * 10);
    this.uCore.value.lerp(this.tCore, ck);
    this.uMid.value.lerp(this.tMid, ck);
    this.uEdge.value.lerp(this.tEdge, ck);
    this.uNoiseSpeed.value = this.cur.noiseSpeed;
    this.uTurb.value = this.cur.turbulence;
    this.uDiamonds.value = this.cur.diamonds;
    this.uWobble.value = this.cur.wobble;

    this.updateFlames(speedNorm);
    this.updateBackfires(dt);
    this.updateRings(dt);
    this.updateGlow();
    this.updateSparks(dt);
  }

  /** Frees every GPU resource and removes all objects from the scene graph. Safe to call twice. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;

    this.root.removeFromParent();
    this.sparkPoints.removeFromParent();

    const disposedMats = new Set<THREE.Material>();
    for (let i = 0; i < this.flames.length; i++) {
      const m = this.flames[i].mesh.material;
      if (!disposedMats.has(m)) {
        disposedMats.add(m);
        m.dispose();
      }
    }
    for (let i = 0; i < this.backfires.length; i++) this.backfires[i].mesh.material.dispose();
    for (let i = 0; i < this.rings.length; i++) this.rings[i].mesh.material.dispose();
    this.glowMat.dispose();
    this.nozzleCoronaMat.dispose();
    this.sparkMat.dispose();

    this.flameGeo.dispose();
    this.ringGeo.dispose();
    this.glowGeo.dispose();
    this.sparkGeo.dispose();

    this.root.clear();
    this.flames.length = 0;
    this.nozzleCoronas.length = 0;
    this.backfires.length = 0;
    this.rings.length = 0;
  }

  /* ------------------------------------------------------------------------------------------ */
  /* Internals                                                                                    */
  /* ------------------------------------------------------------------------------------------ */

  private computeTierColors(tier: NitroTier): void {
    const s = this.styles[tier];
    const thr = this.bloomThreshold;
    setHdrColor(this.tCore, s.core, thr * s.coreHdr);
    setHdrColor(this.tMid, s.mid, thr * s.midHdr);
    setHdrColor(this.tEdge, s.edge, thr * s.edgeHdr);
  }

  private updateFlames(speedNorm: number): void {
    const carLen = this.carLen;
    const lvl = this.level;
    const lvlLen = lvl > 0 ? Math.pow(lvl, 0.7) : 0;
    const speedK = 0.9 + 0.2 * clamp01(speedNorm);
    const lenBase = carLen * this.cur.length * speedK * (1 + 0.32 * this.kick) * lvlLen;
    const radBase = carLen * this.cur.radius * (0.55 + 0.45 * lvl) * (1 + 0.25 * this.kick);
    const vis = lvl > 0.003;
    const intensity = Math.min(1, lvl * 1.15);
    const t = this.time;
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      const sockIdx = Math.min(this.socketCount - 1, i >> 1);
      const isCore = (i & 1) === 1;
      f.mesh.visible = vis;
      if (!vis) continue;
      const flick = 1 + 0.05 * Math.sin(t * 47 + f.phase) + 0.03 * Math.sin(t * 83 + f.phase * 1.7);
      const L = Math.max(lenBase * this.socketLen[sockIdx] * flick * (isCore ? 0.72 : 1.0), carLen * 1e-4);
      const R = radBase * this.socketRad[sockIdx] * (isCore ? 0.50 : 1.0);
      f.mesh.scale.set(R, R, L);
      f.uIntensity.value = intensity * (0.92 + 0.08 * flick);
    }
    if (this.nozzleCoronas.length > 0) {
      if (!vis) {
        for (let i = 0; i < this.nozzleCoronas.length; i++) this.nozzleCoronas[i].visible = false;
        this.nozzleCoronaMat.opacity = 0;
      } else {
        this.tmpC.copy(this.uMid.value).lerp(this.uCore.value, 0.55);
        const maxCh = Math.max(1.0, this.tmpC.r, this.tmpC.g, this.tmpC.b);
        this.nozzleCoronaMat.color.setRGB(this.tmpC.r / maxCh, this.tmpC.g / maxCh, this.tmpC.b / maxCh);
        this.nozzleCoronaMat.opacity = Math.min(0.95, 0.62 * intensity + 0.25 * this.kick);
        const flickC = 1 + 0.08 * Math.sin(t * 53);
        for (let i = 0; i < this.nozzleCoronas.length; i++) {
          const c = this.nozzleCoronas[i];
          const diam = radBase * this.socketRad[Math.min(this.socketCount - 1, i)] * 3.8 * flickC;
          c.visible = true;
          c.scale.set(diam, diam, 1);
        }
      }
    }
  }

  private updateBackfires(dt: number): void {
    const carLen = this.carLen;
    for (let i = 0; i < this.backfires.length; i++) {
      const b = this.backfires[i];
      if (!b.active) {
        b.mesh.visible = false;
        continue;
      }
      b.age += dt;
      let env = 0;
      let endT = 0;
      for (let k = 0; k < POPS; k++) {
        const p = b.popPower[k];
        if (p <= 0) continue;
        if (b.popTime[k] > endT) endT = b.popTime[k];
        const x = b.age - b.popTime[k];
        if (x < 0) continue;
        const attack = Math.min(x / 0.008, 1);
        const e = p * attack * Math.exp(-x * 24);
        if (e > env) env = e;
      }
      if (env < 0.01 && b.age > endT + 0.2) {
        b.active = false;
        b.mesh.visible = false;
        b.uIntensity.value = 0;
        continue;
      }
      if (env < 0.01) {
        b.mesh.visible = false;
        continue;
      }
      const e1 = Math.min(env, 1.4);
      const L = carLen * 0.22 * b.lenMul * (0.55 + 0.6 * e1) * this.socketLen[i];
      const R = carLen * 0.036 * (0.7 + 0.5 * e1) * this.socketRad[i];
      b.mesh.visible = true;
      b.mesh.scale.set(R, R, L);
      b.uIntensity.value = Math.min(1, e1);
    }
  }

  private updateRings(dt: number): void {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.age += dt;
      const p = r.age / r.life;
      if (p >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - p, 3);
      const rad = this.carLen * 0.1 + (r.maxRadius - this.carLen * 0.1) * e;
      r.mesh.scale.set(rad, rad, rad);
      r.uProgress.value = p;
    }
  }

  private updateGlow(): void {
    const g = this.level * this.cur.glow * 0.9 + this.kick * 0.25 + this.shiftGlow * 0.45;
    const vis = g > 0.004;
    this.glowMesh.visible = vis;
    if (!vis) return;
    // pool colour follows the live flame colour; luminance kept below the bloom threshold
    this.tmpC.copy(this.uMid.value).lerp(this.uEdge.value, 0.35);
    const l = luma(this.tmpC);
    if (l > 1e-4) this.tmpC.multiplyScalar((this.bloomThreshold * 0.78) / l);
    const gc = this.glowMat.uniforms.uColor.value as THREE.Color;
    gc.copy(this.tmpC);
    this.uGlowIntensity.value = Math.min(g, 1.2);
    const grow = 1 + 0.25 * this.kick;
    this.glowMesh.scale.set(this.carLen * 0.55 * grow, 1, this.carLen * 0.7 * grow);
  }

  private spawnShockwave(strength: number): void {
    if (this.disableShockwave) return;
    // pick a free ring, otherwise recycle the oldest
    let pick = this.rings[0];
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) {
        pick = r;
        break;
      }
      if (r.age > pick.age) pick = r;
    }
    pick.active = true;
    pick.age = 0;
    pick.life = 0.42 + 0.12 * strength;
    pick.maxRadius = this.carLen * (0.35 + 0.4 * this.cur.shockwave) * (0.75 + 0.25 * strength);
    pick.uAlpha.value = Math.min(1, 0.6 + 0.4 * strength);
    pick.uProgress.value = 0;
    this.tmpC.copy(this.uMid.value).lerp(this.uCore.value, 0.4);
    pick.uColor.value.copy(this.tmpC);
    pick.mesh.scale.setScalar(this.carLen * 0.1);
    pick.mesh.visible = true;

    // a short burst of sparks along with the ring
    const n = Math.round(6 * strength);
    for (let i = 0; i < n; i++) {
      this.emitSpark(i % this.socketCount, 5 + Math.random() * 9, 0.7, 0.6 + Math.random() * 0.7, SPARK_KIND_TIER, 0.2, 0.5);
    }
  }

  private updateSparks(dt: number): void {
    // sustained embers while boosting
    if (this.level > 0.2) {
      this.sparkAcc += this.cur.sparkRate * this.level * this.socketCount * dt;
      let guard = 6;
      while (this.sparkAcc >= 1 && guard-- > 0) {
        this.sparkAcc -= 1;
        this.sparkRR = (this.sparkRR + 1) % this.socketCount;
        const kind = Math.random() < 0.25 ? SPARK_KIND_ORANGE : SPARK_KIND_TIER;
        this.emitSpark(this.sparkRR, 3 + Math.random() * 6, 0.55, 0.45 + Math.random() * 0.5, kind, 0.25, 0.6);
      }
      if (this.sparkAcc > 2) this.sparkAcc = 2;
    } else {
      this.sparkAcc = 0;
    }

    if (this.sparkAlive === 0 && !this.sparkDirty) return;

    const drag = Math.exp(-dt * 2.2);
    const g = this.sparkGravity * dt;
    const P = this.sPos;
    const V = this.sVel;
    const M = this.sMeta;
    for (let i = 0; i < this.sparkMax; i++) {
      if (this.sAlive[i] === 0) continue;
      const age = this.sAge[i] + dt;
      this.sAge[i] = age;
      if (age >= this.sLife[i]) {
        this.sAlive[i] = 0;
        this.sparkAlive--;
        M[i * 2 + 1] = 1;
        continue;
      }
      const i3 = i * 3;
      V[i3] *= drag;
      V[i3 + 1] = V[i3 + 1] * drag - g;
      V[i3 + 2] *= drag;
      P[i3] += V[i3] * dt;
      P[i3 + 1] += V[i3 + 1] * dt;
      P[i3 + 2] += V[i3 + 2] * dt;
      M[i * 2 + 1] = age / this.sLife[i];
    }
    const geo = this.sparkGeo;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aSpark') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    this.sparkDirty = this.sparkAlive > 0;
  }

  /**
   * Emits one world-space spark from a socket. Speeds are given in metres/second and converted with
   * worldScale; size is a multiplier of carLen*0.005.
   */
  private emitSpark(
    socket: number,
    speedMps: number,
    spread: number,
    sizeMul: number,
    kind: number,
    lifeMin: number,
    lifeMax: number,
  ): void {
    const i = this.sparkCursor;
    this.sparkCursor = (i + 1) % this.sparkMax;
    if (this.sAlive[i] === 0) this.sparkAlive++;
    this.sAlive[i] = 1;
    this.sparkDirty = true;

    const m = this.carRoot.matrixWorld;
    // world position of the exhaust tip
    this.tmpV.copy(this.socketPos[socket]).applyMatrix4(m);
    // world direction + perpendicular basis
    this.tmpD.copy(this.socketDir[socket]).transformDirection(m);
    if (Math.abs(this.tmpD.y) < 0.9) this.tmpT.set(0, 1, 0);
    else this.tmpT.set(1, 0, 0);
    this.tmpT.cross(this.tmpD).normalize();
    this.tmpB.crossVectors(this.tmpD, this.tmpT);

    const ang = Math.random() * 6.2831853;
    const sp = Math.random() * Math.tan(spread);
    const cx = Math.cos(ang) * sp;
    const cy = Math.sin(ang) * sp;
    this.tmpD.addScaledVector(this.tmpT, cx).addScaledVector(this.tmpB, cy).normalize();

    const speed = speedMps * this.worldScale * (0.55 + Math.random() * 0.7);
    const i3 = i * 3;
    const inh = this.inheritVel ? 1 : 0;
    this.sPos[i3] = this.tmpV.x;
    this.sPos[i3 + 1] = this.tmpV.y;
    this.sPos[i3 + 2] = this.tmpV.z;
    this.sVel[i3] = this.tmpD.x * speed + this.carVel.x * inh;
    this.sVel[i3 + 1] = this.tmpD.y * speed + this.carVel.y * inh;
    this.sVel[i3 + 2] = this.tmpD.z * speed + this.carVel.z * inh;

    // spark colour (HDR so the hot start blooms)
    const thr = this.bloomThreshold;
    if (kind === SPARK_KIND_ORANGE) setHdrColor(this.tmpC, 0xff9a3a, thr * 1.25);
    else if (kind === SPARK_KIND_BLUE) setHdrColor(this.tmpC, 0x5b94ff, thr * 1.25);
    else this.tmpC.copy(this.uMid.value).multiplyScalar(1.3);
    this.sCol[i3] = this.tmpC.r;
    this.sCol[i3 + 1] = this.tmpC.g;
    this.sCol[i3 + 2] = this.tmpC.b;

    this.sAge[i] = 0;
    this.sLife[i] = lifeMin + Math.random() * (lifeMax - lifeMin);
    this.sMeta[i * 2] = this.carLen * 0.005 * sizeMul;
    this.sMeta[i * 2 + 1] = 0;
  }
}

/* ------------------------------------------------------------------------------------------------ */
/* Integration Notes                                                                                */
/* ------------------------------------------------------------------------------------------------ */
/*
 * 1. Create once per car (after the GLB is loaded and `carLen` is known, in WORLD UNITS):
 *
 *      const sockets = collectExhaustSockets(carRoot, carLen);   // or hand-authored NitroExhaustSocket[]
 *      const nitro = new NitroBoostVFX({
 *        scene, carRoot, carLen, sockets,
 *        rearDirection: new THREE.Vector3(0, 0, -1),   // local axis pointing out of the car's rear
 *        quality: 'medium',                            // 'low' for weak Android GPUs
 *        viewportHeightPx: renderer.domElement.height,
 *      });
 *
 *    `carRoot` must be unscaled with its origin on the road (so ground glow Y = 0.004 * carLen is right).
 *    If the GLB needs a scale, scale a child node (the model), not carRoot. `scene` must be an identity
 *    world root: sparks are simulated in world space so they stay behind the moving car.
 *
 * 2. Per frame (after moving the car, before render):  nitro.update(dt, speed / maxSpeed);
 *    On resize:  nitro.setViewportHeight(drawingBufferHeight);
 *
 * 3. Gameplay hooks:
 *      nitro.setTier('purple_overdrive');   // 'blue_standard' | 'purple_overdrive' | 'orange_combustion' | 'white_hot_max'
 *      nitro.setActive(true | false);       // rising edge = shockwave + ground-glow flash + ignition kick
 *      nitro.setIntensity(0..1);            // optional partial boost
 *      nitro.triggerShiftFlame('up'|'down', intensity);   // gearbox event; works with nitro off too
 *      nitro.triggerShockwave(1);           // optional manual ring (pickups, perfect start)
 *
 * 4. Selective bloom: the HDR core/mid exceed `bloomThreshold` (default 0.92) while the outer rim and the
 *    ground pool are held below it, so only the hot parts glow. Render into a HalfFloat target and run a
 *    half-resolution UnrealBloomPass-style pass with threshold >= 0.92. Without bloom the effect still
 *    reads well (everything is additive and toneMapped:false). Pass the same value as `bloomThreshold`.
 *
 * 5. Depth: the ground pool sits 0.004*carLen (~0.00008 units) above the road. It uses polygonOffset;
 *    keep camera near/far tight (e.g. near = 0.3*carLen, far a few world units) for a stable depth buffer.
 *
 * 6. Budget (medium): 2 exhausts => 2 flame + 2 backfire + <=3 ring + 1 glow + 1 points = <=9 small additive
 *    draw calls, zero per-frame allocations, one 64-spark dynamic buffer. Call dispose() when the car is
 *    unloaded or the race scene is torn down.
 */
