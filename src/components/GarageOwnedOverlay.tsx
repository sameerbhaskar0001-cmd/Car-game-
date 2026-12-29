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
 * Upper showcase layer rendered INSIDE the flex-1 middle stage (strictly ABOVE the bottom strip!).
 * Guarantees ZERO vertical collision with SORT/cards on any phone viewport (including 800x360).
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
    <div className="pointer-events-none relative w-full h-full flex items-start justify-end px-2.5 sm:px-4 pt-1 sm:pt-2">
      {/* GIANT "OWNED" / "LOCKED" STUDIO WATERMARK — crisp white over dark studio above car roofline */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[9.5%] sm:top-[11%] z-[1] flex items-center justify-center overflow-hidden select-none"
      >
        <span
          className="font-['Orbitron'] italic font-black uppercase tracking-[0.06em] leading-none"
          style={{
            fontSize: 'clamp(44px, 10.5vw, 136px)',
            color: isUnlocked ? 'rgba(255,255,255,0.92)' : 'rgba(251,146,60,0.65)',
            opacity: isUnlocked ? 0.34 : 0.28,
            textShadow: isUnlocked
              ? '0 0 38px rgba(255,255,255,0.28)'
              : '0 0 38px rgba(249,115,22,0.24)',
          }}
        >
          {isUnlocked ? 'OWNED' : 'LOCKED'}
        </span>
      </div>

      {/* COMPACT RIGHT-SIDE SPEC CARD — flows strictly inside flex-1 upper stage (<=140px tall) */}
      <aside
        aria-label="Vehicle Specs"
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto relative z-20 w-[158px] sm:w-[184px] max-h-full rounded-xl bg-[#090c12]/90 border border-white/15 shadow-2xl overflow-hidden text-white shrink-0"
      >
        <div className="px-2 py-1 bg-gradient-to-b from-white/[0.08] to-transparent border-b border-white/10">
          <div className="flex items-center justify-between gap-1">
            <CarRankBadge pr={activePr} showStars={false} size="xs" />
            <span className="font-['Orbitron'] font-extrabold text-[8.5px] text-white/90 tabular-nums">
              PR {activePr}
              {isMaxUpgraded ? ' MAX' : ''}
            </span>
          </div>
          <div className="font-['Orbitron'] italic font-black text-[10px] sm:text-[11px] uppercase tracking-[0.03em] text-white leading-tight truncate mt-0.5">
            {activeKit.name}
          </div>
        </div>

        <div className="px-2 py-[3px] border-b border-white/10">
          <div className="flex items-center justify-between text-[6.5px] font-bold uppercase tracking-[0.08em] text-white/60 mb-[2px]">
            <span>Grip</span>
            <span className="text-[#fb923c] font-mono tabular-nums">{driftBiasPct}% DRF</span>
            <span>Drift</span>
          </div>
          <div className="relative h-1 rounded-full bg-white/14 overflow-hidden">
            <div
              className="absolute top-0 bottom-0 w-2 -ml-1 rounded-full bg-[#f97316] shadow-[0_0_6px_#f97316]"
              style={{ left: `${driftBiasPct}%` }}
            />
          </div>
        </div>

        <div className="px-2 py-[3px] flex flex-col gap-[3px]">
          <div className="grid grid-cols-2 gap-1 text-[7.5px] leading-none">
            <div className="flex flex-col">
              <span className="uppercase tracking-[0.05em] text-white/50 font-semibold text-[6px]">
                Top Speed
              </span>
              <span className="font-['Orbitron'] font-bold text-white tabular-nums mt-[1px]">
                {estTopSpeedKmh} km/h
              </span>
            </div>
            <div className="flex flex-col items-end">
              <span className="uppercase tracking-[0.05em] text-white/50 font-semibold text-[6px]">
                0–100
              </span>
              <span className="font-['Orbitron'] font-bold text-white tabular-nums mt-[1px]">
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
              <div key={s.k} className="rounded bg-white/[0.06] py-[2px]">
                <div className="text-[5.5px] text-white/45 font-bold leading-none">{s.k}</div>
                <div className="text-[7.5px] font-['Orbitron'] font-bold text-white tabular-nums leading-tight">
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
              className={`w-full h-5 rounded-md font-['Orbitron'] italic font-black text-[8px] uppercase tracking-[0.05em] cursor-pointer transition-all active:scale-95 ${
                canAfford
                  ? 'bg-[#f97316] hover:bg-[#fb923c] text-black'
                  : 'bg-white/10 text-white/65 border border-white/15'
              }`}
            >
              Unlock · {activeKit.unlockCost.toLocaleString()} C
            </button>
          ) : isEquipped ? (
            <div className="w-full h-5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-['Orbitron'] font-bold text-[7.5px] uppercase tracking-[0.08em] flex items-center justify-center">
              ✓ Equipped
            </div>
          ) : (
            <button
              type="button"
              onClick={onEquipCar}
              style={{ touchAction: 'manipulation' }}
              className="w-full h-5 rounded-md bg-white hover:bg-zinc-200 text-black font-['Orbitron'] italic font-black text-[8px] uppercase tracking-[0.05em] cursor-pointer transition-all active:scale-95"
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
}

/**
 * Bottom 16-car filter/sort bar + horizontal scrollable card strip (Default LOW -> HIGH).
 * Rendered inside the bottom shrink-0 flex zone directly above UPGRADES | CUSTOMIZE | RACE ->.
 */
export const GarageOwnedBottomStrip: React.FC<GarageOwnedBottomStripProps> = ({
  activeKit,
  unlockedKits,
  equippedKitId,
  carUpgradesMap,
  onSelectCar,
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
      className="pointer-events-auto w-full flex flex-col gap-1 px-1 sm:px-2 pb-1 z-20"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 bg-[#090c12]/88 p-0.5 rounded-lg border border-white/14">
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
              className={`px-2 py-0.5 rounded-md text-[8px] sm:text-[8.5px] font-['Orbitron'] font-bold uppercase tracking-[0.05em] cursor-pointer whitespace-nowrap transition-colors ${
                filter === t.id
                  ? 'bg-[#f97316] text-black'
                  : 'text-white/65 hover:text-white hover:bg-white/10'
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
          className="px-2 py-0.5 rounded-lg bg-[#090c12]/88 border border-white/14 text-[8px] sm:text-[8.5px] font-['Orbitron'] font-bold uppercase tracking-[0.06em] text-white/85 hover:text-white cursor-pointer whitespace-nowrap"
        >
          Sort: <span className="text-[#fb923c]">{SORT_LABELS[sort]}</span>
        </button>
      </div>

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
              className={`relative shrink-0 w-[118px] sm:w-[132px] text-left rounded-lg px-1.5 py-1 border transition-all cursor-pointer overflow-hidden ${
                isSelected
                  ? 'bg-[#161b26]/95 border-white shadow-[0_0_0_1px_#f97316,0_4px_14px_rgba(249,115,22,0.28)]'
                  : 'bg-[#090c12]/88 border-white/12 hover:border-white/38'
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2.5px]"
                style={{
                  background: isSelected
                    ? '#f97316'
                    : `linear-gradient(90deg, ${kit.primaryColor}, ${rank.accent})`,
                }}
              />
              <div className="flex items-center justify-between gap-1 pt-0.5">
                <CarRankBadge pr={pr} showStars={false} size="xs" />
                <span className="text-[7.5px] font-mono font-bold text-white/65 tabular-nums">
                  {pr}
                </span>
              </div>
              <div className="font-['Orbitron'] italic font-black text-[7.8px] sm:text-[8.5px] tracking-[-0.01em] uppercase text-white whitespace-nowrap truncate mt-0.5 leading-tight">
                {kit.name}
              </div>
              <div className="flex items-center justify-between gap-1 mt-0.5">
                {owned ? (
                  <span
                    className={`text-[6.8px] font-bold uppercase tracking-[0.06em] ${
                      isEq ? 'text-[#fb923c]' : 'text-emerald-400'
                    }`}
                  >
                    {isEq ? 'EQUIPPED' : 'OWNED'}
                  </span>
                ) : (
                  <span className="text-[6.8px] font-mono font-bold text-amber-300/90 tabular-nums">
                    C {kit.unlockCost.toLocaleString()}
                  </span>
                )}
                <span className="text-[6.5px] text-white/35 font-mono uppercase">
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
    />
  </>
);
