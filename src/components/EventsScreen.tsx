import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Flag,
  Timer,
  Compass,
  Waves,
  Trees,
  Building2,
  Mountain,
  Snowflake,
  Sunset,
  Sun,
  CloudRain,
  Droplets,
  Sparkles,
  Clock,
  Flame,
  Shield,
  Zap,
  Car,
} from 'lucide-react';
import {
  MapId,
  RaceModeId,
  RaceModeConfig,
  TrackRecord,
  HighwayMicroBountyDef,
  SeasonMode,
  TimeOfDayMode,
} from '../types/game';
import { launchStradaMode, launchGlacierMode } from '../strada/mountStrada';
import {
  CM_RACE_ROSTER,
  getSavedEquippedCarKey,
  getSavedEquippedPaintHex,
} from '../strada/cmRoster.js';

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
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'PRO';
  terrainSummary: string;
  previewUrl: string;
  sectionIndex: number;
  startDistanceM: number;
  biomeIcon: 'lake' | 'forest' | 'town' | 'valley' | 'snow' | 'coast';
}

export type TrackTestEntry = SlowRoadsTrackVariant;

/**
 * 6 Chase Master alpine highway stages (24 km total continuous circuit).
 */
export const EIGHTEEN_TRACKS: SlowRoadsTrackVariant[] = [
  {
    id: 'cm-sera-lake',
    name: 'SERA LAKE',
    regionLabel: '0–4 KM',
    season: 'spring',
    timeOfDay: 'golden_hour',
    mapId: 'alpine_pass',
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    badgeLabel: 'LAKESIDE',
    difficulty: 'EASY',
    terrainSummary: 'Lake viaducts, rock tunnel & cliff village',
    previewUrl: '/plates/2.webp',
    sectionIndex: 0,
    startDistanceM: 0,
    biomeIcon: 'lake',
  },
  {
    id: 'cm-emerald-forest',
    name: 'EMERALD FOREST',
    regionLabel: '4–8 KM',
    season: 'spring',
    timeOfDay: 'noon',
    mapId: 'forest',
    accentHex: '#22c55e',
    secondaryHex: '#10b981',
    badgeLabel: 'FOREST',
    difficulty: 'EASY',
    terrainSummary: 'Conifer canopy, creeks & twin tunnels',
    previewUrl: '/plates/5.webp',
    sectionIndex: 1,
    startDistanceM: 4000,
    biomeIcon: 'forest',
  },
  {
    id: 'cm-luca-ridge',
    name: 'LUCA RIDGE',
    regionLabel: '8–12 KM',
    season: 'summer',
    timeOfDay: 'noon',
    mapId: 'coast',
    accentHex: '#f97316',
    secondaryHex: '#fbbf24',
    badgeLabel: 'RIDGE',
    difficulty: 'MEDIUM',
    terrainSummary: 'Three hillside towns & stone bridges',
    previewUrl: '/plates/3.webp',
    sectionIndex: 2,
    startDistanceM: 8000,
    biomeIcon: 'town',
  },
  {
    id: 'cm-rocca-valley',
    name: 'ROCCA VALLEY',
    regionLabel: '12–16 KM',
    season: 'autumn',
    timeOfDay: 'golden_hour',
    mapId: 'forest',
    accentHex: '#f59e0b',
    secondaryHex: '#ef4444',
    badgeLabel: 'VALLEY',
    difficulty: 'HARD',
    terrainSummary: 'Climbing switchbacks & wet cliff tunnels',
    previewUrl: '/plates/1.webp',
    sectionIndex: 3,
    startDistanceM: 12000,
    biomeIcon: 'valley',
  },
  {
    id: 'cm-glacier-pass',
    name: 'GLACIER PASS',
    regionLabel: '6.0 KM · 12M',
    season: 'winter',
    timeOfDay: 'noon',
    mapId: 'snow',
    accentHex: '#7dd3fc',
    secondaryHex: '#f8fafc',
    badgeLabel: 'ORIGINAL',
    difficulty: 'PRO',
    terrainSummary: 'New 12m snow pass: frozen lake, shed, tunnel, viaduct & pines',
    previewUrl: '/plates/8.webp',
    sectionIndex: 4,
    startDistanceM: 0,
    biomeIcon: 'snow',
  },
  {
    id: 'cm-golden-coast',
    name: 'GOLDEN COAST',
    regionLabel: '20–24 KM',
    season: 'summer',
    timeOfDay: 'sunset',
    mapId: 'coast',
    accentHex: '#fb7185',
    secondaryHex: '#f97316',
    badgeLabel: 'COAST',
    difficulty: 'HARD',
    terrainSummary: 'Sunset descent to Stella Point lighthouse',
    previewUrl: '/plates/7.webp',
    sectionIndex: 5,
    startDistanceM: 20000,
    biomeIcon: 'coast',
  },
];

