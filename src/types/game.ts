import circuitSunsetCoastImg from '../assets/images/circuit_sunset_coast_1795180167058.jpg';
import circuitNeonCityImg from '../assets/images/circuit_neon_city_1795180030711.jpg';
import circuitAlpineSnowImg from '../assets/images/circuit_alpine_snow_1795180030553.jpg';

export type GameState =
  | 'SPLASH'
  | 'MENU'
  | 'EVENTS'
  | 'GARAGE'
  | 'MISSIONS'
  | 'RACE'
  | 'GAMEOVER';

export type MapId = 'coast' | 'city' | 'canyon' | 'drift' | 'desert' | 'forest';

export type SeasonMode = 'spring' | 'summer' | 'autumn' | 'winter';
export type TimeOfDayMode = 'dawn' | 'day' | 'sunset' | 'night';

export type RaceModeId = 'circuit' | 'elimination' | 'drift' | 'time_attack';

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

export const MAP_ORDER: MapId[] = ['coast', 'city', 'canyon', 'drift', 'desert', 'forest'];

export const MAP_SPECS: MapSpec[] = [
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
    cleaned === 'coast' ||
    cleaned === 'city' ||
    cleaned === 'canyon' ||
    cleaned === 'drift' ||
    cleaned === 'desert' ||
    cleaned === 'forest'
  ) {
    return cleaned;
  }
  if (cleaned.includes('drift') || cleaned.includes('autodrome')) return 'drift';
  if (cleaned.includes('desert') || cleaned.includes('mojave')) return 'desert';
  if (cleaned.includes('forest') || cleaned.includes('hakone') || cleaned.includes('touge')) return 'forest';
  if (cleaned.includes('neon') || cleaned.includes('city') || cleaned.includes('shibuya')) return 'city';
  if (cleaned.includes('snow') || cleaned.includes('canyon') || cleaned.includes('alpine') || cleaned.includes('glacier')) return 'canyon';
  if (cleaned.includes('asphalt') || cleaned.includes('coast') || cleaned.includes('riviera')) return 'coast';
  return 'coast';
}

export function getNextRotatedMapId(currentId: MapId): MapId {
  const idx = MAP_ORDER.indexOf(currentId);
  if (idx === -1) return 'coast';
  return MAP_ORDER[(idx + 1) % MAP_ORDER.length];
}

export type BodyKitId =
  | 'v12_goblin'
  | 'apex_g82'
  | 'solstice_ie'
  | 'valkyr_aero'
  | 'razor_f82'
  | 'ferrari'
  | 'silver_arrow'
  | 'lemans_proto'
  | 'scion_gt'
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
  { id: 'rim0', name: 'Stock 6-Spoke', accentHex: '#cbd5e1', cost: 0 },
  { id: 'rim1', name: 'Neon 5-Blade', accentHex: '#00f0ff', cost: 4500 },
  { id: 'rim2', name: '24K Gold Mesh', accentHex: '#fbbf24', cost: 7500 },
  { id: 'rim3', name: 'Titanium Turbine', accentHex: '#f8fafc', cost: 9500 },
];

export const SPOILER_OPTIONS: SpoilerSpec[] = [
  { id: 'spoiler0', name: 'Stock Deck', tag: 'STOCK', cost: 0 },
  { id: 'spoiler1', name: 'Carbon Lip Wing', tag: 'CARBON LIP', cost: 5000 },
  { id: 'spoiler2', name: 'GT Pro Dual Wing', tag: 'GT PRO', cost: 9000 },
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
    cost: 3500,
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
    cost: 3000,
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
    cost: 5500,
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
    cost: 6000,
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
    cost: 5000,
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
    cost: 4500,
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
    cost: 4000,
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
    cost: 6500,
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
    cost: 7000,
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
    cost: 6500,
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
    cost: 7500,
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
    cost: 9000,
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
    cost: 10000,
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
  rank: number;
  isLeader?: boolean;
  eliminated?: boolean;
  speedKmh: number;
  position: [number, number, number];
  screenX?: number;
  screenY?: number;
  onScreen?: boolean;
  distMeters?: number;
  mapX?: number;
  mapY?: number;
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

export type WeatherMode = 'clear' | 'dust' | 'mist' | 'drizzle';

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
    description: 'Crisp natural lighting with clear horizon visibility',
    accentHex: '#38bdf8',
  },
  {
    id: 'dust',
    label: 'Golden Dust',
    shortLabel: 'Dust',
    description: 'Warm amber sunlight with subtle floating dust motes',
    accentHex: '#fbbf24',
  },
  {
    id: 'mist',
    label: 'Light Mist',
    shortLabel: 'Mist',
    description: 'Soft diffused light with low-lying drifting track mist',
    accentHex: '#cbd5e1',
  },
  {
    id: 'drizzle',
    label: 'Twilight Drizzle',
    shortLabel: 'Drizzle',
    description: 'Moody cool atmosphere with fine diagonal mist streaks',
    accentHex: '#60a5fa',
  },
];

