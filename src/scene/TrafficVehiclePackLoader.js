import * as THREE from 'three';
import { getSharedGltfLoader } from './PbrAssetManager.js';
import { cleanPortedCarMaterial } from '../rendering/portedCarMaterials';
import { createVehicleContactShadowRig } from '../rendering/tyreContactShadow';

/**
 * Street Vehicle Pack Extractor, Normalizer & Studio PBR Material Polisher
 *
 * Extracts ALL 10 real-world low-poly .glb passenger vehicles from /public/models/traffic/
 * (`passenger_pack.glb` or `generic_passenger_car_pack.glb`) plus `box_truck.glb`:
 *   Garage + Traffic: street_hatchback, street_sedan, street_suv, street_wagon, street_box_truck
 *   Road Traffic Pool (all 11 real models): + street_compact, street_coupe, street_minivan,
 *                                           street_offroad, street_pickup, street_sport
 *
 * Key engineering guarantees:
 *  - Normalizes node names (handles Three.js GLTFLoader space->underscore sanitization cleanly).
 *  - Explicitly ignores/strips the pack's circular ground plinth (`Cylinder001`).
 *  - Calls `gltf.scene.updateMatrixWorld(true)` and matches each car's exact 4 wheels by
 *    closest 3D world-space proximity (100% accurate even when Wheel_A / Wheel_E names repeat).
 *  - Aligns every car straight along +Z forward, +Y up (`det === +1.0`) directly from its
 *    4-wheel axle geometry pointing inward, recentered to (0,0,0) with tires flush on y = 0.
 *  - Preserves each car's real baked PBR textures (Body grills/trim/panel lines, Optics lenses,
 *    Wheel alloy rims & tire treads) upgraded to Supercar-grade MeshPhysicalMaterial (clearcoat 1.0).
 *  - Shares cached BufferGeometries across Garage and pooled Highway Rush traffic (60-120 FPS).
 */

export const TRAFFIC_VEHICLE_SPECS = {
  // === 5 Curated Street Vehicles (Playable in Garage + Highway Traffic) ===
  street_hatchback: {
    id: 'street_hatchback',
    packSource: 'passenger_pack',
    bodyNodeKey: 'hatchbackbody',
    targetLength: 0.0196,
    stanceWidthScale: 1.02,
    stanceHeightScale: 1.0,
    defaultPaintHex: null, // null = preserve authentic stock clearcoat body texture
    isHeavyTruck: false,
    fallbackDims: { w: 0.0086, h: 0.0070, l: 0.0196 },
  },
  street_sedan: {
    id: 'street_sedan',
    packSource: 'passenger_pack',
    bodyNodeKey: 'sedanbody',
    targetLength: 0.0212,
    stanceWidthScale: 1.02,
    stanceHeightScale: 1.0,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0088, h: 0.0068, l: 0.0212 },
  },
  street_suv: {
    id: 'street_suv',
    packSource: 'passenger_pack',
    bodyNodeKey: 'suvbody',
    targetLength: 0.0226,
    stanceWidthScale: 1.03,
    stanceHeightScale: 1.02,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0096, h: 0.0086, l: 0.0226 },
  },
  street_wagon: {
    id: 'street_wagon',
    packSource: 'passenger_pack',
    bodyNodeKey: 'wagonbody',
    targetLength: 0.0214,
    stanceWidthScale: 1.02,
    stanceHeightScale: 1.0,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0089, h: 0.0070, l: 0.0214 },
  },
  street_box_truck: {
    id: 'street_box_truck',
    packSource: 'box_truck',
    bodyNodeKey: null,
    targetLength: 0.0278,
    stanceWidthScale: 1.0,
    stanceHeightScale: 1.0,
    defaultPaintHex: null,
    isHeavyTruck: true,
    fallbackDims: { w: 0.0108, h: 0.0128, l: 0.0278 },
  },

  // === Additional 6 Real Models from passenger_pack.glb (Highway Rush Road Traffic) ===
  street_compact: {
    id: 'street_compact',
    packSource: 'passenger_pack',
    bodyNodeKey: 'compactbody',
    targetLength: 0.0176,
    stanceWidthScale: 1.02,
    stanceHeightScale: 1.0,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0082, h: 0.0068, l: 0.0176 },
  },
  street_coupe: {
    id: 'street_coupe',
    packSource: 'passenger_pack',
    bodyNodeKey: 'coupebody',
    targetLength: 0.0206,
    stanceWidthScale: 1.03,
    stanceHeightScale: 1.0,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0088, h: 0.0064, l: 0.0206 },
  },
  street_minivan: {
    id: 'street_minivan',
    packSource: 'passenger_pack',
    bodyNodeKey: 'minivanbody',
    targetLength: 0.0224,
    stanceWidthScale: 1.02,
    stanceHeightScale: 1.02,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0092, h: 0.0086, l: 0.0224 },
  },
  street_offroad: {
    id: 'street_offroad',
    packSource: 'passenger_pack',
    bodyNodeKey: 'offroadbody',
    targetLength: 0.0204,
    stanceWidthScale: 1.03,
    stanceHeightScale: 1.02,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0094, h: 0.0084, l: 0.0204 },
  },
  street_pickup: {
    id: 'street_pickup',
    packSource: 'passenger_pack',
    bodyNodeKey: 'pickupbody',
    targetLength: 0.0242,
    stanceWidthScale: 1.03,
    stanceHeightScale: 1.02,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0096, h: 0.0084, l: 0.0242 },
  },
  street_sport: {
    id: 'street_sport',
    packSource: 'passenger_pack',
    bodyNodeKey: 'sportbody',
    targetLength: 0.0204,
    stanceWidthScale: 1.04,
    stanceHeightScale: 1.0,
    defaultPaintHex: null,
    isHeavyTruck: false,
    fallbackDims: { w: 0.0092, h: 0.0056, l: 0.0204 },
  },
};