const SKY_OPTIONS = [
  { label: 'Auto', Icon: Clock },
  { label: 'Day', Icon: Sun },
  { label: 'Sunset', Icon: Sunset },
];

const WEATHER_OPTIONS = [
  { label: 'Auto', Icon: Sparkles },
  { label: 'Wet', Icon: Droplets },
  { label: 'Rain', Icon: CloudRain },
  { label: 'Dry', Icon: Sun },
  { label: 'Snow', Icon: Snowflake },
];

const DIFFICULTY_META: Record<
  SlowRoadsTrackVariant['difficulty'],
  { color: string; bg: string; Icon: React.FC<{ className?: string }> }
> = {
  EASY: { color: '#4ade80', bg: 'rgba(34,197,94,0.16)', Icon: Shield },
  MEDIUM: { color: '#fbbf24', bg: 'rgba(245,158,11,0.18)', Icon: Zap },
  HARD: { color: '#fb923c', bg: 'rgba(249,115,22,0.2)', Icon: Flame },
  PRO: { color: '#f87171', bg: 'rgba(239,68,68,0.2)', Icon: Flame },
};

const BIOME_ICONS: Record<SlowRoadsTrackVariant['biomeIcon'], React.FC<{ className?: string }>> = {
  lake: Waves,
  forest: Trees,
  town: Building2,
  valley: Mountain,
  snow: Snowflake,
  coast: Sunset,
};

export interface EventsScreenProps {
  selectedMap?: MapId;
  selectedTrackId?: string;
  selectedMode?: RaceModeId;
  trackRecords?: Record<string, TrackRecord>;
  onSelectTrack?: (track: SlowRoadsTrackVariant) => void;
  onSelectMode?: (modeId: RaceModeId) => void;
  onBack: () => void;
  onOpenInbox?: () => void;
  activeHighwayBounty?: HighwayMicroBountyDef | null;
  onStartRace?: (
    trackId: string,
    mapId: MapId,
    modeId: RaceModeId,
    modeConfig?: RaceModeConfig
  ) => void;
}

