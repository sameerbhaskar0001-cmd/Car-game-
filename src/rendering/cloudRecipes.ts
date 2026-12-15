import * as THREE from 'three';
import type { Phase1TimeOfDay, Phase1WeatherMode } from './lightingLook';
import { normalizePhase1TimeOfDay, normalizePhase1Weather } from './lightingLook';

/**
 * Volumetric Cloud Recipes, Archetypes & Precomputed Tileable Noise LUT —
 * adapted from LibreCorsa (`cloud-recipes.ts`) for landscape widescreen mobile 60 FPS.
 *
 * Supports all 5 LibreCorsa cloud archetypes:
 *  - `cumulus`       : Fair-weather sunlit domes with crisp flat bases
 *  - `towering`      : Dramatic tall golden-hour / sunset billowing heads
 *  - `stratocumulus` : Broad layered overcast cellular deck with silver breaks
 *  - `mackerel`      : High rippled altocumulus / cirrocumulus bands
 *  - `nimbostratus`  : Deep moody storm / rain cloud slab
 */

export type CloudArchetypeId =
  | 'cumulus'
  | 'towering'
  | 'stratocumulus'
  | 'mackerel'
  | 'nimbostratus';

export interface CloudLayerSpec {
  readonly scale: number;
  readonly thresholdLow: number;
  readonly thresholdHigh: number;
  readonly density: number;
  readonly speedMult: number;
}

export interface CloudWeatherRecipe {
  readonly weather: Phase1WeatherMode;
  readonly archetype: CloudArchetypeId;
  readonly highCirrus: CloudLayerSpec;
  readonly midDeck: CloudLayerSpec;
  readonly lowCumulus: CloudLayerSpec;
  readonly overcastBlend: number;
  readonly undersideDarkening: number;
  readonly silverLiningGain: number;
  /** Volumetric ray-march slab & shaping parameters (calibrated for landscape widescreen FOV) */
  readonly baseAltitudeKm: number;
  readonly topAltitudeKm: number;
  readonly coverage: number;
  readonly density: number;
  readonly erosion: number;
  readonly billowStrength: number;
  readonly mackerelBias: number;
  readonly anvilSpread: number;
  readonly shadowStrength: number;
}