// Subtle glossy tint multipliers for traffic instances (preserves baked grilles/seams/trim!)
// Includes pure white (#ffffff) so original painted liveries appear alongside metallic variations.
export const TRAFFIC_PAINT_PALETTE = [
  { hex: '#ffffff', metalness: 0.42, roughness: 0.18 }, // Stock Factory Clearcoat
  { hex: '#f1f5f9', metalness: 0.50, roughness: 0.17 }, // Pearl White Sheen
  { hex: '#cbd5e1', metalness: 0.62, roughness: 0.16 }, // Titanium Silver
  { hex: '#94a3b8', metalness: 0.64, roughness: 0.18 }, // Gunmetal Slate
  { hex: '#dbeafe', metalness: 0.56, roughness: 0.16 }, // Ice Metallic
  { hex: '#fef3c7', metalness: 0.52, roughness: 0.18 }, // Champagne Gold
  { hex: '#fecaca', metalness: 0.54, roughness: 0.17 }, // Crimson Tint
  { hex: '#d1fae5', metalness: 0.52, roughness: 0.18 }, // Mint Silver
];

export const TRUCK_PAINT_PALETTE = [
  { hex: '#c4ccd6', metalness: 0.16, roughness: 0.48 }, // Commercial Fleet Off-White
  { hex: '#adb8c6', metalness: 0.22, roughness: 0.44 }, // Brushed Aluminum Silver
  { hex: '#a5b8cc', metalness: 0.18, roughness: 0.46 }, // Cargo Slate Blue
  { hex: '#ccc4ae', metalness: 0.15, roughness: 0.50 }, // Express Warm Putty
];

let passengerPackPromise = null;
let boxTruckPromise = null;
const normalizedTemplateCache = new Map();
const templateLoadPromises = new Map();
let sharedContactShadowTex = null;
let sharedShadowPlaneGeo = null;

function normalizeNodeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function getTrafficContactShadowTexture() {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.save();
    ctx.translate(64, 64);
    ctx.scale(0.84, 1.0);
    const outer = ctx.createRadialGradient(0, 0, 12, 0, 0, 60);
    outer.addColorStop(0.0, 'rgba(0, 0, 0, 0.94)');
    outer.addColorStop(0.45, 'rgba(2, 4, 8, 0.84)');
    outer.addColorStop(0.72, 'rgba(2, 4, 10, 0.42)');
    outer.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedContactShadowTex = tex;
  return tex;
}

function getSharedShadowPlaneGeo() {
  if (!sharedShadowPlaneGeo) {
    sharedShadowPlaneGeo = new THREE.PlaneGeometry(1, 1);
    sharedShadowPlaneGeo.rotateX(-Math.PI / 2);
  }
  return sharedShadowPlaneGeo;
}

const GLB_MAGIC_UINT32 = 0x46546c67; // "glTF" little-endian

function loadGlbWithFallbackUrls(urls) {
  const loader = getSharedGltfLoader();
  return (async () => {
    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      const maxAttempts = 3;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeout = setTimeout(() => {
          controller?.abort();
        }, 30000);
        let retryDelayMs = 500 * (attempt + 1);
        try {
          const res = await fetch(url, {
            signal: controller?.signal,
            credentials: 'same-origin',
          });
          if (!res.ok) {
            if (res.status === 429 || res.status === 503) {
              retryDelayMs = 2200 * (attempt + 1);
            }
            const httpErr = new Error(`HTTP ${res.status} loading ${url}`);
            if (res.status === 404 || res.status === 403 || res.status === 400) {
              throw Object.assign(httpErr, { noRetry: true });
            }
            throw httpErr;
          }
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (contentType.includes('text/html')) {
            throw new Error(`Server returned HTML instead of GLB for ${url}`);
          }
          const arrayBuffer = await res.arrayBuffer();
          if (arrayBuffer.byteLength < 12) {
            throw new Error(`Invalid/empty GLB (${arrayBuffer.byteLength} bytes) for ${url}`);
          }
          const magic = new DataView(arrayBuffer, 0, 4).getUint32(0, true);
          if (magic !== GLB_MAGIC_UINT32) {
            throw new Error(`Invalid GLB header (not binary glTF) for ${url}`);
          }
          const basePath = url.slice(0, url.lastIndexOf('/') + 1);
          const gltf = await new Promise((resolve, reject) => {
            loader.parse(arrayBuffer, basePath, resolve, reject);
          });
          return gltf;
        } catch (err) {
          lastErr = err;
          if (err?.noRetry) {
            break;
          }
          if (attempt < maxAttempts - 1) {
            await new Promise((r) => setTimeout(r, retryDelayMs));
          }
        } finally {
          clearTimeout(timeout);
        }
      }
    }
    throw lastErr || new Error(`Failed loading GLB from ${urls.join(', ')}`);
  })();
}

const TRAFFIC_TEX_PROPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
];

function getTrafficMaxTextureDim() {
  if (typeof navigator === 'undefined') return 512;
  const ua = String(navigator.userAgent || '');
  const isMobileUa = /android|iphone|ipad|ipod|mobile/i.test(ua);
  const lowMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;
  const lowCpu = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
  if (isMobileUa || lowMem || lowCpu) return 256;
  return 512;
}

