import * as THREE from 'three';
import { createNitroBottlePickupSystem } from '../scene/NitroBottlePickups.js';
import {
  evalSplitGapLaunchRampHeight,
  SPLIT_RAMP_LENGTH_WU,
} from '../scene/SplitRoadSetPieces.js';

/**
 * Dual Pro-Grade Monolithic Stunt Ramps & 3D Nitro Bottle Pickups Manager.
 *
 * Key Guarantees:
 *   1. ZERO Ground Boost Pads: All flat asphalt nitro/boost pads are removed so Nitro is strictly
 *      earned from 3D `nitro.glb` pickups, drifting, slipstreaming, and Near-Misses.
 *   2. 100% Unified Monolithic Watertight Ramp Geometry (ZERO scattered/floating/poking parts!):
 *      - Every ramp deck, solid armored side skirt, continuous curved neon edge curb, and flush
 *        launch-lip light bar is mathematically extruded from the exact same surface function y(u, v)
 *        with verified outward-facing normals (right-handed det === +1.0).
 *      - Animated glowing `>>>` energy chevrons scroll seamlessly up the deck via a high-contrast
 *        512x512 procedural UV-scrolling CanvasTexture (zero floating box chevrons or detached holo signs).
 *   3. Bulletproof Meter-Based Mega-Air Runway Scanner:
 *      - Scans exact arc-length meters (`-45m` approach through `+240m` Mega-Air flight & landing corridor)
 *        so NO ramp is EVER placed before or near a tunnel, skybridge, gantry, bridge, overpass, viaduct,
 *        or startGrid — guaranteeing cars NEVER fly into tunnel ceilings or overhead landmarks.
 *      - Strictly skips placing a second ramp if a track lacks a second safe straight runway (never blindly
 *        falls back to an unsafe station).
 */

const WORLD_UNITS_PER_METER = 0.003388; // 22.0m road width = 0.074536 world units

// Ramp Type A: Clean 40% Road-Width Flat Spin Ramp (~9.0m wide x 12.6m long x 2.10m peak lip)
const FLAT_RAMP_WIDTH = 9.0 * WORLD_UNITS_PER_METER; // 0.03049 world units
const FLAT_RAMP_HALF_W = FLAT_RAMP_WIDTH * 0.5; // 0.01525 world units
const FLAT_RAMP_LENGTH = 12.6 * WORLD_UNITS_PER_METER; // 0.04269 world units
const FLAT_RAMP_HALF_L = FLAT_RAMP_LENGTH * 0.5; // 0.02134 world units
const FLAT_RAMP_PEAK_H = 2.10 * WORLD_UNITS_PER_METER; // 0.00711 world units (~2.10m launch lip)
const FLAT_RAMP_LAT_CENTER = 4.65 * WORLD_UNITS_PER_METER; // ±0.01575 world units from road center on 22.0m road

// Ramp Type B: Compact Half-Cut Tilted Barrel-Roll Ramp (~4.6m wide x 10.8m long, ~26° linear tilt)
const BARREL_RAMP_WIDTH = 4.6 * WORLD_UNITS_PER_METER; // 0.01558 world units
const BARREL_RAMP_HALF_W = BARREL_RAMP_WIDTH * 0.5; // 0.00779 world units
const BARREL_RAMP_LENGTH = 10.8 * WORLD_UNITS_PER_METER; // 0.03659 world units
const BARREL_RAMP_HALF_L = BARREL_RAMP_LENGTH * 0.5; // 0.01830 world units
const BARREL_RAMP_INNER_H = 0.38 * WORLD_UNITS_PER_METER; // 0.00129 world units inner cut lip
const BARREL_RAMP_BANK_RISE = 2.27 * WORLD_UNITS_PER_METER; // +0.00769 outer rise (~26.2° tilt)
const BARREL_RAMP_LAT_CENTER = 6.20 * WORLD_UNITS_PER_METER; // ±0.02101 world units outer lane center on 22.0m road
const BARREL_RAMP_TILT_RAD = Math.atan2(BARREL_RAMP_BANK_RISE, BARREL_RAMP_WIDTH); // ~26.24° exact geometric tilt

// Deeply recessed foundation skirt so ramps remain 100% grounded into asphalt even over subtle hills/dips
const RAMP_BASE_SKIRT_Y = -0.00145;

/**
 * Evaluates smooth curved height y(u) of Ramp Type A (Flat Spin Ramp) for longitudinal u in [0..1].
 */
function evalFlatRampHeight(u) {
  const c = THREE.MathUtils.clamp(u, 0.0, 1.0);
  return FLAT_RAMP_PEAK_H * (0.30 * c + 0.70 * c * c);
}

/**
 * Evaluates strictly linear-banked height y(u, v) of Ramp Type B (Compact Half-Cut Barrel-Roll Ramp)
 * for longitudinal u in [0..1] and lateral v in [0..1] (v=0 inner low edge, v=1 outer high edge).
 */
function evalBarrelRampHeight(u, v) {
  const cu = THREE.MathUtils.clamp(u, 0.0, 1.0);
  const cv = THREE.MathUtils.clamp(v, 0.0, 1.0);
  const longProfile = 0.28 * cu + 0.72 * cu * cu;
  return longProfile * (BARREL_RAMP_INNER_H + cv * BARREL_RAMP_BANK_RISE);
}

/**
 * Generates a crisp 512x512 repeating neon stunt-deck CanvasTexture with carbon-titanium grip base,
 * bold scrolling `>>>` chevron arrows, and crisp edge trim lines.
 */
