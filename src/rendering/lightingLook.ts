import * as THREE from 'three';

/**
 * Lighting & Atmosphere Look Tables — adapted from LibreCorsa (`lighting-look.ts`)
 * Drives Chase Master's 7 Times of Day × 4 Weather Modes with:
 * - Elevation-keyed SKY_FILL clear-sky hemisphere color curve
 * - Realistic sun elevation & azimuth vectors for dramatic driving silhouettes
 * - Quality-scaled sun shadow configuration (Low: off, Medium: 1024, High: 2048)
 * - Auto-headlight & taillight triggering in Twilight, Midnight, Light Rain, and Heavy Storm
 */

export type Phase1TimeOfDay =
  | 'dawn'
  | 'morning'
  | 'noon'
  | 'golden_hour'
  | 'sunset'
  | 'twilight'
  | 'midnight';

export type Phase1WeatherMode = 'clear' | 'overcast' | 'light_rain' | 'heavy_storm';

export const SEVEN_TIMES_OF_DAY: readonly Phase1TimeOfDay[] = [
  'dawn',
  'morning',
  'noon',
  'golden_hour',
  'sunset',
  'twilight',
  'midnight',
] as const;

export const FOUR_WEATHER_MODES: readonly Phase1WeatherMode[] = [
  'clear',
  'overcast',
  'light_rain',
  'heavy_storm',
] as const;

export const TIME_OF_DAY_LABELS: Record<Phase1TimeOfDay, string> = {
  dawn: 'Dawn',
  morning: 'Morning',
  noon: 'Noon',
  golden_hour: 'Golden Hour',
  sunset: 'Sunset',
  twilight: 'Twilight',
  midnight: 'Midnight',
};

export const WEATHER_MODE_LABELS: Record<Phase1WeatherMode, string> = {
  clear: 'Clear',
  overcast: 'Overcast',
  light_rain: 'Light Rain',
  heavy_storm: 'Heavy Storm',
};

/** Normalizes both new 7-TOD values and legacy 4-TOD values ('day' -> 'noon', 'night' -> 'midnight') */
export function normalizePhase1TimeOfDay(raw?: string | null): Phase1TimeOfDay {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (
    s === 'dawn' ||
    s === 'morning' ||
    s === 'noon' ||
    s === 'golden_hour' ||
    s === 'sunset' ||
    s === 'twilight' ||
    s === 'midnight'
  ) {
    return s;
  }
  if (s === 'day' || s === 'bright' || s === 'midday') return 'noon';
  if (s === 'night') return 'midnight';
  if (s === 'dusk' || s === 'evening') return 'twilight';
  if (s === 'golden' || s === 'afternoon') return 'golden_hour';
  if (s === 'fog') return 'dawn';
  return 'noon';
}

/** Normalizes both new 4-Weather values and legacy weather IDs ('dust'/'mist'/'drizzle') */
export function normalizePhase1Weather(raw?: string | null): Phase1WeatherMode {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (s === 'clear' || s === 'overcast' || s === 'light_rain' || s === 'heavy_storm') {
    return s;
  }
  if (s === 'sunny' || s === 'dry' || s === 'dust') return 'clear';
  if (s === 'mist' || s === 'fog' || s === 'cloudy') return 'overcast';
  if (s === 'drizzle' || s === 'rain' || s === 'wet') return 'light_rain';
  if (s === 'storm' || s === 'heavy_rain' || s === 'thunderstorm') return 'heavy_storm';
  return 'clear';
}

/** Map 7 Times of Day to legacy 4-bucket key for biome prop toggles (streetlamps, skyline windows, etc.) */
export function toLegacyTodBucket(tod: Phase1TimeOfDay): 'dawn' | 'day' | 'sunset' | 'night' {
  switch (tod) {
    case 'dawn':
      return 'dawn';
    case 'morning':
    case 'noon':
      return 'day';
    case 'golden_hour':
    case 'sunset':
      return 'sunset';
    case 'twilight':
    case 'midnight':
      return 'night';
  }
}

