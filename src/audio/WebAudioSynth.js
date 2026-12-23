/**
 * The Race: Car Driving 3D — Real MP3 AudioManager & WebAudio Engine
 * Drop-in upgrade for `src/audio/WebAudioSynth.js`
 *
 * Wires all 13 real MP3 sound effects, voice announcer lines, engine/drift loops,
 * rain ambience, and high-energy arcade BGM with:
 * - Zero harsh synthetic engine buzzers or placeholder drones
 * - Mobile WebView autoplay safety (fetch preloading + lazy decode after first tap)
 * - Streaming HTML5 Audio loops for long BGM & Rain tracks (low RAM on mobile)
 * - Pooled Web Audio decoded buffers for gapless engine/drift pitch modulation & SFX
 * - Cooldown timers to prevent overlapping audio spam
 * - Dedicated voice announcer channel with smooth BGM ducking
 * - Full 100% synchronization with the HUD Mute toggle (🔊 / 🔇)
 */

import { getCarAudioProfile } from './CarAudioProfiles.js';

const MP3_FILES = {
  bgm: '/audio/alex-morgan-car-car-music-545487.mp3',
  rain: '/audio/liecio-calming-rain-257596.mp3',
  engineRoar: '/audio/dragon-studio-car-engine-roaring-376881.mp3',
  engineThrottle: '/audio/tanweraman-car-throttle-static-337873.mp3',
  drift1: '/audio/poorartistt-car-drift-sound-effect-type-2-406999.mp3',
  drift2: '/audio/olenchic--110063.mp3',
  pass1: '/audio/moeeza3-fast-car-passing-sound-395038.mp3',
  pass2: '/audio/spinopel-passing-car-393073.mp3',
  crash: '/audio/dragon-studio-car-crash-sound-effect-376874.mp3',
  victory: '/audio/ribhavagrawal-victorymale-version-230553.mp3',
  gameOver: '/audio/universfield-game-over-deep-male-voice-clip-352695.mp3',
  evilLaugh: '/audio/phatphrogstudio-oni-demon-voice-demonic-laughter-477923.mp3',
  nothingToWorry:
    '/audio/freesound_community-075869_39there-is-nothing-to-worry-about39-robotic-voice-hd-80248.mp3',
};

const BONUS_WAV_FILES = {
  curb: 'curb_rumble_loop.wav',
  sputter: [
    'engine_sputter_burst_1.wav',
    'engine_sputter_burst_2.wav',
    'engine_sputter_burst_3.wav',
  ],
};

function computeCrispRegimeWeights(f0) {
  let wIdle = 0.0;
  let wCruise = 0.0;
  let wFlatout = 0.0;
  let wBoost = 0.0;

  if (f0 <= 86.0) {
    wIdle = 1.0;
  } else if (f0 < 108.0) {
    const u = (f0 - 86.0) / (108.0 - 86.0);
    wIdle = Math.cos(0.5 * Math.PI * u);
    wCruise = Math.sin(0.5 * Math.PI * u);
  } else if (f0 <= 146.0) {
    wCruise = 1.0;
  } else if (f0 < 178.0) {
    const u = (f0 - 146.0) / (178.0 - 146.0);
    wCruise = Math.cos(0.5 * Math.PI * u);
    wFlatout = Math.sin(0.5 * Math.PI * u);
  } else if (f0 <= 222.0) {
    wFlatout = 1.0;
  } else if (f0 < 252.0) {
    const u = (f0 - 222.0) / (252.0 - 222.0);
    wFlatout = Math.cos(0.5 * Math.PI * u);
    wBoost = Math.sin(0.5 * Math.PI * u);
  } else {
    wBoost = 1.0;
  }
  return { wIdle, wCruise, wFlatout, wBoost };
}

/**
 * Creates the Real-MP3 WebAudio + HTML5 AudioManager for The Race: Car Driving 3D.
 * @param {!Object=} options
 * @return {!Object}
 */
