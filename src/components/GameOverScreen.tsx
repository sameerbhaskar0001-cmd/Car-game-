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
    const isNewBestHook = isNewBestScore || hookText.toLowerCase().startsWith('new best');

    return (
      <div
        className={`fixed inset-0 z-30 pointer-events-auto flex items-center justify-center p-4 select-none font-['Plus_Jakarta_Sans'] overflow-hidden transition-opacity duration-300 ease-out ${
          cardVisible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(9, 13, 24, 0.52) 0%, rgba(2, 5, 14, 0.84) 100%)',
        }}
      >
        <div
          className={`w-full max-w-[336px] rounded-2xl bg-[#090F1D]/96 border border-white/14 shadow-[0_24px_64px_rgba(0,0,0,0.78)] p-5 flex flex-col gap-4 transition-all duration-300 ease-out ${
            cardVisible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 translate-y-2'
          }`}
        >
          {/* Distance Hero Stat + Mode Tag */}
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-2">
              <span
                className={`font-['Orbitron'] font-bold text-[10px] tracking-[0.22em] uppercase ${
                  isFuelOut ? 'text-amber-400' : 'text-rose-400'
                }`}
              >
                {isFuelOut ? 'OUT OF FUEL' : 'CRASHED'}
              </span>
              <span className="text-slate-600 text-[10px]" aria-hidden="true">
                ·
              </span>
              <span className="font-['Orbitron'] font-bold text-[10px] tracking-[0.16em] uppercase text-cyan-300">
                {trafficModeBadge}
              </span>
            </div>
            <div className="mt-1.5 font-['Orbitron'] italic font-black text-4xl text-white tabular-nums tracking-tight leading-none">
              {distLabel}
            </div>
            <div
              className={`mt-2 text-xs font-semibold tabular-nums tracking-wide ${
                isNewBestHook ? 'text-emerald-300' : 'text-amber-300/95'
              }`}
            >
              {isNewBestScore ? `NEW ${trafficModeBadge} BEST SCORE!` : hookText}
            </div>
          </div>

          {/* Essential Stats Only: Score, Mode High Score & Credits */}
          <div className="grid grid-cols-3 gap-2 border-y border-white/10 py-3">
            <div className="flex flex-col items-center">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Score
              </span>
              <span className="mt-0.5 font-mono font-bold text-base text-white tabular-nums leading-none">
                {scoreVal.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col items-center border-x border-white/10 px-1">
              <span
                className={`text-[9px] font-semibold uppercase tracking-[0.12em] ${
                  isNewBestScore ? 'text-emerald-300' : 'text-cyan-300/90'
                }`}
              >
                Best
              </span>
              <span
                className={`mt-0.5 font-mono font-bold text-base tabular-nums leading-none ${
                  isNewBestScore ? 'text-emerald-300' : 'text-cyan-200'
                }`}
              >
                {bestScoreVal.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Coins
              </span>
              <span className="mt-0.5 font-mono font-bold text-base text-amber-300 tabular-nums leading-none">
                +{creditsVal.toLocaleString()}
              </span>
            </div>
          </div>

          {/* ONLY TWO Clean Icon/Symbol Buttons: Home & Instant Retry */}
          <div className="grid grid-cols-2 gap-3 pt-0.5">
            <button
              type="button"
              onClick={onMainMenu}
              style={{ touchAction: 'manipulation' }}
              aria-label="Home — Marina Lobby"
              title="Marina Lobby"
              className="h-12 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center transition active:scale-95 cursor-pointer"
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
              className="h-12 rounded-xl bg-gradient-to-r from-amber-400 to-cyan-400 hover:from-amber-300 hover:to-cyan-300 text-slate-950 flex items-center justify-center shadow-[0_8px_22px_rgba(56,189,248,0.32)] transition active:scale-95 cursor-pointer"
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
    : result.modeId !== 'time_attack' &&
      result.modeId !== 'highway_rush' &&
      result.modeId !== 'chaos_gauntlet';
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

  // Pure-driving & dynamic obstacle telemetry line
  const tSum = result.telemetrySummary;
  let simpleTip = 'Read the lanes ahead early and weave cleanly through obstacles at peak speed.';
  if (tSum) {
    const obsHits = tSum.obstacleHitCount || 0;
    const closeDodges = tSum.closeDodgeCount || 0;
    const barrelKds = tSum.barrelTakedownCount || 0;

    if (obsHits > 0 && tSum.firstObstacleHitLabel) {
      const hitSpd = tSum.firstObstacleHitSpeedKmh || tSum.maxWreckSpeedKmh || 165;
      const lossSec = (obsHits * 1.0).toFixed(1);
      simpleTip = `Hit a ${tSum.firstObstacleHitLabel} at ${hitSpd} KMH (-${lossSec}s recovery loss).`;
    } else if (barrelKds > 0) {
      simpleTip = `Scored ${barrelKds} Barrel ${barrelKds === 1 ? 'Takedown' : 'Takedowns'} and kept sharp lane control through the hazards!`;
    } else if (closeDodges >= 2) {
      simpleTip = `Pulled off ${closeDodges} Close Dodges through heavy track hazards with zero wrecks!`;
    } else if (tSum.guardrailWreckCount > 0) {
      simpleTip =
        'Tap brake slightly earlier before sharp hairpins to stay off the guardrails and hold momentum.';
    } else if (hasRivals && tSum.knockdownCount > 0) {
      simpleTip =
        'Clean takedowns! Keep chaining aggressive corner drifts to defend the inside line.';
    } else if (hasRivals && rank > 1 && tSum.winnerName) {
      simpleTip = `Close battle with ${tSum.winnerName} — shave tenths by clipping the inside kerbs cleanly.`;
    } else if ((rank === 1 || isSoloMode) && tSum.guardrailWreckCount === 0 && obsHits === 0) {
      simpleTip =
        'Flawless zero-wreck run! Push your braking points a hair deeper to beat your best time.';
    }
  }

  const placeHeading = isEliminated
    ? 'ELIMINATED'
    : isSoloMode
      ? result.modeId === 'highway_rush'
        ? 'HIGHWAY RUN COMPLETE'
        : result.modeId === 'chaos_gauntlet'
          ? 'GAUNTLET COMPLETE'
          : 'TIME RUN COMPLETE'
      : getOrdinalPlace(rank);
  const placeColorClass = isSoloMode
    ? result.starsEarned >= 3
      ? 'text-amber-300'
      : result.starsEarned === 2
        ? 'text-cyan-300'
        : 'text-emerald-300'
    : rank === 1 && !isEliminated
      ? 'text-amber-300'
      : rank === 2 && !isEliminated
        ? 'text-cyan-300'
        : rank === 3 && !isEliminated
          ? 'text-orange-300'
          : 'text-slate-200';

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
          'radial-gradient(circle at 50% 35%, rgba(8, 13, 26, 0.56) 0%, rgba(2, 6, 16, 0.82) 100%)',
      }}
    >
      <div className="w-full max-w-[430px] rounded-2xl bg-[#0B1220]/94 backdrop-blur-md border border-white/14 shadow-[0_24px_60px_rgba(0,0,0,0.68)] p-4 sm:p-5 flex flex-col gap-3.5">
        {/* Top Track Context + Player Identity */}
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 truncate">
            {isDuelRace
              ? `1v1 vs ${duelOutcome?.rivalName || 'RIVAL'} · ${currentMap.shortName}`
              : currentMap.name}
          </div>
          <div className="text-xs font-bold text-amber-300 tabular-nums shrink-0">
            {coinsDeltaLabel}
          </div>
        </div>

        {/* Core Player Place & Total Time Block (Strictly Player Stats Only) */}
        <div className="flex items-end justify-between gap-4 border-y border-white/10 py-3.5">
          <div className="min-w-0">
            <h1
              className={`font-['Orbitron'] italic font-black text-2xl sm:text-[28px] tracking-wide uppercase leading-none ${placeColorClass}`}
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
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span
                className="font-['Orbitron'] font-bold text-[10px] tracking-[0.1em] uppercase"
                style={{ color: equippedTitleSpec.accentHex }}
              >
                {equippedTitleSpec.label}
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Time
            </div>
            <div className="font-mono font-bold text-2xl sm:text-[26px] text-white tabular-nums leading-none mt-1">
              {formatRaceTime(playerTime)}
            </div>
          </div>
        </div>

        {/* Optional Single-Row Boss Badge Claimed / Revoked Banner (1v1 Duels Only) */}
        {claimedBossRivalId && duelOutcome && (
          <div className="rounded-xl bg-amber-500/12 border border-amber-400/50 px-3 py-2.5 flex items-center gap-3">
            <BossBadgeIcon rivalId={claimedBossRivalId} state="unlocked" size={30} glow />
            <div className="min-w-0">
              <div className="font-['Orbitron'] font-black text-[11px] tracking-[0.09em] uppercase text-amber-300">
                BOSS BADGE CLAIMED!
              </div>
              <div className="text-xs font-semibold text-white truncate">
                {duelOutcome.bossBadgeName || duelOutcome.badgeUnlockedName}
              </div>
            </div>
          </div>
        )}

        {revokedBossRivalId && duelOutcome && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/50 px-3 py-2.5 flex items-center gap-3">
            <BossBadgeIcon rivalId={revokedBossRivalId} state="reclaimed" size={30} />
            <div className="min-w-0">
              <div className="font-['Orbitron'] font-black text-[11px] tracking-[0.09em] uppercase text-rose-300">
                RECLAIMED BY {duelOutcome.rivalName}
              </div>
              <div className="text-xs font-semibold text-rose-100/90 truncate">
                Win the rematch to reclaim {duelOutcome.bossBadgeName || duelOutcome.badgeLostName}.
              </div>
            </div>
          </div>
        )}

        {/* Single Crisp Pure-Driving Tip */}
        <p className="text-xs text-slate-300 leading-relaxed">
          <span className="font-bold text-cyan-300">Tip: </span>
          {simpleTip}
        </p>

        {/* Compact Bottom Action Row */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={onMainMenu}
            style={{ touchAction: 'manipulation' }}
            className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/14 font-['Orbitron'] font-bold text-[11px] text-slate-200 uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
          >
            Lobby
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            style={{ touchAction: 'manipulation' }}
            className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-400/40 font-['Orbitron'] font-bold text-[11px] text-amber-300 uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
          >
            Garage
          </button>

          {unreadInboxCount > 0 && (
            <button
              type="button"
              onClick={onOpenInbox}
              style={{ touchAction: 'manipulation' }}
              className="px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-cyan-400/45 font-['Orbitron'] font-bold text-[11px] text-cyan-300 uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              Inbox ({unreadInboxCount})
            </button>
          )}

          {onRematchDuel ? (
            <button
              type="button"
              onClick={onRematchDuel}
              style={{ touchAction: 'manipulation' }}
              className="flex-1 py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-slate-950 font-['Orbitron'] font-black text-[11px] uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              Rematch {duelOutcome?.rivalName}
            </button>
          ) : (
            <button
              type="button"
              onClick={onRetryRace}
              style={{ touchAction: 'manipulation' }}
              className="flex-1 py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-['Orbitron'] font-black text-[11px] uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              {isNextMapQueued ? `Next · ${nextMap.shortName}` : 'Race Again'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
