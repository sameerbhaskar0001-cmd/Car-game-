import * as THREE from 'three';
import { WORLD_UNITS_PER_METER, BASE_GROUND_Y } from './WorldTrackRegistry.js';
import {
  loadNormalizedCityBuildingsPack,
  loadNormalizedPineTreePack,
  loadNormalizedSnowPinePack,
  loadNormalizedRoadTunnelPack,
  loadNormalizedBridgeRoadPack,
  loadNormalizedCaliforniaHighwayPack,
  preloadHighwayEnvironmentPacks,
} from './HighwayEnvGlbLoader.js';

/**
 * STAGE 2A + 2B (Hardened): Dedicated Straight 4-Lane Looping Highway World Builder
 *
 * Features:
 * - High-craft straight 4-lane highway architecture (18.0m road width, halfWidth = 9.0m = 0.03049 WU)
 *   with weathered multi-lane asphalt albedo + specular roughness & bump maps, solid yellow/white
 *   markings, cat's-eye road studs, recessed rumble strips, segmented concrete raised sidewalks/curbs,
 *   chamfered New Jersey center medians, and corrugated metallic W-beam guardrails with steel posts
 *   & reflective roadside delineators.
 * - Seamless infinite loop via recycled 120m track chunks + `frustumCulled = false` wrapped
 *   `InstancedMesh` batches (`det === +1.0`, zero floating-point drift, zero frustum culling drops).
 * - All 6 normalized `.glb` environment packs wired prominently across the 6 Straight Highways:
 *   1. `city_buildings.glb` (`hw-city`)
 *   2. `pine_tree.glb` (`hw-pine`, `hw-canyon`)
 *   3. `snow_pine.glb` (`hw-snow`)
 *   4. `road_tunnel.glb` (`hw-city`, `hw-pine`, `hw-snow`) with illuminated ceiling light strips
 *   5. `bridge_road.glb` (`hw-canyon`, `hw-coastal`, `hw-desert`, `hw-snow`) aligned flush at y = 0
 *   6. `california_highway.glb` (`hw-city`, `hw-desert`, `hw-coastal`) gantries & commercial blocks
 */

export const STRAIGHT_HIGHWAY_BIOMES = {
  'hw-city': {
    id: 'hw-city',
    name: 'CITY EXPRESS · 4-LANE',
    shortLabel: 'CITY',
    regionLabel: 'METROPOLITAN CORRIDOR',
    mapId: 'city',
    defaultSeason: 'summer',
    defaultTod: 'night',
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    asphaltColor: 0x3b4350,
    asphaltRoughness: 0.34,
    asphaltMetalness: 0.24,
    shoulderColor: 0x4b5563,
    groundColorA: 0x1c232e,
    groundColorB: 0x26303e,
    hasCenterJerseyBarrier: true,
    hasStreetlights: true,
    hasSignGantries: true,
    hasTrussBridges: false,
    hasUtilityPoles: false,
    hasWindTurbines: false,
    hasCoastalWater: false,
  },
  'hw-canyon': {
    id: 'hw-canyon',
    name: 'RED CANYON BRIDGE · 4-LANE',
    shortLabel: 'CANYON',
    regionLabel: 'TERRACOTTA GORGE',
    mapId: 'desert',
    defaultSeason: 'autumn',
    defaultTod: 'sunset',
    accentHex: '#ea580c',
    secondaryHex: '#f59e0b',
    asphaltColor: 0x434852,
    asphaltRoughness: 0.40,
    asphaltMetalness: 0.18,
    shoulderColor: 0x8c583a,
    groundColorA: 0xb4532a,
    groundColorB: 0x8f391b,
    hasCenterJerseyBarrier: false,
    hasStreetlights: true,
    hasSignGantries: true,
    hasTrussBridges: true,
    hasUtilityPoles: false,
    hasWindTurbines: false,
    hasCoastalWater: false,
  },
  'hw-pine': {
    id: 'hw-pine',
    name: 'ALPINE PINE VALLEY · 4-LANE',
    shortLabel: 'PINE',
    regionLabel: 'EVERGREEN TIMBERLINE',
    mapId: 'forest',
    defaultSeason: 'spring',
    defaultTod: 'dawn',
    accentHex: '#10b981',
    secondaryHex: '#34d399',
    asphaltColor: 0x3f4650,
    asphaltRoughness: 0.38,
    asphaltMetalness: 0.18,
    shoulderColor: 0x526050,
    groundColorA: 0x2a5433,
    groundColorB: 0x1c3d23,
    hasCenterJerseyBarrier: false,
    hasStreetlights: true,
    hasSignGantries: true,
    hasTrussBridges: false,
    hasUtilityPoles: true,
    hasWindTurbines: false,
    hasCoastalWater: false,
  },
  'hw-snow': {
    id: 'hw-snow',
    name: 'ARCTIC SNOW HIGHWAY · 4-LANE',
    shortLabel: 'SNOW',
    regionLabel: 'GLACIER EXPRESSWAY',
    mapId: 'canyon',
    defaultSeason: 'winter',
    defaultTod: 'day',
    accentHex: '#38bdf8',
    secondaryHex: '#e2e8f0',
    asphaltColor: 0x4f5a6b,
    asphaltRoughness: 0.27,
    asphaltMetalness: 0.28,
    shoulderColor: 0xdbeafe,
    groundColorA: 0xeff6ff,
    groundColorB: 0xcbd5e1,
    hasCenterJerseyBarrier: false,
    hasStreetlights: true,
    hasSignGantries: true,
    hasTrussBridges: false,
    hasUtilityPoles: true,
    hasWindTurbines: false,
    hasCoastalWater: false,
  },
  'hw-desert': {
    id: 'hw-desert',
    name: 'MOJAVE WINDMILL RUN · 4-LANE',
    shortLabel: 'DESERT',
    regionLabel: 'SOLAR WIND FLATS',
    mapId: 'desert',
    defaultSeason: 'summer',
    defaultTod: 'day',
    accentHex: '#f59e0b',
    secondaryHex: '#fbbf24',
    asphaltColor: 0x464a52,
    asphaltRoughness: 0.42,
    asphaltMetalness: 0.16,
    shoulderColor: 0xc29b61,
    groundColorA: 0xd9a05b,
    groundColorB: 0xb87d3b,
    hasCenterJerseyBarrier: false,
    hasStreetlights: false,
    hasSignGantries: true,
    hasTrussBridges: false,
    hasUtilityPoles: true,
    hasWindTurbines: true,
    hasCoastalWater: false,
  },
  'hw-coastal': {
    id: 'hw-coastal',
    name: 'COASTAL BAY CAUSEWAY · 4-LANE',
    shortLabel: 'COASTAL',
    regionLabel: 'OCEAN BAY CROSSING',
    mapId: 'coast',
    defaultSeason: 'summer',
    defaultTod: 'day',
    accentHex: '#0ea5e9',
    secondaryHex: '#22c55e',
    asphaltColor: 0x404854,
    asphaltRoughness: 0.34,
    asphaltMetalness: 0.22,
    shoulderColor: 0x94a3b8,
    groundColorA: 0x0369a1,
    groundColorB: 0x0284c7,
    hasCenterJerseyBarrier: true,
    hasStreetlights: true,
    hasSignGantries: true,
    hasTrussBridges: true,
    hasUtilityPoles: false,
    hasWindTurbines: false,
    hasCoastalWater: true,
  },
};

export const STRAIGHT_HIGHWAY_ID_LIST = Object.keys(STRAIGHT_HIGHWAY_BIOMES);

export function isStraightHighwayId(trackId) {
  return Boolean(trackId && STRAIGHT_HIGHWAY_BIOMES[String(trackId)]);
}

// Sky and fog palette presets matching our 4 upgraded times of day
const HIGHWAY_TOD_PALETTES = {
  dawn: {
    zenith: 0x3b4d7a,
    mid: 0xc97b84,
    horizon: 0xf7c59f,
    sunGlow: 0xffdfba,
    cloudCol: 0xffe4d6,
    fogColor: 0xe8b89a,
    fogDensity: 0.62,
    sunDir: [0.36, 0.20, -0.91],
    lightsActive: true,
    lampIntensity: 1.05,
  },
  day: {
    zenith: 0x0b4f9c,
    mid: 0x3898ec,
    horizon: 0xbbe1fa,
    sunGlow: 0xfffbeb,
    cloudCol: 0xffffff,
    fogColor: 0xa8d5f7,
    fogDensity: 0.36,
    sunDir: [0.28, 0.76, -0.58],
    lightsActive: false,
    lampIntensity: 0.0,
  },
  sunset: {
    zenith: 0x1e1b4b,
    mid: 0xb9382c,
    horizon: 0xfdba74,
    sunGlow: 0xffedd5,
    cloudCol: 0xfed7aa,
    fogColor: 0xe77c4b,
    fogDensity: 0.46,
    sunDir: [-0.32, 0.19, -0.93],
    lightsActive: true,
    lampIntensity: 1.15,
  },
  night: {
    zenith: 0x020617,
    mid: 0x0b1736,
    horizon: 0x172a54,
    sunGlow: 0x7dd3fc,
    cloudCol: 0x1e293b,
    fogColor: 0x091326,
    fogDensity: 0.48,
    sunDir: [0.22, 0.65, -0.73],
    lightsActive: true,
    lampIntensity: 1.65,
  },
};

/**
 * Generates paired weathered 4-lane highway PBR maps:
 *  - `albedoMap` (SRGBColorSpace): dark aggregate asphalt, longitudinal tar joints,
 *    tire-wear channels, bold white shoulder lines, recessed amber rumble strips,
 *    double-yellow centerlines, white dashed lane dividers, and reflective cat's-eye studs.
 *  - `roughnessMap` (Linear): glossy tire-wear specular sheen vs matte aggregate shoulders.
 *  - `bumpMap` (Linear): tactile asphalt aggregate & road marking relief.
 */
