import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AppSettings,
  BodyKitSpec,
  DEFAULT_APP_SETTINGS,
  DEFAULT_DRIVER_PROFILE,
  DRIVER_TITLES,
  DriverProfileState,
  MapSpec,
  RaceModeId,
  RaceTelemetry,
} from '../types/game';
import {
  requestMotionSensorPermissions,
  subscribeTiltSteering,
} from '../utils/motionSensor';
import { BossBadgeIcon } from './BossBadgeIcon';

interface RaceHUDProps {
  telemetry: RaceTelemetry;
  equippedKit: BodyKitSpec;
  currentMap?: MapSpec;
  raceMode?: RaceModeId;
  appSettings?: AppSettings;
  driverProfile?: DriverProfileState;
  resumeCountdownLabel?: string | null;
  onOpenMenu: () => void;
  onOpenSettings: () => void;
  onToggleMute?: () => void;
  onTriggerFinishDemo: () => void;
}

const SHUTO_TACH_START_DEG = 158;
const SHUTO_TACH_END_DEG = 392;
const SHUTO_TACH_SPAN_DEG = SHUTO_TACH_END_DEG - SHUTO_TACH_START_DEG;
const SHUTO_TACH_COUNT = 54;
const SHUTO_TACH_TICKS = Array.from({ length: SHUTO_TACH_COUNT }, (_, idx) => {
  const f = idx / SHUTO_TACH_COUNT;
  const rad = ((SHUTO_TACH_START_DEG + f * SHUTO_TACH_SPAN_DEG) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    idx,
    f,
    x1: Number((50 + cos * 37.5).toFixed(2)),
    y1: Number((50 + sin * 37.5).toFixed(2)),
    x2: Number((50 + cos * 44.5).toFixed(2)),
    y2: Number((50 + sin * 44.5).toFixed(2)),
    isRedline: f >= 0.87,
  };
});

function computeShutoDialState(rawSpeedKmh: number): {
  speed: number;
  padded: string;
  leadingZeros: number;
  gear: string;
  charge: number;
} {
  const speed = Math.max(0, Math.round(rawSpeedKmh || 0));
  const speedStr = String(Math.min(999, speed));
  const padded = speedStr.padStart(3, '0');
  const leadingZeros = Math.max(0, 3 - speedStr.length);
  let gear = 'N';
  let charge = 0.08;
  if (speed < 2) {
    gear = 'N';
    charge = 0.08;
  } else if (speed < 48) {
    gear = '1';
    charge = 0.22 + (speed / 48) * 0.72;
  } else if (speed < 86) {
    gear = '2';
    charge = 0.38 + ((speed - 48) / 38) * 0.56;
  } else if (speed < 126) {
    gear = '3';
    charge = 0.44 + ((speed - 86) / 40) * 0.5;
  } else if (speed < 164) {
    gear = '4';
    charge = 0.48 + ((speed - 126) / 38) * 0.46;
  } else if (speed < 200) {
    gear = '5';
    charge = 0.52 + ((speed - 164) / 36) * 0.42;
  } else {
    gear = '6';
    charge = Math.min(1, 0.58 + ((speed - 200) / 55) * 0.42);
  }
  return { speed, padded, leadingZeros, gear, charge };
}

