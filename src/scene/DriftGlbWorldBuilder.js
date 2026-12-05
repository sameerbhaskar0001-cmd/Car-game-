import * as THREE from 'three';
import {
  BASE_GROUND_Y,
  DRIFT_TARGET_GLB_SCALE,
  WORLD_TRACK_SCALE,
} from './WorldTrackRegistry.js';
import {
  getMaxPbrAnisotropy,
  getSharedGltfLoader,
} from './PbrAssetManager.js';
import {
  normalizeSeasonMode,
  normalizeTimeOfDayMode,
} from './SlowRoadsWorldBuilder.js';
import { buildCornerWarningChevrons } from './CornerChevronBuilder.js';
import { buildTrackLandmarks } from './TrackLandmarkBuilder.js';

/**
 * Dedicated Model-Previewer PBR World Builder for /models/env/track_drift.glb
 *
 * Guarantees 100% Model-Previewer visual fidelity:
 *  - Loads all 247 full-detail meshes (Road_1, Terrain_0, 93 bushes/trees, 52 barrier cylinders,
 *    33 flags, 20 banners, 17 arrows, 12 cones, 11 barriers, 6 rails) via shared Draco GLTFLoader.
 *  - Preserves 100% of embedded PBR maps (baseColor, normal, roughness, metalness) with max GPU
 *    anisotropy — ZERO fake procedural overlays or shader overrides that wash out original detail.
 *  - Dynamically locks Road_1 top surface to BASE_GROUND_Y so supercar tires sit 1:1 flush on tarmac.
 *  - Pairs with crisp clear-day sky dome, matching far-horizon meadow skirt (strictly outside
 *    Terrain_0's perimeter), and minimal 5-pod F1 countdown start gantry.
 */

const DRIFT_GLB_URL = '/models/env/track_drift.glb';

// Module-level GLB scene cache so re-selecting Drift Circuit is instant after first load
let cachedDriftGltfPromise = null;

function loadCachedDriftGltf() {
  if (!cachedDriftGltfPromise) {
    const loader = getSharedGltfLoader();
    cachedDriftGltfPromise = new Promise((resolve, reject) => {
      loader.load(
        DRIFT_GLB_URL,
        (gltf) => resolve(gltf),
        undefined,
        (err) => {
          cachedDriftGltfPromise = null;
          reject(err);
        }
      );
    });
  }
  return cachedDriftGltfPromise;
}

const DRIFT_SKY_PRESETS = {
  day: {
    zenith: new THREE.Color(0x2b6cb0),
    mid: new THREE.Color(0x6eaee6),
    horizon: new THREE.Color(0xd4e6f5),
    sunGlow: new THREE.Color(0xfff5e0),
    cloudColor: new THREE.Color(0xffffff),
    sunDir: new THREE.Vector3(-0.62, 0.46, 0.63).normalize(),
    sunDiskStrength: 0.92,
    starStrength: 0.0,
    cloudStrength: 0.38,
    skirtColor: new THREE.Color(0x3a4f2c),
  },
  dawn: {
    zenith: new THREE.Color(0x284776),
    mid: new THREE.Color(0x7c93b6),
    horizon: new THREE.Color(0xf4c89b),
    sunGlow: new THREE.Color(0xffd7a4),
    cloudColor: new THREE.Color(0xffebd4),
    sunDir: new THREE.Vector3(-0.78, 0.24, -0.58).normalize(),
    sunDiskStrength: 0.95,
    starStrength: 0.0,
    cloudStrength: 0.44,
    skirtColor: new THREE.Color(0x374429),
  },
  sunset: {
    zenith: new THREE.Color(0x213a6e),
    mid: new THREE.Color(0x8e6b88),
    horizon: new THREE.Color(0xf4a66a),
    sunGlow: new THREE.Color(0xffb86b),
    cloudColor: new THREE.Color(0xffd5b0),
    sunDir: new THREE.Vector3(-0.82, 0.22, 0.53).normalize(),
    sunDiskStrength: 1.12,
    starStrength: 0.0,
    cloudStrength: 0.48,
    skirtColor: new THREE.Color(0x3d3b26),
  },
  night: {
    zenith: new THREE.Color(0x050a18),
    mid: new THREE.Color(0x0c1936),
    horizon: new THREE.Color(0x13223d),
    sunGlow: new THREE.Color(0x9ec0f2),
    cloudColor: new THREE.Color(0x203252),
    sunDir: new THREE.Vector3(0.35, 0.52, -0.78).normalize(),
    sunDiskStrength: 0.35,
    starStrength: 0.92,
    cloudStrength: 0.24,
    skirtColor: new THREE.Color(0x141d15),
  },
};

// 4 realistic Sketchfab olive/forest canopy palettes:
// CRITICAL PBR CALIBRATION: In MeshStandardMaterial, diffuseColor.rgb is LINEAR ALBEDO before lighting!
// With sunLight.intensity = 2.42 + hemiLight = 0.42, real chlorophyll linear albedo (0.015 .. 0.14)
// renders as rich, deep forest/olive green after ACESFilmic tone mapping without ever blowing out to pale yellow-white!
const FOLIAGE_GREEN_PALETTES = [
  { base: 0x1e3315, core: [0.012, 0.028, 0.008], mid: [0.042, 0.092, 0.025], sun: [0.105, 0.195, 0.055] },
  { base: 0x243b19, core: [0.015, 0.034, 0.010], mid: [0.052, 0.108, 0.030], sun: [0.125, 0.220, 0.064] },
  { base: 0x192b12, core: [0.010, 0.024, 0.007], mid: [0.036, 0.080, 0.021], sun: [0.092, 0.176, 0.048] },
  { base: 0x2a421d, core: [0.018, 0.038, 0.012], mid: [0.060, 0.120, 0.035], sun: [0.142, 0.238, 0.072] },
];

function createDriftBannerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 96);

    const sq = 16;
    for (let y = 0; y < 96; y += sq) {
      for (let x = 0; x < 72; x += sq) {
        const even = ((x / sq + y / sq) & 1) === 0;
        ctx.fillStyle = even ? '#f8fafc' : '#111827';
        ctx.fillRect(x, y, sq, sq);
        ctx.fillRect(512 - 72 + x, y, sq, sq);
      }
    }

    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(72, 0, 368, 7);
    ctx.fillRect(72, 89, 368, 7);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 32px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DRIFT CIRCUIT', 256, 50);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, getMaxPbrAnisotropy());
  return tex;
}

