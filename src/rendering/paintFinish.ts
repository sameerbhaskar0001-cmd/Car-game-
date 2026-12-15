import * as THREE from 'three';

/**
 * Automotive Paint Finish & Clearcoat — adapted from LibreCorsa (`paint-finish.ts`).
 *
 * Calibrated for GT7 Filmic Tone Mapping + Specular AA:
 *  - Bright/white paint luminance protection so light cars (like Viper GTS) preserve crisp body
 *    panel creases without blowing out
 *  - Exports `resolveGaragePaintFinish` and `tagPaintDetail` consumed by `SupercarLoader.js`
 *    plus `applyPaintFinishToMaterial` & `getSharedMetallicFlakeNormalMap`
 */

export type PaintFinishKind = 'metallic' | 'gloss' | 'pearl' | 'matte' | 'satin' | 'carbon';

export interface PaintFinishSpec {
  readonly kind: PaintFinishKind;
  readonly metalness: number;
  readonly roughness: number;
  readonly clearcoat: number;
  readonly clearcoatRoughness: number;
  readonly ior: number;
  readonly envMapIntensity: number;
  readonly iridescence: number;
  readonly iridescenceIOR: number;
  readonly flake: number;
  readonly peel: number;
  readonly sheen: number;
  readonly sheenRoughness: number;
  readonly flakeNormalScale: number;
}

export const METALLIC_PAINT: PaintFinishSpec = {
  kind: 'metallic',
  metalness: 0.64,
  roughness: 0.23,
  clearcoat: 1.0,
  clearcoatRoughness: 0.058,
  ior: 1.52,
  envMapIntensity: 1.08,
  iridescence: 0.0,
  iridescenceIOR: 1.5,
  flake: 0.24,
  peel: 0.06,
  sheen: 0.0,
  sheenRoughness: 0.5,
  flakeNormalScale: 0.028,
};

export const GLOSS_SUPERCAR_PAINT: PaintFinishSpec = {
  kind: 'gloss',
  metalness: 0.28,
  roughness: 0.19,
  clearcoat: 1.0,
  clearcoatRoughness: 0.048,
  ior: 1.52,
  envMapIntensity: 1.02,
  iridescence: 0.0,
  iridescenceIOR: 1.5,
  flake: 0.10,
  peel: 0.05,
  sheen: 0.0,
  sheenRoughness: 0.4,
  flakeNormalScale: 0.014,
};

export const PEARL_PAINT: PaintFinishSpec = {
  kind: 'pearl',
  metalness: 0.52,
  roughness: 0.22,
  clearcoat: 1.0,
  clearcoatRoughness: 0.052,
  ior: 1.54,
  envMapIntensity: 1.06,
  iridescence: 0.28,
  iridescenceIOR: 1.62,
  flake: 0.28,
  peel: 0.06,
  sheen: 0.18,
  sheenRoughness: 0.36,
  flakeNormalScale: 0.032,
};

export const SATIN_PAINT: PaintFinishSpec = {
  kind: 'satin',
  metalness: 0.46,
  roughness: 0.38,
  clearcoat: 0.34,
  clearcoatRoughness: 0.24,
  ior: 1.48,
  envMapIntensity: 0.84,
  iridescence: 0.0,
  iridescenceIOR: 1.5,
  flake: 0.16,
  peel: 0.08,
  sheen: 0.12,
  sheenRoughness: 0.55,
  flakeNormalScale: 0.018,
};

export const MATTE_PAINT: PaintFinishSpec = {
  kind: 'matte',
  metalness: 0.18,
  roughness: 0.64,
  clearcoat: 0.08,
  clearcoatRoughness: 0.48,
  ior: 1.45,
  envMapIntensity: 0.58,
  iridescence: 0.0,
  iridescenceIOR: 1.45,
  flake: 0.0,
  peel: 0.04,
  sheen: 0.18,
  sheenRoughness: 0.72,
  flakeNormalScale: 0.0,
};

export const CARBON_PAINT: PaintFinishSpec = {
  kind: 'carbon',
  metalness: 0.22,
  roughness: 0.28,
  clearcoat: 0.92,
  clearcoatRoughness: 0.082,
  ior: 1.52,
  envMapIntensity: 0.96,
  iridescence: 0.0,
  iridescenceIOR: 1.5,
  flake: 0.08,
  peel: 0.05,
  sheen: 0.0,
  sheenRoughness: 0.5,
  flakeNormalScale: 0.0,
};

