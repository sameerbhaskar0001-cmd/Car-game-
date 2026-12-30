import React, { useState, useEffect, useRef } from 'react';
import { GarageOwnedStageOverlay, GarageOwnedBottomStrip } from './GarageOwnedOverlay';
import { CarRankBadge } from './CarRankBadge';
import {
  BODY_KITS,
  BodyKitId,
  BodyKitSpec,
  CarUpgradeLevels,
  CustomizeOptionCategory,
  DEFAULT_CAR_UPGRADES,
  DEFAULT_FREE_CUSTOMIZE_KEYS,
  PAINT_OPTIONS,
  PaintSpec,
  PlateStyleId,
  RIM_OPTIONS,
  RimId,
  SPOILER_OPTIONS,
  SpoilerId,
  UNDERBODY_NEONS,
  UnderbodyNeonId,
  UpgradePartKey,
  UPGRADE_STAT_DELTAS,
  calculateCarPR,
  findPaintSpec,
  getCustomizeOptionKey,
  getCustomizeOptionPrice,
  getEffectiveCarPerformance,
  getUpgradeCost,
  normalizeCarId,
} from '../types/game';
import {
  CALIPER_COLORS,
  DEFAULT_PERSONALIZATION,
  NITRO_FLAME_PRESETS,
  normalizePaintFinish,
  normalizeRimFinish,
  normalizeStripeStyle,
  normalizeWindowTint,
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
import { UNIFIED_PLATE_CATALOG, normalizePlateStyle } from '../rendering/plateRenderer';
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
  unlockedCustomizeKeys?: string[];
  unlockedPlateStyleIds?: PlateStyleId[];
  equippedUnderbodyId?: UnderbodyNeonId;
  unlockedUnderbodyIds?: UnderbodyNeonId[];
  onEquipUnderbody?: (glowId: UnderbodyNeonId) => void;
  carUpgradesMap: Partial<Record<BodyKitId, CarUpgradeLevels>>;
  driverPlateText?: string;
  onUpdatePlateText?: (nextText: string) => void;
  carPersonalizationMap?: Partial<Record<BodyKitId, CarPersonalizationConfig>>;
  initialCustomizeTab?: 'plate' | null;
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
  onBuyCustomizeOption?: (
    category: CustomizeOptionCategory,
    itemId: string
  ) => { ok: boolean; purchased?: boolean; error?: string };
  onUpgradePart: (kit: BodyKitSpec, part: UpgradePartKey, skipImmediateFx?: boolean) => void;
  onBackToMenu: () => void;
  onStartRace: () => void;
  isNightMode?: boolean;
  onToggleNightMode?: () => void;
}

