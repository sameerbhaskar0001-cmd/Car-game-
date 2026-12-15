import React, { useEffect, useState } from 'react';
import {
  BodyKitSpec,
  DEFAULT_DRIVER_PROFILE,
  DRIVER_TITLES,
  DriverProfileState,
  MapSpec,
  RaceFinishResult,
  formatRaceTime,
} from '../types/game';
import { BossBadgeIcon } from './BossBadgeIcon';

interface GameOverScreenProps {
  result: RaceFinishResult;
  coins: number;
  equippedKit: BodyKitSpec;
  driverProfile?: DriverProfileState;
  currentMap: MapSpec;
  nextMap: MapSpec;
  autoRotateMaps: boolean;
  unreadInboxCount?: number;
  onRetryRace: () => void;
  onOpenInbox: () => void;
  onRematchDuel?: () => void;
  onOpenGarage: () => void;
  onMainMenu: () => void;
}

function getOrdinalPlace(rank: number): string {
  if (rank === 1) return '1ST PLACE';
  if (rank === 2) return '2ND PLACE';
  if (rank === 3) return '3RD PLACE';
  return `${rank}TH PLACE`;
}

export const GameOverScreen: React.FC<GameOverScreenProps> = ({
  result,
  coins,
  driverProfile = DEFAULT_DRIVER_PROFILE,
  currentMap,
  nextMap,
  autoRotateMaps,
  unreadInboxCount = 0,
  onRetryRace,
  onOpenInbox,
  onRematchDuel,
  onOpenGarage,
  onMainMenu,
}) => {
  const [cardVisible, setCardVisible] = useState(false);

  useEffect(() => {
    setCardVisible(false);
    const rafId = window.requestAnimationFrame(() => {
      setCardVisible(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [result]);

  const isTrafficCrashCard = Boolean(
    result.modeId === 'highway_rush' && (result.trafficCrash || result.crashedOut)
  );

  if (isTrafficCrashCard) {
    const distM = Math.max(0, Math.round(result.trafficDistanceM || 0));
    const distLabel =
      distM >= 1000 ? `${(distM / 1000).toFixed(2)} KM` : `${distM.toLocaleString()} M`;
    const scoreVal = Math.max(0, Math.round(result.trafficScore || 0));
    const bestScoreVal = Math.max(scoreVal, Math.round(result.trafficBestScore || 0));
    const isNewBestScore = Boolean(result.trafficIsNewBestScore);
    const trafficModeKey = result.trafficMode || result.modeConfig?.trafficMode || 'one_way';
    const trafficModeBadge = trafficModeKey === 'two_way' ? '2-WAY RUSH' : '1-WAY RUSH';
    const creditsVal = Math.max(0, Math.round(result.trafficCredits ?? result.coinsEarned ?? 0));
    const isFuelOut = Boolean(result.trafficFuelOut || result.crashReason === 'OUT OF FUEL');
    const hookText =
      result.trafficRetentionHook ||
      (isFuelOut
        ? 'OUT OF FUEL — Near-Miss to Refuel'
        : result.trafficLostCombo && result.trafficLostCombo >= 2
          ? `×${result.trafficLostCombo} Combo Lost`
          : currentMap.shortName);
    const isGateNearMissHook = hookText.includes('KM Gate');
    const isNewBestHook =
      !isGateNearMissHook && (isNewBestScore || hookText.toLowerCase().startsWith('new best'));
    const displayHookText = isGateNearMissHook
      ? hookText
      : isNewBestScore
        ? `NEW ${trafficModeBadge} BEST SCORE!`
        : hookText;

    const bounty = result.trafficBountySummary || null;
    const bountyProgressText = bounty
      ? bounty.unit === 'm'
        ? `${bounty.achieved.toLocaleString()}m/${bounty.target.toLocaleString()}m`
        : bounty.unit === 'x'
          ? `${bounty.achieved}x/${bounty.target}x`
          : `${bounty.achieved}/${bounty.target}`
      : '';

    const nextGoal = result.trafficNextGoal || null;

    return (
      <div
        className={`fixed inset-0 z-30 pointer-events-auto flex items-center justify-center p-4 select-none font-['Plus_Jakarta_Sans'] overflow-hidden transition-opacity duration-300 ease-out ${
          cardVisible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(12, 12, 16, 0.52) 0%, rgba(5, 5, 7, 0.88) 100%)',
        }}
      >
        <div
          className={`w-full max-w-[348px] rounded-2xl bg-[#09090c]/96 border border-white/18 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-4 sm:p-5 flex flex-col gap-3 transition-all duration-300 ease-out ${
            cardVisible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 translate-y-2'
          }`}
        >
          {/* Distance Hero Stat + Mode Tag + Gate Proximity / Best Hook */}
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-2">
              <span
                className={`font-['Orbitron'] font-bold text-[10px] tracking-[0.22em] uppercase ${
                  isFuelOut ? 'text-amber-300' : 'text-rose-400'
                }`}
              >
                {isFuelOut ? 'OUT OF FUEL' : 'CRASHED'}
              </span>
              <span className="text-zinc-600 text-[10px]" aria-hidden="true">
                ·
              </span>
              <span className="font-['Orbitron'] font-bold text-[10px] tracking-[0.16em] uppercase text-cyan-300">
                {trafficModeBadge}
              </span>
            </div>
            <div className="mt-1 font-['Orbitron'] italic font-black text-4xl text-white tabular-nums tracking-tight leading-none">
              {distLabel}
            </div>
            <div
              className={`mt-1.5 text-xs font-semibold tabular-nums tracking-wide ${
                isGateNearMissHook
                  ? 'text-cyan-300'
                  : isNewBestHook
                    ? 'text-amber-300'
                    : 'text-zinc-400'
              }`}
            >
              {displayHookText}
            </div>
          </div>

          {/* Essential Stats Only: Score, Best & Coins */}
          <div className="grid grid-cols-3 gap-2 border-y border-white/12 py-2.5">
            <div className="flex flex-col items-center">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                Score
              </span>
              <span className="mt-0.5 font-mono font-bold text-base text-white tabular-nums leading-none">
                {scoreVal.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col items-center border-x border-white/12 px-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-amber-300/90">
                Best
              </span>
              <span className="mt-0.5 font-mono font-bold text-base text-amber-200 tabular-nums leading-none">
                {bestScoreVal.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-emerald-300/90">
                Coins
              </span>
              <span className="mt-0.5 font-mono font-bold text-base text-emerald-300 tabular-nums leading-none">
                +{creditsVal.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Single Active Micro-Bounty Line */}
          {bounty && (
            <div
              className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${
                bounty.completed
                  ? 'bg-emerald-950/60 border-emerald-400/50'
                  : 'bg-zinc-950/90 border-white/12'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`font-['Orbitron'] font-black text-[8.5px] tracking-[0.12em] uppercase shrink-0 ${
                    bounty.completed ? 'text-emerald-300' : 'text-zinc-400'
                  }`}
                >
                  {bounty.completed ? 'BOUNTY CLEAR' : 'BOUNTY'}
                </span>
                <span className="text-zinc-600 text-[10px]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-semibold text-white truncate">
                  {bounty.label}
                </span>
              </div>
              <span
                className={`font-mono font-bold text-[10px] tabular-nums shrink-0 ${
                  bounty.completed ? 'text-emerald-300' : 'text-zinc-300'
                }`}
              >
                {bounty.completed
                  ? `+${bounty.rewardCoins.toLocaleString()}`
                  : bountyProgressText}
              </span>
            </div>
          )}

          {/* Slim Next Upgrade / Next Supercar Progress Strip */}
          {nextGoal && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="font-semibold text-zinc-300 truncate">{nextGoal.label}</span>
                <span
                  className={`font-mono font-bold tabular-nums shrink-0 ${
                    nextGoal.ready ? 'text-emerald-300' : 'text-white'
                  }`}
                >
                  {nextGoal.ready ? 'READY' : `${nextGoal.pct}%`}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    nextGoal.ready ? 'bg-emerald-400' : 'bg-white'
                  }`}
                  style={{ width: `${Math.max(4, Math.min(100, nextGoal.pct))}%` }}
                />
              </div>
            </div>
          )}

          {/* ONLY TWO Clean Icon/Symbol Buttons: Home & Instant Retry */}
          <div className="grid grid-cols-2 gap-3 pt-0.5">
            <button
              type="button"
              onClick={onMainMenu}
              style={{ touchAction: 'manipulation' }}
              aria-label="Home — Lobby"
              title="Lobby"
              className="h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/18 hover:border-white/45 text-white flex items-center justify-center transition active:scale-95 cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-5 h-5"
                aria-hidden="true"
              >
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5.5 9.5V20a1 1 0 0 0 1 1h4v-6h3v6h4a1 1 0 0 0 1-1V9.5" />
              </svg>
            </button>

            <button
              type="button"
              onClick={onRetryRace}
              style={{ touchAction: 'manipulation' }}
              aria-label="Retry Highway"
              title="Instant Retry"
              className="h-12 rounded-xl bg-white hover:bg-cyan-50 border-2 border-cyan-400/80 text-black flex items-center justify-center shadow-[0_8px_24px_rgba(56,189,248,0.28)] transition active:scale-95 cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-5 h-5"
                aria-hidden="true"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const duelOutcome = result.duelOutcome || null;
  const hasRivals = result.modeConfig
    ? Boolean(result.modeConfig.hasRivals)
    : result.modeId !== 'time_attack' && result.modeId !== 'highway_rush';
  const isSoloMode = !hasRivals;
  const isDuelRace = Boolean(hasRivals && duelOutcome);
  const rank = isDuelRace
    ? Math.min(2, Math.max(1, result.finishRank || 1))
    : Math.min(6, Math.max(1, result.finishRank || 1));
  const isEliminated = Boolean(result.eliminated);
  const isNextMapQueued = !isDuelRace && autoRotateMaps && nextMap.id !== currentMap.id;

  const equippedTitleSpec =
    DRIVER_TITLES.find((t) => t.id === driverProfile.equippedTitleId) || DRIVER_TITLES[0];
  const equippedBossBadgeId =
    driverProfile.equippedBossBadgeId &&
    driverProfile.rivalBossBadges?.[driverProfile.equippedBossBadgeId] === 'unlocked'
      ? driverProfile.equippedBossBadgeId
      : null;

  const playerName = (driverProfile.driverName || 'RACER').toUpperCase();
  const playerTime = Math.max(1.0, result.totalTime || 54.0);

  const tSum = result.telemetrySummary;
  let simpleTip = 'Hold a clean racing line through the apex and exit full throttle.';
  if (tSum) {
    if (tSum.guardrailWreckCount > 0) {
      simpleTip =
        'Tap brake slightly earlier before sharp hairpins to stay off the guardrails and hold momentum.';
    } else if (hasRivals && tSum.knockdownCount > 0) {
      simpleTip =
        'Clean overtake! Keep chaining aggressive corner drifts to defend the inside line.';
    } else if (hasRivals && rank > 1 && tSum.winnerName) {
      simpleTip = `Close battle with ${tSum.winnerName} — shave tenths by clipping the inside kerbs cleanly.`;
    } else if ((rank === 1 || isSoloMode) && tSum.guardrailWreckCount === 0) {
      simpleTip =
        'Flawless zero-wreck run! Push your braking points a hair deeper to beat your best time.';
    }
  }

  const placeHeading = isEliminated
    ? 'ELIMINATED'
    : isSoloMode
      ? result.modeId === 'highway_rush'
        ? 'HIGHWAY RUN COMPLETE'
        : 'TIME RUN COMPLETE'
      : getOrdinalPlace(rank);

  const claimedBossRivalId = duelOutcome?.bossBadgeClaimedRivalId || null;
  const revokedBossRivalId = duelOutcome?.bossBadgeRevokedRivalId || null;

  const coinsDeltaLabel =
    result.coinsEarned > 0
      ? `+${result.coinsEarned.toLocaleString()} Coins`
      : duelOutcome && !duelOutcome.won
        ? `-${duelOutcome.wager.toLocaleString()} Coins`
        : `${coins.toLocaleString()} Coins`;

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-auto flex items-center justify-center p-3 sm:p-5 select-none font-['Plus_Jakarta_Sans'] overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 50% 35%, rgba(12, 12, 16, 0.56) 0%, rgba(5, 5, 7, 0.88) 100%)',
      }}
    >
      <div className="w-full max-w-[430px] rounded-2xl bg-[#09090c]/96 border border-white/18 shadow-[0_24px_60px_rgba(0,0,0,0.82)] p-4 sm:p-5 flex flex-col gap-3.5">
        {/* Top Track Context + Player Coins */}
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 truncate">
            {isDuelRace
              ? `1v1 vs ${duelOutcome?.rivalName || 'RIVAL'} · ${currentMap.shortName}`
              : currentMap.name}
          </div>
          <div className="text-xs font-bold text-amber-300 tabular-nums shrink-0">
            {coinsDeltaLabel}
          </div>
        </div>

        {/* Core Player Place & Total Time Block */}
        <div className="flex items-end justify-between gap-4 border-y border-white/12 py-3.5">
          <div className="min-w-0">
            <h1
              className={`font-['Orbitron'] italic font-black text-2xl sm:text-[28px] tracking-wide uppercase leading-none ${
                isEliminated
                  ? 'text-rose-400'
                  : rank === 1
                    ? 'text-amber-300'
                    : 'text-white'
              }`}
            >
              {placeHeading}
            </h1>
            <div className="mt-2 flex items-center gap-1.5 flex-wrap">
              {equippedBossBadgeId && (
                <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={18} glow />
              )}
              <span className="font-['Orbitron'] font-extrabold text-[11px] text-white tracking-wider uppercase">
                {playerName}
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="font-['Orbitron'] font-bold text-[10px] tracking-[0.1em] uppercase text-zinc-400">
                {equippedTitleSpec.label}
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
              Time
            </div>
            <div className="font-mono font-bold text-2xl sm:text-[26px] text-white tabular-nums leading-none mt-1">
              {formatRaceTime(playerTime)}
            </div>
          </div>
        </div>

        {claimedBossRivalId && duelOutcome && (
          <div className="rounded-xl bg-white/8 border border-white/30 px-3 py-2.5 flex items-center gap-3">
            <BossBadgeIcon rivalId={claimedBossRivalId} state="unlocked" size={30} glow />
            <div className="min-w-0">
              <div className="font-['Orbitron'] font-black text-[11px] tracking-[0.09em] uppercase text-white">
                BOSS BADGE CLAIMED!
              </div>
              <div className="text-xs font-semibold text-zinc-300 truncate">
                {duelOutcome.bossBadgeName || duelOutcome.badgeUnlockedName}
              </div>
            </div>
          </div>
        )}

        {revokedBossRivalId && duelOutcome && (
          <div className="rounded-xl bg-zinc-900/90 border border-white/20 px-3 py-2.5 flex items-center gap-3">
            <BossBadgeIcon rivalId={revokedBossRivalId} state="reclaimed" size={30} />
            <div className="min-w-0">
              <div className="font-['Orbitron'] font-black text-[11px] tracking-[0.09em] uppercase text-zinc-200">
                RECLAIMED BY {duelOutcome.rivalName}
              </div>
              <div className="text-xs font-semibold text-zinc-400 truncate">
                Win the rematch to reclaim {duelOutcome.bossBadgeName || duelOutcome.badgeLostName}.
              </div>
            </div>
          </div>
        )}

        {/* Single Crisp Driving Tip */}
        <p className="text-xs text-zinc-300 leading-relaxed">
          <span className="font-bold text-white">Tip: </span>
          {simpleTip}
        </p>

        {/* Compact Bottom Action Row */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={onMainMenu}
            style={{ touchAction: 'manipulation' }}
            className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/16 font-['Orbitron'] font-bold text-[11px] text-zinc-200 uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
          >
            Lobby
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            style={{ touchAction: 'manipulation' }}
            className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/24 font-['Orbitron'] font-bold text-[11px] text-white uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
          >
            Garage
          </button>

          {unreadInboxCount > 0 && (
            <button
              type="button"
              onClick={onOpenInbox}
              style={{ touchAction: 'manipulation' }}
              className="px-3 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/24 font-['Orbitron'] font-bold text-[11px] text-zinc-200 uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              Inbox ({unreadInboxCount})
            </button>
          )}

          {onRematchDuel ? (
            <button
              type="button"
              onClick={onRematchDuel}
              style={{ touchAction: 'manipulation' }}
              className="flex-1 py-2.5 px-3.5 rounded-xl bg-white hover:bg-cyan-50 border-2 border-cyan-400/80 text-black font-['Orbitron'] font-black text-[11px] uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap shadow-[0_6px_18px_rgba(56,189,248,0.25)]"
            >
              Rematch {duelOutcome?.rivalName}
            </button>
          ) : (
            <button
              type="button"
              onClick={onRetryRace}
              style={{ touchAction: 'manipulation' }}
              className="flex-1 py-2.5 px-3.5 rounded-xl bg-white hover:bg-cyan-50 border-2 border-cyan-400/80 text-black font-['Orbitron'] font-black text-[11px] uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap shadow-[0_6px_18px_rgba(56,189,248,0.25)]"
            >
              {isNextMapQueued ? `Next · ${nextMap.shortName}` : 'Race Again'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