export const CLOUD_WEATHER_RECIPES: Record<Phase1WeatherMode, CloudWeatherRecipe> = {
  clear: {
    weather: 'clear',
    archetype: 'cumulus',
    highCirrus: {
      scale: 0.44,
      thresholdLow: 0.46,
      thresholdHigh: 0.84,
      density: 0.42,
      speedMult: 0.42,
    },
    midDeck: {
      scale: 0.62,
      thresholdLow: 0.48,
      thresholdHigh: 0.80,
      density: 0.56,
      speedMult: 0.72,
    },
    lowCumulus: {
      scale: 0.84,
      thresholdLow: 0.44,
      thresholdHigh: 0.76,
      density: 0.68,
      speedMult: 1.0,
    },
    overcastBlend: 0.04,
    undersideDarkening: 0.24,
    silverLiningGain: 1.55,
    baseAltitudeKm: 1.15,
    topAltitudeKm: 2.85,
    coverage: 0.44,
    density: 0.92,
    erosion: 0.42,
    billowStrength: 0.78,
    mackerelBias: 0.16,
    anvilSpread: 0.18,
    shadowStrength: 0.24,
  },
  overcast: {
    weather: 'overcast',
    archetype: 'stratocumulus',
    highCirrus: {
      scale: 0.38,
      thresholdLow: 0.28,
      thresholdHigh: 0.72,
      density: 0.54,
      speedMult: 0.52,
    },
    midDeck: {
      scale: 0.58,
      thresholdLow: 0.24,
      thresholdHigh: 0.66,
      density: 0.86,
      speedMult: 0.82,
    },
    lowCumulus: {
      scale: 0.76,
      thresholdLow: 0.30,
      thresholdHigh: 0.68,
      density: 0.78,
      speedMult: 1.08,
    },
    overcastBlend: 0.52,
    undersideDarkening: 0.48,
    silverLiningGain: 0.96,
    baseAltitudeKm: 0.95,
    topAltitudeKm: 2.35,
    coverage: 0.76,
    density: 1.16,
    erosion: 0.30,
    billowStrength: 0.52,
    mackerelBias: 0.22,
    anvilSpread: 0.42,
    shadowStrength: 0.34,
  },
  light_rain: {
    weather: 'light_rain',
    archetype: 'nimbostratus',
    highCirrus: {
      scale: 0.36,
      thresholdLow: 0.20,
      thresholdHigh: 0.64,
      density: 0.58,
      speedMult: 0.62,
    },
    midDeck: {
      scale: 0.54,
      thresholdLow: 0.18,
      thresholdHigh: 0.60,
      density: 0.92,
      speedMult: 0.95,
    },
    lowCumulus: {
      scale: 0.72,
      thresholdLow: 0.22,
      thresholdHigh: 0.60,
      density: 0.88,
      speedMult: 1.24,
    },
    overcastBlend: 0.68,
    undersideDarkening: 0.64,
    silverLiningGain: 0.58,
    baseAltitudeKm: 0.78,
    topAltitudeKm: 2.45,
    coverage: 0.86,
    density: 1.38,
    erosion: 0.24,
    billowStrength: 0.44,
    mackerelBias: 0.08,
    anvilSpread: 0.58,
    shadowStrength: 0.26,
  },
  heavy_storm: {
    weather: 'heavy_storm',
    archetype: 'nimbostratus',
    highCirrus: {
      scale: 0.32,
      thresholdLow: 0.12,
      thresholdHigh: 0.54,
      density: 0.68,
      speedMult: 0.76,
    },
    midDeck: {
      scale: 0.48,
      thresholdLow: 0.10,
      thresholdHigh: 0.50,
      density: 0.96,
      speedMult: 1.15,
    },
    lowCumulus: {
      scale: 0.64,
      thresholdLow: 0.14,
      thresholdHigh: 0.52,
      density: 0.96,
      speedMult: 1.48,
    },
    overcastBlend: 0.84,
    undersideDarkening: 0.82,
    silverLiningGain: 0.36,
    baseAltitudeKm: 0.64,
    topAltitudeKm: 2.95,
    coverage: 0.95,
    density: 1.65,
    erosion: 0.18,
    billowStrength: 0.62,
    mackerelBias: 0.04,
    anvilSpread: 0.72,
    shadowStrength: 0.22,
  },
};

export function getCloudWeatherRecipe(weather?: Phase1WeatherMode | string | null): CloudWeatherRecipe {
  return CLOUD_WEATHER_RECIPES[normalizePhase1Weather(weather)];
}

/**
 * Selects the exact LibreCorsa cloud archetype & volumetric parameters for any
 * (Weather x TimeOfDay) pairing so Dawn, Golden Hour, Sunset, Overcast, and Heavy Storm
 * each showcase distinct, unmistakable silhouettes in landscape widescreen framing.
 */
export function getCloudRecipeForCondition(
  weather?: Phase1WeatherMode | string | null,
  tod?: Phase1TimeOfDay | string | null
): CloudWeatherRecipe {
  const safeWeather = normalizePhase1Weather(weather);
  const safeTod = normalizePhase1TimeOfDay(tod);
  const base = CLOUD_WEATHER_RECIPES[safeWeather];

  if (safeWeather === 'clear') {
    if (safeTod === 'golden_hour' || safeTod === 'sunset') {
      // Towering dramatic sunlit cumulus heads with strong silver/amber rims
      return {
        ...base,
        archetype: 'towering',
        baseAltitudeKm: 1.05,
        topAltitudeKm: 3.35,
        coverage: 0.50,
        density: 1.12,
        erosion: 0.38,
        billowStrength: 0.94,
        mackerelBias: 0.12,
        anvilSpread: 0.46,
        silverLiningGain: 1.85,
        shadowStrength: 0.28,
      };
    }
    if (safeTod === 'dawn' || safeTod === 'twilight') {
      // High-altitude mackerel / rippled altocumulus bands catching rose/violet horizon light
      return {
        ...base,
        archetype: 'mackerel',
        baseAltitudeKm: 1.25,
        topAltitudeKm: 2.55,
        coverage: 0.48,
        density: 0.86,
        erosion: 0.46,
        billowStrength: 0.48,
        mackerelBias: 0.84,
        anvilSpread: 0.28,
        silverLiningGain: 1.68,
        shadowStrength: 0.18,
      };
    }
  }

  return base;
}

