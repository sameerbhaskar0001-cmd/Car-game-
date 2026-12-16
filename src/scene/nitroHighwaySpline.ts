import * as THREE from 'three';
import { WORLD_UNITS_PER_METER } from '../rendering/worldScale';

/**
 * Nitro Highway Continuous Curving Spline & Biome Weight System
 * Adapted cleanly from `roadSpline.js` + `roadAsset.js` and normalized to Chase Master's
 * world scale (`WORLD_UNITS_PER_METER = 0.003388`, `295.16` meters per world unit).
 */

export interface NitroRoadFrameMeters {
  readonly sM: number;
  readonly xM: number;
  readonly yM: number;
  readonly xWu: number;
  readonly yWu: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly bankRad: number;
  readonly dxds: number;
  readonly dyds: number;
}

export function evaluateNitroSplineMeters(sM: number): {
  x: number;
  dxds: number;
  d2xds2: number;
  y: number;
  dyds: number;
} {
  const s = Number.isFinite(sM) ? sM : 0;
  // Multi-harmonic gentle highway sweep + rolling grade hills (in meters)
  const w1 = 0.0021;
  const w2 = 0.00085;
  const w3 = 0.0036;
  const x =
    Math.sin(s * w1) * 42.0 +
    Math.cos(s * w2) * 64.0 +
    Math.sin(s * w3 + 1.2) * 14.0;
  const dxds =
    Math.cos(s * w1) * 42.0 * w1 -
    Math.sin(s * w2) * 64.0 * w2 +
    Math.cos(s * w3 + 1.2) * 14.0 * w3;
  const d2xds2 =
    -Math.sin(s * w1) * 42.0 * w1 * w1 -
    Math.cos(s * w2) * 64.0 * w2 * w2 -
    Math.sin(s * w3 + 1.2) * 14.0 * w3 * w3;

  const wy1 = 0.0018;
  const wy2 = 0.0042;
  const y = Math.sin(s * wy1) * 5.2 + Math.cos(s * wy2) * 1.4;
  const dyds = Math.cos(s * wy1) * 5.2 * wy1 - Math.sin(s * wy2) * 1.4 * wy2;

  return { x, dxds, d2xds2, y, dyds };
}

export function evaluateNitroRoadAtDistanceM(sM: number): NitroRoadFrameMeters {
  const { x, dxds, d2xds2, y, dyds } = evaluateNitroSplineMeters(sM);
  const yawRad = -Math.atan(dxds);
  const pitchRad = Math.atan(dyds);
  const bankRad = Math.max(-0.085, Math.min(0.085, d2xds2 * 720));
  return {
    sM,
    xM: x,
    yM: y,
    xWu: x * WORLD_UNITS_PER_METER,
    yWu: y * WORLD_UNITS_PER_METER,
    yawRad,
    pitchRad,
    bankRad,
    dxds,
    dyds,
  };
}

export function getNitroRoadFrameWu(roadDistanceM: number, offsetZ_Wu: number): NitroRoadFrameMeters {
  const offsetM = offsetZ_Wu / WORLD_UNITS_PER_METER;
  return evaluateNitroRoadAtDistanceM(roadDistanceM - offsetM);
}

