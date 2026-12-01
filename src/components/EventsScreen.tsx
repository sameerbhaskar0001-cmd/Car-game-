import React, { useState } from 'react';
import {
  MapId,
  RaceModeId,
  SeasonMode,
  TimeOfDayMode,
  TrackRecord,
  WeatherMode,
  formatRaceTime,
} from '../types/game';

interface EventsScreenProps {
  coins: number;
  selectedMapId: MapId;
  selectedModeId: RaceModeId;
  weatherMode: WeatherMode;
  autoRotateMaps: boolean;
  trackRecords: Record<MapId, TrackRecord>;
  onSelectMap: (mapId: MapId) => void;
  onSelectMode: (modeId: RaceModeId) => void;
  onToggleAutoRotate: () => void;
  onOpenGarage: () => void;
  onBackToMenu: () => void;
  onStartRace: (mapId: MapId) => void;
}

interface TrackTestEntry {
  id: string;
  num: string;
  name: string;
  mapId: MapId;
  season: SeasonMode;
  timeOfDay: TimeOfDayMode;
  meta: string;
  accentHex: string;
}

const TEN_TRACKS: TrackTestEntry[] = [
  {
    id: 'drift-glb',
    num: '01',
    name: 'Drift Circuit',
    mapId: 'drift',
    season: 'summer',
    timeOfDay: 'day',
    meta: 'GLB Model · Day · 3 Laps',
    accentHex: '#f43f5e',
  },
  {
    id: 'snow-glb',
    num: '02',
    name: 'Snow Mountain',
    mapId: 'canyon',
    season: 'winter',
    timeOfDay: 'day',
    meta: 'Snow Pass · Winter · Day',
    accentHex: '#38bdf8',
  },
  {
    id: 'spring-dawn',
    num: '03',
    name: 'Spring Morning',
    mapId: 'forest',
    season: 'spring',
    timeOfDay: 'dawn',
    meta: 'Highlands · Spring · Dawn',
    accentHex: '#4ade80',
  },
  {
    id: 'spring-day',
    num: '04',
    name: 'Spring Highlands',
    mapId: 'forest',
    season: 'spring',
    timeOfDay: 'day',
    meta: 'Highlands · Spring · Day',
    accentHex: '#22c55e',
  },
  {
    id: 'summer-day',
    num: '05',
    name: 'Summer Coast',
    mapId: 'coast',
    season: 'summer',
    timeOfDay: 'day',
    meta: 'Coastline · Summer · Day',
    accentHex: '#0ea5e9',
  },
  {
    id: 'summer-sunset',
    num: '06',
    name: 'Summer Sunset',
    mapId: 'coast',
    season: 'summer',
    timeOfDay: 'sunset',
    meta: 'Coastline · Summer · Sunset',
    accentHex: '#fb923c',
  },
  {
    id: 'autumn-sunset',
    num: '07',
    name: 'Autumn Canyon',
    mapId: 'desert',
    season: 'autumn',
    timeOfDay: 'sunset',
    meta: 'Red Canyon · Autumn · Sunset',
    accentHex: '#f59e0b',
  },
  {
    id: 'autumn-dawn',
    num: '08',
    name: 'Autumn Dawn',
    mapId: 'desert',
    season: 'autumn',
    timeOfDay: 'dawn',
    meta: 'Red Canyon · Autumn · Dawn',
    accentHex: '#eab308',
  },
  {
    id: 'winter-sunset',
    num: '09',
    name: 'Winter Summit',
    mapId: 'canyon',
    season: 'winter',
    timeOfDay: 'sunset',
    meta: 'Alpine Pass · Winter · Sunset',
    accentHex: '#818cf8',
  },
  {
    id: 'midnight-highway',
    num: '10',
    name: 'Midnight Highway',
    mapId: 'city',
    season: 'summer',
    timeOfDay: 'night',
    meta: 'Expressway · Summer · Night',
    accentHex: '#06b6d4',
  },
];

