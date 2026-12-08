import React, { useEffect, useMemo, useState } from 'react';
import {
  BossBadgeStatus,
  DRIVER_TITLES,
  DriverTitleId,
  RIVAL_PROFILES,
  RivalId,
  RivalThreadState,
  RivalWagerTier,
} from '../types/game';
import { EIGHTEEN_TRACKS } from './EventsScreen';
import { BossBadgeIcon } from './BossBadgeIcon';

interface RivalInboxModalProps {
  threads: Record<RivalId, RivalThreadState>;
  coins: number;
  equippedTitleId: DriverTitleId;
  unlockedTitleIds: DriverTitleId[];
  rivalBossBadges?: Record<RivalId, BossBadgeStatus>;
  initialSelectedRivalId?: RivalId | null;
  onMarkThreadRead: (rivalId: RivalId) => void;
  onSelectWager: (rivalId: RivalId, wager: RivalWagerTier) => void;
  onAcceptDuel: (rivalId: RivalId, wager: RivalWagerTier, stakeEquippedBadge: boolean) => void;
  onDeclineDuel: (rivalId: RivalId) => void;
  onClose: () => void;
}

const WAGER_TIERS: RivalWagerTier[] = [500, 1000, 2500];

const STATUS_META: Record<
  RivalThreadState['status'],
  { label: string; colorClass: string; dotClass: string }
> = {
  challenge: {
    label: 'CHALLENGE',
    colorClass: 'text-blue-600',
    dotClass: 'bg-blue-500',
  },
  rematch: {
    label: 'REMATCH',
    colorClass: 'text-rose-600',
    dotClass: 'bg-rose-500',
  },
  defeated: {
    label: 'DEFEATED',
    colorClass: 'text-emerald-600',
    dotClass: 'bg-emerald-500',
  },
  locked: {
    label: 'LOCKED',
    colorClass: 'text-slate-400',
    dotClass: 'bg-slate-300',
  },
};