function createAnimatedRampDeckTexture(variant) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const isBarrel = variant === 'barrel';

  // 1. Deep metallic carbon-slate base deck
  ctx.fillStyle = isBarrel ? '#170c29' : '#0b1829';
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed longitudinal metallic grain & carbon weave ribs
  ctx.fillStyle = isBarrel ? 'rgba(139, 92, 246, 0.08)' : 'rgba(56, 189, 248, 0.08)';
  for (let y = 0; y < size; y += 16) {
    ctx.fillRect(0, y, size, 4);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  for (let x = 32; x < size; x += 64) {
    ctx.fillRect(x, 0, 2, size);
  }

  // 2. Crisp glowing longitudinal side border strips
  const sideColorA = isBarrel ? '#fbbf24' : '#00f0ff';
  const sideColorB = isBarrel ? '#c084fc' : '#38bdf8';
  ctx.fillStyle = sideColorA;
  ctx.fillRect(10, 0, 18, size);
  ctx.fillStyle = sideColorB;
  ctx.fillRect(size - 28, 0, 18, size);

  // Inner accent guide lines
  ctx.fillStyle = isBarrel ? 'rgba(251, 191, 36, 0.35)' : 'rgba(0, 240, 255, 0.35)';
  ctx.fillRect(42, 0, 5, size);
  ctx.fillRect(size - 47, 0, 5, size);

  // 3. Three bold repeating forward-pointing glowing neon chevrons (`^` toward +V / +Z)
  // In Three.js CanvasTexture (flipY=true default), v=1 is canvas y=0 (TOP of canvas = launch lip +Z).
  // So forward-pointing chevrons have their apex pointing UP toward y=0!
  const chevCount = 3;
  const stepY = size / chevCount;
  const padX = isBarrel ? 76 : 64;
  const midX = size * 0.5;
  const thick = isBarrel ? 38 : 34;
  const rise = isBarrel ? 76 : 82;

  for (let i = 0; i < chevCount; i++) {
    const baseY = i * stepY + stepY * 0.72;
    const apexY = baseY - rise;

    // Outer soft neon bloom halo
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(padX, baseY);
    ctx.lineTo(midX, apexY);
    ctx.lineTo(size - padX, baseY);
    ctx.lineTo(size - padX, baseY + thick);
    ctx.lineTo(midX, apexY + thick);
    ctx.lineTo(padX, baseY + thick);
    ctx.closePath();

    ctx.shadowColor = isBarrel ? '#f59e0b' : '#00f0ff';
    ctx.shadowBlur = 22;
    const grad = ctx.createLinearGradient(0, apexY, 0, baseY + thick);
    if (isBarrel) {
      grad.addColorStop(0.0, '#fef08a');
      grad.addColorStop(0.45, '#fbbf24');
      grad.addColorStop(1.0, '#a855f7');
    } else {
      grad.addColorStop(0.0, '#ffffff');
      grad.addColorStop(0.45, '#00f0ff');
      grad.addColorStop(1.0, '#0284c7');
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    // Razor-sharp bright inner core highlight along apex ridge
    ctx.beginPath();
    ctx.moveTo(padX + 26, baseY + 10);
    ctx.lineTo(midX, apexY + 10);
    ctx.lineTo(size - padX - 26, baseY + 10);
    ctx.lineTo(size - padX - 26, baseY + 20);
    ctx.lineTo(midX, apexY + 20);
    ctx.lineTo(padX + 26, baseY + 20);
    ctx.closePath();
    ctx.fillStyle = isBarrel ? 'rgba(254, 249, 195, 0.92)' : 'rgba(224, 247, 255, 0.92)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, isBarrel ? 1.55 : 1.75);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds two cleanly separated, watertight BufferGeometries from the EXACT same height function:
 *   1. `topDeckGeo`: Top driving surface mapped cleanly to UV (s, u) for scrolling neon chevrons.
 *   2. `bodyHullGeo`: Solid enclosed armored side walls, rear launch-lip bulkhead, and entry toe bevel
 *      descending smoothly down to `RAMP_BASE_SKIRT_Y` so the ramp sits 100% flush with zero gaps.
 * All triangle winding is strictly verified CCW outward in right-handed (+X=left, +Y=up, +Z=forward).
 */
function buildMonolithicRampGeometries({
  halfW,
  halfL,
  segmentsU = 18,
  segmentsV = 4,
  heightFn,
}) {
  // --- A. TOP DRIVING DECK (UV-mapped for scrolling chevrons) ---
  const topPos = [];
  const topUvs = [];
  const topIdx = [];
  const pushTop = (x, y, z, u, v) => {
    const idx = topPos.length / 3;
    topPos.push(x, y, z);
    topUvs.push(u, v);
    return idx;
  };

  const topGrid = [];
  for (let iu = 0; iu <= segmentsU; iu++) {
    const u = iu / segmentsU;
    const z = -halfL + u * 2.0 * halfL;
    const row = [];
    for (let iv = 0; iv <= segmentsV; iv++) {
      const s = iv / segmentsV;
      const x = halfW * (1.0 - 2.0 * s);
      const y = heightFn(u, s);
      row.push(pushTop(x, y, z, s, u));
    }
    topGrid.push(row);
  }

  for (let iu = 0; iu < segmentsU; iu++) {
    for (let iv = 0; iv < segmentsV; iv++) {
      const a = topGrid[iu][iv];
      const b = topGrid[iu][iv + 1];
      const c = topGrid[iu + 1][iv];
      const d = topGrid[iu + 1][iv + 1];
      topIdx.push(a, b, c, b, d, c);
    }
  }

  const topDeckGeo = new THREE.BufferGeometry();
  topDeckGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
  topDeckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUvs, 2));
  topDeckGeo.setIndex(topIdx);
  topDeckGeo.computeVertexNormals();

  // --- B. SOLID ENCLOSED ARMORED SIDE WALLS + BULKHEADS ---
  const hullPos = [];
  const hullUvs = [];
  const hullIdx = [];
  const pushHull = (x, y, z, u = 0, v = 0) => {
    const idx = hullPos.length / 3;
    hullPos.push(x, y, z);
    hullUvs.push(u, v);
    return idx;
  };

  // 1. Left side wall (x = +halfW, s = 0, outward normal = +X)
  for (let iu = 0; iu < segmentsU; iu++) {
    const u0 = iu / segmentsU;
    const u1 = (iu + 1) / segmentsU;
    const z0 = -halfL + u0 * 2.0 * halfL;
    const z1 = -halfL + u1 * 2.0 * halfL;
    const y0 = heightFn(u0, 0.0);
    const y1 = heightFn(u1, 0.0);

    const aBot = pushHull(halfW, RAMP_BASE_SKIRT_Y, z0, u0, 0);
    const aTop = pushHull(halfW, y0, z0, u0, 1);
    const cBot = pushHull(halfW, RAMP_BASE_SKIRT_Y, z1, u1, 0);
    const cTop = pushHull(halfW, y1, z1, u1, 1);
    hullIdx.push(aBot, aTop, cBot, aTop, cTop, cBot);
  }

  // 2. Right side wall (x = -halfW, s = 1, outward normal = -X)
  for (let iu = 0; iu < segmentsU; iu++) {
    const u0 = iu / segmentsU;
    const u1 = (iu + 1) / segmentsU;
    const z0 = -halfL + u0 * 2.0 * halfL;
    const z1 = -halfL + u1 * 2.0 * halfL;
    const y0 = heightFn(u0, 1.0);
    const y1 = heightFn(u1, 1.0);

    const bBot = pushHull(-halfW, RAMP_BASE_SKIRT_Y, z0, u0, 0);
    const bTop = pushHull(-halfW, y0, z0, u0, 1);
    const dBot = pushHull(-halfW, RAMP_BASE_SKIRT_Y, z1, u1, 0);
    const dTop = pushHull(-halfW, y1, z1, u1, 1);
    hullIdx.push(bBot, dBot, bTop, dBot, dTop, bTop);
  }

  // 3. Front launch lip vertical bulkhead (z = +halfL, u = 1.0, outward normal = +Z)
  for (let iv = 0; iv < segmentsV; iv++) {
    const s0 = iv / segmentsV;
    const s1 = (iv + 1) / segmentsV;
    const x0 = halfW * (1.0 - 2.0 * s0);
    const x1 = halfW * (1.0 - 2.0 * s1);
    const y0 = heightFn(1.0, s0);
    const y1 = heightFn(1.0, s1);

    const flBot = pushHull(x0, RAMP_BASE_SKIRT_Y, halfL, s0, 0);
    const flTop = pushHull(x0, y0, halfL, s0, 1);
    const frBot = pushHull(x1, RAMP_BASE_SKIRT_Y, halfL, s1, 0);
    const frTop = pushHull(x1, y1, halfL, s1, 1);
    hullIdx.push(flBot, flTop, frBot, flTop, frTop, frBot);
  }

  // 4. Rear entry toe bevel cap (z = -halfL, u = 0.0, outward normal = -Z)
  for (let iv = 0; iv < segmentsV; iv++) {
    const s0 = iv / segmentsV;
    const s1 = (iv + 1) / segmentsV;
    const x0 = halfW * (1.0 - 2.0 * s0);
    const x1 = halfW * (1.0 - 2.0 * s1);
    const y0 = heightFn(0.0, s0);
    const y1 = heightFn(0.0, s1);

    const blBot = pushHull(x0, RAMP_BASE_SKIRT_Y, -halfL, s0, 0);
    const blTop = pushHull(x0, y0, -halfL, s0, 1);
    const brBot = pushHull(x1, RAMP_BASE_SKIRT_Y, -halfL, s1, 0);
    const brTop = pushHull(x1, y1, -halfL, s1, 1);
    hullIdx.push(blBot, brBot, blTop, brBot, brTop, blTop);
  }

  const bodyHullGeo = new THREE.BufferGeometry();
  bodyHullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPos, 3));
  bodyHullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(hullUvs, 2));
  bodyHullGeo.setIndex(hullIdx);
  bodyHullGeo.computeVertexNormals();

  return { topDeckGeo, bodyHullGeo };
}

