import React, { useEffect, useRef, useState } from 'react';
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
  onSetLobbyPreset?: (preset: 'day' | 'sunset' | 'night') => void;
}

const LIGHTING_OPTIONS: { id: 'day' | 'sunset' | 'night'; label: string }[] = [
  { id: 'day', label: 'DAY' },
  { id: 'sunset', label: 'SUNSET' },
  { id: 'night', label: 'NIGHT' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  coins,
  claimableMissionsCount,
  claimableAchievementsCount,
  unreadInboxCount,
  equippedKit,
  equippedStats,
  equippedPr,
  driverLevel,
  driverProfile,
  onOpenEvents,
  onOpenGarage,
  onOpenMissions,
  onOpenInbox,
  onOpenSettings,
  onOpenProfile,
  lobbyPreset = 'sunset',
  onCycleLobbyPreset,
  onSetLobbyPreset,
}) => {
  void equippedStats;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  const displayPr =
    typeof equippedPr === 'number' && Number.isFinite(equippedPr)
      ? Math.round(equippedPr)
      : calculateCarPR(equippedKit);

  const driverName = (driverProfile?.name || 'SAM').trim().toUpperCase().slice(0, 12) || 'SAM';
  const totalNotifs = claimableMissionsCount + claimableAchievementsCount + unreadInboxCount;

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const handleSelectPreset = (preset: 'day' | 'sunset' | 'night') => {
    window.__theRaceEngine?.playUiClick?.('click');
    if (onSetLobbyPreset) {
      onSetLobbyPreset(preset);
    } else if (preset !== lobbyPreset) {
      window.__theRaceEngine?.setLobbyPreset?.(preset);
      onCycleLobbyPreset?.();
    }
  };

  return (
    <section
      aria-label="Lobby"
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between select-none font-['Plus_Jakarta_Sans'] overflow-hidden"
      style={{
        paddingTop: 'max(0.7rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.95rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.95rem, env(safe-area-inset-right))',
      }}
    >
      {/* Subtle corner scrims so text stays razor-sharp against Day / Sunset / Night sky openings */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-[5] w-[360px] max-w-[75vw] h-[132px]"
        style={{
          background:
            'radial-gradient(ellipse at top left, rgba(10, 13, 18, 0.72) 0%, rgba(10, 13, 18, 0.28) 50%, rgba(10, 13, 18, 0) 80%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 left-0 right-0 z-[5] h-[112px]"
        style={{
          background:
            'linear-gradient(to top, rgba(10, 13, 18, 0.80) 0%, rgba(10, 13, 18, 0.26) 55%, rgba(10, 13, 18, 0) 100%)',
        }}
      />

      {/* TOP BAR — Left: CHASE MASTER + non-clickable SAM badge | Right: Coins + Hamburger Menu */}
      <header className="relative z-20 pointer-events-none w-full flex items-start justify-between gap-2 shrink-0">
        {/* Top-Left: Wordmark + Non-Clickable Driver Card */}
        <div className="pointer-events-none flex flex-col items-start gap-1.5 min-w-0">
          <div
            className="flex flex-col leading-[0.86] -skew-x-[12deg] select-none shrink-0"
            style={{
              filter: 'drop-shadow(0 2px 0 #c2410c) drop-shadow(0 4px 12px rgba(0,0,0,0.92))',
            }}
          >
            <span
              className="font-['Orbitron'] font-black text-[19px] sm:text-[26px] tracking-[0.03em] uppercase bg-clip-text text-transparent"
              style={{
                backgroundImage: 'linear-gradient(180deg, #ffffff 0%, #e2e8f0 48%, #94a3b8 54%, #f8fafc 100%)',
                WebkitBackgroundClip: 'text',
              }}
            >
              CHASE
            </span>
            <span
              className="font-['Orbitron'] font-black text-[19px] sm:text-[26px] tracking-[0.03em] uppercase bg-clip-text text-transparent"
              style={{
                backgroundImage: 'linear-gradient(180deg, #ffffff 0%, #e2e8f0 48%, #ff9d52 100%)',
                WebkitBackgroundClip: 'text',
              }}
            >
              MASTER
            </span>
          </div>

          {/* Static, NON-CLICKABLE driver badge (strictly decorative per user spec) */}
          <div
            aria-label={`Driver ${driverName}, Level ${driverLevel}`}
            className="pointer-events-none flex items-center gap-1.5 rounded-full bg-[#0A0D12]/82 backdrop-blur-sm border border-[#E2E8F0]/18 pl-1 pr-2 py-0.5 shadow-lg"
          >
            <span
              aria-hidden="true"
              className="w-5 h-5 rounded-full bg-[#141923] border border-[#E2E8F0]/30 flex items-center justify-center text-[#E2E8F0] shrink-0"
            >
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2.25c-4.4 0-8 2.24-8 5v.75h16v-.75c0-2.76-3.6-5-8-5z" />
              </svg>
            </span>
            <span className="font-['Orbitron'] font-extrabold text-[10px] tracking-[0.06em] text-[#FFFFFF] whitespace-nowrap">
              {driverName}
            </span>
            <span className="px-1.5 py-[1px] rounded bg-[#FF6B00] text-[#0A0D12] font-['Orbitron'] font-black text-[8.5px] tracking-[0.04em] leading-tight whitespace-nowrap">
              LV. {driverLevel}
            </span>
          </div>
        </div>

        {/* Top-Right: Coins Pill + Hamburger Menu (Profile, Settings, Lighting, Missions, Inbox) */}
        <div ref={menuWrapRef} className="pointer-events-auto relative flex items-center gap-2 shrink-0">
          <div
            className="h-9 px-3 rounded-lg bg-[#0A0D12]/84 backdrop-blur-sm border border-[#E2E8F0]/22 flex items-center gap-1.5 shadow-lg shrink-0"
            title="Coins Balance"
          >
            <span
              className="w-4 h-4 rounded-full bg-[#FF6B00] text-[#0A0D12] font-black text-[9px] flex items-center justify-center leading-none shrink-0"
              aria-hidden="true"
            >
              C
            </span>
            <span className="font-['Orbitron'] font-extrabold text-[12px] sm:text-[13px] text-[#FFFFFF] tabular-nums whitespace-nowrap">
              {coins.toLocaleString()}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              setMenuOpen((prev) => !prev);
            }}
            aria-label="Open Lobby Menu"
            aria-expanded={menuOpen}
            style={{ touchAction: 'manipulation' }}
            className={`relative w-9 h-9 rounded-lg backdrop-blur-sm border flex items-center justify-center transition-all active:scale-95 cursor-pointer shadow-lg shrink-0 ${
              menuOpen
                ? 'bg-[#141923] border-[#FF6B00] text-[#FF6B00]'
                : 'bg-[#0A0D12]/84 border-[#E2E8F0]/22 hover:border-[#E2E8F0]/55 text-[#FFFFFF]'
            }`}
          >
            <svg className="w-4.5 h-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? (
                <>
                  <path d="M6 6l12 12" />
                  <path d="M18 6L6 18" />
                </>
              ) : (
                <>
                  <path d="M4 7h16" />
                  <path d="M4 12h16" />
                  <path d="M4 17h16" />
                </>
              )}
            </svg>
            {!menuOpen && totalNotifs > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#FF6B00] ring-2 ring-[#0A0D12]"
              />
            )}
          </button>

          {/* Hamburger Dropdown */}
          {menuOpen && (
            <div
              role="menu"
              aria-label="Lobby Menu"
              className="absolute top-11 right-0 w-[212px] rounded-xl bg-[#0A0D12]/95 backdrop-blur-md border border-[#E2E8F0]/20 shadow-2xl p-2 flex flex-col gap-1 z-30"
            >
              {/* Lighting Preset Selector (Day / Sunset / Night) */}
              <div className="px-2 pt-1 pb-1.5 border-b border-[#E2E8F0]/12">
                <div className="text-[8.5px] font-['Orbitron'] font-bold tracking-[0.1em] uppercase text-[#E2E8F0]/60 mb-1.5">
                  Hangar Lighting
                </div>
                <div className="grid grid-cols-3 gap-1 bg-[#141923] p-0.5 rounded-lg border border-[#E2E8F0]/12">
                  {LIGHTING_OPTIONS.map((opt) => {
                    const active = lobbyPreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectPreset(opt.id)}
                        style={{ touchAction: 'manipulation' }}
                        className={`py-1 rounded-md font-['Orbitron'] font-bold text-[8.5px] tracking-[0.06em] cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#FF6B00] text-[#0A0D12]'
                            : 'text-[#E2E8F0]/75 hover:text-[#FFFFFF]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setMenuOpen(false);
                  onOpenProfile();
                }}
                style={{ touchAction: 'manipulation' }}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-[#141923] text-left flex items-center justify-between text-[#FFFFFF] text-[11px] font-['Orbitron'] font-bold tracking-[0.05em] uppercase cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-[#E2E8F0]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                  Profile
                </span>
                <span className="text-[9px] text-[#E2E8F0]/55">{driverName}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setMenuOpen(false);
                  onOpenMissions();
                }}
                style={{ touchAction: 'manipulation' }}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-[#141923] text-left flex items-center justify-between text-[#FFFFFF] text-[11px] font-['Orbitron'] font-bold tracking-[0.05em] uppercase cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-[#E2E8F0]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="4" />
                    <circle cx="12" cy="12" r="1" fill="currentColor" />
                  </svg>
                  Missions
                </span>
                {claimableMissionsCount + claimableAchievementsCount > 0 && (
                  <span className="px-1.5 py-[1px] rounded bg-[#FF6B00] text-[#0A0D12] text-[8.5px] font-black tabular-nums">
                    {claimableMissionsCount + claimableAchievementsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setMenuOpen(false);
                  onOpenInbox();
                }}
                style={{ touchAction: 'manipulation' }}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-[#141923] text-left flex items-center justify-between text-[#FFFFFF] text-[11px] font-['Orbitron'] font-bold tracking-[0.05em] uppercase cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-[#E2E8F0]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="M3 7l9 6 9-6" />
                  </svg>
                  Inbox
                </span>
                {unreadInboxCount > 0 && (
                  <span className="px-1.5 py-[1px] rounded bg-[#FF6B00] text-[#0A0D12] text-[8.5px] font-black tabular-nums">
                    {unreadInboxCount}
                  </span>
                )}
              </button>

              <div className="h-px bg-[#E2E8F0]/12 my-0.5" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                style={{ touchAction: 'manipulation' }}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-[#141923] text-left flex items-center gap-2 text-[#FFFFFF] text-[11px] font-['Orbitron'] font-bold tracking-[0.05em] uppercase cursor-pointer transition-colors"
              >
                <svg className="w-3.5 h-3.5 text-[#E2E8F0]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                Settings
              </button>
            </div>
          )}
        </div>
      </header>

      {/* UNOBSTRUCTED 3-CAR PIT-HANGAR STAGE (ZERO bottom car strip, ZERO drag-spin) */}
      <div className="flex-1 min-h-0 pointer-events-none" />

      {/* BOTTOM BAR — Left: Mission Chip (if claimable) + Equipped Rank/PR/Name | Right: GARAGE + RACE -> */}
      <footer className="relative z-10 pointer-events-none w-full flex items-end justify-between gap-3 shrink-0">
        <div className="flex flex-col items-start gap-1.5 min-w-0">
          {claimableMissionsCount > 0 && (
            <button
              type="button"
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('click');
                onOpenMissions();
              }}
              style={{ touchAction: 'manipulation' }}
              className="pointer-events-auto flex items-center gap-1.5 rounded-md bg-[#0A0D12]/84 border border-[#FF6B00]/55 px-2.5 py-1 shadow-lg cursor-pointer hover:border-[#FF6B00] transition-colors"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B00]" aria-hidden="true" />
              <span className="font-['Orbitron'] font-bold text-[8.5px] sm:text-[9px] tracking-[0.06em] uppercase text-[#E2E8F0] whitespace-nowrap">
                {claimableMissionsCount} Mission{claimableMissionsCount > 1 ? 's' : ''} Ready
              </span>
              <span className="font-['Orbitron'] font-black text-[8.5px] sm:text-[9px] tracking-[0.06em] uppercase text-[#FF6B00] whitespace-nowrap">
                Claim →
              </span>
            </button>
          )}

          <div className="pointer-events-none flex items-center gap-2 bg-[#0A0D12]/84 backdrop-blur-sm border border-[#E2E8F0]/18 rounded-md px-2 py-1 shadow-lg">
            <CarRankBadge pr={displayPr} showStars size="sm" />
            <span className="h-3 w-px bg-[#E2E8F0]/22" aria-hidden="true" />
            <span className="text-[#FFFFFF] font-['Orbitron'] font-bold text-[10px] tabular-nums leading-none whitespace-nowrap">
              PR {displayPr}
            </span>
          </div>

          <h1
            className="pointer-events-none font-['Orbitron'] italic font-black text-base sm:text-2xl text-[#FFFFFF] uppercase tracking-[-0.02em] leading-none whitespace-nowrap"
            style={{ textShadow: '0 2px 10px rgba(0,0,0,0.92)' }}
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
            className="h-10 sm:h-11 px-4 sm:px-6 rounded-lg -skew-x-[10deg] bg-[#141923]/88 backdrop-blur-sm border border-[#E2E8F0]/30 hover:border-[#FFFFFF] text-[#FFFFFF] shadow-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center"
          >
            <span className="skew-x-[10deg] font-['Orbitron'] font-black text-[11px] sm:text-[13px] tracking-[0.06em] uppercase whitespace-nowrap">
              Garage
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
              boxShadow: '0 8px 24px rgba(255, 107, 0, 0.36)',
            }}
            className="h-10 sm:h-11 px-5 sm:px-8 rounded-lg -skew-x-[10deg] bg-[#FF6B00] hover:brightness-110 text-[#FFFFFF] border border-[#FFFFFF]/35 shadow-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center"
          >
            <span className="skew-x-[10deg] flex items-center gap-1.5 font-['Orbitron'] font-black text-[12px] sm:text-[14px] tracking-[0.06em] uppercase whitespace-nowrap">
              <span>Race</span>
              <span aria-hidden="true">→</span>
            </span>
          </button>
        </div>
      </footer>
    </section>
  );
};
