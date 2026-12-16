import * as THREE from 'three';
import { WORLD_UNITS_PER_METER } from '../rendering/worldScale';
import { resolveNitroQualityProfile } from '../rendering/nitroPostFx';

/**
 * Nitro Highway Pooled & Instanced Roadside Props (`WORLD_UNITS_PER_METER = 0.003388`):
 *  - Metallic chevron guardrail delineator reflectors catching Midnight/Twilight/Rain beams
 *  - Elevated structural highway overpasses (piers strictly outside road corridor |X| >= 13.8m,
 *    overhead deck >= 7.2m clearance, zero road obstruction) with roof AABBs feeding rainFx.ts
 *  - Zero-GC active streetlamp world-position collector feeding real lamp poles into asphaltSheen.ts
 *
 * Strictly zero 404 GLB fetches (no boulder_01.glb / concrete_road_barrier_02.glb), strictly zero
 * obstacle spawning on Rival tracks or Highway Rush lanes.
 */

export interface WrappedPlacement {
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export interface HighwayRainOcclusionSpec {
  baseZ: number;
  halfW: number;
  minY: number;
  maxY: number;
  halfLen: number;
}

export interface NitroChevronReflectorBuild {
  readonly mesh: THREE.InstancedMesh;
  readonly placements: WrappedPlacement[];
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: THREE.Material[];
}

export interface NitroHighwayOverpassBuild {
  readonly batches: Array<{
    mesh: THREE.InstancedMesh;
    placements: WrappedPlacement[];
    options: { minClearanceM?: number; exemptOverhead?: boolean };
  }>;
  readonly occlusionSpecs: HighwayRainOcclusionSpec[];
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: THREE.Material[];
  readonly reactiveMaterials: Array<{
    mat: THREE.MeshStandardMaterial;
    activeIntensity: number;
    duskIntensity: number;
    dayIntensity: number;
    partTag: string;
  }>;
}

/**
 * Creates retroreflective amber/silver W-beam guardrail chevron delineators pooled along road edges.
 * Supports quality budgeting (`Low` / `Medium` / `High`) via chevron step multiplier.
 */
export function buildNitroGuardrailReflectors(options: {
  roadHalfWidthWu: number;
  totalWindowWu: number;
  baseGroundY: number;
  qualityTier?: string | null;
  avoidZChecks?: Array<(zM: number) => boolean>;
}): NitroChevronReflectorBuild {
  const WU = WORLD_UNITS_PER_METER;
  const profile = resolveNitroQualityProfile(options.qualityTier);
  const spacingM = profile.id === 'low' ? 32.0 : profile.id === 'medium' ? 22.0 : 18.0;
  const spacingWu = spacingM * WU;
  const countRows = Math.max(4, Math.floor(options.totalWindowWu / spacingWu));

  const reflGeo = new THREE.BoxGeometry(0.14 * WU, 0.16 * WU, 0.24 * WU);
  const reflMat = new THREE.MeshStandardMaterial({
    color: 0xffb703,
    emissive: new THREE.Color(0xff8800),
    emissiveIntensity: 1.32,
    roughness: 0.22,
    metalness: 0.25,
  });

  const placements: WrappedPlacement[] = [];
  const xDistWu = options.roadHalfWidthWu + 1.02 * WU;
  const yWu = options.baseGroundY + 0.92 * WU;

  for (let i = 0; i < countRows; i++) {
    const zWu = -i * spacingWu - 8.0 * WU;
    const zM = zWu / WU;
    let skip = false;
    if (options.avoidZChecks) {
      for (let c = 0; c < options.avoidZChecks.length; c++) {
        if (options.avoidZChecks[c](zM)) {
          skip = true;
          break;
        }
      }
    }
    if (skip) continue;
    for (const side of [-1, 1]) {
      placements.push({
        x: side * xDistWu,
        y: yWu,
        z: zWu,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 1,
        sy: 1,
        sz: 1,
      });
    }
  }

  const mesh = new THREE.InstancedMesh(reflGeo, reflMat, Math.max(1, placements.length));
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    placements,
    geometries: [reflGeo],
    materials: [reflMat],
  };
}