// ---------------------------------------------------------------------------
// LibreCorsa `lighting-look.ts` SKY_FILL & SOFT_SHADOW Parameters
// ---------------------------------------------------------------------------

export const SKY_FILL = {
  /** Hemisphere sky colour along clear-sky solar elevation (degrees, hex) */
  clearSky: [
    [-2, 0x8a8fc4],
    [4, 0x9fb0dc],
    [14, 0x93b4e6],
    [35, 0x7fa8ec],
    [70, 0x6f9ff0],
  ] as readonly (readonly [number, number])[],
  dayShare: 0.85,
  groundShare: 0.35,
  groundColor: 0x8a7a5c,
  minimum: 0.08,
} as const;

export const SOFT_SHADOW = {
  low: { enabled: false, mapSize: 0, radius: 0 },
  medium: { enabled: true, mapSize: 1024, radius: 1.6 },
  high: { enabled: true, mapSize: 2048, radius: 2.2 },
} as const;

const _skyColA = new THREE.Color();
const _skyColB = new THREE.Color();

/** Evaluates LibreCorsa's elevation-keyed clear-sky hemisphere color into `out` (zero allocation). */
export function sampleClearSkyFillColor(elevationDeg: number, out: THREE.Color): THREE.Color {
  const keys = SKY_FILL.clearSky;
  if (elevationDeg <= keys[0][0]) {
    return out.setHex(keys[0][1]);
  }
  const last = keys[keys.length - 1];
  if (elevationDeg >= last[0]) {
    return out.setHex(last[1]);
  }
  for (let i = 0; i < keys.length - 1; i++) {
    const [e0, c0] = keys[i];
    const [e1, c1] = keys[i + 1];
    if (elevationDeg >= e0 && elevationDeg <= e1) {
      const t = (elevationDeg - e0) / Math.max(0.001, e1 - e0);
      _skyColA.setHex(c0);
      _skyColB.setHex(c1);
      return out.lerpColors(_skyColA, _skyColB, t);
    }
  }
  return out.setHex(last[1]);
}

// ---------------------------------------------------------------------------
// 7 Times of Day Presets
// ---------------------------------------------------------------------------

export interface TimeOfDayLightingPreset {
  readonly id: Phase1TimeOfDay;
  readonly label: string;
  /** Physical solar elevation angle in degrees (negative = below horizon) */
  readonly sunElevationDeg: number;
  /** Azimuth in degrees relative to -Z driving heading (+ = right, - = left) */
  readonly sunAzimuthDeg: number;
  /** Normalized directional light vector (points toward light source: sun by day, moon at midnight) */
  readonly lightDir: readonly [number, number, number];
  /** Physical sun/moon color hex */
  readonly sunColor: number;
  /** Base directional light intensity */
  readonly sunIntensity: number;
  /** Hemisphere sky fill color (modulated with SKY_FILL curve) */
  readonly hemiSkyColor: number;
  /** Hemisphere ground bounce color */
  readonly hemiGroundColor: number;
  /** Base hemisphere fill intensity */
  readonly hemiIntensity: number;
  /** Clear-sky fog / horizon color */
  readonly fogColor: number;
  /** Base fog density for straight highways (world units) */
  readonly highwayFogDensity: number;
  /** Base fog density for winding SlowRoads tracks */
  readonly circuitFogDensity: number;
  /** Base fog density for GLB drift circuit */
  readonly driftFogDensity: number;
  /** Calibrated GT7 tone-mapping exposure */
  readonly exposure: number;
  /** Environment IBL intensity */
  readonly envIntensity: number;
  /** Sky zenith / mid / horizon colors for atmospheric scattering blend */
  readonly skyZenith: number;
  readonly skyMid: number;
  readonly skyHorizon: number;
  readonly sunGlowColor: number;
  /** Visual flags */
  readonly twilightFactor: number;
  readonly sunsetFactor: number;
  readonly nightFactor: number;
  readonly starVisibility: number;
  readonly moonVisibility: number;
  readonly headlightsAutoOn: boolean;
  readonly streetLightsOn: boolean;
}