export const RivalInboxModal: React.FC<RivalInboxModalProps> = ({
  threads,
  coins,
  equippedTitleId,
  unlockedTitleIds,
  rivalBossBadges,
  initialSelectedRivalId,
  onMarkThreadRead,
  onSelectWager,
  onAcceptDuel,
  onDeclineDuel,
  onClose,
}) => {
  const orderedRivals = useMemo(() => {
    const priority = (status: RivalThreadState['status'], unread: boolean) => {
      if (unread && (status === 'rematch' || status === 'challenge')) return 0;
      if (status === 'rematch') return 1;
      if (status === 'challenge') return 2;
      if (status === 'defeated') return 3;
      return 4;
    };
    return [...RIVAL_PROFILES].sort((a, b) => {
      const ta = threads[a.id];
      const tb = threads[b.id];
      const pa = priority(ta?.status || 'locked', Boolean(ta?.unread));
      const pb = priority(tb?.status || 'locked', Boolean(tb?.unread));
      return pa - pb;
    });
  }, [threads]);

  const [selectedRivalId, setSelectedRivalId] = useState<RivalId>(() => {
    if (initialSelectedRivalId && threads[initialSelectedRivalId]) {
      return initialSelectedRivalId;
    }
    return orderedRivals[0]?.id || 'bot_daddy';
  });

  const canStakeBadge = equippedTitleId !== 'street_rookie';
  const [stakeEquippedBadge, setStakeEquippedBadge] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const selectedProfile =
    RIVAL_PROFILES.find((r) => r.id === selectedRivalId) || RIVAL_PROFILES[0];
  const selectedThread = threads[selectedProfile.id] || {
    rivalId: selectedProfile.id,
    status: 'locked' as const,
    unread: false,
    selectedWager: selectedProfile.defaultWager,
    winsAgainst: 0,
    lossesAgainst: 0,
    lastUpdatedAt: 0,
  };

  useEffect(() => {
    if (selectedThread.unread) {
      onMarkThreadRead(selectedProfile.id);
    }
  }, [selectedProfile.id, selectedThread.unread, onMarkThreadRead]);

  // Reset badge stake default when switching rivals (auto-on for high-stakes rematch if player holds a badge)
  useEffect(() => {
    setStakeEquippedBadge(canStakeBadge && selectedThread.status === 'rematch');
    setStatusNotice(null);
  }, [selectedProfile.id, selectedThread.status, canStakeBadge]);

  const unreadCount = RIVAL_PROFILES.filter((r) => threads[r.id]?.unread).length;
  const duelTrack =
    EIGHTEEN_TRACKS.find((t) => t.id === selectedProfile.recommendedTrackId) ||
    EIGHTEEN_TRACKS[0];
  const equippedTitleSpec =
    DRIVER_TITLES.find((t) => t.id === equippedTitleId) || DRIVER_TITLES[0];
  const selectedBossBadgeStatus: BossBadgeStatus =
    rivalBossBadges?.[selectedProfile.id] ??
    (unlockedTitleIds.includes(selectedProfile.bossBadgeTitleId) ? 'unlocked' : 'locked');
  const alreadyOwnsBossBadge = selectedBossBadgeStatus === 'unlocked';
  const isBossBadgeReclaimed = selectedBossBadgeStatus === 'reclaimed';

  const selectedWager = selectedThread.selectedWager || selectedProfile.defaultWager;
  const payoutCoins = selectedWager * 2 + (stakeEquippedBadge && canStakeBadge ? 500 : 0);
  const isLocked = selectedThread.status === 'locked';
  const hasEnoughCoins = coins >= selectedWager;

  const messageText =
    selectedThread.status === 'rematch'
      ? selectedProfile.rematchMessage
      : selectedThread.status === 'defeated'
        ? selectedProfile.defeatedMessage
        : selectedThread.status === 'challenge'
          ? selectedProfile.challengeMessage
          : selectedProfile.unlockHint;

  const handleAcceptClick = () => {
    if (isLocked) return;
    if (!hasEnoughCoins) {
      setStatusNotice(
        `Need ${(selectedWager - coins).toLocaleString()} more Coins for this ${selectedWager.toLocaleString()} Coin wager.`
      );
      return;
    }
    onAcceptDuel(selectedProfile.id, selectedWager, canStakeBadge && stakeEquippedBadge);
  };

  const handleDeclineClick = () => {
    onDeclineDuel(selectedProfile.id);
    setStatusNotice(`${selectedProfile.name}'s challenge dismissed for now.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 sm:p-6 select-none font-['Plus_Jakarta_Sans']"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Rival Inbox"
    >
      {/* Floating Light-Surface Messenger Window (~84% width x ~80% height, NOT full-screen) */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          boxShadow:
            '0 28px 70px rgba(15, 23, 42, 0.42), 0 0 0 1px rgba(255, 255, 255, 0.72)',
        }}
        className="w-[88vw] sm:w-[82vw] max-w-[960px] h-[84vh] sm:h-[80vh] max-h-[650px] rounded-2xl bg-[#F4F6FA] text-[#0F172A] flex flex-col overflow-hidden"
      >
        {/* Top Header Bar */}
        <div className="shrink-0 bg-white border-b border-slate-200/90 px-5 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <svg
                className="w-4 h-4"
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
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h2 className="font-['Orbitron'] font-black text-xs sm:text-sm tracking-[0.08em] uppercase text-[#0F172A] leading-none">
                  Rival Inbox
                </h2>
                {unreadCount > 0 && (
                  <span className="text-[11px] font-extrabold text-blue-600 tabular-nums leading-none">
                    · {unreadCount} Unread
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 truncate">
                2-Lap 1v1 Showdown Challenges · Double-or-Nothing Stakes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right hidden sm:block">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 leading-none">
                Balance
              </div>
              <div className="font-['Orbitron'] font-bold text-xs text-slate-900 tabular-nums mt-1 leading-none">
                {coins.toLocaleString()} Coins
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Rival Inbox"
              style={{ touchAction: 'manipulation' }}
              className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center font-bold text-sm transition-colors active:scale-95 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Two-Pane Messenger Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* LEFT PANE: Rival Thread List */}
          <aside className="w-[35%] sm:w-[32%] min-w-[168px] max-w-[270px] bg-white border-r border-slate-200/90 flex flex-col overflow-y-auto overscroll-contain">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
              <span>Rival Drivers</span>
              <span className="tabular-nums">5</span>
            </div>

            <div className="p-2.5 flex flex-col gap-1.5">
              {orderedRivals.map((rival) => {
                const thread = threads[rival.id];
                const status = thread?.status || 'locked';
                const statusMeta = STATUS_META[status];
                const isSelected = rival.id === selectedProfile.id;
                const isUnread = Boolean(thread?.unread);

                return (
                  <button
                    key={rival.id}
                    type="button"
                    onClick={() => {
                      setSelectedRivalId(rival.id);
                      if (isUnread) onMarkThreadRead(rival.id);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`w-full text-left px-3.5 py-3 rounded-xl flex items-center gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EEF2F9] ring-1 ring-slate-200/90'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    {/* Rival Initials Emblem */}
                    <div
                      className="relative w-10 h-10 rounded-xl flex items-center justify-center font-['Orbitron'] font-black text-xs text-white shrink-0 shadow-sm"
                      style={{
                        backgroundColor: status === 'locked' ? '#94A3B8' : rival.accentHex,
                      }}
                    >
                      {rival.initials}
                      {isUnread && (
                        <span
                          className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full ring-2 ring-white ${statusMeta.dotClass}`}
                        />
                      )}
                    </div>

                    {/* Name & Status */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-['Orbitron'] font-extrabold text-xs tracking-wide truncate ${
                            status === 'locked' ? 'text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {rival.name}
                        </span>
                        <span
                          className={`text-[9px] font-extrabold tracking-wider shrink-0 ${statusMeta.colorClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="text-[11px] truncate mt-1">
                        {rivalBossBadges?.[rival.id] === 'reclaimed' ? (
                          <span className="font-bold text-rose-600">
                            RECLAIMED BY {rival.name}
                          </span>
                        ) : (
                          <span className="text-slate-500">{rival.archetypeLabel}</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* RIGHT PANE: Spacious Challenge Detail */}
          <section className="flex-1 min-w-0 flex flex-col overflow-y-auto overscroll-contain bg-[#F4F6FA] p-5 sm:p-6 gap-4 sm:gap-5">
            {/* Card 1: Rival Identity + Message + Driving Style Intel */}
            <div className="shrink-0 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center font-['Orbitron'] font-black text-sm text-white shrink-0 shadow-sm"
                    style={{
                      backgroundColor: isLocked ? '#94A3B8' : selectedProfile.accentHex,
                    }}
                  >
                    {selectedProfile.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="font-['Orbitron'] font-black text-sm sm:text-base tracking-wide text-slate-900 leading-none">
                        {selectedProfile.name}
                      </h3>
                      <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider ${
                          STATUS_META[selectedThread.status].colorClass
                        }`}
                      >
                        {STATUS_META[selectedThread.status].label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1.5 flex items-center gap-2 flex-wrap">
                      <span>{selectedProfile.archetypeLabel}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-semibold text-slate-700">
                        {duelTrack.name} · 2 Laps
                      </span>
                    </div>
                  </div>
                </div>

                {(selectedThread.winsAgainst > 0 || selectedThread.lossesAgainst > 0) && (
                  <div className="text-right shrink-0 pl-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Record
                    </div>
                    <div className="font-['Orbitron'] font-bold text-xs text-slate-800 tabular-nums mt-1">
                      {selectedThread.winsAgainst}W – {selectedThread.lossesAgainst}L
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  {isLocked ? 'Unlock Requirement' : 'Challenge Message'}
                </div>
                <p className="text-[13px] sm:text-sm leading-relaxed text-slate-800 font-medium">
                  “{messageText}”
                </p>
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-start gap-2.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 shrink-0 mt-0.5">
                  Intel
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {selectedProfile.drivingStyleIntel}
                </p>
              </div>
            </div>

            {/* Card 2: Duel Stakes (Coin Wager + Boss Badge) */}
            <div className="shrink-0 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 flex flex-col gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              {/* Coin Wager Selector */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Coin Wager (2X Payout)
                  </div>
                  <div className="text-xs text-slate-600 mt-1 tabular-nums">
                    Win payout:{' '}
                    <strong className="text-slate-900 font-bold">
                      +{payoutCoins.toLocaleString()} Coins
                    </strong>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {WAGER_TIERS.map((tier) => {
                    const active = selectedWager === tier;
                    const affordable = coins >= tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        disabled={isLocked}
                        onClick={() => {
                          setStatusNotice(null);
                          onSelectWager(selectedProfile.id, tier);
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-['Orbitron'] font-bold tabular-nums border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : affordable
                              ? 'bg-[#F4F6FA] text-slate-700 border-slate-200 hover:border-slate-400'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        {tier.toLocaleString()}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Boss Badge Stake */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-slate-900 flex items-center justify-center shrink-0 border border-slate-200">
                    <BossBadgeIcon
                      rivalId={selectedProfile.id}
                      state={selectedBossBadgeStatus}
                      size={34}
                      glow={alreadyOwnsBossBadge}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Boss Emblem Stake
                    </div>
                    <div className="text-xs sm:text-[13px] font-bold text-slate-900 mt-0.5 truncate">
                      {isBossBadgeReclaimed ? (
                        <span className="text-rose-600">
                          RECLAIMED BY {selectedProfile.name} · {selectedProfile.bossBadgeName}
                        </span>
                      ) : alreadyOwnsBossBadge ? (
                        <span className="text-emerald-700">
                          OWNED: {selectedProfile.bossBadgeName}
                        </span>
                      ) : (
                        <span>WIN: {selectedProfile.bossBadgeName}</span>
                      )}
                    </div>
                    {isBossBadgeReclaimed ? (
                      <div className="text-[11px] font-semibold text-rose-600 mt-0.5">
                        Lost to {selectedProfile.name} — Win this rematch to reclaim it.
                      </div>
                    ) : alreadyOwnsBossBadge && !isLocked ? (
                      <div className="text-[11px] font-medium text-amber-700 mt-0.5">
                        Re-duel risk: losing revokes this emblem back to {selectedProfile.name}.
                      </div>
                    ) : null}
                    {canStakeBadge && stakeEquippedBadge && !isLocked && (
                      <div className="text-[11px] font-semibold text-rose-600 mt-0.5">
                        AT RISK: LOSE {equippedTitleSpec.label} IF DEFEATED (+500 Coin Bonus)
                      </div>
                    )}
                  </div>
                </div>

                {canStakeBadge && !isLocked && (
                  <button
                    type="button"
                    onClick={() => setStakeEquippedBadge((prev) => !prev)}
                    style={{ touchAction: 'manipulation' }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      stakeEquippedBadge
                        ? 'bg-rose-50 border-rose-300 text-rose-700'
                        : 'bg-[#F4F6FA] border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {stakeEquippedBadge ? 'Badge Staked' : 'Stake Equipped Badge'}
                  </button>
                )}
              </div>
            </div>

            {statusNotice && (
              <div className="shrink-0 text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5">
                {statusNotice}
              </div>
            )}

            {/* Action Buttons */}
            <div className="shrink-0 mt-auto pt-1 pb-1 flex items-center justify-end gap-3">
              {!isLocked && (
                <button
                  type="button"
                  onClick={handleDeclineClick}
                  style={{ touchAction: 'manipulation' }}
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-['Orbitron'] font-bold text-xs uppercase tracking-wider transition-colors active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  Decline
                </button>
              )}

              <button
                type="button"
                disabled={isLocked}
                onClick={handleAcceptClick}
                style={{ touchAction: 'manipulation' }}
                className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-['Orbitron'] font-black text-xs uppercase tracking-wider transition-colors active:scale-95 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shadow-sm"
              >
                {isLocked
                  ? 'Challenge Locked'
                  : selectedThread.status === 'rematch'
                    ? 'Accept 2-Lap Rematch'
                    : 'Accept 2-Lap Duel'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
