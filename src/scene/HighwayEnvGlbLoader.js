import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_UNITS_PER_METER } from './WorldTrackRegistry.js';

/**
 * STAGE 2B (Hardened): Auto-Normalizing Environment GLB Prop Extractor & Shared-Geometry Pool
 *
 * Inspects, filters, normalizes, and caches all 6 uploaded environment .glb packs
 * in `public/models/env/`:
 *   1. `city_buildings.glb` (Modern multi-story commercial building block, stripped of bottom plinth)
 *   2. `pine_tree.glb` (Lush alpine pine tree with BarkTree1 + LeafTree1 primitives)
 *   3. `snow_pine.glb` (Arctic snow-covered pine tree with Wood + Snow + Green primitives)
 *   4. `road_tunnel.glb` (Glowing-interior Highway Tunnel arch + ceiling light strips, cropped to
 *      its dead-straight central section with floor planes stripped)
 *   5. `bridge_road.glb` (Monumental arch bridge steel superstructure & concrete piers, aligned
 *      with its road deck at y = 0 so piers drop below grade and arches soar overhead)
 *   6. `california_highway.glb` / `california_highway_glb.glb.txt` (Isolated highway gantry pole/arm,
 *      overhead signage, and commercial roadside block with negative-determinant winding corrected)
 *
 * Guarantees:
 * - Resolves URLs cleanly against Vite's `import.meta.env.BASE_URL` with explicit failure logging.
 * - Fixes negative-determinant (`det < 0`) mesh transforms by flipping triangle winding on bake.
 * - Uses centroid-based world-box cropping so long structural wall/roof quads are never dropped.
 * - Recenter XZ to (0, 0), grounds base at y = 0 (or exact bridge deck y = 0), pre-scales to
 *   `WORLD_UNITS_PER_METER = 0.003388`, and logs verified post-normalization meter dimensions.
 */

const sharedLoader = new GLTFLoader();
const propPackCache = new Map();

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
 * Slices a BufferGeometry so triangles whose centroid falls inside `cropBox` are retained.
 * Using the triangle centroid prevents long structural walls/ceilings in `road_tunnel.glb`
 * and `california_highway.glb` from being dropped when one corner crosses the slice plane.
 * Also fixes inverted triangle winding whenever `worldMatrix.determinant() < 0`.
 */
