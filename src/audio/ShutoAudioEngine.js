/**
 * Verbatim SHUTO Procedural 6-Cylinder Audio Engine
 * Ported directly from index-f1daab86.html (makeMotor + AudioWorklet/ScriptProcessor).
 *
 * Synthesizes in real time (zero sample loops):
 * - 6-cylinder firing sequence with unequal header tubes (V6 <-> Straight-6 morph via `car`)
 * - Upshift ignition cut, overrun exhaust pop/crackle, turbo spool whistle & blow-off flutter
 * - Slip-angle tyre squeal & rubber scrub (linked directly to shutoSlip / drift / braking)
 * - Wet-road spray, discrete rain drizzle resonance, wind rush & tyre tread rumble
 * - Metallic / thud impact resonance
 */

function makeShutoMotor(rate) {
  const tau = Math.PI * 2;
  const dt = 1 / rate;
  const poles = (f) => 1 - Math.exp(-tau * f * dt);
  const decay = (t) => Math.exp(-dt / t);
  const clip = (a) => a / (1 + Math.abs(a));
  const saturate = (x) => Math.max(0, Math.min(1, x));

  // Low-cost phase-continuous oscillator in cycles
  function wave(phase) {
    const x = 2 * (phase - Math.floor(phase + 0.5));
    const a = 4 * x * (1 - Math.abs(x));
    return a * (0.775 + 0.225 * Math.abs(a));
  }

  let seed = 1310033;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return seed * (1 / 2147483648);
  }

  function mode(hz, Q) {
    const phase = tau * hz * dt;
    const a = Math.sin(phase) / (2 * Q);
    const b0 = a / (1 + a);
    const k1 = (2 * Math.cos(phase)) / (1 + a);
    const k2 = (a - 1) / (1 + a);
    let z1 = 0;
    let z2 = 0;
    return (x) => {
      const v = x * b0;
      const y = v + z1;
      z1 = k1 * y + z2;
      z2 = k2 * y - v;
      return y;
    };
  }

  function tube(ms, cutoff, feedback) {
    const data = new Float32Array(Math.max(1, Math.round((rate * ms) / 1000)));
    let head = 0;
    let tone = 0;
    const c = poles(cutoff);
    return (x) => {
      const y = data[head];
      tone += c * (y - tone);
      data[head++] = x + feedback * tone;
      if (head === data.length) head = 0;
      return tone;
    };
  }

  const pipeL = tube(4.26, 2400, -0.48);
  const pipeR = tube(5.07, 2100, -0.415);
  const wallL = tube(39.2, 3540, 0.38);
  const wallR = tube(66.7, 2880, 0.31);
  const low = mode(108, 1.6);
  const mid = mode(235, 1.1);
  const growl = mode(527, 1.44);
  const airbox = mode(1135, 1.32);
  const rasp = mode(1580, 1.8);
  const turbine = mode(3410, 4.2);
  const skidL = mode(835, 7);
  const skidR = mode(1090, 9);
  const rub = mode(475, 2.4);
  const thud = mode(74, 1.32);
  const crunch = mode(486, 2.04);
  const metal = mode(2740, 6.32);
  const dropsL = mode(3530, 2.2);
  const dropsR = mode(4170, 2.4);
  const revSmooth = poles(10);
  const smooth = poles(6);
  const slow = poles(0.57);
  const air = poles(350);
  const pDecay = decay(0.00103);
  const pRise = poles(2100);
  const dBlast = decay(0.042);
  const dChirp = decay(0.129);
  const dHit = decay(0.10);
  const dKnock = decay(0.021);
  const dGrain = decay(0.0052);
  const muffle = poles(3400);
  const rumble = poles(16);
  const road = poles(2490);
  const wobble = poles(26);
  const chest = mode(156, 0.92);
  const intakeAir = mode(743, 1.05);
  const gearbox = mode(2600, 0.81);
  const collector = mode(305, 1.9);
  const longHeader = mode(831, 2.38);
  const tail = mode(133, 1.3);
  const shiftRelease = decay(0.048);
  const shake = decay(0.026);

  let rpm = 900;
  let load = 0;
  let slip = 0;
  let wet = 0;
  let speed = 0;
  let boost = 0;
  let car = 0;
  let crank = 0;
  let cylinder = 0;
  let spikeL = 0;
  let spikeR = 0;
  let pressureL = 0;
  let pressureR = 0;
  let growlL = 0;
  let growlR = 0;
  let hum = 0;
  let airL = 0;
  let airR = 0;
  let roadL = 0;
  let roadR = 0;
  let flutter = 0;
  let exhaustPop = 0;
  let impact = 0;
  let knock = 0;
  let impactPhase = 0;
  let skidPhase = 0;
  let skidPitch = 0;
  let hiss = 0;
  let grainL = 0;
  let grainR = 0;
  let dcL = 0;
  let dcR = 0;
  let turbinePhase = 0;
  let flutterPhase = 0;
  let tireCycle = 0;
  let burst = 0;
  let burstTimer = 0;
  let nearL = 0;
  let nearR = 0;
  let nearHz = 110;
  let nearPhase = 0;
  let fuel = 1;
  let variation = 0;
  let idle = 0;
  let vacuum = 0;
  let valve = 0;
  let shiftCut = 0;

  let command = { rpm: 900, load: 0, slip: 0, wet: 0, speed: 0, car: 0, impact: 0, gear: 1, passL: 0, passR: 0, passHz: 110 };
  const sequence = [0.77, 1.155, 1.11, 0.816, 1.09, 1.01];

  function set(next) {
    if (!next) return;
    if (next.impact > command.impact + 0.09) {
      impact = Math.max(impact, next.impact);
      knock = Math.max(knock, next.impact);
      impactPhase = 0;
    }
    if (next.gear !== command.gear && rpm > 2400 && speed > 0.12) {
      if (load > 0.38 && boost > 0.24) burstTimer = Math.round(rate * (0.066 + noise() * 0.013));
      shiftCut = 0.82 * load;
      exhaustPop = Math.max(exhaustPop, 0.096 + (0.71 + noise() * 0.105) * load);
      flutter = Math.max(flutter, 0.45 * boost);
    }
    if (next.load < command.load - 0.23 && boost > 0.22 && rpm > 3300) {
      flutter = boost;
      burstTimer = Math.round(rate * 0.082);
      exhaustPop = Math.max(exhaustPop, 0.44 * boost);
      flutterPhase = 0;
    }
    command = next;
  }

  function render(left, right) {
    const c = command;
    const targetSpeed = Math.min(1.35, Math.abs(c.speed || 0) / 64);
    const rawSlip = Math.max(0, ((c.slip || 0) - 0.16) / 0.84);
    const squeal = rawSlip * saturate(Math.abs(c.speed || 0) / 10);
    for (let i = 0; i < left.length; i++) {
      rpm += revSmooth * ((c.rpm || 900) - rpm);
      load += smooth * ((c.load || 0) - load);
      slip += smooth * (squeal - slip);
      car += smooth * ((c.car || 0) - car);
      speed += smooth * (targetSpeed - speed);
      wet += smooth * ((c.wet || 0) - wet);
      const rev = saturate((rpm - 850) / 7500);
      boost += slow * (load * (0.21 + 0.79 * rev) - boost);
      const nl = noise();
      const nr = noise();
      const n = (nl + nr) * 0.5;
      idle += wobble * (n - idle);
      vacuum += slow * (n - vacuum);

      // Every 120 degrees of crank rotation a cylinder charges its primary
      crank += (rpm * (1 + variation + idle * (0.31 - 0.21 * load) + vacuum * (4.5 - 3.9 * rev)) * dt) / 20;
      if (crank >= 1) {
        crank -= 1;
        cylinder = (cylinder + 1) % 6;
        variation = noise() * (0.006 + 0.026 * (1 - load));
        fuel = (0.73 + 0.42 * load + 0.17 * rev) * sequence[cylinder] * (1 + noise() * (0.183 - 0.092 * load));
        if (cylinder & 1) spikeL += fuel;
        else spikeR += fuel;
        if (load < 0.075 && rev > 0.52 && noise() > 0.985) exhaustPop += 0.135;
      }
      spikeL *= pDecay;
      spikeR *= pDecay;
      pressureL += pRise * (spikeL - pressureL);
      pressureR += pRise * (spikeR - pressureR);
      const rawL = pressureL * (1 + nl * 0.51);
      const rawR = pressureR * (1 + nr * 0.54);
      const backL = pipeL(rawL);
      const backR = pipeR(rawR);
      const manifolds = rawL + rawR - 0.55 * (backL + backR);
      const banks = rawL - rawR + 0.59 * (backL - backR);
      const charge = manifolds + (0.52 - car * 0.46) * banks;
      const crankOrder = (cylinder + crank) / 3;
      const v6 = low(charge) * 1.18 + mid(charge) * 0.83 + growl(charge) * 0.68;
      const straightSix = tail(charge) * 0.81 + collector(charge) * 1.21 + longHeader(charge) * 1.08;
      const body = v6 + (straightSix - v6) * car;
      const intake = airbox(manifolds * (0.41 + 0.99 * load));
      const upper = rasp(charge) * (0.21 + 0.29 * rev + 0.16 * car);
      const torque = (0.153 + 0.346 * load + 0.106 * boost + 0.057 * rev) * (1 - shiftCut);
      shiftCut *= shiftRelease;
      const mechanical =
        (0.032 + car * 0.013) * wave(crankOrder) +
        0.021 * wave(crankOrder * 2) +
        (0.012 - 0.01 * car) * wave((cylinder + crank) * 0.5) +
        (0.008 + car * 0.012) * wave(crankOrder * 4);
      hum += air * (n - hum);
      const induction = chest(n) * 2.18 + intakeAir(n) * 1.31 + gearbox(n) * 0.27;
      const dry =
        clip((body + intake * 0.45 + upper + 0.19 * charge) * 2.28) * torque +
        mechanical * (0.62 + 0.63 * rev) +
        (induction + hum * 0.59) * (0.057 + torque * (0.39 + 0.47 * charge));
      const spread = 0.115 * torque;
      growlL += muffle * (dry + spread * (backL - backR + banks * 0.38) - growlL);
      growlR += muffle * (dry + spread * (backR - backL - banks * 0.38) - growlR);

      // Turbo spool, blow-off valve and upshift overrun pop
      turbinePhase += (730 + boost * 1755 + rev * 420) * dt;
      flutterPhase += (9 + flutter * 12) * dt;
      const hissBand = turbine(n);
      valve += road * (n - valve);
      const whistle = 0.012 * wave(turbinePhase) * boost + hissBand * boost * 0.128;
      const blowOff = (n - valve) * flutter * (0.205 + 0.154 * wave(flutterPhase));
      hiss += air * (n - hiss);
      if (burstTimer > 0 && --burstTimer === 0) burst = 0.37 + 0.11 * noise();
      const crackle = (exhaustPop + burst) * (hiss * 1.91 + n * 0.31 + 0.211 * wave(crankOrder * 0.5));
      burst *= shake;
      exhaustPop *= dBlast;
      flutter *= dChirp;

      // Rubber, drift squeal & braking scrub
      skidPitch += wobble * (nr - skidPitch);
      skidPhase += dt * (595 + 290 * slip + 260 * speed + 1650 * skidPitch);
      const squeak = wave(skidPhase) + 0.33 * wave(1.84 * skidPhase);
      const skid = slip * slip * (1 - 0.29 * wet);
      const scrub = rub(n) * 0.398 * slip + (0.153 * squeak + 0.029 * n) * skid;
      const rubberL = skidL(nl) * 1.12 * skid;
      const rubberR = skidR(nr) * 1.16 * skid;

      // Wind rush, tyre tread & wet-road spray/drizzle
      airL += air * (nl - airL);
      airR += air * (nr - airR);
      roadL += road * (nl - roadL);
      roadR += road * (nr - roadR);
      tireCycle += speed * 29.55 * dt;
      const wind = speed * (0.21 + 0.19 * speed);
      const spray = Math.sqrt(speed) * (0.065 + 0.118 * wet);
      const tread = speed * 0.013 * (wave(tireCycle * 2) + 0.66 * wave(tireCycle * 5));
      if (nl > 0.998) grainL = wet * nr * nr;
      if (nr > 0.998) grainR = wet * nl * nl;
      grainL *= dGrain;
      grainR *= dGrain;
      const drizzleL = dropsL(nl) * (0.043 * wet + 0.168 * grainL) + 0.059 * wet * roadL;
      const drizzleR = dropsR(nr) * (0.043 * wet + 0.168 * grainR) + 0.059 * wet * roadR;
      const weatherL = airL * wind + roadL * spray + drizzleL;
      const weatherR = airR * wind + roadR * spray + drizzleR;

      // Nearby pass-by resonance
      nearL += smooth * ((c.passL || 0) - nearL);
      nearR += smooth * ((c.passR || 0) - nearR);
      nearHz += smooth * ((c.passHz || 110) - nearHz);
      nearPhase += nearHz * dt;
      const passing =
        0.135 * wave(nearPhase) +
        0.079 * wave(nearPhase * 2) +
        0.037 * wave(nearPhase * 3) +
        0.37 * induction +
        0.48 * hum +
        0.11 * wet * valve;

      // Impacts
      impactPhase += (55 + 89 * impact) * dt;
      const crash = (thud(n) * 5.14 + crunch(n) * 2.26 + metal(n) * 1.32 + 0.60 * wave(impactPhase)) * impact + knock * 1.06 * n;
      impact *= dHit;
      knock *= dKnock;

      const center = whistle + blowOff + crackle + scrub + crash + tread;
      const outL = growlL + center + rubberL + weatherL + nearL * passing;
      const outR = growlR + center + rubberR + weatherR + nearR * passing;
      const lf = outL + 0.27 * wallL(outR);
      const rf = outR + 0.24 * wallR(outL);
      dcL += rumble * (lf - dcL);
      dcR += rumble * (rf - dcR);
      left[i] = clip(1.64 * (lf - dcL));
      right[i] = clip(1.64 * (rf - dcR));
    }
  }

  return { set, render };
}

