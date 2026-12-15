import React, { useEffect, useRef, useState } from 'react';
import {
  AppSettings,
  CameraViewMode,
  ControlMode,
  FrameRateLimit,
  GraphicsQualityTier,
  TransmissionMode,
} from '../types/game';
import {
  Sliders,
  Monitor,
  Volume2,
  Award,
  X,
  RotateCcw,
  Play,
  Pause,
  ArrowUp,
} from 'lucide-react';

interface SettingsModalProps {
  settings: AppSettings;
  openedFrom: 'lobby' | 'race';
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onResetDefaults: () => void;
  onBackToMenu?: () => void;
  onClose: () => void;
}

type SettingsTab = 'driving' | 'visuals' | 'audio' | 'credits';

interface CreditEntry {
  title: string;
  author: string;
  license: string;
  note?: string;
}

interface CreditSection {
  heading: string;
  accentClass: string;
  items: CreditEntry[];
}

const FULL_CREDITS_SECTIONS: CreditSection[] = [
  {
    heading: 'Game Direction & Engineering',
    accentClass: 'text-cyan-300',
    items: [
      {
        title: 'Chase Master',
        author: 'Sameer Bhaskar',
        license: 'Creator · Lead Developer',
        note: 'Game design, 3D driving architecture, UI/UX, and mobile optimization.',
      },
    ],
  },
  {
    heading: 'Open-Source Motorsport Tech · LibreCorsa',
    accentClass: 'text-amber-300',
    items: [
      {
        title: 'LibreCorsa Project',
        author: 'LibreCorsa Contributors (librecorsa.org)',
        license: 'AGPL-3.0 / MIT',
        note: 'Open-source racing simulation architecture, physics telemetry, procedural audio synthesis, volumetric sky/weather, and motorsport tech inspiration (github.com/librecorsa/librecorsa).',
      },
    ],
  },
  {
    heading: '3D Supercars · Garage Roster (9 Vehicles)',
    accentClass: 'text-cyan-300',
    items: [
      {
        title: 'Nitro GT-86 (scion_gt.glb)',
        author: 'pavan.amalakanti (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Razor F82 Widebody — BMW M4 F82 Razor 2014',
        author: 'vecarz (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Le Mans Race Car Prototype',
        author: 'Naudaff3D (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Solstice IE — 2018 Apollo Intensa Emozione',
        author: 'kevin (ケビン) (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Apex G82 — BMW G82 M4 Adro Kit 2022',
        author: 'vecarz (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Rosso 458 GT (ferrari.glb)',
        author: 'Three.js Official Examples',
        license: 'MIT License',
      },
      {
        title: 'Silver Arrow — 2022 Mercedes-AMG Project ONE',
        author: 'kevin (ケビン) (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Valkyr Aero V12 — Aston Martin Valkyrie',
        author: 'Res1n (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'V12 Goblin Fictional Supercar',
        author: 'ollitei (Sketchfab)',
        license: 'CC-BY 4.0',
      },
    ],
  },
  {
    heading: 'Civilian Traffic & Modular Vehicle Packs',
    accentClass: 'text-emerald-300',
    items: [
      {
        title: 'Generic Passenger Car Pack (Sedans, SUVs, Hatchbacks, Wagons, Coupes)',
        author: 'Comrade1280 (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Commercial Box Truck (box_truck.glb)',
        author: 'Cristian Rus (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'S64 Compact Modular Vehicle Kit',
        author: 'S64 Asset Collection',
        license: 'CC0 Public Domain',
      },
      {
        title: 'Cosmo Arcade Vehicle Models',
        author: 'Chase Master Custom glTF Pack',
        license: 'Custom / In-Game',
      },
    ],
  },
  {
    heading: '3D Tracks, Biomes & Environment Props',
    accentClass: 'text-amber-300',
    items: [
      {
        title: 'Drift Race Track Free',
        author: 'Nicholas-3D (Sketchfab)',
        license: 'CC-BY-ND 4.0',
      },
      {
        title: 'Low Poly Tree Scene Free',
        author: 'Nicholas-3D (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Rainy California Highway / Freeway',
        author: 'YourLocalJavaCarDealer (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Snowy Mountain Road Scene',
        author: '99.Miles (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Low Poly Skyscrapers',
        author: 'exleute (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Bridge Road Lowpoly 2',
        author: '00amza (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Tileable Road Tunnel V',
        author: 'Amirchyk (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: 'Volumetric Sky Cloud',
        author: 'RandyGF (Sketchfab)',
        license: 'CC-BY 4.0',
      },
      {
        title: '360° Photographic HDRIs & Photogrammetry Rocks / Cliffs / Lamps / Road PBR',
        author: 'Poly Haven (venice_sunset, shanghai_bund, pizzo_pernice)',
        license: 'CC0 1.0 Public Domain',
      },
    ],
  },
  {
    heading: 'Audio, Engine SFX & Voiceovers',
    accentClass: 'text-cyan-300',
    items: [
      {
        title: 'Car Engine Roaring & Car Crash Sound Effects',
        author: 'DRAGON-STUDIO (Pixabay)',
        license: 'Pixabay License',
      },
      {
        title: 'Car Drift Tire Screech SFX',
        author: 'poorartistt (Pixabay)',
        license: 'Pixabay License',
      },
      {
        title: 'Fast Car Passing & Highway Whoosh SFX',
        author: 'moeeza3 · spinopel (Pixabay)',
        license: 'Pixabay License',
      },
      {
        title: 'Car Throttle Static',
        author: 'tanweraman (Pixabay)',
        license: 'Pixabay License',
      },
      {
        title: 'Calming Rain Ambience',
        author: 'liecio (Pixabay)',
        license: 'Pixabay License',
      },
      {
        title: 'Game Over Deep Male Voice',
        author: 'UNIVERSFIELD (Pixabay)',
        license: 'Pixabay License',
      },
      {
        title: 'Victory Male Voice Announcement',
        author: 'RibhavAgrawal (Pixabay)',
        license: 'Pixabay License',
      },
      {
        title: 'Racing Soundtrack & Ambient Audio',
        author: 'Alex Morgan · Olenchic · PhatPhrogStudio · Freesound Community',
        license: 'Pixabay / CC0',
      },
    ],
  },
  {
    heading: 'Core Engine, Libraries & Typography',
    accentClass: 'text-emerald-300',
    items: [
      {
        title: 'Three.js WebGL & Post-Processing',
        author: 'mrdoob & Three.js Contributors',
        license: 'MIT License',
      },
      {
        title: 'Google Draco 3D Geometry Compression',
        author: 'Google LLC',
        license: 'Apache-2.0',
      },
      {
        title: 'React · TypeScript · Vite · Tailwind CSS · Capacitor',
        author: 'Open-Source Web Ecosystem',
        license: 'MIT License',
      },
      {
        title: 'Lucide Icons & Google Fonts (Orbitron, Plus Jakarta Sans, JetBrains Mono)',
        author: 'Lucide Contributors & Font Foundries',
        license: 'ISC / SIL OFL 1.1',
      },
    ],
  },
];

