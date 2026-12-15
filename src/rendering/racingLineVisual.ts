import * as THREE from 'three';
import { WORLD_UNITS_PER_METER } from './worldScale';

/**
 * Progressive Drying Racing Line & Curved-Track Rubber Groove Controller —
 * adapted from LibreCorsa (`racing-line-visual.ts`) for Chase Master.
 *
 * Drives the UV-mapped curved-track & highway drying line in `asphaltSheen.ts`:
 *  - Wet roads show a darker, slightly rougher dried high-grip racing groove
 *    following the road's curved lateral UV (`vLc26RoadUv.x`)
 *  - High-speed driving & traffic progressively expand the dried groove while
 *    heavy rain pushes surface moisture back onto the track
 */

export interface RacingLineVisualState {
  dryingProgress01: number;
  rubberDensity01: number;
  roadHalfWidthM: number;
  grooveOffsetM: number;
  useUvLateral: boolean;
}

export interface RacingLineController {
  readonly state: RacingLineVisualState;
  setQuality(tier: 'low' | 'medium' | 'high' | string): void;
  setTrackProfile(isHighway: boolean, roadHalfWidthWu: number, useUvLateral?: boolean): void;
  update(
    dt: number,
    wetness01: number,
    rainIntensity01: number,
    playerSpeedMs: number,
    playerLateralM: number
  ): void;
  reset(): void;
}

export function createRacingLineController(): RacingLineController {
  let qualityScale = 1.0;

  const state: RacingLineVisualState = {
    dryingProgress01: 0.65,
    rubberDensity01: 0.42,
    roadHalfWidthM: 9.0,
    grooveOffsetM: 0.0,
    useUvLateral: true,
  };

  return {
    state,
    setQuality(tier: 'low' | 'medium' | 'high' | string) {
      const norm = String(tier || 'medium').toLowerCase();
      qualityScale = norm === 'low' ? 0.65 : norm === 'high' || norm === 'ultra' ? 1.08 : 1.0;
    },
    setTrackProfile(isHighway: boolean, roadHalfWidthWu: number, useUvLateral = true) {
      const meters = roadHalfWidthWu / WORLD_UNITS_PER_METER;
      state.roadHalfWidthM = Number.isFinite(meters) && meters > 2.0 ? meters : isHighway ? 9.0 : 8.2;
      state.rubberDensity01 = isHighway ? 0.46 : 0.60;
      state.useUvLateral = useUvLateral;
    },
    update(dt, wetness01, rainIntensity01, playerSpeedMs, playerLateralM) {
      const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
      const speedFactor = THREE.MathUtils.clamp(playerSpeedMs / 48.0, 0.0, 1.35);

      // Progressive drying equilibrium: cars clear standing water along driven lanes;
      // heavy rain pulls moisture back across the groove.
      const dryTarget = THREE.MathUtils.clamp(
        (0.76 - rainIntensity01 * 0.28 + speedFactor * 0.16) * qualityScale,
        0.22,
        0.95
      );
      const dryRate = wetness01 > 0.05 ? 0.26 : 0.45;
      state.dryingProgress01 = THREE.MathUtils.lerp(
        state.dryingProgress01,
        dryTarget,
        1.0 - Math.exp(-safeDt * dryRate)
      );

      // Subtle lateral follow along player's chosen racing line (clamped strictly inside road width)
      const clampedLat = THREE.MathUtils.clamp(
        playerLateralM || 0,
        -state.roadHalfWidthM * 0.55,
        state.roadHalfWidthM * 0.55
      );
      state.grooveOffsetM = THREE.MathUtils.lerp(
        state.grooveOffsetM,
        clampedLat,
        1.0 - Math.exp(-safeDt * 0.42)
      );
    },
    reset() {
      state.dryingProgress01 = 0.65;
      state.grooveOffsetM = 0.0;
    },
  };
}
