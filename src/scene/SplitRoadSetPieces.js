import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Step 2A: Signature Adrenaline Split-Road Jump Set-Pieces (First 6 Existing Tracks ONLY)
 *
 * Strictly preserves:
 *  - All 11 procedural tracks (zero new tracks created, roster untouched)
 *  - 22.0m asphalt road width (half_width_m = 11.0m = 0.03727 WU)
 *  - Right-handed spline basis matrices (`det === +1.0`) & verified outward CCW winding
 *  - Distance-based proximity culling (280m ahead / 80m behind player) for locked 60–120 FPS
 *  - Zero PointLights, merged static architectural geometry, zero per-frame allocations
 */

export const WORLD_UNITS_PER_METER = 0.003388;
const CULL_AHEAD_WU = 280.0 * WORLD_UNITS_PER_METER;
const CULL_BEHIND_WU = 80.0 * WORLD_UNITS_PER_METER;

// Shared calibrated ramp & catch-ramp dimensions (exact 1:1 sync between 3D mesh and physics!)
export const SPLIT_RAMP_LENGTH_M = 16.0;
export const SPLIT_RAMP_LENGTH_WU = SPLIT_RAMP_LENGTH_M * WORLD_UNITS_PER_METER; // ~0.0542 WU
export const SPLIT_RAMP_PEAK_H_M = 2.08;
export const SPLIT_RAMP_PEAK_H_WU = SPLIT_RAMP_PEAK_H_M * WORLD_UNITS_PER_METER; // ~0.00705 WU

export const CATCH_RAMP_DROP_START_M = 2.15;
export const CATCH_RAMP_DROP_START_WU = CATCH_RAMP_DROP_START_M * WORLD_UNITS_PER_METER; // ~0.00728 WU
export const CATCH_RAMP_DROP_END_M = 0.04;
export const CATCH_RAMP_DROP_END_WU = CATCH_RAMP_DROP_END_M * WORLD_UNITS_PER_METER;

export const SIDE_CATWALK_WIDTH_M = 3.5;
export const SIDE_CATWALK_WIDTH_WU = SIDE_CATWALK_WIDTH_M * WORLD_UNITS_PER_METER;

/**
 * Exact Step 2A assignments for the FIRST 6 EXISTING PROCEDURAL TRACKS ONLY.
 * Each track receives one distinct, biome-matched signature Split-Road Jump set-piece.
 */
export const STEP_2A_SPLIT_ROAD_TRACKS = {
  'sr-spring-sunset': {
    theme: 'broken_viaduct',
    title: 'BROKEN VIADUCT GAP',
    targetFrac: 0.42,
    gapLengthM: 44.0,
    catwalkSide: 1,
    chasmDepthM: 18.0,
  },
  'sr-spring-night': {
    theme: 'cyber_skydeck',
    title: 'CYBER SKY-DECK GAP',
    targetFrac: 0.78,
    gapLengthM: 45.0,
    catwalkSide: -1,
    chasmDepthM: 22.0,
  },
  'sr-summer-day': {
    theme: 'steel_drawbridge',
    title: 'STEEL DRAWBRIDGE LEAP',
    targetFrac: 0.90,
    gapLengthM: 44.0,
    catwalkSide: 1,
    chasmDepthM: 15.0,
  },
  'sr-summer-sunset': {
    theme: 'redrock_gorge',
    title: 'RED-ROCK GORGE LEAP',
    targetFrac: 0.79,
    gapLengthM: 43.0,
    catwalkSide: -1,
    chasmDepthM: 18.0,
  },
  'sr-summer-night': {
    theme: 'cyber_bridge_break',
    title: 'MIDNIGHT OVERPASS BREAK',
    targetFrac: 0.82,
    gapLengthM: 44.0,
    catwalkSide: 1,
    chasmDepthM: 17.0,
  },
  'sr-autumn-day': {
    theme: 'mountain_cliff_drop',
    title: 'BLIND CLIFF-DROP PLUNGE',
    targetFrac: 0.78,
    gapLengthM: 45.0,
    catwalkSide: -1,
    chasmDepthM: 20.0,
  },
};

/**
 * Shared height curve for the Split-Road Launch Ramp (u in [0..1]: 0 at entry, 1 at launch lip).
 */
export function evalSplitGapLaunchRampHeight(u) {
  const c = THREE.MathUtils.clamp(u, 0.0, 1.0);
  return SPLIT_RAMP_PEAK_H_WU * (0.24 * c + 0.76 * c * c);
}

/**
 * Shared height curve for the lower rough Emergency Catch-Ramp (t in [0..1]: 0 at low drop lip, 1 flush at main deck).
 * Returns negative Y offset in world units relative to road surface.
 */
export function evalSplitGapCatchRampHeight(t) {
  const c = THREE.MathUtils.clamp(t, 0.0, 1.0);
  const eased = c * (0.72 + 0.28 * c);
  return -THREE.MathUtils.lerp(CATCH_RAMP_DROP_START_WU, CATCH_RAMP_DROP_END_WU, eased);
}

function normalizeGeoForMerge(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position.clone());
  out.setAttribute('normal', g.attributes.normal.clone());
  g.dispose();
  return out;
}

function mergeCleanParts(parts) {
  if (!parts || parts.length === 0) return null;
  const norm = parts.map((p) => normalizeGeoForMerge(p));
  const merged = mergeGeometries(norm, false);
  for (const n of norm) n.dispose();
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Builds a strictly right-handed orthonormal basis matrix (`det === +1.0`) at spline sample `frame`:
 *   +X = left (-frame.right), +Y = normal, +Z = forward tangent.
 */
const _bFwd = new THREE.Vector3();
const _bUp = new THREE.Vector3();
const _bLeft = new THREE.Vector3();
const _bMat = new THREE.Matrix4();

function buildRightHandedBasisMatrix(pos, normal, tangent, outMat = new THREE.Matrix4()) {
  _bFwd.copy(tangent).normalize();
  _bUp.copy(normal).normalize();
  _bLeft.crossVectors(_bUp, _bFwd);
  if (_bLeft.lengthSq() < 1e-8) {
    _bLeft.set(1, 0, 0);
  } else {
    _bLeft.normalize();
  }
  _bUp.crossVectors(_bFwd, _bLeft).normalize();
  _bFwd.crossVectors(_bLeft, _bUp).normalize();
  outMat.makeBasis(_bLeft, _bUp, _bFwd);
  outMat.setPosition(pos);
  return outMat;
}

function sampleSplineLinear(samples, totalLength, sVal) {
  const N = samples.length;
  const wrapped = ((sVal % totalLength) + totalLength) % totalLength;
  let lo = 0;
  let hi = N - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].arc_length_m <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const s0 = samples[lo];
  const s1 = samples[(lo + 1) % N];
  const segLen = Math.max(1e-5, (lo + 1 === N ? totalLength : s1.arc_length_m) - s0.arc_length_m);
  const a = THREE.MathUtils.clamp((wrapped - s0.arc_length_m) / segLen, 0.0, 1.0);

  const pos = new THREE.Vector3().fromArray(s0.position).lerp(new THREE.Vector3().fromArray(s1.position), a);
  const tangent = new THREE.Vector3().fromArray(s0.tangent).lerp(new THREE.Vector3().fromArray(s1.tangent), a).normalize();
  const right = new THREE.Vector3().fromArray(s0.right).lerp(new THREE.Vector3().fromArray(s1.right), a).normalize();
  const normal = new THREE.Vector3().fromArray(s0.normal).lerp(new THREE.Vector3().fromArray(s1.normal), a).normalize();
  const halfWidth = THREE.MathUtils.lerp(s0.half_width_m || 0.03727, s1.half_width_m || 0.03727, a);

  return { index: lo, s: wrapped, pos, tangent, right, normal, halfWidth };
}

