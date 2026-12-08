import React, { useEffect, useState } from 'react';
import {
  ActiveDuelContext,
  BodyKitSpec,
  CarUpgradeLevels,
  DEFAULT_CAR_UPGRADES,
  RIVAL_PROFILES,
} from '../types/game';
import { TrackTestEntry } from './EventsScreen';

interface PreRaceIntelCardProps {
  equippedKit: BodyKitSpec;
  upgradeLevels?: CarUpgradeLevels;
  trackEntry: TrackTestEntry;
  activeDuel: ActiveDuelContext | null;
  onLaunchRace: () => void;
}

const TRACK_INTEL_TIPS: Record<string, string> = {
  'drift-glb':
    'Broken Viaduct Gap ahead: collect the 3-bottle Blue Nitro cluster before the ramp so you clear the span cleanly.',
  'sr-spring-sunset':
    'Open Steel Drawbridge Leap: hold at least 2 Blue Nitro bars approaching the bridge decks to clear the gap at full pace.',
  'sr-spring-night':
    'Blind Mountain Cliff-Drop: align straight with the flashing chevron lip and save Blue Nitro for the landing pull-out.',
  'sr-summer-day':
    'Blue Ice Crevasse Jump: grab the outer-exit Blue Nitro line before the jump to avoid dropping onto the lower catch ramp.',
  'sr-summer-sunset':
    'Red-Rock Gorge River Leap: feather your drift through the headland bend and fire Blue Nitro straight onto the takeoff ramp.',
  'sr-summer-night':
    'Cyber Sky-Deck Gap: stay centered between the high-speed rails and hold Blue Nitro for the rooftop leap.',
  'sr-autumn-day':
    'Steep Dam Spillway Plunge: keep steering steady down the drop and brake-cancel Nitro before the sharp compression pull-out.',
  'sr-autumn-night':
    'High-Speed Banked Bowl: ride the high outer banking line to sweep up the Blue Nitro cluster without scrubbing speed.',
  'sr-winter-dawn':
    'Rollercoaster Crest Humps: stay planted over the three crests and boost out of the final landing straight.',
  'sr-winter-day':
    'Narrow Sky-Deck Squeeze: avoid wall contact through the tight elevated corridor and overtake cleanly on the wide exit.',
  'sr-winter-sunset':
    'Hairpin Switchback S-Chicane: brake early into the tight red-rock S-bends and fire Blue Nitro on straight exit.',
  'sr-winter-night':
    'Midnight Expressway Finale: chain corner-exit Blue Nitro lines and watch high-speed guardrails on the final S-chicane.',
};

const AUTO_DISMISS_MS = 4500;

