import React, { useState } from 'react';
import { ChevronLeft, Play, Flag, Timer, Compass } from 'lucide-react';
import {
  MapId,
  RaceModeId,
  RaceModeConfig,
  TrackRecord,
  HighwayMicroBountyDef,
  SeasonMode,
  TimeOfDayMode,
} from '../types/game';
import { launchStradaMode } from '../strada/mountStrada';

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
  previewUrl: string;
  sectionIndex: number;
  startDistanceM: number;
}

export type TrackTestEntry = SlowRoadsTrackVariant;

/**
 * 6 genuine Strada (MIT) 4 km sections across the 24 km Passo Sera mountain pass
 * with real scenic plate screenshots from `/plates/*.webp`.
 */
export const EIGHTEEN_TRACKS: SlowRoadsTrackVariant[] = [
  {
    id: 'strada-lago',
    name: 'LAGO DI SERA',
    regionLabel: '0–4 KM',
    season: 'spring',
    timeOfDay: 'golden_hour',
    mapId: 'alpine_pass',
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    badgeLabel: 'LAKESIDE',
    terrainSummary: 'Lake viaducts, rock tunnel & village',
    previewUrl: '/plates/2.webp',
    sectionIndex: 0,
    startDistanceM: 0,
  },
  {
    id: 'strada-bosco',
    name: 'BOSCO VERDE',
    regionLabel: '4–8 KM',
    season: 'spring',
    timeOfDay: 'noon',
    mapId: 'forest',
    accentHex: '#22c55e',
    secondaryHex: '#10b981',
    badgeLabel: 'FOREST',
    terrainSummary: 'Old conifer canopy, creeks & twin tunnels',
    previewUrl: '/plates/5.webp',
    sectionIndex: 1,
    startDistanceM: 4000,
  },
  {
    id: 'strada-san-luca',
    name: 'SAN LUCA',
    regionLabel: '8–12 KM',
    season: 'summer',
    timeOfDay: 'noon',
    mapId: 'coast',
    accentHex: '#f97316',
    secondaryHex: '#fbbf24',
    badgeLabel: 'VILLAGES',
    terrainSummary: 'Three hillside towns & stone bridges',
    previewUrl: '/plates/3.webp',
    sectionIndex: 2,
    startDistanceM: 8000,
  },
  {
    id: 'strada-rocca',
    name: 'VAL DI ROCCA',
    regionLabel: '12–16 KM',
    season: 'autumn',
    timeOfDay: 'golden_hour',
    mapId: 'forest',
    accentHex: '#f59e0b',
    secondaryHex: '#ef4444',
    badgeLabel: 'VALLEY',
    terrainSummary: 'Climbing switchbacks & wet cliff tunnels',
    previewUrl: '/plates/1.webp',
    sectionIndex: 3,
    startDistanceM: 12000,
  },
  {
    id: 'strada-aquile',
    name: 'PASSO DELLE AQUILE',
    regionLabel: '16–20 KM',
    season: 'winter',
    timeOfDay: 'noon',
    mapId: 'snow',
    accentHex: '#93c5fd',
    secondaryHex: '#e2e8f0',
    badgeLabel: 'SUMMIT',
    terrainSummary: 'Snow pass, 408m tunnel & high spans',
    previewUrl: '/plates/8.webp',
    sectionIndex: 4,
    startDistanceM: 16000,
  },
  {
    id: 'strada-stella',
    name: "COSTA D'ORO",
    regionLabel: '20–24 KM',
    season: 'summer',
    timeOfDay: 'sunset',
    mapId: 'coast',
    accentHex: '#fb7185',
    secondaryHex: '#f59e0b',
    badgeLabel: 'COAST',
    terrainSummary: 'Sunset descent to Punta Stella lighthouse',
    previewUrl: '/plates/7.webp',
    sectionIndex: 5,
    startDistanceM: 20000,
  },
];

const STRADA_CARS = [
  { id: 0, name: 'CORSA 6S', spec: '518 HP · Flat-6' },
  { id: 1, name: 'FALCO R', spec: '702 HP · V10' },
  { id: 2, name: 'STRALE 82', spec: '362 HP · V6T' },
];

