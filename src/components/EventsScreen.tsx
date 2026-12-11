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
    regionLabel: 'RED CANYON HWY',
    season: 'autumn',
    timeOfDay: 'sunset',
    mapId: 'desert',
    accentHex: '#ea580c',
    secondaryHex: '#f59e0b',
    badgeLabel: '4-LANE HWY',
    terrainSummary: 'Straight 4-lane terracotta canyon highway with consecutive overhead steel truss bridges',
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
  day: '/assets/modes/sky_day.jpg',
  sunset: '/assets/modes/sky_sunset.jpg',
  night: '/assets/modes/sky_night.jpg',
  dawn: '/assets/modes/sky_fog.jpg',
};

const SKY_CIRCLES: {
  tod: TimeOfDayMode;
  label: string;
  imageUrl: string;
}[] = [
  { tod: 'day', label: 'Bright Sky', imageUrl: '/assets/modes/sky_day.jpg' },
  { tod: 'sunset', label: 'Sunset', imageUrl: '/assets/modes/sky_sunset.jpg' },
  { tod: 'night', label: 'Night', imageUrl: '/assets/modes/sky_night.jpg' },
  { tod: 'dawn', label: 'Fog', imageUrl: '/assets/modes/sky_fog.jpg' },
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
    imageUrl: '/assets/modes/traffic.jpg',
  },
  {
    id: 'rival_showdown',
    title: 'Rival Showdown',
    bottomStrip: '5 Rivals · 1v1',
    imageUrl: '/assets/modes/rival.jpg',
  },
  {
    id: 'chaos_gauntlet',
    title: 'Chaos Gauntlet',
    bottomStrip: 'Obstacle Sprint',
    imageUrl: '/assets/modes/gauntlet.jpg',
  },
];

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
      {/* SCREEN 1: SELECT MODE (Strictly 3 Mode Cards using uploaded photos)  */}
      {/* ===================================================================== */}
      {screenStep === 'select_mode' && (
        <div className="flex-1 flex flex-col items-center justify-center px-10 py-4 overflow-y-auto">
          <h1 className="font-['Orbitron'] font-black text-xl sm:text-3xl tracking-[0.12em] uppercase text-[#F5B800] mb-5 sm:mb-8 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            SELECT MODE
          </h1>

          <div className="flex items-center justify-center gap-5 sm:gap-8 flex-wrap">
            {THREE_MODE_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => handlePickModeCard(card.id)}
                className="group flex flex-col items-center shrink-0 focus:outline-none cursor-pointer"
              >
                {/* Tall Portrait Card with User's Uploaded Image */}
                <div className="relative w-[150px] sm:w-[192px] h-[220px] sm:h-[282px] rounded-xl overflow-hidden border-2 border-white/90 group-hover:border-[#F5B800] group-hover:scale-[1.03] transition-all duration-150 shadow-[0_16px_38px_rgba(0,0,0,0.8)] bg-slate-950">
                  <img
                    src={card.imageUrl}
                    alt={card.title}
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    draggable={false}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />

                  {/* Bottom Strip Inside Portrait Card */}
                  <div className="absolute inset-x-2 bottom-2 py-1 px-2 rounded-md bg-slate-900/85 border border-white/25 backdrop-blur-sm text-center font-semibold text-xs text-sky-100 tracking-wide">
                    {card.bottomStrip}
                  </div>
                </div>

                {/* Clean Title Below Card */}
                <span className="mt-3 text-slate-300 group-hover:text-white font-semibold text-base sm:text-lg tracking-wide transition-colors">
                  {card.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCREEN 2: CLEAN, SPACIOUS HIGHWAY MATCH SETUP (Zero Crowding!)        */}
      {/* ===================================================================== */}
      {screenStep === 'highway_setup' && (
        <div className="flex-1 flex flex-col items-center justify-center px-12 sm:px-14 py-2 overflow-y-auto">
          <div className="w-full max-w-3xl flex flex-col items-center gap-3 sm:gap-4">
            {/* Compact Header + Single-Row Highway Biome Strip */}
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 pb-2 border-b border-white/10">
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
                      className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md border font-['Orbitron'] font-bold text-[9px] sm:text-[10px] tracking-wider uppercase transition cursor-pointer ${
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

            {/* Weather / Time-of-Day Selector: 4 Circular Previews with Bold Moving Green Active Ring */}
            <div className="flex items-center justify-center gap-4 sm:gap-8 flex-wrap py-1">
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
                    {/* Non-clipped outer emerald ring wrapper so active green highlight moves unmistakably */}
                    <div
                      className={`relative rounded-full p-[3px] transition-all duration-150 ${
                        isSelected
                          ? 'bg-[#22c55e] ring-[3px] ring-[#4ade80] ring-offset-2 ring-offset-slate-950 shadow-[0_0_24px_rgba(34,197,94,0.9)] scale-[1.06]'
                          : 'bg-white/40 ring-1 ring-white/30 group-hover:bg-white/75 opacity-80 group-hover:opacity-100'
                      }`}
                    >
                      <div className="w-[70px] h-[70px] sm:w-[92px] sm:h-[92px] rounded-full overflow-hidden bg-slate-900">
                        <img
                          src={sky.imageUrl}
                          alt={sky.label}
                          className="w-full h-full object-cover object-center"
                          draggable={false}
                        />
                      </div>
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 -right-0.5 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#22c55e] border-2 border-slate-950 text-slate-950 flex items-center justify-center shadow-md"
                        >
                          <Check size={12} strokeWidth={3.2} />
                        </span>
                      )}
                    </div>
                    <span
                      className={`mt-1.5 text-[11px] sm:text-xs font-semibold tracking-wide transition-colors ${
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
            <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-10 pt-2 border-t border-white/10">
              {/* Segmented Run Format Capsule */}
              <div className="flex flex-col items-center gap-1.5">
                <span className="text-[9px] font-['Orbitron'] font-bold tracking-[0.16em] text-slate-400 uppercase">
                  RUN FORMAT
                </span>
                <div className="flex items-center p-1 rounded-xl bg-slate-950/85 border border-white/15 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRunFormat('endless')}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border font-['Orbitron'] font-bold text-[11px] sm:text-xs tracking-wider uppercase transition cursor-pointer ${
                      runFormat === 'endless'
                        ? 'bg-emerald-500/20 border-[#22c55e] text-white shadow-[0_0_12px_rgba(34,197,94,0.45)]'
                        : 'bg-transparent border-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    <InfinityIcon
                      size={14}
                      className={runFormat === 'endless' ? 'text-[#4ade80]' : 'text-slate-400'}
                    />
                    <span>ENDLESS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRunFormat('time_attack')}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border font-['Orbitron'] font-bold text-[11px] sm:text-xs tracking-wider uppercase transition cursor-pointer ${
                      runFormat === 'time_attack'
                        ? 'bg-emerald-500/20 border-[#22c55e] text-white shadow-[0_0_12px_rgba(34,197,94,0.45)]'
                        : 'bg-transparent border-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    <Clock
                      size={13}
                      className={runFormat === 'time_attack' ? 'text-[#4ade80]' : 'text-slate-400'}
                    />
                    <span>TIME</span>
                  </button>
                </div>
              </div>

              {/* Authentic ONE WAY & TWO WAY Road Sign Launchers */}
              <div className="flex items-center justify-center gap-5 sm:gap-7">
                {/* ONE WAY Road Sign */}
                <button
                  type="button"
                  onClick={() => handleLaunchFromRoadSign('one_way')}
                  className="group relative w-[84px] sm:w-[96px] h-[100px] sm:h-[114px] rounded-lg bg-[#1d6fa5] p-1 border-2 border-white shadow-[0_10px_24px_rgba(0,0,0,0.7)] hover:scale-105 hover:border-[#4ade80] active:scale-95 transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-full h-full rounded bg-white flex flex-col items-center justify-between py-1.5 px-1">
                    <svg viewBox="0 0 40 60" className="w-7 h-11 sm:w-8 sm:h-12">
                      <polygon points="20,4 34,24 25,24 25,56 15,56 15,24 6,24" fill="#1d6fa5" />
                    </svg>
                    <span className="font-['Orbitron'] font-black text-[10px] sm:text-[11px] tracking-tight text-[#1d6fa5] uppercase leading-none">
                      ONE WAY
                    </span>
                  </div>
                </button>

                {/* TWO WAY Road Sign */}
                <button
                  type="button"
                  onClick={() => handleLaunchFromRoadSign('two_way')}
                  className="group relative w-[84px] sm:w-[96px] h-[100px] sm:h-[114px] rounded-lg bg-white p-1 border-2 border-slate-900 ring-2 ring-white shadow-[0_10px_24px_rgba(0,0,0,0.7)] hover:scale-105 hover:ring-[#4ade80] active:scale-95 transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-full h-full rounded border border-slate-900 flex flex-col items-center justify-between py-1.5 px-1">
                    <svg viewBox="0 0 60 60" className="w-10 h-11 sm:w-11 sm:h-12">
                      <polygon points="16,5 26,21 20,21 20,55 12,55 12,21 6,21" fill="#0f172a" />
                      <line x1="30" y1="6" x2="30" y2="54" stroke="#0f172a" strokeWidth="2.2" strokeDasharray="5 4" />
                      <polygon points="44,55 34,39 40,39 40,5 48,5 48,39 54,39" fill="#0f172a" />
                    </svg>
                    <span className="font-['Orbitron'] font-black text-[10px] sm:text-[11px] tracking-tight text-slate-950 uppercase leading-none">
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
      {/* SCREEN 3: RIVAL SHOWDOWN (Photorealistic Track Previews)             */}
      {/* ===================================================================== */}
      {screenStep === 'rival_tracks' && (
        <div className="flex-1 flex flex-col items-center justify-center px-10 py-4 overflow-y-auto">
          <div className="w-full max-w-5xl flex items-center justify-between gap-3 mb-4 flex-wrap">
            <h2 className="font-['Orbitron'] font-black text-lg sm:text-2xl tracking-[0.1em] uppercase text-[#F5B800]">
              RIVAL SHOWDOWN
            </h2>

            <div className="flex items-center gap-2 flex-wrap">
              {(['circuit', 'elimination', 'drift'] as RaceModeId[]).map((mId) => {
                const active = rivalSubMode === mId;
                return (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => setRivalSubMode(mId)}
                    className={`px-3.5 py-1.5 rounded-lg border font-['Orbitron'] font-bold text-xs uppercase tracking-wider transition cursor-pointer ${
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
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-amber-400/50 text-amber-300 font-['Orbitron'] font-bold text-xs uppercase tracking-wider transition cursor-pointer"
                >
                  <Mail size={14} />
                  <span>1v1 Duels ({RIVAL_PROFILES.length})</span>
                </button>
              )}
            </div>
          </div>

          <div className="w-full max-w-5xl grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 overflow-y-auto max-h-[72vh] pr-1">
            {EIGHTEEN_TRACKS.map((track) => {
              const compositeKey = getCompositeRecordKey('rival_showdown', rivalSubMode, track.mapId);
              const rec = trackRecords?.[compositeKey] || trackRecords?.[track.mapId];
              const isSelected = track.id === activeTrack.id;
              const previewImg = SKY_PREVIEW_IMAGES[track.timeOfDay] || '/assets/modes/rival.jpg';

              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => handleLaunchRivalTrack(track)}
                  className={`group relative rounded-xl overflow-hidden border-2 transition-all cursor-pointer flex flex-col bg-slate-900 ${
                    isSelected
                      ? 'border-[#22c55e] shadow-[0_0_18px_rgba(34,197,94,0.5)]'
                      : 'border-white/70 hover:border-[#F5B800]'
                  }`}
                >
                  <div className="relative w-full h-24 sm:h-28 overflow-hidden bg-slate-950">
                    <img
                      src={previewImg}
                      alt={track.name}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                      draggable={false}
                    />
                    {rec?.bestTotalTime && (
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 px-2 py-0.5 rounded bg-black/75 border border-white/20 text-[10px] font-mono font-bold text-amber-300">
                        <Trophy size={10} />
                        <span>{formatRaceTime(rec.bestTotalTime)}</span>
                      </div>
                    )}
                  </div>

                  <div className="w-full px-2.5 py-2 bg-slate-950/90 border-t border-white/15 flex items-center justify-between">
                    <span className="font-['Orbitron'] font-bold text-[11px] sm:text-xs text-white truncate">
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
