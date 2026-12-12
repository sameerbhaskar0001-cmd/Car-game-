import * as THREE from 'three';
import {
  createTrafficVehicleClone,
  TRAFFIC_PAINT_PALETTE,
  TRUCK_PAINT_PALETTE,
} from '../scene/TrafficVehiclePackLoader.js';

/**
 * Shared-Geometry, Pre-Pooled Civilian Highway Traffic Manager & Near-Miss Combo Engine
 *
 * Powers Highway Rush (One-Way & Two-Way traffic modes) at locked 60-120 FPS:
 *  - Uses the 4 studio-polished .glb street vehicles (Hatchback, Sedan, SUV, Box Truck)
 *    with shared BufferGeometries from TrafficVehiclePackLoader.js.
 *  - Dynamically computes lane centers from each track's live `frame.halfWidth` (never hardcoded!).
 *  - Spawns vehicles up to 240m ahead and recycles them cleanly 45m behind the player.
 *  - Guarantees strictly right-handed basis matrices (`det === +1.0`) for both same-way & oncoming cars.
 *  - Protects first 140m, jump ramp takeoff/landing zones (48m), final 100m (when non-endless),
 *    and ALWAYS leaves at least one fair passing lane open in every 36m highway band.
 *  - Near-Miss Combo System: passing within 1.6m laterally above 115 KM/H triggers
 *    NEAR MISS x2/x3... streaks, whoosh audio, and bonus coins.
 *  - Collisions: clipping cars scrubs speed with metallic sparks; slamming head-on into a
 *    Box Truck (or heavy oncoming collision in Two-Way) triggers a clean GameOver summary.
 */

const WORLD_UNITS_PER_METER = 0.003388;
const METERS_PER_WORLD_UNIT = 1.0 / WORLD_UNITS_PER_METER;
const SPEED_TO_KMH = 864.0; // Unified 1:1 with KartPhysicsController & HUD (240 * 3.6)

const POOL_COMPOSITION = [
  'street_hatchback',
  'street_sedan',
  'street_suv',
  'street_wagon',
  'street_compact',
  'street_box_truck',
  'street_coupe',
  'street_minivan',
  'street_offroad',
  'street_pickup',
  'street_box_truck',
  'street_sport',
  'street_sedan',
  'street_suv',
  'street_hatchback',
  'street_box_truck',
];

const LANE_FRACTIONS = [-0.66, -0.22, 0.22, 0.66]; // 0,1 = left lanes (oncoming in Two-Way), 2,3 = right lanes

// Pre-allocated scratch math objects (ZERO per-frame garbage collection)
const _vPos = new THREE.Vector3();
const _vTan = new THREE.Vector3();
const _vNorm = new THREE.Vector3();
const _vBin = new THREE.Vector3();
const _vFwd = new THREE.Vector3();
const _vLeft = new THREE.Vector3();
const _vSparkPos = new THREE.Vector3();
const _mBasis = new THREE.Matrix4();
const _qRot = new THREE.Quaternion();
const _frameOut = {
  pos: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  right: new THREE.Vector3(),
  halfWidth: 0.02287,
};

function wrapSignedArc(diff, totalLength) {
  if (totalLength <= 0.0001) return 0;
  let d = diff % totalLength;
  if (d > totalLength * 0.5) d -= totalLength;
  if (d < -totalLength * 0.5) d += totalLength;
  return d;
}

function computeRightHandedQuat(forward, normal, outQuat) {
  _vNorm.copy(normal).normalize();
  _vFwd.copy(forward).normalize();
  _vLeft.crossVectors(_vNorm, _vFwd);
  if (_vLeft.lengthSq() < 1e-8) {
    _vLeft.set(1, 0, 0);
  } else {
    _vLeft.normalize();
  }
  _vFwd.crossVectors(_vLeft, _vNorm).normalize();
  // det([left, up, fwd]) === +1.0 strictly
  _mBasis.makeBasis(_vLeft, _vNorm, _vFwd);
  outQuat.setFromRotationMatrix(_mBasis);
  return outQuat;
}

