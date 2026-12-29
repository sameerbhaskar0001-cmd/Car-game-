import React from 'react';
import { getCarRank, RAINBOW_STAR_COLORS } from '../data/carRanks';

interface CarRankBadgeProps {
  pr: number;
  showStars?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const CarRankBadge: React.FC<CarRankBadgeProps> = ({
  pr,
  showStars = false,
  size = 'sm',
  className = '',
}) => {
  const rank = getCarRank(pr);
  const padClass =
    size === 'xs'
      ? 'px-1.5 py-[1px] text-[8.5px] min-w-[20px]'
      : size === 'md'
        ? 'px-2.5 py-0.5 text-[11px] min-w-[30px]'
        : 'px-2 py-[2px] text-[9.5px] min-w-[24px]';

  const starPx = size === 'xs' ? 'text-[7px]' : size === 'md' ? 'text-[10px]' : 'text-[8px]';

  return (
    <span className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}>
      <span
        className={`inline-flex items-center justify-center rounded-[4px] -skew-x-[12deg] border font-['Orbitron'] italic font-black tracking-[0.04em] leading-none shadow-sm ${padClass}`}
        style={{
          background: rank.bg,
          borderColor: rank.border,
          color: rank.color,
          boxShadow: rank.isRainbow
            ? '0 0 10px rgba(244,114,182,0.5), 0 0 16px rgba(56,189,248,0.3)'
            : `0 0 8px ${rank.accent}44`,
        }}
      >
        <span className="skew-x-[12deg] whitespace-nowrap">{rank.id}</span>
      </span>

      {showStars && (
        <span className={`inline-flex items-center gap-[1px] leading-none ${starPx}`} aria-label={`${rank.stars} star rank`}>
          {Array.from({ length: rank.stars }).map((_, idx) => (
            <span
              key={idx}
              style={{
                color: rank.isRainbow
                  ? RAINBOW_STAR_COLORS[idx % RAINBOW_STAR_COLORS.length]
                  : rank.color,
                textShadow: rank.isRainbow
                  ? '0 0 4px rgba(255,255,255,0.45)'
                  : `0 0 4px ${rank.accent}66`,
              }}
            >
              ★
            </span>
          ))}
        </span>
      )}
    </span>
  );
};