const SKY_OPTIONS = ['Journey', 'Day', 'Sunset'];
const WEATHER_OPTIONS = ['Auto', 'Wet', 'Rain', 'Dry'];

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
  const [carId, setCarId] = useState(0);
  const [sky, setSky] = useState(0);
  const [weather, setWeather] = useState(0);

  const selectedTrack = EIGHTEEN_TRACKS[sectionIdx] || EIGHTEEN_TRACKS[0];

  const handleLaunch = () => {
    window.__theRaceEngine?.playUiClick?.('equip');
    launchStradaMode({
      mode,
      distance: mode === 'drive' ? selectedTrack.startDistanceM : 0,
      sky,
      weather,
      car: carId,
    });
  };

  return (
    <section
      aria-label="Passo Sera Track Selector"
      className="fixed inset-0 z-30 pointer-events-auto flex flex-col justify-between bg-[#070a0f]/96 backdrop-blur-md text-white font-['Plus_Jakarta_Sans'] select-none overflow-hidden"
      style={{
        paddingTop: 'max(0.45rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      {/* Compact Single-Line Header */}
      <header className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            style={{ touchAction: 'manipulation' }}
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onBack();
            }}
            className="h-8 px-2.5 rounded-lg bg-white/8 hover:bg-white/18 border border-white/15 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] cursor-pointer shrink-0 active:scale-95"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Lobby</span>
          </button>
          <div className="min-w-0 flex items-baseline gap-2">
            <h1 className="font-['Orbitron'] italic font-black text-xs sm:text-sm uppercase tracking-[0.04em] whitespace-nowrap truncate leading-none">
              PASSO SERA <span className="text-[#f97316]">· 24 KM</span>
            </h1>
            <span className="hidden md:inline text-[9px] text-white/45 uppercase tracking-[0.1em] whitespace-nowrap">
              Strada (MIT) · 10 Tunnels · 11 Bridges
            </span>
          </div>
        </div>

        {/* Mode Selector */}
        <div className="flex items-center gap-0.5 bg-black/55 p-0.5 rounded-lg border border-white/12 shrink-0">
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
                  ? 'bg-[#f97316] text-black shadow'
                  : 'text-white/65 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </header>

      {/* Center: 3x2 Scenic Sector Cards (NO justify-center clipping!) + Visible Car/Sky/Wx Bar */}
      <div
        className="flex-1 min-h-0 flex flex-col justify-start gap-1.5 py-1.5 overflow-y-auto"
        style={{ touchAction: 'pan-y' }}
      >
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1 min-h-0">
          {EIGHTEEN_TRACKS.map((track, idx) => {
            const active = idx === sectionIdx && (mode === 'drive' || idx === 0);
            const fullRunMode = mode !== 'drive' && idx !== 0;
            return (
              <button
                key={track.id}
                type="button"
                style={{ touchAction: 'manipulation' }}
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setSectionIdx(idx);
                  if (mode !== 'drive' && idx !== 0) setMode('drive');
                  onSelectTrack?.(track);
                }}
                className={`relative overflow-hidden text-left p-2 rounded-xl border transition-all cursor-pointer flex flex-col justify-between min-h-[68px] ${
                  active
                    ? 'border-[#f97316] shadow-[0_0_16px_rgba(249,115,22,0.3)]'
                    : fullRunMode
                      ? 'border-white/12 opacity-75 hover:opacity-100 hover:border-white/35'
                      : 'border-white/15 hover:border-white/40'
                }`}
              >
                <img
                  src={track.previewUrl}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/48 to-black/32"
                />
                <div className="relative z-10 flex items-center justify-between gap-1">
                  <span
                    className="text-[7.5px] sm:text-[8px] font-['Orbitron'] font-black uppercase tracking-[0.1em] px-1.5 py-[2px] rounded"
                    style={{
                      backgroundColor: `${track.accentHex}38`,
                      color: track.accentHex,
                    }}
                  >
                    {track.badgeLabel}
                  </span>
                  <span className="text-[8px] sm:text-[8.5px] font-mono text-white/75 tabular-nums">
                    {track.regionLabel}
                  </span>
                </div>
                <div className="relative z-10 mt-auto pt-1">
                  <div className="font-['Orbitron'] italic font-black text-[10px] sm:text-xs uppercase text-white leading-none truncate drop-shadow">
                    {track.name}
                  </div>
                  <div className="text-[8px] sm:text-[8.5px] text-white/70 leading-tight truncate mt-0.5">
                    {fullRunMode ? 'Tap to Drive from here' : track.terrainSummary}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Always-Visible Compact Car + Sky + Weather Strip */}
        <div className="grid grid-cols-12 gap-1.5 shrink-0">
          <div className="col-span-5 flex items-center gap-1 bg-white/[0.05] border border-white/12 rounded-lg p-1 min-w-0">
            <span className="text-[7.5px] font-bold uppercase text-white/50 px-1 shrink-0">
              Car
            </span>
            <div className="flex items-center gap-0.5 flex-1 min-w-0">
              {STRADA_CARS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.spec}
                  style={{ touchAction: 'manipulation' }}
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick?.('click');
                    setCarId(c.id);
                  }}
                  className={`flex-1 py-1 px-1 rounded text-[8px] sm:text-[8.5px] font-['Orbitron'] font-bold uppercase truncate cursor-pointer ${
                    carId === c.id ? 'bg-white text-black' : 'text-white/70 hover:bg-white/10'
                  }`}
                >
                  {c.name.replace(' ', '\u00a0')}
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-3 flex items-center gap-1 bg-white/[0.05] border border-white/12 rounded-lg p-1 min-w-0">
            <span className="text-[7.5px] font-bold uppercase text-white/50 px-0.5 shrink-0">
              Sky
            </span>
            <div className="flex items-center gap-0.5 flex-1 min-w-0">
              {SKY_OPTIONS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  style={{ touchAction: 'manipulation' }}
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick?.('click');
                    setSky(idx);
                  }}
                  className={`flex-1 py-1 rounded text-[7.5px] sm:text-[8px] font-bold uppercase truncate cursor-pointer ${
                    sky === idx ? 'bg-[#38bdf8] text-black' : 'text-white/70 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-4 flex items-center gap-1 bg-white/[0.05] border border-white/12 rounded-lg p-1 min-w-0">
            <span className="text-[7.5px] font-bold uppercase text-white/50 px-0.5 shrink-0">
              Wx
            </span>
            <div className="flex items-center gap-0.5 flex-1 min-w-0">
              {WEATHER_OPTIONS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  style={{ touchAction: 'manipulation' }}
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick?.('click');
                    setWeather(idx);
                  }}
                  className={`flex-1 py-1 rounded text-[7.5px] sm:text-[8px] font-bold uppercase truncate cursor-pointer ${
                    weather === idx ? 'bg-emerald-400 text-black' : 'text-white/70 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Compact Launch Footer */}
      <footer className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#f97316] truncate leading-tight">
            {mode === 'race'
              ? 'Full 24 km Road Race · 5 AI Rivals (Starts at Lago di Sera)'
              : mode === 'trial'
                ? 'Full 24 km Time Trial · Best Ghost'
                : `Free Drive · Start at ${selectedTrack.name} (${selectedTrack.regionLabel})`}
          </div>
          <div className="text-[8.5px] text-white/55 truncate leading-tight">
            {STRADA_CARS[carId].name} ({STRADA_CARS[carId].spec}) · Full Strada crash damage, cockpit &amp; audio
          </div>
        </div>

        <button
          type="button"
          style={{ touchAction: 'manipulation' }}
          onClick={handleLaunch}
          className="h-9 px-5 sm:px-7 rounded-xl -skew-x-[10deg] bg-[#fb781e] hover:bg-[#ff8a36] text-[#100f0e] border border-[#ffbb85]/70 shadow-[0_6px_20px_rgba(249,115,22,0.38)] cursor-pointer shrink-0 active:scale-95 transition-all"
        >
          <span className="skew-x-[10deg] inline-flex items-center gap-1.5 font-['Orbitron'] italic font-black text-[11px] sm:text-xs uppercase tracking-[0.06em]">
            <Play className="w-3.5 h-3.5 fill-current" />
            Launch
          </span>
        </button>
      </footer>
    </section>
  );
};
