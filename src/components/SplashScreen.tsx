import React, { useEffect, useRef, useState } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

const SEGMENT_COLORS = [
  '#b91c1c',
  '#dc2626',
  '#ef4444',
  '#f43f5e',
  '#fb7185',
  '#f43f5e',
  '#fb7185',
  '#fda4af',
  '#7dd3fc',
  '#38bdf8',
  '#06b6d4',
  '#00f2fe',
];

const LIVE_SPARKS = [
  { left: '14%', bottom: '18%', size: 5, delay: '0s', dur: '2.1s' },
  { left: '24%', bottom: '26%', size: 4, delay: '0.4s', dur: '1.8s' },
  { left: '33%', bottom: '22%', size: 6, delay: '0.9s', dur: '2.4s' },
  { left: '46%', bottom: '28%', size: 4, delay: '0.2s', dur: '1.9s' },
  { left: '54%', bottom: '24%', size: 5, delay: '1.1s', dur: '2.2s' },
  { left: '68%', bottom: '20%', size: 6, delay: '0.6s', dur: '2.0s' },
  { left: '77%', bottom: '30%', size: 4, delay: '1.3s', dur: '2.3s' },
  { left: '84%', bottom: '16%', size: 5, delay: '0.7s', dur: '1.7s' },
];

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(0);
  const [engineReady, setEngineReady] = useState<boolean>(() =>
    Boolean(
      (window as unknown as { __theRaceFirstFrameRendered?: boolean })
        .__theRaceFirstFrameRendered
    )
  );
  const [fadingOut, setFadingOut] = useState(false);
  const completedRef = useRef(false);
  const audioFiredRef = useRef(false);
  const progressRef = useRef(0);
  const engineReadyRef = useRef<boolean>(engineReady);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const triggerBassImpact = () => {
    if (audioFiredRef.current) return;
    audioFiredRef.current = true;
    if (window.__theRaceEngine?.playSplashImpact) {
      window.__theRaceEngine.playSplashImpact();
    } else {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(108, now);
          osc.frequency.exponentialRampToValueAtTime(28, now + 1.0);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.4, now + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 1.15);
        }
      } catch {
        // Ignore browser autoplay restrictions until first gesture
      }
    }
  };

  const finishSplash = (force = false) => {
    if (completedRef.current) return;
    const is3DReady =
      force ||
      engineReadyRef.current ||
      Boolean(
        (window as unknown as { __theRaceFirstFrameRendered?: boolean })
          .__theRaceFirstFrameRendered
      );
    if (!is3DReady && progressRef.current < 50) return;
    completedRef.current = true;
    triggerBassImpact();
    progressRef.current = 100;
    setProgress(100);
    setFadingOut(true);
    window.setTimeout(() => {
      onCompleteRef.current();
    }, 240);
  };

  useEffect(() => {
    const soundTimer = setTimeout(() => {
      triggerBassImpact();
    }, 180);

    const onFirstFrame = () => {
      engineReadyRef.current = true;
      setEngineReady(true);
    };
    window.addEventListener('the-race-first-frame-ready', onFirstFrame);

    const start = performance.now();
    const fillDuration = 2100;
    const autoEnterDelayAfter100 = 550;
    const hardTimeout = 2800;

    const interval = setInterval(() => {
      const elapsed = performance.now() - start;
      const is3DReady =
        engineReadyRef.current ||
        Boolean(
          (window as unknown as { __theRaceFirstFrameRendered?: boolean })
            .__theRaceFirstFrameRendered
        ) ||
        elapsed >= hardTimeout;

      if (is3DReady && !engineReadyRef.current) {
        engineReadyRef.current = true;
        setEngineReady(true);
      }

      if (elapsed >= fillDuration && is3DReady) {
        progressRef.current = 100;
        setProgress(100);
        if (elapsed >= fillDuration + autoEnterDelayAfter100 || elapsed >= hardTimeout + 350) {
          clearInterval(interval);
          finishSplash(true);
        }
      } else {
        const rawPct = Math.min(100, Math.round((elapsed / fillDuration) * 100));
        const nextPct = is3DReady ? rawPct : Math.min(96, rawPct);
        progressRef.current = nextPct;
        setProgress(nextPct);
      }
    }, 32);

    return () => {
      clearTimeout(soundTimer);
      clearInterval(interval);
      window.removeEventListener('the-race-first-frame-ready', onFirstFrame);
    };
  }, []);

  const totalSegments = SEGMENT_COLORS.length;
  const activeSegments = Math.round((progress / 100) * totalSegments);

  return (
    <div
      onClick={() => finishSplash(progressRef.current >= 50)}
      onTouchStart={() => finishSplash(progressRef.current >= 50)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') finishSplash(true);
      }}
      aria-label="Chase Master Splash Screen - Tap to Ignite"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-end overflow-hidden select-none cursor-pointer font-['Plus_Jakarta_Sans'] transition-opacity duration-250 bg-[#04070f] ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Inline Keyframes for Live Motion, Nitro Pulse, and Flying Ember Sparks */}
      <style>{`
        @keyframes cmHeroZoom {
          0% { transform: scale(1.0); }
          50% { transform: scale(1.038); }
          100% { transform: scale(1.0); }
        }
        @keyframes cmNitroPulse {
          0%, 100% { opacity: 0.35; transform: scale(0.96); }
          50% { opacity: 0.78; transform: scale(1.08); }
        }
        @keyframes cmSparkFly {
          0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0; }
          20% { opacity: 0.95; }
          100% { transform: translate3d(-110px, -64px, 0) scale(0.3); opacity: 0; }
        }
        @keyframes cmIgnitePulse {
          0%, 100% { transform: scale(1); filter: drop-shadow(0 0 12px rgba(244, 63, 94, 0.85)); }
          50% { transform: scale(1.045); filter: drop-shadow(0 0 22px rgba(6, 182, 212, 0.95)); }
        }
      `}</style>

      {/* Cleaned 16:9 Chase Master Artwork with Live Breathing Camera Drift */}
      <img
        src="/splash_bg.jpg"
        alt="Chase Master"
        draggable={false}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
        style={{
          animation: 'cmHeroZoom 7s ease-in-out infinite',
        }}
      />

      {/* Live Animated Nitro Exhaust & Tail-Light Glow Overlay */}
      <div
        className="pointer-events-none absolute"
        style={{
          left: '16%',
          bottom: '22%',
          width: '34%',
          height: '24%',
          background:
            'radial-gradient(ellipse at 55% 45%, rgba(56, 189, 248, 0.42) 0%, rgba(168, 85, 247, 0.28) 42%, transparent 75%)',
          filter: 'blur(22px)',
          mixBlendMode: 'screen',
          animation: 'cmNitroPulse 1.3s ease-in-out infinite',
        }}
      />

      {/* Live Floating Orange Drift Sparks */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {LIVE_SPARKS.map((sp, i) => (
          <span
            key={i}
            className="absolute rounded-full"
            style={{
              left: sp.left,
              bottom: sp.bottom,
              width: `${sp.size}px`,
              height: `${sp.size}px`,
              background:
                'radial-gradient(circle, #fff7ed 0%, #fb923c 45%, #ef4444 100%)',
              boxShadow: '0 0 10px 2px rgba(251, 146, 60, 0.9)',
              animation: `cmSparkFly ${sp.dur} ease-out ${sp.delay} infinite`,
            }}
          />
        ))}
      </div>

      {/* Top Vignette for Crisp Creator Credit Readability */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(3, 6, 14, 0.86) 0%, rgba(3, 6, 14, 0.45) 55%, transparent 100%)',
        }}
      />

      {/* Visible Top Creator Credit: A GAME BY SAMEER */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-center justify-center px-4"
        style={{
          paddingTop: 'max(0.85rem, env(safe-area-inset-top))',
        }}
      >
        <div className="flex items-center gap-3">
          <span className="h-[1.5px] w-7 sm:w-12 bg-gradient-to-r from-transparent via-amber-400 to-amber-200 opacity-90" />
          <span
            className="font-['Orbitron'] font-black text-xs sm:text-sm md:text-base tracking-[0.28em] uppercase text-[#fff7e6]"
            style={{
              textShadow:
                '0 2px 10px rgba(0, 0, 0, 0.95), 0 0 18px rgba(245, 184, 46, 0.85), 0 0 32px rgba(245, 158, 11, 0.45)',
            }}
          >
            A GAME BY SAMEER
          </span>
          <span className="h-[1.5px] w-7 sm:w-12 bg-gradient-to-l from-transparent via-amber-400 to-amber-200 opacity-90" />
        </div>
      </div>

      {/* Bottom Vignette for Crisp Bar Contrast */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44"
        style={{
          background:
            'linear-gradient(180deg, transparent 0%, rgba(3, 6, 14, 0.58) 48%, rgba(3, 6, 14, 0.90) 100%)',
        }}
      />

      {/* LIVE 0–100% SEGMENTED NITRO PROGRESS BAR & << TAP TO IGNITE >> */}
      <div
        className="relative z-10 w-full max-w-md sm:max-w-lg px-6 flex flex-col items-center"
        style={{
          paddingBottom: 'max(1.15rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* Top-Right Percentage Readout (0% -> 100%) */}
        <div className="w-full flex items-end justify-end mb-1 pr-2">
          <span
            className="font-['Orbitron'] italic font-black text-base sm:text-xl tracking-wider tabular-nums"
            style={{
              color: '#ffffff',
              textShadow:
                '0 0 10px rgba(244, 63, 94, 0.95), 0 0 20px rgba(239, 68, 68, 0.75)',
            }}
          >
            {progress}%
          </span>
        </div>

        {/* Stepped Cyan/Red Outer Frame with 12 Slanted Nitro Segments */}
        <div
          className="relative w-full p-1.5 sm:p-2 rounded-lg bg-[#070b14]/90"
          style={{
            transform: 'skewX(-18deg)',
            border: '2px solid #22d3ee',
            boxShadow:
              '0 0 18px rgba(34, 211, 238, 0.55), inset 0 0 14px rgba(239, 68, 68, 0.35)',
          }}
        >
          <div className="grid grid-cols-12 gap-1 sm:gap-1.5 h-5 sm:h-6">
            {SEGMENT_COLORS.map((segColor, idx) => {
              const isLit = idx < activeSegments;
              return (
                <div
                  key={idx}
                  className="h-full rounded-[2px] transition-all duration-75"
                  style={{
                    backgroundColor: isLit ? segColor : 'rgba(15, 23, 42, 0.78)',
                    boxShadow: isLit
                      ? `0 0 12px ${segColor}, inset 0 1px 2px rgba(255,255,255,0.65)`
                      : 'inset 0 1px 2px rgba(0,0,0,0.6)',
                    opacity: isLit ? 1 : 0.35,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Live Pulsing << TAP TO IGNITE >> Prompt */}
        <div
          className="mt-3 sm:mt-3.5 flex items-center justify-center gap-2.5"
          style={{
            animation: 'cmIgnitePulse 1.6s ease-in-out infinite',
          }}
        >
          <span className="font-['Orbitron'] font-black text-base sm:text-xl tracking-tighter text-cyan-400">
            «
          </span>
          <span
            className="font-['Orbitron'] italic font-black text-base sm:text-xl tracking-[0.16em] uppercase text-white"
            style={{
              textShadow:
                '0 0 10px rgba(244, 63, 94, 0.95), 0 0 22px rgba(225, 29, 72, 0.8)',
            }}
          >
            TAP TO IGNITE
          </span>
          <span className="font-['Orbitron'] font-black text-base sm:text-xl tracking-tighter text-cyan-400">
            »
          </span>
        </div>
      </div>
    </div>
  );
};

