import * as THREE from 'three';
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
export const WORLD_UNITS_PER_METER = 0.003388;
export const BASE_GROUND_Y = 0.035;

export const REMOVED_TRACK_IDS = new Set([
  'snow-glb',
  'sr-spring-dawn',
  'sr-spring-day',
  'sr-summer-dawn',
  'sr-autumn-dawn',
  'sr-autumn-sunset',
]);

export const STRAIGHT_HIGHWAY_TRACK_IDS = new Set([
  'hw-city',
  'hw-canyon',
  'hw-pine',
  'hw-snow',
  'hw-desert',
  'hw-coastal',
]);

export const TRACK_ID_TO_MAP_ID = {
  'sr-alpine-pass': 'alpine_pass',
  'drift-glb': 'drift',
  'sr-spring-sunset': 'coast',
  'sr-spring-night': 'city',
  'sr-summer-day': 'coast',
  'sr-summer-sunset': 'coast',
  'sr-summer-night': 'city',
  'sr-autumn-day': 'forest',
  'sr-autumn-night': 'city',
  'sr-winter-dawn': 'forest',
  'sr-winter-day': 'forest',
  'sr-winter-sunset': 'desert',
  'sr-winter-night': 'city',
  // Stage 2A: 6 Dedicated Straight 4-Lane Looping Highway Environments
  'hw-city': 'city',
  'hw-canyon': 'desert',
  'hw-pine': 'forest',
  'hw-snow': 'forest',
  'hw-desert': 'desert',
  'hw-coastal': 'coast',
};

export const DEFAULT_TRACK_ID_BY_MAP = {
  alpine_pass: 'sr-alpine-pass',
  drift: 'drift-glb',
  coast: 'sr-summer-day',
  city: 'sr-summer-night',
  forest: 'sr-autumn-day',
  desert: 'sr-winter-sunset',
  canyon: 'hw-canyon',
};

export function resolveTrackThemeKey(rawId = 'coast') {
  const s = String(rawId || 'coast').trim().toLowerCase();
  if (TRACK_ID_TO_MAP_ID[s]) return TRACK_ID_TO_MAP_ID[s];
  if (s === 'alpine_pass' || s.includes('alpine_pass') || s.includes('lake_pass')) return 'alpine_pass';
  if (s === 'drift' || s.includes('drift') || s.includes('autodrome')) return 'drift';
  if (s === 'desert' || s.includes('desert') || s.includes('mojave')) return 'desert';
  if (s === 'forest' || s.includes('forest') || s.includes('hakone') || s.includes('touge')) return 'forest';
  if (s.includes('neon') || s.includes('city') || s.includes('shibuya')) return 'city';
  if (s.includes('snow') || s.includes('canyon') || s.includes('alpine') || s.includes('glacier')) return 'forest';
  return 'coast';
}

export function resolveCircuitTrackId(rawMapId = 'coast', rawTrackId = null) {
  const cleanTrack = String(rawTrackId || '').trim().toLowerCase();
  if (cleanTrack && STRAIGHT_HIGHWAY_TRACK_IDS.has(cleanTrack)) {
    return cleanTrack;
  }
  if (cleanTrack === 'glb-drift-circuit') {
    return 'drift-glb';
  }
  if (cleanTrack === 'alpine_pass' || cleanTrack === 'sr-alpine-pass') {
    return 'sr-alpine-pass';
  }
  if (cleanTrack && TRACK_ID_TO_MAP_ID[cleanTrack] && !REMOVED_TRACK_IDS.has(cleanTrack)) {
    return cleanTrack;
  }
  const cleanMap = String(rawMapId || '').trim().toLowerCase();
  if (cleanMap && TRACK_ID_TO_MAP_ID[cleanMap] && !REMOVED_TRACK_IDS.has(cleanMap)) {
    return cleanMap;
  }
  const mapKey = resolveTrackThemeKey(rawMapId);
  return DEFAULT_TRACK_ID_BY_MAP[mapKey] || 'sr-summer-day';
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
    width = 18.0,
    laps = 3,
    lapTimeRacingLine = 19.5,
    controlPoints,
    sampleCount = 840,
    maxBankDeg = 7.2,
    circuitScale = 0.43,
    yScale = 0.72,
    xzSmoothPasses = 24,
    ySmoothPasses = 14,
    viaductSpan = null,
  } = cfg;

  const ctrlVecs = controlPoints.map(
    ([x, y, z]) => new THREE.Vector3(x * circuitScale, y * yScale, z * circuitScale)
  );
  const curve = new THREE.CatmullRomCurve3(ctrlVecs, true, 'centripetal', 0.5);
  const spaced = curve.getSpacedPoints(sampleCount);
  const N = sampleCount;

  // Extract positions and apply cyclic binomial smoothing on XZ curvature (eliminating tight 90-deg kinks
  // while preserving each track's distinct circuit silhouette) followed by smooth Y-elevation filtering
  // for silky-smooth hill crests and downhill dips.
  const pts = new Array(N);
  for (let i = 0; i < N; i++) {
    pts[i] = spaced[i].clone();
  }

  for (let pass = 0; pass < xzSmoothPasses; pass++) {
    const nextX = new Float32Array(N);
    const nextZ = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const pPrev = pts[(i - 2 + N) % N];
      const pCur = pts[i];
      const pNext = pts[(i + 2) % N];
      nextX[i] = pPrev.x * 0.25 + pCur.x * 0.5 + pNext.x * 0.25;
      nextZ[i] = pPrev.z * 0.25 + pCur.z * 0.5 + pNext.z * 0.25;
    }
    for (let i = 0; i < N; i++) {
      pts[i].x = nextX[i];
      pts[i].z = nextZ[i];
    }
  }

  for (let pass = 0; pass < ySmoothPasses; pass++) {
    const nextY = new Float32Array(N);
    const stride = pass < 8 ? 2 : 1;
    for (let i = 0; i < N; i++) {
      const yPrev = pts[(i - stride + N) % N].y;
      const yCur = pts[i].y;
      const yNext = pts[(i + stride) % N].y;
      nextY[i] = yPrev * 0.25 + yCur * 0.5 + yNext * 0.25;
    }
    for (let i = 0; i < N; i++) {
      pts[i].y = nextY[i];
    }
  }

  // Smoothly level ONLY the Starting Grid slot corridor (from ~55m behind index 1 to ~22m ahead of index 1)
  // so all 6 staggered grid slots sit flush on flat asphalt while Turn 1 can visibly curve, climb, or dip right ahead!
  const startBaseY = pts[0].y;
  for (let i = 0; i < N; i++) {
    const behindSteps = (1 - i + N) % N;
    const aheadSteps = (i - 1 + N) % N;
    if (behindSteps <= 26) {
      const fade = THREE.MathUtils.smoothstep(behindSteps, 14, 26);
      pts[i].y = THREE.MathUtils.lerp(startBaseY, pts[i].y, fade);
    } else if (aheadSteps <= 16) {
      const fade = THREE.MathUtils.smoothstep(aheadSteps, 6, 16);
      pts[i].y = THREE.MathUtils.lerp(startBaseY, pts[i].y, fade);
    }
  }

  // Drivable Elevated Highway Viaduct (+6m to +9m continuous elevated highway deck with smooth approach ramps)
  const viaductFactors = new Float32Array(N);
  if (viaductSpan && viaductSpan.endFrac > viaductSpan.startFrac) {
    const { startFrac, endFrac, rampFrac = 0.048, liftRawY = 12.2 } = viaductSpan;
    for (let i = 0; i < N; i++) {
      const u = i / N;
      if (u >= startFrac && u <= endFrac) {
        const upF = THREE.MathUtils.smoothstep(u, startFrac, startFrac + rampFrac);
        const downF = 1.0 - THREE.MathUtils.smoothstep(u, endFrac - rampFrac, endFrac);
        const f = Math.min(upF, downF);
        viaductFactors[i] = f;
        pts[i].y += liftRawY * f;
      }
    }
    // Gentle 3-pass Y polish so ramp transitions have C2 smoothness with zero suspension jolt
    for (let pass = 0; pass < 3; pass++) {
      const nextY = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        nextY[i] = pts[(i - 1 + N) % N].y * 0.25 + pts[i].y * 0.5 + pts[(i + 1) % N].y * 0.25;
      }
      for (let i = 0; i < N; i++) pts[i].y = nextY[i];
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

  // Smooth banking and flatten around Start/Finish grid slots (indices immediately behind/at index 1)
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
    const behindSteps = (1 - i + N) % N;
    const aheadSteps = (i - 1 + N) % N;
    if (behindSteps <= 24) {
      const fade = THREE.MathUtils.smoothstep(behindSteps, 12, 24);
      banks[i] *= fade;
    } else if (aheadSteps <= 14) {
      const fade = THREE.MathUtils.smoothstep(aheadSteps, 5, 14);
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
      viaductFactor: Number(viaductFactors[i].toFixed(4)),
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
  const latSlot = Math.min(4.8, width * 0.24);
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
    viaductSpan,
  };
}

