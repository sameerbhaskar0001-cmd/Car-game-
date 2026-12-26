import * as THREE from 'three';
import {
  applyAutomotivePaintFinish,
  isLightCarPaintColor,
  setPaintEnvironmentMode,
  untrackPaintMaterial,
  type CarEnvironmentMode,
  type PaintFinishKind,
} from './paintFinish';
import { applySpecularAa } from './specularAa';
import {
  getSharedRubberGrainTextures,
  TYRE_BUMP_SCALE,
  TYRE_ENV_INTENSITY,
  TYRE_ROUGHNESS,
  TYRE_RUBBER_HEX,
  TYRE_SHEEN,
  TYRE_SHEEN_COLOR_HEX,
  TYRE_SHEEN_ROUGHNESS,
} from './tyreLook';

/**
 * Ported Car Material Pipeline — adapted from LibreCorsa (`ported-car-materials.ts`).
 *
 * Deep Upgrade Part 2:
 *  - Live `CubeCamera` PMREM reflection scaling via `setCarEnvironmentMode('showroom' | 'outdoor')`
 *    across tracked car paint, windshields, chrome, and rims.
 *  - Midnight HDR Bloom Protection for traffic & rival vehicles (`isTraffic` or `capHdrLuminance`):
 *    injects a deterministic soft luminance ceiling (`< 1.06`, strictly below the `1.12` bloom
 *    threshold) on non-emissive painted/textured vehicle bodies so close-range headlights never
 *    wash out rear bumpers, paint colors, or license plates into white!
 *  - Neutral smoked reflective windshields (zero pink tint on Viper GTS).
 *  - Deterministic `customProgramCacheKey()` on every patched material (zero startup/garage freeze).
 */

export type CarMaterialRole =
  | 'paint'
  | 'glass'
  | 'clear_glass'
  | 'tyre'
  | 'brushed'
  | 'mirror'
  | 'carbon'
  | 'headlight'
  | 'taillight'
  | 'fabric'
  | 'trim'
  | 'generic';

export interface CleanCarMaterialOptions {
  roleHint?: CarMaterialRole;
  anisotropy?: number;
  isTraffic?: boolean;
  isBoxTruck?: boolean;
  enablePaintFlake?: boolean;
  paintFinish?: PaintFinishKind;
  /** Protects rival/traffic body paint from exceeding HDR bloom threshold (< 1.12) under close headlights. */
  capHdrLuminance?: boolean;
}

interface TrackedCarSurfaceRecord {
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  showroomEnv: number;
  outdoorEnv: number;
}

const trackedCarSurfaces = new Map<
  THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  TrackedCarSurfaceRecord
>();
let activeCarEnvMode: CarEnvironmentMode = 'showroom';
let activeCarLiveEnvScale = 1.0;

/**
 * Switches all tracked player/rival Supercar paint, windshields, chrome, and mirror materials
 * cleanly between Showroom studio lighting and Outdoor live `CubeCamera` PMREM reflections.
 */
export function setCarEnvironmentMode(
  mode: CarEnvironmentMode,
  liveEnvScale = 1.0
): void {
  const clamped = Math.max(0.35, Math.min(1.45, Number(liveEnvScale) || 1.0));
  setPaintEnvironmentMode(mode, clamped);
  if (mode === activeCarEnvMode && Math.abs(clamped - activeCarLiveEnvScale) < 0.015) {
    return;
  }
  activeCarEnvMode = mode;
  activeCarLiveEnvScale = clamped;
  trackedCarSurfaces.forEach((rec) => {
    rec.mat.envMapIntensity =
      mode === 'outdoor' ? rec.outdoorEnv * clamped : rec.showroomEnv;
  });
}

export function setCarMaterialQuality(tier: 'low' | 'medium' | 'high' | string): void {
  const norm = String(tier || 'medium').toLowerCase();
  const scale = norm === 'low' ? 0.80 : norm === 'high' ? 1.05 : 0.94;
  setCarEnvironmentMode(activeCarEnvMode, scale);
}