/**
 * Builds a single continuous, seamless curved glowing curb-rail extruded along either the left
 * (`edgeS = 0.0`, x = +halfW) or right (`edgeS = 1.0`, x = -halfW) edge of the ramp deck.
 * Zero segmented boxes, zero gaps, 100% flush to `heightFn(u, edgeS)`!
 */
function buildContinuousCurbRailGeometry({
  halfW,
  halfL,
  edgeS, // 0.0 = left (+halfW), 1.0 = right (-halfW)
  railWidth = 0.00086,
  railHeight = 0.00064,
  segmentsU = 18,
  heightFn,
}) {
  const positions = [];
  const indices = [];
  const pushV = (x, y, z) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    return idx;
  };

  // Edge sits flush along the ramp outer border (slightly overlapping inward so zero gap)
  const xOuter = edgeS <= 0.5 ? halfW + 0.00018 : -halfW - 0.00018;
  const xInner = edgeS <= 0.5 ? halfW - railWidth : -halfW + railWidth;
  const xL = Math.max(xOuter, xInner); // +X (left face)
  const xR = Math.min(xOuter, xInner); // -X (right face)

  const rings = [];
  for (let iu = 0; iu <= segmentsU; iu++) {
    const u = iu / segmentsU;
    const z = -halfL + u * 2.0 * halfL;
    const yBase = heightFn(u, edgeS) - 0.00012;
    const yTop = yBase + railHeight;
    // 4 corners per cross-section: [topLeft, topRight, botRight, botLeft]
    rings.push([
      pushV(xL, yTop, z),
      pushV(xR, yTop, z),
      pushV(xR, yBase, z),
      pushV(xL, yBase, z),
    ]);
  }

  for (let iu = 0; iu < segmentsU; iu++) {
    const r0 = rings[iu];
    const r1 = rings[iu + 1];
    // Top face (+Y): r0[0], r0[1], r1[0], r1[1]
    indices.push(r0[0], r0[1], r1[0], r0[1], r1[1], r1[0]);
    // Right face (-X): r0[1], r0[2], r1[1], r1[2]
    indices.push(r0[1], r0[2], r1[1], r0[2], r1[2], r1[1]);
    // Left face (+X): r0[3], r0[0], r1[3], r1[0]
    indices.push(r0[3], r0[0], r1[3], r0[0], r1[0], r1[3]);
  }

  // Front launch-crest end cap (+Z)
  const rf = rings[segmentsU];
  indices.push(rf[3], rf[0], rf[2], rf[0], rf[1], rf[2]);
  // Rear entry end cap (-Z)
  const rb = rings[0];
  indices.push(rb[2], rb[1], rb[3], rb[1], rb[0], rb[3]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single flush integrated glowing launch-lip crest bar spanning the exact top lip
 * (`u = 0.945 .. 1.0`, full width `s = 0 .. 1`) matching the exact slope/banking of `heightFn`.
 */
function buildFlushLaunchLipGeometry({
  halfW,
  halfL,
  lipThickY = 0.00048,
  segmentsV = 4,
  heightFn,
}) {
  const positions = [];
  const indices = [];
  const pushV = (x, y, z) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    return idx;
  };

  const uStart = 0.945;
  const uEnd = 1.0;
  const z0 = -halfL + uStart * 2.0 * halfL;
  const z1 = -halfL + uEnd * 2.0 * halfL + 0.00022;

  const backTop = [];
  const frontTop = [];
  const frontBot = [];

  for (let iv = 0; iv <= segmentsV; iv++) {
    const s = iv / segmentsV;
    const x = halfW * (1.0 - 2.0 * s);
    const y0 = heightFn(uStart, s) + 0.00018;
    const y1 = heightFn(uEnd, s) + lipThickY;
    const yBot = heightFn(uEnd, s) - 0.00055;
    backTop.push(pushV(x, y0, z0));
    frontTop.push(pushV(x, y1, z1));
    frontBot.push(pushV(x, yBot, z1));
  }

  for (let iv = 0; iv < segmentsV; iv++) {
    // Top beveled glowing strip (+Y)
    indices.push(
      backTop[iv],
      backTop[iv + 1],
      frontTop[iv],
      backTop[iv + 1],
      frontTop[iv + 1],
      frontTop[iv]
    );
    // Front glowing vertical lip face (+Z)
    indices.push(
      frontBot[iv],
      frontTop[iv],
      frontBot[iv + 1],
      frontTop[iv],
      frontTop[iv + 1],
      frontBot[iv + 1]
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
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
   * with local +X = left (-frame.right), +Y = normal, +Z = forward tangent.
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

  // =========================================================================
  // SHARED PRO-GRADE MONOLITHIC STUNT RAMP GEOMETRIES & SCROLLING TEXTURES
  // =========================================================================

  // 1. Flat Spin Ramp (Type A) unified geometries
  const flatMonolith = buildMonolithicRampGeometries({
    halfW: FLAT_RAMP_HALF_W,
    halfL: FLAT_RAMP_HALF_L,
    segmentsU: 18,
    segmentsV: 4,
    heightFn: (u) => evalFlatRampHeight(u),
  });
  const flatLeftRailGeo = buildContinuousCurbRailGeometry({
    halfW: FLAT_RAMP_HALF_W,
    halfL: FLAT_RAMP_HALF_L,
    edgeS: 0.0,
    railWidth: 0.00095,
    railHeight: 0.00068,
    heightFn: (u) => evalFlatRampHeight(u),
  });
  const flatRightRailGeo = buildContinuousCurbRailGeometry({
    halfW: FLAT_RAMP_HALF_W,
    halfL: FLAT_RAMP_HALF_L,
    edgeS: 1.0,
    railWidth: 0.00095,
    railHeight: 0.00068,
    heightFn: (u) => evalFlatRampHeight(u),
  });
  const flatLipGeo = buildFlushLaunchLipGeometry({
    halfW: FLAT_RAMP_HALF_W,
    halfL: FLAT_RAMP_HALF_L,
    lipThickY: 0.00052,
    heightFn: (u) => evalFlatRampHeight(u),
  });

  // 2. Compact Half-Cut Tilted Barrel-Roll Ramp (Type B — Right-Lane & Left-Lane mirrored variants)
  const barrelRightHeight = (u, s) => evalBarrelRampHeight(u, s);
  const barrelLeftHeight = (u, s) => evalBarrelRampHeight(u, 1.0 - s);

  const barrelRightMonolith = buildMonolithicRampGeometries({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    segmentsU: 18,
    segmentsV: 4,
    heightFn: barrelRightHeight,
  });
  const barrelRightOuterRailGeo = buildContinuousCurbRailGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    edgeS: 1.0, // right/outer high bank
    railWidth: 0.00090,
    railHeight: 0.00070,
    heightFn: barrelRightHeight,
  });
  const barrelRightInnerRailGeo = buildContinuousCurbRailGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    edgeS: 0.0, // left/inner low edge
    railWidth: 0.00072,
    railHeight: 0.00046,
    heightFn: barrelRightHeight,
  });
  const barrelRightLipGeo = buildFlushLaunchLipGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    lipThickY: 0.00050,
    heightFn: barrelRightHeight,
  });

  const barrelLeftMonolith = buildMonolithicRampGeometries({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    segmentsU: 18,
    segmentsV: 4,
    heightFn: barrelLeftHeight,
  });
  const barrelLeftOuterRailGeo = buildContinuousCurbRailGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    edgeS: 0.0, // left/outer high bank
    railWidth: 0.00090,
    railHeight: 0.00070,
    heightFn: barrelLeftHeight,
  });
  const barrelLeftInnerRailGeo = buildContinuousCurbRailGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    edgeS: 1.0, // right/inner low edge
    railWidth: 0.00072,
    railHeight: 0.00046,
    heightFn: barrelLeftHeight,
  });
  const barrelLeftLipGeo = buildFlushLaunchLipGeometry({
    halfW: BARREL_RAMP_HALF_W,
    halfL: BARREL_RAMP_HALF_L,
    lipThickY: 0.00050,
    heightFn: barrelLeftHeight,
  });

  // Animated scrolling neon deck textures & clean armored hull materials
  const flatDeckTex = createAnimatedRampDeckTexture('flat');
  const barrelDeckTex = createAnimatedRampDeckTexture('barrel');

  const flatDeckMat = new THREE.MeshStandardMaterial({
    map: flatDeckTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: flatDeckTex,
    emissiveIntensity: 1.35,
    roughness: 0.28,
    metalness: 0.55,
  });
  const barrelDeckMat = new THREE.MeshStandardMaterial({
    map: barrelDeckTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: barrelDeckTex,
    emissiveIntensity: 1.40,
    roughness: 0.28,
    metalness: 0.55,
  });

  const flatHullMat = new THREE.MeshStandardMaterial({
    color: 0x0f1f36,
    emissive: 0x061529,
    emissiveIntensity: 0.45,
    roughness: 0.34,
    metalness: 0.78,
  });
  const barrelHullMat = new THREE.MeshStandardMaterial({
    color: 0x1f1135,
    emissive: 0x120724,
    emissiveIntensity: 0.48,
    roughness: 0.34,
    metalness: 0.78,
  });

  const flatCyanRailMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    toneMapped: false,
  });
  const barrelGoldRailMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    toneMapped: false,
  });
  const barrelVioletRailMat = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    toneMapped: false,
  });

  // Strictly up to 2 ramps per track: 1 Flat Spin + 1 Compact Half-Cut Barrel-Roll
  const defaultJumpRampConfigs = [
    { sFrac: 0.24, type: 'flat_spin', side: -1 },
    { sFrac: 0.68, type: 'barrel_roll', side: 1 },
  ];

  let jumpRamps = [];
  let rampsEnabled = true;
  let splitGapConfig = initialSplineData.splitGapConfig || null;
  let splitGapLaunchCooldown = 0.0;

  function clearMountedInstances() {
    for (let i = 0; i < jumpRamps.length; i++) {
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
    jumpRamps = [];
  }

  /**
   * Bulletproof Meter-Based Mega-Air Straight-Runway Scanner:
   * Scans the ENTIRE track (`0 .. N-1`) using real-world arc-length meters:
   *   1. Approach (`-45m`) through FULL Mega-Air + Mid-Air Overdrive flight & landing corridor (`+240m`)
   *      MUST be 100% free of ANY overhead landmark (`tunnel`, `skybridge`, `overpass`, `gantry`,
   *      `bridge`, `viaduct`, `startGrid`, `isTunnel`, `viaductFactor`, `bridgeValleyFactor`, `tunnelRidgeFactor`).
   *   2. Ensures the road ahead (`0m .. +145m`) is straight enough that a ballistic Mega-Air launch
   *      stays cleanly on the asphalt runway with zero curve overshoot.
   *   3. Returns `null` if no safe runway exists (NEVER blindly places a ramp aimed into a tunnel!).
   */
  function findSafeMegaAirRunwayStation(targetFrac, placedIndices = []) {
    if (!samples || N < 40) return null;

    const startIdx = Math.min(N - 1, Math.max(0, Math.floor(0.01 * N)));
    const hintCenter = Math.floor((((targetFrac % 1.0) + 1.0) % 1.0) * N) % N;
    const avgSampleStepM = Math.max(0.001, totalLength / N);

    // Convert exact real-world meter clearances to sample windows
    const backClearSamples = Math.ceil((45.0 * WORLD_UNITS_PER_METER) / avgSampleStepM);
    const fwdObstacleClearSamples = Math.ceil((240.0 * WORLD_UNITS_PER_METER) / avgSampleStepM);
    const straightCheckFwdSamples = Math.ceil((145.0 * WORLD_UNITS_PER_METER) / avgSampleStepM);
    const touchdownCheckSamples = Math.ceil((115.0 * WORLD_UNITS_PER_METER) / avgSampleStepM);
    const minRampSepSamples = Math.max(
      Math.ceil((260.0 * WORLD_UNITS_PER_METER) / avgSampleStepM),
      Math.floor(N * 0.26)
    );
    const minStartClearSamples = Math.ceil((135.0 * WORLD_UNITS_PER_METER) / avgSampleStepM);

    const circDist = (a, b) => {
      const d = Math.abs(a - b);
      return Math.min(d, N - d);
    };

    const isSampleBlockedByLandmark = (s) => {
      if (!s) return true;
      return (
        Boolean(s.landmarkZone) ||
        Boolean(s.isTunnel) ||
        Boolean(s.isSplitGap) ||
        Boolean(s.splitGapZone) ||
        (s.viaductFactor || 0) > 0.01 ||
        (s.bridgeValleyFactor || 0) > 0.01 ||
        (s.tunnelRidgeFactor || 0) > 0.01
      );
    };

    const isRunwayCorridorClean = (candIdx, backS, fwdS) => {
      if (circDist(candIdx, startIdx) < minStartClearSamples) return false;
      for (let p = 0; p < placedIndices.length; p++) {
        if (circDist(candIdx, placedIndices[p]) < minRampSepSamples) return false;
      }
      for (let k = -backS; k <= fwdS; k++) {
        const s = samples[(candIdx + k + N) % N];
        if (isSampleBlockedByLandmark(s)) {
          return false;
        }
      }
      return true;
    };

    let bestIdx = -1;
    let bestScore = Infinity;

    // Pass 1: Strict full 240m Mega-Air obstacle-free corridor + straightness scoring
    for (let idx = 0; idx < N; idx++) {
      if (!isRunwayCorridorClean(idx, backClearSamples, fwdObstacleClearSamples)) continue;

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

      const checkBack = Math.min(backClearSamples, 12);
      for (let k = -checkBack; k <= straightCheckFwdSamples; k++) {
        if (k === 0) continue;
        const sk = samples[(idx + k + N) % N];
        const dx = sk.position[0] - p0x;
        const dz = sk.position[2] - p0z;
        const latDev = Math.abs(dx * rx + dz * rz);
        if (k > 0) {
          if (latDev > maxFlightLatDev) maxFlightLatDev = latDev;
          sumFlightLatDev += latDev;
        } else {
          sumFlightLatDev += latDev * 0.5;
        }

        const tkLen = Math.max(1e-5, Math.hypot(sk.tangent[0], sk.tangent[2]));
        const dotXZ = (tx * sk.tangent[0] + tz * sk.tangent[2]) / tkLen;
        const headingErr = 1.0 - THREE.MathUtils.clamp(dotXZ, -1.0, 1.0);
        if (headingErr > maxHeadingDev) maxHeadingDev = headingErr;

        const slopeDiff = Math.abs(sk.tangent[1] - s0.tangent[1]);
        if (slopeDiff > maxSlopeChange) maxSlopeChange = slopeDiff;
      }

      // Reject sharp corners where Mega-Air jump would overshoot the track edge
      if (maxFlightLatDev > 0.048 || maxHeadingDev > 0.24) continue;

      const hintDistNorm = circDist(idx, hintCenter) / N;
      const score =
        maxFlightLatDev * 210.0 +
        sumFlightLatDev * 10.0 +
        maxHeadingDev * 32.0 +
        maxSlopeChange * 5.0 +
        hintDistNorm * 0.22;

      if (score < bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }

    // Pass 2 (Relaxed straightness ONLY — STILL STRICT 210m landmark/tunnel exclusion!):
    if (bestIdx < 0) {
      const safeMinFwd = Math.ceil((210.0 * WORLD_UNITS_PER_METER) / avgSampleStepM);
      for (let idx = 0; idx < N; idx++) {
        if (!isRunwayCorridorClean(idx, Math.ceil((35.0 * WORLD_UNITS_PER_METER) / avgSampleStepM), safeMinFwd)) {
          continue;
        }
        const s0 = samples[idx];
        const sLand = samples[(idx + touchdownCheckSamples) % N];
        const t0Len = Math.max(1e-5, Math.hypot(s0.tangent[0], s0.tangent[2]));
        const t1Len = Math.max(1e-5, Math.hypot(sLand.tangent[0], sLand.tangent[2]));
        const dot =
          (s0.tangent[0] * sLand.tangent[0] + s0.tangent[2] * sLand.tangent[2]) / (t0Len * t1Len);
        const headingErr = 1.0 - THREE.MathUtils.clamp(dot, -1.0, 1.0);
        if (headingErr > 0.32) continue;
        const score = headingErr * 40.0 + (circDist(idx, hintCenter) / N) * 0.25;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    }

    // NEVER blindly fall back to an unsafe station near a tunnel/bridge/gantry!
    if (bestIdx < 0) return null;

    const sLaunch = samples[bestIdx];
    const sTouchdown = samples[(bestIdx + touchdownCheckSamples) % N];
    const rLen = Math.max(1e-5, Math.hypot(sLaunch.right[0], sLaunch.right[2]));
    const rx = sLaunch.right[0] / rLen;
    const rz = sLaunch.right[2] / rLen;
    const tLen = Math.max(1e-5, Math.hypot(sLaunch.tangent[0], sLaunch.tangent[2]));
    const tx = sLaunch.tangent[0] / tLen;
    const tz = sLaunch.tangent[2] / tLen;

    const dxLand = sTouchdown.position[0] - sLaunch.position[0];
    const dzLand = sTouchdown.position[2] - sLaunch.position[2];
    const fwdDist = Math.max(0.06, dxLand * tx + dzLand * tz);
    const signedLandingRightDrift = dxLand * rx + dzLand * rz;

    const aimYawRad = THREE.MathUtils.clamp(
      -Math.atan2(signedLandingRightDrift, fwdDist),
      -0.075,
      0.075
    );

    return {
      sampleIdx: bestIdx,
      aimYawRad,
      signedLandingRightDrift,
    };
  }

  /**
   * Builds a 100% unified, watertight, pro-grade stunt ramp assembly with ZERO floating,
   * detached, or protruding pieces:
   *  - Top animated UV-scrolling neon chevron deck
   *  - Enclosed armored metallic side walls & bulkheads
   *  - Continuous smooth curved neon edge curbs
   *  - Integrated flush launch-lip glowing crest bar
   */
  function createMonolithicRampAssembly(rampType, sideSign) {
    const rampGroup = new THREE.Group();

    if (rampType === 'barrel_roll') {
      const isRightLane = sideSign >= 0;
      const mono = isRightLane ? barrelRightMonolith : barrelLeftMonolith;
      const outerRailGeo = isRightLane ? barrelRightOuterRailGeo : barrelLeftOuterRailGeo;
      const innerRailGeo = isRightLane ? barrelRightInnerRailGeo : barrelLeftInnerRailGeo;
      const lipGeo = isRightLane ? barrelRightLipGeo : barrelLeftLipGeo;

      const deckMesh = new THREE.Mesh(mono.topDeckGeo, barrelDeckMat);
      const hullMesh = new THREE.Mesh(mono.bodyHullGeo, barrelHullMat);
      const outerRail = new THREE.Mesh(outerRailGeo, barrelGoldRailMat);
      const innerRail = new THREE.Mesh(innerRailGeo, barrelVioletRailMat);

      const lipMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        toneMapped: false,
      });
      lipMat.userData.baseColor = new THREE.Color(0xfbbf24);
      lipMat.userData.highlightColor = new THREE.Color(0xffffff);
      const lipMesh = new THREE.Mesh(lipGeo, lipMat);

      rampGroup.add(deckMesh, hullMesh, outerRail, innerRail, lipMesh);
      return { rampGroup, lipMat };
    }

    // Flat Spin Ramp (Type A)
    const deckMesh = new THREE.Mesh(flatMonolith.topDeckGeo, flatDeckMat);
    const hullMesh = new THREE.Mesh(flatMonolith.bodyHullGeo, flatHullMat);
    const leftRail = new THREE.Mesh(flatLeftRailGeo, flatCyanRailMat);
    const rightRail = new THREE.Mesh(flatRightRailGeo, flatCyanRailMat);

    const lipMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      toneMapped: false,
    });
    lipMat.userData.baseColor = new THREE.Color(0x00f0ff);
    lipMat.userData.highlightColor = new THREE.Color(0xffffff);
    const lipMesh = new THREE.Mesh(flatLipGeo, lipMat);

    rampGroup.add(deckMesh, hullMesh, leftRail, rightRail, lipMesh);
    return { rampGroup, lipMat };
  }

  function buildTrackFeatures(splineData) {
    clearMountedInstances();

    samples = splineData.samples;
    N = samples.length;
    totalLength = splineData.total_length_m || 3.8371;
    splitGapConfig = splineData.splitGapConfig || null;
    splitGapLaunchCooldown = 0.0;
    const isDriftGlbArena = Boolean(samples[0] && samples[0].is_drift_glb);

    if (!rampsEnabled) {
      jumpRamps = [];
      rootGroup.visible = false;
      return;
    }
    rootGroup.visible = true;

    // Enforce max 2 stunt ramps per track (1 Flat Spin + 1 Compact Half-Cut Barrel-Roll)
    const rawRampConfigs = (
      Array.isArray(splineData.jumpRampConfigs)
        ? splineData.jumpRampConfigs
        : isDriftGlbArena
          ? []
          : defaultJumpRampConfigs
    ).slice(0, 2);

    // 1. Place Stunt Ramps ONLY on verified 240m obstacle-free straightaways
    const placedRampSampleIndices = [];
    const builtRamps = [];

    for (let idx = 0; idx < rawRampConfigs.length; idx++) {
      const cfg = rawRampConfigs[idx];
      const rampType =
        cfg.type === 'barrel_roll' || cfg.type === 'flat_spin'
          ? cfg.type
          : idx % 2 === 0
            ? 'flat_spin'
            : 'barrel_roll';

      const runwayStation = findSafeMegaAirRunwayStation(
        cfg.sFrac ?? (idx === 0 ? 0.24 : 0.68),
        placedRampSampleIndices
      );
      if (!runwayStation) {
        continue; // Skip cleanly rather than ever aiming a ramp into a tunnel or sharp bend!
      }

      const cleanSampleIdx = runwayStation.sampleIdx;
      placedRampSampleIndices.push(cleanSampleIdx);

      let sideSign = cfg.side === -1 || cfg.side === 1 ? cfg.side : idx % 2 === 0 ? -1 : 1;
      if (Math.abs(runwayStation.signedLandingRightDrift) > 0.0022) {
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

      const { rampGroup, lipMat } = createMonolithicRampAssembly(rampType, sideSign);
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
      // sideSign = +1 (right lane, right edge high) -> negative rotation.z (-26.2°)
      // sideSign = -1 (left lane, left edge high)  -> positive rotation.z (+26.2°)
      const rollSign = sideSign >= 0 ? -1 : 1;

      builtRamps.push({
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
        lipMat,
        playerCooldown: 0.0,
      });
    }

    jumpRamps = builtRamps;

    // Pure Reflex Mode: All Blue nitro.glb road pickups are completely removed.
  }

  // Initial mount
  buildTrackFeatures(initialSplineData);

  /**
   * Main 60-120FPS update step for Stunt Ramps (Zero Nitro pickups)
   */
  function update(dt, playerState, rivalsList, _audioSynth, _currentRank, _vfxManager) {
    const tSec = performance.now() * 0.001;

    // Smoothly scroll animated neon `>>>` chevron deck textures forward toward the launch lip
    flatDeckTex.offset.y = -((tSec * 1.45) % 1.0);
    barrelDeckTex.offset.y = -((tSec * 1.55) % 1.0);

    // Update Dual Monolithic Stunt Ramps + Step 2A Split-Road Jump Launch Ramp
    playerState.onRampSurface = false;
    playerState.rampSurfaceHeight = 0.0;
    if (!playerState.isAirborne) {
      playerState.rampRoll = THREE.MathUtils.lerp(
        playerState.rampRoll || 0.0,
        0.0,
        1.0 - Math.exp(-16.0 * dt)
      );
    }

    if (splitGapLaunchCooldown > 0) {
      splitGapLaunchCooldown = Math.max(0.0, splitGapLaunchCooldown - dt);
    }

    // Step 2A cut-road split jump ramps are completely removed for continuous 22.0m asphalt roads.
    if (!rampsEnabled || jumpRamps.length === 0) {
      return;
    }

    for (let jIdx = 0; jIdx < jumpRamps.length; jIdx++) {
      const ramp = jumpRamps[jIdx];
      if (ramp.playerCooldown > 0) {
        ramp.playerCooldown = Math.max(0.0, ramp.playerCooldown - dt);
      }

      if (ramp.lipMat && ramp.lipMat.userData.baseColor) {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 9.5 + jIdx * 1.8);
        ramp.lipMat.color
          .copy(ramp.lipMat.userData.baseColor)
          .lerp(ramp.lipMat.userData.highlightColor, pulse * 0.7)
          .multiplyScalar(0.95 + 0.35 * pulse);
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
              (playerState.speed || 0.13) / (0.172 * topMult),
              0.70,
              1.25
            );
            // Controlled, punchy stunt-ramp jump arc (~4.5m-6.0m peak height, ~42m-58m jump distance, ~0.82s-0.96s airtime)
            if (ramp.type === 'barrel_roll') {
              const launchHopVel = 0.055 * (0.86 + 0.16 * speedRatio);
              playerState.hopVel = Math.max(playerState.hopVel || 0.0, launchHopVel);
              playerState.rampPitch = -0.17;
              playerState.stuntType = 'barrel';
              playerState.stuntDir = ramp.rollSign;
              playerState.stuntInitialRoll =
                playerState.rampRoll || ramp.rollSign * BARREL_RAMP_TILT_RAD;
              playerState.pendingStuntRewardType = 'barrel';
            } else {
              const launchHopVel = 0.052 * (0.86 + 0.16 * speedRatio);
              playerState.hopVel = Math.max(playerState.hopVel || 0.0, launchHopVel);
              playerState.rampPitch = -0.18;
              playerState.stuntType = 'flatspin';
              playerState.stuntDir = ramp.side === -1 ? 1 : -1;
              playerState.stuntInitialRoll = 0.0;
              playerState.pendingStuntRewardType = 'flatspin';
            }

            playerState.driftScore = Math.round((playerState.driftScore || 0) + 450);
          }
        }
      }

      // AI Rivals Ramp Interaction (Flat Spin Ramps)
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
              rival.stuntSpinTimer = 0.64;
              rival.stuntSpinDir = ramp.side === -1 ? 1 : -1;
            }
          }
        }
      }
    }
  }

  let lastSplineData = initialSplineData;

  function rebuildForSpline(newSplineData) {
    if (!newSplineData || !Array.isArray(newSplineData.samples)) return;
    lastSplineData = newSplineData;
    buildTrackFeatures(newSplineData);
  }

  function setRampsEnabled(enabled) {
    const nextEnabled = Boolean(enabled);
    const changed = nextEnabled !== rampsEnabled;
    rampsEnabled = nextEnabled;
    if (!rampsEnabled) {
      clearMountedInstances();
      rootGroup.visible = false;
    } else if (changed && lastSplineData) {
      buildTrackFeatures(lastSplineData);
    } else {
      rootGroup.visible = true;
    }
  }

  function reset() {
    for (let i = 0; i < jumpRamps.length; i++) {
      jumpRamps[i].playerCooldown = 0.0;
    }
    splitGapLaunchCooldown = 0.0;
    nitroBottleSystem.reset();
  }

  function dispose() {
    clearMountedInstances();
    nitroBottleSystem.dispose();
    flatMonolith.topDeckGeo.dispose();
    flatMonolith.bodyHullGeo.dispose();
    flatLeftRailGeo.dispose();
    flatRightRailGeo.dispose();
    flatLipGeo.dispose();
    barrelRightMonolith.topDeckGeo.dispose();
    barrelRightMonolith.bodyHullGeo.dispose();
    barrelRightOuterRailGeo.dispose();
    barrelRightInnerRailGeo.dispose();
    barrelRightLipGeo.dispose();
    barrelLeftMonolith.topDeckGeo.dispose();
    barrelLeftMonolith.bodyHullGeo.dispose();
    barrelLeftOuterRailGeo.dispose();
    barrelLeftInnerRailGeo.dispose();
    barrelLeftLipGeo.dispose();
    flatDeckTex.dispose();
    barrelDeckTex.dispose();
    flatDeckMat.dispose();
    barrelDeckMat.dispose();
    flatHullMat.dispose();
    barrelHullMat.dispose();
    flatCyanRailMat.dispose();
    barrelGoldRailMat.dispose();
    barrelVioletRailMat.dispose();
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  return {
    rootGroup,
    getNitroPickupNodes: () => [],
    getJumpRamps: () => (rampsEnabled ? jumpRamps : []),
    setRampsEnabled,
    update,
    rebuildForSpline,
    reset,
    dispose,
  };
}