// 11 completely distinct 18.0m wide procedural circuit topologies:
// - Every track starts at a unique world position (x, y, z) and compass heading (0..335 deg)
// - Alternates Clockwise (CW) and Counter-Clockwise (CCW) circuit flow
// - Every track includes 2–3 long, exhilarating high-speed straightaways (450m–650m each)
//   so players can unleash full nitro boost and reach top speed before braking into sweeping corners!
const SWEEPING_CIRCUIT_CONFIGS = {
  // 02. Spring Sunset (Coast) — Amalfi Cliffside Grand Prix (CCW, Starts SW heading NE, 3 Long Coastal Boost Straights)
  'sr-spring-sunset': {
    surface: 'asphalt',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 19.5,
    maxBankDeg: 7.2,
    xzSmoothPasses: 8,
    yScale: 0.74,
    controlPoints: [
      [-580, 16, -480], // Start Line (SW Overlook, heading NE +45 deg)
      [-320, 16, -220], // Launch Straight Mid (collinear NE boost runway!)
      [-60, 18, 40],    // Launch Straight End (~520m full-throttle NE straight!)
      [-180, 32, 340],  // Turn 1-2: Sweeping Left uphill bay curve
      [-560, 48, 520],  // NW High Cliff Overlook
      [-220, 44, 660],  // North Headland Apex
      [220, 38, 660],   // North Cliff Straight Mid (collinear Eastward boost runway)
      [640, 34, 660],   // North Cliff Straight End (~580m high-speed coastal straight!)
      [760, 46, 360],   // Far NE Panorama Turn
      [560, 36, 40],    // East Ridge Sweeper
      [680, 22, -320],  // SE Marina Hairpin Entry
      [480, 14, -620],  // South Bay Exit
      [40, 16, -620],   // South Coastal Straight Mid (collinear Westward boost runway)
      [-420, 16, -620], // South Coastal Straight End (~600m full-boost shoreline straight!)
      [-680, 16, -580], // SW Corner Entry onto Start Straight
    ],
  },

  // 03. Spring Night (City) — Shibuya Cyber Wangan Triangle & Chicane (CW, Starts NW heading East, 3 Long Wangan Boost Straights)
  'sr-spring-night': {
    surface: 'neon',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 19.0,
    maxBankDeg: 6.8,
    xzSmoothPasses: 8,
    yScale: 0.68,
    controlPoints: [
      [-560, 12, 580],  // Start Line (NW Metro Plaza, heading East +X, Clockwise!)
      [-120, 12, 580],  // North Wangan Straight Mid (collinear Eastward boost runway!)
      [340, 16, 580],   // North Wangan Straight End (~620m full-nitro straight!)
      [680, 32, 480],   // Turn 1: Fast Right-hand Neon Tower bend
      [720, 26, 120],   // East Boulevard Sweeper
      [460, 18, -120],  // Central Metro Chicane Left-Right
      [680, 24, -380],  // SE Harbor Loop Entry
      [540, 36, -660],  // SE Hairpin Apex
      [120, 24, -520],  // South Diagonal Straight Start
      [-260, 16, -380], // South Diagonal Straight Mid (collinear WNW boost runway!)
      [-640, 18, -240], // South Diagonal Straight End (~560m high-speed straight!)
      [-760, 28, 40],   // West Expressway Turn
      [-720, 22, 340],  // West Northbound Straight (~360m boost chute)
      [-680, 12, 580],  // NW Corner onto Start Straight
    ],
  },

  // 04. Summer Day (Coast / Expressway) — Arrowhead Super-Speedway + Drivable Viaduct (CW, Starts NE heading SW, 3 Massive Highway Straights)
  'sr-summer-day': {
    surface: 'asphalt',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 18.5,
    maxBankDeg: 7.4,
    xzSmoothPasses: 8,
    yScale: 0.72,
    viaductSpan: { startFrac: 0.42, endFrac: 0.63, rampFrac: 0.048, liftRawY: 12.4 },
    controlPoints: [
      [580, 10, 540],   // Start Line (NE Expressway Terminal, heading SW, Clockwise!)
      [300, 10, 260],   // Launch Straight Mid (collinear SW expressway runway!)
      [20, 14, -20],    // Launch Straight End (~550m diagonal nitro straight!)
      [-340, 34, 180],  // Turn 1: Sweeping Right-hand infield climb
      [-680, 48, 360],  // NW High Bowl Crest
      [-740, 32, 40],   // West Coastal Straight Start
      [-680, 18, -280], // West Coastal Straight End (~420m downhill straight)
      [-420, 12, -620], // Elevated Viaduct Span Start (SW Bay)
      [60, 14, -640],   // Elevated Viaduct Span Center (collinear Eastward viaduct boost straight!)
      [540, 18, -660],  // Elevated Viaduct Span Exit (~660m dead-straight elevated viaduct!)
      [760, 28, -440],  // Sharp SE Arrowhead Hairpin
      [740, 34, -40],   // East Return Straight Mid (collinear Northbound boost runway!)
      [720, 24, 380],   // East Return Straight End (~580m northbound straight!)
      [680, 10, 640],   // NE Turn onto Start Straight
    ],
  },

  // 05. Summer Sunset (Coast) — Golden Headland Fast Boomerang (CCW, Starts North Crest heading West, 3 Long Sunset Straights)
  'sr-summer-sunset': {
    surface: 'asphalt',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 20.0,
    maxBankDeg: 7.5,
    xzSmoothPasses: 8,
    yScale: 0.76,
    controlPoints: [
      [260, 46, 660],   // Start Line (High North Clifftop Crest, heading West -X!)
      [-140, 46, 660],  // Clifftop Launch Straight Mid (collinear Westward boost runway!)
      [-540, 42, 660],  // Clifftop Launch Straight End (~560m high-cliff nitro straight!)
      [-760, 24, 440],  // Turn 1: Downhill Left-hand plunge toward bay
      [-720, 14, 120],  // West Promenade Sweeper
      [-360, 20, -20],  // Central Boomerang Infield Cut
      [-660, 12, -320], // SW Peninsula Turn
      [-580, 10, -640], // Far SW Lighthouse Hairpin
      [-120, 18, -640], // South Coastal Straight Mid (collinear Eastward boost runway!)
      [360, 28, -640],  // South Coastal Straight End (~640m shoreline nitro straight!)
      [680, 48, -460],  // SE Cliff Ascent Hairpin
      [640, 44, -80],   // East Ridge Straight Mid (collinear Northbound boost runway!)
      [600, 46, 320],   // East Ridge Straight End (~540m clifftop straight!)
      [520, 46, 660],   // NE Corner onto Start Straight
    ],
  },

  // 06. Summer Night (City) — Midnight Highway Loop & Stadium Bowl (CCW, Starts SE Pier heading NW, 3 Long Midnight Boost Runs)
  'sr-summer-night': {
    surface: 'neon',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 18.4,
    maxBankDeg: 7.0,
    xzSmoothPasses: 8,
    yScale: 0.66,
    controlPoints: [
      [520, 10, -520],  // Start Line (SE Harbor Pier, heading NW -X/+Z!)
      [620, 14, -140],  // Turn 1: Fast Right-hand transition onto East Expressway
      [680, 26, 220],   // East Expressway Straight Mid (collinear Northbound boost runway!)
      [720, 38, 580],   // East Expressway Straight End (~540m full-throttle neon straight!)
      [420, 48, 740],   // NE Carousel Bend
      [40, 36, 560],    // North Diagonal Straight Start
      [-320, 24, 380],  // North Diagonal Straight Mid (collinear WSW boost runway!)
      [-680, 26, 200],  // North Diagonal Straight End (~560m cross-city boost straight!)
      [-760, 36, -160], // West Stadium Bowl Sweeper
      [-620, 24, -560], // SW Industrial Hairpin
      [-220, 14, -640], // South Harbor Straight Mid (collinear Eastward boost runway!)
      [220, 12, -640],  // South Harbor Straight End (~580m dockside nitro straight!)
      [620, 10, -620],  // SE Pier alignment behind Start Grid
    ],
  },

  // 07. Autumn Day (Forest) — Hakone Fast Valley & Mountain Ridge Pass (CW, Starts South Valley heading East, 3 Long Forest Straights)
  'sr-autumn-day': {
    surface: 'asphalt',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 20.5,
    maxBankDeg: 7.8,
    xzSmoothPasses: 8,
    yScale: 0.72,
    controlPoints: [
      [-320, 12, -660], // Start Line (South Valley Cedar Gate, heading East +X, Clockwise!)
      [80, 12, -660],   // Valley Launch Straight Mid (collinear Eastward boost runway!)
      [480, 16, -660],  // Valley Launch Straight End (~560m cedar-lined nitro straight!)
      [720, 34, -440],  // Turn 1: Uphill Left-hand mountain bend
      [480, 48, -160],  // East Touge Switchback Left-Right
      [720, 62, 160],   // East Cliff Ledge Climb
      [620, 70, 560],   // NE Summit Hairpin
      [220, 64, 660],   // High Ridge Straight Start
      [-220, 56, 660],  // High Ridge Straight Mid (collinear Westward summit boost runway!)
      [-620, 48, 660],  // High Ridge Straight End (~580m panoramic ridge straight!)
      [-760, 34, 340],  // West Mountain Hairpin
      [-700, 22, -60],  // West Descent Straight Mid (collinear Southbound boost runway!)
      [-640, 14, -460], // West Descent Straight End (~550m fast downhill straight!)
      [-520, 12, -660], // SW Valley Entry onto Start Straight
    ],
  },

  // 08. Autumn Night (City / Expressway) — Industrial Port Bay Loop + Elevated Viaduct (CCW, Starts West Port heading South, 3 Long Port Straights)
  'sr-autumn-night': {
    surface: 'neon',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 19.4,
    maxBankDeg: 7.0,
    xzSmoothPasses: 8,
    yScale: 0.68,
    viaductSpan: { startFrac: 0.42, endFrac: 0.63, rampFrac: 0.048, liftRawY: 12.2 },
    controlPoints: [
      [-700, 10, 280],  // Start Line (West Port Container Terminal, heading South -Z!)
      [-700, 10, -80],  // West Port Launch Straight Mid (collinear Southbound boost runway!)
      [-700, 14, -440], // West Port Launch Straight End (~520m container-dock nitro straight!)
      [-460, 28, -680], // SW Dockside Sweeper
      [-60, 18, -620],  // South Harbor Straight Mid
      [360, 14, -640],  // South Harbor Straight End (~560m fast harbor run!)
      [680, 22, -460],  // Viaduct Approach Ramp (SE Harbor)
      [720, 26, -40],   // Elevated Viaduct Span Mid (collinear Northbound viaduct boost straight!)
      [720, 34, 420],   // Elevated Viaduct Span Exit (~620m straight elevated highway viaduct!)
      [440, 44, 680],   // NE Overlook Turn
      [40, 34, 520],    // North Infield Fast Chicane
      [-360, 38, 680],  // NW Container Yard Corner
      [-700, 10, 520],  // Straight alignment behind Start Grid
    ],
  },

  // 09. Winter Dawn (Forest / Snow) — Alpine Glacier High-Speed Triangle Pass (CW, Starts East Summit heading NW, 3 Long Glacier Straights)
  'sr-winter-dawn': {
    surface: 'asphalt',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 20.2,
    maxBankDeg: 7.6,
    xzSmoothPasses: 8,
    yScale: 0.68,
    controlPoints: [
      [620, 56, 220],   // Start Line (High Eastern Glacier Summit, heading NW, Clockwise!)
      [340, 56, 440],   // Summit Launch Straight Mid (collinear NW boost runway!)
      [40, 58, 660],    // Summit Launch Straight End (~520m high-altitude nitro straight!)
      [-380, 66, 720],  // North Glacier Peak Turn
      [-680, 48, 460],  // NW Ice Ridge Entry
      [-700, 32, 60],   // West Glacier Straight Mid (collinear Southbound boost runway!)
      [-720, 16, -360], // West Glacier Straight End (~580m downhill glacier chute!)
      [-560, 12, -660], // SW Valley Floor Hairpin
      [-140, 20, -560], // South Basin S-Curve
      [260, 16, -660],  // SE Gorge Corner
      [640, 28, -460],  // East Climb Straight Start
      [680, 42, -120],  // East Climb Straight Mid (collinear Northbound boost runway!)
      [720, 56, 120],   // Straight alignment behind Start Grid
    ],
  },

  // 10. Winter Day (Forest / Snow) — Glacier Valley Grand Loop (CCW, Starts Central Basin heading NE, 3 Long Snowfield Straights)
  'sr-winter-day': {
    surface: 'asphalt',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 20.4,
    maxBankDeg: 7.6,
    xzSmoothPasses: 8,
    yScale: 0.66,
    controlPoints: [
      [-280, 14, -280], // Start Line (Infield Glacier Basin, heading NE +X/+Z!)
      [20, 14, 20],     // Basin Launch Straight Mid (collinear NE boost runway!)
      [340, 22, 340],   // Basin Launch Straight End (~600m diagonal snowfield nitro straight!)
      [660, 46, 580],   // NE High Ridge Hairpin
      [260, 64, 720],   // North Crown Straight Start
      [-200, 60, 720],  // North Crown Straight Mid (collinear Westward boost runway!)
      [-620, 48, 700],  // North Crown Straight End (~610m high-ridge straight!)
      [-760, 28, 340],  // NW Snowfield Sweeper
      [-720, 16, -120], // West Ice Chute Straight
      [-640, 12, -560], // SW Pine Gorge Turn
      [-240, 14, -680], // South Valley Straight Mid
      [220, 20, -660],  // South Valley Straight End (~580m frozen-lake straight!)
      [440, 22, -440],  // SE Outer Loop Turn
      [-420, 14, -420], // Straight alignment behind Start Grid
    ],
  },

  // 11. Winter Sunset (Desert) — Red Canyon Mesa Speedway & Gorge (CW, Starts NW Mesa heading South, 3 Long Desert Boost Straights)
  'sr-winter-sunset': {
    surface: 'canyon',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 19.6,
    maxBankDeg: 7.4,
    xzSmoothPasses: 8,
    yScale: 0.72,
    controlPoints: [
      [-660, 42, 480],  // Start Line (NW Sandstone Mesa Overlook, heading South -Z, Clockwise!)
      [-660, 40, 120],  // Mesa Launch Straight Mid (collinear Southbound boost runway!)
      [-660, 26, -260], // Mesa Launch Straight End (~520m red-rock nitro straight!)
      [-540, 16, -640], // SW Red Rock Hairpin
      [-140, 24, -620], // South Canyon Straight Mid (collinear Eastward boost runway!)
      [300, 22, -620],  // South Canyon Straight End (~580m canyon-floor boost straight!)
      [680, 20, -480],  // Far SE Sandstone Corner
      [720, 36, -60],   // East Canyon Wall Straight Mid (collinear Northbound boost runway!)
      [700, 54, 380],   // East Canyon Wall Straight End (~600m mesa ascent straight!)
      [480, 60, 680],   // NE High Mesa Summit Bend
      [80, 44, 520],    // North Rim Fast S-Bend
      [-300, 52, 680],  // North Rim West Crest
      [-660, 42, 660],  // Straight alignment behind Start Grid
    ],
  },

  // 12. Winter Night (City / Expressway) — Cyber Pentagon Expressway + Viaduct (CW, Starts SW heading North, 3 Long Cyber Straights)
  'sr-winter-night': {
    surface: 'neon',
    width: 18.0,
    laps: 3,
    lapTimeRacingLine: 18.8,
    maxBankDeg: 7.0,
    xzSmoothPasses: 8,
    yScale: 0.70,
    viaductSpan: { startFrac: 0.42, endFrac: 0.63, rampFrac: 0.048, liftRawY: 12.4 },
    controlPoints: [
      [-660, 10, -420], // Start Line (SW Cyber Boulevard, heading North +Z, Clockwise!)
      [-660, 14, -40],  // West Boulevard Launch Straight Mid (collinear Northbound boost runway!)
      [-660, 28, 360],  // West Boulevard Launch Straight End (~550m full-nitro boulevard!)
      [-440, 44, 680],  // NW Skyline Sweeper
      [-20, 46, 680],   // North Penthouse Straight Mid
      [380, 48, 680],   // North Penthouse Straight End (~560m skyline boost run into viaduct!)
      [700, 36, 460],   // Elevated Viaduct Span NE
      [720, 24, 20],    // Elevated Viaduct Span East Mid (collinear Southbound viaduct boost straight!)
      [680, 16, -440],  // Viaduct Exit SE (~620m elevated expressway run!)
      [340, 22, -680],  // South Pentagon Corner
      [-60, 16, -540],  // South-Central Fast Chicane
      [-420, 12, -680], // SW Approach Turn
      [-660, 10, -600], // Straight alignment behind Start Grid
    ],
  },
};

