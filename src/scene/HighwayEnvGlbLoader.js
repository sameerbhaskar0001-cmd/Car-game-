import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_UNITS_PER_METER } from './WorldTrackRegistry.js';
import { getSharedDracoLoader } from './PbrAssetManager.js';
import cityFacadeLimestoneUrl from '../assets/images/city_facade_limestone_1797004075052.jpg';
import cityFacadeGlassUrl from '../assets/images/city_facade_glass_1797004074383.jpg';

/**
 * PHASE 2B (AAA Photogrammetry Pipeline): Auto-Normalizing Environment GLB/GLTF Prop Extractor
 * & Shared-Geometry Pool for all 6 Straight 4-Lane Looping Highways.
 *
 * Uses the shared DRACOLoader (`/draco/gltf/`) so ALL Draco-compressed photogrammetry packs
 * (`canyon_cliff_01.glb`, `rock_face_01.glb`, `snowy_mountain_scene.glb`, `forest_tree_01.glb`,
 * `forest_trees_scene.glb`, `desert_tree_01.glb`, `street_lamp_01.glb`) decode reliably at 60–120 FPS.
 */

const sharedLoader = new GLTFLoader();
sharedLoader.setDRACOLoader(getSharedDracoLoader());
const propPackCache = new Map();

const ENV_TEX_PROPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'lightMap',
  'specularMap',
];

function collectPartTextures(partsList, outSet = new Set()) {
  if (!Array.isArray(partsList)) return outSet;
  for (let i = 0; i < partsList.length; i++) {
    const mat = partsList[i]?.material;
    if (!mat) continue;
    for (let p = 0; p < ENV_TEX_PROPS.length; p++) {
      const tex = mat[ENV_TEX_PROPS[p]];
      if (tex && tex.isTexture) outSet.add(tex);
    }
  }
  return outSet;
}

function disposeTextureSafe(tex) {
  if (!tex || !tex.isTexture) return;
  try {
    tex.dispose();
  } catch {
    // ignore
  }
  if (tex.image && typeof tex.image.close === 'function') {
    try {
      tex.image.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Traverses a raw GLTFLoader scene and disposes all geometries, materials, and
 * unreferenced textures immediately after normalized parts have been extracted.
 */
function disposeRawGltfScene(gltf, keptPartsArrays = []) {
  if (!gltf || !gltf.scene) return;
  const preservedTextures = new Set();
  for (let i = 0; i < keptPartsArrays.length; i++) {
    collectPartTextures(keptPartsArrays[i], preservedTextures);
  }
  const disposedMats = new Set();
  const disposedGeos = new Set();
  const disposedTex = new Set();

  gltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.geometry && !disposedGeos.has(obj.geometry)) {
      disposedGeos.add(obj.geometry);
      obj.geometry.dispose?.();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat || disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      for (let p = 0; p < ENV_TEX_PROPS.length; p++) {
        const tex = mat[ENV_TEX_PROPS[p]];
        if (tex && tex.isTexture && !preservedTextures.has(tex) && !disposedTex.has(tex)) {
          disposedTex.add(tex);
          disposeTextureSafe(tex);
        }
      }
      mat.dispose?.();
    }
  });
}

function disposePackPartsList(partsList) {
  if (!Array.isArray(partsList)) return;
  const disposedTex = new Set();
  for (let i = 0; i < partsList.length; i++) {
    const part = partsList[i];
    if (!part) continue;
    part.geometry?.dispose?.();
    const mat = part.material;
    if (mat) {
      for (let p = 0; p < ENV_TEX_PROPS.length; p++) {
        const tex = mat[ENV_TEX_PROPS[p]];
        if (tex && tex.isTexture && !disposedTex.has(tex)) {
          disposedTex.add(tex);
          disposeTextureSafe(tex);
        }
      }
      mat.dispose?.();
    }
  }
}

function disposeResolvedPack(pack) {
  if (!pack) return;
  if (Array.isArray(pack.parts)) disposePackPartsList(pack.parts);
  if (Array.isArray(pack.mountainParts)) disposePackPartsList(pack.mountainParts);
  if (Array.isArray(pack.cliffParts)) disposePackPartsList(pack.cliffParts);
  if (Array.isArray(pack.gantryParts)) disposePackPartsList(pack.gantryParts);
  if (Array.isArray(pack.buildingParts)) disposePackPartsList(pack.buildingParts);
  if (Array.isArray(pack.variants)) {
    for (let i = 0; i < pack.variants.length; i++) {
      if (Array.isArray(pack.variants[i]?.parts)) {
        disposePackPartsList(pack.variants[i].parts);
      }
    }
  }
  if (Array.isArray(pack.sharedTextures)) {
    for (let i = 0; i < pack.sharedTextures.length; i++) {
      disposeTextureSafe(pack.sharedTextures[i]);
    }
  }
}

const BIOME_PACK_KEYS = {
  'hw-city': [
    'street_lamp_01',
    'city_buildings',
    'bridge_road',
    'forest_tree_01',
    'forest_trees_scene',
  ],
  'hw-pine': ['street_lamp_01', 'pine_tree', 'forest_tree_01', 'forest_trees_scene'],
  'hw-snow': ['street_lamp_01', 'snow_dusted_pine', 'snow_dusted_forest_tree'],
  'hw-canyon': [
    'street_lamp_01',
    `canyon_cliff_${0xd6bead}_54`,
    `rock_face_${0xcbb29e}_26`,
    `boulder_01_${0xc6ae9a}_4.5`,
    'pine_tree',
    'forest_tree_01',
  ],
  'hw-desert': ['street_lamp_01', 'desert_tree_01', `canyon_cliff_${0xd8a86e}_34`],
  'hw-coastal': ['street_lamp_01', 'bridge_road'],
};

/**
 * Evicts and disposes all cached GLB packs that do not belong to `activeBiomeId`
 * (keeping only shared `street_lamp_01` and the target biome's packs) so switching
 * tracks never leaks or accumulates GPU memory across biomes.
 */
export function evictUnusedBiomePacks(activeBiomeId) {
  const keepSet = new Set(BIOME_PACK_KEYS[activeBiomeId] || ['street_lamp_01']);
  keepSet.add('street_lamp_01');
  for (const [key, promise] of Array.from(propPackCache.entries())) {
    if (keepSet.has(key)) continue;
    propPackCache.delete(key);
    Promise.resolve(promise)
      .then((resolved) => {
        disposeResolvedPack(resolved);
      })
      .catch(() => {
        // ignore
      });
  }
}

function resolvePublicAssetUrl(relPath) {
  const cleanRel = String(relPath || '').replace(/^\/+/, '');
  const baseRaw =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL
      ? String(import.meta.env.BASE_URL)
      : '/';
  const base = baseRaw.endsWith('/') ? baseRaw : `${baseRaw}/`;
  return `${base}${cleanRel}`;
}