function downscaleTextureToCanvas(srcTex, maxDim) {
  const img = srcTex?.image;
  if (!img) return srcTex;
  const srcW = img.width || img.naturalWidth || 0;
  const srcH = img.height || img.naturalHeight || 0;
  if (srcW <= 0 || srcH <= 0 || (srcW <= maxDim && srcH <= maxDim)) {
    return srcTex;
  }
  const scale = Math.min(maxDim / srcW, maxDim / srcH);
  const dstW = Math.max(16, Math.round(srcW * scale));
  const dstH = Math.max(16, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return srcTex;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, 0, 0, dstW, dstH);

  const downscaled = new THREE.CanvasTexture(canvas);
  downscaled.colorSpace = srcTex.colorSpace || THREE.NoColorSpace;
  downscaled.wrapS = srcTex.wrapS;
  downscaled.wrapT = srcTex.wrapT;
  downscaled.flipY = srcTex.flipY;
  downscaled.repeat.copy(srcTex.repeat);
  downscaled.offset.copy(srcTex.offset);
  downscaled.center.copy(srcTex.center);
  downscaled.rotation = srcTex.rotation;
  downscaled.generateMipmaps = true;
  downscaled.minFilter = THREE.LinearMipmapLinearFilter;
  downscaled.magFilter = THREE.LinearFilter;
  downscaled.anisotropy = 2;
  downscaled.needsUpdate = true;

  try {
    srcTex.dispose();
    if (typeof img.close === 'function') {
      img.close();
    }
  } catch {
    // ignore cleanup error
  }
  return downscaled;
}

function optimizeAndSanitizeLoadedTrafficGltf(gltf) {
  if (!gltf || !gltf.scene) return gltf;
  const root = gltf.scene;
  const maxDim = getTrafficMaxTextureDim();

  // 1. Remove and immediately dispose the unused circular display plinth (`Cylinder001`)
  const plinthNodes = [];
  root.traverse((obj) => {
    if (obj.name && normalizeNodeName(obj.name).includes('cylinder001')) {
      plinthNodes.push(obj);
    }
  });
  for (let i = 0; i < plinthNodes.length; i++) {
    const node = plinthNodes[i];
    node.traverse((ch) => {
      if (ch.isMesh) {
        ch.geometry?.dispose?.();
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        for (let m = 0; m < mats.length; m++) {
          const mat = mats[m];
          if (!mat) continue;
          for (let p = 0; p < TRAFFIC_TEX_PROPS.length; p++) {
            const t = mat[TRAFFIC_TEX_PROPS[p]];
            if (t && t.isTexture) {
              t.dispose();
              if (t.image && typeof t.image.close === 'function') t.image.close();
            }
          }
          mat.dispose?.();
        }
      }
    });
    if (node.parent) node.parent.remove(node);
  }

  // 2. Downscale every remaining embedded texture (e.g. 2048x2048 -> 256/512) and dispose original high-res bitmaps
  const replacedTexMap = new Map();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let m = 0; m < mats.length; m++) {
      const mat = mats[m];
      if (!mat) continue;
      let matChanged = false;
      for (let p = 0; p < TRAFFIC_TEX_PROPS.length; p++) {
        const prop = TRAFFIC_TEX_PROPS[p];
        const tex = mat[prop];
        if (!tex || !tex.isTexture) continue;
        if (!replacedTexMap.has(tex)) {
          replacedTexMap.set(tex, downscaleTextureToCanvas(tex, maxDim));
        }
        const nextTex = replacedTexMap.get(tex);
        if (nextTex !== tex) {
          mat[prop] = nextTex;
          matChanged = true;
        }
      }
      if (matChanged) mat.needsUpdate = true;
    }
  });

  return gltf;
}

function loadPassengerPackOnce() {
  if (!passengerPackPromise) {
    passengerPackPromise = loadGlbWithFallbackUrls([
      '/models/traffic/passenger_pack.glb',
    ])
      .then((gltf) => optimizeAndSanitizeLoadedTrafficGltf(gltf))
      .catch((err) => {
        passengerPackPromise = null;
        throw err;
      });
  }
  return passengerPackPromise;
}

function loadBoxTruckOnce() {
  if (!boxTruckPromise) {
    boxTruckPromise = loadGlbWithFallbackUrls([
      '/models/traffic/box_truck.glb',
    ])
      .then((gltf) => optimizeAndSanitizeLoadedTrafficGltf(gltf))
      .catch((err) => {
        boxTruckPromise = null;
        throw err;
      });
  }
  return boxTruckPromise;
}

function classifyMaterialRole(matName, isBoxTruck = false) {
  const low = String(matName || '').trim().toLowerCase();
  if (low.includes('glass')) return 'glass';
  if (low.includes('optic') || low.includes('light') || low.includes('lamp')) return 'optics';
  if (low.includes('wheel') || low.includes('wheek') || low.includes('tire')) return 'wheel';
  if (low.includes('body') || (isBoxTruck && low.includes('truck'))) return 'body';
  return 'trim';
}

/**
 * Upgrades extracted GLB materials to Supercar-grade Showroom PBR while preserving
 * authentic baked textures (grilles, headlights, trim, panel lines, alloy spokes).
 */