function dirFromElevAzim(elevDeg: number, azimDeg: number): readonly [number, number, number] {
  const el = (elevDeg * Math.PI) / 180;
  const az = (azimDeg * Math.PI) / 180;
  const cosEl = Math.cos(el);
  const x = Math.sin(az) * cosEl;
  const y = Math.sin(el);
  const z = -Math.cos(az) * cosEl;
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

export const TIME_OF_DAY_PRESETS: Record<Phase1TimeOfDay, TimeOfDayLightingPreset> = {
  dawn: {
    id: 'dawn',
    label: 'Dawn',
    sunElevationDeg: 5.5,
    sunAzimuthDeg: 24,
    lightDir: dirFromElevAzim(10.5, 24),
    sunColor: 0xffc694,
    sunIntensity: 1.55,
    hemiSkyColor: 0x9fb0dc,
    hemiGroundColor: 0x4b4248,
    hemiIntensity: 0.62,
    fogColor: 0xd8bfd0,
    highwayFogDensity: 0.34,
    circuitFogDensity: 1.68,
    driftFogDensity: 0.14,
    exposure: 0.94,
    envIntensity: 0.90,
    skyZenith: 0x1e3264,
    skyMid: 0x6277a8,
    skyHorizon: 0xf4bfa4,
    sunGlowColor: 0xffd29d,
    twilightFactor: 0.32,
    sunsetFactor: 0.58,
    nightFactor: 0.18,
    starVisibility: 0.14,
    moonVisibility: 0.0,
    headlightsAutoOn: false,
    streetLightsOn: true,
  },
  morning: {
    id: 'morning',
    label: 'Morning',
    sunElevationDeg: 20.0,
    sunAzimuthDeg: 32,
    lightDir: dirFromElevAzim(22.0, 32),
    sunColor: 0xfff3de,
    sunIntensity: 2.15,
    hemiSkyColor: 0x8fb5ea,
    hemiGroundColor: 0x4d5646,
    hemiIntensity: 0.66,
    fogColor: 0xcbe0f2,
    highwayFogDensity: 0.24,
    circuitFogDensity: 1.50,
    driftFogDensity: 0.085,
    exposure: 0.96,
    envIntensity: 0.96,
    skyZenith: 0x144ca8,
    skyMid: 0x4c92df,
    skyHorizon: 0xd6eaf8,
    sunGlowColor: 0xfff4d8,
    twilightFactor: 0.0,
    sunsetFactor: 0.08,
    nightFactor: 0.0,
    starVisibility: 0.0,
    moonVisibility: 0.0,
    headlightsAutoOn: false,
    streetLightsOn: false,
  },
  noon: {
    id: 'noon',
    label: 'Noon',
    sunElevationDeg: 62.0,
    sunAzimuthDeg: 18,
    lightDir: dirFromElevAzim(52.0, 24),
    sunColor: 0xfffaf0,
    sunIntensity: 2.48,
    hemiSkyColor: 0x74a4ee,
    hemiGroundColor: 0x565a4e,
    hemiIntensity: 0.72,
    fogColor: 0xd0e4f6,
    highwayFogDensity: 0.20,
    circuitFogDensity: 1.44,
    driftFogDensity: 0.075,
    exposure: 0.97,
    envIntensity: 0.98,
    skyZenith: 0x0b3fa2,
    skyMid: 0x3582de,
    skyHorizon: 0xd2e8fa,
    sunGlowColor: 0xfffaf0,
    twilightFactor: 0.0,
    sunsetFactor: 0.0,
    nightFactor: 0.0,
    starVisibility: 0.0,
    moonVisibility: 0.0,
    headlightsAutoOn: false,
    streetLightsOn: false,
  },
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour',
    sunElevationDeg: 11.5,
    sunAzimuthDeg: -26,
    lightDir: dirFromElevAzim(14.0, -26),
    sunColor: 0xffb35c,
    sunIntensity: 2.18,
    hemiSkyColor: 0x9ab0db,
    hemiGroundColor: 0x594432,
    hemiIntensity: 0.56,
    fogColor: 0xe6b588,
    highwayFogDensity: 0.26,
    circuitFogDensity: 1.54,
    driftFogDensity: 0.095,
    exposure: 0.95,
    envIntensity: 1.02,
    skyZenith: 0x163274,
    skyMid: 0x5c72a4,
    skyHorizon: 0xf4bc82,
    sunGlowColor: 0xffd280,
    twilightFactor: 0.14,
    sunsetFactor: 0.68,
    nightFactor: 0.0,
    starVisibility: 0.0,
    moonVisibility: 0.0,
    headlightsAutoOn: false,
    streetLightsOn: false,
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    sunElevationDeg: 3.2,
    sunAzimuthDeg: -20,
    lightDir: dirFromElevAzim(8.5, -22),
    sunColor: 0xff7b38,
    sunIntensity: 1.88,
    hemiSkyColor: 0x9b7094,
    hemiGroundColor: 0x3e2922,
    hemiIntensity: 0.48,
    fogColor: 0xd98366,
    highwayFogDensity: 0.29,
    circuitFogDensity: 1.58,
    driftFogDensity: 0.11,
    exposure: 0.95,
    envIntensity: 1.00,
    skyZenith: 0x0c1944,
    skyMid: 0x453b74,
    skyHorizon: 0xf29668,
    sunGlowColor: 0xffa65c,
    twilightFactor: 0.45,
    sunsetFactor: 1.0,
    nightFactor: 0.22,
    starVisibility: 0.18,
    moonVisibility: 0.0,
    headlightsAutoOn: false,
    streetLightsOn: true,
  },
  twilight: {
    id: 'twilight',
    label: 'Twilight',
    sunElevationDeg: -4.2,
    sunAzimuthDeg: -18,
    lightDir: dirFromElevAzim(16.0, -24),
    sunColor: 0x7c8fd8,
    sunIntensity: 0.72,
    hemiSkyColor: 0x3f4e8c,
    hemiGroundColor: 0x1a1c2e,
    hemiIntensity: 0.42,
    fogColor: 0x262d52,
    highwayFogDensity: 0.30,
    circuitFogDensity: 1.62,
    driftFogDensity: 0.14,
    exposure: 0.94,
    envIntensity: 0.74,
    skyZenith: 0x050a20,
    skyMid: 0x1a2658,
    skyHorizon: 0x5c4266,
    sunGlowColor: 0xc26e7e,
    twilightFactor: 1.0,
    sunsetFactor: 0.48,
    nightFactor: 0.76,
    starVisibility: 0.68,
    moonVisibility: 0.45,
    headlightsAutoOn: true,
    streetLightsOn: true,
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight',
    sunElevationDeg: -22.0,
    sunAzimuthDeg: 28,
    // Moonlit rim directional light from upper forward-right so car contours read crisply
    lightDir: dirFromElevAzim(26.0, 26),
    sunColor: 0x8bb4f2,
    sunIntensity: 0.44,
    hemiSkyColor: 0x28457a,
    hemiGroundColor: 0x121b2e,
    hemiIntensity: 0.46,
    fogColor: 0x0b162c,
    highwayFogDensity: 0.30,
    circuitFogDensity: 1.64,
    driftFogDensity: 0.15,
    exposure: 0.92,
    envIntensity: 0.82,
    skyZenith: 0x01040c,
    skyMid: 0x051026,
    skyHorizon: 0x132648,
    sunGlowColor: 0x8eb8f0,
    twilightFactor: 0.0,
    sunsetFactor: 0.0,
    nightFactor: 1.0,
    starVisibility: 1.0,
    moonVisibility: 1.0,
    headlightsAutoOn: true,
    streetLightsOn: true,
  },
};