function loadRawGltfWithFallback(packLabel, relPaths) {
  const candidates = (Array.isArray(relPaths) ? relPaths : [relPaths]).map((p) =>
    resolvePublicAssetUrl(p)
  );
  return new Promise((resolve) => {
    let idx = 0;
    const errors = [];
    const tryNext = () => {
      if (idx >= candidates.length) {
        console.warn(
          `[HighwayEnvGlbLoader] Failed to load "${packLabel}" from all candidate URLs:`,
          candidates,
          errors
        );
        resolve(null);
        return;
      }
      const url = candidates[idx++];
      sharedLoader.load(
        url,
        (gltf) => resolve({ gltf, url }),
        undefined,
        (err) => {
          errors.push({ url, message: err?.message || String(err) });
          tryNext();
        }
      );
    };
    tryNext();
  });
}

/**
 * Clones a BufferGeometry, bakes `worldMatrix` into vertex positions, and fixes
 * triangle winding if `worldMatrix.determinant() < 0` so faces are never inverted.
 */
function cloneAndBakeWorldMatrix(sourceGeo, worldMatrix) {
  const geo = sourceGeo.clone();
  const isMirrored = worldMatrix.determinant() < 0;
  geo.applyMatrix4(worldMatrix);

  if (isMirrored) {
    const index = geo.getIndex();
    if (index) {
      const arr = index.array;
      for (let i = 0; i < arr.length; i += 3) {
        const tmp = arr[i + 1];
        arr[i + 1] = arr[i + 2];
        arr[i + 2] = tmp;
      }
      index.needsUpdate = true;
    } else {
      const pos = geo.attributes.position;
      if (pos) {
        for (let i = 0; i < pos.count; i += 3) {
          const x1 = pos.getX(i + 1),
            y1 = pos.getY(i + 1),
            z1 = pos.getZ(i + 1);
          const x2 = pos.getX(i + 2),
            y2 = pos.getY(i + 2),
            z2 = pos.getZ(i + 2);
          pos.setXYZ(i + 1, x2, y2, z2);
          pos.setXYZ(i + 2, x1, y1, z1);
        }
        pos.needsUpdate = true;
      }
      const uv = geo.attributes.uv;
      if (uv) {
        for (let i = 0; i < uv.count; i += 3) {
          const u1 = uv.getX(i + 1),
            v1 = uv.getY(i + 1);
          const u2 = uv.getX(i + 2),
            v2 = uv.getY(i + 2);
          uv.setXY(i + 1, u2, v2);
          uv.setXY(i + 2, u1, v1);
        }
        uv.needsUpdate = true;
      }
    }
    geo.computeVertexNormals();
  }

  return geo;
}

/**
 * Filters triangles of a BufferGeometry (after baking `worldMatrix` and fixing winding)
 * using a centroid predicate `keepTriangle(cx, cy, cz)`.
 */
function filterGeometryTriangles(sourceGeo, worldMatrix, keepTriangle) {
  const geo = cloneAndBakeWorldMatrix(sourceGeo, worldMatrix);

  const posAttr = geo.attributes.position;
  if (!posAttr) return null;

  const normAttr = geo.attributes.normal;
  const uvAttr = geo.attributes.uv;
  const indexAttr = geo.index;

  const newPositions = [];
  const newNormals = [];
  const newUvs = [];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    vA.fromBufferAttribute(posAttr, i0);
    vB.fromBufferAttribute(posAttr, i1);
    vC.fromBufferAttribute(posAttr, i2);

    const cx = (vA.x + vB.x + vC.x) / 3.0;
    const cy = (vA.y + vB.y + vC.y) / 3.0;
    const cz = (vA.z + vB.z + vC.z) / 3.0;

    if (!keepTriangle(cx, cy, cz)) continue;

    newPositions.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);

    if (normAttr) {
      newNormals.push(
        normAttr.getX(i0),
        normAttr.getY(i0),
        normAttr.getZ(i0),
        normAttr.getX(i1),
        normAttr.getY(i1),
        normAttr.getZ(i1),
        normAttr.getX(i2),
        normAttr.getY(i2),
        normAttr.getZ(i2)
      );
    }

    if (uvAttr) {
      newUvs.push(
        uvAttr.getX(i0),
        uvAttr.getY(i0),
        uvAttr.getX(i1),
        uvAttr.getY(i1),
        uvAttr.getX(i2),
        uvAttr.getY(i2)
      );
    }
  }

  geo.dispose();
  if (newPositions.length === 0) return null;

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(newPositions, 3));
  if (newNormals.length > 0) {
    outGeo.setAttribute('normal', new THREE.Float32BufferAttribute(newNormals, 3));
  } else {
    outGeo.computeVertexNormals();
  }
  if (newUvs.length > 0) {
    outGeo.setAttribute('uv', new THREE.Float32BufferAttribute(newUvs, 2));
  }
  return outGeo;
}

/**
 * Slices a BufferGeometry so triangles whose centroid falls inside `cropBox` are retained.
 */
function sliceGeometryByWorldBox(sourceGeo, worldMatrix, cropBox) {
  return filterGeometryTriangles(
    sourceGeo,
    worldMatrix,
    (cx, cy, cz) =>
      cx >= cropBox.min.x &&
      cx <= cropBox.max.x &&
      cy >= cropBox.min.y &&
      cy <= cropBox.max.y &&
      cz >= cropBox.min.z &&
      cz <= cropBox.max.z
  );
}

/**
 * Normalizes a list of `{ geometry, material, isEmissive, partTag }` parts as a unified assembly:
 * - Computes combined bounding box across all parts after optional `rotY`
 * - Translates XZ center to `(0, 0)` (with optional `preCenterShiftX/Z`) and grounds base at `y = 0`
 *   (or preserves source `Y = 0` deck height when `alignSourceYZeroToFloor: true`)
 * - Scales cleanly into World Units (`WORLD_UNITS_PER_METER = 0.003388`)
 */
