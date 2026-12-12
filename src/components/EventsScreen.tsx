import React, { useState } from 'react';
import {
  MapId,
  RaceModeId,
  RaceModeConfig,
  HighwayTrafficMode,
  HighwayRunFormat,
  HighwayEnvSelection,
  RIVAL_PROFILES,
  TrackRecord,
  formatRaceTime,
  SeasonMode,
  TimeOfDayMode,
  getRaceModeConfig,
  getCompositeRecordKey,
  pickNextStraightHighwayTrack,
} from '../types/game';
import {
  ChevronLeft,
  X,
  Infinity as InfinityIcon,
  Clock,
  Mail,
  Trophy,
  Shuffle,
  Check,
} from 'lucide-react';
import modeHighwayRushImg from '../assets/images/mode_highway_rush_1797065192974.jpg';
import modeRivalShowdownImg from '../assets/images/mode_rival_showdown_1797065192530.jpg';
import modeChaosGauntletImg from '../assets/images/mode_chaos_gauntlet_1797065195564.jpg';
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
    timeOfDay: 'day',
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
    timeOfDay: 'night',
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
    timeOfDay: 'day',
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
    timeOfDay: 'night',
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
    timeOfDay: 'day',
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
    timeOfDay: 'night',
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
    timeOfDay: 'day',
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
    timeOfDay: 'day',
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
    timeOfDay: 'night',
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
    timeOfDay: 'day',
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
    timeOfDay: 'day',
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
    timeOfDay: 'day',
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
    timeOfDay: 'day',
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
}

type ModeCardId = 'highway_rush' | 'rival_showdown' | 'chaos_gauntlet';

const SKY_PREVIEW_IMAGES: Record<TimeOfDayMode, string> = {
  day: previewSkyDayImg,
  sunset: previewSkySunsetImg,
  night: previewSkyNightImg,
  dawn: previewSkyFogImg,
};

const SKY_CIRCLES: {
  tod: TimeOfDayMode;
  label: string;
  imageUrl: string;
}[] = [
  { tod: 'day', label: 'Bright Sky', imageUrl: previewSkyDayImg },
  { tod: 'sunset', label: 'Sunset', imageUrl: previewSkySunsetImg },
  { tod: 'night', label: 'Night', imageUrl: previewSkyNightImg },
  { tod: 'dawn', label: 'Fog', imageUrl: previewSkyFogImg },
];

const THREE_MODE_CARDS: {
  id: ModeCardId;
  title: string;
  bottomStrip: string;
  imageUrl: string;
}[] = [
  {
    id: 'highway_rush',
    title: 'Highway Rush',
    bottomStrip: 'Solo Traffic',
    imageUrl: modeHighwayRushImg,
  },
  {
    id: 'rival_showdown',
    title: 'Rival Showdown',
    bottomStrip: '5 Rivals · 1v1',
    imageUrl: modeRivalShowdownImg,
  },
  {
    id: 'chaos_gauntlet',
    title: 'Chaos Gauntlet',
    bottomStrip: 'Obstacle Sprint',
    imageUrl: modeChaosGauntletImg,
  },
];