function smoothstep01(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

const BIOME_CYCLE_M = 6600;
const BIOME_DEFS = [
  { id: 'mountain', label: 'ALPINE PEAKS', center: 0.08, width: 0.14 },
  { id: 'river', label: 'RIVERSIDE EXPRESS', center: 0.25, width: 0.17 },
  { id: 'forest', label: 'TIMBERLAND PINES', center: 0.42, width: 0.15 },
  { id: 'canyon', label: 'RED ROCK CANYON', center: 0.59, width: 0.14 },
  { id: 'valley', label: 'GRAND VALLEY', center: 0.76, width: 0.14 },
  { id: 'viaduct', label: 'SKYLINE VIADUCT', center: 0.92, width: 0.13 },
] as const;

export interface NitroHighwayBiomeSample {
  readonly weights: Record<string, number>;
  readonly dominantId: string;
  readonly dominantLabel: string;
  readonly riverPresence: number;
  readonly riverSide: number;
  readonly riverCenterOffsetM: number;
  readonly riverHalfWidthM: number;
  readonly viaductWeight: number;
  readonly canyonWeight: number;
  readonly forestWeight: number;
  readonly valleyWeight: number;
  readonly mountainWeight: number;
}

export function getNitroBiomeAtDistanceM(sM: number): NitroHighwayBiomeSample {
  const posS = Math.max(0, sM);
  const phase = (((posS % BIOME_CYCLE_M) + BIOME_CYCLE_M) % BIOME_CYCLE_M) / BIOME_CYCLE_M;

  const weights: Record<string, number> = {
    mountain: 0,
    river: 0,
    forest: 0,
    canyon: 0,
    valley: 0,
    viaduct: 0,
  };
  let total = 0;
  let dominantId = 'mountain';
  let dominantLabel = 'ALPINE PEAKS';
  let maxW = -1;

  for (const b of BIOME_DEFS) {
    let dist = Math.abs(phase - b.center);
    if (dist > 0.5) dist = 1 - dist;
    const w = 1 - smoothstep01(b.width * 0.38, b.width * 1.15, dist);
    weights[b.id] = w;
    total += w;
    if (w > maxW) {
      maxW = w;
      dominantId = b.id;
      dominantLabel = b.label;
    }
  }

  if (total > 0.001) {
    for (const k of Object.keys(weights)) weights[k] /= total;
  } else {
    weights.mountain = 1;
  }

  const introRiverBoost =
    smoothstep01(20, 140, posS) * (1 - smoothstep01(820, 1150, posS)) * 0.92;
  const riverPresence = Math.max(
    introRiverBoost,
    Math.min(1, weights.river * 1.4 + weights.valley * 0.55 + weights.viaduct * 0.88)
  );
  const macroIdx = Math.floor(posS / BIOME_CYCLE_M);
  const riverSide = macroIdx % 2 === 0 ? -1 : 1;
  const meander = 6.5 * Math.sin(posS * 0.0041) + 3.5 * Math.cos(posS * 0.0017);

  return {
    weights,
    dominantId,
    dominantLabel,
    riverPresence,
    riverSide,
    riverCenterOffsetM: riverSide * (56.0 + weights.viaduct * 10 + meander),
    riverHalfWidthM: 28.0 + 4.0 * Math.sin(posS * 0.0033),
    viaductWeight: weights.viaduct,
    canyonWeight: weights.canyon,
    forestWeight: weights.forest,
    valleyWeight: weights.valley,
    mountainWeight: weights.mountain,
  };
}

/**
 * Builds an elevation- & curve-aware asphalt ribbon geometry in Chase Master world units
 * (`WORLD_UNITS_PER_METER = 0.003388`) with curved lateral UVs (`vUv.x in [0..1]`) so
 * `asphaltSheen.ts` drying grooves & puddles follow curves organically.
 */
export function buildCurvedRoadRibbonGeometry(
  halfWidthM: number,
  sliceCount = 64,
  stepMeters = 12.0,
  startMeters = 36.0
): THREE.BufferGeometry {
  const count = Math.max(2, sliceCount);
  const positions = new Float32Array(count * 2 * 3);
  const normals = new Float32Array(count * 2 * 3);
  const uvs = new Float32Array(count * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const s = startMeters - i * stepMeters;
    const f = evaluateNitroRoadAtDistanceM(s);
    const zWu = -s * WORLD_UNITS_PER_METER;
    const hwWu = halfWidthM * WORLD_UNITS_PER_METER;
    const cosBank = Math.cos(f.bankRad);
    const sinBank = Math.sin(f.bankRad);

    const lx = f.xWu - hwWu * cosBank;
    const ly = f.yWu - hwWu * sinBank;
    const rx = f.xWu + hwWu * cosBank;
    const ry = f.yWu + hwWu * sinBank;

    const pBase = i * 6;
    positions[pBase] = lx;
    positions[pBase + 1] = ly;
    positions[pBase + 2] = zWu;
    positions[pBase + 3] = rx;
    positions[pBase + 4] = ry;
    positions[pBase + 5] = zWu;

    const nx = -sinBank;
    const ny = cosBank;
    normals[pBase] = nx;
    normals[pBase + 1] = ny;
    normals[pBase + 2] = 0;
    normals[pBase + 3] = nx;
    normals[pBase + 4] = ny;
    normals[pBase + 5] = 0;

    const uBase = i * 4;
    const vCoord = (i * stepMeters) / 12.0;
    uvs[uBase] = 0;
    uvs[uBase + 1] = vCoord;
    uvs[uBase + 2] = 1;
    uvs[uBase + 3] = vCoord;

    if (i < count - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}
