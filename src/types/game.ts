import circuitSunsetCoastImg from '../assets/images/circuit_sunset_coast_1795180167058.jpg';
import circuitNeonCityImg from '../assets/images/circuit_neon_city_1795180030711.jpg';
import circuitAlpineSnowImg from '../assets/images/circuit_alpine_snow_1795180030553.jpg';
import {
  UNIFIED_PLATE_CATALOG,
  type UnifiedPlateStyleId,
} from '../rendering/plateRenderer';

export type GameState =
  | 'SPLASH'
  | 'MENU'
  | 'EVENTS'
  | 'GARAGE'
  | 'MISSIONS'
  | 'RACE'
  | 'GAMEOVER';

export type MapId = 'alpine_pass' | 'coast' | 'city' | 'canyon' | 'drift' | 'desert' | 'forest';

export type SeasonMode = 'spring' | 'summer' | 'autumn' | 'winter';
export type TimeOfDayMode =
  | 'dawn'
  | 'morning'
  | 'noon'
  | 'golden_hour'
  | 'sunset'
  | 'twilight'
  | 'midnight';

export type RaceModeId =
  | 'circuit'
  | 'elimination'
  | 'drift'
  | 'time_attack'
  | 'highway_rush'
  | 'chaos_gauntlet';

export type HubModeCategory = 'highway_rush' | 'rival_showdown';
export type HighwayTrafficMode = 'one_way' | 'two_way';
export type HighwayRunFormat = 'endless' | 'time_attack';

export type StraightHighwayTrackId =
  | 'hw-city'
  | 'hw-canyon'
  | 'hw-pine'
  | 'hw-snow'
  | 'hw-desert'
  | 'hw-coastal';

export type HighwayEnvSelection = 'random' | StraightHighwayTrackId;

export const STRAIGHT_HIGHWAY_TRACK_IDS_LIST: StraightHighwayTrackId[] = [
  'hw-city',
  'hw-canyon',
  'hw-pine',
  'hw-snow',
  'hw-desert',
  'hw-coastal',
];

export function pickNextStraightHighwayTrack(
  lastTrackId?: string | null
): StraightHighwayTrackId {
  const idx = lastTrackId
    ? STRAIGHT_HIGHWAY_TRACK_IDS_LIST.indexOf(lastTrackId as StraightHighwayTrackId)
    : -1;
  if (idx >= 0) {
    return STRAIGHT_HIGHWAY_TRACK_IDS_LIST[(idx + 1) % STRAIGHT_HIGHWAY_TRACK_IDS_LIST.length];
  }
  const randIdx = Math.floor(Math.random() * STRAIGHT_HIGHWAY_TRACK_IDS_LIST.length);
  return STRAIGHT_HIGHWAY_TRACK_IDS_LIST[randIdx];
}

export interface RaceModeConfig {
  modeId: RaceModeId;
  hubCategory: HubModeCategory;
  subMode: string;
  hasRivals: boolean;
  trafficMode: 'none' | 'one_way' | 'two_way';
  obstaclesEnabled: boolean;
  isEndless: boolean;
  timeOfDayOverride?: TimeOfDayMode | null;
  weatherOverride?: WeatherMode | null;
  highwayEnvSelection?: HighwayEnvSelection;
}

export function getRaceModeConfig(
  modeId: RaceModeId,
  overrides?: Partial<RaceModeConfig>
): RaceModeConfig {
  if (modeId === 'highway_rush' || modeId === 'chaos_gauntlet') {
    const trafficMode = overrides?.trafficMode || 'one_way';
    const isEndless = overrides?.isEndless ?? false;
    const subMode = overrides?.subMode || `${trafficMode}_${isEndless ? 'endless' : 'time_attack'}`;
    return {
      modeId: 'highway_rush',
      hubCategory: 'highway_rush',
      subMode,
      hasRivals: false,
      trafficMode,
      obstaclesEnabled: false,
      isEndless,
      timeOfDayOverride: overrides?.timeOfDayOverride ?? null,
      weatherOverride: overrides?.weatherOverride ?? null,
      highwayEnvSelection: overrides?.highwayEnvSelection ?? 'random',
    };
  }
  if (modeId === 'time_attack') {
    return {
      modeId: 'time_attack',
      hubCategory: overrides?.hubCategory || 'highway_rush',
      subMode: overrides?.subMode || 'time_attack',
      hasRivals: false,
      trafficMode: overrides?.trafficMode || 'none',
      obstaclesEnabled: false,
      isEndless: Boolean(overrides?.isEndless),
      timeOfDayOverride: overrides?.timeOfDayOverride ?? null,
      weatherOverride: overrides?.weatherOverride ?? null,
      highwayEnvSelection: overrides?.highwayEnvSelection,
    };
  }
  return {
    modeId,
    hubCategory: 'rival_showdown',
    subMode: overrides?.subMode || modeId,
    hasRivals: overrides?.hasRivals ?? true,
    trafficMode: 'none',
    obstaclesEnabled: false,
    isEndless: false,
    timeOfDayOverride: overrides?.timeOfDayOverride ?? null,
    weatherOverride: overrides?.weatherOverride ?? null,
    highwayEnvSelection: overrides?.highwayEnvSelection,
  };
}

export function getCompositeRecordKey(
  mode: string,
  subMode: string,
  mapId: MapId | string
): string {
  return `${mode}:${subMode}:${mapId}`;
}

export interface RaceModeSpec {
  id: RaceModeId;
  name: string;
  shortName: string;
  ruleSummary: string;
  description: string;
  rewardMultiplier: number;
  accentHex: string;
}

export const RACE_MODES: RaceModeSpec[] = [
  {
    id: 'circuit',
    name: 'Circuit Race',
    shortName: 'Circuit',
    ruleSummary: '3 Laps · 4-Car Grid',
    description: 'Classic high-speed pack battle across 3 intense laps for the podium.',
    rewardMultiplier: 1.0,
    accentHex: '#06b6d4',
  },
  {
    id: 'elimination',
    name: 'Elimination',
    shortName: 'Elimination',
    ruleSummary: 'Knockout · Last Out',
    description: 'Stay ahead of the pack before the elimination clock drops.',
    rewardMultiplier: 1.25,
    accentHex: '#f97316',
  },
  {
    id: 'drift',
    name: 'Drift Challenge',
    shortName: 'Drift',
    ruleSummary: 'Score Attack · Chain x5',
    description: 'Link wide auto-carve slides and exit boosts for maximum score.',
    rewardMultiplier: 1.2,
    accentHex: '#f59e0b',
  },
  {
    id: 'time_attack',
    name: 'Time Attack',
    shortName: 'Time Trial',
    ruleSummary: '3 Laps · Target Clock',
    description: 'Pure pace run chasing gold lap splits and personal best records.',
    rewardMultiplier: 1.15,
    accentHex: '#38bdf8',
  },
  {
    id: 'highway_rush',
    name: 'Highway Rush',
    shortName: 'Highway Rush',
    ruleSummary: 'Solo Drive · One-Way / Two-Way',
    description: 'Pure solo highway run with zero rivals, custom traffic direction, and custom time-of-day atmosphere.',
    rewardMultiplier: 1.15,
    accentHex: '#ffffff',
  },
];

export interface MapSpec {
  id: MapId;
  name: string;
  shortName: string;
  subtitle: string;
  environmentTag: string;
  lengthLabel: string;
  laps: number;
  goldTargetSec: number;
  accentHex: string;
  secondaryHex: string;
  skyTopHex: string;
  skyHorizonHex: string;
  fogHex: string;
  fogDensity: number;
  previewImage: string;
  description: string;
}

export const MAP_ORDER: MapId[] = ['alpine_pass', 'coast', 'city', 'drift', 'desert', 'forest'];

export const MAP_SPECS: MapSpec[] = [
  {
    id: 'alpine_pass',
    name: 'ALPINE LAKE PASS',
    shortName: 'ALPINE PASS',
    subtitle: 'Flagship Mountain Lake, Tunnel & Bridge Circuit',
    environmentTag: 'PBR Wet Asphalt · Cable Bridge · Tunnel · Lake',
    lengthLabel: '2.05 KM',
    laps: 3,
    goldTargetSec: 76,
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    skyTopHex: '#486386',
    skyHorizonHex: '#ffad56',
    fogHex: '#c8d7e0',
    fogDensity: 0.34,
    previewImage: circuitAlpineSnowImg,
    description: 'Dedicated flagship alpine pass built from 20 modular 3D GLB assets: cable-stayed lake bridge, lit rock tunnel, wet PBR asphalt, instanced pine forests, atmospheric storm dome & color-graded PostFX.',
  },
  {
    id: 'coast',
    name: 'AMALFI RIVIERA',
    shortName: 'RIVIERA',
    subtitle: 'Mediterranean Cliff & Bay Circuit',
    environmentTag: 'Coastal Tarmac · 3D Cliffs · Harbor',
    lengthLabel: '1.82 KM',
    laps: 3,
    goldTargetSec: 58,
    accentHex: '#fb923c',
    secondaryHex: '#0ea5e9',
    skyTopHex: '#1e293b',
    skyHorizonHex: '#fb923c',
    fogHex: '#2a2438',
    fogDensity: 0.32,
    previewImage: circuitSunsetCoastImg,
    description: 'Golden-hour coastal headland circuit flanked by 3D photogrammetry sea cliffs, lush forest groves, and harbor yachts.',
  },
  {
    id: 'city',
    name: 'SHIBUYA METROPOLIS',
    shortName: 'SHIBUYA',
    subtitle: 'Midnight Cyber Expressway',
    environmentTag: 'Wet Asphalt · 3D Skyline · Night',
    lengthLabel: '1.90 KM',
    laps: 3,
    goldTargetSec: 56,
    accentHex: '#00e5ff',
    secondaryHex: '#ec4899',
    skyTopHex: '#050814',
    skyHorizonHex: '#0f172a',
    fogHex: '#080d1d',
    fogDensity: 0.36,
    previewImage: circuitNeonCityImg,
    description: 'High-speed midnight expressway with wet-puddle reflections, multi-tier glass towers, 3D street lamps, and neon portals.',
  },
  {
    id: 'canyon',
    name: 'CHAMONIX GLACIER',
    shortName: 'GLACIER',
    subtitle: '3D Snowy Mountain Pass',
    environmentTag: 'Snowy Massif · 3D Pines · Cliffs',
    lengthLabel: '1.85 KM',
    laps: 3,
    goldTargetSec: 60,
    accentHex: '#38bdf8',
    secondaryHex: '#fbbf24',
    skyTopHex: '#0f172a',
    skyHorizonHex: '#475569',
    fogHex: '#182436',
    fogDensity: 0.34,
    previewImage: circuitAlpineSnowImg,
    description: 'High-altitude alpine glacier pass surrounded by real 3D snowy mountain massifs, dense snow-covered pine forests, and rock cliffs.',
  },
  {
    id: 'drift',
    name: 'DRIFT CIRCUIT',
    shortName: 'DRIFT',
    subtitle: 'Full 3D GLB Drift Track',
    environmentTag: 'GLB Model · Asphalt · Guardrails',
    lengthLabel: '1.90 KM',
    laps: 3,
    goldTargetSec: 60,
    accentHex: '#f43f5e',
    secondaryHex: '#fbbf24',
    skyTopHex: '#1f5db8',
    skyHorizonHex: '#dbe9f6',
    fogHex: '#dbe9f6',
    fogDensity: 0.14,
    previewImage: circuitSunsetCoastImg,
    description: 'Full-detail 3D Drift Circuit GLB with original PBR asphalt, barriers, flags, banners, and roadside trees.',
  },
  {
    id: 'desert',
    name: 'MOJAVE RED CANYON',
    shortName: 'MOJAVE',
    subtitle: 'Sandstone Gorge & Mesa Run',
    environmentTag: '3D Canyon Cliffs · Boulders · Mesa',
    lengthLabel: '1.88 KM',
    laps: 3,
    goldTargetSec: 59,
    accentHex: '#f59e0b',
    secondaryHex: '#ef4444',
    skyTopHex: '#451a03',
    skyHorizonHex: '#f59e0b',
    fogHex: '#3b1d0e',
    fogDensity: 0.30,
    previewImage: circuitSunsetCoastImg,
    description: 'Blistering desert highway carving through towering 3D photogrammetry red-rock canyon walls, weathered boulders, and desert trees.',
  },
  {
    id: 'forest',
    name: 'HAKONE TOUGE PASS',
    shortName: 'HAKONE',
    subtitle: 'Emerald Forest Mountain Touge',
    environmentTag: '3D Forest Grove · Viaducts · Touge',
    lengthLabel: '1.86 KM',
    laps: 3,
    goldTargetSec: 61,
    accentHex: '#10b981',
    secondaryHex: '#38bdf8',
    skyTopHex: '#064e3b',
    skyHorizonHex: '#34d399',
    fogHex: '#0d2822',
    fogDensity: 0.32,
    previewImage: circuitAlpineSnowImg,
    description: 'Elevated mountain touge winding through lush 3D forest groves, normal-mapped canopy trees, rocky cliff escarpments, and viaduct bridges.',
  },
];

export function normalizeMapId(id: string | undefined | null): MapId {
  if (!id) return 'coast';
  const cleaned = String(id).trim().toLowerCase();
  if (
    cleaned === 'alpine_pass' ||
    cleaned === 'coast' ||
    cleaned === 'city' ||
    cleaned === 'drift' ||
    cleaned === 'desert' ||
    cleaned === 'forest'
  ) {
    return cleaned;
  }
  if (cleaned.includes('alpine_pass') || cleaned.includes('lake_pass')) {
    return 'alpine_pass';
  }
  if (cleaned === 'canyon' || cleaned.includes('snow') || cleaned.includes('alpine') || cleaned.includes('glacier')) {
    return 'forest';
  }
  if (cleaned.includes('drift') || cleaned.includes('autodrome')) return 'drift';
  if (cleaned.includes('desert') || cleaned.includes('mojave')) return 'desert';
  if (cleaned.includes('forest') || cleaned.includes('hakone') || cleaned.includes('touge')) return 'forest';
  if (cleaned.includes('neon') || cleaned.includes('city') || cleaned.includes('shibuya')) return 'city';
  if (cleaned.includes('asphalt') || cleaned.includes('coast') || cleaned.includes('riviera')) return 'coast';
  return 'coast';
}