/**
 * Scans the track spline to locate the cleanest, straightest open 22.0m sector far away from
 * `startGrid` and ALL existing landmark exclusion zones (`viaduct`, `tunnel`, `skybridge`, `bridge`, `overpass`).
 * Tags `samples[i].isSplitGap`, `samples[i].gapChasmDrop`, `samples[i].splitGapZone`, `samples[i].landmarkZone`,
 * and stores `splineData.splitGapConfig`.
 */
export function tagSplitRoadSetPiece(splineData, { trackId = '', mapId = '' } = {}) {
  if (!splineData || !Array.isArray(splineData.samples) || splineData.samples.length < 60) {
    if (splineData) splineData.splitGapConfig = null;
    return null;
  }

  const samples = splineData.samples;
  const N = samples.length;

  // Clear any prior tags on cached spline objects before re-evaluating
  for (let i = 0; i < N; i++) {
    samples[i].isSplitGap = false;
    samples[i].gapChasmDrop = 0.0;
    samples[i].splitGapZone = null;
    if (samples[i].landmarkZone === 'split_gap') {
      samples[i].landmarkZone = null;
    }
  }
  splineData.splitGapConfig = null;

  const spec = STEP_2A_SPLIT_ROAD_TRACKS[String(trackId || '').trim().toLowerCase()];
  if (!spec) {
    return null;
  }

  const totalLength = splineData.total_length_m || 3.8;
  const avgStepWu = Math.max(0.001, totalLength / N);
  const startIdx = Math.min(N - 1, Math.max(0, splineData.startFinishIdx ?? 1));
  const hintIdx = Math.floor((((spec.targetFrac % 1.0) + 1.0) % 1.0) * N) % N;

  const gapLenWu = spec.gapLengthM * WORLD_UNITS_PER_METER;
  const gapHalfSamples = Math.max(3, Math.ceil((gapLenWu * 0.5) / avgStepWu));
  const clearBackSamples = Math.ceil((75.0 * WORLD_UNITS_PER_METER) / avgStepWu);
  const clearFwdSamples = Math.ceil((105.0 * WORLD_UNITS_PER_METER) / avgStepWu);
  const minStartSamples = Math.ceil((165.0 * WORLD_UNITS_PER_METER) / avgStepWu);

  const circDist = (a, b) => {
    const d = Math.abs(a - b);
    return Math.min(d, N - d);
  };

  const isSampleBlocked = (s) => {
    if (!s) return true;
    return (
      Boolean(s.landmarkZone) ||
      Boolean(s.isTunnel) ||
      (s.viaductFactor || 0) > 0.01 ||
      (s.bridgeValleyFactor || 0) > 0.01 ||
      (s.tunnelRidgeFactor || 0) > 0.01
    );
  };

  let bestLaunchIdx = -1;
  let bestScore = Infinity;

  const scanPass = (maxLatDev, maxHeadingErr, backPad, fwdPad) => {
    for (let idx = 0; idx < N; idx++) {
      if (circDist(idx, startIdx) < minStartSamples) continue;

      let blocked = false;
      for (let k = -backPad; k <= fwdPad; k++) {
        const sk = samples[(idx + k + N) % N];
        if (isSampleBlocked(sk)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const s0 = samples[idx];
      const p0x = s0.position[0];
      const p0z = s0.position[2];
      const t0Len = Math.max(1e-5, Math.hypot(s0.tangent[0], s0.tangent[2]));
      const tx = s0.tangent[0] / t0Len;
      const tz = s0.tangent[2] / t0Len;
      const r0Len = Math.max(1e-5, Math.hypot(s0.right[0], s0.right[2]));
      const rx = s0.right[0] / r0Len;
      const rz = s0.right[2] / r0Len;

      const checkBack = Math.min(backPad, Math.ceil((28.0 * WORLD_UNITS_PER_METER) / avgStepWu));
      const checkFwd = Math.ceil(((spec.gapLengthM + 30.0) * WORLD_UNITS_PER_METER) / avgStepWu);

      let maxLat = 0.0;
      let sumLat = 0.0;
      let maxHead = 0.0;
      let maxBank = 0.0;

      for (let k = -checkBack; k <= checkFwd; k++) {
        if (k === 0) continue;
        const sk = samples[(idx + k + N) % N];
        const dx = sk.position[0] - p0x;
        const dz = sk.position[2] - p0z;
        const lat = Math.abs(dx * rx + dz * rz);
        if (lat > maxLat) maxLat = lat;
        sumLat += lat;

        const tkLen = Math.max(1e-5, Math.hypot(sk.tangent[0], sk.tangent[2]));
        const dot = (tx * sk.tangent[0] + tz * sk.tangent[2]) / tkLen;
        const hErr = 1.0 - THREE.MathUtils.clamp(dot, -1.0, 1.0);
        if (hErr > maxHead) maxHead = hErr;

        const bankAbs = Math.abs(sk.bank_deg || 0.0);
        if (bankAbs > maxBank) maxBank = bankAbs;
      }

      if (maxLat > maxLatDev || maxHead > maxHeadingErr) continue;

      const hintNorm = circDist(idx, hintIdx) / N;
      const score = maxLat * 240.0 + sumLat * 8.0 + maxHead * 42.0 + maxBank * 0.15 + hintNorm * 0.55;
      if (score < bestScore) {
        bestScore = score;
        bestLaunchIdx = idx;
      }
    }
  };

  // Pass 1: Strict straight open sector away from all landmarks
  scanPass(0.022, 0.09, clearBackSamples, clearFwdSamples);
  // Pass 2: Slightly gentler curve tolerance while STILL enforcing strict landmark exclusion
  if (bestLaunchIdx < 0) {
    scanPass(0.042, 0.22, Math.ceil((50.0 * WORLD_UNITS_PER_METER) / avgStepWu), Math.ceil((85.0 * WORLD_UNITS_PER_METER) / avgStepWu));
  }
  if (bestLaunchIdx < 0) {
    return null;
  }

  const gapStartS = samples[bestLaunchIdx].arc_length_m;
  const rampStartS = ((gapStartS - SPLIT_RAMP_LENGTH_WU) % totalLength + totalLength) % totalLength;
  const gapEndS = (gapStartS + gapLenWu) % totalLength;
  const gapMidS = (gapStartS + gapLenWu * 0.5) % totalLength;

  // Catch-ramp sits tucked below the final ~18m of the gap so dry (0-Nitro, ~37–41m) jumps
  // land short onto the rough Emergency Catch-Ramp, while Tier 2–4 Blue Nitro (~48–58m) clears onto the Main Deck!
  const catchRampLenM = 17.5;
  const catchRampStartOffsetM = Math.max(20.0, spec.gapLengthM - catchRampLenM);
  const catchRampStartS = (gapStartS + catchRampStartOffsetM * WORLD_UNITS_PER_METER) % totalLength;
  const catchRampEndS = (gapEndS + 2.5 * WORLD_UNITS_PER_METER) % totalLength;

  const launchFrame = sampleSplineLinear(samples, totalLength, gapStartS);
  const halfW = launchFrame.halfWidth || 0.03727;
  const catwalkSide = spec.catwalkSide >= 0 ? 1 : -1;
  const catwalkHalfW = SIDE_CATWALK_WIDTH_WU * 0.5;
  // Side-Catwalk hugs the outer edge of the 22.0m road, leaving ~18.2m full-width launch ramp for main racing!
  const catwalkLatOffset = catwalkSide * (halfW - catwalkHalfW - 0.0008);
  const mainRampMinLat = catwalkSide > 0 ? -(halfW - 0.0012) : -(halfW - SIDE_CATWALK_WIDTH_WU - 0.0018);
  const mainRampMaxLat = catwalkSide > 0 ? halfW - SIDE_CATWALK_WIDTH_WU - 0.0018 : halfW - 0.0012;
  const mainRampCenterLat = 0.5 * (mainRampMinLat + mainRampMaxLat);
  const mainRampHalfW = 0.5 * (mainRampMaxLat - mainRampMinLat);

  // Tag samples cleanly along the approach, split gap, chasm terrain carve, and landing zone
  const wrapSignedDelta = (sA, sB) =>
    ((sA - sB + totalLength * 0.5) % totalLength) - totalLength * 0.5;

  const chasmMarginWu = 10.0 * WORLD_UNITS_PER_METER;
  const exclusionBeforeWu = 42.0 * WORLD_UNITS_PER_METER;
  const exclusionAfterWu = 48.0 * WORLD_UNITS_PER_METER;

  for (let i = 0; i < N; i++) {
    const s = samples[i];
    const dFromStart = wrapSignedDelta(s.arc_length_m, gapStartS);

    if (dFromStart >= -exclusionBeforeWu && dFromStart <= gapLenWu + exclusionAfterWu) {
      if (!s.landmarkZone) {
        s.landmarkZone = 'split_gap';
      }
      if (dFromStart >= -SPLIT_RAMP_LENGTH_WU && dFromStart < 0.0) {
        s.splitGapZone = 'ramp';
      } else if (dFromStart >= 0.0 && dFromStart <= gapLenWu) {
        s.splitGapZone = 'gap';
        s.isSplitGap = true;
      } else if (dFromStart > gapLenWu) {
        s.splitGapZone = 'landing';
      } else {
        s.splitGapZone = 'approach';
      }
    }

    // Smooth chasm terrain depression curve beneath the split gap
    if (dFromStart >= -chasmMarginWu && dFromStart <= gapLenWu + chasmMarginWu) {
      const rampIn = THREE.MathUtils.smoothstep(dFromStart, -chasmMarginWu, 3.5 * WORLD_UNITS_PER_METER);
      const rampOut = 1.0 - THREE.MathUtils.smoothstep(dFromStart, gapLenWu - 3.5 * WORLD_UNITS_PER_METER, gapLenWu + chasmMarginWu);
      s.gapChasmDrop = Math.max(s.gapChasmDrop || 0.0, rampIn * rampOut);
    }
  }

  // Pre-Jump Strategic Blue Nitro Bottle Placement (150m–220m before launch ramp along outer/apex racing lines)
  const preJumpNitroSlots = [
    {
      s: ((gapStartS - 212.0 * WORLD_UNITS_PER_METER) % totalLength + totalLength) % totalLength,
      latOffset: -catwalkSide * 0.0115,
    },
    {
      s: ((gapStartS - 182.0 * WORLD_UNITS_PER_METER) % totalLength + totalLength) % totalLength,
      latOffset: catwalkSide * 0.0085,
    },
    {
      s: ((gapStartS - 154.0 * WORLD_UNITS_PER_METER) % totalLength + totalLength) % totalLength,
      latOffset: mainRampCenterLat * 0.65,
    },
  ];

  const config = {
    trackId: String(trackId),
    mapId: String(mapId || ''),
    theme: spec.theme,
    title: spec.title,
    gapLengthM: spec.gapLengthM,
    gapLengthWu: gapLenWu,
    chasmDepthWu: spec.chasmDepthM * WORLD_UNITS_PER_METER,
    launchIdx: bestLaunchIdx,
    gapHalfSamples,
    rampStartS,
    launchS: gapStartS,
    gapStartS,
    gapMidS,
    gapEndS,
    catchRampStartS,
    catchRampEndS,
    catchRampStartOffsetM,
    catchRampLenM,
    catwalkSide,
    catwalkLatOffset,
    catwalkHalfW,
    mainRampCenterLat,
    mainRampHalfW,
    mainRampMinLat,
    mainRampMaxLat,
    halfWidth: halfW,
    preJumpNitroSlots,
  };

  splineData.splitGapConfig = config;
  return config;
}

/**
 * Generates an animated scrolling neon-blue & hazard chevron CanvasTexture for the Split-Road Launch Ramp deck.
 */
function createLaunchDeckTexture(accentHex = '#00f0ff', warnHex = '#fbbf24') {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // High-grip metallic charcoal deck
  ctx.fillStyle = '#0c1524';
  ctx.fillRect(0, 0, size, size);

  // Subtle metallic tread grooves
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let y = 0; y < size; y += 16) {
    ctx.fillRect(0, y, size, 4);
  }

  // Bold hazard striped edge curbs
  const stripeH = 32;
  for (let y = 0; y < size; y += stripeH * 2) {
    ctx.fillStyle = warnHex;
    ctx.fillRect(0, y, 28, stripeH);
    ctx.fillRect(size - 28, y, 28, stripeH);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, y + stripeH, 28, stripeH);
    ctx.fillRect(size - 28, y + stripeH, 28, stripeH);
  }

  // Crisp glowing blue nitro-launch lane guide rails
  ctx.fillStyle = accentHex;
  ctx.fillRect(34, 0, 10, size);
  ctx.fillRect(size - 44, 0, 10, size);

  // 3 bold forward-pointing electric-blue launch chevrons
  const chevCount = 3;
  const stepY = size / chevCount;
  const padX = 76;
  const midX = size * 0.5;
  for (let i = 0; i < chevCount; i++) {
    const baseY = i * stepY + stepY * 0.72;
    const apexY = baseY - 82;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(padX, baseY);
    ctx.lineTo(midX, apexY);
    ctx.lineTo(size - padX, baseY);
    ctx.lineTo(size - padX, baseY + 34);
    ctx.lineTo(midX, apexY + 34);
    ctx.lineTo(padX, baseY + 34);
    ctx.closePath();
    ctx.shadowColor = accentHex;
    ctx.shadowBlur = 22;
    const grad = ctx.createLinearGradient(0, apexY, 0, baseY + 34);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.45, accentHex);
    grad.addColorStop(1.0, '#0284c7');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1.85);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a rough corrugated steel-and-hazard-stripe texture for the Emergency Catch-Ramp.
 */
function createCatchRampTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, size, size);

  // Heavy transverse corrugated steel ribs
  for (let y = 0; y < size; y += 12) {
    ctx.fillStyle = y % 24 === 0 ? '#475569' : '#1e293b';
    ctx.fillRect(0, y, size, 6);
  }

  // Yellow-black hazard borders
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, y, 24, 16);
    ctx.fillRect(size - 24, y, 24, 16);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, y + 16, 24, 16);
    ctx.fillRect(size - 24, y + 16, 24, 16);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3.0);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a spline-swept monolithic ribbon mesh in WORLD space along arc-length `[sStart .. sEnd]`
 * across lateral range `[latMin .. latMax]` with top surface height `topYFn(u)` and solid bottom hull `botYFn(u)`.
 * Strictly verified CCW outward winding (`det === +1.0`).
 */
function buildSplineSweptDeckAndHull(samples, totalLength, {
  sStart,
  sEnd,
  latMin,
  latMax,
  stepsU = 18,
  topYFn,
  botYFn,
  uvRepeatV = 1.0,
}) {
  const wrapDelta = ((sEnd - sStart) % totalLength + totalLength) % totalLength;
  const topPos = [];
  const topUvs = [];
  const topIdx = [];

  const hullPos = [];
  const hullIdx = [];

  const pushTop = (v, u, vv) => {
    const idx = topPos.length / 3;
    topPos.push(v.x, v.y, v.z);
    topUvs.push(u, vv);
    return idx;
  };
  const pushHull = (v) => {
    const idx = hullPos.length / 3;
    hullPos.push(v.x, v.y, v.z);
    return idx;
  };

  const frames = [];
  for (let i = 0; i <= stepsU; i++) {
    const u = i / stepsU;
    const s = (sStart + wrapDelta * u) % totalLength;
    const f = sampleSplineLinear(samples, totalLength, s);
    const yTop = topYFn(u);
    const yBot = botYFn(u);

    const pLTop = f.pos.clone().addScaledVector(f.right, latMin).addScaledVector(f.normal, yTop);
    const pRTop = f.pos.clone().addScaledVector(f.right, latMax).addScaledVector(f.normal, yTop);
    const pLBot = f.pos.clone().addScaledVector(f.right, latMin).addScaledVector(f.normal, yBot);
    const pRBot = f.pos.clone().addScaledVector(f.right, latMax).addScaledVector(f.normal, yBot);
    frames.push({ u, pLTop, pRTop, pLBot, pRBot });
  }

  // Top surface (verified CCW: right x tangent = +normal)
  const topRows = [];
  for (let i = 0; i <= stepsU; i++) {
    const fr = frames[i];
    const iL = pushTop(fr.pLTop, 0.0, fr.u * uvRepeatV);
    const iR = pushTop(fr.pRTop, 1.0, fr.u * uvRepeatV);
    topRows.push([iL, iR]);
  }
  for (let i = 0; i < stepsU; i++) {
    const a = topRows[i][0];
    const b = topRows[i][1];
    const c = topRows[i + 1][0];
    const d = topRows[i + 1][1];
    topIdx.push(a, b, c, b, d, c);
  }

  // Left wall (-right outward normal), Right wall (+right outward normal), Bottom underside (-normal)
  for (let i = 0; i < stepsU; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];

    // Left outer wall (latMin, outward = -right)
    const l0t = pushHull(f0.pLTop);
    const l0b = pushHull(f0.pLBot);
    const l1t = pushHull(f1.pLTop);
    const l1b = pushHull(f1.pLBot);
    hullIdx.push(l0t, l1t, l0b, l1t, l1b, l0b);

    // Right outer wall (latMax, outward = +right)
    const r0t = pushHull(f0.pRTop);
    const r0b = pushHull(f0.pRBot);
    const r1t = pushHull(f1.pRTop);
    const r1b = pushHull(f1.pRBot);
    hullIdx.push(r0t, r0b, r1t, r0b, r1b, r1t);

    // Underside (outward = -normal)
    const u0l = pushHull(f0.pLBot);
    const u0r = pushHull(f0.pRBot);
    const u1l = pushHull(f1.pLBot);
    const u1r = pushHull(f1.pRBot);
    hullIdx.push(u0l, u1l, u0r, u1l, u1r, u0r);
  }

  // Front & Rear bulkheads
  {
    const fEnd = frames[stepsU];
    const a = pushHull(fEnd.pLTop);
    const b = pushHull(fEnd.pRTop);
    const c = pushHull(fEnd.pLBot);
    const d = pushHull(fEnd.pRBot);
    hullIdx.push(a, c, b, b, c, d);

    const fStart = frames[0];
    const e = pushHull(fStart.pLTop);
    const g = pushHull(fStart.pRTop);
    const h = pushHull(fStart.pLBot);
    const j = pushHull(fStart.pRBot);
    hullIdx.push(e, g, h, g, j, h);
  }

  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUvs, 2));
  topGeo.setIndex(topIdx);
  topGeo.computeVertexNormals();

  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPos, 3));
  hullGeo.setIndex(hullIdx);
  hullGeo.computeVertexNormals();

  return { topGeo, hullGeo };
}

