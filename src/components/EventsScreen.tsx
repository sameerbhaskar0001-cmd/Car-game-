import React, { useState } from 'react';
import {
  MapId,
  RaceModeId,
  RaceModeConfig,
  HighwayTrafficMode,
  HighwayEnvSelection,
  HighwayMicroBountyDef,
  RIVAL_PROFILES,
  TrackRecord,
  formatRaceTime,
  SeasonMode,
  TimeOfDayMode,
  WeatherMode,
  getRaceModeConfig,
  getCompositeRecordKey,
  pickNextStraightHighwayTrack,
} from '../types/game';
import {
  SEVEN_TIMES_OF_DAY,
  FOUR_WEATHER_MODES,
  TIME_OF_DAY_LABELS,
  WEATHER_MODE_LABELS,
} from '../rendering/lightingLook';
import {
  ChevronLeft,
  X,
  Mail,
  Trophy,
  Shuffle,
} from 'lucide-react';
import modeHighwayRushImg from '../assets/images/mode_highway_rush_1797065192974.jpg';
import modeRivalShowdownImg from '../assets/images/mode_rival_showdown_1797065192530.jpg';
import previewSkyDayImg from '../assets/images/preview_sky_day_1797065192816.jpg';
import previewSkySunsetImg from '../assets/images/preview_sky_sunset_1797065194054.jpg';
import previewSkyNightImg from '../assets/images/preview_sky_night_1797065194734.jpg';
import previewSkyFogImg from '../assets/images/sky_morning_fog_1796873473222.jpg';
import trackSnowImg from '../assets/images/circuit_alpine_snow_1795180030553.jpg';
import trackCityImg from '../assets/images/circuit_neon_city_1795180030711.jpg';
import trackCoastImg from '../assets/images/circuit_sunset_coast_1795180167058.jpg';
import trackCanyonDayImg from '../assets/images/canyon_sky_day_1797050197035.jpg';
import trackCanyonSunsetImg from '../assets/images/canyon_sky_sunset_1797050197503.jpg';

export interface SlowRoadsTrackVariant {
  id: string;
  name: string;
  regionLabel: string;
  season: SeasonMode;
  timeOfDay: TimeOfDayMode;
  mapId: MapId;
  accentHex: string;
  secondaryHex: string;
  badgeLabel: string;
  terrainSummary: string;
}

export type TrackTestEntry = SlowRoadsTrackVariant;

