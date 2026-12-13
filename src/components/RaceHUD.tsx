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
  onTriggerFinishDemo: () => void;
}

const RaceHUDInner: React.FC<RaceHUDProps> = ({
  telemetry: initialTelemetry,
  raceMode,
  appSettings = DEFAULT_APP_SETTINGS,
  driverProfile = DEFAULT_DRIVER_PROFILE,
  resumeCountdownLabel = null,
  onOpenSettings,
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
    : activeModeId !== 'time_attack' &&
      activeModeId !== 'highway_rush' &&
      activeModeId !== 'chaos_gauntlet';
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

  // Subscribe to per-frame 60/120FPS 3D-to-2D roof anchor projection ONLY when Overhead Markers are enabled in Settings
  useEffect(() => {
    if (!appSettings.showOverheadTags) return;
    const engine = window.__theRaceEngine;
    if (!engine?.onOverheadTagsFrame) return;

    const unsubscribe = engine.onOverheadTagsFrame((frame) => {
      const pEl = playerTagRef.current;
      if (pEl) {
        if (frame.player.visible) {
          pEl.style.visibility = 'visible';
          pEl.style.transform = `translate3d(${frame.player.xPx.toFixed(1)}px, ${frame.player.yPx.toFixed(1)}px, 0) translate(-50%, -132%)`;
        } else {
          pEl.style.visibility = 'hidden';
        }
      }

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

      // Hide any stale rival tag elements not present in this frame (e.g. Time Attack)
      for (const id of Object.keys(rivalTagRefs.current)) {
        if (!activeIds.has(id)) {
          const staleEl = rivalTagRefs.current[id];
          if (staleEl) staleEl.style.visibility = 'hidden';
        }
      }
    });

    return () => {
      unsubscribe();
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
      className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between select-none touch-none"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.85rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.85rem, env(safe-area-inset-right))',
      }}
    >
      {/* Pure Reflex Race Master Mode — Zero Nitro speed-line clutter */}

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

      {/* ASPHALT 8 SHATTERED WINDSHIELD GLASS EDGE OVERLAY (0.95s on Player High-Speed Guardrail Wreck) */}
      {(telemetry.shatteredGlassIntensity ?? 0) > 0.01 && (
        <div
          className="fixed inset-0 pointer-events-none z-26 overflow-hidden"
          style={{
            opacity: Math.min(1, telemetry.shatteredGlassIntensity ?? 0),
          }}
        >
          {/* Subtle crimson impact edge vignette (center remains crystal-clear so tumbling car stays visible) */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 64% 60% at 50% 50%, transparent 52%, rgba(244, 63, 94, 0.22) 82%, rgba(225, 29, 72, 0.44) 100%)',
            }}
          />
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full"
          >
            {/* Top-Left Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.82">
              <path d="M0,0 L16,14 L26,27 M16,14 L24,9 M16,14 L11,28 M0,19 L14,22 L22,34 M9,0 L14,12 M0,35 L11,28 L18,41" strokeWidth="0.34" />
              <path d="M4,8 L12,4 L20,12 L15,21 L6,24" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="0,0 13,5 7,15" fill="rgba(224,242,254,0.22)" stroke="rgba(255,255,255,0.6)" strokeWidth="0.16" />
              <polygon points="13,5 21,11 15,17" fill="rgba(186,230,253,0.14)" stroke="rgba(255,255,255,0.45)" strokeWidth="0.14" />
            </g>
            {/* Top-Right Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.86">
              <path d="M100,0 L83,15 L72,26 M83,15 L74,8 M83,15 L89,29 M100,21 L85,24 L76,36 M90,0 L85,12 M100,38 L88,30 L81,43" strokeWidth="0.36" />
              <path d="M96,9 L87,5 L79,13 L85,23 L95,26" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="100,0 86,6 92,16" fill="rgba(224,242,254,0.24)" stroke="rgba(255,255,255,0.65)" strokeWidth="0.16" />
              <polygon points="86,6 78,12 84,18" fill="rgba(186,230,253,0.15)" stroke="rgba(255,255,255,0.45)" strokeWidth="0.14" />
            </g>
            {/* Bottom-Left Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.84">
              <path d="M0,100 L18,84 L30,73 M18,84 L28,91 M18,84 L12,69 M0,78 L15,75 L24,63 M11,100 L16,88 M0,62 L12,70" strokeWidth="0.35" />
              <path d="M5,91 L14,95 L23,86 L17,76 L7,73" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="0,100 15,94 8,83" fill="rgba(224,242,254,0.22)" stroke="rgba(255,255,255,0.6)" strokeWidth="0.16" />
            </g>
            {/* Bottom-Right Shatter Spiderweb */}
            <g stroke="#f8fafc" strokeLinecap="round" fill="none" opacity="0.84">
              <path d="M100,100 L82,83 L70,71 M82,83 L72,90 M82,83 L88,67 M100,77 L85,74 L76,61 M89,100 L84,87 M100,60 L88,69" strokeWidth="0.35" />
              <path d="M95,91 L86,95 L77,85 L83,75 L94,72" strokeWidth="0.22" stroke="#bae6fd" />
              <polygon points="100,100 85,93 92,82" fill="rgba(224,242,254,0.24)" stroke="rgba(255,255,255,0.6)" strokeWidth="0.16" />
            </g>
          </svg>
        </div>
      )}

      {/* OPTIONAL ROOF-LOCKED OVERHEAD MARKERS (Off by default for uncluttered screen; toggleable in Settings) */}
      {appSettings.showOverheadTags && (
      <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden">
        {/* 1. Ultra-Transparent Subtle Equipped Profile Tag (+ Equipped Rival Boss Badge) */}
        {telemetry.cameraMode !== 3 && !isFinishCelebration && (
          <div
            ref={playerTagRef}
            style={{
              left: 0,
              top: 0,
              visibility: 'hidden',
              willChange: 'transform',
              opacity: telemetry.speedKmh > 135 ? 0.34 : 0.48,
            }}
            className="absolute flex flex-col items-center transition-opacity duration-300 ease-out"
          >
            <div
              className="flex items-center gap-1 px-2 py-[2px] rounded-full bg-slate-950/25 border"
              style={{
                borderColor: `${equippedTitleSpec.accentHex}30`,
              }}
            >
              {equippedBossBadgeId ? (
                <BossBadgeIcon rivalId={equippedBossBadgeId} state="unlocked" size={11} />
              ) : (
                <span
                  className="w-1 h-1 rounded-full shrink-0 opacity-75"
                  style={{
                    backgroundColor: equippedTitleSpec.accentHex,
                  }}
                />
              )}
              <span
                className="font-['Orbitron'] font-bold text-[6.5px] sm:text-[7.5px] tracking-[0.12em] uppercase whitespace-nowrap leading-none"
                style={{
                  color: equippedTitleSpec.accentHex,
                  textShadow: '0 1px 2px rgba(0, 0, 0, 0.7)',
                }}
              >
                {equippedTitleSpec.label}
              </span>
            </div>
            <div
              className="w-0 h-0 border-l-[2.5px] border-r-[2.5px] border-t-[3px] border-l-transparent border-r-transparent mt-[2px]"
              style={{
                borderTopColor: `${equippedTitleSpec.accentHex}55`,
              }}
            />
          </div>
        )}

        {/* 2. Minimal Arrow-Only AI Rival Location Markers (No rival names — clean location chevron only) */}
        {hasRivals &&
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
      )}

      {/* TOP BAR: Ultra-Clean Minimal Driving HUD (Pause + Speedometer only; zero Finish Run / Mode / Progress / Sector clutter!) */}
      <header className="flex items-center justify-between gap-1 sm:gap-2 w-full min-w-0">
        {/* Top-Left: Clean Pause Button (+ Position Rank ONLY in Rival races) */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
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
            className="w-9 h-9 rounded-xl bg-slate-950/85 border border-white/20 hover:border-cyan-400 text-white flex items-center justify-center cursor-pointer shadow-lg active:scale-95 transition-colors"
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

        {/* TOP-CENTER DOMINATING NEAR-MISS & COMBO CALLOUT (Highway Rush Only — starts at ×1, auto-hidden when inactive, ZERO backdrop-blur) */}
        {activeModeId === 'highway_rush' && (telemetry.trafficComboMult || 0) >= 1 && (() => {
          const comboMult = telemetry.trafficComboMult || 1;
          const comboFrac = Math.max(0, Math.min(1, telemetry.trafficComboTimerFrac || 0));
          const nearMissSeq = telemetry.trafficNearMissSeq || 0;
          const addedFuelSec = telemetry.trafficLastFuelAddSec || 0;
          const showFuelPop = (telemetry.trafficNearMissAnimFrac || 0) > 0.02 && addedFuelSec > 0;
          const isHotStreak = comboMult >= 5;
          const isMidStreak = comboMult >= 3 && comboMult < 5;

          const cardBorderClass = isHotStreak
            ? 'border-orange-400 shadow-[0_8px_28px_rgba(249,115,22,0.52)]'
            : isMidStreak
              ? 'border-amber-400 shadow-[0_8px_24px_rgba(251,191,36,0.42)]'
              : 'border-cyan-400/90 shadow-[0_8px_24px_rgba(34,211,238,0.34)]';

          const accentLineClass = isHotStreak
            ? 'from-orange-500 via-amber-300 to-yellow-100'
            : isMidStreak
              ? 'from-amber-400 via-yellow-300 to-white'
              : 'from-cyan-400 via-sky-300 to-emerald-300';

          const labelColorClass = isHotStreak
            ? 'text-orange-300'
            : isMidStreak
              ? 'text-amber-300'
              : 'text-cyan-300';

          const multColorClass = isHotStreak
            ? 'text-orange-200'
            : isMidStreak
              ? 'text-amber-200'
              : 'text-white';

          return (
            <div className="fixed top-2.5 sm:top-3.5 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center">
              <div
                key={`nm-card-${nearMissSeq}`}
                className={`relative overflow-hidden min-w-[168px] sm:min-w-[216px] rounded-xl bg-slate-950/92 border-2 px-3.5 sm:px-5 pt-1.5 pb-2 flex flex-col items-center gap-1 ${cardBorderClass}`}
                style={{
                  animation: 'nearMissComboSlam 0.34s cubic-bezier(0.22, 1, 0.36, 1) both',
                }}
              >
                {/* Kinetic shimmer sweep across the badge on every near-miss */}
                <div
                  className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                  style={{
                    animation: 'nearMissStreakSweep 0.55s ease-out both',
                  }}
                />

                <div className="relative z-10 w-full flex items-baseline justify-between gap-3 leading-none">
                  <div className="flex flex-col items-start">
                    <span
                      className={`font-['Orbitron'] italic font-black text-[10px] sm:text-xs tracking-[0.16em] uppercase leading-none ${labelColorClass}`}
                    >
                      {isHotStreak ? 'HOT STREAK' : 'NEAR MISS'}
                    </span>
                    <span className="font-mono font-bold text-[8px] sm:text-[9px] tracking-[0.18em] text-slate-400 uppercase mt-0.5">
                      COMBO
                    </span>
                  </div>

                  <span
                    key={`nm-mult-${nearMissSeq}`}
                    className={`font-['Orbitron'] italic font-black text-2xl sm:text-3xl tabular-nums leading-none ${multColorClass}`}
                    style={{
                      textShadow: isHotStreak
                        ? '0 0 18px rgba(251,146,60,0.85), 0 2px 6px rgba(0,0,0,0.95)'
                        : '0 0 14px rgba(56,189,248,0.7), 0 2px 6px rgba(0,0,0,0.95)',
                      animation: 'nearMissMultPunch 0.38s cubic-bezier(0.18, 0.89, 0.32, 1.28) both',
                    }}
                  >
                    ×{comboMult}
                  </span>
                </div>

                {/* Bold 3.5s combo decay bar */}
                <div className="relative z-10 w-full h-1.5 sm:h-2 rounded-full bg-slate-800/95 overflow-hidden">
                  <div
                    className={`h-full bg-gradient-to-r ${accentLineClass} transition-[width] duration-75 ease-linear`}
                    style={{ width: `${Math.round(comboFrac * 100)}%` }}
                  />
                </div>
              </div>

              {/* Animated Floating +Fuel Time Bonus Pop cleanly positioned below the combo card */}
              {showFuelPop && (() => {
                const fuelAddLabel = Number(addedFuelSec.toFixed(2));
                return (
                <div
                  key={`nm-fuel-${nearMissSeq}`}
                  className={`mt-3 px-3 sm:px-3.5 py-0.5 sm:py-1 rounded-lg border-2 font-['Orbitron'] italic font-black text-xs sm:text-sm tracking-wider tabular-nums flex items-center gap-1.5 ${
                    addedFuelSec >= 2
                      ? 'bg-emerald-950/95 border-amber-300 text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.65)]'
                      : 'bg-emerald-950/95 border-emerald-300 text-emerald-200 shadow-[0_0_18px_rgba(52,211,153,0.65)]'
                  }`}
                  style={{
                    animation: 'nearMissFuelRise 1.15s cubic-bezier(0.22, 1, 0.36, 1) forwards',
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-3.5 h-3.5 shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17" />
                    <path d="M15 11h2a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2v0a2 2 0 0 0 2-2V9.8a2 2 0 0 0-.6-1.4L19 5" />
                    <path d="M6 7h6v4H6z" />
                  </svg>
                  <span>+{fuelAddLabel}s FUEL</span>
                </div>
                );
              })()}
            </div>
          );
        })()}

        {/* Top-Right: Clean Circular Speedometer Dial + Single Auto-Hidden Combo Pill (Highway Rush Only) */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {/* Circular Analog RPM/Needle Speedometer Dial with Crisp Digital KM/H Inside */}
          {(() => {
            const speedNormDial = Math.min(1, Math.max(0, (telemetry.speedKmh || 0) / 210));
            const needleDeg = -125 + speedNormDial * 250;
            return (
              <div className="relative w-14 h-14 sm:w-18 sm:h-18 rounded-full bg-slate-950/85 border-2 border-white/25 shadow-[0_6px_18px_rgba(0,0,0,0.75)] flex items-center justify-center shrink-0">
                <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full">
                  {/* Outer gauge track arc */}
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.24)"
                    strokeWidth="5"
                    strokeDasharray="185 264"
                    transform="rotate(145 50 50)"
                    strokeLinecap="round"
                  />
                  {/* Active RPM/speed arc */}
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    stroke={speedNormDial > 0.78 ? '#f43f5e' : '#38bdf8'}
                    strokeWidth="5.5"
                    strokeDasharray={`${Math.round(speedNormDial * 185)} 264`}
                    transform="rotate(145 50 50)"
                    strokeLinecap="round"
                  />
                  {/* Redline zone ticks */}
                  <circle
                    cx="50"
                    cy="50"
                    r="36"
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.35)"
                    strokeWidth="2.5"
                    strokeDasharray="2 12.2"
                    transform="rotate(145 50 50)"
                  />
                  {/* Animated Analog Needle */}
                  <g transform={`rotate(${needleDeg} 50 50)`}>
                    <line
                      x1="50"
                      y1="50"
                      x2="50"
                      y2="13"
                      stroke="#fb7185"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                    <circle cx="50" cy="50" r="4" fill="#e2e8f0" />
                  </g>
                </svg>

                {/* Crisp Digital KM/H Readout Inside Dial */}
                <div className="relative z-10 flex flex-col items-center justify-center mt-2 leading-none">
                  <span
                    className="font-['Orbitron'] italic font-black text-xs sm:text-base text-white tabular-nums leading-none"
                    style={{
                      textShadow: '0 2px 6px rgba(0, 0, 0, 0.98)',
                    }}
                  >
                    {telemetry.speedKmh}
                  </span>
                  <span className="font-['Orbitron'] font-extrabold text-[6px] sm:text-[7px] text-cyan-300 tracking-wider mt-0.5">
                    KM/H
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Larger Vertical Survival Fuel Column (Highway Rush Only — fills bottom-to-top, ZERO backdrop-blur) */}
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
            const nearMissSeq = telemetry.trafficNearMissSeq || 0;
            const addedFuelSec = telemetry.trafficLastFuelAddSec || 0;
            const fuelAddLabel = Number(addedFuelSec.toFixed(2));
            const showGaugeGain = (telemetry.trafficNearMissAnimFrac || 0) > 0.08 && addedFuelSec > 0;
            const isCritical = fuelSec < 3.0;
            const isWarn = !isCritical && fuelSec < 5.0;

            const borderClass = refillFlash
              ? 'border-emerald-300 shadow-[0_0_20px_rgba(52,211,153,0.8)]'
              : isCritical
                ? 'border-rose-500 shadow-[0_0_18px_rgba(244,63,94,0.8)] animate-pulse'
                : isWarn
                  ? 'border-amber-400/90 shadow-[0_6px_16px_rgba(0,0,0,0.75)]'
                  : 'border-cyan-400/55 shadow-[0_6px_16px_rgba(0,0,0,0.72)]';

            const fillClass = refillFlash
              ? 'bg-gradient-to-t from-emerald-500 via-cyan-300 to-white'
              : isCritical
                ? 'bg-gradient-to-t from-rose-700 via-red-500 to-rose-300'
                : isWarn
                  ? 'bg-gradient-to-t from-amber-600 via-amber-400 to-yellow-200'
                  : 'bg-gradient-to-t from-cyan-500 via-teal-400 to-emerald-300';

            const textClass = refillFlash
              ? 'text-emerald-200'
              : isCritical
                ? 'text-rose-300'
                : isWarn
                  ? 'text-amber-300'
                  : 'text-cyan-200';

            return (
              <div className="relative flex items-center gap-2 mt-0.5">
                {showGaugeGain && (
                  <span
                    key={`gauge-gain-${nearMissSeq}`}
                    className={`font-['Orbitron'] italic font-black text-[11px] sm:text-xs tabular-nums px-1.5 py-0.5 rounded bg-slate-950/92 border ${
                      addedFuelSec >= 2
                        ? 'border-amber-300 text-amber-200'
                        : 'border-emerald-300 text-emerald-200'
                    }`}
                    style={{
                      animation: 'fuelGaugeGainPop 0.95s ease-out forwards',
                    }}
                  >
                    +{fuelAddLabel}s
                  </span>
                )}
                <div
                  className={`w-12 sm:w-14 rounded-xl bg-slate-950/92 border-2 px-1.5 py-2 flex flex-col items-center gap-1.5 transition-colors duration-150 ${borderClass}`}
                  aria-label="Fuel"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`w-4 h-4 shrink-0 ${textClass}`}
                    aria-hidden="true"
                  >
                    <path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17" />
                    <path d="M15 11h2a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2v0a2 2 0 0 0 2-2V9.8a2 2 0 0 0-.6-1.4L19 5" />
                    <path d="M6 7h6v4H6z" />
                  </svg>

                  {/* Tall Vertical Fuel Tank Column (fills bottom-to-top) */}
                  <div className="relative w-4 sm:w-5 h-24 sm:h-28 rounded-full bg-slate-800/95 border border-white/10 overflow-hidden flex items-end p-[1px]">
                    <div
                      className={`w-full rounded-full transition-[height] duration-75 ease-linear ${fillClass}`}
                      style={{ height: `${Math.round(fuelFrac * 100)}%` }}
                    />
                    {/* Crisp 25% / 50% / 75% gauge notch lines */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-1/4 h-[1px] bg-slate-950/70" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-1/2 h-[1px] bg-slate-950/70" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-3/4 h-[1px] bg-slate-950/70" />
                  </div>

                  <span
                    className={`font-mono font-extrabold text-[10px] sm:text-[11px] tabular-nums leading-none ${textClass}`}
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

      {/* ASPHALT 9 CLEAN ERGONOMIC MOBILE CONTROLS (ZERO OVERLAP EVEN ON 340PX PORTRAIT!) */}
      <div
        className={`w-full flex items-end justify-between pb-1.5 sm:pb-2 pointer-events-none transition-opacity duration-200 ${
          isFinishCelebration ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* BOTTOM-LEFT: Calibrated Tilt Steering Gauge + Center Button | Touch Arrow Buttons */}
        {appSettings.controlMode === 'tilt' ? (
          <div
            className="pointer-events-auto flex flex-col items-start gap-1.5 px-3 py-2 rounded-2xl bg-slate-950/85 border border-cyan-400/40 shadow-lg select-none"
            role="status"
            aria-label="Tilt Steering Active"
          >
            <div className="w-28 sm:w-32 flex items-center justify-between gap-2">
              <span className="font-['Orbitron'] italic font-bold text-[10px] sm:text-xs text-cyan-300 uppercase tracking-wider">
                TILT
              </span>
              <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                {Math.round(tiltSteerNormalized * 100)}%
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  recenterTilt();
                }}
                style={{ touchAction: 'manipulation' }}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 active:scale-95 border border-white/15 text-[9px] font-semibold text-cyan-300 cursor-pointer"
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
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center border-2 transition-transform select-none touch-none cursor-pointer ${
                activeControls.left
                  ? 'bg-cyan-400/65 border-cyan-200 text-white scale-95 shadow-[0_0_24px_rgba(0,240,255,0.85)]'
                  : 'bg-slate-950/75 border-white/25 text-white/95 shadow-lg'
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
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center border-2 transition-transform select-none touch-none cursor-pointer ${
                activeControls.right
                  ? 'bg-cyan-400/65 border-cyan-200 text-white scale-95 shadow-[0_0_24px_rgba(0,240,255,0.85)]'
                  : 'bg-slate-950/75 border-white/25 text-white/95 shadow-lg'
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

        {/* BOTTOM-CENTER: SLIM DRIFT CHARGE BAR ONLY IN DRIFT CHALLENGE MODE */}
        <div className="pointer-events-none flex flex-col items-center gap-1.5 mb-1 sm:mb-1.5">
          {activeModeId === 'drift' && telemetry.isDrifting && (
            <div className="w-28 sm:w-36 h-1.5 rounded-full bg-slate-950/80 border border-white/20 overflow-hidden shadow-md">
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
          )}
        </div>

        {/* BOTTOM-RIGHT: COMPACT HORN/HIGH-BEAM BUTTON (HIGHWAY RUSH) + METALLIC BRAKE & GAS PEDALS */}
        <div
          className="pointer-events-auto flex items-end gap-3 sm:gap-4 pb-0.5 pr-0.5"
          role="group"
          aria-label="Driving Pedals"
        >
          {/* LEFT PEDAL COLUMN: Compact Circular Horn Button cleanly spaced above Brake */}
          <div className="flex flex-col items-center gap-4 sm:gap-5">
            {activeModeId === 'highway_rush' && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  window.__theRaceEngine?.unlockAudio?.();
                  window.__theRaceEngine?.triggerHornFlash?.();
                }}
                aria-label="Horn"
                title="Horn (H)"
                className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border-2 transition-transform duration-75 select-none touch-none cursor-pointer active:scale-90 ${
                  (telemetry.trafficHornCooldownFrac || 0) > 0.25
                    ? 'bg-amber-400 border-yellow-100 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.8)] scale-95'
                    : 'bg-slate-950/90 border-amber-300/70 text-amber-300 shadow-[0_6px_16px_rgba(0,0,0,0.72)]'
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-5 h-5 sm:w-5.5 sm:h-5.5"
                  aria-hidden="true"
                >
                  {/* Classic Automotive Horn + Sound Waves */}
                  <path d="M4 10.5v3a1.5 1.5 0 0 0 1.5 1.5H8l6.2 3.4a.8.8 0 0 0 1.2-.7V6.3a.8.8 0 0 0-1.2-.7L8 9H5.5A1.5 1.5 0 0 0 4 10.5z" />
                  <path d="M18.2 9.2a4 4 0 0 1 0 5.6" />
                  <path d="M20.4 7a7 7 0 0 1 0 10" />
                </svg>
              </button>
            )}

            {/* WIDE METALLIC BRAKE PEDAL (LEFT) */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
              window.__theRaceEngine?.unlockAudio?.();
              setDirectionState('drift', true);
              setDirectionState('backward', true);
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              e.stopPropagation();
              window.__theRaceEngine?.unlockAudio?.();
              setDirectionState('drift', false);
              setDirectionState('backward', false);
            }}
            onTouchCancel={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDirectionState('drift', false);
              setDirectionState('backward', false);
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              window.__theRaceEngine?.unlockAudio?.();
              setDirectionState('drift', true);
              setDirectionState('backward', true);
            }}
            onMouseUp={() => setDirectionState('drift', false)}
            onMouseLeave={() => {
              setDirectionState('drift', false);
              setDirectionState('backward', false);
            }}
            aria-label="Brake Pedal"
            className={`relative w-[68px] h-[54px] sm:w-[82px] sm:h-[64px] rounded-xl flex flex-col items-center justify-between py-2 px-2.5 border-2 transition-transform duration-75 select-none touch-none cursor-pointer ${
              activeControls.drift || activeControls.backward
                ? 'bg-gradient-to-b from-rose-500/90 via-rose-700/92 to-slate-900/98 border-rose-300 text-white scale-95 translate-y-0.5 shadow-[0_0_22px_rgba(244,63,94,0.85),inset_0_2px_6px_rgba(255,255,255,0.35)]'
                : 'bg-gradient-to-b from-slate-300/92 via-slate-400/90 to-slate-700/95 border-slate-200/90 text-slate-900 shadow-[0_6px_16px_rgba(0,0,0,0.65),inset_0_2px_4px_rgba(255,255,255,0.65)]'
            }`}
          >
            {/* Horizontal Metallic Grip Slots */}
            <div className="w-full flex flex-col gap-1.5 my-auto">
              <div
                className={`w-full h-1.5 rounded-full ${
                  activeControls.drift || activeControls.backward
                    ? 'bg-rose-950/80 shadow-[0_1px_0_rgba(255,255,255,0.25)]'
                    : 'bg-slate-800/85 shadow-[0_1px_0_rgba(255,255,255,0.55)]'
                }`}
              />
              <div
                className={`w-full h-1.5 rounded-full ${
                  activeControls.drift || activeControls.backward
                    ? 'bg-rose-950/80 shadow-[0_1px_0_rgba(255,255,255,0.25)]'
                    : 'bg-slate-800/85 shadow-[0_1px_0_rgba(255,255,255,0.55)]'
                }`}
              />
              <div
                className={`w-full h-1.5 rounded-full ${
                  activeControls.drift || activeControls.backward
                    ? 'bg-rose-950/80 shadow-[0_1px_0_rgba(255,255,255,0.25)]'
                    : 'bg-slate-800/85 shadow-[0_1px_0_rgba(255,255,255,0.55)]'
                }`}
              />
            </div>
            <span
              className={`font-['Orbitron'] italic font-black text-[8px] sm:text-[9px] tracking-wider uppercase leading-none mt-0.5 ${
                activeControls.drift || activeControls.backward ? 'text-rose-100' : 'text-slate-900'
              }`}
            >
              BRAKE
            </span>
          </button>
          </div>

          {/* TALL METALLIC ACCELERATOR / GAS PEDAL (RIGHT) */}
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
            aria-label="Accelerator Gas Pedal"
            className={`relative w-[56px] h-[94px] sm:w-[68px] sm:h-[112px] rounded-xl flex flex-col items-center justify-between py-2.5 px-2.5 border-2 transition-transform duration-75 select-none touch-none cursor-pointer ${
              activeControls.forward
                ? 'bg-gradient-to-b from-sky-400/92 via-blue-600/92 to-slate-900/98 border-cyan-200 text-white scale-95 translate-y-0.5 shadow-[0_0_24px_rgba(56,189,248,0.88),inset_0_2px_6px_rgba(255,255,255,0.45)]'
                : 'bg-gradient-to-b from-slate-200/95 via-slate-400/90 to-slate-700/95 border-white/90 text-slate-900 shadow-[0_8px_20px_rgba(0,0,0,0.7),inset_0_2px_5px_rgba(255,255,255,0.75)]'
            }`}
          >
            {/* Tall Metallic Accelerator Grip Slots */}
            <div className="w-full flex flex-col gap-2 my-auto">
              {[0, 1, 2, 3, 4].map((slotIdx) => (
                <div
                  key={slotIdx}
                  className={`w-full h-1.5 rounded-full ${
                    activeControls.forward
                      ? 'bg-slate-950/75 shadow-[0_1px_0_rgba(186,230,253,0.4)]'
                      : 'bg-slate-800/85 shadow-[0_1px_0_rgba(255,255,255,0.6)]'
                  }`}
                />
              ))}
            </div>
            <span
              className={`font-['Orbitron'] italic font-black text-[8px] sm:text-[9px] tracking-widest uppercase leading-none mt-1 ${
                activeControls.forward ? 'text-cyan-100' : 'text-slate-900'
              }`}
            >
              GAS
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const RaceHUD = React.memo(RaceHUDInner);