// ---------------------------------------------------------------------------
// 4 Weather Mode Modifiers
// ---------------------------------------------------------------------------

export interface WeatherAtmosphereSpec {
  readonly id: Phase1WeatherMode;
  readonly label: string;
  /** Cloud cover [0..1] fed into cloud-recipes.ts & physical-sky.ts */
  readonly cloudCover: number;
  /** Rain precipitation intensity [0..1] fed into rain-fx.ts & asphalt-sheen.ts */
  readonly rainIntensity: number;
  /** Road surface wetness [0..1] fed into asphalt-sheen.ts */
  readonly roadWetness: number;
  /** Standing water depth in mm [0..3] fed into asphalt-sheen.ts puddle mask */
  readonly standingWaterMm: number;
  /** Wind speed m/s driving cloud drift & rain slant */
  readonly windSpeedMs: number;
  /** Directional sun transmittance multiplier under cloud deck */
  readonly sunIntensityMult: number;
  /** Hemisphere diffuse fill multiplier */
  readonly hemiIntensityMult: number;
  /** Environment reflection multiplier */
  readonly envIntensityMult: number;
  /** Fog color tint & blend ratio */
  readonly fogTint: number;
  readonly fogTintMix: number;
  /** Fog density multiplier & additive mist */
  readonly fogDensityMult: number;
  readonly fogDensityAdd: number;
  /** Exposure offset for GT7 tone mapping */
  readonly exposureOffset: number;
  /** Whether rain forces vehicle headlights & taillights ON even in daytime */
  readonly headlightsAutoOn: boolean;
}

