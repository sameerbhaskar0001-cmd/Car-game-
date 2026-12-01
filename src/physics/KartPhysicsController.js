import * as THREE from 'three';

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
  let smoothRacingOffsets = [];
  let smoothRacingFactors = [];
  let rawCurvatures = new Float32Array(0);
  let smoothCurvatures = new Float32Array(0);
  let startFinishIdx = 1;
  let startFinishArc = 0;
  let sectorStartArcs = {};
  let trackCheckpoints = [];
  let playerGridSlot = null;

  function buildSplineTables(nextSplineData) {
    samples = nextSplineData.samples;
    N = samples.length;
    totalLength = nextSplineData.total_length_m || 3.2825;
    trackCheckpoints = Array.isArray(nextSplineData.checkpoints) ? nextSplineData.checkpoints : [];
    // Place player at the back of the 4-car pack (gridSlots[3] = 4th place) so rivals start right ahead!
    playerGridSlot =
      Array.isArray(nextSplineData.gridSlots) && nextSplineData.gridSlots.length > 0
        ? nextSplineData.gridSlots[Math.min(3, nextSplineData.gridSlots.length - 1)]
        : null;

    // Keep smoothPositions 1:1 locked to the GLB centerLine vertices so the car never sinks under
    // hill crests or cuts inside curved road edges!
    smoothPositions = samples.map((s) => new THREE.Vector3().fromArray(s.position));

    smoothTangents = samples.map((s) => new THREE.Vector3().fromArray(s.tangent).normalize());
    smoothNormals = samples.map((s) => new THREE.Vector3().fromArray(s.normal).normalize());
    smoothRights = samples.map((s) => new THREE.Vector3().fromArray(s.right).normalize());
    smoothBanks = samples.map((s) => s.bank_deg || 0);
    smoothHalfWidths = samples.map((s) => s.half_width_m || 0.01705);
    smoothLeftWidths = samples.map((s) => s.left_width_m || s.half_width_m || 0.01705);
    smoothRightWidths = samples.map((s) => s.right_width_m || s.half_width_m || 0.01705);
    sampleHasRailLeft = samples.map((s) => s.has_rail_left !== false);
    sampleHasRailRight = samples.map((s) => s.has_rail_right !== false);
    isCustomDriftGlbTrack = Boolean(samples[0] && samples[0].is_drift_glb);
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
    const _tmpDiff = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const iPrev = (i - 3 + N) % N;
      const iNext = (i + 3) % N;
      _tmpDiff.subVectors(smoothTangents[iNext], smoothTangents[iPrev]);
      rawCurvatures[i] = _tmpDiff.dot(smoothRights[i]) * 8.0;
    }
    for (let i = 0; i < N; i++) {
      let cSum = 0;
      const weights = [1, 2, 3, 2, 1];
      for (let k = -2; k <= 2; k++) {
        cSum += rawCurvatures[(i + k + N) % N] * weights[k + 2];
      }
      smoothCurvatures[i] = cSum / 9.0;
    }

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

    out.position.copy(smoothPositions[i0]).lerp(smoothPositions[i1], alpha);
    out.tangent.copy(smoothTangents[i0]).lerp(smoothTangents[i1], alpha).normalize();
    out.right.copy(smoothRights[i0]).lerp(smoothRights[i1], alpha).normalize();
    out.normal.copy(smoothNormals[i0]).lerp(smoothNormals[i1], alpha).normalize();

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

    out.index = i0;
    out.sector = s0.sector;
    out.bankDeg = bankDeg;
    out.halfWidth = halfWidth;
    out.leftWidth = leftWidth;
    out.rightWidth = rightWidth;
    out.hasRailLeft = sampleHasRailLeft[i0];
    out.hasRailRight = sampleHasRailRight[i0];
    out.racingLineOffset = racingLineOffset;
    out.racingLineSpeedFactor = racingLineSpeedFactor;
    out.signedCurvature = signedCurvature;
    out.slope = out.tangent.y;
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
    headingYaw: 0.0, // World-differential heading yaw relative to track tangent (clamped to [-1.05, +1.05] = ±60°)
    turnRight: 0.0, // +1 for D/Right, -1 for A/Left
    steerSmooth: 0.0, // Progressive smoothed manual steering input
    steerAngle: 0.0, // Front wheel steering angle in radians (+0.45 Left A, -0.45 Right D)
    topSpeedMultiplier: 1.0,
    accelMultiplier: 1.0,
    handlingMultiplier: 1.0,
    steerInput: 0.0,
    autoGas: true, // Asphalt-style TouchDrive Auto-Accelerate (toggleable on HUD)
    isBraking: false,
    isDrifting: false,
    driftDir: 0, // -1 left, +1 right
    driftAngle: 0.0,
    driftChargeTimer: 0.0,
    driftBoostTier: 0, // 0, 1 (Drift), 2 (Super), 3 (Ultra)
    justFiredDriftBoostTier: 0,
    steerHoldTimer: 0.0,
    steerHoldDir: 0,
    driftReleaseGrace: 0.0,
    cornerCleanTimer: 0.0,
    boostCharge: 1.0, // 0.0 to 1.0 (3 tiers)
    boostActive: 0.0, // remaining turbo boost timer
    shockwaveTimer: 0.0, // remaining purple Shockwave Nitro timer
    slipstreamTimer: 0.0, // remaining aerodynamic slipstream draft timer
    actionBanner: null,
    actionBannerColor: '#00f0ff',
    actionBannerTimer: 0.0,
    stuntType: null, // 'barrel' | 'flatspin' | null
    stuntProgress: 0.0,
    stuntRollAngle: 0.0,
    stuntSpinAngle: 0.0,
    driftScore: 0,
    currentDriftPoints: 0,
    driftCombo: 1,
    driftChainTimer: 0.0,
    hopHeight: 0.0,
    hopVel: 0.0,
    rampPitch: 0.0,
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
    wallStuckTimer: 0.0,
    downforceG: 1.0,
    autopilot: false, // Starts 100% in Manual Mode at 0.0 m/s!
    victoryCruise: false, // Celebratory AI cruise after completing 3 laps
    raceClockActive: false, // Starts ticking when F1 5-light countdown turns OFF (or when driving begins)
    countdownLocked: false, // Holds kart at starting grid while 5 F1 red lights count down
    wasCountdownLocked: false,
    launchWindowTimer: 0.0,
    lapCount: 1,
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

  function computeRailZone(latOffset, leftW = 0.02387, rightW = 0.02387) {
    const sideW = latOffset >= 0 ? rightW : leftW;
    const railInset = isCustomDriftGlbTrack ? 0.0011 : 0.0044;
    const curbInset = isCustomDriftGlbTrack ? 0.0024 : 0.0058;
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
    const halfW = newFrame.halfWidth || 0.02387;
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
    const jumpLift = Math.min(0.0110, Math.max(0.0, state.hopHeight || 0.0));

    // 0.00015 matches the beveled asphalt road crown (0.00016) with slight tire contact patch compression
    // so all 4 tires sit grounded directly on the road surface with zero floating gap
    const midBridgeY = (_frontAxlePos.y + _rearAxlePos.y) * 0.5;
    const sagCorrection = (midBridgeY - newFrame.position.y) * 0.45;
    state.position
      .copy(newFrame.position)
      .addScaledVector(newFrame.right, state.lateralOffset)
      .addScaledVector(_wheelbaseNormal, 0.00015 + Math.max(-0.00008, sagCorrection) + jumpLift);

    state.altitudeMm = Math.max(0, state.position.y * 1000.0);

    // Right-handed orthonormal basis locked to the 4-wheel road plane: +X = left, +Y = normal, +Z = tangent
    _rotMat.makeBasis(_left, _wheelbaseNormal, _wheelbaseTangent);
    _baseQuat.setFromRotationMatrix(_rotMat);
    _yawQuat.setFromAxisAngle(_wheelbaseNormal, state.headingYaw);
    state.quaternion.copy(_yawQuat.multiply(_baseQuat));
  }

  // Initialize exact right-handed pose at the Start/Finish gantry before frame 1
  if (playerGridSlot) {
    state.s = playerGridSlot.s;
    state.lateralOffset = playerGridSlot.lateralOffset;
    state.headingYaw = playerGridSlot.headingYaw || 0.0;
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
      state.postLandingGraceTimer = 0.0;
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
    state.turnRight = 0.0;
    state.steerSmooth = 0.0;
    state.steerAngle = 0.0;
    state.steerInput = 0.0;
    state.isBraking = false;
    state.driftAngle = 0.0;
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
    state.wallStuckTimer = 0.0;
    state.angledIntoRail = false;
    state.steeringAway = false;
    state.lastRoadTurnDeg = 0.0;
    state.lastSteerTurnDeg = 0.0;
    state.boostActive = 0.0;
    state.shockwaveTimer = 0.0;
    state.slipstreamTimer = 0.0;
    state.actionBanner = null;
    state.actionBannerTimer = 0.0;
    state.stuntType = null;
    state.stuntProgress = 0.0;
    state.stuntRollAngle = 0.0;
    state.stuntSpinAngle = 0.0;
    state.hopHeight = 0.0;
    state.hopVel = 0.0;
    state.isAirborne = false;
    state.postLandingGraceTimer = 0.0;
    state.rampPitch = 0.0;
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
    state.spinoutTimer = 0.0;
    state.carImpactTimer = 0.0;
    state.cameraShake = 0.0;
    state.pendingImpactCount = 0;
    state.speed = state.autopilot || state.victoryCruise ? 0.187 : 0.0;
    state.prevSpeed = state.speed;
    syncPoseFromSpline();
    state.prevSlopeAngleRad = state.slopeAngleRad;
  }

  function resetToStart() {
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
    state.cornerCleanTimer = 0.0;
    state.railImpactActive = false;
    state.railHitCooldown = 0.0;
    state.postLandingGraceTimer = 0.0;
    state.wallStuckTimer = 0.0;
    state.angledIntoRail = false;
    state.steeringAway = false;
    state.driftScore = 0;
    state.currentDriftPoints = 0;
    state.driftCombo = 1;
    state.driftChainTimer = 0.0;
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

  function clearTouchKeys() {
    touchKeys.forward = false;
    touchKeys.backward = false;
    touchKeys.left = false;
    touchKeys.right = false;
    touchKeys.drift = false;
    syncCombinedKeys();
  }

  function triggerNitroBoost() {
    if (state.countdownLocked || state.raceFinished) return false;
    if (state.boostCharge >= 0.12 || state.boostActive <= 0.1) {
      if (state.autopilot) setAutopilot(false);
      // Check for 2-Stage Purple SHOCKWAVE NITRO (Full bar >= 75% OR double-tapping Nitro while already boosting!)
      const isShockwaveReady =
        state.boostCharge >= 0.75 || (state.boostActive > 0.15 && state.boostCharge >= 0.25);
      if (isShockwaveReady) {
        state.shockwaveTimer = 2.35;
        state.boostActive = Math.max(state.boostActive, 2.35);
        state.boostCharge = Math.max(0.0, state.boostCharge - 0.55);
        // Smooth turbo surge instead of instant velocity teleport (prevents forward/back lunge!)
        const nitroCap = (state.isDrifting ? 0.182 : 0.210) * state.topSpeedMultiplier;
        state.speed = Math.max(state.speed, Math.min(state.speed + 0.018, nitroCap));
        state.cameraShake = Math.max(state.cameraShake || 0.0, 0.28);
      } else {
        const boostDur = Math.max(1.25, state.boostCharge * 1.85);
        state.boostActive = Math.max(state.boostActive, boostDur);
        state.boostCharge = Math.max(0.0, state.boostCharge - 0.30);
        state.speed = Math.max(state.speed, Math.min(state.speed + 0.015, 0.195 * state.topSpeedMultiplier));
      }
      return true;
    }
    return false;
  }

  function setVehicleStats({ topSpeedMultiplier = 1.0, accelMultiplier = 1.0, handlingMultiplier = 1.0 } = {}) {
    state.topSpeedMultiplier = topSpeedMultiplier;
    state.accelMultiplier = accelMultiplier;
    state.handlingMultiplier = handlingMultiplier;
  }

  // Pure Grip & Brake-to-Drift Racing (W/A/S/D or Arrow Keys, Shift/C for Drift, Space/N for Nitro/Shockwave)
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('keydown', (e) => {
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
      } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyC' || code === 'KeyE') {
        kbKeys.drift = true;
        if (state.autopilot) setAutopilot(false);
      } else if (code === 'Space' || code === 'KeyN') {
        triggerNitroBoost();
      } else if (code === 'KeyP') {
        setAutopilot(!state.autopilot);
      } else if (code === 'KeyR') {
        resetToStart();
      }
      syncCombinedKeys();
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') kbKeys.forward = false;
      else if (code === 'KeyS' || code === 'ArrowDown') kbKeys.backward = false;
      else if (code === 'KeyA' || code === 'ArrowLeft') kbKeys.left = false;
      else if (code === 'KeyD' || code === 'ArrowRight') kbKeys.right = false;
      else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyC' || code === 'KeyE') kbKeys.drift = false;
      syncCombinedKeys();
    });

    window.addEventListener('blur', () => {
      kbKeys.forward = false;
      kbKeys.backward = false;
      kbKeys.left = false;
      kbKeys.right = false;
      kbKeys.drift = false;
      clearTouchKeys();
    });
  }

  // -------------------------------------------------------------------------
  // 60FPS PHYSICS STEP
  // -------------------------------------------------------------------------
  function stepPhysics(dt) {
    const clampedDt = Math.min(dt, 0.05);
    const frame = sampleTrackAtArcLength(state.s);
    state.activeKeysStr = computeActiveKeysStr();
    state.signedCurvature = frame.signedCurvature;

    // Calibrated Heavy Supercar Pacing:
    // Commanding normal cruise (~215 km/h) + smooth twin-turbo Nitro surge (~268 km/h) with zero elastic yo-yo!
    const manualMaxSpeed = 0.184 * state.topSpeedMultiplier;
    const boostMaxSpeed = 0.232 * state.topSpeedMultiplier;
    const autopilotCruiseSpeed = 0.152 * state.topSpeedMultiplier;
    // Heavy torque-rich launch & progressive high-gear pull
    const manualAccel = 0.132 * (state.accelMultiplier || 1.0);

    if (state.railHitCooldown > 0) {
      state.railHitCooldown = Math.max(0.0, state.railHitCooldown - clampedDt);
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
        state.boostCharge = Math.min(1.0, state.boostCharge + clampedDt * 0.28);
      } else {
        state.isDrifting = false;
        state.driftDir = 0;
        state.driftAngle = THREE.MathUtils.lerp(state.driftAngle, 0.0, driftAlpha);
      }

      if (frame.sector === 6 && state.boostCharge > 0.45) {
        // Fire gentle turbo boost ONLY on Sector 6 Logitech G915 straightaway in Autopilot
        state.boostActive = 0.45;
        state.boostCharge = Math.max(0.2, state.boostCharge - clampedDt * 0.35);
      }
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
      // Manual Player Control (Asphalt Auto-Gas or Manual Pedal + Brake-to-Drift)
      if (keys.forward || (state.autoGas && !keys.backward && !state.countdownLocked)) {
        throttle += 1.0;
      }
      if (keys.backward) {
        // If steering at speed while tapping Brake, initiate Brake-to-Drift instead of dead-stopping!
        if (Math.abs(state.speed) > 0.065 && (keys.left || keys.right)) {
          throttle = 0.65;
        } else {
          throttle -= 1.0;
        }
      }
      turnRight = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    }

    const manualBrakeToDrift = Boolean(
      !isAiCruise &&
        !state.countdownLocked &&
        Math.abs(state.speed) > 0.055 &&
        ((keys.drift && (turnRight !== 0 || Math.abs(frame.signedCurvature) > 0.14)) ||
          (keys.backward && turnRight !== 0))
    );
    state.isBraking = Boolean(
      !isAiCruise &&
        (keys.backward || (keys.drift && turnRight === 0 && Math.abs(frame.signedCurvature) <= 0.14)) &&
        !manualBrakeToDrift &&
        !state.countdownLocked
    );
    if (state.isBraking && !keys.backward) {
      // Holding DRIFT on a straightaway performs a crisp brake check until steering is pressed
      throttle = -0.55;
    }

    if (state.carImpactTimer > 0) {
      state.carImpactTimer = Math.max(0.0, state.carImpactTimer - clampedDt);
    }
    if (state.shockwaveTimer > 0) {
      state.shockwaveTimer = Math.max(0.0, state.shockwaveTimer - clampedDt);
    }
    if (state.slipstreamTimer > 0) {
      state.slipstreamTimer = Math.max(0.0, state.slipstreamTimer - clampedDt);
    }
    if (state.actionBannerTimer > 0) {
      state.actionBannerTimer = Math.max(0.0, state.actionBannerTimer - clampedDt);
      if (state.actionBannerTimer <= 0) {
        state.actionBanner = null;
      }
    }

    if (state.boostActive > 0) {
      state.boostActive = Math.max(0.0, state.boostActive - clampedDt);
    } else if (!state.isDrifting && state.spinoutTimer <= 0) {
      // Passive ambient trickle charge
      state.boostCharge = Math.min(1.0, state.boostCharge + clampedDt * 0.09);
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
      frame.slope > 0 ? -frame.slope * 0.45 : -frame.slope * 0.35,
      -0.16,
      0.16
    );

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
    } else {
      // Manual mode: Punchy Arcade Acceleration, Realistic Drift Tire-Scrub Slowdown & Option B Mid-Drift Boost Cap
      const dynamicManualTopFactor = THREE.MathUtils.clamp(
        1.0 + slopeSpeedDelta * 0.35,
        0.92,
        1.10
      );
      const shockwaveBonus = state.shockwaveTimer > 0 ? 1.12 : 1.03;
      const slipstreamBonus = state.slipstreamTimer > 0 ? 1.06 : 1.0;
      // Option B (NFS-Style):
      // - Normal drift scrubs ~17.5% speed via lateral tire friction (e.g. 188 km/h -> ~154 km/h) so corners carve cleanly.
      // - Hitting an Accelerator Pad or Nitro while drifting keeps the car in the drift with a controlled mid-drift cap (~206 km/h),
      //   and unleashes full 245-254 km/h speed as soon as you straighten out on corner exit!
      const driftSpeedFactor = state.isDrifting
        ? state.boostActive > 0
          ? 0.805
          : 0.825
        : 1.0;
      const currentManualMaxSpeed =
        (state.boostActive > 0 ? boostMaxSpeed * shockwaveBonus : manualMaxSpeed * slipstreamBonus) *
        dynamicManualTopFactor *
        driftSpeedFactor;
      if (throttle === 0 && state.boostActive <= 0.0) {
        // Heavy momentum coasting friction (feels like 1,500 kg rolling mass, not an instant brake!)
        const coastDecel = (0.065 + Math.abs(state.speed) * 0.28) * clampedDt;
        if (Math.abs(state.speed) <= coastDecel) {
          state.speed = 0.0;
        } else {
          state.speed -= Math.sign(state.speed) * coastDecel;
        }
        if (Math.abs(state.speed) < 0.004) {
          state.speed = 0.0;
        }
      } else {
        const gravitySlopeAccel = -frame.slope * 0.14;
        let engineAccel = 0.0;
        if (throttle > 0 || state.boostActive > 0.0) {
          const effThrottle = Math.max(throttle, state.boostActive > 0 ? 1.0 : 0.0);
          const normSpeed = THREE.MathUtils.clamp(Math.abs(state.speed) / manualMaxSpeed, 0.0, 1.2);

          const lowToMidRamp = THREE.MathUtils.smoothstep(normSpeed, 0.0, 0.45);
          const highEndTaper = THREE.MathUtils.smoothstep(normSpeed, 0.82, 1.08);
          const progressiveCurveFactor = 0.94 + 0.16 * lowToMidRamp - 0.14 * highEndTaper;

          let baseEngine =
            (state.boostActive > 0
              ? state.isDrifting
                ? 0.145
                : 0.215
              : manualAccel * progressiveCurveFactor) * effThrottle;

          // Strong hill-assist torque on inclines so the car climbs hills effortlessly
          if (frame.slope > 0) {
            baseEngine = Math.max(baseEngine, Math.abs(gravitySlopeAccel) + 0.10);
          }

          if (state.speed > currentManualMaxSpeed) {
            // Smooth tire-scrub deceleration when entering a drift (rate 2.25) or aerodynamic post-boost bleed-off (rate 1.15)
            const bleedRate = state.isDrifting ? 2.25 : 1.15;
            state.speed = THREE.MathUtils.lerp(
              state.speed,
              currentManualMaxSpeed,
              1.0 - Math.exp(-bleedRate * clampedDt)
            );
          } else {
            engineAccel = state.speed < -0.008 ? 0.90 * effThrottle : baseEngine;
            state.speed = Math.min(
              currentManualMaxSpeed,
              state.speed + (engineAccel + gravitySlopeAccel) * clampedDt
            );
          }
        } else if (throttle < 0) {
          if (state.speed > 0.012) {
            engineAccel = 1.35 * throttle; // Crisp disc braking
            state.speed = Math.max(0.0, state.speed + (engineAccel + gravitySlopeAccel) * clampedDt);
          } else {
            engineAccel = 0.18 * throttle; // Smooth reverse acceleration
            const maxReverseSpeed = -0.11 * state.topSpeedMultiplier;
            state.speed = Math.max(
              maxReverseSpeed,
              state.speed + (engineAccel + gravitySlopeAccel * 0.5) * clampedDt
            );
          }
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

    // 1. Free-Steering + Natural Curve Inertia + Asphalt Brake-to-Drift Model
    if (state.spinoutTimer > 0) {
      const spinRate = 14.5 * (state.spinoutDir || 1);
      state.headingYaw += spinRate * clampedDt;
      state.lastRoadTurnDeg = 0.0;
      state.lastSteerTurnDeg = (spinRate * clampedDt * 180) / Math.PI;
    } else if (!isAiCruise) {
      if (state.headingYaw > Math.PI || state.headingYaw < -Math.PI) {
        state.headingYaw = THREE.MathUtils.euclideanModulo(state.headingYaw + Math.PI, Math.PI * 2) - Math.PI;
      }
      const prevYaw = state.headingYaw;
      const speedRatio = THREE.MathUtils.clamp(Math.abs(state.speed) / manualMaxSpeed, 0.0, 1.35);
      const isOnStraightaway = Math.abs(frame.signedCurvature) < 0.16;

      const highSpeedFactor = THREE.MathUtils.smoothstep(speedRatio, 0.45, 1.05);
      // Heavy hydraulic supercar steering rack: progressive front-axle bite, zero twitchy RC snap!
      const steerInputRate =
        turnRight !== 0
          ? THREE.MathUtils.lerp(7.6, isOnStraightaway ? 5.8 : 6.8, highSpeedFactor)
          : 9.2;

      state.steerSmooth = THREE.MathUtils.lerp(
        state.steerSmooth,
        turnRight,
        1.0 - Math.exp(-steerInputRate * clampedDt)
      );

      const steerSpeedFactor = THREE.MathUtils.clamp(Math.abs(state.speed) / 0.080, 0.35, 1.0);
      const handlingBoost = state.handlingMultiplier || 1.0;

      // High lateral tire grip during normal cornering (1,500 kg planted supercar, zero ice-slide!)
      const curveInertiaYaw =
        frame.signedCurvature * Math.abs(state.speed) * (state.isDrifting ? 0.20 : 0.075);
      const maxYawLimit = state.isDrifting ? 0.34 : 0.145;
      const steerYawAuthority = state.isDrifting ? 0.25 : 0.135;

      let targetYaw =
        -state.steerSmooth * steerYawAuthority * steerSpeedFactor * handlingBoost +
        curveInertiaYaw;
      targetYaw = THREE.MathUtils.clamp(targetYaw, -maxYawLimit, maxYawLimit);

      // Weighted chassis yaw inertia (feels like real 1,500 kg rotational mass)
      const yawResponseRate =
        (turnRight !== 0 ? 9.6 : 10.8) * handlingBoost;
      const nextYaw = THREE.MathUtils.lerp(
        prevYaw,
        targetYaw,
        1.0 - Math.exp(-yawResponseRate * clampedDt)
      );

      if (Math.abs(nextYaw) <= 0.62) {
        state.headingYaw = THREE.MathUtils.clamp(nextYaw, -maxYawLimit, maxYawLimit);
      } else {
        state.headingYaw = nextYaw;
      }
      state.lastRoadTurnDeg = 0.0;
      state.lastSteerTurnDeg = ((nextYaw - prevYaw) * 180) / Math.PI;
    } else {
      state.lastRoadTurnDeg = 0.0;
      state.lastSteerTurnDeg = 0.0;
    }

    state.turnRight = turnRight;
    state.steerAngle = -(isAiCruise ? turnRight : state.steerSmooth) * 0.44;
    state.steerInput = THREE.MathUtils.lerp(
      state.steerInput,
      turnRight,
      1.0 - Math.exp(-11.5 * clampedDt)
    );

    if (!isAiCruise) {
      // HIGH-GRIP HEAVY SUPERCAR + INTENTIONAL CONTROLLED DRIFT:
      // Normal steering carves corners planted on the asphalt with heavy progressive bite.
      // Drifting engages on Brake/Drift while turning OR sustained deep hard cornering in tight curves.
      const speedFastEnough = state.speed > manualMaxSpeed * 0.45;
      const absCurv = Math.abs(frame.signedCurvature);
      const inCurve = absCurv > 0.22;
      const inSharpCurve = absCurv > 0.35;

      if (turnRight !== 0 && speedFastEnough && !state.countdownLocked && !state.raceFinished) {
        if (Math.sign(turnRight) === state.steerHoldDir) {
          state.steerHoldTimer = Math.min(2.0, (state.steerHoldTimer || 0.0) + clampedDt);
        } else {
          state.steerHoldDir = Math.sign(turnRight);
          state.steerHoldTimer = clampedDt;
        }
      } else {
        state.steerHoldTimer = 0.0;
        state.steerHoldDir = 0;
      }

      // Manual Grip-to-Drift Discipline:
      // Normal steering NEVER auto-snaps into a drift — tires stay 100% glued in grip!
      // Drifting engages strictly on player-initiated Brake/Drift while steering.
      const steerAutoTrigger = false;

      // Immediately release drift on straightaways ONLY when BOTH Brake/Drift AND steering are released
      const holdingDriftButton = Boolean(keys.drift || keys.backward);
      const onStraightawayCentered =
        !inCurve && turnRight === 0 && !holdingDriftButton;

      const continueExistingDrift =
        state.isDrifting &&
        state.speed > manualMaxSpeed * 0.36 &&
        !onStraightawayCentered &&
        (turnRight === state.driftDir ||
          manualBrakeToDrift ||
          (holdingDriftButton && turnRight !== -state.driftDir) ||
          (inCurve && turnRight === 0 && (state.driftReleaseGrace || 0.0) > 0.0) ||
          (turnRight === -state.driftDir && (state.driftReleaseGrace || 0.0) > 0.06));

      const wantsDrift = Boolean(
        !state.countdownLocked &&
          !state.raceFinished &&
          speedFastEnough &&
          (manualBrakeToDrift || steerAutoTrigger || continueExistingDrift)
      );

      state.isBraking = Boolean(
        !state.countdownLocked &&
          !state.raceFinished &&
          (keys.backward || keys.drift) &&
          state.speed > 0.015
      );

      if (wantsDrift) {
        if (!state.isDrifting) {
          state.isDrifting = true;
          state.justStartedDrift = true;
          state.driftDir =
            Math.sign(turnRight) ||
            Math.sign(frame.signedCurvature) ||
            Math.sign(state.steerInput) ||
            1;
          state.driftReleaseGrace = inCurve ? 0.22 : 0.12;
          if ((state.driftChainTimer || 0.0) > 0.0) {
            state.driftCombo = Math.min(5, (state.driftCombo || 1) + 1);
          } else {
            state.driftCombo = 1;
          }
          state.currentDriftPoints = 0;
        } else if (
          turnRight === state.driftDir ||
          manualBrakeToDrift ||
          (holdingDriftButton && turnRight === 0)
        ) {
          state.driftReleaseGrace = inCurve ? 0.22 : 0.14;
        } else {
          // Drain grace rapidly when centered without Brake button or when counter-steering opposite
          const drainRate = turnRight === -state.driftDir ? 2.4 : inCurve ? 1.25 : 3.2;
          state.driftReleaseGrace = Math.max(
            0.0,
            (state.driftReleaseGrace || 0.0) - clampedDt * drainRate
          );
        }
        state.driftChainTimer = 2.4;

        // Smooth 3-tier Drift Charge + juicy Nitro generation
        const pushingIntoDrift = turnRight === state.driftDir || manualBrakeToDrift;
        const counterFeather = turnRight === -state.driftDir;
        const chargeRate = pushingIntoDrift ? 0.88 : 0.52;
        state.driftChargeTimer = Math.min(
          1.0,
          (state.driftChargeTimer || 0.0) + clampedDt * chargeRate
        );
        state.driftBoostTier =
          state.driftChargeTimer >= 0.92
            ? 3
            : state.driftChargeTimer >= 0.58
              ? 2
              : state.driftChargeTimer >= 0.25
                ? 1
                : 0;
        state.boostCharge = Math.min(1.0, state.boostCharge + clampedDt * 0.58);

        // Bold Asphalt 9 rear slip angle (23–28.5 deg so the side profile & smoking rear tires are clearly visible!)
        const tierAngleBonus =
          state.driftBoostTier === 3 ? 0.09 : state.driftBoostTier === 2 ? 0.06 : 0.03;
        const baseMagnitude = manualBrakeToDrift
          ? 0.41
          : pushingIntoDrift
            ? 0.37
            : counterFeather
              ? 0.20
              : 0.29;
        const targetMagnitude = Math.min(0.50, baseMagnitude + tierAngleBonus);
        const targetSlipAngle = -state.driftDir * targetMagnitude;
        state.driftAngle = THREE.MathUtils.lerp(
          state.driftAngle,
          targetSlipAngle,
          1.0 - Math.exp(-9.2 * clampedDt)
        );

        // Live Drift Score Accrual (scaled by speed, slip angle, drift tier, and chain combo)
        const speedFactor = THREE.MathUtils.clamp(state.speed / Math.max(0.08, manualMaxSpeed), 0.35, 1.45);
        const tierMult = 1.0 + (state.driftBoostTier || 0) * 0.35;
        const comboMult = state.driftCombo || 1;
        const ptsDelta = clampedDt * 380.0 * speedFactor * tierMult * comboMult;
        state.currentDriftPoints = (state.currentDriftPoints || 0) + ptsDelta;
        state.driftScore = Math.round((state.driftScore || 0) + ptsDelta);
      } else {
        if (state.isDrifting && state.speed > 0.055) {
          const charge = state.driftChargeTimer || 0.0;
          const comboMult = state.driftCombo || 1;
          if (charge >= 0.92) {
            // Tier 3 — ULTRA DRIFT SURGE on corner exit (smooth progressive acceleration, zero banner spam)
            state.boostActive = Math.max(state.boostActive, 1.45);
            state.shockwaveTimer = Math.max(state.shockwaveTimer || 0.0, 0.55);
            state.speed = Math.max(state.speed, Math.min(state.speed + 0.022, manualMaxSpeed * 1.14));
            state.boostCharge = Math.min(1.0, state.boostCharge + 0.24);
            state.cameraShake = Math.max(state.cameraShake || 0.0, 0.22);
            state.justFiredDriftBoostTier = 3;
            state.driftScore = Math.round((state.driftScore || 0) + 350 * comboMult);
          } else if (charge >= 0.58) {
            // Tier 2 — SUPER DRIFT BOOST on corner exit
            state.boostActive = Math.max(state.boostActive, 1.10);
            state.speed = Math.max(state.speed, Math.min(state.speed + 0.017, manualMaxSpeed * 1.09));
            state.boostCharge = Math.min(1.0, state.boostCharge + 0.14);
            state.cameraShake = Math.max(state.cameraShake || 0.0, 0.16);
            state.justFiredDriftBoostTier = 2;
            state.driftScore = Math.round((state.driftScore || 0) + 200 * comboMult);
          } else if (charge >= 0.25) {
            // Tier 1 — MINI DRIFT BOOST on corner exit
            state.boostActive = Math.max(state.boostActive, 0.78);
            state.speed = Math.max(state.speed, Math.min(state.speed + 0.012, manualMaxSpeed * 1.04));
            state.cameraShake = Math.max(state.cameraShake || 0.0, 0.10);
            state.justFiredDriftBoostTier = 1;
            state.driftScore = Math.round((state.driftScore || 0) + 100 * comboMult);
          }
        }
        state.isDrifting = false;
        state.driftDir = 0;
        state.driftBoostTier = 0;
        state.driftReleaseGrace = 0.0;
        state.driftChargeTimer = 0.0;
        state.currentDriftPoints = 0;
        if ((state.driftChainTimer || 0.0) > 0.0) {
          state.driftChainTimer = Math.max(0.0, state.driftChainTimer - clampedDt);
          if (state.driftChainTimer <= 0.0) {
            state.driftCombo = 1;
          }
        }
        state.driftAngle = THREE.MathUtils.lerp(
          state.driftAngle,
          0.0,
          1.0 - Math.exp(-15.5 * clampedDt)
        );
        if (Math.abs(state.driftAngle) < 0.008) {
          state.driftAngle = 0.0;
        }
      }

      // Clean Apex Reward: smoothly feeds Nitro charge on clean corner exits WITHOUT hijacking speed!
      // (Removing silent boostActive=0.65 completely eliminates the surprise 180 <-> 260 km/h speed yo-yo!)
      const cleanHalfW = frame.halfWidth || 0.02387;
      if (
        state.railImpactActive ||
        state.speed <= 0.08 ||
        Math.abs(state.lateralOffset) >= cleanHalfW - 0.0018
      ) {
        state.cornerCleanTimer = 0.0;
      } else if (
        Math.abs(frame.signedCurvature) > 0.22 &&
        state.speed > 0.11 &&
        Math.abs(state.lateralOffset) < cleanHalfW - 0.0024 &&
        !state.railImpactActive
      ) {
        state.cornerCleanTimer += clampedDt;
      } else if (Math.abs(frame.signedCurvature) < 0.18) {
        if (state.cornerCleanTimer >= 0.35 && throttle > 0) {
          state.boostCharge = Math.min(1.0, (state.boostCharge || 0.0) + 0.10);
          state.cornerCleanTimer = 0.0;
        } else {
          state.cornerCleanTimer = Math.max(0.0, state.cornerCleanTimer - clampedDt * 2.0);
        }
      }
    }

    // 2. Direct Nose + Smart Corner-Tracking Drift Vector (Wider, Effortless Sweeping Control!)
    let lateralDot = 0.0;
    const halfW = frame.halfWidth || 0.02387;
    const rawSideLimit =
      state.lateralOffset >= 0
        ? (frame.rightWidth || halfW)
        : (frame.leftWidth || halfW);
    const sideHasPhysicalRail =
      state.lateralOffset >= 0
        ? frame.hasRailRight !== false
        : frame.hasRailLeft !== false;
    // On custom Drift GLB tracks, leftWidth/rightWidth is ALREADY measured to the exact outer asphalt edge / guardrail minus car half-width!
    const railInset = isCustomDriftGlbTrack ? 0.0011 : 0.0044;
    const curbInset = isCustomDriftGlbTrack ? 0.0024 : 0.0058;
    const curbStartLat = Math.max(0.0040, rawSideLimit - curbInset);
    const railLimitLat = Math.max(0.0055, rawSideLimit - railInset);

    if ((state.postLandingGraceTimer || 0) > 0) {
      state.postLandingGraceTimer = Math.max(0.0, state.postLandingGraceTimer - clampedDt);
    }

    if (isAiCruise) {
      lateralDot =
        state.speed * (-Math.sin(state.headingYaw)) +
        turnRight * 0.024 * (0.35 + 0.65 * Math.min(1.0, Math.abs(state.speed) / 0.10));
    } else {
      const handlingBoost = state.handlingMultiplier || 1.0;
      // Planted Michelin-slick lateral tire grip during normal cornering; progressive controlled slide in drift
      const centrifugalPull =
        -Math.tanh(frame.signedCurvature * 0.32) * Math.abs(state.speed) * (state.isDrifting ? 0.012 : 0.0042);
      const driftCarveControl = state.isDrifting
        ? state.steerSmooth * Math.abs(state.speed) * 0.048 * handlingBoost
        : 0.0;
      const noseFactor = state.isDrifting ? 0.68 : 1.08;
      lateralDot =
        state.speed * (-Math.sin(state.headingYaw)) * noseFactor * handlingBoost +
        state.steerSmooth * state.speed * (state.isDrifting ? 0.078 : 0.128) * handlingBoost +
        driftCarveControl +
        centrifugalPull;

      // Smart Outer-Edge Drift Cushion: lets you skim the outer edge in long heroic slides without bonking the wall!
      if (state.isDrifting && Math.abs(state.lateralOffset) > curbStartLat - 0.0014) {
        const edgeSign = Math.sign(state.lateralOffset) || 1;
        if (lateralDot * edgeSign > 0) {
          const edgeRatio = THREE.MathUtils.clamp(
            (Math.abs(state.lateralOffset) - (curbStartLat - 0.0014)) / 0.0024,
            0.0,
            1.0
          );
          lateralDot *= 1.0 - edgeRatio * 0.72;
        }
      }
    }
    // Apply & decay any elastic bumper-to-bumper lateral knockback impulse from AI rival collisions
    if (state.knockbackLateralVel) {
      lateralDot += state.knockbackLateralVel;
      state.knockbackLateralVel *= Math.exp(-9.5 * clampedDt);
      if (Math.abs(state.knockbackLateralVel) < 0.0004) {
        state.knockbackLateralVel = 0.0;
      }
    }

    // While airborne after hitting a ramp, gently dampen lateral velocity and auto-guide
    // lateralOffset smoothly toward the safe inner 60% of the track so the car ALWAYS lands cleanly on asphalt.
    if (state.isAirborne || (state.hopHeight || 0) > 0.00025 || state.onRampSurface) {
      lateralDot *= 0.25;
      state.headingYaw = THREE.MathUtils.lerp(
        state.headingYaw,
        0.0,
        1.0 - Math.exp(-6.5 * clampedDt)
      );
      const safeInnerLimit = halfW * 0.52; // Strictly within the safe inner 60% of the track
      const targetSafeLat = THREE.MathUtils.clamp(
        state.lateralOffset * 0.45,
        -safeInnerLimit,
        safeInnerLimit
      );
      state.lateralOffset = THREE.MathUtils.lerp(
        state.lateralOffset,
        targetSafeLat,
        1.0 - Math.exp(-5.2 * clampedDt)
      );
    }

    // Weighted Lateral Tire Grip Inertia (1,500 kg supercar mass builds lateral bite progressively
    // instead of darting sideways like a weightless toy!)
    const lateralInertiaRate = isAiCruise ? 14.0 : state.isDrifting ? 5.6 : 10.5;
    state.lateralVel = THREE.MathUtils.lerp(
      state.lateralVel || 0.0,
      lateralDot,
      1.0 - Math.exp(-lateralInertiaRate * clampedDt)
    );
    state.lateralOffset += state.lateralVel * clampedDt;

    if (state.isAirborne || (state.hopHeight || 0) > 0.00025) {
      const maxAirLat = halfW * 0.58;
      state.lateralOffset = THREE.MathUtils.clamp(state.lateralOffset, -maxAirLat, maxAirLat);
    }

    // 3. Forgiving FIA Curbs & Smooth Arcade Guardrail Wall-Gliding (Full Expanded Asphalt Width)
    state.curbRumble = 0.0;
    const absLat = Math.abs(state.lateralOffset);
    const signLatCurrent = Math.sign(state.lateralOffset) || 1;
    state.angledIntoRail =
      absLat >= curbStartLat + 0.0006 &&
      ((signLatCurrent > 0 && state.headingYaw < -0.05) ||
        (signLatCurrent < 0 && state.headingYaw > 0.05));
    state.steeringAway =
      absLat >= curbStartLat &&
      ((signLatCurrent > 0 && turnRight < 0) || (signLatCurrent < 0 && turnRight > 0));

    if (absLat < railLimitLat - 0.0006) {
      state.railImpactActive = false;
    }

    const inLandingGrace =
      state.isAirborne ||
      (state.hopHeight || 0) > 0.00025 ||
      (state.postLandingGraceTimer || 0) > 0;

    if (absLat >= curbStartLat && absLat < railLimitLat) {
      // Stage 1 — Red/White FIA Curbs / Shoulder: tactile rumble feedback with ZERO speed penalty!
      state.curbRumble = inLandingGrace
        ? 0.0
        : THREE.MathUtils.clamp(
            (absLat - curbStartLat) / Math.max(0.0005, railLimitLat - curbStartLat),
            0.0,
            1.0
          );
    } else if (absLat >= railLimitLat) {
      const signLat = Math.sign(state.lateralOffset) || 1;
      if (inLandingGrace) {
        // 0.5s post-landing wall-collision grace/soft-bounce window:
        // Never trigger crash sound, sparks, or speed drop after landing from a ramp!
        state.railImpactActive = false;
        state.curbRumble = 0.0;
        state.lateralOffset = signLat * (curbStartLat - 0.0004);
        state.lateralVel = -signLat * 0.004;
        state.headingYaw = THREE.MathUtils.lerp(
          state.headingYaw,
          0.0,
          1.0 - Math.exp(-16.0 * clampedDt)
        );
      } else {
        // Stage 2 — Guardrail Wall Gliding or Grass Shoulder Boundary
        state.curbRumble = 1.0;

        if (!isAiCruise) {
          const steeringAway =
            (signLat > 0 && turnRight < 0) || (signLat < 0 && turnRight > 0);
          // Only trigger loud metallic rail impact if there is an actual physical guardrail on this side
          // AND the car hits it with genuine outward lateral speed / angle (never on parallel road driving!)
          const outwardAngle = signLat > 0 ? -state.headingYaw : state.headingYaw;
          const genuineRailHit =
            sideHasPhysicalRail &&
            (outwardAngle > 0.095 || Math.abs(state.lateralVel || 0) > 0.0085) &&
            Math.abs(state.speed) > 0.045;

          if (!state.railImpactActive && state.railHitCooldown <= 0.0 && genuineRailHit) {
            state.railImpactActive = true;
            state.railHitCooldown = 0.85;

            // Ultra-forgiving guardrail graze: sparks & scrapes while preserving 98.8% forward speed!
            state.lateralOffset = signLat * (railLimitLat - 0.0005);
            state.lateralVel = -signLat * 0.005;
            state.speed *= 0.988;
            state.headingYaw *= 0.35;

            _impactPos
              .copy(frame.position)
              .addScaledVector(frame.right, signLat * railLimitLat)
              .addScaledVector(frame.normal, 0.0018);
            _impactNormal
              .copy(frame.right)
              .multiplyScalar(-signLat)
              .addScaledVector(frame.normal, 0.35)
              .normalize();
            const hitSeverity = THREE.MathUtils.clamp(
              (Math.abs(state.speed) / 0.165) * THREE.MathUtils.clamp(outwardAngle * 2.8, 0.4, 1.0),
              0.32,
              0.92
            );
            if (state.pendingImpactCount < state.pendingImpacts.length) {
              const slot = state.pendingImpacts[state.pendingImpactCount++];
              slot.pos.copy(_impactPos);
              slot.normal.copy(_impactNormal);
              slot.severity = hitSeverity;
            }
            if (onRailImpactCallback) {
              onRailImpactCallback(hitSeverity, _impactPos, _impactNormal);
            }
          } else {
            state.lateralOffset = signLat * (railLimitLat - 0.0004);
            if (state.lateralVel * signLat > 0) {
              state.lateralVel = 0.0;
            }
          }

          if (steeringAway) {
            state.railImpactActive = false;
            state.headingYaw = signLat * 0.08;
            state.lateralOffset = signLat * (curbStartLat + 0.0004);
            state.wallStuckTimer = 0.0;
          } else {
            // Smoothly align car nose parallel to the guardrail so it glides cleanly along the wall
            state.headingYaw = THREE.MathUtils.lerp(
              state.headingYaw,
              0.0,
              1.0 - Math.exp(-20.0 * clampedDt)
            );
          }
        } else {
          state.lateralOffset = signLat * (railLimitLat - 0.0005);
          state.lateralVel = 0.0;
        }
      }
    } else {
      state.wallStuckTimer = 0.0;
    }

    // Advance arc-length s along periodic loop projected by cos(headingYaw) and inside-apex racing line factor
    const prevS = state.s;
    const forwardProjection =
      isAiCruise || state.spinoutTimer > 0
        ? 0.88
        : Math.max(0.78, Math.cos(state.headingYaw));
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

      // Reliable finish-line crossing detection:
      // Checks forward arc-crossing across startFinishArc once the car has passed sequential checkpoints
      // and driven at least 65% of a lap OR if net lap distance traveled reaches 100% of totalLength.
      if (state.speed > 0 && state.currentLapTime > 3.0) {
        const distBefore =
          ((startFinishArc - prevS) % totalLength + totalLength) % totalLength;
        const minCheckpointsRequired =
          trackCheckpoints.length > 0 ? Math.max(1, Math.floor(trackCheckpoints.length * 0.5)) : 0;
        const checkpointsOk = (state.checkpointsPassedCount || 0) >= minCheckpointsRequired;
        const crossedFinishLine =
          distBefore > 0 &&
          distBefore <= Math.max(ds * 2.5, 0.045) &&
          state.lapDistanceTraveled >= totalLength * 0.65 &&
          checkpointsOk;
        const completedFullLoopDistance = state.lapDistanceTraveled >= totalLength * 0.995;

        if (crossedFinishLine || completedFullLoopDistance) {
          state.lapDistanceTraveled = 0.0;
          state.checkpointsPassedCount = 1;
          state.nextCheckpointIdx = trackCheckpoints.length > 1 ? 1 : 0;
          state.lastLapTime = state.currentLapTime;
          if (state.bestLapTime === null || state.lastLapTime < state.bestLapTime) {
            state.bestLapTime = state.lastLapTime;
          }
          state.lapTimes.push(state.lastLapTime);
          state.currentLapTime = 0.0;

          if (state.lapCount < 3) {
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
            // 3 Laps Completed (~45-70s full match) -> Trigger Cinematic Victory Finish Roll-Out!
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
                3,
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

    // Vertical hop suspension, dynamic Jump Ramp Air Pitch & 360° Mid-Air Stunts
    const wasAirborne = Boolean(state.isAirborne);
    if ((state.landingCompression || 0.0) > 0.0) {
      state.landingCompression = Math.max(0.0, state.landingCompression - clampedDt * 3.8);
    }

    if (state.hopHeight > 0 || state.hopVel !== 0) {
      state.hopHeight = Math.min(0.025, state.hopHeight + state.hopVel * clampedDt);
      state.hopVel -= 0.135 * clampedDt;
      if (state.onRampSurface && state.hopHeight < (state.rampSurfaceHeight || 0)) {
        state.hopHeight = state.rampSurfaceHeight || 0;
      }
      state.isAirborne = !state.onRampSurface && state.hopHeight > 0.00035;
      if (state.isAirborne) {
        state.maxAirborneHeight = Math.max(state.maxAirborneHeight || 0.0, state.hopHeight);
      }

      // Smoothly pitch chassis nose upward during ascent and level out cleanly before touchdown
      const targetAirPitch = state.onRampSurface
        ? -0.15
        : state.hopVel >= 0
          ? THREE.MathUtils.clamp(-state.hopVel * 3.2, -0.18, -0.02)
          : state.hopHeight < 0.0012
            ? 0.0
            : THREE.MathUtils.clamp(-state.hopVel * 1.6, 0.0, 0.07);
      state.rampPitch = THREE.MathUtils.lerp(
        state.rampPitch || 0.0,
        targetAirPitch,
        Math.min(1, clampedDt * 15)
      );

      if (state.stuntType) {
        // Complete the full 360° rotation by ~82% of flight time so the final descent & touchdown are 100% flat & level!
        state.stuntProgress = Math.min(1.0, (state.stuntProgress || 0.0) + clampedDt * 1.38);
        const p = state.stuntProgress;
        const easedStunt =
          p >= 0.995
            ? 0.0
            : p < 0.5
              ? 2.0 * p * p
              : 1.0 - Math.pow(-2.0 * p + 2.0, 2.0) / 2.0;
        if (state.stuntType === 'barrel') {
          state.stuntRollAngle = easedStunt * Math.PI * 2.0;
          state.stuntSpinAngle = 0.0;
        } else if (state.stuntType === 'flatspin') {
          state.stuntSpinAngle = easedStunt * Math.PI * 2.0;
          state.stuntRollAngle = 0.0;
        }
      }

      if (state.hopHeight <= 0) {
        const hadStunt = Boolean(state.stuntType) || (state.maxAirborneHeight || 0.0) > 0.0045;
        state.hopHeight = 0;
        state.hopVel = 0;
        state.rampPitch = 0.08; // Brief nose-down squat on touchdown
        state.isAirborne = false;
        state.stuntType = null;
        state.stuntProgress = 0.0;
        state.stuntRollAngle = 0.0;
        state.stuntSpinAngle = 0.0;
        if (wasAirborne) {
          // Trigger Landing Juice: 0.55s post-landing wall grace window + suspension compression bounce + tire dust/spark burst!
          state.postLandingGraceTimer = 0.55;
          state.landingCompression = 1.0;
          state.carImpactTimer = Math.max(state.carImpactTimer || 0.0, 0.28);
          state.justLanded = true;
          state.justLandedStunt = hadStunt;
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
            slot.severity = hadStunt ? 0.98 : 0.82;
          }
        }
      }
    } else if (state.onRampSurface) {
      state.hopHeight = state.rampSurfaceHeight || 0;
      state.isAirborne = false;
      state.rampPitch = THREE.MathUtils.lerp(
        state.rampPitch || 0.0,
        -0.18,
        Math.min(1, clampedDt * 16)
      );
    } else {
      state.isAirborne = false;
      state.stuntType = null;
      state.stuntProgress = 0.0;
      state.stuntRollAngle = 0.0;
      state.stuntSpinAngle = 0.0;
      state.rampPitch = THREE.MathUtils.lerp(
        state.rampPitch || 0.0,
        0.0,
        Math.min(1, clampedDt * 14)
      );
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
      1.0 - Math.exp(-18.0 * clampedDt)
    );

    const deltaSlopeRate = THREE.MathUtils.clamp(
      ((state.slopeAngleRad || 0.0) - prevSlopeRad) / Math.max(0.004, clampedDt),
      -3.5,
      3.5
    );
    state.prevSlopeAngleRad = state.slopeAngleRad || 0.0;

    const speedNorm = THREE.MathUtils.clamp(Math.abs(state.speed) / Math.max(0.08, manualMaxSpeed), 0.0, 1.35);
    const boostSquatBonus =
      (state.shockwaveTimer || 0) > 0 ? -0.018 : (state.boostActive || 0) > 0 ? -0.013 : 0.0;
    const brakeDiveBonus = state.isBraking && state.speed > 0.015 ? 0.024 : 0.0;
    const throttleSquatTarget =
      !state.countdownLocked && throttle > 0 && state.speed > 0.004
        ? -0.009 * Math.min(1.15, 0.40 + Math.max(0.0, state.longitudinalAccel) * 1.8)
        : 0.0;
    const slopeBumpPitch = THREE.MathUtils.clamp(-deltaSlopeRate * 0.007, -0.014, 0.014);

    // Stiff sports-suspension longitudinal pitch (~1.8–2.2 deg weighty squat/dive)
    const targetSuspPitch = THREE.MathUtils.clamp(
      throttleSquatTarget + boostSquatBonus + brakeDiveBonus + slopeBumpPitch,
      -0.032,
      0.038
    );

    // Critically damped heavy GT pitch spring (zero oscillation)
    const pitchK = 240.0;
    const pitchD = 32.0;
    const pitchForce = (targetSuspPitch - (state.suspPitch || 0.0)) * pitchK - (state.suspPitchVel || 0.0) * pitchD;
    state.suspPitchVel = (state.suspPitchVel || 0.0) + pitchForce * clampedDt;
    state.suspPitch = THREE.MathUtils.clamp(
      (state.suspPitch || 0.0) + state.suspPitchVel * clampedDt,
      -0.040,
      0.042
    );
    state.terrainPitch = state.suspPitch;

    // Planted GT lateral body roll (~2.4°–3.0° / 0.042–0.052 rad max — weighty & synchronized with camera bank!)
    const corneringLatG =
      (state.steerSmooth || 0.0) * (0.35 + 0.65 * speedNorm) * 0.038 +
      (state.driftAngle || 0.0) * 0.036 -
      THREE.MathUtils.clamp(frame.signedCurvature * speedNorm * 0.014, -0.016, 0.016);
    state.lateralG = corneringLatG;
    const targetSuspRoll = THREE.MathUtils.clamp(corneringLatG, -0.048, 0.048);

    const rollK = 250.0;
    const rollD = 32.0;
    const rollForce = (targetSuspRoll - (state.suspRoll || 0.0)) * rollK - (state.suspRollVel || 0.0) * rollD;
    state.suspRollVel = (state.suspRollVel || 0.0) + rollForce * clampedDt;
    state.suspRoll = THREE.MathUtils.clamp(
      (state.suspRoll || 0.0) + state.suspRollVel * clampedDt,
      -0.052,
      0.052
    );

    // Dead-solid vertical suspension heave (removed artificial sinusoidal roadMicroWave bobbing!
    // Responds strictly to real elevation crests/dips and curb shoulder rumble)
    const gradeCompressionY = THREE.MathUtils.clamp(-deltaSlopeRate * 0.00012, -0.00024, 0.00024);
    const targetSuspHeave = gradeCompressionY + (state.rumbleLift || 0.0) * 0.65;

    const heaveK = 290.0;
    const heaveD = 34.0;
    const heaveForce =
      (targetSuspHeave - (state.suspHeave || 0.0)) * heaveK - (state.suspHeaveVel || 0.0) * heaveD;
    state.suspHeaveVel = (state.suspHeaveVel || 0.0) + heaveForce * clampedDt;
    state.suspHeave = THREE.MathUtils.clamp(
      (state.suspHeave || 0.0) + state.suspHeaveVel * clampedDt,
      -0.00036,
      0.00036
    );

    return state;
  }

  function setSplineData(newSplineData) {
    if (!newSplineData || !Array.isArray(newSplineData.samples)) return;
    buildSplineTables(newSplineData);
    clearTouchKeys();
    resetToStart();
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
    triggerNitroBoost,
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
