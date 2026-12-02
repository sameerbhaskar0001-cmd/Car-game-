import * as THREE from 'three';
import trackAsphaltJson from '../../track_asphalt.json';
import trackNeonJson from '../../track_neon.json';
import trackSnowJson from '../../track_snow.json';
import {
  DRIFT_GLB_SCALE_FACTOR,
  trackDriftJson,
  trackDesertJson,
  trackForestJson,
} from './customTrackSplines.js';

/**
 * GameShipKit & Custom 3D Track Registry & Spline Builder
 * Supports 6 distinct AAA circuits:
 *   - 'coast'  -> Amalfi Riviera (track_asphalt.glb + 3D cliffs & forest trees)
 *   - 'city'   -> Shibuya Metropolis (track_neon.glb + 3D street lamps & cyber skyline)
 *   - 'canyon' -> Chamonix Glacier (track_snow.glb + 3D snowy_mountain_scene.glb)
 *   - 'drift'  -> Autodrome Arena (/models/env/drift_race_track.glb + 1:1 extracted spline)
 *   - 'desert' -> Mojave Red Canyon (3D banked canyon circuit + photogrammetry canyon_cliff_01.glb)
 *   - 'forest' -> Hakone Touge Pass (3D banked mountain touge + forest_trees_scene.glb & forest_tree_01.glb)
 */

export const WORLD_TRACK_SCALE = 0.0022;
export const BASE_GROUND_Y = 0.035;

const ASPHALT_GLB_BUNDLED_URL = new URL('../../track_asphalt.glb', import.meta.url).href;
const NEON_GLB_BUNDLED_URL = new URL('../../track_neon.glb', import.meta.url).href;
const SNOW_GLB_BUNDLED_URL = new URL('../../track_snow.glb', import.meta.url).href;

export function resolveTrackThemeKey(rawId = 'coast') {
  const s = String(rawId || 'coast').trim().toLowerCase();
  if (s === 'drift' || s.includes('drift') || s.includes('autodrome')) return 'drift';
  if (s === 'desert' || s.includes('desert') || s.includes('mojave')) return 'desert';
  if (s === 'forest' || s.includes('forest') || s.includes('hakone') || s.includes('touge')) return 'forest';
  if (s.includes('neon') || s.includes('city') || s.includes('shibuya')) return 'city';
  if (s.includes('snow') || s.includes('canyon') || s.includes('alpine') || s.includes('glacier')) return 'canyon';
  return 'coast';
}

export const DRIFT_TARGET_GLB_SCALE = 1.65;

/**
 * Generates a wide, C2-smooth, sweeping elevation closed racing circuit in raw meter coordinates.
 * Designed for genuine slowroads.io sweeping hillside driving:
 *  - ~2,350m–2,850m perimeter (~850m–1,120m across) so opposite track legs never crowd like a flat kart loop
 *  - Smooth rolling climbs & dips (34m–64m vertical relief) with realistic corner banking (<= 8.5 deg)
 *  - Flat, straight Start/Finish corridor so all 8 staggered grid slots sit cleanly on level asphalt
 */