export function getNextRotatedMapId(currentId: MapId): MapId {
  const idx = MAP_ORDER.indexOf(currentId);
  if (idx === -1) return 'coast';
  return MAP_ORDER[(idx + 1) % MAP_ORDER.length];
}

export type BodyKitId =
  | 'gtr_18'
  | 'velocity_v12'
  | 'hyper_01'
  | 'titan_ss_70'
  | 'v12_goblin'
  | 'apex_g82'
  | 'solstice_ie'
  | 'valkyr_aero'
  | 'razor_f82'
  | 'ferrari'
  | 'silver_arrow'
  | 'lemans_proto'
  | 'scion_gt'
  | 'strada_strale_82'
  | 'strada_corsa_6s'
  | 'strada_falco_r'
  | 'street_hatchback'
  | 'street_sedan'
  | 'street_suv'
  | 'street_wagon'
  | 'street_box_truck'
  | 's64'
  | 'coupe'
  | 'kamaro'
  | 'ghini'
  | 'fenyr'
  | 'police'
  | 'lamb'
  | 'italia'
  | 'rally'
  | 'jeep'
  | 'armor'
  | 'mobil'
  | 'van'
  | 'kit1'
  | 'kit2'
  | 'kit3';

export type RimId = 'rim0' | 'rim1' | 'rim2' | 'rim3';
export type SpoilerId = 'spoiler0' | 'spoiler1' | 'spoiler2';
export type PaintFinishType = 'gloss' | 'metallic' | 'matte' | 'pearl';

export interface RimSpec {
  id: RimId;
  name: string;
  accentHex: string;
  cost: number;
}

export interface SpoilerSpec {
  id: SpoilerId;
  name: string;
  tag: string;
  cost: number;
}

export interface PaintSpec {
  id: string;
  name: string;
  hex: string;
  finish: PaintFinishType;
  finishLabel: string;
  clearcoat: number;
  clearcoatRoughness: number;
  roughness: number;
  metalness: number;
  iridescence?: number;
  cost: number;
}

export const RIM_OPTIONS: RimSpec[] = [
  { id: 'rim0', name: 'Stock', accentHex: '#cbd5e1', cost: 0 },
  { id: 'rim1', name: 'Neon Blade', accentHex: '#00f0ff', cost: 12000 },
  { id: 'rim2', name: '24K Gold', accentHex: '#fbbf24', cost: 22000 },
  { id: 'rim3', name: 'Titanium', accentHex: '#f8fafc', cost: 30000 },
];

export const SPOILER_OPTIONS: SpoilerSpec[] = [
  { id: 'spoiler0', name: 'Stock', tag: 'STOCK', cost: 0 },
  { id: 'spoiler1', name: 'Ducktail Lip', tag: 'CARBON LIP', cost: 15000 },
  { id: 'spoiler2', name: 'GT3 Dual', tag: 'GT PRO', cost: 28000 },
];

export const PAINT_OPTIONS: PaintSpec[] = [
  // Gloss (clearcoat: 1.0, clearcoatRoughness: 0.06)
  {
    id: 'paint_rosso_corsa',
    name: 'Rosso Corsa',
    hex: '#d90429',
    finish: 'gloss',
    finishLabel: 'Gloss',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.16,
    metalness: 0.16,
    iridescence: 0.0,
    cost: 9000,
  },
  {
    id: 'paint_champ_white',
    name: 'Championship White',
    hex: '#f1f5f9',
    finish: 'gloss',
    finishLabel: 'Gloss',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.15,
    metalness: 0.10,
    iridescence: 0.0,
    cost: 8000,
  },
  {
    id: 'paint_solar_gold',
    name: 'Solar Gold',
    hex: '#f5b700',
    finish: 'gloss',
    finishLabel: 'Gloss',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.16,
    metalness: 0.24,
    iridescence: 0.0,
    cost: 12500,
  },
  {
    id: 'paint_crimson_candy',
    name: 'Crimson Candy',
    hex: '#9f0a22',
    finish: 'gloss',
    finishLabel: 'Gloss',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.14,
    metalness: 0.34,
    iridescence: 0.0,
    cost: 14000,
  },
  // Metallic (clearcoat: 1.0, clearcoatRoughness: 0.06, high metalness)
  {
    id: 'paint_bayside_blue',
    name: 'Bayside Metallic Blue',
    hex: '#0f52ba',
    finish: 'metallic',
    finishLabel: 'Metallic',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.18,
    metalness: 0.86,
    iridescence: 0.0,
    cost: 14500,
  },
  {
    id: 'paint_liquid_silver',
    name: 'Liquid Silver',
    hex: '#cbd5e1',
    finish: 'metallic',
    finishLabel: 'Metallic',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.16,
    metalness: 0.90,
    iridescence: 0.0,
    cost: 13000,
  },
  {
    id: 'paint_nardo_grey',
    name: 'Nardo Grey',
    hex: '#7c848c',
    finish: 'metallic',
    finishLabel: 'Metallic',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.20,
    metalness: 0.62,
    iridescence: 0.0,
    cost: 12000,
  },
  {
    id: 'paint_frozen_cyan',
    name: 'Frozen Cyan',
    hex: '#06b6d4',
    finish: 'metallic',
    finishLabel: 'Metallic',
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    roughness: 0.18,
    metalness: 0.82,
    iridescence: 0.0,
    cost: 18000,
  },
  // Satin Matte (clearcoat: 0, roughness: 0.7)
  {
    id: 'paint_obsidian_matte',
    name: 'Obsidian Matte',
    hex: '#141820',
    finish: 'matte',
    finishLabel: 'Satin Matte',
    clearcoat: 0.0,
    clearcoatRoughness: 0.0,
    roughness: 0.70,
    metalness: 0.18,
    iridescence: 0.0,
    cost: 19500,
  },
  {
    id: 'paint_british_emerald',
    name: 'British Racing Emerald',
    hex: '#064e3b',
    finish: 'matte',
    finishLabel: 'Satin Matte',
    clearcoat: 0.0,
    clearcoatRoughness: 0.0,
    roughness: 0.70,
    metalness: 0.22,
    iridescence: 0.0,
    cost: 18000,
  },
  {
    id: 'paint_stealth_carbon',
    name: 'Stealth Carbon',
    hex: '#262c36',
    finish: 'matte',
    finishLabel: 'Satin Matte',
    clearcoat: 0.0,
    clearcoatRoughness: 0.0,
    roughness: 0.70,
    metalness: 0.30,
    iridescence: 0.0,
    cost: 22000,
  },
  // Pearl (clearcoat: 1.0, clearcoatRoughness: 0.08, iridescence)
  {
    id: 'paint_ultraviolet_pearl',
    name: 'Ultraviolet Pearl',
    hex: '#6d28d9',
    finish: 'pearl',
    finishLabel: 'Pearl',
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    roughness: 0.18,
    metalness: 0.64,
    iridescence: 0.76,
    cost: 26000,
  },
  {
    id: 'paint_solar_gold_pearl',
    name: 'Solar Gold Pearl',
    hex: '#eab308',
    finish: 'pearl',
    finishLabel: 'Pearl',
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    roughness: 0.17,
    metalness: 0.70,
    iridescence: 0.68,
    cost: 32000,
  },
];

export function findPaintSpec(paintIdOrHex?: string | null): PaintSpec | null {
  if (!paintIdOrHex) return null;
  const cleaned = String(paintIdOrHex).trim().toLowerCase();
  return (
    PAINT_OPTIONS.find(
      (p) => p.id.toLowerCase() === cleaned || p.hex.toLowerCase() === cleaned
    ) || null
  );
}

export interface BodyKitSpec {
  id: BodyKitId;
  name: string;
  subtitle: string;
  fullLabel: string;
  tag: string;
  category: 'COUPE' | 'MUSCLE' | 'SUPERCAR' | 'HYPERCAR' | 'SPECIAL' | 'RALLY' | 'OFFROAD';
  description: string;
  modelFile: string;
  primaryColor: string;
  accentColor: string;
  badgeColor: string;
  defaultRimId: RimId;
  defaultSpoilerId: SpoilerId;
  stats: {
    speed: number;
    acceleration: number;
    handling: number;
    drift: number;
  };
  physics: {
    topSpeedMultiplier: number;
    accelMultiplier: number;
    handlingMultiplier: number;
  };
  unlockCost: number;
  tier: 'D' | 'C' | 'B' | 'A' | 'S';
  unlockCareerLevel?: number;
}