const generatedCircuitJsonCache = new Map();

function getSweepingCircuitJson(mapId, trackId = null) {
  const resolvedTrackId = resolveCircuitTrackId(mapId, trackId);
  const key = SWEEPING_CIRCUIT_CONFIGS[resolvedTrackId] ? resolvedTrackId : 'sr-summer-day';
  if (!generatedCircuitJsonCache.has(key)) {
    generatedCircuitJsonCache.set(key, buildSweepingElevationCircuitJson(SWEEPING_CIRCUIT_CONFIGS[key]));
  }
  return generatedCircuitJsonCache.get(key);
}

// Active JSON spline references are kept imported from customTrackSplines.js

export function getTrackAssetDescriptor(rawId = 'coast', rawTrackId = null) {
  const trackId = resolveCircuitTrackId(rawId, rawTrackId);
  const mapId = resolveTrackThemeKey(trackId || rawId);
  const sweepingJson = getSweepingCircuitJson(mapId, trackId);

  if (mapId === 'alpine_pass' || trackId === 'sr-alpine-pass') {
    return {
      mapId: 'alpine_pass',
      trackId: 'sr-alpine-pass',
      trackKey: 'alpine_lake_pass',
      surface: 'asphalt',
      jsonData: null,
      isAlpinePass: true,
      useProcedural3DTrackMesh: false,
      glbCandidateUrls: [],
      jsonCandidateUrls: [],
    };
  }
  if (mapId === 'drift' || trackId === 'drift-glb') {
    return {
      mapId: 'drift',
      trackId: 'drift-glb',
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
      trackId,
      trackKey: `track_desert_${trackId}`,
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
      trackId,
      trackKey: `track_forest_${trackId}`,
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
      trackId,
      trackKey: `track_neon_${trackId}`,
      surface: 'neon',
      jsonData: sweepingJson,
      useProcedural3DTrackMesh: true,
      glbCandidateUrls: ['/track_neon.glb'],
      jsonCandidateUrls: [],
    };
  }
  return {
    mapId: 'coast',
    trackId,
    trackKey: `track_asphalt_${trackId}`,
    surface: 'asphalt',
    jsonData: sweepingJson,
    useProcedural3DTrackMesh: true,
    glbCandidateUrls: ['/track_asphalt.glb'],
    jsonCandidateUrls: [],
  };
}