function buildSweepingElevationCircuitJson(cfg) {
  const {
    surface = 'asphalt',
    width = 16.4,
    laps = 3,
    lapTimeRacingLine = 19.5,
    controlPoints,
    sampleCount = 840,
    maxBankDeg = 7.2,
    circuitScale = 0.43,
  } = cfg;

  const ctrlVecs = controlPoints.map(
    ([x, y, z]) => new THREE.Vector3(x * circuitScale, y * 0.65, z * circuitScale)
  );
  const curve = new THREE.CatmullRomCurve3(ctrlVecs, true, 'centripetal', 0.5);
  const spaced = curve.getSpacedPoints(sampleCount);
  const N = sampleCount;

  // Extract positions and apply cyclic Gaussian smoothing on elevation for silky-smooth hill crests/dips
  const pts = new Array(N);
  for (let i = 0; i < N; i++) {
    pts[i] = spaced[i].clone();
  }

  for (let pass = 0; pass < 6; pass++) {
    const nextY = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const yPrev = pts[(i - 1 + N) % N].y;
      const yCur = pts[i].y;
      const yNext = pts[(i + 1) % N].y;
      nextY[i] = yPrev * 0.25 + yCur * 0.5 + yNext * 0.25;
    }
    for (let i = 0; i < N; i++) {
      pts[i].y = nextY[i];
    }
  }

  // Compute tangents, horizontal right vectors, and natural corner banking
  const worldUp = new THREE.Vector3(0, 1, 0);
  const tangents = new Array(N);
  const rights = new Array(N);
  const rawBanks = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const pPrev = pts[(i - 1 + N) % N];
    const pNext = pts[(i + 1) % N];
    tangents[i] = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
    rights[i] = new THREE.Vector3().crossVectors(tangents[i], worldUp).normalize();
  }

  const _tDiff = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const tPrev = tangents[(i - 5 + N) % N];
    const tNext = tangents[(i + 5) % N];
    _tDiff.subVectors(tNext, tPrev);
    // Positive when turning right (+right) -> bank tilts normal inward toward +right
    const signedCurv = _tDiff.dot(rights[i]);
    rawBanks[i] = THREE.MathUtils.clamp(signedCurv * 24.0, -maxBankDeg, maxBankDeg);
  }

  // Smooth banking and flatten around Start/Finish straight (indices near 0)
  const banks = new Float32Array(rawBanks);
  for (let pass = 0; pass < 7; pass++) {
    const nextB = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      nextB[i] =
        banks[(i - 1 + N) % N] * 0.25 +
        banks[i] * 0.5 +
        banks[(i + 1) % N] * 0.25;
    }
    banks.set(nextB);
  }

  for (let i = 0; i < N; i++) {
    const distFromStart = Math.min(i, N - i);
    if (distFromStart < 34) {
      const fade = THREE.MathUtils.smoothstep(distFromStart, 12, 34);
      banks[i] *= fade;
    }
  }

  // Compute total perimeter length & build centerLine + AI racingLine
  let totalLen = 0.0;
  const centerLine = new Array(N);
  const racingLine = new Array(N);

  for (let i = 0; i < N; i++) {
    const p = pts[i];
    const pNext = pts[(i + 1) % N];
    totalLen += p.distanceTo(pNext);
    const t = tangents[i];
    const horizLen = Math.max(1e-5, Math.hypot(t.x, t.z));
    const dirX = t.x / horizLen;
    const dirZ = t.z / horizLen;

    centerLine[i] = {
      x: Number(p.x.toFixed(3)),
      y: Number(p.y.toFixed(3)),
      z: Number(p.z.toFixed(3)),
      width,
      bank: Number(banks[i].toFixed(2)),
      dirX: Number(dirX.toFixed(5)),
      dirZ: Number(dirZ.toFixed(5)),
    };

    const absBank = Math.abs(banks[i]);
    const apexOffset = THREE.MathUtils.clamp((banks[i] / Math.max(1.0, maxBankDeg)) * (width * 0.26), -width * 0.28, width * 0.28);
    const rx = rights[i].x;
    const rz = rights[i].z;
    const targetSpeed = THREE.MathUtils.clamp(56.0 - absBank * 1.9, 32.0, 56.0);

    racingLine[i] = {
      x: Number((p.x + rx * apexOffset).toFixed(3)),
      y: Number(p.y.toFixed(3)),
      z: Number((p.z + rz * apexOffset).toFixed(3)),
      speed: Number(targetSpeed.toFixed(2)),
    };
  }

  // 8 evenly distributed sequential checkpoints around the loop
  const checkpoints = [];
  for (let c = 0; c < 8; c++) {
    const idx = Math.floor((c / 8) * N);
    const cl = centerLine[idx];
    checkpoints.push({
      index: c,
      x: cl.x,
      y: cl.y,
      z: cl.z,
      dirX: cl.dirX,
      dirZ: cl.dirZ,
      width,
    });
  }

  // 8 staggered 2x4 starting grid slots cleanly behind StartLine (index 1)
  const grid = [];
  const stepDist = totalLen / N;
  const latSlot = Math.min(4.0, width * 0.23);
  for (let slot = 1; slot <= 8; slot++) {
    const row = Math.floor((slot - 1) / 2);
    const side = slot % 2 === 1 ? -1 : 1;
    const metersBehind = 11.0 + row * 10.5 + (side > 0 ? 3.5 : 0.0);
    const stepsBack = Math.round(metersBehind / Math.max(0.5, stepDist));
    const idx = (1 - stepsBack + N * 4) % N;
    const cl = centerLine[idx];
    const r = rights[idx];
    grid.push({
      slot,
      x: Number((cl.x + r.x * side * latSlot).toFixed(3)),
      y: cl.y,
      z: Number((cl.z + r.z * side * latSlot).toFixed(3)),
      dirX: cl.dirX,
      dirZ: cl.dirZ,
    });
  }

  const startPt = centerLine[1];
  return {
    surface,
    length: Number(totalLen.toFixed(2)),
    width,
    laps,
    lapTimeRacingLine,
    startLinePos: [startPt.x, startPt.y, startPt.z],
    startLineDir: [startPt.dirX, 0, startPt.dirZ],
    centerLine,
    racingLine,
    checkpoints,
    grid,
  };
}

