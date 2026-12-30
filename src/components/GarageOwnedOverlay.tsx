import React, { useMemo, useState } from 'react';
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
 * Ultra-compact right-side Spec Card (<=134px tall) designed to fit cleanly inside 800×360
 * landscape phones with zero clipping and zero overlap over OWNER or bottom strips.
 * NOTE: HTML "OWNED"/"LOCKED" watermark stays removed so the real 3D "OWNER" sign shines.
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
        className="pointer-events-auto relative z-20 w-[148px] sm:w-[172px] rounded-xl bg-[#0A0D12]/88 border border-[#E2E8F0]/18 shadow-2xl overflow-hidden text-[#FFFFFF] shrink-0"
      >
        <div className="px-2 py-1 bg-[#141923]/75 border-b border-[#E2E8F0]/12">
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
          <div className="relative h-[3px] rounded-full bg-[#E2E8F0]/16 overflow-hidden">
            <div
              className="absolute top-0 bottom-0 left-0 rounded-full bg-[#FF6B00]"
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
              <div key={s.k} className="rounded bg-[#141923] border border-[#E2E8F0]/8 py-[1.5px]">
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
              className={`w-full h-5 rounded-md font-['Orbitron'] font-black text-[7.5px] uppercase tracking-[0.04em] cursor-pointer transition-all active:scale-95 ${
                canAfford
                  ? 'bg-[#FF6B00] hover:brightness-110 text-[#FFFFFF]'
                  : 'bg-[#141923] text-[#E2E8F0]/70 border border-[#E2E8F0]/18'
              }`}
            >
              Unlock · {activeKit.unlockCost.toLocaleString()} C
            </button>
          ) : isEquipped ? (
            <div className="w-full h-5 rounded-md bg-[#141923] border border-[#FF6B00]/65 text-[#FF6B00] font-['Orbitron'] font-bold text-[7px] uppercase tracking-[0.07em] flex items-center justify-center">
              ✓ Equipped
            </div>
          ) : (
            <button
              type="button"
              onClick={onEquipCar}
              style={{ touchAction: 'manipulation' }}
              className="w-full h-5 rounded-md bg-[#FFFFFF] hover:bg-[#E2E8F0] text-[#0A0D12] font-['Orbitron'] font-black text-[7.5px] uppercase tracking-[0.04em] cursor-pointer transition-all active:scale-95"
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
  /** Merged single-row action slot (UPGRADES | CUSTOMIZE | RACE →) eliminating the 3rd bottom bar! */
  rightActions?: React.ReactNode;
}

/**
 * Compact 2-row bottom Garage dock (eliminates the old 3-row stack, freeing +46px on 800×360!).
 * Row 1: ALL/OWNED/LOCKED + SORT (left) | UPGRADES / CUSTOMIZE / RACE → (right)
 * Row 2: Slim 16-car horizontal scrollable card strip (Default LOW → HIGH)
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
      {/* Unified Single Control Row: Filter + Sort (Left) | UPGRADES · CUSTOMIZE · RACE → (Right) */}
      <div className="flex items-center justify-between gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center gap-0.5 bg-[#0A0D12]/90 p-0.5 rounded-lg border border-[#E2E8F0]/16">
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
                className={`px-1.5 sm:px-2 py-[3px] rounded-md text-[7.5px] sm:text-[8px] font-['Orbitron'] font-bold uppercase tracking-[0.04em] cursor-pointer whitespace-nowrap transition-colors ${
                  filter === t.id
                    ? 'bg-[#FF6B00] text-[#FFFFFF]'
                    : 'text-[#E2E8F0]/70 hover:text-[#FFFFFF]'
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
            className="px-2 py-[3px] rounded-lg bg-[#0A0D12]/90 border border-[#E2E8F0]/16 text-[7.5px] sm:text-[8px] font-['Orbitron'] font-bold uppercase tracking-[0.05em] text-[#E2E8F0] hover:text-[#FFFFFF] cursor-pointer whitespace-nowrap"
          >
            Sort: <span className="text-[#FF6B00]">{SORT_LABELS[sort]}</span>
          </button>
        </div>

        {rightActions && <div className="flex items-center gap-1 shrink-0">{rightActions}</div>}
      </div>

      {/* Ultra-slim 16-car card strip with sculpted color accent header */}
      <div
        className="flex items-stretch gap-1.5 overflow-x-auto pb-0.5"
        style={{ touchAction: 'pan-x', scrollbarWidth: 'none' }}
      >
        {filtered.map(({ kit, pr, owned, rank }) => {
          const isSelected = kit.id === activeKit.id;
          const isEq = kit.id === equippedKitId;
          return (
            <button
              key={kit.id}
              type="button"
              style={{ touchAction: 'manipulation' }}
              onClick={() => onSelectCar(kit)}
              className={`relative shrink-0 w-[114px] sm:w-[128px] text-left rounded-lg px-2 py-1 border transition-all cursor-pointer overflow-hidden ${
                isSelected
                  ? 'bg-[#141923] border-[#FF6B00] shadow-[0_0_0_1px_#FF6B00]'
                  : 'bg-[#0A0D12]/88 border-[#E2E8F0]/14 hover:border-[#E2E8F0]/45'
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px]"
                style={{
                  background: isSelected
                    ? '#FF6B00'
                    : `linear-gradient(90deg, ${kit.primaryColor}, ${rank.accent})`,
                }}
              />
              <div className="flex items-center justify-between gap-1 pt-0.5">
                <CarRankBadge pr={pr} showStars={false} size="xs" />
                <span className="text-[7px] font-mono font-bold text-[#E2E8F0]/75 tabular-nums">
                  {pr}
                </span>
              </div>
              <div className="font-['Orbitron'] italic font-black text-[7.5px] sm:text-[8.2px] tracking-[-0.01em] uppercase text-[#FFFFFF] whitespace-nowrap truncate mt-[2px] leading-tight">
                {kit.name}
              </div>
              <div className="flex items-center justify-between gap-1 mt-[2px]">
                {owned ? (
                  <span
                    className={`text-[6.5px] font-bold uppercase tracking-[0.06em] ${
                      isEq ? 'text-[#FF6B00]' : 'text-[#E2E8F0]/75'
                    }`}
                  >
                    {isEq ? 'EQUIPPED' : 'OWNED'}
                  </span>
                ) : (
                  <span className="text-[6.5px] font-mono font-bold text-[#E2E8F0]/65 tabular-nums">
                    C {kit.unlockCost.toLocaleString()}
                  </span>
                )}
                <span className="text-[6px] text-[#E2E8F0]/35 font-mono uppercase">
                  {kit.modelFile.endsWith('.car') ? 'GT' : 'SC'}
                </span>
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