export const BODY_KITS: BodyKitSpec[] = [
  // ======================== TIER D ========================
  {
    id: 'scion_gt',
    name: 'NITRO GT-86',
    subtitle: 'Widebody Street Tuner',
    fullLabel: 'NITRO GT-86',
    tag: 'STARTER TUNER',
    category: 'SUPERCAR',
    tier: 'D',
    description: 'Aggressive widebody rear-drive street coupe finished in stealth satin matte-black with crimson splitter lip, glowing red neon rim rings, and crisp white LED DRLs.',
    modelFile: '/models/supercars/scion_gt.glb',
    primaryColor: '#181b22',
    accentColor: '#ef4444',
    badgeColor: '#ef4444',
    defaultRimId: 'rim1',
    defaultSpoilerId: 'spoiler2',
    stats: {
      speed: 32,
      acceleration: 34,
      handling: 36,
      drift: 37,
    },
    physics: {
      topSpeedMultiplier: 0.94,
      accelMultiplier: 0.96,
      handlingMultiplier: 0.98,
    },
    unlockCost: 0,
  },
  {
    id: 'lemans_proto',
    name: 'LE MANS HYPER-X',
    subtitle: 'Endurance Prototype',
    fullLabel: 'LE MANS HYPER-X',
    tag: 'PROTOTYPE',
    category: 'HYPERCAR',
    tier: 'D',
    description: 'Sleek endurance prototype sculpted with smooth obsidian bodywork, low-drag aero canopy, and recessed dual-projector headlamps.',
    modelFile: '/models/supercars/lemans_proto.glb',
    primaryColor: '#12151c',
    accentColor: '#f8fafc',
    badgeColor: '#3b82f6',
    defaultRimId: 'rim3',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 38,
      acceleration: 37,
      handling: 39,
      drift: 36,
    },
    physics: {
      topSpeedMultiplier: 0.96,
      accelMultiplier: 0.97,
      handlingMultiplier: 0.99,
    },
    unlockCost: 12000,
  },
  {
    id: 'razor_f82',
    name: 'BLAZE M4',
    subtitle: 'Street Racing Coupe',
    fullLabel: 'BLAZE M4',
    tag: 'STREET GT',
    category: 'SUPERCAR',
    tier: 'D',
    description: 'Street-tuned widebody coupe featuring custom race livery, dual-clearcoat gloss, sharp LED DRL headlamps, and drift-ready balance.',
    modelFile: '/models/supercars/razor_f82.glb',
    primaryColor: '#f97316',
    accentColor: '#18181b',
    badgeColor: '#fb923c',
    defaultRimId: 'rim1',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 40,
      acceleration: 40,
      handling: 41,
      drift: 41,
    },
    physics: {
      topSpeedMultiplier: 0.98,
      accelMultiplier: 0.99,
      handlingMultiplier: 1.0,
    },
    unlockCost: 18000,
  },

  // ======================== TIER C ========================
  {
    id: 'solstice_ie',
    name: 'VIPER GTS',
    subtitle: 'Track Carbon GT',
    fullLabel: 'VIPER GTS',
    tag: 'TRACK GT',
    category: 'SUPERCAR',
    tier: 'C',
    description: 'Extreme track-bred coupe with triple-vent carbon bodywork, towering GT rear wing, and razor-sharp LED light blades.',
    modelFile: '/models/supercars/solstice_ie.glb',
    primaryColor: '#ef4444',
    accentColor: '#090d16',
    badgeColor: '#f43f5e',
    defaultRimId: 'rim3',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 51,
      acceleration: 50,
      handling: 49,
      drift: 50,
    },
    physics: {
      topSpeedMultiplier: 1.0,
      accelMultiplier: 1.02,
      handlingMultiplier: 1.02,
    },
    unlockCost: 42000,
  },
  {
    id: 'apex_g82',
    name: 'SHADOW R35',
    subtitle: 'Carbon Widebody GT',
    fullLabel: 'SHADOW R35',
    tag: 'WIDEBODY GT',
    category: 'SUPERCAR',
    tier: 'C',
    description: 'Aggressive widebody twin-turbo coupe fitted with exposed carbon-fiber aero kit, rear diffuser, and glowing crimson tailbar.',
    modelFile: '/models/supercars/apex_g82.glb',
    primaryColor: '#0ea5e9',
    accentColor: '#111827',
    badgeColor: '#38bdf8',
    defaultRimId: 'rim1',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 56,
      acceleration: 56,
      handling: 56,
      drift: 55,
    },
    physics: {
      topSpeedMultiplier: 1.03,
      accelMultiplier: 1.04,
      handlingMultiplier: 1.04,
    },
    unlockCost: 75000,
    unlockCareerLevel: 10,
  },

  // ======================== TIER B ========================
  {
    id: 'ferrari',
    name: 'FURY 458',
    subtitle: 'Italian Supercar',
    fullLabel: 'FURY 458',
    tag: 'EXOTIC GT',
    category: 'SUPERCAR',
    tier: 'B',
    description: 'High-poly V8 exotic coupe with sculpted cockpit interior, carbon aero, glowing brake discs, and dual-clearcoat metallic paint.',
    modelFile: '/models/supercars/ferrari.glb',
    primaryColor: '#d90429',
    accentColor: '#111827',
    badgeColor: '#ef4444',
    defaultRimId: 'rim2',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 66,
      acceleration: 66,
      handling: 65,
      drift: 64,
    },
    physics: {
      topSpeedMultiplier: 1.06,
      accelMultiplier: 1.07,
      handlingMultiplier: 1.06,
    },
    unlockCost: 125000,
  },

  // ======================== TIER A ========================
  {
    id: 'silver_arrow',
    name: 'PHANTOM P1',
    subtitle: 'Hybrid Hypercar',
    fullLabel: 'PHANTOM P1',
    tag: 'HYBRID HYPERCAR',
    category: 'HYPERCAR',
    tier: 'A',
    description: 'Formula-derived hybrid hypercar with roof shark-fin aero, active carbon bodywork, razor LED lamps, and extreme cornering grip.',
    modelFile: '/models/supercars/silver_arrow.glb',
    primaryColor: '#b8c4d0',
    accentColor: '#14b8a6',
    badgeColor: '#2dd4bf',
    defaultRimId: 'rim3',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 82,
      acceleration: 81,
      handling: 81,
      drift: 79,
    },
    physics: {
      topSpeedMultiplier: 1.11,
      accelMultiplier: 1.12,
      handlingMultiplier: 1.11,
    },
    unlockCost: 260000,
  },
  {
    id: 'valkyr_aero',
    name: 'APEX VALKYR',
    subtitle: 'Aero Hypercar',
    fullLabel: 'APEX VALKYR',
    tag: 'AERO HYPERCAR',
    category: 'HYPERCAR',
    tier: 'A',
    description: 'Formula-inspired ground-effect hypercar with open-tunnel carbon floor, teardrop cockpit, and relentless cornering downforce.',
    modelFile: '/models/supercars/valkyr_aero.glb',
    primaryColor: '#046342',
    accentColor: '#0f172a',
    badgeColor: '#34d399',
    defaultRimId: 'rim3',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 88,
      acceleration: 87,
      handling: 90,
      drift: 85,
    },
    physics: {
      topSpeedMultiplier: 1.13,
      accelMultiplier: 1.14,
      handlingMultiplier: 1.14,
    },
    unlockCost: 350000,
  },

  // ======================== TIER S ========================
  {
    id: 'v12_goblin',
    name: 'VENOM V12',
    subtitle: 'Bespoke Hypercar',
    fullLabel: 'VENOM V12',
    tag: 'S-CLASS HYPERCAR',
    category: 'HYPERCAR',
    tier: 'S',
    description: 'Bespoke sculpted V12 flagship hypercar with dual-clearcoat emerald finish, razor aero intakes, and apex-tier track performance.',
    modelFile: '/models/supercars/v12_goblin.glb',
    primaryColor: '#047857',
    accentColor: '#0f172a',
    badgeColor: '#10b981',
    defaultRimId: 'rim2',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 98,
      acceleration: 96,
      handling: 98,
      drift: 92,
    },
    physics: {
      topSpeedMultiplier: 1.16,
      accelMultiplier: 1.16,
      handlingMultiplier: 1.16,
    },
    unlockCost: 500000,
    unlockCareerLevel: 30,
  },
  {
    id: 'titan_ss_70',
    name: 'TITAN SS 70',
    subtitle: 'Apex Muscle Tier',
    fullLabel: 'TITAN SS 70',
    tag: 'APEX MUSCLE',
    category: 'SUPERCAR',
    tier: 'S',
    description: 'Brutal big-block apex muscle legend engineered for earth-shaking launch torque, ruthless straight-line highway velocity, and wide-tire drift control.',
    modelFile: '/models/supercars/chevelle_ss.glb',
    primaryColor: '#b91c1c',
    accentColor: '#f8fafc',
    badgeColor: '#ef4444',
    defaultRimId: 'rim0',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 96,
      acceleration: 99,
      handling: 91,
      drift: 98,
    },
    physics: {
      topSpeedMultiplier: 1.18,
      accelMultiplier: 1.21,
      handlingMultiplier: 1.13,
    },
    unlockCost: 440000,
  },
  {
    id: 'hyper_01',
    name: 'HYPER 01',
    subtitle: 'Precision Track Tier',
    fullLabel: 'HYPER 01',
    tag: 'PRECISION TRACK',
    category: 'HYPERCAR',
    tier: 'S',
    description: 'Razor-sharp rear-engine track weapon with surgical turn-in balance, ceramic brakes, high-revving flat-six howl, and relentless apex stability.',
    modelFile: '/models/supercars/porsche_911.glb',
    primaryColor: '#cbd5e1',
    accentColor: '#f97316',
    badgeColor: '#38bdf8',
    defaultRimId: 'rim0',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 97,
      acceleration: 98,
      handling: 100,
      drift: 96,
    },
    physics: {
      topSpeedMultiplier: 1.19,
      accelMultiplier: 1.19,
      handlingMultiplier: 1.21,
    },
    unlockCost: 520000,
  },
  {
    id: 'velocity_v12',
    name: 'VELOCITY',
    subtitle: 'V12 Hyper Tier',
    fullLabel: 'VELOCITY',
    tag: 'V12 HYPER TIER',
    category: 'HYPERCAR',
    tier: 'S',
    description: 'Low-slung naturally aspirated V12 wedge hypercar sculpted for 380+ KM/H highway dominance with razor aero intakes and screaming top-end nitro thrust.',
    modelFile: '/models/supercars/lamborghini_aventador.glb',
    primaryColor: '#d90429',
    accentColor: '#f59e0b',
    badgeColor: '#f59e0b',
    defaultRimId: 'rim0',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 100,
      acceleration: 99,
      handling: 97,
      drift: 95,
    },
    physics: {
      topSpeedMultiplier: 1.22,
      accelMultiplier: 1.20,
      handlingMultiplier: 1.18,
    },
    unlockCost: 580000,
  },
  {
    id: 'gtr_18',
    name: 'GTR 18',
    subtitle: 'Hyper Track Tier',
    fullLabel: 'GTR 18',
    tag: 'HYPER TRACK TIER',
    category: 'HYPERCAR',
    tier: 'S',
    description: 'Ultimate twin-turbo hybrid track hypercar with full carbon monocoque aero, towering GT wing downforce, and unmatched nitro acceleration.',
    modelFile: '/models/supercars/mclaren_p1_gtr.glb',
    primaryColor: '#f97316',
    accentColor: '#0f172a',
    badgeColor: '#fb923c',
    defaultRimId: 'rim0',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 100,
      acceleration: 100,
      handling: 100,
      drift: 97,
    },
    physics: {
      topSpeedMultiplier: 1.23,
      accelMultiplier: 1.22,
      handlingMultiplier: 1.21,
    },
    unlockCost: 650000,
  },
  {
    id: 'strada_strale_82',
    name: 'STRALE 82',
    subtitle: '1982 Turbo V6 Classic',
    fullLabel: 'STRALE 82',
    tag: 'CLASSIC TURBO',
    category: 'SUPERCAR',
    tier: 'C',
    description: '1982 turbocharged V6 touring icon weighing just 1,150 kg — playful balance, sharp retro lines, and 278 km/h top speed.',
    modelFile: '/models/2.car',
    primaryColor: '#0e5148',
    accentColor: '#e2e8f0',
    badgeColor: '#06b6d4',
    defaultRimId: 'rim0',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 48,
      acceleration: 47,
      handling: 50,
      drift: 52,
    },
    physics: {
      topSpeedMultiplier: 1.03,
      accelMultiplier: 1.02,
      handlingMultiplier: 1.04,
    },
    unlockCost: 0,
  },
  {
    id: 'strada_corsa_6s',
    name: 'CORSA 6S',
    subtitle: 'Twin-Turbo Flat-6 GT',
    fullLabel: 'CORSA 6S',
    tag: 'TOURING GT',
    category: 'SUPERCAR',
    tier: 'B',
    description: '2025 twin-turbo flat-six grand tourer (518 HP · 1,510 kg) delivering razor-sharp front turn-in and 305 km/h pace.',
    modelFile: '/models/0.car',
    primaryColor: '#626a76',
    accentColor: '#f97316',
    badgeColor: '#3b82f6',
    defaultRimId: 'rim0',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 62,
      acceleration: 61,
      handling: 63,
      drift: 58,
    },
    physics: {
      topSpeedMultiplier: 1.08,
      accelMultiplier: 1.07,
      handlingMultiplier: 1.09,
    },
    unlockCost: 0,
  },
  {
    id: 'strada_falco_r',
    name: 'FALCO R',
    subtitle: 'Naturally Aspirated V10',
    fullLabel: 'FALCO R',
    tag: 'TRACK V10',
    category: 'HYPERCAR',
    tier: 'S',
    description: '2026 screaming V10 track special (702 HP · 1,430 kg) tuned for 335 km/h alpine runs and immense cornering grip.',
    modelFile: '/models/1.car',
    primaryColor: '#ab1e0a',
    accentColor: '#fbbf24',
    badgeColor: '#eab308',
    defaultRimId: 'rim0',
    defaultSpoilerId: 'spoiler0',
    stats: {
      speed: 82,
      acceleration: 80,
      handling: 81,
      drift: 75,
    },
    physics: {
      topSpeedMultiplier: 1.15,
      accelMultiplier: 1.14,
      handlingMultiplier: 1.16,
    },
    unlockCost: 180000,
  },
];

// Helper to normalize any legacy low-poly car IDs ('coupe', 's64', 'kit1', etc.) to the AAA supercar roster
export function normalizeCarId(id: string | undefined | null): BodyKitId {
  if (!id) return 'scion_gt';
  const cleaned = String(id).trim().toLowerCase();
  const found = BODY_KITS.find((k) => k.id === cleaned);
  if (found) return found.id;
  if (cleaned === 'kamaro' || cleaned === 'kit2' || cleaned === 'rally') return 'razor_f82';
  if (cleaned === 'ghini' || cleaned === 'kit3' || cleaned === 'italia') return 'ferrari';
  if (cleaned === 'fenyr' || cleaned === 'lamb') return 'solstice_ie';
  if (cleaned === 'police' || cleaned === 'mobil') return 'apex_g82';
  return 'scion_gt';
}

export interface RivalRacerData {
  id: string;
  name: string;
  color: string;
  carId?: string;
  carName?: string;
  rank: number;
  isLeader?: boolean;
  eliminated?: boolean;
  totalDistanceTraveled?: number;
  speedKmh: number;
  position: [number, number, number];
  roofWorldPos?: [number, number, number];
  screenX?: number;
  screenY?: number;
  onScreen?: boolean;
  distMeters?: number;
  mapX?: number;
  mapY?: number;
}

export interface OverheadTagScreenItem {
  id: string;
  name: string;
  color: string;
  isLeader: boolean;
  xPx: number;
  yPx: number;
  visible: boolean;
  opacity?: number;
  distMeters: number;
}

export interface OverheadTagsFramePayload {
  player: {
    xPx: number;
    yPx: number;
    visible: boolean;
  };
  rivals: OverheadTagScreenItem[];
}

export interface DailyStreakState {
  streakDay: number; // 1..7
  claimedToday: boolean;
  todayReward: number;
  lastClaimDate: string | null;
}

export const DAILY_STREAK_REWARDS: readonly number[] = [
  5000, 8000, 12000, 18000, 25000, 40000, 100000,
];

export type WeatherMode = 'clear' | 'overcast' | 'light_rain' | 'heavy_storm';

export interface WeatherSpec {
  id: WeatherMode;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
}

export const WEATHER_SPECS: WeatherSpec[] = [
  {
    id: 'clear',
    label: 'Clear Skies',
    shortLabel: 'Clear',
    description: 'Crisp physical Rayleigh sky with dry high-grip asphalt',
    accentHex: '#38bdf8',
  },
  {
    id: 'overcast',
    label: 'Overcast',
    shortLabel: 'Overcast',
    description: 'Soft layered cloud deck with diffused light and damp tarmac',
    accentHex: '#cbd5e1',
  },
  {
    id: 'light_rain',
    label: 'Light Rain',
    shortLabel: 'Light Rain',
    description: 'Steady raindrops, reflective wet asphalt sheen, and auto-headlights',
    accentHex: '#60a5fa',
  },
  {
    id: 'heavy_storm',
    label: 'Heavy Storm',
    shortLabel: 'Heavy Storm',
    description: 'Dense storm clouds, standing water puddles, splash ripples, and slanted rain',
    accentHex: '#93c5fd',
  },
];

export function normalizeWeatherMode(id?: string | null): WeatherMode {
  const s = String(id || '').trim().toLowerCase();
  if (s === 'clear' || s === 'overcast' || s === 'light_rain' || s === 'heavy_storm') {
    return s;
  }
  if (s === 'mist' || s === 'fog' || s === 'cloudy') return 'overcast';
  if (s === 'drizzle' || s === 'rain') return 'light_rain';
  if (s === 'storm' || s === 'heavy_rain') return 'heavy_storm';
  return 'clear';
}

export function getNextWeatherMode(current: WeatherMode): WeatherMode {
  const idx = WEATHER_SPECS.findIndex((w) => w.id === current);
  return WEATHER_SPECS[(idx + 1) % WEATHER_SPECS.length].id;
}

/**
 * Default automatic weather selector when no manual weather override is chosen.
 */
export function pickAutoWeatherForMap(
  _mapId: MapId,
  _seed = 0,
  _season?: SeasonMode
): WeatherMode {
  return 'clear';
}

export function formatCompactCoins(amount: number): string {
  const safe = Math.max(0, Math.round(amount || 0));
  if (safe >= 100000) {
    const lakhs = safe / 100000;
    return `${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
  }
  if (safe >= 1000) {
    const k = safe / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}K`;
  }
  return String(safe);
}