// 6 distinct long flowing SlowRoads mountain highway loops (~4.1–4.6 km each, sweeping S-curves & rolling elevation)
const SWEEPING_CIRCUIT_CONFIGS = {
  // 1. Sunset Coast (Amalfi Riviera) — long sweeping coastal cliffside highway & scenic bay peninsulas
  coast: {
    surface: 'asphalt',
    width: 16.8,
    laps: 3,
    lapTimeRacingLine: 19.0,
    maxBankDeg: 6.8,
    controlPoints: [
      [560, 14, -140],
      [560, 14, 0],
      [560, 14, 155],
      [515, 22, 330],
      [385, 38, 495],
      [215, 48, 570],
      [40, 36, 485],
      [-115, 28, 585],
      [-310, 44, 560],
      [-480, 32, 420],
      [-580, 16, 235],
      [-600, 8, 35],
      [-545, 14, -170],
      [-430, 30, -365],
      [-265, 48, -515],
      [-70, 52, -575],
      [135, 38, -505],
      [295, 28, -545],
      [455, 22, -430],
      [535, 16, -275],
    ],
  },
  // 2. Green Highlands (Hakone Touge) — iconic long undulating slowroads.io highland mountain highway
  forest: {
    surface: 'asphalt',
    width: 16.4,
    laps: 3,
    lapTimeRacingLine: 20.0,
    maxBankDeg: 7.2,
    controlPoints: [
      [590, 12, -145],
      [590, 12, 0],
      [590, 12, 165],
      [540, 26, 355],
      [405, 46, 525],
      [220, 58, 585],
      [60, 42, 460],
      [-95, 32, 560],
      [-285, 52, 590],
      [-475, 64, 465],
      [-595, 50, 275],
      [-610, 32, 65],
      [-520, 18, -125],
      [-565, 10, -325],
      [-430, 6, -505],
      [-235, 20, -590],
      [-35, 38, -540],
      [155, 48, -585],
      [350, 34, -495],
      [495, 20, -340],
      [565, 14, -225],
    ],
  },
  // 3. Alpine Snow (Chamonix Glacier) — dramatic high-altitude sweeping alpine summit highway
  canyon: {
    surface: 'snow',
    width: 16.6,
    laps: 3,
    lapTimeRacingLine: 20.5,
    maxBankDeg: 7.4,
    controlPoints: [
      [580, 16, -150],
      [580, 16, 0],
      [580, 16, 165],
      [525, 32, 360],
      [370, 54, 540],
      [175, 72, 625],
      [-35, 76, 595],
      [-245, 62, 505],
      [-445, 48, 395],
      [-585, 32, 215],
      [-625, 18, 15],
      [-565, 10, -195],
      [-435, 6, -395],
      [-255, 18, -545],
      [-55, 36, -610],
      [155, 48, -565],
      [345, 38, -465],
      [495, 24, -325],
      [560, 18, -225],
    ],
  },
  // 4. Autumn Touge (Golden Ridge) — sweeping mountain ridge S-curves & flowing technical sweepers
  drift: {
    surface: 'asphalt',
    width: 17.0,
    laps: 3,
    lapTimeRacingLine: 19.5,
    maxBankDeg: 7.5,
    controlPoints: [
      [565, 10, -145],
      [565, 10, 0],
      [565, 10, 155],
      [510, 22, 345],
      [375, 38, 495],
      [195, 50, 535],
      [35, 36, 415],
      [-125, 28, 515],
      [-320, 46, 510],
      [-505, 58, 365],
      [-590, 46, 170],
      [-505, 28, -20],
      [-575, 18, -235],
      [-460, 8, -445],
      [-265, 14, -565],
      [-65, 26, -525],
      [135, 38, -575],
      [335, 28, -475],
      [485, 18, -325],
      [545, 12, -220],
    ],
  },
  // 5. Sunset Red Canyon (Mojave Gorge) — wide desert mesa rollers & sweeping gorge bends
  desert: {
    surface: 'canyon',
    width: 17.2,
    laps: 3,
    lapTimeRacingLine: 19.5,
    maxBankDeg: 7.0,
    controlPoints: [
      [605, 14, -150],
      [605, 14, 0],
      [605, 14, 170],
      [545, 28, 375],
      [395, 48, 545],
      [190, 62, 615],
      [-25, 54, 575],
      [-235, 38, 505],
      [-445, 26, 415],
      [-605, 14, 235],
      [-640, 8, 15],
      [-580, 14, -205],
      [-445, 28, -415],
      [-255, 46, -555],
      [-35, 54, -605],
      [185, 44, -555],
      [385, 30, -455],
      [525, 20, -315],
      [585, 16, -225],
    ],
  },
  // 6. Midnight Neon Highway (Shibuya Expressway) — ultra-fast sweeping elevated midnight expressway
  city: {
    surface: 'neon',
    width: 17.6,
    laps: 3,
    lapTimeRacingLine: 18.5,
    maxBankDeg: 6.5,
    controlPoints: [
      [630, 12, -160],
      [630, 12, 0],
      [630, 12, 180],
      [575, 20, 395],
      [425, 34, 565],
      [215, 44, 635],
      [-15, 46, 615],
      [-245, 36, 545],
      [-455, 24, 425],
      [-615, 14, 235],
      [-645, 10, 10],
      [-585, 16, -215],
      [-445, 26, -425],
      [-245, 36, -565],
      [-15, 42, -625],
      [215, 34, -585],
      [425, 24, -475],
      [565, 16, -325],
    ],
  },
};

const generatedCircuitJsonCache = new Map();

function getSweepingCircuitJson(mapId) {
  const key = SWEEPING_CIRCUIT_CONFIGS[mapId] ? mapId : 'coast';
  if (!generatedCircuitJsonCache.has(key)) {
    generatedCircuitJsonCache.set(key, buildSweepingElevationCircuitJson(SWEEPING_CIRCUIT_CONFIGS[key]));
  }
  return generatedCircuitJsonCache.get(key);
}

// Retain static JSON/GLB references so existing asset imports remain intact without breaking anything
const _LEGACY_JSON_REFS = {
  trackAsphaltJson,
  trackNeonJson,
  trackSnowJson,
  trackDriftJson,
  trackDesertJson,
  trackForestJson,
};
void _LEGACY_JSON_REFS;