export function createCivilianTrafficManager(initialSplineData, scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'CivilianHighwayTrafficRoot';
  rootGroup.visible = false;
  scene.add(rootGroup);

  let samples = initialSplineData?.samples || [];
  let N = samples.length;
  let totalLength = initialSplineData?.total_length_m || 3.8371;
  let startFinishArc = initialSplineData?.startFinishArc || 0.0;
  let isStraightHighway = Boolean(
    initialSplineData?.isStraightHighway || samples[0]?.is_straight_highway
  );
  let jumpRampArcs = [];

  let activeTrafficMode = 'none'; // 'none' | 'one_way' | 'two_way'
  let isEndlessRun = false;
  let isEnabled = false;
  let nightFactor = 0.0;

  let poolInitialized = false;
  let poolLoading = false;
  const pool = [];

  // Near-miss combo streak state
  let nearMissStreak = 0;
  let nearMissComboTimer = 0.0;
  let fatalCrashTriggered = false;
  let spawnCursorIndex = 0;
  let spawnCooldown = 0.0;

  // -------------------------------------------------------------------------
  // Spline Frame Sampling (reads dynamic frame.halfWidth on every track!)
  // -------------------------------------------------------------------------
  function sampleFrameAtArc(arc, out = _frameOut) {
    if (!samples || N < 2) {
      out.pos.set(0, 0, 0);
      out.tangent.set(0, 0, -1);
      out.normal.set(0, 1, 0);
      out.right.set(1, 0, 0);
      out.halfWidth = 0.02287;
      return out;
    }
    const wrappedS = ((arc % totalLength) + totalLength) % totalLength;
    if (isStraightHighway) {
      const s0 = samples[0];
      const baseY = (s0.position || s0.pos)?.[1] ?? 0.035;
      out.pos.set(0, baseY, -wrappedS);
      out.tangent.set(0, 0, -1);
      out.normal.set(0, 1, 0);
      out.right.set(1, 0, 0);
      out.halfWidth = s0.halfWidth || s0.half_width_m || 0.03049;
      return out;
    }
    let lo = 0;
    let hi = N - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if ((samples[mid].arc_length_m || 0) <= wrappedS) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const s0 = samples[lo];
    const s1 = samples[hi];
    const sA = s0.arc_length_m || 0;
    const sB = s1.arc_length_m || sA + 1e-4;
    const frac = THREE.MathUtils.clamp((wrappedS - sA) / Math.max(1e-6, sB - sA), 0.0, 1.0);

    const p0 = s0.position || s0.pos;
    const p1 = s1.position || s1.pos;
    out.pos.set(
      p0[0] + (p1[0] - p0[0]) * frac,
      p0[1] + (p1[1] - p0[1]) * frac,
      p0[2] + (p1[2] - p0[2]) * frac
    );
    out.tangent
      .set(
        s0.tangent[0] + (s1.tangent[0] - s0.tangent[0]) * frac,
        s0.tangent[1] + (s1.tangent[1] - s0.tangent[1]) * frac,
        s0.tangent[2] + (s1.tangent[2] - s0.tangent[2]) * frac
      )
      .normalize();
    out.normal
      .set(
        s0.normal[0] + (s1.normal[0] - s0.normal[0]) * frac,
        s0.normal[1] + (s1.normal[1] - s0.normal[1]) * frac,
        s0.normal[2] + (s1.normal[2] - s0.normal[2]) * frac
      )
      .normalize();
    const r0 = s0.right || s0.binormal;
    const r1 = s1.right || s1.binormal;
    out.right
      .set(
        r0[0] + (r1[0] - r0[0]) * frac,
        r0[1] + (r1[1] - r0[1]) * frac,
        r0[2] + (r1[2] - r0[2]) * frac
      )
      .normalize();
    const hw0 = s0.halfWidth || s0.half_width_m || 0.02287;
    const hw1 = s1.halfWidth || s1.half_width_m || 0.02287;
    out.halfWidth = hw0 + (hw1 - hw0) * frac;
    return out;
  }

  // -------------------------------------------------------------------------
  // Pre-Pool Initialization (shared BufferGeometries, 16 reusable vehicles)
  // -------------------------------------------------------------------------
  async function ensurePoolLoaded() {
    if (poolInitialized || poolLoading) return;
    poolLoading = true;
    try {
      const created = await Promise.all(
        POOL_COMPOSITION.map(async (vehicleId, idx) => {
          const isTruck = vehicleId === 'street_box_truck';
          const palette = isTruck ? TRUCK_PAINT_PALETTE : TRAFFIC_PAINT_PALETTE;
          const swatch = palette[idx % palette.length];
          const inst = await createTrafficVehicleClone(vehicleId, {
            paintHex: swatch.hex,
            paintSpec: {
              metalness: swatch.metalness,
              roughness: swatch.roughness,
              clearcoatRoughness: 0.08,
            },
            scaleMultiplier: 1.0,
            castShadow: false,
            receiveShadow: false,
          });
          inst.setNightFactor(nightFactor);
          inst.assemblyRoot.visible = false;
          rootGroup.add(inst.assemblyRoot);

          const halfWidthM = Math.max(0.95, (inst.width * METERS_PER_WORLD_UNIT) * 0.48);
          const halfLengthM = Math.max(2.0, (inst.length * METERS_PER_WORLD_UNIT) * 0.49);
          const heightWorld = Math.max(0.0055, inst.height);

          return {
            id: `traffic_${idx}`,
            vehicleId,
            isHeavyTruck: isTruck,
            inst,
            active: false,
            arc: 0,
            laneIndex: 2,
            dir: 1, // +1 same-way, -1 oncoming
            speedWorld: 0.06,
            lateralWorld: 0,
            halfWidthM,
            halfLengthM,
            heightWorld,
            nearMissed: false,
            hitCooldown: 0,
            paintIndex: idx % palette.length,
          };
        })
      );
      pool.push(...created);
      poolInitialized = true;
    } catch (err) {
      console.warn('[CivilianTrafficManager] Pool creation warning:', err);
    } finally {
      poolLoading = false;
    }
  }

  // Lazy-load civilian traffic GLBs strictly on-demand inside configureMode() when a traffic mode is launched
  // (avoids allocating ~880 MB VRAM in the Lobby before the player enters Highway Rush).

  function applyNightFactorToPool() {
    for (let i = 0; i < pool.length; i++) {
      pool[i].inst?.setNightFactor?.(nightFactor);
    }
  }

  function setTimeOfDay(timeMode) {
    const mode = String(timeMode || 'day').toLowerCase();
    nightFactor = mode === 'night' ? 1.0 : mode === 'dawn' ? 0.52 : mode === 'sunset' ? 0.25 : 0.0;
    applyNightFactorToPool();
  }

  function rebuildForSpline(splineData, jumpRamps = []) {
    samples = splineData?.samples || [];
    N = samples.length;
    totalLength = splineData?.total_length_m || 3.8371;
    startFinishArc = splineData?.startFinishArc || 0.0;
    isStraightHighway = Boolean(
      splineData?.isStraightHighway || samples[0]?.is_straight_highway
    );
    jumpRampArcs = Array.isArray(jumpRamps)
      ? jumpRamps
          .map((r) => (typeof r?.s === 'number' ? r.s : typeof r?.arc === 'number' ? r.arc : -1))
          .filter((a) => a >= 0)
      : [];
    reset();
  }

  function configureMode(modeConfig = null) {
    const tMode = modeConfig?.trafficMode || 'none';
    activeTrafficMode = tMode === 'one_way' || tMode === 'two_way' ? tMode : 'none';
    isEndlessRun = Boolean(modeConfig?.isEndless);
    isEnabled = activeTrafficMode !== 'none';
    rootGroup.visible = isEnabled;
    if (isEnabled) {
      ensurePoolLoaded();
    } else {
      deactivateAllSlots();
    }
  }

  function deactivateAllSlots() {
    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      slot.active = false;
      slot.nearMissed = false;
      slot.hitCooldown = 0;
      if (slot.inst?.assemblyRoot) {
        slot.inst.assemblyRoot.visible = false;
      }
    }
  }

  function reset() {
    nearMissStreak = 0;
    nearMissComboTimer = 0.0;
    fatalCrashTriggered = false;
    spawnCooldown = 0.0;
    deactivateAllSlots();
  }

  function setVisible(visible) {
    rootGroup.visible = Boolean(visible && isEnabled);
  }

  // -------------------------------------------------------------------------
  // Safe-Zone Checks (instant traffic ahead on Straight Highways, 48m ramps)
  // -------------------------------------------------------------------------
  function isArcInSafeZone(candidateArc, playerState) {
    const playerArc = playerState?.s ?? playerState?.arcLength ?? 0;
    const distFromPlayerM =
      Math.abs(wrapSignedArc(candidateArc - playerArc, totalLength)) * METERS_PER_WORLD_UNIT;

    // Never spawn directly on top of the player's car (keep 28m personal buffer)
    if (distFromPlayerM < 28.0) {
      return true;
    }

    const totalM = totalLength * METERS_PER_WORLD_UNIT;
    const distFromStartM =
      (((candidateArc - startFinishArc) % totalLength) + totalLength) % totalLength *
      METERS_PER_WORLD_UNIT;

    // On curved circuit tracks (non-straight-highway), keep first 110m clear;
    // on Straight 4-Lane Highways, allow traffic immediately ahead from 38m+ during 3-2-1 countdown!
    if (!isStraightHighway && (playerState.lapCount || 1) <= 1 && distFromStartM < 110.0) {
      return true;
    }

    // Keep final 100m before finish line clear on final lap in non-endless modes
    if (!isEndlessRun) {
      const totalLaps = playerState.totalLaps || 3;
      if ((playerState.lapCount || 1) >= totalLaps && totalM - distFromStartM < 100.0) {
        return true;
      }
    }

    // Keep 48m around every jump ramp (takeoff & landing zone) strictly clear
    for (let i = 0; i < jumpRampArcs.length; i++) {
      const dRampM = Math.abs(wrapSignedArc(candidateArc - jumpRampArcs[i], totalLength)) * METERS_PER_WORLD_UNIT;
      if (dRampM < 48.0) {
        return true;
      }
    }

    return false;
  }

  function computeLaneLateralWorld(laneIndex, frameHalfWidth, halfWidthM) {
    const frac = LANE_FRACTIONS[laneIndex] ?? 0.22;
    const vehicleHalfWWorld = halfWidthM * WORLD_UNITS_PER_METER;
    const maxSafeLat = Math.max(0.0035, frameHalfWidth - vehicleHalfWWorld - 0.0022);
    return THREE.MathUtils.clamp(frameHalfWidth * frac, -maxSafeLat, maxSafeLat);
  }

  function canOccupyBandAndLane(candidateArc, laneIndex, minSameLaneGapM = 58.0) {
    let lanesInBandMask = 0;
    let lanesOccupiedCount = 0;

    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (!other.active) continue;
      const dLongM = Math.abs(wrapSignedArc(candidateArc - other.arc, totalLength)) * METERS_PER_WORLD_UNIT;

      // Never stack two vehicles close in the same lane
      if (other.laneIndex === laneIndex && dLongM < minSameLaneGapM) {
        return false;
      }

      // Check 38m longitudinal passing-lane corridor: max 2 lanes occupied so at least 2 open
      // (or strictly <= 2 of 4 lanes, guaranteeing a wide fair passing lane at all times!)
      if (dLongM < 38.0) {
        const bit = 1 << other.laneIndex;
        if ((lanesInBandMask & bit) === 0) {
          lanesInBandMask |= bit;
          lanesOccupiedCount++;
        }
      }
    }

    if (lanesOccupiedCount >= 2) {
      return false;
    }
    return true;
  }

  function trySpawnSlotAhead(slot, playerArc, playerState, aheadMinM, aheadMaxM) {
    const isTwoWay = activeTrafficMode === 'two_way';
    const candidateLanes = slot.isHeavyTruck
      ? (isTwoWay ? [0, 3, 1, 2] : [3, 0, 2, 1]) // Box trucks prefer outer lanes for realistic highway flow
      : [0, 1, 2, 3];

    for (let attempt = 0; attempt < 6; attempt++) {
      const aheadM = aheadMinM + Math.random() * Math.max(10.0, aheadMaxM - aheadMinM);
      const candidateArc =
        (((playerArc + aheadM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;

      if (isArcInSafeZone(candidateArc, playerState)) {
        continue;
      }

      const laneIdx = candidateLanes[(spawnCursorIndex + attempt) % candidateLanes.length];
      if (!canOccupyBandAndLane(candidateArc, laneIdx, slot.isHeavyTruck ? 74.0 : 54.0)) {
        continue;
      }

      const dir = isTwoWay && laneIdx <= 1 ? -1 : 1;
      // Realistic highway traffic cruise speeds:
      //  - Box Trucks: 52..68 KM/H
      //  - Passenger cars: 64..96 KM/H (oncoming slightly brisker 68..92 KM/H for crisp Two-Way tension)
      const kmh = slot.isHeavyTruck
        ? 52 + Math.random() * 16
        : dir < 0
          ? 68 + Math.random() * 24
          : 64 + Math.random() * 32;

      slot.active = true;
      slot.arc = candidateArc;
      slot.laneIndex = laneIdx;
      slot.dir = dir;
      slot.speedWorld = kmh / SPEED_TO_KMH;
      slot.nearMissed = false;
      slot.hitCooldown = 0;

      // Cycle subtle rich paint variation each time a pooled slot recycles
      const palette = slot.isHeavyTruck ? TRUCK_PAINT_PALETTE : TRAFFIC_PAINT_PALETTE;
      slot.paintIndex = (slot.paintIndex + 3) % palette.length;
      const swatch = palette[slot.paintIndex];
      slot.inst.setPaint(swatch.hex, {
        metalness: swatch.metalness,
        roughness: swatch.roughness,
        clearcoatRoughness: 0.08,
      });
      slot.inst.setNightFactor(nightFactor);

      // Snap initial 3D transform immediately so there's zero first-frame pop
      const fr = sampleFrameAtArc(slot.arc, _frameOut);
      slot.lateralWorld = computeLaneLateralWorld(slot.laneIndex, fr.halfWidth, slot.halfWidthM);
      _vPos.copy(fr.pos).addScaledVector(fr.right, slot.lateralWorld);
      _vFwd.copy(fr.tangent).multiplyScalar(slot.dir);
      computeRightHandedQuat(_vFwd, fr.normal, _qRot);
      slot.inst.assemblyRoot.position.copy(_vPos);
      slot.inst.assemblyRoot.quaternion.copy(_qRot);
      slot.inst.assemblyRoot.visible = true;

      spawnCursorIndex = (spawnCursorIndex + 1) % 4;
      return true;
    }

    return false;
  }

  // -------------------------------------------------------------------------
  // Main 60-120 FPS Update Loop
  // -------------------------------------------------------------------------
  function update(dt, playerState, physics, audioSynth, vfxManager, onFatalTrafficCrash) {
    if (!isEnabled || !rootGroup.visible || N < 2 || !playerState) {
      return;
    }
    if (!poolInitialized) {
      if (!poolLoading) ensurePoolLoaded();
      return;
    }

    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    const playerArc = playerState.s ?? playerState.arcLength ?? 0;
    const playerLatWorld = playerState.lateralOffset || 0;
    const playerSpeedKmh = Math.abs((playerState.speed || 0) * SPEED_TO_KMH);
    const playerHalfWidthM = 1.05;
    const playerHalfLengthM = 2.35;
    const raceActive =
      !playerState.countdownLocked && !playerState.raceFinished && !fatalCrashTriggered;

    // Decay Near-Miss combo streak cleanly after 4.2s without a fresh near-miss
    if (nearMissComboTimer > 0) {
      nearMissComboTimer = Math.max(0, nearMissComboTimer - safeDt);
      if (nearMissComboTimer === 0) {
        nearMissStreak = 0;
        playerState.nearMissStreak = 0;
      }
    }

    // Count active vehicles & maintain lively 10-12 active highway flow (240m ahead, 45m behind)
    let activeCount = 0;
    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (!slot.active) continue;
      activeCount++;

      if (slot.hitCooldown > 0) {
        slot.hitCooldown = Math.max(0, slot.hitCooldown - safeDt);
      }

      // Advance vehicle along spline in its lane direction
      const stepWorld = slot.speedWorld * safeDt * (raceActive ? 1.0 : 0.45);
      slot.arc = (((slot.arc + stepWorld * slot.dir) % totalLength) + totalLength) % totalLength;

      // Check signed distance relative to player (+ ahead, - behind)
      const signedDeltaWorld = wrapSignedArc(slot.arc - playerArc, totalLength);
      const signedDeltaM = signedDeltaWorld * METERS_PER_WORLD_UNIT;

      // Recycle cleanly once 45m behind player (or > 285m far ahead on wrap)
      if (signedDeltaM < -45.0 || signedDeltaM > 285.0) {
        slot.active = false;
        slot.nearMissed = false;
        slot.inst.assemblyRoot.visible = false;
        activeCount--;
        continue;
      }

      // Compute exact dynamic road width & right-handed orientation (`det === +1.0`)
      const fr = sampleFrameAtArc(slot.arc, _frameOut);
      slot.lateralWorld = computeLaneLateralWorld(slot.laneIndex, fr.halfWidth, slot.halfWidthM);

      _vPos.copy(fr.pos).addScaledVector(fr.right, slot.lateralWorld);
      _vFwd.copy(fr.tangent).multiplyScalar(slot.dir);
      computeRightHandedQuat(_vFwd, fr.normal, _qRot);

      slot.inst.assemblyRoot.position.copy(_vPos);
      slot.inst.assemblyRoot.quaternion.copy(_qRot);
      slot.inst.spinWheels(stepWorld);

      // Skip collisions & near-miss during countdown / wreck / finished states
      if (!raceActive || (playerState.wreckTimer || 0) > 0) continue;

      const absLongM = Math.abs(signedDeltaM);
      const latDiffWorld = playerLatWorld - slot.lateralWorld;
      const absLatM = Math.abs(latDiffWorld) * METERS_PER_WORLD_UNIT;
      const combinedHalfLenM = playerHalfLengthM + slot.halfLengthM;
      const combinedHalfWidthM = playerHalfWidthM + slot.halfWidthM;
      const playerHop = playerState.hopHeight || 0;

      // 1. COLLISION CHECK (grounded or low air below vehicle roof)
      if (
        slot.hitCooldown <= 0 &&
        absLongM < combinedHalfLenM * 0.94 &&
        absLatM < combinedHalfWidthM * 0.92 &&
        playerHop < slot.heightWorld * 0.86
      ) {
        slot.nearMissed = true; // Never award near-miss on a hit vehicle
        slot.hitCooldown = 0.65;
        nearMissStreak = 0;
        nearMissComboTimer = 0;
        playerState.nearMissStreak = 0;

        // Impact midpoint for metallic sparks
        _vSparkPos.copy(_vPos).addScaledVector(fr.normal, slot.heightWorld * 0.42);
        if (vfxManager && vfxManager.spawnCollisionSparks) {
          vfxManager.spawnCollisionSparks(_vSparkPos, fr.normal, 30, 1.25);
        }

        const isHeadOnOverlap = absLatM < combinedHalfWidthM * 0.66;
        const isFatalBoxTruck = slot.isHeavyTruck && isHeadOnOverlap && playerSpeedKmh >= 80;
        const isFatalOncoming = slot.dir < 0 && isHeadOnOverlap && playerSpeedKmh >= 95;

        if (isFatalBoxTruck || isFatalOncoming) {
          // Fatal slam into Box Truck or oncoming traffic -> clean GameOver run summary!
          fatalCrashTriggered = true;
          playerState.speed = 0;
          playerState.raceHeavyWallImpacts = (playerState.raceHeavyWallImpacts || 0) + 1;
          playerState.raceObstacleHitCount = (playerState.raceObstacleHitCount || 0) + 1;

          if (vfxManager) {
            if (vfxManager.spawnCollisionSparks) {
              vfxManager.spawnCollisionSparks(_vSparkPos, fr.normal, 48, 1.55);
            }
            if (vfxManager.spawnWreckSmokeBurst) {
              vfxManager.spawnWreckSmokeBurst(_vSparkPos, 12);
            }
          }
          if (audioSynth) {
            if (audioSynth.playExplosion) {
              audioSynth.playExplosion(0.85);
            } else if (audioSynth.playRailImpact) {
              audioSynth.playRailImpact(1.0);
            }
          }

          if (typeof onFatalTrafficCrash === 'function') {
            onFatalTrafficCrash({
              reason: isFatalBoxTruck ? 'BOX TRUCK IMPACT' : 'HEAD-ON COLLISION',
              vehicleId: slot.vehicleId,
              speedKmh: Math.round(playerSpeedKmh),
            });
          }
          return;
        }

        // Glancing side-swipe / rear clip -> scrub speed + lateral bounce + sparks (no teleport!)
        const scrubFactor = slot.isHeavyTruck ? 0.62 : 0.72;
        playerState.speed = Math.max(0.032, (playerState.speed || 0) * scrubFactor);
        const pushSign = latDiffWorld >= 0 ? 1 : -1;
        const pushWorld = (combinedHalfWidthM - absLatM + 0.35) * WORLD_UNITS_PER_METER;
        const roadLimitWorld = Math.max(0.008, fr.halfWidth - 0.0038);
        playerState.lateralOffset = THREE.MathUtils.clamp(
          playerLatWorld + pushSign * Math.min(pushWorld, 0.0058),
          -roadLimitWorld,
          roadLimitWorld
        );
        playerState.lateralVel = pushSign * 0.018;
        playerState.raceHeavyWallImpacts = (playerState.raceHeavyWallImpacts || 0) + 1;

        if (audioSynth && audioSynth.playRailImpact) {
          audioSynth.playRailImpact(Math.min(1.0, 0.48 + playerSpeedKmh / 240));
        }
        continue;
      }

      // 2. NEAR-MISS COMBO CHECK:
      // Passing within 1.6m lateral clearance above 115 KM/H triggers NEAR MISS x2/x3...
      if (
        !slot.nearMissed &&
        playerSpeedKmh >= 115.0 &&
        playerHop < 0.0032 &&
        absLongM < combinedHalfLenM + 1.4
      ) {
        const edgeGapM = absLatM - combinedHalfWidthM;
        if (edgeGapM >= 0.04 && edgeGapM <= 1.6) {
          slot.nearMissed = true;
          nearMissStreak = Math.min(12, nearMissStreak + 1);
          nearMissComboTimer = 4.2;

          const bonusCoins = 150 * nearMissStreak;
          playerState.nearMissCount = (playerState.nearMissCount || 0) + 1;
          playerState.nearMissStreak = nearMissStreak;
          playerState.nearMissLastBonus = bonusCoins;
          playerState.nearMissBonusCoins = (playerState.nearMissBonusCoins || 0) + bonusCoins;
          playerState.nearMissFlashTimer = 1.35;

          if (audioSynth) {
            const panSide = latDiffWorld >= 0 ? -0.65 : 0.65;
            if (audioSynth.playNearMissWhoosh) {
              audioSynth.playNearMissWhoosh(panSide);
            } else if (audioSynth.playFlybyWhoosh) {
              audioSynth.playFlybyWhoosh({
                volume: 0.82,
                playbackRate: Math.min(1.5, 1.08 + nearMissStreak * 0.06),
                pan: panSide,
                cooldownMs: 140,
              });
            }
            if (nearMissStreak >= 2 && audioSynth.playNearMissPing) {
              audioSynth.playNearMissPing(nearMissStreak);
            }
          }
        }
      }
    }

    // Spawn new traffic vehicles smoothly across 38m..220m ahead on initial populate (visible during 3-2-1 countdown!)
    spawnCooldown = Math.max(0, spawnCooldown - safeDt);
    const targetActive = activeTrafficMode === 'two_way' ? 12 : 11;
    if (activeCount < targetActive && spawnCooldown <= 0) {
      const isInitialFill = activeCount < 8;
      let spawnedInTick = 0;

      for (let i = 0; i < pool.length && activeCount < targetActive; i++) {
        const slot = pool[i];
        if (slot.active) continue;
        // Stagger initial vehicles cleanly from 38m..220m ahead so the highway is alive immediately on frame 1!
        const bandFrac = spawnedInTick / Math.max(1, targetActive - 1);
        const aheadMinM = isInitialFill ? 38.0 + bandFrac * 135.0 : 168.0;
        const aheadMaxM = isInitialFill ? Math.min(225.0, aheadMinM + 42.0) : 230.0;
        if (trySpawnSlotAhead(slot, playerArc, playerState, aheadMinM, aheadMaxM)) {
          activeCount++;
          spawnedInTick++;
          spawnCooldown = isInitialFill ? 0.0 : 0.16;
          if (!isInitialFill) break;
        }
      }
    }
  }

  return {
    rootGroup,
    rebuildForSpline,
    configureMode,
    setTimeOfDay,
    setVisible,
    reset,
    update,
    prewarmPool: ensurePoolLoaded,
    isEnabled: () => isEnabled,
    getNearMissStreak: () => nearMissStreak,
  };
}
