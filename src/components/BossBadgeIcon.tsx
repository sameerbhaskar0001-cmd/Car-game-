import React from 'react';
import { BossBadgeStatus, RivalId } from '../types/game';

interface BossBadgeIconProps {
  rivalId: RivalId;
  state?: BossBadgeStatus;
  size?: number;
  glow?: boolean;
  className?: string;
}

const BADGE_GLOW_SHADOW: Record<RivalId, string> = {
  bot_goku: 'drop-shadow(0 0 8px rgba(250, 204, 21, 0.72))',
  bot_ghost: 'drop-shadow(0 0 8px rgba(20, 184, 166, 0.72))',
  bot_erwin: 'drop-shadow(0 0 8px rgba(16, 185, 129, 0.72))',
  bot_kira: 'drop-shadow(0 0 8px rgba(6, 182, 212, 0.78))',
  bot_daddy: 'drop-shadow(0 0 8px rgba(147, 51, 234, 0.76))',
};

/**
 * Five high-contrast custom vector Rival Boss Emblem Badges mapped directly to
 * GOKU, GHOST, ERWIN, KIRA, and DADDY.
 * Supports unlocked (vivid), locked (silhouette), and reclaimed (cracked/revoked) states.
 */
export const BossBadgeIcon: React.FC<BossBadgeIconProps> = ({
  rivalId,
  state = 'unlocked',
  size = 36,
  glow = false,
  className = '',
}) => {
  const isLocked = state === 'locked';
  const isReclaimed = state === 'reclaimed';

  const filterStyle = isLocked
    ? 'grayscale(1) brightness(0.45) contrast(1.1)'
    : isReclaimed
      ? 'grayscale(0.75) brightness(0.62) contrast(1.15)'
      : glow
        ? BADGE_GLOW_SHADOW[rivalId]
        : undefined;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={filterStyle ? { filter: filterStyle } : undefined}
    >
      {/* 1. GOKU — Saiyan Ki Crest (Electric Gold & Crimson) */}
      {rivalId === 'bot_goku' && (
        <g>
          {/* Spiked Golden Ki Aura Shield */}
          <path
            d="M24 3L29.5 11.5L39 8.5L36.5 18.5L45 24L36.5 29.5L39 39.5L29.5 36.5L24 45L18.5 36.5L9 39.5L11.5 29.5L3 24L11.5 18.5L9 8.5L18.5 11.5L24 3Z"
            fill="#1C0B0B"
            stroke="#FACC15"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Inner Blazing Crimson Crest */}
          <path
            d="M24 9.5L33 19L29.5 34.5L24 39L18.5 34.5L15 19L24 9.5Z"
            fill="#DC2626"
            stroke="#FEF08A"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Electric Gold Core Flame */}
          <path
            d="M24 14L28.5 22L24 33L19.5 22L24 14Z"
            fill="#FACC15"
          />
          <path d="M24 17.5L26.2 22.4L24 28.5L21.8 22.4L24 17.5Z" fill="#FFFBEB" />
        </g>
      )}

      {/* 2. GHOST — Phantom Shadow Mask (Arctic White & Teal) */}
      {rivalId === 'bot_ghost' && (
        <g>
          {/* Obsidian & Teal Diamond Backing */}
          <path
            d="M24 3.5L42 15.5L38 35.5L24 44.5L10 35.5L6 15.5L24 3.5Z"
            fill="#0B191E"
            stroke="#14B8A6"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Arctic White Angular Phantom Mask */}
          <path
            d="M24 9.5L36 16.5L33.5 31L27 38.5L24 35.5L21 38.5L14.5 31L12 16.5L24 9.5Z"
            fill="#F8FAFC"
            stroke="#99F6E4"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Spectral Teal Slanted Eyes */}
          <path d="M15.5 21.5L22 24L17 26.2L15.5 21.5Z" fill="#0D9488" />
          <path d="M32.5 21.5L26 24L31 26.2L32.5 21.5Z" fill="#0D9488" />
          {/* Sharp Mask Center Seam & Fang Vent */}
          <path
            d="M24 12V28M20.5 31.5L24 29L27.5 31.5"
            stroke="#0F172A"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* 3. ERWIN — Commander Wings Emblem (Emerald & Silver) */}
      {rivalId === 'bot_erwin' && (
        <g>
          {/* Dark Tactical Crest Backing */}
          <path
            d="M24 4L41 11.5V27.5L24 44L7 27.5V11.5L24 4Z"
            fill="#071B15"
            stroke="#10B981"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          {/* Left Swept Silver Wing */}
          <path
            d="M22.5 24L10 13.5L12 20L15.5 21L11.5 25.5L17 26.5L14.5 31.5L22.5 29.5V24Z"
            fill="#E2E8F0"
            stroke="#CBD5E1"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          {/* Right Swept Emerald Wing */}
          <path
            d="M25.5 24L38 13.5L36 20L32.5 21L36.5 25.5L31 26.5L33.5 31.5L25.5 29.5V24Z"
            fill="#10B981"
            stroke="#6EE7B7"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          {/* Center Commander Chevron */}
          <path
            d="M24 11L28 19.5L24 37L20 19.5L24 11Z"
            fill="#F8FAFC"
            stroke="#059669"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* 4. KIRA — Kira Apex Crown (Electric Cyan & Obsidian) */}
      {rivalId === 'bot_kira' && (
        <g>
          {/* Sharp Obsidian Hex Crest */}
          <path
            d="M24 3.5L41.5 13.5V34.5L24 44.5L6.5 34.5V13.5L24 3.5Z"
            fill="#0F172A"
            stroke="#06B6D4"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Inner Carbon Edge */}
          <path
            d="M24 8.5L37 16V32L24 39.5L11 32V16L24 8.5Z"
            fill="#020617"
            stroke="#22D3EE"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          {/* Electric Cyan 3-Point Apex Crown */}
          <path
            d="M13 30L15.5 17.5L21 23L24 13.5L27 23L32.5 17.5L35 30H13Z"
            fill="#06B6D4"
            stroke="#CFFAFE"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {/* Crown Base Bar & Center Diamond */}
          <rect x="14.5" y="31.5" width="19" height="3.2" rx="1.2" fill="#67E8F9" />
          <path d="M24 18.5L26 23L24 27L22 23L24 18.5Z" fill="#0F172A" />
        </g>
      )}

      {/* 5. DADDY — Kingpin Heavy Crest (Royal Purple & Gold) */}
      {rivalId === 'bot_daddy' && (
        <g>
          {/* Heavy Forged Octagonal Royal Crest */}
          <path
            d="M15 4.5H33L43.5 15V33L33 43.5H15L4.5 33V15L15 4.5Z"
            fill="#2E1065"
            stroke="#F59E0B"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Royal Purple Inner Plate */}
          <path
            d="M17 9.5H31L38.5 17V31L31 38.5H17L9.5 31V17L17 9.5Z"
            fill="#9333EA"
            stroke="#FDE68A"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Forged Gold Heavy Crest Core & Twin Bars */}
          <path
            d="M16 18.5H32L29.5 29.5L24 34L18.5 29.5L16 18.5Z"
            fill="#F59E0B"
            stroke="#FEF3C7"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M20 22H28L26.8 27.2L24 29.5L21.2 27.2L20 22Z"
            fill="#3B0764"
          />
          <path d="M18 14H30" stroke="#FDE047" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}

      {/* RECLAIMED / REVOKED CRACK OVERLAY */}
      {isReclaimed && (
        <g>
          <path
            d="M9 10L20 21L17 26L28 31L39 39"
            stroke="#0F172A"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9 10L20 21L17 26L28 31L39 39"
            stroke="#F43F5E"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M20 21L26 17M28 31L24 36"
            stroke="#F43F5E"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      )}
    </svg>
  );
};
