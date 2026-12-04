import React, { useState, useEffect, useRef } from 'react';
import {
  AppSettings,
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
    if (mode === 'tilt' || mode === 'gyro') {
      await requestMotionSensorPermissions();
    }
    onUpdateSettings({ controlMode: mode });
  };

  const handleToggleAutoAccelerate = (val: boolean) => {
    window.__theRaceEngine?.playUiClick('click');
    triggerSettingHaptic(18);
    onUpdateSettings({ autoAccelerate: val });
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
    settings.autoAccelerate === DEFAULT_APP_SETTINGS.autoAccelerate &&
    settings.steeringSensitivity === DEFAULT_APP_SETTINGS.steeringSensitivity &&
    settings.frameRateLimit === DEFAULT_APP_SETTINGS.frameRateLimit &&
    settings.graphicsQuality === DEFAULT_APP_SETTINGS.graphicsQuality &&
    settings.speedLinesAndShake === DEFAULT_APP_SETTINGS.speedLinesAndShake &&
    settings.engineRaceSfxVolume === DEFAULT_APP_SETTINGS.engineRaceSfxVolume &&
    settings.uiGarageSfxVolume === DEFAULT_APP_SETTINGS.uiGarageSfxVolume &&
    settings.muteAll === DEFAULT_APP_SETTINGS.muteAll &&
    settings.hapticVibration === DEFAULT_APP_SETTINGS.hapticVibration;

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex flex-col select-none font-['Plus_Jakarta_Sans'] text-white overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 18% 18%, rgba(239, 68, 68, 0.14) 0%, transparent 45%), radial-gradient(circle at 82% 22%, rgba(6, 182, 212, 0.16) 0%, transparent 48%), linear-gradient(180deg, #050811 0%, #070b16 52%, #04070f 100%)',
        paddingTop: 'max(0.65rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      {/* TOP BAR: <- Lobby (or <- Back to Race) on Top-Left | SETTINGS in Center | Reset Defaults on Top-Right */}
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between gap-4 pb-2 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick('click');
              onClose();
            }}
            style={{ touchAction: 'manipulation' }}
            className="h-9 sm:h-10 px-4 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/15 hover:border-cyan-400/70 text-xs sm:text-sm font-semibold text-slate-100 flex items-center gap-2 cursor-pointer active:scale-95 transition-all shadow-lg whitespace-nowrap"
          >
            <span className="text-cyan-400 font-bold text-sm">←</span>
            <span>{openedFrom === 'race' ? 'Back to Race' : 'Lobby'}</span>
          </button>

          {openedFrom === 'race' && (
            <button
              type="button"
              onClick={() => {
                window.__theRaceEngine?.playUiClick('click');
                onBackToMenu();
              }}
              style={{ touchAction: 'manipulation' }}
              className="h-9 sm:h-10 px-3.5 rounded-full bg-rose-950/60 hover:bg-rose-900/70 border border-rose-400/40 text-xs font-semibold text-rose-200 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
            >
              <span>Quit to Lobby</span>
            </button>
          )}
        </div>

        <div className="flex flex-col items-center justify-center min-w-0">
          <h1 className="font-['Orbitron'] italic font-black text-base sm:text-xl tracking-widest text-white uppercase leading-none whitespace-nowrap">
            SETTINGS
          </h1>
        </div>

        <button
          type="button"
          onClick={handleResetAll}
          disabled={isDefaultState}
          style={{ touchAction: 'manipulation' }}
          className={`h-9 sm:h-10 px-4 rounded-full border text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
            isDefaultState
              ? 'bg-slate-900/40 border-white/10 text-slate-500 cursor-default'
              : 'bg-slate-900/90 hover:bg-slate-800 border-white/15 hover:border-amber-400/70 text-amber-300 cursor-pointer active:scale-95 shadow-lg'
          }`}
        >
          <span>Reset Defaults</span>
        </button>
      </header>

      {/* HORIZONTAL PILL TABS: Controls | Graphics | Audio | Credits */}
      <div className="w-full max-w-3xl mx-auto flex items-center justify-center gap-2 sm:gap-3 pt-1 pb-2.5 shrink-0 border-b border-white/10">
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
              className={`h-9 sm:h-10 px-4 sm:px-7 rounded-full font-['Orbitron'] italic font-bold text-xs sm:text-sm tracking-wider uppercase transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                isActive
                  ? 'bg-cyan-400 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.45)] border border-cyan-200'
                  : 'bg-slate-900/85 hover:bg-slate-800/90 text-slate-300 border border-white/12 hover:border-white/25'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* MAIN CONTENT AREA (Scrolls cleanly from top with generous top & bottom padding — never clips cards under tabs!) */}
      <main className="w-full max-w-4xl mx-auto flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* ================= TAB 1: CONTROLS ================= */}
        {activeTab === 'controls' && (
          <div
            className="w-full h-full overflow-y-auto pt-3.5 pb-6 px-1.5 sm:px-2 flex flex-col justify-start gap-3.5"
            style={{ touchAction: 'pan-y' }}
          >
            {/* Card 1: Control Mode (Touch Buttons | Tilt | Gyro) */}
            <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl shrink-0">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                    Control Mode
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Choose how you want to steer your car
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-cyan-300 uppercase shrink-0">
                  {settings.controlMode === 'touch'
                    ? 'Touch Buttons'
                    : settings.controlMode === 'tilt'
                      ? 'Tilt'
                      : 'Gyro'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {/* 1. Touch Buttons */}
                <button
                  type="button"
                  onClick={() => handleSelectControlMode('touch')}
                  style={{ touchAction: 'manipulation' }}
                  className={`p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                    settings.controlMode === 'touch'
                      ? 'bg-cyan-500/15 border-cyan-400 shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                      : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase">
                      Touch Buttons
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        settings.controlMode === 'touch'
                          ? 'border-cyan-400 bg-cyan-400/20'
                          : 'border-slate-600'
                      }`}
                    >
                      {settings.controlMode === 'touch' && (
                        <div className="w-2 h-2 rounded-full bg-cyan-400" />
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Steer left and right using on-screen arrow buttons
                  </p>
                </button>

                {/* 2. Tilt (Separate Button) */}
                <button
                  type="button"
                  onClick={() => handleSelectControlMode('tilt')}
                  style={{ touchAction: 'manipulation' }}
                  className={`p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                    settings.controlMode === 'tilt'
                      ? 'bg-cyan-500/15 border-cyan-400 shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                      : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase">
                      Tilt
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        settings.controlMode === 'tilt'
                          ? 'border-cyan-400 bg-cyan-400/20'
                          : 'border-slate-600'
                      }`}
                    >
                      {settings.controlMode === 'tilt' && (
                        <div className="w-2 h-2 rounded-full bg-cyan-400" />
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Steer smoothly by tilting your phone left or right like a wheel
                  </p>
                </button>

                {/* 3. Gyro (Separate Button) */}
                <button
                  type="button"
                  onClick={() => handleSelectControlMode('gyro')}
                  style={{ touchAction: 'manipulation' }}
                  className={`p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                    settings.controlMode === 'gyro'
                      ? 'bg-cyan-500/15 border-cyan-400 shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                      : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase">
                      Gyro
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        settings.controlMode === 'gyro'
                          ? 'border-cyan-400 bg-cyan-400/20'
                          : 'border-slate-600'
                      }`}
                    >
                      {settings.controlMode === 'gyro' && (
                        <div className="w-2 h-2 rounded-full bg-cyan-400" />
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Steer using fast 360° gyroscope wrist rotation &amp; turning
                  </p>
                </button>
              </div>
            </section>

            {/* Card 2 & 3 Grid: Auto-Accelerate Toggle + Steering Sensitivity Slider */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 shrink-0">
              {/* Auto-Accelerate Toggle */}
              <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                      Auto-Accelerate
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      {settings.autoAccelerate
                        ? 'ON — Car accelerates automatically during races'
                        : 'OFF — Shows a manual Gas pedal button on the screen'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.autoAccelerate}
                    onClick={() => handleToggleAutoAccelerate(!settings.autoAccelerate)}
                    style={{ touchAction: 'manipulation' }}
                    className={`w-14 h-8 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                      settings.autoAccelerate
                        ? 'bg-cyan-400 justify-end shadow-[0_0_14px_rgba(34,211,238,0.45)]'
                        : 'bg-slate-800 border border-white/15 justify-start'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full transition-transform ${
                        settings.autoAccelerate ? 'bg-slate-950' : 'bg-slate-300'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleToggleAutoAccelerate(true)}
                    style={{ touchAction: 'manipulation' }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      settings.autoAccelerate
                        ? 'bg-cyan-500/20 border-cyan-400 text-white'
                        : 'bg-slate-950/60 border-white/10 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto-Gas (ON)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAutoAccelerate(false)}
                    style={{ touchAction: 'manipulation' }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      !settings.autoAccelerate
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-slate-950/60 border-white/10 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Manual Pedal (OFF)
                  </button>
                </div>
              </section>

              {/* Steering Sensitivity Slider */}
              <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                      Steering Sensitivity
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Adjust how fast your car responds when turning
                    </p>
                  </div>
                  <span className="font-mono font-bold text-sm sm:text-base text-cyan-300 tabular-nums shrink-0">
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
                    className="w-full h-2 rounded-lg appearance-none bg-slate-800 accent-cyan-400 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>50% (Smooth)</span>
                    <button
                      type="button"
                      onClick={() => {
                        window.__theRaceEngine?.playUiClick('click');
                        handleSensitivityChange(100);
                      }}
                      className="text-cyan-400 hover:underline cursor-pointer"
                    >
                      100% Default
                    </button>
                    <span>150% (Fast)</span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ================= TAB 2: GRAPHICS ================= */}
        {activeTab === 'graphics' && (
          <div
            className="w-full h-full overflow-y-auto pt-3.5 pb-6 px-1.5 sm:px-2 flex flex-col justify-start gap-3.5"
            style={{ touchAction: 'pan-y' }}
          >
            {/* Card 1: Graphics Quality Presets (Low | Medium | High) */}
            <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl shrink-0">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                    Graphics Quality
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Choose between battery saving performance or maximum visual detail
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-cyan-300 uppercase shrink-0">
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
                      className={`p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.99] flex flex-col justify-between gap-2 ${
                        active
                          ? 'bg-cyan-500/15 border-cyan-400 shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                          : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase">
                          {preset.title}
                        </span>
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            active ? 'border-cyan-400 bg-cyan-400/20' : 'border-slate-600'
                          }`}
                        >
                          {active && <span className="w-2 h-2 rounded-full bg-cyan-400" />}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">{preset.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Card 2 & 3 Grid: Frame Rate Limit (60 vs 120 FPS) + Speed Lines & Camera Shake Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 shrink-0">
              {/* Frame Rate Limit */}
              <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                      Frame Rate
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Higher frame rate makes gameplay look smoother
                    </p>
                  </div>
                  <span className="font-mono font-bold text-sm text-cyan-300 tabular-nums shrink-0">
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
                        className={`py-2.5 px-3 rounded-xl font-['Orbitron'] italic font-bold text-xs sm:text-sm border transition-all cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-cyan-500/20 border-cyan-400 text-white shadow-[0_0_14px_rgba(34,211,238,0.25)]'
                            : 'bg-slate-950/70 border-white/10 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {fps} FPS
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Speed Lines & Camera Shake Toggle */}
              <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                      Speed Lines &amp; Camera Shake
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Screen speed effects during Nitro boost and camera shake on crashes
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.speedLinesAndShake}
                    onClick={() => handleToggleSpeedLinesShake(!settings.speedLinesAndShake)}
                    style={{ touchAction: 'manipulation' }}
                    className={`w-14 h-8 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                      settings.speedLinesAndShake
                        ? 'bg-cyan-400 justify-end shadow-[0_0_14px_rgba(34,211,238,0.45)]'
                        : 'bg-slate-800 border border-white/15 justify-start'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full transition-transform ${
                        settings.speedLinesAndShake ? 'bg-slate-950' : 'bg-slate-300'
                      }`}
                    />
                  </button>
                </div>

                <div className="text-xs font-mono text-slate-400 pt-1">
                  Status:{' '}
                  <span className={settings.speedLinesAndShake ? 'text-cyan-300 font-semibold' : 'text-slate-400'}>
                    {settings.speedLinesAndShake ? 'ON' : 'OFF'}
                  </span>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ================= TAB 3: AUDIO & HAPTICS ================= */}
        {activeTab === 'audio' && (
          <div
            className="w-full h-full overflow-y-auto pt-3.5 pb-6 px-1.5 sm:px-2 flex flex-col justify-start gap-3.5"
            style={{ touchAction: 'pan-y' }}
          >
            {/* Card 1: Engine & Race SFX Volume + Mute All Toggle */}
            <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl flex flex-col gap-3 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                    Engine &amp; Race Sound
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Car engine, tire drift, nitro boost, and race music volume
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-sm sm:text-base text-cyan-300 tabular-nums">
                    {settings.muteAll ? 'MUTED' : `${settings.engineRaceSfxVolume}%`}
                  </span>

                  <button
                    type="button"
                    onClick={() => handleToggleMuteAll(!settings.muteAll)}
                    style={{ touchAction: 'manipulation' }}
                    className={`py-1.5 px-3.5 rounded-full text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      settings.muteAll
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                        : 'bg-slate-950/75 border-white/15 text-slate-300 hover:border-white/30'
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
                className="w-full h-2 rounded-lg appearance-none bg-slate-800 accent-cyan-400 cursor-pointer disabled:opacity-40"
              />
            </section>

            {/* Card 2 & 3 Grid: UI & Garage SFX Volume + Haptic Vibration Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 shrink-0">
              {/* UI & Garage SFX Volume */}
              <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                      Menu &amp; Garage Sound
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Button clicks, car upgrades, and unlock sounds
                    </p>
                  </div>
                  <span className="font-mono font-bold text-sm sm:text-base text-cyan-300 tabular-nums shrink-0">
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
                    className="w-full h-2 rounded-lg appearance-none bg-slate-800 accent-cyan-400 cursor-pointer disabled:opacity-40"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>0%</span>
                    <span>Garage &amp; Menu</span>
                    <span>100%</span>
                  </div>
                </div>
              </section>

              {/* Haptic Vibration Toggle */}
              <section className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 shadow-xl flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-['Orbitron'] italic font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                      Vibration
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Phone vibration on car upgrades, drifts, crashes, and Nitro boost
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.hapticVibration}
                    onClick={() => handleToggleHaptics(!settings.hapticVibration)}
                    style={{ touchAction: 'manipulation' }}
                    className={`w-14 h-8 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                      settings.hapticVibration
                        ? 'bg-cyan-400 justify-end shadow-[0_0_14px_rgba(34,211,238,0.45)]'
                        : 'bg-slate-800 border border-white/15 justify-start'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full transition-transform ${
                        settings.hapticVibration ? 'bg-slate-950' : 'bg-slate-300'
                      }`}
                    />
                  </button>
                </div>

                <div className="text-xs font-mono text-slate-400 pt-1">
                  Vibration:{' '}
                  <span className={settings.hapticVibration ? 'text-cyan-300 font-semibold' : 'text-slate-400'}>
                    {settings.hapticVibration ? 'ON' : 'OFF'}
                  </span>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ================= TAB 4: CREDITS (INDIE GAME BY SAMEER BHASKAR + ASSET CREATORS) ================= */}
        {activeTab === 'credits' && (
          <div className="w-full h-full pt-3.5 pb-4 px-1.5 sm:px-2 flex flex-col overflow-hidden">
            <section className="w-full flex-1 min-h-0 rounded-2xl bg-slate-950/85 border border-white/15 shadow-2xl flex flex-col overflow-hidden relative">
              {/* Top Controls Strip for Credits Crawl */}
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-slate-900/90 border-b border-white/10 shrink-0 z-10">
                <div className="flex items-center gap-2">
                  <span className="font-['Orbitron'] italic font-black text-xs sm:text-sm text-cyan-300 uppercase tracking-widest">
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
                    className="py-1 px-3 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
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
                    className="py-1 px-3 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-semibold text-cyan-300 cursor-pointer whitespace-nowrap"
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
                  <div className="text-xs font-mono uppercase tracking-[0.3em] text-cyan-400">
                    An Indie Arcade Racing Game By Sameer Bhaskar
                  </div>
                  <h2 className="font-['Orbitron'] italic font-black text-2xl sm:text-4xl tracking-widest text-white uppercase">
                    CHASE MASTER
                  </h2>
                  <p className="text-xs sm:text-sm text-amber-300 font-semibold">
                    Solo Developed by Sameer Bhaskar
                  </p>
                </div>

                {/* Credits Sections */}
                {INDIE_CREDITS_SECTIONS.map((sec, sIdx) => (
                  <div key={sIdx} className="space-y-3.5 max-w-2xl mx-auto">
                    <h3 className="font-['Orbitron'] italic font-extrabold text-xs sm:text-sm tracking-[0.2em] text-amber-400 uppercase border-b border-white/10 pb-2">
                      {sec.category}
                    </h3>
                    <div className="space-y-2.5">
                      {sec.entries.map((item, eIdx) => (
                        <div
                          key={eIdx}
                          className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4 text-center sm:text-left"
                        >
                          <span className="text-xs text-slate-400 font-medium">
                            {item.role}
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-white">
                            {item.names}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {/* Closing Roll */}
                <div className="pt-6 pb-16 space-y-1.5 text-center">
                  <div className="font-['Orbitron'] italic font-black text-sm sm:text-base tracking-widest text-cyan-300 uppercase">
                    THANK YOU FOR PLAYING
                  </div>
                  <p className="text-xs text-slate-400">
                    Created by Sameer Bhaskar · 3D Models &amp; Audio Assets Used Under CC-BY 4.0 &amp; CC0
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