export const PreRaceIntelCard: React.FC<PreRaceIntelCardProps> = ({
  equippedKit,
  upgradeLevels = DEFAULT_CAR_UPGRADES,
  trackEntry,
  activeDuel,
  onLaunchRace,
}) => {
  const [remainingMs, setRemainingMs] = useState<number>(AUTO_DISMISS_MS);

  useEffect(() => {
    const startedAt = performance.now();
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const left = Math.max(0, AUTO_DISMISS_MS - elapsed);
      setRemainingMs(left);
      if (left <= 0) {
        window.clearInterval(interval);
        onLaunchRace();
      }
    }, 50);

    const handleKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault();
        window.clearInterval(interval);
        onLaunchRace();
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onLaunchRace]);

  const engLv = Math.min(5, Math.max(1, upgradeLevels.engine || 1));
  const turboLv = Math.min(5, Math.max(1, upgradeLevels.turbo || 1));
  const tiresLv = Math.min(5, Math.max(1, upgradeLevels.tires || 1));
  const nitroLv = Math.min(5, Math.max(1, upgradeLevels.nitro || 1));

  // Real percentage bonus matching CarUpgradeLevels physics scaling (Lv.1 = 0% base, up to Lv.5)
  const engBonusPct = Math.round((engLv - 1) * 3);
  const turboBonusPct = Math.round((turboLv - 1) * 5);
  const tiresBonusPct = Math.round((tiresLv - 1) * 5);
  const nitroBonusPct = Math.round((nitroLv - 1) * 6);

  const duelRival = activeDuel
    ? RIVAL_PROFILES.find((r) => r.id === activeDuel.rivalId) || null
    : null;

  const trackTip =
    TRACK_INTEL_TIPS[trackEntry.id] ||
    'Collect outer-corner Blue Nitro lines early and keep off high-speed guardrails to preserve momentum.';

  const progressPct = Math.max(0, Math.min(100, (remainingMs / AUTO_DISMISS_MS) * 100));

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-auto flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] p-4 select-none font-['Plus_Jakarta_Sans']"
      role="dialog"
      aria-label="Pre-Race Intel"
    >
      <div
        style={{
          boxShadow:
            '0 22px 54px rgba(2, 6, 23, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.14)',
        }}
        className="w-full max-w-[500px] rounded-2xl bg-[#090E1A]/95 text-white overflow-hidden"
      >
        {/* Top Row: Event Title + Dismiss [X] */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-300">
              <span>
                {duelRival ? `1v1 SHOWDOWN · 2 LAPS · VS ${duelRival.name}` : 'PRE-RACE INTEL'}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-300 truncate">{trackEntry.name}</span>
            </div>
            <h2 className="font-['Orbitron'] italic font-black text-sm sm:text-base tracking-wide uppercase text-white mt-0.5 truncate">
              {equippedKit.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onLaunchRace}
            aria-label="Dismiss Pre-Race Intel and Start Race"
            style={{ touchAction: 'manipulation' }}
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white flex items-center justify-center text-xs font-bold transition-colors active:scale-95 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Body: Garage Prep + Track & Rival Tip */}
        <div className="px-4 py-3 flex flex-col gap-2.5">
          {/* Exact Garage Prep Summary */}
          <div className="rounded-xl bg-slate-900/90 border border-white/10 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Your Garage Prep
            </div>
            <div className="text-xs font-semibold text-slate-100 mt-1 leading-snug tabular-nums">
              Engine Lv.{engLv}:{' '}
              <span className="text-cyan-300">
                {engBonusPct > 0 ? `+${engBonusPct}% Top Speed` : 'Stock Pace'}
              </span>
              {' · '}
              Nitro Lv.{nitroLv}:{' '}
              <span className="text-sky-300">
                {nitroBonusPct > 0 ? `+${nitroBonusPct}% Boost` : 'Stock Boost'}
              </span>
              {' · '}
              Turbo Lv.{turboLv}:{' '}
              <span className="text-amber-300">
                {turboBonusPct > 0 ? `+${turboBonusPct}% Launch` : 'Stock'}
              </span>
              {' · '}
              Tires Lv.{tiresLv}:{' '}
              <span className="text-emerald-300">
                {tiresBonusPct > 0 ? `+${tiresBonusPct}% Grip` : 'Stock'}
              </span>
            </div>
          </div>

          {/* Truthful Track & Rival Tip */}
          <div className="rounded-xl bg-slate-900/75 border border-white/10 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              {duelRival ? 'Rival & Track Intel' : 'Track Tip'}
            </div>
            <p className="text-xs text-slate-200 leading-relaxed mt-1">
              {duelRival ? duelRival.drivingStyleIntel : trackTip}
            </p>
            {duelRival && (
              <p className="text-[11px] text-slate-400 leading-snug mt-1">
                {trackTip}
              </p>
            )}
          </div>

          {activeDuel && duelRival && (
            <div className="flex items-center justify-between text-[11px] px-1 text-slate-300 tabular-nums">
              <span>
                Wager:{' '}
                <strong className="text-amber-300">
                  {activeDuel.wager.toLocaleString()} Coins
                </strong>{' '}
                (2X Win)
              </span>
              <span className="text-cyan-300 font-semibold truncate ml-2">
                Stake: {duelRival.bossBadgeName}
              </span>
            </div>
          )}
        </div>

        {/* Footer: Auto-Start Progress + RACE NOW */}
        <div className="px-4 pb-3 pt-1 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400 tabular-nums">
            Grid launch in {(remainingMs / 1000).toFixed(1)}s
          </span>
          <button
            type="button"
            onClick={onLaunchRace}
            style={{ touchAction: 'manipulation' }}
            className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-['Orbitron'] italic font-black text-xs uppercase tracking-wider transition-all active:scale-95 cursor-pointer whitespace-nowrap"
          >
            Race Now →
          </button>
        </div>

        {/* Slim Auto-Dismiss Countdown Bar */}
        <div className="h-[3px] w-full bg-slate-800">
          <div
            className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-[width] duration-75 ease-linear"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
};