const SECTOR_NAMES_BY_MAP = {
  alpine_pass: [
    { id: 1, name: 'Grandstand Pass Straight' },
    { id: 2, name: 'Pine Canopy Ascent' },
    { id: 3, name: 'North Cliff Tunnel Bore' },
    { id: 4, name: 'Emerald Shore S-Sweep' },
    { id: 5, name: 'Cable-Stayed Lake Bridge' },
    { id: 6, name: 'Alpine Return Gantry' },
  ],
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
  alpine_pass: [
    { sFrac: 0.08, latOffset: -0.0046, color: 0x38bdf8 },
    { sFrac: 0.30, latOffset: 0.0, color: 0xf59e0b },
    { sFrac: 0.54, latOffset: 0.0046, color: 0x38bdf8 },
    { sFrac: 0.78, latOffset: 0.0, color: 0x10b981 },
  ],
  coast: [
    { sFrac: 0.06, latOffset: -0.0052, color: 0x00f0ff },
    { sFrac: 0.25, latOffset: 0.0052, color: 0xf59e0b },
    { sFrac: 0.39, latOffset: -0.0046, color: 0x00f0ff },
    { sFrac: 0.64, latOffset: 0.0052, color: 0xf59e0b },
    { sFrac: 0.76, latOffset: -0.0052, color: 0x00f0ff },
    { sFrac: 0.95, latOffset: 0.0, color: 0xf59e0b },
  ],
  city: [
    { sFrac: 0.06, latOffset: 0.0052, color: 0x00f0ff },
    { sFrac: 0.25, latOffset: -0.0052, color: 0xec4899 },
    { sFrac: 0.39, latOffset: 0.0046, color: 0x00f0ff },
    { sFrac: 0.64, latOffset: -0.0052, color: 0xec4899 },
    { sFrac: 0.76, latOffset: 0.0052, color: 0x00f0ff },
    { sFrac: 0.95, latOffset: 0.0, color: 0xec4899 },
  ],
  canyon: [
    { sFrac: 0.06, latOffset: -0.0050, color: 0x34d399 },
    { sFrac: 0.25, latOffset: 0.0050, color: 0xfbbf24 },
    { sFrac: 0.39, latOffset: -0.0046, color: 0x34d399 },
    { sFrac: 0.64, latOffset: 0.0050, color: 0xfbbf24 },
    { sFrac: 0.76, latOffset: -0.0050, color: 0x34d399 },
    { sFrac: 0.95, latOffset: 0.0, color: 0xfbbf24 },
  ],
  drift: [],
  desert: [
    { sFrac: 0.06, latOffset: -0.0052, color: 0xf59e0b },
    { sFrac: 0.25, latOffset: 0.0052, color: 0xef4444 },
    { sFrac: 0.39, latOffset: -0.0046, color: 0xf59e0b },
    { sFrac: 0.64, latOffset: 0.0052, color: 0xef4444 },
    { sFrac: 0.76, latOffset: -0.0052, color: 0xf59e0b },
    { sFrac: 0.95, latOffset: 0.0, color: 0xef4444 },
  ],
  forest: [
    { sFrac: 0.06, latOffset: 0.0050, color: 0x10b981 },
    { sFrac: 0.25, latOffset: -0.0050, color: 0x38bdf8 },
    { sFrac: 0.39, latOffset: 0.0046, color: 0x10b981 },
    { sFrac: 0.64, latOffset: -0.0050, color: 0x38bdf8 },
    { sFrac: 0.76, latOffset: 0.0050, color: 0x10b981 },
    { sFrac: 0.95, latOffset: 0.0, color: 0x38bdf8 },
  ],
};

