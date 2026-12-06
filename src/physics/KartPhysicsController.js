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
    out.racingLineOffset = racingLineOffset;
    out.racingLineSpeedFactor = racingLineSpeedFactor;
    out.signedCurvature = signedCurvature;
    out.geomCurvature = geomCurvature;
    out.slope = out.tangent.y;
    out.hasDirtShoulder =
      !isCustomDriftGlbTrack &&
      !s0.isTunnel &&
      (s0.viaductFactor || 0) < 0.05 &&
      (s0.bridgeValleyFactor || 0) < 0.05 &&
      s0.landmarkZone !== 'tunnel' &&
      s0.landmarkZone !== 'viaduct' &&
      s0.landmarkZone !== 'bridge';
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
    autoGas: true, // Asphalt-style TouchDrive Auto-Accelerate (toggleable on HUD)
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
    cornerCleanTimer: 0.0,
    boostCharge: 1.0, // 0.0 to 1.0 (4 segments of 0.25 each)
    boostActive: 0.0, // remaining standard turbo boost timer
    shockwaveTimer: 0.0, // remaining 4X Mega Overdrive timer
    justTriggeredOverdrive: false, // one-frame pulse for Sonic Boom shockwave ring
    wallScrapeSparkTimer: 0.0, // continuous metallic wall-scrape spark cadence
    slipstreamTimer: 0.0, // remaining aerodynamic slipstream draft timer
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

  function computeRailZone(latOffset, leftW = 0.03049, rightW = 0.03049) {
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
    const halfW = newFrame.halfWidth || 0.03049;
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
    // Uncapped Mega-Air vertical clearance (supports 9m-14m+ jumps smoothly above the road spline)
    const jumpLift = Math.min(0.060, Math.max(0.0, state.hopHeight || 0.0));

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
    state.boostActive = 0.0;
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

  function triggerNitroBoost() {
    if (state.countdownLocked || state.raceFinished) return false;
    // 4-Segment Nitro Gauge: each segment is 0.25 (25% of 1.0 full bar)
    if (state.boostCharge >= 0.245) {
      if (state.autopilot) setAutopilot(false);
      const nitroPowerMult = state.nitroPowerMultiplier || 1.0;
      const nitroDurMult = state.nitroDurationMultiplier || 1.0;

      // Check if all 4/4 segments are filled -> Trigger 4X MEGA OVERDRIVE!
      const isMegaOverdriveReady = state.boostCharge >= 0.99;
      if (isMegaOverdriveReady) {
        state.raceNitroCount = (state.raceNitroCount || 0) + 1;
        state.raceShockwaveCount = (state.raceShockwaveCount || 0) + 1;
        state.justTriggeredOverdrive = true;
        const overdriveDur = 2.85 * nitroDurMult;
        state.shockwaveTimer = overdriveDur;
        state.boostActive = Math.max(state.boostActive, overdriveDur);
        state.boostCharge = 0.0; // Consume all 4/4 segments for 4X Mega Overdrive

        const overdriveCap =
          (state.isAirborne ? 0.305 : state.isDrifting ? 0.198 : 0.242) *
          state.topSpeedMultiplier *
          nitroPowerMult;
        const instantKick = (state.isAirborne ? 0.052 : 0.030) * nitroPowerMult;
        state.speed = Math.max(
          state.speed,
          Math.min(state.speed + instantKick, overdriveCap)
        );
        // Mid-Air Overdrive Propulsion: extra forward air-thrust & subtle aerodynamic glide lift
        if (state.isAirborne) {
          state.hopVel = Math.max(state.hopVel + 0.018, 0.020);
        }
        state.cameraShake = Math.max(state.cameraShake || 0.0, 0.38);
      } else {
        // 1 to 3 segments available -> Consume filled segments (1, 2, or 3) for standard cyan-blue Nitro boost
        const filledSegments = Math.min(
          3,
          Math.max(1, Math.floor((state.boostCharge + 0.005) / 0.25))
        );
        state.raceNitroCount = (state.raceNitroCount || 0) + 1;
        const boostDur = (0.75 + filledSegments * 0.50) * nitroDurMult;
        state.boostActive = Math.max(state.boostActive, boostDur);
        state.boostCharge = Math.max(0.0, state.boostCharge - filledSegments * 0.25);

        const stdNitroCap =
          ((state.isAirborne ? 0.252 : 0.196) + filledSegments * 0.009) *
          state.topSpeedMultiplier *
          nitroPowerMult;
        const instantKick =
          ((state.isAirborne ? 0.030 : 0.014) + filledSegments * 0.004) * nitroPowerMult;
        state.speed = Math.max(
          state.speed,
          Math.min(state.speed + instantKick, stdNitroCap)
        );
        // Mid-Air Nitro Propulsion: firing Nitro while airborne extends jump distance by ~35-45%
        if (state.isAirborne) {
          state.hopVel = Math.max(state.hopVel + 0.012, 0.012);
        }
      }
      return true;
    }
    return false;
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

    const manualMaxSpeed = Number((0.184 * state.topSpeedMultiplier).toFixed(5));
    const topSpeedKmh = Number((manualMaxSpeed * 1168.478).toFixed(1));
    const manualAccel = Number((0.132 * state.accelMultiplier).toFixed(5));
    const gripMultiplier = Number(state.handlingMultiplier.toFixed(4));
    const baseDriftAngle = Number((0.36 * state.driftAngleMultiplier).toFixed(4));
    const baseDriftAngleDeg = Number(((baseDriftAngle * 180) / Math.PI).toFixed(2));
    const maxDriftAngle = Number((0.465 * state.driftAngleMultiplier).toFixed(4));
    const maxDriftAngleDeg = Number(((maxDriftAngle * 180) / Math.PI).toFixed(2));
    const nitroMaxSpeed = Number(
      (0.232 * state.topSpeedMultiplier * state.nitroPowerMultiplier).toFixed(5)
    );
    const nitroBoostAccel = Number((0.225 * state.nitroPowerMultiplier).toFixed(5));
    const nitroDurationSec = Number((1.65 * state.nitroDurationMultiplier).toFixed(3));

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
      else if (code === 'KeyA' || code === 'ArrowLeft') {
        kbKeys.left = false;
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        kbKeys.right = false;
      } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyC' || code === 'KeyE') kbKeys.drift = false;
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
    const boostMaxSpeed = 0.232 * state.topSpeedMultiplier * (state.nitroPowerMultiplier || 1.0);
    const autopilotCruiseSpeed = 0.152 * state.topSpeedMultiplier;
    // Heavy torque-rich launch & progressive high-gear pull
    const manualAccel = 0.132 * (state.accelMultiplier || 1.0);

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
      // Manual Player Control (Asphalt Auto-Gas or Manual Pedal + Brake-to-Drift + Analog Gyro/Tilt)
      if (keys.forward || (state.autoGas && !keys.backward && !state.countdownLocked)) {
        throttle += 1.0;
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
        // Initiate Brake-to-Drift ONLY when actually steering or carving a genuine curve (never crab-walk sideways on a straightaway!)
        const inRealCorner =
          Math.abs(turnRight) > 0.08 ||
          (Math.abs(frame.signedCurvature) > 0.18 && ((state.recentSteerTimer || 0) > 0 || state.isDrifting));
        if (Math.abs(state.speed) > 0.055 && inRealCorner) {
          throttle = 0.94;
        } else {
          throttle -= 1.0;
        }
      }
    }

    const hasCornerSteerIntent = Math.abs(turnRight) > 0.08;
    const manualBrakeToDrift = Boolean(
      !isAiCruise &&
        !state.countdownLocked &&
        Math.abs(state.speed) > 0.055 &&
        (keys.drift || keys.backward) &&
        hasCornerSteerIntent
    );
    state.isBraking = Boolean(
      !isAiCruise &&
        (keys.backward || keys.drift) &&
        !manualBrakeToDrift &&
        !state.countdownLocked &&
        state.speed > 0.015
    );
    if (state.isBraking && !keys.backward) {
      // Holding BRAKE/DRIFT on a dead-straight road with zero steering cleanly brakes straight (zero fake sideways crab-walk)
      throttle = -0.58;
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
      frame.slope > 0 ? -frame.slope * 0.48 : -frame.slope * 0.56,
      -0.14,
      0.14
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
      // Manual mode: Subtle realistic slope physics — natural speed gain on downhill drops,
      // fair uphill resistance so Nitro feels punchy and rewarding on climbs!
      const isNitroBoosting = state.boostActive > 0.0;
      const effectiveSlopeTopDelta =
        frame.slope > 0
          ? isNitroBoosting
            ? 0.0
            : -Math.min(0.068, frame.slope * 0.46)
          : Math.min(0.085, -frame.slope * 0.56);
      const dynamicManualTopFactor = THREE.MathUtils.clamp(
        1.0 + effectiveSlopeTopDelta,
        0.925,
        1.09
      );
      const shockwaveBonus = state.shockwaveTimer > 0 ? 1.16 : 1.03;
      const slipstreamBonus = state.slipstreamTimer > 0 ? 1.105 : 1.0;
      const exitSurgeBonus = (state.cornerExitSurgeTimer || 0) > 0 ? 1.065 : 1.0;
      // Mid-Air Nitro Propulsion: firing Nitro/Overdrive before launch or mid-air adds strong jet air-thrust (~35-45% farther jump!)
      const airNitroBoostMult =
        state.isAirborne && isNitroBoosting
          ? state.shockwaveTimer > 0
            ? 1.22
            : 1.15
          : 1.0;

      // Corner Speed Retention: retain ~82%-85% of entry/top speed during active drifts (up to 96% when boosting)
      const driftSpeedFactor = state.isDrifting
        ? isNitroBoosting
          ? 0.96
          : 0.845
        : 1.0;
      const baseDriftFloor = state.isDrifting
        ? Math.max((state.driftEntrySpeed || manualMaxSpeed) * 0.80, manualMaxSpeed * 0.78)
        : 0.0;
      const currentManualMaxSpeed = Math.max(
        baseDriftFloor,
        (isNitroBoosting
          ? boostMaxSpeed * shockwaveBonus * airNitroBoostMult
          : manualMaxSpeed * slipstreamBonus * exitSurgeBonus) *
          dynamicManualTopFactor *
          driftSpeedFactor
      );
      if (throttle === 0 && !isNitroBoosting) {
        // Heavy momentum coasting friction + natural downhill roll / uphill drag
        const coastSlopeAccel = -frame.slope * 0.16;
        const coastDecel = (0.048 + Math.abs(state.speed) * 0.20) * clampedDt;
        state.speed += coastSlopeAccel * clampedDt;
        if (Math.abs(state.speed) <= coastDecel) {
          state.speed = 0.0;
        } else {
          state.speed -= Math.sign(state.speed) * coastDecel;
        }
        if (Math.abs(state.speed) < 0.004 && Math.abs(frame.slope) < 0.03) {
          state.speed = 0.0;
        }
      } else {
        // Realistic grade gravity: boosts downhill acceleration slightly, adds climb resistance
        // when off-Nitro, and cuts uphill drag by 70% while Nitro/Shockwave is firing!
        const gravitySlopeAccel =
          frame.slope > 0
            ? -frame.slope * (isNitroBoosting ? 0.065 : 0.215)
            : -frame.slope * 0.22;
        let engineAccel = 0.0;
        if (throttle > 0 || isNitroBoosting) {
          const effThrottle = Math.max(throttle, isNitroBoosting ? 1.0 : 0.0);
          const normSpeed = THREE.MathUtils.clamp(Math.abs(state.speed) / manualMaxSpeed, 0.0, 1.2);

          const lowToMidRamp = THREE.MathUtils.smoothstep(normSpeed, 0.0, 0.45);
          const highEndTaper = THREE.MathUtils.smoothstep(normSpeed, 0.85, 1.10);
          const progressiveCurveFactor = 0.96 + 0.18 * lowToMidRamp - 0.12 * highEndTaper;
          const cornerExitTorqueMult = (state.cornerExitSurgeTimer || 0) > 0 ? 1.44 : 1.0;
          const slipstreamAccelMult = state.slipstreamTimer > 0 ? 1.24 : 1.0;

          const nitroPowerMult = state.nitroPowerMultiplier || 1.0;
          const airJetThrustMult = state.isAirborne && isNitroBoosting ? 1.42 : 1.0;
          let baseEngine =
            (isNitroBoosting
              ? (state.isDrifting ? 0.190 : 0.244) * nitroPowerMult * airJetThrustMult
              : manualAccel * progressiveCurveFactor * cornerExitTorqueMult * slipstreamAccelMult) *
            effThrottle;

          // Keep a clean low-speed hill-start torque floor so the car never stalls on steep grades
          if (frame.slope > 0 && !state.isAirborne) {
            baseEngine = Math.max(baseEngine, Math.abs(gravitySlopeAccel) + 0.055);
          }

          if (state.speed > currentManualMaxSpeed) {
            // Smooth, gradual aerodynamic drag curve after boost ends (rate 0.38)
            // and gentle tire-scrub settle when entering a drift (rate 0.44) — retains 78%-85% speed with zero abrupt drop!
            const excessRatio = THREE.MathUtils.clamp(
              (state.speed - currentManualMaxSpeed) / Math.max(0.02, manualMaxSpeed * 0.35),
              0.0,
              1.0
            );
            const postBoostBleedRate = state.isAirborne ? 0.12 : 0.36 + 0.18 * excessRatio;
            const bleedRate = state.isDrifting ? 0.44 : postBoostBleedRate;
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
          // Enforce corner speed retention floor during powered drifts so speed never bogs down below ~78% of entry speed
          if (state.isDrifting && effThrottle > 0.2 && state.speed < baseDriftFloor) {
            state.speed = THREE.MathUtils.lerp(
              state.speed,
              baseDriftFloor,
              1.0 - Math.exp(-4.5 * clampedDt)
            );
          }
        } else if (throttle < 0) {
          const AUTO_GAS_BRAKE_MIN_SPEED = 65.0 / (240.0 * 3.6); // 65 KMH rolling arcade floor when Auto-Accelerate is ON
          if (state.autoGas) {
            if (state.speed > AUTO_GAS_BRAKE_MIN_SPEED) {
              // Scrub corner speed smoothly when holding BRAKE, never dropping below 65 KMH
              const highSpeedBrakeSoftener = state.speed > manualMaxSpeed * 0.62 ? 0.52 : 0.88;
              engineAccel = 1.05 * highSpeedBrakeSoftener * throttle;
              state.speed = Math.max(
                AUTO_GAS_BRAKE_MIN_SPEED,
                state.speed + (engineAccel + gravitySlopeAccel) * clampedDt
              );
            } else {
              // Keep rolling forward at 65 KMH if Auto-Accelerate is ON (never dead-stop at 0 KMH)
              state.speed = Math.min(
                AUTO_GAS_BRAKE_MIN_SPEED,
                state.speed + manualAccel * 0.85 * clampedDt
              );
            }
          } else if (state.speed > 0.012) {
            // Progressive carbon-ceramic braking: controlled speed trim at high speed without harsh bog-down
            const highSpeedBrakeSoftener = state.speed > manualMaxSpeed * 0.62 ? 0.52 : 0.88;
            engineAccel = 1.05 * highSpeedBrakeSoftener * throttle;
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

    // 1. Decoupled Movement Vector (velocityHeading) vs Visual Drift Body Rotation (visualYaw)
    // Guides velocityHeading along a clean, predictable racing arc with ZERO snap-back wobble or fishtailing!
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
      // Silky-smooth progressive steering rack
      const steerInputRate =
        analogSteer !== null
          ? 22.0
          : Math.abs(turnRight) > 0.02
            ? THREE.MathUtils.lerp(8.0, isOnStraightaway ? 6.2 : 7.4, highSpeedFactor) * sensResponseScale
            : 12.0;

      state.steerSmooth = THREE.MathUtils.lerp(
        state.steerSmooth,
        turnRight,
        1.0 - Math.exp(-steerInputRate * clampedDt)
      );
      if (Math.abs(turnRight) < 0.01 && Math.abs(state.steerSmooth) < 0.006) {
        state.steerSmooth = 0.0;
      }

      const steerSpeedFactor = THREE.MathUtils.clamp(Math.abs(state.speed) / 0.045, 0.25, 1.0);
      // Tilt Steering already scales its quadratic curve by steeringSensitivity in motionSensor.ts
      const sensitivityFactor = analogSteer !== null ? 1.0 : steeringSensitivity;
      const handlingBoost = (state.handlingMultiplier || 1.0) * sensitivityFactor;

      // Real inertial heading physics relative to curved spline tangent:
      // 1. Track curvature turns the road tangent underneath a straight-moving car (+geomCurv * ds),
      //    so WITHOUT steering input, the car naturally runs straight off into the outer guardrail!
      // 2. Player steering actively rotates the car's heading into the corner.
      const dsForward = state.speed * Math.cos(prevYaw) * clampedDt;
      const roadTurnRad = (frame.geomCurvature || 0.0) * dsForward;

      const maxYawLimit = state.isDrifting ? 0.62 : 0.52;
      const baseSteerTurnRate = (state.isDrifting ? 2.85 : 2.35) * steerSpeedFactor * handlingBoost;
      const isAirborneOrOnRamp = Boolean(state.isAirborne || state.onRampSurface);
      const steerTurnRad = isAirborneOrOnRamp
        ? 0.0
        : -state.steerSmooth * baseSteerTurnRate * clampedDt;

      // Subtle front-wheel caster self-alignment ONLY on straightaways when angle is small (< 7.5°)
      // Never auto-steers around curves or away from intentional wall-bound angles!
      let casterCorrection = 0.0;
      if (
        !isAirborneOrOnRamp &&
        Math.abs(turnRight) < 0.02 &&
        !state.isDrifting &&
        Math.abs(frame.geomCurvature || 0.0) < 0.45 &&
        Math.abs(prevYaw) < 0.13 &&
        state.speed > 0.03
      ) {
        casterCorrection = -prevYaw * (1.0 - Math.exp(-2.2 * clampedDt));
      }

      const nextYaw = isAirborneOrOnRamp
        ? prevYaw
        : THREE.MathUtils.clamp(
            prevYaw + roadTurnRad + steerTurnRad + casterCorrection,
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
    state.steerAngle = -(isAiCruise ? turnRight : state.steerSmooth) * 0.44;
    state.steerInput = THREE.MathUtils.lerp(
      state.steerInput,
      turnRight,
      1.0 - Math.exp(-10.5 * clampedDt)
    );

    if (!isAiCruise) {
      // STRICT HIGH-GRIP STEERING vs INTENTIONAL DRIFT SEPARATION:
      // - Normal Left/Right button steering or normal phone tilt NEVER triggers a drift, NEVER emits skid marks,
      //   and NEVER causes sudden speed drops.
      // - Drift engages STRICTLY and ONLY on Asphalt-style BRAKE + Steer (`manualBrakeToDrift`).
      const speedFastEnough = state.speed > manualMaxSpeed * 0.36;
      const absCurv = Math.abs(frame.signedCurvature);
      const inCurve = absCurv > 0.17;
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

      const holdingDriftButton = Boolean(keys.drift || keys.backward);
      const onStraightawayReleased = !inCurve && !holdingDriftButton;

      // Once intentionally initiated via BRAKE + Steer, allow holding the slide
      // while Brake is held or while actively holding the same steering direction through the curve;
      // straightening out or counter-steering exits cleanly.
      const continueExistingDrift =
        state.isDrifting &&
        state.speed > manualMaxSpeed * 0.34 &&
        !onStraightawayReleased &&
        (manualBrakeToDrift ||
          (holdingDriftButton && turnSign !== -state.driftDir) ||
          (inCurve && turnSign === state.driftDir));

      const wantsDrift = Boolean(
        !state.countdownLocked &&
          !state.raceFinished &&
          speedFastEnough &&
          (manualBrakeToDrift || continueExistingDrift)
      );

      state.isBraking = Boolean(
        !state.countdownLocked &&
          !state.raceFinished &&
          (keys.backward || keys.drift) &&
          !wantsDrift &&
          state.speed > 0.015
      );

      if (wantsDrift) {
        if (!state.isDrifting) {
          state.isDrifting = true;
          state.justStartedDrift = true;
          state.driftDuration = 0.0;
          state.driftEntrySpeed = Math.max(state.speed, manualMaxSpeed * 0.80);
          state.driftDir =
            turnSign ||
            state.lastSteerSign ||
            Math.sign(frame.signedCurvature) ||
            Math.sign(state.steerInput) ||
            1;
          state.driftReleaseGrace = 0.16;
          if ((state.driftChainTimer || 0.0) > 0.0) {
            state.driftCombo = Math.min(5, (state.driftCombo || 1) + 1);
          } else {
            state.driftCombo = 1;
          }
          state.currentDriftPoints = 0;
        } else if (
          turnSign === state.driftDir ||
          manualBrakeToDrift ||
          (holdingDriftButton && turnSign === 0)
        ) {
          state.driftReleaseGrace = 0.16;
        } else {
          const drainRate = turnSign === -state.driftDir ? 3.2 : 2.0;
          state.driftReleaseGrace = Math.max(
            0.0,
            (state.driftReleaseGrace || 0.0) - clampedDt * drainRate
          );
        }
        state.driftDuration = (state.driftDuration || 0.0) + clampedDt;
        state.driftChainTimer = 2.4;
        if (!state.countdownLocked && !state.raceFinished) {
          state.raceDriftMeters = (state.raceDriftMeters || 0.0) + Math.abs(state.speed) * 240.0 * clampedDt;
          state.raceLongestDriftSec = Math.max(state.raceLongestDriftSec || 0.0, state.driftDuration);
        }

        // Drift charge scales strictly to the 1.5s intentional drift-exit boost threshold
        const pushingIntoDrift = turnSign === state.driftDir || manualBrakeToDrift;
        const counterFeather = turnSign === -state.driftDir;
        state.driftChargeTimer = Math.min(1.0, (state.driftDuration || 0.0) / 1.5);
        state.driftBoostTier =
          state.driftDuration >= 1.5
            ? 3
            : state.driftDuration >= 1.0
              ? 2
              : state.driftDuration >= 0.45
                ? 1
                : 0;
        state.boostCharge = Math.min(1.0, state.boostCharge + clampedDt * 0.52);

        // Decoupled 25°–35° Inward Visual Drift Body Angle (0.436 rad = 25°, 0.611 rad = 35°):
        const minDriftRad = 0.436;
        const maxDriftRad = 0.611;
        const tierProgress = THREE.MathUtils.clamp((state.driftDuration || 0.0) / 1.5, 0.0, 1.0);
        const steerCommit =
          manualBrakeToDrift
            ? 0.80 + 0.20 * tierProgress
            : pushingIntoDrift
              ? 0.62 + 0.38 * tierProgress
              : counterFeather
                ? 0.18
                : 0.42 + 0.25 * tierProgress;
        const rawTargetRad = THREE.MathUtils.lerp(minDriftRad, maxDriftRad, steerCommit);
        const driftAngleMult = state.driftAngleMultiplier || 1.0;
        const targetMagnitude = THREE.MathUtils.clamp(rawTargetRad * driftAngleMult, 0.35, 0.64);
        const targetSlipAngle = -state.driftDir * targetMagnitude;
        state.driftAngle = THREE.MathUtils.lerp(
          state.driftAngle,
          targetSlipAngle,
          1.0 - Math.exp(-8.8 * clampedDt)
        );

        // Live Drift Score Accrual
        const speedFactor = THREE.MathUtils.clamp(state.speed / Math.max(0.08, manualMaxSpeed), 0.35, 1.45);
        const tierMult = 1.0 + (state.driftBoostTier || 0) * 0.35;
        const comboMult = state.driftCombo || 1;
        const ptsDelta = clampedDt * 380.0 * speedFactor * tierMult * comboMult;
        state.currentDriftPoints = (state.currentDriftPoints || 0) + ptsDelta;
        state.driftScore = Math.round((state.driftScore || 0) + ptsDelta);
      } else {
        if (state.isDrifting && state.speed > 0.045) {
          const sustainedDriftSec = state.driftDuration || 0.0;
          const comboMult = state.driftCombo || 1;
          state.lateralVel = (state.lateralVel || 0.0) * 0.35;

          // Automatic drift-exit mini-boost triggers ONLY after an intentional drift held >= 1.5 seconds!
          // SHOCK button remains the primary way to trigger Nitro.
          if (sustainedDriftSec >= 1.5) {
            state.boostActive = Math.max(state.boostActive, 1.15);
            state.driftExitBoostTimer = 0.75;
            state.cornerExitSurgeTimer = Math.max(state.cornerExitSurgeTimer || 0.0, 0.75);
            state.speed = Math.max(state.speed, Math.min(state.speed + 0.018, manualMaxSpeed * 1.10));
            state.boostCharge = Math.min(1.0, state.boostCharge + 0.18);
            state.cameraShake = Math.max(state.cameraShake || 0.0, 0.14);
            state.justFiredDriftBoostTier = 3;
            state.driftScore = Math.round((state.driftScore || 0) + 350 * comboMult);
          } else {
            state.driftScore = Math.round(
              (state.driftScore || 0) + Math.round(sustainedDriftSec * 120) * comboMult
            );
          }
        }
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
        // Smoothly damp visualYaw (driftAngle) back to 0.0 with zero snap-back wobble
        state.driftAngle = THREE.MathUtils.lerp(
          state.driftAngle,
          0.0,
          1.0 - Math.exp(-13.5 * clampedDt)
        );
        if (Math.abs(state.driftAngle) < 0.005) {
          state.driftAngle = 0.0;
        }
      }

      // Clean Apex Nitro Charge only (no automatic corner-exit speed bursts on normal turns)
      const cleanHalfW = frame.halfWidth || 0.03049;
      if (
        state.railImpactActive ||
        state.speed <= 0.08 ||
        Math.abs(state.lateralOffset) >= cleanHalfW - 0.0046
      ) {
        state.cornerCleanTimer = 0.0;
      } else if (
        Math.abs(frame.signedCurvature) > 0.20 &&
        state.speed > 0.10 &&
        Math.abs(state.lateralOffset) < cleanHalfW - 0.0052 &&
        !state.railImpactActive
      ) {
        state.cornerCleanTimer += clampedDt;
      } else if (Math.abs(frame.signedCurvature) < 0.16) {
        if (state.cornerCleanTimer >= 0.45 && throttle > 0) {
          state.boostCharge = Math.min(1.0, (state.boostCharge || 0.0) + 0.06);
          state.cornerCleanTimer = 0.0;
        } else {
          state.cornerCleanTimer = Math.max(0.0, state.cornerCleanTimer - clampedDt * 2.0);
        }
      }
      if (!state.countdownLocked && !state.raceFinished) {
        const curKmh = Math.round(Math.abs(state.speed) * 240.0 * 3.6);
        if (curKmh > (state.raceTopSpeedKmh || 0)) {
          state.raceTopSpeedKmh = curKmh;
        }
      }
    }
    state.visualYaw = (state.velocityHeading || 0.0) + (state.driftAngle || 0.0);

    // 2. Clean Predictable Racing Arc Path (Zero Fishtailing)
    let lateralDot = 0.0;
    const halfW = frame.halfWidth || 0.03049;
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
    const railInset = (isCustomDriftGlbTrack ? 0.0046 : 0.0036) + driftClearance - dirtShoulderAllow;
    const curbInset = (isCustomDriftGlbTrack ? 0.0062 : 0.0034) + driftClearance;
    const curbStartLat = Math.max(0.0040, rawSideLimit - curbInset);
    const railLimitLat = Math.max(0.0055, rawSideLimit - railInset);

    if ((state.postLandingGraceTimer || 0) > 0) {
      state.postLandingGraceTimer = Math.max(0.0, state.postLandingGraceTimer - clampedDt);
    }

    if (isAiCruise) {
      lateralDot =
        state.speed * (-Math.sin(state.velocityHeading)) +
        turnRight * 0.024 * (0.35 + 0.65 * Math.min(1.0, Math.abs(state.speed) / 0.10));
    } else {
      const handlingBoost = state.handlingMultiplier || 1.0;
      // True velocity projection along spline normal/right + active steering carve:
      // Moves strictly along the car's world momentum vector (headingYaw), so curves require steering!
      const driftCarveControl = state.isDrifting
        ? state.steerSmooth * Math.abs(state.speed) * 0.036 * handlingBoost
        : 0.0;
      lateralDot =
        state.speed * (-Math.sin(state.velocityHeading)) +
        state.steerSmooth * state.speed * (state.isDrifting ? 0.038 : 0.045) * handlingBoost +
        driftCarveControl;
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

    // Critically-Damped Lateral Arc Tracking (zero fishtailing on drift exit!)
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
    const postCurbStartLat = Math.max(0.0040, postRawSideLimit - curbInset);
    const postRailLimitLat = Math.max(0.0055, postRawSideLimit - railInset);

    const absLat = Math.abs(state.lateralOffset);
    const signLatCurrent = postSignLat;
    // Detect when outer rear tire(s) touch the 1.5m brown dirt/gravel shoulder outside the 18.0m asphalt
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
      absLat >= postCurbStartLat + 0.0006 &&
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
      // Stage 1 — Outer Curb / 1.5m Dirt Shoulder: tactile gravel vibration with negligible speed drag
      state.curbRumble = inLandingGrace
        ? 0.0
        : THREE.MathUtils.clamp(
            (absLat - postCurbStartLat) / Math.max(0.0005, postRailLimitLat - postCurbStartLat),
            0.0,
            1.0
          );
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
      } else {
        // Stage 2 — Symmetric Smooth Guardrail Tangent Slide (BOTH Left & Right):
        // Clamps lateral position strictly inside barrier posts & kerbs, zeroes outward velocity,
        // slides smoothly forward along the track tangent, and caps speed loss at <= 20%
        // (strict >= 80% entry-speed floor, NEVER stalling to 9–34 KMH!).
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

          // Record entry speed once per guardrail scrape so continuous contact applies real racing risk
          if ((state.railScrapeGraceTimer || 0.0) <= 0.0 || (state.railScrapeEntrySpeed || 0.0) <= 0.0) {
            state.railScrapeEntrySpeed = Math.max(curSpeedAbs, 0.03);
          }
          state.railScrapeGraceTimer = 0.85;
          const minAllowedScrapeSpeed = Math.max(0.042, state.railScrapeEntrySpeed * 0.42);

          const genuineRailHit =
            postSideHasRail &&
            (outwardAngle > 0.04 || Math.abs(state.lateralVel || 0) > 0.0035 || state.isDrifting) &&
            curSpeedAbs > 0.025;

          // Strictly clamp inside guardrail boundary & zero any outward/rebound lateral velocity (zero ping-pong!)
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

            // Real racing wall-scrape risk: sharp speed drop (25%-50% depending on angle), heavy camera jolt, dense metallic sparks!
            // Zero inward rebound velocity so high-speed wall hits still never ping-pong across the track.
            const impactAngleNorm = THREE.MathUtils.clamp(outwardAngle / 0.44, 0.0, 1.0);
            const speedRetention = THREE.MathUtils.lerp(0.75, 0.50, impactAngleNorm);
            state.lateralVel = 0.0;
            state.knockbackLateralVel = 0.0;
            if (state.speed > 0) {
              state.speed = Math.max(minAllowedScrapeSpeed, state.speed * speedRetention);
            }
            // Deflect heading cleanly parallel to the barrier tangent
            state.headingYaw *= 0.10;
            state.velocityHeading = state.headingYaw;
            state.carImpactTimer = Math.max(state.carImpactTimer || 0.0, 0.32);
            state.cameraShake = Math.max(state.cameraShake || 0.0, 0.28 + impactAngleNorm * 0.34);

            _impactPos
              .copy(frame.position)
              .addScaledVector(frame.right, signLat * postRailLimitLat)
              .addScaledVector(frame.normal, 0.0018);
            _impactNormal
              .copy(frame.right)
              .multiplyScalar(-signLat)
              .addScaledVector(frame.normal, 0.35)
              .normalize();
            const hitSeverity = THREE.MathUtils.clamp(
              (curSpeedAbs / 0.14) * THREE.MathUtils.clamp(0.55 + outwardAngle * 1.9, 0.55, 1.0),
              0.45,
              1.0
            );
            if (hitSeverity >= 0.55 && !state.countdownLocked && !state.raceFinished) {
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

          if (steeringAway) {
            // Player actively steers back onto the asphalt -> release rail contact cleanly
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
            state.lateralVel = Math.abs(state.lateralVel || 0) > 0.002 ? state.lateralVel * 0.35 : (state.lateralVel || 0);
          } else {
            // Heavy metallic barrier grind: meaningful speed bleed, tactile rattle shake, and continuous spark spray!
            if (state.speed > minAllowedScrapeSpeed) {
              const heavyScrapeDecel = 0.165 * clampedDt;
              state.speed = Math.max(minAllowedScrapeSpeed, state.speed - heavyScrapeDecel);
            }
            if (postSideHasRail && curSpeedAbs > 0.03) {
              state.carImpactTimer = Math.max(state.carImpactTimer || 0.0, 0.14);
              state.cameraShake = Math.max(state.cameraShake || 0.0, 0.12);
              state.wallScrapeSparkTimer = (state.wallScrapeSparkTimer || 0.0) - clampedDt;
              if (state.wallScrapeSparkTimer <= 0.0) {
                state.wallScrapeSparkTimer = 0.055;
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

    // Hard final safety clamp so the car never climbs kerbs or clips outside guardrail posts
    const hardLeftLimit = Math.max(0.0055, (frame.leftWidth || halfW) - railInset);
    const hardRightLimit = Math.max(0.0055, (frame.rightWidth || halfW) - railInset);
    state.lateralOffset = THREE.MathUtils.clamp(
      state.lateralOffset,
      -(hardLeftLimit - 0.0003),
      hardRightLimit - 0.0003
    );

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

    // Vertical hop suspension, Mega-Air ballistic trajectory (9m-14m height, 1.5s-2.0s hang-time) & 360° Mid-Air Stunts
    const wasAirborne = Boolean(state.isAirborne);
    if ((state.landingCompression || 0.0) > 0.0) {
      // Exact 0.15s crisp touchdown suspension compression squash cycle
      state.landingCompression = Math.max(0.0, state.landingCompression - clampedDt * 6.67);
    }

    if (state.hopHeight > 0 || state.hopVel !== 0) {
      const isAirNitro =
        !state.onRampSurface &&
        ((state.boostActive || 0) > 0 || (state.shockwaveTimer || 0) > 0);
      const gravity = isAirNitro
        ? (state.shockwaveTimer || 0) > 0
          ? 0.074
          : 0.080
        : 0.092;
      state.hopHeight = Math.min(0.060, state.hopHeight + state.hopVel * clampedDt);
      state.hopVel -= gravity * clampedDt;
      if (state.onRampSurface && state.hopHeight < (state.rampSurfaceHeight || 0)) {
        state.hopHeight = state.rampSurfaceHeight || 0;
      }
      state.isAirborne = !state.onRampSurface && state.hopHeight > 0.00035;
      if (state.isAirborne) {
        state.maxAirborneHeight = Math.max(state.maxAirborneHeight || 0.0, state.hopHeight);
      }

      // Compute exact remaining flight time before touchdown (hopHeight === 0)
      const timeToLanding =
        !state.onRampSurface && state.hopHeight > 0
          ? (state.hopVel +
              Math.sqrt(Math.max(0.0, state.hopVel * state.hopVel + 2.0 * gravity * state.hopHeight))) /
            gravity
          : 0.0;
      const inFinalLevelingWindow = !state.onRampSurface && timeToLanding <= 0.15;

      // Smoothly pitch chassis nose upward during ascent and guarantee 0° pitch during the final 0.15s before touchdown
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
        const targetAirPitch = state.onRampSurface
          ? -0.15
          : state.hopVel >= 0
            ? THREE.MathUtils.clamp(-state.hopVel * 3.2, -0.18, -0.02)
            : state.hopHeight < 0.0012
              ? 0.0
              : THREE.MathUtils.clamp(-state.hopVel * 1.6, 0.0, 0.06);
        state.rampPitch = THREE.MathUtils.lerp(
          state.rampPitch || 0.0,
          targetAirPitch,
          1.0 - Math.exp(-15.0 * clampedDt)
        );
      }

      if (state.stuntType) {
        // Dynamically size the 360° rotation window so it finishes strictly 0.15s before landing touchdown
        state.stuntElapsed = (state.stuntElapsed || 0.0) + clampedDt;
        const totalFlightTime = state.stuntElapsed + timeToLanding;
        const activeSpinWindow = Math.max(0.32, totalFlightTime - 0.15);
        const p = THREE.MathUtils.clamp(state.stuntElapsed / activeSpinWindow, 0.0, 1.0);
        state.stuntProgress = p;
        const dir = state.stuntDir || 1;

        if (p >= 0.998 || inFinalLevelingWindow) {
          // Final 0.15s before landing: lock roll and spin to 0° flush with the road spline normal
          state.stuntRollAngle = 0.0;
          state.stuntSpinAngle = 0.0;
          state.rampRoll = 0.0;
        } else {
          // Smooth C1 cubic Hermite easing across the 360° maneuver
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

      if (state.hopHeight <= 0) {
        const completedStunt = state.stuntType || state.pendingStuntRewardType || null;
        const hadStunt = Boolean(completedStunt) || (state.maxAirborneHeight || 0.0) > 0.0045;
        state.completedStuntType = completedStunt || (hadStunt ? 'flatspin' : null);
        state.pendingStuntRewardType = null;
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
      state.stuntRollAngle = state.rampRoll || 0.0;
      state.stuntSpinAngle = 0.0;
      state.rampPitch = THREE.MathUtils.lerp(
        state.rampPitch || 0.0,
        -0.18,
        1.0 - Math.exp(-16.0 * clampedDt)
      );
    } else {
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
      (state.shockwaveTimer || 0) > 0 ? -0.026 : (state.boostActive || 0) > 0 ? -0.019 : 0.0;
    const brakeDiveBonus = state.isBraking && state.speed > 0.015 ? 0.032 : 0.0;
    const throttleSquatTarget =
      !state.countdownLocked && throttle > 0 && state.speed > 0.004
        ? -0.012 * Math.min(1.25, 0.42 + Math.max(0.0, state.longitudinalAccel) * 1.9)
        : 0.0;
    const slopeBumpPitch = THREE.MathUtils.clamp(-deltaSlopeRate * 0.008, -0.015, 0.015);

    // Weighty GT sports-suspension longitudinal pitch (rear squat on SHOCK/accel, front dive on braking)
    const targetSuspPitch = THREE.MathUtils.clamp(
      throttleSquatTarget + boostSquatBonus + brakeDiveBonus + slopeBumpPitch,
      -0.044,
      0.046
    );

    // Expressive GT lateral body roll (~3.6°–3.9° / 0.064–0.068 rad max — weighty & synchronized with camera bank!)
    const corneringLatG =
      (state.steerSmooth || 0.0) * (0.35 + 0.65 * speedNorm) * 0.048 +
      (state.driftAngle || 0.0) * 0.052 -
      THREE.MathUtils.clamp(frame.signedCurvature * speedNorm * 0.018, -0.020, 0.020);
    state.lateralG = corneringLatG;
    const targetSuspRoll = THREE.MathUtils.clamp(corneringLatG, -0.068, 0.068);

    // Vertical suspension heave (responds strictly to real elevation crests/dips and curb shoulder rumble)
    const gradeCompressionY = THREE.MathUtils.clamp(-deltaSlopeRate * 0.00012, -0.00024, 0.00024);
    const targetSuspHeave = gradeCompressionY + (state.rumbleLift || 0.0) * 0.65;

    // Frame-rate independent sub-stepped spring-damper integration (identical feel at 60–120 FPS)
    const springSubSteps = Math.max(1, Math.ceil(clampedDt / 0.008));
    const subDt = clampedDt / springSubSteps;
    const pitchK = 195.0;
    const pitchD = 27.5;
    const rollK = 185.0;
    const rollD = 26.5;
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
      sPitch = THREE.MathUtils.clamp(sPitch + sPitchVel * subDt, -0.048, 0.050);

      const rollForce = (targetSuspRoll - sRoll) * rollK - sRollVel * rollD;
      sRollVel += rollForce * subDt;
      sRoll = THREE.MathUtils.clamp(sRoll + sRollVel * subDt, -0.072, 0.072);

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