export const WEATHER_ATMOSPHERE_SPECS: Record<Phase1WeatherMode, WeatherAtmosphereSpec> = {
  clear: {
    id: 'clear',
    label: 'Clear',
    cloudCover: 0.24,
    rainIntensity: 0.0,
    roadWetness: 0.0,
    standingWaterMm: 0.0,
    windSpeedMs: 5.5,
    sunIntensityMult: 1.0,
    hemiIntensityMult: 1.0,
    envIntensityMult: 1.0,
    fogTint: 0xffffff,
    fogTintMix: 0.0,
    fogDensityMult: 1.0,
    fogDensityAdd: 0.0,
    exposureOffset: 0.0,
    headlightsAutoOn: false,
  },
  overcast: {
    id: 'overcast',
    label: 'Overcast',
    cloudCover: 0.80,
    rainIntensity: 0.0,
    roadWetness: 0.16,
    standingWaterMm: 0.0,
    windSpeedMs: 9.0,
    sunIntensityMult: 0.48,
    hemiIntensityMult: 1.12,
    envIntensityMult: 0.84,
    fogTint: 0x9aa9b8,
    fogTintMix: 0.34,
    fogDensityMult: 1.08,
    fogDensityAdd: 0.012,
    exposureOffset: -0.01,
    headlightsAutoOn: false,
  },
  light_rain: {
    id: 'light_rain',
    label: 'Light Rain',
    cloudCover: 0.90,
    rainIntensity: 0.48,
    roadWetness: 0.78,
    standingWaterMm: 0.95,
    windSpeedMs: 12.5,
    sunIntensityMult: 0.44,
    hemiIntensityMult: 1.02,
    envIntensityMult: 0.84,
    fogTint: 0x6f8398,
    fogTintMix: 0.38,
    fogDensityMult: 1.14,
    fogDensityAdd: 0.018,
    exposureOffset: -0.02,
    headlightsAutoOn: true,
  },
  heavy_storm: {
    id: 'heavy_storm',
    label: 'Heavy Storm',
    cloudCover: 1.0,
    rainIntensity: 1.0,
    roadWetness: 1.0,
    standingWaterMm: 2.4,
    windSpeedMs: 19.0,
    sunIntensityMult: 0.30,
    hemiIntensityMult: 0.92,
    envIntensityMult: 0.78,
    fogTint: 0x3b4d63,
    fogTintMix: 0.46,
    fogDensityMult: 1.24,
    fogDensityAdd: 0.032,
    exposureOffset: -0.04,
    headlightsAutoOn: true,
  },
};

export function getTimeOfDayPreset(tod?: string | null): TimeOfDayLightingPreset {
  return TIME_OF_DAY_PRESETS[normalizePhase1TimeOfDay(tod)];
}