export const EIGHTEEN_TRACKS: SlowRoadsTrackVariant[] = [
  // 1. SPRING HILLS (3 times of day)
  {
    id: 'sr-spring-day',
    name: 'SPRING HILLS · DAY',
    regionLabel: 'ROLLING MEADOWS',
    season: 'spring',
    timeOfDay: 'noon',
    mapId: 'coast',
    accentHex: '#10b981',
    secondaryHex: '#38bdf8',
    badgeLabel: 'CLEAR SUN',
    terrainSummary: 'Emerald valley highway with sweeping elevation bends & viaduct bridges',
  },
  {
    id: 'sr-spring-sunset',
    name: 'SPRING HILLS · SUNSET',
    regionLabel: 'ROLLING MEADOWS',
    season: 'spring',
    timeOfDay: 'sunset',
    mapId: 'coast',
    accentHex: '#f97316',
    secondaryHex: '#ec4899',
    badgeLabel: 'GOLDEN HOUR',
    terrainSummary: 'Warm amber dusk across coastal cliffs, suspension spans & pine ridges',
  },
  {
    id: 'sr-spring-night',
    name: 'SPRING HILLS · NIGHT',
    regionLabel: 'ROLLING MEADOWS',
    season: 'spring',
    timeOfDay: 'midnight',
    mapId: 'city',
    accentHex: '#38bdf8',
    secondaryHex: '#818cf8',
    badgeLabel: 'STARLIGHT',
    terrainSummary: 'Moonlit valley twists with high-beam reflections & glowing guardrails',
  },

  // 2. SUMMER COAST (3 times of day)
  {
    id: 'sr-summer-dawn',
    name: 'SUMMER COAST · DAWN',
    regionLabel: 'PACIFIC RIDGE',
    season: 'summer',
    timeOfDay: 'dawn',
    mapId: 'coast',
    accentHex: '#fb7185',
    secondaryHex: '#fbbf24',
    badgeLabel: 'FIRST LIGHT',
    terrainSummary: 'Rose-gold morning mist along high-speed coastal viaducts & tunnels',
  },
  {
    id: 'sr-summer-day',
    name: 'SUMMER COAST · DAY',
    regionLabel: 'PACIFIC RIDGE',
    season: 'summer',
    timeOfDay: 'noon',
    mapId: 'coast',
    accentHex: '#0ea5e9',
    secondaryHex: '#22c55e',
    badgeLabel: 'HIGH NOON',
    terrainSummary: 'Bright azure sky over wide-open canyon straights & ocean overlooks',
  },
  {
    id: 'sr-summer-night',
    name: 'SUMMER COAST · NIGHT',
    regionLabel: 'PACIFIC RIDGE',
    season: 'summer',
    timeOfDay: 'midnight',
    mapId: 'city',
    accentHex: '#06b6d4',
    secondaryHex: '#3b82f6',
    badgeLabel: 'MIDNIGHT',
    terrainSummary: 'Deep midnight ocean horizon with illuminated tunnel portals',
  },

  // 3. AUTUMN CANYON (3 times of day)
  {
    id: 'sr-autumn-day',
    name: 'AUTUMN CANYON · DAY',
    regionLabel: 'REDWOOD GORGE',
    season: 'autumn',
    timeOfDay: 'noon',
    mapId: 'desert',
    accentHex: '#f59e0b',
    secondaryHex: '#ef4444',
    badgeLabel: 'AMBER FOLIAGE',
    terrainSummary: 'Crimson-gold forest switchbacks & high canyon bridge crossings',
  },
  {
    id: 'sr-autumn-sunset',
    name: 'AUTUMN CANYON · SUNSET',
    regionLabel: 'REDWOOD GORGE',
    season: 'autumn',
    timeOfDay: 'sunset',
    mapId: 'desert',
    accentHex: '#ea580c',
    secondaryHex: '#dc2626',
    badgeLabel: 'CRIMSON DUSK',
    terrainSummary: 'Deep copper sunset glow across winding mountain ridges & viaducts',
  },
  {
    id: 'sr-autumn-night',
    name: 'AUTUMN CANYON · NIGHT',
    regionLabel: 'REDWOOD GORGE',
    season: 'autumn',
    timeOfDay: 'midnight',
    mapId: 'desert',
    accentHex: '#a855f7',
    secondaryHex: '#f97316',
    badgeLabel: 'CANYON NIGHT',
    terrainSummary: 'Crisp autumn night drive through rock tunnels & high-altitude hairpins',
  },

  // 4. WINTER ALPINE (2 times of day)
  {
    id: 'sr-winter-day',
    name: 'WINTER ALPINE · DAY',
    regionLabel: 'GLACIER PASS',
    season: 'winter',
    timeOfDay: 'noon',
    mapId: 'coast',
    accentHex: '#38bdf8',
    secondaryHex: '#e2e8f0',
    badgeLabel: 'FROST PEAK',
    terrainSummary: 'Snow-blanketed alpine peaks with clean grey asphalt & icy guardrails',
  },
  {
    id: 'sr-winter-sunset',
    name: 'WINTER ALPINE · SUNSET',
    regionLabel: 'GLACIER PASS',
    season: 'winter',
    timeOfDay: 'sunset',
    mapId: 'coast',
    accentHex: '#f43f5e',
    secondaryHex: '#38bdf8',
    badgeLabel: 'ALPENGLOW',
    terrainSummary: 'Pink alpenglow reflecting off snowy mountain passes & viaduct spans',
  },

  // 5. FULL 3D GLB DRIFT CIRCUIT
  {
    id: 'glb-drift-circuit',
    name: 'DRIFT CIRCUIT · 3D',
    regionLabel: 'FULL GLB ARENA',
    season: 'summer',
    timeOfDay: 'noon',
    mapId: 'drift',
    accentHex: '#f43f5e',
    secondaryHex: '#fbbf24',
    badgeLabel: '3D GLB TRACK',
    terrainSummary: 'Full 3D Drift Track GLB with real asphalt road & concrete barriers',
  },

  // 6. STAGE 2A: 6 DEDICATED STRAIGHT 4-LANE LOOPING HIGHWAYS (Playable in Highway Rush & Rival Showdown)
  {
    id: 'hw-city',
    name: 'CITY EXPRESS · 4-LANE',
    regionLabel: 'METRO HIGHWAY',
    season: 'summer',
    timeOfDay: 'midnight',
    mapId: 'city',
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    badgeLabel: '4-LANE HWY',
    terrainSummary: 'Straight 4-lane metropolitan highway with urban skyline blocks, streetlights & sign gantries',
  },
  {
    id: 'hw-canyon',
    name: 'CANYON BRIDGE · 4-LANE',
    regionLabel: 'RED CANYON VIADUCT',
    season: 'autumn',
    timeOfDay: 'noon',
    mapId: 'desert',
    accentHex: '#ea580c',
    secondaryHex: '#f59e0b',
    badgeLabel: '4-LANE HWY',
    terrainSummary: 'Elevated 4-lane steel-truss viaduct suspended high over a deep rocky canyon gorge',
  },
  {
    id: 'hw-pine',
    name: 'PINE VALLEY · 4-LANE',
    regionLabel: 'ALPINE EXPRESSWAY',
    season: 'spring',
    timeOfDay: 'dawn',
    mapId: 'forest',
    accentHex: '#10b981',
    secondaryHex: '#34d399',
    badgeLabel: '4-LANE HWY',
    terrainSummary: 'Straight 4-lane alpine valley highway with rolling emerald hills, pines & utility power lines',
  },
  {
    id: 'hw-snow',
    name: 'ARCTIC SNOW · 4-LANE',
    regionLabel: 'GLACIER HIGHWAY',
    season: 'winter',
    timeOfDay: 'noon',
    mapId: 'forest',
    accentHex: '#38bdf8',
    secondaryHex: '#e2e8f0',
    badgeLabel: '4-LANE HWY',
    terrainSummary: 'Straight 4-lane arctic highway with frosty specular asphalt, snow hills & power cables',
  },
  {
    id: 'hw-desert',
    name: 'MOJAVE WINDMILL · 4-LANE',
    regionLabel: 'DESERT EXPRESSWAY',
    season: 'summer',
    timeOfDay: 'noon',
    mapId: 'desert',
    accentHex: '#f59e0b',
    secondaryHex: '#fbbf24',
    badgeLabel: '4-LANE HWY',
    terrainSummary: 'Straight 4-lane Mojave desert highway flanked by dunes, boulders & spinning wind turbines',
  },
  {
    id: 'hw-coastal',
    name: 'BAY CAUSEWAY · 4-LANE',
    regionLabel: 'COASTAL CAUSEWAY',
    season: 'summer',
    timeOfDay: 'noon',
    mapId: 'coast',
    accentHex: '#0ea5e9',
    secondaryHex: '#22c55e',
    badgeLabel: '4-LANE HWY',
    terrainSummary: 'Straight 4-lane ocean bay causeway flanked by shimmering coastal water, sea-walls & palms',
  },
];