export interface RaceTelemetry {
  speedKmh: number;
  lapCount: number;
  totalLaps?: number;
  raceProgress?: number;
  currentLapTime: number;
  totalRaceTime: number;
  bestLapTime: number | null;
  boostCharge: number;
  boostActive: number;
  shockwaveActive?: boolean;
  slipstreamActive?: boolean;
  nearMissActive?: boolean;
  nearMissIntensity?: number;
  nearMissCount?: number;
  nearMissStreak?: number;
  nearMissBonusCoins?: number;
  nearMissLastBonus?: number;
  closeDodgeActive?: boolean;
  closeDodgeIntensity?: number;
  closeDodgeCount?: number;
  autoGas?: boolean;
  weather?: WeatherMode;
  season?: SeasonMode;
  timeOfDay?: TimeOfDayMode;
  actionBanner?: string | null;
  actionBannerColor?: string;
  stuntCalloutText?: string | null;
  stuntCalloutType?:
    | 'flatspin'
    | 'barrel'
    | 'gap_clear'
    | 'catch_ramp'
    | 'chasm_recovery'
    | 'wall_wreck'
    | 'barrel_takedown'
    | null;
  knockdownComboCount?: number;
  knockdownFlashActive?: boolean;
  knockdownType?: string | null;
  knockdownVictimName?: string | null;
  knockdownComboRemainingSec?: number;
  shatteredGlassIntensity?: number;
  crashBlackoutIntensity?: number;
  crashImpactFlash?: number;
  crashCinematicMode?: 'knockdown' | 'player_wreck' | null;
  isDrifting: boolean;
  driftCharge?: number;
  driftBoostTier?: number;
  modeId?: RaceModeId;
  modeConfig?: RaceModeConfig;
  duelRivalId?: string | null;
  eliminationTimer?: number;
  remainingRacers?: number;
  driftScore?: number;
  currentDriftPoints?: number;
  driftCombo?: number;
  driftTargetGold?: number;
  countdownStep: number;
  cameraMode: number;
  autopilot: boolean;
  audioEnabled: boolean;
  positionRank: number; // 1st..6th
  rivals: RivalRacerData[];
  minimapPath?: [number, number][];
  playerMapPos?: [number, number];
  ghostMapPos?: [number, number] | null;
  ghostEnabled?: boolean;
  hasGhostPb?: boolean;
  ghostDeltaSec?: number | null;
  stuntCamActive?: boolean;
  raceNitroCount?: number;
  raceShockwaveCount?: number;
  raceDriftMeters?: number;
  raceLongestDriftSec?: number;
  raceTopSpeedKmh?: number;
  raceHeavyWallImpacts?: number;
  playerRoofTag?: {
    screenX: number;
    screenY: number;
    onScreen: boolean;
  };
  finishCelebrationActive?: boolean;
  finishCelebrationRank?: number;
  trafficComboMult?: number;
  trafficComboTimerFrac?: number;
  trafficNearMissSeq?: number;
  trafficLastFuelAddSec?: number;
  trafficLastFuelGainSeq?: number;
  trafficLastFuelGainLabel?: 'GATE' | '5×' | '2-WAY' | null;
  trafficNearMissAnimFrac?: number;
  trafficHeatTier?: number;
  trafficDistanceM?: number;
  trafficScore?: number;
  trafficHornCooldownFrac?: number;
  trafficFuelSec?: number;
  trafficFuelMaxSec?: number;
  trafficFuelFrac?: number;
  trafficFuelRefillFlash?: number;
  trafficFuelStalling?: boolean;
}

export type UpgradePartKey = 'engine' | 'turbo' | 'tires' | 'nitro';

export interface CarUpgradeLevels {
  engine: number; // 1..5
  turbo: number; // 1..5
  tires: number; // 1..5
  nitro: number; // 1..5
}

export const DEFAULT_CAR_UPGRADES: CarUpgradeLevels = {
  engine: 1,
  turbo: 1,
  tires: 1,
  nitro: 1,
};

export interface TrafficFuelSpec {
  maxFuelSeconds: number;
  nearMissRefillSeconds: number;
  oncomingNearMissRefillSeconds: number;
  streak5BonusSeconds: number;
}

export interface CarPhysicsMultipliers {
  topSpeedMultiplier: number;
  accelMultiplier: number;
  handlingMultiplier: number;
  driftAngleMultiplier?: number;
  nitroPowerMultiplier?: number;
  nitroDurationMultiplier?: number;
  isMaxUpgraded?: boolean;
  fuel?: TrafficFuelSpec;
}

export interface RealPhysicsValues {
  manualMaxSpeed: number;
  topSpeedKmh: number;
  manualAccel: number;
  gripMultiplier: number;
  baseDriftAngleRad: number;
  baseDriftAngleDeg: number;
  maxDriftAngleRad: number;
  maxDriftAngleDeg: number;
  nitroMaxSpeed: number;
  nitroTopSpeedKmh: number;
  nitroBoostAccel: number;
  nitroDurationSec: number;
  shockwaveDurationSec: number;
}

export const UPGRADE_PART_COSTS: Record<number, number> = {
  1: 4500,
  2: 9500,
  3: 18000,
  4: 32000,
};

export function getUpgradeCost(currentLevel: number): number | null {
  if (currentLevel >= 5) return null;
  return UPGRADE_PART_COSTS[currentLevel] ?? 32000;
}

/**
 * Single Unified Performance Rating (PR) Formula used across the entire game:
 * PR = Math.round(Speed * 1.45 + Accel * 1.35 + Grip * 1.25 + Drift * 1.15)
 */
export function computeCarPR(stats: {
  speed: number;
  acceleration: number;
  handling: number;
  drift: number;
}): number {
  return Math.round(
    stats.speed * 1.45 +
      stats.acceleration * 1.35 +
      stats.handling * 1.25 +
      stats.drift * 1.15
  );
}

/**
 * Per-level UI stat boosts for each of the 4 Garage upgrade categories (Lv.1/5 -> Lv.5/5).
 * Tapping any upgrade card shows a green "+" bar across Speed, Accel, Grip, and Drift,
 * with the primary stat receiving the largest boost.
 */
export const UPGRADE_STAT_DELTAS: Record<
  UpgradePartKey,
  {
    speed: number;
    acceleration: number;
    handling: number;
    drift: number;
    summaryLabel: string;
    physicsSummaryLabel: string;
  }
> = {
  engine: {
    speed: 3,
    acceleration: 1,
    handling: 1,
    drift: 1,
    summaryLabel: '+3 Speed · +1 Accel/Grip/Drift',
    physicsSummaryLabel: '+3% Top Spd · +1% Acc/Grp/Drf (1.1705x Lv.5)',
  },
  turbo: {
    speed: 1,
    acceleration: 3,
    handling: 1,
    drift: 1,
    summaryLabel: '+3 Accel · +1 Speed/Grip/Drift',
    physicsSummaryLabel: '+3.25% Acceleration / Lv (+13% Max)',
  },
  tires: {
    speed: 1,
    acceleration: 1,
    handling: 3,
    drift: 2,
    summaryLabel: '+3 Grip · +2 Drift · +1 Spd/Acc',
    physicsSummaryLabel: '+3.0% Grip & Drift Angle / Lv (+12% Max)',
  },
  nitro: {
    speed: 2,
    acceleration: 2,
    handling: 1,
    drift: 2,
    summaryLabel: '+2 Spd/Acc/Drift · +1 Grip',
    physicsSummaryLabel: '+3.0% Nitro Power & +3.5% Duration / Lv',
  },
};

export function computeRealPhysicsValues(
  physics: Required<CarPhysicsMultipliers>
): RealPhysicsValues {
  // Base calibrated constants in KartPhysicsController.js (1:1 synced with HUD speedKmh = speed * 864.0):
  // manualMaxSpeed = 0.172 * topSpeedMultiplier (starter 0.94x => ~140 km/h; S+ upgraded => ~200+ km/h)
  // manualAccel = 0.045 * accelMultiplier (1:1 synced with KartPhysicsController.js)
  // 4-Tier Blue Nitro: 1=+18km/h (1.5s), 2=+28km/h (2.4s), 3=+38km/h (3.3s), 4/MAX=+48km/h (4.2s)
  const manualMaxSpeed = Number((0.172 * physics.topSpeedMultiplier).toFixed(5));
  const topSpeedKmh = Number((manualMaxSpeed * 864.0).toFixed(1));
  const manualAccel = Number((0.045 * physics.accelMultiplier).toFixed(5));
  const gripMultiplier = Number(physics.handlingMultiplier.toFixed(4));
  const baseDriftAngleRad = Number((0.36 * physics.driftAngleMultiplier).toFixed(4));
  const baseDriftAngleDeg = Number(((baseDriftAngleRad * 180) / Math.PI).toFixed(2));
  const maxDriftAngleRad = Number((0.465 * physics.driftAngleMultiplier).toFixed(4));
  const maxDriftAngleDeg = Number(((maxDriftAngleRad * 180) / Math.PI).toFixed(2));
  const nitroMaxSpeed = Number(
    (manualMaxSpeed + (48.0 / 864.0) * physics.nitroPowerMultiplier).toFixed(5)
  );
  const nitroTopSpeedKmh = Number((nitroMaxSpeed * 864.0).toFixed(1));
  const nitroBoostAccel = Number((manualAccel * 1.56 * physics.nitroPowerMultiplier).toFixed(5));
  const nitroDurationSec = Number((1.50 * physics.nitroDurationMultiplier).toFixed(3));
  const shockwaveDurationSec = Number((4.20 * physics.nitroDurationMultiplier).toFixed(3));

  return {
    manualMaxSpeed,
    topSpeedKmh,
    manualAccel,
    gripMultiplier,
    baseDriftAngleRad,
    baseDriftAngleDeg,
    maxDriftAngleRad,
    maxDriftAngleDeg,
    nitroMaxSpeed,
    nitroTopSpeedKmh,
    nitroBoostAccel,
    nitroDurationSec,
    shockwaveDurationSec,
  };
}

export function getTrafficFuelSpec(
  kit: Pick<BodyKitSpec, 'tier'>,
  upgradeSteps: number
): TrafficFuelSpec {
  const tier = kit?.tier || 'D';
  // Starter baseline: 18.0s Tank, +1.6s Standard Near-Miss, +2.2s Oncoming (2-Way), +3.0s 5-Streak Surge.
  // Scales proportionally with higher-tier cars (C/B -> 20.5s, A/S -> 23.5s) and Garage upgrade steps (+0.6s/step).
  let baseMax = 18.0;
  if (tier === 'C' || tier === 'B') {
    baseMax = 20.5;
  } else if (tier === 'A' || tier === 'S') {
    baseMax = 23.5;
  }

  const safeSteps = Math.max(0, Math.floor(upgradeSteps || 0));
  const maxFuelSeconds = Number((baseMax + safeSteps * 0.6).toFixed(1));
  const scale = maxFuelSeconds / 18.0;
  const nearMissRefillSeconds = Number((1.6 * scale).toFixed(2));
  const oncomingNearMissRefillSeconds = Number((2.2 * scale).toFixed(2));
  const streak5BonusSeconds = Number((3.0 * scale).toFixed(2));

  return {
    maxFuelSeconds,
    nearMissRefillSeconds,
    oncomingNearMissRefillSeconds,
    streak5BonusSeconds,
  };
}

export function getEffectiveCarPerformance(
  kit: BodyKitSpec,
  upgrades?: Partial<CarUpgradeLevels>
) {
  const eng = Math.min(5, Math.max(1, upgrades?.engine ?? 1));
  const trb = Math.min(5, Math.max(1, upgrades?.turbo ?? 1));
  const tir = Math.min(5, Math.max(1, upgrades?.tires ?? 1));
  const nit = Math.min(5, Math.max(1, upgrades?.nitro ?? 1));

  const engSteps = eng - 1;
  const trbSteps = trb - 1;
  const tirSteps = tir - 1;
  const nitSteps = nit - 1;

  const speed =
    kit.stats.speed +
    engSteps * UPGRADE_STAT_DELTAS.engine.speed +
    trbSteps * UPGRADE_STAT_DELTAS.turbo.speed +
    tirSteps * UPGRADE_STAT_DELTAS.tires.speed +
    nitSteps * UPGRADE_STAT_DELTAS.nitro.speed;

  const acceleration =
    kit.stats.acceleration +
    engSteps * UPGRADE_STAT_DELTAS.engine.acceleration +
    trbSteps * UPGRADE_STAT_DELTAS.turbo.acceleration +
    tirSteps * UPGRADE_STAT_DELTAS.tires.acceleration +
    nitSteps * UPGRADE_STAT_DELTAS.nitro.acceleration;

  const handling =
    kit.stats.handling +
    engSteps * UPGRADE_STAT_DELTAS.engine.handling +
    trbSteps * UPGRADE_STAT_DELTAS.turbo.handling +
    tirSteps * UPGRADE_STAT_DELTAS.tires.handling +
    nitSteps * UPGRADE_STAT_DELTAS.nitro.handling;

  const drift =
    kit.stats.drift +
    engSteps * UPGRADE_STAT_DELTAS.engine.drift +
    trbSteps * UPGRADE_STAT_DELTAS.turbo.drift +
    tirSteps * UPGRADE_STAT_DELTAS.tires.drift +
    nitSteps * UPGRADE_STAT_DELTAS.nitro.drift;

  const pr = computeCarPR({ speed, acceleration, handling, drift });
  const carClass: 'D' | 'C' | 'B' | 'A' | 'S' = kit.tier;

  const isMaxUpgraded = eng === 5 && trb === 5 && tir === 5 && nit === 5;
  const fuel = getTrafficFuelSpec(kit, engSteps + trbSteps + tirSteps + nitSteps);

  // Multiplicative compounding for Engine across all 4 stats (matching UI stat deltas +3 Spd, +1 Acc, +1 Grp, +1 Drf):
  // - Engine per level: Top Speed * 1.03 (Lv.5/5 on 1.04 base = 1.04 * 1.03^4 = 1.170529 -> 1.1705),
  //   plus Accel * 1.01, Grip * 1.01, Drift Angle * 1.01
  // - Turbo, Tires, and Nitro keep their existing scaling unchanged.
  const engSpeedCompound = Math.pow(1.03, engSteps);
  const engSecondaryCompound = Math.pow(1.01, engSteps);

  const physics: Required<CarPhysicsMultipliers> = {
    topSpeedMultiplier: Number(
      (kit.physics.topSpeedMultiplier * engSpeedCompound).toFixed(4)
    ),
    accelMultiplier: Number(
      (
        kit.physics.accelMultiplier *
        (1 + trbSteps * 0.0325) *
        engSecondaryCompound
      ).toFixed(4)
    ),
    handlingMultiplier: Number(
      (
        kit.physics.handlingMultiplier *
        (1 + tirSteps * 0.03) *
        engSecondaryCompound
      ).toFixed(4)
    ),
    driftAngleMultiplier: Number(
      ((1 + tirSteps * 0.03) * engSecondaryCompound).toFixed(4)
    ),
    nitroPowerMultiplier: Number((1 + nitSteps * 0.03).toFixed(4)),
    nitroDurationMultiplier: Number((1 + nitSteps * 0.035).toFixed(4)),
    isMaxUpgraded,
    fuel,
  };

  const realPhysics = computeRealPhysicsValues(physics);

  return {
    levels: { engine: eng, turbo: trb, tires: tir, nitro: nit },
    isMaxUpgraded,
    stats: { speed, acceleration, handling, drift },
    pr,
    carClass,
    fuel,
    physics,
    realPhysics,
  };
}

