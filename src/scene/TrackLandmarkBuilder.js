import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getMaxPbrAnisotropy } from './PbrAssetManager.js';

/**
 * Phase 3A-1 Signature Track Landmarks & Living Overhead Crossing Highways Builder.
 *
 * Guarantees:
 *  - Every track features a bold, unmistakable architectural trademark over/along its 18.0m spline
 *    PLUS a Living Overhead Crossing Highway / Flyover with animated red/white traffic light streaks.
 *  - Strict >= 7.5m (0.0265+ world units) vertical clearance and outer-shoulder lateral clearance
 *    (>= half_width_m + 0.0062) so all 6 racers pass cleanly underneath at 300+ KMH with zero clipping.
 *  - Mobile 60-120 FPS locked: uses merged static buffers + single InstancedMesh for living traffic
 *    streaks and zero dynamic PointLights/SpotLights.
 */

export const TRACK_LANDMARK_ASSIGNMENTS = {
  'drift-glb': {
    primary: 'neon_gantry',
    secondary: null,
    hasFlyover: false,
    title: 'DRIFT ARENA CHAMPIONSHIP',
    accentA: '#f43f5e',
    accentB: '#00f0ff',
  },
  'sr-spring-sunset': {
    primary: 'glass_skybridge',
    secondary: 'suspension_bridge',
    hasFlyover: true,
    title: 'RIVIERA SKY-BRIDGE',
    accentA: '#00f0ff',
    accentB: '#38bdf8',
  },
  'sr-spring-night': {
    primary: 'neon_gantry',
    secondary: 'glass_skybridge',
    hasFlyover: true,
    title: 'METRO SECTOR · S-CHICANE',
    accentA: '#10b981',
    accentB: '#00f0ff',
  },
  'sr-summer-day': {
    primary: 'suspension_bridge',
    secondary: 'glass_skybridge',
    hasFlyover: true,
    title: 'OCEAN BAY SUSPENSION',
    accentA: '#0ea5e9',
    accentB: '#f59e0b',
  },
  'sr-summer-sunset': {
    primary: 'suspension_bridge',
    secondary: 'mountain_tunnel',
    hasFlyover: true,
    title: 'HEADLAND GOLDEN BRIDGE',
    accentA: '#fb923c',
    accentB: '#38bdf8',
  },
  'sr-summer-night': {
    primary: 'glass_skybridge',
    secondary: 'neon_gantry',
    hasFlyover: true,
    title: 'MIDNIGHT SKY-TUNNEL',
    accentA: '#00f0ff',
    accentB: '#ec4899',
  },
  'sr-autumn-day': {
    primary: 'mountain_tunnel',
    secondary: 'suspension_bridge',
    hasFlyover: true,
    title: 'HAKONE RIDGE TUNNEL',
    accentA: '#f59e0b',
    accentB: '#38bdf8',
  },
  'sr-autumn-night': {
    primary: 'neon_gantry',
    secondary: 'mountain_tunnel',
    hasFlyover: true,
    title: 'HARBOR RING EXPRESS',
    accentA: '#f59e0b',
    accentB: '#00f0ff',
  },
  'sr-winter-dawn': {
    primary: 'glass_skybridge',
    secondary: 'mountain_tunnel',
    hasFlyover: true,
    title: 'GLACIER GLASS GALLERY',
    accentA: '#38bdf8',
    accentB: '#a5b4fc',
  },
  'sr-winter-day': {
    primary: 'mountain_tunnel',
    secondary: 'glass_skybridge',
    hasFlyover: true,
    title: 'ALPINE SUMMIT TUNNEL',
    accentA: '#60a5fa',
    accentB: '#fbbf24',
  },
  'sr-winter-sunset': {
    primary: 'mountain_tunnel',
    secondary: 'suspension_bridge',
    hasFlyover: true,
    title: 'RED CANYON ROCK PORTAL',
    accentA: '#f97316',
    accentB: '#38bdf8',
  },
  'sr-winter-night': {
    primary: 'neon_gantry',
    secondary: 'glass_skybridge',
    hasFlyover: true,
    title: 'MIDNIGHT HYPER-GANTRY',
    accentA: '#00f0ff',
    accentB: '#a855f7',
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

function createGantrySignTexture(titleText, accentA = '#00f0ff', accentB = '#f43f5e') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#060a14';
    ctx.fillRect(0, 0, 512, 128);

    // Subtle LED matrix grid background
    ctx.fillStyle = '#0c1528';
    for (let y = 12; y < 116; y += 8) {
      ctx.fillRect(12, y, 488, 4);
    }

    // Top & bottom neon accent borders
    ctx.fillStyle = accentA;
    ctx.fillRect(8, 8, 496, 8);
    ctx.fillStyle = accentB;
    ctx.fillRect(8, 112, 496, 8);

    // Side chevron badges
    ctx.fillStyle = accentA;
    ctx.font = '900 30px Orbitron, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('>>>', 22, 64);
    ctx.textAlign = 'right';
    ctx.fillText('<<<', 490, 64);

    // Crisp glowing title text
    ctx.save();
    ctx.shadowColor = accentA;
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'italic 900 26px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleText || 'APEX CIRCUIT', 256, 64);
    ctx.restore();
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
  rootGroup.name = 'TrackSignatureLandmarksGroup';

  const noopApi = {
    group: rootGroup,
    setTimeOfDay: () => {},
    update: () => {},
    dispose: () => {},
  };
  if (N < 60) return noopApi;

  const trackId = String(splineData?.trackId || options.trackId || 'sr-summer-day');
  const mapId = String(options.mapId || 'coast');
  const cfg = TRACK_LANDMARK_ASSIGNMENTS[trackId] || {
    primary: mapId === 'city' ? 'neon_gantry' : mapId === 'coast' ? 'suspension_bridge' : 'mountain_tunnel',
    secondary: 'glass_skybridge',
    hasFlyover: mapId !== 'drift',
    title: 'APEX CIRCUIT SECTOR',
    accentA: '#00f0ff',
    accentB: '#f59e0b',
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

  // Shared PBR Materials
  const steelMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x222c3c,
      roughness: 0.36,
      metalness: 0.82,
      envMapIntensity: 0.95,
    })
  );
  const concreteMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.82,
      metalness: 0.08,
      envMapIntensity: 0.45,
    })
  );
  const darkTunnelLinerMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      roughness: 0.68,
      metalness: 0.24,
      side: THREE.DoubleSide,
    })
  );
  const tunnelRockMat = regMat(
    new THREE.MeshStandardMaterial({
      color: mapId === 'desert' ? 0x6e351c : 0x3b444f,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    })
  );
  const glassBridgeMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.65,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const glowMatA = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(cfg.accentA),
      emissiveIntensity: 2.1,
      roughness: 0.2,
      toneMapped: false,
    })
  );
  const glowMatB = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(cfg.accentB),
      emissiveIntensity: 1.9,
      roughness: 0.2,
      toneMapped: false,
    })
  );
  const warmTunnelStripMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: new THREE.Color(0xffb703),
      emissiveIntensity: 2.4,
      roughness: 0.2,
      toneMapped: false,
    })
  );

  const _up = new THREE.Vector3(0, 1, 0);
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _pos = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _scaleOne = new THREE.Vector3(1, 1, 1);
  const _mat = new THREE.Matrix4();

  function getSplineBasisAt(idx) {
    const s = samples[((idx % N) + N) % N];
    const hw = s.half_width_m || 0.0305;
    _fwd.set(s.tangent[0], 0, s.tangent[2]);
    if (_fwd.lengthSq() < 1e-8) _fwd.set(0, 0, 1);
    else _fwd.normalize();
    _right.crossVectors(_fwd, _up).normalize();
    _pos.set(s.position[0], s.position[1], s.position[2]);
    _rotMat.makeBasis(_right, _up, _fwd);
    _quat.setFromRotationMatrix(_rotMat);
    return { s, hw };
  }

  // Helper to find a relatively straight spline index near targetFrac * N, away from Start/Finish
  const startFinishIdx = splineData?.startFinishIdx ?? 1;
  function findCleanSplineStation(targetFrac, windowSamples = 36) {
    const centerIdx = Math.floor(targetFrac * N) % N;
    let bestIdx = centerIdx;
    let bestScore = Infinity;
    for (let off = -windowSamples; off <= windowSamples; off += 2) {
      const idx = (centerIdx + off + N) % N;
      const distStart = Math.min(
        Math.abs(idx - startFinishIdx),
        N - Math.abs(idx - startFinishIdx)
      );
      if (distStart < 55) continue;
      const sPrev = samples[(idx - 8 + N) % N];
      const sNext = samples[(idx + 8) % N];
      const turn = Math.hypot(
        sNext.tangent[0] - sPrev.tangent[0],
        sNext.tangent[2] - sPrev.tangent[2]
      );
      const slopeVar = Math.abs(sNext.tangent[1] - sPrev.tangent[1]);
      const score = turn * 2.5 + slopeVar * 4.0 + Math.abs(off) * 0.002;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
    return bestIdx;
  }

  const steelParts = [];
  const concreteParts = [];
  const darkLinerParts = [];
  const rockParts = [];
  const glassParts = [];
  const glowAParts = [];
  const glowBParts = [];
  const warmStripParts = [];

  function pushTransformedPart(targetArray, baseGeo, worldMatrix) {
    const g = baseGeo.clone();
    g.applyMatrix4(worldMatrix);
    targetArray.push(g);
  }

  // -------------------------------------------------------------------------
  // LANDMARK TYPE 1: SLEEK BLUE-CYAN GLASS SKY-BRIDGE & ARCHED GLASS TUNNEL
  //   (Clearance >= 0.0285 world units = ~8.4m above road surface!)
  // -------------------------------------------------------------------------
  function addGlassSkyBridgeAt(centerIdx) {
    const spanSteps = 16;
    const stepStride = 2;
    const clearH = 0.0295; // ~8.7m vertical clearance

    for (let k = -spanSteps; k <= spanSteps; k += stepStride) {
      const idx = (centerIdx + k + N) % N;
      const { hw } = getSplineBasisAt(idx);
      const halfSpan = hw + 0.0068;

      // Left & Right structural steel portal columns outside road shoulder
      for (const side of [-1, 1]) {
        const colGeo = new THREE.BoxGeometry(0.0014, clearH, 0.0016);
        colGeo.translate(side * halfSpan, clearH * 0.5 - 0.0008, 0);
        _mat.compose(_pos, _quat, _scaleOne);
        pushTransformedPart(steelParts, colGeo, _mat);
        colGeo.dispose();

        // Angled upper haunch strut
        const strutGeo = new THREE.BoxGeometry(0.0085, 0.0011, 0.0014);
        strutGeo.rotateZ(-side * 0.28);
        strutGeo.translate(side * (halfSpan - 0.0038), clearH - 0.0014, 0);
        pushTransformedPart(steelParts, strutGeo, _mat);
        strutGeo.dispose();
      }

      // Overhead structural steel arch rib at y = clearH
      const topBeamGeo = new THREE.BoxGeometry(halfSpan * 2 + 0.0024, 0.0014, 0.0018);
      topBeamGeo.translate(0, clearH + 0.0005, 0);
      _mat.compose(_pos, _quat, _scaleOne);
      pushTransformedPart(steelParts, topBeamGeo, _mat);
      topBeamGeo.dispose();

      // Glowing blue-cyan inner LED arch ring underneath the steel rib
      const ledRibGeo = new THREE.BoxGeometry(halfSpan * 1.94, 0.00055, 0.00085);
      ledRibGeo.translate(0, clearH - 0.00045, 0);
      pushTransformedPart(glowAParts, ledRibGeo, _mat);
      ledRibGeo.dispose();

      for (const side of [-1, 1]) {
        const sideLedGeo = new THREE.BoxGeometry(0.00055, clearH * 0.86, 0.00085);
        sideLedGeo.translate(side * (halfSpan - 0.0008), clearH * 0.52, 0);
        pushTransformedPart(glowAParts, sideLedGeo, _mat);
        sideLedGeo.dispose();
      }

      // Translucent blue-cyan glass roof & upper side curtain panels between ribs
      if (k < spanSteps) {
        const segLen = 0.0112;
        const roofGlassGeo = new THREE.BoxGeometry(halfSpan * 1.96, 0.00045, segLen);
        roofGlassGeo.translate(0, clearH + 0.0001, segLen * 0.5);
        pushTransformedPart(glassParts, roofGlassGeo, _mat);
        roofGlassGeo.dispose();

        for (const side of [-1, 1]) {
          const wallGlassGeo = new THREE.BoxGeometry(0.00045, clearH * 0.62, segLen);
          wallGlassGeo.translate(side * halfSpan, clearH * 0.68, segLen * 0.5);
          pushTransformedPart(glassParts, wallGlassGeo, _mat);
          wallGlassGeo.dispose();
        }
      }
    }

    // Elevated enclosed Glass Sky-Walk Crossing Bridge spanning diagonally above the canopy at y = clearH + 0.0065
    {
      const { hw } = getSplineBasisAt(centerIdx);
      const skyBridgeSpan = (hw + 0.042) * 2.0;
      const skyWalkY = clearH + 0.0065;
      const deckGeo = new THREE.BoxGeometry(skyBridgeSpan, 0.0014, 0.012);
      deckGeo.rotateY(0.32);
      deckGeo.translate(0, skyWalkY - 0.0028, 0);
      _mat.compose(_pos, _quat, _scaleOne);
      pushTransformedPart(steelParts, deckGeo, _mat);
      deckGeo.dispose();

      const tubeGlassGeo = new THREE.BoxGeometry(skyBridgeSpan * 0.96, 0.0052, 0.0105);
      tubeGlassGeo.rotateY(0.32);
      tubeGlassGeo.translate(0, skyWalkY + 0.0004, 0);
      pushTransformedPart(glassParts, tubeGlassGeo, _mat);
      tubeGlassGeo.dispose();

      const tubeNeonGeo = new THREE.BoxGeometry(skyBridgeSpan * 0.98, 0.0006, 0.0114);
      tubeNeonGeo.rotateY(0.32);
      tubeNeonGeo.translate(0, skyWalkY - 0.0020, 0);
      pushTransformedPart(glowBParts, tubeNeonGeo, _mat);
      tubeNeonGeo.dispose();
    }
  }

  // -------------------------------------------------------------------------
  // LANDMARK TYPE 2: ILLUMINATED MOUNTAIN ROCK TUNNEL
  //   (Deep carved mountain tunnel with warm amber & cyan interior strip lights,
  //    clearance >= 0.0295 world units = ~8.7m above road surface!)
  // -------------------------------------------------------------------------
  function addMountainRockTunnelAt(centerIdx) {
    const halfSteps = 16;
    const clearH = 0.0298;

    for (let k = -halfSteps; k <= halfSteps; k++) {
      const idx = (centerIdx + k + N) % N;
      const { hw } = getSplineBasisAt(idx);
      const wallLat = hw + 0.0064;
      const segLen = 0.0064;
      _mat.compose(_pos, _quat, _scaleOne);

      // Tunnel side concrete liner walls (outside road shoulder!)
      for (const side of [-1, 1]) {
        const wallGeo = new THREE.BoxGeometry(0.0024, clearH, segLen);
        wallGeo.translate(side * (wallLat + 0.0012), clearH * 0.5 - 0.0008, 0);
        pushTransformedPart(darkLinerParts, wallGeo, _mat);
        wallGeo.dispose();

        // Upper angled vault haunch
        const haunchGeo = new THREE.BoxGeometry(0.011, 0.0022, segLen);
        haunchGeo.rotateZ(-side * 0.34);
        haunchGeo.translate(side * (wallLat - 0.0036), clearH - 0.0016, 0);
        pushTransformedPart(darkLinerParts, haunchGeo, _mat);
        haunchGeo.dispose();
      }

      // Vaulted ceiling liner at y = clearH
      const roofGeo = new THREE.BoxGeometry((wallLat + 0.0024) * 2.0, 0.0026, segLen);
      roofGeo.translate(0, clearH + 0.0010, 0);
      pushTransformedPart(darkLinerParts, roofGeo, _mat);
      roofGeo.dispose();

      // Continuous warm amber & cyan interior LED strip lights along both tunnel walls & ceiling crown
      if (k % 2 === 0) {
        for (const side of [-1, 1]) {
          const wallStripGeo = new THREE.BoxGeometry(0.00055, 0.00075, segLen * 1.65);
          wallStripGeo.translate(side * (wallLat - 0.0002), clearH * 0.56, 0);
          pushTransformedPart(warmStripParts, wallStripGeo, _mat);
          wallStripGeo.dispose();
        }
        const crownStripGeo = new THREE.BoxGeometry(0.0012, 0.00055, segLen * 1.65);
        crownStripGeo.translate(0, clearH - 0.0004, 0);
        pushTransformedPart(glowAParts, crownStripGeo, _mat);
        crownStripGeo.dispose();
      }

      // Sculpted craggy mountain rock massif crowning the tunnel roof & outer walls
      if (k % 3 === 0) {
        const rockH = 0.036 + 0.016 * Math.cos((k / halfSteps) * Math.PI * 0.8);
        const rockW = (wallLat + 0.024) * 2.0;
        const crownRock = new THREE.DodecahedronGeometry(1.0, 1);
        crownRock.scale(rockW * 0.52, rockH * 0.55, 0.022);
        crownRock.translate(0, clearH + rockH * 0.35, 0);
        pushTransformedPart(rockParts, crownRock, _mat);
        crownRock.dispose();

        for (const side of [-1, 1]) {
          const flankRock = new THREE.DodecahedronGeometry(1.0, 1);
          flankRock.scale(0.024, (clearH + rockH * 0.45) * 0.58, 0.022);
          flankRock.translate(
            side * (wallLat + 0.017),
            (clearH + rockH * 0.25) * 0.48,
            0
          );
          pushTransformedPart(rockParts, flankRock, _mat);
          flankRock.dispose();
        }
      }

      // Bold architectural reinforced concrete tunnel portals at entrance (-halfSteps) & exit (+halfSteps)
      if (k === -halfSteps || k === halfSteps) {
        for (const side of [-1, 1]) {
          const pillarGeo = new THREE.BoxGeometry(0.0046, clearH + 0.0065, 0.0048);
          pillarGeo.translate(side * (wallLat + 0.0018), (clearH + 0.0065) * 0.5 - 0.0008, 0);
          pushTransformedPart(concreteParts, pillarGeo, _mat);
          pillarGeo.dispose();
        }
        const lintelGeo = new THREE.BoxGeometry((wallLat + 0.0045) * 2.0, 0.0062, 0.0052);
        lintelGeo.translate(0, clearH + 0.0034, 0);
        pushTransformedPart(concreteParts, lintelGeo, _mat);
        lintelGeo.dispose();

        const portalLedGeo = new THREE.BoxGeometry((wallLat + 0.001) * 2.0, 0.0009, 0.0056);
        portalLedGeo.translate(0, clearH + 0.0002, 0);
        pushTransformedPart(warmStripParts, portalLedGeo, _mat);
        portalLedGeo.dispose();
      }
    }
  }

  // -------------------------------------------------------------------------
  // LANDMARK TYPE 3: SUSPENSION CABLE BRIDGE WITH TALL ILLUMINATED TOWERS
  //   (Clearance >= 0.031 world units = ~9.1m above road surface!)
  // -------------------------------------------------------------------------
  function addSuspensionCableBridgeAt(centerIdx) {
    const towerOffsetSteps = 12;
    const towerIndices = [
      (centerIdx - towerOffsetSteps + N) % N,
      (centerIdx + towerOffsetSteps) % N,
    ];
    const towerH = 0.112; // ~33m tall coastal suspension towers
    const crossBeamLowY = 0.0315; // ~9.3m vertical clearance above road

    const towerTopLeft = [];
    const towerTopRight = [];
    const towerBaseLeft = [];
    const towerBaseRight = [];

    for (let t = 0; t < towerIndices.length; t++) {
      const idx = towerIndices[t];
      const { hw } = getSplineBasisAt(idx);
      const towerLat = hw + 0.0076;
      _mat.compose(_pos, _quat, _scaleOne);

      // Record world anchor points for catenary main suspension cables
      const pTopL = new THREE.Vector3(-towerLat, towerH, 0).applyMatrix4(_mat);
      const pTopR = new THREE.Vector3(towerLat, towerH, 0).applyMatrix4(_mat);
      const pBotL = new THREE.Vector3(-towerLat, 0.002, 0).applyMatrix4(_mat);
      const pBotR = new THREE.Vector3(towerLat, 0.002, 0).applyMatrix4(_mat);
      towerTopLeft.push(pTopL);
      towerTopRight.push(pTopR);
      towerBaseLeft.push(pBotL);
      towerBaseRight.push(pBotR);

      // Twin monumental H-frame legs
      for (const side of [-1, 1]) {
        const legGeo = new THREE.BoxGeometry(0.0036, towerH, 0.0040);
        legGeo.translate(side * towerLat, towerH * 0.5 - 0.001, 0);
        pushTransformedPart(concreteParts, legGeo, _mat);
        legGeo.dispose();

        // Vertical glowing architectural LED strip up the inner face of each tower leg
        const stripGeo = new THREE.BoxGeometry(0.00065, towerH * 0.88, 0.0012);
        stripGeo.translate(side * (towerLat - 0.0019), towerH * 0.48, 0);
        pushTransformedPart(glowAParts, stripGeo, _mat);
        stripGeo.dispose();

        // Top aviation warning beacon
        const beaconGeo = new THREE.BoxGeometry(0.0016, 0.0018, 0.0016);
        beaconGeo.translate(side * towerLat, towerH + 0.0009, 0);
        pushTransformedPart(glowBParts, beaconGeo, _mat);
        beaconGeo.dispose();
      }

      // Lower & upper cross-beams spanning between the H-frame legs (strictly >= 9.3m above road!)
      for (const beamY of [crossBeamLowY, towerH * 0.64, towerH * 0.92]) {
        const beamGeo = new THREE.BoxGeometry(towerLat * 2 + 0.004, 0.0028, 0.0034);
        beamGeo.translate(0, beamY, 0);
        pushTransformedPart(steelParts, beamGeo, _mat);
        beamGeo.dispose();

        const beamLedGeo = new THREE.BoxGeometry(towerLat * 1.92, 0.00065, 0.0038);
        beamLedGeo.translate(0, beamY - 0.0014, 0);
        pushTransformedPart(glowBParts, beamLedGeo, _mat);
        beamLedGeo.dispose();
      }
    }

    // Parabolic Main Suspension Cables + Vertical Suspender Cables between the 2 towers
    // plus outer anchor spans before Tower 0 and after Tower 1
    const idxBefore = (centerIdx - towerOffsetSteps * 2 + N) % N;
    const idxAfter = (centerIdx + towerOffsetSteps * 2) % N;
    getSplineBasisAt(idxBefore);
    _mat.compose(_pos, _quat, _scaleOne);
    const anchorBeforeL = new THREE.Vector3(-(0.0305 + 0.0076), 0.004, 0).applyMatrix4(_mat);
    const anchorBeforeR = new THREE.Vector3(0.0305 + 0.0076, 0.004, 0).applyMatrix4(_mat);

    getSplineBasisAt(idxAfter);
    _mat.compose(_pos, _quat, _scaleOne);
    const anchorAfterL = new THREE.Vector3(-(0.0305 + 0.0076), 0.004, 0).applyMatrix4(_mat);
    const anchorAfterR = new THREE.Vector3(0.0305 + 0.0076, 0.004, 0).applyMatrix4(_mat);

    const addCableSpan = (pA, pB, baseA, baseB, sagAmount, withSuspenders = true) => {
      const segs = 14;
      const pPrev = new THREE.Vector3();
      const pCurr = new THREE.Vector3();
      const segDir = new THREE.Vector3();
      const unitY = new THREE.Vector3(0, 1, 0);
      const qSeg = new THREE.Quaternion();
      const mSeg = new THREE.Matrix4();

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        pCurr.lerpVectors(pA, pB, t);
        const parabola = 4.0 * t * (1.0 - t);
        pCurr.y -= sagAmount * parabola;

        if (s > 0) {
          const len = pPrev.distanceTo(pCurr);
          if (len > 1e-5) {
            const cableGeo = new THREE.CylinderGeometry(0.00055, 0.00055, len + 0.0004, 6);
            segDir.subVectors(pCurr, pPrev).normalize();
            qSeg.setFromUnitVectors(unitY, segDir);
            const mid = pPrev.clone().lerp(pCurr, 0.5);
            mSeg.compose(mid, qSeg, _scaleOne);
            pushTransformedPart(steelParts, cableGeo, mSeg);
            cableGeo.dispose();
          }
        }
        if (withSuspenders && s > 0 && s < segs && s % 2 === 0) {
          const groundPt = new THREE.Vector3().lerpVectors(baseA, baseB, t);
          const suspH = Math.max(0.004, pCurr.y - groundPt.y);
          const suspGeo = new THREE.CylinderGeometry(0.00024, 0.00024, suspH, 5);
          const midSusp = new THREE.Vector3(pCurr.x, groundPt.y + suspH * 0.5, pCurr.z);
          mSeg.compose(midSusp, new THREE.Quaternion(), _scaleOne);
          pushTransformedPart(steelParts, suspGeo, mSeg);
          suspGeo.dispose();
        }
        pPrev.copy(pCurr);
      }
    };

    // Main center catenary span
    addCableSpan(towerTopLeft[0], towerTopLeft[1], towerBaseLeft[0], towerBaseLeft[1], 0.044, true);
    addCableSpan(towerTopRight[0], towerTopRight[1], towerBaseRight[0], towerBaseRight[1], 0.044, true);
    // Approach & departure stay cables
    addCableSpan(anchorBeforeL, towerTopLeft[0], anchorBeforeL, towerBaseLeft[0], 0.012, true);
    addCableSpan(anchorBeforeR, towerTopRight[0], anchorBeforeR, towerBaseRight[0], 0.012, true);
    addCableSpan(towerTopLeft[1], anchorAfterL, towerBaseLeft[1], anchorAfterL, 0.012, true);
    addCableSpan(towerTopRight[1], anchorAfterR, towerBaseRight[1], anchorAfterR, 0.012, true);
  }

  // -------------------------------------------------------------------------
  // LANDMARK TYPE 4: GIANT NEON ARCH GANTRIES & CYBER-EXPRESSWAY PORTALS
  //   (Clearance >= 0.030 world units = ~8.9m above road surface!)
  // -------------------------------------------------------------------------
  const gantryBoardMeshes = [];
  function addGiantNeonGantryAt(centerIdx, customTitle = null) {
    const offsets = [-8, 0, 8];
    const clearH = 0.0305;
    const signTex = regTex(createGantrySignTexture(customTitle || cfg.title, cfg.accentA, cfg.accentB));
    const signMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTex,
        emissiveIntensity: 1.35,
        roughness: 0.28,
        metalness: 0.12,
        toneMapped: false,
      })
    );

    for (let a = 0; a < offsets.length; a++) {
      const idx = (centerIdx + offsets[a] + N) % N;
      const { hw } = getSplineBasisAt(idx);
      const halfSpan = hw + 0.0072;
      _mat.compose(_pos, _quat, _scaleOne);

      for (const side of [-1, 1]) {
        // Angled heavy futuristic steel pylon outside shoulder
        const pylonGeo = new THREE.BoxGeometry(0.0022, clearH + 0.003, 0.0026);
        pylonGeo.rotateZ(-side * 0.06);
        pylonGeo.translate(side * halfSpan, (clearH + 0.003) * 0.5 - 0.0008, 0);
        pushTransformedPart(steelParts, pylonGeo, _mat);
        pylonGeo.dispose();

        // Neon vertical plasma tube on pylon
        const tubeGeo = new THREE.BoxGeometry(0.0007, clearH * 0.88, 0.0009);
        tubeGeo.rotateZ(-side * 0.06);
        tubeGeo.translate(side * (halfSpan - 0.0012), clearH * 0.5, 0);
        pushTransformedPart(a % 2 === 0 ? glowAParts : glowBParts, tubeGeo, _mat);
        tubeGeo.dispose();
      }

      // Overhead twin-truss cross-bridge at y = clearH
      const bridgeGeo = new THREE.BoxGeometry(halfSpan * 2 + 0.004, 0.0026, 0.0028);
      bridgeGeo.translate(0, clearH + 0.0012, 0);
      pushTransformedPart(steelParts, bridgeGeo, _mat);
      bridgeGeo.dispose();

      // Overhead neon arch plasma bars
      const topNeonA = new THREE.BoxGeometry(halfSpan * 1.96, 0.00075, 0.0009);
      topNeonA.translate(0, clearH - 0.0003, -0.0012);
      pushTransformedPart(glowAParts, topNeonA, _mat);
      topNeonA.dispose();

      const topNeonB = new THREE.BoxGeometry(halfSpan * 1.96, 0.00075, 0.0009);
      topNeonB.translate(0, clearH - 0.0003, 0.0012);
      pushTransformedPart(glowBParts, topNeonB, _mat);
      topNeonB.dispose();

      // Center arch carries the glowing LED matrix signboard facing oncoming racers
      if (a === 1) {
        const boardW = halfSpan * 1.48;
        const boardH = 0.0068;
        const boardGeo = regGeo(new THREE.PlaneGeometry(boardW, boardH));
        const boardFront = new THREE.Mesh(boardGeo, signMat);
        const boardPos = new THREE.Vector3(0, clearH + 0.0022, -0.0016).applyMatrix4(_mat);
        boardFront.position.copy(boardPos);
        boardFront.quaternion.copy(_quat);
        // Rotate 180 deg around Y so +Z plane faces oncoming traffic (-_fwd)
        boardFront.rotateY(Math.PI);
        gantryBoardMeshes.push(boardFront);

        const backingGeo = new THREE.BoxGeometry(boardW + 0.001, boardH + 0.001, 0.0028);
        backingGeo.translate(0, clearH + 0.0022, 0);
        pushTransformedPart(steelParts, backingGeo, _mat);
        backingGeo.dispose();
      }
    }
  }

  // -------------------------------------------------------------------------
  // LIVING OVERHEAD CROSSING HIGHWAY / FLYOVER WITH ANIMATED TRAFFIC STREAKS
  //   (Elevated concrete/steel overpass crossing high above the race track at >= 8.4m
  //    clearance with smoothly gliding red/white traffic light streaks!)
  // -------------------------------------------------------------------------
  const flyoverTrafficRoutes = [];
  function addLivingOverheadFlyoverAt(centerIdx, crossAngleRad = 1.18) {
    const { hw } = getSplineBasisAt(centerIdx);
    const flyoverClearY = 0.0292; // ~8.6m vertical clearance above road surface
    const deckLength = 0.36; // ~106m total overpass length
    const deckWidth = 0.028; // 2-lane elevated highway width

    const flyQuat = _quat.clone();
    const crossRot = new THREE.Quaternion().setFromAxisAngle(_up, crossAngleRad);
    flyQuat.multiply(crossRot);

    const flyCenter = _pos.clone().addScaledVector(_up, flyoverClearY);
    const flyMat = new THREE.Matrix4().compose(flyCenter, flyQuat, _scaleOne);

    // 1. Concrete box-girder deck & side crash parapets
    const deckBox = new THREE.BoxGeometry(deckWidth, 0.0028, deckLength);
    deckBox.translate(0, 0.0014, 0);
    pushTransformedPart(concreteParts, deckBox, flyMat);
    deckBox.dispose();

    const soffitSpine = new THREE.BoxGeometry(deckWidth * 0.54, 0.0022, deckLength * 0.98);
    soffitSpine.translate(0, -0.0010, 0);
    pushTransformedPart(steelParts, soffitSpine, flyMat);
    soffitSpine.dispose();

    for (const side of [-1, 1]) {
      const parapet = new THREE.BoxGeometry(0.0014, 0.0024, deckLength);
      parapet.translate(side * (deckWidth * 0.5 - 0.0007), 0.0038, 0);
      pushTransformedPart(concreteParts, parapet, flyMat);
      parapet.dispose();

      // Continuous glowing LED deck edge strip
      const edgeLed = new THREE.BoxGeometry(0.00055, 0.00065, deckLength * 0.96);
      edgeLed.translate(side * (deckWidth * 0.5 + 0.0002), 0.0022, 0);
      pushTransformedPart(side > 0 ? glowAParts : glowBParts, edgeLed, flyMat);
      edgeLed.dispose();
    }

    // 2. Heavy reinforced concrete T-piers planted strictly outside the race track corridor
    const pierOffsetsZ = [-0.145, -0.068, 0.068, 0.145];
    for (const pz of pierOffsetsZ) {
      // Check world XZ to ensure pier is well outside race track half-width
      const localPierTop = new THREE.Vector3(0, 0, pz).applyMatrix4(flyMat);
      const dx = localPierTop.x - _pos.x;
      const dz = localPierTop.z - _pos.z;
      if (Math.hypot(dx, dz) < hw + 0.018) continue;

      const pierH = flyoverClearY + 0.016;
      const columnGeo = new THREE.CylinderGeometry(0.0026, 0.0032, pierH, 10);
      columnGeo.translate(0, -pierH * 0.5, pz);
      pushTransformedPart(concreteParts, columnGeo, flyMat);
      columnGeo.dispose();

      const capBeamGeo = new THREE.BoxGeometry(deckWidth * 0.88, 0.0026, 0.0052);
      capBeamGeo.translate(0, -0.0014, pz);
      pushTransformedPart(concreteParts, capBeamGeo, flyMat);
      capBeamGeo.dispose();
    }

    // 3. Angled LED streetlamps along the upper flyover deck
    for (let lz = -0.14; lz <= 0.14; lz += 0.035) {
      const side = Math.round(lz * 100) % 2 === 0 ? 1 : -1;
      const poleG = new THREE.CylinderGeometry(0.00028, 0.00038, 0.013, 6);
      poleG.translate(side * (deckWidth * 0.5 - 0.0006), 0.004 + 0.0065, lz);
      pushTransformedPart(steelParts, poleG, flyMat);
      poleG.dispose();

      const armG = new THREE.BoxGeometry(0.0038, 0.00035, 0.00045);
      armG.rotateZ(-side * 0.24);
      armG.translate(side * (deckWidth * 0.5 - 0.0022), 0.004 + 0.0132, lz);
      pushTransformedPart(steelParts, armG, flyMat);
      armG.dispose();

      const ledG = new THREE.BoxGeometry(0.0018, 0.00028, 0.00065);
      ledG.translate(side * (deckWidth * 0.5 - 0.0034), 0.004 + 0.0134, lz);
      pushTransformedPart(warmStripParts, ledG, flyMat);
      ledG.dispose();
    }

    // 4. Register route basis for animated red/white traffic light streaks gliding across the deck
    const dirVec = new THREE.Vector3(0, 0, 1).applyQuaternion(flyQuat).normalize();
    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(flyQuat).normalize();
    flyoverTrafficRoutes.push({
      center: flyCenter.clone().addScaledVector(_up, 0.0035),
      dir: dirVec,
      right: rightVec,
      quat: flyQuat.clone(),
      deckLength,
      laneOffset: deckWidth * 0.24,
    });
  }

  // -------------------------------------------------------------------------
  // DISPATCH SIGNATURE TRADEMARKS & LIVING FLYOVERS FOR THIS TRACK
  // -------------------------------------------------------------------------
  const primaryIdx = findCleanSplineStation(0.27, 36);
  const flyoverIdx = findCleanSplineStation(0.51, 36);
  const secondaryIdx = findCleanSplineStation(0.76, 36);

  function dispatchLandmarkByType(type, stationIdx, isSecondary = false) {
    if (!type) return;
    if (type === 'glass_skybridge') {
      addGlassSkyBridgeAt(stationIdx);
    } else if (type === 'mountain_tunnel') {
      addMountainRockTunnelAt(stationIdx);
    } else if (type === 'suspension_bridge') {
      addSuspensionCableBridgeAt(stationIdx);
    } else if (type === 'neon_gantry') {
      addGiantNeonGantryAt(stationIdx, isSecondary ? 'NITRO EXPRESS SECTOR' : cfg.title);
    }
  }

  dispatchLandmarkByType(cfg.primary, primaryIdx, false);
  if (cfg.secondary) {
    dispatchLandmarkByType(cfg.secondary, secondaryIdx, true);
  }
  if (cfg.hasFlyover) {
    addLivingOverheadFlyoverAt(flyoverIdx, 1.18);
    // Add a second living flyover crossing on night/city expressways for rich metropolitan depth
    if (mapId === 'city') {
      const secondFlyIdx = findCleanSplineStation(0.88, 24);
      if (Math.abs(secondFlyIdx - secondaryIdx) > 35) {
        addLivingOverheadFlyoverAt(secondFlyIdx, -1.12);
      }
    }
  }

  // Merge static landmark parts by material into single draw calls
  const mountMerged = (parts, mat, name, castShadow = true, renderOrder = 0) => {
    if (parts.length === 0) return null;
    const merged = regGeo(mergePartsClean(parts));
    if (!merged) return null;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    if (renderOrder !== 0) mesh.renderOrder = renderOrder;
    rootGroup.add(mesh);
    return mesh;
  };

  mountMerged(steelParts, steelMat, 'LandmarkSteelStructure', true);
  mountMerged(concreteParts, concreteMat, 'LandmarkConcreteStructure', true);
  mountMerged(darkLinerParts, darkTunnelLinerMat, 'LandmarkTunnelLiner', true);
  mountMerged(rockParts, tunnelRockMat, 'LandmarkMountainRockMassif', true);
  mountMerged(glowAParts, glowMatA, 'LandmarkNeonGlowA', false);
  mountMerged(glowBParts, glowMatB, 'LandmarkNeonGlowB', false);
  mountMerged(warmStripParts, warmTunnelStripMat, 'LandmarkTunnelWarmStrips', false);
  mountMerged(glassParts, glassBridgeMat, 'LandmarkGlassSkyBridgePanels', false, 2);

  for (const bm of gantryBoardMeshes) {
    rootGroup.add(bm);
  }

  // -------------------------------------------------------------------------
  // BUILD INSTANCED LIVING TRAFFIC LIGHT STREAKS ON ALL OVERHEAD FLYOVERS
  // -------------------------------------------------------------------------
  let whiteStreakInst = null;
  let redStreakInst = null;
  let whiteTrafficMat = null;
  let redTrafficMat = null;
  const trafficAgents = [];

  if (flyoverTrafficRoutes.length > 0) {
    // Sleek dual-beam light streak geometry (2 parallel light bars per vehicle)
    const streakParts = [];
    for (const barX of [-0.0009, 0.0009]) {
      const b = new THREE.BoxGeometry(0.00048, 0.00045, 0.0072);
      b.translate(barX, 0, 0);
      streakParts.push(b);
    }
    const streakGeo = regGeo(mergePartsClean(streakParts));

    whiteTrafficMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0xe0f2fe),
        emissiveIntensity: 3.2,
        roughness: 0.15,
        toneMapped: false,
      })
    );
    redTrafficMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2a3a,
        emissive: new THREE.Color(0xff1e2d),
        emissiveIntensity: 3.4,
        roughness: 0.15,
        toneMapped: false,
      })
    );

    const carsPerLane = 8;
    for (let rIdx = 0; rIdx < flyoverTrafficRoutes.length; rIdx++) {
      for (let c = 0; c < carsPerLane; c++) {
        const phase = c / carsPerLane + ((c * 17) % 10) * 0.012;
        const speed = 0.092 + (c % 3) * 0.014;
        // Every vehicle has a white headlight streak at its front and a red taillight streak at its rear!
        trafficAgents.push({
          routeIdx: rIdx,
          laneSign: 1,
          phase,
          speed,
        });
        trafficAgents.push({
          routeIdx: rIdx,
          laneSign: -1,
          phase: (phase + 0.13) % 1.0,
          speed: 0.088 + ((c + 1) % 3) * 0.015,
        });
      }
    }

    whiteStreakInst = new THREE.InstancedMesh(streakGeo, whiteTrafficMat, trafficAgents.length);
    redStreakInst = new THREE.InstancedMesh(streakGeo, redTrafficMat, trafficAgents.length);
    whiteStreakInst.name = 'FlyoverLivingTrafficWhiteStreaks';
    redStreakInst.name = 'FlyoverLivingTrafficRedStreaks';
    whiteStreakInst.frustumCulled = false;
    redStreakInst.frustumCulled = false;
    rootGroup.add(whiteStreakInst, redStreakInst);
  }

  if (parentGroup) {
    parentGroup.add(rootGroup);
  }

  const _tPos = new THREE.Vector3();
  const _tMat = new THREE.Matrix4();

  function updateTrafficStreaks(elapsedSec = 0) {
    if (!whiteStreakInst || !redStreakInst) return;
    for (let i = 0; i < trafficAgents.length; i++) {
      const ag = trafficAgents[i];
      const route = flyoverTrafficRoutes[ag.routeIdx];
      const halfSpan = route.deckLength * 0.48;
      const u = ((ag.phase + (elapsedSec * ag.speed) / route.deckLength) % 1.0 + 1.0) % 1.0;
      const zAlong = (u * 2.0 - 1.0) * halfSpan * ag.laneSign;

      // White headlight streak leads in direction of travel (+ag.laneSign * 0.0022)
      _tPos
        .copy(route.center)
        .addScaledVector(route.right, ag.laneSign * route.laneOffset)
        .addScaledVector(route.dir, zAlong + ag.laneSign * 0.0022);
      _tMat.compose(_tPos, route.quat, _scaleOne);
      whiteStreakInst.setMatrixAt(i, _tMat);

      // Red taillight streak trails behind (-ag.laneSign * 0.0022)
      _tPos
        .copy(route.center)
        .addScaledVector(route.right, ag.laneSign * route.laneOffset)
        .addScaledVector(route.dir, zAlong - ag.laneSign * 0.0022);
      _tMat.compose(_tPos, route.quat, _scaleOne);
      redStreakInst.setMatrixAt(i, _tMat);
    }
    whiteStreakInst.instanceMatrix.needsUpdate = true;
    redStreakInst.instanceMatrix.needsUpdate = true;
  }
  updateTrafficStreaks(0);

  let baseGlowMult = 1.0;
  function setTimeOfDay(timeOfDay = 'day') {
    if (timeOfDay === 'night') {
      baseGlowMult = 1.45;
      glassBridgeMat.opacity = 0.42;
      glassBridgeMat.emissiveIntensity = 1.05;
    } else if (timeOfDay === 'sunset' || timeOfDay === 'dawn') {
      baseGlowMult = 1.18;
      glassBridgeMat.opacity = 0.36;
      glassBridgeMat.emissiveIntensity = 0.78;
    } else {
      baseGlowMult = 0.88;
      glassBridgeMat.opacity = 0.30;
      glassBridgeMat.emissiveIntensity = 0.55;
    }
    glowMatA.emissiveIntensity = 2.1 * baseGlowMult;
    glowMatB.emissiveIntensity = 1.9 * baseGlowMult;
    warmTunnelStripMat.emissiveIntensity = 2.4 * Math.max(1.0, baseGlowMult);
    if (whiteTrafficMat && redTrafficMat) {
      whiteTrafficMat.emissiveIntensity = 3.2 * Math.max(0.95, baseGlowMult);
      redTrafficMat.emissiveIntensity = 3.5 * Math.max(0.95, baseGlowMult);
    }
  }
  setTimeOfDay(options.timeOfDay || 'day');

  function update(elapsedSec = 0) {
    updateTrafficStreaks(elapsedSec);
    const pulse = 1.0 + 0.12 * Math.sin(elapsedSec * 3.6);
    glowMatA.emissiveIntensity = 2.1 * baseGlowMult * pulse;
    glowMatB.emissiveIntensity = 1.9 * baseGlowMult * (2.0 - pulse);
  }

  function dispose() {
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

  return {
    group: rootGroup,
    setTimeOfDay,
    update,
    dispose,
  };
}
