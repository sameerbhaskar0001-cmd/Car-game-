export interface TiltSteeringState {
  steerNormalized: number; // -1.0 (Full Left) .. +1.0 (Full Right)
  rawDegrees: number;
  sensorActive: boolean;
}

const DEADZONE_DEG = 3.0;
const MAX_TILT_DEG = 18.0;
const SMOOTH_ALPHA = 0.18;

/**
 * Requests iOS / WebView DeviceOrientation permission if required.
 */
export async function requestMotionSensorPermissions(): Promise<boolean> {
  try {
    const DevOrient = (window as unknown as {
      DeviceOrientationEvent?: {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
    }).DeviceOrientationEvent;
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      const res = await DevOrient.requestPermission();
      return res === 'granted';
    }
  } catch {
    // ignore permission check errors on unsupported browsers
  }
  return true;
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
 * Landscape-aware tilt axis extraction:
 * - Landscape: reads `event.beta` (inverted when `screen.orientation.angle === 270` or `-90`)
 * - Portrait fallback: reads `event.gamma` (inverted if upside-down `180`)
 */
function readRawTiltDegrees(event: DeviceOrientationEvent): number | null {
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
 * Subscribes to calibrated, landscape-aware DeviceOrientationEvent Tilt Steering:
 * - Auto-calibrates baseline angle on mount / race start (and resettable via `recenter()`).
 * - ±3° center deadzone so holding the phone steady drives dead straight.
 * - Maps up to ±18° tilt using a responsive pow(u, 1.25) * 1.35 curve scaled by Steering Sensitivity.
 * - Applies exponential low-pass smoothing (alpha = 0.18) to eliminate hand jitter.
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

  const handleDeviceOrientation = (event: DeviceOrientationEvent) => {
    if (event.beta === null && event.gamma === null && event.alpha === null) return;
    const rawDeg = readRawTiltDegrees(event);
    if (rawDeg === null) return;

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
      const effectiveSpan = Math.max(6.0, (MAX_TILT_DEG - DEADZONE_DEG) / sensScale);
      const u = Math.min(1.0, (absDeg - DEADZONE_DEG) / effectiveSpan);
      targetNorm = Math.sign(deltaDeg) * Math.min(1.0, Math.pow(u, 1.25) * 1.35);
    }

    // Exponential low-pass filter (alpha = 0.18) eliminates hand jitter & oscillation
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

  window.addEventListener('deviceorientation', handleDeviceOrientation, true);
  window.addEventListener('orientationchange', handleOrientationChange);
  try {
    window.screen?.orientation?.addEventListener?.('change', handleOrientationChange);
  } catch {
    // ignore unsupported screen.orientation listeners
  }

  return {
    recenter,
    unsubscribe: () => {
      window.removeEventListener('deviceorientation', handleDeviceOrientation, true);
      window.removeEventListener('orientationchange', handleOrientationChange);
      try {
        window.screen?.orientation?.removeEventListener?.('change', handleOrientationChange);
      } catch {
        // ignore
      }
    },
  };
}
