/**
 * Chase Master 9-Tier Car Rank System (F -> SSS+).
 * Pure rank tiers, theme colors, and star counts mapped from live PR score.
 */
export type CarRankId = 'F' | 'E' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' | 'SSS+';

export interface CarRankSpec {
  id: CarRankId;
  minPr: number;
  stars: number;
  color: string;
  accent: string;
  bg: string;
  border: string;
  isRainbow?: boolean;
  sortOrder: number;
}

export const CAR_RANKS: CarRankSpec[] = [
  {
    id: 'F',
    minPr: 0,
    stars: 1,
    color: '#cbd5e1',
    accent: '#94a3b8',
    bg: 'rgba(100,116,139,0.22)',
    border: 'rgba(148,163,184,0.55)',
    sortOrder: 0,
  },
  {
    id: 'E',
    minPr: 165,
    stars: 2,
    color: '#4ade80',
    accent: '#22c55e',
    bg: 'rgba(34,197,94,0.20)',
    border: 'rgba(74,222,128,0.62)',
    sortOrder: 1,
  },
  {
    id: 'C',
    minPr: 205,
    stars: 3,
    color: '#67e8f9',
    accent: '#06b6d4',
    bg: 'rgba(6,182,212,0.20)',
    border: 'rgba(103,232,249,0.65)',
    sortOrder: 2,
  },
  {
    id: 'B',
    minPr: 258,
    stars: 4,
    color: '#60a5fa',
    accent: '#3b82f6',
    bg: 'rgba(59,130,246,0.22)',
    border: 'rgba(96,165,250,0.68)',
    sortOrder: 3,
  },
  {
    id: 'A',
    minPr: 325,
    stars: 5,
    color: '#c084fc',
    accent: '#a855f7',
    bg: 'rgba(168,85,247,0.22)',
    border: 'rgba(192,132,252,0.70)',
    sortOrder: 4,
  },
  {
    id: 'S',
    minPr: 390,
    stars: 6,
    color: '#fde047',
    accent: '#eab308',
    bg: 'rgba(234,179,8,0.22)',
    border: 'rgba(253,224,71,0.75)',
    sortOrder: 5,
  },
  {
    id: 'SS',
    minPr: 465,
    stars: 7,
    color: '#fb923c',
    accent: '#f97316',
    bg: 'rgba(249,115,22,0.24)',
    border: 'rgba(251,146,60,0.82)',
    sortOrder: 6,
  },
  {
    id: 'SSS',
    minPr: 512,
    stars: 8,
    color: '#f87171',
    accent: '#ef4444',
    bg: 'rgba(239,68,68,0.24)',
    border: 'rgba(248,113,113,0.84)',
    sortOrder: 7,
  },
  {
    id: 'SSS+',
    minPr: 555,
    stars: 9,
    color: '#ffffff',
    accent: '#f472b6',
    bg: 'linear-gradient(120deg, rgba(168,85,247,0.34), rgba(56,189,248,0.32), rgba(250,204,21,0.34), rgba(244,114,182,0.34))',
    border: 'rgba(255,255,255,0.88)',
    isRainbow: true,
    sortOrder: 8,
  },
];

export const RAINBOW_STAR_COLORS = [
  '#f472b6',
  '#fb923c',
  '#fde047',
  '#4ade80',
  '#38bdf8',
  '#60a5fa',
  '#a855f7',
  '#f43f5e',
  '#fef08a',
];

export function getCarRank(pr: number): CarRankSpec {
  const safePr = Number.isFinite(pr) ? pr : 0;
  let chosen = CAR_RANKS[0];
  for (let i = 0; i < CAR_RANKS.length; i++) {
    if (safePr >= CAR_RANKS[i].minPr) {
      chosen = CAR_RANKS[i];
    }
  }
  return chosen;
}