export function createDeskRacerHybridAudio(options = {}) {
  const wavBaseUrl = (options.baseUrl || '/assets/audio').replace(/\/$/, '');
  const masterVolume = options.masterVolume ?? 0.85;
  const cacheBust = options.cacheBust || 'v=12';

  let ctx = null;
  let enabled = false;
  let userMuted = false;
  let stemsLoaded = false;
  let loadingPromise = null;
  let preloadPromise = null;

  // Master & Bus Nodes
  let masterGain = null;
  let sfxBus = null;
  let uiBus = null;
  let voiceBus = null;
  let engineBus = null;
  let engineRaceSfxScalar = 0.85;
  let uiGarageSfxScalar = 0.80;
  let misfireDuckGain = null;
  let lowShelfFilter = null;
  let engineBusFilter = null;
  let driftFilterBus = null;
  let turnPanner = null;

  // Decoded AudioBuffer Pool (11 real MP3s + optional curb/sputter WAVs)
  const decodedBuffers = {};
  const rawArrayBuffers = new Map();
  const oneShotSputters = [];

  // Active Looping WebAudio Nodes
  const loopNodes = {
    engineThrottle: null,
    drift1: null,
    drift2: null,
    turnTire: null,
    curb: null,
  };

  // Procedural Multi-Harmonic V8/V10 Supercar Exhaust Synthesizer Nodes
  let engineSynth = null;

  // Streamed HTML5 Audio Loops (low mobile RAM footprint for long BGM & 3.4MB Rain track)
  let bgmAudio = null;
  let rainAudio = null;
  let bgmCurrentVol = 0.0;
  let bgmTargetVol = 0.0;
  let rainCurrentVol = 0.0;
  let rainTargetVol = 0.0;
  let bgmDuckUntilMs = 0;
  let bgmDuckFactor = 1.0;
  let activeScreen = 'SPLASH';
  let streamTickInterval = null;

  // Active non-overlapping voice announcer channel
  let activeVoiceSource = null;

  // Car profile & dynamic telemetry state
  let currentCarId = 'coupe';
  let carProfile = getCarAudioProfile('coupe');
  let userRumbleAmount = options.rumbleAmount ?? 1.0;
  let userSputterAmount = options.sputterAmount ?? 1.0;

  let smoothNormSpeed = 0.0;
  let smoothRpmNorm = 0.0;
  let smoothAccelRate = 0.0;
  let smoothBoostBlend = 0.0;
  let smoothShockBlend = 0.0;
  let smoothHillLoad = 0.0;
  let prevSpeed = 0.0;
  let prevTimeMs = performance.now();
  let lastGearIndex = 1;
  let gearShiftDipTimer = 0.0;
  let wasDrifting = false;
  let wasBoostActive = false;
  let driftLeadIndex = 0;
  let passAltIndex = 0;
  let nextSputterTime = 0;
  let sputterCount = 0;

  // Cooldown timestamps (prevent overlapping audio spam)
  let lastRailImpactMs = 0;
  let lastConeKnockMs = 0;
  let lastUiClickMs = 0;
  let lastRevPreviewMs = 0;
  let activeRevPreviewSource = null;
  let activeRevPreviewGain = null;
  let activeRevFallbackOsc = null;
  let lastGridRoarMs = 0;
  let lastFlybyMs = 0;
  let lastNitroMs = 0;
  let lastEvilLaughMs = 0;
  let lastUnlockStuntVoiceMs = 0;
  let lastVictoryVoiceMs = 0;
  let lastGameOverVoiceMs = 0;
  let lastRocketLaunchMs = 0;
  let lastRouletteTickMs = 0;
  let lastWarningBeepMs = 0;
  let lastExplosionMs = 0;

  let lastDiag = {};

  function withCacheBust(url) {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}${cacheBust}`;
  }

  async function runBoundedAudioTasks(items, concurrency, worker, spacingMs = 60) {
    const queue = [...items];
    const limit = Math.max(1, Math.min(concurrency, queue.length));
    const runners = Array.from({ length: limit }, async () => {
      while (queue.length > 0) {
        const nextItem = queue.shift();
        if (nextItem !== undefined) {
          await worker(nextItem);
          if (spacingMs > 0 && queue.length > 0) {
            await new Promise((r) => setTimeout(r, spacingMs));
          }
        }
      }
    });
    await Promise.all(runners);
  }

  function fetchRawArrayBuffer(url) {
    const fullUrl = withCacheBust(url);
    if (!rawArrayBuffers.has(fullUrl)) {
      const p = (async () => {
        let lastErr = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          let isRateLimited = false;
          try {
            const resp = await fetch(fullUrl);
            if (!resp.ok) {
              isRateLimited = resp.status === 429 || resp.status === 503;
              const err = new Error(`HTTP ${resp.status} for ${url}`);
              if (resp.status === 404 || resp.status === 403 || resp.status === 400) {
                throw Object.assign(err, { noRetry: true });
              }
              throw err;
            }
            const ct = (resp.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('text/html')) {
              throw new Error(`Unexpected HTML response for audio asset ${url}`);
            }
            return await resp.arrayBuffer();
          } catch (err) {
            lastErr = err;
            if (err?.noRetry) break;
            if (attempt < 2) {
              const backoffMs = isRateLimited
                ? 2200 * (attempt + 1)
                : 350 * (attempt + 1);
              await new Promise((r) => setTimeout(r, backoffMs));
            }
          }
        }
        rawArrayBuffers.delete(fullUrl);
        throw lastErr || new Error(`Failed to load audio ${url}`);
      })();
      rawArrayBuffers.set(fullUrl, p);
    }
    return rawArrayBuffers.get(fullUrl);
  }

  async function decodeUrl(url) {
    if (!ctx) return null;
    try {
      const arr = await fetchRawArrayBuffer(url);
      // Clone ArrayBuffer because decodeAudioData detaches the transferred buffer
      return await ctx.decodeAudioData(arr.slice(0));
    } catch (err) {
      console.warn(`[AudioManager] Failed to decode ${url}:`, err);
      return null;
    }
  }

  /**
   * Pre-fetches the dynamic MP3 buffers sequentially without triggering
   * AudioContext creation before the user's first tap (mobile WebView safe).
   */
  function preload() {
    if (preloadPromise) return preloadPromise;
    preloadPromise = (async () => {
      const urlsToFetch = [
        MP3_FILES.engineRoar,
        MP3_FILES.drift1,
        MP3_FILES.drift2,
        MP3_FILES.pass1,
        MP3_FILES.pass2,
        MP3_FILES.crash,
        MP3_FILES.victory,
        MP3_FILES.gameOver,
        MP3_FILES.evilLaugh,
        MP3_FILES.nothingToWorry,
        `${wavBaseUrl}/${BONUS_WAV_FILES.curb}`,
      ];
      await runBoundedAudioTasks(
        urlsToFetch,
        1,
        (url) => fetchRawArrayBuffer(url).catch(() => null),
        65
      );
    })();
    return preloadPromise;
  }

  function createStreamedLoop(url) {
    try {
      const el = new Audio(withCacheBust(url));
      el.loop = true;
      el.preload = 'none';
      el.volume = 0.0;
      el.muted = false;
      el.playsInline = true;
      return el;
    } catch (_err) {
      return null;
    }
  }

  function getScreenBgmTarget() {
    if (!enabled || userMuted) return 0.0;
    // Strictly keep Lobby BGM silent during RACE so engine roar, horn, and traffic SFX are 100% clear
    if (activeScreen === 'RACE') return 0.0;
    if (
      activeScreen === 'MENU' ||
      activeScreen === 'EVENTS' ||
      activeScreen === 'GARAGE' ||
      activeScreen === 'MISSIONS' ||
      activeScreen === 'GAMEOVER'
    ) {
      return 0.13;
    }
    return 0.0;
  }

  function duckBgm(durationMs = 1600, factor = 0.32) {
    const until = performance.now() + durationMs;
    if (until > bgmDuckUntilMs) {
      bgmDuckUntilMs = until;
    }
    bgmDuckFactor = Math.min(bgmDuckFactor, factor);
  }

  function syncStreamElement(audioEl, currentVol, targetVol, fadeAlpha) {
    if (!audioEl) return 0.0;
    const nextVol = currentVol + (targetVol - currentVol) * fadeAlpha;
    const clamped = Math.max(0.0, Math.min(1.0, nextVol));

    if (!enabled || userMuted) {
      audioEl.volume = 0.0;
      audioEl.muted = true;
      if (!audioEl.paused) {
        try {
          audioEl.pause();
        } catch (_e) {
          // ignore
        }
      }
      return 0.0;
    }

    audioEl.muted = false;
    if (targetVol > 0.004) {
      audioEl.volume = clamped;
      if (audioEl.paused) {
        const playPromise = audioEl.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Will auto-retry on next user tap / tick
          });
        }
      }
      return clamped;
    } else if (clamped < 0.005) {
      audioEl.volume = 0.0;
      if (!audioEl.paused) {
        try {
          audioEl.pause();
        } catch (_e) {
          // ignore
        }
      }
      return 0.0;
    } else {
      audioEl.volume = clamped;
      return clamped;
    }
  }

  function tickAmbientStreams(dtSec = 0.05) {
    if (
      activeScreen === 'RACE' &&
      rainTargetVol <= 0.001 &&
      (!bgmAudio || (bgmAudio.paused && bgmCurrentVol <= 0.001)) &&
      (!rainAudio || (rainAudio.paused && rainCurrentVol <= 0.001))
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs >= bgmDuckUntilMs) {
      bgmDuckFactor = 1.0;
    }
    const baseBgm = getScreenBgmTarget();
    bgmTargetVol = baseBgm * bgmDuckFactor * engineRaceSfxScalar;

    const fadeAlpha = 1.0 - Math.exp(-5.5 * Math.max(0.01, dtSec));
    bgmCurrentVol = syncStreamElement(bgmAudio, bgmCurrentVol, bgmTargetVol, fadeAlpha);
    rainCurrentVol = syncStreamElement(
      rainAudio,
      rainCurrentVol,
      enabled && !userMuted ? rainTargetVol * engineRaceSfxScalar : 0.0,
      fadeAlpha
    );
  }

  function startLoopNode(key, buffer, destination) {
    if (!ctx || !buffer || !destination) return null;
    if (loopNodes[key]) {
      try {
        loopNodes[key].src.stop();
      } catch (_e) {
        // ignore
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    src.connect(gain);
    gain.connect(destination);
    src.start(0);

    const handle = { src, gain, buffer };
    loopNodes[key] = handle;
    return handle;
  }

  function buildWarmExhaustCurve(drive = 2.4) {
    const samples = 1024;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      // Asymmetric tube-like saturation enriches even + odd cylinder harmonics
      curve[i] = Math.tanh(x * drive + 0.14 * x * x) * 0.92;
    }
    return curve;
  }

  function createProceduralSupercarSynth(destination) {
    if (!ctx || !destination) return null;

    const synthMasterGain = ctx.createGain();
    synthMasterGain.gain.value = 0.0001;
    synthMasterGain.connect(destination);

    // Smooth Warm Low-Pass Engine Filter (strictly 220-500 Hz cutoff — silky purr, zero harsh buzz)
    const manifoldFilter = ctx.createBiquadFilter();
    manifoldFilter.type = 'lowpass';
    manifoldFilter.frequency.value = 260;
    manifoldFilter.Q.value = 0.65;

    // Gentle Secondary Low-Pass Smoothing Stage (eliminates any upper-harmonic harshness on phone speakers)
    const headerFormant = ctx.createBiquadFilter();
    headerFormant.type = 'lowpass';
    headerFormant.frequency.value = 460;
    headerFormant.Q.value = 0.55;

    manifoldFilter.connect(headerFormant);
    headerFormant.connect(synthMasterGain);

    // 1. Sub-Octave Warm Crankshaft Foundation (0.5 * f0, Pure Sine)
    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.value = 26.0;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.34;
    oscSub.connect(subGain);
    subGain.connect(synthMasterGain);

    // 2. Primary Warm Dual-Sine + Soft-Triangle Engine Purr (ZERO harsh sawtooth/square buzz!)
    const oscCyl1 = ctx.createOscillator();
    oscCyl1.type = 'sine';
    oscCyl1.frequency.value = 52.0;
    const cyl1Gain = ctx.createGain();
    cyl1Gain.gain.value = 0.46;
    oscCyl1.connect(cyl1Gain);
    cyl1Gain.connect(manifoldFilter);

    const oscCyl2 = ctx.createOscillator();
    oscCyl2.type = 'triangle';
    oscCyl2.frequency.value = 52.22;
    const cyl2Gain = ctx.createGain();
    cyl2Gain.gain.value = 0.28;
    oscCyl2.connect(cyl2Gain);
    cyl2Gain.connect(manifoldFilter);

    // 3. Soft 1.5x Warm Fifth & Subtle 2.0x Octave Body (Pure Sine / Soft Triangle)
    const oscFifth = ctx.createOscillator();
    oscFifth.type = 'sine';
    oscFifth.frequency.value = 78.0;
    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.20;
    oscFifth.connect(fifthGain);
    fifthGain.connect(manifoldFilter);

    const oscOctave = ctx.createOscillator();
    oscOctave.type = 'triangle';
    oscOctave.frequency.value = 104.0;
    const octaveGain = ctx.createGain();
    octaveGain.gain.value = 0.07;
    oscOctave.connect(octaveGain);
    octaveGain.connect(manifoldFilter);

    // 4. Gentle Idle Purr Modulation LFO
    const lfoLope = ctx.createOscillator();
    lfoLope.type = 'sine';
    lfoLope.frequency.value = 10.0;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.025;
    lfoLope.connect(lfoDepth);
    lfoDepth.connect(cyl1Gain.gain);

    // 5. Ultra-Subtle Soft Air Spool (silenced unless boosting)
    const oscTurbo = ctx.createOscillator();
    oscTurbo.type = 'sine';
    oscTurbo.frequency.value = 420;
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0.0001;
    oscTurbo.connect(turboGain);
    turboGain.connect(manifoldFilter);

    // 6. Continuous Filtered Air-Jet Nitro Whoosh Layer (smooth turbine roar while Nitro/SHOCK is active)
    const noiseLen = Math.floor(ctx.sampleRate * 2.0);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const noiseData = noiseBuf.getChannelData(0);
    let pinkB0 = 0, pinkB1 = 0, pinkB2 = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2.0 - 1.0;
      pinkB0 = 0.997 * pinkB0 + white * 0.029;
      pinkB1 = 0.985 * pinkB1 + white * 0.032;
      pinkB2 = 0.950 * pinkB2 + white * 0.048;
      noiseData[i] = Math.max(-1.0, Math.min(1.0, (pinkB0 + pinkB1 + pinkB2 + white * 0.18) * 1.4));
    }
    const nitroNoiseSrc = ctx.createBufferSource();
    nitroNoiseSrc.buffer = noiseBuf;
    nitroNoiseSrc.loop = true;

    const nitroWhooshFilter = ctx.createBiquadFilter();
    nitroWhooshFilter.type = 'bandpass';
    nitroWhooshFilter.frequency.value = 540;
    nitroWhooshFilter.Q.value = 1.15;

    const nitroWhooshShelf = ctx.createBiquadFilter();
    nitroWhooshShelf.type = 'highshelf';
    nitroWhooshShelf.frequency.value = 1600;
    nitroWhooshShelf.gain.value = 3.5;

    const nitroWhooshGain = ctx.createGain();
    nitroWhooshGain.gain.value = 0.0001;

    nitroNoiseSrc.connect(nitroWhooshFilter);
    nitroWhooshFilter.connect(nitroWhooshShelf);
    nitroWhooshShelf.connect(nitroWhooshGain);
    nitroWhooshGain.connect(destination);

    // Mid-Air Wind Roar layer (reuses existing nitroNoiseSrc with zero extra audio buffers!)
    const airWindFilter = ctx.createBiquadFilter();
    airWindFilter.type = 'bandpass';
    airWindFilter.frequency.value = 420;
    airWindFilter.Q.value = 0.65;

    const airWindGain = ctx.createGain();
    airWindGain.gain.value = 0.0001;

    nitroNoiseSrc.connect(airWindFilter);
    airWindFilter.connect(airWindGain);
    airWindGain.connect(destination);

    const now = ctx.currentTime;
    oscSub.start(now);
    oscCyl1.start(now);
    oscCyl2.start(now);
    oscFifth.start(now);
    oscOctave.start(now);
    lfoLope.start(now);
    oscTurbo.start(now);
    nitroNoiseSrc.start(now);

    return {
      masterGain: synthMasterGain,
      manifoldFilter,
      headerFormant,
      oscSub,
      subGain,
      oscCyl1,
      cyl1Gain,
      oscCyl2,
      cyl2Gain,
      oscFifth,
      fifthGain,
      oscOctave,
      octaveGain,
      lfoLope,
      lfoDepth,
      oscTurbo,
      turboGain,
      nitroWhooshFilter,
      nitroWhooshGain,
      airWindFilter,
      airWindGain,
    };
  }

  function fireProceduralExhaustPop(intensity = 0.8) {
    if (!enabled || userMuted || !ctx || ctx.state !== 'running' || !sfxBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const startF = 125 + Math.random() * 35;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.075);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.20 * intensity, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  async function loadAllDecodedBuffers() {
    if (!ctx || loadingPromise) return loadingPromise;
    loadingPromise = (async () => {
      try {
        const mp3Keys = [
          'engineRoar',
          'drift1',
          'drift2',
          'pass1',
          'pass2',
          'crash',
          'victory',
          'gameOver',
          'evilLaugh',
          'nothingToWorry',
        ];

        await runBoundedAudioTasks(
          mp3Keys,
          1,
          async (key) => {
            const buf = await decodeUrl(MP3_FILES[key]);
            if (buf) {
              decodedBuffers[key] = buf;
            }
          },
          40
        );

        // Wire continuous gapless WebAudio loops for dual drift and cornering bite
        if (decodedBuffers.drift1) {
          startLoopNode('drift1', decodedBuffers.drift1, driftFilterBus);
        }
        if (decodedBuffers.drift2) {
          startLoopNode('drift2', decodedBuffers.drift2, driftFilterBus);
          // Dedicated subtle stereo-panned left/right cornering tire bite channel using real rubber audio
          startLoopNode('turnTire', decodedBuffers.drift2, turnPanner || sfxBus);
        }

        // Optional bonus curb rumble & exhaust sputter WAVs (non-blocking)
        try {
          const curbBuf = await decodeUrl(`${wavBaseUrl}/${BONUS_WAV_FILES.curb}`);
          if (curbBuf) {
            startLoopNode('curb', curbBuf, sfxBus);
          }
        } catch (_e) {
          // optional
        }

        for (const f of BONUS_WAV_FILES.sputter) {
          try {
            const spBuf = await decodeUrl(`${wavBaseUrl}/${f}`);
            if (spBuf) oneShotSputters.push(spBuf);
          } catch (_e) {
            // optional
          }
        }

        stemsLoaded = true;
      } catch (err) {
        console.warn('[AudioManager] Error loading MP3 buffers:', err);
      }
    })();
    return loadingPromise;
  }

  function initAudio() {
    if (!bgmAudio) {
      bgmAudio = createStreamedLoop(MP3_FILES.bgm);
    }
    if (!rainAudio) {
      rainAudio = createStreamedLoop(MP3_FILES.rain);
    }
    if (!streamTickInterval) {
      streamTickInterval = window.setInterval(() => {
        tickAmbientStreams(0.06);
      }, 60);
    }

    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      ctx = new AudioCtx({ latencyHint: 'interactive' });
    } catch (_err) {
      ctx = new AudioCtx();
    }

    // Master Gain (100% controlled by HUD Mute toggle)
    masterGain = ctx.createGain();
    masterGain.gain.value = enabled && !userMuted ? masterVolume : 0.0001;
    masterGain.connect(ctx.destination);

    // Subtle soft compressor prevents clipping when crash + nitro + voice fire together
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6.0;
    limiter.knee.value = 12.0;
    limiter.ratio.value = 4.0;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.14;
    limiter.connect(masterGain);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 1.0 * engineRaceSfxScalar;
    sfxBus.connect(limiter);

    uiBus = ctx.createGain();
    uiBus.gain.value = uiGarageSfxScalar;
    uiBus.connect(limiter);

    voiceBus = ctx.createGain();
    voiceBus.gain.value = 1.15 * engineRaceSfxScalar;
    voiceBus.connect(limiter);

    // Engine EQ Bus: warm low-shelf + smooth non-resonant lowpass (rich & clear on mobile speakers)
    engineBus = ctx.createGain();
    engineBus.gain.value = 1.25 * engineRaceSfxScalar;
    engineBus.connect(limiter);

    engineBusFilter = ctx.createBiquadFilter();
    engineBusFilter.type = 'lowpass';
    engineBusFilter.frequency.value = 2200;
    engineBusFilter.Q.value = 0.65;
    engineBusFilter.connect(engineBus);

    lowShelfFilter = ctx.createBiquadFilter();
    lowShelfFilter.type = 'lowshelf';
    lowShelfFilter.frequency.value = 125;
    lowShelfFilter.gain.value = 4.6;
    lowShelfFilter.connect(engineBusFilter);

    misfireDuckGain = ctx.createGain();
    misfireDuckGain.gain.value = 1.0;
    misfireDuckGain.connect(lowShelfFilter);

    // Build Procedural V8/V10 Supercar Exhaust Synth (replaces annoying static throttle MP3)
    engineSynth = createProceduralSupercarSynth(misfireDuckGain);

    // Real Drift Tire Bus: gentle HP/LP shaping keeps rubber screech crisp without ear fatigue
    const driftHp = ctx.createBiquadFilter();
    driftHp.type = 'highpass';
    driftHp.frequency.value = 210;
    driftHp.Q.value = 0.707;

    const driftLp = ctx.createBiquadFilter();
    driftLp.type = 'lowpass';
    driftLp.frequency.value = 4600;
    driftLp.Q.value = 0.707;

    driftFilterBus = ctx.createGain();
    driftFilterBus.gain.value = 0.95;
    driftFilterBus.connect(driftHp);
    driftHp.connect(driftLp);
    driftLp.connect(sfxBus);

    // Dedicated Left/Right Turn Cornering Stereo Panner + Warm Filter
    const turnLp = ctx.createBiquadFilter();
    turnLp.type = 'lowpass';
    turnLp.frequency.value = 2250;
    turnLp.Q.value = 0.707;
    turnLp.connect(sfxBus);

    if (typeof ctx.createStereoPanner === 'function') {
      turnPanner = ctx.createStereoPanner();
      turnPanner.pan.value = 0.0;
      turnPanner.connect(turnLp);
    } else {
      turnPanner = turnLp;
    }

    loadAllDecodedBuffers().catch(() => {});
  }

  let silentUnlocked = false;
  function playSilentUnlockBuffer() {
    if (silentUnlocked || !ctx || ctx.state !== 'running') return;
    try {
      const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
      silentUnlocked = true;
    } catch (_e) {
      // retry on next running gesture
    }
  }

  function unlock() {
    if (!userMuted && !enabled) {
      enabled = true;
    }
    initAudio();
    if (!ctx) return false;
    const applyMasterGain = () => {
      if (!ctx || !masterGain || userMuted || !enabled) return;
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterVolume, now);
    };
    if (ctx.state !== 'running') {
      ctx
        .resume()
        .then(() => {
          applyMasterGain();
          playSilentUnlockBuffer();
        })
        .catch(() => {});
    } else {
      applyMasterGain();
      playSilentUnlockBuffer();
    }
    return ctx.state === 'running';
  }

  function ensureRunningForPlayback() {
    if (!enabled || userMuted) return false;
    initAudio();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  /**
   * Helper: Plays a pooled one-shot AudioBuffer through `sfxBus` or `voiceBus`.
   */
  function playBufferOneShot(key, opts = {}) {
    if (!ensureRunningForPlayback()) return null;
    const buffer = decodedBuffers[key];
    if (!buffer || !ctx) return null;

    const {
      volume = 0.85,
      playbackRate = 1.0,
      bus = 'sfx',
      pan = 0.0,
      offset = 0.0,
      maxDuration = null,
      fadeOutSec = 0.0,
      duckMs = 0,
      duckFactor = 0.35,
      exclusiveVoice = false,
    } = opts;

    if (duckMs > 0) {
      duckBgm(duckMs, duckFactor);
    }

    if (exclusiveVoice && activeVoiceSource) {
      try {
        activeVoiceSource.stop();
      } catch (_e) {
        // ignore
      }
      activeVoiceSource = null;
    }

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(
      Math.max(0.5, Math.min(2.0, playbackRate)),
      now
    );

    const gain = ctx.createGain();
    const safeVol = Math.max(0.0001, Math.min(1.6, volume));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(safeVol, now + 0.014);

    const playDur = maxDuration
      ? Math.min(maxDuration, Math.max(0.05, (buffer.duration - offset) / playbackRate))
      : Math.max(0.05, (buffer.duration - offset) / playbackRate);

    if (fadeOutSec > 0.01 && playDur > fadeOutSec) {
      gain.gain.setValueAtTime(safeVol, now + Math.max(0.02, playDur - fadeOutSec));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + playDur);
    }

    src.connect(gain);
    const dest = bus === 'voice' ? voiceBus : bus === 'ui' ? (uiBus || sfxBus) : sfxBus;
    const safePan = Number.isFinite(pan) ? Math.max(-0.85, Math.min(0.85, pan)) : 0.0;
    if (safePan !== 0.0 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(safePan, now);
      gain.connect(panner);
      panner.connect(dest);
    } else {
      gain.connect(dest);
    }

    if (exclusiveVoice) {
      activeVoiceSource = src;
      src.onended = () => {
        if (activeVoiceSource === src) {
          activeVoiceSource = null;
        }
      };
    }

    try {
      if (maxDuration) {
        src.start(now, offset, maxDuration * playbackRate + 0.04);
      } else {
        src.start(now, offset);
      }
    } catch (_e) {
      return null;
    }

    return src;
  }

  function setScreenContext(screen) {
    activeScreen = screen || 'MENU';
    if (activeScreen !== 'RACE') {
      // Strictly silence continuous engine/tire/whoosh audio on MENU, EVENTS (mode select), GARAGE, and GAMEOVER!
      stopEngine();
    } else if (bgmAudio) {
      // Hard-cut & pause Lobby BGM immediately upon entering RACE (zero bleed, zero mobile audio contention)
      bgmTargetVol = 0.0;
      bgmCurrentVol = 0.0;
      bgmAudio.volume = 0.0;
      bgmAudio.muted = true;
      if (!bgmAudio.paused) {
        try {
          bgmAudio.pause();
        } catch (_e) {
          // ignore
        }
      }
    }
    tickAmbientStreams(0.05);
  }

  function setCarProfile(kitId) {
    currentCarId = kitId || 'coupe';
    carProfile = getCarAudioProfile(currentCarId);
  }

  function setEnabled(state, opts = {}) {
    const nextState = Boolean(state);
    const isUserInitiated = opts.userInitiated !== false;

    if (!isUserInitiated && userMuted && nextState) {
      return false;
    }
    if (isUserInitiated) {
      userMuted = !nextState;
    }

    enabled = nextState;
    if (enabled) {
      initAudio();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (masterGain && ctx) {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.setTargetAtTime(masterVolume, ctx.currentTime, 0.04);
      }
      tickAmbientStreams(0.08);
    } else {
      stopEngine();
      if (activeVoiceSource) {
        try {
          activeVoiceSource.stop();
        } catch (_e) {
          // ignore
        }
        activeVoiceSource = null;
      }
      if (masterGain && ctx) {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.025);
      }
      tickAmbientStreams(0.1);
    }
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled, { userInitiated: true });
  }

  /**
   * Immediately silences continuous race loops (V8/V10 engine synth, dual drift, cornering, curb)
   * when exiting RACE to Lobby, Garage, or GameOver.
   */
  function stopEngine() {
    smoothNormSpeed = 0.0;
    smoothRpmNorm = 0.0;
    smoothAccelRate = 0.0;
    smoothBoostBlend = 0.0;
    smoothShockBlend = 0.0;
    smoothHillLoad = 0.0;
    prevSpeed = 0.0;
    wasDrifting = false;
    wasBoostActive = false;
    lastGearIndex = 1;
    gearShiftDipTimer = 0.0;

    if (!ctx) return;
    const now = ctx.currentTime;
    nextSputterTime = now + 99999;

    if (engineSynth && engineSynth.masterGain) {
      engineSynth.masterGain.gain.cancelScheduledValues(now);
      engineSynth.masterGain.gain.setTargetAtTime(0.0001, now, 0.025);
    }
    if (engineSynth && engineSynth.nitroWhooshGain) {
      engineSynth.nitroWhooshGain.gain.cancelScheduledValues(now);
      engineSynth.nitroWhooshGain.gain.setTargetAtTime(0.0001, now, 0.025);
    }

    for (const key of ['engineThrottle', 'drift1', 'drift2', 'turnTire', 'curb']) {
      const node = loopNodes[key];
      if (node && node.gain && node.gain.gain) {
        node.gain.gain.cancelScheduledValues(now);
        node.gain.gain.setTargetAtTime(0.0001, now, 0.022);
      }
    }
  }

  /**
   * Per-frame racing audio modulation driven by KartPhysicsController telemetry.
   * - Primary engine: Multi-Harmonic V8/V10 Supercar Exhaust Synth (deep idle burble -> multi-gear RPM sweep -> high-RPM scream + turbo whistle)
   * - Drift screech: `poorartistt-car-drift-sound-effect-type-2-406999.mp3` + `olenchic--110063.mp3`
   * - Clean immediate stop when exiting drift onto straights
   */
  function update(state) {
    if (activeScreen !== 'RACE') {
      stopEngine();
      return;
    }
    if (!enabled || userMuted) return;
    if (!ctx) initAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      return;
    }
    if (ctx.state !== 'running') return;
    if (masterGain && masterGain.gain.value < masterVolume * 0.5) {
      masterGain.gain.setTargetAtTime(masterVolume, ctx.currentTime, 0.03);
    }

    const nowMs = performance.now();
    const dt = Math.min(0.1, Math.max(0.004, (nowMs - prevTimeMs) * 0.001));
    prevTimeMs = nowMs;

    const rawSpeed = Math.abs(state.speed || 0.0);
    const targetNormSpeed = Math.min(1.45, rawSpeed / 0.204);
    const rawAccel = (targetNormSpeed - prevSpeed) / dt;
    prevSpeed = targetNormSpeed;

    const speedAlpha = 1.0 - Math.exp(-9.0 * dt);
    const accelAlpha = 1.0 - Math.exp(-6.0 * dt);
    const boostAlpha = 1.0 - Math.exp(-6.5 * dt);
    const loadAlpha = 1.0 - Math.exp(-7.0 * dt);

    smoothNormSpeed += (targetNormSpeed - smoothNormSpeed) * speedAlpha;
    smoothAccelRate += (rawAccel - smoothAccelRate) * accelAlpha;

    const isShockActive = !state.countdownLocked && (state.shockwaveTimer || 0) > 0.05;
    const isBoostActive =
      !state.countdownLocked && ((state.boostActive || 0) > 0.05 || isShockActive);
    if (isBoostActive && !wasBoostActive && rawSpeed > 0.02) {
      playNitroBoost();
    }
    wasBoostActive = isBoostActive;
    smoothBoostBlend += ((isBoostActive ? 1.0 : 0.0) - smoothBoostBlend) * boostAlpha;
    smoothShockBlend += ((isShockActive ? 1.0 : 0.0) - smoothShockBlend) * boostAlpha;

    const slope =
      typeof state.slope === 'number'
        ? state.slope
        : state.tangent && typeof state.tangent.y === 'number'
          ? state.tangent.y
          : 0.0;
    const targetHillLoad = Math.max(-0.08, Math.min(0.22, slope * 0.52));
    smoothHillLoad += (targetHillLoad - smoothHillLoad) * loadAlpha;

    const clampedNorm = Math.min(1.15, Math.max(0.0, smoothNormSpeed));
    const throttleActive =
      !state.countdownLocked &&
      (state.throttle > 0.1 || rawSpeed > 0.012 || smoothAccelRate > 0.05);

    // Multi-gear supercar transmission RPM curve (6 gears with crisp upshift drop & exhaust pop)
    const totalGears = carProfile.gears || 6;
    const gearSpan = 1.0 / totalGears;
    const rawGearFloat = Math.min(1.08, clampedNorm * 0.96) * totalGears;
    const gearIdx = Math.min(totalGears, Math.max(1, Math.floor(rawGearFloat * 0.92) + 1));

    if (gearIdx > lastGearIndex && smoothNormSpeed > 0.18 && !state.countdownLocked) {
      gearShiftDipTimer = 0.095;
      fireProceduralExhaustPop(0.85);
      if ((carProfile.sputterIntensity || 1.0) >= 1.05 && oneShotSputters.length > 0) {
        fireSingleRealSputterPop(0.0, 0.45, 'overrun');
      }
    }
    lastGearIndex = gearIdx;
    if (gearShiftDipTimer > 0) {
      gearShiftDipTimer = Math.max(0.0, gearShiftDipTimer - dt);
    }

    // Compute in-gear RPM (0.0 at idle -> 1.0 at redline) so each gear climbs audibly
    const gearLowSpeed = (gearIdx - 1) * gearSpan * 0.86;
    const gearHighSpeed = gearIdx * gearSpan * 1.04;
    const inGearFrac = Math.max(
      0.0,
      Math.min(1.0, (clampedNorm - gearLowSpeed) / Math.max(0.08, gearHighSpeed - gearLowSpeed))
    );
    const overallSpeedProgress = Math.pow(Math.min(1.0, clampedNorm), 0.85);
    const targetRpmNorm = state.countdownLocked
      ? 0.08
      : Math.min(
          1.18,
          0.10 +
            0.46 * inGearFrac +
            0.44 * overallSpeedProgress +
            0.16 * smoothBoostBlend +
            (state.isDrifting ? 0.10 : 0.0) -
            (gearShiftDipTimer > 0 ? 0.18 : 0.0)
        );
    smoothRpmNorm += (targetRpmNorm - smoothRpmNorm) * (1.0 - Math.exp(-14.0 * dt));

    const now = ctx.currentTime;
    const timeConst = 0.032;

    // 1. PROCEDURAL MULTI-HARMONIC WARM V8/V10 SUPERCAR EXHAUST SYNTHESIZER
    const carPitchBias = 0.88 + ((carProfile.stemPitchMult || 1.0) - 1.0) * 0.25;
    // Controlled Nitro / SHOCK engine pitch lift (+14% Nitro, +5% SHOCK) — deep surge, never shrill
    const nitroPitchLift = 1.0 + 0.14 * smoothBoostBlend + 0.05 * smoothShockBlend;
    // Cylinder firing frequency: 44 Hz idle rumble -> 136 Hz redline -> ~162 Hz Nitro/SHOCK
    const f0 = Math.max(
      40.0,
      Math.min(
        166.0,
        (44.0 + 92.0 * Math.pow(Math.max(0.0, smoothRpmNorm), 0.92) - smoothHillLoad * 10.0) *
          carPitchBias *
          nitroPitchLift
      )
    );
    const targetThrottleRate = Number((0.75 + 0.78 * Math.min(1.15, smoothRpmNorm)).toFixed(2));

    if (engineSynth) {
      engineSynth.oscSub.frequency.setTargetAtTime(f0 * 0.5, now, timeConst);
      engineSynth.oscCyl1.frequency.setTargetAtTime(f0, now, timeConst);
      engineSynth.oscCyl2.frequency.setTargetAtTime(f0 * 1.006, now, timeConst);
      engineSynth.oscFifth.frequency.setTargetAtTime(f0 * 1.5, now, timeConst);
      engineSynth.oscOctave.frequency.setTargetAtTime(f0 * 2.0, now, timeConst);

      // Lope LFO: subtle smooth idle purr, vanishes seamlessly as speed climbs
      const lopeFreq = Math.min(24.0, 9.0 + f0 * 0.12);
      const lopeDepth = Math.max(0.004, 0.03 * (1.0 - Math.min(1.0, smoothRpmNorm * 1.2)));
      engineSynth.lfoLope.frequency.setTargetAtTime(lopeFreq, now, 0.05);
      engineSynth.lfoDepth.gain.setTargetAtTime(lopeDepth, now, 0.05);

      // Warm balanced harmonic mix (dual-sine/triangle — rich & smooth without harsh edge)
      const subLevel = 0.36 - 0.08 * Math.min(1.0, smoothRpmNorm);
      const fifthLevel = 0.18 + 0.08 * Math.sin(Math.min(1.0, smoothRpmNorm) * Math.PI);
      const octaveLevel = 0.06 + 0.07 * Math.pow(Math.min(1.0, smoothRpmNorm), 1.15);
      engineSynth.subGain.gain.setTargetAtTime(subLevel, now, 0.04);
      engineSynth.fifthGain.gain.setTargetAtTime(fifthLevel, now, 0.04);
      engineSynth.octaveGain.gain.setTargetAtTime(octaveLevel, now, 0.04);

      // Smooth warm low-pass filter strictly inside 220-500 Hz cutoff
      const loadBoost = throttleActive ? 1.0 : 0.88;
      const manifoldCutoff = Math.min(
        500,
        Math.max(
          220,
          (220 + 235 * Math.pow(Math.min(1.05, smoothRpmNorm), 0.92) + 45 * smoothBoostBlend) *
            loadBoost
        )
      );
      engineSynth.manifoldFilter.frequency.setTargetAtTime(manifoldCutoff, now, 0.045);
      engineSynth.headerFormant.frequency.setTargetAtTime(
        Math.min(620, 380 + 200 * Math.min(1.0, smoothRpmNorm) + 40 * smoothBoostBlend),
        now,
        0.05
      );

      // Minimal soft air spool (never piercing)
      const turboLoad = Math.max(
        0.0,
        Math.min(1.0, smoothBoostBlend * 0.65 + Math.max(0, smoothAccelRate) * 0.12 - 0.25)
      );
      engineSynth.oscTurbo.frequency.setTargetAtTime(
        340 + 240 * Math.min(1.0, smoothRpmNorm) + 120 * smoothBoostBlend,
        now,
        0.05
      );
      engineSynth.turboGain.gain.setTargetAtTime(0.004 * turboLoad, now, 0.05);

      // Continuous Nitro Air-Jet Whoosh layer (warm turbine roar during Nitro / SHOCK)
      const isAirborneNow =
        Boolean(state.isAirborne) && (state.hopHeight || 0.0) > 0.0014 && !state.countdownLocked;
      const airHeightNorm = isAirborneNow
        ? Math.min(1.0, (state.hopHeight || 0.0) / 0.032)
        : 0.0;

      if (engineSynth.nitroWhooshFilter && engineSynth.nitroWhooshGain) {
        const whooshFreq = 340 + 380 * Math.min(1.1, clampedNorm) + 260 * smoothBoostBlend + 120 * smoothShockBlend;
        const whooshGainTarget =
          smoothBoostBlend > 0.02
            ? Math.min(0.28, (0.16 + 0.07 * smoothShockBlend) * smoothBoostBlend)
            : 0.0001;
        engineSynth.nitroWhooshFilter.frequency.setTargetAtTime(whooshFreq, now, 0.045);
        engineSynth.nitroWhooshGain.gain.setTargetAtTime(whooshGainTarget, now, 0.045);
      }

      // Mid-Air Wind Roar: swells into an open-sky wind rush during 9m-14m Mega-Air airtime
      if (engineSynth.airWindFilter && engineSynth.airWindGain) {
        const windFreq = 280 + 480 * Math.min(1.25, clampedNorm) + 260 * airHeightNorm;
        const windGainTarget = isAirborneNow
          ? Math.min(0.36, 0.14 + 0.18 * airHeightNorm + 0.06 * Math.min(1.0, clampedNorm))
          : 0.0001;
        engineSynth.airWindFilter.frequency.setTargetAtTime(windFreq, now, 0.055);
        engineSynth.airWindGain.gain.setTargetAtTime(
          windGainTarget,
          now,
          isAirborneNow ? 0.06 : 0.035
        );
      }

      // Balanced, smooth non-fatiguing engine volume envelope
      const idleVol = state.countdownLocked ? 0.14 : 0.18;
      const driveVol =
        idleVol +
        0.24 * Math.min(1.0, smoothRpmNorm) +
        (throttleActive ? 0.06 : 0.0) +
        0.07 * smoothBoostBlend;
      const airVacuumVolMult = 1.0 - 0.18 * airHeightNorm;
      const finalEngineVol =
        Math.min(0.52, driveVol) * (gearShiftDipTimer > 0 ? 0.68 : 1.0) * airVacuumVolMult;
      engineSynth.masterGain.gain.setTargetAtTime(finalEngineVol, now, timeConst);
    }

    const isAirborneAudio =
      Boolean(state.isAirborne) && (state.hopHeight || 0.0) > 0.0014 && !state.countdownLocked;
    const airCutoffDrop = isAirborneAudio
      ? 1.0 - 0.30 * Math.min(1.0, (state.hopHeight || 0.0) / 0.032)
      : 1.0;

    // Smooth low-pass bus filter keeping engine warm & velvety
    if (engineBusFilter) {
      const targetCutoff =
        Math.max(
          420,
          Math.min(720, 440 + 220 * Math.min(1.0, smoothRpmNorm) + 60 * smoothBoostBlend)
        ) * airCutoffDrop;
      engineBusFilter.frequency.setTargetAtTime(targetCutoff, now, 0.05);
    }
    if (lowShelfFilter) {
      const shelfDb = Math.min(
        5.5,
        userRumbleAmount * (2.4 + 2.0 * Math.min(1.0, smoothRpmNorm) + 0.8 * smoothBoostBlend)
      );
      lowShelfFilter.gain.setTargetAtTime(shelfDb, now, 0.05);
    }

    // 2. REAL RUBBER DRIFT TIRE SCREECH (`poorartistt-...` & `olenchic--110063`)
    //    Loops & crossfades cleanly while drifting; immediately mutes when airborne!
    const isDriftingNow =
      Boolean(state.isDrifting) && rawSpeed > 0.022 && !state.countdownLocked && !isAirborneAudio;
    if (isDriftingNow && !wasDrifting) {
      // Alternate primary/secondary rubber screech feel on each new drift entry
      driftLeadIndex = (driftLeadIndex + 1) % 2;
    }
    wasDrifting = isDriftingNow;

    const driftIntensity = isDriftingNow
      ? Math.min(
          1.0,
          Math.max(
            0.48,
            (Math.abs(state.driftAngle || 0.26) / 0.30) *
              Math.min(1.0, smoothNormSpeed / 0.22)
          )
        )
      : 0.0;

    const driftRate = Math.max(
      0.86,
      Math.min(1.26, 0.90 + 0.24 * Math.min(1.0, clampedNorm) + 0.10 * driftIntensity)
    );

    if (loopNodes.drift1 && loopNodes.drift2) {
      if (isDriftingNow) {
        // Crossfade smoothly between both real drift MP3s based on drift intensity & lead alternation
        const blend = Math.max(0.0, Math.min(1.0, (driftIntensity - 0.35) / 0.65));
        const w1 = driftLeadIndex === 0 ? 0.68 : 0.42 + 0.24 * (1.0 - blend);
        const w2 = driftLeadIndex === 0 ? 0.28 + 0.34 * blend : 0.58;
        const driftMaster = 0.42 + 0.40 * driftIntensity;

        loopNodes.drift1.gain.gain.setTargetAtTime(driftMaster * w1, now, 0.025);
        loopNodes.drift1.src.playbackRate.setTargetAtTime(driftRate, now, 0.04);

        loopNodes.drift2.gain.gain.setTargetAtTime(driftMaster * w2, now, 0.028);
        loopNodes.drift2.src.playbackRate.setTargetAtTime(driftRate * 1.04, now, 0.04);
      } else {
        // Immediately silence drift tires when exiting a drift onto straights or launching airborne
        loopNodes.drift1.gain.gain.setTargetAtTime(0.0001, now, 0.020);
        loopNodes.drift2.gain.gain.setTargetAtTime(0.0001, now, 0.020);
      }
    } else if (loopNodes.drift1) {
      loopNodes.drift1.gain.gain.setTargetAtTime(
        isDriftingNow ? 0.68 * driftIntensity : 0.0001,
        now,
        0.020
      );
      if (isDriftingNow) {
        loopNodes.drift1.src.playbackRate.setTargetAtTime(driftRate, now, 0.04);
      }
    }

    // 3. SUBTLE LEFT/RIGHT CORNERING TIRE SCRUB (silenced while airborne)
    const steerVal =
      typeof state.steerSmooth === 'number'
        ? state.steerSmooth
        : typeof state.steerAngle === 'number'
          ? state.steerAngle * 2.2
          : 0.0;
    const absSteer = Math.min(1.0, Math.abs(steerVal));

    if (loopNodes.turnTire) {
      const cornerLoad =
        !isDriftingNow &&
        !isAirborneAudio &&
        !state.countdownLocked &&
        rawSpeed > 0.048 &&
        absSteer > 0.22
          ? Math.min(1.0, ((absSteer - 0.22) / 0.68) * Math.min(1.0, smoothNormSpeed / 0.55))
          : 0.0;
      const turnVol = cornerLoad > 0.03 ? 0.04 + 0.20 * cornerLoad : 0.0001;
      loopNodes.turnTire.gain.gain.setTargetAtTime(turnVol, now, 0.025);
      loopNodes.turnTire.src.playbackRate.setTargetAtTime(
        0.82 + 0.26 * Math.min(1.0, clampedNorm),
        now,
        0.04
      );
      if (turnPanner && turnPanner.pan) {
        const panTarget = Math.max(-0.45, Math.min(0.45, -steerVal * 0.40));
        turnPanner.pan.setTargetAtTime(panTarget, now, 0.04);
      }
    }

    // 4. OPTIONAL CURB RUMBLE LOOP (silenced while airborne)
    const targetCurbGain =
      !isAirborneAudio && (state.curbRumble || 0) > 0.05
        ? Math.min(0.42, state.curbRumble * 0.42)
        : 0.0001;
    if (loopNodes.curb) {
      loopNodes.curb.gain.gain.setTargetAtTime(targetCurbGain, now, 0.025);
      loopNodes.curb.src.playbackRate.setTargetAtTime(0.88 + 0.30 * clampedNorm, now, 0.04);
    }

    // 5. SUBTLE OVERRUN EXHAUST POPS ON HARD DECELERATION
    const decelFactor = Math.min(1.0, Math.max(0.0, (-smoothAccelRate - 0.14) / 0.55));
    if (userSputterAmount > 0.05 && now >= nextSputterTime) {
      if (decelFactor > 0.30 && smoothNormSpeed > 0.28) {
        fireProceduralExhaustPop(0.65);
        if (oneShotSputters.length > 0) {
          triggerSputterBurst(userSputterAmount * 0.65, 'overrun');
        }
        nextSputterTime = now + (0.75 + 0.90 * Math.random());
      } else {
        nextSputterTime = now + 0.45;
      }
    }

    // Keep streamed BGM & Rain loops smoothly synced
    tickAmbientStreams(dt);

    const { wIdle, wCruise, wFlatout, wBoost } = computeCrispRegimeWeights(
      75.0 + 129.0 * Math.min(1.0, clampedNorm) + 64.0 * smoothBoostBlend
    );
    lastDiag = {
      stemsLoaded,
      normSpeed: Number(smoothNormSpeed.toFixed(2)),
      cruisePlaybackRate: targetThrottleRate,
      weights: {
        idle: Number(wIdle.toFixed(2)),
        cruise: Number(Math.max(wCruise, 0.95).toFixed(2)),
        flatout: Number(wFlatout.toFixed(2)),
        decel: Number(decelFactor.toFixed(2)),
        f1Boost: Number(wBoost.toFixed(2)),
        rumble: Number(userRumbleAmount.toFixed(2)),
        drift: Number(driftIntensity.toFixed(2)),
        curb: Number(targetCurbGain.toFixed(2)),
      },
      sputterCount,
    };
  }

  function stopCarRevPreview() {
    if (!ctx) {
      activeRevPreviewSource = null;
      activeRevPreviewGain = null;
      activeRevFallbackOsc = null;
      return;
    }
    const now = ctx.currentTime;
    if (activeRevPreviewGain) {
      try {
        activeRevPreviewGain.gain.cancelScheduledValues(now);
        activeRevPreviewGain.gain.setValueAtTime(
          Math.max(0.0001, activeRevPreviewGain.gain.value || 0.001),
          now
        );
        activeRevPreviewGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      } catch (_e) {
        // ignore
      }
      activeRevPreviewGain = null;
    }
    if (activeRevPreviewSource) {
      try {
        activeRevPreviewSource.stop(now + 0.035);
      } catch (_e) {
        // ignore
      }
      activeRevPreviewSource = null;
    }
    if (activeRevFallbackOsc) {
      try {
        activeRevFallbackOsc.stop(now + 0.03);
      } catch (_e) {
        // ignore
      }
      activeRevFallbackOsc = null;
    }
  }

  /**
   * Real Car Ignition / Engine Roar (`dragon-studio-car-engine-roaring-376881.mp3`)
   * Played on car selection/preview in the 3D Garage turntable!
   * Cancels any previous rev cleanly before starting a new one.
   */
  function playCarRevPreview(kitId) {
    const nowMs = performance.now();
    if (nowMs - lastRevPreviewMs < 220) return;
    lastRevPreviewMs = nowMs;

    stopCarRevPreview();

    if (kitId) setCarProfile(kitId);
    if (!ensureRunningForPlayback()) return;

    const pitch = Math.max(
      0.86,
      Math.min(1.18, 0.98 * (carProfile.stemPitchMult || 1.0))
    );
    const buffer = decodedBuffers.engineRoar;
    if (buffer && ctx) {
      duckBgm(1500, 0.62);
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.setValueAtTime(pitch, now);

      const gain = ctx.createGain();
      const safeVol = 0.72;
      const playDur = Math.min(1.85, Math.max(0.25, buffer.duration / pitch));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(safeVol, now + 0.02);
      gain.gain.setValueAtTime(safeVol, now + Math.max(0.04, playDur - 0.35));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + playDur);

      src.connect(gain);
      gain.connect(uiBus || sfxBus);
      activeRevPreviewSource = src;
      activeRevPreviewGain = gain;
      src.onended = () => {
        if (activeRevPreviewSource === src) {
          activeRevPreviewSource = null;
          activeRevPreviewGain = null;
        }
      };
      try {
        src.start(now, 0.0);
        src.stop(now + playDur + 0.02);
      } catch (_e) {
        activeRevPreviewSource = null;
        activeRevPreviewGain = null;
      }
      return;
    }

    if (ctx) {
      // Lightweight fallback while MP3 is still finishing initial decode
      duckBgm(750, 0.65);
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(95, now);
      osc.frequency.exponentialRampToValueAtTime(195, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.45);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      osc.connect(g);
      g.connect(uiBus || sfxBus);
      activeRevFallbackOsc = osc;
      activeRevPreviewGain = g;
      osc.onended = () => {
        if (activeRevFallbackOsc === osc) {
          activeRevFallbackOsc = null;
          activeRevPreviewGain = null;
        }
      };
      osc.start(now);
      osc.stop(now + 0.5);
    }
  }

  /**
   * Real Starting Grid Engine Roar (`dragon-studio-car-engine-roaring-376881.mp3`)
   * Fired on the starting grid (3-2-1 countdown & GO! launch).
   */
  function playGridEngineRoar(isLaunch = false) {
    const nowMs = performance.now();
    if (nowMs - lastGridRoarMs < 500) return;
    lastGridRoarMs = nowMs;
    if (!ensureRunningForPlayback()) return;

    const basePitch = 0.96 * (carProfile.stemPitchMult || 1.0);
    playBufferOneShot('engineRoar', {
      volume: isLaunch ? 0.95 : 0.68,
      playbackRate: isLaunch ? Math.min(1.24, basePitch * 1.12) : Math.max(0.84, basePitch * 0.95),
      bus: 'sfx',
      maxDuration: isLaunch ? 2.4 : 1.5,
      fadeOutSec: 0.35,
      duckMs: isLaunch ? 1100 : 700,
      duckFactor: 0.6,
    });
  }

  /**
   * Real High-Speed Car Flyby Whoosh (`moeeza3-fast-car-passing-sound-395038.mp3`
   * & `spinopel-passing-car-393073.mp3`) for Nitro/Shockwave & Close Near-Miss Overtakes!
   */
  function playFlybyWhoosh(opts = {}) {
    const nowMs = performance.now();
    const cooldown = opts.cooldownMs ?? 520;
    if (nowMs - lastFlybyMs < cooldown) return false;
    lastFlybyMs = nowMs;

    if (!ensureRunningForPlayback()) return false;

    const key =
      opts.preferredKey ||
      (passAltIndex++ % 2 === 0 ? 'pass1' : 'pass2');
    const fallbackKey = key === 'pass1' ? 'pass2' : 'pass1';
    const chosenKey = decodedBuffers[key] ? key : fallbackKey;

    const played = playBufferOneShot(chosenKey, {
      volume: opts.volume ?? 0.85,
      playbackRate: opts.playbackRate ?? (0.96 + Math.random() * 0.14),
      bus: 'sfx',
      pan: opts.pan ?? 0.0,
      maxDuration: opts.maxDuration ?? 1.45,
      fadeOutSec: 0.25,
    });
    return Boolean(played);
  }

  /**
   * Plays high-speed Near-Miss overtake flyby whoosh past an AI rival (stereo-panned!).
   */
  function playNearMissWhoosh(panSide = 0.0) {
    const safeSide = typeof panSide === 'number' && Number.isFinite(panSide) ? panSide : 0.0;
    return playFlybyWhoosh({
      volume: 0.82,
      playbackRate: 1.04 + Math.random() * 0.12,
      pan: Math.max(-0.65, Math.min(0.65, safeSide * 0.55)),
      cooldownMs: 580,
      maxDuration: 1.3,
    });
  }

  /**
   * Plays Nitro / Shockwave Boost ignition: real passing-car flyby MP3 + punchy sub-bass surge!
   */
  function playNitroBoost() {
    const nowMs = performance.now();
    if (nowMs - lastNitroMs < 420) return;
    lastNitroMs = nowMs;

    if (!ensureRunningForPlayback()) return;

    playFlybyWhoosh({
      volume: 0.90,
      playbackRate: 1.08 + Math.random() * 0.10,
      cooldownMs: 320,
      maxDuration: 1.5,
    });

    // Subtle deep sub-bass ignition punch underneath the real flyby whoosh
    if (ctx && sfxBus) {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(92, now);
      osc.frequency.exponentialRampToValueAtTime(195, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.52);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.58);
    }
  }

  /**
   * Plays a Soft, Subtle, Low-Volume Arcade Thud/Bump on car/guardrail contact
   * with a 0.6s (600ms) anti-spam cooldown so light scrapes never overpower the music or racing flow.
   */
  function playRailImpact(intensity = 1.0) {
    if (!ensureRunningForPlayback()) return;
    const nowMs = performance.now();
    if (nowMs - lastRailImpactMs < 600) return;
    lastRailImpactMs = nowMs;

    const strength = Math.max(0.25, Math.min(1.0, Number(intensity) || 0.7));
    const now = ctx.currentTime;

    if (ctx && sfxBus) {
      const thudFilter = ctx.createBiquadFilter();
      thudFilter.type = 'lowpass';
      thudFilter.frequency.setValueAtTime(210, now);
      thudFilter.Q.value = 0.7;
      thudFilter.connect(sfxBus);

      const thudOsc = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thudOsc.type = 'sine';
      thudOsc.frequency.setValueAtTime(86, now);
      thudOsc.frequency.exponentialRampToValueAtTime(34, now + 0.11);
      thudGain.gain.setValueAtTime(0.0001, now);
      thudGain.gain.linearRampToValueAtTime(0.11 * strength, now + 0.008);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      thudOsc.connect(thudGain);
      thudGain.connect(thudFilter);
      thudOsc.start(now);
      thudOsc.stop(now + 0.13);

      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(128, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(48, now + 0.08);
      bodyGain.gain.setValueAtTime(0.0001, now);
      bodyGain.gain.linearRampToValueAtTime(0.055 * strength, now + 0.005);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(thudFilter);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.10);
    }
  }

  /**
   * Plays Light Hollow Plastic Cone Knock SFX when smashing through destructible traffic cones (`Cone_*`).
   */
  function playConeKnock() {
    if (!ensureRunningForPlayback()) return;
    const nowMs = performance.now();
    if (nowMs - lastConeKnockMs < 85) return;
    lastConeKnockMs = nowMs;

    const now = ctx.currentTime;
    // Hollow plastic pop (pitch-dropped triangle + resonant woody/plastic knock)
    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'triangle';
    const fStart = 290 + Math.random() * 45;
    osc1.frequency.setValueAtTime(fStart, now);
    osc1.frequency.exponentialRampToValueAtTime(105, now + 0.075);
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(0.28, now + 0.004);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc1.connect(g1);
    g1.connect(sfxBus);
    osc1.start(now);
    osc1.stop(now + 0.09);

    // Secondary plastic tumble bounce 65ms later
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(420 + Math.random() * 60, now + 0.065);
    osc2.frequency.exponentialRampToValueAtTime(180, now + 0.12);
    g2.gain.setValueAtTime(0.0001, now + 0.065);
    g2.gain.linearRampToValueAtTime(0.14, now + 0.070);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc2.connect(g2);
    g2.connect(sfxBus);
    osc2.start(now + 0.065);
    osc2.stop(now + 0.135);
  }

  // Robotic voice announcements disabled, except the requested Game Over voice clip
  function playVictoryVoice() {}
  function playGameOverVoice() {
    if (!ensureRunningForPlayback()) return;
    const nowMs = performance.now();
    if (nowMs - lastGameOverVoiceMs < 1400) return;
    lastGameOverVoiceMs = nowMs;
    playBufferOneShot('gameOver', {
      volume: 1.05,
      bus: 'voice',
      duckMs: 1400,
      duckFactor: 0.32,
      exclusiveVoice: true,
    });
  }
  function playEvilLaugh() {}
  function playUnlockOrStuntVoice() {}

  /**
   * Smoothly controls real Rain Ambience MP3 (`liecio-calming-rain-257596.mp3`) volume (0..1)
   * whenever Drizzle / Rain weather is active during a race.
   */
  function setRainAmbience(intensity = 0.0) {
    const clamped =
      enabled && !userMuted ? Math.max(0.0, Math.min(1.0, Number(intensity) || 0.0)) : 0.0;
    rainTargetVol = clamped > 0.01 ? clamped * 0.42 : 0.0;
    tickAmbientStreams(0.06);
  }

  function fireSingleRealSputterPop(delayS = 0.0, intensity = 1.0, mode = 'overrun') {
    if (!enabled || userMuted || !ctx || ctx.state !== 'running') return;
    if (oneShotSputters.length === 0) return;
    const tPop = ctx.currentTime + delayS;
    const buf =
      oneShotSputters[Math.floor(Math.random() * oneShotSputters.length)];
    if (!buf) return;
    const sliceDur = 0.14 + 0.08 * Math.random();
    const maxOffset = Math.max(0.0, buf.duration - sliceDur - 0.04);
    const offset = Math.random() * maxOffset;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.94 + 0.12 * Math.random();

    const g = ctx.createGain();
    const gPeak = Math.min(0.42, (mode === 'overrun' ? 0.26 : 0.18) * intensity);
    g.gain.setValueAtTime(0.0001, tPop);
    g.gain.linearRampToValueAtTime(gPeak, tPop + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, tPop + sliceDur);

    src.connect(g);
    g.connect(sfxBus);
    src.start(tPop, offset, sliceDur + 0.02);
  }

  function triggerSputterBurst(intensity = 1.0, mode = 'overrun') {
    if (!enabled || userMuted || !ctx) return;
    sputterCount += 1;
    fireSingleRealSputterPop(0.0, intensity, mode);
  }

  function playDriftBoostPop(tier = 1) {
    if (!ensureRunningForPlayback()) return;
    const intensity = tier >= 3 ? 1.15 : tier === 2 ? 0.95 : 0.78;
    fireSingleRealSputterPop(0.0, intensity, 'overrun');
    if (tier >= 2) {
      playFlybyWhoosh({
        volume: 0.56 * intensity,
        playbackRate: 1.15,
        cooldownMs: 420,
        maxDuration: 0.95,
      });
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const fStart = tier >= 3 ? 210 : tier === 2 ? 165 : 135;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fStart * 2.0, now + 0.16);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16 * intensity, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  function playLapChime() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.001, now + idx * 0.07);
      g.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.07 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.35);
      o.connect(g);
      g.connect(sfxBus);
      o.start(now + idx * 0.07);
      o.stop(now + idx * 0.07 + 0.38);
    });
  }

  function playF1CountdownBeep(isGo = false) {
    if (!ensureRunningForPlayback()) return;

    const now = ctx.currentTime;
    const baseFreq = isGo ? 1760.0 : 880.0;
    const dur = isGo ? 0.38 : 0.18;
    const peakGain = isGo ? 0.48 : 0.36;

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = isGo ? 4800 : 2800;
    toneFilter.Q.value = 0.707;
    toneFilter.connect(sfxBus);

    const envGain = ctx.createGain();
    envGain.gain.setValueAtTime(0.0001, now);
    envGain.gain.linearRampToValueAtTime(peakGain, now + 0.006);
    envGain.gain.setValueAtTime(peakGain * 0.88, now + dur * 0.65);
    envGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    envGain.connect(toneFilter);

    const oscMain = ctx.createOscillator();
    oscMain.type = 'sine';
    oscMain.frequency.setValueAtTime(baseFreq, now);
    oscMain.connect(envGain);

    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'triangle';
    oscHarm.frequency.setValueAtTime(baseFreq, now);
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.28;
    oscHarm.connect(harmGain);
    harmGain.connect(envGain);

    oscMain.start(now);
    oscHarm.start(now);
    oscMain.stop(now + dur + 0.02);
    oscHarm.stop(now + dur + 0.02);

    // Pair GO! launch with real roaring supercar engine!
    if (isGo) {
      playGridEngineRoar(true);
    }
  }

  function playLandingThud(intensity = 0.9) {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const strength = Math.max(0.35, Math.min(1.35, intensity));

    // Deep sub-bass touchdown slam (118Hz -> 24Hz)
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.24);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.56 * strength, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.28);

    // Crisp suspension-compression punch (185Hz -> 50Hz triangle thump)
    const punchOsc = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(185, now);
    punchOsc.frequency.exponentialRampToValueAtTime(50, now + 0.11);
    punchGain.gain.setValueAtTime(0.001, now);
    punchGain.gain.linearRampToValueAtTime(0.24 * strength, now + 0.004);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);
    punchOsc.connect(punchGain);
    punchGain.connect(sfxBus);
    punchOsc.start(now);
    punchOsc.stop(now + 0.14);
  }

  function playRaceFinishFanfare() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, start: 0.0, dur: 0.30, gain: 0.12 },
      { freq: 659.25, start: 0.06, dur: 0.32, gain: 0.12 },
      { freq: 783.99, start: 0.12, dur: 0.36, gain: 0.13 },
      { freq: 1046.5, start: 0.20, dur: 0.72, gain: 0.15 },
    ];
    notes.forEach(({ freq, start, dur, gain }) => {
      const t0 = now + start;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(gain, t0 + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      env.connect(sfxBus);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      osc.connect(env);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });
  }

  function playSplashImpact() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(115, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.9);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.45, now + 0.03);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
    subOsc.connect(subGain);
    subGain.connect(sfxBus);
    subOsc.start(now);
    subOsc.stop(now + 1.05);
  }

  function playUiClick(variant = 'click') {
    const nowMs = performance.now();
    if (nowMs - lastUiClickMs < 90) return;
    lastUiClickMs = nowMs;

    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.24, now);
    out.connect(uiBus || sfxBus);

    if (variant === 'equip') {
      const freqs = [440, 587.33, 880];
      freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + i * 0.05);
        g.gain.setValueAtTime(0.001, now + i * 0.05);
        g.gain.linearRampToValueAtTime(0.24, now + i * 0.05 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.05 + 0.16);
        osc.connect(g);
        g.connect(out);
        osc.start(now + i * 0.05);
        osc.stop(now + i * 0.05 + 0.18);
      });
    } else if (variant === 'whoosh') {
      // Crisp, subtle click + soft air sweep for paint/rim/wing swatch browsing
      const clickOsc = ctx.createOscillator();
      const clickG = ctx.createGain();
      clickOsc.type = 'sine';
      clickOsc.frequency.setValueAtTime(520, now);
      clickOsc.frequency.exponentialRampToValueAtTime(360, now + 0.032);
      clickG.gain.setValueAtTime(0.001, now);
      clickG.gain.linearRampToValueAtTime(0.14, now + 0.004);
      clickG.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
      clickOsc.connect(clickG);
      clickG.connect(out);
      clickOsc.start(now);
      clickOsc.stop(now + 0.042);

      const nBuf = getUpgradeNoiseBuffer();
      if (nBuf) {
        const ns = ctx.createBufferSource();
        ns.buffer = nBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(900, now);
        bp.frequency.exponentialRampToValueAtTime(2100, now + 0.09);
        bp.Q.value = 1.8;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.14, now + 0.02);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        ns.connect(bp);
        bp.connect(ng);
        ng.connect(out);
        ns.start(now);
        ns.stop(now + 0.13);
      }
    } else {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.055);
    }
  }

  function playPowerupBoxPickup() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880.0, now + 0.07);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  function playRocketLaunch() {
    const nowMs = performance.now();
    if (nowMs - lastRocketLaunchMs < 650) return;
    lastRocketLaunchMs = nowMs;
    if (!ensureRunningForPlayback()) return;

    playFlybyWhoosh({ volume: 0.65, playbackRate: 1.25, cooldownMs: 400, maxDuration: 0.85 });
  }

  function playExplosion() {
    const nowMs = performance.now();
    if (nowMs - lastExplosionMs < 380) return;
    lastExplosionMs = nowMs;
    if (!ensureRunningForPlayback()) return;

    playBufferOneShot('crash', {
      volume: 1.0,
      playbackRate: 0.84 + Math.random() * 0.12,
      bus: 'sfx',
      maxDuration: 1.45,
      fadeOutSec: 0.20,
    });

    const now = ctx.currentTime;
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(128, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.40);
    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    subOsc.connect(subGain);
    subGain.connect(sfxBus);
    subOsc.start(now);
    subOsc.stop(now + 0.46);
  }

  function playShieldActivate() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const g = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(330, now);
    osc1.frequency.exponentialRampToValueAtTime(520, now + 0.28);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc1.connect(g);
    g.connect(sfxBus);
    osc1.start(now);
    osc1.stop(now + 0.44);
  }

  function playOilSpinout() {
    if (!ensureRunningForPlayback()) return;
    playBufferOneShot('drift2', {
      volume: 0.65,
      playbackRate: 0.95,
      bus: 'sfx',
      maxDuration: 0.75,
      fadeOutSec: 0.18,
    });
  }

  function playEmpBlast() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.36);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.30, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.40);
  }

  function playRouletteTick(pitchFactor = 1.0) {
    const nowMs = performance.now();
    if (nowMs - lastRouletteTickMs < 55) return;
    lastRouletteTickMs = nowMs;
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 520 * Math.max(0.7, Math.min(1.6, pitchFactor));
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.035);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  function playRouletteLock() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    [659.25, 880.0, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      g.gain.setValueAtTime(0.001, now + i * 0.045);
      g.gain.linearRampToValueAtTime(0.18, now + i * 0.045 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.18);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.20);
    });
  }

  function playShieldDeflect() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    [587.33, 880.0, 1318.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.26);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.20 / (idx + 1), now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.30);
    });
  }

  function playIncomingWarningBeep(urgency = 0.5) {
    const nowMs = performance.now();
    const minInterval = 340 - Math.min(1.0, Math.max(0.0, urgency)) * 190;
    if (nowMs - lastWarningBeepMs < minInterval) return;
    lastWarningBeepMs = nowMs;
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const freq = 920 + Math.min(1.0, urgency) * 260;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.setValueAtTime(freq * 0.82, now + 0.045);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.105);
  }

  let upgradeNoiseBuffer = null;
  function getUpgradeNoiseBuffer() {
    if (!ctx) return null;
    if (!upgradeNoiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.5);
      upgradeNoiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = upgradeNoiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2.0 - 1.0;
      }
    }
    return upgradeNoiseBuffer;
  }

  /**
   * 4-Stage Layered Garage Upgrade Purchase Sequence (~1.25s total, < 1.5s):
   * 1. Pneumatic impact wrench (0.00s - 0.22s: 4 rapid metallic air-ratchet bursts)
   * 2. Engine rev (0.18s - 0.76s: aggressive throttle blip)
   * 3. Turbo blow-off whoosh (0.64s - 0.96s: high-pressure wastegate flutter psshh)
   * 4. Short confirmation chime (0.90s - 1.25s: crisp dual-tone harmonic chime)
   */
  function playUpgradePurchaseSequence(kitId) {
    if (kitId) setCarProfile(kitId);
    if (!ensureRunningForPlayback() || !ctx) return;
    const now = ctx.currentTime;
    const targetBus = uiBus || sfxBus || ctx.destination;
    const sharedNoiseBuf = getUpgradeNoiseBuffer();

    // 1. Pneumatic Impact Wrench (4 rapid air-ratchet bursts + low metallic impact thuds)
    for (let i = 0; i < 4; i++) {
      const t0 = now + i * 0.044;
      const thudOsc = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thudOsc.type = 'triangle';
      thudOsc.frequency.setValueAtTime(220 + i * 18, t0);
      thudOsc.frequency.exponentialRampToValueAtTime(68, t0 + 0.032);
      thudGain.gain.setValueAtTime(0.001, t0);
      thudGain.gain.linearRampToValueAtTime(0.22, t0 + 0.003);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.036);
      thudOsc.connect(thudGain);
      thudGain.connect(targetBus);
      thudOsc.start(t0);
      thudOsc.stop(t0 + 0.038);

      if (sharedNoiseBuf) {
        const ratchetBurst = ctx.createBufferSource();
        ratchetBurst.buffer = sharedNoiseBuf;
        const ratchetFilter = ctx.createBiquadFilter();
        ratchetFilter.type = 'bandpass';
        ratchetFilter.frequency.setValueAtTime(2400 + i * 220, t0);
        ratchetFilter.Q.value = 2.6;
        const ratchetGain = ctx.createGain();
        ratchetGain.gain.setValueAtTime(0.001, t0);
        ratchetGain.gain.linearRampToValueAtTime(0.24, t0 + 0.003);
        ratchetGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.035);
        ratchetBurst.connect(ratchetFilter);
        ratchetFilter.connect(ratchetGain);
        ratchetGain.connect(targetBus);
        ratchetBurst.start(t0);
        ratchetBurst.stop(t0 + 0.038);
      }
    }

    // 2. Engine Rev (0.18s - 0.76s: crisp throttle blip + short roar sample slice)
    const revStart = now + 0.18;
    const pitchMult = Math.max(
      0.88,
      Math.min(1.22, 1.04 * (carProfile.stemPitchMult || 1.0))
    );
    playBufferOneShot('engineRoar', {
      volume: 0.65,
      playbackRate: pitchMult,
      bus: 'ui',
      maxDuration: 0.62,
      fadeOutSec: 0.20,
      duckMs: 800,
      duckFactor: 0.55,
    });

    const revOsc1 = ctx.createOscillator();
    const revOsc2 = ctx.createOscillator();
    const revFilter = ctx.createBiquadFilter();
    const revGain = ctx.createGain();
    revOsc1.type = 'sawtooth';
    revOsc2.type = 'triangle';
    revOsc1.frequency.setValueAtTime(92 * pitchMult, revStart);
    revOsc1.frequency.exponentialRampToValueAtTime(265 * pitchMult, revStart + 0.28);
    revOsc1.frequency.exponentialRampToValueAtTime(135 * pitchMult, revStart + 0.56);
    revOsc2.frequency.setValueAtTime(138 * pitchMult, revStart);
    revOsc2.frequency.exponentialRampToValueAtTime(398 * pitchMult, revStart + 0.28);
    revOsc2.frequency.exponentialRampToValueAtTime(202 * pitchMult, revStart + 0.56);
    revFilter.type = 'lowpass';
    revFilter.frequency.setValueAtTime(620, revStart);
    revFilter.frequency.exponentialRampToValueAtTime(1850, revStart + 0.28);
    revFilter.frequency.exponentialRampToValueAtTime(780, revStart + 0.56);
    revGain.gain.setValueAtTime(0.001, revStart);
    revGain.gain.linearRampToValueAtTime(0.16, revStart + 0.06);
    revGain.gain.setValueAtTime(0.16, revStart + 0.28);
    revGain.gain.exponentialRampToValueAtTime(0.0001, revStart + 0.58);
    revOsc1.connect(revFilter);
    revOsc2.connect(revFilter);
    revFilter.connect(revGain);
    revGain.connect(targetBus);
    revOsc1.start(revStart);
    revOsc2.start(revStart);
    revOsc1.stop(revStart + 0.59);
    revOsc2.stop(revStart + 0.59);

    // 3. Turbo Blow-Off Whoosh (0.64s - 0.96s: high-pressure wastegate psshh)
    const bovStart = now + 0.64;
    if (sharedNoiseBuf) {
      const bovNoise = ctx.createBufferSource();
      bovNoise.buffer = sharedNoiseBuf;
      const bovFilter = ctx.createBiquadFilter();
      bovFilter.type = 'bandpass';
      bovFilter.frequency.setValueAtTime(3600, bovStart);
      bovFilter.frequency.exponentialRampToValueAtTime(1150, bovStart + 0.30);
      bovFilter.Q.value = 4.0;
      const bovGain = ctx.createGain();
      bovGain.gain.setValueAtTime(0.001, bovStart);
      bovGain.gain.linearRampToValueAtTime(0.24, bovStart + 0.025);
      bovGain.gain.setValueAtTime(0.14, bovStart + 0.08);
      bovGain.gain.setValueAtTime(0.21, bovStart + 0.12);
      bovGain.gain.setValueAtTime(0.11, bovStart + 0.17);
      bovGain.gain.setValueAtTime(0.16, bovStart + 0.21);
      bovGain.gain.exponentialRampToValueAtTime(0.0001, bovStart + 0.32);
      bovNoise.connect(bovFilter);
      bovFilter.connect(bovGain);
      bovGain.connect(targetBus);
      bovNoise.start(bovStart);
      bovNoise.stop(bovStart + 0.33);
    }

    // 4. Short Confirmation Chime (0.90s - 1.25s: crisp C6 -> G6 dual chime)
    const chimeNotes = [
      { freq: 1046.5, offset: 0.90, dur: 0.22 },
      { freq: 1567.98, offset: 0.97, dur: 0.27 },
    ];
    for (const note of chimeNotes) {
      const cStart = now + note.offset;
      const cOsc = ctx.createOscillator();
      const cGain = ctx.createGain();
      cOsc.type = 'sine';
      cOsc.frequency.setValueAtTime(note.freq, cStart);
      cGain.gain.setValueAtTime(0.001, cStart);
      cGain.gain.linearRampToValueAtTime(0.18, cStart + 0.012);
      cGain.gain.exponentialRampToValueAtTime(0.0001, cStart + note.dur);
      cOsc.connect(cGain);
      cGain.connect(targetBus);
      cOsc.start(cStart);
      cOsc.stop(cStart + note.dur + 0.01);
    }
  }

  /**
   * Dramatic Car Unlock Ceremony Engine Start (~1.5s):
   * 1. Starter motor crank (0.00s - 0.28s: 3 crisp mechanical ignition pulses)
   * 2. Deep engine ignition bark & throttle settle (0.25s - 1.15s)
   * 3. Triumphant showroom unlock chord shimmer (0.68s - 1.45s)
   */
  function playCarUnlockEngineStart(kitId) {
    if (kitId) setCarProfile(kitId);
    if (!ensureRunningForPlayback() || !ctx) return;
    const now = ctx.currentTime;
    const targetBus = uiBus || sfxBus || ctx.destination;
    const sharedNoiseBuf = getUpgradeNoiseBuffer();
    const pitchMult = Math.max(
      0.84,
      Math.min(1.18, 0.96 * (carProfile.stemPitchMult || 1.0))
    );

    // 1. Starter motor crank (3 rhythmic mechanical turns)
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.088;
      const crankOsc = ctx.createOscillator();
      const crankFilter = ctx.createBiquadFilter();
      const crankGain = ctx.createGain();
      crankOsc.type = 'sawtooth';
      crankOsc.frequency.setValueAtTime(102 * pitchMult, t0);
      crankOsc.frequency.linearRampToValueAtTime(132 * pitchMult, t0 + 0.045);
      crankOsc.frequency.linearRampToValueAtTime(92 * pitchMult, t0 + 0.078);
      crankFilter.type = 'bandpass';
      crankFilter.frequency.setValueAtTime(420, t0);
      crankFilter.Q.value = 1.8;
      crankGain.gain.setValueAtTime(0.001, t0);
      crankGain.gain.linearRampToValueAtTime(0.18, t0 + 0.015);
      crankGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
      crankOsc.connect(crankFilter);
      crankFilter.connect(crankGain);
      crankGain.connect(targetBus);
      crankOsc.start(t0);
      crankOsc.stop(t0 + 0.084);
    }

    // 2. Deep Engine Catch + Startup Bark & Idle Settle
    const catchStart = now + 0.25;
    playBufferOneShot('engineRoar', {
      volume: 0.78,
      playbackRate: pitchMult * 0.96,
      bus: 'ui',
      maxDuration: 0.95,
      fadeOutSec: 0.3,
      duckMs: 1100,
      duckFactor: 0.5,
    });

    const subOsc = ctx.createOscillator();
    const growlOsc = ctx.createOscillator();
    const barkFilter = ctx.createBiquadFilter();
    const barkGain = ctx.createGain();
    subOsc.type = 'triangle';
    growlOsc.type = 'sawtooth';
    subOsc.frequency.setValueAtTime(52 * pitchMult, catchStart);
    subOsc.frequency.exponentialRampToValueAtTime(142 * pitchMult, catchStart + 0.24);
    subOsc.frequency.exponentialRampToValueAtTime(76 * pitchMult, catchStart + 0.85);
    growlOsc.frequency.setValueAtTime(104 * pitchMult, catchStart);
    growlOsc.frequency.exponentialRampToValueAtTime(284 * pitchMult, catchStart + 0.24);
    growlOsc.frequency.exponentialRampToValueAtTime(152 * pitchMult, catchStart + 0.85);
    barkFilter.type = 'lowpass';
    barkFilter.frequency.setValueAtTime(480, catchStart);
    barkFilter.frequency.exponentialRampToValueAtTime(1680, catchStart + 0.22);
    barkFilter.frequency.exponentialRampToValueAtTime(560, catchStart + 0.85);
    barkGain.gain.setValueAtTime(0.001, catchStart);
    barkGain.gain.linearRampToValueAtTime(0.24, catchStart + 0.06);
    barkGain.gain.setValueAtTime(0.22, catchStart + 0.26);
    barkGain.gain.exponentialRampToValueAtTime(0.0001, catchStart + 0.9);
    subOsc.connect(barkFilter);
    growlOsc.connect(barkFilter);
    barkFilter.connect(barkGain);
    barkGain.connect(targetBus);
    subOsc.start(catchStart);
    growlOsc.start(catchStart);
    subOsc.stop(catchStart + 0.92);
    growlOsc.stop(catchStart + 0.92);

    // Exhaust ignition pop burst
    if (sharedNoiseBuf) {
      const popSrc = ctx.createBufferSource();
      popSrc.buffer = sharedNoiseBuf;
      const popFilter = ctx.createBiquadFilter();
      popFilter.type = 'lowpass';
      popFilter.frequency.setValueAtTime(920, catchStart);
      popFilter.frequency.exponentialRampToValueAtTime(240, catchStart + 0.14);
      const popGain = ctx.createGain();
      popGain.gain.setValueAtTime(0.001, catchStart);
      popGain.gain.linearRampToValueAtTime(0.26, catchStart + 0.014);
      popGain.gain.exponentialRampToValueAtTime(0.0001, catchStart + 0.16);
      popSrc.connect(popFilter);
      popFilter.connect(popGain);
      popGain.connect(targetBus);
      popSrc.start(catchStart);
      popSrc.stop(catchStart + 0.17);
    }

    // 3. Triumphant Unlock Shimmer Chord (C5 -> E5 -> G5 -> C6)
    const unlockChord = [
      { freq: 523.25, offset: 0.68, dur: 0.42 },
      { freq: 659.25, offset: 0.74, dur: 0.44 },
      { freq: 783.99, offset: 0.80, dur: 0.48 },
      { freq: 1046.5, offset: 0.87, dur: 0.56 },
    ];
    for (const n of unlockChord) {
      const t0 = now + n.offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + n.dur + 0.02);
    }
  }

  /**
   * Synthesized NOS Nitro Bottle Pickup Whoosh + Crystalline Chime
   * (Distinct pitch & harmonic richness for Cyan +1, Gold +2, and Purple Full 4/4 Overdrive).
   */
  function playNitroBottlePickup(variantId = 'cyan') {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;

    // 1. Pressurized NOS pneumatic hiss/whoosh sweep
    const noiseLen = Math.floor(ctx.sampleRate * 0.22);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (noiseLen * 0.45));
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, now);
    bp.frequency.exponentialRampToValueAtTime(3400, now + 0.19);
    bp.Q.value = 1.8;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.24, now + 0.02);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    noiseSrc.connect(bp);
    bp.connect(ng);
    ng.connect(targetBus);
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.22);

    // 2. Ascending crystalline chime notes tailored to bottle tier
    const notes =
      variantId === 'purple'
        ? [587.33, 880.0, 1174.66, 1760.0] // D5 -> A5 -> D6 -> A6 Overdrive chord
        : variantId === 'gold'
          ? [523.25, 783.99, 1318.51] // C5 -> G5 -> E6 Double-charge chime
          : [440.0, 659.25, 987.77]; // A4 -> E5 -> B5 Standard +1 chime

    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = variantId === 'purple' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t0 + 0.22);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(variantId === 'purple' ? 0.22 : 0.17, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + 0.28);
    });
  }

  /**
   * Subtle High-Speed NEAR MISS Audio Ping + Flyby Whoosh (+0.5 Nitro Segment).
   */
  function playNearMissPing(panSide = 0.0) {
    playNearMissWhoosh(panSide);
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;

    const pingNotes = [987.77, 1479.98]; // B5 -> F#6 crisp telemetry ping
    pingNotes.forEach((freq, idx) => {
      const t0 = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.15, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + 0.21);
    });
  }

  function playStuntLandingChime(stuntType = 'flatspin') {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;
    // Barrel roll plays a richer 4-note purple-gold fanfare arpeggio; Flat spin plays a crisp 3-note cyan arpeggio
    const notes =
      stuntType === 'barrel'
        ? [587.33, 739.99, 880.0, 1174.66] // D5 -> F#5 -> A5 -> D6
        : [523.25, 659.25, 1046.5]; // C5 -> E5 -> C6
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.052;
      const osc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      subOsc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      subOsc.frequency.setValueAtTime(freq * 1.5, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(stuntType === 'barrel' ? 0.18 : 0.15, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
      osc.connect(g);
      subOsc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      subOsc.start(t0);
      osc.stop(t0 + 0.28);
      subOsc.stop(t0 + 0.28);
    });
  }

  /**
   * Traffic Mode: Rising-pitch harmonic chime for 3.5s Near-Miss Combo Chain (x2 -> x10).
   */
  function playNearMissChainChime(multiplier = 1) {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;
    const clampedMult = Math.max(1, Math.min(10, Math.round(multiplier || 1)));
    // Subtle clean ascending musical steps across x1..x10 (C5 up to E6)
    const semitoneSteps = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
    const semi = semitoneSteps[Math.min(semitoneSteps.length - 1, clampedMult - 1)];
    const baseFreq = 523.25 * Math.pow(2, semi / 12);

    const partials = [
      { mult: 1.0, type: 'sine', peak: 0.16, dur: 0.22, delay: 0.0 },
      { mult: 1.5, type: 'triangle', peak: 0.085, dur: 0.19, delay: 0.018 },
      { mult: 2.0, type: 'sine', peak: 0.06, dur: 0.16, delay: 0.032 },
    ];
    for (const p of partials) {
      const t0 = now + p.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(baseFreq * p.mult, t0);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * p.mult * 1.015, t0 + p.dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(p.peak, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + p.dur + 0.02);
    }
  }

  /**
   * Traffic Mode: Clean banking confirmation chime when the 3.5s combo chain banks.
   */
  function playComboBankChime(multiplier = 2) {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;
    const pitchBoost = 1 + Math.min(0.24, Math.max(0, (multiplier - 2) * 0.025));
    const notes = [523.25 * pitchBoost, 783.99 * pitchBoost];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  /**
   * Traffic Mode: Instant, loud dual-tone automotive horn (~420 Hz + 528 Hz sawtooth/triangle blend).
   * Fires at 0ms latency when AudioContext is running, and safely resumes first if mobile suspended it.
   */
  function playCarHorn() {
    if (userMuted) return;
    if (!enabled) enabled = true;
    initAudio();
    if (!ctx) return;

    const emitHorn = () => {
      if (!ctx || userMuted) return;
      const now = ctx.currentTime;
      if (masterGain) {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(Math.max(masterVolume, 0.90), now);
      }
      if (sfxBus) {
        sfxBus.gain.cancelScheduledValues(now);
        sfxBus.gain.setValueAtTime(Math.max(1.0, engineRaceSfxScalar), now);
      }

      const targetBus = sfxBus || masterGain || ctx.destination;

      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.setValueAtTime(1060, now);
      hornFilter.Q.value = 0.68;

      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.setValueAtTime(1750, now);
      presence.gain.setValueAtTime(7.0, now);
      presence.Q.value = 1.0;

      const hornMaster = ctx.createGain();
      hornMaster.gain.setValueAtTime(0.0001, now);
      hornMaster.gain.linearRampToValueAtTime(1.0, now + 0.005);
      hornMaster.gain.setValueAtTime(0.95, now + 0.19);
      hornMaster.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

      hornFilter.connect(presence);
      presence.connect(hornMaster);
      hornMaster.connect(targetBus);

      // Crisp dual-tone automotive horn (440 Hz + 554.37 Hz) audible cleanly on all speakers
      const tones = [440.0, 554.37];
      for (let i = 0; i < tones.length; i++) {
        const freq = tones[i];

        const sawOsc = ctx.createOscillator();
        const sawGain = ctx.createGain();
        sawOsc.type = 'sawtooth';
        sawOsc.frequency.setValueAtTime(freq, now);
        sawGain.gain.setValueAtTime(0.72, now);
        sawOsc.connect(sawGain);
        sawGain.connect(hornFilter);
        sawOsc.start(now);
        sawOsc.stop(now + 0.26);

        const triOsc = ctx.createOscillator();
        const triGain = ctx.createGain();
        triOsc.type = 'triangle';
        triOsc.frequency.setValueAtTime(freq, now);
        triGain.gain.setValueAtTime(0.48, now);
        triOsc.connect(triGain);
        triGain.connect(hornMaster);
        triOsc.start(now);
        triOsc.stop(now + 0.26);
      }
    };

    if (ctx.state === 'running') {
      playSilentUnlockBuffer();
      emitHorn();
    } else {
      ctx
        .resume()
        .then(() => {
          playSilentUnlockBuffer();
          emitHorn();
        })
        .catch(() => {});
    }
  }

  /**
   * Traffic Mode: Visceral high-speed crash — crystalline glass shatter + heavy metal crunch + sub thump.
   */
  function playGlassShatterCrash() {
    if (userMuted) return;
    initAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;

    // 1. Deep sub-bass impact thump
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(136, now);
    subOsc.frequency.exponentialRampToValueAtTime(26, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.66, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
    subOsc.connect(subGain);
    subGain.connect(targetBus);
    subOsc.start(now);
    subOsc.stop(now + 0.50);

    // 2. Heavy metal crunch & chassis crumple burst
    const crunchLen = Math.floor(ctx.sampleRate * 0.58);
    const crunchBuf = ctx.createBuffer(1, crunchLen, ctx.sampleRate);
    const cData = crunchBuf.getChannelData(0);
    for (let i = 0; i < crunchLen; i++) {
      const env = Math.exp(-i / (crunchLen * 0.36));
      cData[i] = (Math.random() * 2 - 1) * env;
    }
    const crunchSrc = ctx.createBufferSource();
    crunchSrc.buffer = crunchBuf;
    const crunchBp = ctx.createBiquadFilter();
    crunchBp.type = 'bandpass';
    crunchBp.frequency.setValueAtTime(560, now);
    crunchBp.frequency.exponentialRampToValueAtTime(130, now + 0.52);
    crunchBp.Q.value = 0.85;
    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(0.001, now);
    crunchGain.gain.linearRampToValueAtTime(0.62, now + 0.006);
    crunchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
    crunchSrc.connect(crunchBp);
    crunchBp.connect(crunchGain);
    crunchGain.connect(targetBus);
    crunchSrc.start(now);
    crunchSrc.stop(now + 0.58);

    // 3. Crystalline glass shatter spray + 16 staggered sparkling shard tinks across slow-mo beat
    const glassLen = Math.floor(ctx.sampleRate * 0.72);
    const glassBuf = ctx.createBuffer(1, glassLen, ctx.sampleRate);
    const gData = glassBuf.getChannelData(0);
    for (let i = 0; i < glassLen; i++) {
      const env = Math.exp(-i / (glassLen * 0.34));
      gData[i] = (Math.random() * 2 - 1) * env;
    }
    const glassSrc = ctx.createBufferSource();
    glassSrc.buffer = glassBuf;
    const glassHp = ctx.createBiquadFilter();
    glassHp.type = 'highpass';
    glassHp.frequency.setValueAtTime(3200, now);
    const glassGain = ctx.createGain();
    glassGain.gain.setValueAtTime(0.001, now);
    glassGain.gain.linearRampToValueAtTime(0.46, now + 0.008);
    glassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.70);
    glassSrc.connect(glassHp);
    glassHp.connect(glassGain);
    glassGain.connect(targetBus);
    glassSrc.start(now);
    glassSrc.stop(now + 0.72);

    const shardFreqs = [
      2780, 3420, 4190, 4860, 5610, 6240, 3110, 4520,
      5940, 6920, 3870, 5120, 6480, 3690, 4740, 5820,
    ];
    for (let i = 0; i < shardFreqs.length; i++) {
      const t0 = now + 0.01 + i * 0.036 + (i % 3) * 0.011;
      const dur = 0.065 + (i % 4) * 0.026;
      const osc = ctx.createOscillator();
      const sg = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(shardFreqs[i], t0);
      osc.frequency.exponentialRampToValueAtTime(shardFreqs[i] * 0.86, t0 + dur);
      sg.gain.setValueAtTime(0.0001, t0);
      sg.gain.linearRampToValueAtTime(0.13 * (1 - i * 0.035), t0 + 0.003);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(sg);
      sg.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.015);
    }
  }

  /**
   * Traffic Mode: Subtle ascending crystalline shimmer when crossing the painted Best Distance line.
   */
  function playBestLineChime() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;
    const notes = [659.25, 880.0, 1318.51];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.30);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + 0.32);
    });
  }

  /**
   * Traffic Mode: Crisp ascending chordal chime when crossing a 1.0 KM Milestone Gate (+4.0s Fuel).
   */
  function playMilestoneGateChime() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;
    const notes = [587.33, 880.0, 1174.66, 1760.0];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.048;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(idx === 3 ? 0.16 : 0.13, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  /**
   * Traffic Mode: Crisp upward emerald fuel-charge audio blip on high-speed near-miss refill.
   */
  function playFuelRefillBlip() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.085);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(g);
    g.connect(targetBus);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /**
   * Traffic Mode: Subtle crisp low-fuel warning tick (< 3.0s remaining).
   */
  function playLowFuelTick() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.055);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(g);
    g.connect(targetBus);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /**
   * Traffic Mode: Smooth 1.0s engine cough/sputter down to a halt when Fuel hits 0.0s.
   */
  function playEngineStallSputter() {
    if (!ensureRunningForPlayback()) return;
    const now = ctx.currentTime;
    const targetBus = sfxBus || ctx.destination;

    // 4 staggered dying exhaust coughs descending in pitch over ~0.9s
    const coughTimes = [0.0, 0.21, 0.44, 0.68];
    const startFreqs = [132, 108, 84, 62];
    for (let i = 0; i < coughTimes.length; i++) {
      const t0 = now + coughTimes[i];
      const dur = 0.16 + i * 0.025;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(startFreqs[i], t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, startFreqs[i] * 0.48), t0 + dur);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340 - i * 45, t0);
      lp.Q.value = 1.2;

      const peak = 0.28 * (1.0 - i * 0.16);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(lp);
      lp.connect(g);
      g.connect(targetBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
  }

  let activeRevealGainNode = null;
  let activeRevealOscs = [];

  function stopCinematicRevealAudio() {
    if (!ctx) {
      activeRevealGainNode = null;
      activeRevealOscs = [];
      return;
    }
    const now = ctx.currentTime;
    try {
      if (activeRevealGainNode) {
        activeRevealGainNode.gain.cancelScheduledValues(now);
        activeRevealGainNode.gain.setValueAtTime(
          Math.max(0.0001, activeRevealGainNode.gain.value || 0.001),
          now
        );
        activeRevealGainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      }
      for (const n of activeRevealOscs) {
        try {
          n.stop(now + 0.06);
        } catch {}
      }
    } catch {}
    activeRevealGainNode = null;
    activeRevealOscs = [];
  }

  /**
   * Layered Web Audio sequence for Tier B cinematic buy/unlock/upgrade reveals (~3.1s):
   * Distinct part-specific sound design for Tyres, Engine, Turbo, Nitro, Paint, Wing & Car Unlock.
   * Gracefully silent if muted or AudioContext locked.
   */
  function playCinematicRevealSequence(partType = 'upgrade', kitId) {
    if (kitId) setCarProfile(kitId);
    if (!enabled || userMuted) return;
    if (!ctx || ctx.state !== 'running') {
      if (!ensureRunningForPlayback() || !ctx || ctx.state !== 'running') return;
    }
    // Never collide an engine rev with the reveal sweep, and duck BGM ~40% during reveal SFX
    stopCarRevPreview();
    stopCinematicRevealAudio();
    duckBgm(3200, 0.60);

    const now = ctx.currentTime;
    const masterOut = ctx.createGain();
    masterOut.gain.setValueAtTime(0.95, now);
    masterOut.connect(uiBus || sfxBus || ctx.destination);
    activeRevealGainNode = masterOut;
    const trackedNodes = [];
    activeRevealOscs = trackedNodes;

    const sharedNoiseBuf = getUpgradeNoiseBuffer();
    const isTyre = partType === 'tyres' || partType === 'rims' || partType === 'calipers';
    const isEngine = partType === 'engine';
    const isTurbo = partType === 'turbo';
    const isNitro = partType === 'nitro';
    const isHeavy = isEngine || isTurbo || isNitro || partType === 'upgrade' || partType === 'unlock';
    const pitchMult = Math.max(
      0.86,
      Math.min(1.18, (carProfile.stemPitchMult || 1.0))
    );

    // 1. Sub-bass drop + cinematic dimming whoosh (0.00s -> 0.78s)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isHeavy ? 116 : 96, now);
    subOsc.frequency.exponentialRampToValueAtTime(32, now + 0.68);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(isHeavy ? 0.34 : 0.24, now + 0.045);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);
    subOsc.connect(subGain);
    subGain.connect(masterOut);
    subOsc.start(now);
    subOsc.stop(now + 0.80);
    trackedNodes.push(subOsc);

    if (sharedNoiseBuf) {
      const whooshSrc = ctx.createBufferSource();
      whooshSrc.buffer = sharedNoiseBuf;
      const whooshLp = ctx.createBiquadFilter();
      whooshLp.type = 'bandpass';
      whooshLp.frequency.setValueAtTime(220, now);
      whooshLp.frequency.exponentialRampToValueAtTime(660, now + 0.22);
      whooshLp.frequency.exponentialRampToValueAtTime(140, now + 0.68);
      whooshLp.Q.value = 1.6;
      const whooshGain = ctx.createGain();
      whooshGain.gain.setValueAtTime(0.0001, now);
      whooshGain.gain.linearRampToValueAtTime(0.14, now + 0.14);
      whooshGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      whooshSrc.connect(whooshLp);
      whooshLp.connect(whooshGain);
      whooshGain.connect(masterOut);
      whooshSrc.start(now);
      whooshSrc.stop(now + 0.75);
      trackedNodes.push(whooshSrc);
    }

    // 2. Part-specific centerpiece SFX (0.48s -> 2.15s)
    if (isTyre) {
      // Double air-wrench ratchet bursts + crisp metallic lug-nut chime
      const burstOffsets = [0.46, 0.92, 1.38];
      for (const offset of burstOffsets) {
        const t0 = now + offset;
        const wrenchOsc = ctx.createOscillator();
        const wrenchGain = ctx.createGain();
        wrenchOsc.type = 'sawtooth';
        wrenchOsc.frequency.setValueAtTime(185, t0);
        wrenchOsc.frequency.linearRampToValueAtTime(295, t0 + 0.18);
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'square';
        lfo.frequency.setValueAtTime(42, t0);
        lfoGain.gain.setValueAtTime(0.06, t0);
        lfo.connect(lfoGain);
        wrenchGain.gain.setValueAtTime(0.0001, t0);
        wrenchGain.gain.linearRampToValueAtTime(0.10, t0 + 0.02);
        wrenchGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.21);
        lfoGain.connect(wrenchGain.gain);
        wrenchOsc.connect(wrenchGain);
        wrenchGain.connect(masterOut);
        wrenchOsc.start(t0);
        lfo.start(t0);
        wrenchOsc.stop(t0 + 0.23);
        lfo.stop(t0 + 0.23);
        trackedNodes.push(wrenchOsc, lfo);
      }
    } else if (isEngine) {
      // Punchy engine rev blip with warm harmonic growl
      const revStart = now + 0.62;
      const revOsc = ctx.createOscillator();
      const revSub = ctx.createOscillator();
      const revLp = ctx.createBiquadFilter();
      const revGain = ctx.createGain();
      revOsc.type = 'sawtooth';
      revSub.type = 'triangle';
      revOsc.frequency.setValueAtTime(92 * pitchMult, revStart);
      revOsc.frequency.exponentialRampToValueAtTime(340 * pitchMult, revStart + 0.42);
      revOsc.frequency.exponentialRampToValueAtTime(155 * pitchMult, revStart + 0.92);
      revOsc.frequency.exponentialRampToValueAtTime(290 * pitchMult, revStart + 1.18);
      revOsc.frequency.exponentialRampToValueAtTime(108 * pitchMult, revStart + 1.56);
      revSub.frequency.setValueAtTime(46 * pitchMult, revStart);
      revSub.frequency.exponentialRampToValueAtTime(170 * pitchMult, revStart + 0.42);
      revSub.frequency.exponentialRampToValueAtTime(54 * pitchMult, revStart + 1.56);
      revLp.type = 'lowpass';
      revLp.frequency.setValueAtTime(420, revStart);
      revLp.frequency.exponentialRampToValueAtTime(2200, revStart + 0.42);
      revLp.frequency.exponentialRampToValueAtTime(600, revStart + 1.56);
      revGain.gain.setValueAtTime(0.0001, revStart);
      revGain.gain.linearRampToValueAtTime(0.22, revStart + 0.08);
      revGain.gain.setValueAtTime(0.18, revStart + 1.15);
      revGain.gain.exponentialRampToValueAtTime(0.0001, revStart + 1.62);
      revOsc.connect(revLp);
      revSub.connect(revLp);
      revLp.connect(revGain);
      revGain.connect(masterOut);
      revOsc.start(revStart);
      revSub.start(revStart);
      revOsc.stop(revStart + 1.66);
      revSub.stop(revStart + 1.66);
      trackedNodes.push(revOsc, revSub);
    } else if (isTurbo) {
      // Rising turbine spool whistle + sharp BOV flutter hiss
      const spStart = now + 0.50;
      const whOsc = ctx.createOscillator();
      const whGain = ctx.createGain();
      whOsc.type = 'sine';
      whOsc.frequency.setValueAtTime(1150, spStart);
      whOsc.frequency.exponentialRampToValueAtTime(3850, spStart + 0.88);
      whOsc.frequency.exponentialRampToValueAtTime(1900, spStart + 1.25);
      whGain.gain.setValueAtTime(0.0001, spStart);
      whGain.gain.linearRampToValueAtTime(0.085, spStart + 0.35);
      whGain.gain.setValueAtTime(0.095, spStart + 0.86);
      whGain.gain.exponentialRampToValueAtTime(0.0001, spStart + 1.28);
      whOsc.connect(whGain);
      whGain.connect(masterOut);
      whOsc.start(spStart);
      whOsc.stop(spStart + 1.32);
      trackedNodes.push(whOsc);

      if (sharedNoiseBuf) {
        const bovStart = now + 1.36;
        const bovSrc = ctx.createBufferSource();
        bovSrc.buffer = sharedNoiseBuf;
        const bovBp = ctx.createBiquadFilter();
        bovBp.type = 'bandpass';
        bovBp.frequency.setValueAtTime(2800, bovStart);
        bovBp.frequency.exponentialRampToValueAtTime(1250, bovStart + 0.42);
        bovBp.Q.value = 3.2;
        const bovGain = ctx.createGain();
        bovGain.gain.setValueAtTime(0.0001, bovStart);
        bovGain.gain.linearRampToValueAtTime(0.20, bovStart + 0.025);
        bovGain.gain.exponentialRampToValueAtTime(0.11, bovStart + 0.14);
        bovGain.gain.linearRampToValueAtTime(0.14, bovStart + 0.21);
        bovGain.gain.exponentialRampToValueAtTime(0.0001, bovStart + 0.46);
        bovSrc.connect(bovBp);
        bovBp.connect(bovGain);
        bovGain.connect(masterOut);
        bovSrc.start(bovStart);
        bovSrc.stop(bovStart + 0.48);
        trackedNodes.push(bovSrc);
      }
    } else if (isNitro) {
      // Pressurized nitro tank purge hiss + booming ignition whoosh
      if (sharedNoiseBuf) {
        const nStart = now + 0.72;
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = sharedNoiseBuf;
        const nHp = ctx.createBiquadFilter();
        nHp.type = 'bandpass';
        nHp.frequency.setValueAtTime(3200, nStart);
        nHp.frequency.exponentialRampToValueAtTime(520, nStart + 0.22);
        nHp.frequency.exponentialRampToValueAtTime(1650, nStart + 0.56);
        nHp.frequency.exponentialRampToValueAtTime(380, nStart + 1.38);
        nHp.Q.value = 1.2;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, nStart);
        nGain.gain.linearRampToValueAtTime(0.28, nStart + 0.16);
        nGain.gain.setValueAtTime(0.22, nStart + 0.92);
        nGain.gain.exponentialRampToValueAtTime(0.0001, nStart + 1.44);
        nSrc.connect(nHp);
        nHp.connect(nGain);
        nGain.connect(masterOut);
        nSrc.start(nStart);
        nSrc.stop(nStart + 1.48);
        trackedNodes.push(nSrc);
      }
      const boomStart = now + 0.84;
      const boomOsc = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boomOsc.type = 'triangle';
      boomOsc.frequency.setValueAtTime(140, boomStart);
      boomOsc.frequency.exponentialRampToValueAtTime(42, boomStart + 0.95);
      boomGain.gain.setValueAtTime(0.0001, boomStart);
      boomGain.gain.linearRampToValueAtTime(0.32, boomStart + 0.04);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, boomStart + 1.05);
      boomOsc.connect(boomGain);
      boomGain.connect(masterOut);
      boomOsc.start(boomStart);
      boomOsc.stop(boomStart + 1.08);
      trackedNodes.push(boomOsc);
    } else {
      // Smooth high-tech energy sweep matching ground pulse + emissive sheen
      const sweepStart = now + 0.50;
      const sweepDur = 1.42;
      const humOsc1 = ctx.createOscillator();
      const humOsc2 = ctx.createOscillator();
      const humFilter = ctx.createBiquadFilter();
      const humGain = ctx.createGain();
      humOsc1.type = 'triangle';
      humOsc2.type = 'sine';
      humOsc1.frequency.setValueAtTime(185, sweepStart);
      humOsc1.frequency.exponentialRampToValueAtTime(520, sweepStart + sweepDur * 0.55);
      humOsc1.frequency.exponentialRampToValueAtTime(340, sweepStart + sweepDur);
      humOsc2.frequency.setValueAtTime(370, sweepStart);
      humOsc2.frequency.exponentialRampToValueAtTime(1040, sweepStart + sweepDur * 0.55);
      humOsc2.frequency.exponentialRampToValueAtTime(680, sweepStart + sweepDur);
      humFilter.type = 'bandpass';
      humFilter.frequency.setValueAtTime(420, sweepStart);
      humFilter.frequency.exponentialRampToValueAtTime(1450, sweepStart + sweepDur * 0.6);
      humFilter.frequency.exponentialRampToValueAtTime(680, sweepStart + sweepDur);
      humFilter.Q.value = 2.0;
      humGain.gain.setValueAtTime(0.0001, sweepStart);
      humGain.gain.linearRampToValueAtTime(0.095, sweepStart + 0.28);
      humGain.gain.setValueAtTime(0.095, sweepStart + sweepDur * 0.62);
      humGain.gain.exponentialRampToValueAtTime(0.0001, sweepStart + sweepDur);
      humOsc1.connect(humFilter);
      humOsc2.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(masterOut);
      humOsc1.start(sweepStart);
      humOsc2.start(sweepStart);
      humOsc1.stop(sweepStart + sweepDur + 0.03);
      humOsc2.stop(sweepStart + sweepDur + 0.03);
      trackedNodes.push(humOsc1, humOsc2);
    }

    // 3. Crisp metallic unlock / grip chime (1.82s -> 2.72s)
    const chimeStart = now + 1.82;
    const chimeNotes = isTyre
      ? [
          { freq: 1046.5, offset: 0.0, dur: 0.50, amp: 0.13 },
          { freq: 1567.98, offset: 0.07, dur: 0.60, amp: 0.14 },
        ]
      : isHeavy
        ? [
            { freq: 880.0, offset: 0.0, dur: 0.62, amp: 0.14 },
            { freq: 1318.5, offset: 0.07, dur: 0.68, amp: 0.13 },
            { freq: 1760.0, offset: 0.14, dur: 0.78, amp: 0.15 },
          ]
        : [
            { freq: 987.77, offset: 0.0, dur: 0.52, amp: 0.12 },
            { freq: 1479.98, offset: 0.08, dur: 0.60, amp: 0.13 },
          ];
    for (const note of chimeNotes) {
      const t0 = chimeStart + note.offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(note.amp, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur);
      osc.connect(g);
      g.connect(masterOut);
      osc.start(t0);
      osc.stop(t0 + note.dur + 0.02);
      trackedNodes.push(osc);
    }

    // 4. Tail exhaust blip for non-engine/non-nitro reveals so every upgrade still feels muscular
    if (!isEngine && !isNitro) {
      const revStart = now + 1.92;
      const revAmp = isHeavy ? 0.13 : 0.06;
      const revOsc = ctx.createOscillator();
      const revLp = ctx.createBiquadFilter();
      const revGain = ctx.createGain();
      revOsc.type = 'sawtooth';
      revOsc.frequency.setValueAtTime(86 * pitchMult, revStart);
      revOsc.frequency.exponentialRampToValueAtTime((isHeavy ? 245 : 190) * pitchMult, revStart + 0.24);
      revOsc.frequency.exponentialRampToValueAtTime(112 * pitchMult, revStart + 0.56);
      revLp.type = 'lowpass';
      revLp.frequency.setValueAtTime(480, revStart);
      revLp.frequency.exponentialRampToValueAtTime(isHeavy ? 1450 : 940, revStart + 0.24);
      revLp.frequency.exponentialRampToValueAtTime(520, revStart + 0.56);
      revGain.gain.setValueAtTime(0.0001, revStart);
      revGain.gain.linearRampToValueAtTime(revAmp, revStart + 0.06);
      revGain.gain.exponentialRampToValueAtTime(0.0001, revStart + 0.58);
      revOsc.connect(revLp);
      revLp.connect(revGain);
      revGain.connect(masterOut);
      revOsc.start(revStart);
      revOsc.stop(revStart + 0.60);
      trackedNodes.push(revOsc);
    }
  }

  return {
    preload,
    unlock,
    toggle,
    setEnabled,
    setScreenContext,
    setCarProfile,
    playCarRevPreview,
    stopCarRevPreview,
    duckBgm,
    playUpgradePurchaseSequence,
    playCarUnlockEngineStart,
    playCinematicRevealSequence,
    stopCinematicRevealAudio,
    playGridEngineRoar,
    playFlybyWhoosh,
    playNearMissWhoosh,
    playNearMissPing,
    playNearMissChainChime,
    playComboBankChime,
    playCarHorn,
    playGlassShatterCrash,
    playBestLineChime,
    playMilestoneGateChime,
    playFuelRefillBlip,
    playLowFuelTick,
    playEngineStallSputter,
    playNitroBottlePickup,
    playStuntLandingChime,
    playVictoryVoice,
    playGameOverVoice,
    playEvilLaugh,
    playUnlockOrStuntVoice,
    playDriftBoostPop,
    stopEngine,
    update,
    playLapChime,
    playRaceFinishFanfare,
    playRailImpact,
    playConeKnock,
    playLandingThud,
    setRainAmbience,
    playF1CountdownBeep,
    playSplashImpact,
    playUiClick,
    playNitroBoost,
    playPowerupBoxPickup,
    playRocketLaunch,
    playExplosion,
    playShieldActivate,
    playShieldDeflect,
    playOilSpinout,
    playEmpBlast,
    playRouletteTick,
    playRouletteLock,
    playIncomingWarningBeep,
    triggerSputterBurst,
    setVolumes({ engineRaceSfx, uiGarageSfx } = {}) {
      if (typeof engineRaceSfx === 'number' && Number.isFinite(engineRaceSfx)) {
        engineRaceSfxScalar = Math.max(0.0, Math.min(1.0, engineRaceSfx));
        if (ctx) {
          const nowT = ctx.currentTime;
          if (sfxBus) sfxBus.gain.setTargetAtTime(1.0 * engineRaceSfxScalar, nowT, 0.03);
          if (voiceBus) voiceBus.gain.setTargetAtTime(1.15 * engineRaceSfxScalar, nowT, 0.03);
          if (engineBus) engineBus.gain.setTargetAtTime(1.25 * engineRaceSfxScalar, nowT, 0.03);
        }
        tickAmbientStreams(0.08);
      }
      if (typeof uiGarageSfx === 'number' && Number.isFinite(uiGarageSfx)) {
        uiGarageSfxScalar = Math.max(0.0, Math.min(1.0, uiGarageSfx));
        if (ctx && uiBus) {
          uiBus.gain.setTargetAtTime(uiGarageSfxScalar, ctx.currentTime, 0.03);
        }
      }
    },
    setRumbleAmount: (v) => {
      userRumbleAmount = Math.max(0.0, Math.min(2.5, Number(v)));
    },
    setSputterAmount: (v) => {
      userSputterAmount = Math.max(0.0, Math.min(2.5, Number(v)));
    },
    isEnabled: () => enabled && !userMuted,
    isRunning: () => Boolean(ctx && ctx.state === 'running'),
    getDiagnostics: () => lastDiag,
  };
}

// Export alias matching `src/audio/WebAudioSynth.js` signature for 1-line drop-in replacement
export const createWebAudioSynth = createDeskRacerHybridAudio;
