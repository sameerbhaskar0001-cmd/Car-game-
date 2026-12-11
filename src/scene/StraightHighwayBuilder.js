import * as THREE from 'three';
import { WORLD_UNITS_PER_METER, BASE_GROUND_Y } from './WorldTrackRegistry.js';
import {
  loadNormalizedPineTreePack,
  loadNormalizedSnowDustedPinePack,
  loadNormalizedSnowDustedForestTreePack,
  loadNormalizedBridgeRoadPack,
  loadNormalizedStreetLampPack,
  loadNormalizedCanyonCliffPack,
  loadNormalizedRockFacePack,
  loadNormalizedBoulderPack,
  loadNormalizedForestTreePack,
  loadNormalizedForestTreesScenePack,
  loadNormalizedSnowyMountainPack,
  loadNormalizedDesertTreePack,
  preloadHighwayEnvironmentPacks,
  evictUnusedBiomePacks,
} from './HighwayEnvGlbLoader.js';

// Reusable highway CanvasTexture cache (avoids rebuilding 6-7 CanvasTextures on same-biome restarts
// while cleanly disposing previous biome's CanvasTextures when switching to a different biome).
let cachedSharedHighwayTextures = null;
let cachedActiveBiomeTextures = { biomeId: null, textures: null };

function getCachedSharedHighwayTextures() {
  if (!cachedSharedHighwayTextures) {
    cachedSharedHighwayTextures = {
      concreteTex: createConcreteCurbTexture(),
      guardrailTex: createCorrugatedGuardrailTexture(),
      coolLampPoolTex: createSoftRadialLightTexture(
        'rgba(226, 238, 252, 0.55)',
        'rgba(186, 212, 240, 0.18)'
      ),
      warmLampPoolTex: createSoftRadialLightTexture(
        'rgba(255, 240, 200, 0.55)',
        'rgba(245, 205, 130, 0.18)'
      ),
    };
  }
  return cachedSharedHighwayTextures;
}

function getCachedBiomeHighwayTextures(biome) {
  if (cachedActiveBiomeTextures.biomeId === biome.id && cachedActiveBiomeTextures.textures) {
    return cachedActiveBiomeTextures.textures;
  }
  // Dispose previous biome's procedural CanvasTextures before allocating the new biome's set
  if (cachedActiveBiomeTextures.textures) {
    const prev = cachedActiveBiomeTextures.textures;
    prev.asphaltTex?.dispose?.();
    prev.asphaltRoughTex?.dispose?.();
    prev.asphaltNormalTex?.dispose?.();
    prev.biomeTerrainTex?.dispose?.();
    prev.signBoardTex?.dispose?.();
  }
  const {
    albedoMap: asphaltTex,
    roughnessMap: asphaltRoughTex,
    normalMap: asphaltNormalTex,
  } = createFourLaneHighwayAsphaltMaps(biome);
  const nextTextures = {
    asphaltTex,
    asphaltRoughTex,
    asphaltNormalTex,
    biomeTerrainTex: createBiomeTerrainTexture(biome),
    signBoardTex: biome.hasSignGantries ? createHighwayGantrySignTexture(biome) : null,
  };
  cachedActiveBiomeTextures = { biomeId: biome.id, textures: nextTextures };
  return nextTextures;
}

