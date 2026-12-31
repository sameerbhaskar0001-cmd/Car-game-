/**
 * CHASE MASTER — Night-Only Occasional Chase Helicopter for GLACIER PASS
 *
 * Uses `public/models/glacier/chase_helicopter.glb`:
 *  - ONLY visible & audible during the NIGHT sector (4.0–6.0 km, or Night lighting mode)!
 *  - Occasional cinematic fly-by scheduler: swoops IN from the night sky for ~11 s,
 *    tracks ahead with realistic banking, sweeping searchlight & spinning rotors,
 *    then climbs away & disappears (~22–28 s quiet gap between passes).
 *  - Zero harsh white triangle! Custom Fresnel edge-faded volumetric searchlight
 *    cone shader + soft drifting ground spotlight pool on snow/road.
 *  - Authentic pulsed `whup-whup-whup` rotor blade-slap Web Audio (baked sharp
 *    attack + decay + real quiet inter-blade gaps — zero continuous waterfall noise!),
 *    with subtle Doppler playbackRate shift & stereo camera panning.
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
    this.chopSrc = null;
    this.thumpSrc = null;
    this.turbineOsc = null;
    this.filter = null;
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

    // 1. Pre-baked pulsed 4-blade rotor slap buffer (true quiet gaps -> real "whup-whup-whup"!)
    const sr = ac.sampleRate;
    const beats = 16;
    const beatHz = 8.4; // Heavy twin-turbine chase helicopter ~500 RPM main rotor (2-blade slap feel)
    const totalSec = beats / beatHz;
    const len = Math.max(1024, Math.floor(sr * totalSec));

    const chopBuf = ac.createBuffer(1, len, sr);
    const chop = chopBuf.getChannelData(0);
    const thumpBuf = ac.createBuffer(1, len, sr);
    const thump = thumpBuf.getChannelData(0);

    let brown = 0;
    for (let i = 0; i < len; i++) {
      const phase = ((i / sr) * beatHz) % 1;
      // Fast leading blade compress + crisp decay + genuinely quiet tail (0.38..1.0 near zero!)
      const slapEnv =
        phase < 0.06
          ? Math.sin((phase / 0.06) * Math.PI * 0.5)
          : Math.exp(-(phase - 0.06) * 9.5);
      const sharpEnv = Math.pow(Math.max(0, slapEnv), 1.65);

      const white = Math.random() * 2 - 1;
      brown = (brown + 0.09 * white) / 1.09;
      const bodyNoise = brown * 3.1 + white * 0.22;
      chop[i] = clamp(bodyNoise * sharpEnv * 1.45, -1, 1);

      // Matching pulsed sub-bass "thump-thump" chest punch at ~54 Hz
      const thumpWave = Math.sin(phase * Math.PI * 2 * 3.2) * Math.pow(Math.max(0, slapEnv), 1.9);
      thump[i] = clamp(thumpWave * 0.85, -1, 1);
    }

    const chopSrc = ac.createBufferSource();
    chopSrc.buffer = chopBuf;
    chopSrc.loop = true;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 185;
    filter.Q.value = 0.85;

    const chopGain = ac.createGain();
    chopGain.gain.value = 0.92;
    chopSrc.connect(filter);
    filter.connect(chopGain);
    chopGain.connect(master);

    const thumpSrc = ac.createBufferSource();
    thumpSrc.buffer = thumpBuf;
    thumpSrc.loop = true;
    const thumpLp = ac.createBiquadFilter();
    thumpLp.type = 'lowpass';
    thumpLp.frequency.value = 105;
    const thumpGain = ac.createGain();
    thumpGain.gain.value = 0.52;
    thumpSrc.connect(thumpLp);
    thumpLp.connect(thumpGain);
    thumpGain.connect(master);

    // 2. Very faint distant turboshaft whine (adds aviation realism without whistle)
    const turb = ac.createOscillator();
    turb.type = 'sine';
    turb.frequency.value = 690;
    const turbGain = ac.createGain();
    turbGain.gain.value = 0.012;
    turb.connect(turbGain);
    turbGain.connect(master);

    chopSrc.start();
    thumpSrc.start();
    turb.start();

    this.chopSrc = chopSrc;
    this.thumpSrc = thumpSrc;
    this.turbineOsc = turb;
    this.filter = filter;
  }

  update(dist, panVal, speedFrac, doppler, audible, volume = 0.85) {
    if (!this.ac || !this.master || this.disposed) return;
    if (this.ac.state !== 'running') return;
    const t = this.ac.currentTime;
    const att = clamp(1 - (dist - 18) / 140, 0, 1);
    const targetGain = audible ? att * att * 0.48 * volume : 0;
    this.master.gain.setTargetAtTime(targetGain, t, audible ? 0.12 : 0.18);
    if (this.pan) {
      this.pan.pan.setTargetAtTime(clamp(panVal, -0.88, 0.88), t, 0.08);
    }
    const rate = clamp(0.92 + speedFrac * 0.16 + doppler * 0.09, 0.82, 1.24);
    if (this.chopSrc) {
      this.chopSrc.playbackRate.setTargetAtTime(rate, t, 0.12);
    }
    if (this.thumpSrc) {
      this.thumpSrc.playbackRate.setTargetAtTime(rate, t, 0.12);
    }
    if (this.filter) {
      this.filter.frequency.setTargetAtTime(145 + att * 95 + speedFrac * 35, t, 0.14);
    }
    if (this.turbineOsc) {
      this.turbineOsc.frequency.setTargetAtTime(640 * rate + speedFrac * 110, t, 0.16);
    }
  }

  dispose() {
    this.disposed = true;
    try { this.chopSrc?.stop(); } catch { /* ignore */ }
    try { this.thumpSrc?.stop(); } catch { /* ignore */ }
    try { this.turbineOsc?.stop(); } catch { /* ignore */ }
    try { this.master?.disconnect(); } catch { /* ignore */ }
    try { this.pan?.disconnect(); } catch { /* ignore */ }
    this.ac = null;
  }
}

function makeSoftBeamMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color(0xd6eeff) },
      uIntensity: { value: 0.0 },
    },
    vertexShader: /*glsl*/`
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /*glsl*/`
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        // Fresnel edge fade removes ALL hard geometric triangle edges!
        float edge = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.35);
        // Smooth longitudinal falloff from bright nose lens (vUv.y = 1) to soft dissipating ground mist (0)
        float along = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
        float alpha = edge * along * uIntensity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor * (0.9 + 0.5 * vUv.y), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  });
}

function makeGroundSpotTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  g.addColorStop(0.0, 'rgba(235,248,255,0.62)');
  g.addColorStop(0.35, 'rgba(186,226,255,0.28)');
  g.addColorStop(0.75, 'rgba(120,185,255,0.06)');
  g.addColorStop(1.0, 'rgba(120,185,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function createGlacierHelicopter(scene, envTex = null) {
  const root = new T.Group();
  root.name = 'GlacierChaseHelicopter';
  root.visible = false;
  scene.add(root);

  // Soft ground searchlight pool sliding on the night road/snow ahead of the car
  const spotTex = makeGroundSpotTexture();
  const spotGeo = new T.PlaneGeometry(18, 22);
  spotGeo.rotateX(-Math.PI / 2);
  const spotMat = new T.MeshBasicMaterial({
    map: spotTex,
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const spotPool = new T.Mesh(spotGeo, spotMat);
  spotPool.name = 'HeliSearchlightPool';
  spotPool.visible = false;
  spotPool.renderOrder = 3;
  scene.add(spotPool);

  let mainRotor = null;
  let tailRotor = null;
  let beaconMat = null;
  let navGreenMat = null;
  let lensMat = null;
  let loaded = false;
  let disposed = false;

  const audio = new HelicopterAudio();

  // Pre-allocated scratch vectors
  const _targetPos = new T.Vector3();
  const _curPos = new T.Vector3();
  const _lookTarget = new T.Vector3();
  const _delta = new T.Vector3();
  const _camRight = new T.Vector3();
  const _up = new T.Vector3(0, 1, 0);
  const _beamDir = new T.Vector3();
  const _invQ = new T.Quaternion();
  const _rotorAngle = { main: 0, tail: 0 };
  let prevDist = 60;

  // Occasional Night fly-by state machine
  let activePass = false;
  let passElapsed = 0;
  let passDuration = 12.0;
  let passCooldown = 0.8; // Trigger quickly first time player enters Night sector!
  let passSideSign = 1;
  let initialized = false;
  let wasNightActive = false;

  // Realistic soft Fresnel volumetric searchlight cone (rotated from nose gimbal to aim at road)
  const beamGeo = new T.CylinderGeometry(0.28, 5.2, 34, 24, 1, true);
  beamGeo.translate(0, -17, 0);
  const beamMat = makeSoftBeamMaterial();
  const beam = new T.Mesh(beamGeo, beamMat);
  beam.name = 'HeliSearchlightCone';
  beam.position.set(0, 0.55, -3.35);
  beam.layers.set(0);
  beam.visible = false;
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
          m.envMapIntensity = mn === 'finish_10283a' ? 1.3 : 0.85;
        }
        if (mn === 'finish_10283a') {
          m.roughness = 0.08;
          m.metalness = 0.35;
        } else if (mn === 'finish_ed1210') {
          m.emissive = new T.Color(0xff1e1e);
          m.emissiveIntensity = 3.2;
          beaconMat = m;
        } else if (mn === 'finish_19ff87') {
          m.emissive = new T.Color(0x19ff87);
          m.emissiveIntensity = 2.6;
          navGreenMat = m;
        } else if (mn === 'heli_spotlight_lens') {
          m.emissive = new T.Color(0xeef6ff);
          m.emissiveIntensity = 4.2;
          lensMat = m;
        } else if (mn === 'finish_ffb600') {
          m.emissive = new T.Color(0xffb600);
          m.emissiveIntensity = 0.85;
        }
      });
      root.add(model);
      loaded = true;
    },
    undefined,
    (err) => {
      console.warn('[GlacierHeli] Could not load chase_helicopter.glb:', err?.message || err);
    }
  );

  return {
    root,
    attachAudio(audioContext, outputNode = null) {
      if (!audioContext) return;
      audio.attach(audioContext, outputNode);
    },
    update({ d, carPos, camera, vel, time, dt, under, nightFactor = 0, audioContext = null, audioDest = null, muted, sfx, paused }) {
      if (!loaded || disposed) return;

      if (audioContext && !audio.ac) {
        audio.attach(audioContext, audioDest);
      }

      const isNight = nightFactor > 0.45;
      if (!isNight) {
        // Strictly hidden & completely silent in Day and Sunset!
        activePass = false;
        wasNightActive = false;
        passCooldown = 0.6;
        root.visible = false;
        beam.visible = false;
        spotPool.visible = false;
        beamMat.uniforms.uIntensity.value = 0;
        spotMat.opacity = 0;
        audio.update(200, 0, 0, 0, false, 0);
        return;
      }

      if (!wasNightActive) {
        wasNightActive = true;
        // Start first dramatic night fly-by shortly after entering Night sector
        activePass = false;
        passCooldown = 0.6;
      }

      if (!paused) {
        if (!activePass) {
          passCooldown -= dt;
          if (passCooldown <= 0) {
            activePass = true;
            passElapsed = 0;
            passDuration = 11.5;
            passSideSign = passSideSign > 0 ? -1 : 1;
            initialized = false;
          }
        } else {
          passElapsed += dt;
          if (passElapsed >= passDuration) {
            activePass = false;
            passCooldown = 22.0 + Math.random() * 10.0; // Occasional fly-by gap!
          }
        }
      }

      if (!activePass) {
        root.visible = false;
        beam.visible = false;
        spotPool.visible = false;
        beamMat.uniforms.uIntensity.value = 0;
        spotMat.opacity = 0;
        audio.update(200, 0, 0, 0, false, 0);
        return;
      }

      // Spin main & tail rotors briskly
      const spinRate = 30.0 + clamp(vel / 75, 0, 1) * 14.0;
      _rotorAngle.main = (_rotorAngle.main + dt * spinRate) % (Math.PI * 2);
      _rotorAngle.tail = (_rotorAngle.tail + dt * spinRate * 2.8) % (Math.PI * 2);
      if (mainRotor) mainRotor.rotation.y = _rotorAngle.main;
      if (tailRotor) tailRotor.rotation.x = _rotorAngle.tail;

      // Crisp aviation night strobe & nav lights
      if (beaconMat) {
        const flash = Math.pow(0.5 + 0.5 * Math.sin(time * 8.2), 8);
        beaconMat.emissiveIntensity = 0.6 + flash * 6.5;
      }
      if (navGreenMat) {
        navGreenMat.emissiveIntensity = 2.0 + Math.sin(time * 4.0) * 0.6;
      }

      // Swoop IN from far side/distance -> hover-chase alongside/ahead -> climb AWAY into the night sky
      const u = clamp(passElapsed / passDuration, 0, 1);
      const enter = Math.pow(Math.max(0, 1 - u / 0.25), 2);
      const exit = Math.pow(Math.max(0, (u - 0.72) / 0.28), 2);
      const farFade = clamp(enter + exit, 0, 1);
      const fadeVis = 1 - Math.max(0, (farFade - 0.6) / 0.4);

      const aheadDist = 26 + Math.sin(u * Math.PI) * 18 + exit * 75 - enter * 18;
      const sideOffset = passSideSign * (15 * Math.cos(u * Math.PI * 1.4) + (exit - enter) * 42);
      const inTun = Math.max(under || 0, tunnelShade(d + aheadDist));
      const baseAlt = 15.5 + farFade * 26.0 + Math.sin(time * 1.1) * 1.5 + inTun * 22.0;

      roadPoint(d + aheadDist, sideOffset, baseAlt, _targetPos);
      if (!initialized) {
        _curPos.copy(_targetPos);
        initialized = true;
      } else {
        const follow = 1 - Math.exp(-dt * 3.0);
        _curPos.lerp(_targetPos, follow);
      }

      root.visible = true;
      root.position.copy(_curPos);

      const a = heading(d + aheadDist * 0.5);
      const bankRoll = clamp(-passSideSign * Math.sin(u * Math.PI * 1.4) * 0.30, -0.34, 0.34);
      const nosePitch = clamp(-0.15 - (vel / 95) * 0.14 - exit * 0.08, -0.32, -0.04);
      const yawToTrack = -a - passSideSign * Math.sin(u * Math.PI) * 0.16;
      root.rotation.set(nosePitch, yawToTrack, bankRoll, 'YXZ');

      // Soft Fresnel volumetric searchlight aimed at road ahead of the car (ONLY outside tunnels!)
      const lightStrength = clamp((1 - inTun) * (1 - farFade * 0.78) * nightFactor * fadeVis, 0, 1);
      beam.visible = lightStrength > 0.02;
      if (lensMat) lensMat.emissiveIntensity = 1.8 + lightStrength * 4.5;

      roadPoint(d + 14 + Math.sin(time * 1.8) * 5, Math.sin(time * 1.3) * 2.2, 0.12, _lookTarget);
      if (beam.visible) {
        _beamDir.subVectors(_lookTarget, _curPos).normalize();
        // Transform world beam direction into heli local space and align -Y cylinder axis
        _invQ.copy(root.quaternion).invert();
        _beamDir.applyQuaternion(_invQ).negate();
        beam.quaternion.setFromUnitVectors(_up, _beamDir);
        beamMat.uniforms.uIntensity.value = lightStrength * 0.24;
      }

      spotPool.visible = lightStrength > 0.05;
      if (spotPool.visible) {
        spotPool.position.copy(_lookTarget);
        spotPool.rotation.y = -heading(d + 14);
        spotMat.opacity = lightStrength * 0.58;
      }

      // Distance-attenuated, Doppler-shifted, stereo-panned authentic rotor slap audio
      _delta.subVectors(_curPos, camera.position);
      const dist = _delta.length();
      const approachVel = (prevDist - dist) / Math.max(0.008, dt);
      prevDist = dist;
      const doppler = clamp(approachVel / 45, -1, 1);
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const pan = _delta.dot(_camRight) / Math.max(12, dist);
      const audible = !muted && !paused && sfx > 0 && inTun < 0.75 && lightStrength > 0.02;
      const volScale = sfx * (1 - inTun * 0.65) * clamp(1 - farFade * 0.55, 0, 1);
      audio.update(dist, pan, clamp(vel / 75, 0, 1), doppler, audible, volScale);
    },
    dispose() {
      disposed = true;
      audio.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      spotGeo.dispose();
      spotMat.dispose();
      spotTex.dispose();
      scene.remove(spotPool);
      scene.remove(root);
    },
  };
}
