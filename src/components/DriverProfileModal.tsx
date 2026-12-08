import React, { useMemo, useRef, useState } from 'react';
import { Award, Check, Coins, Lock, Shield, Trophy, User, X } from 'lucide-react';
import {
  ACHIEVEMENT_CATEGORIES,
  AVATAR_EMBLEMS,
  AchievementCategoryId,
  AvatarId,
  DRIVER_TITLES,
  DriverProfileState,
  DriverTitleId,
  MASTER_ACHIEVEMENT_CARDS,
  MasterAchievementTierSpec,
  PLATE_STYLES,
  PlateStyleId,
  PlayerCareerState,
  RIVAL_PROFILES,
  RivalId,
  UNDERBODY_NEONS,
  UnderbodyNeonId,
  findMasterCardForCosmetic,
  getMasterAchievementProgress,
  getMasterAchievementSummary,
  sanitizeDriverNameInput,
  sanitizePlateTextInput,
} from '../types/game';
import { DriverAvatarIcon } from './DriverAvatarIcon';
import { BossBadgeIcon } from './BossBadgeIcon';

interface DriverProfileModalProps {
  profile: DriverProfileState;
  career: PlayerCareerState;
  coins: number;
  ownedCarsCount: number;
  maxedCarsCount: number;
  onUpdateProfile: (updater: (prev: DriverProfileState) => DriverProfileState) => void;
  onClaimMasterTier: (cardId: string, tierIndex: number, tierSpec: MasterAchievementTierSpec) => void;
  onClose: () => void;
  onPlayClick?: (variant?: 'click' | 'equip') => void;
}

type ProfileTab = 'profile' | 'badges' | 'career';
type AchievementFilter = 'all' | AchievementCategoryId;

function formatProgressNumber(val: number, unit?: string): string {
  if (unit === 's') {
    return `${val.toFixed(1)}s`;
  }
  const formatted = Math.floor(val).toLocaleString();
  return unit ? `${formatted}${unit === 'm' ? 'm' : ` ${unit}`}` : formatted;
}

function getPlatePreviewClasses(styleId: PlateStyleId): {
  outer: string;
  band: string;
  text: string;
  subText: string;
  bolt: string;
} {
  switch (styleId) {
    case 'carbon_fiber':
      return {
        outer:
          'bg-[repeating-linear-gradient(135deg,#1e2430_0px,#1e2430_4px,#111620_4px,#111620_8px)] border-slate-500 shadow-md',
        band: 'bg-slate-800 border-r border-slate-600 text-slate-200',
        text: 'text-white',
        subText: 'text-slate-400',
        bolt: 'bg-slate-400',
      };
    case 'neon_cyan':
      return {
        outer:
          'bg-gradient-to-b from-[#082032] to-[#04101a] border-cyan-500 shadow-[0_6px_20px_rgba(6,182,212,0.22)]',
        band: 'bg-cyan-500/20 border-r border-cyan-500/50 text-cyan-300',
        text: 'text-[#22D3EE]',
        subText: 'text-cyan-300/80',
        bolt: 'bg-cyan-400',
      };
    case 'gold_vip':
      return {
        outer:
          'bg-gradient-to-br from-[#fde047] via-[#eab308] to-[#b45309] border-amber-300 shadow-[0_6px_20px_rgba(234,179,8,0.24)]',
        band: 'bg-[#1c1303] border-r border-amber-300/50 text-[#FACC15]',
        text: 'text-[#1c1303]',
        subText: 'text-[#451a03]',
        bolt: 'bg-[#451a03]/70',
      };
    case 'classic_white':
    default:
      return {
        outer: 'bg-gradient-to-b from-white to-slate-100 border-slate-300 shadow-sm',
        band: 'bg-[#1d4ed8] border-r border-blue-900/30 text-white',
        text: 'text-[#0f172a]',
        subText: 'text-slate-500',
        bolt: 'bg-slate-400',
      };
  }
}

