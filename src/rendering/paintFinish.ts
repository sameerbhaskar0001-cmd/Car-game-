import * as THREE from 'three';

/**
 * Automotive Clearcoat & Metallic Flake Paint Pipeline — adapted from LibreCorsa (`paint-finish.ts`).
 *
 * Deep Upgrade Part 2:
 *  - Calibrated for both Showroom twin-softbox lighting AND Outdoor live `CubeCamera` PMREM
 *    reflections (`setPaintEnvironmentMode('showroom' | 'outdoor', liveEnvScale)`), so car roofs,
 *    hoods, and trunks reflect passing clouds, tunnels, and streetlamps dynamically on track
 *    while staying crisp and non-washed-out in the Garage & Lobby.
 *  - Stable deterministic `customProgramCacheKey()` (zero shader recompile stutter on car switch).
 *  - Safe white/light-paint calibration (prevents overexposure on Viper GTS & Phantom P1).
 */

export type PaintFinishKind = 'metallic' | 'solid' | 'matte' | 'pearl' | 'chrome';
export type CarEnvironmentMode = 'showroom' | 'outdoor';

export interface PaintFinishOptions {
  finish?: PaintFinishKind;
  enableFlake?: boolean;
  isLightPaint?: boolean;
  /** Optional HDR luminance cap for rival/traffic painted bodies (< 1.12 bloom threshold). */
  capHdrLuminance?: boolean;
}

interface TrackedPaintRecord {
  mat: THREE.MeshPhysicalMaterial;
  baseShowroomEnv: number;
  baseOutdoorEnv: number;
  baseShowroomClearcoat: number;
  baseOutdoorClearcoat: number;
}

const trackedPaintMaterials = new Map<THREE.MeshPhysicalMaterial, TrackedPaintRecord>();
let currentEnvMode: CarEnvironmentMode = 'showroom';
let currentLiveEnvScale = 1.0;

let sharedFlakeNormalMap: THREE.DataTexture | null = null;

