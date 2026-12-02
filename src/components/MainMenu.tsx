import React, { useRef } from 'react';
import {
  BODY_KITS,
  BodyKitSpec,
  DailyStreakState,
  MAP_SPECS,
  MapId,
  RACE_MODES,
  RaceModeId,
} from '../types/game';

interface MainMenuProps {
  coins: number;
  unlockedCount: number;
  claimableMissionsCount: number;
  dailyStreak: DailyStreakState;
  onClaimDailyReward: () => void;
  selectedMapId: MapId;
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
  onStartRace: () => void;
  onOpenEvents: () => void;
  onOpenGarage: () => void;
  onOpenMissions: () => void;
  onOpenSettings: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  coins,
  unlockedCount,
  claimableMissionsCount,
  dailyStreak,
  onClaimDailyReward,
  selectedMapId,
  selectedModeId,
  equippedKit,
  equippedStats,
  driverLevel,
  driverLevelProgressPct,
  totalWins,
  onStartRace,
  onOpenEvents,
  onOpenGarage,
  onOpenMissions,
  onOpenSettings,
}) => {
  const activeMap = MAP_SPECS.find((m) => m.id === selectedMapId) || MAP_SPECS[0];
  const activeMode = RACE_MODES.find((m) => m.id === selectedModeId) || RACE_MODES[0];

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

  const carDisplayName =
    equippedKit.id === 'scion_gt'
      ? "APEX GT-86 'KAIJU'"
      : equippedKit.fullLabel || equippedKit.name;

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
      <header className="relative z-10 pointer-events-none flex items-center justify-between gap-3 w-full shrink-0">
        {/* Top-Left: Compact Slanted CHASE / MASTER Racing Title matching reference proportions */}
        <div className="pointer-events-auto flex flex-col justify-center select-none pl-1">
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

        {/* Top-Right: Skewed Frosted Glass Coins Pill + Settings Gear Button aligned on the same row */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0 pr-0.5">
          {/* Frosted Glass Coins Pill */}
          <div
            className="h-7 sm:h-8 px-2.5 sm:px-3.5 rounded flex items-center gap-1.5 border border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            style={{
              transform: 'skewX(-10deg)',
              background:
                'linear-gradient(135deg, rgba(22, 28, 38, 0.78) 0%, rgba(10, 14, 22, 0.88) 100%)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 6px 16px rgba(0, 0, 0, 0.65)',
            }}
            title="Coins Balance"
          >
            <div
              className="flex items-center gap-1.5"
              style={{ transform: 'skewX(10deg)' }}
            >
              {/* Metallic Coin Emblem */}
              <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-gradient-to-b from-slate-200 via-slate-400 to-slate-600 border border-white/60 flex items-center justify-center shadow-inner shrink-0">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full border border-slate-800/60 bg-amber-300/85" />
              </span>
              <span className="text-[11px] sm:text-xs font-semibold text-slate-200 tracking-wide whitespace-nowrap">
                Coins:{' '}
                <strong className="font-['Orbitron'] font-extrabold text-white tabular-nums">
                  {coins.toLocaleString()}
                </strong>
              </span>
            </div>
          </div>

          {/* Frosted Glass Settings Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-10deg)',
              background:
                'linear-gradient(135deg, rgba(22, 28, 38, 0.78) 0%, rgba(10, 14, 22, 0.88) 100%)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 6px 16px rgba(0, 0, 0, 0.65)',
            }}
            aria-label="Settings"
            title="Settings"
            className="h-7 sm:h-8 px-2.5 sm:px-3 rounded border border-white/20 hover:border-cyan-400/60 text-slate-200 hover:text-white flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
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
              <span className="text-[11px] sm:text-xs font-semibold tracking-wide">
                Settings
              </span>
            </div>
          </button>
        </div>
      </header>

      {/* MIDDLE ROW: Left Stack of 3 Skewed Frosted Glass Cards (Compactly sized so all 3 fit with zero clipping) */}
      <div className="relative z-10 flex-1 min-h-0 flex items-center justify-start py-1">
        <nav
          aria-label="Lobby Navigation"
          className="pointer-events-auto flex flex-col gap-1.5 sm:gap-2 w-[188px] sm:w-[218px] pl-1"
        >
          {/* CARD 1: 1) CAREER / LEVELS (Cyan Strip) */}
          <button
            type="button"
            onClick={onOpenEvents}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-8deg)',
              background:
                'linear-gradient(135deg, rgba(16, 24, 38, 0.76) 0%, rgba(8, 12, 20, 0.86) 100%)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 8px 20px rgba(0, 0, 0, 0.65)',
            }}
            className="group relative w-full rounded border border-white/15 hover:border-cyan-400/60 px-2.5 py-1.5 sm:px-3 sm:py-2 text-left transition-all duration-150 hover:translate-x-1 active:scale-98 cursor-pointer overflow-hidden"
          >
            {/* 4px Glowing Cyan Left Accent Bar */}
            <span
              className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-[#00f2fe]"
              style={{
                boxShadow: '0 0 10px #00f2fe, 0 0 18px rgba(0, 242, 254, 0.72)',
              }}
            />

            <div style={{ transform: 'skewX(8deg)' }} className="pl-1">
              <div className="font-['Orbitron'] font-extrabold text-[10px] sm:text-xs text-white tracking-wider uppercase leading-tight whitespace-nowrap">
                1) CAREER / LEVELS
              </div>

              {/* Progress Bar */}
              <div className="w-full h-1 rounded-full bg-slate-800/90 overflow-hidden mt-1.5 mb-1 border border-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-300"
                  style={{
                    width: `${levelProgress}%`,
                    boxShadow: '0 0 6px rgba(0, 242, 254, 0.8)',
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] font-mono font-bold text-slate-300">
                <span>LVL {levelFormatted} / 50</span>
                <span className="flex items-center gap-1 text-amber-300 tracking-tight">
                  <span>
                    {'★'.repeat(starRating)}
                    <span className="text-slate-600">
                      {'★'.repeat(Math.max(0, 5 - starRating))}
                    </span>
                  </span>
                  <span className="text-slate-300">{starRating} / 5</span>
                </span>
              </div>
            </div>
          </button>

          {/* CARD 2: 2) GARAGE & TUNE (Red-Orange Strip) */}
          <button
            type="button"
            onClick={onOpenGarage}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-8deg)',
              background:
                'linear-gradient(135deg, rgba(20, 22, 34, 0.76) 0%, rgba(10, 12, 20, 0.86) 100%)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 8px 20px rgba(0, 0, 0, 0.65)',
            }}
            className="group relative w-full rounded border border-white/15 hover:border-red-400/60 px-2.5 py-1.5 sm:px-3 sm:py-2 text-left transition-all duration-150 hover:translate-x-1 active:scale-98 cursor-pointer overflow-hidden"
          >
            {/* 4px Glowing Red-Orange Left Accent Bar */}
            <span
              className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-[#ff3b1f]"
              style={{
                boxShadow: '0 0 10px #ff3b1f, 0 0 18px rgba(255, 59, 31, 0.72)',
              }}
            />

            <div style={{ transform: 'skewX(8deg)' }} className="pl-1">
              <div className="font-['Orbitron'] font-extrabold text-[10px] sm:text-xs text-white tracking-wider uppercase leading-tight whitespace-nowrap">
                2) GARAGE &amp; TUNE
              </div>

              <div className="flex items-center justify-between gap-1.5 mt-1">
                <div className="min-w-0">
                  <div className="text-[10px] sm:text-[11px] font-bold text-slate-100 truncate">
                    {carDisplayName}
                  </div>
                  <div className="text-[9px] sm:text-[10px] font-semibold text-slate-400">
                    {unlockedCount}/{BODY_KITS.length} Cars
                  </div>
                </div>

                {/* Compact Engine & Nitrous Icons */}
                <div className="flex items-center gap-1.5 shrink-0 text-slate-300">
                  <div className="flex items-center gap-0.5">
                    <svg
                      className="w-3.5 h-3.5 text-slate-300"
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
                    <span className="text-[8px] text-slate-300 font-semibold">
                      Engine
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5">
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
                    <span className="text-[8px] text-slate-300 font-semibold">
                      Nitrous
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </button>

          {/* CARD 3: 3) MISSIONS & MODES (Emerald Strip + Glowing PULSE Badge) */}
          <button
            type="button"
            onClick={handleMissionsClick}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-8deg)',
              background:
                'linear-gradient(135deg, rgba(16, 26, 34, 0.76) 0%, rgba(8, 14, 20, 0.86) 100%)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 8px 20px rgba(0, 0, 0, 0.65)',
            }}
            className="group relative w-full rounded border border-white/15 hover:border-emerald-400/60 px-2.5 py-1.5 sm:px-3 sm:py-2 text-left transition-all duration-150 hover:translate-x-1 active:scale-98 cursor-pointer overflow-hidden"
          >
            {/* 4px Glowing Emerald Left Accent Bar */}
            <span
              className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-[#10b981]"
              style={{
                boxShadow: '0 0 10px #10b981, 0 0 18px rgba(16, 185, 129, 0.72)',
              }}
            />

            <div
              style={{ transform: 'skewX(8deg)' }}
              className="pl-1 flex items-center justify-between gap-1.5"
            >
              <div className="min-w-0">
                <div className="font-['Orbitron'] font-extrabold text-[10px] sm:text-xs text-white tracking-wider uppercase leading-tight whitespace-nowrap">
                  3) MISSIONS &amp; MODES
                </div>
                <div className="text-[9px] sm:text-[10px] font-bold text-slate-300 uppercase tracking-wider mt-0.5">
                  DAILY CHALLENGES
                </div>
                <div
                  className="text-[9px] sm:text-[10px] font-extrabold text-emerald-400 uppercase tracking-wide mt-0.5"
                  style={{
                    textShadow: '0 0 8px rgba(16, 185, 129, 0.65)',
                  }}
                >
                  {displayRewardCount} REWARD READY
                </div>
              </div>

              {/* Glowing Circular Emerald PULSE Badge */}
              <div
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-emerald-400/80 bg-emerald-950/70 flex items-center justify-center shrink-0 animate-pulse"
                style={{
                  boxShadow:
                    '0 0 12px rgba(16, 185, 129, 0.60), inset 0 0 6px rgba(16, 185, 129, 0.40)',
                }}
              >
                <span className="font-['Orbitron'] font-black text-[7px] tracking-wider text-emerald-200 uppercase">
                  PULSE
                </span>
              </div>
            </div>
          </button>
        </nav>
      </div>

      {/* BOTTOM BAR: Center Skewed Glass Stat Bar (SPEED / NITRO / DRIFT) + Bottom-Right Skewed RACE NOW >>> Button */}
      <footer className="relative z-10 pointer-events-none flex items-end justify-between gap-2 w-full shrink-0 pb-0.5">
        {/* Left spacer to keep the stats bar centered under the car */}
        <div className="hidden md:block w-[160px] lg:w-[190px] shrink-0" />

        {/* Bottom-Center: Sleek Frosted Glass Stat Bar (SPEED | NITRO | DRIFT) */}
        <div
          className="pointer-events-auto px-3 py-1.5 sm:px-5 sm:py-2 rounded border border-white/20 flex items-center gap-3.5 sm:gap-6 mx-auto"
          style={{
            transform: 'skewX(-10deg)',
            background:
              'linear-gradient(135deg, rgba(18, 24, 36, 0.76) 0%, rgba(8, 11, 18, 0.88) 100%)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            boxShadow:
              'inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 8px 22px rgba(0, 0, 0, 0.72)',
          }}
        >
          {/* SPEED */}
          <div
            style={{ transform: 'skewX(10deg)' }}
            className="flex flex-col min-w-[64px] sm:min-w-[88px]"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-['Orbitron'] font-bold text-[9px] sm:text-[10px] text-slate-300 tracking-wider">
                SPEED:
              </span>
              <span className="font-['Orbitron'] font-black text-[10px] sm:text-xs text-white tabular-nums">
                {equippedStats.speed}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-slate-800/95 overflow-hidden mt-1">
              <div
                className="h-full rounded-full bg-gradient-to-r from-slate-200 to-cyan-300"
                style={{ width: `${Math.min(100, equippedStats.speed)}%` }}
              />
            </div>
          </div>

          {/* NITRO */}
          <div
            style={{ transform: 'skewX(10deg)' }}
            className="flex flex-col min-w-[64px] sm:min-w-[88px]"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-['Orbitron'] font-bold text-[9px] sm:text-[10px] text-slate-300 tracking-wider">
                NITRO:
              </span>
              <span className="font-['Orbitron'] font-black text-[10px] sm:text-xs text-white tabular-nums">
                {equippedStats.acceleration}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-slate-800/95 overflow-hidden mt-1">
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
            className="flex flex-col min-w-[64px] sm:min-w-[88px]"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-['Orbitron'] font-bold text-[9px] sm:text-[10px] text-slate-300 tracking-wider">
                DRIFT:
              </span>
              <span className="font-['Orbitron'] font-black text-[10px] sm:text-xs text-white tabular-nums">
                {equippedStats.drift}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-slate-800/95 overflow-hidden mt-1">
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

        {/* Bottom-Right: Clean layout with ONLY minimal track text label + skewed glowing red-dark RACE NOW >>> button (NO map thumbnail card) */}
        <div className="pointer-events-auto flex flex-col items-end gap-1 shrink-0 pr-1">
          <button
            type="button"
            onClick={onOpenEvents}
            style={{ touchAction: 'manipulation' }}
            className="text-[9px] sm:text-[10px] font-['Orbitron'] font-bold tracking-wider uppercase text-slate-300/90 hover:text-cyan-300 transition-colors pr-1.5 cursor-pointer"
            title="Change Active Track"
          >
            {activeMap.name} · {activeMode.shortName}
          </button>

          <button
            type="button"
            onClick={onStartRace}
            style={{
              touchAction: 'manipulation',
              transform: 'skewX(-12deg)',
              background:
                'linear-gradient(95deg, rgba(165, 22, 28, 0.94) 0%, rgba(110, 14, 20, 0.92) 55%, rgba(45, 10, 14, 0.95) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 180, 180, 0.38), 0 0 20px rgba(239, 68, 68, 0.40), 0 8px 22px rgba(0, 0, 0, 0.8)',
            }}
            className="group relative px-5 py-2 sm:px-7 sm:py-2.5 rounded border border-red-400/60 hover:border-red-300 text-white transition-all duration-150 hover:-translate-y-0.5 active:scale-95 cursor-pointer"
          >
            <div
              style={{ transform: 'skewX(12deg)' }}
              className="flex items-center gap-2 whitespace-nowrap"
            >
              <span className="font-['Orbitron'] italic font-black text-sm sm:text-base tracking-wider uppercase text-white drop-shadow">
                RACE NOW
              </span>
              <span className="font-['Orbitron'] font-black text-xs sm:text-sm tracking-tighter text-red-200 group-hover:translate-x-1 transition-transform">
                &gt;&gt;&gt;
              </span>
            </div>

            {/* Small glowing diamond accent on the bottom border matching the reference */}
            <span
              className="absolute -bottom-1 right-7 w-2 h-2 rotate-45 bg-slate-200 border border-white shadow-[0_0_6px_#ffffff]"
              aria-hidden="true"
            />
          </button>
        </div>
      </footer>
    </div>
  );
};