export const DriverProfileModal: React.FC<DriverProfileModalProps> = ({
  profile,
  career,
  coins,
  ownedCarsCount,
  maxedCarsCount,
  onUpdateProfile,
  onClaimMasterTier,
  onClose,
  onPlayClick,
}) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>('profile');
  const [activeCategory, setActiveCategory] = useState<AchievementFilter>('all');
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const achievementMeta = useMemo(() => {
    const summary = getMasterAchievementSummary(profile, career, ownedCarsCount, maxedCarsCount);
    const enrichedCards = MASTER_ACHIEVEMENT_CARDS.map((card) => {
      const prog = getMasterAchievementProgress(card, profile, career, ownedCarsCount, maxedCarsCount);
      const claimedTiersMap = profile.claimedTiers || {};
      const claimedCount = Math.min(4, Math.max(0, Number(claimedTiersMap[card.id]) || 0));
      return { card, prog, claimedCount };
    });
    return { summary, enrichedCards };
  }, [profile, career, ownedCarsCount, maxedCarsCount]);

  const visibleCards = useMemo(
    () =>
      activeCategory === 'all'
        ? achievementMeta.enrichedCards
        : achievementMeta.enrichedCards.filter((item) => item.card.category === activeCategory),
    [achievementMeta.enrichedCards, activeCategory]
  );

  const equippedTitleSpec =
    DRIVER_TITLES.find((t) => t.id === profile.equippedTitleId) ?? DRIVER_TITLES[0];
  const equippedNeonSpec =
    UNDERBODY_NEONS.find((n) => n.id === profile.equippedUnderbodyId) ?? UNDERBODY_NEONS[1];
  const plateTheme = getPlatePreviewClasses(profile.equippedPlateStyleId);

  const bossBadgeOrder: RivalId[] = ['bot_goku', 'bot_ghost', 'bot_erwin', 'bot_kira', 'bot_daddy'];
  const bossBadgesMap = profile.rivalBossBadges || {
    bot_goku: 'locked',
    bot_ghost: 'locked',
    bot_erwin: 'locked',
    bot_kira: 'locked',
    bot_daddy: 'locked',
  };
  const equippedBossBadgeId: RivalId | null =
    profile.equippedBossBadgeId && bossBadgesMap[profile.equippedBossBadgeId] === 'unlocked'
      ? profile.equippedBossBadgeId
      : null;
  const unlockedBossBadgesCount = bossBadgeOrder.filter(
    (id) => bossBadgesMap[id] === 'unlocked'
  ).length;

  const displayPlateText = (profile.plateText || 'RACER').toUpperCase();
  const activeAvatar =
    AVATAR_EMBLEMS.find((a) => a.id === profile.avatarId) || AVATAR_EMBLEMS[0];

  const handleSwitchTab = (tab: ProfileTab) => {
    onPlayClick?.('click');
    setActiveTab(tab);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const handleDriverNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = sanitizeDriverNameInput(e.target.value);
    onUpdateProfile((prev) => {
      const nextPlate = prev.plateTextCustom
        ? prev.plateText
        : sanitizePlateTextInput(cleaned || 'RACER');
      return { ...prev, driverName: cleaned, plateText: nextPlate };
    });
  };

  const handleDriverNameBlur = () => {
    onUpdateProfile((prev) => {
      const trimmed = prev.driverName.trim() || 'RACER';
      return {
        ...prev,
        driverName: trimmed,
        plateText: prev.plateTextCustom
          ? prev.plateText.trim() || 'RACER'
          : sanitizePlateTextInput(trimmed),
      };
    });
  };

  const handlePlateTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = sanitizePlateTextInput(e.target.value);
    onUpdateProfile((prev) => ({ ...prev, plateText: cleaned, plateTextCustom: true }));
  };

  const handlePlateTextBlur = () => {
    onUpdateProfile((prev) => {
      const trimmed = prev.plateText.trim();
      if (!trimmed) {
        return {
          ...prev,
          plateText: sanitizePlateTextInput(prev.driverName || 'RACER'),
          plateTextCustom: false,
        };
      }
      return { ...prev, plateText: trimmed };
    });
  };

  const handleSyncPlateWithName = () => {
    onPlayClick?.('click');
    onUpdateProfile((prev) => ({
      ...prev,
      plateText: sanitizePlateTextInput(prev.driverName || 'RACER'),
      plateTextCustom: false,
    }));
  };

  const handleSelectAvatar = (avatarId: AvatarId) => {
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, avatarId }));
  };

  const jumpToUnlockCard = (type: 'title' | 'plate' | 'underbody', id: string) => {
    const match = findMasterCardForCosmetic(type, id);
    onPlayClick?.('click');
    setActiveCategory('all');
    setActiveTab('career');
    if (match) {
      setHighlightedCardId(match.cardId);
      window.setTimeout(() => {
        const el = cardRefs.current[match.cardId];
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  };

  const handleEquipTitle = (titleId: DriverTitleId) => {
    if (!profile.unlockedTitleIds.includes(titleId)) {
      jumpToUnlockCard('title', titleId);
      return;
    }
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, equippedTitleId: titleId }));
  };

  const handleEquipPlateStyle = (plateStyleId: PlateStyleId) => {
    if (!profile.unlockedPlateStyleIds.includes(plateStyleId)) {
      jumpToUnlockCard('plate', plateStyleId);
      return;
    }
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, equippedPlateStyleId: plateStyleId }));
  };

  const handleEquipUnderbody = (underbodyId: UnderbodyNeonId) => {
    if (!profile.unlockedUnderbodyIds.includes(underbodyId)) {
      jumpToUnlockCard('underbody', underbodyId);
      return;
    }
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, equippedUnderbodyId: underbodyId }));
  };

  const handleToggleBossBadge = (rivalId: RivalId) => {
    if (bossBadgesMap[rivalId] !== 'unlocked') return;
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({
      ...prev,
      equippedBossBadgeId: prev.equippedBossBadgeId === rivalId ? null : rivalId,
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-sm select-none font-['Plus_Jakarta_Sans']"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onPlayClick?.('click');
          onClose();
        }
      }}
    >
      <div className="w-[92vw] max-w-[820px] h-[86vh] max-h-[640px] rounded-2xl bg-[#F8FAFC] text-[#0F172A] border border-slate-200 shadow-[0_28px_72px_rgba(2,6,23,0.45)] flex flex-col overflow-hidden">
        {/* Clean Light Header */}
        <header className="px-5 sm:px-6 pt-4 pb-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-slate-200"
              style={{ backgroundColor: activeAvatar.bgHex }}
            >
              <DriverAvatarIcon avatarId={profile.avatarId} size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {equippedBossBadgeId && (
                  <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={18} />
                )}
                <h1 className="font-['Orbitron'] font-black text-sm sm:text-base tracking-wide uppercase text-slate-900 truncate">
                  {profile.driverName || 'RACER'}
                </h1>
              </div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.1em] mt-0.5 truncate">
                {equippedTitleSpec.label}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="flex items-center gap-1.5 text-slate-800">
              <Coins className="w-4 h-4 text-amber-500" />
              <span className="font-['Orbitron'] text-xs sm:text-sm font-black tabular-nums">
                {coins.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                onPlayClick?.('click');
                onClose();
              }}
              aria-label="Close Profile"
              style={{ touchAction: 'manipulation' }}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition active:scale-95 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Clean 3-Tab Segmented Navigation */}
        <nav className="px-5 sm:px-6 bg-white border-b border-slate-200 flex items-center gap-6 shrink-0">
          <button
            type="button"
            onClick={() => handleSwitchTab('profile')}
            style={{ touchAction: 'manipulation' }}
            className={`py-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] border-b-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'profile'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab('badges')}
            style={{ touchAction: 'manipulation' }}
            className={`py-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] border-b-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'badges'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Boss Badges</span>
            <span className="text-[11px] font-semibold tabular-nums text-slate-400">
              {unlockedBossBadgesCount}/5
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab('career')}
            style={{ touchAction: 'manipulation' }}
            className={`py-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] border-b-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'career'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Career</span>
            {achievementMeta.summary.claimableCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-black tabular-nums leading-none">
                {achievementMeta.summary.claimableCount}
              </span>
            )}
          </button>
        </nav>

        {/* Scrollable Tab Body */}
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5"
          style={{ touchAction: 'pan-y' }}
        >
          {/* TAB 1: PROFILE */}
          {activeTab === 'profile' && (
            <div className="flex flex-col gap-6 max-w-3xl mx-auto">
              {/* Identity Inputs & Rear Plate Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="driver-name-input"
                        className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500"
                      >
                        Driver Name
                      </label>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {profile.driverName.length}/10
                      </span>
                    </div>
                    <input
                      id="driver-name-input"
                      type="text"
                      maxLength={10}
                      value={profile.driverName}
                      onChange={handleDriverNameChange}
                      onBlur={handleDriverNameBlur}
                      placeholder="RACER"
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200 focus:border-sky-500 focus:outline-none text-sm font-bold uppercase tracking-[0.1em] text-slate-900 select-text"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="plate-text-input"
                        className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500"
                      >
                        License Plate
                      </label>
                      <div className="flex items-center gap-2">
                        {profile.plateTextCustom && (
                          <button
                            type="button"
                            onClick={handleSyncPlateWithName}
                            className="text-[11px] font-semibold text-sky-600 hover:underline cursor-pointer"
                          >
                            Sync with name
                          </button>
                        )}
                        <span className="text-[11px] tabular-nums text-slate-400">
                          {profile.plateText.length}/8
                        </span>
                      </div>
                    </div>
                    <input
                      id="plate-text-input"
                      type="text"
                      maxLength={8}
                      value={profile.plateText}
                      onChange={handlePlateTextChange}
                      onBlur={handlePlateTextBlur}
                      placeholder="RACER"
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200 focus:border-sky-500 focus:outline-none text-sm font-bold uppercase tracking-[0.14em] text-slate-900 select-text"
                    />
                  </div>
                </div>

                {/* Live Plate Preview */}
                <div className="flex flex-col items-center justify-center rounded-xl bg-slate-900/95 p-4">
                  <div
                    className={`relative w-full max-w-[260px] h-[66px] rounded-lg border-2 flex overflow-hidden transition-all duration-200 ${plateTheme.outer}`}
                  >
                    <div
                      className={`w-9 shrink-0 flex flex-col items-center justify-center gap-0.5 ${plateTheme.band}`}
                    >
                      <span className="text-[8px] font-black tracking-widest">GT</span>
                      <span className="text-[9px] font-black tracking-wider">CM</span>
                    </div>
                    <div className="flex-1 flex flex-col items-center justify-center relative px-2">
                      <span
                        className={`absolute top-1.5 left-2 w-1.5 h-1.5 rounded-full ${plateTheme.bolt}`}
                      />
                      <span
                        className={`absolute top-1.5 right-2 w-1.5 h-1.5 rounded-full ${plateTheme.bolt}`}
                      />
                      <span
                        className={`text-xl font-black tracking-[0.18em] leading-none tabular-nums whitespace-nowrap ${plateTheme.text}`}
                        style={{ fontFamily: "'Orbitron', sans-serif" }}
                      >
                        {displayPlateText}
                      </span>
                      <span
                        className={`text-[8px] font-bold uppercase tracking-[0.22em] mt-1 whitespace-nowrap ${plateTheme.subText}`}
                      >
                        CHASE MASTER
                      </span>
                    </div>
                  </div>
                  {equippedNeonSpec.id !== 'none' && (
                    <div
                      className="mt-2.5 w-40 h-1 rounded-full"
                      style={{
                        backgroundColor: equippedNeonSpec.hex,
                        boxShadow: `0 0 12px ${equippedNeonSpec.hex}`,
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Avatar Emblem */}
              <section className="pt-5 border-t border-slate-200 flex flex-col gap-3">
                <h2 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">
                  Avatar Emblem
                </h2>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {AVATAR_EMBLEMS.map((emblem) => {
                    const selected = profile.avatarId === emblem.id;
                    return (
                      <button
                        key={emblem.id}
                        type="button"
                        onClick={() => handleSelectAvatar(emblem.id)}
                        style={{ touchAction: 'manipulation' }}
                        className={`rounded-xl p-2.5 flex flex-col items-center gap-1.5 border transition cursor-pointer active:scale-95 ${
                          selected
                            ? 'bg-sky-50 border-sky-500 text-sky-900'
                            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center"
                          style={{ backgroundColor: emblem.bgHex }}
                        >
                          <DriverAvatarIcon avatarId={emblem.id} size={18} />
                        </div>
                        <span className="text-[11px] font-bold whitespace-nowrap">
                          {emblem.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Driver Title */}
              <section className="pt-5 border-t border-slate-200 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">
                    Driver Title
                  </h2>
                  <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                    {profile.unlockedTitleIds.length}/{DRIVER_TITLES.length} Unlocked
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {DRIVER_TITLES.map((title) => {
                    const unlocked = profile.unlockedTitleIds.includes(title.id);
                    const equipped = profile.equippedTitleId === title.id;
                    return (
                      <button
                        key={title.id}
                        type="button"
                        onClick={() => handleEquipTitle(title.id)}
                        style={{ touchAction: 'manipulation' }}
                        className={`px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                          equipped
                            ? 'bg-sky-50 border-sky-500'
                            : unlocked
                              ? 'bg-white border-slate-200 hover:border-slate-300'
                              : 'bg-slate-100/80 border-slate-200/80 text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div
                            className={`text-[11px] font-extrabold uppercase tracking-[0.04em] truncate ${
                              unlocked ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {title.label}
                          </div>
                          {!unlocked && (
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              {title.unlockHint}
                            </div>
                          )}
                        </div>
                        {!unlocked ? (
                          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : equipped ? (
                          <Check className="w-4 h-4 text-sky-600 shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Plate Style & Underbody Neon Side-by-Side */}
              <div className="pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <section className="flex flex-col gap-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">
                    Plate Style
                  </h2>
                  <div className="grid grid-cols-2 gap-2">
                    {PLATE_STYLES.map((style) => {
                      const unlocked = profile.unlockedPlateStyleIds.includes(style.id);
                      const equipped = profile.equippedPlateStyleId === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => handleEquipPlateStyle(style.id)}
                          style={{ touchAction: 'manipulation' }}
                          className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                            equipped
                              ? 'bg-sky-50 border-sky-500'
                              : unlocked
                                ? 'bg-white border-slate-200 hover:border-slate-300'
                                : 'bg-slate-100/80 border-slate-200/80 text-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3.5 h-2.5 rounded-sm shrink-0 border border-slate-300"
                              style={{ backgroundColor: style.accentHex }}
                            />
                            <span className="text-xs font-semibold truncate">
                              {style.name}
                            </span>
                          </div>
                          {!unlocked ? (
                            <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                          ) : equipped ? (
                            <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="flex flex-col gap-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">
                    Underbody Glow
                  </h2>
                  <div className="grid grid-cols-2 gap-2">
                    {UNDERBODY_NEONS.map((neon) => {
                      const unlocked = profile.unlockedUnderbodyIds.includes(neon.id);
                      const equipped = profile.equippedUnderbodyId === neon.id;
                      return (
                        <button
                          key={neon.id}
                          type="button"
                          onClick={() => handleEquipUnderbody(neon.id)}
                          style={{ touchAction: 'manipulation' }}
                          className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                            equipped
                              ? 'bg-sky-50 border-sky-500'
                              : unlocked
                                ? 'bg-white border-slate-200 hover:border-slate-300'
                                : 'bg-slate-100/80 border-slate-200/80 text-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0 border border-slate-300"
                              style={{ backgroundColor: neon.hex }}
                            />
                            <span className="text-xs font-semibold truncate">{neon.name}</span>
                          </div>
                          {!unlocked ? (
                            <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                          ) : equipped ? (
                            <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: BOSS BADGES */}
          {activeTab === 'badges' && (
            <div className="flex flex-col gap-4 max-w-3xl mx-auto">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-sm font-extrabold uppercase tracking-[0.08em] text-slate-900">
                    Rival Boss Emblems
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Defeat rivals in 1v1 Inbox duels to claim their emblem. Losing a rematch revokes it.
                  </p>
                </div>
                <span className="text-xs font-bold tabular-nums text-sky-700">
                  {unlockedBossBadgesCount} / 5 Claimed
                </span>
              </div>

              <div className="flex flex-col divide-y divide-slate-200 bg-white rounded-xl border border-slate-200 overflow-hidden">
                {bossBadgeOrder.map((rivalId) => {
                  const rival =
                    RIVAL_PROFILES.find((r) => r.id === rivalId) || RIVAL_PROFILES[0];
                  const badgeState = bossBadgesMap[rivalId] || 'locked';
                  const isUnlocked = badgeState === 'unlocked';
                  const isReclaimed = badgeState === 'reclaimed';
                  const isEquipped = isUnlocked && equippedBossBadgeId === rivalId;

                  return (
                    <div
                      key={rivalId}
                      className={`px-4 py-3.5 flex items-center justify-between gap-4 transition ${
                        isEquipped
                          ? 'bg-sky-50/70'
                          : isReclaimed
                            ? 'bg-rose-50/50'
                            : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-slate-900 flex items-center justify-center shrink-0">
                          <BossBadgeIcon
                            rivalId={rivalId}
                            state={badgeState}
                            size={36}
                            glow={isUnlocked}
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-slate-900">
                              {rival.bossBadgeName}
                            </span>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              · {rival.name}
                            </span>
                          </div>

                          {isReclaimed ? (
                            <p className="text-xs text-rose-600 font-semibold mt-0.5">
                              RECLAIMED BY {rival.name} — Win a rematch to reclaim
                            </p>
                          ) : isUnlocked ? (
                            <p className="text-xs text-slate-500 mt-0.5">
                              {isEquipped
                                ? 'Active on Starting Grid, Race Tag & Results'
                                : `Claimed by defeating ${rival.name} in 1v1 Showdown`}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-400 mt-0.5">
                              Defeat {rival.name} in 1v1 Inbox to unlock
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {isUnlocked ? (
                          <button
                            type="button"
                            onClick={() => handleToggleBossBadge(rivalId)}
                            style={{ touchAction: 'manipulation' }}
                            className={`px-4 py-2 rounded-lg text-xs font-['Orbitron'] font-bold uppercase tracking-wider transition cursor-pointer active:scale-95 whitespace-nowrap ${
                              isEquipped
                                ? 'bg-sky-600 text-white hover:bg-sky-700'
                                : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                            }`}
                          >
                            {isEquipped ? 'Equipped' : 'Equip'}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider ${
                              isReclaimed ? 'text-rose-600' : 'text-slate-400'
                            }`}
                          >
                            <Lock className="w-3.5 h-3.5" />
                            {isReclaimed ? 'Revoked' : 'Locked'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: CAREER */}
          {activeTab === 'career' && (
            <div className="flex flex-col gap-5 max-w-3xl mx-auto">
              {/* Clean 4-Metric Lifetime Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 bg-white rounded-xl border border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Races
                  </div>
                  <div className="font-['Orbitron'] text-lg font-black tabular-nums text-slate-900 mt-0.5">
                    {career.totalRaces.toLocaleString()}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Wins
                  </div>
                  <div className="font-['Orbitron'] text-lg font-black tabular-nums text-amber-600 mt-0.5">
                    {career.totalWins.toLocaleString()}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Drift Distance
                  </div>
                  <div className="font-['Orbitron'] text-lg font-black tabular-nums text-sky-700 mt-0.5">
                    {Math.floor(profile.stats.totalDriftMeters).toLocaleString()}m
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Top Speed
                  </div>
                  <div className="font-['Orbitron'] text-lg font-black tabular-nums text-slate-900 mt-0.5">
                    {Math.round(profile.stats.topSpeedKmh)} KMH
                  </div>
                </div>
              </div>

              {/* Filter Row */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick?.('click');
                      setActiveCategory('all');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      activeCategory === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All
                  </button>
                  {ACHIEVEMENT_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        onPlayClick?.('click');
                        setActiveCategory(cat.id);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        activeCategory === cat.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <span className="text-xs font-semibold tabular-nums text-slate-500">
                  {achievementMeta.summary.totalClaimedTiers} / 40 Tiers
                </span>
              </div>

              {/* Clean Achievement List */}
              <div className="flex flex-col gap-2.5">
                {visibleCards.map(({ card, prog, claimedCount }) => {
                  const activeTier = prog.currentTierSpec;
                  const isHighlighted = highlightedCardId === card.id;
                  const pct = prog.isMaxed
                    ? 100
                    : Math.min(100, Math.round((prog.currentValue / Math.max(1, activeTier.target)) * 100));

                  return (
                    <article
                      key={card.id}
                      ref={(el) => {
                        cardRefs.current[card.id] = el;
                      }}
                      className={`rounded-xl bg-white border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                        isHighlighted
                          ? 'border-sky-500 ring-2 ring-sky-200'
                          : prog.isClaimable
                            ? 'border-amber-400 bg-amber-50/40'
                            : 'border-slate-200'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Award
                            className={`w-4 h-4 shrink-0 ${
                              prog.isMaxed
                                ? 'text-emerald-600'
                                : prog.isClaimable
                                  ? 'text-amber-500'
                                  : 'text-slate-400'
                            }`}
                          />
                          <h3 className="text-sm font-extrabold text-slate-900">{card.title}</h3>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            · {prog.isMaxed ? 'Maxed' : activeTier.tierLabel} ({claimedCount}/4)
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {prog.isMaxed ? card.description : activeTier.goalText}
                        </p>

                        <div className="mt-2.5 flex items-center gap-3">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                prog.isMaxed
                                  ? 'bg-emerald-500'
                                  : prog.isClaimable
                                    ? 'bg-amber-500'
                                    : 'bg-sky-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-bold tabular-nums text-slate-600 shrink-0">
                            {formatProgressNumber(prog.currentValue, activeTier.unit)} /{' '}
                            {formatProgressNumber(activeTier.target, activeTier.unit)}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1.5">
                        {prog.isMaxed ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                            <Check className="w-4 h-4" />
                            Completed
                          </span>
                        ) : prog.isClaimable ? (
                          <button
                            type="button"
                            onClick={() => onClaimMasterTier(card.id, activeTier.tier, activeTier)}
                            style={{ touchAction: 'manipulation' }}
                            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-['Orbitron'] font-black text-xs uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
                          >
                            Claim +{activeTier.rewardCoins.toLocaleString()}
                          </button>
                        ) : (
                          <div className="text-right">
                            <div className="text-xs font-bold tabular-nums text-amber-600">
                              +{activeTier.rewardCoins.toLocaleString()} Coins
                            </div>
                            {activeTier.rewardCosmetic && (
                              <div className="text-[11px] text-slate-500">
                                + {activeTier.rewardCosmetic.label}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
