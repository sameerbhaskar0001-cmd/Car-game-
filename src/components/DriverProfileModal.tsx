import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Check, ChevronDown, Coins, ExternalLink, Lock, Shield, Trophy, User, X } from 'lucide-react';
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
  PlateStyleId,
  PlayerCareerState,
  RIVAL_PROFILES,
  RivalId,
  findMasterCardForCosmetic,
  getMasterAchievementProgress,
  getMasterAchievementSummary,
  sanitizeDriverNameInput,
  sanitizePlateTextInput,
} from '../types/game';
import {
  drawUnifiedPlateCanvas,
  getUnifiedPlateMeta,
  normalizePlateStyle,
  UNIFIED_PLATE_HEIGHT,
  UNIFIED_PLATE_WIDTH,
} from '../rendering/plateRenderer';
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
  onOpenGaragePlate?: () => void;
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

const UnifiedPlatePreviewCanvas: React.FC<{
  styleId: PlateStyleId;
  text: string;
}> = ({ styleId, text }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawUnifiedPlateCanvas(ctx, normalizePlateStyle(String(styleId)), text, UNIFIED_PLATE_WIDTH, UNIFIED_PLATE_HEIGHT);
  }, [styleId, text]);

  return (
    <canvas
      ref={ref}
      width={UNIFIED_PLATE_WIDTH}
      height={UNIFIED_PLATE_HEIGHT}
      style={{ width: '164px', height: '51px', display: 'block' }}
      className="rounded-md shadow-[0_6px_18px_rgba(0,0,0,0.65)] border border-white/15 shrink-0"
      aria-label={`License plate preview ${text}`}
    />
  );
};

