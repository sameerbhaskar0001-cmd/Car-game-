/**
 * CHASE MASTER — Living Chase Helicopter for GLACIER PASS
 *
 * Uses the uploaded `public/models/glacier/chase_helicopter.glb`:
 *  - Nose points -Z (matches Strada's -Z forward convention!)
 *  - Separate spinning `main_rotor` (Y axis) & `tail_rotor` (X axis)
 *  - Pulsing red tail beacon (`finish_ed1210`), green nav light (`finish_19ff87`),
 *    bright LED spotlight lens (`heli_spotlight_lens`) + soft volumetric searchlight cone
 *  - Smooth cinematic chase flight path: sweeps side-to-side, swoops ahead & climbs
 *    automatically above Tunnel #2 & Snow Gallery roofs so it never clips into terrain!
 *  - Pure Web Audio synthesized helicopter rotor chop (`blade slap` ~11.5 Hz) +
 *    sub thump + faint turbine whine, distance-attenuated & stereo-panned to camera!
 */
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { heading, roadPoint, tunnelShade, clamp } from './glacierRoute.js';

const HELI_URL = '/models/glacier/chase_helicopter.glb';

class HelicopterAudio {
  constructor() {
    this.ac = null;
    this.master = null;
    this.pan = null;
    this.chopLfo = null;
    this.noiseSrc = null;
    this.thumpOsc = null;
    this.turbineOsc = null;
    this.disposed = false;
  }

  attach(audioContext, outputNode = null) {
    if (this.ac || this.disposed || !audioContext) return;
    const ac = audioContext;
    this.ac = ac;

    const dest = outputNode || ac.destination;
    const master = ac.createGain();
    master.gain.value = 0.0;
    this.master = master;

    if (typeof ac.createStereoPanner === 'function') {
      this.pan = ac.createStereoPanner();
      this.pan.pan.value = 0;
      master.connect(this.pan);
      this.pan.connect(dest);
    } else {
      master.connect(dest);
    }

    // 1. Looping brown/pink filtered noise for authentic rotor blade air-slap
    const len = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      ch[i] = clamp(last * 3.8, -1, 1);
    }
    const noise = ac.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 2.4;

    const chopGain = ac.createGain();
    chopGain.gain.value = 0.55;

    // Blade-pass LFO (~11.4 Hz for 4-blade heavy chase chopper)
    const lfo = ac.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 11.4;
    const lfoDepth = ac.createGain();
    lfoDepth.gain.value = 0.45;
    lfo.connect(lfoDepth);
    lfoDepth.connect(chopGain.gain);

    noise.connect(lp);
    lp.connect(chopGain);
    chopGain.connect(master);

    // 2. Low-frequency sub-bass rotor thump (11.4 Hz amplitude-pulsed 52 Hz sine)
    const thump = ac.createOscillator();
    thump.type = 'triangle';
    thump.frequency.value = 52;
    const thumpGain = ac.createGain();
    thumpGain.gain.value = 0.16;
    const thumpLfoGain = ac.createGain();
    thumpLfoGain.gain.value = 0.14;
    lfo.connect(thumpLfoGain);
    thumpLfoGain.connect(thumpGain.gain);
    thump.connect(thumpGain);
    thumpGain.connect(master);

    // 3. Subtle turbine jet whine
    const turb = ac.createOscillator();
    turb.type = 'sine';
    turb.frequency.value = 840;
    const turbGain = ac.createGain();
    turbGain.gain.value = 0.018;
    turb.connect(turbGain);
    turbGain.connect(master);

    noise.start();
    lfo.start();
    thump.start();
    turb.start();

