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
import { boscoData } from './bosco.js';
import { ondaData } from './onda.js';
import { handheld, SurfaceImages } from './surface-images.js';
import { buildGlacierWorld } from './glacierWorld.js';
import { createGlacierHelicopter } from './glacierHeli.js';
import {
  LENGTH,
  PAVE,
  clamp,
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

function buildGlacierHud(prefs) {
  const hud = document.createElement('div');
  hud.id = 'glacierHud';
  hud.style.cssText =
    'position:fixed;inset:0;z-index:20;pointer-events:none;font-family:"Plus Jakarta Sans",system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;';
  const unitLbl = prefs.imperial ? 'MPH' : 'KM/H';
  hud.innerHTML = `
    <div style="position:fixed;top:max(10px,env(safe-area-inset-top));left:max(12px,env(safe-area-inset-left));display:flex;align-items:center;gap:8px;">
      <div style="background:rgba(10,13,20,0.78);backdrop-filter:blur(8px);border:1px solid rgba(125,211,252,0.35);border-left:3px solid #38bdf8;border-radius:10px;padding:6px 12px;">
        <div style="font-size:8px;letter-spacing:0.14em;color:#7dd3fc;font-weight:800;text-transform:uppercase;">POSITION</div>
        <div id="glPos" style="font-family:Orbitron,sans-serif;font-style:italic;font-weight:900;font-size:18px;line-height:1;">6<span style="font-size:11px;color:rgba(255,255,255,0.55);">/6</span></div>
      </div>
      <div style="background:rgba(10,13,20,0.72);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,0.14);border-radius:10px;padding:6px 11px;">
        <div style="font-family:Orbitron,sans-serif;font-weight:800;font-size:11px;letter-spacing:0.06em;">GLACIER PASS <span style="color:#38bdf8;">· 12M</span></div>
        <div id="glSec" style="font-size:9px;color:rgba(255,255,255,0.72);margin-top:1px;">Glacier Basin · 6.0 km left</div>
      </div>
      <div id="glFps" style="display:${prefs.fps ? 'block' : 'none'};background:rgba(10,13,20,0.78);border:1px solid rgba(255,255,255,0.18);border-radius:8px;padding:5px 8px;font-family:Orbitron,sans-serif;font-size:10px;font-weight:800;color:#4ade80;">-- FPS</div>
    </div>

    <div style="position:fixed;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);background:rgba(10,13,20,0.78);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,0.18);border-radius:10px;padding:6px 16px;text-align:center;">
      <div style="font-size:8px;letter-spacing:0.16em;color:#7dd3fc;font-weight:800;">SNOW RACE · 6.0 KM</div>
      <div id="glTime" style="font-family:Orbitron,sans-serif;font-weight:900;font-size:16px;letter-spacing:0.05em;">00:00.000</div>
    </div>

    <div style="position:fixed;top:max(10px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));display:flex;gap:6px;pointer-events:auto;">
      <button id="glCamBtn" type="button" style="height:36px;padding:0 11px;border-radius:9px;background:rgba(10,13,20,0.82);border:1px solid rgba(255,255,255,0.24);color:#fff;font-family:Orbitron,sans-serif;font-size:10px;font-weight:800;cursor:pointer;touch-action:manipulation;">CAM</button>
      <button id="glSetBtn" type="button" style="height:36px;padding:0 11px;border-radius:9px;background:rgba(10,13,20,0.82);border:1px solid rgba(125,211,252,0.4);color:#7dd3fc;font-family:Orbitron,sans-serif;font-size:11px;font-weight:900;cursor:pointer;touch-action:manipulation;">SET</button>
      <button id="glResetBtn" type="button" style="height:36px;padding:0 11px;border-radius:9px;background:rgba(10,13,20,0.82);border:1px solid rgba(255,255,255,0.24);color:#fff;font-family:Orbitron,sans-serif;font-size:10px;font-weight:800;cursor:pointer;touch-action:manipulation;">RETRY</button>
      <button id="glLobbyBtn" type="button" style="height:36px;padding:0 12px;border-radius:9px;background:rgba(249,115,22,0.92);border:1px solid rgba(253,186,116,0.75);color:#0b0d12;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;cursor:pointer;touch-action:manipulation;">LOBBY</button>
    </div>

    <canvas id="glMap" width="112" height="112" style="position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(92px,env(safe-area-inset-bottom));border-radius:50%;border:1.5px solid rgba(125,211,252,0.45);background:rgba(9,14,22,0.72);backdrop-filter:blur(6px);"></canvas>

    <div style="position:fixed;right:max(14px,env(safe-area-inset-right));bottom:max(118px,env(safe-area-inset-bottom));text-align:right;">
      <div style="display:inline-flex;align-items:baseline;gap:5px;background:rgba(10,13,20,0.78);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,0.18);border-radius:12px;padding:6px 13px;">
        <span id="glGear" style="font-family:Orbitron,sans-serif;font-size:12px;font-weight:900;color:#ff6b00;margin-right:4px;">1</span>
        <span id="glSpeed" style="font-family:Orbitron,sans-serif;font-style:italic;font-weight:900;font-size:26px;line-height:1;">0</span>
        <span id="glUnit" style="font-size:9px;color:rgba(255,255,255,0.62);font-weight:700;">${unitLbl}</span>
      </div>
      <div style="margin-top:4px;height:5px;width:128px;margin-left:auto;border-radius:999px;background:rgba(255,255,255,0.14);overflow:hidden;">
        <div id="glNitroBar" style="height:100%;width:100%;background:linear-gradient(90deg,#38bdf8,#ff6b00);"></div>
      </div>
    </div>

    <div id="glSteerBtns" style="position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));display:${prefs.steering === 1 ? 'flex' : 'none'};gap:10px;pointer-events:auto;">
      <button id="glLeft" type="button" style="width:70px;height:64px;border-radius:16px;background:rgba(12,16,24,0.76);backdrop-filter:blur(6px);border:1.5px solid rgba(255,255,255,0.3);color:#fff;font-size:26px;font-weight:900;touch-action:none;">‹</button>
      <button id="glRight" type="button" style="width:70px;height:64px;border-radius:16px;background:rgba(12,16,24,0.76);backdrop-filter:blur(6px);border:1.5px solid rgba(255,255,255,0.3);color:#fff;font-size:26px;font-weight:900;touch-action:none;">›</button>
    </div>

    <div id="glSteerSlider" style="position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(18px,env(safe-area-inset-bottom));display:${prefs.steering === 0 ? 'flex' : 'none'};align-items:center;justify-content:center;width:168px;height:56px;border-radius:16px;background:rgba(12,16,24,0.76);backdrop-filter:blur(6px);border:1.5px solid rgba(255,255,255,0.3);pointer-events:auto;touch-action:none;">
      <div style="width:128px;height:4px;border-radius:999px;background:rgba(255,255,255,0.28);position:relative;">
        <div id="glSliderKnob" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:30px;height:30px;border-radius:50%;background:#38bdf8;border:2px solid #fff;box-shadow:0 0 12px rgba(56,189,248,0.6);"></div>
      </div>
    </div>

    <div style="position:fixed;right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));display:flex;align-items:flex-end;gap:8px;pointer-events:auto;">
      <button id="glNitro" type="button" style="width:58px;height:58px;border-radius:14px;background:rgba(56,189,248,0.24);backdrop-filter:blur(6px);border:1.5px solid #38bdf8;color:#e0f2fe;font-family:Orbitron,sans-serif;font-size:9px;font-weight:900;touch-action:none;">NOS</button>
      <button id="glDrift" type="button" style="width:56px;height:56px;border-radius:14px;background:rgba(249,115,22,0.24);backdrop-filter:blur(6px);border:1.5px solid #fb923c;color:#ffedd5;font-family:Orbitron,sans-serif;font-size:9px;font-weight:900;touch-action:none;">DRF</button>
      <button id="glBrake" type="button" style="width:62px;height:68px;border-radius:14px;background:rgba(15,20,30,0.78);backdrop-filter:blur(6px);border:1.5px solid rgba(255,255,255,0.3);color:#fff;font-family:Orbitron,sans-serif;font-size:9px;font-weight:900;touch-action:none;">BRK</button>
      <button id="glGas" type="button" style="width:66px;height:86px;border-radius:14px;background:rgba(248,250,252,0.9);border:1.5px solid #fff;color:#0a0d12;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;touch-action:none;">GAS</button>
    </div>

    <div id="glSettings" style="display:none;position:fixed;inset:0;z-index:35;align-items:center;justify-content:center;background:rgba(6,10,16,0.76);backdrop-filter:blur(10px);pointer-events:auto;">
      <div style="width:min(360px,92vw);max-height:88vh;overflow-y:auto;background:#0d131d;border:1.5px solid rgba(125,211,252,0.38);border-radius:16px;padding:18px 20px;box-shadow:0 24px 60px rgba(0,0,0,0.65);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
          <div>
            <div style="font-size:9px;letter-spacing:0.18em;color:#7dd3fc;font-weight:800;">SYNCED WITH CHASE MASTER</div>
            <div style="font-family:Orbitron,sans-serif;font-size:15px;font-weight:900;">SETTINGS</div>
          </div>
          <button id="glSetClose" type="button" style="padding:7px 14px;border-radius:8px;background:#ff6b00;color:#0b0d12;border:0;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;cursor:pointer;touch-action:manipulation;">RESUME</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:9px;font-size:12px;">
          <button id="glOptMute" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#fff;font-weight:700;cursor:pointer;"><span>Sound</span><b style="color:#38bdf8;">ON</b></button>
          <label style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);font-weight:700;">
            <span>Engine & Road</span>
            <input id="glOptSfx" type="range" min="0" max="100" value="${Math.round(prefs.sfx * 100)}" style="width:120px;accent-color:#ff6b00;" />
          </label>
          <button id="glOptSteer" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#fff;font-weight:700;cursor:pointer;"><span>Steering</span><b style="color:#38bdf8;">Buttons</b></button>
          <button id="glOptCam" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#fff;font-weight:700;cursor:pointer;"><span>Camera</span><b style="color:#38bdf8;">Chase</b></button>
          <button id="glOptUnits" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#fff;font-weight:700;cursor:pointer;"><span>Speed Units</span><b style="color:#38bdf8;">KM/H</b></button>
          <button id="glOptQual" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#fff;font-weight:700;cursor:pointer;"><span>Graphics</span><b style="color:#38bdf8;">Auto</b></button>
          <button id="glOptSky" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#fff;font-weight:700;cursor:pointer;"><span>Lighting</span><b style="color:#38bdf8;">Afternoon</b></button>
          <button id="glOptFps" type="button" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#fff;font-weight:700;cursor:pointer;"><span>Show FPS</span><b style="color:#38bdf8;">OFF</b></button>
        </div>
        <div style="display:flex;gap:8px;margin-top:14px;">
          <button id="glSetRestart" type="button" style="flex:1;padding:10px;border-radius:10px;background:rgba(56,189,248,0.2);border:1px solid #38bdf8;color:#e0f2fe;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;cursor:pointer;">RESTART</button>
          <button id="glSetLobby" type="button" style="flex:1;padding:10px;border-radius:10px;background:#ff6b00;border:0;color:#0b0d12;font-family:Orbitron,sans-serif;font-size:10px;font-weight:900;cursor:pointer;">LOBBY</button>
        </div>
      </div>
    </div>

    <div id="glFinish" style="display:none;position:fixed;inset:0;z-index:36;align-items:center;justify-content:center;background:rgba(6,10,16,0.72);backdrop-filter:blur(8px);pointer-events:auto;">
      <div style="background:#0d131d;border:1.5px solid rgba(56,189,248,0.55);border-radius:18px;padding:22px 28px;text-align:center;min-width:260px;">
        <div style="font-size:10px;letter-spacing:0.2em;color:#7dd3fc;font-weight:800;">GLACIER PASS COMPLETE</div>
        <div id="glFinPos" style="font-family:Orbitron,sans-serif;font-style:italic;font-weight:900;font-size:38px;color:#ff6b00;margin:4px 0;">P1</div>
        <div id="glFinTime" style="font-family:Orbitron,sans-serif;font-size:16px;color:#f8fafc;margin-bottom:14px;">00:00.000</div>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button id="glFinRetry" type="button" style="padding:10px 18px;border-radius:10px;background:#38bdf8;color:#09101a;font-family:Orbitron,sans-serif;font-weight:900;font-size:11px;border:0;cursor:pointer;">RACE AGAIN</button>
          <button id="glFinLobby" type="button" style="padding:10px 18px;border-radius:10px;background:#ff6b00;color:#0b0d12;font-family:Orbitron,sans-serif;font-weight:900;font-size:11px;border:0;cursor:pointer;">LOBBY</button>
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
    u.terrainReach.value.set(1700, 760);
    rig.weather = 4; // Crisp alpine Snow Mode!
    rig.style = (launchCfg?.sky === 2 || prefs.sky === 2) ? 'sunset' : 'afternoon';
    rig.update(0, 0);

    // REAL WebGL2 `sampler2DShadow` DepthTexture (LessEqualCompare) via SunCache!
    // Fixes the invisible road & mountains bug caused by passing DataTexture to sampler2DShadow.
    const sunCache = new SunCache();
    sunCache.resolution = isHandheld ? 1024 : 1536;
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

    // Real planar wet/icy mirror reflection target (sized cleanly for steady mobile FPS)
    const mirrorTex = createRenderTarget(isHandheld ? 480 : 720, isHandheld ? 270 : 405, false, true);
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
      if (prefs.quality === 1) return isHandheld ? 0.9 : 1.0;
      if (prefs.quality === 2) return isHandheld ? 1.15 : 1.35;
      if (prefs.quality === 3) return isHandheld ? 1.35 : 1.65;
      return isHandheld ? 1.2 : 1.5;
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

    const shadowDepthMat = new T.MeshDepthMaterial({ side: T.DoubleSide });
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
    const elTime = hud.querySelector('#glTime');
    const elSpeed = hud.querySelector('#glSpeed');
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

    const input = { left: false, right: false, sliderSteer: 0, gas: false, brake: false, drift: false, nitro: false };
    let camMode = clamp(prefs.camera, 0, 3);
    let paused = false;

    // Real Strada synthesized engine, wind, tire, drift & brake audio (numeric prefs required!)
    let audio = null;
    try {
      audio = new AudioDirector({
        muted: Boolean(prefs.muted),
        sfx: Number(prefs.sfx) || 0.85,
        music: 0,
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

    // Multi-touch pointerId binding so steering + gas + nitro NEVER drop touches on Android
    const bindHold = (id, key) => {
      const btn = hud.querySelector(id);
      if (!btn) return;
      const activeIds = new Set();
      const syncBtn = () => {
        const down = activeIds.size > 0;
        input[key] = down;
        btn.style.transform = down ? 'scale(0.95)' : 'scale(1)';
        btn.style.filter = down ? 'brightness(1.18)' : '';
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        ensureAudioAwake();
        activeIds.add(e.pointerId);
        try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        syncBtn();
      });
      const release = (e) => {
        activeIds.delete(e.pointerId);
        syncBtn();
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    };
    bindHold('#glLeft', 'left');
    bindHold('#glRight', 'right');
    bindHold('#glGas', 'gas');
    bindHold('#glBrake', 'brake');
    bindHold('#glDrift', 'drift');
    bindHold('#glNitro', 'nitro');

    // Strada-style steering slider binding
    let sliderPointerId = null;
    const updateSlider = (clientX) => {
      const rect = elSteerSlider.getBoundingClientRect();
      const norm = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -1, 1);
      input.sliderSteer = Math.abs(norm) < 0.06 ? 0 : norm;
      elSliderKnob.style.left = `${50 + input.sliderSteer * 42}%`;
    };
    elSteerSlider.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      ensureAudioAwake();
      sliderPointerId = e.pointerId;
      try { elSteerSlider.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      updateSlider(e.clientX);
    });
    elSteerSlider.addEventListener('pointermove', (e) => {
      if (e.pointerId !== sliderPointerId) return;
      updateSlider(e.clientX);
    });
    const endSlider = (e) => {
      if (e.pointerId !== sliderPointerId) return;
      sliderPointerId = null;
      input.sliderSteer = 0;
      elSliderKnob.style.left = '50%';
    };
    elSteerSlider.addEventListener('pointerup', endSlider);
    elSteerSlider.addEventListener('pointercancel', endSlider);
    elSteerSlider.addEventListener('lostpointercapture', endSlider);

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
    const syncSettingsUI = () => {
      hud.querySelector('#glOptMute b').textContent = prefs.muted ? 'OFF' : 'ON';
      hud.querySelector('#glOptSfx').value = String(Math.round(prefs.sfx * 100));
      hud.querySelector('#glOptSteer b').textContent = prefs.steering === 0 ? 'Slider' : 'Buttons';
      hud.querySelector('#glOptCam b').textContent = camLabels[camMode] || 'Chase';
      hud.querySelector('#glOptUnits b').textContent = prefs.imperial ? 'MPH' : 'KM/H';
      hud.querySelector('#glOptQual b').textContent = qualLabels[prefs.quality] || 'Auto';
      hud.querySelector('#glOptSky b').textContent = prefs.sky === 2 ? 'Sunset' : 'Afternoon';
      hud.querySelector('#glOptFps b').textContent = prefs.fps ? 'ON' : 'OFF';
      elSteerBtns.style.display = prefs.steering === 1 ? 'flex' : 'none';
      elSteerSlider.style.display = prefs.steering === 0 ? 'flex' : 'none';
      elUnit.textContent = prefs.imperial ? 'MPH' : 'KM/H';
      elFps.style.display = prefs.fps ? 'block' : 'none';
    };
    syncSettingsUI();

    const setPaused = (next) => {
      paused = Boolean(next);
      elSettings.style.display = paused ? 'flex' : 'none';
      input.left = input.right = input.gas = input.brake = input.drift = input.nitro = false;
      input.sliderSteer = 0;
      elSliderKnob.style.left = '50%';
      audio?.paused(paused);
    };
    hud.querySelector('#glSetBtn').onclick = () => { ensureAudioAwake(); setPaused(true); };
    hud.querySelector('#glSetClose').onclick = () => setPaused(false);
    hud.querySelector('#glOptMute').onclick = () => {
      prefs.muted = !prefs.muted;
      if (audio) { audio.prefs.muted = prefs.muted; audio.apply(); }
      saveStradaPrefs(prefs);
      syncSettingsUI();
    };
    hud.querySelector('#glOptSfx').addEventListener('input', (e) => {
      prefs.sfx = clamp(Number(e.target.value) / 100, 0, 1);
      if (audio) { audio.prefs.sfx = prefs.sfx; audio.apply(); }
      saveStradaPrefs(prefs);
    });
    hud.querySelector('#glOptSteer').onclick = () => {
      prefs.steering = prefs.steering === 1 ? 0 : 1;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    };
    hud.querySelector('#glOptCam').onclick = () => {
      camMode = (camMode + 1) % 4;
      prefs.camera = camMode;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    };
    hud.querySelector('#glOptUnits').onclick = () => {
      prefs.imperial = !prefs.imperial;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    };
    hud.querySelector('#glOptQual').onclick = () => {
      prefs.quality = (prefs.quality + 1) % 4;
      saveStradaPrefs(prefs);
      resize();
      syncSettingsUI();
    };
    hud.querySelector('#glOptSky').onclick = () => {
      prefs.sky = prefs.sky === 2 ? 1 : 2;
      rig.style = prefs.sky === 2 ? 'sunset' : 'afternoon';
      saveStradaPrefs(prefs);
      syncSettingsUI();
    };
    hud.querySelector('#glOptFps').onclick = () => {
      prefs.fps = !prefs.fps;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    };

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

    hud.querySelector('#glCamBtn').onclick = () => {
      camMode = (camMode + 1) % 4;
      prefs.camera = camMode;
      saveStradaPrefs(prefs);
      syncSettingsUI();
    };
    hud.querySelector('#glResetBtn').onclick = resetRace;
    hud.querySelector('#glLobbyBtn').onclick = backToLobby;
    hud.querySelector('#glSetRestart').onclick = () => { setPaused(false); resetRace(); };
    hud.querySelector('#glSetLobby').onclick = backToLobby;
    hud.querySelector('#glFinRetry').onclick = resetRace;
    hud.querySelector('#glFinLobby').onclick = backToLobby;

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

    activeGlacierCleanup = () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      try { chaseHeli?.dispose?.(); } catch { /* ignore */ }
      try { audio?.sleep?.(true); } catch { /* ignore */ }
      window.removeEventListener('resize', resize);
      try {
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

      const usingNitro = input.nitro && state.nitro > 0.04 && !state.finished;
      if (usingNitro) state.nitro = Math.max(0, state.nitro - dt * 0.28);
      else state.nitro = Math.min(1, state.nitro + dt * (input.drift ? 0.16 : 0.055));

      const topSpeed = usingNitro ? 88 : 74;
      const accel = usingNitro ? 26 : input.gas ? 16.5 : 0;
      const decel = input.brake ? 28 : 0;
      state.brake = input.brake ? 1 : 0;

      const g = grade(state.d);
      state.vel += (accel - decel - g * 9.81 * 0.28 - state.vel * 0.115) * dt;
      state.vel = clamp(state.vel, 0, topSpeed);

      const speedFrac = clamp(state.vel / 28, 0, 1);
      state.steer = T.MathUtils.lerp(state.steer, steerIn * 0.45, Math.min(1, dt * 8.5));
      const driftMult = input.drift ? 1.55 : 1.0;
      const lateralForce = steerIn * 14.5 * speedFrac * driftMult;
      const lateralGrip = input.drift ? 3.2 : 7.8;
      state.latVel += (lateralForce - state.latVel * lateralGrip) * dt;
      state.l += state.latVel * dt;

      const maxL = PAVE - 0.85;
      if (state.l > maxL) {
        state.l = maxL;
        state.latVel *= -0.25;
        state.vel *= 0.94;
      } else if (state.l < -maxL) {
        state.l = -maxL;
        state.latVel *= -0.25;
        state.vel *= 0.94;
      }

      const targetYaw = input.drift
        ? -state.latVel * 0.028 - steerIn * 0.16 * speedFrac
        : -state.latVel * 0.012;
      state.yaw = T.MathUtils.lerp(state.yaw, targetYaw, Math.min(1, dt * 7.5));
      state.roll = T.MathUtils.lerp(state.roll, -steerIn * 0.038 * speedFrac * (input.drift ? 1.45 : 1), Math.min(1, dt * 7));
      state.pitch = T.MathUtils.lerp(state.pitch, (decel - accel) * 0.0009, Math.min(1, dt * 6));
      state.d = Math.min(LENGTH + 80, state.d + state.vel * dt);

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

      rig.update(d, now * 0.001);
      u.under.value = tunnelShade(d);
      u.snowMode.value = 1;
      u.damp.value = Math.max(u.damp.value, 0.92);
      // Lift sightline to match terrainReach (1700 m) with rich alpine winter mist
      u.sight.value = 2100;
      u.forest.value = 0.20;
      u.rain.value *= 1 - u.under.value;
      syncGlbLightRig(glbLightRig, u);
      u.playerPos.value.copy(carPos);
      u.playerDir.value.set(Math.sin(a), 0, -Math.cos(a));
      u.brakePower.value = state.brake;
      u.lampsOn.value = Math.max(0.4, u.under.value);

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
          nightFactor: u.under.value * 0.4,
        });
      } else if (playerMotor) {
        playerMotor.pose(d / 0.34, state.steer, state.pitch, state.roll, state.heave, state.brake, u.lampsOn.value, 0, d / 0.34);
      }
      playerCarObj.updateMatrixWorld(true);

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
            nightFactor: u.under.value * 0.4,
          });
          r.glb.root.updateMatrixWorld(true);
        } else if (r.fallback) {
          r.fallback.position.copy(rp);
          r.fallback.rotation.set(Math.atan(grade(r.d)), -ra, Math.atan(bank(r.d)), 'YXZ');
        }
      }

      // Strada AudioDirector — MUST pass `nearby: []` and ALL numeric fields (fixes TypeError & NaN silence!)
      if (audio && !paused) {
        try {
          const kmh = state.vel * 3.6;
          const gear = clamp(Math.floor(kmh / 42) + 1, 1, 7);
          const rpm = clamp(1200 + ((kmh % 42) / 42) * 5800 + (input.nitro ? 850 : 0), 900, 8200);
          const slip = clamp(Math.abs(state.latVel) / 10 + (input.drift ? 0.55 : 0), 0, 1);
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
            carId: carEntry.baseId,
            throttle: input.gas || input.nitro ? 1 : 0,
            driveLoad: input.nitro ? 1 : input.gas ? 0.85 : 0.08,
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
            scrape: Math.abs(state.l) > PAVE - 0.9 ? 0.65 : 0,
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
      if (!Number.isFinite(probeMark) || Math.abs(d - probeMark) > 55 || probeFace > 0) {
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
      const camYaw = a + state.yaw * 0.45;
      const g = grade(d);
      camera.position.set(
        carPos.x - Math.sin(camYaw) * cd,
        carPos.y + ch - g * cd,
        carPos.z + Math.cos(camYaw) * cd
      );
      camera.fov = (camMode >= 2 ? 68 : 56) + (input.nitro ? 8 : 0) + clamp(state.vel / 80, 0, 1) * 7;
      camera.lookAt(carPos.x + Math.sin(a) * 14, carPos.y + 1.15 + g * 14, carPos.z - Math.cos(a) * 14);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      u.eyePos.value.copy(camera.position);
      playerCarObj.visible = camMode < 2;

      snowfall.update({ d, yaw: state.yaw, vel: state.vel, sideVel: state.latVel }, camera, mainTarget.height);

      chaseHeli.update({
        d,
        carPos,
        camera,
        vel: state.vel,
        time: now * 0.001,
        dt,
        under: u.under.value,
        audioDirector: audio,
        muted: prefs.muted,
        sfx: prefs.sfx,
        paused,
      });

      // Exact Strada plane-normal planar reflection pass (zero allocations, every 3rd frame while driving fast!)
      const mirrorCadence = state.vel > 25 ? 3 : 2;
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
        elPos.innerHTML = `${place}<span style="font-size:11px;color:rgba(255,255,255,0.55);">/6</span>`;
        const sec = sections[stageAt(d)];
        const remVal = prefs.imperial ? Math.max(0, (LENGTH - d) / 1609.34).toFixed(1) + ' mi left' : Math.max(0, (LENGTH - d) / 1000).toFixed(1) + ' km left';
        elSec.textContent = `${sec.name} · ${remVal}`;
        elTime.textContent = timeStr(state.time);
        const speedVal = Math.round(state.vel * (prefs.imperial ? 2.23694 : 3.6));
        elSpeed.textContent = String(speedVal);
        elGear.textContent = String(clamp(Math.floor((state.vel * 3.6) / 42) + 1, 1, 7));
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