function normalizeMultiPartAssembly(parts, options = {}) {
  if (!parts || parts.length === 0) return { parts: [], boundsM: null };
  const {
    packName = 'glb_pack',
    rotY = 0,
    targetWidthM = null,
    targetHeightM = null,
    targetLengthM = null,
    uniformScaleM = null,
    alignSourceYZeroToFloor = false,
    postScaleYOffsetM = 0,
    postScaleXOffsetM = 0,
  } = options;

  const rotMatrix = new THREE.Matrix4().makeRotationY(rotY);
  const combinedBox = new THREE.Box3();

  const workingParts = parts.map((p) => {
    // Take ownership of freshly baked/sliced p.geometry directly (no redundant clone leak)
    const g = p.geometry;
    if (rotY !== 0) {
      g.applyMatrix4(rotMatrix);
    }
    g.computeBoundingBox();
    if (g.boundingBox) {
      combinedBox.union(g.boundingBox);
    }
    return {
      geometry: g,
      material: p.material,
      isEmissive: Boolean(p.isEmissive),
      partTag: p.partTag || 'default',
    };
  });

  if (combinedBox.isEmpty()) return { parts: [], boundsM: null };

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  combinedBox.getSize(size);
  combinedBox.getCenter(center);

  const tx = -center.x;
  const ty = alignSourceYZeroToFloor ? 0.0 : -combinedBox.min.y;
  const tz = -center.z;

  const WU = WORLD_UNITS_PER_METER;
  let sx = WU;
  let sy = WU;
  let sz = WU;

  if (uniformScaleM !== null) {
    const s = uniformScaleM * WU;
    sx = s;
    sy = s;
    sz = s;
  } else {
    if (targetHeightM !== null && size.y > 1e-4) {
      const hRatio = targetHeightM / size.y;
      sx = hRatio * WU;
      sy = hRatio * WU;
      sz = hRatio * WU;
    }
    if (targetWidthM !== null && size.x > 1e-4) {
      sx = (targetWidthM / size.x) * WU;
    }
    if (targetLengthM !== null && size.z > 1e-4) {
      sz = (targetLengthM / size.z) * WU;
    }
  }

  const translateMat = new THREE.Matrix4().makeTranslation(tx, ty, tz);
  const scaleMat = new THREE.Matrix4().makeScale(sx, sy, sz);
  const postShiftMat = new THREE.Matrix4().makeTranslation(
    postScaleXOffsetM * WU,
    postScaleYOffsetM * WU,
    0
  );
  const finalMat = new THREE.Matrix4()
    .multiplyMatrices(scaleMat, translateMat)
    .premultiply(postShiftMat);

  const finalBoxWu = new THREE.Box3();
  let totalTris = 0;

  for (let i = 0; i < workingParts.length; i++) {
    const wp = workingParts[i];
    wp.geometry.applyMatrix4(finalMat);
    if (!wp.geometry.attributes.normal) {
      wp.geometry.computeVertexNormals();
    }
    wp.geometry.computeBoundingBox();
    wp.geometry.computeBoundingSphere();
    if (wp.geometry.boundingBox) {
      finalBoxWu.union(wp.geometry.boundingBox);
    }
    const idx = wp.geometry.index;
    const pos = wp.geometry.attributes.position;
    totalTris += idx ? Math.floor(idx.count / 3) : pos ? Math.floor(pos.count / 3) : 0;
  }

  const finalSizeWu = new THREE.Vector3();
  finalBoxWu.getSize(finalSizeWu);
  const boundsM = {
    widthM: Number((finalSizeWu.x / WU).toFixed(2)),
    heightM: Number((finalSizeWu.y / WU).toFixed(2)),
    depthM: Number((finalSizeWu.z / WU).toFixed(2)),
    minYM: Number((finalBoxWu.min.y / WU).toFixed(2)),
    maxYM: Number((finalBoxWu.max.y / WU).toFixed(2)),
    parts: workingParts.length,
    triangles: totalTris,
  };

  console.info(
    `[HighwayEnvGlbLoader] Normalized "${packName}": ${boundsM.widthM}m (W) × ${boundsM.heightM}m (H) × ${boundsM.depthM}m (D) | Y=[${boundsM.minYM}m..${boundsM.maxYM}m] | ${boundsM.parts} parts, ${boundsM.triangles} tris`
  );

  return { parts: workingParts, boundsM };
}

/**
 * Prepares a cloned GLTF PBR material for crisp SRGB albedo, anisotropic filtering,
 * balanced envMapIntensity (zero plastic washout), and double-sided foliage/tunnels.
 */
function upgradeEnvMaterial(srcMat, options = {}) {
  if (!srcMat) {
    return new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72 });
  }
  // Convert KHR_materials_unlit (MeshBasicMaterial, e.g. road_tunnel.glb) into MeshStandardMaterial
  // whenever PBR/emissive lighting is requested so Three.js refreshUniformsCommon never crashes
  // reading undefined `uniforms.emissive` on a MeshBasicMaterial!
  let mat;
  if (
    srcMat.isMeshBasicMaterial &&
    (options.emissiveHex !== undefined || options.isTunnelInterior || options.isFoliage)
  ) {
    mat = new THREE.MeshStandardMaterial({
      name: srcMat.name || '',
      color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      map: srcMat.map || null,
      alphaMap: srcMat.alphaMap || null,
      transparent: Boolean(srcMat.transparent),
      opacity: typeof srcMat.opacity === 'number' ? srcMat.opacity : 1.0,
      alphaTest: srcMat.alphaTest || 0,
      roughness: options.isFoliage ? 0.84 : 0.78,
      metalness: options.isFoliage ? 0.02 : 0.08,
    });
  } else {
    mat = srcMat.clone();
  }

  if (mat.map) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.map.anisotropy = 4;
  }
  if (mat.emissiveMap) {
    mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  }
  const supportsPbrEmissive = Boolean(
    mat.isMeshStandardMaterial ||
      mat.isMeshPhysicalMaterial ||
      mat.isMeshLambertMaterial ||
      mat.isMeshPhongMaterial
  );

  if (options.isFoliage) {
    mat.side = THREE.DoubleSide;
    mat.transparent = false;
    if (mat.alphaMap || mat.map) {
      mat.alphaTest = options.alphaTest ?? 0.38;
    }
    if (typeof mat.roughness === 'number') {
      mat.roughness = Math.max(mat.roughness, 0.80);
    }
    if (typeof mat.metalness === 'number') {
      mat.metalness = Math.min(mat.metalness, 0.04);
    }
    if (supportsPbrEmissive) {
      mat.envMapIntensity = options.envMapIntensity ?? 0.24;
      if (mat.emissive) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0.0;
      }
      mat.emissiveMap = null;
    }
  } else if (options.isRock) {
    if (typeof mat.roughness === 'number') {
      mat.roughness = Math.max(mat.roughness, 0.92);
    }
    if (typeof mat.metalness === 'number') {
      mat.metalness = Math.min(mat.metalness, 0.03);
    }
    if (supportsPbrEmissive) {
      mat.envMapIntensity = options.envMapIntensity ?? 0.16;
      if (mat.emissive) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0.0;
      }
    }
    if (mat.map) {
      mat.map.anisotropy = 8;
    }
  } else if (supportsPbrEmissive) {
    mat.envMapIntensity = options.envMapIntensity !== undefined ? options.envMapIntensity : 0.55;
  }

  if (options.isDoubleSided || options.isTunnelInterior) {
    mat.side = THREE.DoubleSide;
  }
  if (options.tintHex !== undefined && mat.color) {
    mat.color.multiply(new THREE.Color(options.tintHex));
  }
  if (options.emissiveHex !== undefined && supportsPbrEmissive) {
    mat.emissive = new THREE.Color(options.emissiveHex);
    mat.emissiveIntensity = options.emissiveIntensity ?? 1.0;
  }
  if (options.roughnessBoost !== undefined && typeof mat.roughness === 'number') {
    mat.roughness = THREE.MathUtils.clamp(mat.roughness + options.roughnessBoost, 0.15, 0.96);
  }
  mat.needsUpdate = true;
  return mat;
}

// ============================================================================
// 1. `city_buildings.glb` — 4 Compact Individual Skyscraper Variants + Procedural
//    Architectural Facade & Window-Grid PBR/Emissive Textures
// ============================================================================

/**
 * Generates clean box-projected architectural UVs in real-world meters on a normalized
 * World-Unit geometry so procedural concrete panels & office window grids map crisply
 * onto all 4 facades and roofs with zero UV stretching.
 */