const HIGHWAY_ENV_PILLS: { id: HighwayEnvSelection; label: string }[] = [
  { id: 'random', label: 'RANDOM' },
  { id: 'hw-city', label: 'CITY' },
  { id: 'hw-canyon', label: 'CANYON' },
  { id: 'hw-pine', label: 'PINE' },
  { id: 'hw-snow', label: 'SNOW' },
  { id: 'hw-desert', label: 'DESERT' },
  { id: 'hw-coastal', label: 'COASTAL' },
];

interface EventsScreenProps {
  selectedMap: MapId;
  selectedTrackId?: string;
  selectedMode: RaceModeId;
  trackRecords: Record<string, TrackRecord>;
  onSelectTrack: (track: SlowRoadsTrackVariant) => void;
  onSelectMode: (modeId: RaceModeId, customConfig?: RaceModeConfig) => void;
  onBack: () => void;
  onStartRace: (
    trackId: string,
    mapId: MapId,
    modeId: RaceModeId,
    modeConfig?: RaceModeConfig
  ) => void;
  onOpenInbox?: () => void;
  activeHighwayBounty?: HighwayMicroBountyDef | null;
}

type ModeCardId = 'highway_rush' | 'rival_showdown';

const SKY_PREVIEW_IMAGES: Record<TimeOfDayMode, string> = {
  dawn: previewSkyFogImg,
  morning: previewSkyDayImg,
  noon: previewSkyDayImg,
  golden_hour: previewSkySunsetImg,
  sunset: previewSkySunsetImg,
  twilight: previewSkyNightImg,
  midnight: previewSkyNightImg,
};