let cachedFlakeNormalTex: THREE.CanvasTexture | null = null;

export function getSharedMetallicFlakeNormalMap(): THREE.CanvasTexture | null {
  if (cachedFlakeNormalTex) return cachedFlakeNormalTex;
  if (typeof document === 'undefined') return null;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 0x9e3779b9;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < size * size; i++) {
    const nx = (nextRand() - 0.5) * 0.30;
    const ny = (nextRand() - 0.5) * 0.30;
    const nz = Math.sqrt(Math.max(0.01, 1.0 - nx * nx - ny * ny));
    const idx = i * 4;
    data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
    data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedFlakeNormalTex = tex;
  return tex;
}

export function resolvePaintFinishSpec(
  finishHint?: string | null,
  colorHex?: number | null
): PaintFinishSpec {
  const hint = String(finishHint || '').toLowerCase();
  if (hint.includes('carbon')) return CARBON_PAINT;
  if (hint.includes('matte') || hint.includes('stealth')) return MATTE_PAINT;
  if (hint.includes('satin')) return SATIN_PAINT;
  if (hint.includes('pearl') || hint.includes('iridesc') || hint.includes('chameleon')) {
    return PEARL_PAINT;
  }
  if (hint.includes('gloss') || hint.includes('solid')) return GLOSS_SUPERCAR_PAINT;
  if (hint.includes('metal') || hint.includes('chrome') || hint.includes('silver')) {
    return METALLIC_PAINT;
  }

  if (typeof colorHex === 'number') {
    const c = new THREE.Color(colorHex);
    const luma = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    const maxC = Math.max(c.r, c.g, c.b);
    const minC = Math.min(c.r, c.g, c.b);
    const sat = maxC > 0.001 ? (maxC - minC) / maxC : 0;
    if (luma > 0.72 && sat < 0.16) return GLOSS_SUPERCAR_PAINT;
    if (sat > 0.55 && luma > 0.18) return GLOSS_SUPERCAR_PAINT;
  }
  return METALLIC_PAINT;
}

/**
 * Resolves a Garage swatch finish object or string hint into calibrated clearcoat PBR scalars
 * consumed directly by `SupercarLoader.js`.
 */
export function resolveGaragePaintFinish(
  finishSpec?:
    | string
    | {
        finish?: string;
        type?: string;
        metalness?: number;
        roughness?: number;
        clearcoat?: number;
        clearcoatRoughness?: number;
        envMapIntensity?: number;
        iridescence?: number;
        iridescenceIOR?: number;
        flake?: number;
        peel?: number;
      }
    | null
): PaintFinishSpec {
  if (!finishSpec) return METALLIC_PAINT;
  if (typeof finishSpec === 'string') {
    return resolvePaintFinishSpec(finishSpec, null);
  }
  const base = resolvePaintFinishSpec(finishSpec.finish || finishSpec.type || null, null);
  return {
    ...base,
    metalness: typeof finishSpec.metalness === 'number' ? Math.min(finishSpec.metalness, 0.78) : base.metalness,
    roughness: typeof finishSpec.roughness === 'number' ? Math.max(finishSpec.roughness, 0.16) : base.roughness,
    clearcoat: typeof finishSpec.clearcoat === 'number' ? finishSpec.clearcoat : base.clearcoat,
    clearcoatRoughness:
      typeof finishSpec.clearcoatRoughness === 'number'
        ? Math.max(finishSpec.clearcoatRoughness, 0.045)
        : base.clearcoatRoughness,
    envMapIntensity:
      typeof finishSpec.envMapIntensity === 'number'
        ? Math.min(finishSpec.envMapIntensity, 1.12)
        : base.envMapIntensity,
    iridescence: typeof finishSpec.iridescence === 'number' ? Math.min(finishSpec.iridescence, 0.35) : base.iridescence,
    iridescenceIOR: typeof finishSpec.iridescenceIOR === 'number' ? finishSpec.iridescenceIOR : base.iridescenceIOR,
    flake: typeof finishSpec.flake === 'number' ? finishSpec.flake : base.flake,
    peel: typeof finishSpec.peel === 'number' ? finishSpec.peel : base.peel,
  };
}

