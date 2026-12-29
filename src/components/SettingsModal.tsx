import React, { useEffect, useState } from 'react';
import { X, Volume2, VolumeX, Check } from 'lucide-react';
import { AppSettings } from '../types/game';

const STRADA_SAVE_KEY = 'strada-passo-sera-1';

interface StradaPrefs {
  sky: number;
  weather: number;
  layout: number;
  difficulty: number;
  camera: number;
  car: number;
  assist: number;
  gearbox: number;
  quality: number;
  dynamic: boolean;
  frameLimit: number;
  traffic: boolean;
  hands: boolean;
  imperial: boolean;
  vibration: boolean;
  cinematic: boolean;
  motion: boolean;
  steering: number;
  reach: number;
  controlSize: number;
  contrast: number;
  leftPedals: boolean;
  muted: boolean;
  track: number;
  rival: number;
  sfx: number;
  music: number;
  fps: boolean;
}

const DEFAULT_STRADA_PREFS: StradaPrefs = {
  sky: 0,
  weather: 0,
  layout: 0,
  difficulty: 0,
  camera: 0,
  car: 0,
  assist: 0,
  gearbox: 0,
  quality: 0,
  dynamic: true,
  frameLimit: 0,
  traffic: true,
  hands: true,
  imperial: false,
  vibration: false,
  cinematic: true,
  motion: true,
  steering: 0,
  reach: 1,
  controlSize: 1,
  contrast: 1,
  leftPedals: false,
  muted: false,
  track: 0,
  rival: 0,
  sfx: 0.8,
  music: 0.38,
  fps: false,
};

function readStradaPrefs(): StradaPrefs {
  try {
    const raw = localStorage.getItem(STRADA_SAVE_KEY);
    if (!raw) return { ...DEFAULT_STRADA_PREFS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_STRADA_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DEFAULT_STRADA_PREFS };
  }
}

function writeStradaPrefs(next: StradaPrefs): void {
  try {
    const existingRaw = localStorage.getItem(STRADA_SAVE_KEY);
    const existing = existingRaw ? JSON.parse(existingRaw) : {};
    localStorage.setItem(
      STRADA_SAVE_KEY,
      JSON.stringify({ ...(existing && typeof existing === 'object' ? existing : {}), ...next })
    );
  } catch {
    // ignore quota errors
  }
}

type SettingsTab = 'video' | 'driving' | 'view' | 'audio' | 'touch' | 'credits';

const TAB_LABELS: { id: SettingsTab; label: string }[] = [
  { id: 'video', label: 'Video' },
  { id: 'driving', label: 'Driving' },
  { id: 'view', label: 'View' },
  { id: 'audio', label: 'Audio' },
  { id: 'touch', label: 'Touch' },
  { id: 'credits', label: 'Credits' },
];

export interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onChange: (next: Partial<AppSettings>) => void;
  onClose: () => void;
  initialTab?: string;
}