export function untrackCarMaterial(mat: THREE.Material | null | undefined): void {
  if (!mat) return;
  untrackPaintMaterial(mat);
  trackedCarSurfaces.delete(mat as THREE.MeshStandardMaterial);
}

function registerCarSurfaceEnv(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  showroomEnv: number,
  outdoorEnv: number
): void {
  trackedCarSurfaces.set(mat, { mat, showroomEnv, outdoorEnv });
  mat.envMapIntensity =
    activeCarEnvMode === 'outdoor' ? outdoorEnv * activeCarLiveEnvScale : showroomEnv;
}

function isTinyPlaceholderTexture(tex: THREE.Texture | null | undefined): boolean {
  if (!tex) return false;
  const img = tex.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined;
  if (!img) return false;
  const w = img.width || img.naturalWidth || 0;
  const h = img.height || img.naturalHeight || 0;
  return w > 0 && h > 0 && w <= 4 && h <= 4;
}

function setTextureAnisotropy(mat: THREE.MeshStandardMaterial, anisotropy: number): void {
  const aniso = Math.max(1, Math.min(8, anisotropy));
  const maps = [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap, mat.aoMap];
  for (let i = 0; i < maps.length; i++) {
    const t = maps[i];
    if (t && typeof t.anisotropy === 'number' && t.anisotropy < aniso) {
      t.anisotropy = aniso;
    }
  }
}

/**
 * Injects a deterministic HDR luminance ceiling (< 1.06, strictly below 1.12 Midnight bloom
 * threshold) onto non-emissive traffic/rival body paint so close headlights never blow out
 * rear bumpers, paint colors, or baked license plates into pure white.
 */