export function normalizeWeatherMode(id?: string | null): WeatherMode {
  if (id === 'clear' || id === 'dust' || id === 'mist' || id === 'drizzle') {
    return id;
  }
  return 'dust';
}

export function getNextWeatherMode(current: WeatherMode): WeatherMode {
  const idx = WEATHER_SPECS.findIndex((w) => w.id === current);
  return WEATHER_SPECS[(idx + 1) % WEATHER_SPECS.length].id;
}

/**
 * Automatically selects a natural, dynamic track atmosphere for each circuit
 * so environments evolve seamlessly without manual UI toggles.
 */
export function pickAutoWeatherForMap(
  mapId: MapId,
  seed = 0,
  season?: SeasonMode
): WeatherMode {
  // Keep non-winter seasons crystal clear so snow/rain precipitation particles never fall in Summer!
  const effectiveSeason =
    season ||
    (mapId === 'canyon'
      ? 'winter'
      : mapId === 'drift'
        ? 'autumn'
        : 'summer');
  if (effectiveSeason !== 'winter') {
    return 'clear';
  }
  const winterPools: Record<MapId, WeatherMode[]> = {
    coast: ['clear', 'mist'],
    city: ['clear'],
    canyon: ['clear', 'mist'],
    drift: ['clear'],
    desert: ['clear'],
    forest: ['clear', 'mist'],
  };
  const pool = winterPools[mapId] || winterPools.coast;
  const idx = Math.abs(Math.floor(seed)) % pool.length;
  return pool[idx];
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
  currentLapTime: number;
  totalRaceTime: number;
  bestLapTime: number | null;
  boostCharge: number;
  boostActive: number;
  shockwaveActive?: boolean;
  slipstreamActive?: boolean;
  autoGas?: boolean;
  weather?: WeatherMode;
  season?: SeasonMode;
  timeOfDay?: TimeOfDayMode;
  actionBanner?: string | null;
  actionBannerColor?: string;
  isDrifting: boolean;
  driftCharge?: number;
  driftBoostTier?: number;
  modeId?: RaceModeId;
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
  positionRank: number; // 1st, 2nd, 3rd, 4th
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

export interface CarPhysicsMultipliers {
  topSpeedMultiplier: number;
  accelMultiplier: number;
  handlingMultiplier: number;
  driftAngleMultiplier?: number;
  nitroPowerMultiplier?: number;
  nitroDurationMultiplier?: number;
  isMaxUpgraded?: boolean;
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
  // Base calibrated constants in KartPhysicsController.js:
  // manualMaxSpeed = 0.184 * topSpeedMultiplier (display scale: * 1168.478 => ~215.0 km/h at 1.0x)
  // manualAccel = 0.132 * accelMultiplier
  // baseDriftAngle = 0.36 rad (20.63 deg), maxDriftAngle = 0.465 rad (26.64 deg) * driftAngleMultiplier
  // nitroMaxSpeed = 0.232 * topSpeedMultiplier * nitroPowerMultiplier
  // nitroBoostAccel = 0.225 * nitroPowerMultiplier
  // nitroDurationSec = 1.65 * nitroDurationMultiplier, shockwaveDurationSec = 2.35 * nitroDurationMultiplier
  const manualMaxSpeed = Number((0.184 * physics.topSpeedMultiplier).toFixed(5));
  const topSpeedKmh = Number((manualMaxSpeed * 1168.478).toFixed(1));
  const manualAccel = Number((0.132 * physics.accelMultiplier).toFixed(5));
  const gripMultiplier = Number(physics.handlingMultiplier.toFixed(4));
  const baseDriftAngleRad = Number((0.36 * physics.driftAngleMultiplier).toFixed(4));
  const baseDriftAngleDeg = Number(((baseDriftAngleRad * 180) / Math.PI).toFixed(2));
  const maxDriftAngleRad = Number((0.465 * physics.driftAngleMultiplier).toFixed(4));
  const maxDriftAngleDeg = Number(((maxDriftAngleRad * 180) / Math.PI).toFixed(2));
  const nitroMaxSpeed = Number(
    (0.232 * physics.topSpeedMultiplier * physics.nitroPowerMultiplier).toFixed(5)
  );
  const nitroTopSpeedKmh = Number((nitroMaxSpeed * 1168.478).toFixed(1));
  const nitroBoostAccel = Number((0.225 * physics.nitroPowerMultiplier).toFixed(5));
  const nitroDurationSec = Number((1.65 * physics.nitroDurationMultiplier).toFixed(3));
  const shockwaveDurationSec = Number((2.35 * physics.nitroDurationMultiplier).toFixed(3));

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
  };

  const realPhysics = computeRealPhysicsValues(physics);

  return {
    levels: { engine: eng, turbo: trb, tires: tir, nitro: nit },
    isMaxUpgraded,
    stats: { speed, acceleration, handling, drift },
    pr,
    carClass,
    physics,
    realPhysics,
  };
}