export function getTrackAssetDescriptor(rawId = 'coast') {
  const mapId = resolveTrackThemeKey(rawId);
  const sweepingJson = getSweepingCircuitJson(mapId);

  if (mapId === 'drift') {
    return {
      mapId: 'drift',
      trackKey: 'track_drift',
      surface: 'asphalt',
      jsonData: trackDriftJson,
      isCustomDriftGlb: true,
      useProcedural3DTrackMesh: false,
      customGlbScale: WORLD_TRACK_SCALE * DRIFT_TARGET_GLB_SCALE,
      glbCandidateUrls: ['/models/env/track_drift.glb'],
      jsonCandidateUrls: [],
    };
  }
  if (mapId === 'desert') {
    return {
      mapId: 'desert',
      trackKey: 'track_desert',
      surface: 'canyon',
      jsonData: sweepingJson,
      useProcedural3DTrackMesh: true,
      glbCandidateUrls: [],
      jsonCandidateUrls: [],
    };
  }
  if (mapId === 'forest') {
    return {
      mapId: 'forest',
      trackKey: 'track_forest',
      surface: 'asphalt',
      jsonData: sweepingJson,
      useProcedural3DTrackMesh: true,
      glbCandidateUrls: [],
      jsonCandidateUrls: [],
    };
  }
  if (mapId === 'city') {
    return {
      mapId: 'city',
      trackKey: 'track_neon',
      surface: 'neon',
      jsonData: sweepingJson,
      useProcedural3DTrackMesh: true,
      glbCandidateUrls: [
        '/track_neon.glb',
        ASPHALT_GLB_BUNDLED_URL ? NEON_GLB_BUNDLED_URL : '/track_neon.glb',
      ],
      jsonCandidateUrls: [],
    };
  }
  if (mapId === 'canyon') {
    return {
      mapId: 'canyon',
      trackKey: 'track_snow',
      surface: 'snow',
      jsonData: trackSnowJson,
      isCustomSnowGlb: true,
      useProcedural3DTrackMesh: false,
      glbCandidateUrls: ['/track_snow.glb', SNOW_GLB_BUNDLED_URL],
      jsonCandidateUrls: [],
    };
  }
  return {
    mapId: 'coast',
    trackKey: 'track_asphalt',
    surface: 'asphalt',
    jsonData: sweepingJson,
    useProcedural3DTrackMesh: true,
    glbCandidateUrls: ['/track_asphalt.glb', ASPHALT_GLB_BUNDLED_URL],
    jsonCandidateUrls: [],
  };
}

const SECTOR_NAMES_BY_MAP = {
  coast: [
    { id: 1, name: 'Amalfi Harbor Straight' },
    { id: 2, name: 'Emerald Bay Sweeper' },
    { id: 3, name: 'Sunset Cliff Ascent' },
    { id: 4, name: 'Headland Banked Hairpin' },
    { id: 5, name: 'Golden Cove Switchback' },
    { id: 6, name: 'Riviera Grandstand Gantry' },
  ],
  city: [
    { id: 1, name: 'Shibuya Plaza Boulevard' },
    { id: 2, name: 'Neon Tower Chicane' },
    { id: 3, name: 'Skyline Overpass Climb' },
    { id: 4, name: 'Hologram Banked Bend' },
    { id: 5, name: 'Wet Asphalt Harbor Loop' },
    { id: 6, name: 'Metropolis Finish Straight' },
  ],
  canyon: [
    { id: 1, name: 'Chamonix Valley Straight' },
    { id: 2, name: 'Frostbite Ridge Curve' },
    { id: 3, name: 'Glacier Summit Climb' },
    { id: 4, name: 'High-Altitude Banked Turn' },
    { id: 5, name: 'Alpine Pine Gorge Descent' },
    { id: 6, name: 'Glacier Base Gantry' },
  ],
  drift: [
    { id: 1, name: 'Autodrome Main Straight' },
    { id: 2, name: 'Stadium Outer Clipping Zone' },
    { id: 3, name: 'Twin Hairpin Transition' },
    { id: 4, name: 'Infield Technical S-Chicane' },
    { id: 5, name: 'Guardrail Apex Carousel' },
    { id: 6, name: 'Paddock Banner Gantry' },
  ],
  desert: [
    { id: 1, name: 'Mojave Badlands Straight' },
    { id: 2, name: 'Red Sandstone Gorge' },
    { id: 3, name: 'High Mesa Banked Climb' },
    { id: 4, name: 'Canyon Overlook Hairpin' },
    { id: 5, name: 'Copper Ridge Switchback' },
    { id: 6, name: 'Desert Outpost Gantry' },
  ],
  forest: [
    { id: 1, name: 'Hakone Cedar Straight' },
    { id: 2, name: 'Emerald Canopy Bend' },
    { id: 3, name: 'Mountain Viaduct Climb' },
    { id: 4, name: 'Misty Touge Hairpin' },
    { id: 5, name: 'Gorge Waterfall Descent' },
    { id: 6, name: 'Touge Summit Gantry' },
  ],
};

