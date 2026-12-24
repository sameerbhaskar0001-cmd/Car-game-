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
  calculateCarPR,
  findPaintSpec,
  getEffectiveCarPerformance,
  getUpgradeCost,
  normalizeCarId,
} from '../types/game';
import {
  CALIPER_COLORS,
  DEFAULT_PERSONALIZATION,
  NITRO_FLAME_PRESETS,
  normalizePaintFinish,
  type CaliperColor,
  type CarPersonalizationCapabilities,
  type CarPersonalizationConfig,
  type DrlTint,
  type NitroFlameColor,
  type PaintFinish,
  type PlateStyle,
  type RimFinish,
  type SecondaryZoneFinish,
  type StripeStyle,
  type WindowTint,
} from '../rendering/carPersonalizationFX';
import { UnlockRewardCard, type UnlockRewardPayload } from './UnlockRewardCard';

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
  driverPlateText?: string;
  carPersonalizationMap?: Partial<Record<BodyKitId, CarPersonalizationConfig>>;
  onSaveCarPersonalization?: (kitId: BodyKitId, cfg: CarPersonalizationConfig) => void;
  onSelectKit: (
    kit: BodyKitSpec,
    rimId: RimId,
    spoilerId: SpoilerId,
    paintHex?: string | null,
    paintId?: string | null,
    opts?: { skipRev?: boolean; skipClick?: boolean }
  ) => { ok: boolean; unlocked?: boolean; viaCareerLevel?: boolean; error?: string } | void;
  onPreviewKit: (
    kit: BodyKitSpec,
    rimId: RimId,
    spoilerId: SpoilerId,
    paintHex?: string | null,
    paintId?: string | null,
    opts?: { playWhoosh?: boolean; silent?: boolean; playRev?: boolean }
  ) => void;
  onBuyCustomItem: (
    category: 'paint' | 'rim' | 'spoiler',
    itemId: string
  ) => { ok: boolean; purchased?: boolean; error?: string };
  onUpgradePart: (kit: BodyKitSpec, part: UpgradePartKey, skipImmediateFx?: boolean) => void;
  onBackToMenu: () => void;
  onStartRace: () => void;
  isNightMode?: boolean;
  onToggleNightMode?: () => void;
}

type WorkshopTab = 'upgrades' | 'customize';
type CustomizePartTab = 'paint' | 'livery' | 'rims' | 'glass' | 'plate' | 'spoiler' | 'nitro';
type CarClassTier = 'D' | 'C' | 'B' | 'A' | 'S';
type UnlockPopupState = UnlockRewardPayload;

const FINISH_OPTIONS: { id: PaintFinish; label: string }[] = [
  { id: 'gloss', label: 'Gloss' },
  { id: 'metallic', label: 'Metallic' },
  { id: 'matte', label: 'Matte' },
  { id: 'candy', label: 'Candy' },
  { id: 'carbon', label: 'Carbon' },
];
const ZONE_OPTIONS: { id: SecondaryZoneFinish; label: string }[] = [
  { id: 'body', label: 'Body' },
  { id: 'gloss_black', label: 'G-Blk' },
  { id: 'carbon', label: 'Carbon' },
];
const STRIPE_OPTIONS: { id: StripeStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'twin_center', label: 'Twin' },
  { id: 'gt_offset', label: 'GT' },
  { id: 'side_rocker', label: 'Rocker' },
];
const STRIPE_COLORS = ['#ffffff', '#0f172a', '#ef4444', '#f59e0b', '#38bdf8', '#22c55e'];
const RIM_FINISH_OPTIONS: { id: RimFinish; label: string }[] = [
  { id: 'gunmetal', label: 'Gunmetal' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'bronze', label: 'Bronze' },
  { id: 'satin_black', label: 'Satin Blk' },
  { id: 'body_matched', label: 'Matched' },
];
const CALIPER_OPTIONS: { id: CaliperColor; label: string }[] = [
  { id: 'red', label: 'Red' },
  { id: 'yellow', label: 'Yellow' },
  { id: 'cyan', label: 'Cyan' },
  { id: 'orange', label: 'Orange' },
  { id: 'silver', label: 'Silver' },
];
const WINDOW_TINT_OPTIONS: { id: WindowTint; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'smoke', label: 'Smoke' },
  { id: 'limo', label: 'Limo' },
  { id: 'mirror', label: 'Mirror' },
];
const DRL_OPTIONS: { id: DrlTint; label: string }[] = [
  { id: 'white', label: 'White' },
  { id: 'gt3_yellow', label: 'GT3 Yel' },
  { id: 'ice_blue', label: 'Ice Blue' },
];
const NITRO_FLAME_OPTIONS: { id: NitroFlameColor; label: string }[] = [
  { id: 'blue', label: 'Blue' },
  { id: 'purple', label: 'Purple' },
  { id: 'gold', label: 'Gold' },
  { id: 'emerald', label: 'Emerald' },
];
const PLATE_STYLE_OPTIONS: { id: PlateStyle; label: string }[] = [
  { id: 'jdm_white', label: 'JDM' },
  { id: 'euro_plate', label: 'EURO' },
  { id: 'stealth_black', label: 'STEALTH' },
];

function buildPersCfg(
  base: CarPersonalizationConfig | undefined,
  paintHex: string | null
): CarPersonalizationConfig {
  return {
    ...DEFAULT_PERSONALIZATION,
    ...(base || {}),
    finish: normalizePaintFinish(base?.finish ?? DEFAULT_PERSONALIZATION.finish),
    primaryHex: base?.primaryHex || paintHex || DEFAULT_PERSONALIZATION.primaryHex,
  };
}