    this.noiseSrc = noise;
    this.chopLfo = lfo;
    this.thumpOsc = thump;
    this.turbineOsc = turb;
  }

  update(dist, panVal, speedFrac, audible, volume = 0.85) {
    if (!this.ac || !this.master || this.disposed) return;
    if (this.ac.state !== 'running') return;
    const t = this.ac.currentTime;
    const att = clamp(1 - (dist - 14) / 145, 0, 1);
    const targetGain = audible ? att * att * 0.42 * volume : 0;
    this.master.gain.setTargetAtTime(targetGain, t, 0.08);
    if (this.pan) {
      this.pan.pan.setTargetAtTime(clamp(panVal, -0.85, 0.85), t, 0.08);
    }
    if (this.chopLfo) {
      this.chopLfo.frequency.setTargetAtTime(10.8 + speedFrac * 1.9, t, 0.15);
    }
    if (this.thumpOsc) {
      this.thumpOsc.frequency.setTargetAtTime(48 + speedFrac * 10, t, 0.15);
    }
    if (this.turbineOsc) {
      this.turbineOsc.frequency.setTargetAtTime(790 + speedFrac * 165, t, 0.18);
    }
  }

  dispose() {
    this.disposed = true;
    try { this.noiseSrc?.stop(); } catch { /* ignore */ }
    try { this.chopLfo?.stop(); } catch { /* ignore */ }
    try { this.thumpOsc?.stop(); } catch { /* ignore */ }
    try { this.turbineOsc?.stop(); } catch { /* ignore */ }
    try { this.master?.disconnect(); } catch { /* ignore */ }
    try { this.pan?.disconnect(); } catch { /* ignore */ }
    this.ac = null;
  }
}

