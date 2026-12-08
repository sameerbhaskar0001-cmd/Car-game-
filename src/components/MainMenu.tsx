import React, { useRef } from 'react';
import {
  AVATAR_EMBLEMS,
  BODY_KITS,
  BodyKitSpec,
  DailyStreakState,
  DriverProfileState,
  MAP_SPECS,
  MapId,
  RACE_MODES,
  RaceModeId,
} from '../types/game';
import { DriverAvatarIcon } from './DriverAvatarIcon';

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
}

export const MainMenu: React.FC<MainMenuProps> = ({
  coins,
  unlockedCount,
  claimableMissionsCount,
  dailyStreak,
  onClaimDailyReward,
  selectedMapId,
  selectedTrackName,
  selectedModeId,
  equippedKit,
  equippedStats,
  driverLevel,
  driverLevelProgressPct,
  totalWins,
  driverProfile,
  nextRewardProgressPct,
  claimableAchievementsCount,
  unreadInboxCount,
  onStartRace,
  onOpenEvents,
  onOpenGarage,
  onOpenMissions,
  onOpenInbox,
  onOpenSettings,
  onOpenProfile,
}) => {
  const activeMap = MAP_SPECS.find((m) => m.id === selectedMapId) || MAP_SPECS[0];
  const activeTrackLabel = selectedTrackName || activeMap.name;
  const activeMode = RACE_MODES.find((m) => m.id === selectedModeId) || RACE_MODES[0];
  const avatarSpec =
    AVATAR_EMBLEMS.find((e) => e.id === driverProfile.avatarId) ?? AVATAR_EMBLEMS[0];
  const clampedRewardPct = Math.max(4, Math.min(100, Math.round(nextRewardProgressPct || 0)));

  // Interactive horizontal touch/mouse drag to rotate the hero car in the Dark Red/Cyan Neon Showroom
  const dragStateRef = useRef<{ active: boolean; lastX: number }>({
    active: false,
    lastX: 0,
  });

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current.active = true;
    dragStateRef.current.lastX = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.lastX;
    dragStateRef.current.lastX = e.clientX;
    if (Math.abs(dx) > 0.2) {
      window.__theRaceEngine?.rotateShowroom?.(dx * 0.011);
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const starRating = Math.min(5, Math.max(3, 3 + Math.floor(totalWins / 3)));
  const levelFormatted = String(Math.min(50, Math.max(1, driverLevel))).padStart(2, '0');
  const levelProgress = Math.max(22, Math.min(100, driverLevelProgressPct || 35));
  const readyRewardCount =
    claimableMissionsCount + (!dailyStreak.claimedToday ? 1 : 0);
  const displayRewardCount = Math.max(1, readyRewardCount);

  const carDisplayName = equippedKit.name;

  const handleMissionsClick = () => {
    if (!dailyStreak.claimedToday) {
      onClaimDailyReward();
    }
    onOpenMissions();
  };

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between select-none font-['Plus_Jakarta_Sans'] overflow-hidden"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.55rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.85rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.85rem, env(safe-area-inset-right))',
      }}
    >
      {/* Interactive Full-Screen Turntable Drag Layer (behind HUD buttons) */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        style={{ touchAction: 'none' }}
        className="fixed inset-0 z-0 pointer-events-auto cursor-grab active:cursor-grabbing"
        aria-label="Drag horizontally to rotate showroom car"
      />

      {/* Subtle edge vignette that preserves the dark Red/Cyan neon showroom bars & floor */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 58% 52%, rgba(4, 6, 11, 0) 46%, rgba(4, 6, 11, 0.62) 100%)',
        }}
      />

      {/* SINGLE-ROW TOP HEADER: Compact Slanted CHASE MASTER Title (Left) | Coins Pill & Settings Button (Right) */}
      <header className="relative z-10 pointer-events-none flex items-center justify-between gap-3 w-full shrink-0 mb-1.5 sm:mb-2">
        {/* Top-Left: Compact Slanted CHASE / MASTER Racing Title matching reference proportions */}
        <div className="pointer-events-auto flex flex-col justify-center select-none pl-4 sm:pl-5">
          <div
            className="font-['Orbitron'] italic font-black text-base sm:text-xl tracking-[0.06em] uppercase leading-[0.88]"
            style={{
              transform: 'skewX(-10deg)',
              background: 'linear-gradient(180deg, #ffffff 0%, #e2e8f0 55%, #94a3b8 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 2px 8px rgba(255, 255, 255, 0.16))',
            }}
          >
            CHASE
          </div>
          <div
            className="font-['Orbitron'] italic font-black text-xs sm:text-sm tracking-[0.12em] uppercase leading-[0.95] mt-0.5"
            style={{
              transform: 'skewX(-10deg)',
              background: 'linear-gradient(180deg, #ff3b3b 0%, #e11d48 58%, #991b1b 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 2px 10px rgba(239, 68, 68, 0.42))',
            }}
          >
            MASTER
          </div>
        </div>

        {/* Top-Center: Compact, Balanced Dark-Glass Driver Pill with Avatar, Driver Name & Bottom Cyan-to-Gold Progress Bar */}
        <div className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 z-20">
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Open Driver Profile"
            title="Driver Profile & Achievements"
            style={{
              touchAction: 'manipulation',
              background:
                'linear-gradient(135deg, rgba(14, 21, 34, 0.92) 0%, rgba(7, 11, 20, 0.96) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 6px 18px rgba(0, 0, 0, 0.75)',
            }}
            className="relative overflow-hidden h-8 sm:h-9 pl-1.5 pr-3 rounded-full border border-white/25 hover:border-[#22D3EE]/80 inline-flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer group"
          >
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center border border-[#22D3EE]/40 shrink-0 shadow-inner"
              style={{ backgroundColor: avatarSpec.bgHex }}
            >
              <DriverAvatarIcon avatarId={driverProfile.avatarId} size={14} />
            </span>

            <span
              className="text-[11px] sm:text-xs font-black uppercase tracking-[0.1em] text-white group-hover:text-[#22D3EE] transition-colors whitespace-nowrap leading-none"
              style={{ fontFamily: "'Orbitron', sans-serif" }}
            >
              {driverProfile.driverName || 'RACER'}
            </span>

            {claimableAchievementsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#FACC15] text-slate-950 text-[10px] font-black tabular-nums leading-none shadow-[0_0_10px_rgba(250,204,21,0.6)]">
                {claimableAchievementsCount}
              </span>
            )}

            {/* Slim Cyan-to-Gold Progress Bar along bottom edge */}
            <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-slate-800/90">
              <span
                className="block h-full bg-gradient-to-r from-[#22D3EE] to-[#FACC15] transition-all duration-300"
                style={{ width: `${Math.max(18, clampedRewardPct)}%` }}
              />
            </span>
          </button>
        </div>

        {/* Top-Right: Skewed Dark Glass Coins Pill + Settings Gear Button (with Inbox stacked cleanly below Settings) */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0 pr-0.5">
          {/* Dark Glass Coins Pill */}
          <div
            className="h-7 sm:h-7.5 px-2.5 sm:px-3 rounded flex items-center gap-1.5 border border-white/20"
            style={{
              transform: 'skewX(-10deg)',
              background:
                'linear-gradient(135deg, rgba(16, 22, 32, 0.82) 0%, rgba(8, 11, 18, 0.90) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 6px 16px rgba(0, 0, 0, 0.72)',
            }}
            title="Coins Balance"
          >
            <div
              className="flex items-center gap-1.5"
              style={{ transform: 'skewX(10deg)' }}
            >
              {/* Metallic Coin Emblem */}
              <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-b from-slate-200 via-slate-400 to-slate-600 border border-white/60 flex items-center justify-center shadow-inner shrink-0">
                <span className="w-1.5 h-1.5 rounded-full border border-slate-800/60 bg-amber-300/85" />
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-slate-200 tracking-wide whitespace-nowrap">
                Coins:{' '}
                <strong className="font-['Orbitron'] font-extrabold text-white tabular-nums">
                  {coins.toLocaleString()}
                </strong>
              </span>
            </div>
          </div>

          {/* Settings Button with Rival Inbox anchored directly underneath */}
          <div className="relative flex flex-col items-end">
            {/* Dark Glass Settings Button */}
            <button
              type="button"
              onClick={onOpenSettings}
              style={{
                touchAction: 'manipulation',
                transform: 'skewX(-10deg)',
                background:
                  'linear-gradient(135deg, rgba(16, 22, 32, 0.82) 0%, rgba(8, 11, 18, 0.90) 100%)',
                boxShadow:
                  'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 6px 16px rgba(0, 0, 0, 0.72)',
              }}
              aria-label="Settings"
              title="Settings"
              className="h-7 sm:h-7.5 px-2.5 sm:px-3 rounded border border-white/20 hover:border-cyan-400/60 text-slate-200 hover:text-white flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            >
              <div
                className="flex items-center gap-1.5"
                style={{ transform: 'skewX(10deg)' }}
              >
                <svg
                  className="w-3.5 h-3.5 text-slate-300 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span className="text-[10px] sm:text-[11px] font-semibold tracking-wide">
                  Settings
                </span>
              </div>
            </button>

            {/* Dark Glass Rival Inbox / Messages Button directly below Settings */}
            <button
              type="button"
              onClick={onOpenInbox}
              style={{
                touchAction: 'manipulation',
                transform: 'skewX(-10deg)',
                background:
                  'linear-gradient(135deg, rgba(16, 22, 32, 0.86) 0%, rgba(8, 11, 18, 0.94) 100%)',
                boxShadow:
                  unreadInboxCount > 0
                    ? 'inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 0 16px rgba(56, 189, 248, 0.35), 0 6px 16px rgba(0, 0, 0, 0.72)'
                    : 'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 6px 16px rgba(0, 0, 0, 0.72)',
              }}
              aria-label="Open Rival Inbox Messages"
              title="Rival Inbox Messages"
              className={`absolute right-0 top-full mt-2 h-7 sm:h-7.5 px-2.5 sm:px-3 rounded border flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                unreadInboxCount > 0
                  ? 'border-cyan-400/75 text-white hover:border-cyan-300'
                  : 'border-white/20 text-slate-200 hover:border-cyan-400/60 hover:text-white'
              }`}
            >
              <div
                className="flex items-center gap-1.5"
                style={{ transform: 'skewX(10deg)' }}
              >
                <svg
                  className={`w-3.5 h-3.5 shrink-0 ${
                    unreadInboxCount > 0 ? 'text-cyan-300' : 'text-slate-300'
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
                <span className="text-[10px] sm:text-[11px] font-semibold tracking-wide whitespace-nowrap">
                  Inbox
                </span>
                {unreadInboxCount > 0 && (
                  <span className="min-w-[16px] h-4 px-1 rounded-full bg-cyan-400 text-slate-950 font-['Orbitron'] font-black text-[9px] tabular-nums flex items-center justify-center leading-none shadow-[0_0_10px_rgba(34,211,238,0.8)]">
                    {unreadInboxCount}
                  </span>
                )}
              </div>
            </button>
          </div>
        </div>
      </header>

      {/* MIDDLE ROW: Compact Left Stack of 3 Skewed Translucent Dark Glass Cards with clean top breathing room & left-edge drawer clearance */}
      <div className="relative z-10 flex-1 min-h-0 flex items-start justify-start pt-3 sm:pt-4 pb-1 pl-4 sm:pl-5">
        <nav
          aria-label="Lobby Navigation"
          className="pointer-events-auto flex flex-col gap-1.5 w-[176px] sm:w-[200px]"
        >
          {/* CARD 1: 1) CAREER / LEVELS (Cyan Strip) */}
          <button
            type="button"
            onClick={onOpenEvents}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-10deg)',
              background:
                'linear-gradient(180deg, rgba(20, 32, 46, 0.78) 0%, rgba(8, 12, 20, 0.88) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 8px 18px rgba(0, 0, 0, 0.72)',
            }}
            className="group relative w-full rounded border border-white/15 hover:border-cyan-400/60 px-2.5 py-1 sm:py-1.5 text-left transition-all duration-150 hover:translate-x-1 active:scale-98 cursor-pointer overflow-hidden"
          >
            {/* Glowing Cyan Left Accent Bar */}
            <span
              className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-[#00f2fe]"
              style={{
                boxShadow: '0 0 10px #00f2fe, 0 0 16px rgba(0, 242, 254, 0.75)',
              }}
            />

            <div style={{ transform: 'skewX(10deg)' }} className="pl-1">
              <div className="font-['Orbitron'] font-extrabold text-[9.5px] sm:text-[11px] text-white tracking-wider uppercase leading-tight whitespace-nowrap">
                1) CAREER / LEVELS
              </div>

              {/* Progress Bar */}
              <div className="w-full h-1 rounded-full bg-slate-800/90 overflow-hidden mt-1 mb-0.5 border border-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-300"
                  style={{
                    width: `${levelProgress}%`,
                    boxShadow: '0 0 6px rgba(0, 242, 254, 0.8)',
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] font-mono font-bold text-cyan-300">
                <span>LVL {levelFormatted} / 50</span>
                <span className="flex items-center gap-1 text-cyan-300 tracking-tight">
                  <span>
                    {'★'.repeat(starRating)}
                    <span className="text-slate-600">
                      {'★'.repeat(Math.max(0, 5 - starRating))}
                    </span>
                  </span>
                  <span className="text-slate-200">{starRating} / 5</span>
                </span>
              </div>
            </div>
          </button>

          {/* CARD 2: 2) GARAGE & TUNE (Red-Orange Top Band + Full Car Name + Bottom Engine/Nitrous Row) */}
          <button
            type="button"
            onClick={onOpenGarage}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-10deg)',
              background:
                'linear-gradient(180deg, rgba(110, 32, 26, 0.72) 0%, rgba(18, 16, 24, 0.86) 44%, rgba(8, 10, 16, 0.90) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 8px 18px rgba(0, 0, 0, 0.72)',
            }}
            className="group relative w-full rounded border border-white/15 hover:border-red-400/60 px-2.5 py-1 sm:py-1.5 text-left transition-all duration-150 hover:translate-x-1 active:scale-98 cursor-pointer overflow-hidden"
          >
            {/* Glowing Red-Orange Left Accent Bar */}
            <span
              className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-[#ff3b1f]"
              style={{
                boxShadow: '0 0 10px #ff3b1f, 0 0 16px rgba(255, 59, 31, 0.75)',
              }}
            />

            <div style={{ transform: 'skewX(10deg)' }} className="pl-1">
              <div className="font-['Orbitron'] font-extrabold text-[9.5px] sm:text-[11px] text-white tracking-wider uppercase leading-tight whitespace-nowrap">
                2) GARAGE &amp; TUNE
              </div>

              <div className="mt-0.5">
                <div className="text-[9.5px] sm:text-[10.5px] font-extrabold text-white tracking-wide whitespace-nowrap">
                  {carDisplayName}
                </div>
                <div className="text-[8.5px] sm:text-[9.5px] font-semibold text-slate-300 leading-tight">
                  {unlockedCount}/{BODY_KITS.length} Cars
                </div>
              </div>

              {/* Engine & Nitrous Row below Car Title (matching reference 24338) */}
              <div className="flex items-center gap-3 mt-1 text-slate-200">
                <div className="flex items-center gap-1">
                  <svg
                    className="w-3.5 h-3.5 text-slate-200"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M7 10h10l2 3v5H5v-5l2-3z" />
                    <path d="M10 7h4v3h-4z" />
                  </svg>
                  <span className="text-[8.5px] sm:text-[9px] text-slate-200 font-semibold">
                    Engine
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <svg
                    className="w-3.5 h-3.5 text-cyan-300"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="8" y="6" width="8" height="14" rx="2" />
                    <path d="M10 3h4v3h-4z" />
                  </svg>
                  <span className="text-[8.5px] sm:text-[9px] text-slate-200 font-semibold">
                    Nitrous
                  </span>
                </div>
              </div>
            </div>
          </button>

          {/* CARD 3: 3) MISSIONS & MODES (Emerald Top Band + Glowing PULSE Badge) */}
          <button
            type="button"
            onClick={handleMissionsClick}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-10deg)',
              background:
                'linear-gradient(180deg, rgba(16, 82, 68, 0.70) 0%, rgba(12, 22, 26, 0.86) 44%, rgba(7, 11, 16, 0.90) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 8px 18px rgba(0, 0, 0, 0.72)',
            }}
            className="group relative w-full rounded border border-white/15 hover:border-emerald-400/60 px-2.5 py-1.5 text-left transition-all duration-150 hover:translate-x-1 active:scale-98 cursor-pointer overflow-hidden"
          >
            {/* Glowing Emerald Left Accent Bar */}
            <span
              className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-[#10b981]"
              style={{
                boxShadow: '0 0 10px #10b981, 0 0 16px rgba(16, 185, 129, 0.75)',
              }}
            />

            <div
              style={{ transform: 'skewX(10deg)' }}
              className="pl-1 flex items-center justify-between gap-1"
            >
              <div className="min-w-0">
                <div className="font-['Orbitron'] font-extrabold text-[9.5px] sm:text-[11px] text-white tracking-wider uppercase leading-tight whitespace-nowrap">
                  3) MISSIONS &amp; MODES
                </div>
                <div className="text-[8.5px] sm:text-[9.5px] font-bold text-slate-200 uppercase tracking-wider mt-1">
                  DAILY CHALLENGES
                </div>
                <div
                  className="text-[8.5px] sm:text-[9.5px] font-extrabold text-emerald-400 uppercase tracking-wide mt-0.5"
                  style={{
                    textShadow: '0 0 8px rgba(16, 185, 129, 0.65)',
                  }}
                >
                  {displayRewardCount} REWARD READY
                </div>
              </div>

              {/* Glowing Circular Emerald PULSE Badge */}
              <div
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-emerald-400/80 bg-emerald-950/75 flex items-center justify-center shrink-0"
                style={{
                  boxShadow:
                    '0 0 12px rgba(16, 185, 129, 0.58), inset 0 0 6px rgba(16, 185, 129, 0.38)',
                }}
              >
                <span className="font-['Orbitron'] font-black text-[6.5px] tracking-wider text-emerald-200 uppercase">
                  PULSE
                </span>
              </div>
            </div>
          </button>
        </nav>
      </div>

      {/* BOTTOM BAR: Center Skewed Glass Stat Bar (SPEED / NITRO / DRIFT) + Bottom-Right Track Preview Card & RACE NOW >>> Button */}
      <footer className="relative z-10 pointer-events-none flex items-end justify-between gap-2 w-full shrink-0 pb-0.5">
        {/* Left spacer to keep the stats bar centered under the car */}
        <div className="hidden md:block w-[150px] lg:w-[175px] shrink-0" />

        {/* Bottom-Center: Compact Skewed Dark Glass Stat Bar (SPEED | NITRO | DRIFT) */}
        <div
          className="pointer-events-auto px-3 py-1 sm:px-4 sm:py-1.5 rounded border border-white/20 flex items-center gap-3 sm:gap-5 mx-auto"
          style={{
            transform: 'skewX(-10deg)',
            background:
              'linear-gradient(135deg, rgba(15, 20, 30, 0.78) 0%, rgba(7, 10, 16, 0.90) 100%)',
            boxShadow:
              'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 8px 20px rgba(0, 0, 0, 0.76)',
          }}
        >
          {/* SPEED */}
          <div
            style={{ transform: 'skewX(10deg)' }}
            className="flex flex-col min-w-[58px] sm:min-w-[78px]"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-['Orbitron'] font-bold text-[8.5px] sm:text-[9.5px] text-slate-300 tracking-wider">
                SPEED:
              </span>
              <span className="font-['Orbitron'] font-black text-[9.5px] sm:text-[11px] text-white tabular-nums">
                {equippedStats.speed}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-slate-800/95 overflow-hidden mt-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-slate-200 to-cyan-300"
                style={{ width: `${Math.min(100, equippedStats.speed)}%` }}
              />
            </div>
          </div>

          {/* NITRO */}
          <div
            style={{ transform: 'skewX(10deg)' }}
            className="flex flex-col min-w-[58px] sm:min-w-[78px]"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-['Orbitron'] font-bold text-[8.5px] sm:text-[9.5px] text-slate-300 tracking-wider">
                NITRO:
              </span>
              <span className="font-['Orbitron'] font-black text-[9.5px] sm:text-[11px] text-white tabular-nums">
                {equippedStats.acceleration}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-slate-800/95 overflow-hidden mt-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-300"
                style={{
                  width: `${Math.min(100, equippedStats.acceleration)}%`,
                  boxShadow: '0 0 6px rgba(0, 242, 254, 0.65)',
                }}
              />
            </div>
          </div>

          {/* DRIFT */}
          <div
            style={{ transform: 'skewX(10deg)' }}
            className="flex flex-col min-w-[58px] sm:min-w-[78px]"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-['Orbitron'] font-bold text-[8.5px] sm:text-[9.5px] text-slate-300 tracking-wider">
                DRIFT:
              </span>
              <span className="font-['Orbitron'] font-black text-[9.5px] sm:text-[11px] text-white tabular-nums">
                {equippedStats.drift}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-slate-800/95 overflow-hidden mt-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-emerald-300"
                style={{
                  width: `${Math.min(100, equippedStats.drift)}%`,
                  boxShadow: '0 0 6px rgba(56, 189, 248, 0.65)',
                }}
              />
            </div>
          </div>
        </div>

        {/* Bottom-Right: Skewed Track Preview Card + Skewed Glowing Red-Dark RACE NOW >>> Button matching reference 24338 */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5 shrink-0 pr-1">
          {/* Compact Skewed Track Thumbnail Card */}
          <button
            type="button"
            onClick={onOpenEvents}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-10deg)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 8px 20px rgba(0, 0, 0, 0.85)',
            }}
            className="group relative w-[134px] sm:w-[158px] h-[52px] sm:h-[62px] rounded border border-white/20 hover:border-cyan-400/70 overflow-hidden transition-all duration-150 hover:-translate-y-0.5 cursor-pointer bg-slate-950"
            title="Select Track & Mode"
          >
            <img
              src={activeMap.previewImage}
              alt={activeTrackLabel}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(4, 6, 12, 0.10) 0%, rgba(4, 6, 12, 0.88) 100%)',
              }}
            />
            <div
              style={{ transform: 'skewX(10deg)' }}
              className="relative z-10 w-full h-full flex flex-col justify-end px-2 pb-1 text-left"
            >
              <span className="font-['Orbitron'] italic font-extrabold text-[8.5px] sm:text-[9.5px] tracking-wider uppercase text-white drop-shadow truncate">
                {activeTrackLabel}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onStartRace}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-12deg)',
              background:
                'linear-gradient(95deg, rgba(155, 22, 30, 0.94) 0%, rgba(95, 14, 20, 0.92) 55%, rgba(35, 8, 12, 0.96) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 180, 180, 0.40), 0 0 20px rgba(239, 68, 68, 0.42), 0 8px 22px rgba(0, 0, 0, 0.82)',
            }}
            className="group relative px-4 py-1.5 sm:px-6 sm:py-2 rounded border border-red-400/65 hover:border-red-300 text-white transition-all duration-150 hover:-translate-y-0.5 active:scale-95 cursor-pointer"
          >
            <div
              style={{ transform: 'skewX(12deg)' }}
              className="flex items-center gap-2 whitespace-nowrap"
            >
              <span className="font-['Orbitron'] italic font-black text-xs sm:text-sm tracking-wider uppercase text-white drop-shadow">
                RACE NOW
              </span>
              <span className="font-['Orbitron'] font-black text-xs sm:text-sm tracking-tighter text-red-200 group-hover:translate-x-1 transition-transform">
                &gt;&gt;&gt;
              </span>
            </div>

            {/* Small glowing diamond accent on the bottom border matching the reference */}
            <span
              className="absolute -bottom-1 right-6 w-2 h-2 rotate-45 bg-slate-200 border border-white shadow-[0_0_6px_#ffffff]"
              aria-hidden="true"
            />
          </button>
        </div>
      </footer>
    </div>
  );
};
