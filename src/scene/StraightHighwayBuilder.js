import * as THREE from 'three';
import { WORLD_UNITS_PER_METER, BASE_GROUND_Y } from './WorldTrackRegistry.js';
import { createAtmosphericSkyEngine } from './AtmosphericSkyEngine.js';
import { applyAsphaltSheen } from '../rendering/asphaltSheen';
import {
  nitroHash2d,
  createInterstateGantrySignTexture,
} from '../rendering/nitroHighwayPbr';
import {
  buildNitroGuardrailReflectors,
  buildNitroHighwayOverpasses,
  collectWrappedStreetLampPositions,
} from './nitroHighwayProps';
import { normalizePhase1TimeOfDay, toLegacyTodBucket } from '../rendering/lightingLook';
import { populatePineMeadowWorld } from './PineMeadowEnvironment.js';
import { populateSnowVillageWorld } from './SnowVillageEnvironment.js';
import {
  createDesertSandRipplePbrMaps,
  populateDesertDunesWorld,
} from './DesertDunesEnvironment.js';
import {
  createCoastalBeachSandTexture,
  populateCoastalBayWorld,
} from './CoastalBayEnvironment.js';
import citySkyDayUrl from '../assets/images/city_sky_day_1797004070346.jpg';
import citySkySunsetUrl from '../assets/images/city_sky_sunset_1797004072179.jpg';
import citySkyNightUrl from '../assets/images/city_sky_night_1797004072276.jpg';
import citySkyFogUrl from '../assets/images/city_sky_fog_1797004076201.jpg';
import cityFacadeLimestoneUrl from '../assets/images/city_facade_limestone_1797004075052.jpg';
import cityFacadeGlassUrl from '../assets/images/city_facade_glass_1797004074383.jpg';
import canyonSkyDayUrl from '../assets/images/canyon_sky_day_1797050197035.jpg';
import canyonSkySunsetUrl from '../assets/images/canyon_sky_sunset_1797050197503.jpg';
import canyonSkyNightUrl from '../assets/images/canyon_sky_night_1797050198727.jpg';
import canyonSkyFogUrl from '../assets/images/canyon_sky_fog_1797050199925.jpg';
import canyonRockStrataUrl from '../assets/images/canyon_rock_strata_1797050198768.jpg';
import {
  loadNormalizedCityBuildingsPack,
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
    signBoardTex: biome.hasSignGantries
      ? createInterstateGantrySignTexture(
          biome.id === 'hw-city'
            ? '95'
            : biome.id === 'hw-canyon'
              ? '40'
              : biome.id === 'hw-pine'
                ? '70'
                : biome.id === 'hw-snow'
                  ? '90'
                  : biome.id === 'hw-desert'
                    ? '15'
                    : '101',
          biome.id === 'hw-city'
            ? 'METRO EXPRESSWAY'
            : biome.id === 'hw-canyon'
              ? 'RED CANYON VIADUCT'
              : biome.id === 'hw-pine'
                ? 'ALPINE TIMBERLINE'
                : biome.id === 'hw-snow'
                  ? 'GLACIER SUMMIT PASS'
                  : biome.id === 'hw-desert'
                    ? 'MOJAVE SOLAR RUN'
                    : 'PACIFIC CAUSEWAY',
          biome.id === 'hw-city'
            ? 'DOWNTOWN EXIT · 1.2 KM'
            : biome.id === 'hw-canyon'
              ? 'STEEL ARCH BRIDGE · 0.8 KM'
              : biome.id === 'hw-pine'
                ? 'TIMBERLINE PASS · 1.5 KM'
                : biome.id === 'hw-snow'
                  ? 'ALPINE TUNNEL · 1.0 KM'
                  : biome.id === 'hw-desert'
                    ? 'SOLAR VALLEY · 1.4 KM'
                    : 'HARBOR BAY · 1.1 KM',
          biome.id === 'hw-city' || biome.id === 'hw-snow' ? 'blue' : 'green'
        )
      : null,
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
 *   1. `hw-city`    — Photorealistic AI panoramic skies/skyline + AI limestone & curtain-wall downtown canyon + concrete overpasses + lattice gantries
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
    asphaltColor: 0x2a2e35,
    asphaltRoughness: 0.70,
    asphaltMetalness: 0.06,
    shoulderColor: 0x5c626c,
    groundColorA: 0x454b54,
    groundColorB: 0x343a44,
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
    defaultTod: 'day',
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
    hasSignGantries: false,
    hasTrussBridges: true,
    hasUtilityPoles: false,
    hasWindTurbines: false,
    hasCoastalWater: false,
  },
  'hw-pine': {
    id: 'hw-pine',
    name: 'ALPINE PINE VALLEY · 4-LANE',
    shortLabel: 'PINE',
    regionLabel: 'SUNLIT MEADOW HIGHWAY',
    mapId: 'forest',
    defaultSeason: 'spring',
    defaultTod: 'day',
    accentHex: '#10b981',
    secondaryHex: '#34d399',
    asphaltColor: 0x222730,
    asphaltRoughness: 0.62,
    asphaltMetalness: 0.06,
    shoulderColor: 0x6b7267,
    groundColorA: 0x4f7f3a,
    groundColorB: 0x3b652b,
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
    asphaltRoughness: 0.56,
    asphaltMetalness: 0.08,
    shoulderColor: 0xeaf2fb,
    groundColorA: 0xf4f9ff,
    groundColorB: 0xdce9f7,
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
      zenith: 0x2c6bb8,
      mid: 0x7eb2e0,
      horizon: 0xe0eef8,
      sunGlow: 0xfffaf0,
      cloudCol: 0xf8fbff,
      cloudCover: 0.50,
      fogColor: 0xd8e7f4,
      fogDensity: 0.24,
      sunDir: [0.34, 0.33, -0.88],
      sunColor: 0xfcfdff,
      sunInt: 2.38,
      hemiSky: 0xd8ecfc,
      hemiGround: 0xc8daf0,
      hemiInt: 0.86,
      envInt: 0.88,
      exposure: 1.03,
      mistStrength: 0.28,
      roadRoughness: 0.56,
      roadMetalness: 0.09,
      roadEnvInt: 0.60,
      roadNormalScale: 0.48,
      roadColor: 0xd4dbe4,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x8ea3b8,
      mid: 0xb4c5d4,
      horizon: 0xdbe6f0,
      sunGlow: 0xf2f7fc,
      cloudCol: 0xdce6f0,
      cloudCover: 0.84,
      fogColor: 0xcddae5,
      fogDensity: 0.78,
      sunDir: [0.28, 0.28, -0.92],
      sunColor: 0xeef5fc,
      sunInt: 1.42,
      hemiSky: 0xcddbe8,
      hemiGround: 0xaab9ca,
      hemiInt: 0.82,
      envInt: 0.78,
      exposure: 1.00,
      mistStrength: 0.74,
      roadRoughness: 0.44,
      roadMetalness: 0.14,
      roadEnvInt: 0.78,
      roadNormalScale: 0.44,
      roadColor: 0xcbd4df,
      lightsActive: true,
      lampIntensity: 1.30,
    },
    sunset: {
      zenith: 0x1b2f5a,
      mid: 0x646e96,
      horizon: 0xe4b8b0,
      sunGlow: 0xffe6c4,
      cloudCol: 0xeae0e8,
      cloudCover: 0.52,
      fogColor: 0xa49eb4,
      fogDensity: 0.28,
      sunDir: [-0.36, 0.18, -0.91],
      sunColor: 0xffe2be,
      sunInt: 2.08,
      hemiSky: 0xa4b4d8,
      hemiGround: 0x8c96ae,
      hemiInt: 0.68,
      envInt: 0.84,
      exposure: 1.01,
      mistStrength: 0.30,
      roadRoughness: 0.48,
      roadMetalness: 0.13,
      roadEnvInt: 0.76,
      roadNormalScale: 0.44,
      roadColor: 0xd4dae4,
      lightsActive: true,
      lampIntensity: 1.25,
    },
    night: {
      zenith: 0x060c18,
      mid: 0x122036,
      horizon: 0x223858,
      sunGlow: 0xa8cef2,
      cloudCol: 0x263a58,
      cloudCover: 0.42,
      fogColor: 0x182a44,
      fogDensity: 0.32,
      sunDir: [0.26, 0.28, -0.92],
      sunColor: 0xa6c8ee,
      sunInt: 0.62,
      hemiSky: 0x345078,
      hemiGround: 0x3a4d68,
      hemiInt: 0.46,
      envInt: 0.52,
      exposure: 0.96,
      mistStrength: 0.28,
      roadRoughness: 0.40,
      roadMetalness: 0.16,
      roadEnvInt: 0.86,
      roadNormalScale: 0.40,
      roadColor: 0xbdd2e8,
      lightsActive: true,
      lampIntensity: 1.65,
    },
  },
  'hw-pine': {
    day: {
      zenith: 0x2468c6,
      mid: 0x72b0e4,
      horizon: 0xd8eaf6,
      sunGlow: 0xfff8e6,
      cloudCol: 0xf8fbff,
      cloudCover: 0.44,
      fogColor: 0xcbe0f0,
      fogDensity: 0.21,
      sunDir: [0.36, 0.34, -0.87],
      sunColor: 0xfff8e6,
      sunInt: 2.74,
      hemiSky: 0xd0e8fc,
      hemiGround: 0x5c7546,
      hemiInt: 0.82,
      envInt: 0.94,
      exposure: 1.04,
      mistStrength: 0.24,
      roadRoughness: 0.62,
      roadMetalness: 0.07,
      roadEnvInt: 0.54,
      roadNormalScale: 0.50,
      roadColor: 0xdce0e6,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x8ea3b4,
      mid: 0xb2c3ce,
      horizon: 0xd5dfe5,
      sunGlow: 0xf2f7f8,
      cloudCol: 0xd2dde4,
      cloudCover: 0.82,
      fogColor: 0xc5d2da,
      fogDensity: 0.74,
      sunDir: [0.30, 0.28, -0.91],
      sunColor: 0xedf4f6,
      sunInt: 1.48,
      hemiSky: 0xc8d6de,
      hemiGround: 0x52624c,
      hemiInt: 0.76,
      envInt: 0.78,
      exposure: 1.00,
      mistStrength: 0.72,
      roadRoughness: 0.46,
      roadMetalness: 0.13,
      roadEnvInt: 0.76,
      roadNormalScale: 0.44,
      roadColor: 0xcfd6de,
      lightsActive: true,
      lampIntensity: 1.35,
    },
    sunset: {
      zenith: 0x1a2c54,
      mid: 0x5e678c,
      horizon: 0xe0ac96,
      sunGlow: 0xffe6bc,
      cloudCol: 0xe2d4d8,
      cloudCover: 0.46,
      fogColor: 0x9490a2,
      fogDensity: 0.26,
      sunDir: [-0.38, 0.18, -0.91],
      sunColor: 0xffdca8,
      sunInt: 2.35,
      hemiSky: 0x94acd2,
      hemiGround: 0x4b563c,
      hemiInt: 0.64,
      envInt: 0.86,
      exposure: 1.02,
      mistStrength: 0.30,
      roadRoughness: 0.50,
      roadMetalness: 0.12,
      roadEnvInt: 0.74,
      roadNormalScale: 0.45,
      roadColor: 0xd8dce4,
      lightsActive: true,
      lampIntensity: 1.25,
    },
    night: {
      zenith: 0x050a14,
      mid: 0x0f1c30,
      horizon: 0x1a2c44,
      sunGlow: 0x8bb4e6,
      cloudCol: 0x1e2e46,
      cloudCover: 0.36,
      fogColor: 0x111f33,
      fogDensity: 0.30,
      sunDir: [0.24, 0.28, -0.93],
      sunColor: 0x94bcf0,
      sunInt: 0.56,
      hemiSky: 0x263d62,
      hemiGround: 0x18241b,
      hemiInt: 0.38,
      envInt: 0.48,
      exposure: 0.96,
      mistStrength: 0.25,
      roadRoughness: 0.42,
      roadMetalness: 0.16,
      roadEnvInt: 0.84,
      roadNormalScale: 0.42,
      roadColor: 0xbed2e6,
      lightsActive: true,
      lampIntensity: 1.65,
    },
  },
  'hw-canyon': {
    day: {
      zenith: 0x2b6ec2,
      mid: 0x7cb2de,
      horizon: 0xdbe6ef,
      sunGlow: 0xfff8eb,
      cloudCol: 0xf6f8fb,
      cloudCover: 0.46,
      fogColor: 0xd2dee8,
      fogDensity: 0.24,
      sunDir: [0.34, 0.32, -0.88],
      sunColor: 0xfff9f0,
      sunInt: 2.55,
      hemiSky: 0xcfe2f4,
      hemiGround: 0x6f6458,
      hemiInt: 0.78,
      envInt: 0.92,
      exposure: 1.00,
      mistStrength: 0.38,
      roadRoughness: 0.66,
      roadMetalness: 0.06,
      roadEnvInt: 0.56,
      roadNormalScale: 0.55,
      roadColor: 0xd8dce2,
      lightsActive: false,
      lampIntensity: 0.0,
    },
    dawn: {
      zenith: 0x8ea3b8,
      mid: 0xb0c0ce,
      horizon: 0xd2dce4,
      sunGlow: 0xeef4f8,
      cloudCol: 0xcad5de,
      cloudCover: 0.86,
      fogColor: 0xc2cfd9,
      fogDensity: 0.80,
      sunDir: [0.28, 0.28, -0.92],
      sunColor: 0xe6eff6,
      sunInt: 1.25,
      hemiSky: 0xc6d4e0,
      hemiGround: 0x555e68,
      hemiInt: 0.76,
      envInt: 0.76,
      exposure: 0.99,
      mistStrength: 0.76,
      roadRoughness: 0.42,
      roadMetalness: 0.14,
      roadEnvInt: 0.82,
      roadNormalScale: 0.42,
      roadColor: 0xcbd2da,
      lightsActive: true,
      lampIntensity: 1.65,
    },
    sunset: {
      zenith: 0x1a2c54,
      mid: 0x5c668a,
      horizon: 0xdca896,
      sunGlow: 0xffe6bd,
      cloudCol: 0xddd0d4,
      cloudCover: 0.44,
      fogColor: 0x908b9e,
      fogDensity: 0.27,
      sunDir: [-0.40, 0.17, -0.90],
      sunColor: 0xffdcae,
      sunInt: 2.15,
      hemiSky: 0x8ea6ce,
      hemiGround: 0x424754,
      hemiInt: 0.62,
      envInt: 0.84,
      exposure: 1.00,
      mistStrength: 0.34,
      roadRoughness: 0.50,
      roadMetalness: 0.12,
      roadEnvInt: 0.78,
      roadNormalScale: 0.44,
      roadColor: 0xd6dae2,
      lightsActive: true,
      lampIntensity: 1.25,
    },
    night: {
      zenith: 0x040814,
      mid: 0x0c1730,
      horizon: 0x1a2a4a,
      sunGlow: 0x9ec4f0,
      cloudCol: 0x1c2c46,
      cloudCover: 0.28,
      fogColor: 0x0e182c,
      fogDensity: 0.32,
      sunDir: [0.26, 0.28, -0.92],
      sunColor: 0x90b8ec,
      sunInt: 0.48,
      hemiSky: 0x284068,
      hemiGround: 0x161820,
      hemiInt: 0.34,
      envInt: 0.46,
      exposure: 0.95,
      mistStrength: 0.26,
      roadRoughness: 0.42,
      roadMetalness: 0.16,
      roadEnvInt: 0.88,
      roadNormalScale: 0.40,
      roadColor: 0xbad0e6,
      lightsActive: true,
      lampIntensity: 2.05,
    },
  },
  'hw-desert': {
    day: {
      zenith: 0x1e65bc,
      mid: 0x6caae0,
      horizon: 0xeadbc2,
      sunGlow: 0xfff7e2,
      cloudCol: 0xfbf7ef,
      cloudCover: 0.28,
      fogColor: 0xe4d5bc,
      fogDensity: 0.20,
      sunDir: [0.38, 0.38, -0.84],
      sunColor: 0xfff5de,
      sunInt: 2.75,
      hemiSky: 0xcce2f6,
      hemiGround: 0x9c7648,
      hemiInt: 0.72,
      envInt: 0.74,
      exposure: 1.00,
      mistStrength: 0.18,
      lightsActive: false,
      lampIntensity: 0.0,
      roadRoughness: 0.66,
      roadMetalness: 0.06,
      roadEnvInt: 0.44,
      roadNormalScale: 0.44,
      roadColor: 0xffffff,
      skyBrightness: 1.03,
      skyFogTintMix: 0.04,
    },
    dawn: {
      zenith: 0x8ea0b0,
      mid: 0xb8c2ca,
      horizon: 0xded9ce,
      sunGlow: 0xf6f2e8,
      cloudCol: 0xdadbd6,
      cloudCover: 0.76,
      fogColor: 0xd0cec4,
      fogDensity: 0.74,
      sunDir: [0.34, 0.25, -0.90],
      sunColor: 0xf2efe6,
      sunInt: 1.42,
      hemiSky: 0xc8d2da,
      hemiGround: 0x766048,
      hemiInt: 0.72,
      envInt: 0.64,
      exposure: 0.98,
      mistStrength: 0.68,
      lightsActive: true,
      lampIntensity: 1.2,
      roadRoughness: 0.50,
      roadMetalness: 0.09,
      roadEnvInt: 0.56,
      roadNormalScale: 0.42,
      roadColor: 0xe6e8ec,
      skyBrightness: 0.98,
      skyFogTintMix: 0.30,
    },
    sunset: {
      zenith: 0x1a2854,
      mid: 0x62628c,
      horizon: 0xe4ab8e,
      sunGlow: 0xffe5b8,
      cloudCol: 0xe6d4ce,
      cloudCover: 0.34,
      fogColor: 0xa08e9a,
      fogDensity: 0.25,
      sunDir: [-0.42, 0.17, -0.89],
      sunColor: 0xffd7a4,
      sunInt: 2.28,
      hemiSky: 0x9aa4c8,
      hemiGround: 0x6b5038,
      hemiInt: 0.62,
      envInt: 0.80,
      exposure: 0.99,
      mistStrength: 0.26,
      lightsActive: true,
      lampIntensity: 1.2,
      roadRoughness: 0.52,
      roadMetalness: 0.10,
      roadEnvInt: 0.72,
      roadNormalScale: 0.46,
      roadColor: 0xe8e4e0,
      skyBrightness: 1.05,
      skyFogTintMix: 0.07,
    },
    night: {
      zenith: 0x050914,
      mid: 0x111d34,
      horizon: 0x202e4b,
      sunGlow: 0x94b8e6,
      cloudCol: 0x1e2c44,
      cloudCover: 0.20,
      fogColor: 0x141f33,
      fogDensity: 0.26,
      sunDir: [0.28, 0.28, -0.92],
      sunColor: 0x8bb4e6,
      sunInt: 0.46,
      hemiSky: 0x24385c,
      hemiGround: 0x221c14,
      hemiInt: 0.34,
      envInt: 0.54,
      exposure: 0.94,
      mistStrength: 0.20,
      lightsActive: true,
      lampIntensity: 1.6,
      roadRoughness: 0.42,
      roadMetalness: 0.13,
      roadEnvInt: 0.78,
      roadNormalScale: 0.46,
      roadColor: 0xdce6f5,
      skyBrightness: 1.03,
      skyFogTintMix: 0.05,
    },
  },
  'hw-city': {
    day: {
      zenith: 0x2268c8,
      mid: 0x72b0e6,
      horizon: 0xd0e4f6,
      sunGlow: 0xfff8ec,
      cloudCol: 0xf8fbff,
      cloudCover: 0.42,
      fogColor: 0xc5dcf2,
      fogDensity: 0.26,
      sunDir: [0.32, 0.32, -0.89],
      sunColor: 0xfff7ea,
      sunInt: 2.68,
      hemiSky: 0xd4eaff,
      hemiGround: 0x5c5e62,
      hemiInt: 0.86,
      envInt: 0.78,
      exposure: 1.02,
      mistStrength: 0.20,
      lightsActive: false,
      lampIntensity: 0.0,
      roadRoughness: 0.70,
      roadMetalness: 0.06,
      roadEnvInt: 0.38,
      roadNormalScale: 0.44,
      roadColor: 0xffffff,
      skyBrightness: 1.02,
      skyFogTintMix: 0.04,
    },
    dawn: {
      // Crisp Silver-Blue Urban Morning Fog (layered skyscraper silhouettes + volumetric light shafts)
      zenith: 0x8ea2b6,
      mid: 0xb0c0ce,
      horizon: 0xced9e2,
      sunGlow: 0xebf2f8,
      cloudCol: 0xcbd6e0,
      cloudCover: 0.88,
      fogColor: 0xbac8d5,
      fogDensity: 1.18,
      sunDir: [0.22, 0.28, -0.93],
      sunColor: 0xe2ecf5,
      sunInt: 1.05,
      hemiSky: 0xc2d0dc,
      hemiGround: 0x5a6572,
      hemiInt: 0.86,
      envInt: 0.66,
      exposure: 0.98,
      mistStrength: 0.84,
      lightsActive: true,
      lampIntensity: 1.55,
      roadRoughness: 0.48,
      roadMetalness: 0.10,
      roadEnvInt: 0.58,
      roadNormalScale: 0.40,
      roadColor: 0xdfe7f0,
      skyBrightness: 0.98,
      skyFogTintMix: 0.36,
    },
    sunset: {
      zenith: 0x16244a,
      mid: 0x585e86,
      horizon: 0xdfa692,
      sunGlow: 0xffe4b5,
      cloudCol: 0xdfcfd2,
      cloudCover: 0.46,
      fogColor: 0x8e869c,
      fogDensity: 0.38,
      sunDir: [-0.36, 0.17, -0.92],
      sunColor: 0xffd8a8,
      sunInt: 2.25,
      hemiSky: 0x8ea4cc,
      hemiGround: 0x3b3e4c,
      hemiInt: 0.64,
      envInt: 0.84,
      exposure: 1.00,
      mistStrength: 0.30,
      lightsActive: true,
      lampIntensity: 1.48,
      roadRoughness: 0.52,
      roadMetalness: 0.10,
      roadEnvInt: 0.74,
      roadNormalScale: 0.46,
      roadColor: 0xdfe4ee,
      skyBrightness: 1.06,
      skyFogTintMix: 0.08,
    },
    night: {
      zenith: 0x050a1a,
      mid: 0x0e1934,
      horizon: 0x1a2b4d,
      sunGlow: 0x7ea8e6,
      cloudCol: 0x1a2a48,
      cloudCover: 0.34,
      fogColor: 0x0b1529,
      fogDensity: 0.42,
      sunDir: [0.24, 0.28, -0.93],
      sunColor: 0x7ca6e8,
      sunInt: 0.44,
      hemiSky: 0x20365e,
      hemiGround: 0x111624,
      hemiInt: 0.34,
      envInt: 0.56,
      exposure: 0.96,
      mistStrength: 0.24,
      lightsActive: true,
      lampIntensity: 1.85,
      roadRoughness: 0.40,
      roadMetalness: 0.14,
      roadEnvInt: 0.84,
      roadNormalScale: 0.48,
      roadColor: 0xdce6f5,
      skyBrightness: 1.04,
      skyFogTintMix: 0.06,
    },
  },
  'hw-coastal': {
    day: {
      zenith: 0x1c69c8,
      mid: 0x6ab4ea,
      horizon: 0xd4eaf8,
      sunGlow: 0xfff9ea,
      cloudCol: 0xf9fcff,
      cloudCover: 0.40,
      fogColor: 0xc6e2f4,
      fogDensity: 0.18,
      sunDir: [0.38, 0.36, -0.85],
      sunColor: 0xfff8e8,
      sunInt: 2.72,
      hemiSky: 0xc4e2f8,
      hemiGround: 0x46727c,
      hemiInt: 0.78,
      envInt: 0.80,
      exposure: 1.01,
      mistStrength: 0.18,
      lightsActive: false,
      lampIntensity: 0.0,
      roadRoughness: 0.64,
      roadMetalness: 0.07,
      roadEnvInt: 0.46,
      roadNormalScale: 0.44,
      roadColor: 0xffffff,
      skyBrightness: 1.04,
      skyFogTintMix: 0.04,
    },
    dawn: {
      zenith: 0x8ca4b8,
      mid: 0xb0c4d4,
      horizon: 0xd6e2ea,
      sunGlow: 0xf0f6fa,
      cloudCol: 0xd2dee6,
      cloudCover: 0.82,
      fogColor: 0xc4d4e0,
      fogDensity: 0.78,
      sunDir: [0.30, 0.26, -0.92],
      sunColor: 0xecf4f8,
      sunInt: 1.38,
      hemiSky: 0xc4d4e2,
      hemiGround: 0x425e70,
      hemiInt: 0.76,
      envInt: 0.68,
      exposure: 0.98,
      mistStrength: 0.72,
      lightsActive: true,
      lampIntensity: 1.35,
      roadRoughness: 0.46,
      roadMetalness: 0.10,
      roadEnvInt: 0.62,
      roadNormalScale: 0.40,
      roadColor: 0xe2eaf2,
      skyBrightness: 0.99,
      skyFogTintMix: 0.32,
    },
    sunset: {
      zenith: 0x182b56,
      mid: 0x5c6890,
      horizon: 0xe4aa96,
      sunGlow: 0xffe6ba,
      cloudCol: 0xe2d4da,
      cloudCover: 0.42,
      fogColor: 0x928ea6,
      fogDensity: 0.24,
      sunDir: [0.38, 0.16, -0.91],
      sunColor: 0xffd9aa,
      sunInt: 2.28,
      hemiSky: 0x96b0d6,
      hemiGround: 0x364a5c,
      hemiInt: 0.64,
      envInt: 0.86,
      exposure: 1.00,
      mistStrength: 0.26,
      lightsActive: true,
      lampIntensity: 1.25,
      roadRoughness: 0.50,
      roadMetalness: 0.10,
      roadEnvInt: 0.76,
      roadNormalScale: 0.46,
      roadColor: 0xe4e8f0,
      skyBrightness: 1.06,
      skyFogTintMix: 0.06,
    },
    night: {
      zenith: 0x050b18,
      mid: 0x10203a,
      horizon: 0x1c3456,
      sunGlow: 0x8bb8e8,
      cloudCol: 0x1c2f4d,
      cloudCover: 0.30,
      fogColor: 0x102038,
      fogDensity: 0.26,
      sunDir: [0.28, 0.28, -0.92],
      sunColor: 0x8bb6ea,
      sunInt: 0.50,
      hemiSky: 0x243e66,
      hemiGround: 0x12263a,
      hemiInt: 0.38,
      envInt: 0.58,
      exposure: 0.94,
      mistStrength: 0.20,
      lightsActive: true,
      lampIntensity: 1.65,
      roadRoughness: 0.38,
      roadMetalness: 0.14,
      roadEnvInt: 0.86,
      roadNormalScale: 0.46,
      roadColor: 0xdce8f6,
      skyBrightness: 1.04,
      skyFogTintMix: 0.05,
    },
  },
};

