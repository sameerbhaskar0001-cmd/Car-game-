import React, { useEffect, useState } from 'react';
import { X, Volume2, VolumeX, Check, RotateCcw } from 'lucide-react';
import { AppSettings } from '../types/game';
import { CREDIT_SECTIONS } from '../data/credits.js';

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
    // ignore storage errors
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

const SegmentedCard: React.FC<{
  label: string;
  desc: string;
  value: number;
  options: string[];
  onSelect: (v: number) => void;
}> = ({ label, desc, value, options, onSelect }) => (
  <div className="p-1.5 sm:p-2 rounded-xl bg-[#12161f] border border-white/10 flex flex-col justify-between gap-1 min-w-0">
    <div className="flex items-baseline justify-between gap-2 min-w-0">
      <div className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.07em] text-white leading-tight whitespace-nowrap shrink-0">
        {label}
      </div>
      <div className="text-[8.5px] text-white/45 leading-tight truncate">{desc}</div>
    </div>
    <div className="flex items-center gap-0.5 bg-black/50 p-0.5 rounded-lg border border-white/10">
      {options.map((opt, idx) => {
        const active = value === idx;
        return (
          <button
            key={opt}
            type="button"
            style={{ touchAction: 'manipulation' }}
            onClick={() => onSelect(idx)}
            className={`flex-1 py-1 px-1 rounded-md text-[9px] font-bold uppercase tracking-[0.03em] transition-all cursor-pointer whitespace-nowrap truncate ${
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

const ToggleCard: React.FC<{
  label: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}> = ({ label, desc, checked, onToggle }) => (
  <button
    type="button"
    style={{ touchAction: 'manipulation' }}
    onClick={onToggle}
    className="p-1.5 sm:p-2 rounded-xl bg-[#12161f] hover:bg-[#171c28] border border-white/10 flex items-center justify-between gap-2 text-left cursor-pointer min-w-0 min-h-[52px]"
  >
    <div className="min-w-0">
      <div className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.07em] text-white leading-tight truncate">
        {label}
      </div>
      <div className="text-[8.5px] text-white/45 leading-tight truncate mt-0.5">{desc}</div>
    </div>
    <span
      className={`w-9 h-5 rounded-full border transition-all flex items-center px-0.5 shrink-0 ${
        checked
          ? 'bg-[#f97316] border-[#fdba74]/70 justify-end'
          : 'bg-white/12 border-white/20 justify-start'
      }`}
    >
      <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
    </span>
  </button>
);

const SliderCard: React.FC<{
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}> = ({ label, value, disabled = false, onChange }) => (
  <div className="p-2.5 rounded-xl bg-[#12161f] border border-white/10 flex flex-col gap-1.5 min-w-0">
    <div className="flex items-center justify-between">
      <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-white">{label}</span>
      <span className="text-[10px] font-mono font-bold text-[#fb923c] tabular-nums">
        {disabled ? 'MUTED' : `${Math.round(value * 100)}%`}
      </span>
    </div>
    <input
      type="range"
      min={0}
      max={1}
      step={0.02}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full accent-[#f97316] cursor-pointer disabled:opacity-40"
    />
  </div>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onChange,
  onClose,
  initialTab,
}) => {
  const validTab = (value?: string): SettingsTab =>
    TAB_LABELS.some((t) => t.id === value) ? (value as SettingsTab) : 'video';
  const [tab, setTab] = useState<SettingsTab>(() => validTab(initialTab));
  const [prefs, setPrefs] = useState<StradaPrefs>(() => readStradaPrefs());
  const [savedPing, setSavedPing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPrefs(readStradaPrefs());
      if (initialTab) setTab(validTab(initialTab));
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  void settings;

  const updatePref = <K extends keyof StradaPrefs>(key: K, value: StradaPrefs[K]) => {
    window.__theRaceEngine?.playUiClick?.('click');
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      writeStradaPrefs(next);
      return next;
    });
    if (key === 'muted') {
      onChange({ muteAll: Boolean(value) });
    } else if (key === 'sfx') {
      onChange({ engineRaceSfxVolume: Math.round((value as number) * 100) });
    }
    setSavedPing(true);
    window.setTimeout(() => setSavedPing(false), 850);
  };

  const handleReset = () => {
    window.__theRaceEngine?.playUiClick?.('click');
    const reset = { ...DEFAULT_STRADA_PREFS };
    setPrefs(reset);
    writeStradaPrefs(reset);
    onChange({ muteAll: false, engineRaceSfxVolume: 80 });
    setSavedPing(true);
    window.setTimeout(() => setSavedPing(false), 850);
  };

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center bg-black/80 backdrop-blur-sm select-none font-['Plus_Jakarta_Sans']"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Chase Master Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[780px] max-h-full bg-[#090c12] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Compact Header */}
        <header className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-white/10 bg-[#07090e] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1 h-4 bg-[#f97316] -skew-x-[18deg] rounded-[1px] shrink-0" aria-hidden="true" />
            <h2 className="font-['Orbitron'] italic font-black text-xs sm:text-sm uppercase tracking-[0.06em] text-white whitespace-nowrap">
              Chase <span className="text-[#f97316]">Master</span> · Settings
            </h2>
            {savedPing && (
              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase text-emerald-400 whitespace-nowrap">
                <Check className="w-3 h-3" /> Saved
              </span>
            )}
          </div>
          <button
            type="button"
            style={{ touchAction: 'manipulation' }}
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onClose();
            }}
            aria-label="Close settings"
            className="w-7 h-7 rounded-full bg-white/8 hover:bg-white/18 border border-white/15 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </header>

        {/* Strada 5-group tab bar + Credits */}
        <nav className="flex items-center gap-1 px-3 py-1.5 border-b border-white/10 bg-[#0b0e15] overflow-x-auto shrink-0">
          {TAB_LABELS.map((item) => (
            <button
              key={item.id}
              type="button"
              style={{ touchAction: 'manipulation' }}
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('click');
                setTab(item.id);
              }}
              className={`px-3 py-1 rounded-lg text-[9.5px] font-['Orbitron'] font-bold uppercase tracking-[0.08em] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-[#f97316] text-black shadow-sm'
                  : 'bg-white/[0.04] text-white/65 hover:text-white hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Compact 2-Column Content (fits 800x360 cleanly!) */}
        <div
          className="flex-1 min-h-0 overflow-y-auto px-3 py-2"
          style={{ touchAction: 'pan-y' }}
        >
          {tab === 'video' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <SegmentedCard
                label="Graphics"
                desc="Detail for trees, rocks & props"
                value={prefs.quality}
                options={['Auto', 'Low', 'Balanced', 'High']}
                onSelect={(v) => updatePref('quality', v)}
              />
              <SegmentedCard
                label="Frame Limit"
                desc="Match target refresh rate"
                value={prefs.frameLimit}
                options={['60 FPS', '30 FPS', 'Display']}
                onSelect={(v) => updatePref('frameLimit', v)}
              />
              <ToggleCard
                label="Adaptive Resolution"
                desc="Auto-scales smoothly while driving"
                checked={prefs.dynamic}
                onToggle={() => updatePref('dynamic', !prefs.dynamic)}
              />
              <ToggleCard
                label="Motion Blur"
                desc="Softens road & scenery at speed"
                checked={prefs.motion}
                onToggle={() => updatePref('motion', !prefs.motion)}
              />
              <ToggleCard
                label="Show FPS"
                desc="Average frame rate in corner"
                checked={prefs.fps}
                onToggle={() => updatePref('fps', !prefs.fps)}
              />
            </div>
          )}

          {tab === 'driving' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <SegmentedCard
                label="Handling"
                desc="Tour = grip · Sport = looser tail"
                value={prefs.assist}
                options={['Tour', 'Sport']}
                onSelect={(v) => updatePref('assist', v)}
              />
              <SegmentedCard
                label="Transmission"
                desc="Auto or manual shift paddles"
                value={prefs.gearbox}
                options={['Auto', 'Paddles']}
                onSelect={(v) => updatePref('gearbox', v)}
              />
              <SegmentedCard
                label="Rival Difficulty"
                desc="Pace of 5 AI cars in Road Race"
                value={prefs.difficulty}
                options={['Club', 'Pro']}
                onSelect={(v) => updatePref('difficulty', v)}
              />
              <SegmentedCard
                label="Time Trial Rival"
                desc="Best run or reference pace car"
                value={prefs.rival}
                options={['Auto', 'Pace', 'Off']}
                onSelect={(v) => updatePref('rival', v)}
              />
              <ToggleCard
                label="Road Traffic"
                desc="Passing & oncoming traffic"
                checked={prefs.traffic}
                onToggle={() => updatePref('traffic', !prefs.traffic)}
              />
              <ToggleCard
                label="Crash Camera"
                desc="Slow-mo on major collision"
                checked={prefs.cinematic}
                onToggle={() => updatePref('cinematic', !prefs.cinematic)}
              />
            </div>
          )}

          {tab === 'view' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <SegmentedCard
                label="Camera"
                desc="Cycle in race with C"
                value={prefs.camera}
                options={['Chase', 'Wide', 'Hood', 'Bumper', 'Cabin']}
                onSelect={(v) => updatePref('camera', v)}
              />
              <SegmentedCard
                label="Lighting"
                desc="Journey moves sun across 24 km"
                value={prefs.sky}
                options={['Journey', 'Day', 'Sunset']}
                onSelect={(v) => updatePref('sky', v)}
              />
              <SegmentedCard
                label="Weather"
                desc="Visibility, puddles & grip"
                value={prefs.weather}
                options={['Auto', 'After', 'Rain', 'Dry']}
                onSelect={(v) => updatePref('weather', v)}
              />
              <SegmentedCard
                label="Instruments"
                desc="Minimal hides map & tach"
                value={prefs.layout}
                options={['Full', 'Minimal']}
                onSelect={(v) => updatePref('layout', v)}
              />
              <SegmentedCard
                label="Units"
                desc="Speed & distance readout"
                value={prefs.imperial ? 1 : 0}
                options={['km/h', 'mph']}
                onSelect={(v) => updatePref('imperial', v === 1)}
              />
              <ToggleCard
                label="Driver Gloves"
                desc="Show hands in cockpit view"
                checked={prefs.hands}
                onToggle={() => updatePref('hands', !prefs.hands)}
              />
            </div>
          )}

          {tab === 'audio' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <div className="p-2.5 rounded-xl bg-[#12161f] border border-white/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.07em] text-white">
                    Master Sound
                  </div>
                  <div className="text-[9px] text-white/50">Mute or restore entire mix</div>
                </div>
                <button
                  type="button"
                  style={{ touchAction: 'manipulation' }}
                  onClick={() => updatePref('muted', !prefs.muted)}
                  className={`px-2.5 py-1 rounded-lg border text-[9.5px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                    prefs.muted
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                      : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  {prefs.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  {prefs.muted ? 'Muted' : 'Active'}
                </button>
              </div>
              <SegmentedCard
                label="Soundtrack"
                desc="Press N while driving to switch"
                value={prefs.track}
                options={['Afterglow', 'Highline']}
                onSelect={(v) => updatePref('track', v)}
              />
              <SliderCard
                label="Engine & Road"
                value={prefs.sfx}
                disabled={prefs.muted}
                onChange={(v) => updatePref('sfx', v)}
              />
              <SliderCard
                label="Music"
                value={prefs.music}
                disabled={prefs.muted}
                onChange={(v) => updatePref('music', v)}
              />
            </div>
          )}

          {tab === 'touch' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <SegmentedCard
                label="Steering"
                desc="Slider or Left/Right buttons"
                value={prefs.steering}
                options={['Slider', 'Buttons']}
                onSelect={(v) => updatePref('steering', v)}
              />
              <SegmentedCard
                label="Steering Travel"
                desc="Thumb movement for full lock"
                value={prefs.reach}
                options={['Short', 'Standard', 'Long']}
                onSelect={(v) => updatePref('reach', v)}
              />
              <SegmentedCard
                label="Control Size"
                desc="Touch button hit size"
                value={prefs.controlSize}
                options={['Small', 'Medium', 'Large']}
                onSelect={(v) => updatePref('controlSize', v)}
              />
              <SegmentedCard
                label="Visibility"
                desc="Control contrast over road"
                value={prefs.contrast}
                options={['Subtle', 'Standard', 'Strong']}
                onSelect={(v) => updatePref('contrast', v)}
              />
              <ToggleCard
                label="Swap Pedal Side"
                desc="Left-handed steering & pedals"
                checked={prefs.leftPedals}
                onToggle={() => updatePref('leftPedals', !prefs.leftPedals)}
              />
            </div>
          )}

          {tab === 'credits' && (
            <div className="flex flex-col gap-2 py-1 text-[10px] leading-relaxed text-white/75">
              <div className="p-2.5 rounded-xl bg-gradient-to-r from-[#f97316]/18 via-[#12161f] to-[#12161f] border border-[#f97316]/40 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-['Orbitron'] italic font-black text-xs sm:text-sm uppercase tracking-[0.08em] text-white">
                    CHASE <span className="text-[#f97316]">MASTER</span>
                  </div>
                  <div className="font-['Orbitron'] font-bold text-[9px] sm:text-[9.5px] uppercase tracking-[0.18em] text-[#fdba74] mt-0.5">
                    A Game by Sameer Bhaskar
                  </div>
                </div>
                <span className="text-[8.5px] font-bold uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-black/45 border border-white/15 text-white/70">
                  Creator · Lead Developer
                </span>
              </div>

              {CREDIT_SECTIONS.map((section) => (
                <div
                  key={section.heading}
                  className="p-2 rounded-xl bg-[#12161f] border border-white/10"
                >
                  <div className="font-['Orbitron'] font-bold text-[9px] uppercase tracking-[0.1em] text-[#fb923c] mb-1.5">
                    {section.heading}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {section.items.map((item) => (
                      <div
                        key={item.title}
                        className="p-1.5 rounded-lg bg-black/30 border border-white/[0.06]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-[9.5px] text-white leading-tight">
                            {item.title}
                          </span>
                          <span className="text-[8px] font-mono text-white/50 shrink-0">
                            {item.license}
                          </span>
                        </div>
                        <div className="text-[8.5px] text-white/60 leading-tight mt-0.5">
                          {item.author}
                        </div>
                        {'note' in item && item.note && (
                          <div className="text-[8px] text-white/45 leading-snug mt-0.5">
                            {item.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Clean Footer */}
        <footer className="px-3.5 py-2 border-t border-white/10 bg-[#07090e] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            style={{ touchAction: 'manipulation' }}
            onClick={handleReset}
            className="h-7 px-3 rounded-lg bg-[#12161f] hover:bg-white/12 border border-white/14 text-zinc-300 hover:text-white text-[10px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
          <button
            type="button"
            style={{ touchAction: 'manipulation' }}
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('equip');
              onClose();
            }}
            className="h-7 px-5 rounded-lg bg-[#f97316] hover:bg-[#fb923c] border border-[#fdba74]/60 text-[#0b0d12] font-['Orbitron'] italic font-black text-[10px] uppercase tracking-wider cursor-pointer"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
};
