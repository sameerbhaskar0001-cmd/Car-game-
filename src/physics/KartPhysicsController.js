import * as THREE from 'three';
import {
  evalSplitGapCatchRampHeight,
  WORLD_UNITS_PER_METER,
} from '../scene/SplitRoadSetPieces.js';

/**
 * 60FPS Spline-Assisted Banked Coaster Surface & Vehicle Controller.
 * Avoids heavy WASM trimesh construction at startup for zero-lag mobile loading.
 */
export async function createKartPhysicsController(splineData, _manifest, _roadGeo) {
  const world = null;

  // -------------------------------------------------------------------------
  // PRECOMPUTE PERIODIC SPLINE TABLE & SECTOR START ARC-LENGTHS
  // -------------------------------------------------------------------------
  let samples = [];
  let N = 0;
  let totalLength = 3.2825;
  let smoothPositions = [];
  let smoothTangents = [];
  let smoothNormals = [];
  let smoothRights = [];
  let smoothBanks = [];
  let smoothHalfWidths = [];
  let smoothLeftWidths = [];
  let smoothRightWidths = [];
  let sampleHasRailLeft = [];
  let sampleHasRailRight = [];
  let isCustomDriftGlbTrack = false;
  let isStraightHighwayTrack = false;
  let smoothRacingOffsets = [];
  let smoothRacingFactors = [];
  let rawCurvatures = new Float32Array(0);
  let smoothCurvatures = new Float32Array(0);
  let startFinishIdx = 1;
  let startFinishArc = 0;
  let sectorStartArcs = {};
  let trackCheckpoints = [];
  let playerGridSlot = null;
  let splitGapConfig = null;

  function buildSplineTables(nextSplineData) {
    samples = nextSplineData.samples;
    N = samples.length;
    totalLength = nextSplineData.total_length_m || 3.2825;
    trackCheckpoints = Array.isArray(nextSplineData.checkpoints) ? nextSplineData.checkpoints : [];
    splitGapConfig = nextSplineData.splitGapConfig || null;
    // Place player at the back of the 6-car 2x3 staggered grid (gridSlots[5] = 6th place) so all 5 rivals start ahead!
    playerGridSlot =
      Array.isArray(nextSplineData.gridSlots) && nextSplineData.gridSlots.length > 0
        ? nextSplineData.gridSlots[Math.min(5, nextSplineData.gridSlots.length - 1)]
        : null;

    // Keep smoothPositions 1:1 locked to the GLB centerLine vertices so the car never sinks under
    // hill crests or cuts inside curved road edges!
    smoothPositions = samples.map((s) => new THREE.Vector3().fromArray(s.position));

    smoothTangents = samples.map((s) => new THREE.Vector3().fromArray(s.tangent).normalize());
    smoothNormals = samples.map((s) => new THREE.Vector3().fromArray(s.normal).normalize());
    smoothRights = samples.map((s) => new THREE.Vector3().fromArray(s.right).normalize());
    smoothBanks = samples.map((s) => s.bank_deg || 0);
    smoothHalfWidths = samples.map((s) => s.half_width_m || 0.03727);
    smoothLeftWidths = samples.map((s) => s.left_width_m || s.half_width_m || 0.03727);
    smoothRightWidths = samples.map((s) => s.right_width_m || s.half_width_m || 0.03727);
    sampleHasRailLeft = samples.map((s) => s.has_rail_left !== false);
    sampleHasRailRight = samples.map((s) => s.has_rail_right !== false);
    isCustomDriftGlbTrack = Boolean(samples[0] && samples[0].is_drift_glb);
    isStraightHighwayTrack = Boolean(samples[0] && samples[0].is_straight_highway);
    smoothRacingOffsets = samples.map((s) => s.racing_line_offset_m || 0.0);
    smoothRacingFactors = samples.map((s) => s.racing_line_speed_factor || 1.0);

    const worldUp = new THREE.Vector3(0, 1, 0);
    const _r0 = new THREE.Vector3();
    const _u0 = new THREE.Vector3();

    for (let i = 0; i < N; i++) {
      _r0.crossVectors(smoothTangents[i], worldUp).normalize();
      _u0.crossVectors(_r0, smoothTangents[i]).normalize();
      const bankRad = THREE.MathUtils.degToRad(smoothBanks[i]);
      const cosB = Math.cos(bankRad);
      const sinB = Math.sin(bankRad);
      // Exact GameShipKit GLB banking basis: right = r0*cosB - u0*sinB, normal = u0*cosB + r0*sinB
      smoothRights[i]
        .copy(_r0)
        .multiplyScalar(cosB)
        .addScaledVector(_u0, -sinB)
        .normalize();
      smoothNormals[i]
        .copy(_u0)
        .multiplyScalar(cosB)
        .addScaledVector(_r0, sinB)
        .normalize();
    }

    rawCurvatures = new Float32Array(N);
    smoothCurvatures = new Float32Array(N);
    const rawGeomCurvatures = new Float32Array(N);
    const smoothGeomCurvatures = new Float32Array(N);
    const _tmpDiff = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const iPrev = (i - 3 + N) % N;
      const iNext = (i + 3) % N;
      _tmpDiff.subVectors(smoothTangents[iNext], smoothTangents[iPrev]);
      const turnDot = _tmpDiff.dot(smoothRights[i]);
      rawCurvatures[i] = turnDot * 8.0;

      let arcSpan = samples[iNext].arc_length_m - samples[iPrev].arc_length_m;
      if (arcSpan <= 0) arcSpan += totalLength;
      rawGeomCurvatures[i] = turnDot / Math.max(1e-5, arcSpan);
    }
    for (let i = 0; i < N; i++) {
      let cSum = 0;
      let gSum = 0;
      const weights = [1, 2, 3, 2, 1];
      for (let k = -2; k <= 2; k++) {
        const idx = (i + k + N) % N;
        cSum += rawCurvatures[idx] * weights[k + 2];
        gSum += rawGeomCurvatures[idx] * weights[k + 2];
      }
      smoothCurvatures[i] = cSum / 9.0;
      smoothGeomCurvatures[i] = gSum / 9.0;
    }
    buildSplineTables._geomCurvatures = smoothGeomCurvatures;

    startFinishIdx = Math.min(nextSplineData.startFinishIdx ?? 1, N - 1);
    sectorStartArcs = {};

    for (let i = 0; i < N; i++) {
      const s = samples[i];
      if (sectorStartArcs[s.sector] === undefined) {
        sectorStartArcs[s.sector] = s.arc_length_m;
      }
    }

    startFinishArc = samples[startFinishIdx].arc_length_m;
    sectorStartArcs[6] = playerGridSlot
      ? playerGridSlot.s
      : (startFinishArc - 0.024 + totalLength) % totalLength;
  }

  buildSplineTables(splineData);

  // Pre-allocated scratch vectors/matrices to avoid GC allocations on every physics step
  const _p1 = new THREE.Vector3();
  const _left = new THREE.Vector3();
  const _tangentDelta = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();
  const _baseQuat = new THREE.Quaternion();
  const _yawQuat = new THREE.Quaternion();
  const _impactPos = new THREE.Vector3();
  const _impactNormal = new THREE.Vector3();
  const _sampleOut = {
    index: 0,
    sector: 6,
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    bankDeg: 0,
    halfWidth: 0.01705,
    leftWidth: 0.01705,
    rightWidth: 0.01705,
    hasRailLeft: true,
    hasRailRight: true,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
    signedCurvature: 0,
    slope: 0,
  };
  const _nextSampleOut = {
    index: 0,
    sector: 6,
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    bankDeg: 0,
    halfWidth: 0.01705,
    leftWidth: 0.01705,
    rightWidth: 0.01705,
    hasRailLeft: true,
    hasRailRight: true,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
    signedCurvature: 0,
    slope: 0,
  };
  const _rearSampleOut = {
    index: 0,
    sector: 6,
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    bankDeg: 0,
    halfWidth: 0.01705,
    leftWidth: 0.01705,
    rightWidth: 0.01705,
    hasRailLeft: true,
    hasRailRight: true,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
    signedCurvature: 0,
    slope: 0,
  };
  const _frontAxlePos = new THREE.Vector3();
  const _rearAxlePos = new THREE.Vector3();
  const _wheelbaseTangent = new THREE.Vector3();
  const _wheelbaseNormal = new THREE.Vector3();

  function sampleTrackAtArcLength(sVal, out = _sampleOut) {
    const wrappedS = ((sVal % totalLength) + totalLength) % totalLength;

    // Binary search in samples[].arc_length_m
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

    const i0 = lo;
    const i1 = (lo + 1) % N;
    const s0 = samples[i0];
    const s1 = samples[i1];

    const arc0 = s0.arc_length_m;
    const arc1 = i1 === 0 ? totalLength : s1.arc_length_m;
    const segLen = Math.max(1e-6, arc1 - arc0);
    const alpha = THREE.MathUtils.clamp((wrappedS - arc0) / segLen, 0, 1);

    if (isStraightHighwayTrack) {
      out.position.set(0.0, smoothPositions[0] ? smoothPositions[0].y : 0.035, -wrappedS);
      out.tangent.set(0.0, 0.0, -1.0);
      out.right.set(1.0, 0.0, 0.0);
      out.normal.set(0.0, 1.0, 0.0);
    } else {
      out.position.copy(smoothPositions[i0]).lerp(smoothPositions[i1], alpha);
      out.tangent.copy(smoothTangents[i0]).lerp(smoothTangents[i1], alpha).normalize();
      out.right.copy(smoothRights[i0]).lerp(smoothRights[i1], alpha).normalize();
      out.normal.copy(smoothNormals[i0]).lerp(smoothNormals[i1], alpha).normalize();
    }

    const signedCurvature = THREE.MathUtils.lerp(
      smoothCurvatures[i0],
      smoothCurvatures[i1],
      alpha
    );
    const bankDeg = THREE.MathUtils.lerp(smoothBanks[i0], smoothBanks[i1], alpha);
    const halfWidth = THREE.MathUtils.lerp(smoothHalfWidths[i0], smoothHalfWidths[i1], alpha);
    const leftWidth = THREE.MathUtils.lerp(smoothLeftWidths[i0], smoothLeftWidths[i1], alpha);
    const rightWidth = THREE.MathUtils.lerp(smoothRightWidths[i0], smoothRightWidths[i1], alpha);
    const racingLineOffset = THREE.MathUtils.lerp(
      smoothRacingOffsets[i0],
      smoothRacingOffsets[i1],
      alpha
    );
    const racingLineSpeedFactor = THREE.MathUtils.lerp(
      smoothRacingFactors[i0],
      smoothRacingFactors[i1],
      alpha
    );

    const geomCurvs = buildSplineTables._geomCurvatures;
    const geomCurvature = geomCurvs
      ? THREE.MathUtils.lerp(geomCurvs[i0] || 0, geomCurvs[i1] || 0, alpha)
      : signedCurvature * 1.5;

    out.index = i0;
    out.sector = s0.sector;
    out.bankDeg = bankDeg;
    out.halfWidth = halfWidth;
    out.leftWidth = leftWidth;
    out.rightWidth = rightWidth;
    out.hasRailLeft = sampleHasRailLeft[i0];
    out.hasRailRight = sampleHasRailRight[i0];
    out.isOpenSkyEdge = false;
    out.racingLineOffset = racingLineOffset;
    out.racingLineSpeedFactor = racingLineSpeedFactor;
    out.signedCurvature = signedCurvature;
    out.geomCurvature = geomCurvature;
    out.slope = out.tangent.y;
    out.hasDirtShoulder =
      !isCustomDriftGlbTrack &&
      !s0.isTunnel &&
      !s0.noDirtShoulder &&
      (s0.viaductFactor || 0) < 0.05 &&
      (s0.bridgeValleyFactor || 0) < 0.05 &&
      s0.landmarkZone !== 'tunnel' &&
      s0.landmarkZone !== 'viaduct' &&
      s0.landmarkZone !== 'bridge';
    out.isRollercoasterCrest = Boolean(s0.isRollercoasterCrest || s1.isRollercoasterCrest);
    out.coasterWaveIndex = s0.coasterWaveIndex || s1.coasterWaveIndex || 0;
    out.isDamCompressionBasin = Boolean(s0.isDamCompressionBasin || s1.isDamCompressionBasin);
    out.isHighBankedBowl = Boolean(s0.isHighBankedBowl || s1.isHighBankedBowl);
    out.isNarrowSkydeck = Boolean(s0.isNarrowSkydeck || s1.isNarrowSkydeck);
    out.isSwitchbackChicane = Boolean(s0.isSwitchbackChicane || s1.isSwitchbackChicane);
    return out;
  }

  // -------------------------------------------------------------------------
  // VEHICLE STATE & INPUT LISTENERS
  // -------------------------------------------------------------------------
  const keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    drift: false,
  };
  const kbKeys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    drift: false,
  };
  const touchKeys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    drift: false,
  };

  function setActionBanner(text, color = '#00f0ff', duration = 1.65) {
    state.actionBanner = text;
    state.actionBannerColor = color;
    state.actionBannerTimer = duration;
  }

  const state = {
    s: sectorStartArcs[6], // Start on Sector 6 G915 Viaduct approaching Start/Finish gantry
    lateralOffset: 0.0, // -0.0078m to +0.0078m across the 22mm roadbed
    lateralVel: 0.0,
    speed: 0.0, // Stationary (0.0 m/s) in Manual Mode at startup until player presses W/Up or P
    headingYaw: 0.0, // World-differential movement heading relative to track tangent
    velocityHeading: 0.0, // Decoupled movement vector heading along the track arc
    visualYaw: 0.0, // Decoupled 3D car body rotation (velocityHeading + driftAngle)
    turnRight: 0.0, // +1 for D/Right, -1 for A/Left
    steerSmooth: 0.0, // Progressive smoothed manual steering input
    steerAngle: 0.0, // Front wheel steering angle in radians (+0.45 Left A, -0.45 Right D)
    topSpeedMultiplier: 1.0,
    accelMultiplier: 1.0,
    handlingMultiplier: 1.0,
    driftAngleMultiplier: 1.0,
    nitroPowerMultiplier: 1.0,
    nitroDurationMultiplier: 1.0,
    steerInput: 0.0,
    autoGas: false, // Manual Accelerator (Gas) & Brake Pedals by default (toggleable in Settings)
    smoothThrottle: 0.0,
    isAccelerating: false,
    isBraking: false,
    isDrifting: false,
    driftDir: 0, // -1 left, +1 right
    driftAngle: 0.0,
    driftDuration: 0.0,
    driftEntrySpeed: 0.0,
    driftExitBoostTimer: 0.0,
    driftChargeTimer: 0.0,
    driftBoostTier: 0, // 0, 1 (Drift), 2 (Super), 3 (Ultra)
    justFiredDriftBoostTier: 0,
    steerHoldTimer: 0.0,
    steerHoldDir: 0,
    driftReleaseGrace: 0.0,
    suspHeave: 0.0,
    suspPitch: 0.0,
    suspRoll: 0.0,
    shutoGear: 1,
    shutoRpm: 990,
    shutoSlip: 0.0,
    shutoDrift: 0.0,
    shutoAngle: 0.0,
    cornerCleanTimer: 0.0,
    boostCharge: 0.0, // 0.0 to 1.0 (4 segments of 0.25 each — earned strictly from blue road Nitro bottles)
    boostActive: 0.0, // remaining active Nitro boost timer
    activeNitroTier: 0, // 1, 2, 3, or 4 (Max) — scales exact power & duration to collected Nitro count
    shockwaveTimer: 0.0, // remaining Max 4/4 Blue Nitro timer
    justTriggeredOverdrive: false, // one-frame pulse for electric-blue Sonic Boom ring
    wallScrapeSparkTimer: 0.0, // continuous metallic wall-scrape spark cadence
    slipstreamTimer: 0.0, // unused (slipstream removed)
    nearMissFlashTimer: 0.0,
    nearMissCount: 0,
    lastNitroPickupVariant: null,
    lastNitroPickupTimer: 0.0,
    actionBanner: null,
    actionBannerColor: '#00f0ff',
    actionBannerTimer: 0.0,
    stuntType: null, // 'barrel' | 'flatspin' | null
    stuntDir: 1,
    stuntProgress: 0.0,
    stuntElapsed: 0.0,
    stuntInitialRoll: 0.0,
    stuntRollAngle: 0.0,
    stuntSpinAngle: 0.0,
    pendingStuntRewardType: null,
    completedStuntType: null,
    stuntCalloutText: null,
    stuntCalloutType: null,
    stuntCalloutTimer: 0.0,
    driftScore: 0,
    currentDriftPoints: 0,
    driftCombo: 1,
    driftChainTimer: 0.0,
    hopHeight: 0.0,
    hopVel: 0.0,
    rampPitch: 0.0,
    rampRoll: 0.0,
    terrainPitch: 0.0,
    slopeAngleRad: 0.0,
    prevSlopeAngleRad: 0.0,
    prevSpeed: 0.0,
    longitudinalAccel: 0.0,
    lateralG: 0.0,
    suspPitch: 0.0,
    suspPitchVel: 0.0,
    suspRoll: 0.0,
    suspRollVel: 0.0,
    suspHeave: 0.0,
    suspHeaveVel: 0.0,
    onRampSurface: false,
    rampSurfaceHeight: 0.0,
    spinoutTimer: 0.0,
    spinoutDir: 1,
    wallWreckTimer: 0.0,
    wallWreckRealTimer: 0.0,
    wallRespawnHoloTimer: 0.0,
    wallWreckSide: 1,
    justTriggeredWallWreck: false,
    shatteredGlassTimer: 0.0,
    hitStopTimer: 0.0,
    knockdownComboCount: 0,
    knockdownComboTimer: 0.0,
    knockdownFlashTimer: 0.0,
    knockdownTriggerCooldown: 0.0,
    takedownSurgeTimer: 0.0,
    takedownSpeedFloor: 0.0,
    knockdownType: null,
    knockdownVictimName: '',
    knockdownStabilizeTimer: 0.0,
    justTriggeredKnockdown: false,
    knockdownRivalId: null,
    knockdownSide: 1,
    raceMissedNitroCount: 0,
    raceCollectedNitroCount: 0,
    raceDryCatchRampCount: 0,
    raceDryZeroNitroCatchRamps: 0,
    raceChasmFallCount: 0,
    raceGuardrailWreckCount: 0,
    raceMaxWreckSpeedKmh: 0,
    raceKnockdownCount: 0,
    raceKnockedDownRivalIds: [],
    closeDodgeFlashTimer: 0.0,
    raceCloseDodgeCount: 0,
    raceObstacleHitCount: 0,
    raceFirstObstacleHitLabel: null,
    raceFirstObstacleHitSpeedKmh: 0,
    raceBarrelTakedownCount: 0,
    carImpactTimer: 0.0,
    cameraShake: 0.0,
    pendingImpactCount: 0,
    pendingImpacts: [
      { pos: new THREE.Vector3(), normal: new THREE.Vector3(), severity: 0.0 },
      { pos: new THREE.Vector3(), normal: new THREE.Vector3(), severity: 0.0 },
      { pos: new THREE.Vector3(), normal: new THREE.Vector3(), severity: 0.0 },
      { pos: new THREE.Vector3(), normal: new THREE.Vector3(), severity: 0.0 },
    ],
    curbRumble: 0.0,
    railImpactActive: false,
    railHitCooldown: 0.0,
    railScrapeEntrySpeed: 0.0,
    railScrapeGraceTimer: 0.0,
    propScrapeCooldown: 0.0,
    wallStuckTimer: 0.0,
    downforceG: 1.0,
    autopilot: false, // Starts 100% in Manual Mode at 0.0 m/s!
    victoryCruise: false, // Celebratory AI cruise after completing 3 laps
    raceClockActive: false, // Starts ticking when F1 5-light countdown turns OFF (or when driving begins)
    countdownLocked: false, // Holds kart at starting grid while 5 F1 red lights count down
    wasCountdownLocked: false,
    launchWindowTimer: 0.0,
    lapCount: 1,
    totalLaps: 3,
    lapDistanceTraveled: 0.0,
    totalDistanceTraveled: 0.0,
    currentLapTime: 0.0,
    totalRaceTime: 0.0,
    lapTimes: [],
    raceFinished: false,
    finishTotalTime: null,
    bestLapTime: null,
    lastLapTime: null,
    sector: 6,
    bankDeg: 0.0,
    altitudeMm: 35.0,
    activeKeysStr: 'NONE',
    lastRoadTurnDeg: 0.0,
    lastSteerTurnDeg: 0.0,
    signedCurvature: 0.0,
    distToLeftRailMm: 9.0,
    distToRightRailMm: 9.0,
    railZone: 'TRACK',
    angledIntoRail: false,
    steeringAway: false,
    position: new THREE.Vector3(0, 0.035, 0.255),
    tangent: new THREE.Vector3(-1, 0, 0),
    right: new THREE.Vector3(0, 0, -1),
    normal: new THREE.Vector3(0, 1, 0),
    quaternion: new THREE.Quaternion(),
    postLandingGraceTimer: 0.0,
    raceNitroCount: 0,
    raceShockwaveCount: 0,
    raceDriftMeters: 0.0,
    raceLongestDriftSec: 0.0,
    raceTopSpeedKmh: 0,
    raceHeavyWallImpacts: 0,
  };

  let onLapCompleteCallback = null;
  let onModeChangeCallback = null;
  let onRaceFinishCallback = null;
  let onRailImpactCallback = null;

  function computeActiveKeysStr() {
    return (
      [keys.forward && 'W', keys.left && 'A', keys.backward && 'S', keys.right && 'D']
        .filter(Boolean)
        .join('+') || 'NONE'
    );
  }

  function computeRailZone(latOffset, leftW = 0.03727, rightW = 0.03727) {
    const sideW = latOffset >= 0 ? rightW : leftW;
    const railInset = isCustomDriftGlbTrack ? 0.0046 : 0.0042;
    const curbInset = isCustomDriftGlbTrack ? 0.0062 : 0.0064;
    const railLim = Math.max(0.0055, sideW - railInset);
    const curbLim = Math.max(0.0040, sideW - curbInset);
    if (latOffset <= -railLim) return 'L-RAIL';
    if (latOffset >= railLim) return 'R-RAIL';
    if (latOffset <= -curbLim) return 'L-CURB';
    if (latOffset >= curbLim) return 'R-CURB';
    return 'TRACK';
  }

  /**
   * Updates 3D world position and right-handed basis quaternion (det = +1)
   * from the current spline arc-length `state.s`, `state.lateralOffset`, and `state.headingYaw`.
   */
  function syncPoseFromSpline() {
    const newFrame = sampleTrackAtArcLength(state.s);
    const wheelBaseHalf = 0.0056;
    const aheadFrame = sampleTrackAtArcLength(state.s + wheelBaseHalf, _nextSampleOut);
    const rearFrame = sampleTrackAtArcLength(state.s - wheelBaseHalf, _rearSampleOut);
    const halfW = newFrame.halfWidth || 0.03727;
    const leftW = newFrame.leftWidth || halfW;
    const rightW = newFrame.rightWidth || halfW;
    state.sector = newFrame.sector;
    state.bankDeg = newFrame.bankDeg;
    state.halfWidth = halfW;
    state.leftWidth = leftW;
    state.rightWidth = rightW;
    state.slope = newFrame.slope;
    state.curvature = Math.abs(newFrame.signedCurvature);
    state.signedCurvature = newFrame.signedCurvature;
    state.distToLeftRailMm = (state.lateralOffset - -leftW) * 1000;
    state.distToRightRailMm = (rightW - state.lateralOffset) * 1000;
    state.railZone = computeRailZone(state.lateralOffset, leftW, rightW);
    state.activeKeysStr = computeActiveKeysStr();

    // Sample exact 3D road surface contact plane across front and rear axles at current lateralOffset
    // so all 4 tires stay locked flush onto the asphalt height and slope over crests, dips, and banking
    _frontAxlePos
      .copy(aheadFrame.position)
      .addScaledVector(aheadFrame.right, state.lateralOffset);
    _rearAxlePos
      .copy(rearFrame.position)
      .addScaledVector(rearFrame.right, state.lateralOffset);
    if (isStraightHighwayTrack) {
      _wheelbaseTangent.set(0.0, 0.0, -1.0);
      _wheelbaseNormal.set(0.0, 1.0, 0.0);
      _left.set(-1.0, 0.0, 0.0);
    } else {
      _wheelbaseTangent.subVectors(_frontAxlePos, _rearAxlePos);
      if (_wheelbaseTangent.lengthSq() > 1e-10) {
        _wheelbaseTangent.normalize();
      } else {
        _wheelbaseTangent.copy(newFrame.tangent);
      }

      _wheelbaseNormal
        .copy(newFrame.normal)
        .add(aheadFrame.normal)
        .add(rearFrame.normal)
        .normalize();
      // Orthonormalize _wheelbaseNormal against _wheelbaseTangent
      _left.crossVectors(_wheelbaseNormal, _wheelbaseTangent).normalize();
      _wheelbaseNormal.crossVectors(_wheelbaseTangent, _left).normalize();
    }

    state.tangent.copy(_wheelbaseTangent);
    state.right.copy(newFrame.right);
    state.normal.copy(_wheelbaseNormal);

    // Calculate forward wheelbase slope angle in radians for physics & suspension dynamics
    const wheelBaseDy = _frontAxlePos.y - _rearAxlePos.y;
    const wheelBaseSpan = Math.max(0.004, wheelBaseHalf * 2.0);
    const axleSlope = THREE.MathUtils.clamp(wheelBaseDy / wheelBaseSpan, -0.65, 0.65);
    const blendedSlope = newFrame.slope * 0.40 + axleSlope * 0.60;
    state.slopeAngleRad = Math.asin(THREE.MathUtils.clamp(blendedSlope, -0.65, 0.65));

    // Compute magnetic/aerodynamic downforce G-load (1.0G + speed^2 banking G)
    state.downforceG =
      1.0 +
      (state.speed * state.speed) / 0.26 +
      Math.abs(Math.sin(THREE.MathUtils.degToRad(newFrame.bankDeg))) * 0.65;

    // World 3D position = spline center + right * lateralOffset + normal * (asphaltCrownHeight + hopHeight)
    // Store rumbleLift separately for visual chassis suspension so the camera stays 100% jitter-free on curbs
    state.rumbleLift =
      state.curbRumble > 0
        ? Math.abs(Math.sin(state.s * 620.0)) * 0.00024 * state.curbRumble
        : 0.0;
    // Supports full punchy ramp airtime AND negative vertical elevation on the lower Catch-Ramp / chasm drop
    const jumpLift = Math.min(0.060, Math.max(-0.024, state.hopHeight || 0.0));

    // 0.00003 plants all 4 tires flush onto the asphalt road surface with zero floating gap
    const midBridgeY = (_frontAxlePos.y + _rearAxlePos.y) * 0.5;
    const sagCorrection = (midBridgeY - newFrame.position.y) * 0.45;
    state.position
      .copy(newFrame.position)
      .addScaledVector(newFrame.right, state.lateralOffset)
      .addScaledVector(_wheelbaseNormal, 0.00003 + Math.max(-0.00006, sagCorrection) + jumpLift);

    state.altitudeMm = Math.max(0, state.position.y * 1000.0);

    // Right-handed orthonormal basis locked to the 4-wheel road plane: +X = left, +Y = normal, +Z = tangent
    state.velocityHeading = state.headingYaw;
    state.visualYaw = state.velocityHeading + (state.driftAngle || 0.0);
    _rotMat.makeBasis(_left, _wheelbaseNormal, _wheelbaseTangent);
    _baseQuat.setFromRotationMatrix(_rotMat);
    _yawQuat.setFromAxisAngle(_wheelbaseNormal, state.velocityHeading);
    state.quaternion.copy(_yawQuat.multiply(_baseQuat));
  }

  // Initialize exact right-handed pose at the Start/Finish gantry before frame 1
  if (playerGridSlot) {
    state.s = playerGridSlot.s;
    state.lateralOffset = playerGridSlot.lateralOffset;
    state.headingYaw = playerGridSlot.headingYaw || 0.0;
    state.velocityHeading = state.headingYaw;
    state.visualYaw = state.headingYaw;
  }
  syncPoseFromSpline();

  function setAutopilot(val) {
    const nextVal = Boolean(val);
    const changed = state.autopilot !== nextVal;
    state.autopilot = nextVal;
    if (nextVal) {
      state.victoryCruise = false;
      state.raceFinished = false;
      state.raceClockActive = false;
      state.totalRaceTime = 0.0;
      state.currentLapTime = 0.0;
      state.bestLapTime = null;
      state.lastLapTime = null;
      state.lapCount = 1;
      state.lapTimes = [];
      state.finishTotalTime = null;
      state.cornerCleanTimer = 0.0;
      state.railImpactActive = false;
      state.railHitCooldown = 0.0;
      state.railScrapeEntrySpeed = 0.0;
      state.railScrapeGraceTimer = 0.0;
      state.propScrapeCooldown = 0.0;
      state.postLandingGraceTimer = 0.0;
      state.raceNitroCount = 0;
      state.raceShockwaveCount = 0;
      state.raceDriftMeters = 0.0;
      state.raceLongestDriftSec = 0.0;
      state.raceTopSpeedKmh = 0;
      state.raceHeavyWallImpacts = 0;
      if (state.speed < 0.10) {
        state.speed = 0.187;
      }
    }
    if (changed && onModeChangeCallback) {
      onModeChangeCallback(nextVal);
    }
  }

  function teleportToSector(sectorNum) {
    const isStartGrid = sectorNum === 6 && playerGridSlot;
    const targetArc = isStartGrid
      ? playerGridSlot.s
      : (sectorStartArcs[sectorNum] ?? sectorStartArcs[6] ?? 0.0);
    state.s = targetArc;
    state.lateralOffset = isStartGrid ? playerGridSlot.lateralOffset : 0.0;
    state.lateralVel = 0.0;
    state.headingYaw = isStartGrid ? (playerGridSlot.headingYaw || 0.0) : 0.0;
    state.velocityHeading = state.headingYaw;
    state.visualYaw = state.headingYaw;
    state.turnRight = 0.0;
    state.steerSmooth = 0.0;
    state.steerAngle = 0.0;
    state.steerInput = 0.0;
    state.isBraking = false;
    state.driftAngle = 0.0;
    state.driftDuration = 0.0;
    state.driftEntrySpeed = 0.0;
    state.driftExitBoostTimer = 0.0;
    state.isDrifting = false;
    state.driftDir = 0;
    state.driftChargeTimer = 0.0;
    state.driftBoostTier = 0;
    state.justFiredDriftBoostTier = 0;
    state.steerHoldTimer = 0.0;
    state.steerHoldDir = 0;
    state.driftReleaseGrace = 0.0;
    state.cornerCleanTimer = 0.0;
    state.railImpactActive = false;
    state.railHitCooldown = 0.0;
    state.railScrapeEntrySpeed = 0.0;
    state.railScrapeGraceTimer = 0.0;
    state.propScrapeCooldown = 0.0;
    state.wallStuckTimer = 0.0;
    state.angledIntoRail = false;
    state.steeringAway = false;
    state.lastRoadTurnDeg = 0.0;
    state.lastSteerTurnDeg = 0.0;
    state.boostCharge = 1.0;
    state.boostActive = 0.0;
    state.activeNitroTier = 0;
    state.shockwaveTimer = 0.0;
    state.slipstreamTimer = 0.0;
    state.nearMissFlashTimer = 0.0;
    state.lastNitroPickupTimer = 0.0;
    state.actionBanner = null;
    state.actionBannerTimer = 0.0;
    state.stuntType = null;
    state.stuntDir = 1;
    state.stuntProgress = 0.0;
    state.stuntElapsed = 0.0;
    state.stuntInitialRoll = 0.0;
    state.stuntRollAngle = 0.0;
    state.stuntSpinAngle = 0.0;
    state.pendingStuntRewardType = null;
    state.completedStuntType = null;
    state.stuntCalloutText = null;
    state.stuntCalloutType = null;
    state.stuntCalloutTimer = 0.0;
    state.hopHeight = 0.0;
    state.hopVel = 0.0;
    state.isAirborne = false;
    state.postLandingGraceTimer = 0.0;
    state.rampPitch = 0.0;
    state.rampRoll = 0.0;
    state.terrainPitch = 0.0;
    state.slopeAngleRad = 0.0;
    state.prevSlopeAngleRad = 0.0;
    state.prevSpeed = 0.0;
    state.longitudinalAccel = 0.0;
    state.lateralG = 0.0;
    state.suspPitch = 0.0;
    state.suspPitchVel = 0.0;
    state.suspRoll = 0.0;
    state.suspRollVel = 0.0;
    state.suspHeave = 0.0;
    state.suspHeaveVel = 0.0;
    state.onRampSurface = false;
    state.rampSurfaceHeight = 0.0;
    state.onCatchRamp = false;
    state.splitGapJumpActive = false;
    state.splitGapJumpUsedNitro = false;
    state.chasmRecoveryTimer = 0.0;
    state.justHitCatchRamp = false;
    state.justClearedSplitGap = false;
    state.justStartedChasmRecovery = false;
    state.coasterHopCooldown = 0.0;
    state.damCompressionCooldown = 0.0;
    state.wallWreckTimer = 0.0;
    state.wallWreckRealTimer = 0.0;
    state.wallRespawnHoloTimer = 0.0;
    state.wallWreckSide = 1;
    state.justTriggeredWallWreck = false;
    state.shatteredGlassTimer = 0.0;
    state.hitStopTimer = 0.0;
    state.knockdownComboCount = 0;
    state.knockdownComboTimer = 0.0;
    state.knockdownFlashTimer = 0.0;
    state.knockdownTriggerCooldown = 0.0;
    state.takedownSurgeTimer = 0.0;
    state.takedownSpeedFloor = 0.0;
    state.knockdownType = null;
    state.knockdownVictimName = '';
    state.knockdownStabilizeTimer = 0.0;
    state.justTriggeredKnockdown = false;
    state.knockdownRivalId = null;
    state.knockdownSide = 1;
    state.spinoutTimer = 0.0;
    state.carImpactTimer = 0.0;
    state.cameraShake = 0.0;
    state.pendingImpactCount = 0;
    state.speed = state.autopilot || state.victoryCruise ? 0.187 : 0.0;
    state.prevSpeed = state.speed;
    syncPoseFromSpline();
    state.prevSlopeAngleRad = state.slopeAngleRad;
  }

  // ---------------------------------------------------------------------------
  // VERBATIM SHUTO VEHICLE PHYSICS (from index-f1daab86.html lines 695–969)
  // SI units throughout. Fixed 120 Hz sub-step. Zero fake drift-to-boost.
  // ---------------------------------------------------------------------------
  const SHUTO_SPEC = {
    mass: 1455,
    wheelbase: 2.72,
    front: 0.445,
    height: 0.462,
    inertia: 1.58,
    radius: 0.346,
    final: 3.73,
    gears: [3.16, 3.24, 2.22, 1.63, 1.29, 1.04, 0.87, 0.74],
    idle: 990,
    shift: 8100,
    red: 8400,
    torque: 695,
    efficiency: 0.896,
    cda: 0.656,
    traction: 0.735,
    grip: 1.39,
    damping: 1.0,
    steer: 0.586,
    shiftTime: 0.096,
  };
  const SHUTO_L = SHUTO_SPEC.wheelbase;
  const SHUTO_A = SHUTO_L * (1.0 - SHUTO_SPEC.front);
  const SHUTO_B = SHUTO_L - SHUTO_A;
  const SHUTO_FIXED = 1.0 / 120.0;
  const shutoClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const shutoUnit = (v) => shutoClamp(v, 0.0, 1.0);
  const shutoBlend = (a, b, t) => a + (b - a) * t;
  const shutoDamp = (a, b, hz, dt) => shutoBlend(a, b, 1.0 - Math.exp(-hz * dt));

  const shuto = {
    vx: 0.0,
    vz: 0.0,
    yaw: 0.0,
    yawRate: 0.0,
    steer: 0.0,
    brake: 0.0,
    gear: 1,
    rpm: SHUTO_SPEC.idle,
    load: 0.0,
    slip: 0.0,
    drift: 0.0,
    angle: 0.0,
    wheelspin: 0.0,
    shift: 0.0,
    heave: 0.0,
    pitch: 0.0,
    roll: 0.0,
    wheels: [0, 0, 0, 0],
    steerInput: 0.0,
    shiftHold: 0.0,
    reverseHold: 0.0,
    lock: 0.0,
    longAccel: 0.0,
    latAccel: 0.0,
    pitchVelocity: 0.0,
    rollVelocity: 0.0,
    heaveVelocity: 0.0,
    brakeHold: 0.0,
    dtBank: 0.0,
    distX: 0.0,
    distZ: 0.0,
  };

  function resetShuto() {
    shuto.vx = 0.0;
    shuto.vz = 0.0;
    shuto.yaw = 0.0;
    shuto.yawRate = 0.0;
    shuto.steer = 0.0;
    shuto.brake = 0.0;
    shuto.gear = 1;
    shuto.rpm = SHUTO_SPEC.idle;
    shuto.load = 0.0;
    shuto.slip = 0.0;
    shuto.drift = 0.0;
    shuto.angle = 0.0;
    shuto.wheelspin = 0.0;
    shuto.shift = 0.0;
    shuto.heave = 0.0;
    shuto.pitch = 0.0;
    shuto.roll = 0.0;
    shuto.wheels[0] = shuto.wheels[1] = shuto.wheels[2] = shuto.wheels[3] = 0.0;
    shuto.steerInput = 0.0;
    shuto.shiftHold = 0.0;
    shuto.reverseHold = 0.0;
    shuto.lock = 0.0;
    shuto.longAccel = 0.0;
    shuto.latAccel = 0.0;
    shuto.pitchVelocity = 0.0;
    shuto.rollVelocity = 0.0;
    shuto.heaveVelocity = 0.0;
    shuto.brakeHold = 0.0;
    shuto.dtBank = 0.0;
    shuto.distX = 0.0;
    shuto.distZ = 0.0;
    state.suspHeave = 0.0;
    state.suspPitch = 0.0;
    state.suspRoll = 0.0;
    state.shutoGear = 1;
    state.shutoRpm = SHUTO_SPEC.idle;
    state.shutoSlip = 0.0;
    state.shutoDrift = 0.0;
    state.shutoAngle = 0.0;
  }

  function stepShutoSub(h, frame, gasIn, brakeIn, turnIn, handIn, wet, nitroActive, nitroAccelMult) {
    const spec = SHUTO_SPEC;
    const L = SHUTO_L;
    const a = SHUTO_A;
    const b = SHUTO_B;
    const s = shuto;
    const gas = shutoUnit(gasIn);
    const brake = shutoUnit(brakeIn);
    const turn = shutoClamp(turnIn, -1.0, 1.0);
    const hand = shutoUnit(handIn);
    let sx = Math.sin(s.yaw);
    let cz = Math.cos(s.yaw);
    const u = s.vx * sx - s.vz * cz;
    const v = s.vx * cz + s.vz * sx;
    const speed = Math.abs(u);
    const velocity = Math.hypot(u, v);
    const dynamic = shutoUnit((speed - 2.6) / 4.7);
    const sideAngle = Math.atan2(v, Math.max(3.0, speed));
    s.shiftHold = Math.max(0.0, s.shiftHold - h);
    s.shift = Math.max(0.0, s.shift - h);
    if (brake > 0.1 && gas < 0.08 && u < 0.48 && !hand) {
      s.reverseHold += h;
      if (s.reverseHold >= 0.22 || u < -0.65) s.gear = -1;
    } else {
      s.reverseHold = 0.0;
    }
    if (s.gear < 0 && ((gas > 0.08 && u > -0.4) || u > 1.6)) s.gear = 1;
    const reverse = s.gear === -1;
    const opposition = (!reverse && u < -0.55 && gas > 0.02) || (reverse && u > 0.55 && brake > 0.02);
    const demand = opposition ? 0.0 : reverse ? brake : gas;
    const footBrake = opposition ? Math.max(gas, brake) : reverse ? gas : brake;
    s.brakeHold = footBrake > 0.015 || hand ? 0.08 : Math.max(0.0, s.brakeHold - h);
    s.brake = s.brakeHold ? Math.max(0.7, footBrake, hand) : 0.0;
    s.lock = shutoDamp(s.lock, hand, hand ? 15.0 : 6.8, h);
    const grip = spec.grip * 9.81 * (1.0 - 0.222 * wet) * (1.0 + 0.000031 * speed * speed);
    const loadF = shutoClamp(spec.front - (s.longAccel * spec.height) / (L * 9.81), 0.25, 0.75);

    // Dual-clutch shift hysteresis and variable launch clutch
    const revScale = (spec.final * 60.0) / (2.0 * Math.PI * spec.radius);
    let ratio = spec.gears[Math.max(0, s.gear)];
    const coupled = speed * revScale * ratio;
    if (!reverse && !s.shiftHold) {
      let next = s.gear;
      if (coupled > spec.shift * (0.69 + demand * 0.31) && next < spec.gears.length - 1) next++;
      else if (next > 1 && speed * revScale * spec.gears[next - 1] < spec.shift * (0.47 + demand * 0.285)) next--;
      if (next !== s.gear) {
        s.gear = next;
        ratio = spec.gears[next];
        s.shift = spec.shiftTime;
        s.shiftHold = 0.26;
      }
    }
    const rev = Math.max(speed * revScale * ratio, spec.idle + demand * 2440.0 * shutoUnit(1.0 - speed * 0.039));
    const power = demand * (s.shift > 0.0 ? 0.16 : 1.0) * (reverse ? 0.53 : 1.0);
    const rpmTarget = shutoClamp(rev + s.wheelspin * 1170.0, spec.idle, spec.red);
    s.rpm = shutoDamp(s.rpm, rpmTarget, s.shift ? 23.0 : 15.0, h);
    s.load = shutoDamp(s.load, power, 21.0, h);
    const torqueCurve =
      0.696 +
      0.318 * shutoUnit((s.rpm - 900.0) / 2370.0) -
      0.166 * shutoUnit((s.rpm / spec.red - 0.72) / 0.28);
    const engine = (spec.torque * torqueCurve * ratio * spec.final * spec.efficiency) / (spec.mass * spec.radius);
    const driven = engine * power * (1.0 - s.lock * 0.9) * (nitroActive ? nitroAccelMult : 1.0);
    const maxDrive = grip * spec.traction * (1.0 - s.lock * 0.48) * (nitroActive ? 1.55 : 1.0);
    const bound = reverse ? 15.0 : (spec.red / (revScale * ratio)) * (nitroActive ? 1.24 : 1.0);
    const drive = Math.min(maxDrive, driven) * shutoUnit((bound - speed) * 0.72);
    s.wheelspin = shutoDamp(
      s.wheelspin,
      shutoUnit((driven - maxDrive) * 0.088) * shutoUnit(1.2 - speed * 0.056),
      8.0,
      h
    );
    const brakeAccel = grip * footBrake * 0.984 + s.lock * (4.2 + Math.min(8.0, speed * 0.31));
    const drag = (0.6125 * spec.cda * speed * speed) / spec.mass + 0.135 + wet * 0.043 + (1.0 - demand) * 0.000087 * s.rpm;
    const freeSpeed = u + (reverse ? -drive : drive) * h;
    const ax = (reverse ? -drive : drive) - Math.sign(freeSpeed) * Math.min(drag + brakeAccel, Math.abs(freeSpeed) / h);

    // Dynamic bicycle. Per-axle slip angles & saturating tanh tyres.
    s.steerInput = shutoDamp(
      s.steerInput,
      turn,
      Math.abs(turn) < Math.abs(s.steerInput) || turn * s.steerInput < 0.0 ? 15.0 : 8.6,
      h
    );
    const steerLimit = spec.steer / (1.0 + 0.0053 * speed * speed) + 0.013;
    const d = s.steerInput * Math.min(spec.steer, steerLimit + s.lock * 0.205);
    const slide = shutoUnit((Math.abs(sideAngle) - 0.075) * 3.25) * dynamic;
    const drifting = Math.max(slide, s.lock * dynamic);
    const counter = u > 0.0 ? sideAngle * (0.27 + 0.52 * slide) : 0.0;
    s.steer = shutoClamp(d + counter, -spec.steer, spec.steer);
    const alphaF = Math.atan2(v + s.yawRate * a, Math.max(2.5, speed)) - Math.sign(u) * s.steer;
    const alphaR = Math.atan2(v - s.yawRate * b, Math.max(2.5, speed));
    const gripF = grip * loadF * Math.sqrt(Math.max(0.0, 1.0 - 0.72 * footBrake * footBrake));
    const gripR =
      grip *
      (1.0 - loadF) *
      (1.0 - s.lock * 0.84) *
      Math.sqrt(Math.max(0.0, 1.0 - 0.268 * Math.pow(drive / Math.max(0.01, maxDrive), 2) - 0.42 * footBrake * footBrake));
    const front = -gripF * Math.tanh(12.0 * alphaF);
    const rear = -gripR * Math.tanh(13.5 * alphaR);
    let lateral = front * Math.cos(s.steer) + rear;
    const yawAccel = (a * front * Math.cos(s.steer) - b * rear) / spec.inertia;

    // Stability yaw controller when rear breaks loose
    const kinematic = (u * Math.tan(d)) / L;
    const limit = Math.min(2.3, (grip / Math.max(speed, 1.5)) * (1.0 + drifting * 0.58));
    const yawDemand = shutoClamp(kinematic, -limit, limit);
    let omega = s.yawRate + yawAccel * h;
    omega = shutoDamp(omega, yawDemand, 2.1 + drifting * 3.6 + (1.0 - Math.abs(s.steerInput)) * 2.7, h);
    omega = shutoClamp(omega, -limit * 0.99 - 0.1, limit * 0.99 + 0.1);
    if (u > 0.0) {
      omega += sideAngle * (1.0 - s.lock * 0.86) * (6.0 + slide * 6.0) * h;
      const restore = -v * (1.0 - s.lock * 0.63) * (1.85 + slide * 1.35);
      lateral = shutoClamp(lateral + restore, -grip * (1.05 + drifting * 0.27), grip * (1.05 + drifting * 0.27));
    }
    s.yawRate = shutoBlend(shutoDamp(s.yawRate, kinematic, 16.0, h), omega, dynamic);
    const tireDrag = Math.min(speed / h, Math.abs(front * Math.sin(s.steer)) * 0.55 + Math.abs(v) * slide * 0.31);
    const du = ax - Math.sign(u) * tireDrag;
    const uNext = u + du * h;
    const vNext = shutoBlend(shutoDamp(v, b * s.yawRate, 16.0, h), v + lateral * h, dynamic);
    s.vx = sx * uNext + cz * vNext;
    s.vz = -cz * uNext + sx * vNext;
    s.yaw += s.yawRate * h;
    s.distX += s.vx * h;
    s.distZ += s.vz * h;

    // Rotate velocity & relative yaw cleanly with curved track tangent so corners load tyres naturally
    const fwdStepM = Math.max(0.0, -s.vz);
    const roadTurnRad = (frame.geomCurvature || 0.0) * (fwdStepM / 240.0) * h;
    if (roadTurnRad !== 0.0) {
      const rotCw = -roadTurnRad;
      const cr = Math.cos(rotCw);
      const sr = Math.sin(rotCw);
      const nvx = s.vx * cr - s.vz * sr;
      const nvz = s.vx * sr + s.vz * cr;
      s.vx = nvx;
      s.vz = nvz;
      s.yaw += rotCw;
    }
    // Prevent wrong-way full spinout loops on enclosed race corridors
    s.yaw = shutoClamp(s.yaw, -1.15, 1.15);
    // Keep forward velocity >= 0 so lap/checkpoint counters never unwind backwards
    if (s.vz > 0.0) s.vz = 0.0;

    sx = Math.sin(s.yaw);
    cz = Math.cos(s.yaw);
    const curSpeed = s.vx * sx - s.vz * cz;
    s.angle = Math.atan2(s.vx * cz + s.vz * sx, Math.max(2.0, Math.abs(curSpeed)));
    const slip = Math.max(
      shutoUnit((Math.abs(alphaF) - 0.105) * 3.2),
      shutoUnit((Math.abs(alphaR) - 0.06) * 3.6),
      s.wheelspin * 0.72,
      s.lock,
      slide
    );
    s.slip = shutoDamp(s.slip, slip * shutoUnit(velocity * 0.215), 16.0, h);
    s.drift = shutoDamp(s.drift, shutoUnit((Math.abs(s.angle) - 0.097) * 3.8) * shutoUnit((u - 4.0) * 0.25), 12.0, h);
    s.longAccel = shutoDamp(s.longAccel, du, 12.0, h);
    s.latAccel = shutoDamp(s.latAccel, shutoBlend(u * s.yawRate, lateral, dynamic), 12.0, h);

    // Verbatim SHUTO sprung-mass suspension (heave, pitch, roll)
    const w = s.wheels;
    for (let i = 0; i < 4; i++) {
      const l = i < 2 ? a : -b;
      const t = i & 1 ? 0.84 : -0.84;
      const wx = s.distX + sx * l + cz * t;
      const wz = s.distZ - cz * l + sx * t;
      const seam = Math.min(Math.abs(wx - 40.0 * Math.round(wx / 40.0)), Math.abs(wz - 40.0 * Math.round(wz / 40.0)));
      const wy =
        0.0044 * Math.sin(1.2 * wx + 0.87 * wz) +
        0.0021 * Math.sin(2.73 * wx - 2.61 * wz) +
        0.0018 * Math.sin(6.51 * wx + 5.24 * wz) -
        Math.max(0.0, 1.0 - seam / 0.165) * 0.012;
      w[i] = shutoDamp(w[i], wy, 70.0, h);
    }
    const ride = 0.25 * (w[0] + w[1] + w[2] + w[3]);
    const pitch = (0.5 * (w[0] + w[1] - w[2] - w[3])) / L + 0.00265 * s.longAccel;
    const roll = 0.295 * (w[1] + w[3] - w[0] - w[2]) + s.latAccel * 0.0036;
    s.heaveVelocity += ((ride - s.heave) * 206.0 - 17.0 * s.heaveVelocity) * h;
    s.pitchVelocity += ((pitch - s.pitch) * 178.0 - 16.5 * spec.damping * s.pitchVelocity) * h;
    s.rollVelocity += ((roll - s.roll) * 145.0 - 14.6 * spec.damping * s.rollVelocity) * h;
    s.heave = shutoClamp(s.heave + s.heaveVelocity * h, -0.055, 0.066);
    s.pitch = shutoClamp(s.pitch + s.pitchVelocity * h, -0.067, 0.065);
    s.roll = shutoClamp(s.roll + s.rollVelocity * h, -0.093, 0.093);
  }

  function resetToStart() {
    resetShuto();
    state.victoryCruise = false;
    state.raceFinished = false;
    state.totalRaceTime = 0.0;
    state.currentLapTime = 0.0;
    state.bestLapTime = null;
    state.lastLapTime = null;
    state.lapCount = 1;
    const startOffset = playerGridSlot ? (playerGridSlot.signedOffsetFromStart || -0.025) : 0.0;
    state.lapDistanceTraveled = startOffset;
    state.totalDistanceTraveled = startOffset;
    state.nextCheckpointIdx = 0;
    state.checkpointsPassedCount = 0;
    state.totalCheckpoints = trackCheckpoints.length || 8;
    state.lapTimes = [];
    state.finishTotalTime = null;
    state.raceClockActive = false;
    state.countdownLocked = false;
    state.wasCountdownLocked = false;
    state.launchWindowTimer = 0.0;
    state.smoothThrottle = 0.0;
    state.cornerCleanTimer = 0.0;
    state.railImpactActive = false;
    state.railHitCooldown = 0.0;
    state.railScrapeEntrySpeed = 0.0;
    state.railScrapeGraceTimer = 0.0;
    state.propScrapeCooldown = 0.0;
    state.postLandingGraceTimer = 0.0;
    state.wallStuckTimer = 0.0;
    state.angledIntoRail = false;
    state.steeringAway = false;
    state.driftScore = 0;
    state.currentDriftPoints = 0;
    state.driftCombo = 1;
    state.driftChainTimer = 0.0;
    state.raceNitroCount = 0;
    state.raceShockwaveCount = 0;
    state.raceDriftMeters = 0.0;
    state.raceLongestDriftSec = 0.0;
    state.raceTopSpeedKmh = 0;
    state.raceHeavyWallImpacts = 0;
    state.raceMissedNitroCount = 0;
    state.raceCollectedNitroCount = 0;
    state.raceDryCatchRampCount = 0;
    state.raceDryZeroNitroCatchRamps = 0;
    state.raceChasmFallCount = 0;
    state.raceGuardrailWreckCount = 0;
    state.raceMaxWreckSpeedKmh = 0;
    state.raceKnockdownCount = 0;
    state.raceKnockedDownRivalIds = [];
    state.closeDodgeFlashTimer = 0.0;
    state.raceCloseDodgeCount = 0;
    state.raceObstacleHitCount = 0;
    state.raceFirstObstacleHitLabel = null;
    state.raceFirstObstacleHitSpeedKmh = 0;
    state.raceBarrelTakedownCount = 0;
    kbKeys.forward = false;
    kbKeys.backward = false;
    kbKeys.left = false;
    kbKeys.right = false;
    kbKeys.drift = false;
    clearTouchKeys();
    teleportToSector(6);
  }

  function notifyLightsOut() {
    state.countdownLocked = false;
    state.wasCountdownLocked = false;
    state.raceClockActive = true;
    state.launchWindowTimer = 0.0;
    state.boostActive = 0.0;
  }

  function syncCombinedKeys() {
    keys.forward = Boolean(kbKeys.forward || touchKeys.forward);
    keys.backward = Boolean(kbKeys.backward || touchKeys.backward);
    keys.left = Boolean(kbKeys.left || touchKeys.left);
    keys.right = Boolean(kbKeys.right || touchKeys.right);
    keys.drift = Boolean(kbKeys.drift || touchKeys.drift);
    state.activeKeysStr = computeActiveKeysStr();
  }

  function setTouchKey(dir, isDown) {
    if (!(dir in touchKeys)) return;
    const nextDown = Boolean(isDown);
    touchKeys[dir] = nextDown;
    if (nextDown && state.autopilot) {
      setAutopilot(false);
    }
    syncCombinedKeys();
  }

  let analogSteer = null;
  let steeringSensitivity = 1.0;

  function setAnalogSteer(val) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
      analogSteer = null;
      return;
    }
    analogSteer = THREE.MathUtils.clamp(Number(val), -1.0, 1.0);
    if (Math.abs(analogSteer) > 0.05 && state.autopilot) {
      setAutopilot(false);
    }
  }

  function setSteeringSensitivity(scale) {
    const parsed = Number(scale);
    if (!Number.isFinite(parsed)) return;
    steeringSensitivity = THREE.MathUtils.clamp(parsed, 0.5, 1.5);
  }

  function clearTouchKeys() {
    touchKeys.forward = false;
    touchKeys.backward = false;
    touchKeys.left = false;
    touchKeys.right = false;
    touchKeys.drift = false;
    syncCombinedKeys();
  }

  // Grounded, calibrated 1 / 2 / 3 / 4 Blue Nitro Tier Table (speed bonus in world units/sec; * 864 = KMH):
  //   Tier 1 (1 blue bottle): 1.50s, +18 KMH (+0.02083 WU/s), 1.24x accel
  //   Tier 2 (2 blue bottles): 2.40s, +28 KMH (+0.03241 WU/s), 1.34x accel
  //   Tier 3 (3 blue bottles): 3.30s, +38 KMH (+0.04398 WU/s), 1.44x accel
  //   Tier 4 (4 blue bottles - MAX): 4.20s, +48 KMH (+0.05556 WU/s), 1.56x accel
  const NITRO_TIER_CONFIG = [
    { dur: 0.0, speedAdd: 0.0, accelMult: 1.0, kick: 0.0 },
    { dur: 1.50, speedAdd: 18.0 / 864.0, accelMult: 1.24, kick: 0.0085 },
    { dur: 2.40, speedAdd: 28.0 / 864.0, accelMult: 1.34, kick: 0.0125 },
    { dur: 3.30, speedAdd: 38.0 / 864.0, accelMult: 1.44, kick: 0.0165 },
    { dur: 4.20, speedAdd: 48.0 / 864.0, accelMult: 1.56, kick: 0.0215 },
  ];

  function triggerNitroBoost() {
    if (state.countdownLocked || state.raceFinished || state.fuelStallActive) return false;
    if ((state.boostActive || 0.0) > 0.05) return false;
    const charge = state.boostCharge ?? 0.0;
    if (charge < 0.35) return false;

    const tier = charge >= 0.90 ? 4 : charge >= 0.65 ? 3 : 2;
    const cfg = NITRO_TIER_CONFIG[tier];
    const durMult = state.nitroDurationMultiplier || 1.0;
    const powerMult = state.nitroPowerMultiplier || 1.0;
    const boostDur = (tier === 4 ? 1.85 : tier === 3 ? 1.45 : 1.10) * durMult;

    state.activeNitroTier = tier;
    state.boostActive = boostDur;
    state.shockwaveTimer = tier === 4 ? boostDur : 0.0;
    state.boostCharge = Math.max(0.0, charge - (tier === 4 ? 1.0 : charge));
    state.speed = Math.max(state.speed || 0.0, 0.055) + cfg.kick * powerMult;
    state.cameraShake = Math.max(state.cameraShake || 0.0, 0.065);
    return true;
  }

  function setVehicleStats({
    topSpeedMultiplier = 1.0,
    accelMultiplier = 1.0,
    handlingMultiplier = 1.0,
    driftAngleMultiplier = 1.0,
    nitroPowerMultiplier = 1.0,
    nitroDurationMultiplier = 1.0,
    isMaxUpgraded = false,
  } = {}) {
    state.topSpeedMultiplier = topSpeedMultiplier;
    state.accelMultiplier = accelMultiplier;
    state.handlingMultiplier = handlingMultiplier;
    state.driftAngleMultiplier = driftAngleMultiplier;
    state.nitroPowerMultiplier = nitroPowerMultiplier;
    state.nitroDurationMultiplier = nitroDurationMultiplier;
    state.isMaxUpgraded = Boolean(isMaxUpgraded);

    // Single centralized parameter mapping so EVERY car & upgrade feels distinct on SHUTO 120Hz physics
    const spdM = shutoClamp(topSpeedMultiplier || 1.0, 0.85, 1.45);
    const accM = shutoClamp(accelMultiplier || 1.0, 0.85, 1.45);
    const hndM = shutoClamp(handlingMultiplier || 1.0, 0.85, 1.40);
    const drfM = shutoClamp(driftAngleMultiplier || 1.0, 0.85, 1.35);
    SHUTO_SPEC.mass = Math.round(shutoClamp(1520 - (spdM - 0.96) * 320, 1280, 1580));
    SHUTO_SPEC.torque = Math.round(620 * accM * (isMaxUpgraded ? 1.08 : 1.0));
    SHUTO_SPEC.grip = Number((1.34 * hndM / (0.94 + (drfM - 1.0) * 0.25)).toFixed(3));
    SHUTO_SPEC.traction = Number(shutoClamp(0.69 * (0.9 + accM * 0.12), 0.62, 0.88).toFixed(3));
    SHUTO_SPEC.steer = Number(shutoClamp(0.56 + (hndM - 1.0) * 0.08 + (drfM - 1.0) * 0.05, 0.50, 0.68).toFixed(3));
    SHUTO_SPEC.damping = Number(shutoClamp(0.95 + (hndM - 1.0) * 0.32, 0.88, 1.18).toFixed(3));
    SHUTO_SPEC.shift = Math.round(shutoClamp(7750 + (spdM - 0.98) * 1400, 7400, 8800));
    SHUTO_SPEC.red = SHUTO_SPEC.shift + 320;
    SHUTO_SPEC.cda = Number(shutoClamp(0.70 - (spdM - 0.98) * 0.24, 0.54, 0.74).toFixed(3));

    const manualMaxSpeed = Number((0.172 * state.topSpeedMultiplier).toFixed(5));
    const topSpeedKmh = Number((manualMaxSpeed * 864.0).toFixed(1));
    const manualAccel = Number((0.045 * state.accelMultiplier).toFixed(5));
    const gripMultiplier = Number(state.handlingMultiplier.toFixed(4));
    const baseDriftAngle = Number((0.36 * state.driftAngleMultiplier).toFixed(4));
    const baseDriftAngleDeg = Number(((baseDriftAngle * 180) / Math.PI).toFixed(2));
    const maxDriftAngle = Number((0.465 * state.driftAngleMultiplier).toFixed(4));
    const maxDriftAngleDeg = Number(((maxDriftAngle * 180) / Math.PI).toFixed(2));
    const nitroMaxSpeed = Number(
      (manualMaxSpeed + (48.0 / 864.0) * state.nitroPowerMultiplier).toFixed(5)
    );
    const nitroBoostAccel = Number((manualAccel * 1.56 * state.nitroPowerMultiplier).toFixed(5));
    const nitroDurationSec = Number((4.2 * state.nitroDurationMultiplier).toFixed(3));

    console.log('[KartPhysicsController] setVehicleStats', {
      topSpeedMultiplier: state.topSpeedMultiplier,
      manualAccel,
      gripMultiplier,
      baseDriftAngle,
      baseDriftAngleDeg,
      maxDriftAngle,
      maxDriftAngleDeg,
      isMaxUpgraded: state.isMaxUpgraded,
      multipliers: {
        topSpeedMultiplier: state.topSpeedMultiplier,
        accelMultiplier: state.accelMultiplier,
        handlingMultiplier: state.handlingMultiplier,
        driftAngleMultiplier: state.driftAngleMultiplier,
        nitroPowerMultiplier: state.nitroPowerMultiplier,
        nitroDurationMultiplier: state.nitroDurationMultiplier,
      },
      physicsValues: {
        manualMaxSpeed,
        topSpeedKmh,
        manualAccel,
        gripMultiplier,
        baseDriftAngle,
        baseDriftAngleDeg,
        maxDriftAngle,
        maxDriftAngleDeg,
        nitroMaxSpeed,
        nitroBoostAccel,
        nitroDurationSec,
      },
    });
  }

  // Pure Grip & Brake-to-Drift Racing (W/A/S/D or Arrow Keys, Shift/C for Drift, Space/N for Nitro/Shockwave)
  if (typeof window !== 'undefined' && window.addEventListener) {
    if (window.__chaseMasterKartKbCleanup) {
      try {
        window.__chaseMasterKartKbCleanup();
      } catch {
        // ignore
      }
    }

    const onKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !e.target.readOnly) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') {
        kbKeys.forward = true;
        if (state.autopilot) setAutopilot(false);
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        kbKeys.backward = true;
        if (state.autopilot) setAutopilot(false);
      } else if (code === 'KeyA' || code === 'ArrowLeft') {
        kbKeys.left = true;
        if (state.autopilot) setAutopilot(false);
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        kbKeys.right = true;
        if (state.autopilot) setAutopilot(false);
      } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyC' || code === 'KeyE' || code === 'Space') {
        if (code === 'Space') e.preventDefault();
        kbKeys.drift = true;
        if (state.autopilot) setAutopilot(false);
      } else if (code === 'KeyN') {
        triggerNitroBoost();
      } else if (code === 'KeyP') {
        setAutopilot(!state.autopilot);
      } else if (code === 'KeyR') {
        resetToStart();
      }
      syncCombinedKeys();
    };

    const onKeyUp = (e) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') kbKeys.forward = false;
      else if (code === 'KeyS' || code === 'ArrowDown') kbKeys.backward = false;
      else if (code === 'KeyA' || code === 'ArrowLeft') {
        kbKeys.left = false;
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        kbKeys.right = false;
      } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyC' || code === 'KeyE' || code === 'Space') kbKeys.drift = false;
      syncCombinedKeys();
    };

    const onBlur = () => {
      kbKeys.forward = false;
      kbKeys.backward = false;
      kbKeys.left = false;
      kbKeys.right = false;
      kbKeys.drift = false;
      clearTouchKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    window.__chaseMasterKartKbCleanup = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }

  // -------------------------------------------------------------------------
  // 60FPS PHYSICS STEP
  // -------------------------------------------------------------------------
  function stepPhysics(dt) {
    const clampedDt = Math.min(dt, 0.05);
    const frame = sampleTrackAtArcLength(state.s);
    state.activeKeysStr = computeActiveKeysStr();
    state.signedCurvature = frame.signedCurvature;

    // Hybrid Highway Speed Curve (unified 1:1 with HUD: speed * 864 = KMH):
    // - Auto-cruise when no pedal is pressed: ~65 KM/H
    // - Holding Gas pedal: accelerates smoothly up to 160–185 KM/H (scaling with Garage Engine upgrades)
    // - Holding Brake pedal: slows the car down below cruise speed
    const cruiseSpeed65 = 65.0 / 864.0;
    const manualMaxSpeed = (162.0 / 864.0) * state.topSpeedMultiplier;
    const boostMaxSpeed =
      manualMaxSpeed + (36.0 / 864.0) * (state.nitroPowerMultiplier || 1.0);
    const autopilotCruiseSpeed = (145.0 / 864.0) * state.topSpeedMultiplier;
    const manualAccel = 0.045 * (state.accelMultiplier || 1.0);

    if (state.railHitCooldown > 0) {
      state.railHitCooldown = Math.max(0.0, state.railHitCooldown - clampedDt);
    }
    if ((state.railScrapeGraceTimer || 0) > 0) {
      state.railScrapeGraceTimer = Math.max(0.0, state.railScrapeGraceTimer - clampedDt);
      if (state.railScrapeGraceTimer <= 0) {
        state.railScrapeEntrySpeed = 0.0;
      }
    }

    if (state.countdownLocked) {
      state.wasCountdownLocked = true;
      state.launchWindowTimer = 0.0;
    } else if (state.wasCountdownLocked) {
      state.wasCountdownLocked = false;
      state.launchWindowTimer = 0.0;
    }

    const isAiCruise = state.autopilot;
    let throttle = 0.0;
    let turnRight = 0.0;

    if (isAiCruise) {
      // Smooth Cinematic AI Coaster Cruise (~75 km/h on straights, pulled back smoothly around Cat & Lamp curves)
      throttle = 1.0;
      const idealApexOffset = THREE.MathUtils.clamp(
        -frame.signedCurvature * 0.0005,
        -0.0014,
        0.0014
      );
      const latError = idealApexOffset - state.lateralOffset;
      turnRight = THREE.MathUtils.clamp(latError * 36.0, -0.35, 0.35);
      state.steerSmooth = turnRight;

      const targetAutoYaw = THREE.MathUtils.clamp(-turnRight * 0.14, -0.14, 0.14);
      const yawAlpha = 1.0 - Math.exp(-10.5 * clampedDt);
      state.headingYaw = THREE.MathUtils.lerp(state.headingYaw, targetAutoYaw, yawAlpha);

      // Auto-drift with sparks inside the Cat 360° Helix (Sector 2), Lamp Corkscrew (Sector 4), and Mouse C-turn (Sector 5)
      const driftAlpha = 1.0 - Math.exp(-8.0 * clampedDt);
      if (Math.abs(frame.signedCurvature) > 0.52 && state.speed > 0.10) {
        state.isDrifting = true;
        state.driftDir = Math.sign(frame.signedCurvature) || 1;
        state.driftAngle = THREE.MathUtils.lerp(
          state.driftAngle,
          -state.driftDir * 0.20,
          driftAlpha
        );
        state.boostCharge = 0.0;
      } else {
        state.isDrifting = false;
        state.driftDir = 0;
        state.driftAngle = THREE.MathUtils.lerp(state.driftAngle, 0.0, driftAlpha);
      }
      state.boostActive = 0.0;
    } else if (state.raceFinished) {
      // Cinematic Victory Finish Cruise: lock out manual input & coast heroically across the finish line
      throttle = 0.0;
      turnRight = 0.0;
      state.boostActive = 0.0;
      state.isDrifting = false;
      state.driftDir = 0;
      state.speed = Math.max(0.0, state.speed * Math.exp(-0.85 * clampedDt));
      const stopAlpha = 1.0 - Math.exp(-8.0 * clampedDt);
      state.headingYaw = THREE.MathUtils.lerp(state.headingYaw, 0.0, stopAlpha);
      state.driftAngle = THREE.MathUtils.lerp(state.driftAngle, 0.0, stopAlpha);
    } else if (state.spinoutTimer > 0) {
      // Weapon / Hazard Spinout: lock out throttle and spin the car violently 360°
      state.spinoutTimer = Math.max(0.0, state.spinoutTimer - clampedDt);
      throttle = 0.0;
      turnRight = 0.0;
      state.boostActive = 0.0;
      state.isDrifting = true;
      state.driftDir = state.spinoutDir || 1;
      state.speed = Math.max(0.015, state.speed * Math.exp(-3.4 * clampedDt));
    } else {
      // Hybrid Player Control:
      // - Holding Gas pedal (`keys.forward`) -> throttle = +1.0
      // - Releasing Gas pedal -> throttle = 0.0 (smooth cruise)
      // - Holding BRK pedal (`keys.backward`) -> brakes cleanly
      // - Holding DRIFT (`keys.drift`) -> SHUTO rear-slip handbrake drift (NEVER slams reverse/brake lockout!)
      if (keys.forward && !keys.backward && !state.countdownLocked) {
        throttle = 1.0;
      }
      const digitalTurn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      turnRight =
        digitalTurn !== 0
          ? digitalTurn
          : analogSteer !== null
            ? THREE.MathUtils.clamp(analogSteer, -1.0, 1.0)
            : 0;
      if (Math.abs(turnRight) > 0.04) {
        state.recentSteerTimer = 0.32;
        state.lastSteerSign = Math.sign(turnRight);
      } else if ((state.recentSteerTimer || 0) > 0) {
        state.recentSteerTimer = Math.max(0.0, state.recentSteerTimer - clampedDt);
      }

      if (keys.backward) {
        throttle = -1.0;
      } else if ((state.boostActive || 0.0) > 0.0 && !state.countdownLocked) {
        // Nitro ignition always thrusts forward smoothly so the car never slows down mid-flame
        throttle = 1.0;
      }
    }

    const manualBrakeToDrift = Boolean(
      !isAiCruise &&
        !state.countdownLocked &&
        !state.raceFinished &&
        Math.abs(state.speed) > 0.032 &&
        keys.drift &&
        !keys.backward &&
        Math.abs(turnRight) > 0.08
    );
    state.isBraking = Boolean(
      !isAiCruise &&
        keys.backward &&
        !state.countdownLocked &&
        state.speed > 0.008
    );
    if (state.isBraking) {
      throttle = -0.85;
    }
    state.isAccelerating = Boolean(
      !isAiCruise &&
        !state.countdownLocked &&
        !state.raceFinished &&
        !state.isBraking &&
        throttle > 0.1 &&
        keys.forward
    );

    if (state.carImpactTimer > 0) {
      state.carImpactTimer = Math.max(0.0, state.carImpactTimer - clampedDt);
    }
    if (state.shockwaveTimer > 0) {
      state.shockwaveTimer = Math.max(0.0, state.shockwaveTimer - clampedDt);
    }
    if (state.slipstreamTimer > 0) {
      state.slipstreamTimer = Math.max(0.0, state.slipstreamTimer - clampedDt);
    }
    if ((state.nearMissFlashTimer || 0) > 0) {
      state.nearMissFlashTimer = Math.max(0.0, state.nearMissFlashTimer - clampedDt);
    }
    if ((state.lastNitroPickupTimer || 0) > 0) {
      state.lastNitroPickupTimer = Math.max(0.0, state.lastNitroPickupTimer - clampedDt);
    }
    if (state.cornerExitSurgeTimer > 0) {
      state.cornerExitSurgeTimer = Math.max(0.0, state.cornerExitSurgeTimer - clampedDt);
    }
    if ((state.driftExitBoostTimer || 0) > 0) {
      state.driftExitBoostTimer = Math.max(0.0, state.driftExitBoostTimer - clampedDt);
    }
    if (state.actionBannerTimer > 0) {
      state.actionBannerTimer = Math.max(0.0, state.actionBannerTimer - clampedDt);
      if (state.actionBannerTimer <= 0) {
        state.actionBanner = null;
      }
    }
    if ((state.stuntCalloutTimer || 0.0) > 0) {
      state.stuntCalloutTimer = Math.max(0.0, state.stuntCalloutTimer - clampedDt);
      if (state.stuntCalloutTimer <= 0) {
        state.stuntCalloutText = null;
        state.stuntCalloutType = null;
      }
    }

    if (state.boostActive > 0) {
      state.boostActive = Math.max(0.0, state.boostActive - clampedDt);
      if (state.boostActive <= 0.0) {
        state.activeNitroTier = 0;
        state.shockwaveTimer = 0.0;
      }
    } else {
      state.activeNitroTier = 0;
      // Steady driving-based Nitro recharge (strictly NOT tied to drifting!)
      if (!state.countdownLocked && !state.raceFinished && !state.fuelStallActive && state.speed > 0.025) {
        state.boostCharge = Math.min(1.0, (state.boostCharge ?? 0.0) + clampedDt / 9.5);
      }
    }

    // Longitudinal speed update
    const sWrapped = ((state.s % totalLength) + totalLength) % totalLength;
    const curvatureNorm = THREE.MathUtils.clamp(Math.abs(frame.signedCurvature) / 1.25, 0.0, 1.0);
    const inCatEnvelope =
      THREE.MathUtils.smoothstep(sWrapped, 0.40, 0.56) *
      (1.0 - THREE.MathUtils.smoothstep(sWrapped, 1.20, 1.38));
    const inLampEnvelope =
      THREE.MathUtils.smoothstep(sWrapped, 1.46, 1.64) *
      (1.0 - THREE.MathUtils.smoothstep(sWrapped, 2.34, 2.52));
    // AI cruise speed envelopes for Cat Helix & Lamp Corkscrew
    const catProgress = THREE.MathUtils.clamp((sWrapped - 0.46) / 0.86, 0.0, 1.0);
    const catDynamicSlowdown =
      inCatEnvelope *
      (0.34 * Math.exp(-Math.pow((catProgress - 0.24) / 0.26, 2.0)) +
        0.14 * (1.0 - catProgress) +
        0.045 * Math.sin(catProgress * Math.PI * 3.0));
    const lampProgress = THREE.MathUtils.clamp((sWrapped - 1.50) / 0.98, 0.0, 1.0);
    const lampDynamicSlowdown =
      inLampEnvelope *
      (0.36 * Math.exp(-Math.pow((lampProgress - 0.38) / 0.28, 2.0)) +
        0.12 * (1.0 - lampProgress) +
        0.05 * Math.cos(lampProgress * Math.PI * 2.5));

    const throttleCadenceWave =
      0.032 * Math.sin(sWrapped * 11.2) + 0.021 * Math.cos(sWrapped * 18.7);
    const slopeSpeedDelta = THREE.MathUtils.clamp(
      frame.slope > 0 ? -frame.slope * 0.48 : -frame.slope * 0.56,
      -0.14,
      0.14
    );

    let usedShutoManual = false;
    if (isAiCruise) {
      const baseSlowdown = Math.max(
        catDynamicSlowdown,
        lampDynamicSlowdown,
        curvatureNorm * 0.24
      );
      const cornerSpeedFactor = THREE.MathUtils.clamp(
        1.0 - baseSlowdown + slopeSpeedDelta + throttleCadenceWave,
        0.56,
        1.12
      );

      const baseAutoSpeed = autopilotCruiseSpeed * cornerSpeedFactor;
      const targetAutoSpeed =
        state.boostActive > 0 && (frame.sector === 6 || state.victoryCruise)
          ? boostMaxSpeed * 0.88
          : baseAutoSpeed;
      const gravitySlopeAccel = -frame.slope * 0.16;
      const speedErr = targetAutoSpeed - state.speed;
      const autoAccel = THREE.MathUtils.clamp(speedErr * 4.2, -0.95, 0.48);
      state.speed += (autoAccel + gravitySlopeAccel) * clampedDt;
      state.speed = THREE.MathUtils.clamp(state.speed, 0.0, boostMaxSpeed);
    } else if (
      !state.countdownLocked &&
      !state.raceFinished &&
      (state.spinoutTimer || 0.0) <= 0.0 &&
      !state.fuelStallActive &&
      !state.isAirborne &&
      !state.onRampSurface &&
      (state.wallWreckRealTimer || 0.0) <= 0.0
    ) {
      usedShutoManual = true;
      const isNitroBoosting = (state.boostActive || 0.0) > 0.0 && !keys.backward;
      if (keys.backward) {
        state.boostActive = 0.0;
        state.shockwaveTimer = 0.0;
        state.activeNitroTier = 0;
      }
      const activeTierIdx = isNitroBoosting
        ? Math.min(4, Math.max(1, state.activeNitroTier || (state.shockwaveTimer > 0 ? 4 : 1)))
        : 0;
      const activeTierCfg = NITRO_TIER_CONFIG[activeTierIdx];
      const nitroAccelMult = isNitroBoosting
        ? activeTierCfg.accelMult * (state.nitroPowerMultiplier || 1.0)
        : 1.0;

      // Sync SHUTO SI velocity cleanly if external impact / wall slide / teleport altered speed
      const curFwdMps = Math.max(0.0, (state.speed || 0.0) * 240.0);
      const curLatMps = (state.lateralVel || 0.0) * 240.0;
      if (
        Math.abs(-shuto.vz - curFwdMps) > 4.5 ||
        Math.abs(shuto.vx - curLatMps) > 4.5
      ) {
        shuto.vz = -curFwdMps;
        shuto.vx = curLatMps;
        shuto.yaw = -(state.headingYaw || 0.0);
      }

      const shutoGas = keys.backward ? 0.0 : (keys.forward || isNitroBoosting ? 1.0 : 0.0);
      const shutoBrake = keys.backward ? 1.0 : 0.0;
      const shutoHand = keys.drift && !keys.backward ? 1.0 : 0.0;
      const wetLevel = state.isWetRoad ? 1.0 : 0.0;

      shuto.dtBank = Math.min(0.08, shuto.dtBank + clampedDt);
      while (shuto.dtBank >= SHUTO_FIXED) {
        stepShutoSub(
          SHUTO_FIXED,
          frame,
          shutoGas,
          shutoBrake,
          turnRight,
          shutoHand,
          wetLevel,
          isNitroBoosting,
          nitroAccelMult
        );
        shuto.dtBank -= SHUTO_FIXED;
      }

      const fwdMps = Math.max(0.0, -shuto.vz);
      const rightMps = shuto.vx;
      state.speed = fwdMps / 240.0;
      state.lateralVel = rightMps / 240.0;
      state.headingYaw = -shuto.yaw;
      state.velocityHeading = -Math.atan2(rightMps, Math.max(2.0, fwdMps));
      state.visualYaw = -shuto.yaw;
      state.driftAngle = -shuto.yaw - state.velocityHeading;
      state.turnRight = turnRight;
      state.steerSmooth = shuto.steerInput;
      state.steerInput = shuto.steerInput;
      state.steerAngle = -shuto.steer;
      state.smoothThrottle = shuto.load;
      state.isAccelerating = Boolean(shutoGas > 0.1 && !keys.backward);
      state.isBraking = Boolean(shutoBrake > 0.1 && fwdMps > 1.2);

      // Pure SHUTO drift state (ZERO auto-turn, ZERO drift-exit boost, ZERO auto-nitro!)
      const wasDrifting = Boolean(state.isDrifting);
      const nowDrifting = shuto.drift > 0.08 && fwdMps > 4.0;
      state.isDrifting = nowDrifting;
      state.justStartedDrift = nowDrifting && !wasDrifting;
      state.driftDir = nowDrifting ? Math.sign(shuto.yawRate || shuto.steerInput || 0) : 0;
      state.driftChargeTimer = 0.0;
      state.driftBoostTier = 0;
      if (nowDrifting) {
        state.driftDuration = (state.driftDuration || 0.0) + clampedDt;
        state.driftChainTimer = 2.6;
        state.raceDriftMeters = (state.raceDriftMeters || 0.0) + fwdMps * clampedDt;
        state.raceLongestDriftSec = Math.max(state.raceLongestDriftSec || 0.0, state.driftDuration);
        const ptsDelta = shuto.drift * fwdMps * clampedDt * 8.0;
        state.currentDriftPoints = (state.currentDriftPoints || 0) + ptsDelta;
        state.driftScore = Math.round((state.driftScore || 0) + ptsDelta);
      } else {
        state.driftDuration = 0.0;
        state.currentDriftPoints = 0;
        if ((state.driftChainTimer || 0.0) > 0.0) {
          state.driftChainTimer = Math.max(0.0, state.driftChainTimer - clampedDt);
        }
      }

      // Verbatim SHUTO heavy grounded suspension (heave, nose-dive/squat pitch, body roll)
      state.suspHeave = shuto.heave * 0.004167 * 1.6;
      state.suspPitch = -shuto.pitch;
      state.suspRoll = shuto.roll;
      state.shutoGear = shuto.gear;
      state.shutoRpm = shuto.rpm;
      state.shutoSlip = shuto.slip;
      state.shutoDrift = shuto.drift;
      state.shutoAngle = shuto.angle;

      const curKmh = Math.round(fwdMps * 3.6);
      if (curKmh > (state.raceTopSpeedKmh || 0)) {
        state.raceTopSpeedKmh = curKmh;
      }
    } else {
      // Fallback for countdown / finish / spinout / fuel-stall / airborne / ramp / wreck states
      if (state.isBraking || throttle < 0) {
        state.boostActive = 0.0;
        state.shockwaveTimer = 0.0;
        state.activeNitroTier = 0;
      }

      const isNitroBoosting = state.boostActive > 0.0 && throttle >= 0 && !state.isBraking;
      const activeTierIdx = isNitroBoosting
        ? Math.min(4, Math.max(1, state.activeNitroTier || (state.shockwaveTimer > 0 ? 4 : 1)))
        : 0;
      const activeTierCfg = NITRO_TIER_CONFIG[activeTierIdx];
      const nitroPowerMult = state.nitroPowerMultiplier || 1.0;

      const effectiveSlopeTopDelta =
        frame.slope > 0
          ? isNitroBoosting
            ? -Math.min(0.020, frame.slope * 0.16)
            : -Math.min(0.050, frame.slope * 0.36)
          : Math.min(0.050, -frame.slope * 0.36);
      const dynamicManualTopFactor = THREE.MathUtils.clamp(
        1.0 + effectiveSlopeTopDelta,
        0.94,
        1.05
      );
      const exitSurgeBonus = (state.cornerExitSurgeTimer || 0) > 0 ? 1.06 : 1.0;

      const rawCruiseOrNitroMax = isNitroBoosting
        ? manualMaxSpeed + activeTierCfg.speedAdd * nitroPowerMult
        : manualMaxSpeed * exitSurgeBonus;

      // Planted Highway-Grip Cornering Speed (~95% grip retention)
      const driftTargetSpeed = state.isDrifting
        ? isNitroBoosting
          ? Math.min(rawCruiseOrNitroMax * 0.96, manualMaxSpeed * 1.05)
          : manualMaxSpeed * 0.95
        : rawCruiseOrNitroMax;

      const baseDriftFloor = state.isDrifting
        ? Math.min(manualMaxSpeed * 0.92, Math.max((state.driftEntrySpeed || manualMaxSpeed) * 0.90, manualMaxSpeed * 0.84))
        : 0.0;
      const currentManualMaxSpeed = Math.max(
        baseDriftFloor,
        driftTargetSpeed * dynamicManualTopFactor
      );

      // Smoothly ramp engine throttle response so pressing/releasing Gas feels heavy, progressive, and silk-smooth
      const targetSmoothThrottle = throttle > 0 && !state.isBraking ? throttle : 0.0;
      const throttleRampRate = targetSmoothThrottle > state.smoothThrottle ? 4.8 : 6.2;
      state.smoothThrottle = THREE.MathUtils.lerp(
        state.smoothThrottle || 0.0,
        targetSmoothThrottle,
        1.0 - Math.exp(-throttleRampRate * clampedDt)
      );

      if (state.fuelStallActive) {
        // Highway Rush Out-of-Fuel 1.0s engine sputter/stall coast-down to a halt
        state.boostActive = 0.0;
        state.smoothThrottle = 0.0;
        state.speed = Math.max(0.0, state.speed * Math.exp(-3.4 * clampedDt));
      } else if (throttle < 0 || state.isBraking) {
        // Holding Brake Pedal: smoothly decelerates the car below cruise speed down toward 0 KM/H
        const gravitySlopeAccel = -frame.slope * 0.18;
        const brakeInput = Math.min(-0.78, throttle);
        if (state.speed > 0.005) {
          const brakePower = state.speed > manualMaxSpeed * 0.65 ? 0.68 : 0.85;
          const engineAccel = 0.42 * brakePower * brakeInput;
          state.speed = Math.max(0.0, state.speed + (engineAccel + gravitySlopeAccel) * clampedDt);
        } else {
          state.speed = 0.0;
        }
      } else if (throttle === 0 && !isNitroBoosting) {
        // Hybrid Auto-Cruise at ~65 KM/H when no pedal is pressed:
        // - If below ~65 KM/H, smoothly roll up to ~65 KM/H (~2.5s progressive launch)
        // - If above ~65 KM/H (after releasing Gas pedal), naturally coast down toward ~65 KM/H
        if (!state.countdownLocked && !state.raceFinished) {
          const targetCruise = cruiseSpeed65 * dynamicManualTopFactor;
          if (state.speed < targetCruise) {
            const cruiseGap = targetCruise - state.speed;
            const cruiseAccel = Math.min(manualAccel * 0.72, 0.014 + cruiseGap * 0.58);
            state.speed = Math.min(targetCruise, state.speed + cruiseAccel * clampedDt);
          } else {
            const coastDecel = (0.016 + (state.speed - targetCruise) * 0.34) * clampedDt;
            state.speed = Math.max(targetCruise, state.speed - coastDecel);
          }
        }
      } else {
        const gravitySlopeAccel =
          frame.slope > 0
            ? -frame.slope * (isNitroBoosting ? 0.07 : 0.12)
            : -frame.slope * 0.12;
        const effThrottle = isNitroBoosting
          ? 1.0
          : Math.max(0.18, state.smoothThrottle);

        // Continuous Progressive 5-Gear Torque & Aerodynamic Drag Curve:
        // Smooth, weighty climb from 65 -> 105 -> 135 -> 160-185 KM/H over ~6.5s with zero sudden snap!
        const speedRatio = THREE.MathUtils.clamp(
          Math.max(0.0, state.speed) / Math.max(0.05, currentManualMaxSpeed),
          0.0,
          1.0
        );
        const torqueCurve = 1.06 * Math.pow(Math.max(0.0, 1.0 - speedRatio * 0.78), 1.14);
        const softTopEndBlend =
          speedRatio > 0.88
            ? THREE.MathUtils.clamp((1.0 - speedRatio) / 0.12, 0.16, 1.0)
            : 1.0;
        const cornerExitTorqueMult = (state.cornerExitSurgeTimer || 0) > 0 ? 1.12 : 1.0;

        let baseEngine =
          (isNitroBoosting
            ? manualAccel *
              activeTierCfg.accelMult *
              (state.isDrifting ? 0.94 : 1.0) *
              nitroPowerMult
            : manualAccel * torqueCurve * softTopEndBlend * cornerExitTorqueMult) *
          effThrottle;

        if (frame.slope > 0 && !state.isAirborne) {
          baseEngine = Math.max(baseEngine, Math.abs(gravitySlopeAccel) + 0.016);
        }

        if (state.speed > currentManualMaxSpeed) {
          const excessRatio = THREE.MathUtils.clamp(
            (state.speed - currentManualMaxSpeed) / Math.max(0.02, manualMaxSpeed * 0.30),
            0.0,
            1.0
          );
          const postBoostBleedRate = state.isAirborne ? 0.16 : 0.55 + 0.25 * excessRatio;
          const bleedRate = state.isDrifting ? 1.85 : postBoostBleedRate;
          state.speed = THREE.MathUtils.lerp(
            state.speed,
            currentManualMaxSpeed,
            1.0 - Math.exp(-bleedRate * clampedDt)
          );
        } else {
          const engineAccel = state.speed < -0.008 ? 0.45 * effThrottle : baseEngine;
          state.speed = Math.min(
            currentManualMaxSpeed,
            state.speed + (engineAccel + gravitySlopeAccel) * clampedDt
          );
        }
        if (state.isDrifting && effThrottle > 0.2 && state.speed < baseDriftFloor) {
          state.speed = THREE.MathUtils.lerp(
            state.speed,
            baseDriftFloor,
            1.0 - Math.exp(-3.2 * clampedDt)
          );
        }
      }
    }

    if (state.countdownLocked) {
      state.speed = 0.0;
    }

    const apexFactor = isAiCruise
      ? 1.0
      : THREE.MathUtils.clamp(
          1.0 - frame.signedCurvature * state.lateralOffset * 8.5,
          0.92,
          1.10
        );

    // 1. Decoupled Movement Vector (velocityHeading) vs Visual Drift Body Rotation (visualYaw)
    // (Skipped during verbatim SHUTO manual driving so SHUTO slip/yaw/drift stay 100% untouched!)
    if (!usedShutoManual) {
    if (state.spinoutTimer > 0) {
      const spinRate = 14.5 * (state.spinoutDir || 1);
      state.headingYaw += spinRate * clampedDt;
      state.velocityHeading = state.headingYaw;
      state.visualYaw = state.velocityHeading + (state.driftAngle || 0.0);
      state.lastRoadTurnDeg = 0.0;
      state.lastSteerTurnDeg = (spinRate * clampedDt * 180) / Math.PI;
    } else if (!isAiCruise) {
      if (state.headingYaw > Math.PI || state.headingYaw < -Math.PI) {
        state.headingYaw = THREE.MathUtils.euclideanModulo(state.headingYaw + Math.PI, Math.PI * 2) - Math.PI;
      }
      const prevYaw = state.headingYaw;
      const speedRatio = THREE.MathUtils.clamp(Math.abs(state.speed) / manualMaxSpeed, 0.0, 1.35);
      const isOnStraightaway = Math.abs(frame.signedCurvature) < 0.16;

      const highSpeedFactor = THREE.MathUtils.smoothstep(speedRatio, 0.40, 1.05);
      const sensResponseScale = THREE.MathUtils.lerp(0.75, 1.35, (steeringSensitivity - 0.5));
      // Progressive Touch Left/Right Buttons: gentle micro-adjustments on quick taps, full authority as hold progresses
      let progressiveSteerTarget = turnRight;
      if (analogSteer === null && Math.abs(turnRight) > 0.02) {
        const prevDir = state.touchSteerRampDir || 0;
        const currDir = Math.sign(turnRight);
        if (currDir === prevDir) {
          state.touchSteerRampTime = Math.min(0.36, (state.touchSteerRampTime || 0.0) + clampedDt);
        } else {
          state.touchSteerRampDir = currDir;
          state.touchSteerRampTime = clampedDt;
        }
        const holdRamp = THREE.MathUtils.smoothstep(state.touchSteerRampTime, 0.0, 0.22);
        progressiveSteerTarget = turnRight * THREE.MathUtils.lerp(0.42, 1.0, holdRamp);
      } else {
        state.touchSteerRampTime = 0.0;
        state.touchSteerRampDir = 0;
      }

      // Crisp, planted Highway-Grip steering rack
      const steerInputRate =
        analogSteer !== null
          ? 24.0
          : Math.abs(turnRight) > 0.02
            ? THREE.MathUtils.lerp(14.0, isOnStraightaway ? 10.5 : 12.0, highSpeedFactor) * sensResponseScale
            : 18.0;

      state.steerSmooth = THREE.MathUtils.lerp(
        state.steerSmooth,
        progressiveSteerTarget,
        1.0 - Math.exp(-steerInputRate * clampedDt)
      );
      if (Math.abs(turnRight) < 0.01 && Math.abs(state.steerSmooth) < 0.005) {
        state.steerSmooth = 0.0;
      }

      const steerSpeedFactor = THREE.MathUtils.clamp(Math.abs(state.speed) / 0.042, 0.32, 1.0);
      const sensitivityFactor = analogSteer !== null ? 1.0 : steeringSensitivity;
      const handlingBoost = (state.handlingMultiplier || 1.0) * sensitivityFactor;

      const dsForward = state.speed * Math.cos(prevYaw) * clampedDt;
      const roadTurnRad = (frame.geomCurvature || 0.0) * dsForward;

      const maxYawLimit = state.isDrifting ? 0.62 : isOnStraightaway ? 0.28 : 0.44;
      const nitroGripAssist = state.boostActive > 0 ? 1.12 : 1.0;
      const baseSteerTurnRate =
        (state.isDrifting ? 3.55 : 2.65) * steerSpeedFactor * handlingBoost * nitroGripAssist;
      const isAirborneOrOnRamp = Boolean(state.isAirborne || state.onRampSurface);
      const steerTurnRad = isAirborneOrOnRamp
        ? 0.0
        : -state.steerSmooth * baseSteerTurnRate * clampedDt;

      // Grounded highway lane-change caster self-alignment:
      let casterCorrection = 0.0;
      if (
        !isAirborneOrOnRamp &&
        Math.abs(turnRight) < 0.03 &&
        !state.isDrifting &&
        Math.abs(prevYaw) < 0.44 &&
        state.speed > 0.022
      ) {
        const curveAtten = THREE.MathUtils.clamp(
          1.0 - Math.abs(frame.geomCurvature || 0.0) * 0.85,
          0.36,
          1.0
        );
        const casterRate = (8.2 + speedRatio * 4.0) * curveAtten;
        casterCorrection = -prevYaw * (1.0 - Math.exp(-casterRate * clampedDt));
      }

      // Track 8 (22° High-Speed Banked Bowl Curve): inward centripetal banking grip compensation
      let bankCentripetalAssist = 0.0;
      if (!isAirborneOrOnRamp && Math.abs(frame.bankDeg || 0.0) >= 10.0) {
        const bankRad = THREE.MathUtils.degToRad(frame.bankDeg || 0.0);
        bankCentripetalAssist = -Math.sin(bankRad) * 0.42 * dsForward / Math.max(0.01, frame.halfWidth || 0.03727);
      }

      const nextYaw = isAirborneOrOnRamp
        ? prevYaw
        : THREE.MathUtils.clamp(
            prevYaw + roadTurnRad + bankCentripetalAssist + steerTurnRad + casterCorrection,
            -maxYawLimit,
            maxYawLimit
          );

      state.headingYaw = nextYaw;
      state.velocityHeading = state.headingYaw;
      state.lastRoadTurnDeg = (roadTurnRad * 180) / Math.PI;
      state.lastSteerTurnDeg = (steerTurnRad * 180) / Math.PI;
    } else {
      state.velocityHeading = state.headingYaw;
      state.lastRoadTurnDeg = 0.0;
      state.lastSteerTurnDeg = 0.0;
    }

    state.turnRight = turnRight;
    state.steerAngle = -(isAiCruise ? turnRight : state.steerSmooth) * 0.42;
    state.steerInput = THREE.MathUtils.lerp(
      state.steerInput,
      turnRight,
      1.0 - Math.exp(-12.0 * clampedDt)
    );

    if (!isAiCruise) {
      // SHUTO-STYLE SMOOTH REAR-SLIP DRIFT MODEL (zero fake drift-exit boost, zero auto-nitro!)
      const speedFastEnough = state.speed > 0.032;
      const turnSign = Math.abs(turnRight) > 0.08 ? Math.sign(turnRight) : 0;

      if (turnSign !== 0 && speedFastEnough && !state.countdownLocked && !state.raceFinished) {
        if (turnSign === state.steerHoldDir) {
          state.steerHoldTimer = Math.min(2.0, (state.steerHoldTimer || 0.0) + clampedDt);
        } else {
          state.steerHoldDir = turnSign;
          state.steerHoldTimer = clampedDt;
        }
      } else {
        state.steerHoldTimer = 0.0;
        state.steerHoldDir = 0;
      }

      const holdingDriftButton = Boolean(keys.drift && !keys.backward);
      const continueExistingDrift =
        state.isDrifting &&
        state.speed > 0.028 &&
        (holdingDriftButton || (state.driftReleaseGrace || 0.0) > 0.0);

      const wantsDrift = Boolean(
        !state.countdownLocked &&
          !state.raceFinished &&
          !keys.backward &&
          speedFastEnough &&
          (manualBrakeToDrift || continueExistingDrift)
      );

      state.isBraking = Boolean(
        !state.countdownLocked &&
          !state.raceFinished &&
          keys.backward &&
          state.speed > 0.008
      );

      if (wantsDrift) {
        if (!state.isDrifting) {
          state.isDrifting = true;
          state.justStartedDrift = true;
          state.driftDuration = 0.0;
          state.driftEntrySpeed = Math.max(state.speed, manualMaxSpeed * 0.55);
          // Strictly use active player steering direction — NEVER auto-pick left/right!
          state.driftDir = turnSign !== 0 ? turnSign : Math.sign(state.steerSmooth) || 0;
          if (state.driftDir === 0) {
            state.isDrifting = false;
          }
          state.driftReleaseGrace = state.isDrifting ? 0.12 : 0.0;
          state.driftAngle = state.isDrifting
            ? THREE.MathUtils.lerp(state.driftAngle || 0.0, -state.driftDir * 0.12, 0.30)
            : state.driftAngle;
          if ((state.driftChainTimer || 0.0) > 0.0) {
            state.driftCombo = Math.min(5, (state.driftCombo || 1) + 1);
          } else {
            state.driftCombo = 1;
          }
          state.currentDriftPoints = 0;
        } else if (holdingDriftButton) {
          // Allow fluid left<->right drift transitions while holding DRIFT button;
          // if player releases both Left & Right arrows, bleed grace smoothly so car straightens!
          if (turnSign !== 0) {
            if (turnSign !== state.driftDir && Math.abs(state.driftAngle || 0.0) < 0.22) {
              state.driftDir = turnSign;
            }
            state.driftReleaseGrace = 0.14;
          } else {
            state.driftReleaseGrace = Math.max(0.0, (state.driftReleaseGrace || 0.0) - clampedDt * 2.8);
          }
        } else {
          state.driftReleaseGrace = Math.max(0.0, (state.driftReleaseGrace || 0.0) - clampedDt * 3.8);
        }
        state.driftDuration = (state.driftDuration || 0.0) + clampedDt;
        state.driftChainTimer = 2.6;
        if (!state.countdownLocked && !state.raceFinished) {
          state.raceDriftMeters = (state.raceDriftMeters || 0.0) + Math.abs(state.speed) * 240.0 * clampedDt;
          state.raceLongestDriftSec = Math.max(state.raceLongestDriftSec || 0.0, state.driftDuration);
        }

        // Gentle SHUTO handbrake scrub only (never kills speed or grants free nitro/boost)
        const handbrakeDrag = keys.forward ? 0.06 : 0.34;
        state.speed = Math.max(0.025, state.speed * Math.exp(-handbrakeDrag * clampedDt));

        // Pure SHUTO visual slip angle — zero fake boost tier charge
        state.driftChargeTimer = 0.0;
        state.driftBoostTier = 0;

        const pushingIntoDrift = turnSign === state.driftDir && state.driftDir !== 0;
        const counterFeather = turnSign === -state.driftDir && state.driftDir !== 0;
        const minDriftRad = 0.16; // ~9° clean rear tail-out slide
        const maxDriftRad = 0.36; // ~20.6° smooth, stylish SHUTO drift sweep
        const rampProgress = THREE.MathUtils.clamp((state.driftDuration || 0.0) / 0.42, 0.0, 1.0);
        const steerCommit = pushingIntoDrift
          ? 0.72 + 0.28 * rampProgress
          : counterFeather
            ? 0.24
            : 0.12;
        const rawTargetRad = THREE.MathUtils.lerp(minDriftRad, maxDriftRad, steerCommit);
        const driftAngleMult = state.driftAngleMultiplier || 1.0;
        const targetMagnitude = THREE.MathUtils.clamp(rawTargetRad * driftAngleMult, 0.18, 0.46);
        const targetSlipAngle = -state.driftDir * targetMagnitude;
        const slipSnapRate = Math.abs(targetSlipAngle) > Math.abs(state.driftAngle || 0.0) ? 7.8 : 9.4;
        state.driftAngle = THREE.MathUtils.lerp(
          state.driftAngle,
          targetSlipAngle,
          1.0 - Math.exp(-slipSnapRate * clampedDt)
        );

        // Live Drift Score Accrual (for Drift Challenge mode only — no boost/nitro granted)
        const speedFactor = THREE.MathUtils.clamp(state.speed / Math.max(0.08, manualMaxSpeed), 0.35, 1.45);
        const comboMult = state.driftCombo || 1;
        const ptsDelta = clampedDt * 420.0 * speedFactor * comboMult;
        state.currentDriftPoints = (state.currentDriftPoints || 0) + ptsDelta;
        state.driftScore = Math.round((state.driftScore || 0) + ptsDelta);
      } else {
        if (state.isDrifting && state.speed > 0.03) {
          const sustainedDriftSec = state.driftDuration || 0.0;
          const comboMult = state.driftCombo || 1;
          state.lateralVel = (state.lateralVel || 0.0) * 0.32;
          state.driftScore = Math.round(
            (state.driftScore || 0) + Math.round(sustainedDriftSec * 140) * comboMult
          );
        }
        // Strictly NO drift-exit speed boost / surge / nitro!
        state.isDrifting = false;
        state.driftDir = 0;
        state.driftBoostTier = 0;
        state.driftReleaseGrace = 0.0;
        state.driftChargeTimer = 0.0;
        state.driftDuration = 0.0;
        state.driftEntrySpeed = 0.0;
        state.currentDriftPoints = 0;
        if ((state.driftChainTimer || 0.0) > 0.0) {
          state.driftChainTimer = Math.max(0.0, state.driftChainTimer - clampedDt);
          if (state.driftChainTimer <= 0.0) {
            state.driftCombo = 1;
          }
        }
        // Smooth SHUTO self-aligning snap back to straight with zero wobble
        state.driftAngle = THREE.MathUtils.lerp(
          state.driftAngle,
          0.0,
          1.0 - Math.exp(-10.5 * clampedDt)
        );
        if (Math.abs(state.driftAngle) < 0.005) {
          state.driftAngle = 0.0;
        }
      }

      if (!state.countdownLocked && !state.raceFinished) {
        const curKmh = Math.round(Math.abs(state.speed) * 240.0 * 3.6);
        if (curKmh > (state.raceTopSpeedKmh || 0)) {
          state.raceTopSpeedKmh = curKmh;
        }
      }
    }
    } // end if (!usedShutoManual)
    state.visualYaw = (state.velocityHeading || 0.0) + (state.driftAngle || 0.0);

    // 2. Clean Predictable Racing Arc Path (Zero Fishtailing)
    let lateralDot = 0.0;
    const halfW = frame.halfWidth || 0.03727;
    const rawSideLimit =
      state.lateralOffset >= 0
        ? (frame.rightWidth || halfW)
        : (frame.leftWidth || halfW);
    const sideHasPhysicalRail =
      state.lateralOffset >= 0
        ? frame.hasRailRight !== false
        : frame.hasRailLeft !== false;
    // Lock supercar body width strictly inside the outer guardrails (outside the 1.5m dirt shoulder
    // on open sections, or inside concrete parapets on bridges/viaducts/tunnels/drift arena)
    const driftClearance = Math.abs(Math.sin(state.driftAngle || 0.0)) * 0.0016;
    const hasDirtShoulderNow = Boolean(frame.hasDirtShoulder);
    const dirtShoulderAllow = hasDirtShoulderNow ? 0.0046 : 0.0;
    // Keep a genuine ~1.1m drivable red-and-white apex kerb zone strictly inside the physical guardrail
    // on EVERY track section (including bridges, viaducts, and kerbed corners without dirt shoulders)
    // so riding apex kerbs delivers tactile rumble & corner grip with ZERO -40 KMH speed slash!
    const railInset = isCustomDriftGlbTrack
      ? 0.0046 + driftClearance * 0.55
      : 0.0020 + driftClearance * 0.45 - dirtShoulderAllow;
    const curbInset = isCustomDriftGlbTrack
      ? 0.0064 + driftClearance * 0.55
      : 0.0062 + driftClearance * 0.45;
    const railLimitLat = isCustomDriftGlbTrack
      ? Math.max(0.0065, rawSideLimit - railInset)
      : Math.max(Math.max(0.0040, rawSideLimit - curbInset) + 0.0032, rawSideLimit - railInset);
    const curbStartLat = isCustomDriftGlbTrack
      ? Math.max(0.0042, Math.min(railLimitLat - 0.0014, rawSideLimit - curbInset))
      : Math.max(0.0040, rawSideLimit - curbInset);

    if ((state.postLandingGraceTimer || 0) > 0) {
      state.postLandingGraceTimer = Math.max(0.0, state.postLandingGraceTimer - clampedDt);
    }

    if (usedShutoManual) {
      lateralDot = state.lateralVel || 0.0;
    } else if (isAiCruise) {
      lateralDot =
        state.speed * (-Math.sin(state.velocityHeading)) +
        turnRight * 0.024 * (0.35 + 0.65 * Math.min(1.0, Math.abs(state.speed) / 0.10));
    } else {
      const handlingBoost = state.handlingMultiplier || 1.0;
      const driftOutwardSlide = state.isDrifting
        ? Math.sin(state.driftAngle || 0.0) * Math.abs(state.speed) * 0.022
        : 0.0;
      const driftCarveControl = state.isDrifting
        ? state.steerSmooth * Math.abs(state.speed) * 0.048 * handlingBoost
        : 0.0;
      lateralDot =
        state.speed * (-Math.sin(state.velocityHeading)) +
        state.steerSmooth * state.speed * (state.isDrifting ? 0.040 : 0.045) * handlingBoost +
        driftCarveControl +
        driftOutwardSlide;
    }
    // Apply & decay any elastic bumper-to-bumper lateral knockback impulse from AI rival collisions
    if (state.knockbackLateralVel) {
      lateralDot += state.knockbackLateralVel;
      state.knockbackLateralVel *= Math.exp(-8.5 * clampedDt);
      if (Math.abs(state.knockbackLateralVel) < 0.0003) {
        state.knockbackLateralVel = 0.0;
      }
    }

    // On the ramp deck, physical side guide rails keep the car tracking straight up the ramp.
    // Once airborne, the car flies along a true straight ballistic trajectory along its launch vector
    // with zero mid-air tire steering or artificial lateral yanking!
    if (state.onRampSurface) {
      lateralDot = 0.0;
      state.lateralVel = 0.0;
    } else if (state.isAirborne || (state.hopHeight || 0) > 0.00025) {
      lateralDot = state.speed * (-Math.sin(state.velocityHeading || 0.0));
      state.lateralVel = lateralDot;
    }

    // Stabilize player steering & preserve attacker momentum surge during the dramatic Knockdown slow-mo!
    if ((state.knockdownStabilizeTimer || 0.0) > 0.0 && !isAiCruise) {
      const centerReturnLat = THREE.MathUtils.clamp(-state.lateralOffset * 1.4, -0.016, 0.016);
      lateralDot = lateralDot * 0.35 + centerReturnLat * 0.65;
      state.headingYaw = THREE.MathUtils.lerp(
        state.headingYaw,
        0.0,
        1.0 - Math.exp(-9.5 * clampedDt)
      );
      state.velocityHeading = state.headingYaw;
    }
    if ((state.takedownSurgeTimer || 0.0) > 0.0 && !isAiCruise && (state.wallWreckRealTimer || 0.0) <= 0.0) {
      if ((state.takedownSpeedFloor || 0.0) > 0.0 && state.speed < state.takedownSpeedFloor) {
        state.speed = state.takedownSpeedFloor;
      }
    }

    // When verbatim SHUTO physics ran, preserve its exact lateralVel (no extra arcade lerp!)
    if (usedShutoManual && !state.onRampSurface && !state.isAirborne && (state.hopHeight || 0) <= 0.00025) {
      state.lateralVel = lateralDot;
      shuto.vx = state.lateralVel * 240.0;
    } else {
      const lateralInertiaRate = isAiCruise
        ? 14.0
        : state.isDrifting
          ? 6.4
          : turnRight === 0
            ? 12.5
            : 9.2;
      state.lateralVel = THREE.MathUtils.lerp(
        state.lateralVel || 0.0,
        lateralDot,
        1.0 - Math.exp(-lateralInertiaRate * clampedDt)
      );
    }
    state.lateralOffset += state.lateralVel * clampedDt;

    if (state.isAirborne || (state.hopHeight || 0) > 0.00025) {
      const maxAirLat = halfW * 0.58;
      state.lateralOffset = THREE.MathUtils.clamp(state.lateralOffset, -maxAirLat, maxAirLat);
    }

    // 3. Symmetric Left & Right Guardrail Tangent Slide (max 12%–15% loss, NEVER below 72% of entry speed!)
    state.curbRumble = 0.0;
    const postSignLat = state.lateralOffset >= 0 ? 1 : -1;
    const postRawSideLimit =
      postSignLat > 0
        ? (frame.rightWidth || halfW)
        : (frame.leftWidth || halfW);
    const postSideHasRail =
      postSignLat > 0
        ? frame.hasRailRight !== false
        : frame.hasRailLeft !== false;
    const postRailLimitLat = isCustomDriftGlbTrack
      ? Math.max(0.0065, postRawSideLimit - railInset)
      : Math.max(Math.max(0.0040, postRawSideLimit - curbInset) + 0.0032, postRawSideLimit - railInset);
    const postCurbStartLat = isCustomDriftGlbTrack
      ? Math.max(0.0042, Math.min(postRailLimitLat - 0.0014, postRawSideLimit - curbInset))
      : Math.max(0.0040, postRawSideLimit - curbInset);

    const absLat = Math.abs(state.lateralOffset);
    const signLatCurrent = postSignLat;
    // Detect when outer rear tire(s) touch the 1.5m brown dirt/gravel shoulder outside the 22.0m asphalt
    const dirtStartLat = Math.max(0.0050, postRawSideLimit - 0.0030 - driftClearance * 0.5);
    const isTouchingDirtShoulder =
      hasDirtShoulderNow &&
      !state.isAirborne &&
      (state.hopHeight || 0) <= 0.0005 &&
      absLat >= dirtStartLat;
    state.onDirtShoulder = isTouchingDirtShoulder;
    state.dirtShoulderSide = isTouchingDirtShoulder ? signLatCurrent : 0;
    state.dirtShoulderIntensity = isTouchingDirtShoulder
      ? THREE.MathUtils.clamp((absLat - dirtStartLat) / 0.0042, 0.25, 1.0)
      : 0.0;
    state.angledIntoRail =
      absLat >= postRailLimitLat - 0.0008 &&
      ((signLatCurrent > 0 && state.headingYaw < -0.05) ||
        (signLatCurrent < 0 && state.headingYaw > 0.05));
    state.steeringAway =
      absLat >= postCurbStartLat &&
      ((signLatCurrent > 0 && turnRight < 0) || (signLatCurrent < 0 && turnRight > 0));

    if (absLat < postRailLimitLat - 0.0006) {
      state.railImpactActive = false;
    }

    const inLandingGrace =
      state.isAirborne ||
      (state.hopHeight || 0) > 0.00025 ||
      (state.postLandingGraceTimer || 0) > 0;

    let isSlidingAlongRail = false;

    if (absLat >= postCurbStartLat && absLat < postRailLimitLat) {
      // Stage 1 — Red-and-White Apex Kerb / Dirt Shoulder: tactile rumble + planted cornering grip, ZERO speed slash!
      const kerbDepth = THREE.MathUtils.clamp(
        (absLat - postCurbStartLat) / Math.max(0.0008, postRailLimitLat - postCurbStartLat),
        0.0,
        1.0
      );
      state.curbRumble = inLandingGrace ? 0.0 : 0.22 + kerbDepth * 0.56;
      // Subtle planted apex grip: smoothly damp excessive outward slide without cutting forward speed
      if (!inLandingGrace && !isAiCruise && (state.lateralVel || 0) * signLatCurrent > 0) {
        state.lateralVel *= Math.exp(-3.4 * clampedDt);
      }
    } else if (absLat >= postRailLimitLat) {
      const signLat = postSignLat;
      if (inLandingGrace) {
        // 0.5s post-landing wall-collision grace/soft-bounce window:
        // Never trigger crash sound, sparks, or speed drop after landing from a ramp!
        state.railImpactActive = false;
        state.curbRumble = 0.0;
        state.lateralOffset = signLat * (postCurbStartLat - 0.0004);
        state.lateralVel = -signLat * 0.004;
        state.headingYaw = THREE.MathUtils.lerp(
          state.headingYaw,
          0.0,
          1.0 - Math.exp(-16.0 * clampedDt)
        );
        state.velocityHeading = state.headingYaw;
      } else if (!postSideHasRail || frame.isOpenSkyEdge) {
        // 55% OPEN SKY DROP-OFF EDGE (No Guardrail!):
        // Do NOT clamp the car at a barrier. If steering mistakes or overspeeding carry the car
        // past the sheer 13.5m asphalt edge, plunge off the sky-deck into a blackout slow-motion WRECKED! fall!
        if (isAiCruise) {
          state.lateralOffset = signLat * (postCurbStartLat - 0.0004);
          state.lateralVel = 0.0;
        } else {
          state.curbRumble = 0.82;
          const sheerDropLimit = postRawSideLimit + 0.00045;
          const canTriggerEdgePlunge =
            !state.countdownLocked &&
            !state.raceFinished &&
            (state.wallWreckRealTimer || 0.0) <= 0.0 &&
            (state.wallRespawnHoloTimer || 0.0) <= 0.0 &&
            (state.chasmRecoveryTimer || 0.0) <= 0.0;

          if (absLat >= sheerDropLimit && canTriggerEdgePlunge) {
            const curSpeedKmh = Math.abs(state.speed) * 864.0;
            state.isSkyEdgeFall = true;
            state.wallWreckRealTimer = 0.95;
            state.wallWreckTimer = 0.95;
            state.wallRespawnHoloTimer = 0.0;
            state.wallWreckSide = signLat || 1;
            state.justTriggeredWallWreck = true;
            state.shatteredGlassTimer = 0.95;
            state.hitStopTimer = 0.045;
            state.spinoutTimer = 0.95;
            state.spinoutDir = signLat || 1;
            state.hopVel = -0.024;
            state.hopHeight = -0.0012;
            state.isAirborne = true;
            state.boostActive = 0.0;
            state.shockwaveTimer = 0.0;
            state.activeNitroTier = 0;
            state.isDrifting = false;
            state.driftAngle = 0.0;
            state.lateralVel = signLat * 0.015;
            state.knockbackLateralVel = 0.0;
            state.speed = Math.max(0.032, state.speed * 0.42);
            state.carImpactTimer = 0.65;
            state.cameraShake = 0.82;
            state.raceChasmFallCount = (state.raceChasmFallCount || 0) + 1;
            state.raceGuardrailWreckCount = (state.raceGuardrailWreckCount || 0) + 1;
            state.raceMaxWreckSpeedKmh = Math.max(
              state.raceMaxWreckSpeedKmh || 0,
              Math.round(curSpeedKmh)
            );
            setActionBanner('WRECKED!', '#f43f5e', 1.25);
          }
        }
      } else {
        // Stage 2 — Symmetric Smooth Guardrail Tangent Slide (45% Guarded Sectors ONLY):
        isSlidingAlongRail = true;
        state.curbRumble = 0.68;
        if (!state.onRampSurface) {
          state.hopHeight = 0.0;
          state.hopVel = 0.0;
          state.isAirborne = false;
        }

        if (!isAiCruise) {
          const steeringAway =
            (signLat > 0 && turnRight < -0.05) || (signLat < 0 && turnRight > 0.05);
          const outwardAngle = Math.max(0.0, signLat > 0 ? -state.headingYaw : state.headingYaw);
          const curSpeedAbs = Math.abs(state.speed);
          const curSpeedKmh = curSpeedAbs * 864.0;

          // Compute true guardrail impact angle in degrees
          const latApproachRad = Math.atan2(
            Math.max(0.0, (state.lateralVel || 0.0) * signLat),
            Math.max(0.025, curSpeedAbs)
          );
          const driftIntoRailRad =
            state.isDrifting && (state.driftAngle || 0.0) * -signLat > 0
              ? Math.abs(state.driftAngle || 0.0) * 0.35
              : 0.0;
          const outerTurnAttackRad =
            signLat * (frame.geomCurvature || 0.0) < -0.10
              ? Math.min(0.24, Math.abs(frame.geomCurvature || 0.0) * 0.16)
              : 0.0;
          const impactAngleRad =
            Math.max(outwardAngle, latApproachRad) + driftIntoRailRad + outerTurnAttackRad;
          const impactAngleDeg = THREE.MathUtils.radToDeg(impactAngleRad);

          if ((state.railScrapeGraceTimer || 0.0) <= 0.0 || (state.railScrapeEntrySpeed || 0.0) <= 0.0) {
            state.railScrapeEntrySpeed = Math.max(curSpeedAbs, 0.03);
          }
          state.railScrapeGraceTimer = 0.85;
          const minAllowedScrapeSpeed = Math.max(0.042, state.railScrapeEntrySpeed * 0.48);

          const genuineRailHit =
            postSideHasRail &&
            (outwardAngle > 0.04 || Math.abs(state.lateralVel || 0) > 0.0035 || state.isDrifting) &&
            curSpeedAbs > 0.025;

          // Strictly clamp inside guardrail boundary & zero any outward/rebound lateral velocity
          state.lateralOffset = signLat * (postRailLimitLat - 0.00008);
          if ((state.lateralVel || 0) * signLat > 0) {
            state.lateralVel = 0.0;
          }
          if ((state.knockbackLateralVel || 0) * signLat > 0) {
            state.knockbackLateralVel = 0.0;
          }

          if (!state.railImpactActive && state.railHitCooldown <= 0.0 && genuineRailHit) {
            state.railImpactActive = true;
            state.railHitCooldown = 0.38;

            _impactPos
              .copy(frame.position)
              .addScaledVector(frame.right, signLat * postRailLimitLat)
              .addScaledVector(frame.normal, 0.0018);
            _impactNormal
              .copy(frame.right)
              .multiplyScalar(-signLat)
              .addScaledVector(frame.normal, 0.35)
              .normalize();

            // Strict High-Speed Guardrail Wreck Threshold ONLY (>= 168 KMH at >= 38 deg impact angle):
            const isHardHighSpeedSlam =
              !state.countdownLocked &&
              !state.raceFinished &&
              (state.wallWreckRealTimer || 0.0) <= 0.0 &&
              (state.wallRespawnHoloTimer || 0.0) <= 0.0 &&
              (state.chasmRecoveryTimer || 0.0) <= 0.0 &&
              curSpeedKmh >= 168.0 &&
              impactAngleDeg >= 38.0;

            if (isHardHighSpeedSlam) {
              state.isSkyEdgeFall = false;
              state.wallWreckRealTimer = 0.95;
              state.wallWreckTimer = 0.95;
              state.wallRespawnHoloTimer = 0.0;
              state.wallWreckSide = -signLat || 1;
              state.justTriggeredWallWreck = true;
              state.shatteredGlassTimer = 0.95;
              state.hitStopTimer = 0.045;
              state.spinoutTimer = 0.95;
              state.spinoutDir = -signLat || 1;
              // Grounded violent roll/spin hop (strictly <= 1.0m max bounce, NEVER floating nose-up!)
              state.hopVel = 0.0145;
              state.hopHeight = Math.max(state.hopHeight || 0.0, 0.0004);
              state.isAirborne = true;
              state.boostActive = 0.0;
              state.shockwaveTimer = 0.0;
              state.activeNitroTier = 0;
              state.isDrifting = false;
              state.driftAngle = 0.0;
              state.lateralVel = -signLat * 0.0115;
              state.knockbackLateralVel = 0.0;
              state.speed = Math.max(0.032, state.speed * 0.34);
              state.carImpactTimer = 0.65;
              state.cameraShake = 0.78;
              state.raceHeavyWallImpacts = (state.raceHeavyWallImpacts || 0) + 1;
              state.raceGuardrailWreckCount = (state.raceGuardrailWreckCount || 0) + 1;
              state.raceMaxWreckSpeedKmh = Math.max(
                state.raceMaxWreckSpeedKmh || 0,
                Math.round(curSpeedKmh)
              );
              setActionBanner('WRECKED!', '#f43f5e', 1.25);

              if (state.pendingImpactCount < state.pendingImpacts.length) {
                const slot = state.pendingImpacts[state.pendingImpactCount++];
                slot.pos.copy(_impactPos);
                slot.normal.copy(_impactNormal);
                slot.severity = 1.0;
              }
              if (onRailImpactCallback) {
                onRailImpactCallback(1.0, _impactPos, _impactNormal);
              }
            } else {
              // Shallow Scrape (< 38 deg / non-slam wall impact):
              const impactAngleNorm = THREE.MathUtils.clamp(impactAngleDeg / 38.0, 0.0, 1.0);
              const speedRetention =
                impactAngleDeg < 20.0
                  ? THREE.MathUtils.lerp(0.96, 0.90, impactAngleDeg / 20.0)
                  : impactAngleDeg < 30.0
                    ? THREE.MathUtils.lerp(0.90, 0.80, (impactAngleDeg - 20.0) / 10.0)
                    : THREE.MathUtils.lerp(0.80, 0.64, (impactAngleDeg - 30.0) / 8.0);
              state.lateralVel = 0.0;
              state.knockbackLateralVel = 0.0;
              if (state.speed > 0) {
                state.speed = Math.max(minAllowedScrapeSpeed, state.speed * speedRetention);
              }
              state.headingYaw *= 0.12;
              state.velocityHeading = state.headingYaw;
              state.carImpactTimer = Math.max(state.carImpactTimer || 0.0, 0.28);
              state.cameraShake = Math.max(
                state.cameraShake || 0.0,
                0.24 + impactAngleNorm * 0.30
              );

              const hitSeverity = THREE.MathUtils.clamp(
                (curSpeedAbs / 0.14) * THREE.MathUtils.clamp(0.50 + impactAngleNorm * 0.50, 0.50, 0.95),
                0.42,
                0.95
              );
              if (hitSeverity >= 0.60 && !state.countdownLocked && !state.raceFinished) {
                state.raceHeavyWallImpacts = (state.raceHeavyWallImpacts || 0) + 1;
              }
              if (state.pendingImpactCount < state.pendingImpacts.length) {
                const slot = state.pendingImpacts[state.pendingImpactCount++];
                slot.pos.copy(_impactPos);
                slot.normal.copy(_impactNormal);
                slot.severity = hitSeverity;
              }
              if (onRailImpactCallback) {
                onRailImpactCallback(hitSeverity, _impactPos, _impactNormal);
              }
            }
          }

          if (steeringAway && (state.wallWreckTimer || 0.0) <= 0.55) {
            state.railImpactActive = false;
            state.wallStuckTimer = 0.0;
            state.wallScrapeSparkTimer = 0.0;
            if ((signLat > 0 && state.headingYaw < 0) || (signLat < 0 && state.headingYaw > 0)) {
              state.headingYaw = THREE.MathUtils.lerp(
                state.headingYaw,
                0.0,
                1.0 - Math.exp(-16.0 * clampedDt)
              );
              state.velocityHeading = state.headingYaw;
            }
            state.lateralVel =
              Math.abs(state.lateralVel || 0) > 0.002 ? state.lateralVel * 0.35 : state.lateralVel || 0;
          } else {
            if (state.speed > minAllowedScrapeSpeed && (state.wallWreckTimer || 0.0) <= 0.0) {
              const heavyScrapeDecel = 0.135 * clampedDt;
              state.speed = Math.max(minAllowedScrapeSpeed, state.speed - heavyScrapeDecel);
            }
            if (postSideHasRail && curSpeedAbs > 0.03) {
              state.carImpactTimer = Math.max(state.carImpactTimer || 0.0, 0.14);
              state.cameraShake = Math.max(state.cameraShake || 0.0, 0.12);
              state.wallScrapeSparkTimer = (state.wallScrapeSparkTimer || 0.0) - clampedDt;
              if (state.wallScrapeSparkTimer <= 0.0) {
                state.wallScrapeSparkTimer = 0.052;
                _impactPos
                  .copy(frame.position)
                  .addScaledVector(frame.right, signLat * postRailLimitLat)
                  .addScaledVector(frame.normal, 0.0017);
                _impactNormal
                  .copy(frame.right)
                  .multiplyScalar(-signLat)
                  .addScaledVector(frame.normal, 0.32)
                  .normalize();
                if (state.pendingImpactCount < state.pendingImpacts.length) {
                  const slot = state.pendingImpacts[state.pendingImpactCount++];
                  slot.pos.copy(_impactPos);
                  slot.normal.copy(_impactNormal);
                  slot.severity = THREE.MathUtils.clamp(curSpeedAbs / 0.16, 0.42, 0.92);
                }
              }
            }
            state.lateralVel = 0.0;
            state.headingYaw = THREE.MathUtils.lerp(
              state.headingYaw,
              0.0,
              1.0 - Math.exp(-24.0 * clampedDt)
            );
            state.velocityHeading = state.headingYaw;
          }
        } else {
          state.lateralOffset = signLat * (postRailLimitLat - 0.0001);
          state.lateralVel = 0.0;
        }
      }
    } else {
      state.wallStuckTimer = 0.0;
    }

    // Hard final safety clamp ONLY on guarded sectors (never clamp on open sky drop-off edges!)
    if (postSideHasRail && !frame.isOpenSkyEdge && !state.isSkyEdgeFall) {
      const hardLeftLimit = Math.max(0.0055, (frame.leftWidth || halfW) - railInset);
      const hardRightLimit = Math.max(0.0055, (frame.rightWidth || halfW) - railInset);
      state.lateralOffset = THREE.MathUtils.clamp(
        state.lateralOffset,
        -(hardLeftLimit - 0.0003),
        hardRightLimit - 0.0003
      );
    }

    // Advance arc-length s along periodic loop projected by cos(velocityHeading) and inside-apex racing line factor
    const prevS = state.s;
    const forwardProjection =
      isAiCruise || state.spinoutTimer > 0
        ? 0.88
        : isSlidingAlongRail
          ? Math.max(0.95, Math.cos(state.velocityHeading))
          : state.isDrifting
            ? Math.max(0.88, Math.cos(state.velocityHeading))
            : Math.max(0.96, Math.cos(state.velocityHeading));
    const ds = (state.speed * forwardProjection * clampedDt) / apexFactor;
    state.s = ((state.s + ds) % totalLength + totalLength) % totalLength;

    // Sequential Checkpoint Progression (Checkpoint_00 .. Checkpoint_07 from GameShipKit JSON)
    if (trackCheckpoints.length > 0 && ds > 0) {
      const targetCp = trackCheckpoints[state.nextCheckpointIdx || 0];
      if (targetCp) {
        const distPastCp =
          ((state.s - targetCp.s) % totalLength + totalLength) % totalLength;
        if (distPastCp >= 0 && distPastCp <= totalLength * 0.22) {
          state.checkpointsPassedCount = (state.checkpointsPassedCount || 0) + 1;
          state.nextCheckpointIdx = ((state.nextCheckpointIdx || 0) + 1) % trackCheckpoints.length;
        }
      }
    }

    // Continuous 3-Lap Total Race Clock & Lap Completion (Manual Mode only)
    if (state.autopilot) {
      state.raceClockActive = false;
      state.currentLapTime = 0.0;
      state.totalRaceTime = 0.0;
      state.lapCount = 1;
      state.lapDistanceTraveled = 0.0;
      state.totalDistanceTraveled = 0.0;
    } else if (!state.victoryCruise && !state.raceFinished) {
      if (state.currentLapTime > 0 && state.totalRaceTime < state.currentLapTime) {
        state.totalRaceTime = state.currentLapTime;
      }
      if (!state.countdownLocked && Math.abs(state.speed) > 0.005) {
        state.raceClockActive = true;
      }
      if (!state.countdownLocked && state.raceClockActive) {
        state.currentLapTime += clampedDt;
        state.totalRaceTime += clampedDt;
        state.lapDistanceTraveled = (state.lapDistanceTraveled ?? 0.0) + ds;
        state.totalDistanceTraveled = (state.totalDistanceTraveled ?? 0.0) + ds;
      }

      // Exact Finish-Line Crossing Detection:
      // Only triggers when the car physically crosses startFinishArc forward on this frame
      // (zero premature distance-threshold trigger while the car is still far from the gantry!).
      if (state.speed > 0 && state.currentLapTime > 3.0) {
        const distBefore =
          ((startFinishArc - prevS) % totalLength + totalLength) % totalLength;
        const minCheckpointsRequired =
          trackCheckpoints.length > 0 ? Math.max(1, Math.floor(trackCheckpoints.length * 0.6)) : 0;
        const checkpointsOk = (state.checkpointsPassedCount || 0) >= minCheckpointsRequired;
        const crossedFinishLine =
          ds > 0 &&
          distBefore > 0 &&
          distBefore <= ds + 0.0006 &&
          state.lapDistanceTraveled >= totalLength * 0.72 &&
          checkpointsOk;

        if (crossedFinishLine) {
          state.lapDistanceTraveled = 0.0;
          state.checkpointsPassedCount = 1;
          state.nextCheckpointIdx = trackCheckpoints.length > 1 ? 1 : 0;
          state.lastLapTime = state.currentLapTime;
          if (state.bestLapTime === null || state.lastLapTime < state.bestLapTime) {
            state.bestLapTime = state.lastLapTime;
          }
          state.lapTimes.push(state.lastLapTime);
          state.currentLapTime = 0.0;

          const targetTotalLaps = Math.max(1, state.totalLaps || 3);
          if (state.lapCount < targetTotalLaps) {
            const completedLap = state.lapCount;
            state.lapCount += 1;
            if (onLapCompleteCallback) {
              onLapCompleteCallback(
                state.lastLapTime,
                state.bestLapTime,
                completedLap,
                state.totalRaceTime,
                false
              );
            }
          } else {
            // Target Laps Completed (3 for standard races, 2 for 1v1 Showdown Duels) -> Trigger Cinematic Finish!
            state.finishTotalTime = state.totalRaceTime;
            state.raceFinished = true;
            state.raceClockActive = false;
            state.victoryCruise = true;
            state.boostActive = 0.0;
            state.speed = Math.max(state.speed, 0.095);
            kbKeys.forward = false;
            kbKeys.backward = false;
            kbKeys.left = false;
            kbKeys.right = false;
            clearTouchKeys();

            if (onLapCompleteCallback) {
              onLapCompleteCallback(
                state.lastLapTime,
                state.bestLapTime,
                targetTotalLaps,
                state.finishTotalTime,
                true
              );
            }
            if (onRaceFinishCallback) {
              onRaceFinishCallback(
                state.finishTotalTime,
                state.lapTimes.slice(),
                state.bestLapTime
              );
            }
          }
        }
      }
    }

    // Vertical hop suspension, Split-Road Gap Catch-Ramp / Chasm Recovery & Step 2B Rollercoaster Hops / Dam Compression
    const wasAirborne = Boolean(state.isAirborne);
    if ((state.landingCompression || 0.0) > 0.0) {
      // Exact 0.15s crisp touchdown suspension compression squash cycle
      state.landingCompression = Math.max(0.0, state.landingCompression - clampedDt * 6.67);
    }
    if ((state.coasterHopCooldown || 0.0) > 0.0) {
      state.coasterHopCooldown = Math.max(0.0, state.coasterHopCooldown - clampedDt);
    }
    if ((state.damCompressionCooldown || 0.0) > 0.0) {
      state.damCompressionCooldown = Math.max(0.0, state.damCompressionCooldown - clampedDt);
    }

    // Track 7 (Steep Dam Spillway Plunge): Sharp compression G-out pull-out at the base of the -15m plunge
    if (
      frame.isDamCompressionBasin &&
      !state.isAirborne &&
      !state.countdownLocked &&
      !state.raceFinished &&
      (state.damCompressionCooldown || 0.0) <= 0.0 &&
      state.speed > manualMaxSpeed * 0.72
    ) {
      state.damCompressionCooldown = 1.6;
      state.landingCompression = Math.max(state.landingCompression || 0.0, 0.85);
      state.cameraShake = Math.max(state.cameraShake || 0.0, 0.18);
      state.cornerExitSurgeTimer = Math.max(state.cornerExitSurgeTimer || 0.0, 0.55);
      setActionBanner('SPILLWAY COMPRESSION G-OUT!', '#ff9e00', 1.45);
    }

    // Track 9 (Triple-Wave Rollercoaster Humped Straight): Light airtime hops when cresting the 3 waves with Blue Nitro!
    if (
      frame.isRollercoasterCrest &&
      !state.isAirborne &&
      !state.onRampSurface &&
      !state.countdownLocked &&
      !state.raceFinished &&
      (state.coasterHopCooldown || 0.0) <= 0.0 &&
      state.speed >= manualMaxSpeed * 0.85
    ) {
      state.coasterHopCooldown = 0.42;
      const isNitroCrest = (state.boostActive || 0.0) > 0.02 || (state.shockwaveTimer || 0.0) > 0.02;
      if (isNitroCrest) {
        const tierIdx = Math.min(4, Math.max(1, state.activeNitroTier || 2));
        // Crisp light airtime hop (~2.0m–2.8m peak height) when hit with Blue Nitro!
        state.hopVel = 0.034 + tierIdx * 0.0024;
        state.hopHeight = Math.max(state.hopHeight || 0.0, 0.00055);
        state.isAirborne = true;
        state.driftScore = Math.round((state.driftScore || 0) + 180);
        const waveNum = frame.coasterWaveIndex || 1;
        setActionBanner(`WAVE ${waveNum}/3 NITRO CREST HOP! +180`, '#38bdf8', 1.25);
      } else if (state.speed >= manualMaxSpeed * 0.94) {
        // Gentle suspension unweighting hop when cresting at full base speed without Nitro
        state.hopVel = 0.019;
        state.hopHeight = Math.max(state.hopHeight || 0.0, 0.00045);
        state.isAirborne = true;
      }
    }

    // 2-Phase High-Speed Guardrail Wreck OR Open Sky-Edge Plunge Wreck:
    // Phase 1 (0.95s real-time during 0.22x slow-mo): Grounded violent tumble/spin (<= 1.0m bounce) OR sky-edge plunge
    // Phase 2 (1.1s real-time at 1.0x speed): Clean center-road auto-respawn with visible flashing cyan hologram!
    if ((state.wallWreckRealTimer || 0.0) > 0.0) {
      state.wallWreckTimer = state.wallWreckRealTimer;
      state.speed *= Math.exp(-3.6 * clampedDt);
      if (state.isSkyEdgeFall) {
        // Plunging off the open sky-elevated road edge into the abyss during the 0.95s slow-mo!
        state.hopHeight = Math.max(-0.022, (state.hopHeight || 0.0) - 0.032 * clampedDt);
        state.rampRoll = (state.wallWreckSide || 1) * 0.38;
        state.rampPitch = 0.22;
      } else if ((state.hopHeight || 0.0) > 0.003388) {
        // Grounded wreck bounce strictly <= 1.0m (0.003388 world units)
        state.hopHeight = 0.003388;
        if (state.hopVel > 0.0) state.hopVel = 0.0;
      }
      state.wallScrapeSparkTimer = (state.wallScrapeSparkTimer || 0.0) - clampedDt;
      if (state.wallScrapeSparkTimer <= 0.0 && state.pendingImpactCount < state.pendingImpacts.length) {
        state.wallScrapeSparkTimer = 0.045;
        const slot = state.pendingImpacts[state.pendingImpactCount++];
        slot.pos.copy(frame.position).addScaledVector(frame.right, state.lateralOffset);
        slot.normal.copy(frame.normal);
        slot.severity = 0.92;
      }
    } else if ((state.wallRespawnHoloTimer || 0.0) > 0.0) {
      state.isSkyEdgeFall = false;
      state.wallWreckTimer = 0.0;
      state.spinoutTimer = 0.0;
      state.hopHeight = 0.0;
      state.hopVel = 0.0;
      state.rampPitch = 0.0;
      state.rampRoll = 0.0;
      state.isAirborne = false;
      // Smoothly center on the 13.5m asphalt road during the initial 0.32s of the 1.1s holographic recovery, then hand back full control!
      const recBlend = state.wallRespawnHoloTimer > 0.78 ? 1.0 - Math.exp(-16.0 * clampedDt) : 0.0;
      if (recBlend > 0.0) {
        state.lateralOffset = THREE.MathUtils.lerp(state.lateralOffset, 0.0, recBlend);
        state.lateralVel = 0.0;
        state.headingYaw = THREE.MathUtils.lerp(state.headingYaw, 0.0, recBlend);
        state.velocityHeading = state.headingYaw;
        state.driftAngle = 0.0;
        state.isDrifting = false;
      }
      const recoveryTargetSpeed = 0.132 * (state.topSpeedMultiplier || 1.0);
      if (state.speed < recoveryTargetSpeed) {
        state.speed = THREE.MathUtils.lerp(
          state.speed,
          recoveryTargetSpeed,
          1.0 - Math.exp(-11.0 * clampedDt)
        );
      }
      state.postLandingGraceTimer = Math.max(state.postLandingGraceTimer || 0.0, 0.35);
    } else {
      state.isSkyEdgeFall = false;
      state.wallWreckTimer = 0.0;
    }

    // Fast 0.85s Holographic Track-Recovery Respawn after falling into a Split-Road Chasm
    if ((state.chasmRecoveryTimer || 0.0) > 0.0) {
      state.chasmRecoveryTimer = Math.max(0.0, state.chasmRecoveryTimer - clampedDt);
      const recFrac = 1.0 - state.chasmRecoveryTimer / 0.85;
      state.hopHeight = THREE.MathUtils.lerp(0.0032, 0.0, Math.min(1.0, recFrac * 1.4));
      state.hopVel = 0.0;
      state.isAirborne = false;
      state.onCatchRamp = false;
      state.lateralOffset = THREE.MathUtils.lerp(state.lateralOffset, 0.0, 1.0 - Math.exp(-14.0 * clampedDt));
      state.lateralVel = 0.0;
      state.headingYaw = 0.0;
      state.velocityHeading = 0.0;
      state.driftAngle = 0.0;
      state.isDrifting = false;
      state.boostActive = 0.0;
      state.shockwaveTimer = 0.0;
      state.rampPitch = 0.0;
      state.rampRoll = 0.0;
      state.speed = THREE.MathUtils.lerp(state.speed, 0.122, 1.0 - Math.exp(-8.0 * clampedDt));
      if (state.chasmRecoveryTimer <= 0.0) {
        state.hopHeight = 0.0;
        state.postLandingGraceTimer = 0.5;
      }
    } else {
      // Evaluate Split-Road Gap floor height (open chasm front vs lower rough Emergency Catch-Ramp vs Side-Catwalk)
      let floorHeight = 0.0;
      let overOpenChasm = false;
      let overCatchRamp = false;
      let dFromGapStart = 0.0;

      if (splitGapConfig && !state.countdownLocked && !state.raceFinished && !state.autopilot) {
        dFromGapStart =
          ((state.s - splitGapConfig.gapStartS + totalLength * 0.5) % totalLength) -
          totalLength * 0.5;
        const inGapSpan =
          dFromGapStart > 0.0022 && dFromGapStart < splitGapConfig.gapLengthWu - 0.0008;
        const onSideCatwalk =
          Math.abs(state.lateralOffset - splitGapConfig.catwalkLatOffset) <=
            splitGapConfig.catwalkHalfW + 0.0014 && (state.hopHeight || 0.0) <= 0.0022;

        if (inGapSpan && !onSideCatwalk && !state.onRampSurface) {
          const catchStartWu = splitGapConfig.catchRampStartOffsetM * WORLD_UNITS_PER_METER;
          if (dFromGapStart >= catchStartWu) {
            const catchSpanWu = Math.max(
              0.01,
              splitGapConfig.gapLengthWu - catchStartWu + 2.5 * WORLD_UNITS_PER_METER
            );
            const catchT = THREE.MathUtils.clamp((dFromGapStart - catchStartWu) / catchSpanWu, 0.0, 1.0);
            floorHeight = evalSplitGapCatchRampHeight(catchT);
            overCatchRamp = true;
          } else {
            floorHeight = -0.026;
            overOpenChasm = true;
          }
        }
      }

      const needsVerticalSim =
        state.hopHeight > floorHeight + 0.00005 ||
        state.hopHeight < floorHeight - 0.00005 ||
        state.hopVel !== 0 ||
        overOpenChasm ||
        overCatchRamp;

      if (needsVerticalSim && !state.onRampSurface) {
        // Crisp, grounded stunt-ramp gravity (4.5m-6.0m peak height & 42m-58m jump distance)
        const gravity = 0.148;
        state.hopHeight = Math.min(0.021, state.hopHeight + state.hopVel * clampedDt);
        state.hopVel -= gravity * clampedDt;
        state.isAirborne = state.hopHeight > floorHeight + 0.00045;
        if (state.isAirborne) {
          state.maxAirborneHeight = Math.max(state.maxAirborneHeight || 0.0, state.hopHeight);
        }

        // Open Chasm Fall Detection -> Fast 0.85s Holographic Track-Recovery Respawn onto Main Landing Deck!
        if (overOpenChasm && state.hopHeight < -0.0092) {
          state.chasmRecoveryTimer = 0.85;
          state.justStartedChasmRecovery = true;
          state.raceChasmFallCount = (state.raceChasmFallCount || 0) + 1;
          state.splitGapJumpActive = false;
          state.onCatchRamp = false;
          state.s = (splitGapConfig.gapEndS + 10.0 * WORLD_UNITS_PER_METER) % totalLength;
          state.lateralOffset = 0.0;
          state.lateralVel = 0.0;
          state.headingYaw = 0.0;
          state.velocityHeading = 0.0;
          state.driftAngle = 0.0;
          state.isDrifting = false;
          state.hopHeight = 0.0032;
          state.hopVel = 0.0;
          state.isAirborne = false;
          state.boostActive = 0.0;
          state.shockwaveTimer = 0.0;
          state.speed = 0.120; // ~104 KMH rolling recovery onto the Main Landing Deck
          state.cameraShake = 0.42;
        } else {
          // Compute remaining flight time before touchdown against current floorHeight
          const heightAboveFloor = Math.max(0.0, state.hopHeight - floorHeight);
          const timeToLanding =
            heightAboveFloor > 0
              ? (state.hopVel +
                  Math.sqrt(Math.max(0.0, state.hopVel * state.hopVel + 2.0 * gravity * heightAboveFloor))) /
                gravity
              : 0.0;
          const inFinalLevelingWindow = timeToLanding <= 0.15;

          if (inFinalLevelingWindow) {
            const levelAlpha = Math.max(
              1.0 - THREE.MathUtils.clamp(timeToLanding / 0.15, 0.0, 1.0),
              1.0 - Math.exp(-28.0 * clampedDt)
            );
            state.rampPitch = THREE.MathUtils.lerp(state.rampPitch || 0.0, 0.0, levelAlpha);
            state.rampRoll = THREE.MathUtils.lerp(state.rampRoll || 0.0, 0.0, levelAlpha);
            state.suspRoll = THREE.MathUtils.lerp(state.suspRoll || 0.0, 0.0, levelAlpha);
            state.suspRollVel = 0.0;
          } else {
            // Subtle nose-up pitch on takeoff (`negative rampPitch` in kartRoot local space tilts nose UP)
            // transitioning smoothly to level / slight nose-down on descent
            const targetAirPitch =
              state.hopVel >= 0
                ? THREE.MathUtils.clamp(-state.hopVel * 4.2, -0.22, -0.04)
                : heightAboveFloor < 0.0014
                  ? 0.0
                  : THREE.MathUtils.clamp(-state.hopVel * 1.4, 0.0, 0.065);
            state.rampPitch = THREE.MathUtils.lerp(
              state.rampPitch || 0.0,
              targetAirPitch,
              1.0 - Math.exp(-16.0 * clampedDt)
            );
          }

          if (state.stuntType) {
            state.stuntElapsed = (state.stuntElapsed || 0.0) + clampedDt;
            const totalFlightTime = state.stuntElapsed + timeToLanding;
            const activeSpinWindow = Math.max(0.32, totalFlightTime - 0.15);
            const p = THREE.MathUtils.clamp(state.stuntElapsed / activeSpinWindow, 0.0, 1.0);
            state.stuntProgress = p;
            const dir = state.stuntDir || 1;

            if (p >= 0.998 || inFinalLevelingWindow) {
              state.stuntRollAngle = 0.0;
              state.stuntSpinAngle = 0.0;
              state.rampRoll = 0.0;
            } else {
              const eased = p * p * (3.0 - 2.0 * p);
              if (state.stuntType === 'barrel') {
                const initRoll = state.stuntInitialRoll || dir * 0.488692;
                const fullTurn = dir * Math.PI * 2.0;
                state.stuntRollAngle = initRoll + (fullTurn - initRoll) * eased;
                state.stuntSpinAngle = 0.0;
                state.rampRoll = 0.0;
              } else if (state.stuntType === 'flatspin') {
                state.stuntSpinAngle = dir * eased * Math.PI * 2.0;
                state.stuntRollAngle = 0.0;
                state.rampRoll = 0.0;
              }
            }
          }

          if (state.hopHeight <= floorHeight) {
            if (overCatchRamp) {
              // SHORT LANDING ONTO LOWER ROUGH EMERGENCY CATCH-RAMP (~95 KMH penalty + heavy suspension thud!)
              const firstCatchImpact = !state.onCatchRamp;
              state.onCatchRamp = true;
              state.hopHeight = floorHeight;
              state.hopVel = 0.0;
              state.isAirborne = false;
              state.rampPitch = -0.11;
              state.rampRoll = 0.0;
              state.curbRumble = Math.max(state.curbRumble || 0.0, 0.85);
              state.stuntType = null;
              state.pendingStuntRewardType = null;
              state.splitGapJumpActive = false;

              // Steep speed penalty down to ~95 KMH (0.110 WU/s) on the rough Catch-Ramp
              const catchCapSpeed = 95.0 / 864.0;
              if (firstCatchImpact) {
                state.justHitCatchRamp = true;
                state.raceDryCatchRampCount = (state.raceDryCatchRampCount || 0) + 1;
                if (!state.splitGapJumpUsedNitro) {
                  state.raceDryZeroNitroCatchRamps = (state.raceDryZeroNitroCatchRamps || 0) + 1;
                }
                state.speed = Math.min(state.speed, catchCapSpeed);
                state.boostActive = 0.0;
                state.shockwaveTimer = 0.0;
                state.landingCompression = 1.0;
                state.carImpactTimer = Math.max(state.carImpactTimer || 0.0, 0.36);
                state.cameraShake = Math.max(state.cameraShake || 0.0, 0.48);
                _impactPos
                  .copy(frame.position)
                  .addScaledVector(frame.right, state.lateralOffset)
                  .addScaledVector(frame.normal, floorHeight + 0.0012);
                _impactNormal.copy(frame.normal);
                if (state.pendingImpactCount < state.pendingImpacts.length) {
                  const slot = state.pendingImpacts[state.pendingImpactCount++];
                  slot.pos.copy(_impactPos);
                  slot.normal.copy(_impactNormal);
                  slot.severity = 0.96;
                }
              } else {
                state.speed = Math.min(state.speed, catchCapSpeed * 1.06);
              }
            } else {
              // Normal road / Main Landing Deck touchdown
              const clearedSplitGapNow =
                Boolean(state.splitGapJumpActive) &&
                Boolean(splitGapConfig) &&
                dFromGapStart >= splitGapConfig.gapLengthWu - 0.002;
              const completedStunt = state.stuntType || state.pendingStuntRewardType || null;
              const hadStunt = Boolean(completedStunt) || (state.maxAirborneHeight || 0.0) > 0.0045;
              state.completedStuntType = clearedSplitGapNow
                ? 'split_gap'
                : completedStunt || (hadStunt ? 'flatspin' : null);
              state.pendingStuntRewardType = null;
              state.splitGapJumpActive = false;
              state.onCatchRamp = false;
              state.hopHeight = 0;
              state.hopVel = 0;
              state.rampPitch = 0.0;
              state.rampRoll = 0.0;
              state.isAirborne = false;
              state.stuntType = null;
              state.stuntProgress = 0.0;
              state.stuntElapsed = 0.0;
              state.stuntInitialRoll = 0.0;
              state.stuntRollAngle = 0.0;
              state.stuntSpinAngle = 0.0;
              state.suspRoll = 0.0;
              state.suspRollVel = 0.0;
              if (wasAirborne) {
                state.postLandingGraceTimer = 0.55;
                state.landingCompression = 1.0;
                // Inject downward suspension compression velocity & nose-dip bounce impulse on touchdown!
                state.suspHeaveVel = (state.suspHeaveVel || 0.0) - 0.0048;
                state.suspPitchVel = (state.suspPitchVel || 0.0) + 0.52;
                state.carImpactTimer = Math.max(state.carImpactTimer || 0.0, 0.28);
                state.justLanded = true;
                state.justLandedStunt = hadStunt;
                if (clearedSplitGapNow) {
                  state.justClearedSplitGap = true;
                }
                state.maxAirborneHeight = 0.0;
                _impactPos
                  .copy(frame.position)
                  .addScaledVector(frame.right, state.lateralOffset)
                  .addScaledVector(frame.normal, 0.0012);
                _impactNormal.copy(frame.normal);
                if (state.pendingImpactCount < state.pendingImpacts.length) {
                  const slot = state.pendingImpacts[state.pendingImpactCount++];
                  slot.pos.copy(_impactPos);
                  slot.normal.copy(_impactNormal);
                  slot.severity = hadStunt || clearedSplitGapNow ? 0.98 : 0.82;
                }
              }
            }
          }
        }
      } else if (state.onRampSurface) {
        state.hopHeight = state.rampSurfaceHeight || 0;
        state.isAirborne = false;
        state.onCatchRamp = false;
        state.stuntRollAngle = state.rampRoll || 0.0;
        state.stuntSpinAngle = 0.0;
        state.rampPitch = THREE.MathUtils.lerp(
          state.rampPitch || 0.0,
          -0.18,
          1.0 - Math.exp(-16.0 * clampedDt)
        );
      } else {
        state.onCatchRamp = false;
        state.hopHeight = 0.0;
        state.isAirborne = false;
        state.stuntType = null;
        state.stuntProgress = 0.0;
        state.stuntElapsed = 0.0;
        state.stuntInitialRoll = 0.0;
        state.stuntRollAngle = 0.0;
        state.stuntSpinAngle = 0.0;
        state.rampRoll = THREE.MathUtils.lerp(
          state.rampRoll || 0.0,
          0.0,
          1.0 - Math.exp(-18.0 * clampedDt)
        );
        state.rampPitch = THREE.MathUtils.lerp(
          state.rampPitch || 0.0,
          0.0,
          1.0 - Math.exp(-14.0 * clampedDt)
        );
      }
    }

    // Re-evaluate exact 3D pose & right-handed orientation quaternion on the banked spline
    const prevSlopeRad = state.slopeAngleRad || 0.0;
    syncPoseFromSpline();

    // -------------------------------------------------------------------------
    // SECOND-ORDER SPRING-DAMPED CHASSIS SUSPENSION (Roll, Squat, Dive, Heave)
    // All 4 wheels remain locked to kartRoot's 3D road plane (state.quaternion),
    // while the sprung chassis mass shifts weight dynamically on springs & dampers.
    // Note: in kartRoot local space (+X left, +Y up, +Z forward):
    //   - Negative rotation.x tilts nose UP (acceleration squat)
    //   - Positive rotation.x tilts nose DOWN (braking nose-dive)
    //   - Positive/negative rotation.z rolls chassis laterally against cornering G
    // -------------------------------------------------------------------------
    const rawAccel = (state.speed - (state.prevSpeed || 0.0)) / Math.max(0.004, clampedDt);
    state.prevSpeed = state.speed;
    state.longitudinalAccel = THREE.MathUtils.lerp(
      state.longitudinalAccel || 0.0,
      THREE.MathUtils.clamp(rawAccel, -1.6, 1.4),
      1.0 - Math.exp(-16.0 * clampedDt)
    );

    const deltaSlopeRate = THREE.MathUtils.clamp(
      ((state.slopeAngleRad || 0.0) - prevSlopeRad) / Math.max(0.004, clampedDt),
      -3.5,
      3.5
    );
    state.prevSlopeAngleRad = state.slopeAngleRad || 0.0;

    const speedNorm = THREE.MathUtils.clamp(Math.abs(state.speed) / Math.max(0.08, manualMaxSpeed), 0.0, 1.35);
    const boostSquatBonus =
      (state.shockwaveTimer || 0) > 0 ? -0.026 : (state.boostActive || 0) > 0 ? -0.020 : 0.0;
    const brakeDiveBonus =
      state.isBraking && state.speed > 0.015
        ? 0.036
        : state.isDrifting && state.speed > 0.025
          ? 0.019
          : 0.0;
    const exitSurgeSquat = (state.cornerExitSurgeTimer || 0) > 0 ? -0.014 : 0.0;
    const throttleSquatTarget =
      !state.countdownLocked && throttle > 0 && state.speed > 0.004
        ? -0.020 * THREE.MathUtils.clamp(Math.max(0.0, state.longitudinalAccel) * 5.2 + 0.12, 0.0, 1.45)
        : 0.0;
    const slopeBumpPitch = THREE.MathUtils.clamp(-deltaSlopeRate * 0.008, -0.015, 0.015);

    // Weighty GT sports-suspension longitudinal pitch (rear squat on hard acceleration, front nose-dive on braking/drifting)
    const targetSuspPitch = THREE.MathUtils.clamp(
      throttleSquatTarget + exitSurgeSquat + boostSquatBonus + brakeDiveBonus + slopeBumpPitch,
      -0.046,
      0.048
    );

    // Grounded lateral body roll (~4.5° / 0.0785 rad max — heavy, tactile, and grounded with damped spring recovery!)
    const laneWeaveLatNorm = THREE.MathUtils.clamp(
      (state.lateralVel || 0.0) / Math.max(0.04, manualMaxSpeed * 0.055),
      -1.15,
      1.15
    );
    const corneringLatG =
      (state.steerSmooth || 0.0) * (0.42 + 0.58 * speedNorm) * 0.068 +
      laneWeaveLatNorm * 0.022 +
      (state.driftAngle || 0.0) * 0.058 -
      THREE.MathUtils.clamp(frame.signedCurvature * speedNorm * 0.022, -0.026, 0.026);
    state.lateralG = corneringLatG;
    const targetSuspRoll = THREE.MathUtils.clamp(corneringLatG, -0.0785, 0.0785);

    // Vertical suspension heave (responds strictly to real elevation crests/dips and curb shoulder rumble)
    const gradeCompressionY = THREE.MathUtils.clamp(-deltaSlopeRate * 0.00012, -0.00024, 0.00024);
    const targetSuspHeave = gradeCompressionY + (state.rumbleLift || 0.0) * 0.65;

    // Frame-rate independent sub-stepped spring-damper integration (identical feel at 60–120 FPS)
    const springSubSteps = Math.max(1, Math.ceil(clampedDt / 0.008));
    const subDt = clampedDt / springSubSteps;
    const pitchK = 185.0;
    const pitchD = 25.0;
    const rollK = 158.0;
    const rollD = 21.5;
    const heaveK = 260.0;
    const heaveD = 32.0;

    let sPitch = state.suspPitch || 0.0;
    let sPitchVel = state.suspPitchVel || 0.0;
    let sRoll = state.suspRoll || 0.0;
    let sRollVel = state.suspRollVel || 0.0;
    let sHeave = state.suspHeave || 0.0;
    let sHeaveVel = state.suspHeaveVel || 0.0;

    for (let step = 0; step < springSubSteps; step++) {
      const pitchForce = (targetSuspPitch - sPitch) * pitchK - sPitchVel * pitchD;
      sPitchVel += pitchForce * subDt;
      sPitch = THREE.MathUtils.clamp(sPitch + sPitchVel * subDt, -0.050, 0.052);

      const rollForce = (targetSuspRoll - sRoll) * rollK - sRollVel * rollD;
      sRollVel += rollForce * subDt;
      sRoll = THREE.MathUtils.clamp(sRoll + sRollVel * subDt, -0.0785, 0.0785);

      const heaveForce = (targetSuspHeave - sHeave) * heaveK - sHeaveVel * heaveD;
      sHeaveVel += heaveForce * subDt;
      sHeave = THREE.MathUtils.clamp(sHeave + sHeaveVel * subDt, -0.00038, 0.00038);
    }

    state.suspPitch = sPitch;
    state.suspPitchVel = sPitchVel;
    state.terrainPitch = sPitch;
    state.suspRoll = sRoll;
    state.suspRollVel = sRollVel;
    state.suspHeave = sHeave;
    state.suspHeaveVel = sHeaveVel;

    return state;
  }

  function setSplineData(newSplineData) {
    if (!newSplineData || !Array.isArray(newSplineData.samples)) return;
    buildSplineTables(newSplineData);
    clearTouchKeys();
    resetToStart();
  }

  function triggerObstacleWreck(sideDir = 1, obstacleLabel = 'Obstacle', impactSpeedKmh = 150, isBarrelExplosion = false) {
    if (
      state.countdownLocked ||
      state.raceFinished ||
      (state.wallWreckRealTimer || 0.0) > 0.0 ||
      (state.wallRespawnHoloTimer || 0.0) > 0.0 ||
      (state.chasmRecoveryTimer || 0.0) > 0.0
    ) {
      return false;
    }

    const dir = sideDir >= 0 ? 1 : -1;
    const roundedKmh = Math.max(85, Math.round(impactSpeedKmh || Math.abs(state.speed || 0) * 864.0));

    state.wallWreckRealTimer = 0.95;
    state.wallWreckTimer = 0.95;
    state.wallRespawnHoloTimer = 0.0;
    state.wallWreckSide = dir;
    state.justTriggeredWallWreck = true;
    state.shatteredGlassTimer = 0.95;
    state.hitStopTimer = 0.045;
    state.spinoutTimer = 0.95;
    state.spinoutDir = dir;
    // Grounded violent roll/spin bounce (<= 1.2m height, zero rocket-floating)
    state.hopVel = isBarrelExplosion ? 0.020 : 0.017;
    state.hopHeight = Math.max(state.hopHeight || 0.0, 0.0005);
    state.isAirborne = true;
    state.boostActive = 0.0;
    state.shockwaveTimer = 0.0;
    state.activeNitroTier = 0;
    state.isDrifting = false;
    state.driftAngle = 0.0;
    state.lateralVel = dir * 0.0135;
    state.knockbackLateralVel = 0.0;
    state.speed = Math.max(0.032, (state.speed || 0.08) * 0.30);
    state.carImpactTimer = 0.68;
    state.cameraShake = isBarrelExplosion ? 0.92 : 0.80;
    state.raceHeavyWallImpacts = (state.raceHeavyWallImpacts || 0) + 1;
    state.raceObstacleHitCount = (state.raceObstacleHitCount || 0) + 1;
    if (!state.raceFirstObstacleHitLabel) {
      state.raceFirstObstacleHitLabel = obstacleLabel;
      state.raceFirstObstacleHitSpeedKmh = roundedKmh;
    }
    state.raceMaxWreckSpeedKmh = Math.max(state.raceMaxWreckSpeedKmh || 0, roundedKmh);
    setActionBanner('WRECKED!', '#f43f5e', 1.25);
    return true;
  }

  return {
    world,
    state,
    keys,
    stepPhysics,
    syncPoseFromSpline,
    sampleTrackAtArcLength,
    teleportToSector,
    resetToStart,
    setSplineData,
    setAutopilot,
    setAutoGas: (val) => {
      state.autoGas = Boolean(val);
    },
    getAutoGas: () => Boolean(state.autoGas),
    setActionBanner,
    setTouchKey,
    clearTouchKeys,
    setAnalogSteer,
    setSteeringSensitivity,
    setTotalLaps: (laps) => {
      const clamped = Math.min(5, Math.max(1, Math.round(Number(laps) || 3)));
      state.totalLaps = clamped;
    },
    getTotalLaps: () => Math.max(1, state.totalLaps || 3),
    triggerNitroBoost,
    triggerObstacleWreck,
    setVehicleStats,
    notifyLightsOut,
    onLapComplete: (cb) => {
      onLapCompleteCallback = cb;
    },
    onModeChange: (cb) => {
      onModeChangeCallback = cb;
    },
    onRaceFinish: (cb) => {
      onRaceFinishCallback = cb;
    },
    onRailImpact: (cb) => {
      onRailImpactCallback = cb;
    },
  };
}