/**
 * Builds pooled overhead concrete & steel highway overpasses for non-city highway biomes
 * (`hw-pine`, `hw-desert`, `hw-snow`, `hw-coastal`), strictly keeping support piers outside
 * `±13.8m` and deck soffit `>= 7.2m` high, and exporting exact roof AABBs for `rainFx.ts`.
 */
export function buildNitroHighwayOverpasses(options: {
  biomeId: string;
  roadWidthWu: number;
  baseGroundY: number;
  isNightInit: boolean;
  lightsActiveInit: boolean;
}): NitroHighwayOverpassBuild | null {
  const WU = WORLD_UNITS_PER_METER;
  const supported =
    options.biomeId === 'hw-pine' ||
    options.biomeId === 'hw-desert' ||
    options.biomeId === 'hw-snow' ||
    options.biomeId === 'hw-coastal';
  if (!supported) return null;

  const isSnow = options.biomeId === 'hw-snow';
  const isDesert = options.biomeId === 'hw-desert';

  const concreteMat = new THREE.MeshStandardMaterial({
    color: isDesert ? 0xb8a38c : isSnow ? 0xcfd8e3 : 0x7a8391,
    roughness: 0.84,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.42,
    metalness: 0.74,
  });
  const soffitLedMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d6,
    emissive: new THREE.Color(isSnow ? 0xbae6fd : 0xffcf87),
    emissiveIntensity: options.isNightInit ? 1.85 : options.lightsActiveInit ? 1.15 : 0.0,
    roughness: 0.25,
    metalness: 0.1,
  });

  // Two cleanly spaced overpasses per 1200m wrapped highway loop (zero conflict with ±105/395/685/995 gantries)
  const overpassZsM = options.biomeId === 'hw-coastal' ? [-260, -840] : [-255, -835];
  const deckWidthWu = options.roadWidthWu + 44.0 * WU; // ~62m span across road & embankments
  const deckHeightWu = 1.45 * WU;
  const deckLengthWu = 14.0 * WU; // 14m wide crossing highway overpass
  const deckBottomYM = 7.4; // strictly > 7.2m vertical clearance
  const pierOffsetXWu = options.roadWidthWu * 0.5 + 5.2 * WU; // ±14.2m outside ±13.0m corridor

  const deckGeo = new THREE.BoxGeometry(deckWidthWu, deckHeightWu, deckLengthWu);
  const parapetGeo = new THREE.BoxGeometry(deckWidthWu, 1.05 * WU, 0.52 * WU);
  const girderGeo = new THREE.BoxGeometry(deckWidthWu - 4.0 * WU, 0.55 * WU, 0.45 * WU);
  const pierGeo = new THREE.CylinderGeometry(0.68 * WU, 0.82 * WU, (deckBottomYM + 0.6) * WU, 10);
  const ledGeo = new THREE.BoxGeometry(options.roadWidthWu * 0.82, 0.12 * WU, 0.36 * WU);

  const deckPlacements: WrappedPlacement[] = [];
  const parapetPlacements: WrappedPlacement[] = [];
  const girderPlacements: WrappedPlacement[] = [];
  const pierPlacements: WrappedPlacement[] = [];
  const ledPlacements: WrappedPlacement[] = [];
  const occlusionSpecs: HighwayRainOcclusionSpec[] = [];

  for (let i = 0; i < overpassZsM.length; i++) {
    const zWu = overpassZsM[i] * WU;
    const deckCenterY = options.baseGroundY + (deckBottomYM + 0.725) * WU;

    deckPlacements.push({ x: 0, y: deckCenterY, z: zWu });
    parapetPlacements.push(
      {
        x: 0,
        y: options.baseGroundY + (deckBottomYM + 1.95) * WU,
        z: zWu - deckLengthWu * 0.5 + 0.3 * WU,
      },
      {
        x: 0,
        y: options.baseGroundY + (deckBottomYM + 1.95) * WU,
        z: zWu + deckLengthWu * 0.5 - 0.3 * WU,
      }
    );
    girderPlacements.push(
      {
        x: 0,
        y: options.baseGroundY + (deckBottomYM - 0.25) * WU,
        z: zWu - deckLengthWu * 0.32,
      },
      {
        x: 0,
        y: options.baseGroundY + (deckBottomYM - 0.25) * WU,
        z: zWu + deckLengthWu * 0.32,
      }
    );

    for (const side of [-1, 1]) {
      // On coastal highway, keep piers clear of beach/ocean drop side where appropriate but still anchored cleanly
      for (const zOff of [-deckLengthWu * 0.34, deckLengthWu * 0.34]) {
        pierPlacements.push({
          x: side * pierOffsetXWu,
          y: options.baseGroundY + (deckBottomYM * 0.5) * WU,
          z: zWu + zOff,
        });
      }
    }

    ledPlacements.push({
      x: 0,
      y: options.baseGroundY + (deckBottomYM - 0.08) * WU,
      z: zWu,
    });

    occlusionSpecs.push({
      baseZ: zWu,
      halfW: deckWidthWu * 0.48,
      minY: options.baseGroundY - 1.5 * WU,
      maxY: options.baseGroundY + (deckBottomYM + 2.2) * WU,
      halfLen: deckLengthWu * 0.52,
    });
  }

  return {
    batches: [
      {
        mesh: new THREE.InstancedMesh(deckGeo, concreteMat, deckPlacements.length),
        placements: deckPlacements,
        options: { exemptOverhead: true },
      },
      {
        mesh: new THREE.InstancedMesh(parapetGeo, concreteMat, parapetPlacements.length),
        placements: parapetPlacements,
        options: { exemptOverhead: true },
      },
      {
        mesh: new THREE.InstancedMesh(girderGeo, steelMat, girderPlacements.length),
        placements: girderPlacements,
        options: { exemptOverhead: true },
      },
      {
        mesh: new THREE.InstancedMesh(pierGeo, concreteMat, pierPlacements.length),
        placements: pierPlacements,
        options: { minClearanceM: 13.8 },
      },
      {
        mesh: new THREE.InstancedMesh(ledGeo, soffitLedMat, ledPlacements.length),
        placements: ledPlacements,
        options: { exemptOverhead: true },
      },
    ],
    occlusionSpecs,
    geometries: [deckGeo, parapetGeo, girderGeo, pierGeo, ledGeo],
    materials: [concreteMat, steelMat, soffitLedMat],
    reactiveMaterials: [
      {
        mat: soffitLedMat,
        activeIntensity: 1.85,
        duskIntensity: 1.15,
        dayIntensity: 0.0,
        partTag: 'highway_overpass_led',
      },
    ],
  };
}