function shutoAudioThread(make) {
  class Motor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.motor = make(sampleRate);
      this.port.onmessage = (e) => this.motor.set(e.data);
    }
    process(_inputs, outputs) {
      if (outputs[0] && outputs[0][0] && outputs[0][1]) {
        this.motor.render(outputs[0][0], outputs[0][1]);
      }
      return true;
    }
  }
  registerProcessor('shuto-motor', Motor);
}

const STRAIGHT_SIX_CARS = new Set([
  'apex_g82',
  'razor_f82',
  'scion_gt',
  'chevelle_ss',
  'coupe',
]);

export function createShutoAudioEngine() {
  let ctx = null;
  let gainNode = null;
  let node = null;
  let pushFn = null;
  let ready = false;
  let initializing = false;
  let carVoice = 0;
  let latestCmd = null;
  let isActive = false;
  let targetVol = 0.72;

  function syncGain() {
    if (!gainNode || !ctx) return;
    const g = isActive && !document.hidden ? targetVol : 0.0001;
    try {
      gainNode.gain.setTargetAtTime(g, ctx.currentTime, isActive ? 0.03 : 0.025);
    } catch {
      gainNode.gain.value = g;
    }
  }

  async function init(audioCtx, destNode) {
    if (!audioCtx || !destNode || ready || initializing) return ready;
    initializing = true;
    ctx = audioCtx;
    gainNode = ctx.createGain();
    gainNode.gain.value = 0.0001;
    gainNode.connect(destNode);

    if (ctx.audioWorklet && typeof window !== 'undefined' && window.AudioWorkletNode) {
      const code = `(${shutoAudioThread.toString()})(${makeShutoMotor.toString()});`;
      const isLocal = window.location?.protocol === 'file:';
      const url = isLocal
        ? `data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`
        : URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
        node = new window.AudioWorkletNode(ctx, 'shuto-motor', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        pushFn = (data) => node.port.postMessage(data);
      } catch (_err) {
        // Android WebView / local file policy fallback handled below
        node = null;
      } finally {
        if (!isLocal && typeof URL !== 'undefined') {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore
          }
        }
      }
    }

    if (!node && typeof ctx.createScriptProcessor === 'function') {
      try {
        const motor = makeShutoMotor(ctx.sampleRate);
        const proc = ctx.createScriptProcessor(2048, 0, 2);
        proc.onaudioprocess = (e) => {
          motor.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
        };
        node = proc;
        pushFn = (data) => motor.set(data);
      } catch (_err) {
        node = null;
      }
    }

    if (node) {
      node.connect(gainNode);
      ready = true;
      if (latestCmd && pushFn) pushFn(latestCmd);
      syncGain();
    }
    initializing = false;
    return ready;
  }

  function setCarVoice(carId) {
    carVoice = STRAIGHT_SIX_CARS.has(String(carId || '').toLowerCase()) ? 1 : 0;
  }

  function setActive(active, vol = 0.72) {
    isActive = Boolean(active);
    targetVol = Math.max(0.0001, Math.min(1.0, Number(vol) || 0.72));
    syncGain();
  }

  function push(cmd) {
    latestCmd = {
      rpm: Number.isFinite(cmd.rpm) ? cmd.rpm : 990,
      gear: Number.isFinite(cmd.gear) ? cmd.gear : 1,
      load: Number.isFinite(cmd.load) ? cmd.load : 0,
      speed: Number.isFinite(cmd.speed) ? cmd.speed : 0,
      slip: Number.isFinite(cmd.slip) ? cmd.slip : 0,
      wet: Number.isFinite(cmd.wet) ? cmd.wet : 0,
      car: cmd.car !== undefined ? cmd.car : carVoice,
      impact: Number.isFinite(cmd.impact) ? cmd.impact : 0,
      passL: Number.isFinite(cmd.passL) ? cmd.passL : 0,
      passR: Number.isFinite(cmd.passR) ? cmd.passR : 0,
      passHz: Number.isFinite(cmd.passHz) ? cmd.passHz : 110,
    };
    if (ready && pushFn) {
      pushFn(latestCmd);
    }
  }

  function dispose() {
    isActive = false;
    ready = false;
    pushFn = null;
    try {
      if (node) node.disconnect();
    } catch {}
    try {
      if (gainNode) gainNode.disconnect();
    } catch {}
    node = null;
    gainNode = null;
  }

  return {
    init,
    push,
    setActive,
    setCarVoice,
    isReady: () => ready,
    dispose,
  };
}