/**
 * PHASE 2B (AAA Photogrammetry Worlds): Dedicated Straight 4-Lane Looping Highway World Builder
 *
 * All 6 Straight Highways powered by real Draco-decoded photogrammetry `.glb` / `.gltf` assets
 * in `public/models/env/` rendered via wrapped `InstancedMesh` batches (`det === +1.0`,
 * `frustumCulled = false`) at locked 60–120 FPS with per-biome cinematic sky & atmosphere:
 *   1. `hw-city`    — Tight dense 2-tier `city_buildings.glb` + `california_highway.glb` + concrete overpasses + `street_lamp_01.glb`
 *   2. `hw-canyon`  — Steep terraced gorge + towering `canyon_cliff_01.glb` + `rock_face_01.glb` + `boulder_01.gltf` + `bridge_road.glb`
 *   3. `hw-pine`    — Steep alpine valley + 3x dense `pine_tree.glb`, `forest_tree_01.glb`, `forest_trees_scene.glb` + `rock_face_01.glb` + utility poles
 *   4. `hw-snow`    — Overcast winter pass + realistic snow-dusted conifers (`pine_tree.glb` + `forest_tree_01.glb`) + `snowy_mountain_scene.glb` + `rock_face_01.glb` + pooled falling snow
 *   5. `hw-desert`  — Golden Mojave ridges + `desert_tree_01.glb` + `canyon_cliff_01.glb` mesas + `rock_face_01.glb` + `boulder_01.gltf` + spinning wind turbines
 *   6. `hw-coastal` — Sunlit marine bay + dense 13-frond coastal palms + `bridge_road.glb` + `street_lamp_01.glb` + coastal headland cliffs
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
    asphaltColor: 0x1f242c,
    asphaltRoughness: 0.64,
    asphaltMetalness: 0.06,
    shoulderColor: 0x333b48,
    groundColorA: 0x1c232e,
    groundColorB: 0x26303e,
    hasCenterJerseyBarrier: false,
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
    asphaltColor: 0x1f242c,
    asphaltRoughness: 0.66,
    asphaltMetalness: 0.05,
    shoulderColor: 0x7c4d32,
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
    asphaltColor: 0x1f242c,
    asphaltRoughness: 0.65,
    asphaltMetalness: 0.06,
    shoulderColor: 0x3e4a3d,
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
    mapId: 'forest',
    defaultSeason: 'winter',
    defaultTod: 'day',
    accentHex: '#38bdf8',
    secondaryHex: '#e2e8f0',
    asphaltColor: 0x232933,
    asphaltRoughness: 0.60,
    asphaltMetalness: 0.08,
    shoulderColor: 0xcbd5e1,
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
    asphaltColor: 0x21262e,
    asphaltRoughness: 0.68,
    asphaltMetalness: 0.05,
    shoulderColor: 0xa8824e,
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
    asphaltColor: 0x1f242c,
    asphaltRoughness: 0.64,
    asphaltMetalness: 0.06,
    shoulderColor: 0x64748b,
    groundColorA: 0x0369a1,
    groundColorB: 0x0284c7,
    hasCenterJerseyBarrier: false,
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

// Per-Biome Photorealistic Atmospheric Palettes (Synced 1:1 with GoldenHourAtmosphere.js across all 4 times of day)
const BIOME_TOD_PALETTES = {
  'hw-snow': {
    day: {
      zenith: 0x7b8d9f,
      mid: 0xaab9c7,
      horizon: 0xd9e3ec,
      sunGlow: 0xedf4fa,
      cloudCol: 0xe6edf4,
      cloudCover: 0.84,
      fogColor: 0xd4dfe9,
      fogDensity: 0.35,
      sunDir: [0.24, 0.56, -0.79],
      sunColor: 0xe8f0f8,
      sunInt: 1.62,
      hemiSky: 0xc2d0de,
      hemiGround: 0x9aa8b8,
      hemiInt: 0.74,
      exposure: 0.94,
      mistStrength: 0.42,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x5c6d82,
      mid: 0xa99fa8,
      horizon: 0xd9cbd0,
      sunGlow: 0xf2dfd8,
      cloudCol: 0xe5d8dc,
      cloudCover: 0.78,
      fogColor: 0xd1c6cc,
      fogDensity: 0.44,
      sunDir: [0.42, 0.22, -0.88],
      sunColor: 0xf2d9cc,
      sunInt: 1.25,
      hemiSky: 0xbac4d0,
      hemiGround: 0x8792a0,
      hemiInt: 0.66,
      exposure: 0.92,
      mistStrength: 0.54,
      lightsActive: true,
      lampIntensity: 0.95,
    },
    sunset: {
      zenith: 0x37425c,
      mid: 0x8a6c7a,
      horizon: 0xd1a48e,
      sunGlow: 0xf2c8a8,
      cloudCol: 0xd9b5a6,
      cloudCover: 0.72,
      fogColor: 0xc29886,
      fogDensity: 0.36,
      sunDir: [-0.36, 0.19, -0.91],
      sunColor: 0xf2aa7c,
      sunInt: 1.55,
      hemiSky: 0x9a889c,
      hemiGround: 0x6f6c78,
      hemiInt: 0.56,
      exposure: 0.93,
      mistStrength: 0.38,
      lightsActive: true,
      lampIntensity: 1.15,
    },
    night: {
      zenith: 0x060c18,
      mid: 0x122036,
      horizon: 0x203452,
      sunGlow: 0x9ec5e8,
      cloudCol: 0x22334c,
      cloudCover: 0.52,
      fogColor: 0x16263d,
      fogDensity: 0.34,
      sunDir: [0.22, 0.58, -0.78],
      sunColor: 0x9bbce0,
      sunInt: 0.52,
      hemiSky: 0x2c4466,
      hemiGround: 0x283648,
      hemiInt: 0.38,
      exposure: 0.91,
      mistStrength: 0.30,
      lightsActive: true,
      lampIntensity: 1.55,
    },
  },
  'hw-pine': {
    day: {
      zenith: 0x4b7499,
      mid: 0x86a8c4,
      horizon: 0xc8d8e4,
      sunGlow: 0xfff4e0,
      cloudCol: 0xedf2f7,
      cloudCover: 0.60,
      fogColor: 0xbfd1de,
      fogDensity: 0.29,
      sunDir: [0.32, 0.68, -0.66],
      sunColor: 0xfff5e4,
      sunInt: 2.05,
      hemiSky: 0x9eb8ce,
      hemiGround: 0x2f442e,
      hemiInt: 0.60,
      exposure: 0.95,
      mistStrength: 0.34,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x3f536e,
      mid: 0x99888d,
      horizon: 0xdec4b0,
      sunGlow: 0xffdfc2,
      cloudCol: 0xebd7c9,
      cloudCover: 0.64,
      fogColor: 0xd1b9a8,
      fogDensity: 0.44,
      sunDir: [0.40, 0.22, -0.89],
      sunColor: 0xffd7b0,
      sunInt: 1.38,
      hemiSky: 0xb8c4cf,
      hemiGround: 0x38463a,
      hemiInt: 0.58,
      exposure: 0.92,
      mistStrength: 0.56,
      lightsActive: true,
      lampIntensity: 1.0,
    },
    sunset: {
      zenith: 0x27304d,
      mid: 0x995849,
      horizon: 0xdfa074,
      sunGlow: 0xffd5a6,
      cloudCol: 0xe6b593,
      cloudCover: 0.56,
      fogColor: 0xc98b63,
      fogDensity: 0.32,
      sunDir: [-0.36, 0.18, -0.91],
      sunColor: 0xff9b54,
      sunInt: 1.88,
      hemiSky: 0xa6747e,
      hemiGround: 0x2d3025,
      hemiInt: 0.48,
      exposure: 0.94,
      mistStrength: 0.36,
      lightsActive: true,
      lampIntensity: 1.15,
    },
    night: {
      zenith: 0x050a14,
      mid: 0x0f1c30,
      horizon: 0x1a2c44,
      sunGlow: 0x8bb4e6,
      cloudCol: 0x1b283c,
      cloudCover: 0.40,
      fogColor: 0x111f33,
      fogDensity: 0.32,
      sunDir: [0.24, 0.55, -0.80],
      sunColor: 0x8bb4e6,
      sunInt: 0.46,
      hemiSky: 0x213658,
      hemiGround: 0x101815,
      hemiInt: 0.32,
      exposure: 0.90,
      mistStrength: 0.26,
      lightsActive: true,
      lampIntensity: 1.55,
    },
  },
  'hw-canyon': {
    day: {
      zenith: 0x456e96,
      mid: 0x8faac2,
      horizon: 0xe2ceb8,
      sunGlow: 0xfff0d4,
      cloudCol: 0xf4ebe1,
      cloudCover: 0.36,
      fogColor: 0xdcc4aa,
      fogDensity: 0.25,
      sunDir: [0.46, 0.62, -0.63],
      sunColor: 0xffe8c6,
      sunInt: 2.38,
      hemiSky: 0xb5c6d4,
      hemiGround: 0x6b3d24,
      hemiInt: 0.56,
      exposure: 0.95,
      mistStrength: 0.28,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x474f70,
      mid: 0xb37b6c,
      horizon: 0xebc29e,
      sunGlow: 0xffdfb8,
      cloudCol: 0xf0cfb3,
      cloudCover: 0.42,
      fogColor: 0xdeb491,
      fogDensity: 0.36,
      sunDir: [0.48, 0.22, -0.85],
      sunColor: 0xffcf9e,
      sunInt: 1.55,
      hemiSky: 0xc2a8a4,
      hemiGround: 0x5c3724,
      hemiInt: 0.55,
      exposure: 0.93,
      mistStrength: 0.44,
      lightsActive: true,
      lampIntensity: 1.0,
    },
    sunset: {
      zenith: 0x28294a,
      mid: 0xa64e38,
      horizon: 0xeba56a,
      sunGlow: 0xffd29c,
      cloudCol: 0xeab080,
      cloudCover: 0.40,
      fogColor: 0xd68c57,
      fogDensity: 0.28,
      sunDir: [-0.46, 0.18, -0.87],
      sunColor: 0xff9347,
      sunInt: 2.10,
      hemiSky: 0xb06e74,
      hemiGround: 0x522a18,
      hemiInt: 0.48,
      exposure: 0.94,
      mistStrength: 0.32,
      lightsActive: true,
      lampIntensity: 1.15,
    },
    night: {
      zenith: 0x060914,
      mid: 0x131d33,
      horizon: 0x24304a,
      sunGlow: 0x94b8e6,
      cloudCol: 0x1e2940,
      cloudCover: 0.25,
      fogColor: 0x172033,
      fogDensity: 0.28,
      sunDir: [0.28, 0.58, -0.76],
      sunColor: 0x8bb4e6,
      sunInt: 0.45,
      hemiSky: 0x223558,
      hemiGround: 0x1c1410,
      hemiInt: 0.30,
      exposure: 0.90,
      mistStrength: 0.22,
      lightsActive: true,
      lampIntensity: 1.55,
    },
  },
  'hw-desert': {
    day: {
      zenith: 0x4e7aa0,
      mid: 0x9bb5c9,
      horizon: 0xe8d7bc,
      sunGlow: 0xfff4d9,
      cloudCol: 0xf5efe4,
      cloudCover: 0.30,
      fogColor: 0xe0cda9,
      fogDensity: 0.24,
      sunDir: [0.42, 0.68, -0.60],
      sunColor: 0xfff0d1,
      sunInt: 2.42,
      hemiSky: 0xc2d1dc,
      hemiGround: 0x826038,
      hemiInt: 0.56,
      exposure: 0.95,
      mistStrength: 0.28,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x4e5875,
      mid: 0xb88b72,
      horizon: 0xefd0a8,
      sunGlow: 0xffe6c2,
      cloudCol: 0xf2d9ba,
      cloudCover: 0.36,
      fogColor: 0xe0c098,
      fogDensity: 0.35,
      sunDir: [0.48, 0.22, -0.85],
      sunColor: 0xffd7a8,
      sunInt: 1.58,
      hemiSky: 0xc8b5a6,
      hemiGround: 0x6b4e30,
      hemiInt: 0.54,
      exposure: 0.93,
      mistStrength: 0.42,
      lightsActive: true,
      lampIntensity: 1.0,
    },
    sunset: {
      zenith: 0x2c2b4a,
      mid: 0xae5b3c,
      horizon: 0xf0b272,
      sunGlow: 0xffdba6,
      cloudCol: 0xedbc87,
      cloudCover: 0.34,
      fogColor: 0xd9995e,
      fogDensity: 0.28,
      sunDir: [-0.46, 0.18, -0.87],
      sunColor: 0xff9b4d,
      sunInt: 2.12,
      hemiSky: 0xb57978,
      hemiGround: 0x5c3d22,
      hemiInt: 0.48,
      exposure: 0.94,
      mistStrength: 0.30,
      lightsActive: true,
      lampIntensity: 1.15,
    },
    night: {
      zenith: 0x050914,
      mid: 0x121d33,
      horizon: 0x222f4a,
      sunGlow: 0x94b8e6,
      cloudCol: 0x1c283e,
      cloudCover: 0.22,
      fogColor: 0x162033,
      fogDensity: 0.28,
      sunDir: [0.28, 0.58, -0.76],
      sunColor: 0x8bb4e6,
      sunInt: 0.44,
      hemiSky: 0x223558,
      hemiGround: 0x1e1912,
      hemiInt: 0.30,
      exposure: 0.90,
      mistStrength: 0.22,
      lightsActive: true,
      lampIntensity: 1.55,
    },
  },
  'hw-city': {
    day: {
      zenith: 0x4e6c8c,
      mid: 0x8da4ba,
      horizon: 0xcfd9e3,
      sunGlow: 0xfff7ea,
      cloudCol: 0xe8eef4,
      cloudCover: 0.54,
      fogColor: 0xc3cfd9,
      fogDensity: 0.24,
      sunDir: [0.34, 0.72, -0.60],
      sunColor: 0xfff6ea,
      sunInt: 2.10,
      hemiSky: 0xaabbd0,
      hemiGround: 0x3b4452,
      hemiInt: 0.58,
      exposure: 0.95,
      mistStrength: 0.28,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x3e4b68,
      mid: 0x968592,
      horizon: 0xd9c2b8,
      sunGlow: 0xffdfc8,
      cloudCol: 0xe5d3cc,
      cloudCover: 0.58,
      fogColor: 0xc9b4ad,
      fogDensity: 0.34,
      sunDir: [0.42, 0.22, -0.88],
      sunColor: 0xffd9be,
      sunInt: 1.45,
      hemiSky: 0xb6becb,
      hemiGround: 0x3a404c,
      hemiInt: 0.56,
      exposure: 0.93,
      mistStrength: 0.44,
      lightsActive: true,
      lampIntensity: 1.0,
    },
    sunset: {
      zenith: 0x252b48,
      mid: 0x8c5658,
      horizon: 0xdfa27e,
      sunGlow: 0xffd8b2,
      cloudCol: 0xe0b29b,
      cloudCover: 0.50,
      fogColor: 0xc78d70,
      fogDensity: 0.28,
      sunDir: [-0.38, 0.19, -0.90],
      sunColor: 0xffa060,
      sunInt: 1.88,
      hemiSky: 0x9e7888,
      hemiGround: 0x33303a,
      hemiInt: 0.48,
      exposure: 0.94,
      mistStrength: 0.32,
      lightsActive: true,
      lampIntensity: 1.2,
    },
    night: {
      zenith: 0x060b18,
      mid: 0x111f38,
      horizon: 0x1f3152,
      sunGlow: 0x8bb8e8,
      cloudCol: 0x1b2b44,
      cloudCover: 0.36,
      fogColor: 0x132038,
      fogDensity: 0.28,
      sunDir: [0.24, 0.58, -0.78],
      sunColor: 0x93b8e6,
      sunInt: 0.52,
      hemiSky: 0x263e64,
      hemiGround: 0x18202c,
      hemiInt: 0.36,
      exposure: 0.91,
      mistStrength: 0.24,
      lightsActive: true,
      lampIntensity: 1.45,
    },
  },
  'hw-coastal': {
    day: {
      zenith: 0x3c70a4,
      mid: 0x7aa8cf,
      horizon: 0xcce0ee,
      sunGlow: 0xfff8e8,
      cloudCol: 0xf2f6fa,
      cloudCover: 0.46,
      fogColor: 0xc2d8e8,
      fogDensity: 0.23,
      sunDir: [0.36, 0.72, -0.59],
      sunColor: 0xfff7e6,
      sunInt: 2.25,
      hemiSky: 0x9ec4e2,
      hemiGround: 0x2c566e,
      hemiInt: 0.62,
      exposure: 0.95,
      mistStrength: 0.26,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x40587a,
      mid: 0xa494a0,
      horizon: 0xe2ccb8,
      sunGlow: 0xffe4c8,
      cloudCol: 0xeddcd0,
      cloudCover: 0.52,
      fogColor: 0xd4c0b0,
      fogDensity: 0.36,
      sunDir: [0.44, 0.22, -0.87],
      sunColor: 0xffd9b4,
      sunInt: 1.48,
      hemiSky: 0xb8c8d8,
      hemiGround: 0x325064,
      hemiInt: 0.58,
      exposure: 0.93,
      mistStrength: 0.44,
      lightsActive: true,
      lampIntensity: 1.0,
    },
    sunset: {
      zenith: 0x242c52,
      mid: 0xa6584e,
      horizon: 0xebb07a,
      sunGlow: 0xffd9a8,
      cloudCol: 0xebbc94,
      cloudCover: 0.46,
      fogColor: 0xd49a6b,
      fogDensity: 0.28,
      sunDir: [-0.42, 0.18, -0.89],
      sunColor: 0xff9b52,
      sunInt: 2.02,
      hemiSky: 0xab7884,
      hemiGround: 0x2a3c4e,
      hemiInt: 0.50,
      exposure: 0.94,
      mistStrength: 0.30,
      lightsActive: true,
      lampIntensity: 1.15,
    },
    night: {
      zenith: 0x050b18,
      mid: 0x10203a,
      horizon: 0x1c3456,
      sunGlow: 0x8bb8e8,
      cloudCol: 0x1a2c46,
      cloudCover: 0.32,
      fogColor: 0x12223b,
      fogDensity: 0.28,
      sunDir: [0.25, 0.58, -0.77],
      sunColor: 0x8bb4e6,
      sunInt: 0.48,
      hemiSky: 0x223c62,
      hemiGround: 0x102234,
      hemiInt: 0.34,
      exposure: 0.90,
      mistStrength: 0.22,
      lightsActive: true,
      lampIntensity: 1.5,
    },
  },
};

function getBiomeTodPalette(biomeId, todKey) {
  const biomeSet = BIOME_TOD_PALETTES[biomeId] || BIOME_TOD_PALETTES['hw-city'];
  return biomeSet[todKey] || biomeSet.day;
}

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

  // 1. Base rich deep matte-satin charcoal asphalt tone (#1f242c) & matte-satin baseline roughness
  ctx.fillStyle = isSnow ? '#232933' : isDesert ? '#21262e' : '#1f242c';
  ctx.fillRect(0, 0, size, size);

  rCtx.fillStyle = isSnow ? '#9c9c9c' : '#b2b2b2';
  rCtx.fillRect(0, 0, size, size);

  // Subtle dusty/frosted outer shoulder edge weathering
  const edgeTint = isSnow
    ? 'rgba(226, 238, 252, 0.22)'
    : isDesert
      ? 'rgba(180, 132, 84, 0.18)'
      : 'rgba(100, 116, 139, 0.10)';
  const leftEdgeGrad = ctx.createLinearGradient(0, 0, 76, 0);
  leftEdgeGrad.addColorStop(0, edgeTint);
  leftEdgeGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftEdgeGrad;
  ctx.fillRect(0, 0, 76, size);

  const rightEdgeGrad = ctx.createLinearGradient(size, 0, size - 76, 0);
  rightEdgeGrad.addColorStop(0, edgeTint);
  rightEdgeGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightEdgeGrad;
  ctx.fillRect(size - 76, 0, 76, size);

  // 2. Realistic twin wheel-track tire wear + subtle satin polish in each of the 4 lanes
  const laneCentersU = [0.16, 0.38, 0.62, 0.84];
  for (let i = 0; i < laneCentersU.length; i++) {
    const cx = laneCentersU[i] * size;
    const laneGrad = ctx.createLinearGradient(cx - 102, 0, cx + 102, 0);
    laneGrad.addColorStop(0.0, 'rgba(0,0,0,0.0)');
    laneGrad.addColorStop(0.24, 'rgba(10,13,18,0.34)');
    laneGrad.addColorStop(0.36, 'rgba(7,10,15,0.44)');
    laneGrad.addColorStop(0.50, 'rgba(38,45,56,0.12)');
    laneGrad.addColorStop(0.64, 'rgba(7,10,15,0.44)');
    laneGrad.addColorStop(0.76, 'rgba(10,13,18,0.34)');
    laneGrad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = laneGrad;
    ctx.fillRect(cx - 102, 0, 204, size);

    // Subtle satin tire tracks in roughnessMap (no mirror-plastic glare!)
    const roughGrad = rCtx.createLinearGradient(cx - 96, 0, cx + 96, 0);
    roughGrad.addColorStop(0.0, 'rgba(178,178,178,0.0)');
    roughGrad.addColorStop(0.30, 'rgba(112,112,112,0.65)');
    roughGrad.addColorStop(0.50, 'rgba(164,164,164,0.20)');
    roughGrad.addColorStop(0.70, 'rgba(112,112,112,0.65)');
    roughGrad.addColorStop(1.0, 'rgba(178,178,178,0.0)');
    rCtx.fillStyle = roughGrad;
    rCtx.fillRect(cx - 96, 0, 192, size);
  }

  // 3. Multi-scale weathered stone aggregate & subtle paving seams
  let seed = 4099;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 16000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = rand() > 0.72 ? 3 : 2;
    const h = rand() > 0.6 ? 4 : 2;
    const bright = rand() > 0.46;
    ctx.fillStyle = bright ? 'rgba(148,163,184,0.065)' : 'rgba(6,9,14,0.18)';
    ctx.fillRect(x, y, w, h);

    rCtx.fillStyle = bright ? 'rgba(215,215,215,0.22)' : 'rgba(120,120,120,0.22)';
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

  // Recessed shoulder rumble strips (calibrated for repeat.y = 10 -> 12m/tile)
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.fillRect(16, y, 18, 12);
    ctx.fillRect(size - 34, y, 18, 12);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.65)';
    ctx.fillRect(18, y + 12, 14, 6);
    ctx.fillRect(size - 32, y + 12, 14, 6);
  }

  // 5. Center double solid yellow lines (U = 0.50)
  ctx.fillStyle = '#facc15';
  ctx.fillRect(512 - 15, 0, 11, size);
  ctx.fillRect(512 + 4, 0, 11, size);
  // Subtle dark groove between double yellow lines
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fillRect(512 - 4, 0, 8, size);

  // 6. Dashed white lane dividers between Lane 1/2 (U = 0.272) and Lane 3/4 (U = 0.728)
  // At repeat.y = 10 (12m/tile), 2 dashes per tile = authentic 6.0m highway dash rhythm!
  ctx.fillStyle = '#f8fafc';
  const leftLaneDivX = Math.round(0.272 * size) - 6;
  const rightLaneDivX = Math.round(0.728 * size) - 6;
  for (let y = 64; y < size; y += 512) {
    ctx.fillRect(leftLaneDivX, y, 12, 195);
    ctx.fillRect(rightLaneDivX, y, 12, 195);
  }

  // Luminous reflective cat's-eye road studs along lane dividers & center yellow
  for (let y = 0; y < size; y += 512) {
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(leftLaneDivX + 2, y + 14, 8, 14);
    ctx.fillRect(rightLaneDivX + 2, y + 14, 8, 14);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(512 - 3, y + 256, 6, 12);
  }

  // 7. Crisp procedural tangent-space asphalt normal map (512x512) from aggregate + tire ruts + seams
  const nSize = 512;
  const heights = new Float32Array(nSize * nSize);
  let nSeed = 7919;
  const nRand = () => {
    nSeed = (nSeed * 16807) % 2147483647;
    return (nSeed - 1) / 2147483646;
  };
  for (let y = 0; y < nSize; y++) {
    const rowOff = y * nSize;
    const isJointY = y % 128 < 2;
    const isRumbleY = y % 16 < 6;
    for (let x = 0; x < nSize; x++) {
      const u = x / nSize;
      // Fine tarmac aggregate grain + subtle coarser pebbles
      let h = (nRand() - 0.5) * 0.42;
      // Longitudinal paving seams at lane dividers
      if (Math.abs(u - 0.272) < 0.004 || Math.abs(u - 0.728) < 0.004) {
        h -= 0.48;
      }
      // Subtle transverse expansion joint
      if (isJointY && u > 0.05 && u < 0.95) {
        h -= 0.22;
      }
      // Milled shoulder rumble strip grooves
      if (isRumbleY && (u < 0.036 || u > 0.964)) {
        h -= 0.65;
      }
      heights[rowOff + x] = h;
    }
  }
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = nSize;
  normalCanvas.height = nSize;
  const nCtx = normalCanvas.getContext('2d');
  const nImg = nCtx.createImageData(nSize, nSize);
  const nData = nImg.data;
  const strength = 2.1;
  for (let y = 0; y < nSize; y++) {
    const yPrev = (y - 1 + nSize) % nSize;
    const yNext = (y + 1) % nSize;
    for (let x = 0; x < nSize; x++) {
      const xPrev = (x - 1 + nSize) % nSize;
      const xNext = (x + 1) % nSize;
      const dx = (heights[y * nSize + xNext] - heights[y * nSize + xPrev]) * strength;
      const dy = (heights[yNext * nSize + x] - heights[yPrev * nSize + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * nSize + x) * 4;
      nData[idx + 0] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(1, 10);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 10);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(1, 10);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 8;

  return { albedoMap, roughnessMap, normalMap };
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
  // Rich low-albedo highway sign blue/green so ACES tone mapping never blows out to white at Night
  ctx.fillStyle = isBlueSign ? '#0a3a70' : '#065c32';
  ctx.fillRect(0, 0, 512, 128);

  // Subtle brushed aluminum sheen gradient across sign face
  const sheen = ctx.createLinearGradient(0, 0, 0, 128);
  sheen.addColorStop(0.0, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1.0, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 128);

  // Crisp light-slate reflective border (avoids peak-white bloom blow-out at Night)
  ctx.strokeStyle = '#dde6f0';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 496, 112);

  // Destination text with subtle contrast shadow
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

  ctx.fillStyle = 'rgba(2, 8, 20, 0.55)';
  ctx.fillText(leftTitle, 146, 64);
  ctx.fillText(rightTitle, 376, 64);

  ctx.fillStyle = '#e6eef8';
  ctx.fillText(leftTitle, 145, 62);
  ctx.fillText(rightTitle, 375, 62);

  // Route shield divider
  ctx.fillStyle = '#e5b82e';
  ctx.fillRect(253, 20, 6, 88);

  ctx.font = 'bold 18px Orbitron, sans-serif';
  ctx.fillStyle = '#a8d5f2';
  ctx.fillText('FAST LANE ↓   ↓', 145, 98);
  ctx.fillText('THRU TRAFFIC ↓   ↓', 375, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

let cachedCitySkylineTexSet = null;

/**
 * Generates shared realistic architectural facade & sparse ~28-32% lit curtain-wall window
 * textures for `hw-city` skyscrapers. Cached once so switching/restarting costs 0ms & 0 extra VRAM.
 */