export function getWeatherAtmosphereSpec(weather?: string | null): WeatherAtmosphereSpec {
  return WEATHER_ATMOSPHERE_SPECS[normalizePhase1Weather(weather)];
}

/**
 * Computes auto headlight/taillight level [0..1] from Time of Day + Weather.
 * Automatically activates crisp flush LEDs in Twilight, Midnight, Light Rain, and Heavy Storm!
 */
export function computeAutoHeadlightLevel(
  tod?: string | null,
  weather?: string | null
): number {
  const todPreset = getTimeOfDayPreset(tod);
  const wSpec = getWeatherAtmosphereSpec(weather);
  if (todPreset.id === 'midnight') return 1.0;
  if (todPreset.id === 'twilight') return 0.92;
  if (wSpec.id === 'heavy_storm') return 0.88;
  if (wSpec.id === 'light_rain') return 0.72;
  return 0.0;
}

/**
 * Computes vehicle night/weather taillight factor [0..1] for civilian traffic & rivals.
 */
export function computeTrafficNightFactor(
  tod?: string | null,
  weather?: string | null
): number {
  const todPreset = getTimeOfDayPreset(tod);
  const wSpec = getWeatherAtmosphereSpec(weather);
  let nf = todPreset.nightFactor;
  if (wSpec.id === 'heavy_storm') nf = Math.max(nf, 0.85);
  else if (wSpec.id === 'light_rain') nf = Math.max(nf, 0.65);
  else if (wSpec.id === 'overcast') nf = Math.max(nf, 0.25);
  return Math.min(1.0, Math.max(0.0, nf));
}

export interface HdrGlowConfig {
  /** Whether subtle HDR emissive bloom should be active (strictly dark/wet on Medium/High). */
  readonly bloomEnabled: boolean;
  readonly bloomThreshold: number;
  readonly bloomStrength: number;
  readonly bloomRadius: number;
  /** Anisotropic wet-road streetlamp reflection streak intensity [0..1.25]. */
  readonly streetLampStreakIntensity: number;
  readonly streetLampColorHex: number;
}

/**
 * Calibrated GT7 HDR emissive glow & wet-road streetlamp streak preset per TOD/Weather.
 * Keeps bright daytime skies untouched (single-pass direct WebGL at 60 FPS) while giving
 * flush taillights, brake lights, streetlamps, and tunnel lights a soft cinematic halo
 * on dark and wet tracks — strictly zero protruding box meshes.
 */
export function getHdrGlowConfig(
  tod?: string | null,
  weather?: string | null,
  qualityTier: 'low' | 'medium' | 'high' | string = 'medium'
): HdrGlowConfig {
  const safeTod = normalizePhase1TimeOfDay(tod);
  const safeWeather = normalizePhase1Weather(weather);
  const normQ = String(qualityTier || 'medium').toLowerCase();
  const isLow = normQ === 'low';
  const isHigh = normQ === 'high' || normQ === 'ultra';

  const isMidnight = safeTod === 'midnight';
  const isTwilight = safeTod === 'twilight';
  const isSunsetOrDawn = safeTod === 'sunset' || safeTod === 'dawn';
  const isRainy = safeWeather === 'light_rain' || safeWeather === 'heavy_storm';

  const streetLampStreakIntensity = isMidnight
    ? 1.25
    : isTwilight
      ? 1.02
      : isSunsetOrDawn
        ? 0.62
        : isRainy
          ? 0.58
          : 0.0;

  const streetLampColorHex = isMidnight || isTwilight ? 0xffb866 : isRainy ? 0xcfe4ff : 0xffcb84;

  // Keep Low quality strictly on single-pass direct WebGL for locked 60 FPS, and keep clear/overcast
  // bright daytime (Dawn/Morning/Noon/Golden Hour) on crisp direct single-pass WebGL with zero sky haze.
  const enableSelectiveBloom =
    !isLow && (isMidnight || isTwilight || safeTod === 'sunset' || isRainy);

  if (!enableSelectiveBloom) {
    return {
      bloomEnabled: false,
      bloomThreshold: 1.28,
      bloomStrength: 0.0,
      bloomRadius: 0.24,
      streetLampStreakIntensity,
      streetLampColorHex,
    };
  }

  // Selective HDR bloom calibrated to GT7 tone mapping & < 1.06 traffic/rival paint luminance cap:
  // thresholds 1.16–1.26 guarantee ONLY true emissive taillights, brake lights, nitro exhaust flames,
  // streetlamps, and gantry beacons bloom onto wet tarmac while paint & sky stay sharp.
  const baseStrength = isMidnight
    ? (isRainy ? 0.26 : 0.22)
    : isTwilight
      ? (isRainy ? 0.22 : 0.18)
      : safeTod === 'sunset'
        ? 0.16
        : safeWeather === 'heavy_storm'
          ? 0.17
          : 0.13;
  const qualityMult = isHigh ? 1.0 : 0.80;
  const bloomThreshold = isMidnight
    ? 1.16
    : isTwilight
      ? 1.20
      : safeTod === 'sunset'
        ? 1.24
        : 1.25;

  return {
    bloomEnabled: true,
    bloomThreshold,
    bloomStrength: Number(
      Math.min(baseStrength * qualityMult, isHigh ? 0.145 : 0.085).toFixed(3)
    ),
    bloomRadius: isHigh ? 0.34 : 0.24,
    streetLampStreakIntensity,
    streetLampColorHex,
  };
}

