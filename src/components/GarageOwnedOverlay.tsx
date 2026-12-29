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

type FilterMode = 'all' | 'owned' | 'locked';
type SortMode = 'rank' | 'price' | 'name';

interface GarageOwnedOverlayProps {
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
  unlockedKits: BodyKitId[];
  equippedKitId: BodyKitId;
  carUpgradesMap: Partial<Record<BodyKitId, CarUpgradeLevels>>;
  onSelectCar: (kit: BodyKitSpec) => void;
  onEquipCar: () => void;
  onUnlockCar: () => void;
  canAfford: boolean;
}

export const GarageOwnedOverlay: React.FC<GarageOwnedOverlayProps> = ({
  activeKit,
  activePr,
  activeStats,
  isUnlocked,
  isEquipped,
  isMaxUpgraded,
  unlockedKits,
  equippedKitId,
  carUpgradesMap,
  onSelectCar,
  onEquipCar,
  onUnlockCar,
  canAfford,
}) => {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [sort, setSort] = useState<SortMode>('rank');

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
    if (sort === 'rank') sorted.sort((a, b) => b.pr - a.pr);
    else if (sort === 'price') sorted.sort((a, b) => a.kit.unlockCost - b.kit.unlockCost);
    else sorted.sort((a, b) => a.kit.name.localeCompare(b.kit.name));
    return sorted;
  }, [entries, filter, sort]);

  // Estimate crisp real-world display figures from live stat values
  const estTopSpeedKmh = Math.round(215 + activeStats.speed * 1.65);
  const estZeroHundred = Math.max(1.9, 6.2 - activeStats.acceleration * 0.036).toFixed(1);
  const driftBiasPct = Math.round(
    Math.min(92, Math.max(10, 50 + (activeStats.drift - activeStats.handling) * 4.5))
  );

  const cycleSort = () => {
    window.__theRaceEngine?.playUiClick?.('click');
    setSort((prev) => (prev === 'rank' ? 'price' : prev === 'price' ? 'name' : 'rank'));
  };

  return (
    <>
      {/* GIANT DRAMATIC "OWNED" / "LOCKED" BACKDROP WATERMARK BEHIND HERO 3D CAR */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[14%] sm:top-[16%] z-[1] flex items-center justify-center overflow-hidden select-none"
      >
        <span
          className="font-['Orbitron'] italic font-black uppercase tracking-[0.06em] leading-none text-white"
          style={{
            fontSize: 'clamp(56px, 16vw, 185px)',
            opacity: isUnlocked ? 0.14 : 0.11,
            textShadow: isUnlocked
              ? '0 0 42px rgba(255,255,255,0.22)'
              : '0 0 42px rgba(249,115,22,0.22)',
          }}
        >
          {isUnlocked ? 'OWNED' : 'LOCKED'}
        </span>
      </div>

      {/* RIGHT-SIDE COMPACT SPEC CARD (NFS-inspired clean readout) */}
      <aside
        aria-label="Vehicle Specs"
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed right-2.5 sm:right-4 top-12 sm:top-14 z-20 w-[166px] sm:w-[196px] rounded-xl bg-[#090c12]/88 backdrop-blur-sm border border-white/14 shadow-2xl overflow-hidden text-white"
      >
        {/* Top car badge header */}
        <div className="px-2.5 py-2 bg-gradient-to-b from-white/[0.08] to-transparent border-b border-white/10">
          <div className="flex items-center justify-between gap-1">
            <CarRankBadge pr={activePr} showStars={false} size="xs" />
            <span className="font-['Orbitron'] font-extrabold text-[9.5px] text-white/90 tabular-nums">
              PR {activePr}
              {isMaxUpgraded ? ' MAX' : ''}
            </span>
          </div>
          <div className="font-['Orbitron'] italic font-black text-[11px] sm:text-xs uppercase tracking-[0.04em] text-white leading-tight truncate mt-1">
            {activeKit.name}
          </div>
          <div className="flex items-center justify-between gap-1 mt-0.5">
            <span className="text-[8px] font-semibold uppercase tracking-[0.08em] text-white/50 truncate">
              {activeKit.subtitle}
            </span>
            <CarRankBadge pr={activePr} showStars size="xs" className="hidden sm:inline-flex" />
          </div>
        </div>

        {/* Handling Grip <-> Drift Slider */}
        <div className="px-2.5 py-1.5 border-b border-white/10">
          <div className="flex items-center justify-between text-[7.5px] font-bold uppercase tracking-[0.1em] text-white/60 mb-1">
            <span>Grip</span>
            <span className="text-[#fb923c] font-mono tabular-nums">{driftBiasPct}% DRIFT</span>
            <span>Drift</span>
          </div>
          <div className="relative h-1.5 rounded-full bg-white/12 overflow-hidden">
            <div
              className="absolute top-0 bottom-0 w-2.5 -ml-1 rounded-full bg-[#f97316] shadow-[0_0_8px_#f97316]"
              style={{ left: `${driftBiasPct}%` }}
            />
          </div>
        </div>

        {/* Compact Key Stats */}
        <div className="px-2.5 py-1.5 flex flex-col gap-1">
          {[
            { label: 'Top Speed', val: `${estTopSpeedKmh} km/h` },
            { label: '0–100 km/h', val: `${estZeroHundred} s` },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between text-[8.5px]">
              <span className="uppercase tracking-[0.08em] text-white/55 font-semibold">
                {row.label}
              </span>
              <span className="font-['Orbitron'] font-bold text-white tabular-nums">
                {row.val}
              </span>
            </div>
          ))}

          <div className="grid grid-cols-4 gap-1 pt-0.5 text-center">
            {[
              { k: 'SPD', v: activeStats.speed },
              { k: 'ACC', v: activeStats.acceleration },
              { k: 'GRP', v: activeStats.handling },
              { k: 'DRF', v: activeStats.drift },
            ].map((s) => (
              <div key={s.k} className="rounded bg-white/[0.06] py-0.5">
                <div className="text-[6.5px] text-white/45 font-bold">{s.k}</div>
                <div className="text-[8.5px] font-['Orbitron'] font-bold text-white tabular-nums leading-tight">
                  {s.v}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Equip / Unlock Pill inside Spec Card */}
        <div className="px-2 pb-2">
          {!isUnlocked ? (
            <button
              type="button"
              onClick={onUnlockCar}
              style={{ touchAction: 'manipulation' }}
              className={`w-full h-7 rounded-lg font-['Orbitron'] italic font-black text-[9px] uppercase tracking-[0.08em] cursor-pointer transition-all active:scale-95 ${
                canAfford
                  ? 'bg-[#f97316] hover:bg-[#fb923c] text-black'
                  : 'bg-white/10 text-white/65 border border-white/15'
              }`}
            >
              Unlock · {activeKit.unlockCost.toLocaleString()} C
            </button>
          ) : isEquipped ? (
            <div className="w-full h-6 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-['Orbitron'] font-bold text-[8.5px] uppercase tracking-[0.12em] flex items-center justify-center">
              ✓ Equipped
            </div>
          ) : (
            <button
              type="button"
              onClick={onEquipCar}
              style={{ touchAction: 'manipulation' }}
              className="w-full h-7 rounded-lg bg-white hover:bg-zinc-200 text-black font-['Orbitron'] italic font-black text-[9px] uppercase tracking-[0.08em] cursor-pointer transition-all active:scale-95"
            >
              Equip Vehicle
            </button>
          )}
        </div>
      </aside>

      {/* BOTTOM FILTER / SORT BAR + HORIZONTAL 16-CAR CARD STRIP */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto w-full flex flex-col gap-1 px-2 sm:px-4 pb-1 z-20"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-[#090c12]/82 backdrop-blur-sm p-0.5 rounded-lg border border-white/14">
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
                className={`px-2 py-0.5 rounded-md text-[8.5px] font-['Orbitron'] font-bold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap transition-colors ${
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
            className="px-2 py-1 rounded-lg bg-[#090c12]/82 border border-white/14 text-[8.5px] font-['Orbitron'] font-bold uppercase tracking-[0.08em] text-white/80 hover:text-white cursor-pointer whitespace-nowrap"
          >
            Sort: <span className="text-[#fb923c]">{sort}</span>
          </button>
        </div>

        {/* Horizontal 16-Car Strip */}
        <div
          className="flex items-stretch gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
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
                className={`relative shrink-0 w-[112px] sm:w-[126px] text-left rounded-lg p-1.5 border transition-all cursor-pointer overflow-hidden ${
                  isSelected
                    ? 'bg-[#161b26]/95 border-white shadow-[0_0_0_1px_#f97316,0_6px_16px_rgba(249,115,22,0.28)]'
                    : 'bg-[#090c12]/84 border-white/12 hover:border-white/38'
                }`}
              >
                {/* Accent color top bar matching car paint */}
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
                  <span className="text-[8px] font-mono font-bold text-white/65 tabular-nums">
                    {pr}
                  </span>
                </div>
                <div className="font-['Orbitron'] italic font-black text-[9px] sm:text-[9.5px] uppercase text-white truncate mt-1 leading-tight">
                  {kit.name}
                </div>
                <div className="flex items-center justify-between gap-1 mt-1">
                  {owned ? (
                    <span
                      className={`text-[7.5px] font-bold uppercase tracking-[0.08em] ${
                        isEq ? 'text-[#fb923c]' : 'text-emerald-400'
                      }`}
                    >
                      {isEq ? 'EQUIPPED' : 'OWNED'}
                    </span>
                  ) : (
                    <span className="text-[7.5px] font-mono font-bold text-amber-300/90 tabular-nums">
                      C {kit.unlockCost.toLocaleString()}
                    </span>
                  )}
                  <span className="text-[7px] text-white/35 font-mono uppercase">
                    {kit.modelFile.endsWith('.car') ? 'GT' : 'SC'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