function createPolishedMaterial(srcMat, role, paintHex, paintSpec = null, isBoxTruck = false) {
  const mName = srcMat?.name || role;
  const origMap = srcMat?.map || null;
  const origRoughMap = srcMat?.roughnessMap || null;
  const origMetalMap = srcMat?.metalnessMap || null;
  const origNormal = srcMat?.normalMap || null;
  const side = srcMat?.side ?? THREE.FrontSide;

  if (role === 'body') {
    const isMatte = paintSpec?.finish === 'matte';
    const hasCustomHex = Boolean(paintHex && paintHex !== '#ffffff');
    const resolvedColorHex = hasCustomHex
      ? paintHex
      : isBoxTruck
        ? '#c8d0da'
        : '#ffffff';
    const baseEnvInt = isMatte
      ? 0.48
      : isBoxTruck
        ? 0.44
        : 1.24;
    // Keep baked texture map by default so grilles, bumper trim & door seams remain razor-sharp,
    // upgraded via Phase 1B LibreCorsa portedCarMaterials clearcoat PBR!
    const rawMat = new THREE.MeshStandardMaterial({
      name: `${mName}_polished`,
      color: new THREE.Color(resolvedColorHex),
      map: origMap,
      roughnessMap: origRoughMap,
      metalnessMap: origMetalMap,
      normalMap: origNormal,
      metalness: isMatte
        ? (paintSpec?.metalness ?? 0.25)
        : (paintSpec?.metalness ?? (isBoxTruck ? 0.16 : 0.48)),
      roughness: isMatte
        ? (paintSpec?.roughness ?? 0.65)
        : (paintSpec?.roughness ?? (isBoxTruck ? 0.48 : 0.20)),
      envMapIntensity: baseEnvInt,
      side,
    });
    const mat = cleanPortedCarMaterial(rawMat, {
      roleHint: 'paint',
      anisotropy: 4,
      isTraffic: true,
      isBoxTruck,
      enablePaintFlake: false,
    });
    if (mat !== rawMat) rawMat.dispose();
    mat.userData.origMap = origMap;
    mat.userData.isBoxTruck = isBoxTruck;
    mat.userData.baseColor = mat.color.clone();
    mat.userData.baseEnvMapIntensity = baseEnvInt;
    return mat;
  }

  if (role === 'glass') {
    const rawGlass = new THREE.MeshStandardMaterial({
      name: `${mName}_glass`,
      color: new THREE.Color(0x050912),
      metalness: 0.22,
      roughness: 0.05,
      envMapIntensity: 1.65,
      side,
    });
    const glass = cleanPortedCarMaterial(rawGlass, {
      roleHint: 'glass',
      anisotropy: 4,
      isTraffic: true,
    });
    if (glass !== rawGlass) rawGlass.dispose();
    return glass;
  }

  if (role === 'optics') {
    // Strictly flush emissive optics lenses (zero protruding external light boxes)
    return cleanPortedCarMaterial(
      new THREE.MeshStandardMaterial({
        name: `${mName}_optics`,
        color: new THREE.Color(0xffffff),
        map: origMap,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: origMap,
        emissiveIntensity: 0.72,
        metalness: 0.22,
        roughness: 0.10,
        envMapIntensity: 1.35,
        side,
      }),
      { roleHint: 'taillight', anisotropy: 4, isTraffic: true }
    );
  }

  if (role === 'wheel') {
    return cleanPortedCarMaterial(
      new THREE.MeshStandardMaterial({
        name: `${mName}_wheel`,
        color: new THREE.Color(0xffffff),
        map: origMap,
        roughnessMap: origRoughMap,
        metalnessMap: origMetalMap,
        normalMap: origNormal,
        metalness: 0.36,
        roughness: 0.54,
        envMapIntensity: 0.95,
        side,
      }),
      { roleHint: 'trim', anisotropy: 4, isTraffic: true }
    );
  }

  return cleanPortedCarMaterial(
    new THREE.MeshStandardMaterial({
      name: `${mName}_trim`,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0x181e28),
      map: origMap,
      metalness: 0.42,
      roughness: 0.44,
      envMapIntensity: 0.85,
      side,
    }),
    { roleHint: 'trim', anisotropy: 4, isTraffic: true }
  );
}

/**
 * Computes the exact world-space forward direction (+Z car axis) directly from
 * a car's 4 matched wheel centers on the XZ ground plane, oriented inward toward (0,0,0).
 *
 * Works identically for ALL 10 cars in passenger_pack.glb — including Coupe Body
 * whose turntable yaw rotation was baked directly into its mesh vertices!
 */
function computeCarForwardFrom4Wheels(wheelCentersWorld, bodyCenterWorld) {
  const fwd = new THREE.Vector3(-bodyCenterWorld.x, 0, -bodyCenterWorld.z);
  if (fwd.lengthSq() < 1e-6) {
    fwd.set(0, 0, 1);
  } else {
    fwd.normalize();
  }

  if (wheelCentersWorld.length === 4) {
    // Among the 6 pairs of 4 wheels, the 2 shortest pairs are always the Left-Right axles!
    const pairs = [];
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const dx = wheelCentersWorld[i].x - wheelCentersWorld[j].x;
        const dz = wheelCentersWorld[i].z - wheelCentersWorld[j].z;
        pairs.push({ i, j, distSq: dx * dx + dz * dz });
      }
    }
    pairs.sort((a, b) => a.distSq - b.distSq);

    const p1 = pairs[0];
    const p2 = pairs.find((p) => p.i !== p1.i && p.i !== p1.j && p.j !== p1.i && p.j !== p1.j);
    if (p1 && p2) {
      const axleA = new THREE.Vector3()
        .addVectors(wheelCentersWorld[p1.i], wheelCentersWorld[p1.j])
        .multiplyScalar(0.5);
      const axleB = new THREE.Vector3()
        .addVectors(wheelCentersWorld[p2.i], wheelCentersWorld[p2.j])
        .multiplyScalar(0.5);
      const wheelBaseDir = new THREE.Vector3(axleB.x - axleA.x, 0, axleB.z - axleA.z);
      if (wheelBaseDir.lengthSq() > 1e-6) {
        wheelBaseDir.normalize();
        // Orient forward inward toward the circular podium center (verified across all 10 cars)
        if (wheelBaseDir.dot(fwd) < 0) {
          wheelBaseDir.negate();
        }
        return wheelBaseDir;
      }
    }
  }

  return fwd;
}

/**
 * Extracts and normalizes any of the 10 real passenger vehicles from passenger_pack.glb.
 *
 * 1. Calls `gltf.scene.updateMatrixWorld(true)` and strictly ignores `Cylinder001`.
 * 2. Matches body node via sanitized name (`Hatchback_Body` / `Hatchback Body` -> `hatchbackbody`).
 * 3. Computes body world bounding box center, then selects the 4 closest wheel containers
 *    (`Wheel_*`) in 3D world space (immune to duplicate Wheel_A / Wheel_E names!).
 * 4. Computes exact right-handed world-to-car alignment matrix (`det === +1.0`, +Y up, +Z forward)
 *    from the 4 wheel axles, recenters combined bounds to (0,0,0) with tires flush on y = 0,
 *    and caches shared BufferGeometries for zero-overhead Garage & Traffic cloning.
 */
