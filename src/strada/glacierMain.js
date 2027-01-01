/**
 * CHASE MASTER — Standalone AAA Engine for GLACIER PASS (12 m Wide Snow Summit)
 *
 * Uses Strada's FULL rendering pipeline (LightRig, makeSky, SunCache real WebGL2
 * `sampler2DShadow` shadows, surfaceMaterials road/hill PBR + snow shoulders,
 * live planar mirrorTex reflections, Rainfall 3D snowflakes, Optics bloom/AA/tone-map)
 * on a 100% original 6.0 km, 12.0 m wide alpine route built from ALL 11 uploaded
 * alpine GLB assets (`/models/glacier/*.glb`).
 */
import * as T from 'three';
import { LightRig, makeSky, common, surfaceFiles, fetchMaps, snapShadow } from './light.js';
import { surfaceMaterials } from './surface.js';
import { SunCache } from './sun-cache.js';
import { Rainfall } from './weather.js';
import { Optics } from './optics.js';
import { AudioDirector } from './audio.js';
import { detectDeviceTier } from './fidelity.js';
import { boscoData } from './bosco.js';
import { ondaData } from './onda.js';
import { handheld, SurfaceImages } from './surface-images.js';
import './style.css';
import { icon } from './icons.js';
import { dial, outlinedSpeed, startAngle, sweep } from './instruments.js';
import { buildGlacierWorld } from './glacierWorld.js';
import { createGlacierHelicopter } from './glacierHeli.js';
import {
  LENGTH,
  PAVE,
  clamp,
  smooth,
  heading,
  grade,
  bank,
  curve,
  roadPoint,
  tunnelShade,
  stageAt,
  sections,
  timeStr,
} from './glacierRoute.js';
import {
  createGlbLightRig,
  buildGlbEnvTexture,
  syncGlbLightRig,
  loadGlbVisualCar,
} from './glbCarAdapter.js';
import {
  resolveRaceRosterEntry,
  getSavedEquippedCarKey,
  getSavedEquippedPaintHex,
  getRivalGlbConfig,
} from './cmRoster.js';
import { vehicleData, Motor, lineup } from './motor.js';

function createRenderTarget(w, h, depth = false, mips = false) {
  return new T.WebGLRenderTarget(w, h, {
    generateMipmaps: mips,
    minFilter: mips ? T.LinearMipmapLinearFilter : T.LinearFilter,
    depthBuffer: true,
    depthTexture: depth ? new T.DepthTexture(w, h, T.UnsignedIntType) : null,
  });
}

function makeDummyColorTex() {
  const data = new Uint8Array([255, 255, 255, 255]);
  const t = new T.DataTexture(data, 1, 1);
  t.needsUpdate = true;
  return t;
}

function makeDummySoilTex() {
  const data = new Uint8Array([128, 128, 0, 0]);
  const t = new T.DataTexture(data, 1, 1);
  t.needsUpdate = true;
  return t;
}

function makeDummyTransparentTex() {
  const data = new Uint8Array([0, 0, 0, 0]);
  const t = new T.DataTexture(data, 1, 1);
  t.needsUpdate = true;
  return t;
}

let activeGlacierCleanup = null;

function backToLobby() {
  try {
    sessionStorage.removeItem('cm_launch_glacier');
    sessionStorage.removeItem('cm_launch_strada');
    sessionStorage.removeItem('cm_strada_launch');
  } catch {
    // ignore
  }
  try {
    const veil = document.createElement('div');
    veil.style.cssText =
      'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#070a10;color:#fff;font-family:Orbitron,system-ui,sans-serif;font-size:13px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;';
    veil.textContent = 'Returning to Lobby...';
    document.body.appendChild(veil);
  } catch {
    // ignore
  }
  try {
    activeGlacierCleanup?.();
    activeGlacierCleanup = null;
  } catch {
    // ignore
  }
  const url = new URL(window.location.href);
  url.searchParams.delete('mode');
  setTimeout(() => window.location.replace(url.toString()), 16);
}

const STRADA_SAVE_KEY = 'strada-passo-sera-1';