export const DriverProfileModal: React.FC<DriverProfileModalProps> = ({
  profile,
  career,
  coins,
  ownedCarsCount,
  maxedCarsCount,
  onUpdateProfile,
  onClaimMasterTier,
  onOpenGaragePlate,
  onClose,
  onPlayClick,
}) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>('profile');
  const [careerSubTab, setCareerSubTab] = useState<'goals' | 'titles'>('goals');
  const [titleMenuOpen, setTitleMenuOpen] = useState<boolean>(false);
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

  const equippedPlateMeta = getUnifiedPlateMeta(
    normalizePlateStyle(String(profile.equippedPlateStyleId || 'classic_white'))
  );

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

  const displayPlateText = (profile.plateText || 'SAM').toUpperCase();
  const activeAvatar =
    AVATAR_EMBLEMS.find((a) => a.id === profile.avatarId) || AVATAR_EMBLEMS[0];

  const handleSwitchTab = (tab: ProfileTab) => {
    onPlayClick?.('click');
    setTitleMenuOpen(false);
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
        : sanitizePlateTextInput(cleaned || 'SAM');
      return { ...prev, driverName: cleaned, plateText: nextPlate };
    });
  };

  const handleDriverNameBlur = () => {
    onUpdateProfile((prev) => {
      const trimmed = prev.driverName.trim() || 'SAM';
      return {
        ...prev,
        driverName: trimmed,
        plateText: prev.plateTextCustom
          ? prev.plateText.trim() || 'SAM'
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
          plateText: sanitizePlateTextInput(prev.driverName || 'SAM'),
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
      plateText: sanitizePlateTextInput(prev.driverName || 'SAM'),
      plateTextCustom: false,
    }));
  };

  const handleSelectAvatar = (avatarId: AvatarId) => {
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, avatarId }));
  };

  const jumpToUnlockCard = (type: 'title', id: string) => {
    const match = findMasterCardForCosmetic(type, id);
    onPlayClick?.('click');
    setActiveCategory('all');
    setCareerSubTab('goals');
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
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-2 sm:p-3 bg-black/82 select-none font-['Plus_Jakarta_Sans']"
      style={{
        paddingTop: 'max(8px, env(safe-area-inset-top))',
        paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(10px, env(safe-area-inset-left))',
        paddingRight: 'max(10px, env(safe-area-inset-right))',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onPlayClick?.('click');
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-[780px] max-h-[92dvh] rounded-2xl bg-[#0b0d12] text-zinc-100 border border-white/14 shadow-[0_24px_70px_rgba(0,0,0,0.88)] flex flex-col overflow-hidden">
        {/* Thin Motorsport Orange Top Accent Strip */}
        <div
          aria-hidden="true"
          className="h-[2px] w-full shrink-0 bg-gradient-to-r from-[#f97316] via-[#fb923c] to-transparent"
        />

        {/* Slim Dark Obsidian Header */}
        <header className="px-3.5 sm:px-5 py-2 bg-[#10141d] border-b border-white/10 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-white/20"
              style={{ backgroundColor: activeAvatar.bgHex }}
            >
              <DriverAvatarIcon avatarId={profile.avatarId} size={17} />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                {equippedBossBadgeId && (
                  <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={14} />
                )}
                <h1 className="font-['Orbitron'] italic font-black text-xs sm:text-sm tracking-[0.04em] uppercase text-white truncate">
                  {profile.driverName || 'SAM'}
                </h1>
              </div>
              <div className="text-[9px] font-['Orbitron'] font-bold text-[#fb923c] uppercase tracking-[0.12em] truncate">
                {equippedTitleSpec.label}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="h-7 px-2.5 rounded-full bg-white/[0.06] border border-white/12 flex items-center gap-1.5 text-white">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-['Orbitron'] text-[10.5px] font-bold tabular-nums">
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
              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/12 text-zinc-300 hover:text-white flex items-center justify-center transition active:scale-95 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Compact 3-Tab Navigation: Profile | Boss Badges | Achievements */}
        <nav className="px-3.5 sm:px-5 bg-[#0e121a] border-b border-white/10 flex items-center gap-5 shrink-0">
          <button
            type="button"
            onClick={() => handleSwitchTab('profile')}
            style={{ touchAction: 'manipulation' }}
            className={`py-2 inline-flex items-center gap-1.5 text-[10px] font-['Orbitron'] font-bold uppercase tracking-[0.1em] border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'profile'
                ? 'border-[#f97316] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <User className="w-3 h-3" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab('badges')}
            style={{ touchAction: 'manipulation' }}
            className={`py-2 inline-flex items-center gap-1.5 text-[10px] font-['Orbitron'] font-bold uppercase tracking-[0.1em] border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'badges'
                ? 'border-[#f97316] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Shield className="w-3 h-3" />
            <span>Badges</span>
            <span className="text-[9.5px] font-mono tabular-nums text-zinc-400">
              {unlockedBossBadgesCount}/5
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab('career')}
            style={{ touchAction: 'manipulation' }}
            className={`py-2 inline-flex items-center gap-1.5 text-[10px] font-['Orbitron'] font-bold uppercase tracking-[0.1em] border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'career'
                ? 'border-[#f97316] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Trophy className="w-3 h-3" />
            <span>Achievements</span>
            {achievementMeta.summary.claimableCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#f97316] text-[#0b0d12] text-[8.5px] font-black tabular-nums leading-none">
                {achievementMeta.summary.claimableCount}
              </span>
            )}
          </button>
        </nav>

        {/* Scrollable Tab Body */}
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-5 py-3"
          style={{ touchAction: 'pan-y' }}
        >
          {/* TAB 1: PROFILE — Clean Single-Screen Balanced 2-Column Layout (Zero Scroll) */}
          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">
              {/* Left Column: Identity + Slim Plate Card */}
              <div className="sm:col-span-5 flex flex-col justify-between gap-2.5 bg-[#12161f] border border-white/10 rounded-xl p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1 min-w-0">
                    <label
                      htmlFor="driver-name-input"
                      className="text-[9px] font-['Orbitron'] font-bold uppercase tracking-[0.08em] text-zinc-400"
                    >
                      Name
                    </label>
                    <input
                      id="driver-name-input"
                      type="text"
                      maxLength={10}
                      value={profile.driverName}
                      onChange={handleDriverNameChange}
                      onBlur={handleDriverNameBlur}
                      placeholder="SAM"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#07090d] border border-white/15 focus:border-[#f97316] focus:outline-none text-xs font-['Orbitron'] font-bold uppercase tracking-[0.08em] text-white placeholder-zinc-600 select-text"
                    />
                  </div>

                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <label
                        htmlFor="plate-text-input"
                        className="text-[9px] font-['Orbitron'] font-bold uppercase tracking-[0.08em] text-zinc-400"
                      >
                        Plate
                      </label>
                      {profile.plateTextCustom && (
                        <button
                          type="button"
                          onClick={handleSyncPlateWithName}
                          className="text-[8.5px] font-bold text-[#fb923c] hover:underline cursor-pointer"
                        >
                          Sync
                        </button>
                      )}
                    </div>
                    <input
                      id="plate-text-input"
                      type="text"
                      maxLength={8}
                      value={profile.plateText}
                      onChange={handlePlateTextChange}
                      onBlur={handlePlateTextBlur}
                      placeholder="SAM"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#07090d] border border-white/15 focus:border-[#f97316] focus:outline-none text-xs font-['Orbitron'] font-bold uppercase tracking-[0.12em] text-white placeholder-zinc-600 select-text"
                    />
                  </div>
                </div>

                {/* Slim Live Plate Preview */}
                <div className="flex flex-col items-center gap-2 pt-2 border-t border-white/[0.08]">
                  <UnifiedPlatePreviewCanvas
                    styleId={profile.equippedPlateStyleId}
                    text={displayPlateText}
                  />
                  <div className="w-full flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full border border-white/40 shrink-0"
                        style={{ backgroundColor: equippedPlateMeta.accentHex }}
                      />
                      <span className="text-[9px] font-['Orbitron'] font-bold uppercase tracking-[0.06em] text-zinc-300 truncate">
                        {equippedPlateMeta.name}
                      </span>
                    </div>
                    {onOpenGaragePlate && (
                      <button
                        type="button"
                        onClick={() => {
                          onPlayClick?.('click');
                          onOpenGaragePlate();
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#f97316]/18 hover:bg-[#f97316]/30 border border-[#f97316]/45 text-[8.5px] font-['Orbitron'] font-bold uppercase tracking-[0.05em] text-[#fdba74] whitespace-nowrap cursor-pointer active:scale-95 transition shrink-0"
                      >
                        <span>Style</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: 6 Avatar Emblems + Compact Equipped Title Dropdown */}
              <div className="sm:col-span-7 flex flex-col justify-between gap-3 bg-[#12161f] border border-white/10 rounded-xl p-3">
                <section className="flex flex-col gap-1.5">
                  <h2 className="text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-[0.12em] text-zinc-400">
                    Avatar Emblem
                  </h2>
                  <div className="grid grid-cols-6 gap-1.5">
                    {AVATAR_EMBLEMS.map((emblem) => {
                      const selected = profile.avatarId === emblem.id;
                      return (
                        <button
                          key={emblem.id}
                          type="button"
                          onClick={() => handleSelectAvatar(emblem.id)}
                          style={{ touchAction: 'manipulation' }}
                          title={emblem.name}
                          className={`rounded-lg py-1.5 px-1 flex flex-col items-center gap-1 border transition cursor-pointer active:scale-95 ${
                            selected
                              ? 'bg-[#f97316]/20 border-[#f97316] text-white'
                              : 'bg-[#0b0d12] border-white/10 hover:border-white/25 text-zinc-400'
                          }`}
                        >
                          <div
                            className="w-6 h-6 rounded-md flex items-center justify-center border border-white/15"
                            style={{ backgroundColor: emblem.bgHex }}
                          >
                            <DriverAvatarIcon avatarId={emblem.id} size={13} />
                          </div>
                          <span className="text-[8px] font-bold whitespace-nowrap truncate max-w-full">
                            {emblem.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="relative flex flex-col gap-1.5 pt-2 border-t border-white/[0.08]">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-[0.12em] text-zinc-400">
                      Driver Title
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        onPlayClick?.('click');
                        setTitleMenuOpen(false);
                        setCareerSubTab('titles');
                        setActiveTab('career');
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className="text-[9px] font-['Orbitron'] font-bold uppercase tracking-[0.06em] text-[#fb923c] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      All Titles ({profile.unlockedTitleIds.length}/{DRIVER_TITLES.length}) →
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={titleMenuOpen}
                    onClick={() => {
                      onPlayClick?.('click');
                      setTitleMenuOpen((open) => !open);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className="w-full h-10 px-3 rounded-lg bg-[#07090d] border border-white/15 hover:border-[#f97316]/70 flex items-center justify-between gap-2 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Award className="w-3.5 h-3.5 text-[#f97316] shrink-0" />
                      <span className="text-[11px] font-['Orbitron'] font-bold uppercase tracking-[0.06em] text-white truncate">
                        {equippedTitleSpec.label}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-150 ${
                        titleMenuOpen ? 'rotate-180 text-[#fb923c]' : ''
                      }`}
                    />
                  </button>

                  {titleMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Unlocked Driver Titles"
                      className="w-full max-h-32 overflow-y-auto rounded-lg bg-[#07090d] border border-[#f97316]/45 divide-y divide-white/[0.06] shadow-2xl"
                    >
                      {DRIVER_TITLES.filter((t) => profile.unlockedTitleIds.includes(t.id)).map((title) => {
                        const equipped = profile.equippedTitleId === title.id;
                        return (
                          <button
                            key={title.id}
                            type="button"
                            role="option"
                            aria-selected={equipped}
                            onClick={() => {
                              handleEquipTitle(title.id);
                              setTitleMenuOpen(false);
                            }}
                            style={{ touchAction: 'manipulation' }}
                            className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                              equipped
                                ? 'bg-[#f97316]/18 text-[#fdba74]'
                                : 'text-zinc-200 hover:bg-white/[0.06]'
                            }`}
                          >
                            <span className="text-[10.5px] font-['Orbitron'] font-bold uppercase tracking-[0.05em]">
                              {title.label}
                            </span>
                            {equipped && <Check className="w-3.5 h-3.5 text-[#fb923c] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: BOSS BADGES */}
          {activeTab === 'badges' && (
            <div className="flex flex-col gap-3 max-w-3xl mx-auto pt-1">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-xs sm:text-sm font-['Orbitron'] italic font-black uppercase tracking-[0.06em] text-white">
                  Rival Boss Emblems
                </h2>
                <div className="flex items-center justify-between gap-3 flex-nowrap">
                  <p className="text-[11px] text-zinc-400 truncate">
                    Defeat rivals in 1v1 Inbox duels to claim their emblem. Losing a rematch revokes it.
                  </p>
                  <span className="text-[11px] font-['Orbitron'] font-bold tabular-nums text-[#fb923c] whitespace-nowrap shrink-0">
                    {unlockedBossBadgesCount} / 5 Claimed
                  </span>
                </div>
              </div>

              <div className="flex flex-col divide-y divide-white/[0.08] bg-[#12161f] rounded-xl border border-white/10 overflow-hidden">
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
                      className={`px-4 py-3 flex items-center justify-between gap-4 transition ${
                        isEquipped
                          ? 'bg-[#f97316]/12'
                          : isReclaimed
                            ? 'bg-rose-500/10'
                            : 'bg-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-[#07090d] border border-white/12 flex items-center justify-center shrink-0">
                          <BossBadgeIcon
                            rivalId={rivalId}
                            state={badgeState}
                            size={34}
                            glow={isUnlocked}
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs sm:text-sm font-['Orbitron'] font-bold text-white">
                              {rival.bossBadgeName}
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                              · {rival.name}
                            </span>
                          </div>

                          {isReclaimed ? (
                            <p className="text-[11px] text-rose-400 font-semibold mt-0.5">
                              RECLAIMED BY {rival.name} — Win a rematch to reclaim
                            </p>
                          ) : isUnlocked ? (
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              {isEquipped
                                ? 'Active on Starting Grid, Race Tag & Results'
                                : `Claimed by defeating ${rival.name} in 1v1 Showdown`}
                            </p>
                          ) : (
                            <p className="text-[11px] text-zinc-500 mt-0.5">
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
                            className={`px-3.5 py-1.5 rounded-lg text-[10.5px] font-['Orbitron'] font-bold uppercase tracking-wider transition cursor-pointer active:scale-95 whitespace-nowrap ${
                              isEquipped
                                ? 'bg-[#f97316] text-[#0b0d12] hover:bg-[#fb923c]'
                                : 'bg-white/[0.08] text-zinc-100 border border-white/15 hover:bg-white/[0.16]'
                            }`}
                          >
                            {isEquipped ? 'Equipped' : 'Equip'}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-[10.5px] font-['Orbitron'] font-bold uppercase tracking-wider ${
                              isReclaimed ? 'text-rose-400' : 'text-zinc-500'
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
            <div className="flex flex-col gap-4 max-w-3xl mx-auto">
              {/* Clean 4-Metric Dark Carbon Lifetime Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 bg-[#12161f] rounded-xl border border-white/10 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
                <div className="px-4 py-2.5">
                  <div className="text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-wider text-zinc-400">
                    Races
                  </div>
                  <div className="font-['Orbitron'] text-base sm:text-lg font-black tabular-nums text-white mt-0.5">
                    {career.totalRaces.toLocaleString()}
                  </div>
                </div>
                <div className="px-4 py-2.5">
                  <div className="text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-wider text-zinc-400">
                    Wins
                  </div>
                  <div className="font-['Orbitron'] text-base sm:text-lg font-black tabular-nums text-amber-400 mt-0.5">
                    {career.totalWins.toLocaleString()}
                  </div>
                </div>
                <div className="px-4 py-2.5">
                  <div className="text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-wider text-zinc-400">
                    Drift Dist
                  </div>
                  <div className="font-['Orbitron'] text-base sm:text-lg font-black tabular-nums text-sky-400 mt-0.5">
                    {Math.floor(profile.stats.totalDriftMeters).toLocaleString()}m
                  </div>
                </div>
                <div className="px-4 py-2.5">
                  <div className="text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-wider text-zinc-400">
                    Top Speed
                  </div>
                  <div className="font-['Orbitron'] text-base sm:text-lg font-black tabular-nums text-[#fb923c] mt-0.5">
                    {Math.round(profile.stats.topSpeedKmh)} KMH
                  </div>
                </div>
              </div>

              {/* GOALS | TITLES Toggle Pill + Sub-Header */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#12161f] border border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick?.('click');
                      setCareerSubTab('goals');
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`px-3 py-1 rounded-md text-[10px] font-['Orbitron'] font-bold uppercase tracking-wider transition cursor-pointer ${
                      careerSubTab === 'goals'
                        ? 'bg-[#f97316] text-[#0b0d12]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Goals
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick?.('click');
                      setCareerSubTab('titles');
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`px-3 py-1 rounded-md text-[10px] font-['Orbitron'] font-bold uppercase tracking-wider transition cursor-pointer ${
                      careerSubTab === 'titles'
                        ? 'bg-[#f97316] text-[#0b0d12]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Titles ({profile.unlockedTitleIds.length}/{DRIVER_TITLES.length})
                  </button>
                </div>

                {careerSubTab === 'goals' && (
                  <span className="text-[10.5px] font-mono tabular-nums text-zinc-400">
                    {achievementMeta.summary.totalClaimedTiers} / 40 Tiers
                  </span>
                )}
              </div>

              {careerSubTab === 'goals' ? (
                <>
                  {/* Category Filter Row */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        onPlayClick?.('click');
                        setActiveCategory('all');
                      }}
                      className={`px-3 py-1 rounded-lg text-[10px] font-['Orbitron'] font-bold uppercase transition cursor-pointer ${
                        activeCategory === 'all'
                          ? 'bg-white text-black'
                          : 'bg-[#12161f] border border-white/10 text-zinc-400 hover:text-white'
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
                        className={`px-3 py-1 rounded-lg text-[10px] font-['Orbitron'] font-bold uppercase transition cursor-pointer ${
                          activeCategory === cat.id
                            ? 'bg-white text-black'
                            : 'bg-[#12161f] border border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {/* Dark Carbon Achievement Cards */}
                  <div className="flex flex-col gap-2">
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
                      className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                        isHighlighted
                          ? 'bg-[#f97316]/12 border-[#f97316]'
                          : prog.isClaimable
                            ? 'bg-amber-500/10 border-amber-400/60'
                            : 'bg-[#12161f] border-white/10'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Award
                            className={`w-4 h-4 shrink-0 ${
                              prog.isMaxed
                                ? 'text-emerald-400'
                                : prog.isClaimable
                                  ? 'text-amber-400'
                                  : 'text-zinc-500'
                            }`}
                          />
                          <h3 className="text-xs sm:text-sm font-['Orbitron'] font-bold text-white">
                            {card.title}
                          </h3>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            · {prog.isMaxed ? 'Maxed' : activeTier.tierLabel} ({claimedCount}/4)
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          {prog.isMaxed ? card.description : activeTier.goalText}
                        </p>

                        <div className="mt-2 flex items-center gap-3">
                          <div className="flex-1 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                prog.isMaxed
                                  ? 'bg-emerald-400'
                                  : prog.isClaimable
                                    ? 'bg-amber-400'
                                    : 'bg-[#f97316]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[10.5px] font-mono font-bold tabular-nums text-zinc-300 shrink-0">
                            {formatProgressNumber(prog.currentValue, activeTier.unit)} /{' '}
                            {formatProgressNumber(activeTier.target, activeTier.unit)}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1.5">
                        {prog.isMaxed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-['Orbitron'] font-bold text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            Done
                          </span>
                        ) : prog.isClaimable ? (
                          <button
                            type="button"
                            onClick={() => onClaimMasterTier(card.id, activeTier.tier, activeTier)}
                            style={{ touchAction: 'manipulation' }}
                            className="px-3.5 py-1.5 rounded-lg bg-[#f97316] hover:bg-[#fb923c] text-[#0b0d12] font-['Orbitron'] font-black text-[10.5px] uppercase tracking-wider transition active:scale-95 cursor-pointer whitespace-nowrap"
                          >
                            Claim +{activeTier.rewardCoins.toLocaleString()}
                          </button>
                        ) : (
                          <div className="text-right">
                            <div className="text-[11px] font-mono font-bold tabular-nums text-amber-400">
                              +{activeTier.rewardCoins.toLocaleString()} C
                            </div>
                            {activeTier.rewardCosmetic && (
                              <div className="text-[10px] text-zinc-400">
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
                </>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {DRIVER_TITLES.map((title) => {
                    const unlocked = profile.unlockedTitleIds.includes(title.id);
                    const equipped = profile.equippedTitleId === title.id;
                    return (
                      <button
                        key={title.id}
                        type="button"
                        onClick={() => handleEquipTitle(title.id)}
                        style={{ touchAction: 'manipulation' }}
                        title={unlocked ? title.label : title.unlockHint}
                        className={`p-2.5 rounded-xl border text-left flex flex-col gap-1 transition cursor-pointer ${
                          equipped
                            ? 'bg-[#f97316]/18 border-[#f97316]'
                            : unlocked
                              ? 'bg-[#12161f] border-white/12 hover:border-white/30'
                              : 'bg-[#0d1017] border-white/[0.06] text-zinc-500 hover:border-white/15'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10.5px] font-['Orbitron'] font-bold uppercase tracking-[0.04em] leading-snug ${
                              equipped
                                ? 'text-[#fdba74]'
                                : unlocked
                                  ? 'text-white'
                                  : 'text-zinc-400'
                            }`}
                          >
                            {title.label}
                          </span>
                          {!unlocked ? (
                            <Lock className="w-3 h-3 text-zinc-600 shrink-0" />
                          ) : equipped ? (
                            <Check className="w-3.5 h-3.5 text-[#fb923c] shrink-0" />
                          ) : null}
                        </div>
                        <span className="text-[9.5px] text-zinc-500 leading-tight">
                          {equipped ? 'Equipped' : unlocked ? 'Tap to equip' : title.unlockHint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