function sliceGeometryByWorldBox(sourceGeo, worldMatrix, cropBox) {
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

  const inBox = (x, y, z) =>
    x >= cropBox.min.x &&
    x <= cropBox.max.x &&
    y >= cropBox.min.y &&
    y <= cropBox.max.y &&
    z >= cropBox.min.z &&
    z <= cropBox.max.z;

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

    if (!inBox(cx, cy, cz)) continue;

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
 * Normalizes a list of `{ geometry, material, isEmissive, partTag }` parts as a unified assembly:
 * - Computes the combined bounding box across all parts after optional `rotY`
 * - Translates XZ center to `(0, 0)` and grounds bottom base at `y = 0` (or preserves source Y=0
 *   deck height when `alignSourceYZeroToFloor: true`, with `postScaleYOffsetM` applied in meters)
 * - Scales cleanly into World Units (`WORLD_UNITS_PER_METER = 0.003388`)
 * - Computes and returns verified meter-space bounding box telemetry (`boundsM`)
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
  } = options;

  const rotMatrix = new THREE.Matrix4().makeRotationY(rotY);
  const combinedBox = new THREE.Box3();

  const workingParts = parts.map((p) => {
    const g = p.geometry.clone();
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
  const postShiftMat = new THREE.Matrix4().makeTranslation(0, postScaleYOffsetM * WU, 0);
  const finalMat = new THREE.Matrix4()
    .multiplyMatrices(scaleMat, translateMat)
    .premultiply(postShiftMat);

  const finalBoxWu = new THREE.Box3();
  let totalTris = 0;

  for (let i = 0; i < workingParts.length; i++) {
    const wp = workingParts[i];
    wp.geometry.applyMatrix4(finalMat);
    wp.geometry.computeVertexNormals();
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
 * Prepares a cloned GLTF material so its textures use SRGBColorSpace and crisp
 * anisotropic filtering, double-sided foliage/tunnel surfaces, and clean PBR reflectance.
 */
function upgradeEnvMaterial(srcMat, options = {}) {
  if (!srcMat) {
    return new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.65 });
  }
  const mat = srcMat.clone();
  if (mat.map) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.map.anisotropy = 4;
  }
  if (mat.emissiveMap) {
    mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  }
  if (options.isFoliage) {
    mat.side = THREE.DoubleSide;
    if (mat.transparent || mat.alphaMap || (mat.map && mat.alphaTest === 0)) {
      mat.alphaTest = 0.35;
    }
  }
  if (options.isDoubleSided || options.isTunnelInterior) {
    mat.side = THREE.DoubleSide;
  }
  if (options.emissiveHex !== undefined) {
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
// 1. `city_buildings.glb` — Modern Urban Commercial Block
// ============================================================================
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

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const nodeName = String(child.name || '').toLowerCase();

      // Strip the flat bottom plinth/ground plane (`Cube.004_bottom_0`, height 0.05m)
      if (matName.includes('bottom') || nodeName.includes('bottom')) {
        return;
      }

      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);
      const isWindows = matName.includes('windows') && !matName.includes('frames');
      const mat = upgradeEnvMaterial(child.material, {
        isDoubleSided: true,
        emissiveHex: isWindows ? 0xffe4a0 : undefined,
        emissiveIntensity: isWindows ? 0.65 : 0.0,
      });

      rawParts.push({
        geometry: g,
        material: mat,
        isEmissive: isWindows,
        partTag: isWindows ? 'windows' : 'structure',
      });
    });

    // Normalize with 40m street-facing facade aligned along Z (`rotY = Math.PI * 0.5`)
    // Target height 24m -> ~6.5m deep x 24m tall x 65m long continuous modern urban block!
    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'city_buildings.glb',
      rotY: Math.PI * 0.5,
      targetHeightM: 24.0,
    });

    return parts.length > 0 ? { parts, boundsM } : null;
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
        material: upgradeEnvMaterial(child.material, { isFoliage: isLeaf }),
        isEmissive: false,
        partTag: isLeaf ? 'foliage' : 'trunk',
      });
    });

    // Normalize to a 14.5m tall alpine pine sitting cleanly at y = 0
    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'pine_tree.glb',
      targetHeightM: 14.5,
    });

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 3. `snow_pine.glb` — Arctic Snow-Dusted Pine Tree (Wood + Snow + Green)
// ============================================================================
export function loadNormalizedSnowPinePack() {
  const key = 'snow_pine';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('snow_pine.glb', [
    'models/env/snow_pine.glb',
    'snow_pine.glb',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    const rawParts = [];
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      const isFoliage = matName.includes('green') || matName.includes('snow');
      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);

      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, { isFoliage }),
        isEmissive: false,
        partTag: matName,
      });
    });

    // Source snow_pine.glb is 3.34m tall; normalize to 13.5m tall sitting cleanly at y = 0
    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'snow_pine.glb',
      targetHeightM: 13.5,
    });

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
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

    // Strip the tunnel's internal curved road/sidewalk floors & center divider posts
    // so our crisp 18m 4-lane highway asphalt shines cleanly right through the tunnel bore!
    const FLOOR_MAT_NAMES = new Set([
      'material_086',
      'material_088',
      'material_093',
      'material_097',
      'material_100',
      'material_032',
    ]);

    // Crop to the dead-straight central 32m slice (`Z in [-36, -4]`, `cx` drift < 0.3m!)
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
        emissiveHex: isCeilingLight ? 0xffc864 : 0x263244,
        emissiveIntensity: isCeilingLight ? 1.85 : 0.24,
      });

      rawParts.push({
        geometry: sliced,
        material: mat,
        isEmissive: isCeilingLight,
        partTag: isCeilingLight ? 'tunnel_lights' : 'tunnel_arch',
      });
    });

    // Normalize the tunnel arch to tightly frame our 18m 4-lane road + raised sidewalks + guardrails:
    // 26.0m outer width (~22.5m clear inner bore), 8.8m arch height, 48.0m modular segment length.
    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'road_tunnel.glb',
      targetWidthM: 26.0,
      targetHeightM: 8.8,
      targetLengthM: 48.0,
      postScaleYOffsetM: -0.35, // embed wall bases cleanly into the roadside curbs
    });

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 5. `bridge_road.glb` — Monumental Arch Bridge Superstructure & Piers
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

      // Strip internal Road & Sidewalk deck surfaces so they never z-fight with our 4-lane highway asphalt!
      if (
        matName === 'road' ||
        matName.includes('side_walk') ||
        nodeName.includes('road_road') ||
        nodeName.includes('sidewalk')
      ) {
        return;
      }

      const g = cloneAndBakeWorldMatrix(child.geometry, child.matrixWorld);

      rawParts.push({
        geometry: g,
        material: upgradeEnvMaterial(child.material, { isDoubleSided: true }),
        isEmissive: false,
        partTag: matName,
      });
    });

    // In `bridge_road.glb`, the road deck sits cleanly at source Y = 0 (piers extend down to -53.6m,
    // monumental steel arches soar up to +126.36m). Keeping `alignSourceYZeroToFloor: true` places
    // the bridge deck flush at y = 0 so concrete piers anchor beneath the highway/water while the
    // giant steel truss arches tower +25m overhead spanning 27.5m across our 18m 4-lane road!
    const { parts, boundsM } = normalizeMultiPartAssembly(rawParts, {
      packName: 'bridge_road.glb',
      rotY: Math.PI * 0.5,
      targetWidthM: 27.5,
      targetHeightM: 36.0,
      targetLengthM: 155.0,
      alignSourceYZeroToFloor: true,
      postScaleYOffsetM: -0.4,
    });

    return parts.length > 0 ? { parts, boundsM } : null;
  });

  propPackCache.set(key, p);
  return p;
}

