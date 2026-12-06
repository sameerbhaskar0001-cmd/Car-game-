import * as THREE from 'three';
import { createNitroBottlePickupSystem } from '../scene/NitroBottlePickups.js';

/**
 * Phase 3B-2 (Refined v2): Track Boost Pads, Dual Straight-Runway Stunt Ramps & 3D Nitro Bottle Pickups Manager.
 *
 * Key Refinements:
 *   1. Max 2 Stunt Ramps Per Track (1 Flat Spin + 1 Compact Half-Cut Barrel-Roll), placed ONLY on the
 *      two straightest long straightaways of any map where the entire approach + ramp + 80m airborne
 *      landing runway (`[idx - 10 .. idx + 28]`) is straight and obstacle-free.
 *   2. Exact Launch-to-Landing Chord Alignment (`rampAimYaw`): Each ramp is oriented along the straight
 *      runway chord to its landing zone so no ramp ever aims off-track into a curve, allowing cars to
 *      fly along a true straight ballistic trajectory in mid-air with zero artificial mid-air turning.
 *   3. Mathematically Flush Compact Half-Cut Tilted Barrel-Roll Ramp (`4.6m` wide x `11.2m` long,
 *      strictly linear lateral bank from `0.42m` inner cut to `2.70m` outer edge = `26.4°` tilt) with
 *      exact tangent-basis chevron/lip alignment and enclosed vertical support posts (zero scattered/poking parts).
 *   4. Long-Range 250m+ Visibility & Premium Arcade Neon Colors:
 *      - Normal Flat Spin Ramp: Cobalt-Titanium illuminated deck + Electric Sky-Cyan (#00e5ff) & Ice-White (#ffffff)
 *        rails, 5 animated deck chevrons, tall glowing side beacon fins, and 3 hovering translucent holographic `>>>` arrows.
 *      - Half-Cut Barrel-Roll Ramp: Royal-Violet illuminated deck + Rich Hyper-Violet (#a855f7) & Sunburst Gold (#fbbf24)
 *        rails, 5 flush-banked animated chevrons, tall glowing outer wing fin, and 3 hovering angled holographic `>>>` arrows.
 */

const WORLD_UNITS_PER_METER = 0.003388; // 18.0m road width = 0.060984 world units

// Ramp Type A: 50% Road-Width Flat Spin Ramp (~8.4m deck width occupying one 9.0m half of the 18.0m road)
const FLAT_RAMP_WIDTH = 8.4 * WORLD_UNITS_PER_METER; // 0.02846 world units
const FLAT_RAMP_HALF_W = FLAT_RAMP_WIDTH * 0.5; // 0.01423 world units
const FLAT_RAMP_LENGTH = 13.0 * WORLD_UNITS_PER_METER; // 0.04404 world units
const FLAT_RAMP_HALF_L = FLAT_RAMP_LENGTH * 0.5; // 0.02202 world units
const FLAT_RAMP_PEAK_H = 2.15 * WORLD_UNITS_PER_METER; // 0.00728 world units (~2.15m launch lip)
const FLAT_RAMP_LAT_CENTER = 4.35 * WORLD_UNITS_PER_METER; // ±0.01474 world units from road center

// Ramp Type B: Compact Half-Cut Tilted Barrel-Roll Ramp (~4.6m wide x ~11.2m long, ~26.4° linear lateral tilt)
const BARREL_RAMP_WIDTH = 4.6 * WORLD_UNITS_PER_METER; // 0.01558 world units
const BARREL_RAMP_HALF_W = BARREL_RAMP_WIDTH * 0.5; // 0.00779 world units
const BARREL_RAMP_LENGTH = 11.2 * WORLD_UNITS_PER_METER; // 0.03795 world units
const BARREL_RAMP_HALF_L = BARREL_RAMP_LENGTH * 0.5; // 0.01897 world units
const BARREL_RAMP_INNER_H = 0.42 * WORLD_UNITS_PER_METER; // 0.00142 world units inner cut lip
const BARREL_RAMP_BANK_RISE = 2.28 * WORLD_UNITS_PER_METER; // +0.00772 outer bank rise -> 2.70m outer crest (~26.4° tilt)
const BARREL_RAMP_LAT_CENTER = 5.55 * WORLD_UNITS_PER_METER; // ±0.01880 world units outer lane center
const BARREL_RAMP_TILT_RAD = Math.atan2(BARREL_RAMP_BANK_RISE, BARREL_RAMP_WIDTH); // ~26.36° exact geometric tilt

const RAMP_BASE_SKIRT_Y = -0.00058; // Embedded below road crown so ramps never float on slopes

/**
 * Evaluates curved height y(u) of Ramp Type A (Flat Spin Ramp) for longitudinal u in [0..1].
 */
function evalFlatRampHeight(u) {
  const c = THREE.MathUtils.clamp(u, 0.0, 1.0);
  return FLAT_RAMP_PEAK_H * (0.32 * c + 0.68 * c * c);
}

/**
 * Evaluates strictly linear-banked height y(u, v) of Ramp Type B (Half-Cut Tilted Barrel-Roll Ramp)
 * for longitudinal u in [0..1] and lateral v in [0..1] (v=0 inner low edge, v=1 outer high edge).
 * Strictly linear in v so chevrons, deck stripes, and launch-lip bar lie 100% flush with zero clipping!
 */
function evalBarrelRampHeight(u, v) {
  const cu = THREE.MathUtils.clamp(u, 0.0, 1.0);
  const cv = THREE.MathUtils.clamp(v, 0.0, 1.0);
  const longProfile = 0.30 * cu + 0.70 * cu * cu;
  return longProfile * (BARREL_RAMP_INNER_H + cv * BARREL_RAMP_BANK_RISE);
}

/**
 * Computes exact surface-tangent quaternion at (u, v=0.5) on a ramp deck in local ramp space
 * (+X = left, +Y = up, +Z = forward), eliminating Euler order ambiguity completely.
 */
const _surfLeft = new THREE.Vector3();
const _surfFwd = new THREE.Vector3();
const _surfUp = new THREE.Vector3();
const _surfMat = new THREE.Matrix4();

function getFlushRampSurfaceQuaternion({ halfW, halfL, u, sideSign = 1, isBarrel = false }) {
  const u0 = Math.max(0.0, u - 0.025);
  const u1 = Math.min(1.0, u + 0.025);
  const dz = Math.max(1e-5, (u1 - u0) * 2.0 * halfL);

  if (!isBarrel) {
    const dy = evalFlatRampHeight(u1) - evalFlatRampHeight(u0);
    _surfLeft.set(1, 0, 0);
    _surfFwd.set(0, dy, dz).normalize();
    _surfUp.crossVectors(_surfFwd, _surfLeft).normalize();
    _surfFwd.crossVectors(_surfLeft, _surfUp).normalize();
    _surfMat.makeBasis(_surfLeft, _surfUp, _surfFwd);
    return new THREE.Quaternion().setFromRotationMatrix(_surfMat);
  }

  // For barrel_roll:
  // sideSign >= 0 (right lane): +X (left/inner) is low (v=0), -X (right/outer) is high (v=1) => dy across +X is (yInner - yOuter) < 0
  // sideSign < 0  (left lane):  +X (left/outer) is high (v=1), -X (right/inner) is low (v=0) => dy across +X is (yOuter - yInner) > 0
  const yInner = evalBarrelRampHeight(u, 0.0);
  const yOuter = evalBarrelRampHeight(u, 1.0);
  const dyAcrossPlusX = sideSign >= 0 ? yInner - yOuter : yOuter - yInner;
  const dyFwd = evalBarrelRampHeight(u1, 0.5) - evalBarrelRampHeight(u0, 0.5);

  _surfLeft.set(2.0 * halfW, dyAcrossPlusX, 0.0).normalize();
  _surfFwd.set(0.0, dyFwd, dz).normalize();
  _surfUp.crossVectors(_surfFwd, _surfLeft).normalize();
  _surfFwd.crossVectors(_surfLeft, _surfUp).normalize();
  _surfMat.makeBasis(_surfLeft, _surfUp, _surfFwd);
  return new THREE.Quaternion().setFromRotationMatrix(_surfMat);
}

/**
 * Builds an indexed BufferGeometry for a curved or linear-banked ramp deck with verified
 * outward-facing triangle winding (CCW from outside in right-handed +X=left, +Y=up, +Z=forward).
 */