const JUMP_RAMP_CONFIGS_BY_MAP = {
  alpine_pass: [],
  coast: [
    { sFrac: 0.22, type: 'flat_spin', side: -1 },
    { sFrac: 0.68, type: 'barrel_roll', side: 1 },
  ],
  city: [
    { sFrac: 0.20, type: 'flat_spin', side: 1 },
    { sFrac: 0.66, type: 'barrel_roll', side: -1 },
  ],
  canyon: [
    { sFrac: 0.24, type: 'flat_spin', side: -1 },
    { sFrac: 0.70, type: 'barrel_roll', side: 1 },
  ],
  drift: [],
  desert: [
    { sFrac: 0.22, type: 'flat_spin', side: 1 },
    { sFrac: 0.68, type: 'barrel_roll', side: -1 },
  ],
  forest: [
    { sFrac: 0.24, type: 'flat_spin', side: -1 },
    { sFrac: 0.70, type: 'barrel_roll', side: 1 },
  ],
};

/**
 * Builds the complete C2-continuous 3D spline, banking frames, sequential checkpoints,
 * starting grid slots, and AI racing line speed/offset profile from the GameShipKit JSON data.
 */
function buildSplineFromGameShipKitJson(rawId, rawJson, rawTrackId = null) {
  const descriptor = getTrackAssetDescriptor(rawId, rawTrackId);
  const mapId = descriptor.mapId;
  const trackId = descriptor.trackId;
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
  const GROUNDED_ROAD_WIDTH_M = 22.0;
  const GROUNDED_WIDTH_WU = Number((GROUNDED_ROAD_WIDTH_M * 0.003388).toFixed(5)); // 0.07454 WU (22.0m)
  const GROUNDED_HALF_WIDTH_WU = Number((GROUNDED_WIDTH_WU * 0.5).toFixed(5)); // 0.03727 WU (11.0m)
  const baseWidthRaw = GROUNDED_ROAD_WIDTH_M;
  const baseWidthM = GROUNDED_WIDTH_WU;
  const worldUp = new THREE.Vector3(0, 1, 0);

  // 1. Convert centerLine points to scaled 3D world coordinates (strictly 22.0m grounded road width)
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

    if (isDriftGlb) {
      const driftRawW = typeof pt.width === 'number' ? pt.width : 14.0;
      const driftW = driftRawW * coordScale;
      const driftHalfW = driftW * 0.5;
      rawWidths[i] = driftW;
      rawLeftWidths[i] = driftHalfW;
      rawRightWidths[i] = driftHalfW;
    } else {
      rawWidths[i] = GROUNDED_WIDTH_WU;
      rawLeftWidths[i] = GROUNDED_HALF_WIDTH_WU;
      rawRightWidths[i] = GROUNDED_HALF_WIDTH_WU;
    }
    rawRailL[i] = 1;
    rawRailR[i] = 1;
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
      const dHoriz = Math.max(1e-5, Math.hypot(pNext.x - pPrev.x, pNext.z - pPrev.z) * 0.5);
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
    // Clamp racing line lateral offset comfortably inside the 22.0m drivable lane corridor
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

  const startFinishIdx = N > 1 ? 1 : 0;
  const startFinishArc = arcLengths[startFinishIdx] || 0.0;

  // 5. Build samples array compatible with KartPhysicsController, RivalRacersController, PowerupManager & RealWorldMapBuilder
  const samples = new Array(N);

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
      has_rail_left: true,
      has_rail_right: true,
      isOpenSkyEdge: false,
      noDirtShoulder: isDriftGlb,
      is_drift_glb: isDriftGlb,
      racing_line_offset_m: Number(sampleRacingOffsets[i].toFixed(5)),
      racing_line_speed_mps: Number(sampleRacingSpeeds[i].toFixed(2)),
      racing_line_speed_factor: Number(sampleRacingFactors[i].toFixed(4)),
      viaductFactor: Number((centerLine[i]?.viaductFactor || 0).toFixed(4)),
      isBridge: Boolean(centerLine[i]?.isBridge),
      isTunnel: Boolean(centerLine[i]?.isTunnel),
    };
  }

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
      width_m: rawWidths[bestIdx] || GROUNDED_WIDTH_WU,
      rawWidth: isDriftGlb ? (centerLine[bestIdx]?.width || 14.0) : GROUNDED_ROAD_WIDTH_M,
    };
  });

  // Sort checkpoints in ascending distance from startFinishArc so sequential order is guaranteed
  checkpoints.sort((a, b) => a.distFromStart - b.distFromStart);

  // 7. Project starting grid slots (Grid_1 .. Grid_8) onto spline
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
    const rawLatOffset = delta.dot(sRight);
    const slotHalfW = (rawWidths[bestIdx] || GROUNDED_WIDTH_WU) * 0.5;
    const latOffset = THREE.MathUtils.clamp(
      rawLatOffset,
      -slotHalfW * (isDriftGlb ? 0.56 : 0.65),
      slotHalfW * (isDriftGlb ? 0.56 : 0.65)
    );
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
    trackId,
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
    viaductSpan: json.viaductSpan || null,
    samples,
  };
}

