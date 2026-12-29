import React, { useState } from 'react';
import { ChevronLeft, Play, Flag, Timer, Compass } from 'lucide-react';
import { MapId, RaceModeId, TrackRecord, HighwayEnvSelection, HighwayMicroBountyDef, SeasonMode, TimeOfDayMode } from '../types/game';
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
  sectionIndex?: number;
  startDistanceM?: number;
}

export type TrackTestEntry = SlowRoadsTrackVariant;

/**
 * 6 genuine Strada (MIT) 4 km sections across the 24 km Passo Sera mountain pass
 * (plus full 24 km Road Race & Time Trial support).
 */
export const EIGHTEEN_TRACKS: SlowRoadsTrackVariant[] = [
  {
    id: 'strada-lago',
    name: 'LAGO DI SERA',
    regionLabel: 'SECTOR 1 · 0–4 KM',
    season: 'spring',
    timeOfDay: 'golden_hour',
    mapId: 'alpine_pass',
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    badgeLabel: 'LAKESIDE',
    terrainSummary: 'Lake viaducts, first rock tunnel & waterfront village',
    sectionIndex: 0,
    startDistanceM: 0,
  },
  {
    id: 'strada-bosco',
    name: 'BOSCO VERDE',
    regionLabel: 'SECTOR 2 · 4–8 KM',
    season: 'spring',
    timeOfDay: 'noon',
    mapId: 'forest',
    accentHex: '#22c55e',
    secondaryHex: '#10b981',
    badgeLabel: 'OLD FOREST',
    terrainSummary: 'Dense conifer canopy, mountain creeks & twin tunnels',
    sectionIndex: 1,
    startDistanceM: 4000,
  },
  {
    id: 'strada-san-luca',
    name: 'SAN LUCA',
    regionLabel: 'SECTOR 3 · 8–12 KM',
    season: 'summer',
    timeOfDay: 'noon',
    mapId: 'coast',
    accentHex: '#f97316',
    secondaryHex: '#fbbf24',
    badgeLabel: 'VILLAGES',
    terrainSummary: 'Three hillside Italian villages, stone bridges & bore tunnel',
    sectionIndex: 2,
    startDistanceM: 8000,
  },
  {
    id: 'strada-rocca',
    name: 'VAL DI ROCCA',
    regionLabel: 'SECTOR 4 · 12–16 KM',
    season: 'autumn',
    timeOfDay: 'golden_hour',
    mapId: 'forest',
    accentHex: '#f59e0b',
    secondaryHex: '#ef4444',
    badgeLabel: 'UPPER VALLEY',
    terrainSummary: 'Climbing valley switchbacks, damp cliffs & high viaducts',
    sectionIndex: 3,
    startDistanceM: 12000,
  },
  {
    id: 'strada-aquile',
    name: 'PASSO DELLE AQUILE',
    regionLabel: 'SECTOR 5 · 16–20 KM',
    season: 'winter',
    timeOfDay: 'noon',
    mapId: 'snow',
    accentHex: '#93c5fd',
    secondaryHex: '#e2e8f0',
    badgeLabel: 'MOUNTAIN PASS',
    terrainSummary: 'Alpine snow summit, longest 408m tunnel & soaring spans',
    sectionIndex: 4,
    startDistanceM: 16000,
  },
  {
    id: 'strada-stella',
    name: "COSTA D'ORO",
    regionLabel: 'SECTOR 6 · 20–24 KM',
    season: 'summer',
    timeOfDay: 'sunset',
    mapId: 'coast',
    accentHex: '#fb7185',
    secondaryHex: '#f59e0b',
    badgeLabel: 'SUNSET COAST',
    terrainSummary: 'Coastal descent finishing at the Punta Stella lighthouse',
    sectionIndex: 5,
    startDistanceM: 20000,
  },
];