function createFourLaneHighwayAsphaltMaps(biome) {
  const size = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const isSnow = biome.id === 'hw-snow';
  const isDesert = biome.id === 'hw-desert' || biome.id === 'hw-canyon';

  // 1. Base rich weathered asphalt tone & baseline roughness
  ctx.fillStyle = isSnow ? '#444f60' : isDesert ? '#383d46' : '#313844';
  ctx.fillRect(0, 0, size, size);

  rCtx.fillStyle = isSnow ? '#565656' : '#8e8e8e';
  rCtx.fillRect(0, 0, size, size);

  // Subtle dusty/frosted outer shoulder edge weathering
  const edgeTint = isSnow
    ? 'rgba(226, 238, 252, 0.32)'
    : isDesert
      ? 'rgba(194, 146, 98, 0.24)'
      : 'rgba(148, 163, 184, 0.14)';
  const leftEdgeGrad = ctx.createLinearGradient(0, 0, 90, 0);
  leftEdgeGrad.addColorStop(0, edgeTint);
  leftEdgeGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftEdgeGrad;
  ctx.fillRect(0, 0, 90, size);

  const rightEdgeGrad = ctx.createLinearGradient(size, 0, size - 90, 0);
  rightEdgeGrad.addColorStop(0, edgeTint);
  rightEdgeGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightEdgeGrad;
  ctx.fillRect(size - 90, 0, 90, size);

  // 2. Realistic twin wheel-track tire wear + sunlit specular polish in each of the 4 lanes
  const laneCentersU = [0.16, 0.38, 0.62, 0.84];
  for (let i = 0; i < laneCentersU.length; i++) {
    const cx = laneCentersU[i] * size;
    const laneGrad = ctx.createLinearGradient(cx - 102, 0, cx + 102, 0);
    laneGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    laneGrad.addColorStop(0.24, 'rgba(14,18,26,0.28)');
    laneGrad.addColorStop(0.36, 'rgba(10,14,20,0.34)');
    laneGrad.addColorStop(0.50, 'rgba(255,255,255,0.06)');
    laneGrad.addColorStop(0.64, 'rgba(10,14,20,0.34)');
    laneGrad.addColorStop(0.76, 'rgba(14,18,26,0.28)');
    laneGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = laneGrad;
    ctx.fillRect(cx - 102, 0, 204, size);

    // Smoother polished tire tracks in roughnessMap (darker = glossier specular sun/headlight sheen!)
    const roughGrad = rCtx.createLinearGradient(cx - 96, 0, cx + 96, 0);
    roughGrad.addColorStop(0.0, 'rgba(155,155,155,0.0)');
    roughGrad.addColorStop(0.30, 'rgba(42,42,42,0.75)');
    roughGrad.addColorStop(0.50, 'rgba(120,120,120,0.20)');
    roughGrad.addColorStop(0.70, 'rgba(42,42,42,0.75)');
    roughGrad.addColorStop(1.0, 'rgba(155,155,155,0.0)');
    rCtx.fillStyle = roughGrad;
    rCtx.fillRect(cx - 96, 0, 192, size);
  }

  // 3. Multi-scale weathered stone aggregate & subtle paving seams
  let seed = 4099;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 12000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = rand() > 0.72 ? 3 : 2;
    const h = rand() > 0.6 ? 4 : 2;
    const bright = rand() > 0.48;
    ctx.fillStyle = bright ? 'rgba(226,232,240,0.075)' : 'rgba(8,12,18,0.12)';
    ctx.fillRect(x, y, w, h);

    rCtx.fillStyle = bright ? 'rgba(195,195,195,0.22)' : 'rgba(55,55,55,0.22)';
    rCtx.fillRect(x, y, w, h);
  }

  // Subtle dark tar-seal longitudinal paving seams & transverse expansion cracks
  ctx.fillStyle = 'rgba(12, 16, 22, 0.38)';
  ctx.fillRect(Math.round(0.272 * size) - 1, 0, 3, size);
  ctx.fillRect(Math.round(0.728 * size) - 1, 0, 3, size);
  for (let y = 110; y < size; y += 256) {
    ctx.fillStyle = 'rgba(15, 20, 28, 0.24)';
    ctx.fillRect(46, y, size - 92, 2);
  }

  // 4. Outer solid crisp white shoulder edge lines (U = 0.045 and U = 0.955)
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(42, 0, 15, size);
  ctx.fillRect(size - 57, 0, 15, size);
  rCtx.fillStyle = '#606060';
  rCtx.fillRect(42, 0, 15, size);
  rCtx.fillRect(size - 57, 0, 15, size);

  // Recessed shoulder rumble strips (high-contrast milled grooves + subtle amber strip)
  for (let y = 0; y < size; y += 28) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.fillRect(16, y, 18, 10);
    ctx.fillRect(size - 34, y, 18, 10);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.65)';
    ctx.fillRect(18, y + 10, 14, 6);
    ctx.fillRect(size - 32, y + 10, 14, 6);
  }

  // 5. Center double solid yellow lines (U = 0.50)
  ctx.fillStyle = '#facc15';
  ctx.fillRect(512 - 15, 0, 11, size);
  ctx.fillRect(512 + 4, 0, 11, size);
  // Subtle dark groove between double yellow lines
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fillRect(512 - 4, 0, 8, size);

  // 6. Dashed white lane dividers between Lane 1/2 (U = 0.272) and Lane 3/4 (U = 0.728)
  ctx.fillStyle = '#f8fafc';
  const leftLaneDivX = Math.round(0.272 * size) - 6;
  const rightLaneDivX = Math.round(0.728 * size) - 6;
  for (let y = 24; y < size; y += 128) {
    ctx.fillRect(leftLaneDivX, y, 12, 66);
    ctx.fillRect(rightLaneDivX, y, 12, 66);
  }

  // Luminous reflective cat's-eye road studs along lane dividers & center yellow
  for (let y = 0; y < size; y += 128) {
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(leftLaneDivX + 2, y + 4, 8, 9);
    ctx.fillRect(rightLaneDivX + 2, y + 4, 8, 9);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(512 - 3, y + 56, 6, 8);
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(1, 5);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 5);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 8;

  return { albedoMap, roughnessMap };
}

/**
 * Generates segmented weathered concrete texture for raised sidewalks, curbs & center Jersey medians.
 */
function createConcreteCurbTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#9aa5b4';
  ctx.fillRect(0, 0, 256, 512);

  let seed = 2137;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3200; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 512);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(30,41,59,0.12)';
    ctx.fillRect(x, y, 2, 3);
  }

  // Expansion joint lines every 64px
  ctx.fillStyle = 'rgba(30, 41, 59, 0.52)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(0, y, 256, 3);
  }
  // Subtle sidewalk edge bevel shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.fillRect(0, 0, 14, 512);
  ctx.fillRect(242, 0, 14, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates corrugated galvanized steel texture for W-beam highway guardrails.
 */
function createCorrugatedGuardrailTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // Horizontal W-beam triple-rib metallic shading
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#64748b');
  grad.addColorStop(0.18, '#cbd5e1');
  grad.addColorStop(0.35, '#475569');
  grad.addColorStop(0.50, '#e2e8f0');
  grad.addColorStop(0.65, '#475569');
  grad.addColorStop(0.82, '#cbd5e1');
  grad.addColorStop(1.0, '#334155');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Splice bolt seam lines
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fillRect(126, 0, 3, 128);
  ctx.fillStyle = '#1e293b';
  for (const by of [28, 64, 100]) {
    ctx.fillRect(118, by - 3, 6, 6);
    ctx.fillRect(132, by - 3, 6, 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(22, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a soft feathered radial glow texture for warm streetlight & tunnel asphalt light pools.
 */
function createSoftRadialLightTexture(innerColor, midColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.38, midColor);
  grad.addColorStop(0.75, 'rgba(245, 158, 11, 0.08)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a reflective highway overhead sign board texture (Green or Blue highway signs).
 */
function createHighwayGantrySignTexture(biome) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const isBlueSign = biome.id === 'hw-city' || biome.id === 'hw-snow';
  ctx.fillStyle = isBlueSign ? '#0353a4' : '#046a38';
  ctx.fillRect(0, 0, 512, 128);

  // Crisp white reflective border
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  // Destination text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Orbitron, sans-serif';
  ctx.textAlign = 'center';

  const leftTitle =
    biome.id === 'hw-city'
      ? 'METRO EXPY'
      : biome.id === 'hw-canyon'
        ? 'RED CANYON'
        : biome.id === 'hw-pine'
          ? 'ALPINE PASS'
          : biome.id === 'hw-snow'
            ? 'GLACIER HWY'
            : biome.id === 'hw-desert'
              ? 'MOJAVE RUN'
              : 'BAY CAUSEWAY';

  const rightTitle =
    biome.id === 'hw-city'
      ? 'DOWNTOWN ↑'
      : biome.id === 'hw-canyon'
        ? 'STEEL BRIDGE ↑'
        : biome.id === 'hw-pine'
          ? 'TIMBERLINE ↑'
          : biome.id === 'hw-snow'
            ? 'SUMMIT ↑'
            : biome.id === 'hw-desert'
              ? 'SOLAR FLATS ↑'
              : 'HARBOR BAY ↑';

  ctx.fillText(leftTitle, 145, 62);
  ctx.fillText(rightTitle, 375, 62);

  // Route shield divider
  ctx.fillStyle = '#facc15';
  ctx.fillRect(253, 20, 6, 88);

  ctx.font = 'bold 18px Orbitron, sans-serif';
  ctx.fillStyle = '#bae6fd';
  ctx.fillText('FAST LANE ↓   ↓', 145, 98);
  ctx.fillText('THRU TRAFFIC ↓   ↓', 375, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates illuminated city building facade texture for distant high-rise skyline in 'hw-city'.
 */
function createUrbanSkylineTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 24;
  let seed = 9127;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = rand();
      if (p < 0.32) {
        ctx.fillStyle = '#1e293b';
      } else if (p < 0.68) {
        ctx.fillStyle = '#fde68a';
      } else if (p < 0.88) {
        ctx.fillStyle = '#7dd3fc';
      } else {
        ctx.fillStyle = '#f8fafc';
      }
      ctx.fillRect(c * 32 + 5, r * 21 + 4, 22, 13);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the complete Straight 4-Lane Looping Highway 3D environment.
 */
export function buildStraightHighwayWorld(
  trackId = 'hw-city',
  splineData,
  scene,
  initialEnv = null
) {
  const biomeKey = isStraightHighwayId(trackId) ? trackId : 'hw-city';
  const biome = STRAIGHT_HIGHWAY_BIOMES[biomeKey];
  const safeMapId = biome.mapId;

  // Kick off background preloading of the lightweight GLB environment packs for seamless switches
  preloadHighwayEnvironmentPacks();

  const rootGroup = new THREE.Group();
  rootGroup.name = `StraightHighway_${biomeKey}`;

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

  let currentSeason = initialEnv?.season || biome.defaultSeason;
  let currentTimeOfDay = initialEnv?.timeOfDay || biome.defaultTod;
  let currentWetness = 0.0;
  let isLowPower = false;
  let lastAnchorZ = 0.0;

  const WU = WORLD_UNITS_PER_METER;
  const roadWidthM = 18.0;
  const roadHalfWidthM = 9.0;
  const roadWidthWu = roadWidthM * WU; // ~0.06098 WU
  const roadHalfWidthWu = roadHalfWidthM * WU; // ~0.03049 WU

  // Total recycled corridor span: 10 chunks of 120m = 1200m visible window around player
  const CHUNK_LEN_M = 120.0;
  const CHUNK_LEN_WU = CHUNK_LEN_M * WU; // ~0.40656 WU
  const NUM_CHUNKS = 10;
  const TOTAL_WINDOW_WU = NUM_CHUNKS * CHUNK_LEN_WU;
  const BEHIND_OFFSET_WU = 2.0 * CHUNK_LEN_WU;

  // -------------------------------------------------------------------------
  // 1. ATMOSPHERIC SKY DOME (Follows camera, smooth Dawn/Day/Sunset/Night)
  // -------------------------------------------------------------------------
  const initPal = HIGHWAY_TOD_PALETTES[currentTimeOfDay] || HIGHWAY_TOD_PALETTES.day;
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(initPal.zenith) },
    uMidColor: { value: new THREE.Color(initPal.mid) },
    uHorizonColor: { value: new THREE.Color(initPal.horizon) },
    uSunGlowColor: { value: new THREE.Color(initPal.sunGlow) },
    uCloudColor: { value: new THREE.Color(initPal.cloudCol) },
    uSunDir: { value: new THREE.Vector3(...initPal.sunDir).normalize() },
    uTime: { value: 0.0 },
    uStarStrength: { value: currentTimeOfDay === 'night' ? 1.0 : 0.0 },
    uMistStrength: { value: currentTimeOfDay === 'dawn' ? 0.55 : 0.15 },
  };

  const skyGeo = trackGeo(new THREE.SphereGeometry(2.65, 32, 20));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunGlowColor;
        uniform vec3 uCloudColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uStarStrength;
        uniform float uMistStrength;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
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
          float y = clamp(dir.y, 0.0, 1.0);
          vec3 skyCol = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, y));
          skyCol = mix(skyCol, uZenithColor, smoothstep(0.28, 0.92, y));

          // Sun disk & atmospheric halo
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          skyCol += uSunGlowColor * (pow(sunDot, 12.0) * 0.38 + smoothstep(0.996, 0.9995, sunDot) * 1.18);

          // Soft volumetric cumulus cloud layer
          if (y > 0.03) {
            vec2 uv = dir.xz / (y + 0.16) * 1.45 + vec2(uTime * 0.008, -uTime * 0.005);
            float n = valueNoise(uv * 2.1) * 0.6 + valueNoise(uv * 4.5) * 0.4;
            float cloudMask = smoothstep(0.48, 0.78, n) * smoothstep(0.03, 0.22, y) * (1.0 - smoothstep(0.65, 0.95, y));
            skyCol = mix(skyCol, uCloudColor, cloudMask * 0.65);
          }

          // Crisp stars at Night
          if (uStarStrength > 0.01 && y > 0.12) {
            vec2 starUv = floor(dir.xz / (y + 0.1) * 190.0);
            float sVal = hash21(starUv);
            if (sVal > 0.994) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + sVal * 90.0);
              skyCol += vec3(0.88, 0.94, 1.0) * twinkle * uStarStrength * smoothstep(0.12, 0.35, y);
            }
          }

          // Dawn low-lying morning mist veil near horizon
          float horizonMist = (1.0 - smoothstep(0.0, 0.24, abs(dir.y))) * uMistStrength;
          skyCol = mix(skyCol, uHorizonColor, horizonMist);

          gl_FragColor = vec4(skyCol, 1.0);
        }
      `,
    })
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'StraightHighwaySkyDome';
  skyDome.renderOrder = -10;
  rootGroup.add(skyDome);

  // -------------------------------------------------------------------------
  // 2. HIGH-CRAFT PBR HIGHWAY MATERIALS (Asphalt, Curbs, W-Beam Guardrails)
  // -------------------------------------------------------------------------
  const { albedoMap: asphaltTex, roughnessMap: asphaltRoughTex } =
    createFourLaneHighwayAsphaltMaps(biome);
  trackTex(asphaltTex);
  trackTex(asphaltRoughTex);

  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xffffff),
      map: asphaltTex,
      roughnessMap: asphaltRoughTex,
      bumpMap: asphaltRoughTex,
      bumpScale: 0.00018,
      roughness: biome.asphaltRoughness + 0.22,
      metalness: biome.asphaltMetalness,
      envMapIntensity: biome.id === 'hw-snow' ? 1.35 : 1.05,
    })
  );

  // Master roadGeo reference for RealWorldMapBuilder API compatibility
  const masterRoadGeo = trackGeo(new THREE.PlaneGeometry(roadWidthWu, CHUNK_LEN_WU, 1, 1));
  masterRoadGeo.rotateX(-Math.PI / 2);

  const concreteTex = trackTex(createConcreteCurbTexture());
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xd5dde8),
      map: concreteTex,
      roughness: 0.72,
      metalness: 0.08,
    })
  );

  const guardrailTex = trackTex(createCorrugatedGuardrailTexture());
  const guardrailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xcbd5e1),
      map: guardrailTex,
      roughness: 0.28,
      metalness: 0.84,
      envMapIntensity: 1.25,
    })
  );

  const guardrailPostMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x475569),
      roughness: 0.42,
      metalness: 0.78,
    })
  );

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(biome.groundColorA),
      roughness: biome.id === 'hw-snow' ? 0.45 : 0.86,
      metalness: biome.id === 'hw-snow' ? 0.12 : 0.04,
      vertexColors: true,
    })
  );

  const shoulderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(biome.shoulderColor),
      map: concreteTex,
      roughness: 0.78,
      metalness: 0.08,
    })
  );

  // Coastal water shader material for 'hw-coastal'
  const waterUniforms = {
    uTime: { value: 0.0 },
    uDeepColor: { value: new THREE.Color(0x0369a1) },
    uShallowColor: { value: new THREE.Color(0x0ea5e9) },
    uSunColor: { value: new THREE.Color(0xfffbeb) },
  };
  const coastalWaterMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSunColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          float wave1 = sin(vWorldPos.z * 85.0 + uTime * 2.2) * 0.5 + 0.5;
          float wave2 = cos(vWorldPos.x * 65.0 - uTime * 1.7 + vWorldPos.z * 40.0) * 0.5 + 0.5;
          float shimmer = smoothstep(0.72, 0.98, wave1 * wave2);
          vec3 col = mix(uDeepColor, uShallowColor, wave1 * 0.55);
          col += uSunColor * shimmer * 0.42;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );

  // -------------------------------------------------------------------------
  // 3. BUILD RECYCLED 120M HIGHWAY CHUNKS (Zero Seam, Zero Float Drift)
  // -------------------------------------------------------------------------
  const chunksGroup = new THREE.Group();
  chunksGroup.name = 'RecycledHighwayChunks';
  rootGroup.add(chunksGroup);

  // Shared chunk sub-geometries (all det === +1.0)
  const chunkRoadGeo = masterRoadGeo;
  const shoulderWidthWu = 3.4 * WU;
  const shoulderGeo = trackGeo(new THREE.PlaneGeometry(shoulderWidthWu, CHUNK_LEN_WU, 1, 1));
  shoulderGeo.rotateX(-Math.PI / 2);

  // Raised concrete sidewalks/curbs along both road edges (1.35m wide, 0.30m high)
  const curbWidthWu = 1.35 * WU;
  const curbHeightWu = 0.30 * WU;
  const curbGeo = trackGeo(new THREE.BoxGeometry(curbWidthWu, curbHeightWu, CHUNK_LEN_WU));

  // Corrugated W-beam metallic guardrail (upper rail + lower rub rail)
  const railBeamWidthWu = 0.24 * WU;
  const railBeamHeightWu = 0.42 * WU;
  const railHeightY = BASE_GROUND_Y + 0.72 * WU;
  const railBeamGeo = trackGeo(new THREE.BoxGeometry(railBeamWidthWu, railBeamHeightWu, CHUNK_LEN_WU));
  const railLowerGeo = trackGeo(new THREE.BoxGeometry(0.14 * WU, 0.14 * WU, CHUNK_LEN_WU));

  // Stepped chamfered New Jersey concrete median barrier (base + upper stem)
  const centerBarrierBaseGeo = trackGeo(new THREE.BoxGeometry(0.88 * WU, 0.32 * WU, CHUNK_LEN_WU));
  const centerBarrierTopGeo = trackGeo(new THREE.BoxGeometry(0.42 * WU, 0.62 * WU, CHUNK_LEN_WU));

  // Sculpted side terrain geometry per chunk (left & right flanks outside ±12.4m)
  function createSideTerrainGeometry(sideSign) {
    const flankWidthWu = 185.0 * WU;
    const g = trackGeo(new THREE.PlaneGeometry(flankWidthWu, CHUNK_LEN_WU, 24, 16));
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const colA = new THREE.Color(biome.groundColorA);
    const colB = new THREE.Color(biome.groundColorB);
    const colPeak = new THREE.Color(
      biome.id === 'hw-snow'
        ? 0xffffff
        : biome.id === 'hw-canyon'
          ? 0xd97736
          : biome.id === 'hw-pine'
            ? 0x3b6e4c
            : biome.groundColorB
    );
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const distFromEdgeWu =
        sideSign < 0 ? flankWidthWu * 0.5 - lx : lx + flankWidthWu * 0.5;
      const distNorm = THREE.MathUtils.clamp(distFromEdgeWu / flankWidthWu, 0.0, 1.0);
      const blend = THREE.MathUtils.smoothstep(distNorm, 0.03, 0.35);

      const zAngle = (lz / CHUNK_LEN_WU) * Math.PI * 2.0;
      const hillWave =
        Math.sin(zAngle * 2.0 + distNorm * 9.0) * 0.5 +
        Math.cos(zAngle * 3.0 - distNorm * 14.0) * 0.35 +
        Math.sin(distNorm * 18.0) * 0.25;

      let hM = 0.0;
      if (biome.id === 'hw-canyon') {
        const rawH = Math.max(0.0, 8.0 + hillWave * 11.0) * blend;
        hM = Math.round(rawH * 0.45) / 0.45 + rawH * 0.35;
      } else if (biome.id === 'hw-pine' || biome.id === 'hw-snow') {
        hM = Math.max(0.0, (6.5 + hillWave * 9.5) * blend);
      } else if (biome.id === 'hw-desert') {
        hM = Math.max(0.0, (2.5 + hillWave * 4.2) * blend);
      } else if (biome.id === 'hw-city') {
        hM = 0.15 * blend;
      }

      pos.setY(i, hM * WU);

      const hNorm = THREE.MathUtils.clamp(hM / 18.0, 0.0, 1.0);
      tmp.copy(colA).lerp(colB, distNorm * 0.75).lerp(colPeak, hNorm * 0.65);
      colors[i * 3 + 0] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return { geo: g, flankWidthWu };
  }

  const leftTerrainSpec = !biome.hasCoastalWater ? createSideTerrainGeometry(-1) : null;
  const rightTerrainSpec = !biome.hasCoastalWater ? createSideTerrainGeometry(1) : null;
  const coastalWaterWidthWu = 210.0 * WU;
  const coastalWaterGeo = biome.hasCoastalWater
    ? trackGeo(new THREE.PlaneGeometry(coastalWaterWidthWu, CHUNK_LEN_WU, 1, 1))
    : null;
  if (coastalWaterGeo) {
    coastalWaterGeo.rotateX(-Math.PI / 2);
  }
  const seawallGeo = biome.hasCoastalWater
    ? trackGeo(new THREE.BoxGeometry(1.6 * WU, 2.8 * WU, CHUNK_LEN_WU))
    : null;

  const chunkGroups = [];
  const railOffsetX = roadHalfWidthWu + 1.05 * WU;

  for (let c = 0; c < NUM_CHUNKS; c++) {
    const cg = new THREE.Group();
    cg.name = `HighwayChunk_${c}`;

    // 4-Lane Asphalt Deck
    const roadMesh = new THREE.Mesh(chunkRoadGeo, roadMat);
    roadMesh.position.set(0, BASE_GROUND_Y, 0);
    roadMesh.receiveShadow = true;
    cg.add(roadMesh);

    // Left & Right Paved Shoulders
    const leftShoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
    leftShoulder.position.set(-(roadHalfWidthWu + shoulderWidthWu * 0.5), BASE_GROUND_Y - 0.0001, 0);
    leftShoulder.receiveShadow = true;
    cg.add(leftShoulder);

    const rightShoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
    rightShoulder.position.set(roadHalfWidthWu + shoulderWidthWu * 0.5, BASE_GROUND_Y - 0.0001, 0);
    rightShoulder.receiveShadow = true;
    cg.add(rightShoulder);

    // Raised Segmented Concrete Sidewalks / Curbs
    const curbOffsetX = roadHalfWidthWu + 0.68 * WU;
    const leftCurb = new THREE.Mesh(curbGeo, curbMat);
    leftCurb.position.set(-curbOffsetX, BASE_GROUND_Y + curbHeightWu * 0.45, 0);
    leftCurb.receiveShadow = true;
    cg.add(leftCurb);

    const rightCurb = new THREE.Mesh(curbGeo, curbMat);
    rightCurb.position.set(curbOffsetX, BASE_GROUND_Y + curbHeightWu * 0.45, 0);
    rightCurb.receiveShadow = true;
    cg.add(rightCurb);

    // Metallic Corrugated W-Beam Guardrails (Main Beam + Lower Rub Rail)
    const leftRail = new THREE.Mesh(railBeamGeo, guardrailMat);
    leftRail.position.set(-railOffsetX, railHeightY, 0);
    leftRail.castShadow = true;
    cg.add(leftRail);

    const rightRail = new THREE.Mesh(railBeamGeo, guardrailMat);
    rightRail.position.set(railOffsetX, railHeightY, 0);
    rightRail.castShadow = true;
    cg.add(rightRail);

    const leftLowerRail = new THREE.Mesh(railLowerGeo, guardrailPostMat);
    leftLowerRail.position.set(-(railOffsetX + 0.04 * WU), BASE_GROUND_Y + 0.36 * WU, 0);
    cg.add(leftLowerRail);

    const rightLowerRail = new THREE.Mesh(railLowerGeo, guardrailPostMat);
    rightLowerRail.position.set(railOffsetX + 0.04 * WU, BASE_GROUND_Y + 0.36 * WU, 0);
    cg.add(rightLowerRail);

    // Optional Stepped Concrete New Jersey Center Divider (City Express & Coastal Causeway)
    if (biome.hasCenterJerseyBarrier) {
      const centerBase = new THREE.Mesh(centerBarrierBaseGeo, curbMat);
      centerBase.position.set(0, BASE_GROUND_Y + 0.16 * WU, 0);
      centerBase.receiveShadow = true;
      cg.add(centerBase);

      const centerTop = new THREE.Mesh(centerBarrierTopGeo, curbMat);
      centerTop.position.set(0, BASE_GROUND_Y + 0.56 * WU, 0);
      centerTop.castShadow = true;
      centerTop.receiveShadow = true;
      cg.add(centerTop);
    }

    // Flanking Terrain or Coastal Bay Water
    const flankEdgeStartWu = roadHalfWidthWu + shoulderWidthWu;
    if (biome.hasCoastalWater && coastalWaterGeo && seawallGeo) {
      const leftWall = new THREE.Mesh(seawallGeo, curbMat);
      leftWall.position.set(-flankEdgeStartWu, BASE_GROUND_Y - 0.8 * WU, 0);
      cg.add(leftWall);

      const rightWall = new THREE.Mesh(seawallGeo, curbMat);
      rightWall.position.set(flankEdgeStartWu, BASE_GROUND_Y - 0.8 * WU, 0);
      cg.add(rightWall);

      const leftOcean = new THREE.Mesh(coastalWaterGeo, coastalWaterMat);
      leftOcean.position.set(
        -(flankEdgeStartWu + coastalWaterWidthWu * 0.5),
        BASE_GROUND_Y - 1.55 * WU,
        0
      );
      cg.add(leftOcean);

      const rightOcean = new THREE.Mesh(coastalWaterGeo, coastalWaterMat);
      rightOcean.position.set(
        flankEdgeStartWu + coastalWaterWidthWu * 0.5,
        BASE_GROUND_Y - 1.55 * WU,
        0
      );
      cg.add(rightOcean);
    } else if (leftTerrainSpec && rightTerrainSpec) {
      const leftTerrain = new THREE.Mesh(leftTerrainSpec.geo, terrainMat);
      leftTerrain.position.set(
        -(flankEdgeStartWu + leftTerrainSpec.flankWidthWu * 0.5 - 0.5 * WU),
        BASE_GROUND_Y - 0.0003,
        0
      );
      leftTerrain.receiveShadow = true;
      cg.add(leftTerrain);

      const rightTerrain = new THREE.Mesh(rightTerrainSpec.geo, terrainMat);
      rightTerrain.position.set(
        flankEdgeStartWu + rightTerrainSpec.flankWidthWu * 0.5 - 0.5 * WU,
        BASE_GROUND_Y - 0.0003,
        0
      );
      rightTerrain.receiveShadow = true;
      cg.add(rightTerrain);
    }

    chunksGroup.add(cg);
    chunkGroups.push(cg);
  }

  // -------------------------------------------------------------------------
  // 4. MODULAR INSTANCED ROADSIDE LANDMARKS (Recycled seamlessly along Z)
  // -------------------------------------------------------------------------
  const landmarksGroup = new THREE.Group();
  landmarksGroup.name = 'HighwayInstancedLandmarks';
  landmarksGroup.visible = true; // ALWAYS visible — never hidden in low-power mode!
  rootGroup.add(landmarksGroup);

  const dummy = new THREE.Object3D();
  // Dynamic instances whose Z coordinates wrap within the 1200m active window
  const wrappedInstancedEntries = [];
  // Track emissive materials so Dawn / Day / Sunset / Night transitions update them dynamically
  const reactiveEmissiveMaterials = [];
  let isDisposed = false;

  function wrapZAroundAnchor(baseZ, anchorZ) {
    const rel = baseZ - (anchorZ + BEHIND_OFFSET_WU);
    const wrappedRel =
      (((rel % TOTAL_WINDOW_WU) + TOTAL_WINDOW_WU) % TOTAL_WINDOW_WU) - TOTAL_WINDOW_WU;
    return anchorZ + BEHIND_OFFSET_WU + wrappedRel;
  }

  function registerWrappedInstances(instMesh, placements, defaultCastShadow = false) {
    // CRITICAL FIX: Dynamic wrapped instances move along -Z every frame as the car drives down the
    // 2400m straight highway. Leaving `frustumCulled = true` causes Three.js to cull the entire
    // InstancedMesh against its stale Z=0 bounding sphere!
    instMesh.frustumCulled = false;
    instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instMesh.castShadow = defaultCastShadow && !isLowPower;
    landmarksGroup.add(instMesh);
    wrappedInstancedEntries.push({ instMesh, placements, defaultCastShadow });

    // Immediately populate matrix positions wrapped around current `lastAnchorZ`
    // (critical for async GLBs resolving mid-race!)
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const wz = wrapZAroundAnchor(p.z, lastAnchorZ);
      dummy.position.set(p.x, p.y, wz);
      dummy.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
      dummy.scale.set(p.sx || 1, p.sy || 1, p.sz || 1);
      dummy.updateMatrix();
      instMesh.setMatrixAt(i, dummy.matrix);
    }
    instMesh.instanceMatrix.needsUpdate = true;
  }

  function registerNormalizedGlbAssembly(parts, placements, castShadow = true) {
    if (isDisposed || !parts || parts.length === 0 || !placements || placements.length === 0) {
      return [];
    }
    const createdMeshes = [];
    const pal = HIGHWAY_TOD_PALETTES[currentTimeOfDay] || HIGHWAY_TOD_PALETTES.day;
    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const part = parts[pIdx];
      const mat = part.material;
      if (part.isEmissive && mat) {
        const activeIntensity = part.partTag === 'tunnel_lights' ? 2.1 : 0.95;
        const dayIntensity = part.partTag === 'tunnel_lights' ? 0.95 : 0.12;
        mat.emissiveIntensity = pal.lightsActive ? activeIntensity : dayIntensity;
        reactiveEmissiveMaterials.push({
          mat,
          activeIntensity,
          dayIntensity,
        });
      }
      const inst = new THREE.InstancedMesh(part.geometry, mat, placements.length);
      inst.receiveShadow = true;
      registerWrappedInstances(inst, placements, castShadow);
      createdMeshes.push(inst);
    }
    return createdMeshes;
  }

  // --- 4.0 INSTANCED W-BEAM GUARDRAIL POSTS & REFLECTIVE DELINEATOR TABS ---
  {
    const postSpacingWu = 8.0 * WU;
    const numPostRows = Math.floor(TOTAL_WINDOW_WU / postSpacingWu); // 150 rows = 300 posts in 1 draw call
    const gPostGeo = trackGeo(new THREE.BoxGeometry(0.14 * WU, 0.96 * WU, 0.14 * WU));
    const delineatorGeo = trackGeo(new THREE.BoxGeometry(0.08 * WU, 0.20 * WU, 0.08 * WU));
    const delineatorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: initPal.lightsActive ? 1.5 : 0.35,
        roughness: 0.2,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: delineatorMat,
      activeIntensity: 1.5,
      dayIntensity: 0.35,
    });

    const gPostPlacements = [];
    const delineatorPlacements = [];
    for (let r = 0; r < numPostRows; r++) {
      const pz = -r * postSpacingWu;
      for (const side of [-1, 1]) {
        gPostPlacements.push({
          x: side * (railOffsetX + 0.14 * WU),
          y: BASE_GROUND_Y + 0.48 * WU,
          z: pz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        if (r % 2 === 0) {
          delineatorPlacements.push({
            x: side * (railOffsetX - 0.12 * WU),
            y: railHeightY + 0.06 * WU,
            z: pz,
            rx: 0,
            ry: 0,
            rz: 0,
            sx: 1,
            sy: 1,
            sz: 1,
          });
        }
      }
      if (biome.hasCenterJerseyBarrier && r % 2 === 0) {
        delineatorPlacements.push({
          x: 0,
          y: BASE_GROUND_Y + 0.92 * WU,
          z: pz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    registerWrappedInstances(
      new THREE.InstancedMesh(gPostGeo, guardrailPostMat, gPostPlacements.length),
      gPostPlacements,
      false
    );
    registerWrappedInstances(
      new THREE.InstancedMesh(delineatorGeo, delineatorMat, delineatorPlacements.length),
      delineatorPlacements,
      false
    );
  }

  // --- 4A. MONUMENTAL ARCH BRIDGES (`bridge_road.glb` on Red Canyon, Coastal, Desert, Snow) ---
  if (
    biome.hasTrussBridges ||
    biome.id === 'hw-desert' ||
    biome.id === 'hw-snow'
  ) {
    const trussSteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(biome.id === 'hw-canyon' ? 0x2b1d19 : 0x1e293b),
        roughness: 0.38,
        metalness: 0.82,
      })
    );
    const shadowStripMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );

    const spanW = roadWidthWu + 6.5 * WU;
    const bridgeH = 7.4 * WU;
    const bridgeLen = 28.0 * WU;

    const pillarGeo = trackGeo(new THREE.BoxGeometry(0.75 * WU, bridgeH, bridgeLen));
    const topChordGeo = trackGeo(new THREE.BoxGeometry(spanW, 0.72 * WU, 0.85 * WU));
    const shadowBarGeo = trackGeo(new THREE.PlaneGeometry(roadWidthWu, 1.45 * WU));
    shadowBarGeo.rotateX(-Math.PI / 2);

    // 2 monumental bridge spans per 1200m window (first one visible immediately ahead at -165m!)
    const bridgeZPositions = [-165.0 * WU, -765.0 * WU];
    const pillarPlacements = [];
    const chordPlacements = [];
    const shadowPlacements = [];
    const archPlacements = [];

    for (let b = 0; b < bridgeZPositions.length; b++) {
      const baseZ = bridgeZPositions[b];
      archPlacements.push({
        x: 0,
        y: BASE_GROUND_Y,
        z: baseZ,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 1,
        sy: 1,
        sz: 1,
      });

      if (biome.hasTrussBridges) {
        pillarPlacements.push(
          { x: -(spanW * 0.5), y: BASE_GROUND_Y + bridgeH * 0.5, z: baseZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
          { x: spanW * 0.5, y: BASE_GROUND_Y + bridgeH * 0.5, z: baseZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }
        );
        for (let g = -2; g <= 2; g++) {
          const gz = baseZ + g * (5.8 * WU);
          chordPlacements.push({ x: 0, y: BASE_GROUND_Y + bridgeH, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
          shadowPlacements.push({ x: 0, y: BASE_GROUND_Y + 0.00035, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        }
      }
    }

    let pillarFallbackInst = null;
    let chordFallbackInst = null;
    if (pillarPlacements.length > 0) {
      pillarFallbackInst = new THREE.InstancedMesh(pillarGeo, trussSteelMat, pillarPlacements.length);
      registerWrappedInstances(pillarFallbackInst, pillarPlacements, true);

      chordFallbackInst = new THREE.InstancedMesh(topChordGeo, trussSteelMat, chordPlacements.length);
      registerWrappedInstances(chordFallbackInst, chordPlacements, true);

      registerWrappedInstances(
        new THREE.InstancedMesh(shadowBarGeo, shadowStripMat, shadowPlacements.length),
        shadowPlacements,
        false
      );
    }

    // Wire normalized `bridge_road.glb` monumental arch bridge spans flush at y = 0,
    // and cleanly hide temporary box truss fallbacks once loaded!
    loadNormalizedBridgeRoadPack().then((pack) => {
      if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
      if (pillarFallbackInst) pillarFallbackInst.visible = false;
      if (chordFallbackInst) chordFallbackInst.visible = false;
      registerNormalizedGlbAssembly(pack.parts, archPlacements, true);
    });
  }

  // --- 4B. HIGHWAY OVERHEAD SIGN GANTRIES + `california_highway.glb` GANTRIES & BUILDINGS ---
  if (biome.hasSignGantries) {
    const gantrySteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.36,
        metalness: 0.78,
      })
    );
    const signBoardTex = trackTex(createHighwayGantrySignTexture(biome));
    const signBoardMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: signBoardTex,
        roughness: 0.30,
        metalness: 0.15,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signBoardTex,
        emissiveIntensity: initPal.lightsActive ? 0.65 : 0.18,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: signBoardMat,
      activeIntensity: 0.65,
      dayIntensity: 0.18,
    });

    const gantrySpanW = roadWidthWu + 4.8 * WU;
    const gantryH = 6.4 * WU;
    const gantrySpacingWu = 200.0 * WU;
    const numGantries = Math.floor(TOTAL_WINDOW_WU / gantrySpacingWu); // 6 gantries

    const postGeo = trackGeo(new THREE.CylinderGeometry(0.24 * WU, 0.28 * WU, gantryH, 8));
    const beamGeo = trackGeo(new THREE.BoxGeometry(gantrySpanW, 0.45 * WU, 0.45 * WU));
    const boardGeo = trackGeo(new THREE.BoxGeometry(roadWidthWu * 0.78, 2.15 * WU, 0.18 * WU));

    const postPlacements = [];
    const beamPlacements = [];
    const boardPlacements = [];
    const caGantryPlacements = [];

    for (let g = 0; g < numGantries; g++) {
      const gz = -g * gantrySpacingWu - 105.0 * WU;
      postPlacements.push(
        { x: -(gantrySpanW * 0.5), y: BASE_GROUND_Y + gantryH * 0.5, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
        { x: gantrySpanW * 0.5, y: BASE_GROUND_Y + gantryH * 0.5, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }
      );
      beamPlacements.push({ x: 0, y: BASE_GROUND_Y + gantryH - 0.3 * WU, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
      boardPlacements.push({ x: 0, y: BASE_GROUND_Y + gantryH - 0.45 * WU, z: gz + 0.15 * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });

      // Roadside cantilever highway gantry/signage from `california_highway.glb`
      const side = g % 2 === 0 ? 1 : -1;
      caGantryPlacements.push({
        x: side * (roadHalfWidthWu + 1.8 * WU),
        y: BASE_GROUND_Y,
        z: gz - 65.0 * WU,
        rx: 0,
        ry: side > 0 ? 0 : Math.PI,
        rz: 0,
        sx: 1,
        sy: 1,
        sz: 1,
      });
    }

    registerWrappedInstances(new THREE.InstancedMesh(postGeo, gantrySteelMat, postPlacements.length), postPlacements, true);
    registerWrappedInstances(new THREE.InstancedMesh(beamGeo, gantrySteelMat, beamPlacements.length), beamPlacements, true);
    registerWrappedInstances(new THREE.InstancedMesh(boardGeo, signBoardMat, boardPlacements.length), boardPlacements, true);

    // Wire normalized `california_highway.glb` gantries & roadside commercial buildings
    if (biome.id === 'hw-city' || biome.id === 'hw-desert' || biome.id === 'hw-coastal') {
      loadNormalizedCaliforniaHighwayPack().then((pack) => {
        if (isDisposed || !pack) return;
        if (pack.gantryParts && pack.gantryParts.length > 0) {
          registerNormalizedGlbAssembly(pack.gantryParts, caGantryPlacements, true);
        }
        if (
          (biome.id === 'hw-city' || biome.id === 'hw-desert') &&
          pack.buildingParts &&
          pack.buildingParts.length > 0
        ) {
          const caBldgPlacements = [];
          for (let i = 0; i < 8; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            caBldgPlacements.push({
              x: side * (roadHalfWidthM + 20.5) * WU,
              y: BASE_GROUND_Y,
              z: -(i * 150.0 + 45.0) * WU,
              rx: 0,
              ry: side < 0 ? 0 : Math.PI,
              rz: 0,
              sx: 1,
              sy: 1,
              sz: 1,
            });
          }
          registerNormalizedGlbAssembly(pack.buildingParts, caBldgPlacements, true);
        }
      });
    }
  }

  // --- 4C. WARM GLOWING ROADSIDE STREETLIGHTS + SOFT RADIAL LIGHT POOLS (Night, Sunset, Dawn) ---
  let lampFixtureMat = null;
  let lampPoolMat = null;
  const softLampPoolTex = trackTex(
    createSoftRadialLightTexture('rgba(255, 236, 179, 0.92)', 'rgba(251, 191, 36, 0.42)')
  );

  if (biome.hasStreetlights) {
    const poleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.32,
        metalness: 0.82,
      })
    );
    lampFixtureMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: initPal.lampIntensity,
        roughness: 0.18,
      })
    );
    lampPoolMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: softLampPoolTex,
        color: 0xffd580,
        transparent: true,
        opacity: initPal.lightsActive ? 0.52 : 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    const poleH = 7.0 * WU;
    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.14 * WU, 0.21 * WU, poleH, 8));
    const armGeo = trackGeo(new THREE.BoxGeometry(2.6 * WU, 0.14 * WU, 0.16 * WU));
    const bulbGeo = trackGeo(new THREE.BoxGeometry(0.88 * WU, 0.14 * WU, 0.36 * WU));
    const poolGeo = trackGeo(new THREE.PlaneGeometry(11.5 * WU, 13.5 * WU));
    poolGeo.rotateX(-Math.PI / 2);

    const lampSpacingWu = 40.0 * WU;
    const numRows = Math.floor(TOTAL_WINDOW_WU / lampSpacingWu); // 30 rows
    const polePlacements = [];
    const armPlacements = [];
    const bulbPlacements = [];
    const poolPlacements = [];

    const poleOffsetX = roadHalfWidthWu + 1.65 * WU;

    for (let r = 0; r < numRows; r++) {
      const lz = -r * lampSpacingWu;
      for (const side of [-1, 1]) {
        polePlacements.push({
          x: side * poleOffsetX,
          y: BASE_GROUND_Y + poleH * 0.5,
          z: lz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        armPlacements.push({
          x: side * (poleOffsetX - 1.15 * WU),
          y: BASE_GROUND_Y + poleH - 0.1 * WU,
          z: lz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        bulbPlacements.push({
          x: side * (poleOffsetX - 2.1 * WU),
          y: BASE_GROUND_Y + poleH - 0.19 * WU,
          z: lz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        poolPlacements.push({
          x: side * (roadHalfWidthWu * 0.50),
          y: BASE_GROUND_Y + 0.00045,
          z: lz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }

    registerWrappedInstances(new THREE.InstancedMesh(poleGeo, poleMat, polePlacements.length), polePlacements, false);
    registerWrappedInstances(new THREE.InstancedMesh(armGeo, poleMat, armPlacements.length), armPlacements, false);
    registerWrappedInstances(new THREE.InstancedMesh(bulbGeo, lampFixtureMat, bulbPlacements.length), bulbPlacements, false);
    registerWrappedInstances(new THREE.InstancedMesh(poolGeo, lampPoolMat, poolPlacements.length), poolPlacements, false);
  }

  // --- 4D. UTILITY POLES WITH CATENARY POWER LINES (Pine, Snow, Desert) ---
  if (biome.hasUtilityPoles) {
    const woodPoleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4a3525,
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    const wireMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b }));

    const poleH = 7.6 * WU;
    const poleSpacingWu = 48.0 * WU;
    const numPoles = Math.floor(TOTAL_WINDOW_WU / poleSpacingWu);
    const poleX = roadHalfWidthWu + 3.8 * WU;

    const uPoleGeo = trackGeo(new THREE.CylinderGeometry(0.16 * WU, 0.22 * WU, poleH, 7));
    const crossArmGeo = trackGeo(new THREE.BoxGeometry(2.6 * WU, 0.18 * WU, 0.18 * WU));
    const wireSpanGeo = trackGeo(new THREE.BoxGeometry(0.045 * WU, 0.045 * WU, poleSpacingWu));

    const uPolePlacements = [];
    const crossPlacements = [];
    const wirePlacements = [];

    for (let i = 0; i < numPoles; i++) {
      const pz = -i * poleSpacingWu;
      for (const side of [-1, 1]) {
        const px = side * poleX;
        uPolePlacements.push({ x: px, y: BASE_GROUND_Y + poleH * 0.5, z: pz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        crossPlacements.push({ x: px, y: BASE_GROUND_Y + poleH - 0.45 * WU, z: pz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        for (const wireOff of [-0.95 * WU, 0.95 * WU]) {
          wirePlacements.push({
            x: px + wireOff,
            y: BASE_GROUND_Y + poleH - 0.55 * WU,
            z: pz - poleSpacingWu * 0.5,
            rx: 0,
            ry: 0,
            rz: 0,
            sx: 1,
            sy: 1,
            sz: 1,
          });
        }
      }
    }

    registerWrappedInstances(new THREE.InstancedMesh(uPoleGeo, woodPoleMat, uPolePlacements.length), uPolePlacements, false);
    registerWrappedInstances(new THREE.InstancedMesh(crossArmGeo, woodPoleMat, crossPlacements.length), crossPlacements, false);
    registerWrappedInstances(new THREE.InstancedMesh(wireSpanGeo, wireMat, wirePlacements.length), wirePlacements, false);
  }

  // --- 4E. PERIODIC GLOWING-INTERIOR HIGHWAY TUNNELS (`road_tunnel.glb` on `hw-city`, `hw-pine`, `hw-snow`) ---
  let tunnelCeilingPoolMat = null;
  if (biome.id === 'hw-city' || biome.id === 'hw-pine' || biome.id === 'hw-snow') {
    // 2 periodic glowing Highway Tunnel stretches per 1200m window (first portal immediately visible ahead at -210m!)
    // Each stretch is 2 consecutive 48m segments = 96m dramatic illuminated tunnel run!
    const tunnelSegmentPositionsZ = [
      -210.0 * WU,
      -258.0 * WU,
      -810.0 * WU,
      -858.0 * WU,
    ];
    const tunnelPlacements = tunnelSegmentPositionsZ.map((tz) => ({
      x: 0,
      y: BASE_GROUND_Y,
      z: tz,
      rx: 0,
      ry: 0,
      rz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
    }));

    // Illuminated interior tunnel ceiling LED strips + soft warm radial asphalt light pools
    const tunnelCeilingBarMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd580,
      })
    );
    const tunnelCeilingBarGeo = trackGeo(new THREE.BoxGeometry(0.45 * WU, 0.14 * WU, 12.0 * WU));
    const ceilingBarPlacements = [];

    tunnelCeilingPoolMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: softLampPoolTex,
        color: 0xffb74d,
        transparent: true,
        opacity: initPal.lightsActive ? 0.56 : 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const tunnelPoolGeo = trackGeo(new THREE.PlaneGeometry(roadWidthWu * 0.92, 24.0 * WU));
    tunnelPoolGeo.rotateX(-Math.PI / 2);
    const tunnelPoolPlacements = [];

    for (let s = 0; s < tunnelSegmentPositionsZ.length; s++) {
      const tz = tunnelSegmentPositionsZ[s];
      for (const zOff of [-14.0 * WU, 0, 14.0 * WU]) {
        for (const xOff of [-4.2 * WU, 4.2 * WU]) {
          ceilingBarPlacements.push({
            x: xOff,
            y: BASE_GROUND_Y + 7.65 * WU,
            z: tz + zOff,
            rx: 0,
            ry: 0,
            rz: 0,
            sx: 1,
            sy: 1,
            sz: 1,
          });
        }
        tunnelPoolPlacements.push({
          x: 0,
          y: BASE_GROUND_Y + 0.0005,
          z: tz + zOff,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }

    registerWrappedInstances(
      new THREE.InstancedMesh(tunnelCeilingBarGeo, tunnelCeilingBarMat, ceilingBarPlacements.length),
      ceilingBarPlacements,
      false
    );
    registerWrappedInstances(
      new THREE.InstancedMesh(tunnelPoolGeo, tunnelCeilingPoolMat, tunnelPoolPlacements.length),
      tunnelPoolPlacements,
      false
    );

    loadNormalizedRoadTunnelPack().then((pack) => {
      if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
      registerNormalizedGlbAssembly(pack.parts, tunnelPlacements, true);
    });
  }

  // -------------------------------------------------------------------------
  // 5. BIOME-SPECIFIC HERO ARCHITECTURE & SCENERY (GLB InstancedMesh + Clean Fallback)
  // -------------------------------------------------------------------------

  // --- 5A. METROPOLITAN CITY EXPRESS ('hw-city'): Normalized `city_buildings.glb` + Distant Skyline ---
  if (biome.id === 'hw-city') {
    const facadeTex = trackTex(createUrbanSkylineTexture());
    const buildingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        map: facadeTex,
        roughness: 0.42,
        metalness: 0.35,
        emissive: new THREE.Color(0xffe4b5),
        emissiveMap: facadeTex,
        emissiveIntensity: initPal.lightsActive ? 0.65 : 0.08,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: buildingMat,
      activeIntensity: 0.65,
      dayIntensity: 0.08,
    });

    const towerGeo = trackGeo(new THREE.BoxGeometry(1.0, 1.0, 1.0));
    const nearTowerPlacements = [];
    const farTowerPlacements = [];
    const glbBuildingPlacements = [];

    const numRows = 24;
    const rowSpacingWu = TOTAL_WINDOW_WU / numRows;

    let bSeed = 1091;
    const bRand = () => {
      bSeed = (bSeed * 16807) % 2147483647;
      return (bSeed - 1) / 2147483646;
    };

    for (let r = 0; r < numRows; r++) {
      const bz = -r * rowSpacingWu;
      for (const side of [-1, 1]) {
        const scX = 0.90 + bRand() * 0.35;
        const scY = 0.78 + bRand() * 0.95; // 18m to 41m varied urban heights
        const scZ = 0.85 + bRand() * 0.25;
        const nearLatM = roadHalfWidthM + 11.2 + bRand() * 2.5;
        glbBuildingPlacements.push({
          x: side * nearLatM * WU,
          y: BASE_GROUND_Y,
          z: bz,
          rx: 0,
          ry: side < 0 ? 0 : Math.PI,
          rz: 0,
          sx: scX,
          sy: scY,
          sz: scZ,
        });

        const nearH = 24.0 * scY;
        nearTowerPlacements.push({
          x: side * (nearLatM + 3.0) * WU,
          y: BASE_GROUND_Y + nearH * 0.5 * WU,
          z: bz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 12.0 * WU,
          sy: nearH * WU,
          sz: 28.0 * WU,
        });

        // Distant high-rise skyline row behind the detailed `city_buildings.glb` street front
        const farW = 18.0 + bRand() * 14.0;
        const farD = 18.0 + bRand() * 16.0;
        const farH = 46.0 + bRand() * 52.0;
        const farLatM = roadHalfWidthM + 36.0 + bRand() * 12.0;
        farTowerPlacements.push({
          x: side * farLatM * WU,
          y: BASE_GROUND_Y + farH * 0.5 * WU,
          z: bz + (bRand() - 0.5) * 10.0 * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: farW * WU,
          sy: farH * WU,
          sz: farD * WU,
        });
      }
    }

    const nearFallbackInst = new THREE.InstancedMesh(towerGeo, buildingMat, nearTowerPlacements.length);
    nearFallbackInst.receiveShadow = true;
    registerWrappedInstances(nearFallbackInst, nearTowerPlacements, true);

    const farSkylineInst = new THREE.InstancedMesh(towerGeo, buildingMat, farTowerPlacements.length);
    farSkylineInst.receiveShadow = true;
    registerWrappedInstances(farSkylineInst, farTowerPlacements, true);

    loadNormalizedCityBuildingsPack().then((pack) => {
      if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
      nearFallbackInst.visible = false;
      registerNormalizedGlbAssembly(pack.parts, glbBuildingPlacements, true);
    });
  }

  // --- 5B. ALPINE PINE VALLEY ('hw-pine'), ARCTIC SNOW ('hw-snow'), & RED CANYON ('hw-canyon'):
  //         Normalized `pine_tree.glb` & `snow_pine.glb` InstancedMesh Batches ---
  if (biome.id === 'hw-pine' || biome.id === 'hw-snow' || biome.id === 'hw-canyon') {
    const isSnowBiome = biome.id === 'hw-snow';
    const isCanyonBiome = biome.id === 'hw-canyon';
    const foliageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(
          isSnowBiome ? 0xdbeafe : isCanyonBiome ? 0x3f6212 : 0x166534
        ),
        roughness: 0.78,
        metalness: 0.05,
      })
    );
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 }));

    const coneGeo = trackGeo(new THREE.ConeGeometry(2.4 * WU, 7.8 * WU, 7));
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32 * WU, 0.45 * WU, 2.4 * WU, 6));

    const treeCount = isCanyonBiome ? 72 : 175;
    const conePlacements = [];
    const trunkPlacements = [];
    const glbTreePlacements = [];

    let tSeed = 7723;
    const tRand = () => {
      tSeed = (tSeed * 16807) % 2147483647;
      return (tSeed - 1) / 2147483646;
    };

    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 7.2 + tRand() * 48.0;
      const tz = -tRand() * TOTAL_WINDOW_WU;
      const scale = 0.78 + tRand() * 0.72;
      const hillLiftM = Math.max(0.0, (latM - (roadHalfWidthM + 6.0)) * 0.11);
      const baseY = BASE_GROUND_Y + hillLiftM * WU;
      const rotY = tRand() * Math.PI * 2;

      glbTreePlacements.push({
        x: side * latM * WU,
        y: baseY,
        z: tz,
        rx: 0,
        ry: rotY,
        rz: 0,
        sx: scale,
        sy: scale,
        sz: scale,
      });

      trunkPlacements.push({
        x: side * latM * WU,
        y: baseY + 1.1 * scale * WU,
        z: tz,
        rx: 0,
        ry: rotY,
        rz: 0,
        sx: scale,
        sy: scale,
        sz: scale,
      });
      conePlacements.push({
        x: side * latM * WU,
        y: baseY + 4.8 * scale * WU,
        z: tz,
        rx: 0,
        ry: rotY,
        rz: 0,
        sx: scale,
        sy: scale,
        sz: scale,
      });
    }

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trunkPlacements.length);
    const coneInst = new THREE.InstancedMesh(coneGeo, foliageMat, conePlacements.length);
    registerWrappedInstances(trunkInst, trunkPlacements, false);
    registerWrappedInstances(coneInst, conePlacements, true);

    const treeLoaderPromise = isSnowBiome
      ? loadNormalizedSnowPinePack()
      : loadNormalizedPineTreePack();

    treeLoaderPromise.then((pack) => {
      if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
      trunkInst.visible = false;
      coneInst.visible = false;
      registerNormalizedGlbAssembly(pack.parts, glbTreePlacements, true);
    });
  }

  // --- 5C. MOJAVE DESERT WINDMILL RUN ('hw-desert'): Animated Distant Wind Turbines + Rocks ---
  const windTurbineRotors = [];
  if (biome.hasWindTurbines) {
    const turbineWhiteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.35,
        metalness: 0.25,
      })
    );
    const desertRockMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9a5b32,
        roughness: 0.88,
      })
    );

    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(2.2 * WU, 0));
    const rockPlacements = [];
    for (let i = 0; i < 64; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 8.0 + ((i * 17) % 45);
      const rz = -(i / 64) * TOTAL_WINDOW_WU;
      const sc = 0.7 + (i % 5) * 0.45;
      rockPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + 0.7 * sc * WU,
        z: rz,
        rx: i * 0.4,
        ry: i * 1.1,
        rz: 0,
        sx: sc * 1.3,
        sy: sc * 0.75,
        sz: sc,
      });
    }
    registerWrappedInstances(
      new THREE.InstancedMesh(rockGeo, desertRockMat, rockPlacements.length),
      rockPlacements,
      false
    );

    const towerH = 26.0 * WU;
    const bladeLen = 11.5 * WU;
    const towerGeo = trackGeo(new THREE.CylinderGeometry(0.32 * WU, 0.78 * WU, towerH, 10));
    const hubGeo = trackGeo(new THREE.BoxGeometry(0.9 * WU, 0.9 * WU, 1.6 * WU));
    const bladeGeo = trackGeo(new THREE.BoxGeometry(0.36 * WU, bladeLen, 0.12 * WU));
    bladeGeo.translate(0, bladeLen * 0.5, 0);

    const numTurbines = 14;
    const turbineSpacingWu = TOTAL_WINDOW_WU / numTurbines;

    for (let i = 0; i < numTurbines; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 26.0 + (i % 3) * 16.0;
      const baseZ = -i * turbineSpacingWu;

      const tGroup = new THREE.Group();
      const towerMesh = new THREE.Mesh(towerGeo, turbineWhiteMat);
      towerMesh.position.y = BASE_GROUND_Y + towerH * 0.5;
      tGroup.add(towerMesh);

      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(0, BASE_GROUND_Y + towerH, 0.5 * WU);
      const hubMesh = new THREE.Mesh(hubGeo, turbineWhiteMat);
      rotorGroup.add(hubMesh);

      for (let b = 0; b < 3; b++) {
        const bMesh = new THREE.Mesh(bladeGeo, turbineWhiteMat);
        bMesh.rotation.z = (b * Math.PI * 2) / 3;
        rotorGroup.add(bMesh);
      }

      tGroup.add(rotorGroup);
      landmarksGroup.add(tGroup);
      windTurbineRotors.push({
        group: tGroup,
        rotor: rotorGroup,
        x: side * latM * WU,
        baseZ,
        speed: 1.55 + (i % 4) * 0.22,
        phase: i * 0.85,
      });
    }
  }

  // --- 5D. COASTAL BAY CAUSEWAY ('hw-coastal'): Coastal Palms Along Causeway Curbs ---
  if (biome.id === 'hw-coastal') {
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x78553a, roughness: 0.88 }));
    const frondMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 }));

    const palmTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.18 * WU, 0.28 * WU, 5.4 * WU, 7));
    const palmCrownGeo = trackGeo(new THREE.ConeGeometry(2.1 * WU, 1.8 * WU, 7));

    const palmSpacingWu = 45.0 * WU;
    const numPalmRows = Math.floor(TOTAL_WINDOW_WU / palmSpacingWu);
    const trunkPlacements = [];
    const crownPlacements = [];
    const palmX = roadHalfWidthWu + 2.25 * WU;

    for (let r = 0; r < numPalmRows; r++) {
      const pz = -r * palmSpacingWu - 18.0 * WU;
      for (const side of [-1, 1]) {
        trunkPlacements.push({
          x: side * palmX,
          y: BASE_GROUND_Y + 2.7 * WU,
          z: pz,
          rx: 0,
          ry: r * 0.9,
          rz: -side * 0.06,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        crownPlacements.push({
          x: side * (palmX + 0.16 * WU),
          y: BASE_GROUND_Y + 5.5 * WU,
          z: pz,
          rx: 0,
          ry: r * 1.3,
          rz: 0,
          sx: 1.15,
          sy: 0.75,
          sz: 1.15,
        });
      }
    }

    registerWrappedInstances(new THREE.InstancedMesh(palmTrunkGeo, trunkMat, trunkPlacements.length), trunkPlacements, false);
    registerWrappedInstances(new THREE.InstancedMesh(palmCrownGeo, frondMat, crownPlacements.length), crownPlacements, true);
  }

  // -------------------------------------------------------------------------
  // 6. DYNAMIC CHUNK & INSTANCE RECYCLING AROUND PLAYER Z
  // -------------------------------------------------------------------------
  function syncRecycledChunksAndInstances(anchorZ, elapsedTime) {
    lastAnchorZ = anchorZ;

    // 1. Position 10 modular 120m highway chunks smoothly around anchorZ
    const baseChunkIndex = Math.floor((anchorZ + BEHIND_OFFSET_WU) / CHUNK_LEN_WU);
    for (let c = 0; c < NUM_CHUNKS; c++) {
      const chunkIdx = baseChunkIndex - c;
      const chunkCenterZ = chunkIdx * CHUNK_LEN_WU - CHUNK_LEN_WU * 0.5;
      chunkGroups[c].position.set(0, 0, chunkCenterZ);
    }

    // 2. Wrap all instanced roadside landmarks seamlessly into the active window
    for (let e = 0; e < wrappedInstancedEntries.length; e++) {
      const { instMesh, placements } = wrappedInstancedEntries[e];
      if (!instMesh.visible) continue;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        const wz = wrapZAroundAnchor(p.z, anchorZ);
        dummy.position.set(p.x, p.y, wz);
        dummy.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
        dummy.scale.set(p.sx || 1, p.sy || 1, p.sz || 1);
        dummy.updateMatrix();
        instMesh.setMatrixAt(i, dummy.matrix);
      }
      instMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Wrap & spin Mojave Desert wind turbines
    for (let i = 0; i < windTurbineRotors.length; i++) {
      const wt = windTurbineRotors[i];
      const wz = wrapZAroundAnchor(wt.baseZ, anchorZ);
      wt.group.position.set(wt.x, 0, wz);
      wt.rotor.rotation.z = elapsedTime * wt.speed + wt.phase;
    }
  }

  // Initial placement at Z = 0
  syncRecycledChunksAndInstances(0, 0);

  // -------------------------------------------------------------------------
  // 7. ENVIRONMENT CONTROLS (Time of Day, Season, Wetness, Update, Dispose)
  // -------------------------------------------------------------------------
  function applyTimeOfDayPalette(todKey) {
    const pal = HIGHWAY_TOD_PALETTES[todKey] || HIGHWAY_TOD_PALETTES.day;
    skyUniforms.uZenithColor.value.setHex(pal.zenith);
    skyUniforms.uMidColor.value.setHex(pal.mid);
    skyUniforms.uHorizonColor.value.setHex(pal.horizon);
    skyUniforms.uSunGlowColor.value.setHex(pal.sunGlow);
    skyUniforms.uCloudColor.value.setHex(pal.cloudCol);
    skyUniforms.uSunDir.value.set(...pal.sunDir).normalize();
    skyUniforms.uStarStrength.value = todKey === 'night' ? 1.0 : 0.0;
    skyUniforms.uMistStrength.value = todKey === 'dawn' ? 0.55 : 0.15;

    if (lampFixtureMat) {
      lampFixtureMat.emissiveIntensity = pal.lampIntensity;
    }
    if (lampPoolMat) {
      lampPoolMat.opacity = pal.lightsActive ? 0.52 : 0.0;
    }
    if (tunnelCeilingPoolMat) {
      tunnelCeilingPoolMat.opacity = pal.lightsActive ? 0.56 : 0.28;
    }
    for (let i = 0; i < reactiveEmissiveMaterials.length; i++) {
      const item = reactiveEmissiveMaterials[i];
      if (item.mat) {
        item.mat.emissiveIntensity = pal.lightsActive
          ? item.activeIntensity
          : item.dayIntensity;
      }
    }
  }

  applyTimeOfDayPalette(currentTimeOfDay);

  function setTimeOfDay(nextTod) {
    if (!nextTod) return;
    currentTimeOfDay = String(nextTod).toLowerCase();
    applyTimeOfDayPalette(currentTimeOfDay);
  }

  function setSeason(nextSeason) {
    if (!nextSeason) return;
    currentSeason = String(nextSeason).toLowerCase();
  }

  function setWetness(wet01 = 0) {
    currentWetness = THREE.MathUtils.clamp(Number(wet01) || 0, 0, 1);
    roadMat.roughness = THREE.MathUtils.lerp(biome.asphaltRoughness + 0.22, 0.24, currentWetness);
    roadMat.metalness = THREE.MathUtils.lerp(biome.asphaltMetalness, 0.38, currentWetness);
  }

  function setDetailLevel(lowPower = false) {
    // CRITICAL: NEVER hide `landmarksGroup` — keep all 6 GLB packs, bridges, tunnels,
    // buildings, trees, streetlights, and gantries 100% visible on every GPU tier!
    // Only adjust shadow casting cost when low-power mode is active.
    isLowPower = Boolean(lowPower);
    landmarksGroup.visible = true;
    for (let i = 0; i < wrappedInstancedEntries.length; i++) {
      const entry = wrappedInstancedEntries[i];
      entry.instMesh.castShadow = entry.defaultCastShadow && !isLowPower;
    }
  }

  function setF1StartLights() {
    // Straight highway rolling/grid launch does not require F1 circuit gantry
  }

  function attachTrafficLightGlb() {
    // Handled cleanly by overhead highway sign gantries
  }

  function update(elapsedTime, playerWorldPos = null, playerState = null) {
    const t = Number(elapsedTime) || 0;
    skyUniforms.uTime.value = t;
    waterUniforms.uTime.value = t;

    const anchorPos = playerWorldPos || playerState?.position || null;
    const anchorX = anchorPos ? anchorPos.x : 0;
    const anchorZ = anchorPos ? anchorPos.z : 0;

    skyDome.position.set(anchorX, BASE_GROUND_Y, anchorZ);
    syncRecycledChunksAndInstances(anchorZ, t);
  }

  function dispose() {
    isDisposed = true;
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
    mapId: safeMapId,
    trackId: biomeKey,
    isStraightHighway: true,
    rootGroup,
    roadGeo: masterRoadGeo,
    skyCfg: { accent: biome.accentHex },
    setF1StartLights,
    attachTrafficLightGlb,
    setWetness,
    setDetailLevel,
    setSeason,
    setTimeOfDay,
    getSeason: () => currentSeason,
    getTimeOfDay: () => currentTimeOfDay,
    update,
    dispose,
  };
}