/**
 * STAGE 2A: Builds a dedicated Straight 4-Lane Looping Highway spline (~18.0m road width,
 * halfWidth = 9.0m = 0.03049 WU) heading along -Z with zero curvature, zero banking, and
 * seamless modulo loop wrapping for pooled Civilian Traffic, Near-Miss combos, and AI Rivals.
 */
function buildStraightHighwaySpline(trackId = 'hw-city') {
  const safeTrackId = STRAIGHT_HIGHWAY_TRACK_IDS.has(trackId) ? trackId : 'hw-city';
  const mapId = TRACK_ID_TO_MAP_ID[safeTrackId] || 'city';

  const HIGHWAY_LENGTH_M = 2400.0;
  const SAMPLE_COUNT = 600; // 4.0m per sample
  const ROAD_WIDTH_M = 18.0;
  const widthWu = Number((ROAD_WIDTH_M * WORLD_UNITS_PER_METER).toFixed(5)); // 0.06098 WU
  const halfWidthWu = Number((widthWu * 0.5).toFixed(5)); // 0.03049 WU
  const stepWu = (HIGHWAY_LENGTH_M / SAMPLE_COUNT) * WORLD_UNITS_PER_METER;
  const totalLengthWu = Number((HIGHWAY_LENGTH_M * WORLD_UNITS_PER_METER).toFixed(4)); // 8.1312 WU

  const samples = new Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const arcWu = i * stepWu;
    const u = i / SAMPLE_COUNT;
    const sector = Math.min(6, Math.floor(u * 6) + 1);
    const zPos = -arcWu;

    samples[i] = {
      index: i,
      arc_length_m: Number(arcWu.toFixed(5)),
      sector,
      zone: `sector_${sector}`,
      position: [0, BASE_GROUND_Y, Number(zPos.toFixed(6))],
      tangent: [0, 0, -1],
      normal: [0, 1, 0],
      right: [1, 0, 0],
      bank_deg: 0,
      width_m: widthWu,
      half_width_m: halfWidthWu,
      halfWidth: halfWidthWu,
      left_width_m: halfWidthWu,
      right_width_m: halfWidthWu,
      has_rail_left: true,
      has_rail_right: true,
      isOpenSkyEdge: false,
      noDirtShoulder: false,
      is_drift_glb: false,
      is_straight_highway: true,
      racing_line_offset_m: 0.0,
      racing_line_speed_mps: 56.0,
      racing_line_speed_factor: 1.18,
      viaductFactor: 0,
      isBridge: false,
      isTunnel: false,
    };
  }

  // Place start/finish line at +72.0m (sample 18) so all 8 staggered grid slots (up to 37m behind)
  // sit cleanly at +35m..+68m inside Chunk 0 with zero 2400m -> 0m loop-seam wrap-around!
  const startFinishIdx = 18;
  const startFinishArc = samples[startFinishIdx].arc_length_m;

  // 8 sequential checkpoints along the 2400m straight highway
  const checkpoints = [];
  for (let c = 0; c < 8; c++) {
    const cpIdx = Math.floor(((c * SAMPLE_COUNT) / 8 + startFinishIdx) % SAMPLE_COUNT);
    const sArc = samples[cpIdx].arc_length_m;
    const distFromStart =
      ((sArc - startFinishArc) % totalLengthWu + totalLengthWu) % totalLengthWu;
    checkpoints.push({
      index: c,
      sampleIndex: cpIdx,
      s: sArc,
      distFromStart,
      position: [...samples[cpIdx].position],
      rawPosition: [0, 0, -(cpIdx * 4.0)],
      direction: [0, 0, -1],
      width_m: widthWu,
      rawWidth: ROAD_WIDTH_M,
    });
  }
  checkpoints.sort((a, b) => a.distFromStart - b.distFromStart);

  // 8 staggered starting grid slots across the 4 lanes behind startFinishArc
  const laneOffsetsM = [-6.2, -2.1, 2.1, 6.2];
  const gridSlots = [];
  for (let g = 0; g < 8; g++) {
    const row = Math.floor(g / 2);
    const laneIdx = g % 4;
    const latWu = Number((laneOffsetsM[laneIdx] * WORLD_UNITS_PER_METER).toFixed(5));
    const behindWu = (row * 11.0 + 4.0) * WORLD_UNITS_PER_METER;
    const exactS =
      ((startFinishArc - behindWu) % totalLengthWu + totalLengthWu) % totalLengthWu;
    const signedOffsetFromStart = -behindWu;

    gridSlots.push({
      slot: g + 1,
      s: exactS,
      signedOffsetFromStart,
      lateralOffset: latWu,
      headingYaw: 0,
      position: [latWu, BASE_GROUND_Y, -exactS],
      rawPosition: [laneOffsetsM[laneIdx], 0, -(row * 11.0)],
      direction: [0, 0, -1],
    });
  }

  return {
    mapId,
    trackId: safeTrackId,
    trackKey: `straight_highway_${safeTrackId}`,
    isStraightHighway: true,
    surface: 'asphalt',
    glbCandidateUrls: [],
    jsonCandidateUrls: [],
    worldScale: WORLD_TRACK_SCALE,
    baseGroundY: BASE_GROUND_Y,
    rawLengthM: HIGHWAY_LENGTH_M,
    rawWidthM: ROAD_WIDTH_M,
    laps: 3,
    lapTimeRacingLine: 18.5,
    total_length_m: totalLengthWu,
    track_width_m: widthWu,
    curb_width_m: 0.0028,
    rail_height_m: 0.0032,
    startFinishIdx,
    startFinishArc,
    startLineWorldPos: [0, BASE_GROUND_Y, -startFinishArc],
    startLineDir: [0, 0, -1],
    checkpoints,
    gridSlots,
    avgRacingSpeed: 54.0,
    minRacingSpeed: 46.0,
    maxRacingSpeed: 58.0,
    sectors: SECTOR_NAMES_BY_MAP[mapId] || SECTOR_NAMES_BY_MAP.coast,
    boostPadConfigs: BOOST_PAD_CONFIGS_BY_MAP[mapId] || BOOST_PAD_CONFIGS_BY_MAP.coast,
    jumpRampConfigs: JUMP_RAMP_CONFIGS_BY_MAP[mapId] || JUMP_RAMP_CONFIGS_BY_MAP.coast,
    viaductSpan: null,
    samples,
  };
}

/**
 * Builds the dedicated Milestone 2 Flagship Closed Circuit: Alpine Lake Pass (`alpine_pass` / `sr-alpine-pass`).
 * - Uses exact `WORLD_UNITS_PER_METER = 0.003388` so all 20 modular GLBs align 1:1 with zero seam/twist.
 * - Uses exact `14.0m` road width (`halfWidth = 7.0 * 0.003388 = 0.023716 WU`) matching road/bridge/tunnel GLBs.
 * - 3 exact flat collinear hero corridors:
 *     1) East Start/Finish Straight: x = +260, z: +160 -> -160 (120m tile corridor z: +60..-60, y = 14m)
 *     2) North Cliff Tunnel Bore:    z = -320, x: +72 -> -72   (144m = 6x24m tunnel_segment.glb, y = 22m)
 *     3) South Cable-Stayed Bridge:  z = +320, x: -60 -> +60   (120m = 5x24m bridge_span_deck.glb, y = 14m over y = 0m lake)
 */
