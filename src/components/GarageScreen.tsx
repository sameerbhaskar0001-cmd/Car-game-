import React, { useState, useEffect, useRef } from 'react';
import {
  BODY_KITS,
  BodyKitId,
  BodyKitSpec,
  CarUpgradeLevels,
  DEFAULT_CAR_UPGRADES,
  PAINT_OPTIONS,
  PaintSpec,
  RIM_OPTIONS,
  RimId,
  SPOILER_OPTIONS,
  SpoilerId,
  UpgradePartKey,
  UPGRADE_STAT_DELTAS,
  findPaintSpec,
  getEffectiveCarPerformance,
  getUpgradeCost,
  normalizeCarId,
} from '../types/game';

interface GarageScreenProps {
  coins: number;
  driverLevel: number;
  equippedKitId: BodyKitId;
  equippedRimId: RimId;
  equippedSpoilerId: SpoilerId;
  equippedPaintHex: string | null;
  equippedPaintId: string | null;
  unlockedKits: BodyKitId[];
  unlockedPaints: string[];
  unlockedRims: RimId[];
  unlockedSpoilers: SpoilerId[];
  carUpgradesMap: Partial<Record<BodyKitId, CarUpgradeLevels>>;
  onSelectKit: (
    kit: BodyKitSpec,
    rimId: RimId,
    spoilerId: SpoilerId,
    paintHex?: string | null,
    paintId?: string | null
  ) => { ok: boolean; unlocked?: boolean; viaCareerLevel?: boolean; error?: string } | void;
  onPreviewKit: (
    kit: BodyKitSpec,
    rimId: RimId,
    spoilerId: SpoilerId,
    paintHex?: string | null,
    paintId?: string | null
  ) => void;
  onBuyCustomItem: (
    category: 'paint' | 'rim' | 'spoiler',
    itemId: string
  ) => { ok: boolean; purchased?: boolean; error?: string };
  onUpgradePart: (kit: BodyKitSpec, part: UpgradePartKey) => void;
  onBackToMenu: () => void;
  onStartRace: () => void;
  isNightMode?: boolean;
  onToggleNightMode?: () => void;
}

type WorkshopTab = 'upgrades' | 'customize';
type CustomizePartTab = 'paint' | 'rims' | 'spoiler';
type CarClassTier = 'D' | 'C' | 'B' | 'A' | 'S';

function getPaintSwatchStyle(p: PaintSpec): React.CSSProperties {
  const isLight = p.id === 'paint_champ_white' || p.hex.toLowerCase() === '#f1f5f9';
  if (p.finish === 'metallic') {
    return {
      backgroundColor: p.hex,
      backgroundImage: `radial-gradient(circle at 30% 28%, rgba(255,255,255,0.78) 0%, ${p.hex} 50%, rgba(15,23,42,0.52) 100%)`,
      forcedColorAdjust: 'none',
    };
  }
  if (p.finish === 'pearl') {
    const sheen = p.id.includes('gold') ? 'rgba(56,189,248,0.45)' : 'rgba(236,72,153,0.48)';
    return {
      backgroundColor: p.hex,
      backgroundImage: `linear-gradient(135deg, rgba(255,255,255,0.68) 0%, ${p.hex} 46%, ${sheen} 82%, rgba(15,23,42,0.42) 100%)`,
      forcedColorAdjust: 'none',
    };
  }
  if (p.finish === 'matte') {
    return {
      backgroundColor: p.hex,
      backgroundImage: `linear-gradient(160deg, ${p.hex} 0%, ${p.hex} 72%, rgba(0,0,0,0.36) 100%)`,
      forcedColorAdjust: 'none',
    };
  }
  // Gloss clearcoat (opaque white/silver gradient for Championship White so dark cards never bleed through)
  if (isLight) {
    return {
      backgroundColor: '#ffffff',
      backgroundImage:
        'radial-gradient(circle at 30% 26%, #ffffff 0%, #f8fafc 60%, #cbd5e1 100%)',
      boxShadow: '0 0 8px rgba(255,255,255,0.45), inset 0 -2px 4px rgba(148,163,184,0.35)',
      forcedColorAdjust: 'none',
    };
  }
  return {
    backgroundColor: p.hex,
    backgroundImage: `radial-gradient(circle at 28% 24%, rgba(255,255,255,0.68) 0%, ${p.hex} 36%, ${p.hex} 88%, rgba(0,0,0,0.22) 100%)`,
    forcedColorAdjust: 'none',
  };
}