function applyTrafficHdrBloomGuard(mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial): void {
  if (mat.userData.__lc26TrafficHdrCap) return;
  mat.userData.__lc26TrafficHdrCap = true;

  const prevOnBefore = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.customProgramCacheKey = () => {
    const base = prevKey ? prevKey() : '';
    return base ? `${base}|lc26_traffic_hdrcap_v1` : 'lc26_traffic_hdrcap_v1';
  };
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBefore) prevOnBefore(shader, renderer);
    if (shader.fragmentShader.includes('#include <dithering_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        {
          // Soft knee clamp strictly below HDR bloom threshold (1.12) while preserving hue & plates
          float lc26MaxC = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
          if (lc26MaxC > 1.02) {
            float lc26Soft = 1.02 + (lc26MaxC - 1.02) / (1.0 + (lc26MaxC - 1.02) * 8.0) * 0.06;
            gl_FragColor.rgb *= min(1.06, lc26Soft) / max(lc26MaxC, 1e-4);
          }
        }
        #include <dithering_fragment>
        `
      );
    }
  };
}

export function classifyCarMaterialRole(name?: string | null): CarMaterialRole {
  const low = String(name || '').toLowerCase();
  if (/tail|brake|rear_light|stop_light|stoplight/.test(low)) return 'taillight';
  if (/headlight|head_light|front_light|drl|runninglight/.test(low)) return 'headlight';
  if (/tire|tyre|rubber|padanga/.test(low)) return 'tyre';
  if (/glass_clear|lens|windscreen_clear|headlamp_glass/.test(low)) return 'clear_glass';
  if (/glass|window|windscreen|windshield|canopy|visor/.test(low)) return 'glass';
  if (/carbon/.test(low)) return 'carbon';
  if (/mirror/.test(low)) return 'mirror';
  if (/chrome|rim|wheel|disc|caliper|exhaust|metal|alloy|steel|brushed/.test(low)) return 'brushed';
  if (/seat|alcantara|fabric|leather|interior|carpet|stitch/.test(low)) return 'fabric';
  if (/paint|body|carpaint|chassis|fender|hood|bonnet|door|spoiler|wing|bumper/.test(low)) return 'paint';
  if (/trim|grille|grill|vent|diffuser|splitter|plastic|rubber_trim/.test(low)) return 'trim';
  return 'generic';
}

/**
 * Cleans and upgrades a car `MeshStandardMaterial` / `MeshPhysicalMaterial` through the
 * LibreCorsa material pipeline with balanced automotive PBR, Specular-AA, live outdoor PMREM
 * reflections, and Midnight close-range traffic/rival HDR bloom protection.
 */
export function cleanPortedCarMaterial<T extends THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>(
  srcMat: T,
  options: CleanCarMaterialOptions = {}
): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  const role = options.roleHint ?? classifyCarMaterialRole(srcMat.name);
  const anisotropy = options.anisotropy ?? 4;
  const isTraffic = Boolean(options.isTraffic);
  const isBoxTruck = Boolean(options.isBoxTruck);
  const capHdr = Boolean(options.capHdrLuminance || isTraffic);

  // Strip 1x1..4x4 GLB placeholder maps that cause blotchy/grey artifacts on metallic surfaces
  if (isTinyPlaceholderTexture(srcMat.roughnessMap)) srcMat.roughnessMap = null;
  if (isTinyPlaceholderTexture(srcMat.metalnessMap)) srcMat.metalnessMap = null;
  if (isTinyPlaceholderTexture(srcMat.normalMap)) srcMat.normalMap = null;
  if (isTinyPlaceholderTexture(srcMat.aoMap)) srcMat.aoMap = null;

  setTextureAnisotropy(srcMat, anisotropy);

  // 1. BODY PAINT
  if (role === 'paint') {
    if (isTraffic) {
      let trafficMat: THREE.MeshPhysicalMaterial;
      if ((srcMat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
        trafficMat = srcMat as THREE.MeshPhysicalMaterial;
      } else {
        trafficMat = new THREE.MeshPhysicalMaterial({
          name: srcMat.name,
          color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
          map: srcMat.map || null,
          normalMap: srcMat.normalMap || null,
          roughnessMap: srcMat.roughnessMap || null,
          metalnessMap: srcMat.metalnessMap || null,
          aoMap: srcMat.aoMap || null,
          metalness: srcMat.metalness ?? 0.42,
          roughness: srcMat.roughness ?? 0.22,
          side: srcMat.side ?? THREE.FrontSide,
        });
      }
      // Keep traffic paint albedo gently capped (even with baked diffuse textures!) so close headlights stay crisp
      if (trafficMat.color) {
        const maxC = Math.max(trafficMat.color.r, trafficMat.color.g, trafficMat.color.b);
        const cap = isBoxTruck ? 0.78 : trafficMat.map ? 0.88 : 0.82;
        if (maxC > cap) trafficMat.color.multiplyScalar(cap / maxC);
      }
      trafficMat.clearcoat = isBoxTruck ? 0.18 : 0.78;
      trafficMat.clearcoatRoughness = isBoxTruck ? 0.40 : 0.12;
      trafficMat.roughness = Math.max(isBoxTruck ? 0.48 : 0.22, trafficMat.roughness ?? 0.24);
      trafficMat.metalness = isBoxTruck ? 0.14 : Math.min(0.56, trafficMat.metalness ?? 0.40);
      trafficMat.envMapIntensity = isBoxTruck ? 0.40 : 0.82;
      trafficMat.ior = 1.5;
      applyTrafficHdrBloomGuard(trafficMat);
      applySpecularAa(trafficMat, { strength: 0.78 });
      return trafficMat;
    }

    let phys: THREE.MeshPhysicalMaterial;
    if ((srcMat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      phys = srcMat as THREE.MeshPhysicalMaterial;
    } else {
      phys = new THREE.MeshPhysicalMaterial({
        name: srcMat.name,
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
        map: srcMat.map || null,
        normalMap: srcMat.normalMap || null,
        roughnessMap: srcMat.roughnessMap || null,
        metalnessMap: srcMat.metalnessMap || null,
        aoMap: srcMat.aoMap || null,
        metalness: srcMat.metalness ?? 0.56,
        roughness: srcMat.roughness ?? 0.24,
        side: srcMat.side ?? THREE.FrontSide,
      });
    }
    applyAutomotivePaintFinish(phys, {
      finish: options.paintFinish ?? 'metallic',
      enableFlake: options.enablePaintFlake !== false,
      isLightPaint: isLightCarPaintColor(phys.color),
      capHdrLuminance: capHdr,
    });
    applySpecularAa(phys, { strength: 0.92 });
    return phys;
  }

  // 2. TINTED AUTOMOTIVE GLASS / WINDSHIELD (strictly neutral dark charcoal-slate — ZERO pink/magenta cast!)
  if (role === 'glass' || role === 'clear_glass') {
    const isClear = role === 'clear_glass';
    let glass: THREE.MeshPhysicalMaterial;
    if ((srcMat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      glass = srcMat as THREE.MeshPhysicalMaterial;
    } else {
      glass = new THREE.MeshPhysicalMaterial({
        name: srcMat.name,
        color: new THREE.Color(isClear ? 0x101824 : 0x090d14),
        side: srcMat.side ?? THREE.FrontSide,
      });
    }
    // Strip warm/pinkish diffuse tints from GLB windshields (fixes Viper GTS pink glass!)
    glass.color.setHex(isClear ? 0x101824 : 0x090d14);
    glass.metalness = 0.08;
    glass.roughness = isClear ? 0.055 : 0.075;
    glass.clearcoat = 0.92;
    glass.clearcoatRoughness = 0.05;
    glass.ior = 1.52;
    glass.iridescence = 0.0;
    glass.sheen = 0.0;
    if (isTraffic) {
      glass.envMapIntensity = 0.96;
      applyTrafficHdrBloomGuard(glass);
    } else {
      registerCarSurfaceEnv(glass, isClear ? 0.78 : 0.88, isClear ? 1.18 : 1.32);
    }
    if (glass.transparent) {
      glass.opacity = Math.max(isClear ? 0.34 : 0.72, glass.opacity ?? 0.80);
    }
    applySpecularAa(glass, { strength: 0.92 });
    return glass;
  }

  // 3. PERFORMANCE VULCANISED RUBBER TYRES (matte charcoal + subtle sheen + procedural micro-grain)
  if (role === 'tyre') {
    let tyreMat: THREE.MeshPhysicalMaterial;
    if ((srcMat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      tyreMat = srcMat as THREE.MeshPhysicalMaterial;
    } else {
      tyreMat = new THREE.MeshPhysicalMaterial({
        name: srcMat.name,
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color(TYRE_RUBBER_HEX),
        map: srcMat.map || null,
        normalMap: srcMat.normalMap || null,
        roughnessMap: srcMat.roughnessMap || null,
        aoMap: srcMat.aoMap || null,
        side: srcMat.side ?? THREE.FrontSide,
      });
    }
    const { bumpMap, roughnessMap } = getSharedRubberGrainTextures();
    // Subtle vulcanised charcoal (#1c1f24); when a diffuse map exists, avoid multiplying it down to pitch-black
    if (tyreMat.map) {
      tyreMat.color.setHex(0x8c94a0);
    } else {
      tyreMat.color.setHex(TYRE_RUBBER_HEX);
    }
    tyreMat.metalness = 0.0;
    tyreMat.metalnessMap = null;
    tyreMat.clearcoat = 0.0;
    tyreMat.clearcoatRoughness = 1.0;
    tyreMat.roughness = TYRE_ROUGHNESS;
    tyreMat.roughnessMap = roughnessMap; // always override low/glossy GLB roughnessMaps on tyres
    tyreMat.sheen = TYRE_SHEEN;
    tyreMat.sheenRoughness = TYRE_SHEEN_ROUGHNESS;
    tyreMat.sheenColor = new THREE.Color(TYRE_SHEEN_COLOR_HEX);
    tyreMat.specularIntensity = 0.34;
    tyreMat.envMapIntensity = TYRE_ENV_INTENSITY;
    if (!tyreMat.normalMap && !tyreMat.bumpMap) {
      tyreMat.bumpMap = bumpMap;
      tyreMat.bumpScale = TYRE_BUMP_SCALE;
    }
    tyreMat.needsUpdate = true;
    return tyreMat;
  }

  // 4. BRUSHED METAL / RIMS / CHROME / EXHAUST (high-contrast metallic rims against matte charcoal rubber)
  if (role === 'brushed' || role === 'mirror') {
    const isMirror = role === 'mirror';
    const mLow = String(srcMat.name || '').toLowerCase();
    const isRimOrSpoke = /rim|wheel|alloy|spoke/.test(mLow);
    srcMat.metalness = isMirror
      ? 0.94
      : isRimOrSpoke
        ? Math.max(0.85, Math.min(0.94, srcMat.metalness ?? 0.90))
        : Math.max(0.78, srcMat.metalness ?? 0.86);
    srcMat.roughness = isMirror
      ? 0.07
      : isRimOrSpoke
        ? Math.min(0.30, Math.max(0.18, srcMat.roughness ?? 0.22))
        : Math.min(0.28, Math.max(0.16, srcMat.roughness ?? 0.21));
    if (isTraffic) {
      srcMat.envMapIntensity = 0.82;
      applyTrafficHdrBloomGuard(srcMat);
    } else {
      registerCarSurfaceEnv(
        srcMat,
        isMirror ? 0.96 : isRimOrSpoke ? 1.25 : 0.98,
        isMirror ? 1.32 : isRimOrSpoke ? 1.35 : 1.24
      );
    }
    applySpecularAa(srcMat, { strength: 1.0 });
    return srcMat;
  }

  // 5. CARBON FIBER AERO TRIM
  if (role === 'carbon') {
    srcMat.metalness = Math.min(0.38, srcMat.metalness ?? 0.30);
    srcMat.roughness = Math.max(0.24, Math.min(0.36, srcMat.roughness ?? 0.28));
    if (isTraffic) {
      srcMat.envMapIntensity = 0.74;
      applyTrafficHdrBloomGuard(srcMat);
    } else {
      registerCarSurfaceEnv(srcMat, 0.70, 1.06);
    }
    applySpecularAa(srcMat, { strength: 0.84 });
    return srcMat;
  }

  // 6. FLUSH EMISSIVE HEADLIGHTS & TAILLIGHTS (strictly untouched by HDR cap so lamps glow!)
  if (role === 'headlight' || role === 'taillight') {
    srcMat.roughness = Math.min(0.14, srcMat.roughness ?? 0.10);
    srcMat.metalness = Math.min(0.26, srcMat.metalness ?? 0.16);
    srcMat.envMapIntensity = 0.95;
    srcMat.toneMapped = true;
    return srcMat;
  }

  // 7. INTERIOR FABRIC / ALCANTARA / LEATHER
  if (role === 'fabric') {
    srcMat.metalness = 0.02;
    srcMat.roughness = Math.max(0.78, srcMat.roughness ?? 0.84);
    srcMat.envMapIntensity = 0.24;
    return srcMat;
  }

  // 8. TRIM / GRILLES / GENERIC
  const isGrilleOrVent = /grill|grille|vent/i.test(srcMat.name || '');
  if (isGrilleOrVent) {
    srcMat.roughness = 0.92;
    srcMat.metalness = 0.06;
    srcMat.envMapIntensity = 0.08;
    if (capHdr) {
      applyTrafficHdrBloomGuard(srcMat);
    }
    return srcMat;
  }
  srcMat.roughness = Math.max(0.34, srcMat.roughness ?? 0.44);
  srcMat.metalness = Math.min(0.42, srcMat.metalness ?? 0.22);
  srcMat.envMapIntensity = isTraffic ? 0.56 : 0.68;
  if (capHdr) {
    applyTrafficHdrBloomGuard(srcMat);
  }
  applySpecularAa(srcMat, { strength: 0.72 });
  return srcMat;
}
