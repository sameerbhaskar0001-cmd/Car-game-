/**
 * CHASE MASTER — Per-Car SHUTO Engine + Drift + Brake Audio for GLACIER PASS
 *
 * Combines:
 *  1. `createShutoAudioEngine()` (`src/audio/ShutoAudioEngine.js`) for that iconic
 *     deep SHUTO turbo/exhaust punch (AudioWorklet + Android ScriptProcessor fallback).
 *  2. A distinct per-car Web Audio voice layer driven by `getCarAudioProfile(carKey)`
 *     (`src/audio/CarAudioProfiles.js`) so EVERY car sounds unique — different cylinder
 *     base pitch, redline, gear count, turbo whine, BOV flutter on shifts, custom tire
 *     compound drift squeal, and crisp brake/ABS pad hiss!
 */
import { createShutoAudioEngine } from '../audio/ShutoAudioEngine.js';
import { getCarAudioProfile } from '../audio/CarAudioProfiles.js';
import { clamp } from './glacierRoute.js';

const STRADA_VOICE_PROFILES = {
  0: {
    // Corsa 6S — snappy flat-6 / I6 sport coupe
    label: 'Corsa 6S Sport I6',
    baseHz: 68,
    redlineMult: 3.1,
    gears: 6,
    primaryWave: 'sawtooth',
    harmRatio: 1.5,
    thirdRatio: 2.5,
    primaryGain: 0.25,
    harmGain: 0.17,
    thirdGain: 0.08,
    subGain: 0.18,
    filterLow: 420,
    filterHigh: 3100,
    exhaustQ: 2.8,
    turboStartHz: 1100,
    turboPeakHz: 3200,
    turboGain: 0.042,
    bovFlutter: true,
    driftFreq1: 1520,
    driftFreq2Ratio: 1.5,
    driftQ: 7.2,
    driftLfoRate: 19,
    driftLfoDepth: 160,
    driftScrubFreq: 520,
    driftScrubGain: 0.26,
    driftVolume: 0.36,
  },
  1: {
    // Falco R — screaming mid-engine V8
    label: 'Falco R Exotic V8',
    baseHz: 78,
    redlineMult: 3.25,
    gears: 6,
    primaryWave: 'sawtooth',
    harmRatio: 1.5,
    thirdRatio: 3.0,
    primaryGain: 0.26,
    harmGain: 0.21,
    thirdGain: 0.12,
    subGain: 0.16,
    filterLow: 520,
    filterHigh: 3900,
    exhaustQ: 3.1,
    turboStartHz: 0,
    turboPeakHz: 0,
    turboGain: 0,
    bovFlutter: false,
    driftFreq1: 1740,
    driftFreq2Ratio: 1.56,
    driftQ: 8.4,
    driftLfoRate: 22,
    driftLfoDepth: 195,
    driftScrubFreq: 600,
    driftScrubGain: 0.22,
    driftVolume: 0.38,
  },
  2: {
    // Strale 82 — raw classic wedge V12
    label: 'Strale 82 Classic V12',
    baseHz: 54,
    redlineMult: 2.9,
    gears: 5,
    primaryWave: 'sawtooth',
    harmRatio: 1.25,
    thirdRatio: 2.0,
    primaryGain: 0.29,
    harmGain: 0.22,
    thirdGain: 0.11,
    subGain: 0.28,
    filterLow: 310,
    filterHigh: 2450,
    exhaustQ: 3.3,
    turboStartHz: 850,
    turboPeakHz: 2600,
    turboGain: 0.038,
    bovFlutter: false,
    driftFreq1: 1180,
    driftFreq2Ratio: 1.44,
    driftQ: 5.8,
    driftLfoRate: 15.5,
    driftLfoDepth: 145,
    driftScrubFreq: 430,
    driftScrubGain: 0.32,
    driftVolume: 0.37,
  },
};

