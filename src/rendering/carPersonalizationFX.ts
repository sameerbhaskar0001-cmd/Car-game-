/**
 * carPersonalizationFX.ts — Chase Master
 *
 * Standalone car personalization layer for a mobile-first WebGL2 Three.js game.
 * Only dependency: `three`.
 *
 * Features
 *  - Paint finishes: gloss | metallic | matte | candy | carbon
 *    (carbon = cached 256x256 twill weave albedo + normal + roughness maps
 *     with object-space triplanar fallback for UV-less GLB body meshes)
 *  - Procedural 512x512 car-axis planar-projected stripe overlays (none | twin_center | gt_offset | side_rocker)
 *  - Sub-part helpers: roof/hood zone, brake calipers, window tint, license plate
 *  - rimFinish / drlTint / nitroFlameColor presets and helpers
 *  - Texture cache keyed by config + `disposePersonalizationCache()`
 *
 * Performance notes
 *  - Textures are generated once per config key and shared across all cars.
 *  - Each `CarPersonalization` owns its materials and mutates colors/maps IN PLACE,
 *    so switching colors/stripes/plates never triggers a shader recompile.
 *    Call `prewarm()` once (e.g. on garage load) to pre-compile every finish.
 *  - No transmission, no extra render passes, no extra lights.
 */

import {
  Box3,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DoubleSide,
  FrontSide,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import type { Camera, Material, Object3D } from 'three';
import {
  drawUnifiedPlateCanvas,
  getUnifiedPlateMeta,
  normalizePlateStyle,
  sanitizeUnifiedPlateText,
  UNIFIED_PLATE_HEIGHT,
  UNIFIED_PLATE_WIDTH,
  type UnifiedPlateStyleId,
} from './plateRenderer';

/* ────────────────────────────────────────────────────────────────────────── */
/* Public types                                                               */
/* ────────────────────────────────────────────────────────────────────────── */

export type ColorInput = string | number | Color;

export type PaintFinish = 'gloss' | 'metallic' | 'matte' | 'candy' | 'carbon';
export type StripeStyle = 'none' | 'twin_center';
/** Which UV axis the stripes run along. Default 'v'. Use 'u' if your body UVs are rotated. */
export type StripeAxis = 'u' | 'v';
export type SecondaryZoneFinish = 'body' | 'gloss_black' | 'carbon';
export type CaliperColor = 'red' | 'yellow' | 'cyan' | 'orange' | 'silver';
export type WindowTint = 'stock' | 'smoke' | 'limo' | 'mirror';
export type PlateStyle = UnifiedPlateStyleId;
export type RimFinish = 'stock' | 'chrome' | 'bronze' | 'gunmetal' | 'satin_black' | 'body_matched';
export type DrlTint = 'white' | 'gt3_yellow' | 'ice_blue';
export type NitroFlameColor = 'blue' | 'purple' | 'gold' | 'emerald';

/** Zones that can be personalised. */
export type CarZone = 'body' | 'roof' | 'hood' | 'rim' | 'caliper' | 'glass' | 'plate' | 'drl';

export type CarPersonalizationCapabilities = Record<CarZone, boolean>;

/** Normalizes any legacy/saved paint finish (e.g. removed 'chameleon') cleanly to a valid finish. */
export function normalizePaintFinish(raw: unknown): PaintFinish {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'chameleon') return 'metallic';
  if (v === 'gloss' || v === 'metallic' || v === 'matte' || v === 'candy' || v === 'carbon') {
    return v;
  }
  return 'gloss';
}

/** Normalizes any legacy/saved stripe ID (migrates removed 'gt_offset' / 'side_rocker' cleanly to 'none'). */
export function normalizeStripeStyle(raw: unknown): StripeStyle {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'twin_center') return 'twin_center';
  return 'none';
}

/** Normalizes any legacy/saved window tint (migrates washed-out 'clear' cleanly to factory 'stock'). */
export function normalizeWindowTint(raw: unknown): WindowTint {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'smoke' || v === 'limo' || v === 'mirror') return v;
  return 'stock';
}

/** Normalizes any legacy/saved rim finish cleanly (defaults to 'stock' so custom rims keep signature colors). */
export function normalizeRimFinish(raw: unknown): RimFinish {
  const v = String(raw || '').trim().toLowerCase();
  if (
    v === 'chrome' ||
    v === 'bronze' ||
    v === 'gunmetal' ||
    v === 'satin_black' ||
    v === 'body_matched'
  ) {
    return v;
  }
  return 'stock';
}

export interface CarPersonalizationConfig {
  /** `null` or `undefined` preserves each car's authentic factory GLB paint color. */
  primaryHex?: ColorInput | null;
  finish: PaintFinish;
  stripe?: StripeStyle;
  stripeColor?: ColorInput;
  stripeAxis?: StripeAxis;
  roofZone?: SecondaryZoneFinish;
  hoodZone?: SecondaryZoneFinish;
  caliperColor?: CaliperColor;
  windowTint?: WindowTint;
  plateStyle?: PlateStyle;
  rimFinish?: RimFinish;
  drlTint?: DrlTint;
  nitroFlameColor?: NitroFlameColor;
}

/** Minimal slice of the Driver Profile this module needs. */
export interface DriverProfileLike {
  plateText?: string;
}

export interface PersonalizationReport {
  /** Number of material slots restyled per zone. */
  applied: Partial<Record<CarZone, number>>;
  /** Zones that had no matching mesh (useful for debugging a new car model). */
  missing: CarZone[];
}

export interface CarTextureSet {
  albedo: CanvasTexture;
  normal: CanvasTexture;
  roughness: CanvasTexture;
  /** Disposes all three GPU textures and evicts them from the cache. */
  dispose(): void;
}

export interface CarPersonalizationHandle {
  readonly config: Readonly<Required<CarPersonalizationConfig>>;
  readonly report: PersonalizationReport;
  readonly capabilities: CarPersonalizationCapabilities;
  /** Merge a partial config and re-apply. Cheap: no shader recompiles after prewarm. */
  update(patch: Partial<CarPersonalizationConfig>, driver?: DriverProfileLike): PersonalizationReport;
  /** Compile every paint finish ahead of time to avoid first-switch hitches. */
  prewarm(
    renderer: { compile(scene: Object3D, camera: Camera): unknown },
    scene: Object3D,
    camera: Camera,
  ): void;
  /** Put original materials back and hide overlays (keeps the handle reusable). */
  restore(): void;
  /** Restore + dispose all materials owned by this handle. Textures stay in the shared cache. */
  dispose(): void;
}

export const DEFAULT_PERSONALIZATION: Readonly<Required<CarPersonalizationConfig>> = {
  primaryHex: null,
  finish: 'gloss',
  stripe: 'none',
  stripeColor: '#ffffff',
  stripeAxis: 'v',
  roofZone: 'body',
  hoodZone: 'body',
  caliperColor: 'red',
  windowTint: 'stock',
  plateStyle: 'classic_white',
  rimFinish: 'stock',
  drlTint: 'white',
  nitroFlameColor: 'blue',
};

/* ────────────────────────────────────────────────────────────────────────── */
/* Small utilities                                                            */
/* ────────────────────────────────────────────────────────────────────────── */

const MAX_ANISOTROPY = 4; // renderer clamps to hardware max; 4 is plenty on mobile
const LRU_CAPACITY = 24; // stripe + plate textures kept alive

type ShaderParams = Parameters<Material['onBeforeCompile']>[0];

function toColor(input: ColorInput): Color {
  return input instanceof Color ? input.clone() : new Color(input);
}

function hexKey(input: ColorInput): string {
  return toColor(input).getHexString();
}

function createCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('[carPersonalizationFX] 2D canvas context unavailable');
  return { canvas, ctx };
}

function makeTexture(canvas: HTMLCanvasElement, srgb: boolean, repeat: boolean): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  tex.wrapS = tex.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  tex.anisotropy = MAX_ANISOTROPY;
  return tex;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Deterministic PRNG so generated textures are identical on every device. */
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