// ============================================================================
// 6. `california_highway.glb` (`california_highway_glb.glb.txt`) —
//    Isolated Highway Gantries/Signage & Roadside Commercial Building Block
// ============================================================================
export function loadNormalizedCaliforniaHighwayPack() {
  const key = 'california_highway';
  if (propPackCache.has(key)) return propPackCache.get(key);

  const p = loadRawGltfWithFallback('california_highway.glb', [
    'models/env/california_highway.glb',
    'models/env/california_highway_glb.glb.txt',
    'california_highway_glb.glb.txt',
  ]).then((loaded) => {
    if (!loaded || !loaded.gltf?.scene) return null;
    const { gltf } = loaded;
    gltf.scene.updateMatrixWorld(true);

    // A) Isolated Highway Overhead Sign Gantry & Cantilever Pole
    const gantryCropBox = new THREE.Box3(
      new THREE.Vector3(-60.0, 1.3, 164.0),
      new THREE.Vector3(-39.0, 12.5, 172.0)
    );

    // B) Isolated Roadside Commercial Store Building Block (7-Eleven / strip plaza)
    const GROUND_MAT_BLACKLIST = new Set([
      'street',
      'sidewalk.003',
      'dirt',
      'asphalt.007',
      'grass.003',
      'grass_02.002',
      'grassdead.002',
      'parking_lot.003',
      'tiles.004',
      'scattered.002',
      'cross',
      'concrt',
      'material.007',
      'background_tree_atlas',
      'tree_branches_01',
      'tree_branches_01.001',
      'tree_trunk_01',
    ]);

    const buildingCropBox = new THREE.Box3(
      new THREE.Vector3(-89.5, 1.4, 179.0),
      new THREE.Vector3(-67.0, 8.8, 203.0)
    );

    const gantryRawParts = [];
    const buildingRawParts = [];

    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const matName = String(child.material?.name || '').toLowerCase();
      if (GROUND_MAT_BLACKLIST.has(matName)) return;

      // 1. Gantry cluster
      if (
        matName.includes('galvanized_steel') ||
        matName.includes('prop_traffic_material') ||
        matName.includes('props_material_emission') ||
        matName.includes('iron.001') ||
        matName.includes('signage.001')
      ) {
        const slicedGantry = sliceGeometryByWorldBox(
          child.geometry,
          child.matrixWorld,
          gantryCropBox
        );
        if (slicedGantry) {
          const isEmissive = matName.includes('emission') || matName.includes('signage');
          gantryRawParts.push({
            geometry: slicedGantry,
            material: upgradeEnvMaterial(child.material, {
              isDoubleSided: true,
              emissiveHex: isEmissive ? 0xfef08a : undefined,
              emissiveIntensity: isEmissive ? 1.05 : 0.0,
            }),
            isEmissive,
            partTag: 'ca_gantry',
          });
        }
      }

      // 2. Commercial Roadside Building cluster
      if (
        matName.includes('bricks') ||
        matName.includes('concrete') ||
        matName.includes('metal_02') ||
        matName.includes('metal_04') ||
        matName.includes('plaste') ||
        matName.includes('roof_tiles') ||
        matName.includes('sign.005') ||
        matName.includes('7eleven') ||
        matName.includes('lights.002') ||
        matName.includes('door')
      ) {
        const slicedBldg = sliceGeometryByWorldBox(
          child.geometry,
          child.matrixWorld,
          buildingCropBox
        );
        if (slicedBldg) {
          const isEmissive =
            matName.includes('sign') ||
            matName.includes('7eleven') ||
            matName.includes('lights');
          buildingRawParts.push({
            geometry: slicedBldg,
            material: upgradeEnvMaterial(child.material, {
              isDoubleSided: true,
              emissiveHex: isEmissive ? 0xffedd5 : undefined,
              emissiveIntensity: isEmissive ? 0.95 : 0.0,
            }),
            isEmissive,
            partTag: 'ca_building',
          });
        }
      }
    });

    // Normalize CA Highway Gantry so it spans across the full outer shoulder & lanes (~15.5m wide, 8.6m tall)
    const gantryNorm = normalizeMultiPartAssembly(gantryRawParts, {
      packName: 'california_highway.glb#gantry',
      targetWidthM: 15.5,
      targetHeightM: 8.6,
    });

    // Normalize CA Commercial Building (~19m wide, ~8.2m tall, ~22m long)
    const buildingNorm = normalizeMultiPartAssembly(buildingRawParts, {
      packName: 'california_highway.glb#building',
      targetWidthM: 19.0,
      targetHeightM: 8.2,
      targetLengthM: 22.0,
    });

    return {
      gantryParts: gantryNorm.parts,
      buildingParts: buildingNorm.parts,
      boundsM: {
        gantry: gantryNorm.boundsM,
        building: buildingNorm.boundsM,
      },
    };
  });

  propPackCache.set(key, p);
  return p;
}

/**
 * Eagerly preloads lightweight GLB packs in the background so switching Straight Highways
 * renders normalized 3D architecture on frame 1 with zero pop-in delay.
 */
export function preloadHighwayEnvironmentPacks() {
  loadNormalizedCityBuildingsPack();
  loadNormalizedPineTreePack();
  loadNormalizedSnowPinePack();
  loadNormalizedBridgeRoadPack();
}