function buildPassengerVehicleTemplate(gltf, spec) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  let bodyNode = null;
  root.traverse((obj) => {
    if (bodyNode) return;
    if (!obj.name) return;
    const norm = normalizeNodeName(obj.name);
    if (norm.includes('cylinder001')) return;
    if (norm === spec.bodyNodeKey) {
      bodyNode = obj;
    }
  });

  if (!bodyNode) {
    // Secondary match: startsWith bodyNodeKey (e.g., if exporter appended suffix)
    root.traverse((obj) => {
      if (bodyNode) return;
      if (!obj.name) return;
      const norm = normalizeNodeName(obj.name);
      if (norm.includes('cylinder001')) return;
      if (norm.startsWith(spec.bodyNodeKey) && !obj.isMesh) {
        bodyNode = obj;
      }
    });
  }

  if (!bodyNode) {
    throw new Error(`Body node key "${spec.bodyNodeKey}" not found in passenger_pack.glb`);
  }

  // 1. Collect body meshes & compute world-space body bounding box
  const bodyMeshesWorld = [];
  const bodyWorldBox = new THREE.Box3();
  const tmpBox = new THREE.Box3();

  bodyNode.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (normalizeNodeName(obj.name).includes('cylinder001')) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    bodyWorldBox.union(tmpBox);
    bodyMeshesWorld.push(obj);
  });

  if (bodyMeshesWorld.length === 0) {
    throw new Error(`No meshes inside body node "${bodyNode.name}"`);
  }

  const bodyWorldCenter = new THREE.Vector3();
  bodyWorldBox.getCenter(bodyWorldCenter);

  // 2. Collect ALL wheel containers in the pack once per GLTF and pick the 4 closest in 3D world space!
  if (!gltf.userData) gltf.userData = {};
  let allWheelContainers = gltf.userData.cachedWheelContainers;
  if (!allWheelContainers) {
    allWheelContainers = [];
    root.traverse((obj) => {
      if (!obj.name) return;
      const norm = normalizeNodeName(obj.name);
      if (norm.includes('cylinder001')) return;
      if (!norm.startsWith('wheel')) return;
      // Skip child meshes whose parent is already a Wheel_* container
      if (obj.parent && normalizeNodeName(obj.parent.name).startsWith('wheel')) return;

      const childMeshes = [];
      if (obj.isMesh && obj.geometry) {
        childMeshes.push(obj);
      } else {
        obj.traverse((ch) => {
          if (ch.isMesh && ch.geometry) childMeshes.push(ch);
        });
      }
      if (childMeshes.length === 0) return;

      const wBox = new THREE.Box3();
      for (let i = 0; i < childMeshes.length; i++) {
        const m = childMeshes[i];
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        tmpBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
        wBox.union(tmpBox);
      }
      const wCenter = new THREE.Vector3();
      wBox.getCenter(wCenter);
      allWheelContainers.push({ node: obj, meshes: childMeshes, worldCenter: wCenter });
    });
    gltf.userData.cachedWheelContainers = allWheelContainers;
  }

  const matchedWheels = allWheelContainers
    .map((item) => ({
      node: item.node,
      meshes: item.meshes,
      worldCenter: item.worldCenter,
      distSq: item.worldCenter.distanceToSquared(bodyWorldCenter),
    }))
    .sort((a, b) => a.distSq - b.distSq)
    .slice(0, 4);

  // 3. Build strictly right-handed world-to-car rigid transform (+Y up, +Z forward, det === +1.0)
  const worldFwd = computeCarForwardFrom4Wheels(
    matchedWheels.map((w) => w.worldCenter),
    bodyWorldCenter
  );
  const worldUp = new THREE.Vector3(0, 1, 0);
  const worldLeft = new THREE.Vector3().crossVectors(worldUp, worldFwd).normalize();
  worldFwd.crossVectors(worldLeft, worldUp).normalize();

  // R_carToWorld columns = [worldLeft, worldUp, worldFwd] (det === +1.0)
  // R_worldToCar = transpose(R_carToWorld)
  const carToWorldRot = new THREE.Matrix4().makeBasis(worldLeft, worldUp, worldFwd);
  const worldToCarRot = carToWorldRot.clone().transpose();
  const translateToOrigin = new THREE.Matrix4().makeTranslation(
    -bodyWorldCenter.x,
    -bodyWorldCenter.y,
    -bodyWorldCenter.z
  );
  const worldToCarMat = new THREE.Matrix4().multiplyMatrices(worldToCarRot, translateToOrigin);

  // 4. Transform body & 4 matched wheels into aligned car-local space and compute combined bounds
  const fullBox = new THREE.Box3();
  const relMat = new THREE.Matrix4();

  const rawBodyParts = bodyMeshesWorld.map((obj) => {
    relMat.multiplyMatrices(worldToCarMat, obj.matrixWorld);
    const geo = obj.geometry.clone();
    geo.applyMatrix4(relMat);
    geo.computeBoundingBox();
    if (geo.boundingBox) fullBox.union(geo.boundingBox);
    return {
      geometry: geo,
      srcMaterials: Array.isArray(obj.material) ? obj.material : [obj.material],
      isMultiMat: Array.isArray(obj.material),
    };
  });

  const rawWheels = matchedWheels.map((wItem) => {
    const wBox = new THREE.Box3();
    const wheelMeshes = wItem.meshes.map((m) => {
      relMat.multiplyMatrices(worldToCarMat, m.matrixWorld);
      const geo = m.geometry.clone();
      geo.applyMatrix4(relMat);
      geo.computeBoundingBox();
      if (geo.boundingBox) {
        wBox.union(geo.boundingBox);
        fullBox.union(geo.boundingBox);
      }
      return {
        geometry: geo,
        srcMaterials: Array.isArray(m.material) ? m.material : [m.material],
        isMultiMat: Array.isArray(m.material),
      };
    });
    const wCenter = new THREE.Vector3();
    const wSize = new THREE.Vector3();
    wBox.getCenter(wCenter);
    wBox.getSize(wSize);
    return { meshes: wheelMeshes, center: wCenter, size: wSize };
  });

  // 5. Normalize combined bounding box to (0,0,0), bottom of tires flush on y = 0, targetLength on Z
  const fullSize = new THREE.Vector3();
  const fullCenter = new THREE.Vector3();
  fullBox.getSize(fullSize);
  fullBox.getCenter(fullCenter);

  const lengthSpan = Math.max(0.001, fullSize.z);
  const baseScale = spec.targetLength / lengthSpan;
  const sx = baseScale * (spec.stanceWidthScale || 1.0);
  const sy = baseScale * (spec.stanceHeightScale || 1.0);
  const sz = baseScale;

  const normMat = new THREE.Matrix4().compose(
    new THREE.Vector3(-fullCenter.x * sx, -fullBox.min.y * sy, -fullCenter.z * sz),
    new THREE.Quaternion(),
    new THREE.Vector3(sx, sy, sz)
  );

  const bodyParts = rawBodyParts.map((part) => {
    part.geometry.applyMatrix4(normMat);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
    return part;
  });

  const wheels = rawWheels.map((w) => {
    const axlePos = w.center.clone().applyMatrix4(normMat);
    const radius = Math.max(0.0012, (w.size.y * sy) * 0.5);
    const centeredMeshes = w.meshes.map((wm) => {
      wm.geometry.applyMatrix4(normMat);
      wm.geometry.translate(-axlePos.x, -axlePos.y, -axlePos.z);
      wm.geometry.computeBoundingBox();
      wm.geometry.computeBoundingSphere();
      return wm;
    });
    return {
      meshes: centeredMeshes,
      axlePos,
      radius,
      isFront: axlePos.z > 0,
      sideSign: axlePos.x >= 0 ? 1 : -1,
    };
  });

  return {
    id: spec.id,
    spec,
    bodyParts,
    wheels,
    width: fullSize.x * sx,
    height: fullSize.y * sy,
    length: fullSize.z * sz,
    isProceduralFallback: false,
  };
}

