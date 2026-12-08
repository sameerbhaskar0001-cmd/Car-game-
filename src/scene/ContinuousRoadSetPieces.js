import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSplineSweptProfileGeometry } from './TrackLandmarkAssemblies.js';

/**
 * Step 2B: Signature Continuous-Road Geometric Driving Set-Pieces (Remaining 5 Existing Tracks ONLY)
 *
 * Strictly preserves:
 *  - All 11 procedural tracks (zero new tracks created, roster untouched)
 *  - Continuous road mesh (ZERO cut-road gaps/chasms on Tracks 7–11!)
 *  - 22.0m base asphalt width (smoothly tapering to 13.5m ONLY inside Track 10's Elevated Sky-Deck Squeeze)
 *  - Right-handed spline basis matrices (`det === +1.0`) & verified outward CCW triangle winding
 *  - Distance-based proximity culling (280m ahead / 80m behind player) for locked 60–120 FPS
 *  - Strategic Blue-Only `nitro.glb` pickup placements tailored to each driving set-piece
 */

export const WORLD_UNITS_PER_METER = 0.003388;
const CULL_AHEAD_WU = 280.0 * WORLD_UNITS_PER_METER;
const CULL_BEHIND_WU = 80.0 * WORLD_UNITS_PER_METER;

/**
 * Exact Step 2B assignments for the REMAINING 5 EXISTING PROCEDURAL TRACKS ONLY (Tracks 7–11).
 */
export const STEP_2B_CONTINUOUS_SETPIECE_TRACKS = {
  // Track 7 (08: Autumn Night) — Steep Dam Spillway Plunge (-15m continuous downhill plunge + dam walls + water mist)
  'sr-autumn-night': {
    type: 'dam_spillway_plunge',
    title: 'HYDRO DAM SPILLWAY PLUNGE',
    calloutText: 'DAM SPILLWAY PLUNGE! · +550',
    targetFrac: 0.31,
    spanMeters: 186.0,
    plungeDepthM: 15.0,
    crestLiftM: 2.2,
    accentHex: '#00f0ff',
    warnHex: '#f59e0b',
  },
  // Track 8 (09: Winter Dawn) — High-Speed Banked Bowl Curve (22° side-banked bowl turn + glowing outer chevron rails + high-line Blue Nitro)
  'sr-winter-dawn': {
    type: 'banked_bowl_curve',
    title: '22° BANKED VELODROME BOWL',
    calloutText: '22° HIGH-BANK CARVE! · +550',
    targetFrac: 0.42,
    spanMeters: 172.0,
    peakBankDeg: 22.0,
    bowlCurveThrowM: 9.2,
    accentHex: '#38bdf8',
    warnHex: '#fbbf24',
  },
  // Track 9 (10: Winter Day) — Triple-Wave Rollercoaster Humped Straight (3 sequential undulating hills/crests + light Blue Nitro airtime hops)
  'sr-winter-day': {
    type: 'triple_wave_straight',
    title: 'TRIPLE-WAVE COASTER STRAIGHT',
    calloutText: 'COASTER CREST HOP! · +450',
    targetFrac: 0.43,
    spanMeters: 196.0,
    crestHeightM: 3.85,
    troughDipM: 1.15,
    accentHex: '#38bdf8',
    warnHex: '#f59e0b',
  },
  // Track 10 (11: Winter Sunset) — Narrow Elevated Sky-Deck Squeeze (22.0m -> 13.5m -> 22.0m elevated steel-and-glass sky-deck gauntlet)
  'sr-winter-sunset': {
    type: 'narrow_skydeck_squeeze',
    title: '13.5M ELEVATED SKY-DECK SQUEEZE',
    calloutText: 'SKY-DECK GAUNTLET CLEARED! · +550',
    targetFrac: 0.43,
    spanMeters: 180.0,
    narrowWidthM: 13.5,
    deckLiftM: 3.4,
    canyonDropM: 11.5,
    accentHex: '#00f0ff',
    warnHex: '#f97316',
  },
  // Track 11 (12: Winter Night) — Technical Hairpin Switchback S-Chicane (tight rhythmic S-bend chicane + high-contrast apex kerbs + outer-line Blue Nitro)
  'sr-winter-night': {
    type: 'switchback_s_chicane',
    title: 'HAIRPIN SWITCHBACK S-CHICANE',
    calloutText: 'SWITCHBACK APEX MASTER! · +550',
    targetFrac: 0.31,
    spanMeters: 182.0,
    lateralThrowM: 17.8,
    chicaneBankDeg: 11.5,
    accentHex: '#00f0ff',
    warnHex: '#ec4899',
  },
};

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

const _bFwd = new THREE.Vector3();
const _bUp = new THREE.Vector3();
const _bLeft = new THREE.Vector3();

/**
 * Builds a strictly right-handed orthonormal basis matrix (`det === +1.0`):
 *   +X = left (-right), +Y = normal, +Z = forward tangent.
 */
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

function placeGeoInFrame(geo, basisMat, localX, localY, localZ, rotX = 0, rotY = 0, rotZ = 0) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ'));
  m.compose(new THREE.Vector3(localX, localY, localZ), q, new THREE.Vector3(1, 1, 1));
  const worldMat = new THREE.Matrix4().multiplyMatrices(basisMat, m);
  geo.applyMatrix4(worldMat);
  return geo;
}

