import React, { useMemo, useState } from 'react';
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
  ACHIEVEMENTS_LIST,
  ACHIEVEMENT_CATEGORIES,
  AVATAR_EMBLEMS,
  AchievementCategoryId,
  AchievementSpec,
  AvatarId,
  BODY_KITS,
  DRIVER_TITLES,
  DriverProfileState,
  DriverTitleId,
  PLATE_STYLES,
  PlateStyleId,
  PlayerCareerState,
  UNDERBODY_NEONS,
  UnderbodyNeonId,
  getAchievementProgressValue,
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
  onClaimAchievement: (ach: AchievementSpec) => void;
  onClose: () => void;
  onPlayClick?: (variant?: 'click' | 'equip') => void;
}

type ProfileTab = 'identity' | 'achievements';

function formatProgressNumber(val: number, unit?: string): string {
  if (unit === 's') {
    return `${val.toFixed(1)}s`;
  }
  const formatted = Math.floor(val).toLocaleString();
  return unit ? `${formatted} ${unit}` : formatted;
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
  onClaimAchievement,
  onClose,
  onPlayClick,
}) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>('identity');
  const [activeCategory, setActiveCategory] = useState<AchievementCategoryId>('speed_nitro');

  const claimedSet = useMemo(
    () => new Set(profile.claimedAchievementIds),
    [profile.claimedAchievementIds]
  );

  const achievementMeta = useMemo(() => {
    let totalClaimable = 0;
    const categoryClaimable: Record<AchievementCategoryId, number> = {
      speed_nitro: 0,
      drift_mastery: 0,
      race_wins: 0,
      garage: 0,
    };
    const categoryClaimed: Record<AchievementCategoryId, number> = {
      speed_nitro: 0,
      drift_mastery: 0,
      race_wins: 0,
      garage: 0,
    };

    const enriched = ACHIEVEMENTS_LIST.map((ach) => {
      const current = getAchievementProgressValue(
        ach,
        profile,
        career,
        ownedCarsCount,
        maxedCarsCount
      );
      const ratio = Math.min(1, Math.max(0, current / Math.max(0.001, ach.target)));
      const isClaimed = claimedSet.has(ach.id);
      const isCompleted = current >= ach.target;
      const isClaimable = isCompleted && !isClaimed;

      if (isClaimed) {
        categoryClaimed[ach.category] += 1;
      }
      if (isClaimable) {
        totalClaimable += 1;
        categoryClaimable[ach.category] += 1;
      }

      return {
        ach,
        current,
        ratio,
        isClaimed,
        isCompleted,
        isClaimable,
      };
    });

    return { enriched, totalClaimable, categoryClaimable, categoryClaimed };
  }, [profile, career, ownedCarsCount, maxedCarsCount, claimedSet]);

  const visibleAchievements = useMemo(
    () => achievementMeta.enriched.filter((item) => item.ach.category === activeCategory),
    [achievementMeta.enriched, activeCategory]
  );

  const equippedTitleSpec =
    DRIVER_TITLES.find((t) => t.id === profile.equippedTitleId) ?? DRIVER_TITLES[0];
  const plateTheme = getPlatePreviewClasses(profile.equippedPlateStyleId);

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

  const handleEquipTitle = (titleId: DriverTitleId) => {
    if (!profile.unlockedTitleIds.includes(titleId)) return;
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, equippedTitleId: titleId }));
  };

  const handleEquipPlateStyle = (plateStyleId: PlateStyleId) => {
    if (!profile.unlockedPlateStyleIds.includes(plateStyleId)) return;
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, equippedPlateStyleId: plateStyleId }));
  };

  const handleEquipUnderbody = (underbodyId: UnderbodyNeonId) => {
    if (!profile.unlockedUnderbodyIds.includes(underbodyId)) return;
    onPlayClick?.('equip');
    onUpdateProfile((prev) => ({ ...prev, equippedUnderbodyId: underbodyId }));
  };

  const displayPlateText = (profile.plateText || 'RACER').toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex flex-col bg-[#060911]/97 text-white select-none overflow-hidden"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      {/* Top Header */}
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onPlayClick?.('click');
            onClose();
          }}
          style={{ touchAction: 'manipulation' }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-bold uppercase tracking-[0.14em] text-white transition active:scale-95 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-[#22D3EE]" />
          <span>Lobby</span>
        </button>

        <h1
          className="text-[18px] sm:text-[20px] font-black uppercase tracking-[0.18em] text-white text-center"
          style={{ fontFamily: "'Orbitron', sans-serif" }}
        >
          DRIVER PROFILE
        </h1>

        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/90 border border-amber-400/30">
          <Coins className="w-4 h-4 text-[#FACC15]" />
          <span
            className="text-sm font-black tabular-nums text-[#FACC15]"
            style={{ fontFamily: "'Orbitron', sans-serif" }}
          >
            {coins.toLocaleString()}
          </span>
        </div>
      </header>

      {/* Top Sub-Tabs */}
      <nav className="w-full max-w-6xl mx-auto flex items-center justify-center gap-3 py-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            onPlayClick?.('click');
            setActiveTab('identity');
          }}
          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold uppercase tracking-[0.14em] transition cursor-pointer border ${
            activeTab === 'identity'
              ? 'bg-[#22D3EE]/15 border-[#22D3EE] text-white shadow-[0_0_20px_rgba(34,211,238,0.2)]'
              : 'bg-slate-900/70 border-white/10 text-[#94A3B8] hover:text-white hover:border-white/25'
          }`}
        >
          <User className="w-4 h-4 text-[#22D3EE]" />
          <span>Identity &amp; Garage Card</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onPlayClick?.('click');
            setActiveTab('achievements');
          }}
          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold uppercase tracking-[0.14em] transition cursor-pointer border ${
            activeTab === 'achievements'
              ? 'bg-[#FACC15]/15 border-[#FACC15] text-white shadow-[0_0_20px_rgba(250,204,21,0.2)]'
              : 'bg-slate-900/70 border-white/10 text-[#94A3B8] hover:text-white hover:border-white/25'
          }`}
        >
          <Trophy className="w-4 h-4 text-[#FACC15]" />
          <span>Achievements (16)</span>
          {achievementMeta.totalClaimable > 0 && (
            <span className="ml-1 px-2 py-0.5 rounded-full bg-[#FACC15] text-slate-950 text-[11px] font-black tabular-nums">
              {achievementMeta.totalClaimable}
            </span>
          )}
        </button>
      </nav>

      {/* Main Scrollable Content Area */}
      <div
        className="flex-1 min-h-0 w-full max-w-6xl mx-auto overflow-y-auto overscroll-contain pr-1 pb-4"
        style={{ touchAction: 'pan-y' }}
      >
        {activeTab === 'identity' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* LEFT CARD — DRIVER IDENTITY */}
            <section className="rounded-2xl bg-[#0B1220]/95 border border-white/12 p-5 flex flex-col gap-5">
              <div className="flex items-center justify-between gap-3">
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
                  className="px-3 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-[0.12em]"
                  style={{
                    color: equippedTitleSpec.accentHex,
                    borderColor: `${equippedTitleSpec.accentHex}55`,
                    backgroundColor: `${equippedTitleSpec.accentHex}14`,
                  }}
                >
                  {equippedTitleSpec.label}
                </div>
              </div>

              {/* Name & Plate Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="driver-name-input"
                      className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]"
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
                      className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]"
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

              {/* Live Rear Number Plate Preview */}
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]">
                  Live Rear Plate Preview
                </span>
                <div className="rounded-xl bg-slate-950/80 border border-white/10 p-4 flex items-center justify-center">
                  <div
                    className={`relative w-full max-w-[290px] h-[68px] rounded-lg border-2 flex overflow-hidden transition-all duration-200 ${plateTheme.outer}`}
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
                        className={`text-[24px] font-black tracking-[0.2em] leading-none tabular-nums ${plateTheme.text}`}
                        style={{ fontFamily: "'Orbitron', sans-serif" }}
                      >
                        {displayPlateText}
                      </span>
                      <span
                        className={`text-[9px] font-bold uppercase tracking-[0.26em] mt-1 ${plateTheme.subText}`}
                      >
                        CHASE MASTER
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 6 Selectable Avatar Emblems */}
              <div className="flex flex-col gap-2.5">
                <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]">
                  Avatar Emblem
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                  {AVATAR_EMBLEMS.map((emblem) => {
                    const selected = profile.avatarId === emblem.id;
                    return (
                      <button
                        key={emblem.id}
                        type="button"
                        onClick={() => handleSelectAvatar(emblem.id)}
                        className={`rounded-xl p-3 flex flex-col items-center justify-center gap-1.5 border transition cursor-pointer active:scale-95 ${
                          selected
                            ? 'bg-slate-800/90 border-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                            : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div
                          className="w-9 h-9 rounded-lg flex items-center justify-center"
                          style={{ backgroundColor: emblem.bgHex }}
                        >
                          <DriverAvatarIcon avatarId={emblem.id} size={22} />
                        </div>
                        <span className="text-[10px] font-semibold text-[#94A3B8] truncate max-w-full">
                          {emblem.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* RIGHT CARD — EQUIPPED FLEX & LIFETIME STATS */}
            <section className="rounded-2xl bg-[#0B1220]/95 border border-white/12 p-5 flex flex-col gap-5">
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

              {/* Equipped Title Selector */}
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]">
                  Equipped Title
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {DRIVER_TITLES.map((title) => {
                    const unlocked = profile.unlockedTitleIds.includes(title.id);
                    const equipped = profile.equippedTitleId === title.id;
                    return (
                      <button
                        key={title.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => handleEquipTitle(title.id)}
                        title={unlocked ? title.label : `Unlock via ${title.unlockHint}`}
                        className={`px-3 py-2.5 rounded-xl border text-left transition flex flex-col gap-1 ${
                          equipped
                            ? 'bg-[#22D3EE]/15 border-[#22D3EE] cursor-pointer'
                            : unlocked
                              ? 'bg-slate-950/75 border-white/12 hover:border-white/30 cursor-pointer'
                              : 'bg-slate-950/40 border-white/8 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="text-[11px] font-bold uppercase tracking-[0.06em] truncate"
                            style={{ color: unlocked ? title.accentHex : '#64748B' }}
                          >
                            {title.label}
                          </span>
                          {!unlocked && <Lock className="w-3 h-3 text-slate-500 shrink-0" />}
                          {equipped && <Check className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />}
                        </div>
                        {!unlocked && title.unlockHint && (
                          <span className="text-[10px] text-[#94A3B8] truncate">
                            {title.unlockHint}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Plate Style Selector */}
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]">
                  Plate Style
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {PLATE_STYLES.map((style) => {
                    const unlocked = profile.unlockedPlateStyleIds.includes(style.id);
                    const equipped = profile.equippedPlateStyleId === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => handleEquipPlateStyle(style.id)}
                        className={`px-3 py-2.5 rounded-xl border text-left transition flex flex-col gap-1.5 ${
                          equipped
                            ? 'bg-[#22D3EE]/15 border-[#22D3EE] cursor-pointer'
                            : unlocked
                              ? 'bg-slate-950/75 border-white/12 hover:border-white/30 cursor-pointer'
                              : 'bg-slate-950/40 border-white/8 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className="w-3.5 h-2 rounded-sm shrink-0"
                            style={{ backgroundColor: style.accentHex }}
                          />
                          {!unlocked ? (
                            <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                          ) : equipped ? (
                            <Check className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                          ) : null}
                        </div>
                        <span className="text-[11px] font-bold text-white truncate">
                          {style.name}
                        </span>
                        {!unlocked && style.unlockHint && (
                          <span className="text-[10px] text-[#94A3B8] truncate">
                            {style.unlockHint}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Underbody Neon Selector */}
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]">
                  Underbody Neon
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {UNDERBODY_NEONS.map((neon) => {
                    const unlocked = profile.unlockedUnderbodyIds.includes(neon.id);
                    const equipped = profile.equippedUnderbodyId === neon.id;
                    return (
                      <button
                        key={neon.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => handleEquipUnderbody(neon.id)}
                        className={`px-3 py-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                          equipped
                            ? 'bg-[#22D3EE]/15 border-[#22D3EE] cursor-pointer'
                            : unlocked
                              ? 'bg-slate-950/75 border-white/12 hover:border-white/30 cursor-pointer'
                              : 'bg-slate-950/40 border-white/8 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{
                              backgroundColor: neon.hex,
                              boxShadow:
                                neon.id === 'none' ? 'none' : `0 0 10px ${neon.hex}`,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-white truncate">
                              {neon.name}
                            </div>
                            {!unlocked && neon.unlockHint && (
                              <div className="text-[10px] text-[#94A3B8] truncate">
                                {neon.unlockHint}
                              </div>
                            )}
                          </div>
                        </div>
                        {!unlocked ? (
                          <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : equipped ? (
                          <Check className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5-Stat Lifetime Summary Row */}
              <div className="flex flex-col gap-2 pt-1 border-t border-white/10">
                <span className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em]">
                  Lifetime Career Stats
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium">Races</span>
                    <span className="text-base font-black tabular-nums text-[#22D3EE]">
                      {career.totalRaces.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium">Wins</span>
                    <span className="text-base font-black tabular-nums text-[#FACC15]">
                      {career.totalWins.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium">Drift (m)</span>
                    <span className="text-base font-black tabular-nums text-[#22D3EE]">
                      {Math.floor(profile.stats.totalDriftMeters).toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium">Top KMH</span>
                    <span className="text-base font-black tabular-nums text-[#22D3EE]">
                      {Math.round(profile.stats.topSpeedKmh)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 flex flex-col gap-1 col-span-2 sm:col-span-1">
                    <span className="text-[11px] text-[#94A3B8] font-medium">Cars</span>
                    <span className="text-base font-black tabular-nums text-[#FACC15]">
                      {ownedCarsCount}/{BODY_KITS.length}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* 4 Achievement Category Filter Pills */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {ACHIEVEMENT_CATEGORIES.map((cat) => {
                  const isActive = activeCategory === cat.id;
                  const readyCount = achievementMeta.categoryClaimable[cat.id];
                  const claimedCount = achievementMeta.categoryClaimed[cat.id];
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        onPlayClick?.('click');
                        setActiveCategory(cat.id);
                      }}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-[0.12em] border transition cursor-pointer ${
                        isActive
                          ? 'bg-[#22D3EE]/18 border-[#22D3EE] text-white'
                          : 'bg-slate-900/80 border-white/12 text-[#94A3B8] hover:text-white hover:border-white/25'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className="text-[11px] font-bold tabular-nums text-[#22D3EE]">
                        {claimedCount}/4
                      </span>
                      {readyCount > 0 && (
                        <span className="w-2 h-2 rounded-full bg-[#FACC15] shadow-[0_0_8px_#FACC15]" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="text-[12px] font-semibold text-[#94A3B8]">
                Completed{' '}
                <span className="font-bold tabular-nums text-[#FACC15]">
                  {profile.claimedAchievementIds.length}/16
                </span>
              </div>
            </div>

            {/* Spacious 2-Column Achievement Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleAchievements.map(({ ach, current, ratio, isClaimed, isClaimable }) => {
                const clampedCurrent = Math.min(current, ach.target);
                const pct = Math.round(ratio * 100);
                return (
                  <article
                    key={ach.id}
                    className={`rounded-2xl p-5 border flex flex-col justify-between gap-4 transition ${
                      isClaimable
                        ? 'bg-[#0F1A2C]/95 border-[#FACC15]/80 shadow-[0_0_24px_rgba(250,204,21,0.16)]'
                        : isClaimed
                          ? 'bg-[#0A111D]/85 border-emerald-400/30'
                          : 'bg-[#0B1220]/95 border-white/12'
                    }`}
                  >
                    {/* Header Row: Title + Action Status */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3
                          className="text-[16px] font-bold uppercase tracking-[0.12em] text-white truncate"
                          style={{ fontFamily: "'Orbitron', sans-serif" }}
                        >
                          {ach.title}
                        </h3>
                        <p className="text-[12px] text-[#94A3B8] mt-1 truncate">
                          {ach.goalText}
                        </p>
                      </div>

                      {isClaimable ? (
                        <button
                          type="button"
                          onClick={() => onClaimAchievement(ach)}
                          className="shrink-0 px-4 py-2 rounded-xl bg-gradient-to-r from-[#22D3EE] to-[#FACC15] text-slate-950 text-xs font-black uppercase tracking-[0.14em] shadow-[0_0_20px_rgba(250,204,21,0.45)] hover:brightness-110 active:scale-95 transition cursor-pointer"
                        >
                          CLAIM
                        </button>
                      ) : isClaimed ? (
                        <div className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold uppercase tracking-[0.1em]">
                          <Check className="w-3.5 h-3.5" />
                          <span>Claimed</span>
                        </div>
                      ) : (
                        <span className="shrink-0 text-sm font-black tabular-nums text-[#22D3EE]">
                          {pct}%
                        </span>
                      )}
                    </div>

                    {/* Progress Bar */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[#94A3B8]">Progress</span>
                        <span className="font-bold tabular-nums text-[#22D3EE]">
                          {formatProgressNumber(clampedCurrent, ach.unit)} /{' '}
                          {formatProgressNumber(ach.target, ach.unit)}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-white/8">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isClaimed
                              ? 'bg-emerald-400'
                              : 'bg-gradient-to-r from-[#22D3EE] to-[#FACC15]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Reward Badges Row */}
                    <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-white/8">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/10 border border-amber-400/25">
                        <Coins className="w-3.5 h-3.5 text-[#FACC15]" />
                        <span className="text-xs font-black tabular-nums text-[#FACC15]">
                          +{ach.rewardCoins.toLocaleString()}
                        </span>
                      </div>

                      {ach.rewardCosmetic && (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-400/10 border border-cyan-400/25">
                          {ach.rewardCosmetic.type === 'title' ? (
                            <Crown className="w-3.5 h-3.5 text-[#22D3EE]" />
                          ) : ach.rewardCosmetic.type === 'plate' ? (
                            <Tag className="w-3.5 h-3.5 text-[#FACC15]" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-[#A855F7]" />
                          )}
                          <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-white">
                            {ach.rewardCosmetic.label}
                          </span>
                          <span className="text-[10px] font-semibold uppercase text-[#94A3B8]">
                            {ach.rewardCosmetic.type === 'title'
                              ? 'Title'
                              : ach.rewardCosmetic.type === 'plate'
                                ? 'Plate'
                                : 'Neon'}
                          </span>
                        </div>
                      )}

                      {!ach.rewardCosmetic && (
                        <div className="inline-flex items-center gap-1.5 text-[12px] text-[#94A3B8]">
                          <Award className="w-3.5 h-3.5 text-slate-500" />
                          <span>Coin Bonus</span>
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
  );
};
