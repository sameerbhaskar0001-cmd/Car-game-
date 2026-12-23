import React, { useEffect, useRef, useState } from 'react';

export type UnlockRewardKind = 'car' | 'upgrade' | 'rim' | 'wing' | 'paint';

export interface UnlockRewardPayload {
  id: number;
  title: string;
  subtitle?: string;
  accentHex: string;
  swatchHex?: string;
  icon?: UnlockRewardKind;
  deltas?: string[];
  level?: number;
  tier?: 'D' | 'C' | 'B' | 'A' | 'S';
  pr?: number;
  finishLabel?: string;
}

interface UnlockRewardCardProps {
  reward: UnlockRewardPayload;
  onDismiss: () => void;
}

const TIER_GRADIENTS: Record<string, { bar: string; glow: string; label: string }> = {
  D: { bar: 'linear-gradient(135deg, #38bdf8, #0284c7)', glow: '#38bdf8', label: 'STREET SPEC' },
  C: { bar: 'linear-gradient(135deg, #34d399, #059669)', glow: '#34d399', label: 'SPORT TUNED' },
  B: { bar: 'linear-gradient(135deg, #a78bfa, #7c3aed)', glow: '#a78bfa', label: 'TRACK PRO' },
  A: { bar: 'linear-gradient(135deg, #fbbf24, #ea580c)', glow: '#fbbf24', label: 'APEX CLASS' },
  S: { bar: 'linear-gradient(135deg, #fb7185, #f59e0b, #fde047)', glow: '#fb7185', label: 'HYPER LEGEND' },
};

const BURST_RAYS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * 360 + (i % 2 === 0 ? 5 : -5);
  const dist = i % 3 === 0 ? 156 : i % 2 === 0 ? 132 : 114;
  const len = i % 3 === 0 ? 18 : 11;
  const isDiamond = i % 4 === 0;
  return { angle, dist, len, isDiamond, delay: (i % 5) * 28 };
});

function parseDeltaParts(raw: string): { value: string; label: string } {
  const trimmed = raw.trim();
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx > 0) {
    return {
      label: trimmed.slice(0, pipeIdx).trim(),
      value: trimmed.slice(pipeIdx + 1).trim(),
    };
  }
  const match = trimmed.match(/^([+\-]?\d+(?:\.\d+)?%?)\s+(.+)$/);
  if (match) {
    return { value: match[1], label: match[2] };
  }
  return { value: trimmed, label: '' };
}

