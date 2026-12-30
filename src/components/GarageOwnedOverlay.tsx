import React, { useEffect, useMemo, useState } from 'react';
import {
  BODY_KITS,
  BodyKitId,
  BodyKitSpec,
  CarUpgradeLevels,
  DEFAULT_CAR_UPGRADES,
  calculateCarPR,
} from '../types/game';
import { getCarRank } from '../data/carRanks';
import { CarRankBadge } from './CarRankBadge';
import {
  getCachedCarThumbnail,
  requestCarThumbnails,
  subscribeCarThumbnails,
} from '../rendering/carThumbnailCache';

export type GarageFilterMode = 'all' | 'owned' | 'locked';
export type GarageSortMode = 'low_high' | 'high_low' | 'price' | 'name';

const SORT_LABELS: Record<GarageSortMode, string> = {
  low_high: 'LOW→HIGH',
  high_low: 'HIGH→LOW',
  price: 'PRICE',
  name: 'NAME',
};

interface GarageOwnedStageOverlayProps {
  activeKit: BodyKitSpec;
  activePr: number;
  activeStats: {
    speed: number;
    acceleration: number;
    handling: number;
    drift: number;
  };
  isUnlocked: boolean;
  isEquipped: boolean;
  isMaxUpgraded: boolean;
  onEquipCar: () => void;
  onUnlockCar: () => void;
  canAfford: boolean;
}

/**
 * Sharp, de-bubbled right-side Spec Card (<=134px tall) matching 1798607771428.png.
 * Fits cleanly inside 800×360 landscape phones with zero overlap over OWNER or bottom dock.
 */