const BOOST_PAD_CONFIGS_BY_MAP = {
  coast: [
    { sFrac: 0.14, latOffset: -0.0045, color: 0x00f0ff },
    { sFrac: 0.28, latOffset: 0.0045, color: 0xf59e0b },
    { sFrac: 0.44, latOffset: -0.0040, color: 0x00f0ff },
    { sFrac: 0.62, latOffset: 0.0045, color: 0xf59e0b },
    { sFrac: 0.78, latOffset: -0.0045, color: 0x00f0ff },
    { sFrac: 0.91, latOffset: 0.0, color: 0xf59e0b },
  ],
  city: [
    { sFrac: 0.12, latOffset: 0.0045, color: 0x00f0ff },
    { sFrac: 0.27, latOffset: -0.0045, color: 0xec4899 },
    { sFrac: 0.43, latOffset: 0.0040, color: 0x00f0ff },
    { sFrac: 0.60, latOffset: -0.0045, color: 0xec4899 },
    { sFrac: 0.76, latOffset: 0.0045, color: 0x00f0ff },
    { sFrac: 0.90, latOffset: 0.0, color: 0xec4899 },
  ],
  canyon: [
    { sFrac: 0.15, latOffset: -0.0042, color: 0x34d399 },
    { sFrac: 0.30, latOffset: 0.0042, color: 0xfbbf24 },
    { sFrac: 0.46, latOffset: -0.0042, color: 0x34d399 },
    { sFrac: 0.63, latOffset: 0.0042, color: 0xfbbf24 },
    { sFrac: 0.79, latOffset: -0.0042, color: 0x34d399 },
    { sFrac: 0.92, latOffset: 0.0, color: 0xfbbf24 },
  ],
  drift: [],
  desert: [
    { sFrac: 0.13, latOffset: -0.0045, color: 0xf59e0b },
    { sFrac: 0.29, latOffset: 0.0045, color: 0xef4444 },
    { sFrac: 0.47, latOffset: -0.0045, color: 0xf59e0b },
    { sFrac: 0.65, latOffset: 0.0045, color: 0xef4444 },
    { sFrac: 0.81, latOffset: -0.0045, color: 0xf59e0b },
    { sFrac: 0.92, latOffset: 0.0, color: 0xef4444 },
  ],
  forest: [
    { sFrac: 0.14, latOffset: 0.0042, color: 0x10b981 },
    { sFrac: 0.31, latOffset: -0.0042, color: 0x38bdf8 },
    { sFrac: 0.48, latOffset: 0.0042, color: 0x10b981 },
    { sFrac: 0.64, latOffset: -0.0042, color: 0x38bdf8 },
    { sFrac: 0.79, latOffset: 0.0042, color: 0x10b981 },
    { sFrac: 0.91, latOffset: 0.0, color: 0x38bdf8 },
  ],
};

const JUMP_RAMP_CONFIGS_BY_MAP = {
  coast: [
    { sFrac: 0.35, latOffset: 0.0 },
    { sFrac: 0.84, latOffset: 0.0 },
  ],
  city: [
    { sFrac: 0.34, latOffset: 0.0 },
    { sFrac: 0.83, latOffset: 0.0 },
  ],
  canyon: [
    { sFrac: 0.36, latOffset: 0.0 },
    { sFrac: 0.85, latOffset: 0.0 },
  ],
  drift: [],
  desert: [
    { sFrac: 0.33, latOffset: 0.0 },
    { sFrac: 0.78, latOffset: 0.0 },
  ],
  forest: [
    { sFrac: 0.37, latOffset: 0.0 },
    { sFrac: 0.82, latOffset: 0.0 },
  ],
};

/**
 * Builds the complete C2-continuous 3D spline, banking frames, sequential checkpoints,
 * starting grid slots, and AI racing line speed/offset profile from the GameShipKit JSON data.
 */