function DynoGaugeSvg({
  accentHex,
  level,
  replayKey,
}: {
  accentHex: string;
  level: number;
  replayKey: number;
}) {
  const ratio = Math.min(1, Math.max(0.2, level / 5));
  const arcLen = 157; // half-circle r=50
  const dashOffset = arcLen * (1 - ratio);
  const targetDeg = -90 + ratio * 180;

  return (
    <div className="relative w-36 h-[86px] flex items-end justify-center">
      <svg
        key={replayKey}
        viewBox="0 0 130 78"
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`cmDynoGrad-${replayKey}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="55%" stopColor={accentHex} />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        {/* Background track */}
        <path
          d="M 15 68 A 50 50 0 0 1 115 68"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="7"
          strokeLinecap="round"
        />
        {/* Tick marks */}
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => {
          const rad = ((-180 + t * 22.5) * Math.PI) / 180;
          const x1 = 65 + Math.cos(rad) * 41;
          const y1 = 68 + Math.sin(rad) * 41;
          const x2 = 65 + Math.cos(rad) * 46;
          const y2 = 68 + Math.sin(rad) * 46;
          return (
            <line
              key={t}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={t >= 7 ? '#f87171' : 'rgba(255,255,255,0.45)'}
              strokeWidth={t % 2 === 0 ? '2' : '1.2'}
              strokeLinecap="round"
            />
          );
        })}
        {/* Sweeping live fill arc */}
        <path
          d="M 15 68 A 50 50 0 0 1 115 68"
          fill="none"
          stroke={`url(#cmDynoGrad-${replayKey})`}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          style={{
            ['--cm-dash-to' as string]: `${dashOffset}`,
            strokeDashoffset: arcLen,
            filter: `drop-shadow(0 0 6px ${accentHex}aa)`,
            animation: 'cmDynoArc 0.62s cubic-bezier(0.22, 1, 0.36, 1) 0.12s forwards',
          }}
        />
        {/* Animated needle */}
        <g
          style={{
            transformOrigin: '65px 68px',
            ['--cm-needle-to' as string]: `${targetDeg}deg`,
            transform: 'rotate(-90deg)',
            animation: 'cmDynoNeedle 0.72s cubic-bezier(0.34, 1.56, 0.64, 1) 0.12s forwards',
          }}
        >
          <polygon points="63.4,68 66.6,68 65,24" fill="#ffffff" />
          <polygon points="64.2,68 65.8,68 65,28" fill={accentHex} opacity="0.85" />
        </g>
        <circle cx="65" cy="68" r="6" fill="#0d111a" stroke="#ffffff" strokeWidth="2.2" />
      </svg>
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((pip) => {
          const active = pip <= level;
          const isNew = pip === level;
          return (
            <span
              key={pip}
              className="block h-1.5 rounded-[1px]"
              style={{
                width: isNew ? '14px' : '10px',
                backgroundColor: active ? accentHex : 'rgba(255,255,255,0.16)',
                boxShadow: active ? `0 0 8px ${accentHex}` : 'none',
                animation: isNew ? 'cmPipPop 0.36s cubic-bezier(0.34, 1.56, 0.64, 1) 0.45s both' : undefined,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function SpinningRimSvg({ accentHex, replayKey }: { accentHex: string; replayKey: number }) {
  return (
    <div className="relative w-20 h-20 flex items-center justify-center">
      <div
        className="absolute inset-0 rounded-full opacity-55"
        style={{
          background: `radial-gradient(circle, ${accentHex}55 0%, transparent 72%)`,
        }}
      />
      <svg
        key={replayKey}
        viewBox="0 0 96 96"
        className="w-20 h-20 relative z-10"
        style={{
          animation: 'cmRimSpinLock 0.85s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        aria-hidden="true"
      >
        {/* Tyre ring */}
        <circle cx="48" cy="48" r="41" fill="#0f1219" stroke="#2c3342" strokeWidth="6" />
        <circle cx="48" cy="48" r="33" fill="none" stroke={accentHex} strokeWidth="2.4" opacity="0.9" />
        {/* Brake rotor + caliper glimpse */}
        <circle cx="48" cy="48" r="24" fill="#1b2230" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
        <path d="M 65 34 A 21 21 0 0 1 65 62" fill="none" stroke="#f97316" strokeWidth="5.5" strokeLinecap="round" />
        {/* 5-twin metallic spokes */}
        {[0, 72, 144, 216, 288].map((deg) => (
          <g key={deg} transform={`rotate(${deg} 48 48)`}>
            <rect x="44.2" y="15" width="3.2" height="24" rx="1.4" fill="#e2e8f0" />
            <rect x="48.8" y="15" width="3.2" height="24" rx="1.4" fill="#94a3b8" />
          </g>
        ))}
        {/* Center lock nut */}
        <circle cx="48" cy="48" r="9.5" fill="#0b0f17" stroke="#f8fafc" strokeWidth="2" />
        <circle cx="48" cy="48" r="3.8" fill={accentHex} />
      </svg>
    </div>
  );
}

function AeroWingSvg({ accentHex, replayKey }: { accentHex: string; replayKey: number }) {
  return (
    <div className="relative w-32 h-[72px] flex items-center justify-center">
      <svg key={replayKey} viewBox="0 0 136 72" className="w-full h-full overflow-visible" aria-hidden="true">
        {/* Airflow streamlines */}
        <path
          d="M 6 24 C 36 22, 62 12, 128 18"
          fill="none"
          stroke={accentHex}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="120"
          style={{ animation: 'cmAeroFlow 0.72s ease-out 0.08s infinite' }}
          opacity="0.85"
        />
        <path
          d="M 10 42 C 42 38, 70 30, 128 34"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="120"
          style={{ animation: 'cmAeroFlow 0.78s ease-out 0.2s infinite' }}
          opacity="0.55"
        />
        {/* Carbon GT Wing Airfoil */}
        <path
          d="M 28 30 C 48 22, 86 24, 112 20 L 114 27 C 86 34, 46 34, 24 38 Z"
          fill="#e2e8f0"
          stroke={accentHex}
          strokeWidth="1.6"
        />
        {/* Endplates & struts */}
        <polygon points="22,22 30,22 26,44 18,44" fill="#0f172a" stroke={accentHex} strokeWidth="1.6" />
        <polygon points="104,14 116,14 112,38 100,38" fill="#0f172a" stroke={accentHex} strokeWidth="1.6" />
        <line x1="56" y1="33" x2="62" y2="56" stroke="#94a3b8" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="88" y1="29" x2="84" y2="56" stroke="#94a3b8" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="44" y="54" width="54" height="5" rx="2.5" fill={accentHex} opacity="0.85" />
      </svg>
    </div>
  );
}

function CarKeyCrestSvg({ accentHex, replayKey }: { accentHex: string; replayKey: number }) {
  return (
    <div className="relative w-32 h-[72px] flex items-center justify-center">
      <div
        className="absolute w-24 h-12 rounded-full blur-xl opacity-55"
        style={{ backgroundColor: accentHex }}
      />
      <svg key={replayKey} viewBox="0 0 132 68" className="w-full h-full relative z-10" aria-hidden="true">
        {/* Stylized coupe silhouette with sweeping highlight */}
        <path
          d="M 12 46 L 16 35 L 34 30 L 52 16 L 84 16 L 106 28 L 122 34 L 120 46 Z"
          fill="#0b1019"
          stroke={accentHex}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M 41 29 L 55 20 L 82 20 L 97 29 Z"
          fill={accentHex}
          opacity="0.28"
        />
        {/* DRL & Taillight slashes */}
        <line x1="108" y1="33" x2="119" y2="35" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="15" y1="36" x2="25" y2="34" stroke="#f43f5e" strokeWidth="2.6" strokeLinecap="round" />
        {/* Racing wheels */}
        <circle cx="38" cy="46" r="10.5" fill="#090c14" stroke="#f8fafc" strokeWidth="2.4" />
        <circle cx="38" cy="46" r="4" fill={accentHex} />
        <circle cx="96" cy="46" r="10.5" fill="#090c14" stroke="#f8fafc" strokeWidth="2.4" />
        <circle cx="96" cy="46" r="4" fill={accentHex} />
        {/* Speed underline */}
        <line
          x1="8"
          y1="59"
          x2="124"
          y2="59"
          stroke={accentHex}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="120"
          style={{ animation: 'cmAeroFlow 0.7s ease-out forwards' }}
        />
      </svg>
    </div>
  );
}

export const UnlockRewardCard: React.FC<UnlockRewardCardProps> = ({ reward, onDismiss }) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 32, active: false });
  const [replayKey, setReplayKey] = useState(0);
  const [paused, setPaused] = useState(false);
  const [rollingPr, setRollingPr] = useState<number>(reward.pr ? Math.max(0, reward.pr - 14) : 0);

  const kind: UnlockRewardKind = reward.icon || (reward.swatchHex ? 'paint' : 'car');
  const tierSpec = reward.tier ? TIER_GRADIENTS[reward.tier] || TIER_GRADIENTS.A : null;
  const accent = reward.swatchHex || tierSpec?.glow || reward.accentHex || '#fbbf24';
  const stampWord = kind === 'upgrade' ? 'INSTALLED' : kind === 'car' ? 'UNLOCKED' : 'EQUIPPED';
  const ctaWord = kind === 'car' ? 'LET’S ROLL' : kind === 'upgrade' ? 'SICK!' : 'NICE!';
  const autoCloseMs = kind === 'car' ? 5200 : 4200;

  // Roll PR counter up smoothly on car unlock
  useEffect(() => {
    if (!reward.pr) return;
    const from = Math.max(0, reward.pr - 18);
    const to = reward.pr;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 620);
      const eased = 1 - Math.pow(1 - t, 3);
      setRollingPr(Math.round(from + (to - from) * eased));
      if (t < 1) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [reward.id, reward.pr]);

  // Pause auto-close cleanly while the user plays/tilts the holographic foil card
  useEffect(() => {
    if (paused) return;
    const tid = window.setTimeout(onDismiss, autoCloseMs);
    return () => window.clearTimeout(tid);
  }, [paused, autoCloseMs, onDismiss, replayKey]);

  const updateTiltFromClientPoint = (clientX: number, clientY: number) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const py = Math.min(1, Math.max(0, (clientY - rect.top) / Math.max(1, rect.height)));
    setTilt({
      rx: (0.5 - py) * 20,
      ry: (px - 0.5) * 24,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const resetTilt = () => {
    draggingRef.current = false;
    setPaused(false);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 32, active: false });
  };

  const triggerReplayPop = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setReplayKey((k) => k + 1);
    window.__theRaceEngine?.playUnlockChime?.(
      kind === 'car' ? 'car' : kind === 'upgrade' ? 'upgrade' : 'item'
    );
    if (
      window.__theRaceHapticsEnabled !== false &&
      typeof navigator !== 'undefined' &&
      navigator.vibrate
    ) {
      navigator.vibrate(14);
    }
  };

  const cleanTitle = reward.title
    .replace(/\s+UNLOCKED$/i, '')
    .replace(/\s+INSTALLED$/i, '')
    .trim();

  const headerKicker =
    kind === 'car'
      ? `${reward.tier ? `CLASS ${reward.tier}` : 'NEW RIDE'} · ${tierSpec?.label || 'GARAGE DROP'}`
      : kind === 'upgrade'
        ? `STAGE ${reward.level || 1} TUNE · ${reward.subtitle || 'PERFORMANCE'}`
        : kind === 'paint'
          ? `STUDIO FINISH · ${reward.finishLabel || 'CUSTOM COAT'}`
          : reward.subtitle || 'GARAGE CUSTOM';

  const parsedDeltas = (reward.deltas || []).map(parseDeltaParts);

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={reward.title}
      onClick={onDismiss}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center px-5 cursor-pointer"
      style={{
        background:
          'radial-gradient(circle at 50% 48%, rgba(12,18,32,0.52) 0%, rgba(2,4,10,0.82) 100%)',
        backdropFilter: 'blur(6px)',
        animation: 'cmBackdropIn 0.2s ease-out both',
      }}
    >
      <style>{`
        @keyframes cmBackdropIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes cmCardSlam {
          0% { opacity: 0; transform: scale(0.72) translateY(34px) rotateZ(-5deg); }
          52% { opacity: 1; transform: scale(1.04) translateY(-4px) rotateZ(1deg); }
          100% { opacity: 1; transform: scale(1) translateY(0) rotateZ(0deg); }
        }
        @keyframes cmCardReplayBounce {
          0% { transform: scale(1); }
          35% { transform: scale(1.055) rotateZ(-1.2deg); }
          70% { transform: scale(0.985) rotateZ(0.6deg); }
          100% { transform: scale(1) rotateZ(0deg); }
        }
        @keyframes cmStampSlam {
          0% { opacity: 0; transform: rotate(-13deg) scale(2.4); }
          62% { opacity: 1; transform: rotate(-11deg) scale(0.94); }
          100% { opacity: 1; transform: rotate(-11deg) scale(1); }
        }
        @keyframes cmPaintSweep {
          0% { clip-path: polygon(0 0, 0 0, -25% 100%, 0 100%); opacity: 0.95; }
          100% { clip-path: polygon(0 0, 125% 0, 100% 100%, 0 100%); opacity: 0.24; }
        }
        @keyframes cmRayBurst {
          0% { opacity: 0; transform: translate(-50%, -50%) rotate(var(--ray-deg)) translateX(30px) scaleX(0.4); }
          25% { opacity: 1; }
          100% { opacity: 0; transform: translate(-50%, -50%) rotate(var(--ray-deg)) translateX(var(--ray-dist)) scaleX(1.1); }
        }
        @keyframes cmShockRing {
          0% { opacity: 0.85; transform: translate(-50%, -50%) scale(0.45); }
          100% { opacity: 0; transform: translate(-50%, -50%) scale(1.85); }
        }
        @keyframes cmDynoArc {
          from { stroke-dashoffset: 157; }
          to { stroke-dashoffset: var(--cm-dash-to); }
        }
        @keyframes cmDynoNeedle {
          from { transform: rotate(-90deg); }
          to { transform: rotate(var(--cm-needle-to)); }
        }
        @keyframes cmPipPop {
          0% { transform: scale(0.4); opacity: 0; }
          70% { transform: scale(1.3); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes cmRimSpinLock {
          0% { transform: rotate(-540deg) scale(0.8); }
          100% { transform: rotate(0deg) scale(1); }
        }
        @keyframes cmAeroFlow {
          0% { stroke-dashoffset: 120; }
          100% { stroke-dashoffset: -40; }
        }
        @keyframes cmTimerShrink {
          from { transform: scaleX(1); }
          to { transform: scaleX(0); }
        }
        @keyframes cmSheenGlide {
          0% { transform: translateX(-140%) skewX(-24deg); opacity: 0; }
          35% { opacity: 0.55; }
          100% { transform: translateX(260%) skewX(-24deg); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .cm-anim-safe { animation: none !important; transition: none !important; }
        }
      `}</style>

      <div
        className="relative flex flex-col items-center cursor-default"
        style={{ perspective: '1050px' }}
        onClick={triggerReplayPop}
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          setPaused(true);
          updateTiltFromClientPoint(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || draggingRef.current) {
            setPaused(true);
            updateTiltFromClientPoint(e.clientX, e.clientY);
          }
        }}
        onPointerUp={resetTilt}
        onPointerCancel={resetTilt}
        onPointerLeave={resetTilt}
      >
        {/* Radial CSS Shock Ring & Geometric Speed Shards (Replays on Tap!) */}
        <div
          key={`fx-${replayKey}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
        >
          <span
            className="cm-anim-safe absolute left-1/2 top-1/2 w-56 h-56 rounded-full border-2"
            style={{
              borderColor: `${accent}cc`,
              boxShadow: `0 0 24px ${accent}66`,
              animation: 'cmShockRing 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards',
            }}
          />
          {BURST_RAYS.map((ray, idx) => (
            <span
              key={idx}
              className="cm-anim-safe absolute left-1/2 top-1/2 block rounded-full"
              style={{
                ['--ray-deg' as string]: `${ray.angle}deg`,
                ['--ray-dist' as string]: `${ray.dist}px`,
                width: ray.isDiamond ? '7px' : `${ray.len}px`,
                height: ray.isDiamond ? '7px' : '2.5px',
                backgroundColor: idx % 2 === 0 ? accent : '#ffffff',
                boxShadow: `0 0 10px ${accent}`,
                animation: `cmRayBurst 0.62s cubic-bezier(0.16, 1, 0.3, 1) ${ray.delay}ms forwards`,
              }}
            />
          ))}
        </div>

        {/* 3D Interactive Holographic Pit-Pass Collector Card */}
        <div
          ref={cardRef}
          className="cm-anim-safe relative w-[312px] sm:w-[344px] rounded-[22px] p-[2px]"
          style={{
            background:
              tierSpec?.bar ||
              `linear-gradient(135deg, ${accent}, #ffffff 42%, ${accent}bb 78%, #0f172a)`,
            boxShadow: `0 0 42px ${accent}52, 0 26px 60px rgba(0,0,0,0.78)`,
            transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
            transformStyle: 'preserve-3d',
            transition: tilt.active
              ? 'transform 60ms linear'
              : 'transform 480ms cubic-bezier(0.22, 1, 0.36, 1)',
            animation:
              replayKey === 0
                ? 'cmCardSlam 0.48s cubic-bezier(0.22, 1, 0.36, 1) both'
                : 'cmCardReplayBounce 0.34s cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
        >
          {/* Inner carbon-weave card face */}
          <div
            className="relative rounded-[20px] overflow-hidden px-5 pt-4 pb-4 flex flex-col items-center text-center"
            style={{
              backgroundColor: '#0b0f18',
              backgroundImage:
                'radial-gradient(circle at 50% 0%, rgba(255,255,255,0.08) 0%, transparent 56%), repeating-linear-gradient(135deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 2px, transparent 2px, transparent 9px)',
            }}
          >
            {/* Paint spray sweep backdrop for Paint unlocks */}
            {kind === 'paint' && (
              <div
                key={`paint-${replayKey}`}
                aria-hidden="true"
                className="cm-anim-safe pointer-events-none absolute inset-0"
                style={{
                  background: `linear-gradient(125deg, ${accent} 0%, ${accent}aa 48%, transparent 100%)`,
                  animation: 'cmPaintSweep 0.62s cubic-bezier(0.22, 1, 0.36, 1) forwards',
                }}
              />
            )}

            {/* Live pointer-tracking holographic foil sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 mix-blend-screen transition-opacity duration-200"
              style={{
                opacity: tilt.active ? 0.85 : 0.32,
                background: `radial-gradient(circle 190px at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.42), ${accent}38 35%, rgba(56,189,248,0.16) 62%, transparent 80%)`,
              }}
            />

            {/* Diagonal entrance specular streak */}
            <div
              key={`sheen-${replayKey}`}
              aria-hidden="true"
              className="cm-anim-safe pointer-events-none absolute inset-y-0 left-0 w-24"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.28) 50%, transparent 100%)',
                animation: 'cmSheenGlide 0.85s ease-out 0.14s forwards',
              }}
            />

            {/* Pit-Pass Side Ticket Notches */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-[62%] -left-2.5 w-5 h-5 rounded-full bg-[#050811] border border-white/15"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-[62%] -right-2.5 w-5 h-5 rounded-full bg-[#050811] border border-white/15"
            />

            {/* Non-overlapping top kicker + slanted corner stamp row */}
            <div className="relative z-10 w-full flex items-center justify-between gap-2.5 mb-2">
              <span
                className="font-['Orbitron'] font-bold text-[9px] tracking-[0.14em] uppercase text-left leading-tight min-w-0 flex-1 truncate"
                style={{ color: accent }}
              >
                {headerKicker}
              </span>
              <div
                key={`stamp-${replayKey}`}
                aria-hidden="true"
                className="cm-anim-safe pointer-events-none shrink-0 px-2 py-0.5 rounded-[4px] border-2 font-['Orbitron'] font-black text-[9px] tracking-[0.14em] uppercase whitespace-nowrap"
                style={{
                  borderColor: accent,
                  color: accent,
                  backgroundColor: 'rgba(6, 10, 18, 0.88)',
                  boxShadow: `0 0 12px ${accent}44`,
                  transform: 'rotate(-8deg)',
                  animation: 'cmStampSlam 0.34s cubic-bezier(0.34, 1.56, 0.64, 1) 0.36s both',
                }}
              >
                {stampWord}
              </div>
            </div>

            {/* Category-Specific Playable Centerpiece */}
            <div
              className="relative z-10 my-1 min-h-[88px] flex items-center justify-center"
              style={{ transform: 'translateZ(26px)' }}
            >
              {kind === 'upgrade' ? (
                <DynoGaugeSvg
                  accentHex={accent}
                  level={reward.level || 2}
                  replayKey={replayKey}
                />
              ) : kind === 'rim' ? (
                <SpinningRimSvg accentHex={accent} replayKey={replayKey} />
              ) : kind === 'wing' ? (
                <AeroWingSvg accentHex={accent} replayKey={replayKey} />
              ) : kind === 'paint' ? (
                <div className="relative w-24 h-24 flex items-center justify-center">
                  <div
                    className="w-20 h-20 rounded-full border-[3px] border-white/85 relative overflow-hidden"
                    style={{
                      background: `radial-gradient(circle at ${tilt.gx * 0.7}% ${tilt.gy * 0.7}%, rgba(255,255,255,0.72) 0%, ${accent} 44%, #05070e 100%)`,
                      boxShadow: `0 0 32px ${accent}aa, inset 0 -10px 18px rgba(0,0,0,0.55)`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-2.5 left-4 w-7 h-3.5 rounded-full bg-white/55 blur-[2px] -rotate-[28deg]"
                    />
                  </div>
                </div>
              ) : (
                <CarKeyCrestSvg accentHex={accent} replayKey={replayKey} />
              )}
            </div>

            {/* Bold Title + Rolling PR (for cars) */}
            <div className="relative z-10 flex flex-col items-center gap-0.5 mt-1" style={{ transform: 'translateZ(18px)' }}>
              <h2
                className="font-['Orbitron'] italic font-black text-xl sm:text-[22px] tracking-[0.06em] uppercase text-white leading-tight"
                style={{ textShadow: `0 4px 18px rgba(0,0,0,0.9), 0 0 18px ${accent}44` }}
              >
                {cleanTitle}
              </h2>
              {kind === 'car' && typeof reward.pr === 'number' && reward.pr > 0 && (
                <div className="flex items-baseline gap-1.5 text-white/85 mt-0.5">
                  <span className="font-['Orbitron'] text-[9px] tracking-[0.2em] text-white/55">
                    RATING
                  </span>
                  <span
                    className="font-['Orbitron'] italic font-black text-base tabular-nums"
                    style={{ color: accent }}
                  >
                    PR {rollingPr}
                  </span>
                </div>
              )}
            </div>

            {/* Perforated Ticket Divider */}
            <div className="relative z-10 w-full border-t border-dashed border-white/18 my-3" />

            {/* Unboxed Stat Deltas (Clean typographic hairline grid — zero pill spam!) */}
            {parsedDeltas.length > 0 && (
              <div className="relative z-10 w-full flex flex-col gap-1.5 mb-3">
                {parsedDeltas.some((d) => d.value.includes('→')) ? (
                  parsedDeltas.map((d, idx) => (
                    <div
                      key={idx}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-md bg-white/[0.04] border border-white/10"
                    >
                      {d.label && (
                        <span className="font-['Plus_Jakarta_Sans'] font-bold text-[9.5px] tracking-[0.12em] uppercase text-white/60 whitespace-nowrap">
                          {d.label}
                        </span>
                      )}
                      <span
                        className="font-['Orbitron'] font-black text-[11px] tabular-nums whitespace-nowrap"
                        style={{ color: accent }}
                      >
                        {d.value}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="w-full flex items-center justify-center divide-x divide-white/15">
                    {parsedDeltas.map((d, idx) => (
                      <div key={idx} className="px-3 flex flex-col items-center leading-none">
                        <span
                          className="font-['Orbitron'] font-black text-sm tabular-nums"
                          style={{ color: accent }}
                        >
                          {d.value}
                        </span>
                        {d.label && (
                          <span className="font-['Plus_Jakarta_Sans'] font-bold text-[9.5px] tracking-[0.12em] uppercase text-white/60 mt-1">
                            {d.label}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Action Row */}
            <div className="relative z-10 w-full flex items-center justify-between gap-3">
              <span className="font-['JetBrains_Mono'] text-[9.5px] tracking-[0.1em] uppercase text-white/45 truncate">
                {tilt.active ? 'Holographic Foil' : `CM-${String(reward.id).slice(-4)} · Tap card`}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  touchAction: 'manipulation',
                  background: `linear-gradient(135deg, ${accent}, ${accent}cc)`,
                  boxShadow: `0 6px 20px ${accent}55`,
                }}
                className="h-9 px-6 -skew-x-[10deg] rounded-lg text-[#090d16] font-['Orbitron'] font-black text-[11px] tracking-[0.14em] uppercase cursor-pointer active:scale-95 transition-transform shrink-0"
              >
                <span className="inline-block skew-x-[10deg]">{ctaWord}</span>
              </button>
            </div>

            {/* Subtle Auto-Close Progress Hairline (freezes while user interacts!) */}
            <div className="relative z-10 w-full h-[2px] bg-white/10 rounded-full overflow-hidden mt-3">
              <div
                key={`timer-${replayKey}`}
                className="cm-anim-safe h-full w-full origin-left"
                style={{
                  backgroundColor: accent,
                  animation: `cmTimerShrink ${autoCloseMs}ms linear forwards`,
                  animationPlayState: paused ? 'paused' : 'running',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