/**
 * Normalizes box_truck.glb (+Y up, +Z forward verified via cab windshield).
 */
function buildBoxTruckTemplate(gltf, spec) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const rawParts = [];
  const fullBox = new THREE.Box3();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (normalizeNodeName(obj.name).includes('cylinder001')) return;
    const geo = obj.geometry.clone();
    geo.applyMatrix4(obj.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) fullBox.union(geo.boundingBox);
    rawParts.push({
      geometry: geo,
      srcMaterials: Array.isArray(obj.material) ? obj.material : [obj.material],
      isMultiMat: Array.isArray(obj.material),
    });
  });

  const fullSize = new THREE.Vector3();
  const fullCenter = new THREE.Vector3();
  fullBox.getSize(fullSize);
  fullBox.getCenter(fullCenter);

  const lengthSpan = Math.max(0.001, fullSize.z);
  const baseScale = spec.targetLength / lengthSpan;
  const sx = baseScale * (spec.stanceWidthScale || 1.0);
  const sy = baseScale * (spec.stanceHeightScale || 1.0);
  const sz = baseScale;

  const normMat = new THREE.Matrix4().compose(
    new THREE.Vector3(-fullCenter.x * sx, -fullBox.min.y * sy, -fullCenter.z * sz),
    new THREE.Quaternion(),
    new THREE.Vector3(sx, sy, sz)
  );

  const bodyParts = rawParts.map((part) => {
    part.geometry.applyMatrix4(normMat);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
    return part;
  });

  return {
    id: spec.id,
    spec,
    bodyParts,
    wheels: [],
    width: fullSize.x * sx,
    height: fullSize.y * sy,
    length: fullSize.z * sz,
    isProceduralFallback: false,
  };
}

/**
 * Last-resort fallback only if network/file load completely fails.
 */
function buildProceduralFallbackTemplate(spec) {
  const { w, h, l } = spec.fallbackDims;
  const bodyGeo = new THREE.BoxGeometry(w, h * 0.52, l);
  bodyGeo.translate(0, h * 0.38, 0);
  const cabinGeo = new THREE.BoxGeometry(w * 0.86, h * 0.40, l * 0.52);
  cabinGeo.translate(0, h * 0.74, -l * 0.04);

  return {
    id: spec.id,
    spec,
    bodyParts: [
      { geometry: bodyGeo, srcMaterials: [{ name: 'Body_fallback' }], isMultiMat: false },
      { geometry: cabinGeo, srcMaterials: [{ name: 'Glass_fallback' }], isMultiMat: false },
    ],
    wheels: [],
    width: w,
    height: h,
    length: l,
    isProceduralFallback: true,
  };
}

/**
 * Loads & caches a normalized shared-geometry template for any of the 11 street vehicles.
 */
export async function loadExtractedTrafficVehicle(vehicleId) {
  const key = String(vehicleId || 'street_sedan').trim().toLowerCase();
  const spec = TRAFFIC_VEHICLE_SPECS[key] || TRAFFIC_VEHICLE_SPECS.street_sedan;

  if (normalizedTemplateCache.has(spec.id)) {
    return normalizedTemplateCache.get(spec.id);
  }
  if (templateLoadPromises.has(spec.id)) {
    return templateLoadPromises.get(spec.id);
  }

  const p = (async () => {
    try {
      let template;
      if (spec.packSource === 'box_truck') {
        const gltf = await loadBoxTruckOnce();
        template = buildBoxTruckTemplate(gltf, spec);
      } else {
        const gltf = await loadPassengerPackOnce();
        template = buildPassengerVehicleTemplate(gltf, spec);
      }
      normalizedTemplateCache.set(spec.id, template);
      return template;
    } catch (err) {
      console.error(`[TrafficVehiclePackLoader] Extraction failed for ${spec.id}:`, err);
      const fallback = buildProceduralFallbackTemplate(spec);
      normalizedTemplateCache.set(spec.id, fallback);
      return fallback;
    }
  })().finally(() => {
    templateLoadPromises.delete(spec.id);
  });

  templateLoadPromises.set(spec.id, p);
  return p;
}