function getBiomeTodPalette(biomeId, todKey) {
  const biomeSet = BIOME_TOD_PALETTES[biomeId] || BIOME_TOD_PALETTES['hw-city'];
  const bucket = toLegacyTodBucket(normalizePhase1TimeOfDay(todKey));
  return biomeSet[bucket] || biomeSet.day;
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

  const isCity = biome.id === 'hw-city';
  const isCanyon = biome.id === 'hw-canyon';
  const isSnow = biome.id === 'hw-snow';
  const isDesert = biome.id === 'hw-desert';

  // 1. Base tarmac tone: rich weathered dark-charcoal asphalt on `hw-city` and `hw-canyon` viaduct deck
  ctx.fillStyle = isCity ? '#2b2f37' : isCanyon ? '#272b33' : isSnow ? '#232933' : isDesert ? '#21262e' : '#1f242c';
  ctx.fillRect(0, 0, size, size);

  rCtx.fillStyle = isCity || isCanyon ? '#b8b8b8' : isSnow ? '#9c9c9c' : '#b2b2b2';
  rCtx.fillRect(0, 0, size, size);

  // Subtle weathered concrete/dust outer shoulder edge transition
  const edgeTint = isCity
    ? 'rgba(116, 120, 128, 0.20)'
    : isCanyon
      ? 'rgba(148, 152, 158, 0.24)'
      : isSnow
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

  // 2. Realistic twin wheel-track tire wear in each of the 4 lanes
  const laneCentersU = [0.16, 0.38, 0.62, 0.84];
  for (let i = 0; i < laneCentersU.length; i++) {
    const cx = laneCentersU[i] * size;
    const laneGrad = ctx.createLinearGradient(cx - 102, 0, cx + 102, 0);
    if (isCity || isCanyon) {
      // Deep dark-charcoal rubber wheel ruts contrasting with slightly lighter weathered lane crown
      laneGrad.addColorStop(0.0, 'rgba(0,0,0,0.0)');
      laneGrad.addColorStop(0.22, 'rgba(14,17,22,0.34)');
      laneGrad.addColorStop(0.35, 'rgba(10,12,17,0.46)');
      laneGrad.addColorStop(0.50, 'rgba(72,78,88,0.16)');
      laneGrad.addColorStop(0.65, 'rgba(10,12,17,0.46)');
      laneGrad.addColorStop(0.78, 'rgba(14,17,22,0.34)');
      laneGrad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    } else {
      laneGrad.addColorStop(0.0, 'rgba(0,0,0,0.0)');
      laneGrad.addColorStop(0.24, 'rgba(10,13,18,0.34)');
      laneGrad.addColorStop(0.36, 'rgba(7,10,15,0.44)');
      laneGrad.addColorStop(0.50, 'rgba(38,45,56,0.12)');
      laneGrad.addColorStop(0.64, 'rgba(7,10,15,0.44)');
      laneGrad.addColorStop(0.76, 'rgba(10,13,18,0.34)');
      laneGrad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    }
    ctx.fillStyle = laneGrad;
    ctx.fillRect(cx - 102, 0, 204, size);

    // Polished satin tire-wear roughness tracks so Sunset/Night/Fog catch authentic highway sheen
    const roughGrad = rCtx.createLinearGradient(cx - 96, 0, cx + 96, 0);
    if (isCity || isCanyon) {
      roughGrad.addColorStop(0.0, 'rgba(184,184,184,0.0)');
      roughGrad.addColorStop(0.30, 'rgba(98,98,98,0.68)');
      roughGrad.addColorStop(0.50, 'rgba(162,162,162,0.22)');
      roughGrad.addColorStop(0.70, 'rgba(98,98,98,0.68)');
      roughGrad.addColorStop(1.0, 'rgba(184,184,184,0.0)');
    } else {
      roughGrad.addColorStop(0.0, 'rgba(178,178,178,0.0)');
      roughGrad.addColorStop(0.30, 'rgba(112,112,112,0.65)');
      roughGrad.addColorStop(0.50, 'rgba(164,164,164,0.20)');
      roughGrad.addColorStop(0.70, 'rgba(112,112,112,0.65)');
      roughGrad.addColorStop(1.0, 'rgba(178,178,178,0.0)');
    }
    rCtx.fillStyle = roughGrad;
    rCtx.fillRect(cx - 96, 0, 192, size);
  }

  // 3. Multi-scale weathered stone aggregate & subtle paving seams
  let seed = 4099;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const grainCount = isCity || isCanyon ? 24000 : 16000;
  for (let i = 0; i < grainCount; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = rand() > 0.72 ? 3 : 2;
    const h = isCity || isCanyon ? (rand() > 0.65 ? 3 : 2) : rand() > 0.6 ? 4 : 2;
    const bright = rand() > 0.48;
    ctx.fillStyle = isCity || isCanyon
      ? bright
        ? 'rgba(165,175,190,0.095)'
        : 'rgba(8,10,14,0.20)'
      : bright
        ? 'rgba(148,163,184,0.065)'
        : 'rgba(6,9,14,0.18)';
    ctx.fillRect(x, y, w, h);

    rCtx.fillStyle = isCity || isCanyon
      ? bright
        ? 'rgba(210,210,210,0.22)'
        : 'rgba(112,112,112,0.22)'
      : bright
        ? 'rgba(215,215,215,0.22)'
        : 'rgba(120,120,120,0.22)';
    rCtx.fillRect(x, y, w, h);
  }

  // Subtle dark tar-seal longitudinal paving seams & transverse bridge deck expansion cracks
  ctx.fillStyle = isCity || isCanyon ? 'rgba(12, 15, 20, 0.48)' : 'rgba(12, 16, 22, 0.38)';
  ctx.fillRect(Math.round(0.272 * size) - 1, 0, 3, size);
  ctx.fillRect(Math.round(0.728 * size) - 1, 0, 3, size);
  if (isCanyon) {
    ctx.fillRect(Math.round(0.50 * size) - 1, 0, 3, size);
  }
  for (let y = 110; y < size; y += 256) {
    ctx.fillStyle = isCanyon ? 'rgba(10, 13, 18, 0.46)' : isCity ? 'rgba(14, 17, 22, 0.32)' : 'rgba(15, 20, 28, 0.24)';
    ctx.fillRect(46, y, size - 92, isCanyon ? 3 : 2);
  }

  // 4. Outer solid crisp white shoulder edge lines (U = 0.045 and U = 0.955)
  ctx.fillStyle = isCity || isCanyon ? '#f2f5f8' : '#f8fafc';
  ctx.fillRect(42, 0, 15, size);
  ctx.fillRect(size - 57, 0, 15, size);
  rCtx.fillStyle = isCity || isCanyon ? '#7a7a7a' : '#606060';
  rCtx.fillRect(42, 0, 15, size);
  rCtx.fillRect(size - 57, 0, 15, size);

  // Recessed shoulder rumble strips (skip on hw-canyon viaduct where concrete sidewalk curb meets outer edge line cleanly)
  if (!isCanyon) {
    for (let y = 0; y < size; y += 32) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.fillRect(16, y, 18, 12);
      ctx.fillRect(size - 34, y, 18, 12);
      ctx.fillStyle = isCity ? 'rgba(220, 168, 42, 0.50)' : 'rgba(245, 158, 11, 0.65)';
      ctx.fillRect(18, y + 12, 14, 6);
      ctx.fillRect(size - 32, y + 12, 14, 6);
    }
  }

  // 5. Center lane divider: hw-canyon uses 3 clean white dashed viaduct lanes (NO yellow center line!),
  //    while all other highways use a clean dark charcoal channel overlaid by razor-sharp 3D double-yellow ribbon strips!
  if (isCanyon) {
    ctx.fillStyle = '#f2f5f8';
    const centerLaneDivX = Math.round(0.50 * size) - 6;
    for (let y = 64; y < size; y += 512) {
      ctx.fillRect(centerLaneDivX, y, 12, 205);
    }
  } else {
    // Clean dark charcoal channel between twin yellow lines (3D crisp yellow ribbon strips overlay this on ALL non-canyon tracks!)
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(512 - 9, 0, 18, size);
    ctx.fillStyle = '#eab928';
    ctx.fillRect(512 - 20, 0, 11, size);
    ctx.fillRect(512 + 9, 0, 11, size);
  }

  // 6. Dashed white lane dividers between Lane 1/2 (U = 0.272) and Lane 3/4 (U = 0.728)
  // At repeat.y = 10 (12m/tile), 2 dashes per tile = authentic 6.0m highway dash rhythm!
  ctx.fillStyle = isCity || isCanyon ? '#f2f5f8' : '#f8fafc';
  const leftLaneDivX = Math.round(0.272 * size) - 6;
  const rightLaneDivX = Math.round(0.728 * size) - 6;
  for (let y = 64; y < size; y += 512) {
    ctx.fillRect(leftLaneDivX, y, 12, isCanyon ? 205 : 195);
    ctx.fillRect(rightLaneDivX, y, 12, isCanyon ? 205 : 195);
  }

  // Subtle painted lane-divider reflectors (hw-city, hw-canyon & hw-pine use crisp 3D raised cat's-eye studs!)
  if (!isCity && !isCanyon && biome.id !== 'hw-pine') {
    for (let y = 0; y < size; y += 512) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(leftLaneDivX + 2, y + 14, 8, 14);
      ctx.fillRect(rightLaneDivX + 2, y + 14, 8, 14);
    }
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
      // Fine-grained mineral asphalt aggregate + Sobel-friendly micro-heightfield (zero coarse bubble-wrap)
      const detNoise = nitroHash2d(x, y) - 0.5;
      const medNoise = nitroHash2d(x >> 2, y >> 2) - 0.5;
      let h = (nRand() - 0.5) * (isCity ? 0.08 : 0.10) + detNoise * 0.06 + medNoise * 0.04;
      // Longitudinal paving seams at lane dividers
      if (Math.abs(u - 0.272) < 0.004 || Math.abs(u - 0.728) < 0.004) {
        h -= isCity ? 0.16 : 0.22;
      }
      // Subtle transverse expansion joint
      if (isJointY && u > 0.05 && u < 0.95) {
        h -= isCity ? 0.09 : 0.12;
      }
      // Milled shoulder rumble strip grooves
      if (isRumbleY && (u < 0.036 || u > 0.964)) {
        h -= 0.34;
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
  const strength = isCity ? 0.58 : 0.68;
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
  albedoMap.anisotropy = 16;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 10);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 16;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(1, 10);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 16;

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
const sharedCityTextureLoader = new THREE.TextureLoader();

/**
 * Generates an aligned sparse (~28% lit) office window emissive mask matching the exact
 * column/row window grid of our photorealistic AI architectural facade textures so ONLY
 * glass panes glow at Sunset/Night/Fog (stone piers & mullions stay 100% dark!).
 */
function createAlignedWindowEmissiveMask(cols, rows, padXFrac, padTopFrac, padBotFrac, seedStart) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  let s = seedStart;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const litGrid = new Array(rows * cols).fill(0);
  for (let r = 0; r < rows; r++) {
    const floorOcc = rand() < 0.16 ? 0.09 : 0.24 + rand() * 0.14;
    let c = 0;
    while (c < cols) {
      if (rand() < floorOcc) {
        const span = 1 + Math.floor(rand() * 2.2);
        const tone = rand() < 0.62 ? 1 : rand() < 0.86 ? 2 : 3;
        for (let k = 0; k < span && c + k < cols; k++) {
          litGrid[r * cols + (c + k)] = tone;
        }
        c += span + 1;
      } else {
        c += 1;
      }
    }
  }

  const cellW = size / cols;
  const cellH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * cellH;
    for (let c = 0; c < cols; c++) {
      const litType = litGrid[r * cols + c];
      if (!litType) continue;
      const x0 = c * cellW;
      const px = Math.round(x0 + cellW * padXFrac);
      const py = Math.round(y0 + cellH * padTopFrac);
      const pw = Math.max(4, Math.round(cellW * (1 - padXFrac * 2)));
      const ph = Math.max(4, Math.round(cellH * (1 - padTopFrac - padBotFrac)));
      const bright = 0.72 + rand() * 0.28;
      const grad = ctx.createLinearGradient(px, py, px, py + ph);
      if (litType === 1) {
        grad.addColorStop(0.0, `rgba(255, 212, 138, ${bright.toFixed(2)})`);
        grad.addColorStop(0.65, `rgba(232, 166, 84, ${(bright * 0.80).toFixed(2)})`);
        grad.addColorStop(1.0, `rgba(138, 86, 36, ${(bright * 0.45).toFixed(2)})`);
      } else if (litType === 2) {
        grad.addColorStop(0.0, `rgba(255, 236, 198, ${bright.toFixed(2)})`);
        grad.addColorStop(0.65, `rgba(222, 196, 152, ${(bright * 0.76).toFixed(2)})`);
        grad.addColorStop(1.0, `rgba(126, 108, 82, ${(bright * 0.42).toFixed(2)})`);
      } else {
        grad.addColorStop(0.0, `rgba(198, 226, 255, ${(bright * 0.86).toFixed(2)})`);
        grad.addColorStop(0.65, `rgba(148, 188, 230, ${(bright * 0.66).toFixed(2)})`);
        grad.addColorStop(1.0, `rgba(76, 108, 148, ${(bright * 0.36).toFixed(2)})`);
      }
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, pw, ph);
      if (rand() < 0.45) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.fillRect(px, py, pw, Math.max(2, Math.round(ph * 0.24)));
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a crisp sunlit deciduous foliage cluster alpha texture for `hw-city` sidewalk trees.
 */
function createUrbanTreeFoliageTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  let s = 3191;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Layered dappled leaf clusters (dark inner shadow -> rich mid green -> sunlit lime top highlights)
  for (let i = 0; i < 290; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.62) * 96;
    const cx = 128 + Math.cos(angle) * dist * 1.05;
    const cy = 132 + Math.sin(angle) * dist * 0.96;
    const rx = 8 + rand() * 14;
    const ry = 6 + rand() * 10;
    const rot = rand() * Math.PI;
    const heightLight = 1.0 - (cy - 36) / 192;
    const shadeRoll = rand() * 0.45 + heightLight * 0.55;
    if (shadeRoll < 0.34) {
      ctx.fillStyle = 'rgba(34, 62, 28, 0.95)';
    } else if (shadeRoll < 0.68) {
      ctx.fillStyle = 'rgba(58, 98, 42, 0.96)';
    } else if (shadeRoll < 0.88) {
      ctx.fillStyle = 'rgba(84, 132, 54, 0.96)';
    } else {
      ctx.fillStyle = 'rgba(116, 158, 68, 0.95)';
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a bright smooth additive star-halo texture for `hw-city` streetlights in Night/Sunset/Fog.
 */
function createStreetlampHaloTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 250, 232, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 224, 158, 0.85)');
  grad.addColorStop(0.45, 'rgba(255, 188, 102, 0.32)');
  grad.addColorStop(0.75, 'rgba(255, 160, 72, 0.08)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal anamorphic lens flare streak
  const streak = ctx.createLinearGradient(6, 64, 122, 64);
  streak.addColorStop(0.0, 'rgba(255, 210, 140, 0.0)');
  streak.addColorStop(0.5, 'rgba(255, 238, 198, 0.48)');
  streak.addColorStop(1.0, 'rgba(255, 210, 140, 0.0)');
  ctx.fillStyle = streak;
  ctx.fillRect(6, 60, 116, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Loads & caches all 6 photorealistic AI sky + architectural facade textures + aligned emissive masks
 * for `hw-city`. Cached once at module level so switching TOD or restarting costs 0ms & 0 extra VRAM.
 */
function getSharedCitySkylineTextures() {
  if (cachedCitySkylineTexSet) return cachedCitySkylineTexSet;

  const loadAiSky = (url) => {
    const tex = sharedCityTextureLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(2, 1);
    tex.anisotropy = 4;
    return tex;
  };

  const loadAiFacade = (url) => {
    const tex = sharedCityTextureLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  };

  const skyMaps = {
    day: loadAiSky(citySkyDayUrl),
    sunset: loadAiSky(citySkySunsetUrl),
    night: loadAiSky(citySkyNightUrl),
    dawn: loadAiSky(citySkyFogUrl),
  };

  const limestoneFacadeMap = loadAiFacade(cityFacadeLimestoneUrl);
  const glassFacadeMap = loadAiFacade(cityFacadeGlassUrl);

  // Aligned sparse (~28% lit) emissive masks matching the exact window grids of each AI facade
  const limestoneEmissiveMap = createAlignedWindowEmissiveMask(6, 6, 0.16, 0.18, 0.16, 9187);
  const glassEmissiveMap = createAlignedWindowEmissiveMask(10, 7, 0.11, 0.16, 0.14, 5413);

  // Warm weathered concrete/stone cladding for cornices, podium trim & overpass decks
  const cSize = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = cSize;
  cCanvas.height = cSize;
  const cCtx = cCanvas.getContext('2d');
  cCtx.fillStyle = '#c4bfb6';
  cCtx.fillRect(0, 0, cSize, cSize);

  let cSeed = 4219;
  const cRand = () => {
    cSeed = (cSeed * 16807) % 2147483647;
    return (cSeed - 1) / 2147483646;
  };
  for (let row = 0; row < 8; row++) {
    const ry = row * 32;
    const tone = 186 + Math.floor((cRand() - 0.5) * 16);
    cCtx.fillStyle = `rgb(${tone + 4}, ${tone + 1}, ${tone - 5})`;
    cCtx.fillRect(0, ry, cSize, 31);
    cCtx.fillStyle = 'rgba(42, 38, 34, 0.28)';
    cCtx.fillRect(0, ry + 31, cSize, 1);
    for (let col = 0; col < 4; col++) {
      const cx = col * 64 + (row % 2) * 32;
      cCtx.fillStyle = 'rgba(42, 38, 34, 0.18)';
      cCtx.fillRect(cx % cSize, ry, 1, 31);
    }
  }
  for (let i = 0; i < 1100; i++) {
    const v = cRand() > 0.5 ? 235 : 108;
    cCtx.fillStyle = `rgba(${v},${v},${v},0.065)`;
    cCtx.fillRect(Math.floor(cRand() * cSize), Math.floor(cRand() * cSize), 2, 2);
  }
  const facadeCladdingMap = new THREE.CanvasTexture(cCanvas);
  facadeCladdingMap.colorSpace = THREE.SRGBColorSpace;
  facadeCladdingMap.wrapS = THREE.RepeatWrapping;
  facadeCladdingMap.wrapT = THREE.RepeatWrapping;
  facadeCladdingMap.anisotropy = 4;

  const streetTreeLeafMap = createUrbanTreeFoliageTexture();
  const streetlampHaloMap = createStreetlampHaloTexture();

  // Real 1K Photogrammetry Concrete Road Barrier PBR texture set (diff + normal + ARM roughness)
  const baseRaw =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL
      ? String(import.meta.env.BASE_URL)
      : '/';
  const pubBase = baseRaw.endsWith('/') ? baseRaw : `${baseRaw}/`;
  const loadBarrierPbr = (filename, isColor, repeatX = 18, repeatY = 1) => {
    const t = sharedCityTextureLoader.load(
      `${pubBase}models/env/concrete_road_barrier/textures/${filename}`
    );
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const barrierDiffMap = loadBarrierPbr('concrete_road_barrier_diff_1k.jpg', true, 16, 1);
  const barrierNormalMap = loadBarrierPbr('concrete_road_barrier_nor_gl_1k.jpg', false, 16, 1);
  const barrierArmMap = loadBarrierPbr('concrete_road_barrier_arm_1k.jpg', false, 16, 1);

  // Crisp high-resolution (1024x256) architectural metropolitan storefront / retail podium textures
  // Features granite piers, anodized aluminum mullions, transoms, recessed interior depth & refined lighting
  const sfCanvas = document.createElement('canvas');
  sfCanvas.width = 1024;
  sfCanvas.height = 256;
  const sfCtx = sfCanvas.getContext('2d');
  const sfEmCanvas = document.createElement('canvas');
  sfEmCanvas.width = 1024;
  sfEmCanvas.height = 256;
  const sfeCtx = sfEmCanvas.getContext('2d');

  // Dark architectural granite & steel frame base
  sfCtx.fillStyle = '#252a33';
  sfCtx.fillRect(0, 0, 1024, 256);
  sfeCtx.fillStyle = '#000000';
  sfeCtx.fillRect(0, 0, 1024, 256);

  // Subtle top cornice band + bottom stone plinth kickplate
  sfCtx.fillStyle = '#383e49';
  sfCtx.fillRect(0, 0, 1024, 28);
  sfCtx.fillStyle = '#181c23';
  sfCtx.fillRect(0, 28, 1024, 16);
  sfCtx.fillStyle = '#333942';
  sfCtx.fillRect(0, 224, 1024, 32);

  let sfSeed = 7109;
  const sfRand = () => {
    sfSeed = (sfSeed * 16807) % 2147483647;
    return (sfSeed - 1) / 2147483646;
  };
  const bayCount = 8;
  const bayW = 1024 / bayCount;
  for (let b = 0; b < bayCount; b++) {
    const x0 = b * bayW;
    // Sculpted stone granite pilaster between shopfront bays
    sfCtx.fillStyle = '#3b414c';
    sfCtx.fillRect(x0, 0, 16, 256);
    sfCtx.fillStyle = '#4c5360';
    sfCtx.fillRect(x0 + 2, 0, 4, 256);
    sfCtx.fillStyle = '#1c2028';
    sfCtx.fillRect(x0 + 16, 28, 4, 228);

    // Recessed architectural glass window bay (dark reflective glass in daylight!)
    const glassX = x0 + 20;
    const glassW = bayW - 24;
    const glassY = 48;
    const glassH = 172;
    const g = sfCtx.createLinearGradient(glassX, glassY, glassX, glassY + glassH);
    g.addColorStop(0, '#1d2734');
    g.addColorStop(0.45, '#2b394b');
    g.addColorStop(1, '#141b24');
    sfCtx.fillStyle = g;
    sfCtx.fillRect(glassX, glassY, glassW, glassH);

    // Subtle interior depth silhouette (ceiling soffit + counter/columns inside glass)
    sfCtx.fillStyle = 'rgba(10, 14, 20, 0.45)';
    sfCtx.fillRect(glassX, glassY, glassW, 24);
    sfCtx.fillRect(glassX, glassY + glassH - 36, glassW, 36);

    // Architectural storefront glow (only ~62% lit, refined & crisp — NEVER solid orange boxes!)
    const lit = sfRand() < 0.62;
    if (lit) {
      const styleRoll = sfRand();
      const eg = sfeCtx.createLinearGradient(glassX, glassY + 8, glassX, glassY + glassH);
      if (styleRoll < 0.52) {
        // Warm recessed boutique interior (soft ceiling downlight fading into floor shadow)
        eg.addColorStop(0, 'rgba(255, 228, 178, 0.72)');
        eg.addColorStop(0.35, 'rgba(235, 186, 118, 0.48)');
        eg.addColorStop(0.85, 'rgba(92, 68, 42, 0.24)');
        eg.addColorStop(1, 'rgba(24, 18, 12, 0.08)');
      } else if (styleRoll < 0.84) {
        // Crisp modern white/ice gallery showroom
        eg.addColorStop(0, 'rgba(222, 240, 255, 0.68)');
        eg.addColorStop(0.40, 'rgba(164, 202, 236, 0.44)');
        eg.addColorStop(0.85, 'rgba(64, 92, 122, 0.20)');
        eg.addColorStop(1, 'rgba(18, 28, 40, 0.06)');
      } else {
        // Subtle warm-amber cafe interior
        eg.addColorStop(0, 'rgba(255, 204, 134, 0.66)');
        eg.addColorStop(0.50, 'rgba(196, 128, 66, 0.38)');
        eg.addColorStop(1, 'rgba(34, 20, 12, 0.08)');
      }
      sfeCtx.fillStyle = eg;
      sfeCtx.fillRect(glassX + 4, glassY + 4, glassW - 8, glassH - 8);

      // Recessed ceiling downlight hotspots inside shop bay
      for (let d = 0; d < 3; d++) {
        const dx = glassX + 18 + d * ((glassW - 36) / 2);
        sfeCtx.fillStyle = styleRoll < 0.84 && styleRoll >= 0.52 ? 'rgba(225,245,255,0.85)' : 'rgba(255,238,200,0.85)';
        sfeCtx.fillRect(dx - 6, glassY + 6, 12, 6);
      }

      // Slim backlit storefront fascia sign bar above window
      sfeCtx.fillStyle =
        styleRoll < 0.52
          ? 'rgba(255, 212, 142, 0.72)'
          : styleRoll < 0.84
            ? 'rgba(120, 214, 255, 0.72)'
            : 'rgba(255, 168, 92, 0.70)';
      sfeCtx.fillRect(glassX + 12, 31, glassW - 24, 8);
    }

    // Crisp multi-pane anodized black aluminum window mullions & horizontal transom bar (drawn on BOTH albedo & emissive mask!)
    const drawMullions = (c) => {
      c.fillStyle = '#151920';
      // Horizontal transom bar (top quarter of window)
      c.fillRect(glassX, glassY + 42, glassW, 6);
      // 2 vertical interior window dividers creating 3 crisp retail glass panes per bay
      c.fillRect(glassX + Math.round(glassW * 0.33), glassY, 5, glassH);
      c.fillRect(glassX + Math.round(glassW * 0.66), glassY, 5, glassH);
      // Bottom window sill frame
      c.fillRect(glassX, glassY + glassH - 6, glassW, 6);
      // Interior low display counter silhouette
      c.fillStyle = '#0d1016';
      c.fillRect(glassX + 8, glassY + glassH - 30, glassW - 16, 24);
    };
    drawMullions(sfCtx);
    drawMullions(sfeCtx);
  }
  const storefrontMap = new THREE.CanvasTexture(sfCanvas);
  storefrontMap.colorSpace = THREE.SRGBColorSpace;
  storefrontMap.wrapS = THREE.RepeatWrapping;
  storefrontMap.wrapT = THREE.ClampToEdgeWrapping;
  storefrontMap.anisotropy = 8;

  const storefrontEmissiveMap = new THREE.CanvasTexture(sfEmCanvas);
  storefrontEmissiveMap.colorSpace = THREE.SRGBColorSpace;
  storefrontEmissiveMap.wrapS = THREE.RepeatWrapping;
  storefrontEmissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  storefrontEmissiveMap.anisotropy = 8;

  // --- PER-TOD DISTINCT METROPOLITAN TEXTURES ---
  // 1. Daytime / Sunset Civic Streetlamp Banner Texture (`METRO DISTRICT`)
  const banCanvas = document.createElement('canvas');
  banCanvas.width = 256;
  banCanvas.height = 512;
  const bCtx = banCanvas.getContext('2d');
  const banGrad = bCtx.createLinearGradient(0, 0, 0, 512);
  banGrad.addColorStop(0, '#0f3d7a');
  banGrad.addColorStop(0.55, '#14629c');
  banGrad.addColorStop(1, '#0b254a');
  bCtx.fillStyle = banGrad;
  bCtx.fillRect(0, 0, 256, 512);
  // Crisp gold & cyan architectural stripes + geometric civic crest
  bCtx.fillStyle = '#f5b82e';
  bCtx.fillRect(0, 0, 256, 28);
  bCtx.fillRect(0, 484, 256, 28);
  bCtx.fillStyle = '#38bdf8';
  bCtx.fillRect(18, 44, 220, 12);
  bCtx.fillStyle = '#ffffff';
  bCtx.font = 'bold 42px sans-serif';
  bCtx.textAlign = 'center';
  bCtx.fillText('METRO', 128, 175);
  bCtx.fillStyle = '#fbbf24';
  bCtx.font = 'bold 30px sans-serif';
  bCtx.fillText('GRAND PRIX', 128, 226);
  // Dynamic speed chevrons
  bCtx.fillStyle = 'rgba(56, 189, 248, 0.85)';
  for (let k = 0; k < 3; k++) {
    const cy = 285 + k * 48;
    bCtx.beginPath();
    bCtx.moveTo(44, cy + 28);
    bCtx.lineTo(128, cy);
    bCtx.lineTo(212, cy + 28);
    bCtx.lineTo(212, cy + 44);
    bCtx.lineTo(128, cy + 16);
    bCtx.lineTo(44, cy + 44);
    bCtx.closePath();
    bCtx.fill();
  }
  const cityBannerMap = new THREE.CanvasTexture(banCanvas);
  cityBannerMap.colorSpace = THREE.SRGBColorSpace;
  cityBannerMap.anisotropy = 4;

  // 2. Night-Only Vibrant Neon Metropolitan Billboard Texture (4 crisp colorful neon signs stacked)
  const nbCanvas = document.createElement('canvas');
  nbCanvas.width = 512;
  nbCanvas.height = 512;
  const nCtx = nbCanvas.getContext('2d');
  nCtx.fillStyle = '#070a14';
  nCtx.fillRect(0, 0, 512, 512);
  const drawNeonPanel = (x, y, w, h, borderCol, accentCol, headline, subline) => {
    const pg = nCtx.createLinearGradient(x, y, x + w, y + h);
    pg.addColorStop(0, '#091024');
    pg.addColorStop(1, '#140c28');
    nCtx.fillStyle = pg;
    nCtx.fillRect(x, y, w, h);
    nCtx.strokeStyle = borderCol;
    nCtx.lineWidth = 10;
    nCtx.strokeRect(x + 8, y + 8, w - 16, h - 16);
    nCtx.fillStyle = accentCol;
    nCtx.fillRect(x + 24, y + 26, w - 48, 10);
    nCtx.fillStyle = '#ffffff';
    nCtx.font = 'bold 54px sans-serif';
    nCtx.textAlign = 'center';
    nCtx.fillText(headline, x + w * 0.5, y + h * 0.54);
    nCtx.fillStyle = borderCol;
    nCtx.font = 'bold 28px sans-serif';
    nCtx.fillText(subline, x + w * 0.5, y + h * 0.80);
  };
  drawNeonPanel(0, 0, 512, 256, '#00f0ff', '#ff2a85', 'APEX TURBO', 'MIDNIGHT EXPRESS');
  drawNeonPanel(0, 256, 512, 256, '#ff3b9a', '#fbbf24', 'NEO TOKYO', 'DOWNTOWN 24H');
  const neonBillboardMap = new THREE.CanvasTexture(nbCanvas);
  neonBillboardMap.colorSpace = THREE.SRGBColorSpace;
  neonBillboardMap.anisotropy = 4;

  // 3. Soft Volumetric Light-Beam / Fog Lamp-Cone Gradient Texture
  const coneCanvas = document.createElement('canvas');
  coneCanvas.width = 128;
  coneCanvas.height = 256;
  const coneCtx = coneCanvas.getContext('2d');
  const coneGrad = coneCtx.createLinearGradient(0, 0, 0, 256);
  coneGrad.addColorStop(0.0, 'rgba(255, 246, 224, 0.85)');
  coneGrad.addColorStop(0.28, 'rgba(232, 242, 255, 0.36)');
  coneGrad.addColorStop(0.72, 'rgba(200, 220, 245, 0.10)');
  coneGrad.addColorStop(1.0, 'rgba(180, 204, 235, 0.0)');
  coneCtx.fillStyle = coneGrad;
  coneCtx.fillRect(0, 0, 128, 256);
  const volumetricBeamMap = new THREE.CanvasTexture(coneCanvas);
  volumetricBeamMap.colorSpace = THREE.SRGBColorSpace;

  cachedCitySkylineTexSet = {
    skyMaps,
    limestoneFacadeMap,
    glassFacadeMap,
    limestoneEmissiveMap,
    glassEmissiveMap,
    facadeCladdingMap,
    streetTreeLeafMap,
    streetlampHaloMap,
    barrierDiffMap,
    barrierNormalMap,
    barrierArmMap,
    storefrontMap,
    storefrontEmissiveMap,
    cityBannerMap,
    neonBillboardMap,
    volumetricBeamMap,
  };
  return cachedCitySkylineTexSet;
}

let cachedCanyonTexSet = null;

function getSharedCanyonTextures() {
  if (cachedCanyonTexSet) return cachedCanyonTexSet;

  const loader = new THREE.TextureLoader();
  const loadSky = (url) => {
    const tex = loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    return tex;
  };
  const skyMaps = {
    day: loadSky(canyonSkyDayUrl),
    sunset: loadSky(canyonSkySunsetUrl),
    night: loadSky(canyonSkyNightUrl),
    dawn: loadSky(canyonSkyFogUrl),
  };

  const loadRock = (rx, ry) => {
    const t = loader.load(canyonRockStrataUrl);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    return t;
  };
  const rockStrataMap = loadRock(11, 7);
  const tunnelRockMap = loadRock(3.5, 1.5);
  const shoulderRockMap = loadRock(2, 16);

  // Reuse real 1K photogrammetry concrete PBR maps + volumetric beam/halo maps from shared cache
  const sharedCity = getSharedCitySkylineTextures();

  // 1. Daytime Rustic Scenic Pass Signpost Texture (`RED CANYON PASS · 4,800 FT`)
  const signC = document.createElement('canvas');
  signC.width = 256;
  signC.height = 192;
  const sCtx = signC.getContext('2d');
  sCtx.fillStyle = '#4e2f1e';
  sCtx.fillRect(0, 0, 256, 192);
  sCtx.strokeStyle = '#d4a359';
  sCtx.lineWidth = 10;
  sCtx.strokeRect(10, 10, 236, 172);
  sCtx.fillStyle = '#fef3c7';
  sCtx.font = 'bold 30px sans-serif';
  sCtx.textAlign = 'center';
  sCtx.fillText('RED CANYON', 128, 66);
  sCtx.fillStyle = '#f59e0b';
  sCtx.font = 'bold 24px sans-serif';
  sCtx.fillText('SCENIC BRIDGE', 128, 108);
  sCtx.fillStyle = '#fde68a';
  sCtx.font = 'bold 20px sans-serif';
  sCtx.fillText('ELEV 4,800 FT', 128, 150);
  const scenicMarkerMap = new THREE.CanvasTexture(signC);
  scenicMarkerMap.colorSpace = THREE.SRGBColorSpace;
  scenicMarkerMap.anisotropy = 4;

  // 2. High-Visibility Reflective Amber/Black Canyon Chevron Guide Post Texture (Night)
  const chevC = document.createElement('canvas');
  chevC.width = 128;
  chevC.height = 128;
  const chCtx = chevC.getContext('2d');
  chCtx.fillStyle = '#181412';
  chCtx.fillRect(0, 0, 128, 128);
  chCtx.strokeStyle = '#ffb319';
  chCtx.lineWidth = 14;
  chCtx.strokeRect(7, 7, 114, 114);
  chCtx.fillStyle = '#ffbe2e';
  chCtx.beginPath();
  chCtx.moveTo(28, 22);
  chCtx.lineTo(66, 22);
  chCtx.lineTo(100, 64);
  chCtx.lineTo(66, 106);
  chCtx.lineTo(28, 106);
  chCtx.lineTo(62, 64);
  chCtx.closePath();
  chCtx.fill();
  const chevronGuideMap = new THREE.CanvasTexture(chevC);
  chevronGuideMap.colorSpace = THREE.SRGBColorSpace;
  chevronGuideMap.anisotropy = 4;

  // 3. Soft Organic Multi-Puff Valley Mist / Cloud-Sea Texture (smooth feathered edges, zero hot dot!)
  const mistC = document.createElement('canvas');
  mistC.width = 256;
  mistC.height = 256;
  const mCtx = mistC.getContext('2d');
  mCtx.clearRect(0, 0, 256, 256);
  const puffs = [
    [128, 128, 118, 0.26],
    [94, 118, 78, 0.20],
    [164, 134, 82, 0.20],
    [122, 96, 70, 0.18],
    [136, 158, 72, 0.18],
    [76, 146, 56, 0.14],
    [182, 108, 54, 0.14],
  ];
  for (let i = 0; i < puffs.length; i++) {
    const [px, py, pr, pa] = puffs[i];
    const g = mCtx.createRadialGradient(px, py, 0, px, py, pr);
    g.addColorStop(0.0, `rgba(255,255,255,${pa})`);
    g.addColorStop(0.55, `rgba(255,255,255,${(pa * 0.48).toFixed(3)})`);
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    mCtx.fillStyle = g;
    mCtx.beginPath();
    mCtx.arc(px, py, pr, 0, Math.PI * 2);
    mCtx.fill();
  }
  const valleyMistMap = new THREE.CanvasTexture(mistC);
  valleyMistMap.colorSpace = THREE.SRGBColorSpace;
  valleyMistMap.needsUpdate = true;

  cachedCanyonTexSet = {
    skyMaps,
    rockStrataMap,
    tunnelRockMap,
    shoulderRockMap,
    barrierDiffMap: sharedCity.barrierDiffMap,
    barrierNormalMap: sharedCity.barrierNormalMap,
    barrierArmMap: sharedCity.barrierArmMap,
    volumetricBeamMap: sharedCity.volumetricBeamMap,
    streetlampHaloMap: sharedCity.streetlampHaloMap,
    valleyMistMap,
    scenicMarkerMap,
    chevronGuideMap,
  };
  return cachedCanyonTexSet;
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
function makeWorldUvBox(wM, hM, dM, cxM, cyM, czM, WU, tileUM = 18.0, tileVM = 18.0) {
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
 * Builds 4 photorealistic metropolitan building archetypes synchronously (base Y = 0, centered on X/Z):
 *  - Profile 0: Continuous Warm Beige Limestone Street-Wall Podium Block (4-5 stories, AI limestone facade)
 *  - Profile 1: Towering Modern Blue-Grey Curtain-Wall Glass Skyscraper (AI glass facade)
 *  - Profile 2: Classic Sandstone/Limestone Setback Corporate High-Rise (AI limestone facade)
 *  - Profile 3: Sleek Twin-Setback Silver-Steel & Reflective Glass Financial Tower (AI glass facade)
 */
function buildCitySkyscraperProfiles(WU) {
  const profiles = [];

  // PROFILE 0: Continuous Warm Limestone Street-Wall Commercial Podium (14.5m W x 23.0m D x 18.0m H)
  {
    const glassParts = [
      makeWorldUvBox(14.0, 14.6, 22.6, 0, 3.2 + 7.3, 0, WU, 18.0, 18.0),
    ];
    const facadeParts = [
      // Ground-floor stone base framing dark commercial storefront strip
      makeWorldUvBox(14.5, 3.2, 23.2, 0, 1.6, 0, WU, 14.0, 10.0),
      // Classic horizontal stone cornice ledges & roof parapet
      makeWorldUvBox(14.8, 0.75, 23.4, 0, 3.4, 0, WU, 14.0, 8.0),
      makeWorldUvBox(14.9, 1.05, 23.6, 0, 18.1, 0, WU, 14.0, 8.0),
    ];
    const trimParts = [
      // Dark ground-floor retail recessed band & rooftop mechanical boxes
      makeWorldUvBox(14.62, 2.1, 22.4, 0, 1.35, 0, WU, 12.0, 8.0),
      makeWorldUvBox(6.2, 1.6, 8.0, -1.5, 19.4, 2.0, WU, 8.0, 8.0),
    ];
    profiles.push({
      name: 'limestone_street_podium',
      facadeKind: 'limestone',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 14.9, depthM: 23.6, heightM: 19.8 },
      facadeColor: 0xd8cfc2,
      glassTint: 0xf7f2ea,
      trimColor: 0x3b4048,
      glassRoughness: 0.56,
      glassMetalness: 0.14,
      glassEnvInt: 0.36,
    });
  }

  // PROFILE 1: Towering Modern Blue-Grey Curtain-Wall Glass Skyscraper (16.2m W x 18.4m D x 50.0m H)
  {
    const glassParts = [
      makeWorldUvBox(15.2, 31.0, 17.2, 0, 5.0 + 15.5, 0, WU, 22.0, 24.0),
      makeWorldUvBox(12.2, 12.0, 13.8, 0, 36.0 + 6.0, 0, WU, 22.0, 24.0),
      makeWorldUvBox(9.2, 4.6, 10.2, 0, 48.0 + 2.3, 0, WU, 22.0, 24.0),
    ];
    const facadeParts = [
      makeWorldUvBox(16.2, 5.0, 18.4, 0, 2.5, 0, WU, 14.0, 12.0),
      makeWorldUvBox(15.8, 0.9, 17.8, 0, 36.1, 0, WU, 14.0, 10.0),
      makeWorldUvBox(12.8, 0.85, 14.4, 0, 48.1, 0, WU, 14.0, 10.0),
    ];
    const trimParts = [
      makeWorldUvBox(9.8, 0.9, 10.8, 0, 52.8, 0, WU, 10.0, 10.0),
      makeWorldUvBox(4.8, 2.8, 5.2, 0, 54.5, 0, WU, 8.0, 8.0),
      makeWorldUvBox(0.32, 7.6, 0.32, 0, 59.4, 0, WU, 4.0, 8.0),
    ];
    profiles.push({
      name: 'glass_curtain_tower',
      facadeKind: 'glass',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 16.2, depthM: 18.4, heightM: 54.0 },
      facadeColor: 0x8e9aa8,
      glassTint: 0xeaf2fa,
      trimColor: 0x3b4858,
      glassRoughness: 0.24,
      glassMetalness: 0.34,
      glassEnvInt: 0.68,
    });
  }

  // PROFILE 2: Tall Warm Sandstone/Limestone Setback Corporate Tower (16.8m W x 19.0m D x 39.0m H)
  {
    const glassParts = [
      makeWorldUvBox(15.8, 24.0, 17.8, 0, 4.8 + 12.0, 0, WU, 18.0, 18.0),
      makeWorldUvBox(12.2, 9.6, 13.6, -0.8, 28.8 + 4.8, 0.6, WU, 18.0, 18.0),
    ];
    const facadeParts = [
      makeWorldUvBox(16.8, 4.8, 19.0, 0, 2.4, 0, WU, 14.0, 12.0),
      makeWorldUvBox(16.4, 1.0, 18.4, 0, 29.0, 0, WU, 14.0, 10.0),
      makeWorldUvBox(12.8, 0.95, 14.2, -0.8, 38.6, 0.6, WU, 14.0, 10.0),
    ];
    const trimParts = [
      makeWorldUvBox(5.6, 2.6, 5.4, 2.2, 30.8, -2.4, WU, 8.0, 8.0),
      makeWorldUvBox(5.0, 2.4, 4.8, -0.8, 40.2, 0.6, WU, 8.0, 8.0),
    ];
    profiles.push({
      name: 'limestone_highrise',
      facadeKind: 'limestone',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 16.8, depthM: 19.0, heightM: 40.5 },
      facadeColor: 0xd0c6b8,
      glassTint: 0xeee8df,
      trimColor: 0x4b525c,
      glassRoughness: 0.54,
      glassMetalness: 0.14,
      glassEnvInt: 0.38,
    });
  }

  // PROFILE 3: Sleek Twin-Setback Silver-Steel & Reflective Glass High-Rise (15.0m W x 16.6m D x 48.0m H)
  {
    const glassParts = [
      makeWorldUvBox(14.2, 22.0, 15.6, 0, 5.4 + 11.0, 0, WU, 20.0, 22.0),
      makeWorldUvBox(11.6, 13.0, 12.8, 0, 27.4 + 6.5, 0, WU, 20.0, 22.0),
      makeWorldUvBox(9.0, 7.0, 9.8, 0, 40.4 + 3.5, 0, WU, 20.0, 22.0),
    ];
    const facadeParts = [
      makeWorldUvBox(15.0, 5.4, 16.6, 0, 2.7, 0, WU, 12.0, 12.0),
      makeWorldUvBox(14.6, 0.9, 16.0, 0, 27.5, 0, WU, 12.0, 10.0),
      makeWorldUvBox(12.0, 0.9, 13.2, 0, 40.5, 0, WU, 12.0, 10.0),
    ];
    const trimParts = [
      makeWorldUvBox(9.4, 1.1, 10.2, 0, 47.9, 0, WU, 8.0, 8.0),
      makeWorldUvBox(0.26, 6.2, 0.26, -2.1, 51.4, 0, WU, 4.0, 8.0),
      makeWorldUvBox(0.26, 4.6, 0.26, 2.1, 50.6, 0, WU, 4.0, 8.0),
    ];
    profiles.push({
      name: 'sleek_steel_spire',
      facadeKind: 'glass',
      glassGeo: mergeSimpleGeometries(glassParts),
      facadeGeo: mergeSimpleGeometries(facadeParts),
      trimGeo: mergeSimpleGeometries(trimParts),
      boundsM: { widthM: 15.0, depthM: 16.6, heightM: 49.0 },
      facadeColor: 0x707d8e,
      glassTint: 0xd6e6f5,
      trimColor: 0x2f3b4a,
      glassRoughness: 0.22,
      glassMetalness: 0.40,
      glassEnvInt: 0.72,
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
    // Sunlit alpine open meadow ("khali maidan") pasture grass texture
    ctx.fillStyle = '#4e7c38';
    ctx.fillRect(0, 0, size, size);
    // Natural sun-dappled meadow grass & clover variation patches
    for (let i = 0; i < 820; i++) {
      const r = 8 + rand() * 26;
      const roll = rand();
      ctx.fillStyle =
        roll > 0.64
          ? 'rgba(104, 148, 66, 0.26)'
          : roll > 0.30
            ? 'rgba(64, 108, 44, 0.25)'
            : 'rgba(132, 152, 74, 0.18)';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Crisp directional meadow grass blades & fine soil texture
    for (let i = 0; i < 7200; i++) {
      const gx = Math.floor(rand() * size);
      const gy = Math.floor(rand() * size);
      const roll = rand();
      ctx.fillStyle =
        roll > 0.56
          ? 'rgba(136, 178, 82, 0.26)'
          : roll > 0.22
            ? 'rgba(46, 82, 34, 0.26)'
            : 'rgba(164, 182, 96, 0.16)';
      ctx.fillRect(gx, gy, 2, 5);
    }
  } else if (biome.id === 'hw-snow') {
    // Crisp bright wind-sculpted alpine powder snow albedo (clearly reads as snow from near & far!)
    ctx.fillStyle = '#f3f8fd';
    ctx.fillRect(0, 0, size, size);
    // Broad organic wind-swept sastrugi snowdrifts & pale glacier-blue shadow troughs
    for (let i = 0; i < 42; i++) {
      const cy = rand() * size;
      const amp = 10 + rand() * 20;
      const freq = (1 + Math.floor(rand() * 2)) * ((Math.PI * 2) / size);
      const phase = rand() * Math.PI * 2;
      const thick = 14 + rand() * 26;
      const isHighlight = i % 2 === 0;
      ctx.strokeStyle = isHighlight
        ? 'rgba(255, 255, 255, 0.62)'
        : 'rgba(182, 208, 236, 0.24)';
      ctx.lineWidth = thick;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const y = cy + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Fine crystalline powder snow glints & soft micro-drift shading
    for (let i = 0; i < 6200; i++) {
      const roll = rand();
      ctx.fillStyle =
        roll > 0.42
          ? 'rgba(255, 255, 255, 0.55)'
          : 'rgba(168, 196, 226, 0.16)';
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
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
  tex.repeat.set(
    biome.id === 'hw-pine' ? 14 : biome.id === 'hw-snow' ? 12 : 9,
    biome.id === 'hw-pine' ? 10 : biome.id === 'hw-snow' ? 8 : 6
  );
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = biome.id === 'hw-pine' || biome.id === 'hw-snow' ? 12 : 4;
  return tex;
}

/**
 * Generates procedural wind-sculpted snowdrift tangent-space normal map + crystalline
 * snow-sparkle roughness map so `hw-snow` slopes catch gleaming sunlit crests and soft
 * sky-blue drift shadows even from far away.
 */
function createSnowDriftPbrMaps() {
  const size = 256;
  const hBuf = new Float32Array(size * size);
  let seed = 6197;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2.0;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2.0;
      // Seamless periodic wind-swept sastrugi snow ripples + soft pillow mounds
      const drift1 = Math.sin(v * 3.0 + Math.sin(u * 2.0) * 1.15) * 0.42;
      const drift2 = Math.cos(u * 2.0 - v * 5.0 + Math.cos(v * 2.0) * 0.85) * 0.26;
      const pillow = Math.sin(u * 4.0 + v * 2.0) * Math.cos(v * 3.0 - u) * 0.20;
      const fine = (rand() - 0.5) * 0.10;
      hBuf[y * size + x] = drift1 + drift2 + pillow + fine;
    }
  }

  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);

  const strength = 2.2;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (hBuf[y * size + xp] - hBuf[y * size + xm]) * strength;
      const dy = (hBuf[yp * size + x] - hBuf[ym * size + x]) * strength;
      const invLen = 1.0 / Math.hypot(dx, dy, 1.0);
      const idx = (y * size + x) * 4;
      nImg.data[idx + 0] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(12, 8);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 12;

  return { normalMap };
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
  // 1. DEDICATED VOLUMETRIC ATMOSPHERIC SKY, 3D CLOUDS, SUN/MOON & SUN-RAYS ENGINE
  //    Shared globally across ALL 6 tracks (City, Canyon, Coastal, Desert, Snow, Pine)!
  // -------------------------------------------------------------------------
  const initPal = getBiomeTodPalette(biomeKey, currentTimeOfDay);
  const isCanyonBiome = biome.id === 'hw-canyon';
  const skyEngine = createAtmosphericSkyEngine({
    worldUnitsPerMeter: WU,
    baseGroundY: BASE_GROUND_Y,
    biomeId: biome.id,
    initialPalette: initPal,
    initialTimeOfDay: toLegacyTodBucket(normalizePhase1TimeOfDay(currentTimeOfDay)),
  });
  // Phase 1A: Unified LibreCorsa PhysicalSky renders the atmospheric sky + moving clouds globally
  skyEngine.group.visible = false;
  rootGroup.add(skyEngine.group);

  // -------------------------------------------------------------------------
  // 2. HIGH-CRAFT PBR HIGHWAY MATERIALS (Cached CanvasTextures per Biome)
  // -------------------------------------------------------------------------
  const sharedTexSet = getCachedSharedHighwayTextures();
  const biomeTexSet = getCachedBiomeHighwayTextures(biome);
  const asphaltTex = biomeTexSet.asphaltTex;
  const asphaltRoughTex = biomeTexSet.asphaltRoughTex;
  const asphaltNormalTex = biomeTexSet.asphaltNormalTex;

  const isCityBiome = biome.id === 'hw-city';
  const isPineBiome = biome.id === 'hw-pine';
  const isSnowBiome = biome.id === 'hw-snow';
  const isDesertBiome = biome.id === 'hw-desert';
  const isCoastalBiome = biome.id === 'hw-coastal';
  const hasPerTodRoadSheen =
    isCityBiome || isCanyonBiome || isPineBiome || isSnowBiome || isDesertBiome || isCoastalBiome;

  // Crisp weathered tarmac: dynamically tuned per TOD across all 6 highways for console-grade reflections!
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hasPerTodRoadSheen && initPal.roadColor !== undefined ? initPal.roadColor : 0xffffff),
      map: asphaltTex,
      roughnessMap: asphaltRoughTex,
      normalMap: asphaltNormalTex,
      normalScale: hasPerTodRoadSheen
        ? new THREE.Vector2((initPal.roadNormalScale ?? 0.44) * 0.34, (initPal.roadNormalScale ?? 0.44) * 0.34)
        : new THREE.Vector2(0.16, 0.16),
      roughness: hasPerTodRoadSheen && typeof initPal.roadRoughness === 'number' ? initPal.roadRoughness : biome.asphaltRoughness,
      metalness: hasPerTodRoadSheen && typeof initPal.roadMetalness === 'number' ? initPal.roadMetalness : biome.asphaltMetalness,
      envMapIntensity: hasPerTodRoadSheen && typeof initPal.roadEnvInt === 'number' ? initPal.roadEnvInt : 0.38,
    })
  );
  // Phase 1A: LibreCorsa wet asphalt sheen, anti-shimmer roughness, puddle mask & headlight streaks (single shared cache key!)
  applyAsphaltSheen(roadMat, 'lc26_asphalt_sheen_v5');

  // Master roadGeo reference for RealWorldMapBuilder API compatibility
  const masterRoadGeo = trackGeo(new THREE.PlaneGeometry(roadWidthWu, CHUNK_LEN_WU, 1, 1));
  masterRoadGeo.rotateX(-Math.PI / 2);

  const canyonPbrPack = isCanyonBiome ? getSharedCanyonTextures() : null;
  const concreteTex = sharedTexSet.concreteTex;
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isCanyonBiome ? 0xc2b2a0 : isCoastalBiome ? 0xe8e2d5 : 0xd5dde8),
      map: isCanyonBiome && canyonPbrPack?.barrierDiffMap ? canyonPbrPack.barrierDiffMap : concreteTex,
      normalMap: isCanyonBiome ? canyonPbrPack?.barrierNormalMap || null : null,
      normalScale: isCanyonBiome ? new THREE.Vector2(0.52, 0.52) : new THREE.Vector2(1, 1),
      roughness: isCanyonBiome ? 0.86 : 0.72,
      metalness: isCanyonBiome ? 0.04 : 0.08,
    })
  );

  const guardrailTex = sharedTexSet.guardrailTex;
  const guardrailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isCanyonBiome ? 0xb5afa8 : 0xcbd5e1),
      map: guardrailTex,
      roughness: isCanyonBiome ? 0.42 : 0.28,
      metalness: isCanyonBiome ? 0.72 : 0.84,
      envMapIntensity: isCanyonBiome ? 0.85 : 1.25,
    })
  );

  const guardrailPostMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isCanyonBiome ? 0x5c4a3c : 0x475569),
      roughness: 0.56,
      metalness: 0.62,
    })
  );

  const biomeTerrainTex = biomeTexSet.biomeTerrainTex;
  const snowPbrMaps = isSnowBiome ? createSnowDriftPbrMaps() : null;
  if (snowPbrMaps) {
    trackTex(snowPbrMaps.normalMap);
  }
  const desertPbrMaps = isDesertBiome ? createDesertSandRipplePbrMaps() : null;
  if (desertPbrMaps) {
    trackTex(desertPbrMaps.normalMap);
  }
  const coastalBeachTex = isCoastalBiome ? trackTex(createCoastalBeachSandTexture()) : null;

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xffffff),
      map:
        isCanyonBiome && canyonPbrPack?.rockStrataMap
          ? canyonPbrPack.rockStrataMap
          : isCoastalBiome && coastalBeachTex
            ? coastalBeachTex
            : biomeTerrainTex,
      normalMap: isCanyonBiome
        ? canyonPbrPack?.barrierNormalMap || null
        : snowPbrMaps
          ? snowPbrMaps.normalMap
          : desertPbrMaps
            ? desertPbrMaps.normalMap
            : null,
      normalScale: isCanyonBiome
        ? new THREE.Vector2(1.05, 1.05)
        : isSnowBiome
          ? new THREE.Vector2(0.58, 0.58)
          : isDesertBiome
            ? new THREE.Vector2(0.72, 0.72)
            : new THREE.Vector2(1, 1),
      roughness: isSnowBiome ? 0.78 : isDesertBiome ? 0.86 : isCoastalBiome ? 0.88 : isCanyonBiome ? 0.96 : 0.90,
      metalness: isSnowBiome || isDesertBiome ? 0.0 : isCanyonBiome ? 0.01 : 0.02,
      envMapIntensity: isSnowBiome ? 0.30 : isDesertBiome ? 0.24 : isCanyonBiome ? 0.10 : 0.22,
      vertexColors: true,
    })
  );

  const shoulderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(
        isCanyonBiome
          ? 0xa38268
          : isSnowBiome
            ? 0xf2f7fd
            : isDesertBiome
              ? 0xd6b078
              : isCoastalBiome
                ? 0xcbc2b0
                : biome.shoulderColor
      ),
      map:
        isCanyonBiome && canyonPbrPack?.shoulderRockMap
          ? canyonPbrPack.shoulderRockMap
          : isSnowBiome || isDesertBiome
            ? biomeTerrainTex
            : concreteTex,
      normalMap: snowPbrMaps
        ? snowPbrMaps.normalMap
        : desertPbrMaps
          ? desertPbrMaps.normalMap
          : null,
      normalScale: isSnowBiome
        ? new THREE.Vector2(0.36, 0.36)
        : isDesertBiome
          ? new THREE.Vector2(0.42, 0.42)
          : new THREE.Vector2(1, 1),
      roughness: isCanyonBiome ? 0.92 : isDesertBiome ? 0.86 : isSnowBiome ? 0.76 : 0.78,
      metalness: isCanyonBiome ? 0.03 : isSnowBiome || isDesertBiome ? 0.0 : 0.08,
    })
  );

  // AAA Fresnel-Reflective Pacific Ocean & Canyon River Shader Material
  const waterUniforms = {
    uTime: { value: 0.0 },
    uDeepColor: { value: new THREE.Color(0x06385c) },
    uShallowColor: { value: new THREE.Color(0x168ea4) },
    uFoamColor: { value: new THREE.Color(0xeaf6fb) },
    uSunColor: { value: new THREE.Color(0xfff5dc) },
    uSkyHorizon: { value: new THREE.Color(0xd4eaf8) },
    uSkyZenith: { value: new THREE.Color(0x1c69c8) },
    uSunDir: { value: new THREE.Vector3(0.38, 0.36, -0.85).normalize() },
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
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          float distFromRoad = abs(vWorldPos.x);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);

          // Multi-octave directional ocean wave derivatives -> crisp shimmering water normal
          float p1 = vWorldPos.z * 58.0 + vWorldPos.x * 26.0 + uTime * 1.85;
          float p2 = vWorldPos.x * 84.0 - vWorldPos.z * 42.0 - uTime * 1.45;
          float p3 = (vWorldPos.x - vWorldPos.z) * 135.0 + uTime * 2.55;
          float p4 = (vWorldPos.x * 0.6 + vWorldPos.z * 1.1) * 210.0 - uTime * 3.1;

          float dHx = cos(p1) * 0.042 + cos(p2) * 0.048 + cos(p3) * 0.028 + cos(p4) * 0.016;
          float dHz = cos(p1) * 0.056 - cos(p2) * 0.032 - cos(p3) * 0.028 + cos(p4) * 0.022;
          vec3 N = normalize(vec3(-dHx, 1.0, -dHz));

          // Shallow emerald-turquoise surf near shore transitioning to deep Pacific sapphire-navy
          float shallowBand = 1.0 - smoothstep(0.042, 0.24, distFromRoad);
          float swellMod = sin(p1 * 0.5) * 0.5 + 0.5;
          vec3 waterBody = mix(uDeepColor, uShallowColor, clamp(shallowBand * 0.82 + swellMod * 0.16, 0.0, 1.0));

          // Physically grounded Schlick Fresnel sky reflection
          float ndotv = clamp(dot(N, viewDir), 0.0, 1.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.2);
          vec3 reflDir = reflect(-viewDir, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(reflDir.y * 1.65, 0.0, 1.0));
          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.78, 0.08, 0.84));

          // Sparkling sun specular glitter path + warm grazing sheen
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + viewDir);
          float specSharp = pow(max(dot(N, H), 0.0), 140.0);
          float specBroad = pow(max(dot(N, H), 0.0), 18.0);
          float sparkleGate = smoothstep(0.35, 0.92, sin(p3) * 0.5 + 0.5);
          col += uSunColor * (specSharp * (1.25 + sparkleGate * 0.85) + specBroad * 0.22);

          // Animated rhythmic shoreline surf foam crests breaking along the seawall edge
          float surfWave = sin(distFromRoad * 175.0 - uTime * 3.1 + sin(vWorldPos.z * 26.0) * 1.6) * 0.5 + 0.5;
          float shoreEdge = 1.0 - smoothstep(0.041, 0.072, distFromRoad);
          float foamMask = shoreEdge * smoothstep(0.32, 0.86, surfWave + (1.0 - smoothstep(0.041, 0.050, distFromRoad)) * 0.6);
          col = mix(col, uFoamColor, clamp(foamMask * 0.82, 0.0, 0.88));

          // Soft atmospheric horizon blend far out over the bay
          float horizonFade = smoothstep(0.34, 0.74, distFromRoad);
          col = mix(col, uSkyHorizon, horizonFade * 0.42);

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
      // MASSIVE 104m-wide, 62m-deep open air canyon chasm directly beneath & beside the elevated viaduct (|X| = 0..52m stays -62m deep!)
      // Only rises far across the wide chasm (|X| >= 52m) into rugged stepped canyon walls so the bridge unmistakably floats high in the air!
      const wallRampA = THREE.MathUtils.smoothstep(dM, 48.0, 96.0);
      const wallRampB = THREE.MathUtils.smoothstep(dM, 78.0, 148.0);
      const farRimRamp = THREE.MathUtils.smoothstep(dM, 120.0, 200.0);
      const sharpCrag =
        Math.abs(Math.sin(zPhase * 3.0 + dM * 0.12 + sBias)) * 0.52 +
        Math.abs(Math.cos(zPhase * 5.0 - dM * 0.16 + sBias * 1.9)) * 0.32 +
        crag * 0.36;
      const climbM =
        wallRampA * (42.0 + sharpCrag * 24.0) +
        wallRampB * (36.0 + ridgeA * 18.0) +
        farRimRamp * (24.0 + ridgeB * 14.0);
      // Stepped geological sedimentary cliff ledges (zero smooth clay!)
      const stepped = Math.floor(climbM / 7.0) * 7.0 + THREE.MathUtils.smoothstep(climbM % 7.0, 1.0, 6.0) * 7.0;
      const cliffRiseM = THREE.MathUtils.lerp(climbM, stepped, 0.48);
      return -62.0 + cliffRiseM;
    }
    if (biome.id === 'hw-snow') {
      // Soft, pillowy wind-sculpted roadside snowbanks flowing into sweeping rolling alpine snowfields
      // (smooth snow-dune contours instead of harsh jagged rock walls so distant sides read purely as snow!)
      const softDriftA = Math.sin(zPhase + dM * 0.032 + sBias) * 0.5 + 0.5;
      const softDriftB = Math.cos(zPhase * 2.0 - dM * 0.048 + sBias * 1.3) * 0.5 + 0.5;
      const pillowBank = THREE.MathUtils.smoothstep(dM, 2.0, 28.0) * (1.8 + softDriftA * 2.4);
      const snowField = THREE.MathUtils.smoothstep(dM, 22.0, 105.0) * (6.2 + softDriftB * 5.8);
      const glacierSlope = THREE.MathUtils.smoothstep(dM, 75.0, 195.0) * (10.5 + softDriftA * 6.5);
      return pillowBank + snowField + glacierSlope;
    }
    if (biome.id === 'hw-pine') {
      // Wide open sunlit meadow ("khali maidan"): soft gentle rolling pasture from roadside out to ~115m,
      // rising softly only far on the distant horizon (115m..210m) into low scenic countryside hills!
      const gentleMeadow = THREE.MathUtils.smoothstep(dM, 6.0, 95.0) * (0.45 + ridgeA * 1.45 + ridgeB * 0.75);
      const distantRollingHills = THREE.MathUtils.smoothstep(dM, 110.0, 205.0) * (6.5 + crag * 7.5);
      return gentleMeadow + distantRollingHills;
    }
    if (biome.id === 'hw-desert') {
      // Sweeping wind-carved Mojave & Sahara sand dunes (smooth rolling crescent swells,
      // staying open & low near the highway so solar farms, cacti & horizon dunes shine!)
      const duneWaveA = Math.sin(zPhase + dM * 0.028 + sBias) * 0.5 + 0.5;
      const duneWaveB = Math.cos(zPhase * 2.0 - dM * 0.042 + sBias * 1.3) * 0.5 + 0.5;
      const nearFlat = THREE.MathUtils.smoothstep(dM, 4.0, 42.0) * (1.2 + duneWaveA * 2.1);
      const rollingDunes = THREE.MathUtils.smoothstep(dM, 32.0, 120.0) * (4.8 + duneWaveB * 5.2);
      const farDuneCrests = THREE.MathUtils.smoothstep(dM, 95.0, 200.0) * (6.2 + duneWaveA * 5.6);
      return nearFlat + rollingDunes + farDuneCrests;
    }
    if (biome.id === 'hw-coastal') {
      // Asymmetric Malibu / Mediterranean Coastline (-X left side only):
      // Wide sunlit golden sandy beach terrace (0..20m) rising smoothly into a scenic coastal bluff (20..210m)!
      const swellA = Math.sin(zPhase + dM * 0.032) * 0.5 + 0.5;
      const swellB = Math.cos(zPhase * 2.0 - dM * 0.045) * 0.5 + 0.5;
      const beachTerrace = THREE.MathUtils.smoothstep(dM, 2.5, 22.0) * (0.65 + swellA * 0.45);
      const villaBluff = THREE.MathUtils.smoothstep(dM, 20.0, 92.0) * (7.2 + swellB * 3.8);
      const coastalHill = THREE.MathUtils.smoothstep(dM, 82.0, 200.0) * (11.5 + swellA * 6.5);
      return beachTerrace + villaBluff + coastalHill;
    }
    if (biome.id === 'hw-city') {
      // Grounded urban concrete plaza + subtle outer highway sound-berm
      return THREE.MathUtils.smoothstep(dM, 26.0, 90.0) * 1.8;
    }
    return 0.0;
  }

  function createSideTerrainGeometry(sideSign) {
    const flankWidthWu = FLANK_WIDTH_M * WU;
    const g = trackGeo(
      new THREE.PlaneGeometry(flankWidthWu, CHUNK_LEN_WU, biome.id === 'hw-canyon' ? 40 : 28, biome.id === 'hw-canyon' ? 24 : 16)
    );
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const colBase = new THREE.Color(
      biome.id === 'hw-snow'
        ? 0xf7fbff
        : biome.id === 'hw-canyon'
          ? 0x5c4f45
          : biome.id === 'hw-pine'
            ? 0xc4dc9e
            : biome.id === 'hw-desert'
              ? 0xe8cb96
              : biome.id === 'hw-coastal'
                ? 0xf2d9ab
                : 0xbac4d0
    );
    const colSlope = new THREE.Color(
      biome.id === 'hw-snow'
        ? 0xe2eef9
        : biome.id === 'hw-canyon'
          ? 0x9b826d
          : biome.id === 'hw-pine'
            ? 0xa4c67f
            : biome.id === 'hw-desert'
              ? 0xd6a662
              : biome.id === 'hw-coastal'
                ? 0x8db072
                : 0x9aa6b5
    );
    const colCrest = new THREE.Color(
      biome.id === 'hw-snow'
        ? 0xffffff
        : biome.id === 'hw-canyon'
          ? 0xc8b29b
          : biome.id === 'hw-pine'
            ? 0x8cb06c
            : biome.id === 'hw-desert'
              ? 0xf2dba8
              : biome.id === 'hw-coastal'
                ? 0x5e8854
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

      const heightNorm =
        biome.id === 'hw-canyon'
          ? THREE.MathUtils.clamp((hM + 62.0) / 118.0, 0.0, 1.0)
          : biome.id === 'hw-snow'
            ? THREE.MathUtils.clamp(hM / 26.0, 0.0, 1.0)
            : biome.id === 'hw-desert'
              ? THREE.MathUtils.clamp(hM / 22.0, 0.0, 1.0)
              : biome.id === 'hw-coastal'
                ? THREE.MathUtils.clamp((distFromEdgeM - 18.0) / 68.0, 0.0, 1.0)
                : THREE.MathUtils.clamp(hM / 34.0, 0.0, 1.0);
      const strataBand = 0.5 + 0.5 * Math.sin(hM * 1.35 + lx * 0.04);
      if (heightNorm < 0.45) {
        tmp.copy(colBase).lerp(colSlope, heightNorm / 0.45);
      } else {
        tmp.copy(colSlope).lerp(colCrest, (heightNorm - 0.45) / 0.55);
      }
      if (biome.id === 'hw-canyon') {
        const creviceShade = 0.78 + strataBand * 0.28;
        tmp.multiplyScalar(creviceShade);
      } else if (biome.id === 'hw-desert') {
        tmp.multiplyScalar(0.92 + strataBand * 0.14);
      } else if (biome.id === 'hw-coastal') {
        tmp.multiplyScalar(0.93 + strataBand * 0.10);
      } else if (biome.id === 'hw-snow') {
        tmp.multiplyScalar(0.95 + strataBand * 0.06);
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

  // On `hw-coastal`, left (-X) is a golden sandy beach & Mediterranean bluff, while right (+X) is open Pacific Ocean!
  const leftTerrainSpec = createSideTerrainGeometry(-1);
  const rightTerrainSpec = !biome.hasCoastalWater ? createSideTerrainGeometry(1) : null;
  const coastalWaterWidthWu = 260.0 * WU;
  const coastalWaterGeo = biome.hasCoastalWater
    ? trackGeo(new THREE.PlaneGeometry(coastalWaterWidthWu, CHUNK_LEN_WU, 1, 1))
    : null;
  if (coastalWaterGeo) {
    coastalWaterGeo.rotateX(-Math.PI / 2);
  }
  const seawallGeo = biome.hasCoastalWater
    ? trackGeo(new THREE.BoxGeometry(1.6 * WU, 2.8 * WU, CHUNK_LEN_WU))
    : null;

  // Photogrammetry-skinned metropolitan sidewalks + sculpted sloped New Jersey concrete retaining wall (`hw-city`)
  const cityPbrPack = biome.id === 'hw-city' ? getSharedCitySkylineTextures() : null;
  const citySidewalkWidthWu = 34.0 * WU;
  const citySidewalkHeightWu = 0.24 * WU;
  const citySidewalkGeo =
    biome.id === 'hw-city'
      ? trackGeo(new THREE.BoxGeometry(citySidewalkWidthWu, citySidewalkHeightWu, CHUNK_LEN_WU))
      : null;
  const citySidewalkMat =
    biome.id === 'hw-city'
      ? trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(0xa6aab0),
            map: cityPbrPack?.barrierDiffMap || concreteTex,
            normalMap: cityPbrPack?.barrierNormalMap || null,
            normalScale: new THREE.Vector2(0.35, 0.35),
            roughnessMap: cityPbrPack?.barrierArmMap || null,
            roughness: 0.86,
            metalness: 0.04,
            envMapIntensity: 0.28,
          })
        )
      : null;
  // Sculpted sloped Jersey barrier cross-section (wide chamfered base + tapered upper wall!)
  let cityRetainingWallGeo = null;
  if (biome.id === 'hw-city') {
    const njBase = new THREE.BoxGeometry(0.76 * WU, 0.42 * WU, CHUNK_LEN_WU);
    njBase.translate(0, -0.38 * WU, 0);
    const njMid = new THREE.BoxGeometry(0.54 * WU, 0.36 * WU, CHUNK_LEN_WU);
    njMid.translate(0, -0.02 * WU, 0);
    const njTop = new THREE.BoxGeometry(0.36 * WU, 0.48 * WU, CHUNK_LEN_WU);
    njTop.translate(0, 0.36 * WU, 0);
    cityRetainingWallGeo = trackGeo(mergeSimpleGeometries([njBase, njMid, njTop]));
  }
  const cityRetainingWallMat =
    biome.id === 'hw-city'
      ? trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(0xc2c0ba),
            map: cityPbrPack?.barrierDiffMap || concreteTex,
            normalMap: cityPbrPack?.barrierNormalMap || null,
            normalScale: new THREE.Vector2(0.58, 0.58),
            roughnessMap: cityPbrPack?.barrierArmMap || null,
            roughness: 0.84,
            metalness: 0.05,
            envMapIntensity: 0.30,
          })
        )
      : null;
  const citySafetyRailGeo =
    biome.id === 'hw-city'
      ? trackGeo(new THREE.BoxGeometry(0.09 * WU, 0.09 * WU, CHUNK_LEN_WU))
      : null;

  // Razor-sharp 3D geometric double-yellow center lane stripes on ALL non-canyon highways!
  // Eliminates grazing-angle texture MIP blur on hw-pine, hw-snow, hw-desert, hw-coastal & hw-city.
  // (`hw-canyon` uses crisp 3 white dashed viaduct lanes with NO yellow center line!)
  let cityYellowLinesGeo = null;
  let cityYellowLinesMat = null;
  if (!isCanyonBiome) {
    const lineW = 0.13 * WU;
    const halfSep = 0.18 * WU; // 0.23m clean dark asphalt channel between the two 0.13m lines
    const leftStrip = new THREE.PlaneGeometry(lineW, CHUNK_LEN_WU, 1, 1);
    leftStrip.rotateX(-Math.PI / 2);
    leftStrip.translate(-halfSep, 0, 0);
    const rightStrip = new THREE.PlaneGeometry(lineW, CHUNK_LEN_WU, 1, 1);
    rightStrip.rotateX(-Math.PI / 2);
    rightStrip.translate(halfSep, 0, 0);
    cityYellowLinesGeo = trackGeo(mergeSimpleGeometries([leftStrip, rightStrip]));
    cityYellowLinesMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4c430,
        roughness: 0.50,
        metalness: 0.04,
        envMapIntensity: 0.32,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
  }

  // Elevated Concrete Viaduct Deck, Sidewalk Curbs, Open Vertical-Bar Steel Bridge Railings & Plunging Chasm Piers (`hw-canyon` ONLY)
  let canyonViaductConcreteGeo = null;
  let canyonViaductConcreteMat = null;
  let canyonViaductRailingGeo = null;
  let canyonViaductSteelMat = null;
  if (isCanyonBiome) {
    canyonViaductConcreteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xc2c5c8),
        map: canyonPbrPack?.barrierDiffMap || concreteTex,
        normalMap: canyonPbrPack?.barrierNormalMap || null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: canyonPbrPack?.barrierArmMap || null,
        roughness: 0.88,
        metalness: 0.03,
        envMapIntensity: 0.22,
      })
    );
    canyonViaductSteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x2a2f36),
        roughness: 0.50,
        metalness: 0.72,
        envMapIntensity: 0.48,
      })
    );

    // 1. Sleek Elevated Concrete Viaduct Slab + Light-Grey Sidewalk Curbs + Plunging -64m Support Piers
    const cParts = [];
    // Underside structural box-girder deck slab beneath the 4-lane asphalt + sidewalks
    const deckSlab = new THREE.BoxGeometry(21.4 * WU, 1.55 * WU, CHUNK_LEN_WU);
    deckSlab.translate(0, -0.78 * WU, 0);
    cParts.push(deckSlab);

    for (const side of [-1, 1]) {
      // Crisp light-grey concrete viaduct sidewalk curb flush along road outer white line (|X| = 9.0m..10.65m)
      const sidewalk = new THREE.BoxGeometry(1.65 * WU, 0.30 * WU, CHUNK_LEN_WU);
      sidewalk.translate(side * 9.82 * WU, 0.14 * WU, 0);
      cParts.push(sidewalk);

      // Outer cantilevered concrete fascia edge girder lip
      const fascia = new THREE.BoxGeometry(0.38 * WU, 1.90 * WU, CHUNK_LEN_WU);
      fascia.translate(side * 10.70 * WU, -0.75 * WU, 0);
      cParts.push(fascia);
    }

    // Tall tapered concrete viaduct piers every 60m (z = -30, +30) plunging -64m straight down into the deep open canyon gorge!
    for (const pierZ of [-30.0, 30.0]) {
      const capBeam = new THREE.BoxGeometry(20.6 * WU, 1.75 * WU, 2.5 * WU);
      capBeam.translate(0, -2.45 * WU, pierZ * WU);
      cParts.push(capBeam);
      for (const side of [-1, 1]) {
        const col = new THREE.BoxGeometry(1.80 * WU, 64.0 * WU, 2.2 * WU);
        col.translate(side * 8.1 * WU, -34.5 * WU, pierZ * WU);
        cParts.push(col);
      }
    }
    canyonViaductConcreteGeo = trackGeo(mergeSimpleGeometries(cParts));

    // 2. Open Airy Vertical-Bar Dark Steel Bridge Railings along both outer viaduct curbs (|X| = 10.42m)
    const rParts = [];
    const railX = 10.42 * WU;
    for (const side of [-1, 1]) {
      const sx = side * railX;
      // Sleek top handrail + upper horizontal bar + lower horizontal bar (85% open air so player sees straight into the deep chasm!)
      const topBar = new THREE.BoxGeometry(0.12 * WU, 0.08 * WU, CHUNK_LEN_WU);
      topBar.translate(sx, 1.24 * WU, 0);
      rParts.push(topBar);

      const midBar = new THREE.BoxGeometry(0.065 * WU, 0.05 * WU, CHUNK_LEN_WU);
      midBar.translate(sx, 1.04 * WU, 0);
      rParts.push(midBar);

      const botBar = new THREE.BoxGeometry(0.065 * WU, 0.05 * WU, CHUNK_LEN_WU);
      botBar.translate(sx, 0.36 * WU, 0);
      rParts.push(botBar);

      // Structural steel stanchion posts every 5.0m (24 posts/side/chunk)
      for (let zM = -57.5; zM <= 58.0; zM += 5.0) {
        const post = new THREE.BoxGeometry(0.11 * WU, 0.98 * WU, 0.11 * WU);
        post.translate(sx, 0.78 * WU, zM * WU);
        rParts.push(post);
      }

      // Crisp open vertical steel picket bars every 1.0m
      for (let zM = -59.5; zM <= 59.5; zM += 1.0) {
        if (Math.abs(((zM + 57.5) % 5.0)) < 0.25) continue;
        const picket = new THREE.BoxGeometry(0.038 * WU, 0.68 * WU, 0.038 * WU);
        picket.translate(sx, 0.70 * WU, zM * WU);
        rParts.push(picket);
      }
    }
    canyonViaductRailingGeo = trackGeo(mergeSimpleGeometries(rParts));
  }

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

    if (cityYellowLinesGeo && cityYellowLinesMat) {
      const yellowLinesMesh = new THREE.Mesh(cityYellowLinesGeo, cityYellowLinesMat);
      yellowLinesMesh.position.set(0, BASE_GROUND_Y + 0.008 * WU, 0);
      cg.add(yellowLinesMesh);
    }

    if (isCanyonBiome && canyonViaductConcreteGeo && canyonViaductRailingGeo) {
      // Elevated Viaduct Concrete Deck + Sidewalk Curbs + Plunging Piers + Open Vertical-Bar Steel Bridge Railings
      const viaductConcreteMesh = new THREE.Mesh(canyonViaductConcreteGeo, canyonViaductConcreteMat);
      viaductConcreteMesh.position.set(0, BASE_GROUND_Y, 0);
      viaductConcreteMesh.receiveShadow = true;
      cg.add(viaductConcreteMesh);

      const viaductRailMesh = new THREE.Mesh(canyonViaductRailingGeo, canyonViaductSteelMat);
      viaductRailMesh.position.set(0, BASE_GROUND_Y, 0);
      cg.add(viaductRailMesh);
    } else {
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
    }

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

    // Flanking Terrain or Asymmetric Coastal Beach (-X) + Open Pacific Ocean (+X)
    const flankEdgeStartWu = roadHalfWidthWu + shoulderWidthWu;
    if (biome.hasCoastalWater && coastalWaterGeo && seawallGeo) {
      // Left side (-X): Golden sandy beach & Mediterranean coastal bluff terrain!
      if (leftTerrainSpec) {
        const leftBeachTerrain = new THREE.Mesh(leftTerrainSpec.geo, terrainMat);
        leftBeachTerrain.position.set(
          -(flankEdgeStartWu - 0.5 * WU + leftTerrainSpec.flankWidthWu * 0.5),
          BASE_GROUND_Y - 0.0003,
          0
        );
        leftBeachTerrain.receiveShadow = true;
        cg.add(leftBeachTerrain);
      }

      // Right side (+X): Sleek stone coastal promenade seawall + wide sparkling Pacific Ocean!
      const rightWall = new THREE.Mesh(seawallGeo, curbMat);
      rightWall.position.set(flankEdgeStartWu, BASE_GROUND_Y - 0.8 * WU, 0);
      cg.add(rightWall);

      const rightOcean = new THREE.Mesh(coastalWaterGeo, coastalWaterMat);
      rightOcean.position.set(
        flankEdgeStartWu + coastalWaterWidthWu * 0.5,
        BASE_GROUND_Y - 1.55 * WU,
        0
      );
      cg.add(rightOcean);
    } else if (leftTerrainSpec && rightTerrainSpec) {
      // On hw-canyon, pull the deep -36m canyon floor terrain all the way under the bridge piers so there is zero seam beneath the viaduct!
      const terrainOffsetWu = isCanyonBiome ? 0.0 : flankEdgeStartWu - 0.5 * WU;
      const leftTerrain = new THREE.Mesh(leftTerrainSpec.geo, terrainMat);
      leftTerrain.position.set(
        -(terrainOffsetWu + leftTerrainSpec.flankWidthWu * 0.5),
        BASE_GROUND_Y - 0.0003,
        0
      );
      leftTerrain.receiveShadow = true;
      cg.add(leftTerrain);

      const rightTerrain = new THREE.Mesh(rightTerrainSpec.geo, terrainMat);
      rightTerrain.position.set(
        terrainOffsetWu + rightTerrainSpec.flankWidthWu * 0.5,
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

        // Continuous concrete retaining barrier wall + anodized steel safety handrail along both shoulders (|X|=13.35m)
        if (cityRetainingWallGeo && cityRetainingWallMat && citySafetyRailGeo) {
          const wallOffsetX = 13.35 * WU;
          const wallCenterY = BASE_GROUND_Y + 0.58 * WU;
          const leftWall = new THREE.Mesh(cityRetainingWallGeo, cityRetainingWallMat);
          leftWall.position.set(-wallOffsetX, wallCenterY, 0);
          cg.add(leftWall);

          const rightWall = new THREE.Mesh(cityRetainingWallGeo, cityRetainingWallMat);
          rightWall.position.set(wallOffsetX, wallCenterY, 0);
          cg.add(rightWall);

          for (const railY of [1.28 * WU, 1.54 * WU]) {
            const lTopRail = new THREE.Mesh(citySafetyRailGeo, guardrailPostMat);
            lTopRail.position.set(-wallOffsetX, BASE_GROUND_Y + railY, 0);
            cg.add(lTopRail);
            const rTopRail = new THREE.Mesh(citySafetyRailGeo, guardrailPostMat);
            rTopRail.position.set(wallOffsetX, BASE_GROUND_Y + railY, 0);
            cg.add(rTopRail);
          }
        }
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
  let roadPropDensity = 1.0;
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
    instMesh.count = Math.floor(placements.length * roadPropDensity);
    landmarksGroup.add(instMesh);
    const lastZs = new Float32Array(placements.length);
    wrappedInstancedEntries.push({ instMesh, placements, lastZs, defaultCastShadow: false });

    // Immediately populate matrix positions wrapped around current `lastAnchorZ`
    // (critical for async GLBs resolving mid-race!)
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const wz = wrapZAroundAnchor(p.z, lastAnchorZ);
      lastZs[i] = wz;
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

  // --- 4.0 INSTANCED W-BEAM GUARDRAIL POSTS & REFLECTIVE DELINEATOR TABS (Skipped on hw-canyon viaduct which uses vertical-bar steel bridge railings!) ---
  if (!isCanyonBiome) {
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

  // --- 4A. MONUMENTAL ARCH BRIDGES (`bridge_road.glb` on `hw-city` ONLY — keeps Coastal Pacific sky 100% clean of vertical cables!) ---
  if (biome.id === 'hw-city') {
    const bridgeZPositions = [-860.0 * WU];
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

  // --- 4A2. 3D RAISED REFLECTIVE HIGHWAY CAT'S-EYE STUDS (`hw-city`, `hw-canyon` & `hw-pine`) ---
  if (biome.id === 'hw-city' || isCanyonBiome || isPineBiome) {
    const whiteStudGeo = trackGeo(new THREE.BoxGeometry(0.14 * WU, 0.036 * WU, 0.18 * WU));
    // Slim center stud fits neatly INSIDE the 0.23m dark gap on hw-city
    const amberStudGeo = trackGeo(new THREE.BoxGeometry(0.085 * WU, 0.028 * WU, 0.14 * WU));
    const whiteStudMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: new THREE.Color(0xbbe6ff),
        emissiveIntensity:
          currentTimeOfDay === 'night' ? 1.85 : initPal.lightsActive ? 1.35 : 0.10,
        roughness: 0.20,
      })
    );
    const amberStudMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: new THREE.Color(0xffb830),
        emissiveIntensity:
          currentTimeOfDay === 'night' ? 1.75 : initPal.lightsActive ? 1.25 : 0.08,
        roughness: 0.22,
      })
    );
    reactiveEmissiveMaterials.push(
      { mat: whiteStudMat, activeIntensity: 1.85, duskIntensity: 1.35, dayIntensity: 0.10, partTag: 'road_catseye' },
      { mat: amberStudMat, activeIntensity: 1.75, duskIntensity: 1.25, dayIntensity: 0.08, partTag: 'road_catseye' }
    );
    const studSpacingWu = 24.0 * WU;
    const numStudRows = Math.floor(TOTAL_WINDOW_WU / studSpacingWu);
    const whiteStudPlacements = [];
    const amberStudPlacements = [];
    const laneDivX = roadWidthWu * (0.272 - 0.5); // exact dashed lane divider X
    for (let r = 0; r < numStudRows; r++) {
      const sz = -r * studSpacingWu;
      whiteStudPlacements.push(
        { x: laneDivX, y: BASE_GROUND_Y + 0.020 * WU, z: sz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
        { x: -laneDivX, y: BASE_GROUND_Y + 0.020 * WU, z: sz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }
      );
      if (isCanyonBiome) {
        // White center lane studs matching the 3 crisp white dashed lanes on Canyon Viaduct!
        whiteStudPlacements.push({
          x: 0,
          y: BASE_GROUND_Y + 0.020 * WU,
          z: sz - 12.0 * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      } else {
        amberStudPlacements.push({
          x: 0,
          y: BASE_GROUND_Y + 0.018 * WU,
          z: sz - 12.0 * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    registerWrappedInstances(new THREE.InstancedMesh(whiteStudGeo, whiteStudMat, whiteStudPlacements.length), whiteStudPlacements, false, { exemptOverhead: true });
    if (amberStudPlacements.length > 0) {
      registerWrappedInstances(new THREE.InstancedMesh(amberStudGeo, amberStudMat, amberStudPlacements.length), amberStudPlacements, false, { exemptOverhead: true });
    }
  }

  // --- 4B. HIGHWAY OVERHEAD SIGN GANTRIES ---
  if (biome.hasSignGantries) {
    const gantrySteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isCityBiome ? 0x7a8594 : 0x475569,
        roughness: isCityBiome ? 0.42 : 0.36,
        metalness: isCityBiome ? 0.68 : 0.78,
        envMapIntensity: isCityBiome ? 0.48 : 0.75,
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

    // Widen gantry span so support posts sit strictly outside -13.0m .. +13.0m (±13.8m!)
    const gantrySpanW = roadWidthWu + 9.6 * WU;
    const gantryH = 7.1 * WU;
    // Place 4 well-spaced gantries cleanly clear of `hw-city` overpass (-200m), tunnel (-480m), & bridge (-860m)
    const gantryZList =
      biome.id === 'hw-city'
        ? [-95.0 * WU, -345.0 * WU, -645.0 * WU, -1045.0 * WU]
        : [-105.0 * WU, -395.0 * WU, -685.0 * WU, -995.0 * WU];

    const boardGeo = trackGeo(new THREE.BoxGeometry(roadWidthWu * 0.76, 2.2 * WU, 0.18 * WU));
    const boardPlacements = [];

    if (isCityBiome) {
      // Industrial Open-Box Galvanized Steel Lattice Truss Gantry (`hw-city` ONLY)
      const trussParts = [];
      const halfSpan = gantrySpanW * 0.5;
      const trussBotY = gantryH - 1.45 * WU;
      const trussTopY = gantryH + 0.15 * WU;
      const trussMidY = (trussBotY + trussTopY) * 0.5;
      const trussH = trussTopY - trussBotY;
      const trussDepth = 1.10 * WU;

      // Twin side lattice support towers at ±halfSpan (±13.8m -> strictly clear of ±13.0m road corridor)
      for (const side of [-1, 1]) {
        const tx = side * halfSpan;
        for (const zOff of [-trussDepth * 0.5, trussDepth * 0.5]) {
          const leg = new THREE.BoxGeometry(0.24 * WU, gantryH + 0.25 * WU, 0.24 * WU);
          leg.translate(tx, (gantryH + 0.25 * WU) * 0.5, zOff);
          trussParts.push(leg);
        }
        // Horizontal tower rungs every 1.4m
        for (let ry = 1.4; ry < 6.8; ry += 1.4) {
          const rung = new THREE.BoxGeometry(0.14 * WU, 0.14 * WU, trussDepth);
          rung.translate(tx, ry * WU, 0);
          trussParts.push(rung);
        }
      }
      // 4 main horizontal chords (front/back × top/bottom)
      for (const yChord of [trussBotY, trussTopY]) {
        for (const zOff of [-trussDepth * 0.5, trussDepth * 0.5]) {
          const chord = new THREE.BoxGeometry(gantrySpanW + 0.4 * WU, 0.20 * WU, 0.20 * WU);
          chord.translate(0, yChord, zOff);
          trussParts.push(chord);
        }
      }
      // Vertical struts & diagonal lattice web braces across the full span
      const numBays = 10;
      const bayW = gantrySpanW / numBays;
      const diagLen = Math.hypot(bayW, trussH);
      const diagAngle = Math.atan2(trussH, bayW);
      for (let b = 0; b <= numBays; b++) {
        const bx = -halfSpan + b * bayW;
        for (const zOff of [-trussDepth * 0.5, trussDepth * 0.5]) {
          const vStrut = new THREE.BoxGeometry(0.12 * WU, trussH, 0.12 * WU);
          vStrut.translate(bx, trussMidY, zOff);
          trussParts.push(vStrut);
        }
        const tTie = new THREE.BoxGeometry(0.12 * WU, 0.12 * WU, trussDepth);
        tTie.translate(bx, trussTopY, 0);
        trussParts.push(tTie);
        const bTie = new THREE.BoxGeometry(0.12 * WU, 0.12 * WU, trussDepth);
        bTie.translate(bx, trussBotY, 0);
        trussParts.push(bTie);

        if (b < numBays) {
          const midX = bx + bayW * 0.5;
          const dirSign = b % 2 === 0 ? 1 : -1;
          for (const zOff of [-trussDepth * 0.5, trussDepth * 0.5]) {
            const diag = new THREE.BoxGeometry(diagLen, 0.10 * WU, 0.10 * WU);
            diag.rotateZ(dirSign * diagAngle);
            diag.translate(midX, trussMidY, zOff);
            trussParts.push(diag);
          }
        }
      }

      const fullTrussGeo = trackGeo(mergeSimpleGeometries(trussParts));
      const trussPlacements = [];
      for (let g = 0; g < gantryZList.length; g++) {
        const gz = gantryZList[g];
        trussPlacements.push({ x: 0, y: BASE_GROUND_Y, z: gz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        boardPlacements.push({
          x: 0,
          y: BASE_GROUND_Y + trussMidY - 0.12 * WU,
          z: gz + trussDepth * 0.5 + 0.16 * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
      registerWrappedInstances(new THREE.InstancedMesh(fullTrussGeo, gantrySteelMat, trussPlacements.length), trussPlacements, false, { exemptOverhead: true });
      registerWrappedInstances(new THREE.InstancedMesh(boardGeo, signBoardMat, boardPlacements.length), boardPlacements, false, { exemptOverhead: true });
    } else {
      const postGeo = trackGeo(new THREE.CylinderGeometry(0.24 * WU, 0.28 * WU, gantryH, 8));
      const beamGeo = trackGeo(new THREE.BoxGeometry(gantrySpanW, 0.45 * WU, 0.45 * WU));
      const postPlacements = [];
      const beamPlacements = [];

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
  }

  // --- 4C. HIGHWAY STREETLIGHTS (Instant Cobra-Head Poles + Halos on `hw-city` & `hw-canyon` viaduct, Photogrammetry on others) ---
  let lampFixtureMat = null;
  let lampPoolMat = null;
  let lampHaloMat = null;
  const isCityLampBiome = biome.id === 'hw-city';
  const isCobraLampBiome = isCityLampBiome || isCanyonBiome;
  const isCoolLightBiome = biome.id === 'hw-snow';
  const softLampPoolTex = isCoolLightBiome
    ? sharedTexSet.coolLampPoolTex
    : sharedTexSet.warmLampPoolTex;

  const activeStreetLampRecords = [];

  if (biome.hasStreetlights) {
    const isNightInit = currentTimeOfDay === 'night';
    const isWarmPoolActive = isCobraLampBiome
      ? currentTimeOfDay === 'night' || currentTimeOfDay === 'sunset' || currentTimeOfDay === 'dawn'
      : isNightInit;
    const initPoolOpacity = isCobraLampBiome
      ? currentTimeOfDay === 'night'
        ? 0.24
        : currentTimeOfDay === 'sunset'
          ? 0.14
          : currentTimeOfDay === 'dawn'
            ? 0.14
            : 0.0
      : isNightInit
        ? 0.10
        : 0.0;

    lampPoolMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: softLampPoolTex,
        color: isCobraLampBiome ? 0xffdfa3 : isCoolLightBiome ? 0xdbeafe : 0xfef3c7,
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
      ? 56.0 * WU
      : isCanyonBiome
        ? 44.0 * WU
        : biome.id === 'hw-coastal'
          ? 88.0 * WU
          : 86.0 * WU;
    const numRows = Math.floor(TOTAL_WINDOW_WU / lampSpacingWu);
    const lampGlbPlacements = [];
    const poolPlacements = [];

    // On hw-canyon viaduct, mount sleek dark cobra lamps directly onto the outer concrete viaduct curb (|X| = 10.48m)!
    const poleOffsetX = isCanyonBiome ? 10.48 * WU : roadHalfWidthWu + 4.7 * WU;
    const lampBaseY = isCityLampBiome
      ? BASE_GROUND_Y + citySidewalkHeightWu * 0.90
      : isCanyonBiome
        ? BASE_GROUND_Y + 0.28 * WU
        : BASE_GROUND_Y;

    const canyonTrussCenterZs = [-190.0, -790.0];
    for (let r = 0; r < numRows; r++) {
      const lz = -r * lampSpacingWu - (biome.id === 'hw-coastal' ? 2.0 * WU : 12.0 * WU);
      const lzM = lz / WU;
      if (isCityLampBiome) {
        if (
          Math.abs(lzM - -200.0) < 18.0 ||
          Math.abs(lzM - -480.0) < 34.0 ||
          Math.abs(lzM - -860.0) < 92.0
        ) {
          continue;
        }
      } else if (isCanyonBiome) {
        // Keep viaduct cobra lamps cleanly outside the 2 giant 116m steel Warren-truss bridge spans!
        let insideTruss = false;
        for (let b = 0; b < canyonTrussCenterZs.length; b++) {
          if (Math.abs(lzM - canyonTrussCenterZs[b]) < 64.0) {
            insideTruss = true;
            break;
          }
        }
        if (insideTruss) continue;
      }
      for (const side of [-1, 1]) {
        // On hw-coastal, right (+X) is open ocean past the seawall; place coastal lamps cleanly on the beach/cliff side (-X) only so zero poles float in the ocean sky
        if (biome.id === 'hw-coastal' && side > 0) {
          continue;
        }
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

    if (isCobraLampBiome) {
      // Synchronous Frame-0 Sleek Highway / Viaduct Cobra-Head Streetlights + Additive Light Halos
      const poleHeightM = isCanyonBiome ? 8.3 : 9.4;
      const armReachM = isCanyonBiome ? 2.6 : 3.0;
      const mastParts = [];
      const basePlinth = new THREE.CylinderGeometry(0.22 * WU, 0.30 * WU, 0.48 * WU, 8);
      basePlinth.translate(0, 0.24 * WU, 0);
      mastParts.push(basePlinth);

      const mastCyl = new THREE.CylinderGeometry(0.095 * WU, 0.165 * WU, poleHeightM * WU, 8);
      mastCyl.translate(0, (poleHeightM * 0.5 + 0.30) * WU, 0);
      mastParts.push(mastCyl);

      // Swept cantilever arm extending toward road (+Z in local pole space)
      const armBar = new THREE.BoxGeometry(0.12 * WU, 0.12 * WU, armReachM * WU);
      armBar.rotateX(-0.14);
      armBar.translate(0, (poleHeightM + 0.30 + 0.18) * WU, (armReachM * 0.5) * WU);
      mastParts.push(armBar);

      // Sleek aluminum/gunmetal cobra-head housing
      const headShell = new THREE.BoxGeometry(0.42 * WU, 0.15 * WU, 0.98 * WU);
      headShell.translate(0, (poleHeightM + 0.66) * WU, (armReachM + 0.28) * WU);
      mastParts.push(headShell);

      const poleSteelGeo = trackGeo(mergeSimpleGeometries(mastParts));
      const poleSteelMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: isCanyonBiome ? 0x333840 : 0x6f7a8a,
          roughness: isCanyonBiome ? 0.48 : 0.44,
          metalness: isCanyonBiome ? 0.72 : 0.68,
          envMapIntensity: 0.48,
        })
      );

      // Warm-white LED diffuser head underneath luminaire
      const lampLensGeo = trackGeo(new THREE.BoxGeometry(0.36 * WU, 0.08 * WU, 0.84 * WU));
      lampLensGeo.translate(0, (poleHeightM + 0.56) * WU, (armReachM + 0.30) * WU);
      lampFixtureMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff3d6,
          emissive: new THREE.Color(0xffd284),
          emissiveIntensity:
            currentTimeOfDay === 'night' ? 2.1 : initPal.lightsActive ? 1.4 : 0.0,
          roughness: 0.22,
          metalness: 0.05,
        })
      );
      reactiveEmissiveMaterials.push({
        mat: lampFixtureMat,
        activeIntensity: 2.1,
        duskIntensity: 1.4,
        dayIntensity: 0.0,
        partTag: 'city_cobra_lamp',
      });

      // Soft Additive Luminaire Halo Glow (Crossed Planes visible in Night, Sunset & Fog!)
      const cityTexPack = getSharedCitySkylineTextures();
      const haloPlaneA = new THREE.PlaneGeometry(2.8 * WU, 2.8 * WU);
      haloPlaneA.rotateY(Math.PI * 0.5);
      const haloPlaneB = new THREE.PlaneGeometry(2.4 * WU, 2.4 * WU);
      const haloGeo = trackGeo(mergeSimpleGeometries([haloPlaneA, haloPlaneB]));
      haloGeo.translate(0, (poleHeightM + 0.52) * WU, (armReachM + 0.30) * WU);

      const showHaloInit = currentTimeOfDay === 'night' || currentTimeOfDay === 'sunset' || currentTimeOfDay === 'dawn';
      lampHaloMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: cityTexPack.streetlampHaloMap,
          color: 0xffd78c,
          transparent: true,
          opacity:
            currentTimeOfDay === 'night'
              ? 0.88
              : currentTimeOfDay === 'dawn'
                ? 0.68
                : currentTimeOfDay === 'sunset'
                  ? 0.52
                  : 0.0,
          visible: showHaloInit,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        })
      );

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
      registerWrappedInstances(
        new THREE.InstancedMesh(haloGeo, lampHaloMat, lampGlbPlacements.length),
        lampGlbPlacements,
        false,
        { exemptOverhead: true }
      );

      // ALSO mount real photogrammetry `street_lamp_01.glb` along the outer urban pedestrian promenade (`hw-city` ONLY!)
      if (isCityLampBiome) {
        const promenadeLampPlacements = lampGlbPlacements
          .filter((_, idx) => idx % 2 === 0)
          .map((p) => ({
            ...p,
            x: Math.sign(p.x) * 15.4 * WU,
            z: p.z - 28.0 * WU,
          }))
          .filter((p) => {
            const zM = p.z / WU;
            return (
              Math.abs(zM - -200.0) > 18.0 &&
              Math.abs(zM - -480.0) > 34.0 &&
              Math.abs(zM - -860.0) > 92.0
            );
          });
        if (promenadeLampPlacements.length > 0) {
          loadNormalizedStreetLampPack().then((pack) => {
            if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
            registerNormalizedGlbAssembly(pack.parts, promenadeLampPlacements, false, { minClearanceM: 14.2 });
          });
        }
      }
    } else {
      loadNormalizedStreetLampPack().then((pack) => {
        if (isDisposed || !pack || !pack.parts || pack.parts.length === 0) return;
        registerNormalizedGlbAssembly(pack.parts, lampGlbPlacements, false, { minClearanceM: 12.8 });
      });
    }

    // Track actual streetlamp luminaire positions for live wet-tarmac anisotropic reflections
    for (let li = 0; li < lampGlbPlacements.length; li++) {
      const lp = lampGlbPlacements[li];
      activeStreetLampRecords.push({
        x: lp.x * 0.84,
        y: lp.y + 8.6 * WU,
        baseZ: lp.z,
      });
    }
  }

  // --- 4C-2. NITRO HIGHWAY GUARDRAIL CHEVRON REFLECTORS & OVERPASS BRIDGES ---
  const reflectorAvoidChecks = [];
  if (biome.id === 'hw-city') {
    reflectorAvoidChecks.push(
      (zM) => Math.abs(zM - -200.0) < 16.0,
      (zM) => Math.abs(zM - -480.0) < 32.0,
      (zM) => Math.abs(zM - -860.0) < 88.0
    );
  } else if (biome.id === 'hw-canyon') {
    reflectorAvoidChecks.push(
      (zM) => Math.abs(zM - -190.0) < 62.0,
      (zM) => Math.abs(zM - -790.0) < 62.0
    );
  }
  const chevronBuild = buildNitroGuardrailReflectors({
    roadHalfWidthWu,
    totalWindowWu: TOTAL_WINDOW_WU,
    baseGroundY: BASE_GROUND_Y,
    qualityTier: initialEnv?.graphicsQuality || 'medium',
    avoidZChecks: reflectorAvoidChecks,
  });
  for (let g = 0; g < chevronBuild.geometries.length; g++) trackGeo(chevronBuild.geometries[g]);
  for (let m = 0; m < chevronBuild.materials.length; m++) trackMat(chevronBuild.materials[m]);
  if (chevronBuild.placements.length > 0) {
    registerWrappedInstances(chevronBuild.mesh, chevronBuild.placements, false, {
      minClearanceM: 9.6,
    });
  }

  const overpassBuild = buildNitroHighwayOverpasses({
    biomeId: biome.id,
    roadWidthWu,
    baseGroundY: BASE_GROUND_Y,
    isNightInit: currentTimeOfDay === 'night',
    lightsActiveInit: Boolean(initPal.lightsActive),
  });
  if (overpassBuild) {
    for (let g = 0; g < overpassBuild.geometries.length; g++) trackGeo(overpassBuild.geometries[g]);
    for (let m = 0; m < overpassBuild.materials.length; m++) trackMat(overpassBuild.materials[m]);
    for (let r = 0; r < overpassBuild.reactiveMaterials.length; r++) {
      reactiveEmissiveMaterials.push(overpassBuild.reactiveMaterials[r]);
    }
    for (let b = 0; b < overpassBuild.batches.length; b++) {
      const batch = overpassBuild.batches[b];
      registerWrappedInstances(batch.mesh, batch.placements, false, batch.options);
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

  // --- 4E. PHOTOGRAMMETRY-SKINNED DOWNTOWN OVERPASS (-200m) + 52m ILLUMINATED METROPOLITAN TUNNEL (-480m) ---
  if (biome.id === 'hw-city') {
    const overpassZPositions = [-200.0 * WU];
    const cityTexPack = getSharedCitySkylineTextures();
    const overpassConcreteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb6b2aa,
        map: cityTexPack.barrierDiffMap || cityTexPack.facadeCladdingMap,
        normalMap: cityTexPack.barrierNormalMap || null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: cityTexPack.barrierArmMap || null,
        roughness: 0.84,
        metalness: 0.05,
        envMapIntensity: 0.30,
        side: THREE.DoubleSide,
      })
    );
    const overpassParapetMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2beb6,
        map: cityTexPack.barrierDiffMap || concreteTex,
        normalMap: cityTexPack.barrierNormalMap || null,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.82,
        metalness: 0.05,
        envMapIntensity: 0.28,
      })
    );
    const overpassSteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x45505e,
        roughness: 0.40,
        metalness: 0.72,
        envMapIntensity: 0.62,
      })
    );
    const overpassLedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff3dc,
        emissive: new THREE.Color(0xffd796),
        emissiveIntensity:
          currentTimeOfDay === 'night' ? 1.85 : initPal.lightsActive ? 1.35 : 0.65,
        roughness: 0.20,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: overpassLedMat,
      activeIntensity: 1.85,
      duskIntensity: 1.35,
      dayIntensity: 0.65,
      partTag: 'overpass_led',
    });

    const spanW = 78.0 * WU;
    const deckLen = 22.0 * WU;
    const deckClearanceY = BASE_GROUND_Y + 7.45 * WU;

    const deckGeo = trackGeo(new THREE.BoxGeometry(spanW, 1.50 * WU, deckLen));
    const parapetGeo = trackGeo(new THREE.BoxGeometry(spanW, 1.25 * WU, 0.62 * WU));
    const steelRailGeo = trackGeo(new THREE.BoxGeometry(spanW, 0.18 * WU, 0.18 * WU));
    const girderGeo = trackGeo(new THREE.BoxGeometry(36.0 * WU, 0.58 * WU, 0.44 * WU));
    const abutmentGeo = trackGeo(new THREE.BoxGeometry(22.0 * WU, 7.6 * WU, deckLen + 1.2 * WU));
    const pierCylGeo = trackGeo(new THREE.CylinderGeometry(0.62 * WU, 0.76 * WU, 7.6 * WU, 10));
    const pierFootGeo = trackGeo(new THREE.BoxGeometry(2.1 * WU, 1.15 * WU, 2.4 * WU));
    const ledHousingGeo = trackGeo(new THREE.BoxGeometry(0.46 * WU, 0.14 * WU, deckLen * 0.88));
    const ledStripGeo = trackGeo(new THREE.BoxGeometry(0.28 * WU, 0.08 * WU, deckLen * 0.84));

    const deckPlacements = [];
    const parapetPlacements = [];
    const railPlacements = [];
    const girderPlacements = [];
    const abutmentPlacements = [];
    const pierPlacements = [];
    const footPlacements = [];
    const ledHousingPlacements = [];
    const ledPlacements = [];

    for (let i = 0; i < overpassZPositions.length; i++) {
      const oz = overpassZPositions[i];
      deckPlacements.push({ x: 0, y: deckClearanceY + 0.86 * WU, z: oz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
      for (const zEdge of [-deckLen * 0.48, deckLen * 0.48]) {
        parapetPlacements.push({ x: 0, y: deckClearanceY + 2.15 * WU, z: oz + zEdge, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        railPlacements.push({ x: 0, y: deckClearanceY + 2.90 * WU, z: oz + zEdge, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
      }
      for (const zG of [-deckLen * 0.40, -deckLen * 0.14, deckLen * 0.14, deckLen * 0.40]) {
        girderPlacements.push({ x: 0, y: deckClearanceY + 0.02 * WU, z: oz + zG, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
      }
      for (const side of [-1, 1]) {
        abutmentPlacements.push({ x: side * 27.4 * WU, y: BASE_GROUND_Y + 3.8 * WU, z: oz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        const pierX = side * (roadHalfWidthWu + 5.35 * WU);
        for (const zPier of [-deckLen * 0.34, 0, deckLen * 0.34]) {
          pierPlacements.push({ x: pierX, y: BASE_GROUND_Y + 3.85 * WU, z: oz + zPier, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
          footPlacements.push({ x: pierX, y: BASE_GROUND_Y + 0.58 * WU, z: oz + zPier, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        }
        for (const laneOff of [2.6, 6.2]) {
          ledHousingPlacements.push({ x: side * laneOff * WU, y: deckClearanceY + 0.08 * WU, z: oz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
          ledPlacements.push({ x: side * laneOff * WU, y: deckClearanceY - 0.01 * WU, z: oz, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
        }
      }
    }

    registerWrappedInstances(new THREE.InstancedMesh(deckGeo, overpassConcreteMat, deckPlacements.length), deckPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(parapetGeo, overpassParapetMat, parapetPlacements.length), parapetPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(steelRailGeo, overpassSteelMat, railPlacements.length), railPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(girderGeo, overpassSteelMat, girderPlacements.length), girderPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(abutmentGeo, overpassConcreteMat, abutmentPlacements.length), abutmentPlacements, false, { minClearanceM: 15.0 });
    registerWrappedInstances(new THREE.InstancedMesh(pierCylGeo, overpassSteelMat, pierPlacements.length), pierPlacements, false, { minClearanceM: 13.0 });
    registerWrappedInstances(new THREE.InstancedMesh(pierFootGeo, overpassParapetMat, footPlacements.length), footPlacements, false, { minClearanceM: 13.0 });
    registerWrappedInstances(new THREE.InstancedMesh(ledHousingGeo, overpassSteelMat, ledHousingPlacements.length), ledHousingPlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(ledStripGeo, overpassLedMat, ledPlacements.length), ledPlacements, false, { exemptOverhead: true });

    // --- 52-METER PHOTOGRAMMETRY-CONCRETE ILLUMINATED METROPOLITAN TUNNEL UNDERCROSSING (-480m) ---
    // Clear inner bore = 26.2m wide (±13.1m) × 7.5m tall (100% clear of 4 lanes & traffic!)
    const tunnelCenterZ = -480.0 * WU;
    const tunnelLenWu = 52.0 * WU;
    const tunnelRoofY = BASE_GROUND_Y + 7.55 * WU;

    const tunnelRoofGeo = trackGeo(new THREE.BoxGeometry(58.0 * WU, 2.2 * WU, tunnelLenWu));
    const tunnelWallGeo = trackGeo(new THREE.BoxGeometry(15.0 * WU, 8.2 * WU, tunnelLenWu));
    const tunnelRibGeo = trackGeo(new THREE.BoxGeometry(27.0 * WU, 0.55 * WU, 0.72 * WU));
    const tunnelPortalHeaderGeo = trackGeo(new THREE.BoxGeometry(44.0 * WU, 2.4 * WU, 1.3 * WU));
    const tunnelLinerGeo = trackGeo(new THREE.BoxGeometry(0.28 * WU, 3.6 * WU, tunnelLenWu - 0.8 * WU));
    const tunnelLedStripGeo = trackGeo(new THREE.BoxGeometry(0.34 * WU, 0.12 * WU, tunnelLenWu - 2.0 * WU));
    const tunnelPortalGlowGeo = trackGeo(new THREE.BoxGeometry(1.1 * WU, 0.55 * WU, 0.16 * WU));

    const tunnelLinerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8dee6,
        map: concreteTex,
        roughness: 0.42,
        metalness: 0.18,
        envMapIntensity: 0.55,
      })
    );
    const tunnelLedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff8eb,
        emissive: new THREE.Color(0xffe4b0),
        emissiveIntensity:
          currentTimeOfDay === 'night' ? 2.25 : initPal.lightsActive ? 1.75 : 1.25,
        roughness: 0.16,
      })
    );
    const tunnelGreenSignalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: new THREE.Color(0x10b981),
        emissiveIntensity: 2.1,
        roughness: 0.2,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: tunnelLedMat,
      activeIntensity: 2.25,
      duskIntensity: 1.75,
      dayIntensity: 1.25,
      partTag: 'tunnel_lights',
    });

    const tRoofP = [{ x: 0, y: tunnelRoofY + 1.1 * WU, z: tunnelCenterZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }];
    const tWallP = [
      { x: -20.8 * WU, y: BASE_GROUND_Y + 4.1 * WU, z: tunnelCenterZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      { x: 20.8 * WU, y: BASE_GROUND_Y + 4.1 * WU, z: tunnelCenterZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
    ];
    const tLinerP = [
      { x: -13.25 * WU, y: BASE_GROUND_Y + 2.8 * WU, z: tunnelCenterZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      { x: 13.25 * WU, y: BASE_GROUND_Y + 2.8 * WU, z: tunnelCenterZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
    ];
    const tPortalP = [
      { x: 0, y: tunnelRoofY + 1.3 * WU, z: tunnelCenterZ + tunnelLenWu * 0.5, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      { x: 0, y: tunnelRoofY + 1.3 * WU, z: tunnelCenterZ - tunnelLenWu * 0.5, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
    ];
    const tRibP = [];
    for (let r = -22; r <= 22; r += 8.8) {
      tRibP.push({ x: 0, y: tunnelRoofY - 0.20 * WU, z: tunnelCenterZ + r * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
    }
    const tLedP = [];
    const tGreenP = [];
    for (const laneX of [-6.0, -2.0, 2.0, 6.0]) {
      tLedP.push({ x: laneX * WU, y: tunnelRoofY - 0.14 * WU, z: tunnelCenterZ, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
      tGreenP.push({ x: laneX * WU, y: tunnelRoofY + 0.52 * WU, z: tunnelCenterZ + tunnelLenWu * 0.5 + 0.72 * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });
    }

    registerWrappedInstances(new THREE.InstancedMesh(tunnelRoofGeo, overpassConcreteMat, tRoofP.length), tRoofP, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(tunnelWallGeo, overpassConcreteMat, tWallP.length), tWallP, false, { minClearanceM: 13.1 });
    registerWrappedInstances(new THREE.InstancedMesh(tunnelLinerGeo, tunnelLinerMat, tLinerP.length), tLinerP, false, { minClearanceM: 13.0 });
    registerWrappedInstances(new THREE.InstancedMesh(tunnelPortalHeaderGeo, overpassParapetMat, tPortalP.length), tPortalP, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(tunnelRibGeo, overpassSteelMat, tRibP.length), tRibP, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(tunnelLedStripGeo, tunnelLedMat, tLedP.length), tLedP, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(tunnelPortalGlowGeo, tunnelGreenSignalMat, tGreenP.length), tGreenP, false, { exemptOverhead: true });
  }

  // -------------------------------------------------------------------------
  // 5. ALL 6 DISTINCT AAA PHOTOGRAMMETRY HIGHWAY WORLDS (Zero Cartoon Boxes!)
  // -------------------------------------------------------------------------

  // Per-TOD Distinct City Express Feature References (Day banners, Sunset terrace lights, Night neon + searchlights, Fog cones + pulsing hazard beacons)
  let cityTodFeatures = null;

  // --- 5A. METROPOLITAN EXPRESS ('hw-city'): ALL 7 Sculpted 3D Sketchfab Skyscrapers (`city_buildings.glb`)
  //         + Architectural Retail Podiums + Rooftop Aviation Beacons + Real 3D Photogrammetry Trees + 4 Distinct Per-TOD Moods! ---
  if (biome.id === 'hw-city') {
    const cityTexPack = getSharedCitySkylineTextures();

    let bSeed = 1091;
    const bRand = () => {
      bSeed = (bSeed * 16807) % 2147483647;
      return (bSeed - 1) / 2147483646;
    };

    const isClearOfCityLandmarks = (zM, halfDepthM) => {
      if (Math.abs(zM - -200.0) < 15.5 + halfDepthM) return false; // Overpass
      if (Math.abs(zM - -480.0) < 30.0 + halfDepthM) return false; // 52m Tunnel
      if (Math.abs(zM - -860.0) < 48.0 + halfDepthM) return false; // Sketchfab Arch Bridge (`bridge_road.glb`)
      return true;
    };

    const sidewalkTopY = BASE_GROUND_Y + (citySidewalkHeightWu ? citySidewalkHeightWu * 0.90 : 0);

    // 1. SYNCHRONOUS FRAME-0 ARCHITECTURAL RETAIL / LOBBY PODIUMS
    //    Dark reflective glass in Day, warm dusk glow in Sunset, vibrant lit bays at Night, cool ice-white in Fog!
    const podiumBodyGeo = trackGeo(new THREE.BoxGeometry(10.5 * WU, 5.8 * WU, 22.0 * WU));
    podiumBodyGeo.translate(0, 2.9 * WU, 0);
    const podiumAwningGeo = trackGeo(new THREE.BoxGeometry(11.6 * WU, 0.48 * WU, 22.5 * WU));
    podiumAwningGeo.translate(0, 5.95 * WU, 0);

    const podiumGlassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd0d9e4,
        map: cityTexPack.storefrontMap,
        emissive: new THREE.Color(
          currentTimeOfDay === 'dawn'
            ? 0xc6e2ff
            : currentTimeOfDay === 'sunset'
              ? 0xffd098
              : 0xfff6eb
        ),
        emissiveMap: cityTexPack.storefrontEmissiveMap,
        emissiveIntensity:
          currentTimeOfDay === 'night'
            ? 1.08
            : currentTimeOfDay === 'sunset'
              ? 0.42
              : currentTimeOfDay === 'dawn'
                ? 0.26
                : 0.0,
        roughness: 0.24,
        metalness: 0.38,
        envMapIntensity: 1.05,
      })
    );
    reactiveEmissiveMaterials.push({
      mat: podiumGlassMat,
      activeIntensity: 1.08,
      duskIntensity: 0.42,
      fogIntensity: 0.26,
      dayIntensity: 0.0,
      partTag: 'city_storefront',
    });

    const podiumTrimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3a4350,
        roughness: 0.48,
        metalness: 0.62,
        envMapIntensity: 0.55,
      })
    );

    const podiumPlacements = [];
    const numPodiums = 34;
    const podStepM = 1200.0 / numPodiums;
    for (const side of [-1, 1]) {
      for (let r = 0; r < numPodiums; r++) {
        const zM = -(r * podStepM + 15.0 + (bRand() - 0.5) * 2.5);
        if (zM < -1185.0 || !isClearOfCityLandmarks(zM, 11.8)) continue;
        podiumPlacements.push({
          x: side * (22.4 + bRand() * 1.4) * WU,
          y: sidewalkTopY,
          z: zM * WU,
          rx: 0,
          ry: side < 0 ? 0 : Math.PI,
          rz: 0,
          sx: 1.0,
          sy: 0.90 + bRand() * 0.28,
          sz: 0.92 + bRand() * 0.16,
        });
      }
    }
    if (podiumPlacements.length > 0) {
      registerWrappedInstances(new THREE.InstancedMesh(podiumBodyGeo, podiumGlassMat, podiumPlacements.length), podiumPlacements, false, { minClearanceM: 16.0 });
      registerWrappedInstances(new THREE.InstancedMesh(podiumAwningGeo, podiumTrimMat, podiumPlacements.length), podiumPlacements, false, { minClearanceM: 15.6 });
    }

    // 2. ALL 7 REAL 3D SCULPTED SKETCHFAB SKYSCRAPERS (`city_buildings.glb`) + ROOFTOP AVIATION BEACONS
    //    Tier 1: Dense street-wall sculpted skyscrapers (|X| = 18.5m..32m, H = 28m..62m)
    //    Tier 2: Soaring metropolitan financial-district backdrop towers (|X| = 42m..68m, H = 56m..96m)
    const beaconGeo = trackGeo(new THREE.SphereGeometry(0.42 * WU, 6, 6));
    const beaconMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2a38,
        visible: currentTimeOfDay === 'night' || currentTimeOfDay === 'sunset' || currentTimeOfDay === 'dawn',
        fog: false,
      })
    );
    const beaconPlacements = [];

    loadNormalizedCityBuildingsPack().then((pack) => {
      if (isDisposed || !pack || !Array.isArray(pack.variants) || pack.variants.length === 0) {
        return;
      }
      const variants = pack.variants;
      const perVariantPlacements = variants.map(() => []);

      // Tier 1: 32 sculpted 3D skyscrapers per side lining the boulevard right behind sidewalks/podiums
      const numTier1Rows = 32;
      const tier1SpacingM = 1200.0 / numTier1Rows; // ~37.5m
      for (const side of [-1, 1]) {
        for (let r = 0; r < numTier1Rows; r++) {
          const vIdx = (r * 3 + (side > 0 ? 2 : 0) + Math.floor(bRand() * 2)) % variants.length;
          const vBounds = variants[vIdx].boundsM;
          const zM = -(r * tier1SpacingM + 16.0 + (bRand() - 0.5) * 5.0);
          const scX = 0.94 + bRand() * 0.28;
          const scZ = 0.96 + bRand() * 0.30;
          const finalW = vBounds.widthM * scX;
          const finalD = vBounds.depthM * scZ;
          if (zM < -1182.0 || !isClearOfCityLandmarks(zM, finalD * 0.52)) continue;

          const targetH = 29.0 + bRand() * 33.0; // 29m..62m sculpted towers
          const scY = targetH / Math.max(10.0, vBounds.heightM);
          const innerEdgeM = 18.2 + bRand() * 6.5;
          const centerLatM = innerEdgeM + finalW * 0.5;

          perVariantPlacements[vIdx].push({
            x: side * centerLatM * WU,
            y: BASE_GROUND_Y,
            z: zM * WU,
            rx: 0,
            ry: (side < 0 ? 0 : Math.PI) + (r % 3 === 0 ? Math.PI * 0.5 : 0),
            rz: 0,
            sx: scX,
            sy: scY,
            sz: scZ,
          });

          if (targetH > 46.0) {
            beaconPlacements.push({
              x: side * centerLatM * WU,
              y: BASE_GROUND_Y + (targetH + 0.8) * WU,
              z: zM * WU,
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

      // Tier 2: 16 monumental financial-district skyscrapers per side rising behind Tier 1
      const numTier2Rows = 16;
      const tier2SpacingM = 1200.0 / numTier2Rows; // 75m
      for (const side of [-1, 1]) {
        for (let r = 0; r < numTier2Rows; r++) {
          const vIdx = (r * 2 + (side > 0 ? 1 : 3)) % variants.length;
          const vBounds = variants[vIdx].boundsM;
          const zM = -(r * tier2SpacingM + (side > 0 ? 38.0 : 14.0) + (bRand() - 0.5) * 14.0);
          const scX = 1.15 + bRand() * 0.36;
          const scZ = 1.15 + bRand() * 0.36;
          const finalW = vBounds.widthM * scX;
          const targetH = 56.0 + bRand() * 38.0; // 56m..94m soaring towers
          const scY = targetH / Math.max(10.0, vBounds.heightM);
          const centerLatM = 40.0 + bRand() * 20.0 + finalW * 0.5;

          perVariantPlacements[vIdx].push({
            x: side * centerLatM * WU,
            y: BASE_GROUND_Y,
            z: zM * WU,
            rx: 0,
            ry: (side < 0 ? 0 : Math.PI) + ((r + 1) % 2) * Math.PI * 0.5,
            rz: 0,
            sx: scX,
            sy: scY,
            sz: scZ,
          });

          beaconPlacements.push({
            x: side * centerLatM * WU,
            y: BASE_GROUND_Y + (targetH + 1.0) * WU,
            z: zM * WU,
            rx: 0,
            ry: 0,
            rz: 0,
            sx: 1.25,
            sy: 1.25,
            sz: 1.25,
          });
        }
      }

      for (let vIdx = 0; vIdx < variants.length; vIdx++) {
        const placements = perVariantPlacements[vIdx];
        if (placements.length === 0) continue;
        registerNormalizedGlbAssembly(variants[vIdx].parts, placements, false, {
          minClearanceM: 16.5,
        });
      }

      if (beaconPlacements.length > 0) {
        registerWrappedInstances(
          new THREE.InstancedMesh(beaconGeo, beaconMat, beaconPlacements.length),
          beaconPlacements,
          false,
          { exemptOverhead: true }
        );
      }
    });

    // Track aviation beacon visibility across Day/Sunset/Night/Fog
    reactiveEmissiveMaterials.push({
      mat: beaconMat,
      partTag: 'aviation_beacon',
      activeIntensity: 1.0,
      duskIntensity: 1.0,
      dayIntensity: 0.0,
    });

    // 3. REAL 3D PHOTOGRAMMETRY BOULEVARD TREES (`forest_tree_01.glb` + `forest_trees_scene.glb`)
    //    Planted inside crisp beveled granite sidewalk tree planters — ZERO flat 2D cardboard tree cards!
    const planterGeo = trackGeo(new THREE.BoxGeometry(2.1 * WU, 0.42 * WU, 2.1 * WU));
    planterGeo.translate(0, 0.21 * WU, 0);
    const planterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7e838b,
        map: cityTexPack.barrierDiffMap || concreteTex,
        normalMap: cityTexPack.barrierNormalMap || null,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.85,
        metalness: 0.05,
      })
    );

    const treeAPlacements = [];
    const treeBPlacements = [];
    const planterPlacements = [];
    const numTreeRows = 22;
    const treeSpacingM = 1200.0 / numTreeRows;
    for (const side of [-1, 1]) {
      for (let r = 0; r < numTreeRows; r++) {
        const zM = -(r * treeSpacingM + 26.0 + (bRand() - 0.5) * 6.0);
        if (zM < -1184.0 || !isClearOfCityLandmarks(zM, 5.5)) continue;
        const lampPhase = Math.abs((((-zM - 12.0) % 56.0) + 56.0) % 56.0);
        if (lampPhase < 4.5 || lampPhase > 51.5) continue;
        const tx = side * 15.2 * WU;
        const tz = zM * WU;
        planterPlacements.push({
          x: tx,
          y: sidewalkTopY,
          z: tz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
        const sc = 0.42 + bRand() * 0.14; // ~6.7m..8.9m manicured urban boulevard trees
        const tEntry = {
          x: tx,
          y: sidewalkTopY + 0.18 * WU,
          z: tz,
          rx: 0,
          ry: bRand() * Math.PI * 2,
          rz: 0,
          sx: sc,
          sy: sc * (0.94 + bRand() * 0.14),
          sz: sc,
        };
        if ((r + (side > 0 ? 1 : 0)) % 2 === 0) {
          treeAPlacements.push(tEntry);
        } else {
          treeBPlacements.push(tEntry);
        }
      }
    }
    if (planterPlacements.length > 0) {
      registerWrappedInstances(new THREE.InstancedMesh(planterGeo, planterMat, planterPlacements.length), planterPlacements, false, { minClearanceM: 13.8 });
    }
    if (treeAPlacements.length > 0) {
      loadNormalizedForestTreePack().then((pack) => {
        if (isDisposed || !pack || !pack.parts) return;
        registerNormalizedGlbAssembly(pack.parts, treeAPlacements, false, { minClearanceM: 13.5 });
      });
    }
    if (treeBPlacements.length > 0) {
      loadNormalizedForestTreesScenePack().then((pack) => {
        if (isDisposed || !pack || !pack.parts) return;
        registerNormalizedGlbAssembly(pack.parts, treeBPlacements, false, { minClearanceM: 13.5 });
      });
    }

    // -----------------------------------------------------------------------
    // 4. DISTINCT PER-TOD METROPOLITAN ENVIRONMENTAL STORYTELLING PROPS!
    //    Each time of day transforms the city with unique architecture & lighting:
    //      • DAY    — Vibrant Civic Grand-Prix Streetlamp Banners on every cobra pole
    //      • SUNSET — Golden Hour Warm Cafe/Terrace String-Light Ribbons + Banners
    //      • NIGHT  — Glowing Neon Skyscraper Billboards + Electric-Cyan Overpass Accents + Sweeping Sky Searchlights
    //      • FOG    — Volumetric Downward Streetlamp Fog Cones + Pulsing Amber Fog-Advisory Beacons + Drifting Shoulder Mist
    // -----------------------------------------------------------------------

    // 4a. DAY & SUNSET: Civic Streetlamp Banners (`METRO GRAND PRIX`) mounted on highway lamp poles
    const bannerGeo = trackGeo(new THREE.BoxGeometry(0.06 * WU, 2.55 * WU, 0.95 * WU));
    const bannerMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: cityTexPack.cityBannerMap,
        color: 0xffffff,
        roughness: 0.62,
        metalness: 0.08,
        envMapIntensity: 0.35,
      })
    );
    const bannerPlacements = [];
    for (let zM = -12.0; zM > -1190.0; zM -= 56.0) {
      if (!isClearOfCityLandmarks(zM, 4.0)) continue;
      for (const side of [-1, 1]) {
        bannerPlacements.push({
          x: side * 12.15 * WU,
          y: BASE_GROUND_Y + 5.25 * WU,
          z: zM * WU,
          rx: 0,
          ry: side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const dayBannersMesh =
      bannerPlacements.length > 0
        ? new THREE.InstancedMesh(bannerGeo, bannerMat, bannerPlacements.length)
        : null;
    if (dayBannersMesh) {
      registerWrappedInstances(dayBannersMesh, bannerPlacements, false, { exemptOverhead: true });
    }

    // 4b. SUNSET ONLY: Warm Golden-Hour Cafe Awning & Penthouse Terrace Light Ribbons
    const terraceGeo = trackGeo(new THREE.BoxGeometry(0.22 * WU, 0.24 * WU, 20.4 * WU));
    const sunsetTerraceMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb648,
        transparent: true,
        opacity: 0.92,
      })
    );
    const terracePlacements = [];
    for (let i = 0; i < podiumPlacements.length; i++) {
      const pp = podiumPlacements[i];
      const side = Math.sign(pp.x) || 1;
      terracePlacements.push({
        x: pp.x - side * 5.65 * WU,
        y: sidewalkTopY + 5.75 * WU * pp.sy,
        z: pp.z,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 1,
        sy: 1,
        sz: pp.sz,
      });
    }
    const sunsetTerraceMesh =
      terracePlacements.length > 0
        ? new THREE.InstancedMesh(terraceGeo, sunsetTerraceMat, terracePlacements.length)
        : null;
    if (sunsetTerraceMesh) {
      registerWrappedInstances(sunsetTerraceMesh, terracePlacements, false, { exemptOverhead: true });
    }

    // 4c. NIGHT ONLY: Glowing Neon Metropolitan Billboards + Cyan Overpass Accent Strips + Sweeping Searchlights
    const billboardGeo = trackGeo(new THREE.BoxGeometry(0.32 * WU, 6.2 * WU, 11.4 * WU));
    const billboardMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: cityTexPack.neonBillboardMap,
        color: 0xffffff,
      })
    );
    const billboardPlacements = [];
    for (let zM = -42.0; zM > -1160.0; zM -= 96.0) {
      if (!isClearOfCityLandmarks(zM, 9.0)) continue;
      for (const side of [-1, 1]) {
        const zShift = side > 0 ? -36.0 : 0.0;
        const bz = zM + zShift;
        if (bz < -1170.0 || !isClearOfCityLandmarks(bz, 9.0)) continue;
        billboardPlacements.push({
          x: side * 17.6 * WU,
          y: BASE_GROUND_Y + (11.2 + ((Math.abs(Math.round(bz)) % 3) * 2.8)) * WU,
          z: bz * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const nightBillboardsMesh =
      billboardPlacements.length > 0
        ? new THREE.InstancedMesh(billboardGeo, billboardMat, billboardPlacements.length)
        : null;
    if (nightBillboardsMesh) {
      registerWrappedInstances(nightBillboardsMesh, billboardPlacements, false, { minClearanceM: 15.8 });
    }

    // Electric-Cyan Overpass Fascia Accent Strips (Night Only)
    const overpassAccentGeo = trackGeo(new THREE.BoxGeometry(34.0 * WU, 0.26 * WU, 0.24 * WU));
    const overpassAccentMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00e8ff,
      })
    );
    const overpassAccentPlacements = [
      { x: 0, y: BASE_GROUND_Y + 7.52 * WU, z: (-200.0 + 11.05) * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      { x: 0, y: BASE_GROUND_Y + 7.52 * WU, z: (-200.0 - 11.05) * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
    ];
    const nightOverpassAccentMesh = new THREE.InstancedMesh(
      overpassAccentGeo,
      overpassAccentMat,
      overpassAccentPlacements.length
    );
    registerWrappedInstances(nightOverpassAccentMesh, overpassAccentPlacements, false, { exemptOverhead: true });

    // Sweeping Skyward Nightlife Searchlight Beams (anchored smoothly around player horizon, Night Only!)
    const nightSearchlightRig = new THREE.Group();
    nightSearchlightRig.name = 'NightCitySearchlights';
    const searchlightBeamGeo = trackGeo(new THREE.ConeGeometry(8.5 * WU, 130.0 * WU, 10, 1, true));
    searchlightBeamGeo.rotateX(Math.PI);
    searchlightBeamGeo.translate(0, 65.0 * WU, 0);
    const searchlightBeamMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: cityTexPack.volumetricBeamMap,
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    const searchlightBeams = [];
    const slConfigs = [
      { x: -64, z: -240, baseTilt: -0.18, speed: 0.42, phase: 0.0 },
      { x: 68, z: -290, baseTilt: 0.16, speed: 0.36, phase: 1.7 },
      { x: -52, z: -380, baseTilt: -0.12, speed: 0.48, phase: 3.1 },
      { x: 58, z: -420, baseTilt: 0.20, speed: 0.32, phase: 4.6 },
    ];
    for (let i = 0; i < slConfigs.length; i++) {
      const cfg = slConfigs[i];
      const bm = new THREE.Mesh(searchlightBeamGeo, searchlightBeamMat);
      bm.position.set(cfg.x * WU, BASE_GROUND_Y + 24.0 * WU, cfg.z * WU);
      bm.rotation.z = cfg.baseTilt;
      bm.frustumCulled = false;
      nightSearchlightRig.add(bm);
      searchlightBeams.push({ mesh: bm, ...cfg });
    }
    rootGroup.add(nightSearchlightRig);

    // 4d. FOG (`dawn`) ONLY: Volumetric-Style Downward Lamp Cones + Pulsing Amber Fog-Advisory Beacons + Drifting Mist
    const fogConeGeo = trackGeo(new THREE.ConeGeometry(3.8 * WU, 9.2 * WU, 10, 1, true));
    fogConeGeo.translate(0, -4.6 * WU, 0);
    const fogConeMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: cityTexPack.volumetricBeamMap,
        color: 0xe6f0ff,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const fogConePlacements = [];
    for (let zM = -12.0; zM > -1190.0; zM -= 56.0) {
      if (!isClearOfCityLandmarks(zM, 4.0)) continue;
      for (const side of [-1, 1]) {
        fogConePlacements.push({
          x: side * (12.8 - 2.95) * WU,
          y: BASE_GROUND_Y + 9.45 * WU,
          z: zM * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const fogLampConesMesh =
      fogConePlacements.length > 0
        ? new THREE.InstancedMesh(fogConeGeo, fogConeMat, fogConePlacements.length)
        : null;
    if (fogLampConesMesh) {
      registerWrappedInstances(fogLampConesMesh, fogConePlacements, false, { exemptOverhead: true });
    }

    // Pulsing Amber Fog-Advisory Shoulder & Gantry Beacons (Fog Only!)
    const fogBeaconGeo = trackGeo(new THREE.SphereGeometry(0.24 * WU, 7, 7));
    const fogBeaconMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffa812,
        fog: false,
      })
    );
    const fogBeaconPlacements = [];
    for (let zM = -24.0; zM > -1180.0; zM -= 48.0) {
      for (const side of [-1, 1]) {
        fogBeaconPlacements.push({
          x: side * 11.45 * WU,
          y: BASE_GROUND_Y + 1.18 * WU,
          z: zM * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const fogHazardBeaconsMesh =
      fogBeaconPlacements.length > 0
        ? new THREE.InstancedMesh(fogBeaconGeo, fogBeaconMat, fogBeaconPlacements.length)
        : null;
    if (fogHazardBeaconsMesh) {
      registerWrappedInstances(fogHazardBeaconsMesh, fogBeaconPlacements, false, { exemptOverhead: true });
    }

    // Soft Low-Lying Shoulder Ground-Mist Ribbons (Fog Only!)
    const mistCardGeo = trackGeo(new THREE.PlaneGeometry(24.0 * WU, 3.6 * WU));
    mistCardGeo.rotateY(Math.PI * 0.5);
    const mistCardMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: cityTexPack.streetlampHaloMap,
        color: 0xd4e2f0,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const mistPlacements = [];
    for (let zM = -30.0; zM > -1170.0; zM -= 62.0) {
      for (const side of [-1, 1]) {
        mistPlacements.push({
          x: side * (13.8 + (Math.abs(Math.round(zM)) % 3) * 1.4) * WU,
          y: BASE_GROUND_Y + 1.55 * WU,
          z: zM * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const fogMistMesh =
      mistPlacements.length > 0
        ? new THREE.InstancedMesh(mistCardGeo, mistCardMat, mistPlacements.length)
        : null;
    if (fogMistMesh) {
      registerWrappedInstances(fogMistMesh, mistPlacements, false, { exemptOverhead: true });
    }

    cityTodFeatures = {
      dayBannersMesh,
      sunsetTerraceMesh,
      sunsetTerraceMat,
      nightBillboardsMesh,
      nightOverpassAccentMesh,
      nightSearchlightRig,
      searchlightBeams,
      fogLampConesMesh,
      fogHazardBeaconsMesh,
      fogBeaconMat,
      fogMistMesh,
    };
  }

  // Per-TOD Distinct Canyon Bridge Feature References (Day scenic markers, Sunset bridge floods + dust, Night arch uplights + reflective chevrons + mesa beacons, Fog lamp cones + pulsing rockfall beacons + valley mist)
  let canyonTodFeatures = null;

  // --- 5B. RED CANYON BRIDGE ('hw-canyon'): High-Altitude Steel-Truss Canyon Viaduct
  //         Suspended 62m high in open air across a wide 104m rocky gorge, with 2 monumental
  //         Dark Gunmetal Steel Warren-Truss Spans (`-190m`, `-790m`), deep valley pine forest below,
  //         and wide-set ultra-realistic stratified canyon walls across the chasm! ---
  if (biome.id === 'hw-canyon') {
    const canyonTex = getSharedCanyonTextures();
    let cSeed = 3491;
    const cRand = () => {
      cSeed = (cSeed * 16807) % 2147483647;
      return (cSeed - 1) / 2147483646;
    };

    // 2 Monumental Steel Warren-Truss Bridge Spans cleanly ahead (-190m & -790m -> zero clutter behind camera at spawn!)
    const canyonTrussZs = [-190.0, -790.0];
    const isInsideTrussSpan = (zM, padM = 64.0) => {
      for (let i = 0; i < canyonTrussZs.length; i++) {
        if (Math.abs(zM - canyonTrussZs[i]) < padM) return true;
      }
      return false;
    };

    // 1. DARK GUNMETAL RIVETED STEEL WARREN-TRUSS BRIDGE SPANS (116m long × 22.0m wide × 12.8m tall)
    const buildCanyonSteelTrussBridgeGeometry = () => {
      const parts = [];
      const upVec = new THREE.Vector3(0, 1, 0);
      const vA = new THREE.Vector3();
      const vB = new THREE.Vector3();
      const vDir = new THREE.Vector3();
      const vMid = new THREE.Vector3();
      const qRot = new THREE.Quaternion();
      const sOne = new THREE.Vector3(1, 1, 1);
      const m4 = new THREE.Matrix4();

      const addBeam = (ax, ay, az, bx, by, bz, wM, dM) => {
        vA.set(ax * WU, ay * WU, az * WU);
        vB.set(bx * WU, by * WU, bz * WU);
        vDir.subVectors(vB, vA);
        const len = vDir.length();
        if (len < 1e-5) return;
        vMid.addVectors(vA, vB).multiplyScalar(0.5);
        vDir.normalize();
        qRot.setFromUnitVectors(upVec, vDir);
        m4.compose(vMid, qRot, sOne);
        const g = new THREE.BoxGeometry(wM * WU, len, dM * WU);
        g.applyMatrix4(m4);
        parts.push(g);
      };

      const numBays = 8;
      const bayLen = 14.5; // 8 * 14.5m = 116.0m monumental steel truss span!
      const halfSpanZ = (numBays * bayLen) * 0.5; // 58.0m
      const halfX = 11.05; // 22.1m clear span (strictly outside 18m road & 10.42m open bridge railings!)
      const topY = 12.8;
      const botY = 0.25;

      // Left & Right Heavy Warren-Truss Side Walls
      for (const side of [-1, 1]) {
        const x = side * halfX;
        addBeam(x, botY, -halfSpanZ, x, botY, halfSpanZ, 0.72, 0.64);
        addBeam(x, topY, -halfSpanZ + bayLen, x, topY, halfSpanZ - bayLen, 0.76, 0.68);
        addBeam(x, botY, -halfSpanZ, x, topY, -halfSpanZ + bayLen, 0.78, 0.70);
        addBeam(x, botY, halfSpanZ, x, topY, halfSpanZ - bayLen, 0.78, 0.70);

        addBeam(x, botY, -halfSpanZ + bayLen * 0.5, x, (botY + topY) * 0.5, -halfSpanZ + bayLen * 0.5, 0.34, 0.34);
        addBeam(x, botY, halfSpanZ - bayLen * 0.5, x, (botY + topY) * 0.5, halfSpanZ - bayLen * 0.5, 0.34, 0.34);

        for (let b = 1; b <= numBays - 1; b++) {
          const pz = -halfSpanZ + b * bayLen;
          addBeam(x, botY, pz, x, topY, pz, 0.42, 0.42);

          const botGusset = new THREE.BoxGeometry(0.18 * WU, 1.25 * WU, 1.65 * WU);
          botGusset.translate(x * WU, (botY + 0.55) * WU, pz * WU);
          parts.push(botGusset);
          const topGusset = new THREE.BoxGeometry(0.18 * WU, 1.25 * WU, 1.65 * WU);
          topGusset.translate(x * WU, (topY - 0.55) * WU, pz * WU);
          parts.push(topGusset);

          if (b < numBays - 1) {
            const nextZ = pz + bayLen;
            if (b % 2 === 1) {
              addBeam(x, topY, pz, x, botY, nextZ, 0.44, 0.44);
            } else {
              addBeam(x, botY, pz, x, topY, nextZ, 0.44, 0.44);
            }
          }
        }
      }

      // Overhead Transverse Steel Portal Box-Girders, Diagonal Knee Braces, Roof X-Bracing & Under-Deck Girders
      for (let b = 1; b <= numBays - 1; b++) {
        const pz = -halfSpanZ + b * bayLen;
        const isEndPortal = b === 1 || b === numBays - 1;
        addBeam(-halfX, topY - 0.20, pz, halfX, topY - 0.20, pz, isEndPortal ? 0.78 : 0.50, isEndPortal ? 0.82 : 0.54);
        if (isEndPortal) {
          addBeam(-halfX, topY - 1.55, pz, halfX, topY - 1.55, pz, 0.36, 0.36);
          for (let px = -9.0; px <= 9.0; px += 3.0) {
            addBeam(px, topY - 1.55, pz, px, topY - 0.20, pz, 0.22, 0.22);
          }
        }

        addBeam(-halfX, topY - 2.9, pz, -halfX + 2.8, topY - 0.20, pz, 0.34, 0.34);
        addBeam(halfX, topY - 2.9, pz, halfX - 2.8, topY - 0.20, pz, 0.34, 0.34);
        addBeam(-halfX, -1.65, pz, halfX, -1.65, pz, 0.56, 0.65);

        if (b < numBays - 1) {
          const nextZ = pz + bayLen;
          addBeam(-halfX, topY - 0.12, pz, halfX, topY - 0.12, nextZ, 0.28, 0.24);
          addBeam(halfX, topY - 0.12, pz, -halfX, topY - 0.12, nextZ, 0.28, 0.24);
        }
      }

      return mergeSimpleGeometries(parts);
    };

    const canyonTrussSteelGeo = trackGeo(buildCanyonSteelTrussBridgeGeometry());
    const canyonTrussSteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2c323b,
        normalMap: canyonTex.barrierNormalMap || null,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughness: 0.42,
        metalness: 0.72,
        envMapIntensity: 0.72,
      })
    );
    const trussSpanPlacements = canyonTrussZs.map((zM) => ({
      x: 0,
      y: BASE_GROUND_Y,
      z: zM * WU,
      rx: 0,
      ry: 0,
      rz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
    }));
    registerWrappedInstances(
      new THREE.InstancedMesh(canyonTrussSteelGeo, canyonTrussSteelMat, trussSpanPlacements.length),
      trussSpanPlacements,
      false,
      { exemptOverhead: true }
    );

    // Massive Tapered Concrete Truss Bridge Pier Towers plunging -66m straight down into the open canyon gorge!
    const trussPierParts = [];
    for (const side of [-1, 1]) {
      const tower = new THREE.BoxGeometry(3.0 * WU, 66.0 * WU, 4.2 * WU);
      tower.translate(side * 11.05 * WU, -33.0 * WU, 0);
      trussPierParts.push(tower);

      const pedestal = new THREE.BoxGeometry(3.6 * WU, 2.2 * WU, 5.0 * WU);
      pedestal.translate(side * 11.05 * WU, -0.6 * WU, 0);
      trussPierParts.push(pedestal);
    }
    const pierTieBeam = new THREE.BoxGeometry(23.2 * WU, 2.4 * WU, 3.6 * WU);
    pierTieBeam.translate(0, -3.2 * WU, 0);
    trussPierParts.push(pierTieBeam);

    const trussPierGeo = trackGeo(mergeSimpleGeometries(trussPierParts));
    const canyonConcreteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbec4c8,
        map: canyonTex.barrierDiffMap || concreteTex,
        normalMap: canyonTex.barrierNormalMap || null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: canyonTex.barrierArmMap || null,
        roughness: 0.86,
        metalness: 0.03,
        envMapIntensity: 0.26,
      })
    );
    const trussPierPlacements = [];
    for (let i = 0; i < canyonTrussZs.length; i++) {
      const bz = canyonTrussZs[i];
      trussPierPlacements.push(
        { x: 0, y: BASE_GROUND_Y, z: (bz + 58.0) * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
        { x: 0, y: BASE_GROUND_Y, z: (bz - 58.0) * WU, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }
      );
    }
    registerWrappedInstances(
      new THREE.InstancedMesh(trussPierGeo, canyonConcreteMat, trussPierPlacements.length),
      trussPierPlacements,
      false,
      { exemptOverhead: true }
    );

    // 2. DEEP CANYON CHASM RIVER (`Y = BASE_GROUND_Y - 59.5m`) + LUMINOUS HORIZONTAL VALLEY CLOUD-MIST (`Y = -30m`)
    //    Looking off either side of the bridge railings shows 60m of open air dropping down to a glinting river & valley pines!
    const gorgeRiverGeo = trackGeo(new THREE.PlaneGeometry(52.0 * WU, 200.0 * WU, 1, 1));
    gorgeRiverGeo.rotateX(-Math.PI / 2);
    const gorgeRiverPlacements = [];
    for (let zM = -100.0; zM >= -1100.0; zM -= 200.0) {
      gorgeRiverPlacements.push({
        x: 0,
        y: BASE_GROUND_Y - 59.5 * WU,
        z: zM * WU,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 1,
        sy: 1,
        sz: 1,
      });
    }
    registerWrappedInstances(
      new THREE.InstancedMesh(gorgeRiverGeo, coastalWaterMat, gorgeRiverPlacements.length),
      gorgeRiverPlacements,
      false,
      { exemptOverhead: true }
    );

    // Soft horizontal valley depth mist hovering -32m below the bridge deck (gives authentic aerial altitude depth!)
    const chasmMistGeo = trackGeo(new THREE.PlaneGeometry(92.0 * WU, 140.0 * WU));
    chasmMistGeo.rotateX(-Math.PI / 2);
    const chasmMistMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: canyonTex.valleyMistMap,
        color: 0xdce6ee,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const chasmMistPlacements = [];
    for (let zM = -70.0; zM > -1160.0; zM -= 150.0) {
      for (const side of [-1, 1]) {
        chasmMistPlacements.push({
          x: side * 34.0 * WU,
          y: BASE_GROUND_Y - 32.0 * WU,
          z: zM * WU,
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
      new THREE.InstancedMesh(chasmMistGeo, chasmMistMat, chasmMistPlacements.length),
      chasmMistPlacements,
      false,
      { exemptOverhead: true }
    );

    // 3. WIDE-SET ULTRA-REALISTIC 3D CANYON CLIFFS (|X| = 52m..165m) + DEEP VALLEY PINE FOREST BELOW THE BRIDGE!
    //    CRITICAL FOR "HAWA ME" FEEL: Leave |X| = 11m..46m COMPLETELY OPEN AIR at bridge height so the player
    //    looks straight down off the bridge deck onto valley treetops & river 40–60m below, framed by towering distant cliffs!
    const mesaBeaconPlacements = [];

    // Layer 1: 32 rugged lower-gorge cliff buttresses rising from the -58m chasm floor across the gap (|X| = 50m..74m)
    const rockFacePlacements = [];
    for (let i = 0; i < 32; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zM = -(i / 32) * 1190.0 - 12.0 - cRand() * 16.0;
      if (zM < -1192.0) continue;
      const latM = 50.0 + cRand() * 24.0;
      const scX = 1.45 + cRand() * 0.85;
      const scY = 1.35 + cRand() * 0.95; // 35m..60m jutting canyon cliff faces rising cleanly out of the deep gorge
      const scZ = 1.40 + cRand() * 0.80;
      rockFacePlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y - (56.0 - cRand() * 14.0) * WU,
        z: zM * WU,
        rx: (cRand() - 0.5) * 0.06,
        ry: (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (cRand() - 0.5) * 0.72,
        rz: (cRand() - 0.5) * 0.05,
        sx: scX,
        sy: scY,
        sz: scZ,
      });
    }

    // Layer 2: 44 monumental stratified gorge canyon walls across the wide chasm (|X| = 68m..114m)
    const cliffPlacements = [];
    const numCliffRows = 22;
    const cliffSpacingM = 1200.0 / numCliffRows;
    for (let r = 0; r < numCliffRows; r++) {
      const baseZM = -(r * cliffSpacingM + 16.0);
      for (const side of [-1, 1]) {
        const zM = baseZM + (side > 0 ? -18.0 : 0.0) + (cRand() - 0.5) * 14.0;
        if (zM < -1192.0) continue;
        const latM = 68.0 + cRand() * 44.0;
        const scX = 1.45 + cRand() * 0.85;
        const scY = 1.35 + cRand() * 0.95; // 73m..124m colossal canyon walls soaring high above the bridge!
        const scZ = 1.40 + cRand() * 0.75;
        const baseY = BASE_GROUND_Y - (58.0 - cRand() * 10.0) * WU;
        cliffPlacements.push({
          x: side * latM * WU,
          y: baseY,
          z: zM * WU,
          rx: (cRand() - 0.5) * 0.04,
          ry: (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (cRand() - 0.5) * 0.68,
          rz: (cRand() - 0.5) * 0.03,
          sx: scX,
          sy: scY,
          sz: scZ,
        });
        if (scY > 1.75 && r % 3 === 0) {
          mesaBeaconPlacements.push({
            x: side * latM * WU,
            y: baseY + 54.0 * scY * 0.88 * WU,
            z: zM * WU,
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

    // Layer 3: 18 colossal far canyon rim massifs & mesas (|X| = 118m..168m — dramatic atmospheric horizon depth!)
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zM = -(i / 18) * 1185.0 - 25.0 - cRand() * 22.0;
      const latM = 118.0 + cRand() * 50.0;
      const scX = 2.00 + cRand() * 0.95;
      const scY = 1.85 + cRand() * 0.95;
      const scZ = 2.00 + cRand() * 0.85;
      cliffPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y - 62.0 * WU,
        z: zM * WU,
        rx: 0,
        ry: (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (cRand() - 0.5) * 0.80,
        rz: 0,
        sx: scX,
        sy: scY,
        sz: scZ,
      });
    }

    // Layer 4: 8 hero photogrammetry gorge riverbank boulders far down in the chasm
    const boulderPlacements = [];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zM = -(i / 8) * 1160.0 - 30.0 - cRand() * 18.0;
      const latM = 28.0 + cRand() * 18.0;
      const sc = 1.45 + cRand() * 1.15;
      boulderPlacements.push({
        x: side * latM * WU,
        y: BASE_GROUND_Y - (54.0 + cRand() * 6.0) * WU,
        z: zM * WU,
        rx: (cRand() - 0.5) * 0.25,
        ry: cRand() * Math.PI * 2,
        rz: (cRand() - 0.5) * 0.20,
        sx: sc * 1.25,
        sy: sc * 0.95,
        sz: sc,
      });
    }

    // Layer 5: 56 Real 3D Green Pine & Conifer Trees (`36 × pine_tree.glb` + `20 × forest_tree_01.glb`)
    //          Rooted DEEP DOWN in the valley chasm (-58m..-22m) so the player looks DOWN from the skybridge
    //          onto a lush green forest canopy far below — ZERO clutter blocking the open drop beside the railings!
    const canyonPinePlacements = [];
    const canyonForestTreePlacements = [];
    for (let i = 0; i < 56; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zM = -(i / 56) * 1188.0 - 10.0 - cRand() * 12.0;
      if (zM < -1192.0) continue;
      const isLowerSlope = i % 3 !== 0;
      // Lower valley pines sit deep at -56m..-32m across |X|=22..52m; mid-slope cliff pines sit at -24m..-12m across |X|=42..68m!
      const latM = isLowerSlope ? 22.0 + cRand() * 30.0 : 42.0 + cRand() * 26.0;
      const treeBaseOffsetM = isLowerSlope ? -(34.0 + cRand() * 22.0) : -(14.0 + cRand() * 12.0);
      const sc = isLowerSlope ? 1.15 + cRand() * 0.75 : 0.95 + cRand() * 0.65;
      const placement = {
        x: side * latM * WU,
        y: BASE_GROUND_Y + treeBaseOffsetM * WU,
        z: zM * WU,
        rx: 0,
        ry: cRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc * (0.94 + cRand() * 0.24),
        sz: sc,
      };
      if (i % 5 < 3) {
        canyonPinePlacements.push(placement);
      } else {
        canyonForestTreePlacements.push(placement);
      }
    }

    // Load all 5 natural matte photogrammetry packs asynchronously
    loadNormalizedCanyonCliffPack(0xd6bead, 54.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, cliffPlacements, true, { minClearanceM: 22.0 });
    });
    loadNormalizedRockFacePack(0xcbb29e, 26.0).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, rockFacePlacements, true, { minClearanceM: 20.0 });
    });
    loadNormalizedBoulderPack(0xc6ae9a, 4.5).then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, boulderPlacements, false, { minClearanceM: 16.0 });
    });
    loadNormalizedPineTreePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, canyonPinePlacements, false, { minClearanceM: 15.0 });
    });
    loadNormalizedForestTreePack().then((pack) => {
      if (isDisposed || !pack || !pack.parts) return;
      registerNormalizedGlbAssembly(pack.parts, canyonForestTreePlacements, false, { minClearanceM: 15.0 });
    });

    // -----------------------------------------------------------------------
    // 4. CLEAN ARCHITECTURAL PER-TOD VIADUCT LIGHTING & BEACONS (Zero fake dust/mist billboard clutter!)
    // -----------------------------------------------------------------------
    const canyonDayMarkerPosts = null;
    const canyonDayMarkersMesh = null;
    const canyonSunsetDustMesh = null;

    // 4b. SUNSET ONLY: Sleek Warm Amber Bridge Deck Rim Light Strips inside the 2 steel truss spans
    const bridgeLightStripGeo = trackGeo(new THREE.BoxGeometry(0.20 * WU, 0.16 * WU, 114.0 * WU));
    const sunsetBridgeMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffda9e,
        transparent: true,
        opacity: 0.56,
      })
    );
    const bridgeStripPlacements = [];
    for (let i = 0; i < canyonTrussZs.length; i++) {
      for (const side of [-1, 1]) {
        bridgeStripPlacements.push({
          x: side * 10.65 * WU,
          y: BASE_GROUND_Y + 0.62 * WU,
          z: canyonTrussZs[i] * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const canyonSunsetBridgeLights = new THREE.InstancedMesh(
      bridgeLightStripGeo,
      sunsetBridgeMat,
      bridgeStripPlacements.length
    );
    registerWrappedInstances(canyonSunsetBridgeLights, bridgeStripPlacements, false, { exemptOverhead: true });

    // 4c. NIGHT ONLY: Warm Architectural Steel-Truss Uplight Beams + Reflective Viaduct Chevrons + Truss/Cliff Red Beacons
    const bridgeUplightGeo = trackGeo(new THREE.ConeGeometry(3.0 * WU, 13.5 * WU, 8, 1, true));
    bridgeUplightGeo.rotateX(Math.PI);
    bridgeUplightGeo.translate(0, 6.75 * WU, 0);
    const bridgeUplightMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: canyonTex.volumetricBeamMap,
        color: 0xffb84d,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const bridgeUplightPlacements = [];
    for (let i = 0; i < canyonTrussZs.length; i++) {
      const bz = canyonTrussZs[i];
      for (const side of [-1, 1]) {
        for (const zOff of [-43.5, -14.5, 14.5, 43.5]) {
          bridgeUplightPlacements.push({
            x: side * 10.75 * WU,
            y: BASE_GROUND_Y + 0.50 * WU,
            z: (bz + zOff) * WU,
            rx: 0,
            ry: 0,
            rz: side * 0.04,
            sx: 1,
            sy: 1,
            sz: 1,
          });
        }
        mesaBeaconPlacements.push(
          { x: side * 11.05 * WU, y: BASE_GROUND_Y + 13.35 * WU, z: (bz - 43.5) * WU, rx: 0, ry: 0, rz: 0, sx: 0.72, sy: 0.72, sz: 0.72 },
          { x: side * 11.05 * WU, y: BASE_GROUND_Y + 13.35 * WU, z: (bz + 43.5) * WU, rx: 0, ry: 0, rz: 0, sx: 0.72, sy: 0.72, sz: 0.72 }
        );
      }
    }
    const canyonNightBridgeGlow = new THREE.InstancedMesh(
      bridgeUplightGeo,
      bridgeUplightMat,
      bridgeUplightPlacements.length
    );
    registerWrappedInstances(canyonNightBridgeGlow, bridgeUplightPlacements, false, { exemptOverhead: true });

    const chevGeo = trackGeo(new THREE.BoxGeometry(0.76 * WU, 0.76 * WU, 0.10 * WU));
    const chevMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: canyonTex.chevronGuideMap,
        color: 0xffffff,
      })
    );
    const chevPlacements = [];
    for (let zM = -24.0; zM > -1180.0; zM -= 44.0) {
      if (isInsideTrussSpan(zM, 62.0)) continue;
      for (const side of [-1, 1]) {
        chevPlacements.push({
          x: side * 10.56 * WU,
          y: BASE_GROUND_Y + 1.34 * WU,
          z: zM * WU,
          rx: 0,
          ry: side < 0 ? 0.12 : -0.12,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const canyonNightChevronsMesh =
      chevPlacements.length > 0
        ? new THREE.InstancedMesh(chevGeo, chevMat, chevPlacements.length)
        : null;
    if (canyonNightChevronsMesh) registerWrappedInstances(canyonNightChevronsMesh, chevPlacements, false, { exemptOverhead: true });

    const mesaBeaconGeo = trackGeo(new THREE.SphereGeometry(0.42 * WU, 6, 6));
    const mesaBeaconMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2c38,
        fog: false,
      })
    );
    const canyonNightMesaBeacons =
      mesaBeaconPlacements.length > 0
        ? new THREE.InstancedMesh(mesaBeaconGeo, mesaBeaconMat, mesaBeaconPlacements.length)
        : null;
    if (canyonNightMesaBeacons) registerWrappedInstances(canyonNightMesaBeacons, mesaBeaconPlacements, false, { exemptOverhead: true });

    // 4d. FOG (`dawn`) ONLY: Subtle Volumetric Viaduct Lamp Cones + Refined Amber Fog Beacons + Layered Valley Cloud-Sea Below Deck
    const cFogConeGeo = trackGeo(new THREE.ConeGeometry(3.2 * WU, 8.2 * WU, 10, 1, true));
    cFogConeGeo.translate(0, -4.1 * WU, 0);
    const cFogConeMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: canyonTex.volumetricBeamMap,
        color: 0xf0ebe2,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const cFogConePlacements = [];
    for (let r = 0; r < Math.floor(1200.0 / 44.0); r++) {
      const zM = -r * 44.0 - 12.0;
      if (isInsideTrussSpan(zM, 64.0)) continue;
      for (const side of [-1, 1]) {
        cFogConePlacements.push({
          x: side * 7.8 * WU,
          y: BASE_GROUND_Y + 8.85 * WU,
          z: zM * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    const canyonFogLampCones =
      cFogConePlacements.length > 0
        ? new THREE.InstancedMesh(cFogConeGeo, cFogConeMat, cFogConePlacements.length)
        : null;
    if (canyonFogLampCones) registerWrappedInstances(canyonFogLampCones, cFogConePlacements, false, { exemptOverhead: true });

    const cFogBeaconGeo = trackGeo(new THREE.SphereGeometry(0.16 * WU, 7, 7));
    const cFogBeaconMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb338,
        fog: false,
      })
    );
    const cFogBeaconPlacements = [];
    for (let zM = -24.0; zM > -1180.0; zM -= 52.0) {
      for (const side of [-1, 1]) {
        cFogBeaconPlacements.push({
          x: side * 10.46 * WU,
          y: BASE_GROUND_Y + 1.38 * WU,
          z: zM * WU,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
    for (let i = 0; i < canyonTrussZs.length; i++) {
      const bz = canyonTrussZs[i];
      for (const side of [-1, 1]) {
        cFogBeaconPlacements.push(
          { x: side * 10.75 * WU, y: BASE_GROUND_Y + 11.4 * WU, z: (bz + 43.5) * WU, rx: 0, ry: 0, rz: 0, sx: 1.35, sy: 1.35, sz: 1.35 },
          { x: side * 10.75 * WU, y: BASE_GROUND_Y + 11.4 * WU, z: (bz - 43.5) * WU, rx: 0, ry: 0, rz: 0, sx: 1.35, sy: 1.35, sz: 1.35 }
        );
      }
    }
    const canyonFogBeaconsMesh =
      cFogBeaconPlacements.length > 0
        ? new THREE.InstancedMesh(cFogBeaconGeo, cFogBeaconMat, cFogBeaconPlacements.length)
        : null;
    if (canyonFogBeaconsMesh) registerWrappedInstances(canyonFogBeaconsMesh, cFogBeaconPlacements, false, { exemptOverhead: true });

    // Layered organic valley cloud-sea drifting -14m..-24m below the viaduct deck in Fog mode!
    const cFogMistGeo = trackGeo(new THREE.PlaneGeometry(118.0 * WU, 168.0 * WU));
    cFogMistGeo.rotateX(-Math.PI / 2);
    const cFogMistMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: canyonTex.valleyMistMap,
        color: 0xdce6ee,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const cFogMistPlacements = [];
    for (let zM = -65.0; zM > -1160.0; zM -= 145.0) {
      for (const side of [-1, 1]) {
        cFogMistPlacements.push({
          x: side * (32.0 + cRand() * 14.0) * WU,
          y: BASE_GROUND_Y - (14.5 + cRand() * 8.5) * WU,
          z: (zM + (cRand() - 0.5) * 28.0) * WU,
          rx: 0,
          ry: cRand() * Math.PI * 2,
          rz: 0,
          sx: 0.9 + cRand() * 0.35,
          sy: 1,
          sz: 0.9 + cRand() * 0.35,
        });
      }
    }
    const canyonFogMistMesh =
      cFogMistPlacements.length > 0
        ? new THREE.InstancedMesh(cFogMistGeo, cFogMistMat, cFogMistPlacements.length)
        : null;
    if (canyonFogMistMesh) registerWrappedInstances(canyonFogMistMesh, cFogMistPlacements, false, { exemptOverhead: true });

    canyonTodFeatures = {
      canyonDayMarkerPosts,
      canyonDayMarkersMesh,
      canyonSunsetBridgeLights,
      sunsetBridgeMat,
      canyonSunsetDustMesh,
      canyonNightBridgeGlow,
      canyonNightChevronsMesh,
      canyonNightMesaBeacons,
      mesaBeaconMat,
      canyonFogLampCones,
      canyonFogBeaconsMesh,
      cFogBeaconMat,
      canyonFogMistMesh,
    };
  }

  const windTurbineRotors = [];

  // --- 5C. SUNLIT ALPINE MEADOW ('hw-pine'): Open Khali Maidan + 3D Grass + Realistic Cottages + Scenic Tree Groves + Wind Turbines ---
  if (biome.id === 'hw-pine') {
    populatePineMeadowWorld({
      WU,
      BASE_GROUND_Y,
      roadHalfWidthM,
      FLANK_START_OFFSET_M,
      TOTAL_WINDOW_WU,
      currentTimeOfDay,
      initPal,
      sampleFlankTerrainHeightM,
      trackGeo,
      trackMat,
      trackTex,
      registerWrappedInstances,
      registerNormalizedGlbAssembly,
      reactiveEmissiveMaterials,
      isDisposedRef: {
        get current() {
          return isDisposed;
        },
      },
      loadNormalizedPineTreePack,
      loadNormalizedForestTreePack,
      loadNormalizedForestTreesScenePack,
      landmarksGroup,
      windTurbineRotors,
    });
  }

  // --- 5D. ARCTIC SNOW HIGHWAY ('hw-snow'): Snow-Covered Cottages + Snow-Dusted Trees + Volumetric GPU Snowfall ---
  let snowfallSystem = null;
  if (biome.id === 'hw-snow') {
    const snowResult = populateSnowVillageWorld({
      WU,
      BASE_GROUND_Y,
      roadHalfWidthM,
      FLANK_START_OFFSET_M,
      TOTAL_WINDOW_WU,
      currentTimeOfDay,
      initPal,
      biomeTerrainTex,
      snowNormalMap: snowPbrMaps ? snowPbrMaps.normalMap : null,
      sampleFlankTerrainHeightM,
      trackGeo,
      trackMat,
      trackTex,
      registerWrappedInstances,
      registerNormalizedGlbAssembly,
      reactiveEmissiveMaterials,
      isDisposedRef: {
        get current() {
          return isDisposed;
        },
      },
      rootGroup,
      loadNormalizedSnowDustedPinePack,
      loadNormalizedSnowDustedForestTreePack,
    });
    snowfallSystem = snowResult.snowfallSystem;
  }

  // --- 5E. MOJAVE WINDMILL RUN ('hw-desert'): Dense `desert_tree_01.glb` + `canyon_cliff_01.glb` Mesas +
  //         `rock_face_01.glb` Outcrops + `boulder_01.gltf` + Realistic Spinning Wind Turbines (ZERO Bridges!) ---
  let desertDunesEnv = null;
  if (biome.hasWindTurbines) {
    desertDunesEnv = populateDesertDunesWorld({
      WU,
      BASE_GROUND_Y,
      TOTAL_WINDOW_WU,
      roadHalfWidthM,
      FLANK_START_OFFSET_M,
      sampleFlankTerrainHeightM,
      trackGeo,
      trackMat,
      trackTex,
      registerWrappedInstances,
      registerNormalizedGlbAssembly,
      loadNormalizedDesertTreePack,
      loadNormalizedCanyonCliffPack,
      landmarksGroup,
      windTurbineRotors,
      isDisposedRef: () => isDisposed,
    });
  }

  // --- 5F. ASYMMETRIC MALIBU / PACIFIC COAST HIGHWAY ('hw-coastal'):
  //     Left Golden Beach + Villas + Lighthouse | Right Open Sparkling Ocean + Sailboats + Yachts ---
  let coastalBayEnv = null;
  if (biome.id === 'hw-coastal') {
    coastalBayEnv = populateCoastalBayWorld({
      WU,
      BASE_GROUND_Y,
      TOTAL_WINDOW_WU,
      roadHalfWidthM,
      roadHalfWidthWu,
      FLANK_START_OFFSET_M,
      sampleFlankTerrainHeightM,
      buildHighwayCoastalPalmGeometries,
      trackGeo,
      trackMat,
      trackTex,
      registerWrappedInstances,
      reactiveEmissiveMaterials,
      wrapZAroundAnchor,
      landmarksGroup,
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

    // 2. Wrap all instanced roadside landmarks seamlessly (only upload matrices when instances actually wrap!)
    for (let e = 0; e < wrappedInstancedEntries.length; e++) {
      const { instMesh, placements, lastZs } = wrappedInstancedEntries[e];
      if (!instMesh.visible) continue;
      let dirty = false;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        const wz = wrapZAroundAnchor(p.z, anchorZ);
        if (Math.abs(wz - lastZs[i]) > 0.0005) {
          lastZs[i] = wz;
          dummy.position.set(p.x, p.y, wz);
          dummy.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
          dummy.scale.set(p.sx || 1, p.sy || 1, p.sz || 1);
          dummy.updateMatrix();
          instMesh.setMatrixAt(i, dummy.matrix);
          dirty = true;
        }
      }
      if (dirty) {
        instMesh.instanceMatrix.needsUpdate = true;
      }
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
      envInt: pal.envInt,
      exposure: pal.exposure,
    };
  }

  function applyTimeOfDayPalette(rawTodKey) {
    const todKey = toLegacyTodBucket(normalizePhase1TimeOfDay(rawTodKey));
    const pal = getBiomeTodPalette(biomeKey, rawTodKey);
    skyEngine.applyPalette(pal, todKey);

    // Dynamic per-TOD asphalt sheen (`hw-city` & `hw-canyon`):
    // Day = crisp sunlit slate | Sunset = golden tire-track sheen | Night = sleek damp reflections | Fog = cool misty sheen
    if (hasPerTodRoadSheen && roadMat) {
      const baseRough = typeof pal.roadRoughness === 'number' ? pal.roadRoughness : biome.asphaltRoughness;
      const baseMetal = typeof pal.roadMetalness === 'number' ? pal.roadMetalness : biome.asphaltMetalness;
      roadMat.roughness = THREE.MathUtils.lerp(baseRough, 0.30, currentWetness);
      roadMat.metalness = THREE.MathUtils.lerp(baseMetal, 0.20, currentWetness);
      if (typeof pal.roadEnvInt === 'number') {
        roadMat.envMapIntensity = pal.roadEnvInt;
      }
      if (typeof pal.roadNormalScale === 'number' && roadMat.normalScale) {
        const smoothNormScale = pal.roadNormalScale * 0.34;
        roadMat.normalScale.set(smoothNormScale, smoothNormScale);
      }
      if (pal.roadColor !== undefined && roadMat.color) {
        roadMat.color.setHex(pal.roadColor);
      }
    }

    // Tune Canyon Gorge River & Fresnel Pacific Coastal Ocean palette per TOD!
    if (isCanyonBiome || biome.id === 'hw-coastal') {
      waterUniforms.uSkyHorizon.value.setHex(pal.horizon);
      waterUniforms.uSkyZenith.value.setHex(pal.zenith);
      if (Array.isArray(pal.sunDir) && pal.sunDir.length >= 3) {
        waterUniforms.uSunDir.value.set(pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]).normalize();
      }
      if (todKey === 'sunset') {
        waterUniforms.uDeepColor.value.setHex(0x132c48);
        waterUniforms.uShallowColor.value.setHex(0x28627a);
        waterUniforms.uFoamColor.value.setHex(0xf2dcd2);
        waterUniforms.uSunColor.value.setHex(0xffe0b2);
      } else if (todKey === 'night') {
        waterUniforms.uDeepColor.value.setHex(0x040b18);
        waterUniforms.uShallowColor.value.setHex(0x0e2240);
        waterUniforms.uFoamColor.value.setHex(0x6b88ab);
        waterUniforms.uSunColor.value.setHex(0x88b4e6);
      } else if (todKey === 'dawn') {
        waterUniforms.uDeepColor.value.setHex(0x4a606c);
        waterUniforms.uShallowColor.value.setHex(0x76929b);
        waterUniforms.uFoamColor.value.setHex(0xdce6ec);
        waterUniforms.uSunColor.value.setHex(0xdce4ea);
      } else {
        waterUniforms.uDeepColor.value.setHex(isCanyonBiome ? 0x0d5c6e : 0x063b62);
        waterUniforms.uShallowColor.value.setHex(isCanyonBiome ? 0x22999e : 0x1693aa);
        waterUniforms.uFoamColor.value.setHex(0xecf8fc);
        waterUniforms.uSunColor.value.setHex(0xfff6dc);
      }
    }

    if (lampFixtureMat) {
      lampFixtureMat.emissiveIntensity =
        todKey === 'night' ? 2.35 : todKey === 'dawn' ? 1.85 : pal.lightsActive ? 1.55 : 0.0;
    }
    if (lampHaloMat) {
      const showHalo = todKey === 'night' || todKey === 'sunset' || todKey === 'dawn';
      lampHaloMat.opacity =
        todKey === 'night' ? 0.94 : todKey === 'dawn' ? 0.84 : todKey === 'sunset' ? 0.62 : 0.0;
      lampHaloMat.visible = showHalo;
    }
    if (lampPoolMat) {
      if (isCobraLampBiome) {
        const showWarmPool = todKey === 'night' || todKey === 'sunset' || todKey === 'dawn';
        lampPoolMat.opacity =
          todKey === 'night' ? 0.28 : todKey === 'sunset' ? 0.16 : todKey === 'dawn' ? 0.18 : 0.0;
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
      if (item.partTag === 'aviation_beacon') {
        item.mat.visible = todKey === 'night' || todKey === 'sunset' || todKey === 'dawn';
        continue;
      }
      if (item.partTag === 'city_storefront') {
        if (todKey === 'night') {
          item.mat.emissive.setHex(0xfff6eb);
          item.mat.emissiveIntensity = item.activeIntensity;
        } else if (todKey === 'sunset') {
          item.mat.emissive.setHex(0xffd098);
          item.mat.emissiveIntensity = item.duskIntensity;
        } else if (todKey === 'dawn') {
          item.mat.emissive.setHex(0xc6e2ff);
          item.mat.emissiveIntensity = typeof item.fogIntensity === 'number' ? item.fogIntensity : 0.26;
        } else {
          item.mat.emissiveIntensity = item.dayIntensity;
        }
        continue;
      }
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

    // Switch Distinct Per-TOD City Express Environmental Props!
    if (cityTodFeatures) {
      const isDay = todKey === 'day';
      const isSunset = todKey === 'sunset';
      const isNight = todKey === 'night';
      const isFog = todKey === 'dawn';
      if (cityTodFeatures.dayBannersMesh) {
        cityTodFeatures.dayBannersMesh.visible = isDay || isSunset;
      }
      if (cityTodFeatures.sunsetTerraceMesh) {
        cityTodFeatures.sunsetTerraceMesh.visible = isSunset;
      }
      if (cityTodFeatures.nightBillboardsMesh) {
        cityTodFeatures.nightBillboardsMesh.visible = isNight;
      }
      if (cityTodFeatures.nightOverpassAccentMesh) {
        cityTodFeatures.nightOverpassAccentMesh.visible = isNight;
      }
      if (cityTodFeatures.nightSearchlightRig) {
        cityTodFeatures.nightSearchlightRig.visible = isNight;
      }
      if (cityTodFeatures.fogLampConesMesh) {
        cityTodFeatures.fogLampConesMesh.visible = isFog;
      }
      if (cityTodFeatures.fogHazardBeaconsMesh) {
        cityTodFeatures.fogHazardBeaconsMesh.visible = isFog;
      }
      if (cityTodFeatures.fogMistMesh) {
        cityTodFeatures.fogMistMesh.visible = isFog;
      }
    }

    // Switch Distinct Per-TOD Red Canyon Bridge Environmental Props!
    if (canyonTodFeatures) {
      const isDay = todKey === 'day';
      const isSunset = todKey === 'sunset';
      const isNight = todKey === 'night';
      const isFog = todKey === 'dawn';
      if (canyonTodFeatures.canyonDayMarkerPosts) canyonTodFeatures.canyonDayMarkerPosts.visible = isDay;
      if (canyonTodFeatures.canyonDayMarkersMesh) canyonTodFeatures.canyonDayMarkersMesh.visible = isDay;
      if (canyonTodFeatures.canyonSunsetBridgeLights) canyonTodFeatures.canyonSunsetBridgeLights.visible = isSunset;
      if (canyonTodFeatures.canyonSunsetDustMesh) canyonTodFeatures.canyonSunsetDustMesh.visible = isSunset;
      if (canyonTodFeatures.canyonNightBridgeGlow) canyonTodFeatures.canyonNightBridgeGlow.visible = isNight;
      if (canyonTodFeatures.canyonNightChevronsMesh) canyonTodFeatures.canyonNightChevronsMesh.visible = isNight;
      if (canyonTodFeatures.canyonNightMesaBeacons) canyonTodFeatures.canyonNightMesaBeacons.visible = isNight;
      if (canyonTodFeatures.canyonFogLampCones) canyonTodFeatures.canyonFogLampCones.visible = isFog;
      if (canyonTodFeatures.canyonFogBeaconsMesh) canyonTodFeatures.canyonFogBeaconsMesh.visible = isFog;
      if (canyonTodFeatures.canyonFogMistMesh) canyonTodFeatures.canyonFogMistMesh.visible = isFog;
    }
    if (snowfallSystem) {
      snowfallSystem.applyTod(todKey);
    }
    if (desertDunesEnv) {
      desertDunesEnv.applyTod(todKey);
    }
    if (coastalBayEnv) {
      coastalBayEnv.applyTod(todKey);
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
    let baseRough = biome.asphaltRoughness;
    let baseMetal = biome.asphaltMetalness;
    if (hasPerTodRoadSheen) {
      const pal = getBiomeTodPalette(biomeKey, currentTimeOfDay);
      if (typeof pal.roadRoughness === 'number') baseRough = pal.roadRoughness;
      if (typeof pal.roadMetalness === 'number') baseMetal = pal.roadMetalness;
    }
    roadMat.roughness = THREE.MathUtils.lerp(baseRough, 0.30, currentWetness);
    roadMat.metalness = THREE.MathUtils.lerp(baseMetal, 0.20, currentWetness);
  }

  function setDetailLevel(quality = false) {
    const density =
      typeof quality === 'string'
        ? quality === 'low'
          ? 0.55
          : quality === 'medium'
            ? 0.8
            : 1.0
        : quality
          ? 0.55
          : 1.0;
    roadPropDensity = density;
    isLowPower = density < 0.8;
    landmarksGroup.visible = true;
    for (let i = 0; i < wrappedInstancedEntries.length; i++) {
      const entry = wrappedInstancedEntries[i];
      entry.instMesh.count = Math.floor(entry.placements.length * density);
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

    waterUniforms.uTime.value = t;

    const anchorPos = playerWorldPos || playerState?.position || null;
    const anchorX = anchorPos ? anchorPos.x : 0;
    const anchorZ = anchorPos ? anchorPos.z : 0;

    skyEngine.update(t, anchorX, anchorZ);
    if (cityTodFeatures) {
      if (cityTodFeatures.nightSearchlightRig && cityTodFeatures.nightSearchlightRig.visible) {
        cityTodFeatures.nightSearchlightRig.position.set(anchorX, 0, anchorZ);
        const beams = cityTodFeatures.searchlightBeams;
        for (let i = 0; i < beams.length; i++) {
          const b = beams[i];
          b.mesh.rotation.z = b.baseTilt + Math.sin(t * b.speed + b.phase) * 0.22;
        }
      }
      if (cityTodFeatures.fogHazardBeaconsMesh && cityTodFeatures.fogHazardBeaconsMesh.visible && cityTodFeatures.fogBeaconMat) {
        const pulse = 0.55 + 0.45 * Math.sin(t * 4.4);
        cityTodFeatures.fogBeaconMat.color.setRGB(1.0 * pulse, 0.64 * pulse, 0.08 * pulse);
      }
      if (cityTodFeatures.sunsetTerraceMesh && cityTodFeatures.sunsetTerraceMesh.visible && cityTodFeatures.sunsetTerraceMat) {
        cityTodFeatures.sunsetTerraceMat.opacity = 0.82 + 0.14 * Math.sin(t * 2.2);
      }
    }
    if (canyonTodFeatures) {
      if (canyonTodFeatures.canyonFogBeaconsMesh && canyonTodFeatures.canyonFogBeaconsMesh.visible && canyonTodFeatures.cFogBeaconMat) {
        const pulse = 0.50 + 0.50 * Math.sin(t * 4.6);
        canyonTodFeatures.cFogBeaconMat.color.setRGB(1.0 * pulse, 0.62 * pulse, 0.08 * pulse);
      }
      if (canyonTodFeatures.canyonNightMesaBeacons && canyonTodFeatures.canyonNightMesaBeacons.visible && canyonTodFeatures.mesaBeaconMat) {
        const blink = 0.45 + 0.55 * Math.sin(t * 3.1);
        canyonTodFeatures.mesaBeaconMat.color.setRGB(1.0 * blink, 0.16 * blink, 0.20 * blink);
      }
      if (canyonTodFeatures.canyonSunsetBridgeLights && canyonTodFeatures.canyonSunsetBridgeLights.visible && canyonTodFeatures.sunsetBridgeMat) {
        canyonTodFeatures.sunsetBridgeMat.opacity = 0.84 + 0.12 * Math.sin(t * 2.0);
      }
    }
    syncRecycledChunksAndInstances(anchorZ, t);

    // Update GPU-driven volumetric crystalline snowfall around player camera on `hw-snow`
    if (snowfallSystem) {
      snowfallSystem.update(t, anchorX, anchorZ);
    }
    if (desertDunesEnv) {
      desertDunesEnv.update(t, anchorX, anchorZ);
    }
    if (coastalBayEnv) {
      coastalBayEnv.update(t, anchorZ);
    }
  }

  function dispose() {
    isDisposed = true;
    skyEngine.dispose();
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

  // Zero-GC rain occlusion AABB helper for tunnels, overpasses & bridges across highways
  const highwayRainOcclusionSpecs =
    biome.id === 'hw-city'
      ? [
          // 22m Downtown Overpass (-200m)
          {
            baseZ: -200.0 * WU,
            halfW: 39.0 * WU,
            minY: BASE_GROUND_Y - 1.5 * WU,
            maxY: BASE_GROUND_Y + 9.2 * WU,
            halfLen: 11.4 * WU,
          },
          // 52m Illuminated Metropolitan Tunnel (-480m)
          {
            baseZ: -480.0 * WU,
            halfW: 28.0 * WU,
            minY: BASE_GROUND_Y - 1.5 * WU,
            maxY: BASE_GROUND_Y + 9.8 * WU,
            halfLen: 26.4 * WU,
          },
        ]
      : overpassBuild?.occlusionSpecs
        ? [...overpassBuild.occlusionSpecs]
        : [];

  function getRainOcclusionZones(outZones) {
    if (!outZones || highwayRainOcclusionSpecs.length === 0) return 0;
    let count = 0;
    for (let i = 0; i < highwayRainOcclusionSpecs.length && count < outZones.length; i++) {
      const spec = highwayRainOcclusionSpecs[i];
      const wz = wrapZAroundAnchor(spec.baseZ, lastAnchorZ);
      const slot = outZones[count];
      slot.minX = -spec.halfW;
      slot.maxX = spec.halfW;
      slot.minY = spec.minY;
      slot.maxY = spec.maxY;
      slot.minZ = wz - spec.halfLen;
      slot.maxZ = wz + spec.halfLen;
      count++;
    }
    return count;
  }

  function getActiveStreetLampPositions(outPositions, maxCount = 8) {
    return collectWrappedStreetLampPositions(
      activeStreetLampRecords,
      lastAnchorZ,
      wrapZAroundAnchor,
      outPositions,
      maxCount
    );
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
    getRainOcclusionZones,
    getActiveStreetLampPositions,
    update,
    dispose,
  };
}