/* ────────────────────────────────────────────────────────────────────────── */
/* Texture cache                                                              */
/* ────────────────────────────────────────────────────────────────────────── */

/** LRU for small, config-keyed textures (stripes, plates). */
const lruTextures = new Map<string, CanvasTexture>();
let carbonSet: CarTextureSet | null = null;
let flakeTexture: CanvasTexture | null = null;

function lruGet(key: string, make: () => CanvasTexture): CanvasTexture {
  const hit = lruTextures.get(key);
  if (hit) {
    lruTextures.delete(key); // refresh recency
    lruTextures.set(key, hit);
    return hit;
  }
  const tex = make();
  tex.addEventListener('dispose', () => {
    if (lruTextures.get(key) === tex) lruTextures.delete(key);
  });
  lruTextures.set(key, tex);
  while (lruTextures.size > LRU_CAPACITY) {
    const oldestKey = lruTextures.keys().next().value as string | undefined;
    if (oldestKey === undefined) break;
    const oldest = lruTextures.get(oldestKey);
    lruTextures.delete(oldestKey);
    oldest?.dispose();
  }
  return tex;
}

/**
 * Frees every cached texture. Call when leaving the garage / unloading the car.
 * Live materials that still reference a disposed texture simply re-upload it on
 * next render, so this is always safe.
 */
export function disposePersonalizationCache(): void {
  const all = Array.from(lruTextures.values());
  lruTextures.clear();
  for (const tex of all) tex.dispose();
  if (carbonSet) {
    const set = carbonSet;
    carbonSet = null;
    set.dispose();
  }
  if (flakeTexture) {
    flakeTexture.dispose();
    flakeTexture = null;
  }
}

export function getPersonalizationCacheStats(): { lruTextures: number; carbon: boolean; flake: boolean } {
  return { lruTextures: lruTextures.size, carbon: carbonSet !== null, flake: flakeTexture !== null };
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Carbon twill weave (256x256: albedo + normal + roughness)                  */
/* ────────────────────────────────────────────────────────────────────────── */

const CARBON_SIZE = 256;
const CARBON_CELL = 16; // 16 cells per tile; divisible by 4 so the 2/2 twill tiles seamlessly

function buildCarbonHeightField(): { height: Float32Array; warp: Uint8Array } {
  const n = CARBON_SIZE;
  const height = new Float32Array(n * n);
  const warp = new Uint8Array(n * n);
  const fiberPeriod = CARBON_CELL / 4;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const cx = (x / CARBON_CELL) | 0;
      const cy = (y / CARBON_CELL) | 0;
      const u = ((x % CARBON_CELL) + 0.5) / CARBON_CELL;
      const v = ((y % CARBON_CELL) + 0.5) / CARBON_CELL;

      // 2/2 twill: every cell has exactly one thread on top; runs of 2 cells along the diagonal.
      const p = (cx + cy) & 3;
      const warpOver = p < 2;
      const run = warpOver ? p : p - 2;
      const along = (run + (warpOver ? v : u)) / 2;
      const cross = Math.sin(Math.PI * (warpOver ? u : v));

      const fiber = 0.5 + 0.5 * Math.sin((2 * Math.PI * (warpOver ? x : y)) / fiberPeriod);
      let h = Math.pow(Math.max(cross, 0), 0.7) * (0.6 + 0.4 * Math.sin(Math.PI * along));
      h = Math.min(1, Math.max(0, h + (fiber - 0.5) * 0.06));

      const i = y * n + x;
      height[i] = h;
      warp[i] = warpOver ? 1 : 0;
    }
  }
  return { height, warp };
}

function buildCarbonTextures(): CarTextureSet {
  const n = CARBON_SIZE;
  const { height, warp } = buildCarbonHeightField();
  const hAt = (x: number, y: number): number => height[((y + n) % n) * n + ((x + n) % n)];

  const albedoC = createCanvas(n, n);
  const normalC = createCanvas(n, n);
  const roughC = createCanvas(n, n);
  const aImg = albedoC.ctx.createImageData(n, n);
  const nImg = normalC.ctx.createImageData(n, n);
  const rImg = roughC.ctx.createImageData(n, n);
  const strength = 3.2;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const o = i * 4;
      const h = height[i];

      // Albedo: very dark, warp threads catch slightly more sheen, crevices darker.
      const crevice = h < 0.22 ? 0.6 + h * 1.8 : 1;
      const base = (16 + h * 44 + (warp[i] ? 7 : 0)) * crevice;
      aImg.data[o] = base;
      aImg.data[o + 1] = base;
      aImg.data[o + 2] = base + 3;
      aImg.data[o + 3] = 255;

      // Normal (tangent space, +Y = image up).
      let nx = (hAt(x - 1, y) - hAt(x + 1, y)) * strength;
      let ny = (hAt(x, y + 1) - hAt(x, y - 1)) * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      nImg.data[o] = (nx * 0.5 + 0.5) * 255;
      nImg.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      nImg.data[o + 2] = (nz * 0.5 + 0.5) * 255;
      nImg.data[o + 3] = 255;

      // Roughness in G (three reads .g). Raised threads smoother, crevices rougher.
      const r = (0.3 + (1 - h) * 0.32) * 255;
      rImg.data[o] = r;
      rImg.data[o + 1] = r;
      rImg.data[o + 2] = r;
      rImg.data[o + 3] = 255;
    }
  }
  albedoC.ctx.putImageData(aImg, 0, 0);
  normalC.ctx.putImageData(nImg, 0, 0);
  roughC.ctx.putImageData(rImg, 0, 0);

  const albedo = makeTexture(albedoC.canvas, true, true);
  const normal = makeTexture(normalC.canvas, false, true);
  const roughness = makeTexture(roughC.canvas, false, true);
  for (const t of [albedo, normal, roughness]) t.repeat.set(6, 6);

  const set: CarTextureSet = {
    albedo,
    normal,
    roughness,
    dispose() {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
      if (carbonSet === set) carbonSet = null;
    },
  };
  return set;
}

