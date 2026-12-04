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
  selectedTrackId?: string;
  selectedModeId: RaceModeId;
  weatherMode: WeatherMode;
  autoRotateMaps: boolean;
  trackRecords: Record<MapId, TrackRecord>;
  onSelectMap: (mapId: MapId) => void;
  onSelectTrackEntry?: (entry: TrackTestEntry) => void;
  onSelectMode: (modeId: RaceModeId) => void;
  onToggleAutoRotate: () => void;
  onOpenGarage: () => void;
  onBackToMenu: () => void;
  onStartRace: (mapId: MapId, trackEntry?: TrackTestEntry) => void;
}

export interface TrackTestEntry {
  id: string;
  num: string;
  name: string;
  mapId: MapId;
  season: SeasonMode;
  timeOfDay: TimeOfDayMode;
  meta: string;
  accentHex: string;
}

export const EIGHTEEN_TRACKS: TrackTestEntry[] = [
  // 01 & 02: Custom 3D GLB Circuits
  {
    id: 'drift-glb',
    num: '01',
    name: 'Drift Circuit',
    mapId: 'drift',
    season: 'summer',
    timeOfDay: 'day',
    meta: '3D GLB Circuit · Day · 3 Laps',
    accentHex: '#f43f5e',
  },
  {
    id: 'snow-glb',
    num: '02',
    name: 'Snow Mountain',
    mapId: 'canyon',
    season: 'winter',
    timeOfDay: 'day',
    meta: '3D Snow GLB · Winter · Day',
    accentHex: '#38bdf8',
  },

  // 03 - 06: Slow Roads — SPRING (4 Timings: Dawn, Day, Sunset, Night)
  {
    id: 'sr-spring-dawn',
    num: '03',
    name: 'Spring Dawn',
    mapId: 'forest',
    season: 'spring',
    timeOfDay: 'dawn',
    meta: 'Highlands · Spring · Dawn',
    accentHex: '#4ade80',
  },
  {
    id: 'sr-spring-day',
    num: '04',
    name: 'Spring Day',
    mapId: 'forest',
    season: 'spring',
    timeOfDay: 'day',
    meta: 'Highlands · Spring · Day',
    accentHex: '#22c55e',
  },
  {
    id: 'sr-spring-sunset',
    num: '05',
    name: 'Spring Sunset',
    mapId: 'coast',
    season: 'spring',
    timeOfDay: 'sunset',
    meta: 'Riviera · Spring · Sunset',
    accentHex: '#84cc16',
  },
  {
    id: 'sr-spring-night',
    num: '06',
    name: 'Spring Night',
    mapId: 'city',
    season: 'spring',
    timeOfDay: 'night',
    meta: 'Expressway · Spring · Night',
    accentHex: '#10b981',
  },

  // 07 - 10: Slow Roads — SUMMER (4 Timings: Dawn, Day, Sunset, Night)
  {
    id: 'sr-summer-dawn',
    num: '07',
    name: 'Summer Dawn',
    mapId: 'coast',
    season: 'summer',
    timeOfDay: 'dawn',
    meta: 'Coastline · Summer · Dawn',
    accentHex: '#38bdf8',
  },
  {
    id: 'sr-summer-day',
    num: '08',
    name: 'Summer Day',
    mapId: 'coast',
    season: 'summer',
    timeOfDay: 'day',
    meta: 'Coastline · Summer · Day',
    accentHex: '#0ea5e9',
  },
  {
    id: 'sr-summer-sunset',
    num: '09',
    name: 'Summer Sunset',
    mapId: 'coast',
    season: 'summer',
    timeOfDay: 'sunset',
    meta: 'Coastline · Summer · Sunset',
    accentHex: '#fb923c',
  },
  {
    id: 'sr-summer-night',
    num: '10',
    name: 'Summer Night',
    mapId: 'city',
    season: 'summer',
    timeOfDay: 'night',
    meta: 'Expressway · Summer · Night',
    accentHex: '#06b6d4',
  },

  // 11 - 14: Slow Roads — AUTUMN (4 Timings: Dawn, Day, Sunset, Night)
  {
    id: 'sr-autumn-dawn',
    num: '11',
    name: 'Autumn Dawn',
    mapId: 'desert',
    season: 'autumn',
    timeOfDay: 'dawn',
    meta: 'Red Canyon · Autumn · Dawn',
    accentHex: '#eab308',
  },
  {
    id: 'sr-autumn-day',
    num: '12',
    name: 'Autumn Day',
    mapId: 'forest',
    season: 'autumn',
    timeOfDay: 'day',
    meta: 'Highlands · Autumn · Day',
    accentHex: '#f59e0b',
  },
  {
    id: 'sr-autumn-sunset',
    num: '13',
    name: 'Autumn Sunset',
    mapId: 'desert',
    season: 'autumn',
    timeOfDay: 'sunset',
    meta: 'Red Canyon · Autumn · Sunset',
    accentHex: '#f97316',
  },
  {
    id: 'sr-autumn-night',
    num: '14',
    name: 'Autumn Night',
    mapId: 'city',
    season: 'autumn',
    timeOfDay: 'night',
    meta: 'Expressway · Autumn · Night',
    accentHex: '#d97706',
  },

  // 15 - 18: Slow Roads — WINTER (4 Timings: Dawn, Day, Sunset, Night)
  {
    id: 'sr-winter-dawn',
    num: '15',
    name: 'Winter Dawn',
    mapId: 'forest',
    season: 'winter',
    timeOfDay: 'dawn',
    meta: 'Alpine Hills · Winter · Dawn',
    accentHex: '#93c5fd',
  },
  {
    id: 'sr-winter-day',
    num: '16',
    name: 'Winter Day',
    mapId: 'forest',
    season: 'winter',
    timeOfDay: 'day',
    meta: 'Alpine Hills · Winter · Day',
    accentHex: '#60a5fa',
  },
  {
    id: 'sr-winter-sunset',
    num: '17',
    name: 'Winter Sunset',
    mapId: 'desert',
    season: 'winter',
    timeOfDay: 'sunset',
    meta: 'Frozen Mesa · Winter · Sunset',
    accentHex: '#818cf8',
  },
  {
    id: 'sr-winter-night',
    num: '18',
    name: 'Winter Night',
    mapId: 'city',
    season: 'winter',
    timeOfDay: 'night',
    meta: 'Icy Highway · Winter · Night',
    accentHex: '#a5b4fc',
  },
];