function getSharedCitySkylineTextures() {
  if (cachedCitySkylineTexSet) return cachedCitySkylineTexSet;

  // 1. Curtain-Wall Glazing Albedo + Sparse Night/Sunset Emissive Window Map (512x512)
  const wSize = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = wSize;
  albedoCanvas.height = wSize;
  const aCtx = albedoCanvas.getContext('2d');

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = wSize;
  emissiveCanvas.height = wSize;
  const eCtx = emissiveCanvas.getContext('2d');

  // Dark aluminum mullions & structural spandrel background
  aCtx.fillStyle = '#1e2530';
  aCtx.fillRect(0, 0, wSize, wSize);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, wSize, wSize);

  const cols = 8;
  const rows = 12;
  const cellW = wSize / cols;
  const cellH = wSize / rows;
  let wSeed = 9187;
  const wRand = () => {
    wSeed = (wSeed * 16807) % 2147483647;
    return (wSeed - 1) / 2147483646;
  };

  // Pre-roll realistic clustered office suites (~29% lit overall — NEVER 100% white grids!)
  const litGrid = new Array(rows * cols).fill(0);
  for (let r = 0; r < rows; r++) {
    // Some mechanical/unoccupied floors stay mostly dark
    const floorOcc = wRand() < 0.16 ? 0.08 : 0.24 + wRand() * 0.14;
    let c = 0;
    while (c < cols) {
      if (wRand() < floorOcc) {
        const span = 1 + Math.floor(wRand() * 2.3); // 1 to 3 adjacent office panes
        const tone = wRand() < 0.62 ? 1 : wRand() < 0.86 ? 2 : 3; // warm-amber / soft-tungsten / cool-office
        for (let k = 0; k < span && c + k < cols; k++) {
          litGrid[r * cols + (c + k)] = tone;
        }
        c += span + 1;
      } else {
        c += 1;
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    const y0 = Math.round(r * cellH);
    // Floor slab spandrel band (architectural aluminum/concrete strip between floors)
    aCtx.fillStyle = r % 4 === 0 ? '#2b3442' : '#232b37';
    aCtx.fillRect(0, y0, wSize, Math.round(cellH * 0.26));

    for (let c = 0; c < cols; c++) {
      const x0 = Math.round(c * cellW);
      const padX = Math.max(3, Math.round(cellW * 0.11));
      const padTop = Math.round(cellH * 0.28);
      const padBot = Math.max(2, Math.round(cellH * 0.08));
      const pw = Math.max(4, Math.round(cellW - padX * 2));
      const ph = Math.max(4, Math.round(cellH - padTop - padBot));

      // Smoked architectural glass pane (subtle sky/interior depth gradient)
      const gGrad = aCtx.createLinearGradient(x0 + padX, y0 + padTop, x0 + padX, y0 + padTop + ph);
      const shade = wRand();
      if (shade < 0.45) {
        gGrad.addColorStop(0.0, '#1f3045');
        gGrad.addColorStop(0.55, '#132030');
        gGrad.addColorStop(1.0, '#0c1522');
      } else if (shade < 0.80) {
        gGrad.addColorStop(0.0, '#273a50');
        gGrad.addColorStop(0.55, '#182636');
        gGrad.addColorStop(1.0, '#101a28');
      } else {
        gGrad.addColorStop(0.0, '#192636');
        gGrad.addColorStop(0.6, '#101925');
        gGrad.addColorStop(1.0, '#09101a');
      }
      aCtx.fillStyle = gGrad;
      aCtx.fillRect(x0 + padX, y0 + padTop, pw, ph);

      // Subtle glass reflection diagonal glint in daytime
      if (wRand() < 0.35) {
        aCtx.fillStyle = 'rgba(186, 214, 240, 0.08)';
        aCtx.fillRect(x0 + padX, y0 + padTop, Math.round(pw * 0.45), Math.round(ph * 0.55));
      }

      // Sparse interior office glow (visible ONLY when emissiveIntensity > 0 at Sunset/Night/Fog)
      const litType = litGrid[r * cols + c];
      if (litType > 0) {
        const bright = 0.72 + wRand() * 0.28;
        const eGrad = eCtx.createLinearGradient(x0 + padX, y0 + padTop, x0 + padX, y0 + padTop + ph);
        if (litType === 1) {
          // Warm amber office glow
          eGrad.addColorStop(0.0, `rgba(255, 206, 134, ${bright.toFixed(2)})`);
          eGrad.addColorStop(0.65, `rgba(235, 168, 86, ${(bright * 0.78).toFixed(2)})`);
          eGrad.addColorStop(1.0, `rgba(140, 88, 36, ${(bright * 0.45).toFixed(2)})`);
        } else if (litType === 2) {
          // Soft warm-white tungsten office
          eGrad.addColorStop(0.0, `rgba(255, 232, 188, ${bright.toFixed(2)})`);
          eGrad.addColorStop(0.65, `rgba(225, 198, 152, ${(bright * 0.75).toFixed(2)})`);
          eGrad.addColorStop(1.0, `rgba(128, 110, 82, ${(bright * 0.42).toFixed(2)})`);
        } else {
          // Cool fluorescent office white-blue
          eGrad.addColorStop(0.0, `rgba(202, 228, 255, ${(bright * 0.88).toFixed(2)})`);
          eGrad.addColorStop(0.65, `rgba(154, 192, 232, ${(bright * 0.68).toFixed(2)})`);
          eGrad.addColorStop(1.0, `rgba(82, 114, 152, ${(bright * 0.38).toFixed(2)})`);
        }
        eCtx.fillStyle = eGrad;
        eCtx.fillRect(x0 + padX + 1, y0 + padTop + 1, Math.max(2, pw - 2), Math.max(2, ph - 2));

        // Subtle interior venetian blind / ceiling beam shadow bar across lit window
        if (wRand() < 0.45) {
          eCtx.fillStyle = 'rgba(0, 0, 0, 0.32)';
          eCtx.fillRect(x0 + padX + 1, y0 + padTop + 1, Math.max(2, pw - 2), Math.max(2, Math.round(ph * 0.25)));
        }
      }
    }
  }

  const windowMap = new THREE.CanvasTexture(albedoCanvas);
  windowMap.colorSpace = THREE.SRGBColorSpace;
  windowMap.wrapS = THREE.RepeatWrapping;
  windowMap.wrapT = THREE.RepeatWrapping;
  windowMap.anisotropy = 4;

  const windowEmissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  windowEmissiveMap.colorSpace = THREE.SRGBColorSpace;
  windowEmissiveMap.wrapS = THREE.RepeatWrapping;
  windowEmissiveMap.wrapT = THREE.RepeatWrapping;
  windowEmissiveMap.anisotropy = 4;

  // 2. Architectural Precast Concrete & Brushed Steel Cladding Texture (256x256)
  const cSize = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = cSize;
  cCanvas.height = cSize;
  const cCtx = cCanvas.getContext('2d');
  cCtx.fillStyle = '#aeb6c2';
  cCtx.fillRect(0, 0, cSize, cSize);

  let cSeed = 4219;
  const cRand = () => {
    cSeed = (cSeed * 16807) % 2147483647;
    return (cSeed - 1) / 2147483646;
  };
  for (let row = 0; row < 8; row++) {
    const ry = row * 32;
    const tone = 166 + Math.floor((cRand() - 0.5) * 18);
    cCtx.fillStyle = `rgb(${tone}, ${tone + 4}, ${tone + 9})`;
    cCtx.fillRect(0, ry, cSize, 31);
    cCtx.fillStyle = 'rgba(28, 34, 44, 0.34)';
    cCtx.fillRect(0, ry + 31, cSize, 1);
    for (let col = 0; col < 4; col++) {
      const cx = col * 64 + (row % 2) * 32;
      cCtx.fillStyle = 'rgba(28, 34, 44, 0.22)';
      cCtx.fillRect(cx % cSize, ry, 1, 31);
    }
  }
  for (let i = 0; i < 900; i++) {
    const v = cRand() > 0.5 ? 230 : 95;
    cCtx.fillStyle = `rgba(${v},${v},${v},0.06)`;
    cCtx.fillRect(Math.floor(cRand() * cSize), Math.floor(cRand() * cSize), 2, 2);
  }
  const facadeCladdingMap = new THREE.CanvasTexture(cCanvas);
  facadeCladdingMap.colorSpace = THREE.SRGBColorSpace;
  facadeCladdingMap.wrapS = THREE.RepeatWrapping;
  facadeCladdingMap.wrapT = THREE.RepeatWrapping;
  facadeCladdingMap.anisotropy = 4;

  cachedCitySkylineTexSet = { windowMap, windowEmissiveMap, facadeCladdingMap };
  return cachedCitySkylineTexSet;
}

/**
 * Lightweight zero-dependency BufferGeometry merger for architectural box/cylinder primitives.
 * Preserves world-scaled UVs so curtain-wall windows stay crisp and non-stretched at all heights.
 */
function mergeSimpleGeometries(geometries) {
  let totalVerts = 0;
  let totalIdx = 0;
  const normalized = [];
  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i];
    if (!g || !g.attributes?.position) continue;
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const idx = g.index;
    const vCount = pos.count;
    const iCount = idx ? idx.count : vCount;
    normalized.push({ g, pos, norm, uv, idx, vCount, iCount });
    totalVerts += vCount;
    totalIdx += iCount;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;
  for (let n = 0; n < normalized.length; n++) {
    const item = normalized[n];
    positions.set(item.pos.array, vOffset * 3);
    if (item.norm) {
      normals.set(item.norm.array, vOffset * 3);
    }
    if (item.uv) {
      uvs.set(item.uv.array, vOffset * 2);
    }
    if (item.idx) {
      const arr = item.idx.array;
      for (let k = 0; k < item.iCount; k++) {
        indices[iOffset + k] = arr[k] + vOffset;
      }
    } else {
      for (let k = 0; k < item.iCount; k++) {
        indices[iOffset + k] = k + vOffset;
      }
    }
    vOffset += item.vCount;
    iOffset += item.iCount;
    item.g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Creates a translated BoxGeometry with world-meter-proportional UVs (`tileM` meters per UV repeat)
 * so building windows and cladding panels keep realistic architectural floor heights.
 */
function makeWorldUvBox(wM, hM, dM, cxM, cyM, czM, WU, tileUM = 14.0, tileVM = 36.0) {
  const geo = new THREE.BoxGeometry(wM * WU, hM * WU, dM * WU);
  const uv = geo.attributes.uv;
  const norm = geo.attributes.normal;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const pxM = pos.getX(i) / WU + cxM;
    const pyM = pos.getY(i) / WU + cyM;
    const pzM = pos.getZ(i) / WU + czM;
    if (ny > 0.7) {
      uv.setXY(i, pxM / tileUM, pzM / tileUM);
    } else if (nx > 0.7) {
      uv.setXY(i, pzM / tileUM, pyM / tileVM);
    } else {
      uv.setXY(i, pxM / tileUM, pyM / tileVM);
    }
  }
  uv.needsUpdate = true;
  geo.translate(cxM * WU, cyM * WU, czM * WU);
  return geo;
}

/**
 * Builds 4 distinct realistic metropolitan skyscraper architectural profiles synchronously
 * (base Y = 0, centered on X/Z) with podiums, setbacks, structural corner ribs, crowns & rooftop accents.
 */
function buildCitySkyscraperProfiles(WU) {
  const profiles = [];

  // PROFILE 0: Tall Stepped Smoked-Glass Financial Skyscraper (15m x 16m x 49m base, scaled up to 68m)
  {
    const glassParts = [
      makeWorldUvBox(13.6, 28.0, 14.2, 0, 5.8 + 14.0, 0, WU, 13.0, 34.0),
      makeWorldUvBox(10.6, 11.2, 11.0, 0, 33.8 + 5.6, 0, WU, 13.0, 34.0),
      makeWorldUvBox(7.8, 4.2, 8.0, 0, 45.0 + 2.1, 0, WU, 13.0, 34.0),
    ];
    const facadeParts = [
      // Grounded stone/concrete street podium
      makeWorldUvBox(15.2, 5.8, 16.0, 0, 2.9, 0, WU, 12.0, 12.0),
      // Setback terrace ledges & corner steel piers
      makeWorldUvBox(14.3, 0.9, 14.9, 0, 33.9, 0, WU, 12.0, 12.0),
      makeWorldUvBox(11.2, 0.85, 11.6, 0, 45.1, 0, WU, 12.0, 12.0),
      makeWorldUvBox(1.15, 28.2, 1.15, -6.5, 19.9, -6.8, WU, 8.0, 16.0),
      makeWorldUvBox(1.15, 28.2, 1.15, 6.5, 19.9, -6.8, WU, 8.0, 16.0),
      makeWorldUvBox(1.15, 28.2, 1.15, -6.5, 19.9, 6.8, WU, 8.0, 16.0),
      makeWorldUvBox(1.15, 28.2, 1.15, 6.5, 19.9, 6.8, WU, 8.0, 16.0),
    ];
    const trimParts = [
      // Rooftop mechanical crown & slim spire
      makeWorldUvBox(8.4, 0.8, 8.6, 0, 49.4, 0, WU, 10.0, 10.0),
      makeWorldUvBox(4.2, 2.6, 4.2, 0, 51.1, 0, WU, 10.0, 10.0),
      makeWorldUvBox(0.32, 7.2, 0.32, 0, 55.8, 0, WU, 4.0, 8.0),
    ];
    profiles.push({
      name: 'stepped_glass_tower',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 15.2, depthM: 16.0, heightM: 50.0 },
      facadeColor: 0x5c6775,
      glassTint: 0xd0deee,
      trimColor: 0x2c3645,
    });
  }

  // PROFILE 1: Brushed Architectural Concrete Corporate Tower (16.5m x 17.5m x 36m base)
  {
    const glassParts = [
      makeWorldUvBox(14.6, 22.8, 15.6, 0, 5.4 + 11.4, 0, WU, 14.0, 32.0),
      makeWorldUvBox(11.0, 6.8, 11.4, -1.2, 28.2 + 3.4, 0.8, WU, 14.0, 32.0),
    ];
    const facadeParts = [
      // Double-height concrete podium & recessed entrance cornice
      makeWorldUvBox(16.6, 5.4, 17.6, 0, 2.7, 0, WU, 12.0, 12.0),
      // Brushed architectural concrete vertical structural columns framing glass
      makeWorldUvBox(1.5, 23.2, 16.4, -6.9, 17.0, 0, WU, 10.0, 14.0),
      makeWorldUvBox(1.5, 23.2, 16.4, 6.9, 17.0, 0, WU, 10.0, 14.0),
      makeWorldUvBox(15.4, 1.1, 16.4, 0, 28.4, 0, WU, 12.0, 12.0),
      makeWorldUvBox(11.8, 1.0, 12.2, -1.2, 35.3, 0.8, WU, 12.0, 12.0),
    ];
    const trimParts = [
      // Rooftop HVAC chiller housings & parapet screen
      makeWorldUvBox(5.2, 2.4, 4.8, 2.6, 30.1, -2.8, WU, 8.0, 8.0),
      makeWorldUvBox(4.4, 2.2, 4.2, -1.2, 36.8, 0.8, WU, 8.0, 8.0),
    ];
    profiles.push({
      name: 'concrete_corporate',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 16.6, depthM: 17.6, heightM: 36.5 },
      facadeColor: 0x9aa3ae,
      glassTint: 0xc2d0de,
      trimColor: 0x454f5e,
    });
  }

  // PROFILE 2: Broad Commercial Mid-Rise & Terraced Plaza Block (18.4m x 20.4m x 24m base)
  {
    const glassParts = [
      makeWorldUvBox(17.2, 15.6, 19.0, 0, 4.8 + 7.8, 0, WU, 15.0, 30.0),
      makeWorldUvBox(13.4, 4.8, 14.4, 0.8, 20.4 + 2.4, -0.6, WU, 15.0, 30.0),
    ];
    const facadeParts = [
      makeWorldUvBox(18.4, 4.8, 20.4, 0, 2.4, 0, WU, 12.0, 10.0),
      // Horizontal architectural floor-slab spandrel bands
      makeWorldUvBox(18.0, 0.75, 19.8, 0, 10.2, 0, WU, 12.0, 10.0),
      makeWorldUvBox(18.0, 0.75, 19.8, 0, 15.4, 0, WU, 12.0, 10.0),
      makeWorldUvBox(18.0, 0.95, 19.8, 0, 20.6, 0, WU, 12.0, 10.0),
      makeWorldUvBox(14.0, 0.85, 15.0, 0.8, 25.4, -0.6, WU, 12.0, 10.0),
    ];
    const trimParts = [
      makeWorldUvBox(6.8, 2.1, 6.2, -1.6, 26.8, 1.4, WU, 8.0, 8.0),
    ];
    profiles.push({
      name: 'commercial_midrise',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 18.4, depthM: 20.4, heightM: 26.5 },
      facadeColor: 0xa6a096,
      glassTint: 0xbac7d4,
      trimColor: 0x3b424d,
    });
  }

  // PROFILE 3: Sleek Twin-Setback Anodized Steel & Curtain-Wall High-Rise (14.4m x 15.6m x 45m base)
  {
    const glassParts = [
      makeWorldUvBox(13.2, 20.5, 14.2, 0, 6.0 + 10.25, 0, WU, 12.5, 34.0),
      makeWorldUvBox(10.8, 12.5, 11.8, 0, 26.5 + 6.25, 0, WU, 12.5, 34.0),
      makeWorldUvBox(8.6, 6.2, 9.2, 0, 39.0 + 3.1, 0, WU, 12.5, 34.0),
    ];
    const facadeParts = [
      // Dark granite lobby base
      makeWorldUvBox(14.4, 6.0, 15.6, 0, 3.0, 0, WU, 10.0, 10.0),
      // Anodized steel setback frames & vertical spine fins
      makeWorldUvBox(13.8, 0.9, 14.8, 0, 26.6, 0, WU, 10.0, 10.0),
      makeWorldUvBox(11.4, 0.9, 12.4, 0, 39.1, 0, WU, 10.0, 10.0),
      makeWorldUvBox(0.95, 33.2, 14.6, 0, 22.6, 0, WU, 8.0, 16.0),
    ];
    const trimParts = [
      makeWorldUvBox(9.0, 1.1, 9.6, 0, 45.6, 0, WU, 8.0, 8.0),
      makeWorldUvBox(0.24, 5.4, 0.24, -2.2, 48.8, 0, WU, 4.0, 8.0),
      makeWorldUvBox(0.24, 4.0, 0.24, 2.2, 48.1, 0, WU, 4.0, 8.0),
    ];
    profiles.push({
      name: 'steel_curtain_highrise',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 14.4, depthM: 15.6, heightM: 46.5 },
      facadeColor: 0x4b5768,
      glassTint: 0xc8daf0,
      trimColor: 0x263140,
    });
  }

  return profiles;
}

/**
 * Generates high-detail procedural terrain albedo textures per biome so flanking ground
 * slopes have rich natural strata, moss/grass, snowpack, or wind-rippled desert sand
 * (completely eliminating flat plastic or smooth red blob ground planes).
 */
