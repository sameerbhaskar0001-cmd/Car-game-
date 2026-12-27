/**
 * roadDecals.ts — Chase Master road decal toolkit (WebGL2 / Three.js / Capacitor-safe)
 *
 * Procedurally generates cached 512px PBR decal maps (baseColor, normal, roughness, alpha) for:
 *   Wear & storytelling : crack, patch, oil, grime, shoulderDust
 *   Race markings       : laneDashed, laneSolid, gridBox, finishLine, arrow, curb
 * and places them as chunked InstancedMeshes along any THREE.CatmullRomCurve3.
 *
 * Everything is drawn in METERS (canvas transform) and converted to world units with `worldScale`
 * (WORLD_UNITS_PER_METER = 0.003388 by default), so the same module works at any scale.
 * No external assets, no network, no WebGPU, no dependencies other than `three`.
 */
import * as THREE from 'three';

// ───────────────────────────────────────────────────────────────────────────────────────────
// Constants & public types
// ───────────────────────────────────────────────────────────────────────────────────────────

/** Chase Master world scale: a ~4.6 m supercar is ≈ 0.0156–0.022 world units long. */
export const WORLD_UNITS_PER_METER = 0.003388;
/** Every decal map is exactly 512 × 512 texels. */
export const DECAL_TEXTURE_SIZE = 512;
/** Default road width. */
export const DEFAULT_ROAD_WIDTH_METERS = 14;
/** Base road lift as a factor of worldScale: lift = ROAD_DECAL_LIFT * worldScale (≈ 6.8e-6 units). */
export const ROAD_DECAL_LIFT = 0.002;

export type RoadDecalKind =
  | 'crack'
  | 'patch'
  | 'oil'
  | 'grime'
  | 'shoulderDust'
  | 'laneDashed'
  | 'laneSolid'
  | 'gridBox'
  | 'finishLine'
  | 'arrow'
  | 'curb';

export const ROAD_DECAL_KINDS: readonly RoadDecalKind[] = [
  'shoulderDust',
  'grime',
  'oil',
  'patch',
  'crack',
  'laneDashed',
  'laneSolid',
  'curb',
  'gridBox',
  'arrow',
  'finishLine',
];

/** Physical footprint (meters) of one decal texture + draw layering. */
export interface RoadDecalFootprint {
  /** meters mapped to U (across the road) */
  readonly widthM: number;
  /** meters mapped to V (along the road, +V = driving direction) */
  readonly lengthM: number;
  /** texture is seamless across U */
  readonly tileU: boolean;
  /** texture is seamless along V */
  readonly tileV: boolean;
  /** 0 = lowest (dust) … 9 = topmost (finish line) */
  readonly layer: number;
}

export const ROAD_DECAL_FOOTPRINTS: Readonly<Record<RoadDecalKind, RoadDecalFootprint>> = {
  shoulderDust: { widthM: 2.6, lengthM: 4, tileU: false, tileV: true, layer: 0 },
  grime: { widthM: 2.2, lengthM: 6.5, tileU: false, tileV: false, layer: 1 },
  oil: { widthM: 2.6, lengthM: 2.6, tileU: false, tileV: false, layer: 2 },
  patch: { widthM: 3.4, lengthM: 5.2, tileU: false, tileV: false, layer: 3 },
  crack: { widthM: 3, lengthM: 3, tileU: false, tileV: false, layer: 4 },
  laneDashed: { widthM: 0.7, lengthM: 6, tileU: false, tileV: true, layer: 5 },
  laneSolid: { widthM: 0.7, lengthM: 4, tileU: false, tileV: true, layer: 5 },
  curb: { widthM: 1.4, lengthM: 3, tileU: false, tileV: true, layer: 6 },
  gridBox: { widthM: 3.2, lengthM: 6, tileU: false, tileV: false, layer: 7 },
  arrow: { widthM: 2, lengthM: 5, tileU: false, tileV: false, layer: 8 },
  finishLine: { widthM: 2.8, lengthM: 1.4, tileU: true, tileV: false, layer: 9 },
};

/** Raw generated pixels. Row 0 = bottom of the texture (v = 0), i.e. DataTexture orientation. */
export interface RoadDecalPixels {
  /** RGBA8, sRGB, alpha forced to 255 (coverage lives in `alpha`). */
  color: Uint8Array;
  /** RGBA8 tangent-space normal (OpenGL / +Y up). */
  normal: Uint8Array;
  /** RG8, roughness stored in G (R mirrors it). */
  roughness: Uint8Array;
  /** RG8, coverage stored in G (R mirrors it). */
  alpha: Uint8Array;
}

export interface RoadDecalTextureSet {
  readonly kind: RoadDecalKind;
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly alphaMap: THREE.DataTexture;
}

export type RoadDecalChannel = 'color' | 'normal' | 'roughness' | 'alpha' | 'composite';

export interface RoadDecalTextureConfig {
  /** Anisotropy for the generated textures (pass renderer.capabilities.getMaxAnisotropy(); capped at 8). Default 4. */
  anisotropy?: number;
  /** Drop CPU pixel copies after the first GPU upload (saves ≈10 MB / kind). Default true. */
  releaseCpuData?: boolean;
}

export interface PlaceRoadDecalsOptions {
  /** Deterministic scatter seed. Default 1337. */
  seed?: number;
  /** Which kinds to build. Default: all true. */
  enable?: Partial<Record<RoadDecalKind, boolean>>;
  /** Scattered decals per kilometer. */
  density?: Partial<Record<'crack' | 'patch' | 'oil' | 'grime', number>>;
  /** Number of lanes used for dashed dividers + arrows. Default 4. */
  laneCount?: number;
  /** Distance of the solid edge line from the road edge, meters. Default 0.45. */
  edgeLineInsetMeters?: number;
  /** Arc-length position of the start / finish line, meters. Default 60. */
  startLineMeters?: number;
  /** Starting grid rows behind the line (2 boxes per row). Default 6. */
  gridRows?: number;
  /** Distance between grid rows, meters. Default 8. */
  gridRowSpacingMeters?: number;
  /** Distance between direction arrows, meters. Default 140. */
  arrowSpacingMeters?: number;
  /** Corners tighter than this radius get a red/white apex curb on the inside. Default 140. */
  curbMaxRadiusMeters?: number;
  /** Instanced chunk length (frustum culling granularity), meters. Default 300. */
  chunkMeters?: number;
  /** Road up-vector. Default (0,1,0). */
  up?: THREE.Vector3;
  /**
   * Optional surface snapper. Receives the final decal centre (mutate it to move the decal onto your
   * terrain/road mesh) and the surface normal (mutate to tilt the decal). Called at load time only.
   */
  snap?: (position: THREE.Vector3, normal: THREE.Vector3) => void;
  /** Random per-instance brightness variation 0..0.5. Default 0.12. */
  tintVariation?: number;
  /** Normal-map strength multiplier. Default 1. */
  normalStrength?: number;
  /** Material envMapIntensity (matters for oil sheen). Default 1. */
  envMapIntensity?: number;
  /** Decals receive shadows. Default false (cheaper). */
  receiveShadow?: boolean;
  /** Keep cached textures alive after dispose() for fast re-placement. Default false. */
  keepTextureCache?: boolean;
}

export interface RoadDecalStats {
  trackLengthMeters: number;
  totalInstances: number;
  meshCount: number;
  instancesByKind: Record<RoadDecalKind, number>;
}

export interface RoadDecalSet {
  readonly group: THREE.Group;
  readonly meshes: readonly THREE.InstancedMesh[];
  readonly stats: RoadDecalStats;
  setKindVisible(kind: RoadDecalKind, visible: boolean): void;
  /** Removes from parent, disposes geometry/materials/instance buffers, releases (and frees) textures. Idempotent. */
  dispose(): void;
}

// ───────────────────────────────────────────────────────────────────────────────────────────
// Math / noise helpers
// ───────────────────────────────────────────────────────────────────────────────────────────