/** Cached 256x256 carbon twill weave maps (albedo + normal + roughness). */
export function getCarbonTextures(): CarTextureSet {
  if (!carbonSet) carbonSet = buildCarbonTextures();
  return carbonSet;
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Metallic flake normal map (128x128, cached singleton)                      */
/* ────────────────────────────────────────────────────────────────────────── */

function getFlakeNormalTexture(): CanvasTexture {
  if (flakeTexture) return flakeTexture;
  const n = 128;
  const { canvas, ctx } = createCanvas(n, n);
  const img = ctx.createImageData(n, n);
  const rand = mulberry32(0xc4a53);
  for (let i = 0; i < n * n; i++) {
    let nx = (rand() - 0.5) * 1.6;
    let ny = (rand() - 0.5) * 1.6;
    let nz = 1;
    const len = Math.hypot(nx, ny, nz);
    nx /= len;
    ny /= len;
    nz /= len;
    const o = i * 4;
    img.data[o] = (nx * 0.5 + 0.5) * 255;
    img.data[o + 1] = (ny * 0.5 + 0.5) * 255;
    img.data[o + 2] = (nz * 0.5 + 0.5) * 255;
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  flakeTexture = makeTexture(canvas, false, true);
  flakeTexture.repeat.set(8, 8);
  return flakeTexture;
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Stripe textures (512x512, transparent overlay)                             */
/* ────────────────────────────────────────────────────────────────────────── */

const STRIPE_SIZE = 512;

function drawStripes(ctx: CanvasRenderingContext2D, style: StripeStyle): void {
  const S = STRIPE_SIZE;
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = '#ffffff';
  const bar = (x: number, w: number, alpha = 1): void => {
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, 0, w, S);
  };

  if (style === 'twin_center') {
    // Sleek satin-balanced dual racing stripes with razor-thin outer pin-stripes
    bar(220, 28, 0.96);
    bar(264, 28, 0.96);
    bar(208, 4, 0.80);
    bar(300, 4, 0.80);
  }
  ctx.globalAlpha = 1;
}

/**
 * Cached 512x512 white alpha-mask stripe texture. Color is applied directly via
 * the shader uniform `uStripeColor`, so switching Accent swatches never rebuilds a canvas.
 * Stripes run along the image's vertical (V) axis by default; pass axis 'u' to rotate 90°.
 */
export function getStripeTexture(
  style: StripeStyle,
  _stripeColor: ColorInput,
  axis: StripeAxis = 'v',
): CanvasTexture | null {
  if (style === 'none') return null;
  return lruGet(`stripe:${style}:mask:${axis}`, () => {
    const { canvas, ctx } = createCanvas(STRIPE_SIZE, STRIPE_SIZE);
    drawStripes(ctx, style);
    const tex = makeTexture(canvas, true, false);
    if (axis === 'u') {
      tex.center.set(0.5, 0.5);
      tex.rotation = Math.PI / 2;
    }
    return tex;
  });
}

/* ────────────────────────────────────────────────────────────────────────── */
/* License plate texture (shared 512x160 renderer)                            */
/* ────────────────────────────────────────────────────────────────────────── */

export function sanitizePlateText(text: string | undefined | null): string {
  return sanitizeUnifiedPlateText(text);
}

/** Cached crisp 512x160 license-plate texture (identical to Driver Profile preview). */
export function getPlateTexture(style: PlateStyle, plateText?: string): CanvasTexture {
  const normStyle = normalizePlateStyle(style);
  const text = sanitizeUnifiedPlateText(plateText);
  return lruGet(`plate:${normStyle}:${text}`, () => {
    const { canvas, ctx } = createCanvas(UNIFIED_PLATE_WIDTH, UNIFIED_PLATE_HEIGHT);
    drawUnifiedPlateCanvas(ctx, normStyle, text, UNIFIED_PLATE_WIDTH, UNIFIED_PLATE_HEIGHT);
    return makeTexture(canvas, true, false);
  });
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Paint materials (gloss | metallic | matte | candy | carbon)                */
/* ────────────────────────────────────────────────────────────────────────── */

interface PaintPreset {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  /** Flake normal-map strength (0 = none). */
  flake: number;
}

export const PAINT_PRESETS: Readonly<Record<PaintFinish, PaintPreset>> = {
  gloss: { metalness: 0.08, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.15, flake: 0 },
  metallic: { metalness: 0.88, roughness: 0.28, clearcoat: 0.78, clearcoatRoughness: 0.07, envMapIntensity: 1.25, flake: 0.42 },
  matte: { metalness: 0.06, roughness: 0.86, clearcoat: 0.0, clearcoatRoughness: 0.9, envMapIntensity: 0.52, flake: 0 },
  candy: { metalness: 0.76, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.015, envMapIntensity: 1.38, flake: 0.18 },
  carbon: { metalness: 0.28, roughness: 0.42, clearcoat: 0.92, clearcoatRoughness: 0.05, envMapIntensity: 1.15, flake: 0 },
};

const CARBON_TRIPLANAR_KEY = 'fx-carbon-triplanar-v1';

/**
 * Adds lightweight object-space twill weave pattern so `carbon` reads crisply even on
 * GLB body meshes that lack TEXCOORD_0 UVs (e.g. `scion_gt.glb` Object_31).
 * Compiled once and reused across all carbon-finished surfaces.
 */
function attachCarbonWeaveShader(mat: MeshPhysicalMaterial, texSet: CarTextureSet): void {
  const scaleUniform = { value: 1.0 };
  mat.userData.uCarbonScale = scaleUniform;
  mat.onBeforeCompile = (shader: ShaderParams): void => {
    shader.uniforms.uCarbonTex = { value: texSet.albedo };
    shader.uniforms.uCarbonScale = scaleUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFxCarbonPos;
varying vec3 vFxCarbonNorm;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFxCarbonPos = position;
vFxCarbonNorm = normalize(normal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uCarbonTex;
uniform float uCarbonScale;
varying vec3 vFxCarbonPos;
varying vec3 vFxCarbonNorm;`,
      )
      .replace(
        '#include <map_fragment>',
        `{
  vec3 cW = abs(vFxCarbonNorm);
  cW = pow(cW, vec3(4.0));
  cW /= max(cW.x + cW.y + cW.z, 1e-4);
  vec3 cX = texture2D(uCarbonTex, vFxCarbonPos.yz * uCarbonScale).rgb;
  vec3 cY = texture2D(uCarbonTex, vFxCarbonPos.xz * uCarbonScale).rgb;
  vec3 cZ = texture2D(uCarbonTex, vFxCarbonPos.xy * uCarbonScale).rgb;
  vec3 cWeave = cX * cW.x + cY * cW.y + cZ * cW.z;
  // Crisp dark graphite 2/2 twill contrast without washing into flat grey
  diffuseColor.rgb = mix(vec3(0.032, 0.035, 0.042), vec3(0.24, 0.258, 0.285), clamp(cWeave.r * 3.1, 0.0, 1.0));
}`,
      );
  };
  mat.customProgramCacheKey = (): string => CARBON_TRIPLANAR_KEY;
  mat.needsUpdate = true;
}

/** Creates a fully configured paint material for a finish (cached maps + one-time shader hooks). */
export function createPaintMaterial(
  finish: PaintFinish,
  primaryHex: ColorInput,
): MeshPhysicalMaterial {
  const safeFinish = normalizePaintFinish(finish);
  const p = PAINT_PRESETS[safeFinish];
  const mat = new MeshPhysicalMaterial({
    metalness: p.metalness,
    roughness: p.roughness,
    clearcoat: p.clearcoat,
    clearcoatRoughness: p.clearcoatRoughness,
    envMapIntensity: p.envMapIntensity,
  });
  mat.name = `fx_paint_${safeFinish}`;
  mat.userData.fxFinish = safeFinish;

  if (p.flake > 0) {
    mat.normalMap = getFlakeNormalTexture();
    mat.normalScale = new Vector2(p.flake, p.flake);
  }
  if (safeFinish === 'carbon') {
    const set = getCarbonTextures();
    mat.map = null;
    mat.normalMap = null;
    mat.roughnessMap = null;
    attachCarbonWeaveShader(mat, set);
  }
  setPaintColors(mat, safeFinish, primaryHex);
  return mat;
}

/** Mutates paint colors in place (zero shader recompiles). */
export function setPaintColors(
  material: MeshPhysicalMaterial,
  finish: PaintFinish,
  primaryHex: ColorInput,
): void {
  const safeFinish = normalizePaintFinish(finish);
  const primary = toColor(primaryHex);
  switch (safeFinish) {
    case 'carbon':
      material.color.set(0xffffff);
      break;
    case 'candy': {
      // Deeper, hyper-saturated tint over a metallic base reads as rich wet candy lacquer.
      const hsl = { h: 0, s: 0, l: 0 };
      primary.getHSL(hsl);
      material.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.18 + 0.16), Math.min(0.48, Math.max(0.24, hsl.l * 0.92)));
      break;
    }
    case 'matte': {
      // Slightly lifted albedo so matte stays rich & readable without crushing into pure black.
      const hsl = { h: 0, s: 0, l: 0 };
      primary.getHSL(hsl);
      material.color.setHSL(hsl.h, hsl.s * 0.88, Math.min(0.86, Math.max(0.08, hsl.l)));
      break;
    }
    default:
      material.color.copy(primary);
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Sub-part material factories                                                */
/* ────────────────────────────────────────────────────────────────────────── */

export const CALIPER_COLORS: Readonly<Record<CaliperColor, string>> = {
  red: '#e10600',
  yellow: '#ffd000',
  cyan: '#00c8ff',
  orange: '#ff6a00',
  silver: '#c8cdd5',
};

export function createCaliperMaterial(color: CaliperColor): MeshPhysicalMaterial {
  const mat = new MeshPhysicalMaterial({
    color: CALIPER_COLORS[color],
    metalness: 0.9,
    roughness: 0.26,
    clearcoat: 0.8,
    clearcoatRoughness: 0.06,
  });
  mat.name = `fx_caliper_${color}`;
  return mat;
}

interface GlassPreset {
  color: string;
  opacity: number;
  metalness: number;
  roughness: number;
  envMapIntensity: number;
}

export const WINDOW_TINT_PRESETS: Readonly<Record<WindowTint, GlassPreset>> = {
  stock: { color: '#1b222c', opacity: 0.48, metalness: 0.35, roughness: 0.05, envMapIntensity: 1.15 },
  smoke: { color: '#10141a', opacity: 0.72, metalness: 0.42, roughness: 0.04, envMapIntensity: 1.65 },
  limo: { color: '#020304', opacity: 0.96, metalness: 0.30, roughness: 0.03, envMapIntensity: 1.35 },
  mirror: { color: '#d8e2ee', opacity: 0.96, metalness: 1.0, roughness: 0.02, envMapIntensity: 3.10 },
};

/** Cheap tinted glass (alpha blend; deliberately avoids `transmission` on mobile). */
export function createWindowMaterial(tint: WindowTint): MeshStandardMaterial {
  const safeTint = normalizeWindowTint(tint);
  const p = WINDOW_TINT_PRESETS[safeTint];
  const mat = new MeshStandardMaterial({
    color: p.color,
    metalness: p.metalness,
    roughness: p.roughness,
    opacity: p.opacity,
    envMapIntensity: p.envMapIntensity,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  mat.name = `fx_glass_${safeTint}`;
  return mat;
}

export interface RimPreset {
  color: string;
  metalness: number;
  roughness: number;
  envMapIntensity: number;
}

export const RIM_FINISH_PRESETS: Readonly<Record<Exclude<RimFinish, 'stock' | 'body_matched'>, RimPreset>> = {
  chrome: { color: '#f8fafc', metalness: 1.0, roughness: 0.07, envMapIntensity: 2.55 },
  bronze: { color: '#c98a42', metalness: 0.90, roughness: 0.22, envMapIntensity: 1.95 },
  gunmetal: { color: '#5a6575', metalness: 0.90, roughness: 0.26, envMapIntensity: 1.65 },
  satin_black: { color: '#1f242c', metalness: 0.72, roughness: 0.42, envMapIntensity: 0.95 },
};

/**
 * Rim material. For 'body_matched' pass the live paint material to share it
 * (colors then follow the body automatically).
 */
export function createRimMaterial(
  finish: RimFinish,
  bodyPaint?: MeshPhysicalMaterial,
): MeshStandardMaterial | MeshPhysicalMaterial {
  const safeFinish = normalizeRimFinish(finish);
  if (safeFinish === 'body_matched') {
    return bodyPaint ?? createPaintMaterial('gloss', '#888888');
  }
  const p = RIM_FINISH_PRESETS[safeFinish === 'stock' ? 'gunmetal' : safeFinish];
  const mat = new MeshStandardMaterial({
    color: p.color,
    metalness: p.metalness,
    roughness: p.roughness,
    envMapIntensity: p.envMapIntensity,
  });
  mat.name = `fx_rim_${safeFinish}`;
  return mat;
}

export interface DrlPreset {
  color: string;
  emissive: string;
  intensity: number;
}

export const DRL_TINT_PRESETS: Readonly<Record<DrlTint, DrlPreset>> = {
  white: { color: '#eef5ff', emissive: '#e6f2ff', intensity: 1.60 },
  gt3_yellow: { color: '#ffd026', emissive: '#ffa800', intensity: 2.20 },
  ice_blue: { color: '#38c8ff', emissive: '#00aaff', intensity: 2.40 },
};

export function createDrlMaterial(tint: DrlTint, translucentLens = false): MeshStandardMaterial {
  const p = DRL_TINT_PRESETS[tint];
  const mat = new MeshStandardMaterial({
    color: p.color,
    emissive: p.emissive,
    // Crisp optical DRL color on both headlight lens covers and internal emitters (never invisible/washed out)
    emissiveIntensity: translucentLens ? p.intensity * 0.85 : p.intensity,
    roughness: translucentLens ? 0.08 : 0.20,
    metalness: 0.06,
    transparent: translucentLens,
    opacity: translucentLens ? (tint === 'white' ? 0.38 : 0.68) : 1.0,
    depthWrite: !translucentLens,
    side: translucentLens ? DoubleSide : FrontSide,
    toneMapped: false,
  });
  mat.name = translucentLens ? `fx_drl_lens_${tint}` : `fx_drl_${tint}`;
  return mat;
}

export function createGlossBlackMaterial(): MeshPhysicalMaterial {
  const mat = new MeshPhysicalMaterial({
    color: '#050506',
    metalness: 0.2,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
  });
  mat.name = 'fx_gloss_black';
  return mat;
}

/** Applies unified plate texture + calibrated roughness/metalness/emissiveIntensity (zero shader recompile when maps are already bound). */
export function applyPlateTexture(
  material: MeshStandardMaterial,
  style: PlateStyle,
  plateText?: string,
): void {
  const meta = getUnifiedPlateMeta(style);
  const tex = getPlateTexture(meta.id, plateText);
  const hadBothMaps = Boolean(material.map) && Boolean(material.emissiveMap);
  material.map = tex;
  material.emissiveMap = tex;
  material.emissive.setHex(0xffffff);
  material.emissiveIntensity = meta.emissiveIntensity;
  material.roughness = meta.roughness;
  material.metalness = meta.metalness;
  if (!hadBothMaps) {
    material.needsUpdate = true;
  }
}

export function createPlateMaterial(style: PlateStyle, plateText?: string): MeshStandardMaterial {
  const mat = new MeshStandardMaterial();
  mat.name = 'fx_plate';
  applyPlateTexture(mat, style, plateText);
  return mat;
}

export interface StripeProjectionUniforms {
  uStripeMode: { value: number }; // kept for compatibility (0 = top twin_center)
  uCarMin: { value: Vector3 };
  uCarSize: { value: Vector3 };
}

/**
 * Stripe overlay: projects the cached 512x512 twin_center stripe CanvasTexture strictly
 * onto upward-facing hood, roof, and trunk panels (masking out front grille, lower bumper
 * lip, rear fascia edge, and vertical sides). Works even when GLB body meshes lack UVs.
 */
export function createStripeOverlayMaterial(
  texture: CanvasTexture,
  color: ColorInput,
  sharedUniforms?: StripeProjectionUniforms,
  meshToCarMatrix?: Matrix4,
): MeshStandardMaterial {
  const initialCol = toColor(color);
  const mat = new MeshStandardMaterial({
    map: texture,
    color: initialCol,
    transparent: true,
    depthWrite: false,
    metalness: 0.02,
    roughness: 0.42,
    envMapIntensity: 0.18,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  mat.name = 'fx_stripe_overlay';
  const modeU = sharedUniforms?.uStripeMode ?? { value: 0 };
  const minU = sharedUniforms?.uCarMin ?? { value: new Vector3(-0.005, 0, -0.01) };
  const sizeU = sharedUniforms?.uCarSize ?? { value: new Vector3(0.01, 0.006, 0.02) };
  const stripeColU = { value: initialCol.clone() };
  const m2cU = { value: meshToCarMatrix ? meshToCarMatrix.clone() : new Matrix4() };
  mat.userData.uStripeMode = modeU;
  mat.userData.uCarMin = minU;
  mat.userData.uCarSize = sizeU;
  mat.userData.uStripeColor = stripeColU;
  mat.userData.uMeshToCar = m2cU;

  mat.onBeforeCompile = (shader: ShaderParams): void => {
    shader.uniforms.uStripeMode = modeU;
    shader.uniforms.uCarMin = minU;
    shader.uniforms.uCarSize = sizeU;
    shader.uniforms.uStripeColor = stripeColU;
    shader.uniforms.uMeshToCar = m2cU;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mat4 uMeshToCar;
varying vec3 vFxStripeCarPos;
varying vec3 vFxStripeCarNorm;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFxStripeCarPos = (uMeshToCar * vec4(position, 1.0)).xyz;
vFxStripeCarNorm = normalize((uMeshToCar * vec4(normal, 0.0)).xyz + vec3(0.0, 1e-6, 0.0));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uStripeMode;
uniform vec3 uCarMin;
uniform vec3 uCarSize;
uniform vec3 uStripeColor;
varying vec3 vFxStripeCarPos;
varying vec3 vFxStripeCarNorm;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
{
  vec3 sSafe = max(uCarSize, vec3(1e-5));
  vec3 sN = clamp((vFxStripeCarPos - uCarMin) / sSafe, 0.0, 1.0);
  vec2 topUv = vec2(sN.x, sN.z);
  // Strictly upward-facing hood / roof / trunk panels only (never front grille, splitter, or lower bumper lip)
  float topMask = smoothstep(0.56, 0.80, vFxStripeCarNorm.y);
  float heightMask = smoothstep(0.32, 0.44, sN.y);
  float noseRearMask = smoothstep(0.04, 0.10, sN.z) * (1.0 - smoothstep(0.88, 0.95, sN.z));
  float sAlpha = texture2D(map, topUv).a * topMask * heightMask * noseRearMask;
  diffuseColor.rgb = uStripeColor;
  diffuseColor.a *= sAlpha;
}
#endif`,
      );
  };
  mat.customProgramCacheKey = (): string => 'fx-stripe-planar-v4';
  return mat;
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Nitro flame palettes                                                       */
/* ────────────────────────────────────────────────────────────────────────── */

export interface NitroFlamePreset {
  core: string;
  mid: string;
  outer: string;
  /** Handy for UI swatches. */
  swatch: string;
}

export const NITRO_FLAME_PRESETS: Readonly<Record<NitroFlameColor, NitroFlamePreset>> = {
  blue: { core: '#dbeafe', mid: '#2563eb', outer: '#1e3a8a', swatch: '#2563eb' },
  purple: { core: '#f8eaff', mid: '#b93dff', outer: '#5b0ee0', swatch: '#a840ff' },
  gold: { core: '#fef9c3', mid: '#f59e0b', outer: '#c2410c', swatch: '#f59e0b' },
  emerald: { core: '#dcfce7', mid: '#16a34a', outer: '#065f46', swatch: '#16a34a' },
};

export interface NitroFlamePalette {
  core: Color;
  mid: Color;
  outer: Color;
}

export function getNitroFlameColors(color: NitroFlameColor): NitroFlamePalette {
  const p = NITRO_FLAME_PRESETS[color];
  return { core: new Color(p.core), mid: new Color(p.mid), outer: new Color(p.outer) };
}

/** Recolors any flame layers (sprites, particle materials, etc.) exposing a `color`. */
export function applyNitroFlameColor(
  layers: { core?: { color: Color }; mid?: { color: Color }; outer?: { color: Color } },
  color: NitroFlameColor,
): void {
  const pal = getNitroFlameColors(color);
  layers.core?.color.copy(pal.core);
  layers.mid?.color.copy(pal.mid);
  layers.outer?.color.copy(pal.outer);
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Mesh-name heuristics                                                       */
/* ────────────────────────────────────────────────────────────────────────── */

type Classified = CarZone | 'ignore';

const RX = {
  // Strict non-body denylist checked BEFORE any zone classification or fallback paint assignment.
  hardExclude:
    /shadow|shadow[-_ ]?plane|contact[-_ ]?ao|contact[-_ ]?shadow|floor[-_ ]?pool|pool|halo|glow|neon|underbody|undercar|underside|ground|floor|plane|quad|turntable|pedestal|decal|spoiler|wing|customspoiler|carbonlip|gtprodual|endplate|strut|billet|aeroaccent|splitter|diffuser|exhaust|muffler|pipe|nozzle|tire|tyre|rubber|padanga|widetire|wheel\.009|wheel\.010|wheel\.007|misc(\.|$)|disc|rotor|interior|seat|steer|dash|engine|bottom|chassis[-_ ]?ao|customrim[-_ ]?backing|customrim[-_ ]?neoncyanring/,
  caliper: /calip|brake[-_ ]?cal/,
  ignore:
    /tire|tyre|rubber|padanga|wheel\.009|wheel\.010|wheel\.007|misc(\.|$)|disc|rotor|brake(?![-_ ]?light)|interior|seat|steer|dash|exhaust|muffler|engine|underbody|undercar|underside|bottom|grille|grill|vent|wiper|spoiler|wing|splitter|diffuser|carbon|plastic|shadow|contact|pool|halo|glow|neon|ground|floor|plane|quad|decal|turntable|pedestal/,
  plate: /licen[sc]e|number[-_ ]?plate|registration|plate/,
  // Rear/tail/brake/reverse/mirror glass must NEVER be tinted by Window Tint or DRL
  glassExclude: /mirror|redglass|glass[-_ ]?red|detail[-_ ]?glass[-_ ]?red|tail[-_ ]?light[-_ ]?glass|taillight[-_ ]?glass|brake[-_ ]?lamp|reverse[-_ ]?light|black[-_ ]?glass|int[-_ ]?glass/,
  // Front headlight/DRL lenses & strips (excludes tail/rear/brake/reverse/interior)
  drl: /drl|daytime|running[-_ ]?light|head[-_ ]?(light|lamp)[-_ ]?(glass|lens|cover|strip)?|projector[-_ ]?glass|left[-_ ]?front[-_ ]?light|right[-_ ]?front[-_ ]?light|lightd[-_ ]?material|lighta[-_ ]?material|glass2|ligth[-_ ]?glass/,
  drlExclude: /tail|rear|brake|reverse|redglass|glass[-_ ]?red|detail[-_ ]?glass[-_ ]?red|interior|inside[-_ ]?black|inside[-_ ]?glass/,
  light: /tail|lamp|light|indicator|signal|reflector|lens|reverse_light|emissive/,
  glass: /window|windshield|windscreen|wind[-_ ]?shield|canopy|visor|car[-_ ]?glass|glass[-_ ]?translucent|glass[-_ ]?gray|glass/,
  rim: /rim|wheel|alloy|spoke|hubcap|hub/,
  roof: /roof|sunroof|moonroof/,
  hood: /hood|bonnet/,
  body: /body|paint|shell|panel|door|fender|bumper|trunk|boot|quarter|skirt|sill/,
} as const;

const ZONE_NAMES: ReadonlySet<string> = new Set(['body', 'roof', 'hood', 'rim', 'caliper', 'glass', 'plate', 'drl', 'ignore']);

function isHardExcludedObject(mesh: Mesh, material: Material, root: Object3D): boolean {
  if (
    mesh.userData?.isContactShadow ||
    mesh.userData?.isContactShadowRig ||
    mesh.userData?.carZone === 'ignore' ||
    material.userData?.isContactShadow ||
    material.userData?.carZone === 'ignore'
  ) {
    return true;
  }
  const matName = String(material.name || '').toLowerCase();
  if (matName && RX.hardExclude.test(matName)) return true;

  const meshName = String(mesh.name || '').toLowerCase();
  if (meshName && RX.hardExclude.test(meshName)) return true;

  let parent: Object3D | null = mesh.parent;
  while (parent && parent !== root) {
    if (parent.userData?.isContactShadowRig || parent.userData?.isContactShadow || parent.userData?.carZone === 'ignore') {
      return true;
    }
    const pName = String(parent.name || '').toLowerCase();
    if (pName && RX.hardExclude.test(pName)) return true;
    parent = parent.parent;
  }

  // Never let transparent depthWrite:false shadow/decal/glow MeshBasicMaterials be overridden
  if ((material as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial) {
    if (material.transparent || material.depthWrite === false || matName.includes('shadow') || meshName.includes('shadow')) {
      return true;
    }
  }
  if (
    material.transparent &&
    material.depthWrite === false &&
    !RX.glass.test(matName) &&
    !RX.glass.test(meshName) &&
    !RX.drl.test(matName) &&
    !RX.drl.test(meshName)
  ) {
    return true;
  }
  return false;
}

function classifyName(raw: string): Classified | null {
  const n = raw.toLowerCase();
  if (!n) return null;
  if (RX.hardExclude.test(n)) return 'ignore';
  if (RX.caliper.test(n)) return 'caliper';
  if (RX.ignore.test(n)) return 'ignore';
  if (RX.plate.test(n)) return 'plate';
  if (RX.drl.test(n) && !RX.drlExclude.test(n)) return 'drl';
  if (RX.glassExclude.test(n)) return 'ignore';
  if (RX.light.test(n)) return 'ignore';
  if (RX.glass.test(n)) return 'glass';
  if (RX.rim.test(n)) return 'rim';
  if (RX.roof.test(n)) return 'roof';
  if (RX.hood.test(n)) return 'hood';
  if (RX.body.test(n)) return 'body';
  return null;
}

function explicitZone(value: unknown): Classified | null {
  return typeof value === 'string' && ZONE_NAMES.has(value) ? (value as Classified) : null;
}

/**
 * Classify a material slot. Order: hard non-body denylist (contact shadows, ground planes,
 * custom wings/spoilers, tyres, exhausts, lights) → explicit `userData.carZone` override
 * (mesh or material) → material name → mesh name → up to 3 ancestor names
 * → non-shadow transparent/transmission material flags (⇒ glass).
 */
function classifySlot(mesh: Mesh, material: Material, root: Object3D): Classified | null {
  if (isHardExcludedObject(mesh, material, root)) return 'ignore';

  const forced = explicitZone(material.userData?.carZone) ?? explicitZone(mesh.userData?.carZone);
  if (forced) return forced;

  const byMaterial = classifyName(material.name);
  if (byMaterial) return byMaterial;
  const byMesh = classifyName(mesh.name);
  if (byMesh) return byMesh;

  let parent = mesh.parent;
  for (let depth = 0; parent && parent !== root && depth < 3; depth++) {
    const byParent = classifyName(parent.name);
    if (byParent) return byParent;
    parent = parent.parent;
  }

  const phys = material as MeshPhysicalMaterial;
  const isBasic = Boolean((material as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial);
  const matName = String(material.name || '').toLowerCase();
  const meshName = String(mesh.name || '').toLowerCase();
  if (RX.glassExclude.test(matName) || RX.glassExclude.test(meshName) || RX.light.test(matName) || RX.light.test(meshName)) {
    return null;
  }
  if (!isBasic && ((material.transparent && material.depthWrite !== false && material.opacity < 0.95) || (phys.transmission ?? 0) > 0)) {
    return 'glass';
  }
  return null;
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Personalization controller                                                 */
/* ────────────────────────────────────────────────────────────────────────── */

interface SlotTarget {
  mesh: Mesh;
  slot: number; // index into material array, or 0 for single material
  zone: CarZone;
}

const REPORT_ZONES: readonly CarZone[] = ['body', 'roof', 'hood', 'rim', 'caliper', 'glass', 'plate', 'drl'];
const ALL_FINISHES: readonly PaintFinish[] = ['gloss', 'metallic', 'matte', 'candy', 'carbon'];
const FX_FLAG = '__carFx';

function isMesh(obj: Object3D): obj is Mesh {
  return (obj as Mesh).isMesh === true;
}

function stripUndefined<T extends object>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(obj) as (keyof T)[]) {
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  return out;
}

function scanSlots(root: Object3D): SlotTarget[] {
  root.updateWorldMatrix(true, true);
  const targets: SlotTarget[] = [];
  const unclassified: { mesh: Mesh; slot: number; radius: number }[] = [];
  const scale = new Vector3();
  let maxRadius = 0;

  root.traverse((obj) => {
    if (!isMesh(obj) || !obj.visible || obj.userData[FX_FLAG]) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat, slot) => {
      if (!mat || mat.visible === false) return;
      if (mat.transparent && (mat.opacity ?? 1) < 0.05) return;
      const zone = classifySlot(obj, mat, root);
      if (zone === 'ignore') return;
      if (zone) {
        targets.push({ mesh: obj, slot, zone });
      } else {
        // Only opaque Standard/Physical non-excluded meshes are eligible for fallback body classification.
        const isBasic = Boolean((mat as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial);
        if (isBasic || mat.transparent || mat.depthWrite === false || isHardExcludedObject(obj, mat, root)) {
          return;
        }
        if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
        obj.getWorldScale(scale);
        const r = (obj.geometry.boundingSphere?.radius ?? 0) * Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
        maxRadius = Math.max(maxRadius, r);
        unclassified.push({ mesh: obj, slot, radius: r });
      }
    });
  });

  // Fallback: if no paintable body was recognised, treat the large unnamed opaque meshes as body.
  const hasBody = targets.some((t) => t.zone === 'body' || t.zone === 'roof' || t.zone === 'hood');
  if (!hasBody) {
    for (const u of unclassified) {
      if (u.radius >= maxRadius * 0.6) targets.push({ mesh: u.mesh, slot: u.slot, zone: 'body' });
    }
  }
  return targets;
}

function buildCapabilities(targets: SlotTarget[]): CarPersonalizationCapabilities {
  const has = (z: CarZone): boolean => targets.some((t) => t.zone === z);
  return {
    body: has('body'),
    roof: has('roof'),
    hood: has('hood'),
    rim: has('rim'),
    caliper: has('caliper'),
    glass: has('glass'),
    plate: has('plate'),
    drl: has('drl'),
  };
}

const capabilitiesCache = new WeakMap<Object3D, CarPersonalizationCapabilities>();

/**
 * Pure read-only inspection reporting which personalization zones exist as separable
 * meshes/materials inside a loaded car model (zero material mutation, zero shader compile).
 * Cached per Object3D root to eliminate repeated full-hierarchy traversals on tab switches.
 */
export function inspectCarPersonalizationCapabilities(root: Object3D | null | undefined): CarPersonalizationCapabilities {
  if (!root) {
    return {
      body: false,
      roof: false,
      hood: false,
      rim: false,
      caliper: false,
      glass: false,
      plate: false,
      drl: false,
    };
  }
  const cached = capabilitiesCache.get(root);
  if (cached) return { ...cached };
  const caps = buildCapabilities(scanSlots(root));
  capabilitiesCache.set(root, caps);
  return { ...caps };
}

class CarPersonalization implements CarPersonalizationHandle {
  config: Required<CarPersonalizationConfig>;
  report: PersonalizationReport = { applied: {}, missing: [] };
  capabilities: CarPersonalizationCapabilities = {
    body: false,
    roof: false,
    hood: false,
    rim: false,
    caliper: false,
    glass: false,
    plate: false,
    drl: false,
  };

  private readonly root: Object3D;
  private readonly targets: SlotTarget[] = [];
  private readonly originals = new Map<Mesh, Material | Material[]>();
  private readonly overlays = new Map<Mesh, Mesh>();
  private readonly overlayMats: MeshStandardMaterial[] = [];
  private readonly meshToCarMats = new Map<Mesh, Matrix4>();
  private readonly materials = new Map<string, Material>();
  private readonly stripeUniforms: StripeProjectionUniforms = {
    uStripeMode: { value: 0 },
    uCarMin: { value: new Vector3(-0.005, 0, -0.01) },
    uCarSize: { value: new Vector3(0.01, 0.006, 0.02) },
  };
  private carbonScaleValue = 1.0;
  private factoryBodyColor = new Color(0x888888);
  private plateText: string;
  private disposed = false;

  constructor(root: Object3D, config: CarPersonalizationConfig, driver?: DriverProfileLike) {
    this.root = root;
    const raw = { ...DEFAULT_PERSONALIZATION, ...stripUndefined(config) };
    this.config = {
      ...raw,
      primaryHex: raw.primaryHex ?? null,
      finish: normalizePaintFinish(raw.finish),
      stripe: normalizeStripeStyle(raw.stripe),
      windowTint: normalizeWindowTint(raw.windowTint),
      rimFinish: normalizeRimFinish(raw.rimFinish),
      plateStyle: normalizePlateStyle(String(raw.plateStyle || 'classic_white')),
    };
    this.plateText = sanitizePlateText(driver?.plateText);
    this.scan();
    this.apply();
  }

  private hasBodyUv = true;

  /* ── scanning ── */

  private scan(): void {
    const found = scanSlots(this.root);
    this.targets.push(...found);
    this.capabilities = buildCapabilities(this.targets);

    const invRoot = new Matrix4().copy(this.root.matrixWorld).invert();
    const carBodyBox = new Box3();
    const tmpBox = new Box3();
    let maxRawBodySpan = 0;
    let capturedFactoryColor = false;
    let anyBodyUv = false;
    let sawBodyMesh = false;

    for (const t of this.targets) {
      if (!this.originals.has(t.mesh)) this.originals.set(t.mesh, t.mesh.material);
      const orig = this.originals.get(t.mesh);
      const origSlotMat = Array.isArray(orig) ? orig[t.slot] : orig;
      if (
        !capturedFactoryColor &&
        t.zone === 'body' &&
        origSlotMat &&
        (origSlotMat as MeshStandardMaterial).color
      ) {
        this.factoryBodyColor.copy((origSlotMat as MeshStandardMaterial).color);
        capturedFactoryColor = true;
      }
      if (t.zone === 'body' || t.zone === 'hood' || t.zone === 'roof') {
        if (t.zone === 'body') {
          sawBodyMesh = true;
          if (t.mesh.geometry?.attributes?.uv) anyBodyUv = true;
        }
        const m2c = new Matrix4().multiplyMatrices(invRoot, t.mesh.matrixWorld);
        this.meshToCarMats.set(t.mesh, m2c);
        if (!t.mesh.geometry.boundingBox) t.mesh.geometry.computeBoundingBox();
        if (t.mesh.geometry.boundingBox) {
          tmpBox.copy(t.mesh.geometry.boundingBox).applyMatrix4(m2c);
          carBodyBox.union(tmpBox);
          const rawSz = t.mesh.geometry.boundingBox.getSize(new Vector3());
          maxRawBodySpan = Math.max(maxRawBodySpan, rawSz.x, rawSz.y, rawSz.z);
        }
      }
    }
    this.hasBodyUv = !sawBodyMesh || anyBodyUv;

    if (!carBodyBox.isEmpty()) {
      const sz = carBodyBox.getSize(new Vector3());
      this.stripeUniforms.uCarMin.value.copy(carBodyBox.min);
      this.stripeUniforms.uCarSize.value.set(
        Math.max(1e-4, sz.x),
        Math.max(1e-4, sz.y),
        Math.max(1e-4, sz.z),
      );
    }
    // Calibrate carbon twill weave to ~18 repeats along the car body's longest raw dimension
    if (maxRawBodySpan > 1e-4) {
      this.carbonScaleValue = 18.0 / maxRawBodySpan;
    }
  }

  /* ── material store (owned by this instance) ── */

  private owned<T extends Material>(key: string, make: () => T): T {
    let m = this.materials.get(key) as T | undefined;
    if (!m) {
      m = make();
      this.materials.set(key, m);
    }
    return m;
  }

  private paint(finish: PaintFinish): MeshPhysicalMaterial {
    const safeFinish = normalizePaintFinish(finish);
    const resolvedHex = this.config.primaryHex ?? this.factoryBodyColor;
    const matKey = this.hasBodyUv ? `paint:${safeFinish}` : `paint_nouv:${safeFinish}`;
    const mat = this.owned(matKey, () => {
      const m = createPaintMaterial(safeFinish, resolvedHex);
      if (!this.hasBodyUv && m.normalMap) {
        // Meshes without TEXCOORD_0 (e.g. scion_gt Object_31) produce NaN TBN derivatives
        // when normalMap is sampled on Adreno/Mali WebGL2 — keep normalMap strictly null!
        m.normalMap = null;
        m.needsUpdate = true;
      }
      return m;
    });
    if (safeFinish === 'carbon' && mat.userData?.uCarbonScale) {
      (mat.userData.uCarbonScale as { value: number }).value = this.carbonScaleValue;
    }
    setPaintColors(mat, safeFinish, resolvedHex);
    return mat;
  }

  private secondary(kind: SecondaryZoneFinish, origMat?: Material): Material {
    if (kind === 'gloss_black') return this.owned('gloss_black', createGlossBlackMaterial);
    if (kind === 'carbon') return this.paint('carbon');
    if (this.config.primaryHex == null && this.config.finish === 'gloss' && origMat) return origMat;
    return this.paint(this.config.finish);
  }

  private materialFor(zone: CarZone, origMat?: Material): Material {
    const c = this.config;
    switch (zone) {
      case 'body':
        // Preserve authentic GLB factory paint material when user has not overridden color or finish!
        if (c.primaryHex == null && c.finish === 'gloss' && origMat) return origMat;
        return this.paint(c.finish);
      case 'roof':
        return this.secondary(c.roofZone, origMat);
      case 'hood':
        return this.secondary(c.hoodZone, origMat);
      case 'rim':
        // Keep stock/custom GLB wheel signature materials intact unless user explicitly picks a rim finish
        if (c.rimFinish === 'stock' && origMat) return origMat;
        return c.rimFinish === 'body_matched'
          ? this.paint(c.finish)
          : this.owned(`rim:${c.rimFinish}`, () => createRimMaterial(c.rimFinish));
      case 'caliper':
        return this.owned(`caliper:${c.caliperColor}`, () => createCaliperMaterial(c.caliperColor));
      case 'glass':
        // Preserve sleek dark metallic factory GLB windows on 'stock' (never overwrite with milky clear blue!)
        if (c.windowTint === 'stock' && origMat) return origMat;
        return this.owned(`glass:${c.windowTint}`, () => createWindowMaterial(c.windowTint));
      case 'drl': {
        if (c.drlTint === 'white' && origMat) return origMat;
        const isLens = Boolean(
          origMat && (origMat.transparent || origMat.opacity < 0.99 || /glass|lens|cover/i.test(origMat.name || '')),
        );
        const key = isLens ? `drl_lens:${c.drlTint}` : `drl:${c.drlTint}`;
        return this.owned(key, () => createDrlMaterial(c.drlTint, isLens));
      }
      case 'plate': {
        const mat = this.owned('plate', () => createPlateMaterial(c.plateStyle, this.plateText));
        applyPlateTexture(mat, c.plateStyle, this.plateText);
        return mat;
      }
    }
  }

  /* ── apply ── */

  private apply(): void {
    if (this.disposed) return;
    const counts: Partial<Record<CarZone, number>> = {};
    const pending = new Map<Mesh, Material[]>();

    for (const t of this.targets) {
      const orig = this.originals.get(t.mesh);
      if (!orig) continue;
      const origSlotMat = Array.isArray(orig) ? orig[t.slot] : orig;
      if (!origSlotMat || isHardExcludedObject(t.mesh, origSlotMat, this.root)) continue;
      let arr = pending.get(t.mesh);
      if (!arr) {
        arr = Array.isArray(orig) ? orig.slice() : [orig];
        pending.set(t.mesh, arr);
      }
      arr[t.slot] = this.materialFor(t.zone, origSlotMat);
      counts[t.zone] = (counts[t.zone] ?? 0) + 1;
    }
    for (const [mesh, arr] of pending) {
      const orig = this.originals.get(mesh);
      if (Array.isArray(orig)) {
        const curArr = Array.isArray(mesh.material) ? mesh.material : null;
        let diff = !curArr || curArr.length !== arr.length;
        if (!diff && curArr) {
          for (let i = 0; i < arr.length; i++) {
            if (curArr[i] !== arr[i]) {
              diff = true;
              break;
            }
          }
        }
        if (diff) mesh.material = arr;
      } else if (mesh.material !== arr[0]) {
        mesh.material = arr[0];
      }
    }

    this.applyStripes();

    const missing = REPORT_ZONES.filter((z) => {
      if (counts[z]) return false;
      if (z === 'roof') return this.config.roofZone !== 'body';
      if (z === 'hood') return this.config.hoodZone !== 'body';
      return true;
    });
    this.report = { applied: counts, missing };
  }

  private applyStripes(): void {
    const c = this.config;
    const tex = getStripeTexture(c.stripe, c.stripeColor, c.stripeAxis);
    if (!tex) {
      for (const o of this.overlays.values()) o.visible = false;
      return;
    }
    this.stripeUniforms.uStripeMode.value = 0;
    const stripeCol = toColor(c.stripeColor);
    for (const om of this.overlayMats) {
      om.map = tex;
      om.color.copy(stripeCol);
      const uCol = om.userData?.uStripeColor as { value: Color } | undefined;
      if (uCol?.value) uCol.value.copy(stripeCol);
    }

    const matByTransform = new Map<string, MeshStandardMaterial>();
    for (const om of this.overlayMats) {
      const k = typeof om.userData?.__m2cKey === 'string' ? om.userData.__m2cKey : '';
      if (k && !matByTransform.has(k)) matByTransform.set(k, om);
    }
    const seen = new Set<Mesh>();
    for (const t of this.targets) {
      if (t.zone !== 'body' && t.zone !== 'hood' && t.zone !== 'roof') continue;
      if ((t.mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh) continue;
      if (!t.mesh.visible) continue;
      if (seen.has(t.mesh)) continue;
      seen.add(t.mesh);
      let overlay = this.overlays.get(t.mesh);
      if (!overlay) {
        const m2c = this.meshToCarMats.get(t.mesh) ?? new Matrix4();
        const el = m2c.elements;
        const m2cKey = `${Math.round(el[0] * 100)}_${Math.round(el[5] * 100)}_${Math.round(el[10] * 100)}_${Math.round(el[12] * 1000)}_${Math.round(el[13] * 1000)}_${Math.round(el[14] * 1000)}`;
        let sharedMat = matByTransform.get(m2cKey);
        if (!sharedMat) {
          sharedMat = createStripeOverlayMaterial(tex, stripeCol, this.stripeUniforms, m2c);
          sharedMat.userData.__m2cKey = m2cKey;
          matByTransform.set(m2cKey, sharedMat);
          this.overlayMats.push(sharedMat);
        }
        overlay = new Mesh(t.mesh.geometry, sharedMat);
        overlay.name = `${t.mesh.name || 'mesh'}__stripe`;
        overlay.userData[FX_FLAG] = true;
        overlay.userData.carZone = 'ignore';
        overlay.renderOrder = t.mesh.renderOrder + 1;
        overlay.frustumCulled = t.mesh.frustumCulled;
        overlay.castShadow = false;
        overlay.receiveShadow = false;
        t.mesh.add(overlay);
        this.overlays.set(t.mesh, overlay);
      }
      overlay.visible = true;
    }
    for (const [mesh, o] of this.overlays) if (!seen.has(mesh)) o.visible = false;
  }

  /* ── public API ── */

  update(patch: Partial<CarPersonalizationConfig>, driver?: DriverProfileLike): PersonalizationReport {
    const merged = { ...this.config, ...stripUndefined(patch) };
    this.config = {
      ...merged,
      primaryHex: merged.primaryHex ?? null,
      finish: normalizePaintFinish(merged.finish),
      stripe: normalizeStripeStyle(merged.stripe),
      windowTint: normalizeWindowTint(merged.windowTint),
      rimFinish: normalizeRimFinish(merged.rimFinish),
      plateStyle: normalizePlateStyle(String(merged.plateStyle || 'classic_white')),
    };
    if (driver) this.plateText = sanitizePlateText(driver.plateText);
    this.apply();
    return this.report;
  }

  prewarm(
    renderer: { compile(scene: Object3D, camera: Camera): unknown },
    scene: Object3D,
    camera: Camera,
  ): void {
    if (this.disposed) return;
    const geo = new PlaneGeometry(0.001, 0.001);
    const probes: Mesh[] = [];
    const materials: Material[] = ALL_FINISHES.map((f) => this.paint(f));
    materials.push(this.materialFor('glass'), this.materialFor('plate'));
    const stripeTex = getStripeTexture('twin_center', this.config.stripeColor, this.config.stripeAxis);
    if (stripeTex) {
      materials.push(
        this.owned('stripe_probe', () =>
          createStripeOverlayMaterial(stripeTex, this.config.stripeColor, this.stripeUniforms),
        ),
      );
    }
    for (const m of materials) {
      const probe = new Mesh(geo, m);
      probe.frustumCulled = false;
      probe.scale.setScalar(0.0001);
      scene.add(probe);
      probes.push(probe);
    }
    renderer.compile(scene, camera);
    for (const p of probes) scene.remove(p);
    geo.dispose();
    this.apply();
  }

  restore(): void {
    for (const [mesh, mat] of this.originals) mesh.material = mat;
    for (const o of this.overlays.values()) o.visible = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.restore();
    for (const o of this.overlays.values()) o.removeFromParent();
    this.overlays.clear();
    for (const om of this.overlayMats) om.dispose();
    this.overlayMats.length = 0;
    this.meshToCarMats.clear();
    for (const m of this.materials.values()) m.dispose();
    this.materials.clear();
    this.targets.length = 0;
    this.disposed = true;
  }
}

/**
 * Compiles all shared paint finish, carbon weave, stripe overlay, tint, and plate shaders
 * once during the splash loading screen so first-time Garage clicks have zero hitching.
 */
export function prewarmPersonalizationShaders(
  renderer: { compile(scene: Object3D, camera: Camera): unknown },
  scene: Object3D,
  camera: Camera,
): void {
  const geo = new PlaneGeometry(0.001, 0.001);
  const ownedMats: Material[] = [];
  const probes: Mesh[] = [];
  try {
    for (const finish of ALL_FINISHES) {
      ownedMats.push(createPaintMaterial(finish, '#800101'));
    }
    ownedMats.push(createWindowMaterial('smoke'));
    ownedMats.push(createPlateMaterial('classic_white', 'SAM'));
    const stripeTex = getStripeTexture('twin_center', '#ffffff', 'v');
    if (stripeTex) {
      ownedMats.push(createStripeOverlayMaterial(stripeTex, '#ffffff'));
    }
    for (const m of ownedMats) {
      const probe = new Mesh(geo, m);
      probe.frustumCulled = false;
      probe.scale.setScalar(0.0001);
      scene.add(probe);
      probes.push(probe);
    }
    renderer.compile(scene, camera);
  } catch {
    // Safe fallback on restricted WebGL contexts
  } finally {
    for (const p of probes) scene.remove(p);
    for (const m of ownedMats) m.dispose();
    geo.dispose();
  }
}

/**
 * Personalise a loaded car model.
 *
 * ```ts
 * const fx = createCarPersonalization(carGltf.scene, {
 *   finish: 'metallic', primaryHex: '#1fa86b',
 *   stripe: 'twin_center', stripeColor: '#ffffff',
 *   roofZone: 'carbon', caliperColor: 'yellow', windowTint: 'smoke',
 *   plateStyle: 'euro_plate', rimFinish: 'bronze',
 * }, driverProfile);
 * fx.prewarm(renderer, scene, camera);            // optional, avoids first-switch hitch
 * fx.update({ finish: 'candy' });                 // cheap in-place switch
 * fx.dispose(); disposePersonalizationCache();    // on leaving the garage
 * ```
 *
 * Mesh-name heuristics can be overridden per mesh/material with
 * `userData.carZone = 'body' | 'roof' | 'hood' | 'rim' | 'caliper' | 'glass' | 'plate' | 'drl' | 'ignore'`.
 */
export function createCarPersonalization(
  root: Object3D,
  config: CarPersonalizationConfig,
  driver?: DriverProfileLike,
): CarPersonalizationHandle {
  return new CarPersonalization(root, config, driver);
}
