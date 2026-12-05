import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Coins,
  Crown,
  Lock,
  Sparkles,
  Tag,
  Trophy,
  User,
} from 'lucide-react';
import {
  ACHIEVEMENT_CATEGORIES,
  AVATAR_EMBLEMS,
  AchievementCategoryId,
  AvatarId,
  BODY_KITS,
  DRIVER_TITLES,
  DriverProfileState,
  DriverTitleId,
  MASTER_ACHIEVEMENT_CARDS,
  MasterAchievementCardSpec,
  MasterAchievementTierSpec,
  PLATE_STYLES,
  PlateStyleId,
  PlayerCareerState,
  UNDERBODY_NEONS,
  UnderbodyNeonId,
  findMasterCardForCosmetic,
  getMasterAchievementProgress,
  getMasterAchievementSummary,
  sanitizeDriverNameInput,
  sanitizePlateTextInput,
} from '../types/game';
import { DriverAvatarIcon } from './DriverAvatarIcon';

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

type ProfileTab = 'identity' | 'achievements';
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
          'bg-[repeating-linear-gradient(135deg,#181c24_0px,#181c24_4px,#0e1117_4px,#0e1117_8px)] border-slate-500/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_10px_28px_rgba(0,0,0,0.6)]',
        band: 'bg-slate-800/95 border-r border-slate-600/80 text-slate-300',
        text: 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]',
        subText: 'text-slate-400',
        bolt: 'bg-slate-400/80',
      };
    case 'neon_cyan':
      return {
        outer:
          'bg-gradient-to-b from-[#071824] via-[#04101a] to-[#02080f] border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.38),inset_0_0_14px_rgba(34,211,238,0.18)]',
        band: 'bg-cyan-500/20 border-r border-cyan-400/60 text-cyan-300',
        text: 'text-[#22D3EE] drop-shadow-[0_0_10px_rgba(34,211,238,0.75)]',
        subText: 'text-cyan-300/75',
        bolt: 'bg-cyan-300/80',
      };
    case 'gold_vip':
      return {
        outer:
          'bg-gradient-to-br from-[#fde047] via-[#eab308] to-[#a16207] border-[#fef08a] shadow-[0_0_26px_rgba(250,204,21,0.35),inset_0_1px_0_rgba(255,255,255,0.65)]',
        band: 'bg-[#1e1605] border-r border-[#fde047]/60 text-[#FACC15]',
        text: 'text-[#1c1303] drop-shadow-[0_1px_0_rgba(254,240,138,0.55)]',
        subText: 'text-[#3b2906]',
        bolt: 'bg-[#3b2906]/75',
      };
    case 'classic_white':
    default:
      return {
        outer:
          'bg-gradient-to-b from-[#f8fafc] via-[#e2e8f0] to-[#cbd5e1] border-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_24px_rgba(0,0,0,0.45)]',
        band: 'bg-[#1d4ed8] border-r border-blue-900/40 text-white',
        text: 'text-[#0f172a] drop-shadow-[0_1px_0_rgba(255,255,255,0.7)]',
        subText: 'text-slate-600',
        bolt: 'bg-slate-500/70',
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
  const [activeTab, setActiveTab] = useState<ProfileTab>('identity');
  const [activeCategory, setActiveCategory] = useState<AchievementFilter>('all');
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const leftColScrollRef = useRef<HTMLDivElement | null>(null);
  const rightColScrollRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const achievementMeta = useMemo(() => {
    const summary = getMasterAchievementSummary(profile, career, ownedCarsCount, maxedCarsCount);
    const categoryClaimable: Record<AchievementCategoryId, number> = {
      speed_nitro: 0,
      drift_mastery: 0,
      race_wins: 0,
      garage: 0,
    };
    const categoryClaimedTiers: Record<AchievementCategoryId, number> = {
      speed_nitro: 0,
      drift_mastery: 0,
      race_wins: 0,
      garage: 0,
    };
    const categoryTotalTiers: Record<AchievementCategoryId, number> = {
      speed_nitro: 0,
      drift_mastery: 0,
      race_wins: 0,
      garage: 0,
    };

    const enrichedCards = MASTER_ACHIEVEMENT_CARDS.map((card) => {
      const prog = getMasterAchievementProgress(card, profile, career, ownedCarsCount, maxedCarsCount);
      const claimedTiersMap = profile.claimedTiers || {};
      const claimedCount = Math.min(4, Math.max(0, Number(claimedTiersMap[card.id]) || 0));
      categoryClaimedTiers[card.category] += claimedCount;
      categoryTotalTiers[card.category] += 4;
      if (prog.isClaimable) {
        categoryClaimable[card.category] += 1;
      }
      return { card, prog, claimedCount };
    });

    return { summary, categoryClaimable, categoryClaimedTiers, categoryTotalTiers, enrichedCards };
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
  const equippedPlateSpec =
    PLATE_STYLES.find((p) => p.id === profile.equippedPlateStyleId) ?? PLATE_STYLES[0];
  const equippedNeonSpec =
    UNDERBODY_NEONS.find((n) => n.id === profile.equippedUnderbodyId) ?? UNDERBODY_NEONS[1];
  const plateTheme = getPlatePreviewClasses(profile.equippedPlateStyleId);

  const handleSwitchTab = (tab: ProfileTab) => {
    onPlayClick?.('click');
    setActiveTab(tab);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    if (leftColScrollRef.current) {
      leftColScrollRef.current.scrollTop = 0;
    }
    if (rightColScrollRef.current) {
      rightColScrollRef.current.scrollTop = 0;
    }
  };

  const handleDriverNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = sanitizeDriverNameInput(e.target.value);
    onUpdateProfile((prev) => {
      const nextPlate = prev.plateTextCustom
        ? prev.plateText
        : sanitizePlateTextInput(cleaned || 'RACER');
      return {
        ...prev,
        driverName: cleaned,
        plateText: nextPlate,
      };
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
    onUpdateProfile((prev) => ({
      ...prev,
      plateText: cleaned,
      plateTextCustom: true,
    }));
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
      return {
        ...prev,
        plateText: trimmed,
      };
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
    setActiveTab('achievements');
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

  const displayPlateText = (profile.plateText || 'RACER').toUpperCase();
  const totalUnlockedCosmetics =
    profile.unlockedTitleIds.length +
    profile.unlockedPlateStyleIds.length +
    profile.unlockedUnderbodyIds.length;
  const maxCosmeticsCount =
    DRIVER_TITLES.length + PLATE_STYLES.length + UNDERBODY_NEONS.length;

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex flex-col bg-[#060911]/98 text-white select-none overflow-hidden"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.85rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.85rem, env(safe-area-inset-right))',
      }}
    >
      {/* Sticky Header + Sub-Tabs Bar */}
      <div className="w-full max-w-6xl mx-auto shrink-0 border-b border-white/10 pb-2.5 mb-2.5">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onPlayClick?.('click');
              onClose();
            }}
            style={{ touchAction: 'manipulation' }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-bold uppercase tracking-[0.12em] text-white transition active:scale-95 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Lobby</span>
          </button>

          <h1
            className="text-[16px] sm:text-[19px] font-black uppercase tracking-[0.16em] text-white text-center"
            style={{ fontFamily: "'Orbitron', sans-serif" }}
          >
            DRIVER PROFILE
          </h1>

          <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-amber-400/35 shrink-0">
            <Coins className="w-3.5 h-3.5 text-[#FACC15]" />
            <span
              className="text-xs sm:text-sm font-black tabular-nums text-[#FACC15]"
              style={{ fontFamily: "'Orbitron', sans-serif" }}
            >
              {coins.toLocaleString()}
            </span>
          </div>
        </header>

        {/* Sub-Tabs Row */}
        <nav className="flex items-center justify-center gap-2.5 mt-2.5">
          <button
            type="button"
            onClick={() => handleSwitchTab('identity')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer border ${
              activeTab === 'identity'
                ? 'bg-[#22D3EE]/15 border-[#22D3EE] text-white shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                : 'bg-slate-900/75 border-white/10 text-[#94A3B8] hover:text-white hover:border-white/25'
            }`}
          >
            <User className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Identity &amp; Garage Card</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab('achievements')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer border ${
              activeTab === 'achievements'
                ? 'bg-[#FACC15]/15 border-[#FACC15] text-white shadow-[0_0_18px_rgba(250,204,21,0.2)]'
                : 'bg-slate-900/75 border-white/10 text-[#94A3B8] hover:text-white hover:border-white/25'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-[#FACC15]" />
            <span>Achievements (40)</span>
            {achievementMeta.summary.claimableCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-[#FACC15] text-slate-950 text-[10px] font-black tabular-nums leading-none">
                {achievementMeta.summary.claimableCount}
              </span>
            )}
          </button>
        </nav>
      </div>

      {/* Smooth Scrollable Content Area with independent column scroll on Identity tab */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 min-h-0 w-full max-w-6xl mx-auto overscroll-contain pt-0.5 pr-1 ${
          activeTab === 'identity'
            ? 'overflow-y-auto md:overflow-hidden pb-[28px] md:pb-0'
            : 'overflow-y-auto pb-[28px]'
        }`}
        style={{ touchAction: 'pan-y' }}
      >
        {activeTab === 'identity' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start md:h-full">
            {/* LEFT COLUMN — DRIVER IDENTITY (Pinned / Independently Scrollable, Zero Empty Void) */}
            <div
              ref={leftColScrollRef}
              className="md:h-full md:overflow-y-auto md:overscroll-contain md:pr-1 md:pb-[28px]"
              style={{ touchAction: 'pan-y' }}
            >
              <section className="rounded-2xl bg-[#0B1220]/95 border border-white/12 p-4 sm:p-5 flex flex-col gap-4">
                <div className="flex flex-col gap-4">
                {/* Card Header */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2
                      className="text-[16px] sm:text-[18px] font-bold uppercase tracking-[0.14em] text-white"
                      style={{ fontFamily: "'Orbitron', sans-serif" }}
                    >
                      DRIVER IDENTITY
                    </h2>
                    <p className="text-[12px] text-[#94A3B8] mt-0.5">
                      Customize name, plate, and emblem
                    </p>
                  </div>
                  <div
                    className="px-3 py-1.5 rounded-lg border text-[11px] font-bold uppercase tracking-[0.12em] whitespace-nowrap"
                    style={{
                      color: equippedTitleSpec.accentHex,
                      borderColor: `${equippedTitleSpec.accentHex}55`,
                      backgroundColor: `${equippedTitleSpec.accentHex}14`,
                    }}
                  >
                    ★ {equippedTitleSpec.label}
                  </div>
                </div>

                {/* Name & Plate Inputs */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="driver-name-input"
                        className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]"
                      >
                        Driver Name
                      </label>
                      <span className="text-[12px] tabular-nums text-[#94A3B8]">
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
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-white/15 focus:border-[#22D3EE] focus:outline-none text-sm font-bold uppercase tracking-[0.1em] text-white placeholder:text-slate-600 select-text"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="plate-text-input"
                        className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]"
                      >
                        Plate Text
                      </label>
                      <div className="flex items-center gap-2">
                        {profile.plateTextCustom && (
                          <button
                            type="button"
                            onClick={handleSyncPlateWithName}
                            className="text-[11px] font-semibold text-[#22D3EE] hover:underline cursor-pointer"
                          >
                            Sync
                          </button>
                        )}
                        <span className="text-[12px] tabular-nums text-[#94A3B8]">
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
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-white/15 focus:border-[#FACC15] focus:outline-none text-sm font-bold uppercase tracking-[0.14em] text-white placeholder:text-slate-600 select-text"
                    />
                  </div>
                </div>

                {/* Live Rear Number Plate Preview (Never clipped, with Underbody Neon Reflection Bar) */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]">
                      Live Rear Plate Preview
                    </span>
                    <span className="text-[11px] font-semibold text-[#22D3EE]">
                      {equippedPlateSpec.name}
                    </span>
                  </div>
                  <div className="relative rounded-xl bg-slate-950/90 border border-white/10 p-4 flex flex-col items-center justify-center overflow-hidden">
                    <div
                      className={`relative w-full max-w-[290px] h-[72px] rounded-lg border-2 flex overflow-hidden transition-all duration-200 ${plateTheme.outer}`}
                    >
                      {/* Left Club Strip */}
                      <div
                        className={`w-10 shrink-0 flex flex-col items-center justify-center gap-0.5 ${plateTheme.band}`}
                      >
                        <span className="text-[9px] font-black tracking-widest">GT</span>
                        <span className="text-[10px] font-black tracking-wider">CM</span>
                      </div>

                      {/* Embossed Plate Characters */}
                      <div className="flex-1 flex flex-col items-center justify-center relative px-3">
                        <span
                          className={`absolute top-1.5 left-2.5 w-1.5 h-1.5 rounded-full ${plateTheme.bolt}`}
                        />
                        <span
                          className={`absolute top-1.5 right-2.5 w-1.5 h-1.5 rounded-full ${plateTheme.bolt}`}
                        />
                        <span
                          className={`text-[23px] font-black tracking-[0.2em] leading-none tabular-nums whitespace-nowrap ${plateTheme.text}`}
                          style={{ fontFamily: "'Orbitron', sans-serif" }}
                        >
                          {displayPlateText}
                        </span>
                        <span
                          className={`text-[9px] font-bold uppercase tracking-[0.24em] mt-1.5 whitespace-nowrap ${plateTheme.subText}`}
                        >
                          CHASE MASTER
                        </span>
                      </div>
                    </div>

                    {/* Subtle Underbody Neon Preview Strip beneath the bumper plate */}
                    {equippedNeonSpec.id !== 'none' && (
                      <div
                        className="mt-3 w-48 h-1.5 rounded-full transition-all duration-300"
                        style={{
                          backgroundColor: equippedNeonSpec.hex,
                          boxShadow: `0 0 14px ${equippedNeonSpec.hex}, 0 0 24px ${equippedNeonSpec.hex}`,
                        }}
                      />
                    )}
                  </div>
                </div>

                {/* 6 Selectable Avatar Emblems (3-Column Spacious Cards with Full Readable Names: Apex, Turbo, Crown, Nitro, Surge, Shield) */}
                <div className="flex flex-col gap-2.5">
                  <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]">
                    Avatar Emblem
                  </span>
                  <div className="grid grid-cols-3 gap-3">
                    {AVATAR_EMBLEMS.map((emblem) => {
                      const selected = profile.avatarId === emblem.id;
                      return (
                        <button
                          key={emblem.id}
                          type="button"
                          onClick={() => handleSelectAvatar(emblem.id)}
                          className={`rounded-xl p-3 flex items-center gap-2.5 border transition cursor-pointer active:scale-95 ${
                            selected
                              ? 'bg-[#22D3EE]/15 border-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.22)]'
                              : 'bg-slate-950/75 border-white/12 hover:border-white/30'
                          }`}
                        >
                          <div
                            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-white/10"
                            style={{ backgroundColor: emblem.bgHex }}
                          >
                            <DriverAvatarIcon avatarId={emblem.id} size={20} />
                          </div>
                          <div className="flex flex-col items-start min-w-0">
                            <span className="text-xs font-bold text-white whitespace-nowrap">
                              {emblem.name}
                            </span>
                            <span
                              className="text-[10px] font-semibold whitespace-nowrap"
                              style={{ color: selected ? '#22D3EE' : '#94A3B8' }}
                            >
                              {selected ? 'Active' : 'Select'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Bottom Equipped Loadout & Unlock Progress Summary (Balances Left & Right Column Heights) */}
              <div className="rounded-xl bg-slate-950/85 border border-white/10 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]">
                    Profile Cosmetics Unlocked
                  </span>
                  <span className="text-xs font-black tabular-nums text-[#FACC15]">
                    {totalUnlockedCosmetics} / {maxCosmeticsCount}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#22D3EE] to-[#FACC15] transition-all duration-300"
                    style={{
                      width: `${Math.round((totalUnlockedCosmetics / maxCosmeticsCount) * 100)}%`,
                    }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                  <div className="rounded-lg bg-slate-900/80 border border-white/8 px-3 py-2 flex items-center justify-between">
                    <span className="text-[11px] text-[#94A3B8] font-medium">Active Neon</span>
                    <span
                      className="text-[11px] font-bold whitespace-nowrap"
                      style={{
                        color:
                          equippedNeonSpec.id === 'none' ? '#94A3B8' : equippedNeonSpec.hex,
                      }}
                    >
                      {equippedNeonSpec.name}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 border border-white/8 px-3 py-2 flex items-center justify-between">
                    <span className="text-[11px] text-[#94A3B8] font-medium">Achievements</span>
                    <span className="text-[11px] font-bold tabular-nums text-[#22D3EE]">
                      {achievementMeta.summary.totalClaimedTiers} / 40
                    </span>
                  </div>
                </div>
              </div>
              </section>
            </div>

            {/* RIGHT COLUMN — EQUIPPED FLEX & LIFETIME STATS (Independently Scrollable, Zero Truncation) */}
            <div
              ref={rightColScrollRef}
              className="md:h-full md:overflow-y-auto md:overscroll-contain md:pr-1 md:pb-[28px]"
              style={{ touchAction: 'pan-y' }}
            >
              <section className="rounded-2xl bg-[#0B1220]/95 border border-white/12 p-4 sm:p-5 flex flex-col gap-5">
                <div className="flex flex-col gap-5">
                <div>
                  <h2
                    className="text-[16px] sm:text-[18px] font-bold uppercase tracking-[0.14em] text-white"
                    style={{ fontFamily: "'Orbitron', sans-serif" }}
                  >
                    EQUIPPED FLEX &amp; STATS
                  </h2>
                  <p className="text-[12px] text-[#94A3B8] mt-0.5">
                    Equip titles, plates, and underbody glow
                  </p>
                </div>

                {/* Equipped Title Selector — Spacious 2-Column Wide Cards */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]">
                      Equipped Title
                    </span>
                    <span className="text-[11px] font-bold tabular-nums text-[#22D3EE]">
                      {profile.unlockedTitleIds.length}/{DRIVER_TITLES.length} Unlocked
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {DRIVER_TITLES.map((title) => {
                      const unlocked = profile.unlockedTitleIds.includes(title.id);
                      const equipped = profile.equippedTitleId === title.id;
                      return (
                        <button
                          key={title.id}
                          type="button"
                          onClick={() => handleEquipTitle(title.id)}
                          className={`p-3 rounded-xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                            equipped
                              ? 'bg-[#22D3EE]/15 border-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                              : unlocked
                                ? 'bg-slate-950/80 border-white/12 hover:border-white/30'
                                : 'bg-slate-950/45 border-white/8 opacity-70 hover:opacity-95 hover:border-[#FACC15]/40'
                          }`}
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <span
                              className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.05em] leading-snug"
                              style={{ color: unlocked ? title.accentHex : '#94A3B8' }}
                            >
                              {title.label}
                            </span>
                            <span className="text-[10px] text-[#94A3B8] leading-tight">
                              {unlocked
                                ? equipped
                                  ? 'Equipped'
                                  : 'Tap to equip'
                                : `${title.unlockHint}`}
                            </span>
                          </div>
                          {!unlocked ? (
                            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          ) : equipped ? (
                            <Check className="w-4 h-4 text-[#22D3EE] shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Plate Style Selector — Spacious 2-Column Wide Cards */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]">
                      Plate Style
                    </span>
                    <span className="text-[11px] font-bold tabular-nums text-[#22D3EE]">
                      {profile.unlockedPlateStyleIds.length}/{PLATE_STYLES.length} Unlocked
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {PLATE_STYLES.map((style) => {
                      const unlocked = profile.unlockedPlateStyleIds.includes(style.id);
                      const equipped = profile.equippedPlateStyleId === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => handleEquipPlateStyle(style.id)}
                          className={`p-3 rounded-xl border text-left transition flex items-center justify-between gap-2.5 cursor-pointer ${
                            equipped
                              ? 'bg-[#22D3EE]/15 border-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                              : unlocked
                                ? 'bg-slate-950/80 border-white/12 hover:border-white/30'
                                : 'bg-slate-950/45 border-white/8 opacity-70 hover:opacity-95 hover:border-[#FACC15]/40'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-4 h-2.5 rounded-sm shrink-0 border border-white/20"
                              style={{ backgroundColor: style.accentHex }}
                            />
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <span className="text-xs font-bold text-white leading-snug">
                                {style.name}
                              </span>
                              <span className="text-[10px] text-[#94A3B8] leading-tight">
                                {unlocked
                                  ? equipped
                                    ? 'Equipped'
                                    : 'Tap to equip'
                                  : `${style.unlockHint}`}
                              </span>
                            </div>
                          </div>
                          {!unlocked ? (
                            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          ) : equipped ? (
                            <Check className="w-4 h-4 text-[#22D3EE] shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Underbody Neon Selector — Spacious 2-Column Wide Cards */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]">
                      Underbody Neon
                    </span>
                    <span className="text-[11px] font-bold tabular-nums text-[#22D3EE]">
                      {profile.unlockedUnderbodyIds.length}/{UNDERBODY_NEONS.length} Unlocked
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {UNDERBODY_NEONS.map((neon) => {
                      const unlocked = profile.unlockedUnderbodyIds.includes(neon.id);
                      const equipped = profile.equippedUnderbodyId === neon.id;
                      return (
                        <button
                          key={neon.id}
                          type="button"
                          onClick={() => handleEquipUnderbody(neon.id)}
                          className={`p-3 rounded-xl border text-left transition flex items-center justify-between gap-2.5 cursor-pointer ${
                            equipped
                              ? 'bg-[#22D3EE]/15 border-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                              : unlocked
                                ? 'bg-slate-950/80 border-white/12 hover:border-white/30'
                                : 'bg-slate-950/45 border-white/8 opacity-70 hover:opacity-95 hover:border-[#FACC15]/40'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: neon.hex,
                                boxShadow:
                                  neon.id === 'none' ? 'none' : `0 0 10px ${neon.hex}`,
                              }}
                            />
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <span className="text-xs font-bold text-white leading-snug">
                                {neon.name}
                              </span>
                              <span className="text-[10px] text-[#94A3B8] leading-tight">
                                {unlocked
                                  ? equipped
                                    ? 'Equipped'
                                    : 'Tap to equip'
                                  : `${neon.unlockHint}`}
                              </span>
                            </div>
                          </div>
                          {!unlocked ? (
                            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          ) : equipped ? (
                            <Check className="w-4 h-4 text-[#22D3EE] shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 5-Stat Lifetime Summary Row — Clean Single-Line Labels (Races, Wins, Drift, Top KMH, Cars) */}
              <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.08em]">
                  Lifetime Career Stats
                </span>
                <div className="grid grid-cols-5 gap-2.5">
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium whitespace-nowrap">
                      Races
                    </span>
                    <span className="text-sm sm:text-base font-black tabular-nums text-[#22D3EE] whitespace-nowrap">
                      {career.totalRaces.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium whitespace-nowrap">
                      Wins
                    </span>
                    <span className="text-sm sm:text-base font-black tabular-nums text-[#FACC15] whitespace-nowrap">
                      {career.totalWins.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium whitespace-nowrap">
                      Drift
                    </span>
                    <span className="text-sm sm:text-base font-black tabular-nums text-[#22D3EE] whitespace-nowrap">
                      {Math.floor(profile.stats.totalDriftMeters).toLocaleString()}m
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium whitespace-nowrap">
                      Top KMH
                    </span>
                    <span className="text-sm sm:text-base font-black tabular-nums text-[#22D3EE] whitespace-nowrap">
                      {Math.round(profile.stats.topSpeedKmh)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium whitespace-nowrap">
                      Cars
                    </span>
                    <span className="text-sm sm:text-base font-black tabular-nums text-[#FACC15] whitespace-nowrap">
                      {ownedCarsCount}/{BODY_KITS.length}
                    </span>
                  </div>
                </div>
              </div>
              </section>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* 4 Achievement Category Filter Pills + Completed Counter on Single Clean Row */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onPlayClick?.('click');
                    setActiveCategory('all');
                    setHighlightedCardId(null);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-bold uppercase tracking-[0.1em] border transition cursor-pointer ${
                    activeCategory === 'all'
                      ? 'bg-[#22D3EE]/18 border-[#22D3EE] text-white'
                      : 'bg-slate-900/80 border-white/12 text-[#94A3B8] hover:text-white hover:border-white/25'
                  }`}
                >
                  <span>All 10</span>
                  <span className="text-[11px] font-bold tabular-nums text-[#22D3EE]">
                    {achievementMeta.summary.totalClaimedTiers}/40
                  </span>
                  {achievementMeta.summary.claimableCount > 0 && (
                    <span className="w-2 h-2 rounded-full bg-[#FACC15] shadow-[0_0_8px_#FACC15]" />
                  )}
                </button>

                {ACHIEVEMENT_CATEGORIES.map((cat) => {
                  const isActive = activeCategory === cat.id;
                  const readyCount = achievementMeta.categoryClaimable[cat.id];
                  const claimedTiersCount = achievementMeta.categoryClaimedTiers[cat.id];
                  const totalTiersCount = achievementMeta.categoryTotalTiers[cat.id];
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        onPlayClick?.('click');
                        setActiveCategory(cat.id);
                        setHighlightedCardId(null);
                      }}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-bold uppercase tracking-[0.1em] border transition cursor-pointer ${
                        isActive
                          ? 'bg-[#22D3EE]/18 border-[#22D3EE] text-white'
                          : 'bg-slate-900/80 border-white/12 text-[#94A3B8] hover:text-white hover:border-white/25'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className="text-[11px] font-bold tabular-nums text-[#22D3EE]">
                        {claimedTiersCount}/{totalTiersCount}
                      </span>
                      {readyCount > 0 && (
                        <span className="w-2 h-2 rounded-full bg-[#FACC15] shadow-[0_0_8px_#FACC15]" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="text-[12px] font-semibold text-[#94A3B8]">
                Master Progress{' '}
                <span className="font-bold tabular-nums text-[#FACC15]">
                  {achievementMeta.summary.totalClaimedTiers} / 40 Tiers
                </span>
              </div>
            </div>

            {/* Spacious 2-Column Master Achievement Cards (All 4 Tiers & Unlock Rewards Visible) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleCards.map(({ card, prog, claimedCount }) => {
                const target = prog.currentTierSpec?.target || 1;
                const ratio = Math.min(1, Math.max(0, prog.currentValue / Math.max(0.001, target)));
                const pct = Math.round(ratio * 100);
                const tierNames = ['Bronze', 'Silver', 'Gold', 'Apex Legend'];
                const tierShortNames = ['Bronze', 'Silver', 'Gold', 'Apex'];
                const isHighlighted = highlightedCardId === card.id;

                return (
                  <article
                    key={card.id}
                    ref={(el) => {
                      cardRefs.current[card.id] = el;
                    }}
                    className={`rounded-2xl p-5 border flex flex-col justify-between gap-4 transition ${
                      prog.isClaimable
                        ? 'bg-[#0F1A2C]/95 border-[#FACC15]/85 shadow-[0_0_24px_rgba(250,204,21,0.18)]'
                        : isHighlighted
                          ? 'bg-[#0F1A2C]/95 border-[#22D3EE] shadow-[0_0_24px_rgba(34,211,238,0.28)]'
                          : prog.isMaxed
                            ? 'bg-[#0A111D]/85 border-emerald-400/35'
                            : 'bg-[#0B1220]/95 border-white/12'
                    }`}
                  >
                    {/* Header Row: Title + Active Tier Badge + Claim Button */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3
                            className="text-[16px] font-bold uppercase tracking-[0.12em] text-white"
                            style={{ fontFamily: "'Orbitron', sans-serif" }}
                          >
                            {card.title}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase tracking-wider ${
                              prog.isMaxed
                                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                                : prog.currentTierIndex === 0
                                  ? 'bg-amber-700/20 border-amber-500/45 text-amber-300'
                                  : prog.currentTierIndex === 1
                                    ? 'bg-slate-400/15 border-slate-300/45 text-slate-200'
                                    : prog.currentTierIndex === 2
                                      ? 'bg-yellow-500/15 border-yellow-400/50 text-[#FACC15]'
                                      : 'bg-cyan-500/15 border-cyan-400/50 text-[#22D3EE]'
                            }`}
                          >
                            {prog.isMaxed
                              ? 'MAXED • APEX LEGEND'
                              : `TIER ${prog.currentTierIndex + 1} • ${tierNames[prog.currentTierIndex].toUpperCase()}`}
                          </span>
                        </div>
                        <p className="text-[12px] text-[#94A3B8] mt-1">
                          {prog.currentTierSpec?.goalText || card.description}
                        </p>
                      </div>

                      {prog.isClaimable ? (
                        <button
                          type="button"
                          onClick={() =>
                            onClaimMasterTier(card.id, prog.currentTierIndex, prog.currentTierSpec!)
                          }
                          className="shrink-0 px-4 py-2 rounded-xl bg-gradient-to-r from-[#22D3EE] to-[#FACC15] text-slate-950 text-xs font-black uppercase tracking-[0.14em] shadow-[0_0_20px_rgba(250,204,21,0.45)] hover:brightness-110 active:scale-95 transition cursor-pointer"
                        >
                          CLAIM
                        </button>
                      ) : prog.isMaxed ? (
                        <div className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold uppercase tracking-[0.1em]">
                          <Check className="w-3.5 h-3.5" />
                          <span>Maxed</span>
                        </div>
                      ) : (
                        <span className="shrink-0 text-sm font-black tabular-nums text-[#22D3EE]">
                          {pct}%
                        </span>
                      )}
                    </div>

                    {/* Active Tier Progress Bar */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[#94A3B8]">
                          {prog.isMaxed
                            ? 'All 4 Tiers Complete'
                            : `${tierNames[prog.currentTierIndex]} Progress`}
                        </span>
                        <span className="font-bold tabular-nums text-[#22D3EE]">
                          {formatProgressNumber(
                            Math.min(prog.currentValue, target),
                            prog.currentTierSpec?.unit
                          )}{' '}
                          / {formatProgressNumber(target, prog.currentTierSpec?.unit)}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-white/8">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            prog.isMaxed
                              ? 'bg-emerald-400'
                              : 'bg-gradient-to-r from-[#22D3EE] to-[#FACC15]'
                          }`}
                          style={{ width: `${prog.isMaxed ? 100 : pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Full 4-Tier Milestone Roadmap (Every Cosmetic Unlock & Target Always Visible) */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/8">
                      {card.tiers.map((tierSpec, tIdx) => {
                        const isDone = tIdx < claimedCount;
                        const isActiveTier = tIdx === claimedCount && !prog.isMaxed;
                        const isReadyNow = isActiveTier && prog.isClaimable;
                        return (
                          <div
                            key={tIdx}
                            className={`rounded-xl px-3 py-2 border flex flex-col gap-1 transition ${
                              isDone
                                ? 'bg-emerald-500/10 border-emerald-400/35'
                                : isReadyNow
                                  ? 'bg-[#FACC15]/12 border-[#FACC15]/75 shadow-[0_0_12px_rgba(250,204,21,0.18)]'
                                  : isActiveTier
                                    ? 'bg-[#22D3EE]/10 border-[#22D3EE]/55'
                                    : 'bg-slate-950/75 border-white/8'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span
                                className={`text-[10px] font-extrabold uppercase tracking-wider ${
                                  isDone
                                    ? 'text-emerald-300'
                                    : isReadyNow
                                      ? 'text-[#FACC15]'
                                      : isActiveTier
                                        ? 'text-[#22D3EE]'
                                        : 'text-slate-400'
                                }`}
                              >
                                {tierShortNames[tIdx]} · {tierSpec.goalText.replace(/^(Win|Drift|Complete|Use|Reach|Hold|Achieve|Own|Install|Race on|Fully max out|Win 1st on)\s+/i, '')}
                              </span>
                              {isDone && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
                            </div>

                            <div className="flex items-center justify-between gap-1.5 text-[11px]">
                              <span className="font-bold tabular-nums text-[#FACC15]">
                                +{tierSpec.rewardCoins.toLocaleString()}
                              </span>
                              {tierSpec.rewardCosmetic ? (
                                <span
                                  className={`font-bold uppercase tracking-wide text-[10px] ${
                                    tierSpec.rewardCosmetic.type === 'title'
                                      ? 'text-[#22D3EE]'
                                      : tierSpec.rewardCosmetic.type === 'plate'
                                        ? 'text-[#FACC15]'
                                        : 'text-[#C084FC]'
                                  }`}
                                >
                                  {tierSpec.rewardCosmetic.label}
                                </span>
                              ) : (
                                <span className="text-[10px] text-[#94A3B8]">Coins</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Active Reward Summary Row */}
                    {prog.currentTierSpec && !prog.isMaxed && (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-white/8">
                        <span className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">
                          Next Reward:
                        </span>
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/10 border border-amber-400/25">
                          <Coins className="w-3.5 h-3.5 text-[#FACC15]" />
                          <span className="text-xs font-black tabular-nums text-[#FACC15]">
                            +{prog.currentTierSpec.rewardCoins.toLocaleString()}
                          </span>
                        </div>
                        {prog.currentTierSpec.rewardCosmetic && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-400/10 border border-cyan-400/25">
                            {prog.currentTierSpec.rewardCosmetic.type === 'title' ? (
                              <Crown className="w-3.5 h-3.5 text-[#22D3EE]" />
                            ) : prog.currentTierSpec.rewardCosmetic.type === 'plate' ? (
                              <Tag className="w-3.5 h-3.5 text-[#FACC15]" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-[#A855F7]" />
                            )}
                            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-white">
                              {prog.currentTierSpec.rewardCosmetic.label}
                            </span>
                            <span className="text-[10px] font-semibold uppercase text-[#94A3B8]">
                              {prog.currentTierSpec.rewardCosmetic.type === 'title'
                                ? 'Title'
                                : prog.currentTierSpec.rewardCosmetic.type === 'plate'
                                  ? 'Plate'
                                  : 'Neon'}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {prog.isMaxed && (
                      <div className="flex items-center gap-1.5 pt-1 border-t border-white/8 text-[12px] text-emerald-400 font-bold">
                        <Award className="w-4 h-4" />
                        <span>All 4 Tiers &amp; Rewards Claimed</span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
