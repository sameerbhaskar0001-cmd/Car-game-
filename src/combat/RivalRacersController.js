import * as THREE from 'three';
import { createCosmoCarInstance } from '../scene/CosmoCarLoader.js';
import {
  evalSplitGapLaunchRampHeight,
  SPLIT_RAMP_LENGTH_WU,
  WORLD_UNITS_PER_METER,
} from '../scene/SplitRoadSetPieces.js';

/**
 * 3 AI Rival Racers Controller with Adaptive Rubber-Banding, Lane Overtaking,
 * 3D Micro-Kart Visuals, Continuous Distance Ranking, and Vehicle-to-Vehicle Collisions.
 * Zero per-frame GC heap allocations.
 */
export function createRivalRacersController(splineData, scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'RivalRacersRoot';
  scene.add(rootGroup);

  let samples = splineData.samples;
  let N = samples.length;
  let totalLength = splineData.total_length_m || 3.2825;
  let gridSlots = Array.isArray(splineData.gridSlots) ? splineData.gridSlots : [];
  let splitGapConfig = splineData.splitGapConfig || null;

  // Pre-allocated scratch vectors for zero-GC spline interpolation
  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _r0 = new THREE.Vector3();
  const _r1 = new THREE.Vector3();
  const _n0 = new THREE.Vector3();
  const _n1 = new THREE.Vector3();
  const _t0 = new THREE.Vector3();
  const _t1 = new THREE.Vector3();
  const _sampleFrame = {
    pos: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    halfWidth: 0.02287,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
    isOpenSkyEdge: false,
  };
  const _lookAheadFrame = {
    pos: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    halfWidth: 0.02287,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
    isOpenSkyEdge: false,
  };
  const _frontAxleFrame = {
    pos: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    halfWidth: 0.02287,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
    isOpenSkyEdge: false,
  };
  const _rearAxleFrame = {
    pos: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    halfWidth: 0.02287,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
    isOpenSkyEdge: false,
  };
  const _frontAxlePos = new THREE.Vector3();
  const _rearAxlePos = new THREE.Vector3();
  const _wbTangent = new THREE.Vector3();
  const _wbNormal = new THREE.Vector3();
  const RIVAL_WHEELBASE_HALF = 0.0046;

  function samplePoint(sVal, out = _sampleFrame) {
    const wrappedS = ((sVal % totalLength) + totalLength) % totalLength;
    let lo = 0;
    let hi = N - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].arc_length_m <= wrappedS) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    const s0 = samples[lo];
    const s1 = samples[(lo + 1) % N];
    const segLen = Math.max(
      1e-5,
      (lo + 1 === N ? totalLength : s1.arc_length_m) - s0.arc_length_m
    );
    const alpha = THREE.MathUtils.clamp((wrappedS - s0.arc_length_m) / segLen, 0, 1);

    out.pos.copy(_p0.fromArray(s0.position)).lerp(_p1.fromArray(s1.position), alpha);
    out.right
      .copy(_r0.fromArray(s0.right))
      .lerp(_r1.fromArray(s1.right), alpha)
      .normalize();
    out.normal
      .copy(_n0.fromArray(s0.normal))
      .lerp(_n1.fromArray(s1.normal), alpha)
      .normalize();
    out.tangent
      .copy(_t0.fromArray(s0.tangent))
      .lerp(_t1.fromArray(s1.tangent), alpha)
      .normalize();
    out.halfWidth = THREE.MathUtils.lerp(
      s0.half_width_m || 0.03727,
      s1.half_width_m || 0.03727,
      alpha
    );
    out.racingLineOffset = THREE.MathUtils.lerp(
      s0.racing_line_offset_m || 0.0,
      s1.racing_line_offset_m || 0.0,
      alpha
    );
    out.racingLineSpeedFactor = THREE.MathUtils.lerp(
      s0.racing_line_speed_factor || 1.0,
      s1.racing_line_speed_factor || 1.0,
      alpha
    );
    out.hasDirtShoulder =
      !s0.is_drift_glb &&
      !s0.isTunnel &&
      !s0.noDirtShoulder &&
      (s0.viaductFactor || 0) < 0.05 &&
      (s0.bridgeValleyFactor || 0) < 0.05 &&
      s0.landmarkZone !== 'tunnel' &&
      s0.landmarkZone !== 'viaduct' &&
      s0.landmarkZone !== 'bridge';
    out.isRollercoasterCrest = Boolean(s0.isRollercoasterCrest || s1.isRollercoasterCrest);
    out.isSwitchbackChicane = Boolean(s0.isSwitchbackChicane || s1.isSwitchbackChicane);
    out.isOpenSkyEdge = Boolean(s0.isOpenSkyEdge || s1.isOpenSkyEdge);
    return out;
  }

  // -------------------------------------------------------------------------
  // BUILD 5 DISTINCT AAA SUPERCAR AI OPPONENTS (6-CAR STAGGERED 2x3 GRID):
  //   DADDY, KIRA, GHOST, GOKU, ERWIN
  // Every match shuffles all 5 rivals into 5 UNIQUE car models & 5 UNIQUE colors
  // (never matching each other, never matching the player's car, and never
  // repeating the same car or color from the previous match).
  // -------------------------------------------------------------------------
  const RIVAL_CAR_POOL = [
    { id: 'gtr_18', name: 'GTR 18' },
    { id: 'velocity_v12', name: 'VELOCITY' },
    { id: 'hyper_01', name: 'HYPER 01' },
    { id: 'titan_ss_70', name: 'TITAN SS 70' },
    { id: 'lemans_proto', name: 'LE MANS HYPER-X' },
    { id: 'apex_g82', name: 'SHADOW R35' },
    { id: 'razor_f82', name: 'BLAZE M4' },
    { id: 'ferrari', name: 'FURY 458' },
    { id: 'valkyr_aero', name: 'APEX VALKYR' },
    { id: 'solstice_ie', name: 'VIPER GTS' },
    { id: 'silver_arrow', name: 'PHANTOM P1' },
    { id: 'v12_goblin', name: 'VENOM V12' },
    { id: 'scion_gt', name: 'NITRO GT-86' },
  ];
  const RIVAL_CAR_NAME_BY_ID = Object.fromEntries(RIVAL_CAR_POOL.map((c) => [c.id, c.name]));

  const RIVAL_COLOR_PALETTE = [
    '#ef4444', // Crimson Red
    '#06b6d4', // Electric Cyan
    '#a855f7', // Royal Ultraviolet
    '#f59e0b', // Solar Amber
    '#10b981', // Emerald Venom
    '#ec4899', // Hot Magenta
    '#3b82f6', // Cobalt Blue
    '#84cc16', // Acid Lime
    '#f97316', // Blaze Orange
    '#e2e8f0', // Pearl Titanium
    '#14b8a6', // Hyper Teal
    '#eab308', // Championship Gold
  ];

  const RIVAL_CONFIGS = [
    {
      id: 'bot_daddy',
      name: 'DADDY',
      color: '#ef4444',
      paintHex: 0xef4444,
      carId: 'lemans_proto',
      bodyId: 'lemans_proto',
      startGridOffset: 0.125, // Row 1 Left (P1)
      laneOffset: -0.0135,
      baseSpeed: 0.168,
      speedRatio: 0.978,
      personality: 'cornering',
      archetype: 'drifter', // Drift Specialist: wide smoky corner drifts, slightly vulnerable on long straights
    },
    {
      id: 'bot_kira',
      name: 'KIRA',
      color: '#06b6d4',
      paintHex: 0x06b6d4,
      carId: 'apex_g82',
      bodyId: 'apex_g82',
      startGridOffset: 0.102, // Row 1 Right (P2)
      laneOffset: 0.0135,
      baseSpeed: 0.169,
      speedRatio: 0.985,
      personality: 'speed',
      archetype: 'technical_ace', // Clean Technical Ace: tight apex lines & hoards Blue Nitro for late-race pushes
    },
    {
      id: 'bot_ghost',
      name: 'GHOST',
      color: '#a855f7',
      paintHex: 0xa855f7,
      carId: 'razor_f82',
      bodyId: 'razor_f82',
      startGridOffset: 0.078, // Row 2 Left (P3)
      laneOffset: -0.0135,
      baseSpeed: 0.166,
      speedRatio: 0.972,
      personality: 'aggressive',
      archetype: 'aggressor', // Aggressor: telegraphs amber-red side flash then lunges to side-swipe when alongside
    },
    {
      id: 'bot_goku',
      name: 'GOKU',
      color: '#f59e0b',
      paintHex: 0xf59e0b,
      carId: 'ferrari',
      bodyId: 'ferrari',
      startGridOffset: 0.054, // Row 2 Right (P4)
      laneOffset: 0.0135,
      baseSpeed: 0.164,
      speedRatio: 0.964,
      personality: 'speed',
      archetype: 'technical_ace', // Clean Technical Ace
    },
    {
      id: 'bot_erwin',
      name: 'ERWIN',
      color: '#10b981',
      paintHex: 0x10b981,
      carId: 'valkyr_aero',
      bodyId: 'valkyr_aero',
      startGridOffset: 0.030, // Row 3 Left (P5, right ahead of Player at P6)
      laneOffset: -0.0135,
      baseSpeed: 0.162,
      speedRatio: 0.956,
      personality: 'cornering',
      archetype: 'drifter', // Drift Specialist
    },
  ];
  let globalCollisionAudioCooldown = 0.0;
  let activeDuelRivalId = null;

  // Shared 9-supercar pool for instant zero-hitch unique model swaps every match
  const rivalCarPool = new Map();
  const rivalCarRoofLocalY = new Map();
  const hiddenPoolGroup = new THREE.Group();
  hiddenPoolGroup.name = 'RivalCarHiddenPool';
  hiddenPoolGroup.visible = false;
  rootGroup.add(hiddenPoolGroup);

  const lastMatchCarByRival = new Map();
  const lastMatchColorByRival = new Map();
  let lastPlayerContext = { playerCarId: 'scion_gt', playerPaintHex: null };

  function normalizeHexColor(hex) {
    if (!hex || typeof hex !== 'string') return '';
    return hex.trim().toLowerCase();
  }

  function shuffleArray(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pickUniqueDistinctAssignment(candidates, rivalList, prevMap) {
    const count = rivalList.length;
    for (let attempt = 0; attempt < 40; attempt++) {
      const shuffled = shuffleArray(candidates);
      if (shuffled.length < count) break;
      let valid = true;
      for (let i = 0; i < count; i++) {
        const prevVal = prevMap.get(rivalList[i].id);
        if (prevVal && shuffled[i] === prevVal) {
          valid = false;
          break;
        }
      }
      if (valid) {
        return shuffled.slice(0, count);
      }
    }
    // Deterministic derangement fallback if random retries miss
    const pool = shuffleArray(candidates).slice(0, count);
    for (let i = 0; i < count; i++) {
      const prevVal = prevMap.get(rivalList[i].id);
      if (prevVal && pool[i] === prevVal) {
        const swapIdx = (i + 1) % count;
        const tmp = pool[i];
        pool[i] = pool[swapIdx];
        pool[swapIdx] = tmp;
      }
    }
    return pool;
  }

  // Sculpted aerodynamic coupe profile (extruded side silhouette) as instant fallback until S64 FBX clones attach
  const coupeShape = new THREE.Shape();
  coupeShape.moveTo(-0.0085, 0.0012);
  coupeShape.lineTo(0.0088, 0.0012);
  coupeShape.lineTo(0.0092, 0.0028);
  coupeShape.lineTo(0.0042, 0.0036);
  coupeShape.lineTo(0.0018, 0.0058);
  coupeShape.lineTo(-0.0042, 0.0058);
  coupeShape.lineTo(-0.0072, 0.0038);
  coupeShape.lineTo(-0.0088, 0.0036);
  coupeShape.closePath();

  const fallbackChassisGeo = new THREE.ExtrudeGeometry(coupeShape, {
    depth: 0.0082,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.0004,
    bevelThickness: 0.0004,
  });
  fallbackChassisGeo.center();
  // Rotate so length (+X of shape) aligns with +Z forward
  fallbackChassisGeo.rotateY(-Math.PI / 2);

  const fallbackWheelGeo = new THREE.CylinderGeometry(0.0021, 0.0021, 0.0016, 16);
  fallbackWheelGeo.rotateZ(Math.PI / 2);
  const fallbackTireMat = new THREE.MeshStandardMaterial({
    color: 0x12151c,
    roughness: 0.75,
    metalness: 0.15,
  });

  // Soft radial gradient contact shadow shared across all 3 AI rival cars
  const rivalShadowCanvas = document.createElement('canvas');
  rivalShadowCanvas.width = 128;
  rivalShadowCanvas.height = 128;
  const rsCtx = rivalShadowCanvas.getContext('2d');
  rsCtx.translate(64, 64);
  rsCtx.scale(0.76, 1.05);
  const rsGrad = rsCtx.createRadialGradient(0, 0, 6, 0, 0, 56);
  rsGrad.addColorStop(0.0, 'rgba(1, 1, 3, 0.94)');
  rsGrad.addColorStop(0.55, 'rgba(2, 2, 6, 0.74)');
  rsGrad.addColorStop(0.84, 'rgba(4, 4, 10, 0.28)');
  rsGrad.addColorStop(1.0, 'rgba(4, 4, 10, 0.0)');
  rsCtx.fillStyle = rsGrad;
  rsCtx.beginPath();
  rsCtx.arc(0, 0, 56, 0, Math.PI * 2);
  rsCtx.fill();
  const rivalShadowTex = new THREE.CanvasTexture(rivalShadowCanvas);
  const rivalShadowGeo = new THREE.PlaneGeometry(0.0112, 0.0198);
  const rivalShadowMat = new THREE.MeshBasicMaterial({
    map: rivalShadowTex,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  function buildFallbackCarMesh(cfg) {
    const carRoot = new THREE.Group();
    carRoot.scale.setScalar(0.56);

    const shadowQuad = new THREE.Mesh(rivalShadowGeo, rivalShadowMat);
    shadowQuad.rotation.x = -Math.PI / 2;
    shadowQuad.position.set(0, 0.00028, 0);
    shadowQuad.renderOrder = 1;
    shadowQuad.castShadow = false;
    shadowQuad.receiveShadow = false;
    carRoot.add(shadowQuad);

    const fallbackGroup = new THREE.Group();
    fallbackGroup.name = 'FallbackCoupeGroup';
    carRoot.add(fallbackGroup);

    const paintMat = new THREE.MeshStandardMaterial({
      color: cfg.paintHex,
      emissive: new THREE.Color(cfg.paintHex).multiplyScalar(0.15),
      roughness: 0.18,
      metalness: 0.74,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x0f131d,
      roughness: 0.35,
      metalness: 0.65,
    });

    const bodyMesh = new THREE.Mesh(fallbackChassisGeo, paintMat);
    bodyMesh.position.set(0, 0.0034, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    fallbackGroup.add(bodyMesh);

    if (cfg.bodyId === 'kit2') {
      // Widebody Muscle V8 Blower & GT Wing
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.0028, 0.0016, 0.0036), darkMat);
      blower.position.set(0, 0.0052, 0.0032);
      blower.castShadow = true;
      blower.receiveShadow = true;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.0098, 0.0005, 0.0022), darkMat);
      wing.position.set(0, 0.0066, -0.0072);
      wing.castShadow = true;
      wing.receiveShadow = true;
      fallbackGroup.add(blower, wing);
    } else if (cfg.bodyId === 'kit3') {
      // Le Mans Hypercar Dorsal Shark-Fin & Dual Wing
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.0004, 0.0022, 0.0062), darkMat);
      fin.position.set(0, 0.0064, -0.0042);
      fin.castShadow = true;
      fin.receiveShadow = true;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.0106, 0.0006, 0.0026), paintMat);
      wing.position.set(0, 0.0072, -0.0076);
      wing.castShadow = true;
      wing.receiveShadow = true;
      fallbackGroup.add(fin, wing);
    }

    const wheels = [];
    for (const [wx, wz] of [
      [-0.0044, 0.0054],
      [0.0044, 0.0054],
      [-0.0044, -0.0052],
      [0.0044, -0.0052],
    ]) {
      const w = new THREE.Mesh(fallbackWheelGeo, fallbackTireMat);
      w.position.set(wx, 0.0021, wz);
      w.castShadow = true;
      w.receiveShadow = true;
      fallbackGroup.add(w);
      wheels.push(w);
    }

    // Phase 4A: Twin 3D Electric Blue Exhaust Flame Cones (visible when rival fires Blue Nitro)
    const exhaustFlameGroup = new THREE.Group();
    exhaustFlameGroup.name = 'RivalBlueNitroExhaust';
    exhaustFlameGroup.visible = false;
    const outerFlameGeo = new THREE.ConeGeometry(0.00105, 0.0062, 10);
    outerFlameGeo.rotateX(-Math.PI * 0.5);
    const innerFlameGeo = new THREE.ConeGeometry(0.00058, 0.0044, 10);
    innerFlameGeo.rotateX(-Math.PI * 0.5);
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    for (const sideX of [-0.0019, 0.0019]) {
      const outerCone = new THREE.Mesh(outerFlameGeo, outerFlameMat);
      outerCone.position.set(sideX, 0.00155, -0.0108);
      const innerCone = new THREE.Mesh(innerFlameGeo, innerFlameMat);
      innerCone.position.set(sideX, 0.00155, -0.0099);
      exhaustFlameGroup.add(outerCone, innerCone);
    }
    carRoot.add(exhaustFlameGroup);

    // Phase 4A: 3D Amber-Red Side Lunge Indicator Strips (Aggressor VIPER telegraph before side-swipe!)
    // Note: In rival mesh local coordinates (_rotMat.makeBasis(_left, _wbNormal, _wbTangent)),
    // local +X is LEFT (-right) and local -X is RIGHT (+right).
    const lungeStripGeo = new THREE.BoxGeometry(0.00055, 0.00125, 0.0112);
    const lungeBeaconGeo = new THREE.SphereGeometry(0.00095, 10, 8);
    const leftSideLungeMat = new THREE.MeshBasicMaterial({
      color: 0xff3b00,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const rightSideLungeMat = new THREE.MeshBasicMaterial({
      color: 0xff3b00,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const leftLungeIndicator = new THREE.Group(); // Road-left side (+X in local mesh space, latDir = -1)
    leftLungeIndicator.visible = false;
    const leftStrip = new THREE.Mesh(lungeStripGeo, leftSideLungeMat);
    leftStrip.position.set(0.0049, 0.0028, 0.0);
    const leftBeacon = new THREE.Mesh(lungeBeaconGeo, leftSideLungeMat);
    leftBeacon.position.set(0.0052, 0.0042, 0.0022);
    leftLungeIndicator.add(leftStrip, leftBeacon);

    const rightLungeIndicator = new THREE.Group(); // Road-right side (-X in local mesh space, latDir = +1)
    rightLungeIndicator.visible = false;
    const rightStrip = new THREE.Mesh(lungeStripGeo, rightSideLungeMat);
    rightStrip.position.set(-0.0049, 0.0028, 0.0);
    const rightBeacon = new THREE.Mesh(lungeBeaconGeo, rightSideLungeMat);
    rightBeacon.position.set(-0.0052, 0.0042, 0.0022);
    rightLungeIndicator.add(rightStrip, rightBeacon);
    carRoot.add(leftLungeIndicator, rightLungeIndicator);

    return {
      kart: carRoot,
      fallbackGroup,
      paintMat,
      wheels,
      exhaustFlameGroup,
      leftLungeIndicator,
      rightLungeIndicator,
    };
  }

  let startFinishArc = samples[Math.min(splineData.startFinishIdx ?? 1, N - 1)].arc_length_m;
  let gridStartBase = startFinishArc;
  let rivalsEnabled = true;

  function resolveRivalGridSlot(idx, cfg) {
    // Place the 5 AI rivals in gridSlots[0..4] (P1..P5 of staggered 2x3 grid, AHEAD of Player at gridSlots[5]!)
    const slotIdx = Math.min(Math.max(0, idx), Math.max(0, gridSlots.length - 2));
    const slot = gridSlots[slotIdx];
    if (slot) {
      return {
        s: slot.s,
        signedOffsetFromStart: slot.signedOffsetFromStart,
        lateralOffset: slot.lateralOffset,
        headingYaw: slot.headingYaw || 0.0,
      };
    }
    const fallbackS = (startFinishArc - 0.025 + cfg.startGridOffset + totalLength) % totalLength;
    return {
      s: fallbackS,
      signedOffsetFromStart: -0.025 + cfg.startGridOffset,
      lateralOffset: cfg.laneOffset,
      headingYaw: 0.0,
    };
  }

  // Procedural high-contrast glowing red 'X' wreck marker sprite texture (Asphalt 8 Knockdown marker, zero 404 assets)
  const wreckXTexture = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      // Outer crimson glow halo
      const glow = ctx.createRadialGradient(64, 64, 10, 64, 64, 58);
      glow.addColorStop(0, 'rgba(255, 42, 64, 0.72)');
      glow.addColorStop(0.55, 'rgba(239, 68, 68, 0.28)');
      glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 128, 128);

      // Dark backing border stroke for razor-sharp readability in daylight & night
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.moveTo(28, 28);
      ctx.lineTo(100, 100);
      ctx.moveTo(100, 28);
      ctx.lineTo(28, 100);
      ctx.stroke();

      // Bold fiery red X strokes
      ctx.strokeStyle = '#ff2442';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(28, 28);
      ctx.lineTo(100, 100);
      ctx.moveTo(100, 28);
      ctx.lineTo(28, 100);
      ctx.stroke();

      // Hot inner crimson-white highlight core
      ctx.strokeStyle = '#ffd1d9';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(31, 31);
      ctx.lineTo(97, 97);
      ctx.moveTo(97, 31);
      ctx.lineTo(31, 97);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  })();

  const RIVAL_LANE_BIASES = [-0.0112, 0.0112, -0.0056, 0.0056, 0.0];

  const rivals = RIVAL_CONFIGS.map((cfg, idx) => {
    const {
      kart,
      fallbackGroup,
      paintMat,
      wheels,
      exhaustFlameGroup,
      leftLungeIndicator,
      rightLungeIndicator,
    } = buildFallbackCarMesh(cfg);
    rootGroup.add(kart);

    // Floating 3D Red 'X' Wreck Marker mounted directly in rootGroup so it stays upright above the tumbling car
    const wreckXMat = new THREE.SpriteMaterial({
      map: wreckXTexture,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const wreckXSprite = new THREE.Sprite(wreckXMat);
    wreckXSprite.scale.set(0.0068, 0.0068, 1.0);
    wreckXSprite.visible = false;
    wreckXSprite.renderOrder = 30;
    rootGroup.add(wreckXSprite);

    const gridSlot = resolveRivalGridSlot(idx, cfg);
    const laneBias = RIVAL_LANE_BIASES[idx] ?? 0.0;

    return {
      id: cfg.id,
      name: cfg.name,
      color: cfg.color,
      carId: cfg.carId,
      carName: RIVAL_CAR_NAME_BY_ID[cfg.carId] || cfg.carId.toUpperCase(),
      cfg,
      mesh: kart,
      fallbackGroup,
      fallbackPaintMat: paintMat,
      wheels,
      exhaustFlameGroup,
      leftLungeIndicator,
      rightLungeIndicator,
      wreckXSprite,
      cosmoCar: null,
      s64WheelUpdater: null,
      roofLiftWorld: 0.0046,
      s: gridSlot.s,
      totalDistanceTraveled: gridSlot.signedOffsetFromStart,
      lateralOffset: gridSlot.lateralOffset,
      lateralVel: 0.0,
      targetLane: gridSlot.lateralOffset,
      laneBias,
      speed: 0.0,
      baseSpeed: cfg.baseSpeed,
      speedRatio: cfg.speedRatio || 0.968,
      personality: cfg.personality,
      archetype: cfg.archetype || 'technical_ace',
      nitroSegments: 1, // Starts with 1 Blue Nitro segment; collects road Blue nitro.glb pickups up to 4
      boostTimer: 0.0,
      isDrifting: false,
      driftAngle: 0.0,
      lungeTelegraphTimer: 0.0,
      lungeActiveTimer: 0.0,
      lungeCooldown: 2.5,
      lungeDir: 0,
      wreckTimer: 0.0,
      wreckChassisTilt: 0.0,
      wreckRollAngle: 0.0,
      wreckPitchAngle: 0.0,
      wreckRollRate: 0.0,
      wreckPitchRate: 0.0,
      wreckBounceCount: 0,
      justBouncedWreck: false,
      respawnGhostTimer: 0.0,
      wobbleTimer: 0.0,
      wobbleDir: 1,
      headingYaw: gridSlot.headingYaw,
      lapCount: 1,
      spinoutTimer: 0.0,
      spinoutDir: 1,
      takedownSparkTimer: 0.0,
      bumpCooldown: 0.0,
      hopVel: 0.0,
      hopHeight: 0.0,
      heldItem: null,
      itemCooldown: 6.5 + idx * 1.6,
      position: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 1, 0),
      roofWorldPos: new THREE.Vector3(),
      rank: idx + 1,
      eliminated: false,
    };
  });

  function applyRivalLoadoutAssignments(playerContext = null) {
    if (playerContext && typeof playerContext === 'object') {
      if (playerContext.playerCarId) {
        lastPlayerContext.playerCarId = String(playerContext.playerCarId).trim().toLowerCase();
      }
      if (playerContext.playerPaintHex !== undefined) {
        lastPlayerContext.playerPaintHex = playerContext.playerPaintHex;
      }
    }

    const playerCarId = lastPlayerContext.playerCarId || 'scion_gt';
    const playerPaintNorm = normalizeHexColor(lastPlayerContext.playerPaintHex);

    // 1. Choose 5 UNIQUE car models excluding player's car and each rival's previous-match car
    const availablePoolIds =
      rivalCarPool.size >= rivals.length
        ? Array.from(rivalCarPool.keys())
        : RIVAL_CAR_POOL.map((c) => c.id);
    const filteredCars = availablePoolIds.filter((id) => id !== playerCarId);
    const carCandidates = filteredCars.length >= rivals.length ? filteredCars : availablePoolIds;
    const assignedCars = pickUniqueDistinctAssignment(carCandidates, rivals, lastMatchCarByRival);

    // 2. Choose 5 UNIQUE vibrant colors excluding player's paint and each rival's previous-match color
    const filteredColors = RIVAL_COLOR_PALETTE.filter(
      (hex) => normalizeHexColor(hex) !== playerPaintNorm
    );
    const colorCandidates =
      filteredColors.length >= rivals.length ? filteredColors : RIVAL_COLOR_PALETTE;
    const assignedColors = pickUniqueDistinctAssignment(
      colorCandidates,
      rivals,
      lastMatchColorByRival
    );

    // Return any currently mounted pooled supercar meshes back to hiddenPoolGroup first
    for (let i = 0; i < rivals.length; i++) {
      const rival = rivals[i];
      if (rival.cosmoCar && rival.cosmoCar.assemblyRoot) {
        hiddenPoolGroup.add(rival.cosmoCar.assemblyRoot);
        rival.cosmoCar.assemblyRoot.visible = false;
        rival.cosmoCar = null;
      }
    }

    // Mount the freshly assigned unique supercar & unique metallic paint onto each rival
    for (let i = 0; i < rivals.length; i++) {
      const rival = rivals[i];
      const nextCarId = assignedCars[i] || RIVAL_CAR_POOL[i % RIVAL_CAR_POOL.length].id;
      const nextColorHex = assignedColors[i] || RIVAL_COLOR_PALETTE[i % RIVAL_COLOR_PALETTE.length];

      rival.carId = nextCarId;
      rival.carName = RIVAL_CAR_NAME_BY_ID[nextCarId] || nextCarId.toUpperCase();
      rival.color = nextColorHex;
      lastMatchCarByRival.set(rival.id, nextCarId);
      lastMatchColorByRival.set(rival.id, nextColorHex);

      const pooledInst = rivalCarPool.get(nextCarId);
      if (pooledInst) {
        if (rival.fallbackGroup) {
          rival.mesh.remove(rival.fallbackGroup);
          if (rival.fallbackPaintMat) rival.fallbackPaintMat.dispose();
          rival.fallbackGroup = null;
        }
        if (pooledInst.setPaint) {
          pooledInst.setPaint(nextColorHex);
        }
        pooledInst.assemblyRoot.visible = true;
        rival.mesh.add(pooledInst.assemblyRoot);
        rival.cosmoCar = pooledInst;
        rival.wheels = pooledInst.wheelNodes || [];
        const localRoofY = rivalCarRoofLocalY.get(nextCarId) ?? 0.0068;
        // Exact roof-center lift in world units (rival.mesh scale = 0.56) + tiny clearance
        rival.roofLiftWorld = localRoofY * 0.56 + 0.00085;
      } else if (rival.fallbackPaintMat) {
        rival.fallbackPaintMat.color.set(nextColorHex);
        rival.fallbackPaintMat.emissive.set(nextColorHex).multiplyScalar(0.15);
        rival.fallbackPaintMat.needsUpdate = true;
        rival.roofLiftWorld = 0.0044;
      }
    }
  }

  /**
   * Clones the player's S64 car chassis FBX model onto all AI rivals with their distinct
   * metallic colors and disposes fallback meshes.
   */
  function attachS64RivalModels(s64Car) {
    if (!s64Car || !s64Car.createRivalCarClone) return;
    for (let i = 0; i < rivals.length; i++) {
      const rival = rivals[i];
      const { carGroup, updateWheels } = s64Car.createRivalCarClone({
        bodyId: rival.cfg.bodyId,
        rimId: rival.cfg.rimId,
        spoilerId: rival.cfg.spoilerId,
        paintHex: rival.cfg.paintHex,
        accentHex: rival.cfg.accentHex,
      });

      if (rival.fallbackGroup) {
        rival.mesh.remove(rival.fallbackGroup);
        if (rival.fallbackPaintMat) {
          rival.fallbackPaintMat.dispose();
        }
        rival.fallbackGroup = null;
      }

      rival.mesh.add(carGroup);
      rival.s64WheelUpdater = updateWheels;
      rival.wheels = [];
    }
    fallbackChassisGeo.dispose();
    fallbackWheelGeo.dispose();
    fallbackTireMat.dispose();
  }

  let rivalModelsLoadPromise = null;

  async function attachCosmoRivalModels(playerContext = null) {
    if (playerContext && typeof playerContext === 'object') {
      if (playerContext.playerCarId) {
        lastPlayerContext.playerCarId = String(playerContext.playerCarId).trim().toLowerCase();
      }
      if (playerContext.playerPaintHex !== undefined) {
        lastPlayerContext.playerPaintHex = playerContext.playerPaintHex;
      }
    }

    const playerCarId = lastPlayerContext.playerCarId || 'scion_gt';
    // Choose ONLY the 5 distinct cars needed for the 5 rivals (instead of loading all 9 supercars)
    const candidateSpecs = RIVAL_CAR_POOL.filter((spec) => spec.id !== playerCarId);
    const neededSpecs = (
      candidateSpecs.length >= rivals.length ? candidateSpecs : RIVAL_CAR_POOL
    ).slice(0, rivals.length);

    const missingSpecs = neededSpecs.filter((spec) => !rivalCarPool.has(spec.id));
    if (missingSpecs.length === 0) {
      applyRivalLoadoutAssignments(playerContext);
      return;
    }

    if (rivalModelsLoadPromise) {
      await rivalModelsLoadPromise;
      applyRivalLoadoutAssignments(playerContext);
      return;
    }

    const yieldToFrame = (delayMs = 50) =>
      new Promise((resolve) => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => setTimeout(resolve, delayMs));
        } else {
          setTimeout(resolve, delayMs);
        }
      });

    rivalModelsLoadPromise = (async () => {
      // Load up to 3 rival GLBs concurrently with throwOnFail so placeholders are never cached as successes.
      const CONCURRENCY = 3;
      let cursor = 0;
      const runWorker = async () => {
        while (cursor < missingSpecs.length) {
          const idx = cursor++;
          const carSpec = missingSpecs[idx];
          if (!carSpec || rivalCarPool.has(carSpec.id)) continue;
          try {
            const carInst = await createCosmoCarInstance(
              carSpec.id,
              RIVAL_COLOR_PALETTE[idx % RIVAL_COLOR_PALETTE.length],
              { isRival: true, throwOnFail: true }
            );
            carInst.assemblyRoot.updateMatrixWorld(true);
            const measureBox = new THREE.Box3().setFromObject(carInst.assemblyRoot);
            const roofY = Number.isFinite(measureBox.max.y)
              ? THREE.MathUtils.clamp(measureBox.max.y, 0.0046, 0.0096)
              : 0.0068;
            rivalCarRoofLocalY.set(carSpec.id, roofY);
            carInst.assemblyRoot.visible = false;
            hiddenPoolGroup.add(carInst.assemblyRoot);
            rivalCarPool.set(carSpec.id, carInst);
            applyRivalLoadoutAssignments(lastPlayerContext);
          } catch (err) {
            console.warn(`Failed to load rival car ${carSpec.id} (will reuse loaded fallback):`, err);
          }
          await yieldToFrame(0);
        }
      };
      const workers = [];
      for (let w = 0; w < Math.min(CONCURRENCY, missingSpecs.length); w++) {
        workers.push(runWorker());
      }
      await Promise.all(workers);
    })().finally(() => {
      rivalModelsLoadPromise = null;
    });

    await rivalModelsLoadPromise;
    applyRivalLoadoutAssignments(playerContext);
  }

  function setAllPoolCarsVisibleForCompile(visible) {
    hiddenPoolGroup.visible = Boolean(visible);
    rivalCarPool.forEach((inst) => {
      if (inst && inst.assemblyRoot && inst.assemblyRoot.parent === hiddenPoolGroup) {
        inst.assemblyRoot.visible = Boolean(visible);
      }
    });
  }

  // Reusable scratch vectors & ranking array (6 racers total: Player + 5 AI Rivals)
  const _left = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();
  const _baseQuat = new THREE.Quaternion();
  const _yawQuat = new THREE.Quaternion();
  const _tumbleEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _tumbleQuat = new THREE.Quaternion();
  const _contactPos = new THREE.Vector3();
  const _contactNorm = new THREE.Vector3();
  const _rankEntries = [
    { isPlayer: true, dist: 0, rival: null, eliminated: false },
    ...rivals.map((r) => ({ isPlayer: false, dist: 0, rival: r, eliminated: false })),
  ];

  /**
   * Computes exact player rank (1..4) from continuous totalDistanceTraveled.
   * Eliminated rivals always sort behind active racers.
   */
  function getPlayerRank(playerState) {
    if (!rivalsEnabled) {
      return 1;
    }
    const playerDist = playerState.totalDistanceTraveled ?? 0.0;
    _rankEntries[0].isPlayer = true;
    _rankEntries[0].dist = playerDist;
    _rankEntries[0].rival = null;
    _rankEntries[0].eliminated = false;

    for (let i = 0; i < rivals.length; i++) {
      _rankEntries[i + 1].isPlayer = false;
      _rankEntries[i + 1].dist = rivals[i].eliminated ? -9999 + i : rivals[i].totalDistanceTraveled;
      _rankEntries[i + 1].rival = rivals[i];
      _rankEntries[i + 1].eliminated = Boolean(rivals[i].eliminated);
    }

    _rankEntries.sort((a, b) => b.dist - a.dist);

    let playerRank = 1;
    for (let i = 0; i < _rankEntries.length; i++) {
      const entry = _rankEntries[i];
      if (entry.isPlayer) {
        playerRank = i + 1;
      } else if (entry.rival) {
        entry.rival.rank = i + 1;
      }
    }
    return playerRank;
  }

  function getActiveRacersCount() {
    if (!rivalsEnabled) return 1;
    let active = 1; // player
    for (let i = 0; i < rivals.length; i++) {
      if (!rivals[i].eliminated) active++;
    }
    return active;
  }

  /**
   * Eliminates the last-place active racer in Elimination Mode.
   * Returns { playerEliminated: boolean, eliminatedRivalName: string | null, remainingRacers: number }
   */
  function eliminateLastPlace(playerState) {
    getPlayerRank(playerState);
    // Find lowest-ranked active entry
    for (let i = _rankEntries.length - 1; i >= 0; i--) {
      const entry = _rankEntries[i];
      if (entry.eliminated) continue;
      if (entry.isPlayer) {
        return {
          playerEliminated: true,
          eliminatedRivalName: null,
          remainingRacers: getActiveRacersCount(),
        };
      }
      if (entry.rival && !entry.rival.eliminated) {
        entry.rival.eliminated = true;
        entry.rival.speed = 0.0;
        entry.rival.mesh.visible = false;
        return {
          playerEliminated: false,
          eliminatedRivalName: entry.rival.name,
          remainingRacers: getActiveRacersCount(),
        };
      }
    }
    return {
      playerEliminated: false,
      eliminatedRivalName: null,
      remainingRacers: getActiveRacersCount(),
    };
  }

  function setEnabled(val) {
    rivalsEnabled = Boolean(val);
    rootGroup.visible = rivalsEnabled;
  }

  /**
   * Updates all 3 AI rivals with competitive rubber-banded movement, anti-stacking separation, and Takedown physics
   */
  function update(dt, playerState, powerupManager, audioSynth, trackObstacleManager = null) {
    if (!rivalsEnabled) {
      return 1;
    }
    const isRacing = !playerState.countdownLocked && !playerState.raceFinished;
    const playerDist = playerState.totalDistanceTraveled ?? 0.0;
    const tSec = performance.now() * 0.001;

    if (globalCollisionAudioCooldown > 0) {
      globalCollisionAudioCooldown = Math.max(0.0, globalCollisionAudioCooldown - dt);
    }

    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      if (rival.eliminated) {
        rival.mesh.visible = false;
        continue;
      }
      rival.mesh.visible = true;

      if (rival.bumpCooldown > 0) {
        rival.bumpCooldown = Math.max(0.0, rival.bumpCooldown - dt);
      }
      if (rival.boostTimer > 0) {
        rival.boostTimer = Math.max(0.0, rival.boostTimer - dt);
      }
      if ((rival.spinoutTimer || 0) > 0) {
        rival.spinoutTimer = Math.max(0.0, rival.spinoutTimer - dt);
      }
      if ((rival.takedownSparkTimer || 0) > 0) {
        rival.takedownSparkTimer = Math.max(0.0, rival.takedownSparkTimer - dt);
      }

      // Vertical hop physics: ramps OR Asphalt 8 Knockdown tumble bounce!
      if ((rival.wreckTimer || 0) <= 0) {
        if (rival.hopHeight > 0 || rival.hopVel !== 0) {
          rival.hopHeight += rival.hopVel * dt;
          rival.hopVel -= 0.145 * dt;
          if ((rival.stuntSpinTimer || 0) > 0) {
            rival.stuntSpinTimer = Math.max(0.0, rival.stuntSpinTimer - dt);
          }
          if (rival.hopHeight <= 0) {
            rival.hopHeight = 0;
            rival.hopVel = 0;
            rival.stuntSpinTimer = 0;
          }
        } else if ((rival.stuntSpinTimer || 0) > 0) {
          rival.stuntSpinTimer = 0;
        }
      }

      if ((rival.wobbleTimer || 0) > 0) {
        rival.wobbleTimer = Math.max(0.0, rival.wobbleTimer - dt);
      }
      if ((rival.lungeCooldown || 0) > 0) {
        rival.lungeCooldown = Math.max(0.0, rival.lungeCooldown - dt);
      }
      if ((rival.respawnGhostTimer || 0) > 0) {
        rival.respawnGhostTimer = Math.max(0.0, rival.respawnGhostTimer - dt);
      }
      if ((rival.playerInitiatedContactTimer || 0) > 0) {
        rival.playerInitiatedContactTimer = Math.max(0.0, rival.playerInitiatedContactTimer - dt);
      }
      if ((rival.playerShoveTimer || 0) > 0) {
        rival.playerShoveTimer = Math.max(0.0, rival.playerShoveTimer - dt);
      }

      if (isRacing) {
        const currFrame = samplePoint(rival.s, _sampleFrame);
        const lookAheadFrame = samplePoint(rival.s + 0.032, _lookAheadFrame);
        // 22.0m Grounded Road Width (halfWidth = 11.0m = 0.03727 WU)
        const effHalfW = Math.min(currFrame.halfWidth || 0.03727, lookAheadFrame.halfWidth || 0.03727);
        const safeHalfW = currFrame.hasDirtShoulder
          ? Math.max(0.0110, effHalfW - 0.0014)
          : effHalfW < 0.025
            ? Math.max(0.0072, effHalfW - 0.0048)
            : Math.max(0.0110, effHalfW - 0.0036);

        // Compute signed corner turn rate ahead for authentic AI corner drifting
        const cornerTurnDot =
          lookAheadFrame.tangent.x * currFrame.right.x +
          lookAheadFrame.tangent.z * currFrame.right.z;
        const absCornerTurn = Math.abs(cornerTurnDot);
        const isTightBend = absCornerTurn > 0.048 || Boolean(currFrame.isSwitchbackChicane);
        const isLongStraight = absCornerTurn < 0.022 && !currFrame.isSwitchbackChicane;

        // 0. Check if rival is in an Asphalt 8 Knockdown Wreck (grounded <= 1.0m max bounce OR sky-edge abyss plunge)
        if ((rival.wreckTimer || 0) > 0) {
          rival.wreckTimer = Math.max(0.0, rival.wreckTimer - dt);
          rival.boostTimer = 0.0;
          rival.isDrifting = false;
          rival.driftAngle = 0.0;
          rival.lungeTelegraphTimer = 0.0;
          rival.lungeActiveTimer = 0.0;

          if (rival.isEdgeTakedown) {
            // Sky-Edge Ring-Out Plunge: rival plummets off the open sky-deck into the abyss!
            rival.hopVel = Math.max(-0.072, (rival.hopVel || -0.022) - 0.088 * dt);
            rival.hopHeight = Math.max(-0.026, (rival.hopHeight || 0.0) + rival.hopVel * dt);
          } else {
            // Grounded violent roll/spin & low tarmac bounce (strictly <= 1.0m / 0.003388 WU max height — ZERO vertical rocket-floating!)
            rival.hopHeight = (rival.hopHeight || 0.0) + (rival.hopVel || 0.0) * dt;
            rival.hopVel = (rival.hopVel || 0.0) - 0.215 * dt;
            if (rival.hopHeight > 0.003388) {
              rival.hopHeight = 0.003388;
              if (rival.hopVel > 0.0) rival.hopVel = 0.0;
            }
            if (rival.hopHeight <= 0.0) {
              rival.hopHeight = 0.0;
              if ((rival.hopVel || 0.0) < -0.0065 && (rival.wreckBounceCount || 0) < 3) {
                rival.hopVel = Math.min(0.0125, -(rival.hopVel || 0.0) * 0.42);
                rival.wreckBounceCount = (rival.wreckBounceCount || 0) + 1;
                rival.justBouncedWreck = true;
                // Tarmac slam sprays fresh sparks & sheds debris while keeping car heavy and grounded!
                rival.wreckRollRate = (rival.wreckRollRate || 0.0) * 0.82;
                rival.wreckPitchRate = -(rival.wreckPitchRate || 0.0) * 0.55;
              } else {
                rival.hopVel = 0.0;
              }
            }
          }

          // Smoothly scrub forward momentum while violently barrel-rolling & spinning
          rival.speed = Math.max(0.0, rival.speed * Math.exp(-3.1 * dt) - 0.020 * dt);
          if (rival.speed < 0.003) rival.speed = 0.0;

          const wreckIntensity = Math.min(1.0, rival.wreckTimer / 0.55);
          const spinRate = (rival.spinoutDir || 1) * 12.2 * wreckIntensity;
          rival.headingYaw += spinRate * dt;
          rival.wreckRollAngle =
            (rival.wreckRollAngle || 0.0) + (rival.wreckRollRate || 0.0) * dt;
          // Keep pitch tightly bounded (<= +/- 15 deg) so the car rolls violently on the tarmac instead of standing nose-up!
          rival.wreckPitchAngle = THREE.MathUtils.clamp(
            (rival.wreckPitchAngle || 0.0) + (rival.wreckPitchRate || 0.0) * dt,
            -0.26,
            0.26
          );
          if (Math.abs(rival.wreckPitchAngle) >= 0.25) {
            rival.wreckPitchRate = -(rival.wreckPitchRate || 0.0) * 0.65;
          }
          rival.wreckRollRate = (rival.wreckRollRate || 0.0) * Math.exp(-1.35 * dt);
          rival.wreckPitchRate = (rival.wreckPitchRate || 0.0) * Math.exp(-2.6 * dt);

          if (Math.abs(rival.lateralVel || 0.0) > 0.0002) {
            rival.lateralOffset += rival.lateralVel * dt;
            if (rival.isEdgeTakedown) {
              // Carry rival off the open sky-deck edge into the abyss
              rival.lateralVel *= Math.exp(-1.35 * dt);
            } else if (Math.abs(rival.lateralOffset) >= safeHalfW) {
              // Violent ricochet off outer guardrail if knocked into a guarded barrier!
              rival.lateralOffset = Math.sign(rival.lateralOffset) * safeHalfW;
              rival.lateralVel = -rival.lateralVel * 0.45;
              rival.justBouncedWreck = true;
            } else {
              rival.lateralVel *= Math.exp(-3.0 * dt);
            }
          }

          const stepDist = rival.speed * dt;
          rival.totalDistanceTraveled += stepDist;
          rival.s =
            ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) %
            totalLength;

          // When the 1.8s wreck delay completes, respawn rolling (~135 KMH) ~35m behind the player!
          if (rival.wreckTimer <= 0.0) {
            rival.isEdgeTakedown = false;
            rival.spinoutTimer = 0.0;
            rival.wreckChassisTilt = 0.0;
            rival.wreckRollAngle = 0.0;
            rival.wreckPitchAngle = 0.0;
            rival.wreckRollRate = 0.0;
            rival.wreckPitchRate = 0.0;
            rival.wreckBounceCount = 0;
            rival.hopHeight = 0.0;
            rival.hopVel = 0.0;
            rival.respawnGhostTimer = 0.95;

            const respawnBehindWu = 35.0 * 0.003388; // ~35m behind player
            const targetRespawnDist = Math.max(
              rival.totalDistanceTraveled,
              Math.max(0.0, playerDist - respawnBehindWu)
            );
            rival.totalDistanceTraveled = targetRespawnDist;
            rival.s =
              ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) %
              totalLength;
            const respawnFrame = samplePoint(rival.s);
            const respawnHalfW = Math.max(0.0068, (respawnFrame.halfWidth || 0.03727) - 0.0036);
            rival.lateralOffset = THREE.MathUtils.clamp(
              respawnFrame.racingLineOffset || 0.0,
              -respawnHalfW * 0.5,
              respawnHalfW * 0.5
            );
            rival.lateralVel = 0.0;
            rival.headingYaw = 0.0;
            rival.speed = 135.0 / 864.0; // Rolling respawn at ~135 KMH
          }
          continue;
        }

        if ((rival.coasterHopCooldown || 0) > 0) {
          rival.coasterHopCooldown = Math.max(0.0, rival.coasterHopCooldown - dt);
        }
        if (
          currFrame.isRollercoasterCrest &&
          (rival.hopHeight || 0) <= 0.0005 &&
          (rival.coasterHopCooldown || 0) <= 0 &&
          rival.speed >= rival.baseSpeed * 0.88
        ) {
          rival.coasterHopCooldown = 0.42;
          rival.hopVel = (rival.boostTimer || 0) > 0 ? 0.030 : 0.018;
          rival.hopHeight = 0.00045;
        }

        // -------------------------------------------------------------------
        // 1. FAIR TIER-CAPPED RIVAL SPEED (Zero Unfair Speed Cheating!)
        //    Matches the player's current car upgrade tier so AI cars NEVER
        //    magically outrun the player on straightaways without Blue Nitro.
        // -------------------------------------------------------------------
        const playerTopMult = playerState.topSpeedMultiplier || 1.0;
        const playerBaseTopSpeed = 0.172 * playerTopMult; // Exact player off-Nitro top speed
        const isFinalLap = (playerState.lapCount || 1) >= 3 || (rival.lapCount || 1) >= 3;
        const raceElapsed = playerState.totalRaceTime || 0.0;
        const deltaS = playerDist - rival.totalDistanceTraveled; // > 0 means rival is behind player

        // Archetype speed shaping:
        // - Drift Specialist ('drifter'): carves fast through tight bends (+5% corner speed), slightly vulnerable on long straights (0.952x)
        // - Clean Technical Ace ('technical_ace'): smooth apex speed (0.985x)
        // - Aggressor ('aggressor'): matches pace to stay door-to-door with player (0.975x)
        let archetypeFactor = rival.speedRatio || 0.972;
        if (rival.archetype === 'drifter') {
          archetypeFactor = isTightBend ? 1.015 : isLongStraight ? 0.952 : 0.974;
        } else if (rival.archetype === 'technical_ace') {
          archetypeFactor = isTightBend ? 0.992 : 0.985;
        }

        let fairPacingMult = 1.0;
        if (deltaS > 0.025) {
          // Rival is behind player: gentle catch-up draft up to 1.02x off-Nitro (never magic 1.34x slingshot!)
          const catchUpT = THREE.MathUtils.clamp(deltaS / 0.22, 0.0, 1.0);
          fairPacingMult = THREE.MathUtils.lerp(1.0, 1.022, catchUpT);
        } else if (deltaS < -0.015 && raceElapsed >= 3.5) {
          // Rival is ahead of player: slight aerodynamic leader drag so pack stays competitive
          const dragT = THREE.MathUtils.clamp(-deltaS / 0.16, 0.0, 1.0);
          fairPacingMult = THREE.MathUtils.lerp(0.992, isFinalLap ? 0.935 : 0.905, dragT);
        }

        const slopeSpeedFactor = THREE.MathUtils.clamp(
          1.0 - (currFrame.tangent.y || 0.0) * (rival.boostTimer > 0 ? 0.14 : 0.38),
          0.93,
          1.06
        );

        let targetSpeed =
          playerBaseTopSpeed *
          archetypeFactor *
          fairPacingMult *
          slopeSpeedFactor;

        // Hard Fair Tier Cap when NOT firing Blue Nitro:
        // Rival off-Nitro speed on straightaways can NEVER exceed player's base top speed when alongside or ahead!
        const maxFairOffNitroSpeed =
          deltaS > 0.055 ? playerBaseTopSpeed * 1.018 : playerBaseTopSpeed * 0.992;
        targetSpeed = Math.min(targetSpeed, maxFairOffNitroSpeed);

        // -------------------------------------------------------------------
        // 2. PURE REFLEX MODE: AI RIVALS NEVER USE NITRO
        // -------------------------------------------------------------------
        rival.nitroSegments = 0;
        rival.boostTimer = 0.0;

        // -------------------------------------------------------------------
        // 3. REAL CORNER DRIFTING (With Slip Angle, Counter-Steer & Rear Tire Smoke)
        // -------------------------------------------------------------------
        const canCornerDrift =
          isTightBend &&
          rival.speed > playerBaseTopSpeed * 0.68 &&
          (rival.spinoutTimer || 0) <= 0 &&
          (rival.wobbleTimer || 0) <= 0 &&
          (rival.hopHeight || 0) <= 0.0006;

        if (canCornerDrift) {
          rival.isDrifting = true;
          const turnSign = Math.sign(cornerTurnDot) || 1;
          const maxSlipRad =
            rival.archetype === 'drifter'
              ? 0.47 // ~27 deg wide smoky drift for Drift Specialist (REAPER style)
              : rival.archetype === 'technical_ace'
                ? 0.24 // ~14 deg crisp tight apex slip for Clean Technical Ace (KIRA style)
                : 0.34; // ~19.5 deg corner drift
          const curveIntensity = THREE.MathUtils.clamp(absCornerTurn / 0.12, 0.45, 1.0);
          const targetSlip = -turnSign * maxSlipRad * curveIntensity;
          rival.driftAngle = THREE.MathUtils.lerp(
            rival.driftAngle || 0.0,
            targetSlip,
            1.0 - Math.exp(-8.5 * dt)
          );
        } else {
          rival.isDrifting = false;
          rival.driftAngle = THREE.MathUtils.lerp(
            rival.driftAngle || 0.0,
            0.0,
            1.0 - Math.exp(-11.0 * dt)
          );
          if (Math.abs(rival.driftAngle) < 0.005) rival.driftAngle = 0.0;
        }

        // Longitudinal acceleration & wobble/spinout handling
        if ((rival.spinoutTimer || 0) > 0) {
          rival.speed = Math.max(0.055, rival.speed * Math.exp(-2.8 * dt));
          const fishtailPhase = rival.spinoutTimer * 11.0;
          const targetFishtailYaw =
            (rival.spinoutDir || 1) *
            Math.sin(fishtailPhase) *
            0.38 *
            Math.min(1.0, rival.spinoutTimer);
          rival.headingYaw = THREE.MathUtils.lerp(
            rival.headingYaw,
            targetFishtailYaw,
            1.0 - Math.exp(-14.0 * dt)
          );
        } else if ((rival.wobbleTimer || 0) > 0) {
          // Glancing Blow Heavy Lateral Wobble (15-20% speed loss already applied on impact; fights the wheel to recover)
          const wobblePhase = rival.wobbleTimer * 18.0;
          const wobbleYaw =
            (rival.wobbleDir || 1) *
            Math.sin(wobblePhase) *
            0.22 *
            Math.min(1.0, rival.wobbleTimer / 0.78);
          rival.headingYaw = THREE.MathUtils.lerp(
            rival.headingYaw,
            wobbleYaw,
            1.0 - Math.exp(-16.0 * dt)
          );
          rival.speed = THREE.MathUtils.lerp(
            rival.speed,
            targetSpeed * 0.90,
            1.0 - Math.exp(-1.6 * dt)
          );
        } else {
          const accelRate =
            raceElapsed < 5.0 ? 0.52 : rival.speed < playerBaseTopSpeed * 0.80 ? 0.72 : 1.05;
          rival.speed = THREE.MathUtils.lerp(
            rival.speed,
            targetSpeed,
            1.0 - Math.exp(-accelRate * dt)
          );
        }

        const stepDist = rival.speed * dt;
        rival.totalDistanceTraveled += stepDist;
        rival.s =
          ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) %
          totalLength;
        rival.lapCount = Math.min(
          3,
          Math.floor(Math.max(0, rival.totalDistanceTraveled) / totalLength) + 1
        );

        // -------------------------------------------------------------------
        // 4. PERSONALITY-DRIVEN RACING LINE & FAIR OPEN-EDGE AI RULE
        //    AI rivals (GOKU, GHOST, ERWIN, KIRA, DADDY) NEVER cheap-shot ram
        //    the player off open no-guardrail edges unless the player initiates
        //    side contact first, ensuring every fall is 100% the player's own error!
        // -------------------------------------------------------------------
        const onOrNearOpenEdge = Boolean(currFrame.isOpenSkyEdge || lookAheadFrame.isOpenSkyEdge);
        const canAiAggressNearEdge =
          !onOrNearOpenEdge || (rival.playerInitiatedContactTimer || 0) > 0;
        const laneMarginRatio = onOrNearOpenEdge ? 0.72 : 0.80;

        const apexCommitment =
          rival.archetype === 'technical_ace'
            ? 0.92 // Clean Technical Ace hugs tight geometric apex racing lines
            : rival.archetype === 'drifter'
              ? 0.65
              : 0.55;
        const laneWeave =
          rival.archetype === 'technical_ace'
            ? Math.sin(tSec * 0.55 + idx * 2.1) * 0.0005
            : Math.sin(tSec * (0.85 + idx * 0.28) + idx * 2.1) * 0.0011;
        const desiredRacingLane = THREE.MathUtils.clamp(
          (lookAheadFrame.racingLineOffset || 0.0) * apexCommitment +
            (rival.laneBias || 0.0) * (rival.archetype === 'technical_ace' ? 0.45 : 0.85) +
            laneWeave,
          -safeHalfW * laneMarginRatio,
          safeHalfW * laneMarginRatio
        );

        // Pure Reflex Mode: Rivals focus strictly on racing lines, corner drifting & fair side-swipe duels (no Nitro seeking)
        const targetedBottleLat = null;

        const aheadPlayerS = ((playerState.s - rival.s) % totalLength + totalLength) % totalLength;
        const behindPlayerS = ((rival.s - playerState.s) % totalLength + totalLength) % totalLength;
        const signedPlayerGapS =
          ((playerState.s - rival.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;

        // Aggressor ('aggressor' — GHOST style) Side-Swipe Lunge with 0.42s Amber-Red 3D Side Indicator Telegraph!
        // Strictly suppressed on open no-guardrail sky edges unless the player initiated side contact first!
        if (rival.archetype === 'aggressor') {
          if (!canAiAggressNearEdge) {
            rival.lungeTelegraphTimer = 0.0;
            rival.lungeActiveTimer = 0.0;
          } else if ((rival.lungeTelegraphTimer || 0) > 0) {
            rival.lungeTelegraphTimer = Math.max(0.0, rival.lungeTelegraphTimer - dt);
            if (rival.lungeTelegraphTimer <= 0.0) {
              // Telegraph finished -> Execute side-swipe lunge toward player's lane!
              rival.lungeActiveTimer = 0.34;
              rival.lateralVel = (rival.lungeDir || 1) * 0.025;
              rival.lungeCooldown = 3.4;
            }
          } else if ((rival.lungeActiveTimer || 0) > 0) {
            rival.lungeActiveTimer = Math.max(0.0, rival.lungeActiveTimer - dt);
          } else if (
            raceElapsed > 3.0 &&
            (rival.lungeCooldown || 0) <= 0 &&
            (rival.spinoutTimer || 0) <= 0 &&
            (rival.wobbleTimer || 0) <= 0 &&
            Math.abs(signedPlayerGapS) < 0.0145
          ) {
            const latGapToPlayer = playerState.lateralOffset - rival.lateralOffset;
            const absLatGap = Math.abs(latGapToPlayer);
            if (absLatGap > 0.0058 && absLatGap < 0.0175) {
              // Player is right alongside -> Start 0.42s amber-red 3D side indicator flash telegraph!
              rival.lungeTelegraphTimer = 0.42;
              rival.lungeDir = Math.sign(latGapToPlayer) || 1;
            }
          }
        }

        if ((rival.lungeActiveTimer || 0) > 0 && canAiAggressNearEdge) {
          rival.targetLane = THREE.MathUtils.clamp(
            playerState.lateralOffset,
            -safeHalfW * laneMarginRatio,
            safeHalfW * laneMarginRatio
          );
        } else if (
          aheadPlayerS > 0.004 &&
          aheadPlayerS < 0.068 &&
          Math.abs(playerState.lateralOffset - rival.lateralOffset) < 0.0078
        ) {
          // Player is ahead in the same lane -> smartly pick the wider open side of the road to overtake cleanly without ramming!
          const passSide =
            Math.abs(playerState.lateralOffset) > 0.0028
              ? -Math.sign(playerState.lateralOffset)
              : idx % 2 === 0
                ? -1
                : 1;
          rival.targetLane = THREE.MathUtils.clamp(
            playerState.lateralOffset + passSide * 0.0092,
            -safeHalfW * laneMarginRatio,
            safeHalfW * laneMarginRatio
          );
        } else if (targetedBottleLat !== null) {
          rival.targetLane = targetedBottleLat;
        } else if (
          canAiAggressNearEdge &&
          behindPlayerS > 0.012 &&
          behindPlayerS < 0.042 &&
          Math.abs(playerState.lateralOffset - rival.lateralOffset) < 0.0085 &&
          (isFinalLap || rival.archetype === 'aggressor')
        ) {
          const defendLane = THREE.MathUtils.lerp(
            desiredRacingLane,
            playerState.lateralOffset,
            0.32
          );
          rival.targetLane = THREE.MathUtils.clamp(
            defendLane,
            -safeHalfW * laneMarginRatio,
            safeHalfW * laneMarginRatio
          );
        } else {
          rival.targetLane = desiredRacingLane;
        }

        // Also check if another AI rival is directly ahead in the same lane and pick an overtaking lane
        for (let otherIdx = 0; otherIdx < rivals.length; otherIdx++) {
          if (otherIdx === idx) continue;
          const other = rivals[otherIdx];
          if (other.eliminated || (other.wreckTimer || 0) > 0) continue;
          const aheadOtherS = other.totalDistanceTraveled - rival.totalDistanceTraveled;
          if (
            aheadOtherS > 0.004 &&
            aheadOtherS < 0.052 &&
            Math.abs(other.lateralOffset - rival.targetLane) < 0.0072
          ) {
            const altSide = other.lateralOffset >= 0 ? -1 : 1;
            rival.targetLane = THREE.MathUtils.clamp(
              other.lateralOffset + altSide * 0.0082,
              -safeHalfW * laneMarginRatio,
              safeHalfW * laneMarginRatio
            );
          }
        }

        // Step 2: Smart 55m Forward Dynamic Track Obstacle Avoidance
        let dodgingObstacle = false;
        if (
          trackObstacleManager &&
          trackObstacleManager.getAiAvoidanceLane &&
          (rival.spinoutTimer || 0) <= 0 &&
          (rival.wreckTimer || 0) <= 0
        ) {
          const avoid = trackObstacleManager.getAiAvoidanceLane(
            rival.s,
            rival.lateralOffset,
            rival.speed,
            safeHalfW * 0.86,
            55.0
          );
          if (avoid) {
            const playerPressuringSideBySide =
              Math.abs(behindPlayerS) < 0.032 &&
              Math.abs((playerState.lateralOffset || 0) - rival.lateralOffset) < 0.0115;
            if (!playerPressuringSideBySide || avoid.urgency > 0.72) {
              const blend = playerPressuringSideBySide ? 0.55 : 1.0;
              rival.targetLane = THREE.MathUtils.clamp(
                THREE.MathUtils.lerp(rival.targetLane, avoid.targetLaneWu, blend),
                -safeHalfW * 0.86,
                safeHalfW * 0.86
              );
              dodgingObstacle = true;
            }
          }
        }

        const prevLat = rival.lateralOffset;
        if (Math.abs(rival.lateralVel || 0.0) > 0.0002) {
          rival.lateralOffset += rival.lateralVel * dt;
          rival.lateralVel *= Math.exp(-7.5 * dt);
          const wasShovedNearOpenEdge =
            Boolean(currFrame.isOpenSkyEdge) && (rival.playerShoveTimer || 0) > 0;
          if (wasShovedNearOpenEdge) {
            // Check if player's lateral shove pushed this rival across the open sky-deck edge!
            const rawHalfW = currFrame.halfWidth || 0.02287;
            if (Math.abs(rival.lateralOffset) >= rawHalfW * 0.92 && (rival.wreckTimer || 0) <= 0) {
              const edgeSign = Math.sign(rival.lateralOffset) || 1;
              rival.isEdgeTakedown = true;
              rival.wreckTimer = 1.80;
              rival.spinoutTimer = 1.80;
              rival.spinoutDir = edgeSign;
              rival.wreckChassisTilt = edgeSign * 0.28;
              rival.wreckRollAngle = 0.0;
              rival.wreckPitchAngle = 0.0;
              rival.wreckRollRate = edgeSign * 13.5;
              rival.wreckPitchRate = -2.4;
              rival.wreckBounceCount = 0;
              rival.takedownSparkTimer = 1.65;
              rival.bumpCooldown = 2.2;
              rival.hopVel = -0.022;
              rival.hopHeight = -0.0008;
              rival.lateralVel = edgeSign * 0.046;
              rival.playerShoveTimer = 0.0;

              const nextCombo =
                (playerState.knockdownComboTimer || 0.0) > 0.0
                  ? (playerState.knockdownComboCount || 0) + 1
                  : 1;
              playerState.knockdownTriggerCooldown = 0.45;
              playerState.knockdownComboCount = nextCombo;
              playerState.knockdownComboTimer = 12.0;
              playerState.knockdownFlashTimer = 2.35;
              playerState.knockdownType = 'EDGE TAKEDOWN!';
              playerState.knockdownVictimName = rival.name;
              playerState.knockdownStabilizeTimer = 0.95;
              playerState.justTriggeredKnockdown = true;
              playerState.knockdownRivalId = rival.id;
              playerState.knockdownSide = -edgeSign;
              playerState.raceKnockdownCount = (playerState.raceKnockdownCount || 0) + 1;
              if (!Array.isArray(playerState.raceKnockedDownRivalIds)) {
                playerState.raceKnockedDownRivalIds = [];
              }
              if (!playerState.raceKnockedDownRivalIds.includes(rival.id)) {
                playerState.raceKnockedDownRivalIds.push(rival.id);
              }
              playerState.hitStopTimer = 0.045;
              playerState.carImpactTimer = 0.28;
              playerState.cameraShake = 0.68;
              playerState.actionBanner = 'EDGE TAKEDOWN!';
              playerState.actionBannerColor = '#38bdf8';
              playerState.actionBannerTimer = 1.95;
              playerState.stuntCalloutText = 'EDGE TAKEDOWN! · SKY RING-OUT';
              playerState.stuntCalloutType = 'barrel_takedown';
              playerState.stuntCalloutTimer = 1.95;
              playerState.driftScore = Math.round((playerState.driftScore || 0) + 900 * nextCombo);
              if (globalCollisionAudioCooldown <= 0 && audioSynth) {
                globalCollisionAudioCooldown = 0.55;
                if (audioSynth.playRailImpact) audioSynth.playRailImpact(1.0);
                if (audioSynth.playExplosion) audioSynth.playExplosion();
              }
            }
          } else {
            rival.lateralOffset = THREE.MathUtils.clamp(rival.lateralOffset, -safeHalfW, safeHalfW);
          }
        } else {
          rival.lateralVel = 0.0;
          const laneTrackRate = dodgingObstacle ? 7.6 : targetedBottleLat !== null ? 5.4 : 3.8;
          rival.lateralOffset = THREE.MathUtils.lerp(
            rival.lateralOffset,
            rival.targetLane,
            1.0 - Math.exp(-laneTrackRate * dt)
          );
          rival.lateralOffset = THREE.MathUtils.clamp(rival.lateralOffset, -safeHalfW, safeHalfW);
        }

        if ((rival.spinoutTimer || 0) <= 0 && (rival.wobbleTimer || 0) <= 0) {
          const latSteerRate = (rival.lateralOffset - prevLat) / Math.max(1e-4, dt);
          const targetHeadingYaw = THREE.MathUtils.clamp(-latSteerRate * 1.25, -0.15, 0.15);
          rival.headingYaw = THREE.MathUtils.lerp(
            rival.headingYaw,
            targetHeadingYaw,
            1.0 - Math.exp(-9.5 * dt)
          );
        }
      } else if (playerState.victoryCruise) {
        rival.speed = Math.max(0.0, rival.speed * Math.exp(-0.9 * dt));
        rival.s = ((rival.s + rival.speed * dt) % totalLength + totalLength) % totalLength;
      } else {
        rival.speed = 0.0;
      }
    }

    // -----------------------------------------------------------------------
    // PAIRWISE RIVAL-TO-RIVAL ANTI-STACKING SEPARATION PASS (Spline-Wrapped!)
    // Ensures AI cars NEVER clip or merge inside each other even after player bumps
    // or when lapped / squeezed near guardrails.
    // -----------------------------------------------------------------------
    function resolveRivalToRivalSeparation(iterations = 3) {
      const minRivalDS = 0.0185;
      const minRivalDLat = 0.0078;
      for (let pass = 0; pass < iterations; pass++) {
        for (let i = 0; i < rivals.length; i++) {
          const rA = rivals[i];
          if (rA.eliminated) continue;
          const frameA = samplePoint(rA.s, _sampleFrame);
          const rHalfA = frameA.halfWidth || 0.03049;
          const safeHalfW =
            rHalfA < 0.025
              ? Math.max(0.0072, rHalfA - 0.0048)
              : Math.max(0.0115, rHalfA - 0.0042);

          for (let j = i + 1; j < rivals.length; j++) {
            const rB = rivals[j];
            if (rB.eliminated) continue;

            // Use wrapped spline arc distance so even lapped cars never overlap in 3D space
            const signedDS =
              ((rA.s - rB.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;
            const absDS = Math.abs(signedDS);
            const dLat = rA.lateralOffset - rB.lateralOffset;
            const absDLat = Math.abs(dLat);

            if (absDS < minRivalDS && absDLat < minRivalDLat) {
              // 1. Push apart laterally cleanly outside car fender width
              const latSign =
                absDLat > 0.00025
                  ? Math.sign(dLat)
                  : rA.lateralOffset <= 0
                    ? 1
                    : -1;
              const latOverlap = minRivalDLat - absDLat;
              rA.lateralOffset = THREE.MathUtils.clamp(
                rA.lateralOffset + latSign * (latOverlap * 0.56 + 0.0002),
                -safeHalfW,
                safeHalfW
              );
              rB.lateralOffset = THREE.MathUtils.clamp(
                rB.lateralOffset - latSign * (latOverlap * 0.56 + 0.0002),
                -safeHalfW,
                safeHalfW
              );

              // 2. If still overlapping laterally (e.g. pinned against guardrail), enforce clean longitudinal gap
              const newAbsDLat = Math.abs(rA.lateralOffset - rB.lateralOffset);
              if (newAbsDLat < minRivalDLat * 0.90) {
                const sSign = signedDS >= 0 ? 1 : -1;
                const sOverlap = (minRivalDS - absDS) * 0.56 + 0.0003;
                rA.totalDistanceTraveled += sSign * sOverlap;
                rB.totalDistanceTraveled -= sSign * sOverlap;
                rA.s = ((gridStartBase + rA.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
                rB.s = ((gridStartBase + rB.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
                if (sSign > 0) {
                  rB.speed = Math.min(rB.speed, rA.speed * 0.95);
                } else {
                  rA.speed = Math.min(rA.speed, rB.speed * 0.95);
                }
              }
            }
          }
        }
      }
    }

    if (isRacing) {
      resolveRivalToRivalSeparation(2);
    }

    // -----------------------------------------------------------------------
    // PLAYER-VS-RIVAL COLLISIONS, SLIPSTREAM DRAFTING & REAL TAKEDOWN PHYSICS
    // -----------------------------------------------------------------------
    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      if (rival.eliminated) continue;

      if (isRacing) {
        const signedDS =
          ((playerState.s - rival.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;
        const absDS = Math.abs(signedDS);
        const latDelta = playerState.lateralOffset - rival.lateralOffset;
        const absDLat = Math.abs(latDelta);
        const absDHop = Math.abs((playerState.hopHeight || 0.0) - (rival.hopHeight || 0.0));

        if ((rival.nearMissCooldown || 0) > 0) {
          rival.nearMissCooldown = Math.max(0, rival.nearMissCooldown - dt);
        }

        // 0. Detect Final-Lap Rival Hard Overtake (Evil Laugh Taunt!)
        const isAheadNow = signedDS < -0.004;
        const wasBehind = rival.wasAheadOfPlayer === false;
        const isFinalLap = (playerState.lapCount || 1) >= 3;
        if (
          isFinalLap &&
          wasBehind &&
          isAheadNow &&
          absDS < 0.025 &&
          (rival.spinoutTimer || 0) <= 0 &&
          audioSynth &&
          audioSynth.playEvilLaugh
        ) {
          audioSynth.playEvilLaugh();
        }
        rival.wasAheadOfPlayer = isAheadNow;

        // True 3D supercar physical bounding box in spline space (~14.2mm length x ~6.4mm width)
        // Slightly expanded tail-whip reach when player initiates a sharp Drift-Slam right alongside a rival!
        const minDS = 0.0142;
        const minDLat = 0.0064;
        const playerSpeedKmh = Math.abs(playerState.speed || 0.0) * 240.0 * 3.6;
        const isPlayerDriftSlamPose =
          (Boolean(playerState.isDrifting) ||
            (Boolean(playerState.isBraking) && Math.abs(playerState.steerSmooth || 0.0) >= 0.35)) &&
          playerSpeedKmh >= 85.0;
        const effMinDS = isPlayerDriftSlamPose ? minDS * 1.12 : minDS;
        const effMinDLat = isPlayerDriftSlamPose ? minDLat * 1.24 : minDLat;

        // 1B. High-Speed NEAR MISS Callout (Strictly once per rival: 3.5s cooldown, >= 145 KMH, < 2.6m lateral pass, 0.9s auto-fade)
        const nearMissMaxDS = minDS + 2.8 * 0.003388; // clean side-by-side pass window
        const nearMissMaxDLat = minDLat + 2.6 * 0.003388; // < 2.6m lateral clearance
        const noCollisionActive =
          !(absDS < effMinDS && absDLat < effMinDLat) &&
          (playerState.carImpactTimer || 0) <= 0 &&
          (rival.bumpCooldown || 0) <= 0;

        if (
          absDS < nearMissMaxDS &&
          absDLat >= effMinDLat &&
          absDLat < nearMissMaxDLat &&
          absDHop < 0.0045 &&
          playerSpeedKmh >= 145.0 &&
          noCollisionActive &&
          (rival.nearMissCooldown || 0) <= 0 &&
          (rival.spinoutTimer || 0) <= 0 &&
          (rival.wreckTimer || 0) <= 0
        ) {
          rival.nearMissCooldown = 3.5;
          playerState.nearMissFlashTimer = 0.9;
          playerState.nearMissCount = (playerState.nearMissCount || 0) + 1;
          playerState.driftScore = Math.round((playerState.driftScore || 0) + 150);
          if (audioSynth && audioSynth.playNearMissPing) {
            audioSynth.playNearMissPing(Math.sign(latDelta) || 1);
          } else if (audioSynth && audioSynth.playNearMissWhoosh) {
            audioSynth.playNearMissWhoosh(Math.sign(latDelta) || 1);
          }
        }

        if (
          absDS < effMinDS &&
          absDLat < effMinDLat &&
          absDHop < 0.0040 &&
          (rival.wreckTimer || 0) <= 1.35 &&
          (rival.respawnGhostTimer || 0) <= 0.0 &&
          (playerState.wallWreckRealTimer || 0) <= 0.0 &&
          (playerState.wallRespawnHoloTimer || 0) <= 0.0 &&
          (playerState.chasmRecoveryTimer || 0) <= 0.0
        ) {
          const pushDir =
            Math.abs(latDelta) > 0.0003
              ? Math.sign(latDelta)
              : Math.abs(rival.lateralOffset) > 0.0045
                ? -Math.sign(rival.lateralOffset)
                : idx % 2 === 0
                  ? 1
                  : -1;

          // -----------------------------------------------------------------
          // HIGH-SKILL SKY-GAUNTLET TAKEDOWN PHYSICS:
          //   - Eliminates cheap 140–175 KMH low-speed knockdowns!
          //   - Bumping a rival at 140–175 KMH on guarded/interior road ONLY produces
          //     sparks, heavy metallic crunch, and a lateral shove—never a free wreck.
          //   - Allows Rival Knockdowns ONLY through two high-skill methods:
          //     1) Heavy High-Speed Slam (>= 182 KMH with >= +22 KMH closing speed delta)
          //     2) Sky-Edge Ring-Out (shoving or Drift-Slamming a rival off an open
          //        no-guardrail edge into the abyss -> EDGE TAKEDOWN!)
          //   - Wrecked cars stay heavy and grounded (max bounce <= 1.0m / 0.003388 WU).
          // -----------------------------------------------------------------
          rival.playerInitiatedContactTimer = 4.0;
          rival.playerShoveTimer = 1.15;

          const rivalContactFrame = samplePoint(rival.s);
          const isOpenEdgeHere = false;
          const roadHalfW = rivalContactFrame.halfWidth || 0.03727;

          const rivalSpeedKmh = Math.abs(rival.speed || 0.0) * 864.0;
          const forwardClosingKmh = playerSpeedKmh - rivalSpeedKmh;
          const latClosingVelKmh =
            Math.abs((playerState.lateralVel || 0.0) - (rival.lateralVel || 0.0)) * 864.0 +
            Math.abs(Math.sin(playerState.velocityHeading || 0.0)) * playerSpeedKmh;
          const closingSpeedDeltaKmh = Math.max(
            forwardClosingKmh,
            Math.max(0.0, forwardClosingKmh * 0.65) + latClosingVelKmh * 0.75
          );

          // Method 1: High-Speed Slam (>= 165 KMH with >= +18 KMH closing speed delta)
          const isHeavyHighSpeedSlam =
            playerSpeedKmh >= 165.0 &&
            closingSpeedDeltaKmh >= 18.0 &&
            (playerState.totalRaceTime || 0.0) >= 1.5;

          // Method 2: Drift-Slam Takedown (sharp sideways drift tail-whip into rival at >= 135 KMH)
          const isDriftSlamTakedown =
            isPlayerDriftSlamPose &&
            playerSpeedKmh >= 135.0 &&
            absDS <= effMinDS * 0.94 &&
            (playerState.totalRaceTime || 0.0) >= 1.5;

          const isSkyEdgeRingOut = false;

          const canHeavyTakedown =
            (rival.wreckTimer || 0.0) <= 0.0 &&
            (rival.spinoutTimer || 0.0) <= 0.0 &&
            (playerState.knockdownTriggerCooldown || 0.0) <= 0.0 &&
            (isHeavyHighSpeedSlam || isDriftSlamTakedown);

          if (canHeavyTakedown && rival.bumpCooldown <= 0) {
            // 1. GROUNDED KNOCKDOWN WRECK (<= 1.0m grounded bounce!)
            rival.isEdgeTakedown = false;
            rival.wreckTimer = 1.80;
            rival.spinoutTimer = 1.80;
            rival.spinoutDir = -pushDir || 1;
            rival.wreckChassisTilt = (-pushDir || 1) * (isSkyEdgeRingOut ? 0.28 : 0.24);
            rival.wreckRollAngle = 0.0;
            rival.wreckPitchAngle = 0.0;
            rival.wreckRollRate = (-pushDir || 1) * (11.5 + Math.random() * 3.0);
            rival.wreckPitchRate = (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 1.1);
            rival.wreckBounceCount = 0;
            rival.justBouncedWreck = false;
            rival.takedownSparkTimer = 1.65;
            rival.bumpCooldown = 2.2;
            rival.boostTimer = 0.0;

            if (isSkyEdgeRingOut) {
              // Sky-Edge Ring-Out: launch rival laterally across the unguarded sky edge into the abyss!
              rival.hopVel = -0.022;
              rival.hopHeight = -0.0006;
              rival.lateralVel = -pushDir * 0.052;
              rival.lateralOffset =
                -pushDir * Math.max(Math.abs(rival.lateralOffset) + 0.0035, roadHalfW * 0.96);
            } else {
              // Grounded High-Speed Slam bounce (strictly <= 1.0m / 0.003388 WU max height — zero vertical rocket floating!)
              rival.hopVel = 0.0135 + Math.random() * 0.0025;
              rival.hopHeight = 0.0004;
              rival.lateralVel = -pushDir * 0.038;
              const maxPushLat = Math.max(0.0068, roadHalfW - 0.0036);
              rival.lateralOffset = THREE.MathUtils.clamp(
                playerState.lateralOffset - pushDir * (minDLat + 0.0024),
                -maxPushLat,
                maxPushLat
              );
            }
            rival.speed = Math.min(Math.max(rival.speed * 0.58, 0.055), 0.095);

            // Attacker Momentum Surge: preserve speed cleanly on Takedown!
            const surgeDeltaWu = 6.0 / 864.0;
            const boostedSpeed = Math.min(0.30, Math.max(playerState.speed || 0.0, 0.145) + surgeDeltaWu);
            playerState.speed = boostedSpeed;
            playerState.takedownSpeedFloor = boostedSpeed;
            playerState.takedownSurgeTimer = 0.50;

            // Track consecutive Knockdown Combo within 12.0s window with 0.45s anti-double-count cooldown!
            const nextCombo =
              (playerState.knockdownComboTimer || 0.0) > 0.0
                ? (playerState.knockdownComboCount || 0) + 1
                : 1;
            const kdLabel = isSkyEdgeRingOut ? 'EDGE TAKEDOWN!' : 'HIGH-SPEED SLAM';

            playerState.knockdownTriggerCooldown = 0.45;
            playerState.knockdownComboCount = nextCombo;
            playerState.knockdownComboTimer = 12.0;
            playerState.knockdownFlashTimer = 2.35;
            playerState.knockdownType = kdLabel;
            playerState.knockdownVictimName = rival.name;
            playerState.knockdownStabilizeTimer = 0.95;
            playerState.justTriggeredKnockdown = true;
            playerState.knockdownRivalId = rival.id;
            playerState.knockdownSide = pushDir || 1;
            playerState.raceKnockdownCount = (playerState.raceKnockdownCount || 0) + 1;
            if (!Array.isArray(playerState.raceKnockedDownRivalIds)) {
              playerState.raceKnockedDownRivalIds = [];
            }
            if (!playerState.raceKnockedDownRivalIds.includes(rival.id)) {
              playerState.raceKnockedDownRivalIds.push(rival.id);
            }

            // Crisp 0.045s hit-stop punch (followed by 0.95s 0.22x blackout slow-mo in main.js)
            playerState.hitStopTimer = 0.045;
            playerState.carImpactTimer = 0.30;
            playerState.cameraShake = 0.68;
            playerState.actionBanner = isSkyEdgeRingOut
              ? 'EDGE TAKEDOWN!'
              : `KNOCKDOWN ×${nextCombo}`;
            playerState.actionBannerColor = isSkyEdgeRingOut ? '#38bdf8' : '#facc15';
            playerState.actionBannerTimer = 1.95;
            if (isSkyEdgeRingOut) {
              playerState.stuntCalloutText = 'EDGE TAKEDOWN! · SKY RING-OUT';
              playerState.stuntCalloutType = 'barrel_takedown';
              playerState.stuntCalloutTimer = 1.95;
            }
            playerState.driftScore = Math.round(
              (playerState.driftScore || 0) + (isSkyEdgeRingOut ? 900 : 750) * nextCombo
            );

            if (
              playerState.pendingImpacts &&
              playerState.pendingImpactCount < playerState.pendingImpacts.length
            ) {
              _contactPos
                .copy(rival.position)
                .addScaledVector(rivalContactFrame.normal, 0.0018);
              _contactNorm
                .copy(rivalContactFrame.right)
                .multiplyScalar(-pushDir)
                .addScaledVector(rivalContactFrame.normal, 0.48)
                .normalize();
              const slot = playerState.pendingImpacts[playerState.pendingImpactCount++];
              slot.pos.copy(_contactPos);
              slot.normal.copy(_contactNorm);
              slot.severity = 1.0;
            }
            if (globalCollisionAudioCooldown <= 0 && audioSynth) {
              globalCollisionAudioCooldown = 0.55;
              if (audioSynth.playRailImpact) {
                audioSynth.playRailImpact(1.0);
              }
              if (audioSynth.playExplosion) {
                audioSynth.playExplosion();
              }
            }
          } else if ((rival.wreckTimer || 0) <= 0) {
            // 2. 140–175 KMH BUMP / LATERAL SHOVE (No Free Low-Speed Wreck!):
            //    Produces sparks, heavy metallic crunch, and a lateral shove (which can push a rival toward an open edge).
            const isLongitudinalRam = absDLat < 0.0036 && absDS > 0.0078;
            const maxPushLat = isOpenEdgeHere
              ? roadHalfW * 1.02
              : Math.max(0.0068, roadHalfW - 0.0036);
            const softResolve = 1.0 - Math.exp(-22.0 * dt);
            const shoveMag = isPlayerDriftSlamPose ? 0.032 : 0.025;

            if (isLongitudinalRam) {
              const overlapS = Math.max(0.0, minDS - absDS);
              if (signedDS < 0) {
                const pushRivalS = overlapS * 0.92 + 0.0004;
                rival.totalDistanceTraveled += pushRivalS;
                rival.s = ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
                rival.lateralVel = THREE.MathUtils.lerp(rival.lateralVel || 0, -pushDir * 0.022, softResolve);
                rival.targetLane = THREE.MathUtils.clamp(
                  rival.lateralOffset - pushDir * 0.0095,
                  -maxPushLat * 0.85,
                  maxPushLat * 0.85
                );
                if ((playerState.takedownSurgeTimer || 0.0) <= 0.0) {
                  playerState.speed *= 0.985;
                }
              } else {
                const pushRivalBackS = overlapS * 0.92 + 0.0004;
                rival.totalDistanceTraveled -= pushRivalBackS;
                rival.s = ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
                rival.lateralVel = THREE.MathUtils.lerp(rival.lateralVel || 0, -pushDir * 0.020, softResolve);
                rival.targetLane = THREE.MathUtils.clamp(
                  -pushDir * 0.0096,
                  -maxPushLat * 0.85,
                  maxPushLat * 0.85
                );
              }
            } else {
              // Crisp, Zero-Merging Door-to-Door Side-Scrape Separation & Lateral Shove
              const targetRivalLat = playerState.lateralOffset - pushDir * (minDLat + 0.0006);
              const clampedRivalLat = THREE.MathUtils.clamp(targetRivalLat, -maxPushLat, maxPushLat);
              rival.lateralOffset = THREE.MathUtils.lerp(
                rival.lateralOffset,
                clampedRivalLat,
                1.0 - Math.exp(-38.0 * dt)
              );
              if (Math.abs(playerState.lateralOffset - rival.lateralOffset) < minDLat * 0.94) {
                rival.lateralOffset = clampedRivalLat;
              }
              const remainingOverlap = minDLat - Math.abs(playerState.lateralOffset - rival.lateralOffset);
              if (remainingOverlap > 0.0004) {
                playerState.knockbackLateralVel = pushDir * Math.max(0.0082, Math.abs(playerState.knockbackLateralVel || 0));
                const sSign = signedDS >= 0 ? -1 : 1;
                rival.totalDistanceTraveled += sSign * (minDS - absDS) * 0.45;
                rival.s = ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
              }

              rival.lateralVel = THREE.MathUtils.lerp(
                rival.lateralVel || 0.0,
                -pushDir * shoveMag,
                softResolve
              );
              rival.targetLane = THREE.MathUtils.clamp(
                rival.lateralOffset - pushDir * 0.0095,
                -maxPushLat * 0.85,
                maxPushLat * 0.85
              );
            }

            const isStartLaunchGrace = (playerState.totalRaceTime || 0.0) < 1.8;
            if (rival.bumpCooldown <= 0 && !isStartLaunchGrace) {
              rival.bumpCooldown = 0.55;
              // Heavy lateral wobble + 12-16% speed scrub + sparks + metallic crunch (no free wreck!)
              rival.wobbleTimer = 0.78;
              rival.wobbleDir = -pushDir || 1;
              const glancingSpeedRetention = 0.84 + Math.random() * 0.05;
              rival.speed = Math.max(0.065, rival.speed * glancingSpeedRetention);
              rival.lateralVel = -pushDir * shoveMag;

              playerState.carImpactTimer = 0.20;
              playerState.knockbackLateralVel = pushDir * (isLongitudinalRam ? 0.0038 : 0.0068);
              if ((playerState.takedownSurgeTimer || 0.0) <= 0.0) {
                playerState.speed *= isLongitudinalRam ? 0.978 : 0.988;
              }
              playerState.headingYaw = THREE.MathUtils.clamp(
                (playerState.headingYaw || 0.0) - pushDir * 0.032,
                -0.32,
                0.32
              );
              rival.headingYaw = THREE.MathUtils.clamp(
                rival.headingYaw + pushDir * 0.095,
                -0.26,
                0.26
              );
              playerState.cameraShake = Math.max(
                playerState.cameraShake || 0.0,
                isLongitudinalRam ? 0.24 : 0.22
              );
              if (
                playerState.pendingImpacts &&
                playerState.pendingImpactCount < playerState.pendingImpacts.length
              ) {
                _contactPos
                  .copy(rival.position)
                  .addScaledVector(rivalContactFrame.normal, 0.0016);
                _contactNorm
                  .copy(rivalContactFrame.right)
                  .multiplyScalar(-pushDir)
                  .addScaledVector(rivalContactFrame.normal, 0.35)
                  .normalize();
                const slot = playerState.pendingImpacts[playerState.pendingImpactCount++];
                slot.pos.copy(_contactPos);
                slot.normal.copy(_contactNorm);
                slot.severity = 0.75;
              }
              if (globalCollisionAudioCooldown <= 0 && audioSynth && audioSynth.playRailImpact) {
                globalCollisionAudioCooldown = 0.35;
                audioSynth.playRailImpact(0.75);
              }
            }
          }
        }
      }
    }

    // Post-collision Rival-vs-Rival separation pass: guarantees player shoves/takedowns
    // NEVER push one rival car inside another rival car!
    if (isRacing) {
      resolveRivalToRivalSeparation(3);
    }

    // Update 3D World Transforms on the track spline (strictly grounded on 4 tires, zero merging!)
    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      if (rival.eliminated) continue;

      const frame = samplePoint(rival.s, _sampleFrame);
      const frontF = samplePoint(rival.s + RIVAL_WHEELBASE_HALF, _frontAxleFrame);
      const rearF = samplePoint(rival.s - RIVAL_WHEELBASE_HALF, _rearAxleFrame);

      _frontAxlePos.copy(frontF.pos).addScaledVector(frontF.right, rival.lateralOffset);
      _rearAxlePos.copy(rearF.pos).addScaledVector(rearF.right, rival.lateralOffset);
      _wbTangent.subVectors(_frontAxlePos, _rearAxlePos);
      if (_wbTangent.lengthSq() > 1e-10) {
        _wbTangent.normalize();
      } else {
        _wbTangent.copy(frame.tangent);
      }
      _wbNormal.copy(frame.normal).add(frontF.normal).add(rearF.normal).normalize();
      _left.crossVectors(_wbNormal, _wbTangent).normalize();
      _wbNormal.crossVectors(_wbTangent, _left).normalize();

      const midAxleY = 0.5 * (_frontAxlePos.y + _rearAxlePos.y);
      const centerRoadY = frame.pos.y + frame.right.y * rival.lateralOffset;
      const crestLift = Math.max(0.0, centerRoadY - midAxleY) * 0.5;

      rival.normal.copy(_wbNormal);
      rival.position
        .copy(frame.pos)
        .addScaledVector(frame.right, rival.lateralOffset)
        .addScaledVector(_wbNormal, 0.00025 + crestLift + rival.hopHeight);
      rival.roofWorldPos
        .copy(rival.position)
        .addScaledVector(_wbNormal, rival.roofLiftWorld || 0.0046);
      const rHalfW = frame.halfWidth || 0.03049;
      const rOnDirt =
        Boolean(frame.hasDirtShoulder) &&
        (rival.hopHeight || 0) <= 0.0006 &&
        Math.abs(rival.lateralOffset || 0) >= rHalfW - 0.0032;
      rival.onDirtShoulder = rOnDirt;
      rival.dirtShoulderSide = rOnDirt ? (rival.lateralOffset >= 0 ? 1 : -1) : 0;

      rival.mesh.position.copy(rival.position);

      // Holographic re-materialization pulse during 0.95s post-wreck respawn
      if ((rival.respawnGhostTimer || 0) > 0) {
        rival.mesh.visible =
          rivalsEnabled &&
          (Math.floor(tSec * 24.0) % 2 === 0 || rival.respawnGhostTimer < 0.14);
      } else {
        rival.mesh.visible = rivalsEnabled;
      }

      _rotMat.makeBasis(_left, _wbNormal, _wbTangent);
      _baseQuat.setFromRotationMatrix(_rotMat);
      let rivalStuntYaw = 0.0;
      if ((rival.stuntSpinTimer || 0) > 0.05 && (rival.hopHeight || 0) > 0.0008) {
        const spinP = 1.0 - Math.min(1.0, Math.max(0.0, (rival.stuntSpinTimer - 0.08) / 0.56));
        const easedP = spinP * spinP * (3.0 - 2.0 * spinP);
        rivalStuntYaw = (rival.stuntSpinDir || 1) * easedP * Math.PI * 2.0;
      }
      const visualBodyYaw =
        rival.headingYaw + (rival.driftAngle || 0.0) + rivalStuntYaw;
      _yawQuat.setFromAxisAngle(_wbNormal, visualBodyYaw);
      rival.mesh.quaternion.copy(_yawQuat.multiply(_baseQuat));

      if ((rival.wreckTimer || 0) > 0) {
        // Asphalt 8 Violent Knockdown Tumble & Barrel Roll along the tarmac!
        // Lift pivot slightly when rolled on side/roof so the car tumbles cleanly over asphalt without clipping underground
        const rollClearance = Math.abs(Math.sin(rival.wreckRollAngle || 0.0)) * 0.00155;
        rival.mesh.position.addScaledVector(_wbNormal, rollClearance);
        _tumbleEuler.set(
          rival.wreckPitchAngle || 0.0,
          0.0,
          rival.wreckRollAngle || 0.0,
          'YXZ'
        );
        _tumbleQuat.setFromEuler(_tumbleEuler);
        rival.mesh.quaternion.multiply(_tumbleQuat);

        // Floating Red 'X' Wreck Marker above the tumbling rival!
        if (rival.wreckXSprite) {
          rival.wreckXSprite.visible = rivalsEnabled;
          rival.wreckXSprite.position
            .copy(rival.position)
            .addScaledVector(_wbNormal, 0.0076 + rollClearance);
          const popT = THREE.MathUtils.clamp((2.05 - rival.wreckTimer) / 0.14, 0.0, 1.0);
          const popScale =
            (0.0056 + 0.0022 * Math.sin(popT * Math.PI * 0.72)) *
            (1.0 + 0.08 * Math.sin(tSec * 18.0));
          rival.wreckXSprite.scale.set(popScale, popScale, 1.0);
          rival.wreckXSprite.material.opacity = THREE.MathUtils.clamp(
            rival.wreckTimer / 0.35,
            0.0,
            0.98
          );
        }
      } else {
        if (rival.wreckXSprite) {
          rival.wreckXSprite.visible = false;
        }
        if ((rival.wobbleTimer || 0) > 0) {
          // Glancing Blow heavy lateral chassis wobble (~6 deg oscillating roll)
          const wobEnv = Math.min(1.0, rival.wobbleTimer / 0.78);
          const wobRoll =
            (rival.wobbleDir || 1) * Math.sin(rival.wobbleTimer * 22.0) * 0.105 * wobEnv;
          _tumbleEuler.set(0, 0, wobRoll, 'YXZ');
          _tumbleQuat.setFromEuler(_tumbleEuler);
          rival.mesh.quaternion.multiply(_tumbleQuat);
        } else if ((rival.spinoutTimer || 0) > 0) {
          const spinFrac = Math.min(1.0, rival.spinoutTimer / 1.25);
          const skidBodyRoll = Math.sin(tSec * 14.0 + idx) * 0.036 * spinFrac;
          _tumbleEuler.set(0, 0, skidBodyRoll, 'YXZ');
          _tumbleQuat.setFromEuler(_tumbleEuler);
          rival.mesh.quaternion.multiply(_tumbleQuat);
        } else {
          // Grounded visual chassis suspension weight (~4.5° max lateral roll & accel squat / brake nose-dive pitch)
          const rCurSpeed = rival.speed || 0.0;
          const rSpeedNorm = THREE.MathUtils.clamp(rCurSpeed / 0.145, 0.0, 1.25);
          const prevSpd = rival.prevSuspSpeed ?? rCurSpeed;
          const rLongAccel = THREE.MathUtils.clamp(
            (rCurSpeed - prevSpd) / Math.max(0.004, dt),
            -0.35,
            0.35
          );
          rival.prevSuspSpeed = rCurSpeed;

          const rWeaveNorm = THREE.MathUtils.clamp((rival.lateralVel || 0.0) / 0.0075, -1.1, 1.1);
          // Lateral body roll into left/right turns & lane weaves (~4.5° / 0.0785 rad max)
          const targetRivalRoll = THREE.MathUtils.clamp(
            -(rival.headingYaw || 0.0) * (0.45 + 0.55 * rSpeedNorm) * 0.42 +
              rWeaveNorm * 0.042 -
              (rival.driftAngle || 0.0) * 0.24 -
              THREE.MathUtils.clamp((frame.signedCurvature || 0.0) * rSpeedNorm * 0.026, -0.028, 0.028),
            -0.0785,
            0.0785
          );

          // Longitudinal pitch: rear squat during hard acceleration, subtle nose-dive when braking/drifting
          const isCorneringHard = Math.abs(rival.driftAngle || 0.0) > 0.04;
          const targetRivalPitch = THREE.MathUtils.clamp(
            (rLongAccel > 0.004 ? -rLongAccel * 0.16 : -rLongAccel * 0.20) +
              (isCorneringHard ? 0.018 : 0.0),
            -0.036,
            0.038
          );

          const subDt = Math.min(0.016, Math.max(0.001, dt));
          const rRollForce = (targetRivalRoll - (rival.suspRoll || 0.0)) * 145.0 - (rival.suspRollVel || 0.0) * 20.5;
          rival.suspRollVel = (rival.suspRollVel || 0.0) + rRollForce * subDt;
          rival.suspRoll = THREE.MathUtils.clamp(
            (rival.suspRoll || 0.0) + rival.suspRollVel * subDt,
            -0.0785,
            0.0785
          );

          const rPitchForce = (targetRivalPitch - (rival.suspPitch || 0.0)) * 165.0 - (rival.suspPitchVel || 0.0) * 22.5;
          rival.suspPitchVel = (rival.suspPitchVel || 0.0) + rPitchForce * subDt;
          rival.suspPitch = THREE.MathUtils.clamp(
            (rival.suspPitch || 0.0) + rival.suspPitchVel * subDt,
            -0.042,
            0.044
          );

          _tumbleEuler.set(rival.suspPitch, 0.0, rival.suspRoll, 'YXZ');
          _tumbleQuat.setFromEuler(_tumbleEuler);
          rival.mesh.quaternion.multiply(_tumbleQuat);
        }
      }

      // Pure Reflex Mode: Blue Nitro exhaust flames stay permanently hidden
      if (rival.exhaustFlameGroup) {
        rival.exhaustFlameGroup.visible = false;
      }

      // Update 3D Amber-Red Side Lunge Indicator Flash (Aggressor VIPER telegraph!)
      if (rival.leftLungeIndicator && rival.rightLungeIndicator) {
        const telegraphOn =
          (rival.lungeTelegraphTimer || 0) > 0 &&
          Math.floor(tSec * 22.0) % 2 === 0;
        const lungeActiveOn = (rival.lungeActiveTimer || 0) > 0;
        const showLeftSide = (telegraphOn || lungeActiveOn) && rival.lungeDir < 0;
        const showRightSide = (telegraphOn || lungeActiveOn) && rival.lungeDir > 0;
        rival.leftLungeIndicator.visible = showLeftSide;
        rival.rightLungeIndicator.visible = showRightSide;
      }

      // Spin wheels & counter-steer front wheels during AI corner drifting
      const frontWheelSteer =
        rival.isDrifting && Math.abs(rival.driftAngle || 0) > 0.05
          ? rival.headingYaw - rival.driftAngle * 0.68
          : rival.headingYaw;
      if (rival.cosmoCar) {
        rival.cosmoCar.spinWheels(rival.speed * dt);
        rival.cosmoCar.steerFrontWheels(frontWheelSteer);
      } else if (rival.s64WheelUpdater) {
        rival.s64WheelUpdater(dt, rival.speed, (rival.boostTimer || 0) > 0);
      } else {
        const spinDelta = (rival.speed / 0.002) * dt;
        for (let wIdx = 0; wIdx < rival.wheels.length; wIdx++) {
          rival.wheels[wIdx].rotation.x += spinDelta;
        }
      }
    }

    return getPlayerRank(playerState);
  }

  function reset(options = null) {
    const shouldRandomize = options !== false && !(options && options.skipRandomize);
    if (shouldRandomize) {
      applyRivalLoadoutAssignments(options && typeof options === 'object' ? options : null);
    }
    if (options && typeof options === 'object' && 'duelRivalId' in options) {
      activeDuelRivalId = options.duelRivalId ? String(options.duelRivalId) : null;
    } else if (!options || !options.skipRandomize) {
      activeDuelRivalId = null;
    }

    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      const cfg = RIVAL_CONFIGS[idx];
      const isExcludedFromDuel = Boolean(activeDuelRivalId && rival.id !== activeDuelRivalId);
      const isDuelOpponent = Boolean(activeDuelRivalId && rival.id === activeDuelRivalId);
      const gridSlot = resolveRivalGridSlot(idx, cfg);
      const duelOffset = isDuelOpponent ? 0.032 : gridSlot.signedOffsetFromStart;
      const duelArc = isDuelOpponent
        ? ((gridStartBase + duelOffset) % totalLength + totalLength) % totalLength
        : gridSlot.s;
      const duelLat = isDuelOpponent ? 0.0115 : gridSlot.lateralOffset;

      rival.totalDistanceTraveled = duelOffset;
      rival.s = duelArc;
      rival.lateralOffset = duelLat;
      rival.lateralVel = 0.0;
      rival.targetLane = duelLat;
      rival.speed = 0.0;
      rival.headingYaw = gridSlot.headingYaw || 0.0;
      rival.lapCount = 1;
      rival.nitroSegments = 0;
      rival.isDrifting = false;
      rival.driftAngle = 0.0;
      rival.lungeTelegraphTimer = 0.0;
      rival.lungeActiveTimer = 0.0;
      rival.lungeCooldown = 2.5;
      rival.lungeDir = 0;
      rival.wreckTimer = 0.0;
      rival.wreckChassisTilt = 0.0;
      rival.wreckRollAngle = 0.0;
      rival.wreckPitchAngle = 0.0;
      rival.wreckRollRate = 0.0;
      rival.wreckPitchRate = 0.0;
      rival.wreckBounceCount = 0;
      rival.justBouncedWreck = false;
      rival.respawnGhostTimer = 0.0;
      rival.wobbleTimer = 0.0;
      rival.wobbleDir = 1;
      rival.spinoutTimer = 0.0;
      rival.spinoutDir = 1;
      rival.takedownSparkTimer = 0.0;
      rival.bumpCooldown = 0.0;
      rival.boostTimer = 0.0;
      rival.hopHeight = 0.0;
      rival.hopVel = 0.0;
      rival.heldItem = null;
      rival.itemCooldown = 6.5 + idx * 1.6;
      rival.rank = isDuelOpponent ? 1 : idx + 1;
      rival.eliminated = isExcludedFromDuel;
      rival.mesh.visible = rivalsEnabled && !isExcludedFromDuel;
      if (rival.wreckXSprite) rival.wreckXSprite.visible = false;
      if (rival.exhaustFlameGroup) rival.exhaustFlameGroup.visible = false;
      if (rival.leftLungeIndicator) rival.leftLungeIndicator.visible = false;
      if (rival.rightLungeIndicator) rival.rightLungeIndicator.visible = false;

      const frame = samplePoint(rival.s, _sampleFrame);
      const frontF = samplePoint(rival.s + RIVAL_WHEELBASE_HALF, _frontAxleFrame);
      const rearF = samplePoint(rival.s - RIVAL_WHEELBASE_HALF, _rearAxleFrame);
      _frontAxlePos.copy(frontF.pos).addScaledVector(frontF.right, rival.lateralOffset);
      _rearAxlePos.copy(rearF.pos).addScaledVector(rearF.right, rival.lateralOffset);
      _wbTangent.subVectors(_frontAxlePos, _rearAxlePos);
      if (_wbTangent.lengthSq() > 1e-10) {
        _wbTangent.normalize();
      } else {
        _wbTangent.copy(frame.tangent);
      }
      _wbNormal.copy(frame.normal).add(frontF.normal).add(rearF.normal).normalize();
      _left.crossVectors(_wbNormal, _wbTangent).normalize();
      _wbNormal.crossVectors(_wbTangent, _left).normalize();

      rival.normal.copy(_wbNormal);
      rival.position
        .copy(frame.pos)
        .addScaledVector(frame.right, rival.lateralOffset)
        .addScaledVector(_wbNormal, 0.00025);
      rival.roofWorldPos
        .copy(rival.position)
        .addScaledVector(_wbNormal, rival.roofLiftWorld || 0.0046);
      rival.mesh.position.copy(rival.position);

      _rotMat.makeBasis(_left, _wbNormal, _wbTangent);
      _baseQuat.setFromRotationMatrix(_rotMat);
      _yawQuat.setFromAxisAngle(_wbNormal, rival.headingYaw);
      rival.mesh.quaternion.copy(_yawQuat.multiply(_baseQuat));
    }
  }

  function setSplineData(newSplineData) {
    if (!newSplineData || !Array.isArray(newSplineData.samples)) return;
    samples = newSplineData.samples;
    N = samples.length;
    totalLength = newSplineData.total_length_m || 3.2825;
    gridSlots = Array.isArray(newSplineData.gridSlots) ? newSplineData.gridSlots : [];
    splitGapConfig = newSplineData.splitGapConfig || null;
    startFinishArc = samples[Math.min(newSplineData.startFinishIdx ?? 1, N - 1)].arc_length_m;
    gridStartBase = startFinishArc;
    reset({ skipRandomize: true });
  }

  // Initialize exact starting grid transforms at boot
  reset({ skipRandomize: true });

  function triggerBarrelTakedown(rival, playerState, playerAssisted = true) {
    if (!rival || (rival.wreckTimer || 0.0) > 0.0) return;

    const spinDir = rival.lateralOffset >= 0 ? -1 : 1;
    rival.wreckTimer = 1.80;
    rival.spinoutTimer = 1.80;
    rival.spinoutDir = spinDir;
    rival.wreckChassisTilt = spinDir * 0.28;
    rival.wreckRollAngle = 0.0;
    rival.wreckPitchAngle = 0.0;
    rival.wreckRollRate = spinDir * (12.8 + Math.random() * 3.2);
    rival.wreckPitchRate = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 1.2);
    rival.wreckBounceCount = 0;
    rival.justBouncedWreck = false;
    rival.takedownSparkTimer = 1.75;
    rival.bumpCooldown = 2.2;
    rival.hopVel = 0.021 + Math.random() * 0.005;
    rival.hopHeight = 0.0005;
    rival.boostTimer = 0.0;
    rival.lateralVel = spinDir * 0.036;
    rival.speed = Math.min(Math.max((rival.speed || 0.08) * 0.45, 0.045), 0.085);

    if (playerAssisted && playerState) {
      const nextCombo =
        (playerState.knockdownComboTimer || 0.0) > 0.0
          ? (playerState.knockdownComboCount || 0) + 1
          : 1;
      playerState.knockdownTriggerCooldown = 0.45;
      playerState.knockdownComboCount = nextCombo;
      playerState.knockdownComboTimer = 12.0;
      playerState.knockdownFlashTimer = 2.35;
      playerState.knockdownType = 'BARREL TAKEDOWN';
      playerState.knockdownVictimName = rival.name;
      playerState.knockdownStabilizeTimer = 0.95;
      playerState.justTriggeredKnockdown = true;
      playerState.knockdownRivalId = rival.id;
      playerState.knockdownSide = -spinDir || 1;
      playerState.raceKnockdownCount = (playerState.raceKnockdownCount || 0) + 1;
      playerState.raceBarrelTakedownCount = (playerState.raceBarrelTakedownCount || 0) + 1;
      if (!Array.isArray(playerState.raceKnockedDownRivalIds)) {
        playerState.raceKnockedDownRivalIds = [];
      }
      if (!playerState.raceKnockedDownRivalIds.includes(rival.id)) {
        playerState.raceKnockedDownRivalIds.push(rival.id);
      }
      playerState.hitStopTimer = 0.045;
      playerState.cameraShake = 0.78;
      playerState.stuntCalloutText = 'BARREL TAKEDOWN!';
      playerState.stuntCalloutType = 'barrel_takedown';
      playerState.stuntCalloutTimer = 1.65;
      playerState.actionBanner = 'BARREL TAKEDOWN!';
      playerState.actionBannerColor = '#f97316';
      playerState.actionBannerTimer = 1.85;
      playerState.driftScore = Math.round((playerState.driftScore || 0) + 900 * nextCombo);
    }
  }

  return {
    rootGroup,
    rivals,
    update,
    reset,
    setSplineData,
    attachS64RivalModels,
    attachCosmoRivalModels,
    setAllPoolCarsVisibleForCompile,
    randomizeRivalLoadouts: applyRivalLoadoutAssignments,
    getPlayerRank,
    getActiveRacersCount,
    eliminateLastPlace,
    setEnabled,
    triggerBarrelTakedown,
    getActiveDuelRivalId: () => activeDuelRivalId,
    getRivalsData: () =>
      rivals
        .filter((r) => !activeDuelRivalId || r.id === activeDuelRivalId)
        .map((r) => ({
          id: r.id,
          name: r.name,
          color: r.color,
          carId: r.carId,
          carName: r.carName,
          rank: r.rank,
          isLeader: r.rank === 1 && !r.eliminated,
          eliminated: Boolean(r.eliminated),
          totalDistanceTraveled: r.totalDistanceTraveled || 0,
          speedKmh: Math.round(Math.abs(r.speed) * 240.0 * 3.6),
          position: [r.position.x, r.position.y, r.position.z],
          roofWorldPos: [r.roofWorldPos.x, r.roofWorldPos.y, r.roofWorldPos.z],
        })),
  };
}
