/**
 * carPersonalizationFX.ts — Chase Master
 *
 * Standalone car personalization layer for a mobile-first WebGL2 Three.js game.
 * Only dependency: `three`.
 *
 * Features
 *  - Paint finishes: gloss | metallic | matte | candy | carbon | chameleon
 *    (chameleon = Fresnel view-angle hue shift injected via onBeforeCompile,
 *     carbon = cached 256x256 twill weave albedo + normal + roughness maps)
 *  - Procedural 512x512 stripe overlays (none | twin_center | gt_offset | side_rocker)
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
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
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

/* ────────────────────────────────────────────────────────────────────────── */
/* Public types                                                               */
/* ────────────────────────────────────────────────────────────────────────── */

export type ColorInput = string | number | Color;

export type PaintFinish = 'gloss' | 'metallic' | 'matte' | 'candy' | 'carbon' | 'chameleon';
export type StripeStyle = 'none' | 'twin_center' | 'gt_offset' | 'side_rocker';
/** Which UV axis the stripes run along. Default 'v'. Use 'u' if your body UVs are rotated. */
export type StripeAxis = 'u' | 'v';
export type SecondaryZoneFinish = 'body' | 'gloss_black' | 'carbon';
export type CaliperColor = 'red' | 'yellow' | 'cyan' | 'orange' | 'silver';
export type WindowTint = 'clear' | 'smoke' | 'limo' | 'mirror';
export type PlateStyle = 'jdm_white' | 'euro_plate' | 'stealth_black';
export type RimFinish = 'chrome' | 'bronze' | 'gunmetal' | 'satin_black' | 'body_matched';
export type DrlTint = 'white' | 'gt3_yellow' | 'ice_blue';
export type NitroFlameColor = 'blue' | 'purple' | 'gold' | 'emerald';

/** Zones that can be personalised. */
export type CarZone = 'body' | 'roof' | 'hood' | 'rim' | 'caliper' | 'glass' | 'plate' | 'drl';

export interface CarPersonalizationConfig {
  primaryHex: ColorInput;
  /** Second hue for 'chameleon' (seen at grazing angles). Defaults to a hue-shifted primary. */
  shiftHex?: ColorInput;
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
  primaryHex: '#d81f26',
  shiftHex: '#1f4fd8',
  finish: 'gloss',
  stripe: 'none',
  stripeColor: '#ffffff',
  stripeAxis: 'v',
  roofZone: 'body',
  hoodZone: 'body',
  caliperColor: 'red',
  windowTint: 'smoke',
  plateStyle: 'jdm_white',
  rimFinish: 'gunmetal',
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

function drawStripes(ctx: CanvasRenderingContext2D, style: StripeStyle, color: string): void {
  const S = STRIPE_SIZE;
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = color;
  const bar = (x: number, w: number, alpha = 1): void => {
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, 0, w, S);
  };