/**
 * Tags a painted car material with subtle metallic flake micro-normal detail (allocated once).
 */
export function tagPaintDetail(
  mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
  opts?: { flake?: number; peel?: number }
): void {
  if (!mat) return;
  const flake = THREE.MathUtils.clamp(opts?.flake ?? 0.18, 0, 1);
  const peel = THREE.MathUtils.clamp(opts?.peel ?? 0.06, 0, 1);
  mat.userData = {
    ...(mat.userData || {}),
    paintDetail: { flake, peel },
  };
  if (flake > 0.05 && !mat.normalMap) {
    const flakeTex = getSharedMetallicFlakeNormalMap();
    if (flakeTex) {
      mat.normalMap = flakeTex;
      const scale = 0.015 + flake * 0.045;
      mat.normalScale.set(scale, scale);
    }
  }
}

const _tmpColor = new THREE.Color();

export function applyPaintFinishToMaterial(
  mat: THREE.MeshPhysicalMaterial,
  spec: PaintFinishSpec,
  options?: {
    preserveExistingNormalMap?: boolean;
    envScale?: number;
    qualityTier?: 'low' | 'medium' | 'high';
  }
): THREE.MeshPhysicalMaterial {
  const quality = options?.qualityTier ?? 'high';
  const envScale = options?.envScale ?? 1.0;

  let baseLuma = 0.25;
  if (mat.color) {
    _tmpColor.copy(mat.color);
    baseLuma = _tmpColor.r * 0.2126 + _tmpColor.g * 0.7152 + _tmpColor.b * 0.0722;
    if (baseLuma > 0.62) {
      const targetLuma = 0.62 + (baseLuma - 0.62) * 0.42;
      mat.color.multiplyScalar(targetLuma / baseLuma);
      baseLuma = targetLuma;
    } else if (baseLuma > 0.0005 && baseLuma < 0.032) {
      const liftFloor = 0.022 + baseLuma * 0.35;
      mat.color.multiplyScalar(liftFloor / baseLuma);
      baseLuma = liftFloor;
    }
  }

  const lumaEnvDamp = THREE.MathUtils.lerp(1.24, 0.76, THREE.MathUtils.smoothstep(baseLuma, 0.06, 0.68));
  const metalnessDamp = baseLuma > 0.52 ? 0.55 : 1.0;

  const hadNormalMap = Boolean(mat.normalMap);
  const hadClearcoat = mat.clearcoat > 0;
  const hadSheen = 'sheen' in mat ? mat.sheen > 0 : false;

  mat.metalness = spec.metalness * metalnessDamp;
  mat.roughness = baseLuma > 0.52 ? Math.max(spec.roughness, 0.22) : spec.roughness;
  mat.clearcoat = quality === 'low' ? Math.min(0.65, spec.clearcoat) : spec.clearcoat;
  mat.clearcoatRoughness =
    quality === 'low' ? Math.max(0.10, spec.clearcoatRoughness) : spec.clearcoatRoughness;
  mat.ior = spec.ior;
  mat.envMapIntensity = spec.envMapIntensity * envScale * lumaEnvDamp;

  if ('sheen' in mat) {
    mat.sheen = spec.sheen;
    mat.sheenRoughness = spec.sheenRoughness;
  }

  if (
    quality !== 'low' &&
    spec.flakeNormalScale > 0 &&
    !options?.preserveExistingNormalMap &&
    !mat.normalMap
  ) {
    const flakeTex = getSharedMetallicFlakeNormalMap();
    if (flakeTex) {
      mat.normalMap = flakeTex;
      mat.normalScale.set(spec.flakeNormalScale, spec.flakeNormalScale);
    }
  }

  const hasNormalMap = Boolean(mat.normalMap);
  const hasClearcoat = mat.clearcoat > 0;
  const hasSheen = 'sheen' in mat ? mat.sheen > 0 : false;
  if (hadNormalMap !== hasNormalMap || hadClearcoat !== hasClearcoat || hadSheen !== hasSheen) {
    mat.needsUpdate = true;
  }
  return mat;
}
