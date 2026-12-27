import React, { useEffect, useState } from 'react';

interface MatchLoadingScreenProps {
  visible: boolean;
  trackName: string;
  modeLabel: string;
  carName: string;
  carTier: string;
  carPr: number;
  timeLabel?: string;
}

const MATCH_TIPS = [
  'Hold DRIFT while steering to swing the tail out — release to snap straight.',
  'Tap the flame-bolt Nitro icon once the ring glows cyan for an instant burst.',
  'Use BRK smoothly before tight hairpins to keep your apex speed clean.',
  'Switch between DAY, SUNSET, and NIGHT in the Lobby to preview car reflections.',
];

/**
 * Dedicated Pre-Match Telemetry Grid Loading Screen
 * Intentionally distinct from SplashScreen: dark carbon-grid layout, skewed ghost track typography,
 * vehicle telemetry chip, live engine phase status, and zero heavy backdrop-filter blur.
 */
export const MatchLoadingScreen: React.FC<MatchLoadingScreenProps> = ({
  visible,
  trackName,
  modeLabel,
  carName,
  carTier,
  carPr,
  timeLabel,
}) => {
  const [progress, setProgress] = useState(12);
  const [phaseText, setPhaseText] = useState('INITIALIZING GRID');
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    if (!visible) {
      setProgress(12);
      setPhaseText('INITIALIZING GRID');
      return;
    }

    setTipIndex(Math.floor(Math.random() * MATCH_TIPS.length));
    setProgress(16);
    setPhaseText('INITIALIZING GRID');

    const onPhase = (ev: Event) => {
      const detail = (ev as CustomEvent<{ progress?: number; phase?: string }>).detail;
      if (typeof detail?.progress === 'number') {
        setProgress((prev) => Math.max(prev, Math.min(100, detail.progress ?? prev)));
      }
      if (detail?.phase) {
        setPhaseText(detail.phase);
      }
    };

    const tick = window.setInterval(() => {
      setProgress((prev) => (prev < 86 ? Math.min(86, prev + 3.5) : prev));
    }, 120);

    window.addEventListener('cm-match-load-phase', onPhase as EventListener);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('cm-match-load-phase', onPhase as EventListener);
    };
  }, [visible]);

  if (!visible) return null;

  const pct = Math.round(Math.max(0, Math.min(100, progress)));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading ${trackName}`}
      className="fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden select-none text-white font-['Plus_Jakarta_Sans']"
      style={{
        backgroundColor: '#05080f',
        backgroundImage:
          'linear-gradient(135deg, rgba(249,115,22,0.12) 0%, rgba(5,8,15,0) 42%, rgba(56,189,248,0.10) 100%), repeating-linear-gradient(-45deg, rgba(255,255,255,0.022) 0px, rgba(255,255,255,0.022) 1px, transparent 1px, transparent 18px)',
        paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(1.5rem, env(safe-area-inset-right))',
      }}
    >
      {/* Subtle Horizontal Motorsport Telemetry Lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] bg-gradient-to-r from-transparent via-white/12 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-8 bottom-0 w-[1px] bg-gradient-to-b from-transparent via-[#f97316]/35 to-transparent"
      />

      {/* Top Row: Live Session Tag + Vehicle Spec Chip */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-[#f97316] animate-pulse" />
            <span className="font-['Orbitron'] font-bold text-[10px] tracking-[0.28em] text-[#f97316] uppercase">
              {modeLabel}
            </span>
            {timeLabel && (
              <span className="px-2 py-0.5 rounded-[3px] border border-white/18 bg-white/5 font-['Orbitron'] font-bold text-[9px] tracking-[0.18em] text-slate-300 uppercase">
                {timeLabel}
              </span>
            )}
          </div>
          <h2 className="font-['Orbitron'] italic font-black text-2xl sm:text-4xl tracking-[-0.02em] uppercase text-white leading-none">
            {trackName}
          </h2>
        </div>

        {/* Equipped Vehicle Chip */}
        <div className="flex flex-col items-end gap-1 shrink-0">
          <div className="flex items-center bg-[#0d1422] border border-white/20 rounded-[4px] overflow-hidden -skew-x-[12deg]">
            <span className="px-2 py-0.5 bg-[#38bdf8] text-[#05080f] font-['Orbitron'] font-black text-[10px] leading-none">
              {carTier}
            </span>
            <span className="px-2.5 py-0.5 text-white font-['Orbitron'] font-bold text-[10px] tabular-nums leading-none">
              PR {carPr}
            </span>
          </div>
          <span className="font-['Orbitron'] italic font-extrabold text-xs sm:text-sm tracking-wide text-slate-200 uppercase">
            {carName}
          </span>
        </div>
      </div>

      {/* Center: Oversized Ghost Watermark + Clean Driver Tip */}
      <div className="relative z-10 flex flex-col items-start justify-center my-auto">
        <div
          aria-hidden="true"
          className="font-['Orbitron'] italic font-black text-[11vw] sm:text-[6.5rem] leading-none tracking-[-0.04em] uppercase text-white/[0.04] whitespace-nowrap -skew-x-[8deg] pointer-events-none"
        >
          {trackName}
        </div>
        <div className="mt-2 flex items-center gap-2.5 max-w-xl">
          <span className="w-6 h-[2px] bg-[#38bdf8] shrink-0" />
          <p className="text-xs sm:text-sm text-slate-300/90 font-medium leading-snug">
            {MATCH_TIPS[tipIndex]}
          </p>
        </div>
      </div>

      {/* Bottom: Asymmetric Telemetry Loading Rail */}
      <div className="relative z-10 flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex gap-1" aria-hidden="true">
              <span className="w-1.5 h-3 bg-[#f97316] -skew-x-[20deg]" />
              <span className="w-1.5 h-3 bg-[#38bdf8] -skew-x-[20deg]" />
            </span>
            <span className="font-['Orbitron'] font-bold text-[11px] sm:text-xs tracking-[0.22em] text-slate-200 uppercase">
              {phaseText}
            </span>
          </div>
          <span className="font-['Orbitron'] italic font-black text-lg sm:text-2xl text-white tabular-nums leading-none">
            {pct}
            <span className="text-[#38bdf8] text-xs sm:text-sm ml-0.5">%</span>
          </span>
        </div>

        {/* Crisp Full-Width Progress Bar */}
        <div className="w-full h-1.5 bg-white/10 overflow-hidden rounded-full">
          <div
            className="h-full transition-[width] duration-150 ease-out rounded-full"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, #f97316 0%, #fbbf24 55%, #38bdf8 100%)',
              boxShadow: '0 0 12px rgba(56, 189, 248, 0.55)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