export function createGlacierHelicopter(scene, envTex = null) {
  const root = new T.Group();
  root.name = 'GlacierChaseHelicopter';
  root.visible = false;
  scene.add(root);

  let mainRotor = null;
  let tailRotor = null;
  let beaconMat = null;
  let loaded = false;
  let disposed = false;

  const audio = new HelicopterAudio();

  // Pre-allocated scratch vectors (zero per-frame GC pauses!)
  const _targetPos = new T.Vector3();
  const _curPos = new T.Vector3();
  const _lookTarget = new T.Vector3();
  const _delta = new T.Vector3();
  const _camRight = new T.Vector3();
  const _initialized = { v: false };
  const _rotorAngle = { main: 0, tail: 0 };

  // Soft additive searchlight beam cone (mounted at nose gimbal once GLB loads)
  const beamGeo = new T.ConeGeometry(4.8, 30, 18, 1, true);
  beamGeo.translate(0, -15, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new T.MeshBasicMaterial({
    color: 0xdcf0ff,
    transparent: true,
    opacity: 0.11,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const beam = new T.Mesh(beamGeo, beamMat);
  beam.name = 'HeliSearchlightCone';
  beam.position.set(0, 0.68, -3.45);
  beam.rotation.x = -0.34;
  beam.layers.set(0);
  root.add(beam);

  const loader = new GLTFLoader();
  loader.load(
    HELI_URL,
    (gltf) => {
      if (disposed || !gltf?.scene) return;
      const model = gltf.scene;
      model.traverse((obj) => {
        if (obj.name === 'main_rotor') mainRotor = obj;
        if (obj.name === 'tail_rotor') tailRotor = obj;
        if (!obj.isMesh || !obj.material) return;
        obj.layers.set(0);
        obj.castShadow = false;
        obj.receiveShadow = false;
        const m = obj.material.clone();
        obj.material = m;
        const mn = String(m.name || '').toLowerCase();
        if (envTex && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
          m.envMap = envTex;
          m.envMapIntensity = mn === 'finish_10283a' ? 1.35 : 0.92;
        }
        if (mn === 'finish_10283a') {
          m.roughness = 0.08;
          m.metalness = 0.35;
        } else if (mn === 'finish_ed1210') {
          m.emissive = new T.Color(0xff1e1e);
          m.emissiveIntensity = 2.6;
          beaconMat = m;
        } else if (mn === 'finish_19ff87') {
          m.emissive = new T.Color(0x19ff87);
          m.emissiveIntensity = 2.0;
        } else if (mn === 'heli_spotlight_lens') {
          m.emissive = new T.Color(0xeef6ff);
          m.emissiveIntensity = 3.2;
        } else if (mn === 'finish_ffb600') {
          m.emissive = new T.Color(0xffb600);
          m.emissiveIntensity = 0.65;
        }
      });
      root.add(model);
      root.visible = true;
      loaded = true;
    },
    undefined,
    (err) => {
      console.warn('[GlacierHeli] Could not load chase_helicopter.glb:', err?.message || err);
    }
  );

  return {
    root,
    attachAudio(audioDirector) {
      if (!audioDirector?.ac) return;
      audio.attach(audioDirector.ac, audioDirector.world || audioDirector.fx || audioDirector.ac.destination);
    },
    update({ d, carPos, camera, vel, time, dt, under, audioDirector, muted, sfx, paused }) {
      if (!loaded || disposed) return;

      // Lazy attach once user gesture unlocks AudioContext
      if (audioDirector?.ac && !audio.ac) {
        audio.attach(audioDirector.ac, audioDirector.world || audioDirector.fx || audioDirector.ac.destination);
      }

      // Spin rotors realistically fast (even while paused at idle!)
      const spinRate = 28.0 + clamp(vel / 75, 0, 1) * 14.0;
      _rotorAngle.main = (_rotorAngle.main + dt * spinRate) % (Math.PI * 2);
      _rotorAngle.tail = (_rotorAngle.tail + dt * spinRate * 2.6) % (Math.PI * 2);
      if (mainRotor) mainRotor.rotation.y = _rotorAngle.main;
      if (tailRotor) tailRotor.rotation.x = _rotorAngle.tail;

      // Pulse tail red aviation strobe
      if (beaconMat) {
        const flash = Math.pow(0.5 + 0.5 * Math.sin(time * 7.2), 6);
        beaconMat.emissiveIntensity = 0.5 + flash * 4.5;
      }

      // Cinematic chase choreography: sweeps smoothly ahead-left <-> ahead-right,
      // climbs gracefully over tunnel/gallery roofs so it never clips into rock!
      const sweepPhase = time * 0.28;
      const aheadDist = 28 + Math.sin(time * 0.41) * 12 + clamp(vel / 65, 0, 1) * 8;
      const sideOffset = Math.sin(sweepPhase) * 17.5;
      const inTun = Math.max(under || 0, tunnelShade(d + aheadDist));
      const baseAlt = 14.5 + Math.sin(time * 0.63) * 2.2 + inTun * 22.0;

      roadPoint(d + aheadDist, sideOffset, baseAlt, _targetPos);
      if (!_initialized.v) {
        _curPos.copy(_targetPos);
        _initialized.v = true;
      } else {
        const follow = 1 - Math.exp(-dt * 2.2);
        _curPos.lerp(_targetPos, follow);
      }

      root.position.copy(_curPos);

      // Smooth bank into lateral sweep & forward pitch while matching high car speed
      const a = heading(d + aheadDist * 0.5);
      const bankRoll = clamp(-Math.cos(sweepPhase) * 0.26, -0.32, 0.32);
      const nosePitch = clamp(-0.14 - (vel / 90) * 0.14, -0.28, -0.05);
      const yawToTrack = -a - Math.cos(sweepPhase) * 0.14;
      root.rotation.set(nosePitch, yawToTrack, bankRoll, 'YXZ');

      // Aim searchlight softly toward car / road ahead
      _lookTarget.copy(carPos);
      beam.lookAt(_lookTarget);
      beamMat.opacity = clamp(0.08 + inTun * 0.08, 0.05, 0.16);

      // Distance-attenuated stereo-panned helicopter rotor chop audio
      _delta.subVectors(_curPos, camera.position);
      const dist = _delta.length();
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const pan = _delta.dot(_camRight) / Math.max(12, dist);
      const audible = !muted && !paused && (sfx > 0) && (inTun < 0.75);
      const volScale = sfx * (1 - inTun * 0.55);
      audio.update(dist, pan, clamp(vel / 75, 0, 1), audible, volScale);
    },
    dispose() {
      disposed = true;
      audio.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      scene.remove(root);
    },
  };
}
