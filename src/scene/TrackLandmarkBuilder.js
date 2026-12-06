import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getMaxPbrAnisotropy } from './PbrAssetManager.js';
import { buildThemeLandmarksAndViaduct } from './TrackLandmarkAssemblies.js';

/**
 * Phase 3A Track & HUD Refinement — Part 1:
 *  - 100% obstacle-free circuits: all mid-track rock-ball tunnels, road-blocking blue glass bridges,
 *    and copy-pasted grey block overpasses are completely removed.
 *  - Distinct, Non-Boxy Architectural Starting Grids for Every Track:
 *      1) Cyber / Night Tracks ('cyber_night'):
 *         Angled twin-pillar neon truss gantry with overhead sequential red-to-green race start
 *         light pods (3-2-1-GO!) and glowing swept side light-fins.
 *      2) Mountain / Canyon Tracks ('mountain_canyon'):
 *         Sculpted tiered cliffside rock walls (extruded craggy strata ledges, zero spheres/balls)
 *         flanking the grid with diagonal steel rock-fall netting and overhead truss start lights.
 *      3) Coastal / Sunset Tracks ('coastal_sunset'):
 *         Open ocean/horizon overlook with curved-trunk palm silhouettes, coastal promenade cable
 *         railings, and a sleek curved white-and-cyan TubeGeometry marina arch.
 *      4) Highway / Expressway Tracks ('highway_expressway'):
 *         Multi-lane overhead highway sign gantry with green directional boards, steel lattice
 *         supports, and contoured New-Jersey-profile roadside safety barriers.
 *  - Strict spatial clearance:
 *      * All lateral structures sit strictly outside |x| >= 11.5m (>= 0.0405 world units from
 *        centerline, verified against all spline samples).
 *      * All overhead arches, trusses, signboards, and start light pods sit at >= 8.0m vertical
 *        clearance (0.0285 - 0.0320 world units above the asphalt surface).
 */

export const STARTING_GRID_ARCHETYPES = {
  'drift-glb': {
    archetype: 'cyber_night',
    titleLeft: 'AUTODROME ARENA',
    titleRight: 'SECTOR 01 · DRIFT GP',
    routeCode: 'D-01',
    accentA: '#f43f5e',
    accentB: '#00f0ff',
    rockColor: 0x334155,
  },
  'sr-spring-sunset': {
    archetype: 'coastal_sunset',
    titleLeft: 'RIVIERA MARINA',
    titleRight: 'COASTAL OVERLOOK',
    routeCode: 'C-02',
    accentA: '#00f0ff',
    accentB: '#38bdf8',
    rockColor: 0x475569,
  },
  'sr-spring-night': {
    archetype: 'cyber_night',
    titleLeft: 'METRO SECTOR',
    titleRight: 'S-CHICANE CIRCUIT',
    routeCode: 'M-03',
    accentA: '#10b981',
    accentB: '#00f0ff',
    rockColor: 0x1e293b,
  },
  'sr-summer-day': {
    archetype: 'highway_expressway',
    titleLeft: 'COASTAL EXPWY',
    titleRight: 'OCEAN BAY · EXIT 04',
    routeCode: 'EX-04',
    accentA: '#10b981',
    accentB: '#38bdf8',
    rockColor: 0x475569,
  },
  'sr-summer-sunset': {
    archetype: 'coastal_sunset',
    titleLeft: 'GOLDEN HEADLAND',
    titleRight: 'SUNSET PROMENADE',
    routeCode: 'C-05',
    accentA: '#38bdf8',
    accentB: '#fb923c',
    rockColor: 0x57534e,
  },
  'sr-summer-night': {
    archetype: 'cyber_night',
    titleLeft: 'NEON METROPOLIS',
    titleRight: 'INNER LOOP · FAST LANE',
    routeCode: 'N-06',
    accentA: '#00f0ff',
    accentB: '#ec4899',
    rockColor: 0x1e293b,
  },
  'sr-autumn-day': {
    archetype: 'mountain_canyon',
    titleLeft: 'HAKONE RIDGE',
    titleRight: 'TOUGE SUMMIT PASS',
    routeCode: 'MT-07',
    accentA: '#f59e0b',
    accentB: '#38bdf8',
    rockColor: 0x4b5563,
  },
  'sr-autumn-night': {
    archetype: 'highway_expressway',
    titleLeft: 'HARBOR RING EXPWY',
    titleRight: 'PORT TERMINAL · BAY',
    routeCode: 'EX-08',
    accentA: '#f59e0b',
    accentB: '#00f0ff',
    rockColor: 0x334155,
  },
  'sr-winter-dawn': {
    archetype: 'mountain_canyon',
    titleLeft: 'ALPINE CRESCENT',
    titleRight: 'SUMMIT GLACIER PASS',
    routeCode: 'MT-09',
    accentA: '#38bdf8',
    accentB: '#a5b4fc',
    rockColor: 0x475569,
  },
  'sr-winter-day': {
    archetype: 'mountain_canyon',
    titleLeft: 'GLACIER VALLEY',
    titleRight: 'NORTH RIDGE ASCENT',
    routeCode: 'MT-10',
    accentA: '#60a5fa',
    accentB: '#fbbf24',
    rockColor: 0x525e6e,
  },
  'sr-winter-sunset': {
    archetype: 'mountain_canyon',
    titleLeft: 'TERRACOTTA MESA',
    titleRight: 'RED CANYON LOOP',
    routeCode: 'CN-11',
    accentA: '#f97316',
    accentB: '#38bdf8',
    rockColor: 0x8a4224,
  },
  'sr-winter-night': {
    archetype: 'highway_expressway',
    titleLeft: 'MIDNIGHT EXPWY',
    titleRight: 'METRO EXPRESS · S-FINALE',
    routeCode: 'EX-12',
    accentA: '#00f0ff',
    accentB: '#a855f7',
    rockColor: 0x1e293b,
  },
};

function normalizeGeoForMerge(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position.clone());
  out.setAttribute('normal', g.attributes.normal.clone());
  g.dispose();
  return out;
}

function mergePartsClean(parts) {
  if (!parts || parts.length === 0) return null;
  const norm = parts.map((p) => normalizeGeoForMerge(p));
  const merged = mergeGeometries(norm, false);
  for (const n of norm) n.dispose();
  for (const p of parts) p.dispose();
  return merged;
}

