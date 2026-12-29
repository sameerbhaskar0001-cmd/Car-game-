import React, { useEffect, useRef, useState } from 'react';
import splashBgColor from '../assets/images/chase_master_splash_color_1797243318691.jpg';

interface SplashScreenProps {
  onComplete: () => void;
}

const SEGMENT_SHADES = [
  '#38bdf8',
  '#38bdf8',
  '#67e8f9',
  '#a5f3fc',
  '#e2e8f0',
  '#f8fafc',
  '#ffffff',
  '#ffffff',
  '#fde68a',
  '#fbbf24',
  '#f97316',
  '#ef4444',
];

const LIVE_SPARKS = [
  { left: '14%', bottom: '20%', size: 4, delay: '0s', dur: '2.0s', warm: true },
  { left: '26%', bottom: '28%', size: 3, delay: '0.4s', dur: '1.8s', warm: false },
  { left: '38%', bottom: '22%', size: 5, delay: '0.8s', dur: '2.2s', warm: true },
  { left: '54%', bottom: '25%', size: 4, delay: '0.2s', dur: '1.9s', warm: false },
  { left: '68%', bottom: '21%', size: 5, delay: '0.6s', dur: '2.1s', warm: true },
  { left: '82%', bottom: '18%', size: 4, delay: '1.0s', dur: '1.7s', warm: false },
];

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(0);
  const [engineReady, setEngineReady] = useState<boolean>(() =>
    Boolean(
      (window as unknown as { __theRaceLobbyDeckReady?: boolean })
        .__theRaceLobbyDeckReady ||
        window.__theRaceEngine?.isLobbyDeckReady?.()
    )
  );
  const [shadersReady, setShadersReady] = useState<boolean>(() =>
    Boolean((window as unknown as { __theRaceFullPrewarmReady?: boolean }).__theRaceFullPrewarmReady)
  );
  const [fadingOut, setFadingOut] = useState(false);
  const completedRef = useRef(false);
  const audioFiredRef = useRef(false);
  const progressRef = useRef(0);
  const engineReadyRef = useRef<boolean>(engineReady);
  const shadersReadyRef = useRef<boolean>(shadersReady);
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
          osc.frequency.setValueAtTime(102, now);
          osc.frequency.exponentialRampToValueAtTime(28, now + 0.9);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.35, now + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 1.05);
        }
      } catch {
        // Ignore browser autoplay restrictions until first gesture
      }
    }
  };

  const finishSplash = (force = false) => {
    if (completedRef.current) return;
    const isLobbyReady =
      engineReadyRef.current ||
      Boolean(
        (window as unknown as { __theRaceLobbyDeckReady?: boolean })
          .__theRaceLobbyDeckReady ||
          window.__theRaceEngine?.isLobbyDeckReady?.()
      );
    const isPrewarmReady =
      shadersReadyRef.current ||
      Boolean((window as unknown as { __theRaceFullPrewarmReady?: boolean }).__theRaceFullPrewarmReady);
    // Keep splash up until Lobby deck AND Garage/shader prewarm finish (unless hard network timeout)
    if ((!isLobbyReady || !isPrewarmReady) && !force) return;
    completedRef.current = true;
    triggerBassImpact();
    progressRef.current = 100;
    setProgress(100);
    setFadingOut(true);
    window.setTimeout(() => {
      onCompleteRef.current();
    }, 180);
  };

  useEffect(() => {
    const soundTimer = setTimeout(() => {
      triggerBassImpact();
    }, 140);

    const onLobbyReady = () => {
      engineReadyRef.current = true;
      setEngineReady(true);
    };
    const onShadersReady = () => {
      shadersReadyRef.current = true;
      setShadersReady(true);
    };
    window.addEventListener('the-race-lobby-ready', onLobbyReady);
    window.addEventListener('the-race-shaders-ready', onShadersReady);

    const start = performance.now();
    const fillDuration = 2600;
    const autoEnterDelayAfter100 = 260;
    // Generous safeguard only if GLB fetch completely fails on offline/broken network
    const hardNetworkTimeout = 14000;

    const interval = setInterval(() => {
      const elapsed = performance.now() - start;
      const isLobbyReady =
        engineReadyRef.current ||
        Boolean(
          (window as unknown as { __theRaceLobbyDeckReady?: boolean })
            .__theRaceLobbyDeckReady ||
            window.__theRaceEngine?.isLobbyDeckReady?.()
        );
      const isPrewarmReady =
        shadersReadyRef.current ||
        Boolean((window as unknown as { __theRaceFullPrewarmReady?: boolean }).__theRaceFullPrewarmReady);

      if (isLobbyReady && !engineReadyRef.current) {
        engineReadyRef.current = true;
        setEngineReady(true);
      }
      if (isPrewarmReady && !shadersReadyRef.current) {
        shadersReadyRef.current = true;
        setShadersReady(true);
      }

      if (isLobbyReady && isPrewarmReady && elapsed >= fillDuration) {
        progressRef.current = 100;
        setProgress(100);
        if (elapsed >= fillDuration + autoEnterDelayAfter100) {
          clearInterval(interval);
          finishSplash(true);
        }
      } else if (elapsed >= hardNetworkTimeout) {
        clearInterval(interval);
        finishSplash(true);
      } else {
        const rawPct = Math.min(100, Math.round((elapsed / fillDuration) * 100));
        const cap = isLobbyReady ? (isPrewarmReady ? 100 : 94) : 72;
        const nextPct = Math.min(cap, rawPct);
        progressRef.current = nextPct;
        setProgress(nextPct);
      }
    }, 48);

    return () => {
      clearTimeout(soundTimer);
      clearInterval(interval);
      window.removeEventListener('the-race-lobby-ready', onLobbyReady);
      window.removeEventListener('the-race-shaders-ready', onShadersReady);
    };
  }, []);

  const totalSegments = SEGMENT_SHADES.length;
  const activeSegments = Math.round((progress / 100) * totalSegments);

  return (
    <div
      onClick={() => finishSplash(false)}
      onTouchStart={() => finishSplash(false)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') finishSplash(false);
      }}
      aria-label="Chase Master Splash Screen - Tap to Ignite"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden select-none cursor-pointer font-['Plus_Jakarta_Sans'] transition-opacity duration-200 bg-[#050507] ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
    >
      <style>{`
        @keyframes cmHeroZoom {
          0% { transform: scale(1.0); }
          50% { transform: scale(1.045); }
          100% { transform: scale(1.0); }
        }
        @keyframes cmSparkFly {
          0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0; }
          20% { opacity: 0.9; }
          100% { transform: translate3d(-96px, -52px, 0) scale(0.25); opacity: 0; }
        }
        @keyframes cmIgnitePulse {
          0%, 100% { opacity: 0.85; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.03); }
        }
      `}</style>

      {/* Full-Color Cinematic Supercar Key Art */}
      <img
        src={splashBgColor}
        alt="Chase Master"
        referrerPolicy="no-referrer"
        draggable={false}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
        style={{
          animation: 'cmHeroZoom 8s ease-in-out infinite',
        }}
      />

      {/* Measured Top & Bottom Obsidian Scrim for High-Contrast Legibility */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-32"
        style={{
          background:
            'linear-gradient(180deg, rgba(5, 5, 7, 0.88) 0%, rgba(5, 5, 7, 0.36) 58%, transparent 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44"
        style={{
          background:
            'linear-gradient(180deg, transparent 0%, rgba(5, 5, 7, 0.62) 45%, rgba(5, 5, 7, 0.94) 100%)',
        }}
      />

      {/* Subtle Floating Amber & Ice-White Sparks */}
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
              background: sp.warm
                ? 'radial-gradient(circle, #fef3c7 0%, #fbbf24 55%, #f97316 100%)'
                : 'radial-gradient(circle, #ffffff 0%, #bae6fd 55%, #38bdf8 100%)',
              boxShadow: sp.warm
                ? '0 0 10px 1px rgba(251, 191, 36, 0.7)'
                : '0 0 10px 1px rgba(56, 189, 248, 0.65)',
              animation: `cmSparkFly ${sp.dur} ease-out ${sp.delay} infinite`,
            }}
          />
        ))}
      </div>

      {/* TOP BAR: Creator Signature */}
      <div
        className="relative z-20 w-full flex items-center justify-start px-4 sm:px-6"
        style={{
          paddingTop: 'max(0.85rem, env(safe-area-inset-top))',
          paddingLeft: 'max(1.1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1.1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex items-center gap-2">
          <span className="w-[3px] h-3.5 sm:h-4 rounded-full bg-gradient-to-b from-[#f97316] via-[#fb923c] to-[#fdba74] shadow-[0_0_10px_rgba(249,115,22,0.75)] shrink-0" />
          <span className="font-['Orbitron'] font-black text-[10px] sm:text-xs tracking-[0.22em] uppercase text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
            A GAME BY <span className="text-[#fb923c]">SAMEER BHASKAR</span>
          </span>
        </div>
      </div>

      {/* CENTER-UPPER: CHASE MASTER Hero Wordmark */}
      <div className="relative z-10 flex flex-col items-center text-center px-4 -mt-4 sm:-mt-8 pointer-events-none">
        <h1
          className="font-['Orbitron'] italic font-black text-4xl sm:text-6xl tracking-[0.14em] uppercase leading-none text-white"
          style={{
            textShadow: '0 8px 32px rgba(0, 0, 0, 0.96), 0 0 28px rgba(56, 189, 248, 0.25)',
          }}
        >
          CHASE <span className="text-transparent bg-clip-text bg-gradient-to-r from-white via-cyan-200 to-amber-300">MASTER</span>
        </h1>
        <div className="mt-2 h-[2px] w-28 sm:w-44 bg-gradient-to-r from-transparent via-cyan-300/90 to-transparent" />
      </div>

      {/* BOTTOM: LIVE 0-100% PROGRESS BAR & TAP TO IGNITE */}
      <div
        className="relative z-10 w-full max-w-md sm:max-w-lg px-6 flex flex-col items-center"
        style={{
          paddingBottom: 'max(1.2rem, env(safe-area-inset-bottom))',
        }}
      >
        <div className="w-full flex items-end justify-between mb-1.5 px-1">
          <span className="font-['Orbitron'] font-bold text-[10px] tracking-[0.2em] uppercase text-zinc-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
            {!engineReady
              ? 'LOADING WORLD...'
              : !shadersReady
                ? 'PREPARING GARAGE & SHADERS...'
                : 'READY TO ROLL'}
          </span>
          <span className="font-['Orbitron'] italic font-black text-base sm:text-lg tracking-wider tabular-nums text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            {progress}%
          </span>
        </div>

        {/* Slanted Black & White 12-Segment RPM Progress Bar */}
        <div
          className="relative w-full p-1.5 rounded-lg bg-[#050507]/90"
          style={{
            transform: 'skewX(-18deg)',
            border: '1.5px solid rgba(255, 255, 255, 0.82)',
            boxShadow: '0 0 22px rgba(56, 189, 248, 0.22), inset 0 0 12px rgba(0, 0, 0, 0.85)',
          }}
        >
          <div className="grid grid-cols-12 gap-1 sm:gap-1.5 h-4 sm:h-5">
            {SEGMENT_SHADES.map((segColor, idx) => {
              const isLit = idx < activeSegments;
              return (
                <div
                  key={idx}
                  className="h-full rounded-[2px] transition-all duration-75"
                  style={{
                    backgroundColor: isLit ? segColor : 'rgba(255, 255, 255, 0.08)',
                    boxShadow: isLit
                      ? `0 0 10px ${segColor}88, inset 0 1px 1px rgba(255,255,255,0.85)`
                      : 'inset 0 1px 2px rgba(0,0,0,0.7)',
                    opacity: isLit ? 1 : 0.38,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Pulsing TAP TO IGNITE */}
        <div
          className="mt-3 sm:mt-3.5 flex items-center justify-center gap-2.5"
          style={{
            animation: 'cmIgnitePulse 1.5s ease-in-out infinite',
          }}
        >
          <span className="font-['Orbitron'] font-black text-sm sm:text-lg tracking-tighter text-cyan-300">
            «
          </span>
          <span className="font-['Orbitron'] italic font-black text-sm sm:text-lg tracking-[0.2em] uppercase text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
            TAP TO IGNITE
          </span>
          <span className="font-['Orbitron'] font-black text-sm sm:text-lg tracking-tighter text-amber-300">
            »
          </span>
        </div>
      </div>
    </div>
  );
};