function loadStradaPrefs() {
  const defaults = {
    muted: false,
    sfx: 0.85,
    music: 0,
    camera: 0,
    imperial: false,
    steering: 1, // 0 = Slider, 1 = Buttons
    quality: 0,  // 0 = Auto, 1 = Low, 2 = Medium, 3 = High
    sky: 1,      // 1 = Afternoon, 2 = Sunset
    glacierSky: 0, // 0 = Dynamic 2km, 1 = Day, 2 = Sunset, 3 = Night
    fps: false,
    assist: 0,
  };
  try {
    const raw = JSON.parse(localStorage.getItem(STRADA_SAVE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        ...defaults,
        muted: Boolean(raw.muted),
        sfx: typeof raw.sfx === 'number' && Number.isFinite(raw.sfx) ? clamp(raw.sfx, 0, 1) : defaults.sfx,
        music: typeof raw.music === 'number' && Number.isFinite(raw.music) ? clamp(raw.music, 0, 1) : defaults.music,
        camera: Number.isInteger(raw.camera) ? clamp(raw.camera, 0, 3) : defaults.camera,
        imperial: Boolean(raw.imperial),
        steering: raw.steering === 0 ? 0 : 1,
        quality: Number.isInteger(raw.quality) ? clamp(raw.quality, 0, 3) : defaults.quality,
        sky: raw.sky === 2 ? 2 : 1,
        glacierSky: Number.isInteger(raw.glacierSky) ? clamp(raw.glacierSky, 0, 3) : 0,
        fps: Boolean(raw.fps),
        assist: raw.assist === 1 ? 1 : 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

function saveStradaPrefs(prefs) {
  try {
    const existing = JSON.parse(localStorage.getItem(STRADA_SAVE_KEY) || '{}') || {};
    localStorage.setItem(STRADA_SAVE_KEY, JSON.stringify({ ...existing, ...prefs }));
  } catch {
    // ignore storage errors
  }
}

function buildGlacierHud(prefs, redline = 8200) {
  const hud = document.createElement('main');
  hud.id = 'hud';
  hud.className = 'inEvent';
  hud.style.cssText = 'position:fixed;inset:0;z-index:20;pointer-events:none;user-select:none;-webkit-user-select:none;';
  const unitLbl = prefs.imperial ? 'mph' : 'km/h';
  const waypoint = `<svg viewBox="0 0 24 24" fill="none" class="waypoint" aria-hidden="true" style="width:1em;height:1em;flex:none;color:#7dd3fc;"><path d="M12 1.65 22.35 12 12 22.35 1.65 12Z" stroke="currentColor" stroke-width="2.35"/><path d="M12 8.95 15.05 12 12 15.05 8.95 12Z" fill="currentColor"/></svg>`;
  hud.innerHTML = `
    <div class="objective" style="display:flex;align-items:flex-start;gap:14px;">
      <aside id="standing" style="padding-right:12px;border-right:1px solid rgba(255,255,255,0.2);">
        <span>Position</span>
        <div id="glPos"><strong style="font-size:2em;line-height:1;">6</strong><small>/ 6</small></div>
      </aside>
      <div class="routeUnit">
        <div class="objectiveTitle">
          <span>GLACIER PASS</span>
          <span class="trackRule"><i id="glProgress" style="transform:scaleX(0.01);transform-origin:left;"></i></span>
        </div>
        <div class="nextLeg">${waypoint}<span id="glSec">Glacier Basin · 6.0 km left</span></div>
        <div id="glPhase" style="margin-top:4px;font-size:10px;letter-spacing:0.14em;font-weight:800;color:#7dd3fc;text-transform:uppercase;">DAY · 6.0 KM</div>
      </div>
    </div>

    <div class="corner" style="display:flex;align-items:flex-start;gap:16px;">
      <aside id="timer" style="text-align:right;">
        <span id="discipline">Road race</span>
        <strong id="glTime">00:00.000</strong>
        <small id="glFps" style="display:${prefs.fps ? 'block' : 'none'};color:#4ade80;font-weight:700;margin-top:2px;">-- FPS</small>
      </aside>
      <div class="quick" style="pointer-events:auto;">
        <button id="glCamBtn" type="button" class="tapCamera" style="display:grid;" aria-label="Change camera" title="Camera · C">${icon('view', 18)}</button>
        <button id="glMuteBtn" type="button" aria-label="Toggle audio" title="Toggle audio">${icon(prefs.muted ? 'muted' : 'volume', 19)}</button>
        <button id="glResetBtn" type="button" aria-label="Restart race" title="Restart">${icon('restart', 18)}</button>
        <i></i>
        <button id="glSetBtn" type="button" aria-label="Pause and settings" title="Pause · Escape">${icon('pause', 18)}</button>
      </div>
    </div>

    <div id="glDriftBadge" style="display:none;position:fixed;top:max(68px,calc(env(safe-area-inset-top) + 56px));left:50%;transform:translateX(-50%);padding:4px 14px;border-radius:999px;background:rgba(249,115,22,0.22);backdrop-filter:blur(6px);border:1px solid rgba(251,146,60,0.75);color:#fed7aa;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;letter-spacing:0.16em;pointer-events:none;">DRIFT +NOS</div>

    <div class="navigator" style="position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(96px,env(safe-area-inset-bottom));width:112px;height:112px;">
      <canvas id="glMap" width="112" height="112" style="width:100%;height:100%;border-radius:50%;border:1px solid rgba(255,255,255,0.28);background:rgba(8,12,18,0.62);backdrop-filter:blur(6px);pointer-events:none;"></canvas>
    </div>

    <div class="instruments" style="position:fixed;right:max(14px,env(safe-area-inset-right));bottom:max(106px,env(safe-area-inset-bottom));font-size:clamp(108px,19vw,152px);pointer-events:none;">
      ${dial(redline)}
      <span id="glGear" style="position:absolute;left:50%;top:18%;transform:translateX(-50%);font-size:0.13em;font-weight:700;color:#ffb951;letter-spacing:0.06em;">1</span>
      <svg id="glSpeedFace" viewBox="-78 -36 156 72" fill="none" stroke="currentColor" stroke-width="5.66" stroke-linecap="butt" stroke-linejoin="round" aria-hidden="true" style="position:absolute;left:50%;top:47%;width:0.56em;height:0.26em;transform:translate(-50%,-50%);color:#fff;filter:drop-shadow(0 2px 6px rgba(0,0,0,0.65));"></svg>
      <span id="glSpeed" hidden>0</span>
      <span id="glUnit" style="position:absolute;left:50%;top:64%;transform:translateX(-50%);font-size:0.075em;font-weight:600;letter-spacing:0.12em;color:rgba(255,255,255,0.72);text-transform:uppercase;">${unitLbl}</span>
      <div style="position:absolute;left:50%;top:77%;transform:translateX(-50%);width:0.54em;height:4px;border-radius:999px;background:rgba(255,255,255,0.18);overflow:hidden;">
        <div id="glNitroBar" style="height:100%;width:100%;background:linear-gradient(90deg,#38bdf8,#ff6b00);"></div>
      </div>
    </div>

    <div id="glSteerBtns" style="position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));display:${prefs.steering === 1 ? 'flex' : 'none'};gap:10px;pointer-events:auto;z-index:26;">
      <button id="glLeft" type="button" aria-label="Steer left" style="width:74px;height:66px;border-radius:14px;background:rgba(12,16,22,0.52);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,0.34);color:#fff;display:grid;place-items:center;touch-action:none;pointer-events:auto;-webkit-tap-highlight-color:transparent;">${icon('left', 30)}</button>
      <button id="glRight" type="button" aria-label="Steer right" style="width:74px;height:66px;border-radius:14px;background:rgba(12,16,22,0.52);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,0.34);color:#fff;display:grid;place-items:center;touch-action:none;pointer-events:auto;-webkit-tap-highlight-color:transparent;">${icon('arrow', 30)}</button>
    </div>

    <div id="glSteerSlider" style="position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(18px,env(safe-area-inset-bottom));display:${prefs.steering === 0 ? 'flex' : 'none'};align-items:center;justify-content:center;width:168px;height:56px;border-radius:14px;background:rgba(12,16,22,0.52);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,0.34);pointer-events:auto;touch-action:none;z-index:26;">
      <div style="width:128px;height:3px;border-radius:999px;background:rgba(255,255,255,0.32);position:relative;pointer-events:none;">
        <div id="glSliderKnob" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,0.92);border:2px solid #0b0d12;box-shadow:0 2px 10px rgba(0,0,0,0.45);"></div>
      </div>
    </div>

    <div style="position:fixed;right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));display:flex;align-items:flex-end;gap:8px;pointer-events:auto;z-index:26;">
      <button id="glNitro" type="button" style="width:54px;height:54px;border-radius:12px;background:rgba(14,165,233,0.22);backdrop-filter:blur(6px);border:1px solid rgba(125,211,252,0.65);color:#e0f2fe;font-family:Orbitron,sans-serif;font-size:10px;font-weight:800;letter-spacing:0.06em;touch-action:none;pointer-events:auto;-webkit-tap-highlight-color:transparent;">NOS</button>
      <button id="glDrift" type="button" style="width:54px;height:54px;border-radius:12px;background:rgba(249,115,22,0.20);backdrop-filter:blur(6px);border:1px solid rgba(251,146,60,0.65);color:#ffedd5;font-family:Orbitron,sans-serif;font-size:10px;font-weight:800;letter-spacing:0.06em;touch-action:none;pointer-events:auto;-webkit-tap-highlight-color:transparent;">DRF</button>
      <button id="glBrake" type="button" aria-label="Brake" style="width:62px;height:66px;border-radius:12px;background:rgba(12,16,22,0.56);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,0.34);color:#fff;display:grid;place-items:center;touch-action:none;pointer-events:auto;-webkit-tap-highlight-color:transparent;"><svg viewBox="0 0 58 49" fill="none" stroke="currentColor" stroke-width="2.4" style="width:36px;height:30px;" aria-hidden="true"><rect x="3" y="6" width="52" height="37" rx="7"/><path d="M13 17h32M13 24.5h32M13 32h32"/></svg></button>
      <button id="glGas" type="button" aria-label="Accelerate" style="width:62px;height:82px;border-radius:12px;background:rgba(255,255,255,0.88);backdrop-filter:blur(6px);border:1px solid #fff;color:#0a0d12;display:grid;place-items:center;touch-action:none;pointer-events:auto;-webkit-tap-highlight-color:transparent;"><svg viewBox="0 0 46 72" fill="none" stroke="currentColor" stroke-width="2.6" style="width:34px;height:52px;" aria-hidden="true"><rect x="7" y="3" width="32" height="66" rx="8"/><path d="M16 14v44m7-44v44m7-44v44"/></svg></button>
    </div>

    <div id="glSettings" style="display:none;position:fixed;inset:0;z-index:35;align-items:center;justify-content:center;background:rgba(6,10,16,0.78);backdrop-filter:blur(12px);pointer-events:auto;">
      <div style="width:min(372px,92vw);max-height:88vh;overflow-y:auto;background:rgba(12,16,22,0.96);border:1px solid rgba(255,255,255,0.18);border-radius:14px;padding:18px 20px;box-shadow:0 24px 60px rgba(0,0,0,0.68);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:12px;">
          <div>
            <div style="font-size:9px;letter-spacing:0.18em;color:#ff6b00;font-weight:800;">CHASE MASTER · PAUSED</div>
            <div style="font-family:Orbitron,sans-serif;font-size:15px;font-weight:900;color:#fff;">SETTINGS</div>
          </div>
          <button id="glSetClose" type="button" style="padding:8px 15px;border-radius:8px;background:#ff6b00;color:#0b0d12;border:0;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;cursor:pointer;touch-action:manipulation;">RESUME</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
          <button id="glOptMute" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;cursor:pointer;"><span>Sound</span><b style="color:#ffb951;">ON</b></button>
          <label style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;">
            <span>Engine & Road</span>
            <input id="glOptSfx" type="range" min="0" max="100" value="${Math.round(prefs.sfx * 100)}" style="width:120px;accent-color:#ff6b00;" />
          </label>
          <button id="glOptSteer" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;cursor:pointer;"><span>Steering</span><b style="color:#ffb951;">Buttons</b></button>
          <button id="glOptCam" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;cursor:pointer;"><span>Camera</span><b style="color:#ffb951;">Chase</b></button>
          <button id="glOptUnits" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;cursor:pointer;"><span>Speed Units</span><b style="color:#ffb951;">KM/H</b></button>
          <button id="glOptQual" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;cursor:pointer;"><span>Graphics</span><b style="color:#ffb951;">Auto</b></button>
          <button id="glOptSky" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;cursor:pointer;"><span>Lighting</span><b style="color:#ffb951;">Dynamic 2km</b></button>
          <button id="glOptFps" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.11);color:#fff;font-weight:600;cursor:pointer;"><span>Show FPS</span><b style="color:#ffb951;">OFF</b></button>
        </div>
        <div style="display:flex;gap:8px;margin-top:14px;">
          <button id="glSetRestart" type="button" style="flex:1;padding:10px;border-radius:8px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.22);color:#fff;font-family:Orbitron,sans-serif;font-size:10px;font-weight:800;cursor:pointer;">RESTART</button>
          <button id="glSetLobby" type="button" style="flex:1;padding:10px;border-radius:8px;background:#ff6b00;border:0;color:#0b0d12;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;cursor:pointer;">LOBBY</button>
        </div>
      </div>
    </div>

    <div id="glFinish" style="display:none;position:fixed;inset:0;z-index:36;align-items:center;justify-content:center;background:rgba(6,10,16,0.76);backdrop-filter:blur(10px);pointer-events:auto;">
      <div style="background:rgba(12,16,22,0.96);border:1px solid rgba(255,255,255,0.22);border-radius:16px;padding:24px 30px;text-align:center;min-width:264px;">
        <div style="font-size:10px;letter-spacing:0.2em;color:#7dd3fc;font-weight:800;">GLACIER PASS COMPLETE</div>
        <div id="glFinPos" style="font-family:Orbitron,sans-serif;font-style:italic;font-weight:900;font-size:38px;color:#ff6b00;margin:4px 0;">P1</div>
        <div id="glFinTime" style="font-family:Orbitron,sans-serif;font-size:16px;color:#f8fafc;margin-bottom:14px;">00:00.000</div>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button id="glFinRetry" type="button" style="padding:10px 18px;border-radius:8px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.26);color:#fff;font-family:Orbitron,sans-serif;font-weight:800;font-size:11px;cursor:pointer;">RACE AGAIN</button>
          <button id="glFinLobby" type="button" style="padding:10px 18px;border-radius:8px;background:#ff6b00;color:#0b0d12;font-family:Orbitron,sans-serif;font-weight:900;font-size:11px;border:0;cursor:pointer;">LOBBY</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(hud);
  return hud;
}

function drawMinimap(ctx, playerD, playerL, rivals) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2 + 12);
  const scale = 0.24;
  const pRef = roadPoint(playerD, 0, 0);
  const a = heading(playerD);
  const ca = Math.cos(-a);
  const sa = Math.sin(-a);

  const toMap = (wx, wz) => {
    const dx = wx - pRef.x;
    const dz = wz - pRef.z;
    return [(dx * ca - dz * sa) * scale, (dx * sa + dz * ca) * scale];
  };

  ctx.beginPath();
  ctx.strokeStyle = 'rgba(148,163,184,0.85)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let off = -120; off <= 320; off += 14) {
    const pt = roadPoint(clamp(playerD + off, 0, LENGTH), 0, 0);
    const [mx, my] = toMap(pt.x, pt.z);
    if (off === -120) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  }
  ctx.stroke();

  for (const r of rivals) {
    if (Math.abs(r.d - playerD) > 350) continue;
    const rp = roadPoint(r.d, r.l, 0);
    const [mx, my] = toMap(rp.x, rp.z);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const pp = roadPoint(playerD, playerL, 0);
  const [px, py] = toMap(pp.x, pp.z);
  ctx.fillStyle = '#ff6b00';
  ctx.beginPath();
  ctx.moveTo(px, py - 6);
  ctx.lineTo(px + 4.5, py + 4);
  ctx.lineTo(px - 4.5, py + 4);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

export async function mountGlacierStandalone() {
  let launchCfg = {};
  try {
    const raw = sessionStorage.getItem('cm_strada_launch');
    if (raw) {
      launchCfg = JSON.parse(raw);
      sessionStorage.removeItem('cm_strada_launch');
    }
  } catch {
    // ignore
  }

  document.title = 'CHASE MASTER · GLACIER PASS';
  document.body.innerHTML = `
    <canvas id="glacierCanvas" style="position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none;"></canvas>
    <div id="glLoad" style="position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#070a10;color:#fff;font-family:Orbitron,sans-serif;">
      <div style="font-size:10px;letter-spacing:0.28em;color:#7dd3fc;font-weight:800;">CHASE MASTER · ORIGINAL TRACK</div>
      <div style="font-style:italic;font-weight:900;font-size:clamp(28px,6vw,48px);margin-top:6px;">GLACIER <span style="color:#ff6b00;">PASS</span></div>
      <div style="font-size:11px;color:rgba(255,255,255,0.65);margin-top:6px;letter-spacing:0.14em;">12M WIDE · 6.0 KM · SNOW SUMMIT</div>
      <div style="width:220px;height:4px;border-radius:999px;background:rgba(255,255,255,0.14);overflow:hidden;margin-top:20px;">
        <div id="glLoadBar" style="height:100%;width:10%;background:linear-gradient(90deg,#38bdf8,#ff6b00);transition:width .18s;"></div>
      </div>
      <div id="glLoadMsg" style="font-size:10px;color:rgba(255,255,255,0.6);margin-top:10px;font-family:'Plus Jakarta Sans',sans-serif;">Preparing winter engine...</div>
    </div>
  `;

  const canvas = document.getElementById('glacierCanvas');
  const loadEl = document.getElementById('glLoad');
  const loadBar = document.getElementById('glLoadBar');
  const loadMsg = document.getElementById('glLoadMsg');
  const setProgress = (pct, msg) => {
    if (loadBar) loadBar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    if (loadMsg) loadMsg.textContent = msg;
  };

  try {
    const renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    renderer.setClearColor(0x9fb5c9);

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(56, Math.max(0.5, window.innerWidth / Math.max(1, window.innerHeight)), 0.25, 4200);
    for (let l = 1; l <= 8; l++) camera.layers.enable(l);

    setProgress(16, 'Loading winter PBR textures...');
    const isHandheld = handheld(
      globalThis.matchMedia?.('(pointer:coarse)').matches,
      window.innerWidth,
      window.innerHeight
    );
    const deviceTier = detectDeviceTier(renderer.getContext(), isHandheld);
    const images = new SurfaceImages(isHandheld, 0, renderer.capabilities.maxTextureSize);
    const [maps, loam, windTable] = await Promise.all([
      fetchMaps([...surfaceFiles, 'botany.webp'], undefined, images),
      boscoData(),
      ondaData(),
    ]);
    maps.bosco = { value: loam };
    maps.onda = { value: windTable };
    maps.signs = { value: makeDummyColorTex() };

    const prefs = loadStradaPrefs();
    const rig = new LightRig(maps);
    const u = rig.u;
    // Bind ALL Strada shader uniforms declared in soil-view.js, surface.js & light.js
    // so WebGL2 never sees an unbound/null sampler2D on mobile Adreno/Mali GPUs!
    const dummySoil = makeDummySoilTex();
    const dummyLago = makeDummyTransparentTex();
    u.soilMap = { value: dummySoil };
    u.soilFrame = { value: new T.Vector4(0, 0, 1, 1) };
    u.lagoMap = { value: dummyLago };
    u.lagoVP = { value: new T.Matrix4() };
    u.crashLight = { value: new T.Vector4(0, 0, 0, 0) };
    // Extend terrainReach so mountains fade smoothly into alpine mist instead of dithering mid-frame
    u.terrainReach.value.set(deviceTier === 'budget' ? 1350 : 1700, deviceTier === 'budget' ? 580 : 760);
    rig.weather = 4; // Crisp alpine Snow Mode!
    rig.style = prefs.glacierSky === 2 ? 'sunset' : 'afternoon';
    u.arcticNight.value = prefs.glacierSky === 3 ? 1 : 0;
    rig.update(0, 0);

    // REAL WebGL2 `sampler2DShadow` DepthTexture (LessEqualCompare) via SunCache!
    const sunCache = new SunCache();
    sunCache.resolution = deviceTier === 'budget' ? 768 : isHandheld ? 1024 : 1536;
    u.shadeDepth.value = sunCache.maps[0].depthTexture;
    u.shadeLast.value = sunCache.maps[0].depthTexture;
    u.shadePixel.value = 1 / sunCache.resolution;
    const sunCam = new T.OrthographicCamera(-95, 95, 95, -95, 2, 460);
    sunCam.layers.enable(0);
    sunCam.layers.enable(2);
    sunCam.layers.enable(5);
    const sunFocus = new T.Vector3();
    let lightMark = -Infinity;

    // Real Strada sky dome & live GPU-instanced 3D snowflakes
    const sky = makeSky(u);
    scene.add(sky);
    const snowfall = new Rainfall(scene, u);

    // Real planar wet/icy mirror reflection target (smartly sized by device tier!)
    const mirW = deviceTier === 'budget' ? 320 : isHandheld ? 512 : 768;
    const mirH = deviceTier === 'budget' ? 180 : isHandheld ? 288 : 432;
    const mirrorTex = createRenderTarget(mirW, mirH, false, true);
    const mirrorCam = new T.PerspectiveCamera();
    mirrorCam.layers.enable(0);
    mirrorCam.layers.enable(3);
    mirrorCam.layers.enable(4);
    mirrorCam.layers.enable(5);
    u.mirrorMap.value = mirrorTex.texture;

    // Amortized 1-face-per-frame CubeCamera reflection probe (ZERO 6-face stall freezes!)
    const cubeTarget = new T.WebGLCubeRenderTarget(128, {
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    });
    const cubeCam = new T.CubeCamera(0.25, 1800, cubeTarget);
    cubeCam.layers.enable(0);
    cubeCam.layers.enable(3);
    cubeCam.children.forEach((c) => c.layers.enable(3));
    u.probe.value = cubeTarget.texture;
    let probeMark = -Infinity;
    let probeFace = 0;

    // Light rig & PMREM reflections for GLB supercars AND real alpine GLB world assets
    const glbLightRig = createGlbLightRig(scene);
    let glbEnvTex = null;
    try {
      const env = buildGlbEnvTexture(renderer);
      glbEnvTex = env.envTex;
      scene.environment = glbEnvTex;
    } catch {
      // ignore
    }

    setProgress(32, 'Loading alpine GLB models...');
    const materials = surfaceMaterials(u);
    const world = await buildGlacierWorld(materials, glbEnvTex, (frac, fileName) => {
      setProgress(32 + Math.round(frac * 46), `Placing ${fileName.replace('.glb', '').replaceAll('_', ' ')}...`);
    });
    const roadMesh = world.getObjectByName('GlacierRoad12m');
    scene.add(world);
    // Living flying chase helicopter with spinning rotors, searchlight cone & rotor chop audio
    const chaseHeli = createGlacierHelicopter(scene, glbEnvTex);

    // Load player car (supports ALL 16 Chase Master cars — 13 GLB + 3 Strada `.car`!)
    const requestedKey = launchCfg?.carKey || getSavedEquippedCarKey();
    const carEntry = resolveRaceRosterEntry(requestedKey, Number.isInteger(launchCfg?.car) ? launchCfg.car : 0);
    const launchPaint =
      launchCfg?.paintHex !== undefined ? launchCfg.paintHex : getSavedEquippedPaintHex(carEntry.key);
    const validPaintHex =
      typeof launchPaint === 'string' && /^#[0-9a-f]{6}$/i.test(launchPaint) ? launchPaint : null;

    setProgress(82, `Loading ${carEntry.name}...`);
    let playerCarObj = null;
    let playerGlb = null;
    let playerMotor = null;

    if (carEntry.isGlb) {
      playerGlb = await loadGlbVisualCar(carEntry.key, {
        paintHex: validPaintHex || carEntry.defaultPaint || null,
        targetLengthM: carEntry.targetLengthM,
        layer: 2,
        envTex: glbEnvTex,
      });
      playerCarObj = playerGlb.root;
      scene.add(playerCarObj);
    } else {
      const vData = await vehicleData(carEntry.baseId);
      playerMotor = new Motor(vData, u, common, lineup[carEntry.baseId].tint, vData);
      if (validPaintHex) {
        playerMotor.params.paintRGB.value.set(validPaintHex);
      }
      playerMotor.traverse((o) => o.layers.set(2));
      playerCarObj = playerMotor;
      scene.add(playerMotor);
    }

    // Spawn 5 AI Rivals across the 12 m road grid
    const rivals = Array.from({ length: 5 }, (_, i) => ({
      grid: i + 1,
      d: 18 + (2 - (i >> 1)) * 18,
      l: (i % 2 === 0 ? -1 : 1) * (2.2 + (i % 3) * 0.45),
      vel: 0,
      targetSpeed: 54 + (4 - i) * 3.4,
      yaw: 0,
      steer: 0,
      roll: 0,
      pitch: 0,
      glb: null,
      fallback: null,
      finished: false,
      finishTime: null,
    }));

    // Instant lightweight Strada fallback shells + sequential single-flight GLB rival queue (no race-entry freeze!)
    const rivalBaseData = await vehicleData(0, true).catch(() => null);
    for (const r of rivals) {
      if (rivalBaseData) {
        const m = new Motor(rivalBaseData, u, common, r.grid % 6);
        m.traverse((o) => o.layers.set(5));
        m.position.copy(roadPoint(r.d, r.l, 0.01));
        r.fallback = m;
        scene.add(m);
      }
    }

    const loadRivalsSequentially = async () => {
      for (const r of rivals) {
        const cfg = getRivalGlbConfig(r.grid, carEntry.key);
        try {
          const glb = await loadGlbVisualCar(cfg.key, {
            paintHex: cfg.paintHex,
            targetLengthM: cfg.targetLengthM,
            layer: 5,
            envTex: glbEnvTex,
          });
          r.glb = glb;
          scene.add(glb.root);
          if (r.fallback) r.fallback.visible = false;
        } catch {
          // Keep Strada fallback mesh cleanly
        }
        await new Promise((res) => setTimeout(res, 350));
      }
    };
    loadRivalsSequentially();

    // Optics post-process (Strada tone-mapping, bloom & crisp AA)
    const mainTarget = createRenderTarget(2, 2, true);
    const optics = new Optics(mainTarget, u);

    const qualityDprCap = () => {
      if (prefs.quality === 1) return deviceTier === 'budget' ? 0.78 : isHandheld ? 0.92 : 1.05;
      if (prefs.quality === 2) return deviceTier === 'budget' ? 0.95 : isHandheld ? 1.2 : 1.4;
      if (prefs.quality === 3) return deviceTier === 'budget' ? 1.08 : isHandheld ? 1.42 : 1.75;
      return deviceTier === 'budget' ? 0.92 : deviceTier === 'mid' ? 1.28 : 1.6;
    };
    const resize = () => {
      const w = Math.max(2, window.innerWidth);
      const h = Math.max(2, window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, qualityDprCap());
      const rw = Math.round(w * dpr);
      const rh = Math.round(h * dpr);
      renderer.setSize(rw, rh, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      mainTarget.setSize(rw, rh);
      optics.resize(rw, rh, 1, rw, rh);
    };
    resize();
    window.addEventListener('resize', resize);

    const shadowDepthMat = new T.MeshDepthMaterial({
      side: T.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 2.5,
      polygonOffsetUnits: 3.0,
    });
    shadowDepthMat.depthPacking = T.BasicDepthPacking;
    shadowDepthMat.colorWrite = false;
    const renderSunShadow = (d, carPos, time, force) => {
      const req = sunCache.begin(d, lightMark, 1.0, time, force, false);
      sunCache.advance(u, d, time, !!req);
      if (!req) return;
      const target = req.target;
      sunFocus.copy(carPos).addScaledVector(u.playerDir.value, 28);
      sunCam.position.copy(sunFocus).addScaledVector(u.sun.value, 180);
      sunCam.lookAt(sunFocus);
      sunCam.updateMatrixWorld();
      sunCam.matrixWorldInverse.copy(sunCam.matrixWorld).invert();
      snapShadow(sunCam, target.width, target.height);
      sunCam.matrixWorldInverse.copy(sunCam.matrixWorld).invert();
      req.vp.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
      // Use override MeshDepthMaterial so Strada road/hill shaders NEVER trigger a WebGL2 feedback loop!
      const prevOverride = scene.overrideMaterial;
      const prevSkyVis = sky.visible;
      const prevRoadVis = roadMesh ? roadMesh.visible : false;
      sky.visible = false;
      if (roadMesh) roadMesh.visible = false;
      scene.overrideMaterial = shadowDepthMat;
      renderer.setRenderTarget(target);
      renderer.clear(true, true, false);
      renderer.render(scene, sunCam);
      scene.overrideMaterial = prevOverride;
      sky.visible = prevSkyVis;
      if (roadMesh) roadMesh.visible = prevRoadVis;
      if (req.complete(u)) lightMark = d;
    };

    setProgress(98, 'Warming snow shaders...');
    const startPos = roadPoint(0, 2.1, 0.01);
    u.playerPos.value.copy(startPos);
    u.playerDir.value.set(0, 0, -1);
    renderSunShadow(0, startPos, 0, true);
    setProgress(100, 'Ready at Glacier Basin!');

    const hud = buildGlacierHud(prefs);
    const elPos = hud.querySelector('#glPos');
    const elSec = hud.querySelector('#glSec');
    const elProgress = hud.querySelector('#glProgress');
    const elPhase = hud.querySelector('#glPhase');
    const elDriftBadge = hud.querySelector('#glDriftBadge');
    const elTime = hud.querySelector('#glTime');
    const elSpeed = hud.querySelector('#glSpeed');
    const elSpeedFace = hud.querySelector('#glSpeedFace');
    const elNeedle = hud.querySelector('#needle');
    const elRpmPath = hud.querySelector('#rpmPath');
    const elMuteBtn = hud.querySelector('#glMuteBtn');
    const elUnit = hud.querySelector('#glUnit');
    const elGear = hud.querySelector('#glGear');
    const elNitroBar = hud.querySelector('#glNitroBar');
    const elFps = hud.querySelector('#glFps');
    const elSteerBtns = hud.querySelector('#glSteerBtns');
    const elSteerSlider = hud.querySelector('#glSteerSlider');
    const elSliderKnob = hud.querySelector('#glSliderKnob');
    const elSettings = hud.querySelector('#glSettings');
    const elFinish = hud.querySelector('#glFinish');
    const elFinPos = hud.querySelector('#glFinPos');
    const elFinTime = hud.querySelector('#glFinTime');
    const mapCtx = hud.querySelector('#glMap').getContext('2d');
    if (elSpeedFace) elSpeedFace.innerHTML = outlinedSpeed(0);
    let lastHudSpeed = -1;

    const input = { left: false, right: false, sliderSteer: 0, gas: false, brake: false, drift: false, nitro: false };
    let camMode = clamp(prefs.camera, 0, 3);
    let paused = false;

    // Real Strada physical pipe-model AudioDirector (zero SHUTO whistle!) with distinct per-car voice mapping
    let audio = null;
    try {
      audio = new AudioDirector({
        muted: Boolean(prefs.muted),
        sfx: Number(prefs.sfx) || 0.85,
        music: Number(prefs.music) || 0,
        camera: camMode,
        track: 0,
        master: 1.0,
        engine: 1.0,
      });
      audio.surfaceMaps(maps, renderer, null).catch(() => {});
    } catch {
      audio = null;
    }
    const ensureAudioAwake = () => {
      try {
        if (!audio) return;
        if (!audio.ac || audio.ac.state !== 'running') {
          audio.start();
        }
        audio.paused(paused);
      } catch {
        // ignore audio unlock errors
      }
    };

    // Per-car distinct Strada engine voice & RPM tuning across all 16 cars (0=I6 Turbo 6S, 1=High-Rev V10 R, 2=Deep Classic 82)
    const STRADA_CAR_VOICE_MAP = {
      scion_gt: { id: 0, rpmMul: 1.02, gearSpan: 40, redline: 7800 },
      apex_g82: { id: 0, rpmMul: 1.06, gearSpan: 44, redline: 7600 },
      razor_f82: { id: 0, rpmMul: 1.08, gearSpan: 43, redline: 7900 },
      porsche_911: { id: 0, rpmMul: 1.12, gearSpan: 46, redline: 8200 },
      ferrari: { id: 1, rpmMul: 1.08, gearSpan: 48, redline: 8800 },
      mclaren_p1_gtr: { id: 1, rpmMul: 1.14, gearSpan: 50, redline: 8900 },
      lamborghini_aventador: { id: 1, rpmMul: 1.03, gearSpan: 49, redline: 8700 },
      valkyr_aero: { id: 1, rpmMul: 1.18, gearSpan: 52, redline: 9000 },
      solstice_ie: { id: 1, rpmMul: 1.15, gearSpan: 49, redline: 8900 },
      v12_goblin: { id: 1, rpmMul: 0.96, gearSpan: 47, redline: 8400 },
      lemans_proto: { id: 1, rpmMul: 1.00, gearSpan: 50, redline: 8600 },
      silver_arrow: { id: 2, rpmMul: 0.95, gearSpan: 46, redline: 7400 },
      chevelle_ss: { id: 2, rpmMul: 0.86, gearSpan: 48, redline: 6800 },
    };
    const carVoice = carEntry.isGlb
      ? (STRADA_CAR_VOICE_MAP[carEntry.key] || { id: 1, rpmMul: 1.0, gearSpan: 44, redline: 8200 })
      : { id: clamp(carEntry.baseId || 0, 0, 2), rpmMul: 1.0, gearSpan: 42, redline: carEntry.baseId === 1 ? 8850 : carEntry.baseId === 2 ? 7440 : 7850 };

    // Bulletproof multi-touch Android WebView binding (pointer events + touch fallback + window cleanup)
    const releaseAllFns = [];
    const bindHold = (id, key) => {
      const btn = hud.querySelector(id);
      if (!btn) return;
      const activeIds = new Set();
      let touchDown = 0;
      const syncBtn = () => {
        const down = activeIds.size > 0 || touchDown > 0;
        input[key] = down;
        btn.style.transform = down ? 'scale(0.93)' : 'scale(1)';
        btn.style.filter = down ? 'brightness(1.26)' : '';
      };
      btn.addEventListener('pointerdown', (e) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        ensureAudioAwake();
        activeIds.add(e.pointerId ?? 'p');
        syncBtn();
      }, { passive: false });
      const releasePtr = (e) => {
        if (e?.pointerId !== undefined) activeIds.delete(e.pointerId);
        else activeIds.clear();
        syncBtn();
      };
      btn.addEventListener('pointerup', releasePtr);
      btn.addEventListener('pointercancel', releasePtr);
      window.addEventListener('pointerup', releasePtr);
      window.addEventListener('pointercancel', releasePtr);

      // Native touch fallback for older Android WebViews where pointerup/capture misbehaves
      btn.addEventListener('touchstart', (e) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        ensureAudioAwake();
        touchDown = e.targetTouches ? e.targetTouches.length : 1;
        syncBtn();
      }, { passive: false });
      const endTouch = (e) => {
        touchDown = e.targetTouches ? e.targetTouches.length : 0;
        syncBtn();
      };
      btn.addEventListener('touchend', endTouch, { passive: true });
      btn.addEventListener('touchcancel', endTouch, { passive: true });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());

      releaseAllFns.push(() => {
        activeIds.clear();
        touchDown = 0;
        syncBtn();
      });
    };
    bindHold('#glLeft', 'left');
    bindHold('#glRight', 'right');
    bindHold('#glGas', 'gas');
    bindHold('#glBrake', 'brake');
    bindHold('#glDrift', 'drift');
    bindHold('#glNitro', 'nitro');

    // Strada-style steering slider binding (safe without fragile setPointerCapture)
    let sliderPointerId = null;
    const updateSlider = (clientX) => {
      const rect = elSteerSlider.getBoundingClientRect();
      const norm = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -1, 1);
      input.sliderSteer = Math.abs(norm) < 0.06 ? 0 : norm;
      elSliderKnob.style.left = `${50 + input.sliderSteer * 42}%`;
    };
    elSteerSlider.addEventListener('pointerdown', (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      ensureAudioAwake();
      sliderPointerId = e.pointerId;
      updateSlider(e.clientX);
    }, { passive: false });
    window.addEventListener('pointermove', (e) => {
      if (sliderPointerId === null || e.pointerId !== sliderPointerId) return;
      updateSlider(e.clientX);
    });
    const endSlider = (e) => {
      if (sliderPointerId === null || (e?.pointerId !== undefined && e.pointerId !== sliderPointerId)) return;
      sliderPointerId = null;
      input.sliderSteer = 0;
      elSliderKnob.style.left = '50%';
    };
    window.addEventListener('pointerup', endSlider);
    window.addEventListener('pointercancel', endSlider);

    window.addEventListener('keydown', (e) => {
      ensureAudioAwake();
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = true;
      if (e.code === 'Space') input.drift = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.nitro = true;
      if (e.code === 'KeyC') { camMode = (camMode + 1) % 4; prefs.camera = camMode; saveStradaPrefs(prefs); }
      if (e.code === 'Escape') {
        paused = !paused;
        elSettings.style.display = paused ? 'flex' : 'none';
        audio?.paused(paused);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = false;
      if (e.code === 'Space') input.drift = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.nitro = false;
    });

    const camLabels = ['Chase', 'Wide', 'Hood', 'Bumper'];
    const qualLabels = ['Auto', 'Low', 'Medium', 'High'];
    const skyLabels = ['Dynamic 2km', 'Day', 'Sunset', 'Night'];
    const syncSettingsUI = () => {
      hud.querySelector('#glOptMute b').textContent = prefs.muted ? 'OFF' : 'ON';
      if (elMuteBtn) {
        elMuteBtn.innerHTML = icon(prefs.muted ? 'muted' : 'volume', 19);
        elMuteBtn.setAttribute('aria-pressed', String(!prefs.muted));
      }
      hud.querySelector('#glOptSfx').value = String(Math.round(prefs.sfx * 100));
      hud.querySelector('#glOptSteer b').textContent = prefs.steering === 0 ? 'Slider' : 'Buttons';
      hud.querySelector('#glOptCam b').textContent = camLabels[camMode] || 'Chase';
      hud.querySelector('#glOptUnits b').textContent = prefs.imperial ? 'MPH' : 'KM/H';
      hud.querySelector('#glOptQual b').textContent = qualLabels[prefs.quality] || 'Auto';
      hud.querySelector('#glOptSky b').textContent = skyLabels[prefs.glacierSky] || 'Dynamic 2km';
      hud.querySelector('#glOptFps b').textContent = prefs.fps ? 'ON' : 'OFF';
      elSteerBtns.style.display = prefs.steering === 1 ? 'flex' : 'none';
      elSteerSlider.style.display = prefs.steering === 0 ? 'flex' : 'none';
      elUnit.textContent = prefs.imperial ? 'mph' : 'km/h';
      elFps.style.display = prefs.fps ? 'block' : 'none';
    };
    syncSettingsUI();

    const setPaused = (next) => {
      paused = Boolean(next);
      elSettings.style.display = paused ? 'flex' : 'none';
      for (const fn of releaseAllFns) fn();
      input.sliderSteer = 0;
      elSliderKnob.style.left = '50%';
      audio?.paused(paused);
    };
    const bindTap = (id, fn) => {
      const el = hud.querySelector(id);
      if (!el) return;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        ensureAudioAwake();
        fn();
      });
    };
    bindTap('#glSetBtn', () => setPaused(true));
    bindTap('#glSetClose', () => setPaused(false));
    bindTap('#glMuteBtn', () => {
      prefs.muted = !prefs.muted;
      if (audio) { audio.prefs.muted = prefs.muted; audio.apply(); }
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });
    bindTap('#glOptMute', () => {
      prefs.muted = !prefs.muted;
      if (audio) { audio.prefs.muted = prefs.muted; audio.apply(); }
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });
    hud.querySelector('#glOptSfx').addEventListener('input', (e) => {
      prefs.sfx = clamp(Number(e.target.value) / 100, 0, 1);
      if (audio) { audio.prefs.sfx = prefs.sfx; audio.apply(); }
      saveStradaPrefs(prefs);
    });
    bindTap('#glOptSteer', () => {
      prefs.steering = prefs.steering === 1 ? 0 : 1;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });
    bindTap('#glOptCam', () => {
      camMode = (camMode + 1) % 4;
      prefs.camera = camMode;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });
    bindTap('#glOptUnits', () => {
      prefs.imperial = !prefs.imperial;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });
    bindTap('#glOptQual', () => {
      prefs.quality = (prefs.quality + 1) % 4;
      saveStradaPrefs(prefs);
      resize();
      syncSettingsUI();
    });
    bindTap('#glOptSky', () => {
      prefs.glacierSky = (prefs.glacierSky + 1) % 4;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });
    bindTap('#glOptFps', () => {
      prefs.fps = !prefs.fps;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });

    const state = {
      d: 0,
      l: 2.1,
      vel: 0,
      latVel: 0,
      yaw: 0,
      steer: 0,
      pitch: 0,
      roll: 0,
      heave: 0,
      nitro: 1.0,
      time: 0,
      started: false,
      finished: false,
      brake: 0,
    };

    const resetRace = () => {
      state.d = 0;
      state.l = 2.1;
      state.vel = 0;
      state.latVel = 0;
      state.yaw = 0;
      state.steer = 0;
      state.pitch = 0;
      state.roll = 0;
      state.nitro = 1.0;
      state.time = 0;
      state.started = false;
      state.finished = false;
      elFinish.style.display = 'none';
      rivals.forEach((r, i) => {
        r.d = 18 + (2 - (i >> 1)) * 18;
        r.l = (i % 2 === 0 ? -1 : 1) * (2.2 + (i % 3) * 0.45);
        r.vel = 0;
        r.yaw = 0;
        r.finished = false;
        r.finishTime = null;
      });
    };

    bindTap('#glCamBtn', () => {
      camMode = (camMode + 1) % 4;
      prefs.camera = camMode;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    });
    bindTap('#glResetBtn', resetRace);
    bindTap('#glSetRestart', () => { setPaused(false); resetRace(); });
    bindTap('#glSetLobby', backToLobby);
    bindTap('#glFinRetry', resetRace);
    bindTap('#glFinLobby', backToLobby);

    setTimeout(() => {
      loadEl.remove();
    }, 280);

    let lastT = performance.now();
    let frame = 0;
    let alive = true;
    let rafId = 0;
    let audioWarned = false;
    let fpsAcc = 0;
    let fpsFrames = 0;

    // Pre-allocated scratch vectors (zero per-frame GC pauses on Android!)
    const _dir = new T.Vector3();
    const _lat = new T.Vector3();
    const _norm = new T.Vector3();
    const _plane = new T.Vector3();
    const _tmp = new T.Vector3();
    const _lookDir = new T.Vector3();
    const _upAxis = new T.Vector3(0, 1, 0);

    // Lightweight instanced drift smoke / snow spray pool (zero per-frame GC!)
    const SMOKE_COUNT = deviceTier === 'budget' ? 28 : 48;
    const smokeGeo = new T.PlaneGeometry(0.95, 0.95);
    const smokeCanvas = document.createElement('canvas');
    smokeCanvas.width = 64;
    smokeCanvas.height = 64;
    const sctx = smokeCanvas.getContext('2d');
    const sg = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    sg.addColorStop(0, 'rgba(235,244,255,0.62)');
    sg.addColorStop(0.5, 'rgba(210,226,245,0.28)');
    sg.addColorStop(1, 'rgba(200,220,240,0.0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);
    const smokeTex = new T.CanvasTexture(smokeCanvas);
    const smokeMat = new T.MeshBasicMaterial({
      map: smokeTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const smokeMesh = new T.InstancedMesh(smokeGeo, smokeMat, SMOKE_COUNT);
    smokeMesh.frustumCulled = false;
    smokeMesh.renderOrder = 4;
    scene.add(smokeMesh);
    const smokeData = Array.from({ length: SMOKE_COUNT }, () => ({
      pos: new T.Vector3(0, -999, 0),
      vel: new T.Vector3(),
      age: 99,
      life: 0.85,
      size: 0.8,
    }));
    let smokeCursor = 0;
    let smokeSpawnAcc = 0;
    const _smokeDummy = new T.Object3D();

    // Sleek feathered nitro exhaust flames anchored strictly to EVERY car's real exhaustSockets!
    const buildFlameSpriteTex = (coreHex, midHex, outerHex) => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
      g.addColorStop(0.0, coreHex);
      g.addColorStop(0.32, midHex);
      g.addColorStop(0.70, outerHex);
      g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      return t;
    };
    let flamePalette = { core: '#dbeafe', mid: '#2563eb', outer: 'rgba(30,58,138,0.55)' };
    try {
      const savedPersRaw = localStorage.getItem('the_race_3d_personalization_v1');
      if (savedPersRaw) {
        const parsed = JSON.parse(savedPersRaw);
        const fId = parsed?.[carEntry.key]?.nitroFlameColor;
        if (fId === 'emerald') flamePalette = { core: '#dcfce7', mid: '#16a34a', outer: 'rgba(6,95,70,0.55)' };
        else if (fId === 'purple') flamePalette = { core: '#f8eaff', mid: '#b93dff', outer: 'rgba(91,14,224,0.55)' };
        else if (fId === 'gold') flamePalette = { core: '#fef9c3', mid: '#f59e0b', outer: 'rgba(194,65,12,0.55)' };
      }
    } catch { /* ignore */ }
    const flameTex = buildFlameSpriteTex(flamePalette.core, flamePalette.mid, flamePalette.outer);
    const flameMat = new T.MeshBasicMaterial({
      map: flameTex,
      transparent: true,
      opacity: 0,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    });
    const flameGeo = new T.PlaneGeometry(0.28, 0.85);
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, 0.42);
    const flameVertGeo = new T.PlaneGeometry(0.28, 0.85);
    flameVertGeo.rotateX(Math.PI / 2);
    flameVertGeo.rotateZ(Math.PI / 2);
    flameVertGeo.translate(0, 0, 0.42);

    const activeSockets =
      playerGlb?.exhaustSockets && playerGlb.exhaustSockets.length > 0
        ? playerGlb.exhaustSockets
        : [
            { x: -0.44, y: 0.30, z: 2.18 },
            { x: 0.44, y: 0.30, z: 2.18 },
          ];
    const flameGroups = activeSockets.map((pt) => {
      const grp = new T.Group();
      grp.position.set(pt.x, pt.y, pt.z);
      grp.add(new T.Mesh(flameGeo, flameMat), new T.Mesh(flameVertGeo, flameMat));
      grp.visible = false;
      playerCarObj.add(grp);
      return grp;
    });
    let lastImpactAmt = 0;

    activeGlacierCleanup = () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      try { chaseHeli?.dispose?.(); } catch { /* ignore */ }
      try { audio?.sleep?.(true); } catch { /* ignore */ }
      window.removeEventListener('resize', resize);
      try {
        smokeGeo.dispose();
        smokeMat.dispose();
        smokeTex.dispose();
        flameGeo.dispose();
        flameVertGeo.dispose();
        flameMat.dispose();
        flameTex.dispose();
        mirrorTex.dispose();
        cubeTarget.dispose();
        mainTarget.dispose();
        dummySoil.dispose();
        dummyLago.dispose();
        renderer.dispose();
      } catch { /* ignore */ }
    };

    const tickPhysics = (dt) => {
      const btnSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const steerIn = prefs.steering === 0 && Math.abs(input.sliderSteer) > 0.01 ? input.sliderSteer : btnSteer;
      if (input.gas || input.nitro) state.started = true;
      if (state.started && !state.finished) state.time += dt;

      const isDrifting = input.drift && state.vel > 12 && (Math.abs(steerIn) > 0.05 || Math.abs(state.latVel) > 2.2);
      const usingNitro = input.nitro && state.nitro > 0.04 && !state.finished;
      if (usingNitro) state.nitro = Math.max(0, state.nitro - dt * 0.25);
      else state.nitro = Math.min(1, state.nitro + dt * (isDrifting ? 0.28 : input.drift ? 0.14 : 0.055));

      const topSpeed = usingNitro ? 92 : isDrifting ? 72 : 76;
      const accel = usingNitro ? 29 : input.gas ? (isDrifting ? 15.2 : 17.5) : 0;
      const decel = input.brake ? 30 : 0;
      state.brake = input.brake ? 1 : 0;

      const g = grade(state.d);
      state.vel += (accel - decel - g * 9.81 * 0.24 - state.vel * (isDrifting ? 0.095 : 0.112)) * dt;
      state.vel = clamp(state.vel, 0, topSpeed);

      // Juicy arcade drift: fast snappy turn-in, wide controllable tail slide, zero spin-outs!
      const speedFrac = clamp(state.vel / 22, 0, 1);
      state.steer = T.MathUtils.lerp(state.steer, steerIn * (input.drift ? 0.54 : 0.45), Math.min(1, dt * 10.0));
      const driftMult = input.drift ? 1.92 : 1.08;
      const lateralForce = steerIn * 17.2 * speedFrac * driftMult;
      const lateralGrip = input.drift ? 2.55 : 7.4;
      state.latVel += (lateralForce - state.latVel * lateralGrip) * dt;
      const centKick = -curve(state.d) * state.vel * state.vel * (input.drift ? 0.012 : 0.004);
      state.latVel += centKick * dt;
      state.l += state.latVel * dt;

      const maxL = PAVE - 0.85;
      if (state.l > maxL) {
        state.l = maxL;
        state.latVel *= -0.28;
        state.vel *= 0.94;
        lastImpactAmt = Math.max(lastImpactAmt, 0.45);
      } else if (state.l < -maxL) {
        state.l = -maxL;
        state.latVel *= -0.28;
        state.vel *= 0.94;
        lastImpactAmt = Math.max(lastImpactAmt, 0.45);
      }

      const targetYaw = input.drift
        ? clamp(-state.latVel * 0.048 - steerIn * 0.28 * speedFrac, -0.58, 0.58)
        : clamp(-state.latVel * 0.016, -0.22, 0.22);
      state.yaw = T.MathUtils.lerp(state.yaw, targetYaw, Math.min(1, dt * (input.drift ? 8.2 : 9.0)));
      state.roll = T.MathUtils.lerp(state.roll, -steerIn * 0.044 * speedFrac * (input.drift ? 1.55 : 1), Math.min(1, dt * 7.5));
      state.pitch = T.MathUtils.lerp(state.pitch, (decel - accel) * 0.001, Math.min(1, dt * 6));
      state.d = Math.min(LENGTH + 80, state.d + state.vel * dt);

      if (elDriftBadge) {
        elDriftBadge.style.display = isDrifting && Math.abs(state.yaw) > 0.12 ? 'block' : 'none';
      }

      for (const r of rivals) {
        if (!state.started) continue;
        const k = Math.abs(curve(r.d));
        const cornerCap = clamp(76 - k * 1900, 32, r.targetSpeed);
        const accelR = r.vel < cornerCap ? 13.5 : -10;
        r.vel = clamp(r.vel + accelR * dt, 0, cornerCap);
        r.d += r.vel * dt;
        const sway = Math.sin(state.time * 0.65 + r.grid * 2.1) * 0.35;
        r.l = clamp(r.l + sway * dt, -4.6, 4.6);
        r.steer = clamp(-curve(r.d) * 6, -0.35, 0.35);
        r.roll = -r.steer * 0.04;
        if (!r.finished && r.d >= LENGTH) {
          r.finished = true;
          r.finishTime = state.time;
        }
      }

      // Solid car-to-car collision resolution (player <-> rivals + rival <-> rival) — ZERO ghosting through cars!
      const CAR_HALF_W = 1.06;
      const CAR_HALF_L = 2.42;
      lastImpactAmt = Math.max(0, lastImpactAmt - dt * 3.5);
      for (const r of rivals) {
        const dd = state.d - r.d;
        const dl = state.l - r.l;
        const overlapL = CAR_HALF_W * 2 - Math.abs(dl);
        const overlapD = CAR_HALF_L * 2 - Math.abs(dd);
        if (overlapL > 0 && overlapD > 0) {
          if (overlapL < overlapD * 0.85) {
            const signL = dl >= 0 ? 1 : -1;
            state.l = clamp(state.l + signL * overlapL * 0.65, -maxL, maxL);
            r.l = clamp(r.l - signL * overlapL * 0.35, -4.6, 4.6);
            state.latVel += signL * 4.5;
            state.vel *= 0.96;
          } else {
            const signD = dd >= 0 ? 1 : -1;
            state.d = Math.max(0, state.d + signD * overlapD * 0.65);
            r.d = Math.max(0, r.d - signD * overlapD * 0.35);
            const avgV = (state.vel + r.vel) * 0.5;
            if (signD < 0) {
              state.vel = Math.min(state.vel, avgV * 0.92);
              r.vel = Math.max(r.vel, avgV * 1.04);
            } else {
              state.vel = Math.max(state.vel, avgV * 1.03);
              r.vel = Math.min(r.vel, avgV * 0.92);
            }
          }
          lastImpactAmt = Math.max(lastImpactAmt, 0.82);
        }
      }
      for (let i = 0; i < rivals.length; i++) {
        for (let j = i + 1; j < rivals.length; j++) {
          const aR = rivals[i];
          const bR = rivals[j];
          const dd = aR.d - bR.d;
          const dl = aR.l - bR.l;
          const ovL = CAR_HALF_W * 2.05 - Math.abs(dl);
          const ovD = CAR_HALF_L * 2.1 - Math.abs(dd);
          if (ovL > 0 && ovD > 0) {
            const signL = dl >= 0 ? 1 : -1;
            aR.l = clamp(aR.l + signL * ovL * 0.5, -4.6, 4.6);
            bR.l = clamp(bR.l - signL * ovL * 0.5, -4.6, 4.6);
          }
        }
      }

      // Bulletproof finish gate — never fires before driving!
      if (state.started && !state.finished && state.time > 5 && state.d >= LENGTH) {
        state.finished = true;
        const place = 1 + rivals.filter((r) => r.d > state.d).length;
        elFinPos.textContent = `P${place}`;
        elFinTime.textContent = timeStr(state.time);
        elFinish.style.display = 'flex';
      }
    };

    const renderLoop = (now) => {
      if (!alive) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      if (!paused) tickPhysics(dt);

      if (prefs.fps) {
        fpsAcc += dt;
        fpsFrames++;
        if (fpsAcc >= 0.45) {
          const fpsVal = Math.round(fpsFrames / fpsAcc);
          elFps.textContent = `${fpsVal} FPS`;
          elFps.style.color = fpsVal >= 45 ? '#4ade80' : fpsVal >= 28 ? '#facc15' : '#f87171';
          fpsAcc = 0;
          fpsFrames = 0;
        }
      }

      const d = state.d;
      const a = heading(d);
      const carPos = roadPoint(d, state.l, 0.01);

      // 2 km Dynamic Time-of-Day Cycle: 0-2 km Day -> 2-4 km Sunset -> 4-6 km Night (or manual SET override!)
      let targetDusk = 0;
      let targetNight = 0;
      let phaseLabel = 'DAY';
      let phaseColor = '#7dd3fc';
      if (prefs.glacierSky === 1) {
        targetDusk = 0; targetNight = 0; phaseLabel = 'DAY'; phaseColor = '#7dd3fc';
      } else if (prefs.glacierSky === 2) {
        targetDusk = 1; targetNight = 0; phaseLabel = 'SUNSET'; phaseColor = '#fdba74';
      } else if (prefs.glacierSky === 3) {
        targetDusk = 0.25; targetNight = 1; phaseLabel = 'NIGHT'; phaseColor = '#93c5fd';
      } else {
        targetDusk = smooth(1850, 2150, d) * (1 - smooth(3850, 4150, d) * 0.75);
        targetNight = smooth(3850, 4150, d);
        if (targetNight > 0.45) { phaseLabel = 'NIGHT · HELI'; phaseColor = '#93c5fd'; }
        else if (targetDusk > 0.45) { phaseLabel = 'SUNSET'; phaseColor = '#fdba74'; }
        else { phaseLabel = 'DAY'; phaseColor = '#7dd3fc'; }
      }
      u.arcticNight.value = targetNight;
      rig.style = targetNight < 0.01 && targetDusk >= 0.999 ? 'sunset' : 'afternoon';
      rig.update(d, now * 0.001);
      if (targetDusk > 0.001 && targetNight < 0.999) {
        u.dusk.value = targetDusk;
        const k = u.keyLight.value;
        const b = u.bounce.value;
        const m = u.mist.value;
        const sw = targetDusk * (1 - targetNight);
        k.set(T.MathUtils.lerp(k.x, 1.34, 0.72 * sw), T.MathUtils.lerp(k.y, 0.68, 0.72 * sw), T.MathUtils.lerp(k.z, 0.34, 0.72 * sw));
        b.set(T.MathUtils.lerp(b.x, 0.48, 0.64 * sw), T.MathUtils.lerp(b.y, 0.36, 0.64 * sw), T.MathUtils.lerp(b.z, 0.44, 0.64 * sw));
        m.set(T.MathUtils.lerp(m.x, 0.88, 0.64 * sw), T.MathUtils.lerp(m.y, 0.55, 0.64 * sw), T.MathUtils.lerp(m.z, 0.45, 0.64 * sw));
      }
      if (elPhase) {
        elPhase.textContent = `${phaseLabel} · 6.0 KM`;
        elPhase.style.color = phaseColor;
      }

      u.under.value = tunnelShade(d);
      u.snowMode.value = 1;
      u.damp.value = Math.max(u.damp.value, 0.92);
      u.sight.value = deviceTier === 'budget' ? 1650 : 2100;
      u.forest.value = 0.20;
      u.rain.value *= 1 - u.under.value;
      syncGlbLightRig(glbLightRig, u);
      u.playerPos.value.copy(carPos);
      u.playerDir.value.set(Math.sin(a), 0, -Math.cos(a));
      u.brakePower.value = state.brake;
      u.lampsOn.value = Math.max(0.35, u.under.value, targetDusk * 0.75, targetNight * 1.15);

      playerCarObj.position.copy(carPos);
      playerCarObj.rotation.set(Math.atan(grade(d)), -a - state.yaw, Math.atan(bank(d)), 'YXZ');
      if (playerGlb) {
        playerGlb.syncPose({
          dist: d,
          steer: state.steer,
          pitch: state.pitch,
          roll: state.roll,
          heave: state.heave,
          brake: state.brake,
          lamps: u.lampsOn.value,
          nightFactor: Math.max(u.under.value * 0.4, targetNight * 0.95),
        });
      } else if (playerMotor) {
        playerMotor.pose(d / 0.34, state.steer, state.pitch, state.roll, state.heave, state.brake, u.lampsOn.value, 0, d / 0.34);
      }
      playerCarObj.updateMatrixWorld(true);

      // Update sleek socket-locked nitro exhaust flames
      const usingNitroNow = !paused && input.nitro && state.nitro > 0.04 && !state.finished;
      flameMat.opacity = usingNitroNow ? 0.72 + Math.random() * 0.26 : 0;
      for (const fg of flameGroups) {
        fg.visible = usingNitroNow;
        if (usingNitroNow) {
          fg.scale.set(0.9 + Math.random() * 0.25, 0.9 + Math.random() * 0.25, 0.8 + Math.random() * 0.65);
        }
      }

      // Update lightweight drift smoke / snow spray particles
      const driftingNow = !paused && state.vel > 10 && (input.drift && Math.abs(state.yaw) > 0.1 || Math.abs(state.latVel) > 3.6);
      if (driftingNow) {
        smokeSpawnAcc += dt * (deviceTier === 'budget' ? 22 : 38);
        while (smokeSpawnAcc >= 1) {
          smokeSpawnAcc -= 1;
          for (const side of [-0.78, 0.78]) {
            const sp = smokeData[smokeCursor];
            smokeCursor = (smokeCursor + 1) % SMOKE_COUNT;
            sp.age = 0;
            sp.life = 0.55 + Math.random() * 0.38;
            sp.size = 0.65 + Math.random() * 0.65;
            const totalYaw = a + state.yaw;
            sp.pos.set(
              carPos.x - Math.sin(totalYaw) * 1.9 + Math.cos(totalYaw) * side,
              carPos.y + 0.32,
              carPos.z + Math.cos(totalYaw) * 1.9 + Math.sin(totalYaw) * side
            );
            sp.vel.set((Math.random() - 0.5) * 1.8, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 1.8);
          }
        }
      }
      for (let i = 0; i < SMOKE_COUNT; i++) {
        const sp = smokeData[i];
        sp.age += dt;
        if (sp.age >= sp.life) {
          _smokeDummy.position.set(0, -999, 0);
          _smokeDummy.scale.setScalar(0.001);
        } else {
          sp.pos.addScaledVector(sp.vel, dt);
          const f = sp.age / sp.life;
          _smokeDummy.position.copy(sp.pos);
          _smokeDummy.quaternion.copy(camera.quaternion);
          _smokeDummy.scale.setScalar(sp.size * (0.7 + f * 2.1));
        }
        _smokeDummy.updateMatrix();
        smokeMesh.setMatrixAt(i, _smokeDummy.matrix);
      }
      smokeMesh.instanceMatrix.needsUpdate = true;

      // Update road-shader soft car contact AO + headlights for the 5 AI rivals ONLY
      const carsArr = u.cars.value;
      const axesArr = u.axes.value;
      for (let i = 0; i < carsArr.length; i++) {
        carsArr[i].set(1e4, 0, 1e4, 0);
        axesArr[i].set(0, 0, -1);
      }

      for (let i = 0; i < rivals.length; i++) {
        const r = rivals[i];
        const rp = roadPoint(r.d, r.l, 0.01);
        const ra = heading(r.d);
        if (i < carsArr.length) {
          carsArr[i].set(rp.x, rp.y, rp.z, 0);
          axesArr[i].set(Math.sin(ra), 0, -Math.cos(ra));
        }
        if (r.glb) {
          r.glb.root.position.copy(rp);
          r.glb.root.rotation.set(Math.atan(grade(r.d)), -ra, Math.atan(bank(r.d)), 'YXZ');
          r.glb.syncPose({
            dist: r.d,
            steer: r.steer,
            pitch: 0,
            roll: r.roll,
            heave: 0,
            brake: 0,
            lamps: u.lampsOn.value,
            nightFactor: Math.max(u.under.value * 0.4, targetNight * 0.95),
          });
          r.glb.root.updateMatrixWorld(true);
        } else if (r.fallback) {
          r.fallback.position.copy(rp);
          r.fallback.rotation.set(Math.atan(grade(r.d)), -ra, Math.atan(bank(r.d)), 'YXZ');
        }
      }

      // Real Strada AudioDirector with per-car distinct engine bank + RPM tuning (ZERO whistle/sitti!)
      if (audio && !paused) {
        try {
          const kmh = state.vel * 3.6;
          const gear = clamp(Math.floor(kmh / carVoice.gearSpan) + 1, 1, 7);
          const gFrac = (kmh % carVoice.gearSpan) / carVoice.gearSpan;
          const rpm = clamp((1050 + gFrac * (carVoice.redline - 1400) + (usingNitroNow ? 650 : 0)) * carVoice.rpmMul, 900, 9200);
          const slip = clamp(Math.abs(state.latVel) / 10 + (input.drift && state.vel > 10 ? 0.55 : 0), 0, 1);
          audio.update({
            d,
            l: state.l,
            vel: state.vel,
            sideVel: state.latVel,
            lat: state.latVel,
            yaw: state.yaw,
            camYaw: state.yaw * 0.45,
            rpm,
            gear,
            carId: carVoice.id,
            throttle: input.gas || usingNitroNow ? 1 : 0,
            driveLoad: usingNitroNow ? 1 : input.gas ? 0.85 : 0.08,
            brake: state.brake,
            reverseHold: 0,
            abs: state.brake && state.vel > 12 ? 0.35 : 0,
            tcs: 0,
            hand: input.drift ? 1 : 0,
            steer: state.steer,
            ay: 0,
            heaveRate: 0,
            rollRate: 0,
            pitchRate: 0,
            normalG: 1,
            slip,
            frontSlip: slip * 0.6,
            rearSlip: slip,
            wetness: u.damp.value,
            rain: 0,
            scrape: Math.max(lastImpactAmt, Math.abs(state.l) > PAVE - 0.9 ? 0.65 : 0),
            grinding: 0,
            curb: Math.abs(state.l) > PAVE - 1.1 ? 0.4 : 0,
            shift: 0,
            shiftLength: 0,
            downshift: false,
            bodyWear: 0,
            wrecked: false,
            finished: state.finished,
            competing: true,
            time: state.time,
            nearby: [],
            ride: null,
          });
        } catch (err) {
          if (!audioWarned) {
            audioWarned = true;
            console.warn('[Glacier Audio]', err?.message || err);
          }
        }
      }

      // Real SunCache shadow update (amortized by travel distance!)
      renderSunShadow(d, carPos, now * 0.001, false);

      // Amortized 1-face-per-frame CubeCamera probe (full bake ONLY once at d=0; ZERO 6-face stalls while driving!)
      if (!Number.isFinite(probeMark) || Math.abs(d - probeMark) > (deviceTier === 'budget' ? 95 : 55) || probeFace > 0) {
        const prevVis = playerCarObj.visible;
        const prevRoad = roadMesh ? roadMesh.visible : false;
        playerCarObj.visible = false;
        if (roadMesh) roadMesh.visible = false;
        u.passId.value = 2;
        cubeCam.position.set(carPos.x, carPos.y + 1.35, carPos.z);
        cubeCam.updateMatrixWorld();
        if (!Number.isFinite(probeMark)) {
          cubeCam.update(renderer, scene);
          probeFace = 0;
          probeMark = d;
        } else {
          const faceIdx = probeFace;
          renderer.setRenderTarget(cubeTarget, faceIdx);
          renderer.render(scene, cubeCam.children[faceIdx]);
          probeFace = (probeFace + 1) % 6;
          if (probeFace === 0) probeMark = d;
        }
        u.passId.value = 0;
        playerCarObj.visible = prevVis;
        if (roadMesh) roadMesh.visible = prevRoad;
      }

      // Chase camera (4 clean modes: Chase / Wide / Hood / Bumper)
      const camDists = [6.0, 8.6, 0.45, 1.4];
      const camHeights = [2.25, 3.35, 1.25, 0.95];
      const cd = camDists[camMode] ?? 6.0;
      const ch = camHeights[camMode] ?? 2.25;
      const camYaw = a + state.yaw * 0.52;
      const g = grade(d);
      camera.position.set(
        carPos.x - Math.sin(camYaw) * cd,
        carPos.y + ch - g * cd,
        carPos.z + Math.cos(camYaw) * cd
      );
      camera.fov = (camMode >= 2 ? 68 : 56) + (usingNitroNow ? 10 : 0) + clamp(state.vel / 80, 0, 1) * 7.5;
      camera.lookAt(carPos.x + Math.sin(a) * 14, carPos.y + 1.15 + g * 14, carPos.z - Math.cos(a) * 14);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      u.eyePos.value.copy(camera.position);
      playerCarObj.visible = camMode < 2;

      snowfall.update({ d, yaw: state.yaw, vel: state.vel, sideVel: state.latVel }, camera, mainTarget.height);

      // Night-only occasional chase helicopter fly-by with bright red strobe + custom/pulsed rotor audio!
      chaseHeli.update({
        d,
        carPos,
        camera,
        vel: state.vel,
        time: now * 0.001,
        dt,
        under: u.under.value,
        nightFactor: targetNight,
        audioContext: audio?.ac || null,
        audioDest: audio?.world || audio?.fx || audio?.ac?.destination || null,
        muted: prefs.muted,
        sfx: prefs.sfx,
        paused,
      });

      // Exact Strada plane-normal planar reflection pass (smart cadence for budget phones!)
      const mirrorCadence = deviceTier === 'budget' ? 4 : state.vel > 25 ? 3 : 2;
      if (frame % mirrorCadence === 0) {
        _dir.set(Math.sin(a), 0, -Math.cos(a));
        _lat.set(-_dir.z, 0, _dir.x);
        _norm.set(0, 1, 0).addScaledVector(_dir, -g).addScaledVector(_lat, -bank(d)).normalize();
        roadPoint(d, 0, 0, _plane);
        const distToPlane = _tmp.subVectors(camera.position, _plane).dot(_norm);
        mirrorCam.position.copy(camera.position).addScaledVector(_norm, -2 * distToPlane);
        mirrorCam.up.copy(_upAxis).applyQuaternion(camera.quaternion).reflect(_norm);
        camera.getWorldDirection(_lookDir).reflect(_norm);
        mirrorCam.lookAt(_lookDir.add(mirrorCam.position));
        mirrorCam.fov = camera.fov + 4;
        mirrorCam.aspect = camera.aspect;
        mirrorCam.near = camera.near;
        mirrorCam.far = camera.far;
        mirrorCam.updateProjectionMatrix();
        mirrorCam.updateMatrixWorld();
        u.mirrorVP.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
        u.passId.value = 1;
        if (roadMesh) roadMesh.visible = false;
        renderer.setRenderTarget(mirrorTex);
        renderer.render(scene, mirrorCam);
        if (roadMesh) roadMesh.visible = true;
        u.passId.value = 0;
      }

      // Main AAA render + Strada Optics tone-mapping/bloom/AA
      optics.expose(camera, playerCarObj, now * 0.001, frame === 0, false, false, 0, null);
      renderer.setRenderTarget(mainTarget);
      renderer.render(scene, camera);
      optics.finish(renderer);

      if (frame % 2 === 0) {
        const place = 1 + rivals.filter((r) => r.d > state.d).length;
        elPos.innerHTML = `<strong style="font-size:2em;line-height:1;">${place}</strong><small>/ 6</small>`;
        const sec = sections[stageAt(d)];
        const remVal = prefs.imperial ? Math.max(0, (LENGTH - d) / 1609.34).toFixed(1) + ' mi left' : Math.max(0, (LENGTH - d) / 1000).toFixed(1) + ' km left';
        elSec.textContent = `${sec.name} · ${remVal}`;
        if (elProgress) {
          elProgress.style.transform = `scaleX(${clamp(d / LENGTH, 0.01, 1)})`;
        }
        elTime.textContent = timeStr(state.time);
        const speedKmh = state.vel * 3.6;
        const speedVal = Math.round(state.vel * (prefs.imperial ? 2.23694 : 3.6));
        const gearVal = clamp(Math.floor(speedKmh / carVoice.gearSpan) + 1, 1, 7);
        const gFrac = (speedKmh % carVoice.gearSpan) / carVoice.gearSpan;
        const liveRpm = clamp((1050 + gFrac * (carVoice.redline - 1400) + (usingNitroNow ? 650 : 0)) * carVoice.rpmMul, 900, 9200);
        const dialMax = 1000 * Math.ceil(8200 / 1000);
        const rpmFrac = clamp(liveRpm / dialMax, 0, 1);
        if (elNeedle) {
          elNeedle.setAttribute('transform', `rotate(${(startAngle + sweep * rpmFrac).toFixed(2)} 132 132)`);
        }
        if (elRpmPath) {
          elRpmPath.setAttribute('stroke-dasharray', `${(rpmFrac * 100).toFixed(2)} 100`);
          elRpmPath.setAttribute('stroke', liveRpm > 0.89 * 8200 ? '#ff634a' : '#fff');
        }
        if (speedVal !== lastHudSpeed) {
          lastHudSpeed = speedVal;
          elSpeed.textContent = String(speedVal);
          if (elSpeedFace) elSpeedFace.innerHTML = outlinedSpeed(speedVal);
        }
        elGear.textContent = String(gearVal);
        elNitroBar.style.width = `${Math.round(state.nitro * 100)}%`;
        drawMinimap(mapCtx, d, state.l, rivals);
      }

      frame++;
      if (alive) rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
  } catch (err) {
    console.error('[GLACIER PASS BOOT ERROR]', err);
    if (loadMsg) loadMsg.textContent = `Error: ${err?.message || err}`;
    const btn = document.createElement('button');
    btn.textContent = '← Back to Lobby';
    btn.style.cssText =
      'margin-top:18px;padding:10px 22px;border-radius:10px;background:#ff6b00;color:#0b0d12;font-weight:900;font-family:Orbitron,sans-serif;border:0;cursor:pointer;';
    btn.onclick = backToLobby;
    loadEl.appendChild(btn);
  }
}