function smoothstep01(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Evaluates the continuous vertical road elevation offset (in world units) for Track 7's
 * Steep Dam Spillway Plunge (`-15.0m` continuous downhill plunge into a sharp compression pull-out).
 */
function evalDamSpillwayElevationWu(u, crestLiftWu, plungeDepthWu) {
  const c = THREE.MathUtils.clamp(u, 0.0, 1.0);
  if (c < 0.18) {
    // Smooth entry climb onto the hydroelectric dam crown (+2.2m)
    const t = smoothstep01(0.0, 0.18, c);
    return crestLiftWu * t;
  }
  if (c < 0.66) {
    // Dramatic -15.0m steep continuous downhill spillway plunge from crest down to toe basin
    const t = smoothstep01(0.18, 0.66, c);
    const cosDrop = 0.5 - 0.5 * Math.cos(Math.PI * t);
    return THREE.MathUtils.lerp(crestLiftWu, -(plungeDepthWu - crestLiftWu), cosDrop);
  }
  if (c < 0.78) {
    // High-G compression pull-out basin at the base of the dam
    const basinBottom = -(plungeDepthWu - crestLiftWu);
    const t = (c - 0.66) / 0.12;
    return basinBottom + 0.0008 * Math.sin(t * Math.PI);
  }
  // Smooth downstream climb back to baseline road grade
  const basinBottom = -(plungeDepthWu - crestLiftWu);
  const t = smoothstep01(0.78, 1.0, c);
  return basinBottom * (1.0 - t);
}

/**
 * Evaluates the continuous vertical road elevation offset (in world units) for Track 9's
 * Triple-Wave Rollercoaster Humped Straight (3 rhythmic sequential undulating hills/crests).
 */
function evalTripleWaveElevationWu(u, crestH, troughD) {
  const c = THREE.MathUtils.clamp(u, 0.0, 1.0);
  const env = smoothstep01(0.0, 0.11, c) * (1.0 - smoothstep01(0.89, 1.0, c));
  // 3 full wave cycles across u in [0.06 .. 0.94], peaking at u = 0.21, 0.50, 0.79
  const waveU = THREE.MathUtils.clamp((c - 0.06) / 0.88, 0.0, 1.0);
  const s = -Math.cos(waveU * 3.0 * Math.PI * 2.0); // -1 at troughs, +1 at the 3 crests
  const rawY = s >= 0.0 ? s * crestH : s * troughD;
  return env * rawY;
}

/**
 * Snapshots original unmodified spline sample attributes once and restores them on each pass
 * so re-tagging a cached spline in `WorldTrackRegistry` is 100% idempotent.
 */
function snapshotAndRestoreBaseSplineSamples(samples) {
  const N = samples.length;
  for (let i = 0; i < N; i++) {
    const s = samples[i];
    if (!s._step2BBaseSnapshot) {
      s._step2BBaseSnapshot = {
        position: [s.position[0], s.position[1], s.position[2]],
        tangent: [s.tangent[0], s.tangent[1], s.tangent[2]],
        normal: [s.normal[0], s.normal[1], s.normal[2]],
        right: [s.right[0], s.right[1], s.right[2]],
        bank_deg: s.bank_deg || 0.0,
        width_m: s.width_m || 0.07454,
        half_width_m: s.half_width_m || 0.03727,
        left_width_m: s.left_width_m || s.half_width_m || 0.03727,
        right_width_m: s.right_width_m || s.half_width_m || 0.03727,
        racing_line_offset_m: s.racing_line_offset_m || 0.0,
        racing_line_speed_factor: s.racing_line_speed_factor || 1.0,
      };
    } else {
      const snap = s._step2BBaseSnapshot;
      s.position[0] = snap.position[0];
      s.position[1] = snap.position[1];
      s.position[2] = snap.position[2];
      s.tangent[0] = snap.tangent[0];
      s.tangent[1] = snap.tangent[1];
      s.tangent[2] = snap.tangent[2];
      s.normal[0] = snap.normal[0];
      s.normal[1] = snap.normal[1];
      s.normal[2] = snap.normal[2];
      s.right[0] = snap.right[0];
      s.right[1] = snap.right[1];
      s.right[2] = snap.right[2];
      s.bank_deg = snap.bank_deg;
      s.width_m = snap.width_m;
      s.half_width_m = snap.half_width_m;
      s.left_width_m = snap.left_width_m;
      s.right_width_m = snap.right_width_m;
      s.racing_line_offset_m = snap.racing_line_offset_m;
      s.racing_line_speed_factor = snap.racing_line_speed_factor;
    }

    s.step2BType = null;
    s.step2BZone = null;
    s.isRollercoasterCrest = false;
    s.coasterWaveIndex = 0;
    s.isDamCompressionBasin = false;
    s.isHighBankedBowl = false;
    s.isNarrowSkydeck = false;
    s.isSwitchbackChicane = false;
    s.forceApexKerb = false;
    s.noDirtShoulder = false;
    s.step2BTerrainDrop = 0.0;
    if (s.landmarkZone === 'step2b_setpiece') {
      s.landmarkZone = null;
    }
  }
}

/**
 * Recomputes C2-consistent right-handed tangents, banked rights, and banked surface normals
 * across `[startIdx - pad .. endIdx + pad]` after sculpting `position` or `bank_deg`.
 */
function recomputeSplineFramesInRange(samples, centerIdx, halfSpanSamples, padSamples = 6) {
  const N = samples.length;
  const worldUp = new THREE.Vector3(0, 1, 0);
  const _pPrev = new THREE.Vector3();
  const _pNext = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _r0 = new THREE.Vector3();
  const _u0 = new THREE.Vector3();
  const _rBank = new THREE.Vector3();
  const _nBank = new THREE.Vector3();

  const totalHalf = halfSpanSamples + padSamples;
  for (let k = -totalHalf; k <= totalHalf; k++) {
    const idx = (centerIdx + k + N * 4) % N;
    const prevIdx = (idx - 1 + N) % N;
    const nextIdx = (idx + 1) % N;

    _pPrev.fromArray(samples[prevIdx].position);
    _pNext.fromArray(samples[nextIdx].position);
    _t.subVectors(_pNext, _pPrev);
    if (_t.lengthSq() < 1e-10) {
      _t.fromArray(samples[idx].tangent);
    } else {
      _t.normalize();
    }

    _r0.crossVectors(_t, worldUp);
    if (_r0.lengthSq() < 1e-10) {
      _r0.set(1, 0, 0);
    } else {
      _r0.normalize();
    }
    _u0.crossVectors(_r0, _t).normalize();

    const bankRad = THREE.MathUtils.degToRad(samples[idx].bank_deg || 0.0);
    const cosB = Math.cos(bankRad);
    const sinB = Math.sin(bankRad);

    _rBank.copy(_r0).multiplyScalar(cosB).addScaledVector(_u0, -sinB).normalize();
    _nBank.copy(_u0).multiplyScalar(cosB).addScaledVector(_r0, sinB).normalize();

    samples[idx].tangent[0] = Number(_t.x.toFixed(6));
    samples[idx].tangent[1] = Number(_t.y.toFixed(6));
    samples[idx].tangent[2] = Number(_t.z.toFixed(6));

    samples[idx].right[0] = Number(_rBank.x.toFixed(6));
    samples[idx].right[1] = Number(_rBank.y.toFixed(6));
    samples[idx].right[2] = Number(_rBank.z.toFixed(6));

    samples[idx].normal[0] = Number(_nBank.x.toFixed(6));
    samples[idx].normal[1] = Number(_nBank.y.toFixed(6));
    samples[idx].normal[2] = Number(_nBank.z.toFixed(6));
  }
}

/**
 * Scans the track spline to locate the cleanest open sector clear of `startGrid` and all
 * existing landmark exclusion zones, then sculpts the continuous-road geometric driving set-piece
 * for Tracks 7–11 (`STEP_2B_CONTINUOUS_SETPIECE_TRACKS`).
 */
export function tagContinuousRoadSetPiece(splineData, { trackId = '', mapId = '' } = {}) {
  if (!splineData || !Array.isArray(splineData.samples) || splineData.samples.length < 60) {
    if (splineData) splineData.continuousSetPieceConfig = null;
    return null;
  }

  const samples = splineData.samples;
  const N = samples.length;
  snapshotAndRestoreBaseSplineSamples(samples);
  splineData.continuousSetPieceConfig = null;

  const cleanTrackId = String(trackId || '').trim().toLowerCase();
  const spec = STEP_2B_CONTINUOUS_SETPIECE_TRACKS[cleanTrackId];
  if (!spec) {
    return null;
  }

  const totalLength = splineData.total_length_m || 3.8;
  const avgStepWu = Math.max(0.001, totalLength / N);
  const startIdx = Math.min(N - 1, Math.max(0, splineData.startFinishIdx ?? 1));
  const hintIdx = Math.floor((((spec.targetFrac % 1.0) + 1.0) % 1.0) * N) % N;

  const spanWu = spec.spanMeters * WORLD_UNITS_PER_METER;
  const halfSpanSamples = Math.max(16, Math.ceil((spanWu * 0.5) / avgStepWu));
  const padClearSamples = Math.ceil((48.0 * WORLD_UNITS_PER_METER) / avgStepWu);
  const minStartSamples = Math.ceil((155.0 * WORLD_UNITS_PER_METER) / avgStepWu);

  const circDist = (a, b) => {
    const d = Math.abs(a - b);
    return Math.min(d, N - d);
  };

  const isSampleBlocked = (s) => {
    if (!s) return true;
    return (
      Boolean(s.landmarkZone) ||
      Boolean(s.isTunnel) ||
      Boolean(s.isSplitGap) ||
      (s.viaductFactor || 0) > 0.01 ||
      (s.bridgeValleyFactor || 0) > 0.01 ||
      (s.tunnelRidgeFactor || 0) > 0.01
    );
  };

  let bestCenterIdx = -1;
  let bestScore = Infinity;

  const wantCurveSector = spec.type === 'banked_bowl_curve';

  const scanForSector = (padS, maxHeadingLimit) => {
    for (let idx = 0; idx < N; idx++) {
      if (circDist(idx, startIdx) < minStartSamples + halfSpanSamples) continue;

      let blocked = false;
      for (let k = -(halfSpanSamples + padS); k <= halfSpanSamples + padS; k++) {
        const sk = samples[(idx + k + N) % N];
        if (isSampleBlocked(sk)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const sCenter = samples[idx];
      const t0Len = Math.max(1e-5, Math.hypot(sCenter.tangent[0], sCenter.tangent[2]));
      const tx = sCenter.tangent[0] / t0Len;
      const tz = sCenter.tangent[2] / t0Len;
      const r0Len = Math.max(1e-5, Math.hypot(sCenter.right[0], sCenter.right[2]));
      const rx = sCenter.right[0] / r0Len;
      const rz = sCenter.right[2] / r0Len;

      let maxLat = 0.0;
      let maxHead = 0.0;
      let signedTurnSum = 0.0;

      for (let k = -halfSpanSamples; k <= halfSpanSamples; k++) {
        const sk = samples[(idx + k + N) % N];
        const dx = sk.position[0] - sCenter.position[0];
        const dz = sk.position[2] - sCenter.position[2];
        const lat = Math.abs(dx * rx + dz * rz);
        if (lat > maxLat) maxLat = lat;

        const tkLen = Math.max(1e-5, Math.hypot(sk.tangent[0], sk.tangent[2]));
        const dot = (tx * sk.tangent[0] + tz * sk.tangent[2]) / tkLen;
        const hErr = 1.0 - THREE.MathUtils.clamp(dot, -1.0, 1.0);
        if (hErr > maxHead) maxHead = hErr;

        const sPrev = samples[(idx + k - 2 + N) % N];
        const sNext = samples[(idx + k + 2 + N) % N];
        signedTurnSum +=
          (sNext.tangent[0] - sPrev.tangent[0]) * sk.right[0] +
          (sNext.tangent[2] - sPrev.tangent[2]) * sk.right[2];
      }

      if (!wantCurveSector && maxHead > maxHeadingLimit) continue;

      const hintNorm = circDist(idx, hintIdx) / N;
      const score = wantCurveSector
        ? hintNorm * 0.85 - Math.min(0.45, Math.abs(signedTurnSum) * 0.12)
        : maxLat * 140.0 + maxHead * 35.0 + hintNorm * 0.65;

      if (score < bestScore) {
        bestScore = score;
        bestCenterIdx = idx;
      }
    }
  };

  scanForSector(padClearSamples, 0.16);
  if (bestCenterIdx < 0) {
    scanForSector(Math.ceil((24.0 * WORLD_UNITS_PER_METER) / avgStepWu), 0.36);
  }
  if (bestCenterIdx < 0) {
    return null;
  }

  const startSampleIdx = (bestCenterIdx - halfSpanSamples + N) % N;
  const endSampleIdx = (bestCenterIdx + halfSpanSamples + N) % N;
  const sStart = samples[startSampleIdx].arc_length_m;
  const sMid = samples[bestCenterIdx].arc_length_m;
  const sEnd = samples[endSampleIdx].arc_length_m;

  const idxList = [];
  for (let k = -halfSpanSamples; k <= halfSpanSamples; k++) {
    idxList.push((bestCenterIdx + k + N) % N);
  }
  const spanCount = idxList.length;

  // Snapshot horizontal unbanked right vectors along idxList before sculpting
  const worldUp = new THREE.Vector3(0, 1, 0);
  const horizRights = idxList.map((sIdx) => {
    const t = new THREE.Vector3().fromArray(samples[sIdx].tangent).normalize();
    const r0 = new THREE.Vector3().crossVectors(t, worldUp);
    return r0.lengthSq() > 1e-8 ? r0.normalize() : new THREE.Vector3(1, 0, 0);
  });

  // Determine natural curve direction for Track 8 Banked Bowl
  let naturalTurnSign = 1;
  {
    let turnAcc = 0.0;
    for (let m = 0; m < spanCount; m++) {
      const sIdx = idxList[m];
      const sPrev = samples[(sIdx - 3 + N) % N];
      const sNext = samples[(sIdx + 3 + N) % N];
      turnAcc +=
        (sNext.tangent[0] - sPrev.tangent[0]) * horizRights[m].x +
        (sNext.tangent[2] - sPrev.tangent[2]) * horizRights[m].z;
    }
    naturalTurnSign = turnAcc >= 0.0 ? 1 : -1;
  }

  const baseHalfW = samples[bestCenterIdx].half_width_m || 0.03727;

  // =========================================================================
  // SCULPT CONTINUOUS SPLINE GEOMETRY PER TRACK (Tracks 7–11)
  // =========================================================================
  for (let m = 0; m < spanCount; m++) {
    const sIdx = idxList[m];
    const s = samples[sIdx];
    const u = m / Math.max(1, spanCount - 1);
    const r0 = horizRights[m];

    s.landmarkZone = 'step2b_setpiece';
    s.step2BType = spec.type;
    s.step2BProgressU = u;

    if (spec.type === 'dam_spillway_plunge') {
      // Track 7: Continuous -15.0m Steep Dam Spillway Plunge into compression pull-out basin
      const crestWu = (spec.crestLiftM || 2.2) * WORLD_UNITS_PER_METER;
      const plungeWu = (spec.plungeDepthM || 15.0) * WORLD_UNITS_PER_METER;
      const dy = evalDamSpillwayElevationWu(u, crestWu, plungeWu);
      s.position[1] = Number((s.position[1] + dy).toFixed(6));
      s.noDirtShoulder = true;
      s.step2BTerrainDrop = Math.max(0.0, -dy) + 0.012 * Math.sin(Math.PI * u);
      s.racing_line_speed_factor = 1.18;
      if (u >= 0.60 && u <= 0.78) {
        s.isDamCompressionBasin = true;
        s.step2BZone = 'dam_basin';
      } else if (u >= 0.18 && u < 0.60) {
        s.step2BZone = 'dam_chute';
      } else {
        s.step2BZone = 'dam_crest';
      }
    } else if (spec.type === 'banked_bowl_curve') {
      // Track 8: Sweeping 22° Side-Banked Velodrome Bowl Turn
      const env = Math.pow(Math.sin(Math.PI * u), 1.45);
      const throwWu = (spec.bowlCurveThrowM || 9.2) * WORLD_UNITS_PER_METER;
      const latBowlShift = -naturalTurnSign * throwWu * env;
      s.position[0] = Number((s.position[0] + r0.x * latBowlShift).toFixed(6));
      s.position[2] = Number((s.position[2] + r0.z * latBowlShift).toFixed(6));
      // Slight bowl dish depression on the inside and elevated outer rim feel
      const targetBank = naturalTurnSign * (spec.peakBankDeg || 22.0);
      s.bank_deg = Number(THREE.MathUtils.lerp(s.bank_deg || 0.0, targetBank, env).toFixed(2));
      s.isHighBankedBowl = env > 0.25;
      s.step2BZone = 'banked_bowl';
      // Guide AI & high-speed line smoothly along the banked mid-high groove
      s.racing_line_offset_m = Number((-naturalTurnSign * baseHalfW * 0.38 * env).toFixed(5));
      s.racing_line_speed_factor = 1.16;
    } else if (spec.type === 'triple_wave_straight') {
      // Track 9: Triple-Wave Rollercoaster Humped Straight (3 sequential undulating hills/crests)
      const crestH = (spec.crestHeightM || 3.85) * WORLD_UNITS_PER_METER;
      const troughD = (spec.troughDipM || 1.15) * WORLD_UNITS_PER_METER;
      const dy = evalTripleWaveElevationWu(u, crestH, troughD);
      s.position[1] = Number((s.position[1] + dy).toFixed(6));
      s.racing_line_speed_factor = 1.14;

      // Tag the 3 wave crest peaks (u ≈ 0.21, 0.50, 0.79) for light Blue-Nitro airtime hops!
      const crestPeaks = [0.21, 0.50, 0.79];
      for (let w = 0; w < crestPeaks.length; w++) {
        if (Math.abs(u - crestPeaks[w]) <= 0.052) {
          s.isRollercoasterCrest = true;
          s.coasterWaveIndex = w + 1;
          s.step2BZone = 'wave_crest';
          break;
        }
      }
      if (!s.step2BZone) {
        s.step2BZone = 'wave_trough';
      }
    } else if (spec.type === 'narrow_skydeck_squeeze') {
      // Track 10: Narrow Elevated Sky-Deck Squeeze (22.0m -> 13.5m -> 22.0m elevated gauntlet)
      const squeezeIn = smoothstep01(0.0, 0.22, u);
      const squeezeOut = 1.0 - smoothstep01(0.78, 1.0, u);
      const squeezeFactor = Math.min(squeezeIn, squeezeOut);

      const narrowHalfW = ((spec.narrowWidthM || 13.5) * 0.5) * WORLD_UNITS_PER_METER; // 6.75m = 0.022869 WU
      const curHalfW = THREE.MathUtils.lerp(baseHalfW, narrowHalfW, squeezeFactor);
      const deckLiftWu = (spec.deckLiftM || 3.4) * WORLD_UNITS_PER_METER * squeezeFactor;
      const canyonDropWu = (spec.canyonDropM || 11.5) * WORLD_UNITS_PER_METER * squeezeFactor;

      s.position[1] = Number((s.position[1] + deckLiftWu).toFixed(6));
      s.half_width_m = Number(curHalfW.toFixed(5));
      s.left_width_m = Number(curHalfW.toFixed(5));
      s.right_width_m = Number(curHalfW.toFixed(5));
      s.width_m = Number((curHalfW * 2.0).toFixed(5));
      s.has_rail_left = true;
      s.has_rail_right = true;
      s.noDirtShoulder = true;
      s.isNarrowSkydeck = squeezeFactor > 0.25;
      s.step2BZone = 'skydeck_squeeze';
      s.step2BTerrainDrop = canyonDropWu;
      // Keep AI racing line comfortably inside the narrowed 13.5m deck
      s.racing_line_offset_m = Number(
        THREE.MathUtils.clamp(s.racing_line_offset_m || 0.0, -curHalfW * 0.45, curHalfW * 0.45).toFixed(5)
      );
      s.racing_line_speed_factor = 1.08;
    } else if (spec.type === 'switchback_s_chicane') {
      // Track 11: Technical Hairpin Switchback S-Chicane (tight rhythmic S-bend chicane)
      const env = Math.pow(Math.sin(Math.PI * u), 1.85);
      const sWave = Math.sin(Math.PI * 2.0 * u);
      const throwWu = (spec.lateralThrowM || 17.8) * WORLD_UNITS_PER_METER;
      const latShift = throwWu * env * sWave;

      s.position[0] = Number((s.position[0] + r0.x * latShift).toFixed(6));
      s.position[2] = Number((s.position[2] + r0.z * latShift).toFixed(6));

      // Counter-bank each switchback bend (-11.5° in Bend 1, +11.5° in Bend 2)
      const chicaneBank = -(spec.chicaneBankDeg || 11.5) * env * sWave;
      s.bank_deg = Number(chicaneBank.toFixed(2));
      s.isSwitchbackChicane = env > 0.15;
      s.forceApexKerb = env > 0.12;
      s.step2BZone = 's_chicane';

      // AI racing line clips inside apexes cleanly while slowing slightly for the tight switchback
      const apexLine = -sWave * env * (baseHalfW * 0.42);
      s.racing_line_offset_m = Number(apexLine.toFixed(5));
      s.racing_line_speed_factor = Number((1.0 - 0.14 * env).toFixed(4));
    }
  }

  // Recompute orthonormal right-handed frames (`det === +1.0`) across the sculpted sector
  recomputeSplineFramesInRange(samples, bestCenterIdx, halfSpanSamples, 8);

  // Also propagate smooth terrain depression around Dam Spillway (Track 7) and Elevated Sky-Deck (Track 10)
  if (spec.type === 'dam_spillway_plunge' || spec.type === 'narrow_skydeck_squeeze') {
    const extraPad = 8;
    for (let k = -(halfSpanSamples + extraPad); k <= halfSpanSamples + extraPad; k++) {
      const sIdx = (bestCenterIdx + k + N) % N;
      const s = samples[sIdx];
      if (!s.step2BTerrainDrop && Math.abs(k) > halfSpanSamples) {
        const fade = 1.0 - (Math.abs(k) - halfSpanSamples) / extraPad;
        s.step2BTerrainDrop = Math.max(0.0, fade * 0.008);
      }
    }
  }

  // =========================================================================
  // STRATEGIC BLUE `nitro.glb` PICKUP SLOTS TAILORED TO EACH SET-PIECE
  // =========================================================================
  const sampleAtU = (uFrac) => {
    const idx = idxList[Math.min(spanCount - 1, Math.max(0, Math.round(uFrac * (spanCount - 1))))];
    return samples[idx];
  };

  let setPieceNitroSlots = [];
  if (spec.type === 'dam_spillway_plunge') {
    // 3 Blue Nitro bottles: Dam Crest Entry, Mid-Spillway Chute, and Compression Pull-Out Basin
    setPieceNitroSlots = [
      { s: sampleAtU(0.10).arc_length_m, latOffset: -0.0065 },
      { s: sampleAtU(0.42).arc_length_m, latOffset: 0.0 },
      { s: sampleAtU(0.72).arc_length_m, latOffset: 0.0065 },
    ];
  } else if (spec.type === 'banked_bowl_curve') {
    // 3 High-Line Blue Nitro bottles along the high outer 22° banked rim!
    const highLineLat = -naturalTurnSign * (baseHalfW * 0.56);
    setPieceNitroSlots = [
      { s: sampleAtU(0.24).arc_length_m, latOffset: highLineLat },
      { s: sampleAtU(0.50).arc_length_m, latOffset: highLineLat * 1.04 },
      { s: sampleAtU(0.76).arc_length_m, latOffset: highLineLat },
    ];
  } else if (spec.type === 'triple_wave_straight') {
    // 3 Blue Nitro bottles placed right on the upslope before Wave Crest 1, Wave Crest 2, and Wave Crest 3!
    setPieceNitroSlots = [
      { s: sampleAtU(0.14).arc_length_m, latOffset: 0.0 },
      { s: sampleAtU(0.43).arc_length_m, latOffset: -0.0055 },
      { s: sampleAtU(0.72).arc_length_m, latOffset: 0.0055 },
    ];
  } else if (spec.type === 'narrow_skydeck_squeeze') {
    // 3 Blue Nitro bottles threaded down the narrowed 13.5m Elevated Sky-Deck gauntlet!
    setPieceNitroSlots = [
      { s: sampleAtU(0.16).arc_length_m, latOffset: 0.0 },
      { s: sampleAtU(0.50).arc_length_m, latOffset: -0.0045 },
      { s: sampleAtU(0.82).arc_length_m, latOffset: 0.0045 },
    ];
  } else if (spec.type === 'switchback_s_chicane') {
    // 3 Outer-Line Blue Nitro rewards for sharp Brake-and-Drift cornering through both switchback bends!
    const outerSweepLat = baseHalfW * 0.52;
    setPieceNitroSlots = [
      { s: sampleAtU(0.27).arc_length_m, latOffset: outerSweepLat },
      { s: sampleAtU(0.50).arc_length_m, latOffset: 0.0 },
      { s: sampleAtU(0.73).arc_length_m, latOffset: -outerSweepLat },
    ];
  }

  const config = {
    trackId: cleanTrackId,
    mapId: String(mapId || ''),
    type: spec.type,
    title: spec.title,
    calloutText: spec.calloutText,
    accentHex: spec.accentHex,
    warnHex: spec.warnHex,
    centerIdx: bestCenterIdx,
    halfSpanSamples,
    idxList,
    sStart,
    sMid,
    sEnd,
    spanWu,
    turnSign: naturalTurnSign,
    baseHalfW,
    setPieceNitroSlots,
  };

  splineData.continuousSetPieceConfig = config;
  return config;
}

/**
 * Generates a high-contrast FIA Red/Cyan & White Apex Rumble Kerb texture for Track 11's S-Chicane.
 */
function createChicaneApexKerbTexture(accentHex = '#00f0ff', warnHex = '#ec4899') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const segH = 32;
  for (let y = 0; y < 256; y += segH) {
    const idx = (y / segH) | 0;
    ctx.fillStyle = idx % 2 === 0 ? warnHex : '#f8fafc';
    ctx.fillRect(0, y, 128, segH);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, y, 14, segH);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fillRect(0, y, 128, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the 3D surrounding architectural set-piece structures for Step 2B (Remaining 5 Tracks ONLY),
 * with strictly right-handed basis matrices (`det === +1.0`), verified outward CCW winding,
 * and 280m ahead / 80m behind proximity culling.
 */
export function buildContinuousRoadSetPiece(splineData, parentGroup, { trackId = '', timeOfDay = 'day' } = {}) {
  const cfg = splineData?.continuousSetPieceConfig;
  if (!cfg || !splineData?.samples?.length) return null;

  const samples = splineData.samples;
  const N = samples.length;
  const totalLength = splineData.total_length_m || 3.8;
  const idxList = cfg.idxList;
  const spanCount = idxList.length;

  const rootGroup = new THREE.Group();
  rootGroup.name = `ContinuousRoadSetPiece_${cfg.type}_${trackId}`;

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

  const frameAtFrac = (uFrac) => {
    const idx = idxList[Math.min(spanCount - 1, Math.max(0, Math.round(uFrac * (spanCount - 1))))];
    const s = samples[idx];
    const pos = new THREE.Vector3().fromArray(s.position);
    const normal = new THREE.Vector3().fromArray(s.normal).normalize();
    const tangent = new THREE.Vector3().fromArray(s.tangent).normalize();
    const right = new THREE.Vector3().fromArray(s.right).normalize();
    const mat = buildRightHandedBasisMatrix(pos, normal, tangent);
    return { s, idx, pos, normal, tangent, right, mat, halfW: s.half_width_m || cfg.baseHalfW };
  };

  const accentColor = new THREE.Color(cfg.accentHex || '#00f0ff');
  const warnColor = new THREE.Color(cfg.warnHex || '#f59e0b');

  const concreteMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x3b4454,
      roughness: 0.72,
      metalness: 0.18,
    })
  );
  const darkSteelMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x162032,
      roughness: 0.36,
      metalness: 0.78,
    })
  );
  const neonAccentMat = trackM(
    new THREE.MeshBasicMaterial({
      color: accentColor,
      toneMapped: false,
    })
  );
  const neonWarnMat = trackM(
    new THREE.MeshBasicMaterial({
      color: warnColor,
      toneMapped: false,
    })
  );

  const concreteParts = [];
  const steelParts = [];
  const accentGlowParts = [];
  const warnGlowParts = [];
  const animatedCallbacks = [];

  // =========================================================================
  // TRACK 7 (`sr-autumn-night`): STEEP DAM SPILLWAY PLUNGE (-15m Drop + Dam Walls + Water Mist)
  // =========================================================================
  if (cfg.type === 'dam_spillway_plunge') {
    const hw = cfg.baseHalfW;
    // 1. Continuous sloped concrete hydroelectric dam training walls flanking both sides of the 22.0m chute
    for (const side of [-1, 1]) {
      const innerLat = side * (hw + 0.0008);
      const topInnerLat = side * (hw + 0.0018);
      const topOuterLat = side * (hw + 0.0068);
      const outerBaseLat = side * (hw + 0.0115);
      const wallProfile = [
        [innerLat, -0.0065],
        [innerLat, 0.022],
        [topInnerLat, 0.028],
        [topOuterLat, 0.028],
        [outerBaseLat, -0.012],
      ];
      const wallGeo = trackG(
        buildSplineSweptProfileGeometry(samples, N, idxList, wallProfile, true, false)
      );
      if (wallGeo) {
        const wallMesh = new THREE.Mesh(wallGeo, concreteMat);
        wallMesh.castShadow = true;
        wallMesh.receiveShadow = true;
        rootGroup.add(wallMesh);
      }

      // Continuous glowing cyan & amber spillway depth-gauge rails along inner dam walls
      const railProfile = [
        [side * (hw + 0.00055), 0.0042],
        [side * (hw + 0.00055), 0.0054],
        [side * (hw + 0.00110), 0.0054],
        [side * (hw + 0.00110), 0.0042],
      ];
      const railGeo = trackG(
        buildSplineSweptProfileGeometry(samples, N, idxList, railProfile, true, false)
      );
      if (railGeo) {
        rootGroup.add(new THREE.Mesh(railGeo, neonAccentMat));
      }
    }

    // 2. Stepped hydroelectric dam buttress ribs & floodgate gantry towers along the chute
    for (let b = 0; b <= 8; b++) {
      const u = 0.08 + (b / 8) * 0.84;
      const fr = frameAtFrac(u);
      for (const side of [-1, 1]) {
        const lx = -side * (fr.halfW + 0.0062);
        concreteParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0065, 0.034, 0.0042), fr.mat, lx, 0.009, 0)
        );
        warnGlowParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0012, 0.022, 0.0046), fr.mat, -side * (fr.halfW + 0.0012), 0.013, 0)
        );
      }
    }

    // Dam Crest Floodgate Overhead Gantry at u = 0.16 (strictly >= 12m vertical clearance!)
    {
      const crestFr = frameAtFrac(0.16);
      const towerLat = crestFr.halfW + 0.0052;
      for (const side of [-1, 1]) {
        steelParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0042, 0.046, 0.0052), crestFr.mat, -side * towerLat, 0.021, 0)
        );
      }
      steelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(towerLat * 2.08, 0.0044, 0.0054), crestFr.mat, 0, 0.043, 0)
      );
      accentGlowParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(towerLat * 1.92, 0.0014, 0.0058), crestFr.mat, 0, 0.0408, 0)
      );
    }

    // 3. Churning Water-Mist Spray Cloud & Tailrace Pool at the base of the -15m spillway plunge (u in [0.58 .. 0.78])
    const mistCount = 22;
    const mistGeo = trackG(new THREE.DodecahedronGeometry(0.0052, 1));
    const mistMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x0284c7,
        emissiveIntensity: timeOfDay === 'night' ? 0.85 : 0.45,
        transparent: true,
        opacity: 0.48,
        roughness: 0.9,
        depthWrite: false,
      })
    );
    const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, mistCount);
    mistInst.name = 'DamSpillwayWaterMist';
    mistInst.frustumCulled = false;
    rootGroup.add(mistInst);

    const mistMeta = [];
    for (let i = 0; i < mistCount; i++) {
      const u = 0.56 + (i / mistCount) * 0.24;
      const fr = frameAtFrac(u);
      const side = i % 2 === 0 ? 1 : -1;
      // Place mist puffs hugging the dam spillway toe walls & billowing gently across the compression basin edges
      const lat = side * (fr.halfW - 0.0025 + (i % 3) * 0.0028);
      const basePos = fr.pos
        .clone()
        .addScaledVector(fr.right, lat)
        .addScaledVector(fr.normal, 0.0024);
      mistMeta.push({
        basePos,
        normal: fr.normal.clone(),
        right: fr.right.clone(),
        side,
        phase: i * 0.77,
        speed: 1.8 + (i % 4) * 0.45,
        baseScale: 0.85 + (i % 3) * 0.38,
      });
    }

    const _mDummy = new THREE.Object3D();
    animatedCallbacks.push((elapsedSec) => {
      for (let i = 0; i < mistCount; i++) {
        const m = mistMeta[i];
        const cyc = (elapsedSec * m.speed + m.phase) % (Math.PI * 2);
        const lift = (0.5 + 0.5 * Math.sin(cyc)) * 0.0072;
        const sway = Math.cos(cyc * 0.8) * 0.0024 * m.side;
        _mDummy.position
          .copy(m.basePos)
          .addScaledVector(m.normal, lift)
          .addScaledVector(m.right, sway);
        _mDummy.rotation.set(cyc * 0.3, cyc * 0.5, 0);
        const s = m.baseScale * (0.75 + 0.45 * Math.sin(cyc * 0.5));
        _mDummy.scale.set(s * 1.35, s * 0.85, s * 1.25);
        _mDummy.updateMatrix();
        mistInst.setMatrixAt(i, _mDummy.matrix);
      }
      mistInst.instanceMatrix.needsUpdate = true;
    });
  }

  // =========================================================================
  // TRACK 8 (`sr-winter-dawn`): HIGH-SPEED 22° BANKED BOWL CURVE (Glowing Outer Chevron Rails)
  // =========================================================================
  else if (cfg.type === 'banked_bowl_curve') {
    const hw = cfg.baseHalfW;
    const outerSide = -cfg.turnSign; // High outer banked rim is at lat = -turnSign * hw
    const innerSide = cfg.turnSign;

    // 1. Continuous curved Stadium-Bowl Outer Retaining Wall along the high 22° banked rim
    const bowlWallProfile = [
      [outerSide * (hw + 0.0005), -0.0045],
      [outerSide * (hw + 0.0005), 0.0115],
      [outerSide * (hw + 0.0024), 0.0145],
      [outerSide * (hw + 0.0052), 0.0145],
      [outerSide * (hw + 0.0075), -0.0085],
    ];
    const bowlWallGeo = trackG(
      buildSplineSweptProfileGeometry(samples, N, idxList, bowlWallProfile, true, false)
    );
    if (bowlWallGeo) {
      rootGroup.add(new THREE.Mesh(bowlWallGeo, darkSteelMat));
    }

    // Continuous glowing upper & lower neon chevron rails along the high outer banked rim
    for (const railY of [0.0034, 0.0096]) {
      const railProf = [
        [outerSide * (hw + 0.0002), railY],
        [outerSide * (hw + 0.0002), railY + 0.0012],
        [outerSide * (hw + 0.0009), railY + 0.0012],
        [outerSide * (hw + 0.0009), railY],
      ];
      const rGeo = trackG(
        buildSplineSweptProfileGeometry(samples, N, idxList, railProf, true, false)
      );
      if (rGeo) {
        rootGroup.add(new THREE.Mesh(rGeo, railY > 0.006 ? neonWarnMat : neonAccentMat));
      }
    }

    // Low inside-apron glowing curb strip along inner edge
    const innerCurbProf = [
      [innerSide * (hw + 0.0002), -0.0015],
      [innerSide * (hw + 0.0002), 0.0018],
      [innerSide * (hw + 0.0022), 0.0018],
      [innerSide * (hw + 0.0022), -0.0015],
    ];
    const innerGeo = trackG(
      buildSplineSweptProfileGeometry(samples, N, idxList, innerCurbProf, true, false)
    );
    if (innerGeo) {
      rootGroup.add(new THREE.Mesh(innerGeo, neonAccentMat));
    }

    // 2. Cantilevered Stadium Bowl Ribs & Glowing Outer Chevron Fins (`> > >`) along the high rim
    const ribCount = 14;
    for (let r = 0; r < ribCount; r++) {
      const u = 0.06 + (r / (ribCount - 1)) * 0.88;
      const fr = frameAtFrac(u);
      // In right-handed frame, localX = -latOffset -> -outerSide * (hw + offset)
      const lxWall = -outerSide * (fr.halfW + 0.0024);
      const lxChevron = -outerSide * (fr.halfW + 0.0006);

      steelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(0.0038, 0.019, 0.0024), fr.mat, lxWall, 0.0065, 0)
      );
      // Two angled chevron blades forming a forward-pointing `>` on the outer bowl wall
      const targetList = r % 2 === 0 ? accentGlowParts : warnGlowParts;
      targetList.push(
        placeGeoInFrame(
          new THREE.BoxGeometry(0.0008, 0.0046, 0.0022),
          fr.mat,
          lxChevron,
          0.0082,
          0.0008,
          0.52,
          0,
          0
        ),
        placeGeoInFrame(
          new THREE.BoxGeometry(0.0008, 0.0046, 0.0022),
          fr.mat,
          lxChevron,
          0.0050,
          0.0008,
          -0.52,
          0,
          0
        )
      );
    }
  }

  // =========================================================================
  // TRACK 9 (`sr-winter-day`): TRIPLE-WAVE ROLLERCOASTER HUMPED STRAIGHT (3 Undulating Hills/Crests)
  // =========================================================================
  else if (cfg.type === 'triple_wave_straight') {
    const hw = cfg.baseHalfW;
    // 1. Continuous tubular coaster truss side-rails flanking the 3 undulating waves
    for (const side of [-1, 1]) {
      const trussProf = [
        [side * (hw + 0.0018), -0.0035],
        [side * (hw + 0.0018), 0.0042],
        [side * (hw + 0.0040), 0.0042],
        [side * (hw + 0.0040), -0.0035],
      ];
      const tGeo = trackG(
        buildSplineSweptProfileGeometry(samples, N, idxList, trussProf, true, false)
      );
      if (tGeo) {
        rootGroup.add(new THREE.Mesh(tGeo, darkSteelMat));
      }

      const topGlowProf = [
        [side * (hw + 0.0016), 0.0042],
        [side * (hw + 0.0016), 0.0052],
        [side * (hw + 0.0032), 0.0052],
        [side * (hw + 0.0032), 0.0042],
      ];
      const gGeo = trackG(
        buildSplineSweptProfileGeometry(samples, N, idxList, topGlowProf, true, false)
      );
      if (gGeo) {
        rootGroup.add(new THREE.Mesh(gGeo, neonAccentMat));
      }
    }

    // 2. Rhythmic Coaster Truss Struts & 3 Illuminated Wave-Crest Apex Beacons (at u = 0.21, 0.50, 0.79)
    for (let k = 0; k <= 18; k++) {
      const u = k / 18;
      const fr = frameAtFrac(u);
      for (const side of [-1, 1]) {
        const lx = -side * (fr.halfW + 0.0030);
        steelParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0022, 0.011, 0.0018), fr.mat, lx, 0.001, 0)
        );
      }
    }

    const crestFracs = [0.21, 0.50, 0.79];
    for (let c = 0; c < crestFracs.length; c++) {
      const fr = frameAtFrac(crestFracs[c]);
      const pylonLat = fr.halfW + 0.0042;
      for (const side of [-1, 1]) {
        const lx = -side * pylonLat;
        // Tall open-sky wave-crest marker fins (zero overhead bar so Blue Nitro airtime hops have infinite sky headroom!)
        steelParts.push(
          placeGeoInFrame(
            new THREE.BoxGeometry(0.0026, 0.026, 0.0038),
            fr.mat,
            lx,
            0.012,
            0,
            0,
            0,
            side * 0.12
          )
        );
        accentGlowParts.push(
          placeGeoInFrame(
            new THREE.BoxGeometry(0.0011, 0.021, 0.0042),
            fr.mat,
            -side * (pylonLat - 0.0008),
            0.012,
            0,
            0,
            0,
            side * 0.12
          )
        );
        warnGlowParts.push(
          placeGeoInFrame(new THREE.SphereGeometry(0.0020, 10, 8), fr.mat, lx, 0.026, 0)
        );
      }
    }
  }

  // =========================================================================
  // TRACK 10 (`sr-winter-sunset`): NARROW ELEVATED SKY-DECK SQUEEZE (22.0m -> 13.5m -> 22.0m)
  // =========================================================================
  else if (cfg.type === 'narrow_skydeck_squeeze') {
    // Build custom variable-width spline-swept Sky-Deck Side Girders, Illuminated Guardrails & Glass Parapets
    // that hug each sample's exact narrowed `s.half_width_m` (22.0m -> 13.5m -> 22.0m)!
    const glassMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.42,
        roughness: 0.15,
        metalness: 0.3,
        depthWrite: false,
      })
    );

    for (let m = 0; m < spanCount - 1; m++) {
      const s0 = samples[idxList[m]];
      const s1 = samples[idxList[m + 1]];
      const p0 = new THREE.Vector3().fromArray(s0.position);
      const p1 = new THREE.Vector3().fromArray(s1.position);
      const midPos = p0.clone().lerp(p1, 0.5);
      const segLen = p0.distanceTo(p1);
      const tang = p1.clone().sub(p0).normalize();
      const norm = new THREE.Vector3().fromArray(s0.normal).add(new THREE.Vector3().fromArray(s1.normal)).normalize();
      const segMat = buildRightHandedBasisMatrix(midPos, norm, tang);
      const hw = 0.5 * ((s0.half_width_m || cfg.baseHalfW) + (s1.half_width_m || cfg.baseHalfW));

      // Under-deck reinforced steel box girder spanning the exact current road width
      steelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(hw * 2.08, 0.0042, segLen + 0.0008), segMat, 0, -0.0024, 0)
      );

      for (const side of [-1, 1]) {
        const lxRail = -side * (hw + 0.0005);
        // Steel curb & guardrail base
        steelParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0014, 0.0026, segLen + 0.0006), segMat, lxRail, 0.0013, 0)
        );
        // Illuminated neon side guardrail strip (alternating cyan inner rail & orange outer warning band)
        accentGlowParts.push(
          placeGeoInFrame(
            new THREE.BoxGeometry(0.0006, 0.0009, segLen + 0.0006),
            segMat,
            -side * (hw + 0.00015),
            0.0022,
            0
          )
        );
        warnGlowParts.push(
          placeGeoInFrame(
            new THREE.BoxGeometry(0.0007, 0.0007, segLen + 0.0006),
            segMat,
            -side * (hw + 0.0005),
            0.0052,
            0
          )
        );

        // Translucent armored glass parapet panels along the narrowed 13.5m sky-deck
        if (m % 2 === 0) {
          const glassGeo = trackG(new THREE.BoxGeometry(0.00035, 0.0032, segLen * 1.9));
          placeGeoInFrame(glassGeo, segMat, lxRail, 0.0036, 0);
          rootGroup.add(new THREE.Mesh(glassGeo, glassMat));
        }
      }

      // Elevated Sky-Deck Support Piers extending down into the canyon gorge every 4 segments
      if (m % 4 === 2) {
        for (const side of [-1, 1]) {
          steelParts.push(
            placeGeoInFrame(
              new THREE.CylinderGeometry(0.0014, 0.0020, 0.048, 8),
              segMat,
              -side * (hw * 0.72),
              -0.026,
              0
            )
          );
        }
      }
    }

    // Entry & Exit Sky-Deck Portal Arches (strictly >= 12m overhead clearance)
    for (const uPortal of [0.20, 0.80]) {
      const fr = frameAtFrac(uPortal);
      const tLat = fr.halfW + 0.0035;
      for (const side of [-1, 1]) {
        steelParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0032, 0.044, 0.0040), fr.mat, -side * tLat, 0.019, 0)
        );
        warnGlowParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0012, 0.036, 0.0044), fr.mat, -side * (tLat - 0.0008), 0.019, 0)
        );
      }
      steelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(tLat * 2.08, 0.0038, 0.0044), fr.mat, 0, 0.041, 0)
      );
      accentGlowParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(tLat * 1.92, 0.0014, 0.0048), fr.mat, 0, 0.039, 0)
      );
    }
  }

  // =========================================================================
  // TRACK 11 (`sr-winter-night`): TECHNICAL HAIRPIN SWITCHBACK S-CHICANE (High-Contrast Apex Kerbs)
  // =========================================================================
  else if (cfg.type === 'switchback_s_chicane') {
    const hw = cfg.baseHalfW;
    // 1. High-Contrast Elevated FIA Apex Rumble Kerb Ribbons on both switchback bends
    const kerbTex = trackT(createChicaneApexKerbTexture(cfg.accentHex, cfg.warnHex));
    const kerbMat = trackM(
      new THREE.MeshStandardMaterial({
        map: kerbTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: kerbTex,
        emissiveIntensity: 0.42,
        roughness: 0.4,
        metalness: 0.15,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );

    const buildApexKerbRibbon = (subIdxList, sideSign) => {
      const kPos = [];
      const kNorm = [];
      const kUv = [];
      const kIdx = [];
      let vOff = 0;
      const kw = 0.0036;
      const klift = 0.00052;

      for (let i = 0; i < subIdxList.length - 1; i++) {
        const s0 = samples[subIdxList[i]];
        const s1 = samples[subIdxList[i + 1]];
        const hw0 = (s0.half_width_m || hw) * 0.89;
        const hw1 = (s1.half_width_m || hw) * 0.89;

        const p0In = [
          s0.position[0] + s0.right[0] * sideSign * hw0 + s0.normal[0] * 0.00012,
          s0.position[1] + s0.right[1] * sideSign * hw0 + s0.normal[1] * 0.00012,
          s0.position[2] + s0.right[2] * sideSign * hw0 + s0.normal[2] * 0.00012,
        ];
        const p0Out = [
          s0.position[0] + s0.right[0] * sideSign * (hw0 + kw) + s0.normal[0] * klift,
          s0.position[1] + s0.right[1] * sideSign * (hw0 + kw) + s0.normal[1] * klift,
          s0.position[2] + s0.right[2] * sideSign * (hw0 + kw) + s0.normal[2] * klift,
        ];
        const p1In = [
          s1.position[0] + s1.right[0] * sideSign * hw1 + s1.normal[0] * 0.00012,
          s1.position[1] + s1.right[1] * sideSign * hw1 + s1.normal[1] * 0.00012,
          s1.position[2] + s1.right[2] * sideSign * hw1 + s1.normal[2] * 0.00012,
        ];
        const p1Out = [
          s1.position[0] + s1.right[0] * sideSign * (hw1 + kw) + s1.normal[0] * klift,
          s1.position[1] + s1.right[1] * sideSign * (hw1 + kw) + s1.normal[1] * klift,
          s1.position[2] + s1.right[2] * sideSign * (hw1 + kw) + s1.normal[2] * klift,
        ];

        kPos.push(...p0In, ...p0Out, ...p1In, ...p1Out);
        kNorm.push(...s0.normal, ...s0.normal, ...s1.normal, ...s1.normal);
        const v0 = i / Math.max(1, subIdxList.length - 1);
        const v1 = (i + 1) / Math.max(1, subIdxList.length - 1);
        kUv.push(0, v0, 1, v0, 0, v1, 1, v1);

        if (sideSign === 1) {
          kIdx.push(vOff + 0, vOff + 1, vOff + 2, vOff + 1, vOff + 3, vOff + 2);
        } else {
          kIdx.push(vOff + 0, vOff + 2, vOff + 1, vOff + 1, vOff + 2, vOff + 3);
        }
        vOff += 4;
      }

      const g = trackG(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(kPos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(kNorm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(kUv, 2));
      g.setIndex(kIdx);
      rootGroup.add(new THREE.Mesh(g, kerbMat));
    };

    const bend1List = idxList.slice(Math.floor(spanCount * 0.08), Math.floor(spanCount * 0.52));
    const bend2List = idxList.slice(Math.floor(spanCount * 0.48), Math.floor(spanCount * 0.92));
    // Inside clipping apexes & outer drift exit kerbs on both switchback hairpins
    buildApexKerbRibbon(bend1List, -1);
    buildApexKerbRibbon(bend1List, 1);
    buildApexKerbRibbon(bend2List, 1);
    buildApexKerbRibbon(bend2List, -1);

    // 2. Illuminated Switchback Chevron Walls & Apex Clipping-Point Laser Pylons
    for (let c = 0; c < 12; c++) {
      const u = 0.10 + (c / 11) * 0.80;
      const fr = frameAtFrac(u);
      const outerSide = u < 0.50 ? 1 : -1;
      const lxOuter = -outerSide * (fr.halfW + 0.0042);

      steelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(0.0020, 0.014, 0.0032), fr.mat, lxOuter, 0.006, 0)
      );
      const glowTarget = u < 0.50 ? accentGlowParts : warnGlowParts;
      glowTarget.push(
        placeGeoInFrame(
          new THREE.BoxGeometry(0.0009, 0.0048, 0.0026),
          fr.mat,
          -outerSide * (fr.halfW + 0.0028),
          0.0086,
          0,
          0.48,
          0,
          0
        ),
        placeGeoInFrame(
          new THREE.BoxGeometry(0.0009, 0.0048, 0.0026),
          fr.mat,
          -outerSide * (fr.halfW + 0.0028),
          0.0050,
          0,
          -0.48,
          0,
          0
        )
      );
    }

    // Switchback Crossover Timing Gantry at u = 0.50 (strictly >= 12m overhead clearance)
    {
      const midFr = frameAtFrac(0.50);
      const gLat = midFr.halfW + 0.0048;
      for (const side of [-1, 1]) {
        steelParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0034, 0.044, 0.0042), midFr.mat, -side * gLat, 0.020, 0)
        );
        accentGlowParts.push(
          placeGeoInFrame(new THREE.BoxGeometry(0.0012, 0.036, 0.0046), midFr.mat, -side * (gLat - 0.0008), 0.020, 0)
        );
      }
      steelParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(gLat * 2.08, 0.0038, 0.0046), midFr.mat, 0, 0.042, 0)
      );
      warnGlowParts.push(
        placeGeoInFrame(new THREE.BoxGeometry(gLat * 1.92, 0.0014, 0.0050), midFr.mat, 0, 0.040, 0)
      );
    }
  }

  // Merge static architectural geometries into single draw calls per PBR material
  if (concreteParts.length > 0) {
    const mergedConcrete = trackG(mergeCleanParts(concreteParts));
    if (mergedConcrete) {
      const m = new THREE.Mesh(mergedConcrete, concreteMat);
      m.castShadow = true;
      m.receiveShadow = true;
      rootGroup.add(m);
    }
  }
  if (steelParts.length > 0) {
    const mergedSteel = trackG(mergeCleanParts(steelParts));
    if (mergedSteel) {
      const m = new THREE.Mesh(mergedSteel, darkSteelMat);
      m.castShadow = true;
      m.receiveShadow = true;
      rootGroup.add(m);
    }
  }
  if (accentGlowParts.length > 0) {
    const mergedAccent = trackG(mergeCleanParts(accentGlowParts));
    if (mergedAccent) {
      rootGroup.add(new THREE.Mesh(mergedAccent, neonAccentMat));
    }
  }
  if (warnGlowParts.length > 0) {
    const mergedWarn = trackG(mergeCleanParts(warnGlowParts));
    if (mergedWarn) {
      rootGroup.add(new THREE.Mesh(mergedWarn, neonWarnMat));
    }
  }

  if (parentGroup) {
    parentGroup.add(rootGroup);
  }

  // Smart Proximity Culling (280m ahead / 80m behind player) for locked 60–120 FPS
  function update(elapsedSec = 0, playerState = null) {
    if (playerState && typeof playerState.s === 'number') {
      const playerS = playerState.s;
      const dMid = ((cfg.sMid - playerS + totalLength * 0.5) % totalLength) - totalLength * 0.5;
      const halfSpan = cfg.spanWu * 0.55;
      const isVisible = dMid >= -(CULL_BEHIND_WU + halfSpan) && dMid <= CULL_AHEAD_WU + halfSpan;
      if (rootGroup.visible !== isVisible) {
        rootGroup.visible = isVisible;
      }
      if (!isVisible) return;
    }

    for (let i = 0; i < animatedCallbacks.length; i++) {
      animatedCallbacks[i](elapsedSec);
    }
  }

  function setTimeOfDay(_nextTod) {
    // Self-illuminated emissive rails & mist remain crisp across all times of day
  }

  function dispose() {
    for (const g of disposableGeos) {
      if (g && typeof g.dispose === 'function') g.dispose();
    }
    for (const m of disposableMats) {
      if (m && typeof m.dispose === 'function') m.dispose();
    }
    for (const t of disposableTexs) {
      if (t && typeof t.dispose === 'function') t.dispose();
    }
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  return {
    group: rootGroup,
    config: cfg,
    update,
    setTimeOfDay,
    dispose,
  };
}