function buildVerifiedOutwardRampDeckGeometry({
  halfW,
  halfL,
  segmentsU = 14,
  segmentsV = 4,
  heightFn,
}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  const pushVertex = (x, y, z, u = 0, v = 0) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    uvs.push(u, v);
    return idx;
  };

  // 1. Top curved/banked deck surface
  const topGrid = [];
  for (let iu = 0; iu <= segmentsU; iu++) {
    const u = iu / segmentsU;
    const z = -halfL + u * 2.0 * halfL;
    const row = [];
    for (let iv = 0; iv <= segmentsV; iv++) {
      const s = iv / segmentsV;
      const x = halfW * (1.0 - 2.0 * s);
      const y = heightFn(u, s);
      row.push(pushVertex(x, y, z, s, u));
    }
    topGrid.push(row);
  }

  for (let iu = 0; iu < segmentsU; iu++) {
    for (let iv = 0; iv < segmentsV; iv++) {
      const a = topGrid[iu][iv];
      const b = topGrid[iu][iv + 1];
      const c = topGrid[iu + 1][iv];
      const d = topGrid[iu + 1][iv + 1];
      indices.push(a, b, c, b, d, c);
    }
  }

  // 2. Left side wall (x = +halfW, s = 0, outward normal = +X)
  for (let iu = 0; iu < segmentsU; iu++) {
    const u0 = iu / segmentsU;
    const u1 = (iu + 1) / segmentsU;
    const z0 = -halfL + u0 * 2.0 * halfL;
    const z1 = -halfL + u1 * 2.0 * halfL;
    const y0 = heightFn(u0, 0.0);
    const y1 = heightFn(u1, 0.0);

    const aBot = pushVertex(halfW, RAMP_BASE_SKIRT_Y, z0, u0, 0);
    const aTop = pushVertex(halfW, y0, z0, u0, 1);
    const cBot = pushVertex(halfW, RAMP_BASE_SKIRT_Y, z1, u1, 0);
    const cTop = pushVertex(halfW, y1, z1, u1, 1);
    indices.push(aBot, aTop, cBot, aTop, cTop, cBot);
  }

  // 3. Right side wall (x = -halfW, s = 1, outward normal = -X)
  for (let iu = 0; iu < segmentsU; iu++) {
    const u0 = iu / segmentsU;
    const u1 = (iu + 1) / segmentsU;
    const z0 = -halfL + u0 * 2.0 * halfL;
    const z1 = -halfL + u1 * 2.0 * halfL;
    const y0 = heightFn(u0, 1.0);
    const y1 = heightFn(u1, 1.0);

    const bBot = pushVertex(-halfW, RAMP_BASE_SKIRT_Y, z0, u0, 0);
    const bTop = pushVertex(-halfW, y0, z0, u0, 1);
    const dBot = pushVertex(-halfW, RAMP_BASE_SKIRT_Y, z1, u1, 0);
    const dTop = pushVertex(-halfW, y1, z1, u1, 1);
    indices.push(bBot, dBot, bTop, dBot, dTop, bTop);
  }

  // 4. Front launch lip vertical bulkhead (z = +halfL, u = 1.0, outward normal = +Z)
  for (let iv = 0; iv < segmentsV; iv++) {
    const s0 = iv / segmentsV;
    const s1 = (iv + 1) / segmentsV;
    const x0 = halfW * (1.0 - 2.0 * s0);
    const x1 = halfW * (1.0 - 2.0 * s1);
    const y0 = heightFn(1.0, s0);
    const y1 = heightFn(1.0, s1);

    const flBot = pushVertex(x0, RAMP_BASE_SKIRT_Y, halfL, s0, 0);
    const flTop = pushVertex(x0, y0, halfL, s0, 1);
    const frBot = pushVertex(x1, RAMP_BASE_SKIRT_Y, halfL, s1, 0);
    const frTop = pushVertex(x1, y1, halfL, s1, 1);
    indices.push(flBot, flTop, frBot, flTop, frTop, frBot);
  }

  // 5. Rear entry toe bevel cap (z = -halfL, u = 0.0, outward normal = -Z)
  for (let iv = 0; iv < segmentsV; iv++) {
    const s0 = iv / segmentsV;
    const s1 = (iv + 1) / segmentsV;
    const x0 = halfW * (1.0 - 2.0 * s0);
    const x1 = halfW * (1.0 - 2.0 * s1);
    const y0 = heightFn(0.0, s0);
    const y1 = heightFn(0.0, s1);

    const blBot = pushVertex(x0, RAMP_BASE_SKIRT_Y, -halfL, s0, 0);
    const blTop = pushVertex(x0, y0, -halfL, s0, 1);
    const brBot = pushVertex(x1, RAMP_BASE_SKIRT_Y, -halfL, s1, 0);
    const brTop = pushVertex(x1, y1, -halfL, s1, 1);
    indices.push(blBot, brBot, blTop, brBot, brTop, blTop);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createPowerupManager(initialSplineData, scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'TrackBoostAndRampsRoot';
  scene.add(rootGroup);

  const nitroBottleSystem = createNitroBottlePickupSystem(rootGroup);

  let samples = initialSplineData.samples;
  let N = samples.length;
  let totalLength = initialSplineData.total_length_m || 3.8371;

  // Pre-allocated scratch vectors for zero-GC per-frame spline queries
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
    halfWidth: 0.03049,
  };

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
      s0.half_width_m || 0.03049,
      s1.half_width_m || 0.03049,
      alpha
    );
    return out;
  }

  /**
   * Constructs a strictly right-handed orthonormal spline basis matrix (`det === +1.0`)
   * with local +X = left (-frame.right), +Y = normal, +Z = forward tangent,
   * optionally rotated around +Y by `aimYawRad` so the ramp points dead-center down the landing runway.
   */
  const _basisFwd = new THREE.Vector3();
  const _basisUp = new THREE.Vector3();
  const _basisLeft = new THREE.Vector3();
  const _basisMat = new THREE.Matrix4();
  const _yawRotQuat = new THREE.Quaternion();

  function makeRightHandedSplineQuaternion(frame, aimYawRad = 0.0) {
    _basisFwd.copy(frame.tangent).normalize();
    _basisUp.copy(frame.normal).normalize();
    _basisLeft.crossVectors(_basisUp, _basisFwd);
    if (_basisLeft.lengthSq() < 1e-8) {
      _basisLeft.set(1, 0, 0);
    } else {
      _basisLeft.normalize();
    }
    _basisUp.crossVectors(_basisFwd, _basisLeft).normalize();
    _basisFwd.crossVectors(_basisLeft, _basisUp).normalize();
    _basisMat.makeBasis(_basisLeft, _basisUp, _basisFwd);
    const q = new THREE.Quaternion().setFromRotationMatrix(_basisMat);
    if (Math.abs(aimYawRad) > 1e-5) {
      _yawRotQuat.setFromAxisAngle(_basisUp, aimYawRad);
      q.premultiply(_yawRotQuat);
    }
    return q;
  }

  // Shared reusable geometries & materials across map swaps
  const padBaseGeo = new THREE.BoxGeometry(0.0066, 0.00064, 0.0162);
  const padBaseMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.3,
    metalness: 0.8,
  });
  const padChevronGeo = new THREE.BoxGeometry(0.0026, 0.00042, 0.00088);

  // 1. Ramp Type A (50% Road-Width Flat Spin Ramp) Shared Deck Geometry
  const flatSpinDeckGeo = buildVerifiedOutwardRampDeckGeometry({
    halfW: FLAT_RAMP_HALF_W,
    halfL: FLAT_RAMP_HALF_L,
    segmentsU: 14,
    segmentsV: 4,
    heightFn: (u) => evalFlatRampHeight(u),
  });

  // 2. Ramp Type B (Compact Half-Cut Tilted Barrel-Roll Ramp, Left-outer & Right-outer banked variants)
  const barrelRollRightDeckGeo = buildVerifiedOutwardRampDeckGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    segmentsU: 14,
    segmentsV: 4,
    heightFn: (u, s) => evalBarrelRampHeight(u, s),
  });
  const barrelRollLeftDeckGeo = buildVerifiedOutwardRampDeckGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    segmentsU: 14,
    segmentsV: 4,
    heightFn: (u, s) => evalBarrelRampHeight(u, 1.0 - s),
  });

  // Illuminated High-Visibility Metallic Deck & Truss Materials (distinct from road asphalt!)
  const flatRampDeckMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    emissive: 0x092a4a,
    emissiveIntensity: 0.78,
    roughness: 0.24,
    metalness: 0.76,
  });
  const barrelRampDeckMat = new THREE.MeshStandardMaterial({
    color: 0x2e174b,
    emissive: 0x210b3e,
    emissiveIntensity: 0.84,
    roughness: 0.24,
    metalness: 0.78,
  });
  const rampTrussMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.3,
    metalness: 0.86,
  });

  // Premium Motorsport Neon Rails & Deck Stripes:
  // Type A (Flat Spin): Electric Sky-Cyan (#00e5ff) & Ice-White (#e0f7ff)
  const flatCyanRailMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    toneMapped: false,
  });
  const flatIceStripeMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    toneMapped: false,
  });
  const flatFinHoloMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });

  // Type B (Half-Cut Barrel Roll): Rich Hyper-Violet (#a855f7) & Sunburst Gold (#fbbf24)
  const barrelGoldRailMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    toneMapped: false,
  });
  const barrelVioletRailMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    toneMapped: false,
  });
  const barrelFinHoloMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.46,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });

  const trussStrutGeo = new THREE.BoxGeometry(0.00068, 1.0, 0.00084);
  const flatChevronWingGeo = new THREE.BoxGeometry(0.0056, 0.00038, 0.00145);
  const barrelChevronWingGeo = new THREE.BoxGeometry(0.0031, 0.00036, 0.0013);
  const holoChevronWingGeo = new THREE.BoxGeometry(0.0042, 0.00048, 0.0014);
  const railSegmentGeo = new THREE.BoxGeometry(0.00078, 0.00072, 1.0);
  const deckStripeGeo = new THREE.BoxGeometry(0.00062, 0.00024, 1.0);
  const lipStrobeBarGeo = new THREE.BoxGeometry(1.0, 0.00068, 0.00115);
  const beaconPostGeo = new THREE.BoxGeometry(0.00064, 1.0, 0.0012);
  const beaconFinBladeGeo = new THREE.BoxGeometry(0.00035, 1.0, 0.0052);

  const defaultBoostPadConfigs = [
    { sFrac: 0.14, latOffset: -0.0048, color: 0x00f0ff },
    { sFrac: 0.29, latOffset: 0.0048, color: 0xf59e0b },
    { sFrac: 0.48, latOffset: -0.0044, color: 0x00f0ff },
    { sFrac: 0.58, latOffset: 0.0048, color: 0xf59e0b },
    { sFrac: 0.75, latOffset: -0.0048, color: 0x00f0ff },
    { sFrac: 0.93, latOffset: 0.0, color: 0xf59e0b },
  ];

  // Strictly 2 ramps per track: 1 Flat Spin + 1 Compact Half-Cut Barrel-Roll
  const defaultJumpRampConfigs = [
    { sFrac: 0.22, type: 'flat_spin', side: -1 },
    { sFrac: 0.68, type: 'barrel_roll', side: 1 },
  ];

  let boostPads = [];
  let jumpRamps = [];

  function clearMountedInstances() {
    for (let i = 0; i < boostPads.length; i++) {
      const mats = boostPads[i].chevronMats;
      for (let m = 0; m < mats.length; m++) {
        mats[m].dispose();
      }
    }
    for (let i = 0; i < jumpRamps.length; i++) {
      const mats = jumpRamps[i].chevronMats || [];
      for (let m = 0; m < mats.length; m++) {
        mats[m].dispose();
      }
      const holoMats = jumpRamps[i].holoArrowMats || [];
      for (let m = 0; m < holoMats.length; m++) {
        holoMats[m].dispose();
      }
      if (jumpRamps[i].lipMat) {
        jumpRamps[i].lipMat.dispose();
      }
    }
    for (let i = rootGroup.children.length - 1; i >= 0; i--) {
      const child = rootGroup.children[i];
      if (child !== nitroBottleSystem.rootGroup) {
        rootGroup.remove(child);
      }
    }
    boostPads = [];
    jumpRamps = [];
  }

  /**
   * Global Straight-Runway Scanner:
   * Scans the ENTIRE track (`0 .. N-1`) to find the straightest open runway where:
   *   1. The entire approach + ramp + 80m airborne flight & landing zone (`[idx - 10 .. idx + 28]`)
   *      is 100% outside `startGrid`, `viaduct`, `tunnel`, `skybridge`, `bridge`, and `overpass` zones.
   *   2. The road centerline ahead (`k = 1 .. 26`) has minimal lateral deviation from the straight
   *      ballistic launch ray (`P_idx + d * T_idx`).
   */
  function findStraightRunwayRampStation(targetFrac, placedIndices = []) {
    const startIdx = Math.min(samples.length - 1, Math.max(0, Math.floor(0.01 * N)));
    const hintCenter = Math.floor(((targetFrac % 1.0) + 1.0) % 1.0 * N) % N;
    const minRampSeparation = Math.max(48, Math.floor(N * 0.28));

    const circDist = (a, b) => {
      const d = Math.abs(a - b);
      return Math.min(d, N - d);
    };

    const isRunwayClean = (candIdx, backSamples = 10, fwdSamples = 28) => {
      if (circDist(candIdx, startIdx) < 44) return false;
      for (let p = 0; p < placedIndices.length; p++) {
        if (circDist(candIdx, placedIndices[p]) < minRampSeparation) return false;
      }
      for (let k = -backSamples; k <= fwdSamples; k++) {
        const s = samples[(candIdx + k + N) % N];
        if (!s) return false;
        if (
          s.landmarkZone === 'startGrid' ||
          s.landmarkZone === 'viaduct' ||
          s.landmarkZone === 'tunnel' ||
          s.landmarkZone === 'skybridge' ||
          s.landmarkZone === 'bridge' ||
          s.landmarkZone === 'overpass' ||
          Boolean(s.landmarkZone) ||
          Boolean(s.isTunnel) ||
          (s.viaductFactor || 0) > 0.02 ||
          (s.bridgeValleyFactor || 0) > 0.02
        ) {
          return false;
        }
      }
      return true;
    };

    let bestIdx = -1;
    let bestScore = Infinity;

    for (let idx = 0; idx < N; idx++) {
      if (!isRunwayClean(idx, 10, 28)) continue;

      const s0 = samples[idx];
      const p0x = s0.position[0];
      const p0z = s0.position[2];
      const t0Len = Math.max(1e-5, Math.hypot(s0.tangent[0], s0.tangent[2]));
      const tx = s0.tangent[0] / t0Len;
      const tz = s0.tangent[2] / t0Len;
      const r0Len = Math.max(1e-5, Math.hypot(s0.right[0], s0.right[2]));
      const rx = s0.right[0] / r0Len;
      const rz = s0.right[2] / r0Len;

      let maxFlightLatDev = 0.0;
      let sumFlightLatDev = 0.0;
      let maxHeadingDev = 0.0;
      let maxSlopeChange = 0.0;

      for (let k = -8; k <= 26; k++) {
        if (k === 0) continue;
        const sk = samples[(idx + k + N) % N];
        const dx = sk.position[0] - p0x;
        const dz = sk.position[2] - p0z;
        const latDev = Math.abs(dx * rx + dz * rz);
        if (k > 0) {
          if (latDev > maxFlightLatDev) maxFlightLatDev = latDev;
          sumFlightLatDev += latDev;
        } else {
          sumFlightLatDev += latDev * 0.6;
        }

        const tkLen = Math.max(1e-5, Math.hypot(sk.tangent[0], sk.tangent[2]));
        const dotXZ = (tx * sk.tangent[0] + tz * sk.tangent[2]) / tkLen;
        const headingErr = 1.0 - THREE.MathUtils.clamp(dotXZ, -1.0, 1.0);
        if (headingErr > maxHeadingDev) maxHeadingDev = headingErr;

        const slopeDiff = Math.abs(sk.tangent[1] - s0.tangent[1]);
        if (slopeDiff > maxSlopeChange) maxSlopeChange = slopeDiff;
      }

      const hintDistNorm = circDist(idx, hintCenter) / N;
      const score =
        maxFlightLatDev * 180.0 +
        sumFlightLatDev * 14.0 +
        maxHeadingDev * 28.0 +
        maxSlopeChange * 4.5 +
        hintDistNorm * 0.18;

      if (score < bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }

    if (bestIdx < 0) {
      for (let idx = 0; idx < N; idx++) {
        if (!isRunwayClean(idx, 6, 16)) continue;
        const sPrev = samples[(idx - 6 + N) % N];
        const sNext = samples[(idx + 16) % N];
        const turn = Math.hypot(
          sNext.tangent[0] - sPrev.tangent[0],
          sNext.tangent[2] - sPrev.tangent[2]
        );
        if (turn < bestScore) {
          bestScore = turn;
          bestIdx = idx;
        }
      }
    }

    if (bestIdx < 0) bestIdx = hintCenter;

    const sLaunch = samples[bestIdx];
    const sTouchdown = samples[(bestIdx + 18) % N];
    const rLen = Math.max(1e-5, Math.hypot(sLaunch.right[0], sLaunch.right[2]));
    const rx = sLaunch.right[0] / rLen;
    const rz = sLaunch.right[2] / rLen;
    const tLen = Math.max(1e-5, Math.hypot(sLaunch.tangent[0], sLaunch.tangent[2]));
    const tx = sLaunch.tangent[0] / tLen;
    const tz = sLaunch.tangent[2] / tLen;

    const dxLand = sTouchdown.position[0] - sLaunch.position[0];
    const dzLand = sTouchdown.position[2] - sLaunch.position[2];
    const fwdDist = Math.max(0.04, dxLand * tx + dzLand * tz);
    const signedLandingRightDrift = dxLand * rx + dzLand * rz;

    const aimYawRad = THREE.MathUtils.clamp(
      -Math.atan2(signedLandingRightDrift, fwdDist),
      -0.085,
      0.085
    );

    return {
      sampleIdx: bestIdx,
      aimYawRad,
      signedLandingRightDrift,
    };
  }

  /**
   * Builds a clean, flush, zero-poking stunt ramp assembly with tall long-range holographic
   * side beacon fins and hovering holographic `>>>` arrows for 250m+ visibility.
   */
  function createStuntRampAssembly(rampType, sideSign) {
    const rampGroup = new THREE.Group();
    const chevronMats = [];
    const chevronHolders = [];
    const holoArrowMats = [];
    const holoArrowHolders = [];

    if (rampType === 'barrel_roll') {
      // Ramp Type B: Compact Half-Cut Tilted Barrel-Roll Ramp (Violet Deck + Gold & Violet Neon)
      const deckGeo = sideSign >= 0 ? barrelRollRightDeckGeo : barrelRollLeftDeckGeo;
      const deckMesh = new THREE.Mesh(deckGeo, barrelRampDeckMat);
      rampGroup.add(deckMesh);

      // Local +X = left, -X = right.
      // When sideSign >= 0 (right lane): outer high edge is -halfW, inner low edge is +halfW.
      // When sideSign < 0  (left lane):  outer high edge is +halfW, inner low edge is -halfW.
      const outerX = sideSign >= 0 ? -(BARREL_RAMP_HALF_W - 0.00042) : (BARREL_RAMP_HALF_W - 0.00042);
      const innerX = -outerX;

      // Clean enclosed vertical structural legs strictly tucked INSIDE the outer wall (never poking above deck!)
      for (const uStrut of [0.36, 0.68, 0.94]) {
        const zStrut = -BARREL_RAMP_HALF_L + uStrut * 2.0 * BARREL_RAMP_HALF_L;
        const hOuter = evalBarrelRampHeight(uStrut, 1.0);
        const legH = Math.max(0.0002, hOuter - 0.00042);
        const pillar = new THREE.Mesh(trussStrutGeo, rampTrussMat);
        pillar.scale.set(0.95, legH, 0.95);
        pillar.position.set(outerX * 0.92, legH * 0.5, zStrut);
        rampGroup.add(pillar);
      }

      // Continuous Gold (Outer High Bank) & Hyper-Violet (Inner Low Bank) Neon Edge Rails
      const railSegs = 6;
      for (let sIdx = 0; sIdx < railSegs; sIdx++) {
        const u0 = sIdx / railSegs;
        const u1 = (sIdx + 1) / railSegs;
        const z0 = -BARREL_RAMP_HALF_L + u0 * 2.0 * BARREL_RAMP_HALF_L;
        const z1 = -BARREL_RAMP_HALF_L + u1 * 2.0 * BARREL_RAMP_HALF_L;
        const dz = z1 - z0;

        for (const [edgeX, isOuter] of [
          [outerX, true],
          [innerX, false],
        ]) {
          const vEdge = isOuter ? 1.0 : 0.0;
          const y0 = evalBarrelRampHeight(u0, vEdge);
          const y1 = evalBarrelRampHeight(u1, vEdge);
          const dy = y1 - y0;
          const segLen = Math.hypot(dz, dy);
          const pitchRad = -Math.atan2(dy, dz);

          const railMat = isOuter ? barrelGoldRailMat : barrelVioletRailMat;
          const railMesh = new THREE.Mesh(railSegmentGeo, railMat);
          railMesh.scale.set(1.0, 1.0, segLen);
          railMesh.position.set(edgeX, (y0 + y1) * 0.5 + 0.00022, (z0 + z1) * 0.5);
          railMesh.rotation.x = pitchRad;
          rampGroup.add(railMesh);
        }

        // Flush Violet Centerline Deck Racing Stripe (v = 0.5)
        const yc0 = evalBarrelRampHeight(u0, 0.5);
        const yc1 = evalBarrelRampHeight(u1, 0.5);
        const dyc = yc1 - yc0;
        const segLenC = Math.hypot(dz, dyc);
        const stripe = new THREE.Mesh(deckStripeGeo, barrelVioletRailMat);
        stripe.scale.set(1.0, 1.0, segLenC);
        stripe.position.set(0, (yc0 + yc1) * 0.5 + 0.00012, (z0 + z1) * 0.5);
        stripe.quaternion.copy(
          getFlushRampSurfaceQuaternion({
            halfW: BARREL_RAMP_HALF_W,
            halfL: BARREL_RAMP_HALF_L,
            u: (u0 + u1) * 0.5,
            sideSign,
            isBarrel: true,
          })
        );
        rampGroup.add(stripe);
      }

      // Flush Pulsing Gold-Violet Launch-Lip Strobe Bar across top crest (u = 0.985)
      const lipU = 0.985;
      const yCenterLip = evalBarrelRampHeight(lipU, 0.5);
      const lipMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        toneMapped: false,
      });
      lipMat.userData.baseColor = new THREE.Color(0xa855f7);
      lipMat.userData.highlightColor = new THREE.Color(0xfef08a);
      const lipBar = new THREE.Mesh(lipStrobeBarGeo, lipMat);
      lipBar.scale.set(BARREL_RAMP_WIDTH * 0.94, 1.0, 1.0);
      lipBar.position.set(0, yCenterLip + 0.00024, -BARREL_RAMP_HALF_L + lipU * 2.0 * BARREL_RAMP_HALF_L);
      lipBar.quaternion.copy(
        getFlushRampSurfaceQuaternion({
          halfW: BARREL_RAMP_HALF_W,
          halfL: BARREL_RAMP_HALF_L,
          u: lipU,
          sideSign,
          isBarrel: true,
        })
      );
      rampGroup.add(lipBar);

      // Tall Glowing Outer Gold Beacon Wing-Fin at Launch Lip (anchored by twin front/rear posts, visible 250m+ away)
      const outerLipH = evalBarrelRampHeight(0.92, 1.0);
      const outerRearH = evalBarrelRampHeight(0.66, 1.0);
      const finH = 2.3 * WORLD_UNITS_PER_METER;
      const finPostFront = new THREE.Mesh(beaconPostGeo, barrelGoldRailMat);
      finPostFront.scale.set(1.0, finH, 1.0);
      finPostFront.position.set(outerX, outerLipH + finH * 0.5, BARREL_RAMP_HALF_L * 0.92);
      rampGroup.add(finPostFront);

      const rearFinH = finH + (outerLipH - outerRearH);
      const finPostRear = new THREE.Mesh(beaconPostGeo, barrelVioletRailMat);
      finPostRear.scale.set(0.85, rearFinH, 0.85);
      finPostRear.position.set(outerX, outerRearH + rearFinH * 0.5, BARREL_RAMP_HALF_L * 0.66);
      rampGroup.add(finPostRear);

      const finBlade = new THREE.Mesh(beaconFinBladeGeo, barrelFinHoloMat);
      finBlade.scale.set(1.0, finH * 0.86, 1.0);
      finBlade.position.set(outerX, outerLipH + finH * 0.54, BARREL_RAMP_HALF_L * 0.79);
      rampGroup.add(finBlade);

      // 5 Exact Surface-Flush Gold & Violet `>>>` Deck Chevrons
      for (let c = 0; c < 5; c++) {
        const uChev = 0.16 + c * 0.18;
        const zChev = -BARREL_RAMP_HALF_L + uChev * 2.0 * BARREL_RAMP_HALF_L;
        const yCenter = evalBarrelRampHeight(uChev, 0.5);

        const chevHolder = new THREE.Group();
        chevHolder.position.set(0, yCenter + 0.00018, zChev);
        chevHolder.quaternion.copy(
          getFlushRampSurfaceQuaternion({
            halfW: BARREL_RAMP_HALF_W,
            halfL: BARREL_RAMP_HALF_L,
            u: uChev,
            sideSign,
            isBarrel: true,
          })
        );

        const baseHex = c >= 3 ? 0xfbbf24 : 0xa855f7;
        const chevMat = new THREE.MeshBasicMaterial({
          color: baseHex,
          toneMapped: false,
        });
        chevMat.userData.baseColor = new THREE.Color(baseHex);
        chevMat.userData.highlightColor = new THREE.Color(c >= 3 ? 0xfef9c3 : 0xfbbf24);

        const leftWing = new THREE.Mesh(barrelChevronWingGeo, chevMat);
        leftWing.position.set(0.00125, 0, 0);
        leftWing.rotation.y = 0.52;
        const rightWing = new THREE.Mesh(barrelChevronWingGeo, chevMat);
        rightWing.position.set(-0.00125, 0, 0);
        rightWing.rotation.y = -0.52;

        chevHolder.add(leftWing, rightWing);
        rampGroup.add(chevHolder);
        chevronMats.push(chevMat);
        chevronHolders.push(chevHolder);
      }

      // 3 Hovering Translucent Holographic `>>>` Sky-Arrows above the Barrel-Roll Ramp (250m+ Visibility!)
      for (let h = 0; h < 3; h++) {
        const uHolo = 0.35 + h * 0.28;
        const zHolo = -BARREL_RAMP_HALF_L + uHolo * 2.0 * BARREL_RAMP_HALF_L;
        const yHoloBase = evalBarrelRampHeight(uHolo, 0.5) + (1.85 + h * 0.28) * WORLD_UNITS_PER_METER;
        const holoHolder = new THREE.Group();
        holoHolder.position.set(0, yHoloBase, zHolo);
        holoHolder.userData.baseY = yHoloBase;
        holoHolder.quaternion.copy(
          getFlushRampSurfaceQuaternion({
            halfW: BARREL_RAMP_HALF_W,
            halfL: BARREL_RAMP_HALF_L,
            u: uHolo,
            sideSign,
            isBarrel: true,
          })
        );

        const hMat = new THREE.MeshBasicMaterial({
          color: h === 2 ? 0xfbbf24 : 0xc084fc,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          toneMapped: false,
        });
        hMat.userData.baseColor = new THREE.Color(h === 2 ? 0xfbbf24 : 0xc084fc);
        hMat.userData.highlightColor = new THREE.Color(0xfef08a);

        const lw = new THREE.Mesh(holoChevronWingGeo, hMat);
        lw.scale.set(0.75, 1.0, 1.0);
        lw.position.set(0.00125, 0, 0);
        lw.rotation.y = 0.52;
        const rw = new THREE.Mesh(holoChevronWingGeo, hMat);
        rw.scale.set(0.75, 1.0, 1.0);
        rw.position.set(-0.00125, 0, 0);
        rw.rotation.y = -0.52;

        holoHolder.add(lw, rw);
        rampGroup.add(holoHolder);
        holoArrowMats.push(hMat);
        holoArrowHolders.push(holoHolder);
      }

      return { rampGroup, chevronMats, chevronHolders, holoArrowMats, holoArrowHolders, lipMat };
    }

    // Ramp Type A: 50% Road-Width Flat Spin Ramp (Cobalt Deck + Electric Sky-Cyan & Ice-White Neon)
    const deckMesh = new THREE.Mesh(flatSpinDeckGeo, flatRampDeckMat);
    rampGroup.add(deckMesh);

    const railSegs = 6;
    for (let sIdx = 0; sIdx < railSegs; sIdx++) {
      const u0 = sIdx / railSegs;
      const u1 = (sIdx + 1) / railSegs;
      const uMid = (u0 + u1) * 0.5;
      const z0 = -FLAT_RAMP_HALF_L + u0 * 2.0 * FLAT_RAMP_HALF_L;
      const z1 = -FLAT_RAMP_HALF_L + u1 * 2.0 * FLAT_RAMP_HALF_L;
      const y0 = evalFlatRampHeight(u0);
      const y1 = evalFlatRampHeight(u1);
      const dz = z1 - z0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dz, dy);
      const pitchRad = -Math.atan2(dy, dz);

      // Flush Ice-White Longitudinal Racing Stripes on the Cobalt Deck
      for (const stripeX of [-FLAT_RAMP_HALF_W * 0.65, FLAT_RAMP_HALF_W * 0.65]) {
        const stripe = new THREE.Mesh(deckStripeGeo, flatIceStripeMat);
        stripe.scale.set(1.0, 1.0, segLen);
        stripe.position.set(stripeX, (y0 + y1) * 0.5 + 0.00014, (z0 + z1) * 0.5);
        stripe.rotation.x = pitchRad;
        rampGroup.add(stripe);
      }

      for (const edgeX of [FLAT_RAMP_HALF_W - 0.00045, -(FLAT_RAMP_HALF_W - 0.00045)]) {
        const railMesh = new THREE.Mesh(railSegmentGeo, flatCyanRailMat);
        railMesh.scale.set(1.0, 1.0, segLen);
        railMesh.position.set(edgeX, (y0 + y1) * 0.5 + 0.00024, (z0 + z1) * 0.5);
        railMesh.rotation.x = pitchRad;
        rampGroup.add(railMesh);

        // Clean Vertical Support Legs strictly under the side rail
        if (sIdx >= 1) {
          const yMid = evalFlatRampHeight(uMid);
          const legH = Math.max(0.0003, yMid - 0.0003);
          const vStrut = new THREE.Mesh(trussStrutGeo, rampTrussMat);
          vStrut.scale.set(0.95, legH, 0.95);
          vStrut.position.set(edgeX * 0.96, legH * 0.5, z1);
          rampGroup.add(vStrut);
        }
      }
    }

    // Flush Pulsing Cyan-White Launch-Lip Strobe Bar across the 8.4m flat crest
    const yTopLip = evalFlatRampHeight(0.985);
    const lipMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      toneMapped: false,
    });
    lipMat.userData.baseColor = new THREE.Color(0x00e5ff);
    lipMat.userData.highlightColor = new THREE.Color(0xffffff);
    const lipBar = new THREE.Mesh(lipStrobeBarGeo, lipMat);
    lipBar.scale.set(FLAT_RAMP_WIDTH * 0.96, 1.0, 1.0);
    lipBar.position.set(0, yTopLip + 0.00026, FLAT_RAMP_HALF_L * 0.97);
    rampGroup.add(lipBar);

    // Twin Tall Glowing Cyan Beacon Wing-Fins at Launch Corners (anchored by twin front/rear posts, 250m+ visibility)
    const finH = 2.25 * WORLD_UNITS_PER_METER;
    const flatLipFrontH = evalFlatRampHeight(0.92);
    const flatLipRearH = evalFlatRampHeight(0.68);
    for (const edgeX of [FLAT_RAMP_HALF_W - 0.00045, -(FLAT_RAMP_HALF_W - 0.00045)]) {
      const finPostFront = new THREE.Mesh(beaconPostGeo, flatCyanRailMat);
      finPostFront.scale.set(1.0, finH, 1.0);
      finPostFront.position.set(edgeX, flatLipFrontH + finH * 0.5, FLAT_RAMP_HALF_L * 0.92);
      rampGroup.add(finPostFront);

      const rearFinH = finH + (flatLipFrontH - flatLipRearH);
      const finPostRear = new THREE.Mesh(beaconPostGeo, flatIceStripeMat);
      finPostRear.scale.set(0.85, rearFinH, 0.85);
      finPostRear.position.set(edgeX, flatLipRearH + rearFinH * 0.5, FLAT_RAMP_HALF_L * 0.68);
      rampGroup.add(finPostRear);

      const finBlade = new THREE.Mesh(beaconFinBladeGeo, flatFinHoloMat);
      finBlade.scale.set(1.0, finH * 0.86, 1.0);
      finBlade.position.set(edgeX, flatLipFrontH + finH * 0.54, FLAT_RAMP_HALF_L * 0.80);
      rampGroup.add(finBlade);
    }

    // 5 Flush Animated Electric-Cyan -> Ice-White `>>>` Deck Chevrons
    for (let c = 0; c < 5; c++) {
      const uChev = 0.16 + c * 0.18;
      const zChev = -FLAT_RAMP_HALF_L + uChev * 2.0 * FLAT_RAMP_HALF_L;
      const yChev = evalFlatRampHeight(uChev);

      const chevHolder = new THREE.Group();
      chevHolder.position.set(0, yChev + 0.00020, zChev);
      chevHolder.quaternion.copy(
        getFlushRampSurfaceQuaternion({
          halfW: FLAT_RAMP_HALF_W,
          halfL: FLAT_RAMP_HALF_L,
          u: uChev,
          isBarrel: false,
        })
      );

      const baseHex = c >= 3 ? 0x7dd3fc : 0x00e5ff;
      const chevMat = new THREE.MeshBasicMaterial({
        color: baseHex,
        toneMapped: false,
      });
      chevMat.userData.baseColor = new THREE.Color(baseHex);
      chevMat.userData.highlightColor = new THREE.Color(0xffffff);

      const leftWing = new THREE.Mesh(flatChevronWingGeo, chevMat);
      leftWing.position.set(0.0024, 0, 0);
      leftWing.rotation.y = 0.48;
      const rightWing = new THREE.Mesh(flatChevronWingGeo, chevMat);
      rightWing.position.set(-0.0024, 0, 0);
      rightWing.rotation.y = -0.48;

      chevHolder.add(leftWing, rightWing);
      rampGroup.add(chevHolder);
      chevronMats.push(chevMat);
      chevronHolders.push(chevHolder);
    }

    // 3 Hovering Translucent Holographic `>>>` Sky-Arrows above the Flat Spin Ramp (250m+ Visibility!)
    for (let h = 0; h < 3; h++) {
      const uHolo = 0.34 + h * 0.28;
      const zHolo = -FLAT_RAMP_HALF_L + uHolo * 2.0 * FLAT_RAMP_HALF_L;
      const yHoloBase = evalFlatRampHeight(uHolo) + (1.85 + h * 0.32) * WORLD_UNITS_PER_METER;
      const holoHolder = new THREE.Group();
      holoHolder.position.set(0, yHoloBase, zHolo);
      holoHolder.userData.baseY = yHoloBase;
      holoHolder.quaternion.copy(
        getFlushRampSurfaceQuaternion({
          halfW: FLAT_RAMP_HALF_W,
          halfL: FLAT_RAMP_HALF_L,
          u: uHolo,
          isBarrel: false,
        })
      );

      const hMat = new THREE.MeshBasicMaterial({
        color: h === 2 ? 0xe0f7ff : 0x00e5ff,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        toneMapped: false,
      });
      hMat.userData.baseColor = new THREE.Color(h === 2 ? 0x7dd3fc : 0x00e5ff);
      hMat.userData.highlightColor = new THREE.Color(0xffffff);

      const lw = new THREE.Mesh(holoChevronWingGeo, hMat);
      lw.position.set(0.0019, 0, 0);
      lw.rotation.y = 0.48;
      const rw = new THREE.Mesh(holoChevronWingGeo, hMat);
      rw.position.set(-0.0019, 0, 0);
      rw.rotation.y = -0.48;

      holoHolder.add(lw, rw);
      rampGroup.add(holoHolder);
      holoArrowMats.push(hMat);
      holoArrowHolders.push(holoHolder);
    }

    return { rampGroup, chevronMats, chevronHolders, holoArrowMats, holoArrowHolders, lipMat };
  }

  function buildTrackFeatures(splineData) {
    clearMountedInstances();

    samples = splineData.samples;
    N = samples.length;
    totalLength = splineData.total_length_m || 3.8371;
    const isDriftGlbArena = Boolean(samples[0] && samples[0].is_drift_glb);

    const activeBoostConfigs = Array.isArray(splineData.boostPadConfigs)
      ? splineData.boostPadConfigs
      : defaultBoostPadConfigs;

    // Enforce max 2 stunt ramps per track (1 Flat Spin + 1 Compact Half-Cut Barrel Roll)
    const rawRampConfigs = (
      Array.isArray(splineData.jumpRampConfigs)
        ? splineData.jumpRampConfigs
        : isDriftGlbArena
          ? []
          : defaultJumpRampConfigs
    ).slice(0, 2);

    // 1. Build Dual Stunt Ramps FIRST on verified dead-straight open track runways
    const placedRampSampleIndices = [];
    jumpRamps = rawRampConfigs.map((cfg, idx) => {
      const rampType =
        cfg.type === 'barrel_roll' || cfg.type === 'flat_spin'
          ? cfg.type
          : idx % 2 === 0
            ? 'flat_spin'
            : 'barrel_roll';

      const runwayStation = findStraightRunwayRampStation(
        cfg.sFrac ?? (idx === 0 ? 0.24 : 0.70),
        placedRampSampleIndices
      );
      const cleanSampleIdx = runwayStation.sampleIdx;
      placedRampSampleIndices.push(cleanSampleIdx);

      let sideSign = cfg.side === -1 || cfg.side === 1 ? cfg.side : idx % 2 === 0 ? -1 : 1;
      if (Math.abs(runwayStation.signedLandingRightDrift) > 0.0018) {
        sideSign = runwayStation.signedLandingRightDrift > 0 ? 1 : -1;
      }

      const rampS = samples[cleanSampleIdx]?.arc_length_m ?? cfg.sFrac * totalLength;
      const frame = samplePoint(rampS);

      const latOffset =
        typeof cfg.latOffset === 'number' && Math.abs(cfg.latOffset) > 0.001
          ? cfg.latOffset
          : rampType === 'barrel_roll'
            ? sideSign * BARREL_RAMP_LAT_CENTER
            : sideSign * FLAT_RAMP_LAT_CENTER;

      const halfWidth = rampType === 'barrel_roll' ? BARREL_RAMP_HALF_W : FLAT_RAMP_HALF_W;
      const halfLength = rampType === 'barrel_roll' ? BARREL_RAMP_HALF_L : FLAT_RAMP_HALF_L;
      const peakHeight =
        rampType === 'barrel_roll'
          ? BARREL_RAMP_INNER_H + BARREL_RAMP_BANK_RISE
          : FLAT_RAMP_PEAK_H;

      const {
        rampGroup,
        chevronMats,
        chevronHolders,
        holoArrowMats,
        holoArrowHolders,
        lipMat,
      } = createStuntRampAssembly(rampType, sideSign);
      rampGroup.name = `StuntRamp_${idx}_${rampType}`;

      rampGroup.position
        .copy(frame.pos)
        .addScaledVector(frame.right, latOffset)
        .addScaledVector(frame.normal, 0.00004);
      rampGroup.quaternion.copy(
        makeRightHandedSplineQuaternion(frame, runwayStation.aimYawRad)
      );
      rootGroup.add(rampGroup);

      // rollSign matches right-handed chassis Z rotation:
      // sideSign = +1 (right lane, right edge high) -> negative rotation.z (-26.4°)
      // sideSign = -1 (left lane, left edge high)  -> positive rotation.z (+26.4°)
      const rollSign = sideSign >= 0 ? -1 : 1;

      return {
        id: `stunt_ramp_${idx}`,
        type: rampType,
        side: sideSign,
        rollSign,
        s: rampS,
        latOffset,
        aimYawRad: runwayStation.aimYawRad,
        halfWidth,
        halfLength,
        peakHeight,
        chevronMats,
        chevronHolders,
        holoArrowMats,
        holoArrowHolders,
        lipMat,
        playerCooldown: 0.0,
      };
    });

    // 2. Build 6 Neon Chevron Track Boost Pads (shifted clear of stunt ramps)
    boostPads = activeBoostConfigs.map((cfg, idx) => {
      let padS = cfg.sFrac * totalLength;
      let padLat = cfg.latOffset;

      for (let r = 0; r < jumpRamps.length; r++) {
        const ramp = jumpRamps[r];
        const dS = Math.abs(((padS - ramp.s + totalLength * 0.5) % totalLength) - totalLength * 0.5);
        if (dS < ramp.halfLength + 0.018 && Math.abs(padLat - ramp.latOffset) < ramp.halfWidth + 0.004) {
          padLat = ramp.latOffset >= 0 ? -0.0085 : 0.0085;
        }
      }

      const frame = samplePoint(padS);
      const padGroup = new THREE.Group();

      const baseMesh = new THREE.Mesh(padBaseGeo, padBaseMat);
      baseMesh.position.y = -0.00018;
      padGroup.add(baseMesh);

      const chevronPairs = [];
      for (let c = 0; c < 3; c++) {
        const zOff = -0.0046 + c * 0.0046;
        const chevMat = new THREE.MeshBasicMaterial({
          color: cfg.color,
          toneMapped: false,
        });
        const leftWing = new THREE.Mesh(padChevronGeo, chevMat);
        leftWing.position.set(-0.0011, 0.00018, zOff);
        leftWing.rotation.y = -0.52;
        const rightWing = new THREE.Mesh(padChevronGeo, chevMat);
        rightWing.position.set(0.0011, 0.00018, zOff);
        rightWing.rotation.y = 0.52;
        padGroup.add(leftWing, rightWing);
        chevronPairs.push(chevMat);
      }

      padGroup.position
        .copy(frame.pos)
        .addScaledVector(frame.right, padLat)
        .addScaledVector(frame.normal, 0.00004);
      padGroup.quaternion.copy(makeRightHandedSplineQuaternion(frame));
      rootGroup.add(padGroup);

      return {
        id: `boost_pad_${idx}`,
        s: padS,
        latOffset: padLat,
        baseColor: new THREE.Color(cfg.color),
        chevronMats: chevronPairs,
        playerCooldown: 0.0,
      };
    });

    // 3. Build 3D Nitro Bottle Pickups (`nitro.glb`) adjusted cleanly outside ramp meshes
    nitroBottleSystem.buildForSpline(splineData, samplePoint, boostPads, jumpRamps);
  }

  // Initial mount
  buildTrackFeatures(initialSplineData);

  /**
   * Main 60-120FPS update step for Neon Boost Pads, Dual Stunt Ramps & 3D Nitro Bottle Pickups
   */
  function update(dt, playerState, rivalsList, audioSynth, _currentRank, vfxManager) {
    const tSec = performance.now() * 0.001;
    nitroBottleSystem.update(dt, playerState, audioSynth, vfxManager);

    // 1. Update 6 Neon Chevron Track Boost Pads
    for (let pIdx = 0; pIdx < boostPads.length; pIdx++) {
      const pad = boostPads[pIdx];
      if (pad.playerCooldown > 0) {
        pad.playerCooldown = Math.max(0.0, pad.playerCooldown - dt);
      }

      const activeWave = Math.floor((tSec * 9.0 + pIdx) % 3);
      for (let c = 0; c < pad.chevronMats.length; c++) {
        const mat = pad.chevronMats[c];
        mat.color.copy(pad.baseColor).multiplyScalar(c === activeWave ? 1.5 : 0.65);
      }

      if (pad.playerCooldown <= 0 && !playerState.countdownLocked && playerState.speed > 0.01) {
        const dS = Math.abs(
          ((playerState.s - pad.s + totalLength * 0.5) % totalLength) - totalLength * 0.5
        );
        const dLat = Math.abs(playerState.lateralOffset - pad.latOffset);
        if (dS < 0.015 && dLat < 0.0056) {
          pad.playerCooldown = 1.15;
          playerState.boostActive = Math.max(playerState.boostActive || 0, 1.35);
          playerState.boostCharge = Math.min(1.0, (playerState.boostCharge || 0) + 0.25);
          const topMult = playerState.topSpeedMultiplier || 1.0;
          if (playerState.isDrifting) {
            const driftPadTarget = 0.172 * topMult;
            playerState.speed = Math.min(
              driftPadTarget,
              Math.max(playerState.speed, playerState.speed + 0.014 * topMult)
            );
          } else {
            playerState.speed = Math.max(
              playerState.speed,
              Math.min(playerState.speed + 0.020 * topMult, 0.196 * topMult)
            );
          }
          if (audioSynth && audioSynth.playNitroBoost) {
            audioSynth.playNitroBoost();
          }
        }
      }

      for (let rIdx = 0; rIdx < rivalsList.length; rIdx++) {
        const rival = rivalsList[rIdx];
        if (rival.eliminated) continue;
        const dS = Math.abs(
          ((rival.s - pad.s + totalLength * 0.5) % totalLength) - totalLength * 0.5
        );
        const dLat = Math.abs(rival.lateralOffset - pad.latOffset);
        if (dS < 0.014 && dLat < 0.0045) {
          rival.boostTimer = 1.15;
          rival.speed = Math.max(rival.speed, rival.baseSpeed * 1.18);
        }
      }
    }

    // 2. Update Dual Straight-Runway Stunt Ramps
    playerState.onRampSurface = false;
    playerState.rampSurfaceHeight = 0.0;
    if (!playerState.isAirborne) {
      playerState.rampRoll = THREE.MathUtils.lerp(
        playerState.rampRoll || 0.0,
        0.0,
        1.0 - Math.exp(-16.0 * dt)
      );
    }

    for (let jIdx = 0; jIdx < jumpRamps.length; jIdx++) {
      const ramp = jumpRamps[jIdx];
      if (ramp.playerCooldown > 0) {
        ramp.playerCooldown = Math.max(0.0, ramp.playerCooldown - dt);
      }

      // Smooth flowing forward energy wave across deck chevrons
      const chevCount = ramp.chevronMats ? ramp.chevronMats.length : 0;
      if (chevCount > 0) {
        const waveCycle = (tSec * 4.4 + jIdx * 0.5) % 1.0;
        const waveIndex = waveCycle * chevCount;
        for (let c = 0; c < chevCount; c++) {
          const mat = ramp.chevronMats[c];
          const dist = Math.min(
            Math.abs(c - waveIndex),
            Math.abs(c + chevCount - waveIndex),
            Math.abs(c - chevCount - waveIndex)
          );
          const pulse = Math.max(0.0, 1.0 - dist * 0.85);
          if (mat.userData.baseColor && mat.userData.highlightColor) {
            mat.color
              .copy(mat.userData.baseColor)
              .lerp(mat.userData.highlightColor, pulse)
              .multiplyScalar(0.85 + 0.72 * pulse);
          }
          if (ramp.chevronHolders && ramp.chevronHolders[c]) {
            const scaleBoost = 1.0 + 0.10 * pulse;
            ramp.chevronHolders[c].scale.set(scaleBoost, 1.0, scaleBoost);
          }
        }
      }

      // Animated hovering holographic `>>>` arrows for clear 250m+ visibility
      const holoCount = ramp.holoArrowMats ? ramp.holoArrowMats.length : 0;
      if (holoCount > 0) {
        const holoWave = (tSec * 3.8 + jIdx * 0.4) % holoCount;
        for (let h = 0; h < holoCount; h++) {
          const hMat = ramp.holoArrowMats[h];
          const dist = Math.min(
            Math.abs(h - holoWave),
            Math.abs(h + holoCount - holoWave),
            Math.abs(h - holoCount - holoWave)
          );
          const pulse = Math.max(0.0, 1.0 - dist * 0.9);
          hMat.color
            .copy(hMat.userData.baseColor)
            .lerp(hMat.userData.highlightColor, pulse)
            .multiplyScalar(0.9 + 0.6 * pulse);
          hMat.opacity = 0.48 + 0.42 * pulse;
          if (ramp.holoArrowHolders && ramp.holoArrowHolders[h]) {
            const holder = ramp.holoArrowHolders[h];
            holder.position.y =
              holder.userData.baseY + Math.sin(tSec * 5.0 + h * 1.1) * 0.00038;
          }
        }
      }

      if (ramp.lipMat && ramp.lipMat.userData.baseColor) {
        const strobe = 0.5 + 0.5 * Math.sin(tSec * 12.0 + jIdx * 2.0);
        ramp.lipMat.color
          .copy(ramp.lipMat.userData.baseColor)
          .lerp(ramp.lipMat.userData.highlightColor, strobe)
          .multiplyScalar(0.95 + 0.45 * strobe);
      }

      if (!playerState.countdownLocked && !playerState.raceFinished) {
        const signedDS =
          ((playerState.s - ramp.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;
        const dLat = Math.abs(playerState.lateralOffset - ramp.latOffset);
        const halfL = ramp.halfLength;
        const halfW = ramp.halfWidth;

        if (signedDS >= -halfL && signedDS <= halfL * 1.08 && dLat <= halfW + 0.0014) {
          const u = THREE.MathUtils.clamp((signedDS + halfL) / (2.0 * halfL), 0.0, 1.0);
          let deckH = 0.0;

          if (ramp.type === 'barrel_roll') {
            const signedLatFromCenter = (playerState.lateralOffset - ramp.latOffset) * ramp.side;
            const v = THREE.MathUtils.clamp(
              0.5 + signedLatFromCenter / (2.0 * halfW),
              0.12,
              1.0
            );
            deckH = evalBarrelRampHeight(u, v);
            playerState.rampRoll = ramp.rollSign * BARREL_RAMP_TILT_RAD * Math.pow(u, 0.85);
            playerState.rampPitch = -0.165 * u;
          } else {
            deckH = evalFlatRampHeight(u);
            playerState.rampRoll = 0.0;
            playerState.rampPitch = -0.18 * u;
          }

          playerState.onRampSurface = true;
          playerState.rampSurfaceHeight = Math.max(playerState.rampSurfaceHeight || 0.0, deckH);
          playerState.hopHeight = Math.max(playerState.hopHeight || 0.0, deckH);
          playerState.rampAimYaw = ramp.aimYawRad || 0.0;

          const alignRate = 1.0 - Math.exp(-22.0 * dt);
          playerState.headingYaw = THREE.MathUtils.lerp(
            playerState.headingYaw || 0.0,
            ramp.aimYawRad || 0.0,
            alignRate
          );
          playerState.velocityHeading = playerState.headingYaw;
          playerState.lateralVel = (playerState.lateralVel || 0.0) * 0.35;

          // Asphalt-style Nitro Risk-Reward: NO free Nitro on ramp entry!
          // Keep only a light clearance floor so low-speed entries safely clear the lip,
          // while high-speed & Nitro-powered entries soar dramatically higher (9m-14m Mega-Air) and farther.
          const topMult = playerState.topSpeedMultiplier || 1.0;
          const minClearanceSpeed = 0.135 * topMult;
          if (playerState.speed < minClearanceSpeed) {
            playerState.speed = THREE.MathUtils.lerp(
              playerState.speed,
              minClearanceSpeed,
              1.0 - Math.exp(-10.0 * dt)
            );
          }

          if (u >= 0.66 && ramp.playerCooldown <= 0) {
            ramp.playerCooldown = 1.25;
            playerState.isAirborne = true;
            playerState.onRampSurface = false;
            playerState.stuntElapsed = 0.0;
            playerState.stuntProgress = 0.01;
            playerState.headingYaw = ramp.aimYawRad || 0.0;
            playerState.velocityHeading = playerState.headingYaw;

            const speedRatio = THREE.MathUtils.clamp(
              (playerState.speed || 0.14) / (0.184 * topMult),
              0.62,
              1.42
            );
            const isOverdriveLaunch = (playerState.shockwaveTimer || 0) > 0;
            const isNitroLaunch = isOverdriveLaunch || (playerState.boostActive || 0) > 0;
            const boostLiftMult = isOverdriveLaunch ? 1.14 : isNitroLaunch ? 1.08 : 1.0;

            if (ramp.type === 'barrel_roll') {
              const launchHopVel = 0.076 * (0.76 + 0.28 * speedRatio) * boostLiftMult;
              playerState.hopVel = Math.max(playerState.hopVel || 0.0, launchHopVel);
              playerState.rampPitch = -0.20;
              playerState.stuntType = 'barrel';
              playerState.stuntDir = ramp.rollSign;
              playerState.stuntInitialRoll =
                playerState.rampRoll || ramp.rollSign * BARREL_RAMP_TILT_RAD;
              playerState.pendingStuntRewardType = 'barrel';
            } else {
              const launchHopVel = 0.072 * (0.76 + 0.28 * speedRatio) * boostLiftMult;
              playerState.hopVel = Math.max(playerState.hopVel || 0.0, launchHopVel);
              playerState.rampPitch = -0.21;
              playerState.stuntType = 'flatspin';
              playerState.stuntDir = ramp.side === -1 ? 1 : -1;
              playerState.stuntInitialRoll = 0.0;
              playerState.pendingStuntRewardType = 'flatspin';
            }

            playerState.driftScore = Math.round((playerState.driftScore || 0) + 450);
          }
        }
      }

      // 3. AI Rivals Ramp Interaction (Flat Spin Ramps)
      if (ramp.type === 'flat_spin') {
        for (let rIdx = 0; rIdx < rivalsList.length; rIdx++) {
          const rival = rivalsList[rIdx];
          if (rival.eliminated) continue;
          const signedRivalDS =
            ((rival.s - ramp.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;
          const dLat = Math.abs(rival.lateralOffset - ramp.latOffset);
          if (
            signedRivalDS >= -ramp.halfLength &&
            signedRivalDS <= ramp.halfLength &&
            dLat < ramp.halfWidth * 0.78
          ) {
            const u = THREE.MathUtils.clamp(
              (signedRivalDS + ramp.halfLength) / (2.0 * ramp.halfLength),
              0.0,
              1.0
            );
            const deckH = evalFlatRampHeight(u);
            rival.hopHeight = Math.max(rival.hopHeight || 0.0, deckH);
            if (u >= 0.66 && (rival.hopVel || 0) < 0.015) {
              rival.hopVel = 0.044;
              rival.boostTimer = 1.25;
              rival.stuntSpinTimer = 0.64;
              rival.stuntSpinDir = ramp.side === -1 ? 1 : -1;
            }
          }
        }
      }
    }
  }

  function rebuildForSpline(newSplineData) {
    if (!newSplineData || !Array.isArray(newSplineData.samples)) return;
    buildTrackFeatures(newSplineData);
  }

  function reset() {
    for (let i = 0; i < boostPads.length; i++) {
      boostPads[i].playerCooldown = 0.0;
    }
    for (let i = 0; i < jumpRamps.length; i++) {
      jumpRamps[i].playerCooldown = 0.0;
    }
    nitroBottleSystem.reset();
  }

  function dispose() {
    clearMountedInstances();
    nitroBottleSystem.dispose();
    padBaseGeo.dispose();
    padBaseMat.dispose();
    padChevronGeo.dispose();
    flatSpinDeckGeo.dispose();
    barrelRollRightDeckGeo.dispose();
    barrelRollLeftDeckGeo.dispose();
    flatRampDeckMat.dispose();
    barrelRampDeckMat.dispose();
    rampTrussMat.dispose();
    flatCyanRailMat.dispose();
    flatIceStripeMat.dispose();
    flatFinHoloMat.dispose();
    barrelGoldRailMat.dispose();
    barrelVioletRailMat.dispose();
    barrelFinHoloMat.dispose();
    trussStrutGeo.dispose();
    flatChevronWingGeo.dispose();
    barrelChevronWingGeo.dispose();
    holoChevronWingGeo.dispose();
    railSegmentGeo.dispose();
    deckStripeGeo.dispose();
    lipStrobeBarGeo.dispose();
    beaconPostGeo.dispose();
    beaconFinBladeGeo.dispose();
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  return {
    rootGroup,
    update,
    rebuildForSpline,
    reset,
    dispose,
  };
}