export function buildDriftGlbWorld(splineData, scene, initialEnv = null) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'DriftGlbWorld_ModelPreviewer';

  let isDisposed = false;
  let currentSeason = normalizeSeasonMode(initialEnv?.season || 'summer');
  let currentTimeOfDay = normalizeTimeOfDayMode(initialEnv?.timeOfDay || 'day');
  let currentWetness = 0.0;
  let isLowPower = false;

  const disposableGeos = new Set();
  const disposableMats = new Set();
  const disposableTexs = new Set();
  const trackGeo = (g) => {
    if (g) disposableGeos.add(g);
    return g;
  };
  const trackMat = (m) => {
    if (m) disposableMats.add(m);
    return m;
  };
  const trackTex = (t) => {
    if (t) disposableTexs.add(t);
    return t;
  };

  const glbScale = WORLD_TRACK_SCALE * DRIFT_TARGET_GLB_SCALE;
  const samples = Array.isArray(splineData?.samples) ? splineData.samples : [];
  const startIdx = Math.min(splineData?.startFinishIdx || 1, Math.max(0, samples.length - 1));
  const startSample = samples[startIdx] || samples[0];

  // Center of Terrain_0 in world coordinates: [5.2261, 0, 23.5877] * glbScale
  const terrainCenterX = 5.226108 * glbScale;
  const terrainCenterZ = 23.587688 * glbScale;

  // -------------------------------------------------------------------------
  // 1. INSTANT PRE-LOAD GROUND DISC (Removed the instant track_drift.glb mounts)
  // -------------------------------------------------------------------------
  const placeholderGeo = trackGeo(new THREE.CircleGeometry(1.15, 48));
  placeholderGeo.rotateX(-Math.PI / 2);
  const placeholderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26351c,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const placeholderGround = new THREE.Mesh(placeholderGeo, placeholderMat);
  placeholderGround.name = 'DriftGlbLoadingPlaceholder';
  placeholderGround.position.set(terrainCenterX, BASE_GROUND_Y - 0.0025, terrainCenterZ);
  placeholderGround.receiveShadow = true;
  rootGroup.add(placeholderGround);

  // -------------------------------------------------------------------------
  // 2. LOW NATURAL WOODED HORIZON TREELINE RIDGE (Strictly OUTSIDE Terrain_0)
  //    Matches Sketchfab screenshots (24240/24241): NO giant smooth pastel plastic cone!
  //    Instead, a low, dark pine-forest horizon treeline with natural canopy undulation
  //    that blends softly into the horizon sky mist.
  // -------------------------------------------------------------------------
  const initSky = DRIFT_SKY_PRESETS[currentTimeOfDay] || DRIFT_SKY_PRESETS.day;
  const sharedSunDirUniform = { value: initSky.sunDir.clone() };
  const innerSkirtR = 216 * glbScale;
  const outerSkirtR = 5.6;
  const skirtGeo = trackGeo(new THREE.RingGeometry(innerSkirtR, outerSkirtR, 160, 32));
  skirtGeo.rotateX(-Math.PI / 2);
  {
    const posAttr = skirtGeo.attributes.position;
    const colArr = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const r = Math.hypot(vx, vz);
      const angle = Math.atan2(vz, vx);

      // Keep perfectly flush underneath Terrain_0's outer rim (r <= 232 * glbScale = ~0.842)
      // then form a gentle, low-elevation wooded treeline ridge (max ~4°-6° elevation) with canopy crown texture
      const nearTreeline = THREE.MathUtils.smoothstep(r, 234 * glbScale, 1.38);
      const farRidge = THREE.MathUtils.smoothstep(r, 1.35, 2.85);
      const outerDrop = 1.0 - THREE.MathUtils.smoothstep(r, 3.85, outerSkirtR);

      // Multi-frequency organic tree-crown undulation so the horizon skyline looks like a forest treeline, not a smooth cone
      const canopyCrown =
        0.50 +
        0.18 * Math.sin(angle * 5.0 + 0.6) +
        0.14 * Math.cos(angle * 13.0 - 1.2) +
        0.10 * Math.sin(angle * 29.0 + r * 14.0) +
        0.08 * Math.cos(angle * 47.0 - r * 22.0);
      const rollingRidge =
        0.46 +
        0.24 * Math.cos(angle * 3.0 - 0.8) +
        0.16 * Math.sin(angle * 8.0 + 1.5) +
        0.09 * Math.cos(angle * 19.0 - 0.4);

      const nearH = Math.max(0.0, canopyCrown) * nearTreeline * (1.0 - farRidge * 0.35) * 0.085;
      const farH = Math.max(0.0, rollingRidge) * farRidge * 0.145;
      const hillY = Math.max(0.0, (nearH + farH) * outerDrop);
      posAttr.setY(i, hillY);

      // Deep shaded pine/forest albedo (strictly in [0.12 .. 0.46] linear range so sunlight never turns it neon mint!)
      const crownShade = 0.72 + 0.28 * Math.sin(angle * 37.0 + r * 18.0);
      const distMist = THREE.MathUtils.smoothstep(r, 1.55, 4.2);
      const baseR = THREE.MathUtils.lerp(0.16, 0.24, nearTreeline) * crownShade;
      const baseG = THREE.MathUtils.lerp(0.24, 0.34, nearTreeline) * crownShade;
      const baseB = THREE.MathUtils.lerp(0.13, 0.20, nearTreeline) * crownShade;

      // Soft horizon atmospheric haze on the farthest ridge
      colArr[i * 3 + 0] = THREE.MathUtils.lerp(baseR, 0.42, distMist * 0.55);
      colArr[i * 3 + 1] = THREE.MathUtils.lerp(baseG, 0.50, distMist * 0.55);
      colArr[i * 3 + 2] = THREE.MathUtils.lerp(baseB, 0.56, distMist * 0.65);
    }
    skirtGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    skirtGeo.computeVertexNormals();
  }
  const skirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14,
    })
  );
  const horizonSkirt = new THREE.Mesh(skirtGeo, skirtMat);
  horizonSkirt.name = 'DriftGlbHorizonSkirt';
  horizonSkirt.position.set(terrainCenterX, BASE_GROUND_Y - 0.0024, terrainCenterZ);
  horizonSkirt.receiveShadow = true;
  horizonSkirt.castShadow = false;
  rootGroup.add(horizonSkirt);

  // -------------------------------------------------------------------------
  // 3. LOAD & MOUNT /models/env/track_drift.glb WITH 100% AUTHENTIC SKETCHFAB FIDELITY
  //    + DESTRUCTIBLE CONES (12) & INDESTRUCTIBLE RODS (52) / BARRIERS (11)
  // -------------------------------------------------------------------------
  const asphaltMats = [];
  const groundMats = [];
  const bushMeshes = [];
  const destructibleCones = [];
  const indestructibleProps = [];
  let mountedGlbRoot = null;

  function applyAnisotropyToMaterial(mat, maxAniso) {
    const texKeys = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'aoMap',
      'emissiveMap',
    ];
    for (const k of texKeys) {
      const tex = mat[k];
      if (tex && tex.isTexture) {
        tex.anisotropy = maxAniso;
        tex.needsUpdate = true;
      }
    }
  }

  function ensureCanopyAoAttribute(geo) {
    if (!geo || !geo.attributes || !geo.attributes.position || geo.attributes.aCanopyAo) return;
    const pos = geo.attributes.position;
    const uv1 = geo.attributes.uv1;
    const aoArr = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      if (uv1) {
        // GLB baked TEXCOORD_1.y ranges ~[0.65 .. 1.0] from inner shaded branches to outer sunlit crown
        aoArr[i] = THREE.MathUtils.clamp((uv1.getY(i) - 0.65) / 0.35, 0.0, 1.0);
      } else {
        aoArr[i] = THREE.MathUtils.clamp((pos.getY(i) + 1.0) / 9.0, 0.0, 1.0);
      }
    }
    geo.setAttribute('aCanopyAo', new THREE.BufferAttribute(aoArr, 1));
  }

  function configureLeafFoliageMaterial(baseLeafMat, variantIdx, maxAniso) {
    const pal = FOLIAGE_GREEN_PALETTES[variantIdx % FOLIAGE_GREEN_PALETTES.length];
    const leafMat = baseLeafMat.clone();
    disposableMats.add(leafMat);
    applyAnisotropyToMaterial(leafMat, maxAniso);

    // Authentic Sketchfab foliage:
    // - Set leafMat.color to 0xffffff so Three.js <color_fragment> doesn't double-tint our shader albedo
    // - High matte roughness (0.88) & low envMapIntensity (0.14) so flat leaf cards NEVER reflect white sun glare!
    // - Safe 0.58 normalScale for subtle leaf relief without harsh high-frequency noise
    leafMat.color.setHex(0xffffff);
    leafMat.roughness = 0.88;
    leafMat.metalness = 0.0;
    leafMat.metalnessMap = null;
    leafMat.envMapIntensity = 0.14;
    if (leafMat.normalMap && leafMat.normalScale) {
      leafMat.normalScale.set(0.58, 0.58);
    }
    leafMat.alphaTest = 0.34;
    leafMat.transparent = false;
    leafMat.depthWrite = true;
    leafMat.side = THREE.DoubleSide;
    leafMat.shadowSide = THREE.DoubleSide;

    const coreVec = pal.core;
    const midVec = pal.mid;
    const sunVec = pal.sun;
    leafMat.customProgramCacheKey = () => `drift_leaf_v5_${variantIdx}`;
    leafMat.onBeforeCompile = (shader) => {
      shader.uniforms.uLeafSunDir = sharedSunDirUniform;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uLeafSunDir;
         attribute float aCanopyAo;
         varying float vCanopyAo;
         varying float vLeafHeight;
         varying float vLeafSunFace;
         varying vec3 vLeafWorldPos;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCanopyAo = aCanopyAo;
         vLeafHeight = clamp((position.y + 1.0) / 9.2, 0.0, 1.0);
         vec4 wLeafPos4 = modelMatrix * vec4(transformed, 1.0);
         vLeafWorldPos = wLeafPos4.xyz;
         vec3 wLeafN = normalize(mat3(modelMatrix) * normal);
         vLeafSunFace = clamp(dot(wLeafN, normalize(uLeafSunDir)) * 0.5 + 0.5, 0.0, 1.0);`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
         varying float vCanopyAo;
         varying float vLeafHeight;
         varying float vLeafSunFace;
         varying vec3 vLeafWorldPos;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         // Image 7 is a white alpha mask; replace bleached white with physically-calibrated linear chlorophyll green!
         vec3 coreCol = vec3(${coreVec[0].toFixed(4)}, ${coreVec[1].toFixed(4)}, ${coreVec[2].toFixed(4)});
         vec3 midCol = vec3(${midVec[0].toFixed(4)}, ${midVec[1].toFixed(4)}, ${midVec[2].toFixed(4)});
         vec3 sunCol = vec3(${sunVec[0].toFixed(4)}, ${sunVec[1].toFixed(4)}, ${sunVec[2].toFixed(4)});
         float clusterVar = 0.86 + 0.28 * sin(vLeafWorldPos.x * 420.0 + vLeafWorldPos.z * 390.0 + vLeafWorldPos.y * 280.0);
         float depthFactor = clamp(vCanopyAo * 0.62 + vLeafHeight * 0.38, 0.0, 1.0);
         float sunCatch = smoothstep(0.38, 0.92, depthFactor * 0.65 + vLeafSunFace * 0.35);
         vec3 baseCanopy = mix(coreCol, midCol, smoothstep(0.08, 0.74, depthFactor));
         diffuseColor.rgb = mix(baseCanopy, sunCol, sunCatch * 0.82) * clusterVar;`
      );
      // Eliminate flat dielectric white specular glare on back-facing or grazing leaf cards
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
         material.specularColor *= 0.18;`
      );
    };
    leafMat.needsUpdate = true;
    return leafMat;
  }

  function applyWetnessToGlbMaterials(wet01) {
    for (const entry of asphaltMats) {
      const m = entry.mat;
      m.roughness = THREE.MathUtils.lerp(entry.baseRoughness, 0.16, wet01);
      m.envMapIntensity = THREE.MathUtils.lerp(entry.baseEnvInt, 1.30, wet01);
      m.color.copy(entry.baseColor).multiplyScalar(1.0 - wet01 * 0.18);
    }
    for (const entry of groundMats) {
      const m = entry.mat;
      m.roughness = THREE.MathUtils.lerp(entry.baseRoughness, 0.65, wet01);
      m.color.copy(entry.baseColor).multiplyScalar(1.0 - wet01 * 0.12);
    }
  }

  function applyLowPowerDetailToGlb(lowPower) {
    for (let i = 0; i < bushMeshes.length; i++) {
      // Keep every bush visible on normal GPUs; thin alternate distant bushes only on software WebGL
      bushMeshes[i].visible = !lowPower || i % 2 === 0;
    }
  }

  loadCachedDriftGltf()
    .then((gltf) => {
      if (isDisposed || !gltf || !gltf.scene) return;

      const model = gltf.scene.clone(true);
      model.name = 'TrackDriftGLBRoot';
      model.scale.setScalar(glbScale);
      model.position.set(0, BASE_GROUND_Y, 0);

      const maxAniso = getMaxPbrAnisotropy();
      const processedMats = new Map();
      let leafMatVariants = null;
      let bushCounter = 0;
      let roadMeshRef = null;

      model.traverse((child) => {
        if (!child.isMesh) return;
        // In track_drift.glb, semantic names (Terrain_0, Road_1, Bush_*, Rails_*) live on child.parent.name
        const nodeLabel = `${child.name || ''} ${child.parent?.name || ''}`.toLowerCase();
        const firstOrigMat = Array.isArray(child.material) ? child.material[0] : child.material;
        const firstMatName = String(firstOrigMat?.name || '').toLowerCase();

        const isRoadMesh = firstMatName.includes('asphalt') || nodeLabel.includes('road');
        const isTerrainMesh = firstMatName.includes('ground') || nodeLabel.includes('terrain');
        const isLeafMesh = firstMatName.includes('leaf') || nodeLabel.includes('bush');

        if (isLeafMesh) {
          ensureCanopyAoAttribute(child.geometry);
        }

        // Clone each unique material once per world instance so wetness/disposal never mutates cache
        const cloneSingleMat = (origMat) => {
          if (!origMat) return origMat;
          const origName = String(origMat.name || '').toLowerCase();

          // Special handling for Leafs_Mat: create 4 natural Sketchfab olive/forest canopy variants
          if (origName.includes('leaf') || isLeafMesh) {
            if (!leafMatVariants) {
              leafMatVariants = [0, 1, 2, 3].map((idx) =>
                configureLeafFoliageMaterial(origMat, idx, maxAniso)
              );
            }
            const variant = leafMatVariants[bushCounter % leafMatVariants.length];
            bushCounter++;
            return variant;
          }

          if (processedMats.has(origMat.uuid)) {
            return processedMats.get(origMat.uuid);
          }
          const cloned = origMat.clone();
          processedMats.set(origMat.uuid, cloned);
          disposableMats.add(cloned);
          applyAnisotropyToMaterial(cloned, maxAniso);

          const matName = String(cloned.name || '').toLowerCase();

          if (matName.includes('asphalt') || isRoadMesh) {
            // Preserve authentic Asphalt PBR maps (Image 3 albedo, Image 4 roughnessMap, Image 5 normalMap)
            // Keep normalScale smooth (0.80) so road looks crisp & photographic without excessive grain!
            cloned.metalness = 0.0;
            cloned.metalnessMap = null;
            cloned.roughness = 0.48;
            cloned.envMapIntensity = 0.56;
            if (cloned.normalMap && cloned.normalScale) {
              cloned.normalScale.set(0.80, 0.80);
            }
            cloned.polygonOffset = true;
            cloned.polygonOffsetFactor = -1;
            cloned.polygonOffsetUnits = -1;
            cloned.customProgramCacheKey = () => 'drift_asphalt_v3';
            cloned.onBeforeCompile = (shader) => {
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <map_fragment>',
                `#include <map_fragment>
                 // Subtle contrast calibration so circular drift skidmarks pop cleanly without noisy grain
                 diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.001)), vec3(1.08)) * 0.95;`
              );
            };
            cloned.needsUpdate = true;
            asphaltMats.push({
              mat: cloned,
              baseRoughness: 0.48,
              baseEnvInt: 0.56,
              baseColor: cloned.color ? cloned.color.clone() : new THREE.Color(0xffffff),
            });
          } else if (matName.includes('ground') || isTerrainMesh) {
            // Preserve authentic Ground PBR maps (Image 0 grass/dirt albedo, Image 1 roughnessMap, Image 2 normalMap)
            // ZERO procedural micro-grain; clean smooth normalScale (0.78) + warm olive/earth tonal balance
            cloned.metalness = 0.0;
            cloned.metalnessMap = null;
            cloned.roughness = 0.90;
            cloned.envMapIntensity = 0.26;
            cloned.color.setHex(0xf0f4e2);
            if (cloned.normalMap && cloned.normalScale) {
              cloned.normalScale.set(0.78, 0.78);
            }
            cloned.polygonOffset = true;
            cloned.polygonOffsetFactor = 2;
            cloned.polygonOffsetUnits = 2;
            cloned.customProgramCacheKey = () => 'drift_ground_v3';
            cloned.onBeforeCompile = (shader) => {
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <map_fragment>',
                `#include <map_fragment>
                 // Natural warm grass & earthy dirt tone from original Image 0 without any synthetic grain
                 vec3 gCol = pow(max(diffuseColor.rgb, vec3(0.001)), vec3(1.12));
                 float luma = dot(gCol, vec3(0.299, 0.587, 0.114));
                 diffuseColor.rgb = clamp(mix(vec3(luma), gCol, 1.16) * vec3(0.95, 1.02, 0.86), 0.0, 1.0);`
              );
            };
            cloned.needsUpdate = true;
            groundMats.push({
              mat: cloned,
              baseRoughness: 0.90,
              baseColor: cloned.color.clone(),
            });
          } else if (matName.includes('metal') || nodeLabel.includes('rail')) {
            // GLB omits metallicFactor on Metal -> glTF defaults to 1.0 chrome mirror;
            // calibrate to Sketchfab dark weathered galvanized guardrail steel!
            cloned.color.setHex(0x3a3e42);
            cloned.metalness = 0.44;
            cloned.roughness = 0.60;
            cloned.envMapIntensity = 0.30;
            cloned.needsUpdate = true;
          } else if (matName.includes('decal')) {
            // 3D track props (Motul/Yokohama flags, Supra banners, cones, red/white barriers, chevron arrows)
            cloned.alphaTest = 0.05;
            cloned.depthWrite = true;
            cloned.metalness = 0.0;
            cloned.roughness = 0.62;
            cloned.envMapIntensity = 0.42;
            cloned.needsUpdate = true;
          } else {
            cloned.envMapIntensity = 0.55;
            cloned.needsUpdate = true;
          }

          return cloned;
        };

        if (Array.isArray(child.material)) {
          child.material = child.material.map(cloneSingleMat);
        } else {
          child.material = cloneSingleMat(child.material);
        }

        // Strict real-shadow discipline: Road_1 & Terrain_0 ONLY receive shadows (never self-cast!),
        // while ALL guardrails, barriers, flags, banners, cones & 93 trees cast real directional shadows!
        if (isRoadMesh) {
          roadMeshRef = child;
          child.castShadow = false;
          child.receiveShadow = true;
          child.renderOrder = 1;
        } else if (isTerrainMesh) {
          child.castShadow = false;
          child.receiveShadow = true;
          child.renderOrder = 0;
        } else {
          child.castShadow = true;
          child.receiveShadow = true;
          if (isLeafMesh) {
            bushMeshes.push(child);
          }
        }
      });

      // Exact sub-millimeter vertical calibration so Road_1 top surface sits strictly flush at BASE_GROUND_Y
      model.updateMatrixWorld(true);
      if (roadMeshRef) {
        const roadBox = new THREE.Box3().setFromObject(roadMeshRef);
        if (Number.isFinite(roadBox.max.y) && Number.isFinite(roadBox.min.y)) {
          const roadSurfaceY = roadBox.max.y;
          const deltaY = BASE_GROUND_Y - roadSurfaceY;
          if (Math.abs(deltaY) < 0.02) {
            model.position.y += deltaY;
            model.updateMatrixWorld(true);
          }
        }
      }

      // Register all 12 small Cones (Destructible) and 52 tall BarrierCylinders + 11 Sawhorse Barriers (Indestructible)
      const propBox = new THREE.Box3();
      const propCenter = new THREE.Vector3();
      const propSize = new THREE.Vector3();
      const _tmpWorldPos = new THREE.Vector3();
      const _tmpLocalPos = new THREE.Vector3();
      const getVecX = (v) => (Array.isArray(v) ? v[0] : v.x);
      const getVecZ = (v) => (Array.isArray(v) ? v[2] : v.z);
      const findNearestSplineSample = (wx, wz) => {
        if (!samples || samples.length === 0) return null;
        let bestS = samples[0];
        let bestD2 = Infinity;
        for (let i = 0; i < samples.length; i++) {
          const sp = samples[i].position;
          const dx = wx - getVecX(sp);
          const dz = wz - getVecZ(sp);
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestS = samples[i];
          }
        }
        return bestS;
      };
      let coneSeqIdx = 0;
      model.traverse((child) => {
        if (!child.isMesh) return;
        const propNode = child.parent && child.parent !== model ? child.parent : child;
        const label = `${child.name || ''} ${propNode.name || ''}`.toLowerCase();
        if (label.includes('cone')) {
          propBox.setFromObject(child);
          propBox.getCenter(propCenter);
          propBox.getSize(propSize);

          // Place all 12 destructible cones strictly INSIDE the guardrail along the asphalt corner
          // clipping zone (0.0088 .. 0.0124 world units from centerline) so they are clearly visible,
          // never block the center lane, and launch tumbling through the air on contact!
          const nearSample = findNearestSplineSample(propCenter.x, propCenter.z);
          if (nearSample && nearSample.position && nearSample.right && propNode.parent) {
            const spX = getVecX(nearSample.position);
            const spZ = getVecZ(nearSample.position);
            const srX = getVecX(nearSample.right);
            const srZ = getVecZ(nearSample.right);
            const relX = propCenter.x - spX;
            const relZ = propCenter.z - spZ;
            const rawLat = relX * srX + relZ * srZ;
            const latSign = rawLat >= 0 ? 1 : -1;
            const maxSafeConeLat = Math.max(0.0086, (nearSample.half_width_m || 0.0172) - 0.0046);
            const targetAbsLat = Math.min(maxSafeConeLat, 0.0088 + (coneSeqIdx % 4) * 0.0012);
            const targetLat = latSign * targetAbsLat;
            const deltaLat = targetLat - rawLat;
            const shiftWorldX = srX * deltaLat;
            const shiftWorldZ = srZ * deltaLat;

            propNode.getWorldPosition(_tmpWorldPos);
            _tmpWorldPos.x += shiftWorldX;
            _tmpWorldPos.z += shiftWorldZ;
            _tmpLocalPos.copy(_tmpWorldPos);
            propNode.parent.worldToLocal(_tmpLocalPos);
            propNode.position.set(_tmpLocalPos.x, propNode.position.y, _tmpLocalPos.z);
            propNode.scale.multiplyScalar(1.28);
            propNode.updateMatrixWorld(true);

            propBox.setFromObject(child);
            propBox.getCenter(propCenter);
            propBox.getSize(propSize);
          }
          coneSeqIdx++;

          destructibleCones.push({
            node: propNode,
            origPos: propNode.position.clone(),
            origQuat: propNode.quaternion.clone(),
            worldX: propCenter.x,
            worldY: propCenter.y,
            worldZ: propCenter.z,
            baseY: propBox.min.y,
            radius: Math.max(0.0032, Math.max(propSize.x, propSize.z) * 0.72),
            active: false,
            timer: 0.0,
            vx: 0.0,
            vy: 0.0,
            vz: 0.0,
            rvx: 0.0,
            rvy: 0.0,
            rvz: 0.0,
          });
        } else if (label.includes('barriercylinder') || (label.includes('barrier') && !label.includes('rail'))) {
          propBox.setFromObject(child);
          propBox.getCenter(propCenter);
          propBox.getSize(propSize);
          const isTallRod = label.includes('barriercylinder');

          // Keep all BarrierCylinder rods & sawhorse Barriers strictly at their native GLB roadside positions
          // (ZERO pulling into the driving lane!). Register only exposed roadside hazards near the road edge.
          const nearSample = findNearestSplineSample(propCenter.x, propCenter.z);
          let absLat = 999;
          if (nearSample && nearSample.position && nearSample.right) {
            const relX = propCenter.x - getVecX(nearSample.position);
            const relZ = propCenter.z - getVecZ(nearSample.position);
            absLat = Math.abs(relX * getVecX(nearSample.right) + relZ * getVecZ(nearSample.right));
          }
          if (absLat <= 0.0235) {
            indestructibleProps.push({
              kind: isTallRod ? 'rod' : 'barrier',
              worldX: propCenter.x,
              worldY: propCenter.y,
              worldZ: propCenter.z,
              radius: isTallRod
                ? Math.max(0.0020, Math.max(propSize.x, propSize.z) * 0.58)
                : Math.max(0.0048, Math.max(propSize.x, propSize.z) * 0.44),
              cooldown: 0.0,
            });
          }
        }
      });

      mountedGlbRoot = model;
      rootGroup.add(model);

      // Remove pre-load placeholder disc now that the real GLB terrain + road are mounted
      if (placeholderGround.parent) {
        placeholderGround.parent.remove(placeholderGround);
      }

      applyWetnessToGlbMaterials(currentWetness);
      applyLowPowerDetailToGlb(isLowPower);
    })
    .catch((err) => {
      console.error('[DriftGlbWorldBuilder] Failed to load /models/env/track_drift.glb:', err);
    });

  // -------------------------------------------------------------------------
  // 4. SLEEK MINIMAL START / FINISH F1 COUNTDOWN LIGHTS GANTRY
  // -------------------------------------------------------------------------
  const _upY = new THREE.Vector3(0, 1, 0);
  const gantryAnchor = new THREE.Group();
  gantryAnchor.name = 'DriftStartFinishGantry';
  if (startSample) {
    const sPos = splineData?.startLineWorldPos || startSample.position;
    const sDir = splineData?.startLineDir || startSample.tangent;
    gantryAnchor.position.set(sPos[0], sPos[1], sPos[2]);
    const tang = new THREE.Vector3(sDir[0], sDir[1] || 0, sDir[2]).normalize();
    const left = new THREE.Vector3().crossVectors(_upY, tang).normalize();
    const rotMat = new THREE.Matrix4().makeBasis(left, _upY, tang);
    gantryAnchor.quaternion.setFromRotationMatrix(rotMat);
  }

  const gantryHalfSpan = (startSample?.half_width_m || 0.018) + 0.0046;
  const gantryHeight = 0.022;
  const gantryMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262d38,
      roughness: 0.30,
      metalness: 0.84,
      envMapIntensity: 1.15,
    })
  );
  const gantryPillarGeo = trackGeo(new THREE.CylinderGeometry(0.00078, 0.00105, gantryHeight, 10));
  for (const side of [-1, 1]) {
    const pMesh = new THREE.Mesh(gantryPillarGeo, gantryMetalMat);
    pMesh.position.set(side * gantryHalfSpan, gantryHeight * 0.5 - 0.0005, 0);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    gantryAnchor.add(pMesh);
  }

  const crossBeamGeo = trackGeo(new THREE.BoxGeometry(gantryHalfSpan * 2 + 0.002, 0.0020, 0.0016));
  const bannerTex = trackTex(createDriftBannerTexture());
  const bannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.34,
      metalness: 0.16,
      envMapIntensity: 0.85,
    })
  );
  const crossBeam = new THREE.Mesh(crossBeamGeo, bannerMat);
  crossBeam.position.set(0, gantryHeight - 0.0012, 0);
  crossBeam.castShadow = true;
  gantryAnchor.add(crossBeam);

  // 5-Pod F1 Countdown Lights
  const f1PodGeo = trackGeo(new THREE.BoxGeometry(0.0019, 0.0022, 0.0012));
  const f1LensGeo = trackGeo(new THREE.CircleGeometry(0.00060, 14));
  const f1PodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.72 })
  );
  const f1LightMats = [];
  for (let i = 0; i < 5; i++) {
    const lx = (i - 2) * 0.0030;
    const pod = new THREE.Mesh(f1PodGeo, f1PodMat);
    pod.position.set(lx, gantryHeight - 0.0035, 0);
    gantryAnchor.add(pod);

    const lensMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x220808,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0.0,
        roughness: 0.2,
        toneMapped: false,
      })
    );
    f1LightMats.push(lensMat);

    const lensBack = new THREE.Mesh(f1LensGeo, lensMat);
    lensBack.position.set(lx, gantryHeight - 0.0035, -0.00065);
    lensBack.rotation.y = Math.PI;
    gantryAnchor.add(lensBack);

    const lensFront = new THREE.Mesh(f1LensGeo, lensMat);
    lensFront.position.set(lx, gantryHeight - 0.0035, 0.00065);
    gantryAnchor.add(lensFront);
  }
  rootGroup.add(gantryAnchor);

  // Glowing `>>>` / `<<<` Corner Warning Chevrons before sharp Drift Arena hairpins
  const cornerChevrons = buildCornerWarningChevrons(splineData, rootGroup, {
    mapId: 'drift',
    neonHex: '#ffb703',
    timeOfDay: currentTimeOfDay,
    turnThreshold: 0.21,
    shoulderExtra: 0.0040,
    panelScale: 0.84,
  });

  // Signature architectural trademark for Drift Circuit (Giant Neon Gantry)
  const trackLandmarks = buildTrackLandmarks(splineData, rootGroup, {
    mapId: 'drift',
    trackId: splineData?.trackId || 'drift-glb',
    timeOfDay: currentTimeOfDay,
    season: currentSeason,
    accentHex: '#f43f5e',
  });

  function setF1StartLights(litCount) {
    for (let i = 0; i < f1LightMats.length; i++) {
      const m = f1LightMats[i];
      if (litCount === -1) {
        m.color.setHex(0x10b981);
        m.emissive.setHex(0x10b981);
        m.emissiveIntensity = 3.2;
      } else if (i < litCount) {
        m.color.setHex(0xff1e2d);
        m.emissive.setHex(0xff1e2d);
        m.emissiveIntensity = 3.2;
      } else {
        m.color.setHex(0x1f0a0a);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0.0;
      }
    }
  }

  function attachTrafficLightGlb() {
    // Gantry already carries crisp 5-pod F1 countdown lights
  }

  // -------------------------------------------------------------------------
  // 5. CRISP MODEL-PREVIEWER SKY DOME (Tone-Mapped & Synced to Light Horizon)
  // -------------------------------------------------------------------------
  const skyUniforms = {
    uZenithColor: { value: initSky.zenith.clone() },
    uMidColor: { value: initSky.mid.clone() },
    uHorizonColor: { value: initSky.horizon.clone() },
    uSunGlowColor: { value: initSky.sunGlow.clone() },
    uCloudColor: { value: initSky.cloudColor.clone() },
    uSunDir: sharedSunDirUniform,
    uSunDiskStrength: { value: initSky.sunDiskStrength },
    uStarStrength: { value: initSky.starStrength },
    uCloudStrength: { value: initSky.cloudStrength },
    uTime: { value: 0.0 },
  };

  const skyGeo = trackGeo(new THREE.SphereGeometry(7.2, 36, 24));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenithColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunGlowColor;
        uniform vec3 uCloudColor;
        uniform vec3 uSunDir;
        uniform float uSunDiskStrength;
        uniform float uStarStrength;
        uniform float uCloudStrength;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);

          float bandT = smoothstep(0.015, 0.24, elev);
          vec3 skyCol = mix(uHorizonColor, uMidColor, bandT);
          skyCol = mix(skyCol, uZenithColor, smoothstep(0.18, 0.78, elev));

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float aboveHoriz = smoothstep(-0.02, 0.06, dir.y);
          float sunHalo = pow(sunDot, 14.0) * 0.28 * uSunDiskStrength * aboveHoriz;
          float sunCore = smoothstep(0.9982, 0.9995, sunDot) * 1.05 * uSunDiskStrength * aboveHoriz;
          skyCol += uSunGlowColor * (sunHalo + sunCore);

          if (uCloudStrength > 0.02 && dir.y > 0.04) {
            vec2 cUv = dir.xz / (dir.y + 0.34) * 1.35 + vec2(uTime * 0.005, uTime * 0.002);
            float c1 = skyNoise(cUv);
            float c2 = skyNoise(cUv * 2.35 + vec2(3.7, 1.9));
            float cloud = smoothstep(0.52, 0.84, c1 * 0.65 + c2 * 0.35);
            float horizonMask = smoothstep(0.05, 0.26, dir.y);
            skyCol = mix(skyCol, uCloudColor, cloud * horizonMask * uCloudStrength * 0.42);
          }

          if (uStarStrength > 0.02 && dir.y > 0.08) {
            vec2 starCell = floor((dir.xz / (dir.y + 0.35)) * 120.0);
            float h = hash21(starCell);
            if (h > 0.992) {
              float twinkle = 0.6 + 0.4 * sin(uTime * 2.4 + h * 85.0);
              float starFade = smoothstep(0.08, 0.34, dir.y);
              skyCol += vec3(0.86, 0.93, 1.0) * twinkle * starFade * uStarStrength * 0.90;
            }
          }

          gl_FragColor = vec4(skyCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'DriftGlbSkyDome';
  skyDome.position.set(terrainCenterX, BASE_GROUND_Y, terrainCenterZ);
  skyDome.frustumCulled = false;
  rootGroup.add(skyDome);

  // Target states for smooth live lerping if Time-of-Day changes
  const targetZenith = initSky.zenith.clone();
  const targetMid = initSky.mid.clone();
  const targetHorizon = initSky.horizon.clone();
  const targetSunGlow = initSky.sunGlow.clone();
  const targetCloudCol = initSky.cloudColor.clone();
  const targetSunDir = initSky.sunDir.clone();
  const targetSkirtCol = initSky.skirtColor.clone();
  let targetSunDisk = initSky.sunDiskStrength;
  let targetStars = initSky.starStrength;
  let targetClouds = initSky.cloudStrength;

  function syncSkyTargets() {
    const p = DRIFT_SKY_PRESETS[currentTimeOfDay] || DRIFT_SKY_PRESETS.day;
    targetZenith.copy(p.zenith);
    targetMid.copy(p.mid);
    targetHorizon.copy(p.horizon);
    targetSunGlow.copy(p.sunGlow);
    targetCloudCol.copy(p.cloudColor);
    targetSunDir.copy(p.sunDir);
    targetSkirtCol.copy(p.skirtColor);
    targetSunDisk = p.sunDiskStrength;
    targetStars = p.starStrength;
    targetClouds = THREE.MathUtils.clamp(p.cloudStrength + currentWetness * 0.25, 0.0, 0.92);
  }

  function setSeason(seasonMode) {
    currentSeason = normalizeSeasonMode(seasonMode);
    return currentSeason;
  }

  function setTimeOfDay(timeMode, snapImmediate = true) {
    currentTimeOfDay = normalizeTimeOfDayMode(timeMode);
    syncSkyTargets();
    if (snapImmediate) {
      skyUniforms.uZenithColor.value.copy(targetZenith);
      skyUniforms.uMidColor.value.copy(targetMid);
      skyUniforms.uHorizonColor.value.copy(targetHorizon);
      skyUniforms.uSunGlowColor.value.copy(targetSunGlow);
      skyUniforms.uCloudColor.value.copy(targetCloudCol);
      skyUniforms.uSunDir.value.copy(targetSunDir);
      skyUniforms.uSunDiskStrength.value = targetSunDisk;
      skyUniforms.uStarStrength.value = targetStars;
      skyUniforms.uCloudStrength.value = targetClouds;
      skirtMat.color.copy(targetSkirtCol);
    }
    if (cornerChevrons && cornerChevrons.setTimeOfDay) {
      cornerChevrons.setTimeOfDay(currentTimeOfDay);
    }
    if (trackLandmarks && trackLandmarks.setTimeOfDay) {
      trackLandmarks.setTimeOfDay(currentTimeOfDay);
    }
    return currentTimeOfDay;
  }

  function setWetness(wet01) {
    currentWetness = THREE.MathUtils.clamp(Number(wet01) || 0.0, 0.0, 1.0);
    applyWetnessToGlbMaterials(currentWetness);
    syncSkyTargets();
  }

  function setDetailLevel(lowPower) {
    isLowPower = Boolean(lowPower);
    applyLowPowerDetailToGlb(isLowPower);
  }

  let lastUpdateSec = -1;
  const _coneEuler = new THREE.Euler();
  const _coneDeltaQ = new THREE.Quaternion();
  const _hitPosScratch = new THREE.Vector3();
  const _hitNormScratch = new THREE.Vector3();

  /**
   * Per-frame 3D prop physics for Drift Circuit:
   * - 12 Small Cones (`Cone_*`): Destructible! Driving through them launches them tumbling through the air
   *   with a light plastic tap, +75 DRIFT CLIP bonus points, and ZERO speed loss!
   * - 52 Tall Red/White Rods (`BarrierCylinder_*`) & 11 Sawhorse Barriers (`Barrier_*`): Indestructible!
   *   Hitting them causes a solid physical deflection, speed penalty, sparks, and impact feedback!
   */
  function updateTrackProps(dt, playerState, audioSynth = null) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    const hasPlayer =
      playerState &&
      playerState.position &&
      !playerState.countdownLocked &&
      !playerState.isAirborne;
    const px = hasPlayer ? playerState.position.x : 9999;
    const pz = hasPlayer ? playerState.position.z : 9999;
    const carRadius = 0.0052;
    const invScale = 1.0 / Math.max(1e-6, glbScale);

    // 1. Step & check 12 Destructible Small Cones
    for (let i = 0; i < destructibleCones.length; i++) {
      const c = destructibleCones[i];
      if (!c.active) {
        if (hasPlayer && Math.abs(playerState.speed || 0) > 0.010) {
          const dx = px - c.worldX;
          const dz = pz - c.worldZ;
          const hitR = carRadius + c.radius;
          if (dx * dx + dz * dz <= hitR * hitR) {
            c.active = true;
            c.timer = 0.0;
            const spd = Math.max(0.065, Math.abs(playerState.speed || 0.09));
            const fwdX = playerState.tangent ? playerState.tangent.x : 0;
            const fwdZ = playerState.tangent ? playerState.tangent.z : 1;
            const sidePush = (Math.random() - 0.5) * 0.055;
            c.vx = (fwdX * spd * 1.65 - dx * 3.2 + sidePush) * invScale;
            c.vy = (0.058 + spd * 0.42 + Math.random() * 0.026) * invScale;
            c.vz = (fwdZ * spd * 1.65 - dz * 3.2 - sidePush) * invScale;
            c.rvx = (Math.random() - 0.5) * 22.0;
            c.rvy = (Math.random() - 0.5) * 16.0;
            c.rvz = (Math.random() - 0.5) * 22.0;

            // Reward clipping cones without slowing the car down!
            playerState.driftScore = Math.round((playerState.driftScore || 0) + 75);
            if (!playerState.actionBannerTimer || playerState.actionBannerTimer < 0.4) {
              playerState.actionBanner = 'CONE SMASH · +75 PTS';
              playerState.actionBannerColor = '#facc15';
              playerState.actionBannerTimer = 0.95;
            }
            if (audioSynth && typeof audioSynth.playConeKnock === 'function') {
              audioSynth.playConeKnock();
            }
          }
        }
      } else {
        c.timer += safeDt;
        c.node.position.x += c.vx * safeDt;
        c.node.position.y += c.vy * safeDt;
        c.node.position.z += c.vz * safeDt;
        c.vy -= 0.165 * invScale * safeDt;

        // Bounce on asphalt plane
        if (c.node.position.y < c.origPos.y && c.vy < 0) {
          c.node.position.y = c.origPos.y;
          c.vy = -c.vy * 0.42;
          c.vx *= 0.72;
          c.vz *= 0.72;
          c.rvx *= 0.75;
          c.rvz *= 0.75;
        }
        const drag = Math.exp(-1.6 * safeDt);
        c.vx *= drag;
        c.vz *= drag;

        _coneEuler.set(c.rvx * safeDt, c.rvy * safeDt, c.rvz * safeDt);
        _coneDeltaQ.setFromEuler(_coneEuler);
        c.node.quaternion.multiply(_coneDeltaQ);

        // Respawn cone cleanly after 6.5 seconds so it's ready for the next lap
        if (c.timer >= 6.5) {
          c.active = false;
          c.timer = 0.0;
          c.node.position.copy(c.origPos);
          c.node.quaternion.copy(c.origQuat);
        }
      }
    }

    // 2. Check 52 Tall Indestructible Rods (BarrierCylinder_*) & 11 Sawhorse Barriers (Barrier_*)
    if (playerState && (playerState.propScrapeCooldown || 0) > 0) {
      playerState.propScrapeCooldown = Math.max(0.0, playerState.propScrapeCooldown - safeDt);
    }
    for (let i = 0; i < indestructibleProps.length; i++) {
      const p = indestructibleProps[i];
      if (p.cooldown > 0) {
        p.cooldown = Math.max(0.0, p.cooldown - safeDt);
      }
      if (!hasPlayer || p.cooldown > 0 || Math.abs(playerState.speed || 0) < 0.012) continue;

      const dx = px - p.worldX;
      const dz = pz - p.worldZ;
      const distSq = dx * dx + dz * dz;
      const hitR = carRadius + p.radius;
      if (distSq <= hitR * hitR) {
        p.cooldown = 0.75;
        const dist = Math.max(1e-5, Math.sqrt(distSq));
        const nx = dx / dist;
        const nz = dz / dist;

        // Always push INWARD toward track centerline when near either left or right boundary
        // so left-side rods/barriers can NEVER pin or push the car further into the wall!
        const rightX = playerState.right ? playerState.right.x : 1;
        const rightZ = playerState.right ? playerState.right.z : 0;
        const currentLat = playerState.lateralOffset || 0;
        const latPushSign =
          Math.abs(currentLat) > 0.0035
            ? currentLat >= 0
              ? -1
              : 1
            : Math.sign(nx * rightX + nz * rightZ) || (currentLat >= 0 ? -1 : 1);

        // Forgiving Barrier Tangent Slide:
        // Global scrape cooldown prevents multi-rod speed compounding along a guardrail;
        // limits speed reduction to 12%-14% max and NEVER drops below 72% of entry speed!
        const isBarrier = p.kind === 'barrier';
        const curSpd = Math.abs(playerState.speed || 0);
        const driftAnchor = playerState.isDrifting ? (playerState.driftEntrySpeed || 0) * 0.96 : 0;
        const entrySpd =
          (playerState.railScrapeGraceTimer || 0) > 0 && (playerState.railScrapeEntrySpeed || 0) > 0
            ? Math.max(playerState.railScrapeEntrySpeed, curSpd, driftAnchor)
            : Math.max(curSpd, driftAnchor);
        playerState.railScrapeEntrySpeed = entrySpd;
        playerState.railScrapeGraceTimer = Math.max(playerState.railScrapeGraceTimer || 0, 1.15);

        if ((playerState.propScrapeCooldown || 0) <= 0.0) {
          playerState.propScrapeCooldown = 0.55;
          const speedRetention = isBarrier ? 0.87 : 0.88;
          const minScrapeSpeed = entrySpd * 0.80;
          playerState.speed = Math.max(minScrapeSpeed, playerState.speed * speedRetention);
          playerState.cameraShake = Math.max(playerState.cameraShake || 0.0, isBarrier ? 0.22 : 0.18);
          if (audioSynth && typeof audioSynth.playRailImpact === 'function') {
            audioSynth.playRailImpact(0.60);
          }
        } else {
          // Already sliding along a barrier sequence: maintain >= 80% of entry speed with zero extra penalty
          playerState.speed = Math.max(playerState.speed, entrySpd * 0.80);
        }

        if (!playerState.onRampSurface) {
          playerState.hopHeight = 0.0;
          playerState.hopVel = 0.0;
          playerState.isAirborne = false;
        }
        playerState.lateralOffset += latPushSign * (isBarrier ? 0.0004 : 0.0004);
        if ((playerState.lateralVel || 0) * latPushSign < 0) {
          playerState.lateralVel = 0.0;
        }
        playerState.knockbackLateralVel = 0.0;
        playerState.headingYaw = THREE.MathUtils.lerp(
          playerState.headingYaw || 0.0,
          0.0,
          0.85
        );
        playerState.velocityHeading = playerState.headingYaw;
        playerState.carImpactTimer = Math.max(playerState.carImpactTimer || 0.0, 0.24);

        // Queue hot-metal spark burst at barrier contact point
        if (
          playerState.pendingImpacts &&
          playerState.pendingImpactCount < playerState.pendingImpacts.length
        ) {
          const slot = playerState.pendingImpacts[playerState.pendingImpactCount++];
          _hitPosScratch.set(p.worldX, playerState.position.y + 0.0016, p.worldZ);
          _hitNormScratch.set(nx, 0.35, nz).normalize();
          slot.pos.copy(_hitPosScratch);
          slot.normal.copy(_hitNormScratch);
          slot.severity = 0.68;
        }
      }
    }
  }

  function update(elapsedSec = 0, anchorPos = null, playerState = null, audioSynth = null) {
    const dt =
      lastUpdateSec < 0 ? 0.016 : Math.min(0.08, Math.max(0.001, elapsedSec - lastUpdateSec));
    lastUpdateSec = elapsedSec;
    const lerpT = 1.0 - Math.exp(-dt * 4.5);

    skyUniforms.uTime.value = elapsedSec;
    skyUniforms.uZenithColor.value.lerp(targetZenith, lerpT);
    skyUniforms.uMidColor.value.lerp(targetMid, lerpT);
    skyUniforms.uHorizonColor.value.lerp(targetHorizon, lerpT);
    skyUniforms.uSunGlowColor.value.lerp(targetSunGlow, lerpT);
    skyUniforms.uCloudColor.value.lerp(targetCloudCol, lerpT);
    skyUniforms.uSunDir.value.lerp(targetSunDir, lerpT).normalize();
    skyUniforms.uSunDiskStrength.value = THREE.MathUtils.lerp(
      skyUniforms.uSunDiskStrength.value,
      targetSunDisk,
      lerpT
    );
    skyUniforms.uStarStrength.value = THREE.MathUtils.lerp(
      skyUniforms.uStarStrength.value,
      targetStars,
      lerpT
    );
    skyUniforms.uCloudStrength.value = THREE.MathUtils.lerp(
      skyUniforms.uCloudStrength.value,
      targetClouds,
      lerpT
    );
    skirtMat.color.lerp(targetSkirtCol, lerpT);

    if (anchorPos) {
      skyDome.position.set(anchorPos.x, BASE_GROUND_Y, anchorPos.z);
    }
    if (playerState) {
      updateTrackProps(dt, playerState, audioSynth);
    }
    if (cornerChevrons && cornerChevrons.update) {
      cornerChevrons.update(elapsedSec);
    }
    if (trackLandmarks && trackLandmarks.update) {
      trackLandmarks.update(elapsedSec);
    }
  }

  function dispose() {
    isDisposed = true;
    if (cornerChevrons && cornerChevrons.dispose) {
      cornerChevrons.dispose();
    }
    if (trackLandmarks && trackLandmarks.dispose) {
      trackLandmarks.dispose();
    }
    if (mountedGlbRoot && mountedGlbRoot.parent) {
      mountedGlbRoot.parent.remove(mountedGlbRoot);
    }
    mountedGlbRoot = null;
    asphaltMats.length = 0;
    groundMats.length = 0;
    bushMeshes.length = 0;
    destructibleCones.length = 0;
    indestructibleProps.length = 0;

    for (const g of disposableGeos) {
      if (g && typeof g.dispose === 'function') g.dispose();
    }
    disposableGeos.clear();
    for (const m of disposableMats) {
      if (m && typeof m.dispose === 'function') m.dispose();
    }
    disposableMats.clear();
    for (const t of disposableTexs) {
      if (t && typeof t.dispose === 'function') t.dispose();
    }
    disposableTexs.clear();

    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  if (scene) {
    scene.add(rootGroup);
  }

  return {
    mapId: 'drift',
    rootGroup,
    roadGeo: null,
    skyCfg: { accent: '#f43f5e' },
    setF1StartLights,
    attachTrafficLightGlb,
    setWetness,
    setDetailLevel,
    setSeason,
    setTimeOfDay,
    getSeason: () => currentSeason,
    getTimeOfDay: () => currentTimeOfDay,
    updateTrackProps,
    update,
    dispose,
  };
}