interface ToggleRowProps {
  label: string;
  description: string;
  badge?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  label,
  description,
  badge,
  checked,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl bg-zinc-950/90 border border-white/12">
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
          {label}
        </span>
        {badge && (
          <span className="text-[10px] font-mono font-semibold text-cyan-300/90">
            · {badge}
          </span>
        )}
      </div>
      <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">{description}</p>
    </div>

    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        window.__theRaceEngine?.playUiClick?.('click');
        onChange(!checked);
      }}
      style={{ touchAction: 'manipulation' }}
      className={`relative w-11 h-6 rounded-full border transition-colors shrink-0 cursor-pointer ${
        checked
          ? 'bg-cyan-400 border-cyan-300 shadow-[0_0_10px_rgba(56,189,248,0.4)]'
          : 'bg-zinc-900 border-white/25 hover:border-white/45'
      }`}
    >
      <span
        className={`block w-4 h-4 rounded-full transition-transform duration-150 ${
          checked ? 'translate-x-[22px] bg-black' : 'translate-x-[3px] bg-zinc-400'
        }`}
      />
    </button>
  </div>
);

const CreditsScrollTheater: React.FC = () => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });
  const manualPauseUntilRef = useRef<number>(0);
  const floatScrollPosRef = useRef<number>(0);

  const pauseBrieflyForManualScroll = () => {
    manualPauseUntilRef.current = performance.now() + 3600;
    if (scrollContainerRef.current) {
      floatScrollPosRef.current = scrollContainerRef.current.scrollTop;
    }
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    floatScrollPosRef.current = el.scrollTop;

    if (!autoScrollEnabled) return;

    let rafId = 0;
    let lastTs = performance.now();
    let endHoldUntil = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const node = scrollContainerRef.current;
      if (node && now >= manualPauseUntilRef.current) {
        const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
        if (maxScroll > 4) {
          // Keep synced if user dragged scrollbar
          if (Math.abs(node.scrollTop - floatScrollPosRef.current) > 4) {
            floatScrollPosRef.current = node.scrollTop;
          }

          if (floatScrollPosRef.current >= maxScroll - 1) {
            if (endHoldUntil === 0) {
              endHoldUntil = now + 1800;
            } else if (now >= endHoldUntil) {
              floatScrollPosRef.current = 0;
              node.scrollTop = 0;
              endHoldUntil = 0;
            }
          } else {
            endHoldUntil = 0;
            floatScrollPosRef.current = Math.min(
              maxScroll,
              floatScrollPosRef.current + dt * 28
            );
            node.scrollTop = floatScrollPosRef.current;
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [autoScrollEnabled]);

  const handleScrollToTop = () => {
    window.__theRaceEngine?.playUiClick?.('click');
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      floatScrollPosRef.current = 0;
    }
    manualPauseUntilRef.current = performance.now() + 1200;
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full gap-2">
      {/* Slim Auto-Scroll + Manual Scroll Control Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-zinc-950/95 border border-white/14 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-['Orbitron'] font-bold text-[10px] tracking-[0.14em] uppercase text-white truncate">
            Full Credits &amp; Attributions
          </span>
          <span className="hidden sm:inline text-[10px] text-zinc-400">
            · Drag or scroll anytime
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              manualPauseUntilRef.current = 0;
              setAutoScrollEnabled((prev) => !prev);
            }}
            style={{ touchAction: 'manipulation' }}
            className={`h-7 px-2.5 rounded-lg border font-['Orbitron'] font-bold text-[9.5px] uppercase tracking-wider flex items-center gap-1 transition cursor-pointer ${
              autoScrollEnabled
                ? 'bg-white text-black border-cyan-400'
                : 'bg-zinc-900 text-zinc-200 border-white/20 hover:border-white/50'
            }`}
          >
            {autoScrollEnabled ? <Pause size={11} /> : <Play size={11} />}
            <span>{autoScrollEnabled ? 'Auto' : 'Paused'}</span>
          </button>

          <button
            type="button"
            onClick={handleScrollToTop}
            aria-label="Scroll Credits to Top"
            title="Back to Top"
            style={{ touchAction: 'manipulation' }}
            className="h-7 w-7 rounded-lg bg-zinc-900 hover:bg-white hover:text-black border border-white/20 text-zinc-200 flex items-center justify-center transition cursor-pointer"
          >
            <ArrowUp size={12} />
          </button>
        </div>
      </div>

      {/* Auto-Scrolling + Manually Scrollable Credits Viewport */}
      <div
        ref={scrollContainerRef}
        onWheel={pauseBrieflyForManualScroll}
        onTouchStart={pauseBrieflyForManualScroll}
        onTouchMove={pauseBrieflyForManualScroll}
        onPointerDown={pauseBrieflyForManualScroll}
        aria-label="Chase Master Full Credits List"
        className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-black/75 border border-white/14 px-3.5 py-3 space-y-4 select-text"
        style={{
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-y',
        }}
      >
        {/* Top Hero Credit Lockup */}
        <div className="text-center pb-3 border-b border-white/12">
          <p className="font-['Orbitron'] font-bold text-[10px] tracking-[0.24em] uppercase text-cyan-300">
            CHASE MASTER
          </p>
          <h3 className="mt-1 font-['Orbitron'] italic font-black text-lg sm:text-xl tracking-[0.14em] uppercase text-white">
            A GAME BY SAMEER BHASKAR
          </h3>
          <p className="mt-1 text-[11px] text-zinc-400 max-w-md mx-auto leading-relaxed">
            Built with passion for high-speed arcade racing, open-source motorsport technology,
            and creative 3D &amp; audio contributors worldwide.
          </p>
        </div>

        {/* All Verified Asset & Contributor Sections */}
        {FULL_CREDITS_SECTIONS.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h4
              className={`font-['Orbitron'] font-bold text-[10px] sm:text-[11px] tracking-[0.16em] uppercase pb-1 border-b border-white/10 ${section.accentClass}`}
            >
              {section.heading}
            </h4>

            <div className="divide-y divide-white/[0.06]">
              {section.items.map((item) => (
                <div key={item.title} className="py-1.5 flex flex-col gap-0.5">
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-white leading-snug">
                      {item.title}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                      {item.license}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-300 leading-snug">
                    {item.author}
                  </div>
                  {item.note && (
                    <p className="text-[10.5px] text-zinc-400 leading-relaxed mt-0.5">
                      {item.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}

        {/* Closing Thank-You Footer */}
        <div className="pt-3 pb-4 border-t border-white/12 text-center">
          <p className="font-['Orbitron'] font-bold text-[10px] tracking-[0.2em] uppercase text-amber-300">
            Thank You For Racing
          </p>
          <p className="mt-1 text-[10.5px] text-zinc-500">
            All CC-BY, CC0, AGPL-3.0, MIT &amp; Pixabay attributions belong to their respective creators.
          </p>
        </div>
      </div>
    </div>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  openedFrom,
  onUpdateSettings,
  onResetDefaults,
  onBackToMenu,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('driving');
  const [tiltStatus, setTiltStatus] = useState<string | null>(null);

  const handleSelectControlMode = async (mode: ControlMode) => {
    window.__theRaceEngine?.playUiClick?.('click');
    setTiltStatus(null);
    if (mode === 'tilt') {
      try {
        const DeviceOrient = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<'granted' | 'denied'>;
        };
        if (DeviceOrient && typeof DeviceOrient.requestPermission === 'function') {
          const perm = await DeviceOrient.requestPermission();
          if (perm !== 'granted') {
            setTiltStatus('Motion sensor permission declined. Using Touch controls.');
            onUpdateSettings({ controlMode: 'touch' });
            return;
          }
        }
      } catch {
        // Non-iOS devices do not require explicit permission
      }
    }
    onUpdateSettings({ controlMode: mode });
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'driving', label: 'Driving', icon: <Sliders size={13} /> },
    { id: 'visuals', label: 'Visuals', icon: <Monitor size={13} /> },
    { id: 'audio', label: 'Audio', icon: <Volume2 size={13} /> },
    { id: 'credits', label: 'Credits', icon: <Award size={13} /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-2.5 sm:p-5 select-none font-['Plus_Jakarta_Sans']"
      style={{
        background: 'rgba(5, 5, 7, 0.88)',
        paddingTop: 'max(10px, env(safe-area-inset-top))',
        paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          window.__theRaceEngine?.playUiClick?.('click');
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chase Master Settings"
        className="w-full max-w-[660px] max-h-[92dvh] rounded-2xl bg-[#09090c] border border-white/18 shadow-[0_28px_80px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden"
      >
        {/* TOP HEADER */}
        <header className="px-4 py-2.5 sm:py-3 border-b border-white/12 flex items-center justify-between gap-3 shrink-0 bg-black/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-1 h-5 rounded-full bg-gradient-to-b from-cyan-400 via-white to-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-['Orbitron'] italic font-black text-sm sm:text-base tracking-[0.14em] uppercase text-white leading-none">
                {openedFrom === 'race' ? 'RACE PAUSED · SETTINGS' : 'SETTINGS'}
              </h2>
              <p className="text-[10px] text-zinc-400 tracking-wide mt-0.5 truncate">
                Pro Motorsport Configuration
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onClose();
            }}
            aria-label="Close Settings"
            style={{ touchAction: 'manipulation' }}
            className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-white hover:text-black border border-white/20 text-white flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
          >
            <X size={16} strokeWidth={2.4} />
          </button>
        </header>

        {/* SEGMENTED 4-TAB BAR */}
        <nav
          aria-label="Settings Categories"
          className="px-4 pt-2 pb-2 border-b border-white/10 grid grid-cols-4 gap-1.5 shrink-0 bg-[#0b0b0f]"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  setActiveTab(tab.id);
                }}
                style={{ touchAction: 'manipulation' }}
                className={`h-8 sm:h-9 rounded-lg px-2 flex items-center justify-center gap-1.5 font-['Orbitron'] font-bold text-[10px] sm:text-[11px] uppercase tracking-wider border transition cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-black border-cyan-400 shadow-[0_0_14px_rgba(56,189,248,0.25)]'
                    : 'bg-zinc-950/90 text-zinc-400 border-white/12 hover:text-white hover:border-white/35'
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* SCROLLABLE TAB CONTENT */}
        <div
          className={`flex-1 min-h-0 px-4 py-3 flex flex-col gap-2.5 ${
            activeTab === 'credits' ? 'overflow-hidden' : 'overflow-y-auto'
          }`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* TAB 1: DRIVING */}
          {activeTab === 'driving' && (
            <>
              {/* Steering Input Mode */}
              <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                    Steering Control
                  </span>
                  <span className="text-[10px] font-mono uppercase text-cyan-300">
                    {settings.controlMode === 'tilt' ? 'Gyroscope Tilt' : 'On-Screen Buttons'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'touch', label: 'Touch Buttons' },
                      { id: 'tilt', label: 'Tilt Steering' },
                    ] as { id: ControlMode; label: string }[]
                  ).map((opt) => {
                    const selected = settings.controlMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectControlMode(opt.id)}
                        style={{ touchAction: 'manipulation' }}
                        className={`py-2 px-3 rounded-lg border font-['Orbitron'] font-bold text-[11px] uppercase tracking-wider transition cursor-pointer ${
                          selected
                            ? 'bg-white text-black border-cyan-400'
                            : 'bg-zinc-900 text-zinc-300 border-white/14 hover:border-white/40 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {tiltStatus && (
                  <p className="text-[11px] text-amber-300 mt-0.5">{tiltStatus}</p>
                )}
              </div>

              {/* Steering Sensitivity */}
              <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                      Steering Sensitivity
                    </span>
                    <p className="text-[11px] text-zinc-400">
                      Fine-tune lane-change sharpness and turn-in speed.
                    </p>
                  </div>
                  <span className="font-mono font-bold text-xs text-cyan-300 tabular-nums">
                    {settings.steeringSensitivity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={150}
                  step={5}
                  value={settings.steeringSensitivity}
                  aria-label="Steering Sensitivity"
                  onChange={(e) =>
                    onUpdateSettings({ steeringSensitivity: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              {/* Transmission Mode */}
              <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                      Transmission
                    </span>
                    <span className="text-[10px] font-mono text-amber-300">
                      · Gearbox Ready
                    </span>
                  </div>
                  <span className="text-[10px] font-mono uppercase text-zinc-400">
                    {settings.transmissionMode === 'manual' ? 'Manual Shift' : 'Automatic'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Automatic' },
                      { id: 'manual', label: 'Manual' },
                    ] as { id: TransmissionMode; label: string }[]
                  ).map((opt) => {
                    const selected = settings.transmissionMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          window.__theRaceEngine?.playUiClick?.('click');
                          onUpdateSettings({ transmissionMode: opt.id });
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`py-2 px-3 rounded-lg border font-['Orbitron'] font-bold text-[11px] uppercase tracking-wider transition cursor-pointer ${
                          selected
                            ? 'bg-white text-black border-cyan-400'
                            : 'bg-zinc-900 text-zinc-300 border-white/14 hover:border-white/40 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <ToggleRow
                label="Auto-Accelerate"
                description="Hold full throttle automatically so you can focus purely on steering and braking."
                checked={settings.autoAccelerate}
                onChange={(next) => onUpdateSettings({ autoAccelerate: next })}
              />

              <ToggleRow
                label="Haptic Vibration"
                description="Tactile pulse feedback on gear shifts, side-grazes, and impacts."
                checked={settings.hapticVibration}
                onChange={(next) => onUpdateSettings({ hapticVibration: next })}
              />
            </>
          )}

          {/* TAB 2: VISUALS & CAMERA */}
          {activeTab === 'visuals' && (
            <>
              {/* Graphics Quality */}
              <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                    Graphics Quality
                  </span>
                  <span className="text-[10px] font-mono uppercase text-cyan-300">
                    {settings.graphicsQuality}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'low', label: 'Low · Battery' },
                      { id: 'medium', label: 'Medium' },
                      { id: 'high', label: 'High · Crisp' },
                    ] as { id: GraphicsQualityTier; label: string }[]
                  ).map((tier) => {
                    const selected = settings.graphicsQuality === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => {
                          window.__theRaceEngine?.playUiClick?.('click');
                          onUpdateSettings({ graphicsQuality: tier.id });
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className={`py-2 px-2 rounded-lg border font-['Orbitron'] font-bold text-[10px] sm:text-[11px] uppercase tracking-wider transition cursor-pointer ${
                          selected
                            ? 'bg-white text-black border-cyan-400'
                            : 'bg-zinc-900 text-zinc-300 border-white/14 hover:border-white/40 hover:text-white'
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Frame Rate Cap + Camera View in 2-col row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                  <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                    Frame Rate Limit
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {([60, 120] as FrameRateLimit[]).map((fps) => {
                      const selected = settings.frameRateLimit === fps;
                      return (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => {
                            window.__theRaceEngine?.playUiClick?.('click');
                            onUpdateSettings({ frameRateLimit: fps });
                          }}
                          style={{ touchAction: 'manipulation' }}
                          className={`py-2 rounded-lg border font-['Orbitron'] font-bold text-[11px] uppercase tracking-wider transition cursor-pointer ${
                            selected
                              ? 'bg-white text-black border-cyan-400'
                              : 'bg-zinc-900 text-zinc-300 border-white/14 hover:border-white/40 hover:text-white'
                          }`}
                        >
                          {fps} FPS
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                  <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                    Camera View
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 1, label: 'Chase' },
                        { id: 2, label: 'Hood' },
                        { id: 4, label: 'Far' },
                      ] as { id: CameraViewMode; label: string }[]
                    ).map((cam) => {
                      const selected = settings.cameraMode === cam.id;
                      return (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => {
                            window.__theRaceEngine?.playUiClick?.('click');
                            onUpdateSettings({ cameraMode: cam.id });
                          }}
                          style={{ touchAction: 'manipulation' }}
                          className={`py-2 rounded-lg border font-['Orbitron'] font-bold text-[10px] uppercase tracking-wider transition cursor-pointer ${
                            selected
                              ? 'bg-white text-black border-cyan-400'
                              : 'bg-zinc-900 text-zinc-300 border-white/14 hover:border-white/40 hover:text-white'
                          }`}
                        >
                          {cam.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <ToggleRow
                label="Dynamic Clouds & Weather FX"
                description="Volumetric sky clouds, rain droplets, and dynamic wet-road reflections."
                badge="Atmosphere Ready"
                checked={settings.dynamicCloudsWeather}
                onChange={(next) => onUpdateSettings({ dynamicCloudsWeather: next })}
              />

              <ToggleRow
                label="Camera Motion & Impact Shake"
                description="Dynamic high-speed camera inertia, side-graze jolts, and crash recoil."
                checked={settings.speedLinesAndShake}
                onChange={(next) => onUpdateSettings({ speedLinesAndShake: next })}
              />

              <ToggleRow
                label="Overhead Car Tags"
                description="Show translucent roof-locked player title and rival distance badges."
                checked={settings.showOverheadTags}
                onChange={(next) => onUpdateSettings({ showOverheadTags: next })}
              />

              <ToggleRow
                label="Track Mini-Map"
                description="Display compact circuit radar during Rival Showdown races."
                checked={settings.showMinimap}
                onChange={(next) => onUpdateSettings({ showMinimap: next })}
              />
            </>
          )}

          {/* TAB 3: AUDIO */}
          {activeTab === 'audio' && (
            <>
              <ToggleRow
                label="Mute All Audio"
                description="Silence engine audio, tire screech, collisions, and interface clicks."
                checked={settings.muteAll}
                onChange={(next) => onUpdateSettings({ muteAll: next })}
              />

              <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                    Engine &amp; Race SFX
                  </span>
                  <span className="font-mono font-bold text-xs text-cyan-300 tabular-nums">
                    {settings.muteAll ? 'MUTED' : `${settings.engineRaceSfxVolume}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={settings.muteAll}
                  value={settings.engineRaceSfxVolume}
                  aria-label="Engine and Race SFX Volume"
                  onChange={(e) =>
                    onUpdateSettings({ engineRaceSfxVolume: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400 cursor-pointer disabled:opacity-40"
                />
              </div>

              <div className="p-3 rounded-xl bg-zinc-950/90 border border-white/12 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                    UI &amp; Garage SFX
                  </span>
                  <span className="font-mono font-bold text-xs text-amber-300 tabular-nums">
                    {settings.muteAll ? 'MUTED' : `${settings.uiGarageSfxVolume}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={settings.muteAll}
                  value={settings.uiGarageSfxVolume}
                  aria-label="UI and Garage SFX Volume"
                  onChange={(e) =>
                    onUpdateSettings({ uiGarageSfxVolume: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400 cursor-pointer disabled:opacity-40"
                />
              </div>

              <ToggleRow
                label="Radio Spotter & Voice Callouts"
                description="Pit-wall race cues, countdown calls, and finish announcements."
                badge="Audio Ready"
                checked={settings.radioSpotter}
                onChange={(next) => onUpdateSettings({ radioSpotter: next })}
              />
            </>
          )}

          {/* TAB 4: FULL AUTO-SCROLLING + MANUAL-SCROLL CREDITS */}
          {activeTab === 'credits' && <CreditsScrollTheater />}
        </div>

        {/* BOTTOM FOOTER ACTIONS */}
        <footer className="px-4 py-2.5 sm:py-3 border-t border-white/12 bg-black/75 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              window.__theRaceEngine?.playUiClick?.('click');
              onResetDefaults();
            }}
            style={{ touchAction: 'manipulation' }}
            className="h-9 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/16 text-zinc-300 hover:text-white text-[11px] font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-2">
            {openedFrom === 'race' && onBackToMenu && (
              <button
                type="button"
                onClick={() => {
                  window.__theRaceEngine?.playUiClick?.('click');
                  onBackToMenu();
                }}
                style={{ touchAction: 'manipulation' }}
                className="h-9 px-3.5 rounded-xl bg-zinc-900 hover:bg-rose-950/70 border border-rose-400/35 hover:border-rose-400/75 font-['Orbitron'] font-bold text-[11px] uppercase tracking-wider text-rose-200 transition active:scale-95 cursor-pointer"
              >
                Exit Lobby
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                window.__theRaceEngine?.playUiClick?.('equip');
                onClose();
              }}
              style={{ touchAction: 'manipulation' }}
              className="h-9 px-5 rounded-xl bg-white hover:bg-cyan-50 border-2 border-cyan-400/80 text-black font-['Orbitron'] italic font-black text-[11px] uppercase tracking-wider transition active:scale-95 cursor-pointer shadow-[0_6px_18px_rgba(56,189,248,0.24)]"
            >
              {openedFrom === 'race' ? 'Resume' : 'Done'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