const SegmentedRow: React.FC<{
  label: string;
  desc: string;
  value: number;
  options: string[];
  onSelect: (v: number) => void;
}> = ({ label, desc, value, options, onSelect }) => (
  <div className="flex items-center justify-between gap-3 py-2.5 border-b border-white/[0.07] last:border-b-0">
    <div className="min-w-0">
      <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-white">{label}</div>
      <div className="text-[10px] text-white/55 leading-snug">{desc}</div>
    </div>
    <div className="flex items-center gap-1 shrink-0 bg-black/45 p-0.5 rounded-lg border border-white/10">
      {options.map((opt, idx) => {
        const active = value === idx;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onSelect(idx)}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-[0.04em] transition-all cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[#f97316] text-black shadow-sm'
                : 'text-white/70 hover:text-white hover:bg-white/10'
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}> = ({ label, desc, checked, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="w-full flex items-center justify-between gap-3 py-2.5 border-b border-white/[0.07] last:border-b-0 text-left cursor-pointer group"
  >
    <div className="min-w-0">
      <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-white">{label}</div>
      <div className="text-[10px] text-white/55 leading-snug">{desc}</div>
    </div>
    <span
      className={`w-10 h-5.5 rounded-full border transition-all flex items-center px-0.5 shrink-0 ${
        checked
          ? 'bg-[#f97316] border-[#fdba74]/70 justify-end'
          : 'bg-white/10 border-white/20 justify-start'
      }`}
    >
      <span className="w-4 h-4 rounded-full bg-white shadow" />
    </span>
  </button>
);

const SliderRow: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, value, onChange }) => (
  <div className="py-2.5 border-b border-white/[0.07] last:border-b-0">
    <div className="flex items-center justify-between mb-1.5">
      <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-white">{label}</span>
      <span className="text-[10px] font-mono font-bold text-[#f97316] tabular-nums">
        {Math.round(value * 100)}%
      </span>
    </div>
    <input
      type="range"
      min={0}
      max={1}
      step={0.02}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full accent-[#f97316] cursor-pointer"
    />
  </div>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onChange,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('video');
  const [prefs, setPrefs] = useState<StradaPrefs>(() => readStradaPrefs());
  const [savedPing, setSavedPing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPrefs(readStradaPrefs());
    }
  }, [isOpen]);

  if (!isOpen) return null;
  void settings;

  const updatePref = <K extends keyof StradaPrefs>(key: K, value: StradaPrefs[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      writeStradaPrefs(next);
      return next;
    });
    // Keep Lobby showroom audio mirrored softly using verified AppSettings keys
    if (key === 'muted') {
      onChange({ muteAll: Boolean(value) });
    } else if (key === 'sfx') {
      onChange({ engineRaceSfxVolume: Math.round((value as number) * 100) });
    }
    setSavedPing(true);
    window.setTimeout(() => setSavedPing(false), 900);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-sm p-3 sm:p-5 select-none font-['Plus_Jakarta_Sans']"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="w-full max-w-[760px] max-h-[90vh] bg-[#0b0e13]/95 border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 className="font-['Orbitron'] italic font-black text-sm sm:text-base uppercase tracking-[0.06em] text-white">
              Settings
            </h2>
            <span className="text-[9px] font-bold uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-white/8 border border-white/12 text-white/60">
              Synced to Passo Sera
            </span>
            {savedPing && (
              <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase text-emerald-400">
                <Check className="w-3 h-3" /> Saved
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/16 border border-white/15 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Strada 5-group tab bar + MIT Credits */}
        <nav className="flex items-center gap-1 px-4 py-2 border-b border-white/10 overflow-x-auto shrink-0">
          {TAB_LABELS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-['Orbitron'] font-bold uppercase tracking-[0.08em] transition-all cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#f97316] text-black'
                  : 'bg-white/[0.04] text-white/65 hover:text-white hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-4 py-2.5">
          {tab === 'video' && (
            <div>
              <SegmentedRow
                label="Graphics"
                desc="Higher detail draws more distant trees, rocks and road furniture."
                value={prefs.quality}
                options={['Auto', 'Low', 'Balanced', 'High']}
                onSelect={(v) => updatePref('quality', v)}
              />
              <ToggleRow
                label="Adaptive resolution"
                desc="Adjust resolution while driving to keep the picture moving smoothly."
                checked={prefs.dynamic}
                onToggle={() => updatePref('dynamic', !prefs.dynamic)}
              />
              <SegmentedRow
                label="Frame limit"
                desc="Display follows your screen refresh rate."
                value={prefs.frameLimit}
                options={['60 FPS', '30 FPS', 'Display']}
                onSelect={(v) => updatePref('frameLimit', v)}
              />
              <ToggleRow
                label="Motion blur"
                desc="Soften the road and scenery at speed."
                checked={prefs.motion}
                onToggle={() => updatePref('motion', !prefs.motion)}
              />
              <ToggleRow
                label="Show FPS"
                desc="Display the average frame rate in the corner."
                checked={prefs.fps}
                onToggle={() => updatePref('fps', !prefs.fps)}
              />
            </div>
          )}

          {tab === 'driving' && (
            <div>
              <SegmentedRow
                label="Handling"
                desc="Tour helps you hold a line. Sport gives the rear wheels more freedom to slide."
                value={prefs.assist}
                options={['Tour', 'Sport']}
                onSelect={(v) => updatePref('assist', v)}
              />
              <SegmentedRow
                label="Transmission"
                desc="Shift manually with paddles or let the gearbox choose."
                value={prefs.gearbox}
                options={['Auto', 'Paddles']}
                onSelect={(v) => updatePref('gearbox', v)}
              />
              <SegmentedRow
                label="Rival difficulty"
                desc="Pace of the 5 AI cars in Road Race."
                value={prefs.difficulty}
                options={['Club', 'Pro']}
                onSelect={(v) => updatePref('difficulty', v)}
              />
              <ToggleRow
                label="Road traffic"
                desc="Add passing cars and oncoming traffic in free drive."
                checked={prefs.traffic}
                onToggle={() => updatePref('traffic', !prefs.traffic)}
              />
              <SegmentedRow
                label="Time trial rival"
                desc="Follow your best run or the reference pace car."
                value={prefs.rival}
                options={['Auto', 'Pace', 'Off']}
                onSelect={(v) => updatePref('rival', v)}
              />
              <ToggleRow
                label="Crash camera"
                desc="Briefly slow down the view after a major collision."
                checked={prefs.cinematic}
                onToggle={() => updatePref('cinematic', !prefs.cinematic)}
              />
            </div>
          )}

          {tab === 'view' && (
            <div>
              <SegmentedRow
                label="Camera"
                desc="Choose where to sit. Cycle cameras while driving with C."
                value={prefs.camera}
                options={['Chase', 'Wide', 'Hood', 'Bumper', 'Cockpit']}
                onSelect={(v) => updatePref('camera', v)}
              />
              <ToggleRow
                label="Driver gloves"
                desc="Show the driver's hands in the cockpit."
                checked={prefs.hands}
                onToggle={() => updatePref('hands', !prefs.hands)}
              />
              <SegmentedRow
                label="Lighting"
                desc="Journey changes the sun as you drive the 24 km route."
                value={prefs.sky}
                options={['Journey', 'Day', 'Sunset']}
                onSelect={(v) => updatePref('sky', v)}
              />
              <SegmentedRow
                label="Weather"
                desc="Rain changes visibility, wet reflections and tyre grip."
                value={prefs.weather}
                options={['Auto', 'After', 'Rain', 'Dry']}
                onSelect={(v) => updatePref('weather', v)}
              />
              <SegmentedRow
                label="Instruments"
                desc="Minimal removes the route map and tachometer."
                value={prefs.layout}
                options={['Full', 'Minimal']}
                onSelect={(v) => updatePref('layout', v)}
              />
              <SegmentedRow
                label="Units"
                desc="Use kilometres and km/h or miles and mph."
                value={prefs.imperial ? 1 : 0}
                options={['km/h', 'mph']}
                onSelect={(v) => updatePref('imperial', v === 1)}
              />
            </div>
          )}

          {tab === 'audio' && (
            <div>
              <div className="flex items-center justify-between py-2.5 border-b border-white/[0.07]">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-white">
                    Master Sound
                  </div>
                  <div className="text-[10px] text-white/55">Mute or restore the entire mix.</div>
                </div>
                <button
                  type="button"
                  onClick={() => updatePref('muted', !prefs.muted)}
                  className={`px-3 py-1.5 rounded-lg border text-[10px] font-bold uppercase inline-flex items-center gap-1.5 cursor-pointer ${
                    prefs.muted
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                      : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  {prefs.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {prefs.muted ? 'Muted' : 'Active'}
                </button>
              </div>
              <SliderRow
                label="Engine & Road"
                value={prefs.sfx}
                onChange={(v) => updatePref('sfx', v)}
              />
              <SliderRow
                label="Music"
                value={prefs.music}
                onChange={(v) => updatePref('music', v)}
              />
              <SegmentedRow
                label="Soundtrack"
                desc="Press N while driving to switch tracks."
                value={prefs.track}
                options={['Afterglow', 'Highline']}
                onSelect={(v) => updatePref('track', v)}
              />
            </div>
          )}

          {tab === 'touch' && (
            <div>
              <SegmentedRow
                label="Steering"
                desc="Slide to steer precisely, or hold left and right buttons."
                value={prefs.steering}
                options={['Slider', 'Buttons']}
                onSelect={(v) => updatePref('steering', v)}
              />
              <SegmentedRow
                label="Steering travel"
                desc="Short needs less thumb movement to reach full lock."
                value={prefs.reach}
                options={['Short', 'Standard', 'Long']}
                onSelect={(v) => updatePref('reach', v)}
              />
              <ToggleRow
                label="Swap pedal side"
                desc="Swap steering and pedals for left-handed driving."
                checked={prefs.leftPedals}
                onToggle={() => updatePref('leftPedals', !prefs.leftPedals)}
              />
              <SegmentedRow
                label="Control size"
                desc="Choose touch targets that fit your hands."
                value={prefs.controlSize}
                options={['Small', 'Medium', 'Large']}
                onSelect={(v) => updatePref('controlSize', v)}
              />
              <SegmentedRow
                label="Visibility"
                desc="Set the contrast of controls over the road."
                value={prefs.contrast}
                options={['Subtle', 'Standard', 'Strong']}
                onSelect={(v) => updatePref('contrast', v)}
              />
            </div>
          )}

          {tab === 'credits' && (
            <div className="space-y-3 py-2 text-[11px] leading-relaxed text-white/75">
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                <div className="font-['Orbitron'] font-bold text-xs text-white uppercase tracking-[0.06em] mb-1">
                  Strada — Passo Sera (MIT License)
                </div>
                <p>
                  Driving engine, 24 km mountain pass, bridges, tunnels, villages, weather,
                  crash/damage system, procedural audio, vehicles and baked surface textures are
                  incorporated from{' '}
                  <span className="text-[#f97316] font-semibold">
                    github.com/Leonxlnx/Strada
                  </span>
                  .
                </p>
                <p className="mt-1.5 text-[10px] font-mono text-white/55">
                  Copyright (c) 2026 Leonxlnx and Strada contributors — MIT License.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                <div className="font-['Orbitron'] font-bold text-xs text-white uppercase tracking-[0.06em] mb-1">
                  Three.js (MIT License)
                </div>
                <p className="text-[10px] font-mono text-white/55">
                  Copyright © 2010–2026 Three.js authors — MIT License.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
