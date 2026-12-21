import React, { useRef } from 'react';
import {
  AVATAR_EMBLEMS,
  BodyKitSpec,
  DailyStreakState,
  DriverProfileState,
  MapId,
  RaceModeId,
  RivalId,
} from '../types/game';
import { DriverAvatarIcon } from './DriverAvatarIcon';
import { BossBadgeIcon } from './BossBadgeIcon';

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
  isNightMode?: boolean;
  onToggleNightMode?: () => void;
  lobbyPreset?: 'day' | 'sunset' | 'night';
  onCycleLobbyPreset?: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  coins,
  driverProfile,
  claimableAchievementsCount,
  unreadInboxCount,
  onOpenEvents,
  onOpenGarage,
  onOpenInbox,
  onOpenSettings,
  onOpenProfile,
  isNightMode = false,
  onToggleNightMode,
  lobbyPreset = 'sunset',
  onCycleLobbyPreset,
}) => {
  const avatarSpec =
    AVATAR_EMBLEMS.find((e) => e.id === driverProfile.avatarId) ?? AVATAR_EMBLEMS[0];

  const bossBadgesMap = driverProfile.rivalBossBadges;
  const equippedBossBadgeId: RivalId | null =
    driverProfile.equippedBossBadgeId &&
    bossBadgesMap &&
    bossBadgesMap[driverProfile.equippedBossBadgeId] === 'unlocked'
      ? driverProfile.equippedBossBadgeId
      : null;

  // Interactive horizontal touch/mouse drag to rotate the hero car & turntable in the Showroom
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
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between select-none font-['Plus_Jakarta_Sans'] overflow-hidden"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.8rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.8rem, env(safe-area-inset-right))',
      }}
    >
      {/* Interactive Full-Screen Turntable Drag Layer (behind HUD controls) */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        style={{ touchAction: 'none' }}
        className="fixed inset-0 z-0 pointer-events-auto cursor-grab active:cursor-grabbing"
        aria-label="Drag horizontally to rotate showroom car"
      />

      {/* SLEEK MONOCHROME OBSIDIAN TOP BAR (Zero backdrop-blur GPU stall) */}
      <header className="relative z-10 pointer-events-none w-full max-w-4xl mx-auto shrink-0">
        <div
          className="pointer-events-auto w-full h-9 rounded-xl px-2 sm:px-2.5 flex items-center justify-between gap-1.5 sm:gap-2.5"
          style={{
            background: 'rgba(8, 8, 10, 0.90)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            boxShadow: '0 8px 22px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.10)',
          }}
        >
          {/* Left: High-Contrast B&W CHASE MASTER Emblem + Driver Profile Chip */}
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="flex items-center gap-1.5 select-none pl-0.5 shrink-0"
              style={{ transform: 'skewX(-10deg)' }}
            >
              <span className="w-[3px] h-3.5 rounded-[1px] bg-gradient-to-b from-cyan-400 via-white to-amber-400 shrink-0" />
              <div className="flex items-baseline gap-1">
                <span className="font-['Orbitron'] font-black text-[10px] sm:text-xs tracking-[0.10em] uppercase text-white leading-none">
                  CHASE
                </span>
                <span className="font-['Orbitron'] font-bold text-[10px] sm:text-xs tracking-[0.10em] uppercase text-cyan-300 leading-none">
                  MASTER
                </span>
              </div>
            </div>

            <span className="w-px h-4 bg-white/15 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('click');
                onOpenProfile();
              }}
              aria-label="Open Driver Profile"
              title="Driver Profile"
              style={{ touchAction: 'manipulation' }}
              className="h-7 pl-0.5 pr-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/16 hover:border-white/55 inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer min-w-0"
            >
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center border border-white/30 shrink-0"
                style={{ backgroundColor: avatarSpec.bgHex }}
              >
                <DriverAvatarIcon avatarId={driverProfile.avatarId} size={11} />
              </span>

              <span className="font-['Orbitron'] font-bold text-[10px] uppercase tracking-[0.06em] text-white truncate max-w-[70px] sm:max-w-[120px] leading-none">
                {driverProfile.driverName || 'RACER'}
              </span>

              {equippedBossBadgeId && (
                <BossBadgeIcon
                  rivalId={equippedBossBadgeId}
                  state="unlocked"
                  size={14}
                  className="shrink-0"
                />
              )}

              {claimableAchievementsCount > 0 && (
                <span className="px-1 py-0.5 rounded-full bg-emerald-400 text-black font-['Orbitron'] font-black text-[8px] tabular-nums leading-none shrink-0">
                  {claimableAchievementsCount}
                </span>
              )}
            </button>
          </div>

          {/* Right: Gold Coin Counter + Inbox + Settings */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="h-7 px-2.5 rounded-full flex items-center gap-1.5 bg-white/[0.08] border border-amber-400/35"
              title="Coins Balance"
            >
              <span
                className="w-3 h-3 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 border border-amber-200/90 flex items-center justify-center shrink-0 shadow-[0_0_6px_rgba(251,191,36,0.5)]"
                aria-hidden="true"
              >
                <span className="w-1 h-1 rounded-full bg-amber-950/65" />
              </span>
              <span className="font-['Orbitron'] font-extrabold text-[10px] sm:text-[11px] text-amber-100 tabular-nums whitespace-nowrap">
                {coins.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('click');
                onOpenInbox();
              }}
              style={{ touchAction: 'manipulation' }}
              aria-label="Open Rival Message Box"
              title="Message Box"
              className="relative w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.18] border border-white/16 hover:border-cyan-400/70 text-zinc-200 hover:text-cyan-200 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
              {unreadInboxCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-1 rounded-full bg-rose-500 border border-black text-white font-['Orbitron'] font-black text-[8px] tabular-nums flex items-center justify-center leading-none shadow-[0_0_8px_rgba(244,63,94,0.7)]">
                  {unreadInboxCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (onCycleLobbyPreset) {
                  onCycleLobbyPreset();
                } else {
                  onToggleNightMode?.();
                }
              }}
              style={{ touchAction: 'manipulation' }}
              aria-label={`Lobby sky preset: ${lobbyPreset}. Tap to switch Day, Sunset, Night.`}
              title={`Sky: ${lobbyPreset.toUpperCase()} (tap to cycle)`}
              className={`h-7 px-2 rounded-full border flex items-center gap-1 transition-all active:scale-95 cursor-pointer shrink-0 ${
                lobbyPreset === 'night'
                  ? 'bg-indigo-950/90 text-indigo-100 border-indigo-400/55 hover:border-indigo-300'
                  : lobbyPreset === 'sunset'
                    ? 'bg-amber-950/85 text-amber-200 border-amber-400/55 hover:border-amber-300'
                    : 'bg-sky-100/90 text-slate-900 border-white hover:bg-white'
              }`}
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
              <span className="hidden sm:inline font-['Orbitron'] font-bold text-[8.5px] tracking-[0.08em] uppercase leading-none">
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
              className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.18] border border-white/16 hover:border-white/55 text-zinc-200 hover:text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* UNOBSTRUCTED CENTER STAGE FOR THE 3D CAR ON THE ROTATING TURNTABLE */}
      <div className="flex-1 min-h-0 pointer-events-none" />

      {/* SLIM 2-BUTTON MONOCHROME MOTORSPORT DOCK */}
      <footer className="relative z-10 pointer-events-none w-full max-w-[430px] mx-auto shrink-0">
        <div className="pointer-events-auto grid grid-cols-2 gap-2.5 w-full">
          {/* Primary PLAY / MODES Action Button (Crisp Pure White + Modern Cyan Icon Accent) */}
          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('equip');
              onOpenEvents();
            }}
            style={{
              touchAction: 'manipulation',
              boxShadow: '0 8px 24px rgba(56, 189, 248, 0.24), 0 4px 12px rgba(255, 255, 255, 0.16)',
            }}
            className="group h-10 sm:h-11 rounded-xl px-3 flex items-center justify-center gap-2 bg-white hover:bg-cyan-50 border border-white text-black transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
          >
            <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-cyan-500 to-sky-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <svg
                className="w-3 h-3 translate-x-0.5 group-hover:translate-x-1 transition-transform"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M6 4.75a1.25 1.25 0 0 1 1.92-.1L18.5 11a1.25 1.25 0 0 1 0 2.08L7.92 19.45A1.25 1.25 0 0 1 6 18.4V4.75z" />
              </svg>
            </span>
            <span className="font-['Orbitron'] italic font-black text-[11px] sm:text-xs tracking-[0.08em] uppercase whitespace-nowrap">
              PLAY / MODES
            </span>
          </button>

          {/* Sleek Obsidian Black GARAGE Button with Warm Amber Icon Accent */}
          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onOpenGarage();
            }}
            style={{
              touchAction: 'manipulation',
              background: 'rgba(8, 8, 10, 0.92)',
              boxShadow: '0 8px 20px rgba(0, 0, 0, 0.58)',
            }}
            className="group h-10 sm:h-11 rounded-xl px-3 flex items-center justify-center gap-2 text-white border border-white/25 hover:border-amber-400/75 transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
          >
            <span className="w-6 h-6 rounded-lg bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
              <svg
                className="w-3 h-3 text-amber-300 group-hover:text-amber-200 transition-colors"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
            </span>
            <span className="font-['Orbitron'] italic font-black text-[11px] sm:text-xs tracking-[0.08em] uppercase whitespace-nowrap">
              GARAGE
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
};