function getSharedMetallicFlakeNormalMap(): THREE.DataTexture {
  if (sharedFlakeNormalMap) return sharedFlakeNormalMap;

  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 13374209;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < size * size; i++) {
    // Subtle silky flake perturbation eliminates grainy white pixel shimmer on hood vents & fender creases
    const nx = (nextRand() - 0.5) * 0.06;
    const ny = (nextRand() - 0.5) * 0.06;
    const nz = Math.sqrt(Math.max(0.01, 1.0 - nx * nx - ny * ny));
    data[i * 4 + 0] = Math.round((nx * 0.5 + 0.5) * 255);
    data[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    data[i * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    data[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;

  sharedFlakeNormalMap = tex;
  return tex;
}

export function isLightCarPaintColor(color: THREE.Color | null | undefined): boolean {
  if (!color) return false;
  const luma = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  return luma > 0.52;
}

function applyModeToRecord(rec: TrackedPaintRecord): void {
  const m = rec.mat;
  if (currentEnvMode === 'outdoor') {
    m.envMapIntensity = rec.baseOutdoorEnv * currentLiveEnvScale;
    m.clearcoat = rec.baseOutdoorClearcoat;
  } else {
    m.envMapIntensity = rec.baseShowroomEnv;
    m.clearcoat = rec.baseShowroomClearcoat;
  }
}

/**
 * Switches all tracked automotive paint materials smoothly between Showroom studio softboxes
 * and Outdoor live `CubeCamera` PMREM reflections (zero shader recompiles!).
 */
export function setPaintEnvironmentMode(
  mode: CarEnvironmentMode,
  liveEnvScale = 1.0
): void {
  const clampedScale = Math.max(0.35, Math.min(1.45, Number(liveEnvScale) || 1.0));
  if (mode === currentEnvMode && Math.abs(clampedScale - currentLiveEnvScale) < 0.015) {
    return;
  }
  currentEnvMode = mode;
  currentLiveEnvScale = clampedScale;
  trackedPaintMaterials.forEach((rec) => {
    applyModeToRecord(rec);
  });
}

export function untrackPaintMaterial(mat: THREE.Material | null | undefined): void {
  if (!mat) return;
  trackedPaintMaterials.delete(mat as THREE.MeshPhysicalMaterial);
}

/**
 * Applies calibrated automotive metallic flake, dual-lobe clearcoat depth, and crisp
 * environment reflection balance to a car body `MeshPhysicalMaterial`.
 */
export function applyAutomotivePaintFinish(
  mat: THREE.MeshPhysicalMaterial,
  options: PaintFinishOptions = {}
): THREE.MeshPhysicalMaterial {
  const finish = options.finish ?? 'metallic';
  const isLight = options.isLightPaint ?? isLightCarPaintColor(mat.color);
  const enableFlake =
    options.enableFlake !== false &&
    (finish === 'metallic' || finish === 'pearl');
  const capHdr = Boolean(options.capHdrLuminance);

  // Calibrate bright white / pearl / silver paints so panel lines never wash out under GT7 tone mapping
  if (isLight && mat.color && !mat.map) {
    const maxCh = Math.max(mat.color.r, mat.color.g, mat.color.b);
    if (maxCh > 0.78) {
      mat.color.multiplyScalar(0.78 / maxCh);
    }
  }

  let baseShowroomEnv = 0.68;
  let baseOutdoorEnv = 1.06;
  let baseShowroomClearcoat = 0.88;
  let baseOutdoorClearcoat = 0.96;

  if (finish === 'matte') {
    mat.metalness = Math.min(0.28, Math.max(0.08, mat.metalness ?? 0.16));
    mat.roughness = Math.max(0.56, mat.roughness ?? 0.62);
    baseShowroomClearcoat = 0.08;
    baseOutdoorClearcoat = 0.10;
    mat.clearcoatRoughness = 0.58;
    baseShowroomEnv = isLight ? 0.36 : 0.44;
    baseOutdoorEnv = isLight ? 0.52 : 0.64;
  } else if (finish === 'chrome') {
    mat.metalness = 0.96;
    mat.roughness = 0.10;
    baseShowroomClearcoat = 0.40;
    baseOutdoorClearcoat = 0.55;
    mat.clearcoatRoughness = 0.07;
    baseShowroomEnv = 0.78;
    baseOutdoorEnv = 1.18;
  } else if (finish === 'solid') {
    mat.metalness = Math.min(0.22, mat.metalness ?? 0.14);
    mat.roughness = Math.max(0.18, Math.min(0.32, mat.roughness ?? 0.22));
    baseShowroomClearcoat = isLight ? 0.78 : 0.90;
    baseOutdoorClearcoat = isLight ? 0.88 : 0.98;
    mat.clearcoatRoughness = 0.09;
    baseShowroomEnv = isLight ? 0.50 : 0.68;
    baseOutdoorEnv = isLight ? 0.84 : 1.08;
  } else if (finish === 'pearl') {
    mat.metalness = Math.max(0.42, Math.min(0.68, mat.metalness ?? 0.54));
    mat.roughness = Math.max(0.19, Math.min(0.30, mat.roughness ?? 0.23));
    baseShowroomClearcoat = isLight ? 0.80 : 0.94;
    baseOutdoorClearcoat = isLight ? 0.92 : 1.0;
    mat.clearcoatRoughness = 0.075;
    mat.iridescence = Math.max(mat.iridescence ?? 0, 0.24);
    mat.iridescenceIOR = 1.38;
    baseShowroomEnv = isLight ? 0.52 : 0.72;
    baseOutdoorEnv = isLight ? 0.86 : 1.14;
  } else {
    // Rich automotive metallic basecoat + glossy clearcoat (works cleanly on dark & silver/white cars alike)
    mat.metalness = isLight
      ? Math.max(0.36, Math.min(0.56, mat.metalness ?? 0.46))
      : Math.max(0.48, Math.min(0.76, mat.metalness ?? 0.62));
    mat.roughness = Math.max(0.20, Math.min(0.32, mat.roughness ?? 0.24));
    baseShowroomClearcoat = isLight ? 0.78 : 0.92;
    baseOutdoorClearcoat = isLight ? 0.90 : 1.0;
    mat.clearcoatRoughness = isLight ? 0.11 : 0.08;
    baseShowroomEnv = isLight ? 0.50 : 0.70;
    baseOutdoorEnv = isLight ? 0.86 : 1.14;
  }

  // If this is a rival/traffic painted car, keep outdoor env slightly calmer so close headlights never blow it out
  if (capHdr) {
    baseOutdoorEnv = Math.min(baseOutdoorEnv, isLight ? 0.72 : 0.88);
  }

  mat.ior = 1.5;
  if ('reflectivity' in mat) {
    mat.reflectivity = isLight ? 0.66 : 0.86;
  }

  // Subtle automotive micro-flake normal map (only when source mesh does not already carry a bespoke normalMap)
  if (enableFlake && !mat.normalMap) {
    mat.normalMap = getSharedMetallicFlakeNormalMap();
    const strength = isLight ? 0.045 : 0.075;
    mat.normalScale.set(strength, strength);
  }

  // Register for smooth Showroom <-> Outdoor live CubeCamera PMREM env switching
  const rec: TrackedPaintRecord = {
    mat,
    baseShowroomEnv,
    baseOutdoorEnv,
    baseShowroomClearcoat,
    baseOutdoorClearcoat,
  };
  trackedPaintMaterials.set(mat, rec);
  applyModeToRecord(rec);

  // Inject deterministic subtle clearcoat flop + optional HDR luminance ceiling (< 1.06)
  if (!mat.userData.__lc26PaintPatched) {
    mat.userData.__lc26PaintPatched = true;
    const prevOnBefore = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey
      ? mat.customProgramCacheKey.bind(mat)
      : null;

    const cacheKeySuffix = capHdr ? 'lc26_paint_v3_hdrcap' : 'lc26_paint_v3';
    mat.customProgramCacheKey = () => {
      const base = prevKey ? prevKey() : '';
      return base ? `${base}|${cacheKeySuffix}` : cacheKeySuffix;
    };

    mat.onBeforeCompile = (shader, renderer) => {
      if (prevOnBefore) prevOnBefore(shader, renderer);

      // Subtle automotive metallic flop: slightly deeper, richer basecoat saturation at grazing angles
      const flopSnippet = /* glsl */ `
        #include <color_fragment>
        #ifndef FLAT_SHADED
        {
          float lc26NdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
          float lc26Flop = mix(0.84, 1.03, pow(lc26NdotV, 0.58));
          diffuseColor.rgb *= lc26Flop;
        }
        #endif
      `;
      if (shader.fragmentShader.includes('#include <color_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          flopSnippet
        );
      }

      // Optional HDR bloom-protection luminance ceiling for rival/traffic bodies (< 1.06)
      if (capHdr && shader.fragmentShader.includes('#include <dithering_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          {
            float lc26Luma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            if (lc26Luma > 1.04) {
              float lc26Compressed = 1.04 + (lc26Luma - 1.04) * 0.08;
              gl_FragColor.rgb *= min(1.06, lc26Compressed) / max(lc26Luma, 1e-4);
            }
          }
          #include <dithering_fragment>
          `
        );
      }
    };
  }

  return mat;
}

export interface GaragePaintFinishSpec {
  finish?: string;
  metalness?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  iridescence?: number;
  iridescenceIOR?: number;
  envMapIntensity?: number;
  flake?: number;
  peel?: number;
}

export interface ResolvedGaragePaintFinish {
  clearcoat: number;
  clearcoatRoughness: number;
  roughness: number;
  metalness: number;
  iridescence: number;
  iridescenceIOR: number;
  envMapIntensity: number;
  flake: number;
  peel: number;
}

/**
 * Resolves a Garage paint finish preset (gloss/metallic/pearl/matte/chrome) into
 * balanced GT7-ready PBR parameters with live Showroom/Outdoor reflection headroom.
 */
export function resolveGaragePaintFinish(
  finishSpec?: GaragePaintFinishSpec | null
): ResolvedGaragePaintFinish {
  const kind = String(finishSpec?.finish || 'metallic').toLowerCase();
  if (kind === 'matte' || kind === 'satin') {
    return {
      clearcoat: finishSpec?.clearcoat ?? (kind === 'satin' ? 0.22 : 0.08),
      clearcoatRoughness: finishSpec?.clearcoatRoughness ?? (kind === 'satin' ? 0.42 : 0.62),
      roughness: finishSpec?.roughness ?? (kind === 'satin' ? 0.44 : 0.62),
      metalness: finishSpec?.metalness ?? 0.22,
      iridescence: finishSpec?.iridescence ?? 0.0,
      iridescenceIOR: finishSpec?.iridescenceIOR ?? 1.4,
      envMapIntensity: finishSpec?.envMapIntensity ?? 0.56,
      flake: finishSpec?.flake ?? 0.04,
      peel: finishSpec?.peel ?? 0.02,
    };
  }
  if (kind === 'chrome') {
    return {
      clearcoat: finishSpec?.clearcoat ?? 0.48,
      clearcoatRoughness: finishSpec?.clearcoatRoughness ?? 0.06,
      roughness: finishSpec?.roughness ?? 0.10,
      metalness: finishSpec?.metalness ?? 0.96,
      iridescence: finishSpec?.iridescence ?? 0.08,
      iridescenceIOR: finishSpec?.iridescenceIOR ?? 1.5,
      envMapIntensity: finishSpec?.envMapIntensity ?? 1.04,
      flake: finishSpec?.flake ?? 0.02,
      peel: finishSpec?.peel ?? 0.01,
    };
  }
  if (kind === 'pearl' || kind === 'chameleon' || kind === 'iridescent') {
    return {
      clearcoat: finishSpec?.clearcoat ?? 0.96,
      clearcoatRoughness: finishSpec?.clearcoatRoughness ?? 0.07,
      roughness: finishSpec?.roughness ?? 0.22,
      metalness: finishSpec?.metalness ?? 0.58,
      iridescence: finishSpec?.iridescence ?? 0.45,
      iridescenceIOR: finishSpec?.iridescenceIOR ?? 1.42,
      envMapIntensity: finishSpec?.envMapIntensity ?? 0.92,
      flake: finishSpec?.flake ?? 0.24,
      peel: finishSpec?.peel ?? 0.04,
    };
  }
  // Default rich metallic / gloss supercar finish
  return {
    clearcoat: finishSpec?.clearcoat ?? 0.94,
    clearcoatRoughness: finishSpec?.clearcoatRoughness ?? 0.08,
    roughness: finishSpec?.roughness ?? 0.22,
    metalness: finishSpec?.metalness ?? 0.58,
    iridescence: finishSpec?.iridescence ?? 0.0,
    iridescenceIOR: finishSpec?.iridescenceIOR ?? 1.5,
    envMapIntensity: finishSpec?.envMapIntensity ?? 0.88,
    flake: finishSpec?.flake ?? 0.18,
    peel: finishSpec?.peel ?? 0.05,
  };
}

/**
 * Tags a painted car material with metallic micro-flake/peel detail and updates its
 * Showroom <-> Outdoor live CubeCamera reflection tracking record.
 */
export function tagPaintDetail(
  mat: THREE.MeshPhysicalMaterial,
  detail: { flake?: number; peel?: number } = {}
): THREE.MeshPhysicalMaterial {
  const flake = Math.max(0, Math.min(0.45, Number(detail.flake ?? 0.16)));
  if (flake > 0.02 && !mat.normalMap) {
    mat.normalMap = getSharedMetallicFlakeNormalMap();
  }
  if (mat.normalMap === sharedFlakeNormalMap) {
    const s = flake * 0.36;
    mat.normalScale.set(s, s);
  }
  const baseShowroomEnv = Math.min(1.05, Math.max(0.42, mat.envMapIntensity || 0.78));
  const baseOutdoorEnv = Math.min(1.26, baseShowroomEnv * 1.32);
  const rec: TrackedPaintRecord = {
    mat,
    baseShowroomEnv,
    baseOutdoorEnv,
    baseShowroomClearcoat: mat.clearcoat ?? 0.90,
    baseOutdoorClearcoat: Math.min(1.0, (mat.clearcoat ?? 0.90) + 0.06),
  };
  trackedPaintMaterials.set(mat, rec);
  applyModeToRecord(rec);
  return mat;
}

