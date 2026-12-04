import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AppSettings,
  BodyKitSpec,
  DEFAULT_APP_SETTINGS,
  MapSpec,
  RaceModeId,
  RaceTelemetry,
  formatRaceTime,
} from '../types/game';

interface RaceHUDProps {
  telemetry: RaceTelemetry;
  equippedKit: BodyKitSpec;
  currentMap?: MapSpec;
  raceMode?: RaceModeId;
  appSettings?: AppSettings;
  onOpenMenu: () => void;
  onOpenSettings: () => void;
  onTriggerFinishDemo: () => void;
}

export const RaceHUD: React.FC<RaceHUDProps> = ({
  telemetry,
  currentMap,
  raceMode,
  appSettings = DEFAULT_APP_SETTINGS,
  onOpenMenu,
  onOpenSettings,
}) => {
  const activeModeId: RaceModeId = telemetry.modeId || raceMode || 'circuit';
  const [activeControls, setActiveControls] = useState<{
    left: boolean;
    right: boolean;
    forward: boolean;
    backward: boolean;
    drift: boolean;
    nitro: boolean;
  }>({
    left: false,
    right: false,
    forward: false,
    backward: false,
    drift: false,
    nitro: false,
  });

  // Clear all touch controls when unmounting
  useEffect(() => {
    return () => {
      window.__theRaceEngine?.clearTouchControls();
    };
  }, []);

  const setDirectionState = useCallback(
    (dir: 'left' | 'right' | 'forward' | 'backward' | 'drift', isDown: boolean) => {
      setActiveControls((prev) => {
        if (prev[dir] === isDown) return prev;
        return { ...prev, [dir]: isDown };
      });
      window.__theRaceEngine?.setTouchControl(dir, isDown);
    },
    []
  );

  const handleNitroTrigger = useCallback((isDown: boolean) => {
    setActiveControls((prev) => ({ ...prev, nitro: isDown }));
    if (isDown) {
      window.__theRaceEngine?.triggerNitro();
    }
  }, []);

  const [tiltSteerNormalized, setTiltSteerNormalized] = useState<number>(0);
  const lastRawTiltDegRef = useRef<number>(0);
  const tiltZeroOffsetDegRef = useRef<number>(0);
  const hasInitializedZeroRef = useRef<boolean>(false);
  const lastOrientationEventMsRef = useRef<number>(0);
  const manualTouchTiltActiveRef = useRef<boolean>(false);

  const recenterGyro = useCallback(() => {
    tiltZeroOffsetDegRef.current = lastRawTiltDegRef.current;
    setTiltSteerNormalized(0);
    window.__theRaceEngine?.setAnalogSteer?.(0);
  }, []);

  // Multi-sensor Tilt / Gyro steering listener (DeviceOrientation + DeviceMotion Accelerometer fallback)
  useEffect(() => {
    if (appSettings.controlMode !== 'tilt') {
      window.__theRaceEngine?.setAnalogSteer?.(null);
      setTiltSteerNormalized(0);
      hasInitializedZeroRef.current = false;
      return;
    }

    const sensScale = Math.max(0.5, Math.min(1.5, (appSettings.steeringSensitivity || 100) / 100));

    const applyTiltDegrees = (rawDeg: number) => {
      if (!Number.isFinite(rawDeg) || manualTouchTiltActiveRef.current) return;
      lastRawTiltDegRef.current = rawDeg;

      if (!hasInitializedZeroRef.current) {
        hasInitializedZeroRef.current = true;
        // Auto-zero subtle resting offset if held reasonably level within ±18 deg
        if (Math.abs(rawDeg) <= 18) {
          tiltZeroOffsetDegRef.current = rawDeg;
        } else {
          tiltZeroOffsetDegRef.current = 0;
        }
      }

      const calibratedDeg = rawDeg - tiltZeroOffsetDegRef.current;
      // Responsive arcade steering curve: 1.2° deadzone, full lock at ~14° tilt (scaled by sensitivity)
      const deadzone = 1.2;
      const maxTilt = 14.5 / sensScale;
      const absTilt = Math.abs(calibratedDeg);
      let norm = 0;
      if (absTilt > deadzone) {
        const linear = Math.min(1.0, (absTilt - deadzone) / Math.max(4.0, maxTilt - deadzone));
        norm = Math.sign(calibratedDeg) * Math.pow(linear, 0.72);
      }
      setTiltSteerNormalized(norm);
      window.__theRaceEngine?.setAnalogSteer?.(norm);
    };

    const getScreenOrientationAngle = (): number => {
      if (typeof window.screen?.orientation?.angle === 'number') {
        return window.screen.orientation.angle;
      }
      const legacyOrient = (window as unknown as { orientation?: number }).orientation;
      if (typeof legacyOrient === 'number') {
        return Number(legacyOrient);
      }
      return 0;
    };

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null && event.gamma === null) return;
      const beta = Number(event.beta) || 0; // -180..180 (short-axis tilt; steering wheel angle in landscape!)
      const gamma = Number(event.gamma) || 0; // -90..90 (long-axis pitch; viewing pitch in landscape!)
      if (beta === 0 && gamma === 0) return;

      lastOrientationEventMsRef.current = performance.now();
      const screenAngle = getScreenOrientationAngle();
      const isLandscapeViewport = window.innerWidth >= window.innerHeight;

      let rawDeg = 0;
      if (screenAngle === 90) {
        rawDeg = beta;
      } else if (screenAngle === -90 || screenAngle === 270) {
        rawDeg = -beta;
      } else if (isLandscapeViewport || Math.abs(gamma) > 22) {
        // Phone held horizontally in landscape even when Android Portrait Lock is ON (screenAngle === 0):
        // gamma < 0 means top of phone is in left hand (+beta steers right); gamma > 0 means top is in right hand (-beta steers right)
        rawDeg = gamma > 5 ? -beta : beta;
      } else {
        // Upright portrait mode
        rawDeg = gamma;
      }

      applyTiltDegrees(rawDeg);
    };

    const handleMotion = (event: DeviceMotionEvent) => {
      // Use hardware accelerometer gravity vector whenever DeviceOrientation didn't fire recently
      if (performance.now() - lastOrientationEventMsRef.current < 180) return;
      const ag = event.accelerationIncludingGravity;
      if (!ag || (ag.x === null && ag.y === null)) return;
      const gx = Number(ag.x) || 0;
      const gy = Number(ag.y) || 0;
      if (gx === 0 && gy === 0) return;

      const screenAngle = getScreenOrientationAngle();
      const isLandscapeViewport = window.innerWidth >= window.innerHeight;

      // Detect iOS vs Android accelerometer sign convention
      const isIOS =
        typeof navigator !== 'undefined' &&
        /iPad|iPhone|iPod/.test(navigator.userAgent || '');
      const signFix = isIOS ? -1 : 1;

      let tiltG = 0;
      if (screenAngle === 90) {
        tiltG = gy * signFix;
      } else if (screenAngle === -90 || screenAngle === 270) {
        tiltG = -gy * signFix;
      } else if (isLandscapeViewport || Math.abs(gx) > Math.abs(gy) * 0.85) {
        // Phone held sideways in landscape (with Portrait Lock ON): sign of gx tells which hand holds the top of the phone
        tiltG = (gx * signFix > 1.0 ? -gy : gy) * signFix;
      } else {
        tiltG = -gx * signFix;
      }

      const approxDeg = THREE.MathUtils_radToDegFallback(Math.asin(Math.max(-1, Math.min(1, tiltG / 9.81))));
      applyTiltDegrees(approxDeg);
    };

    const THREE_MathUtils_radToDeg = (rad: number) => rad * (180 / Math.PI);
    const THREE = { MathUtils_radToDegFallback: THREE_MathUtils_radToDeg };

    // Auto-request permission on first touch if required by mobile browser
    const requestSensorPermOnTouch = () => {
      try {
        const DevOrient = (window as unknown as {
          DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
        }).DeviceOrientationEvent;
        if (DevOrient && typeof DevOrient.requestPermission === 'function') {
          DevOrient.requestPermission().catch(() => {});
        }
        const DevMotion = (window as unknown as {
          DeviceMotionEvent?: { requestPermission?: () => Promise<string> };
        }).DeviceMotionEvent;
        if (DevMotion && typeof DevMotion.requestPermission === 'function') {
          DevMotion.requestPermission().catch(() => {});
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    window.addEventListener('deviceorientationabsolute' as 'deviceorientation', handleOrientation, true);
    window.addEventListener('devicemotion', handleMotion, true);
    window.addEventListener('touchstart', requestSensorPermOnTouch, { once: true, passive: true });

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('deviceorientationabsolute' as 'deviceorientation', handleOrientation, true);
      window.removeEventListener('devicemotion', handleMotion, true);
      window.removeEventListener('touchstart', requestSensorPermOnTouch);
      window.__theRaceEngine?.setAnalogSteer?.(null);
    };
  }, [appSettings.controlMode, appSettings.steeringSensitivity]);

  const isBoosting = telemetry.boostActive > 0.05;
  const isShockwave = Boolean(telemetry.shockwaveActive);
  const isSlipstreaming = Boolean(telemetry.slipstreamActive);
  const autoGasEnabled = appSettings.autoAccelerate ?? telemetry.autoGas ?? true;
  const showSpeedLines = appSettings.speedLinesAndShake !== false;
  const driftCharge = telemetry.driftCharge ?? 0;
  const driftBoostTier =
    telemetry.driftBoostTier ??
    (driftCharge >= 0.85 ? 3 : driftCharge >= 0.45 ? 2 : driftCharge >= 0.16 ? 1 : 0);
  const driftFillPct = Math.min(100, Math.round(driftCharge * 100));
  const nitroPercent = Math.round(Math.min(1, Math.max(0, telemetry.boostCharge)) * 100);
  const shockwaveReady = nitroPercent >= 75;
  const nitroReady = nitroPercent >= 15;
  const rank = telemetry.positionRank || 1;

  // Mode-specific live HUD metrics
  const elimTimer = telemetry.eliminationTimer ?? 20.0;
  const elimDanger = activeModeId === 'elimination' && elimTimer <= 5.0 && telemetry.countdownStep === 0;
  const remainingRacers = telemetry.remainingRacers ?? 4;
  const totalDriftScore = telemetry.driftScore ?? 0;
  const currentDriftPts = telemetry.currentDriftPoints ?? 0;
  const driftCombo = telemetry.driftCombo ?? 1;
  const driftGoldTarget = telemetry.driftTargetGold ?? 5000;
  const driftGoalPct = Math.min(100, Math.round((totalDriftScore / driftGoldTarget) * 100));
  const goldTargetSec = currentMap?.goldTargetSec ?? 58;
  const silverTargetSec = goldTargetSec + 8;
  const bronzeTargetSec = goldTargetSec + 16;
  const elapsedTime = telemetry.totalRaceTime || telemetry.currentLapTime || 0;
  const timeAttackTarget =
    elapsedTime <= goldTargetSec
      ? { label: 'GOLD', target: goldTargetSec, colorClass: 'text-amber-300 border-amber-400/60' }
      : elapsedTime <= silverTargetSec
        ? { label: 'SILVER', target: silverTargetSec, colorClass: 'text-slate-200 border-slate-300/60' }
        : { label: 'BRONZE', target: bronzeTargetSec, colorClass: 'text-orange-300 border-orange-400/60' };

  const rankBadgeColor =
    rank === 1
      ? 'from-amber-400 to-yellow-500 border-amber-300 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
      : rank === 2
        ? 'from-slate-200 to-slate-400 border-white text-slate-950'
        : rank === 3
          ? 'from-amber-700 to-amber-800 border-amber-500 text-white'
          : 'from-slate-800 to-slate-900 border-slate-600 text-slate-300';

  const rankSuffix = rank === 1 ? 'ST' : rank === 2 ? 'ND' : rank === 3 ? 'RD' : 'TH';

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between select-none touch-none"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.85rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.85rem, env(safe-area-inset-right))',
      }}
    >
      {/* NITRO / SHOCKWAVE ONLY: SCREEN-EDGE SPEED LINES & SUBTLE PERIPHERAL MOTION BLUR */}
      {showSpeedLines && (isBoosting || isShockwave) && (
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
          {/* 1. Subtle edge-only peripheral motion blur (center 60% remains 100% razor-sharp) */}
          <div
            className="absolute inset-0 transition-opacity duration-150"
            style={{
              backdropFilter: isShockwave ? 'blur(2.8px)' : 'blur(2.0px)',
              WebkitBackdropFilter: isShockwave ? 'blur(2.8px)' : 'blur(2.0px)',
              maskImage:
                'radial-gradient(ellipse 66% 62% at 50% 52%, transparent 56%, rgba(0, 0, 0, 0.45) 82%, black 100%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 66% 62% at 50% 52%, transparent 56%, rgba(0, 0, 0, 0.45) 82%, black 100%)',
              background: isShockwave
                ? 'radial-gradient(ellipse 72% 68% at 50% 52%, transparent 60%, rgba(192, 38, 211, 0.16) 88%, rgba(56, 189, 248, 0.28) 100%)'
                : 'radial-gradient(ellipse 72% 68% at 50% 52%, transparent 62%, rgba(14, 165, 233, 0.14) 88%, rgba(249, 115, 22, 0.22) 100%)',
            }}
          />

          {/* 2. Crisp radial edge-only speed lines streaming along outer screen borders */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full opacity-85"
          >
            <defs>
              <linearGradient id="nitroLineL" x1="0%" y1="50%" x2="100%" y2="50%">
                <stop offset="0%" stopColor={isShockwave ? '#e879f9' : '#38bdf8'} stopOpacity="0.88" />
                <stop offset="100%" stopColor={isShockwave ? '#38bdf8' : '#fb923c'} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="nitroLineR" x1="100%" y1="50%" x2="0%" y2="50%">
                <stop offset="0%" stopColor={isShockwave ? '#e879f9' : '#38bdf8'} stopOpacity="0.88" />
                <stop offset="100%" stopColor={isShockwave ? '#38bdf8' : '#fb923c'} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[
              [0, 6, 18, 20],
              [0, 16, 15, 27],
              [0, 28, 17, 35],
              [0, 41, 14, 44],
              [0, 53, 16, 53],
              [0, 66, 15, 62],
              [0, 78, 18, 70],
              [0, 91, 20, 78],
              [100, 6, 82, 20],
              [100, 16, 85, 27],
              [100, 28, 83, 35],
              [100, 41, 86, 44],
              [100, 53, 84, 53],
              [100, 66, 85, 62],
              [100, 78, 82, 70],
              [100, 91, 80, 78],
              [14, 0, 25, 13],
              [30, 0, 36, 10],
              [70, 0, 64, 10],
              [86, 0, 75, 13],
              [16, 100, 26, 86],
              [34, 100, 39, 89],
              [66, 100, 61, 89],
              [84, 100, 74, 86],
            ].map(([x1, y1, x2, y2], idx) => (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={
                  idx < 8
                    ? 'url(#nitroLineL)'
                    : idx < 16
                      ? 'url(#nitroLineR)'
                      : isShockwave
                        ? idx % 2 === 0
                          ? '#f0abfc'
                          : '#38bdf8'
                        : idx % 2 === 0
                          ? '#38bdf8'
                          : '#fdba74'
                }
                strokeWidth={isShockwave ? (idx % 3 === 0 ? '0.46' : '0.28') : idx % 3 === 0 ? '0.36' : '0.22'}
                strokeLinecap="round"
                strokeOpacity={isShockwave ? '0.78' : '0.62'}
              />
            ))}
          </svg>
        </div>
      )}

      {/* MINIMAL 3D-PROJECTED RIVAL CHEVRON MARKERS (Zero text clutter over cars during close racing!) */}
      {activeModeId !== 'time_attack' &&
        telemetry.countdownStep === 0 &&
        Array.isArray(telemetry.rivals) &&
        telemetry.rivals.length > 0 && (
          <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden">
            {telemetry.rivals.map((rival) => {
              if (!rival.onScreen || rival.eliminated) return null;
              const dist = Math.abs(rival.distMeters ?? 0);
              // Hide marker when right next to the player (< 3m) or very far (> 45m) so close racing stays 100% clean
              if (dist < 3 || dist > 45) return null;
              return (
                <div
                  key={rival.id}
                  style={{
                    left: `${rival.screenX}%`,
                    top: `${rival.screenY}%`,
                    transform: 'translate(-50%, -100%)',
                  }}
                  className="absolute flex flex-col items-center transition-[left,top] duration-75 ease-out opacity-80"
                >
                  <div
                    className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent drop-shadow"
                    style={{
                      borderTopColor: rival.isLeader ? '#fb7185' : rival.color,
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}

      {/* TOP BAR: Single-Line Sleek Asphalt HUD (Fits cleanly on 360px portrait mobile without clipping!) */}
      <header className="flex items-center justify-between gap-1 sm:gap-2 w-full min-w-0">
        {/* Top-Left: Clean 3-Item Layout -> [ ← Back ] [ ⚙ Quick Controls Popover ] [ 1ST Rank ] */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              window.__theRaceEngine?.clearTouchControls();
              onOpenMenu();
            }}
            style={{ touchAction: 'manipulation' }}
            aria-label="Back to Lobby"
            title="Back to Lobby"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-950/80 border border-white/20 active:border-cyan-400 font-['Orbitron'] font-bold text-xs sm:text-sm text-white flex items-center justify-center cursor-pointer shadow-lg active:scale-95 backdrop-blur-sm"
          >
            ←
          </button>

          {/* Direct Full-Screen Pause / Settings Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              window.__theRaceEngine?.playUiClick('click');
              window.__theRaceEngine?.clearTouchControls();
              onOpenSettings();
            }}
            style={{ touchAction: 'manipulation' }}
            title="Pause & Full-Screen Settings"
            aria-label="Pause and Open Settings"
            className="h-8 sm:h-9 px-2.5 rounded-xl bg-slate-950/80 border border-white/20 hover:border-cyan-400 text-slate-100 flex items-center justify-center gap-1 cursor-pointer shadow-lg active:scale-95 transition-colors backdrop-blur-sm text-xs font-['Orbitron'] font-bold"
          >
            <span>⚙</span>
            <span className="hidden sm:inline text-[10px] tracking-wider">SETTINGS</span>
          </button>

          {/* DYNAMIC POSITION RANK BADGE (or SOLO badge in Time Attack) */}
          {activeModeId === 'time_attack' ? (
            <div className="flex items-center h-8 sm:h-9 px-2.5 rounded-xl bg-sky-950/85 border border-sky-400/70 font-['Orbitron'] italic font-black text-[10px] sm:text-xs text-sky-200 tracking-wider shadow-lg">
              SOLO
            </div>
          ) : (
            <div
              className={`flex items-baseline gap-0.5 px-2.5 py-1 rounded-xl bg-gradient-to-r border font-['Orbitron'] italic font-black shadow-lg ${rankBadgeColor}`}
            >
              <span className="text-sm sm:text-lg leading-none">{rank}</span>
              <span className="text-[7px] sm:text-[9px] font-black tracking-wider">
                {rankSuffix}
              </span>
            </div>
          )}
        </div>

        {/* TOP-CENTER: EVENT MODE OBJECTIVE WIDGET */}
        {activeModeId === 'elimination' && (
          <div
            className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 rounded-xl border shadow-lg backdrop-blur-sm transition-colors ${
              elimDanger
                ? 'bg-rose-950/90 border-rose-400 text-rose-100 animate-pulse shadow-[0_0_16px_rgba(244,63,94,0.65)]'
                : 'bg-slate-950/80 border-orange-400/60 text-orange-200'
            }`}
          >
            <div className="flex flex-col leading-none">
              <span className="font-['Orbitron'] italic font-black text-[7px] sm:text-[8px] tracking-widest uppercase text-orange-300">
                ELIM
              </span>
              <span className="font-mono font-bold text-[9px] sm:text-[10px] text-slate-300 mt-0.5">
                {remainingRacers}/4
              </span>
            </div>
            <div className="font-['Orbitron'] italic font-black text-sm sm:text-lg tabular-nums leading-none text-white border-l border-white/15 pl-1.5 sm:pl-2">
              {telemetry.countdownStep > 0 ? 'GO' : `${elimTimer.toFixed(1)}s`}
            </div>
          </div>
        )}

        {activeModeId === 'drift' && (
          <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-1 rounded-xl bg-slate-950/85 border border-amber-400/60 shadow-lg backdrop-blur-sm min-w-[96px] sm:min-w-[168px]">
            <div className="w-full flex items-baseline justify-between gap-1.5 sm:gap-2 leading-none">
              <span className="font-['Orbitron'] italic font-black text-[8px] sm:text-[9px] text-amber-300 tracking-wider">
                DRIFT
              </span>
              <div className="flex items-baseline gap-1 sm:gap-1.5">
                {currentDriftPts > 0 && (
                  <span className="font-mono font-bold text-[9px] sm:text-[10px] text-cyan-300 tabular-nums">
                    +{currentDriftPts}
                    {driftCombo > 1 ? ` ×${driftCombo}` : ''}
                  </span>
                )}
                <span className="font-['Orbitron'] italic font-black text-[11px] sm:text-sm text-white tabular-nums">
                  {totalDriftScore.toLocaleString()}
                </span>
                <span className="font-mono text-[9px] text-slate-400 hidden sm:inline">
                  /{driftGoldTarget.toLocaleString()}
                </span>
              </div>
            </div>
            <div className="relative w-full h-1.5 rounded-full bg-slate-800/90 overflow-hidden mt-1 border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-200 transition-all duration-100"
                style={{ width: `${driftGoalPct}%` }}
              />
              {/* Bronze 30% & Silver 60% target markers */}
              <div className="absolute inset-y-0 left-[30%] w-[1.5px] bg-white/45" />
              <div className="absolute inset-y-0 left-[60%] w-[1.5px] bg-white/60" />
            </div>
          </div>
        )}

        {activeModeId === 'time_attack' && (
          <div
            className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 rounded-xl bg-slate-950/85 border shadow-lg backdrop-blur-sm ${timeAttackTarget.colorClass}`}
          >
            <div className="flex flex-col leading-none">
              <span className="font-['Orbitron'] italic font-black text-[7px] sm:text-[8px] tracking-widest uppercase">
                {timeAttackTarget.label}
              </span>
              <span className="font-mono font-bold text-[9px] sm:text-xs text-white tabular-nums mt-0.5">
                {formatRaceTime(timeAttackTarget.target)}
              </span>
            </div>
            <div className="hidden sm:flex flex-col items-end border-l border-white/15 pl-2 leading-none font-mono text-[9px] text-slate-300 tabular-nums">
              <span>GOLD {formatRaceTime(goldTargetSec)}</span>
              <span className="text-slate-400 mt-0.5">SLV {formatRaceTime(silverTargetSec)}</span>
            </div>
          </div>
        )}

        {/* Top-Right: Streamlined Speedometer & Lap Counter */}
        <div className="flex items-center gap-1.5 sm:gap-3 bg-slate-950/75 border border-white/15 rounded-lg sm:rounded-xl px-1.5 sm:px-2.5 py-1 shadow-lg shrink-0">
          <div className="flex items-baseline gap-0.5">
            <span
              className="font-['Orbitron'] italic font-black text-base sm:text-2xl text-white tabular-nums leading-none"
              style={{
                textShadow: isShockwave
                  ? '0 0 18px rgba(232, 121, 249, 0.98)'
                  : isBoosting
                    ? '0 0 14px rgba(0, 240, 255, 0.95)'
                    : '0 2px 6px rgba(0, 0, 0, 0.95)',
              }}
            >
              {telemetry.speedKmh}
            </span>
            <span className="font-['Orbitron'] italic font-extrabold text-[7px] sm:text-[8px] text-cyan-300 tracking-tight sm:tracking-wider">
              KM/H
            </span>
          </div>

          <div className="flex flex-col items-end border-l border-white/15 pl-1.5 sm:pl-2">
            <div className="font-['Orbitron'] italic font-black text-[9px] sm:text-xs tracking-tight sm:tracking-wider text-white leading-none whitespace-nowrap">
              LAP <span className="text-cyan-400">{telemetry.lapCount}</span>/3
            </div>
            <div className="font-mono font-bold text-[8px] sm:text-[11px] text-amber-300 tabular-nums tracking-tight mt-0.5 leading-none whitespace-nowrap">
              {formatRaceTime(telemetry.totalRaceTime || telemetry.currentLapTime)}
            </div>
          </div>
        </div>
      </header>

      {/* SLEEK TRANSLUCENT CORNER CIRCUIT MINI-MAP HUD (Top-Right below Speedometer) */}
      {Array.isArray(telemetry.minimapPath) && telemetry.minimapPath.length > 4 && (
        <div className="fixed right-3 sm:right-4 top-14 sm:top-16 z-20 pointer-events-none flex flex-col items-end gap-1">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-slate-950/65 border border-white/15 p-1.5 shadow-lg">
            <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible">
              <polygon
                points={telemetry.minimapPath.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
                fill="none"
                stroke="rgba(148, 163, 184, 0.35)"
                strokeWidth="7"
                strokeLinejoin="round"
              />
              <polygon
                points={telemetry.minimapPath.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
                fill="none"
                stroke="rgba(226, 232, 240, 0.72)"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              {/* Active AI Rival Dots */}
              {activeModeId !== 'time_attack' &&
                telemetry.rivals.map((rival) => {
                  if (
                    rival.eliminated ||
                    typeof rival.mapX !== 'number' ||
                    typeof rival.mapY !== 'number'
                  ) {
                    return null;
                  }
                  return (
                    <circle
                      key={`mm_${rival.id}`}
                      cx={rival.mapX}
                      cy={rival.mapY}
                      r={rival.isLeader ? 4.4 : 3.6}
                      fill={rival.isLeader ? '#f43f5e' : rival.color}
                      stroke="#0f172a"
                      strokeWidth="1.2"
                    />
                  );
                })}
              {/* Player Dot (High-Contrast Gold/White) */}
              {telemetry.playerMapPos && (
                <circle
                  cx={telemetry.playerMapPos[0]}
                  cy={telemetry.playerMapPos[1]}
                  r="5.0"
                  fill="#fbbf24"
                  stroke="#ffffff"
                  strokeWidth="1.8"
                />
              )}
            </svg>
          </div>
        </div>
      )}

      {/* ELIMINATION ROUND STATUS ALERT ONLY (Zero distracting NEAR MISS / TAKEDOWN / DRIFT BOOST text banners!) */}
      {activeModeId === 'elimination' && telemetry.actionBanner && telemetry.countdownStep === 0 && (
        <div className="fixed top-12 sm:top-14 inset-x-0 pointer-events-none flex justify-center z-40 px-4">
          <div
            className="px-3 py-0.5 rounded-lg bg-slate-950/85 border font-['Orbitron'] italic font-black text-[10px] sm:text-xs tracking-widest uppercase shadow-xl backdrop-blur-sm"
            style={{
              borderColor: telemetry.actionBannerColor || '#f97316',
              color: telemetry.actionBannerColor || '#f97316',
            }}
          >
            {telemetry.actionBanner}
          </div>
        </div>
      )}

      {/* CENTER F1 START COUNTDOWN OVERLAY */}
      {telemetry.countdownStep > 0 && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-40">
          <div
            className="font-['Orbitron'] italic font-black text-7xl sm:text-8xl text-white animate-pulse"
            style={{
              textShadow:
                '0 0 32px rgba(255, 59, 48, 0.9), 0 6px 20px rgba(0, 0, 0, 0.95)',
            }}
          >
            {telemetry.countdownStep}
          </div>
        </div>
      )}

      {/* ASPHALT 9 CLEAN ERGONOMIC MOBILE CONTROLS (ZERO OVERLAP EVEN ON 340PX PORTRAIT!) */}
      <div className="w-full flex items-end justify-between pb-1.5 sm:pb-2 pointer-events-none">
        {/* BOTTOM-LEFT: CLEAN STEERING ARROWS (Touch Mode) OR TILT / GYRO INDICATOR (Tilt Mode) */}
        {appSettings.controlMode === 'tilt' ? (
          <div
            className="pointer-events-auto flex flex-col items-start gap-1.5 px-3 py-2 rounded-2xl bg-slate-950/70 border border-cyan-400/40 backdrop-blur-sm shadow-lg select-none"
            role="status"
            aria-label="Tilt Steering Active"
            onPointerDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const norm = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2.2));
              manualTouchTiltActiveRef.current = true;
              setTiltSteerNormalized(norm);
              window.__theRaceEngine?.setAnalogSteer?.(norm);
              e.currentTarget.setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!manualTouchTiltActiveRef.current) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const norm = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2.2));
              setTiltSteerNormalized(norm);
              window.__theRaceEngine?.setAnalogSteer?.(norm);
            }}
            onPointerUp={() => {
              manualTouchTiltActiveRef.current = false;
              setTiltSteerNormalized(0);
              window.__theRaceEngine?.setAnalogSteer?.(0);
            }}
            onPointerCancel={() => {
              manualTouchTiltActiveRef.current = false;
              setTiltSteerNormalized(0);
              window.__theRaceEngine?.setAnalogSteer?.(0);
            }}
          >
            <div className="w-28 sm:w-32 flex items-center justify-between gap-2">
              <span className="font-['Orbitron'] italic font-bold text-[10px] sm:text-xs text-cyan-300 uppercase tracking-wider">
                GYRO
              </span>
              <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                {Math.round(tiltSteerNormalized * 100)}%
              </span>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  recenterGyro();
                }}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-white/15 text-[9px] font-semibold text-cyan-300 cursor-pointer"
              >
                Center
              </button>
            </div>
            <div className="w-28 sm:w-32 h-2 rounded-full bg-slate-900 border border-white/15 relative overflow-hidden">
              <div className="absolute inset-y-0 left-1/2 w-[1px] bg-white/25" />
              <div
                className="absolute top-0 bottom-0 w-3.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] transition-transform duration-75"
                style={{
                  left: '50%',
                  transform: `translateX(${(tiltSteerNormalized * 50 - 7).toFixed(1)}px)`,
                }}
              />
            </div>
          </div>
        ) : (
          <div
            className="pointer-events-auto flex items-center gap-2 sm:gap-3"
            role="group"
            aria-label="Steering Controls"
          >
            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('left', true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('left', false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('left', false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                setDirectionState('left', true);
              }}
              onMouseUp={() => setDirectionState('left', false)}
              onMouseLeave={() => setDirectionState('left', false)}
              aria-label="Steer Left"
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center border-2 transition-transform select-none touch-none cursor-pointer backdrop-blur-sm ${
                activeControls.left
                  ? 'bg-cyan-400/50 border-cyan-200 text-white scale-95 shadow-[0_0_24px_rgba(0,240,255,0.85)]'
                  : 'bg-slate-950/45 border-white/25 text-white/95 shadow-lg'
              }`}
            >
              <svg
                className="w-8 h-8 sm:w-10 sm:h-10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15.5 18.5L8.5 12l7-6.5" />
              </svg>
            </button>

            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('right', true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('right', false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('right', false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                setDirectionState('right', true);
              }}
              onMouseUp={() => setDirectionState('right', false)}
              onMouseLeave={() => setDirectionState('right', false)}
              aria-label="Steer Right"
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center border-2 transition-transform select-none touch-none cursor-pointer backdrop-blur-sm ${
                activeControls.right
                  ? 'bg-cyan-400/50 border-cyan-200 text-white scale-95 shadow-[0_0_24px_rgba(0,240,255,0.85)]'
                  : 'bg-slate-950/45 border-white/25 text-white/95 shadow-lg'
              }`}
            >
              <svg
                className="w-8 h-8 sm:w-10 sm:h-10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M8.5 18.5L15.5 12l-7-6.5" />
              </svg>
            </button>
          </div>
        )}

        {/* BOTTOM-CENTER: ULTRA-CLEAN SLIM DRIFT CHARGE BAR (Zero flashing text clutter) */}
        {telemetry.isDrifting && (
          <div className="pointer-events-none flex flex-col items-center mb-1.5">
            <div className="w-20 sm:w-24 h-1.5 rounded-full bg-slate-950/80 border border-white/20 overflow-hidden shadow-md">
              <div
                className={`h-full transition-all duration-75 ${
                  driftBoostTier >= 3
                    ? 'bg-gradient-to-r from-fuchsia-500 via-pink-400 to-white'
                    : driftBoostTier === 2
                      ? 'bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-200'
                      : driftBoostTier === 1
                        ? 'bg-gradient-to-r from-cyan-400 via-sky-300 to-white'
                        : 'bg-gradient-to-r from-amber-500 to-yellow-300'
                }`}
                style={{ width: `${driftFillPct}%` }}
              />
            </div>
          </div>
        )}

        {/* BOTTOM-RIGHT: AUTO-GAS (BRAKE + SHOCK) OR MANUAL PEDAL (BRAKE left, SHOCK directly ABOVE GAS pedal) */}
        <div
          className="pointer-events-auto flex items-end gap-2 sm:gap-3"
          role="group"
          aria-label="Driving Controls"
        >
          {/* OPTIONAL COMPACT BRAKE / HAIRPIN FLICK BUTTON */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDirectionState('drift', true);
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDirectionState('drift', false);
            }}
            onTouchCancel={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDirectionState('drift', false);
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              setDirectionState('drift', true);
            }}
            onMouseUp={() => setDirectionState('drift', false)}
            onMouseLeave={() => setDirectionState('drift', false)}
            aria-label="Brake or Tight Hairpin Flick"
            className={`w-13 h-13 sm:w-16 sm:h-16 rounded-2xl flex flex-col items-center justify-center border-2 transition-transform select-none touch-none cursor-pointer backdrop-blur-sm ${
              activeControls.drift
                ? 'bg-rose-500/55 border-rose-200 text-white scale-95 shadow-[0_0_20px_rgba(244,63,94,0.85)]'
                : 'bg-slate-950/45 border-white/25 text-slate-300 shadow-lg'
            }`}
          >
            <span className="font-['Orbitron'] italic font-black text-[9px] sm:text-[10px] tracking-wider uppercase leading-none">
              BRAKE
            </span>
          </button>

          {/* RIGHT COLUMN: In Manual Pedal mode, stack SHOCK directly ABOVE the Gas Pedal */}
          <div className="flex flex-col items-center gap-2">
            {/* NITRO / PURPLE SHOCKWAVE BUTTON */}
            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleNitroTrigger(true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleNitroTrigger(false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleNitroTrigger(false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                handleNitroTrigger(true);
              }}
              onMouseUp={() => handleNitroTrigger(false)}
              onMouseLeave={() => handleNitroTrigger(false)}
              aria-label="Nitro and Shockwave Boost"
              className={`relative overflow-hidden rounded-2xl flex flex-col items-center justify-center border-2 transition-transform select-none touch-none cursor-pointer backdrop-blur-sm ${
                autoGasEnabled
                  ? 'w-16 h-16 sm:w-20 sm:h-20'
                  : 'w-14 h-14 sm:w-18 sm:h-16'
              } ${
                isShockwave
                  ? 'bg-fuchsia-500/90 border-white text-white scale-95 shadow-[0_0_28px_rgba(232,121,249,0.98)]'
                  : activeControls.nitro || isBoosting
                    ? 'bg-amber-400/90 border-white text-slate-950 scale-95 shadow-[0_0_24px_rgba(251,191,36,0.95)]'
                    : shockwaveReady
                      ? 'bg-fuchsia-950/75 border-fuchsia-400 text-fuchsia-200 shadow-[0_0_18px_rgba(232,121,249,0.6)] animate-pulse'
                      : nitroReady
                        ? 'bg-slate-950/55 border-cyan-400/80 text-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.35)]'
                        : 'bg-slate-950/45 border-slate-500/50 text-slate-400 shadow-lg'
              }`}
            >
              <div
                className={`absolute inset-x-0 bottom-0 pointer-events-none transition-all duration-150 ${
                  shockwaveReady || isShockwave
                    ? 'bg-gradient-to-t from-fuchsia-500/60 via-purple-500/50 to-cyan-400/40'
                    : 'bg-gradient-to-t from-cyan-500/45 to-amber-400/30'
                }`}
                style={{ height: `${nitroPercent}%` }}
              />
              <svg
                className="relative z-10 w-5 h-5 sm:w-6 sm:h-6"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M13.5 2L5.5 13h5.5l-1.5 9 8.5-11.5h-5.5L13.5 2z" />
              </svg>
              <span className="relative z-10 font-['Orbitron'] italic font-black text-[8px] sm:text-[9px] tracking-wider uppercase mt-0.5">
                {shockwaveReady || isShockwave ? 'SHOCK' : `${nitroPercent}%`}
              </span>
            </button>

            {/* OPTIONAL MANUAL GAS PEDAL (DIRECTLY BELOW SHOCK BUTTON WHEN AUTO GAS IS OFF) */}
            {!autoGasEnabled && (
              <button
                type="button"
                onTouchStart={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDirectionState('forward', true);
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDirectionState('forward', false);
                }}
                onTouchCancel={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDirectionState('forward', false);
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setDirectionState('forward', true);
                }}
                onMouseUp={() => setDirectionState('forward', false)}
                onMouseLeave={() => setDirectionState('forward', false)}
                aria-label="Accelerate"
                className={`w-14 h-20 sm:w-18 sm:h-24 rounded-2xl flex items-center justify-center border-2 transition-transform select-none touch-none cursor-pointer backdrop-blur-sm ${
                  activeControls.forward
                    ? 'bg-emerald-400/55 border-emerald-200 text-white scale-95 shadow-[0_0_24px_rgba(16,185,129,0.9)]'
                    : 'bg-slate-950/50 border-emerald-400/75 text-emerald-300 shadow-lg'
                }`}
              >
                <svg
                  className="w-8 h-12 sm:w-10 sm:h-16"
                  viewBox="0 0 40 60"
                  fill="none"
                >
                  <path
                    d="M9 10C9 6.68629 11.6863 4 15 4H27C30.3137 4 33 6.68629 33 10L31 50C31 53.3137 28.3137 56 25 56H13C9.68629 56 7 53.3137 7 50L9 10Z"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    fill="currentColor"
                    fillOpacity="0.16"
                  />
                  <path
                    d="M14.5 22L20 15.5L25.5 22"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M14.5 31L20 24.5L25.5 31"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.85"
                  />
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