  switch (style) {
    case 'twin_center': {
      // Two wide stripes with a narrow gap, plus fine pinstripes either side.
      bar(208, 40);
      bar(264, 40);
      bar(188, 6, 0.85);
      bar(318, 6, 0.85);
      break;
    }
    case 'gt_offset': {
      // Wide offset stripe + thin companion (GT-style, shifted off centre).
      bar(150, 72);
      bar(234, 16);
      bar(262, 6, 0.85);
      break;
    }
    case 'side_rocker': {
      // Tapered rocker-panel band with a thin accent line.
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(400, 36);
      ctx.lineTo(462, 0);
      ctx.lineTo(462, S);
      ctx.lineTo(400, S - 36);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(380, 66);
      ctx.lineTo(392, 56);
      ctx.lineTo(392, S - 56);
      ctx.lineTo(380, S - 66);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'none':
    default:
      break;
  }
  ctx.globalAlpha = 1;
}

/**
 * Cached 512x512 transparent stripe texture. Returns `null` for 'none'.
 * Stripes run along the image's vertical (V) axis by default; pass axis 'u' to rotate 90°.
 */
export function getStripeTexture(
  style: StripeStyle,
  stripeColor: ColorInput,
  axis: StripeAxis = 'v',
): CanvasTexture | null {
  if (style === 'none') return null;
  const hex = hexKey(stripeColor);
  return lruGet(`stripe:${style}:${hex}:${axis}`, () => {
    const { canvas, ctx } = createCanvas(STRIPE_SIZE, STRIPE_SIZE);
    drawStripes(ctx, style, `#${hex}`);
    const tex = makeTexture(canvas, true, false);
    if (axis === 'u') {
      tex.center.set(0.5, 0.5);
      tex.rotation = Math.PI / 2;
    }
    return tex;
  });
}

/* ────────────────────────────────────────────────────────────────────────── */
/* License plate texture (256x64)                                             */
/* ────────────────────────────────────────────────────────────────────────── */

const PLATE_W = 256;
const PLATE_H = 64;
const PLATE_FONT = `"Arial Narrow","Roboto Condensed","Roboto",Arial,sans-serif`;

export function sanitizePlateText(text: string | undefined | null): string {
  const clean = (text ?? '').toUpperCase().replace(/[^A-Z0-9 \-]/g, '').trim().slice(0, 8);
  return clean.length > 0 ? clean : 'SAM';
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxWidth: number,
  maxFont: number,
  color: string,
): void {
  const withSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in withSpacing) withSpacing.letterSpacing = text.length <= 5 ? '3px' : '1px';
  let size = maxFont;
  do {
    ctx.font = `bold ${size}px ${PLATE_FONT}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  } while (size > 16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, cx, cy + 2);
  if ('letterSpacing' in withSpacing) withSpacing.letterSpacing = '0px';
}

function drawPlate(ctx: CanvasRenderingContext2D, style: PlateStyle, text: string): void {
  const W = PLATE_W;
  const H = PLATE_H;
  ctx.clearRect(0, 0, W, H);

  const screw = (x: number, y: number, fill: string, rim: string): void => {
    ctx.fillStyle = fill;
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };

  if (style === 'jdm_white') {
    ctx.fillStyle = '#f3f3ec';
    roundedRectPath(ctx, 0, 0, W, H, 9);
    ctx.fill();
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 3;
    roundedRectPath(ctx, 3.5, 3.5, W - 7, H - 7, 7);
    ctx.stroke();
    screw(16, H / 2, '#b9b9b2', '#6f6f68');
    screw(W - 16, H / 2, '#b9b9b2', '#6f6f68');
    drawFittedText(ctx, text, W / 2 + 1.5, H / 2 + 1.5, W - 84, 46, 'rgba(255,255,255,0.9)');
    drawFittedText(ctx, text, W / 2, H / 2, W - 84, 46, '#0f5a34');
  } else if (style === 'euro_plate') {
    ctx.fillStyle = '#f8f8f6';
    roundedRectPath(ctx, 0, 0, W, H, 8);
    ctx.fill();
    ctx.save();
    roundedRectPath(ctx, 0, 0, W, H, 8);
    ctx.clip();
    ctx.fillStyle = '#0a3a9e';
    ctx.fillRect(0, 0, 40, H);
    ctx.restore();
    // ring of 12 stars (drawn as dots for crispness at small sizes)
    ctx.fillStyle = '#ffd400';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(20 + Math.cos(a) * 11, 22 + Math.sin(a) * 11, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = `bold 13px ${PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('EU', 20, 50);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2.5;
    roundedRectPath(ctx, 2, 2, W - 4, H - 4, 7);
    ctx.stroke();
    drawFittedText(ctx, text, 40 + (W - 40) / 2, H / 2, W - 40 - 24, 46, '#0d0d0d');
  } else {
    ctx.fillStyle = '#0b0b0d';
    roundedRectPath(ctx, 0, 0, W, H, 9);
    ctx.fill();
    ctx.strokeStyle = '#2b2e34';
    ctx.lineWidth = 3;
    roundedRectPath(ctx, 3.5, 3.5, W - 7, H - 7, 7);
    ctx.stroke();
    screw(16, H / 2, '#1d1f23', '#33363c');
    screw(W - 16, H / 2, '#1d1f23', '#33363c');
    drawFittedText(ctx, text, W / 2, H / 2 - 1, W - 84, 46, 'rgba(255,255,255,0.08)');
    drawFittedText(ctx, text, W / 2, H / 2, W - 84, 46, '#7e838d');
  }
}

/** Cached crisp 256x64 license-plate texture. */
export function getPlateTexture(style: PlateStyle, plateText?: string): CanvasTexture {
  const text = sanitizePlateText(plateText);
  return lruGet(`plate:${style}:${text}`, () => {
    const { canvas, ctx } = createCanvas(PLATE_W, PLATE_H);
    drawPlate(ctx, style, text);
    return makeTexture(canvas, true, false);
  });
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Chameleon (Fresnel view-angle color shift)                                 */
/* ────────────────────────────────────────────────────────────────────────── */

export interface ChameleonOptions {
  /** Fresnel exponent: higher = shift confined to grazing angles. Default 2.2 */
  power?: number;
  /** Multiplier on the Fresnel term. Default 1.35 */
  strength?: number;
}

export interface ChameleonHandle {
  primary: { value: Color };
  shift: { value: Color };
  power: { value: number };
  strength: { value: number };
}

const CHAMELEON_KEY = 'chameleon-fresnel-v1';

const CHAMELEON_UNIFORMS_GLSL = /* glsl */ `
uniform vec3 uChamPrimary;
uniform vec3 uChamShift;
uniform float uChamPower;
uniform float uChamStrength;
`;

const CHAMELEON_FRAGMENT_GLSL = /* glsl */ `
#include <normal_fragment_maps>
{
  const vec3 chLumW = vec3(0.2126, 0.7152, 0.0722);
  float chFres = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  float chT = smoothstep(0.0, 1.0, clamp(pow(chFres, uChamPower) * uChamStrength, 0.0, 1.0));
  vec3 chMix = mix(uChamPrimary, uChamShift, chT);
  // Keep luminance on the primary->shift ramp so the hue travels cleanly (no muddy midpoint).
  float chTarget = mix(dot(uChamPrimary, chLumW), dot(uChamShift, chLumW), chT);
  chMix *= clamp(chTarget / max(dot(chMix, chLumW), 1e-4), 0.5, 2.0);
  diffuseColor.rgb = chMix;
}
`;

/**
 * Injects a Fresnel-based hue shift into a Standard/Physical material.
 * Colors are live uniforms: mutate `handle.primary.value` / `handle.shift.value`
 * later without recompiling.
 */
export function applyChameleonShift(
  material: MeshStandardMaterial | MeshPhysicalMaterial,
  primaryHex: ColorInput,
  shiftHex: ColorInput,
  options: ChameleonOptions = {},
): ChameleonHandle {
  const handle: ChameleonHandle = {
    primary: { value: toColor(primaryHex) },
    shift: { value: toColor(shiftHex) },
    power: { value: options.power ?? 2.2 },
    strength: { value: options.strength ?? 1.35 },
  };
  material.color.set(0xffffff);
  material.onBeforeCompile = (shader: ShaderParams): void => {
    shader.uniforms.uChamPrimary = handle.primary;
    shader.uniforms.uChamShift = handle.shift;
    shader.uniforms.uChamPower = handle.power;
    shader.uniforms.uChamStrength = handle.strength;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CHAMELEON_UNIFORMS_GLSL}`)
      .replace('#include <normal_fragment_maps>', CHAMELEON_FRAGMENT_GLSL);
  };
  material.customProgramCacheKey = (): string => CHAMELEON_KEY;
  material.userData.chameleon = handle;
  material.needsUpdate = true;
  return handle;
}

/** Auto-derive a shift color (hue rotation) when none supplied. */
function deriveShiftColor(primary: Color): Color {
  const hsl = { h: 0, s: 0, l: 0 };
  primary.getHSL(hsl);
  return new Color().setHSL((hsl.h + 0.38) % 1, Math.max(0.65, hsl.s), Math.min(0.55, Math.max(0.35, hsl.l)));
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Paint materials                                                            */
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
  gloss: { metalness: 0.15, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.0, flake: 0 },
  metallic: { metalness: 0.85, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.08, envMapIntensity: 1.1, flake: 0.3 },
  matte: { metalness: 0.08, roughness: 0.82, clearcoat: 0, clearcoatRoughness: 0.5, envMapIntensity: 0.8, flake: 0 },
  candy: { metalness: 0.8, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.2, flake: 0.12 },
  carbon: { metalness: 0.2, roughness: 1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.0, flake: 0 },
  chameleon: { metalness: 0.6, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25, flake: 0.14 },
};

/** Creates a fully configured paint material for a finish (maps + shader hooks included). */
export function createPaintMaterial(
  finish: PaintFinish,
  primaryHex: ColorInput,
  shiftHex?: ColorInput,
): MeshPhysicalMaterial {
  const p = PAINT_PRESETS[finish];
  const mat = new MeshPhysicalMaterial({
    metalness: p.metalness,
    roughness: p.roughness,
    clearcoat: p.clearcoat,
    clearcoatRoughness: p.clearcoatRoughness,
    envMapIntensity: p.envMapIntensity,
  });
  mat.name = `fx_paint_${finish}`;
  mat.userData.fxFinish = finish;

  if (p.flake > 0) {
    mat.normalMap = getFlakeNormalTexture();
    mat.normalScale = new Vector2(p.flake, p.flake);
  }
  if (finish === 'carbon') {
    const set = getCarbonTextures();
    mat.map = set.albedo;
    mat.normalMap = set.normal;
    mat.roughnessMap = set.roughness;
    mat.normalScale = new Vector2(1, 1);
  }
  if (finish === 'chameleon') {
    const primary = toColor(primaryHex);
    applyChameleonShift(mat, primary, shiftHex ?? deriveShiftColor(primary));
  }
  setPaintColors(mat, finish, primaryHex, shiftHex);
  return mat;
}

/** Mutates paint colors in place (no recompile). */
export function setPaintColors(
  material: MeshPhysicalMaterial,
  finish: PaintFinish,
  primaryHex: ColorInput,
  shiftHex?: ColorInput,
): void {
  const primary = toColor(primaryHex);
  switch (finish) {
    case 'carbon':
      material.color.set(0xffffff);
      break;
    case 'chameleon': {
      const h = material.userData.chameleon as ChameleonHandle | undefined;
      if (h) {
        h.primary.value.copy(primary);
        h.shift.value.copy(shiftHex !== undefined ? toColor(shiftHex) : deriveShiftColor(primary));
      }
      material.color.set(0xffffff);
      break;
    }
    case 'candy': {
      // Deeper, more saturated tint over a metallic base reads as "wet" candy.
      const hsl = { h: 0, s: 0, l: 0 };
      primary.getHSL(hsl);
      material.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.1 + 0.15), Math.min(0.5, Math.max(0.26, hsl.l)));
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
  clear: { color: '#cfe6f5', opacity: 0.16, metalness: 0, roughness: 0.03, envMapIntensity: 1 },
  smoke: { color: '#14171c', opacity: 0.56, metalness: 0.1, roughness: 0.04, envMapIntensity: 1 },
  limo: { color: '#040506', opacity: 0.9, metalness: 0.1, roughness: 0.05, envMapIntensity: 1 },
  mirror: { color: '#aeb8c4', opacity: 0.94, metalness: 1, roughness: 0.03, envMapIntensity: 2.4 },
};

/** Cheap tinted glass (alpha blend; deliberately avoids `transmission` on mobile). */
export function createWindowMaterial(tint: WindowTint): MeshStandardMaterial {
  const p = WINDOW_TINT_PRESETS[tint];
  const mat = new MeshStandardMaterial({
    color: p.color,
    metalness: p.metalness,
    roughness: p.roughness,
    opacity: p.opacity,
    envMapIntensity: p.envMapIntensity,
    transparent: true,
    depthWrite: false,
  });
  mat.name = `fx_glass_${tint}`;
  return mat;
}

export interface RimPreset {
  color: string;
  metalness: number;
  roughness: number;
}

export const RIM_FINISH_PRESETS: Readonly<Record<Exclude<RimFinish, 'body_matched'>, RimPreset>> = {
  chrome: { color: '#eef1f6', metalness: 1, roughness: 0.06 },
  bronze: { color: '#a8743a', metalness: 1, roughness: 0.28 },
  gunmetal: { color: '#3e444d', metalness: 0.95, roughness: 0.3 },
  satin_black: { color: '#111214', metalness: 0.8, roughness: 0.46 },
};

/**
 * Rim material. For 'body_matched' pass the live paint material to share it
 * (colors then follow the body automatically).
 */
export function createRimMaterial(
  finish: RimFinish,
  bodyPaint?: MeshPhysicalMaterial,
): MeshStandardMaterial | MeshPhysicalMaterial {
  if (finish === 'body_matched') {
    return bodyPaint ?? createPaintMaterial('gloss', '#888888');
  }
  const p = RIM_FINISH_PRESETS[finish];
  const mat = new MeshStandardMaterial({ color: p.color, metalness: p.metalness, roughness: p.roughness });
  mat.name = `fx_rim_${finish}`;
  return mat;
}

export interface DrlPreset {
  color: string;
  emissive: string;
  intensity: number;
}

export const DRL_TINT_PRESETS: Readonly<Record<DrlTint, DrlPreset>> = {
  white: { color: '#f4f8ff', emissive: '#f4f8ff', intensity: 2.2 },
  gt3_yellow: { color: '#ffd23a', emissive: '#ffc61a', intensity: 2.4 },
  ice_blue: { color: '#aee2ff', emissive: '#7fd0ff', intensity: 2.4 },
};

export function createDrlMaterial(tint: DrlTint): MeshStandardMaterial {
  const p = DRL_TINT_PRESETS[tint];
  const mat = new MeshStandardMaterial({
    color: p.color,
    emissive: p.emissive,
    emissiveIntensity: p.intensity,
    roughness: 0.25,
    metalness: 0,
  });
  mat.name = `fx_drl_${tint}`;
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

/** Applies plate texture + roughness for the style onto an existing material (in place). */
export function applyPlateTexture(
  material: MeshStandardMaterial,
  style: PlateStyle,
  plateText?: string,
): void {
  material.map = getPlateTexture(style, plateText);
  material.roughness = style === 'stealth_black' ? 0.75 : 0.45;
  material.metalness = 0.05;
}

export function createPlateMaterial(style: PlateStyle, plateText?: string): MeshStandardMaterial {
  const mat = new MeshStandardMaterial();
  mat.name = 'fx_plate';
  applyPlateTexture(mat, style, plateText);
  return mat;
}

/** Stripe overlay: alpha comes from the texture, color from `material.color` (no dark fringes). */
export function createStripeOverlayMaterial(texture: CanvasTexture, color: ColorInput): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    map: texture,
    color: toColor(color),
    transparent: true,
    depthWrite: false,
    metalness: 0.1,
    roughness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  mat.name = 'fx_stripe_overlay';
  mat.onBeforeCompile = (shader: ShaderParams): void => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        diffuseColor.a *= texture2D( map, vMapUv ).a;
      #endif`,
    );
  };
  mat.customProgramCacheKey = (): string => 'fx-stripe-alpha-v1';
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
  blue: { core: '#e4f6ff', mid: '#38a0ff', outer: '#0a2cff', swatch: '#2f7bff' },
  purple: { core: '#f6e4ff', mid: '#b05cff', outer: '#5a12d6', swatch: '#9a3dff' },
  gold: { core: '#fff6d2', mid: '#ffc233', outer: '#ff6a00', swatch: '#ffb800' },
  emerald: { core: '#e0fff0', mid: '#2fe58f', outer: '#047a4a', swatch: '#10d38a' },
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
    /shadow|contact[-_ ]?ao|contact[-_ ]?shadow|floor[-_ ]?pool|pool|halo|glow|neon|underbody|undercar|underside|ground|floor|plane|quad|turntable|pedestal|decal|spoiler|wing|customspoiler|carbonlip|gtprodual|endplate|strut|billet|aeroaccent|splitter|diffuser|exhaust|muffler|pipe|nozzle|tire|tyre|rubber|padanga|widetire|disc|rotor|interior|seat|steer|dash|engine|bottom|chassis[-_ ]?ao/,
  caliper: /calip|brake[-_ ]?cal/,
  ignore:
    /tire|tyre|rubber|padanga|disc|rotor|brake(?![-_ ]?light)|interior|seat|steer|dash|exhaust|muffler|engine|underbody|undercar|underside|bottom|grille|grill|vent|wiper|spoiler|wing|splitter|diffuser|carbon|plastic|shadow|contact|pool|halo|glow|neon|ground|floor|plane|quad|decal|turntable|pedestal/,
  plate: /licen[sc]e|number[-_ ]?plate|registration|plate/,
  drl: /drl|daytime/,
  light: /head[-_ ]?(light|lamp)|tail|lamp|light|indicator|signal|reflector|lens|reverse_light|emissive/,
  glass: /glass|window|windshield|windscreen|wind[-_ ]?shield|canopy|visor|screen/,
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
  if (material.transparent && material.depthWrite === false && !RX.glass.test(matName) && !RX.glass.test(meshName)) {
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
  if (RX.drl.test(n)) return 'drl';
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
const ALL_FINISHES: readonly PaintFinish[] = ['gloss', 'metallic', 'matte', 'candy', 'carbon', 'chameleon'];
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

class CarPersonalization implements CarPersonalizationHandle {
  config: Required<CarPersonalizationConfig>;
  report: PersonalizationReport = { applied: {}, missing: [] };

  private readonly root: Object3D;
  private readonly targets: SlotTarget[] = [];
  private readonly originals = new Map<Mesh, Material | Material[]>();
  private readonly overlays = new Map<Mesh, Mesh>();
  private readonly materials = new Map<string, Material>();
  private plateText: string;
  private disposed = false;

  constructor(root: Object3D, config: CarPersonalizationConfig, driver?: DriverProfileLike) {
    this.root = root;
    this.config = { ...DEFAULT_PERSONALIZATION, ...stripUndefined(config) };
    this.plateText = sanitizePlateText(driver?.plateText);
    this.scan();
    this.apply();
  }

  /* ── scanning ── */

  private scan(): void {
    this.root.updateWorldMatrix(true, true);
    const unclassified: { mesh: Mesh; slot: number; radius: number }[] = [];
    const scale = new Vector3();
    let maxRadius = 0;

    this.root.traverse((obj) => {
      if (!isMesh(obj) || obj.userData[FX_FLAG]) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat, slot) => {
        if (!mat) return;
        const zone = classifySlot(obj, mat, this.root);
        if (zone === 'ignore') return;
        if (zone) {
          this.targets.push({ mesh: obj, slot, zone });
        } else {
          // Only opaque Standard/Physical non-excluded meshes are eligible for fallback body classification.
          const isBasic = Boolean((mat as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial);
          if (isBasic || mat.transparent || mat.depthWrite === false || isHardExcludedObject(obj, mat, this.root)) {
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
    const hasBody = this.targets.some((t) => t.zone === 'body' || t.zone === 'roof' || t.zone === 'hood');
    if (!hasBody) {
      for (const u of unclassified) {
        if (u.radius >= maxRadius * 0.6) this.targets.push({ mesh: u.mesh, slot: u.slot, zone: 'body' });
      }
    }

    for (const t of this.targets) {
      if (!this.originals.has(t.mesh)) this.originals.set(t.mesh, t.mesh.material);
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
    const { primaryHex, shiftHex } = this.config;
    const mat = this.owned(`paint:${finish}`, () => createPaintMaterial(finish, primaryHex, shiftHex));
    setPaintColors(mat, finish, primaryHex, shiftHex);
    return mat;
  }

  private secondary(kind: SecondaryZoneFinish): Material {
    if (kind === 'gloss_black') return this.owned('gloss_black', createGlossBlackMaterial);
    if (kind === 'carbon') return this.paint('carbon');
    return this.paint(this.config.finish);
  }

  private materialFor(zone: CarZone): Material {
    const c = this.config;
    switch (zone) {
      case 'body':
        return this.paint(c.finish);
      case 'roof':
        return this.secondary(c.roofZone);
      case 'hood':
        return this.secondary(c.hoodZone);
      case 'rim':
        return c.rimFinish === 'body_matched'
          ? this.paint(c.finish)
          : this.owned(`rim:${c.rimFinish}`, () => createRimMaterial(c.rimFinish));
      case 'caliper':
        return this.owned(`caliper:${c.caliperColor}`, () => createCaliperMaterial(c.caliperColor));
      case 'glass':
        return this.owned(`glass:${c.windowTint}`, () => createWindowMaterial(c.windowTint));
      case 'drl':
        return this.owned(`drl:${c.drlTint}`, () => createDrlMaterial(c.drlTint));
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
      arr[t.slot] = this.materialFor(t.zone);
      counts[t.zone] = (counts[t.zone] ?? 0) + 1;
    }
    for (const [mesh, arr] of pending) {
      mesh.material = Array.isArray(this.originals.get(mesh)) ? arr : arr[0];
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
    const overlayMat = this.owned('stripe', () => createStripeOverlayMaterial(tex, c.stripeColor));
    overlayMat.map = tex;
    overlayMat.color.copy(toColor(c.stripeColor));

    const seen = new Set<Mesh>();
    for (const t of this.targets) {
      if (t.zone !== 'body' && t.zone !== 'hood' && t.zone !== 'roof') continue;
      if ((t.mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh) continue;
      if (seen.has(t.mesh)) continue;
      seen.add(t.mesh);
      let overlay = this.overlays.get(t.mesh);
      if (!overlay) {
        overlay = new Mesh(t.mesh.geometry, overlayMat);
        overlay.name = `${t.mesh.name || 'mesh'}__stripe`;
        overlay.userData[FX_FLAG] = true;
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
    this.config = { ...this.config, ...stripUndefined(patch) };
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
      materials.push(this.owned('stripe', () => createStripeOverlayMaterial(stripeTex, this.config.stripeColor)));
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
    for (const m of this.materials.values()) m.dispose();
    this.materials.clear();
    this.targets.length = 0;
    this.disposed = true;
  }
}

/**
 * Personalise a loaded car model.
 *
 * ```ts
 * const fx = createCarPersonalization(carGltf.scene, {
 *   finish: 'chameleon', primaryHex: '#1fa86b', shiftHex: '#7a2bd8',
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
