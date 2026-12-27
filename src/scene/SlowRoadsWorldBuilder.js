import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BASE_GROUND_Y } from './WorldTrackRegistry.js';
import { buildCornerWarningChevrons } from './CornerChevronBuilder.js';
import { buildTrackLandmarks } from './TrackLandmarkBuilder.js';
import { tagSplineLandmarkZones } from './TrackLandmarkAssemblies.js';
import { buildRoadsideVillageHouses } from './VillageHousesBuilder.js';
import { tagSplitRoadSetPiece, buildSplitRoadSetPiece } from './SplitRoadSetPieces.js';
import { tagContinuousRoadSetPiece, buildContinuousRoadSetPiece } from './ContinuousRoadSetPieces.js';
import { applyAsphaltSheen } from '../rendering/asphaltSheen';
import { normalizePhase1TimeOfDay, toLegacyTodBucket } from '../rendering/lightingLook';

/**
 * SlowRoads-Style Procedural Rolling Hills & Wide Sweeping Racing World Builder (Step 1 Overhaul).
 *
 * Key guarantees:
 *  1. ZERO terrain-over-road clipping:
 *     - Dedicated 8-station beveled satin asphalt ribbon along the full 840-sample spline
 *     - Dedicated continuous 6-ring spline-extruded grass shoulder embankment on BOTH sides
 *     - Underlying rolling-hills terrain grid strictly depressed beneath the road corridor
 *  2. True SlowRoads Horizon Mist & Exact Sky-Fog Lock (0.0022 micro-scale):
 *     - Shared computeSlowRoadsHorizonColor() synced 1:1 with GoldenHourAtmosphere.js (FogExp2 1.45-1.75)
 *     - Sky dome uses #include <tonemapping_fragment> + #include <colorspace_fragment> for pixel-exact blend
 *  3. Soft-Shaded Stylized Foliage (ZERO flatShading cones):
 *     - Smooth Lathe bough pines & subdivided broadleaf cloud clusters with vertical ambient-gradient shading
 *     - Placed strictly outside road shoulders with computeBoundingSphere()
 *  4. Distinct Visual Biomes across all 6 circuits:
 *     - forest: Green Highlands | canyon: Alpine Snow | drift: Autumn Touge
 *     - coast: Sunset Coast (with animated ocean bay) | desert: Sunset Red Canyon
 *     - city: Midnight Neon Highway (with sleek instanced LED highway streetlights)
 */

export const SEASON_MODES = ['spring', 'summer', 'autumn', 'winter'];
export const TIME_OF_DAY_MODES = ['dawn', 'day', 'sunset', 'night'];

export const DEFAULT_MAP_ENVIRONMENT = {
  alpine_pass: { season: 'spring', timeOfDay: 'sunset' },
  coast: { season: 'summer', timeOfDay: 'sunset' },
  city: { season: 'summer', timeOfDay: 'night' },
  canyon: { season: 'winter', timeOfDay: 'day' },
  drift: { season: 'summer', timeOfDay: 'day' },
  desert: { season: 'autumn', timeOfDay: 'sunset' },
  forest: { season: 'spring', timeOfDay: 'day' },
};

export const TRACK_ENVIRONMENT_BY_ID = {
  'sr-alpine-pass': { season: 'spring', timeOfDay: 'sunset' },
  'drift-glb': { season: 'summer', timeOfDay: 'day' },
  'sr-spring-sunset': { season: 'spring', timeOfDay: 'sunset' },
  'sr-spring-night': { season: 'spring', timeOfDay: 'night' },
  'sr-summer-day': { season: 'summer', timeOfDay: 'day' },
  'sr-summer-sunset': { season: 'summer', timeOfDay: 'sunset' },
  'sr-summer-night': { season: 'summer', timeOfDay: 'night' },
  'sr-autumn-day': { season: 'autumn', timeOfDay: 'day' },
  'sr-autumn-night': { season: 'autumn', timeOfDay: 'night' },
  'sr-winter-dawn': { season: 'winter', timeOfDay: 'dawn' },
  'sr-winter-day': { season: 'winter', timeOfDay: 'day' },
  'sr-winter-sunset': { season: 'autumn', timeOfDay: 'sunset' },
  'sr-winter-night': { season: 'summer', timeOfDay: 'night' },
  // Stage 2A: 6 Straight 4-Lane Highway Environments
  'hw-city': { season: 'summer', timeOfDay: 'night' },
  'hw-canyon': { season: 'autumn', timeOfDay: 'day' },
  'hw-pine': { season: 'spring', timeOfDay: 'day' },
  'hw-snow': { season: 'winter', timeOfDay: 'day' },
  'hw-desert': { season: 'summer', timeOfDay: 'day' },
  'hw-coastal': { season: 'summer', timeOfDay: 'day' },
};

export function normalizeSeasonMode(mode) {
  const m = String(mode || '').trim().toLowerCase();
  return SEASON_MODES.includes(m) ? m : 'summer';
}

export function normalizeTimeOfDayMode(mode) {
  return normalizePhase1TimeOfDay(mode);
}

export function getDefaultEnvironmentForMap(mapId, trackId = null) {
  if (trackId && TRACK_ENVIRONMENT_BY_ID[trackId]) {
    return TRACK_ENVIRONMENT_BY_ID[trackId];
  }
  if (mapId && TRACK_ENVIRONMENT_BY_ID[mapId]) {
    return TRACK_ENVIRONMENT_BY_ID[mapId];
  }
  return DEFAULT_MAP_ENVIRONMENT[mapId] || { season: 'summer', timeOfDay: 'day' };
}

// Painterly per-season terrain + foliage palettes calibrated for rich biome-accurate mountains
// (Zero chalky/pale albedo that blows out into fake snow caps on Spring/Summer/Sunset/Night tracks!)
const SEASON_PALETTES = {
  spring: {
    grassA: new THREE.Color(0x285a2b),
    grassB: new THREE.Color(0x3e7836),
    grassDry: new THREE.Color(0x35692f),
    dirt: new THREE.Color(0x5c4f3e),
    cliff: new THREE.Color(0x334739),
    peak: new THREE.Color(0x204a26),
    snowMix: 0.0,
    pineColors: [0x1f4d30, 0x285c3a, 0x184027, 0x316641],
    decidColors: [0x3d7d2e, 0x529438, 0x316927, 0x64a142, 0x468532],
    skyFogTint: new THREE.Color(0x88b8d6),
    skyTintStrength: 0.14,
  },
  summer: {
    grassA: new THREE.Color(0x244f26),
    grassB: new THREE.Color(0x386b30),
    grassDry: new THREE.Color(0x3f692c),
    dirt: new THREE.Color(0x594b3b),
    cliff: new THREE.Color(0x314235),
    peak: new THREE.Color(0x1c4222),
    snowMix: 0.0,
    pineColors: [0x1c4228, 0x255232, 0x163821, 0x2d5c38],
    decidColors: [0x316125, 0x42732d, 0x28521f, 0x548234, 0x3a6929],
    skyFogTint: new THREE.Color(0x8bbad9),
    skyTintStrength: 0.10,
  },
  autumn: {
    grassA: new THREE.Color(0x525725),
    grassB: new THREE.Color(0x7d5e28),
    grassDry: new THREE.Color(0x915323),
    dirt: new THREE.Color(0x5e4632),
    cliff: new THREE.Color(0x524236),
    peak: new THREE.Color(0x633f20),
    snowMix: 0.0,
    pineColors: [0x243d26, 0x2f4a2b, 0x1d3320, 0x3a522c],
    decidColors: [0xb84a1c, 0xc97122, 0x9c3416, 0xd4962a, 0x85401a, 0xb05b1e],
    skyFogTint: new THREE.Color(0xd99b66),
    skyTintStrength: 0.20,
  },
  winter: {
    grassA: new THREE.Color(0xd0dce8),
    grassB: new THREE.Color(0xeaf2fa),
    grassDry: new THREE.Color(0xa6b5c6),
    dirt: new THREE.Color(0x616973),
    cliff: new THREE.Color(0x56606d),
    peak: new THREE.Color(0xf2f7fc),
    snowMix: 1.0,
    pineColors: [0x2e494a, 0x3f5e5e, 0x7f98a3, 0x263f42],
    decidColors: [0xcad8e5, 0xa2b3c4, 0xdfe9f2, 0x8d9fb0],
    skyFogTint: new THREE.Color(0xdce8f4),
    skyTintStrength: 0.26,
  },
};

// Per-track biome overrides blended gently onto seasonal palette so every map has an unmistakable identity
const BIOME_OVERRIDES = {
  forest: {
    // Green Highlands: classic lush forested hills
    terrainBlend: 0.25,
    grassA: new THREE.Color(0x255427),
    grassB: new THREE.Color(0x3a7031),
    cliff: new THREE.Color(0x334739),
    peak: new THREE.Color(0x1e4623),
    hillAmp: 0.165,
    ridgeAmp: 0.068,
    pineRatio: 0.45,
    hasOcean: false,
    hasHighwayLights: false,
    accentHex: '#4ade80',
  },
  canyon: {
    // Alpine Snow: tall dramatic alpine massifs & frosted evergreens
    terrainBlend: 0.18,
    grassA: new THREE.Color(0xd6e2ee),
    grassB: new THREE.Color(0xf0f6fc),
    cliff: new THREE.Color(0x4b5666),
    peak: new THREE.Color(0xf4f8fc),
    hillAmp: 0.235,
    ridgeAmp: 0.098,
    pineRatio: 0.84,
    hasOcean: false,
    hasHighwayLights: false,
    accentHex: '#38bdf8',
  },
  drift: {
    // Autumn Touge: sculpted mountain ridges & warm foliage
    terrainBlend: 0.22,
    grassA: new THREE.Color(0x545926),
    grassB: new THREE.Color(0x806029),
    cliff: new THREE.Color(0x524438),
    peak: new THREE.Color(0x5e4122),
    hillAmp: 0.175,
    ridgeAmp: 0.072,
    pineRatio: 0.26,
    hasOcean: false,
    hasHighwayLights: false,
    accentHex: '#f59e0b',
  },
  coast: {
    // Coastal Headlands: lush green ridges in day, warm golden-terracotta at sunset
    terrainBlend: 0.28,
    grassA: new THREE.Color(0x275428),
    grassB: new THREE.Color(0x3e6e32),
    cliff: new THREE.Color(0x4a453b),
    peak: new THREE.Color(0x214825),
    hillAmp: 0.155,
    ridgeAmp: 0.062,
    pineRatio: 0.62,
    hasOcean: true,
    hasHighwayLights: false,
    accentHex: '#fb923c',
  },
  desert: {
    // Sunset Red Canyon: warm golden-terracotta peaks, red sandstone mesas, sienna earth
    terrainBlend: 0.85,
    grassA: new THREE.Color(0x783c1e),
    grassB: new THREE.Color(0xa65226),
    cliff: new THREE.Color(0x7d361b),
    peak: new THREE.Color(0xb85224),
    hillAmp: 0.205,
    ridgeAmp: 0.088,
    pineRatio: 0.72,
    hasOcean: false,
    hasHighwayLights: false,
    accentHex: '#f97316',
  },
  city: {
    // Midnight Neon Highway: dark midnight-blue city & mountain silhouettes
    terrainBlend: 0.82,
    grassA: new THREE.Color(0x0b1629),
    grassB: new THREE.Color(0x11223d),
    cliff: new THREE.Color(0x162947),
    peak: new THREE.Color(0x0d1b33),
    hillAmp: 0.145,
    ridgeAmp: 0.056,
    pineRatio: 0.68,
    hasOcean: false,
    hasHighwayLights: true,
    accentHex: '#22d3ee',
  },
};

// Sky dome + sun direction presets synchronized bit-for-bit with GoldenHourAtmosphere.js
export const SLOWROADS_SKY_PRESETS = {
  dawn: {
    zenith: new THREE.Color(0x2c4a6f),
    mid: new THREE.Color(0x7c98b3),
    horizon: new THREE.Color(0xd8cec7), // cool-slate (#c8d6e3) & warm-peach (#e8c6ad) horizon mist blend
    sunGlow: new THREE.Color(0xffd7b0),
    sunDir: new THREE.Vector3(-0.78, 0.24, -0.58).normalize(),
    sunDiskStrength: 0.76,
    starStrength: 0.10,
    cloudStrength: 0.46,
    cloudColor: new THREE.Color(0xe8c6ad),
    mistBandStrength: 0.44,
  },
  day: {
    zenith: new THREE.Color(0x1e62a8),
    mid: new THREE.Color(0x5ba0d8),
    horizon: new THREE.Color(0xb8d7ee), // smooth blue-white distance haze
    sunGlow: new THREE.Color(0xfff8eb), // crisp warm-white sun
    sunDir: new THREE.Vector3(0.42, 0.76, -0.48).normalize(),
    sunDiskStrength: 0.64,
    starStrength: 0.0,
    cloudStrength: 0.48,
    cloudColor: new THREE.Color(0xf2f8fd),
    mistBandStrength: 0.0,
  },
  sunset: {
    zenith: new THREE.Color(0x241942), // deep violet dusk zenith
    mid: new THREE.Color(0x9c4856), // rich burnt-orange & rose dusk band
    horizon: new THREE.Color(0xe58d52), // warm golden-amber dusk horizon
    sunGlow: new THREE.Color(0xff8c42), // low-angle amber directional sunlight
    sunDir: new THREE.Vector3(-0.85, 0.17, 0.50).normalize(),
    sunDiskStrength: 1.02,
    starStrength: 0.06,
    cloudStrength: 0.50,
    cloudColor: new THREE.Color(0xf5a86c),
    mistBandStrength: 0.0,
  },
  night: {
    zenith: new THREE.Color(0x030712), // deep starry midnight-indigo zenith
    mid: new THREE.Color(0x08142c),
    horizon: new THREE.Color(0x0d1d38),
    sunGlow: new THREE.Color(0x8bb4f2), // cool moonlit rim bounce
    sunDir: new THREE.Vector3(0.35, 0.52, -0.78).normalize(),
    sunDiskStrength: 0.36,
    starStrength: 1.0,
    cloudStrength: 0.12,
    cloudColor: new THREE.Color(0x162947),
    mistBandStrength: 0.0,
  },
};

/**
 * Computes the exact horizon color shared between SlowRoadsSkyDome and Three.js FogExp2.
 * Guarantees 1:1 horizon color lock across Dawn, Day, Sunset, and Night with zero seam.
 */
export function computeSlowRoadsHorizonColor(timeOfDay = 'noon', season = 'summer', outColor = new THREE.Color()) {
  const safeTod = toLegacyTodBucket(normalizeTimeOfDayMode(timeOfDay));
  const safeSea = normalizeSeasonMode(season);
  const skyP = SLOWROADS_SKY_PRESETS[safeTod] || SLOWROADS_SKY_PRESETS.day;
  const isSnowHorizon = safeSea === 'winter' && safeTod !== 'sunset' && safeTod !== 'night';
  const effSea = isSnowHorizon ? 'winter' : safeSea === 'winter' ? 'autumn' : safeSea;
  const seaP = SEASON_PALETTES[effSea] || SEASON_PALETTES.summer;

  outColor.copy(skyP.horizon);
  if (safeTod === 'night') {
    outColor.setHex(0x0d1d38);
  } else if (safeTod === 'sunset') {
    outColor.setHex(0xe58d52);
  } else if (safeTod === 'dawn') {
    // Cool-slate (#c8d6e3) + warm-peach (#e8c6ad) morning mist horizon blend
    outColor.setHex(0xd8cec7);
    outColor.lerp(seaP.skyFogTint, seaP.skyTintStrength * 0.35);
  } else {
    outColor.lerp(seaP.skyFogTint, seaP.skyTintStrength * 0.65);
  }
  return outColor;
}