/**
 * Single shared Performance Rating (PR) helper used across Lobby, Garage, and Upgrades.
 */
export function calculateCarPR(
  car: BodyKitSpec,
  upgrades?: Partial<CarUpgradeLevels>
): number {
  return getEffectiveCarPerformance(car, upgrades).pr;
}

export interface TrackRecord {
  bestLap: number | null;
  bestTotalTime: number | null;
  bestStars: number; // 0..3
  racesCompleted: number;
  wins: number;
  bestTrafficDistanceM?: number;
  bestTrafficScore?: number;
}

export interface PlayerCareerState {
  xp: number;
  totalRaces: number;
  totalWins: number;
  totalUpgrades: number;
  mapsRaced: MapId[];
  bestSingleRaceTime: number | null;
  claimedMissionIds: string[];
  trackRecords: Record<string, TrackRecord>;
}

export const DEFAULT_CAREER_STATE: PlayerCareerState = {
  xp: 0,
  totalRaces: 0,
  totalWins: 0,
  totalUpgrades: 0,
  mapsRaced: [],
  bestSingleRaceTime: null,
  claimedMissionIds: [],
  trackRecords: {
    alpine_pass: { bestLap: null, bestTotalTime: null, bestStars: 0, racesCompleted: 0, wins: 0 },
    coast: { bestLap: null, bestTotalTime: null, bestStars: 0, racesCompleted: 0, wins: 0 },
    city: { bestLap: null, bestTotalTime: null, bestStars: 0, racesCompleted: 0, wins: 0 },
    canyon: { bestLap: null, bestTotalTime: null, bestStars: 0, racesCompleted: 0, wins: 0 },
    drift: { bestLap: null, bestTotalTime: null, bestStars: 0, racesCompleted: 0, wins: 0 },
    desert: { bestLap: null, bestTotalTime: null, bestStars: 0, racesCompleted: 0, wins: 0 },
    forest: { bestLap: null, bestTotalTime: null, bestStars: 0, racesCompleted: 0, wins: 0 },
  },
};

export interface DriverLevelInfo {
  level: number;
  title: string;
  currentXp: number;
  nextLevelXp: number;
  progressPct: number;
}

export function getDriverLevelInfo(xp: number): DriverLevelInfo {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  const xpPerLevel = 250;
  const level = Math.min(50, Math.floor(safeXp / xpPerLevel) + 1);
  const currentXp = safeXp % xpPerLevel;
  const titles = [
    'Rookie Driver',
    'Street Challenger',
    'Circuit Contender',
    'Drift Specialist',
    'Apex Runner',
    'Pro Motorsport',
    'Track Legend',
  ];
  const title = titles[Math.min(titles.length - 1, Math.floor((level - 1) / 2))];
  return {
    level,
    title,
    currentXp,
    nextLevelXp: xpPerLevel,
    progressPct: Math.min(100, Math.round((currentXp / xpPerLevel) * 100)),
  };
}

export interface MissionSpec {
  id: string;
  title: string;
  description: string;
  category: 'Daily' | 'Career';
  actionTarget?: 'events' | 'garage';
  rewardCoins: number;
  rewardXp: number;
  target: number;
  getProgress: (career: PlayerCareerState, unlockedCount: number) => number;
}

export const MISSIONS_LIST: MissionSpec[] = [
  {
    id: 'm_first_race',
    title: 'Ignition Start',
    description: 'Complete your first official race on any circuit.',
    category: 'Daily',
    actionTarget: 'events',
    rewardCoins: 8000,
    rewardXp: 100,
    target: 1,
    getProgress: (c) => c.totalRaces,
  },
  {
    id: 'm_first_win',
    title: 'Checkered Flag',
    description: 'Finish 1st place in any race event.',
    category: 'Daily',
    actionTarget: 'events',
    rewardCoins: 14000,
    rewardXp: 140,
    target: 1,
    getProgress: (c) => c.totalWins,
  },
  {
    id: 'm_tune_parts',
    title: 'Garage Tuner',
    description: 'Install 2 performance upgrades in the Garage.',
    category: 'Daily',
    actionTarget: 'garage',
    rewardCoins: 12000,
    rewardXp: 120,
    target: 2,
    getProgress: (c) => c.totalUpgrades,
  },
  {
    id: 'm_neon_city',
    title: 'Midnight Runner',
    description: 'Complete a race at Shibuya Metropolis circuit.',
    category: 'Daily',
    actionTarget: 'events',
    rewardCoins: 10000,
    rewardXp: 120,
    target: 1,
    getProgress: (c) => (c.mapsRaced.includes('city') ? 1 : 0),
  },
  {
    id: 'm_alpine_snow',
    title: 'Alpine Conqueror',
    description: 'Complete a race on an Alpine Mountain Pass circuit.',
    category: 'Career',
    actionTarget: 'events',
    rewardCoins: 12000,
    rewardXp: 120,
    target: 1,
    getProgress: (c) => (c.mapsRaced.includes('forest') ? 1 : 0),
  },
  {
    id: 'm_drift_arena',
    title: 'Autodrome Drift King',
    description: 'Complete a race at Autodrome Arena circuit.',
    category: 'Career',
    actionTarget: 'events',
    rewardCoins: 15000,
    rewardXp: 150,
    target: 1,
    getProgress: (c) => (c.mapsRaced.includes('drift') ? 1 : 0),
  },
  {
    id: 'm_world_tour',
    title: 'World Championship Tour',
    description: 'Race across all 5 global circuit regions.',
    category: 'Career',
    actionTarget: 'events',
    rewardCoins: 45000,
    rewardXp: 350,
    target: 5,
    getProgress: (c) => c.mapsRaced.filter((m) => m !== 'canyon').length,
  },
  {
    id: 'm_car_collector',
    title: 'Showroom Collector',
    description: 'Own 4 cars in your personal garage.',
    category: 'Career',
    actionTarget: 'garage',
    rewardCoins: 22000,
    rewardXp: 200,
    target: 4,
    getProgress: (_c, unlockedCount) => unlockedCount,
  },
  {
    id: 'm_pro_veteran',
    title: 'Season Veteran',
    description: 'Complete 5 total race events.',
    category: 'Career',
    actionTarget: 'events',
    rewardCoins: 35000,
    rewardXp: 280,
    target: 5,
    getProgress: (c) => c.totalRaces,
  },
];

export interface RivalStandingSnapshot {
  id: string;
  name: string;
  carId?: string;
  carName?: string;
  color: string;
  rank: number;
  eliminated?: boolean;
  totalDistanceTraveled?: number;
}

export type RivalId = 'bot_daddy' | 'bot_kira' | 'bot_ghost' | 'bot_goku' | 'bot_erwin';
export type RivalChallengeStatus = 'locked' | 'challenge' | 'rematch' | 'defeated';
export type RivalWagerTier = 500 | 1000 | 2500;
export type BossBadgeStatus = 'locked' | 'unlocked' | 'reclaimed';

export const DEFAULT_RIVAL_BOSS_BADGES: Record<RivalId, BossBadgeStatus> = {
  bot_goku: 'locked',
  bot_ghost: 'locked',
  bot_erwin: 'locked',
  bot_kira: 'locked',
  bot_daddy: 'locked',
};

export interface RivalProfileSpec {
  id: RivalId;
  name: string;
  initials: string;
  accentHex: string;
  archetypeLabel: string;
  drivingStyleIntel: string;
  bossBadgeTitleId: DriverTitleId;
  bossBadgeName: string;
  defaultWager: RivalWagerTier;
  recommendedTrackId: string;
  challengeMessage: string;
  rematchMessage: string;
  defeatedMessage: string;
  unlockHint: string;
}

export interface RivalThreadState {
  rivalId: RivalId;
  status: RivalChallengeStatus;
  unread: boolean;
  selectedWager: RivalWagerTier;
  winsAgainst: number;
  lossesAgainst: number;
  lastUpdatedAt: number;
}

export interface ActiveDuelContext {
  rivalId: RivalId;
  wager: RivalWagerTier;
  stakeEquippedBadge: boolean;
  stakedTitleId: DriverTitleId | null;
  trackId: string;
}

export interface RaceTelemetrySummary {
  missedNitroCount: number;
  collectedNitroCount: number;
  dryCatchRampCount: number;
  dryZeroNitroCatchRamps: number;
  chasmFallCount: number;
  guardrailWreckCount: number;
  maxWreckSpeedKmh: number;
  knockdownCount: number;
  knockedDownRivalIds: string[];
  closeDodgeCount?: number;
  obstacleHitCount?: number;
  firstObstacleHitLabel?: string | null;
  firstObstacleHitSpeedKmh?: number;
  barrelTakedownCount?: number;
  topSpeedKmh: number;
  driftMeters: number;
  winnerTimeDeltaSec: number;
  winnerName: string | null;
}

export interface DuelFinishOutcome {
  rivalId: RivalId;
  rivalName: string;
  won: boolean;
  wager: RivalWagerTier;
  coinDelta: number;
  badgeUnlockedName: string | null;
  badgeLostName: string | null;
  bossBadgeClaimedRivalId?: RivalId | null;
  bossBadgeRevokedRivalId?: RivalId | null;
  bossBadgeName?: string | null;
  rematchTriggered: boolean;
}

export type HighwayBountyMetric =
  | 'maxCombo'
  | 'distanceM'
  | 'oncomingNearMiss'
  | 'nearMissCount';

export interface HighwayMicroBountyDef {
  id: string;
  label: string;
  metric: HighwayBountyMetric;
  target: number;
  rewardCoins: number;
}

export const HIGHWAY_MICRO_BOUNTIES: HighwayMicroBountyDef[] = [
  {
    id: 'streak_6',
    label: 'Hit a 6x Near-Miss Streak',
    metric: 'maxCombo',
    target: 6,
    rewardCoins: 600,
  },
  {
    id: 'gate_2km',
    label: 'Reach the 2.0 KM Gate',
    metric: 'distanceM',
    target: 2000,
    rewardCoins: 750,
  },
  {
    id: 'oncoming_4',
    label: '4 Oncoming Near-Misses (2-Way)',
    metric: 'oncomingNearMiss',
    target: 4,
    rewardCoins: 800,
  },
  {
    id: 'nearmiss_10',
    label: '10 Near-Misses in One Run',
    metric: 'nearMissCount',
    target: 10,
    rewardCoins: 900,
  },
  {
    id: 'gate_3km',
    label: 'Reach the 3.0 KM Gate',
    metric: 'distanceM',
    target: 3000,
    rewardCoins: 1100,
  },
  {
    id: 'streak_9',
    label: 'Hit a 9x Near-Miss Streak',
    metric: 'maxCombo',
    target: 9,
    rewardCoins: 1250,
  },
];

export interface HighwayBountyRunSummary {
  label: string;
  completed: boolean;
  rewardCoins: number;
  achieved: number;
  target: number;
  unit?: 'm' | 'x' | '';
}

export interface HighwayNextGoalProgress {
  label: string;
  currentCoins: number;
  targetCoins: number;
  pct: number;
  ready: boolean;
}

export interface RaceFinishResult {
  totalTime: number;
  bestLap: number;
  lapTimes: number[];
  coinsEarned: number;
  xpEarned?: number;
  starsEarned?: number;
  finishRank: number; // 1..6 (1..2 in 1v1 Showdown)
  mapId?: MapId;
  trackId?: string;
  modeId?: RaceModeId;
  modeConfig?: RaceModeConfig;
  driftScore?: number;
  eliminated?: boolean;
  crashedOut?: boolean;
  crashReason?: string | null;
  nearMissCount?: number;
  nearMissBonusCoins?: number;
  rivalStandings?: RivalStandingSnapshot[];
  telemetrySummary?: RaceTelemetrySummary;
  duelOutcome?: DuelFinishOutcome | null;
  totalLaps?: number;
  trafficCrash?: boolean;
  trafficFuelOut?: boolean;
  trafficDistanceM?: number;
  trafficScore?: number;
  trafficCredits?: number;
  trafficPreviousBestM?: number;
  trafficLostCombo?: number;
  trafficMaxCombo?: number;
  trafficOncomingNearMissCount?: number;
  trafficKmGatesCrossed?: number;
  trafficHeatTier?: number;
  trafficRetentionHook?: string | null;
  trafficMode?: 'one_way' | 'two_way';
  trafficBestScore?: number;
  trafficIsNewBestScore?: boolean;
  trafficBountySummary?: HighwayBountyRunSummary | null;
  trafficNextGoal?: HighwayNextGoalProgress | null;
}

export type ControlMode = 'touch' | 'tilt';
export type TransmissionMode = 'auto' | 'manual';
export type FrameRateLimit = 60 | 120;
export type GraphicsQualityTier = 'low' | 'medium' | 'high';
export type CameraViewMode = 1 | 2 | 4;

export interface AppSettings {
  controlMode: ControlMode;
  autoAccelerate: boolean;
  transmissionMode: TransmissionMode;
  steeringSensitivity: number; // 50..150 (default 100)
  cameraMode: CameraViewMode; // 1 = Chase, 2 = Hood, 4 = Far
  showMinimap: boolean;
  showOverheadTags: boolean;
  frameRateLimit: FrameRateLimit; // 60 | 120
  graphicsQuality: GraphicsQualityTier; // 'low' | 'medium' | 'high'
  speedLinesAndShake: boolean;
  dynamicCloudsWeather: boolean;
  engineRaceSfxVolume: number; // 0..100
  uiGarageSfxVolume: number; // 0..100
  muteAll: boolean;
  radioSpotter: boolean;
  hapticVibration: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  controlMode: 'touch',
  autoAccelerate: false,
  transmissionMode: 'auto',
  steeringSensitivity: 100,
  cameraMode: 1,
  showMinimap: false,
  showOverheadTags: true,
  frameRateLimit: 60,
  graphicsQuality:
    typeof navigator !== 'undefined' && /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || '')
      ? 'medium'
      : 'high',
  speedLinesAndShake: true,
  dynamicCloudsWeather: true,
  engineRaceSfxVolume: 85,
  uiGarageSfxVolume: 80,
  muteAll: false,
  radioSpotter: true,
  hapticVibration: true,
};

