import React, { useRef } from 'react';
import {
  BodyKitSpec,
  DailyStreakState,
  DriverProfileState,
  MapId,
  RaceModeId,
  calculateCarPR,
} from '../types/game';
import { CarRankBadge } from './CarRankBadge';

interface MainMenuProps {
  coins: number;
  unlockedCount: number;
  claimableMissionsCount: number;
  dailyStreak: DailyStreakState;
  onClaimDailyReward: () => void;
  selectedMapId: MapId;
  selectedTrackName?: string;
  selectedModeId: RaceModeId;
  equippedKit: BodyKitSpec;
  equippedStats: {
    speed: number;
    acceleration: number;
    handling: number;
    drift: number;
  };
  equippedPr?: number;
  driverLevel: number;
  driverLevelProgressPct: number;
  totalWins: number;
  driverProfile: DriverProfileState;
  nextRewardProgressPct: number;
  claimableAchievementsCount: number;
  unreadInboxCount: number;
  onStartRace: () => void;
  onOpenEvents: () => void;
  onOpenGarage: () => void;
  onOpenMissions: () => void;
  onOpenInbox: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  isNightMode?: boolean;
  onToggleNightMode?: () => void;
  lobbyPreset?: 'day' | 'sunset' | 'night';
  onCycleLobbyPreset?: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  coins,
  equippedKit,
  equippedStats,
  equippedPr,
  onOpenEvents,
  onOpenGarage,
  onOpenSettings,
  onToggleNightMode,
  lobbyPreset = 'sunset',
  onCycleLobbyPreset,
}) => {
  const displayPr =
    typeof equippedPr === 'number' && Number.isFinite(equippedPr)
      ? Math.round(equippedPr)
      : calculateCarPR(equippedKit);
  void equippedStats;

  const dragStateRef = useRef<{ active: boolean; lastX: number }>({
    active: false,
    lastX: 0,
  });

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current.active = true;
    dragStateRef.current.lastX = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
    window.__theRaceEngine?.setShowroomDragging?.(true);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.lastX;
    dragStateRef.current.lastX = e.clientX;
    if (Math.abs(dx) > 0.2) {
      window.__theRaceEngine?.rotateShowroom?.(dx * 0.014);
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    window.__theRaceEngine?.setShowroomDragging?.(false);
  };

  return (
    <section
      aria-label="Lobby"
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between select-none font-['Plus_Jakarta_Sans'] overflow-hidden"
      style={{
        paddingTop: 'max(0.65rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.9rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.9rem, env(safe-area-inset-right))',
      }}
    >
      {/* Full-Screen Horizontal Drag Layer to Orbit Hero Car */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        style={{ touchAction: 'none' }}
        className="fixed inset-0 z-0 pointer-events-auto cursor-grab active:cursor-grabbing"
        aria-label="Drag horizontally to rotate showroom car"
      />

      {/* Subtle corner scrims so logo & title pop cleanly against Day / Sunset / Night skies */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-[5] w-[380px] max-w-[80vw] h-[112px]"
        style={{
          background:
            'radial-gradient(ellipse at top left, rgba(2, 6, 14, 0.56) 0%, rgba(2, 6, 14, 0.22) 48%, rgba(2, 6, 14, 0) 78%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 left-0 right-0 z-[5] h-[96px]"
        style={{
          background:
            'linear-gradient(to top, rgba(4, 7, 13, 0.68) 0%, rgba(4, 7, 13, 0.24) 55%, rgba(4, 7, 13, 0) 100%)',
        }}
      />

      {/* CLEAN TOP BAR */}
      <header className="relative z-10 pointer-events-none w-full flex items-center justify-between gap-2 shrink-0">
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="flex flex-col items-start select-none shrink-0">
            <div
              className="flex items-center gap-1"
              style={{
                filter: 'drop-shadow(0 2px 10px rgba(0,0,0,0.88)) drop-shadow(0 0 2px rgba(0,0,0,0.95))',
              }}
            >
              <div className="flex items-center gap-[3px] mr-1" aria-hidden="true">
                <span className="w-[3px] h-4 bg-[#f97316] -skew-x-[22deg] block" />
                <span className="w-[3px] h-4 bg-[#f97316] -skew-x-[22deg] block" />
                <span className="w-[3px] h-4 bg-[#f97316] -skew-x-[22deg] block" />
              </div>
              <span
                className="font-['Orbitron'] italic font-black text-[13px] sm:text-base tracking-[-0.02em] uppercase text-white leading-none"
                style={{ textShadow: '0 1px 6px rgba(0,0,0,0.85)' }}
              >
                Chase
              </span>
              <span
                className="font-['Orbitron'] italic font-black text-[13px] sm:text-base tracking-[-0.02em] uppercase text-[#f97316] leading-none"
                style={{ textShadow: '0 1px 6px rgba(0,0,0,0.9), 0 0 12px rgba(0,0,0,0.45)' }}
              >
                Master
              </span>
            </div>
            <span
              className="mt-1 pl-[18px] font-['Orbitron'] font-bold text-[7.5px] sm:text-[8.5px] tracking-[0.2em] uppercase text-white/90 leading-none whitespace-nowrap"
              style={{ textShadow: '0 1px 5px rgba(0,0,0,0.95)' }}
            >
              A Game by <span className="text-[#fb923c]">Sameer Bhaskar</span>
            </span>
          </div>

          <div
            className="h-8 px-2.5 sm:px-3 rounded-full bg-[#09090b]/68 backdrop-blur-sm border border-white/15 flex items-center gap-1.5 shadow-lg shrink-0"
            title="Coins Balance"
          >
            <span
              className="w-3.5 h-3.5 rounded-full bg-[#ffc14b] border-2 border-[#ffda85] text-[#64390c] font-black italic text-[8px] flex items-center justify-center leading-none shrink-0"
              aria-hidden="true"
            >
              C
            </span>
            <span className="font-['Orbitron'] font-extrabold text-[10.5px] sm:text-[11px] text-white tabular-nums whitespace-nowrap">
              {coins.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (onCycleLobbyPreset) onCycleLobbyPreset();
              else onToggleNightMode?.();
            }}
            style={{ touchAction: 'manipulation' }}
            aria-label={`Lobby sky preset: ${lobbyPreset}. Tap to switch Day, Sunset, Night.`}
            title={`Lighting: ${lobbyPreset.toUpperCase()} (tap to cycle)`}
            className="h-8 px-2.5 rounded-full bg-[#09090b]/68 backdrop-blur-sm border border-white/15 hover:border-[#f97316]/75 text-[#ff9a43] flex items-center gap-1 transition-all active:scale-95 cursor-pointer shrink-0 shadow-lg"
          >
            {lobbyPreset === 'day' ? (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : lobbyPreset === 'sunset' ? (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M17 18a5 5 0 0 0-10 0" />
                <line x1="12" y1="2" x2="12" y2="9" />
                <line x1="4.22" y1="10.22" x2="5.64" y2="11.64" />
                <line x1="1" y1="18" x2="3" y2="18" />
                <line x1="21" y1="18" x2="23" y2="18" />
                <line x1="18.36" y1="11.64" x2="19.78" y2="10.22" />
                <line x1="23" y1="22" x2="1" y2="22" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
            <span className="hidden sm:inline font-['Orbitron'] font-bold text-[8.5px] tracking-[0.08em] uppercase text-white leading-none">
              {lobbyPreset}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onOpenSettings();
            }}
            style={{ touchAction: 'manipulation' }}
            aria-label="Settings"
            title="Settings"
            className="w-8 h-8 rounded-full bg-[#09090b]/68 backdrop-blur-sm border border-white/15 hover:border-white/50 text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 shadow-lg"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {/* UNOBSTRUCTED 3-CAR PIT-BAY SHOWROOM CENTER STAGE (NO bottom car cards!) */}
      <div className="flex-1 min-h-0 pointer-events-none" />

      {/* CLEAN BOTTOM ROW: Equipped 9-Tier Rank Badge + PR + Car Name (Left) | Garage + Race (Right) */}
      <footer className="relative z-10 pointer-events-none w-full flex items-end justify-between gap-3 shrink-0">
        <div className="relative pointer-events-none flex flex-col gap-1 min-w-0">
          <div className="self-start flex items-center gap-2 bg-[#0b0e14]/78 backdrop-blur-sm border border-white/18 rounded-md px-2 py-1 shadow-lg">
            <CarRankBadge pr={displayPr} showStars size="sm" />
            <span className="h-3 w-px bg-white/20" aria-hidden="true" />
            <span className="text-white font-['Orbitron'] italic font-bold text-[10px] tabular-nums leading-none whitespace-nowrap">
              PR {displayPr}
            </span>
          </div>
          <h1
            className="font-['Orbitron'] italic font-black text-base sm:text-2xl text-white uppercase tracking-[-0.02em] leading-none whitespace-nowrap overflow-visible"
            style={{
              textShadow: '0 2px 6px rgba(0,0,0,0.9), 0 4px 16px rgba(0,0,0,0.55)',
            }}
          >
            {equippedKit.name}
          </h1>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onOpenGarage();
            }}
            style={{ touchAction: 'manipulation' }}
            className="h-10 sm:h-11 px-4 sm:px-6 rounded-xl -skew-x-[10deg] bg-[#141416]/76 backdrop-blur-sm border border-white/28 hover:border-white/65 text-white shadow-xl transition-all hover:brightness-110 active:scale-95 cursor-pointer flex items-center justify-center"
          >
            <span className="skew-x-[10deg] flex items-center gap-1.5 font-['Orbitron'] italic font-black text-[11px] sm:text-sm tracking-[0.04em] uppercase whitespace-nowrap">
              <svg className="w-3.5 h-3.5 text-white/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
              <span>Garage</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('equip');
              onOpenEvents();
            }}
            style={{
              touchAction: 'manipulation',
              boxShadow: '0 8px 24px rgba(249, 115, 22, 0.36)',
            }}
            className="h-10 sm:h-11 px-5 sm:px-8 rounded-xl -skew-x-[10deg] bg-[#fb781e] hover:bg-[#ff8a36] text-[#100f0e] border border-[#ffbb85]/60 shadow-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center"
          >
            <span className="skew-x-[10deg] flex items-center gap-1.5 font-['Orbitron'] italic font-black text-[12px] sm:text-base tracking-[0.04em] uppercase whitespace-nowrap">
              <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6 4.75a1.25 1.25 0 0 1 1.92-.1L18.5 11a1.25 1.25 0 0 1 0 2.08L7.92 19.45A1.25 1.25 0 0 1 6 18.4V4.75z" />
              </svg>
              <span>Race</span>
            </span>
          </button>
        </div>
      </footer>
    </section>
  );
};
