import { ControlMode } from '../types/game';

export interface MotionSensorState {
  steerNormalized: number; // -1.0 (Full Left) .. +1.0 (Full Right)
  rawDegrees: number;
  sensorActive: boolean;
}

/**
 * Requests iOS / WebView DeviceOrientation & DeviceMotion permissions if required.
 */
export async function requestMotionSensorPermissions(): Promise<boolean> {
  let granted = true;
  try {
    const DevOrient = (window as unknown as {
      DeviceOrientationEvent?: {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
    }).DeviceOrientationEvent;
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      const res = await DevOrient.requestPermission();
      if (res !== 'granted') granted = false;
    }
  } catch {
    // ignore
  }
  try {
    const DevMotion = (window as unknown as {
      DeviceMotionEvent?: {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
    }).DeviceMotionEvent;
    if (DevMotion && typeof DevMotion.requestPermission === 'function') {
      const res = await DevMotion.requestPermission();
      if (res !== 'granted') granted = false;
    }
  } catch {
    // ignore
  }
  return granted;
}

function wrapAngleDeg180(deg: number): number {
  let d = (deg + 180) % 360;
  if (d < 0) d += 360;
  return d - 180;
}

function getScreenOrientationAngle(): number {
  if (typeof window.screen?.orientation?.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const legacyOrient = (window as unknown as { orientation?: number }).orientation;
  if (typeof legacyOrient === 'number') {
    return Number(legacyOrient);
  }
  return 0;
}

/**
 * Subscribes to device motion & orientation sensors:
 *  - 'tilt': Pure physical phone tilt/rotation relative to horizontal gravity level (zero on-screen UI needed;
 *            tilting left/right immediately steers and drifts the car).
 *  - 'gyro': High-sensitivity 3-axis Gyroscope angular rate + orientation fusion.
 */
export function subscribeTiltOrGyroSteering(
  mode: ControlMode,
  steeringSensitivityPct: number,
  onUpdate: (state: MotionSensorState) => void
): {
  recenter: () => void;
  unsubscribe: () => void;
} {
  const sensScale = Math.max(0.5, Math.min(1.5, (steeringSensitivityPct || 100) / 100));

  // In Tilt mode, 0° is always true horizontal gravity level so tilting the phone before/during race start
  // never gets subtracted out!
  let baseTiltYDeg = 0;
  let baseTiltXDeg = 0;
  let baseAlphaDeg = 0;
  let hasAlphaBaseline = false;

  let latestTiltYDeg = 0;
  let latestTiltXDeg = 0;
  let latestAlphaDeg = 0;
  let latestFlatness = 0;
  let lockedLandscapeSign = 1;
  let hasLockedSign = false;

  let gyroRateBoostDeg = 0;
  let lastMotionOrientationMs = 0;
  let lastAccelMs = 0;
  let smoothedSteer = 0;
  let lastStepMs = performance.now();

  const recenter = () => {
    baseTiltYDeg = latestTiltYDeg;
    baseTiltXDeg = latestTiltXDeg;
    baseAlphaDeg = latestAlphaDeg;
    hasAlphaBaseline = true;
    gyroRateBoostDeg = 0;
    smoothedSteer = 0;
    onUpdate({
      steerNormalized: 0,
      rawDegrees: 0,
      sensorActive: true,
    });
  };

  const evaluateAndEmit = () => {
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.001, (now - lastStepMs) / 1000));
    lastStepMs = now;

    const deltaY = latestTiltYDeg - baseTiltYDeg;
    const deltaX = latestTiltXDeg - baseTiltXDeg;
    const deltaYaw = hasAlphaBaseline ? wrapAngleDeg180(-(latestAlphaDeg - baseAlphaDeg)) : 0;

    const isLandscapeViewport = window.innerWidth >= window.innerHeight;

    // Pick physical gravity tilt along the active screen horizontal axis
    const primaryGravityTiltDeg = isLandscapeViewport
      ? Math.abs(deltaY) >= Math.abs(deltaX) * 0.55
        ? deltaY
        : deltaX
      : Math.abs(deltaX) >= Math.abs(deltaY) * 0.55
        ? deltaX
        : deltaY;

    let effectiveDeg = primaryGravityTiltDeg;

    if (mode === 'gyro') {
      const yawContribution = deltaYaw * (0.55 + 0.45 * latestFlatness);
      if (Math.sign(primaryGravityTiltDeg) === Math.sign(yawContribution)) {
        effectiveDeg = primaryGravityTiltDeg + yawContribution * 0.65;
      } else {
        effectiveDeg =
          Math.abs(yawContribution) > Math.abs(primaryGravityTiltDeg) * 1.15
            ? yawContribution
            : primaryGravityTiltDeg;
      }
      effectiveDeg += gyroRateBoostDeg;
      gyroRateBoostDeg *= Math.exp(-7.5 * dt);
    } else {
      // Pure Tilt mode: direct physical tilt angle + flat-table steering wheel turn assist
      const flatYawAssist =
        latestFlatness > 0.45 ? deltaYaw * ((latestFlatness - 0.45) / 0.55) * 0.85 : 0;
      effectiveDeg =
        Math.abs(flatYawAssist) > Math.abs(primaryGravityTiltDeg)
          ? flatYawAssist
          : primaryGravityTiltDeg + flatYawAssist * 0.35;
    }

    const deadzoneDeg = mode === 'gyro' ? 0.4 : 0.55;
    const maxLockDeg = (mode === 'gyro' ? 9.0 : 10.5) / sensScale;
    const absDeg = Math.abs(effectiveDeg);

    let targetNorm = 0;
    if (absDeg > deadzoneDeg) {
      const linear = Math.min(1.0, (absDeg - deadzoneDeg) / Math.max(2.5, maxLockDeg - deadzoneDeg));
      const exponent = mode === 'gyro' ? 0.62 : 0.65;
      targetNorm = Math.sign(effectiveDeg) * Math.pow(linear, exponent);
    }

    const filterRate = mode === 'gyro' ? 28.0 : 24.0;
    smoothedSteer =
      smoothedSteer + (targetNorm - smoothedSteer) * (1.0 - Math.exp(-filterRate * dt));
    if (Math.abs(targetNorm) < 0.01 && Math.abs(smoothedSteer) < 0.012) {
      smoothedSteer = 0;
    }

    if (hasAlphaBaseline && Math.abs(deltaYaw) < 25) {
      const driftAdaptRate = mode === 'tilt' ? 0.85 : 0.25;
      baseAlphaDeg =
        (baseAlphaDeg +
          wrapAngleDeg180(latestAlphaDeg - baseAlphaDeg) * Math.min(1, dt * driftAdaptRate) +
          360) %
        360;
    }

    onUpdate({
      steerNormalized: Math.max(-1, Math.min(1, smoothedSteer)),
      rawDegrees: effectiveDeg,
      sensorActive: true,
    });
  };

  const updateFromGravityVector = (gxNorm: number, gyNorm: number, gzNorm: number) => {
    const screenAngle = getScreenOrientationAngle();
    if (screenAngle === 90) {
      lockedLandscapeSign = 1;
      hasLockedSign = true;
    } else if (screenAngle === -90 || screenAngle === 270) {
      lockedLandscapeSign = -1;
      hasLockedSign = true;
    } else if (Math.abs(gxNorm) > 0.2) {
      lockedLandscapeSign = gxNorm >= 0 ? 1 : -1;
      hasLockedSign = true;
    } else if (!hasLockedSign) {
      lockedLandscapeSign = 1;
    }

    const clampedY = Math.max(-1, Math.min(1, gyNorm * lockedLandscapeSign));
    const clampedX = Math.max(-1, Math.min(1, -gxNorm));

    latestTiltYDeg = Math.asin(clampedY) * (180 / Math.PI);
    latestTiltXDeg = Math.asin(clampedX) * (180 / Math.PI);
    latestFlatness = Math.max(0, Math.min(1, Math.abs(gzNorm)));
  };

  const handleOrientation = (event: DeviceOrientationEvent) => {
    if (event.beta === null && event.gamma === null && event.alpha === null) return;
    const beta = Number(event.beta) || 0;
    const gamma = Number(event.gamma) || 0;
    const alpha = Number(event.alpha) || 0;
    if (beta === 0 && gamma === 0 && alpha === 0) return;

    lastMotionOrientationMs = performance.now();

    if (event.alpha !== null && Number.isFinite(alpha)) {
      latestAlphaDeg = alpha;
      if (!hasAlphaBaseline) {
        hasAlphaBaseline = true;
        baseAlphaDeg = alpha;
      }
    }

    if (performance.now() - lastAccelMs > 80) {
      const betaRad = beta * (Math.PI / 180);
      const gammaRad = gamma * (Math.PI / 180);
      const gxNorm = -Math.sin(gammaRad) * Math.cos(betaRad);
      const gyNorm = Math.sin(betaRad);
      const gzNorm = Math.cos(gammaRad) * Math.cos(betaRad);
      updateFromGravityVector(gxNorm, gyNorm, gzNorm);
    }

    evaluateAndEmit();
  };

  const handleMotion = (event: DeviceMotionEvent) => {
    const now = performance.now();
    let updated = false;

    const ag = event.accelerationIncludingGravity;
    if (ag && (ag.x !== null || ag.y !== null || ag.z !== null)) {
      const ax = Number(ag.x) || 0;
      const ay = Number(ag.y) || 0;
      const az = Number(ag.z) || 0;
      const gMag = Math.hypot(ax, ay, az);
      if (gMag > 1.5) {
        lastAccelMs = now;
        const isIOS =
          typeof navigator !== 'undefined' &&
          /iPad|iPhone|iPod/.test(navigator.userAgent || '');
        const signFix = isIOS ? -1 : 1;
        const gxNorm = (-ax * signFix) / gMag;
        const gyNorm = (ay * signFix) / gMag;
        const gzNorm = (az * signFix) / gMag;
        updateFromGravityVector(gxNorm, gyNorm, gzNorm);
        updated = true;
      }
    }

    const rr = event.rotationRate;
    if (rr && (rr.alpha !== null || rr.beta !== null || rr.gamma !== null)) {
      const rAlpha = Number(rr.alpha) || 0;
      const rBeta = Number(rr.beta) || 0;
      const rGamma = Number(rr.gamma) || 0;
      const wheelSpinRateDegPerSec =
        -rGamma * 0.75 + rAlpha * lockedLandscapeSign * 0.45 - rBeta * 0.25;
      if (Math.abs(wheelSpinRateDegPerSec) > 1.5) {
        if (mode === 'gyro') {
          gyroRateBoostDeg = Math.max(
            -14,
            Math.min(14, gyroRateBoostDeg + wheelSpinRateDegPerSec * 0.045)
          );
          if (now - lastMotionOrientationMs > 120) {
            if (!hasAlphaBaseline) {
              hasAlphaBaseline = true;
              baseAlphaDeg = 0;
            }
            latestAlphaDeg = (latestAlphaDeg - wheelSpinRateDegPerSec * 0.02 + 360) % 360;
          }
          updated = true;
        }
      }
    }

    if (updated) {
      evaluateAndEmit();
    }
  };

  const genericSensors: { stop?: () => void }[] = [];
  try {
    const winAny = window as unknown as {
      GravitySensor?: new (opts?: { frequency?: number }) => {
        x?: number;
        y?: number;
        z?: number;
        addEventListener?: (ev: string, cb: () => void) => void;
        start?: () => void;
        stop?: () => void;
      };
      Accelerometer?: new (opts?: { frequency?: number }) => {
        x?: number;
        y?: number;
        z?: number;
        addEventListener?: (ev: string, cb: () => void) => void;
        start?: () => void;
        stop?: () => void;
      };
      Gyroscope?: new (opts?: { frequency?: number }) => {
        x?: number;
        y?: number;
        z?: number;
        addEventListener?: (ev: string, cb: () => void) => void;
        start?: () => void;
        stop?: () => void;
      };
    };

    const AccelCtor = winAny.GravitySensor || winAny.Accelerometer;
    if (AccelCtor) {
      const accel = new AccelCtor({ frequency: 60 });
      accel.addEventListener?.('reading', () => {
        if (performance.now() - lastAccelMs < 40) return;
        const ax = Number(accel.x) || 0;
        const ay = Number(accel.y) || 0;
        const az = Number(accel.z) || 0;
        const gMag = Math.hypot(ax, ay, az);
        if (gMag > 1.5) {
          lastAccelMs = performance.now();
          updateFromGravityVector(-ax / gMag, ay / gMag, az / gMag);
          evaluateAndEmit();
        }
      });
      accel.start?.();
      genericSensors.push(accel);
    }

    if (winAny.Gyroscope && mode === 'gyro') {
      const gyro = new winAny.Gyroscope({ frequency: 60 });
      gyro.addEventListener?.('reading', () => {
        const gzRad = Number(gyro.z) || 0;
        const gxRad = Number(gyro.x) || 0;
        const degPerSec =
          (-gzRad * 0.75 + gxRad * lockedLandscapeSign * 0.45) * (180 / Math.PI);
        if (Math.abs(degPerSec) > 1.5) {
          gyroRateBoostDeg = Math.max(-14, Math.min(14, gyroRateBoostDeg + degPerSec * 0.04));
          evaluateAndEmit();
        }
      });
      gyro.start?.();
      genericSensors.push(gyro);
    }
  } catch {
    // ignore
  }

  window.addEventListener('deviceorientation', handleOrientation, true);
  window.addEventListener('deviceorientationabsolute' as 'deviceorientation', handleOrientation, true);
  window.addEventListener('devicemotion', handleMotion, true);

  return {
    recenter,
    unsubscribe: () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('deviceorientationabsolute' as 'deviceorientation', handleOrientation, true);
      window.removeEventListener('devicemotion', handleMotion, true);
      for (const s of genericSensors) {
        try {
          s.stop?.();
        } catch {
          // ignore
        }
      }
    },
  };
}