type WorkshopTab = 'upgrades' | 'customize';
type CustomizePartTab = 'paint' | 'livery' | 'rims' | 'glass' | 'plate' | 'spoiler' | 'nitro' | 'glow';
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
];
const STRIPE_COLORS = ['#ffffff', '#0f172a', '#ef4444', '#f59e0b', '#38bdf8', '#22c55e'];
const RIM_FINISH_OPTIONS: { id: RimFinish; label: string }[] = [
  { id: 'stock', label: 'Stock' },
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
  { id: 'stock', label: 'Stock' },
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
const PLATE_STYLE_OPTIONS: { id: PlateStyle; label: string; name: string; accentHex: string }[] =
  UNIFIED_PLATE_CATALOG.map((p) => ({
    id: p.id,
    label: p.label,
    name: p.name,
    accentHex: p.accentHex,
  }));

function buildPersCfg(
  base: CarPersonalizationConfig | undefined,
  paintHex: string | null
): CarPersonalizationConfig {
  const rawHex = typeof base?.primaryHex === 'string' ? base.primaryHex : null;
  const cleanPrimary =
    rawHex && rawHex.toLowerCase() === '#d81f26' && !paintHex
      ? null
      : (rawHex ?? paintHex ?? null);
  return {
    ...DEFAULT_PERSONALIZATION,
    ...(base || {}),
    finish: normalizePaintFinish(base?.finish ?? DEFAULT_PERSONALIZATION.finish),
    stripe: normalizeStripeStyle(base?.stripe ?? DEFAULT_PERSONALIZATION.stripe),
    windowTint: normalizeWindowTint(base?.windowTint ?? DEFAULT_PERSONALIZATION.windowTint),
    rimFinish: normalizeRimFinish(base?.rimFinish ?? DEFAULT_PERSONALIZATION.rimFinish),
    plateStyle: normalizePlateStyle(String(base?.plateStyle ?? DEFAULT_PERSONALIZATION.plateStyle)),
    primaryHex: cleanPrimary,
  };
}

function personalizationDiffers(
  a: CarPersonalizationConfig,
  b: CarPersonalizationConfig
): boolean {
  return (
    a.finish !== b.finish ||
    String(a.primaryHex ?? '') !== String(b.primaryHex ?? '') ||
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
  unlockedCustomizeKeys = DEFAULT_FREE_CUSTOMIZE_KEYS as string[],
  unlockedPlateStyleIds = ['classic_white'],
  equippedUnderbodyId = 'none',
  unlockedUnderbodyIds = ['none'],
  onEquipUnderbody,
  carUpgradesMap,
  driverPlateText = 'SAM',
  onUpdatePlateText,
  carPersonalizationMap = {},
  initialCustomizeTab = null,
  onSaveCarPersonalization,
  onSelectKit,
  onPreviewKit,
  onBuyCustomItem,
  onBuyCustomizeOption,
  onUpgradePart,
  onBackToMenu,
  onStartRace,
  isNightMode: controlledNightMode,
  onToggleNightMode,
}) => {
  const isOwnedCustomOption = (
    category: CustomizeOptionCategory,
    itemId: string
  ): boolean => {
    const price = getCustomizeOptionPrice(category, itemId);
    if (price <= 0) return true;
    const key = getCustomizeOptionKey(category, itemId);
    if (unlockedCustomizeKeys.includes(key)) return true;
    if (category === 'plate') {
      return unlockedPlateStyleIds.includes(normalizePlateStyle(itemId));
    }
    if (category === 'underbody') {
      return unlockedUnderbodyIds.includes(itemId as UnderbodyNeonId);
    }
    return false;
  };
  const [selectedKitId, setSelectedKitId] = useState<BodyKitId>(() =>
    normalizeCarId(equippedKitId)
  );
  // Start collapsed on normal entry so the 3D showroom car is 100% unobstructed (or open PLATE when jumped from Profile)
  const [activeTab, setActiveTab] = useState<WorkshopTab | null>(() =>
    initialCustomizeTab ? 'customize' : null
  );
  const [customizeSubTab, setCustomizeSubTab] = useState<CustomizePartTab>(() =>
    initialCustomizeTab || 'paint'
  );
  const [paintSubGroup, setPaintSubGroup] = useState<'color' | 'finish'>('color');
  const [liverySubGroup, setLiverySubGroup] = useState<'stripes' | 'accent' | 'roof' | 'hood'>('stripes');
  const [rimsSubGroup, setRimsSubGroup] = useState<'style' | 'finish' | 'calipers'>('style');
  const [glassSubGroup, setGlassSubGroup] = useState<'tint' | 'drl'>('tint');
  const [selectedUpgradePart, setSelectedUpgradePart] =
    useState<UpgradePartKey>('engine');

  const [previewRimId, setPreviewRimId] = useState<RimId>(equippedRimId);
  const [previewSpoilerId, setPreviewSpoilerId] = useState<SpoilerId>(equippedSpoilerId);
  const [previewPaintHex, setPreviewPaintHex] = useState<string | null>(equippedPaintHex);
  const [previewPaintId, setPreviewPaintId] = useState<string | null>(
    equippedPaintId || findPaintSpec(equippedPaintHex)?.id || null
  );
  const [previewUnderbodyId, setPreviewUnderbodyId] = useState<UnderbodyNeonId>(equippedUnderbodyId);
  const [previewPers, setPreviewPers] = useState<CarPersonalizationConfig>(() =>
    buildPersCfg(carPersonalizationMap[normalizeCarId(equippedKitId)], equippedPaintHex)
  );

  useEffect(() => {
    setPreviewUnderbodyId(equippedUnderbodyId);
  }, [equippedUnderbodyId]);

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
                      : customizeSubTab === 'glow'
                        ? 'glow'
                        : 'paint'
          : 'default';
    if (focusPart !== 'nitro') {
      window.__theRaceEngine?.stopGarageNitroPreview?.();
    } else {
      window.__theRaceEngine?.triggerGarageNitroBurst?.(previewPers.nitroFlameColor || 'blue', 3.2);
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

  // Never leave an empty sub-group active when switching cars or disabling stripes
  useEffect(() => {
    if (
      (liverySubGroup === 'roof' && !carCaps.roof) ||
      (liverySubGroup === 'hood' && !carCaps.hood) ||
      (liverySubGroup === 'accent' && previewPers.stripe === 'none')
    ) {
      setLiverySubGroup('stripes');
    }
    if (rimsSubGroup === 'calipers' && !carCaps.caliper) {
      setRimsSubGroup('style');
    }
  }, [carCaps.roof, carCaps.hood, carCaps.caliper, liverySubGroup, rimsSubGroup, previewPers.stripe]);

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
    setPreviewUnderbodyId(equippedUnderbodyId);
    window.__theRaceEngine?.setUnderbodyGlow?.(equippedUnderbodyId);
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
    const savedPers = buildPersCfg(carPersonalizationMap[activeKit.id], eq.paintHex);
    const hasUnownedPaint = previewPaintId !== null && !unlockedPaints.includes(previewPaintId);
    const hasUnownedRim = !unlockedRims.includes(previewRimId);
    const hasUnownedSpoiler = !unlockedSpoilers.includes(previewSpoilerId);
    const hasUnownedGlow = !isOwnedCustomOption('underbody', previewUnderbodyId);
    if (hasUnownedGlow) {
      setPreviewUnderbodyId(equippedUnderbodyId);
      window.__theRaceEngine?.setUnderbodyGlow?.(equippedUnderbodyId);
    }

    // Check every personalization option category for unowned preview selections
    const nextPers: CarPersonalizationConfig = { ...previewPers };
    let persReverted = false;
    const ensureOwned = <K extends keyof CarPersonalizationConfig>(
      field: K,
      cat: CustomizeOptionCategory
    ) => {
      const val = String(nextPers[field] ?? '');
      if (val && !isOwnedCustomOption(cat, val)) {
        nextPers[field] = savedPers[field];
        persReverted = true;
      }
    };
    ensureOwned('finish', 'finish');
    ensureOwned('stripe', 'stripe');
    ensureOwned('roofZone', 'zone');
    ensureOwned('hoodZone', 'zone');
    ensureOwned('rimFinish', 'rimFinish');
    ensureOwned('caliperColor', 'caliper');
    ensureOwned('windowTint', 'windowTint');
    ensureOwned('drlTint', 'drlTint');
    ensureOwned('plateStyle', 'plate');
    ensureOwned('nitroFlameColor', 'nitro');

    if (!hasUnownedPaint && !hasUnownedRim && !hasUnownedSpoiler && !persReverted) return;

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

    if (hasUnownedPaint || hasUnownedRim || hasUnownedSpoiler) {
      onPreviewKit(activeKit, nextRim, nextSpoiler, nextPaintHex, nextPaintId, {
        silent: true,
        playRev: false,
      });
    }

    if (hasUnownedPaint || persReverted) {
      const finalPers: CarPersonalizationConfig = {
        ...nextPers,
        finish: normalizePaintFinish(nextPers.finish),
        stripe: normalizeStripeStyle(nextPers.stripe),
        windowTint: normalizeWindowTint(nextPers.windowTint),
        rimFinish: normalizeRimFinish(nextPers.rimFinish),
        primaryHex: hasUnownedPaint
          ? (nextPaintHex ?? null)
          : nextPers.primaryHex ?? null,
      };
      setPreviewPers(finalPers);
      window.__theRaceEngine?.setCarPersonalization?.(
        isUnlocked && (carPersonalizationMap[activeKit.id] || personalizationDiffers(finalPers, savedPers))
          ? finalPers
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
        stripe: normalizeStripeStyle(patch.stripe ?? prev.stripe),
        windowTint: normalizeWindowTint(patch.windowTint ?? prev.windowTint),
        rimFinish: normalizeRimFinish(patch.rimFinish ?? prev.rimFinish),
        primaryHex: patch.primaryHex !== undefined ? patch.primaryHex : (safeOwnedPaintHex ?? null),
      };
      window.__theRaceEngine?.setCarPersonalization?.(next, driverPlateText);
      return next;
    });
    if (opts?.triggerNitroPreview) {
      window.__theRaceEngine?.triggerGarageNitroBurst?.(opts.triggerNitroPreview, 3.2);
    }
  };

  const handlePreviewUnderbodyGlow = (glowId: UnderbodyNeonId) => {
    window.__theRaceEngine?.playUiClick('click');
    setPreviewUnderbodyId(glowId);
    window.__theRaceEngine?.setUnderbodyGlow?.(glowId);
  };

  const handleApplyPersonalization = () => {
    if (!isUnlocked) return;
    const hasUnownedPaint = previewPaintId !== null && !unlockedPaints.includes(previewPaintId);
    const hasUnownedRim = !unlockedRims.includes(previewRimId);
    const hasUnownedSpoiler = !unlockedSpoilers.includes(previewSpoilerId);
    const hasUnownedOpt =
      !isOwnedCustomOption('finish', previewPers.finish) ||
      !isOwnedCustomOption('stripe', previewPers.stripe) ||
      !isOwnedCustomOption('zone', previewPers.roofZone) ||
      !isOwnedCustomOption('zone', previewPers.hoodZone) ||
      !isOwnedCustomOption('rimFinish', previewPers.rimFinish) ||
      !isOwnedCustomOption('caliper', previewPers.caliperColor) ||
      !isOwnedCustomOption('windowTint', previewPers.windowTint) ||
      !isOwnedCustomOption('drlTint', previewPers.drlTint) ||
      !isOwnedCustomOption('plate', previewPers.plateStyle) ||
      !isOwnedCustomOption('nitro', previewPers.nitroFlameColor) ||
      !isOwnedCustomOption('underbody', previewUnderbodyId);
    if (hasUnownedPaint || hasUnownedRim || hasUnownedSpoiler || hasUnownedOpt) {
      showToast('Purchase this item first before applying.', 'error');
      return;
    }
    window.__theRaceEngine?.playUiClick('equip');
    const cleanPers: CarPersonalizationConfig = {
      ...previewPers,
      finish: normalizePaintFinish(previewPers.finish),
      stripe: normalizeStripeStyle(previewPers.stripe),
      windowTint: normalizeWindowTint(previewPers.windowTint),
      rimFinish: normalizeRimFinish(previewPers.rimFinish),
      plateStyle: normalizePlateStyle(String(previewPers.plateStyle)),
      primaryHex: previewPaintHex ?? equippedPaintHex ?? null,
    };
    onSaveCarPersonalization?.(activeKit.id, cleanPers);
    window.__theRaceEngine?.setCarPersonalization?.(cleanPers, driverPlateText);
    if (previewUnderbodyId !== equippedUnderbodyId) {
      onEquipUnderbody?.(previewUnderbodyId);
    }
    window.__theRaceEngine?.setUnderbodyGlow?.(previewUnderbodyId);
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

    // Keep personalization primaryHex strictly aligned to OWNED paints (null = authentic factory GLB color).
    if (isOwned && isUnlocked) {
      if (carPersonalizationMap[activeKit.id] || personalizationDiffers(previewPers, DEFAULT_PERSONALIZATION)) {
        const nextCfg: CarPersonalizationConfig = {
          ...previewPers,
          finish: normalizePaintFinish(previewPers.finish),
          stripe: normalizeStripeStyle(previewPers.stripe),
          windowTint: normalizeWindowTint(previewPers.windowTint),
          rimFinish: normalizeRimFinish(previewPers.rimFinish),
          primaryHex: nextHex ?? null,
        };
        setPreviewPers(nextCfg);
        window.__theRaceEngine?.setCarPersonalization?.(nextCfg, driverPlateText);
      }
    } else if (carPersonalizationMap[activeKit.id] || personalizationDiffers(previewPers, DEFAULT_PERSONALIZATION)) {
      // Live 3D preview only — never store unowned hex in previewPers state!
      window.__theRaceEngine?.setCarPersonalization?.(
        {
          ...previewPers,
          finish: normalizePaintFinish(previewPers.finish),
          stripe: normalizeStripeStyle(previewPers.stripe),
          windowTint: normalizeWindowTint(previewPers.windowTint),
          rimFinish: normalizeRimFinish(previewPers.rimFinish),
          primaryHex: nextHex ?? null,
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

  // Authoritative ownership check across ALL 9 Customize option categories
  const unownedCustomOption: {
    kind: 'option';
    category: CustomizeOptionCategory;
    id: string;
    name: string;
    cost: number;
    subtitle: string;
    accentHex: string;
  } | null = (() => {
    const check = (
      category: CustomizeOptionCategory,
      id: string,
      name: string,
      subtitle: string,
      accentHex = '#38bdf8'
    ) => {
      if (!id || isOwnedCustomOption(category, id)) return null;
      return {
        kind: 'option' as const,
        category,
        id,
        name,
        cost: getCustomizeOptionPrice(category, id),
        subtitle,
        accentHex,
      };
    };
    const finishLabel = FINISH_OPTIONS.find((f) => f.id === previewPers.finish)?.label || previewPers.finish;
    const stripeLabel = STRIPE_OPTIONS.find((s) => s.id === previewPers.stripe)?.label || previewPers.stripe;
    const roofLabel = `Roof ${ZONE_OPTIONS.find((z) => z.id === previewPers.roofZone)?.label || previewPers.roofZone}`;
    const hoodLabel = `Hood ${ZONE_OPTIONS.find((z) => z.id === previewPers.hoodZone)?.label || previewPers.hoodZone}`;
    const rimFinLabel = RIM_FINISH_OPTIONS.find((r) => r.id === previewPers.rimFinish)?.label || previewPers.rimFinish;
    const calLabel = `${CALIPER_OPTIONS.find((c) => c.id === previewPers.caliperColor)?.label || previewPers.caliperColor} Caliper`;
    const tintLabel = `${WINDOW_TINT_OPTIONS.find((t) => t.id === previewPers.windowTint)?.label || previewPers.windowTint} Tint`;
    const drlLabel = `${DRL_OPTIONS.find((d) => d.id === previewPers.drlTint)?.label || previewPers.drlTint} DRL`;
    const plateMeta = PLATE_STYLE_OPTIONS.find((p) => p.id === previewPers.plateStyle);
    const nitroLabel = `${NITRO_FLAME_OPTIONS.find((n) => n.id === previewPers.nitroFlameColor)?.label || previewPers.nitroFlameColor} Nitro`;
    const glowMeta = UNDERBODY_NEONS.find((g) => g.id === previewUnderbodyId);
    const byTab = (() => {
      if (customizeSubTab === 'glow') {
        return check('underbody', previewUnderbodyId, glowMeta?.name || previewUnderbodyId, 'UNDERBODY GLOW', glowMeta?.hex || '#22D3EE');
      }
      if (customizeSubTab === 'plate') {
        return check('plate', previewPers.plateStyle, plateMeta?.name || previewPers.plateStyle, 'LICENSE PLATE', plateMeta?.accentHex || '#38bdf8');
      }
      if (customizeSubTab === 'nitro') {
        return check('nitro', previewPers.nitroFlameColor, nitroLabel, 'NITRO FLAME', NITRO_FLAME_PRESETS[previewPers.nitroFlameColor]?.swatch || '#38bdf8');
      }
      if (customizeSubTab === 'paint' && paintSubGroup === 'finish') {
        return check('finish', previewPers.finish, finishLabel, 'PAINT FINISH', '#fb923c');
      }
      if (customizeSubTab === 'livery') {
        if (liverySubGroup === 'roof') return check('zone', previewPers.roofZone, roofLabel, 'ROOF FINISH', '#f59e0b');
        if (liverySubGroup === 'hood') return check('zone', previewPers.hoodZone, hoodLabel, 'HOOD FINISH', '#f59e0b');
        return check('stripe', previewPers.stripe, `${stripeLabel} Stripe`, 'LIVERY STRIPE', previewPers.stripeColor || '#ffffff');
      }
      if (customizeSubTab === 'rims') {
        if (rimsSubGroup === 'finish') return check('rimFinish', previewPers.rimFinish, rimFinLabel, 'RIM FINISH', '#e2e8f0');
        if (rimsSubGroup === 'calipers') return check('caliper', previewPers.caliperColor, calLabel, 'BRAKE CALIPER', CALIPER_COLORS[previewPers.caliperColor] || '#ef4444');
      }
      if (customizeSubTab === 'glass') {
        if (glassSubGroup === 'drl') return check('drlTint', previewPers.drlTint, drlLabel, 'HEADLIGHT DRL', '#7dd3fc');
        return check('windowTint', previewPers.windowTint, tintLabel, 'WINDOW TINT', '#94a3b8');
      }
      return null;
    })();
    return (
      byTab ||
      check('underbody', previewUnderbodyId, glowMeta?.name || previewUnderbodyId, 'UNDERBODY GLOW', glowMeta?.hex || '#22D3EE') ||
      check('plate', previewPers.plateStyle, plateMeta?.name || previewPers.plateStyle, 'LICENSE PLATE', plateMeta?.accentHex || '#38bdf8') ||
      check('nitro', previewPers.nitroFlameColor, nitroLabel, 'NITRO FLAME', NITRO_FLAME_PRESETS[previewPers.nitroFlameColor]?.swatch || '#38bdf8') ||
      check('finish', previewPers.finish, finishLabel, 'PAINT FINISH', '#fb923c') ||
      check('stripe', previewPers.stripe, `${stripeLabel} Stripe`, 'LIVERY STRIPE', previewPers.stripeColor || '#ffffff') ||
      check('zone', previewPers.roofZone, roofLabel, 'ROOF FINISH', '#f59e0b') ||
      check('zone', previewPers.hoodZone, hoodLabel, 'HOOD FINISH', '#f59e0b') ||
      check('rimFinish', previewPers.rimFinish, rimFinLabel, 'RIM FINISH', '#e2e8f0') ||
      check('caliper', previewPers.caliperColor, calLabel, 'BRAKE CALIPER', CALIPER_COLORS[previewPers.caliperColor] || '#ef4444') ||
      check('windowTint', previewPers.windowTint, tintLabel, 'WINDOW TINT', '#94a3b8') ||
      check('drlTint', previewPers.drlTint, drlLabel, 'HEADLIGHT DRL', '#7dd3fc') ||
      null
    );
  })();

  const handleBuyCustomizeOptionPreview = (
    category: CustomizeOptionCategory,
    id: string,
    name: string,
    subtitle: string,
    accentHex: string
  ) => {
    if (!isUnlocked) return;
    if (isOwnedCustomOption(category, id)) return;
    const cost = getCustomizeOptionPrice(category, id);
    if (coins < cost) {
      window.__theRaceEngine?.playUiClick('click');
      showToast(`Need ${(cost - coins).toLocaleString()} more coins for ${name}.`, 'error');
      return;
    }
    const res = onBuyCustomizeOption?.(category, id);
    if (!res || !res.ok) {
      if (res?.error) showToast(res.error, 'error');
      return;
    }
    window.__theRaceEngine?.playUiClick('equip');
    if (category === 'underbody') {
      const glowId = id as UnderbodyNeonId;
      setPreviewUnderbodyId(glowId);
      onEquipUnderbody?.(glowId);
      window.__theRaceEngine?.setUnderbodyGlow?.(glowId);
    } else {
      // Immediately persist the newly unlocked option onto the car if no other unowned item remains
      const nextCfg: CarPersonalizationConfig = {
        ...previewPers,
        finish: normalizePaintFinish(previewPers.finish),
        plateStyle: normalizePlateStyle(String(previewPers.plateStyle)),
      };
      const allOwnedAfter =
        (previewPaintId === null || unlockedPaints.includes(previewPaintId)) &&
        unlockedRims.includes(previewRimId) &&
        unlockedSpoilers.includes(previewSpoilerId) &&
        (category === 'finish' && id === nextCfg.finish ? true : isOwnedCustomOption('finish', nextCfg.finish)) &&
        (category === 'stripe' && id === nextCfg.stripe ? true : isOwnedCustomOption('stripe', nextCfg.stripe)) &&
        (category === 'zone' && id === nextCfg.roofZone ? true : isOwnedCustomOption('zone', nextCfg.roofZone)) &&
        (category === 'zone' && id === nextCfg.hoodZone ? true : isOwnedCustomOption('zone', nextCfg.hoodZone)) &&
        (category === 'rimFinish' && id === nextCfg.rimFinish ? true : isOwnedCustomOption('rimFinish', nextCfg.rimFinish)) &&
        (category === 'caliper' && id === nextCfg.caliperColor ? true : isOwnedCustomOption('caliper', nextCfg.caliperColor)) &&
        (category === 'windowTint' && id === nextCfg.windowTint ? true : isOwnedCustomOption('windowTint', nextCfg.windowTint)) &&
        (category === 'drlTint' && id === nextCfg.drlTint ? true : isOwnedCustomOption('drlTint', nextCfg.drlTint)) &&
        (category === 'plate' && id === nextCfg.plateStyle ? true : isOwnedCustomOption('plate', nextCfg.plateStyle)) &&
        (category === 'nitro' && id === nextCfg.nitroFlameColor ? true : isOwnedCustomOption('nitro', nextCfg.nitroFlameColor)) &&
        isOwnedCustomOption('underbody', previewUnderbodyId);
      if (allOwnedAfter) {
        onSaveCarPersonalization?.(activeKit.id, nextCfg);
        window.__theRaceEngine?.setCarPersonalization?.(nextCfg, driverPlateText);
      }
    }
    showUnlockPopup(
      {
        title: name,
        subtitle,
        accentHex,
        finishLabel: 'UNLOCKED',
        icon: category === 'rimFinish' || category === 'caliper' ? 'rim' : 'paint',
      },
      'item'
    );
  };

  const hasAnyUnownedPreview = Boolean(
    unownedPaintPreview ||
      unownedRimPreview ||
      unownedSpoilerPreview ||
      unownedCustomOption ||
      !isOwnedItem('paint', previewPaintId) ||
      !isOwnedItem('rim', previewRimId) ||
      !isOwnedItem('spoiler', previewSpoilerId)
  );

  const pendingBuyItem:
    | {
        kind: 'part';
        category: 'paint' | 'rim' | 'spoiler';
        id: string;
        name: string;
        cost: number;
      }
    | {
        kind: 'option';
        category: CustomizeOptionCategory;
        id: string;
        name: string;
        cost: number;
        subtitle: string;
        accentHex: string;
      }
    | null = unownedPaintPreview
    ? {
        kind: 'part',
        category: 'paint',
        id: unownedPaintPreview.id,
        name: unownedPaintPreview.name,
        cost: unownedPaintPreview.cost,
      }
    : unownedRimPreview
      ? {
          kind: 'part',
          category: 'rim',
          id: unownedRimPreview.id,
          name: unownedRimPreview.name,
          cost: unownedRimPreview.cost,
        }
      : unownedSpoilerPreview
        ? {
            kind: 'part',
            category: 'spoiler',
            id: unownedSpoilerPreview.id,
            name: unownedSpoilerPreview.name,
            cost: unownedSpoilerPreview.cost,
          }
        : unownedCustomOption;

  const savedPersForActive = buildPersCfg(carPersonalizationMap[activeKit.id], equippedPaintHex);
  const hasUnsavedPersonalization =
    activeTab === 'customize' &&
    isUnlocked &&
    !hasAnyUnownedPreview &&
    (personalizationDiffers(previewPers, savedPersForActive) ||
      previewUnderbodyId !== equippedUnderbodyId);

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
                className="pointer-events-auto flex-1 min-w-0 max-w-fit mx-1 flex items-center gap-0.5 p-0.5 rounded-full bg-zinc-950/76 border border-white/18 shadow-lg overflow-x-auto"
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
                    { id: 'glow', label: 'GLOW' },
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
                    className={`h-6.5 sm:h-7 px-2 sm:px-2.5 lg:px-3 rounded-full text-[9px] sm:text-[9.5px] lg:text-[10.5px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      customizeSubTab === sub.id
                        ? 'bg-white text-black shadow-sm'
                        : 'bg-transparent text-white/75 hover:text-white'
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

            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleNightMode();
                }}
                aria-label={isNightMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
                aria-pressed={isNightMode}
                title={isNightMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
                style={{ touchAction: 'manipulation' }}
                className={`h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors active:scale-95 shrink-0 ${
                  isNightMode
                    ? 'bg-sky-500/25 border-sky-300/70 text-sky-200'
                    : 'bg-black/60 border-white/18 text-amber-200 hover:border-white/50'
                }`}
              >
                {isNightMode ? (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
                  </svg>
                ) : (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                  </svg>
                )}
              </button>

              <div
                className="h-8 px-2.5 sm:px-3 rounded-full flex items-center gap-1 border border-white/18 shrink-0 whitespace-nowrap bg-black/60"
                title="Coins Balance"
              >
                {renderCoinIcon()}
                <span className="text-[11px] sm:text-xs font-semibold text-white tracking-wide whitespace-nowrap">
                  <strong className="font-['Orbitron'] font-bold text-white tabular-nums">
                    {coins.toLocaleString()}
                  </strong>
                </span>
              </div>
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
              className="pointer-events-auto h-8 px-3 rounded-full bg-[#090b10]/82 border border-white/22 hover:border-white/55 text-[11px] font-medium text-white/95 hover:text-white shadow-md flex items-center gap-1 cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0"
            >
              <span aria-hidden="true">←</span>
              <span>Lobby</span>
            </button>

            {/* Smoked-glass car title pill with 9-tier Rank badge & ALL MY RIDES breadcrumb */}
            <div
              className="pointer-events-none flex items-center justify-center gap-2 min-w-0 max-w-[56vw] sm:max-w-none px-3 py-1 rounded-full bg-[#090c12]/80 border border-white/15 shadow-[0_4px_16px_rgba(0,0,0,0.45)]"
              style={{ textShadow: '0 1px 8px rgba(0,0,0,0.75)' }}
            >
              <span className="hidden sm:inline text-[9px] font-['Orbitron'] font-bold uppercase tracking-[0.12em] text-white/50 shrink-0">
                Rides /
              </span>
              <CarRankBadge pr={displayedPr} showStars={false} size="xs" />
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
          className="pointer-events-none absolute left-3 sm:left-5 bottom-2 z-10 w-[124px] sm:w-[144px] flex flex-col gap-[3px] transition-opacity duration-200 opacity-0 invisible"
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

        {/* Legacy right-edge switcher hidden — replaced by GarageOwnedOverlay spec card & 16-car strip */}
        {false && !isFocusMode && (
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



        {/* OWNED STUDIO SHOWCASE — Watermark + Right Spec Card inside flex-1 middle stage (ZERO overlap!) */}
        {!isFocusMode && (
          <GarageOwnedStageOverlay
            activeKit={activeKit}
            activePr={displayedPr}
            activeStats={perf.stats}
            isUnlocked={isUnlocked}
            isEquipped={isEquipped}
            isMaxUpgraded={perf.isMaxUpgraded}
            onEquipCar={handleUnlockOrEquip}
            onUnlockCar={handleUnlockOrEquip}
            canAfford={canAfford}
          />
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
            className="pointer-events-auto w-fit max-w-full mx-auto h-[58px] sm:h-[62px] rounded-2xl bg-[#09090b]/78 border border-white/15 pl-2 pr-1.5 shadow-2xl flex items-center gap-2"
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
            className="pointer-events-auto w-fit max-w-full mx-auto h-[52px] sm:h-[56px] rounded-2xl bg-[#09090b]/86 border border-white/15 px-2 shadow-2xl flex items-center gap-1.5"
          >
            {/* Compact Pinned Left Sub-Toggle Pills for multi-group tabs (single-focus rows, zero crowding) */}
            {customizeSubTab === 'paint' && (
              <div
                role="tablist"
                aria-label="Paint Options"
                className="shrink-0 flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.06] border border-white/12"
              >
                {(
                  [
                    { id: 'color', label: 'Color' },
                    { id: 'finish', label: 'Finish' },
                  ] as const
                ).map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    role="tab"
                    aria-selected={paintSubGroup === grp.id}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      window.__theRaceEngine?.playUiClick('click');
                      setPaintSubGroup(grp.id);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`h-8 px-2.5 rounded-lg text-[9px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      paintSubGroup === grp.id
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>
            )}

            {customizeSubTab === 'livery' &&
              (previewPers.stripe !== 'none' || carCaps.roof || carCaps.hood) && (
              <div
                role="tablist"
                aria-label="Livery Options"
                className="shrink-0 flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.06] border border-white/12"
              >
                {(
                  [
                    { id: 'stripes' as const, label: 'Stripes' },
                    ...(previewPers.stripe !== 'none' ? [{ id: 'accent' as const, label: 'Accent' }] : []),
                    ...(carCaps.roof ? [{ id: 'roof' as const, label: 'Roof' }] : []),
                    ...(carCaps.hood ? [{ id: 'hood' as const, label: 'Hood' }] : []),
                  ]
                ).map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    role="tab"
                    aria-selected={liverySubGroup === grp.id}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      window.__theRaceEngine?.playUiClick('click');
                      setLiverySubGroup(grp.id);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`h-8 px-2.5 rounded-lg text-[9px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      liverySubGroup === grp.id
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>
            )}

            {customizeSubTab === 'rims' && (
              <div
                role="tablist"
                aria-label="Rim Options"
                className="shrink-0 flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.06] border border-white/12"
              >
                {(
                  [
                    { id: 'style' as const, label: 'Rims' },
                    { id: 'finish' as const, label: 'Finish' },
                    ...(carCaps.caliper ? [{ id: 'calipers' as const, label: 'Calipers' }] : []),
                  ]
                ).map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    role="tab"
                    aria-selected={rimsSubGroup === grp.id}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      window.__theRaceEngine?.playUiClick('click');
                      setRimsSubGroup(grp.id);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`h-8 px-2.5 rounded-lg text-[9px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      rimsSubGroup === grp.id
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>
            )}

            {customizeSubTab === 'glass' && (
              <div
                role="tablist"
                aria-label="Glass Options"
                className="shrink-0 flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.06] border border-white/12"
              >
                {(
                  [
                    { id: 'tint', label: 'Tint' },
                    { id: 'drl', label: 'DRL' },
                  ] as const
                ).map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    role="tab"
                    aria-selected={glassSubGroup === grp.id}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      window.__theRaceEngine?.playUiClick('click');
                      setGlassSubGroup(grp.id);
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`h-8 px-2.5 rounded-lg text-[9px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      glassSubGroup === grp.id
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>
            )}

            {(customizeSubTab === 'paint' ||
              (customizeSubTab === 'livery' && (previewPers.stripe !== 'none' || carCaps.roof || carCaps.hood)) ||
              customizeSubTab === 'rims' ||
              customizeSubTab === 'glass') && (
              <span className="h-6 w-px bg-white/15 shrink-0" aria-hidden="true" />
            )}

            {/* Single-Focus Scrollable Option Row with guaranteed trailing clearance before pinned CTA */}
            <div
              className="flex-1 min-w-0 overflow-x-auto h-full flex items-center"
              style={{
                touchAction: 'pan-x',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {/* PAINT: COLOR | FINISH */}
              {customizeSubTab === 'paint' && paintSubGroup === 'color' && (
                <div className="flex items-center gap-1.5 w-max pr-5">
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => handleSelectOrPreviewPaint(null)}
                    style={{ touchAction: 'manipulation' }}
                    title="Factory Stock"
                    className={`h-9 px-2.5 rounded-full border flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
                      previewPaintId === null
                        ? 'bg-white/18 border-white'
                        : 'bg-white/[0.05] border-white/15 hover:border-white/35'
                    }`}
                  >
                    <span className="relative w-5.5 h-5.5 rounded-full border border-white/60 bg-gradient-to-br from-slate-200 via-slate-400 to-slate-800 shrink-0 flex items-center justify-center">
                      <span className="text-[9.5px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] leading-none">
                        ✓
                      </span>
                    </span>
                    <span className="text-[9.5px] font-bold text-white uppercase tracking-wide whitespace-nowrap shrink-0">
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
                        className={`h-9 ${isOwned && !isSelected ? 'px-1.5' : 'pl-1.5 pr-2.5'} rounded-full border flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap active:scale-95 ${
                          isSelected
                            ? isOwned
                              ? 'bg-white/20 border-white ring-1 ring-white/40'
                              : 'bg-[#f97316]/25 border-[#fb923c]'
                            : 'bg-white/[0.04] border-white/15 hover:border-white/35'
                        }`}
                      >
                        <span
                          className={`relative w-5.5 h-5.5 rounded-full border flex items-center justify-center shrink-0 ${
                            p.id === 'paint_champ_white' ? 'border-white/95' : 'border-white/45'
                          }`}
                          style={getPaintSwatchStyle(p)}
                        >
                          {isOwned && (
                            <span
                              className={`text-[9.5px] font-black leading-none ${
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
                            <span className="text-[8.5px] font-bold tracking-[0.06em] text-emerald-300 uppercase whitespace-nowrap shrink-0">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[9px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                            {p.cost.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'paint' && paintSubGroup === 'finish' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {FINISH_OPTIONS.map((f) => {
                    const owned = isOwnedCustomOption('finish', f.id);
                    const price = getCustomizeOptionPrice('finish', f.id);
                    const selected = previewPers.finish === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ finish: f.id })}
                        style={{ touchAction: 'manipulation' }}
                        title={`${f.label}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 min-w-[76px] px-3 rounded-xl text-[9.5px] font-bold uppercase tracking-[0.05em] border whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-white text-black border-white'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        {owned && (
                          <span className={`text-[8.5px] font-black leading-none ${selected ? 'text-emerald-700' : 'text-emerald-300'}`}>
                            ✓
                          </span>
                        )}
                        <span className="whitespace-nowrap">{f.label}</span>
                        {!owned && (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {/* LIVERY: STRIPES | ACCENT (+ separable ROOF / HOOD only — never shows MERGED) */}
              {customizeSubTab === 'livery' && liverySubGroup === 'stripes' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {STRIPE_OPTIONS.map((st) => {
                    const owned = isOwnedCustomOption('stripe', st.id);
                    const price = getCustomizeOptionPrice('stripe', st.id);
                    const selected = previewPers.stripe === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ stripe: st.id })}
                        style={{ touchAction: 'manipulation' }}
                        title={`${st.label}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 min-w-[74px] px-3 rounded-xl border text-[9.5px] font-bold uppercase tracking-[0.05em] cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-white text-black border-white'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        {owned && (
                          <span className={`text-[8.5px] font-black leading-none ${selected ? 'text-emerald-700' : 'text-emerald-300'}`}>
                            ✓
                          </span>
                        )}
                        <span className="whitespace-nowrap">{st.label}</span>
                        {!owned && (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'livery' && liverySubGroup === 'accent' && (
                <div className="flex items-center gap-2 w-max pr-2">
                  {STRIPE_COLORS.map((hex) => {
                    const active = String(previewPers.stripeColor).toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ stripeColor: hex })}
                        aria-label={`Stripe color ${hex}`}
                        style={{ backgroundColor: hex, touchAction: 'manipulation' }}
                        className={`w-7 h-7 rounded-full border-2 shrink-0 cursor-pointer transition-transform active:scale-90 ${
                          active ? 'border-white scale-110 ring-1 ring-white/50' : 'border-white/35'
                        }`}
                      />
                    );
                  })}
                </div>
              )}

              {customizeSubTab === 'livery' && liverySubGroup === 'roof' && carCaps.roof && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {ZONE_OPTIONS.map((z) => {
                    const owned = isOwnedCustomOption('zone', z.id);
                    const price = getCustomizeOptionPrice('zone', z.id);
                    const selected = previewPers.roofZone === z.id;
                    return (
                      <button
                        key={`roof-${z.id}`}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ roofZone: z.id })}
                        style={{ touchAction: 'manipulation' }}
                        className={`h-9 min-w-[76px] px-3 rounded-xl text-[9.5px] font-bold uppercase border whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-amber-400 text-black border-amber-200'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        <span className="whitespace-nowrap">{z.label}</span>
                        {!owned && (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'livery' && liverySubGroup === 'hood' && carCaps.hood && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {ZONE_OPTIONS.map((z) => {
                    const owned = isOwnedCustomOption('zone', z.id);
                    const price = getCustomizeOptionPrice('zone', z.id);
                    const selected = previewPers.hoodZone === z.id;
                    return (
                      <button
                        key={`hood-${z.id}`}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ hoodZone: z.id })}
                        style={{ touchAction: 'manipulation' }}
                        className={`h-9 min-w-[76px] px-3 rounded-xl text-[9.5px] font-bold uppercase border whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-amber-400 text-black border-amber-200'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        <span className="whitespace-nowrap">{z.label}</span>
                        {!owned && (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {/* RIMS: STYLE | FINISH | CALIPERS */}
              {customizeSubTab === 'rims' && rimsSubGroup === 'style' && (
                <div className="flex items-center gap-1.5 w-max pr-6">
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
                        className={`h-9 px-2.5 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
                          isSelected
                            ? isOwned
                              ? 'bg-white/18 border-white'
                              : 'bg-[#f97316]/25 border-[#fb923c]'
                            : 'bg-white/[0.04] border-white/14 hover:border-white/32'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border-2 shrink-0 bg-black flex items-center justify-center"
                          style={{ borderColor: rim.accentHex }}
                        >
                          {isOwned && (
                            <span className="text-[8px] font-black text-emerald-300 leading-none">
                              ✓
                            </span>
                          )}
                        </span>
                        <span className="text-[9.5px] font-bold text-white whitespace-nowrap shrink-0">
                          {rim.name}
                        </span>
                        {isOwned ? (
                          isSelected && (
                            <span className="text-[7.5px] font-bold tracking-[0.05em] text-emerald-300 uppercase whitespace-nowrap shrink-0">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                            {rim.cost.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'rims' && rimsSubGroup === 'finish' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {RIM_FINISH_OPTIONS.map((rf) => {
                    const owned = isOwnedCustomOption('rimFinish', rf.id);
                    const price = getCustomizeOptionPrice('rimFinish', rf.id);
                    const selected = previewPers.rimFinish === rf.id;
                    return (
                      <button
                        key={rf.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ rimFinish: rf.id })}
                        style={{ touchAction: 'manipulation' }}
                        title={`${rf.label}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 min-w-[82px] px-3 rounded-xl text-[9.5px] font-bold uppercase tracking-[0.04em] border whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-white text-black border-white'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        {owned && (
                          <span className={`text-[8.5px] font-black leading-none ${selected ? 'text-emerald-700' : 'text-emerald-300'}`}>
                            ✓
                          </span>
                        )}
                        <span className="whitespace-nowrap">{rf.label}</span>
                        {!owned && (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'rims' && rimsSubGroup === 'calipers' && carCaps.caliper && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {CALIPER_OPTIONS.map((cal) => {
                    const owned = isOwnedCustomOption('caliper', cal.id);
                    const price = getCustomizeOptionPrice('caliper', cal.id);
                    const selected = previewPers.caliperColor === cal.id;
                    return (
                      <button
                        key={cal.id}
                        type="button"
                        title={`Caliper: ${cal.label}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ caliperColor: cal.id })}
                        style={{ touchAction: 'manipulation' }}
                        className={`h-9 px-3 rounded-xl border flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-transform active:scale-95 ${
                          selected
                            ? owned
                              ? 'border-white bg-white/18 text-white'
                              : 'border-[#fb923c] bg-[#f97316]/25 text-white'
                            : 'border-white/16 bg-white/[0.05] text-white/80 hover:border-white/32'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-white/60 shrink-0"
                          style={{ backgroundColor: CALIPER_COLORS[cal.id] }}
                        />
                        <span className="text-[9.5px] font-bold uppercase whitespace-nowrap">
                          {cal.label}
                        </span>
                        {owned ? (
                          selected && (
                            <span className="text-[8px] font-bold text-emerald-300 uppercase whitespace-nowrap">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {/* GLASS: TINT | DRL */}
              {customizeSubTab === 'glass' && glassSubGroup === 'tint' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {WINDOW_TINT_OPTIONS.map((t) => {
                    const owned = isOwnedCustomOption('windowTint', t.id);
                    const price = getCustomizeOptionPrice('windowTint', t.id);
                    const selected = previewPers.windowTint === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ windowTint: t.id })}
                        style={{ touchAction: 'manipulation' }}
                        title={`${t.label}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 min-w-[78px] px-3 rounded-xl text-[9.5px] font-bold uppercase border whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-white text-black border-white'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        {owned && (
                          <span className={`text-[8.5px] font-black leading-none ${selected ? 'text-emerald-700' : 'text-emerald-300'}`}>
                            ✓
                          </span>
                        )}
                        <span className="whitespace-nowrap">{t.label}</span>
                        {!owned && (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {customizeSubTab === 'glass' && glassSubGroup === 'drl' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {DRL_OPTIONS.map((d) => {
                    const owned = isOwnedCustomOption('drlTint', d.id);
                    const price = getCustomizeOptionPrice('drlTint', d.id);
                    const selected = previewPers.drlTint === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ drlTint: d.id })}
                        style={{ touchAction: 'manipulation' }}
                        title={`${d.label}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 min-w-[84px] px-3 rounded-xl text-[9.5px] font-bold uppercase border whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-sky-300 text-slate-950 border-white'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        {owned && (
                          <span className={`text-[8.5px] font-black leading-none ${selected ? 'text-slate-900' : 'text-emerald-300'}`}>
                            ✓
                          </span>
                        )}
                        <span className="whitespace-nowrap">{d.label}</span>
                        {!owned && (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {/* PLATE: single clean row with Profile plate badge + unified styles */}
              {customizeSubTab === 'plate' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  <div className="flex items-center gap-1.5 pl-0.5 pr-2 border-r border-white/15 shrink-0 whitespace-nowrap">
                    <span className="text-[8.5px] font-bold uppercase text-white/55 tracking-wider">
                      Plate
                    </span>
                    <input
                      type="text"
                      maxLength={8}
                      value={driverPlateText}
                      aria-label="License plate text"
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const clean = e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 8);
                        onUpdatePlateText?.(clean || 'SAM');
                      }}
                      className="w-[82px] px-2 py-1 rounded-md bg-white/12 border border-white/30 focus:border-[#f97316] outline-none font-mono font-black text-[10px] tracking-[0.14em] text-white uppercase text-center"
                      placeholder="SAM"
                    />
                  </div>
                  {PLATE_STYLE_OPTIONS.map((ps) => {
                    const owned = isOwnedCustomOption('plate', ps.id);
                    const price = getCustomizeOptionPrice('plate', ps.id);
                    const selected = previewPers.plateStyle === ps.id;
                    return (
                      <button
                        key={ps.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => patchPersonalizationPreview({ plateStyle: ps.id })}
                        style={{ touchAction: 'manipulation' }}
                        title={`${ps.name}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 px-3 rounded-xl text-[9.5px] font-bold uppercase border whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                          selected
                            ? owned
                              ? 'bg-white text-black border-white'
                              : 'bg-[#f97316]/25 text-white border-[#fb923c]'
                            : 'bg-white/[0.05] text-white/80 border-white/14 hover:border-white/32'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/50 shrink-0"
                          style={{ backgroundColor: ps.accentHex }}
                        />
                        <span className="whitespace-nowrap">{ps.label}</span>
                        {owned ? (
                          selected && (
                            <span className="text-[8px] font-black text-emerald-700 leading-none">
                              ✓
                            </span>
                          )
                        ) : (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {/* WING: single clean row */}
              {customizeSubTab === 'spoiler' && (
                <div className="flex items-center gap-2 w-max pr-5">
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
                        className={`h-9 px-3 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
                          isSelected
                            ? isOwned
                              ? 'bg-white/18 border-white'
                              : 'bg-[#f97316]/25 border-[#fb923c]'
                            : 'bg-white/[0.04] border-white/14 hover:border-white/32'
                        }`}
                      >
                        {isOwned && (
                          <span className="text-[9.5px] font-black text-emerald-300 leading-none">
                            ✓
                          </span>
                        )}
                        <span className="text-[10px] font-bold text-white whitespace-nowrap">
                          {sp.name}
                        </span>
                        {isOwned ? (
                          isSelected && (
                            <span className="text-[8px] font-bold tracking-[0.06em] text-emerald-300 uppercase whitespace-nowrap">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[9px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {sp.cost.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {/* NITRO: single clean row */}
              {customizeSubTab === 'nitro' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {NITRO_FLAME_OPTIONS.map((nf) => {
                    const owned = isOwnedCustomOption('nitro', nf.id);
                    const price = getCustomizeOptionPrice('nitro', nf.id);
                    const selected = previewPers.nitroFlameColor === nf.id;
                    return (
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
                        style={{ touchAction: 'manipulation' }}
                        title={`${nf.label}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 min-w-[84px] px-3 rounded-xl border flex items-center justify-center gap-1.5 text-[9.5px] font-bold uppercase cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          selected
                            ? owned
                              ? 'bg-white/18 border-white text-white'
                              : 'bg-[#f97316]/25 border-[#fb923c] text-white'
                            : 'bg-white/[0.05] border-white/14 text-white/80 hover:border-white/32'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/60 shrink-0"
                          style={{ backgroundColor: NITRO_FLAME_PRESETS[nf.id].swatch }}
                        />
                        <span className="whitespace-nowrap">{nf.label}</span>
                        {owned ? (
                          selected && (
                            <span className="text-[8px] font-bold text-emerald-300 uppercase whitespace-nowrap">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}

              {/* GLOW: single clean row (migrated from Driver Profile) */}
              {customizeSubTab === 'glow' && (
                <div className="flex items-center gap-2 w-max pr-5">
                  {UNDERBODY_NEONS.map((glow) => {
                    const owned = isOwnedCustomOption('underbody', glow.id);
                    const price = getCustomizeOptionPrice('underbody', glow.id);
                    const selected = previewUnderbodyId === glow.id;
                    return (
                      <button
                        key={glow.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => handlePreviewUnderbodyGlow(glow.id)}
                        style={{ touchAction: 'manipulation' }}
                        title={`${glow.name}${owned ? ' · Owned' : ` · ${price.toLocaleString()} coins`}`}
                        className={`h-9 px-3 rounded-xl border flex items-center gap-1.5 text-[9.5px] font-bold uppercase cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          selected
                            ? owned
                              ? 'bg-white/18 border-white text-white'
                              : 'bg-[#f97316]/25 border-[#fb923c] text-white'
                            : 'bg-white/[0.05] border-white/14 text-white/80 hover:border-white/32'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/60 shrink-0"
                          style={{
                            backgroundColor: glow.hex,
                            boxShadow: glow.id === 'none' ? 'none' : `0 0 8px ${glow.hex}`,
                          }}
                        />
                        <span className="whitespace-nowrap">{glow.name}</span>
                        {owned ? (
                          selected && (
                            <span className="text-[8px] font-bold text-emerald-300 uppercase whitespace-nowrap">
                              Owned
                            </span>
                          )
                        ) : (
                          <span className="text-[8.5px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {price.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="shrink-0 w-1" aria-hidden="true" />
                </div>
              )}
            </div>

            {/* Pinned right action area: Preview-Only lock indicator, BUY pill for unowned parts/options, APPLY for unsaved owned changes, or EQUIPPED */}
            {!isUnlocked ? (
              <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                <div className="h-9 px-3 rounded-xl bg-white/8 border border-white/18 text-[9.5px] font-['Orbitron'] font-bold tracking-[0.06em] uppercase text-white/75 whitespace-nowrap shrink-0 flex items-center gap-1.5">
                  {renderLockIcon('w-3 h-3 shrink-0 text-amber-300')}
                  <span>Locked</span>
                </div>
              </div>
            ) : pendingBuyItem ? (
              <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                <button
                  type="button"
                  aria-disabled={coins < pendingBuyItem.cost}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    if (pendingBuyItem.kind === 'option') {
                      handleBuyCustomizeOptionPreview(
                        pendingBuyItem.category,
                        pendingBuyItem.id,
                        pendingBuyItem.name,
                        pendingBuyItem.subtitle,
                        pendingBuyItem.accentHex
                      );
                    } else {
                      handleBuyActivePreviewItem(
                        pendingBuyItem.category,
                        pendingBuyItem.id,
                        pendingBuyItem.name
                      );
                    }
                  }}
                  style={{ touchAction: 'manipulation' }}
                  className={`h-9 min-w-[84px] px-3 rounded-xl text-[10px] font-bold border transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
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
            ) : hasUnsavedPersonalization && !hasAnyUnownedPreview ? (
              <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={handleApplyPersonalization}
                  style={{ touchAction: 'manipulation' }}
                  className="h-9 min-w-[74px] px-3 rounded-xl text-[10px] font-['Orbitron'] font-bold tracking-[0.08em] uppercase bg-emerald-400 hover:bg-emerald-300 border border-emerald-200 text-slate-950 transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                >
                  APPLY
                </button>
              </div>
            ) : (
              !hasAnyUnownedPreview && (
                <div className="shrink-0 pl-2 border-l border-white/15 flex items-center">
                  <div className="h-8 px-2.5 rounded-xl bg-emerald-400/12 border border-emerald-300/35 text-[8.5px] font-['Orbitron'] font-bold tracking-[0.08em] uppercase text-emerald-200 whitespace-nowrap shrink-0 flex items-center gap-1">
                    <span>✓</span>
                    <span>Equipped</span>
                  </div>
                </div>
              )
            )}
          </section>
        )}

        {/* OWNED STUDIO SHOWCASE — Bottom 16-Car Filter/Sort Strip (Default LOW -> HIGH) */}
        {!isFocusMode && (
          <GarageOwnedBottomStrip
            activeKit={activeKit}
            unlockedKits={unlockedKits}
            equippedKitId={normalizeCarId(equippedKitId)}
            carUpgradesMap={carUpgradesMap}
            onSelectCar={(kit) => handleCarSelect(kit)}
          />
        )}

        {/* LOW-PROFILE MAIN GARAGE DOCK — locked cars show ONLY the clean UNLOCK button (zero clutter!) */}
        {!isFocusMode && (
          <footer className="pointer-events-auto mx-auto flex items-center justify-center gap-1.5 sm:gap-2 p-1 rounded-full bg-[#09090b]/84 border border-white/15 shadow-2xl w-fit max-w-full z-20">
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