export const GarageOwnedStageOverlay: React.FC<GarageOwnedStageOverlayProps> = ({
  activeKit,
  activePr,
  activeStats,
  isUnlocked,
  isEquipped,
  isMaxUpgraded,
  onEquipCar,
  onUnlockCar,
  canAfford,
}) => {
  const estTopSpeedKmh = Math.round(215 + activeStats.speed * 1.65);
  const estZeroHundred = Math.max(1.9, 6.2 - activeStats.acceleration * 0.036).toFixed(1);
  const driftBiasPct = Math.round(
    Math.min(92, Math.max(10, 50 + (activeStats.drift - activeStats.handling) * 4.5))
  );

  return (
    <div className="pointer-events-none relative w-full h-full flex items-start justify-end px-2 sm:px-3.5 pt-1">
      <aside
        aria-label="Vehicle Specs"
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto relative z-20 w-[150px] sm:w-[174px] rounded-[5px] bg-[#0A0D12]/90 border border-[#E2E8F0]/22 shadow-2xl overflow-hidden text-[#FFFFFF] shrink-0"
      >
        <div className="px-2 py-1 bg-[#141923]/80 border-b border-[#E2E8F0]/14">
          <div className="flex items-center justify-between gap-1">
            <CarRankBadge pr={activePr} showStars={false} size="xs" />
            <span className="font-['Orbitron'] font-extrabold text-[8px] text-[#E2E8F0] tabular-nums">
              PR {activePr}
              {isMaxUpgraded ? ' MAX' : ''}
            </span>
          </div>
          <div className="font-['Orbitron'] italic font-black text-[9.5px] sm:text-[10.5px] uppercase tracking-[0.02em] text-[#FFFFFF] leading-tight truncate mt-[2px]">
            {activeKit.name}
          </div>
        </div>

        <div className="px-2 py-[3px] border-b border-[#E2E8F0]/10">
          <div className="flex items-center justify-between text-[6px] font-bold uppercase tracking-[0.07em] text-[#E2E8F0]/60 mb-[2px]">
            <span>Grip</span>
            <span className="text-[#FF6B00] font-mono tabular-nums">{driftBiasPct}% DRF</span>
            <span>Drift</span>
          </div>
          <div className="relative h-[3px] bg-[#E2E8F0]/16 overflow-hidden">
            <div
              className="absolute top-0 bottom-0 left-0 bg-[#FF6B00]"
              style={{ width: `${driftBiasPct}%` }}
            />
          </div>
        </div>

        <div className="px-2 py-[3px] flex flex-col gap-[3px]">
          <div className="grid grid-cols-2 gap-1 text-[7px] leading-none">
            <div className="flex flex-col">
              <span className="uppercase text-[#E2E8F0]/55 font-semibold text-[5.5px]">Speed</span>
              <span className="font-['Orbitron'] font-bold text-[#FFFFFF] tabular-nums">
                {estTopSpeedKmh} km/h
              </span>
            </div>
            <div className="flex flex-col items-end">
              <span className="uppercase text-[#E2E8F0]/55 font-semibold text-[5.5px]">0–100</span>
              <span className="font-['Orbitron'] font-bold text-[#FFFFFF] tabular-nums">
                {estZeroHundred} s
              </span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-0.5 text-center">
            {[
              { k: 'SPD', v: activeStats.speed },
              { k: 'ACC', v: activeStats.acceleration },
              { k: 'GRP', v: activeStats.handling },
              { k: 'DRF', v: activeStats.drift },
            ].map((s) => (
              <div key={s.k} className="rounded-[2px] bg-[#141923] border border-[#E2E8F0]/10 py-[1.5px]">
                <div className="text-[5px] text-[#E2E8F0]/50 font-bold leading-none">{s.k}</div>
                <div className="text-[7px] font-['Orbitron'] font-bold text-[#FFFFFF] tabular-nums leading-tight">
                  {s.v}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="px-2 pb-1 pt-[2px]">
          {!isUnlocked ? (
            <button
              type="button"
              onClick={onUnlockCar}
              style={{ touchAction: 'manipulation' }}
              className={`w-full h-5 rounded-[3px] font-['Orbitron'] font-black text-[7.5px] uppercase tracking-[0.04em] cursor-pointer transition-all active:scale-95 ${
                canAfford
                  ? 'bg-[#FF6B00] hover:brightness-110 text-[#FFFFFF]'
                  : 'bg-[#141923] text-[#E2E8F0]/75 border border-[#E2E8F0]/22'
              }`}
            >
              Unlock · ${activeKit.unlockCost.toLocaleString()}
            </button>
          ) : isEquipped ? (
            <div className="w-full h-5 rounded-[3px] bg-[#141923] border border-[#FF6B00]/75 text-[#FF6B00] font-['Orbitron'] font-bold text-[7px] uppercase tracking-[0.07em] flex items-center justify-center">
              ✓ Equipped
            </div>
          ) : (
            <button
              type="button"
              onClick={onEquipCar}
              style={{ touchAction: 'manipulation' }}
              className="w-full h-5 rounded-[3px] bg-[#FFFFFF] hover:bg-[#E2E8F0] text-[#0A0D12] font-['Orbitron'] font-black text-[7.5px] uppercase tracking-[0.04em] cursor-pointer transition-all active:scale-95"
            >
              Equip
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};

interface GarageOwnedBottomStripProps {
  activeKit: BodyKitSpec;
  unlockedKits: BodyKitId[];
  equippedKitId: BodyKitId;
  carUpgradesMap: Partial<Record<BodyKitId, CarUpgradeLevels>>;
  onSelectCar: (kit: BodyKitSpec) => void;
  rightActions?: React.ReactNode;
}

/**
 * Sharp, de-bubbled 2-row Garage carousel dock with lazy 320×160 WebP 3D car thumbnails!
 * Row 1: ALL/OWNED/LOCKED + SORT (left) | UPGRADES / CUSTOMIZE / RACE → (right)
 * Row 2: Sharp horizontal car cards with real offscreen WebGL 3D vehicle snapshots
 */
export const GarageOwnedBottomStrip: React.FC<GarageOwnedBottomStripProps> = ({
  activeKit,
  unlockedKits,
  equippedKitId,
  carUpgradesMap,
  onSelectCar,
  rightActions,
}) => {
  const [filter, setFilter] = useState<GarageFilterMode>('all');
  const [sort, setSort] = useState<GarageSortMode>('low_high');
  const [thumbs, setThumbs] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const kit of BODY_KITS) {
      const hit = getCachedCarThumbnail(kit.id);
      if (hit) initial[kit.id] = hit;
    }
    return initial;
  });

  useEffect(() => {
    const unsub = subscribeCarThumbnails((carId, url) => {
      setThumbs((prev) => (prev[carId] === url ? prev : { ...prev, [carId]: url }));
    });
    requestCarThumbnails(
      BODY_KITS.map((k) => k.id),
      activeKit.id
    );
    return unsub;
  }, [activeKit.id]);

  const entries = useMemo(() => {
    return BODY_KITS.map((kit) => {
      const upgrades = carUpgradesMap[kit.id] || DEFAULT_CAR_UPGRADES;
      const pr = calculateCarPR(kit, upgrades);
      const owned = unlockedKits.includes(kit.id);
      const rank = getCarRank(pr);
      return { kit, pr, owned, rank };
    });
  }, [carUpgradesMap, unlockedKits]);

  const ownedCount = useMemo(() => entries.filter((e) => e.owned).length, [entries]);
  const lockedCount = entries.length - ownedCount;

  const filtered = useMemo(() => {
    let list = entries;
    if (filter === 'owned') list = entries.filter((e) => e.owned);
    else if (filter === 'locked') list = entries.filter((e) => !e.owned);

    const sorted = [...list];
    if (sort === 'low_high') sorted.sort((a, b) => a.pr - b.pr);
    else if (sort === 'high_low') sorted.sort((a, b) => b.pr - a.pr);
    else if (sort === 'price') sorted.sort((a, b) => a.kit.unlockCost - b.kit.unlockCost);
    else sorted.sort((a, b) => a.kit.name.localeCompare(b.kit.name));
    return sorted;
  }, [entries, filter, sort]);

  const cycleSort = () => {
    window.__theRaceEngine?.playUiClick?.('click');
    setSort((prev) =>
      prev === 'low_high'
        ? 'high_low'
        : prev === 'high_low'
          ? 'price'
          : prev === 'price'
            ? 'name'
            : 'low_high'
    );
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto w-full flex flex-col gap-1 px-1.5 sm:px-2.5 pb-1 z-20"
    >
      {/* Unified Sharp Control Row */}
      <div className="flex items-center justify-between gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center gap-0.5 bg-[#0A0D12]/92 p-0.5 rounded-[4px] border border-[#E2E8F0]/18">
            {(
              [
                { id: 'all' as const, label: `All (${entries.length})` },
                { id: 'owned' as const, label: `Owned (${ownedCount})` },
                { id: 'locked' as const, label: `Locked (${lockedCount})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                style={{ touchAction: 'manipulation' }}
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setFilter(t.id);
                }}
                className={`px-1.5 sm:px-2 py-[3px] rounded-[2px] text-[7.5px] sm:text-[8px] font-['Orbitron'] font-bold uppercase tracking-[0.04em] cursor-pointer whitespace-nowrap transition-colors ${
                  filter === t.id
                    ? 'bg-[#FF6B00] text-[#FFFFFF]'
                    : 'text-[#E2E8F0]/75 hover:text-[#FFFFFF]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            style={{ touchAction: 'manipulation' }}
            onClick={cycleSort}
            className="px-2 py-[3px] rounded-[4px] bg-[#0A0D12]/92 border border-[#E2E8F0]/18 text-[7.5px] sm:text-[8px] font-['Orbitron'] font-bold uppercase tracking-[0.05em] text-[#E2E8F0] hover:text-[#FFFFFF] cursor-pointer whitespace-nowrap"
          >
            Sort: <span className="text-[#FF6B00]">{SORT_LABELS[sort]}</span>
          </button>
        </div>

        {rightActions && <div className="flex items-center gap-1 shrink-0">{rightActions}</div>}
      </div>

      {/* Sharp 16-car carousel with lazy 320×160 WebP 3D thumbnails */}
      <div
        className="flex items-stretch gap-1.5 overflow-x-auto pb-0.5"
        style={{ touchAction: 'pan-x', scrollbarWidth: 'none' }}
      >
        {filtered.map(({ kit, pr, owned, rank }) => {
          const isSelected = kit.id === activeKit.id;
          const isEq = kit.id === equippedKitId;
          const thumbUrl = thumbs[kit.id] || null;
          return (
            <button
              key={kit.id}
              type="button"
              style={{ touchAction: 'manipulation' }}
              onClick={() => onSelectCar(kit)}
              className={`relative shrink-0 w-[124px] sm:w-[138px] h-[64px] text-left rounded-[4px] border transition-all cursor-pointer overflow-hidden bg-[#0A0D12] ${
                isSelected
                  ? 'border-[#FF6B00] shadow-[0_0_0_1px_#FF6B00,0_4px_14px_rgba(255,107,0,0.3)]'
                  : 'border-[#E2E8F0]/18 hover:border-[#E2E8F0]/55'
              }`}
            >
              {/* 3D Car Thumbnail Background (or subtle matching studio gradient until rendered) */}
              {thumbUrl ? (
                <img
                  src={thumbUrl}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `radial-gradient(ellipse at 65% 45%, ${kit.primaryColor}33 0%, #141923 58%, #0A0D12 100%)`,
                  }}
                />
              )}

              {/* Legibility scrim so rank/name/status stay razor-sharp over every thumbnail */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(10,13,18,0.68) 0%, rgba(10,13,18,0.08) 42%, rgba(10,13,18,0.88) 100%)',
                }}
              />

              {/* Top Accent Line */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 right-0 h-[2px]"
                style={{
                  background: isSelected ? '#FF6B00' : rank.accent,
                  opacity: isSelected ? 1 : 0.8,
                }}
              />

              <div className="relative z-10 h-full flex flex-col justify-between p-1.5">
                <div className="flex items-center justify-between gap-1">
                  <CarRankBadge pr={pr} showStars={false} size="xs" />
                  <span className="text-[7px] font-mono font-bold text-[#FFFFFF]/90 tabular-nums drop-shadow">
                    {pr}
                  </span>
                </div>

                <div>
                  <div className="font-['Orbitron'] italic font-black text-[7.5px] sm:text-[8.2px] tracking-[-0.01em] uppercase text-[#FFFFFF] whitespace-nowrap truncate leading-tight drop-shadow">
                    {kit.name}
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-[1px]">
                    {owned ? (
                      <span
                        className={`text-[6.2px] font-bold uppercase tracking-[0.06em] ${
                          isEq ? 'text-[#FF6B00]' : 'text-[#E2E8F0]/90'
                        }`}
                      >
                        {isEq ? 'EQUIPPED' : 'OWNED'}
                      </span>
                    ) : (
                      <span className="text-[6.5px] font-mono font-bold text-emerald-400 tabular-nums">
                        ${kit.unlockCost.toLocaleString()}
                      </span>
                    )}
                    <span className="text-[5.8px] text-[#E2E8F0]/55 font-mono uppercase">
                      {kit.modelFile.endsWith('.car') ? 'GT' : 'SC'}
                    </span>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface GarageOwnedOverlayProps extends GarageOwnedStageOverlayProps {
  unlockedKits: BodyKitId[];
  equippedKitId: BodyKitId;
  carUpgradesMap: Partial<Record<BodyKitId, CarUpgradeLevels>>;
  onSelectCar: (kit: BodyKitSpec) => void;
  rightActions?: React.ReactNode;
}

export const GarageOwnedOverlay: React.FC<GarageOwnedOverlayProps> = (props) => (
  <>
    <GarageOwnedStageOverlay
      activeKit={props.activeKit}
      activePr={props.activePr}
      activeStats={props.activeStats}
      isUnlocked={props.isUnlocked}
      isEquipped={props.isEquipped}
      isMaxUpgraded={props.isMaxUpgraded}
      onEquipCar={props.onEquipCar}
      onUnlockCar={props.onUnlockCar}
      canAfford={props.canAfford}
    />
    <GarageOwnedBottomStrip
      activeKit={props.activeKit}
      unlockedKits={props.unlockedKits}
      equippedKitId={props.equippedKitId}
      carUpgradesMap={props.carUpgradesMap}
      onSelectCar={props.onSelectCar}
      rightActions={props.rightActions}
    />
  </>
);