function getCrispTrackPreview(track: SlowRoadsTrackVariant): string {
  if (track.id === 'hw-city' || track.mapId === 'city') {
    return track.timeOfDay === 'night' ? trackCityImg : previewSkyNightImg;
  }
  if (track.id === 'hw-snow' || track.season === 'winter') {
    return trackSnowImg;
  }
  if (track.id === 'hw-canyon' || track.season === 'autumn') {
    return track.timeOfDay === 'sunset' ? trackCanyonSunsetImg : trackCanyonDayImg;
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
  onSelectTrack,
  onSelectMode,
  onBack,
  onStartRace,
  onOpenInbox,
}) => {
  // 'select_mode' = 3 Mode Cards using uploaded traffic.jpg, rival.jpg, gauntlet.jpg
  // 'highway_setup' = 4 Photorealistic Circular Skies + Endless/Time + One-Way/Two-Way Road Signs
  // 'rival_tracks' = Clean Photorealistic Track Grid for Rival Showdown
  const [screenStep, setScreenStep] = useState<'select_mode' | 'highway_setup' | 'rival_tracks'>(
    'select_mode'
  );

  const [activeCardId, setActiveCardId] = useState<ModeCardId>('highway_rush');
  const [selectedSkyTod, setSelectedSkyTod] = useState<TimeOfDayMode>('day');
  const [runFormat, setRunFormat] = useState<HighwayRunFormat>('endless');
  const [highwayEnvSelection, setHighwayEnvSelection] = useState<HighwayEnvSelection>('random');
  const [rivalSubMode, setRivalSubMode] = useState<RaceModeId>(
    selectedMode === 'elimination' || selectedMode === 'drift' ? selectedMode : 'circuit'
  );

  const activeTrack =
    EIGHTEEN_TRACKS.find((t) => t.id === selectedTrackId) || EIGHTEEN_TRACKS[0];

  const handlePickModeCard = (cardId: ModeCardId) => {
    setActiveCardId(cardId);
    if (cardId === 'rival_showdown') {
      setScreenStep('rival_tracks');
      return;
    }
    setScreenStep('highway_setup');
  };

  const handleLaunchFromRoadSign = (trafficMode: HighwayTrafficMode) => {
    const isChaos = activeCardId === 'chaos_gauntlet';
    const modeId: RaceModeId = isChaos ? 'chaos_gauntlet' : 'highway_rush';
    const isEndless = runFormat === 'endless';
    const subMode = isChaos
      ? `sprint_${trafficMode}_${selectedSkyTod}`
      : `${trafficMode}_${runFormat}`;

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
      obstaclesEnabled: isChaos,
      isEndless,
      subMode,
      timeOfDayOverride: selectedSkyTod,
      highwayEnvSelection,
    });

    const updatedTrack: SlowRoadsTrackVariant = {
      ...matchedHighwayTrack,
      timeOfDay: selectedSkyTod,
    };

    onStartRace(updatedTrack.id, updatedTrack.mapId, modeId, config);
  };

  const handleLaunchRivalTrack = (track: SlowRoadsTrackVariant) => {
    const config = getRaceModeConfig(rivalSubMode, {
      hasRivals: true,
      trafficMode: 'none',
      obstaclesEnabled: true,
      isEndless: false,
      subMode: rivalSubMode,
    });
    onStartRace(track.id, track.mapId, rivalSubMode, config);
  };

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-auto flex flex-col justify-between overflow-hidden select-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 20%, rgba(24, 34, 52, 0.84) 0%, rgba(8, 12, 20, 0.94) 70%, rgba(2, 6, 14, 0.98) 100%)',
      }}
    >
      {/* Top Right Close Button */}
      <button
        type="button"
        onClick={onBack}
        aria-label="Close to Lobby"
        className="fixed top-4 right-5 z-40 w-10 h-10 rounded-full bg-black/75 hover:bg-black border border-white/30 text-white flex items-center justify-center shadow-xl active:scale-95 transition cursor-pointer"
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
        className="fixed left-0 top-1/2 -translate-y-1/2 z-40 w-9 h-20 rounded-r-xl bg-slate-800/85 hover:bg-slate-700/90 border-y border-r border-white/20 text-white flex items-center justify-center shadow-xl active:scale-95 transition cursor-pointer"
      >
        <ChevronLeft size={22} strokeWidth={2.4} />
      </button>

      {/* ===================================================================== */}
      {/* SCREEN 1: COMPACT SELECT MODE (Zero Scrolling, Crisp 4:3 Artwork)     */}
      {/* ===================================================================== */}
      {screenStep === 'select_mode' && (
        <div className="flex-1 flex flex-col items-center justify-center px-12 sm:px-14 py-2 overflow-hidden">
          <h1 className="font-['Orbitron'] font-black text-base sm:text-2xl tracking-[0.14em] uppercase text-[#F5B800] mb-3 sm:mb-5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            SELECT MODE
          </h1>

          <div className="grid grid-cols-3 gap-3 sm:gap-5 w-full max-w-[520px] sm:max-w-[650px]">
            {THREE_MODE_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => handlePickModeCard(card.id)}
                className="group flex flex-col items-center focus:outline-none cursor-pointer"
              >
                {/* Compact Crisp 4:3 Mode Card — fits comfortably without scrolling */}
                <div className="relative w-full aspect-[4/3] max-h-[126px] sm:max-h-[168px] rounded-xl overflow-hidden border-2 border-white/85 group-hover:border-[#F5B800] group-hover:scale-[1.03] transition-all duration-150 shadow-[0_12px_28px_rgba(0,0,0,0.75)] bg-slate-950">
                  <img
                    src={card.imageUrl}
                    alt={card.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    draggable={false}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />

                  {/* Compact Bottom Strip Inside Card */}
                  <div className="absolute inset-x-1.5 bottom-1.5 py-0.5 px-1.5 rounded bg-slate-950/85 border border-white/20 backdrop-blur-sm text-center font-semibold text-[10px] sm:text-xs text-sky-100 tracking-wide truncate">
                    {card.bottomStrip}
                  </div>
                </div>

                {/* Crisp Title Below Card */}
                <span className="mt-1.5 sm:mt-2 text-slate-200 group-hover:text-white font-['Orbitron'] font-bold text-[11px] sm:text-sm tracking-wide transition-colors text-center leading-tight">
                  {card.title}
                </span>
              </button>
            ))}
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
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-1.5 pb-1.5 border-b border-white/10">
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-['Orbitron'] font-black text-xs sm:text-sm tracking-[0.12em] uppercase text-[#F5B800]">
                  {activeCardId === 'chaos_gauntlet' ? 'CHAOS GAUNTLET' : 'HIGHWAY RUSH'}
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
                          ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.5)]'
                          : 'bg-slate-900/75 border-white/15 text-slate-300 hover:border-white/45 hover:text-white'
                      }`}
                    >
                      {env.id === 'random' && <Shuffle size={10} />}
                      <span>{env.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Weather / Time-of-Day Selector: 4 Sharp Circular Previews */}
            <div className="flex items-center justify-center gap-4 sm:gap-7 py-0.5">
              {SKY_CIRCLES.map((sky) => {
                const isSelected = selectedSkyTod === sky.tod;
                return (
                  <button
                    key={sky.tod}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedSkyTod(sky.tod)}
                    className="group flex flex-col items-center focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`relative rounded-full p-[2.5px] transition-all duration-150 ${
                        isSelected
                          ? 'bg-[#22c55e] ring-[2.5px] ring-[#4ade80] ring-offset-2 ring-offset-slate-950 shadow-[0_0_20px_rgba(34,197,94,0.85)] scale-[1.05]'
                          : 'bg-white/40 ring-1 ring-white/30 group-hover:bg-white/75 opacity-85 group-hover:opacity-100'
                      }`}
                    >
                      <div className="w-[52px] h-[52px] sm:w-[70px] sm:h-[70px] rounded-full overflow-hidden bg-slate-900">
                        <img
                          src={sky.imageUrl}
                          alt={sky.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-center"
                          draggable={false}
                        />
                      </div>
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 -right-0.5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[#22c55e] border-2 border-slate-950 text-slate-950 flex items-center justify-center shadow-md"
                        >
                          <Check size={10} strokeWidth={3.2} />
                        </span>
                      )}
                    </div>
                    <span
                      className={`mt-1 text-[10px] sm:text-xs font-semibold tracking-wide transition-colors ${
                        isSelected ? 'text-[#4ade80]' : 'text-slate-300 group-hover:text-white'
                      }`}
                    >
                      {sky.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Bottom Action Bar: Run Format Toggle + ONE WAY / TWO WAY Launch Road Signs */}
            <div className="w-full flex flex-row items-center justify-center gap-4 sm:gap-9 pt-1.5 border-t border-white/10">
              {/* Segmented Run Format Capsule */}
              <div className="flex flex-col items-center gap-1">
                <span className="text-[8px] sm:text-[9px] font-['Orbitron'] font-bold tracking-[0.16em] text-slate-400 uppercase">
                  RUN FORMAT
                </span>
                <div className="flex items-center p-0.5 sm:p-1 rounded-lg bg-slate-950/85 border border-white/15 gap-1">
                  <button
                    type="button"
                    onClick={() => setRunFormat('endless')}
                    className={`flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md border font-['Orbitron'] font-bold text-[10px] sm:text-xs tracking-wider uppercase transition cursor-pointer ${
                      runFormat === 'endless'
                        ? 'bg-emerald-500/20 border-[#22c55e] text-white shadow-[0_0_10px_rgba(34,197,94,0.45)]'
                        : 'bg-transparent border-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    <InfinityIcon
                      size={13}
                      className={runFormat === 'endless' ? 'text-[#4ade80]' : 'text-slate-400'}
                    />
                    <span>ENDLESS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRunFormat('time_attack')}
                    className={`flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md border font-['Orbitron'] font-bold text-[10px] sm:text-xs tracking-wider uppercase transition cursor-pointer ${
                      runFormat === 'time_attack'
                        ? 'bg-emerald-500/20 border-[#22c55e] text-white shadow-[0_0_10px_rgba(34,197,94,0.45)]'
                        : 'bg-transparent border-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    <Clock
                      size={12}
                      className={runFormat === 'time_attack' ? 'text-[#4ade80]' : 'text-slate-400'}
                    />
                    <span>TIME</span>
                  </button>
                </div>
              </div>

              {/* Compact Authentic ONE WAY & TWO WAY Road Sign Launchers */}
              <div className="flex items-center justify-center gap-3.5 sm:gap-6">
                {/* ONE WAY Road Sign */}
                <button
                  type="button"
                  onClick={() => handleLaunchFromRoadSign('one_way')}
                  className="group relative w-[68px] sm:w-[82px] h-[78px] sm:h-[94px] rounded-lg bg-[#1d6fa5] p-1 border-2 border-white shadow-[0_8px_20px_rgba(0,0,0,0.7)] hover:scale-105 hover:border-[#4ade80] active:scale-95 transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-full h-full rounded bg-white flex flex-col items-center justify-between py-1 px-1">
                    <svg viewBox="0 0 40 60" className="w-6 h-9 sm:w-7 sm:h-10">
                      <polygon points="20,4 34,24 25,24 25,56 15,56 15,24 6,24" fill="#1d6fa5" />
                    </svg>
                    <span className="font-['Orbitron'] font-black text-[9px] sm:text-[10px] tracking-tight text-[#1d6fa5] uppercase leading-none">
                      ONE WAY
                    </span>
                  </div>
                </button>

                {/* TWO WAY Road Sign */}
                <button
                  type="button"
                  onClick={() => handleLaunchFromRoadSign('two_way')}
                  className="group relative w-[68px] sm:w-[82px] h-[78px] sm:h-[94px] rounded-lg bg-white p-1 border-2 border-slate-900 ring-2 ring-white shadow-[0_8px_20px_rgba(0,0,0,0.7)] hover:scale-105 hover:ring-[#4ade80] active:scale-95 transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-full h-full rounded border border-slate-900 flex flex-col items-center justify-between py-1 px-1">
                    <svg viewBox="0 0 60 60" className="w-8 h-9 sm:w-10 sm:h-10">
                      <polygon points="16,5 26,21 20,21 20,55 12,55 12,21 6,21" fill="#0f172a" />
                      <line x1="30" y1="6" x2="30" y2="54" stroke="#0f172a" strokeWidth="2.2" strokeDasharray="5 4" />
                      <polygon points="44,55 34,39 40,39 40,5 48,5 48,39 54,39" fill="#0f172a" />
                    </svg>
                    <span className="font-['Orbitron'] font-black text-[9px] sm:text-[10px] tracking-tight text-slate-950 uppercase leading-none">
                      TWO WAY
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCREEN 3: COMPACT RIVAL SHOWDOWN (Crisp Track Previews)               */}
      {/* ===================================================================== */}
      {screenStep === 'rival_tracks' && (
        <div className="flex-1 flex flex-col items-center justify-center px-12 py-2 overflow-hidden">
          <div className="w-full max-w-5xl flex items-center justify-between gap-2 mb-2.5 flex-wrap">
            <h2 className="font-['Orbitron'] font-black text-base sm:text-xl tracking-[0.1em] uppercase text-[#F5B800]">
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
                        ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-md'
                        : 'bg-slate-900/80 text-slate-300 border-white/20 hover:text-white'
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
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-amber-400/50 text-amber-300 font-['Orbitron'] font-bold text-[10px] sm:text-xs uppercase tracking-wider transition cursor-pointer"
                >
                  <Mail size={12} />
                  <span>1v1 Duels ({RIVAL_PROFILES.length})</span>
                </button>
              )}
            </div>
          </div>

          <div className="w-full max-w-5xl grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-2.5 overflow-y-auto max-h-[76vh] pr-1">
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
                  className={`group relative rounded-lg overflow-hidden border-2 transition-all cursor-pointer flex flex-col bg-slate-900 ${
                    isSelected
                      ? 'border-[#22c55e] shadow-[0_0_14px_rgba(34,197,94,0.5)]'
                      : 'border-white/70 hover:border-[#F5B800]'
                  }`}
                >
                  <div className="relative w-full h-16 sm:h-20 overflow-hidden bg-slate-950">
                    <img
                      src={previewImg}
                      alt={track.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                      draggable={false}
                    />
                    {rec?.bestTotalTime && (
                      <div className="absolute top-1 right-1 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/75 border border-white/20 text-[9px] font-mono font-bold text-amber-300">
                        <Trophy size={9} />
                        <span>{formatRaceTime(rec.bestTotalTime)}</span>
                      </div>
                    )}
                  </div>

                  <div className="w-full px-2 py-1 bg-slate-950/90 border-t border-white/15 flex items-center justify-between">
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