function personalizationDiffers(
  a: CarPersonalizationConfig,
  b: CarPersonalizationConfig
): boolean {
  return (
    a.finish !== b.finish ||
    String(a.primaryHex) !== String(b.primaryHex) ||
    a.stripe !== b.stripe ||
    String(a.stripeColor) !== String(b.stripeColor) ||
    a.roofZone !== b.roofZone ||
    a.hoodZone !== b.hoodZone ||
    a.rimFinish !== b.rimFinish ||
    a.caliperColor !== b.caliperColor ||
    a.windowTint !== b.windowTint ||
    a.drlTint !== b.drlTint ||
    a.nitroFlameColor !== b.nitroFlameColor ||
    a.plateStyle !== b.plateStyle
  );
}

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
  driverPlateText = 'SAM',
  carPersonalizationMap = {},
  onSaveCarPersonalization,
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
  const [previewPers, setPreviewPers] = useState<CarPersonalizationConfig>(() =>
    buildPersCfg(carPersonalizationMap[normalizeCarId(equippedKitId)], equippedPaintHex)
  );

  const dragXRef = useRef<number | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragAxisRef = useRef<'none' | 'x' | 'y'>('none');
  const swipeHandledRef = useRef<boolean>(false);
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
  const [unlockPopup, setUnlockPopup] = useState<UnlockPopupState | null>(null);
  const [isCarModelLoading, setIsCarModelLoading] = useState(false);
  const [loadingCarName, setLoadingCarName] = useState<string | null>(null);
  const pendingTargetKitRef = useRef<{
    kit: BodyKitSpec;
    rim: RimId;
    spoiler: SpoilerId;
    paintHex: string | null;
    paintId: string | null;
    unlocked: boolean;
  } | null>(null);
  const lastCarSwitchMsRef = useRef<number>(0);
  const pendingSwipeTimerRef = useRef<number | null>(null);
  const [localNightMode, setLocalNightMode] = useState<boolean>(() =>
    Boolean(window.__theRaceEngine?.getGarageNightMode?.())
  );
  const isNightMode =
    controlledNightMode !== undefined ? controlledNightMode : localNightMode;
  const toastTimerRef = useRef<number | null>(null);
  const unlockPopupTimerRef = useRef<number | null>(null);
  const isFocusMode = isUnlocked && activeTab !== null;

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

  // Locked cars never enter UPGRADES or CUSTOMIZE focus mode
  useEffect(() => {
    if (!isUnlocked && activeTab !== null) {
      setActiveTab(null);
    }
  }, [isUnlocked, activeTab]);

  // Notify 3D camera engine whenever Focus Mode opens/closes
  useEffect(() => {
    window.__theRaceEngine?.setGarageDrawerOpen?.(isFocusMode);
    return () => {
      window.__theRaceEngine?.setGarageDrawerOpen?.(false);
    };
  }, [isFocusMode]);

  // Smart In-Room Camera Focus: keep Upgrades view completely steady (no post-upgrade wheel/exhaust zoom)
  useEffect(() => {
    const focusPart =
      isUnlocked && activeTab === 'upgrades'
        ? 'upgrades'
        : isUnlocked && activeTab === 'customize'
          ? customizeSubTab === 'spoiler'
            ? 'spoiler'
            : customizeSubTab === 'plate'
              ? 'plate'
              : customizeSubTab === 'nitro'
                ? 'nitro'
                : customizeSubTab === 'rims'
                  ? 'rims'
                  : customizeSubTab === 'livery'
                    ? 'livery'
                    : customizeSubTab === 'glass'
                      ? 'tint'
                      : 'paint'
          : 'default';
    if (focusPart !== 'nitro') {
      window.__theRaceEngine?.stopGarageNitroPreview?.();
    }
    window.__theRaceEngine?.setGarageFocusPart?.(focusPart);
    return () => {
      window.__theRaceEngine?.stopGarageNitroPreview?.();
      window.__theRaceEngine?.setGarageFocusPart?.('default');
    };
  }, [isUnlocked, activeTab, customizeSubTab]);

  const [carCaps, setCarCaps] = useState<CarPersonalizationCapabilities>({
    body: true,
    roof: false,
    hood: false,
    rim: true,
    caliper: false,
    glass: true,
    plate: true,
    drl: true,
  });

  // Sync saved personalization cleanly whenever active car changes
  useEffect(() => {
    const saved = buildPersCfg(carPersonalizationMap[activeKit.id], equippedPaintHex);
    setPreviewPers(saved);
    if (isUnlocked && carPersonalizationMap[activeKit.id]) {
      window.__theRaceEngine?.setCarPersonalization?.(saved, driverPlateText);
    } else {
      window.__theRaceEngine?.setCarPersonalization?.(null, driverPlateText);
    }
    const caps = window.__theRaceEngine?.getCarPersonalizationCapabilities?.();
    if (caps) setCarCaps(caps);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKit.id, isUnlocked, driverPlateText]);

  // Re-check capabilities only when car model changes or finishes loading (cached per root in engine)
  useEffect(() => {
    const caps = window.__theRaceEngine?.getCarPersonalizationCapabilities?.();
    if (caps) {
      setCarCaps((prev) =>
        prev.body === caps.body &&
        prev.roof === caps.roof &&
        prev.hood === caps.hood &&
        prev.rim === caps.rim &&
        prev.caliper === caps.caliper &&
        prev.glass === caps.glass &&
        prev.plate === caps.plate &&
        prev.drl === caps.drl
          ? prev
          : caps
      );
    }
  }, [activeKit.id, isCarModelLoading, previewRimId]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (unlockPopupTimerRef.current) window.clearTimeout(unlockPopupTimerRef.current);
      if (pendingSwipeTimerRef.current) window.clearTimeout(pendingSwipeTimerRef.current);
      window.__theRaceEngine?.stopCarRevPreview?.();
    };
  }, []);

  const dismissUnlockPopup = () => {
    if (unlockPopupTimerRef.current) {
      window.clearTimeout(unlockPopupTimerRef.current);
      unlockPopupTimerRef.current = null;
    }
    setUnlockPopup(null);
  };

  const showUnlockPopup = (
    payload: Omit<UnlockPopupState, 'id'>,
    chimeVariant: 'item' | 'upgrade' | 'car' = 'item'
  ) => {
    setToastMsg(null);
    window.__theRaceEngine?.playUnlockChime?.(chimeVariant);
    if (
      window.__theRaceHapticsEnabled !== false &&
      typeof navigator !== 'undefined' &&
      navigator.vibrate
    ) {
      navigator.vibrate(chimeVariant === 'car' ? [30, 35, 50] : 22);
    }
    setUnlockPopup({ ...payload, id: Date.now() });
    if (unlockPopupTimerRef.current) {
      window.clearTimeout(unlockPopupTimerRef.current);
      unlockPopupTimerRef.current = null;
    }
  };

  const activeUpgrades = carUpgradesMap[activeKit.id] || DEFAULT_CAR_UPGRADES;
  const perf = getEffectiveCarPerformance(activeKit, activeUpgrades);
  const unifiedPr = calculateCarPR(activeKit, activeUpgrades);

  const [displayedPr, setDisplayedPr] = useState<number>(unifiedPr);
  const [floatingPrGain, setFloatingPrGain] = useState<{
    delta: number;
    id: number;
  } | null>(null);
  const prevKitIdRef = useRef<BodyKitId>(activeKit.id);
  const prevPrRef = useRef<number>(unifiedPr);

  useEffect(() => {
    if (prevKitIdRef.current !== activeKit.id) {
      prevKitIdRef.current = activeKit.id;
      prevPrRef.current = unifiedPr;
      setDisplayedPr(unifiedPr);
      setFloatingPrGain(null);
      return;
    }

    const fromPr = prevPrRef.current;
    const toPr = unifiedPr;
    if (toPr === fromPr) {
      setDisplayedPr(toPr);
      return;
    }

    prevPrRef.current = toPr;
    const delta = toPr - fromPr;
    if (delta > 0) {
      setFloatingPrGain({ delta, id: Date.now() });
    }

    const durationMs = 460;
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
  }, [activeKit.id, unifiedPr]);

  // Keep PR immediately synchronized when switching between Garage & Upgrades header
  useEffect(() => {
    if (!floatingPrGain) {
      prevPrRef.current = unifiedPr;
      setDisplayedPr(unifiedPr);
    }
  }, [activeTab, unifiedPr, floatingPrGain]);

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
  const previewPr = calculateCarPR(activeKit, previewUpgrades);

  const currentIndex = BODY_KITS.findIndex((k) => k.id === activeKit.id);

  useEffect(() => {
    onPreviewKit(
      activeKit,
      previewRimId,
      previewSpoilerId,
      previewPaintHex,
      previewPaintId,
      { silent: true, playRev: false }
    );
  }, []);

  // Atomic commit helper: ties car header, index, stats, PR, and rev audio strictly to the loaded 3D mesh!
  const commitCarState = (entry: {
    kit: BodyKitSpec;
    rim: RimId;
    spoiler: SpoilerId;
    paintHex: string | null;
    paintId: string | null;
    unlocked: boolean;
  }) => {
    pendingTargetKitRef.current = null;
    setLoadingCarName(null);
    setSelectedKitId(entry.kit.id);
    setPreviewRimId(entry.rim);
    setPreviewSpoilerId(entry.spoiler);
    setPreviewPaintHex(entry.paintHex);
    setPreviewPaintId(entry.paintId);

    if (entry.unlocked) {
      onSelectKit(entry.kit, entry.rim, entry.spoiler, entry.paintHex, entry.paintId, {
        skipRev: true,
        skipClick: true,
      });
    } else {
      onPreviewKit(entry.kit, entry.rim, entry.spoiler, entry.paintHex, entry.paintId, {
        silent: true,
        playRev: false,
      });
    }
    // Wait until the car is actually loaded/attached before playing its rev sound
    window.__theRaceEngine?.playCarRevPreview?.(entry.kit.id);
  };

  // Subscribe to 3D car GLB load state so header/name/PR commit atomically when cold-loaded car attaches
  useEffect(() => {
    const unsub = window.__theRaceEngine?.onCarLoadStateChange?.((st) => {
      setIsCarModelLoading(Boolean(st?.loading));
      if (!st?.loading) {
        const pending = pendingTargetKitRef.current;
        if (pending && (!st?.carId || normalizeCarId(st.carId) === pending.kit.id)) {
          commitCarState(pending);
        } else {
          setLoadingCarName(null);
        }
      }
    });
    return () => {
      unsub?.();
    };
  }, [unlockedKits, equippedRimId, equippedSpoilerId, equippedPaintHex, equippedPaintId]);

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
    const nextCarId = orderedIds[1];
    const prevCarId = orderedIds[2];
    const nextTimer = nextCarId
      ? window.setTimeout(() => {
          window.__theRaceEngine?.prefetchCar?.(nextCarId);
        }, 280)
      : 0;
    const prevTimer =
      prevCarId && prevCarId !== nextCarId
        ? window.setTimeout(() => {
            window.__theRaceEngine?.prefetchCar?.(prevCarId);
          }, 720)
        : 0;
    return () => {
      if (nextTimer) window.clearTimeout(nextTimer);
      if (prevTimer) window.clearTimeout(prevTimer);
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

  // Strictly revert unowned preview paint/rim/spoiler back to true equipped state (or stock for locked cars)
  const getEquippedCustomizationForCar = (unlockedCar: boolean) => {
    if (!unlockedCar) {
      return {
        rim: 'rim0' as RimId,
        spoiler: 'spoiler0' as SpoilerId,
        paintHex: null as string | null,
        paintId: null as string | null,
      };
    }
    const safeRim: RimId = unlockedRims.includes(equippedRimId) ? equippedRimId : 'rim0';
    const safeSpoiler: SpoilerId = unlockedSpoilers.includes(equippedSpoilerId)
      ? equippedSpoilerId
      : 'spoiler0';
    const paintOwned = Boolean(equippedPaintId && unlockedPaints.includes(equippedPaintId));
    return {
      rim: safeRim,
      spoiler: safeSpoiler,
      paintHex: paintOwned ? equippedPaintHex : null,
      paintId: paintOwned ? equippedPaintId : null,
    };
  };

  const revertPreviewToEquipped = () => {
    const eq = getEquippedCustomizationForCar(isUnlocked);
    const savedPers = buildPersCfg(carPersonalizationMap[activeKit.id], eq.paintHex);
    setPreviewPers(savedPers);
    window.__theRaceEngine?.setCarPersonalization?.(
      isUnlocked && carPersonalizationMap[activeKit.id] ? savedPers : null,
      driverPlateText
    );
    const hasDiff =
      previewRimId !== eq.rim ||
      previewSpoilerId !== eq.spoiler ||
      previewPaintHex !== eq.paintHex ||
      previewPaintId !== eq.paintId;
    if (!hasDiff) return;
    setPreviewRimId(eq.rim);
    setPreviewSpoilerId(eq.spoiler);
    setPreviewPaintHex(eq.paintHex);
    setPreviewPaintId(eq.paintId);
    onPreviewKit(activeKit, eq.rim, eq.spoiler, eq.paintHex, eq.paintId, {
      silent: true,
      playRev: false,
    });
  };

  // Revert ONLY unowned preview items when switching Customize sub-tabs (keeps owned unsaved finish/livery edits intact)
  const revertUnownedPreviews = () => {
    const eq = getEquippedCustomizationForCar(isUnlocked);
    const hasUnownedPaint = previewPaintId !== null && !unlockedPaints.includes(previewPaintId);
    const hasUnownedRim = !unlockedRims.includes(previewRimId);
    const hasUnownedSpoiler = !unlockedSpoilers.includes(previewSpoilerId);
    if (!hasUnownedPaint && !hasUnownedRim && !hasUnownedSpoiler) return;

    const nextRim = hasUnownedRim ? eq.rim : previewRimId;
    const nextSpoiler = hasUnownedSpoiler ? eq.spoiler : previewSpoilerId;
    const nextPaintHex = hasUnownedPaint ? eq.paintHex : previewPaintHex;
    const nextPaintId = hasUnownedPaint ? eq.paintId : previewPaintId;

    if (hasUnownedRim) setPreviewRimId(nextRim);
    if (hasUnownedSpoiler) setPreviewSpoilerId(nextSpoiler);
    if (hasUnownedPaint) {
      setPreviewPaintHex(nextPaintHex);
      setPreviewPaintId(nextPaintId);
    }

    onPreviewKit(activeKit, nextRim, nextSpoiler, nextPaintHex, nextPaintId, {
      silent: true,
      playRev: false,
    });

    if (hasUnownedPaint) {
      const basePers = buildPersCfg(carPersonalizationMap[activeKit.id], eq.paintHex);
      const nextPers: CarPersonalizationConfig = {
        ...previewPers,
        finish: normalizePaintFinish(previewPers.finish),
        primaryHex: nextPaintHex || DEFAULT_PERSONALIZATION.primaryHex,
      };
      setPreviewPers(nextPers);
      window.__theRaceEngine?.setCarPersonalization?.(
        isUnlocked && (carPersonalizationMap[activeKit.id] || personalizationDiffers(nextPers, basePers))
          ? nextPers
          : null,
        driverPlateText
      );
    }
  };

  const patchPersonalizationPreview = (
    patch: Partial<CarPersonalizationConfig>,
    opts?: { triggerNitroPreview?: NitroFlameColor }
  ) => {
    window.__theRaceEngine?.playUiClick('click');
    const safeOwnedPaintHex =
      previewPaintId === null || unlockedPaints.includes(previewPaintId)
        ? previewPaintHex
        : equippedPaintHex;
    setPreviewPers((prev) => {
      const next: CarPersonalizationConfig = {
        ...prev,
        ...patch,
        finish: normalizePaintFinish(patch.finish ?? prev.finish),
        primaryHex: patch.primaryHex ?? safeOwnedPaintHex ?? prev.primaryHex,
      };
      window.__theRaceEngine?.setCarPersonalization?.(next, driverPlateText);
      return next;
    });
    if (opts?.triggerNitroPreview) {
      window.__theRaceEngine?.triggerGarageNitroBurst?.(opts.triggerNitroPreview, 1.0);
    }
  };

  const handleApplyPersonalization = () => {
    if (!isUnlocked) return;
    const hasUnownedPaint = previewPaintId !== null && !unlockedPaints.includes(previewPaintId);
    const hasUnownedRim = !unlockedRims.includes(previewRimId);
    const hasUnownedSpoiler = !unlockedSpoilers.includes(previewSpoilerId);
    if (hasUnownedPaint || hasUnownedRim || hasUnownedSpoiler) {
      showToast('Purchase this item first before applying.', 'error');
      return;
    }
    window.__theRaceEngine?.playUiClick('equip');
    const cleanPers: CarPersonalizationConfig = {
      ...previewPers,
      finish: normalizePaintFinish(previewPers.finish),
      primaryHex: previewPaintHex || equippedPaintHex || previewPers.primaryHex,
    };
    onSaveCarPersonalization?.(activeKit.id, cleanPers);
    window.__theRaceEngine?.setCarPersonalization?.(cleanPers, driverPlateText);
    showToast('Style saved!', 'success');
  };

  const handleExitFocusMode = () => {
    window.__theRaceEngine?.playUiClick('click');
    window.__theRaceEngine?.stopGarageNitroPreview?.();
    revertPreviewToEquipped();
    setActiveTab(null);
  };

  const executeCarSelect = (kit: BodyKitSpec) => {
    setToastMsg(null);
    window.__theRaceEngine?.stopGarageNitroPreview?.();
    // Cancel any previous engine rev immediately before switching cars
    window.__theRaceEngine?.stopCarRevPreview?.();
    window.__theRaceEngine?.playUiClick('click');

    const targetUnlocked = unlockedKits.includes(kit.id);
    // Locked cars ALWAYS preview strictly in their authentic factory stock color, stock rims & stock deck!
    const nextEq = getEquippedCustomizationForCar(targetUnlocked);
    const entry = {
      kit,
      rim: nextEq.rim,
      spoiler: nextEq.spoiler,
      paintHex: nextEq.paintHex,
      paintId: nextEq.paintId,
      unlocked: targetUnlocked,
    };

    const isCached = Boolean(window.__theRaceEngine?.isCarCached?.(kit.id));
    if (isCached || !window.__theRaceEngine?.isCarCached) {
      commitCarState(entry);
    } else {
      // Cold-load: keep committed car header/stats/PR synced to the visible 3D mesh until the new GLB attaches
      pendingTargetKitRef.current = entry;
      setLoadingCarName(kit.name);
      setIsCarModelLoading(true);
      onPreviewKit(kit, entry.rim, entry.spoiler, entry.paintHex, entry.paintId, {
        silent: true,
        playRev: false,
      });
    }
  };

  // Throttle/debounce rapid car swipes & arrow taps (~165 ms) to avoid main-thread stalls & ANR
  const handleCarSelect = (kit: BodyKitSpec) => {
    const now = performance.now();
    const elapsed = now - lastCarSwitchMsRef.current;
    if (pendingSwipeTimerRef.current) {
      window.clearTimeout(pendingSwipeTimerRef.current);
      pendingSwipeTimerRef.current = null;
    }
    if (elapsed >= 165) {
      lastCarSwitchMsRef.current = now;
      executeCarSelect(kit);
    } else {
      pendingSwipeTimerRef.current = window.setTimeout(() => {
        pendingSwipeTimerRef.current = null;
        lastCarSwitchMsRef.current = performance.now();
        executeCarSelect(kit);
      }, 165 - elapsed);
    }
  };

  const handlePrevCar = () => {
    const baseIdx = pendingTargetKitRef.current
      ? BODY_KITS.findIndex((k) => k.id === pendingTargetKitRef.current!.kit.id)
      : currentIndex;
    const prevIdx = (baseIdx - 1 + BODY_KITS.length) % BODY_KITS.length;
    handleCarSelect(BODY_KITS[prevIdx]);
  };

  const handleNextCar = () => {
    const baseIdx = pendingTargetKitRef.current
      ? BODY_KITS.findIndex((k) => k.id === pendingTargetKitRef.current!.kit.id)
      : currentIndex;
    const nextIdx = (baseIdx + 1) % BODY_KITS.length;
    handleCarSelect(BODY_KITS[nextIdx]);
  };

  const handleTabClick = (tabId: WorkshopTab) => {
    window.__theRaceEngine?.playUiClick('click');
    if (activeTab === 'customize' && tabId !== 'customize') {
      revertPreviewToEquipped();
    }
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
    const res = onSelectKit(activeKit, safeRim, safeSpoiler, safePaintHex, safePaintId, {
      skipRev: true,
      skipClick: true,
    });
    if (res && !res.ok) {
      showToast(
        res.error ||
          `Not enough coins! Need ${(activeKit.unlockCost - coins).toLocaleString()} more coins.`,
        'error'
      );
      return;
    }

    if (res && res.unlocked) {
      showUnlockPopup(
        {
          title: activeKit.name,
          subtitle: res.viaCareerLevel ? 'CAREER BONUS' : undefined,
          accentHex: '#fbbf24',
          icon: 'car',
          tier: activeKit.tier as 'D' | 'C' | 'B' | 'A' | 'S',
          pr: calculateCarPR(activeKit, carUpgradesMap[activeKit.id] || DEFAULT_CAR_UPGRADES),
        },
        'car'
      );
    }
  };

  // Instant live 3D paint switch — lightweight color update, ZERO shader rebuilds or slow reveals
  const handleSelectOrPreviewPaint = (paint: PaintSpec | null) => {
    const nextHex = paint ? paint.hex : null;
    const nextId = paint ? paint.id : null;
    const isOwned = !paint || unlockedPaints.includes(paint.id);

    setPreviewPaintHex(nextHex);
    setPreviewPaintId(nextId);

    if (isOwned && isUnlocked) {
      window.__theRaceEngine?.playUiClick('click');
      const safeRim = unlockedRims.includes(previewRimId) ? previewRimId : equippedRimId;
      const safeSpoiler = unlockedSpoilers.includes(previewSpoilerId)
        ? previewSpoilerId
        : equippedSpoilerId;
      onSelectKit(activeKit, safeRim, safeSpoiler, nextHex, nextId, {
        skipRev: true,
        skipClick: true,
      });
    } else {
      onPreviewKit(activeKit, previewRimId, previewSpoilerId, nextHex, nextId, {
        silent: true,
        playRev: false,
      });
      window.__theRaceEngine?.playUiClick('click');
    }

    // Keep personalization primaryHex strictly aligned to OWNED paints so unowned swatches never leak into APPLY.
    if (isOwned && isUnlocked) {
      if (carPersonalizationMap[activeKit.id] || previewPers.finish !== DEFAULT_PERSONALIZATION.finish) {
        const nextCfg: CarPersonalizationConfig = {
          ...previewPers,
          finish: normalizePaintFinish(previewPers.finish),
          primaryHex: nextHex || DEFAULT_PERSONALIZATION.primaryHex,
        };
        setPreviewPers(nextCfg);
        window.__theRaceEngine?.setCarPersonalization?.(nextCfg, driverPlateText);
      }
    } else if (carPersonalizationMap[activeKit.id] || previewPers.finish !== DEFAULT_PERSONALIZATION.finish) {
      // Live 3D preview only — never store unowned hex in previewPers state!
      window.__theRaceEngine?.setCarPersonalization?.(
        {
          ...previewPers,
          finish: normalizePaintFinish(previewPers.finish),
          primaryHex: nextHex || DEFAULT_PERSONALIZATION.primaryHex,
        },
        driverPlateText
      );
    }
  };

  const handleSelectOrPreviewRim = (rimId: RimId) => {
    const isOwned = unlockedRims.includes(rimId);
    setPreviewRimId(rimId);

    if (isOwned && isUnlocked) {
      window.__theRaceEngine?.playUiClick('click');
      const safeSpoiler = unlockedSpoilers.includes(previewSpoilerId)
        ? previewSpoilerId
        : equippedSpoilerId;
      const safePaintOwned = previewPaintId === null || unlockedPaints.includes(previewPaintId);
      onSelectKit(
        activeKit,
        rimId,
        safeSpoiler,
        safePaintOwned ? previewPaintHex : equippedPaintHex,
        safePaintOwned ? previewPaintId : equippedPaintId,
        { skipRev: true, skipClick: true }
      );
    } else {
      onPreviewKit(activeKit, rimId, previewSpoilerId, previewPaintHex, previewPaintId, {
        silent: true,
        playRev: false,
      });
      window.__theRaceEngine?.playUiClick('click');
    }
  };

  const handleSelectOrPreviewSpoiler = (spoilerId: SpoilerId) => {
    const isOwned = unlockedSpoilers.includes(spoilerId);
    setPreviewSpoilerId(spoilerId);
    window.__theRaceEngine?.setGarageFocusPart?.('spoiler');

    if (isOwned && isUnlocked) {
      window.__theRaceEngine?.playUiClick('click');
      const safeRim = unlockedRims.includes(previewRimId) ? previewRimId : equippedRimId;
      const safePaintOwned = previewPaintId === null || unlockedPaints.includes(previewPaintId);
      onSelectKit(
        activeKit,
        safeRim,
        spoilerId,
        safePaintOwned ? previewPaintHex : equippedPaintHex,
        safePaintOwned ? previewPaintId : equippedPaintId,
        { skipRev: true, skipClick: true }
      );
    } else {
      onPreviewKit(activeKit, previewRimId, spoilerId, previewPaintHex, previewPaintId, {
        silent: true,
        playRev: false,
      });
      window.__theRaceEngine?.playUiClick('click');
    }
  };

  const handleBuyActivePreviewItem = (
    category: 'paint' | 'rim' | 'spoiler',
    itemId: string,
    label: string
  ) => {
    // Locked cars are strictly Preview-Only: never allow purchasing parts for an unowned car!
    if (!isUnlocked) {
      showToast('Unlock this car first to purchase parts.', 'error');
      return;
    }
    const res = onBuyCustomItem(category, itemId);
    if (!res.ok) {
      showToast(res.error || 'Not enough coins!', 'error');
      return;
    }

    const nextRim =
      category === 'rim'
        ? (itemId as RimId)
        : unlockedRims.includes(previewRimId)
          ? previewRimId
          : equippedRimId;
    const nextSpoiler =
      category === 'spoiler'
        ? (itemId as SpoilerId)
        : unlockedSpoilers.includes(previewSpoilerId)
          ? previewSpoilerId
          : equippedSpoilerId;
    const paintObj = category === 'paint' ? PAINT_OPTIONS.find((p) => p.id === itemId) : null;
    const nextPaintHex =
      category === 'paint'
        ? (paintObj?.hex ?? null)
        : previewPaintId === null || unlockedPaints.includes(previewPaintId)
          ? previewPaintHex
          : equippedPaintHex;
    const nextPaintId =
      category === 'paint'
        ? itemId
        : previewPaintId === null || unlockedPaints.includes(previewPaintId)
          ? previewPaintId
          : equippedPaintId;

    // Apply purchased paint/part directly as equipped immediately — ZERO flash or reveal lag
    onSelectKit(activeKit, nextRim, nextSpoiler, nextPaintHex, nextPaintId, {
      skipRev: true,
      skipClick: true,
    });
    setPreviewRimId(nextRim);
    setPreviewSpoilerId(nextSpoiler);
    setPreviewPaintHex(nextPaintHex);
    setPreviewPaintId(nextPaintId);

    showUnlockPopup(
      {
        title: label,
        subtitle:
          category === 'paint' ? 'PAINT & FINISH' : category === 'rim' ? 'WHEELS' : 'REAR WING',
        accentHex: paintObj?.hex || '#38bdf8',
        swatchHex: paintObj?.hex,
        finishLabel: paintObj?.finish ? paintObj.finish.toUpperCase() : 'METALLIC COAT',
        icon: category === 'paint' ? 'paint' : category === 'rim' ? 'rim' : 'wing',
      },
      'item'
    );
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
    deltaPills: string[];
    accent: string;
  }[] = [
    {
      key: 'engine',
      label: 'Engine',
      deltaPills: ['+SPEED', '+ACCEL'],
      accent: '#ff6b2b',
    },
    {
      key: 'turbo',
      label: 'Turbo',
      deltaPills: ['+ACCEL'],
      accent: '#f59e0b',
    },
    {
      key: 'tires',
      label: 'Tyres',
      deltaPills: ['+GRIP', '+DRIFT'],
      accent: '#10b981',
    },
    {
      key: 'nitro',
      label: 'Nitro',
      deltaPills: ['+NITRO FUEL'],
      accent: '#38bdf8',
    },
  ];

  const statBarScaleMax = Math.max(
    110,
    previewPerf.stats.speed,
    previewPerf.stats.acceleration,
    previewPerf.stats.handling,
    previewPerf.stats.drift
  );

  // Single authoritative ownership check so preview transitions or fallbacks can NEVER treat an unowned item as owned
  const isOwnedItem = (category: 'paint' | 'rim' | 'spoiler', id: string | null): boolean => {
    if (id === null) return true;
    if (category === 'paint') return unlockedPaints.includes(id);
    if (category === 'rim') return unlockedRims.includes(id as RimId);
    return unlockedSpoilers.includes(id as SpoilerId);
  };

  // Detect if any currently previewed Customize item is unowned across ALL tabs so green APPLY can never leak
  const activePreviewPaintSpec = previewPaintId
    ? PAINT_OPTIONS.find((p) => p.id === previewPaintId) || null
    : null;
  const unownedPaintPreview =
    activePreviewPaintSpec && !isOwnedItem('paint', activePreviewPaintSpec.id)
      ? activePreviewPaintSpec
      : null;

  const activePreviewRimSpec = RIM_OPTIONS.find((r) => r.id === previewRimId) || null;
  const unownedRimPreview =
    activePreviewRimSpec && !isOwnedItem('rim', activePreviewRimSpec.id)
      ? activePreviewRimSpec
      : null;

  const activePreviewSpoilerSpec =
    SPOILER_OPTIONS.find((s) => s.id === previewSpoilerId) || null;
  const unownedSpoilerPreview =
    activePreviewSpoilerSpec && !isOwnedItem('spoiler', activePreviewSpoilerSpec.id)
      ? activePreviewSpoilerSpec
      : null;

  const hasAnyUnownedPreview = Boolean(
    unownedPaintPreview ||
      unownedRimPreview ||
      unownedSpoilerPreview ||
      !isOwnedItem('paint', previewPaintId) ||
      !isOwnedItem('rim', previewRimId) ||
      !isOwnedItem('spoiler', previewSpoilerId)
  );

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

  const savedPersForActive = buildPersCfg(carPersonalizationMap[activeKit.id], equippedPaintHex);
  const hasUnsavedPersonalization =
    activeTab === 'customize' &&
    isUnlocked &&
    !hasAnyUnownedPreview &&
    personalizationDiffers(previewPers, savedPersForActive);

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
            {loadingCarName ? `Loading ${loadingCarName}...` : 'Loading Vehicle...'}
          </span>
        </div>
      )}

      {/* Interactive 3D Holographic Pit-Pass Unlock / Upgrade Reward Card */}
      {unlockPopup && (
        <UnlockRewardCard
          key={unlockPopup.id}
          reward={unlockPopup}
          onDismiss={dismissUnlockPopup}
        />
      )}

      {/* 1. UNIFIED TOP BAR — switches cleanly between Main Garage and In-Room Focus Mode */}
      <header className="pointer-events-none flex items-center justify-between gap-2 w-full shrink-0 transition-opacity duration-200 opacity-100">
        {isFocusMode ? (
          <>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleExitFocusMode}
              style={{ touchAction: 'manipulation' }}
              className="pointer-events-auto h-8 px-3 rounded-full bg-black/60 border border-white/18 hover:border-white/55 text-[11px] font-semibold text-white/92 hover:text-white flex items-center gap-1 cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0"
            >
              <span aria-hidden="true">‹</span>
              <span>Back</span>
            </button>

            {activeTab === 'customize' ? (
              <nav
                aria-label="Customize Categories"
                className="pointer-events-auto flex items-center gap-0.5 p-1 rounded-full bg-zinc-950/72 border border-white/18 shadow-lg overflow-x-auto max-w-[64vw] sm:max-w-none"
                style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch' }}
              >
                {(
                  [
                    { id: 'paint', label: 'PAINT' },
                    { id: 'livery', label: 'LIVERY' },
                    { id: 'rims', label: 'RIMS' },
                    { id: 'glass', label: 'GLASS' },
                    { id: 'plate', label: 'PLATE' },
                    { id: 'spoiler', label: 'WING' },
                    { id: 'nitro', label: 'NITRO' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      window.__theRaceEngine?.playUiClick('click');
                      if (sub.id !== customizeSubTab) {
                        window.__theRaceEngine?.stopGarageNitroPreview?.();
                        revertUnownedPreviews();
                      }
                      setCustomizeSubTab(sub.id);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`h-6.5 sm:h-7 px-2.5 sm:px-3.5 rounded-full text-[9.5px] sm:text-[10.5px] font-['Orbitron'] font-bold tracking-[0.09em] uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      customizeSubTab === sub.id
                        ? 'bg-white text-black shadow-sm'
                        : 'bg-transparent text-white/70 hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </nav>
            ) : (
              <div
                className="pointer-events-none flex items-center gap-2 px-3.5 py-1 rounded-full bg-zinc-950/70 border border-white/18 shadow-lg"
                style={{ textShadow: '0 1px 6px rgba(0,0,0,0.85)' }}
              >
                <span className="font-['Orbitron'] font-bold text-[10.5px] sm:text-[11px] tracking-[0.12em] uppercase text-white">
                  Upgrades
                </span>
                <span className="text-white/35 text-[10px]">•</span>
                <span className="font-mono font-bold text-[10.5px] text-white/90 tabular-nums">
                  PR {displayedPr}
                </span>
                {canPreviewUpgrade && previewPr > unifiedPr && (
                  <span className="font-mono font-bold text-[10px] text-[#fb923c] tabular-nums">
                    →{previewPr}
                  </span>
                )}
              </div>
            )}

            <div
              className="pointer-events-auto h-8 px-2.5 sm:px-3 rounded-full flex items-center gap-1 border border-white/18 shrink-0 whitespace-nowrap bg-black/60"
              title="Coins Balance"
            >
              {renderCoinIcon()}
              <span className="text-[11px] sm:text-xs font-semibold text-white tracking-wide whitespace-nowrap">
                <strong className="font-['Orbitron'] font-bold text-white tabular-nums">
                  {coins.toLocaleString()}
                </strong>
              </span>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                window.__theRaceEngine?.playUiClick('click');
                onBackToMenu();
              }}
              style={{ touchAction: 'manipulation' }}
              className="pointer-events-auto h-8 px-3 rounded-full bg-black/55 border border-white/15 hover:border-white/55 text-[11px] font-medium text-white/90 hover:text-white flex items-center gap-1 cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0"
            >
              <span aria-hidden="true">←</span>
              <span>Lobby</span>
            </button>

            {/* Smoked-glass car title pill for crisp Day & Night readability */}
            <div
              className="pointer-events-none flex items-center justify-center gap-2 min-w-0 max-w-[56vw] sm:max-w-none px-3 py-1 rounded-full bg-zinc-950/60 border border-white/15 shadow-[0_4px_16px_rgba(0,0,0,0.42)]"
              style={{ textShadow: '0 1px 8px rgba(0,0,0,0.75)' }}
            >
              <span
                className={`w-[18px] h-[18px] rounded-[4px] font-['Orbitron'] italic font-black text-[9.5px] flex items-center justify-center shrink-0 ${classColorMap[perf.carClass]}`}
              >
                {perf.carClass}
              </span>
              <span className="font-['Orbitron'] italic font-black text-[12px] sm:text-sm text-white tracking-[0.06em] uppercase whitespace-nowrap truncate">
                {activeKit.name}
              </span>
              {!isUnlocked && (
                <span
                  className="text-white/75 inline-flex items-center shrink-0"
                  title="Locked Car"
                >
                  {renderLockIcon('w-3 h-3')}
                </span>
              )}
              <span className="text-[11px] font-mono text-white/50 shrink-0" aria-hidden="true">
                •
              </span>
              <span className="text-[10.5px] font-mono text-white/80 tabular-nums shrink-0">
                {currentIndex + 1}/{BODY_KITS.length}
              </span>
            </div>

            {/* Coins pill + merged Day/Night toggle icon */}
            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <div
                className="h-8 px-2.5 sm:px-3 rounded-full flex items-center gap-1 border border-white/15 shrink-0 whitespace-nowrap bg-black/55"
                title="Coins Balance"
              >
                {renderCoinIcon()}
                <span className="text-[11px] sm:text-xs font-semibold text-white tracking-wide whitespace-nowrap">
                  <strong className="font-['Orbitron'] font-bold text-white tabular-nums">
                    {coins.toLocaleString()}
                  </strong>
                </span>
              </div>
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
                className={`h-8 w-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-colors ${
                  isNightMode
                    ? 'bg-white text-black border-white hover:bg-zinc-200'
                    : 'bg-black/55 border-white/15 text-white/85 hover:border-white/55 hover:text-white'
                }`}
              >
                {isNightMode ? (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                ) : (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                )}
              </button>
            </div>
          </>
        )}
      </header>

      {/* 2. SPACIOUS HERO-FIRST 360° 3D CAR SHOWROOM STAGE */}
      <div
        className="flex-1 w-full pointer-events-auto relative flex items-center justify-between cursor-grab active:cursor-grabbing min-h-[100px]"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          dragXRef.current = e.clientX;
          dragStartXRef.current = e.clientX;
          dragStartYRef.current = e.clientY;
          dragAxisRef.current = 'none';
          swipeHandledRef.current = false;
          dragPointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic event capture failure
          }
          window.__theRaceEngine?.setShowroomDragging?.(true);
        }}
        onPointerMove={(e) => {
          if (dragStartXRef.current === null || dragStartYRef.current === null) return;
          if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
          const totalDx = e.clientX - dragStartXRef.current;
          const totalDy = e.clientY - dragStartYRef.current;

          if (dragAxisRef.current === 'none') {
            if (Math.hypot(totalDx, totalDy) < 8) return;
            dragAxisRef.current = Math.abs(totalDx) >= Math.abs(totalDy) ? 'x' : 'y';
            dragXRef.current = e.clientX;
          }

          if (dragAxisRef.current === 'x') {
            const dx = e.clientX - (dragXRef.current ?? e.clientX);
            dragXRef.current = e.clientX;
            if (dx !== 0) {
              window.__theRaceEngine?.rotateShowroom?.(dx * 0.012);
            }
          } else if (!isFocusMode && dragAxisRef.current === 'y' && !swipeHandledRef.current) {
            if (Math.abs(totalDy) >= 44) {
              swipeHandledRef.current = true;
              if (totalDy < 0) {
                handleNextCar();
              } else {
                handlePrevCar();
              }
            }
          }
        }}
        onPointerUp={(e) => {
          if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
          dragXRef.current = null;
          dragStartXRef.current = null;
          dragStartYRef.current = null;
          dragAxisRef.current = 'none';
          swipeHandledRef.current = false;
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
          dragStartXRef.current = null;
          dragStartYRef.current = null;
          dragAxisRef.current = 'none';
          swipeHandledRef.current = false;
          dragPointerIdRef.current = null;
          window.__theRaceEngine?.setShowroomDragging?.(false);
        }}
        onLostPointerCapture={() => {
          dragXRef.current = null;
          dragStartXRef.current = null;
          dragStartYRef.current = null;
          dragAxisRef.current = 'none';
          swipeHandledRef.current = false;
          dragPointerIdRef.current = null;
          window.__theRaceEngine?.setShowroomDragging?.(false);
        }}
      >
        {/* Frameless Transparent Bottom-Left Performance Specs (hidden in In-Room Focus Mode & during Reveal) */}
        <aside
          data-garage-stats-panel="true"
          aria-label="Vehicle Performance Stats"
          className={`pointer-events-none absolute left-3 sm:left-5 bottom-2 z-10 w-[124px] sm:w-[144px] flex flex-col gap-[3px] transition-opacity duration-200 ${
            isFocusMode ? 'opacity-0 invisible' : 'opacity-100 visible'
          }`}
          style={{
            textShadow: '0 1px 8px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)',
          }}
        >
          <div className="flex items-baseline justify-between gap-1.5 pb-[2px] border-b border-white/25">
            <span className="font-['Orbitron'] font-extrabold text-[10px] tracking-[0.12em] uppercase text-white tabular-nums">
              PR {displayedPr}
            </span>
            <div className="flex items-center gap-1">
              {perf.isMaxUpgraded && (
                <span className="px-1 py-px rounded-[2px] bg-[#f97316] text-[7px] font-['Orbitron'] font-black text-black uppercase leading-none shadow-sm">
                  MAX
                </span>
              )}
              {canPreviewUpgrade && previewPr > unifiedPr && (
                <span className="text-[8.5px] font-mono font-bold text-[#fb923c] tabular-nums">
                  →{previewPr}
                </span>
              )}
              {floatingPrGain && (
                <span
                  key={floatingPrGain.id}
                  className="text-[9px] font-mono font-black text-[#fb923c] tabular-nums animate-bounce"
                >
                  +{floatingPrGain.delta}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-[3px]">
            {[
              {
                label: 'SPD',
                val: perf.stats.speed,
                nextVal: previewPerf.stats.speed,
                delta: UPGRADE_STAT_DELTAS[selectedUpgradePart].speed,
                color: 'bg-white',
              },
              {
                label: 'ACC',
                val: perf.stats.acceleration,
                nextVal: previewPerf.stats.acceleration,
                delta: UPGRADE_STAT_DELTAS[selectedUpgradePart].acceleration,
                color: 'bg-white',
              },
              {
                label: 'GRP',
                val: perf.stats.handling,
                nextVal: previewPerf.stats.handling,
                delta: UPGRADE_STAT_DELTAS[selectedUpgradePart].handling,
                color: 'bg-white',
              },
              {
                label: 'DRF',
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
                <div key={stat.label} className="flex items-center gap-1.5 leading-none">
                  <span className="text-[8.5px] font-bold uppercase tracking-[0.10em] text-white/80 w-7 shrink-0">
                    {stat.label}
                  </span>
                  <div className="flex-1 h-[2px] bg-black/45 shadow-[0_1px_2px_rgba(0,0,0,0.65)] overflow-hidden flex items-center">
                    <div
                      className={`h-full ${stat.color} transition-all duration-200`}
                      style={{ width: `${basePct}%` }}
                    />
                    {showPlus && (
                      <div
                        className="h-full bg-[#fb923c] transition-all duration-200"
                        style={{ width: `${plusPct}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[9px] font-mono font-bold tabular-nums text-white min-w-[22px] text-right">
                    {stat.val}
                    {showPlus && (
                      <span className="text-[#fb923c] ml-0.5">+{stat.delta}</span>
                    )}
                  </span>
                </div>
              );
            })}
            {/* Highway Rush Fuel-Oxygen Hairline Stat */}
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
                <div className="flex items-center gap-1.5 pt-[3px] border-t border-white/18 mt-[1px] leading-none">
                  <span className="text-[8.5px] font-bold uppercase tracking-[0.10em] text-white/80 w-7 shrink-0">
                    FUEL
                  </span>
                  <div className="flex-1 h-[2px] bg-black/45 shadow-[0_1px_2px_rgba(0,0,0,0.65)] overflow-hidden flex items-center">
                    <div
                      className="h-full bg-white/90 transition-all duration-200"
                      style={{ width: `${fuelBasePct}%` }}
                    />
                    {showFuelPlus && (
                      <div
                        className="h-full bg-[#fb923c] transition-all duration-200"
                        style={{ width: `${fuelPlusPct}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[9px] font-mono font-bold tabular-nums text-white/95 min-w-[22px] text-right whitespace-nowrap">
                    {curFuelSec.toFixed(1)}s
                    {showFuelPlus && (
                      <span className="text-[#fb923c] ml-0.5">+{fuelDelta.toFixed(1)}s</span>
                    )}
                  </span>
                </div>
              );
            })()}
          </div>
        </aside>

        {/* Single Slim Right-Edge Vertical Swipe / Click Car Switch Pill (hidden in Focus Mode) */}
        {!isFocusMode && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute right-2.5 sm:right-4 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1.5 py-2 px-1.5 rounded-full bg-black/35 border border-white/15 shadow-[0_4px_16px_rgba(0,0,0,0.4)] select-none transition-opacity duration-200"
            aria-label="Vehicle switcher"
          >
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handlePrevCar();
              }}
              aria-label="Previous Car"
              style={{ touchAction: 'manipulation' }}
              className="w-6 h-5 flex items-center justify-center text-[10px] leading-none text-white/80 hover:text-white active:scale-90 transition cursor-pointer"
            >
              ▲
            </button>
            <div className="flex flex-col items-center leading-tight font-mono tabular-nums text-white/90">
              <span className="text-[10px] font-bold">{Math.max(0, currentIndex) + 1}</span>
              <span className="w-3 h-px bg-white/25 my-0.5" />
              <span className="text-[9px] text-white/60">{BODY_KITS.length}</span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleNextCar();
              }}
              aria-label="Next Car"
              style={{ touchAction: 'manipulation' }}
              className="w-6 h-5 flex items-center justify-center text-[10px] leading-none text-white/80 hover:text-white active:scale-90 transition cursor-pointer"
            >
              ▼
            </button>
          </div>
        )}



        {/* TOAST FEEDBACK — pinned neatly under header (never over center of the car!) */}
        {toastMsg && (
          <div
            role="alert"
            className="pointer-events-none fixed inset-x-0 z-40 flex items-center justify-center px-4"
            style={{ top: 'max(48px, calc(env(safe-area-inset-top) + 42px))' }}
          >
            <div
              className={`px-3.5 py-1 rounded-full text-[11px] font-semibold shadow-xl flex items-center gap-1.5 border ${
                toastMsg.tone === 'success'
                  ? 'bg-[#09090b]/82 border-emerald-400/75 text-emerald-200'
                  : 'bg-[#09090b]/82 border-rose-400/75 text-rose-200'
              }`}
            >
              {toastMsg.tone === 'error' &&
                renderLockIcon('w-3 h-3 text-rose-300 shrink-0')}
              <span>{toastMsg.text}</span>
            </div>
          </div>
        )}
      </div>

      {/* 3. SINGLE SLIM BOTTOM STRIP (~58px tall) — Zero Stacked Bars, ~85% Viewport Open! */}
      <div className="pointer-events-none w-full max-w-4xl mx-auto flex flex-col shrink-0 transition-opacity duration-200 opacity-100">
        {isUnlocked && activeTab === 'upgrades' && (
          <section
            aria-label="Performance Upgrades"
            className="pointer-events-auto w-full h-[58px] sm:h-[62px] rounded-2xl bg-[#09090b]/72 border border-white/15 pl-2 pr-1.5 shadow-2xl flex items-center gap-2"
          >
            <div
              className="flex-1 min-w-0 overflow-x-auto h-full flex items-center"
              style={{
                touchAction: 'pan-x',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              <div
                className="flex items-center gap-2 w-max mx-auto"
                style={{
                  paddingRight: 'max(20px, env(safe-area-inset-right))',
                }}
              >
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
                      className={`h-11 ${isUnlocked ? 'pl-3 pr-1.5' : 'px-3'} rounded-xl border flex items-center gap-2.5 cursor-pointer transition-colors shrink-0 ${
                        isSelectedCard
                          ? 'bg-white/[0.12] border-[#f97316]/85'
                          : 'bg-white/[0.04] border-white/12 hover:border-white/28'
                      }`}
                    >
                      <div className="flex flex-col leading-none gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10.5px] font-bold text-white whitespace-nowrap uppercase tracking-wide">
                            {row.label}
                          </span>
                          <span className="font-mono text-[9px] text-white/65 tabular-nums">
                            {lvl}/5
                          </span>
                        </div>
                        <div className="flex items-center gap-[2.5px]">
                          {[1, 2, 3, 4, 5].map((pip) => (
                            <span
                              key={pip}
                              className="w-3.5 h-[3px] rounded-full"
                              style={{
                                backgroundColor:
                                  pip <= lvl
                                    ? row.accent
                                    : isSelectedCard && isUnlocked && !isMax && pip === lvl + 1
                                      ? '#fb923c'
                                      : 'rgba(255,255,255,0.16)',
                              }}
                            />
                          ))}
                        </div>
                      </div>

                      {isUnlocked && (
                        <button
                          type="button"
                          disabled={!canUpgrade}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedUpgradePart(row.key);
                            const nextLvl = Math.min(5, lvl + 1);
                            const beforePerf = getEffectiveCarPerformance(activeKit, activeUpgrades);
                            const afterPerf = getEffectiveCarPerformance(activeKit, {
                              ...activeUpgrades,
                              [row.key]: nextLvl,
                            });
                            const fmtDeltaInt = (a: number, b: number) =>
                              `${Math.round(a)} → ${Math.round(b)} (${b >= a ? '+' : ''}${Math.round(b - a)})`;
                            const fmtDeltaSec = (a: number, b: number, digits = 1) =>
                              `${a.toFixed(digits)}s → ${b.toFixed(digits)}s (${b >= a ? '+' : ''}${(b - a).toFixed(digits)}s)`;
                            const numericDeltas: string[] =
                              row.key === 'nitro'
                                ? [
                                    `NITRO TANK|${fmtDeltaSec(beforePerf.fuel.maxFuelSeconds, afterPerf.fuel.maxFuelSeconds, 1)}`,
                                    `BOOST TIME|${fmtDeltaSec(beforePerf.realPhysics.nitroDurationSec, afterPerf.realPhysics.nitroDurationSec, 2)}`,
                                  ]
                                : row.key === 'engine'
                                  ? [
                                      `SPEED|${fmtDeltaInt(beforePerf.stats.speed, afterPerf.stats.speed)}`,
                                      `ACCEL|${fmtDeltaInt(beforePerf.stats.acceleration, afterPerf.stats.acceleration)}`,
                                    ]
                                  : row.key === 'turbo'
                                    ? [
                                        `ACCEL|${fmtDeltaInt(beforePerf.stats.acceleration, afterPerf.stats.acceleration)}`,
                                        `TOP SPD|${beforePerf.realPhysics.topSpeedKmh.toFixed(0)} → ${afterPerf.realPhysics.topSpeedKmh.toFixed(0)} km/h`,
                                      ]
                                    : [
                                        `GRIP|${fmtDeltaInt(beforePerf.stats.handling, afterPerf.stats.handling)}`,
                                        `DRIFT|${fmtDeltaInt(beforePerf.stats.drift, afterPerf.stats.drift)}`,
                                      ];
                            onUpgradePart(activeKit, row.key, true);
                            showUnlockPopup(
                              {
                                title: `${row.label} LV.${nextLvl}`,
                                subtitle: activeKit.name,
                                accentHex: row.accent,
                                icon: 'upgrade',
                                level: nextLvl,
                                deltas: numericDeltas,
                              },
                              'upgrade'
                            );
                          }}
                          style={{ touchAction: 'manipulation' }}
                          className={`h-8 px-2.5 rounded-lg text-[9.5px] font-bold transition-colors whitespace-nowrap flex items-center gap-1 shrink-0 ${
                            isMax
                              ? 'bg-[#f97316]/20 text-[#fb923c] border border-[#f97316]/40 cursor-default'
                              : canUpgrade
                                ? 'bg-[#fb781e] hover:bg-[#ff8d3b] text-[#100f0e] cursor-pointer active:scale-95'
                                : 'bg-white/8 text-white/45 cursor-not-allowed'
                          }`}
                        >
                          {isMax ? (
                            <span>MAX</span>
                          ) : (
                            <>
                              {renderCoinIcon('w-2.5 h-2.5')}
                              <span className="tabular-nums">{cost.toLocaleString()}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
                <div className="shrink-0 w-3" aria-hidden="true" />
              </div>
            </div>

            {!isUnlocked && (
              <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                <div className="h-9 px-3 rounded-xl bg-white/8 border border-white/18 text-[9.5px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase text-white/75 whitespace-nowrap flex items-center gap-1.5">
                  {renderLockIcon('w-3 h-3 shrink-0 text-amber-300')}
                  <span>Locked • Unlock Car First</span>
                </div>
              </div>
            )}
          </section>
        )}

        {isUnlocked && activeTab === 'customize' && (
          <section
            aria-label="Visual Customization"
            className="pointer-events-auto w-full h-[58px] sm:h-[62px] rounded-2xl bg-[#09090b]/80 border border-white/15 pl-2.5 pr-2 shadow-2xl flex items-center gap-2"
          >
            {/* Single-Row Scrollable Swatches / Rims / Spoilers with owned checkmarks & inner trailing clearance so BUY pill never clips swatches */}
            <div
              className="flex-1 min-w-0 overflow-x-auto h-full flex items-center"
              style={{
                touchAction: 'pan-x',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {customizeSubTab === 'paint' && (
                <div
                  className="flex items-center gap-2 w-max mx-auto"
                  style={{
                    paddingRight:
                      pendingBuyItem || hasUnsavedPersonalization
                        ? '16px'
                        : 'max(20px, env(safe-area-inset-right))',
                  }}
                >
                  {/* Clean single-row solid/metallic Paint Swatches */}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => handleSelectOrPreviewPaint(null)}
                    style={{ touchAction: 'manipulation' }}
                    title="Factory Stock"
                    className={`h-10 px-2.5 rounded-full border flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                      previewPaintId === null
                        ? 'bg-white/18 border-white'
                        : 'bg-white/[0.05] border-white/15 hover:border-white/35'
                    }`}
                  >
                    <span className="relative w-6 h-6 rounded-full border border-white/60 bg-gradient-to-br from-slate-200 via-slate-400 to-slate-800 shrink-0 flex items-center justify-center">
                      <span className="text-[10px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] leading-none">
                        ✓
                      </span>
                    </span>
                    <span className="text-[9.5px] font-bold text-white uppercase tracking-wide pr-0.5">
                      Stock
                    </span>
                  </button>

                  {PAINT_OPTIONS.map((p) => {
                    const isSelected = previewPaintId === p.id;
                    const isOwned = unlockedPaints.includes(p.id);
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
                        title={`${p.name}${isOwned ? ' · Owned' : ` · ${p.cost.toLocaleString()} coins`}`}
                        className={`h-10 ${isOwned && !isSelected ? 'px-1.5' : 'pl-1.5 pr-2.5'} rounded-full border flex items-center gap-1.5 cursor-pointer transition-all shrink-0 active:scale-95 ${
                          isSelected
                            ? isOwned
                              ? 'bg-white/20 border-white ring-1 ring-white/40'
                              : 'bg-[#f97316]/25 border-[#fb923c]'
                            : 'bg-white/[0.04] border-white/15 hover:border-white/35'
                        }`}
                      >
                        <span
                          className={`relative w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                            p.id === 'paint_champ_white' ? 'border-white/95' : 'border-white/45'
                          }`}
                          style={getPaintSwatchStyle(p)}
                        >
                          {isOwned && (
                            <span
                              className={`text-[10px] font-black leading-none ${
                                p.id === 'paint_champ_white'
                                  ? 'text-slate-900'
                                  : 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
                              }`}
                            >
                              ✓
                            </span>
                          )}
                        </span>
                        {isOwned ? (
                          isSelected && (
                            <span className="text-[8px] font-bold tracking-[0.06em] text-emerald-300 uppercase whitespace-nowrap">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[9.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {p.cost.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-2" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'livery' && (
                <div
                  className="flex items-center gap-1.5 w-max"
                  style={{
                    paddingRight:
                      hasUnsavedPersonalization
                        ? '24px'
                        : 'max(28px, calc(env(safe-area-inset-right) + 18px))',
                  }}
                >
                  <div className="flex items-center gap-1 pr-2 border-r border-white/15 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider pr-0.5">
                      Finish
                    </span>
                    {FINISH_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ finish: f.id })}
                        style={{ touchAction: 'manipulation' }}
                        className={`h-8 px-2 rounded-lg text-[8.5px] font-bold uppercase tracking-wide border whitespace-nowrap cursor-pointer transition-colors ${
                          previewPers.finish === f.id
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.05] text-white/75 border-white/12 hover:border-white/30'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[8.5px] font-bold uppercase text-white/55 tracking-wider pl-1">
                    Stripes
                  </span>
                  {STRIPE_OPTIONS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => patchPersonalizationPreview({ stripe: st.id })}
                      style={{ touchAction: 'manipulation' }}
                      className={`h-8 px-2.5 rounded-lg border text-[9px] font-bold uppercase cursor-pointer whitespace-nowrap ${
                        previewPers.stripe === st.id
                          ? 'bg-white text-black border-white'
                          : 'bg-white/[0.05] text-white/80 border-white/12 hover:border-white/30'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5 pl-2 border-l border-white/15 shrink-0">
                    <span className="text-[8.5px] font-bold uppercase text-white/55 tracking-wider">
                      Accent
                    </span>
                    {STRIPE_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ stripeColor: hex })}
                        aria-label={`Stripe color ${hex}`}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform active:scale-90 ${
                          String(previewPers.stripeColor).toLowerCase() === hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-white/35'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1 pl-2 border-l border-white/15 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider pr-0.5">
                      Roof
                    </span>
                    {carCaps.roof ? (
                      ZONE_OPTIONS.map((z) => (
                        <button
                          key={`roof-${z.id}`}
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => patchPersonalizationPreview({ roofZone: z.id })}
                          className={`h-7 px-2 rounded-lg text-[8.5px] font-bold uppercase border whitespace-nowrap cursor-pointer ${
                            previewPers.roofZone === z.id
                              ? 'bg-amber-400 text-black border-amber-200'
                              : 'bg-white/[0.05] text-white/75 border-white/12'
                          }`}
                        >
                          {z.label}
                        </button>
                      ))
                    ) : (
                      <span
                        title="This car GLB merges roof into the main body mesh"
                        className="h-7 px-2 rounded-lg text-[8px] font-bold uppercase border border-white/10 bg-white/[0.03] text-white/35 flex items-center whitespace-nowrap cursor-not-allowed"
                      >
                        Merged
                      </span>
                    )}
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider pl-1 pr-0.5">
                      Hood
                    </span>
                    {carCaps.hood ? (
                      ZONE_OPTIONS.map((z) => (
                        <button
                          key={`hood-${z.id}`}
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => patchPersonalizationPreview({ hoodZone: z.id })}
                          className={`h-7 px-2 rounded-lg text-[8.5px] font-bold uppercase border whitespace-nowrap cursor-pointer ${
                            previewPers.hoodZone === z.id
                              ? 'bg-amber-400 text-black border-amber-200'
                              : 'bg-white/[0.05] text-white/75 border-white/12'
                          }`}
                        >
                          {z.label}
                        </button>
                      ))
                    ) : (
                      <span
                        title="This car GLB merges hood into the main body mesh"
                        className="h-7 px-2 rounded-lg text-[8px] font-bold uppercase border border-white/10 bg-white/[0.03] text-white/35 flex items-center whitespace-nowrap cursor-not-allowed"
                      >
                        Merged
                      </span>
                    )}
                  </div>
                  <div className="shrink-0 w-4" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'rims' && (
                <div
                  className="flex items-center gap-2 w-max"
                  style={{
                    paddingRight:
                      pendingBuyItem || hasUnsavedPersonalization || !isUnlocked
                        ? '28px'
                        : 'max(32px, calc(env(safe-area-inset-right) + 22px))',
                  }}
                >
                  {RIM_OPTIONS.map((rim) => {
                    const isSelected = previewRimId === rim.id;
                    const isOwned = unlockedRims.includes(rim.id);
                    return (
                      <button
                        key={rim.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          if (isUnlocked && !isOwned && isSelected) {
                            handleBuyActivePreviewItem('rim', rim.id, rim.name);
                          } else {
                            handleSelectOrPreviewRim(rim.id);
                          }
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`h-10 px-3 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                          isSelected
                            ? isOwned
                              ? 'bg-white/18 border-white'
                              : 'bg-[#f97316]/25 border-[#fb923c]'
                            : 'bg-white/[0.04] border-white/12 hover:border-white/30'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border-2 shrink-0 bg-black flex items-center justify-center"
                          style={{ borderColor: rim.accentHex }}
                        >
                          {isOwned && (
                            <span className="text-[8px] font-black text-emerald-300 leading-none">
                              ✓
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] font-bold text-white whitespace-nowrap">
                          {rim.name}
                        </span>
                        {isOwned ? (
                          isSelected && (
                            <span className="text-[7px] font-bold tracking-[0.08em] text-emerald-300 uppercase">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[9px] font-mono font-bold text-amber-300 tabular-nums">
                            {rim.cost.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <div className="flex items-center gap-1 pl-2 border-l border-white/15 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider pr-0.5">
                      Finish
                    </span>
                    {RIM_FINISH_OPTIONS.map((rf) => (
                      <button
                        key={rf.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ rimFinish: rf.id })}
                        className={`h-8 px-2 rounded-lg text-[8.5px] font-bold uppercase border whitespace-nowrap cursor-pointer ${
                          previewPers.rimFinish === rf.id
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.05] text-white/75 border-white/12'
                        }`}
                      >
                        {rf.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 pl-2 border-l border-white/15 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider">
                      Caliper
                    </span>
                    {carCaps.caliper ? (
                      CALIPER_OPTIONS.map((cal) => (
                        <button
                          key={cal.id}
                          type="button"
                          title={`Caliper: ${cal.label}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => patchPersonalizationPreview({ caliperColor: cal.id })}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform active:scale-90 ${
                            previewPers.caliperColor === cal.id
                              ? 'border-white scale-110'
                              : 'border-white/35'
                          }`}
                          style={{ backgroundColor: CALIPER_COLORS[cal.id] }}
                        />
                      ))
                    ) : (
                      <span
                        title="No separate stock caliper mesh — equip custom rims or Tires Lv.2+ to paint calipers"
                        className="h-7 px-2 rounded-lg text-[8px] font-bold uppercase border border-white/10 bg-white/[0.03] text-white/35 flex items-center whitespace-nowrap cursor-not-allowed"
                      >
                        N/A (Stock)
                      </span>
                    )}
                  </div>
                  <div className="shrink-0 w-4" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'glass' && (
                <div
                  className="flex items-center gap-2 w-max"
                  style={{
                    paddingRight:
                      hasUnsavedPersonalization || !isUnlocked
                        ? '28px'
                        : 'max(32px, calc(env(safe-area-inset-right) + 22px))',
                  }}
                >
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider pl-1 pr-0.5">
                      Tint
                    </span>
                    {WINDOW_TINT_OPTIONS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ windowTint: t.id })}
                        className={`h-8 px-2.5 rounded-lg text-[9px] font-bold uppercase border whitespace-nowrap cursor-pointer ${
                          previewPers.windowTint === t.id
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.05] text-white/75 border-white/12 hover:border-white/30'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 pl-2 border-l border-white/15 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider pr-0.5">
                      DRL
                    </span>
                    {DRL_OPTIONS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ drlTint: d.id })}
                        className={`h-8 px-2.5 rounded-lg text-[9px] font-bold uppercase border whitespace-nowrap cursor-pointer ${
                          previewPers.drlTint === d.id
                            ? 'bg-sky-300 text-slate-950 border-white'
                            : 'bg-white/[0.05] text-white/75 border-white/12 hover:border-white/30'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                  <div className="shrink-0 w-4" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'plate' && (
                <div
                  className="flex items-center gap-2 w-max"
                  style={{
                    paddingRight:
                      hasUnsavedPersonalization || !isUnlocked
                        ? '28px'
                        : 'max(32px, calc(env(safe-area-inset-right) + 22px))',
                  }}
                >
                  <div className="flex items-center gap-1.5 pl-1 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider">
                      Profile Plate
                    </span>
                    <span
                      className="px-2 py-1 rounded-md bg-white/12 border border-white/25 font-mono font-black text-[10px] tracking-[0.16em] text-white uppercase"
                      title="Synced from Driver Profile"
                    >
                      {driverPlateText}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 pl-2 border-l border-white/15 shrink-0">
                    <span className="text-[8px] font-bold uppercase text-white/55 tracking-wider pr-0.5">
                      Style
                    </span>
                    {PLATE_STYLE_OPTIONS.map((ps) => (
                      <button
                        key={ps.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ plateStyle: ps.id })}
                        className={`h-8 px-3 rounded-lg text-[9px] font-bold uppercase border whitespace-nowrap cursor-pointer ${
                          previewPers.plateStyle === ps.id
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.05] text-white/75 border-white/12 hover:border-white/30'
                        }`}
                      >
                        {ps.label}
                      </button>
                    ))}
                  </div>
                  <div className="shrink-0 w-4" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'spoiler' && (
                <div
                  className="flex items-center gap-2 w-max"
                  style={{
                    paddingRight:
                      pendingBuyItem || hasUnsavedPersonalization || !isUnlocked
                        ? '28px'
                        : 'max(32px, calc(env(safe-area-inset-right) + 22px))',
                  }}
                >
                  {SPOILER_OPTIONS.map((sp) => {
                    const isSelected = previewSpoilerId === sp.id;
                    const isOwned = unlockedSpoilers.includes(sp.id);
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          if (isUnlocked && !isOwned && isSelected) {
                            handleBuyActivePreviewItem('spoiler', sp.id, sp.name);
                          } else {
                            handleSelectOrPreviewSpoiler(sp.id);
                          }
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`h-10 px-3 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                          isSelected
                            ? isOwned
                              ? 'bg-white/18 border-white'
                              : 'bg-[#f97316]/25 border-[#fb923c]'
                            : 'bg-white/[0.04] border-white/12 hover:border-white/30'
                        }`}
                      >
                        {isOwned && (
                          <span className="text-[10px] font-black text-emerald-300 leading-none">
                            ✓
                          </span>
                        )}
                        <span className="text-[10px] font-bold text-white whitespace-nowrap">
                          {sp.name}
                        </span>
                        {isOwned ? (
                          isSelected && (
                            <span className="text-[7px] font-bold tracking-[0.08em] text-emerald-300 uppercase">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[9px] font-mono font-bold text-amber-300 tabular-nums">
                            {sp.cost.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-4" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'nitro' && (
                <div
                  className="flex items-center gap-2 w-max"
                  style={{
                    paddingRight:
                      hasUnsavedPersonalization || !isUnlocked
                        ? '28px'
                        : 'max(32px, calc(env(safe-area-inset-right) + 22px))',
                  }}
                >
                  <span className="text-[8.5px] font-bold uppercase text-white/55 tracking-wider pl-1">
                    Exhaust Flame
                  </span>
                  {NITRO_FLAME_OPTIONS.map((nf) => (
                    <button
                      key={nf.id}
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() =>
                        patchPersonalizationPreview(
                          { nitroFlameColor: nf.id },
                          { triggerNitroPreview: nf.id }
                        )
                      }
                      className={`h-9 px-3 rounded-xl border flex items-center gap-2 text-[9.5px] font-bold uppercase cursor-pointer whitespace-nowrap transition-colors ${
                        previewPers.nitroFlameColor === nf.id
                          ? 'bg-white/18 border-white text-white'
                          : 'bg-white/[0.05] border-white/12 text-white/75 hover:border-white/30'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/60 shrink-0"
                        style={{ backgroundColor: NITRO_FLAME_PRESETS[nf.id].swatch }}
                      />
                      {nf.label}
                    </button>
                  ))}
                  <div className="shrink-0 w-4" aria-hidden="true" />
                </div>
              )}
            </div>

            {/* Pinned right action area: Preview-Only lock indicator, BUY pill for unowned parts, or APPLY for saved personalization */}
            {!isUnlocked ? (
              <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                <div className="h-9 px-3 rounded-xl bg-white/8 border border-white/18 text-[9.5px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase text-white/75 whitespace-nowrap flex items-center gap-1.5">
                  {renderLockIcon('w-3 h-3 shrink-0 text-amber-300')}
                  <span>Locked • Unlock Car First</span>
                </div>
              </div>
            ) : pendingBuyItem ? (
              <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                <button
                  type="button"
                  aria-disabled={coins < pendingBuyItem.cost}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() =>
                    handleBuyActivePreviewItem(
                      pendingBuyItem.category,
                      pendingBuyItem.id,
                      pendingBuyItem.name
                    )
                  }
                  style={{ touchAction: 'manipulation' }}
                  className={`h-9 px-3 rounded-xl text-[10px] font-bold border transition-colors whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                    coins >= pendingBuyItem.cost
                      ? 'bg-[#fb781e] border-[#ffbe8c] text-[#100f0e] cursor-pointer active:scale-95'
                      : 'bg-zinc-900/90 border-rose-400/55 text-rose-200 cursor-not-allowed opacity-90'
                  }`}
                >
                  {coins < pendingBuyItem.cost && renderLockIcon('w-3 h-3 shrink-0 text-rose-300')}
                  <span>BUY</span>
                  {renderCoinIcon('w-2.5 h-2.5')}
                  <span className="font-mono tabular-nums">
                    {pendingBuyItem.cost.toLocaleString()}
                  </span>
                </button>
              </div>
            ) : (
              hasUnsavedPersonalization &&
              !hasAnyUnownedPreview && (
                <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={handleApplyPersonalization}
                    style={{ touchAction: 'manipulation' }}
                    className="h-9 px-3 rounded-xl text-[10px] font-['Orbitron'] font-bold tracking-[0.08em] uppercase bg-emerald-400 hover:bg-emerald-300 border border-emerald-200 text-slate-950 transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                  >
                    APPLY
                  </button>
                </div>
              )
            )}
          </section>
        )}

        {/* LOW-PROFILE MAIN GARAGE DOCK — locked cars show ONLY the clean UNLOCK button (zero clutter!) */}
        {!isFocusMode && (
          <footer className="pointer-events-auto mx-auto flex items-center justify-center gap-1.5 sm:gap-2 p-1 rounded-full bg-[#09090b]/78 border border-white/15 shadow-2xl w-fit max-w-full">
            {isUnlocked && (
              <>
                <nav
                  aria-label="Workshop Sections"
                  className="flex items-center gap-1 sm:gap-1.5 shrink-0"
                >
                  {(
                    [
                      { id: 'upgrades', label: 'UPGRADES' },
                      { id: 'customize', label: 'CUSTOMIZE' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => handleTabClick(tab.id)}
                      aria-expanded={false}
                      style={{ touchAction: 'manipulation' }}
                      className="h-8 sm:h-9 px-3 sm:px-5 rounded-full text-[10.5px] sm:text-xs font-bold tracking-[0.08em] border border-transparent text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                    >
                      {tab.label}
                    </button>
                  ))}
                </nav>

                <span className="h-4 w-px bg-white/16 shrink-0" aria-hidden="true" />
              </>
            )}

            {/* Primary Action Button: RACE -> (owned) or clean UNLOCK (locked) */}
            {!isUnlocked ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleUnlockOrEquip}
                style={{ touchAction: 'manipulation' }}
                className={`h-9 sm:h-10 px-5 sm:px-7 rounded-full font-['Orbitron'] italic font-black text-[11px] sm:text-xs tracking-[0.10em] uppercase border transition-colors active:scale-95 whitespace-nowrap flex items-center gap-2 cursor-pointer shrink-0 ${
                  canAfford
                    ? 'bg-white hover:bg-zinc-200 border-white text-black'
                    : 'bg-white/10 border-white/25 text-white/75 hover:border-white/45 hover:text-white'
                }`}
              >
                {renderLockIcon('w-3.5 h-3.5 shrink-0')}
                <span>UNLOCK</span>
                <span className="font-mono font-bold text-[10.5px] sm:text-[11.5px] inline-flex items-center gap-1">
                  {meetsCareerLevel ? (
                    <span>· LV.{activeKit.unlockCareerLevel}</span>
                  ) : (
                    <>
                      {renderCoinIcon('w-3 h-3')}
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
                className="h-8 sm:h-9 px-4 sm:px-6 rounded-full bg-white hover:bg-zinc-200 border border-white text-black font-['Orbitron'] italic font-black text-[11px] sm:text-xs tracking-[0.08em] uppercase cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
              >
                RACE →
              </button>
            )}
          </footer>
        )}
      </div>
    </div>
  );
};
