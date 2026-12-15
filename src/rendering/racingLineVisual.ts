import * as THREE from 'three';

/**
 * Progressive Drying Racing-Line & Rubbered-Groove State Controller
 * Directly adapted from LibreCorsa (`racing-line-visual.ts`) for Chase Master's
 * Highway Rush multi-lane tarmac and Circuit tracks (`WORLD_UNITS_PER_METER = 0.003388`).
 *
 * Drives two tightly coupled visual effects with ZERO per-frame allocations:
 *  1. Wet-weather progressive drying groove: as cars drive through rain/wet tarmac,
 *     the wheel-track groove along the driven racing line dries faster (darker matte
 *     high-grip ribbon flanked by glossy mirror puddles on the outer wet asphalt).
 *  2. Dry-weather subtle rubbered-in racing groove: darkened tyre-rubber strip along
 *     high-speed lanes / apex line.
 */

export interface DryingLineState {
  enabled: boolean;
  dryingProgress01: number; // 0 = freshly soaked uniform wet road, 1 = clear dried high-grip groove
  rubberDensity01: number;  // 0..1 dry-condition rubbered groove contrast
  roadHalfWidthM: number;   // physical half-width of road in meters
  laneMode: 'highway' | 'circuit';
  grooveOffsetM: number;    // lateral offset of active racing groove in meters
}

export interface RacingLineController {
  state: DryingLineState;
  setQuality: (tier: 'low' | 'medium' | 'high') => void;
  setTrackProfile: (isHighway: boolean, halfWidthWu: number) => void;
  update: (dt: number, wet01: number, rainIntensity01: number, speedKmh: number, lateralOffsetM?: number) => void;
  reset: () => void;
}

const METERS_PER_WU = 1.0 / 0.003388;

export function createRacingLineController(): RacingLineController {
  const state: DryingLineState = {
    enabled: true,
    dryingProgress01: 0.58,
    rubberDensity01: 0.42,
    roadHalfWidthM: 6.8,
    laneMode: 'highway',
    grooveOffsetM: 0.0,
  };

  return {
    state,
    setQuality(tier: 'low' | 'medium' | 'high') {
      // Per Phase 1B quality spec: full drying racing line active on High quality
      state.enabled = tier === 'high';
    },
    setTrackProfile(isHighway: boolean, halfWidthWu: number) {
      state.laneMode = isHighway ? 'highway' : 'circuit';
      const meters = halfWidthWu * METERS_PER_WU;
      state.roadHalfWidthM = THREE.MathUtils.clamp(Number.isFinite(meters) ? meters : 6.8, 3.8, 16.0);
    },
    update(dt: number, wet01: number, rainIntensity01: number, speedKmh: number, lateralOffsetM = 0.0) {
      const safeDt = Math.min(Math.max(dt, 0), 0.05);
      const speed01 = THREE.MathUtils.clamp(Math.abs(speedKmh) / 220.0, 0, 1);

      if (wet01 > 0.05) {
        // In light rain / damp roads, tyre traffic carves a strong dark dried ribbon (0.65..0.92).
        // In heavy storms, standing water fights back slightly while wheel tracks still stay clearly legible (0.48..0.72).
        const targetDry = THREE.MathUtils.clamp(
          0.78 - rainIntensity01 * 0.24 + speed01 * 0.16,
          0.42,
          0.95
        );
        state.dryingProgress01 = THREE.MathUtils.lerp(
          state.dryingProgress01,
          targetDry,
          1.0 - Math.exp(-safeDt * 0.65)
        );
      } else {
        state.dryingProgress01 = THREE.MathUtils.lerp(
          state.dryingProgress01,
          0.0,
          1.0 - Math.exp(-safeDt * 1.2)
        );
      }

      // Smoothly track slight groove bias on circuits while keeping highway multi-lane tracks centered
      const targetOffset =
        state.laneMode === 'circuit'
          ? THREE.MathUtils.clamp(lateralOffsetM * 0.35, -state.roadHalfWidthM * 0.45, state.roadHalfWidthM * 0.45)
          : 0.0;
      state.grooveOffsetM = THREE.MathUtils.lerp(
        state.grooveOffsetM,
        targetOffset,
        1.0 - Math.exp(-safeDt * 1.5)
      );
    },
    reset() {
      state.dryingProgress01 = 0.58;
      state.grooveOffsetM = 0.0;
    },
  };
}