export interface CloudQualityBudget {
  readonly layers: number;
  readonly octaves: number;
  readonly rayMarchSteps: number;
  readonly sunShadowSamples: number;
  readonly cloudShadowsEnabled: boolean;
}

export function getCloudQualityBudget(tier: 'low' | 'medium' | 'high' | string): CloudQualityBudget {
  const norm = String(tier || 'medium').toLowerCase();
  if (norm === 'low') {
    return {
      layers: 1,
      octaves: 2,
      rayMarchSteps: 0, // Crisp 2D atmospheric sky + sun/moon disc + fast 1-tap veil
      sunShadowSamples: 0,
      cloudShadowsEnabled: false,
    };
  }
  if (norm === 'high' || norm === 'ultra') {
    return {
      layers: 3,
      octaves: 4,
      rayMarchSteps: 16, // 16-step volumetric ray-march + animated road cloud shadow modulation
      sunShadowSamples: 2,
      cloudShadowsEnabled: true,
    };
  }
  return {
    layers: 2,
    octaves: 3,
    rayMarchSteps: 8, // 8-step volumetric ray-march with Beer-Lambert + Henyey-Greenstein silver lining
    sunShadowSamples: 1,
    cloudShadowsEnabled: false,
  };
}

// ---------------------------------------------------------------------------
// Precomputed 128x128 Tileable 4-Channel Procedural Cloud Lookup DataTexture
// ---------------------------------------------------------------------------

let _cachedCloudLutTexture: THREE.DataTexture | null = null;

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  const n = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function periodicValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3.0 - 2.0 * fx);
  const sy = fy * fy * (3.0 - 2.0 * fy);

  const a = hash2Periodic(ix, iy, period, seed);
  const b = hash2Periodic(ix + 1, iy, period, seed);
  const c = hash2Periodic(ix, iy + 1, period, seed);
  const d = hash2Periodic(ix + 1, iy + 1, period, seed);

  return (a + (b - a) * sx) * (1.0 - sy) + (c + (d - c) * sx) * sy;
}

function periodicWorley(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let minDistSq = 10.0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const rx = hash2Periodic(cx, cy, cells, seed);
      const ry = hash2Periodic(cx, cy, cells, seed + 19.3);
      const dx = cx + rx - x;
      const dy = cy + ry - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < minDistSq) minDistSq = d2;
    }
  }
  return Math.max(0.0, Math.min(1.0, 1.0 - Math.sqrt(minDistSq)));
}

/**
 * Creates (and caches) a lightweight 128x128 tileable RGBA noise DataTexture for fast
 * mobile volumetric cloud ray-marching & synchronized road cloud-shadow sampling:
 *   R = multi-octave macro density fBm
 *   G = inverted-Worley cumulus billow lobes
 *   B = fine erosion & mackerel ripple detail
 *   A = macro weather patch coverage mask
 */
export function getSharedCloudLookupTexture(): THREE.DataTexture {
  if (_cachedCloudLutTexture) {
    return _cachedCloudLutTexture;
  }

  const size = 128;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // R: 3-octave periodic macro Perlin-style fBm
      const fbm =
        periodicValueNoise(u, v, 4, 1.1) * 0.56 +
        periodicValueNoise(u, v, 8, 5.7) * 0.29 +
        periodicValueNoise(u, v, 16, 13.4) * 0.15;

      // G: 2-octave inverted Worley puffs (gives cauliflower cloud tops!)
      const worley =
        periodicWorley(u, v, 6, 21.3) * 0.68 +
        periodicWorley(u, v, 12, 41.8) * 0.32;

      // B: fine edge erosion + directional mackerel wave
      const fine =
        periodicValueNoise(u, v, 16, 61.2) * 0.55 +
        periodicWorley(u, v, 16, 83.5) * 0.45;

      // A: broad macro coverage field so sky has natural open blue pockets & dense fronts
      const coverage =
        periodicValueNoise(u, v, 2, 97.1) * 0.65 +
        periodicValueNoise(u, v, 4, 113.9) * 0.35;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(1, fbm)) * 255);
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, worley)) * 255);
      data[idx + 2] = Math.round(Math.max(0, Math.min(1, fine)) * 255);
      data[idx + 3] = Math.round(Math.max(0, Math.min(1, coverage)) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;

  _cachedCloudLutTexture = tex;
  return tex;
}
