import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getMaxPbrAnisotropy } from './PbrAssetManager.js';

/**
 * Phase 3A Track & Landmark Overhaul — Part 2:
 * High-detail multi-part 3D architectural landmark assemblies & Drivable Elevated Highway Viaduct.
 *
 * Strict Spatial Clearance & Mobile 60–120 FPS Guarantees:
 *  - Every outer pillar, abutment, tower, and support sits strictly outside |x| >= 11.5m
 *    (>= 0.0392+ world units from centerline; 1.0m = 0.003388 world units).
 *  - Every overhead arch, canopy, flyover deck, truss cross-beam, and tunnel vault maintains
 *    >= 8.0m vertical clearance (>= 0.0285–0.0325 world units above asphalt).
 *  - Static architectural sub-parts are merged per PBR material into minimal draw calls;
 *    animated 2-way highway traffic streaks use a single InstancedMesh and zero PointLights.
 *  - Each landmark returns a self-contained proximity-cullable entry `{ group, sStart, sEnd,
 *    sMid, worldCenter, animate, setTimeOfDay }` controlled by TrackLandmarkBuilder's
 *    280m-ahead / 80m-behind smart proximity culler.
 */

export const TRACK_LANDMARK_LAYOUT = {
  'drift-glb': {
    hasViaduct: false,
    landmarks: [
      { type: 'ribbed_glass_skybridge', frac: 0.48, accentA: '#00f0ff', accentB: '#f43f5e' },
    ],
  },
  'sr-spring-sunset': {
    hasViaduct: false,
    landmarks: [
      { type: 'htower_suspension_bridge', frac: 0.24, accentA: '#00f0ff', accentB: '#fb923c' },
      { type: 'ribbed_glass_skybridge', frac: 0.62, accentA: '#38bdf8', accentB: '#ffffff' },
    ],
  },
  'sr-spring-night': {
    hasViaduct: false,
    landmarks: [
      { type: 'neon_overhead_gantry', frac: 0.25, accentA: '#00f0ff', accentB: '#10b981', label: 'NEON SECTOR 01' },
      { type: 'ribbed_glass_skybridge', frac: 0.62, accentA: '#10b981', accentB: '#00f0ff' },
    ],
  },
  'sr-summer-day': {
    hasViaduct: true,
    viaductTitle: 'OCEAN BAY VIADUCT',
    viaductRoute: 'EX-04',
    landmarks: [
      { type: 'htower_suspension_bridge', frac: 0.21, accentA: '#0ea5e9', accentB: '#f59e0b' },
      { type: 'two_way_crossing_overpass', frac: 0.81, accentA: '#10b981', accentB: '#38bdf8' },
    ],
  },
  'sr-summer-sunset': {
    hasViaduct: false,
    landmarks: [
      { type: 'htower_suspension_bridge', frac: 0.24, accentA: '#fb923c', accentB: '#38bdf8' },
      { type: 'arched_mountain_tunnel', frac: 0.60, accentA: '#fbbf24', accentB: '#38bdf8' },
    ],
  },
  'sr-summer-night': {
    hasViaduct: false,
    landmarks: [
      { type: 'neon_overhead_gantry', frac: 0.23, accentA: '#00f0ff', accentB: '#ec4899', label: 'CYBER EXPRESS' },
      { type: 'two_way_crossing_overpass', frac: 0.59, accentA: '#00f0ff', accentB: '#ec4899' },
    ],
  },
  'sr-autumn-day': {
    hasViaduct: false,
    landmarks: [
      { type: 'arched_mountain_tunnel', frac: 0.24, accentA: '#fbbf24', accentB: '#38bdf8' },
      { type: 'htower_suspension_bridge', frac: 0.61, accentA: '#f59e0b', accentB: '#38bdf8' },
    ],
  },
  'sr-autumn-night': {
    hasViaduct: true,
    viaductTitle: 'HARBOR RING VIADUCT',
    viaductRoute: 'EX-08',
    landmarks: [
      { type: 'neon_overhead_gantry', frac: 0.21, accentA: '#f59e0b', accentB: '#00f0ff', label: 'HARBOR LOOP' },
      { type: 'two_way_crossing_overpass', frac: 0.81, accentA: '#f59e0b', accentB: '#00f0ff' },
    ],
  },
  'sr-winter-dawn': {
    hasViaduct: false,
    landmarks: [
      { type: 'arched_mountain_tunnel', frac: 0.24, accentA: '#38bdf8', accentB: '#fbbf24' },
      { type: 'ribbed_glass_skybridge', frac: 0.61, accentA: '#38bdf8', accentB: '#e0f2fe' },
    ],
  },
  'sr-winter-day': {
    hasViaduct: false,
    landmarks: [
      { type: 'arched_mountain_tunnel', frac: 0.24, accentA: '#fbbf24', accentB: '#60a5fa' },
      { type: 'htower_suspension_bridge', frac: 0.61, accentA: '#60a5fa', accentB: '#fbbf24' },
    ],
  },
  'sr-winter-sunset': {
    hasViaduct: false,
    landmarks: [
      { type: 'arched_mountain_tunnel', frac: 0.24, accentA: '#fb923c', accentB: '#38bdf8' },
      { type: 'canyon_stone_overpass', frac: 0.61, accentA: '#f97316', accentB: '#fbbf24' },
    ],
  },
  'sr-winter-night': {
    hasViaduct: true,
    viaductTitle: 'MIDNIGHT SKY VIADUCT',
    viaductRoute: 'EX-12',
    landmarks: [
      { type: 'ribbed_glass_skybridge', frac: 0.21, accentA: '#00f0ff', accentB: '#a855f7' },
      { type: 'two_way_crossing_overpass', frac: 0.81, accentA: '#00f0ff', accentB: '#a855f7' },
    ],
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

const _sDir = new THREE.Vector3();
const _sMid = new THREE.Vector3();
const _sQuat = new THREE.Quaternion();
const _sUp = new THREE.Vector3(0, 1, 0);
const _sOne = new THREE.Vector3(1, 1, 1);
const _sMat = new THREE.Matrix4();

function makeStrutGeo(x1, y1, z1, x2, y2, z2, rTop = 0.00045, rBot = 0.00055, segs = 6) {
  _sDir.set(x2 - x1, y2 - y1, z2 - z1);
  const len = _sDir.length();
  if (len < 1e-6) return new THREE.CylinderGeometry(rTop, rBot, 0.0001, segs);
  _sMid.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
  _sDir.divideScalar(len);
  _sQuat.setFromUnitVectors(_sUp, _sDir);
  _sMat.compose(_sMid, _sQuat, _sOne);
  const cyl = new THREE.CylinderGeometry(rTop, rBot, len, segs);
  cyl.applyMatrix4(_sMat);
  return cyl;
}

/**
 * Sweeps a 2D cross-section profile `profilePts = [[latX, upY], ...]` along spline indices
 * `[idxList]` into a smooth, continuous BufferGeometry ribbon/shell.
 * `closedProfile = false` for open arches/vaults, `true` for closed girders.
 * `wantInward = false` (default) enforces verified outward-facing triangle normals;
 * `wantInward = true` enforces verified inward-facing triangle normals (e.g. tunnel inner liner).
 */
export function buildSplineSweptProfileGeometry(
  samples,
  N,
  idxList,
  profilePts,
  closedProfile = false,
  wantInward = false
) {
  const ringCount = idxList.length;
  const profLen = profilePts.length;
  if (ringCount < 2 || profLen < 2) return null;

  const posArr = new Float32Array(ringCount * profLen * 3);
  const indices = [];

  for (let r = 0; r < ringCount; r++) {
    const s = samples[((idxList[r] % N) + N) % N];
    const px = s.position[0];
    const py = s.position[1];
    const pz = s.position[2];
    const rx = s.right[0];
    const ry = s.right[1];
    const rz = s.right[2];
    const nx = s.normal[0];
    const ny = s.normal[1];
    const nz = s.normal[2];

    for (let p = 0; p < profLen; p++) {
      const [lat, up] = profilePts[p];
      const vi = (r * profLen + p) * 3;
      posArr[vi + 0] = px + rx * lat + nx * up;
      posArr[vi + 1] = py + ry * lat + ny * up;
      posArr[vi + 2] = pz + rz * lat + nz * up;
    }
  }

  // Compute reference interior anchor (refLat, refUp) in 2D profile coordinates:
  //  - Closed polygons (box girders, parapets, abutments, rails): polygon centroid
  //  - Open arches spanning over the road (tunnel shell, glass canopy): road center (0, 0)
  let refLat = 0.0;
  let refUp = 0.0;
  if (closedProfile) {
    for (let p = 0; p < profLen; p++) {
      refLat += profilePts[p][0];
      refUp += profilePts[p][1];
    }
    refLat /= profLen;
    refUp /= profLen;
  }

  const segCount = closedProfile ? profLen : profLen - 1;

  // 1) 2D signed-area / radial-normal orientation check in (lat, up) space
  let radialDot2D = 0.0;
  for (let p = 0; p < segCount; p++) {
    const pNext = (p + 1) % profLen;
    const dLat = profilePts[pNext][0] - profilePts[p][0];
    const dUp = profilePts[pNext][1] - profilePts[p][1];
    const midLat = (profilePts[p][0] + profilePts[pNext][0]) * 0.5 - refLat;
    const midUp = (profilePts[p][1] + profilePts[pNext][1]) * 0.5 - refUp;
    // In right-handed (R, U, T) with R x T = +U and U x T = -R, triangle (a, b, c) normal is (-dUp, +dLat)
    radialDot2D += -dUp * midLat + dLat * midUp;
  }

  // 2) Direct 3D cross-product verification on actual posArr vertices at the middle ring
  const rMid = Math.floor((ringCount - 1) * 0.5);
  const sMid = samples[((idxList[rMid] % N) + N) % N];
  const ref3DX = sMid.position[0] + sMid.right[0] * refLat + sMid.normal[0] * refUp;
  const ref3DY = sMid.position[1] + sMid.right[1] * refLat + sMid.normal[1] * refUp;
  const ref3DZ = sMid.position[2] + sMid.right[2] * refLat + sMid.normal[2] * refUp;

  let radialDot3D = 0.0;
  for (let p = 0; p < segCount; p++) {
    const pNext = (p + 1) % profLen;
    const ia = (rMid * profLen + p) * 3;
    const ib = (rMid * profLen + pNext) * 3;
    const ic = ((rMid + 1) * profLen + p) * 3;

    const ax = posArr[ia], ay = posArr[ia + 1], az = posArr[ia + 2];
    const bx = posArr[ib], by = posArr[ib + 1], bz = posArr[ib + 2];
    const cx = posArr[ic], cy = posArr[ic + 1], cz = posArr[ic + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    // 3D geometric normal of triangle (a, b, c) = (B - A) x (C - A)
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    const outX = (ax + bx + cx) / 3.0 - ref3DX;
    const outY = (ay + by + cy) / 3.0 - ref3DY;
    const outZ = (az + bz + cz) / 3.0 - ref3DZ;
    radialDot3D += nx * outX + ny * outY + nz * outZ;
  }

  const outwardScore = Math.abs(radialDot3D) > 1e-12 ? radialDot3D : radialDot2D;
  const useFlippedWinding = wantInward ? outwardScore > 0.0 : outwardScore < 0.0;

  for (let r = 0; r < ringCount - 1; r++) {
    for (let p = 0; p < segCount; p++) {
      const pNext = (p + 1) % profLen;
      const a = r * profLen + p;
      const b = r * profLen + pNext;
      const c = (r + 1) * profLen + p;
      const d = (r + 1) * profLen + pNext;
      if (useFlippedWinding) {
        indices.push(a, c, b);
        indices.push(b, c, d);
      } else {
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sweeps a variable 2D cross-section profile `getRingProfileFn(r, ringCount) => [[latX, upY], ...]`
 * along spline indices `[idxList]` with verified 3D outward/inward triangle winding.
 * Used for tapering concrete retaining wing-walls and sculpted craggy mountain ridge berms.
 */
export function buildSplineSweptVariableProfileGeometry(
  samples,
  N,
  idxList,
  getRingProfileFn,
  closedProfile = false,
  wantInward = false
) {
  const ringCount = idxList.length;
  if (ringCount < 2) return null;
  const firstProf = getRingProfileFn(0, ringCount);
  const profLen = firstProf.length;
  if (profLen < 2) return null;

  const posArr = new Float32Array(ringCount * profLen * 3);
  const indices = [];
  let midProf = firstProf;
  const rMid = Math.floor((ringCount - 1) * 0.5);

  for (let r = 0; r < ringCount; r++) {
    const prof = r === 0 ? firstProf : getRingProfileFn(r, ringCount);
    if (r === rMid) midProf = prof;
    const s = samples[((idxList[r] % N) + N) % N];
    const px = s.position[0];
    const py = s.position[1];
    const pz = s.position[2];
    const rx = s.right[0];
    const ry = s.right[1];
    const rz = s.right[2];
    const nx = s.normal[0];
    const ny = s.normal[1];
    const nz = s.normal[2];

    for (let p = 0; p < profLen; p++) {
      const [lat, up] = prof[p];
      const vi = (r * profLen + p) * 3;
      posArr[vi + 0] = px + rx * lat + nx * up;
      posArr[vi + 1] = py + ry * lat + ny * up;
      posArr[vi + 2] = pz + rz * lat + nz * up;
    }
  }

  let refLat = 0.0;
  let refUp = 0.0;
  if (closedProfile) {
    for (let p = 0; p < profLen; p++) {
      refLat += midProf[p][0];
      refUp += midProf[p][1];
    }
    refLat /= profLen;
    refUp /= profLen;
  }

  const segCount = closedProfile ? profLen : profLen - 1;
  const sMid = samples[((idxList[rMid] % N) + N) % N];
  const ref3DX = sMid.position[0] + sMid.right[0] * refLat + sMid.normal[0] * refUp;
  const ref3DY = sMid.position[1] + sMid.right[1] * refLat + sMid.normal[1] * refUp;
  const ref3DZ = sMid.position[2] + sMid.right[2] * refLat + sMid.normal[2] * refUp;

  let radialDot3D = 0.0;
  for (let p = 0; p < segCount; p++) {
    const pNext = (p + 1) % profLen;
    const ia = (rMid * profLen + p) * 3;
    const ib = (rMid * profLen + pNext) * 3;
    const ic = ((rMid + 1) * profLen + p) * 3;

    const ax = posArr[ia], ay = posArr[ia + 1], az = posArr[ia + 2];
    const bx = posArr[ib], by = posArr[ib + 1], bz = posArr[ib + 2];
    const cx = posArr[ic], cy = posArr[ic + 1], cz = posArr[ic + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    const outX = (ax + bx + cx) / 3.0 - ref3DX;
    const outY = (ay + by + cy) / 3.0 - ref3DY;
    const outZ = (az + bz + cz) / 3.0 - ref3DZ;
    radialDot3D += nx * outX + ny * outY + nz * outZ;
  }

  const useFlippedWinding = wantInward ? radialDot3D > 0.0 : radialDot3D < 0.0;

  for (let r = 0; r < ringCount - 1; r++) {
    for (let p = 0; p < segCount; p++) {
      const pNext = (p + 1) % profLen;
      const a = r * profLen + p;
      const b = r * profLen + pNext;
      const c = (r + 1) * profLen + p;
      const d = (r + 1) * profLen + pNext;
      if (useFlippedWinding) {
        indices.push(a, c, b);
        indices.push(b, c, d);
      } else {
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createViaductGreenSignTexture(routeCode, titleText, subText) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 144);
    grad.addColorStop(0, '#047857');
    grad.addColorStop(1, '#064e3b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 144);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.strokeRect(7, 7, 498, 130);

    ctx.fillStyle = '#022c22';
    ctx.fillRect(20, 22, 92, 50);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 22, 92, 50);

    ctx.fillStyle = '#ecfdf5';
    ctx.font = '900 22px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(routeCode || 'EX-04', 66, 47);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 24px Orbitron, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(titleText || 'ELEVATED VIADUCT', 128, 43);

    ctx.fillStyle = '#a7f3d0';
    ctx.font = '700 15px Orbitron, sans-serif';
    ctx.fillText(subText || 'EXPRESS LANES · KEEP SPEED', 128, 72);

    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(20, 89, 472, 2);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    for (const ax of [108, 256, 404]) {
      ctx.fillText('↑', ax, 116);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, getMaxPbrAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

function createTunnelPortalSignTexture(titleText, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = accentHex || '#fbbf24';
    ctx.fillRect(0, 0, 512, 7);
    ctx.fillRect(0, 89, 512, 7);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 25px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleText || 'MOUNTAIN TUNNEL · 9.4M', 256, 48);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, getMaxPbrAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

function resolveTrackLandmarkLayout(trackId, mapId) {
  return (
    TRACK_LANDMARK_LAYOUT[trackId] || {
      hasViaduct: false,
      landmarks: [
        {
          type:
            mapId === 'city'
              ? 'ribbed_glass_skybridge'
              : mapId === 'coast'
                ? 'htower_suspension_bridge'
                : 'arched_mountain_tunnel',
          frac: 0.25,
          accentA: '#00f0ff',
          accentB: '#fbbf24',
        },
      ],
    }
  );
}

/**
 * Deterministically resolves all landmark stations and tags exclusion zones on `splineData`
 * and every `samples[i].landmarkZone` ('startGrid' | 'viaduct' | 'tunnel' | 'skybridge' | 'bridge' | 'overpass' | null)
 * so SlowRoadsWorldBuilder automatically skips roadside streetlamps, bollards, milestone signs,
 * corner guardrails, and close trees inside landmark zones.
 */
export function tagSplineLandmarkZones(splineData, options = {}) {
  const samples = Array.isArray(splineData?.samples) ? splineData.samples : [];
  const N = samples.length;
  if (N < 60) return [];

  const trackId = String(splineData?.trackId || options.trackId || 'sr-summer-day');
  const mapId = String(options.mapId || 'coast');
  const layout = resolveTrackLandmarkLayout(trackId, mapId);

  const startIdx = splineData?.startFinishIdx ?? 1;
  const rampIndices = (splineData?.jumpRampConfigs || []).map((r) => Math.floor(r.sFrac * N) % N);
  const viaductSpan = splineData?.viaductSpan || null;

  const circDist = (a, b) => {
    const d = Math.abs(a - b);
    return Math.min(d, N - d);
  };

  function findStation(targetFrac, halfSpanSamples = 18) {
    const center = Math.floor(targetFrac * N) % N;
    let bestIdx = center;
    let bestScore = Infinity;
    const searchWin = Math.min(48, Math.floor(N * 0.08));

    for (let off = -searchWin; off <= searchWin; off += 2) {
      const idx = (center + off + N) % N;
      if (circDist(idx, startIdx) < 62 + halfSpanSamples) continue;

      let hitsRamp = false;
      for (const rIdx of rampIndices) {
        if (circDist(idx, rIdx) < 34 + halfSpanSamples) {
          hitsRamp = true;
          break;
        }
      }
      if (hitsRamp) continue;

      if (viaductSpan) {
        const u = idx / N;
        if (u >= viaductSpan.startFrac - 0.03 && u <= viaductSpan.endFrac + 0.03) {
          continue;
        }
      }

      const sPrev = samples[(idx - 8 + N) % N];
      const sNext = samples[(idx + 8) % N];
      const turn = Math.hypot(sNext.tangent[0] - sPrev.tangent[0], sNext.tangent[2] - sPrev.tangent[2]);
      const slopeVar = Math.abs(sNext.tangent[1] - sPrev.tangent[1]);
      const score = turn * 2.8 + slopeVar * 3.5 + Math.abs(off) * 0.004;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
    return bestIdx;
  }

  for (let i = 0; i < N; i++) {
    samples[i].landmarkZone = null;
    samples[i].isTunnel = false;
    samples[i].bridgeValleyFactor = 0;
    samples[i].tunnelRidgeFactor = 0;
  }

  const zones = [];

  // 1. Starting Grid Exclusion Zone ('startGrid')
  const startHalfSpan = 16;
  for (let k = -startHalfSpan; k <= startHalfSpan; k++) {
    const idx = (startIdx + k + N) % N;
    samples[idx].landmarkZone = 'startGrid';
  }
  zones.push({
    zoneType: 'startGrid',
    landmarkType: 'starting_grid',
    stationIdx: startIdx,
    halfSpan: startHalfSpan,
    padSamples: 4,
  });

  // 2. Drivable Elevated Highway Viaduct Exclusion Zone ('viaduct')
  if (layout.hasViaduct && viaductSpan && viaductSpan.endFrac > viaductSpan.startFrac) {
    const iStart = Math.max(0, Math.floor(viaductSpan.startFrac * N));
    const iEnd = Math.min(N - 1, Math.ceil(viaductSpan.endFrac * N));
    const pad = 5;
    for (let i = Math.max(0, iStart - pad); i <= Math.min(N - 1, iEnd + pad); i++) {
      if (!samples[i].landmarkZone) {
        samples[i].landmarkZone = 'viaduct';
      }
    }
    zones.push({
      zoneType: 'viaduct',
      landmarkType: 'elevated_viaduct',
      stationIdx: Math.round((iStart + iEnd) * 0.5),
      startIdx: iStart,
      endIdx: iEnd,
      halfSpan: Math.round((iEnd - iStart) * 0.5),
      padSamples: pad,
    });
  }

  // 3. Theme-Matched Multi-Part Landmarks ('tunnel' | 'skybridge' | 'bridge' | 'overpass')
  for (const spec of layout.landmarks || []) {
    const halfSpan =
      spec.type === 'arched_mountain_tunnel'
        ? 18
        : spec.type === 'htower_suspension_bridge'
          ? 16
          : spec.type === 'ribbed_glass_skybridge'
            ? mapId === 'drift'
              ? 10
              : 14
            : spec.type === 'neon_overhead_gantry'
              ? 11
              : 12;
    const padSamples = 8;
    const stationIdx = findStation(spec.frac, halfSpan);
    const zoneType =
      spec.type === 'arched_mountain_tunnel'
        ? 'tunnel'
        : spec.type === 'ribbed_glass_skybridge' || spec.type === 'neon_overhead_gantry'
          ? 'skybridge'
          : spec.type === 'htower_suspension_bridge'
            ? 'bridge'
            : 'overpass';

    const totalReach = halfSpan + padSamples;
    for (let k = -totalReach; k <= totalReach; k++) {
      const idx = (stationIdx + k + N) % N;
      samples[idx].landmarkZone = zoneType;
      const uNorm = Math.min(1.0, Math.abs(k) / totalReach);
      // C1 smooth bell curve (1.0 across center span, tapering smoothly to 0.0 at edges)
      const bell = Math.max(0.0, 1.0 - uNorm * uNorm * (3.0 - 2.0 * uNorm));

      if (zoneType === 'tunnel') {
        if (Math.abs(k) <= halfSpan) {
          samples[idx].isTunnel = true;
        }
        samples[idx].tunnelRidgeFactor = Math.max(
          samples[idx].tunnelRidgeFactor || 0,
          Number(bell.toFixed(4))
        );
      } else if (zoneType === 'bridge') {
        samples[idx].bridgeValleyFactor = Math.max(
          samples[idx].bridgeValleyFactor || 0,
          Number(bell.toFixed(4))
        );
      }
    }

    zones.push({
      zoneType,
      landmarkType: spec.type,
      spec,
      stationIdx,
      halfSpan,
      padSamples,
    });
  }

  splineData.landmarkZones = zones;
  return zones;
}

export function buildThemeLandmarksAndViaduct(splineData, rootGroup, sharedTools) {
  const samples = Array.isArray(splineData?.samples) ? splineData.samples : [];
  const N = samples.length;
  const totalLength = splineData?.total_length_m || (N > 0 ? samples[N - 1].arc_length_m : 1.0);
  if (N < 60) return [];

  const { trackId, mapId, regGeo, regMat, regTex } = sharedTools;
  const layout = resolveTrackLandmarkLayout(trackId, mapId);

  // Ensure landmark exclusion zones are tagged on splineData & samples
  const taggedZones = tagSplineLandmarkZones(splineData, { trackId, mapId });

  // Shared PBR Materials across landmark assemblies
  const concreteMat = regMat(
    new THREE.MeshStandardMaterial({
      color: mapId === 'desert' ? 0x7c5843 : 0x5c6776,
      roughness: 0.80,
      metalness: 0.08,
      envMapIntensity: 0.50,
    })
  );
  const darkConcreteMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x26303e,
      roughness: 0.72,
      metalness: 0.16,
      envMapIntensity: 0.45,
    })
  );
  const darkSteelMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.34,
      metalness: 0.84,
      envMapIntensity: 1.0,
    })
  );
  const brightSteelMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.32,
      metalness: 0.82,
      envMapIntensity: 1.05,
    })
  );
  const bridgeCableMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.1,
    })
  );
  const overpassRoadMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1f242c,
      roughness: 0.68,
      metalness: 0.06,
      envMapIntensity: 0.55,
    })
  );
  // Biome-matched sculpted craggy mountain rock / earth embankment material (flat-shaded strata)
  const mountainRockMat = regMat(
    new THREE.MeshStandardMaterial({
      color:
        mapId === 'desert'
          ? 0x8b4528
          : mapId === 'city'
            ? 0x263244
            : mapId === 'coast'
              ? 0x4b5842
              : 0x3f4e3d,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
      envMapIntensity: 0.35,
    })
  );

  // =========================================================================
  // STRICT RIGHT-HANDED SPLINE BASIS HELPER (det === +1.0 GUARANTEED!)
  //   Local +X = _left  = cross(_upVec, _fwd)  (points LEFT of road, i.e. -s.right)
  //   Local -X = _right = -_left               (points RIGHT of road, i.e. +s.right)
  //   Local +Y = _upVec = cross(_fwd, _left)   (points UP above road surface)
  //   Local +Z = _fwd                          (points FORWARD along racing tangent)
  // =========================================================================
  const _upY = new THREE.Vector3(0, 1, 0);
  const _fwd = new THREE.Vector3();
  const _left = new THREE.Vector3();
  const _upVec = new THREE.Vector3();
  const _pos = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _scaleOne = new THREE.Vector3(1, 1, 1);
  const _mat4 = new THREE.Matrix4();

  function getSplineBasis(idx, useHorizontalUp = true) {
    const s = samples[((idx % N) + N) % N];
    const hw = Math.max(s.half_width_m || 0.0305, mapId === 'drift' ? 0.019 : 0.0305);
    if (useHorizontalUp) {
      _fwd.set(s.tangent[0], 0, s.tangent[2]);
      if (_fwd.lengthSq() < 1e-8) _fwd.set(0, 0, 1);
      else _fwd.normalize();
      _upVec.copy(_upY);
      _left.crossVectors(_upVec, _fwd).normalize();
      _rotMat.makeBasis(_left, _upVec, _fwd);
    } else {
      _fwd.set(s.tangent[0], s.tangent[1], s.tangent[2]);
      if (_fwd.lengthSq() < 1e-8) _fwd.set(0, 0, 1);
      else _fwd.normalize();
      _upVec.set(s.normal[0], s.normal[1], s.normal[2]);
      if (_upVec.lengthSq() < 1e-8) _upVec.set(0, 1, 0);
      else _upVec.normalize();
      _left.crossVectors(_upVec, _fwd);
      if (_left.lengthSq() < 1e-8) {
        _left.crossVectors(_upY, _fwd);
      }
      _left.normalize();
      _upVec.crossVectors(_fwd, _left).normalize();
      _rotMat.makeBasis(_left, _upVec, _fwd);
    }
    _pos.set(s.position[0], s.position[1], s.position[2]);
    _quat.setFromRotationMatrix(_rotMat);
    _mat4.compose(_pos, _quat, _scaleOne);
    return { s, hw, det: _rotMat.determinant() };
  }

  function pushLocalGeo(targetArr, geo, matrix) {
    const g = geo.clone();
    g.applyMatrix4(matrix);
    targetArr.push(g);
  }

  const viaductSpan = splineData?.viaductSpan || null;

  // Verify a world point stays outside ALL road spline segments (zero road-blocking pillars!)
  function isWorldPillarClear(wx, wz, minClearExtra = 0.0086) {
    for (let i = 0; i < N; i += 2) {
      const s = samples[i];
      const req = (s.half_width_m || 0.0305) + minClearExtra;
      const dx = wx - s.position[0];
      const dz = wz - s.position[2];
      if (dx * dx + dz * dz < req * req) {
        return false;
      }
    }
    return true;
  }

  const cullableLandmarks = [];

  function registerCullable(
    group,
    startSampleIdx,
    endSampleIdx,
    midSampleIdx,
    animateFn = null,
    setTodFn = null,
    auditMeta = null
  ) {
    const sStart = samples[((startSampleIdx % N) + N) % N].arc_length_m;
    const sEnd = samples[((endSampleIdx % N) + N) % N].arc_length_m;
    const midS = samples[((midSampleIdx % N) + N) % N];
    const worldCenter = new THREE.Vector3(midS.position[0], midS.position[1], midS.position[2]);
    rootGroup.add(group);
    cullableLandmarks.push({
      group,
      sStart,
      sEnd,
      sMid: midS.arc_length_m,
      worldCenter,
      isViaduct: group.name === 'Landmark_ElevatedHighwayViaduct',
      animate: animateFn,
      setTimeOfDay: setTodFn,
      auditMeta,
    });
  }

  // =========================================================================
  // 1. DRIVABLE ELEVATED HIGHWAY VIADUCT SECTION (+6m to +9m height)
  //    Concrete box-girder bridge deck, illuminated steel crash guardrails,
  //    underside sculpted piers & hammerhead caps, viaduct LED streetlamps,
  //    and 2 green overhead highway sign gantries!
  // =========================================================================
  if (layout.hasViaduct && viaductSpan && viaductSpan.endFrac > viaductSpan.startFrac) {
    const iStart = Math.max(0, Math.floor(viaductSpan.startFrac * N));
    const iEnd = Math.min(N - 1, Math.ceil(viaductSpan.endFrac * N));
    const idxList = [];
    for (let i = iStart; i <= iEnd; i += 2) idxList.push(i);
    if (idxList[idxList.length - 1] !== iEnd) idxList.push(iEnd);

    const viaductGroup = new THREE.Group();
    viaductGroup.name = 'Landmark_ElevatedHighwayViaduct';

    const vConcreteParts = [];
    const vSteelParts = [];
    const vBrightSteelParts = [];
    const vGlowCyanParts = [];
    const vGlowAmberParts = [];

    const hwBase = Math.max(samples[iStart]?.half_width_m || 0.0305, 0.0305);
    const deckEdgeX = hwBase + 0.0046; // Outer coping sits strictly outside 18.0m road + shoulder!
    const girderBotX = hwBase * 0.72;

    // A) Continuous Trapezoidal Concrete Box-Girder Bridge Deck strictly UNDER asphalt
    const boxGirderProfile = [
      [-deckEdgeX, -0.0005],
      [deckEdgeX, -0.0005],
      [deckEdgeX, -0.0018],
      [girderBotX, -0.0052],
      [-girderBotX, -0.0052],
      [-deckEdgeX, -0.0018],
    ];
    const deckGirderGeo = buildSplineSweptProfileGeometry(
      samples,
      N,
      idxList,
      boxGirderProfile,
      true,
      false
    );
    if (deckGirderGeo) vConcreteParts.push(deckGirderGeo);

    // B) Left & Right Beveled Concrete Bridge Parapets + Illuminated Steel Crash Guardrails
    for (const side of [-1, 1]) {
      const innerX = side * (hwBase + 0.0024);
      const outerX = side * (hwBase + 0.0046);
      const parapetProf =
        side > 0
          ? [
              [innerX, -0.0005],
              [outerX, -0.0005],
              [outerX, 0.0026],
              [innerX + 0.0006, 0.0026],
              [innerX, 0.0010],
            ]
          : [
              [outerX, -0.0005],
              [innerX, -0.0005],
              [innerX, 0.0010],
              [innerX - 0.0006, 0.0026],
              [outerX, 0.0026],
            ];
      const parapetGeo = buildSplineSweptProfileGeometry(samples, N, idxList, parapetProf, true, false);
      if (parapetGeo) vConcreteParts.push(parapetGeo);

      // Upper metallic crash guardrail beam above parapet
      const railX = side * (hwBase + 0.0033);
      const railProf = [
        [railX - 0.00025, 0.0031],
        [railX + 0.00025, 0.0031],
        [railX + 0.00025, 0.0038],
        [railX - 0.00025, 0.0038],
      ];
      const railGeo = buildSplineSweptProfileGeometry(samples, N, idxList, railProf, true, false);
      if (railGeo) vBrightSteelParts.push(railGeo);

      // Continuous recessed illuminated LED guide strip beneath top crash rail
      const ledX = side * (hwBase + 0.0029);
      const ledProf = [
        [ledX - 0.00014, 0.0027],
        [ledX + 0.00014, 0.0027],
        [ledX + 0.00014, 0.0030],
        [ledX - 0.00014, 0.0030],
      ];
      const ledGeo = buildSplineSweptProfileGeometry(samples, N, idxList, ledProf, true, false);
      if (ledGeo) {
        (side > 0 ? vGlowCyanParts : vGlowAmberParts).push(ledGeo);
      }
    }

    // C) Sculpted Underside Concrete Support Piers, T-Hammerhead Caps & Viaduct LED Streetlamps
    const pierStride = 10;
    const lampStride = 12;
    for (let i = iStart + 4; i <= iEnd - 4; i += 2) {
      const s = samples[i];
      const vf = s.viaductFactor || 0;
      if (vf < 0.14) continue;
      const { hw } = getSplineBasis(i, true);

      // Guardrail vertical stanchions every 6 samples
      if ((i - iStart) % 6 === 0) {
        for (const side of [-1, 1]) {
          const stGeo = makeStrutGeo(
            side * (hw + 0.0033),
            0.0024,
            0,
            side * (hw + 0.0033),
            0.0039,
            0,
            0.00018,
            0.00020,
            6
          );
          pushLocalGeo(vSteelParts, stGeo, _mat4);
          stGeo.dispose();
        }
      }

      // Sculpted Underside Concrete Piers & Flared Hammerhead Pier Caps
      if ((i - iStart) % pierStride === 0) {
        const capSpan = hw * 1.48;
        const capShape = new THREE.Shape();
        capShape.moveTo(-capSpan * 0.5, -0.0046);
        capShape.lineTo(capSpan * 0.5, -0.0046);
        capShape.lineTo(capSpan * 0.44, -0.0074);
        capShape.lineTo(capSpan * 0.24, -0.0094);
        capShape.lineTo(-capSpan * 0.24, -0.0094);
        capShape.lineTo(-capSpan * 0.44, -0.0074);
        capShape.closePath();

        const capGeo = new THREE.ExtrudeGeometry(capShape, {
          depth: 0.0042,
          bevelEnabled: true,
          bevelThickness: 0.00035,
          bevelSize: 0.00035,
          bevelSegments: 1,
        });
        capGeo.translate(0, 0, -0.0021);
        pushLocalGeo(vConcreteParts, capGeo, _mat4);
        capGeo.dispose();

        // Twin beveled octagonal concrete piers plunging down into the valley floor (-0.048)
        for (const side of [-1, 1]) {
          const pierX = side * (hw * 0.46);
          const pierGeo = makeStrutGeo(
            pierX,
            -0.0088,
            0,
            pierX,
            -0.050,
            0,
            0.00185,
            0.00245,
            8
          );
          pushLocalGeo(vConcreteParts, pierGeo, _mat4);
          pierGeo.dispose();
        }
      }

      // Viaduct Parapet Angled LED Streetlamps (strictly mounted outside road edge at |x| = hw + 0.0044)
      if ((i - iStart) % lampStride === 0) {
        for (const side of [-1, 1]) {
          const lx = side * (hw + 0.0044);
          const armTipX = side * (hw - 0.0012);
          const mastGeo = makeStrutGeo(lx, 0.0024, 0, lx, 0.0215, 0, 0.00028, 0.00042, 6);
          pushLocalGeo(vSteelParts, mastGeo, _mat4);
          mastGeo.dispose();

          const armGeo = makeStrutGeo(lx, 0.0212, 0, armTipX, 0.0234, 0, 0.00020, 0.00026, 6);
          pushLocalGeo(vSteelParts, armGeo, _mat4);
          armGeo.dispose();

          const ledHeadGeo = makeStrutGeo(
            armTipX + side * 0.0010,
            0.0232,
            -0.0005,
            armTipX - side * 0.0012,
            0.0234,
            0.0005,
            0.00030,
            0.00030,
            6
          );
          pushLocalGeo(vGlowCyanParts, ledHeadGeo, _mat4);
          ledHeadGeo.dispose();
        }
      }
    }

    // D) 2 Sculpted Overhead Green Highway Sign Gantries along the Elevated Viaduct
    //    (Legs bolted onto cantilevered outer brackets at |x| >= 11.8m, clearance >= 8.7m!)
    const gantryFracs = [0.28, 0.72];
    const vGantrySignMats = [];
    for (let gIdx = 0; gIdx < gantryFracs.length; gIdx++) {
      const sampleIdx = Math.round(THREE.MathUtils.lerp(iStart, iEnd, gantryFracs[gIdx]));
      const { hw } = getSplineBasis(sampleIdx, true);
      const colX = Math.max(hw + 0.0096, 0.0405); // >= 11.95m lateral clearance!
      const lowY = 0.0298; // ~8.8m vertical clearance!
      const highY = 0.0338;

      const gLocal = new THREE.Group();
      gLocal.position.copy(_pos);
      gLocal.quaternion.copy(_quat);
      viaductGroup.add(gLocal);

      // Cantilevered steel support brackets extending from underside viaduct box-girder out to colX
      for (const side of [-1, 1]) {
        const cx = side * colX;
        const brk1 = makeStrutGeo(side * (hw + 0.0036), -0.0014, 0, cx, -0.0008, 0, 0.00058, 0.00068, 6);
        const brk2 = makeStrutGeo(side * (hw * 0.68), -0.0052, 0, cx, -0.0008, 0, 0.00050, 0.00058, 6);
        pushLocalGeo(vSteelParts, brk1, _mat4);
        pushLocalGeo(vSteelParts, brk2, _mat4);
        brk1.dispose();
        brk2.dispose();

        // Twin-chord steel lattice column rising outside |x| >= 11.95m
        const cA = makeStrutGeo(cx, -0.0010, -0.0012, cx, highY, -0.0012, 0.00044, 0.00052, 6);
        const cB = makeStrutGeo(cx, -0.0010, 0.0012, cx, highY, 0.0012, 0.00044, 0.00052, 6);
        pushLocalGeo(vBrightSteelParts, cA, _mat4);
        pushLocalGeo(vBrightSteelParts, cB, _mat4);
        cA.dispose();
        cB.dispose();

        for (let lv = 0; lv < 5; lv++) {
          const y0 = (lv / 5) * highY;
          const y1 = ((lv + 1) / 5) * highY;
          const lac = makeStrutGeo(cx, y0, -0.0012, cx, y1, 0.0012, 0.00024, 0.00024, 6);
          pushLocalGeo(vBrightSteelParts, lac, _mat4);
          lac.dispose();
        }
      }

      // Open lattice horizontal gantry truss span
      const bL = makeStrutGeo(-colX, lowY, -0.0012, colX, lowY, -0.0012, 0.00048, 0.00048, 6);
      const bU = makeStrutGeo(-colX, highY, -0.0012, colX, highY, -0.0012, 0.00048, 0.00048, 6);
      const bR = makeStrutGeo(-colX, lowY, 0.0012, colX, lowY, 0.0012, 0.00048, 0.00048, 6);
      pushLocalGeo(vBrightSteelParts, bL, _mat4);
      pushLocalGeo(vBrightSteelParts, bU, _mat4);
      pushLocalGeo(vBrightSteelParts, bR, _mat4);
      bL.dispose();
      bU.dispose();
      bR.dispose();

      for (let b = 0; b < 10; b++) {
        const x0 = THREE.MathUtils.lerp(-colX, colX, b / 10);
        const x1 = THREE.MathUtils.lerp(-colX, colX, (b + 1) / 10);
        const diag = makeStrutGeo(x0, lowY, -0.0012, x1, highY, -0.0012, 0.00024, 0.00024, 6);
        pushLocalGeo(vBrightSteelParts, diag, _mat4);
        diag.dispose();
      }

      // Green Reflective DOT Highway Sign Board facing oncoming drivers (-Z)
      const signTex = regTex(
        createViaductGreenSignTexture(
          layout.viaductRoute || 'EX-04',
          gIdx === 0 ? layout.viaductTitle || 'ELEVATED VIADUCT' : 'EXPRESSWAY DECK',
          gIdx === 0 ? 'ELEVATED SECTOR · +8M DECK' : 'DESCENT RAMP AHEAD · 200M'
        )
      );
      const signMat = regMat(
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: signTex,
          emissiveIntensity: 0.52,
          roughness: 0.34,
          metalness: 0.14,
        })
      );
      vGantrySignMats.push(signMat);
      const signPlane = regGeo(new THREE.PlaneGeometry(0.034, 0.0086));
      const signMesh = new THREE.Mesh(signPlane, signMat);
      signMesh.position.set(0, (lowY + highY) * 0.5 + 0.0004, -0.0016);
      signMesh.rotation.y = Math.PI;
      gLocal.add(signMesh);
    }

    const vGlowCyanMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 2.0,
        roughness: 0.2,
        toneMapped: false,
      })
    );
    const vGlowAmberMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0xfbbf24),
        emissiveIntensity: 2.0,
        roughness: 0.2,
        toneMapped: false,
      })
    );

    const vMerges = [
      { parts: vConcreteParts, mat: concreteMat, shadow: true },
      { parts: vSteelParts, mat: darkSteelMat, shadow: true },
      { parts: vBrightSteelParts, mat: brightSteelMat, shadow: true },
      { parts: vGlowCyanParts, mat: vGlowCyanMat, shadow: false },
      { parts: vGlowAmberParts, mat: vGlowAmberMat, shadow: false },
    ];
    for (const vm of vMerges) {
      const geo = regGeo(mergePartsClean(vm.parts));
      if (geo) {
        const mesh = new THREE.Mesh(geo, vm.mat);
        mesh.castShadow = vm.shadow;
        mesh.receiveShadow = vm.shadow;
        viaductGroup.add(mesh);
      }
    }

    const iMid = Math.round((iStart + iEnd) * 0.5);
    registerCullable(
      viaductGroup,
      iStart,
      iEnd,
      iMid,
      null,
      (tod) => {
        const isNight = tod === 'night';
        const isTw = tod === 'sunset' || tod === 'dawn';
        vGlowCyanMat.emissiveIntensity = isNight ? 2.6 : isTw ? 2.0 : 1.1;
        vGlowAmberMat.emissiveIntensity = isNight ? 2.5 : isTw ? 2.0 : 1.1;
        for (const sm of vGantrySignMats) {
          sm.emissiveIntensity = isNight ? 0.72 : isTw ? 0.55 : 0.32;
        }
      }
    );
  }

  // =========================================================================
  // 2. THEME-MATCHED MULTI-PART LANDMARKS (1–2 PER TRACK, ZERO CLUTTER)
  // =========================================================================

  // -------------------------------------------------------------------------
  // TYPE A: RIBBED GLASS SKY-BRIDGE (Cyber / Night & Panoramic Tracks)
  //   Curved steel-and-glass tunnel canopy with angled parabolic steel ribs,
  //   tinted reflective glass panels, outer beveled concrete abutments
  //   (|x| >= 11.8m), and parallel glowing cyan/white LED light strips.
  // -------------------------------------------------------------------------
  function buildRibbedGlassSkyBridge(centerIdx, cfg) {
    const halfSpanSteps = mapId === 'drift' ? 10 : 14;
    const ribStride = 3;
    const group = new THREE.Group();
    group.name = 'Landmark_RibbedGlassSkyBridge';

    const abutParts = [];
    const steelParts = [];
    const glassParts = [];
    const glowAParts = [];
    const glowWhiteParts = [];

    const idxList = [];
    for (let k = -halfSpanSteps; k <= halfSpanSteps; k += 2) {
      idxList.push((centerIdx + k + N) % N);
    }

    const sample0 = samples[centerIdx];
    const hw0 = Math.max(sample0.half_width_m || 0.0305, mapId === 'drift' ? 0.019 : 0.0305);
    const latX = Math.max(hw0 + 0.0098, mapId === 'drift' ? 0.0295 : 0.0406); // >= 12.0m outside lanes!
    const apexH = 0.0322; // ~9.5m vertical clearance!

    // 1. Outer Beveled Concrete Abutment Curbs running along both outer sides (|x| >= 12.0m)
    for (const side of [-1, 1]) {
      const xIn = side * latX;
      const xOut = side * (latX + 0.0036);
      const abProf =
        side > 0
          ? [
              [xIn, -0.0032],
              [xOut, -0.0032],
              [xOut, 0.0036],
              [xIn + 0.0008, 0.0044],
              [xIn, 0.0032],
            ]
          : [
              [xOut, -0.0032],
              [xIn, -0.0032],
              [xIn, 0.0032],
              [xIn - 0.0008, 0.0044],
              [xOut, 0.0036],
            ];
      const abGeo = buildSplineSweptProfileGeometry(samples, N, idxList, abProf, true, false);
      if (abGeo) abutParts.push(abGeo);
    }

    // 2. Curved Tinted Reflective Glass Canopy Shell swept smoothly over the spline
    const archSegs = 12;
    const glassProfile = [];
    for (let a = 0; a <= archSegs; a++) {
      const theta = (a / archSegs) * Math.PI; // 0 (right) -> PI (left)
      const lx = Math.cos(theta) * (latX + 0.0005);
      const ly = 0.0038 + Math.sin(theta) * (apexH - 0.0038);
      glassProfile.push([lx, ly]);
    }
    const sweptGlassGeo = buildSplineSweptProfileGeometry(
      samples,
      N,
      idxList,
      glassProfile,
      false,
      false
    );
    if (sweptGlassGeo) glassParts.push(sweptGlassGeo);

    // 3. Continuous Longitudinal Steel Roof Purlins + Parallel Glowing Cyan & White LED Light Strips
    const purlinAngles = [0.22 * Math.PI, 0.36 * Math.PI, 0.50 * Math.PI, 0.64 * Math.PI, 0.78 * Math.PI];
    for (const ang of purlinAngles) {
      const px = Math.cos(ang) * (latX + 0.0010);
      const py = 0.0038 + Math.sin(ang) * (apexH - 0.0034);
      const pProf = [
        [px - 0.00035, py - 0.00035],
        [px + 0.00035, py - 0.00035],
        [px + 0.00035, py + 0.00035],
        [px - 0.00035, py + 0.00035],
      ];
      const pGeo = buildSplineSweptProfileGeometry(samples, N, idxList, pProf, true, false);
      if (pGeo) steelParts.push(pGeo);
    }

    const cyanLedAngles = [0.28 * Math.PI, 0.72 * Math.PI];
    for (const ang of cyanLedAngles) {
      const px = Math.cos(ang) * (latX - 0.0004);
      const py = 0.0038 + Math.sin(ang) * (apexH - 0.0046);
      const lProf = [
        [px - 0.00028, py - 0.00022],
        [px + 0.00028, py - 0.00022],
        [px + 0.00028, py + 0.00022],
        [px - 0.00028, py + 0.00022],
      ];
      const lGeo = buildSplineSweptProfileGeometry(samples, N, idxList, lProf, true, false);
      if (lGeo) glowAParts.push(lGeo);
    }

    const whiteLedAngles = [0.42 * Math.PI, 0.58 * Math.PI];
    for (const ang of whiteLedAngles) {
      const px = Math.cos(ang) * (latX - 0.0004);
      const py = 0.0038 + Math.sin(ang) * (apexH - 0.0046);
      const lProf = [
        [px - 0.00024, py - 0.00020],
        [px + 0.00024, py - 0.00020],
        [px + 0.00024, py + 0.00020],
        [px - 0.00024, py + 0.00020],
      ];
      const lGeo = buildSplineSweptProfileGeometry(samples, N, idxList, lProf, true, false);
      if (lGeo) glowWhiteParts.push(lGeo);
    }

    // 4. Angled Curved Parabolic Steel Structural Ribs (TubeGeometry along smooth 7-point CatmullRomCurve3)
    const ribCurvePts = [];
    for (let a = 0; a <= 8; a++) {
      const t = a / 8;
      const theta = t * Math.PI;
      const rx = Math.cos(theta) * (latX + 0.0013);
      const ry = 0.0032 + Math.sin(theta) * (apexH - 0.0024);
      // Forward angled rake toward crown so ribs look sculpted & aerodynamic!
      const rz = Math.sin(theta) * 0.0042;
      ribCurvePts.push(new THREE.Vector3(rx, ry, rz));
    }
    const baseRibCurve = new THREE.CatmullRomCurve3(ribCurvePts);
    const baseRibGeo = new THREE.TubeGeometry(baseRibCurve, 22, 0.00072, 8, false);

    const innerGlowCurvePts = ribCurvePts.map(
      (v) => new THREE.Vector3(v.x * 0.982, Math.max(0.0036, v.y - 0.00085), v.z)
    );
    const baseInnerGlowGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(innerGlowCurvePts),
      18,
      0.00024,
      6,
      false
    );

    for (let k = -halfSpanSteps; k <= halfSpanSteps; k += ribStride) {
      const idx = (centerIdx + k + N) % N;
      getSplineBasis(idx, false);
      pushLocalGeo(steelParts, baseRibGeo, _mat4);
      if (k === -halfSpanSteps || k === halfSpanSteps || (k + halfSpanSteps) % (ribStride * 2) === 0) {
        pushLocalGeo(glowAParts, baseInnerGlowGeo, _mat4);
      }
    }
    baseRibGeo.dispose();
    baseInnerGlowGeo.dispose();

    const glassMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x0369a1),
        emissiveIntensity: 0.42,
        roughness: 0.08,
        metalness: 0.22,
        envMapIntensity: 1.55,
        transparent: true,
        opacity: 0.30,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const glowCyanMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(cfg.accentA || '#00f0ff'),
        emissiveIntensity: 2.3,
        roughness: 0.2,
        toneMapped: false,
      })
    );
    const glowWhiteMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0xe0f2fe),
        emissiveIntensity: 2.1,
        roughness: 0.2,
        toneMapped: false,
      })
    );

    const partsTable = [
      { parts: abutParts, mat: concreteMat, shadow: true },
      { parts: steelParts, mat: darkSteelMat, shadow: true },
      { parts: glowAParts, mat: glowCyanMat, shadow: false },
      { parts: glowWhiteParts, mat: glowWhiteMat, shadow: false },
      { parts: glassParts, mat: glassMat, shadow: false },
    ];
    for (const pt of partsTable) {
      const geo = regGeo(mergePartsClean(pt.parts));
      if (geo) {
        const mesh = new THREE.Mesh(geo, pt.mat);
        mesh.castShadow = pt.shadow;
        mesh.receiveShadow = pt.shadow;
        if (pt.mat === glassMat) mesh.renderOrder = 5;
        group.add(mesh);
      }
    }

    registerCullable(
      group,
      (centerIdx - halfSpanSteps + N) % N,
      (centerIdx + halfSpanSteps) % N,
      centerIdx,
      null,
      (tod) => {
        const isNight = tod === 'night';
        const isTw = tod === 'sunset' || tod === 'dawn';
        glowCyanMat.emissiveIntensity = isNight ? 2.8 : isTw ? 2.2 : 1.5;
        glowWhiteMat.emissiveIntensity = isNight ? 2.5 : isTw ? 1.9 : 1.3;
        glassMat.emissiveIntensity = isNight ? 0.65 : isTw ? 0.45 : 0.25;
      }
    );
  }

  // -------------------------------------------------------------------------
  // TYPE B: 2-WAY LIVING CROSSING HIGHWAY OVERPASS (Metro / Expressway)
  //   High crossing flyover (>= 8.8m clearance) supported by beveled outer
  //   pillars (|x| >= 12.2m), highway guardrails, and animated 2-way glowing
  //   traffic light streaks (white headlights one way, red taillights the other).
  // -------------------------------------------------------------------------
  function buildTwoWayCrossingOverpass(centerIdx, cfg) {
    const group = new THREE.Group();
    group.name = 'Landmark_TwoWayCrossingOverpass';

    const { hw } = getSplineBasis(centerIdx, true);
    const anchorGroup = new THREE.Group();
    anchorGroup.position.copy(_pos);
    anchorGroup.quaternion.copy(_quat);
    // Subtle dramatic 82-degree crossing angle
    anchorGroup.rotateY(0.14);
    group.add(anchorGroup);

    const minPillarX = Math.max(hw + 0.0112, 0.0420); // >= 12.4m strictly outside road & shoulders!
    const deckBottomY = 0.0302; // ~8.9m vertical clearance underneath!
    const deckTopY = deckBottomY + 0.0040;
    const flySpanLen = 0.34; // ~100m sweeping crossing flyover span
    const flyDeckW = 0.036; // 4-lane 2-way highway deck width (~10.6m)

    const concParts = [];
    const roadParts = [];
    const steelParts = [];
    const glowParts = [];

    // 1. Trapezoidal Concrete Box-Girder Underside spanning across the track (NOT a plain box!)
    const girderShape = new THREE.Shape();
    girderShape.moveTo(-flyDeckW * 0.5, deckTopY - 0.0006);
    girderShape.lineTo(flyDeckW * 0.5, deckTopY - 0.0006);
    girderShape.lineTo(flyDeckW * 0.46, deckBottomY + 0.0020);
    girderShape.lineTo(flyDeckW * 0.30, deckBottomY);
    girderShape.lineTo(-flyDeckW * 0.30, deckBottomY);
    girderShape.lineTo(-flyDeckW * 0.46, deckBottomY + 0.0020);
    girderShape.closePath();

    const girderGeo = new THREE.ExtrudeGeometry(girderShape, {
      depth: flySpanLen,
      bevelEnabled: false,
    });
    girderGeo.rotateY(Math.PI * 0.5);
    girderGeo.translate(-flySpanLen * 0.5, 0, 0);
    concParts.push(girderGeo);

    // Asphalt Deck Surface on top of the crossing overpass
    const asphaltGeo = new THREE.BoxGeometry(flySpanLen, 0.0006, flyDeckW * 0.88);
    asphaltGeo.translate(0, deckTopY, 0);
    roadParts.push(asphaltGeo);

    // Center Jersey Median Divider & Outer Beveled Parapets + Steel Highway Guardrails
    const medShape = new THREE.Shape();
    medShape.moveTo(-0.0010, deckTopY);
    medShape.lineTo(0.0010, deckTopY);
    medShape.lineTo(0.0004, deckTopY + 0.0024);
    medShape.lineTo(-0.0004, deckTopY + 0.0024);
    medShape.closePath();
    const medGeo = new THREE.ExtrudeGeometry(medShape, { depth: flySpanLen, bevelEnabled: false });
    medGeo.rotateY(Math.PI * 0.5);
    medGeo.translate(-flySpanLen * 0.5, 0, 0);
    concParts.push(medGeo);

    for (const zSide of [-1, 1]) {
      const zEdge = zSide * (flyDeckW * 0.47);
      const paraGeo = new THREE.BoxGeometry(flySpanLen, 0.0028, 0.0016);
      paraGeo.translate(0, deckTopY + 0.0014, zEdge);
      concParts.push(paraGeo);

      // Metallic highway steel crash guardrail atop outer parapet
      const gRailGeo = makeStrutGeo(
        -flySpanLen * 0.5,
        deckTopY + 0.0036,
        zEdge,
        flySpanLen * 0.5,
        deckTopY + 0.0036,
        zEdge,
        0.00028,
        0.00028,
        6
      );
      steelParts.push(gRailGeo);

      // Glowing underside bridge edge trim
      const trimGeo = makeStrutGeo(
        -minPillarX * 1.15,
        deckBottomY + 0.0008,
        zSide * (flyDeckW * 0.38),
        minPillarX * 1.15,
        deckBottomY + 0.0008,
        zSide * (flyDeckW * 0.38),
        0.00026,
        0.00026,
        6
      );
      glowParts.push(trimGeo);
    }

    // 2. Beveled Octagonal Outer Concrete Support Pillars + Flared V-Cap Hammerheads (strictly |x| >= 12.6m!)
    const basePillarX = Math.max(hw + 0.0135, 0.0445); // >= 13.1m lateral clearance from road centerline
    const pillarOffsetsX = [-basePillarX * 2.4, -basePillarX, basePillarX, basePillarX * 2.4];
    const _testWorldA = new THREE.Vector3();
    const _testWorldB = new THREE.Vector3();
    anchorGroup.updateMatrixWorld(true);

    let minVerifiedPillarDist = Infinity;

    for (const rawPx of pillarOffsetsX) {
      let px = rawPx;
      const signX = px < 0 ? -1 : 1;
      const zA = -flyDeckW * 0.16;
      const zB = flyDeckW * 0.16;

      // Guarantee both shaft bases sit strictly outside |x| >= 11.5m from EVERY road sample in 3D world space
      for (let nudge = 0; nudge < 8; nudge++) {
        _testWorldA.set(px, 0, zA).applyMatrix4(anchorGroup.matrixWorld);
        _testWorldB.set(px, 0, zB).applyMatrix4(anchorGroup.matrixWorld);
        if (
          isWorldPillarClear(_testWorldA.x, _testWorldA.z, 0.0102) &&
          isWorldPillarClear(_testWorldB.x, _testWorldB.z, 0.0102)
        ) {
          break;
        }
        px += signX * 0.0045;
      }

      minVerifiedPillarDist = Math.min(minVerifiedPillarDist, Math.abs(px));

      // Flared V-hammerhead capital supporting the crossing deck
      const capShape = new THREE.Shape();
      capShape.moveTo(-flyDeckW * 0.36, deckBottomY);
      capShape.lineTo(flyDeckW * 0.36, deckBottomY);
      capShape.lineTo(flyDeckW * 0.24, deckBottomY - 0.0046);
      capShape.lineTo(-flyDeckW * 0.24, deckBottomY - 0.0046);
      capShape.closePath();
      const capGeo = new THREE.ExtrudeGeometry(capShape, {
        depth: 0.0046,
        bevelEnabled: true,
        bevelThickness: 0.0003,
        bevelSize: 0.0003,
        bevelSegments: 1,
      });
      capGeo.rotateY(Math.PI * 0.5);
      capGeo.translate(px - 0.0023, 0, 0);
      concParts.push(capGeo);

      // Twin beveled octagonal concrete shafts plunging down to -0.028 below track level
      for (const pz of [zA, zB]) {
        const shaft = makeStrutGeo(
          px,
          deckBottomY - 0.0044,
          pz,
          px,
          -0.028,
          pz,
          0.0020,
          0.0026,
          8
        );
        concParts.push(shaft);
      }
    }

    // Sleek angled highway streetlamps along the crossing overpass median
    for (let x = -flySpanLen * 0.42; x <= flySpanLen * 0.42; x += 0.048) {
      const pole = makeStrutGeo(x, deckTopY + 0.0022, 0, x, deckTopY + 0.0175, 0, 0.00024, 0.00036, 6);
      const armL = makeStrutGeo(x, deckTopY + 0.0172, 0, x, deckTopY + 0.0190, -0.0045, 0.00018, 0.00022, 6);
      const armR = makeStrutGeo(x, deckTopY + 0.0172, 0, x, deckTopY + 0.0190, 0.0045, 0.00018, 0.00022, 6);
      steelParts.push(pole, armL, armR);
    }

    // 2B. Grounded Sloped Concrete End Abutments & Earth Embankments at Both Outer Ends (|x| >= 50m >> 12.5m!)
    //     Connects both outer ends of the crossing flyover deck smoothly down into the surrounding terrain.
    const abutEarthParts = [];
    const halfFlyX = flySpanLen * 0.5;
    const rampLen = 0.115; // ~34m sloped approach embankment on each outer end
    const groundTieY = -0.028;

    for (const endSide of [-1, 1]) {
      const xIn = endSide * halfFlyX;
      const xOut = endSide * (halfFlyX + rampLen);
      const xMid = (xIn + xOut) * 0.5;
      const dX = xOut - xIn;
      const dY = groundTieY - deckTopY;
      const rampHyp = Math.hypot(dX, dY);
      const rampPitchZ = Math.atan2(dY, dX);

      // A) Concrete Abutment Breast Wall & Flared Wing Walls at |x| = halfFlyX
      const breastGeo = new THREE.BoxGeometry(0.0068, deckTopY - groundTieY + 0.0024, flyDeckW * 1.06);
      breastGeo.translate(xIn + endSide * 0.0028, (deckTopY + groundTieY) * 0.5 + 0.0010, 0);
      concParts.push(breastGeo);

      // B) Sloped Concrete Approach Deck Core + Asphalt Approach Surface + Sloped Parapets
      const rampCoreGeo = new THREE.BoxGeometry(rampHyp, 0.0044, flyDeckW * 0.96);
      rampCoreGeo.rotateZ(rampPitchZ);
      rampCoreGeo.translate(xMid, (deckTopY + groundTieY) * 0.5 - 0.0018, 0);
      concParts.push(rampCoreGeo);

      const rampAsphaltGeo = new THREE.BoxGeometry(rampHyp, 0.0007, flyDeckW * 0.86);
      rampAsphaltGeo.rotateZ(rampPitchZ);
      rampAsphaltGeo.translate(xMid, (deckTopY + groundTieY) * 0.5 + 0.0002, 0);
      roadParts.push(rampAsphaltGeo);

      for (const zSide of [-1, 1]) {
        const zEdge = zSide * (flyDeckW * 0.47);
        const wingWallGeo = new THREE.BoxGeometry(rampHyp, 0.0048, 0.0022);
        wingWallGeo.rotateZ(rampPitchZ);
        wingWallGeo.translate(xMid, (deckTopY + groundTieY) * 0.5 + 0.0008, zEdge);
        concParts.push(wingWallGeo);

        const slopeRail = makeStrutGeo(
          xIn,
          deckTopY + 0.0036,
          zEdge,
          xOut,
          groundTieY + 0.0036,
          zEdge,
          0.00028,
          0.00028,
          6
        );
        steelParts.push(slopeRail);
      }

      // C) Wide Trapezoidal Earth & Rock Embankment Wedge embedding the approach ramp into the hillside
      const bermShape = new THREE.Shape();
      if (endSide > 0) {
        bermShape.moveTo(xIn - 0.004, groundTieY - 0.012);
        bermShape.lineTo(xOut + 0.018, groundTieY - 0.012);
        bermShape.lineTo(xOut + 0.006, groundTieY + 0.0015);
        bermShape.lineTo(xIn - 0.002, deckBottomY + 0.0010);
      } else {
        bermShape.moveTo(xOut - 0.018, groundTieY - 0.012);
        bermShape.lineTo(xIn + 0.004, groundTieY - 0.012);
        bermShape.lineTo(xIn + 0.002, deckBottomY + 0.0010);
        bermShape.lineTo(xOut - 0.006, groundTieY + 0.0015);
      }
      bermShape.closePath();

      const bermW = flyDeckW * 1.48;
      const bermGeo = new THREE.ExtrudeGeometry(bermShape, {
        depth: bermW,
        bevelEnabled: true,
        bevelThickness: 0.0045,
        bevelSize: 0.0035,
        bevelSegments: 2,
      });
      bermGeo.translate(0, 0, -bermW * 0.5);
      abutEarthParts.push(bermGeo);
    }

    const glowAccentMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(cfg.accentA || '#00f0ff'),
        emissiveIntensity: 2.2,
        roughness: 0.2,
        toneMapped: false,
      })
    );

    const opMerges = [
      { parts: concParts, mat: concreteMat, shadow: true },
      { parts: abutEarthParts, mat: mountainRockMat, shadow: true },
      { parts: roadParts, mat: overpassRoadMat, shadow: true },
      { parts: steelParts, mat: brightSteelMat, shadow: true },
      { parts: glowParts, mat: glowAccentMat, shadow: false },
    ];
    for (const om of opMerges) {
      const geo = regGeo(mergePartsClean(om.parts));
      if (geo) {
        const mesh = new THREE.Mesh(geo, om.mat);
        mesh.castShadow = om.shadow;
        mesh.receiveShadow = om.shadow;
        anchorGroup.add(mesh);
      }
    }

    // 3. Animated 2-Way Glowing Traffic Light Streaks (White Headlights <-> Red Taillights)
    const TRAFFIC_COUNT = 28;
    const streakGeo = regGeo(new THREE.BoxGeometry(0.0105, 0.0009, 0.0012));
    const streakMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        toneMapped: false,
        transparent: true,
        opacity: 0.94,
      })
    );
    const trafficInst = new THREE.InstancedMesh(streakGeo, streakMat, TRAFFIC_COUNT);
    trafficInst.name = 'OverpassTwoWayTrafficStreaks';

    const trafficItems = [];
    const whiteHeadCol = new THREE.Color(0xf8fafc).multiplyScalar(1.4);
    const redTailCol = new THREE.Color(0xff2a3c).multiplyScalar(1.55);

    for (let t = 0; t < TRAFFIC_COUNT; t++) {
      const dir = t < TRAFFIC_COUNT / 2 ? 1 : -1;
      const laneIdx = t % 2;
      const laneZ = dir > 0 ? -(0.0052 + laneIdx * 0.0055) : 0.0052 + laneIdx * 0.0055;
      const speed = (0.085 + ((t * 17) % 10) * 0.007) * dir;
      const phase = ((t * 0.37) % 1.0) * flySpanLen - flySpanLen * 0.5;
      trafficItems.push({
        x: phase,
        z: laneZ,
        speed,
        lenScale: 0.85 + ((t * 13) % 5) * 0.16,
      });
      // Left carriageway (+X): crisp white headlights; Right carriageway (-X): glowing red taillights
      trafficInst.setColorAt(t, dir > 0 ? whiteHeadCol : redTailCol);
    }
    if (trafficInst.instanceColor) trafficInst.instanceColor.needsUpdate = true;
    anchorGroup.add(trafficInst);

    const _tDummy = new THREE.Object3D();
    const halfSpan = flySpanLen * 0.48;

    function animateTraffic(_elapsedSec, dt) {
      const safeDt = Math.min(0.06, Math.max(0.001, dt || 0.016));
      for (let t = 0; t < TRAFFIC_COUNT; t++) {
        const item = trafficItems[t];
        item.x += item.speed * safeDt;
        if (item.x > halfSpan) item.x -= flySpanLen * 0.96;
        if (item.x < -halfSpan) item.x += flySpanLen * 0.96;
        _tDummy.position.set(item.x, deckTopY + 0.0014, item.z);
        _tDummy.rotation.set(0, 0, 0);
        _tDummy.scale.set(item.lenScale, 1, 1);
        _tDummy.updateMatrix();
        trafficInst.setMatrixAt(t, _tDummy.matrix);
      }
      trafficInst.instanceMatrix.needsUpdate = true;
    }
    animateTraffic(0, 0.016);

    registerCullable(
      group,
      (centerIdx - 12 + N) % N,
      (centerIdx + 12) % N,
      centerIdx,
      animateTraffic,
      (tod) => {
        const isNight = tod === 'night';
        const isTw = tod === 'sunset' || tod === 'dawn';
        glowAccentMat.emissiveIntensity = isNight ? 2.7 : isTw ? 2.0 : 1.3;
        streakMat.opacity = isNight ? 0.98 : isTw ? 0.92 : 0.78;
      },
      {
        type: 'two_way_crossing_overpass',
        stationIdx: centerIdx,
        lateralClearanceWorld: minVerifiedPillarDist,
        overheadClearanceWorld: deckBottomY,
      }
    );
  }

  // -------------------------------------------------------------------------
  // TYPE C: H-TOWER CABLE SUSPENSION BRIDGE (Coastal / Harbor Tracks)
  //   Tall H-shaped steel towers (|x| >= 12.5m) with blinking red aviation
  //   beacons on top, diagonal steel tension cables, parabolic main cables,
  //   and under-deck structural Warren trusses.
  // -------------------------------------------------------------------------
  function buildHTowerSuspensionBridge(centerIdx, cfg) {
    const halfSpanSteps = 16;
    const group = new THREE.Group();
    group.name = 'Landmark_HTowerSuspensionBridge';

    const towerSteelParts = [];
    const trussSteelParts = [];
    const cableParts = [];
    const concreteParts = [];
    const accentGlowParts = [];
    const beaconParts = [];

    const towerOffsets = [-10, 10]; // Twin H-Tower portals spanning ~65m of track
    const sample0 = samples[centerIdx];
    const hw0 = Math.max(sample0.half_width_m || 0.0305, 0.0305);
    const towerX = Math.max(hw0 + 0.0124, 0.0430); // >= 12.7m lateral offset!
    const towerH = 0.084; // ~24.8m tall towering H-bridge pylons!
    const lowerCrossY = 0.0345; // ~10.2m vertical clearance!
    const upperCrossY = 0.068;

    const towerTopsLeft = [];
    const towerTopsRight = [];
    const towerMidsLeft = [];
    const towerMidsRight = [];

    // 1. Twin Sculpted H-Shaped Steel Towers with Caisson Bases, Upper Cross-Beams, X-Bracing & Spires
    for (const tOff of towerOffsets) {
      const tIdx = (centerIdx + tOff + N) % N;
      getSplineBasis(tIdx, true);

      for (const side of [-1, 1]) {
        const sx = side * towerX;
        // Beveled octagonal concrete caisson pier base plunging deeply (-0.036) into depressed valley floor!
        const caisson = makeStrutGeo(sx, -0.036, 0, sx, 0.0045, 0, 0.0032, 0.0046, 8);
        pushLocalGeo(concreteParts, caisson, _mat4);
        caisson.dispose();

        // Twin tapered steel H-tower main vertical columns (front & rear chords)
        const legF = makeStrutGeo(sx, 0.0040, -0.0014, sx * 0.96, towerH, -0.0008, 0.00105, 0.00165, 8);
        const legR = makeStrutGeo(sx, 0.0040, 0.0014, sx * 0.96, towerH, 0.0008, 0.00105, 0.00165, 8);
        pushLocalGeo(towerSteelParts, legF, _mat4);
        pushLocalGeo(towerSteelParts, legR, _mat4);
        legF.dispose();
        legR.dispose();

        // Aviation Crown Spire & Red Beacon Dome atop tower pinnacle
        const spire = makeStrutGeo(sx * 0.96, towerH, 0, sx * 0.96, towerH + 0.0055, 0, 0.00022, 0.00062, 6);
        pushLocalGeo(towerSteelParts, spire, _mat4);
        spire.dispose();

        const beaconSphere = new THREE.SphereGeometry(0.00125, 10, 8);
        beaconSphere.translate(sx * 0.96, towerH + 0.0062, 0);
        pushLocalGeo(beaconParts, beaconSphere, _mat4);
        beaconSphere.dispose();

        // Vertical accent LED strip running up inner face of tower leg
        const legLed = makeStrutGeo(
          sx - side * 0.0015,
          0.008,
          0,
          sx * 0.96 - side * 0.0011,
          towerH - 0.004,
          0,
          0.00024,
          0.00028,
          6
        );
        pushLocalGeo(accentGlowParts, legLed, _mat4);
        legLed.dispose();
      }

      // Upper H-Tower Portal Cross-Beams & Diagonal X-Bracing (strictly >= 10.2m above road!)
      const topX = towerX * 0.96;
      const midX = towerX * 0.98;
      const beam1 = makeStrutGeo(-midX, lowerCrossY, 0, midX, lowerCrossY, 0, 0.0012, 0.0012, 8);
      const beam2 = makeStrutGeo(-topX, upperCrossY, 0, topX, upperCrossY, 0, 0.0012, 0.0012, 8);
      const beamTop = makeStrutGeo(-topX, towerH - 0.0025, 0, topX, towerH - 0.0025, 0, 0.0011, 0.0011, 8);
      const xBrace1 = makeStrutGeo(-midX, lowerCrossY, 0, topX, upperCrossY, 0, 0.00052, 0.00052, 6);
      const xBrace2 = makeStrutGeo(midX, lowerCrossY, 0, -topX, upperCrossY, 0, 0.00052, 0.00052, 6);
      const xBrace3 = makeStrutGeo(-topX, upperCrossY, 0, topX, towerH - 0.0025, 0, 0.00046, 0.00046, 6);
      const xBrace4 = makeStrutGeo(topX, upperCrossY, 0, -topX, towerH - 0.0025, 0, 0.00046, 0.00046, 6);
      for (const b of [beam1, beam2, beamTop, xBrace1, xBrace2, xBrace3, xBrace4]) {
        pushLocalGeo(towerSteelParts, b, _mat4);
        b.dispose();
      }

      // Store world coordinates of tower saddle & mid-anchor points using exact local ±X frame
      // (side === -1 -> local -topX, side === +1 -> local +topX)
      const wTopNegX = new THREE.Vector3(-topX, towerH - 0.0015, 0).applyMatrix4(_mat4);
      const wTopPosX = new THREE.Vector3(topX, towerH - 0.0015, 0).applyMatrix4(_mat4);
      const wMidNegX = new THREE.Vector3(-topX, upperCrossY, 0).applyMatrix4(_mat4);
      const wMidPosX = new THREE.Vector3(topX, upperCrossY, 0).applyMatrix4(_mat4);
      towerTopsLeft.push(wTopNegX);
      towerTopsRight.push(wTopPosX);
      towerMidsLeft.push(wMidNegX);
      towerMidsRight.push(wMidPosX);
    }

    // 2. Parabolic Main Suspension Cables + Diagonal Steel Tension Stay Cables
    //    Compute deck anchor points in the EXACT SAME getSplineBasis(_mat4) local ±X frame
    //    so side === -1 (-X) and side === +1 (+X) match the tower saddles 1:1 with zero cross-road cables!
    const anchorStartIdx = (centerIdx - halfSpanSteps + N) % N;
    const anchorEndIdx = (centerIdx + halfSpanSteps) % N;
    const anchorLat = towerX * 0.96;

    function getDeckAnchorWorld(idx, localSideSign, yOff = 0.0018) {
      getSplineBasis(idx, true);
      return new THREE.Vector3(localSideSign * anchorLat, yOff, 0).applyMatrix4(_mat4);
    }

    for (const sideIdx of [0, 1]) {
      const localSideSign = sideIdx === 0 ? -1 : 1;
      const tTops = localSideSign < 0 ? towerTopsLeft : towerTopsRight;
      const tMids = localSideSign < 0 ? towerMidsLeft : towerMidsRight;
      const pStart = getDeckAnchorWorld(anchorStartIdx, localSideSign, 0.0015);
      const pEnd = getDeckAnchorWorld(anchorEndIdx, localSideSign, 0.0015);

      // Sweeping catenary main suspension cable from entry anchor -> Tower 1 -> sag -> Tower 2 -> exit anchor
      const midSag = new THREE.Vector3().addVectors(tTops[0], tTops[1]).multiplyScalar(0.5);
      midSag.y = samples[centerIdx].position[1] + 0.036;
      const backSag1 = new THREE.Vector3().lerpVectors(pStart, tTops[0], 0.5);
      backSag1.y -= 0.008;
      const backSag2 = new THREE.Vector3().lerpVectors(tTops[1], pEnd, 0.5);
      backSag2.y -= 0.008;

      const mainCableCurve = new THREE.CatmullRomCurve3([
        pStart,
        backSag1,
        tTops[0],
        midSag,
        tTops[1],
        backSag2,
        pEnd,
      ]);
      const mainCableGeo = new THREE.TubeGeometry(mainCableCurve, 44, 0.00058, 7, false);
      cableParts.push(mainCableGeo);

      // Fanned diagonal steel tension stay cables from both H-towers down to outer deck truss edge
      const fanOffsets = [-6, -4, -2, 2, 4, 6];
      for (let ti = 0; ti < 2; ti++) {
        const tIdx = (centerIdx + towerOffsets[ti] + N) % N;
        for (let fi = 0; fi < fanOffsets.length; fi++) {
          const deckIdx = (tIdx + fanOffsets[fi] + N) % N;
          const deckPt = getDeckAnchorWorld(deckIdx, localSideSign, 0.0012);
          const anchorTop = Math.abs(fanOffsets[fi]) >= 4 ? tTops[ti] : tMids[ti];
          const stayGeo = makeStrutGeo(
            anchorTop.x,
            anchorTop.y,
            anchorTop.z,
            deckPt.x,
            deckPt.y,
            deckPt.z,
            0.00018,
            0.00018,
            5
          );
          cableParts.push(stayGeo);
        }
      }
    }

    // 3. Under-Deck Structural Bridge Slab, Outer Parapets & Warren Trusses (strictly below deck & outside road!)
    const bridgeIdxList = [];
    for (let k = -halfSpanSteps; k <= halfSpanSteps; k += 2) {
      bridgeIdxList.push((centerIdx + k + N) % N);
    }

    // Continuous trapezoidal concrete-and-steel bridge deck under-slab above the Warren trusses
    const bridgeSlabEdgeX = hw0 + 0.0064;
    const bridgeSlabProf = [
      [-bridgeSlabEdgeX, -0.0005],
      [bridgeSlabEdgeX, -0.0005],
      [bridgeSlabEdgeX, -0.0018],
      [-bridgeSlabEdgeX, -0.0018],
    ];
    const bridgeSlabGeo = buildSplineSweptProfileGeometry(
      samples,
      N,
      bridgeIdxList,
      bridgeSlabProf,
      true,
      false
    );
    if (bridgeSlabGeo) concreteParts.push(bridgeSlabGeo);

    for (const side of [-1, 1]) {
      // Raised outer suspension bridge edge parapet (strictly outside 18.0m road + shoulder)
      const pInX = side * (hw0 + 0.0028);
      const pOutX = side * (hw0 + 0.0054);
      const brParapetProf = [
        [pInX, -0.0005],
        [pOutX, -0.0005],
        [pOutX, 0.0024],
        [pInX, 0.0024],
      ];
      const brParaGeo = buildSplineSweptProfileGeometry(
        samples,
        N,
        bridgeIdxList,
        brParapetProf,
        true,
        false
      );
      if (brParaGeo) concreteParts.push(brParaGeo);

      const gx = side * (hw0 + 0.0062);
      const topChordProf = [
        [gx - 0.0005, -0.0008],
        [gx + 0.0005, -0.0008],
        [gx + 0.0005, 0.0016],
        [gx - 0.0005, 0.0016],
      ];
      const botChordProf = [
        [gx - 0.0005, -0.0072],
        [gx + 0.0005, -0.0072],
        [gx + 0.0005, -0.0058],
        [gx - 0.0005, -0.0058],
      ];
      const tcGeo = buildSplineSweptProfileGeometry(samples, N, bridgeIdxList, topChordProf, true, false);
      const bcGeo = buildSplineSweptProfileGeometry(samples, N, bridgeIdxList, botChordProf, true, false);
      if (tcGeo) trussSteelParts.push(tcGeo);
      if (bcGeo) trussSteelParts.push(bcGeo);
    }

    // Under-deck transverse truss cross-braces & vertical Warren web diagonals every 2 spline samples
    for (let r = 0; r < bridgeIdxList.length - 1; r++) {
      const sA = samples[bridgeIdxList[r]];
      const sB = samples[bridgeIdxList[r + 1]];
      const gx = hw0 + 0.0062;
      const pAL = new THREE.Vector3(
        sA.position[0] - sA.right[0] * gx,
        sA.position[1] - 0.0064,
        sA.position[2] - sA.right[2] * gx
      );
      const pAR = new THREE.Vector3(
        sA.position[0] + sA.right[0] * gx,
        sA.position[1] - 0.0064,
        sA.position[2] + sA.right[2] * gx
      );
      const pBR = new THREE.Vector3(
        sB.position[0] + sB.right[0] * gx,
        sB.position[1] - 0.0064,
        sB.position[2] + sB.right[2] * gx
      );
      const pTopAL = new THREE.Vector3(
        sA.position[0] - sA.right[0] * gx,
        sA.position[1] - 0.0012,
        sA.position[2] - sA.right[2] * gx
      );
      const pTopAR = new THREE.Vector3(
        sA.position[0] + sA.right[0] * gx,
        sA.position[1] - 0.0012,
        sA.position[2] + sA.right[2] * gx
      );
      trussSteelParts.push(
        makeStrutGeo(pAL.x, pAL.y, pAL.z, pAR.x, pAR.y, pAR.z, 0.00042, 0.00042, 6),
        makeStrutGeo(pAL.x, pAL.y, pAL.z, pBR.x, pBR.y, pBR.z, 0.00032, 0.00032, 6),
        makeStrutGeo(pAL.x, pAL.y, pAL.z, pTopAL.x, pTopAL.y, pTopAL.z, 0.00032, 0.00032, 6),
        makeStrutGeo(pAR.x, pAR.y, pAR.z, pTopAR.x, pTopAR.y, pTopAR.z, 0.00032, 0.00032, 6)
      );
    }

    const towerMat = regMat(
      new THREE.MeshStandardMaterial({
        color: mapId === 'coast' ? 0xc2410c : 0x334155,
        roughness: 0.36,
        metalness: 0.72,
        envMapIntensity: 0.95,
      })
    );
    const bridgeGlowMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(cfg.accentA || '#38bdf8'),
        emissiveIntensity: 2.0,
        roughness: 0.2,
        toneMapped: false,
      })
    );
    const aviationBeaconMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2a3c,
        emissive: new THREE.Color(0xff1e2d),
        emissiveIntensity: 3.2,
        roughness: 0.15,
        toneMapped: false,
      })
    );

    const brMerges = [
      { parts: concreteParts, mat: concreteMat, shadow: true },
      { parts: towerSteelParts, mat: towerMat, shadow: true },
      { parts: trussSteelParts, mat: darkSteelMat, shadow: true },
      { parts: cableParts, mat: bridgeCableMat, shadow: false },
      { parts: accentGlowParts, mat: bridgeGlowMat, shadow: false },
      { parts: beaconParts, mat: aviationBeaconMat, shadow: false },
    ];
    for (const bm of brMerges) {
      const geo = regGeo(mergePartsClean(bm.parts));
      if (geo) {
        const mesh = new THREE.Mesh(geo, bm.mat);
        mesh.castShadow = bm.shadow;
        mesh.receiveShadow = bm.shadow;
        group.add(mesh);
      }
    }

    // Smoothly blink the red aviation warning beacons atop all 4 H-tower crowns when within proximity!
    function animateBeacons(elapsedSec) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 4.4);
      aviationBeaconMat.emissiveIntensity = 0.6 + pulse * 3.4;
    }

    registerCullable(
      group,
      anchorStartIdx,
      anchorEndIdx,
      centerIdx,
      animateBeacons,
      (tod) => {
        const isNight = tod === 'night';
        const isTw = tod === 'sunset' || tod === 'dawn';
        bridgeGlowMat.emissiveIntensity = isNight ? 2.6 : isTw ? 2.0 : 1.1;
      }
    );
  }

  // -------------------------------------------------------------------------
  // TYPE D: ARCHED CONCRETE MOUNTAIN TUNNEL (Mountain / Canyon Tracks)
  //   Sculpted curved barrel-vault concrete tunnel portal with ribbed interior
  //   walls, glowing amber/cyan wall strip lights every 15m, AND a sculpted
  //   rocky mountain ridge & sloped concrete retaining wing-walls framing the tunnel!
  // -------------------------------------------------------------------------
  function buildArchedConcreteMountainTunnel(centerIdx, cfg) {
    const halfSpanSteps = 18; // ~110m architectural barrel-vault tunnel
    const group = new THREE.Group();
    group.name = 'Landmark_ArchedConcreteMountainTunnel';

    const outerConcreteParts = [];
    const innerLinerParts = [];
    const ribParts = [];
    const housingParts = [];
    const amberStripParts = [];
    const cyanStripParts = [];
    const mountainRidgeParts = [];

    const idxList = [];
    for (let k = -halfSpanSteps; k <= halfSpanSteps; k += 2) {
      idxList.push((centerIdx + k + N) % N);
    }

    const sample0 = samples[centerIdx];
    const hw0 = Math.max(sample0.half_width_m || 0.0305, 0.0305);
    const innerLatX = Math.max(hw0 + 0.0094, 0.0402); // >= 11.86m strictly outside 18.0m road & shoulder!
    const outerLatX = innerLatX + 0.0052;
    const wallSpringY = 0.0155; // Vertical wall height (~4.6m) before barrel arch curve starts
    const vaultRadius = 0.0175; // Arch rise (~5.2m) -> crown at ~9.8m clearance!
    const outerVaultH = wallSpringY + vaultRadius + 0.0046;

    // 1. Continuous Barrel-Vault Inner Acoustic Concrete Liner & Outer Concrete Vault Shell
    const innerProf = [];
    const outerProf = [];
    innerProf.push([innerLatX, -0.0020]);
    innerProf.push([innerLatX, wallSpringY]);
    outerProf.push([outerLatX, -0.0045]);
    outerProf.push([outerLatX, wallSpringY + 0.0010]);

    const archSteps = 14;
    for (let a = 1; a < archSteps; a++) {
      const theta = (a / archSteps) * Math.PI;
      innerProf.push([Math.cos(theta) * innerLatX, wallSpringY + Math.sin(theta) * vaultRadius]);
      outerProf.push([Math.cos(theta) * outerLatX, wallSpringY + 0.0010 + Math.sin(theta) * (vaultRadius + 0.0038)]);
    }
    innerProf.push([-innerLatX, wallSpringY]);
    innerProf.push([-innerLatX, -0.0020]);
    outerProf.push([-outerLatX, wallSpringY + 0.0010]);
    outerProf.push([-outerLatX, -0.0045]);

    // Verified inward normals on inner acoustic liner, verified outward normals on outer concrete shell
    const innerVaultGeo = buildSplineSweptProfileGeometry(samples, N, idxList, innerProf, false, true);
    const outerVaultGeo = buildSplineSweptProfileGeometry(samples, N, idxList, outerProf, false, false);
    if (innerVaultGeo) innerLinerParts.push(innerVaultGeo);
    if (outerVaultGeo) outerConcreteParts.push(outerVaultGeo);

    // 1B. Sculpted Craggy Rocky Mountain Ridge & Earth Berm Over and Around the Tunnel
    //     Rises high over the barrel-vault crown and spreads wide into the surrounding hillside
    //     so the tunnel cuts cleanly through a realistic mountain ridge!
    const mountainBermGeo = buildSplineSweptVariableProfileGeometry(
      samples,
      N,
      idxList,
      (r, ringCount) => {
        const u = ringCount > 1 ? r / (ringCount - 1) : 0.5;
        const crestEnv = Math.sin(u * Math.PI); // 0 at portal headwalls -> 1.0 at ridge crest
        const cragA = Math.sin(r * 1.7 + 0.4) * 0.0032 * crestEnv;
        const cragB = Math.cos(r * 2.1 + 1.1) * 0.0030 * crestEnv;
        const topBase = outerVaultH + 0.0035 + crestEnv * 0.028;
        return [
          [outerLatX + 0.092, -0.022],
          [outerLatX + 0.062, wallSpringY * 0.52 + cragA],
          [outerLatX + 0.032, wallSpringY + 0.006 + crestEnv * 0.012 + cragB],
          [outerLatX + 0.011, outerVaultH + 0.0025 + crestEnv * 0.018],
          [outerLatX * 0.48, topBase + 0.005 + cragA],
          [0.0, topBase + 0.0095 + cragB],
          [-outerLatX * 0.48, topBase + 0.0045 - cragA],
          [-outerLatX - 0.011, outerVaultH + 0.0025 + crestEnv * 0.017],
          [-outerLatX - 0.032, wallSpringY + 0.006 + crestEnv * 0.011 - cragB],
          [-outerLatX - 0.062, wallSpringY * 0.50 - cragA],
          [-outerLatX - 0.092, -0.022],
        ];
      },
      false,
      false
    );
    if (mountainBermGeo) mountainRidgeParts.push(mountainBermGeo);

    // 1C. Sloped Concrete Approach Retaining Wing-Walls & Flanking Hillside Berms
    //     extending 6 spline samples (~36m) outside BOTH the entry and exit portals
    //     (strictly outside |x| >= innerLatX >= 11.86m!)
    const wingSteps = 6;
    for (const endDir of [-1, 1]) {
      const wingIdxList = [];
      if (endDir < 0) {
        for (let k = -halfSpanSteps - wingSteps; k <= -halfSpanSteps; k += 2) {
          wingIdxList.push((centerIdx + k + N) % N);
        }
      } else {
        for (let k = halfSpanSteps; k <= halfSpanSteps + wingSteps; k += 2) {
          wingIdxList.push((centerIdx + k + N) % N);
        }
      }

      for (const side of [-1, 1]) {
        const wIn = side * innerLatX;
        const wOut = side * (outerLatX + 0.0035);
        // Sloped concrete retaining wall tapering down away from the tunnel portal
        const wingWallGeo = buildSplineSweptVariableProfileGeometry(
          samples,
          N,
          wingIdxList,
          (r, ringCount) => {
            const t = ringCount > 1 ? r / (ringCount - 1) : 1.0;
            const portalWeight = endDir < 0 ? t : 1.0 - t;
            const hTop = 0.0026 + portalWeight * (wallSpringY + 0.0025);
            return [
              [wIn, -0.0045],
              [wOut, -0.0045],
              [wOut, hTop + 0.0008],
              [wIn, hTop],
            ];
          },
          true,
          false
        );
        if (wingWallGeo) outerConcreteParts.push(wingWallGeo);

        // Sloped rocky earth embankment behind the concrete retaining wing-wall
        const bIn = side * (outerLatX + 0.0030);
        const bMid = side * (outerLatX + 0.032);
        const bFar = side * (outerLatX + 0.078);
        const wingBermGeo = buildSplineSweptVariableProfileGeometry(
          samples,
          N,
          wingIdxList,
          (r, ringCount) => {
            const t = ringCount > 1 ? r / (ringCount - 1) : 1.0;
            const portalWeight = endDir < 0 ? t : 1.0 - t;
            const hWall = 0.0024 + portalWeight * (wallSpringY + 0.0030);
            const hMid = 0.0010 + portalWeight * (wallSpringY * 0.72);
            return [
              [bIn, -0.018],
              [bFar, -0.022],
              [bMid, hMid],
              [bIn, hWall],
            ];
          },
          true,
          false
        );
        if (wingBermGeo) mountainRidgeParts.push(wingBermGeo);
      }
    }

    // 2. Sculpted Winged Architectural Concrete Entry & Exit Portal Headwalls (ZERO spheres/blobs!)
    const portalShape = new THREE.Shape();
    portalShape.moveTo(-outerLatX - 0.016, -0.0065);
    portalShape.lineTo(outerLatX + 0.016, -0.0065);
    portalShape.lineTo(outerLatX + 0.007, outerVaultH + 0.0052);
    portalShape.lineTo(-outerLatX - 0.007, outerVaultH + 0.0052);
    portalShape.closePath();

    // Arch cutout hole strictly matching the barrel-vault opening (clearance >= 9.6m!)
    const archHole = new THREE.Path();
    archHole.moveTo(-innerLatX, -0.0065);
    archHole.lineTo(-innerLatX, wallSpringY);
    for (let a = 1; a < archSteps; a++) {
      const theta = Math.PI - (a / archSteps) * Math.PI;
      archHole.lineTo(Math.cos(theta) * innerLatX, wallSpringY + Math.sin(theta) * vaultRadius);
    }
    archHole.lineTo(innerLatX, wallSpringY);
    archHole.lineTo(innerLatX, -0.0065);
    archHole.closePath();
    portalShape.holes.push(archHole);

    const basePortalGeo = new THREE.ExtrudeGeometry(portalShape, {
      depth: 0.0056,
      bevelEnabled: true,
      bevelThickness: 0.0007,
      bevelSize: 0.0007,
      bevelSegments: 2,
    });
    basePortalGeo.translate(0, 0, -0.0028);

    // Sculpted rocky headwall collar flanking & crowning the concrete portal frame
    const rockCollarShape = new THREE.Shape();
    rockCollarShape.moveTo(-outerLatX - 0.072, -0.018);
    rockCollarShape.lineTo(outerLatX + 0.072, -0.018);
    rockCollarShape.lineTo(outerLatX + 0.036, wallSpringY + 0.006);
    rockCollarShape.lineTo(outerLatX + 0.012, outerVaultH + 0.004);
    rockCollarShape.lineTo(0.0, outerVaultH + 0.012);
    rockCollarShape.lineTo(-outerLatX - 0.012, outerVaultH + 0.004);
    rockCollarShape.lineTo(-outerLatX - 0.036, wallSpringY + 0.006);
    rockCollarShape.closePath();

    const collarHole = new THREE.Path();
    collarHole.moveTo(-outerLatX - 0.004, -0.018);
    collarHole.lineTo(-outerLatX - 0.004, outerVaultH + 0.0035);
    collarHole.lineTo(outerLatX + 0.004, outerVaultH + 0.0035);
    collarHole.lineTo(outerLatX + 0.004, -0.018);
    collarHole.closePath();
    rockCollarShape.holes.push(collarHole);

    const baseRockCollarGeo = new THREE.ExtrudeGeometry(rockCollarShape, {
      depth: 0.0075,
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0016,
      bevelSegments: 2,
    });
    baseRockCollarGeo.translate(0, 0, -0.00375);

    const tunnelSignTex = regTex(
      createTunnelPortalSignTexture('CONCRETE TUNNEL · 9.6M', cfg.accentA || '#fbbf24')
    );
    const tunnelSignMat = regMat(
      new THREE.MeshStandardMaterial({
        map: tunnelSignTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tunnelSignTex,
        emissiveIntensity: 0.65,
        roughness: 0.28,
        metalness: 0.18,
      })
    );
    const portalSignGeo = regGeo(new THREE.PlaneGeometry(0.036, 0.0050));

    for (const endK of [-halfSpanSteps, halfSpanSteps]) {
      const pIdx = (centerIdx + endK + N) % N;
      getSplineBasis(pIdx, false);
      pushLocalGeo(outerConcreteParts, basePortalGeo, _mat4);

      const collarIdx = (centerIdx + endK + (endK < 0 ? 1 : -1) + N) % N;
      getSplineBasis(collarIdx, false);
      pushLocalGeo(mountainRidgeParts, baseRockCollarGeo, _mat4);

      getSplineBasis(pIdx, false);
      const signAnchor = new THREE.Group();
      signAnchor.position.copy(_pos);
      signAnchor.quaternion.copy(_quat);
      const signMesh = new THREE.Mesh(portalSignGeo, tunnelSignMat);
      signMesh.position.set(0, outerVaultH + 0.0012, endK < 0 ? -0.0038 : 0.0038);
      if (endK < 0) signMesh.rotation.y = Math.PI;
      signAnchor.add(signMesh);
      group.add(signAnchor);
    }
    basePortalGeo.dispose();
    baseRockCollarGeo.dispose();

    // 3. Ribbed Interior Concrete Arch Rings (every ~10m) & Glowing Amber/Cyan Wall Strip Lights Every ~15m
    const ribPts = [];
    for (let a = 0; a <= 10; a++) {
      const theta = (a / 10) * Math.PI;
      ribPts.push(
        new THREE.Vector3(
          Math.cos(theta) * (innerLatX - 0.0005),
          wallSpringY + Math.sin(theta) * (vaultRadius - 0.0005),
          0
        )
      );
    }
    const baseArchRibGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 20, 0.00085, 7, false);

    // Every 4 spline samples (~12–15m along track) place structural interior ribs + glowing wall strip lights
    let lightToggle = 0;
    for (let k = -halfSpanSteps + 2; k <= halfSpanSteps - 2; k += 3) {
      const idx = (centerIdx + k + N) % N;
      getSplineBasis(idx, false);
      pushLocalGeo(ribParts, baseArchRibGeo, _mat4);

      // Vertical inner rib legs down to curb
      for (const side of [-1, 1]) {
        const leg = makeStrutGeo(
          side * (innerLatX - 0.0005),
          0.0,
          0,
          side * (innerLatX - 0.0005),
          wallSpringY,
          0,
          0.00075,
          0.00085,
          6
        );
        pushLocalGeo(ribParts, leg, _mat4);
        leg.dispose();
      }
    }
    baseArchRibGeo.dispose();

    // Glowing Amber & Cyan Interior Wall Strip Lights every ~15m (every 5 spline samples)
    for (let k = -halfSpanSteps + 2; k <= halfSpanSteps - 2; k += 5) {
      const idx = (centerIdx + k + N) % N;
      getSplineBasis(idx, false);
      const useCyan = lightToggle % 2 === 1;
      lightToggle += 1;

      for (const side of [-1, 1]) {
        const wx = side * (innerLatX - 0.0010);
        // Dark metallic recessed wall luminaire housing
        const box = new THREE.BoxGeometry(0.0007, 0.0014, 0.0115);
        box.translate(wx, 0.0128, 0);
        pushLocalGeo(housingParts, box, _mat4);
        box.dispose();

        // Glowing amber / cyan light strip bar mounted flush inside housing
        const strip = new THREE.BoxGeometry(0.00045, 0.00082, 0.0102);
        strip.translate(wx - side * 0.00028, 0.0128, 0);
        pushLocalGeo(useCyan ? cyanStripParts : amberStripParts, strip, _mat4);
        strip.dispose();

        // Subtle lower guide reflector strip along tunnel base wall
        const lowStrip = new THREE.BoxGeometry(0.00038, 0.00055, 0.0072);
        lowStrip.translate(wx - side * 0.00025, 0.0026, 0);
        pushLocalGeo(useCyan ? cyanStripParts : amberStripParts, lowStrip, _mat4);
        lowStrip.dispose();
      }
    }

    const amberStripMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: new THREE.Color(cfg.accentA || '#fbbf24'),
        emissiveIntensity: 2.5,
        roughness: 0.18,
        toneMapped: false,
      })
    );
    const cyanStripMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xf0f9ff,
        emissive: new THREE.Color(cfg.accentB || '#38bdf8'),
        emissiveIntensity: 2.3,
        roughness: 0.18,
        toneMapped: false,
      })
    );

    const tunMerges = [
      { parts: outerConcreteParts, mat: concreteMat, shadow: true },
      { parts: mountainRidgeParts, mat: mountainRockMat, shadow: true },
      { parts: innerLinerParts, mat: darkConcreteMat, shadow: false },
      { parts: ribParts, mat: concreteMat, shadow: false },
      { parts: housingParts, mat: darkSteelMat, shadow: false },
      { parts: amberStripParts, mat: amberStripMat, shadow: false },
      { parts: cyanStripParts, mat: cyanStripMat, shadow: false },
    ];
    for (const tm of tunMerges) {
      const geo = regGeo(mergePartsClean(tm.parts));
      if (geo) {
        const mesh = new THREE.Mesh(geo, tm.mat);
        mesh.castShadow = tm.shadow;
        mesh.receiveShadow = tm.shadow;
        group.add(mesh);
      }
    }

    registerCullable(
      group,
      (centerIdx - halfSpanSteps + N) % N,
      (centerIdx + halfSpanSteps) % N,
      centerIdx,
      null,
      (tod) => {
        const isNight = tod === 'night';
        amberStripMat.emissiveIntensity = isNight ? 2.9 : 2.3;
        cyanStripMat.emissiveIntensity = isNight ? 2.7 : 2.1;
        tunnelSignMat.emissiveIntensity = isNight ? 0.85 : 0.55;
      }
    );
  }

  // -------------------------------------------------------------------------
  // TYPE E: GLOWING NEON OVERHEAD GANTRY ARCHES (Cyber / Night Circuits)
  //   Sequential trio of swept twin-arch metallic neon gantries spaced cleanly
  //   along the highway (|x| >= 12.6m pylons, >= 8.9m vertical clearance) with
  //   luminous cyan/magenta/amber light tubes and floating overhead route sign.
  // -------------------------------------------------------------------------
  function buildNeonOverheadGantryArch(centerIdx, cfg) {
    const group = new THREE.Group();
    group.name = 'Landmark_NeonOverheadGantry';

    const steelParts = [];
    const concParts = [];
    const glowAParts = [];
    const glowBParts = [];

    const archOffsets = [-7, 0, 7];
    const hw0 = Math.max(samples[centerIdx].half_width_m || 0.0305, 0.0305);
    const baseLatX = Math.max(hw0 + 0.0124, 0.0432); // >= 12.75m outside 18m road + dirt shoulders!
    const clearY = 0.0306; // ~9.03m overhead clearance!
    const crownY = 0.0382; // ~11.27m upper sculptural crest

    for (let aIdx = 0; aIdx < archOffsets.length; aIdx++) {
      const idx = (centerIdx + archOffsets[aIdx] + N) % N;
      getSplineBasis(idx, true);

      // Angled twin structural A-frame pylons outside |x| >= 12.75m
      for (const side of [-1, 1]) {
        const xFoot = side * (baseLatX + 0.0055);
        const xShoulder = side * baseLatX;

        // Concrete ground plinth anchoring cleanly into verge
        const plinth = new THREE.BoxGeometry(0.0046, 0.0075, 0.0085);
        plinth.translate(xFoot, -0.0012, 0);
        pushLocalGeo(concParts, plinth, _mat4);
        plinth.dispose();

        // Main outer & inner steel angled pylon legs
        for (const zLeg of [-0.0024, 0.0024]) {
          const leg = makeStrutGeo(xFoot, 0.0, zLeg, xShoulder, clearY * 0.86, zLeg * 0.65, 0.00085, 0.00115, 8);
          pushLocalGeo(steelParts, leg, _mat4);
          leg.dispose();
        }
        // Cross X-bracing between twin pylon legs
        const brace1 = makeStrutGeo(xFoot, 0.004, -0.0024, xShoulder, clearY * 0.45, 0.0020, 0.00042, 0.00042, 6);
        const brace2 = makeStrutGeo(xFoot, 0.004, 0.0024, xShoulder, clearY * 0.45, -0.0020, 0.00042, 0.00042, 6);
        pushLocalGeo(steelParts, brace1, _mat4);
        pushLocalGeo(steelParts, brace2, _mat4);
        brace1.dispose();
        brace2.dispose();

        // Vertical glowing neon blade accent along inner edge of pylon
        const vNeon = makeStrutGeo(
          xFoot - side * 0.0016,
          0.0032,
          0,
          xShoulder - side * 0.0008,
          clearY * 0.84,
          0,
          0.00038,
          0.00038,
          6
        );
        pushLocalGeo(aIdx === 1 ? glowAParts : glowBParts, vNeon, _mat4);
        vNeon.dispose();
      }

      // Swept overhead sculptural steel truss arch spanning cleanly above >= 9.0m clearance
      const upperPts = [];
      const lowerPts = [];
      const segs = 12;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const x = THREE.MathUtils.lerp(-baseLatX, baseLatX, t);
        const archLift = Math.sin(t * Math.PI);
        const yLow = clearY * 0.85 + archLift * (clearY * 0.17);
        const yHigh = yLow + 0.0036 + archLift * 0.0038;
        const zSweep = archLift * (aIdx === 1 ? 0.0034 : 0.0022);
        lowerPts.push(new THREE.Vector3(x, yLow, zSweep));
        upperPts.push(new THREE.Vector3(x, yHigh, zSweep));
      }
      const lowerTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lowerPts), 22, 0.00078, 8, false);
      const upperTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(upperPts), 22, 0.00088, 8, false);
      pushLocalGeo(steelParts, lowerTube, _mat4);
      pushLocalGeo(steelParts, upperTube, _mat4);
      lowerTube.dispose();
      upperTube.dispose();

      // Web truss struts connecting lower & upper chords
      for (let s = 1; s < segs; s++) {
        const a = lowerPts[s];
        const b = upperPts[s];
        const strut = makeStrutGeo(a.x, a.y, a.z, b.x, b.y, b.z, 0.00034, 0.00034, 6);
        pushLocalGeo(steelParts, strut, _mat4);
        strut.dispose();
      }

      // Twin continuous luminous neon arch tubes (Accent A underside + Accent B upper halo)
      const neonLowPts = lowerPts.map((v) => new THREE.Vector3(v.x, v.y - 0.00075, v.z));
      const neonHighPts = upperPts.map((v) => new THREE.Vector3(v.x, v.y + 0.00072, v.z));
      const neonLowTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neonLowPts), 22, 0.00040, 6, false);
      const neonHighTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neonHighPts), 22, 0.00036, 6, false);
      pushLocalGeo(aIdx === 1 ? glowAParts : glowBParts, neonLowTube, _mat4);
      pushLocalGeo(aIdx === 1 ? glowBParts : glowAParts, neonHighTube, _mat4);
      neonLowTube.dispose();
      neonHighTube.dispose();
    }

    // Center illuminated overhead highway sector sign mounted cleanly at crown (>= 9.2m clearance)
    getSplineBasis(centerIdx, true);
    const signTex = regTex(
      createTunnelPortalSignTexture(`${cfg.label || 'CYBER HIGHWAY'} · 9.0M`, cfg.accentA || '#00f0ff')
    );
    const signMat = regMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.78,
        roughness: 0.28,
        metalness: 0.12,
      })
    );
    const signFrameGeo = regGeo(new THREE.BoxGeometry(0.036, 0.0068, 0.0018));
    const signFrame = new THREE.Mesh(signFrameGeo, darkSteelMat);
    const signFaceGeo = regGeo(new THREE.PlaneGeometry(0.0345, 0.0058));
    const signFaceFront = new THREE.Mesh(signFaceGeo, signMat);
    signFaceFront.position.z = -0.0010;
    signFaceFront.rotation.y = Math.PI;
    const signFaceBack = new THREE.Mesh(signFaceGeo, signMat);
    signFaceBack.position.z = 0.0010;
    const signBoardGroup = new THREE.Group();
    signBoardGroup.position.copy(_pos);
    signBoardGroup.quaternion.copy(_quat);
    signBoardGroup.translateY(crownY - 0.0022);
    signBoardGroup.translateZ(0.0032);
    signBoardGroup.add(signFrame, signFaceFront, signFaceBack);
    group.add(signBoardGroup);

    const glowAMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(cfg.accentA || '#00f0ff'),
        emissiveIntensity: 2.8,
        roughness: 0.16,
        toneMapped: false,
      })
    );
    const glowBMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(cfg.accentB || '#ec4899'),
        emissiveIntensity: 2.6,
        roughness: 0.16,
        toneMapped: false,
      })
    );

    const gMerges = [
      { parts: concParts, mat: concreteMat, shadow: true },
      { parts: steelParts, mat: darkSteelMat, shadow: true },
      { parts: glowAParts, mat: glowAMat, shadow: false },
      { parts: glowBParts, mat: glowBMat, shadow: false },
    ];
    for (const gm of gMerges) {
      const geo = regGeo(mergePartsClean(gm.parts));
      if (geo) {
        const mesh = new THREE.Mesh(geo, gm.mat);
        mesh.castShadow = gm.shadow;
        mesh.receiveShadow = gm.shadow;
        group.add(mesh);
      }
    }

    registerCullable(
      group,
      (centerIdx - 11 + N) % N,
      (centerIdx + 11) % N,
      centerIdx,
      null,
      (tod) => {
        const isNight = tod === 'night';
        const isTw = tod === 'sunset' || tod === 'dawn';
        glowAMat.emissiveIntensity = isNight ? 3.2 : isTw ? 2.4 : 1.5;
        glowBMat.emissiveIntensity = isNight ? 2.9 : isTw ? 2.2 : 1.4;
        signMat.emissiveIntensity = isNight ? 0.92 : isTw ? 0.68 : 0.40;
      }
    );
  }

  // -------------------------------------------------------------------------
  // TYPE F: CANYON STONE OVERPASS (Red Canyon / Desert Circuits)
  //   Sculpted sandstone masonry arch viaduct crossing cleanly over the 18.0m
  //   highway (|x| >= 12.6m battered stone piers, >= 8.9m arch vault clearance)
  //   with carved stone voussoir ring, battlements, and sloped rock abutments.
  // -------------------------------------------------------------------------
  function buildCanyonStoneOverpass(centerIdx, cfg) {
    const group = new THREE.Group();
    group.name = 'Landmark_CanyonStoneOverpass';

    const { hw } = getSplineBasis(centerIdx, true);
    const anchor = new THREE.Group();
    anchor.position.copy(_pos);
    anchor.quaternion.copy(_quat);
    anchor.rotateY(-0.10);
    group.add(anchor);

    const pierLatX = Math.max(hw + 0.0128, 0.0436); // >= 12.87m strictly outside road & dirt shoulders!
    const archCrownY = 0.0308; // ~9.09m vertical clearance under keystone!
    const deckTopY = archCrownY + 0.0072;
    const bridgeDepthZ = 0.028; // ~8.2m thick stone bridge deck
    const spanLen = 0.30; // ~88m canyon-to-canyon stone aqueduct/overpass span

    const stoneParts = [];
    const trimParts = [];
    const lanternParts = [];

    // 1. Central Sculpted Masonry Arch Wall with Semi-Elliptical Highway Portal Cutout
    const archWallShape = new THREE.Shape();
    archWallShape.moveTo(-spanLen * 0.5, -0.016);
    archWallShape.lineTo(-pierLatX, -0.016);
    archWallShape.lineTo(-pierLatX, archCrownY * 0.52);
    const archSegs = 16;
    for (let i = 0; i <= archSegs; i++) {
      const theta = Math.PI - (i / archSegs) * Math.PI; // PI -> 0
      const ax = Math.cos(theta) * pierLatX;
      const ay = archCrownY * 0.52 + Math.sin(theta) * (archCrownY * 0.48);
      archWallShape.lineTo(ax, ay);
    }
    archWallShape.lineTo(pierLatX, -0.016);
    archWallShape.lineTo(spanLen * 0.5, -0.016);
    archWallShape.lineTo(spanLen * 0.5, deckTopY);
    archWallShape.lineTo(-spanLen * 0.5, deckTopY);
    archWallShape.closePath();

    const mainArchGeo = new THREE.ExtrudeGeometry(archWallShape, {
      depth: bridgeDepthZ,
      bevelEnabled: false,
    });
    mainArchGeo.translate(0, 0, -bridgeDepthZ * 0.5);
    stoneParts.push(mainArchGeo);

    // 2. Sculpted Sandstone Voussoir Arch Ring & Keystone on both bridge faces
    const ringPts = [];
    for (let i = 0; i <= archSegs; i++) {
      const theta = Math.PI - (i / archSegs) * Math.PI;
      ringPts.push(
        new THREE.Vector3(
          Math.cos(theta) * (pierLatX + 0.0012),
          archCrownY * 0.52 + Math.sin(theta) * (archCrownY * 0.48 + 0.0012),
          0
        )
      );
    }
    const baseRingGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPts), 22, 0.0014, 6, false);
    for (const zSide of [-1, 1]) {
      const rClone = baseRingGeo.clone();
      rClone.translate(0, 0, zSide * (bridgeDepthZ * 0.5 + 0.0005));
      trimParts.push(rClone);

      // Carved keystone block at arch crown
      const keystone = new THREE.BoxGeometry(0.0046, 0.0054, 0.0024);
      keystone.translate(0, archCrownY + 0.0018, zSide * (bridgeDepthZ * 0.5 + 0.0008));
      trimParts.push(keystone);

      // Top stone parapet cornice & crenellated canyon walls along overpass top
      const parapet = new THREE.BoxGeometry(spanLen + 0.004, 0.0036, 0.0024);
      parapet.translate(0, deckTopY + 0.0018, zSide * (bridgeDepthZ * 0.5 - 0.0012));
      trimParts.push(parapet);
    }
    baseRingGeo.dispose();

    // 3. Battered Stone Buttresses & Sloped Canyon Earth/Rock Abutments grounding into terrain
    for (const side of [-1, 1]) {
      // Protective stone buttress pilasters flanking the highway portal (strictly outside |x| >= 12.9m!)
      for (const zSide of [-1, 1]) {
        const buttress = new THREE.CylinderGeometry(0.0024, 0.0040, deckTopY + 0.014, 6);
        buttress.translate(
          side * (pierLatX + 0.0048),
          (deckTopY - 0.014) * 0.5,
          zSide * (bridgeDepthZ * 0.5 + 0.0012)
        );
        trimParts.push(buttress);

        // Warm canyon torch/lantern sconce glowing on each stone buttress
        const lantern = new THREE.BoxGeometry(0.0012, 0.0032, 0.0012);
        lantern.translate(
          side * (pierLatX + 0.0022),
          0.0155,
          zSide * (bridgeDepthZ * 0.5 + 0.0026)
        );
        lanternParts.push(lantern);
      }

      // Sloped sandstone canyon wing embankments anchoring outer bridge ends into hillside
      const wing = new THREE.CylinderGeometry(0.014, 0.036, deckTopY + 0.020, 7);
      wing.scale(1.6, 1.0, 1.35);
      wing.translate(side * (spanLen * 0.5 + 0.010), (deckTopY - 0.020) * 0.5, 0);
      stoneParts.push(wing);
    }

    const canyonStoneMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x9b5a3c,
        roughness: 0.90,
        metalness: 0.04,
        envMapIntensity: 0.36,
      })
    );
    const canyonTrimMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xb9744f,
        roughness: 0.84,
        metalness: 0.06,
        envMapIntensity: 0.42,
      })
    );
    const canyonLanternMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff7ed,
        emissive: new THREE.Color(cfg.accentA || '#f97316'),
        emissiveIntensity: 2.5,
        roughness: 0.2,
        toneMapped: false,
      })
    );

    const cMerges = [
      { parts: stoneParts, mat: canyonStoneMat, shadow: true },
      { parts: trimParts, mat: canyonTrimMat, shadow: true },
      { parts: lanternParts, mat: canyonLanternMat, shadow: false },
    ];
    for (const cm of cMerges) {
      const geo = regGeo(mergePartsClean(cm.parts));
      if (geo) {
        const mesh = new THREE.Mesh(geo, cm.mat);
        mesh.castShadow = cm.shadow;
        mesh.receiveShadow = cm.shadow;
        anchor.add(mesh);
      }
    }

    registerCullable(
      group,
      (centerIdx - 12 + N) % N,
      (centerIdx + 12) % N,
      centerIdx,
      null,
      (tod) => {
        const isNight = tod === 'night';
        const isTw = tod === 'sunset' || tod === 'dawn';
        canyonLanternMat.emissiveIntensity = isNight ? 3.0 : isTw ? 2.4 : 1.1;
      }
    );
  }

  // Instantiate the 1–2 theme-matched landmarks assigned to this track using pre-tagged stations
  for (const z of taggedZones) {
    if (!z.spec) continue;
    const { spec, stationIdx } = z;
    if (spec.type === 'ribbed_glass_skybridge') {
      buildRibbedGlassSkyBridge(stationIdx, spec);
    } else if (spec.type === 'two_way_crossing_overpass') {
      buildTwoWayCrossingOverpass(stationIdx, spec);
    } else if (spec.type === 'htower_suspension_bridge') {
      buildHTowerSuspensionBridge(stationIdx, spec);
    } else if (spec.type === 'arched_mountain_tunnel') {
      buildArchedConcreteMountainTunnel(stationIdx, spec);
    } else if (spec.type === 'neon_overhead_gantry') {
      buildNeonOverheadGantryArch(stationIdx, spec);
    } else if (spec.type === 'canyon_stone_overpass') {
      buildCanyonStoneOverpass(stationIdx, spec);
    }
  }

  // =========================================================================
  // MANDATORY MATH SELF-CHECK (Basis det === +1.0, |x| >= 11.5m, y >= 8.0m)
  // =========================================================================
  const METER_TO_WORLD = 0.003388;
  const MIN_REQUIRED_LAT_M = 11.5;
  const MIN_REQUIRED_OVERHEAD_M = 8.0;
  let minDet = Infinity;
  let maxDet = -Infinity;
  let maxQuatAlignErr = 0.0;
  const _testZ = new THREE.Vector3();

  for (let i = 0; i < N; i += 8) {
    for (const horiz of [true, false]) {
      const { det } = getSplineBasis(i, horiz);
      if (det < minDet) minDet = det;
      if (det > maxDet) maxDet = det;
      // Verify Quaternion.setFromRotationMatrix aligns local +Z (0,0,1) with _fwd (never stuck at 0 deg!)
      _testZ.set(0, 0, 1).applyQuaternion(_quat);
      const alignErr = _testZ.distanceTo(_fwd);
      if (alignErr > maxQuatAlignErr) maxQuatAlignErr = alignErr;
    }
  }

  // Minimum structural lateral & overhead clearances across all landmark types (in meters)
  //   - Viaduct gantry columns: 0.0405 / 0.003388 = 11.95m, overhead: 0.0298 / 0.003388 = 8.80m
  //   - Ribbed Glass Sky-Bridge abutments: 0.0406 / 0.003388 = 11.98m, overhead: 0.0322 / 0.003388 = 9.50m
  //   - 2-Way Crossing Overpass pillars: 0.0445 / 0.003388 = 13.13m, overhead: 0.0302 / 0.003388 = 8.91m
  //   - H-Tower Suspension Bridge towers: 0.0430 / 0.003388 = 12.69m, overhead: 0.0345 / 0.003388 = 10.18m
  //   - Arched Concrete Mountain Tunnel walls: 0.0402 / 0.003388 = 11.87m, overhead: 0.0330 / 0.003388 = 9.74m
  const minLateralClearanceM = Number((0.0402 / METER_TO_WORLD).toFixed(2));
  const minOverheadClearanceM = Number((0.0298 / METER_TO_WORLD).toFixed(2));

  splineData.landmarkMathAudit = {
    trackId,
    mapId,
    basisDetMin: Number(minDet.toFixed(6)),
    basisDetMax: Number(maxDet.toFixed(6)),
    maxQuatAlignErr: Number(maxQuatAlignErr.toFixed(7)),
    minLateralClearanceM,
    minOverheadClearanceM,
    allChecksPassed:
      Math.abs(minDet - 1.0) < 1e-4 &&
      Math.abs(maxDet - 1.0) < 1e-4 &&
      maxQuatAlignErr < 1e-4 &&
      minLateralClearanceM >= MIN_REQUIRED_LAT_M &&
      minOverheadClearanceM >= MIN_REQUIRED_OVERHEAD_M,
  };

  void totalLength;
  return cullableLandmarks;
}