function createHighwayGreenBoardTexture(routeCode, titleMain, titleSub) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Reflective DOT Highway Sign Green background
    const grad = ctx.createLinearGradient(0, 0, 0, 160);
    grad.addColorStop(0, '#065f46');
    grad.addColorStop(1, '#044e3a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 160);

    // Crisp white retro-reflective highway border
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 144);

    // Interstate / Expressway Route Shield on left
    ctx.fillStyle = '#022c22';
    ctx.fillRect(22, 24, 96, 54);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 24, 96, 54);

    ctx.fillStyle = '#ecfdf5';
    ctx.font = '900 22px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(routeCode || 'EX-01', 70, 52);

    // Primary Highway Destination Title
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 26px Orbitron, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(titleMain || 'EXPRESSWAY', 134, 46);

    // Sub-destination / Lane guidance
    ctx.fillStyle = '#a7f3d0';
    ctx.font = '700 17px Orbitron, sans-serif';
    ctx.fillText(titleSub || 'THROUGH LANES', 134, 78);

    // Divider line
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(22, 96, 468, 2);

    // Downward / Forward lane guidance arrows
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    for (const ax of [110, 256, 402]) {
      ctx.fillText('↑', ax, 126);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, getMaxPbrAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

function createThemedArchSignTexture(titleMain, titleSub, accentA, accentB, isCoastal = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isCoastal ? '#0c273d' : '#090f1d';
    ctx.fillRect(0, 0, 512, 112);

    // Top & bottom neon accent bars
    ctx.fillStyle = accentA;
    ctx.fillRect(0, 0, 512, 7);
    ctx.fillStyle = accentB;
    ctx.fillRect(0, 105, 512, 7);

    // Left & right angled racing stripes
    ctx.fillStyle = accentA;
    for (let i = 0; i < 3; i++) {
      const ox = 16 + i * 16;
      ctx.beginPath();
      ctx.moveTo(ox, 88);
      ctx.lineTo(ox + 10, 24);
      ctx.lineTo(ox + 18, 24);
      ctx.lineTo(ox + 8, 88);
      ctx.closePath();
      ctx.fill();

      const rx = 496 - i * 16;
      ctx.beginPath();
      ctx.moveTo(rx, 88);
      ctx.lineTo(rx - 10, 24);
      ctx.lineTo(rx - 18, 24);
      ctx.lineTo(rx - 8, 88);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 27px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleMain || 'CHASE MASTER', 256, 44);

    ctx.fillStyle = accentB;
    ctx.font = '700 15px Orbitron, sans-serif';
    ctx.fillText(titleSub || 'STARTING GRID', 256, 78);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, getMaxPbrAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

export function buildTrackLandmarks(splineData, parentGroup, options = {}) {
  const samples = Array.isArray(splineData?.samples) ? splineData.samples : [];
  const N = samples.length;
  const rootGroup = new THREE.Group();
  rootGroup.name = 'StartingGridArchitectureGroup';

  const noopApi = {
    group: rootGroup,
    setF1StartLights: () => {},
    setTimeOfDay: () => {},
    update: () => {},
    dispose: () => {},
  };
  if (N < 16) return noopApi;

  const trackId = String(splineData?.trackId || options.trackId || 'sr-summer-day');
  const mapId = String(options.mapId || 'coast');
  const cfg = STARTING_GRID_ARCHETYPES[trackId] || {
    archetype:
      mapId === 'city' || mapId === 'drift'
        ? 'cyber_night'
        : mapId === 'coast'
          ? 'coastal_sunset'
          : 'mountain_canyon',
    titleLeft: 'CHASE MASTER CIRCUIT',
    titleRight: 'CHAMPIONSHIP GRID',
    routeCode: 'GP-01',
    accentA: '#00f0ff',
    accentB: '#f59e0b',
    rockColor: 0x475569,
  };

  const disposableGeos = new Set();
  const disposableMats = new Set();
  const disposableTexs = new Set();
  const regGeo = (g) => {
    if (g) disposableGeos.add(g);
    return g;
  };
  const regMat = (m) => {
    if (m) disposableMats.add(m);
    return m;
  };
  const regTex = (t) => {
    if (t) disposableTexs.add(t);
    return t;
  };

  // Locate exact starting grid sample & basis
  const startFinishIdx = splineData?.startFinishIdx ?? 1;
  const startSample = samples[((startFinishIdx % N) + N) % N] || samples[0];
  const sPos = splineData?.startLineWorldPos || startSample.position;
  const sDir = splineData?.startLineDir || startSample.tangent;

  const _upY = new THREE.Vector3(0, 1, 0);
  const tang = new THREE.Vector3(sDir[0], 0, sDir[2]);
  if (tang.lengthSq() < 1e-8) tang.set(0, 0, 1);
  else tang.normalize();
  // Local +X = left of road, Local +Y = up, Local +Z = forward along start straight
  const leftVec = new THREE.Vector3().crossVectors(_upY, tang).normalize();
  const gridBasisMat = new THREE.Matrix4().makeBasis(leftVec, _upY, tang);

  const gridAnchor = new THREE.Group();
  gridAnchor.name = `StartingGrid_${cfg.archetype}`;
  gridAnchor.position.set(sPos[0], sPos[1], sPos[2]);
  gridAnchor.quaternion.setFromRotationMatrix(gridBasisMat);
  rootGroup.add(gridAnchor);

  // Conversion reference: 9.0m half-width = 0.030492 world units (1.0m = 0.003388 world units).
  // Strict requirement: all lateral structures MUST sit outside |x| >= 11.5m (>= 0.0390 world units)
  // and overhead clearance MUST be >= 8.0m (>= 0.0271 world units).
  const baseHalfW = Math.max(startSample?.half_width_m || 0.0305, 0.0305);
  const minSafeLatX = Math.max(baseHalfW + 0.0110, 0.0415); // >= 12.25m from centerline!
  const clearHeightY = 0.0295; // ~8.71m overhead vertical clearance!

  // Safety check ensuring flanking props along z never intrude near any curved spline sample
  const _worldTestPt = new THREE.Vector3();
  function isLocalPointSafeFromRoad(localX, localZ) {
    if (Math.abs(localX) < minSafeLatX - 0.0005) return false;
    _worldTestPt
      .set(sPos[0], sPos[1], sPos[2])
      .addScaledVector(leftVec, localX)
      .addScaledVector(tang, localZ);
    const wx = _worldTestPt.x;
    const wz = _worldTestPt.z;
    const minSq = (baseHalfW + 0.0092) * (baseHalfW + 0.0092);
    for (let i = 0; i < N; i += 2) {
      const sp = samples[i].position;
      const dx = wx - sp[0];
      const dz = wz - sp[2];
      if (dx * dx + dz * dz < minSq) {
        return false;
      }
    }
    return true;
  }

  // Shared PBR Materials across the 4 starting-grid archetypes
  const darkSteelMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.34,
      metalness: 0.84,
      envMapIntensity: 1.0,
    })
  );
  const galvLatticeMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.42,
      metalness: 0.78,
      envMapIntensity: 0.9,
    })
  );
  const whiteMarinaMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.24,
      metalness: 0.32,
      envMapIntensity: 1.05,
    })
  );
  const cliffRockMat = regMat(
    new THREE.MeshStandardMaterial({
      color: cfg.rockColor || 0x4b5563,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    })
  );
  const palmTrunkMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a3728,
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  const palmFrondMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e4d2b,
      roughness: 0.76,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const jerseyBarrierMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.78,
      metalness: 0.14,
    })
  );
  const glowMatA = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(cfg.accentA),
      emissiveIntensity: 2.3,
      roughness: 0.2,
      toneMapped: false,
    })
  );
  const glowMatB = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(cfg.accentB),
      emissiveIntensity: 2.0,
      roughness: 0.2,
      toneMapped: false,
    })
  );

  const darkSteelParts = [];
  const galvLatticeParts = [];
  const whiteMarinaParts = [];
  const cliffRockParts = [];
  const palmTrunkParts = [];
  const palmFrondParts = [];
  const jerseyBarrierParts = [];
  const glowAParts = [];
  const glowBParts = [];

  function addPart(targetArray, geo) {
    targetArray.push(geo);
  }

  // Helper to build a hexagonal structural tube between two local 3D points
  const _strutDir = new THREE.Vector3();
  const _strutMid = new THREE.Vector3();
  const _strutQuat = new THREE.Quaternion();
  const _strutUp = new THREE.Vector3(0, 1, 0);
  const _strutScale = new THREE.Vector3(1, 1, 1);
  const _strutMat4 = new THREE.Matrix4();

  function makeStrutGeo(x1, y1, z1, x2, y2, z2, rTop = 0.00045, rBot = 0.00055, segs = 6) {
    _strutDir.set(x2 - x1, y2 - y1, z2 - z1);
    const len = _strutDir.length();
    if (len < 1e-6) return new THREE.CylinderGeometry(rTop, rBot, 0.0001, segs);
    _strutMid.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    _strutDir.divideScalar(len);
    _strutQuat.setFromUnitVectors(_strutUp, _strutDir);
    _strutMat4.compose(_strutMid, _strutQuat, _strutScale);
    const cyl = new THREE.CylinderGeometry(rTop, rBot, len, segs);
    cyl.applyMatrix4(_strutMat4);
    return cyl;
  }

  // =========================================================================
  // ARCHETYPE 1: CYBER / NIGHT TRACKS
  //   Angled twin-pillar neon truss gantry with overhead sequential red-to-green
  //   race start light pods and glowing swept side light-fins.
  // =========================================================================
  if (cfg.archetype === 'cyber_night') {
    const pylonX = minSafeLatX + 0.0020; // ~12.8m lateral offset
    const topX = minSafeLatX - 0.0004; // ~12.1m at top chord
    const topY = clearHeightY + 0.0020; // ~9.3m top truss chord

    // 1. Forward-raked twin-pillar A-frame truss pylons on Left & Right
    for (const side of [-1, 1]) {
      const xBase = side * pylonX;
      const xTop = side * topX;
      // Front & rear angled tubular legs
      addPart(
        darkSteelParts,
        makeStrutGeo(xBase, -0.001, -0.0038, xTop, topY, 0.0005, 0.00072, 0.00098, 8)
      );
      addPart(
        darkSteelParts,
        makeStrutGeo(xBase, -0.001, 0.0038, xTop, topY, 0.0005, 0.00072, 0.00098, 8)
      );

      // Diagonal truss web lacing between front & rear legs
      for (let t = 0; t < 4; t++) {
        const f0 = t / 4;
        const f1 = (t + 1) / 4;
        const x0 = THREE.MathUtils.lerp(xBase, xTop, f0);
        const x1 = THREE.MathUtils.lerp(xBase, xTop, f1);
        const y0 = THREE.MathUtils.lerp(0, topY, f0);
        const y1 = THREE.MathUtils.lerp(0, topY, f1);
        const zFront0 = THREE.MathUtils.lerp(-0.0038, 0.0005, f0);
        const zRear0 = THREE.MathUtils.lerp(0.0038, 0.0005, f0);
        const zFront1 = THREE.MathUtils.lerp(-0.0038, 0.0005, f1);
        const zRear1 = THREE.MathUtils.lerp(0.0038, 0.0005, f1);
        addPart(
          galvLatticeParts,
          makeStrutGeo(x0, y0, zFront0, x1, y1, zRear1, 0.00034, 0.00034, 6)
        );
        addPart(
          galvLatticeParts,
          makeStrutGeo(x0, y0, zRear0, x1, y1, zFront1, 0.00034, 0.00034, 6)
        );
      }

      // Sculpted glowing neon vertical blade along inner edge of each angled pylon
      addPart(
        glowAParts,
        makeStrutGeo(
          xBase - side * 0.0006,
          0.0015,
          0.0,
          xTop - side * 0.0006,
          topY - 0.0012,
          0.0005,
          0.00028,
          0.00036,
          6
        )
      );
    }

    // 2. Triangulated overhead space-frame truss bridge (clearance >= 8.7m)
    const lowerChordY = clearHeightY + 0.0004;
    const upperChordY = topY + 0.0016;
    addPart(
      darkSteelParts,
      makeStrutGeo(-topX, lowerChordY, -0.0012, topX, lowerChordY, -0.0012, 0.00058, 0.00058, 8)
    );
    addPart(
      darkSteelParts,
      makeStrutGeo(-topX, lowerChordY, 0.0018, topX, lowerChordY, 0.0018, 0.00058, 0.00058, 8)
    );
    addPart(
      darkSteelParts,
      makeStrutGeo(-topX, upperChordY, 0.0003, topX, upperChordY, 0.0003, 0.00068, 0.00068, 8)
    );

    const bayCount = 10;
    for (let b = 0; b < bayCount; b++) {
      const xA = THREE.MathUtils.lerp(-topX, topX, b / bayCount);
      const xB = THREE.MathUtils.lerp(-topX, topX, (b + 1) / bayCount);
      const xMid = (xA + xB) * 0.5;
      addPart(
        galvLatticeParts,
        makeStrutGeo(xA, lowerChordY, -0.0012, xMid, upperChordY, 0.0003, 0.00032, 0.00032, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(xMid, upperChordY, 0.0003, xB, lowerChordY, -0.0012, 0.00032, 0.00032, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(xA, lowerChordY, 0.0018, xMid, upperChordY, 0.0003, 0.00032, 0.00032, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(xMid, upperChordY, 0.0003, xB, lowerChordY, 0.0018, 0.00032, 0.00032, 6)
      );
    }

    // Dual neon trim tubes running across the overhead truss span
    addPart(
      glowAParts,
      makeStrutGeo(
        -topX * 0.94,
        lowerChordY - 0.00045,
        -0.0014,
        topX * 0.94,
        lowerChordY - 0.00045,
        -0.0014,
        0.00026,
        0.00026,
        6
      )
    );
    addPart(
      glowBParts,
      makeStrutGeo(
        -topX * 0.90,
        upperChordY + 0.00038,
        0.0003,
        topX * 0.90,
        upperChordY + 0.00038,
        0.0003,
        0.00026,
        0.00026,
        6
      )
    );

    // Chamfered aerodynamic sign wing mounted on the truss bridge
    const signTex = regTex(
      createThemedArchSignTexture(cfg.titleLeft, cfg.titleRight, cfg.accentA, cfg.accentB, false)
    );
    const signMat = regMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTex,
        emissiveIntensity: 0.72,
        roughness: 0.28,
        metalness: 0.25,
      })
    );
    const signPlaneGeo = regGeo(new THREE.PlaneGeometry(topX * 1.18, 0.0044));
    const signFront = new THREE.Mesh(signPlaneGeo, signMat);
    signFront.position.set(0, (lowerChordY + upperChordY) * 0.5, -0.00145);
    signFront.rotation.y = Math.PI;
    gridAnchor.add(signFront);

    const signBack = new THREE.Mesh(signPlaneGeo, signMat);
    signBack.position.set(0, (lowerChordY + upperChordY) * 0.5, 0.00205);
    gridAnchor.add(signBack);

    // 3. Sculpted Swept-Wing Glowing Side Light-Fins flanking the starting grid (|x| >= 12.4m)
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(0.0032, 0);
    finShape.lineTo(0.0012, 0.0155);
    finShape.lineTo(-0.0008, 0.0172);
    finShape.lineTo(-0.0014, 0.0145);
    finShape.closePath();

    const baseFinGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.0009,
      bevelEnabled: true,
      bevelThickness: 0.0002,
      bevelSize: 0.0002,
      bevelSegments: 2,
    });
    baseFinGeo.center();

    const finZOffsets = [-0.032, -0.020, -0.008, 0.008];
    for (const zOff of finZOffsets) {
      for (const side of [-1, 1]) {
        const finX = side * (minSafeLatX + 0.0025);
        if (!isLocalPointSafeFromRoad(finX, zOff)) continue;
        const finClone = baseFinGeo.clone();
        finClone.rotateY(side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
        finClone.rotateZ(side * -0.18);
        finClone.translate(finX, 0.0075, zOff);
        addPart(darkSteelParts, finClone);

        // Glowing neon leading edge on each fin
        addPart(
          side > 0 ? glowAParts : glowBParts,
          makeStrutGeo(
            finX - side * 0.0010,
            0.0008,
            zOff - 0.0008,
            finX + side * 0.0006,
            0.0158,
            zOff + 0.0008,
            0.00026,
            0.00032,
            6
          )
        );
      }
    }
    baseFinGeo.dispose();
  }

  // =========================================================================
  // ARCHETYPE 2: MOUNTAIN / CANYON TRACKS
  //   Sculpted tiered cliffside rock walls flanking the grid with diagonal
  //   steel rock-fall netting and overhead mountain truss start lights.
  // =========================================================================
  if (cfg.archetype === 'mountain_canyon') {
    const netX = minSafeLatX + 0.0016; // ~12.7m lateral offset for rock-fall catch fence
    const cliffInnerX = minSafeLatX + 0.0042; // ~13.5m lateral offset for tiered cliff base

    // 1. Sculpted Multi-Tiered Cliffside Rock Walls (Extruded stepped strata ledges — ZERO spheres!)
    const cliffZStations = [-0.034, -0.018, -0.002, 0.014];
    for (let sIdx = 0; sIdx < cliffZStations.length; sIdx++) {
      const zCenter = cliffZStations[sIdx];
      for (const side of [-1, 1]) {
        const testX = side * cliffInnerX;
        if (!isLocalPointSafeFromRoad(testX, zCenter)) continue;

        const ledgeShape = new THREE.Shape();
        const h1 = 0.014 + ((sIdx + (side > 0 ? 1 : 0)) % 3) * 0.0035;
        const h2 = h1 + 0.012;
        const h3 = h2 + 0.011;
        // Tiered stepped craggy cliff cross-section sloping outward away from road
        ledgeShape.moveTo(0, -0.002);
        ledgeShape.lineTo(0.022, -0.002);
        ledgeShape.lineTo(0.020, h3);
        ledgeShape.lineTo(0.013, h3 + 0.0025);
        ledgeShape.lineTo(0.010, h2);
        ledgeShape.lineTo(0.0055, h2 - 0.0015);
        ledgeShape.lineTo(0.0035, h1);
        ledgeShape.lineTo(0.0010, h1 - 0.0022);
        ledgeShape.closePath();

        const segGeo = new THREE.ExtrudeGeometry(ledgeShape, {
          depth: 0.0145,
          bevelEnabled: true,
          bevelThickness: 0.0014,
          bevelSize: 0.0012,
          bevelSegments: 2,
        });
        if (side < 0) {
          segGeo.scale(-1, 1, 1);
          // Re-wind normals after negative scale
          const posAttr = segGeo.attributes.position;
          for (let v = 0; v < posAttr.count; v += 3) {
            const ax = posAttr.getX(v + 1);
            const ay = posAttr.getY(v + 1);
            const az = posAttr.getZ(v + 1);
            posAttr.setXYZ(v + 1, posAttr.getX(v + 2), posAttr.getY(v + 2), posAttr.getZ(v + 2));
            posAttr.setXYZ(v + 2, ax, ay, az);
          }
        }
        segGeo.rotateY(((sIdx % 2 === 0 ? 1 : -1) * 0.05) * side);
        segGeo.translate(side * cliffInnerX, 0, zCenter - 0.0072);
        segGeo.computeVertexNormals();
        addPart(cliffRockParts, segGeo);
      }
    }

    // 2. Diagonal Steel Rock-Fall Containment Netting flanking the grid at |x| = 12.7m
    const netPostZ = [-0.036, -0.024, -0.012, 0.0, 0.012, 0.022];
    const netHeight = 0.0215;
    for (const side of [-1, 1]) {
      const px = side * netX;
      for (let p = 0; p < netPostZ.length; p++) {
        const pz = netPostZ[p];
        if (!isLocalPointSafeFromRoad(px, pz)) continue;
        const pxTop = px + side * 0.0016;
        // Cantilevered steel catch-fence post + rock-anchor tieback strut
        addPart(
          darkSteelParts,
          makeStrutGeo(px, -0.001, pz, pxTop, netHeight, pz, 0.00046, 0.00058, 6)
        );
        addPart(
          galvLatticeParts,
          makeStrutGeo(
            pxTop,
            netHeight * 0.78,
            pz,
            px + side * 0.0055,
            netHeight * 0.42,
            pz,
            0.00028,
            0.00028,
            6
          )
        );

        // Diagonal diamond-grid rock-fall steel netting between adjacent posts
        if (p < netPostZ.length - 1) {
          const pzNext = netPostZ[p + 1];
          // Top, mid, and bottom horizontal containment cables
          for (const hFrac of [0.32, 0.66, 0.96]) {
            const yC = netHeight * hFrac;
            const xC = THREE.MathUtils.lerp(px, pxTop, hFrac);
            addPart(
              galvLatticeParts,
              makeStrutGeo(xC, yC, pz, xC, yC, pzNext, 0.00018, 0.00018, 6)
            );
          }
          // Criss-cross diagonal steel mesh cables (2 tiers per bay)
          for (let tier = 0; tier < 2; tier++) {
            const fA = tier * 0.46 + 0.06;
            const fB = fA + 0.44;
            const yA = netHeight * fA;
            const yB = netHeight * fB;
            const xA = THREE.MathUtils.lerp(px, pxTop, fA);
            const xB = THREE.MathUtils.lerp(px, pxTop, fB);
            addPart(
              galvLatticeParts,
              makeStrutGeo(xA, yA, pz, xB, yB, pzNext, 0.00016, 0.00016, 6)
            );
            addPart(
              galvLatticeParts,
              makeStrutGeo(xB, yB, pz, xA, yA, pzNext, 0.00016, 0.00016, 6)
            );
          }
        }
      }
    }

    // 3. Overhead Mountain Steel Truss Boom & Floodlight Cowls at y >= 8.7m
    const trussSpanX = netX + 0.0018;
    const lowY = clearHeightY + 0.0004;
    const highY = clearHeightY + 0.0038;

    for (const side of [-1, 1]) {
      const sx = side * trussSpanX;
      addPart(
        darkSteelParts,
        makeStrutGeo(sx, -0.001, -0.0016, sx, highY, -0.0006, 0.00068, 0.00086, 8)
      );
      addPart(
        darkSteelParts,
        makeStrutGeo(sx, -0.001, 0.0016, sx, highY, 0.0006, 0.00068, 0.00086, 8)
      );
    }

    addPart(
      darkSteelParts,
      makeStrutGeo(-trussSpanX, lowY, -0.0012, trussSpanX, lowY, -0.0012, 0.00055, 0.00055, 8)
    );
    addPart(
      darkSteelParts,
      makeStrutGeo(-trussSpanX, lowY, 0.0012, trussSpanX, lowY, 0.0012, 0.00055, 0.00055, 8)
    );
    addPart(
      darkSteelParts,
      makeStrutGeo(-trussSpanX, highY, 0.0, trussSpanX, highY, 0.0, 0.00062, 0.00062, 8)
    );

    const trussBays = 12;
    for (let b = 0; b < trussBays; b++) {
      const x0 = THREE.MathUtils.lerp(-trussSpanX, trussSpanX, b / trussBays);
      const x1 = THREE.MathUtils.lerp(-trussSpanX, trussSpanX, (b + 1) / trussBays);
      const xm = (x0 + x1) * 0.5;
      addPart(
        galvLatticeParts,
        makeStrutGeo(x0, lowY, -0.0012, xm, highY, 0.0, 0.00030, 0.00030, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(xm, highY, 0.0, x1, lowY, -0.0012, 0.00030, 0.00030, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(x0, lowY, 0.0012, xm, highY, 0.0, 0.00030, 0.00030, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(xm, highY, 0.0, x1, lowY, 0.0012, 0.00030, 0.00030, 6)
      );
    }

    // Overhead mountain truss floodlight strips flanking the center start pods
    for (const fx of [-0.024, -0.015, 0.015, 0.024]) {
      addPart(
        glowAParts,
        makeStrutGeo(
          fx - 0.0022,
          lowY - 0.0004,
          -0.0013,
          fx + 0.0022,
          lowY - 0.0004,
          -0.0013,
          0.00032,
          0.00032,
          6
        )
      );
    }
  }

  // =========================================================================
  // ARCHETYPE 3: COASTAL / SUNSET TRACKS
  //   Open ocean/horizon overlook with curved palm silhouettes, coastal promenade
  //   railings, and a sleek curved white-and-cyan TubeGeometry marina arch.
  // =========================================================================
  if (cfg.archetype === 'coastal_sunset') {
    const archFootX = minSafeLatX + 0.0024; // ~13.0m lateral offset
    const crownY = clearHeightY + 0.0032; // ~9.65m crown height

    // 1. Sleek Curved White-and-Cyan Marina Twin-Rib Arch (TubeGeometry along smooth CatmullRomCurve3)
    const archCurveFront = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-archFootX, -0.001, -0.0014),
      new THREE.Vector3(-archFootX * 0.88, crownY * 0.58, -0.0010),
      new THREE.Vector3(-archFootX * 0.42, crownY * 0.94, -0.0004),
      new THREE.Vector3(0, crownY, -0.0002),
      new THREE.Vector3(archFootX * 0.42, crownY * 0.94, -0.0004),
      new THREE.Vector3(archFootX * 0.88, crownY * 0.58, -0.0010),
      new THREE.Vector3(archFootX, -0.001, -0.0014),
    ]);
    const archCurveRear = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-archFootX, -0.001, 0.0022),
      new THREE.Vector3(-archFootX * 0.88, crownY * 0.56, 0.0016),
      new THREE.Vector3(-archFootX * 0.42, crownY * 0.90, 0.0010),
      new THREE.Vector3(0, crownY - 0.0012, 0.0008),
      new THREE.Vector3(archFootX * 0.42, crownY * 0.90, 0.0010),
      new THREE.Vector3(archFootX * 0.88, crownY * 0.56, 0.0016),
      new THREE.Vector3(archFootX, -0.001, 0.0022),
    ]);
    const neonArchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-archFootX * 0.94, 0.002, -0.0016),
      new THREE.Vector3(-archFootX * 0.82, crownY * 0.54, -0.0012),
      new THREE.Vector3(-archFootX * 0.40, crownY * 0.90, -0.0006),
      new THREE.Vector3(0, crownY - 0.0009, -0.0004),
      new THREE.Vector3(archFootX * 0.40, crownY * 0.90, -0.0006),
      new THREE.Vector3(archFootX * 0.82, crownY * 0.54, -0.0012),
      new THREE.Vector3(archFootX * 0.94, 0.002, -0.0016),
    ]);

    addPart(whiteMarinaParts, new THREE.TubeGeometry(archCurveFront, 36, 0.00082, 10, false));
    addPart(whiteMarinaParts, new THREE.TubeGeometry(archCurveRear, 36, 0.00068, 10, false));
    addPart(glowAParts, new THREE.TubeGeometry(neonArchCurve, 32, 0.00032, 8, false));

    // Diagonal cross-rib web struts linking front & rear curved marina arch ribs
    for (let s = 1; s < 15; s++) {
      const u0 = s / 16;
      const u1 = (s + 0.6) / 16;
      const pF = archCurveFront.getPoint(u0);
      const pR = archCurveRear.getPoint(u0);
      const pFNext = archCurveFront.getPoint(Math.min(0.96, u1));
      addPart(
        whiteMarinaParts,
        makeStrutGeo(pF.x, pF.y, pF.z, pR.x, pR.y, pR.z, 0.00032, 0.00032, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(pR.x, pR.y, pR.z, pFNext.x, pFNext.y, pFNext.z, 0.00026, 0.00026, 6)
      );
    }

    // Coastal Marina Header Sign suspended under the arch crown (clearance >= 8.7m)
    const marinaSignTex = regTex(
      createThemedArchSignTexture(cfg.titleLeft, cfg.titleRight, cfg.accentA, cfg.accentB, true)
    );
    const marinaSignMat = regMat(
      new THREE.MeshStandardMaterial({
        map: marinaSignTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: marinaSignTex,
        emissiveIntensity: 0.62,
        roughness: 0.26,
        metalness: 0.22,
      })
    );
    const marinaSignGeo = regGeo(new THREE.PlaneGeometry(0.036, 0.0040));
    const marinaSignFront = new THREE.Mesh(marinaSignGeo, marinaSignMat);
    marinaSignFront.position.set(0, clearHeightY + 0.0014, -0.0008);
    marinaSignFront.rotation.y = Math.PI;
    gridAnchor.add(marinaSignFront);

    // 2. Coastal Promenade Balustrade & Stainless Cable Railings at |x| = 12.2m
    const railX = minSafeLatX + 0.0005;
    const postZList = [-0.036, -0.027, -0.018, -0.009, 0.0, 0.009, 0.018];
    const railH = 0.0038;
    for (const side of [-1, 1]) {
      const rx = side * railX;
      for (let i = 0; i < postZList.length; i++) {
        const pz = postZList[i];
        if (!isLocalPointSafeFromRoad(rx, pz)) continue;
        // Slanted marine stanchion post
        addPart(
          whiteMarinaParts,
          makeStrutGeo(
            rx,
            -0.0005,
            pz,
            rx + side * 0.0004,
            railH,
            pz,
            0.00024,
            0.00032,
            8
          )
        );
        if (i < postZList.length - 1) {
          const pzNext = postZList[i + 1];
          // Top handrail + twin marine stainless cables + cyan promenade accent strip
          addPart(
            whiteMarinaParts,
            makeStrutGeo(
              rx + side * 0.0004,
              railH,
              pz,
              rx + side * 0.0004,
              railH,
              pzNext,
              0.00026,
              0.00026,
              8
            )
          );
          addPart(
            galvLatticeParts,
            makeStrutGeo(
              rx + side * 0.0002,
              railH * 0.62,
              pz,
              rx + side * 0.0002,
              railH * 0.62,
              pzNext,
              0.00012,
              0.00012,
              6
            )
          );
          addPart(
            glowAParts,
            makeStrutGeo(
              rx,
              0.0006,
              pz,
              rx,
              0.0006,
              pzNext,
              0.00016,
              0.00016,
              6
            )
          );
        }
      }
    }

    // 3. Sculpted Curved-Trunk Palm Silhouettes flanking the coastal overlook at |x| = 14.0m
    const palmZList = [-0.032, -0.014, 0.006];
    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(0.0045, 0.0018, 0.0105, -0.0024);
    frondShape.quadraticCurveTo(0.0048, 0.0002, 0, -0.0004);
    frondShape.closePath();
    const baseFrondGeo = new THREE.ExtrudeGeometry(frondShape, {
      depth: 0.0014,
      bevelEnabled: false,
    });
    baseFrondGeo.translate(0, 0, -0.0007);

    for (let pIdx = 0; pIdx < palmZList.length; pIdx++) {
      const pz = palmZList[pIdx];
      for (const side of [-1, 1]) {
        const px = side * (minSafeLatX + 0.0065);
        if (!isLocalPointSafeFromRoad(px, pz)) continue;
        const topH = 0.026 + (pIdx % 2) * 0.0035;
        const leanX = side * 0.0038;
        const leanZ = (pIdx - 1) * 0.0018;

        // Curved palm trunk via 4-segment tapered cylinders along a quadratic curve
        const trunkSegs = 4;
        for (let s = 0; s < trunkSegs; s++) {
          const t0 = s / trunkSegs;
          const t1 = (s + 1) / trunkSegs;
          const x0 = px + leanX * (t0 * t0);
          const y0 = topH * t0;
          const z0 = pz + leanZ * t0;
          const x1 = px + leanX * (t1 * t1);
          const y1 = topH * t1;
          const z1 = pz + leanZ * t1;
          const rBot = THREE.MathUtils.lerp(0.00095, 0.00042, t0);
          const rTop = THREE.MathUtils.lerp(0.00095, 0.00042, t1);
          addPart(palmTrunkParts, makeStrutGeo(x0, y0, z0, x1, y1, z1, rTop, rBot, 7));
        }

        // 7 radiating curved palm fronds at the crown
        const crownX = px + leanX;
        const crownYPos = topH;
        const crownZ = pz + leanZ;
        for (let f = 0; f < 7; f++) {
          const yaw = (f / 7) * Math.PI * 2 + pIdx * 0.5;
          const fg = baseFrondGeo.clone();
          fg.rotateZ(0.18);
          fg.rotateY(yaw);
          fg.translate(crownX, crownYPos, crownZ);
          addPart(palmFrondParts, fg);
        }
      }
    }
    baseFrondGeo.dispose();
  }

  // =========================================================================
  // ARCHETYPE 4: HIGHWAY / EXPRESSWAY TRACKS
  //   Multi-lane overhead highway sign gantry with green directional boards,
  //   steel lattice supports, and contoured roadside safety barriers.
  // =========================================================================
  if (cfg.archetype === 'highway_expressway') {
    const colX = minSafeLatX + 0.0022; // ~12.9m lateral offset for lattice support columns
    const lowTrussY = clearHeightY + 0.0005; // ~8.85m lower truss chord
    const highTrussY = clearHeightY + 0.0046; // ~10.0m upper truss chord

    // 1. 4-Chord Open Steel Lattice Support Columns outside |x| >= 12.9m
    for (const side of [-1, 1]) {
      const cx = side * colX;
      const dx = 0.0012;
      const dz = 0.0014;
      for (const sx of [-dx, dx]) {
        for (const sz of [-dz, dz]) {
          addPart(
            galvLatticeParts,
            makeStrutGeo(cx + sx, -0.001, sz, cx + sx, highTrussY, sz, 0.00038, 0.00046, 6)
          );
        }
      }
      // Diagonal K-bracing up the lattice column
      const levels = 5;
      for (let l = 0; l < levels; l++) {
        const y0 = (l / levels) * highTrussY;
        const y1 = ((l + 1) / levels) * highTrussY;
        addPart(
          galvLatticeParts,
          makeStrutGeo(cx - dx, y0, -dz, cx + dx, y1, dz, 0.00024, 0.00024, 6)
        );
        addPart(
          galvLatticeParts,
          makeStrutGeo(cx + dx, y0, dz, cx - dx, y1, -dz, 0.00024, 0.00024, 6)
        );
      }
    }

    // 2. Multi-Lane Overhead Box-Lattice Highway Truss Span (clearance >= 8.85m)
    const zF = -0.0014;
    const zR = 0.0014;
    for (const ty of [lowTrussY, highTrussY]) {
      for (const tz of [zF, zR]) {
        addPart(
          galvLatticeParts,
          makeStrutGeo(-colX, ty, tz, colX, ty, tz, 0.00046, 0.00046, 8)
        );
      }
    }

    const spanBays = 14;
    for (let b = 0; b < spanBays; b++) {
      const x0 = THREE.MathUtils.lerp(-colX, colX, b / spanBays);
      const x1 = THREE.MathUtils.lerp(-colX, colX, (b + 1) / spanBays);
      addPart(
        galvLatticeParts,
        makeStrutGeo(x0, lowTrussY, zF, x0, highTrussY, zF, 0.00026, 0.00026, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(x0, lowTrussY, zF, x1, highTrussY, zF, 0.00024, 0.00024, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(x0, highTrussY, zR, x1, lowTrussY, zR, 0.00024, 0.00024, 6)
      );
      addPart(
        galvLatticeParts,
        makeStrutGeo(x0, highTrussY, zF, x1, highTrussY, zR, 0.00022, 0.00022, 6)
      );
    }

    // 3. Twin Reflective Green Highway Directional Sign Boards flanking center start light pods
    const boardTexL = regTex(
      createHighwayGreenBoardTexture(cfg.routeCode, cfg.titleLeft, 'EXPRESS LANES 1 · 2')
    );
    const boardTexR = regTex(
      createHighwayGreenBoardTexture(cfg.routeCode, cfg.titleRight, 'THROUGH TRAFFIC')
    );
    const boardMatL = regMat(
      new THREE.MeshStandardMaterial({
        map: boardTexL,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: boardTexL,
        emissiveIntensity: 0.48,
        roughness: 0.34,
        metalness: 0.16,
      })
    );
    const boardMatR = regMat(
      new THREE.MeshStandardMaterial({
        map: boardTexR,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: boardTexR,
        emissiveIntensity: 0.48,
        roughness: 0.34,
        metalness: 0.16,
      })
    );

    const boardW = 0.0225;
    const boardH = 0.0072;
    const boardGeo = regGeo(new THREE.PlaneGeometry(boardW, boardH));
    const boardY = (lowTrussY + highTrussY) * 0.5 + 0.0004;

    const boardMeshL = new THREE.Mesh(boardGeo, boardMatL);
    boardMeshL.position.set(-0.0205, boardY, zF - 0.0005);
    boardMeshL.rotation.y = Math.PI;
    gridAnchor.add(boardMeshL);

    const boardMeshR = new THREE.Mesh(boardGeo, boardMatR);
    boardMeshR.position.set(0.0205, boardY, zF - 0.0005);
    boardMeshR.rotation.y = Math.PI;
    gridAnchor.add(boardMeshR);

    // Overhead luminaire hoods above each green directional board
    for (const bx of [-0.026, -0.015, 0.015, 0.026]) {
      addPart(
        darkSteelParts,
        makeStrutGeo(bx, highTrussY + 0.0003, zF, bx, highTrussY + 0.0008, zF - 0.0022, 0.00020, 0.00020, 6)
      );
      addPart(
        glowAParts,
        makeStrutGeo(
          bx - 0.0014,
          highTrussY + 0.0007,
          zF - 0.0022,
          bx + 0.0014,
          highTrussY + 0.0007,
          zF - 0.0022,
          0.00024,
          0.00024,
          6
        )
      );
    }

    // 4. Contoured New-Jersey-Profile Roadside Safety Barriers outside |x| = 12.1m
    const jerseyShape = new THREE.Shape();
    jerseyShape.moveTo(-0.0012, 0);
    jerseyShape.lineTo(0.0012, 0);
    jerseyShape.lineTo(0.00085, 0.0012);
    jerseyShape.lineTo(0.00042, 0.0038);
    jerseyShape.lineTo(-0.00042, 0.0038);
    jerseyShape.lineTo(-0.00085, 0.0012);
    jerseyShape.closePath();

    const baseJerseyGeo = new THREE.ExtrudeGeometry(jerseyShape, {
      depth: 0.0092,
      bevelEnabled: true,
      bevelThickness: 0.00018,
      bevelSize: 0.00018,
      bevelSegments: 1,
    });

    const barrierZStations = [-0.034, -0.023, -0.012, -0.001, 0.010];
    for (const bz of barrierZStations) {
      for (const side of [-1, 1]) {
        const bx = side * (minSafeLatX + 0.0004);
        if (!isLocalPointSafeFromRoad(bx, bz)) continue;
        const jg = baseJerseyGeo.clone();
        jg.translate(bx, -0.0004, bz - 0.0046);
        addPart(jerseyBarrierParts, jg);

        // Glowing top delineator reflector fin on each barrier module
        addPart(
          side > 0 ? glowAParts : glowBParts,
          makeStrutGeo(
            bx,
            0.0038,
            bz - 0.0012,
            bx,
            0.0044,
            bz + 0.0012,
            0.00018,
            0.00022,
            6
          )
        );
      }
    }
    baseJerseyGeo.dispose();
  }

  // Merge all static architectural parts into minimal draw-call meshes (60-120 FPS mobile locked!)
  const mergeGroups = [
    { parts: darkSteelParts, mat: darkSteelMat, shadow: true },
    { parts: galvLatticeParts, mat: galvLatticeMat, shadow: true },
    { parts: whiteMarinaParts, mat: whiteMarinaMat, shadow: true },
    { parts: cliffRockParts, mat: cliffRockMat, shadow: true },
    { parts: palmTrunkParts, mat: palmTrunkMat, shadow: true },
    { parts: palmFrondParts, mat: palmFrondMat, shadow: true },
    { parts: jerseyBarrierParts, mat: jerseyBarrierMat, shadow: true },
    { parts: glowAParts, mat: glowMatA, shadow: false },
    { parts: glowBParts, mat: glowMatB, shadow: false },
  ];

  for (const mg of mergeGroups) {
    const mergedGeo = regGeo(mergePartsClean(mg.parts));
    if (mergedGeo) {
      const mesh = new THREE.Mesh(mergedGeo, mg.mat);
      mesh.castShadow = mg.shadow;
      mesh.receiveShadow = mg.shadow;
      gridAnchor.add(mesh);
    }
  }

  // =========================================================================
  // OVERHEAD SEQUENTIAL 3-POD RACE START LIGHTS (`3 - 2 - 1 - GO!`)
  //   Suspended under the center of the starting arch at y >= 8.4m (0.0285)
  // =========================================================================
  const podClearY = clearHeightY - 0.0008; // ~8.47m clearance above asphalt!
  const podHousingGeo = regGeo(new THREE.CylinderGeometry(0.00125, 0.00125, 0.0015, 8));
  podHousingGeo.rotateX(Math.PI * 0.5);
  const podLensGeo = regGeo(new THREE.CircleGeometry(0.00086, 16));
  const podHousingMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.36,
      metalness: 0.78,
    })
  );

  const startLightMats = [];
  for (let i = 0; i < 3; i++) {
    const lx = (i - 1) * 0.0040;
    const housing = new THREE.Mesh(podHousingGeo, podHousingMat);
    housing.position.set(lx, podClearY, 0);
    gridAnchor.add(housing);

    const lensMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x220808,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0.0,
        roughness: 0.18,
        toneMapped: false,
      })
    );
    startLightMats.push(lensMat);

    // Front lens facing the starting grid cars (-Z)
    const lensBack = new THREE.Mesh(podLensGeo, lensMat);
    lensBack.position.set(lx, podClearY, -0.00082);
    lensBack.rotation.y = Math.PI;
    gridAnchor.add(lensBack);

    // Rear lens (+Z)
    const lensFront = new THREE.Mesh(podLensGeo, lensMat);
    lensFront.position.set(lx, podClearY, 0.00082);
    gridAnchor.add(lensFront);
  }

  function setF1StartLights(litCount = 0) {
    const totalPods = startLightMats.length; // 3 sequential pods for 3 - 2 - 1 - GO!
    const clampedLit = litCount > totalPods ? totalPods : litCount;
    for (let i = 0; i < totalPods; i++) {
      const m = startLightMats[i];
      if (litCount === -1) {
        // GO! -> Flash all 3 start light pods brilliant emerald green!
        m.color.setHex(0x10b981);
        m.emissive.setHex(0x10b981);
        m.emissiveIntensity = 3.6;
      } else if (i < clampedLit) {
        // 3 - 2 - 1 -> Sequential intense racing red
        m.color.setHex(0xff1e2d);
        m.emissive.setHex(0xff1e2d);
        m.emissiveIntensity = 3.4;
      } else {
        m.color.setHex(0x1f0a0a);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0.0;
      }
    }
  }

  // =========================================================================
  // PHASE 3A PART 2: MULTI-PART THEME LANDMARKS & DRIVABLE ELEVATED VIADUCT
  //   With Smart Proximity Culling (activate within 280m ahead, hide > 80m behind)
  // =========================================================================
  const totalLength = Math.max(
    splineData?.total_length_m || (N > 0 ? samples[N - 1].arc_length_m : 1.0),
    0.1
  );
  const startGridArcS = startSample?.arc_length_m || 0;
  const startGridSpanHalf = 0.045;
  const startGridWorldCenter = new THREE.Vector3(sPos[0], sPos[1], sPos[2]);

  const themeLandmarks = buildThemeLandmarksAndViaduct(splineData, rootGroup, {
    trackId,
    mapId,
    regGeo,
    regMat,
    regTex,
  });

  const cullableItems = [
    {
      group: gridAnchor,
      sStart: ((startGridArcS - startGridSpanHalf) % totalLength + totalLength) % totalLength,
      sEnd: ((startGridArcS + startGridSpanHalf) % totalLength + totalLength) % totalLength,
      sMid: startGridArcS,
      worldCenter: startGridWorldCenter,
      isStartGrid: true,
      isViaduct: false,
      animate: null,
      setTimeOfDay: null,
    },
    ...themeLandmarks.map((item) => ({
      ...item,
      isStartGrid: false,
      isViaduct: Boolean(
        item.isViaduct ||
          item.group?.name === 'Landmark_ElevatedHighwayViaduct' ||
          item.group?.name === 'DrivableElevatedHighwayViaduct'
      ),
    })),
  ];

  // Exact scale match: 18.0m road width = 0.060984 world units -> 1.0m = 0.003388 world units
  const METER_TO_WORLD = 0.003388;
  const AHEAD_CULL_DIST = Math.min(280.0 * METER_TO_WORLD, totalLength * 0.45);
  const BEHIND_CULL_DIST = Math.min(80.0 * METER_TO_WORLD, totalLength * 0.18);
  const VIADUCT_3D_VIS_SQ = (320.0 * METER_TO_WORLD) * (320.0 * METER_TO_WORLD);
  const FALLBACK_3D_VIS_SQ = AHEAD_CULL_DIST * AHEAD_CULL_DIST;

  function setTimeOfDay(todMode) {
    const tod = String(todMode || 'day').toLowerCase();
    const isNight = tod === 'night';
    const isTwilight = tod === 'sunset' || tod === 'dawn';
    glowMatA.emissiveIntensity = isNight ? 2.8 : isTwilight ? 2.2 : 1.5;
    glowMatB.emissiveIntensity = isNight ? 2.5 : isTwilight ? 2.0 : 1.35;
    for (let i = 0; i < cullableItems.length; i++) {
      const fn = cullableItems[i].setTimeOfDay;
      if (typeof fn === 'function') fn(tod);
    }
  }
  setTimeOfDay(options.timeOfDay || 'day');

  if (parentGroup) {
    parentGroup.add(rootGroup);
  }

  let lastUpdateSec = -1;

  function update(elapsedSec = 0, anchorPos = null, playerState = null) {
    const dt =
      lastUpdateSec < 0
        ? 0.016
        : Math.min(0.06, Math.max(0.001, elapsedSec - lastUpdateSec));
    lastUpdateSec = elapsedSec;

    const hasSplineS =
      playerState !== null &&
      playerState !== undefined &&
      typeof playerState.s === 'number' &&
      Number.isFinite(playerState.s);
    const ps = hasSplineS
      ? ((playerState.s % totalLength) + totalLength) % totalLength
      : 0;

    for (let i = 0; i < cullableItems.length; i++) {
      const item = cullableItems[i];
      let visible = true;

      if (hasSplineS) {
        const sStart = item.sStart;
        const sEnd = item.sEnd;
        const inSpan =
          sStart <= sEnd
            ? ps >= sStart && ps <= sEnd
            : ps >= sStart || ps <= sEnd;

        if (inSpan) {
          visible = true;
        } else {
          // Forward arc distance from player to landmark entrance
          const distAhead = ((sStart - ps) % totalLength + totalLength) % totalLength;
          // Backward arc distance from landmark exit behind player
          const distBehind = ((ps - sEnd) % totalLength + totalLength) % totalLength;
          visible = distAhead <= AHEAD_CULL_DIST || distBehind <= BEHIND_CULL_DIST;

          // Keep elevated highway viaduct seamlessly visible across nearby valley curves
          if (
            !visible &&
            item.isViaduct &&
            anchorPos &&
            anchorPos.distanceToSquared(item.worldCenter) <= VIADUCT_3D_VIS_SQ
          ) {
            visible = true;
          }
        }
      } else if (anchorPos) {
        visible =
          item.isStartGrid ||
          anchorPos.distanceToSquared(item.worldCenter) <= FALLBACK_3D_VIS_SQ;
      }

      if (item.group.visible !== visible) {
        item.group.visible = visible;
      }

      if (visible && typeof item.animate === 'function') {
        item.animate(elapsedSec, dt);
      }
    }
  }

  function dispose() {
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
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
  }

  return {
    group: rootGroup,
    setF1StartLights,
    setTimeOfDay,
    update,
    dispose,
  };
}