const STRADA_CARS = [
  { id: 0, name: 'CORSA 6S', meta: '2025 · Flat-6 Turbo · 518 HP' },
  { id: 1, name: 'FALCO R', meta: '2026 · NA V10 · 702 HP' },
  { id: 2, name: 'STRALE 82', meta: '1982 · Turbo V6 · 362 HP' },
];

const SKY_OPTIONS = ['Journey', 'Afternoon', 'Sunset'];
const WEATHER_OPTIONS = ['Changing', 'After Rain', 'Rain', 'Dry'];

export interface EventsScreenProps {
  selectedMapId: MapId;
  selectedTrackId?: string;
  selectedModeId: RaceModeId;
  selectedTrafficMode?: string;
  highwayEnv?: HighwayEnvSelection;
  onChangeHighwayEnv?: (next: HighwayEnvSelection) => void;
  coins?: number;
  selectedCarName?: string;
  selectedCarPr?: number;
  highwayBounties?: HighwayMicroBountyDef[];
  completedBountyIds?: string[];
  records: Record<string, TrackRecord>;
  onSelectTrack?: (track: SlowRoadsTrackVariant) => void;
  onSelectMap: (mapId: MapId) => void;
  onSelectMode: (modeId: RaceModeId) => void;
  onSelectTrafficMode?: (mode: any) => void;
  onPlay: () => void;
  onBack: () => void;
  onOpenInbox?: () => void;
  unreadInboxCount?: number;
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
      distance: mode === 'drive' ? selectedTrack.startDistanceM ?? 0 : 0,
      sky,
      weather,
      car: carId,
    });
  };

  return (
    <section
      aria-label="Passo Sera Track Selector"
      className="fixed inset-0 z-30 flex flex-col justify-between bg-[#070a0f]/94 backdrop-blur-md text-white font-['Plus_Jakarta_Sans'] select-none overflow-hidden"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 shrink-0 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/16 border border-white/15 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" /> Lobby
          </button>
          <div>
            <h1 className="font-['Orbitron'] italic font-black text-sm sm:text-lg uppercase tracking-[0.04em] leading-none">
              PASSO SERA <span className="text-[#f97316]">· 24 KM</span>
            </h1>
            <p className="text-[9.5px] text-white/55 uppercase tracking-[0.12em] mt-0.5">
              Powered by Strada (MIT) · 10 Tunnels · 11 Bridges · 10 Villages
            </p>
          </div>
        </div>

        {/* Mode Selector */}
        <div className="flex items-center gap-1 bg-black/50 p-1 rounded-xl border border-white/12 shrink-0">
          {[
            { id: 'race' as const, label: 'Race (5 AI)', Icon: Flag },
            { id: 'trial' as const, label: 'Time Trial', Icon: Timer },
            { id: 'drive' as const, label: 'Free Drive', Icon: Compass },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`h-8 px-2.5 sm:px-3.5 rounded-lg inline-flex items-center gap-1.5 text-[10px] font-['Orbitron'] font-bold uppercase tracking-[0.05em] cursor-pointer whitespace-nowrap transition-all ${
                mode === id
                  ? 'bg-[#f97316] text-black shadow'
                  : 'text-white/65 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </header>

      {/* Center: 6 Real Strada Sector Maps */}
      <div className="flex-1 min-h-0 flex flex-col justify-center py-3 gap-3 overflow-y-auto">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
          {EIGHTEEN_TRACKS.map((track, idx) => {
            const active = idx === sectionIdx;
            const disabled = mode !== 'drive' && idx !== 0;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => {
                  setSectionIdx(idx);
                  if (mode !== 'drive' && idx !== 0) setMode('drive');
                  onSelectTrack?.(track);
                }}
                className={`text-left p-2.5 sm:p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between min-h-[78px] sm:min-h-[96px] ${
                  active
                    ? 'bg-white/[0.11] border-[#f97316] shadow-[0_0_20px_rgba(249,115,22,0.22)]'
                    : disabled
                      ? 'bg-white/[0.025] border-white/10 opacity-70 hover:opacity-100 hover:border-white/25'
                      : 'bg-white/[0.04] border-white/12 hover:border-white/35'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="text-[8.5px] font-['Orbitron'] font-black uppercase tracking-[0.12em] px-1.5 py-0.5 rounded"
                    style={{
                      backgroundColor: `${track.accentHex}26`,
                      color: track.accentHex,
                    }}
                  >
                    {track.badgeLabel}
                  </span>
                  <span className="text-[9px] font-mono text-white/50 tabular-nums">
                    {track.regionLabel.split('·')[1]?.trim() || ''}
                  </span>
                </div>
                <div className="mt-1.5">
                  <div className="font-['Orbitron'] italic font-black text-xs sm:text-sm uppercase text-white leading-tight">
                    {track.name}
                  </div>
                  <div className="text-[9.5px] text-white/60 leading-snug line-clamp-2 mt-0.5">
                    {track.terrainSummary}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom Config Row: Car + Lighting + Weather */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 shrink-0">
          <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/10 rounded-xl p-1.5">
            <span className="text-[8.5px] font-bold uppercase text-white/50 px-1.5 shrink-0">
              Car
            </span>
            <div className="flex items-center gap-1 flex-1 min-w-0">
              {STRADA_CARS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.meta}
                  onClick={() => setCarId(c.id)}
                  className={`flex-1 py-1.5 px-1 rounded-lg text-[9px] font-['Orbitron'] font-bold uppercase truncate cursor-pointer ${
                    carId === c.id ? 'bg-white text-black' : 'text-white/65 hover:bg-white/10'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/10 rounded-xl p-1.5">
            <span className="text-[8.5px] font-bold uppercase text-white/50 px-1.5 shrink-0">
              Sky
            </span>
            <div className="flex items-center gap-1 flex-1">
              {SKY_OPTIONS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setSky(idx)}
                  className={`flex-1 py-1.5 rounded-lg text-[9px] font-bold uppercase cursor-pointer ${
                    sky === idx ? 'bg-[#38bdf8] text-black' : 'text-white/65 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/10 rounded-xl p-1.5">
            <span className="text-[8.5px] font-bold uppercase text-white/50 px-1.5 shrink-0">
              Wx
            </span>
            <div className="flex items-center gap-1 flex-1">
              {WEATHER_OPTIONS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setWeather(idx)}
                  className={`flex-1 py-1.5 rounded-lg text-[8.5px] font-bold uppercase truncate cursor-pointer ${
                    weather === idx ? 'bg-emerald-400 text-black' : 'text-white/65 hover:bg-white/10'
                  }`}
                >
                  {label === 'After Rain' ? 'Wet' : label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Launch Bar */}
      <footer className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#f97316]">
            {mode === 'race'
              ? 'Full 24 km Road Race · 5 AI Rivals'
              : mode === 'trial'
                ? 'Full 24 km Time Trial · Best Ghost'
                : `Free Drive · Start at ${selectedTrack.name}`}
          </div>
          <div className="text-[9.5px] text-white/50 truncate">
            {STRADA_CARS[carId].name} — {STRADA_CARS[carId].meta} · Real crash deformation &amp; audio
          </div>
        </div>

        <button
          type="button"
          onClick={handleLaunch}
          className="h-11 px-6 sm:px-9 rounded-xl -skew-x-[10deg] bg-[#fb781e] hover:bg-[#ff8a36] text-[#100f0e] border border-[#ffbb85]/70 shadow-[0_8px_24px_rgba(249,115,22,0.38)] cursor-pointer shrink-0 active:scale-95 transition-all"
        >
          <span className="skew-x-[10deg] inline-flex items-center gap-2 font-['Orbitron'] italic font-black text-xs sm:text-sm uppercase tracking-[0.06em]">
            <Play className="w-4 h-4 fill-current" />
            Launch
          </span>
        </button>
      </footer>
    </section>
  );
};