export interface TheRaceEngineBridge {
  setScreen: (screen: GameState) => void;
  getScreen: () => GameState;
  setPaused?: (paused: boolean) => void;
  startRace: (
    modeId?: RaceModeId,
    options?: {
      duelRivalId?: string | null;
      holdForPreRaceIntel?: boolean;
      modeConfig?: Partial<RaceModeConfig>;
    }
  ) => void;
  beginRaceCountdown?: () => void;
  setRaceMode?: (modeId: RaceModeId, modeConfig?: Partial<RaceModeConfig>) => void;
  getRaceMode?: () => RaceModeId;
  getModeConfig?: () => RaceModeConfig;
  setMap?: (mapId: MapId, trackId?: string) => void;
  getMap?: () => MapId;
  getTrackId?: () => string;
  isStraightHighway?: () => boolean;
  triggerHornFlash?: () => boolean;
  setTrafficBestDistance?: (meters: number) => void;
  setTrafficFuelSpec?: (spec: TrafficFuelSpec) => void;
  unlockAudio?: () => boolean;
  instantRetryHighway?: () => void;
  setWeather?: (mode: WeatherMode) => WeatherMode;
  getWeather?: () => WeatherMode;
  cycleWeather?: () => WeatherMode;
  setSeason?: (season: SeasonMode) => SeasonMode;
  getSeason?: () => SeasonMode;
  setTimeOfDay?: (timeOfDay: TimeOfDayMode) => TimeOfDayMode;
  getTimeOfDay?: () => TimeOfDayMode;
  isFirstFrameReady?: () => boolean;
  isLobbyDeckReady?: () => boolean;
  playUnlockChime?: (variant?: 'item' | 'upgrade' | 'car') => void;
  setBodyKit: (
    kitId: BodyKitId,
    stats?: CarPhysicsMultipliers,
    customOverrides?: {
      rimId?: RimId;
      spoilerId?: SpoilerId;
      paintHex?: string | null;
      paintFinish?: PaintSpec | null;
      upgradeLevels?: CarUpgradeLevels;
    }
  ) => void;
  setCustomParts: (parts: {
    bodyId?: BodyKitId;
    rimId?: RimId;
    spoilerId?: SpoilerId;
    paintHex?: string | null;
    paintFinish?: PaintSpec | null;
    upgradeLevels?: CarUpgradeLevels;
  }) => void;
  setDriverProfileCosmetics?: (cosmetics: {
    plateText: string;
    plateStyleId: PlateStyleId;
    underbodyId: UnderbodyNeonId;
  }) => void;
  setUnderbodyGlow?: (underbodyId: UnderbodyNeonId) => void;
  setGarageDrawerOpen?: (isOpen: boolean) => void;
  setGarageFocusPart?: (
    part:
      | 'default'
      | 'paint'
      | 'livery'
      | 'tint'
      | 'spoiler'
      | 'plate'
      | 'rims'
      | 'calipers'
      | 'upgrades'
      | 'engine'
      | 'turbo'
      | 'nitro'
      | 'glow'
  ) => void;
  setCarPersonalization?: (
    cfg: import('../rendering/carPersonalizationFX').CarPersonalizationConfig | null,
    driverPlateText?: string
  ) => void;
  getCarPersonalizationCapabilities?: () => import('../rendering/carPersonalizationFX').CarPersonalizationCapabilities;
  clearCarPersonalizationCache?: () => void;
  triggerGarageNitroBurst?: (
    flameColor?: import('../rendering/carPersonalizationFX').NitroFlameColor,
    durationSec?: number
  ) => void;
  stopGarageNitroPreview?: () => void;
  setGarageNightMode?: (on: boolean) => boolean;
  getGarageNightMode?: () => boolean;
  setLobbyPreset?: (preset: 'day' | 'sunset' | 'night', instant?: boolean) => 'day' | 'sunset' | 'night';
  getLobbyPreset?: () => 'day' | 'sunset' | 'night';
  triggerGarageFX?: (
    partType:
      | 'paint'
      | 'spoiler'
      | 'rims'
      | 'upgrade'
      | 'engine'
      | 'turbo'
      | 'tyres'
      | 'nitro'
      | 'plate'
      | 'tint'
      | 'livery'
      | 'calipers',
    paintColor?: string | null
  ) => void;
  triggerGarageReveal?: (opts: {
    tier: 'quick' | 'cinematic';
    partType:
      | 'paint'
      | 'spoiler'
      | 'rims'
      | 'upgrade'
      | 'unlock'
      | 'engine'
      | 'turbo'
      | 'tyres'
      | 'nitro'
      | 'plate'
      | 'tint'
      | 'livery'
      | 'calipers';
    paintColor?: string | null;
    accentColor?: string | null;
    nitroFlameColor?: import('../rendering/carPersonalizationFX').NitroFlameColor;
    kitId?: BodyKitId;
    onMidpoint?: () => void;
    onComplete?: () => void;
  }) => void;
  skipGarageReveal?: () => void;
  isGarageRevealActive?: () => boolean;
  rotateShowroom?: (deltaRad: number) => void;
  setShowroomDragging?: (active: boolean) => void;
  setTouchControl: (
    dir: 'left' | 'right' | 'forward' | 'backward' | 'drift',
    isDown: boolean
  ) => void;
  clearTouchControls: () => void;
  setAnalogSteer?: (steer: number | null) => void;
  setSteeringSensitivity?: (scale: number) => void;
  triggerNitro: () => boolean;
  setAutoGas?: (val: boolean) => void;
  getAutoGas?: () => boolean;
  setGhostEnabled?: (val: boolean) => void;
  getGhostEnabled?: () => boolean;
  setCameraMode: (mode: number) => void;
  getCameraMode: () => number;
  cycleCameraMode?: () => number;
  setAutopilot: (val: boolean) => void;
  toggleAudio: () => boolean;
  setAudioEnabled: (val: boolean) => boolean;
  isAudioEnabled: () => boolean;
  setAudioVolumes?: (opts: {
    engineRaceSfx?: number;
    uiGarageSfx?: number;
    muted?: boolean;
  }) => void;
  setHapticsEnabled?: (enabled: boolean) => void;
  playSplashImpact: () => void;
  playUiClick: (variant?: 'click' | 'equip' | 'whoosh') => void;
  playCarRevPreview?: (kitId: BodyKitId) => void;
  stopCarRevPreview?: () => void;
  triggerUpgradePurchaseFeedback?: (
    part: UpgradePartKey,
    kitId: BodyKitId,
    isMaxUpgraded?: boolean
  ) => void;
  triggerCarUnlockCeremony?: (kitId: BodyKitId) => void;
  prefetchCar?: (kitId: BodyKitId) => void;
  prewarmGarageCars?: (kitIds?: BodyKitId[]) => void;
  isCarCached?: (kitId: BodyKitId) => boolean;
  onCarLoadStateChange?: (cb: (state: { loading: boolean; carId: string | null }) => void) => () => void;
  playVictoryVoice?: () => void;
  playGameOverVoice?: () => void;
  playEvilLaugh?: () => void;
  playUnlockOrStuntVoice?: () => void;
  setFrameRateLimit?: (fps: FrameRateLimit) => void;
  setGraphicsQuality?: (quality: GraphicsQualityTier) => void;
  setDynamicCloudsWeather?: (enabled: boolean) => void;
  setSpeedLinesAndShake?: (enabled: boolean) => void;
  setGraphicsSettings: (settings: {
    bloomStrength?: number;
    dofStrength?: number;
    lampIntensity?: number;
    visualQuality?: 'performance' | 'ultra';
  }) => void;
  getGraphicsSettings: () => {
    bloomStrength: number;
    dofStrength: number;
    lampIntensity: number;
    visualQuality?: 'performance' | 'ultra';
  };
  completeRaceDemo: () => void;
  onTelemetry: (cb: (data: RaceTelemetry) => void) => () => void;
  onOverheadTagsFrame?: (cb: (frame: OverheadTagsFramePayload) => void) => () => void;
  onRaceFinish: (
    cb: (res: {
      totalTime: number;
      bestLap: number;
      lapTimes: number[];
      finishRank: number;
      driftScore?: number;
      eliminated?: boolean;
      crashedOut?: boolean;
      crashReason?: string | null;
      nearMissCount?: number;
      nearMissBonusCoins?: number;
      trafficCrash?: boolean;
      trafficFuelOut?: boolean;
      trafficDistanceM?: number;
      trafficScore?: number;
      trafficCredits?: number;
      trafficPreviousBestM?: number;
      trafficLostCombo?: number;
      trafficMaxCombo?: number;
      trafficOncomingNearMissCount?: number;
      trafficKmGatesCrossed?: number;
      trafficHeatTier?: number;
      trafficRetentionHook?: string | null;
      modeId?: RaceModeId;
      modeConfig?: RaceModeConfig;
      rivalStandings?: RivalStandingSnapshot[];
      raceNitroCount?: number;
      raceShockwaveCount?: number;
      raceDriftMeters?: number;
      raceLongestDriftSec?: number;
      raceTopSpeedKmh?: number;
      raceHeavyWallImpacts?: number;
      raceMissedNitroCount?: number;
      raceCollectedNitroCount?: number;
      raceDryCatchRampCount?: number;
      raceDryZeroNitroCatchRamps?: number;
      raceChasmFallCount?: number;
      raceGuardrailWreckCount?: number;
      raceMaxWreckSpeedKmh?: number;
      raceKnockdownCount?: number;
      raceKnockedDownRivalIds?: string[];
      raceCloseDodgeCount?: number;
      raceObstacleHitCount?: number;
      raceFirstObstacleHitLabel?: string | null;
      raceFirstObstacleHitSpeedKmh?: number;
      raceBarrelTakedownCount?: number;
      duelRivalId?: string | null;
      winnerTimeDeltaSec?: number;
      winnerName?: string | null;
    }) => void
  ) => () => void;
}

declare global {
  interface Window {
    __theRaceEngine?: TheRaceEngineBridge;
    __theRaceHapticsEnabled?: boolean;
  }
}

export function formatRaceTime(seconds: number | null | undefined): string {
  const safeSecs = Math.max(0, Number(seconds) || 0);
  const totalCentis = Math.floor(safeSecs * 100);
  const mins = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    centis
  ).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// DRIVER PROFILE & 16 TIERED ACHIEVEMENTS (Phase 2 Part 1)
// ---------------------------------------------------------------------------

export type AvatarId = 'helmet' | 'turbo' | 'crown' | 'flame' | 'bolt' | 'shield';

export interface AvatarEmblemSpec {
  id: AvatarId;
  name: string;
  accentHex: string;
  bgHex: string;
}

export const AVATAR_EMBLEMS: AvatarEmblemSpec[] = [
  { id: 'helmet', name: 'Apex', accentHex: '#22D3EE', bgHex: '#0C2A3A' },
  { id: 'turbo', name: 'Turbo', accentHex: '#38BDF8', bgHex: '#0E243D' },
  { id: 'crown', name: 'Crown', accentHex: '#FACC15', bgHex: '#332609' },
  { id: 'flame', name: 'Nitro', accentHex: '#FB7185', bgHex: '#3B111E' },
  { id: 'bolt', name: 'Surge', accentHex: '#A78BFA', bgHex: '#24143D' },
  { id: 'shield', name: 'Shield', accentHex: '#34D399', bgHex: '#0B2E24' },
];

export type DriverTitleId =
  | 'street_rookie'
  | 'nitro_runner'
  | 'speed_demon'
  | 'corner_carver'
  | 'drift_king'
  | 'challenger'
  | 'street_champ'
  | 'apex_predator'
  | 'collector'
  | 'road_runner'
  | 'highway_legend'
  | 'shockwave_god'
  | 'mach_one'
  | 'slide_master'
  | 'drift_emperor'
  | 'clean_racer'
  | 'ghost_driver'
  | 'tuner_pro'
  | 'apex_engineer'
  | 'legendary_tourist'
  | 'boss_daddy'
  | 'boss_kira'
  | 'boss_ghost'
  | 'boss_goku'
  | 'boss_erwin';

export interface DriverTitleSpec {
  id: DriverTitleId;
  label: string;
  accentHex: string;
  unlockHint?: string;
}