export const GarageScreen: React.FC<GarageScreenProps> = ({
  coins,
  driverLevel,
  equippedKitId,
  equippedRimId,
  equippedSpoilerId,
  equippedPaintHex,
  equippedPaintId,
  unlockedKits,
  unlockedPaints,
  unlockedRims,
  unlockedSpoilers,
  carUpgradesMap,
  onSelectKit,
  onPreviewKit,
  onBuyCustomItem,
  onUpgradePart,
  onBackToMenu,
  onStartRace,
  isNightMode: controlledNightMode,
  onToggleNightMode,
}) => {
  const [selectedKitId, setSelectedKitId] = useState<BodyKitId>(() =>
    normalizeCarId(equippedKitId)
  );
  // Start collapsed so the 3D showroom car is 100% unobstructed on entry
  const [activeTab, setActiveTab] = useState<WorkshopTab | null>(null);
  const [customizeSubTab, setCustomizeSubTab] = useState<CustomizePartTab>('paint');
  const [selectedUpgradePart, setSelectedUpgradePart] =
    useState<UpgradePartKey>('engine');

  const [previewRimId, setPreviewRimId] = useState<RimId>(equippedRimId);
  const [previewSpoilerId, setPreviewSpoilerId] = useState<SpoilerId>(equippedSpoilerId);
  const [previewPaintHex, setPreviewPaintHex] = useState<string | null>(equippedPaintHex);
  const [previewPaintId, setPreviewPaintId] = useState<string | null>(
    equippedPaintId || findPaintSpec(equippedPaintHex)?.id || null
  );

  const dragXRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);

  const activeKit =
    BODY_KITS.find((k) => k.id === selectedKitId) || BODY_KITS[0];
  const isUnlocked = unlockedKits.includes(activeKit.id);
  const meetsCareerLevel = Boolean(
    activeKit.unlockCareerLevel && driverLevel >= activeKit.unlockCareerLevel
  );
  const canAfford = meetsCareerLevel || coins >= activeKit.unlockCost;
  const isEquipped = normalizeCarId(equippedKitId) === activeKit.id;

  const [toastMsg, setToastMsg] = useState<{ text: string; tone: 'error' | 'success' } | null>(null);
  const [unlockedBanner, setUnlockedBanner] = useState<{
    carName: string;
    tier: CarClassTier;
    viaCareerLevel?: boolean;
    id: number;
  } | null>(null);
  const [isCarModelLoading, setIsCarModelLoading] = useState(false);
  const [localNightMode, setLocalNightMode] = useState<boolean>(() =>
    Boolean(window.__theRaceEngine?.getGarageNightMode?.())
  );
  const isNightMode =
    controlledNightMode !== undefined ? controlledNightMode : localNightMode;
  const toastTimerRef = useRef<number | null>(null);
  const unlockBannerTimerRef = useRef<number | null>(null);

  const handleToggleNightMode = () => {
    if (onToggleNightMode) {
      onToggleNightMode();
      return;
    }
    window.__theRaceEngine?.playUiClick('click');
    setLocalNightMode((prev) => {
      const next = !prev;
      window.__theRaceEngine?.setGarageNightMode?.(next);
      return next;
    });
  };

  // Notify 3D camera engine whenever the bottom drawer opens/closes so the 3D car lifts cleanly above cards!
  useEffect(() => {
    window.__theRaceEngine?.setGarageDrawerOpen?.(activeTab !== null);
    return () => {
      window.__theRaceEngine?.setGarageDrawerOpen?.(false);
    };
  }, [activeTab]);

  // Smoothly frame the rear GT wing unobstructed when inspecting Spoilers in Customize
  useEffect(() => {
    const focusPart =
      activeTab === 'customize' && customizeSubTab === 'spoiler' ? 'spoiler' : 'default';
    window.__theRaceEngine?.setGarageFocusPart?.(focusPart);
    return () => {
      window.__theRaceEngine?.setGarageFocusPart?.('default');
    };
  }, [activeTab, customizeSubTab]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (unlockBannerTimerRef.current) window.clearTimeout(unlockBannerTimerRef.current);
    };
  }, []);

  const activeUpgrades = carUpgradesMap[activeKit.id] || DEFAULT_CAR_UPGRADES;
  const perf = getEffectiveCarPerformance(activeKit, activeUpgrades);

  const [displayedPr, setDisplayedPr] = useState<number>(perf.pr);
  const [floatingPrGain, setFloatingPrGain] = useState<{
    delta: number;
    id: number;
  } | null>(null);
  const prevKitIdRef = useRef<BodyKitId>(activeKit.id);
  const prevPrRef = useRef<number>(perf.pr);

  useEffect(() => {
    if (prevKitIdRef.current !== activeKit.id) {
      prevKitIdRef.current = activeKit.id;
      prevPrRef.current = perf.pr;
      setDisplayedPr(perf.pr);
      setFloatingPrGain(null);
      return;
    }

    const fromPr = prevPrRef.current;
    const toPr = perf.pr;
    if (toPr === fromPr) {
      setDisplayedPr(toPr);
      return;
    }

    prevPrRef.current = toPr;
    const delta = toPr - fromPr;
    if (delta > 0) {
      setFloatingPrGain({ delta, id: Date.now() });
    }

    const durationMs = 520;
    const startTs = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayedPr(Math.round(fromPr + (toPr - fromPr) * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);

    const badgeTimer = window.setTimeout(() => {
      setFloatingPrGain(null);
    }, 1050);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(badgeTimer);
    };
  }, [activeKit.id, perf.pr]);

  const selectedPartLevel = activeUpgrades[selectedUpgradePart] || 1;
  const canPreviewUpgrade =
    activeTab === 'upgrades' && isUnlocked && selectedPartLevel < 5;
  const previewUpgrades: CarUpgradeLevels = canPreviewUpgrade
    ? {
        ...activeUpgrades,
        [selectedUpgradePart]: Math.min(5, selectedPartLevel + 1),
      }
    : activeUpgrades;
  const previewPerf = getEffectiveCarPerformance(activeKit, previewUpgrades);

  const currentIndex = BODY_KITS.findIndex((k) => k.id === activeKit.id);

  useEffect(() => {
    onPreviewKit(activeKit, previewRimId, previewSpoilerId, previewPaintHex, previewPaintId);
  }, []);

  // Subscribe to 3D car GLB load state so Garage shows instant visual feedback for cold car loads
  useEffect(() => {
    const unsub = window.__theRaceEngine?.onCarLoadStateChange?.((st) => {
      setIsCarModelLoading(Boolean(st?.loading));
    });
    return () => {
      unsub?.();
    };
  }, []);

  // Prioritize outward neighbors (+1, -1, +2, -2, ...) dynamically after settling so rapid '<' / '>' taps stay 0ms responsive!
  useEffect(() => {
    const orderedIds: BodyKitId[] = [];
    const seen = new Set<BodyKitId>();
    const pushIdx = (idx: number) => {
      const k = BODY_KITS[(idx + BODY_KITS.length) % BODY_KITS.length];
      if (k && !seen.has(k.id)) {
        seen.add(k.id);
        orderedIds.push(k.id);
      }
    };
    pushIdx(currentIndex);
    for (let step = 1; step <= BODY_KITS.length; step++) {
      pushIdx(currentIndex + step);
      pushIdx(currentIndex - step);
    }
    const prewarmTimer = window.setTimeout(() => {
      window.__theRaceEngine?.prewarmGarageCars?.(orderedIds);
    }, 360);
    const nextCarId = orderedIds[1];
    const prefetchTimer = nextCarId
      ? window.setTimeout(() => {
          window.__theRaceEngine?.prefetchCar?.(nextCarId);
        }, 420)
      : 0;
    return () => {
      window.clearTimeout(prewarmTimer);
      if (prefetchTimer) window.clearTimeout(prefetchTimer);
    };
  }, [currentIndex]);

  const showToast = (text: string, tone: 'error' | 'success' = 'error') => {
    setToastMsg({ text, tone });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2600);
  };

  const triggerUnlockSuccessBanner = (kit: BodyKitSpec, viaCareerLevel?: boolean) => {
    setToastMsg(null);
    if (
      window.__theRaceHapticsEnabled !== false &&
      typeof navigator !== 'undefined' &&
      navigator.vibrate
    ) {
      navigator.vibrate([35, 45, 65]);
    }
    setUnlockedBanner({
      carName: kit.name,
      tier: kit.tier,
      viaCareerLevel,
      id: Date.now(),
    });
    if (unlockBannerTimerRef.current) {
      window.clearTimeout(unlockBannerTimerRef.current);
    }
    unlockBannerTimerRef.current = window.setTimeout(() => {
      setUnlockedBanner(null);
    }, 2400);
  };

  const handleCarSelect = (kit: BodyKitSpec) => {
    setSelectedKitId(kit.id);
    setToastMsg(null);
    const targetUnlocked = unlockedKits.includes(kit.id);

    // Locked cars ALWAYS preview strictly in their authentic factory stock color, stock rims & stock deck!
    // Never leak an unlocked car's custom paint/rims/spoiler onto locked showroom cars.
    const nextRim: RimId = targetUnlocked && unlockedRims.includes(equippedRimId) ? equippedRimId : 'rim0';
    const nextSpoiler: SpoilerId =
      targetUnlocked && unlockedSpoilers.includes(equippedSpoilerId) ? equippedSpoilerId : 'spoiler0';
    const nextPaintHex =
      targetUnlocked && equippedPaintId && unlockedPaints.includes(equippedPaintId)
        ? equippedPaintHex
        : null;
    const nextPaintId =
      targetUnlocked && equippedPaintId && unlockedPaints.includes(equippedPaintId)
        ? equippedPaintId
        : null;

    setPreviewRimId(nextRim);
    setPreviewSpoilerId(nextSpoiler);
    setPreviewPaintHex(nextPaintHex);
    setPreviewPaintId(nextPaintId);

    if (targetUnlocked) {
      onSelectKit(kit, nextRim, nextSpoiler, nextPaintHex, nextPaintId);
    } else {
      onPreviewKit(kit, nextRim, nextSpoiler, nextPaintHex, nextPaintId);
    }
  };

  const handlePrevCar = () => {
    const prevIdx = (currentIndex - 1 + BODY_KITS.length) % BODY_KITS.length;
    handleCarSelect(BODY_KITS[prevIdx]);
  };

  const handleNextCar = () => {
    const nextIdx = (currentIndex + 1) % BODY_KITS.length;
    handleCarSelect(BODY_KITS[nextIdx]);
  };

  const handleTabClick = (tabId: WorkshopTab) => {
    window.__theRaceEngine?.playUiClick('click');
    setActiveTab((prev) => (prev === tabId ? null : tabId));
  };

  const getSafeOwnedCustomization = () => {
    const safeRim = unlockedRims.includes(previewRimId) ? previewRimId : equippedRimId;
    const safeSpoiler = unlockedSpoilers.includes(previewSpoilerId)
      ? previewSpoilerId
      : equippedSpoilerId;
    const safePaintOwned =
      previewPaintId === null || unlockedPaints.includes(previewPaintId);
    const safePaintHex = safePaintOwned ? previewPaintHex : equippedPaintHex;
    const safePaintId = safePaintOwned ? previewPaintId : equippedPaintId;
    return { safeRim, safeSpoiler, safePaintHex, safePaintId };
  };

  const handleUnlockOrEquip = () => {
    const { safeRim, safeSpoiler, safePaintHex, safePaintId } = getSafeOwnedCustomization();
    const res = onSelectKit(activeKit, safeRim, safeSpoiler, safePaintHex, safePaintId);
    if (res && !res.ok) {
      showToast(
        res.error ||
          `Not enough coins! Need ${(activeKit.unlockCost - coins).toLocaleString()} more coins.`,
        'error'
      );
      return;
    }

    if (res && res.unlocked) {
      triggerUnlockSuccessBanner(activeKit, res.viaCareerLevel);
    }
  };

  // Live 3D preview & persistent Buy/Equip handlers for Customize items
  const handleSelectOrPreviewPaint = (paint: PaintSpec | null) => {
    const nextHex = paint ? paint.hex : null;
    const nextId = paint ? paint.id : null;
    const isOwned = !paint || unlockedPaints.includes(paint.id);

    setPreviewPaintHex(nextHex);
    setPreviewPaintId(nextId);

    if (isOwned) {
      window.__theRaceEngine?.playUiClick('equip');
      if (isUnlocked) {
        const safeRim = unlockedRims.includes(previewRimId) ? previewRimId : equippedRimId;
        const safeSpoiler = unlockedSpoilers.includes(previewSpoilerId)
          ? previewSpoilerId
          : equippedSpoilerId;
        onSelectKit(activeKit, safeRim, safeSpoiler, nextHex, nextId);
      } else {
        onPreviewKit(activeKit, previewRimId, previewSpoilerId, nextHex, nextId);
      }
    } else {
      // Unowned paint: preview live on the 3D car immediately!
      onPreviewKit(activeKit, previewRimId, previewSpoilerId, nextHex, nextId);
    }
  };

  const handleSelectOrPreviewRim = (rimId: RimId) => {
    const isOwned = unlockedRims.includes(rimId);
    setPreviewRimId(rimId);

    if (isOwned) {
      window.__theRaceEngine?.playUiClick('equip');
      if (isUnlocked) {
        const safeSpoiler = unlockedSpoilers.includes(previewSpoilerId)
          ? previewSpoilerId
          : equippedSpoilerId;
        const safePaintOwned = previewPaintId === null || unlockedPaints.includes(previewPaintId);
        onSelectKit(
          activeKit,
          rimId,
          safeSpoiler,
          safePaintOwned ? previewPaintHex : equippedPaintHex,
          safePaintOwned ? previewPaintId : equippedPaintId
        );
      } else {
        onPreviewKit(activeKit, rimId, previewSpoilerId, previewPaintHex, previewPaintId);
      }
    } else {
      onPreviewKit(activeKit, rimId, previewSpoilerId, previewPaintHex, previewPaintId);
    }
  };

  const handleSelectOrPreviewSpoiler = (spoilerId: SpoilerId) => {
    const isOwned = unlockedSpoilers.includes(spoilerId);
    setPreviewSpoilerId(spoilerId);
    window.__theRaceEngine?.setGarageFocusPart?.('spoiler');

    if (isOwned) {
      window.__theRaceEngine?.playUiClick('equip');
      if (isUnlocked) {
        const safeRim = unlockedRims.includes(previewRimId) ? previewRimId : equippedRimId;
        const safePaintOwned = previewPaintId === null || unlockedPaints.includes(previewPaintId);
        onSelectKit(
          activeKit,
          safeRim,
          spoilerId,
          safePaintOwned ? previewPaintHex : equippedPaintHex,
          safePaintOwned ? previewPaintId : equippedPaintId
        );
      } else {
        onPreviewKit(activeKit, previewRimId, spoilerId, previewPaintHex, previewPaintId);
      }
    } else {
      onPreviewKit(activeKit, previewRimId, spoilerId, previewPaintHex, previewPaintId);
    }
  };

  const handleBuyActivePreviewItem = (
    category: 'paint' | 'rim' | 'spoiler',
    itemId: string,
    label: string
  ) => {
    const res = onBuyCustomItem(category, itemId);
    if (!res.ok) {
      showToast(res.error || 'Not enough coins!', 'error');
      return;
    }
    if (
      window.__theRaceHapticsEnabled !== false &&
      typeof navigator !== 'undefined' &&
      navigator.vibrate
    ) {
      navigator.vibrate(25);
    }
    showToast(`${label} unlocked & equipped!`, 'success');

    // Immediately persist & equip the newly purchased item
    const nextRim = category === 'rim' ? (itemId as RimId) : (unlockedRims.includes(previewRimId) ? previewRimId : equippedRimId);
    const nextSpoiler = category === 'spoiler' ? (itemId as SpoilerId) : (unlockedSpoilers.includes(previewSpoilerId) ? previewSpoilerId : equippedSpoilerId);
    const paintObj = category === 'paint' ? PAINT_OPTIONS.find((p) => p.id === itemId) : null;
    const nextPaintHex =
      category === 'paint'
        ? (paintObj?.hex ?? null)
        : (previewPaintId === null || unlockedPaints.includes(previewPaintId) ? previewPaintHex : equippedPaintHex);
    const nextPaintId =
      category === 'paint'
        ? itemId
        : (previewPaintId === null || unlockedPaints.includes(previewPaintId) ? previewPaintId : equippedPaintId);

    if (isUnlocked) {
      onSelectKit(activeKit, nextRim, nextSpoiler, nextPaintHex, nextPaintId);
    } else {
      onPreviewKit(activeKit, nextRim, nextSpoiler, nextPaintHex, nextPaintId);
    }
  };

  const classColorMap: Record<CarClassTier, string> = {
    D: 'bg-sky-500 text-slate-950',
    C: 'bg-emerald-400 text-slate-950',
    B: 'bg-violet-400 text-slate-950',
    A: 'bg-amber-400 text-slate-950',
    S: 'bg-gradient-to-br from-rose-500 via-amber-400 to-yellow-300 text-slate-950',
  };

  const upgradeRows: {
    key: UpgradePartKey;
    label: string;
    shortBoost: string;
    visualCue: string;
    accent: string;
  }[] = [
    {
      key: 'engine',
      label: 'Engine',
      shortBoost: '+3 Speed',
      visualCue: 'Titanium Exhaust',
      accent: '#38bdf8',
    },
    {
      key: 'turbo',
      label: 'Turbo',
      shortBoost: '+3 Accel',
      visualCue: 'Aero Vent Sheen',
      accent: '#f59e0b',
    },
    {
      key: 'tires',
      label: 'Tires',
      shortBoost: '+3 Grip',
      visualCue: 'Wide + Calipers',
      accent: '#10b981',
    },
  ];

  const statBarScaleMax = Math.max(
    110,
    previewPerf.stats.speed,
    previewPerf.stats.acceleration,
    previewPerf.stats.handling,
    previewPerf.stats.drift
  );

  // Detect if the currently previewed Customize item is unowned so we show a crisp Buy & Equip CTA
  const activePreviewPaintSpec = previewPaintId
    ? PAINT_OPTIONS.find((p) => p.id === previewPaintId) || null
    : null;
  const unownedPaintPreview =
    customizeSubTab === 'paint' &&
    activePreviewPaintSpec &&
    !unlockedPaints.includes(activePreviewPaintSpec.id)
      ? activePreviewPaintSpec
      : null;

  const activePreviewRimSpec = RIM_OPTIONS.find((r) => r.id === previewRimId) || RIM_OPTIONS[0];
  const unownedRimPreview =
    customizeSubTab === 'rims' && !unlockedRims.includes(activePreviewRimSpec.id)
      ? activePreviewRimSpec
      : null;

  const activePreviewSpoilerSpec =
    SPOILER_OPTIONS.find((s) => s.id === previewSpoilerId) || SPOILER_OPTIONS[0];
  const unownedSpoilerPreview =
    customizeSubTab === 'spoiler' && !unlockedSpoilers.includes(activePreviewSpoilerSpec.id)
      ? activePreviewSpoilerSpec
      : null;

  const pendingBuyItem: {
    category: 'paint' | 'rim' | 'spoiler';
    id: string;
    name: string;
    cost: number;
  } | null = unownedPaintPreview
    ? {
        category: 'paint',
        id: unownedPaintPreview.id,
        name: unownedPaintPreview.name,
        cost: unownedPaintPreview.cost,
      }
    : unownedRimPreview
      ? {
          category: 'rim',
          id: unownedRimPreview.id,
          name: unownedRimPreview.name,
          cost: unownedRimPreview.cost,
        }
      : unownedSpoilerPreview
        ? {
            category: 'spoiler',
            id: unownedSpoilerPreview.id,
            name: unownedSpoilerPreview.name,
            cost: unownedSpoilerPreview.cost,
          }
        : null;

  const renderLockIcon = (className = 'w-3.5 h-3.5') => (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );

  // Modern metallic gold coin emblem matching Home Lobby
  const renderCoinIcon = (sizeClass = 'w-3.5 h-3.5') => (
    <span
      className={`${sizeClass} rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 border border-amber-200/90 inline-flex items-center justify-center shadow-[0_0_6px_rgba(251,191,36,0.45)] shrink-0`}
      aria-hidden="true"
    >
      <span className="w-1.5 h-1.5 rounded-full border border-amber-950/60 bg-amber-100" />
    </span>
  );

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between select-none font-['Plus_Jakarta_Sans']"
      style={{
        paddingTop: 'max(10px, env(safe-area-inset-top))',
        paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(14px, env(safe-area-inset-left))',
        paddingRight: 'max(14px, env(safe-area-inset-right))',
      }}
    >
      {/* Subtle Non-Intrusive Car Model Loading Indicator */}
      {isCarModelLoading && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center gap-2 px-3 py-1 rounded-full bg-[#09090c]/95 border border-white/25 shadow-lg">
          <span className="w-2.5 h-2.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
          <span className="font-['Orbitron'] font-bold text-[10px] tracking-[0.14em] uppercase text-white">
            Loading Vehicle...
          </span>
        </div>
      )}

      {/* 1. MINIMAL FLOATING TOP BAR */}
      <header className="pointer-events-none flex items-center justify-between gap-1.5 sm:gap-2 w-full shrink-0">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            window.__theRaceEngine?.playUiClick('click');
            onBackToMenu();
          }}
          style={{ touchAction: 'manipulation' }}
          className="pointer-events-auto h-8 sm:h-9 px-2.5 sm:px-4 rounded-full bg-[#08080a]/92 border border-white/18 hover:border-white/70 text-[11px] sm:text-xs font-semibold text-white flex items-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0 shadow-lg"
        >
          <span aria-hidden="true">←</span>
          <span>Lobby</span>
        </button>

        <div className="pointer-events-auto flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-full bg-[#08080a]/92 border border-white/18 min-w-0 max-w-[54vw] sm:max-w-none shadow-lg">
          <span
            className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md font-['Orbitron'] italic font-black text-[10px] sm:text-xs flex items-center justify-center shrink-0 ${classColorMap[perf.carClass]}`}
          >
            {perf.carClass}
          </span>
          <span className="font-['Orbitron'] italic font-black text-[11px] sm:text-sm text-white tracking-wide sm:tracking-wider uppercase whitespace-nowrap truncate">
            {activeKit.name}
          </span>
          {perf.isMaxUpgraded ? (
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-white text-black font-['Orbitron'] font-black text-[9px] sm:text-[10px] tracking-wider uppercase shrink-0">
              MAX · PR {displayedPr}
            </span>
          ) : (
            <span className="hidden sm:flex px-1.5 py-0.5 rounded bg-white/10 font-mono font-bold text-[10px] sm:text-[11px] text-white tabular-nums shrink-0 items-center gap-1">
              <span>PR {displayedPr}</span>
              {canPreviewUpgrade && previewPerf.pr > perf.pr && (
                <span className="text-emerald-400">→ {previewPerf.pr}</span>
              )}
            </span>
          )}
          {!isUnlocked && (
            <span
              className="text-zinc-300 inline-flex items-center shrink-0"
              title="Locked Car"
            >
              {renderLockIcon('w-3 h-3 sm:w-3.5 sm:h-3.5')}
            </span>
          )}
          <span className="hidden sm:inline text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
            {currentIndex + 1}/{BODY_KITS.length}
          </span>
        </div>

        <div
          className="pointer-events-auto h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-full flex items-center gap-1 sm:gap-1.5 border border-amber-400/35 shrink-0 whitespace-nowrap shadow-lg bg-[#08080a]/92"
          title="Coins Balance"
        >
          {renderCoinIcon()}
          <span className="text-[11px] sm:text-xs font-semibold text-amber-100 tracking-wide whitespace-nowrap">
            <strong className="font-['Orbitron'] font-extrabold text-amber-100 tabular-nums">
              {coins.toLocaleString()}
            </strong>
          </span>
        </div>
      </header>

      {/* 2. SPACIOUS HERO-FIRST 360° 3D CAR SHOWROOM STAGE */}
      <div
        className="flex-1 w-full pointer-events-auto relative flex items-center justify-between cursor-grab active:cursor-grabbing min-h-[100px]"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          dragXRef.current = e.clientX;
          dragPointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic event capture failure
          }
          window.__theRaceEngine?.setShowroomDragging?.(true);
        }}
        onPointerMove={(e) => {
          if (dragXRef.current === null) return;
          if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
          const dx = e.clientX - dragXRef.current;
          if (dx === 0) return;
          dragXRef.current = e.clientX;
          window.__theRaceEngine?.rotateShowroom?.(dx * 0.012);
        }}
        onPointerUp={(e) => {
          if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
          dragXRef.current = null;
          dragPointerIdRef.current = null;
          try {
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // Ignore release error
          }
          window.__theRaceEngine?.setShowroomDragging?.(false);
        }}
        onPointerCancel={(e) => {
          if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
          dragXRef.current = null;
          dragPointerIdRef.current = null;
          window.__theRaceEngine?.setShowroomDragging?.(false);
        }}
        onLostPointerCapture={() => {
          dragXRef.current = null;
          dragPointerIdRef.current = null;
          window.__theRaceEngine?.setShowroomDragging?.(false);
        }}
      >
        {/* Ultra-Compact Low-Profile Top-Left Stat Card (Monochrome B&W) */}
        <aside
          data-garage-stats-panel="true"
          aria-label="Vehicle Performance Stats"
          className="pointer-events-none absolute top-0.5 left-0 z-10 w-38 sm:w-46 px-2 py-1.5 rounded-xl bg-[#08080a]/88 border border-white/16 shadow-xl flex flex-col gap-0.5"
        >
          <div className="flex items-center justify-between gap-1 pb-0.5 border-b border-white/12">
            <span className="text-[8.5px] font-semibold tracking-wider uppercase text-zinc-400">
              Stats
            </span>
            <div className="flex items-center gap-1">
              <span className="font-mono font-bold text-[9.5px] tabular-nums text-white">
                PR {displayedPr}
              </span>
              {perf.isMaxUpgraded && (
                <span className="px-1 py-px rounded bg-white text-[7.5px] font-['Orbitron'] font-black text-black uppercase leading-none">
                  MAX
                </span>
              )}
              {canPreviewUpgrade && previewPerf.pr > perf.pr && (
                <span className="text-[9px] font-mono font-bold text-emerald-400 tabular-nums">
                  →{previewPerf.pr}
                </span>
              )}
              {floatingPrGain && (
                <span
                  key={floatingPrGain.id}
                  className="text-[9.5px] font-mono font-black text-white tabular-nums animate-bounce"
                >
                  +{floatingPrGain.delta} PR
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-0.5">
            {[
              {
                label: 'Speed',
                val: perf.stats.speed,
                nextVal: previewPerf.stats.speed,
                delta: UPGRADE_STAT_DELTAS[selectedUpgradePart].speed,
                color: 'bg-cyan-400',
              },
              {
                label: 'Accel',
                val: perf.stats.acceleration,
                nextVal: previewPerf.stats.acceleration,
                delta: UPGRADE_STAT_DELTAS[selectedUpgradePart].acceleration,
                color: 'bg-amber-400',
              },
              {
                label: 'Grip',
                val: perf.stats.handling,
                nextVal: previewPerf.stats.handling,
                delta: UPGRADE_STAT_DELTAS[selectedUpgradePart].handling,
                color: 'bg-emerald-400',
              },
              {
                label: 'Drift',
                val: perf.stats.drift,
                nextVal: previewPerf.stats.drift,
                delta: UPGRADE_STAT_DELTAS[selectedUpgradePart].drift,
                color: 'bg-white',
              },
            ].map((stat) => {
              const showPlus = canPreviewUpgrade && stat.nextVal > stat.val;
              const basePct = Math.min(
                showPlus ? 82 : 100,
                Math.round((stat.val / statBarScaleMax) * 100)
              );
              const plusPct = showPlus
                ? Math.max(8, Math.min(100 - basePct, stat.delta * 4))
                : 0;

              return (
                <div key={stat.label} className="flex items-center gap-1.5 leading-tight">
                  <span className="text-[9px] font-medium text-zinc-400 w-7 shrink-0">
                    {stat.label}
                  </span>
                  <div className="flex-1 h-1 bg-white/12 rounded-full overflow-hidden flex items-center">
                    <div
                      className={`h-full ${stat.color} transition-all duration-200`}
                      style={{ width: `${basePct}%` }}
                    />
                    {showPlus && (
                      <div
                        className="h-full bg-emerald-400 transition-all duration-200"
                        style={{ width: `${plusPct}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[9px] font-mono font-bold tabular-nums text-white min-w-[26px] text-right">
                    {stat.val}
                    {showPlus && (
                      <span className="text-emerald-400 ml-0.5">+{stat.delta}</span>
                    )}
                  </span>
                </div>
              );
            })}
            {/* Highway Rush Fuel-Oxygen Stat Bar */}
            {(() => {
              const curFuelSec = perf.fuel.maxFuelSeconds;
              const nextFuelSec = previewPerf.fuel.maxFuelSeconds;
              const fuelDelta = Number((nextFuelSec - curFuelSec).toFixed(1));
              const showFuelPlus = canPreviewUpgrade && fuelDelta > 0;
              const fuelBasePct = Math.min(
                showFuelPlus ? 84 : 100,
                Math.max(18, Math.round((curFuelSec / 32.0) * 100))
              );
              const fuelPlusPct = showFuelPlus
                ? Math.max(6, Math.min(100 - fuelBasePct, Math.round((fuelDelta / 32.0) * 100 * 3)))
                : 0;

              return (
                <div className="flex items-center gap-1.5 pt-0.5 border-t border-white/12 mt-0.5 leading-tight">
                  <span className="text-[9px] font-semibold text-cyan-300 w-7 shrink-0">
                    FUEL
                  </span>
                  <div className="flex-1 h-1 bg-white/12 rounded-full overflow-hidden flex items-center">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-200"
                      style={{ width: `${fuelBasePct}%` }}
                    />
                    {showFuelPlus && (
                      <div
                        className="h-full bg-emerald-300 transition-all duration-200"
                        style={{ width: `${fuelPlusPct}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[9px] font-mono font-bold tabular-nums text-cyan-200 min-w-[26px] text-right whitespace-nowrap">
                    {curFuelSec.toFixed(1)}s
                    {showFuelPlus && (
                      <span className="text-emerald-400 ml-0.5">+{fuelDelta.toFixed(1)}s</span>
                    )}
                  </span>
                </div>
              );
            })()}
          </div>
        </aside>

        {/* Left / Right Car Switch Arrows (< >) — cleanly clear of STATS/FUEL */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            handlePrevCar();
          }}
          aria-label="Previous Car"
          style={{ touchAction: 'manipulation' }}
          className="relative z-20 shrink-0 self-end mb-2 sm:mb-5 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#08080a]/90 border border-white/22 hover:border-white hover:bg-white hover:text-black text-white font-bold text-xl flex items-center justify-center cursor-pointer shadow-lg active:scale-90 transition-colors"
        >
          ‹
        </button>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            handleNextCar();
          }}
          aria-label="Next Car"
          style={{ touchAction: 'manipulation' }}
          className="relative z-20 shrink-0 self-end mb-2 sm:mb-5 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#08080a]/90 border border-white/22 hover:border-white hover:bg-white hover:text-black text-white font-bold text-xl flex items-center justify-center cursor-pointer shadow-lg active:scale-90 transition-colors"
        >
          ›
        </button>

        {/* UNLOCK CEREMONY: Animated "CAR UNLOCKED" Celebration Banner */}
        {unlockedBanner && (
          <div
            key={unlockedBanner.id}
            className="pointer-events-none absolute inset-x-0 top-2 sm:top-4 z-40 flex flex-col items-center justify-center"
          >
            <div
              className="px-5 py-2 rounded-2xl bg-[#070b14]/95 border-2 border-amber-300 shadow-[0_0_32px_rgba(251,191,36,0.75)] flex flex-col items-center gap-0.5 animate-bounce"
              style={{ transform: 'skewX(-8deg)' }}
            >
              <div
                style={{ transform: 'skewX(8deg)' }}
                className="flex items-center gap-2"
              >
                <span className="px-2 py-0.5 rounded bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-slate-950 font-['Orbitron'] font-black text-[10px] tracking-widest uppercase">
                  CLASS {unlockedBanner.tier}
                </span>
                <span className="font-['Orbitron'] italic font-black text-sm sm:text-base text-amber-300 tracking-widest uppercase">
                  CAR UNLOCKED
                </span>
              </div>
              <div
                style={{ transform: 'skewX(8deg)' }}
                className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-white tracking-wider uppercase"
              >
                {unlockedBanner.carName} · AUTO-EQUIPPED
              </div>
            </div>
          </div>
        )}

        {/* TOAST FEEDBACK (Insufficient Coins or Purchase Confirmed) */}
        {toastMsg && (
          <div
            role="alert"
            className="pointer-events-none absolute inset-x-0 bottom-1.5 z-40 flex items-center justify-center px-4"
          >
            <div
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-xl flex items-center gap-2 border ${
                toastMsg.tone === 'success'
                  ? 'bg-emerald-950/95 border-emerald-400/75 text-emerald-100'
                  : 'bg-rose-950/95 border-rose-400/75 text-rose-100'
              }`}
            >
              {toastMsg.tone === 'error' &&
                renderLockIcon('w-3.5 h-3.5 text-rose-300 shrink-0')}
              <span>{toastMsg.text}</span>
            </div>
          </div>
        )}
      </div>

      {/* 3. SLEEK, LOW-PROFILE BOTTOM PROGRESSIVE AREA (Zero Overlap with 3D Car) */}
      <div className="pointer-events-none w-full max-w-4xl mx-auto flex flex-col gap-2 shrink-0">
        {activeTab === 'upgrades' && (
          <section
            aria-label="Performance Upgrades"
            className="pointer-events-auto w-full rounded-2xl bg-[#070b14]/92 border border-white/14 px-2.5 py-2 sm:px-3 sm:py-2.5 shadow-2xl"
          >
            <div
              className="w-full overflow-x-auto"
              style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch' }}
            >
              <div className="grid grid-cols-4 gap-2 sm:gap-2.5 min-w-[490px]">
                {upgradeRows.map((row) => {
                  const lvl = activeUpgrades[row.key] || 1;
                  const cost = getUpgradeCost(lvl);
                  const isMax = cost === null;
                  const canUpgrade = isUnlocked && !isMax && coins >= cost;
                  const isSelectedCard = selectedUpgradePart === row.key;

                  return (
                    <div
                      key={row.key}
                      role="button"
                      tabIndex={0}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        window.__theRaceEngine?.playUiClick('click');
                        setSelectedUpgradePart(row.key);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedUpgradePart(row.key);
                        }
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className={`px-2.5 py-2 rounded-xl border flex flex-col gap-1.5 cursor-pointer transition-colors ${
                        isSelectedCard
                          ? 'bg-emerald-950/40 border-emerald-400/80 shadow-[0_0_14px_rgba(52,211,153,0.18)]'
                          : 'bg-slate-900/78 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 leading-none">
                        <span className="text-[11px] sm:text-xs font-bold text-white whitespace-nowrap">
                          {row.label}
                        </span>
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            isMax ? 'text-amber-300 font-bold' : 'text-slate-300'
                          }`}
                        >
                          Lv.{lvl}/5
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-1">
                        {[1, 2, 3, 4, 5].map((pip) => {
                          const isFilled = pip <= lvl;
                          const isNextPreview =
                            isSelectedCard && isUnlocked && !isMax && pip === lvl + 1;
                          return (
                            <div
                              key={pip}
                              className="h-1 rounded-full transition-colors"
                              style={{
                                backgroundColor: isFilled
                                  ? row.accent
                                  : isNextPreview
                                    ? '#34d399'
                                    : 'rgba(255,255,255,0.12)',
                              }}
                            />
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-0.5">
                        <div className="flex flex-col leading-tight min-w-0">
                          <span className="text-[9.5px] font-semibold text-emerald-300 whitespace-nowrap truncate">
                            {isMax ? 'Maxed Out' : row.shortBoost}
                          </span>
                          <span className="text-[8.5px] text-slate-400 whitespace-nowrap truncate">
                            {row.visualCue}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={!canUpgrade}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedUpgradePart(row.key);
                            if (
                              window.__theRaceHapticsEnabled !== false &&
                              typeof navigator !== 'undefined' &&
                              navigator.vibrate
                            ) {
                              navigator.vibrate(30);
                            }
                            onUpgradePart(activeKit, row.key);
                          }}
                          style={{ touchAction: 'manipulation' }}
                          className={`py-1 px-2 rounded-full text-[10px] sm:text-[11px] font-bold transition-colors whitespace-nowrap flex items-center gap-1 shrink-0 ${
                            !isUnlocked
                              ? 'bg-slate-950/80 text-slate-500 cursor-not-allowed'
                              : isMax
                                ? 'bg-amber-400/20 text-amber-300 border border-amber-300/40 cursor-default'
                                : canUpgrade
                                  ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer active:scale-95'
                                  : 'bg-slate-950/80 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {!isUnlocked ? (
                            <span>Locked</span>
                          ) : isMax ? (
                            <span>MAX</span>
                          ) : (
                            <>
                              {renderCoinIcon('w-3 h-3')}
                              <span className="tabular-nums">{cost.toLocaleString()}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'customize' && (
          <section
            aria-label="Visual Customization"
            className="pointer-events-auto w-full rounded-2xl bg-[#070b14]/92 border border-white/14 px-2.5 py-2 sm:px-3 sm:py-2.5 shadow-2xl flex flex-col gap-2"
          >
            {/* Top Mini Row inside Customize: Sub-category tabs + Instant Buy & Equip CTA when previewing an unowned item */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 shrink-0">
                {(
                  [
                    { id: 'paint', label: 'Paint' },
                    { id: 'rims', label: 'Rims' },
                    { id: 'spoiler', label: 'Spoiler' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      window.__theRaceEngine?.playUiClick('click');
                      setCustomizeSubTab(sub.id);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      customizeSubTab === sub.id
                        ? 'bg-amber-400 border-amber-200 text-slate-950 font-bold'
                        : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {pendingBuyItem ? (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() =>
                    handleBuyActivePreviewItem(
                      pendingBuyItem.category,
                      pendingBuyItem.id,
                      pendingBuyItem.name
                    )
                  }
                  style={{ touchAction: 'manipulation' }}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer active:scale-95 whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                    coins >= pendingBuyItem.cost
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-300 border-amber-100 text-slate-950 shadow-[0_0_14px_rgba(251,191,36,0.45)]'
                      : 'bg-slate-900/90 border-rose-400/50 text-rose-200'
                  }`}
                >
                  <span>BUY &amp; EQUIP</span>
                  {renderCoinIcon('w-3 h-3')}
                  <span className="font-mono tabular-nums">
                    {pendingBuyItem.cost.toLocaleString()}
                  </span>
                </button>
              ) : (
                <span className="text-[10px] font-medium text-slate-400 truncate">
                  {customizeSubTab === 'paint'
                    ? '13 PBR Finishes · Tap to preview or equip'
                    : customizeSubTab === 'rims'
                      ? '3D Alloy Rim Swaps · Live 360° Preview'
                      : '3D Aero Rear Wings · Live 360° Preview'}
                </span>
              )}
            </div>

            {/* Horizontal Strip of Swatches / Rims / Spoilers */}
            <div
              className="w-full overflow-x-auto pb-0.5"
              style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch' }}
            >
              {customizeSubTab === 'paint' && (
                <div className="flex items-stretch gap-2 w-max">
                  {/* Free Factory Stock Finish */}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => handleSelectOrPreviewPaint(null)}
                    style={{ touchAction: 'manipulation' }}
                    className={`w-[78px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-between gap-1 cursor-pointer transition-colors shrink-0 ${
                      previewPaintId === null
                        ? 'bg-cyan-500/20 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                        : 'bg-slate-900/75 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-full border border-white/40 bg-gradient-to-br from-slate-200 via-slate-500 to-slate-900 shrink-0" />
                    <span className="text-[9.5px] font-semibold text-white leading-tight text-center truncate w-full">
                      Factory
                    </span>
                    <span
                      className={`text-[8.5px] font-bold uppercase tracking-wide ${
                        isUnlocked && equippedPaintId === null
                          ? 'text-cyan-300'
                          : !isUnlocked && previewPaintId === null
                            ? 'text-cyan-300'
                            : 'text-emerald-300'
                      }`}
                    >
                      {isUnlocked
                        ? equippedPaintId === null
                          ? 'Equipped'
                          : 'Owned'
                        : previewPaintId === null
                          ? 'Stock'
                          : 'Owned'}
                    </span>
                  </button>

                  {PAINT_OPTIONS.map((p) => {
                    const isSelected = previewPaintId === p.id;
                    const isOwned = unlockedPaints.includes(p.id);
                    const isEquippedPaint = isUnlocked && equippedPaintId === p.id;

                    return (
                      <button
                        key={p.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          if (!isOwned && isSelected) {
                            handleBuyActivePreviewItem('paint', p.id, p.name);
                          } else {
                            handleSelectOrPreviewPaint(p);
                          }
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`w-[86px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-between gap-1 cursor-pointer transition-colors shrink-0 ${
                          isSelected
                            ? isOwned
                              ? 'bg-cyan-500/20 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                              : 'bg-amber-500/18 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                            : 'bg-slate-900/75 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div className="relative flex items-center justify-center">
                          <span
                            className={`w-6 h-6 rounded-full border shadow-md block ${
                              p.id === 'paint_champ_white' ? 'border-white/85' : 'border-white/45'
                            }`}
                            style={getPaintSwatchStyle(p)}
                          />
                        </div>
                        <span
                          className="text-[9px] font-semibold text-white leading-tight text-center line-clamp-1 w-full"
                          title={`${p.name} (${p.finishLabel})`}
                        >
                          {p.name}
                        </span>
                        <div className="flex items-center justify-center gap-1 leading-none">
                          {isEquippedPaint ? (
                            <span className="text-[8.5px] font-bold uppercase text-cyan-300">
                              Equipped
                            </span>
                          ) : isOwned ? (
                            <span className="text-[8.5px] font-bold uppercase text-emerald-300">
                              Owned
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold text-amber-300 tabular-nums">
                              {renderCoinIcon('w-2.5 h-2.5')}
                              {p.cost.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {customizeSubTab === 'rims' && (
                <div className="flex items-stretch gap-2 w-max">
                  {RIM_OPTIONS.map((rim) => {
                    const isSelected = previewRimId === rim.id;
                    const isOwned = unlockedRims.includes(rim.id);
                    const isEquippedRim = isUnlocked && equippedRimId === rim.id;

                    return (
                      <button
                        key={rim.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          if (!isOwned && isSelected) {
                            handleBuyActivePreviewItem('rim', rim.id, rim.name);
                          } else {
                            handleSelectOrPreviewRim(rim.id);
                          }
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`px-3 py-2 rounded-xl border flex items-center gap-2.5 cursor-pointer transition-colors shrink-0 ${
                          isSelected
                            ? isOwned
                              ? 'bg-cyan-500/20 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                              : 'bg-amber-500/18 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                            : 'bg-slate-900/78 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center bg-slate-950"
                          style={{ borderColor: rim.accentHex }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: rim.accentHex }}
                          />
                        </span>
                        <div className="flex flex-col items-start leading-tight">
                          <span className="text-[11px] font-bold text-white whitespace-nowrap">
                            {rim.name}
                          </span>
                          {isEquippedRim ? (
                            <span className="text-[9px] font-bold uppercase text-cyan-300">
                              Equipped
                            </span>
                          ) : isOwned ? (
                            <span className="text-[9px] font-bold uppercase text-emerald-300">
                              Owned
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[9.5px] font-mono font-bold text-amber-300 tabular-nums">
                              {renderCoinIcon('w-2.5 h-2.5')}
                              {rim.cost.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {customizeSubTab === 'spoiler' && (
                <div className="grid grid-cols-3 gap-2 w-full sm:w-max">
                  {SPOILER_OPTIONS.map((sp) => {
                    const isSelected = previewSpoilerId === sp.id;
                    const isOwned = unlockedSpoilers.includes(sp.id);
                    const isEquippedSpoiler = isUnlocked && equippedSpoilerId === sp.id;

                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          if (!isOwned && isSelected) {
                            handleBuyActivePreviewItem('spoiler', sp.id, sp.name);
                          } else {
                            handleSelectOrPreviewSpoiler(sp.id);
                          }
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`px-2.5 sm:px-3.5 py-2 rounded-xl border flex flex-col items-start gap-0.5 cursor-pointer transition-colors min-w-0 shrink-0 ${
                          isSelected
                            ? isOwned
                              ? 'bg-cyan-500/20 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                              : 'bg-amber-500/18 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                            : 'bg-slate-900/78 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <span className="text-[10.5px] sm:text-[11px] font-bold text-white whitespace-nowrap truncate w-full text-left">
                          {sp.name}
                        </span>
                        {isEquippedSpoiler ? (
                          <span className="text-[9px] font-bold uppercase text-cyan-300">
                            Equipped
                          </span>
                        ) : isOwned ? (
                          <span className="text-[9px] font-bold uppercase text-emerald-300">
                            Owned
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[9.5px] font-mono font-bold text-amber-300 tabular-nums">
                            {renderCoinIcon('w-2.5 h-2.5')}
                            {sp.cost.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* SINGLE CLEAN BOTTOM ACTION BAR (3 non-overlapping slots so UNLOCK never hides Day/Night toggle) */}
        <footer className="pointer-events-none flex items-center justify-between gap-1.5 sm:gap-3 w-full">
          {/* Left slot: Compact Day / Night Showroom Toggle (always visible on locked & unlocked cars) */}
          <div className="pointer-events-auto flex items-center shrink-0">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleToggleNightMode();
              }}
              aria-label={isNightMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              aria-pressed={isNightMode}
              title={isNightMode ? 'Day Mode' : 'Night Mode'}
              style={{ touchAction: 'manipulation' }}
              className={`h-9 w-9 sm:h-10 sm:w-10 rounded-full border flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-colors shadow-lg ${
                isNightMode
                  ? 'bg-white text-black border-white hover:bg-zinc-200'
                  : 'bg-[#08080a]/92 border-white/18 text-zinc-200 hover:border-cyan-400/60 hover:text-white'
              }`}
            >
              {isNightMode ? (
                <svg className="w-4 h-4 sm:w-[18px] sm:h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg className="w-4 h-4 sm:w-[18px] sm:h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>
          </div>

          <nav
            aria-label="Workshop Sections"
            className="pointer-events-auto flex items-center justify-center gap-1.5 sm:gap-3.5 shrink-0"
          >
            {(
              [
                { id: 'upgrades', label: 'Upgrades' },
                { id: 'customize', label: 'Customize' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => handleTabClick(tab.id)}
                  aria-expanded={isActive}
                  style={{ touchAction: 'manipulation' }}
                  className={`h-9 sm:h-10 px-2.5 sm:px-6 rounded-full text-[11px] sm:text-sm font-semibold border transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 shadow-lg ${
                    isActive
                      ? 'bg-white border-cyan-400 text-black font-bold shadow-[0_0_18px_rgba(56,189,248,0.32)]'
                      : 'bg-[#08080a]/92 border-white/18 text-zinc-200 hover:border-cyan-400/60 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Primary Action Button: RACE -> (owned) or UNLOCK (locked) */}
          <div className="pointer-events-auto flex items-center justify-end shrink-0">
            {!isUnlocked ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleUnlockOrEquip}
                style={{ touchAction: 'manipulation' }}
                className={`h-9 sm:h-10 px-2.5 sm:px-5 rounded-full font-['Orbitron'] italic font-black text-[10px] sm:text-sm tracking-wide sm:tracking-wider uppercase border transition-colors active:scale-95 whitespace-nowrap flex items-center gap-1 sm:gap-2 cursor-pointer shadow-lg ${
                  canAfford
                    ? 'bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:from-amber-200 hover:to-amber-300 border-amber-100 text-black shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                    : 'bg-[#08080a]/92 border-rose-400/45 text-zinc-200 hover:border-rose-400/80'
                }`}
              >
                {renderLockIcon('w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0')}
                <span>UNLOCK</span>
                <span className="font-mono font-extrabold text-[10px] sm:text-xs inline-flex items-center gap-0.5 sm:gap-1">
                  {meetsCareerLevel ? (
                    <span>· LV.{activeKit.unlockCareerLevel}</span>
                  ) : (
                    <>
                      {renderCoinIcon('w-3 h-3 sm:w-3.5 sm:h-3.5')}
                      <span className="tabular-nums">
                        {activeKit.unlockCost.toLocaleString()}
                      </span>
                    </>
                  )}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  const { safeRim, safeSpoiler, safePaintHex, safePaintId } =
                    getSafeOwnedCustomization();
                  if (!isEquipped) {
                    onSelectKit(
                      activeKit,
                      safeRim,
                      safeSpoiler,
                      safePaintHex,
                      safePaintId
                    );
                  } else {
                    window.__theRaceEngine?.setBodyKit(
                      activeKit.id,
                      perf.physics,
                      {
                        rimId: safeRim,
                        spoilerId: safeSpoiler,
                        paintHex: safePaintHex,
                        paintFinish: findPaintSpec(safePaintId || safePaintHex),
                        upgradeLevels: activeUpgrades,
                      }
                    );
                  }
                  onStartRace();
                }}
                style={{ touchAction: 'manipulation' }}
                className="h-9 sm:h-10 px-5 sm:px-7 rounded-full bg-white hover:bg-cyan-50 border-2 border-cyan-400/80 text-black font-['Orbitron'] italic font-black text-xs sm:text-sm tracking-wider uppercase cursor-pointer active:scale-95 whitespace-nowrap shadow-[0_0_22px_rgba(56,189,248,0.32)]"
              >
                RACE →
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};
