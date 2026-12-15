/**
 * Procedural Cloud Recipes — adapted from LibreCorsa (`cloud-recipes.ts`).
 *
 * Calibrated for Chase Master Phase 1 Visual Polish:
 *  - Lower cloud altitudes and richer cumulus/mid-layer contrast so drifting multi-layer clouds
 *    are unmistakably visible inside the mobile landscape driving camera frustum
 *  - Dramatic warm rim-lit banks in Dawn & Sunset, rich moody layered overcast/storm decks in Rain
 *  - Automatic Graphics Quality tier budgets (`Low` / `Medium` / `High`)
 */

import type { Phase1WeatherMode } from './lightingLook';

export interface CloudLayerRecipe {
  /** Base UV scale of the cloud noise field */
  readonly scale: number;
  /** Threshold below which the sky stays clear [0..1] */
  readonly thresholdLow: number;
  /** Threshold where cloud opacity saturates [0..1] */
  readonly thresholdHigh: number;
  /** Wind drift multiplier relative to wind speed */
  readonly driftScale: number;
  /** Maximum optical density of this layer */
  readonly density: number;
}

export interface CloudWeatherRecipe {
  readonly id: Phase1WeatherMode;
  readonly highCirrus: CloudLayerRecipe;
  readonly midDeck: CloudLayerRecipe;
  readonly lowCumulus: CloudLayerRecipe;
  /** Softness of overcast deck wash [0..1] */
  readonly overcastBlend: number;
  /** Shadow darkness on cloud undersides [0..1] */
  readonly undersideDarkening: number;
  /** Silver-lining forward scatter boost around the sun */
  readonly silverLiningGain: number;
}

export const CLOUD_WEATHER_RECIPES: Record<Phase1WeatherMode, CloudWeatherRecipe> = {
  clear: {
    id: 'clear',
    highCirrus: {
      scale: 0.42,
      thresholdLow: 0.46,
      thresholdHigh: 0.84,
      driftScale: 0.42,
      density: 0.44,
    },
    midDeck: {
      scale: 0.56,
      thresholdLow: 0.50,
      thresholdHigh: 0.82,
      driftScale: 0.65,
      density: 0.48,
    },
    lowCumulus: {
      scale: 0.78,
      thresholdLow: 0.48,
      thresholdHigh: 0.80,
      driftScale: 0.92,
      density: 0.58,
    },
    overcastBlend: 0.04,
    undersideDarkening: 0.28,
    silverLiningGain: 1.48,
  },
  overcast: {
    id: 'overcast',
    highCirrus: {
      scale: 0.36,
      thresholdLow: 0.24,
      thresholdHigh: 0.68,
      driftScale: 0.46,
      density: 0.66,
    },
    midDeck: {
      scale: 0.46,
      thresholdLow: 0.22,
      thresholdHigh: 0.66,
      driftScale: 0.76,
      density: 0.88,
    },
    lowCumulus: {
      scale: 0.66,
      thresholdLow: 0.26,
      thresholdHigh: 0.68,
      driftScale: 1.05,
      density: 0.84,
    },
    overcastBlend: 0.52,
    undersideDarkening: 0.54,
    silverLiningGain: 0.85,
  },
  light_rain: {
    id: 'light_rain',
    highCirrus: {
      scale: 0.34,
      thresholdLow: 0.18,
      thresholdHigh: 0.62,
      driftScale: 0.54,
      density: 0.74,
    },
    midDeck: {
      scale: 0.44,
      thresholdLow: 0.16,
      thresholdHigh: 0.60,
      driftScale: 0.94,
      density: 0.94,
    },
    lowCumulus: {
      scale: 0.62,
      thresholdLow: 0.20,
      thresholdHigh: 0.62,
      driftScale: 1.24,
      density: 0.92,
    },
    overcastBlend: 0.68,
    undersideDarkening: 0.64,
    silverLiningGain: 0.48,
  },
  heavy_storm: {
    id: 'heavy_storm',
    highCirrus: {
      scale: 0.32,
      thresholdLow: 0.12,
      thresholdHigh: 0.54,
      driftScale: 0.66,
      density: 0.82,
    },
    midDeck: {
      scale: 0.42,
      thresholdLow: 0.10,
      thresholdHigh: 0.54,
      driftScale: 1.18,
      density: 0.98,
    },
    lowCumulus: {
      scale: 0.58,
      thresholdLow: 0.14,
      thresholdHigh: 0.56,
      driftScale: 1.52,
      density: 0.98,
    },
    overcastBlend: 0.80,
    undersideDarkening: 0.78,
    silverLiningGain: 0.26,
  },
};

export interface CloudQualityBudget {
  readonly octaves: number;
  readonly layers: 1 | 2 | 3;
  readonly detailScale: number;
}

export const CLOUD_QUALITY_BUDGETS: Record<'low' | 'medium' | 'high', CloudQualityBudget> = {
  low: { octaves: 2, layers: 2, detailScale: 0.78 },
  medium: { octaves: 3, layers: 2, detailScale: 1.0 },
  high: { octaves: 4, layers: 3, detailScale: 1.0 },
};

export function getCloudWeatherRecipe(weather: Phase1WeatherMode): CloudWeatherRecipe {
  return CLOUD_WEATHER_RECIPES[weather] || CLOUD_WEATHER_RECIPES.clear;
}

export function getCloudQualityBudget(tier: string): CloudQualityBudget {
  const key = String(tier || 'medium').toLowerCase();
  if (key === 'low') return CLOUD_QUALITY_BUDGETS.low;
  if (key === 'high') return CLOUD_QUALITY_BUDGETS.high;
  return CLOUD_QUALITY_BUDGETS.medium;
}