function createBiomeTerrainTexture(biome) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  let seed = 6133;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (biome.id === 'hw-canyon') {
    ctx.fillStyle = '#9c5231';
    ctx.fillRect(0, 0, size, size);
    // Sedimentary sandstone bands & desert gravel grit
    for (let y = 0; y < size; y += 8) {
      const shade = rand();
      ctx.fillStyle =
        shade < 0.35
          ? 'rgba(122, 54, 28, 0.30)'
          : shade < 0.70
            ? 'rgba(184, 108, 66, 0.26)'
            : 'rgba(210, 148, 104, 0.18)';
      ctx.fillRect(0, y, size, 4 + Math.floor(rand() * 8));
    }
    for (let i = 0; i < 6000; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(65, 30, 15, 0.24)' : 'rgba(232, 178, 134, 0.16)';
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2 + Math.floor(rand() * 3), 2);
    }
  } else if (biome.id === 'hw-pine') {
    ctx.fillStyle = '#2d4d2c';
    ctx.fillRect(0, 0, size, size);
    // Layered alpine moss, pine-needle loam, and rocky earth patches
    for (let i = 0; i < 900; i++) {
      const r = 6 + rand() * 22;
      ctx.fillStyle =
        rand() > 0.52
          ? 'rgba(54, 92, 46, 0.24)'
          : rand() > 0.25
            ? 'rgba(34, 58, 30, 0.28)'
            : 'rgba(92, 74, 50, 0.20)';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 5500; i++) {
      ctx.fillStyle = rand() > 0.45 ? 'rgba(95, 132, 68, 0.22)' : 'rgba(24, 38, 22, 0.26)';
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 4);
    }
  } else if (biome.id === 'hw-snow') {
    ctx.fillStyle = '#e6eef7';
    ctx.fillRect(0, 0, size, size);
    // Wind-sculpted snow drifts & pale glacier blue shadow ripples
    for (let y = 0; y < size; y += 14) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(186, 206, 228, 0.26)' : 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(0, y, size, 6 + Math.floor(rand() * 10));
    }
    for (let i = 0; i < 3800; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.40)' : 'rgba(148,163,184,0.16)';
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 3, 2);
    }
  } else if (biome.id === 'hw-desert') {
    ctx.fillStyle = '#cfa063';
    ctx.fillRect(0, 0, size, size);
    // Wind-blown Mojave golden sand ripples & dry scrub gravel
    for (let y = 0; y < size; y += 10) {
      ctx.fillStyle = y % 20 === 0 ? 'rgba(168, 114, 58, 0.22)' : 'rgba(242, 208, 152, 0.22)';
      ctx.fillRect(0, y, size, 5);
    }
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(130, 88, 44, 0.22)' : 'rgba(248, 224, 178, 0.18)';
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
    }
  } else {
    // hw-city dark textured urban concrete/asphalt verge
    ctx.fillStyle = '#242b36';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.20)';
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 3, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds high-craft 2-tier 13-frond V-section pinnate tropical coastal palm geometries
 * (matching our upgraded Marina rooftop palms) scaled into highway World Units.
 */