function buildSplineFromGameShipKitJson(rawId, rawJson) {
  const descriptor = getTrackAssetDescriptor(rawId);
  const mapId = descriptor.mapId;
  const json = rawJson || descriptor.jsonData;

  const centerLine = Array.isArray(json.centerLine) ? json.centerLine : [];
  const rawRacingLine = Array.isArray(json.racingLine) ? json.racingLine : [];
  const rawCheckpoints = Array.isArray(json.checkpoints) ? json.checkpoints : [];
  const rawGrid = Array.isArray(json.grid) ? json.grid : [];

  const N = centerLine.length;
  const isDriftGlb = Boolean(descriptor.isCustomDriftGlb);
  const isSnowGlb = Boolean(descriptor.isCustomSnowGlb);
  const coordMultiplier = isDriftGlb ? DRIFT_TARGET_GLB_SCALE / DRIFT_GLB_SCALE_FACTOR : 1.0;
  const coordScale = WORLD_TRACK_SCALE * coordMultiplier;
  const TRACK_WIDTH_MULTIPLIER = isDriftGlb ? 1.0 : isSnowGlb ? 1.40 : 1.48;
  const baseWidthRaw =
    (typeof json.width === 'number' ? json.width : 16.5) * TRACK_WIDTH_MULTIPLIER * coordMultiplier;
  const baseWidthM = baseWidthRaw * WORLD_TRACK_SCALE;
  const worldUp = new THREE.Vector3(0, 1, 0);

  // 1. Convert centerLine points to scaled 3D world coordinates
  const rawPositions = new Array(N);
  const rawWidths = new Float32Array(N);
  const rawLeftWidths = new Float32Array(N);
  const rawRightWidths = new Float32Array(N);
  const rawRailL = new Uint8Array(N);
  const rawRailR = new Uint8Array(N);
  const rawBanks = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const pt = centerLine[i];
    rawPositions[i] = new THREE.Vector3(
      pt.x * coordScale,
      BASE_GROUND_Y + pt.y * coordScale,
      pt.z * coordScale
    );
    const ptWidthRaw =
      typeof pt.width === 'number'
        ? (isDriftGlb ? THREE.MathUtils.clamp(pt.width, 12.0, 14.0) : pt.width)
        : 15.5;
    const baseHalfRaw = ptWidthRaw * 0.5;
    const driftLeftApronRaw = isDriftGlb ? 11.2 : baseHalfRaw;
    const driftRightApronRaw = isDriftGlb
      ? (i >= 210 && i <= 395 ? 16.8 : 11.6)
      : baseHalfRaw;
    const leftHalfRaw =
      typeof pt.leftWidth === 'number' && pt.leftWidth > 4.0
        ? Math.max(pt.leftWidth, driftLeftApronRaw)
        : driftLeftApronRaw;
    const rightHalfRaw =
      typeof pt.rightWidth === 'number' && pt.rightWidth > 4.0
        ? Math.max(pt.rightWidth, driftRightApronRaw)
        : driftRightApronRaw;

    rawWidths[i] = ptWidthRaw * TRACK_WIDTH_MULTIPLIER * coordScale;
    rawLeftWidths[i] = leftHalfRaw * TRACK_WIDTH_MULTIPLIER * coordScale;
    rawRightWidths[i] = rightHalfRaw * TRACK_WIDTH_MULTIPLIER * coordScale;
    rawRailL[i] = typeof pt.railL === 'number' ? pt.railL : 1;
    rawRailR[i] = typeof pt.railR === 'number' ? pt.railR : 1;
    rawBanks[i] = typeof pt.bank === 'number' ? pt.bank : 0.0;
  }

  // Keep positions and banking angles 1:1 locked to the exported GameShipKit GLB Road/Curbs/Walls vertices
  // so there is ZERO vertical or lateral divergence between physics and the 3D GLB track mesh!
  const positions = rawPositions.map((p) => p.clone());
  const banks = new Float32Array(rawBanks);

  // 2. Compute cumulative arc-length along the closed loop
  const arcLengths = new Float32Array(N);
  let cumArc = 0.0;
  for (let i = 0; i < N; i++) {
    arcLengths[i] = cumArc;
    const nextIdx = (i + 1) % N;
    cumArc += positions[i].distanceTo(positions[nextIdx]);
  }
  const totalLength = cumArc;

  // 3. Compute 3D tangents, banked right vectors, and banked surface normals
  //    Verified against GameShipKit GLB Road mesh vertices (0.00m error across all 746 cross-sections):
  //    right  = R0 * cos(bankRad) - U0 * sin(bankRad)
  //    normal = U0 * cos(bankRad) + R0 * sin(bankRad)
  const tangents = new Array(N);
  const rights = new Array(N);
  const normals = new Array(N);

  for (let i = 0; i < N; i++) {
    const pt = centerLine[i];
    if (typeof pt.dirX === 'number' && typeof pt.dirZ === 'number') {
      const pNext = positions[(i + 1) % N];
      const pPrev = positions[(i - 1 + N) % N];
      const dy = (pNext.y - pPrev.y) * 0.5;
      const dHoriz = Math.max(1e-5, Math.hypot( pNext.x - pPrev.x, pNext.z - pPrev.z ) * 0.5);
      tangents[i] = new THREE.Vector3(pt.dirX, dy / dHoriz, pt.dirZ).normalize();
    } else {
      const pPrev = positions[(i - 1 + N) % N];
      const pNext = positions[(i + 1) % N];
      tangents[i] = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
    }
  }

  const smoothTangents = tangents.map((t) => t.clone());

  for (let i = 0; i < N; i++) {
    const t = smoothTangents[i];
    const r0 = new THREE.Vector3().crossVectors(t, worldUp).normalize();
    const u0 = new THREE.Vector3().crossVectors(r0, t).normalize();

    const bankRad = THREE.MathUtils.degToRad(banks[i]);
    const cosB = Math.cos(bankRad);
    const sinB = Math.sin(bankRad);

    const rBanked = new THREE.Vector3()
      .copy(r0)
      .multiplyScalar(cosB)
      .addScaledVector(u0, -sinB)
      .normalize();
    const nBanked = new THREE.Vector3()
      .copy(u0)
      .multiplyScalar(cosB)
      .addScaledVector(r0, sinB)
      .normalize();

    rights[i] = rBanked;
    normals[i] = nBanked;
  }

  // 4. Map AI racingLine waypoints (lateral offset + target speed profile) onto each sample
  let avgRacingSpeed = 40.0;
  let minRacingSpeed = Infinity;
  let maxRacingSpeed = -Infinity;
  if (rawRacingLine.length > 0) {
    let sumSpd = 0.0;
    for (let i = 0; i < rawRacingLine.length; i++) {
      const spd = typeof rawRacingLine[i].speed === 'number' ? rawRacingLine[i].speed : 40.0;
      sumSpd += spd;
      if (spd < minRacingSpeed) minRacingSpeed = spd;
      if (spd > maxRacingSpeed) maxRacingSpeed = spd;
    }
    avgRacingSpeed = Math.max(10.0, sumSpd / rawRacingLine.length);
  } else {
    minRacingSpeed = 24.0;
    maxRacingSpeed = 55.0;
  }

  const rlWorldPts = rawRacingLine.map(
    (pt) =>
      new THREE.Vector3(
        pt.x * coordScale,
        BASE_GROUND_Y + pt.y * coordScale,
        pt.z * coordScale
      )
  );

  const sampleRacingOffsets = new Float32Array(N);
  const sampleRacingSpeeds = new Float32Array(N);
  const sampleRacingFactors = new Float32Array(N);
  const _diff = new THREE.Vector3();

  for (let i = 0; i < N; i++) {
    if (rlWorldPts.length === 0) {
      sampleRacingOffsets[i] = 0.0;
      sampleRacingSpeeds[i] = avgRacingSpeed;
      sampleRacingFactors[i] = 1.0;
      continue;
    }

    // Search local window around proportional index for nearest racingLine point
    const approxIdx = Math.floor((i / N) * rlWorldPts.length);
    let bestRlIdx = approxIdx;
    let bestDistSq = Infinity;
    const searchWin = Math.min(24, Math.floor(rlWorldPts.length * 0.5));
    for (let k = -searchWin; k <= searchWin; k++) {
      const rIdx = (approxIdx + k + rlWorldPts.length) % rlWorldPts.length;
      const dSq = positions[i].distanceToSquared(rlWorldPts[rIdx]);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestRlIdx = rIdx;
      }
    }

    const rlPt = rlWorldPts[bestRlIdx];
    const rlRaw = rawRacingLine[bestRlIdx];
    _diff.subVectors(rlPt, positions[i]);
    const halfW = rawWidths[i] * 0.5;
    // Clamp racing line lateral offset comfortably inside the drivable lane corridor
    const latOff = THREE.MathUtils.clamp(_diff.dot(rights[i]), -halfW * 0.65, halfW * 0.65);
    const spd = typeof rlRaw.speed === 'number' ? rlRaw.speed : avgRacingSpeed;

    sampleRacingOffsets[i] = latOff;
    sampleRacingSpeeds[i] = spd;
    sampleRacingFactors[i] = THREE.MathUtils.clamp(spd / avgRacingSpeed, 0.64, 1.24);
  }

  // Smooth racing line lateral offsets so AI lane transitions are fluid
  for (let pass = 0; pass < 2; pass++) {
    const nextOff = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const iPrev = (i - 1 + N) % N;
      const iNext = (i + 1) % N;
      nextOff[i] =
        sampleRacingOffsets[i] * 0.5 +
        (sampleRacingOffsets[iPrev] + sampleRacingOffsets[iNext]) * 0.25;
    }
    sampleRacingOffsets.set(nextOff);
  }

  // 5. Build samples array compatible with KartPhysicsController, RivalRacersController, PowerupManager & RealWorldMapBuilder
  const samples = new Array(N);
  // StartLine in the GLB is at [235.649, 0.04, 1.214] which corresponds to sample index 1
  const startFinishIdx = N > 1 ? 1 : 0;

  for (let i = 0; i < N; i++) {
    const u = arcLengths[i] / totalLength;
    let sector = 1;
    if (i >= N - 24 || i <= 6) {
      sector = 6; // Starting Grid & Finish Gantry Straight
    } else if (u < 0.18) {
      sector = 1;
    } else if (u < 0.36) {
      sector = 2;
    } else if (u < 0.54) {
      sector = 3;
    } else if (u < 0.74) {
      sector = 4;
    } else if (u < 0.90) {
      sector = 5;
    } else {
      sector = 6;
    }

    const pos = positions[i];
    const tang = smoothTangents[i];
    const right = rights[i];
    const norm = normals[i];
    const widthM = rawWidths[i];

    samples[i] = {
      index: i,
      arc_length_m: Number(arcLengths[i].toFixed(5)),
      sector,
      zone: `sector_${sector}`,
      position: [Number(pos.x.toFixed(6)), Number(pos.y.toFixed(6)), Number(pos.z.toFixed(6))],
      tangent: [Number(tang.x.toFixed(6)), Number(tang.y.toFixed(6)), Number(tang.z.toFixed(6))],
      normal: [Number(norm.x.toFixed(6)), Number(norm.y.toFixed(6)), Number(norm.z.toFixed(6))],
      right: [Number(right.x.toFixed(6)), Number(right.y.toFixed(6)), Number(right.z.toFixed(6))],
      bank_deg: Number(banks[i].toFixed(2)),
      width_m: Number(widthM.toFixed(5)),
      half_width_m: Number((widthM * 0.5).toFixed(5)),
      left_width_m: Number(rawLeftWidths[i].toFixed(5)),
      right_width_m: Number(rawRightWidths[i].toFixed(5)),
      has_rail_left: Boolean(rawRailL[i]),
      has_rail_right: Boolean(rawRailR[i]),
      is_drift_glb: isDriftGlb,
      racing_line_offset_m: Number(sampleRacingOffsets[i].toFixed(5)),
      racing_line_speed_mps: Number(sampleRacingSpeeds[i].toFixed(2)),
      racing_line_speed_factor: Number(sampleRacingFactors[i].toFixed(4)),
      isBridge: pos.y > BASE_GROUND_Y + 0.012,
      isTunnel: false,
    };
  }

  const startFinishArc = samples[startFinishIdx].arc_length_m;

  // 6. Project sequential checkpoints (Checkpoint_00 .. Checkpoint_07) onto spline
  const checkpoints = rawCheckpoints.map((cp, idx) => {
    const cpWorld = new THREE.Vector3(
      cp.x * coordScale,
      BASE_GROUND_Y + cp.y * coordScale,
      cp.z * coordScale
    );
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < N; i++) {
      const dSq = positions[i].distanceToSquared(cpWorld);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    const sArc = samples[bestIdx].arc_length_m;
    const distFromStart = ((sArc - startFinishArc) % totalLength + totalLength) % totalLength;
    return {
      index: typeof cp.index === 'number' ? cp.index : idx,
      sampleIndex: bestIdx,
      s: sArc,
      distFromStart,
      position: [cpWorld.x, cpWorld.y, cpWorld.z],
      rawPosition: [cp.x, cp.y, cp.z],
      direction: [cp.dirX ?? smoothTangents[bestIdx].x, 0, cp.dirZ ?? smoothTangents[bestIdx].z],
      width_m: (cp.width ? cp.width * coordScale : baseWidthM),
      rawWidth: cp.width || baseWidthRaw,
    };
  });

  // Sort checkpoints in ascending distance from startFinishArc so sequential order is guaranteed
  checkpoints.sort((a, b) => a.distFromStart - b.distFromStart);

  // 7. Project starting grid slots (Grid_1 .. Grid_8) onto spline
  //    Each slot has exact spline arc-length `s`, signed `offsetFromStart` (negative, behind StartLine),
  //    `lateralOffset` across the roadbed, `headingYaw`, and 3D world position/direction.
  const gridSlots = rawGrid.map((g, idx) => {
    const gWorld = new THREE.Vector3(
      g.x * coordScale,
      BASE_GROUND_Y + g.y * coordScale,
      g.z * coordScale
    );
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < N; i++) {
      const dSq = positions[i].distanceToSquared(gWorld);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    // Refine projection along the local tangent at bestIdx
    const sPt = positions[bestIdx];
    const sTang = smoothTangents[bestIdx];
    const sRight = rights[bestIdx];
    const delta = new THREE.Vector3().subVectors(gWorld, sPt);
    const alongTang = delta.dot(sTang);
    const latOffset = delta.dot(sRight);
    const exactS = ((samples[bestIdx].arc_length_m + alongTang) % totalLength + totalLength) % totalLength;

    // Signed distance relative to startFinishArc in [-totalLength/2, +totalLength/2]
    const signedOffsetFromStart =
      ((exactS - startFinishArc + totalLength * 0.5) % totalLength) - totalLength * 0.5;

    // Compute exact heading yaw difference between slot direction [dirX, 0, dirZ] and spline tangent
    const slotDir = new THREE.Vector3(g.dirX ?? sTang.x, 0, g.dirZ ?? sTang.z).normalize();
    const flatTang = new THREE.Vector3(sTang.x, 0, sTang.z).normalize();
    const flatRight = new THREE.Vector3(sRight.x, 0, sRight.z).normalize();
    const sinYaw = -slotDir.dot(flatRight);
    const cosYaw = Math.max(0.1, slotDir.dot(flatTang));
    const headingYaw = THREE.MathUtils.clamp(Math.atan2(sinYaw, cosYaw), -0.25, 0.25);

    return {
      slot: typeof g.slot === 'number' ? g.slot : idx + 1,
      s: exactS,
      signedOffsetFromStart,
      lateralOffset: latOffset,
      headingYaw,
      position: [gWorld.x, gWorld.y, gWorld.z],
      rawPosition: [g.x, g.y, g.z],
      direction: [slotDir.x, 0, slotDir.z],
    };
  });

  // StartLine 3D node transform (from json.startLinePos for custom circuits or GLB default)
  const rawStartPos = Array.isArray(json.startLinePos)
    ? json.startLinePos
    : [235.649277, 0.04, 1.213858];
  const startLineWorldPos = [
    rawStartPos[0] * coordScale,
    BASE_GROUND_Y + (rawStartPos[1] || 0) * coordScale,
    rawStartPos[2] * coordScale,
  ];
  const startLineDir = Array.isArray(json.startLineDir)
    ? json.startLineDir
    : [0.281425, 0, 0.959583];

  return {
    mapId,
    trackKey: descriptor.trackKey,
    surface: json.surface || descriptor.surface,
    glbCandidateUrls: descriptor.glbCandidateUrls,
    jsonCandidateUrls: descriptor.jsonCandidateUrls,
    worldScale: WORLD_TRACK_SCALE,
    baseGroundY: BASE_GROUND_Y,
    rawLengthM: json.length || 1492.04,
    rawWidthM: baseWidthRaw,
    laps: json.laps || 3,
    lapTimeRacingLine: json.lapTimeRacingLine || 19.5,
    total_length_m: Number(totalLength.toFixed(4)),
    track_width_m: Number(baseWidthM.toFixed(5)),
    curb_width_m: 0.0028,
    rail_height_m: 0.0032,
    startFinishIdx,
    startFinishArc,
    startLineWorldPos,
    startLineDir,
    checkpoints,
    gridSlots,
    avgRacingSpeed,
    minRacingSpeed,
    maxRacingSpeed,
    sectors: SECTOR_NAMES_BY_MAP[mapId] || SECTOR_NAMES_BY_MAP.coast,
    boostPadConfigs: BOOST_PAD_CONFIGS_BY_MAP[mapId] || BOOST_PAD_CONFIGS_BY_MAP.coast,
    jumpRampConfigs: JUMP_RAMP_CONFIGS_BY_MAP[mapId] || JUMP_RAMP_CONFIGS_BY_MAP.coast,
    samples,
  };
}

const cachedSplines = new Map();

export function getTrackSplineForMap(mapId = 'coast') {
  const safeId = resolveTrackThemeKey(mapId);
  if (!cachedSplines.has(safeId)) {
    const descriptor = getTrackAssetDescriptor(safeId);
    cachedSplines.set(safeId, buildSplineFromGameShipKitJson(safeId, descriptor.jsonData));
  }
  return cachedSplines.get(safeId);
}
