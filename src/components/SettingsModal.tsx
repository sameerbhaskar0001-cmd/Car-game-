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
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-2.5 sm:p-5 bg-slate-900/45 select-none font-['Plus_Jakarta_Sans']"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          window.__theRaceEngine?.playUiClick('click');
          onClose();
        }
      }}
    >
      <div className="w-[95vw] max-w-[840px] h-[90vh] max-h-[650px] rounded-2xl bg-[#F4F6FA] text-[#0F172A] border border-slate-200/90 shadow-[0_24px_64px_rgba(15,23,42,0.36)] flex flex-col overflow-hidden">
        {/* Clean Light Header */}
        <header className="px-4 sm:px-6 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            {openedFrom === 'race' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    window.__theRaceEngine?.playUiClick('click');
                    onClose();
                  }}
                  style={{ touchAction: 'manipulation' }}
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 border border-emerald-700 text-xs font-['Orbitron'] font-black text-white flex items-center gap-1.5 cursor-pointer active:scale-95 transition whitespace-nowrap shadow-xs"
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
                  className="h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-['Orbitron'] font-bold text-slate-700 flex items-center gap-1 cursor-pointer active:scale-95 transition whitespace-nowrap"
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
                className="h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 cursor-pointer active:scale-95 transition whitespace-nowrap"
              >
                <span className="text-sky-600 font-black text-sm">←</span>
                <span>Lobby</span>
              </button>
            )}
          </div>

          <div className="flex flex-col items-center justify-center min-w-0">
            <h1 className="font-['Orbitron'] font-black text-sm sm:text-base tracking-wider text-slate-900 uppercase leading-none whitespace-nowrap">
              {openedFrom === 'race' ? 'PAUSED' : 'SETTINGS'}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleResetAll}
            disabled={isDefaultState}
            style={{ touchAction: 'manipulation' }}
            className={`h-9 px-3.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
              isDefaultState
                ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-default'
                : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-700 cursor-pointer active:scale-95 shadow-xs'
            }`}
          >
            <span>Reset Defaults</span>
          </button>
        </header>

        {/* IN-RACE PAUSE QUICK SWITCHER BAR (Steering Mode + Camera View) */}
        {openedFrom === 'race' && (
          <div className="px-4 sm:px-6 py-2.5 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="font-['Orbitron'] font-bold text-[10px] text-slate-500 tracking-wider uppercase whitespace-nowrap mr-1">
                Steer
              </span>
              <button
                type="button"
                onClick={() => handleSelectControlMode('touch')}
                style={{ touchAction: 'manipulation' }}
                className={`h-8 px-2.5 sm:px-3 rounded-lg font-['Orbitron'] font-bold text-[10px] sm:text-xs tracking-wider uppercase transition cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                  settings.controlMode === 'touch'
                    ? 'bg-sky-600 text-white shadow-xs ring-2 ring-sky-300'
                    : 'bg-white text-slate-700 border border-slate-300 hover:border-slate-400'
                }`}
              >
                <span className="px-1 py-0.5 rounded bg-black/15 font-black text-[10px] leading-none">
                  &lt;&gt;
                </span>
                <span>Touch</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectControlMode('tilt')}
                style={{ touchAction: 'manipulation' }}
                className={`h-8 px-2.5 sm:px-3 rounded-lg font-['Orbitron'] font-bold text-[10px] sm:text-xs tracking-wider uppercase transition cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                  settings.controlMode === 'tilt'
                    ? 'bg-sky-600 text-white shadow-xs ring-2 ring-sky-300'
                    : 'bg-white text-slate-700 border border-slate-300 hover:border-slate-400'
                }`}
              >
                <span>Tilt</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-['Orbitron'] font-bold text-[10px] text-slate-500 tracking-wider uppercase whitespace-nowrap mr-1">
                Camera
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
                  className={`h-8 px-2.5 sm:px-3 rounded-lg font-['Orbitron'] font-bold text-[10px] sm:text-xs tracking-wider uppercase transition cursor-pointer active:scale-95 ${
                    settings.cameraMode === cam.id
                      ? 'bg-sky-600 text-white shadow-xs ring-2 ring-sky-300'
                      : 'bg-white text-slate-700 border border-slate-300 hover:border-slate-400'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* CLEAN LIGHT SEGMENTED TABS: Controls | Graphics | Audio | Credits */}
        <nav className="px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-center sm:justify-start gap-5 sm:gap-7 shrink-0">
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
                className={`py-3 text-xs font-bold uppercase tracking-[0.1em] border-b-2 transition cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'border-sky-600 text-sky-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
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
              className="w-full h-full overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 flex flex-col justify-start gap-3.5"
              style={{ touchAction: 'pan-y' }}
            >
              {/* Card 1: Control Mode (Touch Buttons | Tilt Steering) */}
              <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs shrink-0">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                      Control Mode
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Choose how you want to steer your car
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-700 uppercase shrink-0">
                    {settings.controlMode === 'touch' ? 'Touch Buttons' : 'Tilt Steering'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
                  {/* 1. Touch Buttons */}
                  <button
                    type="button"
                    onClick={() => handleSelectControlMode('touch')}
                    style={{ touchAction: 'manipulation' }}
                    className={`p-3.5 sm:p-4 rounded-xl border text-left transition cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                      settings.controlMode === 'touch'
                        ? 'bg-sky-50/85 border-sky-500 ring-1 ring-sky-200'
                        : 'bg-[#F8FAFC] border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase">
                        TOUCH BUTTONS
                      </div>
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          settings.controlMode === 'touch'
                            ? 'border-sky-600 bg-sky-50'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {settings.controlMode === 'touch' && (
                          <div className="w-2 h-2 rounded-full bg-sky-600" />
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Steer left and right with on-screen arrows; hold Brake or double-tap to drift
                    </p>
                  </button>

                  {/* 2. Calibrated Tilt Steering */}
                  <button
                    type="button"
                    onClick={() => handleSelectControlMode('tilt')}
                    style={{ touchAction: 'manipulation' }}
                    className={`p-3.5 sm:p-4 rounded-xl border text-left transition cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                      settings.controlMode === 'tilt'
                        ? 'bg-sky-50/85 border-sky-500 ring-1 ring-sky-200'
                        : 'bg-[#F8FAFC] border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase">
                        TILT STEERING
                      </div>
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          settings.controlMode === 'tilt'
                            ? 'border-sky-600 bg-sky-50'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {settings.controlMode === 'tilt' && (
                          <div className="w-2 h-2 rounded-full bg-sky-600" />
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Calibrated phone tilt steering with center deadzone and smooth handling
                    </p>
                  </button>
                </div>
              </section>

              {/* Card 2: Steering Sensitivity Slider */}
              <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                      Steering Sensitivity
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Adjust how fast your car responds when turning
                    </p>
                  </div>
                  <span className="font-['Orbitron'] font-extrabold text-sm sm:text-base text-sky-700 tabular-nums shrink-0">
                    {settings.steeringSensitivity}%
                  </span>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <input
                    type="range"
                    min={50}
                    max={150}
                    step={5}
                    value={settings.steeringSensitivity}
                    onChange={(e) => handleSensitivityChange(Number(e.target.value))}
                    aria-label="Steering Sensitivity"
                    className="w-full h-2 rounded-lg appearance-none bg-slate-200 accent-sky-600 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                    <span>50% (Smooth)</span>
                    <button
                      type="button"
                      onClick={() => {
                        window.__theRaceEngine?.playUiClick('click');
                        handleSensitivityChange(100);
                      }}
                      className="text-sky-600 font-bold hover:underline cursor-pointer"
                    >
                      100% Default
                    </button>
                    <span>150% (Fast)</span>
                  </div>
                </div>
              </section>

              {/* Card 3: Camera View (Shifted from Race HUD to keep driving screen uncluttered) */}
              <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs shrink-0">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                      Camera View
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pick your default driving camera angle
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-700 uppercase shrink-0">
                    {settings.cameraMode === 2 ? 'Hood' : settings.cameraMode === 4 ? 'Far' : 'Chase'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                  {(
                    [
                      {
                        id: 1,
                        title: 'Chase',
                        subtitle: 'Balanced behind-the-car racing view',
                      },
                      {
                        id: 2,
                        title: 'Hood',
                        subtitle: 'Low bumper angle for maximum speed feel',
                      },
                      {
                        id: 4,
                        title: 'Far',
                        subtitle: 'Wider high view for seeing corners ahead',
                      },
                    ] as { id: CameraViewMode; title: string; subtitle: string }[]
                  ).map((cam) => {
                    const active = settings.cameraMode === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => handleCameraModeChange(cam.id)}
                        style={{ touchAction: 'manipulation' }}
                        className={`p-3 sm:p-4 rounded-xl border text-left transition cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                          active
                            ? 'bg-sky-50/85 border-sky-500 ring-1 ring-sky-200'
                            : 'bg-[#F8FAFC] border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase">
                            {cam.title}
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              active ? 'border-sky-600 bg-sky-50' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {active && <span className="w-2 h-2 rounded-full bg-sky-600" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug">{cam.subtitle}</p>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* ================= TAB 2: GRAPHICS ================= */}
          {activeTab === 'graphics' && (
            <div
              className="w-full h-full overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 flex flex-col justify-start gap-3.5"
              style={{ touchAction: 'pan-y' }}
            >
              {/* Card 1: Graphics Quality Presets (Low | Medium | High) */}
              <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs shrink-0">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                      Graphics Quality
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Choose between battery saving performance or maximum visual detail
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-700 uppercase shrink-0">
                    {settings.graphicsQuality}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                  {(
                    [
                      {
                        id: 'low',
                        title: 'Low',
                        subtitle: 'Fastest speed & battery saver for all phones',
                      },
                      {
                        id: 'medium',
                        title: 'Medium',
                        subtitle: 'Balanced visuals and smooth performance',
                      },
                      {
                        id: 'high',
                        title: 'High',
                        subtitle: 'Best car reflections, shadows & drift smoke',
                      },
                    ] as { id: GraphicsQualityTier; title: string; subtitle: string }[]
                  ).map((preset) => {
                    const active = settings.graphicsQuality === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleQualityChange(preset.id)}
                        style={{ touchAction: 'manipulation' }}
                        className={`p-3 sm:p-4 rounded-xl border text-left transition cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                          active
                            ? 'bg-sky-50/85 border-sky-500 ring-1 ring-sky-200'
                            : 'bg-[#F8FAFC] border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase">
                            {preset.title}
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              active ? 'border-sky-600 bg-sky-50' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {active && <span className="w-2 h-2 rounded-full bg-sky-600" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug">{preset.subtitle}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Card 2 & 3 Grid: Frame Rate Limit (60 vs 120 FPS) + Speed Lines & Camera Shake Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 shrink-0">
                {/* Frame Rate Limit */}
                <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                        Frame Rate
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Higher frame rate makes gameplay look smoother
                      </p>
                    </div>
                    <span className="font-['Orbitron'] font-extrabold text-sm text-sky-700 tabular-nums shrink-0">
                      {settings.frameRateLimit} FPS
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    {([60, 120] as FrameRateLimit[]).map((fps) => {
                      const active = settings.frameRateLimit === fps;
                      return (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => handleFrameRateChange(fps)}
                          style={{ touchAction: 'manipulation' }}
                          className={`py-2.5 px-3 rounded-xl font-['Orbitron'] font-extrabold text-xs sm:text-sm border transition cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-sky-600 border-sky-600 text-white shadow-xs'
                              : 'bg-[#F8FAFC] border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                          }`}
                        >
                          {fps} FPS
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Speed Lines & Camera Shake Toggle */}
                <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                        Speed Lines &amp; Camera Shake
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Screen speed effects at high speed and camera shake on impacts
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.speedLinesAndShake}
                      onClick={() => handleToggleSpeedLinesShake(!settings.speedLinesAndShake)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-13 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.speedLinesAndShake
                          ? 'bg-sky-600 justify-end'
                          : 'bg-slate-200 border border-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-xs transition-transform" />
                    </button>
                  </div>

                  <div className="text-xs font-semibold text-slate-500 pt-1">
                    Status:{' '}
                    <span className={settings.speedLinesAndShake ? 'text-sky-700 font-bold' : 'text-slate-500'}>
                      {settings.speedLinesAndShake ? 'ON' : 'OFF'}
                    </span>
                  </div>
                </section>
              </div>

              {/* Card 4: Race HUD Display Toggles (Track Mini-Map & Overhead Markers) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 shrink-0">
                <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                        Track Mini-Map
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Show corner circuit radar during races
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.showMinimap}
                      onClick={() => handleToggleMinimap(!settings.showMinimap)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-13 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.showMinimap
                          ? 'bg-sky-600 justify-end'
                          : 'bg-slate-200 border border-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-xs transition-transform" />
                    </button>
                  </div>

                  <div className="text-xs font-semibold text-slate-500 pt-1">
                    Mini-Map:{' '}
                    <span className={settings.showMinimap ? 'text-sky-700 font-bold' : 'text-slate-500'}>
                      {settings.showMinimap ? 'SHOWN' : 'HIDDEN (CLEAN HUD)'}
                    </span>
                  </div>
                </section>

                <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                        Overhead Markers
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Show floating title tag and rival chevron markers over cars
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.showOverheadTags}
                      onClick={() => handleToggleOverheadTags(!settings.showOverheadTags)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-13 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.showOverheadTags
                          ? 'bg-sky-600 justify-end'
                          : 'bg-slate-200 border border-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-xs transition-transform" />
                    </button>
                  </div>

                  <div className="text-xs font-semibold text-slate-500 pt-1">
                    Markers:{' '}
                    <span className={settings.showOverheadTags ? 'text-sky-700 font-bold' : 'text-slate-500'}>
                      {settings.showOverheadTags ? 'SHOWN' : 'HIDDEN (CLEAN HUD)'}
                    </span>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ================= TAB 3: AUDIO & HAPTICS ================= */}
          {activeTab === 'audio' && (
            <div
              className="w-full h-full overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 flex flex-col justify-start gap-3.5"
              style={{ touchAction: 'pan-y' }}
            >
              {/* Card 1: Engine & Race SFX Volume + Mute All Toggle */}
              <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col gap-3 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                      Engine &amp; Race Sound
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Car engine, tire drift, impact effects, and race music volume
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-['Orbitron'] font-extrabold text-sm sm:text-base text-sky-700 tabular-nums">
                      {settings.muteAll ? 'MUTED' : `${settings.engineRaceSfxVolume}%`}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleToggleMuteAll(!settings.muteAll)}
                      style={{ touchAction: 'manipulation' }}
                      className={`py-1.5 px-3.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                        settings.muteAll
                          ? 'bg-rose-50 border-rose-300 text-rose-600'
                          : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {settings.muteAll ? 'Mute All: ON' : 'Mute All: OFF'}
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
                  className="w-full h-2 rounded-lg appearance-none bg-slate-200 accent-sky-600 cursor-pointer disabled:opacity-40"
                />
              </section>

              {/* Card 2 & 3 Grid: UI & Garage SFX Volume + Haptic Vibration Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 shrink-0">
                {/* UI & Garage SFX Volume */}
                <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                        Menu &amp; Garage Sound
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Button clicks, car upgrades, and unlock sounds
                      </p>
                    </div>
                    <span className="font-['Orbitron'] font-extrabold text-sm sm:text-base text-sky-700 tabular-nums shrink-0">
                      {settings.muteAll ? 'MUTED' : `${settings.uiGarageSfxVolume}%`}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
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
                      className="w-full h-2 rounded-lg appearance-none bg-slate-200 accent-sky-600 cursor-pointer disabled:opacity-40"
                    />
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                      <span>0%</span>
                      <span>Garage &amp; Menu</span>
                      <span>100%</span>
                    </div>
                  </div>
                </section>

                {/* Haptic Vibration Toggle */}
                <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm text-slate-900 uppercase tracking-wider">
                        Vibration
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Phone vibration on car upgrades, drifts, and impacts
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.hapticVibration}
                      onClick={() => handleToggleHaptics(!settings.hapticVibration)}
                      style={{ touchAction: 'manipulation' }}
                      className={`w-13 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                        settings.hapticVibration
                          ? 'bg-sky-600 justify-end'
                          : 'bg-slate-200 border border-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-xs transition-transform" />
                    </button>
                  </div>

                  <div className="text-xs font-semibold text-slate-500 pt-1">
                    Vibration:{' '}
                    <span className={settings.hapticVibration ? 'text-sky-700 font-bold' : 'text-slate-500'}>
                      {settings.hapticVibration ? 'ON' : 'OFF'}
                    </span>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ================= TAB 4: CREDITS (INDIE GAME BY SAMEER BHASKAR + ASSET CREATORS) ================= */}
          {activeTab === 'credits' && (
            <div className="w-full h-full px-4 sm:px-6 py-4 flex flex-col overflow-hidden">
              <section className="w-full flex-1 min-h-0 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex flex-col overflow-hidden relative">
                {/* Top Controls Strip for Credits Crawl */}
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 shrink-0 z-10">
                  <div className="flex items-center gap-2">
                    <span className="font-['Orbitron'] font-black text-xs sm:text-sm text-sky-700 uppercase tracking-wider">
                      CHASE MASTER · CREDITS
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        window.__theRaceEngine?.playUiClick('click');
                        setCreditsPaused((p) => !p);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className="py-1 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      {creditsPaused ? 'Resume Scroll' : 'Pause Scroll'}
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
                      className="py-1 px-3 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[11px] font-bold text-sky-700 cursor-pointer whitespace-nowrap"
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
                  className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-12 py-8 text-center space-y-10"
                  style={{
                    touchAction: 'pan-y',
                    maskImage:
                      'linear-gradient(to bottom, transparent 0%, black 8%, black 92%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, transparent 0%, black 8%, black 92%, transparent 100%)',
                  }}
                >
                  {/* Opening Indie Game Hero Block */}
                  <div className="pt-2 pb-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-[0.26em] text-sky-600">
                      An Indie Arcade Racing Game By Sameer Bhaskar
                    </div>
                    <h2 className="font-['Orbitron'] font-black text-2xl sm:text-4xl tracking-widest text-slate-900 uppercase">
                      CHASE MASTER
                    </h2>
                    <p className="text-xs sm:text-sm text-amber-600 font-bold">
                      Solo Developed by Sameer Bhaskar
                    </p>
                  </div>

                  {/* Credits Sections */}
                  {INDIE_CREDITS_SECTIONS.map((sec, sIdx) => (
                    <div key={sIdx} className="space-y-3.5 max-w-2xl mx-auto">
                      <h3 className="font-['Orbitron'] font-extrabold text-xs sm:text-sm tracking-[0.16em] text-sky-700 uppercase border-b border-slate-200 pb-2">
                        {sec.category}
                      </h3>
                      <div className="space-y-2.5">
                        {sec.entries.map((item, eIdx) => (
                          <div
                            key={eIdx}
                            className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4 text-center sm:text-left"
                          >
                            <span className="text-xs text-slate-500 font-medium">
                              {item.role}
                            </span>
                            <span className="text-xs sm:text-sm font-bold text-slate-900">
                              {item.names}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {/* Closing Roll */}
                  <div className="pt-6 pb-16 space-y-1.5 text-center">
                    <div className="font-['Orbitron'] font-black text-sm sm:text-base tracking-widest text-sky-700 uppercase">
                      THANK YOU FOR PLAYING
                    </div>
                    <p className="text-xs text-slate-500">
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