const TWO_MODE_CARDS: {
  id: ModeCardId;
  title: string;
  bottomStrip: string;
  imageUrl: string;
}[] = [
  {
    id: 'highway_rush',
    title: 'Highway Rush',
    bottomStrip: 'Solo Traffic · 1-Way / 2-Way',
    imageUrl: modeHighwayRushImg,
  },
  {
    id: 'rival_showdown',
    title: 'Rival Showdown',
    bottomStrip: '5 Rivals · Clean Track',
    imageUrl: modeRivalShowdownImg,
  },
];

function getCrispTrackPreview(track: SlowRoadsTrackVariant): string {
  if (track.id === 'hw-city' || track.mapId === 'city') {
    return track.timeOfDay === 'midnight' || track.timeOfDay === 'twilight'
      ? trackCityImg
      : previewSkyNightImg;
  }
  if (track.id === 'hw-snow' || track.season === 'winter') {
    return trackSnowImg;
  }
  if (track.id === 'hw-canyon' || track.season === 'autumn') {
    return track.timeOfDay === 'sunset' || track.timeOfDay === 'golden_hour'
      ? trackCanyonSunsetImg
      : trackCanyonDayImg;
  }
  if (track.id === 'hw-coastal') {
    return trackCoastImg;
  }
  if (track.id === 'glb-drift-circuit') {
    return modeRivalShowdownImg;
  }
  return SKY_PREVIEW_IMAGES[track.timeOfDay] || modeRivalShowdownImg;
}