function applyBoxArchitecturalUvs(geo, metersPerTile = 9.0) {
  const pos = geo.attributes.position;
  if (!pos) return;
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  const norm = geo.attributes.normal;
  const invScale = 1.0 / (WORLD_UNITS_PER_METER * metersPerTile);
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

    let u;
    let v;
    if (ay >= ax && ay >= az) {
      u = x * invScale;
      v = z * invScale;
    } else if (ax >= az) {
      u = z * invScale;
      v = y * invScale;
    } else {
      u = x * invScale;
      v = y * invScale;
    }
    uvs[i * 2 + 0] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
}

/**
 * Lightweight shared 512×512 procedural architectural facade + window-grid texture set
 * for `city_buildings.glb` (which ships with zero embedded textures).
 */
function createCityArchitecturalTextureSet() {
  const size = 512;

  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // --- A. Architectural Precast Concrete & Structural Facade ---
  const facadeCanvas = document.createElement('canvas');
  facadeCanvas.width = size;
  facadeCanvas.height = size;
  const fCtx = facadeCanvas.getContext('2d');

  const facadeRoughCanvas = document.createElement('canvas');
  facadeRoughCanvas.width = size;
  facadeRoughCanvas.height = size;
  const frCtx = facadeRoughCanvas.getContext('2d');

  fCtx.fillStyle = '#aeb8c6';
  fCtx.fillRect(0, 0, size, size);
  frCtx.fillStyle = '#cfcfcf';
  frCtx.fillRect(0, 0, size, size);

  // Subtle concrete stone aggregate & panel tonal variation
  for (let row = 0; row < 8; row++) {
    const y0 = row * 64;
    for (let col = 0; col < 8; col++) {
      const x0 = col * 64;
      const tone = 166 + Math.floor((rand() - 0.5) * 20);
      fCtx.fillStyle = `rgb(${tone}, ${tone + 4}, ${tone + 10})`;
      fCtx.fillRect(x0 + 2, y0 + 2, 60, 60);
      const rTone = 192 + Math.floor((rand() - 0.5) * 26);
      frCtx.fillStyle = `rgb(${rTone}, ${rTone}, ${rTone})`;
      frCtx.fillRect(x0 + 2, y0 + 2, 60, 60);
    }
    // Horizontal spandrel ledge & shadow band per floor
    fCtx.fillStyle = 'rgba(30, 41, 59, 0.34)';
    fCtx.fillRect(0, y0, size, 4);
    fCtx.fillStyle = 'rgba(241, 245, 249, 0.22)';
    fCtx.fillRect(0, y0 + 4, size, 3);
    frCtx.fillStyle = '#808080';
    frCtx.fillRect(0, y0, size, 6);
  }
  // Vertical architectural joints / mullions
  for (let col = 0; col < 8; col++) {
    const x0 = col * 64;
    fCtx.fillStyle = 'rgba(30, 41, 59, 0.28)';
    fCtx.fillRect(x0, 0, 3, size);
    frCtx.fillStyle = '#929292';
    frCtx.fillRect(x0, 0, 3, size);
  }
  // Micro concrete grain
  for (let i = 0; i < 4500; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    fCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.09)';
    fCtx.fillRect(x, y, 2, 2);
  }

  // --- B. Skyscraper Curtain-Wall Window Grid (Albedo + Roughness + Lit Office Emissive) ---
  const winCanvas = document.createElement('canvas');
  winCanvas.width = size;
  winCanvas.height = size;
  const wCtx = winCanvas.getContext('2d');

  const winRoughCanvas = document.createElement('canvas');
  winRoughCanvas.width = size;
  winRoughCanvas.height = size;
  const wrCtx = winRoughCanvas.getContext('2d');

  const winEmissiveCanvas = document.createElement('canvas');
  winEmissiveCanvas.width = size;
  winEmissiveCanvas.height = size;
  const weCtx = winEmissiveCanvas.getContext('2d');

  // Dark anodized gunmetal mullions
  wCtx.fillStyle = '#1b2430';
  wCtx.fillRect(0, 0, size, size);
  wrCtx.fillStyle = '#a8a8a8';
  wrCtx.fillRect(0, 0, size, size);
  weCtx.fillStyle = '#000000';
  weCtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    // Per-floor occupancy probability so whole office floors look architecturally realistic
    const floorLitBias = rand() * 0.45;
    for (let c = 0; c < cols; c++) {
      const px = c * cellW + 4;
      const py = r * cellH + 5;
      const pw = cellW - 8;
      const ph = cellH - 12;

      // Reflective tinted architectural glass pane for crisp Day readability
      const gGrad = wCtx.createLinearGradient(px, py, px, py + ph);
      const tintShift = Math.floor((rand() - 0.5) * 18);
      gGrad.addColorStop(0.0, `rgb(${32 + tintShift}, ${52 + tintShift}, ${76 + tintShift})`);
      gGrad.addColorStop(0.55, `rgb(${44 + tintShift}, ${68 + tintShift}, ${96 + tintShift})`);
      gGrad.addColorStop(1.0, `rgb(${24 + tintShift}, ${38 + tintShift}, ${56 + tintShift})`);
      wCtx.fillStyle = gGrad;
      wCtx.fillRect(px, py, pw, ph);

      // Subtle interior blinds band in top third of select panes
      if (rand() > 0.58) {
        wCtx.fillStyle = 'rgba(18, 28, 42, 0.35)';
        wCtx.fillRect(px, py, pw, ph * (0.25 + rand() * 0.25));
      }

      // Glossy low-roughness glass vs matte mullions
      const paneRough = 28 + Math.floor(rand() * 22);
      wrCtx.fillStyle = `rgb(${paneRough}, ${paneRough}, ${paneRough})`;
      wrCtx.fillRect(px, py, pw, ph);

      // Night/Sunset/Dawn lit office windows: realistic mix of unlit (~48%), warm tungsten (~30%), cool white (~22%)
      const litRoll = rand();
      if (litRoll < 0.30 + floorLitBias * 0.52) {
        const isWarm = rand() < 0.58;
        const brightness = 0.52 + rand() * 0.48;
        const emGrad = weCtx.createLinearGradient(px, py, px, py + ph);
        if (isWarm) {
          const rC = Math.round(255 * brightness);
          const gC = Math.round((205 + rand() * 24) * brightness);
          const bC = Math.round((135 + rand() * 28) * brightness);
          emGrad.addColorStop(0.0, `rgb(${rC}, ${gC}, ${bC})`);
          emGrad.addColorStop(1.0, `rgb(${Math.round(rC * 0.58)}, ${Math.round(gC * 0.54)}, ${Math.round(bC * 0.48)})`);
        } else {
          const rC = Math.round((196 + rand() * 32) * brightness);
          const gC = Math.round((224 + rand() * 24) * brightness);
          const bC = Math.round(255 * brightness);
          emGrad.addColorStop(0.0, `rgb(${rC}, ${gC}, ${bC})`);
          emGrad.addColorStop(1.0, `rgb(${Math.round(rC * 0.56)}, ${Math.round(gC * 0.60)}, ${Math.round(bC * 0.66)})`);
        }
        weCtx.fillStyle = emGrad;
        weCtx.fillRect(px + 1, py + 1, pw - 2, ph - 2);
      }
    }
    // Horizontal opaque spandrel beam between floors
    wCtx.fillStyle = '#253140';
    wCtx.fillRect(0, (r + 1) * cellH - 6, size, 6);
  }

  // --- C. Rooftop Weathered Concrete Texture ---
  const roofCanvas = document.createElement('canvas');
  roofCanvas.width = 256;
  roofCanvas.height = 256;
  const rCtx = roofCanvas.getContext('2d');
  rCtx.fillStyle = '#5c6674';
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    rCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.14)';
    rCtx.fillRect(Math.floor(rand() * 256), Math.floor(rand() * 256), 3, 3);
  }

  const makeTex = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  const facadeMap = makeTex(facadeCanvas, true);
  const facadeRoughMap = makeTex(facadeRoughCanvas, false);
  const windowMap = makeTex(winCanvas, true);
  const windowRoughMap = makeTex(winRoughCanvas, false);
  const windowEmissiveMap = makeTex(winEmissiveCanvas, true);
  const roofMap = makeTex(roofCanvas, true);

  const texLoader = new THREE.TextureLoader();
  const loadAiCityTex = (url) => {
    const t = texLoader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const aiLimestoneMap = loadAiCityTex(cityFacadeLimestoneUrl);
  const aiGlassMap = loadAiCityTex(cityFacadeGlassUrl);

  return {
    facadeMap,
    facadeRoughMap,
    windowMap,
    windowRoughMap,
    windowEmissiveMap,
    roofMap,
    aiLimestoneMap,
    aiGlassMap,
    allTextures: [
      facadeMap,
      facadeRoughMap,
      windowMap,
      windowRoughMap,
      windowEmissiveMap,
      roofMap,
      aiLimestoneMap,
      aiGlassMap,
    ],
  };
}

