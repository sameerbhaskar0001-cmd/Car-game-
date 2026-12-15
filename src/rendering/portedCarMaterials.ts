import * as THREE from 'three';
import { tagPaintDetail } from './paintFinish';
import { patchTyreLook } from './tyreLook';

/**
 * Ported Car Material Classification & PBR Shader Pipeline — adapted from LibreCorsa (`ported-car-materials.ts`).
 *
 * Calibrated for Phase 1 Visual Polish:
 *  - Bright/white paint luminance & envMapIntensity damping so light cars (like Viper GTS) never blow out
 *  - Sleek dark neutral reflective automotive glass (zero pink/magenta tint)
 *  - Flush HDR taillight/headlight sheen under GT7 tone mapping (zero protruding boxes)
 *  - Full backward compatibility with `cleanPortedCarMaterial`, `untrackCarMaterial`, and `setCarMaterialQuality`
 */

export type CarMaterialRoleHint =
  | 'paint'
  | 'glass'
  | 'tyre'
  | 'carbon'
  | 'mirror'
  | 'brushed'
  | 'taillight'
  | 'headlight'
  | 'trim'
  | 'interior'
  | 'other';

export interface CleanPortedCarMaterialOptions {
  roleHint?: CarMaterialRoleHint | string;
  anisotropy?: number;
  isTraffic?: boolean;
  isBoxTruck?: boolean;
  enablePaintFlake?: boolean;
}

const trackedCarMaterials = new Set<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>();
let currentQualityTier: 'low' | 'medium' | 'high' = 'medium';

const _lumaColor = new THREE.Color();

function inferRole(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  hint?: string
): CarMaterialRoleHint {
  if (hint) {
    const h = hint.toLowerCase();
    if (h === 'paint' || h === 'body') return 'paint';
    if (h === 'glass' || h === 'window') return 'glass';
    if (h === 'tyre' || h === 'tire') return 'tyre';
    if (h === 'carbon') return 'carbon';
    if (h === 'mirror') return 'mirror';
    if (h === 'brushed' || h === 'chrome' || h === 'rim') return 'brushed';
    if (h === 'taillight' || h === 'brake') return 'taillight';
    if (h === 'headlight' || h === 'lamp') return 'headlight';
    if (h === 'trim') return 'trim';
    if (h === 'interior') return 'interior';
  }
  const n = String(mat.name || '').toLowerCase();
  if (/(tail|brake|glass_red|optics)/i.test(n)) return 'taillight';
  if (/(headlight|headlamp|drl|hud_leds)/i.test(n)) return 'headlight';
  if (/(tyre|tire|rubber|padanga)/i.test(n)) return 'tyre';
  if (/(glass|window|windscreen|windshield)/i.test(n)) return 'glass';
  if (/(carbon)/i.test(n)) return 'carbon';
  if (/(mirror)/i.test(n)) return 'mirror';
  if (/(chrome|rim|alloy|disc|exhaust|metal)/i.test(n)) return 'brushed';
  if (/(interior|seat|dash|cockpit)/i.test(n)) return 'interior';
  if (/(trim|grille|plastic|underbody|base_material)/i.test(n)) return 'trim';
  return 'other';
}

function applyQualityToTrackedMaterial(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  tier: 'low' | 'medium' | 'high'
): void {
  const baseEnv = typeof mat.userData?.lcBaseEnvInt === 'number' ? mat.userData.lcBaseEnvInt : mat.envMapIntensity;
  const baseClearcoat =
    typeof mat.userData?.lcBaseClearcoat === 'number'
      ? mat.userData.lcBaseClearcoat
      : (mat as THREE.MeshPhysicalMaterial).clearcoat ?? 0;

  const envMult = tier === 'low' ? 0.78 : tier === 'medium' ? 0.94 : 1.0;
  mat.envMapIntensity = baseEnv * envMult;

  if (mat instanceof THREE.MeshPhysicalMaterial && baseClearcoat > 0) {
    const prevCc = mat.clearcoat;
    const nextCc = tier === 'low' ? Math.min(0.55, baseClearcoat) : baseClearcoat;
    mat.clearcoat = nextCc;
    // Scalar uniform updates (envMapIntensity, non-zero clearcoat) do NOT require program recompilation!
    if ((prevCc > 0) !== (nextCc > 0)) {
      mat.needsUpdate = true;
    }
  }
}