export interface TrackRecord {
  bestLap: number | null;
  bestTotalTime: number | null;
  bestStars: number; // 0..3
  racesCompleted: number;
  wins: number;
}

export interface PlayerCareerState {
  xp: number;
  totalRaces: number;
  totalWins: number;
  totalUpgrades: number;
  mapsRaced: MapId[];
  bestSingleRaceTime: number | null;
  claimedMissionIds: string[];
  trackRecords: Record<MapId, TrackRecord>;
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
    title: 'Glacier Conqueror',
    description: 'Complete a race at Chamonix Glacier pass.',
    category: 'Career',
    actionTarget: 'events',
    rewardCoins: 12000,
    rewardXp: 120,
    target: 1,
    getProgress: (c) => (c.mapsRaced.includes('canyon') ? 1 : 0),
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
    description: 'Race across all 6 global circuits.',
    category: 'Career',
    actionTarget: 'events',
    rewardCoins: 45000,
    rewardXp: 350,
    target: 6,
    getProgress: (c) => c.mapsRaced.length,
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

export interface RaceFinishResult {
  totalTime: number;
  bestLap: number;
  lapTimes: number[];
  coinsEarned: number;
  xpEarned?: number;
  starsEarned?: number;
  finishRank: number; // 1, 2, 3, or 4
  mapId?: MapId;
  modeId?: RaceModeId;
  driftScore?: number;
  eliminated?: boolean;
}

export type ControlMode = 'touch' | 'tilt';
export type FrameRateLimit = 60 | 120;
export type GraphicsQualityTier = 'low' | 'medium' | 'high';

export interface AppSettings {
  controlMode: ControlMode;
  autoAccelerate: boolean;
  steeringSensitivity: number; // 50..150 (default 100)
  frameRateLimit: FrameRateLimit; // 60 | 120
  graphicsQuality: GraphicsQualityTier; // 'low' | 'medium' | 'high'
  speedLinesAndShake: boolean;
  engineRaceSfxVolume: number; // 0..100
  uiGarageSfxVolume: number; // 0..100
  muteAll: boolean;
  hapticVibration: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  controlMode: 'touch',
  autoAccelerate: true,
  steeringSensitivity: 100,
  frameRateLimit: 60,
  graphicsQuality: 'high',
  speedLinesAndShake: true,
  engineRaceSfxVolume: 85,
  uiGarageSfxVolume: 80,
  muteAll: false,
  hapticVibration: true,
};

export interface TheRaceEngineBridge {
  setScreen: (screen: GameState) => void;
  getScreen: () => GameState;
  setPaused?: (paused: boolean) => void;
  startRace: (modeId?: RaceModeId) => void;
  setRaceMode?: (modeId: RaceModeId) => void;
  getRaceMode?: () => RaceModeId;
  setMap?: (mapId: MapId) => void;
  getMap?: () => MapId;
  setWeather?: (mode: WeatherMode) => WeatherMode;
  getWeather?: () => WeatherMode;
  cycleWeather?: () => WeatherMode;
  setSeason?: (season: SeasonMode) => SeasonMode;
  getSeason?: () => SeasonMode;
  setTimeOfDay?: (timeOfDay: TimeOfDayMode) => TimeOfDayMode;
  getTimeOfDay?: () => TimeOfDayMode;
  isFirstFrameReady?: () => boolean;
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
  setGarageDrawerOpen?: (isOpen: boolean) => void;
  setGarageFocusPart?: (part: 'default' | 'spoiler' | 'rims') => void;
  rotateShowroom?: (deltaRad: number) => void;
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
  playUiClick: (variant?: 'click' | 'equip') => void;
  playCarRevPreview?: (kitId: BodyKitId) => void;
  triggerUpgradePurchaseFeedback?: (
    part: UpgradePartKey,
    kitId: BodyKitId,
    isMaxUpgraded?: boolean
  ) => void;
  triggerCarUnlockCeremony?: (kitId: BodyKitId) => void;
  playVictoryVoice?: () => void;
  playGameOverVoice?: () => void;
  playEvilLaugh?: () => void;
  playUnlockOrStuntVoice?: () => void;
  setFrameRateLimit?: (fps: FrameRateLimit) => void;
  setGraphicsQuality?: (quality: GraphicsQualityTier) => void;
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
  onRaceFinish: (
    cb: (res: {
      totalTime: number;
      bestLap: number;
      lapTimes: number[];
      finishRank: number;
      driftScore?: number;
      eliminated?: boolean;
      modeId?: RaceModeId;
      raceNitroCount?: number;
      raceShockwaveCount?: number;
      raceDriftMeters?: number;
      raceLongestDriftSec?: number;
      raceTopSpeedKmh?: number;
      raceHeavyWallImpacts?: number;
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
  { id: 'helmet', name: 'Apex Visor', accentHex: '#22D3EE', bgHex: '#0C2A3A' },
  { id: 'turbo', name: 'Twin Turbo', accentHex: '#38BDF8', bgHex: '#0E243D' },
  { id: 'crown', name: 'Street King', accentHex: '#FACC15', bgHex: '#332609' },
  { id: 'flame', name: 'Nitro Blaze', accentHex: '#FB7185', bgHex: '#3B111E' },
  { id: 'bolt', name: 'Shockwave', accentHex: '#A78BFA', bgHex: '#24143D' },
  { id: 'shield', name: 'GT Crest', accentHex: '#34D399', bgHex: '#0B2E24' },
];

export type DriverTitleId =
  | 'street_rookie'
  | 'nitro_runner'
  | 'speed_demon'
  | 'corner_carver'
  | 'drift_king'
  | 'challenger'
  | 'apex_predator'
  | 'collector';

export interface DriverTitleSpec {
  id: DriverTitleId;
  label: string;
  accentHex: string;
  unlockHint?: string;
}

export const DRIVER_TITLES: DriverTitleSpec[] = [
  { id: 'street_rookie', label: 'STREET ROOKIE', accentHex: '#94A3B8' },
  { id: 'nitro_runner', label: 'NITRO RUNNER', accentHex: '#22D3EE', unlockHint: '200 KMH Club' },
  { id: 'speed_demon', label: 'SPEED DEMON', accentHex: '#38BDF8', unlockHint: 'Speed Demon' },
  { id: 'corner_carver', label: 'CORNER CARVER', accentHex: '#F97316', unlockHint: 'Corner Carver' },
  { id: 'drift_king', label: 'DRIFT KING', accentHex: '#FACC15', unlockHint: 'Drift King' },
  { id: 'challenger', label: 'CHALLENGER', accentHex: '#34D399', unlockHint: 'First Blood' },
  { id: 'apex_predator', label: 'APEX PREDATOR', accentHex: '#F43F5E', unlockHint: 'Unstoppable' },
  { id: 'collector', label: 'COLLECTOR', accentHex: '#C084FC', unlockHint: 'Showroom Trio' },
];

export type PlateStyleId = 'classic_white' | 'carbon_fiber' | 'neon_cyan' | 'gold_vip';

export interface PlateStyleSpec {
  id: PlateStyleId;
  name: string;
  accentHex: string;
  unlockHint?: string;
}

export const PLATE_STYLES: PlateStyleSpec[] = [
  { id: 'classic_white', name: 'Classic White', accentHex: '#E2E8F0' },
  { id: 'carbon_fiber', name: 'Carbon Fiber', accentHex: '#94A3B8', unlockHint: 'Long Slide' },
  { id: 'neon_cyan', name: 'Neon Cyan', accentHex: '#22D3EE', unlockHint: 'Clean Driver' },
  { id: 'gold_vip', name: '24K Gold VIP', accentHex: '#FACC15', unlockHint: 'Hypercar Mogul' },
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
  unlockHint?: string;
}

export const UNDERBODY_NEONS: UnderbodyNeonSpec[] = [
  { id: 'none', name: 'None', hex: '#475569' },
  { id: 'electric_cyan', name: 'Electric Cyan', hex: '#22D3EE' },
  { id: 'crimson_pulse', name: 'Crimson Pulse', hex: '#F43F5E', unlockHint: 'Street Champ' },
  { id: 'purple_plasma', name: 'Purple Plasma', hex: '#A855F7', unlockHint: 'Shockwave Master' },
  { id: 'emerald_venom', name: 'Emerald Venom', hex: '#10B981', unlockHint: 'Claim 12 Achievements' },
  { id: 'solar_gold', name: 'Solar Gold', hex: '#FACC15', unlockHint: 'Maxed Beast' },
];

export type AchievementCategoryId = 'speed_nitro' | 'drift_mastery' | 'race_wins' | 'garage';

export const ACHIEVEMENT_CATEGORIES: { id: AchievementCategoryId; label: string }[] = [
  { id: 'speed_nitro', label: 'Speed & Nitro' },
  { id: 'drift_mastery', label: 'Drift Mastery' },
  { id: 'race_wins', label: 'Race Wins' },
  { id: 'garage', label: 'Garage' },
];

export type AchievementCosmeticReward =
  | { type: 'title'; id: DriverTitleId; label: string }
  | { type: 'plate'; id: PlateStyleId; label: string }
  | { type: 'underbody'; id: UnderbodyNeonId; label: string };

export interface AchievementSpec {
  id: string;
  category: AchievementCategoryId;
  title: string;
  goalText: string; // concise 1-line text (<= 5-6 words)
  target: number;
  unit?: string;
  rewardCoins: number;
  rewardCosmetic?: AchievementCosmeticReward;
}

export const ACHIEVEMENTS_LIST: AchievementSpec[] = [
  // 1. Speed & Nitro
  {
    id: 'ach_first_boost',
    category: 'speed_nitro',
    title: 'First Boost',
    goalText: 'Trigger 1 nitro boost',
    target: 1,
    rewardCoins: 1000,
  },
  {
    id: 'ach_200_club',
    category: 'speed_nitro',
    title: '200 KMH Club',
    goalText: 'Hit 200 KMH top speed',
    target: 200,
    unit: 'KMH',
    rewardCoins: 2500,
    rewardCosmetic: { type: 'title', id: 'nitro_runner', label: 'NITRO RUNNER' },
  },
  {
    id: 'ach_speed_demon',
    category: 'speed_nitro',
    title: 'Speed Demon',
    goalText: 'Hit 250 KMH top speed',
    target: 250,
    unit: 'KMH',
    rewardCoins: 5000,
    rewardCosmetic: { type: 'title', id: 'speed_demon', label: 'SPEED DEMON' },
  },
  {
    id: 'ach_shockwave_master',
    category: 'speed_nitro',
    title: 'Shockwave Master',
    goalText: 'Fire 25 purple shockwaves',
    target: 25,
    rewardCoins: 8000,
    rewardCosmetic: { type: 'underbody', id: 'purple_plasma', label: 'Purple Plasma' },
  },

  // 2. Drift Mastery
  {
    id: 'ach_sideways_rookie',
    category: 'drift_mastery',
    title: 'Sideways Rookie',
    goalText: 'Drift 500m total distance',
    target: 500,
    unit: 'm',
    rewardCoins: 1500,
  },
  {
    id: 'ach_corner_carver',
    category: 'drift_mastery',
    title: 'Corner Carver',
    goalText: 'Drift 2,500m total distance',
    target: 2500,
    unit: 'm',
    rewardCoins: 4000,
    rewardCosmetic: { type: 'title', id: 'corner_carver', label: 'CORNER CARVER' },
  },
  {
    id: 'ach_long_slide',
    category: 'drift_mastery',
    title: 'Long Slide',
    goalText: 'Hold a 2.5s single drift',
    target: 2.5,
    unit: 's',
    rewardCoins: 5000,
    rewardCosmetic: { type: 'plate', id: 'carbon_fiber', label: 'Carbon Fiber' },
  },
  {
    id: 'ach_drift_king',
    category: 'drift_mastery',
    title: 'Drift King',
    goalText: 'Drift 10,000m total distance',
    target: 10000,
    unit: 'm',
    rewardCoins: 12000,
    rewardCosmetic: { type: 'title', id: 'drift_king', label: 'DRIFT KING' },
  },

  // 3. Race Wins
  {
    id: 'ach_first_blood',
    category: 'race_wins',
    title: 'First Blood',
    goalText: 'Win 1 race event',
    target: 1,
    rewardCoins: 2000,
    rewardCosmetic: { type: 'title', id: 'challenger', label: 'CHALLENGER' },
  },
  {
    id: 'ach_street_champ',
    category: 'race_wins',
    title: 'Street Champ',
    goalText: 'Win 10 race events',
    target: 10,
    rewardCoins: 6000,
    rewardCosmetic: { type: 'underbody', id: 'crimson_pulse', label: 'Crimson Pulse' },
  },
  {
    id: 'ach_unstoppable',
    category: 'race_wins',
    title: 'Unstoppable',
    goalText: 'Win 25 race events',
    target: 25,
    rewardCoins: 15000,
    rewardCosmetic: { type: 'title', id: 'apex_predator', label: 'APEX PREDATOR' },
  },
  {
    id: 'ach_clean_driver',
    category: 'race_wins',
    title: 'Clean Driver',
    goalText: 'Win with 0 heavy impacts',
    target: 1,
    rewardCoins: 4000,
    rewardCosmetic: { type: 'plate', id: 'neon_cyan', label: 'Neon Cyan' },
  },

  // 4. Garage
  {
    id: 'ach_first_tune',
    category: 'garage',
    title: 'First Tune',
    goalText: 'Install 1 garage upgrade',
    target: 1,
    rewardCoins: 1000,
  },
  {
    id: 'ach_showroom_trio',
    category: 'garage',
    title: 'Showroom Trio',
    goalText: 'Own 3 garage cars',
    target: 3,
    rewardCoins: 5000,
    rewardCosmetic: { type: 'title', id: 'collector', label: 'COLLECTOR' },
  },
  {
    id: 'ach_maxed_beast',
    category: 'garage',
    title: 'Maxed Beast',
    goalText: 'Fully max out 1 car',
    target: 1,
    rewardCoins: 8000,
    rewardCosmetic: { type: 'underbody', id: 'solar_gold', label: 'Solar Gold' },
  },
  {
    id: 'ach_hypercar_mogul',
    category: 'garage',
    title: 'Hypercar Mogul',
    goalText: 'Own all 9 garage cars',
    target: 9,
    rewardCoins: 25000,
    rewardCosmetic: { type: 'plate', id: 'gold_vip', label: '24K Gold VIP' },
  },
];

export interface DriverProfileStats {
  totalNitroUsed: number;
  totalShockwaves: number;
  topSpeedKmh: number;
  totalDriftMeters: number;
  longestDriftSec: number;
  cleanWins: number;
}

export interface DriverProfileState {
  driverName: string; // max 10 chars, default 'RACER'
  plateText: string; // max 8 uppercase chars
  plateTextCustom: boolean;
  avatarId: AvatarId;
  equippedTitleId: DriverTitleId;
  equippedPlateStyleId: PlateStyleId;
  equippedUnderbodyId: UnderbodyNeonId;
  unlockedTitleIds: DriverTitleId[];
  unlockedPlateStyleIds: PlateStyleId[];
  unlockedUnderbodyIds: UnderbodyNeonId[];
  claimedAchievementIds: string[];
  stats: DriverProfileStats;
}

export const DEFAULT_DRIVER_PROFILE: DriverProfileState = {
  driverName: 'RACER',
  plateText: 'RACER',
  plateTextCustom: false,
  avatarId: 'helmet',
  equippedTitleId: 'street_rookie',
  equippedPlateStyleId: 'classic_white',
  equippedUnderbodyId: 'electric_cyan',
  unlockedTitleIds: ['street_rookie'],
  unlockedPlateStyleIds: ['classic_white'],
  unlockedUnderbodyIds: ['none', 'electric_cyan'],
  claimedAchievementIds: [],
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

export function getAchievementProgressValue(
  ach: AchievementSpec,
  profile: DriverProfileState,
  career: PlayerCareerState,
  ownedCarsCount: number,
  maxedCarsCount: number
): number {
  switch (ach.id) {
    case 'ach_first_boost':
      return profile.stats.totalNitroUsed;
    case 'ach_200_club':
    case 'ach_speed_demon':
      return profile.stats.topSpeedKmh;
    case 'ach_shockwave_master':
      return profile.stats.totalShockwaves;
    case 'ach_sideways_rookie':
    case 'ach_corner_carver':
    case 'ach_drift_king':
      return Math.floor(profile.stats.totalDriftMeters);
    case 'ach_long_slide':
      return Number(profile.stats.longestDriftSec.toFixed(1));
    case 'ach_first_blood':
    case 'ach_street_champ':
    case 'ach_unstoppable':
      return career.totalWins;
    case 'ach_clean_driver':
      return profile.stats.cleanWins;
    case 'ach_first_tune':
      return career.totalUpgrades;
    case 'ach_showroom_trio':
    case 'ach_hypercar_mogul':
      return ownedCarsCount;
    case 'ach_maxed_beast':
      return maxedCarsCount;
    default:
      return 0;
  }
}

export function getNextUnlockableProgress(
  profile: DriverProfileState,
  career: PlayerCareerState,
  ownedCarsCount: number,
  maxedCarsCount: number
): { progressPct: number; claimableCount: number; completedCount: number } {
  let claimableCount = 0;
  let bestUnclaimedRatio = 0;
  const claimedSet = new Set(profile.claimedAchievementIds);

  for (const ach of ACHIEVEMENTS_LIST) {
    const val = getAchievementProgressValue(ach, profile, career, ownedCarsCount, maxedCarsCount);
    const ratio = Math.min(1, Math.max(0, val / Math.max(0.001, ach.target)));
    if (!claimedSet.has(ach.id)) {
      if (val >= ach.target) {
        claimableCount += 1;
      }
      if (ratio > bestUnclaimedRatio) {
        bestUnclaimedRatio = ratio;
      }
    }
  }

  const allClaimed = claimedSet.size >= ACHIEVEMENTS_LIST.length;
  const progressPct = allClaimed
    ? 100
    : claimableCount > 0
      ? 100
      : Math.round(bestUnclaimedRatio * 100);

  return {
    progressPct,
    claimableCount,
    completedCount: claimedSet.size,
  };
}