export const EventsScreen: React.FC<EventsScreenProps> = ({
  selectedMapId,
  selectedTrackId,
  trackRecords,
  onSelectMap,
  onSelectTrackEntry,
  onOpenGarage,
  onBackToMenu,
  onStartRace,
}) => {
  const [localSelectedId, setLocalSelectedId] = useState<string>(() => {
    if (selectedTrackId && EIGHTEEN_TRACKS.some((t) => t.id === selectedTrackId)) {
      return selectedTrackId;
    }
    const match = EIGHTEEN_TRACKS.find((t) => t.mapId === selectedMapId);
    return match ? match.id : EIGHTEEN_TRACKS[0].id;
  });

  const effectiveSelectedId = selectedTrackId || localSelectedId;
  const activeEntry =
    EIGHTEEN_TRACKS.find((t) => t.id === effectiveSelectedId) || EIGHTEEN_TRACKS[0];

  const handleSelectTrack = (entry: TrackTestEntry) => {
    setLocalSelectedId(entry.id);
    if (onSelectTrackEntry) {
      onSelectTrackEntry(entry);
    } else {
      onSelectMap(entry.mapId);
    }
  };

  const handleLaunchRace = () => {
    onStartRace(activeEntry.mapId, activeEntry);
  };

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-auto flex flex-col select-none overflow-hidden font-['Plus_Jakarta_Sans']"
      style={{ backgroundColor: 'rgba(6, 9, 18, 0.97)' }}
    >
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
        <div className="w-full max-w-6xl mx-auto flex items-center justify-between gap-4">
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
            18 Tracks · 3 Laps
          </span>
        </div>
      </header>

      {/* CLEAN 18-TRACK SELECTOR GRID */}
      <main
        className="w-full min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{
          touchAction: 'pan-y',
          WebkitOverflowScrolling: 'touch',
          paddingTop: '0.75rem',
          paddingBottom: '0.9rem',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="w-full max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
          {EIGHTEEN_TRACKS.map((track) => {
            const isSelected = track.id === activeEntry.id;
            const rec = trackRecords[track.mapId];

            return (
              <button
                key={track.id}
                type="button"
                onClick={() => handleSelectTrack(track)}
                style={{
                  touchAction: 'manipulation',
                  backgroundColor: isSelected
                    ? 'rgba(18, 28, 46, 0.96)'
                    : 'rgba(12, 18, 28, 0.92)',
                  borderColor: isSelected ? track.accentHex : 'rgba(255, 255, 255, 0.1)',
                }}
                className={`relative rounded-xl border p-3 text-left transition-colors duration-100 cursor-pointer flex flex-col justify-between gap-2.5 active:scale-[0.98] ${
                  isSelected
                    ? 'text-white'
                    : 'text-slate-300 hover:border-white/25'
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
                      className="text-[10px] font-semibold whitespace-nowrap"
                      style={{ color: track.accentHex }}
                    >
                      Active
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white leading-snug truncate">
                    {track.name}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 leading-snug truncate">
                    {track.meta}
                  </div>
                </div>

                <div className="pt-1.5 border-t border-white/8 flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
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
