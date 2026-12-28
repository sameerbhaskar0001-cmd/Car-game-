import * as THREE from 'three';
import { getSharedGltfLoader, getMaxPbrAnisotropy } from './PbrAssetManager.js';
import { BASE_GROUND_Y, WORLD_UNITS_PER_METER } from './WorldTrackRegistry.js';
import { buildCornerWarningChevrons } from './CornerChevronBuilder.js';
import { createSkyStormDome } from '../rendering/skyStormDome';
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
 *   - skyStormDome.ts       (atmospheric sky, volumetric clouds, stars, lightning, instanced rain)
 *   - asphaltPBR.ts         (live wet puddles, aggregate grain, tyre tracks, rain ripples, specular cap)
 *   - lakeWater.ts          (deep emerald alpine basin reflecting sky/clouds/sun with shore foam)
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
    asphalt: 'dry_day',
    water: 'coastal_day',
    postFx: 'coastal_day',
    lut: 'tropical_coast',
    fogColor: 0xaed4f2,
    fogDensity: 0.72,
    lampOn: 0.0,
    beaconOn: 0.15,
    sunIntensity: 2.65,
    sunColor: 0xfff3d8,
    sunDir: [0.331, 0.469, -0.819],
    hemiSky: 0x8bbef2,
    hemiGround: 0x2c3b30,
    hemiIntensity: 0.85,
    envIntensity: 0.88,
    exposure: 1.02,
  },
  alpine_mist: {
    sky: 'alpine_mist',
    asphalt: 'alpine_mist',
    water: 'alpine_mist',
    postFx: 'alpine_mist',
    lut: 'alpine_mist',
    fogColor: 0xb2c3d0,
    fogDensity: 1.12,
    lampOn: 0.28,
    beaconOn: 0.42,
    sunIntensity: 2.25,
    sunColor: 0xffe4b8,
    sunDir: [0.398, 0.208, -0.894],
    hemiSky: 0x99b4ca,
    hemiGround: 0x243028,
    hemiIntensity: 0.88,
    envIntensity: 0.88,
    exposure: 1.04,
  },
  golden_sunset: {
    sky: 'golden_sunset',
    asphalt: 'golden_sunset',
    water: 'golden_sunset',
    postFx: 'golden_sunset',
    lut: 'golden_sunset',
    fogColor: 0xc29378,
    fogDensity: 0.92,
    lampOn: 0.62,
    beaconOn: 0.78,
    sunIntensity: 2.95,
    sunColor: 0xffc070,
    sunDir: [0.430, 0.191, -0.882],
    hemiSky: 0x7c93b8,
    hemiGround: 0x1e2524,
    hemiIntensity: 0.72,
    envIntensity: 0.86,
    exposure: 1.06,
  },
  midnight_wet: {
    sky: 'midnight_clear',
    asphalt: 'midnight_wet',
    water: 'midnight_wet',
    postFx: 'midnight_wet',
    lut: 'neon_city_night',
    fogColor: 0x121d33,
    fogDensity: 0.98,
    lampOn: 1.0,
    beaconOn: 1.0,
    sunIntensity: 1.15,
    sunColor: 0x9ec0f5,
    sunDir: [0.327, 0.292, -0.899],
    hemiSky: 0x3b5885,
    hemiGround: 0x121824,
    hemiIntensity: 0.78,
    envIntensity: 0.92,
    exposure: 1.02,
  },
  heavy_storm: {
    sky: 'heavy_storm',
    asphalt: 'heavy_storm',
    water: 'heavy_storm',
    postFx: 'heavy_storm',
    lut: 'heavy_storm',
    fogColor: 0x4b5f73,
    fogDensity: 1.32,
    lampOn: 1.0,
    beaconOn: 1.0,
    sunIntensity: 1.05,
    sunColor: 0x9cb7d1,
    sunDir: [0.354, 0.156, -0.922],
    hemiSky: 0x566e85,
    hemiGround: 0x182026,
    hemiIntensity: 0.76,
    envIntensity: 0.84,
    exposure: 1.0,
  },
  winter_overcast: {
    sky: 'winter_overcast',
    asphalt: 'winter_snow',
    water: 'winter_overcast',
    postFx: 'alpine_mist',
    lut: 'winter_blue',
    fogColor: 0xc2cfdc,
    fogDensity: 1.15,
    lampOn: 0.35,
    beaconOn: 0.55,
    sunIntensity: 1.75,
    sunColor: 0xf2f7ff,
    sunDir: [0.233, 0.276, -0.932],
    hemiSky: 0xb6c7d9,
    hemiGround: 0x424e5b,
    hemiIntensity: 0.95,
    envIntensity: 0.92,
    exposure: 1.02,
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
  if (wx === 'heavy_storm' || wx === 'storm') return 'heavy_storm';
  if (tod === 'midnight' || tod === 'twilight' || tod === 'night') return 'midnight_wet';
  if (tod === 'sunset' || tod === 'golden_hour') return 'golden_sunset';
  if (sea === 'winter') return 'winter_overcast';
  if (wx === 'light_rain' || wx === 'rain' || tod === 'dawn' || tod === 'morning' || wetness >= 0.55) {
    return 'alpine_mist';
  }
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
  //   - Deep emerald alpine lake basin RIGHT beside the inner road edge (LAKE_Y_M = 6.2m, bed at -1.5m)
  //   - Steep dropoff on the inner lake side (-right) so water is IMMEDIATELY visible from the road!
  //   - Towering forested mountain ridge enveloping the outer flank (+right) & North Tunnel
  //   - Deep water channel under the entire cable-stayed bridge & pylon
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
    h += smoothstep(0.92, 1.52, outerDist) * (46.0 + 48.0 * nBase);
    h += (nBase - 0.5) * 14.0 * smoothstep(0.88, 1.18, lakeField) + (nFine - 0.5) * 1.4;

    // Dramatic North Tunnel mountain massif rising steeply behind and over the tunnel bore
    if (Math.abs(xM) < 130 && zM < -240 && zM > -490) {
      const mx = 1 - smoothstep(42, 128, Math.abs(xM));
      const mz = smoothstep(-275, -342, zM) * (1 - smoothstep(-435, -490, zM));
      const massif = mx * mz;
      h = Math.max(h, lerp(h, 52.0 + 28.0 * nBase, massif));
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
      } else if (sample.isTunnel || (Math.abs(xM) < 88 && Math.abs(zM - meta.tunnel.z) < 28)) {
        // Inside the portal mouths & approaches: depress slightly BELOW road surface
        const portalMouthDist = Math.min(
          Math.hypot(xM - meta.tunnel.xEntry, zM - meta.tunnel.z),
          Math.hypot(xM - meta.tunnel.xExit, zM - meta.tunnel.z)
        );
        if (portalMouthDist < 28) {
          const k = smoothstep(8.5, 24, portalMouthDist);
          h = lerp(meta.tunnel.y - 0.85, h, k);
        }
        // Directly over the middle tunnel bore: lift cleanly above tunnel roof (y = 22 + 7.2m)
        if (Math.abs(xM) < 56 && Math.abs(zM - meta.tunnel.z) < 16) {
          const over =
            (1 - smoothstep(32, 56, Math.abs(xM))) *
            (1 - smoothstep(9, 16, Math.abs(zM - meta.tunnel.z)));
          h = lerp(h, Math.max(h, meta.tunnel.y + 12.5 + 10.0 * nBase), over);
        }
        // Keep the tunnel interior roadway mouth clear at exact approach lanes
        if (Math.abs(xM) >= 60 && Math.abs(xM) <= 84 && Math.abs(zM - meta.tunnel.z) < 11) {
          h = Math.min(h, meta.tunnel.y - 0.7);
        }
      } else {
        // Asymmetric carving: +right is outer mountain, -right is inner emerald lake!
        const signedLat = (xM - sample.x) * sample.rx + (zM - sample.z) * sample.rz;
        const roadShoulderY = sample.y - 0.40;
        if (signedLat < -0.5) {
          // Steep lakeside embankment RIGHT outside the inner guardrail -> water clearly visible!
          const dropK = smoothstep(HALF_W_M + 1.4, HALF_W_M + 10.5, distM);
          const lakeTargetY = Math.min(h, LAKE_Y_M - 4.4);
          h = lerp(roadShoulderY, lakeTargetY, dropK);
        } else {
          // Outer mountain side rises into mossy forest & cliffs
          const shoulderK = smoothstep(HALF_W_M + 1.2, HALF_W_M + 15.0, distM);
          h = lerp(roadShoulderY, h, shoulderK);
        }
        // Never allow terrain to stick up through the paved road anywhere
        if (distM < HALF_W_M + 2.6) {
          h = Math.min(h, sample.y - 0.36);
        }
      }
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

  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const xM = posAttr.getX(i) / WS;
    const zM = posAttr.getZ(i) / WS;
    const yM = getTerrainHeightM(xM, zM);
    posAttr.setY(i, BASE_GROUND_Y + yM * WS);
  }
  terrainGeo.computeVertexNormals();

  const normAttr = terrainGeo.attributes.normal;
  const colors = new Float32Array(posAttr.count * 3);
  const cBed = new THREE.Color(0x0f2428);
  const cShore = new THREE.Color(0x3b3e3b);
  const cMoss = new THREE.Color(0x1d3322);
  const cPine = new THREE.Color(0x152719);
  const cRock = new THREE.Color(0x3c434a);
  const cScree = new THREE.Color(0x5c646e);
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
    cTmp.lerp(cScree, smoothstep(38, 66, yM) * 0.72);
    // Crisp high-altitude snow dusting on upper mountain peaks
    const snowMask = smoothstep(46, 68, yM) * smoothstep(0.50, 0.84, ny);
    cTmp.lerp(new THREE.Color(0xd2dce6), snowMask * 0.82);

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
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.50,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'AlpineValleyTerrain';
  terrainMesh.receiveShadow = true;
  rootGroup.add(terrainMesh);

  // -------------------------------------------------------------------------
  // 2. ALPINE LAKE WATER MODULE (lakeWater.ts)
  // -------------------------------------------------------------------------
  lakeWater = createLakeWater({
    cameraFar: activeCamera?.far || 12.0,
    worldScale: WS,
    widthMeters: 1680,
    lengthMeters: 1680,
    tileMeters: 14,
    foamMeters: 1.4,
    shallowMeters: 18,
    preset: PRESET_MAP[activePresetKey].water,
    transitionSeconds: 1.0,
  });
  lakeWater.mesh.position.set(0, BASE_GROUND_Y + LAKE_Y_M * WS, 55 * WS);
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
    maps: sharedAsphaltMaps,
    quality: currentDetail === 'high' ? 'high' : currentDetail === 'low' ? 'low' : 'medium',
    preset: PRESET_MAP[activePresetKey].asphalt,
    tunnelFactor: 0,
    ripples: currentDetail !== 'low',
  });
  asphaltControllers.push(ribbonAsphalt);

  // Build exact 14.0m road ribbon skipping bridge spans & tunnel segments (ZERO Z-fighting!)
  const ribbonPositions = [];
  const ribbonNormals = [];
  const ribbonUvs = [];
  const ribbonIndices = [];
  const skipSegment = (a, b) => {
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    // Skip exact GLB bridge deck corridor (x in [-60, +60], z ~ 320)
    if (Math.abs(mz - meta.bridge.z) < 12 && mx > -59.5 && mx < 59.5) return true;
    // Skip exact GLB tunnel corridor (x in [-78.5, +78.5], z ~ -320)
    if (Math.abs(mz - meta.tunnel.z) < 12 && mx > -78.0 && mx < 78.0) return true;
    // Skip exact GLB road_surface_tile corridor (z in [-60, +60], x ~ 260)
    if (Math.abs(mx - meta.startStraight.x) < 12 && mz > -59.5 && mz < 59.5) return true;
    return false;
  };

  for (let i = 0; i < N; i++) {
    const a = splineM[i];
    const b = splineM[(i + 1) % N];
    if (skipSegment(a, b)) continue;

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

  // Synchronous Start/Finish straight fallback PBR deck (frame-1 visible while road_surface_tile.glb loads)
  const startLenM = Math.max(120, Math.abs(meta.startStraight.zStart - meta.startStraight.zEnd) + 2);
  const startFallbackGeo = trackGeo(
    new THREE.PlaneGeometry(ROAD_WIDTH_M * WS, startLenM * WS).rotateX(-Math.PI / 2)
  );
  const startFallbackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x282b31,
      roughness: 0.68,
      metalness: 0.04,
      envMapIntensity: 0.58,
    })
  );
  const startFallbackDeck = new THREE.Mesh(startFallbackGeo, startFallbackMat);
  startFallbackDeck.name = 'AlpineStartFallbackDeck';
  startFallbackDeck.position.set(
    meta.startStraight.x * WS,
    BASE_GROUND_Y + (meta.startStraight.y - 0.01) * WS,
    (meta.startStraight.zStart + meta.startStraight.zEnd) * 0.5 * WS
  );
  startFallbackDeck.receiveShadow = true;
  rootGroup.add(startFallbackDeck);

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
      crack: currentDetail !== 'low',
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
      crack: currentDetail === 'high' ? 42 : 22,
      patch: currentDetail === 'high' ? 9 : 5,
      oil: currentDetail === 'high' ? 12 : 6,
      grime: currentDetail === 'high' ? 10 : 5,
    },
    snap: (p) => {
      // Keep decals strictly clear of road_surface_tile.glb (0..0.01m)
      const xM = p.x / WS;
      const zM = p.z / WS;
      if (Math.abs(xM - meta.startStraight.x) < 9.0 && Math.abs(zM) < 61.0) {
        p.y += 0.014 * WS;
      }
    },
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

  // Helper: build instanced meshes for all extracted GLB primitives along matrix list
  function buildInstancedFromPrims(prims, matrices, label, opts = {}) {
    if (!prims.length || !matrices.length) return [];
    const created = [];
    for (const prim of prims) {
      const geo = trackGeo(prim.geometry.clone());
      let mat = prim.material ? prim.material.clone() : new THREE.MeshStandardMaterial({ color: 0x808080 });
      if (opts.onMaterial) mat = opts.onMaterial(mat, prim) || mat;
      trackMat(mat);

      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) {
        im.setMatrixAt(i, matrices[i]);
      }
      im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      im.instanceMatrix.needsUpdate = true;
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
  Promise.allSettled(loadKeys.map((k) => loadGlb(GLB_URLS[k]))).then((results) => {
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

    // --- 6A. Road Surface Tile (5× collinear on Start/Finish straight, z = 48, 24, 0, -24, -48) ---
    if (assets.roadSurfaceTile) {
      let tileAsphaltMat = null;
      assets.roadSurfaceTile.traverse((o) => {
        if (o.isMesh && (o.name || '').toLowerCase().includes('asphalt') && o.material?.isMeshStandardMaterial) {
          tileAsphaltMat = o.material;
        }
      });
      const prims = extractGltfPrimitives(assets.roadSurfaceTile, { skipNames: ['road_markings'] });
      const tileMats = meta.startStraight.tileCentersZ.map((cz) =>
        makeFlatYMatrix(meta.startStraight.x, meta.startStraight.y, cz, 0, 1)
      );
      buildInstancedFromPrims(prims, tileMats, 'StartRoadTile', {
        receiveShadow: true,
        onMaterial: (m, prim) => {
          if (prim.name.toLowerCase().includes('asphalt') || prim.matName.toLowerCase().includes('asphalt')) {
            return upgradeDeckMaterial(tileAsphaltMat || m, 0.0, [ROAD_WIDTH_M, 24.0]);
          }
          return tuneGlbMat(m, 0.75);
        },
      });
      startFallbackDeck.visible = false;
    }

    // --- 6B. Cable-Stayed Bridge (5× spans + 1× hero A-frame pylon + continuous steel stay cables!) ---
    if (assets.bridgeSpanDeck) {
      // Hide chopped stub cables (bridge_stay_cables stops at y=13.99m!) & paint stripes (unified roadDecals)
      const prims = extractGltfPrimitives(assets.bridgeSpanDeck, {
        skipNames: ['bridge_stay_cables', 'bridge_span_deck_paint'],
      });
      const spanMats = meta.bridge.spanCentersX.map((cx) =>
        makeFlatYMatrix(cx, meta.bridge.y, meta.bridge.z, Math.PI / 2, 1)
      );
      buildInstancedFromPrims(prims, spanMats, 'BridgeSpan', {
        castShadow: true,
        receiveShadow: true,
        onMaterial: (m, prim) => {
          if (prim.name.toLowerCase().includes('asphalt') || prim.matName === 'road') {
            return upgradeDeckMaterial(m, 0.0, [ROAD_WIDTH_M, 24.0]);
          }
          if (prim.matName === 'amber' && 'emissive' in m) {
            m.emissive = new THREE.Color(0xffaa33);
            m.emissiveIntensity = PRESET_MAP[activePresetKey].beaconOn * 1.4;
            beaconMats.push(m);
          }
          return tuneGlbMat(m, 0.85);
        },
      });
      buildContinuousBridgeStayCables();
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
          tuneGlbMat(m, 0.85);
          if ((o.name || '').toLowerCase().includes('beacon')) {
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
      const prims = extractGltfPrimitives(assets.tunnelSegment, { skipNames: ['tunnel_segment_paint'] });
      const segMats = meta.tunnel.segmentCentersX.map((cx) =>
        makeFlatYMatrix(cx, meta.tunnel.y, meta.tunnel.z, -Math.PI / 2, 1)
      );
      buildInstancedFromPrims(prims, segMats, 'TunnelSeg', {
        receiveShadow: true,
        onMaterial: (m, prim) => {
          if (prim.name.toLowerCase().includes('asphalt') || prim.matName === 'road') {
            return upgradeDeckMaterial(m, 1.0, [ROAD_WIDTH_M, 24.0]);
          }
          if (prim.name.toLowerCase().includes('led') || prim.matName === 'led') {
            m.color = new THREE.Color(0xdcf6ff);
            m.emissive = new THREE.Color(0x9eeaff);
            m.emissiveIntensity = 3.2;
            m.toneMapped = false;
            tunnelLedMats.push(m);
          }
          return tuneGlbMat(m, 0.65);
        },
      });
    }

    if (assets.tunnelPortal) {
      // Entry portal at x = +75.25 facing +X (rotY = +PI/2); exit at x = -75.25 facing -X (rotY = -PI/2)
      const prims = extractGltfPrimitives(assets.tunnelPortal, { skipNames: ['tunnel_portal_paint'] });
      const portalMats = [
        makeFlatYMatrix(meta.tunnel.portalEntryX, meta.tunnel.y, meta.tunnel.z, Math.PI / 2, 1),
        makeFlatYMatrix(meta.tunnel.portalExitX, meta.tunnel.y, meta.tunnel.z, -Math.PI / 2, 1),
      ];
      buildInstancedFromPrims(prims, portalMats, 'TunnelPortal', {
        castShadow: true,
        receiveShadow: true,
        onMaterial: (m, prim) => {
          if (prim.name.toLowerCase().includes('asphalt') || prim.matName === 'road') {
            return upgradeDeckMaterial(m, 0.65, [ROAD_WIDTH_M, 6.5]);
          }
          if (prim.name.toLowerCase().includes('led') || prim.matName === 'led') {
            m.color = new THREE.Color(0xe6f8ff);
            m.emissive = new THREE.Color(0x8ee6ff);
            m.emissiveIntensity = 2.6;
            m.toneMapped = false;
            tunnelLedMats.push(m);
          }
          return tuneGlbMat(m, 0.72);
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
      for (const s of samples24) {
        rVec.set(s.rx, s.ry, s.rz);
        uVec.set(s.nx, s.ny, s.nz);
        fVec.set(s.tx, s.ty, s.tz);
        curbMats.push(
          makeRoadFrameMatrix(s.x + s.rx * HALF_W_M, s.y + s.ry * HALF_W_M, s.z + s.rz * HALF_W_M, rVec, uVec, fVec, 0, 1)
        );
        curbMats.push(
          makeRoadFrameMatrix(s.x - s.rx * HALF_W_M, s.y - s.ry * HALF_W_M, s.z - s.rz * HALF_W_M, rVec, uVec, fVec, Math.PI, 1)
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
          return tuneGlbMat(m, 0.58);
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

    // --- 6G. Alpine Road Approach Signs (sign_plate faces +Z -> point back toward oncoming traffic!) ---
    if (assets.alpineRoadSign) {
      const prims = extractGltfPrimitives(assets.alpineRoadSign);
      const signSpots = [
        { x: 96, y: meta.tunnel.y, z: meta.tunnel.z - 8.9, rotY: Math.PI / 2 },   // tunnel entry facing +X
        { x: -84, y: meta.bridge.y, z: meta.bridge.z + 8.9, rotY: -Math.PI / 2 }, // bridge entry facing -X
        { x: 268.9, y: meta.startStraight.y, z: -88, rotY: 0 },                   // start straight facing +Z
        { x: -279.0, y: 11.4, z: 92, rotY: Math.PI },                             // west shore curve facing -Z
      ];
      const signMats = signSpots.map((sp) => makeFlatYMatrix(sp.x, sp.y - 0.06, sp.z, sp.rotY, 1.0));
      buildInstancedFromPrims(prims, signMats, 'AlpineRoadSign', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.78) });
    }

    // --- 6H. Towering Cliff Walls Sealing Both Tunnel Portals & Mountain Bends ---
    if (assets.cliffWall) {
      const prims = extractGltfPrimitives(assets.cliffWall);
      const cliffMats = [
        // Seal North Tunnel roof & entry/exit rock flanks (zero light leak!)
        makeFlatYMatrix(74, meta.tunnel.y + 6.5, meta.tunnel.z - 2, Math.PI / 2, 1.15, 1.15, 1.3),
        makeFlatYMatrix(-74, meta.tunnel.y + 6.5, meta.tunnel.z - 2, -Math.PI / 2, 1.15, 1.15, 1.3),
        makeFlatYMatrix(42, meta.tunnel.y + 7.2, meta.tunnel.z - 12, 0.05, 1.6, 1.4, 1.3),
        makeFlatYMatrix(0, meta.tunnel.y + 7.8, meta.tunnel.z - 13, 0.0, 1.8, 1.55, 1.4),
        makeFlatYMatrix(-42, meta.tunnel.y + 7.2, meta.tunnel.z - 12, -0.05, 1.6, 1.4, 1.3),
        makeFlatYMatrix(79, meta.tunnel.y - 1.2, meta.tunnel.z - 16, 0.35, 1.15, 1.05, 1.1),
        makeFlatYMatrix(79, meta.tunnel.y - 1.2, meta.tunnel.z + 17, 2.75, 1.0, 0.9, 1.0),
        makeFlatYMatrix(-79, meta.tunnel.y - 1.2, meta.tunnel.z - 16, -0.35, 1.15, 1.05, 1.1),
        makeFlatYMatrix(-79, meta.tunnel.y - 1.2, meta.tunnel.z + 17, -2.75, 1.0, 0.9, 1.0),
      ];
      // Outer NE/NW dramatic cliff escarpments
      const cliffSamples = sampleEveryMeters(54.0, (s) => !s.isBridge && !s.isTunnel && s.z < -80);
      for (const s of cliffSamples) {
        const distOut = 28.0;
        const cx = s.x + s.rx * distOut;
        const cz = s.z + s.rz * distOut;
        const cy = getTerrainHeightM(cx, cz) - 3.6;
        cliffMats.push(makeFlatYMatrix(cx, cy, cz, Math.atan2(-s.rx, -s.rz), 1.35, 1.25, 1.15));
      }
      buildInstancedFromPrims(prims, cliffMats, 'AlpineCliff', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.65) });
    }

    // --- 6I. Vegetation & Micro-Detail Scatter (strictly grounded, zero floating trees!) ---
    const rnd = mulberry32(42069);
    const isClearOfSpecialZones = (xM, zM) => {
      if (Math.abs(xM) < 118 && Math.abs(zM - meta.tunnel.z) < 38) return false;
      if (Math.abs(xM) < 76 && Math.abs(zM - meta.bridge.z) < 26) return false;
      return true;
    };
    const sampleMinGroundM = (xM, zM, rM) => {
      const h0 = getTerrainHeightM(xM, zM);
      if (rM <= 0.1) return { minY: h0, maxDiff: 0 };
      const h1 = getTerrainHeightM(xM + rM, zM);
      const h2 = getTerrainHeightM(xM - rM, zM);
      const h3 = getTerrainHeightM(xM, zM + rM);
      const h4 = getTerrainHeightM(xM, zM - rM);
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
      maxSlopeDiffM = 8.0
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
          const xM = s.x + s.rx * side * off;
          const zM = s.z + s.rz * side * off;
          if (!isClearOfSpecialZones(xM, zM)) continue;
          const { minY, maxDiff } = sampleMinGroundM(xM, zM, probeRadiusM);
          if (minY < minWaterM || maxDiff > maxSlopeDiffM) continue;
          const scl = lerp(minScale, maxScale, rnd());
          mats.push(makeFlatYMatrix(xM, minY - sinkM * scl, zM, rnd() * Math.PI * 2, scl));
        }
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
        const xM = s.x + s.rx * side * 9.5;
        const zM = s.z + s.rz * side * 9.5;
        if (!isClearOfSpecialZones(xM, zM)) continue;
        const { minY, maxDiff } = sampleMinGroundM(xM, zM, 2.6);
        if (minY < LAKE_Y_M + 0.6 || maxDiff > 7.5) continue;
        rVec.set(s.rx, 0, s.rz).normalize();
        uVec.set(0, 1, 0);
        fVec.set(0, 0, 1); // makeRoadFrameMatrix computes strictly right-handed z = r x u
        mats.push(makeRoadFrameMatrix(xM, minY - 1.25, zM, rVec, uVec, fVec, 0, lerp(1.05, 1.38, rnd())));
      }
      buildInstancedFromPrims(prims, mats, 'CanopyOverhang', {
        castShadow: currentDetail === 'high',
        receiveShadow: true,
        onMaterial: (m) => tuneGlbMat(m, 0.72),
      });
    }

    if (assets.pineTall) {
      const prims = extractGltfPrimitives(assets.pineTall);
      const outerPines = scatterOnRoadSide(currentDetail === 'low' ? 14 : 8, 9.8, 28, 'outer', forestFilter, 1.85, 0.94, 1.52, LAKE_Y_M + 1.0, 2.8, 6.8);
      // Rare lone framing pines along lake shore so water stays wide open & scenic!
      const innerPines = scatterOnRoadSide(currentDetail === 'low' ? 68 : 48, 9.2, 13.5, 'inner', forestFilter, 1.8, 0.85, 1.18, LAKE_Y_M + 0.8, 2.2, 6.8);
      buildInstancedFromPrims(prims, outerPines.concat(innerPines), 'PineTall', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.68) });
    }

    if (assets.pineCluster) {
      const prims = extractGltfPrimitives(assets.pineCluster);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 24 : 14, 16, 54, 'outer', forestFilter, 2.6, 1.08, 1.82, LAKE_Y_M + 1.2, 5.0, 8.2);
      buildInstancedFromPrims(prims, mats, 'PineCluster', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.66) });
    }

    if (assets.shrubBush) {
      const prims = extractGltfPrimitives(assets.shrubBush);
      const outerShrubs = scatterOnRoadSide(currentDetail === 'low' ? 12 : 6, 8.3, 14.5, 'outer', openRoadFilter, 0.55, 0.94, 1.58, LAKE_Y_M + 0.4, 1.4, 4.8);
      const innerShrubs = scatterOnRoadSide(currentDetail === 'low' ? 24 : 15, 8.3, 10.6, 'inner', openRoadFilter, 0.52, 0.72, 1.12, LAKE_Y_M + 0.3, 1.2, 5.2);
      buildInstancedFromPrims(prims, outerShrubs.concat(innerShrubs), 'ShrubBush', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.70) });
    }

    if (assets.grassFernPatch) {
      const prims = extractGltfPrimitives(assets.grassFernPatch);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 10 : 5, 8.1, 11.8, 'both', openRoadFilter, 0.34, 0.95, 1.62, LAKE_Y_M + 0.25, 1.0, 4.6);
      buildInstancedFromPrims(prims, mats, 'GrassFern', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.70) });
    }

    if (assets.mossRockCluster) {
      const prims = extractGltfPrimitives(assets.mossRockCluster);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 16 : 9, 8.7, 17.0, 'both', openRoadFilter, 0.65, 0.92, 1.72, LAKE_Y_M - 0.6, 2.2, 6.2);
      buildInstancedFromPrims(prims, mats, 'MossRock', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.74) });
    }

    if (assets.boulderVerge) {
      const prims = extractGltfPrimitives(assets.boulderVerge);
      const mats = scatterOnRoadSide(currentDetail === 'low' ? 20 : 12, 9.8, 20.5, 'outer', openRoadFilter, 1.15, 0.88, 1.62, LAKE_Y_M - 0.4, 2.8, 6.8);
      const shoreBoulders = scatterOnRoadSide(currentDetail === 'low' ? 32 : 20, 10.5, 16.5, 'inner', openRoadFilter, 1.25, 0.78, 1.32, LAKE_Y_M - 1.2, 2.6, 7.5);
      buildInstancedFromPrims(prims, mats.concat(shoreBoulders), 'BoulderVerge', { receiveShadow: true, onMaterial: (m) => tuneGlbMat(m, 0.74) });
    }

    // --- 6J. Outer Horizon Mountain Ring ---
    if (assets.mountainRing) {
      mountainRingObj = assets.mountainRing.clone(true);
      mountainRingObj.name = 'AlpineHorizonMountainRing';
      // Scale 2.35× puts the 310m ring cleanly outside our 560m pass terrain (~728m radius)
      mountainRingObj.scale.setScalar(2.35 * WS);
      mountainRingObj.position.set(0, BASE_GROUND_Y - 8 * WS, 0);
      mountainRingObj.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = false;
        if (o.material) {
          const m = o.material.clone();
          tuneGlbMat(m, 0.48);
          trackMat(m);
          o.material = m;
        }
      });
      rootGroup.add(mountainRingObj);
    }

    applyAtmospherePreset(activePresetKey, true);
  });

  // -------------------------------------------------------------------------
  // 7. SKY / STORM DOME + COORDINATION HELPERS
  // -------------------------------------------------------------------------
  function ensureSkyDome(cam) {
    if (!cam || skyController || isDisposed) return;
    activeCamera = cam;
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
    if (lakeWater) {
      lakeWater.applyWaterPreset(p.water, immediate ? 0 : 1.1);
      if (lakeWater.setFog) lakeWater.setFog(p.fogColor, p.fogDensity);
    }
    for (const ac of asphaltControllers) ac.applyAsphaltPreset(p.asphalt, immediate);

    for (const m of streetLampLensMats) m.emissiveIntensity = p.lampOn * 3.4;
    for (const m of catseyeLensMats) m.emissiveIntensity = 0.65 + p.lampOn * 2.2;
    for (const m of beaconMats) m.emissiveIntensity = p.beaconOn * 3.0;
    if (lampPoolMat) lampPoolMat.opacity = p.lampOn * 0.16;
    if (lampPoolMesh) lampPoolMesh.visible = p.lampOn > 0.08;
    if (chevronsApi && chevronsApi.setTimeOfDay) {
      chevronsApi.setTimeOfDay(p.lampOn > 0.6 ? 'night' : p.lampOn > 0.3 ? 'sunset' : 'day');
    }

    if (scene && scene.fog && scene.fog.isFogExp2) {
      scene.fog.color.setHex(p.fogColor);
      scene.fog.density = p.fogDensity;
    } else if (scene) {
      scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    }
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
      decalSet.setKindVisible('crack', q !== 'low');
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

    if (activeCamera && !skyController) ensureSkyDome(activeCamera);
    if (skyController) {
      const speedWu = Math.abs(physState?.speed || 0);
      const speedKmh = (speedWu / WS) * 3.6;
      if (physState?.tangent) _tmpFwd.copy(physState.tangent);
      skyController.updateSky(dt, {
        carSpeedKmh: speedKmh,
        forwardDir: _tmpFwd,
        tunnelFactor: currentTunnelFactor,
      });
    }
    if (lakeWater) lakeWater.updateWater(dt);
    for (const ac of asphaltControllers) ac.updateAsphaltWeather(dt);
    if (chevronsApi && chevronsApi.update) chevronsApi.update(nowSec);

    // Subtle aviation beacon pulse on bridge pylon top
    if (beaconMats.length > 0 && PRESET_MAP[activePresetKey].beaconOn > 0.25) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 3.4);
      for (const m of beaconMats) {
        m.emissiveIntensity = PRESET_MAP[activePresetKey].beaconOn * (1.2 + 2.6 * pulse);
      }
    }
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
    getPostFxPreset: () => PRESET_MAP[activePresetKey].postFx,
    getLutPreset: () => PRESET_MAP[activePresetKey].lut,
    getFogConfig: () => ({ color: PRESET_MAP[activePresetKey].fogColor, density: PRESET_MAP[activePresetKey].fogDensity }),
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
      };
    },
    getTunnelFactor: () => currentTunnelFactor,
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