// Fast deterministic hash & 2D smooth value noise for procedural hills
function hash2D(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uz = fz * fz * (3.0 - 2.0 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbmHills(x, z, seedX, seedZ) {
  let sum = 0.0;
  let amp = 0.56;
  let freq = 1.0;
  let norm = 0.0;
  for (let o = 0; o < 4; o++) {
    sum += (smoothNoise2D((x + seedX) * freq, (z + seedZ) * freq) * 2.0 - 1.0) * amp;
    norm += amp;
    freq *= 2.03;
    amp *= 0.47;
  }
  return sum / norm;
}

function smoothstepJS(edge0, edge1, x) {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Generates a high-contrast procedural weathered dark-asphalt micro-grain texture
 * with subtle longitudinal tire-wear streaks, solid outer edge lines, and crisp dashed white lane dividers.
 */
function createSlowRoadsAsphaltTexture(isNeonHighway = false) {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 1. Sunlit highway slate-charcoal asphalt base (rich contrast without looking flat/dead black)
  ctx.fillStyle = isNeonHighway ? '#151b26' : '#232833';
  ctx.fillRect(0, 0, w, h);

  // 2. High-definition sunlit asphalt mineral aggregate micro-grain & polished bitumen sheen
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const baseR = isNeonHighway ? 22 : 36;
  const baseG = isNeonHighway ? 27 : 41;
  const baseB = isNeonHighway ? 38 : 52;
  let rng = 24681357;
  for (let i = 0; i < data.length; i += 4) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const raw = (rng >>> 24) / 255;
    let n = (raw - 0.5) * 26.0;
    // Sun-catching quartz/basalt aggregate sparkle & dark bitumen pores
    if (raw > 0.90) n += 24.0;
    else if (raw > 0.80) n += 11.0;
    else if (raw < 0.085) n -= 13.0;
    data[i + 0] = Math.max(10, Math.min(255, baseR + n));
    data[i + 1] = Math.max(12, Math.min(255, baseG + n * 1.02));
    data[i + 2] = Math.max(16, Math.min(255, baseB + n * 1.08));
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // 2B. Sunlit asphalt tonal variation & longitudinal specular aggregate streaks
  for (let p = 0; p < 220; p++) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const px = ((rng >>> 16) / 65535) * w;
    const py = ((rng & 0xffff) / 65535) * h;
    const pr = 10 + (p % 7) * 9;
    ctx.fillStyle = p % 2 === 0 ? 'rgba(10, 13, 20, 0.11)' : 'rgba(180, 198, 222, 0.09)';
    ctx.beginPath();
    ctx.ellipse(px, py, pr * 0.48, pr * 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Polished specular wheel-rut bands & sunlit tire-wear tracks across the highway lanes
  for (const laneCenter of [0.185, 0.39, 0.61, 0.815]) {
    const gx = laneCenter * w;
    const grad = ctx.createLinearGradient(gx - 92, 0, gx + 92, 0);
    grad.addColorStop(0.0, 'rgba(12, 15, 22, 0.0)');
    grad.addColorStop(0.26, 'rgba(18, 22, 30, 0.24)');
    grad.addColorStop(0.5, 'rgba(110, 126, 148, 0.16)');
    grad.addColorStop(0.74, 'rgba(18, 22, 30, 0.24)');
    grad.addColorStop(1.0, 'rgba(12, 15, 22, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(gx - 92, 0, 184, h);

    // Subtle polished dual-tire wear tracks inside each lane
    ctx.fillStyle = 'rgba(14, 18, 26, 0.22)';
    ctx.fillRect(Math.round(gx - 38), 0, 16, h);
    ctx.fillRect(Math.round(gx + 22), 0, 16, h);

    // Bright sunlit specular highlight ribbon along each polished tire track
    ctx.fillStyle = 'rgba(210, 225, 245, 0.09)';
    ctx.fillRect(Math.round(gx - 22), 0, 6, h);
    ctx.fillRect(Math.round(gx + 16), 0, 6, h);
  }

  // Longitudinal tar-sealed expansion joints & intermittent high-speed braking rubber streaks
  ctx.fillStyle = 'rgba(6, 8, 12, 0.44)';
  ctx.fillRect(Math.round(w * 0.5 - 14), 0, 3, h);
  ctx.fillRect(Math.round(w * 0.285 + 10), 0, 2, h);
  ctx.fillRect(Math.round(w * 0.715 - 12), 0, 2, h);
  for (let s = 0; s < 28; s++) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const sx = Math.round(w * (0.11 + ((rng >>> 16) / 65535) * 0.78));
    const sy = Math.round(((rng & 0xffff) / 65535) * (h - 240));
    const sh = 130 + (s % 5) * 34;
    ctx.fillStyle = 'rgba(4, 6, 11, 0.26)';
    ctx.fillRect(sx, sy, 5, sh);
    ctx.fillRect(sx + 52, sy + 6, 5, sh);
  }

  // 4. Clean beveled outer shoulder darkening outside the white edge lines (0..0.068 and 0.932..1.0)
  const leftBevel = ctx.createLinearGradient(0, 0, w * 0.075, 0);
  leftBevel.addColorStop(0.0, 'rgba(14, 16, 20, 0.97)');
  leftBevel.addColorStop(0.65, 'rgba(16, 19, 25, 0.54)');
  leftBevel.addColorStop(1.0, 'rgba(16, 19, 25, 0.0)');
  ctx.fillStyle = leftBevel;
  ctx.fillRect(0, 0, w * 0.075, h);

  const rightBevel = ctx.createLinearGradient(w, 0, w * 0.925, 0);
  rightBevel.addColorStop(0.0, 'rgba(14, 16, 20, 0.97)');
  rightBevel.addColorStop(0.65, 'rgba(16, 19, 25, 0.54)');
  rightBevel.addColorStop(1.0, 'rgba(16, 19, 28, 0.0)');
  ctx.fillStyle = rightBevel;
  ctx.fillRect(w * 0.925, 0, w * 0.075, h);

  // 5. Crisp high-contrast solid white outer edge boundary lines
  ctx.fillStyle = isNeonHighway ? 'rgba(215, 252, 255, 0.98)' : 'rgba(255, 255, 255, 0.98)';
  ctx.fillRect(Math.round(w * 0.072), 0, 13, h);
  ctx.fillRect(Math.round(w * 0.928) - 13, 0, 13, h);

  // 6. Crisp dashed white lane dividers (bold center divider + crisp outer lane guides for high-speed lane precision)
  const centerDashCount = 3;
  const centerDashStep = h / centerDashCount;
  const centerDashLen = centerDashStep * 0.46;
  ctx.fillStyle = isNeonHighway ? 'rgba(235, 253, 255, 0.98)' : 'rgba(255, 255, 255, 0.98)';
  for (let i = 0; i < centerDashCount; i++) {
    const y0 = Math.round(i * centerDashStep + centerDashStep * 0.27);
    ctx.fillRect(Math.round(w * 0.5) - 6, y0, 13, Math.round(centerDashLen));
  }

  // Secondary dashed white lane dividers at 0.285 and 0.715
  ctx.fillStyle = isNeonHighway ? 'rgba(225, 248, 255, 0.92)' : 'rgba(248, 250, 252, 0.92)';
  const subDashLen = centerDashStep * 0.38;
  for (let i = 0; i < centerDashCount; i++) {
    const y0 = Math.round(i * centerDashStep + centerDashStep * 0.31);
    ctx.fillRect(Math.round(w * 0.285) - 5, y0, 9, Math.round(subDashLen));
    ctx.fillRect(Math.round(w * 0.715) - 5, y0, 9, Math.round(subDashLen));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a realistic 1.5m textured brown dirt & crushed gravel shoulder strip texture
 * (u = 0 at asphalt edge -> u = 1 at outer guardrail/verge edge) with sandy-brown base,
 * fine gravel pebbles, subtle shoulder tire ruts, and natural edge transitions.
 */
function createDirtGravelShoulderTexture(isDesert = false) {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 1. Warm earthy brown / sandy desert-terracotta gravel base
  const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
  if (isDesert) {
    baseGrad.addColorStop(0.0, '#7c5035');
    baseGrad.addColorStop(0.22, '#9e6742');
    baseGrad.addColorStop(0.76, '#925d3a');
    baseGrad.addColorStop(1.0, '#6e462d');
  } else {
    baseGrad.addColorStop(0.0, '#5a4736');
    baseGrad.addColorStop(0.18, '#876948');
    baseGrad.addColorStop(0.72, '#7d6041');
    baseGrad.addColorStop(1.0, '#594633');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Per-pixel organic soil & fine sand grain
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let rng = isDesert ? 77119933 : 51928374;
  for (let i = 0; i < d.length; i += 4) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const g1 = ((rng >>> 24) / 255 - 0.5) * 26;
    const g2 = (((rng >>> 16) & 0xff) / 255 - 0.5) * 14;
    d[i + 0] = Math.max(28, Math.min(245, d[i + 0] + g1 + g2 * 0.5));
    d[i + 1] = Math.max(22, Math.min(230, d[i + 1] + g1 * 0.88 + g2 * 0.4));
    d[i + 2] = Math.max(16, Math.min(210, d[i + 2] + g1 * 0.72 + g2 * 0.3));
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // 3. Longitudinal dirt-shoulder tire tracks where cars drift wide onto the verge
  const rutGrad = ctx.createLinearGradient(w * 0.16, 0, w * 0.58, 0);
  rutGrad.addColorStop(0.0, 'rgba(42, 30, 18, 0.0)');
  rutGrad.addColorStop(0.45, 'rgba(42, 30, 18, 0.28)');
  rutGrad.addColorStop(1.0, 'rgba(42, 30, 18, 0.0)');
  ctx.fillStyle = rutGrad;
  ctx.fillRect(w * 0.16, 0, w * 0.42, h);

  // 4. Crisp scattered gravel pebbles & small light/dark stones
  for (let p = 0; p < 520; p++) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const px = ((rng >>> 16) / 65535) * w;
    const py = ((rng & 0xffff) / 65535) * h;
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const rad = 1.0 + ((rng >>> 24) / 255) * 2.6;
    const bright = (rng & 1) === 0;
    ctx.fillStyle = bright
      ? isDesert
        ? 'rgba(218, 174, 132, 0.46)'
        : 'rgba(196, 174, 142, 0.44)'
      : 'rgba(54, 40, 26, 0.46)';
    ctx.beginPath();
    ctx.ellipse(px, py, rad, rad * 0.75, (rng & 7) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Subtle weathered asphalt-to-gravel transition seam on inner edge (u -> 0)
  const seam = ctx.createLinearGradient(0, 0, w * 0.10, 0);
  seam.addColorStop(0.0, 'rgba(32, 30, 28, 0.62)');
  seam.addColorStop(1.0, 'rgba(32, 30, 28, 0.0)');
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, w * 0.10, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-contrast Red-White FIA racing apex kerb texture for high-curvature corner shoulders.
 */
function createApexKerbTexture(isNeonHighway = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const segH = 64;
  for (let y = 0; y < 256; y += segH) {
    const isRed = ((y / segH) | 0) % 2 === 0;
    ctx.fillStyle = isRed ? (isNeonHighway ? '#06b6d4' : '#dc2626') : '#f8fafc';
    ctx.fillRect(0, y, 64, segH);
    // Subtle inner bevel groove between kerb stones
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(0, y, 64, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a sleek checkered Start/Finish banner texture.
 */
function createCheckeredBannerTexture(accentHex = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 512, 128);

  const cell = 16;
  for (let x = 0; x < 512; x += cell) {
    const even = ((x / cell) | 0) % 2 === 0;
    ctx.fillStyle = even ? '#f8fafc' : '#111827';
    ctx.fillRect(x, 0, cell, 16);
    ctx.fillStyle = even ? '#111827' : '#f8fafc';
    ctx.fillRect(x, 112, cell, 16);
  }

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 16, 512, 5);
  ctx.fillRect(0, 107, 512, 5);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'italic 900 44px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START  /  FINISH', 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a crisp road-painted Start/Finish checkered line texture.
 */
function createStartLineStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 64);
  const cols = 16;
  const rows = 2;
  const cw = 512 / cols;
  const ch = 64 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(248, 250, 252, 0.90)' : 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

/**
 * Helper: Adds smooth spherical-blended botanical normals + vertical crown gradient attributes
 * (`aCrownHeight`, `aCrownAO`) so stylized foliage clusters shade smoothly with sunlit tops
 * and deep shaded undersides — ZERO faceted low-poly triangle artifacts!
 */
function enrichStylizedFoliageGeometry(geo, crownCenterY, minY, maxY, maxRadius, normalBlend = 0.62) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const count = pos.count;
  const crownHeight = new Float32Array(count);
  const crownAO = new Float32Array(count);
  const spanY = Math.max(1e-5, maxY - minY);

  const _sph = new THREE.Vector3();
  const _n = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const hNorm = THREE.MathUtils.clamp((y - minY) / spanY, 0.0, 1.0);
    crownHeight[i] = hNorm;

    const rHoriz = Math.hypot(x, z);
    const rNorm = THREE.MathUtils.clamp(rHoriz / Math.max(1e-5, maxRadius), 0.0, 1.0);
    crownAO[i] = THREE.MathUtils.clamp(0.32 + rNorm * 0.45 + hNorm * 0.35, 0.0, 1.0);

    // Blend surface normal with outward spherical canopy normal for velvety sunlit shading
    _sph.set(x, (y - crownCenterY) * 0.85, z);
    if (_sph.lengthSq() > 1e-10) {
      _sph.normalize();
      _n.set(norm.getX(i), norm.getY(i), norm.getZ(i));
      _n.lerp(_sph, normalBlend).normalize();
      norm.setXYZ(i, _n.x, _n.y, _n.z);
    }
  }

  g.setAttribute('aCrownHeight', new THREE.BufferAttribute(crownHeight, 1));
  g.setAttribute('aCrownAO', new THREE.BufferAttribute(crownAO, 1));
  norm.needsUpdate = true;
  return g;
}

/**
 * Builds a clean, tapered SlowRoads-style multi-tier pine conifer canopy using smooth LatheGeometry boughs
 * (pivot at y = 0 base, ZERO harsh flatShading cones).
 */
function createStylizedPineCanopyGeometry() {
  const tiers = [
    { y0: 0.0044, h: 0.0078, rBot: 0.0052, rMid: 0.0036 },
    { y0: 0.0094, h: 0.0072, rBot: 0.0043, rMid: 0.0029 },
    { y0: 0.0140, h: 0.0066, rBot: 0.0033, rMid: 0.0020 },
    { y0: 0.0180, h: 0.0058, rBot: 0.0022, rMid: 0.0011 },
  ];

  const parts = [];
  for (const t of tiers) {
    const profile = [
      new THREE.Vector2(0.0002, t.y0 + 0.0005),
      new THREE.Vector2(t.rBot * 0.86, t.y0),
      new THREE.Vector2(t.rBot, t.y0 + t.h * 0.14),
      new THREE.Vector2(t.rMid, t.y0 + t.h * 0.52),
      new THREE.Vector2(t.rMid * 0.45, t.y0 + t.h * 0.84),
      new THREE.Vector2(0.0002, t.y0 + t.h),
    ];
    const g = new THREE.LatheGeometry(profile, 12);
    parts.push(g);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return enrichStylizedFoliageGeometry(merged, 0.0142, 0.0044, 0.0238, 0.0052, 0.52);
}

/**
 * Builds a clean, sleek tapered SlowRoads cypress / tall alpine spruce silhouette
 * (replaces cartoon broccoli Icosahedron puffs with smooth organic LatheGeometry taper).
 */
function createStylizedDeciduousCanopyGeometry() {
  const profile = [
    new THREE.Vector2(0.0002, 0.0042),
    new THREE.Vector2(0.0024, 0.0046),
    new THREE.Vector2(0.0036, 0.0068),
    new THREE.Vector2(0.0039, 0.0098),
    new THREE.Vector2(0.0034, 0.0134),
    new THREE.Vector2(0.0027, 0.0168),
    new THREE.Vector2(0.0019, 0.0198),
    new THREE.Vector2(0.0010, 0.0222),
    new THREE.Vector2(0.0002, 0.0238),
  ];

  const g = new THREE.LatheGeometry(profile, 12);
  return enrichStylizedFoliageGeometry(g, 0.0136, 0.0042, 0.0238, 0.0039, 0.58);
}

/**
 * Type 3 Vegetation: Roadside Bush / Shrub Cluster (soft-shaded multi-lobe organic mound).
 */
function createStylizedBushGeometry() {
  const parts = [];
  const main = new THREE.SphereGeometry(0.0034, 10, 8);
  main.scale(1.18, 0.76, 1.12);
  main.translate(0, 0.0021, 0);
  parts.push(main);

  const sideA = new THREE.SphereGeometry(0.0025, 9, 7);
  sideA.scale(1.12, 0.72, 1.05);
  sideA.translate(0.0020, 0.0016, 0.0012);
  parts.push(sideA);

  const sideB = new THREE.SphereGeometry(0.0023, 9, 7);
  sideB.scale(1.08, 0.68, 1.10);
  sideB.translate(-0.0019, 0.0015, -0.0010);
  parts.push(sideB);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return enrichStylizedFoliageGeometry(merged, 0.0020, 0.0, 0.0046, 0.0048, 0.64);
}

/**
 * Type 4 Vegetation: Roadside Meadow Grass Tuft Cluster (5 fanned tapered blades).
 */
function createStylizedGrassTuftGeometry() {
  const parts = [];
  const bladeCount = 5;
  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI * 2 + 0.3;
    const blade = new THREE.ConeGeometry(0.00085, 0.0038, 4);
    blade.scale(1.0, 1.0, 0.35);
    blade.translate(0, 0.0018, 0);
    blade.rotateX(0.26);
    blade.rotateY(ang);
    parts.push(blade);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return enrichStylizedFoliageGeometry(merged, 0.0018, 0.0, 0.0038, 0.0024, 0.55);
}

/**
 * 3D Roadside Rock Outcrop / Boulder Geometry for steep hillside embankments.
 */
function createStylizedRockOutcropGeometry() {
  const g = new THREE.DodecahedronGeometry(0.0058, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.84 + 0.28 * Math.sin(x * 620.0 + z * 510.0) * Math.cos(y * 540.0);
    pos.setXYZ(i, x * 1.28 * n, Math.max(-0.0015, y * 0.74 * n) + 0.0018, z * 1.14 * n);
  }
  const out = g.index ? g.toNonIndexed() : g;
  out.computeVertexNormals();
  return out;
}

/**
 * Attaches smooth vertical ambient-gradient stylized foliage shading to a MeshStandardMaterial.
 * Gives trees dark cool shaded bases, warm sunlit crowns, and soft backlit rim lift.
 */
function attachStylizedFoliageShader(mat, cacheKey) {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aCrownHeight;
        attribute float aCrownAO;
        varying float vCrownH;
        varying float vCrownAO;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCrownH = aCrownHeight;
        vCrownAO = aCrownAO;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vCrownH;
        varying float vCrownAO;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Painterly vertical ambient gradient: cool deep-shaded undersides -> warm sunlit crown
        float gradT = smoothstep(0.0, 1.0, clamp(vCrownH * 0.74 + vCrownAO * 0.26, 0.0, 1.0));
        vec3 shadowTint = vec3(0.48, 0.54, 0.62);
        vec3 sunCrownTint = vec3(1.16, 1.13, 1.02);
        diffuseColor.rgb *= mix(shadowTint, sunCrownTint, gradT);`
      );
  };
  mat.needsUpdate = true;
}

/**
 * Builds the complete SlowRoads-style procedural sweeping-elevation racing world around `splineData`.
 */
export function buildSlowRoadsWorld(mapId = 'coast', splineData, scene, initialEnv = null) {
  const safeMapId = mapId || 'coast';
  const biome = BIOME_OVERRIDES[safeMapId] || BIOME_OVERRIDES.forest;
  const rootGroup = new THREE.Group();
  rootGroup.name = `SlowRoadsWorld_${safeMapId}`;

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

  const samples = splineData?.samples || [];
  const N = samples.length;
  const activeTrackId = String(splineData?.trackId || '');

  // Pre-tag all landmark exclusion zones ('startGrid', 'viaduct', 'tunnel', 'skybridge', 'bridge', 'overpass')
  // on splineData and samples[i].landmarkZone before any roadside props or vegetation are placed.
  tagSplineLandmarkZones(splineData, { trackId: activeTrackId, mapId: safeMapId });
  // All 11 tracks use smooth continuous 22.0m asphalt roads (Step 2A cut-road chasms & split ramps removed)
  if (splineData) {
    splineData.splitGapConfig = null;
    for (let i = 0; i < N; i++) {
      samples[i].isSplitGap = false;
      samples[i].gapChasmDrop = 0;
      samples[i].splitGapZone = null;
    }
  }
  // Step 2B: Smooth continuous-road banking / chicane features (no road holes)
  tagContinuousRoadSetPiece(splineData, { trackId: activeTrackId, mapId: safeMapId });
  const splitGapChasmDepthWu = 0;

  const mapDefault = getDefaultEnvironmentForMap(safeMapId, activeTrackId);
  let currentSeason = normalizeSeasonMode(initialEnv?.season || mapDefault.season);
  let currentTimeOfDay = normalizeTimeOfDayMode(initialEnv?.timeOfDay || mapDefault.timeOfDay);
  let currentWetness = 0.0;
  let isLowPower = false;

  // Strictly gate snow ONLY to actual Snow/Glacier tracks (sr-winter-dawn, sr-winter-day, or legacy canyon);
  // NEVER show snow caps on Spring, Summer, Autumn, Sunset, Dusk, Desert, City, or Night tracks!
  function isActualSnowTrack(seasonKey = currentSeason, todKey = currentTimeOfDay) {
    const todBucket = toLegacyTodBucket(normalizeTimeOfDayMode(todKey));
    if (safeMapId === 'canyon') return true;
    if (safeMapId === 'city' || safeMapId === 'desert' || safeMapId === 'coast') return false;
    if (todBucket === 'sunset' || todBucket === 'night') return false;
    if (activeTrackId === 'sr-winter-sunset' || activeTrackId === 'sr-winter-night') return false;
    return seasonKey === 'winter';
  }

  // Deterministic hill noise seed per map + per unique trackId so every circuit has distinct surrounding hills
  const MAP_SEEDS = {
    coast: { sx: 14.2, sz: 29.6 },
    city: { sx: 47.8, sz: 18.4 },
    canyon: { sx: 81.3, sz: 56.7 },
    drift: { sx: 95.1, sz: 12.9 },
    desert: { sx: 33.4, sz: 89.2 },
    forest: { sx: 62.7, sz: 43.5 },
  };
  const baseSeed = MAP_SEEDS[safeMapId] || MAP_SEEDS.forest;
  let trackHash = 0;
  const tidStr = String(splineData?.trackId || safeMapId);
  for (let i = 0; i < tidStr.length; i++) {
    trackHash = (Math.imul(trackHash, 31) + tidStr.charCodeAt(i)) | 0;
  }
  const seedCfg = {
    sx: baseSeed.sx + ((Math.abs(trackHash) % 97) * 0.73),
    sz: baseSeed.sz + ((Math.abs(trackHash >> 7) % 89) * 0.61),
  };

  // -------------------------------------------------------------------------
  // 1. TRACK BOUNDING BOX & HIGH-ACCURACY 2D SPATIAL HASH FOR ROAD DISTANCE
  // -------------------------------------------------------------------------
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minRoadY = Infinity;
  for (let i = 0; i < N; i++) {
    const p = samples[i].position;
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[2] < minZ) minZ = p[2];
    if (p[2] > maxZ) maxZ = p[2];
    if (p[1] < minRoadY) minRoadY = p[1];
  }
  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const spanX = Math.max(0.8, maxX - minX);
  const spanZ = Math.max(0.8, maxZ - minZ);
  const maxSpan = Math.max(spanX, spanZ);

  // Dense spatial hash with 2-cell padding so EVERY near-road query is 100% exact
  const CELL_SIZE = 0.070;
  const segGrid = new Map();
  const gridKey = (cx, cz) => `${cx},${cz}`;

  for (let i = 0; i < N; i++) {
    const p0 = samples[i].position;
    const p1 = samples[(i + 1) % N].position;
    const cx0 = Math.floor(Math.min(p0[0], p1[0]) / CELL_SIZE) - 2;
    const cx1 = Math.floor(Math.max(p0[0], p1[0]) / CELL_SIZE) + 2;
    const cz0 = Math.floor(Math.min(p0[2], p1[2]) / CELL_SIZE) - 2;
    const cz1 = Math.floor(Math.max(p0[2], p1[2]) / CELL_SIZE) + 2;
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const k = gridKey(cx, cz);
        let bucket = segGrid.get(k);
        if (!bucket) {
          bucket = [];
          segGrid.set(k, bucket);
        }
        bucket.push(i);
      }
    }
  }

  const _roadQueryOut = {
    dist: 999,
    halfW: 0.0305,
    roadY: BASE_GROUND_Y,
    signedLat: 0,
    bankY: 0,
    viaductFactor: 0,
    bridgeValleyFactor: 0,
    tunnelRidgeFactor: 0,
    gapChasmDrop: 0,
    step2BTerrainDrop: 0,
    landmarkZone: null,
  };

  function queryNearestRoad(x, z, out = _roadQueryOut) {
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    const bucket = segGrid.get(gridKey(cx, cz));

    let bestDistSq = Infinity;
    let bestHalfW = 0.0305;
    let bestRoadY = BASE_GROUND_Y;
    let bestSignedLat = 0;
    let bestBankY = 0;
    let bestViaduct = 0;
    let bestBridgeValley = 0;
    let bestTunnelRidge = 0;
    let bestGapChasmDrop = 0;
    let bestStep2BTerrainDrop = 0;
    let bestLandmarkZone = null;

    if (bucket && bucket.length > 0) {
      for (let b = 0; b < bucket.length; b++) {
        const idx = bucket[b];
        const s0 = samples[idx];
        const s1 = samples[(idx + 1) % N];
        const ax = s0.position[0];
        const az = s0.position[2];
        const bx = s1.position[0];
        const bz = s1.position[2];
        const abx = bx - ax;
        const abz = bz - az;
        const abLenSq = abx * abx + abz * abz;
        let t = 0.0;
        if (abLenSq > 1e-10) {
          t = Math.max(0.0, Math.min(1.0, ((x - ax) * abx + (z - az) * abz) / abLenSq));
        }
        const px = ax + abx * t;
        const pz = az + abz * t;
        const dx = x - px;
        const dz = z - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestHalfW = (s0.half_width_m || 0.0305) * (1.0 - t) + (s1.half_width_m || 0.0305) * t;
          bestRoadY = s0.position[1] * (1.0 - t) + s1.position[1] * t;
          bestViaduct = (s0.viaductFactor || 0) * (1.0 - t) + (s1.viaductFactor || 0) * t;
          bestBridgeValley = (s0.bridgeValleyFactor || 0) * (1.0 - t) + (s1.bridgeValleyFactor || 0) * t;
          bestTunnelRidge = (s0.tunnelRidgeFactor || 0) * (1.0 - t) + (s1.tunnelRidgeFactor || 0) * t;
          bestGapChasmDrop = (s0.gapChasmDrop || 0) * (1.0 - t) + (s1.gapChasmDrop || 0) * t;
          bestStep2BTerrainDrop = (s0.step2BTerrainDrop || 0) * (1.0 - t) + (s1.step2BTerrainDrop || 0) * t;
          bestLandmarkZone = s0.landmarkZone || s1.landmarkZone || null;
          const rx = s0.right[0] * (1.0 - t) + s1.right[0] * t;
          const ry = s0.right[1] * (1.0 - t) + s1.right[1] * t;
          const rz = s0.right[2] * (1.0 - t) + s1.right[2] * t;
          bestSignedLat = dx * rx + dz * rz;
          bestBankY = bestSignedLat * ry;
        }
      }
    } else {
      // Coarse scan for distant horizon hills outside road corridor
      const step = Math.max(1, Math.floor(N / 84));
      for (let i = 0; i < N; i += step) {
        const s0 = samples[i];
        const dx = x - s0.position[0];
        const dz = z - s0.position[2];
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestHalfW = s0.half_width_m || 0.0305;
          bestRoadY = s0.position[1];
          bestViaduct = s0.viaductFactor || 0;
          bestBridgeValley = s0.bridgeValleyFactor || 0;
          bestTunnelRidge = s0.tunnelRidgeFactor || 0;
          bestGapChasmDrop = s0.gapChasmDrop || 0;
          bestStep2BTerrainDrop = s0.step2BTerrainDrop || 0;
          bestLandmarkZone = s0.landmarkZone || null;
          bestSignedLat = dx * s0.right[0] + dz * s0.right[2];
          bestBankY = bestSignedLat * s0.right[1];
        }
      }
    }

    out.dist = Math.sqrt(bestDistSq);
    out.halfW = bestHalfW;
    out.roadY = bestRoadY;
    out.signedLat = bestSignedLat;
    out.bankY = bestBankY;
    out.viaductFactor = bestViaduct;
    out.bridgeValleyFactor = bestBridgeValley;
    out.tunnelRidgeFactor = bestTunnelRidge;
    out.gapChasmDrop = bestGapChasmDrop;
    out.step2BTerrainDrop = bestStep2BTerrainDrop;
    out.landmarkZone = bestLandmarkZone;
    return out;
  }

  // Coastal ocean water level (strictly below the coastal headland road!)
  const COAST_WATER_Y = Math.min(BASE_GROUND_Y - 0.012, minRoadY - 0.022);

  /**
   * Computes the pure rolling hillside elevation at (x, z) before road-trench carving.
   * Used consistently by the spline embankment outer rings, terrain grid, horizon skirt, and trees.
   */
  function sampleNaturalHillY(x, z, nearestRoadY = BASE_GROUND_Y + 0.03) {
    const broadHills = fbmHills(x * 0.92, z * 0.92, seedCfg.sx, seedCfg.sz);
    const mediumUndul = fbmHills(x * 2.15, z * 2.15, seedCfg.sx + 19.3, seedCfg.sz - 11.7);
    const fineRoll = fbmHills(x * 4.4, z * 4.4, seedCfg.sx - 7.1, seedCfg.sz + 23.4);

    // Gentle distant valley-to-ridge framing toward the horizon so distant silhouettes rise into mist
    const radialDist = Math.hypot(x - centerX, z - centerZ);
    const horizonRise =
      smoothstepJS(maxSpan * 0.56, maxSpan * 1.15 + 0.95, radialDist) *
      (safeMapId === 'canyon' ? 0.28 : 0.16);

    let hillY =
      nearestRoadY +
      broadHills * biome.hillAmp +
      mediumUndul * biome.ridgeAmp +
      fineRoll * 0.014 +
      horizonRise;

    // On Sunset Coast, carve a sweeping coastal ocean bay inside the center and toward the western sea horizon
    if (biome.hasOcean) {
      const bayCenterDist = Math.hypot(x - (centerX - 0.12), z - (centerZ + 0.04));
      const innerBayDip = (1.0 - smoothstepJS(0.18, 0.54, bayCenterDist)) * 0.145;
      const westSeaDip = smoothstepJS(-0.72, -1.35, x - centerX) * 0.16;
      hillY -= Math.max(innerBayDip, westSeaDip);
    }

    return hillY;
  }

  /**
   * Samples the terrain heightfield height at (x, z), STRICTLY depressed underneath the road
   * & inner shoulder corridor so terrain triangles can NEVER poke through the asphalt!
   */
  const SKY_GAUNTLET_ABYSS_DROP_WU = 0.0;

  function sampleTerrainGridY(x, z, qOut = null) {
    const q = queryNearestRoad(x, z, qOut || _roadQueryOut);
    const edgeDist = q.dist - q.halfW;
    const chasmFade = 1.0 - smoothstepJS(0.055, 0.145, Math.max(0.0, edgeDist));
    const valleyDrop =
      SKY_GAUNTLET_ABYSS_DROP_WU +
      (q.viaductFactor || 0) * 0.022 +
      (q.bridgeValleyFactor || 0) * 0.025 +
      (q.gapChasmDrop || 0) * splitGapChasmDepthWu * chasmFade +
      (q.step2BTerrainDrop || 0) * chasmFade;
    const tunnelLift =
      (q.tunnelRidgeFactor || 0) *
      0.026 *
      smoothstepJS(0.016, 0.055, edgeDist) *
      (1.0 - smoothstepJS(0.11, 0.24, edgeDist));
    const roadSurfaceY = q.roadY + q.bankY - valleyDrop;

    const TRENCH_OUT = 0.048;
    const BLEND_OUT = 0.112;
    const rawHill = sampleNaturalHillY(x, z, q.roadY - valleyDrop) + tunnelLift;

    if (edgeDist <= TRENCH_OUT) {
      return roadSurfaceY - 0.018;
    }

    if (edgeDist < BLEND_OUT) {
      const t = smoothstepJS(TRENCH_OUT, BLEND_OUT, edgeDist);
      const buriedY = roadSurfaceY - 0.018;
      const embTarget = roadSurfaceY - 0.0005 + (rawHill - (roadSurfaceY - 0.0005)) * smoothstepJS(0.014, BLEND_OUT, edgeDist);
      return buriedY * (1.0 - t) + embTarget * t;
    }

    return rawHill;
  }

  // Helper to get the true visible ground elevation outside the road shoulders (for planting trees cleanly)
  function sampleVisibleGroundY(x, z, qOut = null) {
    const q = queryNearestRoad(x, z, qOut || _roadQueryOut);
    const edgeDist = q.dist - q.halfW;
    const chasmFade = 1.0 - smoothstepJS(0.055, 0.145, Math.max(0.0, edgeDist));
    const valleyDrop =
      SKY_GAUNTLET_ABYSS_DROP_WU +
      (q.viaductFactor || 0) * 0.022 +
      (q.bridgeValleyFactor || 0) * 0.025 +
      (q.gapChasmDrop || 0) * splitGapChasmDepthWu * chasmFade +
      (q.step2BTerrainDrop || 0) * chasmFade;
    const tunnelLift =
      (q.tunnelRidgeFactor || 0) *
      0.026 *
      smoothstepJS(0.016, 0.055, edgeDist) *
      (1.0 - smoothstepJS(0.11, 0.24, edgeDist));
    const roadSurfaceY = q.roadY + q.bankY - valleyDrop;
    const rawHill = sampleNaturalHillY(x, z, q.roadY - valleyDrop) + tunnelLift;
    if (edgeDist <= 0.112) {
      const embBlend = smoothstepJS(0.012, 0.095, edgeDist);
      return roadSurfaceY - 0.0005 + (rawHill - (roadSurfaceY - 0.0005)) * embBlend;
    }
    return rawHill;
  }

  // -------------------------------------------------------------------------
  // 2. UNIFIED PAINTERLY TERRAIN SHADER (Shared by Terrain Grid + Embankments + Horizon Skirt)
  //    Strictly biome-accurate distant mountain colors & zero fake white snow caps on non-snow tracks!
  // -------------------------------------------------------------------------
  function computeBiomeSeasonPalette(seasonKey = currentSeason, todKey = currentTimeOfDay) {
    const todBucket = toLegacyTodBucket(normalizeTimeOfDayMode(todKey));
    const snowActive = isActualSnowTrack(seasonKey, todBucket);
    const effSeasonKey = snowActive ? 'winter' : seasonKey === 'winter' ? 'autumn' : seasonKey;
    const sPal = SEASON_PALETTES[effSeasonKey] || SEASON_PALETTES.summer;

    // 1. Night tracks: Dark midnight-blue city & mountain silhouettes
    if (todBucket === 'night' || (safeMapId === 'city' && !snowActive)) {
      return {
        grassA: new THREE.Color(0x0a1526),
        grassB: new THREE.Color(0x10213b),
        grassDry: new THREE.Color(0x142847),
        dirt: new THREE.Color(0x132036),
        cliff: new THREE.Color(0x162a4a),
        peak: new THREE.Color(0x0c1930),
        snowMix: 0.0,
      };
    }

    // 2. Sunset / Dusk tracks (and Desert Canyon): Warm golden-terracotta peaks & sienna ridges
    if (todBucket === 'sunset' || safeMapId === 'desert') {
      const isDesert = safeMapId === 'desert';
      return {
        grassA: new THREE.Color(isDesert ? 0x6e351a : 0x3b4d24),
        grassB: new THREE.Color(isDesert ? 0x994922 : 0x6e5426),
        grassDry: new THREE.Color(0xa65426),
        dirt: new THREE.Color(0x693a22),
        cliff: new THREE.Color(0x823b1e),
        peak: new THREE.Color(0xb85226),
        snowMix: 0.0,
      };
    }

    // 3. Actual Snow / Glacier tracks (Winter Dawn & Winter Day)
    if (snowActive) {
      return {
        grassA: sPal.grassA.clone(),
        grassB: sPal.grassB.clone(),
        grassDry: sPal.grassDry.clone(),
        dirt: sPal.dirt.clone(),
        cliff: sPal.cliff.clone(),
        peak: sPal.peak.clone(),
        snowMix: 1.0,
      };
    }

    // 4. Spring / Summer / Autumn Day & Dawn tracks: Lush deep greens and forested ridges
    const bWeight = biome.terrainBlend;
    return {
      grassA: sPal.grassA.clone().lerp(biome.grassA, bWeight),
      grassB: sPal.grassB.clone().lerp(biome.grassB, bWeight),
      grassDry: sPal.grassDry.clone().lerp(biome.grassB, bWeight * 0.55),
      dirt: sPal.dirt.clone(),
      cliff: sPal.cliff.clone().lerp(biome.cliff, Math.max(0.35, bWeight)),
      peak: (sPal.peak || sPal.grassA).clone().lerp(biome.peak || biome.grassA, bWeight),
      snowMix: 0.0,
    };
  }

  const initTerrainPal = computeBiomeSeasonPalette(currentSeason, currentTimeOfDay);
  const terrainUniforms = {
    uGrassA: { value: initTerrainPal.grassA.clone() },
    uGrassB: { value: initTerrainPal.grassB.clone() },
    uGrassDry: { value: initTerrainPal.grassDry.clone() },
    uDirtCol: { value: initTerrainPal.dirt.clone() },
    uCliffCol: { value: initTerrainPal.cliff.clone() },
    uPeakCol: { value: initTerrainPal.peak.clone() },
    uSnowMix: { value: initTerrainPal.snowMix },
    uWetness: { value: currentWetness },
  };

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14,
    })
  );
  terrainMat.customProgramCacheKey = () => 'slowroads-terrain-painterly-v3';
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassA = terrainUniforms.uGrassA;
    shader.uniforms.uGrassB = terrainUniforms.uGrassB;
    shader.uniforms.uGrassDry = terrainUniforms.uGrassDry;
    shader.uniforms.uDirtCol = terrainUniforms.uDirtCol;
    shader.uniforms.uCliffCol = terrainUniforms.uCliffCol;
    shader.uniforms.uPeakCol = terrainUniforms.uPeakCol;
    shader.uniforms.uSnowMix = terrainUniforms.uSnowMix;
    shader.uniforms.uWetness = terrainUniforms.uWetness;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aRoadEdgeDist;
        attribute float aElevNorm;
        varying vec3 vSrWorldPos;
        varying vec3 vSrWorldNormal;
        varying float vSrRoadEdgeDist;
        varying float vSrElevNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vSrWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vSrRoadEdgeDist = aRoadEdgeDist;
        vSrElevNorm = aElevNorm;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGrassA;
        uniform vec3 uGrassB;
        uniform vec3 uGrassDry;
        uniform vec3 uDirtCol;
        uniform vec3 uCliffCol;
        uniform vec3 uPeakCol;
        uniform float uSnowMix;
        uniform float uWetness;
        varying vec3 vSrWorldPos;
        varying vec3 vSrWorldNormal;
        varying float vSrRoadEdgeDist;
        varying float vSrElevNorm;

        float srHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float srNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = srHash(i);
          float b = srHash(i + vec2(1.0, 0.0));
          float c = srHash(i + vec2(0.0, 1.0));
          float d = srHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wp = vSrWorldPos.xz;
        float camDist = length(vViewPosition);

        // Smooth painterly hillside meadow fields (NO harsh high-frequency pixel shimmer!)
        float broadField = srNoise(wp * 2.1) * 0.65 + srNoise(wp * 5.4) * 0.35;
        float midContour = srNoise(wp * 14.0);
        // Gentle close-up turf texture that dissolves smoothly with distance
        float nearFade = 1.0 - smoothstep(0.06, 0.32, camDist);
        float nearTurf = (srNoise(wp * 42.0) - 0.5) * 0.14 * nearFade;

        vec3 meadowCol = mix(uGrassA, uGrassB, smoothstep(0.24, 0.78, broadField));
        meadowCol = mix(meadowCol, uGrassDry, smoothstep(0.45, 0.88, midContour) * 0.36);
        meadowCol *= (1.0 + nearTurf);

        // Clean warm gravel/earth shoulder verge immediately hugging the asphalt bevel
        float vergeMask = 1.0 - smoothstep(0.001, 0.009 + midContour * 0.004, vSrRoadEdgeDist);
        vec3 vergeCol = uDirtCol * (0.94 + nearTurf * 0.8);
        vec3 baseCol = mix(meadowCol, vergeCol, vergeMask * 0.78);

        // Soft stratified rock faces on steeper mountain/canyon slopes
        float slope = 1.0 - clamp(vSrWorldNormal.y, 0.0, 1.0);
        float strata = 0.88 + 0.12 * sin(vSrWorldPos.y * 125.0 + broadField * 4.0);
        float rockMask = smoothstep(0.20, 0.48, slope + (midContour - 0.5) * 0.06);
        vec3 rockCol = uCliffCol * strata;
        baseCol = mix(baseCol, rockCol, rockMask * 0.76);

        // Biome-accurate distant mountain ridge & peak shading (lush green in Spring/Summer,
        // warm golden-terracotta at Sunset/Dusk, dark midnight-blue at Night — ZERO fake snow caps!)
        float peakMask = smoothstep(0.32, 0.88, vSrElevNorm + (broadField - 0.5) * 0.16) * (1.0 - vergeMask);
        baseCol = mix(baseCol, uPeakCol * (0.90 + 0.16 * broadField), peakMask * 0.74);

        // Winter snow blanket strictly on actual Snow/Glacier tracks (uSnowMix > 0.01)
        if (uSnowMix > 0.01) {
          float snowCover = smoothstep(0.06, 0.32, 1.0 - slope * 1.48 + (broadField - 0.32) * 0.32);
          vec3 snowCol = mix(vec3(0.80, 0.86, 0.93), vec3(0.96, 0.98, 1.0), 0.58 + 0.25 * broadField);
          baseCol = mix(baseCol, snowCol, snowCover * uSnowMix * (1.0 - vergeMask * 0.28));
        }

        // Subtle darkening when wet
        baseCol *= (1.0 - uWetness * 0.20);
        diffuseColor.rgb = baseCol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.78, uSnowMix * 0.50);
        roughnessFactor = mix(roughnessFactor, 0.50, uWetness * 0.62);`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        // Suppress dielectric Fresnel white sky-glare on distant mountain crests so non-snow hills never look white-capped
        material.specularColor *= 0.14;`
      );
  };

  // -------------------------------------------------------------------------
  // 3. SURROUNDING ROLLING HILLS TERRAIN GRID (Strictly Depressed Under Road!)
  // -------------------------------------------------------------------------
  const terrainExtent = maxSpan + 2.85;
  const GRID_SEG = 208;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainExtent, terrainExtent, GRID_SEG, GRID_SEG));
  terrainGeo.rotateX(-Math.PI / 2);

  const tPos = terrainGeo.attributes.position;
  const vCount = tPos.count;
  const roadEdgeDistArr = new Float32Array(vCount);
  const elevNormArr = new Float32Array(vCount);

  const qLocal = { dist: 0, halfW: 0.0305, roadY: BASE_GROUND_Y, signedLat: 0, bankY: 0 };
  for (let i = 0; i < vCount; i++) {
    const vx = tPos.getX(i) + centerX;
    const vz = tPos.getZ(i) + centerZ;
    const vy = sampleTerrainGridY(vx, vz, qLocal);
    tPos.setXYZ(i, vx, vy, vz);
    roadEdgeDistArr[i] = Math.max(0.0, qLocal.dist - qLocal.halfW);
    elevNormArr[i] = THREE.MathUtils.clamp((vy - BASE_GROUND_Y + 0.05) / 0.32, 0.0, 1.0);
  }
  terrainGeo.setAttribute('aRoadEdgeDist', new THREE.BufferAttribute(roadEdgeDistArr, 1));
  terrainGeo.setAttribute('aElevNorm', new THREE.BufferAttribute(elevNormArr, 1));
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'SlowRoadsRollingTerrain';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  rootGroup.add(terrainMesh);

  // Outer Distant Horizon Mountain Ring (extends from terrain edge out to radius 4.4 so hills dissolve into fog seamlessly!)
  const innerSkirtR = terrainExtent * 0.48;
  const outerSkirtR = innerSkirtR + 2.65;
  const skirtRings = 16;
  const skirtSectors = 96;
  const skirtVertCount = (skirtRings + 1) * (skirtSectors + 1);
  const skirtPos = new Float32Array(skirtVertCount * 3);
  const skirtEdgeDist = new Float32Array(skirtVertCount);
  const skirtElevNorm = new Float32Array(skirtVertCount);
  const skirtIdx = [];

  for (let r = 0; r <= skirtRings; r++) {
    const tR = r / skirtRings;
    const rad = innerSkirtR + (outerSkirtR - innerSkirtR) * (tR * tR * 0.65 + tR * 0.35);
    for (let s = 0; s <= skirtSectors; s++) {
      const ang = (s / skirtSectors) * Math.PI * 2;
      const vx = centerX + Math.cos(ang) * rad;
      const vz = centerZ + Math.sin(ang) * rad;
      const vy = sampleNaturalHillY(vx, vz, BASE_GROUND_Y + 0.04) - (r === 0 ? 0.008 : 0.0);
      const vi = r * (skirtSectors + 1) + s;
      skirtPos[vi * 3 + 0] = vx;
      skirtPos[vi * 3 + 1] = vy;
      skirtPos[vi * 3 + 2] = vz;
      skirtEdgeDist[vi] = 1.0;
      skirtElevNorm[vi] = THREE.MathUtils.clamp((vy - BASE_GROUND_Y + 0.05) / 0.36, 0.0, 1.0);

      if (r < skirtRings && s < skirtSectors) {
        const a = vi;
        const b = vi + 1;
        const c = vi + (skirtSectors + 1);
        const d = c + 1;
        skirtIdx.push(a, b, c);
        skirtIdx.push(b, d, c);
      }
    }
  }

  const skirtGeo = trackGeo(new THREE.BufferGeometry());
  skirtGeo.setAttribute('position', new THREE.BufferAttribute(skirtPos, 3));
  skirtGeo.setAttribute('aRoadEdgeDist', new THREE.BufferAttribute(skirtEdgeDist, 1));
  skirtGeo.setAttribute('aElevNorm', new THREE.BufferAttribute(skirtElevNorm, 1));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();

  const skirtMesh = new THREE.Mesh(skirtGeo, terrainMat);
  skirtMesh.name = 'SlowRoadsHorizonHills';
  skirtMesh.receiveShadow = false;
  skirtMesh.castShadow = false;
  rootGroup.add(skirtMesh);

  // -------------------------------------------------------------------------
  // 4. DEDICATED SPLINE-EXTRUDED GRASS SHOULDER EMBANKMENT RIBBON (Both Sides)
  //    Watertight lock from asphalt bevel out onto rolling hills -> ZERO clipping!
  // -------------------------------------------------------------------------
  const embOffsets = [-0.0012, 0.0042, 0.016, 0.038, 0.078, 0.125];
  const embBlends = [0.0, 0.0, 0.20, 0.56, 0.92, 1.0];
  const embDips = [-0.00055, -0.00045, -0.00018, 0.0, 0.0002, -0.0045];
  const EMB_COLS = embOffsets.length;
  const embGeos = [];

  for (const side of [-1, 1]) {
    const posArr = new Float32Array((N + 1) * EMB_COLS * 3);
    const edgeArr = new Float32Array((N + 1) * EMB_COLS);
    const elevArr = new Float32Array((N + 1) * EMB_COLS);
    const idxArr = [];

    for (let i = 0; i <= N; i++) {
      const s = samples[i % N];
      const hw = s.half_width_m || 0.0305;
      const px = s.position[0];
      const py = s.position[1];
      const pz = s.position[2];
      const rx = s.right[0];
      const ry = s.right[1];
      const rz = s.right[2];
      const nx = s.normal[0];
      const ny = s.normal[1];
      const nz = s.normal[2];

      // Exact edge point at road bevel anchor
      const edgeX = px + rx * (side * hw);
      const edgeY = py + ry * (side * hw);
      const edgeZ = pz + rz * (side * hw);

      // Horizontal outward direction perpendicular to spline
      const hLen = Math.max(1e-5, Math.hypot(rx, rz));
      const hRx = (rx / hLen) * side;
      const hRz = (rz / hLen) * side;

      for (let c = 0; c < EMB_COLS; c++) {
        const vi = i * EMB_COLS + c;
        const off = embOffsets[c];
        let vx;
        let vy;
        let vz;

        const vDrop =
          (s.viaductFactor || 0) * 0.022 +
          (s.bridgeValleyFactor || 0) * 0.025 +
          (s.gapChasmDrop || 0) * splitGapChasmDepthWu +
          (s.step2BTerrainDrop || 0);
        if (c <= 1) {
          // Inner verge stations sit flush at the road edge (unless depressed for a bridge/viaduct)
          const lat = side * (hw + off);
          vx = px + rx * lat + nx * embDips[c];
          vy = py + ry * lat + ny * embDips[c] - vDrop;
          vz = pz + rz * lat + nz * embDips[c];
        } else {
          vx = edgeX + hRx * off;
          vz = edgeZ + hRz * off;
          const tLift =
            (s.tunnelRidgeFactor || 0) *
            0.026 *
            smoothstepJS(0.014, 0.055, off) *
            (1.0 - smoothstepJS(0.11, 0.24, off));
          const naturalY = sampleNaturalHillY(vx, vz, py - vDrop) + tLift;
          const anchorY = edgeY - 0.00055 - vDrop;
          let blendedY = anchorY + (naturalY - anchorY) * embBlends[c] + embDips[c];

          if (c === 2 && (s.tunnelRidgeFactor || 0) < 0.05) {
            blendedY = Math.min(blendedY, edgeY - vDrop + 0.0032);
          }

          const qSafe = queryNearestRoad(vx, vz, qLocal);
          if (qSafe.dist < qSafe.halfW + 0.018) {
            const safeDrop =
              SKY_GAUNTLET_ABYSS_DROP_WU +
              (qSafe.viaductFactor || 0) * 0.022 +
              (qSafe.bridgeValleyFactor || 0) * 0.025;
            blendedY = Math.min(blendedY, qSafe.roadY + qSafe.bankY - 0.006 - safeDrop);
          }
          vy = blendedY;
        }

        posArr[vi * 3 + 0] = vx;
        posArr[vi * 3 + 1] = vy;
        posArr[vi * 3 + 2] = vz;
        edgeArr[vi] = Math.max(0.0, off);
        elevArr[vi] = THREE.MathUtils.clamp((vy - BASE_GROUND_Y + 0.05) / 0.32, 0.0, 1.0);
      }

      if (i < N) {
        for (let c = 0; c < EMB_COLS - 1; c++) {
          const a = i * EMB_COLS + c;
          const b = a + 1;
          const d = (i + 1) * EMB_COLS + c;
          const e = d + 1;
          // Verified right-handed CCW upward-facing winding (right x tangent = +normal):
          // side === +1: b-a = +right, d-a = +tangent -> (a,b,d) has normal +right x +tangent = +Y
          // side === -1: b-a = -right, d-a = +tangent -> (a,d,b) has normal +tangent x -right = +Y
          if (side === 1) {
            idxArr.push(a, b, d);
            idxArr.push(b, e, d);
          } else {
            idxArr.push(a, d, b);
            idxArr.push(b, d, e);
          }
        }
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    g.setAttribute('aRoadEdgeDist', new THREE.BufferAttribute(edgeArr, 1));
    g.setAttribute('aElevNorm', new THREE.BufferAttribute(elevArr, 1));
    g.setIndex(idxArr);
    g.computeVertexNormals();
    embGeos.push(g);
  }

  const mergedEmbankmentGeo = trackGeo(mergeGeometries(embGeos, false));
  for (const g of embGeos) g.dispose();
  const embankmentMesh = new THREE.Mesh(mergedEmbankmentGeo, terrainMat);
  embankmentMesh.name = 'SlowRoadsRoadEmbankment';
  embankmentMesh.receiveShadow = true;
  embankmentMesh.castShadow = false;
  embankmentMesh.renderOrder = 1;
  rootGroup.add(embankmentMesh);

  // -------------------------------------------------------------------------
  // 5. HIGH-RESOLUTION BEVELED DARK SATIN ASPHALT ROAD RIBBON
  // -------------------------------------------------------------------------
  const crossOffsets = [-1.07, -1.00, -0.94, -0.45, 0.45, 0.94, 1.00, 1.07];
  const crossU = [0.0, 0.06, 0.09, 0.30, 0.70, 0.91, 0.94, 1.0];
  const crossLift = [-0.00055, -0.00005, -0.00001, 0.0, 0.0, -0.00001, -0.00005, -0.00055];
  const COLS = crossOffsets.length;

  const roadPositions = new Float32Array((N + 1) * COLS * 3);
  const roadNormals = new Float32Array((N + 1) * COLS * 3);
  const roadUvs = new Float32Array((N + 1) * COLS * 2);
  const roadIndices = [];

  const vTileLen = 0.056; // crisp ~25m tile repeat along sweeping highway
  let accDist = 0.0;

  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    if (i > 0) {
      const prev = samples[(i - 1) % N];
      accDist += Math.hypot(
        s.position[0] - prev.position[0],
        s.position[1] - prev.position[1],
        s.position[2] - prev.position[2]
      );
    }
    const hw = s.half_width_m || 0.0305;
    const px = s.position[0];
    const py = s.position[1];
    const pz = s.position[2];
    const rx = s.right[0];
    const ry = s.right[1];
    const rz = s.right[2];
    const nx = s.normal[0];
    const ny = s.normal[1];
    const nz = s.normal[2];
    const vCoord = accDist / vTileLen;

    for (let c = 0; c < COLS; c++) {
      const vIdx = i * COLS + c;
      const lat = crossOffsets[c] * hw;
      const lift = crossLift[c];
      roadPositions[vIdx * 3 + 0] = px + rx * lat + nx * lift;
      roadPositions[vIdx * 3 + 1] = py + ry * lat + ny * lift;
      roadPositions[vIdx * 3 + 2] = pz + rz * lat + nz * lift;

      roadNormals[vIdx * 3 + 0] = nx;
      roadNormals[vIdx * 3 + 1] = ny;
      roadNormals[vIdx * 3 + 2] = nz;

      roadUvs[vIdx * 2 + 0] = crossU[c];
      roadUvs[vIdx * 2 + 1] = vCoord;
    }

    if (i < N && !s.isSplitGap) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = i * COLS + c;
        const b = a + 1;
        const d = (i + 1) * COLS + c;
        const e = d + 1;
        // Verified CCW upward-facing winding: (b - a) x (d - a) = (+right) x (+tangent) = +normal (+Y)!
        roadIndices.push(a, b, d);
        roadIndices.push(b, e, d);
      }
    }
  }

  const roadGeo = trackGeo(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('normal', new THREE.BufferAttribute(roadNormals, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeBoundingSphere();

  const asphaltTex = trackTex(createSlowRoadsAsphaltTexture(biome.hasHighwayLights));
  const roadTodCode = (tod) => {
    const b = toLegacyTodBucket(normalizeTimeOfDayMode(tod));
    return b === 'dawn' ? 1.0 : b === 'sunset' ? 2.0 : b === 'night' ? 3.0 : 0.0;
  };
  const roadUniforms = {
    uSnowMix: terrainUniforms.uSnowMix,
    uWetness: terrainUniforms.uWetness,
    uRoadTodMode: { value: roadTodCode(currentTimeOfDay) },
  };

  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: biome.hasHighwayLights ? 0.32 : 0.36,
      metalness: biome.hasHighwayLights ? 0.16 : 0.12,
      envMapIntensity: biome.hasHighwayLights ? 1.25 : 1.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  roadMat.customProgramCacheKey = () => 'slowroads-asphalt-glossy-sunlit-v7';
  roadMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowMix = roadUniforms.uSnowMix;
    shader.uniforms.uWetness = roadUniforms.uWetness;
    shader.uniforms.uRoadTodMode = roadUniforms.uRoadTodMode;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSrRoadUv;\nvarying vec3 vSrRoadWPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSrRoadUv = uv;\nvSrRoadWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSnowMix;
        uniform float uWetness;
        uniform float uRoadTodMode;
        varying vec2 vSrRoadUv;
        varying vec3 vSrRoadWPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Time-of-Day Calibrated Highway Asphalt Specular Sheen & Night Illuminated Lane Markings:
        vec3 roadViewDir = normalize(cameraPosition - vSrRoadWPos);
        float grazingFresnel = pow(1.0 - clamp(abs(roadViewDir.y), 0.0, 1.0), 2.15);
        vec3 sunDirApprox =
          uRoadTodMode > 2.5
            ? normalize(vec3(0.35, 0.52, -0.78))
            : uRoadTodMode > 1.5
            ? normalize(vec3(-0.85, 0.17, 0.50))
            : uRoadTodMode > 0.5
            ? normalize(vec3(-0.78, 0.24, -0.58))
            : normalize(vec3(0.45, 0.52, -0.72));
        vec3 halfVec = normalize(roadViewDir + sunDirApprox);
        float sunForwardRibbon = pow(max(0.0, halfVec.y), 14.0) * (0.45 + 0.55 * grazingFresnel);
        float centerCrownGlow = 1.0 - smoothstep(0.0, 0.44, abs(vSrRoadUv.x - 0.5));
        float laneTrackL = min(abs(vSrRoadUv.x - 0.185), abs(vSrRoadUv.x - 0.39));
        float laneTrackR = min(abs(vSrRoadUv.x - 0.61), abs(vSrRoadUv.x - 0.815));
        float polishedRutMask = 1.0 - smoothstep(0.0, 0.085, min(laneTrackL, laneTrackR));

        // 0=Day (strong silver-grey asphalt speculars), 1=Dawn (soft peach-slate),
        // 2=Sunset (warm golden-amber reflections), 3=Night (cool moonlit indigo rim)
        vec3 grazingTint =
          uRoadTodMode > 2.5
            ? vec3(0.12, 0.20, 0.34)
            : uRoadTodMode > 1.5
            ? vec3(0.44, 0.25, 0.12)
            : uRoadTodMode > 0.5
            ? vec3(0.28, 0.27, 0.30)
            : vec3(0.30, 0.34, 0.40);
        vec3 ribbonTint =
          uRoadTodMode > 2.5
            ? vec3(0.18, 0.28, 0.46)
            : uRoadTodMode > 1.5
            ? vec3(0.54, 0.32, 0.15)
            : uRoadTodMode > 0.5
            ? vec3(0.34, 0.30, 0.28)
            : vec3(0.38, 0.40, 0.44);

        vec3 sunlitSkySheen =
          grazingTint * (grazingFresnel * (0.55 + 0.45 * polishedRutMask) + centerCrownGlow * 0.20) +
          ribbonTint * sunForwardRibbon * (0.45 + 0.55 * polishedRutMask);
        diffuseColor.rgb += sunlitSkySheen;

        // NIGHT MODE: Crisp illuminated road lane markings (reflective white/cyan-tinted paint lines)
        if (uRoadTodMode > 2.5) {
          float roadLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          float laneLineMask = smoothstep(0.54, 0.82, roadLuma);
          diffuseColor.rgb += vec3(0.46, 0.54, 0.64) * laneLineMask;
        }

        // Subtle periodic overhead gantry / bridge truss shadow bands sweeping across the sunlit asphalt
        float bridgeCycle = fract(vSrRoadUv.y * 0.25);
        float bridgeEnvelope = smoothstep(0.42, 0.47, bridgeCycle) * (1.0 - smoothstep(0.53, 0.58, bridgeCycle));
        float trussStruts = 0.5 + 0.5 * cos(vSrRoadUv.y * 62.83185 + (vSrRoadUv.x - 0.5) * 3.2);
        float overheadShadow = bridgeEnvelope * (0.14 + 0.12 * smoothstep(0.35, 0.75, trussStruts));
        diffuseColor.rgb *= (1.0 - overheadShadow);

        // Clean satin asphalt with winter frost dusting on outer shoulders & center median
        if (uSnowMix > 0.01) {
          float edgeBand = max(smoothstep(0.18, 0.02, vSrRoadUv.x), smoothstep(0.82, 0.98, vSrRoadUv.x));
          float centerFrost = (1.0 - smoothstep(0.0, 0.09, abs(vSrRoadUv.x - 0.5))) * 0.42;
          float laneClearL = min(abs(vSrRoadUv.x - 0.19), abs(vSrRoadUv.x - 0.395));
          float laneClearR = min(abs(vSrRoadUv.x - 0.605), abs(vSrRoadUv.x - 0.81));
          float wheelTrackClear = smoothstep(0.035, 0.12, min(laneClearL, laneClearR));
          float snowMask = clamp((edgeBand + centerFrost * wheelTrackClear) * uSnowMix, 0.0, 0.88);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), snowMask);
        }
        diffuseColor.rgb *= (1.0 - uWetness * 0.20);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Glossy specular tire-wear track sheen (~0.22-0.32 roughness) + icy wheel-rut reflection in Winter + wet-road response
        float laneClearL = min(abs(vSrRoadUv.x - 0.185), abs(vSrRoadUv.x - 0.39));
        float laneClearR = min(abs(vSrRoadUv.x - 0.61), abs(vSrRoadUv.x - 0.815));
        float tireWearSheen = 1.0 - smoothstep(0.0, 0.085, min(laneClearL, laneClearR));
        roughnessFactor = mix(roughnessFactor, 0.22, tireWearSheen * 0.76);
        if (uSnowMix > 0.01) {
          roughnessFactor = mix(roughnessFactor, 0.18, tireWearSheen * uSnowMix * 0.65);
        }
        roughnessFactor = mix(roughnessFactor, 0.14, uWetness * 0.82);`
      );
  };

  applyAsphaltSheen(roadMat, 'slowroads_asphalt_lc26');
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.name = 'SlowRoadsAsphaltRoad';
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  roadMesh.renderOrder = 2;
  rootGroup.add(roadMesh);

  // -------------------------------------------------------------------------
  // 5B. 1.5m TEXTURED BROWN DIRT / GRAVEL ROADSIDE SHOULDERS (BOTH OUTER EDGES)
  //     Sits strictly between the 18.0m asphalt edge and the outer guardrails
  //     (0.0052 world units = ~1.53m width) on all open non-bridge/non-tunnel spans.
  // -------------------------------------------------------------------------
  {
    const dirtPos = [];
    const dirtNorm = [];
    const dirtUv = [];
    const dirtIndices = [];
    let dirtVertOffset = 0;

    // 4 cross-profile stations from asphalt outer bevel -> 1.5m flat gravel shoulder -> outer verge lip
    const dOffsets = [-0.00025, 0.0014, 0.00515, 0.0060];
    const dLifts = [-0.00018, -0.00012, -0.00020, -0.00072];
    const dUs = [0.0, 0.25, 0.90, 1.0];
    const D_COLS = dOffsets.length;
    const dirtVTile = 0.024;

    const sampleHasDirtShoulder = (s) =>
      !s.isTunnel &&
      !s.isSplitGap &&
      !s.noDirtShoulder &&
      s.landmarkZone !== 'tunnel' &&
      s.landmarkZone !== 'viaduct' &&
      s.landmarkZone !== 'bridge' &&
      s.landmarkZone !== 'split_gap' &&
      (s.viaductFactor || 0) <= 0.04 &&
      (s.bridgeValleyFactor || 0) <= 0.04;

    // Precompute cumulative distance for crisp continuous gravel UV tiling
    const cumDist = new Float32Array(N + 1);
    for (let i = 1; i <= N; i++) {
      const sPrev = samples[(i - 1) % N];
      const sCur = samples[i % N];
      cumDist[i] =
        cumDist[i - 1] +
        Math.hypot(
          sCur.position[0] - sPrev.position[0],
          sCur.position[1] - sPrev.position[1],
          sCur.position[2] - sPrev.position[2]
        );
    }

    for (const side of [-1, 1]) {
      for (let i = 0; i < N; i++) {
        const s0 = samples[i];
        const s1 = samples[(i + 1) % N];
        if (!sampleHasDirtShoulder(s0) || !sampleHasDirtShoulder(s1)) continue;

        const hw0 = s0.half_width_m || 0.0305;
        const hw1 = s1.half_width_m || 0.0305;
        const v0 = cumDist[i] / dirtVTile;
        const v1 = cumDist[i + 1] / dirtVTile;

        for (let c = 0; c < D_COLS; c++) {
          const lat0 = side * (hw0 + dOffsets[c]);
          dirtPos.push(
            s0.position[0] + s0.right[0] * lat0 + s0.normal[0] * dLifts[c],
            s0.position[1] + s0.right[1] * lat0 + s0.normal[1] * dLifts[c],
            s0.position[2] + s0.right[2] * lat0 + s0.normal[2] * dLifts[c]
          );
          dirtNorm.push(s0.normal[0], s0.normal[1], s0.normal[2]);
          dirtUv.push(dUs[c], v0);
        }
        for (let c = 0; c < D_COLS; c++) {
          const lat1 = side * (hw1 + dOffsets[c]);
          dirtPos.push(
            s1.position[0] + s1.right[0] * lat1 + s1.normal[0] * dLifts[c],
            s1.position[1] + s1.right[1] * lat1 + s1.normal[1] * dLifts[c],
            s1.position[2] + s1.right[2] * lat1 + s1.normal[2] * dLifts[c]
          );
          dirtNorm.push(s1.normal[0], s1.normal[1], s1.normal[2]);
          dirtUv.push(dUs[c], v1);
        }

        for (let c = 0; c < D_COLS - 1; c++) {
          const a = dirtVertOffset + c;
          const b = a + 1;
          const d = dirtVertOffset + D_COLS + c;
          const e = d + 1;
          if (side === 1) {
            dirtIndices.push(a, b, d, b, e, d);
          } else {
            dirtIndices.push(a, d, b, b, d, e);
          }
        }
        dirtVertOffset += D_COLS * 2;
      }
    }

    if (dirtIndices.length > 0) {
      const dirtGeo = trackGeo(new THREE.BufferGeometry());
      dirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(dirtPos, 3));
      dirtGeo.setAttribute('normal', new THREE.Float32BufferAttribute(dirtNorm, 3));
      dirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(dirtUv, 2));
      dirtGeo.setIndex(dirtIndices);
      dirtGeo.computeBoundingSphere();

      const dirtTex = trackTex(createDirtGravelShoulderTexture(safeMapId === 'desert'));
      const dirtMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: dirtTex,
          roughness: 0.92,
          metalness: 0.02,
          envMapIntensity: 0.34,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      dirtMat.customProgramCacheKey = () => 'slowroads-dirt-shoulder-v1';
      dirtMat.onBeforeCompile = (shader) => {
        shader.uniforms.uSnowMix = terrainUniforms.uSnowMix;
        shader.uniforms.uWetness = terrainUniforms.uWetness;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vDirtUv;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDirtUv = uv;');
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uSnowMix;
            uniform float uWetness;
            varying vec2 vDirtUv;`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            if (uSnowMix > 0.01) {
              float snowEdge = smoothstep(0.12, 0.95, vDirtUv.x) * uSnowMix * 0.72;
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.93), snowEdge);
            }
            diffuseColor.rgb *= (1.0 - uWetness * 0.28);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, 0.42, uWetness * 0.65);`
          );
      };

      const dirtMesh = new THREE.Mesh(dirtGeo, dirtMat);
      dirtMesh.name = 'SlowRoadsDirtShoulders';
      dirtMesh.receiveShadow = true;
      dirtMesh.castShadow = false;
      dirtMesh.renderOrder = 2;
      rootGroup.add(dirtMesh);
    }
  }

  // Red-White Painted Racing Kerbs (FIA Apex Rumble Curbs) on the 2-3 wide cinematic drift corners per lap
  const kerbPos = [];
  const kerbNorm = [];
  const kerbUv = [];
  const kerbIndices = [];
  let kerbVertOffset = 0;

  for (let i = 0; i < N; i++) {
    const sPrev = samples[(i - 3 + N) % N];
    const sCur = samples[i];
    const sNext = samples[(i + 3) % N];
    const sStep = samples[(i + 1) % N];
    if (sCur.isSplitGap || sStep.isSplitGap || sCur.landmarkZone === 'split_gap') continue;
    const crossY = sPrev.tangent[2] * sNext.tangent[0] - sPrev.tangent[0] * sNext.tangent[2];
    const turnMag = Math.abs(crossY);
    if (turnMag < 0.064) continue;
    // Place apex kerb on both inner apex and outer exit shoulder of wide cinematic drift corners
    const sides = turnMag > 0.095 ? [-1, 1] : [crossY > 0 ? 1 : -1];
    for (let sIdx = 0; sIdx < sides.length; sIdx++) {
      const side = sides[sIdx];
      const hw0 = (sCur.half_width_m || 0.0305) * 0.91;
      const hw1 = (sStep.half_width_m || 0.0305) * 0.91;
      const kw = 0.0027;
      const klift = 0.00028;

      const p0In = [
        sCur.position[0] + sCur.right[0] * side * hw0 + sCur.normal[0] * 0.00008,
        sCur.position[1] + sCur.right[1] * side * hw0 + sCur.normal[1] * 0.00008,
        sCur.position[2] + sCur.right[2] * side * hw0 + sCur.normal[2] * 0.00008,
      ];
      const p0Out = [
        sCur.position[0] + sCur.right[0] * side * (hw0 + kw) + sCur.normal[0] * klift,
        sCur.position[1] + sCur.right[1] * side * (hw0 + kw) + sCur.normal[1] * klift,
        sCur.position[2] + sCur.right[2] * side * (hw0 + kw) + sCur.normal[2] * klift,
      ];
      const p1In = [
        sStep.position[0] + sStep.right[0] * side * hw1 + sStep.normal[0] * 0.00008,
        sStep.position[1] + sStep.right[1] * side * hw1 + sStep.normal[1] * 0.00008,
        sStep.position[2] + sStep.right[2] * side * hw1 + sStep.normal[2] * 0.00008,
      ];
      const p1Out = [
        sStep.position[0] + sStep.right[0] * side * (hw1 + kw) + sStep.normal[0] * klift,
        sStep.position[1] + sStep.right[1] * side * (hw1 + kw) + sStep.normal[1] * klift,
        sStep.position[2] + sStep.right[2] * side * (hw1 + kw) + sStep.normal[2] * klift,
      ];

      kerbPos.push(...p0In, ...p0Out, ...p1In, ...p1Out);
      kerbNorm.push(...sCur.normal, ...sCur.normal, ...sStep.normal, ...sStep.normal);
      const v0 = i * 0.45;
      const v1 = (i + 1) * 0.45;
      kerbUv.push(0, v0, 1, v0, 0, v1, 1, v1);

      if (side === 1) {
        kerbIndices.push(
          kerbVertOffset + 0,
          kerbVertOffset + 1,
          kerbVertOffset + 2,
          kerbVertOffset + 1,
          kerbVertOffset + 3,
          kerbVertOffset + 2
        );
      } else {
        kerbIndices.push(
          kerbVertOffset + 0,
          kerbVertOffset + 2,
          kerbVertOffset + 1,
          kerbVertOffset + 1,
          kerbVertOffset + 2,
          kerbVertOffset + 3
        );
      }
      kerbVertOffset += 4;
    }
  }

  if (kerbIndices.length > 0) {
    const kerbGeo = trackGeo(new THREE.BufferGeometry());
    kerbGeo.setAttribute('position', new THREE.Float32BufferAttribute(kerbPos, 3));
    kerbGeo.setAttribute('normal', new THREE.Float32BufferAttribute(kerbNorm, 3));
    kerbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(kerbUv, 2));
    kerbGeo.setIndex(kerbIndices);
    kerbGeo.computeBoundingSphere();

    const kerbTex = trackTex(createApexKerbTexture(biome.hasHighwayLights));
    const kerbMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: kerbTex,
        roughness: 0.48,
        metalness: 0.08,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
    kerbMesh.name = 'SlowRoadsApexKerbs';
    kerbMesh.receiveShadow = true;
    kerbMesh.renderOrder = 3;
    rootGroup.add(kerbMesh);
  }

  // Crisp checkered Start/Finish strip painted flush on the satin asphalt
  const startIdx = Math.min(splineData?.startFinishIdx || 1, Math.max(0, N - 1));
  const startSample = samples[startIdx] || samples[0];
  if (startSample) {
    const lineW = (startSample.half_width_m || 0.0305) * 1.72;
    const lineGeo = trackGeo(new THREE.PlaneGeometry(lineW, 0.0052));
    const lineTex = trackTex(createStartLineStripeTexture());
    const lineMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: lineTex,
        transparent: true,
        roughness: 0.74,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    const startLineMesh = new THREE.Mesh(lineGeo, lineMat);
    startLineMesh.receiveShadow = true;
    startLineMesh.renderOrder = 3;
    const sPos = splineData?.startLineWorldPos || startSample.position;
    const sDir = splineData?.startLineDir || startSample.tangent;
    const tang = new THREE.Vector3(sDir[0], sDir[1] || 0, sDir[2]).normalize();
    const norm = new THREE.Vector3(startSample.normal[0], startSample.normal[1], startSample.normal[2]).normalize();
    const left = new THREE.Vector3().crossVectors(norm, tang).normalize();
    const rotMat = new THREE.Matrix4().makeBasis(left, norm, tang);
    startLineMesh.position.set(sPos[0] + norm.x * 0.00032, sPos[1] + norm.y * 0.00032, sPos[2] + norm.z * 0.00032);
    startLineMesh.quaternion.setFromRotationMatrix(rotMat);
    startLineMesh.rotateX(-Math.PI / 2);
    rootGroup.add(startLineMesh);
  }

  // -------------------------------------------------------------------------
  // 6. BIOME SPECIALTY LANDMARKS, VIADUCT BRIDGES & 3 ROADSIDE VARIETIES:
  //    - Sunset Coast: Shimmering animated Ocean Bay plane
  //    - Concrete Viaduct Bridge Pillars & Parapet Caps under elevated crests
  //    - Variety 1: Corrugated Steel W-Beam Outer Corner Guardrails
  //    - Variety 2: Red & White Retro-Reflective Roadside Bollard Posts
  //    - Variety 3: Curved Highway Streetlights (active at Night/Sunset) & Distance Milestone Signs
  // -------------------------------------------------------------------------
  const _dummy = new THREE.Object3D();
  const _pA = new THREE.Vector3();
  const _pB = new THREE.Vector3();
  const _segDir = new THREE.Vector3();
  const _upY = new THREE.Vector3(0, 1, 0);
  const _unitZ = new THREE.Vector3(0, 0, 1);

  let oceanUniforms = null;
  if (biome.hasOcean) {
    const oceanGeo = trackGeo(new THREE.PlaneGeometry(7.2, 7.2, 1, 1));
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanSkyPreset =
      SLOWROADS_SKY_PRESETS[toLegacyTodBucket(currentTimeOfDay)] || SLOWROADS_SKY_PRESETS.day;
    oceanUniforms = {
      uTime: { value: 0.0 },
      uSunDir: { value: oceanSkyPreset.sunDir.clone() },
    };
    const oceanMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e4d6b,
        roughness: 0.16,
        metalness: 0.35,
        envMapIntensity: 1.15,
      })
    );
    oceanMat.customProgramCacheKey = () => 'slowroads-coast-ocean-v1';
    oceanMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = oceanUniforms.uTime;
      shader.uniforms.uSunDir = oceanUniforms.uSunDir;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOceanWPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOceanWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform vec3 uSunDir;
          varying vec3 vOceanWPos;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float w1 = sin(vOceanWPos.x * 38.0 + uTime * 1.1) * cos(vOceanWPos.z * 32.0 - uTime * 0.85);
          float w2 = sin((vOceanWPos.x - vOceanWPos.z) * 64.0 + uTime * 1.7);
          float ripple = 0.5 + 0.5 * (w1 * 0.65 + w2 * 0.35);
          diffuseColor.rgb = mix(vec3(0.08, 0.24, 0.38), vec3(0.18, 0.44, 0.58), ripple);`
        );
    };
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.name = 'SlowRoadsCoastalOcean';
    oceanMesh.position.set(centerX - 0.35, COAST_WATER_Y, centerZ);
    oceanMesh.receiveShadow = false;
    rootGroup.add(oceanMesh);
  }

  // 3D Concrete Viaduct Bridge Pillars & Cross-Beam Caps strictly UNDERNEATH genuinely suspended highway spans
  // (Aligned to the exact banked/pitched road frame and offset cleanly below the underside of the road deck so
  //  ZERO rectangular concrete slabs can ever poke up through the asphalt or float beside banked corners!)
  const viaductSamples = [];
  for (let i = 0; i < N; i += 8) {
    const s = samples[i];
    if (
      (s.viaductFactor || 0) > 0.04 ||
      (s.bridgeValleyFactor || 0) > 0.04 ||
      s.landmarkZone === 'bridge' ||
      s.landmarkZone === 'split_gap' ||
      s.isSplitGap
    ) continue; // Dedicated Viaduct, H-Tower Suspension Bridge & Split-Road Set-Pieces build custom piers & deck!
    const groundUnder = sampleNaturalHillY(s.position[0], s.position[2], BASE_GROUND_Y);
    const clearanceAboveGround = s.position[1] - groundUnder;
    if (s.position[1] > BASE_GROUND_Y + 0.022 && clearanceAboveGround > 0.016) {
      viaductSamples.push({ sample: s, groundY: groundUnder });
    }
  }
  if (viaductSamples.length > 0) {
    const vColGeo = trackGeo(new THREE.CylinderGeometry(0.0013, 0.0018, 1.0, 8));
    vColGeo.translate(0, -0.5, 0);
    const vCapGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.0018, 0.0038));
    vCapGeo.translate(0, -0.0009, 0);
    const vPierMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: safeMapId === 'desert' ? 0x6b4c3b : 0x475569,
        roughness: 0.72,
        metalness: 0.18,
      })
    );
    const vColsInst = new THREE.InstancedMesh(vColGeo, vPierMat, viaductSamples.length * 2);
    const vCapsInst = new THREE.InstancedMesh(vCapGeo, vPierMat, viaductSamples.length);
    vColsInst.name = 'SlowRoadsViaductPillars';
    vCapsInst.name = 'SlowRoadsViaductCaps';

    const _vTang = new THREE.Vector3();
    const _vNorm = new THREE.Vector3();
    const _vLeft = new THREE.Vector3();
    const _vRot = new THREE.Matrix4();

    for (let idx = 0; idx < viaductSamples.length; idx++) {
      const { sample: s, groundY } = viaductSamples[idx];
      _vTang.set(s.tangent[0], s.tangent[1], s.tangent[2]).normalize();
      _vNorm.set(s.normal[0], s.normal[1], s.normal[2]).normalize();
      _vLeft.crossVectors(_vNorm, _vTang).normalize();
      _vRot.makeBasis(_vLeft, _vNorm, _vTang);

      // Push cap strictly below road deck underside along -normal so it NEVER clips upward on banked/pitched curves
      const deckDrop = 0.0042;
      _dummy.position.set(
        s.position[0] - _vNorm.x * deckDrop,
        s.position[1] - _vNorm.y * deckDrop,
        s.position[2] - _vNorm.z * deckDrop
      );
      _dummy.quaternion.setFromRotationMatrix(_vRot);
      const capWidthScale = Math.min(1.55, ((s.half_width_m || 0.0305) * 1.24) / 0.026);
      _dummy.scale.set(capWidthScale, 1, 1);
      _dummy.updateMatrix();
      vCapsInst.setMatrixAt(idx, _dummy.matrix);

      const colOffset = (s.half_width_m || 0.0305) * 0.58;
      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const side = sideIdx === 0 ? -1 : 1;
        const cx = s.position[0] + s.right[0] * side * colOffset - _vNorm.x * (deckDrop + 0.0008);
        const cy = s.position[1] + s.right[1] * side * colOffset - _vNorm.y * (deckDrop + 0.0008);
        const cz = s.position[2] + s.right[2] * side * colOffset - _vNorm.z * (deckDrop + 0.0008);
        const pierH = Math.max(0.008, cy - (groundY - 0.010));
        _dummy.position.set(cx, cy, cz);
        _dummy.quaternion.identity();
        _dummy.scale.set(1, pierH, 1);
        _dummy.updateMatrix();
        vColsInst.setMatrixAt(idx * 2 + sideIdx, _dummy.matrix);
      }
    }
    vColsInst.instanceMatrix.needsUpdate = true;
    vCapsInst.instanceMatrix.needsUpdate = true;
    vColsInst.computeBoundingSphere();
    vCapsInst.computeBoundingSphere();
    vColsInst.castShadow = true;
    vColsInst.receiveShadow = true;
    rootGroup.add(vColsInst, vCapsInst);
  }

  // Roadside Variety 3A: Realistic Sculpted Curved Davit-Arm LED Highway Streetlamps (ZERO BoxGeometry!)
  //   - Octagonal concrete foundation pedestal + tapered cylindrical steel mast
  //   - Smooth continuous CatmullRomCurve3 TubeGeometry curved Davit outreach arm + curved support gusset
  //   - Sculpted aerodynamic rounded cobra-head luminaire hood (tapered elliptical cylinder + aerodynamic nose/tail fairings)
  //   - Contoured recessed twin-tube LED optical array + warm/cool volumetric light cone glow
  let lampMat = null;
  let lampConeInst = null;
  let lampConeMat = null;
  {
    const poleParts = [];
    // 1. Octagonal concrete/steel foundation pedestal + bolted flange ring + tapered steel mast
    const baseCollar = new THREE.CylinderGeometry(0.00068, 0.00092, 0.0030, 8);
    baseCollar.translate(0, 0.0015, 0);
    poleParts.push(baseCollar);

    const flangeRing = new THREE.CylinderGeometry(0.00078, 0.00078, 0.00045, 10);
    flangeRing.translate(0, 0.0031, 0);
    poleParts.push(flangeRing);

    const mast = new THREE.CylinderGeometry(0.00034, 0.00060, 0.0172, 10);
    mast.translate(0, 0.0116, 0);
    poleParts.push(mast);

    // 2. Smooth continuous curved Davit outreach arm (TubeGeometry along a 5-point CatmullRomCurve3)
    const davitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 0.0196, 0.0),
      new THREE.Vector3(0.0005, 0.0214, 0.0),
      new THREE.Vector3(0.0022, 0.0229, 0.0),
      new THREE.Vector3(0.0046, 0.0236, 0.0),
      new THREE.Vector3(0.0068, 0.0238, 0.0),
    ]);
    const davitArmGeo = new THREE.TubeGeometry(davitCurve, 14, 0.00028, 8, false);
    poleParts.push(davitArmGeo);

    // Curved under-arm structural brace tube
    const braceCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0001, 0.0176, 0.0),
      new THREE.Vector3(0.0012, 0.0202, 0.0),
      new THREE.Vector3(0.0031, 0.0228, 0.0),
    ]);
    const braceGeo = new THREE.TubeGeometry(braceCurve, 8, 0.00018, 6, false);
    poleParts.push(braceGeo);

    // 3. Sculpted Curved Aerofoil Cobra-Head Luminaire Housing (ZERO BoxGeometry!)
    //    Formed from a streamlined elliptical dome shell + tapered neck collar + rounded nose cap
    const cobraShell = new THREE.SphereGeometry(0.00185, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    cobraShell.scale(1.22, 0.34, 0.56);
    cobraShell.rotateZ(0.14);
    cobraShell.translate(0.0074, 0.02365, 0);
    poleParts.push(cobraShell);

    const cobraNeck = new THREE.CylinderGeometry(0.00032, 0.00046, 0.0018, 8);
    cobraNeck.rotateZ(-1.42);
    cobraNeck.translate(0.0056, 0.02368, 0);
    poleParts.push(cobraNeck);

    const cobraFin = new THREE.CylinderGeometry(0.00045, 0.00085, 0.0022, 10);
    cobraFin.scale(1.0, 1.0, 0.52);
    cobraFin.rotateZ(-Math.PI * 0.5 + 0.14);
    cobraFin.translate(0.0073, 0.02395, 0);
    poleParts.push(cobraFin);

    const mergedPoleGeo = trackGeo(mergeGeometries(poleParts, false));
    for (const p of poleParts) p.dispose();

    // 4. Recessed Sculpted Elliptical LED Lens Diffuser & Twin Light Bars underneath the cobra hood (ZERO BoxGeometry!)
    const ledParts = [];
    const lensDome = new THREE.SphereGeometry(0.00145, 12, 8);
    lensDome.scale(1.18, 0.16, 0.48);
    lensDome.rotateZ(0.14);
    lensDome.translate(0.00745, 0.02348, 0);
    ledParts.push(lensDome);

    for (const zOff of [-0.00028, 0.00028]) {
      const ledBar = new THREE.CylinderGeometry(0.00016, 0.00016, 0.0024, 8);
      ledBar.rotateZ(Math.PI * 0.5 + 0.14);
      ledBar.translate(0.00745, 0.02340, zOff);
      ledParts.push(ledBar);
    }
    const lampHeadGeo = trackGeo(mergeGeometries(ledParts, false));
    for (const lp of ledParts) lp.dispose();

    // 5. Subtle downward volumetric light cone glow beneath the angled LED fixture
    const coneH = 0.0195;
    const lampConeGeo = trackGeo(new THREE.CylinderGeometry(0.00065, 0.0054, coneH, 12, 1, true));
    lampConeGeo.translate(0, -coneH * 0.5, 0);
    lampConeGeo.rotateZ(0.12);
    lampConeGeo.translate(0.0075, 0.0232, 0);

    const poleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e2736,
        roughness: 0.36,
        metalness: 0.82,
        envMapIntensity: 0.90,
      })
    );
    const legacyLampTod = toLegacyTodBucket(currentTimeOfDay);
    const isLitTod =
      legacyLampTod === 'night' || legacyLampTod === 'sunset' || legacyLampTod === 'dawn';
    const lampGlowHex = biome.hasHighwayLights ? 0x38bdf8 : 0xffd584;
    lampMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isLitTod ? 0xfff7ed : 0x1e293b,
        emissive: new THREE.Color(lampGlowHex),
        emissiveIntensity: legacyLampTod === 'night' ? 3.8 : isLitTod ? 1.9 : 0.0,
        roughness: 0.25,
        metalness: 0.2,
        toneMapped: false,
      })
    );

    lampConeMat = trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uConeColor: { value: new THREE.Color(lampGlowHex) },
          uConeOpacity: {
            value:
              legacyLampTod === 'night'
                ? 0.16
                : legacyLampTod === 'sunset' || legacyLampTod === 'dawn'
                  ? 0.085
                  : 0.0,
          },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uConeColor;
          uniform float uConeOpacity;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            if (uConeOpacity <= 0.002) discard;
            float fresnel = pow(max(0.0, abs(dot(vNormal, vViewDir))), 1.35);
            float vertFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
            float alpha = fresnel * vertFade * uConeOpacity;
            gl_FragColor = vec4(uConeColor, alpha);
          }
        `,
      })
    );

    const lampMatrices = [];
    const stride = biome.hasHighwayLights ? 14 : 26;
    for (let i = 0; i < N; i += stride) {
      const s = samples[i];
      if (s.landmarkZone || (s.viaductFactor || 0) > 0.02) continue;
      const hw = (s.half_width_m || 0.0305) + 0.0074;
      const side = ((i / stride) | 0) % 2 === 0 ? 1 : -1;
      const rx = s.right[0];
      const ry = s.right[1];
      const rz = s.right[2];
      const lx = s.position[0] + rx * side * hw;
      const ly = s.position[1] + ry * side * hw - 0.0006;
      const lz = s.position[2] + rz * side * hw;
      const qLamp = queryNearestRoad(lx, lz, qLocal);
      if (qLamp.dist < qLamp.halfW + 0.0052 || qLamp.landmarkZone) continue;

      const inwardX = -rx * side;
      const inwardZ = -rz * side;
      const yaw = Math.atan2(-inwardZ, inwardX);
      _dummy.position.set(lx, ly, lz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      lampMatrices.push(_dummy.matrix.clone());
    }

    if (lampMatrices.length > 0) {
      const poleInst = new THREE.InstancedMesh(mergedPoleGeo, poleMat, lampMatrices.length);
      const headInst = new THREE.InstancedMesh(lampHeadGeo, lampMat, lampMatrices.length);
      lampConeInst = new THREE.InstancedMesh(lampConeGeo, lampConeMat, lampMatrices.length);
      poleInst.name = 'SlowRoadsHighwayLightPoles';
      headInst.name = 'SlowRoadsHighwayLightHeads';
      lampConeInst.name = 'SlowRoadsHighwayLightCones';
      lampConeInst.renderOrder = 3;
      lampConeInst.visible = isLitTod;
      for (let i = 0; i < lampMatrices.length; i++) {
        poleInst.setMatrixAt(i, lampMatrices[i]);
        headInst.setMatrixAt(i, lampMatrices[i]);
        lampConeInst.setMatrixAt(i, lampMatrices[i]);
      }
      poleInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      lampConeInst.instanceMatrix.needsUpdate = true;
      poleInst.computeBoundingSphere();
      headInst.computeBoundingSphere();
      lampConeInst.computeBoundingSphere();
      rootGroup.add(poleInst, headInst, lampConeInst);
    }
  }

  // Roadside Variety 2: Red & White Retro-Reflective Delineator Bollard Posts along both shoulders
  let reflBandMat = null;
  {
    const bollardPostGeo = trackGeo(new THREE.BoxGeometry(0.00042, 0.0026, 0.00032));
    bollardPostGeo.translate(0, 0.0013, 0);
    const bollardBandGeo = trackGeo(new THREE.BoxGeometry(0.00048, 0.00068, 0.00038));
    bollardBandGeo.translate(0, 0.0020, 0);

    const bollardPostMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.45,
        metalness: 0.12,
      })
    );
    const legacyBollardTod = toLegacyTodBucket(currentTimeOfDay);
    reflBandMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff4d4f,
        emissive: new THREE.Color(0xff3b30),
        emissiveIntensity: legacyBollardTod === 'night' ? 3.2 : legacyBollardTod === 'sunset' ? 1.85 : 0.85,
        roughness: 0.22,
        toneMapped: false,
      })
    );

    // Tighter optical-flow speed-marker posts (~20m cadence) + glowing road-edge Cat-Eye Reflectors (~10m cadence)
    const bollardMatrices = [];
    const bollardStride = 6;
    for (let i = 3; i < N; i += bollardStride) {
      const s = samples[i];
      if (s.landmarkZone || (s.viaductFactor || 0) > 0.02) continue;
      const hw = (s.half_width_m || 0.0305) + 0.0052;
      const yaw = Math.atan2(s.tangent[0], s.tangent[2]);
      for (const side of [-1, 1]) {
        const bx = s.position[0] + s.right[0] * side * hw;
        const by = s.position[1] + s.right[1] * side * hw - 0.0004;
        const bz = s.position[2] + s.right[2] * side * hw;
        _dummy.position.set(bx, by, bz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        bollardMatrices.push(_dummy.matrix.clone());
      }
    }

    if (bollardMatrices.length > 0) {
      const bPostInst = new THREE.InstancedMesh(bollardPostGeo, bollardPostMat, bollardMatrices.length);
      const bBandInst = new THREE.InstancedMesh(bollardBandGeo, reflBandMat, bollardMatrices.length);
      bPostInst.name = 'SlowRoadsReflectorPosts';
      bBandInst.name = 'SlowRoadsReflectorBands';
      for (let i = 0; i < bollardMatrices.length; i++) {
        bPostInst.setMatrixAt(i, bollardMatrices[i]);
        bBandInst.setMatrixAt(i, bollardMatrices[i]);
      }
      bPostInst.instanceMatrix.needsUpdate = true;
      bBandInst.instanceMatrix.needsUpdate = true;
      bPostInst.computeBoundingSphere();
      bBandInst.computeBoundingSphere();
      rootGroup.add(bPostInst, bBandInst);
    }

    // Instanced glowing roadside Cat-Eye Reflector studs flush along both asphalt edges (~10m spacing)
    // Pure optical-flow speed sense at 220-300 KMH in 1 single GPU draw call!
    const catEyeGeo = trackGeo(new THREE.BoxGeometry(0.00072, 0.00028, 0.00145));
    catEyeGeo.translate(0, 0.00018, 0);
    const legacyCatEyeTod = toLegacyTodBucket(currentTimeOfDay);
    const catEyeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: new THREE.Color(legacyCatEyeTod === 'night' ? 0x38bdf8 : 0xfbbf24),
        emissiveIntensity: legacyCatEyeTod === 'night' ? 3.6 : legacyCatEyeTod === 'sunset' ? 2.4 : 1.35,
        roughness: 0.18,
        metalness: 0.1,
        toneMapped: false,
      })
    );
    const catEyeMatrices = [];
    const catEyeStride = 7;
    for (let i = 2; i < N; i += catEyeStride) {
      const s = samples[i];
      if (s.landmarkZone || (s.viaductFactor || 0) > 0.02) continue;
      const edgeOffset = (s.half_width_m || 0.0305) - 0.00065;
      const yaw = Math.atan2(s.tangent[0], s.tangent[2]);
      for (const side of [-1, 1]) {
        const cx = s.position[0] + s.right[0] * side * edgeOffset;
        const cy = s.position[1] + s.right[1] * side * edgeOffset + 0.00012;
        const cz = s.position[2] + s.right[2] * side * edgeOffset;
        _dummy.position.set(cx, cy, cz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        catEyeMatrices.push(_dummy.matrix.clone());
      }
    }
    if (catEyeMatrices.length > 0) {
      const catEyeInst = new THREE.InstancedMesh(catEyeGeo, catEyeMat, catEyeMatrices.length);
      catEyeInst.name = 'SlowRoadsCatEyeReflectors';
      for (let i = 0; i < catEyeMatrices.length; i++) {
        catEyeInst.setMatrixAt(i, catEyeMatrices[i]);
      }
      catEyeInst.instanceMatrix.needsUpdate = true;
      catEyeInst.computeBoundingSphere();
      rootGroup.add(catEyeInst);
    }
  }

  // Roadside Variety 3B: Green & White Highway Distance Milestone Signs every ~120m
  {
    const signPostGeo = trackGeo(new THREE.CylinderGeometry(0.00024, 0.00028, 0.0046, 6));
    signPostGeo.translate(0, 0.0023, 0);
    const signBoardGeo = trackGeo(new THREE.BoxGeometry(0.0032, 0.0020, 0.00024));
    signBoardGeo.translate(0, 0.0046, 0);

    const signPostMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.7 })
    );
    const signBoardMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: safeMapId === 'desert' ? 0xd97706 : 0x059669,
        roughness: 0.36,
        metalness: 0.15,
      })
    );

    const signMatrices = [];
    const signStride = 42;
    for (let i = 16; i < N; i += signStride) {
      const s = samples[i];
      if (s.landmarkZone || (s.viaductFactor || 0) > 0.02) continue;
      const side = ((i / signStride) | 0) % 2 === 0 ? 1 : -1;
      const distOut = (s.half_width_m || 0.0305) + 0.0082;
      const sx = s.position[0] + s.right[0] * side * distOut;
      const sy = s.position[1] + s.right[1] * side * distOut - 0.0005;
      const sz = s.position[2] + s.right[2] * side * distOut;
      const qSign = queryNearestRoad(sx, sz, qLocal);
      if (qSign.dist < qSign.halfW + 0.0054 || qSign.landmarkZone) continue;
      const yaw = Math.atan2(s.tangent[0], s.tangent[2]);
      _dummy.position.set(sx, sy, sz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      signMatrices.push(_dummy.matrix.clone());
    }

    if (signMatrices.length > 0) {
      const sPostInst = new THREE.InstancedMesh(signPostGeo, signPostMat, signMatrices.length);
      const sBoardInst = new THREE.InstancedMesh(signBoardGeo, signBoardMat, signMatrices.length);
      sPostInst.name = 'SlowRoadsMilestonePosts';
      sBoardInst.name = 'SlowRoadsMilestoneBoards';
      for (let i = 0; i < signMatrices.length; i++) {
        sPostInst.setMatrixAt(i, signMatrices[i]);
        sBoardInst.setMatrixAt(i, signMatrices[i]);
      }
      sPostInst.instanceMatrix.needsUpdate = true;
      sBoardInst.instanceMatrix.needsUpdate = true;
      sPostInst.computeBoundingSphere();
      sBoardInst.computeBoundingSphere();
      rootGroup.add(sPostInst, sBoardInst);
    }
  }

  // Roadside Variety 1: Continuous Corrugated Steel W-Beam Guardrails on Both Sides
  const railPostGeo = trackGeo(new THREE.BoxGeometry(0.00048, 0.0028, 0.00048));
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2cbd4,
      roughness: 0.38,
      metalness: 0.72,
    })
  );
  const railBeamGeos = [];
  const railPostMatrices = [];

  for (let i = 0; i < N; i++) {
    const sCur = samples[i];
    const sStep = samples[(i + 1) % N];
    if (sCur.isSplitGap || sStep.isSplitGap) continue;

    const hw0 = (sCur.half_width_m || 0.03727) + 0.0046;
    const hw1 = (sStep.half_width_m || 0.03727) + 0.0046;

    for (const side of [-1, 1]) {
      const hasRailOnSide =
        side < 0 ? sCur.has_rail_left !== false : sCur.has_rail_right !== false;

      if (hasRailOnSide) {
        _pA.set(
          sCur.position[0] + sCur.right[0] * side * hw0 + sCur.normal[0] * 0.0014,
          sCur.position[1] + sCur.right[1] * side * hw0 + sCur.normal[1] * 0.0014,
          sCur.position[2] + sCur.right[2] * side * hw0 + sCur.normal[2] * 0.0014
        );
        _pB.set(
          sStep.position[0] + sStep.right[0] * side * hw1 + sStep.normal[0] * 0.0014,
          sStep.position[1] + sStep.right[1] * side * hw1 + sStep.normal[1] * 0.0014,
          sStep.position[2] + sStep.right[2] * side * hw1 + sStep.normal[2] * 0.0014
        );

        const segLen = _pA.distanceTo(_pB);
        if (segLen >= 0.0005 && segLen <= 0.05) {
          const beamGeo = new THREE.BoxGeometry(0.00042, 0.00095, segLen + 0.0004);
          _segDir.subVectors(_pB, _pA).normalize();
          const mid = _pA.clone().lerp(_pB, 0.5);
          _dummy.position.copy(mid);
          _dummy.quaternion.setFromUnitVectors(_unitZ, _segDir);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          beamGeo.applyMatrix4(_dummy.matrix);
          railBeamGeos.push(beamGeo);

          if (i % 3 === 0) {
            _dummy.position.set(
              _pA.x - sCur.normal[0] * 0.0008,
              _pA.y - sCur.normal[1] * 0.0008,
              _pA.z - sCur.normal[2] * 0.0008
            );
            _dummy.quaternion.identity();
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            railPostMatrices.push(_dummy.matrix.clone());
          }
        }
      }
    }
  }

  if (railBeamGeos.length > 0) {
    const mergedRails = trackGeo(mergeGeometries(railBeamGeos, false));
    for (const g of railBeamGeos) g.dispose();
    const railMesh = new THREE.Mesh(mergedRails, railMat);
    railMesh.name = 'SlowRoadsGuardrails';
    railMesh.castShadow = true;
    railMesh.receiveShadow = true;
    rootGroup.add(railMesh);
  }
  if (railPostMatrices.length > 0) {
    const postsInst = new THREE.InstancedMesh(railPostGeo, railMat, railPostMatrices.length);
    postsInst.name = 'SlowRoadsGuardrailPosts';
    for (let i = 0; i < railPostMatrices.length; i++) {
      postsInst.setMatrixAt(i, railPostMatrices[i]);
    }
    postsInst.instanceMatrix.needsUpdate = true;
    postsInst.computeBoundingSphere();
    postsInst.castShadow = true;
    postsInst.receiveShadow = true;
    rootGroup.add(postsInst);
  }

  // Freestanding Glowing `> > >` / `< < <` Asphalt-Style 3D Corner Warning Chevrons (NO backing board!)
  const chevronNeonByTrack = {
    'sr-spring-sunset': '#ff9e00',
    'sr-spring-night': '#00f5ff',
    'sr-summer-day': '#ffb703',
    'sr-summer-sunset': '#ff5400',
    'sr-summer-night': '#ff2a85',
    'sr-autumn-day': '#ff9e00',
    'sr-autumn-night': '#00f5ff',
    'sr-winter-dawn': '#38bdf8',
    'sr-winter-day': '#ff9e00',
    'sr-winter-sunset': '#ff6d00',
    'sr-winter-night': '#a855f7',
  };
  const cornerChevrons = buildCornerWarningChevrons(splineData, rootGroup, {
    mapId: safeMapId,
    timeOfDay: currentTimeOfDay,
    neonHex: chevronNeonByTrack[activeTrackId] || (safeMapId === 'city' ? '#00f5ff' : '#ff9e00'),
    turnThreshold: 0.092,
    shoulderExtra: 0.0074,
    panelScale: 1.16,
  });

  // Signature Track Architectural Trademarks & Living Overhead Crossing Highway Flyovers
  const trackLandmarks = buildTrackLandmarks(splineData, rootGroup, {
    trackId: activeTrackId,
    mapId: safeMapId,
    timeOfDay: currentTimeOfDay,
  });

  // Step 2A Split-Road Jump Set-Piece disabled — all 11 tracks are continuous 22.0m asphalt roads
  const splitRoadSetPiece = null;

  // Step 2B: Signature Continuous-Road Driving Set-Piece (Remaining 5 Existing Tracks Only; 280m/80m proximity culled)
  const continuousRoadSetPiece = buildContinuousRoadSetPiece(splineData, rootGroup, {
    trackId: activeTrackId,
    mapId: safeMapId,
    timeOfDay: currentTimeOfDay,
  });

  // Single-Story Rural Village Houses ("Gaon" Cottages) in open roadside fields
  const villageHouses = buildRoadsideVillageHouses(splineData, rootGroup, {
    mapId: safeMapId,
    trackId: activeTrackId,
    timeOfDay: currentTimeOfDay,
    season: currentSeason,
    isSnow: isActualSnowTrack(currentSeason, currentTimeOfDay),
    hasOcean: biome.hasOcean,
    coastWaterY: COAST_WATER_Y,
    queryNearestRoad,
    sampleVisibleGroundY,
  });

  const villageHousePlacements = villageHouses?.placements || [];
  const hitsVillageHouse = (px, pz, pad) => {
    for (let h = 0; h < villageHousePlacements.length; h++) {
      const vh = villageHousePlacements[h];
      const rad = pad * (vh.scale || 1.0);
      const dx = px - vh.x;
      const dz = pz - vh.z;
      if (dx * dx + dz * dz < rad * rad) return true;
    }
    return false;
  };

  // -------------------------------------------------------------------------
  // 7. 4-TYPE INSTANCED VEGETATION (Pine, Cypress/Broadleaf, Bushes, Grass Tufts)
  //    + HILLSIDE 3D ROCK OUTCROPS (Placed safely outside road shoulders!)
  // -------------------------------------------------------------------------
  const pinePlacements = [];
  const decidPlacements = [];
  const bushPlacements = [];
  const grassTuftPlacements = [];
  const rockOutcropPlacements = [];

  let rngState = Math.imul(Math.floor(seedCfg.sx * 1000), 2654435761) ^ 0x5f3759df;
  const rand = () => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  // A) Roadside scenic woodland groves with organic clearing pockets for sweeping hillside vistas
  const roadTreeStride = Math.max(1, Math.floor(N / 230));
  const isDesertSparse = safeMapId === 'desert';
  for (let i = 0; i < N; i += roadTreeStride) {
    const s = samples[i];
    const inLandmarkZone = Boolean(s.landmarkZone || (s.viaductFactor || 0) > 0.02);
    const hw = s.half_width_m || 0.022;
    for (const side of [-1, 1]) {
      const groveWave = Math.sin(i * 0.065 + side * 1.9 + seedCfg.sx);

      // Type 3 (Bushes) & Type 4 (Grass Tufts) along the close outer verge (skip inside landmark zones!)
      if (!inLandmarkZone && (!isDesertSparse || rand() < 0.45)) {
        const bushDist = hw + 0.028 + rand() * 0.065;
        const bJitter = (rand() - 0.5) * 0.028;
        const bx = s.position[0] + s.right[0] * side * bushDist + s.tangent[0] * bJitter;
        const bz = s.position[2] + s.right[2] * side * bushDist + s.tangent[2] * bJitter;
        const qBush = queryNearestRoad(bx, bz, qLocal);
        if (qBush.dist >= qBush.halfW + 0.025 && !qBush.landmarkZone && !hitsVillageHouse(bx, bz, 0.017)) {
          const by = sampleVisibleGroundY(bx, bz, qLocal);
          if (!biome.hasOcean || by >= COAST_WATER_Y + 0.006) {
            bushPlacements.push({
              x: bx,
              y: by - 0.0006,
              z: bz,
              scale: 0.78 + rand() * 0.72,
              yaw: rand() * Math.PI * 2,
              tintIdx: Math.floor(rand() * 16),
            });
          }
        }
      }

      if (!inLandmarkZone && (!isDesertSparse || rand() < 0.35)) {
        for (let gt = 0; gt < 2; gt++) {
          const tuftDist = hw + 0.016 + rand() * 0.036;
          const tJitter = (rand() - 0.5) * 0.024;
          const gx = s.position[0] + s.right[0] * side * tuftDist + s.tangent[0] * tJitter;
          const gz = s.position[2] + s.right[2] * side * tuftDist + s.tangent[2] * tJitter;
          const qTuft = queryNearestRoad(gx, gz, qLocal);
          if (qTuft.dist >= qTuft.halfW + 0.014 && !qTuft.landmarkZone && !hitsVillageHouse(gx, gz, 0.016)) {
            const gy = sampleVisibleGroundY(gx, gz, qLocal);
            if (!biome.hasOcean || gy >= COAST_WATER_Y + 0.005) {
              grassTuftPlacements.push({
                x: gx,
                y: gy - 0.0003,
                z: gz,
                scale: 0.75 + rand() * 0.65,
                yaw: rand() * Math.PI * 2,
                tintIdx: Math.floor(rand() * 16),
              });
            }
          }
        }
      }

      // Hillside 3D Rock Outcrops on outer slopes (skip inside landmark zones & village footprints!)
      if (!inLandmarkZone && i % (roadTreeStride * 3) === 0 && rand() < (isDesertSparse ? 0.85 : 0.48)) {
        const rockDist = hw + 0.044 + rand() * 0.14;
        const rx = s.position[0] + s.right[0] * side * rockDist;
        const rz = s.position[2] + s.right[2] * side * rockDist;
        const qRock = queryNearestRoad(rx, rz, qLocal);
        if (qRock.dist >= qRock.halfW + 0.040 && !qRock.landmarkZone && !hitsVillageHouse(rx, rz, 0.024)) {
          const ry = sampleVisibleGroundY(rx, rz, qLocal);
          if (!biome.hasOcean || ry >= COAST_WATER_Y + 0.004) {
            rockOutcropPlacements.push({
              x: rx,
              y: ry - 0.0018,
              z: rz,
              scaleX: 0.85 + rand() * 1.15,
              scaleY: 0.70 + rand() * 0.85,
              scaleZ: 0.85 + rand() * 1.10,
              yaw: rand() * Math.PI * 2,
            });
          }
        }
      }

      if (isDesertSparse && rand() < 0.65) continue;
      if (groveWave < -0.25 && rand() < 0.78) continue;

      const clusterCount = groveWave > 0.40 && !isDesertSparse ? 2 : 1;
      for (let c = 0; c < clusterCount; c++) {
        // Safely outside asphalt + grass shoulder verge (and extra wide outside landmark zones!)
        const minTreeOut = inLandmarkZone ? 0.115 : 0.048;
        const distOut = hw + minTreeOut + rand() * 0.24 + c * 0.068;
        const jitterAlong = (rand() - 0.5) * 0.042;
        const tx = s.position[0] + s.right[0] * side * distOut + s.tangent[0] * jitterAlong;
        const tz = s.position[2] + s.right[2] * side * distOut + s.tangent[2] * jitterAlong;

        const qCheck = queryNearestRoad(tx, tz, qLocal);
        const reqTreeClear = qCheck.landmarkZone ? 0.115 : 0.046;
        if (qCheck.dist < qCheck.halfW + reqTreeClear || hitsVillageHouse(tx, tz, 0.023)) continue;

        const ty = sampleVisibleGroundY(tx, tz, qLocal);
        if (biome.hasOcean && ty < COAST_WATER_Y + 0.008) continue;

        const scale = (isDesertSparse ? 0.85 : 1.05) + rand() * 1.05;
        const yaw = rand() * Math.PI * 2;
        const tiltX = (rand() - 0.5) * 0.08;
        const tiltZ = (rand() - 0.5) * 0.08;
        const tintIdx = Math.floor(rand() * 16);

        if (rand() < biome.pineRatio) {
          pinePlacements.push({ x: tx, y: ty - 0.0014, z: tz, scale, yaw, tiltX, tiltZ, tintIdx });
        } else {
          decidPlacements.push({ x: tx, y: ty - 0.0014, z: tz, scale: scale * 0.98, yaw, tiltX, tiltZ, tintIdx });
        }
      }
    }
  }

  // B) Distant rolling hillside clusters so foggy ridges have iconic slowroads.io tree silhouettes
  const farTreeBudget = isDesertSparse ? 120 : 340;
  const maxRadius = maxSpan * 0.85 + 0.95;
  for (let i = 0; i < farTreeBudget; i++) {
    const angle = rand() * Math.PI * 2;
    const rad = 0.14 + Math.sqrt(rand()) * maxRadius;
    const tx = centerX + Math.cos(angle) * rad;
    const tz = centerZ + Math.sin(angle) * rad;
    const qCheck = queryNearestRoad(tx, tz, qLocal);
    const reqFarClear = qCheck.landmarkZone ? 0.115 : 0.052;
    if (qCheck.dist < qCheck.halfW + reqFarClear || hitsVillageHouse(tx, tz, 0.023)) continue;

    const ty = sampleVisibleGroundY(tx, tz, qLocal);
    if (biome.hasOcean && ty < COAST_WATER_Y + 0.010) continue;

    const scale = 1.18 + rand() * 1.25;
    const yaw = rand() * Math.PI * 2;
    const tiltX = (rand() - 0.5) * 0.06;
    const tiltZ = (rand() - 0.5) * 0.06;
    const tintIdx = Math.floor(rand() * 16);

    if (rand() < biome.pineRatio) {
      pinePlacements.push({ x: tx, y: ty - 0.0016, z: tz, scale, yaw, tiltX, tiltZ, tintIdx });
    } else {
      decidPlacements.push({ x: tx, y: ty - 0.0016, z: tz, scale, yaw, tiltX, tiltZ, tintIdx });
    }
  }

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.00052, 0.00105, 0.0076, 8));
  trunkGeo.translate(0, 0.0038, 0);
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4d3c2d,
      roughness: 0.92,
      metalness: 0.02,
    })
  );

  // Soft-shaded stylized foliage materials (flatShading: false + custom vertical ambient gradient!)
  const pineCanopyGeo = trackGeo(createStylizedPineCanopyGeometry());
  const pineCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.01,
      flatShading: false,
      envMapIntensity: 0.36,
    })
  );
  attachStylizedFoliageShader(pineCanopyMat, 'slowroads-foliage-pine-v2');

  const decidCanopyGeo = trackGeo(createStylizedDeciduousCanopyGeometry());
  const decidCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.01,
      flatShading: false,
      envMapIntensity: 0.38,
    })
  );
  attachStylizedFoliageShader(decidCanopyMat, 'slowroads-foliage-decid-v2');

  const bushGeo = trackGeo(createStylizedBushGeometry());
  const bushMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.01,
      flatShading: false,
      envMapIntensity: 0.34,
    })
  );
  attachStylizedFoliageShader(bushMat, 'slowroads-foliage-bush-v1');

  const grassTuftGeo = trackGeo(createStylizedGrassTuftGeometry());
  const grassTuftMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.01,
      flatShading: false,
      envMapIntensity: 0.30,
    })
  );
  attachStylizedFoliageShader(grassTuftMat, 'slowroads-foliage-grasstuft-v1');

  const rockOutcropGeo = trackGeo(createStylizedRockOutcropGeometry());
  const rockOutcropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initTerrainPal.cliff.clone(),
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    })
  );

  let pineTrunkInst = null;
  let pineCanopyInst = null;
  let decidTrunkInst = null;
  let decidCanopyInst = null;
  let bushInst = null;
  let grassTuftInst = null;
  let rockOutcropInst = null;

  if (pinePlacements.length > 0) {
    pineTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pinePlacements.length);
    pineCanopyInst = new THREE.InstancedMesh(pineCanopyGeo, pineCanopyMat, pinePlacements.length);
    pineTrunkInst.name = 'SlowRoadsPineTrunks';
    pineCanopyInst.name = 'SlowRoadsPineCanopies';

    for (let i = 0; i < pinePlacements.length; i++) {
      const p = pinePlacements[i];
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.tiltX, p.yaw, p.tiltZ);
      _dummy.scale.set(p.scale, p.scale * (0.94 + (p.tintIdx % 4) * 0.07), p.scale);
      _dummy.updateMatrix();
      pineTrunkInst.setMatrixAt(i, _dummy.matrix);
      pineCanopyInst.setMatrixAt(i, _dummy.matrix);
    }
    pineTrunkInst.instanceMatrix.needsUpdate = true;
    pineCanopyInst.instanceMatrix.needsUpdate = true;
    pineTrunkInst.computeBoundingSphere();
    pineCanopyInst.computeBoundingSphere();
    pineCanopyInst.castShadow = true;
    pineCanopyInst.receiveShadow = true;
    rootGroup.add(pineTrunkInst);
    rootGroup.add(pineCanopyInst);
  }

  if (decidPlacements.length > 0) {
    decidTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, decidPlacements.length);
    decidCanopyInst = new THREE.InstancedMesh(decidCanopyGeo, decidCanopyMat, decidPlacements.length);
    decidTrunkInst.name = 'SlowRoadsDecidTrunks';
    decidCanopyInst.name = 'SlowRoadsDecidCanopies';

    for (let i = 0; i < decidPlacements.length; i++) {
      const p = decidPlacements[i];
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.tiltX, p.yaw, p.tiltZ);
      _dummy.scale.set(p.scale, p.scale * (0.92 + (p.tintIdx % 5) * 0.05), p.scale);
      _dummy.updateMatrix();
      decidTrunkInst.setMatrixAt(i, _dummy.matrix);
      decidCanopyInst.setMatrixAt(i, _dummy.matrix);
    }
    decidTrunkInst.instanceMatrix.needsUpdate = true;
    decidCanopyInst.instanceMatrix.needsUpdate = true;
    decidTrunkInst.computeBoundingSphere();
    decidCanopyInst.computeBoundingSphere();
    decidCanopyInst.castShadow = true;
    decidCanopyInst.receiveShadow = true;
    rootGroup.add(decidTrunkInst);
    rootGroup.add(decidCanopyInst);
  }

  if (bushPlacements.length > 0) {
    bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushPlacements.length);
    bushInst.name = 'SlowRoadsRoadsideBushes';
    for (let i = 0; i < bushPlacements.length; i++) {
      const p = bushPlacements[i];
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, p.yaw, 0);
      _dummy.scale.set(p.scale, p.scale * (0.88 + (p.tintIdx % 4) * 0.06), p.scale);
      _dummy.updateMatrix();
      bushInst.setMatrixAt(i, _dummy.matrix);
    }
    bushInst.instanceMatrix.needsUpdate = true;
    bushInst.computeBoundingSphere();
    bushInst.castShadow = true;
    bushInst.receiveShadow = true;
    rootGroup.add(bushInst);
  }

  if (grassTuftPlacements.length > 0) {
    grassTuftInst = new THREE.InstancedMesh(grassTuftGeo, grassTuftMat, grassTuftPlacements.length);
    grassTuftInst.name = 'SlowRoadsGrassTufts';
    for (let i = 0; i < grassTuftPlacements.length; i++) {
      const p = grassTuftPlacements[i];
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, p.yaw, 0);
      _dummy.scale.setScalar(p.scale);
      _dummy.updateMatrix();
      grassTuftInst.setMatrixAt(i, _dummy.matrix);
    }
    grassTuftInst.instanceMatrix.needsUpdate = true;
    grassTuftInst.computeBoundingSphere();
    grassTuftInst.receiveShadow = true;
    rootGroup.add(grassTuftInst);
  }

  if (rockOutcropPlacements.length > 0) {
    rockOutcropInst = new THREE.InstancedMesh(rockOutcropGeo, rockOutcropMat, rockOutcropPlacements.length);
    rockOutcropInst.name = 'SlowRoadsRockOutcrops';
    for (let i = 0; i < rockOutcropPlacements.length; i++) {
      const p = rockOutcropPlacements[i];
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, p.yaw, 0);
      _dummy.scale.set(p.scaleX, p.scaleY, p.scaleZ);
      _dummy.updateMatrix();
      rockOutcropInst.setMatrixAt(i, _dummy.matrix);
    }
    rockOutcropInst.instanceMatrix.needsUpdate = true;
    rockOutcropInst.computeBoundingSphere();
    rockOutcropInst.castShadow = true;
    rockOutcropInst.receiveShadow = true;
    rootGroup.add(rockOutcropInst);
  }

  const _tmpCol = new THREE.Color();
  function applyForestSeasonColors(seasonKey, todKey = currentTimeOfDay) {
    const todBucket = toLegacyTodBucket(normalizeTimeOfDayMode(todKey));
    const actualSnow = isActualSnowTrack(seasonKey, todBucket);
    const effectiveSeasonKey =
      seasonKey === 'winter' && !actualSnow
        ? todBucket === 'sunset'
          ? 'autumn'
          : 'summer'
        : seasonKey;
    const pal = SEASON_PALETTES[effectiveSeasonKey] || SEASON_PALETTES.summer;
    if (pineCanopyInst) {
      for (let i = 0; i < pinePlacements.length; i++) {
        const hex = pal.pineColors[pinePlacements[i].tintIdx % pal.pineColors.length];
        _tmpCol.setHex(hex);
        const shade = 0.88 + ((i * 37) % 100) * 0.0024;
        _tmpCol.multiplyScalar(shade);
        pineCanopyInst.setColorAt(i, _tmpCol);
      }
      if (pineCanopyInst.instanceColor) pineCanopyInst.instanceColor.needsUpdate = true;
    }
    if (decidCanopyInst) {
      for (let i = 0; i < decidPlacements.length; i++) {
        const hex = pal.decidColors[decidPlacements[i].tintIdx % pal.decidColors.length];
        _tmpCol.setHex(hex);
        const shade = 0.86 + ((i * 53) % 100) * 0.0028;
        _tmpCol.multiplyScalar(shade);
        decidCanopyInst.setColorAt(i, _tmpCol);
      }
      if (decidCanopyInst.instanceColor) decidCanopyInst.instanceColor.needsUpdate = true;
    }
    if (bushInst) {
      for (let i = 0; i < bushPlacements.length; i++) {
        const hex = pal.decidColors[bushPlacements[i].tintIdx % pal.decidColors.length];
        _tmpCol.setHex(hex).lerp(pal.grassA, 0.35);
        const shade = 0.86 + ((i * 41) % 100) * 0.0026;
        _tmpCol.multiplyScalar(shade);
        bushInst.setColorAt(i, _tmpCol);
      }
      if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    }
    if (grassTuftInst) {
      for (let i = 0; i < grassTuftPlacements.length; i++) {
        _tmpCol.copy(pal.grassA).lerp(pal.grassB, (grassTuftPlacements[i].tintIdx % 8) / 7);
        const shade = 0.88 + ((i * 29) % 100) * 0.0024;
        _tmpCol.multiplyScalar(shade);
        grassTuftInst.setColorAt(i, _tmpCol);
      }
      if (grassTuftInst.instanceColor) grassTuftInst.instanceColor.needsUpdate = true;
    }
    if (rockOutcropMat) {
      const bPal = computeBiomeSeasonPalette(seasonKey, todKey);
      rockOutcropMat.color.copy(bPal.cliff);
    }
  }
  applyForestSeasonColors(currentSeason, currentTimeOfDay);

  // -------------------------------------------------------------------------
  // 8. DISTINCT THEMED STARTING GRID ARCHITECTURE & SEQUENTIAL START LIGHTS
  //    (Built by TrackLandmarkBuilder outside |x| >= 11.5m with >= 8.0m vertical clearance)
  // -------------------------------------------------------------------------
  function setF1StartLights(litCount) {
    if (trackLandmarks && trackLandmarks.setF1StartLights) {
      trackLandmarks.setF1StartLights(litCount);
    }
  }

  function attachTrafficLightGlb() {
    // Themed starting grid arch already includes sequential red-to-green race start light pods
  }

  // -------------------------------------------------------------------------
  // 9. ATMOSPHERIC HORIZON SKY DOME (Tone-Mapped & sRGB-Synced to FogExp2!)
  // -------------------------------------------------------------------------
  const initSky = SLOWROADS_SKY_PRESETS[toLegacyTodBucket(currentTimeOfDay)] || SLOWROADS_SKY_PRESETS.day;
  const initHorizonCol = computeSlowRoadsHorizonColor(currentTimeOfDay, currentSeason, new THREE.Color());
  const skyUniforms = {
    uZenithColor: { value: initSky.zenith.clone() },
    uMidColor: { value: initSky.mid.clone() },
    uHorizonColor: { value: initHorizonCol.clone() },
    uSunGlowColor: { value: initSky.sunGlow.clone() },
    uCloudColor: { value: initSky.cloudColor.clone() },
    uSunDir: { value: initSky.sunDir.clone() },
    uSunDiskStrength: { value: initSky.sunDiskStrength },
    uStarStrength: { value: initSky.starStrength },
    uCloudStrength: { value: initSky.cloudStrength },
    uMistBandStrength: { value: initSky.mistBandStrength ?? 0.0 },
    uTime: { value: 0.0 },
  };

  const skyGeo = trackGeo(new THREE.SphereGeometry(6.8, 36, 24));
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
        uniform float uMistBandStrength;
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

          // Lock lower horizon band (dir.y <= 0.025) strictly to uHorizonColor so fogged hills
          // dissolve 100% invisibly into the sky dome with ZERO seam line!
          float bandT = smoothstep(0.025, 0.28, elev);
          vec3 skyCol = mix(uHorizonColor, uMidColor, bandT);
          skyCol = mix(skyCol, uZenithColor, smoothstep(0.22, 0.80, elev));

          // Zero-draw-call Dawn ground-mist smoothstep band (cool-slate #c8d6e3 + warm-peach #e8c6ad)
          // Strictly fades to 0 at elev <= 0.025 so the FogExp2 horizon lock stays 100% seamless!
          if (uMistBandStrength > 0.01) {
            float mistEnvelope = smoothstep(0.025, 0.095, elev) * (1.0 - smoothstep(0.095, 0.24, elev));
            vec3 coolSlateMist = vec3(0.784, 0.839, 0.890); // #c8d6e3
            vec3 warmPeachMist = vec3(0.910, 0.776, 0.678); // #e8c6ad
            float sunSide = 0.5 + 0.5 * clamp(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), -1.0, 1.0);
            vec3 mistVeilCol = mix(coolSlateMist, warmPeachMist, smoothstep(0.25, 0.85, sunSide));
            skyCol = mix(skyCol, mistVeilCol, mistEnvelope * uMistBandStrength);
          }

          // Soft Mie sun halo + crisp sun/moon disc (faded gently right at the fogged horizon floor)
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float aboveMist = smoothstep(-0.02, 0.08, dir.y);
          float sunHalo = pow(sunDot, 11.0) * 0.34 * uSunDiskStrength * aboveMist;
          float sunCore = smoothstep(0.9980, 0.9994, sunDot) * 1.10 * uSunDiskStrength * aboveMist;
          skyCol += uSunGlowColor * (sunHalo + sunCore);

          // Soft painterly high-altitude clouds dissolving cleanly above the horizon haze
          if (uCloudStrength > 0.02 && dir.y > 0.04) {
            vec2 cUv = dir.xz / (dir.y + 0.30) * 1.45 + vec2(uTime * 0.006, uTime * 0.0025);
            float c1 = skyNoise(cUv);
            float c2 = skyNoise(cUv * 2.25 + vec2(4.1, 2.7));
            float cloud = smoothstep(0.49, 0.82, c1 * 0.65 + c2 * 0.35);
            float horizonMask = smoothstep(0.05, 0.28, dir.y);
            skyCol = mix(skyCol, uCloudColor, cloud * horizonMask * uCloudStrength * 0.44);
          }

          // Crisp twinkling midnight starfield
          if (uStarStrength > 0.02 && dir.y > 0.08) {
            vec2 starCell = floor((dir.xz / (dir.y + 0.35)) * 120.0);
            float h = hash21(starCell);
            if (h > 0.992) {
              float twinkle = 0.6 + 0.4 * sin(uTime * 2.5 + h * 90.0);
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
  skyDome.name = 'SlowRoadsSkyDome';
  skyDome.position.set(centerX, BASE_GROUND_Y, centerZ);
  skyDome.frustumCulled = false;
  // Phase 1A: Unified LibreCorsa PhysicalSky renders the atmospheric sky + moving clouds globally
  skyDome.visible = false;
  rootGroup.add(skyDome);

  // -------------------------------------------------------------------------
  // 10. WINTER SNOWFALL PARTICLES (Crisp Soft Flakes, Active Only in Winter!)
  // -------------------------------------------------------------------------
  const SNOW_COUNT = 420;
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowSpeeds = new Float32Array(SNOW_COUNT);
  const snowPhases = new Float32Array(SNOW_COUNT);
  const SNOW_BOX = 0.24;
  const SNOW_H = 0.12;
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPositions[i * 3 + 0] = (Math.random() - 0.5) * SNOW_BOX;
    snowPositions[i * 3 + 1] = Math.random() * SNOW_H;
    snowPositions[i * 3 + 2] = (Math.random() - 0.5) * SNOW_BOX;
    snowSpeeds[i] = 0.016 + Math.random() * 0.018;
    snowPhases[i] = Math.random() * Math.PI * 2;
  }
  const snowGeo = trackGeo(new THREE.BufferGeometry());
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const initSnowOn = isActualSnowTrack(currentSeason, currentTimeOfDay);
    const snowMat = trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uOpacity: { value: initSnowOn ? 0.78 : 0.0 },
        },
        vertexShader: /* glsl */ `
          void main() {
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPos;
            gl_PointSize = clamp(2.8 / max(0.06, -mvPos.z), 1.5, 5.5);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          void main() {
            vec2 uv = gl_PointCoord - vec2(0.5);
            float r = length(uv);
            if (r > 0.5) discard;
            float a = smoothstep(0.5, 0.12, r) * uOpacity;
            gl_FragColor = vec4(0.95, 0.98, 1.0, a);
          }
        `,
      })
    );
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.name = 'SlowRoadsWinterSnow';
    snowPoints.frustumCulled = false;
    snowPoints.visible = initSnowOn;
    rootGroup.add(snowPoints);

    // Target states for smooth live lerping when switching Season / Time of Day
    const targetGrassA = initTerrainPal.grassA.clone();
    const targetGrassB = initTerrainPal.grassB.clone();
    const targetGrassDry = initTerrainPal.grassDry.clone();
    const targetDirt = initTerrainPal.dirt.clone();
    const targetCliff = initTerrainPal.cliff.clone();
    const targetPeak = initTerrainPal.peak.clone();
    let targetSnowMix = initTerrainPal.snowMix;

    const targetZenith = initSky.zenith.clone();
    const targetMid = initSky.mid.clone();
    const targetHorizon = initHorizonCol.clone();
    const targetSunGlow = initSky.sunGlow.clone();
    const targetCloudCol = initSky.cloudColor.clone();
    const targetSunDir = initSky.sunDir.clone();
    let targetSunDisk = initSky.sunDiskStrength;
    let targetStars = initSky.starStrength;
    let targetClouds = initSky.cloudStrength;
    let targetMistBand = initSky.mistBandStrength ?? 0.0;

    function syncSkyTargets() {
      const bucket = toLegacyTodBucket(currentTimeOfDay);
      const skyP = SLOWROADS_SKY_PRESETS[bucket] || SLOWROADS_SKY_PRESETS.day;
      targetZenith.copy(skyP.zenith);
      targetMid.copy(skyP.mid);
      computeSlowRoadsHorizonColor(currentTimeOfDay, currentSeason, targetHorizon);
      targetSunGlow.copy(skyP.sunGlow);
      targetCloudCol.copy(skyP.cloudColor);
      targetSunDir.copy(skyP.sunDir);
      targetSunDisk = skyP.sunDiskStrength;
      targetStars = skyP.starStrength;
      targetMistBand = skyP.mistBandStrength ?? 0.0;
      targetClouds = THREE.MathUtils.clamp(
        skyP.cloudStrength + (isActualSnowTrack(currentSeason, bucket) ? 0.22 : 0.0) + currentWetness * 0.25,
        0.0,
        0.95
      );
      roadUniforms.uRoadTodMode.value = roadTodCode(currentTimeOfDay);
    }
    syncSkyTargets();

    function syncBiomePaletteTargets(snapImmediate = false) {
      const bucket = toLegacyTodBucket(currentTimeOfDay);
      const pal = computeBiomeSeasonPalette(currentSeason, bucket);
      targetGrassA.copy(pal.grassA);
      targetGrassB.copy(pal.grassB);
      targetGrassDry.copy(pal.grassDry);
      targetDirt.copy(pal.dirt);
      targetCliff.copy(pal.cliff);
      targetPeak.copy(pal.peak);
      targetSnowMix = pal.snowMix;
      applyForestSeasonColors(currentSeason, bucket);
      syncSkyTargets();

      const snowNow = isActualSnowTrack(currentSeason, bucket);
      snowPoints.visible = snowNow;
      snowMat.uniforms.uOpacity.value = snowNow ? 0.78 : 0.0;

      if (snapImmediate) {
        terrainUniforms.uGrassA.value.copy(targetGrassA);
        terrainUniforms.uGrassB.value.copy(targetGrassB);
        terrainUniforms.uGrassDry.value.copy(targetGrassDry);
        terrainUniforms.uDirtCol.value.copy(targetDirt);
        terrainUniforms.uCliffCol.value.copy(targetCliff);
        terrainUniforms.uPeakCol.value.copy(targetPeak);
        terrainUniforms.uSnowMix.value = targetSnowMix;
        skyUniforms.uHorizonColor.value.copy(targetHorizon);
      }
    }

    function setSeason(seasonMode, snapImmediate = false) {
      currentSeason = normalizeSeasonMode(seasonMode);
      syncBiomePaletteTargets(snapImmediate);
      return currentSeason;
    }

    function setTimeOfDay(timeMode, snapImmediate = true) {
      const next = normalizeTimeOfDayMode(timeMode);
      const bucket = toLegacyTodBucket(next);
      currentTimeOfDay = next;
      syncBiomePaletteTargets(snapImmediate);
      const isLit = bucket === 'night' || bucket === 'sunset' || bucket === 'dawn';
      if (lampMat) {
        lampMat.color.setHex(isLit ? 0xfff7ed : 0x1e293b);
        lampMat.emissiveIntensity = bucket === 'night' ? 3.8 : isLit ? 1.9 : 0.0;
      }
      if (lampConeInst && lampConeMat) {
        lampConeInst.visible = isLit;
        lampConeMat.uniforms.uConeOpacity.value =
          bucket === 'night' ? 0.16 : isLit ? 0.085 : 0.0;
      }
      if (reflBandMat) {
        reflBandMat.emissiveIntensity = bucket === 'night' ? 2.6 : bucket === 'sunset' ? 1.2 : 0.35;
      }
      if (cornerChevrons && cornerChevrons.setTimeOfDay) {
        cornerChevrons.setTimeOfDay(bucket);
      }
      if (trackLandmarks && trackLandmarks.setTimeOfDay) {
        trackLandmarks.setTimeOfDay(bucket);
      }
      if (splitRoadSetPiece && splitRoadSetPiece.setTimeOfDay) {
        splitRoadSetPiece.setTimeOfDay(bucket);
      }
      if (continuousRoadSetPiece && continuousRoadSetPiece.setTimeOfDay) {
        continuousRoadSetPiece.setTimeOfDay(bucket);
      }
      if (villageHouses && villageHouses.setTimeOfDay) {
        villageHouses.setTimeOfDay(bucket);
      }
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
        skyUniforms.uMistBandStrength.value = targetMistBand;
      }
      return currentTimeOfDay;
    }

    function setWetness(wet01) {
      currentWetness = THREE.MathUtils.clamp(Number(wet01) || 0.0, 0.0, 1.0);
      terrainUniforms.uWetness.value = currentWetness;
      syncSkyTargets();
    }

    function setDetailLevel(quality) {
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
      isLowPower = density < 0.8;
      if (pineTrunkInst && pineCanopyInst) {
        const c = Math.floor(pinePlacements.length * density);
        pineTrunkInst.count = c;
        pineCanopyInst.count = c;
      }
      if (decidTrunkInst && decidCanopyInst) {
        const c = Math.floor(decidPlacements.length * density);
        decidTrunkInst.count = c;
        decidCanopyInst.count = c;
      }
      if (bushInst) {
        bushInst.count = Math.floor(bushPlacements.length * density);
      }
      if (grassTuftInst) {
        grassTuftInst.count = Math.floor(grassTuftPlacements.length * density);
      }
      if (villageHouses && villageHouses.setDetailLevel) {
        villageHouses.setDetailLevel(density);
      }
    }

    let lastUpdateSec = -1;
    function update(elapsedSec = 0, anchorPos = null, playerState = null) {
      const dt = lastUpdateSec < 0 ? 0.016 : Math.min(0.08, Math.max(0.001, elapsedSec - lastUpdateSec));
      lastUpdateSec = elapsedSec;
      const lerpT = 1.0 - Math.exp(-dt * 4.2);

      // Smooth seasonal & time-of-day terrain morphing
      terrainUniforms.uGrassA.value.lerp(targetGrassA, lerpT);
      terrainUniforms.uGrassB.value.lerp(targetGrassB, lerpT);
      terrainUniforms.uGrassDry.value.lerp(targetGrassDry, lerpT);
      terrainUniforms.uDirtCol.value.lerp(targetDirt, lerpT);
      terrainUniforms.uCliffCol.value.lerp(targetCliff, lerpT);
      terrainUniforms.uPeakCol.value.lerp(targetPeak, lerpT);
      terrainUniforms.uSnowMix.value = THREE.MathUtils.lerp(terrainUniforms.uSnowMix.value, targetSnowMix, lerpT);

      // Smooth sky dome time-of-day morphing
      skyUniforms.uTime.value = elapsedSec;
      skyUniforms.uZenithColor.value.lerp(targetZenith, lerpT);
      skyUniforms.uMidColor.value.lerp(targetMid, lerpT);
      skyUniforms.uHorizonColor.value.lerp(targetHorizon, lerpT);
      skyUniforms.uSunGlowColor.value.lerp(targetSunGlow, lerpT);
      skyUniforms.uCloudColor.value.lerp(targetCloudCol, lerpT);
      skyUniforms.uSunDir.value.lerp(targetSunDir, lerpT).normalize();
      skyUniforms.uSunDiskStrength.value = THREE.MathUtils.lerp(skyUniforms.uSunDiskStrength.value, targetSunDisk, lerpT);
      skyUniforms.uStarStrength.value = THREE.MathUtils.lerp(skyUniforms.uStarStrength.value, targetStars, lerpT);
      skyUniforms.uCloudStrength.value = THREE.MathUtils.lerp(skyUniforms.uCloudStrength.value, targetClouds, lerpT);
      skyUniforms.uMistBandStrength.value = THREE.MathUtils.lerp(skyUniforms.uMistBandStrength.value, targetMistBand, lerpT);

      if (oceanUniforms) {
        oceanUniforms.uTime.value = elapsedSec;
        oceanUniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);
      }

      // Keep sky dome centered on camera/car so horizon mist never clips
      if (anchorPos) {
        skyDome.position.set(anchorPos.x, BASE_GROUND_Y, anchorPos.z);
      }

      // Hard-gate snowfall strictly to actual Snow/Glacier circuits
      const isWinterNow = isActualSnowTrack(currentSeason, currentTimeOfDay);
      snowPoints.visible = isWinterNow;
      snowMat.uniforms.uOpacity.value = isWinterNow ? 0.78 : 0.0;

      // Animate gentle winter snowfall around the player car
      if (isWinterNow) {
        const ax = anchorPos ? anchorPos.x : centerX;
        const ay = anchorPos ? anchorPos.y : BASE_GROUND_Y;
        const az = anchorPos ? anchorPos.z : centerZ;
        snowPoints.position.set(ax, ay - 0.01, az);
        const posAttr = snowGeo.attributes.position;
        const arr = posAttr.array;
        const halfBox = SNOW_BOX * 0.5;
        for (let i = 0; i < SNOW_COUNT; i++) {
          let sx = arr[i * 3 + 0] + Math.sin(elapsedSec * 1.4 + snowPhases[i]) * 0.008 * dt;
          let sy = arr[i * 3 + 1] - snowSpeeds[i] * dt;
          let sz = arr[i * 3 + 2] + Math.cos(elapsedSec * 1.1 + snowPhases[i]) * 0.006 * dt;
          if (sy < 0.0) sy += SNOW_H;
          if (sx < -halfBox) sx += SNOW_BOX;
          if (sx > halfBox) sx -= SNOW_BOX;
          if (sz < -halfBox) sz += SNOW_BOX;
          if (sz > halfBox) sz -= SNOW_BOX;
          arr[i * 3 + 0] = sx;
          arr[i * 3 + 1] = sy;
          arr[i * 3 + 2] = sz;
        }
        posAttr.needsUpdate = true;
      }
      if (cornerChevrons && cornerChevrons.update) {
        cornerChevrons.update(elapsedSec);
      }
      if (trackLandmarks && trackLandmarks.update) {
        trackLandmarks.update(elapsedSec, anchorPos, playerState);
      }
      if (splitRoadSetPiece && splitRoadSetPiece.update) {
        splitRoadSetPiece.update(elapsedSec, dt, playerState);
      }
      if (continuousRoadSetPiece && continuousRoadSetPiece.update) {
        continuousRoadSetPiece.update(elapsedSec, playerState);
      }
    }

    function dispose() {
      if (cornerChevrons && cornerChevrons.dispose) {
        cornerChevrons.dispose();
      }
      if (trackLandmarks && trackLandmarks.dispose) {
        trackLandmarks.dispose();
      }
      if (splitRoadSetPiece && splitRoadSetPiece.dispose) {
        splitRoadSetPiece.dispose();
      }
      if (continuousRoadSetPiece && continuousRoadSetPiece.dispose) {
        continuousRoadSetPiece.dispose();
      }
      if (villageHouses && villageHouses.dispose) {
        villageHouses.dispose();
      }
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

  // Precompute static AABB occlusion boxes for any covered landmark spans (tunnel, overpass, skybridge)
  const circuitRainOcclusionZones = [];
  if (Array.isArray(samples) && samples.length > 0) {
    let activeType = null;
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    const flushZone = () => {
      if (!activeType || !Number.isFinite(minX)) return;
      const padXZ = activeType === 'tunnel' ? 0.032 : 0.028;
      circuitRainOcclusionZones.push({
        minX: minX - padXZ,
        maxX: maxX + padXZ,
        minY: minY - 0.008,
        maxY: maxY + 0.034,
        minZ: minZ - padXZ,
        maxZ: maxZ + padXZ,
      });
      activeType = null;
      minX = Infinity;
      maxX = -Infinity;
      minY = Infinity;
      maxY = -Infinity;
      minZ = Infinity;
      maxZ = -Infinity;
    };
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const zType =
        s && (s.landmarkZone === 'tunnel' || s.landmarkZone === 'overpass' || s.landmarkZone === 'skybridge')
          ? s.landmarkZone
          : null;
      if (zType) {
        if (activeType && activeType !== zType) flushZone();
        activeType = zType;
        const pos = s.position || s.center;
        if (!pos) continue;
        const px = Array.isArray(pos) ? pos[0] : pos.x;
        const py = Array.isArray(pos) ? pos[1] : pos.y;
        const pz = Array.isArray(pos) ? pos[2] : pos.z;
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      } else if (activeType) {
        flushZone();
      }
    }
    flushZone();
  }

  function getRainOcclusionZones(outZones) {
    if (!outZones || circuitRainOcclusionZones.length === 0) return 0;
    const n = Math.min(outZones.length, circuitRainOcclusionZones.length);
    for (let i = 0; i < n; i++) {
      const src = circuitRainOcclusionZones[i];
      const dst = outZones[i];
      dst.minX = src.minX;
      dst.maxX = src.maxX;
      dst.minY = src.minY;
      dst.maxY = src.maxY;
      dst.minZ = src.minZ;
      dst.maxZ = src.maxZ;
    }
    return n;
  }

  return {
    mapId: safeMapId,
    rootGroup,
    roadGeo,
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
    update,
    dispose,
  };
}