/**
 * Helper to place a local Box/Cylinder geometry into world space using a strictly right-handed spline frame matrix.
 */
function placeGeoInFrame(geo, basisMat, localX, localY, localZ, rotX = 0, rotY = 0, rotZ = 0) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ'));
  m.compose(new THREE.Vector3(localX, localY, localZ), q, new THREE.Vector3(1, 1, 1));
  const worldMat = new THREE.Matrix4().multiplyMatrices(basisMat, m);
  geo.applyMatrix4(worldMat);
  return geo;
}

/**
 * Builds the complete Signature Split-Road Jump Set-Piece for the active track (Step 2A: First 6 Tracks Only).
 * Returns `{ group, config, update, setTimeOfDay, dispose }` or `null` if the track has no split gap.
 */
export function buildSplitRoadSetPiece(splineData, parentGroup, { trackId = '', timeOfDay = 'day' } = {}) {
  const cfg = splineData?.splitGapConfig;
  if (!cfg || !splineData?.samples?.length) return null;

  const samples = splineData.samples;
  const totalLength = splineData.total_length_m || 3.8;
  const rootGroup = new THREE.Group();
  rootGroup.name = `SplitRoadSetPiece_${cfg.theme}_${trackId}`;

  const disposableGeos = [];
  const disposableMats = [];
  const disposableTexs = [];
  const trackG = (g) => {
    if (g) disposableGeos.push(g);
    return g;
  };
  const trackM = (m) => {
    if (m) disposableMats.push(m);
    return m;
  };
  const trackT = (t) => {
    if (t) disposableTexs.push(t);
    return t;
  };

  const launchFrame = sampleSplineLinear(samples, totalLength, cfg.gapStartS);
  const midFrame = sampleSplineLinear(samples, totalLength, cfg.gapMidS);
  const landFrame = sampleSplineLinear(samples, totalLength, cfg.gapEndS);
  const approachFrame = sampleSplineLinear(samples, totalLength, cfg.rampStartS);

  const launchMat = buildRightHandedBasisMatrix(launchFrame.pos, launchFrame.normal, launchFrame.tangent);
  const midMat = buildRightHandedBasisMatrix(midFrame.pos, midFrame.normal, midFrame.tangent);
  const landMat = buildRightHandedBasisMatrix(landFrame.pos, landFrame.normal, landFrame.tangent);
  const approachMat = buildRightHandedBasisMatrix(approachFrame.pos, approachFrame.normal, approachFrame.tangent);

  const halfW = cfg.halfWidth || 0.03727;
  const gapLen = cfg.gapLengthWu;
  const depth = cfg.chasmDepthWu;

  // Theme accent colors
  const themeAccentMap = {
    broken_viaduct: { accent: '#38bdf8', warn: '#f59e0b', hullHex: 0x5c5852, darkHex: 0x2b2d30, glowHex: 0x0ea5e9 },
    cyber_skydeck: { accent: '#00f0ff', warn: '#ec4899', hullHex: 0x162238, darkHex: 0x0b1120, glowHex: 0x00f0ff },
    steel_drawbridge: { accent: '#38bdf8', warn: '#facc15', hullHex: 0x991b1b, darkHex: 0x334155, glowHex: 0x38bdf8 },
    redrock_gorge: { accent: '#38bdf8', warn: '#f97316', hullHex: 0x8a3d24, darkHex: 0x542616, glowHex: 0x0ea5e9 },
    cyber_bridge_break: { accent: '#00f0ff', warn: '#f43f5e', hullHex: 0x1e293b, darkHex: 0x0f172a, glowHex: 0x38bdf8 },
    mountain_cliff_drop: { accent: '#38bdf8', warn: '#fbbf24', hullHex: 0x4b5563, darkHex: 0x29323d, glowHex: 0x38bdf8 },
    blue_ice_crevasse: { accent: '#38bdf8', warn: '#7dd3fc', hullHex: 0x0c4a6e, darkHex: 0x082f49, glowHex: 0x38bdf8 },
  };
  const pal = themeAccentMap[cfg.theme] || themeAccentMap.broken_viaduct;

  // =========================================================================
  // 1. SHARED FUNCTIONAL LAUNCH RAMP + LOWER CATCH-RAMP + SIDE-CATWALK
  // =========================================================================

  // 1A. Main Launch Ramp (exact 1:1 surface match with evalSplitGapLaunchRampHeight)
  const launchDeckTex = trackT(createLaunchDeckTexture(pal.accent, pal.warn));
  const launchDeckMat = trackM(
    new THREE.MeshStandardMaterial({
      map: launchDeckTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: launchDeckTex,
      emissiveIntensity: timeOfDay === 'night' ? 1.45 : 1.12,
      roughness: 0.30,
      metalness: 0.45,
    })
  );
  const hullMat = trackM(
    new THREE.MeshStandardMaterial({
      color: pal.hullHex,
      roughness: 0.68,
      metalness: cfg.theme.includes('steel') || cfg.theme.includes('cyber') ? 0.58 : 0.16,
    })
  );
  const darkSteelMat = trackM(
    new THREE.MeshStandardMaterial({
      color: pal.darkHex,
      roughness: 0.52,
      metalness: 0.68,
    })
  );
  const neonBeaconMat = trackM(
    new THREE.MeshBasicMaterial({
      color: pal.glowHex,
      toneMapped: false,
    })
  );
  const warnBeaconMat = trackM(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(pal.warn),
      toneMapped: false,
    })
  );

  const launchMeshData = buildSplineSweptDeckAndHull(samples, totalLength, {
    sStart: cfg.rampStartS,
    sEnd: cfg.gapStartS,
    latMin: cfg.mainRampMinLat,
    latMax: cfg.mainRampMaxLat,
    stepsU: 16,
    topYFn: (u) => evalSplitGapLaunchRampHeight(u) + 0.00008,
    botYFn: () => -0.0055,
    uvRepeatV: 1.5,
  });
  trackG(launchMeshData.topGeo);
  trackG(launchMeshData.hullGeo);
  const launchTopMesh = new THREE.Mesh(launchMeshData.topGeo, launchDeckMat);
  const launchHullMesh = new THREE.Mesh(launchMeshData.hullGeo, hullMat);
  launchTopMesh.receiveShadow = true;
  rootGroup.add(launchTopMesh, launchHullMesh);

  // 1B. Lower Rough Emergency Catch-Ramp (exact 1:1 surface match with evalSplitGapCatchRampHeight)
  const catchTex = trackT(createCatchRampTexture());
  const catchDeckMat = trackM(
    new THREE.MeshStandardMaterial({
      map: catchTex,
      roughness: 0.84,
      metalness: 0.25,
    })
  );
  const catchMeshData = buildSplineSweptDeckAndHull(samples, totalLength, {
    sStart: cfg.catchRampStartS,
    sEnd: cfg.catchRampEndS,
    latMin: cfg.mainRampMinLat,
    latMax: cfg.mainRampMaxLat,
    stepsU: 12,
    topYFn: (t) => evalSplitGapCatchRampHeight(t),
    botYFn: (t) => evalSplitGapCatchRampHeight(t) - 0.0042,
    uvRepeatV: 2.0,
  });
  trackG(catchMeshData.topGeo);
  trackG(catchMeshData.hullGeo);
  const catchTopMesh = new THREE.Mesh(catchMeshData.topGeo, catchDeckMat);
  const catchHullMesh = new THREE.Mesh(catchMeshData.hullGeo, darkSteelMat);
  catchTopMesh.receiveShadow = true;
  rootGroup.add(catchTopMesh, catchHullMesh);

  // 1C. Reinforced Narrow Side-Catwalk along outer edge (allows AI rivals & safe slow bypass)
  const catwalkMinLat = cfg.catwalkLatOffset - cfg.catwalkHalfW;
  const catwalkMaxLat = cfg.catwalkLatOffset + cfg.catwalkHalfW;
  const catwalkStartS = ((cfg.gapStartS - 2.2 * WORLD_UNITS_PER_METER) % totalLength + totalLength) % totalLength;
  const catwalkEndS = (cfg.gapEndS + 2.2 * WORLD_UNITS_PER_METER) % totalLength;

  const catwalkData = buildSplineSweptDeckAndHull(samples, totalLength, {
    sStart: catwalkStartS,
    sEnd: catwalkEndS,
    latMin: catwalkMinLat,
    latMax: catwalkMaxLat,
    stepsU: 14,
    topYFn: () => 0.00018,
    botYFn: () => -0.0026,
    uvRepeatV: 4.0,
  });
  trackG(catwalkData.topGeo);
  trackG(catwalkData.hullGeo);
  const catwalkTop = new THREE.Mesh(catwalkData.topGeo, catchDeckMat);
  const catwalkHull = new THREE.Mesh(catwalkData.hullGeo, darkSteelMat);
  rootGroup.add(catwalkTop, catwalkHull);

  // =========================================================================
  // 2. MERGED STRUCTURAL ABUTMENTS, CATWALK RAILINGS & APPROACH BEACON PYLONS
  // =========================================================================
  const structuralSteelParts = [];
  const structuralConcreteParts = [];
  const beaconGlowParts = [];
  const warnGlowParts = [];

  // Heavy concrete/steel bridge abutments capping both broken ends of the 22.0m highway
  const abutW = halfW * 2.18;
  const abutH = depth * 0.92;
  const abutThick = 0.011;
  structuralConcreteParts.push(
    placeGeoInFrame(new THREE.BoxGeometry(abutW, abutH, abutThick), launchMat, 0, -abutH * 0.5 - 0.0006, -abutThick * 0.45),
    placeGeoInFrame(new THREE.BoxGeometry(abutW, abutH, abutThick), landMat, 0, -abutH * 0.5 - 0.0006, abutThick * 0.45)
  );

  // Side-Catwalk outer safety rail + vertical support struts
  // Note: in our right-handed basis, local +X = left = -right, so localX = -latOffset!
  const catwalkOuterLocalX = -(cfg.catwalkLatOffset + cfg.catwalkSide * (cfg.catwalkHalfW + 0.0004));
  const catwalkInnerLocalX = -(cfg.catwalkLatOffset - cfg.catwalkSide * (cfg.catwalkHalfW + 0.0004));
  structuralSteelParts.push(
    placeGeoInFrame(new THREE.BoxGeometry(0.00075, 0.0024, gapLen + 0.016), midMat, catwalkOuterLocalX, 0.0012, 0),
    placeGeoInFrame(new THREE.BoxGeometry(0.00055, 0.0011, gapLen + 0.016), midMat, catwalkInnerLocalX, 0.00055, 0)
  );
  // Support piers under the Side-Catwalk and Catch-Ramp
  for (const frac of [0.22, 0.50, 0.78]) {
    const zOff = (frac - 0.5) * gapLen;
    structuralSteelParts.push(
      placeGeoInFrame(new THREE.CylinderGeometry(0.0012, 0.0016, depth * 0.9, 8), midMat, -cfg.catwalkLatOffset, -depth * 0.46, zOff)
    );
  }
  // Support diagonal braces under the Emergency Catch-Ramp
  for (const latSide of [-0.65, 0.0, 0.65]) {
    const lx = -(cfg.mainRampCenterLat + latSide * cfg.mainRampHalfW);
    structuralSteelParts.push(
      placeGeoInFrame(new THREE.BoxGeometry(0.0016, depth * 0.72, 0.0026), landMat, lx, -depth * 0.39, -0.022)
    );
  }

  // Tall high-visibility approach warning pylons outside the 22.0m asphalt edges (|lat| = halfW + 0.0045)
  // so players clearly spot the Split-Road Jump from 250m+ down the straight!
  const pylonLat = halfW + 0.0048;
  for (const side of [-1, 1]) {
    const lx = -side * pylonLat;
    // Approach gate pylons (at ramp entry)
    structuralSteelParts.push(
      placeGeoInFrame(new THREE.BoxGeometry(0.0022, 0.024, 0.0028), approachMat, lx, 0.011, 0),
      placeGeoInFrame(new THREE.BoxGeometry(0.0026, 0.028, 0.0032), launchMat, lx, 0.013, -0.003),
      placeGeoInFrame(new THREE.BoxGeometry(0.0024, 0.024, 0.0028), landMat, lx, 0.011, 0.003)
    );
    // Glowing blue NITRO JUMP vertical strips on approach & launch pylons
    beaconGlowParts.push(
      placeGeoInFrame(new THREE.BoxGeometry(0.0010, 0.019, 0.0034), approachMat, lx, 0.012, 0),
      placeGeoInFrame(new THREE.BoxGeometry(0.0012, 0.022, 0.0038), launchMat, lx, 0.014, -0.003),
      placeGeoInFrame(new THREE.BoxGeometry(0.0012, 0.018, 0.0034), landMat, lx, 0.012, 0.003)
    );
    // Flashing top hazard beacon domes
    warnGlowParts.push(
      placeGeoInFrame(new THREE.SphereGeometry(0.0018, 10, 8), launchMat, lx, 0.0275, -0.003),
      placeGeoInFrame(new THREE.SphereGeometry(0.0016, 10, 8), landMat, lx, 0.024, 0.003)
    );
  }
  // Launch-lip glowing cyan crest bar across the main ramp lip
  beaconGlowParts.push(
    placeGeoInFrame(
      new THREE.BoxGeometry(cfg.mainRampHalfW * 2.0, 0.0009, 0.0016),
      launchMat,
      -cfg.mainRampCenterLat,
      SPLIT_RAMP_PEAK_H_WU + 0.0003,
      -0.0008
    )
  );

  // =========================================================================
  // 3. BESPOKE THEME-SPECIFIC ARCHITECTURAL SET-PIECES & UNDER-GAP HAZARDS
  // =========================================================================
  const animatedObjects = [];
  let underWaterMesh = null;

  const addUnderWaterPlane = (colorHex, emissiveHex, yDepth, widthFactor = 3.8, lenFactor = 1.65) => {
    const wGeo = trackG(new THREE.PlaneGeometry(halfW * 2.0 * widthFactor, gapLen * lenFactor, 1, 1));
    wGeo.rotateX(-Math.PI * 0.5);
    placeGeoInFrame(wGeo, midMat, 0, -yDepth, 0);
    const wMat = trackM(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: emissiveHex,
        emissiveIntensity: timeOfDay === 'night' ? 0.55 : 0.28,
        roughness: 0.16,
        metalness: 0.42,
      })
    );
    const mesh = new THREE.Mesh(wGeo, wMat);
    rootGroup.add(mesh);
    return mesh;
  };

  if (cfg.theme === 'broken_viaduct') {
    // BROKEN VIADUCT GAP: Shattered concrete deck slabs, protruding bent steel rebar, fractured piers & ravine rubble
    for (let r = -5; r <= 5; r++) {
      const rx = -(cfg.mainRampCenterLat + (r / 5.5) * cfg.mainRampHalfW * 0.92);
      const rebarLen = 0.0085 + ((Math.abs(r * 7) % 5) * 0.0022);
      const bendPitch = 0.25 + ((Math.abs(r * 3) % 4) * 0.12);
      structuralSteelParts.push(
        placeGeoInFrame(
          new THREE.CylinderGeometry(0.00032, 0.00036, rebarLen, 6),
          launchMat,
          rx,
          SPLIT_RAMP_PEAK_H_WU - 0.0014,
          rebarLen * 0.42,
          Math.PI * 0.5 + bendPitch,
          0,
          (r % 2 === 0 ? 1 : -1) * 0.14
        ),
        placeGeoInFrame(
          new THREE.CylinderGeometry(0.00032, 0.00036, rebarLen * 0.85, 6),
          landMat,
          rx,
          -0.0012,
          -rebarLen * 0.36,
          Math.PI * 0.5 - bendPitch * 0.6,
          0,
          0
        )
      );
    }
    // Fractured twin concrete piers standing in the chasm below + fallen angled road slab chunks
    for (const sSide of [-0.62, 0.62]) {
      const px = -sSide * halfW;
      structuralConcreteParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(0.0075, depth * 0.68, 0.0095), midMat, px, -depth * 0.68, -gapLen * 0.22, 0.04, 0, sSide * 0.06),
        placeGeoInFrame(new THREE.BoxGeometry(0.0075, depth * 0.58, 0.0095), midMat, px, -depth * 0.72, gapLen * 0.22, -0.05, 0, -sSide * 0.05)
      );
    }
    // Collapsed viaduct slab resting diagonally at bottom of ravine
    structuralConcreteParts.push(
      placeGeoInFrame(new THREE.BoxGeometry(halfW * 1.45, 0.0055, gapLen * 0.48), midMat, 0.004, -depth * 0.76, -0.006, 0.24, 0.12, -0.18),
      placeGeoInFrame(new THREE.BoxGeometry(halfW * 1.20, 0.0048, gapLen * 0.36), midMat, -0.008, -depth * 0.82, 0.018, -0.28, -0.16, 0.14)
    );
    underWaterMesh = addUnderWaterPlane(0x164e63, 0x083344, depth * 0.88, 3.6, 1.5);
  } else if (cfg.theme === 'steel_drawbridge') {
    // OPEN STEEL DRAWBRIDGE LEAP: Twin giant crimson hydraulic steel bascule towers + raised trusses + ocean ships below!
    const towerLat = halfW + 0.0085;
    const towerH = 0.064;
    for (const side of [-1, 1]) {
      const tx = -side * towerLat;
      // Launch & Landing bascule lift towers (strictly outside 22.0m road!)
      structuralConcreteParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(0.010, towerH, 0.014), launchMat, tx, towerH * 0.34 - depth * 0.25, -0.008),
        placeGeoInFrame(new THREE.BoxGeometry(0.010, towerH * 0.92, 0.014), landMat, tx, towerH * 0.30 - depth * 0.25, 0.008)
      );
      // Giant diagonal steel bascule counterweight arms & raised open truss chords flanking the leap
      structuralSteelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(0.0024, 0.0042, 0.048), launchMat, tx * 0.92, 0.014, 0.014, -0.34, 0, 0),
        placeGeoInFrame(new THREE.BoxGeometry(0.0024, 0.0042, 0.042), landMat, tx * 0.92, 0.012, -0.012, 0.30, 0, 0),
        // Hydraulic pivot drums
        placeGeoInFrame(new THREE.CylinderGeometry(0.0046, 0.0046, 0.0048, 12), launchMat, tx, 0.006, -0.006, 0, 0, Math.PI * 0.5),
        placeGeoInFrame(new THREE.CylinderGeometry(0.0046, 0.0046, 0.0048, 12), landMat, tx, 0.006, 0.006, 0, 0, Math.PI * 0.5)
      );
      warnGlowParts.push(
        placeGeoInFrame(new THREE.SphereGeometry(0.0024, 10, 8), launchMat, tx, towerH * 0.84 - depth * 0.25, -0.008),
        placeGeoInFrame(new THREE.SphereGeometry(0.0024, 10, 8), landMat, tx, towerH * 0.76 - depth * 0.25, 0.008)
      );
    }
    // Overhead steel gantry cross-beam strictly > 11.5m above the road (0.040+ WU clearance!)
    structuralSteelParts.push(
      placeGeoInFrame(new THREE.BoxGeometry(towerLat * 2.04, 0.0038, 0.0048), launchMat, 0, 0.044, -0.008),
      placeGeoInFrame(new THREE.BoxGeometry(towerLat * 2.04, 0.0038, 0.0048), landMat, 0, 0.040, 0.008)
    );

    // Shimmering deep ocean water channel below
    underWaterMesh = addUnderWaterPlane(0x0369a1, 0x0284c7, depth * 0.80, 5.2, 1.85);

    // Animated Ocean Cargo Ship & White Yacht gliding perpendicularly under the open drawbridge!
    const shipMat = trackM(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.45 }));
    const containerMat = trackM(new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5, metalness: 0.2 }));
    const yachtMat = trackM(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.2 }));

    const cargoGroup = new THREE.Group();
    const hullG = trackG(new THREE.BoxGeometry(0.042, 0.0075, 0.013));
    const bridgeG = trackG(new THREE.BoxGeometry(0.008, 0.010, 0.011));
    const stackG = trackG(new THREE.BoxGeometry(0.024, 0.0055, 0.010));
    const hullM = new THREE.Mesh(hullG, shipMat);
    const bridgeM = new THREE.Mesh(bridgeG, yachtMat);
    bridgeM.position.set(-0.014, 0.0085, 0);
    const stackM = new THREE.Mesh(stackG, containerMat);
    stackM.position.set(0.005, 0.0062, 0);
    cargoGroup.add(hullM, bridgeM, stackM);

    const shipPivot = new THREE.Group();
    shipPivot.applyMatrix4(midMat);
    cargoGroup.position.set(0, -depth * 0.77, 0);
    shipPivot.add(cargoGroup);
    rootGroup.add(shipPivot);
    animatedObjects.push({
      type: 'ship',
      obj: cargoGroup,
      baseY: -depth * 0.77,
      baseZ: 0.004,
      spanX: halfW * 3.8,
      speed: 0.014,
      phase: 0.2,
    });
  } else if (cfg.theme === 'cyber_skydeck' || cfg.theme === 'cyber_bridge_break') {
    // CYBER SKY-DECK BUILDING GAP / MIDNIGHT OVERPASS BREAK:
    // Twin futuristic skyscraper towers / glowing neon portal frames + animated multi-lane neon traffic far below!
    const isSkydeck = cfg.theme === 'cyber_skydeck';
    const bldgMat = trackM(
      new THREE.MeshStandardMaterial({
        color: isSkydeck ? 0x0f172a : 0x111827,
        emissive: isSkydeck ? 0x082f49 : 0x1e1b4b,
        emissiveIntensity: 0.55,
        roughness: 0.22,
        metalness: 0.78,
      })
    );
    const bldgParts = [];
    const sideLat = halfW + 0.014;

    if (isSkydeck) {
      // Twin massive skyscraper rooftops flanking launch & landing decks + deep under-deck tower shafts
      for (const side of [-1, 1]) {
        const bx = -side * (sideLat + 0.012);
        bldgParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.028, depth * 1.9, 0.052), launchMat, bx, 0.012 - depth * 0.25, -0.022),
          placeGeoInFrame(new THREE.BoxGeometry(0.028, depth * 2.1, 0.052), landMat, bx, 0.018 - depth * 0.25, 0.024)
        );
        // Vertical glowing cyan & magenta neon skyscraper accent strips
        beaconGlowParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0014, depth * 1.5, 0.0016), launchMat, -side * (halfW + 0.011), 0.008 - depth * 0.2, -0.001),
          placeGeoInFrame(new THREE.BoxGeometry(0.0014, depth * 1.6, 0.0016), landMat, -side * (halfW + 0.011), 0.012 - depth * 0.2, 0.001)
        );
      }
      // Rooftop glass deck aprons under launch & landing
      bldgParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(halfW * 2.4, depth * 1.1, 0.036), launchMat, 0, -depth * 0.56, -0.018),
        placeGeoInFrame(new THREE.BoxGeometry(halfW * 2.4, depth * 1.1, 0.036), landMat, 0, -depth * 0.56, 0.018)
      );
    } else {
      // Midnight Cyber Overpass Break: exposed glowing steel I-beams + outer cyber portal ribs + dark harbor canal below
      for (let b = -3; b <= 3; b++) {
        const bx = -(cfg.mainRampCenterLat + (b / 3.5) * cfg.mainRampHalfW * 0.85);
        structuralSteelParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0016, 0.0022, 0.018), launchMat, bx, -0.0018, 0.006, 0.14, 0, 0),
          placeGeoInFrame(new THREE.BoxGeometry(0.0016, 0.0022, 0.016), landMat, bx, -0.0022, -0.005, -0.10, 0, 0)
        );
      }
      // Twin futuristic glowing overhead clearance arches (strictly >= 12m above asphalt)
      structuralSteelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry((halfW + 0.007) * 2.0, 0.0028, 0.0032), launchMat, 0, 0.042, -0.003),
        placeGeoInFrame(new THREE.BoxGeometry((halfW + 0.007) * 2.0, 0.0028, 0.0032), landMat, 0, 0.042, 0.003)
      );
      warnGlowParts.push(
        placeGeoInFrame(new THREE.BoxGeometry((halfW + 0.005) * 1.9, 0.0012, 0.0038), launchMat, 0, 0.0405, -0.003),
        placeGeoInFrame(new THREE.BoxGeometry((halfW + 0.005) * 1.9, 0.0012, 0.0038), landMat, 0, 0.0405, 0.003)
      );
      underWaterMesh = addUnderWaterPlane(0x082f49, 0x0c4a6e, depth * 0.84, 4.4, 1.7);
    }

    if (bldgParts.length > 0) {
      const mergedBldg = trackG(mergeCleanParts(bldgParts));
      if (mergedBldg) rootGroup.add(new THREE.Mesh(mergedBldg, bldgMat));
    }

    // Animated Neon Lower-Deck Highway Traffic Light-Streams cruising far below the chasm!
    const trafficCount = 14;
    const streakGeo = trackG(new THREE.BoxGeometry(0.015, 0.0014, 0.0022));
    const trafficMat = trackM(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const trafficInst = new THREE.InstancedMesh(streakGeo, trafficMat, trafficCount);
    const trafficPivot = new THREE.Group();
    trafficPivot.applyMatrix4(midMat);
    trafficPivot.add(trafficInst);
    rootGroup.add(trafficPivot);

    const trafficMeta = [];
    const cCyan = new THREE.Color(0x00f0ff);
    const cPink = new THREE.Color(0xf43f5e);
    const cAmber = new THREE.Color(0xfbbf24);
    for (let i = 0; i < trafficCount; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const laneZ = ((i % 5) - 2) * (gapLen * 0.14);
      const yOff = -depth * (isSkydeck ? 0.72 + (i % 3) * 0.08 : 0.76);
      const col = dir > 0 ? cCyan : i % 3 === 0 ? cAmber : cPink;
      trafficInst.setColorAt(i, col);
      trafficMeta.push({
        dir,
        laneZ,
        yOff,
        phase: (i / trafficCount) * 2.0 - 1.0,
        speed: 0.075 + (i % 4) * 0.022,
      });
    }
    if (trafficInst.instanceColor) trafficInst.instanceColor.needsUpdate = true;
    animatedObjects.push({
      type: 'neon_traffic',
      inst: trafficInst,
      meta: trafficMeta,
      spanX: halfW * 4.6,
    });
  } else if (cfg.theme === 'redrock_gorge' || cfg.theme === 'mountain_cliff_drop' || cfg.theme === 'blue_ice_crevasse') {
    // SCULPTED CANYON GORGE / ALPINE CLIFF-DROP / BLUE ICE CREVASSE
    const isGorge = cfg.theme === 'redrock_gorge';
    const isIce = cfg.theme === 'blue_ice_crevasse';
    const rockMat = trackM(
      new THREE.MeshStandardMaterial({
        color: isGorge ? 0x9a3412 : isIce ? 0x0284c7 : 0x475569,
        emissive: isIce ? 0x0369a1 : 0x000000,
        emissiveIntensity: isIce ? 0.35 : 0.0,
        roughness: isIce ? 0.24 : 0.88,
        metalness: isIce ? 0.22 : 0.06,
      })
    );
    const rockParts = [];
    // Sculpted layered cliff walls flanking both sides of the chasm & plunging beneath launch/landing edges
    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 3; tier++) {
        const lx = -side * (halfW + 0.016 + tier * 0.018);
        const rockH = depth * (0.95 + tier * 0.32);
        const rockW = 0.024 + tier * 0.012;
        rockParts.push(
          placeGeoInFrame(
            new THREE.BoxGeometry(rockW, rockH, gapLen * (1.15 - tier * 0.14)),
            midMat,
            lx,
            -depth * 0.34 + tier * 0.008,
            (tier - 1) * 0.008,
            0,
            side * (0.06 + tier * 0.04),
            side * (0.08 - tier * 0.02)
          )
        );
      }
    }
    // Cliff escarpment shoulders directly under launch & landing lips
    rockParts.push(
      placeGeoInFrame(new THREE.BoxGeometry(halfW * 2.5, depth * 0.86, 0.022), launchMat, 0, -depth * 0.48, -0.012, 0.12, 0, 0),
      placeGeoInFrame(new THREE.BoxGeometry(halfW * 2.5, depth * 0.86, 0.022), landMat, 0, -depth * 0.48, 0.012, -0.12, 0, 0)
    );
    const mergedRocks = trackG(mergeCleanParts(rockParts));
    if (mergedRocks) rootGroup.add(new THREE.Mesh(mergedRocks, rockMat));

    // Rushing gorge river / alpine ravine water / glowing ice crevasse floor below
    underWaterMesh = addUnderWaterPlane(
      isGorge ? 0x0e7490 : isIce ? 0x38bdf8 : 0x0f766e,
      isIce ? 0x0ea5e9 : 0x083344,
      depth * 0.80,
      4.4,
      1.75
    );

    // Mountain Cliff-Drop: Cascading glowing white waterfall ribbons pouring down the rocky chasm side!
    if (cfg.theme === 'mountain_cliff_drop') {
      const wfMat = trackM(
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const wfSide = -cfg.catwalkSide;
      const wfGeo = trackG(new THREE.PlaneGeometry(0.016, depth * 0.88));
      placeGeoInFrame(wfGeo, midMat, -wfSide * (halfW + 0.012), -depth * 0.38, -0.005, 0, wfSide * Math.PI * 0.5, 0);
      const wfMesh = new THREE.Mesh(wfGeo, wfMat);
      rootGroup.add(wfMesh);
      animatedObjects.push({ type: 'waterfall', mat: wfMat });
    }
  }

  // Merge static architectural sub-parts into minimal draw calls
  if (structuralConcreteParts.length > 0) {
    const mergedConc = trackG(mergeCleanParts(structuralConcreteParts));
    if (mergedConc) {
      const m = new THREE.Mesh(mergedConc, hullMat);
      m.receiveShadow = true;
      rootGroup.add(m);
    }
  }
  if (structuralSteelParts.length > 0) {
    const mergedSteel = trackG(mergeCleanParts(structuralSteelParts));
    if (mergedSteel) {
      const m = new THREE.Mesh(mergedSteel, darkSteelMat);
      m.receiveShadow = true;
      rootGroup.add(m);
    }
  }
  if (beaconGlowParts.length > 0) {
    const mergedBeacon = trackG(mergeCleanParts(beaconGlowParts));
    if (mergedBeacon) {
      rootGroup.add(new THREE.Mesh(mergedBeacon, neonBeaconMat));
    }
  }
  if (warnGlowParts.length > 0) {
    const mergedWarn = trackG(mergeCleanParts(warnGlowParts));
    if (mergedWarn) {
      rootGroup.add(new THREE.Mesh(mergedWarn, warnBeaconMat));
    }
  }

  if (parentGroup) {
    parentGroup.add(rootGroup);
  }

  // Zero-allocation per-frame animation & strict 280m-ahead / 80m-behind proximity culling
  const _dummy = new THREE.Object3D();
  const _baseWarnCol = new THREE.Color(pal.warn);
  const _brightWhite = new THREE.Color(0xffffff);

  function update(elapsedSec, dt, playerState) {
    // 1. Distance-based proximity culling (280m ahead / 80m behind player)
    const playerS = playerState && typeof playerState.s === 'number' ? playerState.s : null;
    if (playerS !== null) {
      const signedDelta =
        ((cfg.gapMidS - playerS + totalLength * 0.5) % totalLength) - totalLength * 0.5;
      const inRange = signedDelta >= -CULL_BEHIND_WU && signedDelta <= CULL_AHEAD_WU;
      if (rootGroup.visible !== inRange) {
        rootGroup.visible = inRange;
      }
      if (!inRange) return;
    }

    // 2. Scroll launch ramp electric-blue chevrons forward toward the jump lip
    launchDeckTex.offset.y = -((elapsedSec * 1.55) % 1.0);

    // 3. Pulse warning beacons cleanly
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 7.5);
    warnBeaconMat.color.copy(_baseWarnCol).lerp(_brightWhite, pulse * 0.55);

    // 4. Animate theme-specific under-gap hazards
    for (let i = 0; i < animatedObjects.length; i++) {
      const item = animatedObjects[i];
      if (item.type === 'ship') {
        const u = ((elapsedSec * item.speed + item.phase) % 1.0 + 1.0) % 1.0;
        item.obj.position.set((u - 0.5) * item.spanX, item.baseY + Math.sin(elapsedSec * 1.8) * 0.0004, item.baseZ);
      } else if (item.type === 'neon_traffic') {
        const { inst, meta, spanX } = item;
        for (let k = 0; k < meta.length; k++) {
          const m = meta[k];
          const raw = (m.phase + elapsedSec * m.speed * m.dir) % 2.0;
          const wrapped = raw > 1.0 ? raw - 2.0 : raw < -1.0 ? raw + 2.0 : raw;
          _dummy.position.set(wrapped * spanX * 0.5, m.yOff, m.laneZ);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          inst.setMatrixAt(k, _dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      } else if (item.type === 'waterfall') {
        item.mat.opacity = 0.58 + 0.20 * Math.sin(elapsedSec * 5.4);
      }
    }
  }

  function setTimeOfDay(nextTod) {
    launchDeckMat.emissiveIntensity = nextTod === 'night' ? 1.45 : 1.12;
    if (underWaterMesh && underWaterMesh.material) {
      underWaterMesh.material.emissiveIntensity = nextTod === 'night' ? 0.55 : 0.28;
    }
  }

  function dispose() {
    for (let i = 0; i < disposableGeos.length; i++) disposableGeos[i].dispose();
    for (let i = 0; i < disposableMats.length; i++) disposableMats[i].dispose();
    for (let i = 0; i < disposableTexs.length; i++) disposableTexs[i].dispose();
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  return {
    group: rootGroup,
    config: cfg,
    update,
    setTimeOfDay,
    dispose,
  };
}
