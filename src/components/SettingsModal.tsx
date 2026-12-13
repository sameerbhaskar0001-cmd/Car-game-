import React, { useState, useEffect, useRef } from 'react';
import {
  AppSettings,
  CameraViewMode,
  ControlMode,
  DEFAULT_APP_SETTINGS,
  FrameRateLimit,
  GraphicsQualityTier,
} from '../types/game';
import { requestMotionSensorPermissions } from '../utils/motionSensor';

interface SettingsModalProps {
  settings: AppSettings;
  openedFrom: 'lobby' | 'race';
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onResetDefaults: () => void;
  onBackToMenu: () => void;
  onClose: () => void;
}

type SettingsTabId = 'controls' | 'graphics' | 'audio' | 'credits';

interface CreditSection {
  category: string;
  entries: { role: string; names: string }[];
}

const INDIE_CREDITS_SECTIONS: CreditSection[] = [
  {
    category: 'SOLO INDIE DEVELOPER & CREATOR',
    entries: [
      { role: 'Created, Designed & Developed By', names: 'Sameer Bhaskar' },
      { role: 'Game Direction & Programming', names: 'Sameer Bhaskar' },
      { role: 'Vehicle Physics, Drift & Handling', names: 'Sameer Bhaskar' },
      { role: 'UI / UX & Garage Showroom Design', names: 'Sameer Bhaskar' },
      { role: '3D World Integration & Visual Effects', names: 'Sameer Bhaskar' },
    ],
  },
  {
    category: '3D CAR MODELS & TRACK ASSETS (ATTRIBUTION)',
    entries: [
      { role: 'Venom V12 (v12_goblin)', names: 'ollitei (Sketchfab · CC-BY 4.0)' },
      { role: 'Shadow R35 & Blaze M4 (apex_g82 / razor_f82)', names: 'vecarz / kevin (Sketchfab · CC-BY 4.0)' },
      { role: 'Viper GTS & Phantom P1 (solstice_ie / silver_arrow)', names: 'kevin (Sketchfab · CC-BY 4.0)' },
      { role: 'Apex Valkyr (valkyr_aero)', names: 'Res1n (Sketchfab · CC-BY 4.0)' },
      { role: 'Nitro GT-86, Le Mans Hyper-X & Fury 458', names: 'Sketchfab & Three.js CC-BY / CC0 Contributors' },
      { role: '3D Drift Track, Environment Props & Skies', names: 'Poly Haven & Sketchfab CC-BY / CC0 Contributors' },
    ],
  },
  {
    category: 'AUDIO & MUSIC ASSETS (ATTRIBUTION)',
    entries: [
      { role: 'Race Background Music', names: 'Alex Morgan (Pixabay)' },
      { role: 'Engine, Throttle & Crash Sound Effects', names: 'Dragon Studio · Tanweraman (Pixabay)' },
      { role: 'Tire Drift & Car Pass-By Sound Effects', names: 'PoorArtistt · Moeeza3 · Spinopel (Pixabay)' },
      { role: 'Ambient & Voice Sound Clips', names: 'Liecio · Ribhav Agrawal · Universfield · PhatPhrogStudio · Olenchic' },
    ],
  },
  {
    category: 'SPECIAL THANKS',
    entries: [
      { role: 'Dedicated To', names: 'Every Player Enjoying Chase Master' },
    ],
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  openedFrom,
  onUpdateSettings,
  onResetDefaults,
  onBackToMenu,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('controls');
  const [creditsPaused, setCreditsPaused] = useState<boolean>(false);
  const creditsScrollRef = useRef<HTMLDivElement | null>(null);
  const creditsAccumRef = useRef<number>(0);

  // Auto-scrolling credits crawl when the Credits tab is active
  useEffect(() => {
    if (activeTab !== 'credits') return;
    const container = creditsScrollRef.current;
    if (container) {
      container.scrollTop = 0;
      creditsAccumRef.current = 0;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const stepCrawl = (now: number) => {
      const dt = Math.min(0.064, Math.max(0.0, (now - lastTime) / 1000));
      lastTime = now;
      const el = creditsScrollRef.current;
      if (el && !creditsPaused) {
        creditsAccumRef.current += dt * 42;
        if (creditsAccumRef.current >= 0.5) {
          const delta = creditsAccumRef.current;
          creditsAccumRef.current = 0;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) {
            el.scrollTop = 0;
          } else {
            el.scrollTop += delta;
          }
        }
      }
      rafId = window.requestAnimationFrame(stepCrawl);
    };

    rafId = window.requestAnimationFrame(stepCrawl);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [activeTab, creditsPaused]);

  const triggerSettingHaptic = (ms = 18) => {
    if (!settings.hapticVibration) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // ignore
    }
  };

  const handleSelectControlMode = async (mode: ControlMode) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    if (mode === 'tilt') {
      await requestMotionSensorPermissions();
    }
    onUpdateSettings({ controlMode: mode });
  };

  const handleSensitivityChange = (val: number) => {
    const clamped = Math.min(150, Math.max(50, Math.round(val)));
    onUpdateSettings({ steeringSensitivity: clamped });
  };

  const handleFrameRateChange = (fps: FrameRateLimit) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    onUpdateSettings({ frameRateLimit: fps });
  };

  const handleQualityChange = (tier: GraphicsQualityTier) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    onUpdateSettings({ graphicsQuality: tier });
  };

  const handleCameraModeChange = (mode: CameraViewMode) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    onUpdateSettings({ cameraMode: mode });
  };

  const handleToggleMinimap = (val: boolean) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    onUpdateSettings({ showMinimap: val });
  };

  const handleToggleOverheadTags = (val: boolean) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    onUpdateSettings({ showOverheadTags: val });
  };

  const handleToggleSpeedLinesShake = (val: boolean) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    onUpdateSettings({ speedLinesAndShake: val });
  };

  const handleToggleMuteAll = (muted: boolean) => {
    triggerSettingHaptic(18);
    onUpdateSettings({ muteAll: muted });
    if (!muted) {
      window.__theRaceEngine?.playUiClick('click');
    }
  };

  const handleToggleHaptics = (enabled: boolean) => {
    window.__theRaceEngine?.playUiClick('click');
    if (enabled) {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([22, 35, 28]);
        }
      } catch {
        // ignore
      }
    }
    onUpdateSettings({ hapticVibration: enabled });
  };

  const handleResetAll = () => {
    window.__theRaceEngine?.playUiClick('equip');
    triggerSettingHaptic(25);
    onResetDefaults();
  };

  const isDefaultState =
    settings.controlMode === DEFAULT_APP_SETTINGS.controlMode &&
    settings.steeringSensitivity === DEFAULT_APP_SETTINGS.steeringSensitivity &&
    settings.cameraMode === DEFAULT_APP_SETTINGS.cameraMode &&
    settings.showMinimap === DEFAULT_APP_SETTINGS.showMinimap &&
    settings.showOverheadTags === DEFAULT_APP_SETTINGS.showOverheadTags &&
    settings.frameRateLimit === DEFAULT_APP_SETTINGS.frameRateLimit &&
    settings.graphicsQuality === DEFAULT_APP_SETTINGS.graphicsQuality &&
    settings.speedLinesAndShake === DEFAULT_APP_SETTINGS.speedLinesAndShake &&
    settings.engineRaceSfxVolume === DEFAULT_APP_SETTINGS.engineRaceSfxVolume &&
    settings.uiGarageSfxVolume === DEFAULT_APP_SETTINGS.uiGarageSfxVolume &&
    settings.muteAll === DEFAULT_APP_SETTINGS.muteAll &&
    settings.hapticVibration === DEFAULT_APP_SETTINGS.hapticVibration;

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-md select-none font-['Plus_Jakarta_Sans']"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          window.__theRaceEngine?.playUiClick('click');
          onClose();
        }
      }}
    >
      <div className="w-[94vw] max-w-[720px] h-[90vh] max-h-[500px] rounded-xl bg-[#0B111E]/96 text-slate-100 border border-white/15 shadow-[0_24px_64px_rgba(2,6,23,0.78)] flex flex-col overflow-hidden">
        {/* Compact Dark Motorsport Header */}
        <header className="px-3 sm:px-4 py-2 bg-slate-950/85 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 shrink-0">
            {openedFrom === 'race' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick('click');
                    onClose();
                  }}
                  style={{ touchAction: 'manipulation' }}
                  className="h-7 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 border border-emerald-300/40 text-[10px] font-['Orbitron'] font-black text-slate-950 flex items-center gap-1 cursor-pointer active:scale-95 transition whitespace-nowrap"
                >
                  <span>▶ CONTINUE</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick('click');
                    onBackToMenu();
                  }}
                  style={{ touchAction: 'manipulation' }}
                  className="h-7 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[10px] font-['Orbitron'] font-bold text-slate-200 flex items-center gap-1 cursor-pointer active:scale-95 transition whitespace-nowrap"
                >
                  <span>HOME</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick('click');
                  onClose();
                }}
                style={{ touchAction: 'manipulation' }}
                className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-[11px] font-semibold text-slate-200 hover:text-white flex items-center gap-1 cursor-pointer active:scale-95 transition whitespace-nowrap"
              >
                <span className="text-amber-400 font-black">←</span>
                <span>Lobby</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-center min-w-0">
            <h1 className="font-['Orbitron'] font-black text-xs sm:text-sm tracking-[0.14em] text-white uppercase leading-none whitespace-nowrap">
              {openedFrom === 'race' ? 'PAUSED' : 'SETTINGS'}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleResetAll}
            disabled={isDefaultState}
            style={{ touchAction: 'manipulation' }}
            className={`h-7 px-2.5 rounded-lg border text-[10px] sm:text-[11px] font-bold flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
              isDefaultState
                ? 'bg-white/[0.03] border-white/10 text-slate-500 cursor-default'
                : 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/50 text-amber-300 cursor-pointer active:scale-95'
            }`}
          >
            <span>Reset</span>
          </button>
        </header>

        {/* IN-RACE PAUSE QUICK SWITCHER BAR (Ultra-Compact) */}
        {openedFrom === 'race' && (
          <div className="px-3 sm:px-4 py-1.5 bg-slate-900/75 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1">
              <span className="font-['Orbitron'] font-bold text-[9px] text-slate-400 tracking-wider uppercase whitespace-nowrap mr-1">
                Steer
              </span>
              <button
                type="button"
                onClick={() => handleSelectControlMode('touch')}
                style={{ touchAction: 'manipulation' }}
                className={`h-6 px-2 rounded-md font-['Orbitron'] font-bold text-[9px] tracking-wider uppercase transition cursor-pointer active:scale-95 ${
                  settings.controlMode === 'touch'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/[0.06] text-slate-300 border border-white/15 hover:border-white/30'
                }`}
              >
                Touch
              </button>
              <button
                type="button"
                onClick={() => handleSelectControlMode('tilt')}
                style={{ touchAction: 'manipulation' }}
                className={`h-6 px-2 rounded-md font-['Orbitron'] font-bold text-[9px] tracking-wider uppercase transition cursor-pointer active:scale-95 ${
                  settings.controlMode === 'tilt'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/[0.06] text-slate-300 border border-white/15 hover:border-white/30'
                }`}
              >
                Tilt
              </button>
            </div>

            <div className="flex items-center gap-1">
              <span className="font-['Orbitron'] font-bold text-[9px] text-slate-400 tracking-wider uppercase whitespace-nowrap mr-1">
                Cam
              </span>
              {(
                [
                  { id: 1, label: 'Chase' },
                  { id: 2, label: 'Hood' },
                  { id: 4, label: 'Far' },
                ] as { id: CameraViewMode; label: string }[]
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleCameraModeChange(cam.id)}
                  style={{ touchAction: 'manipulation' }}
                  className={`h-6 px-2 rounded-md font-['Orbitron'] font-bold text-[9px] tracking-wider uppercase transition cursor-pointer active:scale-95 ${
                    settings.cameraMode === cam.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/[0.06] text-slate-300 border border-white/15 hover:border-white/30'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* COMPACT DARK TABS: Controls | Graphics | Audio | Credits */}
        <nav className="px-3 sm:px-4 bg-slate-950/60 border-b border-white/10 flex items-center justify-center sm:justify-start gap-4 sm:gap-6 shrink-0">
          {(
            [
              { id: 'controls', label: 'Controls' },
              { id: 'graphics', label: 'Graphics' },
              { id: 'audio', label: 'Audio' },
              { id: 'credits', label: 'Credits' },
            ] as { id: SettingsTabId; label: string }[]
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick('click');
                  triggerSettingHaptic(12);
                  setActiveTab(tab.id);
                }}
                style={{ touchAction: 'manipulation' }}
                className={`py-2 text-[10px] sm:text-[11px] font-['Orbitron'] font-bold uppercase tracking-[0.12em] border-b-2 transition cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'border-amber-400 text-amber-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* MAIN CONTENT AREA */}
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* ================= TAB 1: CONTROLS ================= */}
          {activeTab === 'controls' && (
            <div
              className="w-full h-full overflow-y-auto overscroll-contain px-3 sm:px-4 py-2.5 flex flex-col justify-start gap-2.5"
              style={{ touchAction: 'pan-y' }}
            >
              {/* Row 1: Control Mode (Touch | Tilt) */}
              <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 shrink-0">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider whitespace-nowrap">
                      Control Mode
                    </h2>
                    <span className="text-[10px] text-slate-400 truncate">
                      Choose how to steer
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/35 text-[9px] font-['Orbitron'] font-bold text-amber-300 uppercase shrink-0">
                    {settings.controlMode === 'touch' ? 'Touch' : 'Tilt'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectControlMode('touch')}
                    style={{ touchAction: 'manipulation' }}
                    className={`px-2.5 py-2 rounded-lg border text-left transition cursor-pointer active:scale-[0.99] flex flex-col gap-1 ${
                      settings.controlMode === 'touch'
                        ? 'bg-amber-400/12 border-amber-400/70'
                        : 'bg-slate-900/60 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-['Orbitron'] font-bold text-[10px] sm:text-[11px] text-white uppercase">
                        Touch Buttons
                      </span>
                      <span
                        className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          settings.controlMode === 'touch'
                            ? 'border-amber-400 bg-amber-400/20'
                            : 'border-slate-500'
                        }`}
                      >
                        {settings.controlMode === 'touch' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        )}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-tight">
                      On-screen left/right arrows; brake or double-tap to drift
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectControlMode('tilt')}
                    style={{ touchAction: 'manipulation' }}
                    className={`px-2.5 py-2 rounded-lg border text-left transition cursor-pointer active:scale-[0.99] flex flex-col gap-1 ${
                      settings.controlMode === 'tilt'
                        ? 'bg-amber-400/12 border-amber-400/70'
                        : 'bg-slate-900/60 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-['Orbitron'] font-bold text-[10px] sm:text-[11px] text-white uppercase">
                        Tilt Steering
                      </span>
                      <span
                        className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          settings.controlMode === 'tilt'
                            ? 'border-amber-400 bg-amber-400/20'
                            : 'border-slate-500'
                        }`}
                      >
                        {settings.controlMode === 'tilt' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        )}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-tight">
                      Calibrated phone tilt steering with center deadzone
                    </p>
                  </button>
                </div>
              </section>

              {/* Row 2: Steering Sensitivity + Camera View side-by-side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider">
                        Steering Sensitivity
                      </h2>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Turn response speed
                      </p>
                    </div>
                    <span className="font-['Orbitron'] font-extrabold text-xs text-amber-300 tabular-nums shrink-0">
                      {settings.steeringSensitivity}%
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <input
                      type="range"
                      min={50}
                      max={150}
                      step={5}
                      value={settings.steeringSensitivity}
                      onChange={(e) => handleSensitivityChange(Number(e.target.value))}
                      aria-label="Steering Sensitivity"
                      className="w-full h-1.5 rounded-lg appearance-none bg-slate-700 accent-amber-400 cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                      <span>50%</span>
                      <button
                        type="button"
                        onClick={() => {
                          window.__theRaceEngine?.playUiClick('click');
                          handleSensitivityChange(100);
                        }}
                        className="text-amber-300 font-semibold hover:underline cursor-pointer"
                      >
                        100% Default
                      </button>
                      <span>150%</span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider">
                        Camera View
                      </h2>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Default driving angle
                      </p>
                    </div>
                    <span className="font-['Orbitron'] font-bold text-[10px] text-amber-300 uppercase shrink-0">
                      {settings.cameraMode === 2 ? 'Hood' : settings.cameraMode === 4 ? 'Far' : 'Chase'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 1, title: 'Chase', hint: 'Balanced' },
                        { id: 2, title: 'Hood', hint: 'Fast feel' },
                        { id: 4, title: 'Far', hint: 'Wide view' },
                      ] as { id: CameraViewMode; title: string; hint: string }[]
                    ).map((cam) => {
                      const active = settings.cameraMode === cam.id;
                      return (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => handleCameraModeChange(cam.id)}
                          style={{ touchAction: 'manipulation' }}
                          className={`py-1.5 px-2 rounded-lg border text-center transition cursor-pointer active:scale-95 ${
                            active
                              ? 'bg-amber-400 border-amber-300 text-slate-950'
                              : 'bg-slate-900/60 border-white/10 text-slate-200 hover:border-white/25'
                          }`}
                        >
                          <div className="font-['Orbitron'] font-extrabold text-[10px] uppercase leading-tight">
                            {cam.title}
                          </div>
                          <div
                            className={`text-[9px] leading-tight mt-0.5 ${
                              active ? 'text-slate-900/80 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {cam.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ================= TAB 2: GRAPHICS ================= */}
          {activeTab === 'graphics' && (
            <div
              className="w-full h-full overflow-y-auto overscroll-contain px-3 sm:px-4 py-2.5 flex flex-col justify-start gap-2.5"
              style={{ touchAction: 'pan-y' }}
            >
              {/* Row 1: Graphics Quality + Frame Rate side-by-side */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 shrink-0">
                <section className="sm:col-span-3 rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider">
                      Graphics Quality
                    </h2>
                    <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/35 text-[9px] font-['Orbitron'] font-bold text-amber-300 uppercase">
                      {settings.graphicsQuality}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'low', title: 'Low', hint: 'Battery' },
                        { id: 'medium', title: 'Medium', hint: 'Balanced' },
                        { id: 'high', title: 'High', hint: 'Max detail' },
                      ] as { id: GraphicsQualityTier; title: string; hint: string }[]
                    ).map((preset) => {
                      const active = settings.graphicsQuality === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleQualityChange(preset.id)}
                          style={{ touchAction: 'manipulation' }}
                          className={`py-1.5 px-2 rounded-lg border text-center transition cursor-pointer active:scale-95 ${
                            active
                              ? 'bg-amber-400 border-amber-300 text-slate-950'
                              : 'bg-slate-900/60 border-white/10 text-slate-200 hover:border-white/25'
                          }`}
                        >
                          <div className="font-['Orbitron'] font-extrabold text-[10px] uppercase leading-tight">
                            {preset.title}
                          </div>
                          <div
                            className={`text-[9px] leading-tight mt-0.5 ${
                              active ? 'text-slate-900/80 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {preset.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="sm:col-span-2 rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider">
                      Frame Rate
                    </h2>
                    <span className="font-['Orbitron'] font-extrabold text-[11px] text-amber-300 tabular-nums">
                      {settings.frameRateLimit} FPS
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {([60, 120] as FrameRateLimit[]).map((fps) => {
                      const active = settings.frameRateLimit === fps;
                      return (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => handleFrameRateChange(fps)}
                          style={{ touchAction: 'manipulation' }}
                          className={`py-2 px-2 rounded-lg font-['Orbitron'] font-extrabold text-[10px] sm:text-[11px] border transition cursor-pointer whitespace-nowrap active:scale-95 ${
                            active
                              ? 'bg-amber-400 border-amber-300 text-slate-950'
                              : 'bg-slate-900/60 border-white/10 text-slate-200 hover:border-white/25'
                          }`}
                        >
                          {fps} FPS
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Row 2: 3 Compact Switch Cards (Speed Lines & Shake, Mini-Map, Overhead Markers) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-bold text-[10px] text-white uppercase tracking-wider leading-tight">
                        Speed FX &amp; Shake
                      </h2>
                      <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                        High-speed lines &amp; impact shake
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.speedLinesAndShake}
                      onClick={() => handleToggleSpeedLinesShake(!settings.speedLinesAndShake)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.speedLinesAndShake
                          ? 'bg-amber-400 justify-end'
                          : 'bg-slate-700 border border-white/15 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-slate-950 shadow-xs" />
                    </button>
                  </div>
                  <div className="text-[9px] font-['Orbitron'] font-bold uppercase tracking-wider">
                    <span className={settings.speedLinesAndShake ? 'text-amber-300' : 'text-slate-500'}>
                      {settings.speedLinesAndShake ? 'ON' : 'OFF'}
                    </span>
                  </div>
                </section>

                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-bold text-[10px] text-white uppercase tracking-wider leading-tight">
                        Track Mini-Map
                      </h2>
                      <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                        Circuit radar during races
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.showMinimap}
                      onClick={() => handleToggleMinimap(!settings.showMinimap)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.showMinimap
                          ? 'bg-amber-400 justify-end'
                          : 'bg-slate-700 border border-white/15 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-slate-950 shadow-xs" />
                    </button>
                  </div>
                  <div className="text-[9px] font-['Orbitron'] font-bold uppercase tracking-wider">
                    <span className={settings.showMinimap ? 'text-amber-300' : 'text-slate-500'}>
                      {settings.showMinimap ? 'SHOWN' : 'HIDDEN'}
                    </span>
                  </div>
                </section>

                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-bold text-[10px] text-white uppercase tracking-wider leading-tight">
                        Overhead Markers
                      </h2>
                      <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                        Floating rival tags over cars
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.showOverheadTags}
                      onClick={() => handleToggleOverheadTags(!settings.showOverheadTags)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.showOverheadTags
                          ? 'bg-amber-400 justify-end'
                          : 'bg-slate-700 border border-white/15 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-slate-950 shadow-xs" />
                    </button>
                  </div>
                  <div className="text-[9px] font-['Orbitron'] font-bold uppercase tracking-wider">
                    <span className={settings.showOverheadTags ? 'text-amber-300' : 'text-slate-500'}>
                      {settings.showOverheadTags ? 'SHOWN' : 'HIDDEN'}
                    </span>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ================= TAB 3: AUDIO & HAPTICS ================= */}
          {activeTab === 'audio' && (
            <div
              className="w-full h-full overflow-y-auto overscroll-contain px-3 sm:px-4 py-2.5 flex flex-col justify-start gap-2.5"
              style={{ touchAction: 'pan-y' }}
            >
              {/* Row 1: Engine & Race Sound + Mute All */}
              <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col gap-2 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider">
                      Engine &amp; Race Sound
                    </h2>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Engine roar, drift tires, impacts &amp; race music
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-['Orbitron'] font-extrabold text-xs text-amber-300 tabular-nums">
                      {settings.muteAll ? 'MUTED' : `${settings.engineRaceSfxVolume}%`}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleMuteAll(!settings.muteAll)}
                      style={{ touchAction: 'manipulation' }}
                      className={`h-6 px-2.5 rounded-md text-[10px] font-bold border transition cursor-pointer whitespace-nowrap ${
                        settings.muteAll
                          ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                          : 'bg-white/[0.07] border-white/15 text-slate-200 hover:bg-white/[0.14]'
                      }`}
                    >
                      {settings.muteAll ? 'Mute: ON' : 'Mute: OFF'}
                    </button>
                  </div>
                </div>

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={settings.muteAll}
                  value={settings.engineRaceSfxVolume}
                  onChange={(e) =>
                    onUpdateSettings({ engineRaceSfxVolume: Number(e.target.value) })
                  }
                  aria-label="Engine and Race Sound Volume"
                  className="w-full h-1.5 rounded-lg appearance-none bg-slate-700 accent-amber-400 cursor-pointer disabled:opacity-40"
                />
              </section>

              {/* Row 2: Menu Sound + Vibration side-by-side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider">
                        Menu &amp; Garage SFX
                      </h2>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Clicks, upgrades &amp; unlocks
                      </p>
                    </div>
                    <span className="font-['Orbitron'] font-extrabold text-xs text-amber-300 tabular-nums shrink-0">
                      {settings.muteAll ? 'MUTED' : `${settings.uiGarageSfxVolume}%`}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={settings.muteAll}
                      value={settings.uiGarageSfxVolume}
                      onChange={(e) => {
                        onUpdateSettings({ uiGarageSfxVolume: Number(e.target.value) });
                      }}
                      onMouseUp={() => window.__theRaceEngine?.playUiClick('click')}
                      onTouchEnd={() => window.__theRaceEngine?.playUiClick('click')}
                      aria-label="Menu and Garage Sound Volume"
                      className="w-full h-1.5 rounded-lg appearance-none bg-slate-700 accent-amber-400 cursor-pointer disabled:opacity-40"
                    />
                    <div className="flex items-center justify-between text-[9px] font-medium text-slate-500">
                      <span>0%</span>
                      <span>UI &amp; Garage</span>
                      <span>100%</span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-[11px] text-white uppercase tracking-wider">
                        Vibration
                      </h2>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Haptic feedback on upgrades, drifts &amp; impacts
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.hapticVibration}
                      onClick={() => handleToggleHaptics(!settings.hapticVibration)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.hapticVibration
                          ? 'bg-amber-400 justify-end'
                          : 'bg-slate-700 border border-white/15 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-slate-950 shadow-xs" />
                    </button>
                  </div>

                  <div className="text-[10px] font-['Orbitron'] font-bold uppercase tracking-wider">
                    <span className={settings.hapticVibration ? 'text-amber-300' : 'text-slate-500'}>
                      {settings.hapticVibration ? 'VIBRATION ON' : 'VIBRATION OFF'}
                    </span>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ================= TAB 4: CREDITS (INDIE GAME BY SAMEER BHASKAR + ASSET CREATORS) ================= */}
          {activeTab === 'credits' && (
            <div className="w-full h-full px-3 sm:px-4 py-2.5 flex flex-col overflow-hidden">
              <section className="w-full flex-1 min-h-0 rounded-xl bg-white/[0.04] border border-white/10 flex flex-col overflow-hidden relative">
                {/* Compact Top Controls Strip */}
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-950/65 border-b border-white/10 shrink-0 z-10">
                  <span className="font-['Orbitron'] font-bold text-[10px] text-amber-300 uppercase tracking-wider">
                    CHASE MASTER · CREDITS
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        window.__theRaceEngine?.playUiClick('click');
                        setCreditsPaused((p) => !p);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className="py-1 px-2.5 rounded-md bg-white/[0.07] hover:bg-white/[0.15] border border-white/15 text-[10px] font-bold text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      {creditsPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        window.__theRaceEngine?.playUiClick('click');
                        if (creditsScrollRef.current) {
                          creditsScrollRef.current.scrollTop = 0;
                        }
                        setCreditsPaused(false);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className="py-1 px-2.5 rounded-md bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-[10px] font-bold text-amber-300 cursor-pointer whitespace-nowrap"
                    >
                      Restart
                    </button>
                  </div>
                </div>

                {/* Auto-Scrolling Cinema Crawl Viewport */}
                <div
                  ref={creditsScrollRef}
                  onPointerDown={() => setCreditsPaused(true)}
                  onPointerUp={() => setCreditsPaused(false)}
                  onPointerCancel={() => setCreditsPaused(false)}
                  className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-10 py-6 text-center space-y-7"
                  style={{
                    touchAction: 'pan-y',
                    maskImage:
                      'linear-gradient(to bottom, transparent 0%, black 8%, black 92%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, transparent 0%, black 8%, black 92%, transparent 100%)',
                  }}
                >
                  <div className="pt-1 pb-2 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-[0.24em] text-amber-300">
                      An Indie Arcade Racing Game By Sameer Bhaskar
                    </div>
                    <h2 className="font-['Orbitron'] font-black text-xl sm:text-2xl tracking-widest text-white uppercase">
                      CHASE MASTER
                    </h2>
                    <p className="text-[11px] text-slate-300 font-semibold">
                      Solo Developed by Sameer Bhaskar
                    </p>
                  </div>

                  {INDIE_CREDITS_SECTIONS.map((sec, sIdx) => (
                    <div key={sIdx} className="space-y-2 max-w-xl mx-auto">
                      <h3 className="font-['Orbitron'] font-extrabold text-[10px] sm:text-[11px] tracking-[0.14em] text-amber-300 uppercase border-b border-white/10 pb-1.5">
                        {sec.category}
                      </h3>
                      <div className="space-y-1.5">
                        {sec.entries.map((item, eIdx) => (
                          <div
                            key={eIdx}
                            className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-3 text-center sm:text-left"
                          >
                            <span className="text-[11px] text-slate-400 font-medium">
                              {item.role}
                            </span>
                            <span className="text-[11px] font-bold text-slate-100">
                              {item.names}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  <div className="pt-4 pb-12 space-y-1 text-center">
                    <div className="font-['Orbitron'] font-black text-xs sm:text-sm tracking-widest text-amber-300 uppercase">
                      THANK YOU FOR PLAYING
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Created by Sameer Bhaskar · 3D Models &amp; Audio Assets Used Under CC-BY 4.0 &amp; CC0
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
