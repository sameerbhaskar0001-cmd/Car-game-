import * as THREE from 'three';

/**
 * Centralized World-Scale Bridge for Chase Master (LibreCorsa Deep Upgrade — Part 1).
 *
 * Our world geometry operates at `WORLD_UNITS_PER_METER = 0.003388` (~295.16 real meters
 * per world unit). Every physical shader (volumetric sky, horizon fog, wet asphalt ripples,
 * anisotropic streetlamp streaks, headlight pools, and live reflection probes) binds these
 * exact shared uniforms so distances, wave frequencies, and specular falloffs stay physically
 * consistent in real-world meters across straight highways, curved circuits, and drift arenas.
 */

export const WORLD_UNITS_PER_METER = 0.003388;
export const METERS_PER_WORLD_UNIT = 1.0 / WORLD_UNITS_PER_METER; // ~295.159386 m / wu

export function metersToWorldUnits(meters: number): number {
  return meters * WORLD_UNITS_PER_METER;
}

export function worldUnitsToMeters(worldUnits: number): number {
  return worldUnits * METERS_PER_WORLD_UNIT;
}

export interface WorldScaleUniforms {
  uMetersPerUnit: { value: number };
  uWorldUnitsPerMeter: { value: number };
}

export const sharedWorldScaleUniforms: WorldScaleUniforms = {
  uMetersPerUnit: { value: METERS_PER_WORLD_UNIT },
  uWorldUnitsPerMeter: { value: WORLD_UNITS_PER_METER },
};

export function bindWorldScaleUniforms(target: Record<string, THREE.IUniform>): void {
  target.uMetersPerUnit = sharedWorldScaleUniforms.uMetersPerUnit;
  target.uWorldUnitsPerMeter = sharedWorldScaleUniforms.uWorldUnitsPerMeter;
}

export const WORLD_SCALE_GLSL_HEADER = /* glsl */ `
uniform float uMetersPerUnit;
uniform float uWorldUnitsPerMeter;
`;