/**
 * Midnight close-range headlight glare clamp & traffic/rival HDR bloom-protection calibration.
 * Keeps traffic/rival rear bumpers, paint, and license plates crisp and colorful even at 2m–6m
 * directly ahead of player headlights in Midnight (strictly below the 1.12 bloom threshold).
 */
export const MIDNIGHT_HEADLIGHT_CALIBRATION = {
  /** Bounded non-exploding SpotLight intensity per beam at full Midnight level (with decay = 0). */
  spotIntensityPerLamp: 0.44,
  /** SpotLight smooth cutoff range in world units (~78m at WORLD_UNITS_PER_METER = 0.003388). */
  spotRangeWu: 0.265,
  /** Proximity distance (meters) where close-range headlight glare dimming starts. */
  proximityFadeStartM: 14.0,
  /** Proximity distance (meters) where close-range headlight dimming reaches its floor. */
  proximityFadeEndM: 2.8,
  /** Minimum SpotLight intensity multiplier when bumper-to-bumper behind a vehicle. */
  proximityMinFactor: 0.24,
  /** Maximum diffuse+specular HDR luminance allowed on non-emissive traffic/rival paint (< 1.12 bloom). */
  trafficHdrLuminanceCap: 1.06,
} as const;

/**
 * Computes smooth [proximityMinFactor .. 1.0] headlight attenuation based on the closest vehicle
 * directly ahead in meters so approaching closely behind traffic or rivals in Midnight never
 * blows out their rear bumper or trunk into pure white.
 */
export function computeHeadlightProximityAttenuation(aheadDistanceMeters: number): number {
  if (!Number.isFinite(aheadDistanceMeters) || aheadDistanceMeters >= MIDNIGHT_HEADLIGHT_CALIBRATION.proximityFadeStartM) {
    return 1.0;
  }
  const span = Math.max(
    0.5,
    MIDNIGHT_HEADLIGHT_CALIBRATION.proximityFadeStartM - MIDNIGHT_HEADLIGHT_CALIBRATION.proximityFadeEndM
  );
  const t = Math.min(
    1.0,
    Math.max(0.0, (aheadDistanceMeters - MIDNIGHT_HEADLIGHT_CALIBRATION.proximityFadeEndM) / span)
  );
  const smoothT = t * t * (3.0 - 2.0 * t);
  return (
    MIDNIGHT_HEADLIGHT_CALIBRATION.proximityMinFactor +
    (1.0 - MIDNIGHT_HEADLIGHT_CALIBRATION.proximityMinFactor) * smoothT
  );
}


