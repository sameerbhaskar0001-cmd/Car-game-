import * as THREE from 'three';
import { getSharedGltfLoader, getMaxPbrAnisotropy } from './PbrAssetManager.js';
import { BASE_GROUND_Y, WORLD_UNITS_PER_METER } from './WorldTrackRegistry.js';
import { buildCornerWarningChevrons } from './CornerChevronBuilder.js';
import { createSkyStormDome } from '../rendering/skyStormDome';
import { getSharedCloudLookupTexture } from '../rendering/cloudRecipes';
import { createAsphaltPBR, createProceduralAsphaltMaps } from '../rendering/asphaltPBR';
import { createLakeWater } from '../rendering/lakeWater';
import {
  configureRoadDecalTextures,
  placeRoadDecalsAlongSpline,
} from '../rendering/roadDecals';

/**
 * Alpine Lake Pass (`alpine_pass` / `sr-alpine-pass`) — Dedicated Milestone 2 Flagship World Builder.
 *
 * Integrates ALL 20 modular Astra GLB assets under `/models/alpine/` and ALL 6 custom WebGL2 modules:
 *   - skyStormDome.ts       (atmospheric sky, volumetric Worley clouds, stars, lightning, instanced rain)
 *   - asphaltPBR.ts         (live wet puddles, aggregate grain, tyre tracks, rain ripples, specular cap)
 *   - lakeWater.ts          (deep emerald alpine basin reflecting sky/clouds/mountains/sun with shoreMap foam)
 *   - roadDecals.ts         (chunked instanced 512px PBR markings, grid boxes, finish line, wear)
 *   - colorGradingLUT.ts    (via postFXPipeline.ts)
 *   - postFXPipeline.ts     (driven lazily by src/main.js when racing on alpine_pass)
 *
 * All placements use exact meter-space tangent frames multiplied by WORLD_UNITS_PER_METER (0.003388)
 * matching the 14.0m road width and collinear Start/Finish, Tunnel, and Cable-Stayed Bridge spans.
 */

const WS = WORLD_UNITS_PER_METER;
const ROAD_WIDTH_M = 14.0;
const HALF_W_M = ROAD_WIDTH_M * 0.5;
const LAKE_Y_M = 6.2;

const GLB_URLS = {
  // Modular road kit (6)
  roadSurfaceTile: '/models/alpine/road_surface_tile.glb',
  roadCurbShoulder: '/models/alpine/road_curb_shoulder.glb',
  roadGuardrailWbeam: '/models/alpine/road_guardrail_wbeam.glb',
  roadJerseyBarrier: '/models/alpine/road_jersey_barrier.glb',
  roadStreetlampLed: '/models/alpine/road_streetlamp_led.glb',
  roadCatseyeReflector: '/models/alpine/road_catseye_reflector.glb',
  // Bridge & tunnel kit (5)
  bridgeSpanDeck: '/models/alpine/bridge_span_deck.glb',
  bridgePylonAframe: '/models/alpine/bridge_pylon_aframe.glb',
  tunnelSegment: '/models/alpine/tunnel_segment.glb',
  tunnelPortal: '/models/alpine/tunnel_portal.glb',
  alpineRoadSign: '/models/alpine/alpine_road_sign.glb',
  // Vegetation & micro-detail kit (6)
  pineTall: '/models/alpine/alpine_pine_tall.glb',
  pineCluster: '/models/alpine/alpine_pine_cluster.glb',
  canopyOverhang: '/models/alpine/alpine_canopy_overhang.glb',
  shrubBush: '/models/alpine/alpine_shrub_bush.glb',
  grassFernPatch: '/models/alpine/alpine_grass_fern_patch.glb',
  mossRockCluster: '/models/alpine/alpine_moss_rock_cluster.glb',
  // Terrain & cliff kit (3)
  boulderVerge: '/models/alpine/alpine_boulder_verge.glb',
  cliffWall: '/models/alpine/alpine_cliff_wall.glb',
  mountainRing: '/models/alpine/alpine_mountain_ring.glb',
};

