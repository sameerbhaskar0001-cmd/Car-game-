export interface TiltSteeringState {
  steerNormalized: number; // -1.0 (Full Left) .. +1.0 (Full Right)
  rawDegrees: number;
  sensorActive: boolean;
}

const DEADZONE_DEG = 3.0;
const MAX_TILT_DEG = 28.0;
const SMOOTH_ALPHA = 0.20;

/**
 * Requests iOS / WebView DeviceMotion & DeviceOrientation permission if required.
 */
export async function requestMotionSensorPermissions(): Promise<boolean> {
  let granted = true;
  try {
    const DevMotion = (window as unknown as {
      DeviceMotionEvent?: {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
    }).DeviceMotionEvent;
    if (DevMotion && typeof DevMotion.requestPermission === 'function') {
      const res = await DevMotion.requestPermission();
      granted = res === 'granted';
    }
  } catch {
    // ignore permission check errors on unsupported browsers
  }

  try {
    const DevOrient = (window as unknown as {
      DeviceOrientationEvent?: {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
    }).DeviceOrientationEvent;
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      const res = await DevOrient.requestPermission();
      granted = granted && res === 'granted';
    }
  } catch {
    // ignore permission check errors on unsupported browsers
  }
  return granted;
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
 * Gimbal-lock-free gravity vector tilt extraction from `DeviceMotionEvent.accelerationIncludingGravity`:
 * - Uses `Math.atan2(y, Math.sqrt(x * x + z * z))` in landscape (sign-adjusted for `angle === 270` / `-90`)
 *   so pitching the phone upright never causes Euler beta/gamma sign-flipping between -72% and +94%.
 */
function readGravityTiltDegrees(event: DeviceMotionEvent): number | null {
  const acc = event.accelerationIncludingGravity;
  if (!acc) return null;
  const x = acc.x;
  const y = acc.y;
  const z = acc.z;
  if (x === null || y === null || z === null || x === undefined || y === undefined || z === undefined) {
    return null;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return null;
  }
  const magSq = x * x + y * y + z * z;
  if (magSq < 0.5) return null;

  const angle = getScreenOrientationAngle();
  const isLandscape =
    angle === 90 ||
    angle === 270 ||
    angle === -90 ||
    window.innerWidth > window.innerHeight;

  if (isLandscape) {
    const tiltRad = Math.atan2(y, Math.sqrt(x * x + z * z));
    const tiltDeg = (tiltRad * 180) / Math.PI;
    return angle === 270 || angle === -90 ? -tiltDeg : tiltDeg;
  }

  // Portrait fallback using X gravity component
  const portraitRad = Math.atan2(-x, Math.sqrt(y * y + z * z));
  const portraitDeg = (portraitRad * 180) / Math.PI;
  return angle === 180 ? -portraitDeg : portraitDeg;
}

/**
 * Fallback Euler orientation reader used ONLY if `DeviceMotionEvent` is unavailable.
 */
function readFallbackOrientationDegrees(event: DeviceOrientationEvent): number | null {
  const angle = getScreenOrientationAngle();
  const isLandscape =
    angle === 90 ||
    angle === 270 ||
    angle === -90 ||
    window.innerWidth > window.innerHeight;

  if (isLandscape) {
    if (event.beta === null || event.beta === undefined) return null;
    const beta = Number(event.beta);
    if (!Number.isFinite(beta)) return null;
    return angle === 270 || angle === -90 ? -beta : beta;
  }

  if (event.gamma === null || event.gamma === undefined) return null;
  const gamma = Number(event.gamma);
  if (!Number.isFinite(gamma)) return null;
  return angle === 180 ? -gamma : gamma;
}

/**
 * Subscribes to calibrated, landscape-aware Gravity-Vector (`DeviceMotionEvent` / `DeviceOrientationEvent`) Tilt Steering:
 * - Auto-calibrates roll baseline on mount / race start (and resettable via `recenter()`).
 * - ±3.0° center deadzone so holding the phone steady keeps the meter at 0% with zero jitter.
 * - Progressive response curve (gentle micro-adjustments at small tilt angles for high-speed lane precision, full lock at ±28° tilt).
 * - Applies smooth low-pass filtering (alpha = 0.20) to eliminate hand jitter & oscillation.
 */
export function subscribeTiltSteering(
  steeringSensitivityPct: number,
  onUpdate: (state: TiltSteeringState) => void
): {
  recenter: () => void;
  unsubscribe: () => void;
} {
  const sensScale = Math.max(0.5, Math.min(1.5, (steeringSensitivityPct || 100) / 100));

  let hasBaseline = false;
  let hasReceivedSample = false;
  let usingGravityMotion = false;
  let baselineDeg = 0;
  let latestRawDeg = 0;
  let smoothedSteer = 0;

  const recenter = () => {
    if (hasReceivedSample) {
      baselineDeg = latestRawDeg;
      hasBaseline = true;
    } else {
      hasBaseline = false;
    }
    smoothedSteer = 0;
    onUpdate({
      steerNormalized: 0,
      rawDegrees: 0,
      sensorActive: hasReceivedSample,
    });
  };

  const handleOrientationChange = () => {
    // Recalibrate cleanly whenever landscape-left (90°) <-> landscape-right (270°) flips
    hasBaseline = false;
    smoothedSteer = 0;
    onUpdate({
      steerNormalized: 0,
      rawDegrees: 0,
      sensorActive: hasReceivedSample,
    });
  };

  const processRawTiltSample = (rawDeg: number) => {
    latestRawDeg = rawDeg;
    hasReceivedSample = true;

    if (!hasBaseline) {
      baselineDeg = rawDeg;
      hasBaseline = true;
      smoothedSteer = 0;
      onUpdate({
        steerNormalized: 0,
        rawDegrees: 0,
        sensorActive: true,
      });
      return;
    }

    const deltaDeg = rawDeg - baselineDeg;
    const absDeg = Math.abs(deltaDeg);

    let targetNorm = 0;
    if (absDeg > DEADZONE_DEG) {
      const effectiveSpan = Math.max(10.0, (MAX_TILT_DEG - DEADZONE_DEG) / sensScale);
      const u = Math.min(1.0, (absDeg - DEADZONE_DEG) / effectiveSpan);
      // Progressive response curve: gentle micro-adjustments at small tilt angles, full lock at 28°
      const progressive = 0.25 * u + 0.75 * Math.pow(u, 1.55);
      targetNorm = Math.sign(deltaDeg) * Math.min(1.0, progressive);
    }

    // Exponential low-pass filter (alpha = 0.20) keeps steady holding locked at 0%
    smoothedSteer = smoothedSteer + SMOOTH_ALPHA * (targetNorm - smoothedSteer);
    if (targetNorm === 0 && Math.abs(smoothedSteer) < 0.008) {
      smoothedSteer = 0;
    }

    onUpdate({
      steerNormalized: Math.max(-1.0, Math.min(1.0, smoothedSteer)),
      rawDegrees: deltaDeg,
      sensorActive: true,
    });
  };

  const handleDeviceMotion = (event: DeviceMotionEvent) => {
    const rawDeg = readGravityTiltDegrees(event);
    if (rawDeg === null) return;
    usingGravityMotion = true;
    processRawTiltSample(rawDeg);
  };

  const handleDeviceOrientationFallback = (event: DeviceOrientationEvent) => {
    if (usingGravityMotion) return;
    if (event.beta === null && event.gamma === null && event.alpha === null) return;
    const rawDeg = readFallbackOrientationDegrees(event);
    if (rawDeg === null) return;
    processRawTiltSample(rawDeg);
  };

  window.addEventListener('devicemotion', handleDeviceMotion, true);
  window.addEventListener('deviceorientation', handleDeviceOrientationFallback, true);
  window.addEventListener('orientationchange', handleOrientationChange);
  try {
    window.screen?.orientation?.addEventListener?.('change', handleOrientationChange);
  } catch {
    // ignore unsupported screen.orientation listeners
  }

  return {
    recenter,
    unsubscribe: () => {
      window.removeEventListener('devicemotion', handleDeviceMotion, true);
      window.removeEventListener('deviceorientation', handleDeviceOrientationFallback, true);
      window.removeEventListener('orientationchange', handleOrientationChange);
      try {
        window.screen?.orientation?.removeEventListener?.('change', handleOrientationChange);
      } catch {
        // ignore
      }
    },
  };
}