/**
 * Zero-GC collector picking up to `maxCount` (default 8) wrapped streetlamp emitter positions
 * closest ahead/beside `anchorZ` so `asphaltSheen.ts` anchors wet-road reflections to real poles.
 */
export function collectWrappedStreetLampPositions(
  lamps: ReadonlyArray<{ x: number; y: number; baseZ: number }>,
  anchorZ: number,
  wrapFn: (baseZ: number, anchorZ: number) => number,
  outPositions: THREE.Vector3[],
  maxCount = 8
): number {
  if (!lamps || lamps.length === 0 || !outPositions || outPositions.length === 0) {
    return 0;
  }
  const cap = Math.min(maxCount, outPositions.length);
  const WU = WORLD_UNITS_PER_METER;
  const maxAheadWu = 155.0 * WU;
  const maxBehindWu = 28.0 * WU;

  // Insertion-keep nearest `cap` lamps in active range (zero array allocations!)
  let filled = 0;
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i];
    const wz = wrapFn(l.baseZ, anchorZ);
    // Player drives toward -Z on straight highway: ahead is wz <= anchorZ
    const distScore = anchorZ - wz; // positive = ahead, negative = behind
    if (distScore < -maxBehindWu || distScore > maxAheadWu) continue;

    if (filled < cap) {
      outPositions[filled].set(l.x, l.y, wz);
      filled++;
    } else {
      // Replace furthest stored lamp if this one is closer to player
      let worstIdx = 0;
      let worstDist = Math.abs(anchorZ - outPositions[0].z);
      for (let k = 1; k < cap; k++) {
        const d = Math.abs(anchorZ - outPositions[k].z);
        if (d > worstDist) {
          worstDist = d;
          worstIdx = k;
        }
      }
      if (Math.abs(distScore) < worstDist) {
        outPositions[worstIdx].set(l.x, l.y, wz);
      }
    }
  }
  return filled;
}