export function createGlacierCarAudio(carEntry, initialMuted = false, initialSfx = 0.85) {
  const profile = carEntry?.isGlb
    ? getCarAudioProfile(carEntry.key)
    : (STRADA_VOICE_PROFILES[carEntry?.baseId] || getCarAudioProfile('scion_gt'));

  const shuto = createShutoAudioEngine();
  shuto.setCarVoice(carEntry?.key || 'scion_gt');

  let ac = null;
  let master = null;
  let voiceGain = null;
  let osc1 = null;
  let osc2 = null;
  let subOsc = null;
  let turboOsc = null;
  let turboGain = null;
  let exhaustFilter = null;
  let driftSrc = null;
  let driftBp1 = null;
  let driftBp2 = null;
  let driftLfo = null;
  let driftGain = null;
  let scrubFilter = null;
  let scrubGain = null;
  let brakeSrc = null;
  let brakeFilter = null;
  let brakeGain = null;

  let muted = Boolean(initialMuted);
  let volume = clamp(Number(initialSfx) || 0.85, 0, 1);
  let paused = false;
  let disposed = false;
  let lastGear = 1;
  let initialized = false;
  let shutoInitStarted = false;

  const makeNoiseBuffer = (ctx, seconds = 1.6) => {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    return buf;
  };

  const syncMaster = () => {
    if (!ac || !master) return;
    const target = muted || paused ? 0.0001 : Math.max(0.0001, volume * 0.85);
    master.gain.setTargetAtTime(target, ac.currentTime, 0.04);
    shuto.setActive(!muted && !paused && volume > 0.01, clamp(volume * 0.52, 0.001, 0.65));
  };

  const triggerBovOrShiftPop = (up) => {
    if (!ac || !master || muted || paused || volume < 0.05) return;
    const t = ac.currentTime;
    if (up && profile.bovFlutter && turboGain) {
      // Quick turbo blow-off flutter pulse on upshift
      const g = ac.createGain();
      const f = ac.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(2400, t);
      f.frequency.exponentialRampToValueAtTime(1100, t + 0.22);
      f.Q.value = 3.2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.08 * volume, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      const s = ac.createBufferSource();
      s.buffer = makeNoiseBuffer(ac, 0.26);
      s.connect(f);
      f.connect(g);
      g.connect(master);
      s.start(t);
      s.stop(t + 0.25);
    } else {
      // Subtle exhaust crackle/blip on gear shift
      const pop = ac.createOscillator();
      const pg = ac.createGain();
      pop.type = 'sawtooth';
      pop.frequency.setValueAtTime(up ? 130 : 185, t);
      pop.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      pg.gain.setValueAtTime(0.0001, t);
      pg.gain.linearRampToValueAtTime(0.09 * volume, t + 0.01);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      pop.connect(pg);
      pg.connect(master);
      pop.start(t);
      pop.stop(t + 0.12);
    }
  };

  const ensureInitialized = () => {
    if (disposed) return;
    if (!ac) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      try {
        ac = new AC();
      } catch {
        return;
      }
    }
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
    if (initialized) {
      syncMaster();
      return;
    }
    initialized = true;

    master = ac.createGain();
    master.gain.value = 0.0001;
    master.connect(ac.destination);

    // 1. SHUTO core audio engine (deep punchy base + wet/road roar!)
    if (!shutoInitStarted) {
      shutoInitStarted = true;
      shuto.init(ac, master).catch(() => {});
    }

    // 2. Per-car distinct engine oscillator stack keyed by CarAudioProfiles.js
    voiceGain = ac.createGain();
    voiceGain.gain.value = 0.24;

    exhaustFilter = ac.createBiquadFilter();
    exhaustFilter.type = 'lowpass';
    exhaustFilter.frequency.value = profile.filterLow || 420;
    exhaustFilter.Q.value = Math.min(4.0, (profile.exhaustQ || 2.6) * 0.85);

    osc1 = ac.createOscillator();
    osc1.type = profile.primaryWave || 'sawtooth';
    osc1.frequency.value = profile.baseHz || 64;
    const g1 = ac.createGain();
    g1.gain.value = (profile.primaryGain || 0.24) * 0.72;
    osc1.connect(g1);
    g1.connect(exhaustFilter);

    osc2 = ac.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = (profile.baseHz || 64) * (profile.harmRatio || 1.5);
    const g2 = ac.createGain();
    g2.gain.value = (profile.harmGain || 0.16) * 0.65;
    osc2.connect(g2);
    g2.connect(exhaustFilter);

    subOsc = ac.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.value = (profile.baseHz || 64) * 0.5;
    const gs = ac.createGain();
    gs.gain.value = (profile.subGain || 0.18) * 0.62;
    subOsc.connect(gs);
    gs.connect(exhaustFilter);

    exhaustFilter.connect(voiceGain);
    voiceGain.connect(master);

    if ((profile.turboGain || 0) > 0.001 && (profile.turboPeakHz || 0) > 0) {
      turboOsc = ac.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = profile.turboStartHz || 1000;
      turboGain = ac.createGain();
      turboGain.gain.value = 0.0001;
      turboOsc.connect(turboGain);
      turboGain.connect(master);
      turboOsc.start();
    }

    osc1.start();
    osc2.start();
    subOsc.start();

    // 3. Per-car compound tire drift screech + snow scrub
    const nBuf = makeNoiseBuffer(ac, 1.8);
    driftSrc = ac.createBufferSource();
    driftSrc.buffer = nBuf;
    driftSrc.loop = true;

    driftBp1 = ac.createBiquadFilter();
    driftBp1.type = 'bandpass';
    driftBp1.frequency.value = profile.driftFreq1 || 1500;
    driftBp1.Q.value = Math.min(9.5, profile.driftQ || 7.0);

    driftBp2 = ac.createBiquadFilter();
    driftBp2.type = 'bandpass';
    driftBp2.frequency.value = (profile.driftFreq1 || 1500) * (profile.driftFreq2Ratio || 1.5);
    driftBp2.Q.value = 5.5;

    driftLfo = ac.createOscillator();
    driftLfo.type = 'sine';
    driftLfo.frequency.value = profile.driftLfoRate || 19;
    const lfoG = ac.createGain();
    lfoG.gain.value = (profile.driftLfoDepth || 150) * 0.5;
    driftLfo.connect(lfoG);
    lfoG.connect(driftBp1.frequency);

    driftGain = ac.createGain();
    driftGain.gain.value = 0.0001;

    scrubFilter = ac.createBiquadFilter();
    scrubFilter.type = 'bandpass';
    scrubFilter.frequency.value = profile.driftScrubFreq || 520;
    scrubFilter.Q.value = 1.4;
    scrubGain = ac.createGain();
    scrubGain.gain.value = 0.0001;

    driftSrc.connect(driftBp1);
    driftSrc.connect(driftBp2);
    driftSrc.connect(scrubFilter);
    driftBp1.connect(driftGain);
    driftBp2.connect(driftGain);
    driftGain.connect(master);
    scrubFilter.connect(scrubGain);
    scrubGain.connect(master);

    driftSrc.start();
    driftLfo.start();

    // 4. Crisp brake / ABS tire hiss
    brakeSrc = ac.createBufferSource();
    brakeSrc.buffer = nBuf;
    brakeSrc.loop = true;
    brakeFilter = ac.createBiquadFilter();
    brakeFilter.type = 'bandpass';
    brakeFilter.frequency.value = 920;
    brakeFilter.Q.value = 1.8;
    brakeGain = ac.createGain();
    brakeGain.gain.value = 0.0001;
    brakeSrc.connect(brakeFilter);
    brakeFilter.connect(brakeGain);
    brakeGain.connect(master);
    brakeSrc.start();

    syncMaster();
  };

  return {
    profile,
    get ac() { return ac; },
    get dest() { return master; },
    wake() {
      ensureInitialized();
    },
    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      syncMaster();
    },
    setVolume(nextVol) {
      volume = clamp(Number(nextVol) || 0, 0, 1);
      syncMaster();
    },
    setPaused(nextPaused) {
      paused = Boolean(nextPaused);
      syncMaster();
    },
    update({ vel = 0, latVel = 0, throttle = 0, brake = 0, drift = false, nitro = false, wet = 0.8 }) {
      if (disposed || !ac || !initialized || ac.state !== 'running') return;
      const t = ac.currentTime;
      const kmh = vel * 3.6;
      const gearCount = profile.gears || 6;
      const gearSpan = 275 / gearCount;
      const gear = clamp(Math.floor(kmh / gearSpan) + 1, 1, gearCount);
      const gearFrac = clamp((kmh - (gear - 1) * gearSpan) / gearSpan, 0, 1);
      const rpmFrac = clamp(0.14 + gearFrac * 0.84 + (nitro ? 0.14 : 0) + (throttle ? 0.06 : 0), 0.12, 1.08);
      const rpm = 950 + rpmFrac * 7100;

      if (gear !== lastGear && vel > 8) {
        triggerBovOrShiftPop(gear > lastGear);
        lastGear = gear;
      }

      // Push live telemetry to SHUTO engine
      const slip = clamp(Math.abs(latVel) / 8.5 + (drift && vel > 10 ? 0.58 : 0), 0, 1);
      shuto.push({
        rpm,
        gear,
        load: clamp(throttle * 0.85 + (nitro ? 0.35 : 0), 0, 1),
        speed: vel,
        slip,
        wet,
        impact: 0,
      });

      // Drive distinct per-car cylinder voice
      const baseHz = profile.baseHz || 64;
      const redline = baseHz * (profile.redlineMult || 3.0);
      const pitch = baseHz + (redline - baseHz) * rpmFrac;
      osc1.frequency.setTargetAtTime(pitch, t, 0.035);
      osc2.frequency.setTargetAtTime(pitch * (profile.harmRatio || 1.5), t, 0.035);
      subOsc.frequency.setTargetAtTime(pitch * 0.5, t, 0.04);

      const cutoff = (profile.filterLow || 400) + ((profile.filterHigh || 2800) - (profile.filterLow || 400)) * clamp(rpmFrac * 0.8 + throttle * 0.25, 0, 1);
      exhaustFilter.frequency.setTargetAtTime(cutoff, t, 0.045);
      voiceGain.gain.setTargetAtTime(0.18 + throttle * 0.16 + (nitro ? 0.08 : 0), t, 0.05);

      if (turboOsc && turboGain) {
        const tStart = profile.turboStartHz || 1000;
        const tPeak = profile.turboPeakHz || 3000;
        turboOsc.frequency.setTargetAtTime(tStart + (tPeak - tStart) * rpmFrac, t, 0.06);
        turboGain.gain.setTargetAtTime(clamp((rpmFrac - 0.35) * (profile.turboGain || 0.05) * (nitro ? 1.85 : 1.0), 0.0001, 0.12), t, 0.06);
      }

      // Per-car drift tire screech + snow scrub
      const screechAmp = vel > 8 ? clamp((slip - 0.22) * (profile.driftVolume || 0.36) * 1.15, 0.0001, 0.42) : 0.0001;
      driftGain.gain.setTargetAtTime(screechAmp, t, 0.045);
      driftBp1.frequency.setTargetAtTime((profile.driftFreq1 || 1450) * (0.9 + clamp(vel / 75, 0, 0.26)), t, 0.06);
      scrubGain.gain.setTargetAtTime(vel > 6 ? clamp(slip * (profile.driftScrubGain || 0.26), 0.0001, 0.34) : 0.0001, t, 0.05);

      // Crisp brake / ABS pulse sound when braking hard at speed
      const brakeAmp = brake && vel > 6 ? clamp(0.14 * (0.65 + 0.35 * Math.sin(t * 28)), 0.0001, 0.22) : 0.0001;
      brakeGain.gain.setTargetAtTime(brakeAmp, t, 0.035);
      brakeFilter.frequency.setTargetAtTime(720 + clamp(vel / 70, 0, 1) * 580, t, 0.05);
    },
    dispose() {
      disposed = true;
      shuto.dispose();
      try { osc1?.stop(); } catch { /* ignore */ }
      try { osc2?.stop(); } catch { /* ignore */ }
      try { subOsc?.stop(); } catch { /* ignore */ }
      try { turboOsc?.stop(); } catch { /* ignore */ }
      try { driftSrc?.stop(); } catch { /* ignore */ }
      try { driftLfo?.stop(); } catch { /* ignore */ }
      try { brakeSrc?.stop(); } catch { /* ignore */ }
      try { master?.disconnect(); } catch { /* ignore */ }
      try { ac?.close?.(); } catch { /* ignore */ }
      ac = null;
    },
  };
}