export const EventsScreen: React.FC<EventsScreenProps> = ({
  selectedTrackId,
  selectedMode,
  trackRecords,
  onBack,
  onStartRace,
  onOpenInbox,
  activeHighwayBounty,
}) => {
  const [screenStep, setScreenStep] = useState<'select_mode' | 'highway_setup' | 'rival_tracks'>(
    'select_mode'
  );

  const [selectedTimeOfDay, setSelectedTimeOfDay] = useState<TimeOfDayMode>('noon');
  const [selectedWeather, setSelectedWeather] = useState<WeatherMode>('clear');
  const [rivalTimeOverride, setRivalTimeOverride] = useState<TimeOfDayMode | null>(null);
  const [rivalWeather, setRivalWeather] = useState<WeatherMode>('clear');
  const [highwayEnvSelection, setHighwayEnvSelection] = useState<HighwayEnvSelection>('random');
  const [rivalSubMode, setRivalSubMode] = useState<RaceModeId>(
    selectedMode === 'elimination' || selectedMode === 'drift' ? selectedMode : 'circuit'
  );

  const activeTrack =
    EIGHTEEN_TRACKS.find((t) => t.id === selectedTrackId) || EIGHTEEN_TRACKS[0];

  const handlePickModeCard = (cardId: ModeCardId) => {
    if (cardId === 'rival_showdown') {
      setScreenStep('rival_tracks');
      return;
    }
    setScreenStep('highway_setup');
  };

  const handleLaunchFromRoadSign = (trafficMode: HighwayTrafficMode) => {
    const modeId: RaceModeId = 'highway_rush';
    const subMode = `${trafficMode}_endless`;

    // Resolve Straight 4-Lane Highway track (rotates automatically when RANDOM is selected)
    const targetHighwayTrackId =
      highwayEnvSelection === 'random'
        ? pickNextStraightHighwayTrack(selectedTrackId)
        : highwayEnvSelection;

    const matchedHighwayTrack =
      EIGHTEEN_TRACKS.find((t) => t.id === targetHighwayTrackId) ||
      EIGHTEEN_TRACKS.find((t) => t.id === 'hw-city') ||
      activeTrack;

    const config = getRaceModeConfig(modeId, {
      hasRivals: false,
      trafficMode,
      obstaclesEnabled: false,
      isEndless: true,
      subMode,
      timeOfDayOverride: selectedTimeOfDay,
      weatherOverride: selectedWeather,
      highwayEnvSelection,
    });

    const updatedTrack: SlowRoadsTrackVariant = {
      ...matchedHighwayTrack,
      timeOfDay: selectedTimeOfDay,
    };

    onStartRace(updatedTrack.id, updatedTrack.mapId, modeId, config);
  };

  const handleLaunchRivalTrack = (track: SlowRoadsTrackVariant) => {
    // Phase 0: Obstacles completely removed in Rival Showdown for pure wheel-to-wheel racing
    const effectiveTod = rivalTimeOverride ?? track.timeOfDay;
    const config = getRaceModeConfig(rivalSubMode, {
      hasRivals: true,
      trafficMode: 'none',
      obstaclesEnabled: false,
      isEndless: false,
      subMode: rivalSubMode,
      timeOfDayOverride: effectiveTod,
      weatherOverride: rivalWeather,
    });
    onStartRace(track.id, track.mapId, rivalSubMode, config);
  };

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-auto flex flex-col justify-between overflow-hidden select-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 18%, rgba(24, 24, 28, 0.90) 0%, rgba(9, 9, 12, 0.96) 65%, rgba(5, 5, 7, 0.99) 100%)',
      }}
    >
      {/* Top Right Close Button */}
      <button
        type="button"
        onClick={onBack}
        aria-label="Close to Lobby"
        className="fixed top-4 right-5 z-40 w-10 h-10 rounded-full bg-zinc-950/90 hover:bg-white hover:text-black border border-white/25 text-white flex items-center justify-center shadow-xl active:scale-95 transition cursor-pointer"
      >
        <X size={20} strokeWidth={2.5} />
      </button>

      {/* Left Center Edge Vertical Back Tab */}
      <button
        type="button"
        onClick={() => {
          if (screenStep !== 'select_mode') {
            setScreenStep('select_mode');
          } else {
            onBack();
          }
        }}
        aria-label="Back"
        className="fixed left-0 top-1/2 -translate-y-1/2 z-40 w-9 h-20 rounded-r-xl bg-zinc-900/92 hover:bg-white hover:text-black border-y border-r border-white/20 text-white flex items-center justify-center shadow-xl active:scale-95 transition cursor-pointer"
      >
        <ChevronLeft size={22} strokeWidth={2.4} />
      </button>

      {/* ===================================================================== */}
      {/* SCREEN 1: 2-MODE SELECTOR (Full-Color Artwork + B&W Modern Frame)     */}
      {/* ===================================================================== */}
      {screenStep === 'select_mode' && (
        <div className="flex-1 flex flex-col items-center justify-center px-12 sm:px-16 py-2 overflow-hidden">
          <div className="flex flex-col items-center mb-4 sm:mb-6">
            <h1 className="font-['Orbitron'] italic font-black text-lg sm:text-2xl tracking-[0.18em] uppercase text-white">
              SELECT MODE
            </h1>
            <div className="mt-1.5 h-[2px] w-16 bg-gradient-to-r from-transparent via-cyan-400 to-transparent" />
          </div>

          <div className="grid grid-cols-2 gap-4 sm:gap-6 w-full max-w-[480px] sm:max-w-[600px]">
            {TWO_MODE_CARDS.map((card) => {
              const isHighway = card.id === 'highway_rush';
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handlePickModeCard(card.id)}
                  className="group flex flex-col items-center focus:outline-none cursor-pointer"
                >
                  {/* Full-Color 4:3 Mode Card with Crisp B&W + Accent Hover Border */}
                  <div
                    className={`relative w-full aspect-[4/3] max-h-[168px] sm:max-h-[214px] rounded-xl overflow-hidden border-2 border-white/40 group-hover:scale-[1.03] transition-all duration-150 shadow-[0_14px_32px_rgba(0,0,0,0.82)] bg-black ${
                      isHighway
                        ? 'group-hover:border-cyan-400 group-hover:shadow-[0_14px_32px_rgba(6,182,212,0.28)]'
                        : 'group-hover:border-amber-400 group-hover:shadow-[0_14px_32px_rgba(245,158,11,0.28)]'
                    }`}
                  >
                    <img
                      src={card.imageUrl}
                      alt={card.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                      draggable={false}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent pointer-events-none" />

                    {/* Compact Bottom Strip Inside Card */}
                    <div className="absolute inset-x-2 bottom-2 py-1 px-2 rounded bg-black/82 border border-white/22 text-center font-semibold text-[10px] sm:text-xs text-white tracking-wide truncate">
                      {card.bottomStrip}
                    </div>
                  </div>

                  {/* Crisp Title Below Card */}
                  <span
                    className={`mt-2 sm:mt-2.5 text-white font-['Orbitron'] italic font-black text-xs sm:text-base tracking-[0.08em] uppercase transition-colors text-center leading-tight ${
                      isHighway ? 'group-hover:text-cyan-300' : 'group-hover:text-amber-300'
                    }`}
                  >
                    {card.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCREEN 2: COMPACT HIGHWAY MATCH SETUP (Zero Scrolling!)               */}
      {/* ===================================================================== */}
      {screenStep === 'highway_setup' && (
        <div className="flex-1 flex flex-col items-center justify-center px-12 sm:px-14 py-1.5 overflow-hidden">
          <div className="w-full max-w-3xl flex flex-col items-center gap-2 sm:gap-3">
            {/* Compact Header + Single-Row Highway Biome Strip */}
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-1.5 pb-1.5 border-b border-white/12">
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-['Orbitron'] italic font-black text-xs sm:text-sm tracking-[0.14em] uppercase text-white">
                  HIGHWAY RUSH
                </span>
              </div>

              <div className="flex items-center justify-center sm:justify-end gap-1 flex-wrap">
                {HIGHWAY_ENV_PILLS.map((env) => {
                  const active = highwayEnvSelection === env.id;
                  return (
                    <button
                      key={env.id}
                      type="button"
                      onClick={() => setHighwayEnvSelection(env.id)}
                      className={`flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-md border font-['Orbitron'] font-bold text-[9px] sm:text-[10px] tracking-wider uppercase transition cursor-pointer ${
                        active
                          ? 'bg-white text-black border-white shadow-[0_0_12px_rgba(255,255,255,0.28)]'
                          : 'bg-zinc-900/85 border-white/15 text-zinc-300 hover:border-white/50 hover:text-white'
                      }`}
                    >
                      {env.id === 'random' && <Shuffle size={10} />}
                      <span>{env.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Single Active Micro-Bounty Line */}
            {activeHighwayBounty && (
              <div className="w-full px-3 py-1.5 rounded-lg bg-zinc-950/90 border border-white/15 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-['Orbitron'] font-black text-[9px] tracking-[0.14em] uppercase text-cyan-300 shrink-0">
                    BOUNTY
                  </span>
                  <span className="text-zinc-600 text-[10px]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[11px] sm:text-xs font-semibold text-white truncate">
                    {activeHighwayBounty.label}
                  </span>
                </div>
                <span className="font-mono font-bold text-[10px] sm:text-[11px] text-emerald-300 tabular-nums shrink-0">
                  +{activeHighwayBounty.rewardCoins.toLocaleString()} COINS
                </span>
              </div>
            )}

            {/* Clean 2-Row Monochrome B&W Environment Selector */}
            <div className="w-full rounded-xl bg-zinc-950/90 border border-white/15 px-3 py-2 flex flex-col gap-2">
              {/* Row 1: TIME OF DAY (7 Presets) */}
              <div className="w-full flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                <span className="font-['Orbitron'] font-black text-[9px] sm:text-[10px] tracking-[0.14em] uppercase text-zinc-400 shrink-0 sm:w-[92px]">
                  TIME OF DAY
                </span>
                <div className="flex items-center gap-1 flex-wrap flex-1">
                  {SEVEN_TIMES_OF_DAY.map((tod) => {
                    const active = selectedTimeOfDay === tod;
                    return (
                      <button
                        key={tod}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedTimeOfDay(tod)}
                        className={`px-2 py-1 rounded-md border font-['Orbitron'] font-bold text-[9px] sm:text-[10px] tracking-wider uppercase transition cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-white text-black border-white shadow-[0_0_12px_rgba(255,255,255,0.3)]'
                            : 'bg-zinc-900/90 border-white/15 text-zinc-300 hover:border-white/55 hover:text-white'
                        }`}
                      >
                        {TIME_OF_DAY_LABELS[tod]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="w-full h-px bg-white/10" />

              {/* Row 2: WEATHER (4 Presets) */}
              <div className="w-full flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                <span className="font-['Orbitron'] font-black text-[9px] sm:text-[10px] tracking-[0.14em] uppercase text-zinc-400 shrink-0 sm:w-[92px]">
                  WEATHER
                </span>
                <div className="flex items-center gap-1.5 flex-wrap flex-1">
                  {FOUR_WEATHER_MODES.map((wMode) => {
                    const active = selectedWeather === wMode;
                    return (
                      <button
                        key={wMode}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedWeather(wMode)}
                        className={`px-2.5 py-1 rounded-md border font-['Orbitron'] font-bold text-[9px] sm:text-[10px] tracking-wider uppercase transition cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-white text-black border-white shadow-[0_0_12px_rgba(255,255,255,0.3)]'
                            : 'bg-zinc-900/90 border-white/15 text-zinc-300 hover:border-white/55 hover:text-white'
                        }`}
                      >
                        {WEATHER_MODE_LABELS[wMode]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Action Bar: Modern B&W + Accent 1-WAY RUSH & 2-WAY RUSH Launch Road Signs */}
            <div className="w-full flex flex-row items-center justify-center pt-2 border-t border-white/12">
              <div className="flex items-center justify-center gap-5 sm:gap-8">
                {/* 1-WAY RUSH Road Sign */}
                <button
                  type="button"
                  onClick={() => handleLaunchFromRoadSign('one_way')}
                  className="group relative w-[86px] sm:w-[102px] h-[86px] sm:h-[100px] rounded-xl bg-black p-1 border-2 border-white hover:border-cyan-400 shadow-[0_8px_24px_rgba(0,0,0,0.8)] hover:scale-105 active:scale-95 transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-full h-full rounded-lg bg-white flex flex-col items-center justify-between py-1.5 px-1">
                    <svg viewBox="0 0 40 60" className="w-6 h-9 sm:w-7 sm:h-10">
                      <polygon points="20,4 34,24 25,24 25,56 15,56 15,24 6,24" fill="#0891b2" />
                    </svg>
                    <span className="font-['Orbitron'] font-black text-[8.5px] sm:text-[9.5px] tracking-tight text-black uppercase leading-none whitespace-nowrap">
                      1-WAY RUSH
                    </span>
                  </div>
                </button>

                {/* 2-WAY RUSH Road Sign */}
                <button
                  type="button"
                  onClick={() => handleLaunchFromRoadSign('two_way')}
                  className="group relative w-[86px] sm:w-[102px] h-[86px] sm:h-[100px] rounded-xl bg-white p-1 border-2 border-black ring-2 ring-white hover:ring-amber-400 shadow-[0_8px_24px_rgba(0,0,0,0.8)] hover:scale-105 active:scale-95 transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-full h-full rounded-lg bg-zinc-950 border border-white/30 flex flex-col items-center justify-between py-1.5 px-1">
                    <svg viewBox="0 0 60 60" className="w-8 h-9 sm:w-10 sm:h-10">
                      <polygon points="16,5 26,21 20,21 20,55 12,55 12,21 6,21" fill="#38bdf8" />
                      <line x1="30" y1="6" x2="30" y2="54" stroke="#71717a" strokeWidth="2.2" strokeDasharray="5 4" />
                      <polygon points="44,55 34,39 40,39 40,5 48,5 48,39 54,39" fill="#fbbf24" />
                    </svg>
                    <span className="font-['Orbitron'] font-black text-[8.5px] sm:text-[9.5px] tracking-tight text-white uppercase leading-none whitespace-nowrap">
                      2-WAY RUSH
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCREEN 3: COMPACT RIVAL SHOWDOWN (Clean Tracks · Zero Obstacles)      */}
      {/* ===================================================================== */}
      {screenStep === 'rival_tracks' && (
        <div className="flex-1 flex flex-col items-center justify-center px-12 py-2 overflow-hidden">
          <div className="w-full max-w-5xl flex items-center justify-between gap-2 mb-2.5 flex-wrap">
            <h2 className="font-['Orbitron'] italic font-black text-base sm:text-xl tracking-[0.12em] uppercase text-white">
              RIVAL SHOWDOWN
            </h2>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(['circuit', 'elimination', 'drift'] as RaceModeId[]).map((mId) => {
                const active = rivalSubMode === mId;
                return (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => setRivalSubMode(mId)}
                    className={`px-2.5 py-1 rounded-md border font-['Orbitron'] font-bold text-[10px] sm:text-xs uppercase tracking-wider transition cursor-pointer ${
                      active
                        ? 'bg-white text-black border-white shadow-md'
                        : 'bg-zinc-900/85 text-zinc-300 border-white/18 hover:text-white hover:border-white/45'
                    }`}
                  >
                    {mId === 'circuit' ? 'Circuit' : mId === 'elimination' ? 'Knockout' : 'Drift'}
                  </button>
                );
              })}

              {onOpenInbox && (
                <button
                  type="button"
                  onClick={onOpenInbox}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-900/90 hover:bg-cyan-400 hover:text-black border border-cyan-400/50 text-cyan-200 font-['Orbitron'] font-bold text-[10px] sm:text-xs uppercase tracking-wider transition cursor-pointer"
                >
                  <Mail size={12} />
                  <span>1v1 Duels ({RIVAL_PROFILES.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Compact 2-Row Monochrome Environment Selector for Rival Showdown */}
          <div className="w-full max-w-5xl rounded-lg bg-zinc-950/90 border border-white/15 px-2.5 py-1.5 mb-2 flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-['Orbitron'] font-black text-[8.5px] sm:text-[9px] tracking-[0.14em] uppercase text-zinc-400 shrink-0 w-[78px]">
                TIME OF DAY
              </span>
              {SEVEN_TIMES_OF_DAY.map((tod) => {
                const active = rivalTimeOverride === tod;
                return (
                  <button
                    key={tod}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setRivalTimeOverride((prev) => (prev === tod ? null : tod))
                    }
                    className={`px-2 py-0.5 rounded border font-['Orbitron'] font-bold text-[8.5px] sm:text-[9px] tracking-wider uppercase transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-black border-white shadow-[0_0_10px_rgba(255,255,255,0.25)]'
                        : 'bg-zinc-900/90 border-white/15 text-zinc-300 hover:border-white/50 hover:text-white'
                    }`}
                  >
                    {TIME_OF_DAY_LABELS[tod]}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-['Orbitron'] font-black text-[8.5px] sm:text-[9px] tracking-[0.14em] uppercase text-zinc-400 shrink-0 w-[78px]">
                WEATHER
              </span>
              {FOUR_WEATHER_MODES.map((wMode) => {
                const active = rivalWeather === wMode;
                return (
                  <button
                    key={wMode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRivalWeather(wMode)}
                    className={`px-2 py-0.5 rounded border font-['Orbitron'] font-bold text-[8.5px] sm:text-[9px] tracking-wider uppercase transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-black border-white shadow-[0_0_10px_rgba(255,255,255,0.25)]'
                        : 'bg-zinc-900/90 border-white/15 text-zinc-300 hover:border-white/50 hover:text-white'
                    }`}
                  >
                    {WEATHER_MODE_LABELS[wMode]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="w-full max-w-5xl grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-2.5 overflow-y-auto max-h-[64vh] pr-1">
            {EIGHTEEN_TRACKS.map((track) => {
              const compositeKey = getCompositeRecordKey('rival_showdown', rivalSubMode, track.mapId);
              const rec = trackRecords?.[compositeKey] || trackRecords?.[track.mapId];
              const isSelected = track.id === activeTrack.id;
              const previewImg = getCrispTrackPreview(track);

              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => handleLaunchRivalTrack(track)}
                  className={`group relative rounded-lg overflow-hidden border-2 transition-all cursor-pointer flex flex-col bg-zinc-950 ${
                    isSelected
                      ? 'border-cyan-400 shadow-[0_0_16px_rgba(56,189,248,0.35)]'
                      : 'border-white/30 hover:border-white'
                  }`}
                >
                  <div className="relative w-full h-16 sm:h-20 overflow-hidden bg-black">
                    <img
                      src={previewImg}
                      alt={track.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                      draggable={false}
                    />
                    {rec?.bestTotalTime && (
                      <div className="absolute top-1 right-1 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/82 border border-amber-400/45 text-[9px] font-mono font-bold text-amber-300">
                        <Trophy size={9} />
                        <span>{formatRaceTime(rec.bestTotalTime)}</span>
                      </div>
                    )}
                  </div>

                  <div className="w-full px-2 py-1 bg-zinc-950/95 border-t border-white/15 flex items-center justify-between">
                    <span className="font-['Orbitron'] font-bold text-[9px] sm:text-[10px] text-white truncate">
                      {track.name}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