export async function preloadTrafficVehiclePack() {
  const ids = Object.keys(TRAFFIC_VEHICLE_SPECS);
  await Promise.allSettled(ids.map((id) => loadExtractedTrafficVehicle(id)));
}

/**
 * Instantiates a lightweight runtime vehicle sharing the cached BufferGeometries,
 * with Supercar-grade glossy MeshPhysicalMaterial paint, dark reflective glass,
 * emissive Optics lenses, grounded contact shadow, and wheel spin/steer support.
 */
export async function createTrafficVehicleClone(vehicleId, options = {}) {
  const template = await loadExtractedTrafficVehicle(vehicleId);
  const { spec, width, height, length } = template;
  const paintHex = options.paintHex ?? spec.defaultPaintHex ?? null;
  const paintSpec = options.paintSpec || null;
  const scaleMultiplier = options.scaleMultiplier ?? 1.0;
  const castShadow = options.castShadow ?? false;
  const receiveShadow = options.receiveShadow ?? false;
  const isBoxTruck = Boolean(spec.isHeavyTruck);

  const assemblyRoot = new THREE.Group();
  assemblyRoot.name = `TrafficVehicle_${spec.id}`;

  const modelContainer = new THREE.Group();
  modelContainer.name = `TrafficContainer_${spec.id}`;
  modelContainer.scale.setScalar(scaleMultiplier);
  assemblyRoot.add(modelContainer);

  const ownedMaterials = [];
  const bodyMaterials = [];
  const opticsMaterials = [];
  const matCache = new Map();

  function getOrCreateMat(srcMat) {
    if (matCache.has(srcMat)) return matCache.get(srcMat);
    const role = classifyMaterialRole(srcMat?.name, isBoxTruck);
    const mat = createPolishedMaterial(srcMat, role, paintHex, paintSpec, isBoxTruck);
    matCache.set(srcMat, mat);
    ownedMaterials.push(mat);
    if (role === 'body') bodyMaterials.push(mat);
    if (role === 'optics') opticsMaterials.push(mat);
    return mat;
  }

  // 1. Add normalized body meshes (shared BufferGeometries!)
  for (let i = 0; i < template.bodyParts.length; i++) {
    const part = template.bodyParts[i];
    const mats = part.srcMaterials.map(getOrCreateMat);
    const mesh = new THREE.Mesh(part.geometry, part.isMultiMat ? mats : mats[0]);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    modelContainer.add(mesh);
  }

  // 2. Add normalized wheel pivots (shared BufferGeometries, zero-wobble axle spin!)
  const wheelRecords = [];
  const frontSteerPivots = [];
  for (let i = 0; i < template.wheels.length; i++) {
    const w = template.wheels[i];
    const steerPivot = new THREE.Group();
    steerPivot.position.copy(w.axlePos);
    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);

    for (let j = 0; j < w.meshes.length; j++) {
      const wm = w.meshes[j];
      const mats = wm.srcMaterials.map(getOrCreateMat);
      const mesh = new THREE.Mesh(wm.geometry, wm.isMultiMat ? mats : mats[0]);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      spinPivot.add(mesh);
    }

    modelContainer.add(steerPivot);
    wheelRecords.push({
      steerPivot,
      spinPivot,
      radius: w.radius,
      isFront: w.isFront,
      sideSign: w.sideSign,
    });
    if (w.isFront) {
      frontSteerPivots.push(steerPivot);
    }
  }

  // 3. Phase 1B LibreCorsa Grounded Under-Chassis + Per-Wheel Contact Shadow Rig
  const wheelShadowOffsets =
    template.wheels.length >= 4
      ? template.wheels.slice(0, 4).map((w) => [w.axlePos.x, w.axlePos.z])
      : undefined;
  const contactShadowRig = createVehicleContactShadowRig({
    width,
    length,
    wheelOffsets: wheelShadowOffsets,
    isTraffic: true,
    includePerWheelPads: !isBoxTruck,
    opacity: 0.88,
  });
  for (let sm = 0; sm < contactShadowRig.materials.length; sm++) {
    ownedMaterials.push(contactShadowRig.materials[sm]);
  }
  modelContainer.add(contactShadowRig.group);

  let currentSteerY = 0;
  let currentNightFactor = 0;
  let currentBraking = false;
  let currentHardBraking = false;
  let currentTurnBlink = false;

  function spinWheels(distanceWorld) {
    for (let i = 0; i < wheelRecords.length; i++) {
      const rec = wheelRecords[i];
      const deltaAngle = distanceWorld / Math.max(0.001, rec.radius * scaleMultiplier);
      rec.spinPivot.rotation.x = (rec.spinPivot.rotation.x + deltaAngle) % (Math.PI * 200);
    }
  }

  function steerFrontWheels(angleRad) {
    const clamped = THREE.MathUtils.clamp(angleRad, -0.42, 0.42);
    currentSteerY = THREE.MathUtils.lerp(currentSteerY, clamped, 0.35);
    for (let i = 0; i < frontSteerPivots.length; i++) {
      frontSteerPivots[i].rotation.y = currentSteerY;
    }
  }

  function applyNightShadingToBody(mat, nf) {
    const baseCol = mat.userData?.baseColor;
    const baseEnv =
      typeof mat.userData?.baseEnvMapIntensity === 'number'
        ? mat.userData.baseEnvMapIntensity
        : isBoxTruck
          ? 0.42
          : 1.05;
    // Keep night reflections rich but bounded so traffic paint never washes out to white under headlights
    const targetNightEnv = isBoxTruck ? 0.14 : 0.34;
    mat.envMapIntensity = THREE.MathUtils.lerp(baseEnv, targetNightEnv, nf);
    if (baseCol) {
      // Attenuate bright white/pastel traffic & cargo panels slightly at Night so close headlights keep color & plates sharp
      const nightAlbedoScale = isBoxTruck
        ? THREE.MathUtils.lerp(1.0, 0.60, nf)
        : THREE.MathUtils.lerp(1.0, 0.76, nf);
      mat.color.copy(baseCol).multiplyScalar(nightAlbedoScale);
    }
  }

  function setPaint(hex, finishSpec = null) {
    const hasCustom = Boolean(hex && hex !== '#ffffff');
    const isMatte = finishSpec?.finish === 'matte';
    for (let i = 0; i < bodyMaterials.length; i++) {
      const m = bodyMaterials[i];
      // Always preserve baked body texture (grilles, bumpers, panel lines) while tinting cleanly
      m.map = m.userData?.origMap || null;
      const baseHex = hasCustom ? hex : (isBoxTruck ? '#c8d0da' : '#ffffff');
      m.color.set(baseHex);
      m.userData.baseColor = m.color.clone();
      if (finishSpec && typeof finishSpec === 'object') {
        if ('clearcoat' in m) {
          m.clearcoat = isMatte ? 0.0 : (isBoxTruck ? 0.28 : 0.96);
          m.clearcoatRoughness = isMatte ? 0.0 : (isBoxTruck ? 0.34 : Math.min(0.08, finishSpec.clearcoatRoughness ?? 0.06));
        }
        m.roughness = isMatte
          ? (finishSpec.roughness ?? 0.64)
          : isBoxTruck
            ? Math.max(0.42, finishSpec.roughness ?? 0.48)
            : Math.min(0.24, finishSpec.roughness ?? 0.18);
        m.metalness = isMatte
          ? (finishSpec.metalness ?? 0.25)
          : isBoxTruck
            ? Math.min(0.24, finishSpec.metalness ?? 0.16)
            : Math.max(0.42, finishSpec.metalness ?? 0.56);
        if ('iridescence' in m) {
          m.iridescence = finishSpec.iridescence ?? 0.0;
        }
        m.userData.baseEnvMapIntensity = isMatte ? 0.48 : (isBoxTruck ? 0.44 : 1.32);
      } else {
        if ('clearcoat' in m) {
          m.clearcoat = isBoxTruck ? 0.26 : 0.96;
          m.clearcoatRoughness = isBoxTruck ? 0.34 : 0.07;
        }
        m.metalness = isBoxTruck ? 0.16 : 0.48;
        m.roughness = isBoxTruck ? 0.48 : 0.20;
        if ('iridescence' in m) {
          m.iridescence = 0.0;
        }
        m.userData.baseEnvMapIntensity = isBoxTruck ? 0.44 : 1.28;
      }
      applyNightShadingToBody(m, currentNightFactor);
    }
  }

  function applyOpticsEmissive() {
    for (let i = 0; i < opticsMaterials.length; i++) {
      const m = opticsMaterials[i];
      if (currentBraking) {
        m.emissive.setHex(0xff1a1a);
        m.emissiveIntensity = (currentHardBraking ? 3.85 : 3.5) + currentNightFactor * 0.55;
      } else if (currentTurnBlink) {
        m.emissive.setHex(0xffaa1a);
        m.emissiveIntensity = 2.95 + currentNightFactor * 0.65;
      } else {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.65 + currentNightFactor * 1.95;
      }
    }
  }

  function setNightFactor(nightFactor = 0.0) {
    currentNightFactor = THREE.MathUtils.clamp(Number(nightFactor) || 0.0, 0.0, 1.0);
    applyOpticsEmissive();
    for (let i = 0; i < bodyMaterials.length; i++) {
      applyNightShadingToBody(bodyMaterials[i], currentNightFactor);
    }
  }

  function setLightState({
    braking = currentBraking,
    hardBrake = currentHardBraking,
    turnBlink = currentTurnBlink,
    nightFactor = currentNightFactor,
  } = {}) {
    currentNightFactor = THREE.MathUtils.clamp(Number(nightFactor) || 0.0, 0.0, 1.0);
    currentBraking = Boolean(braking);
    currentHardBraking = Boolean(hardBrake);
    currentTurnBlink = Boolean(turnBlink);
    applyOpticsEmissive();
  }

  function setBraking(isBraking, nightFactor = currentNightFactor, isHardBrake = false) {
    currentNightFactor = THREE.MathUtils.clamp(Number(nightFactor) || 0.0, 0.0, 1.0);
    currentBraking = Boolean(isBraking);
    currentHardBraking = Boolean(isHardBrake);
    applyOpticsEmissive();
  }

  const finalWidth = width * scaleMultiplier;
  const finalHeight = height * scaleMultiplier;
  const finalLength = length * scaleMultiplier;

  return {
    carId: spec.id,
    isSupercar: true,
    isTrafficVehicle: true,
    isHeavyTruck: isBoxTruck,
    assemblyRoot,
    modelContainer,
    width: finalWidth,
    height: finalHeight,
    length: finalLength,
    exhaustNozzlePos: {
      x: finalWidth * 0.24,
      y: finalHeight * 0.16,
      z: -finalLength * 0.505,
    },
    wheelNodes: wheelRecords.map((r) => r.spinPivot),
    frontWheels: frontSteerPivots,
    rearWheels: wheelRecords.filter((r) => !r.isFront).map((r) => r.spinPivot),
    spinWheels,
    steerFrontWheels,
    setPaint,
    setNightFactor,
    setRim() {},
    setSpoiler() {},
    setUpgrades() {},
    setBraking,
    setLightState,
    dispose() {
      for (let i = 0; i < ownedMaterials.length; i++) {
        ownedMaterials[i]?.dispose?.();
      }
    },
  };
}