function buildAlpineLakePassSpline() {
  const ROAD_WIDTH_M = 14.0;
  const HALF_WIDTH_M = ROAD_WIDTH_M * 0.5;
  const widthWu = Number((ROAD_WIDTH_M * WORLD_UNITS_PER_METER).toFixed(5));
  const halfWidthWu = Number((HALF_WIDTH_M * WORLD_UNITS_PER_METER).toFixed(5));
  const LAKE_LEVEL_M = 0.0;
  const STEP_M = 4.0;
  const worldUp = new THREE.Vector3(0, 1, 0);

  const smooth01 = (t) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };

  // Assemble closed CCW loop in METERS starting at Start/Finish (260, 14, 0) heading -Z
  const rawPts = [];
  const pushPoint = (x, y, z, bankDeg, isBridge, isTunnel, isStartStraight, sector) => {
    rawPts.push({ x, y, z, bankDeg, isBridge, isTunnel, isStartStraight, sector });
  };

  // 1. East Start Straight (front half): z: 0 -> -160 (40 steps, excludes end point)
  for (let i = 0; i < 40; i++) {
    const z = -i * STEP_M;
    pushPoint(260, 14.0, z, 0, false, false, z >= -60 && z <= 60, 1);
  }
  // 2. NE Forest Climb Arc: 90° left around (100, -160), R = 160m, L = 251.33m
  const neSteps = 63;
  for (let i = 0; i < neSteps; i++) {
    const t = i / neSteps;
    const th = t * Math.PI * 0.5;
    const x = 100 + 160 * Math.cos(th);
    const z = -160 - 160 * Math.sin(th);
    const y = 14.0 + 8.0 * smooth01(t);
    const bank = -4.2 * Math.sin(t * Math.PI);
    pushPoint(x, y, z, bank, false, false, false, 2);
  }
  // 3. North Cliff Straight + 144m Tunnel Bore: z = -320, x: +100 -> -100 (50 steps)
  for (let i = 0; i < 50; i++) {
    const x = 100 - i * STEP_M;
    const inTunnel = x <= 72.0 && x >= -72.0;
    pushPoint(x, 22.0, -320, 0, false, inTunnel, false, 3);
  }
  // 4. NW Cliff Descent Arc: 90° left around (-100, -160), R = 160m, L = 251.33m
  const nwSteps = 63;
  for (let i = 0; i < nwSteps; i++) {
    const t = i / nwSteps;
    const th = Math.PI * 0.5 + t * Math.PI * 0.5;
    const x = -100 + 160 * Math.cos(th);
    const z = -160 - 160 * Math.sin(th);
    const y = 22.0 - 10.0 * smooth01(t);
    const bank = -4.2 * Math.sin(t * Math.PI);
    pushPoint(x, y, z, bank, false, false, false, 4);
  }
  // 5. West Lakeside S-Curve Headland: z: -160 -> +160 (80 steps, raised-cosine swing to x = -290, dip to y = 7.5m)
  for (let i = 0; i < 80; i++) {
    const t = i / 80;
    const z = -160 + i * STEP_M;
    const swing = 0.5 * (1 - Math.cos(2 * Math.PI * t));
    const x = -260 - 30.0 * swing;
    // Gentle dip right next to the emerald lake shore, rising cleanly back to bridge deck height 14m
    const y = 12.0 + 2.0 * smooth01(t) - 5.5 * swing;
    pushPoint(x, y, z, 0, false, false, false, 4);
  }
  // 6. SW Lakeside Arc: 90° left around (-100, +160), R = 160m, L = 251.33m
  const swSteps = 63;
  for (let i = 0; i < swSteps; i++) {
    const t = i / swSteps;
    const th = Math.PI + t * Math.PI * 0.5;
    const x = -100 + 160 * Math.cos(th);
    const z = 160 - 160 * Math.sin(th);
    const bank = -3.8 * Math.sin(t * Math.PI);
    pushPoint(x, 14.0, z, bank, false, false, false, 5);
  }
  // 7. South Cable-Stayed Lake Bridge Straight: z = +320, x: -100 -> +100 (50 steps)
  for (let i = 0; i < 50; i++) {
    const x = -100 + i * STEP_M;
    const onBridge = x >= -60.0 && x <= 60.0;
    pushPoint(x, 14.0, 320, 0, onBridge, false, false, 5);
  }
  // 8. SE Return Arc: 90° left around (+100, +160), R = 160m, L = 251.33m
  const seSteps = 63;
  for (let i = 0; i < seSteps; i++) {
    const t = i / seSteps;
    const th = Math.PI * 1.5 + t * Math.PI * 0.5;
    const x = 100 + 160 * Math.cos(th);
    const z = 160 - 160 * Math.sin(th);
    const bank = -3.8 * Math.sin(t * Math.PI);
    pushPoint(x, 14.0, z, bank, false, false, false, 6);
  }
  // 9. East Return Straight back to Start/Finish: z: +160 -> +4 (40 steps)
  for (let i = 0; i < 40; i++) {
    const z = 160 - i * STEP_M;
    pushPoint(260, 14.0, z, 0, false, false, z >= -60 && z <= 60, 6);
  }

  const N = rawPts.length;
  const positions = rawPts.map(
    (p) =>
      new THREE.Vector3(
        p.x * WORLD_UNITS_PER_METER,
        BASE_GROUND_Y + p.y * WORLD_UNITS_PER_METER,
        p.z * WORLD_UNITS_PER_METER
      )
  );

  // Arc lengths in world units and meters
  const arcLengthsWu = new Float32Array(N);
  const arcLengthsM = new Float32Array(N);
  let totalWu = 0;
  let totalM = 0;
  for (let i = 0; i < N; i++) {
    arcLengthsWu[i] = totalWu;
    arcLengthsM[i] = totalM;
    const next = (i + 1) % N;
    const dWu = positions[i].distanceTo(positions[next]);
    totalWu += dWu;
    totalM += dWu / WORLD_UNITS_PER_METER;
  }

  const samples = new Array(N);
  for (let i = 0; i < N; i++) {
    const pPrev = positions[(i - 1 + N) % N];
    const pNext = positions[(i + 1) % N];
    const tang = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
    const r0 = new THREE.Vector3().crossVectors(tang, worldUp).normalize();
    const u0 = new THREE.Vector3().crossVectors(r0, tang).normalize();
    const bankDeg = rawPts[i].bankDeg;
    const bankRad = THREE.MathUtils.degToRad(bankDeg);
    const cosB = Math.cos(bankRad);
    const sinB = Math.sin(bankRad);
    const right = new THREE.Vector3()
      .copy(r0)
      .multiplyScalar(cosB)
      .addScaledVector(u0, -sinB)
      .normalize();
    const normal = new THREE.Vector3()
      .copy(u0)
      .multiplyScalar(cosB)
      .addScaledVector(r0, sinB)
      .normalize();

    const pos = positions[i];
    const raw = rawPts[i];
    // Speed profile: faster on straights/bridge/tunnel, moderate on arcs
    const speedMps = raw.isStartStraight || raw.isBridge || raw.isTunnel ? 58.0 : 46.0;
    samples[i] = {
      index: i,
      arc_length_m: Number(arcLengthsWu[i].toFixed(5)),
      arc_meters: Number(arcLengthsM[i].toFixed(3)),
      sector: raw.sector,
      zone: `sector_${raw.sector}`,
      position: [Number(pos.x.toFixed(6)), Number(pos.y.toFixed(6)), Number(pos.z.toFixed(6))],
      rawMeters: [Number(raw.x.toFixed(3)), Number(raw.y.toFixed(3)), Number(raw.z.toFixed(3))],
      tangent: [Number(tang.x.toFixed(6)), Number(tang.y.toFixed(6)), Number(tang.z.toFixed(6))],
      normal: [Number(normal.x.toFixed(6)), Number(normal.y.toFixed(6)), Number(normal.z.toFixed(6))],
      right: [Number(right.x.toFixed(6)), Number(right.y.toFixed(6)), Number(right.z.toFixed(6))],
      bank_deg: Number(bankDeg.toFixed(2)),
      width_m: widthWu,
      half_width_m: halfWidthWu,
      halfWidth: halfWidthWu,
      left_width_m: halfWidthWu,
      right_width_m: halfWidthWu,
      has_rail_left: !raw.isBridge && !raw.isTunnel,
      has_rail_right: !raw.isBridge && !raw.isTunnel,
      isOpenSkyEdge: raw.isBridge,
      noDirtShoulder: raw.isBridge || raw.isTunnel,
      is_drift_glb: false,
      is_alpine_pass: true,
      racing_line_offset_m: 0.0,
      racing_line_speed_mps: speedMps,
      racing_line_speed_factor: Number((speedMps / 50.0).toFixed(4)),
      viaductFactor: raw.isBridge ? 1.0 : 0.0,
      isBridge: raw.isBridge,
      isTunnel: raw.isTunnel,
      isStartStraight: raw.isStartStraight,
    };
  }

  const startFinishIdx = 0;
  const startFinishArc = 0.0;

  // 8 sequential checkpoints around the closed loop
  const checkpoints = [];
  for (let c = 0; c < 8; c++) {
    const cpIdx = Math.floor((c * N) / 8) % N;
    const s = samples[cpIdx];
    checkpoints.push({
      index: c,
      sampleIndex: cpIdx,
      s: s.arc_length_m,
      distFromStart: s.arc_length_m,
      position: [...s.position],
      rawPosition: [...s.rawMeters],
      direction: [...s.tangent],
      width_m: widthWu,
      rawWidth: ROAD_WIDTH_M,
    });
  }
  checkpoints.sort((a, b) => a.distFromStart - b.distFromStart);

  // 8 staggered grid slots cleanly behind Start/Finish (z = +8..+48m inside the flat straight!)
  const gridSlots = [];
  for (let g = 0; g < 8; g++) {
    const row = Math.floor(g / 2);
    const side = g % 2 === 0 ? -1 : 1;
    const latM = side * 3.1;
    const behindM = 8.0 + row * 10.0;
    const behindWu = behindM * WORLD_UNITS_PER_METER;
    const exactS = ((totalWu - behindWu) % totalWu + totalWu) % totalWu;
    gridSlots.push({
      slot: g + 1,
      s: exactS,
      signedOffsetFromStart: -behindWu,
      lateralOffset: Number((latM * WORLD_UNITS_PER_METER).toFixed(5)),
      headingYaw: 0,
      position: [
        Number(((260 + latM) * WORLD_UNITS_PER_METER).toFixed(6)),
        Number((BASE_GROUND_Y + 14.0 * WORLD_UNITS_PER_METER).toFixed(6)),
        Number((behindM * WORLD_UNITS_PER_METER).toFixed(6)),
      ],
      rawPosition: [260 + latM, 14.0, behindM],
      direction: [0, 0, -1],
    });
  }

  return {
    mapId: 'alpine_pass',
    trackId: 'sr-alpine-pass',
    trackKey: 'alpine_lake_pass',
    isAlpinePass: true,
    surface: 'asphalt',
    glbCandidateUrls: [],
    jsonCandidateUrls: [],
    worldScale: WORLD_UNITS_PER_METER,
    baseGroundY: BASE_GROUND_Y,
    rawLengthM: Number(totalM.toFixed(2)),
    rawWidthM: ROAD_WIDTH_M,
    laps: 3,
    lapTimeRacingLine: 39.0,
    total_length_m: Number(totalWu.toFixed(4)),
    track_width_m: widthWu,
    curb_width_m: 0.0022,
    rail_height_m: 0.0031,
    startFinishIdx,
    startFinishArc,
    startLineWorldPos: [...samples[0].position],
    startLineDir: [0, 0, -1],
    checkpoints,
    gridSlots,
    avgRacingSpeed: 50.0,
    minRacingSpeed: 42.0,
    maxRacingSpeed: 58.0,
    sectors: SECTOR_NAMES_BY_MAP.alpine_pass,
    boostPadConfigs: BOOST_PAD_CONFIGS_BY_MAP.alpine_pass,
    jumpRampConfigs: JUMP_RAMP_CONFIGS_BY_MAP.alpine_pass,
    viaductSpan: { xMin: -60, xMax: 60, z: 320, y: 14.0 },
    alpineMeta: {
      roadWidthM: ROAD_WIDTH_M,
      lakeLevelM: LAKE_LEVEL_M,
      totalLengthM: totalM,
      startStraight: {
        x: 260,
        zStart: 60,
        zEnd: -60,
        y: 14.0,
        dir: [0, 0, -1],
        tileCentersZ: [48, 24, 0, -24, -48],
      },
      tunnel: {
        z: -320,
        y: 22.0,
        xEntry: 72,
        xExit: -72,
        lengthM: 144,
        segmentCentersX: [60, 36, 12, -12, -36, -60],
        portalEntryX: 75.25,
        portalExitX: -75.25,
        dir: [-1, 0, 0],
      },
      bridge: {
        z: 320,
        y: 14.0,
        xStart: -60,
        xEnd: 60,
        lengthM: 120,
        spanCentersX: [-48, -24, 0, 24, 48],
        pylonX: 0,
        dir: [1, 0, 0],
      },
    },
    samples,
  };
}