export function setCarMaterialQuality(tier: 'low' | 'medium' | 'high' | string): void {
  const norm = String(tier || 'medium').toLowerCase();
  const nextTier = norm === 'low' ? 'low' : norm === 'high' ? 'high' : 'medium';
  if (nextTier === currentQualityTier) return;
  currentQualityTier = nextTier;
  trackedCarMaterials.forEach((mat) => {
    applyQualityToTrackedMaterial(mat, currentQualityTier);
  });
}

export function untrackCarMaterial(mat: THREE.Material | null | undefined): void {
  if (!mat) return;
  trackedCarMaterials.delete(mat as THREE.MeshStandardMaterial);
}

/**
 * Cleans and upgrades a ported car material (player Supercar or civilian traffic vehicle)
 * using LibreCorsa's PBR classification, bright-albedo clamping, and Specular AA readiness.
 */
export function cleanPortedCarMaterial<T extends THREE.MeshStandardMaterial>(
  srcMat: T,
  options?: CleanPortedCarMaterialOptions
): T {
  if (!srcMat || !(srcMat instanceof THREE.MeshStandardMaterial)) {
    return srcMat;
  }

  const role = inferRole(srcMat, options?.roleHint);
  const isTraffic = Boolean(options?.isTraffic);
  const isBoxTruck = Boolean(options?.isBoxTruck);
  const aniso = options?.anisotropy ?? 4;
  const isPhysical = srcMat instanceof THREE.MeshPhysicalMaterial;

  if (srcMat.map) srcMat.map.anisotropy = Math.min(srcMat.map.anisotropy || aniso, aniso);
  if (srcMat.normalMap) srcMat.normalMap.anisotropy = Math.min(srcMat.normalMap.anisotropy || aniso, aniso);

  switch (role) {
    case 'paint': {
      let baseLuma = 0.25;
      if (srcMat.color && !srcMat.map) {
        _lumaColor.copy(srcMat.color);
        baseLuma = _lumaColor.r * 0.2126 + _lumaColor.g * 0.7152 + _lumaColor.b * 0.0722;
        if (baseLuma > 0.62) {
          const targetLuma = 0.62 + (baseLuma - 0.62) * 0.42;
          srcMat.color.multiplyScalar(targetLuma / baseLuma);
          baseLuma = targetLuma;
        } else if (!isTraffic && baseLuma > 0.0005 && baseLuma < 0.032) {
          // Gently lift near-black obsidian/stealth paints (GT-86, Le Mans) so sculpted fenders & creases stay legible
          const liftFloor = 0.022 + baseLuma * 0.35;
          srcMat.color.multiplyScalar(liftFloor / baseLuma);
          baseLuma = liftFloor;
        }
      }
      // Lift env reflection slightly on dark cars while keeping bright white cars damped against wash-out
      const lumaEnvDamp = THREE.MathUtils.lerp(1.26, 0.76, THREE.MathUtils.smoothstep(baseLuma, 0.06, 0.68));
      if (isBoxTruck) {
        srcMat.metalness = Math.min(srcMat.metalness, 0.16);
        srcMat.roughness = Math.max(srcMat.roughness, 0.46);
        srcMat.envMapIntensity = Math.min(srcMat.envMapIntensity || 0.55, 0.58);
      } else {
        if (baseLuma > 0.52) {
          srcMat.metalness = Math.min(srcMat.metalness, 0.36);
          srcMat.roughness = Math.max(srcMat.roughness, 0.22);
        }
        srcMat.envMapIntensity = (isTraffic ? 0.88 : 1.12) * lumaEnvDamp;
        if (isPhysical) {
          srcMat.clearcoat = isTraffic ? 0.80 : Math.max(srcMat.clearcoat || 0.94, 0.94);
          srcMat.clearcoatRoughness = isTraffic ? 0.09 : Math.max(srcMat.clearcoatRoughness || 0.055, 0.055);
          srcMat.ior = 1.52;
        }
        if (options?.enablePaintFlake && !isTraffic) {
          tagPaintDetail(srcMat, { flake: 0.18, peel: 0.05 });
        }
      }
      break;
    }

    case 'glass': {
      // Sleek dark neutral tinted reflective glass (never pink!)
      srcMat.color.setHex(isTraffic ? 0x070d16 : 0x050911);
      if (srcMat.emissive) {
        srcMat.emissive.setHex(0x000000);
        srcMat.emissiveIntensity = 0.0;
      }
      srcMat.metalness = isTraffic ? 0.16 : 0.12;
      srcMat.roughness = 0.048;
      srcMat.envMapIntensity = isTraffic ? 1.15 : 1.32;
      if (isPhysical) {
        srcMat.clearcoat = 1.0;
        srcMat.clearcoatRoughness = 0.03;
        srcMat.ior = 1.52;
        srcMat.reflectivity = 0.94;
        if ('iridescence' in srcMat) srcMat.iridescence = 0.0;
      }
      break;
    }

    case 'tyre': {
      srcMat.metalness = 0.04;
      srcMat.roughness = Math.max(srcMat.roughness, 0.72);
      srcMat.envMapIntensity = isTraffic ? 0.34 : 0.42;
      patchTyreLook(srcMat);
      break;
    }

    case 'carbon': {
      srcMat.metalness = 0.20;
      srcMat.roughness = 0.28;
      srcMat.envMapIntensity = isTraffic ? 0.68 : 0.94;
      if (isPhysical) {
        srcMat.clearcoat = 0.88;
        srcMat.clearcoatRoughness = 0.09;
      }
      break;
    }

    case 'mirror': {
      srcMat.metalness = 0.96;
      srcMat.roughness = 0.06;
      srcMat.envMapIntensity = 1.24;
      break;
    }

    case 'brushed': {
      srcMat.metalness = Math.max(srcMat.metalness, 0.82);
      srcMat.roughness = THREE.MathUtils.clamp(srcMat.roughness, 0.16, 0.30);
      srcMat.envMapIntensity = isTraffic ? 0.88 : 1.08;
      break;
    }

    case 'taillight':
    case 'headlight': {
      srcMat.metalness = 0.08;
      srcMat.roughness = 0.10;
      srcMat.envMapIntensity = 0.96;
      if (isPhysical) {
        srcMat.clearcoat = 1.0;
        srcMat.clearcoatRoughness = 0.04;
      }
      break;
    }

    case 'trim': {
      srcMat.metalness = Math.min(srcMat.metalness, 0.32);
      srcMat.roughness = Math.max(srcMat.roughness, 0.48);
      srcMat.envMapIntensity = Math.min(srcMat.envMapIntensity || 0.55, 0.55);
      break;
    }

    case 'interior': {
      srcMat.metalness = 0.04;
      srcMat.roughness = Math.max(srcMat.roughness, 0.76);
      srcMat.envMapIntensity = 0.22;
      break;
    }

    default: {
      srcMat.envMapIntensity = Math.min(srcMat.envMapIntensity || 0.78, 0.92);
      break;
    }
  }

  srcMat.userData = {
    ...(srcMat.userData || {}),
    lcBaseEnvInt: srcMat.envMapIntensity,
    lcBaseClearcoat: isPhysical ? srcMat.clearcoat : 0,
  };
  trackedCarMaterials.add(srcMat);
  applyQualityToTrackedMaterial(srcMat, currentQualityTier);
  return srcMat;
}