export const DRIVER_TITLES: DriverTitleSpec[] = [
  { id: 'street_rookie', label: 'STREET ROOKIE', accentHex: '#94A3B8' },
  { id: 'nitro_runner', label: 'NITRO RUNNER', accentHex: '#22D3EE', unlockHint: 'Boost Addict · Silver' },
  { id: 'speed_demon', label: 'SPEED DEMON', accentHex: '#38BDF8', unlockHint: 'Velocity Demon · Silver' },
  { id: 'corner_carver', label: 'CORNER CARVER', accentHex: '#F97316', unlockHint: 'Sideways Mastery · Silver' },
  { id: 'drift_king', label: 'DRIFT KING', accentHex: '#FACC15', unlockHint: 'Sideways Mastery · Apex' },
  { id: 'challenger', label: 'CHALLENGER', accentHex: '#34D399', unlockHint: 'Champion Ladder · Bronze' },
  { id: 'street_champ', label: 'STREET CHAMP', accentHex: '#F43F5E', unlockHint: 'Champion Ladder · Silver' },
  { id: 'apex_predator', label: 'APEX PREDATOR', accentHex: '#EF4444', unlockHint: 'Champion Ladder · Apex' },
  { id: 'collector', label: 'COLLECTOR', accentHex: '#C084FC', unlockHint: 'Showroom Mogul · Silver' },
  { id: 'road_runner', label: 'ROAD RUNNER', accentHex: '#38BDF8', unlockHint: 'Road Warrior · Silver' },
  { id: 'highway_legend', label: 'HIGHWAY LEGEND', accentHex: '#22D3EE', unlockHint: 'Road Warrior · Apex' },
  { id: 'shockwave_god', label: 'SHOCKWAVE GOD', accentHex: '#A855F7', unlockHint: 'Boost Addict · Apex' },
  { id: 'mach_one', label: 'MACH ONE', accentHex: '#FACC15', unlockHint: 'Velocity Demon · Apex' },
  { id: 'slide_master', label: 'SLIDE MASTER', accentHex: '#FB7185', unlockHint: 'Drift Surgeon · Silver' },
  { id: 'drift_emperor', label: 'DRIFT EMPEROR', accentHex: '#EAB308', unlockHint: 'Drift Surgeon · Apex' },
  { id: 'clean_racer', label: 'CLEAN RACER', accentHex: '#10B981', unlockHint: 'Untouchable · Silver' },
  { id: 'ghost_driver', label: 'GHOST DRIVER', accentHex: '#06B6D4', unlockHint: 'Untouchable · Apex' },
  { id: 'tuner_pro', label: 'TUNER PRO', accentHex: '#3B82F6', unlockHint: 'Master Mechanic · Silver' },
  { id: 'apex_engineer', label: 'APEX ENGINEER', accentHex: '#10B981', unlockHint: 'Master Mechanic · Apex' },
  { id: 'legendary_tourist', label: 'LEGENDARY TOURIST', accentHex: '#F59E0B', unlockHint: 'Map Explorer · Apex' },
  { id: 'boss_daddy', label: 'KINGPIN HEAVY CREST', accentHex: '#9333EA', unlockHint: 'Defeat DADDY in a 1v1 Duel' },
  { id: 'boss_kira', label: 'KIRA APEX CROWN', accentHex: '#06B6D4', unlockHint: 'Defeat KIRA in a 1v1 Duel' },
  { id: 'boss_ghost', label: 'PHANTOM SHADOW MASK', accentHex: '#14B8A6', unlockHint: 'Defeat GHOST in a 1v1 Duel' },
  { id: 'boss_goku', label: 'SAIYAN KI CREST', accentHex: '#FACC15', unlockHint: 'Defeat GOKU in a 1v1 Duel' },
  { id: 'boss_erwin', label: 'COMMANDER WINGS EMBLEM', accentHex: '#10B981', unlockHint: 'Defeat ERWIN in a 1v1 Duel' },
];

export const RIVAL_PROFILES: RivalProfileSpec[] = [
  {
    id: 'bot_daddy',
    name: 'DADDY',
    initials: 'DD',
    accentHex: '#9333EA',
    archetypeLabel: 'Drift Specialist',
    drivingStyleIntel:
      'DADDY: Wide corner drifter — dive inside the apex and pull away on long straights.',
    bossBadgeTitleId: 'boss_daddy',
    bossBadgeName: 'Kingpin Heavy Crest',
    defaultWager: 500,
    recommendedTrackId: 'sr-spring-sunset',
    challengeMessage:
      'Saw you sliding through traffic. Meet me 1v1 on Spring Sunset — no pack to hide behind, winner takes double.',
    rematchMessage:
      'One clean run does not settle it. Put your coins and my Kingpin Heavy Crest back on the line right now.',
    defeatedMessage:
      'Clean lines and sharper exits. The Kingpin Heavy Crest is yours — call me out anytime you want another high-stakes run.',
    unlockHint: 'Win a standard race or knock down DADDY to unlock.',
  },
  {
    id: 'bot_ghost',
    name: 'GHOST',
    initials: 'GH',
    accentHex: '#14B8A6',
    archetypeLabel: 'Aggressive Side-Rammer',
    drivingStyleIntel:
      'GHOST: Aggressive side-rammer — watch for the amber side flash and counter with a sharp Drift-Slam.',
    bossBadgeTitleId: 'boss_ghost',
    bossBadgeName: 'Phantom Shadow Mask',
    defaultWager: 1000,
    recommendedTrackId: 'hw-city',
    challengeMessage:
      'You barely survived the last pack. Step onto City Express for a pure 1v1 showdown — watch your doors.',
    rematchMessage:
      'Still licking your fenders? Double down and prove you can keep the Phantom Shadow Mask without hitting the rail.',
    defeatedMessage:
      'You read every side-swipe and countered hard. Respect — the Phantom Shadow Mask is yours.',
    unlockHint: 'Win a standard race or knock down GHOST to unlock.',
  },
  {
    id: 'bot_kira',
    name: 'KIRA',
    initials: 'KR',
    accentHex: '#06B6D4',
    archetypeLabel: 'Clean Technical Ace',
    drivingStyleIntel:
      'KIRA: Clean apex specialist — carries razor-sharp speed through corners; brake late and hold the inside line.',
    bossBadgeTitleId: 'boss_kira',
    bossBadgeName: 'Kira Apex Crown',
    defaultWager: 1000,
    recommendedTrackId: 'sr-summer-day',
    challengeMessage:
      'Your split times caught my eye. Bring your best tune to Summer Day — pure pace, zero traffic.',
    rematchMessage:
      'Your exits were two tenths slow on the final sector. Come back and defend the Kira Apex Crown.',
    defeatedMessage:
      'Flawless cornering pace and zero wasted momentum. You earned the Kira Apex Crown.',
    unlockHint: 'Win a standard race or knock down KIRA to unlock.',
  },
  {
    id: 'bot_goku',
    name: 'GOKU',
    initials: 'GK',
    accentHex: '#FACC15',
    archetypeLabel: 'High-Speed Pace Runner',
    drivingStyleIntel:
      'GOKU: Relentless high-speed pace — stay clean off the guardrails and chain tight corner exits.',
    bossBadgeTitleId: 'boss_goku',
    bossBadgeName: 'Saiyan Ki Crest',
    defaultWager: 2500,
    recommendedTrackId: 'sr-summer-day',
    challengeMessage:
      'Heard you have been clearing every pack on the circuit. Let us test pure raw pace on Summer Coast — 2,500 Coins on the line.',
    rematchMessage:
      'You are getting faster, I will give you that. Ready for Round 2 with the Saiyan Ki Crest on the line?',
    defeatedMessage:
      'Now that was real speed. Take the Saiyan Ki Crest — next time I am bringing an even sharper setup.',
    unlockHint: 'Win a standard race or knock down GOKU to unlock.',
  },
  {
    id: 'bot_erwin',
    name: 'ERWIN',
    initials: 'EW',
    accentHex: '#10B981',
    archetypeLabel: 'Touge Drift Tactician',
    drivingStyleIntel:
      'ERWIN: Technical hairpin specialist — brake cleanly into switchbacks and whip cleanly through the apex.',
    bossBadgeTitleId: 'boss_erwin',
    bossBadgeName: 'Commander Wings Emblem',
    defaultWager: 2500,
    recommendedTrackId: 'sr-autumn-day',
    challengeMessage:
      'Straight-line speed is easy. Beat me 1v1 through the hairpins of Autumn Day and claim my Commander Wings Emblem.',
    rematchMessage:
      'The mountain bends took your momentum. Adjust your braking point and defend the Commander Wings Emblem.',
    defeatedMessage:
      'Commanding line through every hairpin. The Commander Wings Emblem belongs on your banner.',
    unlockHint: 'Win a standard race or knock down ERWIN to unlock.',
  },
];

export type PlateStyleId = UnifiedPlateStyleId;

export interface PlateStyleSpec {
  id: PlateStyleId;
  name: string;
  accentHex: string;
  cost: number;
  unlockHint?: string;
}

export const PLATE_STYLES: PlateStyleSpec[] = UNIFIED_PLATE_CATALOG.map((p) => ({
  id: p.id,
  name: p.name,
  accentHex: p.accentHex,
  cost: p.cost,
  unlockHint: p.unlockHint,
}));

export type CustomizeOptionCategory =
  | 'finish'
  | 'stripe'
  | 'zone'
  | 'rimFinish'
  | 'caliper'
  | 'windowTint'
  | 'drlTint'
  | 'plate'
  | 'nitro'
  | 'underbody';

/** Single source of truth for non-starter Customize coin prices (0 = true free starter default). */
export const CUSTOMIZE_OPTION_PRICES: Record<CustomizeOptionCategory, Record<string, number>> = {
  finish: {
    gloss: 0,
    metallic: 6000,
    matte: 8500,
    candy: 12000,
    carbon: 18000,
  },
  stripe: {
    none: 0,
    twin_center: 7500,
  },
  zone: {
    body: 0,
    gloss_black: 8000,
    carbon: 14000,
  },
  rimFinish: {
    stock: 0,
    gunmetal: 5500,
    satin_black: 7000,
    bronze: 9000,
    chrome: 11000,
    body_matched: 14000,
  },
  caliper: {
    red: 0,
    silver: 4500,
    yellow: 5500,
    orange: 5500,
    cyan: 7000,
  },
  windowTint: {
    stock: 0,
    smoke: 5000,
    limo: 8500,
    mirror: 12000,
  },
  drlTint: {
    white: 0,
    gt3_yellow: 7500,
    ice_blue: 9000,
  },
  plate: {
    classic_white: 0,
    euro_plate: 6500,
    jdm_white: 7500,
    stealth_black: 14000,
    carbon_fiber: 18000,
    neon_cyan: 26000,
    gold_vip: 40000,
  },
  nitro: {
    blue: 0,
    purple: 14000,
    gold: 18000,
    emerald: 24000,
  },
  underbody: {
    none: 0,
    electric_cyan: 9000,
    crimson_pulse: 11500,
    purple_plasma: 14500,
    emerald_venom: 17500,
    solar_gold: 22000,
  },
};

export function getCustomizeOptionKey(category: CustomizeOptionCategory, itemId: string): string {
  return `${category}:${itemId}`;
}

export function getCustomizeOptionPrice(category: CustomizeOptionCategory, itemId: string): number {
  return CUSTOMIZE_OPTION_PRICES[category]?.[itemId] ?? 0;
}

export const DEFAULT_FREE_CUSTOMIZE_KEYS: readonly string[] = [
  'finish:gloss',
  'stripe:none',
  'zone:body',
  'rimFinish:stock',
  'caliper:red',
  'windowTint:stock',
  'drlTint:white',
  'plate:classic_white',
  'nitro:blue',
  'underbody:none',
];

export type UnderbodyNeonId =
  | 'none'
  | 'electric_cyan'
  | 'crimson_pulse'
  | 'purple_plasma'
  | 'emerald_venom'
  | 'solar_gold';

export interface UnderbodyNeonSpec {
  id: UnderbodyNeonId;
  name: string;
  hex: string;
  cost: number;
  unlockHint?: string;
}

export const UNDERBODY_NEONS: UnderbodyNeonSpec[] = [
  { id: 'none', name: 'None', hex: '#475569', cost: 0 },
  { id: 'electric_cyan', name: 'Electric Cyan', hex: '#22D3EE', cost: 9000 },
  { id: 'crimson_pulse', name: 'Crimson Pulse', hex: '#F43F5E', cost: 11500, unlockHint: 'Champion Ladder · Gold' },
  { id: 'purple_plasma', name: 'Purple Plasma', hex: '#A855F7', cost: 14500, unlockHint: 'Apex Consistency · Gold' },
  { id: 'emerald_venom', name: 'Emerald Venom', hex: '#10B981', cost: 17500, unlockHint: 'Road Warrior · Gold' },
  { id: 'solar_gold', name: 'Solar Gold', hex: '#FACC15', cost: 22000, unlockHint: 'Master Mechanic · Gold' },
];

export type AchievementCategoryId = 'speed_nitro' | 'drift_mastery' | 'race_wins' | 'garage';

export const ACHIEVEMENT_CATEGORIES: { id: AchievementCategoryId; label: string }[] = [
  { id: 'speed_nitro', label: 'Speed' },
  { id: 'drift_mastery', label: 'Drift Mastery' },
  { id: 'race_wins', label: 'Race Wins' },
  { id: 'garage', label: 'Garage' },
];

export type AchievementCosmeticReward =
  | { type: 'title'; id: DriverTitleId; label: string }
  | { type: 'plate'; id: PlateStyleId; label: string }
  | { type: 'underbody'; id: UnderbodyNeonId; label: string };

export interface MasterAchievementTierSpec {
  tier: 0 | 1 | 2 | 3;
  tierLabel: 'BRONZE' | 'SILVER' | 'GOLD' | 'APEX LEGEND';
  target: number;
  unit?: string;
  rewardCoins: number;
  rewardCosmetic?: AchievementCosmeticReward;
  goalText: string;
  getValue?: (
    profile: DriverProfileState,
    career: PlayerCareerState,
    ownedCarsCount: number,
    maxedCarsCount: number
  ) => number;
}

export interface MasterAchievementCardSpec {
  id: string;
  category: AchievementCategoryId;
  title: string;
  description: string;
  tiers: [
    MasterAchievementTierSpec,
    MasterAchievementTierSpec,
    MasterAchievementTierSpec,
    MasterAchievementTierSpec
  ];
  getValue: (
    profile: DriverProfileState,
    career: PlayerCareerState,
    ownedCarsCount: number,
    maxedCarsCount: number
  ) => number;
}