const cachedSplines = new Map();

export function getTrackSplineForMap(mapId = 'coast', trackId = null) {
  const resolvedTrackId = resolveCircuitTrackId(mapId, trackId);
  if (resolvedTrackId === 'sr-alpine-pass' || mapId === 'alpine_pass') {
    const alpineCacheKey = 'alpine_pass::sr-alpine-pass';
    if (!cachedSplines.has(alpineCacheKey)) {
      cachedSplines.set(alpineCacheKey, buildAlpineLakePassSpline());
    }
    return cachedSplines.get(alpineCacheKey);
  }
  if (STRAIGHT_HIGHWAY_TRACK_IDS.has(resolvedTrackId)) {
    const hwCacheKey = `highway::${resolvedTrackId}`;
    if (!cachedSplines.has(hwCacheKey)) {
      cachedSplines.set(hwCacheKey, buildStraightHighwaySpline(resolvedTrackId));
    }
    return cachedSplines.get(hwCacheKey);
  }
  const safeMapId = resolveTrackThemeKey(resolvedTrackId || mapId);
  const cacheKey = `${safeMapId}::${resolvedTrackId}`;
  if (!cachedSplines.has(cacheKey)) {
    const descriptor = getTrackAssetDescriptor(safeMapId, resolvedTrackId);
    cachedSplines.set(
      cacheKey,
      buildSplineFromGameShipKitJson(safeMapId, descriptor.jsonData, resolvedTrackId)
    );
  }
  return cachedSplines.get(cacheKey);
}