export const EventsScreen: React.FC<EventsScreenProps> = ({
  selectedMapId,
  trackRecords,
  onSelectMap,
  onOpenGarage,
  onBackToMenu,
  onStartRace,
}) => {
  const [selectedEntryId, setSelectedEntryId] = useState<string>(() => {
    const match = TEN_TRACKS.find((t) => t.mapId === selectedMapId);
    return match ? match.id : TEN_TRACKS[0].id;
  });

  const activeEntry =
    TEN_TRACKS.find((t) => t.id === selectedEntryId) || TEN_TRACKS[0];

  const applyTrackEnv = (entry: TrackTestEntry) => {
    const engine = window.__theRaceEngine;
    if (!engine) return;
    engine.setSeason?.(entry.season);
    engine.setTimeOfDay?.(entry.timeOfDay);
  };

  const handleSelectTrack = (entry: TrackTestEntry) => {
    setSelectedEntryId(entry.id);
    onSelectMap(entry.mapId);
    // Apply exact Season x Time-of-Day preset immediately after map switch
    applyTrackEnv(entry);
  };

  const handleLaunchRace = () => {
    onStartRace(activeEntry.mapId);
    applyTrackEnv(activeEntry);
  };

  return (
    <div className="fixed inset-0 z-30 pointer-events-auto flex flex-col select-none overflow-hidden font-['Plus_Jakarta_Sans'] bg-[#060912]/96">
      {/* TOP BAR */}
      <header
        className="relative z-20 w-full shrink-0 bg-[#080c17] border-b border-white/10"
        style={{
          paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
          paddingBottom: '0.6rem',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToMenu}
              style={{ touchAction: 'manipulation' }}
              className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 transition-colors"
            >
              <span>←</span>
              <span>Lobby</span>
            </button>

            <h1 className="font-['Orbitron'] italic font-black text-base sm:text-xl text-white tracking-wider uppercase leading-none whitespace-nowrap">
              TRACKS
            </h1>
          </div>

          <span className="text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap shrink-0">
            10 Tracks · 3 Laps
          </span>
        </div>
      </header>

      {/* CLEAN 10-TRACK TESTING GRID */}
      <main
        className="w-full min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{
          touchAction: 'pan-y',
          WebkitOverflowScrolling: 'touch',
          paddingTop: '0.9rem',
          paddingBottom: '1rem',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="w-full max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {TEN_TRACKS.map((track) => {
            const isSelected = track.id === activeEntry.id;
            const rec = trackRecords[track.mapId];

            return (
              <button
                key={track.id}
                type="button"
                onClick={() => handleSelectTrack(track)}
                style={{
                  touchAction: 'manipulation',
                  borderColor: isSelected ? track.accentHex : undefined,
                }}
                className={`relative rounded-xl border p-3.5 text-left transition-all duration-150 cursor-pointer flex flex-col justify-between gap-3 active:scale-[0.98] ${
                  isSelected
                    ? 'bg-[#10182b] text-white'
                    : 'bg-[#0b101d] border-white/10 text-slate-300 hover:border-white/25 hover:bg-[#0e1526]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-xs font-bold tabular-nums"
                    style={{ color: isSelected ? track.accentHex : '#64748b' }}
                  >
                    {track.num}
                  </span>
                  {isSelected && (
                    <span
                      className="text-[11px] font-semibold whitespace-nowrap"
                      style={{ color: track.accentHex }}
                    >
                      Active
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="font-['Orbitron'] italic font-bold text-sm text-white leading-snug truncate">
                    {track.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-snug truncate">
                    {track.meta}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/8 flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                  <span>Best Lap</span>
                  <span className="text-slate-200">
                    {rec?.bestLap ? formatRaceTime(rec.bestLap) : '--:--.--'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </main>

      {/* COMPACT BOTTOM ACTION BAR */}
      <footer
        className="relative z-20 w-full shrink-0 bg-[#080c17] border-t border-white/10"
        style={{
          paddingTop: '0.65rem',
          paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onOpenGarage}
            style={{ touchAction: 'manipulation' }}
            className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer active:scale-95 whitespace-nowrap transition-colors"
          >
            Garage
          </button>

          <button
            type="button"
            onClick={handleLaunchRace}
            style={{ touchAction: 'manipulation' }}
            className="h-10 px-6 sm:px-8 rounded-xl bg-gradient-to-r from-cyan-400 to-amber-400 hover:from-cyan-300 hover:to-amber-300 text-slate-950 font-['Orbitron'] italic font-black text-xs sm:text-sm tracking-wider uppercase cursor-pointer active:scale-95 flex items-center gap-2 whitespace-nowrap transition-transform"
          >
            <span>RACE {activeEntry.name}</span>
            <span>→</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