export const MASTER_ACHIEVEMENT_CARDS: MasterAchievementCardSpec[] = [
  {
    id: 'champion_ladder',
    category: 'race_wins',
    title: 'Champion Ladder',
    description: 'Win championship race events across all global circuits',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 5, rewardCoins: 3000, rewardCosmetic: { type: 'title', id: 'challenger', label: 'CHALLENGER' }, goalText: 'Win 5 race events' },
      { tier: 1, tierLabel: 'SILVER', target: 25, rewardCoins: 10000, rewardCosmetic: { type: 'title', id: 'street_champ', label: 'STREET CHAMP' }, goalText: 'Win 25 race events' },
      { tier: 2, tierLabel: 'GOLD', target: 75, rewardCoins: 25000, rewardCosmetic: { type: 'underbody', id: 'crimson_pulse', label: 'Crimson Pulse' }, goalText: 'Win 75 race events' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 200, rewardCoins: 60000, rewardCosmetic: { type: 'title', id: 'apex_predator', label: 'APEX PREDATOR' }, goalText: 'Win 200 race events' },
    ],
    getValue: (_p, career) => career.totalWins,
  },
  {
    id: 'sideways_mastery',
    category: 'drift_mastery',
    title: 'Sideways Mastery',
    description: 'Accumulate total drift slide distance across all tracks',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 3000, unit: 'm', rewardCoins: 2500, goalText: 'Drift 3,000m total distance' },
      { tier: 1, tierLabel: 'SILVER', target: 15000, unit: 'm', rewardCoins: 8000, rewardCosmetic: { type: 'title', id: 'corner_carver', label: 'CORNER CARVER' }, goalText: 'Drift 15,000m total distance' },
      { tier: 2, tierLabel: 'GOLD', target: 50000, unit: 'm', rewardCoins: 20000, rewardCosmetic: { type: 'plate', id: 'carbon_fiber', label: 'Carbon Fiber' }, goalText: 'Drift 50,000m total distance' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 150000, unit: 'm', rewardCoins: 50000, rewardCosmetic: { type: 'title', id: 'drift_king', label: 'DRIFT KING' }, goalText: 'Drift 150,000m total distance' },
    ],
    getValue: (profile) => Math.floor(profile.stats.totalDriftMeters),
  },
  {
    id: 'road_warrior',
    category: 'race_wins',
    title: 'Road Warrior',
    description: 'Complete total race events and career sessions',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 10, rewardCoins: 2000, goalText: 'Complete 10 total races' },
      { tier: 1, tierLabel: 'SILVER', target: 50, rewardCoins: 7500, rewardCosmetic: { type: 'title', id: 'road_runner', label: 'ROAD RUNNER' }, goalText: 'Complete 50 total races' },
      { tier: 2, tierLabel: 'GOLD', target: 150, rewardCoins: 18000, rewardCosmetic: { type: 'underbody', id: 'emerald_venom', label: 'Emerald Venom' }, goalText: 'Complete 150 total races' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 400, rewardCoins: 45000, rewardCosmetic: { type: 'title', id: 'highway_legend', label: 'HIGHWAY LEGEND' }, goalText: 'Complete 400 total races' },
    ],
    getValue: (_p, career) => career.totalRaces,
  },
  {
    id: 'boost_addict',
    category: 'speed_nitro',
    title: 'Apex Consistency',
    description: 'Stack race victories and clean finishes across pure-pace events',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 3, rewardCoins: 2000, goalText: 'Earn 3 combined wins & clean finishes' },
      { tier: 1, tierLabel: 'SILVER', target: 15, rewardCoins: 6500, rewardCosmetic: { type: 'title', id: 'nitro_runner', label: 'APEX RUNNER' }, goalText: 'Earn 15 combined wins & clean finishes' },
      { tier: 2, tierLabel: 'GOLD', target: 45, rewardCoins: 16000, rewardCosmetic: { type: 'underbody', id: 'purple_plasma', label: 'Purple Plasma' }, goalText: 'Earn 45 combined wins & clean finishes' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 120, rewardCoins: 40000, rewardCosmetic: { type: 'title', id: 'shockwave_god', label: 'APEX LEGEND' }, goalText: 'Earn 120 combined wins & clean finishes' },
    ],
    getValue: (profile, career) => career.totalWins + profile.stats.cleanWins,
  },
  {
    id: 'velocity_demon',
    category: 'speed_nitro',
    title: 'Velocity Demon',
    description: 'Hit blistering top speeds on clean high-speed straights',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 165, unit: 'KMH', rewardCoins: 2500, goalText: 'Reach 165 KMH top speed' },
      { tier: 1, tierLabel: 'SILVER', target: 180, unit: 'KMH', rewardCoins: 8000, rewardCosmetic: { type: 'title', id: 'speed_demon', label: 'SPEED DEMON' }, goalText: 'Reach 180 KMH top speed' },
      { tier: 2, tierLabel: 'GOLD', target: 195, unit: 'KMH', rewardCoins: 20000, rewardCosmetic: { type: 'plate', id: 'neon_cyan', label: 'Neon Cyan' }, goalText: 'Reach 195 KMH top speed' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 205, unit: 'KMH', rewardCoins: 50000, rewardCosmetic: { type: 'title', id: 'mach_one', label: 'MACH ONE' }, goalText: 'Reach 205 KMH top speed' },
    ],
    getValue: (profile) => profile.stats.topSpeedKmh,
  },
  {
    id: 'drift_surgeon',
    category: 'drift_mastery',
    title: 'Drift Surgeon',
    description: 'Hold single continuous drift slides without wall hits',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 2.5, unit: 's', rewardCoins: 3000, goalText: 'Hold 2.5s single drift' },
      { tier: 1, tierLabel: 'SILVER', target: 4.0, unit: 's', rewardCoins: 9000, rewardCosmetic: { type: 'title', id: 'slide_master', label: 'SLIDE MASTER' }, goalText: 'Hold 4.0s single drift' },
      { tier: 2, tierLabel: 'GOLD', target: 6.0, unit: 's', rewardCoins: 22000, goalText: 'Hold 6.0s single drift' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 8.5, unit: 's', rewardCoins: 55000, rewardCosmetic: { type: 'title', id: 'drift_emperor', label: 'DRIFT EMPEROR' }, goalText: 'Hold 8.5s single drift' },
    ],
    getValue: (profile) => Number(profile.stats.longestDriftSec.toFixed(1)),
  },
  {
    id: 'untouchable',
    category: 'race_wins',
    title: 'Untouchable',
    description: 'Secure clean wins with zero heavy guardrail crashes',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 3, rewardCoins: 3500, goalText: 'Achieve 3 clean wins' },
      { tier: 1, tierLabel: 'SILVER', target: 10, rewardCoins: 10000, rewardCosmetic: { type: 'title', id: 'clean_racer', label: 'CLEAN RACER' }, goalText: 'Achieve 10 clean wins' },
      { tier: 2, tierLabel: 'GOLD', target: 25, rewardCoins: 25000, goalText: 'Achieve 25 clean wins' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 60, rewardCoins: 60000, rewardCosmetic: { type: 'title', id: 'ghost_driver', label: 'GHOST DRIVER' }, goalText: 'Achieve 60 clean wins' },
    ],
    getValue: (profile) => profile.stats.cleanWins,
  },
  {
    id: 'showroom_mogul',
    category: 'garage',
    title: 'Showroom Mogul',
    description: 'Collect exotic supercars and hypercars in the Garage',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 2, rewardCoins: 2500, goalText: 'Own 2 garage supercars' },
      { tier: 1, tierLabel: 'SILVER', target: 4, rewardCoins: 8000, rewardCosmetic: { type: 'title', id: 'collector', label: 'COLLECTOR' }, goalText: 'Own 4 garage supercars' },
      { tier: 2, tierLabel: 'GOLD', target: 7, rewardCoins: 22000, goalText: 'Own 7 garage supercars' },
      { tier: 3, tierLabel: 'APEX LEGEND', target: 9, rewardCoins: 60000, rewardCosmetic: { type: 'plate', id: 'gold_vip', label: '24K Gold VIP' }, goalText: 'Own all 9 supercars' },
    ],
    getValue: (_p, _c, ownedCount) => ownedCount,
  },
  {
    id: 'master_mechanic',
    category: 'garage',
    title: 'Master Mechanic',
    description: 'Install performance parts and max out car engines',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 5, rewardCoins: 2000, goalText: 'Install 5 upgrade parts' },
      { tier: 1, tierLabel: 'SILVER', target: 20, rewardCoins: 7500, rewardCosmetic: { type: 'title', id: 'tuner_pro', label: 'TUNER PRO' }, goalText: 'Install 20 upgrade parts' },
      {
        tier: 2,
        tierLabel: 'GOLD',
        target: 1,
        rewardCoins: 18000,
        rewardCosmetic: { type: 'underbody', id: 'solar_gold', label: 'Solar Gold' },
        goalText: 'Fully max out 1 car',
        getValue: (_p, _c, _o, maxedCarsCount) => maxedCarsCount,
      },
      {
        tier: 3,
        tierLabel: 'APEX LEGEND',
        target: 5,
        rewardCoins: 50000,
        rewardCosmetic: { type: 'title', id: 'apex_engineer', label: 'APEX ENGINEER' },
        goalText: 'Fully max out 5 cars',
        getValue: (_p, _c, _o, maxedCarsCount) => maxedCarsCount,
      },
    ],
    getValue: (_p, career) => career.totalUpgrades,
  },
  {
    id: 'map_explorer',
    category: 'garage',
    title: 'Map Explorer',
    description: 'Race and win across all international circuits',
    tiers: [
      { tier: 0, tierLabel: 'BRONZE', target: 2, rewardCoins: 2000, goalText: 'Race on 2 different maps' },
      { tier: 1, tierLabel: 'SILVER', target: 4, rewardCoins: 7500, goalText: 'Race on 4 different maps' },
      { tier: 2, tierLabel: 'GOLD', target: 6, rewardCoins: 20000, goalText: 'Race on all 6 maps' },
      {
        tier: 3,
        tierLabel: 'APEX LEGEND',
        target: 6,
        rewardCoins: 50000,
        rewardCosmetic: { type: 'title', id: 'legendary_tourist', label: 'LEGENDARY TOURIST' },
        goalText: 'Win 1st on all 6 maps',
        getValue: (_p, career) =>
          Object.entries(career.trackRecords).filter(([k, rec]) => !k.includes(':') && rec && rec.wins > 0).length,
      },
    ],
    getValue: (_p, career) => career.mapsRaced.length,
  },
];

export function findMasterCardForCosmetic(
  type: 'title' | 'plate' | 'underbody',
  cosmeticId: string
): { cardId: string; tierIndex: number } | null {
  for (const card of MASTER_ACHIEVEMENT_CARDS) {
    for (const tier of card.tiers) {
      if (tier.rewardCosmetic?.type === type && tier.rewardCosmetic.id === cosmeticId) {
        return { cardId: card.id, tierIndex: tier.tier };
      }
    }
  }
  return null;
}

export interface DriverProfileStats {
  totalNitroUsed: number;
  totalShockwaves: number;
  topSpeedKmh: number;
  totalDriftMeters: number;
  longestDriftSec: number;
  cleanWins: number;
}

export interface DriverProfileState {
  driverName: string; // max 10 chars, default 'SAM'
  plateText: string; // max 8 uppercase chars
  plateTextCustom: boolean;
  avatarId: AvatarId;
  equippedTitleId: DriverTitleId;
  equippedPlateStyleId: PlateStyleId;
  equippedUnderbodyId: UnderbodyNeonId;
  unlockedTitleIds: DriverTitleId[];
  unlockedPlateStyleIds: PlateStyleId[];
  unlockedUnderbodyIds: UnderbodyNeonId[];
  rivalBossBadges: Record<RivalId, BossBadgeStatus>;
  equippedBossBadgeId: RivalId | null;
  claimedAchievementIds: string[]; // backward compat
  claimedTiers: Record<string, number>; // cardId -> claimed tier count (0..4)
  stats: DriverProfileStats;
}

export const DEFAULT_DRIVER_PROFILE: DriverProfileState = {
  driverName: 'SAM',
  plateText: 'SAM',
  plateTextCustom: false,
  avatarId: 'helmet',
  equippedTitleId: 'street_rookie',
  equippedPlateStyleId: 'classic_white',
  equippedUnderbodyId: 'none',
  unlockedTitleIds: ['street_rookie'],
  unlockedPlateStyleIds: ['classic_white'],
  unlockedUnderbodyIds: ['none'],
  rivalBossBadges: { ...DEFAULT_RIVAL_BOSS_BADGES },
  equippedBossBadgeId: null,
  claimedAchievementIds: [],
  claimedTiers: {},
  stats: {
    totalNitroUsed: 0,
    totalShockwaves: 0,
    topSpeedKmh: 0,
    totalDriftMeters: 0,
    longestDriftSec: 0,
    cleanWins: 0,
  },
};

export function sanitizeDriverNameInput(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .slice(0, 10);
}

export function sanitizePlateTextInput(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .slice(0, 8);
}

export function getMasterAchievementProgress(
  card: MasterAchievementCardSpec,
  profile: DriverProfileState,
  career: PlayerCareerState,
  ownedCarsCount: number,
  maxedCarsCount: number
): {
  currentTierIndex: number; // 0..3
  currentTierSpec: MasterAchievementTierSpec | null;
  currentValue: number;
  isMaxed: boolean;
  isClaimable: boolean;
} {
  const claimedTiersMap = profile.claimedTiers || {};
  const claimedCount = Math.min(4, Math.max(0, Number(claimedTiersMap[card.id]) || 0));
  const isMaxed = claimedCount >= 4;
  const currentTierIndex = isMaxed ? 3 : claimedCount;
  const currentTierSpec = card.tiers[currentTierIndex] || null;
  const valueFn = currentTierSpec?.getValue || card.getValue;
  const currentValue = valueFn(profile, career, ownedCarsCount, maxedCarsCount);
  const isClaimable = !isMaxed && currentTierSpec !== null && currentValue >= currentTierSpec.target;

  return {
    currentTierIndex,
    currentTierSpec,
    currentValue,
    isMaxed,
    isClaimable,
  };
}

export function getMasterAchievementSummary(
  profile: DriverProfileState,
  career: PlayerCareerState,
  ownedCarsCount: number,
  maxedCarsCount: number
): {
  totalClaimedTiers: number; // 0..40
  totalTiers: number; // 40
  progressPct: number; // 0..100
  claimableCount: number;
} {
  let totalClaimedTiers = 0;
  let claimableCount = 0;
  const claimedTiersMap = profile.claimedTiers || {};

  for (const card of MASTER_ACHIEVEMENT_CARDS) {
    const claimed = Math.min(4, Math.max(0, Number(claimedTiersMap[card.id]) || 0));
    totalClaimedTiers += claimed;
    const prog = getMasterAchievementProgress(card, profile, career, ownedCarsCount, maxedCarsCount);
    if (prog.isClaimable) {
      claimableCount += 1;
    }
  }

  const progressPct = Math.min(100, Math.round((totalClaimedTiers / 40) * 100));
  return {
    totalClaimedTiers,
    totalTiers: 40,
    progressPct,
    claimableCount,
  };
}

export function getNextUnlockableProgress(
  profile: DriverProfileState,
  career: PlayerCareerState,
  ownedCarsCount: number,
  maxedCarsCount: number
): { progressPct: number; claimableCount: number; completedCount: number } {
  const sum = getMasterAchievementSummary(profile, career, ownedCarsCount, maxedCarsCount);
  return {
    progressPct: sum.progressPct,
    claimableCount: sum.claimableCount,
    completedCount: sum.totalClaimedTiers,
  };
}


