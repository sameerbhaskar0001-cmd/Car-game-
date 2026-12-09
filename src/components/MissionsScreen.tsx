import React from 'react';
import {
  DriverLevelInfo,
  MissionSpec,
  PlayerCareerState,
} from '../types/game';

interface MissionsScreenProps {
  coins: number;
  driverLevel: DriverLevelInfo;
  career: PlayerCareerState;
  unlockedCount: number;
  onClaimMission: (mission: MissionSpec) => void;
  onBackToMenu: () => void;
  onOpenEvents: () => void;
  onOpenGarage: () => void;
}

export const MissionsScreen: React.FC<MissionsScreenProps> = ({
  onBackToMenu,
}) => {
  return (
    <div className="fixed inset-0 z-30 pointer-events-auto flex flex-col select-none overflow-hidden font-['Plus_Jakarta_Sans'] bg-[#050814]/94 backdrop-blur-sm">
      <header
        className="relative z-20 w-full shrink-0 bg-[#060a16] border-b border-white/12 shadow-md"
        style={{
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
          paddingBottom: '0.55rem',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToMenu}
            style={{ touchAction: 'manipulation' }}
            className="h-8 sm:h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
          >
            <span>←</span>
            <span>Lobby</span>
          </button>

          <h1 className="font-['Orbitron'] italic font-black text-sm sm:text-lg text-white tracking-wider uppercase leading-none whitespace-nowrap">
            MISSIONS &amp; MODES
          </h1>

          <div className="w-16 shrink-0" />
        </div>
      </header>

      <main className="w-full flex-1 min-h-0" />
    </div>
  );
};