function buildHighwayCoastalPalmGeometries(WU) {
  const height = 8.4 * WU;
  const trunkCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.42 * WU, height * 0.52, 0.14 * WU),
    new THREE.Vector3(1.15 * WU, height, 0)
  );
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 14, 0.26 * WU, 7, false);
  const posAttr = trunkGeo.attributes.position;
  const trunkColors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const vy = posAttr.getY(i);
    const t = Math.min(1, Math.max(0, vy / height));
    const ringSwell = 1.0 + Math.sin(t * Math.PI * 18.0) * 0.06;
    const scale = (1.32 - t * 0.72) * ringSwell;
    const cx = 1.15 * WU * t * t + 0.84 * WU * (1 - t) * t;
    posAttr.setX(i, cx + (posAttr.getX(i) - cx) * scale);
    posAttr.setZ(i, posAttr.getZ(i) * scale);

    const ringShade = 0.85 + 0.15 * Math.cos(t * Math.PI * 18.0);
    const heightShade = 0.80 + 0.24 * t;
    const c = ringShade * heightShade;
    trunkColors[i * 3] = c;
    trunkColors[i * 3 + 1] = c * 0.95;
    trunkColors[i * 3 + 2] = c * 0.88;
  }
  trunkGeo.setAttribute('color', new THREE.BufferAttribute(trunkColors, 3));
  trunkGeo.computeVertexNormals();

  const positions = [];
  const colors = [];
  const indices = [];
  const crownOrigin = new THREE.Vector3(1.15 * WU, height - 0.1 * WU, 0);

  const tiers = [
    { count: 8, yawOffset: 0.0, lenBase: 3.9 * WU, droopBase: 2.05 * WU, archBase: 1.15 * WU, widthBase: 0.74 * WU, shade: 0.92 },
    { count: 5, yawOffset: 0.39, lenBase: 2.9 * WU, droopBase: 1.0 * WU, archBase: 1.50 * WU, widthBase: 0.62 * WU, shade: 1.08 },
  ];

  const segsPerFrond = 7;
  for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
    const tier = tiers[tierIdx];
    for (let f = 0; f < tier.count; f++) {
      const yaw = (f / tier.count) * Math.PI * 2 + tier.yawOffset + (f % 2 === 0 ? 0.09 : -0.07);
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const frondLen = tier.lenBase + (f % 3) * 0.34 * WU;
      const droopDrop = tier.droopBase + (f % 2) * 0.28 * WU;
      const archPeak = tier.archBase;
      const maxHalfW = tier.widthBase;

      const baseVertexIndex = positions.length / 3;
      for (let s = 0; s <= segsPerFrond; s++) {
        const t = s / segsPerFrond;
        const r = t * frondLen;
        const yOff = Math.sin(t * Math.PI * 0.92) * archPeak - t * t * droopDrop;
        const serration = s === 0 || s === segsPerFrond ? 1.0 : s % 2 === 1 ? 1.14 : 0.82;
        const widthEnv = Math.sin(Math.pow(t, 0.62) * Math.PI) * serration;
        const hw = maxHalfW * widthEnv;

        const lx = crownOrigin.x + cosY * r;
        const ly = crownOrigin.y + yOff;
        const lz = crownOrigin.z + sinY * r;
        const px = -sinY;
        const pz = cosY;

        positions.push(lx - px * hw, ly - hw * 0.30, lz - pz * hw);
        positions.push(lx, ly + hw * 0.16, lz);
        positions.push(lx + px * hw, ly - hw * 0.30, lz + pz * hw);

        const tipSun = (0.78 + 0.28 * Math.sin(t * Math.PI)) * tier.shade;
        colors.push(tipSun * 0.80, tipSun * 0.96, tipSun * 0.76);
        colors.push(tipSun * 1.18, tipSun * 1.24, tipSun * 0.90);
        colors.push(tipSun * 0.80, tipSun * 0.96, tipSun * 0.76);
      }

      for (let s = 0; s < segsPerFrond; s++) {
        const r0 = baseVertexIndex + s * 3;
        const r1 = baseVertexIndex + (s + 1) * 3;
        indices.push(r0, r1, r0 + 1);
        indices.push(r0 + 1, r1, r1 + 1);
        indices.push(r0 + 1, r1 + 1, r0 + 2);
        indices.push(r0 + 2, r1 + 1, r1 + 2);
      }
    }
  }

  const crownGeo = new THREE.BufferGeometry();
  crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  crownGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  crownGeo.setIndex(indices);
  crownGeo.computeVertexNormals();

  return { trunkGeo, crownGeo };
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

  // Evict & dispose any cached GLB packs from previously played biomes before loading this biome
  evictUnusedBiomePacks(biomeKey);
  preloadHighwayEnvironmentPacks(biomeKey);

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
  // 1. PER-BIOME CINEMATIC ATMOSPHERIC SKY DOME (Dawn/Day/Sunset/Night)
  // -------------------------------------------------------------------------
  const initPal = getBiomeTodPalette(biomeKey, currentTimeOfDay);
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(initPal.zenith) },
    uMidColor: { value: new THREE.Color(initPal.mid) },
    uHorizonColor: { value: new THREE.Color(initPal.horizon) },
    uFogColor: { value: new THREE.Color(initPal.fogColor) },
    uSunGlowColor: { value: new THREE.Color(initPal.sunGlow) },
    uCloudColor: { value: new THREE.Color(initPal.cloudCol) },
    uSunDir: { value: new THREE.Vector3(...initPal.sunDir).normalize() },
    uTime: { value: 0.0 },
    uStarStrength: { value: currentTimeOfDay === 'night' ? 1.0 : 0.0 },
    uMistStrength: { value: initPal.mistStrength ?? 0.28 },
    uCloudCover: { value: initPal.cloudCover ?? 0.52 },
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
        uniform vec3 uFogColor;
        uniform vec3 uSunGlowColor;
        uniform vec3 uCloudColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uStarStrength;
        uniform float uMistStrength;
        uniform float uCloudCover;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float smoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        // Rotated 4-octave FBM completely eliminates grid/diagonal streak artifacts
        const mat2 mRot = mat2(0.80, -0.60, 0.60, 0.80);
        float fbmClouds(vec2 p) {
          float v = 0.0;
          float amp = 0.52;
          for (int i = 0; i < 4; i++) {
            v += amp * smoothNoise(p);
            p = mRot * p * 2.04 + vec2(17.3, 11.7);
            amp *= 0.48;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float y = clamp(dir.y, 0.0, 1.0);
          vec3 skyCol = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, y));
          skyCol = mix(skyCol, uZenithColor, smoothstep(0.24, 0.90, y));

          // Sun disk & smooth atmospheric Rayleigh/Mie halo (attenuated under overcast winter cloud cover)
          vec3 sDir = normalize(uSunDir);
          float sunDot = max(0.0, dot(dir, sDir));
          float overcastDamp = mix(1.0, 0.32, smoothstep(0.62, 0.90, uCloudCover));
          skyCol += uSunGlowColor * (pow(sunDot, 10.0) * 0.28 + pow(sunDot, 64.0) * 0.36 + smoothstep(0.9965, 0.9996, sunDot) * 0.95) * overcastDamp;

          // Soft volumetric multi-octave FBM clouds scaled by per-biome cloud cover
          if (y > 0.02) {
            float domeProj = 1.0 / (y + 0.46);
            vec2 cloudUv = dir.xz * domeProj * 1.32 + vec2(uTime * 0.0045, -uTime * 0.0030);
            float warp = fbmClouds(cloudUv * 0.82);
            float n = fbmClouds(cloudUv * 1.58 + vec2(warp * 0.42, -warp * 0.32));
            float lowEdge = mix(0.62, 0.28, clamp(uCloudCover, 0.0, 1.0));
            float highEdge = mix(0.84, 0.64, clamp(uCloudCover, 0.0, 1.0));
            float cloudDensity = smoothstep(lowEdge, highEdge, n);
            float heightFade = smoothstep(0.02, 0.18, y) * (1.0 - smoothstep(0.76, 0.98, y));
            float cloudMask = cloudDensity * heightFade;

            float silverLining = pow(sunDot, 6.0) * 0.24 * overcastDamp;
            vec3 shadedCloud = mix(uCloudColor * 0.86, uCloudColor + uSunGlowColor * silverLining, smoothstep(lowEdge, highEdge, n));
            skyCol = mix(skyCol, shadedCloud, cloudMask * mix(0.55, 0.84, uCloudCover));
          }

          // Crisp stars at Night
          if (uStarStrength > 0.01 && y > 0.10) {
            vec2 starUv = floor(dir.xz / (y + 0.32) * 160.0);
            float sVal = hash21(starUv);
            if (sVal > 0.994) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + sVal * 90.0);
              skyCol += vec3(0.88, 0.94, 1.0) * twinkle * uStarStrength * smoothstep(0.10, 0.32, y);
            }
          }

          // Seamless atmospheric horizon haze veil matching scene FogExp2 1:1 with zero hard seam
          float lowerMist = pow(1.0 - smoothstep(0.0, 0.28, max(dir.y, 0.0)), 1.6) * max(0.35, uMistStrength);
          skyCol = mix(skyCol, uHorizonColor, lowerMist * 0.65);
          float fogBand = 1.0 - smoothstep(0.005, 0.14, max(dir.y, 0.0));
          skyCol = mix(skyCol, uFogColor, clamp(fogBand * 0.94, 0.0, 1.0));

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
  // 2. HIGH-CRAFT PBR HIGHWAY MATERIALS (Cached CanvasTextures per Biome)
  // -------------------------------------------------------------------------
  const sharedTexSet = getCachedSharedHighwayTextures();
  const biomeTexSet = getCachedBiomeHighwayTextures(biome);
  const asphaltTex = biomeTexSet.asphaltTex;
  const asphaltRoughTex = biomeTexSet.asphaltRoughTex;
  const asphaltNormalTex = biomeTexSet.asphaltNormalTex;

  // Crisp dark tarmac grain with procedural normalMap + roughnessMap + balanced envMapIntensity (~0.38)
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xffffff),
      map: asphaltTex,
      roughnessMap: asphaltRoughTex,
      normalMap: asphaltNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: biome.asphaltRoughness,
      metalness: biome.asphaltMetalness,
      envMapIntensity: 0.38,
    })
  );

  // Master roadGeo reference for RealWorldMapBuilder API compatibility
  const masterRoadGeo = trackGeo(new THREE.PlaneGeometry(roadWidthWu, CHUNK_LEN_WU, 1, 1));
  masterRoadGeo.rotateX(-Math.PI / 2);

  const concreteTex = sharedTexSet.concreteTex;
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xd5dde8),
      map: concreteTex,
      roughness: 0.72,
      metalness: 0.08,
    })
  );

  const guardrailTex = sharedTexSet.guardrailTex;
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

  const biomeTerrainTex = biomeTexSet.biomeTerrainTex;
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xffffff),
      map: biomeTerrainTex,
      roughness: biome.id === 'hw-snow' ? 0.58 : 0.90,
      metalness: biome.id === 'hw-snow' ? 0.06 : 0.02,
      envMapIntensity: biome.id === 'hw-snow' ? 0.35 : 0.22,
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

  // Realistic sunlit coastal blue-green ocean shader material for 'hw-coastal'
  const waterUniforms = {
    uTime: { value: 0.0 },
    uDeepColor: { value: new THREE.Color(0x0c4266) },
    uShallowColor: { value: new THREE.Color(0x1b7a8c) },
    uFoamColor: { value: new THREE.Color(0xdcecf2) },
    uSunColor: { value: new THREE.Color(0xfff5e0) },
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
        uniform vec3 uFoamColor;
        uniform vec3 uSunColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          float distFromRoad = abs(vWorldPos.x);
          float coastalBlend = 1.0 - smoothstep(0.04, 0.26, distFromRoad);
          float w1 = sin(vWorldPos.z * 92.0 + uTime * 2.1 + vWorldPos.x * 28.0) * 0.5 + 0.5;
          float w2 = cos(vWorldPos.x * 74.0 - uTime * 1.65 + vWorldPos.z * 48.0) * 0.5 + 0.5;
          float w3 = sin((vWorldPos.x - vWorldPos.z) * 145.0 + uTime * 2.8) * 0.5 + 0.5;
          float shimmer = smoothstep(0.76, 0.98, w1 * w2 * 0.8 + w3 * 0.25);
          vec3 col = mix(uDeepColor, uShallowColor, clamp(coastalBlend * 0.72 + w1 * 0.28, 0.0, 1.0));
          // Subtle shoreline foam crest along the seawall edge
          float foamBand = (1.0 - smoothstep(0.041, 0.056, distFromRoad)) * smoothstep(0.35, 0.85, w2);
          col = mix(col, uFoamColor, foamBand * 0.55);
          col += uSunColor * shimmer * 0.52;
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

  // Steep, multi-layered textured roadside embankments starting strictly outside |X| >= 13.0m!
  // Periodic along CHUNK_LEN_M (120m) so adjacent recycled chunks stitch with zero seam!
  const FLANK_WIDTH_M = 210.0;
  const FLANK_START_OFFSET_M = roadHalfWidthM + 3.4 - 0.5; // ~11.9m from road center

  function sampleFlankTerrainHeightM(distFromFlankEdgeM, zCoord, sideSign = 1, isChunkLocalZ = false) {
    const dM = Math.max(0.0, distFromFlankEdgeM);
    // Keep terrain 100% flat through |X| <= 14.1m (dM <= 2.2m) so no embankment ever intrudes into ±13.0m!
    const steepRamp = THREE.MathUtils.smoothstep(dM, 2.2, 42.0);
    const midRamp = THREE.MathUtils.smoothstep(dM, 14.0, 95.0);
    const farRamp = THREE.MathUtils.smoothstep(dM, 45.0, 185.0);

    // Align world-space prop Z queries with the `-CHUNK_LEN_WU * 0.5` recycled chunk center offset
    // so every roadside prop sits 100% flush on terrain height with zero floating or sinking!
    const alignedZ = isChunkLocalZ ? zCoord : zCoord + CHUNK_LEN_WU * 0.5;
    const zPhase = (alignedZ / CHUNK_LEN_WU) * Math.PI * 2.0;
    const sBias = sideSign < 0 ? 0.0 : 1.7;
    const ridgeA = Math.sin(zPhase + dM * 0.065 + sBias) * 0.5 + 0.5;
    const ridgeB = Math.cos(zPhase * 2.0 - dM * 0.095 + sBias * 1.4) * 0.5 + 0.5;
    const crag = ridgeA * 0.65 + ridgeB * 0.35;

    if (biome.id === 'hw-canyon') {
      // Steep terraced sedimentary canyon gorge walls rising sharply to 24m–44m
      const rawH = steepRamp * (12.0 + crag * 10.5) + midRamp * (14.0 + ridgeA * 8.5) + farRamp * (10.0 + ridgeB * 6.0);
      // Subtle sedimentary cliff bench terracing
      const terrace = Math.floor(rawH / 5.5) * 5.5 + THREE.MathUtils.smoothstep(rawH % 5.5, 0.0, 5.5) * 5.5;
      return THREE.MathUtils.lerp(rawH, terrace, 0.38);
    }
    if (biome.id === 'hw-snow') {
      // Dramatic alpine snow pass embankments rising steeply to 18m–38m
      return (
        steepRamp * (7.5 + crag * 6.5) +
        midRamp * (12.5 + ridgeA * 9.0) +
        farRamp * (11.0 + ridgeB * 7.5)
      );
    }
    if (biome.id === 'hw-pine') {
      // Steep mossy alpine timberline valley walls rising to 16m–34m
      return (
        steepRamp * (6.2 + crag * 5.2) +
        midRamp * (11.5 + ridgeA * 7.5) +
        farRamp * (9.5 + ridgeB * 6.5)
      );
    }
    if (biome.id === 'hw-desert') {
      // Sculpted Mojave desert embankments, sand ridges & mesas rising to 9m–22m
      return (
        steepRamp * (3.2 + crag * 3.8) +
        midRamp * (6.8 + ridgeA * 6.0) +
        farRamp * (6.5 + ridgeB * 4.5)
      );
    }
    if (biome.id === 'hw-city') {
      // Grounded urban concrete plaza + subtle outer highway sound-berm
      return THREE.MathUtils.smoothstep(dM, 26.0, 90.0) * 1.8;
    }
    return 0.0;
  }

  function createSideTerrainGeometry(sideSign) {
    const flankWidthWu = FLANK_WIDTH_M * WU;
    const g = trackGeo(new THREE.PlaneGeometry(flankWidthWu, CHUNK_LEN_WU, 28, 16));
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const colBase = new THREE.Color(
      biome.id === 'hw-snow'
        ? 0xeef5fc
        : biome.id === 'hw-canyon'
          ? 0xd48e66
          : biome.id === 'hw-pine'
            ? 0x7d9973
            : biome.id === 'hw-desert'
              ? 0xe2c391
              : 0xbac4d0
    );
    const colSlope = new THREE.Color(
      biome.id === 'hw-snow'
        ? 0xc4d4e4
        : biome.id === 'hw-canyon'
          ? 0xa35130
          : biome.id === 'hw-pine'
            ? 0x4b6944
            : biome.id === 'hw-desert'
              ? 0xc99658
              : 0x9aa6b5
    );
    const colCrest = new THREE.Color(
      biome.id === 'hw-snow'
        ? 0xf4f8fc
        : biome.id === 'hw-canyon'
          ? 0xdca47a
          : biome.id === 'hw-pine'
            ? 0x6f8c63
            : biome.id === 'hw-desert'
              ? 0xebd1a4
              : 0xb4bfcc
    );
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const distFromEdgeWu =
        sideSign < 0 ? flankWidthWu * 0.5 - lx : lx + flankWidthWu * 0.5;
      const distFromEdgeM = distFromEdgeWu / WU;
      const hM = sampleFlankTerrainHeightM(distFromEdgeM, lz, sideSign, true);

      pos.setY(i, hM * WU);

      const heightNorm = THREE.MathUtils.clamp(hM / 34.0, 0.0, 1.0);
      const strataBand = 0.5 + 0.5 * Math.sin(hM * 1.15);
      if (heightNorm < 0.45) {
        tmp.copy(colBase).lerp(colSlope, heightNorm / 0.45);
      } else {
        tmp.copy(colSlope).lerp(colCrest, (heightNorm - 0.45) / 0.55);
      }
      if (biome.id === 'hw-canyon' || biome.id === 'hw-desert') {
        tmp.multiplyScalar(0.86 + strataBand * 0.22);
      } else if (biome.id === 'hw-snow') {
        tmp.multiplyScalar(0.92 + strataBand * 0.10);
      } else {
        tmp.multiplyScalar(0.88 + strataBand * 0.16);
      }
      colors[i * 3 + 0] = Math.min(1.0, tmp.r);
      colors[i * 3 + 1] = Math.min(1.0, tmp.g);
      colors[i * 3 + 2] = Math.min(1.0, tmp.b);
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

  // Crisp concrete metropolitan sidewalks for `hw-city` (extending from |X|=11.4m out to |X|=36.0m)
  const citySidewalkWidthWu = 24.6 * WU;
  const citySidewalkHeightWu = 0.20 * WU;
  const citySidewalkGeo =
    biome.id === 'hw-city'
      ? trackGeo(new THREE.BoxGeometry(citySidewalkWidthWu, citySidewalkHeightWu, CHUNK_LEN_WU))
      : null;
  const citySidewalkMat =
    biome.id === 'hw-city'
      ? trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(0x9ca6b4),
            map: concreteTex,
            roughness: 0.80,
            metalness: 0.06,
            envMapIntensity: 0.28,
          })
        )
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

      if (citySidewalkGeo && citySidewalkMat) {
        const sidewalkCenterX = 11.4 * WU + citySidewalkWidthWu * 0.5;
        const sidewalkY = BASE_GROUND_Y + citySidewalkHeightWu * 0.42;
        const leftWalk = new THREE.Mesh(citySidewalkGeo, citySidewalkMat);
        leftWalk.position.set(-sidewalkCenterX, sidewalkY, 0);
        leftWalk.receiveShadow = true;
        cg.add(leftWalk);

        const rightWalk = new THREE.Mesh(citySidewalkGeo, citySidewalkMat);
        rightWalk.position.set(sidewalkCenterX, sidewalkY, 0);
        rightWalk.receiveShadow = true;
        cg.add(rightWalk);
      }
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

  const ROAD_CORRIDOR_CLEARANCE_M = 13.0;
  const _clearanceBox = new THREE.Box3();
  const _clearanceMat = new THREE.Matrix4();
  const _clearancePos = new THREE.Vector3();
  const _clearanceScale = new THREE.Vector3();
  const _clearanceQuat = new THREE.Quaternion();
  const _clearanceEuler = new THREE.Euler();

  function computeLocalBoundingBox(partsOrGeo) {
    const combined = new THREE.Box3();
    if (!partsOrGeo) return combined;
    if (Array.isArray(partsOrGeo)) {
      for (let i = 0; i < partsOrGeo.length; i++) {
        const g = partsOrGeo[i]?.geometry;
        if (!g) continue;
        if (!g.boundingBox) g.computeBoundingBox();
        if (g.boundingBox) combined.union(g.boundingBox);
      }
    } else if (partsOrGeo.isBufferGeometry) {
      if (!partsOrGeo.boundingBox) partsOrGeo.computeBoundingBox();
      if (partsOrGeo.boundingBox) combined.copy(partsOrGeo.boundingBox);
    }
    return combined;
  }

  /**
   * Hard post-scale world-space Box3 road-clearance guard across ALL straight highways:
   * guarantees NO roadside prop ever intrudes inside `-minClearanceM <= X <= +minClearanceM`
   * after applying its final rotation and scale!
   */
  function enforceRoadClearanceOnPlacements(localBox, placements, minClearanceM = ROAD_CORRIDOR_CLEARANCE_M) {
    if (!localBox || localBox.isEmpty() || !Array.isArray(placements) || placements.length === 0) {
      return;
    }
    const minClearanceWu = minClearanceM * WU;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      _clearancePos.set(p.x, p.y, 0);
      _clearanceEuler.set(p.rx || 0, p.ry || 0, p.rz || 0);
      _clearanceQuat.setFromEuler(_clearanceEuler);
      _clearanceScale.set(p.sx || 1, p.sy || 1, p.sz || 1);
      _clearanceMat.compose(_clearancePos, _clearanceQuat, _clearanceScale);

      _clearanceBox.copy(localBox).applyMatrix4(_clearanceMat);
      if (p.x >= 0) {
        if (_clearanceBox.min.x < minClearanceWu) {
          p.x += minClearanceWu - _clearanceBox.min.x;
        }
      } else if (_clearanceBox.max.x > -minClearanceWu) {
        p.x -= _clearanceBox.max.x + minClearanceWu;
      }
    }
  }

  function wrapZAroundAnchor(baseZ, anchorZ) {
    const rel = baseZ - (anchorZ + BEHIND_OFFSET_WU);
    const wrappedRel =
      (((rel % TOTAL_WINDOW_WU) + TOTAL_WINDOW_WU) % TOTAL_WINDOW_WU) - TOTAL_WINDOW_WU;
    return anchorZ + BEHIND_OFFSET_WU + wrappedRel;
  }

  function registerWrappedInstances(
    instMesh,
    placements,
    _defaultCastShadow = false,
    clearanceOpts = null
  ) {
    const exemptOverhead = Boolean(clearanceOpts && clearanceOpts.exemptOverhead);
    if (!exemptOverhead && instMesh && instMesh.geometry) {
      const minClearanceM =
        clearanceOpts && typeof clearanceOpts.minClearanceM === 'number'
          ? clearanceOpts.minClearanceM
          : ROAD_CORRIDOR_CLEARANCE_M;
      const localBox = computeLocalBoundingBox(instMesh.geometry);
      enforceRoadClearanceOnPlacements(localBox, placements, minClearanceM);
    }

    // CRITICAL FIX: Dynamic wrapped instances move along -Z every frame as the car drives down the
    // 2400m straight highway. Leaving `frustumCulled = true` causes Three.js to cull the entire
    // InstancedMesh against its stale Z=0 bounding sphere!
    instMesh.frustumCulled = false;
    instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Keep shadow pass strictly off ALL roadside environment InstancedMesh batches for mobile GPU budget
    instMesh.castShadow = false;
    instMesh.receiveShadow = false;
    landmarksGroup.add(instMesh);
    wrappedInstancedEntries.push({ instMesh, placements, defaultCastShadow: false });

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

  function registerNormalizedGlbAssembly(
    parts,
    placements,
    _castShadow = false,
    clearanceOpts = null
  ) {
    if (isDisposed || !parts || parts.length === 0 || !placements || placements.length === 0) {
      return [];
    }
    const exemptOverhead = Boolean(clearanceOpts && clearanceOpts.exemptOverhead);
    if (!exemptOverhead) {
      const minClearanceM =
        clearanceOpts && typeof clearanceOpts.minClearanceM === 'number'
          ? clearanceOpts.minClearanceM
          : ROAD_CORRIDOR_CLEARANCE_M;
      const assemblyBox = computeLocalBoundingBox(parts);
      enforceRoadClearanceOnPlacements(assemblyBox, placements, minClearanceM);
    }

    const createdMeshes = [];
    const pal = getBiomeTodPalette(biomeKey, currentTimeOfDay);
    const seenEmissiveMats = new Set();
    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const part = parts[pIdx];
      const mat = part.material;
      if (part.isEmissive && mat && !seenEmissiveMats.has(mat)) {
        seenEmissiveMats.add(mat);
        const isCityWindows = part.partTag === 'city_windows';
        const activeIntensity =
          part.partTag === 'tunnel_lights'
            ? 2.1
            : part.partTag === 'street_lamp_glass'
              ? pal.lampIntensity || 1.45
              : isCityWindows
                ? 1.32
                : 0.95;
        const duskIntensity = isCityWindows ? 0.72 : activeIntensity;
        const dayIntensity =
          part.partTag === 'tunnel_lights'
            ? 0.95
            : part.partTag === 'street_lamp_glass'
              ? 0.0
              : isCityWindows
                ? 0.04
                : 0.08;
        mat.emissiveIntensity =
          currentTimeOfDay === 'night'
            ? activeIntensity
            : pal.lightsActive
              ? duskIntensity
              : dayIntensity;
        reactiveEmissiveMaterials.push({
          mat,
          activeIntensity,
          duskIntensity,
          dayIntensity,
          partTag: part.partTag || 'default',
        });
      }
      const inst = new THREE.InstancedMesh(part.geometry, mat, placements.length);
      inst.castShadow = false;
      inst.receiveShadow = false;
      // Placements already passed unified assembly-level Box3 clearance above
      registerWrappedInstances(inst, placements, false, { exemptOverhead: true });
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
      false,
      { exemptOverhead: true }
    );
    registerWrappedInstances(
      new THREE.InstancedMesh(delineatorGeo, delineatorMat, delineatorPlacements.length),
      delineatorPlacements,
      false,
      { exemptOverhead: true }
    );
  }

  // --- 4A. MONUMENTAL ARCH BRIDGES (`bridge_road.glb` ONLY on `hw-canyon` & `hw-coastal`) ---
  // Scaled to 44.5m outer width (~20.6m clear inner bore) so cables & towers stay 100% outside our 18m lanes!
  // Completely removed from `hw-desert` and `hw-snow`!
  if (biome.id === 'hw-canyon' || biome.id === 'hw-coastal') {
    const bridgeZPositions = [-175.0 * WU, -775.0 * WU];
    const archPlacements = bridgeZPositions.map((baseZ) => ({
      x: 0,
      y: BASE_GROUND_Y,
      z: baseZ,
      rx: 0,
      ry: 0,
      rz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
    }));

    loadNormalizedBridgeRoadPack().then((pack) => {
      if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
      registerNormalizedGlbAssembly(pack.parts, archPlacements, true, { exemptOverhead: true });
    });
  }

  // --- 4B. HIGHWAY OVERHEAD SIGN GANTRIES ---
  if (biome.hasSignGantries) {
    const gantrySteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.36,
        metalness: 0.78,
      })
    );
    const signBoardTex = biomeTexSet.signBoardTex || trackTex(createHighwayGantrySignTexture(biome));
    const signBoardMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: signBoardTex,
        roughness: 0.64,
        metalness: 0.04,
        envMapIntensity: 0.20,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signBoardTex,
        // Clamped night/dusk self-illumination so METRO EXPY blue sign stays razor-sharp (never blows out white!)
        emissiveIntensity:
          currentTimeOfDay === 'night' ? 0.18 : initPal.lightsActive ? 0.12 : 0.0,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: signBoardMat,
      activeIntensity: 0.18,
      duskIntensity: 0.12,
      dayIntensity: 0.0,
      partTag: 'highway_signboard',
    });

    // Widen gantry span so support posts sit strictly outside -13.0m .. +13.0m (±13.6m!)
    const gantrySpanW = roadWidthWu + 9.2 * WU;
    const gantryH = 6.8 * WU;
    // Place 4 well-spaced gantries cleanly clear of `hw-city` overpasses (-240m, -840m)
    const gantryZList = [-105.0 * WU, -395.0 * WU, -685.0 * WU, -995.0 * WU];

    const postGeo = trackGeo(new THREE.CylinderGeometry(0.24 * WU, 0.28 * WU, gantryH, 8));
    const beamGeo = trackGeo(new THREE.BoxGeometry(gantrySpanW, 0.45 * WU, 0.45 * WU));
    const boardGeo = trackGeo(new THREE.BoxGeometry(roadWidthWu * 0.76, 2.1 * WU, 0.18 * WU));

    const postPlacements = [];
    const beamPlacements = [];
    const boardPlacements = [];

    for (let g = 0; g < gantryZList.length; g++) {
      const gz = gantryZList[g];
      postPlacements.push(
        { x: -(gantrySpanW * 0.5), y: BASE_GROUND_Y + gantryH * 0.5, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
        { x: gantrySpanW * 0.5, y: BASE_GROUND_Y + gantryH * 0.5, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }
      );
      beamPlacements.push({ x: 0, y: BASE_GROUND_Y + gantryH - 0.3 * WU, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
      boardPlacements.push({ x: 0, y: BASE_GROUND_Y + gantryH - 0.45 * WU, z: gz + 0.15 * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
    }

    registerWrappedInstances(new THREE.InstancedMesh(postGeo, gantrySteelMat, postPlacements.length), postPlacements, false, { minClearanceM: 13.0 });
    registerWrappedInstances(new THREE.InstancedMesh(beamGeo, gantrySteelMat, beamPlacements.length), beamPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(boardGeo, signBoardMat, boardPlacements.length), boardPlacements, false, { exemptOverhead: true });
  }

  // --- 4C. HIGHWAY STREETLIGHTS (Instant Cobra-Head Poles on `hw-city`, Photogrammetry on others) ---
  let lampFixtureMat = null;
  let lampPoolMat = null;
  const isCityLampBiome = biome.id === 'hw-city';
  const isCoolLightBiome = biome.id === 'hw-snow';
  const softLampPoolTex = isCoolLightBiome
    ? sharedTexSet.coolLampPoolTex
    : sharedTexSet.warmLampPoolTex;

  if (biome.hasStreetlights) {
    const isNightInit = currentTimeOfDay === 'night';
    const isWarmPoolActive = isCityLampBiome
      ? currentTimeOfDay === 'night' || currentTimeOfDay === 'sunset' || currentTimeOfDay === 'dawn'
      : isNightInit;
    const initPoolOpacity = isCityLampBiome
      ? currentTimeOfDay === 'night'
        ? 0.17
        : currentTimeOfDay === 'sunset'
          ? 0.11
          : currentTimeOfDay === 'dawn'
            ? 0.10
            : 0.0
      : isNightInit
        ? 0.10
        : 0.0;

    lampPoolMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: softLampPoolTex,
        color: isCityLampBiome ? 0xffdfa3 : isCoolLightBiome ? 0xdbeafe : 0xfef3c7,
        transparent: true,
        opacity: initPoolOpacity,
        visible: isWarmPoolActive,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    const poolGeo = trackGeo(new THREE.PlaneGeometry(10.2 * WU, 13.0 * WU));
    poolGeo.rotateX(-Math.PI / 2);

    const lampSpacingWu = isCityLampBiome
      ? 60.0 * WU
      : biome.id === 'hw-coastal'
        ? 88.0 * WU
        : 86.0 * WU;
    const numRows = Math.floor(TOTAL_WINDOW_WU / lampSpacingWu);
    const lampGlbPlacements = [];
    const poolPlacements = [];

    // Place streetlamp poles cleanly outside guardrails (|X| >= 12.8m -> ±13.15m on sidewalks/shoulders)
    const poleOffsetX = roadHalfWidthWu + 4.15 * WU;
    const lampBaseY = isCityLampBiome ? BASE_GROUND_Y + citySidewalkHeightWu * 0.90 : BASE_GROUND_Y;

    for (let r = 0; r < numRows; r++) {
      const lz = -r * lampSpacingWu - (biome.id === 'hw-coastal' ? 2.0 * WU : 12.0 * WU);
      // Skip streetlamps directly colliding with hw-city concrete overpass piers (-240m, -840m)
      if (isCityLampBiome) {
        const lzM = lz / WU;
        if (Math.abs(lzM - -240.0) < 18.0 || Math.abs(lzM - -840.0) < 18.0) {
          continue;
        }
      }
      for (const side of [-1, 1]) {
        lampGlbPlacements.push({
          x: side * poleOffsetX,
          y: lampBaseY,
          z: lz,
          rx: 0,
          ry: side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        poolPlacements.push({
          x: side * (roadHalfWidthWu * 0.56),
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

    registerWrappedInstances(
      new THREE.InstancedMesh(poolGeo, lampPoolMat, poolPlacements.length),
      poolPlacements,
      false,
      { exemptOverhead: true }
    );

    if (isCityLampBiome) {
      // Synchronous Frame-0 Modern Highway Cobra-Head Streetlights (Zero pop-in, <3.5K tris total!)
      // Built in local space facing +Z (ry = +PI/2 on left side points cantilever +X toward road;
      // ry = -PI/2 on right side points cantilever -X toward road).
      const poleHeightM = 9.2;
      const armReachM = 2.75;
      const mastParts = [];
      const basePlinth = new THREE.CylinderGeometry(0.28 * WU, 0.36 * WU, 0.55 * WU, 8);
      basePlinth.translate(0, 0.275 * WU, 0);
      mastParts.push(basePlinth);

      const mastCyl = new THREE.CylinderGeometry(0.11 * WU, 0.19 * WU, poleHeightM * WU, 8);
      mastCyl.translate(0, (poleHeightM * 0.5 + 0.35) * WU, 0);
      mastParts.push(mastCyl);

      // Swept cantilever arm extending toward road (+Z in local pole space)
      const armBar = new THREE.BoxGeometry(0.14 * WU, 0.14 * WU, armReachM * WU);
      armBar.rotateX(-0.14);
      armBar.translate(0, (poleHeightM + 0.35 + 0.18) * WU, (armReachM * 0.5) * WU);
      mastParts.push(armBar);

      // Cobra-head aluminum housing
      const headShell = new THREE.BoxGeometry(0.46 * WU, 0.16 * WU, 1.05 * WU);
      headShell.translate(0, (poleHeightM + 0.72) * WU, (armReachM + 0.32) * WU);
      mastParts.push(headShell);

      const poleSteelGeo = trackGeo(mergeSimpleGeometries(mastParts));
      const poleSteelMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x6b7788,
          roughness: 0.42,
          metalness: 0.72,
          envMapIntensity: 0.55,
        })
      );

      // Warm-white LED diffuser head underneath luminaire
      const lampLensGeo = trackGeo(new THREE.BoxGeometry(0.38 * WU, 0.07 * WU, 0.86 * WU));
      lampLensGeo.translate(0, (poleHeightM + 0.63) * WU, (armReachM + 0.34) * WU);
      lampFixtureMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff3d6,
          emissive: new THREE.Color(0xffd284),
          emissiveIntensity:
            currentTimeOfDay === 'night' ? 1.85 : initPal.lightsActive ? 1.25 : 0.0,
          roughness: 0.22,
          metalness: 0.05,
        })
      );
      reactiveEmissiveMaterials.push({
        mat: lampFixtureMat,
        activeIntensity: 1.85,
        duskIntensity: 1.25,
        dayIntensity: 0.0,
        partTag: 'city_cobra_lamp',
      });

      // Keep mast bases strictly outside |X| >= 12.8m (cantilever arm reaches cleanly over outer shoulder)
      registerWrappedInstances(
        new THREE.InstancedMesh(poleSteelGeo, poleSteelMat, lampGlbPlacements.length),
        lampGlbPlacements,
        false,
        { exemptOverhead: true }
      );
      registerWrappedInstances(
        new THREE.InstancedMesh(lampLensGeo, lampFixtureMat, lampGlbPlacements.length),
        lampGlbPlacements,
        false,
        { exemptOverhead: true }
      );
    } else {
      loadNormalizedStreetLampPack().then((pack) => {
        if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
        registerNormalizedGlbAssembly(pack.parts, lampGlbPlacements, false, { minClearanceM: 12.8 });
      });
    }
  }

  // --- 4D. UTILITY POLES WITH CATENARY POWER LINES (Cleanly Separated Outside Streetlights) ---
  if (biome.hasUtilityPoles) {
    const woodPoleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4a3525,
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    const wireMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b }));

    const poleH = 8.4 * WU;
    const poleSpacingWu = 52.0 * WU;
    const numPoles = Math.floor(TOTAL_WINDOW_WU / poleSpacingWu);
    // Placed cleanly at ±14.6m (well outside the 10.65m streetlights & guardrails!)
    const poleX = roadHalfWidthWu + 5.6 * WU;

    const uPoleGeo = trackGeo(new THREE.CylinderGeometry(0.15 * WU, 0.22 * WU, poleH, 7));
    const crossArmGeo = trackGeo(new THREE.BoxGeometry(2.4 * WU, 0.16 * WU, 0.16 * WU));
    const wireSpanGeo = trackGeo(new THREE.BoxGeometry(0.04 * WU, 0.04 * WU, poleSpacingWu));

    const uPolePlacements = [];
    const crossPlacements = [];
    const wirePlacements = [];

    for (let i = 0; i < numPoles; i++) {
      const pz = -i * poleSpacingWu - 14.0 * WU;
      // Place utility line along the right side only in alpine/snow to avoid visual clutter
      const sides = biome.id === 'hw-desert' ? [-1, 1] : [1];
      for (const side of sides) {
        const px = side * poleX;
        uPolePlacements.push({ x: px, y: BASE_GROUND_Y + poleH * 0.5, z: pz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        crossPlacements.push({ x: px, y: BASE_GROUND_Y + poleH - 0.45 * WU, z: pz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        for (const wireOff of [-0.90 * WU, 0.90 * WU]) {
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

  // --- 4E. ARCHITECTURAL TEXTURED CONCRETE & STEEL HIGHWAY OVERPASSES (`hw-city` ONLY!) ---
  // Textured weathered concrete deck, side parapets, structural steel I-beams & support piers
  // strictly outside |X| >= 13.0m, and warm-white underside LED strip lights in Sunset/Night/Fog!
  if (biome.id === 'hw-city') {
    const overpassZPositions = [-240.0 * WU, -840.0 * WU];
    const cityTexPack = getSharedCitySkylineTextures();
    const overpassConcreteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9aa4b2,
        map: cityTexPack.facadeCladdingMap,
        roughness: 0.78,
        metalness: 0.06,
        envMapIntensity: 0.44,
        side: THREE.DoubleSide,
      })
    );
    const overpassParapetMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb0bac6,
        map: concreteTex,
        roughness: 0.72,
        metalness: 0.05,
        envMapIntensity: 0.46,
      })
    );
    const overpassSteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4f5c6e,
        roughness: 0.42,
        metalness: 0.64,
        envMapIntensity: 0.55,
      })
    );
    const overpassLedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff1d6,
        emissive: new THREE.Color(0xffd796),
        emissiveIntensity:
          currentTimeOfDay === 'night' ? 1.38 : initPal.lightsActive ? 0.92 : 0.0,
        roughness: 0.22,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: overpassLedMat,
      activeIntensity: 1.38,
      duskIntensity: 0.92,
      dayIntensity: 0.0,
      partTag: 'overpass_led',
    });

    const spanW = 40.0 * WU;
    const deckLen = 22.0 * WU;
    const deckClearanceY = BASE_GROUND_Y + 7.45 * WU;

    // Composite concrete deck + beveled fascia + side concrete parapets
    const deckGeo = trackGeo(new THREE.BoxGeometry(spanW, 1.45 * WU, deckLen));
    const parapetGeo = trackGeo(new THREE.BoxGeometry(spanW, 1.20 * WU, 0.58 * WU));
    const steelRailGeo = trackGeo(new THREE.BoxGeometry(spanW, 0.18 * WU, 0.18 * WU));
    const girderGeo = trackGeo(new THREE.BoxGeometry(spanW * 0.96, 0.55 * WU, 0.42 * WU));
    // Tapered architectural steel pier + concrete base footing (strictly at ±14.2m -> outside |X| >= 13.0m!)
    const pierCylGeo = trackGeo(new THREE.CylinderGeometry(0.62 * WU, 0.76 * WU, 7.6 * WU, 10));
    const pierFootGeo = trackGeo(new THREE.BoxGeometry(2.1 * WU, 1.15 * WU, 2.4 * WU));
    const ledHousingGeo = trackGeo(new THREE.BoxGeometry(0.46 * WU, 0.14 * WU, deckLen * 0.88));
    const ledStripGeo = trackGeo(new THREE.BoxGeometry(0.28 * WU, 0.08 * WU, deckLen * 0.84));

    const deckPlacements = [];
    const parapetPlacements = [];
    const railPlacements = [];
    const girderPlacements = [];
    const pierPlacements = [];
    const footPlacements = [];
    const ledHousingPlacements = [];
    const ledPlacements = [];

    for (let i = 0; i < overpassZPositions.length; i++) {
      const oz = overpassZPositions[i];
      deckPlacements.push({
        x: 0,
        y: deckClearanceY + 0.86 * WU,
        z: oz,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 1,
        sy: 1,
        sz: 1,
      });
      for (const zEdge of [-deckLen * 0.48, deckLen * 0.48]) {
        parapetPlacements.push({
          x: 0,
          y: deckClearanceY + 2.12 * WU,
          z: oz + zEdge,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        railPlacements.push({
          x: 0,
          y: deckClearanceY + 2.86 * WU,
          z: oz + zEdge,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
      // 4 underside structural steel cross-girders
      for (const zG of [-deckLen * 0.40, -deckLen * 0.14, deckLen * 0.14, deckLen * 0.40]) {
        girderPlacements.push({
          x: 0,
          y: deckClearanceY + 0.02 * WU,
          z: oz + zG,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
      for (const side of [-1, 1]) {
        const pierX = side * (roadHalfWidthWu + 5.25 * WU); // ±14.25m, inner edge >= 13.2m
        for (const zPier of [-deckLen * 0.34, 0, deckLen * 0.34]) {
          pierPlacements.push({
            x: pierX,
            y: BASE_GROUND_Y + 3.85 * WU,
            z: oz + zPier,
            rx: 0,
            ry: 0,
            rz: 0,
            sx: 1,
            sy: 1,
            sz: 1,
          });
          footPlacements.push({
            x: pierX,
            y: BASE_GROUND_Y + 0.58 * WU,
            z: oz + zPier,
            rx: 0,
            ry: 0,
            rz: 0,
            sx: 1,
            sy: 1,
            sz: 1,
          });
        }
        // Dual warm-white underside LED strips per carriageway side
        for (const laneOff of [2.6, 6.2]) {
          ledHousingPlacements.push({
            x: side * laneOff * WU,
            y: deckClearanceY + 0.08 * WU,
            z: oz,
            rx: 0,
            ry: 0,
            rz: 0,
            sx: 1,
            sy: 1,
            sz: 1,
          });
          ledPlacements.push({
            x: side * laneOff * WU,
            y: deckClearanceY - 0.01 * WU,
            z: oz,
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

    registerWrappedInstances(new THREE.InstancedMesh(deckGeo, overpassConcreteMat, deckPlacements.length), deckPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(parapetGeo, overpassParapetMat, parapetPlacements.length), parapetPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(steelRailGeo, overpassSteelMat, railPlacements.length), railPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(girderGeo, overpassSteelMat, girderPlacements.length), girderPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(pierCylGeo, overpassSteelMat, pierPlacements.length), pierPlacements, false, { minClearanceM: 13.0 });
    registerWrappedInstances(new THREE.InstancedMesh(pierFootGeo, overpassParapetMat, footPlacements.length), footPlacements, false, { minClearanceM: 13.0 });
    registerWrappedInstances(new THREE.InstancedMesh(ledHousingGeo, overpassSteelMat, ledHousingPlacements.length), ledHousingPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(ledStripGeo, overpassLedMat, ledPlacements.length), ledPlacements, false, { exemptOverhead: true });
  }

  // -------------------------------------------------------------------------
  // 5. ALL 6 DISTINCT AAA PHOTOGRAMMETRY HIGHWAY WORLDS (Zero Cartoon Boxes!)
  // -------------------------------------------------------------------------

  // --- 5A. METROPOLITAN EXPRESS ('hw-city'): Synchronous Frame-0 Architectural Skyline
  //         (Zero Pop-In at 00:00, 4 Varied Setback Tower Profiles 18m-68m, Sparse 28-32% TOD Windows) ---
  if (biome.id === 'hw-city') {
    const cityTexPack = getSharedCitySkylineTextures();
    const profiles = buildCitySkyscraperProfiles(WU);
    const perProfilePlacements = profiles.map(() => []);

    let bSeed = 1091;
    const bRand = () => {
      bSeed = (bSeed * 16807) % 2147483647;
      return (bSeed - 1) / 2147483646;
    };

    const overpassCenterM = [-240.0, -840.0];
    const isClearOfOverpass = (zM, halfDepthM) => {
      for (let k = 0; k < overpassCenterM.length; k++) {
        if (Math.abs(zM - overpassCenterM[k]) < 16.5 + halfDepthM) return false;
      }
      return true;
    };

    const sidewalkTopY = BASE_GROUND_Y + (citySidewalkHeightWu ? citySidewalkHeightWu * 0.90 : 0);

    // Row 1 (Street-Facing Sidewalk Skyline): 18 architectural towers per side spanning 18m..68m height!
    const numNearRows = 18;
    const nearSpacingM = 1200.0 / numNearRows; // ~66.7m
    for (const side of [-1, 1]) {
      let prevMinZM = 1e9;
      for (let r = 0; r < numNearRows; r++) {
        // Mix all 4 tower profiles unevenly so the skyline feels organic, never repetitive
        const vIdx = (r * 3 + (side > 0 ? 1 : 0) + Math.floor(bRand() * 2)) % profiles.length;
        const prof = profiles[vIdx];
        const baseW = prof.boundsM.widthM;
        const baseD = prof.boundsM.depthM;
        const baseH = prof.boundsM.heightM;

        // Target varied heights 18m to 68m based on profile archetype
        const targetH =
          vIdx === 0
            ? 44.0 + bRand() * 24.0 // 44m..68m tall glass financial tower
            : vIdx === 3
              ? 36.0 + bRand() * 22.0 // 36m..58m sleek steel high-rise
              : vIdx === 1
                ? 26.0 + bRand() * 18.0 // 26m..44m brushed concrete corporate tower
                : 18.0 + bRand() * 14.0; // 18m..32m wide commercial mid-rise

        const scX = 0.86 + bRand() * 0.34;
        const scY = targetH / baseH;
        const scZ = 0.90 + bRand() * 0.36;
        const finalW = baseW * scX;
        const finalD = baseD * scZ;

        let zM = -(r * nearSpacingM + 18.0 + (bRand() - 0.5) * 10.0);
        const minGapM = Math.max(finalD * 1.25, 22.0);
        if (prevMinZM - zM < minGapM) {
          zM = prevMinZM - minGapM;
        }
        if (zM < -1182.0 || !isClearOfOverpass(zM, finalD * 0.55)) {
          continue;
        }
        prevMinZM = zM;

        // Inner facade strictly outside |X| >= 14.8m on concrete sidewalk
        const innerEdgeM = 15.0 + bRand() * 3.8;
        const centerLatM = innerEdgeM + finalW * 0.5;
        perProfilePlacements[vIdx].push({
          x: side * centerLatM * WU,
          y: sidewalkTopY,
          z: zM * WU,
          rx: 0,
          ry: side < 0 ? 0 : Math.PI,
          rz: 0,
          sx: scX,
          sy: scY,
          sz: scZ,
        });
      }
    }

    // Row 2 (Deep Financial-District Backdrop Skyline): 10 soaring towers (5 per side, 46m..68m)
    const numFarRows = 5;
    const farSpacingM = 1200.0 / numFarRows; // 240m
    for (const side of [-1, 1]) {
      for (let r = 0; r < numFarRows; r++) {
        const vIdx = (r + (side > 0 ? 3 : 0)) % profiles.length;
        const prof = profiles[vIdx];
        const targetH = 46.0 + bRand() * 22.0; // 46m..68m backdrop skyline
        const scX = 1.15 + bRand() * 0.38;
        const scY = targetH / prof.boundsM.heightM;
        const scZ = 1.15 + bRand() * 0.34;
        const finalW = prof.boundsM.widthM * scX;
        const zM = -(r * farSpacingM + (side > 0 ? 115.0 : 48.0) + (bRand() - 0.5) * 24.0);
        const centerLatM = 39.0 + bRand() * 14.0 + finalW * 0.5;

        perProfilePlacements[vIdx].push({
          x: side * centerLatM * WU,
          y: BASE_GROUND_Y,
          z: zM * WU,
          rx: 0,
          ry: side < 0 ? 0 : Math.PI,
          rz: 0,
          sx: scX,
          sy: scY,
          sz: scZ,
        });
      }
    }

    for (let pIdx = 0; pIdx < profiles.length; pIdx++) {
      const prof = profiles[pIdx];
      const placements = perProfilePlacements[pIdx];
      trackGeo(prof.glassGeo);
      trackGeo(prof.facadeGeo);
      trackGeo(prof.trimGeo);
      if (placements.length === 0) continue;

      // Enforce unified Box3 clearance strictly >= 14.5m across all 3 sub-meshes of the tower
      const towerBox = computeLocalBoundingBox([
        { geometry: prof.glassGeo },
        { geometry: prof.facadeGeo },
        { geometry: prof.trimGeo },
      ]);
      enforceRoadClearanceOnPlacements(towerBox, placements, 14.5);

      const glassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: prof.glassTint,
          map: cityTexPack.windowMap,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: cityTexPack.windowEmissiveMap,
          emissiveIntensity:
            currentTimeOfDay === 'night'
              ? 0.96
              : currentTimeOfDay === 'sunset'
                ? 0.56
                : currentTimeOfDay === 'dawn'
                  ? 0.48
                  : 0.0,
          roughness: 0.22,
          metalness: 0.58,
          envMapIntensity: 0.82,
        })
      );
      reactiveEmissiveMaterials.push({
        mat: glassMat,
        activeIntensity: 0.96,
        duskIntensity: 0.54,
        dayIntensity: 0.0,
        partTag: 'city_windows',
      });

      const facadeMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: prof.facadeColor,
          map: cityTexPack.facadeCladdingMap,
          roughness: 0.78,
          metalness: pIdx === 3 ? 0.42 : 0.14,
          envMapIntensity: 0.36,
        })
      );

      const trimMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: prof.trimColor,
          roughness: 0.52,
          metalness: 0.55,
          envMapIntensity: 0.45,
        })
      );

      registerWrappedInstances(new THREE.InstancedMesh(prof.glassGeo, glassMat, placements.length), placements, false, { exemptOverhead: true });
      registerWrappedInstances(new THREE.InstancedMesh(prof.facadeGeo, facadeMat, placements.length), placements, false, { exemptOverhead: true });
      registerWrappedInstances(new THREE.InstancedMesh(prof.trimGeo, trimMat, placements.length), placements, false, { exemptOverhead: true });
    }
  }

  // --- 5B. RED ROCK GORGE ('hw-canyon'): Towering Tight `canyon_cliff_01.glb` + `rock_face_01.glb` + `boulder_01.gltf` ---
  if (biome.id === 'hw-canyon') {
    let cSeed = 3491;
    const cRand = () => {
      cSeed = (cSeed * 16807) % 2147483647;
      return (cSeed - 1) / 2147483646;
    };

    // Towering stratified terracotta canyon walls (capped to 24 instances for mobile GPU budget)
    const cliffPlacements = [];
    const numCliffRows = 12;
    const cliffSpacingWu = TOTAL_WINDOW_WU / numCliffRows;
    for (let r = 0; r < numCliffRows; r++) {
      const cz = -r * cliffSpacingWu;
      for (const side of [-1, 1]) {
        const latM = roadHalfWidthM + 14.5 + cRand() * 22.0;
        const scX = 1.05 + cRand() * 0.72;
        const scY = 0.95 + cRand() * 0.95; // 36m..72m soaring red rock gorge walls
        const scZ = 1.15 + cRand() * 0.55;
        const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
        const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, cz, side) * 0.35;
        cliffPlacements.push({
          x: side * latM * WU,
          y: BASE_GROUND_Y + groundLiftM * WU,
          z: cz + (cRand() - 0.5) * 12.0 * WU,
          rx: 0,
          ry: (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (cRand() - 0.5) * 0.45,
          rz: 0,
          sx: scX,
          sy: scY,
          sz: scZ,
        });
      }
    }

    // Foreground stratified rock ledges (`rock_face_01.glb` capped to 20 instances)
    const rockFacePlacements = [];
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 6.2 + cRand() * 14.0;
      const rz = -(i / 20) * TOTAL_WINDOW_WU - cRand() * 10.0 * WU;
      const sc = 0.85 + cRand() * 0.65;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, rz, side) * 0.55;
      rockFacePlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + groundLiftM * WU,
        z: rz,
        rx: 0,
        ry: (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (cRand() - 0.5) * 0.55,
        rz: 0,
        sx: sc * 1.2,
        sy: sc * 0.95,
        sz: sc * 1.15,
      });
    }

    // Hero photogrammetry boulders (`boulder_01.gltf` ~66K tris — strictly capped to 6 instances)
    const boulderPlacements = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 4.8 + cRand() * 8.5;
      const bz = -(i / 6) * TOTAL_WINDOW_WU - cRand() * 14.0 * WU;
      const sc = 0.72 + cRand() * 0.82;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, bz, side) * 0.85;
      boulderPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + groundLiftM * WU,
        z: bz,
        rx: 0,
        ry: cRand() * Math.PI * 2,
        rz: 0,
        sx: sc * 1.15,
        sy: sc * 0.9,
        sz: sc,
      });
    }

    loadNormalizedCanyonCliffPack(0xcf784f, 38.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, cliffPlacements, true);
    });
    loadNormalizedRockFacePack(0xd2865d, 20.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, rockFacePlacements, true);
    });
    loadNormalizedBoulderPack(0xd4916c, 4.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, boulderPlacements, false);
    });
  }

  // --- 5C. ALPINE PINE FOREST ('hw-pine'): 3x-4x Dense 3-Species Photogrammetry Forest + Granite Outcrops ---
  if (biome.id === 'hw-pine') {
    let pSeed = 7723;
    const pRand = () => {
      pSeed = (pSeed * 16807) % 2147483647;
      return (pSeed - 1) / 2147483646;
    };

    const pinePlacements = [];
    const deciduousPlacements = [];
    const sceneTreePlacements = [];
    const granitePlacements = [];

    const makeTreePlacement = (minLat, maxLat, minScale, maxScale, forcedSide = null) => {
      const side = forcedSide !== null ? forcedSide : pRand() > 0.5 ? 1 : -1;
      const latM = roadHalfWidthM + minLat + pRand() * (maxLat - minLat);
      const tz = -pRand() * TOTAL_WINDOW_WU;
      const sc = minScale + pRand() * (maxScale - minScale);
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.45;
      return {
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: tz,
        rx: 0,
        ry: pRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc * (0.92 + pRand() * 0.26),
        sz: sc,
      };
    };

    // Capped alpine forest counts for mobile triangle budget (36 pine + 30 forest_tree_01 + 24 forest_trees_scene)
    for (let i = 0; i < 16; i++) {
      pinePlacements.push(makeTreePlacement(3.8, 14.0, 0.82, 1.38, i % 2 === 0 ? -1 : 1));
    }
    for (let i = 0; i < 20; i++) {
      pinePlacements.push(makeTreePlacement(14.0, 66.0, 0.95, 1.75, i % 2 === 0 ? -1 : 1));
    }
    for (let i = 0; i < 30; i++) {
      deciduousPlacements.push(makeTreePlacement(5.2, 56.0, 0.82, 1.48, i % 2 === 0 ? -1 : 1));
    }
    for (let i = 0; i < 24; i++) {
      sceneTreePlacements.push(makeTreePlacement(8.0, 68.0, 0.90, 1.55, i % 2 === 0 ? -1 : 1));
    }

    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 6.5 + pRand() * 22.0;
      const rz = -(i / 16) * TOTAL_WINDOW_WU - pRand() * 12.0 * WU;
      const sc = 0.65 + pRand() * 0.65;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, rz, side) * 0.72;
      granitePlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: rz,
        rx: 0,
        ry: pRand() * Math.PI * 2,
        rz: 0,
        sx: sc * 1.18,
        sy: sc * 0.85,
        sz: sc,
      });
    }

    loadNormalizedPineTreePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, pinePlacements, true);
    });
    loadNormalizedForestTreePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, deciduousPlacements, true);
    });
    loadNormalizedForestTreesScenePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, sceneTreePlacements, true);
    });
    loadNormalizedRockFacePack(0x9ca899, 17.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, granitePlacements, false);
    });
  }

  // --- 5D. ARCTIC GLACIER HIGHWAY ('hw-snow'): Capped Snow-Dusted Conifers + Glacier Peaks + Snowbanks ---
  let snowPoints = null;
  let snowVelocities = null;
  const SNOW_COUNT = 360;
  const SNOW_BOX_X = 76.0 * WU;
  const SNOW_BOX_Y = 28.0 * WU;
  const SNOW_BOX_Z = 105.0 * WU;

  if (biome.id === 'hw-snow') {
    let sSeed = 8831;
    const sRand = () => {
      sSeed = (sSeed * 16807) % 2147483647;
      return (sSeed - 1) / 2147483646;
    };

    // 36 snow-dusted conifers (`pine_tree.glb#snow_dusted`) capped for mobile triangle budget
    const snowPinePlacements = [];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 3.8 + sRand() * 13.5;
      const tz = -sRand() * TOTAL_WINDOW_WU;
      const sc = 0.78 + sRand() * 0.56;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.45;
      snowPinePlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: tz,
        rx: 0,
        ry: sRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc * (0.94 + sRand() * 0.24),
        sz: sc,
      });
    }
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 14.5 + sRand() * 52.0;
      const tz = -sRand() * TOTAL_WINDOW_WU;
      const sc = 0.92 + sRand() * 0.78;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.55;
      snowPinePlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: tz,
        rx: 0,
        ry: sRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc * (0.92 + sRand() * 0.26),
        sz: sc,
      });
    }

    // 28 secondary snow-dusted alpine trees (`forest_tree_01.glb#snow_dusted`)
    const snowForestPlacements = [];
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 6.5 + sRand() * 48.0;
      const tz = -sRand() * TOTAL_WINDOW_WU;
      const sc = 0.78 + sRand() * 0.65;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.45;
      snowForestPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: tz,
        rx: 0,
        ry: sRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc,
        sz: sc,
      });
    }

    // Towering snow-covered glacial mountain peaks (3 pairs = 6 instances)
    const mountainPlacements = [];
    const numMountainPairs = 3;
    const mSpacingWu = TOTAL_WINDOW_WU / numMountainPairs;
    for (let m = 0; m < numMountainPairs; m++) {
      const mz = -m * mSpacingWu - 80.0 * WU;
      for (const side of [-1, 1]) {
        const latM = roadHalfWidthM + 86.0 + sRand() * 24.0;
        const scY = 0.90 + sRand() * 0.44;
        mountainPlacements.push({
          x: side * latM * WU,
          y: BASE_GROUND_Y + 4.0 * WU,
          z: mz + (sRand() - 0.5) * 32.0 * WU,
          rx: 0,
          ry: side < 0 ? 0.18 : Math.PI - 0.18,
          rz: 0,
          sx: 1.0 + sRand() * 0.22,
          sy: scY,
          sz: 1.12,
        });
      }
    }

    // Frosted roadside rocky snowbank ledges (`snowy_mountain_scene.glb#cliff` capped to 14 + `rock_face_01.glb` capped to 14)
    const snowCliffPlacements = [];
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 7.5 + sRand() * 20.0;
      const sz = -(i / 14) * TOTAL_WINDOW_WU - sRand() * 14.0 * WU;
      const sc = 0.80 + sRand() * 0.65;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, sz, side) * 0.62;
      snowCliffPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: sz,
        rx: 0,
        ry: (side < 0 ? 0 : Math.PI) + (sRand() - 0.5) * 0.5,
        rz: 0,
        sx: sc * 1.15,
        sy: sc * 0.92,
        sz: sc,
      });
    }

    const frostRockPlacements = [];
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 10.0 + sRand() * 26.0;
      const rz = -(i / 14) * TOTAL_WINDOW_WU - sRand() * 14.0 * WU;
      const sc = 0.72 + sRand() * 0.68;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, rz, side) * 0.68;
      frostRockPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: rz,
        rx: 0,
        ry: sRand() * Math.PI * 2,
        rz: 0,
        sx: sc * 1.15,
        sy: sc * 0.92,
        sz: sc,
      });
    }

    loadNormalizedSnowDustedPinePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, snowPinePlacements, true);
    });
    loadNormalizedSnowDustedForestTreePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, snowForestPlacements, true);
    });
    loadNormalizedSnowyMountainPack().then((pack) => {
      if (isDisposed || !pack) return;
      if (pack.mountainParts && pack.mountainParts.length > 0) {
        registerNormalizedGlbAssembly(pack.mountainParts, mountainPlacements, false);
      }
      if (pack.cliffParts && pack.cliffParts.length > 0) {
        registerNormalizedGlbAssembly(pack.cliffParts, snowCliffPlacements, true);
      }
    });
    loadNormalizedRockFacePack(0xcad6e2, 18.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, frostRockPlacements, false);
    });

    // Lightweight single-draw-call pooled falling snow particles wrapping around player camera
    const snowPositions = new Float32Array(SNOW_COUNT * 3);
    snowVelocities = new Float32Array(SNOW_COUNT * 2);
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPositions[i * 3 + 0] = (sRand() - 0.5) * SNOW_BOX_X;
      snowPositions[i * 3 + 1] = BASE_GROUND_Y + sRand() * SNOW_BOX_Y;
      snowPositions[i * 3 + 2] = -sRand() * SNOW_BOX_Z + 18.0 * WU;
      snowVelocities[i * 2 + 0] = (0.8 + sRand() * 1.4) * WU; // fall speed
      snowVelocities[i * 2 + 1] = sRand() * Math.PI * 2; // wind sway phase
    }
    const snowGeo = trackGeo(new THREE.BufferGeometry());
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowFlakeCanvas = document.createElement('canvas');
    snowFlakeCanvas.width = 32;
    snowFlakeCanvas.height = 32;
    const sfCtx = snowFlakeCanvas.getContext('2d');
    const sfGrad = sfCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
    sfGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    sfGrad.addColorStop(0.5, 'rgba(235, 244, 255, 0.55)');
    sfGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    sfCtx.fillStyle = sfGrad;
    sfCtx.fillRect(0, 0, 32, 32);
    const snowFlakeTex = trackTex(new THREE.CanvasTexture(snowFlakeCanvas));
    const snowMat = trackMat(
      new THREE.PointsMaterial({
        map: snowFlakeTex,
        color: 0xf4f8ff,
        size: 0.42 * WU,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );
    snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.frustumCulled = false;
    rootGroup.add(snowPoints);
  }

  // --- 5E. MOJAVE WINDMILL RUN ('hw-desert'): Dense `desert_tree_01.glb` + `canyon_cliff_01.glb` Mesas +
  //         `rock_face_01.glb` Outcrops + `boulder_01.gltf` + Realistic Spinning Wind Turbines (ZERO Bridges!) ---
  const windTurbineRotors = [];
  if (biome.hasWindTurbines) {
    let dSeed = 5209;
    const dRand = () => {
      dSeed = (dSeed * 16807) % 2147483647;
      return (dSeed - 1) / 2147483646;
    };

    // Real photogrammetry Mojave quiver trees (`desert_tree_01.glb` capped to 36 instances)
    const desertTreePlacements = [];
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 4.5 + dRand() * 44.0;
      const tz = -(i / 36) * TOTAL_WINDOW_WU - dRand() * 10.0 * WU;
      const sc = 0.78 + dRand() * 0.78;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.15;
      desertTreePlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + groundLiftM * WU,
        z: tz,
        rx: 0,
        ry: dRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc,
        sz: sc,
      });
    }

    // Real photogrammetry boulders (`boulder_01.gltf` ~66K tris — strictly capped to 6 instances)
    const desertBoulderPlacements = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 5.5 + dRand() * 20.0;
      const bz = -(i / 6) * TOTAL_WINDOW_WU - dRand() * 18.0 * WU;
      const sc = 0.68 + dRand() * 0.85;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, bz, side) * 0.85;
      desertBoulderPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + groundLiftM * WU,
        z: bz,
        rx: 0,
        ry: dRand() * Math.PI * 2,
        rz: 0,
        sx: sc * 1.2,
        sy: sc * 0.82,
        sz: sc,
      });
    }

    // Sandstone rock outcrops (`rock_face_01.glb` capped to 16 instances)
    const desertRockPlacements = [];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 8.5 + dRand() * 24.0;
      const rz = -(i / 16) * TOTAL_WINDOW_WU - dRand() * 14.0 * WU;
      const sc = 0.68 + dRand() * 0.65;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, rz, side) * 0.68;
      desertRockPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + groundLiftM * WU,
        z: rz,
        rx: 0,
        ry: dRand() * Math.PI * 2,
        rz: 0,
        sx: sc * 1.25,
        sy: sc * 0.88,
        sz: sc * 1.1,
      });
    }

    // Towering golden Mojave desert mesas (`canyon_cliff_01.glb` capped to 16 instances)
    const desertMesaPlacements = [];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 30.0 + dRand() * 38.0;
      const mz = -(i / 16) * TOTAL_WINDOW_WU - dRand() * 18.0 * WU;
      const scX = 1.15 + dRand() * 0.85;
      const scY = 0.88 + dRand() * 0.92;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, mz, side) * 0.45;
      desertMesaPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y + groundLiftM * WU,
        z: mz,
        rx: 0,
        ry: dRand() * Math.PI * 2,
        rz: 0,
        sx: scX,
        sy: scY,
        sz: 1.15 + dRand() * 0.65,
      });
    }

    loadNormalizedDesertTreePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, desertTreePlacements, false);
    });
    loadNormalizedBoulderPack(0xd8b07e, 3.8).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, desertBoulderPlacements, false);
    });
    loadNormalizedRockFacePack(0xd4a36a, 18.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, desertRockPlacements, false);
    });
    loadNormalizedCanyonCliffPack(0xd6a46c, 34.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, desertMesaPlacements, false);
    });

    // Multi-part realistic tapered wind turbines (foundation plinth + tapered mast + nacelle + nose cone + 3 airfoil blades)
    const turbineWhiteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.34,
        metalness: 0.22,
        envMapIntensity: 0.65,
      })
    );
    const turbineAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.55,
        metalness: 0.45,
      })
    );
    const turbinePlinthMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.88,
        metalness: 0.08,
      })
    );

    const towerH = 30.0 * WU;
    const bladeLen = 13.5 * WU;
    const plinthGeo = trackGeo(new THREE.CylinderGeometry(1.4 * WU, 1.9 * WU, 1.2 * WU, 10));
    const towerGeo = trackGeo(new THREE.CylinderGeometry(0.38 * WU, 0.96 * WU, towerH, 12));
    const nacelleGeo = trackGeo(new THREE.CylinderGeometry(0.68 * WU, 0.78 * WU, 3.2 * WU, 10));
    nacelleGeo.rotateX(Math.PI * 0.5);
    const spinnerGeo = trackGeo(new THREE.ConeGeometry(0.68 * WU, 1.65 * WU, 10));
    spinnerGeo.rotateX(Math.PI * 0.5);

    const bladeGeo = trackGeo(new THREE.CylinderGeometry(0.08 * WU, 0.48 * WU, bladeLen, 6));
    bladeGeo.scale(1.0, 1.0, 0.24);
    bladeGeo.translate(0, bladeLen * 0.5 + 0.3 * WU, 0);

    const numTurbines = 8;
    const turbineSpacingWu = TOTAL_WINDOW_WU / numTurbines;

    for (let i = 0; i < numTurbines; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 26.0 + (i % 3) * 16.0;
      const baseZ = -i * turbineSpacingWu;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, baseZ, side) * 0.85;

      const tGroup = new THREE.Group();

      const plinthMesh = new THREE.Mesh(plinthGeo, turbinePlinthMat);
      plinthMesh.position.y = BASE_GROUND_Y + (groundLiftM + 0.5) * WU;
      tGroup.add(plinthMesh);

      const towerMesh = new THREE.Mesh(towerGeo, turbineWhiteMat);
      towerMesh.position.y = BASE_GROUND_Y + groundLiftM * WU + towerH * 0.5 + 0.5 * WU;
      tGroup.add(towerMesh);

      const nacelleMesh = new THREE.Mesh(nacelleGeo, turbineAccentMat);
      nacelleMesh.position.set(0, BASE_GROUND_Y + groundLiftM * WU + towerH + 0.55 * WU, -0.35 * WU);
      tGroup.add(nacelleMesh);

      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(0, BASE_GROUND_Y + groundLiftM * WU + towerH + 0.55 * WU, 1.25 * WU);

      const spinnerMesh = new THREE.Mesh(spinnerGeo, turbineWhiteMat);
      spinnerMesh.position.z = 0.65 * WU;
      rotorGroup.add(spinnerMesh);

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
        speed: 1.35 + (i % 4) * 0.18,
        phase: i * 0.85,
      });
    }
  }

  // --- 5F. PACIFIC BAY CAUSEWAY ('hw-coastal'): Dense Multi-Frond Coastal Palms + Bay Headland Cliffs ---
  if (biome.id === 'hw-coastal') {
    const { trunkGeo: palmTrunkGeo, crownGeo: palmCrownGeo } =
      buildHighwayCoastalPalmGeometries(WU);
    trackGeo(palmTrunkGeo);
    trackGeo(palmCrownGeo);

    const palmTrunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7c502e,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.18,
        vertexColors: true,
      })
    );
    const palmCrownMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x246334,
        roughness: 0.72,
        metalness: 0.02,
        envMapIntensity: 0.22,
        vertexColors: true,
        side: THREE.DoubleSide,
      })
    );

    const palmSpacingWu = 84.0 * WU;
    const numPalmRows = Math.floor(TOTAL_WINDOW_WU / palmSpacingWu); // 14 rows = 28 palms max
    const palmPlacements = [];
    const palmX = roadHalfWidthWu + 2.45 * WU;

    for (let r = 0; r < numPalmRows; r++) {
      const pz = -r * palmSpacingWu - 18.0 * WU;
      for (const side of [-1, 1]) {
        const sc = 0.90 + ((r * 7 + (side > 0 ? 3 : 0)) % 5) * 0.07;
        palmPlacements.push({
          x: side * palmX,
          y: BASE_GROUND_Y,
          z: pz,
          rx: 0,
          ry: side < 0 ? Math.PI + ((r % 3) - 1) * 0.25 : ((r % 3) - 1) * 0.25,
          rz: 0,
          sx: sc,
          sy: sc,
          sz: sc,
        });
      }
    }

    registerWrappedInstances(
      new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmPlacements.length),
      palmPlacements,
      false
    );
    registerWrappedInstances(
      new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmPlacements.length),
      palmPlacements,
      false
    );

    // Distant rocky bay headlands & sea stacks (capped to 12 instances)
    let coSeed = 4421;
    const coRand = () => {
      coSeed = (coSeed * 16807) % 2147483647;
      return (coSeed - 1) / 2147483646;
    };
    const headlandPlacements = [];
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const latM = roadHalfWidthM + 62.0 + coRand() * 68.0;
      const scX = 1.4 + coRand() * 1.6;
      const scY = 0.85 + coRand() * 1.15;
      headlandPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y - 2.2 * WU,
        z: -(i / 12) * TOTAL_WINDOW_WU - coRand() * 24.0 * WU,
        rx: 0,
        ry: coRand() * Math.PI * 2,
        rz: 0,
        sx: scX,
        sy: scY,
        sz: scX * (0.8 + coRand() * 0.4),
      });
    }
    loadNormalizedRockFacePack(0x7c8a86, 22.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, headlandPlacements, false);
    });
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
  // 7. ENVIRONMENT CONTROLS (Per-Biome Time of Day, Snow Update, Dispose)
  // -------------------------------------------------------------------------
  function syncSceneAtmosphereUserData(pal, todKey) {
    if (!scene) return;
    if (!scene.userData) scene.userData = {};
    scene.userData.isStraightHighway = true;
    scene.userData.straightHighwayBiome = biomeKey;
    scene.userData.straightHighwayAtmosphere = {
      biomeId: biomeKey,
      todKey,
      fogColor: pal.fogColor,
      fogDensity: pal.fogDensity,
      sunColor: pal.sunColor,
      sunInt: pal.sunInt,
      sunDir: pal.sunDir,
      hemiSky: pal.hemiSky,
      hemiGround: pal.hemiGround,
      hemiInt: pal.hemiInt,
      exposure: pal.exposure,
    };
  }

  function applyTimeOfDayPalette(todKey) {
    const pal = getBiomeTodPalette(biomeKey, todKey);
    skyUniforms.uZenithColor.value.setHex(pal.zenith);
    skyUniforms.uMidColor.value.setHex(pal.mid);
    skyUniforms.uHorizonColor.value.setHex(pal.horizon);
    skyUniforms.uFogColor.value.setHex(pal.fogColor);
    skyUniforms.uSunGlowColor.value.setHex(pal.sunGlow);
    skyUniforms.uCloudColor.value.setHex(pal.cloudCol);
    skyUniforms.uSunDir.value.set(...pal.sunDir).normalize();
    skyUniforms.uStarStrength.value = todKey === 'night' ? 1.0 : 0.0;
    skyUniforms.uMistStrength.value = pal.mistStrength ?? 0.28;
    skyUniforms.uCloudCover.value = pal.cloudCover ?? 0.52;

    if (lampFixtureMat) {
      lampFixtureMat.emissiveIntensity =
        todKey === 'night' ? 1.85 : pal.lightsActive ? 1.25 : 0.0;
    }
    if (lampPoolMat) {
      if (isCityLampBiome) {
        const showWarmPool = todKey === 'night' || todKey === 'sunset' || todKey === 'dawn';
        lampPoolMat.opacity =
          todKey === 'night' ? 0.17 : todKey === 'sunset' ? 0.11 : todKey === 'dawn' ? 0.10 : 0.0;
        lampPoolMat.visible = showWarmPool;
      } else {
        const showNightPool = todKey === 'night';
        lampPoolMat.opacity = showNightPool ? 0.10 : 0.0;
        lampPoolMat.visible = showNightPool;
      }
    }
    for (let i = 0; i < reactiveEmissiveMaterials.length; i++) {
      const item = reactiveEmissiveMaterials[i];
      if (!item.mat) continue;
      if (item.partTag === 'street_lamp_glass') {
        item.mat.emissiveIntensity = pal.lightsActive ? pal.lampIntensity || item.activeIntensity : 0.0;
      } else if (todKey === 'night') {
        item.mat.emissiveIntensity = item.activeIntensity;
      } else if (pal.lightsActive) {
        item.mat.emissiveIntensity =
          typeof item.duskIntensity === 'number' ? item.duskIntensity : item.activeIntensity;
      } else {
        item.mat.emissiveIntensity = item.dayIntensity;
      }
    }
    syncSceneAtmosphereUserData(pal, todKey);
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
    roadMat.roughness = THREE.MathUtils.lerp(biome.asphaltRoughness, 0.34, currentWetness);
    roadMat.metalness = THREE.MathUtils.lerp(biome.asphaltMetalness, 0.18, currentWetness);
  }

  function setDetailLevel(lowPower = false) {
    isLowPower = Boolean(lowPower);
    landmarksGroup.visible = true;
    for (let i = 0; i < wrappedInstancedEntries.length; i++) {
      const entry = wrappedInstancedEntries[i];
      entry.instMesh.castShadow = false;
      entry.instMesh.receiveShadow = false;
    }
  }

  function setF1StartLights() {
    // Straight highway rolling/grid launch does not require F1 circuit gantry
  }

  function attachTrafficLightGlb() {
    // Handled cleanly by overhead highway sign gantries
  }

  let prevUpdateTime = 0;

  function update(elapsedTime, playerWorldPos = null, playerState = null) {
    const t = Number(elapsedTime) || 0;
    const dt = prevUpdateTime > 0 ? Math.min(0.05, Math.max(0.001, t - prevUpdateTime)) : 0.016;
    prevUpdateTime = t;

    skyUniforms.uTime.value = t;
    waterUniforms.uTime.value = t;

    const anchorPos = playerWorldPos || playerState?.position || null;
    const anchorX = anchorPos ? anchorPos.x : 0;
    const anchorZ = anchorPos ? anchorPos.z : 0;

    skyDome.position.set(anchorX, BASE_GROUND_Y, anchorZ);
    syncRecycledChunksAndInstances(anchorZ, t);

    // Update lightweight pooled falling snow particles around player camera on `hw-snow`
    if (snowPoints && snowVelocities) {
      const posAttr = snowPoints.geometry.attributes.position;
      const arr = posAttr.array;
      const minZ = anchorZ - SNOW_BOX_Z + 18.0 * WU;
      const maxZ = anchorZ + 18.0 * WU;
      const minX = anchorX - SNOW_BOX_X * 0.5;
      const maxX = anchorX + SNOW_BOX_X * 0.5;
      const topY = BASE_GROUND_Y + SNOW_BOX_Y;
      for (let i = 0; i < SNOW_COUNT; i++) {
        const i3 = i * 3;
        const fallSpeed = snowVelocities[i * 2 + 0];
        const phase = snowVelocities[i * 2 + 1];
        let sx = arr[i3 + 0] + Math.sin(t * 1.4 + phase) * 0.45 * WU * dt;
        let sy = arr[i3 + 1] - fallSpeed * dt;
        let sz = arr[i3 + 2];

        if (sy < BASE_GROUND_Y) sy += SNOW_BOX_Y;
        if (sy > topY) sy -= SNOW_BOX_Y;
        if (sx < minX) sx += SNOW_BOX_X;
        else if (sx > maxX) sx -= SNOW_BOX_X;
        if (sz < minZ) sz += SNOW_BOX_Z;
        else if (sz > maxZ) sz -= SNOW_BOX_Z;

        arr[i3 + 0] = sx;
        arr[i3 + 1] = sy;
        arr[i3 + 2] = sz;
      }
      posAttr.needsUpdate = true;
    }
  }

  function dispose() {
    isDisposed = true;
    if (scene && scene.userData) {
      scene.userData.isStraightHighway = false;
      scene.userData.straightHighwayBiome = null;
      scene.userData.straightHighwayAtmosphere = null;
    }
    // Explicitly dispose every InstancedMesh instanceMatrix GPU buffer and clear references
    for (let i = 0; i < wrappedInstancedEntries.length; i++) {
      const entry = wrappedInstancedEntries[i];
      if (entry && entry.instMesh) {
        if (entry.instMesh.parent) entry.instMesh.parent.remove(entry.instMesh);
        if (typeof entry.instMesh.dispose === 'function') {
          entry.instMesh.dispose();
        }
      }
    }
    wrappedInstancedEntries.length = 0;
    reactiveEmissiveMaterials.length = 0;
    windTurbineRotors.length = 0;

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
    if (!scene.userData) scene.userData = {};
    scene.userData.isStraightHighway = true;
    syncSceneAtmosphereUserData(getBiomeTodPalette(biomeKey, currentTimeOfDay), currentTimeOfDay);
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