const PRESET_MAP = {
  coastal_day: {
    sky: 'coastal_day',
    skyPano: '/sky/alpine_day.jpg',
    asphalt: 'dry_day',
    water: 'coastal_day',
    postFx: 'coastal_day',
    lut: 'tropical_coast',
    fogColor: 0xc2e1fa, // matched closely to skyHorizon (0xcbe9ff)
    fogDensity: 0.26,
    lampOn: 0.0,
    beaconOn: 0.15,
    deckBeaconOn: 0.45,
    sunIntensity: 2.65,
    sunColor: 0xfff3d8,
    sunDir: [0.331, 0.469, -0.819],
    hemiSky: 0x8bbef2,
    hemiGround: 0x2c3b30,
    hemiIntensity: 0.88,
    envIntensity: 1.08,
    exposure: 1.04,
    skyZenith: 0x0c49a3,
    skyHorizon: 0xcbe9ff,
    cloudRim: 0xfffaf0,
    cloudShadow: 0x6d8aa8,
    mountainTint: 0x294456,
    cloudCover: 0.40,
    rain: 0.0,
    night: 0.0,
  },
  alpine_mist: {
    sky: 'alpine_mist',
    skyPano: '/sky/alpine_day.jpg',
    asphalt: 'alpine_mist',
    water: 'alpine_mist',
    postFx: 'alpine_mist',
    lut: 'alpine_mist',
    fogColor: 0xc7d6e3, // matched closely to skyHorizon (0xd3e0ec)
    fogDensity: 0.34,
    lampOn: 0.28,
    beaconOn: 0.42,
    deckBeaconOn: 1.35,
    sunIntensity: 2.35,
    sunColor: 0xffe8c2,
    sunDir: [0.398, 0.208, -0.894],
    hemiSky: 0x99b4ca,
    hemiGround: 0x26322a,
    hemiIntensity: 0.82,
    envIntensity: 0.94,
    exposure: 1.02,
    skyZenith: 0x2c5687,
    skyHorizon: 0xd3e0ec,
    cloudRim: 0xf2f4f7,
    cloudShadow: 0x566c82,
    mountainTint: 0x283a47,
    cloudCover: 0.50,
    rain: 0.0,
    night: 0.0,
  },
  golden_sunset: {
    sky: 'golden_sunset',
    skyPano: '/sky/alpine_sunset.jpg',
    asphalt: 'golden_sunset',
    water: 'golden_sunset',
    postFx: 'golden_sunset',
    lut: 'golden_sunset',
    fogColor: 0xd8a57a, // derived from skyHorizon (0xf0ab72), slightly darker for depth
    fogDensity: 0.28,
    lampOn: 0.56,
    beaconOn: 0.78,
    deckBeaconOn: 2.35,
    sunIntensity: 2.85,
    sunColor: 0xffcc88,
    sunDir: [0.430, 0.191, -0.882],
    hemiSky: 0x7c97c2,
    hemiGround: 0x222628,
    hemiIntensity: 0.74,
    envIntensity: 0.92,
    exposure: 1.00,
    skyZenith: 0x1b3460,
    skyHorizon: 0xf0ab72,
    cloudRim: 0xffd7a3,
    cloudShadow: 0x3d4460,
    mountainTint: 0x21293c,
    cloudCover: 0.44,
    rain: 0.0,
    night: 0.0,
  },
  midnight_wet: {
    sky: 'midnight_clear',
    skyPano: '/sky/alpine_storm.jpg',
    asphalt: 'midnight_wet',
    water: 'midnight_wet',
    postFx: 'midnight_wet',
    lut: 'neon_city_night',
    fogColor: 0x1f3454, // derived from skyHorizon (0x28436b)
    fogDensity: 0.34,
    lampOn: 1.0,
    beaconOn: 1.0,
    deckBeaconOn: 3.15,
    sunIntensity: 0.68,
    sunColor: 0xa6c7f7,
    sunDir: [0.327, 0.292, -0.899],
    hemiSky: 0x3b5885,
    hemiGround: 0x0f1622,
    hemiIntensity: 0.46,
    envIntensity: 0.48,
    exposure: 0.92,
    skyZenith: 0x030b24,
    skyHorizon: 0x28436b,
    cloudRim: 0x486494,
    cloudShadow: 0x0d1a30,
    mountainTint: 0x0a1424,
    cloudCover: 0.28,
    rain: 0.0,
    night: 1.0,
  },
  heavy_storm: {
    sky: 'heavy_storm',
    skyPano: '/sky/alpine_storm.jpg',
    asphalt: 'heavy_storm',
    water: 'heavy_storm',
    postFx: 'heavy_storm',
    lut: 'heavy_storm',
    fogColor: 0x54687b, // derived from skyHorizon (0x5f7489)
    fogDensity: 0.38,
    lampOn: 1.0,
    beaconOn: 1.0,
    deckBeaconOn: 3.25,
    sunIntensity: 1.05,
    sunColor: 0xa8c3de,
    sunDir: [0.354, 0.156, -0.922],
    hemiSky: 0x5a738c,
    hemiGround: 0x182129,
    hemiIntensity: 0.64,
    envIntensity: 0.66,
    exposure: 0.96,
    skyZenith: 0x182536,
    skyHorizon: 0x5f7489,
    cloudRim: 0x8299b0,
    cloudShadow: 0x23303e,
    mountainTint: 0x1d2934,
    cloudCover: 0.72,
    rain: 1.0,
    night: 0.0,
  },
  winter_overcast: {
    sky: 'winter_overcast',
    skyPano: '/sky/alpine_day.jpg',
    asphalt: 'winter_snow',
    water: 'winter_overcast',
    postFx: 'alpine_mist',
    lut: 'winter_blue',
    fogColor: 0xd1dce7, // derived from skyHorizon (0xe0e8f0)
    fogDensity: 0.36,
    lampOn: 0.35,
    beaconOn: 0.55,
    deckBeaconOn: 1.65,
    sunIntensity: 1.85,
    sunColor: 0xf2f7ff,
    sunDir: [0.233, 0.276, -0.932],
    hemiSky: 0xb6c7d9,
    hemiGround: 0x424e5b,
    hemiIntensity: 0.84,
    envIntensity: 0.96,
    exposure: 1.00,
    skyZenith: 0x526b85,
    skyHorizon: 0xe0e8f0,
    cloudRim: 0xf2f6fa,
    cloudShadow: 0x6e8094,
    mountainTint: 0x3b4d5d,
    cloudCover: 0.64,
    rain: 0.0,
    night: 0.0,
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function fbm2(x, z) {
  return (
    0.52 * noise2D(x, z) +
    0.27 * noise2D(x * 2.07 + 13.1, z * 2.07 - 7.3) +
    0.14 * noise2D(x * 4.13 - 21.4, z * 4.13 + 19.7) +
    0.07 * noise2D(x * 8.21 + 5.2, z * 8.21 + 31.1)
  );
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function resolvePresetKey(season, timeOfDay, wetness, weatherMode = null) {
  const tod = String(timeOfDay || 'golden_hour').toLowerCase();
  const sea = String(season || 'spring').toLowerCase();
  const wx = String(weatherMode || '').toLowerCase();
  if (wx === 'heavy_storm' || wx === 'storm' || wx === 'heavy_rain') return 'heavy_storm';
  if (tod === 'midnight' || tod === 'twilight' || tod === 'night') return 'midnight_wet';
  if (wx === 'light_rain' || wx === 'rain' || wetness >= 0.55) return 'alpine_mist';
  if (tod === 'sunset' || tod === 'golden_hour') return 'golden_sunset';
  if (sea === 'winter') return 'winter_overcast';
  if (tod === 'dawn' || tod === 'morning') return 'alpine_mist';
  return 'coastal_day';
}

function createTerrainDetailTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = noise2D(x * 0.08, y * 0.08);
      const n2 = noise2D(x * 0.24 + 17.3, y * 0.24 - 9.1);
      const n3 = hash2(x, y);
      const v = Math.round(178 + (n1 - 0.5) * 58 + (n2 - 0.5) * 34 + (n3 - 0.5) * 20);
      const idx = (y * size + x) * 4;
      d[idx] = Math.max(110, Math.min(245, v));
      d[idx + 1] = Math.max(112, Math.min(245, v + 3));
      d[idx + 2] = Math.max(106, Math.min(240, v - 2));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGantryBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 512, 0);
  bg.addColorStop(0.0, '#0f172a');
  bg.addColorStop(0.5, '#1e293b');
  bg.addColorStop(1.0, '#0f172a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 0, 512, 6);
  ctx.fillRect(0, 90, 512, 6);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Orbitron", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ALPINE LAKE PASS', 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLampPoolTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255, 218, 158, 0.92)');
    g.addColorStop(0.32, 'rgba(255, 198, 128, 0.45)');
    g.addColorStop(0.7, 'rgba(255, 178, 98, 0.12)');
    g.addColorStop(1.0, 'rgba(255, 168, 88, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function extractGltfPrimitives(gltfRoot, options = {}) {
  const skipNames = options.skipNames || [];
  const prims = [];
  gltfRoot.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(gltfRoot.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  gltfRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const nm = (obj.name || '').toLowerCase();
    const matName = (obj.material?.name || '').toLowerCase();
    if (skipNames.some((s) => nm.includes(s) || matName.includes(s))) return;

    relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    const geo = obj.geometry.clone();
    geo.applyMatrix4(relMat);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    prims.push({
      name: obj.name || '',
      matName: mat?.name || '',
      geometry: geo,
      material: mat,
    });
  });
  return prims;
}

export function buildAlpineLakePassWorld(splineData, scene, initialEnv = null) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'RealWorldMap_alpine_pass';

  const gltfLoader = getSharedGltfLoader();
  const maxAniso = Math.min(8, getMaxPbrAnisotropy() || 4);
  configureRoadDecalTextures({ anisotropy: Math.min(4, maxAniso), releaseCpuData: true });

  let isDisposed = false;
  let activeCamera = initialEnv?.camera || null;
  let currentSeason = String(initialEnv?.season || 'spring').toLowerCase();
  let currentTimeOfDay = String(initialEnv?.timeOfDay || 'golden_hour').toLowerCase();
  let currentDetail = String(initialEnv?.quality || 'medium').toLowerCase();
  let currentWetness = 0.25;
  let currentTunnelFactor = 0;
  let activePresetKey = resolvePresetKey(currentSeason, currentTimeOfDay, currentWetness);
  let lastElapsed = 0;
  const lastPlayerPos = new THREE.Vector3(260 * WS, BASE_GROUND_Y + 14 * WS, 0);

  const disposableGeos = new Set();
  const disposableMats = new Set();
  const disposableTexs = new Set();
  const asphaltControllers = [];
  const allInstancedMeshes = [];
  const streetLampPositionsWu = [];
  const streetLampLensMats = [];
  const catseyeLensMats = [];
  const beaconMats = [];
  const deckBeaconMats = [];
  const tunnelLedMats = [];
  let lampPoolMesh = null;
  let lampPoolMat = null;
  let decalSet = null;
  let skyController = null;
  let lakeWater = null;
  let chevronsApi = null;
  let externalTrafficLight = null;
  let f1LensMats = [];
  let baseSunIntensity = PRESET_MAP[activePresetKey].sunIntensity;
  let mountainRingObj = null;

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

  // Dedicated lighting state exposed to main.js so Alpine reuses the scene's existing
  // atmosphere sunLight/hemiLight instead of changing NUM_DIR_LIGHTS / NUM_HEMI_LIGHTS
  // (which forces a full mobile WebGL2 shader recompile of every MeshStandardMaterial!).
  const alpineSun = new THREE.DirectionalLight(
    PRESET_MAP[activePresetKey].sunColor,
    PRESET_MAP[activePresetKey].sunIntensity
  );
  alpineSun.position.set(0.45, 0.72, -0.55);
  alpineSun.castShadow = false;
  alpineSun.visible = false;
  rootGroup.add(alpineSun);

  const alpineHemi = new THREE.HemisphereLight(
    PRESET_MAP[activePresetKey].hemiSky,
    PRESET_MAP[activePresetKey].hemiGround,
    PRESET_MAP[activePresetKey].hemiIntensity
  );
  alpineHemi.visible = false;
  rootGroup.add(alpineHemi);

  // Extract spline meter coordinates for terrain sculpting, road ribbon, and instance clearance
  const samples = Array.isArray(splineData?.samples) ? splineData.samples : [];
  const N = samples.length;
  const splineM = samples.map((s) => ({
    x: s.rawMeters ? s.rawMeters[0] : s.position[0] / WS,
    y: s.rawMeters ? s.rawMeters[1] : (s.position[1] - BASE_GROUND_Y) / WS,
    z: s.rawMeters ? s.rawMeters[2] : s.position[2] / WS,
    tx: s.tangent[0],
    ty: s.tangent[1],
    tz: s.tangent[2],
    rx: s.right[0],
    ry: s.right[1],
    rz: s.right[2],
    nx: s.normal[0],
    ny: s.normal[1],
    nz: s.normal[2],
    arcM: s.arc_meters ?? s.arc_length_m / WS,
    isBridge: Boolean(s.isBridge),
    isTunnel: Boolean(s.isTunnel),
    isStartStraight: Boolean(s.isStartStraight),
  }));

  const meta = splineData?.alpineMeta || {
    roadWidthM: ROAD_WIDTH_M,
    lakeLevelM: LAKE_Y_M,
    startStraight: { x: 260, zStart: 60, zEnd: -60, y: 14, tileCentersZ: [48, 24, 0, -24, -48] },
    tunnel: { z: -320, y: 22, xEntry: 72, xExit: -72, segmentCentersX: [60, 36, 12, -12, -36, -60], portalEntryX: 75.25, portalExitX: -75.25 },
    bridge: { z: 320, y: 14, xStart: -60, xEnd: 60, spanCentersX: [-48, -24, 0, 24, 48], pylonX: 0 },
  };

  function nearestRoadSample(xM, zM) {
    let bestD2 = Infinity;
    let best = splineM[0];
    for (let i = 0; i < N; i++) {
      const p = splineM[i];
      const dx = xM - p.x;
      const dz = zM - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return { sample: best, distM: Math.sqrt(bestD2) };
  }

  // Exact heightfield in METERS:
  //   - Deep emerald alpine lake basin RIGHT beside the inner road edge (LAKE_Y_M = 6.2m, bed at 1.2m)
  //   - Natural gently sloped mossy lakeside shoreline (no flat vertical dam wall!)
  //   - Tunnel corridor (|xM| < 94, |zM - (-320)| < 18) STRICTLY depressed BELOW roadbed (21.1m) so terrain NEVER blocks bore!
  //   - Outer perimeter smoothly tucked down behind mountainRingObj (r=444..626m) to kill horizon edge seam!
  function getTerrainHeightM(xM, zM) {
    const nBase = fbm2(xM * 0.0042, zM * 0.0042);
    const nFine = noise2D(xM * 0.025 + 4.1, zM * 0.025 - 9.2);

    // Wide central emerald lake basin reaching right up to the inner road edge + open south fjord bay
    const lakeCore = Math.hypot(xM / 252, (zM - 20) / 298);
    const bridgeBay = Math.hypot(xM / 185, (zM - 340) / 165);
    const lakeField = Math.min(lakeCore, bridgeBay);

    // Outer mountain amphitheater wall rising cleanly past 290m from center
    const outerDist = Math.hypot(xM / 320, zM / 360);
    let h = lerp(-2.5, 13.8, smoothstep(0.78, 1.08, lakeField));
    h += smoothstep(0.92, 1.48, outerDist) * (40.0 + 36.0 * nBase);
    h += (nBase - 0.5) * 14.0 * smoothstep(0.88, 1.18, lakeField) + (nFine - 0.5) * 1.4;

    // Dramatic North Tunnel mountain massif rising steeply strictly BEHIND the tunnel bore (zM < -344m!)
    if (Math.abs(xM) < 145 && zM < -342 && zM > -510) {
      const mx = 1 - smoothstep(55, 142, Math.abs(xM));
      const mz = smoothstep(-342, -372, zM) * (1 - smoothstep(-455, -510, zM));
      const massif = mx * mz;
      h = Math.max(h, lerp(h, 58.0 + 28.0 * nBase, massif));
    }

    // Carve road corridor cleanly so terrain NEVER pokes through road/tunnel/bridge
    if (N > 0) {
      const { sample, distM } = nearestRoadSample(xM, zM);
      if (sample.isBridge || (Math.abs(xM) < 68 && Math.abs(zM - meta.bridge.z) < 34)) {
        // Deep water channel directly under the entire cable-stayed bridge & pylon
        const bridgeClear = Math.max(
          smoothstep(56, 78, Math.abs(xM)),
          smoothstep(18, 42, Math.abs(zM - meta.bridge.z))
        );
        h = lerp(-3.0, h, bridgeClear);
      } else if (Math.abs(xM) < 82 && Math.abs(zM - meta.tunnel.z) < 24) {
        // STRICT tunnel clearance strictly covering the closed concrete shell (|x|<=78.5m);
        // outside |x|>=82m the normal open-road carving keeps the x=+-82..+-100 approach straight at 21.6m!
        const zOff = Math.abs(zM - meta.tunnel.z);
        const inZ = 1 - smoothstep(13, 24, zOff);
        h = lerp(h, meta.tunnel.y - 0.90, inZ);
        if (zOff < 15.5) {
          h = Math.min(h, meta.tunnel.y - 0.88);
        }
      } else {
        // Asymmetric carving: +right is outer mountain, -right is inner emerald lake!
        const signedLat = (xM - sample.x) * sample.rx + (zM - sample.z) * sample.rz;
        const roadShoulderY = sample.y - 0.85;
        if (signedLat < -0.5) {
          // Natural sloped mossy lakeside shore (starts outside road corridor so no cell chord cuts lane!)
          const dropK = smoothstep(HALF_W_M + 4.5, HALF_W_M + 24.0, distM);
          const lakeTargetY = Math.min(h, LAKE_Y_M - 3.8);
          h = lerp(roadShoulderY, lakeTargetY, dropK);
        } else {
          // Outer mountain side rises cleanly past one full 7.57m terrain cell outside the road edge
          const shoulderK = smoothstep(HALF_W_M + 6.5, HALF_W_M + 20.0, distM);
          h = lerp(roadShoulderY, h, shoulderK);
        }
        // Strictly clear 4.2° banked curves + BOTH 7.57m terrain triangle diagonals
        if (distM < HALF_W_M + 7.2) {
          h = Math.min(h, sample.y - 1.15);
        }
      }
    }

    // Tuck outer perimeter strictly INSIDE mountainRingObj (inner r=457.6m at scale 2.08) so terrain never slices ring skirt!
    const radM = Math.hypot(xM, zM);
    if (radM > 390) {
      const tuck = smoothstep(390, 446, radM);
      h = lerp(h, -18.0, tuck);
    }

    return h;
  }

  // -------------------------------------------------------------------------
  // 1. CONTINUOUS ALPINE VALLEY TERRAIN HEIGHTFIELD (1 single draw call!)
  // -------------------------------------------------------------------------
  const TERRAIN_SPAN_M = 1120;
  const TERRAIN_SEGS = 148;
  const terrainGeo = trackGeo(
    new THREE.PlaneGeometry(
      TERRAIN_SPAN_M * WS,
      TERRAIN_SPAN_M * WS,
      TERRAIN_SEGS,
      TERRAIN_SEGS
    )
  );
  terrainGeo.rotateX(-Math.PI / 2);

  const terrainHeights = new Float32Array((TERRAIN_SEGS + 1) * (TERRAIN_SEGS + 1));
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const xM = posAttr.getX(i) / WS;
    const zM = posAttr.getZ(i) / WS;
    const yM = getTerrainHeightM(xM, zM);
    posAttr.setY(i, BASE_GROUND_Y + yM * WS);
    const gx = Math.max(0, Math.min(TERRAIN_SEGS, Math.round((xM / TERRAIN_SPAN_M + 0.5) * TERRAIN_SEGS)));
    const gz = Math.max(0, Math.min(TERRAIN_SEGS, Math.round((zM / TERRAIN_SPAN_M + 0.5) * TERRAIN_SEGS)));
    terrainHeights[gz * (TERRAIN_SEGS + 1) + gx] = yM;
  }
  terrainGeo.computeVertexNormals();

  const sampleTerrainGridM = (xM, zM) => {
    const fx = Math.max(0, Math.min(TERRAIN_SEGS - 0.001, (xM / TERRAIN_SPAN_M + 0.5) * TERRAIN_SEGS));
    const fz = Math.max(0, Math.min(TERRAIN_SEGS - 0.001, (zM / TERRAIN_SPAN_M + 0.5) * TERRAIN_SEGS));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const row = TERRAIN_SEGS + 1;
    const h00 = terrainHeights[iz * row + ix];
    const h10 = terrainHeights[iz * row + ix + 1];
    const h01 = terrainHeights[(iz + 1) * row + ix];
    const h11 = terrainHeights[(iz + 1) * row + ix + 1];
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  };

  const normAttr = terrainGeo.attributes.normal;
  const colors = new Float32Array(posAttr.count * 3);
  const cBed = new THREE.Color(0x0f2428);
  const cShore = new THREE.Color(0x3a403a);
  const cMoss = new THREE.Color(0x1d3322);
  const cPine = new THREE.Color(0x152719);
  const cRock = new THREE.Color(0x383f47);
  const cScree = new THREE.Color(0x525a64);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const xM = posAttr.getX(i) / WS;
    const zM = posAttr.getZ(i) / WS;
    const yM = (posAttr.getY(i) - BASE_GROUND_Y) / WS;
    const ny = normAttr.getY(i);
    const patch = noise2D(xM * 0.035, zM * 0.035);

    if (yM < LAKE_Y_M + 0.5) {
      cTmp.copy(cBed).lerp(cShore, smoothstep(LAKE_Y_M - 3.2, LAKE_Y_M + 0.5, yM));
    } else if (yM < LAKE_Y_M + 3.2) {
      cTmp.copy(cShore).lerp(cMoss, smoothstep(LAKE_Y_M + 0.5, LAKE_Y_M + 3.2, yM));
    } else {
      cTmp.copy(cMoss).lerp(cPine, smoothstep(0.3, 0.78, patch));
    }
    const cliffBlend = 1 - smoothstep(0.68, 0.88, ny);
    cTmp.lerp(cRock, cliffBlend);
    cTmp.lerp(cScree, smoothstep(42, 70, yM) * 0.55);
    // Keep upper ridges subtle alpine slate-snow (no bright white edge aliasing)
    const snowMask = smoothstep(54, 78, yM) * smoothstep(0.55, 0.88, ny);
    cTmp.lerp(new THREE.Color(0x9caab8), snowMask * 0.52);

    const shade = 0.86 + 0.26 * patch;
    colors[i * 3] = cTmp.r * shade;
    colors[i * 3 + 1] = cTmp.g * shade;
    colors[i * 3 + 2] = cTmp.b * shade;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainDetailTex = trackTex(createTerrainDetailTexture());
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainDetailTex,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.34,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'AlpineValleyTerrain';
  terrainMesh.receiveShadow = true;
  rootGroup.add(terrainMesh);

  // -------------------------------------------------------------------------
  // 2. ALPINE LAKE WATER MODULE (lakeWater.ts) + SMOOTH 512x512 SHOREMAP
  // -------------------------------------------------------------------------
  const LAKE_SPAN_M = 1400;
  const LAKE_CENTER_Z_M = 0;
  const SHORE_SIZE = 512;
  const SHORE_RANGE_M = 42.0;
  const shoreDist = new Float32Array(SHORE_SIZE * SHORE_SIZE);
  const shoreHeight = new Float32Array(SHORE_SIZE * SHORE_SIZE);
  const shoreCellM = LAKE_SPAN_M / SHORE_SIZE;
  const shoreDiagM = shoreCellM * 1.41421356;
  for (let iy = 0; iy < SHORE_SIZE; iy++) {
    // PlaneGeometry.rotateX(-PI/2) maps v=0 -> z=+halfSpan, v=1 -> z=-halfSpan
    const v = (iy + 0.5) / SHORE_SIZE;
    const zM = LAKE_CENTER_Z_M + (0.5 - v) * LAKE_SPAN_M;
    for (let ix = 0; ix < SHORE_SIZE; ix++) {
      const u = (ix + 0.5) / SHORE_SIZE;
      const xM = (u - 0.5) * LAKE_SPAN_M;
      const insideTerrain = Math.abs(xM) <= TERRAIN_SPAN_M * 0.5 && Math.abs(zM) <= TERRAIN_SPAN_M * 0.5;
      const h = insideTerrain ? sampleTerrainGridM(xM, zM) : -18.0;
      const idx = iy * SHORE_SIZE + ix;
      shoreHeight[idx] = h;
      shoreDist[idx] = h >= LAKE_Y_M ? 0.0 : 1e6;
    }
  }
  for (let iy = 0; iy < SHORE_SIZE; iy++) {
    const row = iy * SHORE_SIZE;
    for (let ix = 0; ix < SHORE_SIZE; ix++) {
      const idx = row + ix;
      let d = shoreDist[idx];
      if (ix > 0) d = Math.min(d, shoreDist[idx - 1] + shoreCellM);
      if (iy > 0) {
        const up = idx - SHORE_SIZE;
        d = Math.min(d, shoreDist[up] + shoreCellM);
        if (ix > 0) d = Math.min(d, shoreDist[up - 1] + shoreDiagM);
        if (ix + 1 < SHORE_SIZE) d = Math.min(d, shoreDist[up + 1] + shoreDiagM);
      }
      shoreDist[idx] = d;
    }
  }
  for (let iy = SHORE_SIZE - 1; iy >= 0; iy--) {
    const row = iy * SHORE_SIZE;
    for (let ix = SHORE_SIZE - 1; ix >= 0; ix--) {
      const idx = row + ix;
      let d = shoreDist[idx];
      if (ix + 1 < SHORE_SIZE) d = Math.min(d, shoreDist[idx + 1] + shoreCellM);
      if (iy + 1 < SHORE_SIZE) {
        const dn = idx + SHORE_SIZE;
        d = Math.min(d, shoreDist[dn] + shoreCellM);
        if (ix + 1 < SHORE_SIZE) d = Math.min(d, shoreDist[dn + 1] + shoreDiagM);
        if (ix > 0) d = Math.min(d, shoreDist[dn - 1] + shoreDiagM);
      }
      shoreDist[idx] = d;
    }
  }
  const shorePixels = new Uint8Array(SHORE_SIZE * SHORE_SIZE);
  for (let i = 0; i < shorePixels.length; i++) {
    const depthM = Math.max(0.0, LAKE_Y_M - shoreHeight[i]);
    const effM = Math.min(shoreDist[i], depthM * 7.5);
    shorePixels[i] = Math.round(Math.max(0, Math.min(1, effM / SHORE_RANGE_M)) * 255);
  }
  const shoreMapTex = trackTex(new THREE.DataTexture(shorePixels, SHORE_SIZE, SHORE_SIZE, THREE.RedFormat));
  shoreMapTex.flipY = false;
  shoreMapTex.unpackAlignment = 1;
  shoreMapTex.wrapS = THREE.ClampToEdgeWrapping;
  shoreMapTex.wrapT = THREE.ClampToEdgeWrapping;
  shoreMapTex.minFilter = THREE.LinearFilter;
  shoreMapTex.magFilter = THREE.LinearFilter;
  shoreMapTex.generateMipmaps = false;
  shoreMapTex.needsUpdate = true;

  lakeWater = createLakeWater({
    cameraFar: activeCamera?.far || 12.0,
    worldScale: WS,
    widthMeters: LAKE_SPAN_M,
    lengthMeters: LAKE_SPAN_M,
    tileMeters: 16,
    foamMeters: 1.8,
    shallowMeters: 16,
    shoreMap: shoreMapTex,
    shoreRangeMeters: SHORE_RANGE_M,
    preset: PRESET_MAP[activePresetKey].water,
    transitionSeconds: 1.0,
  });
  lakeWater.mesh.position.set(0, BASE_GROUND_Y + LAKE_Y_M * WS, LAKE_CENTER_Z_M * WS);
  lakeWater.mesh.name = 'AlpineLakeWater';
  lakeWater.mesh.renderOrder = 0;
  rootGroup.add(lakeWater.mesh);

  // -------------------------------------------------------------------------
  // 3. SHARED ASPHALT PBR MAPS + CURVED 14.0m ROAD RIBBON (asphaltPBR.ts)
  // -------------------------------------------------------------------------
  const sharedAsphaltMaps = createProceduralAsphaltMaps(
    currentDetail === 'high' ? 1024 : 512,
    9321
  );
  const ribbonAsphalt = createAsphaltPBR({
    worldScale: WS,
    coordinates: 'uv',
    uvScaleMeters: [ROAD_WIDTH_M, 1.0],
    roadWidthMeters: ROAD_WIDTH_M,
    aggregateTileMeters: 1.7,
    puddleScaleMeters: 11.5,
    tintHex: 0x22262e,
    maps: sharedAsphaltMaps,
    quality: currentDetail === 'high' ? 'high' : currentDetail === 'low' ? 'low' : 'medium',
    preset: PRESET_MAP[activePresetKey].asphalt,
    tunnelFactor: 0,
    ripples: currentDetail !== 'low',
  });
  ribbonAsphalt.material.envMapIntensity = 0.85;
  asphaltControllers.push(ribbonAsphalt);

  // Build ONE continuous seamless 14.0m road ribbon around the entire 2052m loop
  // (covers Start/Finish straight, Bridge deck, AND Tunnel bore with ZERO joint bars or Z-fighting!)
  const ribbonPositions = [];
  const ribbonNormals = [];
  const ribbonUvs = [];
  const ribbonIndices = [];

  for (let i = 0; i < N; i++) {
    const a = splineM[i];
    const b = splineM[(i + 1) % N];

    const baseV = ribbonPositions.length / 3;
    const vA = a.arcM;
    const vB = i === N - 1 ? splineData.rawLengthM || a.arcM + 4 : b.arcM;
    const yOff = 0.0;

    // Left/Right vertices for start & end cross-section
    const pts = [
      [a.x - a.rx * HALF_W_M, a.y - a.ry * HALF_W_M + yOff, a.z - a.rz * HALF_W_M, 0, vA],
      [a.x + a.rx * HALF_W_M, a.y + a.ry * HALF_W_M + yOff, a.z + a.rz * HALF_W_M, 1, vA],
      [b.x - b.rx * HALF_W_M, b.y - b.ry * HALF_W_M + yOff, b.z - b.rz * HALF_W_M, 0, vB],
      [b.x + b.rx * HALF_W_M, b.y + b.ry * HALF_W_M + yOff, b.z + b.rz * HALF_W_M, 1, vB],
    ];
    for (let k = 0; k < 4; k++) {
      ribbonPositions.push(pts[k][0] * WS, BASE_GROUND_Y + pts[k][1] * WS, pts[k][2] * WS);
      const srcN = k < 2 ? a : b;
      ribbonNormals.push(srcN.nx, srcN.ny, srcN.nz);
      ribbonUvs.push(pts[k][3], pts[k][4]);
    }
    ribbonIndices.push(baseV, baseV + 1, baseV + 2, baseV + 1, baseV + 3, baseV + 2);
  }

  const roadGeo = trackGeo(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribbonPositions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(ribbonNormals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ribbonUvs, 2));
  roadGeo.setIndex(ribbonIndices);
  roadGeo.computeBoundingSphere();

  const roadRibbonMesh = new THREE.Mesh(roadGeo, ribbonAsphalt.material);
  roadRibbonMesh.name = 'AlpinePbrRoadRibbon';
  roadRibbonMesh.receiveShadow = true;
  rootGroup.add(roadRibbonMesh);

  // Kept invisible since AlpinePbrRoadRibbon is continuous and synchronous on frame 1
  const startFallbackDeck = { visible: false };

  // Subtle dark asphalt skirt directly under road edges so banked outer edges never expose a slit
  const skirtPos = [];
  const skirtIdx = [];
  const SKIRT_DROP_M = 2.6;
  for (let i = 0; i < N; i++) {
    const a = splineM[i];
    const b = splineM[(i + 1) % N];
    if (a.isBridge || b.isBridge || a.isTunnel || b.isTunnel) continue;
    for (const side of [-1, 1]) {
      const bv = skirtPos.length / 3;
      const ex = side * (HALF_W_M + 1.5);
      skirtPos.push(
        (a.x + a.rx * ex) * WS, BASE_GROUND_Y + (a.y + a.ry * ex) * WS, (a.z + a.rz * ex) * WS,
        (a.x + a.rx * ex) * WS, BASE_GROUND_Y + (a.y + a.ry * ex - SKIRT_DROP_M) * WS, (a.z + a.rz * ex) * WS,
        (b.x + b.rx * ex) * WS, BASE_GROUND_Y + (b.y + b.ry * ex) * WS, (b.z + b.rz * ex) * WS,
        (b.x + b.rx * ex) * WS, BASE_GROUND_Y + (b.y + b.ry * ex - SKIRT_DROP_M) * WS, (b.z + b.rz * ex) * WS
      );
      if (side > 0) skirtIdx.push(bv, bv + 1, bv + 2, bv + 1, bv + 3, bv + 2);
      else skirtIdx.push(bv, bv + 2, bv + 1, bv + 1, bv + 2, bv + 3);
    }
  }
  const skirtGeo = trackGeo(new THREE.BufferGeometry());
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();
  const skirtMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.94, metalness: 0 }));
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.receiveShadow = true;
  rootGroup.add(skirtMesh);

  // -------------------------------------------------------------------------
  // 4. ROAD DECAL SYSTEM (roadDecals.ts) — unified lane lines, start grid & wear
  // -------------------------------------------------------------------------
  const curvePts = splineM.map((p) => new THREE.Vector3(p.x * WS, BASE_GROUND_Y + p.y * WS, p.z * WS));
  const decalCurve = new THREE.CatmullRomCurve3(curvePts, true, 'catmullrom', 0.3);
  decalSet = placeRoadDecalsAlongSpline(decalCurve, ROAD_WIDTH_M, WS, {
    seed: 2026,
    laneCount: 4,
    startLineMeters: 0,
    gridRows: 4,
    gridRowSpacingMeters: 10,
    arrowSpacingMeters: 165,
    curbMaxRadiusMeters: 185,
    chunkMeters: 300,
    envMapIntensity: 0.8,
    enable: {
      crack: false, // Removed thick cartoon spiderweb crack decals; SHUTO tar seams live in asphaltPBR.ts
      patch: currentDetail !== 'low',
      oil: currentDetail !== 'low',
      grime: currentDetail !== 'low',
      shoulderDust: true,
      laneDashed: true,
      laneSolid: true,
      gridBox: true,
      finishLine: true,
      arrow: true,
      curb: false, // Authentic mountain pass stone curbs (no red/white F1 candy stripes!)
    },
    density: {
      crack: 0,
      patch: currentDetail === 'high' ? 7 : 4,
      oil: currentDetail === 'high' ? 10 : 5,
      grime: currentDetail === 'high' ? 8 : 4,
    },
    snap: () => {},
  });
  rootGroup.add(decalSet.group);

  // -------------------------------------------------------------------------
  // 5. FREESTANDING YELLOW CURVE CHEVRONS + F1 START/FINISH GANTRY
  // -------------------------------------------------------------------------
  chevronsApi = buildCornerWarningChevrons(splineData, rootGroup, {
    mapId: 'alpine_pass',
    neonHex: '#ffbe0b',
    turnThreshold: 0.072,
    shoulderExtra: 0.0046,
    panelScale: 0.92,
  });

  // Clean architectural F1 Start/Finish Gantry at (260, 14, 0)
  const gantryGroup = new THREE.Group();
  gantryGroup.name = 'AlpineStartGantry';
  gantryGroup.position.set(meta.startStraight.x * WS, BASE_GROUND_Y + meta.startStraight.y * WS, 0);
  const gantryDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26303d, roughness: 0.44, metalness: 0.68 }));
  const gantryTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.34, metalness: 0.48 }));
  const gantryBannerTex = trackTex(createGantryBannerTexture());
  const gantryBannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gantryBannerTex,
      emissiveMap: gantryBannerTex,
      emissive: new THREE.Color(0x9bd7ff),
      emissiveIntensity: 0.55,
      roughness: 0.38,
      metalness: 0.25,
    })
  );
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.65 * WS, 7.6 * WS, 0.85 * WS));
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, gantryDarkMat);
    p.position.set(sx * 8.1 * WS, 3.8 * WS, 0);
    gantryGroup.add(p);
  }
  const beamGeo = trackGeo(new THREE.BoxGeometry(17.2 * WS, 1.35 * WS, 1.15 * WS));
  const beam = new THREE.Mesh(beamGeo, gantryDarkMat);
  beam.position.set(0, 7.1 * WS, 0);
  gantryGroup.add(beam);
  const bannerGeo = trackGeo(new THREE.PlaneGeometry(14.8 * WS, 1.12 * WS));
  const bannerFront = new THREE.Mesh(bannerGeo, gantryBannerMat);
  bannerFront.position.set(0, 7.1 * WS, 0.59 * WS);
  gantryGroup.add(bannerFront);
  const bannerBack = new THREE.Mesh(bannerGeo, gantryBannerMat);
  bannerBack.rotation.y = Math.PI;
  bannerBack.position.set(0, 7.1 * WS, -0.59 * WS);
  gantryGroup.add(bannerBack);
  const stripeGeo = trackGeo(new THREE.BoxGeometry(16.6 * WS, 0.16 * WS, 1.2 * WS));
  const stripe = new THREE.Mesh(stripeGeo, gantryTrimMat);
  stripe.position.set(0, 7.82 * WS, 0);
  gantryGroup.add(stripe);

  const podGeo = trackGeo(new THREE.SphereGeometry(0.32 * WS, 10, 8));
  f1LensMats = [];
  for (let i = 0; i < 5; i++) {
    const lMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b1818,
        emissive: 0xff2a36,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.1,
        toneMapped: false,
      })
    );
    f1LensMats.push(lMat);
    const pod = new THREE.Mesh(podGeo, lMat);
    pod.position.set((i - 2) * 1.15 * WS, 6.24 * WS, 0.62 * WS);
    gantryGroup.add(pod);
  }
  rootGroup.add(gantryGroup);

  function setF1StartLights(litCount = 0) {
    for (let i = 0; i < f1LensMats.length; i++) {
      if (litCount < 0) {
        f1LensMats[i].emissive.setHex(0x10b981);
        f1LensMats[i].emissiveIntensity = 3.2;
      } else {
        f1LensMats[i].emissive.setHex(0xff1e2d);
        f1LensMats[i].emissiveIntensity = i < litCount ? 3.5 : 0.0;
      }
    }
  }

  function attachTrafficLightGlb(glb) {
    if (!glb || externalTrafficLight || isDisposed) return;
    externalTrafficLight = glb.clone(true);
    externalTrafficLight.position.set(meta.startStraight.x * WS, BASE_GROUND_Y + (meta.startStraight.y + 6.2) * WS, 0);
    externalTrafficLight.scale.setScalar(0.5);
    externalTrafficLight.visible = false; // keep clean architectural Alpine gantry visible
    rootGroup.add(externalTrafficLight);
  }

  // Helper: continuous cable-stay harp connecting pylon saddles directly to bridge deck rails
  function buildContinuousBridgeStayCables() {
    const cableGroup = new THREE.Group();
    cableGroup.name = 'AlpineContinuousStayCables';
    const cableMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.42,
        metalness: 0.65,
        envMapIntensity: 0.85,
      })
    );
    const anchorsX = [16, 26, 36, 46, 56];
    const pylonTopsY = [19.4, 23.0, 26.6, 30.2, 33.4];
    const pylonHalfZ = [6.36, 5.9, 5.4, 4.9, 4.35]; // rotated +PI/2 so pylon local X maps to world Z!
    const deckAnchorY = 1.48;
    const deckAnchorHalfZ = 8.75;
    const cylGeo = trackGeo(new THREE.CylinderGeometry(0.135 * WS, 0.135 * WS, 1.0, 8));
    const total = anchorsX.length * 4;
    const im = new THREE.InstancedMesh(cylGeo, cableMat, total);
    const m4 = new THREE.Matrix4();
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    let idx = 0;

    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        for (let k = 0; k < anchorsX.length; k++) {
          pA.set(
            sideX * 0.4 * WS,
            BASE_GROUND_Y + (meta.bridge.y + pylonTopsY[k]) * WS,
            (meta.bridge.z + sideZ * pylonHalfZ[k]) * WS
          );
          pB.set(
            sideX * anchorsX[k] * WS,
            BASE_GROUND_Y + (meta.bridge.y + deckAnchorY) * WS,
            (meta.bridge.z + sideZ * deckAnchorHalfZ) * WS
          );
          mid.addVectors(pA, pB).multiplyScalar(0.5);
          dir.subVectors(pB, pA);
          const len = dir.length();
          dir.divideScalar(Math.max(1e-6, len));
          q.setFromUnitVectors(up, dir);
          scl.set(1, len, 1);
          m4.compose(mid, q, scl);
          im.setMatrixAt(idx++, m4);
        }
      }
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.name = 'BridgeStayCableInstanced';
    cableGroup.add(im);
    allInstancedMeshes.push(im);
    rootGroup.add(cableGroup);
  }

  // Helper: massive tapered concrete bridge abutments, waterline caisson piers & warm amber deck-edge LED beacons
  function buildBridgeAbutmentsAndBeacons() {
    const bridgeGroup = new THREE.Group();
    bridgeGroup.name = 'AlpineBridgeAbutmentsAndBeacons';
    const concreteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x464f59,
        roughness: 0.90,
        metalness: 0.04,
        envMapIntensity: 0.42,
      })
    );
    const wetCollarMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262e36,
        roughness: 0.48,
        metalness: 0.08,
        envMapIntensity: 0.58,
      })
    );

    // 2 sculpted twin-column tapered abutment piers with cap beams anchoring both bridge ends
    const abutTopY = meta.bridge.y - 1.2;
    const abutBotY = -2.5;
    const abutH = abutTopY - abutBotY;
    const abutMidY = (abutTopY + abutBotY) * 0.5;
    const colGeo = trackGeo(new THREE.CylinderGeometry(1.15 * WS, 1.55 * WS, abutH * WS, 8));
    const capGeo = trackGeo(new THREE.BoxGeometry(3.8 * WS, 1.45 * WS, 16.4 * WS));
    const baseFootGeo = trackGeo(new THREE.BoxGeometry(4.4 * WS, 2.0 * WS, 17.2 * WS));
    for (const sideX of [-1, 1]) {
      const cap = new THREE.Mesh(capGeo, concreteMat);
      cap.position.set(sideX * 60.5 * WS, BASE_GROUND_Y + (abutTopY - 0.55) * WS, meta.bridge.z * WS);
      cap.receiveShadow = true;
      bridgeGroup.add(cap);
      for (const colZ of [-5.4, 5.4]) {
        const col = new THREE.Mesh(colGeo, concreteMat);
        col.position.set(sideX * 60.5 * WS, BASE_GROUND_Y + abutMidY * WS, (meta.bridge.z + colZ) * WS);
        col.receiveShadow = true;
        bridgeGroup.add(col);
      }
      // Wet waterline concrete footing collar right at lake level
      const collar = new THREE.Mesh(baseFootGeo, wetCollarMat);
      collar.position.set(sideX * 60.5 * WS, BASE_GROUND_Y + (LAKE_Y_M + 0.05) * WS, meta.bridge.z * WS);
      collar.receiveShadow = true;
      bridgeGroup.add(collar);
    }

    // 2 slim intermediate waterline twin-column caisson piers flanking the cable-stayed span
    const midTopY = meta.bridge.y - 2.2;
    const midH = midTopY - abutBotY;
    const midY = (midTopY + abutBotY) * 0.5;
    const cColGeo = trackGeo(new THREE.CylinderGeometry(0.85 * WS, 1.15 * WS, midH * WS, 8));
    const cCapGeo = trackGeo(new THREE.BoxGeometry(2.3 * WS, 1.1 * WS, 15.2 * WS));
    const midCollarGeo = trackGeo(new THREE.BoxGeometry(2.9 * WS, 1.7 * WS, 16.0 * WS));
    for (const sideX of [-1, 1]) {
      const cCap = new THREE.Mesh(cCapGeo, concreteMat);
      cCap.position.set(sideX * 36.0 * WS, BASE_GROUND_Y + (midTopY - 0.4) * WS, meta.bridge.z * WS);
      cCap.receiveShadow = true;
      bridgeGroup.add(cCap);
      for (const colZ of [-5.0, 5.0]) {
        const cCol = new THREE.Mesh(cColGeo, concreteMat);
        cCol.position.set(sideX * 36.0 * WS, BASE_GROUND_Y + midY * WS, (meta.bridge.z + colZ) * WS);
        cCol.receiveShadow = true;
        bridgeGroup.add(cCol);
      }
      const cCollar = new THREE.Mesh(midCollarGeo, wetCollarMat);
      cCollar.position.set(sideX * 36.0 * WS, BASE_GROUND_Y + (LAKE_Y_M + 0.05) * WS, meta.bridge.z * WS);
      cCollar.receiveShadow = true;
      bridgeGroup.add(cCollar);
    }

    // Warm amber deck-edge architectural beacon strips visible across the emerald lake
    const deckBeaconMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffb857,
        emissive: new THREE.Color(0xff9d2e),
        emissiveIntensity: PRESET_MAP[activePresetKey].deckBeaconOn,
        roughness: 0.25,
        metalness: 0.05,
        toneMapped: false,
      })
    );
    deckBeaconMats.push(deckBeaconMat);
    const barGeo = trackGeo(new THREE.BoxGeometry(3.2 * WS, 0.26 * WS, 0.26 * WS));
    const barCount = 15 * 2;
    const barIm = new THREE.InstancedMesh(barGeo, deckBeaconMat, barCount);
    const bm = new THREE.Matrix4();
    let bi = 0;
    for (const sideZ of [-1, 1]) {
      for (let k = 0; k < 15; k++) {
        const bx = lerp(-56, 56, k / 14);
        bm.makeTranslation(
          bx * WS,
          BASE_GROUND_Y + (meta.bridge.y + 1.18) * WS,
          (meta.bridge.z + sideZ * 9.14) * WS
        );
        barIm.setMatrixAt(bi++, bm);
      }
    }
    barIm.instanceMatrix.needsUpdate = true;
    barIm.computeBoundingSphere();
    barIm.name = 'BridgeAmberDeckBeacons';
    bridgeGroup.add(barIm);
    allInstancedMeshes.push(barIm);

    rootGroup.add(bridgeGroup);
  }

  // Helper: build instanced meshes for all extracted GLB primitives along matrix list
  function buildInstancedFromPrims(prims, matrices, label, opts = {}) {
    if (!prims.length || !matrices.length) return [];
    const created = [];
    const tmpCol = new THREE.Color();
    for (const prim of prims) {
      const geo = trackGeo(prim.geometry.clone());
      let mat = prim.material ? prim.material.clone() : new THREE.MeshStandardMaterial({ color: 0x808080 });
      if (opts.onMaterial) mat = opts.onMaterial(mat, prim) || mat;
      if (opts.colorFn) {
        // Three.js multiplies instanceColor with vertex color when COLOR_0 is present — preserve baked AO/moss!
        mat.vertexColors = Boolean(geo.attributes.color);
      }
      trackMat(mat);

      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) {
        im.setMatrixAt(i, matrices[i]);
        if (opts.colorFn) {
          tmpCol.setRGB(1, 1, 1);
          opts.colorFn(i, prim, tmpCol);
          im.setColorAt(i, tmpCol);
        }
      }
      im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.name = `${label}_${prim.name || 'part'}`;
      im.castShadow = Boolean(opts.castShadow);
      im.receiveShadow = opts.receiveShadow !== false;
      rootGroup.add(im);
      allInstancedMeshes.push(im);
      created.push(im);
    }
    return created;
  }

  function loadGlb(url) {
    return new Promise((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => resolve(gltf?.scene || null),
        undefined,
        (err) => {
          console.warn(`[AlpineLakePass] Failed to load ${url}:`, err);
          resolve(null);
        }
      );
    });
  }

  // Sample spline uniformly by meter interval
  function sampleEveryMeters(stepM, filterFn) {
    const out = [];
    const totalM = splineData?.rawLengthM || 2052;
    let nextS = stepM * 0.5;
    let idx = 0;
    while (nextS < totalM && idx < N) {
      while (idx < N - 1 && splineM[idx + 1].arcM < nextS) idx++;
      const s = splineM[idx];
      if (!filterFn || filterFn(s)) out.push(s);
      nextS += stepM;
    }
    return out;
  }

  // Build strictly right-handed (det = +1) world-space transform Matrix4 at meter position.
  // WorldTrackRegistry gives right = tangent x up, so (right, up, tangent) has det = -1!
  // Using zVec = right x up (= -tangent) guarantees det = +1 at every curve around the loop,
  // preventing curbs, guardrails, lamps & canopies from flipping 90° straight across the road.
  const _rhZ = new THREE.Vector3();
  const _rhR = new THREE.Vector3();
  const _rhU = new THREE.Vector3();
  const _yAxis = new THREE.Vector3(0, 1, 0);
  function makeRoadFrameMatrix(xM, yM, zM, rightVec, upVec, _fwdVec, yawOffset = 0, scale = 1) {
    _rhR.copy(rightVec).normalize();
    _rhU.copy(upVec).normalize();
    _rhZ.crossVectors(_rhR, _rhU).normalize();
    _rhU.crossVectors(_rhZ, _rhR).normalize();
    const basis = new THREE.Matrix4().makeBasis(_rhR, _rhU, _rhZ);
    const q = new THREE.Quaternion().setFromRotationMatrix(basis);
    if (yawOffset !== 0) {
      const qYaw = new THREE.Quaternion().setFromAxisAngle(_yAxis, yawOffset);
      q.multiply(qYaw);
    }
    return new THREE.Matrix4().compose(
      new THREE.Vector3(xM * WS, BASE_GROUND_Y + yM * WS, zM * WS),
      q,
      new THREE.Vector3(scale * WS, scale * WS, scale * WS)
    );
  }

  function makeFlatYMatrix(xM, yM, zM, rotY = 0, sx = 1, sy = sx, sz = sx) {
    const q = new THREE.Quaternion().setFromAxisAngle(_yAxis, rotY);
    return new THREE.Matrix4().compose(
      new THREE.Vector3(xM * WS, BASE_GROUND_Y + yM * WS, zM * WS),
      q,
      new THREE.Vector3(sx * WS, sy * WS, sz * WS)
    );
  }

  const _tiltEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  function makeTiltedYMatrix(xM, yM, zM, rotY, tiltX, tiltZ, sx = 1, sy = sx, sz = sx) {
    _tiltEuler.set(tiltX, rotY, tiltZ, 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(_tiltEuler);
    return new THREE.Matrix4().compose(
      new THREE.Vector3(xM * WS, BASE_GROUND_Y + yM * WS, zM * WS),
      q,
      new THREE.Vector3(sx * WS, sy * WS, sz * WS)
    );
  }

  function upgradeDeckMaterial(origMat, tunnelFactor, uvScaleM) {
    const ctrl = createAsphaltPBR({
      worldScale: WS,
      coordinates: 'uv',
      uvScaleMeters: uvScaleM,
      roadWidthMeters: ROAD_WIDTH_M,
      aggregateTileMeters: 1.7,
      puddleScaleMeters: 11.5,
      maps: sharedAsphaltMaps,
      source: origMat?.isMeshStandardMaterial ? origMat : undefined,
      useExistingMaps: Boolean(origMat?.map),
      tintHex: 0x626770,
      quality: currentDetail === 'high' ? 'high' : currentDetail === 'low' ? 'low' : 'medium',
      preset: PRESET_MAP[activePresetKey].asphalt,
      tunnelFactor,
      ripples: tunnelFactor < 0.5 && currentDetail !== 'low',
    });
    asphaltControllers.push(ctrl);
    return ctrl.material;
  }

  // -------------------------------------------------------------------------
  // 6. LOAD & ASSEMBLE ALL 20 MODULAR GLBs IN PARALLEL
  // -------------------------------------------------------------------------
  const loadKeys = Object.keys(GLB_URLS);
  let loadedAssetCount = 0;
  const loadPromise = Promise.allSettled(
    loadKeys.map((k) =>
      loadGlb(GLB_URLS[k]).then((val) => {
        loadedAssetCount++;
        return val;
      })
    )
  ).then((results) => {
    if (isDisposed) return;
    const assets = {};
    loadKeys.forEach((k, i) => {
      assets[k] = results[i].status === 'fulfilled' ? results[i].value : null;
    });

    // Helper for crisp material tuning (no flat washed-out albedo, proper mipmap anisotropy)
    const tuneGlbMat = (m, envMul = 0.72) => {
      if (!m) return m;
      if (m.map) m.map.anisotropy = maxAniso;
      if (m.normalMap) m.normalMap.anisotropy = maxAniso;
      if ('envMapIntensity' in m) m.envMapIntensity = envMul;
      return m;
    };

    // --- 6A. Road Surface Tile skipped: AlpinePbrRoadRibbon covers full 2052m seamlessly (zero seam bar!) ---
    startFallbackDeck.visible = false;

    // --- 6B. Cable-Stayed Bridge (5× spans + 1× hero A-frame pylon + abutments + beacons + stay cables!) ---
    if (assets.bridgeSpanDeck) {
      // Skip duplicate GLB asphalt, chopped stub cables & painted stripes (continuous road ribbon + decals own top surface)
      const prims = extractGltfPrimitives(assets.bridgeSpanDeck, {
        skipNames: ['bridge_asphalt_top', 'bridge_stay_cables', 'bridge_span_deck_paint'],
      });
      const spanMats = meta.bridge.spanCentersX.map((cx) =>
        makeFlatYMatrix(cx, meta.bridge.y, meta.bridge.z, Math.PI / 2, 1)
      );
      buildInstancedFromPrims(prims, spanMats, 'BridgeSpan', {
        castShadow: true,
        receiveShadow: true,
        onMaterial: (m, prim) => {
          if (prim.matName === 'amber' && 'emissive' in m) {
            m.emissive = new THREE.Color(0xffa438);
            m.emissiveIntensity = PRESET_MAP[activePresetKey].deckBeaconOn;
            m.toneMapped = false;
            deckBeaconMats.push(m);
          }
          return tuneGlbMat(m, 0.62);
        },
      });
      buildContinuousBridgeStayCables();
      buildBridgeAbutmentsAndBeacons();
    }

    if (assets.bridgePylonAframe) {
      const pylon = assets.bridgePylonAframe.clone(true);
      pylon.position.set(meta.bridge.pylonX * WS, BASE_GROUND_Y + meta.bridge.y * WS, meta.bridge.z * WS);
      pylon.rotation.y = Math.PI / 2;
      pylon.scale.setScalar(WS);
      pylon.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const m = o.material ? o.material.clone() : null;
        if (m) {
          const on = (o.name || '').toLowerCase();
          const mn = (m.name || '').toLowerCase();
          if (o.geometry && o.geometry.attributes?.position && mn !== 'grating' && !on.includes('beacon')) {
            const gClone = o.geometry.clone();
            const posA = gClone.attributes.position;
            const prevCol = gClone.attributes.color;
            const aoArr = new Float32Array(posA.count * 3);
            for (let i = 0; i < posA.count; i++) {
              const ly = posA.getY(i);
              // Darker damp base near waterline/deck (y <= 4m -> 0.50), sunlit apex (y >= 32m -> 1.0)
              const k = smoothstep(-8, 30, ly);
              const ao = lerp(0.50, 1.0, k);
              const br = prevCol ? prevCol.getX(i) : 1.0;
              const bg = prevCol ? prevCol.getY(i) : 1.0;
              const bb = prevCol ? prevCol.getZ(i) : 1.0;
              aoArr[i * 3] = br * ao;
              aoArr[i * 3 + 1] = bg * ao;
              aoArr[i * 3 + 2] = bb * ao;
            }
            gClone.setAttribute('color', new THREE.BufferAttribute(aoArr, 3));
            o.geometry = trackGeo(gClone);
          }
          m.vertexColors = Boolean(o.geometry?.attributes?.color);
          if (mn === 'grating') {
            m.alphaTest = 0.45;
            m.side = THREE.DoubleSide;
          }
          tuneGlbMat(m, mn === 'steel' ? 0.72 : 0.48);
          if (on.includes('beacon') && (mn === 'red' || !mn.includes('steel'))) {
            m.emissive = new THREE.Color(0xff1e2d);
            m.emissiveIntensity = PRESET_MAP[activePresetKey].beaconOn * 3.0;
            m.toneMapped = false;
            beaconMats.push(m);
          }
          trackMat(m);
          o.material = m;
        }
      });
      rootGroup.add(pylon);
    }

    // --- 6C. Alpine Tunnel (6× 24m segments + 2× outward-facing portals!) ---
    if (assets.tunnelSegment) {
      const prims = extractGltfPrimitives(assets.tunnelSegment, {
        skipNames: ['tunnel_asphalt_top', 'tunnel_segment_paint'],
      });
      const segMats = meta.tunnel.segmentCentersX.map((cx) =>
        makeFlatYMatrix(cx, meta.tunnel.y, meta.tunnel.z, -Math.PI / 2, 1)
      );
      buildInstancedFromPrims(prims, segMats, 'TunnelSeg', {
        receiveShadow: true,
        onMaterial: (m, prim) => {
          const mn = (prim.matName || '').toLowerCase();
          if (prim.name.toLowerCase().includes('led') || mn === 'led') {
            m.color = new THREE.Color(0xeaf8ff);
            m.emissive = new THREE.Color(0xa6ecff);
            m.emissiveIntensity = 3.0;
            m.toneMapped = false;
            tunnelLedMats.push(m);
          } else if (mn === 'amber') {
            m.emissive = new THREE.Color(0xff9f2e);
            m.emissiveIntensity = 2.0;
            m.toneMapped = false;
            deckBeaconMats.push(m);
          } else if (mn === 'ceramic_tile') {
            m.roughness = 0.28;
            m.metalness = 0.08;
            if (m.color) m.color.setHex(0x6e7b88);
            return tuneGlbMat(m, 0.44);
          }
          return tuneGlbMat(m, 0.48);
        },
      });
    }

    if (assets.tunnelPortal) {
      // New portal bounds: x=[-18..18], y=[0..9.5], z=[-3.25..8.5] facing +Z outward (zero road/paint!)
      const prims = extractGltfPrimitives(assets.tunnelPortal, {
        skipNames: ['tunnel_asphalt_top', 'tunnel_portal_paint'],
      });
      const portalMats = [
        makeFlatYMatrix(meta.tunnel.portalEntryX, meta.tunnel.y, meta.tunnel.z, Math.PI / 2, 1),
        makeFlatYMatrix(meta.tunnel.portalExitX, meta.tunnel.y, meta.tunnel.z, -Math.PI / 2, 1),
      ];
      buildInstancedFromPrims(prims, portalMats, 'TunnelPortal', {
        castShadow: true,
        receiveShadow: true,
        onMaterial: (m, prim) => {
          const mn = (prim.matName || '').toLowerCase();
          if (prim.name.toLowerCase().includes('led') || mn === 'led') {
            m.color = new THREE.Color(0xeefaff);
            m.emissive = new THREE.Color(0x9eeaff);
            m.emissiveIntensity = 2.6;
            m.toneMapped = false;
            tunnelLedMats.push(m);
          } else if (mn === 'lane_sign' || mn === 'plaque') {
            if (m.map) m.emissiveMap = m.map;
            m.emissive = new THREE.Color(mn === 'lane_sign' ? 0xdfffea : 0xfff5e0);
            m.emissiveIntensity = mn === 'lane_sign' ? 1.25 : 0.42;
          }
          return tuneGlbMat(m, 0.54);
        },
      });
    }

    // --- 6D. Modular Curb Shoulders (24m), W-Beam Guardrails (12m), Jersey Barriers (6m) ---
    const openRoadFilter = (s) => {
      if (s.isBridge || s.isTunnel) return false;
      if (Math.abs(s.z - meta.tunnel.z) < 22 && Math.abs(s.x) < 92) return false;
      if (Math.abs(s.z - meta.bridge.z) < 22 && Math.abs(s.x) < 70) return false;
      return true;
    };

    const rVec = new THREE.Vector3();
    const uVec = new THREE.Vector3();
    const fVec = new THREE.Vector3();

    if (assets.roadCurbShoulder) {
      const prims = extractGltfPrimitives(assets.roadCurbShoulder);
      const curbMats = [];
      const samples24 = sampleEveryMeters(24.0, openRoadFilter);
      const curbOffM = HALF_W_M + 0.08;
      for (const s of samples24) {
        rVec.set(s.rx, s.ry, s.rz);
        uVec.set(s.nx, s.ny, s.nz);
        fVec.set(s.tx, s.ty, s.tz);
        curbMats.push(
          makeRoadFrameMatrix(s.x + s.rx * curbOffM, s.y + s.ry * curbOffM - 0.025, s.z + s.rz * curbOffM, rVec, uVec, fVec, 0, 1)
        );
        curbMats.push(
          makeRoadFrameMatrix(s.x - s.rx * curbOffM, s.y - s.ry * curbOffM - 0.025, s.z - s.rz * curbOffM, rVec, uVec, fVec, Math.PI, 1)
        );
      }
      buildInstancedFromPrims(prims, curbMats, 'RoadCurb', {
        receiveShadow: true,
        onMaterial: (m, prim) => {
          const mn = (prim.matName || '').toLowerCase();
          // Re-tone garish F1 red/white candy curbs into weathered alpine granite/concrete!
          if (mn.includes('rumble_curb') || mn.includes('curb_white')) {
            m.map = null;
            m.color = new THREE.Color(mn.includes('rumble') ? 0x444950 : 0x5c626a);
            m.roughness = 0.80;
            m.metalness = 0.03;
          } else if (mn.includes('shoulder')) {
            m.color = new THREE.Color(0x4b4e52);
            m.roughness = 0.84;
          }
          return tuneGlbMat(m, 0.56);
        },
      });
    }

    if (assets.roadGuardrailWbeam) {
      const prims = extractGltfPrimitives(assets.roadGuardrailWbeam);
      const railMats = [];
      const samples12 = sampleEveryMeters(12.0, openRoadFilter);
      for (const s of samples12) {
        rVec.set(s.rx, s.ry, s.rz);
        uVec.set(s.nx, s.ny, s.nz);
        fVec.set(s.tx, s.ty, s.tz);
        railMats.push(
          makeRoadFrameMatrix(s.x + s.rx * 7.79, s.y + s.ry * 7.79, s.z + s.rz * 7.79, rVec, uVec, fVec, 0, 1)
        );
        railMats.push(
          makeRoadFrameMatrix(s.x - s.rx * 7.79, s.y - s.ry * 7.79, s.z - s.rz * 7.79, rVec, uVec, fVec, Math.PI, 1)
        );
      }
      buildInstancedFromPrims(prims, railMats, 'GuardrailW', {
        receiveShadow: true,
        onMaterial: (m, prim) => {
          const mn = (prim.matName || '').toLowerCase();
          if (prim.name.toLowerCase().includes('reflector')) {
            m.emissive = new THREE.Color(0xffb443);
            m.emissiveIntensity = 0.8 + PRESET_MAP[activePresetKey].lampOn * 1.4;
            catseyeLensMats.push(m);
          } else if (mn.includes('galvanized')) {
            m.color = new THREE.Color(0x88919a);
            m.metalness = 0.72;
            m.roughness = 0.42;
          } else if (mn.includes('posts')) {
            m.color = new THREE.Color(0x464c52);
            m.metalness = 0.55;
            m.roughness = 0.58;
          }
          return tuneGlbMat(m, 0.78);
        },
      });
    }

    if (assets.roadJerseyBarrier) {
      const prims = extractGltfPrimitives(assets.roadJerseyBarrier);
      const jbMats = [];
      // Tunnel entry/exit concrete tapers
      for (const xPos of [82, 88, 94, -82, -88, -94]) {
        for (const side of [-1, 1]) {
          jbMats.push(makeFlatYMatrix(xPos, meta.tunnel.y, meta.tunnel.z + side * 7.45, Math.PI / 2, 1));
        }
      }
      // Bridge approach concrete tapers
      for (const xPos of [-63, -69, -75, 63, 69, 75]) {
        for (const side of [-1, 1]) {
          jbMats.push(makeFlatYMatrix(xPos, meta.bridge.y, meta.bridge.z + side * 7.45, Math.PI / 2, 1));
        }
      }
      buildInstancedFromPrims(prims, jbMats, 'JerseyBarrier', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.65) });
    }

    // --- 6E. LED Streetlamps + Soft Additive Ground Pools (NO dynamic PointLights!) ---
    if (assets.roadStreetlampLed) {
      const prims = extractGltfPrimitives(assets.roadStreetlampLed);
      const lampMats = [];
      const poolMats = [];
      const lampSamples = sampleEveryMeters(36.0, openRoadFilter);
      streetLampPositionsWu.length = 0;

      for (let i = 0; i < lampSamples.length; i++) {
        const s = lampSamples[i];
        const side = i % 2 === 0 ? 1 : -1;
        rVec.set(s.rx, s.ry, s.rz);
        uVec.set(s.nx, s.ny, s.nz);
        fVec.set(s.tx, s.ty, s.tz);
        const lx = s.x + s.rx * side * 8.15;
        const ly = s.y + s.ry * side * 8.15;
        const lz = s.z + s.rz * side * 8.15;
        lampMats.push(makeRoadFrameMatrix(lx, ly, lz, rVec, uVec, fVec, side > 0 ? 0 : Math.PI, 1));

        // Lamp head hangs 2.9m inward over the lane at y + 8.8m
        const hx = s.x + s.rx * side * 5.25;
        const hy = s.y + 8.8;
        const hz = s.z + s.rz * side * 5.25;
        streetLampPositionsWu.push(new THREE.Vector3(hx * WS, BASE_GROUND_Y + hy * WS, hz * WS));

        // Soft warm road light pool directly beneath lamp head (compact so it never floods half the highway)
        poolMats.push(makeFlatYMatrix(s.x + s.rx * side * 3.8, s.y + 0.04, s.z + s.rz * side * 3.8, 0, 7.0, 1, 8.0));
      }

      buildInstancedFromPrims(prims, lampMats, 'StreetlampLED', {
        receiveShadow: false,
        onMaterial: (m, prim) => {
          if (prim.name.toLowerCase().includes('lens') || prim.matName === 'lamp_lens') {
            m.color = new THREE.Color(0xfff1d6);
            m.emissive = new THREE.Color(0xffd089);
            m.emissiveIntensity = PRESET_MAP[activePresetKey].lampOn * 3.4;
            m.toneMapped = false;
            streetLampLensMats.push(m);
          }
          return tuneGlbMat(m, 0.78);
        },
      });

      const poolGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
      poolGeo.rotateX(-Math.PI / 2);
      const poolTex = trackTex(createLampPoolTexture());
      lampPoolMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: poolTex,
          transparent: true,
          opacity: PRESET_MAP[activePresetKey].lampOn * 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -5,
        })
      );
      lampPoolMesh = new THREE.InstancedMesh(poolGeo, lampPoolMat, poolMats.length);
      poolMats.forEach((mm, idx) => lampPoolMesh.setMatrixAt(idx, mm));
      lampPoolMesh.instanceMatrix.needsUpdate = true;
      lampPoolMesh.computeBoundingSphere();
      lampPoolMesh.visible = PRESET_MAP[activePresetKey].lampOn > 0.08;
      lampPoolMesh.name = 'StreetlampLightPools';
      rootGroup.add(lampPoolMesh);
      allInstancedMeshes.push(lampPoolMesh);
    }

    // --- 6F. Cat's-Eye Road Reflectors ---
    if (assets.roadCatseyeReflector) {
      const prims = extractGltfPrimitives(assets.roadCatseyeReflector);
      const catMats = [];
      const catSamples = sampleEveryMeters(16.0, (s) => !s.isStartStraight || Math.abs(s.z) > 12);
      for (const s of catSamples) {
        for (const lat of [-3.5, 0, 3.5]) {
          catMats.push(
            makeFlatYMatrix(
              s.x + s.rx * lat,
              s.y + (s.isStartStraight && Math.abs(s.z) < 60 ? 0.015 : 0.006),
              s.z + s.rz * lat,
              Math.atan2(s.tx, s.tz),
              1.1
            )
          );
        }
      }
      buildInstancedFromPrims(prims, catMats, 'Catseye', {
        receiveShadow: false,
        onMaterial: (m, prim) => {
          if (prim.name.toLowerCase().includes('lens') || prim.matName === 'catseye_lens') {
            m.emissive = new THREE.Color(0xffe094);
            m.emissiveIntensity = 0.65 + PRESET_MAP[activePresetKey].lampOn * 2.2;
            m.toneMapped = false;
            catseyeLensMats.push(m);
          }
          return tuneGlbMat(m, 0.85);
        },
      });
    }

    // --- 6G. Alpine Road Approach Signs (new 1024x512 sign_plate faces +Z!) ---
    if (assets.alpineRoadSign) {
      const prims = extractGltfPrimitives(assets.alpineRoadSign);
      const signSpots = [
        { x: 96, y: meta.tunnel.y, z: meta.tunnel.z - 8.9, rotY: Math.PI / 2 },   // tunnel entry facing +X
        { x: -84, y: meta.bridge.y, z: meta.bridge.z + 8.9, rotY: -Math.PI / 2 }, // bridge entry facing -X
        { x: 268.9, y: meta.startStraight.y, z: -88, rotY: 0 },                   // start straight facing +Z
        { x: -279.0, y: 11.4, z: 92, rotY: Math.PI },                             // west shore curve facing -Z
      ];
      const signMats = signSpots.map((sp) => makeFlatYMatrix(sp.x, sp.y - 0.06, sp.z, sp.rotY, 1.0));
      buildInstancedFromPrims(prims, signMats, 'AlpineRoadSign', {
        receiveShadow: true,
        onMaterial: (m, prim) => {
          if ((prim.matName || '').toLowerCase() === 'sign_plate') {
            m.side = THREE.DoubleSide;
            if (m.map) {
              m.emissiveMap = m.map;
              m.emissive = new THREE.Color(0xffffff);
              m.emissiveIntensity = 0.48;
              m.roughness = 0.28;
            } else {
              console.warn('[AlpineSign] sign_plate material has no baseColor map');
            }
          }
          return tuneGlbMat(m, 0.80);
        },
      });
    }

    // --- 6H. Layered Slate-Granite Cliff Walls Strictly Above/Behind New Tunnel (zero bore clip!) ---
    if (assets.cliffWall) {
      const prims = extractGltfPrimitives(assets.cliffWall);
      // New alpine_cliff_wall.glb bounds: x=[-14..14], y=[-4..26], z=[-8..6] (COLOR_0 moss/damp/AO!)
      // New tunnel_segment outer roof: y = 22 + 8.0 = 30.0m, portal top: y = 22 + 9.5 = 31.5m
      // Use wider, LOW, gently recessed/angled rock ledges (scaleY 0.50–0.64 -> height 15–19m) so NO flat vertical cut tower juts into the sky!
      const cliffMats = [
        // Low wide rock brow tucked recessed behind portal top (minY = 22 + 12.2 - 4*0.56 = 31.96m > 31.5m)
        makeFlatYMatrix(38, meta.tunnel.y + 12.2, meta.tunnel.z - 16, 0.14, 1.65, 0.54, 1.25),
        makeFlatYMatrix(0, meta.tunnel.y + 12.6, meta.tunnel.z - 18, -0.05, 1.95, 0.62, 1.35),
        makeFlatYMatrix(-38, meta.tunnel.y + 12.2, meta.tunnel.z - 16, -0.14, 1.65, 0.54, 1.25),
        // Broad layered mountain backing behind tunnel shell (z=-320-26=-346, maxZ < -338m)
        makeFlatYMatrix(52, meta.tunnel.y - 2.0, meta.tunnel.z - 28, 0.18, 1.85, 0.88, 1.25),
        makeFlatYMatrix(0, meta.tunnel.y - 1.5, meta.tunnel.z - 30, 0.02, 2.15, 0.96, 1.30),
        makeFlatYMatrix(-52, meta.tunnel.y - 2.0, meta.tunnel.z - 28, -0.18, 1.85, 0.88, 1.25),
        // Portal cheek shoulders tapering naturally into the flanking hillside
        makeFlatYMatrix(86, meta.tunnel.y - 5.5, meta.tunnel.z - 20, 0.42, 1.25, 0.72, 1.05),
        makeFlatYMatrix(92, meta.tunnel.y - 6.0, meta.tunnel.z + 22, 2.65, 1.15, 0.64, 1.0),
        makeFlatYMatrix(-86, meta.tunnel.y - 5.5, meta.tunnel.z - 20, -0.42, 1.25, 0.72, 1.05),
        makeFlatYMatrix(-92, meta.tunnel.y - 6.0, meta.tunnel.z + 22, -2.65, 1.15, 0.64, 1.0),
      ];
      // Grounded mossy slate rock escarpments deeply embedded into outer hillside
      const cliffSamples = sampleEveryMeters(64.0, (s) => !s.isBridge && !s.isTunnel && s.z < -110);
      for (const s of cliffSamples) {
        const distOut = 42.0;
        const cx = s.x + s.rx * distOut;
        const cz = s.z + s.rz * distOut;
        if (Math.hypot(cx, cz) > 420) continue;
        const cy = getTerrainHeightM(cx, cz) - 10.5;
        cliffMats.push(makeFlatYMatrix(cx, cy, cz, Math.atan2(-s.rx, -s.rz), 1.4, 0.92, 1.1));
      }
      buildInstancedFromPrims(prims, cliffMats, 'AlpineCliff', {
        receiveShadow: true,
        onMaterial: (m, prim) => {
          m.roughness = 0.93;
          m.metalness = 0.0;
          m.vertexColors = Boolean(prim.geometry.attributes.color);
          return tuneGlbMat(m, 0.45);
        },
      });
    }

    // --- 6I. Vegetation & Micro-Detail Scatter (organic jitter, lean, per-instance tints & far-shore groves!) ---
    const rnd = mulberry32(42069);
    const FOLIAGE_TINTS = [0xbcd9cf, 0xd4ead4, 0xe8f5da, 0xfaf3cf, 0xdfeede, 0xc7e0c2];
    const LARCH_TINT = 0xffe0ad;
    const ROCK_TINTS = [0xd4dde6, 0xecebe6, 0xdfe5d2, 0xc8d2da, 0xe2dfd5];

    const tuneFoliageMat = (m, envMul = 0.82) => {
      if (!m) return m;
      const mn = (m.name || '').toLowerCase();
      if (mn.includes('foliage') || mn.includes('mask') || mn.includes('fern')) {
        m.roughness = 0.80;
        m.metalness = 0.0;
        m.alphaTest = 0.45;
        m.side = THREE.DoubleSide;
        return tuneGlbMat(m, envMul);
      }
      return tuneGlbMat(m, 0.56);
    };

    const makeFoliageColorFn = (allowLarch = false, seedOffset = 0) => (i, prim, out) => {
      const mn = (prim.matName || '').toLowerCase();
      const h = hash2(i + seedOffset * 131, seedOffset * 71 + 17);
      if (mn.includes('bark')) {
        const b = 0.84 + h * 0.28;
        out.setRGB(b, b * 0.96, b * 0.92);
        return;
      }
      if (allowLarch && h > 0.915) {
        out.setHex(LARCH_TINT);
      } else {
        const ti = Math.floor(hash2(i * 17 + seedOffset, seedOffset + 9) * FOLIAGE_TINTS.length) % FOLIAGE_TINTS.length;
        out.setHex(FOLIAGE_TINTS[ti]);
      }
      const l = 0.88 + hash2(i + 5, seedOffset + 43) * 0.24;
      out.multiplyScalar(l);
    };

    const makeRockColorFn = (seedOffset = 0) => (i, prim, out) => {
      const mn = (prim.matName || '').toLowerCase();
      if (mn.includes('moss')) {
        const ti = Math.floor(hash2(i * 13 + seedOffset, 29) * FOLIAGE_TINTS.length) % FOLIAGE_TINTS.length;
        out.setHex(FOLIAGE_TINTS[ti]);
        out.multiplyScalar(0.86 + hash2(i, seedOffset + 3) * 0.26);
        return;
      }
      const ti = Math.floor(hash2(i * 19 + seedOffset, 7) * ROCK_TINTS.length) % ROCK_TINTS.length;
      out.setHex(ROCK_TINTS[ti]);
      out.multiplyScalar(0.84 + hash2(i + 3, seedOffset + 11) * 0.28);
    };

    const isClearOfSpecialZones = (xM, zM) => {
      if (Math.abs(xM) < 118 && Math.abs(zM - meta.tunnel.z) < 38) return false;
      if (Math.abs(xM) < 76 && Math.abs(zM - meta.bridge.z) < 26) return false;
      return true;
    };
    const sampleMinGroundM = (xM, zM, rM) => {
      const h0 = sampleTerrainGridM(xM, zM);
      if (rM <= 0.1) return { minY: h0, maxDiff: 0 };
      const h1 = sampleTerrainGridM(xM + rM, zM);
      const h2 = sampleTerrainGridM(xM - rM, zM);
      const h3 = sampleTerrainGridM(xM, zM + rM);
      const h4 = sampleTerrainGridM(xM, zM - rM);
      const minY = Math.min(h0, h1, h2, h3, h4);
      const maxY = Math.max(h0, h1, h2, h3, h4);
      return { minY, maxDiff: maxY - minY };
    };

    const scatterOnRoadSide = (
      stepM,
      minOffM,
      maxOffM,
      sideMode,
      filterFn,
      sinkM,
      minScale,
      maxScale,
      minWaterM = LAKE_Y_M + 0.8,
      probeRadiusM = 2.0,
      maxSlopeDiffM = 8.0,
      leanMaxRad = 0.0,
      jitterFrac = 0.34
    ) => {
      const mats = [];
      const row = sampleEveryMeters(stepM, filterFn);
      for (const s of row) {
        const sides =
          sideMode === 'outer'
            ? [1]
            : sideMode === 'inner'
              ? [-1]
              : sideMode === true || sideMode === 'both'
                ? [-1, 1]
                : [rnd() < 0.5 ? -1 : 1];
        for (const side of sides) {
          const off = lerp(minOffM, maxOffM, rnd());
          const arcJit = (rnd() * 2 - 1) * stepM * jitterFrac;
          const xM = s.x + s.rx * side * off + s.tx * arcJit;
          const zM = s.z + s.rz * side * off + s.tz * arcJit;
          if (!isClearOfSpecialZones(xM, zM)) continue;
          const { minY, maxDiff } = sampleMinGroundM(xM, zM, probeRadiusM);
          if (minY < minWaterM || maxDiff > maxSlopeDiffM) continue;
          const scl = lerp(minScale, maxScale, rnd());
          if (leanMaxRad > 0) {
            const tx = (rnd() * 2 - 1) * leanMaxRad;
            const tz = (rnd() * 2 - 1) * leanMaxRad;
            mats.push(makeTiltedYMatrix(xM, minY - sinkM * scl, zM, rnd() * Math.PI * 2, tx, tz, scl, scl * lerp(0.92, 1.12, rnd()), scl));
          } else {
            mats.push(makeFlatYMatrix(xM, minY - sinkM * scl, zM, rnd() * Math.PI * 2, scl));
          }
        }
      }
      return mats;
    };

    // Scenic far-shore pine groves filling outer hillsides visible across the lake
    const scatterScenicGroves = (targetCount, minScale, maxScale, sinkM) => {
      const mats = [];
      let tries = 0;
      const maxTries = targetCount * 8;
      while (mats.length < targetCount && tries < maxTries) {
        tries++;
        const ang = rnd() * Math.PI * 2;
        const rad = lerp(240, 445, rnd());
        const cx = Math.cos(ang) * rad;
        const cz = Math.sin(ang) * rad;
        if (!isClearOfSpecialZones(cx, cz)) continue;
        // Skip tunnel massif roof zone & road corridor so no tree pokes onto asphalt
        const { minY, maxDiff } = sampleMinGroundM(cx, cz, 4.0);
        if (minY < LAKE_Y_M + 1.4 || minY > 56.0 || maxDiff > 9.5) continue;
        const { distM } = nearestRoadSample(cx, cz);
        if (distM < 22.0) continue;
        const scl = lerp(minScale, maxScale, rnd());
        const tx = (rnd() * 2 - 1) * 0.065;
        const tz = (rnd() * 2 - 1) * 0.065;
        mats.push(makeTiltedYMatrix(cx, minY - sinkM * scl, cz, rnd() * Math.PI * 2, tx, tz, scl, scl * lerp(0.9, 1.16, rnd()), scl));
      }
      return mats;
    };

    const forestFilter = (s) => !s.isBridge && !s.isTunnel && (!s.isStartStraight || Math.abs(s.z) > 58);
    const canopyFilter = (s) => !s.isBridge && !s.isTunnel && (!s.isStartStraight || Math.abs(s.z) > 48);

    // Dense Strada-style overhanging leafy canopy framing the OUTER mountain cliff side (keeps lake view & 14m road open!)
    if (assets.canopyOverhang) {
      const prims = extractGltfPrimitives(assets.canopyOverhang);
      const mats = [];
      const rows = sampleEveryMeters(currentDetail === 'low' ? 22 : 13, canopyFilter);
      for (let i = 0; i < rows.length; i++) {
        const s = rows[i];
        const side = 1; // +right is always OUTER mountain side on this CCW loop
        const xM = s.x + s.rx * side * (9.3 + rnd() * 1.1);
        const zM = s.z + s.rz * side * (9.3 + rnd() * 1.1);
        if (!isClearOfSpecialZones(xM, zM)) continue;
        const { minY, maxDiff } = sampleMinGroundM(xM, zM, 2.6);
        if (minY < LAKE_Y_M + 0.6 || maxDiff > 7.5) continue;
        rVec.set(s.rx, 0, s.rz).normalize();
        uVec.set(0, 1, 0);
        fVec.set(0, 0, 1); // makeRoadFrameMatrix computes strictly right-handed z = r x u
        mats.push(makeRoadFrameMatrix(xM, minY - 1.25, zM, rVec, uVec, fVec, (rnd() - 0.5) * 0.24, lerp(1.02, 1.44, rnd())));
      }
      buildInstancedFromPrims(prims, mats, 'CanopyOverhang', {
        castShadow: currentDetail === 'high',
        receiveShadow: true,
        onMaterial: (m) => tuneFoliageMat(m, 0.84),
        colorFn: makeFoliageColorFn(true, 1),
      });
    }

    if (assets.pineTall) {
      const prims = extractGltfPrimitives(assets.pineTall);
      const outerPines = scatterOnRoadSide(currentDetail === 'low' ? 14 : 8, 9.8, 30, 'outer', forestFilter, 1.85, 0.72, 1.66, LAKE_Y_M + 1.0, 2.8, 6.8, 0.065, 0.36);
      // Rare lone framing pines along lake shore so water stays wide open & scenic!
      const innerPines = scatterOnRoadSide(currentDetail === 'low' ? 68 : 48, 9.2, 13.5, 'inner', forestFilter, 1.8, 0.76, 1.24, LAKE_Y_M + 0.8, 2.2, 6.8, 0.055, 0.28);
      const farPines = scatterScenicGroves(currentDetail === 'low' ? 65 : currentDetail === 'high' ? 190 : 125, 0.88, 1.72, 2.0);
      buildInstancedFromPrims(prims, outerPines.concat(innerPines, farPines), 'PineTall', {
        receiveShadow: true,
        onMaterial: (m) => tuneFoliageMat(m, 0.82),
        colorFn: makeFoliageColorFn(true, 2),
      });
    }

    if (assets.pineCluster) {
      const prims = extractGltfPrimitives(assets.pineCluster);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 24 : 13, 16, 56, 'outer', forestFilter, 2.6, 0.92, 1.88, LAKE_Y_M + 1.2, 5.0, 8.2, 0.06, 0.38);
      const farClusters = scatterScenicGroves(currentDetail === 'low' ? 40 : currentDetail === 'high' ? 115 : 75, 1.05, 1.95, 2.8);
      buildInstancedFromPrims(prims, mats.concat(farClusters), 'PineCluster', {
        receiveShadow: true,
        onMaterial: (m) => tuneFoliageMat(m, 0.80),
        colorFn: makeFoliageColorFn(true, 3),
      });
    }

    if (assets.shrubBush) {
      const prims = extractGltfPrimitives(assets.shrubBush);
      const outerShrubs = scatterOnRoadSide(currentDetail === 'low' ? 12 : 6, 8.3, 14.5, 'outer', openRoadFilter, 0.55, 0.85, 1.62, LAKE_Y_M + 0.4, 1.4, 4.8, 0.04, 0.34);
      const innerShrubs = scatterOnRoadSide(currentDetail === 'low' ? 24 : 15, 8.3, 10.6, 'inner', openRoadFilter, 0.52, 0.68, 1.18, LAKE_Y_M + 0.3, 1.2, 5.2, 0.04, 0.30);
      buildInstancedFromPrims(prims, outerShrubs.concat(innerShrubs), 'ShrubBush', {
        receiveShadow: true,
        onMaterial: (m) => tuneFoliageMat(m, 0.78),
        colorFn: makeFoliageColorFn(false, 4),
      });
    }

    if (assets.grassFernPatch) {
      const prims = extractGltfPrimitives(assets.grassFernPatch);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 10 : 5, 8.1, 11.8, 'both', openRoadFilter, 0.34, 0.88, 1.68, LAKE_Y_M + 0.25, 1.0, 4.6, 0.05, 0.38);
      buildInstancedFromPrims(prims, mats, 'GrassFern', {
        receiveShadow: true,
        onMaterial: (m) => tuneFoliageMat(m, 0.76),
        colorFn: makeFoliageColorFn(false, 5),
      });
    }

    if (assets.mossRockCluster) {
      const prims = extractGltfPrimitives(assets.mossRockCluster);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 16 : 9, 8.7, 17.0, 'both', openRoadFilter, 0.65, 0.84, 1.76, LAKE_Y_M - 0.6, 2.2, 6.2, 0.0, 0.34);
      buildInstancedFromPrims(prims, mats, 'MossRock', {
        receiveShadow: true,
        onMaterial: (m) => tuneGlbMat(m, 0.70),
        colorFn: makeRockColorFn(6),
      });
    }

    if (assets.boulderVerge) {
      const prims = extractGltfPrimitives(assets.boulderVerge);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 20 : 12, 9.8, 20.5, 'outer', openRoadFilter, 1.15, 0.82, 1.68, LAKE_Y_M - 0.4, 2.8, 6.8, 0.0, 0.34);
      const shoreBoulders = scatterOnRoadSide(currentDetail === 'low' ? 32 : 18, 10.2, 16.8, 'inner', openRoadFilter, 1.25, 0.72, 1.38, LAKE_Y_M - 1.2, 2.6, 7.5, 0.0, 0.34);
      buildInstancedFromPrims(prims, mats.concat(shoreBoulders), 'BoulderVerge', {
        receiveShadow: true,
        onMaterial: (m) => tuneGlbMat(m, 0.70),
        colorFn: makeRockColorFn(7),
      });
    }

    // --- 6J. Outer Horizon Mountain Ring (new bounds: r=[220..325], y=[-25..135], COLOR_0 baked!) ---
    if (assets.mountainRing) {
      mountainRingObj = assets.mountainRing.clone(true);
      mountainRingObj.name = 'AlpineHorizonMountainRing';
      // Scale 2.08× -> inner r=457.6m (> terrain tuck end 446m!), outer r=676.0m; pos.y=-32m -> bottom skirt at -84.0m!
      // Lake plane extends to +-700m cleanly underneath the ring skirt (zero edge slit or mid-slope intersection).
      mountainRingObj.scale.setScalar(2.08 * WS);
      mountainRingObj.position.set(0, BASE_GROUND_Y - 32 * WS, 0);
      mountainRingObj.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = false;
        if (o.material) {
          const m = o.material.clone();
          m.side = THREE.DoubleSide;
          m.roughness = 0.92;
          m.metalness = 0.0;
          m.fog = true;
          m.vertexColors = Boolean(o.geometry?.attributes?.color);
          tuneGlbMat(m, 0.42);
          trackMat(m);
          o.material = m;
        }
      });
      rootGroup.add(mountainRingObj);
    }

    applyAtmospherePreset(activePresetKey, true);
  });

  // -------------------------------------------------------------------------
  // 7. PANORAMA SKY DOME (?pano=0), VALLEY MIST BAND (?mist=0) & STORM RAIN
  // -------------------------------------------------------------------------
  const _urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const USE_PANO_SKY = _urlParams?.get('pano') !== '0';
  const USE_VALLEY_MIST = _urlParams?.get('mist') !== '0';

  const panoTexCache = new Map();
  const panoHorizonCache = new Map();
  const panoLoading = new Set();
  const panoLoader = new THREE.TextureLoader();
  let panoDomeMesh = null;
  let panoDomeMat = null;
  let activePanoUrl = '';
  let activeHorizonHex = PRESET_MAP[activePresetKey].fogColor;

  let valleyMistMesh = null;
  let valleyMistMat = null;

  function samplePanoramaHorizonHex(img, fallbackHex) {
    try {
      if (!img || typeof document === 'undefined') return fallbackHex;
      const cw = 32;
      const ch = 16;
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d');
      if (!ctx) return fallbackHex;
      ctx.drawImage(img, 0, 0, cw, ch);
      const rowY = Math.floor(ch * 0.48);
      let r = 0, g = 0, b = 0;
      const xs = [4, 12, 20, 28];
      for (const x of xs) {
        const px = ctx.getImageData(x, rowY, 1, 1).data;
        r += px[0];
        g += px[1];
        b += px[2];
      }
      r = Math.round(r / xs.length);
      g = Math.round(g / xs.length);
      b = Math.round(b / xs.length);
      return (r << 16) | (g << 8) | b;
    } catch {
      return fallbackHex;
    }
  }

  function applySyncedFogColor(hex, density) {
    activeHorizonHex = hex;
    if (lakeWater && lakeWater.setFog) lakeWater.setFog(hex, density);
    if (valleyMistMat) valleyMistMat.uniforms.uMistColor.value.setHex(hex);
    if (scene && scene.fog && scene.fog.isFogExp2) {
      scene.fog.color.setHex(hex);
      scene.fog.density = density;
    } else if (scene) {
      scene.fog = new THREE.FogExp2(hex, density);
    }
  }

  function ensurePanoSkyDome(cam) {
    if (!USE_PANO_SKY || !cam || panoDomeMesh || isDisposed) return;
    const far = (cam.far || 12.0) * 0.90;
    const geo = trackGeo(new THREE.SphereGeometry(far, 40, 20));
    panoDomeMat = trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: true,
        uniforms: {
          uMap: { value: null },
          uGain: { value: 1.25 },
          uSunDir: { value: new THREE.Vector3(0.35, 0.25, -0.9).normalize() },
          uSunColor: { value: new THREE.Color(0xfff0d0) },
          uSunStrength: { value: 0.55 },
          uHorizonColor: { value: new THREE.Color(activeHorizonHex) },
          uHorizonBlend: { value: 0.28 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vDir;
          void main() {
            vUv = uv;
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          uniform float uGain;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uSunStrength;
          uniform vec3 uHorizonColor;
          uniform float uHorizonBlend;
          varying vec2 vUv;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            vec3 sky = texture2D(uMap, vUv).rgb * uGain;
            float mu = max(dot(d, normalize(uSunDir)), 0.0);
            float halo = pow(mu, 18.0) * 0.42 + pow(mu, 220.0) * 1.15;
            sky += uSunColor * halo * uSunStrength;
            // Subtle bottom horizon blend matching scene.fog.color so mountains never show a hard sky cut
            float hBand = smoothstep(0.08, -0.06, d.y);
            sky = mix(sky, uHorizonColor, hBand * uHorizonBlend);
            gl_FragColor = vec4(sky, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );
    panoDomeMesh = new THREE.Mesh(geo, panoDomeMat);
    panoDomeMesh.name = 'AlpinePanoSkyDome';
    panoDomeMesh.renderOrder = -2;
    panoDomeMesh.frustumCulled = false;
    panoDomeMesh.visible = false;
    rootGroup.add(panoDomeMesh);
  }

  function ensureValleyMistBand() {
    if (!USE_VALLEY_MIST || valleyMistMesh || isDisposed) return;
    // Open cylinder hugging the lake & lower slopes (-10m..+58m above lake) so peaks pierce sharp above mist!
    const mistRadiusWu = 405 * WS;
    const mistHeightWu = 68 * WS;
    const geo = trackGeo(new THREE.CylinderGeometry(mistRadiusWu, mistRadiusWu, mistHeightWu, 48, 1, true));
    valleyMistMat = trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uMistColor: { value: new THREE.Color(activeHorizonHex) },
          uOpacity: { value: 0.42 },
          uTime: { value: 0.0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uMistColor;
          uniform float uOpacity;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            // Peak gently near lower valley (v ~ 0.25), vanish cleanly above treeline (v -> 1.0)
            float bottomFade = smoothstep(0.0, 0.22, vUv.y);
            float topFade = 1.0 - smoothstep(0.32, 0.96, vUv.y);
            float wisp = 0.78 + 0.22 * sin(vUv.x * 25.1327 + uTime * 0.06) * cos(vUv.x * 12.566 - uTime * 0.04);
            float alpha = bottomFade * topFade * wisp * uOpacity;
            if (alpha < 0.004) discard;
            gl_FragColor = vec4(uMistColor, alpha);
          }
        `,
      })
    );
    valleyMistMesh = new THREE.Mesh(geo, valleyMistMat);
    valleyMistMesh.name = 'AlpineValleyMistBand';
    valleyMistMesh.position.set(0, BASE_GROUND_Y + (LAKE_Y_M + 24) * WS, 0);
    valleyMistMesh.renderOrder = 2;
    valleyMistMesh.frustumCulled = false;
    rootGroup.add(valleyMistMesh);
  }

  function syncPanoramaForPreset(p) {
    if (!USE_PANO_SKY) {
      if (panoDomeMesh) panoDomeMesh.visible = false;
      if (skyController?.dome) skyController.dome.visible = true;
      return;
    }
    const url = p.skyPano;
    if (!url) return;
    activePanoUrl = url;
    const applyTex = (tex) => {
      if (!panoDomeMat || !panoDomeMesh || activePanoUrl !== url || isDisposed) return;
      panoDomeMat.uniforms.uMap.value = tex;
      const gain = p.night > 0.5 ? 0.92 : p.rain > 0.5 ? 1.18 : p.sky === 'golden_sunset' ? 1.32 : 1.38;
      panoDomeMat.uniforms.uGain.value = gain;
      panoDomeMat.uniforms.uSunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
      panoDomeMat.uniforms.uSunColor.value.setHex(p.sunColor);
      panoDomeMat.uniforms.uSunStrength.value = p.rain > 0.5 ? 0.14 : p.night > 0.5 ? 0.28 : 0.62;
      const sampledHex = panoHorizonCache.get(url) ?? p.fogColor;
      panoDomeMat.uniforms.uHorizonColor.value.setHex(sampledHex);
      panoDomeMat.uniforms.uHorizonBlend.value = p.rain > 0.5 ? 0.36 : 0.22;
      panoDomeMesh.visible = true;
      if (skyController?.dome) skyController.dome.visible = false;
      applySyncedFogColor(sampledHex, p.fogDensity);
    };
    const cached = panoTexCache.get(url);
    if (cached) {
      applyTex(cached);
      return;
    }
    if (!panoLoading.has(url)) {
      panoLoading.add(url);
      panoLoader.load(
        url,
        (tex) => {
          panoLoading.delete(url);
          if (isDisposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.needsUpdate = true;
          trackTex(tex);
          panoTexCache.set(url, tex);
          const hex = samplePanoramaHorizonHex(tex.image, p.fogColor);
          panoHorizonCache.set(url, hex);
          if (activePanoUrl === url) applyTex(tex);
        },
        undefined,
        () => {
          panoLoading.delete(url);
        }
      );
    }
  }

  function ensureSkyDome(cam) {
    if (!cam || isDisposed) return;
    activeCamera = cam;
    if (!skyController) {
      skyController = createSkyStormDome({
        scene: rootGroup,
        camera: cam,
        worldScale: WS,
        cameraFar: cam.far || 12.0,
        quality: currentDetail === 'high' ? 'high' : currentDetail === 'low' ? 'low' : 'medium',
        preset: PRESET_MAP[activePresetKey].sky,
        onLightning: (flash) => {
          alpineSun.intensity = baseSunIntensity + flash * 3.0;
        },
      });
    }
    ensurePanoSkyDome(cam);
    ensureValleyMistBand();
    syncPanoramaForPreset(PRESET_MAP[activePresetKey]);
  }

  function applyAtmospherePreset(key, immediate = false) {
    const safeKey = PRESET_MAP[key] ? key : 'alpine_mist';
    activePresetKey = safeKey;
    const p = PRESET_MAP[safeKey];
    baseSunIntensity = p.sunIntensity;
    alpineSun.color.setHex(p.sunColor);
    alpineSun.intensity = p.sunIntensity;
    alpineHemi.color.setHex(p.hemiSky);
    alpineHemi.groundColor.setHex(p.hemiGround);
    alpineHemi.intensity = p.hemiIntensity;

    if (skyController) skyController.applySkyPreset(p.sky, immediate);
    const fogHex = USE_PANO_SKY && p.skyPano && panoHorizonCache.has(p.skyPano)
      ? panoHorizonCache.get(p.skyPano)
      : p.fogColor;
    if (lakeWater) {
      lakeWater.applyWaterPreset(p.water, immediate ? 0 : 1.1);
      if (lakeWater.setAtmosphere) {
        lakeWater.setAtmosphere(
          {
            zenith: p.skyZenith,
            horizon: fogHex,
            sunGlow: p.sunColor,
            cloudRim: p.cloudRim,
            cloudShadow: p.cloudShadow,
            mountainTint: p.mountainTint,
            cloudCover: p.cloudCover,
            rain: p.rain,
            night: p.night,
          },
          immediate
        );
      }
    }
    for (const ac of asphaltControllers) ac.applyAsphaltPreset(p.asphalt, immediate);

    for (const m of streetLampLensMats) m.emissiveIntensity = p.lampOn * 3.4;
    for (const m of catseyeLensMats) m.emissiveIntensity = 0.65 + p.lampOn * 2.2;
    for (const m of beaconMats) m.emissiveIntensity = p.beaconOn * 3.0;
    for (const m of deckBeaconMats) m.emissiveIntensity = p.deckBeaconOn;
    if (lampPoolMat) lampPoolMat.opacity = p.lampOn * 0.16;
    if (lampPoolMesh) lampPoolMesh.visible = p.lampOn > 0.08;
    if (valleyMistMat) {
      valleyMistMat.uniforms.uOpacity.value =
        p.rain > 0.5 ? 0.52 : p.night > 0.5 ? 0.28 : p.sky === 'alpine_mist' ? 0.48 : 0.36;
    }
    if (chevronsApi && chevronsApi.setTimeOfDay) {
      chevronsApi.setTimeOfDay(p.lampOn > 0.6 ? 'night' : p.lampOn > 0.3 ? 'sunset' : 'day');
    }

    applySyncedFogColor(fogHex, p.fogDensity);
    syncPanoramaForPreset(p);
  }

  let currentWeatherMode = 'clear';
  function setWetness(wetness, weatherMode = null) {
    currentWetness = THREE.MathUtils.clamp(Number(wetness) || 0, 0, 1);
    if (weatherMode !== null && weatherMode !== undefined) {
      currentWeatherMode = String(weatherMode || 'clear').toLowerCase();
    }
    const nextKey = resolvePresetKey(currentSeason, currentTimeOfDay, currentWetness, currentWeatherMode);
    if (nextKey !== activePresetKey) applyAtmospherePreset(nextKey, false);
  }

  function setSeason(season, immediate = false) {
    currentSeason = String(season || 'spring').toLowerCase();
    applyAtmospherePreset(resolvePresetKey(currentSeason, currentTimeOfDay, currentWetness, currentWeatherMode), immediate);
  }

  function setTimeOfDay(tod, immediate = false) {
    currentTimeOfDay = String(tod || 'golden_hour').toLowerCase();
    applyAtmospherePreset(resolvePresetKey(currentSeason, currentTimeOfDay, currentWetness, currentWeatherMode), immediate);
  }

  function setDetailLevel(level) {
    const q = level === true || level === 'low' ? 'low' : level === 'high' ? 'high' : 'medium';
    currentDetail = q;
    if (skyController) skyController.setQuality(q);
    for (const ac of asphaltControllers) {
      ac.setQuality(q);
      ac.setRipples(q !== 'low');
    }
    if (decalSet) {
      decalSet.setKindVisible('crack', false);
      decalSet.setKindVisible('oil', q !== 'low');
      decalSet.setKindVisible('grime', q !== 'low');
    }
  }

  const _tmpFwd = new THREE.Vector3(0, 0, -1);

  function update(elapsedTime, playerPos, physState) {
    if (isDisposed) return;
    const nowSec = Number.isFinite(elapsedTime) ? elapsedTime : lastElapsed + 0.016;
    const dt = THREE.MathUtils.clamp(lastElapsed > 0 ? nowSec - lastElapsed : 0.016, 0, 0.1);
    lastElapsed = nowSec;

    // Detect whether player is inside the North Cliff Tunnel (smoothly suppresses rain & sky ripples)
    if (playerPos) {
      lastPlayerPos.copy(playerPos);
      const pxM = playerPos.x / WS;
      const pzM = playerPos.z / WS;
      const inX = 1 - smoothstep(66, 76, Math.abs(pxM));
      const inZ = 1 - smoothstep(7.5, 13.0, Math.abs(pzM - meta.tunnel.z));
      const targetTunnel = inX * inZ;
      currentTunnelFactor = lerp(currentTunnelFactor, targetTunnel, Math.min(1, dt * 8));
    }

    if (activeCamera && (!skyController || !panoDomeMesh)) ensureSkyDome(activeCamera);
    if (panoDomeMesh && activeCamera) {
      panoDomeMesh.position.copy(activeCamera.position);
      panoDomeMesh.visible = currentTunnelFactor < 0.96;
    }
    if (valleyMistMesh && activeCamera && valleyMistMat) {
      valleyMistMesh.position.x = activeCamera.position.x;
      valleyMistMesh.position.z = activeCamera.position.z;
      valleyMistMesh.visible = currentTunnelFactor < 0.85;
      valleyMistMat.uniforms.uTime.value = nowSec;
    }
    if (skyController) {
      const speedWu = Math.abs(physState?.speed || 0);
      const speedKmh = (speedWu / WS) * 3.6;
      if (physState?.tangent) _tmpFwd.copy(physState.tangent);
      skyController.updateSky(dt, {
        carSpeedKmh: speedKmh,
        forwardDir: _tmpFwd,
        tunnelFactor: currentTunnelFactor,
      });
      if (panoDomeMesh?.visible && skyController.dome) {
        skyController.dome.visible = false;
      }
    }
    if (lakeWater) lakeWater.updateWater(dt);
    // Feed nearest 6 streetlamps (or tunnel LED overhead strips while inside tunnel!) into asphaltPBR streak shader
    const activeP = PRESET_MAP[activePresetKey];
    // Strada (MIT): dim open-sky ambient/sun cleanly inside the tunnel bore (0.452 ambient factor)
    alpineHemi.intensity = activeP.hemiIntensity * lerp(1.0, 0.452, currentTunnelFactor);
    const baseSunLive = activeP.sunIntensity * lerp(1.0, 0.14, currentTunnelFactor);
    if (alpineSun.intensity <= activeP.sunIntensity + 0.05) {
      alpineSun.intensity = baseSunLive;
    }
    const lampBaseStrength = currentTunnelFactor > 0.35
      ? 0.56 + 0.48 * currentTunnelFactor
      : Math.max(0.0, activeP.lampOn * 0.72 + (activeP.rain > 0.5 ? 0.24 : 0.0));
    if (ribbonAsphalt.setLampStreaks) {
      if (lampBaseStrength > 0.05) {
        const tmpLampBuf = _tunnelOrStreetLamps;
        let lampCnt = 0;
        let lampHex = 0xffe2b8;
        if (currentTunnelFactor > 0.35) {
          lampHex = 0xcfe8ff;
          const pXm = lastPlayerPos.x / WS;
          const stepX = 18.0;
          const baseIdx = Math.round(pXm / stepX);
          for (let k = -2; k <= 3 && lampCnt < 6; k++) {
            const lxM = (baseIdx + k) * stepX;
            if (Math.abs(lxM) <= 72) {
              tmpLampBuf[lampCnt++].set(lxM * WS, BASE_GROUND_Y + (meta.tunnel.y + 6.8) * WS, meta.tunnel.z * WS);
            }
          }
        } else {
          lampCnt = getActiveStreetLampPositions(tmpLampBuf, 6);
        }
        ribbonAsphalt.setLampStreaks(tmpLampBuf, lampCnt, lampHex, lampBaseStrength);
      } else {
        ribbonAsphalt.setLampStreaks(_tunnelOrStreetLamps, 0, 0xffe2b8, 0.0);
      }
    }
    for (const ac of asphaltControllers) {
      if (ac.setTunnelFactor) ac.setTunnelFactor(currentTunnelFactor);
      if (ac.setSunDirection && activeP.sunDir) {
        ac.setSunDirection(activeP.sunDir[0], activeP.sunDir[1], activeP.sunDir[2]);
      }
      ac.updateAsphaltWeather(dt);
    }
    if (chevronsApi && chevronsApi.update) chevronsApi.update(nowSec);

    // Subtle aviation beacon pulse on bridge pylon top
    if (beaconMats.length > 0 && PRESET_MAP[activePresetKey].beaconOn > 0.25) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 3.4);
      for (const m of beaconMats) {
        m.emissiveIntensity = PRESET_MAP[activePresetKey].beaconOn * (1.2 + 2.6 * pulse);
      }
    }
  }

  const _tunnelOrStreetLamps = Array.from({ length: 6 }, () => new THREE.Vector3());
  const _mirrorSamplePts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const _mirrorE1 = new THREE.Vector3();
  const _mirrorE2 = new THREE.Vector3();

  function getMirrorPlaneAt(posWu, fwdWu, outPoint, outNormal) {
    if (!posWu || N < 4) return false;
    const baseXM = posWu.x / WS;
    const baseZM = posWu.z / WS;
    const fx = fwdWu ? fwdWu.x : 0;
    const fz = fwdWu ? fwdWu.z : -1;
    const fl = Math.hypot(fx, fz) || 1;
    const ufx = fx / fl;
    const ufz = fz / fl;
    const dists = [8.0, 24.0, 42.0];
    let sumY = 0;
    for (let k = 0; k < 3; k++) {
      const sx = baseXM + ufx * dists[k];
      const sz = baseZM + ufz * dists[k];
      const { sample } = nearestRoadSample(sx, sz);
      _mirrorSamplePts[k].set(sx * WS, BASE_GROUND_Y + sample.y * WS, sz * WS);
      sumY += _mirrorSamplePts[k].y;
    }
    if (outPoint) {
      outPoint.set(posWu.x, sumY / 3.0, posWu.z);
    }
    if (outNormal) {
      _mirrorE1.subVectors(_mirrorSamplePts[1], _mirrorSamplePts[0]);
      _mirrorE2.subVectors(_mirrorSamplePts[2], _mirrorSamplePts[0]);
      // Gentle grade-aware normal (clamped close to +Y so mirror never flips wildly on curves)
      outNormal.set(0, 1, 0);
      const slopeLen = Math.hypot(_mirrorE1.x, _mirrorE1.z);
      if (slopeLen > 1e-4) {
        const slope = THREE.MathUtils.clamp(_mirrorE1.y / slopeLen, -0.14, 0.14);
        outNormal.set(-(ufx * slope), 1.0, -(ufz * slope)).normalize();
      }
      if (_mirrorE2.lengthSq() > 0 && outNormal.y < 0.85) outNormal.set(0, 1, 0);
    }
    return true;
  }

  function setMirrorHidden(hidden) {
    const v = !hidden;
    if (roadRibbonMesh) roadRibbonMesh.visible = v;
    if (skirtMesh) skirtMesh.visible = v;
    if (decalSet && decalSet.group) decalSet.group.visible = v;
    if (lakeWater && lakeWater.mesh) lakeWater.mesh.visible = v;
    if (valleyMistMesh) valleyMistMesh.visible = v && currentTunnelFactor < 0.85;
    if (skyController && skyController.rainSystem) skyController.rainSystem.visible = v;
    if (lampPoolMesh) lampPoolMesh.visible = v && PRESET_MAP[activePresetKey].lampOn > 0.08;
  }

  function getActiveStreetLampPositions(outBuffer, maxCount = 8) {
    if (!Array.isArray(outBuffer) || streetLampPositionsWu.length === 0) return 0;
    const count = Math.min(maxCount, outBuffer.length, streetLampPositionsWu.length);
    const chosen = new Int32Array(count);
    const chosenD2 = new Float64Array(count);
    chosen.fill(-1);
    chosenD2.fill(Infinity);
    for (let i = 0; i < streetLampPositionsWu.length; i++) {
      const d2 = streetLampPositionsWu[i].distanceToSquared(lastPlayerPos);
      if (d2 >= chosenD2[count - 1]) continue;
      let pos = count - 1;
      while (pos > 0 && d2 < chosenD2[pos - 1]) {
        chosen[pos] = chosen[pos - 1];
        chosenD2[pos] = chosenD2[pos - 1];
        pos--;
      }
      chosen[pos] = i;
      chosenD2[pos] = d2;
    }
    let out = 0;
    for (let k = 0; k < count; k++) {
      if (chosen[k] >= 0) outBuffer[out++].copy(streetLampPositionsWu[chosen[k]]);
    }
    return out;
  }

  function dispose() {
    if (isDisposed) return;
    isDisposed = true;
    panoTexCache.clear();
    panoHorizonCache.clear();
    panoLoading.clear();
    panoDomeMesh = null;
    panoDomeMat = null;
    valleyMistMesh = null;
    valleyMistMat = null;
    if (skyController) {
      skyController.dispose();
      skyController = null;
    }
    if (lakeWater) {
      lakeWater.dispose();
      lakeWater = null;
    }
    if (decalSet) {
      decalSet.dispose();
      decalSet = null;
    }
    if (chevronsApi && chevronsApi.dispose) {
      chevronsApi.dispose();
      chevronsApi = null;
    }
    for (const ac of asphaltControllers) ac.dispose();
    asphaltControllers.length = 0;
    sharedAsphaltMaps.dispose();
    for (const im of allInstancedMeshes) {
      if (im && typeof im.dispose === 'function') im.dispose();
    }
    allInstancedMeshes.length = 0;
    for (const g of disposableGeos) g.dispose();
    disposableGeos.clear();
    for (const m of disposableMats) m.dispose();
    disposableMats.clear();
    for (const t of disposableTexs) t.dispose();
    disposableTexs.clear();
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  // Lightweight 1-sphere sky + Worley cloud + alpine ridge + emerald lake bounce scene for instant
  // frame-1 PMREM car reflections (replaces flat 5-box fallback env; caller owns mesh geo/mat disposal,
  // NOT the shared getSharedCloudLookupTexture singleton).
  function createEnvScene() {
    const p = PRESET_MAP[activePresetKey] || PRESET_MAP.alpine_mist;
    const envScene = new THREE.Scene();
    const cloudLut = getSharedCloudLookupTexture();
    const sunVec = new THREE.Vector3(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
    const sphereGeo = new THREE.SphereGeometry(28, 32, 20);
    const sphereMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uCloudLut: { value: cloudLut },
        uZenith: { value: new THREE.Color(p.skyZenith) },
        uHorizon: { value: new THREE.Color(p.skyHorizon) },
        uSunCol: { value: new THREE.Color(p.sunColor) },
        uSunDir: { value: sunVec },
        uCloudRim: { value: new THREE.Color(p.cloudRim) },
        uCloudShadow: { value: new THREE.Color(p.cloudShadow) },
        uMountain: { value: new THREE.Color(p.mountainTint) },
        uLakeBounce: { value: new THREE.Color(p.night > 0.5 ? 0x0a1c2d : 0x164c56) },
        uCover: { value: p.cloudCover },
        uNight: { value: p.night },
        uRain: { value: p.rain },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform sampler2D uCloudLut;
        uniform vec3 uZenith, uHorizon, uSunCol, uSunDir, uCloudRim, uCloudShadow, uMountain, uLakeBounce;
        uniform float uCover, uNight, uRain;
        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;
          float up = clamp(y, 0.0, 1.0);
          float mu = clamp(dot(d, normalize(uSunDir)), -1.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(max(up, 1e-4), 0.52));
          float mie = pow(max(mu, 1e-4), 10.0) * 0.65 + pow(max(mu, 1e-4), 64.0) * 1.45;
          col += uSunCol * mie * (1.0 - uRain * 0.65) * (0.35 + 0.65 * (1.0 - uNight));
          if (y > 0.02) {
            vec2 cUv = d.xz / (y + 0.16) * 0.18;
            vec4 lut = texture2D(uCloudLut, cUv);
            float covTh = mix(0.72, 0.24, clamp(uCover, 0.0, 1.0));
            float mask = smoothstep(covTh - 0.12, covTh + 0.26, mix(lut.r, lut.g, 0.5)) * smoothstep(0.02, 0.12, y);
            vec3 cCol = mix(uCloudShadow, uCloudRim, smoothstep(0.22, 0.80, lut.g));
            col = mix(col, cCol, mask * 0.82);
          }
          float az = atan(d.z, d.x);
          float ridge = 0.07 + 0.04 * sin(az * 3.0 + 0.6) + 0.024 * sin(az * 7.0 - 1.1);
          float mMask = (1.0 - smoothstep(ridge - 0.02, ridge + 0.015, y)) * smoothstep(-0.04, 0.01, y);
          col = mix(col, uMountain, mMask * 0.88);
          float groundMask = smoothstep(0.01, -0.10, y);
          vec3 groundCol = mix(uLakeBounce, uHorizon * 0.35, 0.28 + 0.22 * (1.0 - uNight));
          col = mix(col, groundCol, groundMask);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), 1.0);
        }
      `,
    });
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    envScene.add(sphere);
    return envScene;
  }

  if (scene) scene.add(rootGroup);
  if (activeCamera) ensureSkyDome(activeCamera);
  applyAtmospherePreset(activePresetKey, true);

  return {
    mapId: 'alpine_pass',
    rootGroup,
    roadGeo,
    managesSkyAndFog: true,
    managesPostFx: true,
    skyCfg: { accent: '#38bdf8' },
    setCamera: ensureSkyDome,
    getPresetKey: () => activePresetKey,
    getAsphaltPreset: () => PRESET_MAP[activePresetKey].asphalt,
    getSkyPanoUrl: () => PRESET_MAP[activePresetKey].skyPano || null,
    getPostFxPreset: () => PRESET_MAP[activePresetKey].postFx,
    getLutPreset: () => PRESET_MAP[activePresetKey].lut,
    getFogConfig: () => ({ color: activeHorizonHex, density: PRESET_MAP[activePresetKey].fogDensity }),
    isPanoSkyActive: () => Boolean(panoDomeMesh?.visible),
    getWetness: () => ribbonAsphalt?.current?.wetness ?? currentWetness,
    getMirrorPlaneAt,
    setMirrorHidden,
    setCarGrounding: (pos, fwdX, fwdZ, halfW, halfL, brake, nightFactor) => {
      if (ribbonAsphalt.setCarGrounding) {
        ribbonAsphalt.setCarGrounding(pos, fwdX, fwdZ, halfW, halfL, brake, nightFactor);
      }
    },
    setPlanarMirror: (tex, projMatrix, planeY, strength) => {
      if (ribbonAsphalt.setPlanarMirror) {
        ribbonAsphalt.setPlanarMirror(tex, projMatrix, planeY, strength);
      }
    },
    getLightConfig: () => {
      const p = PRESET_MAP[activePresetKey];
      const flashDelta = Math.max(0, alpineSun.intensity - baseSunIntensity);
      return {
        sunColor: p.sunColor,
        sunIntensity: p.sunIntensity + flashDelta,
        sunDir: p.sunDir,
        hemiSky: p.hemiSky,
        hemiGround: p.hemiGround,
        hemiIntensity: p.hemiIntensity,
        envIntensity: p.envIntensity,
        exposure: p.exposure ?? 1.02,
        night: p.night ?? 0.0,
      };
    },
    getTunnelFactor: () => currentTunnelFactor,
    getRainMesh: () => skyController?.rainSystem || null,
    createEnvScene,
    whenReady: loadPromise,
    getLoadProgress: () => (loadKeys.length > 0 ? loadedAssetCount / loadKeys.length : 1),
    getActiveStreetLampPositions,
    setF1StartLights,
    attachTrafficLightGlb,
    setWetness,
    setDetailLevel,
    setSeason,
    setTimeOfDay,
    getSeason: () => currentSeason,
    getTimeOfDay: () => currentTimeOfDay,
    updateTrackProps: () => {},
    update,
    dispose,
  };
}