const RaceHUDInner: React.FC<RaceHUDProps> = ({
  telemetry: initialTelemetry,
  raceMode,
  appSettings = DEFAULT_APP_SETTINGS,
  driverProfile = DEFAULT_DRIVER_PROFILE,
  resumeCountdownLabel = null,
  onOpenSettings,
  onToggleMute,
}) => {
  // Decoupled live telemetry state: subscribes directly to the 3D engine at 15Hz
  // so root App.tsx never re-renders during active racing.
  const [telemetry, setLiveTelemetry] = useState<RaceTelemetry>(initialTelemetry);

  useEffect(() => {
    setLiveTelemetry(initialTelemetry);
  }, [initialTelemetry]);

  useEffect(() => {
    let unsub: (() => void) | null = null;
    const attach = () => {
      const engine = window.__theRaceEngine;
      if (!engine || typeof engine.onTelemetry !== 'function') return false;
      unsub = engine.onTelemetry((data) => {
        setLiveTelemetry(data);
      });
      return true;
    };
    if (!attach()) {
      const id = window.setInterval(() => {
        if (attach()) window.clearInterval(id);
      }, 80);
      return () => {
        window.clearInterval(id);
        if (unsub) unsub();
      };
    }
    return () => {
      if (unsub) unsub();
    };
  }, []);

  const activeModeId: RaceModeId = telemetry.modeId || raceMode || 'circuit';
  const hasRivals: boolean = telemetry.modeConfig
    ? Boolean(telemetry.modeConfig.hasRivals)
    : activeModeId !== 'time_attack' && activeModeId !== 'highway_rush';
  const equippedTitleSpec =
    DRIVER_TITLES.find((t) => t.id === driverProfile.equippedTitleId) || DRIVER_TITLES[0];
  const equippedBossBadgeId =
    driverProfile.equippedBossBadgeId &&
    driverProfile.rivalBossBadges?.[driverProfile.equippedBossBadgeId] === 'unlocked'
      ? driverProfile.equippedBossBadgeId
      : null;
  const isFinishCelebration = Boolean(
    telemetry.finishCelebrationActive && hasRivals && activeModeId !== 'highway_rush'
  );
  const finishCelebrationRank = telemetry.finishCelebrationRank || telemetry.positionRank || 1;
  const [activeControls, setActiveControls] = useState<{
    left: boolean;
    right: boolean;
    forward: boolean;
    backward: boolean;
    drift: boolean;
  }>({
    left: false,
    right: false,
    forward: false,
    backward: false,
    drift: false,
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

  const [tiltSteerNormalized, setTiltSteerNormalized] = useState<number>(0);
  const recenterSensorRef = useRef<(() => void) | null>(null);
  const prevCountdownRef = useRef<number>(telemetry.countdownStep);

  const recenterTilt = useCallback(() => {
    window.__theRaceEngine?.playUiClick?.('click');
    recenterSensorRef.current?.();
    setTiltSteerNormalized(0);
    window.__theRaceEngine?.setAnalogSteer?.(0);
  }, []);

  // Auto-calibrate tilt baseline when the race countdown finishes (3-2-1 -> GO!)
  useEffect(() => {
    const prev = prevCountdownRef.current;
    prevCountdownRef.current = telemetry.countdownStep;
    if (appSettings.controlMode === 'tilt' && prev > 0 && telemetry.countdownStep <= 0) {
      recenterSensorRef.current?.();
      setTiltSteerNormalized(0);
      window.__theRaceEngine?.setAnalogSteer?.(0);
    }
  }, [telemetry.countdownStep, appSettings.controlMode]);

  // Calibrated landscape-aware Tilt Steering subscription
  useEffect(() => {
    if (appSettings.controlMode !== 'tilt') {
      window.__theRaceEngine?.setAnalogSteer?.(null);
      setTiltSteerNormalized(0);
      recenterSensorRef.current = null;
      return;
    }

    const sub = subscribeTiltSteering(
      appSettings.steeringSensitivity,
      ({ steerNormalized }) => {
        setTiltSteerNormalized(steerNormalized);
        window.__theRaceEngine?.setAnalogSteer?.(steerNormalized);
      }
    );
    recenterSensorRef.current = sub.recenter;

    const handleFirstTouchPermission = () => {
      requestMotionSensorPermissions().catch(() => {});
    };
    window.addEventListener('touchstart', handleFirstTouchPermission, { once: true, passive: true });

    return () => {
      window.removeEventListener('touchstart', handleFirstTouchPermission);
      sub.unsubscribe();
      recenterSensorRef.current = null;
      window.__theRaceEngine?.setAnalogSteer?.(null);
    };
  }, [appSettings.controlMode, appSettings.steeringSensitivity]);

  const playerTagRef = useRef<HTMLDivElement | null>(null);
  const rivalTagRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const rivalArrowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Track exact fuel refill popup next to the vertical fuel gauge (+1.6s, +2.2s 2-WAY, +3.0s 5×, +4.0s GATE)
  const lastFuelPopupSeqRef = useRef<number>(0);
  const [fuelGainPopup, setFuelGainPopup] = useState<{
    seq: number;
    amountSec: number;
    badgeLabel: 'GATE' | '5×' | '2-WAY' | null;
  } | null>(null);

  useEffect(() => {
    const seq = telemetry.trafficLastFuelGainSeq ?? telemetry.trafficNearMissSeq ?? 0;
    const addSec = telemetry.trafficLastFuelAddSec || 0;
    const label = telemetry.trafficLastFuelGainLabel ?? null;
    if (activeModeId !== 'highway_rush' || seq <= 0) {
      if (seq === 0 && lastFuelPopupSeqRef.current !== 0) {
        lastFuelPopupSeqRef.current = 0;
        setFuelGainPopup(null);
      }
      return;
    }
    if (seq !== lastFuelPopupSeqRef.current && addSec > 0.05) {
      lastFuelPopupSeqRef.current = seq;
      setFuelGainPopup({ seq, amountSec: addSec, badgeLabel: label });
      const tid = window.setTimeout(() => {
        setFuelGainPopup((curr) => (curr && curr.seq === seq ? null : curr));
      }, 1180);
      return () => window.clearTimeout(tid);
    }
  }, [
    activeModeId,
    telemetry.trafficLastFuelGainSeq,
    telemetry.trafficNearMissSeq,
    telemetry.trafficLastFuelAddSec,
    telemetry.trafficLastFuelGainLabel,
  ]);

  // Always subscribe to per-frame 3D-to-2D roof anchor projection so the player's translucent car tag sticks to the car roof cleanly
  useEffect(() => {
    let unsub: (() => void) | null = null;
    const attach = () => {
      const engine = window.__theRaceEngine;
      if (!engine?.onOverheadTagsFrame) return false;
      unsub = engine.onOverheadTagsFrame((frame) => {
        const pEl = playerTagRef.current;
        if (pEl) {
          if (frame.player.visible) {
            pEl.style.visibility = 'visible';
            pEl.style.transform = `translate3d(${frame.player.xPx.toFixed(1)}px, ${frame.player.yPx.toFixed(1)}px, 0) translate(-50%, -132%)`;
          } else {
            pEl.style.visibility = 'hidden';
          }
        }

        if (!appSettings.showOverheadTags) return;

        const activeIds = new Set<string>();
        for (let i = 0; i < frame.rivals.length; i++) {
          const tag = frame.rivals[i];
          activeIds.add(tag.id);
          const el = rivalTagRefs.current[tag.id];
          if (!el) continue;

          if (!tag.visible) {
            el.style.visibility = 'hidden';
            continue;
          }

          el.style.visibility = 'visible';
          el.style.opacity = (tag.opacity ?? 0.94).toFixed(2);
          el.style.transform = `translate3d(${tag.xPx.toFixed(1)}px, ${tag.yPx.toFixed(1)}px, 0) translate(-50%, -100%)`;

          const accent = tag.isLeader ? '#fb7185' : tag.color || '#38bdf8';
          const arrowEl = rivalArrowRefs.current[tag.id];
          if (arrowEl) {
            arrowEl.style.borderTopColor = accent;
          }
        }

        // Hide any stale rival tag elements not present in this frame
        for (const id of Object.keys(rivalTagRefs.current)) {
          if (!activeIds.has(id)) {
            const staleEl = rivalTagRefs.current[id];
            if (staleEl) staleEl.style.visibility = 'hidden';
          }
        }
      });
      return true;
    };

    if (!attach()) {
      const id = window.setInterval(() => {
        if (attach()) window.clearInterval(id);
      }, 90);
      return () => {
        window.clearInterval(id);
        if (unsub) unsub();
      };
    }

    return () => {
      if (unsub) unsub();
    };
  }, [appSettings.showOverheadTags]);

  const isNearMiss = Boolean(telemetry.nearMissActive);
  const driftCharge = telemetry.driftCharge ?? 0;
  const driftBoostTier =
    telemetry.driftBoostTier ??
    (driftCharge >= 0.85 ? 3 : driftCharge >= 0.45 ? 2 : driftCharge >= 0.16 ? 1 : 0);
  const driftFillPct = Math.min(100, Math.round(driftCharge * 100));
  const rank = telemetry.positionRank || 1;

  // Mode-specific live HUD metrics
  const elimTimer = telemetry.eliminationTimer ?? 20.0;
  const elimDanger = activeModeId === 'elimination' && elimTimer <= 5.0 && telemetry.countdownStep === 0;
  const remainingRacers = telemetry.remainingRacers ?? 6;
  const totalDriftScore = telemetry.driftScore ?? 0;
  const currentDriftPts = telemetry.currentDriftPoints ?? 0;
  const driftCombo = telemetry.driftCombo ?? 1;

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
      className="fixed inset-x-0 top-0 h-[100dvh] z-30 pointer-events-none flex flex-col justify-between select-none touch-none overflow-hidden"
      style={{
        paddingTop: 'max(16px, env(safe-area-inset-top))',
        paddingBottom: 'max(26px, calc(env(safe-area-inset-bottom) + 20px))',
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
      }}
    >
      {/* Subtle Nitro Ignition Edge Glow (only active while Nitro fires; zero backdrop-blur) */}
      {(telemetry.boostActive ?? 0) > 0.02 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-20"
          style={{
            background: telemetry.shockwaveActive
              ? 'radial-gradient(ellipse 72% 66% at 50% 50%, transparent 56%, rgba(56,189,248,0.16) 82%, rgba(255,162,58,0.28) 100%)'
              : 'radial-gradient(ellipse 74% 68% at 50% 50%, transparent 58%, rgba(56,189,248,0.14) 84%, rgba(56,189,248,0.24) 100%)',
          }}
        />
      )}

      {/* ASPHALT DRAMATIC BLACKOUT FRAMING (0.07s Dark Impact Pulse + Heavy Edge Vignette + Top/Bottom Cinematic Letterbox Bars) */}
      {((telemetry.crashBlackoutIntensity ?? 0) > 0.01 ||
        (telemetry.crashImpactFlash ?? 0) > 0.01) && (
        <div className="fixed inset-0 pointer-events-none z-25 overflow-hidden">
          {/* Heavy Black Edge-Vignette Darkening so bright sparks, flying debris & tumbling car pop with intense contrast */}
          <div
            className="absolute inset-0"
            style={{
              opacity: Math.min(1, telemetry.crashBlackoutIntensity ?? 0),
              background:
                'radial-gradient(ellipse 56% 52% at 50% 50%, rgba(0, 0, 0, 0.04) 30%, rgba(0, 0, 0, 0.62) 68%, rgba(0, 0, 0, 0.94) 100%)',
            }}
          />
          {/* Crisp 0.07s Dark Impact Pulse Flash right on collision frame */}
          {(telemetry.crashImpactFlash ?? 0) > 0.01 && (
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: 'rgb(2, 6, 16)',
                opacity: Math.min(0.76, (telemetry.crashImpactFlash ?? 0) * 0.76),
              }}
            />
          )}
          {/* Top & Bottom Cinematic Black Letterbox Bars */}
          <div
            className="absolute top-0 inset-x-0 h-[9.5vh] max-h-20 bg-black shadow-[0_8px_24px_rgba(0,0,0,0.95)]"
            style={{
              transform: `translateY(${((Math.min(1, telemetry.crashBlackoutIntensity ?? 0) - 1) * 100).toFixed(1)}%)`,
              willChange: 'transform',
            }}
          />
          <div
            className="absolute bottom-0 inset-x-0 h-[9.5vh] max-h-20 bg-black shadow-[0_-8px_24px_rgba(0,0,0,0.95)]"
            style={{
              transform: `translateY(${((1 - Math.min(1, telemetry.crashBlackoutIntensity ?? 0)) * 100).toFixed(1)}%)`,
              willChange: 'transform',
            }}
          />
        </div>
      )}

      {/* ANIMATED SCREEN-EDGE SHATTERED GLASS + RED DANGER SIDE GLOW (High-Speed Crash Impact) */}
      {(telemetry.shatteredGlassIntensity ?? 0) > 0.01 && (
        <div
          className="fixed inset-0 pointer-events-none z-26 overflow-hidden"
          style={{
            opacity: Math.min(1, telemetry.shatteredGlassIntensity ?? 0),
          }}
        >
          {/* Vivid Red Danger Glow Along Screen Sides & Corners (center stays crystal clear for wrecked car) */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 58% 58% at 50% 50%, transparent 46%, rgba(220, 38, 38, 0.34) 76%, rgba(185, 28, 28, 0.72) 100%)',
              animation: 'crashRedEdgePulse 0.48s ease-in-out infinite',
            }}
          />
          <div
            className="absolute inset-y-0 left-0 w-[18vw] max-w-[140px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(239, 68, 68, 0.72) 0%, rgba(220, 38, 38, 0.32) 45%, transparent 100%)',
              animation: 'crashRedEdgePulse 0.42s ease-in-out infinite',
            }}
          />
          <div
            className="absolute inset-y-0 right-0 w-[18vw] max-w-[140px]"
            style={{
              background:
                'linear-gradient(270deg, rgba(239, 68, 68, 0.72) 0%, rgba(220, 38, 38, 0.32) 45%, transparent 100%)',
              animation: 'crashRedEdgePulse 0.42s ease-in-out infinite',
            }}
          />
          {/* Animated Expanding Windshield Shatter Crack Webs Along All Four Edges */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full"
            style={{
              animation: 'crashGlassBurst 0.36s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              transformOrigin: '50% 50%',
            }}
          >
            {/* Top-Left Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.9">
              <path d="M0,0 L14,13 L25,25 L31,32 M14,13 L26,7 M14,13 L9,29 M0,17 L13,21 L23,35 M8,0 L13,11 M0,34 L10,27 L17,43 M0,48 L7,42" strokeWidth="0.38" />
              <path d="M3,7 L11,3 L21,11 L15,22 L5,25 L2,36" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="0,0 13,5 7,15" fill="rgba(224,242,254,0.26)" stroke="rgba(255,255,255,0.72)" strokeWidth="0.16" />
              <polygon points="13,5 22,11 15,18" fill="rgba(186,230,253,0.16)" stroke="rgba(255,255,255,0.52)" strokeWidth="0.14" />
              <polygon points="0,17 9,20 5,28" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.48)" strokeWidth="0.13" />
            </g>
            {/* Top-Right Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.92">
              <path d="M100,0 L84,14 L73,26 L68,33 M84,14 L73,7 M84,14 L90,30 M100,19 L86,23 L76,37 M91,0 L86,11 M100,37 L89,29 L81,44 M100,51 L93,44" strokeWidth="0.38" />
              <path d="M97,8 L88,4 L78,12 L84,23 L95,27 L98,38" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="100,0 86,6 92,16" fill="rgba(224,242,254,0.28)" stroke="rgba(255,255,255,0.75)" strokeWidth="0.16" />
              <polygon points="86,6 77,12 84,19" fill="rgba(186,230,253,0.16)" stroke="rgba(255,255,255,0.52)" strokeWidth="0.14" />
              <polygon points="100,19 91,22 95,30" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.48)" strokeWidth="0.13" />
            </g>
            {/* Bottom-Left Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.88">
              <path d="M0,100 L17,84 L29,73 M17,84 L28,91 M17,84 L11,68 M0,78 L14,74 L24,62 M10,100 L15,87 M0,61 L11,69" strokeWidth="0.36" />
              <path d="M4,91 L14,96 L23,86 L17,75 L6,72" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="0,100 15,94 8,82" fill="rgba(224,242,254,0.25)" stroke="rgba(255,255,255,0.68)" strokeWidth="0.16" />
              <polygon points="15,94 23,87 16,81" fill="rgba(186,230,253,0.14)" stroke="rgba(255,255,255,0.45)" strokeWidth="0.13" />
            </g>
            {/* Bottom-Right Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.88">
              <path d="M100,100 L82,83 L70,71 M82,83 L72,91 M82,83 L89,67 M100,77 L85,73 L76,60 M89,100 L84,87 M100,60 L88,69" strokeWidth="0.36" />
              <path d="M96,91 L86,96 L77,85 L83,74 L94,71" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="100,100 85,93 92,81" fill="rgba(224,242,254,0.26)" stroke="rgba(255,255,255,0.68)" strokeWidth="0.16" />
              <polygon points="85,93 77,86 84,80" fill="rgba(186,230,253,0.14)" stroke="rgba(255,255,255,0.45)" strokeWidth="0.13" />
            </g>
          </svg>
        </div>
      )}

      {/* ROOF-LOCKED OVERHEAD MARKERS (Player translucent title tag always stuck to car roof; rival chevrons optional) */}
      <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden">
        {/* 1. Translucent Equipped Profile Tag (hidden during countdown & when Overhead Tags setting is off) */}
        {appSettings.showOverheadTags &&
          telemetry.countdownStep === 0 &&
          telemetry.cameraMode !== 3 &&
          !isFinishCelebration && (
          <div
            ref={playerTagRef}
            style={{
              left: 0,
              top: 0,
              visibility: 'hidden',
              willChange: 'transform',
              opacity: telemetry.speedKmh > 22 ? 0 : 0.56,
              transformOrigin: 'center bottom',
            }}
            className="absolute flex flex-col items-center transition-opacity duration-300 ease-out"
          >
            <div
              className="flex items-center gap-1 px-2.5 py-[3px] rounded-full bg-slate-950/42 border shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
              style={{
                borderColor: `${equippedTitleSpec.accentHex}66`,
              }}
            >
              {equippedBossBadgeId ? (
                <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={12} />
              ) : (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0 opacity-90"
                  style={{
                    backgroundColor: equippedTitleSpec.accentHex,
                  }}
                />
              )}
              <span
                className="font-['Orbitron'] font-extrabold text-[7.5px] sm:text-[8.5px] tracking-[0.13em] uppercase whitespace-nowrap leading-none"
                style={{
                  color: equippedTitleSpec.accentHex,
                  textShadow: '0 1px 3px rgba(0, 0, 0, 0.92)',
                }}
              >
                {equippedTitleSpec.label}
              </span>
            </div>
            <div
              className="w-0 h-0 border-l-[3px] border-r-[3px] border-t-[3.5px] border-l-transparent border-r-transparent mt-[2px]"
              style={{
                borderTopColor: `${equippedTitleSpec.accentHex}88`,
              }}
            />
          </div>
        )}

        {/* 2. Minimal Arrow-Only AI Rival Location Markers (Gated by Overhead Markers setting) */}
        {appSettings.showOverheadTags &&
          hasRivals &&
          (Array.isArray(telemetry.rivals) && telemetry.rivals.length > 0
            ? telemetry.rivals
            : [
                { id: 'bot_daddy', name: 'DADDY', color: '#ef4444', isLeader: true, distMeters: 25 },
                { id: 'bot_kira', name: 'KIRA', color: '#06b6d4', isLeader: false, distMeters: 20 },
                { id: 'bot_ghost', name: 'GHOST', color: '#a855f7', isLeader: false, distMeters: 15 },
                { id: 'bot_goku', name: 'GOKU', color: '#f59e0b', isLeader: false, distMeters: 10 },
                { id: 'bot_erwin', name: 'ERWIN', color: '#10b981', isLeader: false, distMeters: 5 },
              ]
          ).map((rival) => {
            const rivalAccent = rival.isLeader ? '#fb7185' : rival.color || '#38bdf8';
            return (
              <div
                key={rival.id}
                ref={(el) => {
                  rivalTagRefs.current[rival.id] = el;
                }}
                style={{
                  left: 0,
                  top: 0,
                  visibility: 'hidden',
                  willChange: 'transform, opacity',
                }}
                className="absolute flex flex-col items-center"
              >
                <div
                  ref={(el) => {
                    rivalArrowRefs.current[rival.id] = el;
                  }}
                  className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[7px] border-l-transparent border-r-transparent drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
                  style={{
                    borderTopColor: rivalAccent,
                  }}
                />
              </div>
            );
          })}
      </div>

      {/* TOP BAR: Ultra-Clean Minimal Driving HUD (Pause locked top-left + Speedometer top-right; 100% unobstructed center view) */}
      <header className="flex items-start justify-between gap-1 sm:gap-2 w-full min-w-0">
        {/* Top-Left: Pause Button Locked at top: 16px, left: 16px (+ Position Rank ONLY in Rival races) */}
        <div
          className="fixed z-40 pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0"
          style={{
            top: 'max(16px, env(safe-area-inset-top))',
            left: 'max(16px, env(safe-area-inset-left))',
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              window.__theRaceEngine?.playUiClick('click');
              window.__theRaceEngine?.clearTouchControls();
              onOpenSettings();
            }}
            style={{ touchAction: 'manipulation' }}
            title="Pause & Settings"
            aria-label="Pause and Open Settings"
            className="w-9 h-9 rounded-xl bg-[#08080a]/90 border border-white/24 hover:border-white hover:bg-white hover:text-black text-white flex items-center justify-center cursor-pointer shadow-lg active:scale-95 transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-4 h-4"
              aria-hidden="true"
            >
              <rect x="6" y="5" width="4" height="14" rx="1.2" />
              <rect x="14" y="5" width="4" height="14" rx="1.2" />
            </svg>
          </button>

          {/* Docked Speaker/Mute Audio Toggle cleanly beside Pause (moved off car's right taillight) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              window.__theRaceEngine?.unlockAudio?.();
              if (onToggleMute) {
                onToggleMute();
              } else {
                window.__theRaceEngine?.triggerHornFlash?.();
              }
            }}
            style={{ touchAction: 'manipulation' }}
            title={appSettings.muteAll ? 'Unmute Audio' : 'Mute Audio'}
            aria-label={appSettings.muteAll ? 'Unmute Audio' : 'Mute Audio'}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shadow-lg active:scale-95 transition-colors ${
              appSettings.muteAll
                ? 'bg-white/14 border-white/35 text-white/60 hover:bg-white hover:text-black'
                : 'bg-[#08080a]/90 border-white/24 hover:border-white hover:bg-white hover:text-black text-white'
            }`}
          >
            {appSettings.muteAll ? (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4"
                aria-hidden="true"
              >
                <path d="M11 5L6 9H3v6h3l5 4V5z" />
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4"
                aria-hidden="true"
              >
                <path d="M11 5L6 9H3v6h3l5 4V5z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M18.5 5.5a9 9 0 0 1 0 13" />
              </svg>
            )}
          </button>

          {hasRivals && (
            <div
              className={`flex items-baseline gap-0.5 px-2.5 py-1 rounded-xl bg-gradient-to-r border font-['Orbitron'] italic font-black shadow-lg ${rankBadgeColor}`}
            >
              <span className="text-sm sm:text-lg leading-none">{rank}</span>
              <span className="text-[7px] sm:text-[9px] font-black tracking-wider">
                {rankSuffix}
              </span>
              {telemetry.duelRivalId && (
                <span className="ml-1 text-[8px] font-black tracking-wider opacity-85">
                  1v1
                </span>
              )}
            </div>
          )}
        </div>
        {/* Spacer balancing fixed top-left controls so top-right speedometer stays anchored right */}
        <div className="w-10 h-9 shrink-0" aria-hidden="true" />

        {/* TOP-CENTER: Clean Open Sky (Only Elimination Timer or Drift Score when in those modes) */}
        {(activeModeId === 'elimination' || activeModeId === 'drift') && (
          <div className="fixed top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center justify-center gap-0.5 min-w-0">
            {activeModeId === 'elimination' && (
              <div
                className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-0.5 rounded-xl border shadow-lg transition-colors ${
                  elimDanger
                    ? 'bg-rose-950/92 border-rose-400 text-rose-100 animate-pulse shadow-[0_0_16px_rgba(244,63,94,0.65)]'
                    : 'bg-slate-950/88 border-orange-400/60 text-orange-200'
                }`}
              >
                <div className="flex flex-col leading-none">
                  <span className="font-['Orbitron'] italic font-black text-[7px] sm:text-[8px] tracking-widest uppercase text-orange-300">
                    ELIM
                  </span>
                  <span className="font-mono font-bold text-[9px] sm:text-[10px] text-slate-300 mt-0.5">
                    {remainingRacers}/6
                  </span>
                </div>
                <div className="font-['Orbitron'] italic font-black text-xs sm:text-base tabular-nums leading-none text-white border-l border-white/15 pl-1.5 sm:pl-2">
                  {telemetry.countdownStep > 0 ? 'GO' : `${elimTimer.toFixed(1)}s`}
                </div>
              </div>
            )}

            {activeModeId === 'drift' && (
              <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-0.5 rounded-xl bg-slate-950/90 border border-amber-400/60 shadow-lg min-w-[96px] sm:min-w-[168px]">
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
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* DOMINANT TOP-CENTER NEAR-MISS COMBO (Highway Rush Only — Crisp White & Black Glow, Zero Lane Blocking) */}
        {activeModeId === 'highway_rush' &&
          telemetry.countdownStep === 0 &&
          (telemetry.trafficComboMult || 0) >= 1 && (() => {
            const comboMult = telemetry.trafficComboMult || 1;
            const comboFrac = Math.max(0, Math.min(1, telemetry.trafficComboTimerFrac || 0));
            const seqKey = telemetry.trafficNearMissSeq || 0;
            const barAccent =
              comboMult >= 5
                ? 'bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]'
                : 'bg-white/95 shadow-[0_0_8px_rgba(255,255,255,0.7)]';
            return (
              <div
                className="fixed left-1/2 -translate-x-1/2 z-35 pointer-events-none flex flex-col items-center"
                style={{
                  top: 'max(14px, env(safe-area-inset-top))',
                }}
              >
                <div
                  key={seqKey}
                  style={{
                    animation: 'nearMissComboSlam 0.3s cubic-bezier(0.22, 1, 0.36, 1) forwards',
                  }}
                  className="flex flex-col items-center px-3.5 py-1 rounded-xl bg-black/70 border border-white/35 shadow-[0_0_20px_rgba(255,255,255,0.22),0_8px_22px_rgba(0,0,0,0.9)]"
                >
                  <div className="flex items-baseline gap-2 leading-none">
                    <span
                      className="font-['Orbitron'] italic font-black text-[10px] sm:text-xs tracking-[0.2em] uppercase text-white/90"
                      style={{
                        textShadow: '0 0 10px rgba(255,255,255,0.55), 0 2px 6px rgba(0,0,0,0.98)',
                      }}
                    >
                      COMBO
                    </span>
                    <span
                      style={{
                        animation: 'nearMissMultPunch 0.32s cubic-bezier(0.22, 1, 0.36, 1) forwards',
                        textShadow:
                          '0 0 18px rgba(255,255,255,0.88), 0 0 6px rgba(255,255,255,0.95), 0 3px 10px rgba(0,0,0,0.98)',
                      }}
                      className="font-['Orbitron'] italic font-black text-xl sm:text-2xl text-white tabular-nums leading-none"
                    >
                      ×{comboMult}
                    </span>
                  </div>
                  {/* 3.5s Crisp White-on-Black Combo Decay Bar */}
                  <div className="w-28 sm:w-36 h-1.5 mt-1.5 rounded-full bg-black/90 border border-white/20 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-75 ease-linear ${barAccent}`}
                      style={{ width: `${Math.round(comboFrac * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Top-Right: Clean Circular Speedometer Dial + Sleek Vertical Fuel Gauge (Highway Rush Only) */}
        <div className="flex flex-col items-end gap-2 shrink-0">
          {/* SHUTO-Inspired 54-Segment LED Tachometer Arc + Skewed Digital Speed & Live Gear */}
          {(() => {
            const dial = computeShutoDialState(telemetry.speedKmh || 0);
            const activeColor = dial.charge > 0.92 ? '#ff664d' : '#ffa23a';
            const pointerRad =
              ((SHUTO_TACH_START_DEG + dial.charge * SHUTO_TACH_SPAN_DEG) * Math.PI) / 180;
            const pCos = Math.cos(pointerRad);
            const pSin = Math.sin(pointerRad);
            return (
              <div className="relative w-[70px] h-[70px] sm:w-[86px] sm:h-[86px] rounded-full bg-[#050913]/82 border border-white/30 shadow-[0_8px_22px_rgba(0,0,0,0.72)] flex items-center justify-center shrink-0">
                <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full">
                  {/* Outer subtle bezel ring */}
                  <circle
                    cx="50"
                    cy="50"
                    r="46"
                    fill="none"
                    stroke="rgba(226, 240, 255, 0.22)"
                    strokeWidth="0.9"
                  />
                  {/* 54-segment LED tachometer arc */}
                  {SHUTO_TACH_TICKS.map((t) => (
                    <line
                      key={t.idx}
                      x1={t.x1}
                      y1={t.y1}
                      x2={t.x2}
                      y2={t.y2}
                      stroke={
                        t.f < dial.charge
                          ? activeColor
                          : t.isRedline
                            ? 'rgba(250, 87, 75, 0.42)'
                            : 'rgba(235, 242, 255, 0.24)'
                      }
                      strokeWidth="1.9"
                      strokeLinecap="butt"
                    />
                  ))}
                  {/* Sweeping RPM marker */}
                  <line
                    x1={(50 + pCos * 34).toFixed(2)}
                    y1={(50 + pSin * 34).toFixed(2)}
                    x2={(50 + pCos * 47.5).toFixed(2)}
                    y2={(50 + pSin * 47.5).toFixed(2)}
                    stroke="#ffffff"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Skewed 3-Digit Digital Speed + KM/H + Gear Box */}
                <div className="relative z-10 flex flex-col items-center justify-center pt-1.5 leading-none">
                  <div
                    className="font-['Orbitron'] font-black text-[15px] sm:text-[19px] tabular-nums tracking-tight leading-none -skew-x-[10deg]"
                    style={{ textShadow: '0 2px 6px rgba(0, 0, 0, 0.95)' }}
                  >
                    {dial.leadingZeros > 0 && (
                      <span className="text-white/25">
                        {dial.padded.slice(0, dial.leadingZeros)}
                      </span>
                    )}
                    <span className="text-white">
                      {dial.padded.slice(dial.leadingZeros)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 mt-1">
                    <span className="font-['Orbitron'] font-bold text-[5.5px] sm:text-[6.5px] text-slate-300/85 tracking-wider">
                      KM/H
                    </span>
                    <span
                      className="inline-flex items-center justify-center min-w-[13px] sm:min-w-[16px] px-1 py-[1px] rounded-[3px] -skew-x-[10deg] font-['Orbitron'] font-black text-[7.5px] sm:text-[9px] leading-none text-[#050913] tabular-nums"
                      style={{ backgroundColor: activeColor }}
                    >
                      {dial.gear}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* SLEEK VERTICAL FUEL GAUGE + ANIMATED +1.0s / +2.0s REFILL POPUP (Highway Rush Only, ZERO backdrop-blur) */}
          {activeModeId === 'highway_rush' && (() => {
            const fuelMaxSec =
              typeof telemetry.trafficFuelMaxSec === 'number' && telemetry.trafficFuelMaxSec > 0
                ? telemetry.trafficFuelMaxSec
                : 18.0;
            const fuelSec =
              typeof telemetry.trafficFuelSec === 'number' ? telemetry.trafficFuelSec : fuelMaxSec;
            const fuelFrac =
              typeof telemetry.trafficFuelFrac === 'number'
                ? Math.max(0, Math.min(1, telemetry.trafficFuelFrac))
                : 1.0;
            const refillFlash = (telemetry.trafficFuelRefillFlash || 0) > 0.05;
            const isCritical = fuelSec < 3.0;
            const isWarn = !isCritical && fuelSec < 5.0;

            const borderClass = refillFlash
              ? 'border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.55)]'
              : isCritical
                ? 'border-rose-500 animate-pulse shadow-[0_0_14px_rgba(244,63,94,0.55)]'
                : isWarn
                  ? 'border-amber-400/85'
                  : 'border-white/20';

            const fuelBarClass = refillFlash
              ? 'bg-gradient-to-t from-emerald-500 to-emerald-300'
              : isCritical
                ? 'bg-gradient-to-t from-rose-600 to-rose-400'
                : isWarn
                  ? 'bg-gradient-to-t from-amber-500 to-amber-300'
                  : 'bg-gradient-to-t from-cyan-500 to-emerald-300';

            const textClass = refillFlash
              ? 'text-emerald-300'
              : isCritical
                ? 'text-rose-300'
                : isWarn
                  ? 'text-amber-300'
                  : 'text-cyan-200';

            return (
              <div className="relative flex items-center">
                {/* Animated Emerald/White Fuel Refill Popup (+1.6s / +2.2s / +3.0s / +4.0s) Right Next to Vertical Fuel Gauge */}
                {fuelGainPopup && (
                  <div
                    key={fuelGainPopup.seq}
                    style={{
                      animation: 'fuelGaugeGainPop 1.15s cubic-bezier(0.22, 1, 0.36, 1) forwards',
                    }}
                    className={`absolute right-full mr-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2.5 py-1 rounded-lg border shadow-lg pointer-events-none flex items-center gap-1 ${
                      fuelGainPopup.badgeLabel === 'GATE'
                        ? 'bg-white border-emerald-400 text-black shadow-[0_0_20px_rgba(52,211,153,0.85)]'
                        : fuelGainPopup.badgeLabel === '5×'
                          ? 'bg-emerald-950/95 border-emerald-300 text-emerald-200 shadow-[0_0_18px_rgba(16,185,129,0.75)]'
                          : 'bg-zinc-950/95 border-emerald-400/90 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.55)]'
                    }`}
                  >
                    <span className="font-['Orbitron'] italic font-black text-xs sm:text-sm tabular-nums leading-none">
                      +{fuelGainPopup.amountSec.toFixed(1)}s
                    </span>
                    {fuelGainPopup.badgeLabel && (
                      <span
                        className={`font-['Orbitron'] font-bold text-[8px] uppercase tracking-wider leading-none ${
                          fuelGainPopup.badgeLabel === 'GATE'
                            ? 'text-emerald-700'
                            : fuelGainPopup.badgeLabel === '5×'
                              ? 'text-amber-300'
                              : 'text-cyan-300'
                        }`}
                      >
                        {fuelGainPopup.badgeLabel}
                      </span>
                    )}
                  </div>
                )}

                {/* Vertical Fuel Tube Housing */}
                <div
                  className={`w-[40px] sm:w-[44px] rounded-xl bg-[#08080a]/90 border px-1.5 py-1.5 flex flex-col items-center gap-1 shadow-lg transition-colors duration-150 ${borderClass}`}
                  aria-label="Vertical Fuel Gauge"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`w-3 h-3 shrink-0 ${textClass}`}
                    aria-hidden="true"
                  >
                    <path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17" />
                    <path d="M15 11h2a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2v0a2 2 0 0 0 2-2V9.8a2 2 0 0 0-.6-1.4L19 5" />
                    <path d="M6 7h6v4H6z" />
                  </svg>

                  {/* Vertical Bottom-to-Top Fill Tube */}
                  <div className="relative w-2.5 sm:w-3 h-[58px] lg:h-[78px] rounded-full bg-white/10 border border-white/15 overflow-hidden flex items-end p-[1px]">
                    <div
                      className={`w-full rounded-full transition-[height] duration-75 ease-linear ${fuelBarClass}`}
                      style={{ height: `${Math.round(fuelFrac * 100)}%` }}
                    />
                  </div>

                  {/* Live Tabular-Nums Seconds Readout */}
                  <span
                    className={`font-mono font-extrabold text-[9.5px] sm:text-[10px] tabular-nums leading-none tracking-tight ${textClass}`}
                  >
                    {fuelSec.toFixed(1)}s
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      </header>

      {/* OPTIONAL CORNER CIRCUIT MINI-MAP HUD (Hidden by default for clean screen; toggleable in Settings) */}
      {appSettings.showMinimap &&
        Array.isArray(telemetry.minimapPath) &&
        telemetry.minimapPath.length > 4 && (
        <div className="fixed right-3 sm:right-4 top-18 sm:top-23 z-20 pointer-events-none flex flex-col items-end gap-1">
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
              {hasRivals &&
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

      {/* ASPHALT 8 BOLD GOLDEN-YELLOW RIGHT-SIDE KNOCKDOWN COMBO CALLOUT + EQUIPPED PROFILE TAG */}
      {telemetry.knockdownFlashActive &&
        (telemetry.knockdownComboCount ?? 0) > 0 &&
        telemetry.countdownStep === 0 && (
          <div className="fixed right-3 sm:right-5 top-[40%] -translate-y-1/2 z-40 pointer-events-none flex flex-col items-end">
            <div className="flex flex-col items-end px-3.5 py-2 rounded-xl bg-gradient-to-l from-amber-500/30 via-yellow-500/20 to-slate-950/90 border-r-4 border-y border-l border-amber-300/90 shadow-[0_0_28px_rgba(250,204,21,0.55)] -skew-x-12">
              <div className="flex items-center gap-1.5 skew-x-12 mb-0.5 leading-none">
                {equippedBossBadgeId && (
                  <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={16} glow />
                )}
                <span
                  className="px-1.5 py-[2px] rounded-full bg-slate-950/80 border font-['Orbitron'] font-extrabold text-[7px] sm:text-[8px] tracking-[0.12em] uppercase"
                  style={{
                    color: equippedTitleSpec.accentHex,
                    borderColor: `${equippedTitleSpec.accentHex}66`,
                  }}
                >
                  {equippedTitleSpec.label}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 skew-x-12 leading-none">
                <span
                  className="font-['Orbitron'] italic font-black text-sm sm:text-xl tracking-wider uppercase text-amber-300"
                  style={{
                    textShadow:
                      '0 0 16px rgba(250, 204, 21, 0.92), 0 2px 6px rgba(0, 0, 0, 0.96)',
                  }}
                >
                  KNOCKDOWN
                </span>
                <span
                  className="font-['Orbitron'] italic font-black text-lg sm:text-2xl text-white tabular-nums"
                  style={{
                    textShadow:
                      '0 0 18px rgba(251, 191, 36, 0.98), 0 2px 6px rgba(0, 0, 0, 0.98)',
                  }}
                >
                  ×{telemetry.knockdownComboCount}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-1 skew-x-12 leading-none">
                <span className="font-['Orbitron'] font-extrabold text-[8px] sm:text-[10px] tracking-widest uppercase text-amber-100">
                  {telemetry.knockdownType || 'TAKEDOWN'}
                  {telemetry.knockdownVictimName ? ` · ${telemetry.knockdownVictimName}` : ''}
                </span>
              </div>
            </div>
          </div>
        )}

      {/* UNIFIED NON-OVERLAPPING TOP-CENTER CALLOUT STACK (Strictly suppressed in Highway Rush to keep center lanes 100% unobstructed) */}
      {activeModeId !== 'highway_rush' &&
        telemetry.countdownStep === 0 &&
        (Boolean(telemetry.stuntCalloutText) ||
          Boolean(telemetry.closeDodgeActive) ||
          isNearMiss ||
          (activeModeId === 'elimination' && Boolean(telemetry.actionBanner))) && (
          <div className="fixed top-12 sm:top-14 inset-x-0 pointer-events-none flex flex-col items-center gap-1.5 z-40 px-4">
            {/* 1. Primary Stunt / Wreck / Barrel Takedown Callout */}
            {telemetry.stuntCalloutText && (
              <div
                className={`flex items-center gap-2 px-3.5 py-1 rounded-lg bg-slate-950/90 border ${
                  telemetry.stuntCalloutType === 'wall_wreck'
                    ? 'border-rose-400/95 shadow-[0_0_24px_rgba(244,63,94,0.85)]'
                    : telemetry.stuntCalloutType === 'barrel_takedown'
                      ? 'border-orange-400/95 shadow-[0_0_24px_rgba(249,115,22,0.88)]'
                      : telemetry.stuntCalloutType === 'barrel'
                        ? 'border-amber-400/90 shadow-[0_0_22px_rgba(192,132,252,0.75)]'
                        : 'border-cyan-400/90 shadow-[0_0_20px_rgba(0,240,255,0.7)]'
                }`}
              >
                <span
                  className={`font-['Orbitron'] italic font-black text-[10px] sm:text-xs tracking-widest uppercase ${
                    telemetry.stuntCalloutType === 'wall_wreck'
                      ? 'text-rose-300'
                      : telemetry.stuntCalloutType === 'barrel_takedown'
                        ? 'text-orange-300'
                        : telemetry.stuntCalloutType === 'barrel'
                          ? 'text-purple-300'
                          : 'text-cyan-300'
                  }`}
                >
                  {telemetry.stuntCalloutType === 'wall_wreck'
                    ? 'WRECKED!'
                    : telemetry.stuntCalloutType === 'barrel_takedown'
                      ? 'BARREL TAKEDOWN!'
                      : telemetry.stuntCalloutType === 'barrel'
                        ? 'BARREL ROLL'
                        : '360° FLAT SPIN'}
                </span>
                {telemetry.stuntCalloutType !== 'wall_wreck' &&
                  telemetry.stuntCalloutType !== 'barrel_takedown' && (
                    <span className="font-['Orbitron'] font-extrabold text-[9px] sm:text-[11px] text-amber-300 tracking-wider">
                      MEGA AIR
                    </span>
                  )}
              </div>
            )}

            {/* 2. Crisp CLOSE DODGE! Callout (stacks cleanly below primary callout, zero overlap) */}
            {telemetry.closeDodgeActive && (
              <div
                style={{
                  opacity: Math.max(0, Math.min(1, (telemetry.closeDodgeIntensity ?? 1) * 1.45)),
                }}
                className="flex items-center px-3.5 py-0.5 rounded-lg bg-slate-950/90 border border-amber-400/85 shadow-[0_0_18px_rgba(250,204,21,0.58)] transition-opacity duration-100 ease-out"
              >
                <span className="font-['Orbitron'] italic font-black text-[10px] sm:text-xs tracking-[0.16em] text-amber-300 uppercase">
                  CLOSE DODGE!
                </span>
              </div>
            )}

            {/* 3. Clean NEAR MISS Combo Badge (shows x2/x3... streak + bonus coins, auto-fades cleanly) */}
            {isNearMiss && !telemetry.closeDodgeActive && (
              <div
                style={{
                  opacity: Math.max(0, Math.min(1, (telemetry.nearMissIntensity ?? 1) * 1.45)),
                }}
                className="flex items-center gap-2 px-3.5 py-0.5 rounded-lg bg-slate-950/90 border border-sky-400/80 shadow-[0_0_18px_rgba(14,165,233,0.58)] transition-opacity duration-100 ease-out"
              >
                <span className="font-['Orbitron'] italic font-black text-[9px] sm:text-[11px] tracking-[0.16em] text-sky-300 uppercase">
                  NEAR MISS{(telemetry.nearMissStreak || 0) > 1 ? ` ×${telemetry.nearMissStreak}` : ''}
                </span>
                {(telemetry.nearMissLastBonus || 0) > 0 && (
                  <span className="font-['Orbitron'] font-extrabold text-[9px] sm:text-[10px] tracking-wider text-amber-300">
                    +{telemetry.nearMissLastBonus}
                  </span>
                )}
              </div>
            )}

            {/* 4. Elimination Round Status Alert */}
            {activeModeId === 'elimination' && telemetry.actionBanner && (
              <div
                className="px-3 py-0.5 rounded-lg bg-slate-950/85 border font-['Orbitron'] italic font-black text-[10px] sm:text-xs tracking-widest uppercase shadow-xl"
                style={{
                  borderColor: telemetry.actionBannerColor || '#f97316',
                  color: telemetry.actionBannerColor || '#f97316',
                }}
              >
                {telemetry.actionBanner}
              </div>
            )}
          </div>
        )}

      {/* CENTER 3 - 2 - 1 - GO! RACE START COUNTDOWN OVERLAY + EQUIPPED PROFILE TAG */}
      {(telemetry.countdownStep > 0 || telemetry.countdownStep === -1) && (
        <div className="fixed inset-0 pointer-events-none flex flex-col items-center justify-start pt-12 sm:pt-14 gap-1.5 z-40">
          <div
            className="flex items-center gap-2 px-3 py-1 rounded-full bg-slate-950/85 border shadow-[0_4px_20px_rgba(0,0,0,0.8)]"
            style={{
              borderColor: `${equippedTitleSpec.accentHex}75`,
            }}
          >
            {equippedBossBadgeId ? (
              <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={16} glow />
            ) : (
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  backgroundColor: equippedTitleSpec.accentHex,
                  boxShadow: `0 0 8px ${equippedTitleSpec.accentHex}`,
                }}
              />
            )}
            <span className="font-['Orbitron'] font-black text-[10px] sm:text-xs tracking-[0.12em] uppercase text-white">
              {driverProfile.driverName || 'RACER'}
            </span>
            <span aria-hidden="true" className="text-slate-500 text-xs">
              ·
            </span>
            <span
              className="font-['Orbitron'] font-black text-[10px] sm:text-xs tracking-[0.16em] uppercase"
              style={{
                color: equippedTitleSpec.accentHex,
              }}
            >
              {equippedTitleSpec.label}
            </span>
          </div>
          <div
            className={`font-['Orbitron'] italic font-black text-6xl sm:text-7xl tracking-wider leading-none ${
              telemetry.countdownStep === -1 ? 'text-emerald-300 scale-110' : 'text-white animate-pulse'
            }`}
            style={{
              textShadow:
                telemetry.countdownStep === -1
                  ? '0 0 36px rgba(16, 185, 129, 0.98), 0 0 18px rgba(0, 240, 255, 0.9), 0 6px 20px rgba(0, 0, 0, 0.95)'
                  : '0 0 32px rgba(255, 59, 48, 0.92), 0 6px 20px rgba(0, 0, 0, 0.95)',
            }}
          >
            {telemetry.countdownStep === -1 ? 'GO!' : telemetry.countdownStep}
          </div>
        </div>
      )}

      {/* PAUSE-RESUME COUNTDOWN OVERLAY (Ready -> 3 -> 2 -> 1) */}
      {resumeCountdownLabel && (
        <div className="fixed inset-0 pointer-events-none flex flex-col items-center justify-center gap-2 z-50 bg-slate-950/55">
          <div
            className="font-['Orbitron'] italic font-black text-6xl sm:text-7xl tracking-wider uppercase text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.9)] animate-pulse"
            style={{
              textShadow:
                resumeCountdownLabel === 'Ready'
                  ? '0 0 28px rgba(56, 189, 248, 0.9), 0 6px 20px rgba(0, 0, 0, 0.95)'
                  : '0 0 32px rgba(16, 185, 129, 0.95), 0 6px 20px rgba(0, 0, 0, 0.95)',
            }}
          >
            {resumeCountdownLabel}
          </div>
          <span className="px-3 py-1 rounded-full bg-slate-950/85 border border-emerald-400/50 font-['Orbitron'] font-black text-[10px] tracking-[0.18em] uppercase text-emerald-300 shadow-lg">
            RESUMING RACE
          </span>
        </div>
      )}

      {/* CINEMATIC AAA VICTORY / FINISH CELEBRATION OVERLAY */}
      {isFinishCelebration && (
        <div className="fixed inset-0 pointer-events-none z-40 flex flex-col justify-between">
          <div className="w-full h-[8vh] bg-gradient-to-b from-black/85 to-transparent" />
          <div className="flex flex-col items-center justify-center -mt-12 px-4 text-center">
            {equippedBossBadgeId && (
              <div className="mb-2">
                <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={44} glow />
              </div>
            )}
            <div
              className={`font-['Orbitron'] italic font-black text-4xl sm:text-6xl tracking-[0.12em] uppercase leading-none ${
                finishCelebrationRank === 1 ? 'text-amber-300' : 'text-white'
              }`}
              style={{
                textShadow:
                  finishCelebrationRank === 1
                    ? '0 0 36px rgba(250, 204, 21, 0.85), 0 6px 24px rgba(0, 0, 0, 0.95)'
                    : '0 0 24px rgba(56, 189, 248, 0.7), 0 6px 24px rgba(0, 0, 0, 0.95)',
              }}
            >
              {finishCelebrationRank === 1 ? 'VICTORY' : 'FINISHED'}
            </div>
            <div className="mt-2 font-['Orbitron'] font-bold text-xs sm:text-sm tracking-[0.26em] uppercase text-slate-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
              {finishCelebrationRank === 1
                ? '1ST PLACE'
                : finishCelebrationRank === 2
                  ? '2ND PLACE'
                  : finishCelebrationRank === 3
                    ? '3RD PLACE'
                    : `${finishCelebrationRank}TH PLACE`}
            </div>
          </div>
          <div className="w-full h-[9vh] bg-gradient-to-t from-black/85 to-transparent" />
        </div>
      )}

      {/* ERGONOMIC MOBILE CONTROLS — INDEPENDENTLY FIXED ABOVE ANDROID APK SAFE AREA (ZERO CLIPPING) */}
      <div
        className={`fixed z-40 pointer-events-none flex items-end justify-between transition-opacity duration-200 ${
          isFinishCelebration ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          bottom: 'max(28px, calc(env(safe-area-inset-bottom) + 22px))',
          left: 'max(18px, calc(env(safe-area-inset-left) + 12px))',
          right: 'max(18px, calc(env(safe-area-inset-right) + 12px))',
        }}
      >
        {/* BOTTOM-LEFT: Calibrated Tilt Steering Gauge + Center Button | Touch Arrow Buttons */}
        {appSettings.controlMode === 'tilt' ? (
          <div
            className="pointer-events-auto flex flex-col items-start gap-1.5 px-3 py-2 rounded-2xl bg-[#08080a]/92 border border-white/28 shadow-lg select-none"
            role="status"
            aria-label="Tilt Steering Active"
          >
            <div className="w-28 sm:w-32 flex items-center justify-between gap-2">
              <span className="font-['Orbitron'] italic font-bold text-[10px] sm:text-xs text-white uppercase tracking-wider">
                TILT
              </span>
              <span className="font-mono text-[10px] text-zinc-300 tabular-nums">
                {Math.round(tiltSteerNormalized * 100)}%
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  recenterTilt();
                }}
                style={{ touchAction: 'manipulation' }}
                className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-white hover:text-black active:scale-95 border border-white/20 text-[9px] font-semibold text-white cursor-pointer"
              >
                Center
              </button>
            </div>
            <div className="w-28 sm:w-32 h-2 rounded-full bg-zinc-900 border border-white/18 relative overflow-hidden">
              <div className="absolute inset-y-0 left-1/2 w-[1px] bg-white/30" />
              <div
                className="absolute top-0 bottom-0 w-3.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.75)] transition-transform duration-75"
                style={{
                  left: '50%',
                  transform: `translateX(${(tiltSteerNormalized * 50 - 7).toFixed(1)}px)`,
                }}
              />
            </div>
          </div>
        ) : (
          <div
            className="pointer-events-auto flex items-center gap-2 sm:gap-2.5"
            role="group"
            aria-label="Steering Controls"
          >
            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('left', true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('left', false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('left', false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('left', true);
              }}
              onMouseUp={() => setDirectionState('left', false)}
              onMouseLeave={() => setDirectionState('left', false)}
              aria-label="Steer Left"
              className={`w-[58px] h-[58px] sm:w-[68px] sm:h-[68px] rounded-[16px] flex items-center justify-center border transition-transform duration-75 select-none touch-none cursor-pointer ${
                activeControls.left
                  ? 'bg-[#ffa23a]/50 border-[#ffa23a] text-white scale-95 shadow-[0_0_20px_rgba(255,162,58,0.55)]'
                  : 'bg-[#050913]/68 border-white/40 text-white shadow-[0_6px_18px_rgba(0,0,0,0.55)]'
              }`}
            >
              <svg
                className="w-6 h-6 sm:w-7 sm:h-7"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M16.5 4.8L6.8 12l9.7 7.2V4.8z" />
              </svg>
            </button>

            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('right', true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('right', false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('right', false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('right', true);
              }}
              onMouseUp={() => setDirectionState('right', false)}
              onMouseLeave={() => setDirectionState('right', false)}
              aria-label="Steer Right"
              className={`w-[58px] h-[58px] sm:w-[68px] sm:h-[68px] rounded-[16px] flex items-center justify-center border transition-transform duration-75 select-none touch-none cursor-pointer ${
                activeControls.right
                  ? 'bg-[#ffa23a]/50 border-[#ffa23a] text-white scale-95 shadow-[0_0_20px_rgba(255,162,58,0.55)]'
                  : 'bg-[#050913]/68 border-white/40 text-white shadow-[0_6px_18px_rgba(0,0,0,0.55)]'
              }`}
            >
              <svg
                className="w-6 h-6 sm:w-7 sm:h-7"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M7.5 4.8L17.2 12l-9.7 7.2V4.8z" />
              </svg>
            </button>
          </div>
        )}

        {/* BOTTOM-CENTER: SLIM DRIFT CHARGE BAR ONLY IN DRIFT CHALLENGE MODE */}
        <div className="pointer-events-none flex flex-col items-center gap-1.5 mb-1">
          {activeModeId === 'drift' && telemetry.isDrifting && (
            <div className="w-28 sm:w-36 h-1.5 rounded-full bg-black/85 border border-white/25 overflow-hidden shadow-md">
              <div
                className="h-full bg-[#ffa23a] transition-all duration-75"
                style={{ width: `${driftFillPct}%` }}
              />
            </div>
          )}
        </div>

        {/* BOTTOM-RIGHT: ICON NITRO BUTTON (RADIAL CHARGE RING) + SHUTO 3-BUTTON CLUSTER (DRIFT | BRK | GAS) */}
        <div className="pointer-events-auto flex flex-col items-end gap-2.5 sm:gap-3">
          {(() => {
            const nitroCharge = Math.max(0, Math.min(1, telemetry.boostCharge ?? 0));
            const nitroActive = (telemetry.boostActive ?? 0) > 0.02;
            const nitroReady = nitroCharge >= 0.35 && !nitroActive;
            const nitroFull = nitroCharge >= 0.90;
            const ringR = 23;
            const ringCirc = 2 * Math.PI * ringR;
            const ringOffset = ringCirc * (1 - nitroCharge);
            const ringColor = nitroActive
              ? '#ffa23a'
              : nitroFull
                ? '#38bdf8'
                : nitroReady
                  ? '#67e8f9'
                  : 'rgba(148,163,184,0.45)';
            return (
              <button
                type="button"
                onTouchStart={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  window.__theRaceEngine?.unlockAudio?.();
                  window.__theRaceEngine?.triggerNitro?.();
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  window.__theRaceEngine?.unlockAudio?.();
                  window.__theRaceEngine?.triggerNitro?.();
                }}
                aria-label="Activate Nitro"
                className={`relative w-[54px] h-[54px] sm:w-[62px] sm:h-[62px] rounded-full flex items-center justify-center border transition-transform duration-100 select-none touch-none cursor-pointer ${
                  nitroActive
                    ? 'bg-[#ffa23a]/35 border-[#ffc16d] scale-95 shadow-[0_0_24px_rgba(255,162,58,0.75)]'
                    : nitroFull
                      ? 'bg-[#050913]/78 border-[#38bdf8]/80 shadow-[0_0_18px_rgba(56,189,248,0.52)]'
                      : nitroReady
                        ? 'bg-[#050913]/72 border-white/40 shadow-[0_6px_16px_rgba(0,0,0,0.55)]'
                        : 'bg-[#050913]/56 border-white/20 opacity-70 shadow-[0_4px_12px_rgba(0,0,0,0.45)]'
                }`}
              >
                <svg
                  viewBox="0 0 54 54"
                  className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                  aria-hidden="true"
                >
                  <circle
                    cx="27"
                    cy="27"
                    r={ringR}
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="3.2"
                  />
                  <circle
                    cx="27"
                    cy="27"
                    r={ringR}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc.toFixed(1)}
                    strokeDashoffset={ringOffset.toFixed(1)}
                  />
                </svg>
                {/* Creative Twin-Flame / Lightning Nitro Symbol (no text clutter!) */}
                <svg
                  viewBox="0 0 24 24"
                  className="relative z-10 w-6 h-6 sm:w-7 sm:h-7"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M12.7 2.2c.4 3.1-1.9 4.8-1.9 7.6 0 1.4.8 2.4 1.9 2.9-.3-1.4.4-2.8 1.7-3.7 1.2 1.8 2.4 3.5 2.4 5.9 0 3.3-2.5 5.9-5.8 5.9s-5.8-2.6-5.8-5.9c0-3.4 2.4-6.4 5.5-9.5.8-.9 1.5-2.0 2.0-3.2z"
                    fill={nitroActive ? '#fff7ed' : nitroReady ? '#38bdf8' : '#94a3b8'}
                    fillOpacity={nitroActive ? '0.98' : nitroReady ? '0.92' : '0.62'}
                  />
                  <path
                    d="M12.2 10.6l-1.9 3.6h2.2l-1.0 3.6 3.0-4.4h-2.1l1.1-2.8h-1.3z"
                    fill={nitroActive ? '#f97316' : nitroFull ? '#e0f2fe' : '#0f172a'}
                  />
                </svg>
              </button>
            );
          })()}

          <div
            className="flex items-end gap-2 sm:gap-2.5"
            role="group"
            aria-label="Driving Controls"
          >
            {/* INDEPENDENT DRIFT BUTTON */}
            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('drift', true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('drift', false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('drift', false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('drift', true);
              }}
              onMouseUp={() => setDirectionState('drift', false)}
              onMouseLeave={() => setDirectionState('drift', false)}
              aria-label="Drift"
              className={`w-[58px] h-[54px] sm:w-[68px] sm:h-[62px] rounded-[16px] flex flex-col items-center justify-center border transition-transform duration-75 select-none touch-none cursor-pointer ${
                activeControls.drift
                  ? 'bg-[#ffa23a]/58 border-[#ffa23a] text-white scale-95 shadow-[0_0_22px_rgba(255,162,58,0.62)]'
                  : 'bg-[#050913]/68 border-white/40 text-white shadow-[0_6px_18px_rgba(0,0,0,0.55)]'
              }`}
            >
              <span className="font-['Orbitron'] font-black text-[10px] sm:text-[11px] tracking-[0.08em] uppercase leading-none">
                DRIFT
              </span>
            </button>

            {/* INDEPENDENT BRAKE BUTTON */}
            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('backward', true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('backward', false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('backward', false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('backward', true);
              }}
              onMouseUp={() => setDirectionState('backward', false)}
              onMouseLeave={() => setDirectionState('backward', false)}
              aria-label="Brake"
              className={`w-[56px] h-[54px] sm:w-[64px] sm:h-[62px] rounded-[16px] flex flex-col items-center justify-center border transition-transform duration-75 select-none touch-none cursor-pointer ${
                activeControls.backward
                  ? 'bg-[#ff4d42]/58 border-[#ff665c] text-white scale-95 shadow-[0_0_20px_rgba(255,77,66,0.60)]'
                  : 'bg-[#050913]/68 border-white/40 text-white shadow-[0_6px_18px_rgba(0,0,0,0.55)]'
              }`}
            >
              <span className="font-['Orbitron'] font-black text-[10px] sm:text-[11px] tracking-[0.10em] uppercase leading-none">
                BRK
              </span>
            </button>

            {/* TALL ERGONOMIC GAS BUTTON */}
            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('forward', true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('forward', false);
              }}
              onTouchCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDirectionState('forward', false);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                window.__theRaceEngine?.unlockAudio?.();
                setDirectionState('forward', true);
              }}
              onMouseUp={() => setDirectionState('forward', false)}
              onMouseLeave={() => setDirectionState('forward', false)}
              aria-label="Gas Accelerator"
              className={`w-[60px] h-[74px] sm:w-[70px] sm:h-[88px] rounded-[16px] flex flex-col items-center justify-center border transition-transform duration-75 select-none touch-none cursor-pointer ${
                activeControls.forward
                  ? 'bg-[#ffa23a]/62 border-[#ffc16d] text-white scale-95 shadow-[0_0_24px_rgba(255,162,58,0.68)]'
                  : 'bg-[#050913]/72 border-white/45 text-white shadow-[0_8px_22px_rgba(0,0,0,0.60)]'
              }`}
            >
              <span className="font-['Orbitron'] font-black text-[11px] sm:text-[12px] tracking-[0.12em] uppercase leading-none">
                GAS
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const RaceHUD = React.memo(RaceHUDInner);