export const EventsScreen: React.FC<EventsScreenProps> = ({
  selectedTrackId,
  onSelectTrack,
  onBack,
}) => {
  const initialIdx = Math.max(
    0,
    EIGHTEEN_TRACKS.findIndex((t) => t.id === selectedTrackId)
  );
  const [sectionIdx, setSectionIdx] = useState(initialIdx);
  const [mode, setMode] = useState<'race' | 'trial' | 'drive'>('race');
  const [carIdx, setCarIdx] = useState(() => {
    const equipped = getSavedEquippedCarKey();
    const found = CM_RACE_ROSTER.findIndex((c) => c.key === equipped);
    return found >= 0 ? found : 0;
  });
  const [sky, setSky] = useState(0);
  const [weather, setWeather] = useState(0);

  const selectedTrack = EIGHTEEN_TRACKS[sectionIdx] || EIGHTEEN_TRACKS[0];
  const selectedCar = CM_RACE_ROSTER[carIdx] || CM_RACE_ROSTER[0];
  const isSnowLaunch = weather === 4 || selectedTrack.biomeIcon === 'snow';

  const handleLaunch = () => {
    window.__theRaceEngine?.playUiClick?.('equip');
    if (selectedTrack.id === 'cm-glacier-pass') {
      launchGlacierMode({
        sky,
        car: selectedCar.baseId,
        carKey: selectedCar.key,
        paintHex: getSavedEquippedPaintHex(selectedCar.key),
      });
      return;
    }
    launchStradaMode({
      mode,
      distance: selectedTrack.startDistanceM,
      sky,
      weather: isSnowLaunch ? 4 : weather,
      snow: isSnowLaunch,
      car: selectedCar.baseId,
      carKey: selectedCar.key,
      paintHex: getSavedEquippedPaintHex(selectedCar.key),
    });
  };

  return (
    <section
      aria-label="Chase Master Events"
      className="fixed inset-0 z-30 pointer-events-auto flex flex-col justify-between text-white font-['Plus_Jakarta_Sans'] select-none overflow-hidden"
      style={{
        backgroundColor: '#07090f',
        backgroundImage:
          'radial-gradient(ellipse 68% 48% at 88% 0%, rgba(249,115,22,0.16), transparent 62%), repeating-linear-gradient(-45deg, rgba(255,255,255,0.018) 0 1px, transparent 1px 10px)',
        paddingTop: 'max(0.45rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      {/* Clean Single-Line Header */}
      <header className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            style={{ touchAction: 'manipulation' }}
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onBack();
            }}
            className="h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] border border-white/14 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] cursor-pointer shrink-0 active:scale-95"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Lobby</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1 h-4 bg-[#f97316] -skew-x-[18deg] rounded-[1px] shrink-0" aria-hidden="true" />
            <h1 className="font-['Orbitron'] italic font-black text-xs sm:text-sm uppercase tracking-[0.05em] whitespace-nowrap leading-none">
              EVENTS <span className="text-[#f97316]">· 24 KM</span>
            </h1>
            <span className="hidden md:inline text-[9px] font-semibold text-white/45 uppercase tracking-[0.12em] whitespace-nowrap">
              Alpine Circuit · 6 Stages
            </span>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-0.5 bg-[#0e121a] p-0.5 rounded-lg border border-white/12 shrink-0">
          {[
            { id: 'race' as const, label: 'Race', Icon: Flag },
            { id: 'trial' as const, label: 'Trial', Icon: Timer },
            { id: 'drive' as const, label: 'Drive', Icon: Compass },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              style={{ touchAction: 'manipulation' }}
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('click');
                setMode(id);
                if (id !== 'drive') setSectionIdx(0);
              }}
              className={`h-7 px-2.5 sm:px-3 rounded-md inline-flex items-center gap-1 text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-[0.05em] cursor-pointer whitespace-nowrap transition-all ${
                mode === id
                  ? 'bg-[#f97316] text-black shadow-[0_0_12px_rgba(249,115,22,0.4)]'
                  : 'text-white/65 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </header>

      {/* Main Content: 3x2 Stage Grid + Compact Setup Strip */}
      <div
        className="flex-1 min-h-0 flex flex-col justify-start gap-1.5 py-1.5 overflow-y-auto"
        style={{ touchAction: 'pan-y' }}
      >
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1 min-h-0">
          {EIGHTEEN_TRACKS.map((track, idx) => {
            const isSelected = idx === sectionIdx;
            const isSnowCard = track.biomeIcon === 'snow';
            const diff = DIFFICULTY_META[track.difficulty];
            const DiffIcon = diff.Icon;
            const BiomeIcon = BIOME_ICONS[track.biomeIcon];

            return (
              <button
                key={track.id}
                type="button"
                style={{ touchAction: 'manipulation' }}
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setSectionIdx(idx);
                  if (isSnowCard) setWeather(4);
                  onSelectTrack?.(track);
                }}
                className={`group relative overflow-hidden text-left p-2 sm:p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between min-h-[72px] bg-[#0e121a] ${
                  isSelected
                    ? isSnowCard
                      ? 'border-[#7dd3fc] shadow-[0_0_0_1px_rgba(125,211,252,0.55),0_8px_22px_rgba(56,189,248,0.28)]'
                      : 'border-[#f97316] shadow-[0_0_0_1px_rgba(249,115,22,0.45),0_8px_22px_rgba(249,115,22,0.22)]'
                    : isSnowCard
                      ? 'border-[#38bdf8]/45 hover:border-[#7dd3fc]'
                      : 'border-white/14 hover:border-white/35'
                }`}
              >
                <img
                  src={track.previewUrl}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-62 group-hover:opacity-75 transition-opacity"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#07090f]/92 via-[#07090f]/35 to-[#07090f]/25"
                />
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-0 right-0 h-[2px] bg-[#f97316]"
                  />
                )}

                {/* Top row: Biome icon + Difficulty badge + KM */}
                <div className="relative z-10 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 min-w-0">
                    <span
                      className="w-4 h-4 sm:w-5 sm:h-5 rounded-md flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${track.accentHex}2a`,
                        color: track.accentHex,
                      }}
                    >
                      <BiomeIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    </span>
                    <span
                      className="inline-flex items-center gap-0.5 text-[7px] sm:text-[7.5px] font-['Orbitron'] font-black uppercase tracking-[0.08em] px-1.5 py-[2px] rounded"
                      style={{ backgroundColor: diff.bg, color: diff.color }}
                    >
                      <DiffIcon className="w-2.5 h-2.5 shrink-0" />
                      {track.difficulty}
                    </span>
                  </div>
                  <span className="text-[8px] sm:text-[8.5px] font-mono font-semibold text-white/80 tabular-nums shrink-0">
                    {track.regionLabel}
                  </span>
                </div>

                {/* Bottom row: Stage Name + Terrain */}
                <div className="relative z-10 mt-auto pt-1">
                  <div className="flex items-center justify-between gap-1">
                    <div className="font-['Orbitron'] italic font-black text-[10px] sm:text-xs uppercase text-white leading-none truncate drop-shadow">
                      {track.name}
                    </div>
                    {isSelected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#f97316] shadow-[0_0_8px_#f97316] shrink-0" />
                    )}
                  </div>
                  <div className="text-[8px] sm:text-[8.5px] text-white/68 leading-tight truncate mt-0.5">
                    {track.terrainSummary}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Compact Setup Bar: Car · Time · Weather */}
        <div className="grid grid-cols-12 gap-1.5 shrink-0">
          <div className="col-span-5 flex items-center gap-1 bg-[#0e121a] border border-white/12 rounded-lg p-1 min-w-0">
            <button
              type="button"
              aria-label="Previous car"
              style={{ touchAction: 'manipulation' }}
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('click');
                setCarIdx((prev) => (prev - 1 + CM_RACE_ROSTER.length) % CM_RACE_ROSTER.length);
              }}
              className="w-6 h-6 rounded bg-white/[0.06] hover:bg-white/[0.15] text-white/80 hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0 active:scale-95"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-1">
              <Car className="w-3 h-3 text-[#f97316] shrink-0 hidden sm:block" aria-hidden="true" />
              <span className="font-['Orbitron'] font-bold text-[8.5px] sm:text-[9px] uppercase text-white truncate">
                {selectedCar.name}
              </span>
              <span className="text-[7px] font-mono text-white/50 shrink-0 tabular-nums">
                {carIdx + 1}/{CM_RACE_ROSTER.length}
              </span>
            </div>
            <button
              type="button"
              aria-label="Next car"
              style={{ touchAction: 'manipulation' }}
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('click');
                setCarIdx((prev) => (prev + 1) % CM_RACE_ROSTER.length);
              }}
              className="w-6 h-6 rounded bg-white/[0.06] hover:bg-white/[0.15] text-white/80 hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0 active:scale-95"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="col-span-3 flex items-center gap-1 bg-[#0e121a] border border-white/12 rounded-lg p-1 min-w-0">
            <div className="flex items-center gap-0.5 flex-1 min-w-0">
              {SKY_OPTIONS.map(({ label, Icon }, idx) => (
                <button
                  key={label}
                  type="button"
                  title={label}
                  style={{ touchAction: 'manipulation' }}
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick?.('click');
                    setSky(idx);
                  }}
                  className={`flex-1 py-1 px-1 rounded inline-flex items-center justify-center gap-0.5 text-[7.5px] sm:text-[8px] font-bold uppercase truncate cursor-pointer transition-colors ${
                    sky === idx
                      ? 'bg-white text-black'
                      : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-2.5 h-2.5 shrink-0 hidden sm:block" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-4 flex items-center gap-0.5 bg-[#0e121a] border border-white/12 rounded-lg p-1 min-w-0">
            <div className="flex items-center gap-0.5 flex-1 min-w-0">
              {WEATHER_OPTIONS.map(({ label, Icon }, idx) => (
                <button
                  key={label}
                  type="button"
                  title={label}
                  style={{ touchAction: 'manipulation' }}
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick?.('click');
                    setWeather(idx);
                  }}
                  className={`flex-1 py-1 px-0.5 rounded inline-flex items-center justify-center gap-0.5 text-[7px] sm:text-[7.5px] font-bold uppercase truncate cursor-pointer transition-colors ${
                    weather === idx
                      ? idx === 4
                        ? 'bg-[#7dd3fc] text-black'
                        : 'bg-[#38bdf8] text-black'
                      : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-2.5 h-2.5 shrink-0 hidden md:block" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Launch Footer */}
      <footer className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 shrink-0">
        <div className="min-w-0">
          <div
            className={`text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-[0.06em] truncate leading-tight ${
              isSnowLaunch ? 'text-[#7dd3fc]' : 'text-[#fb923c]'
            }`}
          >
            {mode === 'race'
              ? `${isSnowLaunch ? 'Snow Race' : 'Road Race'} · ${selectedTrack.name} · 5 AI Rivals`
              : mode === 'trial'
                ? `${isSnowLaunch ? 'Snow Trial' : 'Time Trial'} · ${selectedTrack.name} · Ghost Run`
                : `Free Drive · ${selectedTrack.name} (${selectedTrack.regionLabel})`}
          </div>
          <div className="text-[8.5px] text-white/55 truncate leading-tight mt-0.5">
            {selectedCar.name} ({selectedCar.isGlb ? 'SUPERCAR' : 'STRADA'}) ·{' '}
            {SKY_OPTIONS[sky].label} · {WEATHER_OPTIONS[isSnowLaunch ? 4 : weather].label}
          </div>
        </div>

        <button
          type="button"
          style={{ touchAction: 'manipulation' }}
          onClick={handleLaunch}
          className="h-9 px-5 sm:px-7 rounded-xl -skew-x-[10deg] bg-[#f97316] hover:bg-[#fb923c] text-[#0b0d12] border border-[#fdba74]/70 shadow-[0_6px_22px_rgba(249,115,22,0.42)] cursor-pointer shrink-0 active:scale-95 transition-all"
        >
          <span className="skew-x-[10deg] inline-flex items-center gap-1.5 font-['Orbitron'] italic font-black text-[11px] sm:text-xs uppercase tracking-[0.06em]">
            <Play className="w-3.5 h-3.5 fill-current" />
            {mode === 'race' ? 'Start Race' : mode === 'trial' ? 'Start Trial' : 'Drive'}
          </span>
        </button>
      </footer>
    </section>
  );
};