export function loadNormalizedCityBuildingsPack() {
  const key = 'city_buildings';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('city_buildings.glb', [
    'models/env/city_buildings.glb',
    'city_buildings.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    // `city_buildings.glb` contains 7 architecturally sculpted 3D skyscrapers along world X
    // ([-26.02..+14.48]) with real 3D recessed windowFrames, Borders, glass panes & sculpted roofs!
    // Extract ALL 7 distinct silhouettes (octagonal spire, twin faceted/diamond towers, rounded-bevel
    // tower, chamfered corporate highrise, stepped midrises) with rich photorealistic PBR materials!
    const TOWER_SLICES = [
      {
        name: 'city_tower_octagon',
        xMin: -20.8,
        xMax: -15.1,
        targetWidthM: 15.8,
        targetHeightM: 48.0,
        targetLengthM: 16.5,
        useGlassFacade: true,
        facadeTint: 0x9aa8b8,
        glassTint: 0xd0e4f8,
        glassRoughness: 0.16,
        glassMetalness: 0.44,
        glassEnvInt: 1.35,
      },
      {
        name: 'city_tower_diamond_a',
        xMin: -14.8,
        xMax: -9.2,
        targetWidthM: 15.4,
        targetHeightM: 40.0,
        targetLengthM: 16.0,
        useGlassFacade: true,
        facadeTint: 0x7b8898,
        glassTint: 0xbfd6ee,
        glassRoughness: 0.15,
        glassMetalness: 0.48,
        glassEnvInt: 1.42,
      },
      {
        name: 'city_tower_diamond_b',
        xMin: -8.8,
        xMax: -3.2,
        targetWidthM: 15.6,
        targetHeightM: 44.0,
        targetLengthM: 16.2,
        useGlassFacade: false,
        facadeTint: 0xd8cfc2,
        glassTint: 0xc2d4e8,
        glassRoughness: 0.18,
        glassMetalness: 0.38,
        glassEnvInt: 1.25,
      },
      {
        name: 'city_tower_chamfer',
        xMin: -2.8,
        xMax: 2.8,
        targetWidthM: 16.4,
        targetHeightM: 46.0,
        targetLengthM: 17.2,
        useGlassFacade: true,
        facadeTint: 0xbac5d2,
        glassTint: 0xd6e6f6,
        glassRoughness: 0.16,
        glassMetalness: 0.42,
        glassEnvInt: 1.38,
      },
      {
        name: 'city_tower_rounded',
        xMin: -26.8,
        xMax: -21.2,
        targetWidthM: 15.2,
        targetHeightM: 32.0,
        targetLengthM: 16.0,
        useGlassFacade: false,
        facadeTint: 0xdfd5c6,
        glassTint: 0xc8daec,
        glassRoughness: 0.20,
        glassMetalness: 0.34,
        glassEnvInt: 1.20,
      },
      {
        name: 'city_tower_midrise',
        xMin: 3.6,
        xMax: 9.2,
        targetWidthM: 16.0,
        targetHeightM: 36.0,
        targetLengthM: 16.8,
        useGlassFacade: false,
        facadeTint: 0xcbc6be,
        glassTint: 0xbcd0e4,
        glassRoughness: 0.18,
        glassMetalness: 0.36,
        glassEnvInt: 1.28,
      },
      {
        name: 'city_tower_plaza',
        xMin: 9.6,
        xMax: 15.2,
        targetWidthM: 16.8,
        targetHeightM: 29.0,
        targetLengthM: 17.5,
        useGlassFacade: false,
        facadeTint: 0xd6cbb8,
        glassTint: 0xcad9e8,
        glassRoughness: 0.20,
        glassMetalness: 0.32,
        glassEnvInt: 1.18,
      },
    ];

    const texSet = createCityArchitecturalTextureSet();
    const variants = [];
    const allKeptPartsArrays = [];

    for (let sIdx = 0; sIdx < TOWER_SLICES.length; sIdx++) {
      const slice = TOWER_SLICES[sIdx];
      const cropBox = new THREE.Box3(
        new THREE.Vector3(slice.xMin, -2.0, -6.0),
        new THREE.Vector3(slice.xMax, 24.0, 6.0)
      );

      // Shared upgraded materials per skyscraper variant (only 3 materials per tower!)
      const facadeMat = new THREE.MeshStandardMaterial({
        name: `${slice.name}_facade`,
        color: new THREE.Color(slice.facadeTint),
        map: slice.useGlassFacade ? texSet.facadeMap : texSet.aiLimestoneMap,
        roughnessMap: texSet.facadeRoughMap,
        roughness: slice.useGlassFacade ? 0.56 : 0.78,
        metalness: slice.useGlassFacade ? 0.34 : 0.10,
        envMapIntensity: slice.useGlassFacade ? 0.72 : 0.42,
        side: THREE.DoubleSide,
      });
      const windowMat = new THREE.MeshStandardMaterial({
        name: `${slice.name}_windows`,
        color: new THREE.Color(slice.glassTint),
        map: slice.useGlassFacade ? texSet.aiGlassMap : texSet.windowMap,
        roughnessMap: texSet.windowRoughMap,
        roughness: slice.glassRoughness ?? 0.18,
        metalness: slice.glassMetalness ?? 0.40,
        envMapIntensity: slice.glassEnvInt ?? 1.32,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: texSet.windowEmissiveMap,
        emissiveIntensity: 1.15,
        side: THREE.DoubleSide,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        name: `${slice.name}_roof`,
        color: new THREE.Color(0x525c6a),
        map: texSet.roofMap,
        roughness: 0.86,
        metalness: 0.12,
        envMapIntensity: 0.34,
        side: THREE.DoubleSide,
      });

      const rawParts = [];
      gltf.scene.traverse((child) => {
        if (!child.isMesh || !child.geometry) return;
        const matName = String(child.material?.name || '').toLowerCase();
        const nodeName = String(child.name || '').toLowerCase();

        if (matName.includes('bottom') || nodeName.includes('bottom')) {
          return;
        }

        const slicedGeo = sliceGeometryByWorldBox(child.geometry, child.matrixWorld, cropBox);
        if (!slicedGeo) return;

        const isWindows = matName.includes('windows') && !matName.includes('frames');
        const isRoof = matName.includes('roof');

        rawParts.push({
          geometry: slicedGeo,
          material: isWindows ? windowMat : isRoof ? roofMat : facadeMat,
          isEmissive: isWindows,
          partTag: isWindows ? 'city_windows' : isRoof ? 'city_roof' : 'city_facade',
        });
      });

      const normalized = normalizeMultiPartAssembly(rawParts, {
        packName: `city_buildings.glb#${slice.name}`,
        rotY: Math.PI * 0.5,
        targetWidthM: slice.targetWidthM,
        targetHeightM: slice.targetHeightM,
        targetLengthM: slice.targetLengthM,
        postScaleYOffsetM: -0.08,
      });

      if (normalized.parts.length > 0) {
        for (let i = 0; i < normalized.parts.length; i++) {
          const part = normalized.parts[i];
          const metersPerTile =
            part.partTag === 'city_windows'
              ? slice.useGlassFacade
                ? 14.0
                : 9.5
              : slice.useGlassFacade
                ? 8.5
                : 11.0;
          applyBoxArchitecturalUvs(part.geometry, metersPerTile);
        }
        variants.push({
          name: slice.name,
          parts: normalized.parts,
          boundsM: normalized.boundsM,
        });
        allKeptPartsArrays.push(normalized.parts);
      } else {
        facadeMat.dispose();
        windowMat.dispose();
        roofMat.dispose();
      }
    }

    disposeRawGltfScene(gltf, allKeptPartsArrays);

    if (variants.length === 0) {
      for (let i = 0; i < texSet.allTextures.length; i++) {
        disposeTextureSafe(texSet.allTextures[i]);
      }
      return null;
    }

    return {
      parts: variants[0].parts,
      boundsM: variants[0].boundsM,
      variants,
      sharedTextures: texSet.allTextures,
    };
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 2. `pine_tree.glb` — Lush Alpine Pine Tree (BarkTree1 + LeafTree1)
// ============================================================================
export function loadNormalizedPineTreePack() {
  const key = 'pine_tree';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('pine_tree.glb', [
    'models/env/pine_tree.glb',
    'pine_tree.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const isLeaf = matName.includes('leaf') || matName.includes('foliage');
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);

      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, { isFoliage: isLeaf, envMapIntensity: 0.30 }),
        isEmissive: false,
        partTag: isLeaf ? 'foliage' : 'trunk',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'pine_tree.glb',
      targetHeightM: 15.5,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 3. Realistic Snow-Dusted Conifer Packs (`pine_tree.glb` + `forest_tree_01.glb`)
//    Replaces the crooked cartoon `snow_pine.glb` with authentic straight alpine
//    conifers carrying upward-normal vertex-shaded snowpack over dark winter pine!
// ============================================================================
function applySnowDustedVertexColors(geo) {
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const minY = geo.boundingBox ? geo.boundingBox.min.y : 0;
  const spanY = Math.max(0.001, (geo.boundingBox ? geo.boundingBox.max.y : 1) - minY);
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const ny = norm ? norm.getY(i) : 0.5;
    const h01 = THREE.MathUtils.clamp((pos.getY(i) - minY) / spanY, 0, 1);
    // Upward-facing needles & upper crown tips collect bright realistic snowpack
    const snowMask = THREE.MathUtils.clamp(
      THREE.MathUtils.smoothstep(ny, -0.05, 0.52) * 0.78 + h01 * 0.36,
      0.0,
      1.0
    );
    // Deep winter evergreen in shadowed underside -> crisp frosty snow white on top
    const r = THREE.MathUtils.lerp(0.32, 0.96, snowMask);
    const g = THREE.MathUtils.lerp(0.46, 0.98, snowMask);
    const b = THREE.MathUtils.lerp(0.40, 1.0, snowMask);
    colors[i * 3 + 0] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export function loadNormalizedSnowDustedPinePack() {
  const key = 'snow_dusted_pine';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('pine_tree.glb#snow', [
    'models/env/pine_tree.glb',
    'pine_tree.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const isLeaf = matName.includes('leaf') || matName.includes('foliage');
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);

      let mat;
      if (isLeaf) {
        applySnowDustedVertexColors(g);
        // Preserve alpha cutout from original pine needle texture while applying crisp frost/snow albedo
        mat = upgradeEnvMaterial(child.material, {
          isFoliage: true,
          alphaTest: 0.36,
          envMapIntensity: 0.32,
        });
        mat.vertexColors = true;
        if (mat.color) {
          mat.color.setHex(0xedf4fb);
        }
        if (typeof mat.roughness === 'number') {
          mat.roughness = 0.76;
        }
      } else {
        mat = upgradeEnvMaterial(child.material, {
          isFoliage: false,
          tintHex: 0x8b7e74,
          envMapIntensity: 0.24,
        });
      }

      rawParts.push({
        geometry: g,
        material: mat,
        isEmissive: false,
        partTag: isLeaf ? 'snow_foliage' : 'snow_trunk',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'pine_tree.glb#snow_dusted',
      targetHeightM: 17.5,
      postScaleYOffsetM: -0.35,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

export function loadNormalizedSnowDustedForestTreePack() {
  const key = 'snow_dusted_forest_tree';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('forest_tree_01.glb#snow', [
    'models/env/forest_tree_01.glb',
    'forest_tree_01.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const isLeaf = matName.includes('leaf') || matName.includes('leaves');
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);

      let mat;
      if (isLeaf) {
        applySnowDustedVertexColors(g);
        mat = upgradeEnvMaterial(child.material, {
          isFoliage: true,
          alphaTest: 0.42,
          envMapIntensity: 0.30,
        });
        mat.vertexColors = true;
        if (mat.color) {
          mat.color.setHex(0xe2edf8);
        }
      } else {
        mat = upgradeEnvMaterial(child.material, {
          isFoliage: false,
          tintHex: 0x9aa3ad,
          envMapIntensity: 0.24,
        });
      }

      rawParts.push({
        geometry: g,
        material: mat,
        isEmissive: false,
        partTag: isLeaf ? 'snow_foliage' : 'snow_trunk',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'forest_tree_01.glb#snow_dusted',
      targetHeightM: 16.5,
      postScaleYOffsetM: -0.35,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// Legacy alias kept for backwards compatibility (routes to realistic snow-dusted pine conifer!)
export function loadNormalizedSnowPinePack() {
  return loadNormalizedSnowDustedPinePack();
}

// ============================================================================
// 4. `road_tunnel.glb` — Glowing-Interior Highway Tunnel Stretch
// ============================================================================
export function loadNormalizedRoadTunnelPack() {
  const key = 'road_tunnel';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('road_tunnel.glb', [
    'models/env/road_tunnel.glb',
    'road_tunnel.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const FLOOR_MAT_NAMES = new Set([
      'material_086',
      'material_088',
      'material_093',
      'material_097',
      'material_100',
      'material_032',
    ]);

    const cropBox = new THREE.Box3(
      new THREE.Vector3(-18.0, 3.2, -36.0),
      new THREE.Vector3(29.5, 10.5, -4.0)
    );

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      if (FLOOR_MAT_NAMES.has(matName)) return;

      const sliced = sliceGeometryByWorldBox(child.geometry, child.matrixWorld, cropBox);
      if (!sliced) return;

      const isCeilingLight =
        matName === 'material_087' ||
        matName === 'material_098' ||
        matName === 'material_133' ||
        matName === 'material_112';

      const mat = upgradeEnvMaterial(child.material, {
        isTunnelInterior: true,
        envMapIntensity: 0.25,
        emissiveHex: isCeilingLight ? 0xdbeafe : 0x1e2530,
        emissiveIntensity: isCeilingLight ? 0.55 : 0.14,
      });

      rawParts.push({
        geometry: sliced,
        material: mat,
        isEmissive: isCeilingLight,
        partTag: isCeilingLight ? 'tunnel_lights' : 'tunnel_arch',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'road_tunnel.glb',
      targetWidthM: 26.5,
      targetHeightM: 9.0,
      targetLengthM: 48.0,
      postScaleYOffsetM: -0.35,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 5. `bridge_road.glb` — Monumental Arch Bridge Superstructure & Piers
//    Widened to 44.0m outer width (~20.4m clear inner bore) + road clearance
//    corridor filtered so suspension cables & masonry towers stay 100% OUTSIDE
//    the 18m drivable highway lanes and guardrails!
// ============================================================================
export function loadNormalizedBridgeRoadPack() {
  const key = 'bridge_road';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('bridge_road.glb', [
    'models/env/bridge_road.glb',
    'bridge_road.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const nodeName = String(child.name || '').toLowerCase();

      // Strip internal Road & Sidewalk deck surfaces so they never z-fight with our 4-lane asphalt
      if (
        matName === 'road' ||
        matName.includes('side_walk') ||
        nodeName.includes('road_road') ||
        nodeName.includes('sidewalk')
      ) {
        return;
      }

      // Strip any under-deck / low-crossbar girder triangles sitting inside the drivable road corridor
      // (in raw bridge_road.glb coordinates, road runs along X and width is Z in [-1950..+2150],
      // road deck surface is near Y=+870 so Y in [-250..+2800] inside |Z-104| < 1920 is the vehicle bore)
      const filteredGeo = filterGeometryTriangles(
        child.geometry,
        child.matrixWorld,
        (_cx, cy, cz) => {
          const inRoadBoreWidth = Math.abs(cz - 104.0) < 1920.0;
          const inRoadBoreHeight = cy > -250.0 && cy < 2850.0;
          return !(inRoadBoreWidth && inRoadBoreHeight);
        }
      );
      if (!filteredGeo) return;

      rawParts.push({
        geometry: filteredGeo,
        material: upgradeEnvMaterial(child.material, {
          isDoubleSided: true,
          envMapIntensity: 0.45,
        }),
        isEmissive: false,
        partTag: matName,
      });
    });

    // Outer width = 44.5m -> clear inner masonry/cable span = ~20.6m (strictly outside 18m lanes + 20.1m guardrails)
    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'bridge_road.glb',
      rotY: Math.PI * 0.5,
      targetWidthM: 44.5,
      targetHeightM: 42.0,
      targetLengthM: 175.0,
      alignSourceYZeroToFloor: true,
      postScaleYOffsetM: -2.2,
      postScaleXOffsetM: 0.5,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 6. `california_highway.glb` — DISABLED (95 textures / ~20MB VRAM spike)
// ============================================================================
export function loadNormalizedCaliforniaHighwayPack() {
  return Promise.resolve(null);
}

// ============================================================================
// 7. `street_lamp_01.glb` — Real Photogrammetry Roadside Lamppost + Glass Lantern
// ============================================================================
export function loadNormalizedStreetLampPack() {
  const key = 'street_lamp_01';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('street_lamp_01.glb', [
    'models/env/street_lamp_01.glb',
    'street_lamp_01.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const isGlass = matName.includes('glass');
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);

      const mat = upgradeEnvMaterial(child.material, {
        envMapIntensity: isGlass ? 0.9 : 0.5,
        emissiveHex: isGlass ? 0xffd580 : undefined,
        emissiveIntensity: isGlass ? 1.45 : 0.0,
      });
      if (isGlass) {
        mat.transparent = true;
        mat.opacity = 0.88;
      }

      rawParts.push({
        geometry: g,
        material: mat,
        isEmissive: isGlass,
        partTag: isGlass ? 'street_lamp_glass' : 'street_lamp_post',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'street_lamp_01.glb',
      targetHeightM: 7.4,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 8. `canyon_cliff_01.glb` — Stratified Photogrammetry Canyon Cliff / Desert Mesa
// ============================================================================
export function loadNormalizedCanyonCliffPack(tintHex = 0xd98a62, targetHeightM = 28.0) {
  const key = `canyon_cliff_${tintHex}_${targetHeightM}`;
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('canyon_cliff_01.glb', [
    'models/env/canyon_cliff_01.glb',
    'canyon_cliff_01.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, {
          isRock: true,
          isDoubleSided: true,
          tintHex,
        }),
        isEmissive: false,
        partTag: 'canyon_cliff',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: `canyon_cliff_01.glb(${targetHeightM}m)`,
      targetHeightM,
      postScaleYOffsetM: -1.6,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 9. `rock_face_01.glb` — Stratified Photogrammetry Rock Face / Granite Outcrop
// ============================================================================
export function loadNormalizedRockFacePack(tintHex = 0xffffff, targetHeightM = 17.5) {
  const key = `rock_face_${tintHex}_${targetHeightM}`;
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('rock_face_01.glb', [
    'models/env/rock_face_01.glb',
    'rock_face_01.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, {
          isRock: true,
          isDoubleSided: true,
          tintHex,
        }),
        isEmissive: false,
        partTag: 'rock_face',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: `rock_face_01.glb(${targetHeightM}m)`,
      targetHeightM,
      postScaleYOffsetM: -1.1,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 10. `boulder_01/boulder_01.gltf` — High-Detail Photogrammetry Boulder
// ============================================================================
export function loadNormalizedBoulderPack(tintHex = 0xffffff, targetHeightM = 3.6) {
  const key = `boulder_01_${tintHex}_${targetHeightM}`;
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('boulder_01.gltf', [
    'models/env/boulder_01/boulder_01.gltf',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, {
          isRock: true,
          tintHex,
        }),
        isEmissive: false,
        partTag: 'boulder',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: `boulder_01.gltf(${targetHeightM}m)`,
      targetHeightM,
      postScaleYOffsetM: -0.35,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 11. `forest_tree_01.glb` — Photogrammetry Forest Tree (Bark + Leaves)
// ============================================================================
export function loadNormalizedForestTreePack() {
  const key = 'forest_tree_01';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('forest_tree_01.glb', [
    'models/env/forest_tree_01.glb',
    'forest_tree_01.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const isLeaf = matName.includes('leaf') || matName.includes('leaves');
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);

      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, {
          isFoliage: isLeaf,
          alphaTest: 0.42,
          envMapIntensity: 0.30,
        }),
        isEmissive: false,
        partTag: isLeaf ? 'foliage' : 'trunk',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'forest_tree_01.glb',
      targetHeightM: 16.0,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 12. `forest_trees_scene.glb` — Secondary Forest Tree Variant (Ground Stripped)
// ============================================================================
export function loadNormalizedForestTreesScenePack() {
  const key = 'forest_trees_scene';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('forest_trees_scene.glb', [
    'models/env/forest_trees_scene.glb',
    'forest_trees_scene.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    // Isolate the secondary forest tree species (`Bark_2671` + child `Leaves.001_2670`),
    // skipping `Ground_2666` completely so no ground slab ever floats or clips the road!
    const targetNode =
      gltf.scene.getObjectByName('Bark_2671') ||
      gltf.scene.getObjectByName('Bark.001_2669') ||
      gltf.scene;

    const rawParts = [];
    targetNode.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const nodeName = String(child.name || '').toLowerCase();
      if (nodeName.includes('ground') || matName === 'material') return;

      const isLeaf = matName.includes('leaf') || matName.includes('leaves');
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, {
          isFoliage: isLeaf,
          alphaTest: 0.42,
          envMapIntensity: 0.30,
        }),
        isEmissive: false,
        partTag: isLeaf ? 'foliage' : 'trunk',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'forest_trees_scene.glb#variant',
      targetHeightM: 17.5,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 13. `snowy_mountain_scene.glb` — Towering Snow Peaks (`MOUNTAIN`) +
//     Frosted Roadside Cliffs (`CLIFF`), stripping road/decals/poles
// ============================================================================
export function loadNormalizedSnowyMountainPack() {
  const key = 'snowy_mountain_scene';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('snowy_mountain_scene.glb', [
    'models/env/snowy_mountain_scene.glb',
    'snowy_mountain_scene.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const mountainRawParts = [];
    const cliffRawParts = [];

    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toUpperCase();
      const nodeName = String(child.name || '').toUpperCase();

      if (matName === 'MOUNTAIN' || nodeName.includes('MOUNTAIN_MOUNTAIN')) {
        const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
        mountainRawParts.push({
          geometry: g,
          material: upgradeEnvMaterial(child.material, {
            isRock: true,
            isDoubleSided: true,
            envMapIntensity: 0.32,
          }),
          isEmissive: false,
          partTag: 'snow_mountain',
        });
      } else if (matName === 'CLIFF' || nodeName.includes('CLIFF_CLIFF')) {
        const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
        cliffRawParts.push({
          geometry: g,
          material: upgradeEnvMaterial(child.material, {
            isRock: true,
            isDoubleSided: true,
            envMapIntensity: 0.34,
          }),
          isEmissive: false,
          partTag: 'snow_cliff',
        });
      }
    });

    const mountainNorm = normalizeMultiPartAssembly(mountainRawParts, {
      packName: 'snowy_mountain_scene.glb#mountain',
      targetWidthM: 165.0,
      targetHeightM: 118.0,
      targetLengthM: 265.0,
      postScaleYOffsetM: -5.5,
    });

    const cliffNorm = normalizeMultiPartAssembly(cliffRawParts, {
      packName: 'snowy_mountain_scene.glb#cliff',
      targetHeightM: 17.5,
      postScaleYOffsetM: -1.6,
    });
    disposeRawGltfScene(gltf, [mountainNorm.parts, cliffNorm.parts]);

    return {
      mountainParts: mountainNorm.parts,
      cliffParts: cliffNorm.parts,
      boundsM: {
        mountain: mountainNorm.boundsM,
        cliff: cliffNorm.boundsM,
      },
    };
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 14. `desert_tree_01.glb` — Photogrammetry Mojave Quiver Tree
// ============================================================================
export function loadNormalizedDesertTreePack() {
  const key = 'desert_tree_01';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('desert_tree_01.glb', [
    'models/env/desert_tree_01.glb',
    'desert_tree_01.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, {
          isFoliage: true,
          alphaTest: 0.35,
          envMapIntensity: 0.30,
        }),
        isEmissive: false,
        partTag: 'desert_tree',
      });
    });

    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'desert_tree_01.glb',
      targetHeightM: 6.2,
      postScaleYOffsetM: -0.18,
    });
    disposeRawGltfScene(gltf, [parts]);

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

/**
 * Eagerly preloads lightweight core GLB packs for the requested biome only.
 */
export function preloadHighwayEnvironmentPacks(biomeId = null) {
  loadNormalizedStreetLampPack();
  if (!biomeId || biomeId === 'hw-city') {
    loadNormalizedCityBuildingsPack();
    loadNormalizedBridgeRoadPack();
    loadNormalizedForestTreePack();
    loadNormalizedForestTreesScenePack();
  }
  if (!biomeId || biomeId === 'hw-pine') {
    loadNormalizedPineTreePack();
    loadNormalizedForestTreePack();
    loadNormalizedForestTreesScenePack();
    loadNormalizedRockFacePack(0x9ca899, 17.0);
  }
  if (!biomeId || biomeId === 'hw-snow') {
    loadNormalizedSnowDustedPinePack();
    loadNormalizedSnowDustedForestTreePack();
    loadNormalizedSnowyMountainPack();
    loadNormalizedRockFacePack(0xcad6e2, 18.0);
  }
  if (!biomeId || biomeId === 'hw-canyon') {
    loadNormalizedCanyonCliffPack(0xd6bead, 54.0);
    loadNormalizedRockFacePack(0xcbb29e, 26.0);
    loadNormalizedBoulderPack(0xc6ae9a, 4.5);
    loadNormalizedPineTreePack();
    loadNormalizedForestTreePack();
  }
  if (!biomeId || biomeId === 'hw-desert') {
    loadNormalizedDesertTreePack();
    loadNormalizedCanyonCliffPack(0xd6a46c, 34.0);
    loadNormalizedRockFacePack(0xd4a36a, 18.0);
    loadNormalizedBoulderPack(0xd8b07e, 3.8);
  }
  if (!biomeId || biomeId === 'hw-coastal') {
    loadNormalizedBridgeRoadPack();
    loadNormalizedRockFacePack(0x7c8a86, 22.0);
  }
}