const N = DECAL_TEXTURE_SIZE;
const NN = N * N;
const TAU = Math.PI * 2;

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lattice(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Periodic value noise: x in [0,cx), y in [0,cy) wraps seamlessly. */
function valueNoise(x: number, y: number, cx: number, cy: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const xa = ((x0 % cx) + cx) % cx;
  const ya = ((y0 % cy) + cy) % cy;
  const xb = (xa + 1) % cx;
  const yb = (ya + 1) % cy;
  const a = lattice(xa, ya, seed);
  const b = lattice(xb, ya, seed);
  const c = lattice(xa, yb, seed);
  const d = lattice(xb, yb, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Seamless fbm field, evaluated on a res×res grid then bilinearly (wrapped) upsampled to 512². */
function buildNoiseField(res: number, cellsX: number, cellsY: number, octaves: number, seed: number): Float32Array {
  const grid = new Float32Array(res * res);
  for (let gy = 0; gy < res; gy++) {
    const v = (gy + 0.5) / res;
    for (let gx = 0; gx < res; gx++) {
      const u = (gx + 0.5) / res;
      let amp = 0.5;
      let sum = 0;
      let norm = 0;
      let cx = cellsX;
      let cy = cellsY;
      for (let o = 0; o < octaves; o++) {
        if (o > 0 && (cx > res / 2 || cy > res / 2)) break;
        sum += amp * valueNoise(u * cx, v * cy, cx, cy, seed + o * 31);
        norm += amp;
        amp *= 0.5;
        cx *= 2;
        cy *= 2;
      }
      grid[gy * res + gx] = clamp((sum / norm - 0.5) * 1.8 + 0.5, 0, 1);
    }
  }
  if (res === N) return grid;
  const out = new Float32Array(NN);
  const x0 = new Int32Array(N);
  const x1 = new Int32Array(N);
  const wx = new Float32Array(N);
  const scale = res / N;
  for (let i = 0; i < N; i++) {
    const f = (i + 0.5) * scale - 0.5;
    const fl = Math.floor(f);
    wx[i] = f - fl;
    x0[i] = ((fl % res) + res) % res;
    x1[i] = (x0[i] + 1) % res;
  }
  for (let y = 0; y < N; y++) {
    const f = (y + 0.5) * scale - 0.5;
    const fl = Math.floor(f);
    const wy = f - fl;
    const ya = (((fl % res) + res) % res) * res;
    const yb = ((((fl + 1) % res) + res) % res) * res;
    for (let x = 0; x < N; x++) {
      const a = grid[ya + x0[x]];
      const b = grid[ya + x1[x]];
      const c = grid[yb + x0[x]];
      const d = grid[yb + x1[x]];
      const top = a + (b - a) * wx[x];
      const bot = c + (d - c) * wx[x];
      out[y * N + x] = top + (bot - top) * wy;
    }
  }
  return out;
}

// ───────────────────────────────────────────────────────────────────────────────────────────
// Painting framework (all drawing is done in METERS, +y = driving direction)
// ───────────────────────────────────────────────────────────────────────────────────────────

type Ctx2D = CanvasRenderingContext2D;
type PathFn = (c: Ctx2D) => void;

interface Paint {
  col: Ctx2D;
  hgt: Ctx2D;
  rgh: Ctx2D;
  alp: Ctx2D;
  w: number;
  l: number;
  tileU: boolean;
  tileV: boolean;
  rnd: () => number;
}

interface Style {
  col?: string;
  ca?: number;
  a?: number;
  h?: number;
  ha?: number;
  r?: number;
  ra?: number;
}

const gray = (v: number): string => {
  const g = Math.round(clamp(v, 0, 255));
  return `rgb(${g},${g},${g})`;
};

function makeLayer(base: string, w: number, l: number): Ctx2D {
  const canvas = document.createElement('canvas');
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Ctx2D | null;
  if (!ctx) throw new Error('roadDecals: 2D canvas context unavailable');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, N, N);
  // meters → pixels, origin bottom-left, +y up
  ctx.setTransform(N / w, 0, 0, -N / l, 0, N);
  return ctx;
}

function drawLayer(P: Paint, ctx: Ctx2D, fill: string, alpha: number, path: PathFn, lineWidth: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  const xs = P.tileU ? [-P.w, 0, P.w] : [0];
  const ys = P.tileV ? [-P.l, 0, P.l] : [0];
  for (let i = 0; i < xs.length; i++) {
    for (let j = 0; j < ys.length; j++) {
      ctx.save();
      ctx.translate(xs[i], ys[j]);
      path(ctx);
      if (lineWidth > 0) {
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      } else {
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

/** Draw a path into every PBR layer. lineWidth > 0 strokes, otherwise fills. */
function ink(P: Paint, path: PathFn, st: Style, lineWidth = 0): void {
  if (st.col !== undefined) drawLayer(P, P.col, st.col, st.ca ?? 1, path, lineWidth);
  if (st.a !== undefined) drawLayer(P, P.alp, '#ffffff', st.a, path, lineWidth);
  if (st.h !== undefined) drawLayer(P, P.hgt, gray(st.h), st.ha ?? 1, path, lineWidth);
  if (st.r !== undefined) drawLayer(P, P.rgh, gray(st.r), st.ra ?? 1, path, lineWidth);
}

const rectPath =
  (x0: number, y0: number, x1: number, y1: number): PathFn =>
  (c) => {
    c.beginPath();
    c.rect(x0, y0, x1 - x0, y1 - y0);
  };

const polyPath =
  (pts: readonly number[]): PathFn =>
  (c) => {
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
  };

const linePath =
  (x0: number, y0: number, x1: number, y1: number): PathFn =>
  (c) => {
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
  };

const ellipsePath =
  (cx: number, cy: number, rx: number, ry: number, rot: number): PathFn =>
  (c) => {
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, rot, 0, TAU);
  };

// ───────────────────────────────────────────────────────────────────────────────────────────
// Painters
// ───────────────────────────────────────────────────────────────────────────────────────────

function paintCrack(P: Paint): void {
  const rnd = P.rnd;
  const margin = 0.14;
  const trunk = (x: number, y: number, ang: number, len: number, wd: number, depth: number): void => {
    let px = x;
    let py = y;
    let a = ang;
    let done = 0;
    while (done < len) {
      const seg = 0.06 + rnd() * 0.1;
      a += (rnd() - 0.5) * 0.75;
      const nx = px + Math.cos(a) * seg;
      const ny = py + Math.sin(a) * seg;
      if (nx < margin || nx > P.w - margin || ny < margin || ny > P.l - margin) break;
      const w = wd * (1 - (done / len) * 0.65);
      const p = linePath(px, py, nx, ny);
      ink(P, p, { col: '#1d1d1f', ca: 0.5, a: 0.32, h: 112, ha: 0.7, r: 235, ra: 0.6 }, w * 4.2);
      ink(P, p, { col: '#050506', a: 1, h: 6, r: 252 }, w);
      if (depth > 0 && rnd() < 0.14) {
        const side = rnd() < 0.5 ? -1 : 1;
        trunk(nx, ny, a + side * (0.5 + rnd() * 0.8), len * (0.3 + rnd() * 0.2), wd * 0.62, depth - 1);
      }
      px = nx;
      py = ny;
      done += seg;
    }
  };
  const cx = P.w * (0.4 + rnd() * 0.2);
  const cy = P.l * (0.4 + rnd() * 0.2);
  const a0 = rnd() * TAU;
  trunk(cx, cy, a0, 1.7, 0.03, 2);
  trunk(cx, cy, a0 + Math.PI, 1.5, 0.028, 2);
  // alligator-style hairlines near the centre
  for (let i = 0; i < 3; i++) {
    trunk(cx + (rnd() - 0.5) * 0.5, cy + (rnd() - 0.5) * 0.5, rnd() * TAU, 0.5, 0.014, 1);
  }
}

function paintPatch(P: Paint): void {
  const rnd = P.rnd;
  const m = 0.24;
  const pts: number[] = [];
  const edge = (xa: number, ya: number, xb: number, yb: number): void => {
    const len = Math.hypot(xb - xa, yb - ya);
    const steps = Math.max(2, Math.round(len / 0.35));
    const nx = -(yb - ya) / len;
    const ny = (xb - xa) / len;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const j = (rnd() - 0.5) * 0.07;
      pts.push(xa + (xb - xa) * t + nx * j, ya + (yb - ya) * t + ny * j);
    }
  };
  const x0 = m;
  const x1 = P.w - m;
  const y0 = m;
  const y1 = P.l - m;
  const c = 0.16; // chamfered corners
  edge(x0 + c, y0, x1 - c, y0);
  edge(x1 - c, y0, x1, y0 + c);
  edge(x1, y0 + c, x1, y1 - c);
  edge(x1, y1 - c, x1 - c, y1);
  edge(x1 - c, y1, x0 + c, y1);
  edge(x0 + c, y1, x0, y1 - c);
  edge(x0, y1 - c, x0, y0 + c);
  edge(x0, y0 + c, x0 + c, y0);
  const body = polyPath(pts);
  ink(P, body, { col: '#1a1a1c', a: 0.94, h: 142, r: 218 });
  // sealed seam: glossy black bitumen band
  ink(P, body, { col: '#08080a', a: 0.96, h: 175, r: 70 }, 0.13);
  // cut-line inside the seam
  ink(P, body, { col: '#0e0e10', ca: 0.7, a: 0.35, h: 95, r: 200 }, 0.025);
  // a few sealed transverse hairlines in the new asphalt
  for (let i = 0; i < 3; i++) {
    const y = m + 0.6 + rnd() * (P.l - 2 * m - 1.2);
    const xa = m + 0.2 + rnd() * 0.6;
    ink(P, linePath(xa, y, xa + 0.6 + rnd() * 1.4, y + (rnd() - 0.5) * 0.3), { col: '#070708', a: 0.55, h: 80, r: 120 }, 0.02);
  }
}

function paintOil(P: Paint): void {
  const rnd = P.rnd;
  const cx = P.w / 2;
  const cy = P.l / 2;
  const amps = [0, 0, 0.16, 0.1, 0.07, 0.05];
  const ph = amps.map(() => rnd() * TAU);
  const radius = (th: number, drift: number): number => {
    let r = 1;
    for (let k = 2; k <= 5; k++) r += amps[k] * Math.sin(k * th + ph[k] + drift);
    return r;
  };
  const blob =
    (R: number, drift: number): PathFn =>
    (c) => {
      c.beginPath();
      for (let i = 0; i <= 72; i++) {
        const th = (i / 72) * TAU;
        const r = R * radius(th, drift);
        const x = cx + Math.cos(th) * r;
        const y = cy + Math.sin(th) * r * 0.9;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
    };
  // iridescent rings: purple → teal → amber → green
  const palette = ['#06060a', '#1d1248', '#0a4a58', '#5a3510', '#34104a', '#0b4a30'];
  const layers = 16;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    ink(P, blob(0.92 * (1 - t * 0.8), t * 1.3), { col: palette[i % palette.length], ca: 0.5, a: 0.11, r: 20, ra: 0.3 });
  }
  for (let k = 0; k < 6; k++) {
    const th = rnd() * TAU;
    const d = 0.62 + rnd() * 0.22;
    const rr = 0.06 + rnd() * 0.12;
    ink(P, ellipsePath(cx + Math.cos(th) * d, cy + Math.sin(th) * d * 0.9, rr, rr * (0.6 + rnd() * 0.5), rnd() * TAU), {
      col: '#08080c',
      a: 0.55,
      r: 24,
    });
  }
}

function paintGrime(P: Paint): void {
  const rnd = P.rnd;
  const cxm = P.w * 0.55;
  // soft stain body (stacked low-alpha ellipses)
  for (let i = 0; i < 30; i++) {
    const cx = cxm + (rnd() - 0.5) * P.w * 0.5;
    const cy = P.l * (0.3 + rnd() * 0.45);
    const rx = 0.12 + rnd() * 0.3;
    const ry = 0.5 + rnd() * 1.3;
    const rot = (rnd() - 0.5) * 0.25;
    for (let j = 0; j < 5; j++) {
      const s = 1 - j * 0.17;
      ink(P, ellipsePath(cx, cy, rx * s, ry * s, rot), { col: '#15120e', ca: 0.5, a: 0.05, r: 155, ra: 0.25, h: 118, ha: 0.12 });
    }
  }
  // streaks left by flowing water
  for (let i = 0; i < 44; i++) {
    const x = P.w * (0.18 + rnd() * 0.72);
    const y0 = 0.5 + rnd() * P.l * 0.45;
    const len = 0.8 + rnd() * 3;
    ink(P, linePath(x, y0, x + (rnd() - 0.5) * 0.08, y0 + len), { col: '#0d0b08', a: 0.1 + rnd() * 0.22, r: 140, ra: 0.5 }, 0.012 + rnd() * 0.03);
  }
  // drain inlet slot + wet halo + sediment fan
  const sx = P.w * 0.78;
  const sy = P.l * 0.2;
  ink(P, ellipsePath(sx - 0.1, sy + 0.1, 0.55, 0.5, 0.2), { col: '#0c0b09', ca: 0.7, a: 0.35, r: 90, ra: 0.7 });
  ink(P, rectPath(sx - 0.07, sy - 0.45, sx + 0.07, sy + 0.45), { col: '#030303', a: 0.8, h: 40, r: 250 });
  for (let i = 0; i < 160; i++) {
    const a = -Math.PI * 0.5 + (rnd() - 0.5) * 2.6;
    const d = Math.pow(rnd(), 1.6) * 1.1;
    const r = 0.006 + rnd() * 0.016;
    ink(P, ellipsePath(sx + Math.cos(a) * d * 0.7, sy + 0.2 + Math.sin(a) * d * 1.1, r, r, 0), { col: '#3a3329', a: 0.35, h: 170, r: 235 });
  }
}

function paintShoulderDust(P: Paint): void {
  const rnd = P.rnd;
  // fine airborne dust: fades towards the road (u=0), densest on the shoulder (u→1)
  const g = P.alp.createLinearGradient(0, 0, P.w, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.12)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.58)');
  g.addColorStop(0.85, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  P.alp.fillStyle = g;
  P.alp.fillRect(0, 0, P.w, P.l);
  const stones = ['#9a8f7c', '#7d7464', '#b0a690', '#6a6256', '#a39785'];
  for (let i = 0; i < 1300; i++) {
    const x = P.w * clamp(1 - Math.pow(rnd(), 2.1) * 0.98, 0.03, 0.97);
    const y = rnd() * P.l;
    const r = 0.007 + Math.pow(rnd(), 2) * 0.026;
    const cov = 0.35 + 0.6 * smoothstep(0.1, 0.8, x / P.w);
    ink(P, ellipsePath(x, y, r, r * (0.6 + rnd() * 0.5), rnd() * Math.PI), {
      col: stones[Math.floor(rnd() * stones.length)],
      a: cov,
      h: 150 + rnd() * 90,
      r: 225 + rnd() * 25,
    });
  }
}

function paintLine(P: Paint, dashed: boolean): void {
  const cx = P.w / 2;
  const lw = 0.15;
  const body = dashed ? rectPath(cx - lw / 2, 2, cx + lw / 2, 4) : rectPath(cx - lw / 2, -0.01, cx + lw / 2, P.l + 0.01);
  // soft paint bleed, then the crisp paint body
  ink(P, body, { a: 0.1, h: 138 }, 0.03);
  ink(P, body, { col: '#ece9de', a: 1, h: 168, r: 182 });
  // tyre-dust smears along the paint
  for (let i = 0; i < 3; i++) {
    const y = P.rnd() * P.l;
    ink(P, linePath(cx + (P.rnd() - 0.5) * 0.04, y, cx + (P.rnd() - 0.5) * 0.04, y + 0.3 + P.rnd() * 0.5), { col: '#a29e90', ca: 0.18 }, 0.025);
  }
}

function paintGridBox(P: Paint): void {
  const lw = 0.12;
  const x0 = 0.25;
  const x1 = P.w - 0.25;
  const yb = 0.6;
  const yf = P.l - 0.45;
  const cx = P.w / 2;
  const style: Style = { col: '#ece9de', a: 1, h: 168, r: 182 };
  ink(P, rectPath(x0, yb, x0 + lw, yf), style);
  ink(P, rectPath(x1 - lw, yb, x1, yf), style);
  ink(P, rectPath(x0, yf - lw, x1, yf), style);
  ink(P, rectPath(x0, yb, x0 + 0.7, yb + lw), style);
  ink(P, rectPath(x1 - 0.7, yb, x1, yb + lw), style);
  ink(P, rectPath(cx - lw / 2, yf - 0.95, cx + lw / 2, yf - lw), style);
  // tyre rubber laid by launches
  ink(P, rectPath(0.75, yb + 0.2, 0.95, yb + 1.4), { col: '#101010', ca: 0.28 });
  ink(P, rectPath(P.w - 0.95, yb + 0.2, P.w - 0.75, yb + 1.4), { col: '#101010', ca: 0.28 });
}

function paintFinishLine(P: Paint): void {
  const sw = P.w / 4;
  const sh = P.l / 2;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      const white = (r + c) % 2 === 0;
      const p = rectPath(c * sw, r * sh, (c + 1) * sw, (r + 1) * sh);
      if (white) ink(P, p, { col: '#efede6', a: 1, h: 150, r: 190 });
      else ink(P, p, { col: '#0f0f12', a: 0.95, h: 150, r: 168 });
    }
  }
}

function paintArrow(P: Paint): void {
  const cx = P.w / 2;
  const sw = 0.22;
  const hw = 0.9;
  const pts = [cx - sw, 0.45, cx + sw, 0.45, cx + sw, 2.7, cx + hw, 2.7, cx, 4.6, cx - hw, 2.7, cx - sw, 2.7];
  const body = polyPath(pts);
  ink(P, body, { a: 0.1, h: 138 }, 0.04);
  ink(P, body, { col: '#ece9de', a: 1, h: 168, r: 182 });
  ink(P, rectPath(cx - 0.5, 0.6, cx - 0.28, 2.3), { col: '#101010', ca: 0.18 });
}

function paintCurb(P: Paint): void {
  const stripe = P.l / 4;
  const x0 = 0.04;
  const x1 = P.w - 0.04;
  for (let k = 0; k < 4; k++) {
    const red = k % 2 === 0;
    ink(P, rectPath(x0, k * stripe, x1, (k + 1) * stripe), {
      col: red ? '#c8161d' : '#ecebe5',
      a: 1,
      h: 150,
      r: red ? 140 : 150,
    });
  }
  // rounded shoulder bevels (normal map ridge)
  ink(P, rectPath(x0, -0.01, x0 + 0.1, P.l + 0.01), { h: 205, ha: 0.9 });
  ink(P, rectPath(x1 - 0.14, -0.01, x1, P.l + 0.01), { h: 92, ha: 0.9 });
  // rubber laid on the road side
  ink(P, linePath(0.42, 0, 0.42, P.l), { col: '#151515', ca: 0.22 }, 0.2);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
// Generator table
// ───────────────────────────────────────────────────────────────────────────────────────────

interface GenDef {
  seed: number;
  baseColor: string;
  baseRough: number;
  paint: (P: Paint) => void;
  /** paint chipping 0..1 (alpha erosion) */
  wear: number;
  /** micro height grain amplitude (0..1 of height range) */
  grain: number;
  /** albedo variation */
  colorVar: number;
  /** low-frequency alpha mottling 0..1 */
  blotch: number;
  roughVar: number;
  /** height range in meters that maps to 0..1 (normal map slope scale) */
  bump: number;
  /** soft fade (px) of non-tiling borders so nothing smears with clamp-to-edge */
  edgeFade: number;
}

const GENERATORS: Readonly<Record<RoadDecalKind, GenDef>> = {
  crack: { seed: 11, baseColor: '#0a0a0b', baseRough: 245, paint: paintCrack, wear: 0, grain: 0.16, colorVar: 0.15, blotch: 0, roughVar: 0.05, bump: 0.04, edgeFade: 18 },
  patch: { seed: 23, baseColor: '#1a1a1c', baseRough: 215, paint: paintPatch, wear: 0, grain: 0.55, colorVar: 0.18, blotch: 0.22, roughVar: 0.08, bump: 0.022, edgeFade: 14 },
  oil: { seed: 37, baseColor: '#09090d', baseRough: 30, paint: paintOil, wear: 0, grain: 0.02, colorVar: 0.2, blotch: 0.35, roughVar: 0.12, bump: 0.002, edgeFade: 26 },
  grime: { seed: 41, baseColor: '#16130f', baseRough: 190, paint: paintGrime, wear: 0, grain: 0.3, colorVar: 0.25, blotch: 0.5, roughVar: 0.12, bump: 0.01, edgeFade: 26 },
  shoulderDust: { seed: 53, baseColor: '#8c8272', baseRough: 245, paint: paintShoulderDust, wear: 0, grain: 0.22, colorVar: 0.16, blotch: 0.45, roughVar: 0.06, bump: 0.03, edgeFade: 0 },
  laneDashed: { seed: 67, baseColor: '#ece9de', baseRough: 182, paint: (P) => paintLine(P, true), wear: 0.42, grain: 0.3, colorVar: 0.1, blotch: 0, roughVar: 0.08, bump: 0.012, edgeFade: 0 },
  laneSolid: { seed: 71, baseColor: '#ece9de', baseRough: 182, paint: (P) => paintLine(P, false), wear: 0.46, grain: 0.3, colorVar: 0.1, blotch: 0, roughVar: 0.08, bump: 0.012, edgeFade: 0 },
  gridBox: { seed: 83, baseColor: '#ece9de', baseRough: 182, paint: paintGridBox, wear: 0.45, grain: 0.3, colorVar: 0.1, blotch: 0, roughVar: 0.08, bump: 0.012, edgeFade: 0 },
  finishLine: { seed: 97, baseColor: '#efede6', baseRough: 190, paint: paintFinishLine, wear: 0.3, grain: 0.28, colorVar: 0.08, blotch: 0, roughVar: 0.08, bump: 0.012, edgeFade: 0 },
  arrow: { seed: 101, baseColor: '#ece9de', baseRough: 182, paint: paintArrow, wear: 0.5, grain: 0.3, colorVar: 0.1, blotch: 0, roughVar: 0.08, bump: 0.012, edgeFade: 0 },
  curb: { seed: 113, baseColor: '#ecebe5', baseRough: 150, paint: paintCurb, wear: 0.28, grain: 0.3, colorVar: 0.12, blotch: 0, roughVar: 0.08, bump: 0.022, edgeFade: 0 },
};

/**
 * Generates the four 512² PBR maps for one decal kind on the CPU (2D canvas + typed arrays).
 * Pure function (no THREE objects); results are seamless on every axis flagged `tileU/tileV`.
 */
export function generateRoadDecalPixels(kind: RoadDecalKind): RoadDecalPixels {
  const g = GENERATORS[kind];
  const fp = ROAD_DECAL_FOOTPRINTS[kind];
  const P: Paint = {
    col: makeLayer(g.baseColor, fp.widthM, fp.lengthM),
    hgt: makeLayer(gray(128), fp.widthM, fp.lengthM),
    rgh: makeLayer(gray(g.baseRough), fp.widthM, fp.lengthM),
    alp: makeLayer('#000000', fp.widthM, fp.lengthM),
    w: fp.widthM,
    l: fp.lengthM,
    tileU: fp.tileU,
    tileV: fp.tileV,
    rnd: mulberry32(g.seed * 7919),
  };
  g.paint(P);

  const colI = P.col.getImageData(0, 0, N, N).data;
  const hgtI = P.hgt.getImageData(0, 0, N, N).data;
  const rghI = P.rgh.getImageData(0, 0, N, N).data;
  const alpI = P.alp.getImageData(0, 0, N, N).data;

  // world-space isotropic noise: cells per meter, clamped so every cell spans ≥ 2 texels
  const cells = (cpm: number, meters: number): number => Math.max(1, Math.round(cpm * meters));
  const coarse = buildNoiseField(128, cells(1.6, fp.widthM), cells(1.6, fp.lengthM), 3, g.seed);
  const fine = buildNoiseField(256, cells(22, fp.widthM), cells(22, fp.lengthM), 2, g.seed + 500);

  const out: RoadDecalPixels = {
    color: new Uint8Array(NN * 4),
    normal: new Uint8Array(NN * 4),
    roughness: new Uint8Array(NN * 2),
    alpha: new Uint8Array(NN * 2),
  };
  const H = new Float32Array(NN); // canvas orientation (row 0 = top)
  const wearThr = 0.93 - 0.3 * g.wear;

  for (let cy = 0; cy < N; cy++) {
    const ty = N - 1 - cy; // flip into DataTexture orientation
    for (let cx = 0; cx < N; cx++) {
      const i = cy * N + cx;
      const p4 = i * 4;
      const o = ty * N + cx;
      const nc = coarse[i];
      const nf = fine[i];
      const wg = lattice(cx, cy, g.seed + 900);

      let a = alpI[p4] / 255;
      if (g.edgeFade > 0) {
        let m = 1;
        if (!fp.tileU) m *= smoothstep(0, g.edgeFade, Math.min(cx, N - 1 - cx));
        if (!fp.tileV) m *= smoothstep(0, g.edgeFade, Math.min(cy, N - 1 - cy));
        a *= m;
      }
      if (g.blotch > 0) a *= 1 - g.blotch + g.blotch * smoothstep(0.28, 0.72, nc);
      if (g.wear > 0) {
        const n = 0.55 * nf + 0.45 * nc;
        a *= 1 - smoothstep(wearThr, wearThr + 0.07, n) * 0.92;
        if (wg > 0.994 - 0.012 * g.wear) a *= 0.3;
      }

      const cv = 1 + (nc - 0.5) * g.colorVar * 2 + (nf - 0.5) * g.colorVar;
      out.color[o * 4] = clamp(colI[p4] * cv, 0, 255);
      out.color[o * 4 + 1] = clamp(colI[p4 + 1] * cv, 0, 255);
      out.color[o * 4 + 2] = clamp(colI[p4 + 2] * cv, 0, 255);
      out.color[o * 4 + 3] = 255;

      H[i] = hgtI[p4] / 255 + (nf - 0.5) * g.grain + (wg - 0.5) * g.grain * 0.15;

      const rough = clamp(rghI[p4] / 255 + (nf - 0.5) * g.roughVar + (nc - 0.5) * g.roughVar * 0.5, 0.04, 1);
      const rb = Math.round(rough * 255);
      out.roughness[o * 2] = rb;
      out.roughness[o * 2 + 1] = rb;
      const ab = Math.round(clamp(a, 0, 1) * 255);
      out.alpha[o * 2] = ab;
      out.alpha[o * 2 + 1] = ab;
    }
  }

  // height → tangent-space normal (physically scaled per axis; v up)
  const kx = g.bump * (N / fp.widthM) * 0.5;
  const ky = g.bump * (N / fp.lengthM) * 0.5;
  for (let cy = 0; cy < N; cy++) {
    const yu = cy > 0 ? cy - 1 : fp.tileV ? N - 1 : 0;
    const yd = cy < N - 1 ? cy + 1 : fp.tileV ? 0 : N - 1;
    const ty = N - 1 - cy;
    for (let cx = 0; cx < N; cx++) {
      const xl = cx > 0 ? cx - 1 : fp.tileU ? N - 1 : 0;
      const xr = cx < N - 1 ? cx + 1 : fp.tileU ? 0 : N - 1;
      const dx = (H[cy * N + xr] - H[cy * N + xl]) * kx;
      const dy = (H[yu * N + cx] - H[yd * N + cx]) * ky;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (ty * N + cx) * 4;
      out.normal[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      out.normal[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      out.normal[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      out.normal[o + 3] = 255;
    }
  }
  return out;
}

/** Debug / UI helper: renders one generated channel into a canvas (does not touch the GPU cache). */
export function drawRoadDecalChannel(kind: RoadDecalKind, channel: RoadDecalChannel, canvas: HTMLCanvasElement): void {
  const px = generateRoadDecalPixels(kind);
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    const ty = N - 1 - y;
    for (let x = 0; x < N; x++) {
      const s = ty * N + x;
      const d = (y * N + x) * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      if (channel === 'color') {
        r = px.color[s * 4];
        g = px.color[s * 4 + 1];
        b = px.color[s * 4 + 2];
      } else if (channel === 'normal') {
        r = px.normal[s * 4];
        g = px.normal[s * 4 + 1];
        b = px.normal[s * 4 + 2];
      } else if (channel === 'roughness') {
        r = g = b = px.roughness[s * 2 + 1];
      } else if (channel === 'alpha') {
        r = g = b = px.alpha[s * 2 + 1];
      } else {
        const a = px.alpha[s * 2 + 1] / 255;
        const checker = ((x >> 5) + (y >> 5)) & 1 ? 62 : 54; // asphalt-ish backdrop
        r = px.color[s * 4] * a + checker * (1 - a);
        g = px.color[s * 4 + 1] * a + checker * (1 - a);
        b = px.color[s * 4 + 2] * a + (checker + 2) * (1 - a);
      }
      img.data[d] = r;
      img.data[d + 1] = g;
      img.data[d + 2] = b;
      img.data[d + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
// GPU texture cache (ref-counted, lazily generated)
// ───────────────────────────────────────────────────────────────────────────────────────────

interface TextureEntry {
  set: RoadDecalTextureSet;
  refs: number;
}

const textureCache = new Map<RoadDecalKind, TextureEntry>();
const textureConfig: Required<RoadDecalTextureConfig> = { anisotropy: 4, releaseCpuData: true };

export function configureRoadDecalTextures(config: RoadDecalTextureConfig): void {
  if (config.anisotropy !== undefined) textureConfig.anisotropy = clamp(Math.floor(config.anisotropy), 1, 8);
  if (config.releaseCpuData !== undefined) textureConfig.releaseCpuData = config.releaseCpuData;
}

function makeTexture(
  data: Uint8Array,
  format: THREE.PixelFormat,
  colorSpace: THREE.ColorSpace,
  fp: RoadDecalFootprint,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, N, N, format, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = fp.tileU ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = fp.tileV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = textureConfig.anisotropy;
  tex.flipY = false;
  tex.unpackAlignment = 1;
  if (textureConfig.releaseCpuData) {
    tex.onUpdate = () => {
      (tex.image as unknown as { data: ArrayBufferView | null }).data = null;
      tex.onUpdate = null;
    };
  }
  tex.needsUpdate = true;
  return tex;
}

function buildTextureSet(kind: RoadDecalKind): RoadDecalTextureSet {
  const px = generateRoadDecalPixels(kind);
  const fp = ROAD_DECAL_FOOTPRINTS[kind];
  const set: RoadDecalTextureSet = {
    kind,
    map: makeTexture(px.color, THREE.RGBAFormat, THREE.SRGBColorSpace, fp),
    normalMap: makeTexture(px.normal, THREE.RGBAFormat, THREE.NoColorSpace, fp),
    roughnessMap: makeTexture(px.roughness, THREE.RGFormat, THREE.NoColorSpace, fp),
    alphaMap: makeTexture(px.alpha, THREE.RGFormat, THREE.NoColorSpace, fp),
  };
  set.map.name = `roadDecal:${kind}:baseColor`;
  set.normalMap.name = `roadDecal:${kind}:normal`;
  set.roughnessMap.name = `roadDecal:${kind}:roughness`;
  set.alphaMap.name = `roadDecal:${kind}:alpha`;
  return set;
}

function disposeTextureSet(set: RoadDecalTextureSet): void {
  set.map.dispose();
  set.normalMap.dispose();
  set.roughnessMap.dispose();
  set.alphaMap.dispose();
}

/** Returns cached textures (generating on first use) and increments the reference count. */
export function acquireRoadDecalTextures(kind: RoadDecalKind): RoadDecalTextureSet {
  let entry = textureCache.get(kind);
  if (!entry) {
    entry = { set: buildTextureSet(kind), refs: 0 };
    textureCache.set(kind, entry);
  }
  entry.refs++;
  return entry.set;
}

/** Decrements the reference count; frees the GPU textures at zero unless `keepCached`. */
export function releaseRoadDecalTextures(kind: RoadDecalKind, keepCached = false): void {
  const entry = textureCache.get(kind);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  if (entry.refs === 0 && !keepCached) {
    disposeTextureSet(entry.set);
    textureCache.delete(kind);
  }
}

/** Forcibly disposes every cached texture (e.g. on WebGL context restore, then re-place decals). */
export function disposeRoadDecalCache(): void {
  textureCache.forEach((entry) => disposeTextureSet(entry.set));
  textureCache.clear();
}

/** Generates textures ahead of time, yielding to the event loop between kinds so loading UI stays smooth. */
export async function prewarmRoadDecalTextures(
  kinds: readonly RoadDecalKind[] = ROAD_DECAL_KINDS,
  onProgress?: (done: number, total: number, kind: RoadDecalKind) => void,
): Promise<void> {
  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    if (!textureCache.has(kind)) textureCache.set(kind, { set: buildTextureSet(kind), refs: 0 });
    if (onProgress) onProgress(i + 1, kinds.length, kind);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

/** Material for one decal kind: transparent, depthWrite off, polygonOffset on, PBR maps from the cache. */
export function createRoadDecalMaterial(
  kind: RoadDecalKind,
  textures: RoadDecalTextureSet,
  opts: { normalStrength?: number; envMapIntensity?: number } = {},
): THREE.MeshStandardMaterial {
  const layer = ROAD_DECAL_FOOTPRINTS[kind].layer;
  const ns = opts.normalStrength ?? 1;
  const mat = new THREE.MeshStandardMaterial({
    name: `roadDecal:${kind}`,
    map: textures.map,
    normalMap: textures.normalMap,
    roughnessMap: textures.roughnessMap,
    alphaMap: textures.alphaMap,
    roughness: 1,
    metalness: 0,
    normalScale: new THREE.Vector2(ns, ns),
    envMapIntensity: opts.envMapIntensity ?? 1,
    transparent: true,
    alphaTest: 0.01,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2 - layer * 0.25,
    polygonOffsetUnits: -2 - layer * 0.25,
    side: THREE.FrontSide,
  });
  return mat;
}

// ───────────────────────────────────────────────────────────────────────────────────────────
// Spline sampler (arc-length table, zero allocation after construction)
// ───────────────────────────────────────────────────────────────────────────────────────────

class Frame {
  readonly pos = new THREE.Vector3();
  readonly tangent = new THREE.Vector3(0, 0, -1);
  readonly right = new THREE.Vector3(1, 0, 0);
  readonly up = new THREE.Vector3(0, 1, 0);
}

class SplineSampler {
  readonly closed: boolean;
  readonly lengthM: number;
  private readonly ws: number;
  private readonly segs: number;
  private readonly pts: Float32Array;
  private readonly cum: Float64Array;
  private readonly upDir: THREE.Vector3;
  private readonly ta = new THREE.Vector3();
  private readonly tb = new THREE.Vector3();

  constructor(curve: THREE.CatmullRomCurve3, worldScale: number, up: THREE.Vector3) {
    this.ws = worldScale;
    this.closed = curve.closed;
    this.upDir = up.clone().normalize();
    const est = curve.getLength() / worldScale;
    if (!(est > 1)) throw new Error('roadDecals: curve is too short or degenerate');
    const segs = clamp(Math.ceil(est / 0.5), 128, 60000);
    this.segs = segs;
    this.pts = new Float32Array((segs + 1) * 3);
    this.cum = new Float64Array(segs + 1);
    const p = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      curve.getPoint(i / segs, p);
      this.pts[i * 3] = p.x;
      this.pts[i * 3 + 1] = p.y;
      this.pts[i * 3 + 2] = p.z;
      if (i > 0) {
        const j = (i - 1) * 3;
        this.cum[i] = this.cum[i - 1] + Math.hypot(p.x - this.pts[j], p.y - this.pts[j + 1], p.z - this.pts[j + 2]);
      }
    }
    if (!(this.cum[segs] > 0)) throw new Error('roadDecals: curve has zero length');
    this.lengthM = this.cum[segs] / worldScale;
  }

  private tangentAtIndex(i: number, out: THREE.Vector3): void {
    const M = this.segs;
    let a = i - 1;
    let b = i + 1;
    if (a < 0) a = this.closed ? M - 1 : 0;
    if (b > M) b = this.closed ? 1 : M;
    out.set(this.pts[b * 3] - this.pts[a * 3], this.pts[b * 3 + 1] - this.pts[a * 3 + 1], this.pts[b * 3 + 2] - this.pts[a * 3 + 2]);
    if (out.lengthSq() < 1e-24) out.set(0, 0, -1);
    else out.normalize();
  }

  /** Fills `fr` for arc-length `sM` (meters). Returns false when outside an open curve. */
  frameAt(sM: number, fr: Frame): boolean {
    const L = this.lengthM;
    let s = sM;
    if (this.closed) s = ((s % L) + L) % L;
    else if (s < -1e-6 || s > L + 1e-6) return false;
    else s = clamp(s, 0, L);
    const sw = s * this.ws;
    let lo = 0;
    let hi = this.segs;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= sw) lo = mid;
      else hi = mid;
    }
    const seg = this.cum[hi] - this.cum[lo];
    const f = seg > 1e-14 ? clamp((sw - this.cum[lo]) / seg, 0, 1) : 0;
    const a = lo * 3;
    const b = hi * 3;
    fr.pos.set(
      this.pts[a] + (this.pts[b] - this.pts[a]) * f,
      this.pts[a + 1] + (this.pts[b + 1] - this.pts[a + 1]) * f,
      this.pts[a + 2] + (this.pts[b + 2] - this.pts[a + 2]) * f,
    );
    this.tangentAtIndex(lo, this.ta);
    this.tangentAtIndex(hi, this.tb);
    fr.tangent.copy(this.ta).lerp(this.tb, f);
    if (fr.tangent.lengthSq() < 1e-12) fr.tangent.copy(this.ta);
    fr.tangent.normalize();
    fr.right.crossVectors(fr.tangent, this.upDir);
    if (fr.right.lengthSq() < 1e-12) fr.right.set(1, 0, 0);
    else fr.right.normalize();
    fr.up.crossVectors(fr.right, fr.tangent).normalize();
    return true;
  }
}

// ───────────────────────────────────────────────────────────────────────────────────────────
// Instanced placement
// ───────────────────────────────────────────────────────────────────────────────────────────

interface Bucket {
  kind: RoadDecalKind;
  chunk: number;
  data: number[];
}

/**
 * Places every enabled decal along `curve` as chunked InstancedMeshes.
 *
 * @param curve            centerline in WORLD units (any CatmullRomCurve3, open or closed)
 * @param roadWidthMeters  full paved width in meters (default 14)
 * @param worldScale       world units per meter (default 0.003388)
 *
 * Orientation convention: local +X = road-right (tangent × up), local +Y = surface normal,
 * local −Z = driving direction. Quads sit at `0.002 * worldScale` above the surface with
 * `polygonOffset` + `depthWrite:false`. Scatter + curb detection are deterministic for a given seed.
 */
export function placeRoadDecalsAlongSpline(
  curve: THREE.CatmullRomCurve3,
  roadWidthMeters: number = DEFAULT_ROAD_WIDTH_METERS,
  worldScale: number = WORLD_UNITS_PER_METER,
  options: PlaceRoadDecalsOptions = {},
): RoadDecalSet {
  if (!(roadWidthMeters > 0)) throw new Error('roadDecals: roadWidthMeters must be > 0');
  if (!(worldScale > 0)) throw new Error('roadDecals: worldScale must be > 0');

  const ws = worldScale;
  const W = roadWidthMeters;
  const rnd = mulberry32(options.seed ?? 1337);
  const upIn = options.up ?? new THREE.Vector3(0, 1, 0);
  const sampler = new SplineSampler(curve, ws, upIn);
  const L = sampler.lengthM;
  const chunkM = Math.max(50, options.chunkMeters ?? 300);
  const laneCount = Math.max(1, Math.floor(options.laneCount ?? 4));
  const enabled = (k: RoadDecalKind): boolean => options.enable?.[k] !== false;
  const snap = options.snap;

  // ── scratch (load-time only) ──
  const f0 = new Frame();
  const f1 = new Frame();
  const fm = new Frame();
  const c = new THREE.Vector3();
  const f = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const r = new THREE.Vector3();
  const buckets = new Map<string, Bucket>();
  const counts = {} as Record<RoadDecalKind, number>;
  for (const k of ROAD_DECAL_KINDS) counts[k] = 0;

  /** Writes one column-major matrix. c = centre, f = forward, n = surface normal (mutated). */
  const emit = (kind: RoadDecalKind, s: number, yaw: number, wM: number, lM: number): void => {
    if (snap) snap(c, n);
    n.normalize();
    f.addScaledVector(n, -f.dot(n));
    if (f.lengthSq() < 1e-14) return;
    f.normalize();
    if (yaw !== 0) {
      tmp.crossVectors(n, f).multiplyScalar(Math.sin(yaw));
      f.multiplyScalar(Math.cos(yaw)).add(tmp).normalize();
    }
    r.crossVectors(f, n).normalize();
    const layer = ROAD_DECAL_FOOTPRINTS[kind].layer;
    const lift = (ROAD_DECAL_LIFT + layer * 0.0002) * ws;
    const wW = wM * ws;
    const lW = lM * ws;
    const sw = ((s % L) + L) % L;
    const chunk = Math.floor(sw / chunkM);
    const key = `${kind}|${chunk}`;
    let b = buckets.get(key);
    if (!b) {
      b = { kind, chunk, data: [] };
      buckets.set(key, b);
    }
    b.data.push(
      r.x * wW, r.y * wW, r.z * wW, 0,
      n.x, n.y, n.z, 0,
      -f.x * lW, -f.y * lW, -f.z * lW, 0,
      c.x + n.x * lift, c.y + n.y * lift, c.z + n.z * lift, 1,
    );
    counts[kind]++;
  };

  /** Point decal at arc-length s, lateral offset `lat` (m, + = right), yaw about the surface normal. */
  const place = (kind: RoadDecalKind, s: number, lat: number, yaw: number, wM: number, lM: number): void => {
    if (!sampler.frameAt(s, fm)) return;
    c.copy(fm.pos).addScaledVector(fm.right, lat * ws);
    n.copy(fm.up);
    f.copy(fm.tangent);
    emit(kind, s, yaw, wM, lM);
  };

  /** Chord-fitted ribbon tile between s0 and s1 at lateral offset `lat`: joins are exact on curves. */
  const placeChord = (kind: RoadDecalKind, s0: number, s1: number, lat: number, wM: number, flip: boolean): void => {
    const sMid = (s0 + s1) * 0.5;
    if (!sampler.frameAt(s0, f0) || !sampler.frameAt(s1, f1) || !sampler.frameAt(sMid, fm)) return;
    const ax = f0.pos.x + f0.right.x * lat * ws;
    const ay = f0.pos.y + f0.right.y * lat * ws;
    const az = f0.pos.z + f0.right.z * lat * ws;
    const bx = f1.pos.x + f1.right.x * lat * ws;
    const by = f1.pos.y + f1.right.y * lat * ws;
    const bz = f1.pos.z + f1.right.z * lat * ws;
    f.set(bx - ax, by - ay, bz - az);
    const lenW = f.length();
    if (lenW < 1e-12) return;
    f.divideScalar(lenW);
    if (flip) f.negate();
    c.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    n.copy(fm.up);
    emit(kind, sMid, 0, wM, lenW / ws);
  };

  const ribbon = (
    kind: RoadDecalKind,
    lat: number,
    wM: number,
    targetTileM: number,
    flip: boolean,
    accept?: (s0: number, s1: number) => boolean,
  ): void => {
    const tiles = Math.max(1, Math.round(L / targetTileM));
    const len = L / tiles;
    for (let i = 0; i < tiles; i++) {
      const s0 = i * len;
      const s1 = s0 + len;
      if (accept && !accept(s0, s1)) continue;
      placeChord(kind, s0, s1, lat, wM, flip);
    }
  };

  const perKm = (v: number): number => (v > 0 ? Math.max(1, Math.round((v * L) / 1000)) : 0);
  const dens = options.density ?? {};
  const fpOf = ROAD_DECAL_FOOTPRINTS;

  // ── Race markings ──
  const edgeInset = options.edgeLineInsetMeters ?? 0.45;
  if (enabled('laneSolid')) {
    ribbon('laneSolid', -(W / 2 - edgeInset), fpOf.laneSolid.widthM, fpOf.laneSolid.lengthM, false);
    ribbon('laneSolid', W / 2 - edgeInset, fpOf.laneSolid.widthM, fpOf.laneSolid.lengthM, false);
  }
  if (enabled('laneDashed')) {
    for (let i = 1; i < laneCount; i++) {
      ribbon('laneDashed', -W / 2 + (i * W) / laneCount, fpOf.laneDashed.widthM, fpOf.laneDashed.lengthM, false);
    }
  }

  const startLine = clamp(options.startLineMeters ?? 60, 0, L);
  if (enabled('finishLine')) {
    const cols = Math.max(1, Math.round(W / fpOf.finishLine.widthM));
    const tileW = W / cols;
    for (let i = 0; i < cols; i++) {
      place('finishLine', startLine, -W / 2 + (i + 0.5) * tileW, 0, tileW, tileW / 2);
    }
  }

  if (enabled('gridBox')) {
    const rows = Math.max(0, Math.floor(options.gridRows ?? 6));
    const spacing = options.gridRowSpacingMeters ?? 8;
    const boxW = Math.min(fpOf.gridBox.widthM, W * 0.24);
    const k = boxW / fpOf.gridBox.widthM;
    for (let row = 0; row < rows; row++) {
      const sBase = startLine - 9 - row * spacing;
      place('gridBox', sBase, -W * 0.22, 0, boxW, fpOf.gridBox.lengthM * k);
      place('gridBox', sBase - spacing * 0.5, W * 0.22, 0, boxW, fpOf.gridBox.lengthM * k);
    }
  }

  if (enabled('arrow')) {
    const spacing = Math.max(20, options.arrowSpacingMeters ?? 140);
    const laneW = W / laneCount;
    const aw = Math.min(fpOf.arrow.widthM, laneW * 0.55);
    const k = aw / fpOf.arrow.widthM;
    let idx = 0;
    for (let s = startLine + 70; s < L - 20; s += spacing) {
      for (let lane = 0; lane < laneCount; lane++) {
        if ((lane + idx) % 2 === 0) place('arrow', s, -W / 2 + (lane + 0.5) * laneW, 0, aw, fpOf.arrow.lengthM * k);
      }
      idx++;
    }
  }

  if (enabled('curb')) {
    const radiusMax = Math.max(10, options.curbMaxRadiusMeters ?? 140);
    const tiles = Math.max(1, Math.round(L / fpOf.curb.lengthM));
    const len = L / tiles;
    for (let i = 0; i < tiles; i++) {
      const s0 = i * len;
      const s1 = s0 + len;
      if (!sampler.frameAt(s0 - len, f0) || !sampler.frameAt(s1 + len, f1)) continue;
      const cosA = clamp(f0.tangent.dot(f1.tangent), -1, 1);
      const sinA = tmp.crossVectors(f0.tangent, f1.tangent).dot(f0.up);
      const angle = Math.atan2(Math.abs(sinA), cosA);
      if (angle < 1e-4) continue;
      const radius = (3 * len) / angle;
      if (radius > radiusMax) continue;
      const left = sinA > 0; // turning left → inside edge is on the left
      placeChord('curb', s0, s1, (left ? -1 : 1) * (W / 2 - 0.3), fpOf.curb.widthM, left);
    }
  }

  // ── Road surface wear & storytelling ──
  if (enabled('shoulderDust')) {
    ribbon('shoulderDust', W / 2, fpOf.shoulderDust.widthM, fpOf.shoulderDust.lengthM, false);
    ribbon('shoulderDust', -W / 2, fpOf.shoulderDust.widthM, fpOf.shoulderDust.lengthM, true);
  }
  if (enabled('grime')) {
    const count = perKm(dens.grime ?? 12);
    for (let i = 0; i < count; i++) {
      const side = rnd() < 0.5 ? -1 : 1;
      const k = 0.8 + rnd() * 0.5;
      place('grime', rnd() * L, side * (W / 2 - 1.1 * k), side < 0 ? Math.PI : 0, fpOf.grime.widthM * k, fpOf.grime.lengthM * k);
    }
  }
  if (enabled('oil')) {
    const count = perKm(dens.oil ?? 14);
    for (let i = 0; i < count; i++) {
      const k = 0.5 + rnd() * 0.8;
      place('oil', rnd() * L, (rnd() - 0.5) * W * 0.62, rnd() * TAU, fpOf.oil.widthM * k, fpOf.oil.lengthM * k);
    }
  }
  if (enabled('patch')) {
    const count = perKm(dens.patch ?? 8);
    for (let i = 0; i < count; i++) {
      const k = 0.7 + rnd() * 0.5;
      const yaw = (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.18;
      place('patch', rnd() * L, (rnd() - 0.5) * W * 0.8, yaw, fpOf.patch.widthM * k, fpOf.patch.lengthM * k);
    }
  }
  if (enabled('crack')) {
    const count = perKm(dens.crack ?? 50);
    for (let i = 0; i < count; i++) {
      const k = 0.8 + rnd() * 0.9;
      place('crack', rnd() * L, (rnd() - 0.5) * W * 0.9, rnd() * TAU, fpOf.crack.widthM * k, fpOf.crack.lengthM * k);
    }
  }

  // ── Build chunked meshes ──
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]), 3),
  );
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  // u across (right), v along (forward = local −Z)
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
  geometry.setIndex([0, 3, 2, 0, 2, 1]);
  geometry.computeBoundingSphere();
  geometry.name = 'roadDecal:unitQuad';

  const group = new THREE.Group();
  group.name = 'RoadDecals';
  const meshes: THREE.InstancedMesh[] = [];
  const materials = new Map<RoadDecalKind, THREE.MeshStandardMaterial>();
  const acquired: RoadDecalKind[] = [];
  const tint = clamp(options.tintVariation ?? 0.12, 0, 0.5);
  const color = new THREE.Color();

  const ordered = Array.from(buckets.values()).sort((a, b) => a.chunk - b.chunk);
  for (const b of ordered) {
    let mat = materials.get(b.kind);
    if (!mat) {
      mat = createRoadDecalMaterial(b.kind, acquireRoadDecalTextures(b.kind), {
        normalStrength: options.normalStrength,
        envMapIntensity: options.envMapIntensity,
      });
      acquired.push(b.kind);
      materials.set(b.kind, mat);
    }
    const count = b.data.length / 16;
    const mesh = new THREE.InstancedMesh(geometry, mat, count);
    (mesh.instanceMatrix.array as Float32Array).set(b.data);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
    if (tint > 0) {
      for (let i = 0; i < count; i++) mesh.setColorAt(i, color.setScalar(1 - rnd() * tint));
      if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.StaticDrawUsage);
    }
    mesh.name = `roadDecal:${b.kind}:${b.chunk}`;
    mesh.userData.decalKind = b.kind;
    mesh.renderOrder = 10 + ROAD_DECAL_FOOTPRINTS[b.kind].layer;
    mesh.receiveShadow = options.receiveShadow === true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;
    meshes.push(mesh);
    group.add(mesh);
    b.data.length = 0; // free the staging data
  }
  buckets.clear();

  let total = 0;
  for (const k of ROAD_DECAL_KINDS) total += counts[k];
  const stats: RoadDecalStats = { trackLengthMeters: L, totalInstances: total, meshCount: meshes.length, instancesByKind: counts };

  let disposed = false;
  const keepCache = options.keepTextureCache === true;
  return {
    group,
    meshes,
    stats,
    setKindVisible(kind: RoadDecalKind, visible: boolean): void {
      for (let i = 0; i < meshes.length; i++) {
        if (meshes[i].userData.decalKind === kind) meshes[i].visible = visible;
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (let i = 0; i < meshes.length; i++) {
        group.remove(meshes[i]);
        meshes[i].dispose();
      }
      meshes.length = 0;
      geometry.dispose();
      materials.forEach((m) => m.dispose());
      materials.clear();
      for (let i = 0; i < acquired.length; i++) releaseRoadDecalTextures(acquired[i], keepCache);
      acquired.length = 0;
    },
  };
}

/*
 * ───────────────────────────── Integration Notes ─────────────────────────────
 * 1. Setup (once, after creating the renderer; keep DPR ≤ 1.75):
 *      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
 *      configureRoadDecalTextures({ anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()) });
 *      await prewarmRoadDecalTextures();                // optional: ~100 ms per kind, yields between kinds
 *
 * 2. Place (curve is in WORLD units; the road mesh centerline is the same curve):
 *      const decals = placeRoadDecalsAlongSpline(curve, 14, WORLD_UNITS_PER_METER, {
 *        laneCount: 4, startLineMeters: 60, snap: (p, nrm) => { p.y = terrainY(p.x, p.z); },
 *      });
 *      scene.add(decals.group);
 *      …later: decals.dispose();                          // frees meshes, geometry, materials, textures
 *
 * 3. Scale: every footprint is authored in meters and multiplied by `worldScale` at placement. Lift is
 *    (0.002 + layer·0.0002) × worldScale (≈ 7 µ-units) plus polygonOffset(-2…-4.25), depthWrite:false.
 *    With such a tiny lift use camera.near ≥ 0.0005 (≈15 cm) and far ≤ ~20 for stable depth.
 *
 * 4. Orientation: local +X = road-right, +Y = surface normal, −Z = travel direction; texture v-up =
 *    travel direction. Left-hand shoulder dust and left apex curbs use a 180° yaw so they face the road.
 *    Ribbon decals (lines, dust, curb) are chord-fitted tiles (3–6 m) so their joins stay exact in corners.
 *
 * 5. Textures: baseColor (sRGB RGBA8, alpha 255), normal (RGBA8, +Y up), roughness (RG8, value in G),
 *    alpha (RG8, value in G) — all 512². Roughness/alpha use 2 bytes/texel; one kind ≈ 3 MB + mips on GPU
 *    (all 11 ≈ 45 MB). Textures are generated lazily, ref-counted and shared by every set; CPU pixel copies
 *    are released after upload (configureRoadDecalTextures({ releaseCpuData:false }) to keep them).
 *    On WebGL context restore: disposeRoadDecalCache(); set.dispose(); then place again.
 *
 * 6. Performance: all decals are StaticDrawUsage InstancedMeshes split into ≤300 m chunks (frustum
 *    culled), one material per kind, zero per-frame JS work and zero per-frame allocations. Use
 *    `enable`/`density` to trim, `setKindVisible()` for quality tiers (e.g. hide crack/grime on low-end).
 *
 * 7. Lighting: MeshStandardMaterial — oil sheen needs an environment map (scene.environment) and
 *    `envMapIntensity` to read as wet; everything else works with a single directional light.
 * ──────────────────────────────────────────────────────────────────────────────
 */
