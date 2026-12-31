import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

import { buildMicroKart } from './scene/MicroKartBuilder.js';
import { preloadCoreCosmoCars } from './scene/CosmoCarLoader.js';
import { createHdriEnvironmentManager } from './scene/HdriEnvironmentManager.js';
import { configurePbrAnisotropy } from './scene/PbrAssetManager.js';
import { loadS64ModularCar } from './scene/S64CarLoader.js';
import { normalizeCarId, normalizeMapId } from './types/game';
import { buildGoldenHourAtmosphere } from './scene/GoldenHourAtmosphere.js';
import {
  buildWeatherSystem,
  normalizeWeatherMode,
  getNextWeatherMode,
} from './scene/WeatherSystem.js';
import {
  BASE_GROUND_Y,
  getTrackSplineForMap,
  resolveCircuitTrackId,
  resolveTrackThemeKey,
} from './scene/WorldTrackRegistry.js';
import { buildPitLaneGarage } from './scene/PitLaneGarageBuilder.js';
import { buildRealWorldMap } from './scene/RealWorldMapBuilder.js';
import {
  getDefaultEnvironmentForMap,
  normalizeSeasonMode,
  normalizeTimeOfDayMode,
} from './scene/SlowRoadsWorldBuilder.js';
import { createKartPhysicsController } from './physics/KartPhysicsController.js';
import { createWebAudioSynth } from './audio/WebAudioSynth.js';
import { createPowerupManager } from './combat/PowerupManager.js';
import { createTrackObstacleManager } from './combat/TrackObstacleManager.js';
import { createCivilianTrafficManager } from './combat/CivilianTrafficManager.js';
import { createRivalRacersController } from './combat/RivalRacersController.js';
import { createVFXManager } from './scene/VFXManager.js';
import { createGhostCarManager } from './scene/GhostCarManager.js';
import {
  installGt7ThreeToneMapping,
  isGt7ToneMappingInstalled,
} from './rendering/gt7ToneMapping';
import { createPhysicalSky } from './rendering/physicalSky';
import { createRainFx, MAX_RAIN_OCCLUSION_ZONES } from './rendering/rainFx';
import {
  setAsphaltQuality,
  setAsphaltWetness,
  setAsphaltStandingWater,
  setAsphaltDryingLine,
  setAsphaltLighting,
  setAsphaltPlayerHeadlights,
  setAsphaltStreetLampPositions,
  MAX_ASPHALT_STREETLAMPS,
  advanceAsphaltRain,
} from './rendering/asphaltSheen';
import {
  createCinematicGradePass,
  updateCinematicGradePass,
} from './rendering/nitroPostFx';
import { PostFXPipeline } from './rendering/postFXPipeline';
import { ColorGradingController, LUT_GLSL } from './rendering/colorGradingLUT';
import {
  computeAutoHeadlightLevel,
  computeHeadlightProximityAttenuation,
  getHdrGlowConfig,
  getWeatherAtmosphereSpec,
  normalizePhase1TimeOfDay,
  normalizePhase1Weather,
} from './rendering/lightingLook';
import { createLiveReflectionProbe } from './rendering/liveReflectionProbe';
import { WORLD_UNITS_PER_METER } from './rendering/worldScale';
import { setCarEnvironmentMode, setCarMaterialQuality } from './rendering/portedCarMaterials';
import { setTyreLookQuality, updatePlayerTyreLook } from './rendering/tyreLook';
import {
  createShowroomStudioRig,
  SHOWROOM_HALL_EXPOSURE,
  SHOWROOM_ENV_INTENSITY,
  LOBBY_ENV_INTENSITY,
  GARAGE_ENV_INTENSITY,
  LOBBY_DARK_BG_HEX,
  NIGHT_OBSIDIAN_BG_HEX,
  GARAGE_BG_BLURRINESS,
  GARAGE_BG_INTENSITY,
  GARAGE_BG_ROTATION_Y,
} from './rendering/showroomGarage';
import { createRacingLineController } from './rendering/racingLineVisual';
import { createWindscreenWaterSystem } from './rendering/windscreenWater';
import { installSpecularAa } from './rendering/specularAa';
import { HeadlightCones } from './rendering/headlightCones';
import { TyreSpray } from './rendering/tyreSpray';
import { createAlpineLobbyDeckRig } from './rendering/alpineLobbyDeck';
import { createBayformGarageRoomRig } from './rendering/bayformGarageRoom';
import { GarageUpgradeFX } from './rendering/garageUpgradeFX';
import {
  createCarPersonalization,
  disposePersonalizationCache,
  getNitroFlameColors,
  inspectCarPersonalizationCapabilities,
  normalizePaintFinish,
  normalizeRimFinish,
  normalizeStripeStyle,
  normalizeWindowTint,
  prewarmPersonalizationShaders,
} from './rendering/carPersonalizationFX';
import {
  NitroBoostVFX,
  collectExhaustSockets,
} from './rendering/nitroBoostVFX';

let hapticsEnabledFlag = true;
if (typeof window !== 'undefined') {
  window.__theRaceHapticsEnabled = true;
}

function triggerHaptic(pattern) {
  if (!hapticsEnabledFlag || (typeof window !== 'undefined' && window.__theRaceHapticsEnabled === false)) {
    return;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked haptics
  }
}

async function initApp() {
  if (typeof window !== 'undefined') {
    if (window.__theRaceAppInitialized) return;
    window.__theRaceAppInitialized = true;
  }
  const container = document.getElementById('canvas-container');

  // -------------------------------------------------------------------------
  // 1. THREE.JS SCENE, RENDERER & ACES FILMIC + UNREAL BLOOM POST-PROCESSING
  // -------------------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x181312);
  scene.fog = new THREE.FogExp2(0x181312, 0.018);

  const initViewportW = Math.max(1, window.innerWidth || container?.clientWidth || 1280);
  const initViewportH = Math.max(1, window.innerHeight || container?.clientHeight || 720);
  const camera = new THREE.PerspectiveCamera(
    54,
    initViewportW / initViewportH,
    0.002, // 2mm near plane for 1:87 HO micro-scale closeups!
    12.0
  );

  // Software WebGL detector (SwiftShader / llvmpipe / WARP) — adjusts GPU cost only, never scene content
  const isSoftwareGl = (() => {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  })();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  const urlParams = new URLSearchParams(window.location.search);
  const isScreenshotUrl = urlParams.get('screenshot') === '1';
  const isScreenshotMode = isScreenshotUrl;

  // Immediately initialize Welcome Button warmup state & grab keyboard focus into the iframe
  // so pressing Enter never triggers a parent-frame toolbar Reload button or flashes prematurely
  const earlyBtnWelcomeStart = document.getElementById('btn-welcome-start');
  const earlyWelcomeStartText = document.getElementById('welcome-start-text');
  const earlyWelcomeEnterKbd = document.getElementById('welcome-enter-kbd');
  const earlyWelcomeProgressFill = document.getElementById('welcome-btn-progress-fill');
  if (!isScreenshotMode && earlyBtnWelcomeStart) {
    earlyBtnWelcomeStart.classList.add('is-warming-up');
    if (earlyWelcomeProgressFill) earlyWelcomeProgressFill.style.width = '8%';
    if (earlyWelcomeStartText) earlyWelcomeStartText.textContent = 'PREPARING CIRCUIT...';
    if (earlyWelcomeEnterKbd) earlyWelcomeEnterKbd.textContent = '8%';
    try {
      window.focus();
      earlyBtnWelcomeStart.focus({ preventScroll: true });
    } catch (_e) {
      // Ignore cross-origin focus restrictions
    }
  }

  const isMobileDevice =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      (('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0) &&
        Math.min(window.innerWidth || 1024, window.innerHeight || 1024) <= 920));
  const rawDevicePixelRatio = window.devicePixelRatio || 1;
  // Width-based resolution policy (Round 6 §0B/§4): target sharp 1280-1360px buffers on phones,
  // never crushing 800-915px CSS phones down to ~700px wide.
  function computeTargetPixelRatio(targetWidthPx, floorWidthPx = 960, ceilWidthPx = 1600) {
    const cssW = Math.max(320, window.innerWidth || container?.clientWidth || 1280);
    const desiredW = Math.min(ceilWidthPx, Math.max(floorWidthPx, targetWidthPx));
    const maxSafeDpr = Math.min(rawDevicePixelRatio, isMobileDevice ? 2.0 : 1.75);
    return Number(Math.max(0.85, Math.min(maxSafeDpr, desiredW / cssW)).toFixed(3));
  }
  const minReadableDpr = () => {
    const cssW = Math.max(320, window.innerWidth || container?.clientWidth || 1280);
    return Math.min(rawDevicePixelRatio, Math.max(1.0, 960 / cssW));
  };
  const maxDefaultDpr = isMobileDevice
    ? computeTargetPixelRatio(1280, 960, 1560)
    : Math.min(rawDevicePixelRatio, 1.75);
  const garageHdPixelRatio = isSoftwareGl || isScreenshotUrl ? 1.0 : maxDefaultDpr;
  let currentPixelRatio = garageHdPixelRatio;
  renderer.setPixelRatio(currentPixelRatio);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  installGt7ThreeToneMapping();
  installSpecularAa();
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = SHOWROOM_HALL_EXPOSURE;
  renderer.debug.checkShaderErrors = Boolean(import.meta.env?.DEV);
  configurePbrAnisotropy(isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy());
  container.appendChild(renderer.domElement);

  // Layer 6 Crash-Proof GPU Shield: WebGL Context Loss & Auto-Restore Recovery
  let isWebGLContextLost = false;
  let hdriManager = null;
  let watchdogSamples = 0;
  let watchdogAccumMs = 0;
  let raceEntryGraceFrames = 0;
  let lastAnimateErrorLogMs = 0;
  let gpuLowPowerTier = isSoftwareGl;
  let contextLostBanner = null;
  function setContextLostBannerVisible(show) {
    if (show) {
      if (!contextLostBanner && typeof document !== 'undefined') {
        contextLostBanner = document.createElement('div');
        contextLostBanner.textContent = 'GPU CONTEXT LOST — RESTORING…';
        contextLostBanner.style.cssText =
          'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99999;padding:6px 14px;border-radius:999px;background:rgba(185,28,28,0.92);color:#fff;font:700 12px/1.2 system-ui,sans-serif;letter-spacing:0.06em;pointer-events:none;';
        document.body.appendChild(contextLostBanner);
      }
      if (contextLostBanner) contextLostBanner.style.display = 'block';
    } else if (contextLostBanner) {
      contextLostBanner.style.display = 'none';
    }
  }
  renderer.domElement.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      isWebGLContextLost = true;
      setContextLostBannerVisible(true);
      console.warn('[GPU Shield] WebGL context lost — pausing render loop safely for auto-restore.');
    },
    false
  );
  renderer.domElement.addEventListener(
    'webglcontextrestored',
    () => {
      isWebGLContextLost = false;
      setContextLostBannerVisible(false);
      console.info('[GPU Shield] WebGL context restored — rebuilding HDRI PMREM and resuming.');
      if (hdriManager && hdriManager.handleContextRestored) {
        hdriManager.handleContextRestored();
      }
      if (liveReflectionProbe && liveReflectionProbe.handleContextRestored) {
        liveReflectionProbe.handleContextRestored();
      }
      if (cachedAlpineEnvRT) {
        try {
          cachedAlpineEnvRT.dispose();
        } catch {
          // ignore lost context disposal
        }
        cachedAlpineEnvRT = null;
        cachedAlpineEnvKey = '';
      }
      if (alpinePanoEnvCache.size > 0) {
        alpinePanoEnvCache.forEach((rt) => {
          try {
            rt?.dispose?.();
          } catch {
            // ignore
          }
        });
        alpinePanoEnvCache.clear();
      }
      renderer.setSize(window.innerWidth, window.innerHeight);
      syncPostSize();
    },
    false
  );

  // Calibrated Dark-Modern Automotive Design Studio PMREM:
  // Deep charcoal-obsidian studio shell + controlled overhead linear softboxes + sculpted cool/warm rim accents
  // so metallic car paint gets crisp studio reflections WITHOUT harsh white specular blowout on the hood/roof.
  function createAutomotiveStudioEnv() {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0c111b);

    // Enclosed charcoal studio cyclorama shell
    const studioDome = new THREE.Mesh(
      new THREE.SphereGeometry(26, 24, 14),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.08, 0.11, 0.16),
        side: THREE.BackSide,
      })
    );
    envScene.add(studioDome);

    // Dark matte slate floor bounce so lower car doors & rocker panels show rich studio contrast
    const floorBounce = new THREE.Mesh(
      new THREE.CircleGeometry(24, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.065, 0.09) })
    );
    floorBounce.rotation.x = -Math.PI / 2;
    floorBounce.position.y = -4.5;
    envScene.add(floorBounce);

    // Restrained 360° studio mid-wall reflection ribbon (clean horizontal bodyline highlight across doors/fenders)
    const horizonRing = new THREE.Mesh(
      new THREE.CylinderGeometry(17, 17, 2.8, 32, 1, true),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.46, 0.52, 0.62),
        side: THREE.BackSide,
      })
    );
    horizonRing.position.set(0, 1.2, 0);
    envScene.add(horizonRing);

    const stripGeo = new THREE.BoxGeometry(1, 1, 1);

    // 1. Crisp overhead architectural diffuser bars (sculpts metallic roof, hood creases & fenders sharply)
    const topStripCenter = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 1.86, 2.02) })
    );
    topStripCenter.position.set(0, 12.6, 0);
    topStripCenter.scale.set(1.8, 0.22, 18.0);
    envScene.add(topStripCenter);

    const topStripSideA = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.18, 1.28, 1.44) })
    );
    topStripSideA.position.set(7.4, 10.4, 0);
    topStripSideA.rotation.z = 0.28;
    topStripSideA.scale.set(1.4, 0.22, 16.0);
    envScene.add(topStripSideA);

    const topStripSideB = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.18, 1.28, 1.44) })
    );
    topStripSideB.position.set(-7.4, 10.4, 0);
    topStripSideB.rotation.z = -0.28;
    topStripSideB.scale.set(1.4, 0.22, 16.0);
    envScene.add(topStripSideB);

    // 2. Front-right soft cool-neutral studio key softbox (sculpts front fenders, glass & alloy spokes)
    const keyStrip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.96, 1.02, 1.12) })
    );
    keyStrip.position.set(12.5, 5.2, 10.5);
    keyStrip.lookAt(0, 0, 0);
    keyStrip.scale.set(5.8, 2.0, 0.25);
    envScene.add(keyStrip);

    // 3. Subtle warm-champagne rear-right rim accent panel (sculpts rear haunches & roofline crease)
    const warmRimStrip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.24, 1.02, 0.74) })
    );
    warmRimStrip.position.set(11.5, 4.4, -11.5);
    warmRimStrip.lookAt(0, 0, 0);
    warmRimStrip.scale.set(6.8, 2.2, 0.25);
    envScene.add(warmRimStrip);

    // 4. Opposite cool-slate architectural fill bar
    const coolFillStrip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.68, 0.78, 0.92) })
    );
    coolFillStrip.position.set(-12.5, 5.6, -8.5);
    coolFillStrip.lookAt(0, 0, 0);
    coolFillStrip.scale.set(5.5, 1.6, 0.25);
    envScene.add(coolFillStrip);

    return envScene;
  }

  function createMidnightOutdoorEnv() {
    const nightScene = new THREE.Scene();
    nightScene.background = new THREE.Color(0x050a18);
    const domeGeo = new THREE.SphereGeometry(28, 16, 10);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x0b1730,
      side: THREE.BackSide,
    });
    nightScene.add(new THREE.Mesh(domeGeo, domeMat));

    const stripGeo = new THREE.BoxGeometry(1, 1, 1);
    // Cool moonlit zenith ribbon for glossy midnight car roofs & glass curtain walls
    const moonStrip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 0.68, 1.15) })
    );
    moonStrip.position.set(0, 14, -4);
    moonStrip.scale.set(5.2, 0.25, 14.0);
    nightScene.add(moonStrip);

    // Symmetrical cool silver-slate moonlit horizon bounce (eliminates fake orange-left / blue-right road split!)
    const sideSlateL = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.36, 0.46, 0.64) })
    );
    sideSlateL.position.set(-14, 3.4, 0);
    sideSlateL.scale.set(0.35, 3.2, 22.0);
    nightScene.add(sideSlateL);

    const sideSlateR = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.36, 0.46, 0.64) })
    );
    sideSlateR.position.set(14, 3.4, 0);
    sideSlateR.scale.set(0.35, 3.2, 22.0);
    nightScene.add(sideSlateR);

    // Distant cool-blue horizon skyline bounce ahead (-Z)
    const horizonStrip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.56, 0.82) })
    );
    horizonStrip.position.set(0, 3.0, -15);
    horizonStrip.scale.set(22.0, 2.8, 0.35);
    nightScene.add(horizonStrip);

    // Soft symmetrical overhead moonlit cloud deck so dark cars show clean liquid highlights
    const cloudDeck = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.52, 0.72) })
    );
    cloudDeck.position.set(0, 11.5, 0);
    cloudDeck.scale.set(18.0, 0.35, 22.0);
    nightScene.add(cloudDeck);

    const rearHorizonGlow = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.34, 0.44, 0.68) })
    );
    rearHorizonGlow.position.set(0, 3.2, 14.5);
    rearHorizonGlow.scale.set(20.0, 2.8, 0.35);
    nightScene.add(rearHorizonGlow);

    return nightScene;
  }

  function createDaylightOutdoorEnv() {
    const dayScene = new THREE.Scene();
    dayScene.background = new THREE.Color(0x4b89d8);
    const domeGeo = new THREE.SphereGeometry(28, 16, 10);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x5c9be6,
      side: THREE.BackSide,
    });
    dayScene.add(new THREE.Mesh(domeGeo, domeMat));

    const stripGeo = new THREE.BoxGeometry(1, 1, 1);
    // Crisp sunlit sky zenith reflection across car roofs & hoods
    const skyTop = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.12, 1.65) })
    );
    skyTop.position.set(0, 14.0, 0);
    skyTop.scale.set(22.0, 0.4, 22.0);
    dayScene.add(skyTop);

    // Bright solar highlight + 360-degree luminous horizon sky band (so rear deck & flanks reflect sky cleanly)
    const sunPatch = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.25, 1.95) })
    );
    sunPatch.position.set(5.5, 9.5, -13.5);
    sunPatch.scale.set(9.0, 4.5, 0.5);
    dayScene.add(sunPatch);

    const horizonFwd = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.56, 1.70) })
    );
    horizonFwd.position.set(0, 2.8, -15.0);
    horizonFwd.scale.set(24.0, 4.0, 0.4);
    dayScene.add(horizonFwd);

    const horizonRear = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.32, 1.48, 1.68) })
    );
    horizonRear.position.set(0, 3.0, 15.0);
    horizonRear.scale.set(24.0, 4.2, 0.4);
    dayScene.add(horizonRear);

    const sideL = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.18, 1.38, 1.62) })
    );
    sideL.position.set(-15.0, 3.4, 0);
    sideL.scale.set(0.4, 4.0, 24.0);
    dayScene.add(sideL);

    const sideR = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.18, 1.38, 1.62) })
    );
    sideR.position.set(15.0, 3.4, 0);
    sideR.scale.set(0.4, 4.0, 24.0);
    dayScene.add(sideR);

    // Warm asphalt lower-hemisphere bounce
    const ground = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.20, 0.22, 0.25) })
    );
    ground.position.set(0, -6.5, 0);
    ground.scale.set(28.0, 0.4, 28.0);
    dayScene.add(ground);

    return dayScene;
  }

  function createSunsetOutdoorEnv() {
    const sunsetScene = new THREE.Scene();
    sunsetScene.background = new THREE.Color(0x3b445e);
    const domeGeo = new THREE.SphereGeometry(28, 16, 10);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x4f5670,
      side: THREE.BackSide,
    });
    sunsetScene.add(new THREE.Mesh(domeGeo, domeMat));

    const stripGeo = new THREE.BoxGeometry(1, 1, 1);
    // Soft balanced warm amber low sun glow ahead (-Z) without harsh side clipping
    const sunBand = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 0.96, 0.64) })
    );
    sunBand.position.set(0, 4.2, -14.5);
    sunBand.scale.set(22.0, 5.2, 0.4);
    sunsetScene.add(sunBand);

    // Subtle warm-slate rear horizon bounce (+Z)
    const rearGlow = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.92, 0.78, 0.76) })
    );
    rearGlow.position.set(0, 4.0, 14.5);
    rearGlow.scale.set(22.0, 4.8, 0.4);
    sunsetScene.add(rearGlow);

    // Soft rose-gold overhead sky dome reflection
    const cloudCanopy = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.06, 0.86, 0.80) })
    );
    cloudCanopy.position.set(0, 12.5, 0);
    cloudCanopy.scale.set(20.0, 0.35, 20.0);
    sunsetScene.add(cloudCanopy);

    // Symmetrical balanced warm-cool lateral horizon reflections (no hard left/right split!)
    const sideGlowL = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.98, 0.82, 0.72) })
    );
    sideGlowL.position.set(-14, 4.0, 0);
    sideGlowL.scale.set(0.35, 4.2, 22.0);
    sunsetScene.add(sideGlowL);

    const sideGlowR = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.92, 0.80, 0.74) })
    );
    sideGlowR.position.set(14, 4.0, 0);
    sideGlowR.scale.set(0.35, 4.2, 22.0);
    sunsetScene.add(sideGlowR);

    return sunsetScene;
  }

  function createFogOutdoorEnv() {
    const fogScene = new THREE.Scene();
    fogScene.background = new THREE.Color(0x8899ad);
    const domeGeo = new THREE.SphereGeometry(28, 16, 10);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x9aaaba,
      side: THREE.BackSide,
    });
    fogScene.add(new THREE.Mesh(domeGeo, domeMat));

    const stripGeo = new THREE.BoxGeometry(1, 1, 1);
    // Diffused moody overcast silver cloud zenith
    const overcastTop = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.16, 1.24, 1.34) })
    );
    overcastTop.position.set(0, 13.5, 0);
    overcastTop.scale.set(20.0, 0.35, 20.0);
    fogScene.add(overcastTop);

    const rearSilver = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 1.04, 1.15) })
    );
    rearSilver.position.set(0, 3.2, 14.5);
    rearSilver.scale.set(20.0, 3.8, 0.35);
    fogScene.add(rearSilver);

    const mistBounceL = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.88, 0.92, 0.98) })
    );
    mistBounceL.position.set(-14, 3.0, 0);
    mistBounceL.scale.set(0.35, 2.8, 18.0);
    fogScene.add(mistBounceL);

    const mistBounceR = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.88, 0.92, 0.98) })
    );
    mistBounceR.position.set(14, 3.0, 0);
    mistBounceR.scale.set(0.35, 2.8, 18.0);
    fogScene.add(mistBounceR);

    return fogScene;
  }

  // Cached Lazy PMREM Environment Map Baker:
  // Only bake the active studio environment at boot; outdoor Day/Night/Sunset/Fog PMREMs bake once on demand
  // and remain cached forever (eliminates 4 redundant synchronous PMREM stalls at startup!).
  const cachedFallbackEnvs = {
    studio: null,
    day: null,
    night: null,
    sunset: null,
    fog: null,
  };

  function bakeSingleFallbackEnv(kind, sceneFactory, sigma = 0.04) {
    if (cachedFallbackEnvs[kind]) return cachedFallbackEnvs[kind];
    const gen = new THREE.PMREMGenerator(renderer);
    const tmpScene = sceneFactory();
    const rt = gen.fromScene(tmpScene, sigma);
    const tex = rt.texture;
    tmpScene.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        obj.material?.dispose();
      }
    });
    gen.dispose();
    cachedFallbackEnvs[kind] = tex;
    return tex;
  }

  const fallbackStudioEnvTex = bakeSingleFallbackEnv('studio', createAutomotiveStudioEnv, 0.045);
  scene.environment = fallbackStudioEnvTex;
  scene.environmentIntensity = 0.76;

  function getCustomOutdoorEnvTexForTod(todMode, weatherMode = currentWeather) {
    const t = normalizePhase1TimeOfDay(todMode);
    const w = normalizePhase1Weather(weatherMode);
    if (w === 'heavy_storm') {
      return bakeSingleFallbackEnv('fog', createFogOutdoorEnv, 0.08);
    }
    if (t === 'midnight' || t === 'twilight') {
      return bakeSingleFallbackEnv('night', createMidnightOutdoorEnv, 0.075);
    }
    if (w === 'overcast' || w === 'light_rain') {
      return bakeSingleFallbackEnv('fog', createFogOutdoorEnv, 0.08);
    }
    if (t === 'sunset' || t === 'golden_hour' || t === 'dawn') {
      return bakeSingleFallbackEnv('sunset', createSunsetOutdoorEnv, 0.085);
    }
    return bakeSingleFallbackEnv('day', createDaylightOutdoorEnv, 0.06);
  }

  let cachedAlpineEnvKey = '';
  let cachedAlpineEnvRT = null;
  function withSavedRendererState(fn) {
    const prevRT = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevToneMapping = renderer.toneMapping;
    const prevExposure = renderer.toneMappingExposure;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevShadowNeeds = renderer.shadowMap.needsUpdate;
    const prevScissorTest = renderer.getScissorTest();
    const prevViewport = renderer.getViewport(new THREE.Vector4());
    const prevScissor = renderer.getScissor(new THREE.Vector4());
    try {
      return fn();
    } finally {
      renderer.setRenderTarget(prevRT);
      renderer.autoClear = prevAutoClear;
      renderer.toneMapping = prevToneMapping;
      renderer.toneMappingExposure = prevExposure;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.shadowMap.needsUpdate = prevShadowNeeds;
      renderer.setViewport(prevViewport.x, prevViewport.y, prevViewport.z, prevViewport.w);
      renderer.setScissor(prevScissor.x, prevScissor.y, prevScissor.z, prevScissor.w);
      renderer.setScissorTest(prevScissorTest);
    }
  }

  // Round 6 Wave 2: Local road-fitted planar mirror RT for wet Alpine puddles (?mirror=0 toggle).
  const ENABLE_ALPINE_MIRROR = urlParams.get('mirror') !== '0';
  let alpineMirrorRT = null;
  let alpineMirrorFailed = false;
  let alpineMirrorFrame = 0;
  let alpineMirrorGlChecks = 2;
  let alpineMirrorActiveNow = false;
  const _mirrorCam = new THREE.PerspectiveCamera();
  const _mirrorProjMat = new THREE.Matrix4();
  const _mirrorPlanePt = new THREE.Vector3();
  const _mirrorPlaneN = new THREE.Vector3(0, 1, 0);
  const _mirrorSmoothPt = new THREE.Vector3();
  const _mirrorSmoothN = new THREE.Vector3(0, 1, 0);
  let _mirrorPlaneReady = false;
  const _mirrorCamDir = new THREE.Vector3();
  const _mirrorLook = new THREE.Vector3();
  const _mirrorReflTmp = new THREE.Vector3();

  function ensureAlpineMirrorRT() {
    const dbW = Math.max(2, renderer.domElement.width || 1024);
    const dbH = Math.max(2, renderer.domElement.height || 512);
    const targetW = Math.min(640, Math.max(256, Math.round(dbW * 0.38)));
    const targetH = Math.max(144, Math.round(targetW * (dbH / dbW)));
    if (alpineMirrorRT && alpineMirrorRT.width === targetW && alpineMirrorRT.height === targetH) {
      return alpineMirrorRT;
    }
    if (alpineMirrorRT) {
      alpineMirrorRT.dispose();
      alpineMirrorRT = null;
    }
    const glCtx = renderer.getContext();
    const wantHdrMirror = urlParams.get('mirrorhdr') === '1';
    const canHalfFloat = Boolean(
      wantHdrMirror &&
      glCtx &&
      (glCtx.getExtension?.('EXT_color_buffer_half_float') ||
        glCtx.getExtension?.('EXT_color_buffer_float')) &&
      glCtx.getExtension?.('OES_texture_half_float_linear')
    );
    alpineMirrorRT = new THREE.WebGLRenderTarget(targetW, targetH, {
      type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 0,
    });
    alpineMirrorGlChecks = 2;
    return alpineMirrorRT;
  }

  function updateAlpinePlanarMirror(worldMap, playerPos, playerFwd, dt) {
    alpineMirrorActiveNow = false;
    if (
      !ENABLE_ALPINE_MIRROR ||
      alpineMirrorFailed ||
      isSoftwareGl ||
      gpuLowPowerTier ||
      currentGraphicsQuality === 'low' ||
      !worldMap?.managesSkyAndFog ||
      !worldMap.getMirrorPlaneAt ||
      !worldMap.setMirrorHidden ||
      !worldMap.setPlanarMirror
    ) {
      worldMap?.setPlanarMirror?.(null, null, 0, 0);
      return;
    }
    const tunnelF = worldMap.getTunnelFactor ? worldMap.getTunnelFactor() : 0;
    const wetF = worldMap.getWetness ? worldMap.getWetness() : 0;
    if (tunnelF > 0.55 || wetF < 0.25) {
      worldMap.setPlanarMirror(null, null, 0, 0);
      return;
    }
    const ok = worldMap.getMirrorPlaneAt(playerPos, playerFwd, _mirrorPlanePt, _mirrorPlaneN);
    if (!ok) {
      worldMap.setPlanarMirror(null, null, 0, 0);
      return;
    }
    if (!_mirrorPlaneReady) {
      _mirrorSmoothPt.copy(_mirrorPlanePt);
      _mirrorSmoothN.copy(_mirrorPlaneN);
      _mirrorPlaneReady = true;
    } else {
      const k = Math.min(1, Math.max(0.05, dt * 4.0));
      _mirrorSmoothPt.lerp(_mirrorPlanePt, k);
      _mirrorSmoothN.lerp(_mirrorPlaneN, k).normalize();
    }
    const rt = ensureAlpineMirrorRT();
    alpineMirrorActiveNow = true;
    alpineMirrorFrame += 1;
    const stride = currentGraphicsQuality === 'high' ? 2 : 3;
    if (alpineMirrorFrame % stride !== 0 && alpineMirrorGlChecks <= 0) {
      worldMap.setPlanarMirror(rt.texture, _mirrorProjMat, _mirrorSmoothPt.y, 1.0 - tunnelF);
      return;
    }
    // Mirror main camera across fitted road plane (P = _mirrorSmoothPt, N = _mirrorSmoothN)
    const camToP = _mirrorReflTmp.subVectors(camera.position, _mirrorSmoothPt);
    const distP = camToP.dot(_mirrorSmoothN);
    if (distP <= 0.0005) {
      worldMap.setPlanarMirror(null, null, 0, 0);
      return;
    }
    _mirrorCam.fov = camera.fov;
    _mirrorCam.aspect = camera.aspect;
    _mirrorCam.near = camera.near;
    _mirrorCam.far = camera.far;
    _mirrorCam.position.copy(camera.position).addScaledVector(_mirrorSmoothN, -2.0 * distP);
    camera.getWorldDirection(_mirrorCamDir);
    const dirDot = _mirrorCamDir.dot(_mirrorSmoothN);
    _mirrorCamDir.addScaledVector(_mirrorSmoothN, -2.0 * dirDot).normalize();
    _mirrorLook.copy(_mirrorCam.position).add(_mirrorCamDir);
    _mirrorCam.up.set(0, 1, 0);
    _mirrorCam.lookAt(_mirrorLook);
    _mirrorCam.updateProjectionMatrix();
    _mirrorCam.updateMatrixWorld();
    _mirrorProjMat.multiplyMatrices(_mirrorCam.projectionMatrix, _mirrorCam.matrixWorldInverse);

    const glCtxAlive = renderer.getContext();
    if (!glCtxAlive || glCtxAlive.isContextLost?.()) {
      worldMap.setPlanarMirror(null, null, 0, 0);
      return;
    }

    // Strada (MIT) reflectionBand optimization: project forward road plane samples into reflected camera
    // to scissor out upper sky/ground rows the wet road can never sample.
    let scissorH = rt.height;
    const pm = _mirrorProjMat.elements;
    let upper = -1;
    let cap = Infinity;
    const sideX = playerFwd?.z || 0;
    const sideZ = -(playerFwd?.x || 0);
    const fwdLen = Math.hypot(playerFwd?.x || 0, playerFwd?.z || 0) || 1;
    const fx = (playerFwd?.x || 0) / fwdLen;
    const fz = (playerFwd?.z || -1) / fwdLen;
    const sx = sideX / fwdLen;
    const sz = sideZ / fwdLen;
    const halfSpan = 0.025; // ~7.4m half width covering 14m road + shoulder
    for (let k = 0; k < 5; k++) {
      const dist = (k * 28.0) * 0.003388;
      const py = _mirrorSmoothPt.y;
      for (const sgn of [-1, 1]) {
        const px = _mirrorSmoothPt.x + fx * dist + sx * (sgn * halfSpan);
        const pz = _mirrorSmoothPt.z + fz * dist + sz * (sgn * halfSpan);
        const w = pm[3] * px + pm[7] * py + pm[11] * pz + pm[15];
        const v = pm[1] * px + pm[5] * py + pm[9] * pz + pm[13];
        if (w > 0) {
          const r = v / w;
          if (r > upper) upper = r;
        } else if (w < 0) {
          const r = v / w;
          if (r < cap) cap = r;
        } else if (v > 0) {
          upper = 1;
        }
      }
    }
    if (upper <= 0.868 && cap >= upper) {
      scissorH = Math.min(rt.height, Math.max(16, Math.ceil((upper * 0.5 + 0.58) * rt.height) + 18));
    }

    try {
      withSavedRendererState(() => {
        renderer.shadowMap.autoUpdate = false;
        worldMap.setMirrorHidden(true);
        try {
          const glCtx = alpineMirrorGlChecks > 0 ? glCtxAlive : null;
          if (glCtx) {
            while (glCtx.getError() !== glCtx.NO_ERROR) {}
          }
          renderer.setRenderTarget(rt);
          renderer.setViewport(0, 0, rt.width, rt.height);
          renderer.setScissorTest(false);
          renderer.autoClear = true;
          renderer.clear();
          if (scissorH < rt.height) {
            renderer.setScissor(0, 0, rt.width, scissorH);
            renderer.setScissorTest(true);
          }
          renderer.render(scene, _mirrorCam);
          if (glCtx) {
            alpineMirrorGlChecks -= 1;
            const err = glCtx.getError();
            if (err !== glCtx.NO_ERROR) {
              alpineMirrorFailed = true;
              console.warn('[Mirror] Disabled after GL error:', err);
            }
          }
        } finally {
          worldMap.setMirrorHidden(false);
        }
      });
      if (!alpineMirrorFailed) {
        worldMap.setPlanarMirror(rt.texture, _mirrorProjMat, _mirrorSmoothPt.y, 1.0 - tunnelF);
      } else {
        worldMap.setPlanarMirror(null, null, 0, 0);
      }
    } catch (mirErr) {
      worldMap.setMirrorHidden(false);
      alpineMirrorFailed = true;
      worldMap.setPlanarMirror(null, null, 0, 0);
      console.warn('[Mirror] Disabled after exception:', mirErr);
    }
  }

  function getAlpineFallbackEnvTex(worldMap) {
    if (!worldMap || !worldMap.createEnvScene) return null;
    const presetKey = worldMap.getPresetKey ? worldMap.getPresetKey() : 'default';
    const cacheKey = `${worldMap.mapId || 'alpine'}:${presetKey}`;
    if (cachedAlpineEnvRT && cachedAlpineEnvKey === cacheKey) {
      return cachedAlpineEnvRT.texture;
    }
    let tmpScene = null;
    let gen = null;
    try {
      const nextRT = withSavedRendererState(() => {
        gen = new THREE.PMREMGenerator(renderer);
        tmpScene = worldMap.createEnvScene();
        return gen.fromScene(tmpScene, 0.045);
      });
      const prevRT = cachedAlpineEnvRT;
      cachedAlpineEnvRT = nextRT;
      cachedAlpineEnvKey = cacheKey;
      if (scene && scene.environment === prevRT?.texture) {
        scene.environment = nextRT.texture;
      }
      if (prevRT) prevRT.dispose();
      return nextRT.texture;
    } catch (err) {
      console.warn('[Env] Alpine PMREM fallback skipped safely:', err);
      return cachedAlpineEnvRT ? cachedAlpineEnvRT.texture : null;
    } finally {
      if (tmpScene) {
        tmpScene.traverse((obj) => {
          if (obj.isMesh) {
            obj.geometry?.dispose?.();
            obj.material?.dispose?.();
          }
        });
      }
      gen?.dispose?.();
    }
  }

  const alpinePanoEnvCache = new Map();
  const alpinePanoLoading = new Set();
  const alpinePanoLoader = new THREE.TextureLoader();
  function getAlpinePanoramaEnvTex(worldMap) {
    const url = worldMap?.getSkyPanoUrl?.();
    if (!url) return getAlpineFallbackEnvTex(worldMap);
    const cached = alpinePanoEnvCache.get(url);
    if (cached) return cached.texture;
    if (!alpinePanoLoading.has(url)) {
      alpinePanoLoading.add(url);
      alpinePanoLoader.load(
        url,
        (equirectTex) => {
          alpinePanoLoading.delete(url);
          let gen = null;
          try {
            const pmremRT = withSavedRendererState(() => {
              equirectTex.colorSpace = THREE.SRGBColorSpace;
              equirectTex.mapping = THREE.EquirectangularReflectionMapping;
              gen = new THREE.PMREMGenerator(renderer);
              gen.compileEquirectangularShader();
              return gen.fromEquirectangular(equirectTex);
            });
            alpinePanoEnvCache.set(url, pmremRT);
            if (
              activeWorldMap?.managesSkyAndFog &&
              activeWorldMap.getSkyPanoUrl?.() === url &&
              scene
            ) {
              scene.environment = pmremRT.texture;
            }
          } catch (err) {
            console.warn('[Env] Alpine panorama PMREM bake failed:', url, err);
          } finally {
            equirectTex?.dispose?.();
            gen?.dispose?.();
          }
        },
        undefined,
        () => {
          alpinePanoLoading.delete(url);
        }
      );
    }
    return getAlpineFallbackEnvTex(worldMap);
  }

  // Real 360° Photographic HDRI Manager (Poly Haven CC0 — venice_sunset, shanghai_bund, pizzo_pernice)
  hdriManager = createHdriEnvironmentManager(renderer, scene, fallbackStudioEnvTex);

  // Lazy Post-Processing Pipeline:
  // Do NOT allocate EffectComposer, full-res FloatType DepthTextures, UnrealBloomPass,
  // BokehPass, or FXAAShader at boot or during normal direct WebGL racing (~60–110 MB VRAM saved).
  let composer = null;
  let bokehPass = null;
  let sparkRenderPass = null;
  let bloomPass = null;
  let cinematicGradePass = null;
  let alpineLutController = null;
  let alpineLutPass = null;
  let lastAlpineLutComposerPreset = '';
  let fxaaPass = null;
  const postPassState = {
    bokehEnabled: false,
    bloomEnabled: true,
    bloomStrength: 0.02,
    bloomThreshold: 1.15,
    fxaaEnabled: true,
  };
  let pendingBokehRenderPatch = null;

  let postComposerFailed = false;
  let postComposerGlCheckFrames = 0;
  let postFxFallbackBanner = null;
  function showPostFxFallbackBanner(reason) {
    if (postFxFallbackBanner || typeof document === 'undefined') return;
    postFxFallbackBanner = document.createElement('div');
    postFxFallbackBanner.textContent = `POSTFX FALLBACK: ${reason}`;
    postFxFallbackBanner.style.cssText =
      'position:fixed;top:44px;left:50%;transform:translateX(-50%);z-index:99998;padding:4px 10px;border-radius:999px;background:rgba(180,83,9,0.88);color:#fff;font:700 10px/1.2 system-ui,sans-serif;letter-spacing:0.04em;pointer-events:none;';
    document.body.appendChild(postFxFallbackBanner);
  }

  function ensureComposerDepthTexture() {
    if (!composer || composer.renderTarget1.depthTexture) return;
    const rtSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (rtSize.x > 0 && rtSize.y > 0) {
      composer.renderTarget1.depthTexture = new THREE.DepthTexture(rtSize.x, rtSize.y, THREE.UnsignedIntType);
      composer.renderTarget1.dispose();
    }
  }

  function syncPostSize(w = window.innerWidth, h = window.innerHeight) {
    if (composer) {
      if (typeof composer.setPixelRatio === 'function') {
        composer.setPixelRatio(currentPixelRatio);
      }
      composer.setSize(w, h);
      postComposerGlCheckFrames = 2;
    }
    if (alpinePostFx) {
      alpinePostFx.resize(w, h, currentPixelRatio);
    }
    if (fxaaPass && fxaaPass.material?.uniforms?.resolution) {
      const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
      if (sz.x > 0 && sz.y > 0) {
        fxaaPass.material.uniforms.resolution.value.set(1.0 / sz.x, 1.0 / sz.y);
      }
    }
  }

  function ensurePostComposer() {
    if (composer) {
      if (postPassState.bokehEnabled) ensureComposerDepthTexture();
      return composer;
    }

    composer = new EffectComposer(renderer);
    // Permanently samples = 0 on Android WebGL2 (avoids MSAA blackout hazard).
    // Only allocate DepthTexture lazily when BokehPass is actually enabled so normal HalfFloat bloom/LUT
    // never risks an incomplete UnsignedIntType depth attachment on mobile Adreno/Mali GPUs.
    composer.renderTarget1.depthTexture = null;
    composer.renderTarget2.depthTexture = null;
    composer.renderTarget1.samples = 0;
    composer.renderTarget2.samples = 0;
    if (postPassState.bokehEnabled) {
      ensureComposerDepthTexture();
    }
    postComposerGlCheckFrames = 3;

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    bokehPass = new BokehPass(scene, camera, {
      focus: 0.12,
      aperture: 0.0065 * 0.35,
      maxblur: 0.0045 * 0.35,
    });
    const unusedDepthTarget = bokehPass._renderTargetDepth || bokehPass.renderTargetDepth;
    if (unusedDepthTarget) {
      unusedDepthTarget.dispose();
    }
    bokehPass.setSize = function (width, height) {
      this.materialBokeh.uniforms['aspect'].value = width / height;
    };

    // Single-pass hardware-depth BokehPass with a 12-tap Golden-Angle Vogel Spiral disc kernel
    bokehPass.materialBokeh.defines.DEPTH_PACKING = 0;
    bokehPass.materialBokeh.fragmentShader = /* glsl */ `
      #include <common>
      varying vec2 vUv;
      uniform sampler2D tColor;
      uniform sampler2D tDepth;
      uniform float maxblur;
      uniform float aperture;
      uniform float nearClip;
      uniform float farClip;
      uniform float focus;
      uniform float aspect;
      #include <packing>

      float getDepth( const in vec2 screenPosition ) {
        return texture2D( tDepth, screenPosition ).x;
      }

      float getViewZ( const in float depth ) {
        #if PERSPECTIVE_CAMERA == 1
          return perspectiveDepthToViewZ( depth, nearClip, farClip );
        #else
          return orthographicDepthToViewZ( depth, nearClip, farClip );
        #endif
      }

      void main() {
        vec2 aspectcorrect = vec2( 1.0, aspect );
        float viewZ = getViewZ( getDepth( vUv ) );
        float rawFactor = focus + viewZ;
        float deadzone = max( 0.011, focus * 0.095 );
        float absDiff = max( 0.0, abs( rawFactor ) - deadzone );
        float normScale = 1.0 / max( 0.22, focus * 1.15 );
        float signedFactor = sign( rawFactor ) * absDiff * ( 0.42 + 0.16 * normScale );
        vec2 dofblur = vec2( clamp( signedFactor * aperture, -maxblur, maxblur ) );
        vec2 radius = dofblur * aspectcorrect;

        vec4 col = texture2D( tColor, vUv );
        float centerBlurMag = abs( dofblur.x );
        if ( centerBlurMag < 0.00020 ) {
          gl_FragColor = vec4( col.rgb, 1.0 );
          return;
        }

        float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        float thetaJitter = ( ign - 0.5 ) * 0.45;
        float cj = cos( thetaJitter );
        float sj = sin( thetaJitter );
        mat2 rotMat = mat2( cj, -sj, sj, cj );

        vec4 acc = col;
        float totalWeight = 1.0;
        for ( int i = 1; i <= 12; i++ ) {
          float fi = float( i );
          float r = sqrt( fi / 12.5 );
          float theta = fi * 2.39996323;
          vec2 offset = rotMat * ( vec2( cos( theta ), sin( theta ) ) * r );
          vec2 sampleUv = vUv + offset * radius;
          acc += texture2D( tColor, sampleUv );
          totalWeight += 1.0;
        }

        gl_FragColor = vec4( acc.rgb / totalWeight, 1.0 );
      }
    `;
    bokehPass.materialBokeh.needsUpdate = true;
    bokehPass.enabled = postPassState.bokehEnabled;
    if (pendingBokehRenderPatch) {
      bokehPass.render = pendingBokehRenderPatch;
    }
    composer.addPass(bokehPass);

    sparkRenderPass = new RenderPass(sparkScene, camera);
    sparkRenderPass.clear = false;
    sparkRenderPass.enabled = false;
    composer.addPass(sparkRenderPass);

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor(window.innerWidth * 0.5)),
        Math.max(1, Math.floor(window.innerHeight * 0.5))
      ),
      postPassState.bloomStrength,
      0.16,
      postPassState.bloomThreshold
    );
    bloomPass.enabled = postPassState.bloomEnabled;
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    cinematicGradePass = createCinematicGradePass();
    composer.addPass(cinematicGradePass);

    if (!alpineLutController) {
      alpineLutController = new ColorGradingController({
        size: currentGraphicsQuality === 'high' ? 32 : 16,
        initial: 'neutral',
        intensity: 0.0,
        preload: 'none',
      });
    }
    alpineLutPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uLutA: { value: null },
        uLutB: { value: null },
        uBlend: { value: 0 },
        uLutIntensity: { value: 0 },
        uLutSize: { value: alpineLutController.size },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        varying vec2 vUv;
        #define LUT_TEX2D(s, uv) texture2D(s, uv)
        ${LUT_GLSL}
        void main() {
          vec4 texel = texture2D(tDiffuse, vUv);
          vec3 graded = applyColorGrading(clamp(texel.rgb, 0.0, 1.0));
          gl_FragColor = vec4(graded, texel.a);
        }
      `,
    });
    // Share live uniform object references directly so update(dt) is zero-allocation!
    alpineLutPass.uniforms.uLutA = alpineLutController.uniforms.uLutA;
    alpineLutPass.uniforms.uLutB = alpineLutController.uniforms.uLutB;
    alpineLutPass.uniforms.uBlend = alpineLutController.uniforms.uBlend;
    alpineLutPass.uniforms.uLutIntensity = alpineLutController.uniforms.uLutIntensity;
    alpineLutPass.uniforms.uLutSize = alpineLutController.uniforms.uLutSize;
    alpineLutPass.enabled = false;
    composer.addPass(alpineLutPass);

    fxaaPass = new ShaderPass(FXAAShader);
    fxaaPass.enabled = postPassState.fxaaEnabled;
    composer.addPass(fxaaPass);
    syncPostSize();

    return composer;
  }

  const orbitControls = new OrbitControls(camera, renderer.domElement);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.06;
  orbitControls.minDistance = 0.015;
  orbitControls.maxDistance = 2.2;
  orbitControls.target.set(0.0, 0.075, -0.03);
  orbitControls.enabled = false;

  // -------------------------------------------------------------------------
  // 2. INITIALIZE REAL-WORLD MAP REGISTRY & UNIQUE PER-TRACK SPLINE DATA
  // -------------------------------------------------------------------------
  let currentMapId = 'coast';
  let currentTrackId = resolveCircuitTrackId('coast', null);
  let currentWeather = 'clear';
  let initialSavedKitId = 'scion_gt';
  let initialSavedPaintHex = null;
  try {
    const savedMap = window.localStorage.getItem('the_race_3d_selected_map_v1');
    const savedTrack = window.localStorage.getItem('the_race_3d_selected_track_v1');
    if (savedMap) currentMapId = normalizeMapId(savedMap);
    currentTrackId = resolveCircuitTrackId(currentMapId, savedTrack);
    currentMapId = normalizeMapId(resolveTrackThemeKey(currentTrackId));
    window.localStorage.setItem('the_race_3d_selected_map_v1', currentMapId);
    window.localStorage.setItem('the_race_3d_selected_track_v1', currentTrackId);
    const savedWeather = window.localStorage.getItem('the_race_3d_weather_v2');
    if (savedWeather) currentWeather = normalizeWeatherMode(savedWeather);
    const heroMigrated = window.localStorage.getItem('the_race_3d_kaiju_hero_v1');
    if (!heroMigrated) {
      window.localStorage.setItem('the_race_3d_kaiju_hero_v1', '1');
      window.localStorage.setItem('the_race_3d_equipped_kit_v1', 'scion_gt');
      window.localStorage.removeItem('the_race_3d_equipped_paint_v1');
      initialSavedKitId = 'scion_gt';
      initialSavedPaintHex = null;
    } else {
      const savedKit = window.localStorage.getItem('the_race_3d_equipped_kit_v1');
      if (savedKit) initialSavedKitId = normalizeCarId(savedKit);
      const savedPaint = window.localStorage.getItem('the_race_3d_equipped_paint_v1');
      if (savedPaint && savedPaint.startsWith('#')) initialSavedPaintHex = savedPaint;
    }
  } catch (_e) {
    // ignore storage read error
  }

  const initialEnv = getDefaultEnvironmentForMap(currentMapId, currentTrackId);
  let currentSeason = initialEnv.season;
  let currentTimeOfDay = initialEnv.timeOfDay;

  function getHeadlightLevelForTimeOfDay(tod, weather = currentWeather) {
    return computeAutoHeadlightLevel(tod, weather);
  }

  let splineData = getTrackSplineForMap(currentMapId, currentTrackId);
  const sectorNames = {};
  function syncSectorNames(sData) {
    for (const k of Object.keys(sectorNames)) {
      delete sectorNames[k];
    }
    for (const sec of sData.sectors || []) {
      sectorNames[sec.id] = sec.name;
    }
  }
  syncSectorNames(splineData);

  // -------------------------------------------------------------------------
  // 3. BUILD OUTDOOR ATMOSPHERE, PIT-LANE GARAGE SHOWROOM & ACTIVE REAL-WORLD MAP
  // -------------------------------------------------------------------------
  const settings = {
    sunIntensity: 0.0,
    sunbeamIntensity: 0.0,
    lampIntensity: 1.15,
    trackGlowIntensity: 1.00,
    micGlowIntensity: 0.85,
    bloomStrength: 0.02,
    dofStrength: 0.0,
    toneMappingExposure: 0.76,
    showDustMotes: false,
    droneKartScale: false,
    panoKart100: true,
  };
  scene.environmentIntensity = 0.65;

  const atmosphere = buildGoldenHourAtmosphere(scene);
  const weatherSystem = buildWeatherSystem(scene);
  weatherSystem.setWeather(currentWeather);
  const physicalSky = createPhysicalSky(scene);
  physicalSky.setVisible(false);
  const rainFx = createRainFx(scene);
  rainFx.setVisible(false);
  // Phase 1 Visual Calibration: LibreCorsa volumetric twin headlight cones & wet-road tyre spray (zero-GC)
  const headlightCones = new HeadlightCones();
  scene.add(headlightCones.mesh);
  const tyreSpray = new TyreSpray();
  scene.add(tyreSpray.mesh);
  const _headlightEmitters = Array.from({ length: 5 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    fx: 0,
    fy: 0,
    fz: -1,
    rx: 1,
    ry: 0,
    rz: 0,
    groundY: 0,
    intensity: 1,
    halfSpacingM: 0.62,
    forwardOffsetM: 2.08,
    speedMs: 0,
    tailGlow: 0,
    isPlayer: false,
    maxReachM: 20.0,
  }));
  const _rainOcclusionZones = Array.from({ length: MAX_RAIN_OCCLUSION_ZONES }, () => ({
    minX: 0,
    minY: 0,
    minZ: 0,
    maxX: 0,
    maxY: 0,
    maxZ: 0,
  }));
  let currentDynamicCloudsEnabled = true;
  let civilianTrafficManager = null;
  let liveReflectionProbe = null;
  const _aheadTailPosVec = new THREE.Vector3();
  const _activeStreetLampPositions = Array.from(
    { length: MAX_ASPHALT_STREETLAMPS },
    () => new THREE.Vector3()
  );

  function syncPhase1Environment(snapImmediate = false) {
    const tod = normalizePhase1TimeOfDay(currentTimeOfDay);
    const weather = normalizePhase1Weather(currentWeather);
    physicalSky.setEnvironment(tod, weather, {
      biomeId: currentTrackId,
      snapImmediate,
    });
    const wSpec = getWeatherAtmosphereSpec(weather);
    rainFx.setIntensity(wSpec.rainIntensity, wSpec.windSpeedMs);
    setAsphaltWetness(wSpec.roadWetness);
    setAsphaltStandingWater(wSpec.standingWaterMm, wSpec.rainIntensity);
    if (civilianTrafficManager && civilianTrafficManager.setTimeOfDay) {
      civilianTrafficManager.setTimeOfDay(tod, weather);
    }
    if (liveReflectionProbe) {
      liveReflectionProbe.invalidate(true);
    }
  }

  if (hdriManager) {
    hdriManager.setShowroomBoost(true);
    hdriManager.setMapAndWeather(currentMapId, currentWeather);
  }
  const pitGarage = buildPitLaneGarage(scene, new THREE.Vector3(0.0, 0.088, 0.22));
  pitGarage.rootGroup.visible = true; // Shown in LOBBY & GARAGE Dark Red/Cyan Neon Showroom
  let activeWorldMap = null;
  let alpinePostFx = null;
  let lastAlpineLutPreset = '';
  let lastAlpinePostFxPreset = '';
  function disposeAlpinePostFx() {
    if (alpinePostFx) {
      alpinePostFx.dispose();
      alpinePostFx = null;
      lastAlpineLutPreset = '';
      lastAlpinePostFxPreset = '';
      renderer.toneMapping = isGt7ToneMappingInstalled()
        ? THREE.CustomToneMapping
        : THREE.ACESFilmicToneMapping;
    }
  }
  function ensureAlpinePostFx() {
    if (alpinePostFx) return alpinePostFx;
    if (!renderer.capabilities.isWebGL2 || isSoftwareGl || gpuLowPowerTier) return null;
    try {
      const q =
        currentGraphicsQuality === 'high'
          ? 'high'
          : currentGraphicsQuality === 'low'
            ? 'low'
            : 'medium';
      const fxPreset = activeWorldMap?.getPostFxPreset?.() || 'alpine_mist';
      const lutPreset = activeWorldMap?.getLutPreset?.() || 'alpine_mist';
      alpinePostFx = new PostFXPipeline(renderer, scene, camera, {
        quality: q,
        preset: fxPreset,
        lutPreset,
        lutSize: q === 'high' ? 32 : 16,
        lutIntensity: 0.82,
        bloom: { enabled: true, threshold: 0.94, softKnee: 0.35, strength: 0.34, radius: 0.44 },
        maxSpeedKmh: 360,
      });
      lastAlpinePostFxPreset = fxPreset;
      lastAlpineLutPreset = lutPreset;
      return alpinePostFx;
    } catch (err) {
      console.warn('[AlpinePostFX] Falling back to standard render path:', err);
      disposeAlpinePostFx();
      return null;
    }
  }
  function ensureActiveWorldMapBuilt(makeVisible = false) {
    if (activeWorldMap) {
      if (makeVisible) {
        activeWorldMap.rootGroup.visible = true;
      }
      if (activeWorldMap.setCamera) activeWorldMap.setCamera(camera);
      return activeWorldMap;
    }
    activeWorldMap = buildRealWorldMap(currentMapId, splineData, scene, {
      season: currentSeason,
      timeOfDay: currentTimeOfDay,
      camera,
      quality: isSoftwareGl || gpuLowPowerTier ? 'low' : currentGraphicsQuality,
    });
    if ((isSoftwareGl || gpuLowPowerTier) && activeWorldMap.setDetailLevel) {
      activeWorldMap.setDetailLevel(isSoftwareGl ? true : 'low');
    } else if (activeWorldMap.setDetailLevel) {
      activeWorldMap.setDetailLevel(currentGraphicsQuality);
    }
    activeWorldMap.rootGroup.visible = Boolean(makeVisible);
    return activeWorldMap;
  }

  const microKart = buildMicroKart();
  microKart.kartRoot.scale.setScalar(0.49);
  const playerNightFill = new THREE.PointLight(0x789bff, 0.0, 0.036, 1.8);
  playerNightFill.position.set(0.0, 0.0065, 0.0015);
  microKart.kartRoot.add(playerNightFill);
  if (microKart.setHeadlightIntensity) {
    microKart.setHeadlightIntensity(getHeadlightLevelForTimeOfDay(currentTimeOfDay), true);
  }
  scene.add(microKart.kartRoot);
  if (microKart.driftSmokeMesh) {
    scene.add(microKart.driftSmokeMesh);
  }
  let pendingCarCompileRafId = 0;
  let pendingCarCompileToken = 0;
  let attachedGarageFxCarRoot = null;
  let garageFxPrewarmed = false;
  let garageShadowDirty = true;
  let lastGarageShadowYaw = NaN;
  let lastLobbyShadowYaw = NaN;
  let lastGarageShadowUpdateMs = 0;
  let lastLobbyShadowUpdateMs = 0;
  let groundVersion = 0;
  function syncGarageFxAttachment() {
    if (!garageUpgradeFx) return;
    const carRoot =
      microKart.getActiveCarAssemblyRoot?.() || microKart.kartRoot || null;
    if (!carRoot || carRoot === attachedGarageFxCarRoot) return;
    try {
      garageUpgradeFx.attachToCar(carRoot);
      attachedGarageFxCarRoot = carRoot;
      if (!garageFxPrewarmed) {
        garageFxPrewarmed = true;
        garageUpgradeFx.prewarm(renderer, scene, camera);
      }
    } catch (_fxErr) {
      // Ignore empty bounds while car is still hydrating
    }
  }

  let activePersonalizationHandle = null;
  let activePersonalizationCarRoot = null;
  let activePersonalizationCfg = null;
  let activePersonalizationPlate = 'SAM';
  let activeNitroFlameColor = 'blue';
  let garageNitroVfx = null;
  let garageNitroCarRoot = null;
  let garageNitroBurstTimer = 0.0;
  let matchNitroWasActive = false;

  function disposeGarageNitroVfx() {
    garageNitroBurstTimer = 0.0;
    matchNitroWasActive = false;
    if (garageNitroVfx) {
      try {
        garageNitroVfx.stopImmediate?.();
        garageNitroVfx.dispose();
      } catch {}
      garageNitroVfx = null;
    }
    garageNitroCarRoot = null;
  }

  function stopGarageNitroPreview() {
    garageNitroBurstTimer = 0.0;
    matchNitroWasActive = false;
    disposeGarageNitroVfx();
  }

  function ensureGarageNitroVfx() {
    const carRoot = microKart.getActiveCarAssemblyRoot?.() || microKart.kartRoot || null;
    if (!carRoot) return null;
    if (garageNitroVfx && garageNitroCarRoot === carRoot) return garageNitroVfx;
    disposeGarageNitroVfx();
    try {
      carRoot.updateWorldMatrix(true, true);
      const inv = new THREE.Matrix4().copy(carRoot.matrixWorld).invert();
      const mat = new THREE.Matrix4();
      const b = new THREE.Box3();
      const s = new THREE.Box3();
      carRoot.traverseVisible((node) => {
        if (!node.isMesh) return;
        const n = (node.name || '').toLowerCase();
        if (
          n.includes('shadow') ||
          n.includes('pool') ||
          n.includes('halo') ||
          n.includes('plate') ||
          n.includes('spoiler') ||
          n.includes('wing') ||
          n.includes('garageupgradefx')
        ) {
          return;
        }
        if (!node.geometry?.boundingBox) node.geometry?.computeBoundingBox?.();
        if (!node.geometry?.boundingBox) return;
        s.copy(node.geometry.boundingBox);
        mat.multiplyMatrices(inv, node.matrixWorld);
        b.union(s.applyMatrix4(mat));
      });
      const size = b.getSize(new THREE.Vector3());
      const carLen = Math.max(0.008, size.z >= size.x ? size.z : size.x || 0.021);
      const rearDir = new THREE.Vector3(0, 0, -1);

      // Prefer verified lower rear diffuser sockets measured by SupercarLoader/MicroKartBuilder
      const verified = microKart.getActiveExhaustSockets?.();
      let sockets;
      if (Array.isArray(verified) && verified.length > 0) {
        sockets = verified.map((pt) => ({
          position: new THREE.Vector3(pt.x, pt.y, pt.z),
          direction: rearDir.clone(),
        }));
      } else {
        sockets = collectExhaustSockets(carRoot, carLen, undefined, rearDir);
      }

      const emPal = getNitroFlameColors('emerald');
      const blPal = getNitroFlameColors('blue');
      const puPal = getNitroFlameColors('purple');
      const gdPal = getNitroFlameColors('gold');
      garageNitroVfx = new NitroBoostVFX({
        scene,
        carRoot,
        carLen,
        sockets,
        rearDirection: rearDir,
        disableShockwave: false,
        quality: isSoftwareGl ? 'low' : 'medium',
        initialTier: 'blue_standard',
        viewportHeightPx: renderer.domElement.height || 720,
        tierOverrides: {
          blue_standard: {
            core: blPal.core.getHex(),
            mid: blPal.mid.getHex(),
            edge: blPal.outer.getHex(),
            coreHdr: 1.55,
            midHdr: 0.96,
            edgeHdr: 0.56,
            flameLength: 0.23,
            flameRadius: 0.015,
            wobble: 0.024,
            diamonds: 0.86,
            glow: 0.36,
            sparkRate: 28,
          },
          purple_overdrive: {
            core: puPal.core.getHex(),
            mid: puPal.mid.getHex(),
            edge: puPal.outer.getHex(),
            coreHdr: 1.55,
            midHdr: 0.96,
            edgeHdr: 0.56,
            flameLength: 0.25,
            flameRadius: 0.016,
            wobble: 0.026,
            diamonds: 0.88,
            glow: 0.38,
            sparkRate: 34,
          },
          orange_combustion: {
            core: gdPal.core.getHex(),
            mid: gdPal.mid.getHex(),
            edge: gdPal.outer.getHex(),
            coreHdr: 1.55,
            midHdr: 0.96,
            edgeHdr: 0.56,
            flameLength: 0.26,
            flameRadius: 0.016,
            wobble: 0.028,
            diamonds: 0.85,
            glow: 0.40,
            sparkRate: 38,
          },
          white_hot_max: {
            core: emPal.core.getHex(),
            mid: emPal.mid.getHex(),
            edge: emPal.outer.getHex(),
            coreHdr: 1.55,
            midHdr: 0.96,
            edgeHdr: 0.56,
            flameLength: 0.27,
            flameRadius: 0.017,
            wobble: 0.028,
            diamonds: 0.90,
            glow: 0.42,
            sparkRate: 42,
          },
        },
      });
      garageNitroCarRoot = carRoot;
      return garageNitroVfx;
    } catch (err) {
      console.warn('[NitroVFX] Garage init skipped:', err);
      return null;
    }
  }

  function mapFlameColorToTier(flameColor) {
    if (flameColor === 'purple') return 'purple_overdrive';
    if (flameColor === 'gold') return 'orange_combustion';
    if (flameColor === 'emerald') return 'white_hot_max';
    return 'blue_standard';
  }

  function triggerGarageNitroBurst(flameColor, durationSec = 3.2) {
    const colorKey = flameColor || activeNitroFlameColor || 'blue';
    activeNitroFlameColor = colorKey;
    const vfx = ensureGarageNitroVfx();
    if (!vfx) return;
    vfx.setTier(mapFlameColorToTier(colorKey), true);
    vfx.setIntensity(1.0);
    if (typeof vfx.setInstantActive === 'function') {
      vfx.setInstantActive(true);
    } else {
      vfx.setActive(true);
    }
    vfx.triggerShiftFlame?.('up', 1.15);
    vfx.triggerShockwave?.(0.75);
    garageNitroBurstTimer = Math.max(garageNitroBurstTimer, durationSec);
  }

  function disposeActivePersonalization() {
    if (activePersonalizationHandle) {
      try {
        activePersonalizationHandle.dispose();
      } catch {}
      activePersonalizationHandle = null;
    }
    activePersonalizationCarRoot = null;
  }

  function isDefaultPersonalization(cfg) {
    if (!cfg) return true;
    const normStripe = normalizeStripeStyle(cfg.stripe);
    const normTint = normalizeWindowTint(cfg.windowTint);
    const normRim = normalizeRimFinish(cfg.rimFinish);
    return (
      (!cfg.finish || cfg.finish === 'gloss') &&
      normStripe === 'none' &&
      (!cfg.roofZone || cfg.roofZone === 'body') &&
      (!cfg.hoodZone || cfg.hoodZone === 'body') &&
      (!cfg.caliperColor || cfg.caliperColor === 'red') &&
      normTint === 'stock' &&
      (!cfg.plateStyle || cfg.plateStyle === 'classic_white') &&
      normRim === 'stock' &&
      (!cfg.drlTint || cfg.drlTint === 'white') &&
      (!cfg.nitroFlameColor || cfg.nitroFlameColor === 'blue') &&
      !cfg.primaryHex
    );
  }

  function applyCarPersonalizationToActiveRoot(cfg, plateTextOverride) {
    if (plateTextOverride !== undefined) {
      activePersonalizationPlate = String(plateTextOverride || 'SAM');
    }
    activePersonalizationCfg = cfg || null;
    if (cfg && cfg.nitroFlameColor) {
      activeNitroFlameColor = cfg.nitroFlameColor;
    }
    const carRoot = microKart.getActiveCarAssemblyRoot?.() || null;
    const effectiveRimFinish = normalizeRimFinish(cfg?.rimFinish);
    const effectiveDrlTint = cfg?.drlTint || 'white';
    const effectiveBodyHex = cfg?.primaryHex ?? currentPlayerPaintHex ?? null;
    // Always update swapped custom rim materials & DRL headlight pool tint in place (zero shader recompile)
    microKart.setRimFinish?.(effectiveRimFinish, effectiveBodyHex);
    microKart.setDrlTint?.(effectiveDrlTint);

    if (!cfg || isDefaultPersonalization(cfg)) {
      if (activePersonalizationHandle) {
        try {
          activePersonalizationHandle.restore();
        } catch {}
      }
      return;
    }
    if (!carRoot) return;
    const mergedCfg = {
      primaryHex: effectiveBodyHex,
      finish: normalizePaintFinish(cfg.finish),
      stripe: normalizeStripeStyle(cfg.stripe),
      stripeColor: cfg.stripeColor || '#ffffff',
      stripeAxis: cfg.stripeAxis || 'v',
      roofZone: cfg.roofZone || 'body',
      hoodZone: cfg.hoodZone || 'body',
      caliperColor: cfg.caliperColor || 'red',
      windowTint: normalizeWindowTint(cfg.windowTint),
      plateStyle: cfg.plateStyle || 'classic_white',
      rimFinish: effectiveRimFinish,
      drlTint: effectiveDrlTint,
      nitroFlameColor: cfg.nitroFlameColor || 'blue',
    };
    try {
      if (!activePersonalizationHandle || activePersonalizationCarRoot !== carRoot) {
        disposeActivePersonalization();
        activePersonalizationHandle = createCarPersonalization(carRoot, mergedCfg, {
          plateText: activePersonalizationPlate,
        });
        activePersonalizationCarRoot = carRoot;
      } else {
        activePersonalizationHandle.update(mergedCfg, {
          plateText: activePersonalizationPlate,
        });
      }
      // NOTE: Do NOT mark garageShadowDirty here — swatch/color/tab clicks never move the car silhouette.
    } catch (err) {
      console.warn('[Personalization] Apply skipped:', err);
    }
  }

  if (microKart.setOnCarAttachedCallback) {
    microKart.setOnCarAttachedCallback((carId) => {
      attachedGarageFxCarRoot = null;
      disposeActivePersonalization();
      disposeGarageNitroVfx();
      garageShadowDirty = true;
      lobbyShadowDirty = true;
      groundVersion += 1;
      if (currentAppScreen === 'GARAGE') {
        syncGarageFxAttachment();
        if (activePersonalizationCfg && !isDefaultPersonalization(activePersonalizationCfg)) {
          applyCarPersonalizationToActiveRoot(activePersonalizationCfg, activePersonalizationPlate);
        }
      }
      if (!carId || compiledCarIds.has(carId)) return;
      if (currentAppScreen !== 'GARAGE') return;
      const token = ++pendingCarCompileToken;
      if (pendingCarCompileRafId) {
        cancelAnimationFrame(pendingCarCompileRafId);
      }
      pendingCarCompileRafId = requestAnimationFrame(() => {
        pendingCarCompileRafId = 0;
        if (
          token !== pendingCarCompileToken ||
          currentAppScreen !== 'GARAGE' ||
          compiledCarIds.has(carId)
        ) {
          return;
        }
        try {
          if (typeof renderer.compile === 'function') {
            renderer.compile(microKart.kartRoot || scene, camera, scene);
          }
          compiledCarIds.add(carId);
        } catch (_compileErr) {
          // Safe fallback if WebGL compile fails on constrained driver
        }
      });
    });
  }

  let wreckHoodSmokeAccum = 0.0;
  const _wreckHoodPos = new THREE.Vector3();

  // -------------------------------------------------------------------------
  // 3A. 3x AI OPPONENT CARS, BOOST PADS & STRAIGHTAWAY LAUNCH RAMPS
  // -------------------------------------------------------------------------
  const powerupManager = createPowerupManager(splineData, scene);
  const trackObstacleManager = createTrackObstacleManager(splineData, scene);
  civilianTrafficManager = createCivilianTrafficManager(splineData, scene);
  if (trackObstacleManager && powerupManager?.getJumpRamps) {
    trackObstacleManager.rebuildForSpline(splineData, powerupManager.getJumpRamps(), false);
  }
  if (civilianTrafficManager && powerupManager?.getJumpRamps) {
    civilianTrafficManager.rebuildForSpline(splineData, powerupManager.getJumpRamps());
  }
  syncPhase1Environment(true);
  const rivalsController = createRivalRacersController(splineData, scene);
  let vfxManager = createVFXManager(scene);
  vfxManager.setVisible(false);
  const ghostManager = createGhostCarManager(scene, splineData, currentMapId);

  // Time-sliced 1-face-per-frame live CubeCamera reflection probe (100% lazy, mobile 60 FPS safe)
  const _probeExcludedBuf = [];
  try {
    liveReflectionProbe = isSoftwareGl
      ? null
      : createLiveReflectionProbe(renderer, {
          heightMeters: 1.35,
          nearMeters: 3.4,
          farWorldUnits: 14.0,
          isMobile: isMobileDevice,
          getExcludedObjects: () => {
            _probeExcludedBuf.length = 0;
            if (microKart?.kartRoot) _probeExcludedBuf.push(microKart.kartRoot);
            if (microKart?.driftSmokeMesh) _probeExcludedBuf.push(microKart.driftSmokeMesh);
            if (rainFx?.mesh) _probeExcludedBuf.push(rainFx.mesh);
            if (activeWorldMap?.getRainMesh) {
              const alpineRain = activeWorldMap.getRainMesh();
              if (alpineRain) _probeExcludedBuf.push(alpineRain);
            }
            if (weatherSystem?.group) _probeExcludedBuf.push(weatherSystem.group);
            if (weatherSystem?.rootGroup) _probeExcludedBuf.push(weatherSystem.rootGroup);
            if (tyreSpray?.mesh) _probeExcludedBuf.push(tyreSpray.mesh);
            if (headlightCones?.mesh) _probeExcludedBuf.push(headlightCones.mesh);
            if (vfxManager?.rootGroup) _probeExcludedBuf.push(vfxManager.rootGroup);
            if (vfxManager?.group) _probeExcludedBuf.push(vfxManager.group);
            if (civilianTrafficManager?.rootGroup) _probeExcludedBuf.push(civilianTrafficManager.rootGroup);
            if (rivalsController?.rootGroup) _probeExcludedBuf.push(rivalsController.rootGroup);
            if (ghostManager?.ghostRoot) _probeExcludedBuf.push(ghostManager.ghostRoot);
            if (powerupManager?.rootGroup) _probeExcludedBuf.push(powerupManager.rootGroup);
            return _probeExcludedBuf;
          },
        });
  } catch (probeErr) {
    console.warn('[Boot] LiveReflectionProbe skipped safely:', probeErr);
    liveReflectionProbe = null;
  }

  // Normalized 2D SVG Mini-Map projection (0..100 viewport space)
  let hudMinimapPath = [];
  let hudMapBounds = { minX: -1, maxX: 1, minZ: -1, maxZ: 1, scale: 1, padX: 50, padY: 50 };

  function buildHudMinimapData(targetSpline) {
    const pts = targetSpline?.samples || [];
    if (pts.length < 4) {
      hudMinimapPath = [];
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i].position;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[2] < minZ) minZ = p[2];
      if (p[2] > maxZ) maxZ = p[2];
    }
    const spanX = Math.max(1e-4, maxX - minX);
    const spanZ = Math.max(1e-4, maxZ - minZ);
    const scale = 80 / Math.max(spanX, spanZ);
    const padX = (100 - spanX * scale) * 0.5;
    const padY = (100 - spanZ * scale) * 0.5;
    hudMapBounds = { minX, maxX, minZ, maxZ, scale, padX, padY };

    const out = [];
    const stride = Math.max(1, Math.floor(pts.length / 72));
    for (let i = 0; i < pts.length; i += stride) {
      const p = pts[i].position;
      out.push([
        Number((padX + (p[0] - minX) * scale).toFixed(1)),
        Number((padY + (p[2] - minZ) * scale).toFixed(1)),
      ]);
    }
    hudMinimapPath = out;
  }

  function projectWorldToHudMap(x, z) {
    const mx = hudMapBounds.padX + (x - hudMapBounds.minX) * hudMapBounds.scale;
    const my = hudMapBounds.padY + (z - hudMapBounds.minZ) * hudMapBounds.scale;
    return [
      Number(THREE.MathUtils.clamp(mx, 4, 96).toFixed(1)),
      Number(THREE.MathUtils.clamp(my, 4, 96).toFixed(1)),
    ];
  }

  buildHudMinimapData(splineData);

  // Cinematic Ramp Stunt Slow-Mo & Hero Side Camera State
  const stuntCamState = {
    active: false,
    elapsed: 0.0,
    duration: 0.9,
    side: 1,
    cooldown: 0.0,
  };
  // Asphalt Dramatic Blackout Crash Camera & 0.22x Slow-Mo State (0.95s — BOTH Rival Knockdowns & Player Wrecks)
  const knockdownCamState = {
    active: false,
    mode: 'knockdown', // 'knockdown' | 'player_wreck'
    elapsed: 0.0,
    duration: 0.95,
    targetRival: null,
    side: 1,
    cooldown: 0.0,
    savedTargetPos: new THREE.Vector3(),
  };
  const _kdMidpoint = new THREE.Vector3();
  const _kdCamPos = new THREE.Vector3();
  const _kdLookAt = new THREE.Vector3();
  const _kdChasePos = new THREE.Vector3();
  const _kdChaseLook = new THREE.Vector3();
  const _kdClearVec = new THREE.Vector3();
  const _kdRoadCenter = new THREE.Vector3();
  let chaseFollowDistSmooth = 0.0098;
  const _rivalProjVec = new THREE.Vector3();
  const _weatherAnchorVec = new THREE.Vector3();

  // -------------------------------------------------------------------------
  // 3B. 3D SHOWROOM TURNTABLE PEDESTAL (FOR 'SPLASH', 'MENU', AND 'GARAGE' STATES)
  // -------------------------------------------------------------------------
  const showroomGroup = new THREE.Group();
  showroomGroup.name = 'ShowroomTurntableGroup';
  showroomGroup.position.set(0.0, 0.088, 0.22);
  scene.add(showroomGroup);

  const showroomPlatform = new THREE.Group();
  showroomPlatform.visible = false; // Removed bulky circular turntable — seamless minimal studio floor (Garage & Lobby)
  showroomGroup.add(showroomPlatform);

  // Subtle brushed dark-charcoal radial turntable deck texture (crisp contrast against warm stone terrace)
  const ttCanvas = document.createElement('canvas');
  ttCanvas.width = 512;
  ttCanvas.height = 512;
  const ttCtx = ttCanvas.getContext('2d');
  if (ttCtx) {
    const ttGrad = ttCtx.createRadialGradient(256, 256, 12, 256, 256, 256);
    ttGrad.addColorStop(0.0, '#222a38');
    ttGrad.addColorStop(0.66, '#181e29');
    ttGrad.addColorStop(0.92, '#111620');
    ttGrad.addColorStop(1.0, '#0a0e15');
    ttCtx.fillStyle = ttGrad;
    ttCtx.fillRect(0, 0, 512, 512);

    // Subtle concentric machined bevel rings & perimeter index ticks (zero flat diagonal wedges)
    ttCtx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
    ttCtx.lineWidth = 2;
    ttCtx.beginPath();
    ttCtx.arc(256, 256, 232, 0, Math.PI * 2);
    ttCtx.stroke();

    ttCtx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ttCtx.lineWidth = 1.5;
    ttCtx.beginPath();
    ttCtx.arc(256, 256, 184, 0, Math.PI * 2);
    ttCtx.stroke();

    ttCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ttCtx.lineWidth = 1.2;
    ttCtx.beginPath();
    ttCtx.arc(256, 256, 132, 0, Math.PI * 2);
    ttCtx.stroke();

    ttCtx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ttCtx.lineWidth = 2.2;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const rIn = i % 3 === 0 ? 235 : 242;
      ttCtx.beginPath();
      ttCtx.moveTo(256 + Math.cos(a) * rIn, 256 + Math.sin(a) * rIn);
      ttCtx.lineTo(256 + Math.cos(a) * 249, 256 + Math.sin(a) * 249);
      ttCtx.stroke();
    }
  }
  const ttTex = new THREE.CanvasTexture(ttCanvas);
  ttTex.colorSpace = THREE.SRGBColorSpace;
  ttTex.anisotropy = 8;

  // Soft outer floor shadow disc grounding the dark circular turntable onto the warm stone terrace
  const ttFloorShadowCanvas = document.createElement('canvas');
  ttFloorShadowCanvas.width = 256;
  ttFloorShadowCanvas.height = 256;
  const ttFsCtx = ttFloorShadowCanvas.getContext('2d');
  if (ttFsCtx) {
    const gFs = ttFsCtx.createRadialGradient(128, 128, 92, 128, 128, 127);
    gFs.addColorStop(0.0, 'rgba(24, 21, 18, 0.36)');
    gFs.addColorStop(0.45, 'rgba(24, 21, 18, 0.16)');
    gFs.addColorStop(1.0, 'rgba(24, 21, 18, 0.0)');
    ttFsCtx.fillStyle = gFs;
    ttFsCtx.fillRect(0, 0, 256, 256);
  }
  const ttFloorShadowTex = new THREE.CanvasTexture(ttFloorShadowCanvas);
  const turntableFloorShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.041, 0.041),
    new THREE.MeshBasicMaterial({
      map: ttFloorShadowTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  turntableFloorShadow.rotation.x = -Math.PI / 2;
  turntableFloorShadow.position.y = 0.00004;
  turntableFloorShadow.renderOrder = 1;
  showroomPlatform.add(turntableFloorShadow);

  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0x0f1520,
    roughness: 0.48,
    metalness: 0.42,
    envMapIntensity: 0.32,
  });
  const pedestalBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0160, 0.0168, 0.0007, 72),
    pedestalMat
  );
  // Sits cleanly above studio floor y=0.0 (bottom 0.00005 -> top 0.00075)
  pedestalBase.position.y = 0.00040;
  pedestalBase.receiveShadow = true;
  showroomPlatform.add(pedestalBase);

  const turntableTrimMat = new THREE.MeshStandardMaterial({
    color: 0xbac6d6,
    roughness: 0.26,
    metalness: 0.88,
    envMapIntensity: 1.15,
  });
  const turntableTrimRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.0156, 0.00014, 12, 72),
    turntableTrimMat
  );
  turntableTrimRing.rotation.x = Math.PI / 2;
  turntableTrimRing.position.y = 0.00105;
  showroomPlatform.add(turntableTrimRing);

  const topPlateMat = new THREE.MeshPhysicalMaterial({
    map: ttTex,
    color: 0xbfc8d6,
    roughness: 0.66,
    metalness: 0.12,
    clearcoat: 0.08,
    clearcoatRoughness: 0.54,
    reflectivity: 0.28,
    envMapIntensity: 0.24,
  });
  const topPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0155, 0.0157, 0.00036, 72),
    topPlateMat
  );
  // Top face sits cleanly at y = 0.00110 (zero Z-fighting with studio floor at y = 0.0)
  topPlate.position.y = 0.00092;
  topPlate.receiveShadow = true;
  showroomPlatform.add(topPlate);

  // Grounded soft studio contact-shadow disc beneath the car on the turntable (topPlate top = 0.00110)
  const srShadowCanvas = document.createElement('canvas');
  srShadowCanvas.width = 256;
  srShadowCanvas.height = 256;
  const srCtx = srShadowCanvas.getContext('2d');
  if (srCtx) {
    srCtx.clearRect(0, 0, 256, 256);
    srCtx.save();
    srCtx.translate(128, 128);
    srCtx.scale(0.68, 1.04);
    const gOuter = srCtx.createRadialGradient(0, 0, 12, 0, 0, 110);
    gOuter.addColorStop(0.0, 'rgba(2, 4, 8, 0.96)');
    gOuter.addColorStop(0.46, 'rgba(4, 7, 14, 0.82)');
    gOuter.addColorStop(0.76, 'rgba(7, 11, 20, 0.36)');
    gOuter.addColorStop(1.0, 'rgba(7, 11, 20, 0.0)');
    srCtx.fillStyle = gOuter;
    srCtx.beginPath();
    srCtx.arc(0, 0, 110, 0, Math.PI * 2);
    srCtx.fill();
    srCtx.restore();
  }
  const srShadowTex = new THREE.CanvasTexture(srShadowCanvas);
  const showroomCarShadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0205, 0.0252),
    new THREE.MeshBasicMaterial({
      map: srShadowTex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  showroomCarShadowDisc.rotation.x = -Math.PI / 2;
  showroomCarShadowDisc.position.set(0, 0.00004, 0);
  showroomCarShadowDisc.visible = false; // Replaced by car's exact dual-layer contactShadowRig AO + 4 tyre pads
  showroomCarShadowDisc.renderOrder = 2;
  showroomGroup.add(showroomCarShadowDisc);

  // Balanced Minimal Automotive Studio Lighting Rig (sculpts curves + casts crisp scale-aware shadows)
  const showroomLightTarget = new THREE.Object3D();
  showroomLightTarget.position.set(0.0, 0.0026, 0.0);
  showroomGroup.add(showroomLightTarget);

  // 1. Primary Overhead Studio Key/Shadow Light (tight ±carLen*1.25 frustum, scale-aware normalBias & bias)
  const showroomOverheadDirLight = new THREE.DirectionalLight(0xf2f7ff, 0.68);
  showroomOverheadDirLight.position.set(0.024, 0.086, 0.024);
  showroomOverheadDirLight.target = showroomLightTarget;
  showroomOverheadDirLight.castShadow = true;
  const initialShowroomShadowRes = !isSoftwareGl ? 2048 : 1024;
  showroomOverheadDirLight.shadow.mapSize.set(initialShowroomShadowRes, initialShowroomShadowRes);
  const initCarLen = 0.0212;
  const initShadowHalf = initCarLen * 1.25;
  showroomOverheadDirLight.shadow.camera.near = 0.05;
  showroomOverheadDirLight.shadow.camera.far = 0.14;
  showroomOverheadDirLight.shadow.camera.left = -initShadowHalf;
  showroomOverheadDirLight.shadow.camera.right = initShadowHalf;
  showroomOverheadDirLight.shadow.camera.top = initShadowHalf;
  showroomOverheadDirLight.shadow.camera.bottom = -initShadowHalf;
  showroomOverheadDirLight.shadow.bias = -0.00022;
  showroomOverheadDirLight.shadow.normalBias = initCarLen * 0.003; // ~0.0000636 wu (WORLD_UNITS_PER_METER aware)
  showroomOverheadDirLight.shadow.radius = 2.4;
  showroomGroup.add(showroomOverheadDirLight);
  let lastShowroomShadowRes = initialShowroomShadowRes;
  let lastShowroomShadowHalf = initShadowHalf;
  let lastShowroomShadowCarLen = initCarLen;
  function syncShowroomShadowQuality(tier) {
    const targetRes = !isSoftwareGl && tier === 'high' ? 2048 : 1024;
    if (lastShowroomShadowRes !== targetRes) {
      lastShowroomShadowRes = targetRes;
      showroomOverheadDirLight.shadow.mapSize.set(targetRes, targetRes);
      if (showroomOverheadDirLight.shadow.map) {
        showroomOverheadDirLight.shadow.map.dispose();
        showroomOverheadDirLight.shadow.map = null;
      }
      showroomOverheadDirLight.shadow.needsUpdate = true;
    }
  }

  // 1b. Soft Broad Overhead Fill, kept restrained so 2K HDRI skylights drive clean reflections.
  const showroomOverheadSculptSpot = new THREE.SpotLight(0xf2f7ff, 0.18, 0.18, Math.PI * 0.42, 0.96, 1.2);
  showroomOverheadSculptSpot.position.set(0.004, 0.056, 0.008);
  showroomOverheadSculptSpot.target = showroomLightTarget;
  showroomOverheadSculptSpot.castShadow = false;
  showroomGroup.add(showroomOverheadSculptSpot);

  // 1c. Dramatic Tier-B Reveal Pedestal Spotlight (drops strictly onto the car when lights dim)
  const showroomRevealSpot = new THREE.SpotLight(0xf4f8ff, 0.0, 0.09, Math.PI * 0.17, 0.72, 1.35);
  showroomRevealSpot.position.set(0.0, 0.036, 0.004);
  showroomRevealSpot.target = showroomLightTarget;
  showroomRevealSpot.castShadow = false;
  showroomRevealSpot.visible = false;
  const _revealWhiteColor = new THREE.Color(0xffffff);
  showroomGroup.add(showroomRevealSpot);

  // 2. Front-Left Balanced Neutral Studio Key Light
  const showroomKeyLight = new THREE.DirectionalLight(0xedf4ff, 0.46);
  showroomKeyLight.position.set(-0.028, 0.030, 0.034);
  showroomKeyLight.target = showroomLightTarget;
  showroomGroup.add(showroomKeyLight);

  // 3. Left Cool-Slate Architectural Fill Light
  const showroomFillLight = new THREE.DirectionalLight(0x88b4e2, 0.36);
  showroomFillLight.position.set(-0.036, 0.020, 0.010);
  showroomFillLight.target = showroomLightTarget;
  showroomGroup.add(showroomFillLight);

  // 4. Right Rear Warm-Champagne Studio Rim Light (sculpts roofline, fenders & spoiler cleanly)
  const showroomRimLight = new THREE.DirectionalLight(0xffd6a6, 0.82);
  showroomRimLight.position.set(0.032, 0.022, -0.028);
  showroomRimLight.target = showroomLightTarget;
  showroomGroup.add(showroomRimLight);

  // 5. Subtle Dark-Slate Floor Bounce (lifts lower sill/wheel detail without flattening shadows)
  const showroomUnderFill = new THREE.PointLight(0x455873, 0.014, 0.068, 1.35);
  showroomUnderFill.position.set(0.0, 0.0038, 0.022);
  showroomUnderFill.visible = true;
  showroomGroup.add(showroomUnderFill);

  // Night-Only Showroom Rim Lights (cool white overhead/rear strips carving roof curves & glass sharply against obsidian)
  const showroomNightRimL = new THREE.DirectionalLight(0xc8dcff, 0.0);
  showroomNightRimL.position.set(-0.018, 0.056, -0.042);
  showroomNightRimL.target = showroomLightTarget;
  showroomNightRimL.visible = false;
  showroomGroup.add(showroomNightRimL);

  const showroomNightRimR = new THREE.DirectionalLight(0xc8dcff, 0.0);
  showroomNightRimR.position.set(0.018, 0.056, -0.042);
  showroomNightRimR.target = showroomLightTarget;
  showroomNightRimR.visible = false;
  showroomGroup.add(showroomNightRimR);

  const showroomNightOverheadRim = new THREE.DirectionalLight(0xdbeafe, 0.0);
  showroomNightOverheadRim.position.set(0.0, 0.072, -0.026);
  showroomNightOverheadRim.target = showroomLightTarget;
  showroomNightOverheadRim.visible = false;
  showroomGroup.add(showroomNightOverheadRim);

  // Night-Only 4-Point Low Red Accent SpotLights (angled strictly onto floor perimeter & lower splitters/wheel arches — zero cabin/windshield wash!)
  const nightUnderglowGroup = new THREE.Group();
  nightUnderglowGroup.name = 'GarageNightUnderglowGroup';
  nightUnderglowGroup.position.set(0.0, 0.0, 0.0);
  nightUnderglowGroup.visible = false;
  showroomGroup.add(nightUnderglowGroup);
  const showroomNightUnderglowLights = [];
  const showroomNightUnderglowTargets = [];
  const _defaultUnderglowCoords = [
    [-0.0095, 0.0028, 0.0145],
    [0.0095, 0.0028, 0.0145],
    [-0.0095, 0.0028, -0.0145],
    [0.0095, 0.0028, -0.0145],
  ];
  for (let i = 0; i < 4; i++) {
    const sLight = new THREE.SpotLight(0xff1c24, 0.0, 0.026, Math.PI * 0.24, 0.85, 1.5);
    const coords = _defaultUnderglowCoords[i];
    sLight.position.set(coords[0], coords[1], coords[2]);
    sLight.castShadow = false;
    const tObj = new THREE.Object3D();
    tObj.position.set(coords[0] * 0.56, 0.0, coords[2] * 0.58);
    sLight.target = tObj;
    sLight.visible = false;
    nightUnderglowGroup.add(sLight);
    nightUnderglowGroup.add(tObj);
    showroomNightUnderglowLights.push(sLight);
    showroomNightUnderglowTargets.push(tObj);
  }

  let garageNightMode = false;
  let garageNightMix = 0.0; // 0 = Day, 1 = Night (smooth 0.4s lerp)
  let prevGarageNightMix = 0.0;
  let pendingShowroomRotateDelta = 0.0;
  let isShowroomDragging = false;
  let turntableAutoSpinBlend = 0.0; // auto-spin disabled; smooth drag-to-orbit only
  let lastGroundedCarKey = '';
  let cachedCarGroundOffsetY = 0.0;
  const groundedOffsetCache = new Map();
  const SHOWROOM_TYRE_CLEARANCE_Y = 0.00012;
  const _groundMeasureBox = new THREE.Box3();
  const _groundTempBox = new THREE.Box3();
  let showroomAtmosphereDirty = true;
  let statsPanelRectDirty = true;
  let cachedStatsPanelRight = 200;
  let lastViewOffsetX = 0;
  const compiledCarIds = new Set();

  function setGarageNightMode(on) {
    garageNightMode = Boolean(on);
    return garageNightMode;
  }

  function applyGarageViewOffset(enableLandscapeShift) {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    if (!enableLandscapeShift) {
      if (lastViewOffsetX !== 0) {
        camera.clearViewOffset();
        camera.updateProjectionMatrix();
        lastViewOffsetX = 0;
      }
      return;
    }
    if (statsPanelRectDirty) {
      const panelEl = document.querySelector('[data-garage-stats-panel="true"]');
      if (panelEl) {
        const rect = panelEl.getBoundingClientRect();
        cachedStatsPanelRight = rect.width > 0 ? rect.right : 200;
        statsPanelRectDirty = false;
      } else {
        cachedStatsPanelRight = 200;
      }
    }
    // Keep car heroically centered with only a gentle nudge clear of the slim stats strip
    const targetShiftX = THREE.MathUtils.clamp(cachedStatsPanelRight * 0.18, 0, w * 0.08);
    if (Math.abs(targetShiftX - lastViewOffsetX) > 0.5) {
      camera.setViewOffset(w, h, -targetShiftX, 0, w, h);
      camera.updateProjectionMatrix();
      lastViewOffsetX = targetShiftX;
    }
  }

  // Phase 1B Studio Showroom Rig + New Alpine Lobby Overlook & Bayform Performance Garage
  let activeStageMode = 'lobby'; // 'lobby' | 'garage' | 'race' — guards async HDRI swaps against mode changes
  const showroomDarkBgColor = new THREE.Color(LOBBY_DARK_BG_HEX);
  const outdoorFallbackBgColor = new THREE.Color(0x0f1624);

  let lobbyPreset = 'sunset';
  try {
    const savedPreset = window.localStorage?.getItem?.('chase_master_lobby_preset_v1');
    if (savedPreset === 'day' || savedPreset === 'sunset' || savedPreset === 'night') {
      lobbyPreset = savedPreset;
    }
  } catch {
    // ignore storage errors
  }

  let lobbyShadowDirty = true;
  let lobbyDeckRenderedFrame = false;

  const alpineLobbyDeck = createAlpineLobbyDeckRig(renderer, showroomGroup, {
    initialPreset: lobbyPreset,
    isSoftwareGl,
    onModelLoaded() {
      lobbyShadowDirty = true;
      lastGroundedCarKey = '';
      if (currentAppScreen === 'SPLASH' || currentAppScreen === 'MENU' || currentAppScreen === 'MISSIONS') {
        alpineLobbyDeck.setVisible(true);
      }
    },
  });
  let garageShadersWarmed = false;
  let fullPrewarmDispatched = false;
  let fullPrewarmFallbackTimer = 0;
  let bootCarReadyPromise = null;

  function markFullPrewarmReady() {
    if (fullPrewarmDispatched) return;
    fullPrewarmDispatched = true;
    if (fullPrewarmFallbackTimer) {
      window.clearTimeout(fullPrewarmFallbackTimer);
      fullPrewarmFallbackTimer = 0;
    }
    window.__theRaceFullPrewarmReady = true;
    window.dispatchEvent(new CustomEvent('the-race-shaders-ready'));
  }

  function compileBayformRoomShaders() {
    if (!bayformGarageRoom.isModelLoaded() || !bayformGarageRoom.rootGroup) return;
    const prevVis = bayformGarageRoom.rootGroup.visible;
    const prevEnv = scene.environment;
    try {
      const studioEnv =
        showroomStudio?.getGarageEnvTexture?.() ||
        showroomStudio?.studioEnvTexture ||
        fallbackStudioEnvTex;
      if (studioEnv) scene.environment = studioEnv;
      bayformGarageRoom.rootGroup.visible = true;
      renderer.compile(bayformGarageRoom.rootGroup, camera);
      if (microKart?.kartRoot) {
        renderer.compile(microKart.kartRoot, camera);
      }
    } catch {
      // Safe fallback on constrained WebGL contexts
    } finally {
      bayformGarageRoom.rootGroup.visible = prevVis;
      if (prevEnv && currentAppScreen !== 'GARAGE') scene.environment = prevEnv;
    }
  }

  function runGarageShaderPrewarm() {
    if (garageShadersWarmed || isScreenshotMode) return;
    garageShadersWarmed = true;
    try {
      showroomStudio.ensureHdriLoaded?.('garage');
      prewarmPersonalizationShaders(renderer, scene, camera);
    } catch {
      // Safe fallback on constrained WebGL contexts
    }
    const finalizePrewarm = () => {
      compileBayformRoomShaders();
      markFullPrewarmReady();
    };
    if (bayformGarageRoom.isModelLoaded()) {
      const carWait = bootCarReadyPromise
        ? Promise.race([
            bootCarReadyPromise,
            new Promise((resolve) => window.setTimeout(resolve, 4200)),
          ])
        : Promise.resolve();
      carWait.finally(finalizePrewarm);
    } else if (!fullPrewarmFallbackTimer) {
      // Safeguard so slow/offline devices never stall Splash indefinitely
      fullPrewarmFallbackTimer = window.setTimeout(markFullPrewarmReady, 9000);
    }
  }

  const bayformGarageRoom = createBayformGarageRoomRig(showroomGroup, {
    isSoftwareGl,
    maxAnisotropy: isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy(),
    onModelLoaded() {
      garageShadowDirty = true;
      lastGroundedCarKey = '';
      if (currentAppScreen === 'GARAGE') {
        bayformGarageRoom.setVisible(true);
      }
      if (!isScreenshotMode && !garageShadersWarmed) {
        runGarageShaderPrewarm();
      } else if (garageShadersWarmed) {
        compileBayformRoomShaders();
        markFullPrewarmReady();
      }
    },
  });
  if (!isScreenshotMode) {
    // Download BOTH Lobby Overlook deck and Garage studio immediately in parallel during Splash
    alpineLobbyDeck.preload();
    bayformGarageRoom.preload();
  }
  let garageUpgradeFx = new GarageUpgradeFX({ renderOrder: 900 });
  const _fxCamOffsetDir = new THREE.Vector3();

  function setLobbyPreset(preset, instant = false) {
    const valid = preset === 'day' || preset === 'sunset' || preset === 'night' ? preset : 'sunset';
    lobbyPreset = valid;
    try {
      window.localStorage?.setItem?.('chase_master_lobby_preset_v1', valid);
    } catch {
      // ignore
    }
    alpineLobbyDeck.setPreset(valid, instant);
    lobbyShadowDirty = true;
    showroomAtmosphereDirty = true;
    return lobbyPreset;
  }

  const showroomStudio = createShowroomStudioRig(renderer, showroomGroup, {
    onEnvLoaded(kind, tex) {
      // Never let a late async .hdr load overwrite an unrelated mode or outdoor Race scene
      if (kind === 'lobby' && activeStageMode === 'lobby' && !alpineLobbyDeck.getActiveEnvTexture()) {
        scene.environment = tex;
        if (hdriManager && hdriManager.setShowroomEnvTexture) {
          hdriManager.setShowroomEnvTexture(tex);
        }
        showroomAtmosphereDirty = true;
      } else if (kind === 'garage' && activeStageMode === 'garage') {
        scene.environment = tex;
        if (hdriManager && hdriManager.setShowroomEnvTexture) {
          hdriManager.setShowroomEnvTexture(tex);
        }
        showroomAtmosphereDirty = true;
      }
    },
  });
  if (hdriManager && hdriManager.setShowroomEnvTexture && showroomStudio.studioEnvTexture) {
    hdriManager.setShowroomEnvTexture(showroomStudio.studioEnvTexture);
  }
  if (!isScreenshotMode) {
    showroomStudio.ensureHdriLoaded?.('garage');
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
      try {
        garageUpgradeFx?.dispose?.();
        garageUpgradeFx = null;
      } catch {}
      try {
        disposeGarageNitroVfx();
      } catch {}
      try {
        disposeActivePersonalization();
        disposePersonalizationCache();
      } catch {}
      try {
        alpineLobbyDeck.dispose();
      } catch {}
      try {
        bayformGarageRoom.dispose();
      } catch {}
      try {
        bloomPass?.dispose?.();
        bloomPass = null;
      } catch {}
      try {
        bokehPass?.dispose?.();
        bokehPass = null;
      } catch {}
      try {
        cinematicGradePass?.material?.dispose?.();
        cinematicGradePass = null;
      } catch {}
      try {
        alpineLutPass?.material?.dispose?.();
        alpineLutPass = null;
        alpineLutController?.dispose?.();
        alpineLutController = null;
        lastAlpineLutComposerPreset = '';
      } catch {}
      try {
        fxaaPass?.material?.dispose?.();
        fxaaPass = null;
      } catch {}
      try {
        if (composer) {
          composer.renderTarget1?.depthTexture?.dispose?.();
          composer.renderTarget2?.depthTexture?.dispose?.();
          composer.renderTarget1?.dispose?.();
          composer.renderTarget2?.dispose?.();
          composer.dispose?.();
          composer = null;
        }
      } catch {}
    });
  }
  const racingLineCtrl = createRacingLineController();
  const windscreenWater = createWindscreenWaterSystem();

  const HERO_LOBBY_TURNTABLE_ANGLE = -1.60; // Crisp 3/4 hero profile stance overlooking the alpine valley
  // Sharp 3/4 front-quarter Garage hero angle (34° off dead-front; sways gently between 22° and 42°)
  const GARAGE_HERO_OFFSET_YAW = Math.PI * 0.22;
  const GARAGE_SWAY_CENTER_DEG = 32;
  const GARAGE_SWAY_AMP_DEG = 10; // 22° .. 42°
  const GARAGE_SWAY_SPEED_RAD_S = 0.52; // ~12s smooth sine pendulum cycle
  const GARAGE_SWAY_START_PHASE = Math.asin((34 - GARAGE_SWAY_CENTER_DEG) / GARAGE_SWAY_AMP_DEG);
  const HERO_GARAGE_TURNTABLE_ANGLE = -GARAGE_HERO_OFFSET_YAW + THREE.MathUtils.degToRad(34);
  let garageSwayPhase = GARAGE_SWAY_START_PHASE;
  let garageUserOrbited = false;
  let currentAppScreen = 'SPLASH';
  let backgroundPrewarmStarted = false;
  let pendingTrafficPrewarm = false;
  let trafficPrewarmTriggered = false;
  let turntableAngle = HERO_LOBBY_TURNTABLE_ANGLE;
  let turntableDragVel = 0.0;
  let manualTurntableCooldown = 0.0;
  const telemetryListeners = new Set();
  const overheadTagListeners = new Set();
  const raceFinishListeners = new Set();
  let currentPlayerCarId = 'scion_gt';
  let currentPlayerPaintHex = null;

  function maybePrewarmTrafficPool() {
    if (trafficPrewarmTriggered || !civilianTrafficManager || !civilianTrafficManager.prewarmPool) return;
    if (currentAppScreen === 'GARAGE') {
      pendingTrafficPrewarm = true;
      return;
    }
    trafficPrewarmTriggered = true;
    pendingTrafficPrewarm = false;
    civilianTrafficManager.prewarmPool();
  }

  function startBackgroundPrewarmPipeline(_delayMs = 220) {
    if (backgroundPrewarmStarted || isScreenshotMode) return;
    backgroundPrewarmStarted = true;
    // Disabled automatic background GLB prewarm loops in Splash/Menu to prevent burst proxy 429s.
    // Garage cars load on-demand (with single-neighbor prefetch inside Garage) and traffic loads when entering Race/Events.
    if (currentAppScreen === 'RACE' || currentAppScreen === 'EVENTS') {
      requestAnimationFrame(maybePrewarmTrafficPool);
    }
  }

  // Dedicated post-Bokeh scene for 3D Drift & Boost Sparks so airborne sparks
  // flying off the edge of the track in front of distant background walls use
  // their OWN 3D view-space depth (mvPosition.z) rather than being blurred by
  // the background wall's depth in readBuffer.depthTexture!
  const sparkScene = new THREE.Scene();
  sparkScene.add(microKart.sparkPoints);

  function syncKartScaleForCamera(mode) {
    const is1P = mode === 1 || mode === 2 || mode === 4;
    const targetScale = is1P
      ? 0.49
      : settings.panoKart100
        ? 0.92
        : settings.droneKartScale
          ? 0.72
          : 0.52;
    microKart.kartRoot.scale.setScalar(targetScale);
  }

  // ZERO-GEOMETRY-PASS BOKEHPASS RENDER:
  // Because RenderPass already renders the opaque scene with a hardware DepthTexture attached to
  // readBuffer.depthTexture (and transparent sunbeams/dust/sparks/AO decals have depthWrite: false),
  // BokehPass reads readBuffer.depthTexture directly without re-rendering any 3D meshes!
  const renderBokehFullscreenQuad = (pass, rendererArg, mat) => {
    const fsQuad = pass._fsQuad || pass.fsQuad;
    if (fsQuad) {
      fsQuad.material = mat;
      fsQuad.render(rendererArg);
    } else if (pass.quad2 && pass.scene2 && pass.camera2) {
      pass.quad2.material = mat;
      rendererArg.render(pass.scene2, pass.camera2);
    }
  };

  pendingBokehRenderPatch = function (rendererArg, writeBuffer, readBuffer /*, deltaTime, maskActive */) {
    this.uniforms['tColor'].value = readBuffer.texture;
    this.uniforms['tDepth'].value = readBuffer.depthTexture;
    this.uniforms['nearClip'].value = this.camera.near;
    this.uniforms['farClip'].value = this.camera.far;

    if (this.renderToScreen) {
      rendererArg.setRenderTarget(null);
      renderBokehFullscreenQuad(this, rendererArg, this.materialBokeh);
    } else {
      rendererArg.setRenderTarget(writeBuffer);
      if (this.clear) rendererArg.clear();
      renderBokehFullscreenQuad(this, rendererArg, this.materialBokeh);
    }

    if (microKart && microKart.sparkPoints && microKart.sparkPoints.visible) {
      const sMat = microKart.sparkPoints.material;
      if (sMat && sMat.uniforms) {
        sMat.uniforms.tSceneDepth.value = readBuffer.depthTexture;
        sMat.uniforms.uNearClip.value = this.camera.near;
        sMat.uniforms.uFarClip.value = this.camera.far;
        sMat.uniforms.uFocus.value = this.uniforms['focus'].value;
        sMat.uniforms.uAperture.value = this.uniforms['aperture'].value;
        sMat.uniforms.uMaxBlur.value = this.uniforms['maxblur'].value;
        sMat.uniforms.uResolution.value.set(
            readBuffer.width, readBuffer.height);
      }
      const prevAutoClear = rendererArg.autoClear;
      rendererArg.autoClear = false;
      rendererArg.render(sparkScene, this.camera);
      rendererArg.autoClear = prevAutoClear;
    }
  };

  // Helper to free GPU geometry buffers of hidden procedural fallback groups once a GLB replaces them
  function disposeGroupGeometries(group) {
    if (!group) return;
    group.traverse((child) => {
      if (child.isMesh && child.geometry) {
        child.geometry.dispose();
      }
    });
  }

  // Optional GLB Loader (Hybrid Architecture: seamlessly loads GLBs if/when present)
  const gltfLoader = new GLTFLoader();
  const loadedGlbStatus = {
    desk: false,
    track: false,
    kart: false,
    room: false,
  };
  const loadingGlbInProgress = {
    desk: false,
    track: false,
    kart: false,
    room: false,
  };
  const glbContainerGroup = new THREE.Group();
  glbContainerGroup.name = 'LoadedGLBAssetsGroup';
  scene.add(glbContainerGroup);

  // Bedroom furniture nodes (NeatUpholsteredBed, BoucleDeskChair, WalnutDresserAndGemini4Vignette,
  // BedroomDoorAndThermostat) are kept visible in ALL camera modes (1..8) with Three.js frustum culling
  // enabled so the bed, chair, dresser, and door are always visible when the kart turns toward them in
  // 1P Views 1 & 2, while only inside-volume GodRayCurtain planes are hidden in 1P.
  const highPolyRoomFurnitureNodes = [];

  function sync1PRoomAndCurtainVisibility(mode) {
    const is1P = mode === 1 || mode === 2 || mode === 4;
    if (atmosphere.godRayCurtainGroup) {
      atmosphere.godRayCurtainGroup.visible = !is1P;
    }
  }

  function updateGlbBadge() {
    const badge = document.getElementById('glb-status-badge');
    if (!badge) return;
    const count =
      (loadedGlbStatus.desk ? 1 : 0) +
      (loadedGlbStatus.track ? 1 : 0) +
      (loadedGlbStatus.kart ? 1 : 0) +
      (loadedGlbStatus.room ? 1 : 0);
    if (count === 4) {
      badge.textContent = '4/4 GLB + HYBRID SHADERS ACTIVE';
    } else if (count > 0) {
      badge.textContent = `${count}/4 GLB + PROCEDURAL HYBRID`;
    } else {
      badge.textContent = 'HYBRID PROCEDURAL + GLB READY';
    }
  }

  let activeCameraMode = 1; // Default: 1:150 Low Chase Cam
  let glbPollInterval = null;
  const settledGlbStatus = {
    desk: false,
    track: false,
    kart: false,
    room: false,
  };
  const glbDownloadProgress = {
    desk: 0.0,
    track: 0.0,
    kart: 0.0,
    room: 0.0,
  };
  const expectedGlbBytes = {
    desk: 4185040,
    track: 5303580,
    kart: 197544,
    room: 4537988,
  };
  let audioPreloadProgress = 0.0;
  let isCircuitReady = isScreenshotMode;
  let pendingRaceStartAfterWarmup = false;
  let onCircuitWarmupProgressCallback = null;
  let onCircuitReadyCallback = null;

  const texPropNames = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'alphaMap',
    'lightMap',
    'bumpMap',
    'envMap',
  ];
  const initializedTextures = new Set();

  function tryInitTex(tex) {
    if (tex && tex.isTexture && !initializedTextures.has(tex)) {
      initializedTextures.add(tex);
      try {
        renderer.initTexture(tex);
      } catch (_e) {
        // Ignore fallback texture init warnings
      }
    }
  }

  function initObjectTextures(rootObj) {
    if (isScreenshotMode || !rootObj) return;
    rootObj.traverse((obj) => {
      if (!obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const prop of texPropNames) {
          if (mat[prop]) tryInitTex(mat[prop]);
        }
        if (mat.uniforms) {
          for (const uKey of Object.keys(mat.uniforms)) {
            const uVal = mat.uniforms[uKey] && mat.uniforms[uKey].value;
            if (uVal && uVal.isTexture) tryInitTex(uVal);
          }
        }
      }
    });
  }

  /**
   * Forces WebGL to upload all textures, vertex/index buffers (VBOs/IBOs), and compile + link
   * all active shader variants across all 360° sectors of the desk & room using a single
   * lightweight 64x64 off-screen render pass with frustum culling temporarily disabled.
   * Restores 100.0% of scene/camera state so Lap 1 has zero stutters and zero GPU spike.
   */
  function warmUpSceneOnGpu() {
    if (isScreenshotMode) return;
    let warmupTarget = null;
    try {
      if (scene.environment) {
        tryInitTex(scene.environment);
      }

      // Temporarily reveal race-time dynamic meshes (F1 start light pods, boost exhaust cones,
      // drift/boost sparks) so their shaders & VBOs are resident before Lap 1 begins
      const prevSparkVis = microKart.sparkPoints ? microKart.sparkPoints.visible : true;
      if (microKart.sparkPoints) {
        microKart.sparkPoints.visible = true;
      }

      const tempShownObjects = [];
      if (microKart.chassisGroup) {
        microKart.chassisGroup.traverse((c) => {
          if (c.userData && c.userData.jetMat && !c.visible) {
            tempShownObjects.push(c);
            c.visible = true;
          }
        });
      }
      if (atmosphere.godRayCurtainGroup && !atmosphere.godRayCurtainGroup.visible) {
        tempShownObjects.push(atmosphere.godRayCurtainGroup);
        atmosphere.godRayCurtainGroup.visible = true;
      }
      const isCountdownCurrentlyActive =
        typeof f1CountdownState !== 'undefined' && f1CountdownState && f1CountdownState.active;
      if (activeWorldMap && activeWorldMap.setF1StartLights && !isCountdownCurrentlyActive) {
        activeWorldMap.setF1StartLights(3);
      }

      const savedFrustumCulled = new Map();
      const prepareActiveTree = (rootObj) => {
        if (!rootObj || !rootObj.visible) return;
        savedFrustumCulled.set(rootObj, rootObj.frustumCulled);
        rootObj.frustumCulled = false;

        if (rootObj.material) {
          const mats = Array.isArray(rootObj.material) ? rootObj.material : [rootObj.material];
          for (const mat of mats) {
            if (!mat) continue;
            for (const prop of texPropNames) {
              if (mat[prop]) tryInitTex(mat[prop]);
            }
            if (mat.uniforms) {
              for (const uKey of Object.keys(mat.uniforms)) {
                const uVal = mat.uniforms[uKey] && mat.uniforms[uKey].value;
                if (uVal && uVal.isTexture) tryInitTex(uVal);
              }
            }
          }
        }

        if (rootObj.children) {
          for (let i = 0; i < rootObj.children.length; i++) {
            prepareActiveTree(rootObj.children[i]);
          }
        }
      };

      prepareActiveTree(scene);
      prepareActiveTree(sparkScene);

      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      const prevLampShadowUpdate = atmosphere.lampKeyLight
        ? atmosphere.lampKeyLight.shadow.needsUpdate
        : false;
      const prevSunShadowUpdate = atmosphere.sunLight
        ? atmosphere.sunLight.shadow.needsUpdate
        : false;
      if (atmosphere.lampKeyLight) atmosphere.lampKeyLight.shadow.needsUpdate = false;
      if (atmosphere.sunLight) atmosphere.sunLight.shadow.needsUpdate = false;

      // Single 64x64 off-screen draw pass with frustumCulled=false compiles all visible shaders
      // and uploads all VBOs/IBOs across 360° with negligible fragment cost
      warmupTarget = new THREE.WebGLRenderTarget(64, 64);
      renderer.setRenderTarget(warmupTarget);
      renderer.autoClear = true;
      renderer.render(scene, camera);

      if (
        microKart.sparkPoints &&
        microKart.sparkPoints.material &&
        microKart.sparkPoints.material.uniforms
      ) {
        const sMat = microKart.sparkPoints.material;
        const prevDepthTex = sMat.uniforms.tSceneDepth.value;
        sMat.uniforms.tSceneDepth.value = composer ? composer.renderTarget2.depthTexture : null;
        sMat.uniforms.uNearClip.value = camera.near;
        sMat.uniforms.uFarClip.value = camera.far;
        sMat.uniforms.uFocus.value = 0.12;
        sMat.uniforms.uAperture.value = 0.002;
        sMat.uniforms.uMaxBlur.value = 0.002;
        renderer.autoClear = false;
        renderer.render(sparkScene, camera);
        sMat.uniforms.tSceneDepth.value = prevDepthTex;
      }

      // Restore all saved states so the visible scene is 100.0% untouched
      for (const [obj, wasCulled] of savedFrustumCulled.entries()) {
        obj.frustumCulled = wasCulled;
      }
      for (const obj of tempShownObjects) {
        obj.visible = false;
      }
      if (microKart.sparkPoints) {
        microKart.sparkPoints.visible = prevSparkVis;
      }
      if (activeWorldMap && activeWorldMap.setF1StartLights && !isCountdownCurrentlyActive) {
        activeWorldMap.setF1StartLights(0);
      }
      sync1PRoomAndCurtainVisibility(activeCameraMode);

      if (atmosphere.lampKeyLight) {
        atmosphere.lampKeyLight.shadow.needsUpdate = prevLampShadowUpdate || true;
      }
      if (atmosphere.sunLight) {
        atmosphere.sunLight.shadow.needsUpdate = prevSunShadowUpdate;
      }

      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevTarget);
    } catch (err) {
      console.warn('GPU warmup warning:', err);
    } finally {
      if (warmupTarget) {
        warmupTarget.dispose();
      }
    }
  }

  function notifyWarmupProgress() {
    if (onCircuitWarmupProgressCallback) {
      onCircuitWarmupProgressCallback();
    }
  }

  function checkCircuitReady() {
    if (isCircuitReady) return;
    if (
      settledGlbStatus.desk &&
      settledGlbStatus.track &&
      settledGlbStatus.kart &&
      settledGlbStatus.room
    ) {
      warmUpSceneOnGpu();
      isCircuitReady = true;
      if (onCircuitReadyCallback) {
        onCircuitReadyCallback();
      }
    }
  }

  function checkAndLoadGlbModels() {
    settledGlbStatus.desk = true;
    settledGlbStatus.track = true;
    settledGlbStatus.room = true;
    settledGlbStatus.kart = true;
    glbDownloadProgress.desk = 1.0;
    glbDownloadProgress.track = 1.0;
    glbDownloadProgress.room = 1.0;
    glbDownloadProgress.kart = 1.0;
    isCircuitReady = true;
  }

  const audioSynth = createWebAudioSynth();
  if (audioSynth.setCarProfile) {
    audioSynth.setCarProfile(initialSavedKitId);
  }
  // Do NOT burst-fetch 11 audio files on cold boot before the user interacts;
  // defer audio preload cleanly until the first user gesture or race entry.
  audioPreloadProgress = 1.0;
  notifyWarmupProgress();

  // Bulletproof WebAudio unlock: stays active across pointer, touch, and keyboard gestures until AudioContext is genuinely running!
  const unlockAudioOnGesture = () => {
    if (audioSynth.preload) {
      audioSynth.preload().catch(() => {});
    }
    if (audioSynth.setEnabled && !audioSynth.isEnabled?.()) {
      audioSynth.setEnabled(true, { userInitiated: false });
    }
    const isRunning = audioSynth.unlock ? audioSynth.unlock() : false;
    if (audioSynth.setScreenContext) {
      audioSynth.setScreenContext(currentAppScreen);
    }
    if (isRunning && audioSynth.isRunning?.()) {
      window.removeEventListener('pointerdown', unlockAudioOnGesture, true);
      window.removeEventListener('pointerup', unlockAudioOnGesture, true);
      window.removeEventListener('touchstart', unlockAudioOnGesture, true);
      window.removeEventListener('touchend', unlockAudioOnGesture, true);
      window.removeEventListener('click', unlockAudioOnGesture, true);
      window.removeEventListener('keydown', unlockAudioOnGesture, true);
    }
  };
  window.addEventListener('pointerdown', unlockAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('pointerup', unlockAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', unlockAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('touchend', unlockAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('click', unlockAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('keydown', unlockAudioOnGesture, { capture: true, passive: true });

  checkAndLoadGlbModels();

  // Lazy S64 FBX Loader (loads 13 FBX files only when user picks 's64' or during idle after boot)
  let s64CarPromise = null;
  function ensureS64Loaded() {
    if (s64CarPromise) return s64CarPromise;
    s64CarPromise = loadS64ModularCar()
      .then((s64Car) => {
        if (microKart.attachS64ModularCar) {
          microKart.attachS64ModularCar(s64Car);
        }
        loadedGlbStatus.kart = true;
        settledGlbStatus.kart = true;
        glbDownloadProgress.kart = 1.0;
        syncKartScaleForCamera(activeCameraMode);
        updateGlbBadge();
        return s64Car;
      })
      .catch((err) => {
        console.warn('S64 FBX load fallback:', err);
      });
    return s64CarPromise;
  }

  if (microKart.setS64LazyLoader) {
    microKart.setS64LazyLoader(ensureS64Loaded);
  }

  // Fast non-blocking cold startup: load ONLY the equipped showcase car before opening the Lobby,
  // and stream the remaining 8 garage cars + rival pool models asynchronously in the background!
  currentPlayerCarId = initialSavedKitId || 'scion_gt';
  currentPlayerPaintHex = initialSavedPaintHex || null;
  if (microKart.setBodyKit) {
    microKart.setBodyKit(initialSavedKitId, { paintHex: initialSavedPaintHex });
  }
  if (microKart.onCarLoadStateChange) {
    microKart.onCarLoadStateChange(({ loading }) => {
      if (!loading) {
        syncKartScaleForCamera(activeCameraMode);
      }
    });
  }
  if (ghostManager && ghostManager.setCarId) {
    ghostManager.setCarId(initialSavedKitId);
  }

  const initialCarReadyPromise = Promise.all([
    preloadCoreCosmoCars(initialSavedKitId),
    initialSavedKitId === 's64' ? ensureS64Loaded() : Promise.resolve(),
  ])
    .then(() => microKart.attachCosmoCar(initialSavedKitId, initialSavedPaintHex))
    .catch((err) => {
      console.warn('[Boot] Equipped car load warning:', err);
    });
  bootCarReadyPromise = initialCarReadyPromise;

  // Allow equipped car to finish decoding during Splash (capped at 5s on slow WebView I/O)
  await Promise.race([
    initialCarReadyPromise,
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);

  loadedGlbStatus.kart = true;
  settledGlbStatus.kart = true;
  glbDownloadProgress.kart = 1.0;
  syncKartScaleForCamera(activeCameraMode);
  updateGlbBadge();

  // Phase 1 Mobile VRAM Rescue: Do NOT eagerly preload all 14 garage cars or rival pool models at boot.
  // Garage cars load lazily on-demand (3-car LRU cache) and rivals load lazily ONLY when entering rival modes.

  // Phase 0 Zero-Lag Fix: Defer traffic_light_3.glb (723 KB) off cold boot;
  // load lazily ONLY when entering an active circuit race that uses a gantry.
  let cachedTrafficLightGlb = null;
  let trafficLightLoadStarted = false;
  function ensureTrafficLightGlbLoaded() {
    if (cachedTrafficLightGlb) {
      if (activeWorldMap && activeWorldMap.attachTrafficLightGlb) {
        activeWorldMap.attachTrafficLightGlb(cachedTrafficLightGlb);
      }
      return;
    }
    if (trafficLightLoadStarted) return;
    trafficLightLoadStarted = true;
    gltfLoader.load(
      '/models/PLUS/gltf/traffic_light_3.glb',
      (gltf) => {
        cachedTrafficLightGlb = gltf.scene;
        if (activeWorldMap && activeWorldMap.attachTrafficLightGlb) {
          activeWorldMap.attachTrafficLightGlb(cachedTrafficLightGlb);
        }
      },
      undefined,
      () => {
        // Optional prop fallback
      }
    );
  }

  // -------------------------------------------------------------------------
  // 4. INITIALIZE 60FPS BANKED SPLINE VEHICLE CONTROLLER
  // -------------------------------------------------------------------------
  const physics = await createKartPhysicsController(
    splineData,
    null,
    activeWorldMap ? activeWorldMap.roadGeo : null
  );

  let camShakeTimer = 0.0;
  let camShakeIntensity = 0.0;

  // Asphalt 9 / NFS Slow-Motion Finish Pass state (~0.35x timeScale over 1.25s side-tracking pass)
  const cinematicFinishState = {
    active: false,
    elapsed: 0.0,
    duration: 1.25,
    timeScale: 1.0,
    sweepSide: 1,
    finalTotal: 0.0,
    bestLap: 0.0,
    payload: null,
  };

  const trafficCrashRecoilState = {
    active: false,
    elapsed: 0.0,
    duration: 1.2,
    impactSide: 1,
  };
  const _crashRecoilQuat = new THREE.Quaternion();
  const _crashRecoilEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function cancelCinematicFinish() {
    cinematicFinishState.active = false;
    cinematicFinishState.elapsed = 0.0;
    cinematicFinishState.timeScale = 1.0;
    cinematicFinishState.payload = null;
    trafficCrashRecoilState.active = false;
    trafficCrashRecoilState.elapsed = 0.0;
    if (microKart && microKart.setCockpitRoadOnly) {
      microKart.setCockpitRoadOnly(activeCameraMode === 2);
    }
  }

  if (physics.onRailImpact) {
    physics.onRailImpact((severity = 0.7) => {
      if (audioSynth.playRailImpact) {
        audioSynth.playRailImpact(severity);
      }
      if (currentAppScreen === 'RACE' && severity >= 0.45) {
        triggerHaptic([26, 18, 38]);
      }
      camShakeTimer = 0.16;
      camShakeIntensity = THREE.MathUtils.clamp(severity, 0.42, 1.0);
    });
  }

  // -------------------------------------------------------------------------
  // 5. CAMERA MODES (1-4, WITH 6 ALIAS -> 4) & SMOOTH CHASE / POV / DIORAMA / HELI INTERPOLATION
  // -------------------------------------------------------------------------
  const initSt = physics.state;
  const camCurrentPos = initSt.position
    .clone()
    .addScaledVector(initSt.tangent, -0.0112)
    .addScaledVector(initSt.normal, 0.0068);
  const camCurrentLookAt = initSt.position
    .clone()
    .addScaledVector(initSt.tangent, 0.0165)
    .addScaledVector(initSt.normal, 0.0018);
  const camCurrentUp = new THREE.Vector3(0, 1, 0);
  const camForward = initSt.tangent.clone();
  const _camTargetForward = new THREE.Vector3();
  const _camSplineAhead = new THREE.Vector3();
  const _camBehindDelta = new THREE.Vector3();
  const _camBehindSample = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    halfWidth: 0.01705,
  };

  const visorOverlay = document.getElementById('helmet-visor-overlay');
  const hudCornerVignette = document.getElementById('hud-corner-vignette');
  const hudBrandLogo = document.getElementById('hud-brand-logo');
  const chkHideLogoEl = document.getElementById('chk-hide-logo');
  const hudBottomBar = document.querySelector('.hud-bottom-bar');
  const hudMinimapWidget = document.querySelector('.hud-minimap-widget');
  const hudSpeedoGauge = document.querySelector('.hud-speedo-gauge');
  const hudLapWidget = document.getElementById('hud-lap-widget');
  const camButtons = document.querySelectorAll('.cam-pill');
  let coursePanElapsed = 0.0;

  // -------------------------------------------------------------------------
  // CINEMATIC COURSE PAN (MODE 6, HOTKEY 6) — C2-SMOOTH 64-SAMPLE CRANE LOOP
  // -------------------------------------------------------------------------
  // 8 wide, graceful cinema crane waypoints staying 100% inside obstacle-free airspace
  // (Z >= +0.058m across the middle of the desk and high above the side monuments)
  const rawCoursePanPos = [
    new THREE.Vector3(-0.08, 0.125, 0.295), // 0: Front Keyboard Viaduct & Start/Finish Grid
    new THREE.Vector3(-0.34, 0.165, 0.245), // 1: Sweeping West past the G915 Keyboard
    new THREE.Vector3(-0.44, 0.235, 0.125), // 2: Ascending smoothly in front of BoYata Laptop Stand
    new THREE.Vector3(-0.28, 0.255, 0.060), // 3: High open airspace framing BoYata & Ginger Cat Helix
    new THREE.Vector3( 0.00, 0.245, 0.058), // 4: Center-high crane sweep framing Cat Helix & Blue Mic
    new THREE.Vector3( 0.28, 0.255, 0.065), // 5: High open airspace framing White Lamp 360° Corkscrew
    new THREE.Vector3( 0.44, 0.205, 0.165), // 6: Descending gracefully around the outer Lamp Spiral
    new THREE.Vector3( 0.26, 0.145, 0.275), // 7: Sweeping around the Razer Mousepad C-Turn back to Start
  ];
  const rawCoursePanLook = [
    new THREE.Vector3(-0.12, 0.035, 0.145), // 0: Start/Finish Gantry & Keyboard Viaduct
    new THREE.Vector3(-0.30, 0.085, 0.045), // 1: Sector 1 BoYata Climb
    new THREE.Vector3(-0.32, 0.135, -0.055), // 2: BoYata Laptop Stand Summit
    new THREE.Vector3(-0.16, 0.105, -0.115), // 3: Giant Ginger Cat 360° Helix
    new THREE.Vector3(-0.01, 0.105, -0.110), // 4: Glowing Blue Microphone Valley
    new THREE.Vector3( 0.23, 0.125, -0.125), // 5: White Key-Light Lamp 360° Corkscrew
    new THREE.Vector3( 0.31, 0.055, 0.065), // 6: Lamp Exit Ramp to Mousepad
    new THREE.Vector3( 0.18, 0.032, 0.145), // 7: Gaming Mouse C-Turn & Front Straight
  ];

  // Sample closed CatmullRomCurve3 at 64 uniform periodic points and apply 4 passes of circular
  // [0.25, 0.5, 0.25] Gaussian smoothing so the camera path has zero curvature spikes or kinks.
  function buildSmoothedClosedCatmullCurve(rawWaypoints, sampleCount = 64, passes = 4) {
    const baseCurve = new THREE.CatmullRomCurve3(rawWaypoints, true, 'centripetal', 0.5);
    let pts = [];
    for (let i = 0; i < sampleCount; i++) {
      pts.push(baseCurve.getPointAt(i / sampleCount));
    }
    for (let p = 0; p < passes; p++) {
      const nextPts = new Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        const prev = pts[(i - 1 + sampleCount) % sampleCount];
        const curr = pts[i];
        const next = pts[(i + 1) % sampleCount];
        nextPts[i] = new THREE.Vector3(
          0.25 * prev.x + 0.5 * curr.x + 0.25 * next.x,
          0.25 * prev.y + 0.5 * curr.y + 0.25 * next.y,
          0.25 * prev.z + 0.5 * curr.z + 0.25 * next.z
        );
      }
      pts = nextPts;
    }
    return new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  }

  const coursePanPosCurve = buildSmoothedClosedCatmullCurve(rawCoursePanPos, 64, 4);
  const coursePanLookCurve = buildSmoothedClosedCatmullCurve(rawCoursePanLook, 64, 4);

  const _camDesiredPos = new THREE.Vector3();
  const _camDesiredLook = new THREE.Vector3();
  const _camBlendedUp = new THREE.Vector3();
  const _camRoadAnchor = new THREE.Vector3();
  let camTurnLagLat = 0.0;
  let camTurnLagVel = 0.0;
  let camLatOffsetFollow = null;
  let camCornerGForce = 0.0;
  let camLiftSmooth = 0.0044;
  let camBankRollSmooth = 0.0;
  let camAirborneFollowH = 0.0;

  // Initialize 1P room & curtain visibility for default Mode 1
  sync1PRoomAndCurtainVisibility(activeCameraMode);

  function setCameraMode(rawMode) {
    const mode = rawMode === 6 ? 4 : rawMode;
    activeCameraMode = mode;
    sync1PRoomAndCurtainVisibility(mode);
    syncKartScaleForCamera(mode);
    if (microKart.setCockpitRoadOnly) {
      microKart.setCockpitRoadOnly(mode === 2);
    }
    if (hudBrandLogo) {
      const userHidLogo = (chkHideLogoEl && chkHideLogoEl.checked) ||
          urlParams.get('hidelogo') === '1';
      hudBrandLogo.classList.toggle('hidden', userHidLogo || mode === 8);
    }

    const targetNear =
      mode === 3 || mode === 8
        ? 0.0004
        : mode === 1 || mode === 2 || mode === 4
          ? 0.0012
          : 0.025;
    const targetFov = mode === 1 ? 58.0 : mode === 4 ? 62.0 : mode === 2 ? 48.0 : 46.0;
    if (
      Math.abs(camera.near - targetNear) > 1e-6 ||
      Math.abs(camera.fov - targetFov) > 1e-3
    ) {
      camera.near = targetNear;
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    camButtons.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.cam) === mode);
    });

    if (visorOverlay) {
      visorOverlay.classList.add('hidden');
    }
    const hideRacingHud =
      currentAppScreen !== 'RACE' || (mode !== 1 && mode !== 2 && mode !== 4);
    if (hudCornerVignette)
      hudCornerVignette.classList.toggle('hidden', hideRacingHud);
    if (hudBottomBar) hudBottomBar.classList.toggle('hidden', hideRacingHud);
    if (hudMinimapWidget) hudMinimapWidget.classList.toggle('hidden', hideRacingHud);
    if (hudSpeedoGauge) hudSpeedoGauge.classList.toggle('hidden', hideRacingHud);
    if (hudLapWidget) hudLapWidget.classList.toggle('hidden', hideRacingHud);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('the-race-camera-mode-change', { detail: mode }));
    }

    if (mode === 9) {
      // Mode 9: Smooth Keyboard Helicopter Cam — Spins over the Logitech G915 Keyboard in 100% obstacle-free airspace
      orbitControls.enabled = false;
      camCurrentPos.set(-0.12 + 0.175, 0.235, 0.255);
      camCurrentLookAt.set(-0.02, 0.075, -0.055);
      camCurrentUp.set(0, 1, 0);
      camera.up.set(0, 1, 0);
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
    } else if (mode === 3) {
      // Mode 3: Full Desk Diorama Cam (1.0mm near plane so zooming right into the road never clips!)
      orbitControls.enabled = true;
      orbitControls.minDistance = 0.003;
      orbitControls.maxDistance = 3.2;
      camera.up.set(0, 1, 0);
      camera.position.set(0.015, 0.43, 0.55);
      orbitControls.target.set(0.0, 0.075, -0.045);
      orbitControls.update();
    } else if (mode === 5) {
      // Mode 5: Free Orbit & Chair/Bed Inspector Cam (Matches V5.5 Chair & Bed Close-Up!)
      orbitControls.enabled = true;
      orbitControls.maxDistance = 3.8;
      camera.up.set(0, 1, 0);
      camera.position.set(0.52, 0.22, 1.28);
      orbitControls.target.set(-0.52, -0.22, 0.34);
      orbitControls.update();
      camCurrentPos.copy(camera.position);
      camCurrentLookAt.copy(orbitControls.target);
    } else if (mode === 7) {
      // Mode 7: Room Panorama Cam (V5.5 Wide North-West corner overview capturing Grey Bed + Organic Duvet, Desk + Coaster Track, Smooth Bouclé Chair, 3D Rectangular Wardrobe, and South Wall Walnut Cabinet + Door)
      orbitControls.enabled = true;
      orbitControls.maxDistance = 3.8;
      camera.up.set(0, 1, 0);
      camera.position.set(-1.86, 0.72, -0.18);
      orbitControls.target.set(0.18, -0.08, 1.28);
      orbitControls.update();
      camCurrentPos.copy(camera.position);
      camCurrentLookAt.copy(orbitControls.target);
    } else if (mode === 8) {
      // Mode 8: Monitor High Scores Cam — Faces the turned-on LG 27" computer
      // monitor screen straight-on with full OrbitControls pan/orbit/zoom
      // enabled just like Mode 3!
      orbitControls.enabled = true;
      orbitControls.minDistance = 0.003;
      orbitControls.maxDistance = 3.2;
      camera.up.set(0, 1, 0);
      camera.position.set(0.010, 0.265, 0.185);
      orbitControls.target.set(0.010, 0.258, -0.233);
      orbitControls.update();
      camCurrentPos.copy(camera.position);
      camCurrentLookAt.copy(orbitControls.target);
    } else {
      orbitControls.enabled = false;
    }
  }

  camButtons.forEach((btn) => {
    btn.addEventListener('click', () => setCameraMode(Number(btn.dataset.cam)));
  });

  const heldNonDigitKeys = new Set();
  let lastNonDigitKeyTime = 0;

  window.addEventListener('keyup', (e) => {
    heldNonDigitKeys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    heldNonDigitKeys.clear();
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !e.target.readOnly) return;

    const isDigitKey = /^(Digit|Numpad)[1-9]$/.test(e.code);
    if (!isDigitKey) {
      heldNonDigitKeys.add(e.code);
      lastNonDigitKeyTime = performance.now();
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (e.code === 'KeyM') {
        const on = audioSynth.toggle();
        updateAudioButtonUI(on);
      } else if (e.code === 'KeyT' && !e.repeat) {
        const nextWeather = setActiveWeather(getNextWeatherMode(currentWeather));
        if (audioSynth.playUiClick) audioSynth.playUiClick('click');
        window.dispatchEvent(new CustomEvent('the-race-weather-change', { detail: nextWeather }));
      }
      return;
    }

    // Reconcile OS-swallowed modifier keyups (e.g. after macOS Cmd+Shift+3 screenshot shortcut)
    if (!e.metaKey) {
      heldNonDigitKeys.delete('MetaLeft');
      heldNonDigitKeys.delete('MetaRight');
    }
    if (!e.shiftKey) {
      heldNonDigitKeys.delete('ShiftLeft');
      heldNonDigitKeys.delete('ShiftRight');
    }
    if (!e.ctrlKey) {
      heldNonDigitKeys.delete('ControlLeft');
      heldNonDigitKeys.delete('ControlRight');
    }
    if (!e.altKey) {
      heldNonDigitKeys.delete('AltLeft');
      heldNonDigitKeys.delete('AltRight');
    }

    // Only switch cameras when keys 1, 2, 3, 4 (or 6 alias -> 4) are pressed in complete isolation
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.shiftKey ||
      e.repeat ||
      (e.getModifierState &&
        (e.getModifierState('Meta') ||
          e.getModifierState('Shift') ||
          e.getModifierState('Control') ||
          e.getModifierState('Alt') ||
          e.getModifierState('OS'))) ||
      heldNonDigitKeys.size > 0 ||
      performance.now() - lastNonDigitKeyTime < 300 ||
      !/^[12346]$/.test(e.key)
    ) {
      return;
    }

    const keyNum = Number(e.key);
    setCameraMode(keyNum === 6 ? 4 : keyNum);
  });

  function updateCamera(dt, elapsedTime, st) {
    if (
      activeCameraMode === 3 ||
      activeCameraMode === 5 ||
      activeCameraMode === 7 ||
      activeCameraMode === 8
    ) {
      orbitControls.maxDistance = 3.8;
      camera.up.set(0, 1, 0);
      orbitControls.update();
      // Clamp OrbitControls camera position inside the V5.5 bedroom walls and outside the 3D wardrobe box
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -2.02, 1.28);
      camera.position.y = THREE.MathUtils.clamp(camera.position.y, -0.64, 1.65);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -0.30, 2.48);
      if (camera.position.x > 0.68 && camera.position.z < 1.46) {
        camera.position.x = 0.68;
      }
      camCurrentPos.copy(camera.position);
      camCurrentLookAt.copy(orbitControls.target);
      return;
    }

    // Verbatim SHUTO chase camera heading (index-f1daab86.html lines 7816–7818):
    // side = clamp(s.angle, -0.55, 0.55) * 0.51
    // goal = s.yaw + side   (converted to +LEFT CCW: goalYaw = visualYaw - side)
    // damp rate = 8.8 + min(4, v * 0.11)
    const shutoCamV = Math.abs(st.speed || 0.0) * 240.0;
    const shutoCamSide = THREE.MathUtils.clamp(st.driftAngle || 0.0, -0.55, 0.55) * 0.51;
    const shutoVisYaw = st.visualYaw !== undefined ? st.visualYaw : (st.headingYaw || 0.0);
    const shutoGoalYaw = shutoVisYaw - shutoCamSide;
    _camTargetForward
      .copy(st.tangent)
      .applyAxisAngle(st.normal, shutoGoalYaw)
      .normalize();
    if (isScreenshotMode) {
      camForward.copy(_camTargetForward);
    } else {
      const shutoYawRate = 8.8 + Math.min(4.0, shutoCamV * 0.11);
      camForward.lerp(_camTargetForward, 1.0 - Math.exp(-dt * shutoYawRate)).normalize();
    }

    const carViewMode = urlParams.get('carview');
    if (carViewMode) {
      const stRight = _camDesiredPos.crossVectors(camForward, st.normal).normalize();
      if (carViewMode === 'front') {
        _camDesiredPos
          .copy(st.position)
          .addScaledVector(camForward, 0.0155)
          .addScaledVector(stRight, 0.0055)
          .addScaledVector(st.normal, 0.0082);
        _camDesiredLook
          .copy(st.position)
          .addScaledVector(camForward, 0.0005)
          .addScaledVector(st.normal, 0.0028);
      } else if (carViewMode === 'rear') {
        _camDesiredPos
          .copy(st.position)
          .addScaledVector(camForward, -0.0145)
          .addScaledVector(stRight, 0.0045)
          .addScaledVector(st.normal, 0.0072);
        _camDesiredLook
          .copy(st.position)
          .addScaledVector(camForward, -0.0012)
          .addScaledVector(st.normal, 0.0030);
      } else {
        _camDesiredPos
          .copy(st.position)
          .addScaledVector(camForward, 0.0110)
          .addScaledVector(stRight, -0.0115)
          .addScaledVector(st.normal, 0.0068);
        _camDesiredLook
          .copy(st.position)
          .addScaledVector(st.normal, 0.0028);
      }
      camera.up.copy(st.normal);
      camera.position.copy(_camDesiredPos);
      camera.lookAt(_camDesiredLook);
      return;
    }

    // Clean impact-only camera shake (triggers ONLY on impacts, landings, or Max Nitro ignition — zero floaty high-speed jitter!)
    let shakeRight = 0.0;
    let shakeUp = 0.0;
    if (speedLinesAndShakeEnabled && !isScreenshotMode) {
      if (camShakeTimer > 0.0) {
        camShakeTimer = Math.max(0.0, camShakeTimer - dt);
        const shakeDecay = (camShakeTimer / 0.16) * camShakeIntensity;
        shakeRight += Math.sin(elapsedTime * 96.0) * 0.00018 * shakeDecay;
        shakeUp += Math.cos(elapsedTime * 124.0) * 0.00020 * shakeDecay;
      }
    } else if (!speedLinesAndShakeEnabled) {
      camShakeTimer = 0.0;
    }

    const isTrafficCrashCamActive =
      !isScreenshotMode &&
      ((cinematicFinishState.active &&
        Boolean(cinematicFinishState.payload?.trafficCrash) &&
        !cinematicFinishState.payload?.trafficFuelOut) ||
        (currentAppScreen === 'GAMEOVER' && trafficCrashRecoilState.active));

    if (isTrafficCrashCamActive) {
      if (microKart.setCockpitRoadOnly) {
        microKart.setCockpitRoadOnly(false);
      }
      const crashU = THREE.MathUtils.clamp(
        trafficCrashRecoilState.elapsed / Math.max(0.1, trafficCrashRecoilState.duration),
        0.0,
        1.0
      );
      const sideSign = trafficCrashRecoilState.impactSide || 1;
      const restingOrbit =
        currentAppScreen === 'GAMEOVER' ? Math.sin(elapsedTime * 0.36) * 0.14 : 0.0;

      // Two-beat visceral forward-surge crash camera:
      // Beat 1 (0 -> 0.44): Camera lunges FORWARD aggressively past the side toward the front hood/windshield with zoom punch & shake
      // Beat 2 (0.44 -> 1.0): Settles into a crisp low-angle front-3/4 resting crash shot looking back at the wrecked smoking car
      const surgeT = THREE.MathUtils.clamp(crashU / 0.44, 0.0, 1.0);
      const surgeEase = 1.0 - Math.pow(1.0 - surgeT, 3.0);
      const settleT = THREE.MathUtils.clamp((crashU - 0.44) / 0.56, 0.0, 1.0);
      const settleEase = 1.0 - Math.pow(1.0 - settleT, 2.2);

      const fwdOffset =
        crashU < 0.44
          ? THREE.MathUtils.lerp(-0.0095, 0.0086, surgeEase)
          : THREE.MathUtils.lerp(0.0086, 0.0104, settleEase);
      const sideOffset =
        (crashU < 0.44
          ? THREE.MathUtils.lerp(0.0036, 0.0046, surgeEase)
          : THREE.MathUtils.lerp(0.0046, 0.0068, settleEase)) *
          -sideSign +
        restingOrbit * 0.0045;
      const camHeight =
        crashU < 0.44
          ? THREE.MathUtils.lerp(0.0038, 0.0019, surgeEase)
          : THREE.MathUtils.lerp(0.0019, 0.0024, settleEase);

      const crashOrigin = microKart.kartRoot.position;
      _camDesiredPos
        .copy(crashOrigin)
        .addScaledVector(camForward, fwdOffset)
        .addScaledVector(st.right, sideOffset + shakeRight * 1.45)
        .addScaledVector(st.normal, camHeight + shakeUp * 1.35);

      _camDesiredLook
        .copy(crashOrigin)
        .addScaledVector(camForward, THREE.MathUtils.lerp(0.0028, 0.0004, settleEase))
        .addScaledVector(st.normal, 0.0015);

      const targetCrashFov =
        crashU < 0.44
          ? THREE.MathUtils.lerp(62.0, 41.5, surgeEase)
          : THREE.MathUtils.lerp(41.5, 46.5, settleEase);
      const crashFov = THREE.MathUtils.lerp(camera.fov, targetCrashFov, 1.0 - Math.exp(-dt * 9.5));
      if (Math.abs(camera.fov - crashFov) > 0.05) {
        camera.fov = crashFov;
        camera.updateProjectionMatrix();
      }

      const smoothPos = 1.0 - Math.exp(-dt * (currentAppScreen === 'GAMEOVER' ? 4.5 : 12.5));
      const smoothLook = 1.0 - Math.exp(-dt * 14.0);
      camCurrentPos.lerp(_camDesiredPos, smoothPos);
      camCurrentLookAt.lerp(_camDesiredLook, smoothLook);

      const impactDutch = Math.sin(crashU * Math.PI) * 0.135 * sideSign;
      _camBlendedUp
        .set(0, 0.94, 0)
        .addScaledVector(st.normal, 0.06)
        .addScaledVector(st.right, impactDutch)
        .normalize();
      camCurrentUp.lerp(_camBlendedUp, 1.0 - Math.exp(-dt * 9.0)).normalize();

      camera.up.copy(camCurrentUp);
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
      return;
    }

    const isVictoryCameraActive =
      cinematicFinishState.active &&
      !cinematicFinishState.payload?.trafficCrash &&
      (activeCameraMode === 1 || activeCameraMode === 2 || activeCameraMode === 4 || activeCameraMode === 6);

    if (isVictoryCameraActive) {
      if (microKart.setCockpitRoadOnly) {
        microKart.setCockpitRoadOnly(false);
      }
      const isWinnerP1 =
        (cinematicFinishState.payload?.finishRank || 1) === 1 &&
        !cinematicFinishState.payload?.eliminated;
      const u = THREE.MathUtils.clamp(
        cinematicFinishState.elapsed / Math.max(0.1, cinematicFinishState.duration),
        0.0,
        1.0
      );
      // Smooth heroic cubic ease-in-out curve
      const easeU = u < 0.5 ? 4.0 * u * u * u : 1.0 - Math.pow(-2.0 * u + 2.0, 3.0) * 0.5;
      const sweepDir = cinematicFinishState.sweepSide || 1;

      // Heroic AAA Victory Crane Sweep:
      // P1 Victory sweeps dramatically from rear-quarter all the way around to a low-slung front-3/4 supercar hero angle!
      // Non-P1 finishes glide smoothly along an elevated side-quarter angle.
      const passAngle = isWinnerP1
        ? THREE.MathUtils.lerp(0.86 * Math.PI, 0.22 * Math.PI, easeU)
        : THREE.MathUtils.lerp(0.92 * Math.PI, 0.62 * Math.PI, easeU);
      const passRadius = isWinnerP1
        ? THREE.MathUtils.lerp(0.0132, 0.0094, easeU)
        : THREE.MathUtils.lerp(0.0128, 0.0108, easeU);
      const passHeight = isWinnerP1
        ? THREE.MathUtils.lerp(0.0048, 0.0020, easeU)
        : THREE.MathUtils.lerp(0.0052, 0.0034, easeU);

      const forwardComp = Math.cos(passAngle) * passRadius;
      const sideComp = Math.sin(passAngle) * passRadius * sweepDir;

      _camDesiredPos
        .copy(st.position)
        .addScaledVector(camForward, forwardComp)
        .addScaledVector(st.right, sideComp)
        .addScaledVector(st.normal, passHeight);

      _camDesiredLook
        .copy(st.position)
        .addScaledVector(camForward, isWinnerP1 ? 0.0014 : 0.0030)
        .addScaledVector(st.normal, 0.0014);

      const targetHeroFov = isWinnerP1 ? THREE.MathUtils.lerp(58.0, 47.0, easeU) : 54.0;
      const heroFov = THREE.MathUtils.lerp(camera.fov, targetHeroFov, 1.0 - Math.exp(-dt * 5.5));
      if (Math.abs(camera.fov - heroFov) > 0.05) {
        camera.fov = heroFov;
        camera.updateProjectionMatrix();
      }

      const smoothPos = 1.0 - Math.exp(-dt * 8.5);
      const smoothLook = 1.0 - Math.exp(-dt * 12.0);
      camCurrentPos.lerp(_camDesiredPos, smoothPos);
      camCurrentLookAt.lerp(_camDesiredLook, smoothLook);

      // Subtle heroic Dutch bank during P1 orbit sweep for cinematic car-commercial energy
      const bankTilt = isWinnerP1 ? Math.sin(easeU * Math.PI) * 0.055 * sweepDir : 0.0;
      _camBlendedUp
        .set(0, 0.94, 0)
        .addScaledVector(st.normal, 0.06)
        .addScaledVector(st.right, bankTilt)
        .normalize();
      camCurrentUp.lerp(_camBlendedUp, 1.0 - Math.exp(-dt * 7.5)).normalize();

      camera.up.copy(camCurrentUp);
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
      return;
    }

    // Asphalt Dramatic 0.95s Blackout Side-Action Crash Camera (0.22x Slow-Mo, ~5.5m Clearance, ZERO Mesh Clipping!):
    // Frames BOTH Rival Knockdowns AND Player High-Speed Guardrail Wrecks strictly outside & behind/beside
    // the action with guaranteed clear sightlines to the tumbling car, sparks, flying debris, and dark smoke!
    if (
      knockdownCamState.active &&
      (activeCameraMode === 1 || activeCameraMode === 2 || activeCameraMode === 4 || activeCameraMode === 6) &&
      !isScreenshotMode
    ) {
      if (microKart.setCockpitRoadOnly) {
        microKart.setCockpitRoadOnly(false);
      }
      const u = THREE.MathUtils.clamp(
        knockdownCamState.elapsed / Math.max(0.1, knockdownCamState.duration),
        0.0,
        1.0
      );
      // Fast snap-in (0..0.14), sustained unobstructed side-action hold (0.14..0.76), silky whip-back (0.76..1.0)
      const inEnv = THREE.MathUtils.smoothstep(u, 0.0, 0.14);
      const outEnv = 1.0 - THREE.MathUtils.smoothstep(u, 0.76, 1.0);
      const whipEnv = inEnv * outEnv;

      const isPlayerWreckCam = knockdownCamState.mode === 'player_wreck';
      if (!isPlayerWreckCam && knockdownCamState.targetRival && knockdownCamState.targetRival.position) {
        knockdownCamState.savedTargetPos.copy(knockdownCamState.targetRival.position);
      }
      const camRight = _camRoadAnchor.crossVectors(camForward, st.normal).normalize();
      const isPortraitCam = camera.aspect < 0.95;
      const roadHalfW = st.halfWidth || 0.03727;

      // Baseline behind-car chase anchor so entry & exit stay strictly behind/above the car (never cutting through roof!)
      _kdChasePos
        .copy(st.position)
        .addScaledVector(camForward, isPortraitCam ? -0.0138 : -0.0128)
        .addScaledVector(st.normal, isPortraitCam ? 0.0056 : 0.0050);
      _kdChaseLook
        .copy(st.position)
        .addScaledVector(camForward, 0.0185)
        .addScaledVector(st.normal, 0.0012);

      // Pick the open, unobstructed side of the 22.0m track (strictly away from guardrails!)
      let openSide = isPlayerWreckCam
        ? (st.lateralOffset >= 0 ? -1 : 1)
        : (knockdownCamState.side || 1);
      const sideOffsetMag = isPortraitCam ? 0.0136 : 0.0146; // ~4.0m–4.3m lateral sweep
      const projectedLat = (st.lateralOffset || 0.0) + openSide * sideOffsetMag;
      if (Math.abs(projectedLat) > roadHalfW - 0.0025) {
        openSide = -openSide;
      }

      if (isPlayerWreckCam) {
        // Player High-Speed Wreck: unobstructed external wide-angle behind & inward (~5.8m clearance)
        const backDist = THREE.MathUtils.lerp(-0.0168, -0.0148, u);
        const sideSweep = openSide * THREE.MathUtils.lerp(sideOffsetMag * 0.92, sideOffsetMag * 1.12, u);
        const liftH = (isPortraitCam ? 0.0084 : 0.0078) + Math.sin(u * Math.PI) * 0.0010;
        _kdCamPos
          .copy(st.position)
          .addScaledVector(camForward, backDist)
          .addScaledVector(camRight, sideSweep)
          .addScaledVector(st.normal, liftH);
        _kdLookAt
          .copy(st.position)
          .addScaledVector(st.normal, 0.0022);
      } else {
        // Rival Knockdown: strictly behind & beside player car (~5.8m–6.4m clearance, safely ABOVE 1.35m car roofs!)
        const backDist = THREE.MathUtils.lerp(isPortraitCam ? -0.0176 : -0.0162, -0.0142, u);
        const sideSweep = openSide * THREE.MathUtils.lerp(sideOffsetMag * 0.94, sideOffsetMag * 1.06, u);
        const liftH = (isPortraitCam ? 0.0082 : 0.0074) + Math.sin(u * Math.PI) * 0.0008;
        _kdCamPos
          .copy(st.position)
          .addScaledVector(camForward, backDist)
          .addScaledVector(camRight, sideSweep)
          .addScaledVector(st.normal, liftH);

        _kdLookAt
          .copy(st.position)
          .lerp(knockdownCamState.savedTargetPos, 0.62)
          .addScaledVector(st.normal, 0.0024);
      }

      // Clamp camera lateral position safely inside outer guardrails so walls/tunnels never occlude the shot
      _kdRoadCenter.copy(st.position).addScaledVector(camRight, -(st.lateralOffset || 0.0));
      const camLatFromCenter = _kdClearVec.subVectors(_kdCamPos, _kdRoadCenter).dot(camRight);
      const maxCamLat = Math.max(0.012, roadHalfW - 0.0022);
      if (Math.abs(camLatFromCenter) > maxCamLat) {
        const latExcess = camLatFromCenter - Math.sign(camLatFromCenter) * maxCamLat;
        _kdCamPos.addScaledVector(camRight, -latExcess);
      }

      // Hard Sphere-Clearance Push-Out Guard (~5.5m = 0.0186 WU from player & >= 4.6m from any rival) -> ZERO mesh clipping!
      const minPlayerClearance = 0.0178; // ~5.25m hard minimum from player car roof/chassis
      _kdMidpoint.copy(st.position).addScaledVector(st.normal, 0.0022);
      _kdClearVec.subVectors(_kdCamPos, _kdMidpoint);
      const playerCamDist = _kdClearVec.length();
      if (playerCamDist < minPlayerClearance) {
        if (playerCamDist > 1e-6) {
          _kdClearVec.multiplyScalar((minPlayerClearance - playerCamDist) / playerCamDist);
          _kdCamPos.add(_kdClearVec);
        } else {
          _kdCamPos.addScaledVector(camForward, -minPlayerClearance).addScaledVector(st.normal, 0.0075);
        }
      }

      const activeRivalsList =
        rivalsController && Array.isArray(rivalsController.rivals) ? rivalsController.rivals : null;
      if (activeRivalsList) {
        const minRivalClearance = 0.0156; // ~4.6m hard minimum clearance from any tumbling or pack rival car
        for (let rIdx = 0; rIdx < activeRivalsList.length; rIdx++) {
          const rv = activeRivalsList[rIdx];
          if (!rv || rv.eliminated || !rv.position) continue;
          _kdMidpoint.copy(rv.position).addScaledVector(st.normal, 0.0022);
          _kdClearVec.subVectors(_kdCamPos, _kdMidpoint);
          const dSq = _kdClearVec.lengthSq();
          if (dSq < minRivalClearance * minRivalClearance) {
            const d = Math.sqrt(Math.max(1e-10, dSq));
            const pushMag = minRivalClearance - d;
            _kdCamPos.addScaledVector(_kdClearVec, pushMag / d);
            _kdCamPos.addScaledVector(st.normal, pushMag * 0.42);
          }
        }
      }

      // Guarantee camera elevation always stays strictly above car roof height (~1.95m minimum above road plane)
      const camHeightAboveRoad = _kdClearVec.subVectors(_kdCamPos, _kdRoadCenter).dot(st.normal);
      const minCamLift = 0.0066;
      if (camHeightAboveRoad < minCamLift) {
        _kdCamPos.addScaledVector(st.normal, minCamLift - camHeightAboveRoad);
      }

      _camDesiredPos.copy(_kdChasePos).lerp(_kdCamPos, whipEnv);
      _camDesiredLook.copy(_kdChaseLook).lerp(_kdLookAt, whipEnv);

      if (shakeRight !== 0.0 || shakeUp !== 0.0) {
        _camDesiredPos
          .addScaledVector(camRight, shakeRight * 1.25)
          .addScaledVector(st.normal, shakeUp * 1.25);
      }

      const targetKdFov = THREE.MathUtils.lerp(58.0, 52.0, whipEnv);
      const nextKdFov = THREE.MathUtils.lerp(camera.fov, targetKdFov, 1.0 - Math.exp(-dt * 12.0));
      if (Math.abs(camera.fov - nextKdFov) > 0.04) {
        camera.fov = nextKdFov;
        camera.updateProjectionMatrix();
      }

      const smoothPos = 1.0 - Math.exp(-dt * 18.0);
      const smoothLook = 1.0 - Math.exp(-dt * 19.0);
      camCurrentPos.lerp(_camDesiredPos, smoothPos);
      camCurrentLookAt.lerp(_camDesiredLook, smoothLook);
      // Subtle Dutch tilt (~3.0 deg) for Asphalt impact drama while keeping the horizon clean
      _camBlendedUp
        .copy(st.normal)
        .addScaledVector(camRight, openSide * 0.052 * whipEnv)
        .normalize();
      camCurrentUp.lerp(_camBlendedUp, 1.0 - Math.exp(-dt * 13.0)).normalize();

      camera.up.copy(camCurrentUp);
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
      return;
    }

    if (activeCameraMode === 1 || activeCameraMode === 4 || activeCameraMode === 6) {
      // Heavy Grounded Supercar Chase Camera (Mode 1: Standard Chase Cam, Mode 4/6: High Far Cam):
      // 1) Car-local direct anchor (ZERO world-space v/k longitudinal rubber-band lag -> ZERO forward/back pumping!).
      // 2) Full Rear Bumper + Rear Tires + Asphalt Strip Framing (or elevated panoramic framing in High Far Cam).
      // 3) Elastic Spring-Damped Lateral Camera Lag during quick lane weaves & drifts + dynamic speed-based FOV scaling.
      const isHighFarCam = activeCameraMode === 4 || activeCameraMode === 6;
      const maxRefSpeed = 0.184 * (st.topSpeedMultiplier || 1.0);
      const speedNorm = THREE.MathUtils.clamp(Math.abs(st.speed) / maxRefSpeed, 0.0, 1.35);
      const isBoostingNow = (st.boostActive || 0.0) > 0.0;
      const isBrakingNow = Boolean(st.isBraking);
      const isShockwaveNow = (st.shockwaveTimer || 0.0) > 0.0;
      // Supports punchy ramp airtime AND downward Catch-Ramp / chasm dip framing
      const hopH = Math.min(0.060, Math.max(-0.0085, st.hopHeight || 0.0));
      const airFactor = THREE.MathUtils.smoothstep(Math.max(0.0, hopH), 0.0022, 0.024);

      const isPortraitCam = camera.aspect < 0.95;
      const baseDist = isHighFarCam
        ? (isPortraitCam ? 0.0188 : 0.0174)
        : (isPortraitCam ? 0.0124 : 0.0116);
      const portraitLift = isPortraitCam ? 0.00050 : 0.0;
      const lookNormalLift = isHighFarCam
        ? (isPortraitCam ? 0.00145 : 0.00120)
        : (isPortraitCam ? 0.00105 : 0.00086);

      // Smooth Cornering, Lane-Weave & Drift G-Force Signal (-1 = hard left turn, +1 = hard right turn):
      const curveTurnHint = THREE.MathUtils.clamp(
        -(st.signedCurvature || 0.0) * 0.45,
        -0.48,
        0.48
      );
      const driftSlipContribution = -(st.driftAngle || 0.0) * 1.48;
      const weaveLatRate = THREE.MathUtils.clamp(
        ((st.lateralVel || 0.0) / Math.max(0.05, maxRefSpeed)) * 1.35,
        -0.85,
        0.85
      );
      const rawCornerG =
        THREE.MathUtils.clamp(
          (st.steerSmooth || 0.0) * 0.92 +
            weaveLatRate * 0.65 +
            driftSlipContribution +
            curveTurnHint * 0.50,
          -1.35,
          1.35
        ) * THREE.MathUtils.smoothstep(speedNorm, 0.08, 0.64);
      if (isScreenshotMode) {
        camCornerGForce = rawCornerG;
      } else {
        const cornerGRate =
          Math.abs(rawCornerG) > Math.abs(camCornerGForce) ? 6.8 : 5.4;
        camCornerGForce = THREE.MathUtils.lerp(
          camCornerGForce,
          rawCornerG,
          1.0 - Math.exp(-dt * cornerGRate)
        );
      }
      const turnIntensity = Math.min(1.0, Math.abs(camCornerGForce));
      const driftSlideNorm = THREE.MathUtils.clamp(Math.abs(st.driftAngle || 0.0) / 0.68, 0.0, 1.0);

      // Verbatim SHUTO follow distance offset: min(0.66, v * 0.012) scaled to kart rig (zero extra driftPull!)
      const shutoSpeedMps = Math.abs(st.speed || 0.0) * 240.0;
      const speedPull = Math.min(0.66, shutoSpeedMps * 0.012) / 240.0 * 0.55;
      const boostPull = isShockwaveNow ? -0.00018 : isBoostingNow ? -0.00008 : 0.0;
      const airPull = THREE.MathUtils.clamp(hopH * 0.045, 0.0, 0.0012);
      const clampedOffset = THREE.MathUtils.clamp(
        speedPull + boostPull + airPull,
        -0.00035,
        0.0016
      );
      const desiredFollowDist = baseDist + clampedOffset;
      const distDampRate =
        isBoostingNow || isShockwaveNow ? 6.8 : desiredFollowDist < chaseFollowDistSmooth ? 5.8 : 4.8;
      chaseFollowDistSmooth = THREE.MathUtils.lerp(
        chaseFollowDistSmooth,
        desiredFollowDist,
        isScreenshotMode ? 1.0 : 1.0 - Math.exp(-dt * distDampRate)
      );
      const followDist = chaseFollowDistSmooth;

      // Safe Ramp Jump Vertical Altitude Tracking:
      // Smoothly tracks ~82% of the car's vertical `hopH` altitude at a responsive rate so that during
      // both tilted barrel-roll and straight jump ramp launches, the car rises above the road while
      // ALWAYS staying 100% cleanly framed inside the viewport and NEVER clipping off the top of the screen!
      const posHopH = Math.max(0.0, hopH);
      const targetAirborneFollowH = posHopH * 0.82;
      const airFollowRate = posHopH > 0.0004 ? 11.5 : 14.0;
      camAirborneFollowH = isScreenshotMode
        ? targetAirborneFollowH
        : THREE.MathUtils.lerp(
            camAirborneFollowH,
            targetAirborneFollowH,
            1.0 - Math.exp(-dt * airFollowRate)
          );
      const verticalJumpSeparationDrop = posHopH - camAirborneFollowH;

      const boostDrop = isShockwaveNow ? 0.00012 : isBoostingNow ? 0.00008 : 0.0;
      const baseLiftHeight = isHighFarCam ? 0.0072 : 0.0044;
      const minLiftHeight = isHighFarCam ? 0.0052 : 0.0032;
      const desiredCamLift = Math.max(
        minLiftHeight,
        baseLiftHeight +
          portraitLift -
          turnIntensity * 0.00005 -
          driftSlideNorm * 0.00006 -
          boostDrop
      );
      camLiftSmooth = THREE.MathUtils.lerp(
        camLiftSmooth,
        desiredCamLift,
        isScreenshotMode ? 1.0 : 1.0 - Math.exp(-dt * 9.5)
      );
      const camLift = camLiftSmooth;

      // Dead-Center Planted Lateral Camera Lock (~95% locked to the car's center, zero excessive lateral swing):
      const curCarLat = st.lateralOffset || 0.0;
      if (camLatOffsetFollow === null || isScreenshotMode || st.countdownLocked) {
        camLatOffsetFollow = curCarLat;
      } else {
        camLatOffsetFollow = THREE.MathUtils.lerp(
          camLatOffsetFollow,
          curCarLat,
          1.0 - Math.exp(-dt * 18.0)
        );
      }
      // Verbatim SHUTO camera sits directly behind the yaw axis (zero exaggerated lateral spring swing!)
      const airSweepLat =
        airFactor * (stuntCamState.side || 1) * (isPortraitCam ? 0.00012 : 0.00016);
      camTurnLagLat = 0.0;
      camTurnLagVel = 0.0;
      const camSwingLat = airSweepLat;

      // Tactile shoulder rumble ONLY when riding road curbs/shoulders (zero vibration on smooth asphalt)
      const curbRumbleIntensity = !isScreenshotMode
        ? THREE.MathUtils.clamp(st.curbRumble || 0.0, 0.0, 1.0)
        : 0.0;
      const curbVibUp =
        curbRumbleIntensity > 0.05
          ? Math.sin(elapsedTime * 88.0) * 0.00009 * curbRumbleIntensity
          : 0.0;

      // Build camera right vector orthogonal to camForward & world-blended normal so lateral offsets stay crisp
      const camRight = _camRoadAnchor.crossVectors(camForward, st.normal).normalize();

      // Keep camera tracking the car's altitude safely during ramp jumps while leaving a clean 18% vertical separation cushion
      _camDesiredPos
        .copy(st.position)
        .addScaledVector(camForward, -followDist)
        .addScaledVector(camRight, camSwingLat)
        .addScaledVector(st.normal, camLift - verticalJumpSeparationDrop + curbVibUp);
      if (shakeRight !== 0.0 || shakeUp !== 0.0) {
        _camDesiredPos
          .addScaledVector(camRight, shakeRight)
          .addScaledVector(st.normal, shakeUp);
      }

      // Corridor safety clamp: prevent the chase camera from ever swinging outside the curved track guardrails
      if (physics.sampleTrackAtArcLength) {
        physics.sampleTrackAtArcLength(st.s - followDist, _camBehindSample);
        const behindHalfW = _camBehindSample.halfWidth || 0.022;
        const behindLeftW = _camBehindSample.leftWidth || behindHalfW;
        const behindRightW = _camBehindSample.rightWidth || behindHalfW;
        const safeCamMinLat = -Math.max(0.0065, behindLeftW - 0.0022);
        const safeCamMaxLat = Math.max(0.0065, behindRightW - 0.0022);
        _camBehindDelta.subVectors(_camDesiredPos, _camBehindSample.position);
        const latProj = _camBehindDelta.dot(_camBehindSample.right);
        if (latProj < safeCamMinLat || latProj > safeCamMaxLat) {
          const clampedLat = THREE.MathUtils.clamp(latProj, safeCamMinLat, safeCamMaxLat);
          _camDesiredPos.addScaledVector(_camBehindSample.right, clampedLat - latProj);
        }
        const normalProj = _camBehindDelta.dot(_camBehindSample.normal);
        const minCamHeightAboveBehind = (isHighFarCam ? 0.0046 : 0.0030) + camAirborneFollowH * 0.72;
        if (normalProj < minCamHeightAboveBehind) {
          _camDesiredPos.addScaledVector(
            _camBehindSample.normal,
            minCamHeightAboveBehind - normalProj
          );
        }
      }

      // Verbatim SHUTO straight-ahead look target (zero lateral offset / apex swing)
      const airLookOffset = -verticalJumpSeparationDrop * 0.14;
      _camSplineAhead
        .copy(st.position)
        .addScaledVector(camForward, (isHighFarCam ? 0.0225 : 0.0185) + airFactor * 0.003)
        .addScaledVector(st.normal, lookNormalLift + airLookOffset);
      _camDesiredLook.copy(_camSplineAhead);

      // Verbatim SHUTO FOV (index-f1daab86.html lines 7855–7856): base + min(11, v * 0.205), rate 3.1 Hz
      const baseModeFov = isHighFarCam ? 60.0 : 57.0;
      const shutoFovV = Math.abs(st.speed || 0.0) * 240.0;
      const boostFovBonus = isShockwaveNow ? 2.2 : isBoostingNow ? 1.2 : 0.0;
      const targetArcadeFov = THREE.MathUtils.clamp(
        baseModeFov + Math.min(11.0, shutoFovV * 0.205) + boostFovBonus,
        baseModeFov,
        baseModeFov + 13.0
      );
      if (Math.abs(camera.fov - targetArcadeFov) > 0.03) {
        camera.fov = THREE.MathUtils.lerp(
          camera.fov,
          targetArcadeFov,
          isScreenshotMode ? 1.0 : 1.0 - Math.exp(-dt * 3.1)
        );
        camera.updateProjectionMatrix();
      }

      // Verbatim SHUTO flat level horizon (zero exaggerated camera bank roll!)
      camBankRollSmooth = 0.0;
      _camBlendedUp
        .set(0, 0.88, 0)
        .addScaledVector(st.normal, 0.12)
        .normalize();
      camCurrentUp.copy(_camBlendedUp);

      // Direct Car-Local Lock (ZERO world-space v/k rubber-band lag!):
      camCurrentPos.copy(_camDesiredPos);
      camCurrentLookAt.copy(_camDesiredLook);

      // Hard Car-Exclusion Sphere: guarantee camera never clips into the car while allowing smooth apex tuck-in
      _camBehindDelta.subVectors(camCurrentPos, st.position);
      const distToCar = _camBehindDelta.length();
      const minCamCarDist = isHighFarCam ? 0.0115 : 0.0082;
      if (distToCar < minCamCarDist) {
        if (distToCar > 1e-5) {
          _camBehindDelta.divideScalar(distToCar);
        } else {
          _camBehindDelta.copy(camForward).multiplyScalar(-1).addScaledVector(st.normal, 0.45).normalize();
        }
        camCurrentPos.copy(st.position).addScaledVector(_camBehindDelta, minCamCarDist);
      }

      camera.up.copy(camCurrentUp);
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
    } else if (activeCameraMode === 2) {
      // Low Hood/Bumper POV Cam (48° base FOV + dynamic speed FOV scaling, positioned at the front hood/bumper):
      const maxRefSpeed = 0.184 * (st.topSpeedMultiplier || 1.0);
      const speedNorm = THREE.MathUtils.clamp(Math.abs(st.speed) / maxRefSpeed, 0.0, 1.35);
      const hoodTrafficWarp =
        currentRaceMode === 'highway_rush'
          ? (st.trafficFovPulse || 0.0) * 1.65 +
            Math.min(1.6, Math.max(0, (st.nearMissStreak || 0) - 1) * 0.18)
          : 0.0;
      const targetHoodFov = THREE.MathUtils.clamp(
        48.0 + Math.pow(speedNorm, 1.12) * 5.2 + hoodTrafficWarp,
        47.0,
        58.5
      );
      if (Math.abs(camera.fov - targetHoodFov) > 0.03) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetHoodFov, 1.0 - Math.exp(-dt * 6.5));
        camera.updateProjectionMatrix();
      }
      const hoodWeaveTarget = THREE.MathUtils.clamp(-(st.steerSmooth || 0.0) * 0.00055, -0.0006, 0.0006);
      camTurnLagLat = THREE.MathUtils.lerp(
        camTurnLagLat,
        hoodWeaveTarget,
        isScreenshotMode ? 1.0 : 1.0 - Math.exp(-dt * 8.5)
      );
      _camDesiredPos
        .copy(st.position)
        .addScaledVector(camForward, 0.0022)
        .addScaledVector(st.right, camTurnLagLat)
        .addScaledVector(st.normal, 0.0034 + st.hopHeight * 0.38);
      if (shakeRight !== 0.0 || shakeUp !== 0.0) {
        _camDesiredPos
          .addScaledVector(st.right, shakeRight)
          .addScaledVector(st.normal, shakeUp);
      }
      _camDesiredLook
        .copy(st.position)
        .addScaledVector(camForward, 0.032)
        .addScaledVector(st.normal, 0.0026);

      const smoothVisor = isScreenshotMode ? 1.0 : 1.0 - Math.exp(-dt * 24.0);
      camCurrentUp.lerp(st.normal, smoothVisor).normalize();

      camCurrentPos.copy(_camDesiredPos);
      camCurrentLookAt.copy(_camDesiredLook);

      camera.up.copy(camCurrentUp);
      camera.position.copy(_camDesiredPos);
      camera.lookAt(_camDesiredLook);
    } else if (activeCameraMode === 9) {
      // Mode 9: Smooth Keyboard Helicopter Cam — Spins smoothly in obstacle-free airspace
      // over the Logitech G915 Keyboard (Z in [+0.18m, +0.33m], X in [-0.295m, +0.055m], Y ~ 0.235m),
      // 100% clear of the LG Monitor Screen (Z < -0.16m) and Microphone Stand (Z < -0.045m)!
      const heliAngle = elapsedTime * 0.36;
      const kbCenterX = -0.12;
      const kbCenterZ = 0.255;
      const radiusX = 0.175;
      const radiusZ = 0.075;
      _camDesiredPos.set(
        kbCenterX + Math.cos(heliAngle) * radiusX,
        0.235 + Math.sin(heliAngle * 2.0) * 0.012,
        kbCenterZ + Math.sin(heliAngle) * radiusZ
      );
      // Smoothly frame the keyboard, central coaster track, and moving kart without pitching into the numpad
      _camDesiredLook.set(
        THREE.MathUtils.lerp(-0.02, st.position.x, 0.34),
        THREE.MathUtils.lerp(0.075, st.position.y + 0.012, 0.34),
        THREE.MathUtils.lerp(-0.055, st.position.z, 0.34)
      );
      const smoothPos = isScreenshotMode ? 1.0 : 1.0 - Math.exp(-dt * 6.0);
      const smoothLook = isScreenshotMode ? 1.0 : 1.0 - Math.exp(-dt * 7.5);
      camCurrentPos.lerp(_camDesiredPos, smoothPos);
      camCurrentLookAt.lerp(_camDesiredLook, smoothLook);
      camera.up.set(0, 1, 0);
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
    }
  }

  // -------------------------------------------------------------------------
  // 6. HUD TELEMETRY BINDINGS, TWEAKER CONTROLS & 2D SPLINE RADAR
  // -------------------------------------------------------------------------

  // Autopilot & Audio buttons
  const btnAutopilot = document.getElementById('btn-toggle-autopilot');
  const txtAutopilot = document.getElementById('autopilot-btn-text');
  const elDriveMode = document.getElementById('hud-drive-mode');

  function syncAutopilotUI(isAuto) {
    if (btnAutopilot) btnAutopilot.classList.toggle('autopilot-active', isAuto);
    if (txtAutopilot) {
      txtAutopilot.textContent = isAuto ? 'AI Coaster Cruise: ON' : 'Manual WASD Racing';
    }
    if (elDriveMode) {
      elDriveMode.textContent = isAuto
        ? 'COASTER AUTOPILOT'
        : 'MANUAL DRIVE — PRESS W / UP TO ACCELERATE';
      elDriveMode.classList.toggle('manual', !isAuto);
    }
  }

  physics.onModeChange(syncAutopilotUI);
  syncAutopilotUI(physics.state.autopilot);
  if (btnAutopilot) {
    btnAutopilot.addEventListener('click', () => {
      physics.setAutopilot(!physics.state.autopilot);
    });
  }

  const btnAudio = document.getElementById('btn-toggle-audio');
  const txtAudio = document.getElementById('audio-btn-text');
  const chkEngineAudio = document.getElementById('chk-engine-audio');
  const btnMuteSound = document.getElementById('btn-mute-sound');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const iconSoundOff = document.getElementById('icon-sound-off');
  function updateAudioButtonUI(on) {
    const enabled = Boolean(on);
    if (btnAudio) btnAudio.classList.toggle('autopilot-active', enabled);
    if (txtAudio)
      txtAudio.textContent = enabled ? 'Engine Audio: ON' : 'Engine Audio: OFF';
    if (chkEngineAudio) chkEngineAudio.checked = enabled;
    if (btnMuteSound) {
      btnMuteSound.classList.toggle('is-muted', !enabled);
      btnMuteSound.setAttribute('aria-pressed', enabled ? 'false' : 'true');
      btnMuteSound.title = enabled ? 'Mute Sound' : 'Unmute Sound';
    }
    if (iconSoundOn) iconSoundOn.classList.toggle('hidden', !enabled);
    if (iconSoundOff) iconSoundOff.classList.toggle('hidden', enabled);
  }
  if (btnAudio) {
    btnAudio.addEventListener('click', () => {
      const on = audioSynth.toggle();
      updateAudioButtonUI(on);
    });
  }
  if (btnMuteSound) {
    btnMuteSound.addEventListener('click', (e) => {
      e.stopPropagation();
      const on = audioSynth.toggle();
      updateAudioButtonUI(on);
      btnMuteSound.blur();
    });
  }
  if (chkEngineAudio) {
    chkEngineAudio.addEventListener('change', (e) => {
      const on = audioSynth.setEnabled(e.target.checked);
      updateAudioButtonUI(on);
    });
  }

  // Sector Teleport Buttons (①-⑥)
  document.querySelectorAll('.tp-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = Number(btn.dataset.sector);
      physics.teleportToSector(sec);
    });
  });

  // Collapsible Top-Right Settings Popover (Toggled with Escape key)
  const btnSettingsCog = document.getElementById('btn-settings-cog');
  const settingsPopover = document.getElementById('settings-popover');
  if (settingsPopover) {
    if (btnSettingsCog) {
      btnSettingsCog.addEventListener('click', (e) => {
        e.stopPropagation();
        const isHidden = settingsPopover.classList.toggle('hidden');
        btnSettingsCog.classList.toggle('active', !isHidden);
      });
    }

    window.addEventListener('pointerdown', (e) => {
      if (
        !settingsPopover.classList.contains('hidden') &&
        !settingsPopover.contains(e.target) &&
        (!btnSettingsCog || !btnSettingsCog.contains(e.target))
      ) {
        settingsPopover.classList.add('hidden');
        if (btnSettingsCog) btnSettingsCog.classList.remove('active');
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        const isHidden = settingsPopover.classList.toggle('hidden');
        if (btnSettingsCog) btnSettingsCog.classList.toggle('active', !isHidden);
      }
    });
  }

  // Tweaker Sliders
  const sliderSun = document.getElementById('slider-sunbeams');
  const valSun = document.getElementById('val-sunbeams');
  if (sliderSun) {
    sliderSun.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      settings.sunIntensity = v;
      settings.sunbeamIntensity = v;
      scene.environmentIntensity = 0.46 + 0.45 * v;
      settings.toneMappingExposure = 0.68 + 0.08 * settings.lampIntensity + 0.14 * v;
      renderer.toneMappingExposure = settings.toneMappingExposure;
      if (valSun) valSun.textContent = `${v.toFixed(2)}x`;
    });
  }

  const sliderLamp = document.getElementById('slider-lamplight');
  const valLamp = document.getElementById('val-lamplight');
  if (sliderLamp) {
    sliderLamp.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      settings.lampIntensity = v;
      settings.toneMappingExposure = 0.68 + 0.08 * v + 0.14 * settings.sunIntensity;
      renderer.toneMappingExposure = settings.toneMappingExposure;
      if (valLamp) valLamp.textContent = `${v.toFixed(2)}x`;
    });
  }

  const sliderTrackGlow = document.getElementById('slider-trackglow');
  const valTrackGlow = document.getElementById('val-trackglow');
  if (sliderTrackGlow) {
    sliderTrackGlow.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      settings.trackGlowIntensity = v;
      if (valTrackGlow) valTrackGlow.textContent = `${v.toFixed(2)}x`;
    });
  }

  const sliderMic = document.getElementById('slider-micglow');
  const valMic = document.getElementById('val-micglow');
  if (sliderMic) {
    sliderMic.addEventListener('input', (e) => {
      settings.micGlowIntensity = parseFloat(e.target.value);
      if (valMic) valMic.textContent = `${settings.micGlowIntensity.toFixed(2)}x`;
    });
  }

  const sliderBloom = document.getElementById('slider-bloom');
  const valBloom = document.getElementById('val-bloom');
  if (sliderBloom) {
    sliderBloom.addEventListener('input', (e) => {
      settings.bloomStrength = parseFloat(e.target.value);
      postPassState.bloomStrength = settings.bloomStrength;
      if (bloomPass) bloomPass.strength = settings.bloomStrength;
      if (valBloom) valBloom.textContent = settings.bloomStrength.toFixed(2);
    });
  }

  const sliderFireLight = document.getElementById('slider-firelight');
  const valFireLight = document.getElementById('val-firelight');
  if (sliderFireLight) {
    sliderFireLight.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      if (microKart && typeof microKart.setFireLightMultiplier === 'function') {
        microKart.setFireLightMultiplier(v, true);
      }
      if (valFireLight) valFireLight.textContent = `${v.toFixed(2)}x`;
    });
  }

  const sliderDof = document.getElementById('slider-dof');
  const valDof = document.getElementById('val-dof');
  if (sliderDof) {
    sliderDof.addEventListener('input', (e) => {
      settings.dofStrength = parseFloat(e.target.value);
      if (valDof) valDof.textContent = `${settings.dofStrength.toFixed(2)}x`;
      postPassState.bokehEnabled = settings.dofStrength > 0.01;
      if (bokehPass) bokehPass.enabled = postPassState.bokehEnabled;
    });
  }

  const sliderSpeed = document.getElementById('slider-topspeed');
  const valSpeed = document.getElementById('val-topspeed');
  if (sliderSpeed) {
    sliderSpeed.addEventListener('input', (e) => {
      physics.state.topSpeedMultiplier = parseFloat(e.target.value);
      if (valSpeed) valSpeed.textContent = `${physics.state.topSpeedMultiplier.toFixed(2)}x`;
    });
  }

  const chkDust = document.getElementById('chk-dust-motes');
  if (chkDust) {
    chkDust.addEventListener('change', (e) => {
      settings.showDustMotes = e.target.checked;
    });
  }

  const chkDroneKartScale = document.getElementById('chk-drone-kart-scale');
  const chkPanoKart100 = document.getElementById('chk-pano-kart-100');
  if (chkDroneKartScale) {
    chkDroneKartScale.addEventListener('change', (e) => {
      settings.droneKartScale = e.target.checked;
      if (settings.droneKartScale) {
        settings.panoKart100 = false;
        if (chkPanoKart100) chkPanoKart100.checked = false;
      }
      syncKartScaleForCamera(activeCameraMode);
    });
  }
  if (chkPanoKart100) {
    chkPanoKart100.addEventListener('change', (e) => {
      settings.panoKart100 = e.target.checked;
      if (settings.panoKart100) {
        settings.droneKartScale = false;
        if (chkDroneKartScale) chkDroneKartScale.checked = false;
      }
      syncKartScaleForCamera(activeCameraMode);
    });
  }

  const chkHideLogo = document.getElementById('chk-hide-logo');
  const elBrandLogo = document.getElementById('hud-brand-logo');
  if (chkHideLogo && elBrandLogo) {
    if (urlParams.get('hidelogo') === '1') {
      chkHideLogo.checked = true;
      elBrandLogo.classList.add('hidden');
    }
    chkHideLogo.addEventListener('change', (e) => {
      elBrandLogo.classList.toggle('hidden', e.target.checked);
    });
  }

  const chkDofNearest = document.getElementById('chk-dof-nearest');
  settings.dofFocusNearest = urlParams.get('doffocus') === 'nearest';
  if (chkDofNearest) {
    chkDofNearest.checked = settings.dofFocusNearest;
    chkDofNearest.addEventListener('change', (e) => {
      settings.dofFocusNearest = e.target.checked;
    });
  }

  const btnReloadGlb = document.getElementById('btn-reload-glb');
  if (btnReloadGlb) {
    btnReloadGlb.addEventListener('click', () => {
      loadedGlbStatus.desk = false;
      loadedGlbStatus.track = false;
      loadedGlbStatus.kart = false;
      loadedGlbStatus.room = false;
      checkAndLoadGlbModels();
    });
  }

  // Initialize Sleek Angled 18-Segment Speedometer Bar (6 left-riser ticks + 12 upper-bar ticks)
  const ticksGroup = document.getElementById('speedo-ticks-group');
  const speedoCasing = document.getElementById('speedo-bar-casing');
  const speedoSegEls = [];
  const SPEEDO_SEG_COLORS = [
    '#ffffff',
    '#ffffff',
    '#ffffff',
    '#ffffff',
    '#ffffff',
    '#f6feff',
    '#e8fcff',
    '#d4f9ff',
    '#bcf5ff',
    '#a0f1ff',
    '#82ecff',
    '#62e7ff',
    '#44e3ff',
    '#28dfff',
    '#12dcff',
    '#00d9ff',
    '#00e4ff',
    '#00f0ff',
  ];

  if (ticksGroup) {
    // Outer knee vertex K = (66, 36)
    const kx = 66.0;
    const ky = 36.0;
    // Left riser unit step (6 steps from bottom-left up-right to knee K)
    const ux = 7.2;
    const uy = -10.8;
    // Upper bar unit step (12 steps from knee K up-right across above speed digits & KM/H)
    const vx = 16.4;
    const vy = -2.25;
    // Shared inward thickness offset vector at the knee so riser and top bar meet at an exact miter edge
    const wx = 10.5;
    const wy = 11.2;

    if (speedoCasing) {
      const c0x = kx - 6.28 * ux - 2.4;
      const c0y = ky - 6.28 * uy + 2.2;
      const c1x = kx - 1.6;
      const c1y = ky - 2.8;
      const c2x = kx + 12.22 * vx + 2.8;
      const c2y = ky + 12.22 * vy - 2.6;
      const c3x = kx + 12.22 * vx + wx + 3.2;
      const c3y = ky + 12.22 * vy + wy + 2.2;
      const c4x = kx + wx + 2.0;
      const c4y = ky + wy + 2.4;
      const c5x = kx - 6.28 * ux + wx + 0.4;
      const c5y = ky - 6.28 * uy + wy + 2.8;
      speedoCasing.setAttribute(
        'points',
        `${c0x.toFixed(1)},${c0y.toFixed(1)} ${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${c3x.toFixed(1)},${c3y.toFixed(1)} ${c4x.toFixed(1)},${c4y.toFixed(1)} ${c5x.toFixed(1)},${c5y.toFixed(1)}`
      );
    }

    let svgMarkup = '';
    const pad = 0.13;
    // 6 segments along the left diagonal riser (s = 0..5)
    for (let s = 0; s < 6; s++) {
      const s0 = s + pad;
      const s1 = s + 1.0 - pad;
      const p0x = kx - (6.0 - s0) * ux;
      const p0y = ky - (6.0 - s0) * uy;
      const p1x = kx - (6.0 - s1) * ux;
      const p1y = ky - (6.0 - s1) * uy;
      const q1x = p1x + wx;
      const q1y = p1y + wy;
      const q0x = p0x + wx;
      const q0y = p0y + wy;
      svgMarkup += `<polygon id="speedo-seg-${s}" class="speedo-seg" points="${p0x.toFixed(2)},${p0y.toFixed(2)} ${p1x.toFixed(2)},${p1y.toFixed(2)} ${q1x.toFixed(2)},${q1y.toFixed(2)} ${q0x.toFixed(2)},${q0y.toFixed(2)}" />`;
    }
    // 12 segments along the upper bar (t = 0..11, seg index 6..17)
    for (let t = 0; t < 12; t++) {
      const idx = 6 + t;
      const t0 = t + pad;
      const t1 = t + 1.0 - pad;
      const p0x = kx + t0 * vx;
      const p0y = ky + t0 * vy;
      const p1x = kx + t1 * vx;
      const p1y = ky + t1 * vy;
      const q1x = p1x + wx;
      const q1y = p1y + wy;
      const q0x = p0x + wx;
      const q0y = p0y + wy;
      svgMarkup += `<polygon id="speedo-seg-${idx}" class="speedo-seg" points="${p0x.toFixed(2)},${p0y.toFixed(2)} ${p1x.toFixed(2)},${p1y.toFixed(2)} ${q1x.toFixed(2)},${q1y.toFixed(2)} ${q0x.toFixed(2)},${q0y.toFixed(2)}" />`;
    }
    ticksGroup.innerHTML = svgMarkup;
    for (let i = 0; i < 18; i++) {
      speedoSegEls.push(document.getElementById(`speedo-seg-${i}`));
    }
  }

  // 2x Retina 3D Isometric-Tilted Track Minimap Renderer (Bottom-Left Racetrack
  // & Cyan Glowing Dot) Uses a tall 3D oblique projection:
  //   X2d = x - y * 0.08 + z * 0.04
  //   Y2d = z * 1.05 - y * 1.58
  // Exaggerating vertical elevation y by 1.58x (paired with z * 1.05 so each
  // loop stays wide open) expands vertical spiral height to fill the 600x390
  // canvas so the BoYata climb, Cat Helix, and multi-coil Lamp Corkscrew read
  // immediately as tall 3D rollercoaster spirals rather than a flat map.
  let radarBgCanvas = document.createElement('canvas');
  radarBgCanvas.width = 600;
  radarBgCanvas.height = 390;

  const projMinimapRawX = (x, y, z) => x - y * 0.36 + z * 0.08;
  const projMinimapRawY = (_x, y, z) => z * 1.08 - y * 1.48;
  let mapMinimapX = (x, _y, _z) => x;
  let mapMinimapY = (_x, _y, z) => z;

  function rebuildMinimapForSpline(activeSplineData) {
    const bgCtx = radarBgCanvas.getContext('2d');
    const w = radarBgCanvas.width;
    const h = radarBgCanvas.height;
    bgCtx.clearRect(0, 0, w, h);

    const pts = activeSplineData.samples;
    const nPts = pts.length;
    let minPX = Infinity;
    let maxPX = -Infinity;
    let minPY = Infinity;
    let maxPY = -Infinity;
    for (let i = 0; i < nPts; i++) {
      const pos = pts[i].position;
      const px = projMinimapRawX(pos[0], pos[1], pos[2]);
      const py = projMinimapRawY(pos[0], pos[1], pos[2]);
      if (px < minPX) minPX = px;
      if (px > maxPX) maxPX = px;
      if (py < minPY) minPY = py;
      if (py > maxPY) maxPY = py;
    }
    const padX = 44;
    const padY = 38;
    const spanX = Math.max(1e-4, maxPX - minPX);
    const spanY = Math.max(1e-4, maxPY - minPY);
    const scale = Math.min((w - padX * 2) / spanX, (h - padY * 2) / spanY);
    const offsetX = (w - spanX * scale) * 0.5 - minPX * scale;
    const offsetY = (h - spanY * scale) * 0.5 - minPY * scale;

    mapMinimapX = (x, y, z) => projMinimapRawX(x, y, z) * scale + offsetX;
    mapMinimapY = (x, y, z) => projMinimapRawY(x, y, z) * scale + offsetY;

    const p2d = new Array(nPts);
    for (let i = 0; i < nPts; i++) {
      const pos = pts[i].position;
      p2d[i] = {
        x: mapMinimapX(pos[0], pos[1], pos[2]),
        y: mapMinimapY(pos[0], pos[1], pos[2]),
        elev: pos[1],
      };
    }

    const traceSmoothClosedPath = (ctx, arr, yOffsetPx = 0.0) => {
      ctx.beginPath();
      const mid0x = (arr[nPts - 1].x + arr[0].x) * 0.5;
      const mid0y = (arr[nPts - 1].y + arr[0].y) * 0.5 + yOffsetPx;
      ctx.moveTo(mid0x, mid0y);
      for (let i = 0; i < nPts; i++) {
        const curr = arr[i];
        const next = arr[(i + 1) % nPts];
        const midX = (curr.x + next.x) * 0.5;
        const midY = (curr.y + next.y) * 0.5 + yOffsetPx;
        ctx.quadraticCurveTo(curr.x, curr.y + yOffsetPx, midX, midY);
      }
      ctx.closePath();
    };

    bgCtx.lineJoin = 'round';
    bgCtx.lineCap = 'round';

    bgCtx.save();
    bgCtx.shadowColor = 'rgba(0, 0, 0, 0.90)';
    bgCtx.shadowBlur = 20;
    bgCtx.shadowOffsetX = 0;
    bgCtx.shadowOffsetY = 9;
    bgCtx.strokeStyle = 'rgba(0, 0, 0, 0.68)';
    bgCtx.lineWidth = 17.5;
    traceSmoothClosedPath(bgCtx, p2d, 2.5);
    bgCtx.stroke();
    bgCtx.restore();

    bgCtx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
    bgCtx.lineWidth = 19.0;
    traceSmoothClosedPath(bgCtx, p2d, 2.2);
    bgCtx.stroke();

    bgCtx.strokeStyle = '#52637a';
    bgCtx.lineWidth = 12.2;
    traceSmoothClosedPath(bgCtx, p2d, 4.0);
    bgCtx.stroke();

    bgCtx.strokeStyle = '#cdd8e8';
    bgCtx.lineWidth = 12.0;
    traceSmoothClosedPath(bgCtx, p2d, 0.0);
    bgCtx.stroke();
  }
  rebuildMinimapForSpline(splineData);

  function drawMinimapRadar(st) {
    const radarCanvas = document.getElementById('minimap-canvas');
    if (!radarCanvas) return;
    const radarCtx = radarCanvas.getContext('2d');
    if (!radarCtx) return;
    const w = radarCanvas.width;
    const h = radarCanvas.height;
    radarCtx.clearRect(0, 0, w, h);
    if (radarBgCanvas) {
      radarCtx.drawImage(radarBgCanvas, 0, 0, w, h);
    }

    const kx = mapMinimapX(st.position.x, st.position.y, st.position.z);
    const ky = mapMinimapY(st.position.x, st.position.y, st.position.z);

    radarCtx.save();
    const haloGrad = radarCtx.createRadialGradient(kx, ky, 3.0, kx, ky, 26.0);
    haloGrad.addColorStop(0.0, 'rgba(0, 240, 255, 0.90)');
    haloGrad.addColorStop(0.45, 'rgba(0, 224, 255, 0.44)');
    haloGrad.addColorStop(1.0, 'rgba(0, 210, 255, 0.0)');
    radarCtx.fillStyle = haloGrad;
    radarCtx.beginPath();
    radarCtx.arc(kx, ky, 26.0, 0, Math.PI * 2);
    radarCtx.fill();

    radarCtx.fillStyle = 'rgba(0, 12, 22, 0.55)';
    radarCtx.beginPath();
    radarCtx.arc(kx, ky, 12.2, 0, Math.PI * 2);
    radarCtx.fill();

    radarCtx.fillStyle = '#00e8ff';
    radarCtx.beginPath();
    radarCtx.arc(kx, ky, 10.2, 0, Math.PI * 2);
    radarCtx.fill();

    radarCtx.fillStyle = '#dcfdff';
    radarCtx.beginPath();
    radarCtx.arc(kx, ky, 4.8, 0, Math.PI * 2);
    radarCtx.fill();
    radarCtx.restore();
  }

  // Cache HUD DOM elements
  const elScaleSpeed = document.getElementById('hud-scale-speed');
  const elLapCurr = document.getElementById('hud-lap-curr');
  const elLapTimer = document.getElementById('hud-lap-timer');
  const elLapSplit = document.getElementById('hud-lap-split');
  const lapDigitEls = [
    document.getElementById('lap-d0'),
    document.getElementById('lap-d1'),
    document.getElementById('lap-d2'),
    document.getElementById('lap-d3'),
    document.getElementById('lap-d4'),
    document.getElementById('lap-d5'),
  ];
  const elF1Countdown = document.getElementById('hud-f1-countdown');
  const elFinishOverlay = document.getElementById('hud-finish-overlay');
  const elFinishTime = document.getElementById('hud-finish-time');
  const elFinishSub = document.getElementById('hud-finish-sub');
  const elVisorInline = document.getElementById('visor-telem-inline');

  function formatLapTimerMMSSCC(seconds) {
    const totalCentis = Math.max(0, Math.floor((seconds || 0) * 100));
    const mins = Math.floor(totalCentis / 6000);
    const secs = Math.floor((totalCentis % 6000) / 100);
    const centis = totalCentis % 100;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }

  let lapSplitTimeout = null;
  let finishOverlayShown = false;

  function hideLapSplit() {
    if (lapSplitTimeout) {
      clearTimeout(lapSplitTimeout);
      lapSplitTimeout = null;
    }
    if (elLapSplit) {
      elLapSplit.classList.add('hidden');
    }
  }

  function showLapSplit(completedLapNum, lapTime) {
    if (!elLapSplit) return;
    if (lapSplitTimeout) {
      clearTimeout(lapSplitTimeout);
    }
    elLapSplit.textContent = `LAP ${completedLapNum}  ${formatLapTimerMMSSCC(lapTime)}`;
    elLapSplit.classList.remove('hidden');
    lapSplitTimeout = setTimeout(() => {
      elLapSplit.classList.add('hidden');
      lapSplitTimeout = null;
    }, 2400);
  }

  function hideFinishOverlay() {
    finishOverlayShown = false;
    if (elFinishOverlay) {
      elFinishOverlay.classList.add('hidden');
    }
    if (typeof syncMobileTouchControlsVisibility === 'function') {
      syncMobileTouchControlsVisibility();
    }
  }

  function showFinishOverlay(totalTime, bestLap, playAudio = true) {
    hideLapSplit();
    if (elFinishTime) {
      elFinishTime.textContent = formatLapTimerMMSSCC(totalTime);
    }
    if (elFinishSub) {
      const bestVal = bestLap != null ? bestLap : (totalTime || 0) / 3;
      elFinishSub.textContent = `BEST LAP ${formatLapTimerMMSSCC(bestVal)}`;
    }
    if (elFinishOverlay) {
      elFinishOverlay.classList.remove('hidden');
    }
    if (typeof syncMobileTouchControlsVisibility === 'function') {
      syncMobileTouchControlsVisibility();
    }
    if (playAudio && !finishOverlayShown) {
      if (audioSynth.playRaceFinishFanfare) {
        audioSynth.playRaceFinishFanfare();
      } else {
        audioSynth.playLapChime();
      }
    }
    finishOverlayShown = true;
  }

  function finalizeVictoryFinish() {
    const p = cinematicFinishState.payload;
    const totalVal = cinematicFinishState.finalTotal;
    const bestVal = cinematicFinishState.bestLap;
    const isTrafficCrash = Boolean(p?.trafficCrash);
    cancelCinematicFinish();

    if (isTrafficCrash) {
      // Keep car settled in its wrecked crash recoil pose behind the fading-in 2-icon stats card
      trafficCrashRecoilState.active = true;
      trafficCrashRecoilState.elapsed = trafficCrashRecoilState.duration;
      physics.state.crashFrozen = true;
      physics.state.speed = 0.0;
      physics.state.autopilot = false;
    } else {
      // Engage smooth AI highway cruise after crossing the finish line (Asphalt / NFS post-race rolling cruise)
      physics.state.raceFinished = false;
      physics.state.autopilot = true;
    }

    if (raceFinishListeners.size === 0 || isScreenshotMode) {
      showFinishOverlay(totalVal, bestVal, false);
    }
    if (p) {
      for (const cb of raceFinishListeners) {
        cb(p);
      }
    }
  }

  // Active Event Mode state & explicit Mode Hub isolation flags
  let currentRaceMode = 'circuit';
  let currentModeConfig = {
    modeId: 'circuit',
    hubCategory: 'rival_showdown',
    subMode: 'circuit',
    hasRivals: true,
    trafficMode: 'none',
    obstaclesEnabled: false,
    isEndless: false,
    timeOfDayOverride: null,
    weatherOverride: null,
  };
  const eliminationState = {
    timer: 20.0,
    remainingRacers: 6,
    triggeredFinish: false,
  };

  function normalizeRaceMode(modeId) {
    if (modeId === 'chaos_gauntlet') return 'highway_rush';
    if (
      modeId === 'elimination' ||
      modeId === 'drift' ||
      modeId === 'time_attack' ||
      modeId === 'highway_rush' ||
      modeId === 'circuit'
    ) {
      return modeId;
    }
    return 'circuit';
  }

  function buildModeConfigForEngine(modeId, overrides = null) {
    const norm = normalizeRaceMode(modeId);
    const isSoloMode = norm === 'time_attack' || norm === 'highway_rush';
    const defaultHub =
      norm === 'highway_rush' || norm === 'time_attack'
        ? 'highway_rush'
        : 'rival_showdown';
    const trafficMode =
      overrides?.trafficMode || (norm === 'highway_rush' ? 'one_way' : 'none');
    const isEndless = Boolean(overrides?.isEndless);
    // Phase 0: Completely disable all road obstacles across Rival Showdown and Highway Rush
    const obstaclesEnabled = false;
    const hasRivals =
      overrides?.hasRivals !== undefined ? Boolean(overrides.hasRivals) : !isSoloMode;
    const subMode =
      overrides?.subMode ||
      (norm === 'highway_rush'
        ? `${trafficMode}_${isEndless ? 'endless' : 'time_attack'}`
        : norm);
    return {
      modeId: norm,
      hubCategory:
        overrides?.hubCategory === 'highway_rush' || overrides?.hubCategory === 'rival_showdown'
          ? overrides.hubCategory
          : defaultHub,
      subMode,
      hasRivals,
      trafficMode,
      obstaclesEnabled,
      isEndless,
      timeOfDayOverride: overrides?.timeOfDayOverride || null,
      weatherOverride: overrides?.weatherOverride
        ? normalizePhase1Weather(overrides.weatherOverride)
        : null,
    };
  }

  function setActiveRaceMode(modeId, modeConfigOverrides = null) {
    currentRaceMode = normalizeRaceMode(modeId);
    currentModeConfig = buildModeConfigForEngine(currentRaceMode, modeConfigOverrides);
    if (rivalsController && rivalsController.setEnabled) {
      const needsRivals = Boolean(currentModeConfig.hasRivals);
      rivalsController.setEnabled(needsRivals);
      if (needsRivals && rivalsController.attachCosmoRivalModels) {
        // Lazy-load the 5 distinct rival models ONLY when entering a mode with rivals
        rivalsController
          .attachCosmoRivalModels({
            playerCarId: currentPlayerCarId,
            playerPaintHex: currentPlayerPaintHex,
          })
          .catch((err) => console.warn('[Rivals] Lazy model attach warning:', err));
      }
    }
    if (powerupManager && powerupManager.setRampsEnabled) {
      const allowStuntRamps = currentRaceMode !== 'highway_rush';
      powerupManager.setRampsEnabled(allowStuntRamps);
    }
    if (civilianTrafficManager && civilianTrafficManager.configureMode) {
      civilianTrafficManager.configureMode(currentModeConfig);
    }
    if (trackObstacleManager && trackObstacleManager.setEnabled) {
      trackObstacleManager.setEnabled(false);
    }
    return currentRaceMode;
  }

  function triggerFatalTrafficCrash(crashInfo = null) {
    if (physics.state.raceFinished) return;
    const st = physics.state;
    const totalTime = Math.max(0.1, st.totalRaceTime || st.currentLapTime || 0.1);
    const isFuelOut = Boolean(crashInfo?.trafficFuelOut);
    if (!isFuelOut) {
      camShakeTimer = Math.max(camShakeTimer, 1.05);
      camShakeIntensity = Math.max(camShakeIntensity, 2.05);
      st.shatteredGlassTimer = Math.max(st.shatteredGlassTimer || 0.0, 1.25);
      trafficCrashRecoilState.active = true;
      trafficCrashRecoilState.elapsed = 0.0;
      trafficCrashRecoilState.duration = 1.2;
      trafficCrashRecoilState.impactSide =
        crashInfo?.impactSide || (st.lateralOffset >= 0 ? -1 : 1);
      triggerHaptic([65, 25, 85]);
    } else {
      trafficCrashRecoilState.active = false;
      trafficCrashRecoilState.elapsed = 0.0;
      triggerHaptic(22);
    }
    const payload = {
      totalTime,
      bestLap: st.bestLapTime ?? totalTime,
      lapTimes: st.lapTimes ? st.lapTimes.slice() : [],
      finishRank: 4,
      driftScore: Math.round(st.driftScore || 0),
      eliminated: true,
      crashedOut: true,
      trafficCrash: true,
      trafficFuelOut: isFuelOut,
      crashReason: crashInfo?.reason || (isFuelOut ? 'OUT OF FUEL' : 'HIGH-SPEED CRASH'),
      nearMissCount: crashInfo?.nearMissCount ?? st.nearMissCount ?? 0,
      nearMissBonusCoins: crashInfo?.credits ?? st.nearMissBonusCoins ?? 0,
      trafficDistanceM: crashInfo?.distanceM ?? 0,
      trafficScore: crashInfo?.score ?? 0,
      trafficCredits: crashInfo?.credits ?? 50,
      trafficPreviousBestM: crashInfo?.previousBestM ?? 0,
      trafficLostCombo: crashInfo?.lostComboMultiplier ?? 0,
      trafficMaxCombo: crashInfo?.maxCombo ?? 0,
      trafficOncomingNearMissCount: crashInfo?.oncomingNearMissCount ?? 0,
      trafficKmGatesCrossed: crashInfo?.kmGatesCrossed ?? 0,
      trafficHeatTier: crashInfo?.heatTier ?? 1,
      trafficRetentionHook: crashInfo?.retentionHook ?? null,
      modeId: currentRaceMode,
      modeConfig: { ...currentModeConfig },
      rivalStandings: [],
      raceNitroCount: st.raceNitroCount || 0,
      raceShockwaveCount: st.raceShockwaveCount || 0,
      raceDriftMeters: Math.round(st.raceDriftMeters || 0),
      raceLongestDriftSec: Number((st.raceLongestDriftSec || 0).toFixed(2)),
      raceTopSpeedKmh: st.raceTopSpeedKmh || 0,
      raceHeavyWallImpacts: st.raceHeavyWallImpacts || 0,
      ...buildPhase4BTelemetryFields(st, 4, []),
    };
    triggerImmediateModeFinish(payload, false);
  }

  function triggerImmediateModeFinish(payload, playFanfare) {
    if (audioSynth.stopEngine) {
      audioSynth.stopEngine();
    }
    if (playFanfare) {
      if (audioSynth.playRaceFinishFanfare) {
        audioSynth.playRaceFinishFanfare();
      } else {
        audioSynth.playLapChime();
      }
    }
    const isTrafficCrash = Boolean(payload?.trafficCrash);
    physics.state.raceFinished = true;
    physics.state.raceClockActive = false;
    physics.state.finishTotalTime = payload.totalTime;

    if (isTrafficCrash) {
      // Immediately halt forward zombie cruising on high-speed Traffic crash
      physics.state.victoryCruise = false;
      physics.state.crashFrozen = true;
      physics.state.speed = 0.0;
      physics.state.lateralVel = 0.0;
      physics.state.boostActive = 0.0;
    } else {
      physics.state.victoryCruise = true;
      if (!payload.eliminated) {
        physics.state.boostActive = Math.max(physics.state.boostActive || 0.0, 2.5);
      }
    }

    if (isScreenshotMode) {
      if (raceFinishListeners.size === 0) {
        showFinishOverlay(payload.totalTime, payload.bestLap, false);
      }
      for (const cb of raceFinishListeners) {
        cb(payload);
      }
    } else {
      hideLapSplit();
      const isP1Victory = (payload.finishRank || 1) === 1 && !payload.eliminated;
      cinematicFinishState.active = true;
      cinematicFinishState.elapsed = 0.0;
      cinematicFinishState.duration = isTrafficCrash
        ? payload.trafficFuelOut
          ? 0.25
          : 1.2
        : payload.eliminated
          ? 1.35
          : isP1Victory
            ? 2.55
            : 1.75;
      cinematicFinishState.timeScale = isTrafficCrash ? (payload.trafficFuelOut ? 1.0 : 0.25) : 1.0;
      cinematicFinishState.sweepSide = physics.state.lateralOffset >= 0 ? -1 : 1;
      cinematicFinishState.finalTotal = payload.totalTime;
      cinematicFinishState.bestLap = payload.bestLap;
      cinematicFinishState.payload = payload;
      cinematicFinishState.fireworkWaveIndex = 0;
    }
  }

  let activeDuelRivalId = null;
  let holdingForPreRaceIntel = false;

  function buildPhase4BTelemetryFields(st, finalRank, rivalStandingsList) {
    const playerDist = st.totalDistanceTraveled || 0;
    let winnerName = null;
    let winnerTimeDeltaSec = 0;
    if (finalRank > 1 && Array.isArray(rivalStandingsList) && rivalStandingsList.length > 0) {
      let bestAheadRival = null;
      let bestDist = playerDist;
      for (let i = 0; i < rivalStandingsList.length; i++) {
        const r = rivalStandingsList[i];
        if (!r || r.eliminated) continue;
        const rDist = r.totalDistanceTraveled || 0;
        if (rDist > bestDist) {
          bestDist = rDist;
          bestAheadRival = r;
        }
      }
      if (!bestAheadRival) {
        bestAheadRival = [...rivalStandingsList]
          .filter((r) => r && !r.eliminated)
          .sort((a, b) => (a.rank || 99) - (b.rank || 99))[0] || null;
      }
      if (bestAheadRival) {
        winnerName = bestAheadRival.name || null;
        const distGapMeters = Math.max(0, (bestDist - playerDist) * 220.0);
        const playerSpeedMps = Math.max(28.0, Math.abs(st.speed || 0) * 240.0);
        winnerTimeDeltaSec = Number(
          Math.max(0.18, distGapMeters / playerSpeedMps).toFixed(2)
        );
      }
    }
    return {
      raceMissedNitroCount: st.raceMissedNitroCount || 0,
      raceCollectedNitroCount: st.raceCollectedNitroCount || 0,
      raceDryCatchRampCount: st.raceDryCatchRampCount || 0,
      raceDryZeroNitroCatchRamps: st.raceDryZeroNitroCatchRamps || 0,
      raceChasmFallCount: st.raceChasmFallCount || 0,
      raceGuardrailWreckCount: st.raceGuardrailWreckCount || 0,
      raceMaxWreckSpeedKmh: Math.round(st.raceMaxWreckSpeedKmh || 0),
      raceKnockdownCount: st.raceKnockdownCount || 0,
      raceKnockedDownRivalIds: Array.isArray(st.raceKnockedDownRivalIds)
        ? st.raceKnockedDownRivalIds.slice()
        : [],
      raceCloseDodgeCount: st.raceCloseDodgeCount || 0,
      raceObstacleHitCount: st.raceObstacleHitCount || 0,
      raceFirstObstacleHitLabel: st.raceFirstObstacleHitLabel || null,
      raceFirstObstacleHitSpeedKmh: st.raceFirstObstacleHitSpeedKmh || 0,
      raceBarrelTakedownCount: st.raceBarrelTakedownCount || 0,
      duelRivalId: activeDuelRivalId || null,
      winnerTimeDeltaSec,
      winnerName,
    };
  }

  physics.onLapComplete((lapTime, bestLap, completedLapNum, totalTime, isFinish) => {
    if (ghostManager && ghostManager.onLapComplete) {
      ghostManager.onLapComplete(lapTime);
    }
    if (isFinish && !currentModeConfig.isEndless) {
      const finalTotal =
        totalTime ?? physics.state.finishTotalTime ?? physics.state.totalRaceTime ?? lapTime;
      const rank =
        !currentModeConfig.hasRivals
          ? 1
          : rivalsController.getPlayerRank
            ? rivalsController.getPlayerRank(physics.state)
            : 1;
      const standingsSnapshot =
        !currentModeConfig.hasRivals || !rivalsController
          ? []
          : rivalsController.getRivalsData();
      const payload = {
        totalTime: finalTotal,
        bestLap: bestLap ?? lapTime,
        lapTimes: physics.state.lapTimes.slice(),
        finishRank: rank,
        driftScore: Math.round(physics.state.driftScore || 0),
        eliminated: false,
        nearMissCount: physics.state.nearMissCount || 0,
        nearMissBonusCoins: physics.state.nearMissBonusCoins || 0,
        modeId: currentRaceMode,
        modeConfig: { ...currentModeConfig },
        rivalStandings: standingsSnapshot,
        raceNitroCount: physics.state.raceNitroCount || 0,
        raceShockwaveCount: physics.state.raceShockwaveCount || 0,
        raceDriftMeters: Math.round(physics.state.raceDriftMeters || 0),
        raceLongestDriftSec: Number((physics.state.raceLongestDriftSec || 0).toFixed(2)),
        raceTopSpeedKmh: physics.state.raceTopSpeedKmh || 0,
        raceHeavyWallImpacts: physics.state.raceHeavyWallImpacts || 0,
        ...buildPhase4BTelemetryFields(physics.state, rank, standingsSnapshot),
      };
      triggerImmediateModeFinish(payload, true);
    } else {
      audioSynth.playLapChime();
      const lapNum = completedLapNum || Math.max(1, (physics.state.lapCount || 2) - 1);
      showLapSplit(lapNum, lapTime);
    }
  });

  physics.onModeChange((isAuto) => {
    syncAutopilotUI(isAuto);
    if (isAuto) {
      cancelCinematicFinish();
      hideFinishOverlay();
      hideLapSplit();
      cancelF1StartCountdown();
    }
  });

  // Crisp 3 - 2 - 1 - GO! Race Start Sequence State
  const f1CountdownState = {
    active: false,
    elapsed: 0.0,
    stepDuration: 0.62, // Punchy 3 - 2 - 1 - GO! cadence (0.62s per step)
    lastStepIndex: -1,
    goBannerTimer: 0.0, // Displays "GO!" for 0.65s while cars launch with boost
  };

  function cancelF1StartCountdown() {
    f1CountdownState.active = false;
    f1CountdownState.elapsed = 0.0;
    f1CountdownState.lastStepIndex = -1;
    f1CountdownState.goBannerTimer = 0.0;
    physics.state.countdownLocked = false;
    if (activeWorldMap && activeWorldMap.setF1StartLights) {
      activeWorldMap.setF1StartLights(0);
    }
    if (elF1Countdown) {
      elF1Countdown.classList.add('hidden');
    }
  }

  function startF1StartCountdown() {
    hideFinishOverlay();
    hideLapSplit();
    physics.setAutopilot(false);
    const btnAutoText = document.getElementById('autopilot-btn-text');
    if (btnAutoText) btnAutoText.textContent = 'Manual WASD Racing';
    physics.resetToStart();
    physics.state.speed = 0.0;
    physics.state.currentLapTime = 0.0;
    physics.state.totalRaceTime = 0.0;
    physics.state.countdownLocked = true;
    physics.state.raceClockActive = false;
    lastTelemetryEmitMs = 0;
    lastEmittedCountdownStep = -99;

    f1CountdownState.active = true;
    f1CountdownState.elapsed = 0.0;
    f1CountdownState.lastStepIndex = 1;
    f1CountdownState.goBannerTimer = 0.0;

    if (activeWorldMap && activeWorldMap.setF1StartLights) {
      activeWorldMap.setF1StartLights(1);
    }
    if (audioSynth.playF1CountdownBeep) {
      audioSynth.playF1CountdownBeep(false);
    }
    if (audioSynth.playGridEngineRoar) {
      audioSynth.playGridEngineRoar(false);
    }
    if (elF1Countdown) {
      elF1Countdown.textContent = '3';
      elF1Countdown.classList.remove('hidden');
    }
  }

  function stepF1StartCountdown(dt) {
    if (f1CountdownState.goBannerTimer > 0) {
      f1CountdownState.goBannerTimer = Math.max(0.0, f1CountdownState.goBannerTimer - dt);
      if (f1CountdownState.goBannerTimer <= 0.0) {
        if (activeWorldMap && activeWorldMap.setF1StartLights) {
          activeWorldMap.setF1StartLights(0);
        }
        if (elF1Countdown) {
          elF1Countdown.classList.add('hidden');
        }
      }
    }
    if (!f1CountdownState.active) return;
    f1CountdownState.elapsed += dt;
    const stepIdx = Math.floor(f1CountdownState.elapsed / f1CountdownState.stepDuration) + 1;

    if (stepIdx <= 3) {
      if (stepIdx !== f1CountdownState.lastStepIndex) {
        f1CountdownState.lastStepIndex = stepIdx;
        if (activeWorldMap && activeWorldMap.setF1StartLights) {
          activeWorldMap.setF1StartLights(stepIdx);
        }
        if (audioSynth.playF1CountdownBeep) {
          audioSynth.playF1CountdownBeep(false);
        }
        if (audioSynth.playGridEngineRoar) {
          audioSynth.playGridEngineRoar(false);
        }
        if (elF1Countdown) {
          elF1Countdown.textContent = String(4 - stepIdx);
          elF1Countdown.classList.remove('hidden');
        }
      }
    } else {
      f1CountdownState.active = false;
      f1CountdownState.lastStepIndex = -1;
      f1CountdownState.goBannerTimer = 0.65;
      if (activeWorldMap && activeWorldMap.setF1StartLights) {
        // Flash all 3 overhead start pods brilliant green on GO!
        activeWorldMap.setF1StartLights(-1);
      }
      if (audioSynth.playF1CountdownBeep) {
        audioSynth.playF1CountdownBeep(true);
      }
      if (elF1Countdown) {
        elF1Countdown.textContent = 'GO!';
        elF1Countdown.classList.remove('hidden');
      }
      physics.state.countdownLocked = false;
      physics.state.raceClockActive = true;
      if (physics.notifyLightsOut) {
        physics.notifyLightsOut();
      }
    }
  }

  // -------------------------------------------------------------------------
  // WELCOME DIALOG & START RACE BUTTON (SHOWN ON LAUNCH)
  // -------------------------------------------------------------------------
  const elWelcomeOverlay = document.getElementById('welcome-dialog-overlay');
  const btnWelcomeStart = document.getElementById('btn-welcome-start');
  const elWelcomeStartText = document.getElementById('welcome-start-text');
  const elWelcomeEnterKbd = document.getElementById('welcome-enter-kbd');
  const elWelcomeProgressFill = document.getElementById('welcome-btn-progress-fill');
  const btnFinishRaceAgain = document.getElementById('btn-finish-race-again');
  const btnFinishAutopilot = document.getElementById('btn-finish-autopilot');

  function focusWelcomeStartButton() {
    if (isScreenshotMode) return;
    if (elWelcomeOverlay && !elWelcomeOverlay.classList.contains('hidden') && btnWelcomeStart) {
      try {
        window.focus();
        btnWelcomeStart.focus({ preventScroll: true });
      } catch (_e) {
        // Ignore cross-origin focus restrictions
      }
    }
  }

  function updateWelcomeWarmupUI() {
    if (isScreenshotMode || !btnWelcomeStart) return;
    if (isCircuitReady) {
      btnWelcomeStart.classList.remove('is-warming-up', 'is-queued');
      if (elWelcomeProgressFill) elWelcomeProgressFill.style.width = '100%';
      if (elWelcomeStartText) elWelcomeStartText.textContent = 'START TIME TRIAL';
      if (elWelcomeEnterKbd) elWelcomeEnterKbd.textContent = 'ENTER ↵';
      focusWelcomeStartButton();
      return;
    }

    const weightedFraction =
      glbDownloadProgress.desk * 0.26 +
      glbDownloadProgress.track * 0.32 +
      glbDownloadProgress.room * 0.28 +
      glbDownloadProgress.kart * 0.06 +
      audioPreloadProgress * 0.08;
    const pct = Math.max(8, Math.min(99, Math.round(weightedFraction * 100)));

    btnWelcomeStart.classList.add('is-warming-up');
    btnWelcomeStart.classList.toggle('is-queued', pendingRaceStartAfterWarmup);
    if (elWelcomeProgressFill) {
      elWelcomeProgressFill.style.width = `${pct}%`;
    }
    if (elWelcomeStartText) {
      elWelcomeStartText.textContent = pendingRaceStartAfterWarmup
        ? 'STARTING TIME TRIAL...'
        : 'PREPARING CIRCUIT...';
    }
    if (elWelcomeEnterKbd) {
      elWelcomeEnterKbd.textContent = `${pct}%`;
    }
  }

  onCircuitWarmupProgressCallback = updateWelcomeWarmupUI;
  onCircuitReadyCallback = () => {
    updateWelcomeWarmupUI();
    if (pendingRaceStartAfterWarmup) {
      pendingRaceStartAfterWarmup = false;
      dismissWelcomeAndStartRace();
    }
  };
  updateWelcomeWarmupUI();
  focusWelcomeStartButton();

  // Ensure moving the cursor into the preview iframe while Welcome Dialog is open pulls keyboard
  // focus away from any parent toolbar button (e.g. Reload) so Enter always starts the race
  window.addEventListener(
    'pointermove',
    () => {
      if (
        elWelcomeOverlay &&
        !elWelcomeOverlay.classList.contains('hidden') &&
        document.activeElement !== btnWelcomeStart
      ) {
        focusWelcomeStartButton();
      }
    },
    { passive: true }
  );

  // Hide welcome dialog in headless screenshot mode unless ?welcome=1 is explicitly requested
  if (
    elWelcomeOverlay &&
    urlParams.get('screenshot') === '1' &&
    urlParams.get('welcome') !== '1'
  ) {
    elWelcomeOverlay.classList.add('hidden');
  }
  if (urlParams.get('finish') === '1') {
    if (elWelcomeOverlay) elWelcomeOverlay.classList.add('hidden');
    showFinishOverlay(51.42, 16.84, false);
  }

  const elMobileTouchControls = document.getElementById('mobile-touch-controls');
  const mobileControlButtons = elMobileTouchControls
    ? Array.from(elMobileTouchControls.querySelectorAll('.mobile-ctrl-btn'))
    : [];
  const activeTouchDirs = new Set();
  const activePointerDirs = new Map();

  function applyMobileTouchState() {
    const allDirs = ['left', 'right', 'forward', 'backward'];
    for (const dir of allDirs) {
      let isPressed = activeTouchDirs.has(dir);
      if (!isPressed) {
        for (const pDir of activePointerDirs.values()) {
          if (pDir === dir) {
            isPressed = true;
            break;
          }
        }
      }
      if (physics.setTouchKey) {
        physics.setTouchKey(dir, isPressed);
      }
    }
    for (const btn of mobileControlButtons) {
      const dir = btn.dataset.control;
      const isPressed = Boolean(dir && physics.keys[dir]);
      btn.classList.toggle('is-pressed', isPressed);
      btn.setAttribute('aria-pressed', isPressed ? 'true' : 'false');
    }
  }

  function releaseAllMobileTouchControls() {
    activeTouchDirs.clear();
    activePointerDirs.clear();
    if (physics.clearTouchKeys) {
      physics.clearTouchKeys();
    }
    for (const btn of mobileControlButtons) {
      btn.classList.remove('is-pressed');
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  function syncMobileTouchControlsVisibility() {
    if (!elMobileTouchControls) return;
    const isWelcomeOpen =
      elWelcomeOverlay && !elWelcomeOverlay.classList.contains('hidden');
    const isFinishOpen =
      elFinishOverlay && !elFinishOverlay.classList.contains('hidden');
    const shouldHide = Boolean(isWelcomeOpen || isFinishOpen);
    elMobileTouchControls.classList.toggle('hidden', shouldHide);
    if (shouldHide) {
      releaseAllMobileTouchControls();
    }
  }

  if (elMobileTouchControls && mobileControlButtons.length > 0) {
    const updateFromTouches = (e) => {
      if (e.cancelable) {
        e.preventDefault();
      }
      activeTouchDirs.clear();
      const touches = e.touches || [];
      for (let i = 0; i < touches.length; i++) {
        const t = touches[i];
        const hitEl = document.elementFromPoint(t.clientX, t.clientY);
        const btn = hitEl && hitEl.closest ? hitEl.closest('.mobile-ctrl-btn') : null;
        if (btn && btn.dataset.control) {
          activeTouchDirs.add(btn.dataset.control);
        }
      }
      applyMobileTouchState();
    };

    elMobileTouchControls.addEventListener('touchstart', updateFromTouches, {
      passive: false,
    });
    elMobileTouchControls.addEventListener('touchmove', updateFromTouches, {
      passive: false,
    });
    elMobileTouchControls.addEventListener('touchend', updateFromTouches, {
      passive: false,
    });
    elMobileTouchControls.addEventListener('touchcancel', updateFromTouches, {
      passive: false,
    });
    elMobileTouchControls.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    for (const btn of mobileControlButtons) {
      const dir = btn.dataset.control;
      if (!dir) continue;

      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return;
        e.preventDefault();
        e.stopPropagation();
        try {
          btn.setPointerCapture(e.pointerId);
        } catch (_err) {
          // Ignore pointer capture errors
        }
        activePointerDirs.set(e.pointerId, dir);
        applyMobileTouchState();
      });

      const releasePointer = (e) => {
        if (e.pointerType === 'touch') return;
        if (activePointerDirs.has(e.pointerId)) {
          activePointerDirs.delete(e.pointerId);
          applyMobileTouchState();
        }
      };

      btn.addEventListener('pointerup', releasePointer);
      btn.addEventListener('pointercancel', releasePointer);
      btn.addEventListener('lostpointercapture', releasePointer);
    }

    window.addEventListener('blur', releaseAllMobileTouchControls);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        releaseAllMobileTouchControls();
      }
    });
  }

  syncMobileTouchControlsVisibility();

  function showWelcomeDialog() {
    if (elWelcomeOverlay) {
      elWelcomeOverlay.classList.remove('hidden');
      focusWelcomeStartButton();
    }
    syncMobileTouchControlsVisibility();
  }

  function hideWelcomeDialog() {
    if (elWelcomeOverlay && !elWelcomeOverlay.classList.contains('hidden')) {
      elWelcomeOverlay.classList.add('hidden');
    }
    syncMobileTouchControlsVisibility();
  }

  if (elBrandLogo) {
    elBrandLogo.addEventListener('click', (e) => {
      e.stopPropagation();
      showWelcomeDialog();
    });
    elBrandLogo.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        showWelcomeDialog();
      }
    });
  }

  function snapChaseCameraToStartGrid() {
    const st = physics.state;
    camShakeTimer = 0.0;
    camShakeIntensity = 0.0;
    stuntCamState.active = false;
    stuntCamState.elapsed = 0.0;
    stuntCamState.cooldown = 0.0;
    knockdownCamState.active = false;
    knockdownCamState.elapsed = 0.0;
    knockdownCamState.cooldown = 0.0;
    knockdownCamState.targetRival = null;
    const isPortraitCam = camera.aspect < 0.95;
    chaseFollowDistSmooth = isPortraitCam ? 0.0134 : 0.0124;
    camLiftSmooth = 0.0046 + (isPortraitCam ? 0.00055 : 0.0);
    camCornerGForce = 0.0;
    camBankRollSmooth = 0.0;
    camTurnLagLat = 0.0;
    camTurnLagVel = 0.0;
    if (activeCameraMode === 1) {
      camera.fov = 55.0;
      camera.updateProjectionMatrix();
    }
    camForward.copy(st.tangent).normalize();
    camCurrentUp.set(0, 1, 0);
    camCurrentPos
      .copy(st.position)
      .addScaledVector(st.tangent, -chaseFollowDistSmooth)
      .addScaledVector(st.normal, camLiftSmooth);
    camCurrentLookAt
      .copy(st.position)
      .addScaledVector(st.tangent, 0.0185)
      .addScaledVector(st.normal, isPortraitCam ? 0.00110 : 0.00088);
    camera.up.copy(camCurrentUp);
    camera.position.copy(camCurrentPos);
    camera.lookAt(camCurrentLookAt);
  }

  function dismissWelcomeAndStartRace(modeIdOverride, options = {}) {
    const requestedDuelId =
      options && typeof options.duelRivalId === 'string' && options.duelRivalId.trim()
        ? options.duelRivalId.trim()
        : null;
    activeDuelRivalId = requestedDuelId;
    holdingForPreRaceIntel = Boolean(options && options.holdForPreRaceIntel);

    const incomingModeConfig = options && options.modeConfig ? options.modeConfig : null;
    if (modeIdOverride || incomingModeConfig) {
      setActiveRaceMode(modeIdOverride || currentRaceMode, incomingModeConfig);
    } else if (rivalsController && rivalsController.setEnabled) {
      rivalsController.setEnabled(Boolean(currentModeConfig.hasRivals));
    }
    if (activeDuelRivalId) {
      currentModeConfig.hasRivals = true;
      currentModeConfig.hubCategory = 'rival_showdown';
      currentModeConfig.isEndless = false;
      if (rivalsController && rivalsController.setEnabled) {
        rivalsController.setEnabled(true);
      }
    }
    if (
      (currentModeConfig.hasRivals || activeDuelRivalId) &&
      rivalsController &&
      rivalsController.attachCosmoRivalModels
    ) {
      rivalsController
        .attachCosmoRivalModels({
          playerCarId: currentPlayerCarId,
          playerPaintHex: currentPlayerPaintHex,
        })
        .catch(() => {});
    }
    if (currentModeConfig.timeOfDayOverride) {
      setActiveTimeOfDay(currentModeConfig.timeOfDayOverride);
    }
    if (currentModeConfig.weatherOverride) {
      setActiveWeather(currentModeConfig.weatherOverride);
    }
    syncPhase1Environment(true);
    ensureActiveWorldMapBuilt(true);
    if (audioSynth.preload) {
      audioSynth.preload().catch(() => {});
    }
    if (audioSynth.setEnabled && !audioSynth.isEnabled?.()) {
      const on = audioSynth.setEnabled(true, { userInitiated: false });
      updateAudioButtonUI(on);
    }
    if (audioSynth.setScreenContext) {
      audioSynth.setScreenContext('RACE');
    }
    isCircuitReady = true;
    pendingRaceStartAfterWarmup = false;
    cancelCinematicFinish();
    stuntCamState.active = false;
    stuntCamState.elapsed = 0.0;
    stuntCamState.cooldown = 0.0;
    knockdownCamState.active = false;
    knockdownCamState.elapsed = 0.0;
    knockdownCamState.cooldown = 0.0;
    knockdownCamState.targetRival = null;
    hideWelcomeDialog();
    hideFinishOverlay();
    hideLapSplit();
    eliminationState.timer = 20.0;
    eliminationState.remainingRacers = activeDuelRivalId
      ? 2
      : !currentModeConfig.hasRivals
        ? 1
        : 6;
    eliminationState.triggeredFinish = false;
    if (physics.setTotalLaps) {
      physics.setTotalLaps(
        currentModeConfig.isEndless ? 999 : activeDuelRivalId ? 2 : 3
      );
    }
    if (vfxManager) vfxManager.reset();
    if (powerupManager) powerupManager.reset();
    if (trackObstacleManager) {
      trackObstacleManager.setEnabled?.(Boolean(currentModeConfig.obstaclesEnabled));
      trackObstacleManager.reset();
    }
    if (civilianTrafficManager) {
      civilianTrafficManager.configureMode(currentModeConfig);
      civilianTrafficManager.setTimeOfDay(currentTimeOfDay, currentWeather);
      civilianTrafficManager.reset();
    }
    physics.state.crashFrozen = false;
    physics.state.fuelStallActive = false;
    physics.state.nearMissStreak = 0;
    physics.state.nearMissBonusCoins = 0;
    physics.state.nearMissLastBonus = 0;
    physics.state.trafficFovPulse = 0;
    physics.state.trafficBestCrossedFlash = 0;
    if (rivalsController) {
      rivalsController.reset({
        playerCarId: currentPlayerCarId,
        playerPaintHex: currentPlayerPaintHex,
        duelRivalId: activeDuelRivalId,
      });
    }
    if (ghostManager) ghostManager.resetRace();

    if (holdingForPreRaceIntel) {
      // Hold car silently on the start grid while the dismissible Pre-Race Intel Card is visible
      cancelF1StartCountdown();
      physics.setAutopilot(false);
      physics.resetToStart();
      physics.state.speed = 0.0;
      physics.state.currentLapTime = 0.0;
      physics.state.totalRaceTime = 0.0;
      physics.state.countdownLocked = true;
      physics.state.raceClockActive = false;
      lastTelemetryEmitMs = 0;
      lastEmittedCountdownStep = -99;
      snapChaseCameraToStartGrid();
      return;
    }

    startF1StartCountdown();
    if (activeWorldMap && activeWorldMap.update) {
      activeWorldMap.update(performance.now() * 0.001, physics.state.position, physics.state, audioSynth);
    }
    // Hard-snap chase camera & damping directly onto the start grid so it never interpolates across empty space
    snapChaseCameraToStartGrid();
  }

  if (btnWelcomeStart) {
    btnWelcomeStart.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissWelcomeAndStartRace();
      btnWelcomeStart.blur();
    });
    btnWelcomeStart.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        dismissWelcomeAndStartRace();
        btnWelcomeStart.blur();
      }
    });
  }

  if (btnFinishRaceAgain) {
    btnFinishRaceAgain.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissWelcomeAndStartRace();
      btnFinishRaceAgain.blur();
    });
  }

  if (btnFinishAutopilot) {
    btnFinishAutopilot.addEventListener('click', (e) => {
      e.stopPropagation();
      hideWelcomeDialog();
      hideFinishOverlay();
      hideLapSplit();
      cancelF1StartCountdown();
      physics.setAutopilot(true);
      btnFinishAutopilot.blur();
    });
  }

  camButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      hideWelcomeDialog();
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !e.target.readOnly) return;
    if (e.repeat) return;
    if (currentAppScreen !== 'RACE') return;
    if (e.code === 'KeyR') {
      cancelCinematicFinish();
      hideWelcomeDialog();
      hideFinishOverlay();
      hideLapSplit();
      cancelF1StartCountdown();
      if (vfxManager) vfxManager.reset();
    } else if (e.code === 'KeyP') {
      cancelCinematicFinish();
      hideWelcomeDialog();
      hideFinishOverlay();
      hideLapSplit();
      cancelF1StartCountdown();
      if (vfxManager) vfxManager.reset();
    } else if (e.code === 'KeyH' && currentRaceMode === 'highway_rush') {
      window.__theRaceEngine?.triggerHornFlash?.();
    }
  });

  let lastScaleKmh = -1;
  let lastActiveSegs = -1;
  let lastLapCurr = -1;
  let lastLapTimerStr = '';
  let lastVisorStr = '';

  function updateHUD(st) {
    if (!isScreenshotMode) return;
    if (activeCameraMode !== 1 && activeCameraMode !== 2) return;
    // 1:150 N-Scale Speed in km/h (calibrated so 0.204 m/s cruise = 75 km/h, 0.289 m/s boost = 106 km/h)
    const absSpeed = Math.abs(st.speed);
    const scaleKmh = Math.round(absSpeed * 102.35 * 3.6);

    if (elScaleSpeed && scaleKmh !== lastScaleKmh) {
      lastScaleKmh = scaleKmh;
      elScaleSpeed.textContent = String(scaleKmh);
    }

    // Light up 0..18 angled speed segments (white -> ice-cyan -> electric cyan)
    const activeSegs =
      scaleKmh <= 0 ? 0 : Math.min(18, Math.max(1, Math.round((scaleKmh / 104.0) * 18)));
    if (activeSegs !== lastActiveSegs && speedoSegEls.length === 18) {
      lastActiveSegs = activeSegs;
      for (let i = 0; i < 18; i++) {
        const segEl = speedoSegEls[i];
        if (!segEl) continue;
        if (i < activeSegs) {
          segEl.style.fill = SPEEDO_SEG_COLORS[i];
          if (i >= 10) {
            segEl.setAttribute('filter', 'url(#speedoCyanGlow)');
          } else {
            segEl.removeAttribute('filter');
          }
        } else {
          segEl.style.fill = 'rgba(255, 255, 255, 0.12)';
          segEl.removeAttribute('filter');
        }
      }
    }

    // Top-Right Lap Counter (LAP 1/3) & Continuous 3-Lap Total Timer (MM:SS.CC with rock-solid fixed-width digit spans)
    const isPAutoMode = Boolean(st.autopilot && !st.victoryCruise);
    const maxLapsNow = Math.max(1, st.totalLaps || (activeDuelRivalId ? 2 : 3));
    const lapDisplay = isPAutoMode ? 1 : Math.min(maxLapsNow, Math.max(1, st.lapCount || 1));
    if (elLapCurr && lapDisplay !== lastLapCurr) {
      lastLapCurr = lapDisplay;
      elLapCurr.textContent = String(lapDisplay);
    }
    if (elLapTimer) {
      const displayTime = isPAutoMode
        ? 0.0
        : st.raceFinished && st.finishTotalTime != null
          ? st.finishTotalTime
          : st.totalRaceTime !== undefined
            ? st.totalRaceTime
            : st.currentLapTime;
      const timerStr = formatLapTimerMMSSCC(displayTime);
      if (timerStr !== lastLapTimerStr) {
        lastLapTimerStr = timerStr;
        // timerStr format: "MM:SS.CC" -> indices [0, 1, 3, 4, 6, 7]
        const digitIndices = [0, 1, 3, 4, 6, 7];
        for (let d = 0; d < 6; d++) {
          const spanEl = lapDigitEls[d];
          const ch = timerStr[digitIndices[d]];
          if (spanEl && spanEl.textContent !== ch) {
            spanEl.textContent = ch;
          }
        }
        elLapTimer.setAttribute('aria-label', timerStr);
      }
    }

    if (elVisorInline && activeCameraMode === 2) {
      const visorStr = `${scaleKmh} KM/H | BANK ${st.bankDeg.toFixed(1)}° | ${st.downforceG.toFixed(2)}G`;
      if (visorStr !== lastVisorStr) {
        lastVisorStr = visorStr;
        elVisorInline.textContent = visorStr;
      }
    }

    drawMinimapRadar(st);
  }

  // -------------------------------------------------------------------------
  // URL QUERY PARAMETERS (?cam=1..4/6, ?sector=1..6, ?s=..., ?finish=1, ?dof=..., and ?screenshot=1)
  // -------------------------------------------------------------------------
  if (urlParams.has('sector')) {
    const requestedSector = parseInt(urlParams.get('sector'), 10);
    if (requestedSector >= 1 && requestedSector <= 6) {
      physics.teleportToSector(requestedSector);
    }
  }
  if (urlParams.has('s')) {
    const requestedS = parseFloat(urlParams.get('s'));
    if (!Number.isNaN(requestedS)) {
      physics.state.s = requestedS;
    }
  }
  if (urlParams.has('speed')) {
    const requestedSpeed = parseFloat(urlParams.get('speed'));
    if (!Number.isNaN(requestedSpeed)) {
      physics.state.speed = requestedSpeed;
    }
  }
  if (urlParams.get('boost') === '1') {
    physics.state.boostActive = 1.5;
  }
  if (urlParams.has('laptime')) {
    const requestedLapTime = parseFloat(urlParams.get('laptime'));
    if (!Number.isNaN(requestedLapTime)) {
      physics.state.currentLapTime = requestedLapTime;
      physics.state.totalRaceTime = requestedLapTime;
    }
  }
  if (urlParams.get('finish') === '1') {
    physics.state.raceFinished = true;
    physics.state.finishTotalTime = 64.28;
    physics.state.totalRaceTime = 64.28;
    physics.state.bestLapTime = 18.84;
    physics.state.lapCount = 3;
    showFinishOverlay(58.28, 18.84, false);
  }
  if (urlParams.has('f1step')) {
    const f1Step = parseInt(urlParams.get('f1step'), 10);
    if (f1Step >= 1 && f1Step <= 5) {
      startF1StartCountdown();
      f1CountdownState.elapsed = (f1Step - 1) * f1CountdownState.stepDuration;
      f1CountdownState.lastStepIndex = -1;
      stepF1StartCountdown(0.0);
    }
  }
  if (urlParams.has('cam')) {
    const requestedCam = parseInt(urlParams.get('cam'), 10);
    if (requestedCam >= 1 && requestedCam <= 9) {
      setCameraMode(requestedCam === 6 ? 4 : requestedCam);
    }
  } else {
    setCameraMode(activeCameraMode);
  }
  if (urlParams.get('sparks') === '1') {
    physics.setAutopilot(true);
    physics.state.speed = 0.215;
    physics.state.isDrifting = true;
    physics.state.boostActive = 1.2;
    for (let step = 0; step < 26; step++) {
      const preSt = physics.stepPhysics(1 / 60);
      microKart.kartRoot.position.copy(preSt.position);
      microKart.kartRoot.quaternion.copy(preSt.quaternion);
      microKart.updateWheels(1 / 60, preSt.speed, preSt.steerAngle);
      microKart.updateKartVisuals(1 / 60, preSt);
    }
  }
  if (urlParams.has('dof')) {
    const requestedDof = parseFloat(urlParams.get('dof'));
    if (!Number.isNaN(requestedDof)) {
      settings.dofStrength = requestedDof;
      if (sliderDof) sliderDof.value = String(requestedDof);
      if (valDof) valDof.textContent = `${requestedDof.toFixed(2)}x`;
    }
  }
  if (urlParams.has('campose')) {
    const parts = urlParams.get('campose').split(',').map((v) => parseFloat(v));
    if (parts.length >= 6 && parts.every((n) => !Number.isNaN(n))) {
      camera.position.set(parts[0], parts[1], parts[2]);
      orbitControls.target.set(parts[3], parts[4], parts[5]);
      orbitControls.update();
      camCurrentPos.copy(camera.position);
      camCurrentLookAt.copy(orbitControls.target);
    }
  }
  const requestedTimeOffset = urlParams.has('t') ? parseFloat(urlParams.get('t')) || 0.0 : 0.0;
  const appInitTimestamp = performance.now();
  let screenshotFrameCounter = 0;

  // -------------------------------------------------------------------------
  // 7. WINDOW RESIZE & 60FPS ANIMATION LOOP
  // -------------------------------------------------------------------------
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    statsPanelRectDirty = true;
    lastViewOffsetX = 0;
    camera.aspect = w / h;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    syncPostSize(w, h);
  });

  const clock = new THREE.Clock();
  let currentFocusDistance = activeCameraMode === 7 ? 1.85 : activeCameraMode === 8 ? 0.42 : 0.12;

  // Pre-allocated vectors & 3D probe points for zero-GC exact view-space DOF
  // autofocus
  const _dofCamDir = new THREE.Vector3();
  const _dofVec = new THREE.Vector3();
  const _dofKartPos = new THREE.Vector3();
  const _dofNdc = new THREE.Vector3();
  const deskDofProbePoints = [
    new THREE.Vector3(-0.16, 0.024, 0.23),     // G915 Keyboard front-center
    new THREE.Vector3(-0.28, 0.024, 0.23),     // G915 Keyboard front-left
    new THREE.Vector3(-0.02, 0.024, 0.23),     // G915 Keyboard front-right
    new THREE.Vector3(-0.16, 0.028, 0.15),     // G915 Keyboard rear
    new THREE.Vector3(0.325, 0.032, 0.135),    // Gaming Mouse top
    new THREE.Vector3(0.24, 0.004, 0.24),      // Mousepad front-left corner
    new THREE.Vector3(0.42, 0.004, 0.24),      // Mousepad front-right corner
    new THREE.Vector3(-0.158, 0.068, -0.118),  // Ginger Cat figurine
    new THREE.Vector3(-0.025, 0.105, -0.045),  // Fifine AM8 Microphone head
    new THREE.Vector3(0.355, 0.125, -0.098),   // White Key-Light Lamp column
    new THREE.Vector3(-0.34, 0.145, -0.045),   // BoYata Laptop Stand
    new THREE.Vector3(-0.42, 0.045, 0.12),     // Stacked Art Books
  ];

  function computeExactViewDepth(worldPt) {
    return _dofVec.subVectors(worldPt, camera.position).dot(_dofCamDir);
  }

  function computeNearestVisibleObjectDepth(kartWorldPt) {
    camera.updateMatrixWorld();
    const minValidZ = camera.near + 0.003;
    let bestZ = Infinity;

    const testCandidate = (pt) => {
      const vz = _dofVec.subVectors(pt, camera.position).dot(_dofCamDir);
      if (vz <= minValidZ || vz >= bestZ) return;
      _dofNdc.copy(pt).project(camera);
      if (Math.abs(_dofNdc.x) <= 0.88 && Math.abs(_dofNdc.y) <= 0.88) {
        bestZ = vz;
      }
    };

    // 1. Test the kart itself
    testCandidate(kartWorldPt);

    // 2. Test 360 points along the 3D coaster track spline
    const samples = splineData.samples;
    for (let i = 0; i < samples.length; i += 2) {
      const p = samples[i].position;
      _dofKartPos.set(p[0], p[1], p[2]);
      testCandidate(_dofKartPos);
    }

    // 3. Test key surface points on the desk monuments
    for (let i = 0; i < deskDofProbePoints.length; i++) {
      testCandidate(deskDofProbePoints[i]);
    }

    return bestZ < Infinity ? bestZ : computeExactViewDepth(kartWorldPt);
  }

  const _showroomCamTarget = new THREE.Vector3();
  const _showroomLookTarget = new THREE.Vector3();
  const _upgradeSparkPt = new THREE.Vector3();
  let garageDrawerOpen = false;
  let garageFocusPart = 'default';
  let showroomPreviewBounce = 0.0;
  let lastStageMode = '';

  function snapHomeStartGridCamera() {
    const stHome = physics.state;
    // Front-3/4 hero shot from ahead & outer edge looking diagonally across the car down the open highway
    _showroomCamTarget
      .copy(stHome.position)
      .addScaledVector(stHome.tangent, 0.0125)
      .addScaledVector(stHome.right, -0.0085)
      .addScaledVector(stHome.normal, 0.0042);
    _showroomLookTarget
      .copy(stHome.position)
      .addScaledVector(stHome.tangent, -0.0035)
      .addScaledVector(stHome.right, 0.0005)
      .addScaledVector(stHome.normal, 0.0014);
    camCurrentPos.copy(_showroomCamTarget);
    camCurrentLookAt.copy(_showroomLookTarget);
    camera.up.set(0, 1, 0);
    camera.position.copy(camCurrentPos);
    camera.lookAt(camCurrentLookAt);
  }

  function switchActiveWorldMap(nextRawMapId, nextRawTrackId = null) {
    const nextMapId = normalizeMapId(nextRawMapId);
    const nextTrackId = resolveCircuitTrackId(nextMapId, nextRawTrackId);
    cancelCinematicFinish();
    const wantsStraightHighway = String(nextTrackId || '').startsWith('hw-');
    const hasMatchingWorldType =
      Boolean(activeWorldMap && activeWorldMap.isStraightHighway) === wantsStraightHighway;
    if (
      nextMapId === currentMapId &&
      nextTrackId === currentTrackId &&
      activeWorldMap &&
      hasMatchingWorldType
    ) {
      // Even if same map & track, ensure clean physics/camera hard-snap when requested
      physics.clearTouchKeys();
      physics.resetToStart();
      if (vfxManager) vfxManager.reset();
      if (rivalsController) {
        rivalsController.reset({
          playerCarId: currentPlayerCarId,
          playerPaintHex: currentPlayerPaintHex,
          skipRandomize: true,
        });
      }
      if (powerupManager) powerupManager.reset();
      if (trackObstacleManager) trackObstacleManager.reset();
      if (currentAppScreen === 'MENU' || currentAppScreen === 'SPLASH') {
        snapHomeStartGridCamera();
      } else {
        snapChaseCameraToStartGrid();
      }
      return;
    }

    currentMapId = nextMapId;
    currentTrackId = nextTrackId;
    try {
      window.localStorage.setItem('the_race_3d_selected_map_v1', currentMapId);
      window.localStorage.setItem('the_race_3d_selected_track_v1', currentTrackId);
    } catch (_e) {
      // ignore storage write error
    }

    // 1. Dispose outgoing outdoor map geometries, materials, InstancedMesh buffers & VFX pools cleanly
    disposeAlpinePostFx();
    if (activeWorldMap && activeWorldMap.dispose) {
      activeWorldMap.dispose();
    }
    if (vfxManager && vfxManager.dispose) {
      vfxManager.dispose();
    }
    vfxManager = createVFXManager(scene);
    vfxManager.setVisible(currentAppScreen === 'RACE');

    // 2. Build new map spline & 3D outdoor world with its default Season & Time-of-Day
    const nextEnv = getDefaultEnvironmentForMap(currentMapId, currentTrackId);
    currentSeason = nextEnv.season;
    currentTimeOfDay = nextEnv.timeOfDay;
    splineData = getTrackSplineForMap(currentMapId, currentTrackId);
    syncSectorNames(splineData);
    const shouldBuildWorldNow =
      currentAppScreen === 'RACE' || currentAppScreen === 'EVENTS';
    if (shouldBuildWorldNow) {
      activeWorldMap = buildRealWorldMap(currentMapId, splineData, scene, {
        season: currentSeason,
        timeOfDay: currentTimeOfDay,
        camera,
        quality: isSoftwareGl || gpuLowPowerTier ? 'low' : currentGraphicsQuality,
      });
      if (activeWorldMap.setDetailLevel) {
        activeWorldMap.setDetailLevel(isSoftwareGl || gpuLowPowerTier ? 'low' : currentGraphicsQuality);
      }
      if (currentAppScreen === 'RACE' && !String(currentTrackId || '').startsWith('hw-')) {
        ensureTrafficLightGlbLoaded();
      }
      activeWorldMap.rootGroup.visible = true;
    } else {
      activeWorldMap = null;
    }

    const isShowroomScreen =
      currentAppScreen === 'GARAGE' ||
      currentAppScreen === 'MENU' ||
      currentAppScreen === 'SPLASH' ||
      currentAppScreen === 'MISSIONS';
    if (hdriManager) {
      hdriManager.setMapAndWeather(currentMapId, currentWeather);
      hdriManager.setShowroomBoost(isShowroomScreen);
      const customTodEnv = !isShowroomScreen ? getCustomOutdoorEnvTexForTod(currentTimeOfDay) : null;
      if (customTodEnv) {
        scene.environment = customTodEnv;
      }
    }

    // 3. Re-bind physics, AI rivals, boost pads/ramps & minimap radar
    if (physics.setSplineData) {
      physics.setSplineData(splineData);
    }
    if (rivalsController && rivalsController.setSplineData) {
      rivalsController.setSplineData(splineData);
    }
    if (powerupManager && powerupManager.setRampsEnabled) {
      powerupManager.setRampsEnabled(currentRaceMode !== 'highway_rush');
    }
    if (powerupManager && powerupManager.rebuildForSpline) {
      powerupManager.rebuildForSpline(splineData);
    }
    const rebuiltRamps = powerupManager?.getJumpRamps ? powerupManager.getJumpRamps() : [];
    if (trackObstacleManager && trackObstacleManager.rebuildForSpline) {
      trackObstacleManager.rebuildForSpline(splineData, rebuiltRamps, false);
    }
    if (civilianTrafficManager && civilianTrafficManager.rebuildForSpline) {
      civilianTrafficManager.rebuildForSpline(splineData, rebuiltRamps);
    }
    if (ghostManager && ghostManager.setMap) {
      ghostManager.setMap(currentMapId, splineData);
    }
    rebuildMinimapForSpline(splineData);
    buildHudMinimapData(splineData);

    // Sync world chunks & sky immediately to the new start grid position before first frame
    if (activeWorldMap && activeWorldMap.update) {
      activeWorldMap.update(performance.now() * 0.001, physics.state.position, physics.state, audioSynth);
    }

    // Skip synchronous `renderer.compile(scene, camera)` on track/race switch!
    // Stable shared `customProgramCacheKey()` shaders compile incrementally across frames
    // without causing the 30-60s mobile race-entry freeze/ANR.
    // 4. Hard-snap camera directly onto the new start grid (Home showcase or Race grid)
    if (
      currentAppScreen === 'MENU' ||
      currentAppScreen === 'SPLASH' ||
      currentAppScreen === 'EVENTS' ||
      currentAppScreen === 'MISSIONS'
    ) {
      snapHomeStartGridCamera();
    } else if (currentAppScreen === 'RACE') {
      snapChaseCameraToStartGrid();
    }
    if (microKart.setHeadlightIntensity) {
      microKart.setHeadlightIntensity(
        currentAppScreen === 'GARAGE' ? 0.0 : getHeadlightLevelForTimeOfDay(currentTimeOfDay, currentWeather),
        true
      );
    }
    // Stagger heavy environment/atmosphere sync across next animation frame & reset clock delta
    // so frame-1 race inputs (GAS, BRAKE, steering) respond instantaneously!
    syncPhase1Environment(true);
    requestAnimationFrame(() => {
      if (!activeWorldMap?.managesSkyAndFog && atmosphere.applyMapAtmospherePreset) {
        atmosphere.applyMapAtmospherePreset(
          currentMapId,
          currentAppScreen === 'GARAGE',
          scene,
          renderer,
          currentWeather,
          0.016,
          true,
          currentTimeOfDay,
          currentSeason
        );
      }
      clock.getDelta();
    });
  }

  function setActiveSeason(seasonMode) {
    currentSeason = normalizeSeasonMode(seasonMode);
    if (activeWorldMap && activeWorldMap.setSeason) {
      activeWorldMap.setSeason(currentSeason, true);
      if (activeWorldMap.managesSkyAndFog && liveReflectionProbe) {
        liveReflectionProbe.invalidate(true);
      }
    }
    if (!activeWorldMap?.managesSkyAndFog && atmosphere.applyMapAtmospherePreset) {
      atmosphere.applyMapAtmospherePreset(
        currentMapId,
        currentAppScreen === 'GARAGE',
        scene,
        renderer,
        currentWeather,
        0.016,
        true,
        currentTimeOfDay,
        currentSeason
      );
    }
    return currentSeason;
  }

  function setActiveTimeOfDay(timeMode, forceSync = false) {
    const nextTod = normalizePhase1TimeOfDay(timeMode);
    if (!forceSync && nextTod === currentTimeOfDay) {
      return currentTimeOfDay;
    }
    currentTimeOfDay = nextTod;
    if (activeWorldMap && activeWorldMap.setTimeOfDay) {
      activeWorldMap.setTimeOfDay(currentTimeOfDay, true);
    }
    const inShowroomScreen =
      currentAppScreen === 'GARAGE' ||
      currentAppScreen === 'MENU' ||
      currentAppScreen === 'SPLASH' ||
      currentAppScreen === 'MISSIONS';
    const alpineTodEnv =
      !inShowroomScreen && activeWorldMap?.managesSkyAndFog
        ? getAlpinePanoramaEnvTex(activeWorldMap)
        : null;
    const customTodEnv = !inShowroomScreen
      ? alpineTodEnv || getCustomOutdoorEnvTexForTod(currentTimeOfDay, currentWeather)
      : null;
    if (customTodEnv) {
      scene.environment = customTodEnv;
    } else if (hdriManager) {
      hdriManager.setMapAndWeather(currentMapId, currentWeather);
    }
    if (!inShowroomScreen && activeWorldMap?.managesSkyAndFog && liveReflectionProbe) {
      liveReflectionProbe.invalidate(true);
    }
    if (microKart.setHeadlightIntensity && currentAppScreen !== 'GARAGE') {
      microKart.setHeadlightIntensity(
        getHeadlightLevelForTimeOfDay(currentTimeOfDay, currentWeather),
        true
      );
    }
    syncPhase1Environment(true);
    if (!activeWorldMap?.managesSkyAndFog && atmosphere.applyMapAtmospherePreset) {
      atmosphere.applyMapAtmospherePreset(
        currentMapId,
        currentAppScreen === 'GARAGE',
        scene,
        renderer,
        currentWeather,
        0.016,
        true,
        currentTimeOfDay,
        currentSeason
      );
    }
    return currentTimeOfDay;
  }

  function setActiveWeather(mode, forceSync = false) {
    const nextWeather = normalizePhase1Weather(mode);
    if (!forceSync && nextWeather === currentWeather) {
      return currentWeather;
    }
    currentWeather = nextWeather;
    weatherSystem.setWeather(currentWeather);
    const inShowroomScreen =
      currentAppScreen === 'GARAGE' ||
      currentAppScreen === 'MENU' ||
      currentAppScreen === 'SPLASH' ||
      currentAppScreen === 'MISSIONS';
    const alpineWeatherEnv =
      !inShowroomScreen && activeWorldMap?.managesSkyAndFog
        ? getAlpinePanoramaEnvTex(activeWorldMap)
        : null;
    const customTodEnv = !inShowroomScreen
      ? alpineWeatherEnv || getCustomOutdoorEnvTexForTod(currentTimeOfDay, currentWeather)
      : null;
    if (customTodEnv) {
      scene.environment = customTodEnv;
    } else if (hdriManager) {
      hdriManager.setMapAndWeather(currentMapId, currentWeather);
    }
    if (!inShowroomScreen && activeWorldMap?.managesSkyAndFog && liveReflectionProbe) {
      liveReflectionProbe.invalidate(true);
    }
    if (microKart.setHeadlightIntensity && currentAppScreen !== 'GARAGE') {
      microKart.setHeadlightIntensity(
        getHeadlightLevelForTimeOfDay(currentTimeOfDay, currentWeather),
        true
      );
    }
    syncPhase1Environment(true);
    if (!activeWorldMap?.managesSkyAndFog && atmosphere.applyMapAtmospherePreset) {
      atmosphere.applyMapAtmospherePreset(
        currentMapId,
        currentAppScreen === 'GARAGE',
        scene,
        renderer,
        currentWeather,
        0.016,
        true,
        currentTimeOfDay,
        currentSeason
      );
    }
    try {
      window.localStorage.setItem('the_race_3d_weather_v2', currentWeather);
    } catch (_e) {
      // ignore storage write error
    }
    return currentWeather;
  }

  let targetFpsLimit = 60;
  let lastRenderedFrameMs = 0;
  let currentGraphicsQuality = 'high';
  let qualityMaxDpr = garageHdPixelRatio;
  let qualityEnvScale = 1.0;
  let speedLinesAndShakeEnabled = true;
  let externalUiPaused = false;

  let hasInitializedQuality = false;
  function applyGraphicsQualityTier(tier) {
    const normalized = tier === 'low' || tier === 'medium' ? tier : 'high';
    if (hasInitializedQuality && normalized === currentGraphicsQuality) {
      return;
    }
    hasInitializedQuality = true;
    currentGraphicsQuality = normalized;
    const rawDpr = window.devicePixelRatio || 1;
    const forceFxaa = urlParams.get('fxaa') === '1';
    const cssW = Math.max(320, window.innerWidth || container?.clientWidth || 1280);
    if (normalized === 'low') {
      renderer.shadowMap.enabled = false;
      qualityMaxDpr = isSoftwareGl || isScreenshotUrl ? 1.0 : computeTargetPixelRatio(1024, 960, 1152);
      postPassState.fxaaEnabled = false;
      postPassState.bloomEnabled = false;
      postPassState.bloomStrength = 0.0;
      postPassState.bokehEnabled = false;
      settings.visualQuality = 'performance';
      settings.bloomStrength = 0.0;
      settings.dofStrength = 0.0;
      qualityEnvScale = 0.55;
      if (activeWorldMap && activeWorldMap.setDetailLevel) activeWorldMap.setDetailLevel(normalized);
    } else if (normalized === 'medium') {
      renderer.shadowMap.enabled = !isSoftwareGl;
      qualityMaxDpr = isSoftwareGl || isScreenshotUrl
        ? 1.0
        : isMobileDevice
          ? computeTargetPixelRatio(1240, 960, 1360)
          : Math.min(rawDpr, 1.35);
      postPassState.fxaaEnabled = forceFxaa || cssW * qualityMaxDpr < 1150;
      postPassState.bloomEnabled = true;
      postPassState.bloomStrength = 0.068;
      postPassState.bokehEnabled = false;
      settings.visualQuality = 'performance';
      settings.bloomStrength = 0.068;
      settings.dofStrength = 0.0;
      qualityEnvScale = 0.85;
      if (activeWorldMap && activeWorldMap.setDetailLevel) activeWorldMap.setDetailLevel(normalized);
    } else {
      renderer.shadowMap.enabled = !isSoftwareGl;
      qualityMaxDpr = isSoftwareGl || isScreenshotUrl
        ? 1.0
        : isMobileDevice
          ? computeTargetPixelRatio(1360, 960, 1600)
          : Math.min(rawDpr, 1.75);
      postPassState.fxaaEnabled = forceFxaa || cssW * qualityMaxDpr < 1150;
      postPassState.bloomEnabled = true;
      postPassState.bloomStrength = 0.115;
      postPassState.bokehEnabled = false;
      settings.visualQuality = 'ultra';
      settings.bloomStrength = 0.115;
      settings.dofStrength = 0.0;
      qualityEnvScale = 1.0;
      if (activeWorldMap && activeWorldMap.setDetailLevel) activeWorldMap.setDetailLevel(normalized);
    }
    if (fxaaPass) fxaaPass.enabled = postPassState.fxaaEnabled;
    if (bloomPass) {
      bloomPass.enabled = postPassState.bloomEnabled;
      bloomPass.strength = postPassState.bloomStrength;
    }
    syncShowroomShadowQuality(normalized);
    // Keep composer targets strictly samples = 0 permanently (avoids r183/Adreno mid-race FBO blackout).
    if (alpinePostFx) {
      alpinePostFx.setQuality(
        normalized === 'high' ? 'high' : normalized === 'low' ? 'low' : 'medium'
      );
    }
    if (bokehPass) bokehPass.enabled = postPassState.bokehEnabled;
    if (atmosphere && atmosphere.setShadowQuality) {
      atmosphere.setShadowQuality(normalized);
    }
    physicalSky.setQuality(normalized);
    rainFx.setQuality(normalized);
    headlightCones.setQualityTier(normalized);
    tyreSpray.setQualityTier(normalized);
    setAsphaltQuality(normalized);
    setCarMaterialQuality(normalized);
    setTyreLookQuality(normalized);
    showroomStudio.setQuality(normalized);
    racingLineCtrl.setQuality(normalized);
    windscreenWater.setQuality(normalized);
    if (liveReflectionProbe) liveReflectionProbe.setQuality(normalized);
    renderer.shadowMap.needsUpdate = true;
    currentPixelRatio = qualityMaxDpr;
    renderer.setPixelRatio(currentPixelRatio);
    syncPostSize();
    if (vfxManager && vfxManager.setParticleQuality) {
      vfxManager.setParticleQuality(normalized);
    }
    if (microKart && microKart.setParticleQuality) {
      microKart.setParticleQuality(normalized);
    }
  }

  // Expose clean engine API for React multi-screen UI ("The Race: Car Driving 3D")
  window.__theRaceEngine = {
    setScreen(screen) {
      const prev = currentAppScreen;
      currentAppScreen = screen;
      if (prev === 'GARAGE' && screen !== 'GARAGE') {
        disposeGarageNitroVfx();
        disposePersonalizationCache();
      }
      if (screen !== 'RACE') {
        playerNightFill.intensity = 0.0;
      }
      if (screen !== 'SPLASH' && !backgroundPrewarmStarted && window.__theRaceFirstFrameRendered) {
        startBackgroundPrewarmPipeline(160);
      }
      if (pendingTrafficPrewarm && screen !== 'GARAGE' && screen !== 'SPLASH') {
        window.setTimeout(maybePrewarmTrafficPool, 180);
      }
      if (audioSynth.setScreenContext) {
        audioSynth.setScreenContext(screen);
      }
      // Pause background 3D showroom render loop while TRACKS (EVENTS) or Settings is open for 100% lag-free UI clicks
      if ((screen === 'EVENTS' || externalUiPaused) && !isScreenshotMode) {
        pauseRenderLoop();
      } else {
        resumeRenderLoop();
      }
      if (hudCornerVignette) {
        const hideVignette =
          screen !== 'RACE' || (activeCameraMode !== 1 && activeCameraMode !== 2 && activeCameraMode !== 4);
        hudCornerVignette.classList.toggle('hidden', hideVignette);
      }
      if (screen === 'RACE' && prev !== 'RACE') {
        showroomGroup.visible = false;
        alpineLobbyDeck.setVisible(false);
        bayformGarageRoom.setVisible(false);
        pitGarage.rootGroup.visible = false;
        ensureActiveWorldMapBuilt(true);
        if (vfxManager) vfxManager.setVisible(true);
        if (microKart.setIdleShowroomMode) microKart.setIdleShowroomMode(false);
        syncKartScaleForCamera(activeCameraMode);
        dismissWelcomeAndStartRace();
      } else if (screen === 'GAMEOVER') {
        // Keep the wrecked car right at its exact crash spot behind the CRASHED stats card (NO teleport to start/center!)
        holdingForPreRaceIntel = false;
        if (audioSynth.stopEngine) {
          audioSynth.stopEngine();
        }
        cancelF1StartCountdown();
        physics.clearTouchKeys();
        if (physics.state.crashFrozen) {
          physics.setAutopilot(false);
          physics.state.speed = 0;
          physics.state.lateralVel = 0;
          physics.state.boostActive = 0;
          physics.state.isDrifting = false;
          physics.state.curbRumble = 0;
          if (vfxManager) vfxManager.setVisible(true);
          if (activeWorldMap) activeWorldMap.rootGroup.visible = true;
          showroomGroup.visible = false;
          alpineLobbyDeck.setVisible(false);
          bayformGarageRoom.setVisible(false);
          pitGarage.rootGroup.visible = false;
        }
      } else if (screen !== 'RACE') {
        holdingForPreRaceIntel = false;
        if (audioSynth.stopEngine) {
          audioSynth.stopEngine();
        }
        cancelCinematicFinish();
        cancelF1StartCountdown();
        if (vfxManager) {
          vfxManager.reset();
          vfxManager.setVisible(false);
        }
        if (microKart.setIdleShowroomMode) {
          microKart.setIdleShowroomMode(true);
        }
        physics.setAutopilot(false);
        physics.clearTouchKeys();
        physics.state.speed = 0;
        physics.state.boostActive = 0;
        physics.state.isDrifting = false;
        physics.state.curbRumble = 0;
        physics.state.crashFrozen = false;
        physics.state.raceClockActive = false;
        if (microKart.setWreckHazardBlink) microKart.setWreckHazardBlink(false, false);
        if (screen === 'EVENTS') {
          activeStageMode = 'race';
          showroomGroup.visible = false;
          alpineLobbyDeck.setVisible(false);
          bayformGarageRoom.setVisible(false);
          pitGarage.rootGroup.visible = false;
          if (pitGarage.setWorkshopBackdropMode) pitGarage.setWorkshopBackdropMode(false);
          showroomStudio.setWorkshopBackdropMode(false);
          scene.backgroundBlurriness = 0.0;
          scene.backgroundIntensity = 1.0;
          scene.backgroundRotation.y = 0.0;
          if (!scene.background || !scene.background.isColor) {
            scene.background = outdoorFallbackBgColor.clone();
          }
          ensureActiveWorldMapBuilt(true);
          if (!activeWorldMap?.managesSkyAndFog && atmosphere.applyMapAtmospherePreset) {
            atmosphere.applyMapAtmospherePreset(
              currentMapId,
              false,
              scene,
              renderer,
              currentWeather,
              0.016,
              true,
              currentTimeOfDay,
              currentSeason
            );
          }
          if (hdriManager) hdriManager.setShowroomBoost(false);
        } else {
          if (screen === 'GARAGE') {
            activeStageMode = 'garage';
            garageFocusPart = 'default';
            statsPanelRectDirty = true;
            turntableAngle = HERO_GARAGE_TURNTABLE_ANGLE;
            garageSwayPhase = GARAGE_SWAY_START_PHASE;
            garageUserOrbited = false;
            turntableDragVel = 0.0;
            pendingShowroomRotateDelta = 0.0;
            turntableAutoSpinBlend = 0.0;
            isShowroomDragging = false;
            manualTurntableCooldown = 0.0;
            garageShadowDirty = true;
            lastGarageShadowYaw = NaN;
            showroomStudio.ensureHdriLoaded?.('garage');
          } else {
            activeStageMode = 'lobby';
            lobbyShadowDirty = true;
            lastLobbyShadowYaw = NaN;
            if (screen === 'MENU' && prev !== 'MENU') {
              turntableAngle = HERO_LOBBY_TURNTABLE_ANGLE;
              turntableDragVel = 0.0;
              pendingShowroomRotateDelta = 0.0;
              turntableAutoSpinBlend = 0.0;
              isShowroomDragging = false;
              manualTurntableCooldown = 0.0;
            }
          }
          showroomAtmosphereDirty = true;
          if (prev === 'RACE' || prev === 'GAMEOVER') {
            physics.resetToStart();
          }
          showroomGroup.visible = true;
          alpineLobbyDeck.setVisible(screen !== 'GARAGE');
          bayformGarageRoom.setVisible(screen === 'GARAGE');
          pitGarage.rootGroup.visible = false;
          if (activeWorldMap) activeWorldMap.rootGroup.visible = false;
          if (screen !== 'GARAGE' && atmosphere.applyMapAtmospherePreset) {
            atmosphere.applyMapAtmospherePreset(
              currentMapId,
              true,
              scene,
              renderer,
              currentWeather,
              0.016,
              true,
              currentTimeOfDay,
              currentSeason
            );
          }
          if (screen === 'GARAGE') {
            scene.fog = null;
            const immediateGarageEnv =
              showroomStudio.getGarageEnvTexture() ||
              showroomStudio.studioEnvTexture ||
              fallbackStudioEnvTex;
            if (immediateGarageEnv) {
              scene.environment = immediateGarageEnv;
            }
          }
          if (hdriManager) {
            const targetEnv =
              screen === 'GARAGE'
                ? (showroomStudio.getGarageEnvTexture() || fallbackStudioEnvTex)
                : showroomStudio.getLobbyEnvTexture();
            if (targetEnv && hdriManager.setShowroomEnvTexture) {
              hdriManager.setShowroomEnvTexture(targetEnv);
            }
            hdriManager.setShowroomBoost(true);
          }
        }
      }
    },
    getScreen() {
      return currentAppScreen;
    },
    setPaused(paused) {
      externalUiPaused = Boolean(paused);
      if (externalUiPaused) {
        physics.clearTouchKeys?.();
        if (audioSynth.stopEngine) {
          audioSynth.stopEngine();
        }
        if (!isScreenshotMode) {
          pauseRenderLoop();
        }
      } else if (currentAppScreen !== 'EVENTS' && !isScreenshotMode) {
        resumeRenderLoop();
      }
    },
    setMap(mapId, trackId = null) {
      switchActiveWorldMap(mapId, trackId);
    },
    getMap() {
      return currentMapId;
    },
    getTrackId() {
      return currentTrackId;
    },
    isStraightHighway() {
      return Boolean(activeWorldMap && activeWorldMap.isStraightHighway);
    },
    setWeather(mode) {
      return setActiveWeather(mode);
    },
    getWeather() {
      return currentWeather;
    },
    cycleWeather() {
      return setActiveWeather(getNextWeatherMode(currentWeather));
    },
    setSeason(seasonMode) {
      return setActiveSeason(seasonMode);
    },
    getSeason() {
      return currentSeason;
    },
    setTimeOfDay(timeMode) {
      return setActiveTimeOfDay(timeMode);
    },
    getTimeOfDay() {
      return currentTimeOfDay;
    },
    isFirstFrameReady() {
      return Boolean(window.__theRaceFirstFrameRendered);
    },
    isLobbyDeckReady() {
      return Boolean(alpineLobbyDeck?.isModelLoaded?.() && lobbyDeckRenderedFrame);
    },
    playUnlockChime(variant = 'item') {
      try {
        if (audioSynth.playUnlockChime) {
          audioSynth.playUnlockChime(variant);
        }
      } catch {}
    },
    setRaceMode(modeId, modeConfig) {
      return setActiveRaceMode(modeId, modeConfig || null);
    },
    getRaceMode() {
      return currentRaceMode;
    },
    getModeConfig() {
      return { ...currentModeConfig };
    },
    startRace(modeId, options) {
      if (modeId || (options && options.modeConfig)) {
        setActiveRaceMode(modeId || currentRaceMode, options?.modeConfig || null);
      }
      currentAppScreen = 'RACE';
      resumeRenderLoop();
      if (audioSynth.unlock) {
        audioSynth.unlock();
      }
      if (audioSynth.setScreenContext) {
        audioSynth.setScreenContext('RACE');
      }
      showroomGroup.visible = false;
      pitGarage.rootGroup.visible = false;
      stopGarageNitroPreview();
      try {
        window.dispatchEvent(
          new CustomEvent('cm-match-load-phase', { detail: { progress: 42, phase: 'BUILDING CIRCUIT' } })
        );
      } catch (_err) {
        // ignore
      }
      ensureActiveWorldMapBuilt(true);
      try {
        window.dispatchEvent(
          new CustomEvent('cm-match-load-phase', { detail: { progress: 72, phase: 'PREPARING VEHICLE' } })
        );
      } catch (_err) {
        // ignore
      }
      if (microKart.setIdleShowroomMode) microKart.setIdleShowroomMode(false);
      if (microKart.attachCosmoCar && currentPlayerCarId) {
        microKart.attachCosmoCar(currentPlayerCarId, currentPlayerPaintHex);
      }
      const raceCam =
        activeCameraMode === 2 || activeCameraMode === 4 ? activeCameraMode : 1;
      setCameraMode(raceCam);
      syncKartScaleForCamera(raceCam);
      const callerWantsHold = Boolean(options && options.holdForPreRaceIntel);
      const startOpts = { ...(options || {}), holdForPreRaceIntel: true };
      dismissWelcomeAndStartRace(modeId, startOpts);
      // Grant a 90-frame race-entry grace window so initial frames never trigger DPR downgrade
      raceEntryGraceFrames = 90;
      watchdogSamples = 0;
      watchdogAccumMs = 0;
      clock.getDelta();

      const waitJobs = [];
      const worldMapRef = activeWorldMap;
      const emitPhase = (progress, phase) => {
        try {
          window.dispatchEvent(new CustomEvent('cm-match-load-phase', { detail: { progress, phase } }));
        } catch (_err) {
          // ignore
        }
      };

      let progressPollTimer = null;
      if (worldMapRef && worldMapRef.whenReady && typeof worldMapRef.whenReady.then === 'function') {
        emitPhase(46, 'LOADING WORLD ASSETS');
        progressPollTimer = window.setInterval(() => {
          const frac = typeof worldMapRef.getLoadProgress === 'function' ? worldMapRef.getLoadProgress() : 0.5;
          emitPhase(Math.round(46 + Math.min(1, frac) * 32), 'LOADING WORLD ASSETS');
        }, 120);
        waitJobs.push(
          Promise.race([
            worldMapRef.whenReady.catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 14000)),
          ])
        );
      }

      if (currentModeConfig.hasRivals && rivalsController?.attachCosmoRivalModels) {
        waitJobs.push(
          Promise.race([
            rivalsController
              .attachCosmoRivalModels({
                playerCarId: currentPlayerCarId,
                playerPaintHex: currentPlayerPaintHex,
              })
              .catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 10000)),
          ])
        );
      }

      const finishMatchLoadAndStart = () => {
        if (progressPollTimer !== null) {
          window.clearInterval(progressPollTimer);
          progressPollTimer = null;
        }
        emitPhase(86, 'COMPILING SHADERS');
        try {
          if (activeWorldMap && activeWorldMap.update) {
            activeWorldMap.update(performance.now() * 0.001, physics.state.position, physics.state, audioSynth);
          }
          if (activeWorldMap?.managesSkyAndFog) {
            getAlpinePanoramaEnvTex(activeWorldMap);
          }
          // Pre-compile ALL scene & GLB WebGL2 programs behind MatchLoadingScreen (eliminates 10-15s blackout!)
          renderer.compile(scene, camera);
          if (
            !isSoftwareGl &&
            !gpuLowPowerTier &&
            activeWorldMap?.managesSkyAndFog &&
            currentGraphicsQuality !== 'low'
          ) {
            const warmComposer = ensurePostComposer();
            if (alpineLutPass && alpineLutController && activeWorldMap.getLutPreset) {
              const desiredLut = activeWorldMap.getLutPreset() || 'alpine_mist';
              alpineLutController.setPreset(desiredLut, 0);
              alpineLutController.setIntensity(0.42, true);
              lastAlpineLutComposerPreset = desiredLut;
              alpineLutPass.enabled = alpineLutController.enabled;
            }
            warmComposer.render();
          } else {
            renderer.setRenderTarget(null);
            renderer.autoClear = true;
            renderer.render(scene, camera);
          }
        } catch (_compileErr) {
          // Safe fallback handled by normal render loop
        }
        emitPhase(96, 'PREPARING GRID');
        const finalizeStart = () => {
          clock.getDelta();
          if (!callerWantsHold && currentAppScreen === 'RACE') {
            holdingForPreRaceIntel = false;
            startF1StartCountdown();
            snapChaseCameraToStartGrid();
          }
          emitPhase(100, 'GRID READY');
          try {
            window.dispatchEvent(new CustomEvent('cm-match-load-ready'));
          } catch (_err) {
            // ignore
          }
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => requestAnimationFrame(finalizeStart));
        } else {
          finalizeStart();
        }
      };

      if (waitJobs.length > 0) {
        Promise.all(waitJobs).finally(finishMatchLoadAndStart);
      } else {
        finishMatchLoadAndStart();
      }
    },
    beginRaceCountdown() {
      if (currentAppScreen !== 'RACE') return;
      if (!holdingForPreRaceIntel && f1CountdownState.active) return;
      holdingForPreRaceIntel = false;
      startF1StartCountdown();
      snapChaseCameraToStartGrid();
    },
    triggerHornFlash() {
      if (currentAppScreen !== 'RACE' || currentRaceMode !== 'highway_rush') return false;
      if (physics.state.raceFinished || physics.state.countdownLocked) return false;
      if (audioSynth.unlock) audioSynth.unlock();
      if (!civilianTrafficManager || !civilianTrafficManager.triggerHornFlash) {
        if (audioSynth.playCarHorn) audioSynth.playCarHorn();
        triggerHaptic(10);
        return true;
      }
      const fired = civilianTrafficManager.triggerHornFlash(physics.state, audioSynth);
      if (fired) {
        triggerHaptic(10);
      }
      return fired;
    },
    setTrafficBestDistance(meters) {
      if (civilianTrafficManager && civilianTrafficManager.setBestDistanceM) {
        civilianTrafficManager.setBestDistanceM(meters);
      }
    },
    setTrafficFuelSpec(spec) {
      if (civilianTrafficManager && civilianTrafficManager.setVehicleFuelSpec) {
        civilianTrafficManager.setVehicleFuelSpec(spec);
      }
    },
    instantRetryHighway() {
      currentAppScreen = 'RACE';
      resumeRenderLoop();
      cancelCinematicFinish();
      cancelF1StartCountdown();
      hideWelcomeDialog();
      hideFinishOverlay();
      hideLapSplit();
      camShakeTimer = 0.0;
      camShakeIntensity = 0.0;
      stuntCamState.active = false;
      stuntCamState.elapsed = 0.0;
      stuntCamState.cooldown = 0.0;
      knockdownCamState.active = false;
      knockdownCamState.elapsed = 0.0;
      knockdownCamState.cooldown = 0.0;
      knockdownCamState.targetRival = null;
      showroomGroup.visible = false;
      pitGarage.rootGroup.visible = false;
      ensureActiveWorldMapBuilt(true);
      if (microKart.setIdleShowroomMode) microKart.setIdleShowroomMode(false);
      if (audioSynth.setEnabled && !audioSynth.isEnabled?.()) {
        audioSynth.setEnabled(true, { userInitiated: false });
      }
      if (audioSynth.unlock) audioSynth.unlock();
      if (audioSynth.setScreenContext) audioSynth.setScreenContext('RACE');
      if (vfxManager) vfxManager.reset();
      if (powerupManager) powerupManager.reset();
      physics.setAutopilot(false);
      physics.resetToStart();
      physics.state.crashFrozen = false;
      physics.state.fuelStallActive = false;
      physics.state.victoryCruise = false;
      physics.state.raceFinished = false;
      physics.state.countdownLocked = false;
      physics.state.raceClockActive = true;
      physics.state.speed = 0.055; // Snappy rolling launch right onto the highway (< 0.5s reset!)
      physics.state.lateralVel = 0.0;
      physics.state.nearMissStreak = 0;
      physics.state.nearMissCount = 0;
      physics.state.nearMissBonusCoins = 0;
      physics.state.nearMissLastBonus = 0;
      physics.state.trafficFovPulse = 0;
      physics.state.trafficBestCrossedFlash = 0;
      if (civilianTrafficManager) {
        civilianTrafficManager.configureMode(currentModeConfig);
        civilianTrafficManager.setTimeOfDay(currentTimeOfDay, currentWeather);
        civilianTrafficManager.reset();
      }
      lastTelemetryEmitMs = 0;
      lastEmittedCountdownStep = 0;
      const raceCam = activeCameraMode === 2 || activeCameraMode === 4 ? activeCameraMode : 1;
      setCameraMode(raceCam);
      syncKartScaleForCamera(raceCam);
      snapChaseCameraToStartGrid();
    },
    setBodyKit(kitId, stats, customOverrides) {
      const nextCarId = kitId ? String(kitId).trim().toLowerCase() : currentPlayerCarId;
      const carChanged = nextCarId !== currentPlayerCarId;
      if (kitId) {
        currentPlayerCarId = nextCarId;
      }
      if (carChanged && currentAppScreen === 'GARAGE' && !isShowroomDragging) {
        turntableAngle = HERO_GARAGE_TURNTABLE_ANGLE;
        garageSwayPhase = GARAGE_SWAY_START_PHASE;
        garageUserOrbited = false;
        turntableDragVel = 0.0;
        pendingShowroomRotateDelta = 0.0;
        manualTurntableCooldown = 0.0;
      }
      if (customOverrides && customOverrides.paintHex !== undefined) {
        currentPlayerPaintHex = customOverrides.paintHex || null;
      }
      if (microKart.setBodyKit) {
        microKart.setBodyKit(kitId, customOverrides);
      }
      if (ghostManager && ghostManager.setCarId) {
        ghostManager.setCarId(kitId);
      }
      if (audioSynth.setCarProfile) {
        audioSynth.setCarProfile(kitId);
      }
      if (stats && physics.setVehicleStats) {
        physics.setVehicleStats(stats);
      }
      if (civilianTrafficManager && civilianTrafficManager.setVehicleFuelSpec) {
        const fuelSpec = stats?.fuel || customOverrides?.fuelSpec || null;
        if (fuelSpec) {
          civilianTrafficManager.setVehicleFuelSpec(fuelSpec);
        }
      }
      groundVersion += 1;
      garageShadowDirty = true;
      lobbyShadowDirty = true;
      if (currentAppScreen === 'GARAGE') {
        statsPanelRectDirty = true;
      }
      showroomPreviewBounce = 1.0;
    },
    prefetchCar(kitId) {
      if (kitId && microKart.prefetchGarageCar) {
        microKart.prefetchGarageCar(kitId);
      }
    },
    prewarmGarageCars(kitIds) {
      if (microKart.prewarmAllGarageCars) {
        microKart.prewarmAllGarageCars(kitIds);
      }
    },
    isCarCached(kitId) {
      return Boolean(kitId && microKart.isCarCached && microKart.isCarCached(kitId));
    },
    onCarLoadStateChange(cb) {
      if (microKart.onCarLoadStateChange) {
        return microKart.onCarLoadStateChange(cb);
      }
      return () => {};
    },
    setCustomParts(parts) {
      if (parts && parts.bodyId) {
        currentPlayerCarId = String(parts.bodyId).trim().toLowerCase();
      }
      if (parts && parts.paintHex !== undefined) {
        currentPlayerPaintHex = parts.paintHex || null;
      }
      if (microKart.setCustomParts) {
        microKart.setCustomParts(parts);
      }
      groundVersion += 1;
      garageShadowDirty = true;
      lobbyShadowDirty = true;
      if (currentAppScreen === 'GARAGE') {
        statsPanelRectDirty = true;
      }
      showroomPreviewBounce = 1.0;
    },
    setDriverProfileCosmetics(cosmetics) {
      if (microKart.setDriverProfileCosmetics) {
        microKart.setDriverProfileCosmetics(cosmetics);
      }
    },
    setUnderbodyGlow(underbodyId) {
      if (microKart.setUnderbodyGlow) {
        microKart.setUnderbodyGlow(underbodyId);
      }
    },
    setGarageDrawerOpen(isOpen) {
      garageDrawerOpen = Boolean(isOpen);
      if (!garageDrawerOpen) {
        stopGarageNitroPreview();
      }
      statsPanelRectDirty = true;
    },
    setGarageFocusPart(part) {
      const validParts = [
        'default',
        'paint',
        'livery',
        'tint',
        'spoiler',
        'plate',
        'rims',
        'calipers',
        'upgrades',
        'engine',
        'turbo',
        'nitro',
        'glow',
      ];
      const nextPart = validParts.includes(part) ? part : 'default';
      if (nextPart !== 'nitro') {
        stopGarageNitroPreview();
      }
      if (garageFocusPart !== nextPart) {
        garageFocusPart = nextPart;
        manualTurntableCooldown = 0.0;
        if (nextPart !== 'default') {
          garageUserOrbited = false;
        }
      } else if (nextPart !== 'default') {
        manualTurntableCooldown = 0.0;
      }
    },
    setCarPersonalization(cfg, driverPlateText) {
      applyCarPersonalizationToActiveRoot(cfg, driverPlateText);
    },
    getCarPersonalizationCapabilities() {
      const carRoot = microKart.getActiveCarAssemblyRoot?.() || null;
      if (activePersonalizationHandle && activePersonalizationCarRoot === carRoot) {
        return { ...activePersonalizationHandle.capabilities };
      }
      return inspectCarPersonalizationCapabilities(carRoot);
    },
    clearCarPersonalizationCache() {
      stopGarageNitroPreview();
      // Keep shared procedural LRU/carbon/flake textures warm across Garage<->Lobby transitions
      // so returning to Garage never triggers synchronous canvas rebuild + GPU upload ANR stalls.
    },
    triggerGarageNitroBurst(flameColor, durationSec = 1.6) {
      triggerGarageNitroBurst(flameColor, durationSec);
    },
    stopGarageNitroPreview() {
      stopGarageNitroPreview();
    },
    setGarageNightMode(on) {
      return setGarageNightMode(on);
    },
    getGarageNightMode() {
      return garageNightMode;
    },
    setLobbyPreset(preset, instant = false) {
      return setLobbyPreset(preset, instant);
    },
    getLobbyPreset() {
      return lobbyPreset;
    },
    triggerGarageFX() {
      // Heavy 3D reveal FX removed for smooth mobile performance
    },
    triggerGarageReveal(opts = {}) {
      opts.onMidpoint?.();
      opts.onComplete?.();
    },
    skipGarageReveal() {
      if (audioSynth.stopCinematicRevealAudio) {
        audioSynth.stopCinematicRevealAudio();
      }
      stopGarageNitroPreview();
      bayformGarageRoom.setRevealDim?.(0.0);
      showroomRevealSpot.visible = false;
      showroomRevealSpot.intensity = 0.0;
    },
    isGarageRevealActive() {
      return false;
    },
    rotateShowroom(deltaRad) {
      if (typeof deltaRad === 'number' && !Number.isNaN(deltaRad)) {
        pendingShowroomRotateDelta += deltaRad;
        manualTurntableCooldown = 1.6;
        if (currentAppScreen === 'GARAGE') {
          garageUserOrbited = true;
        }
      }
    },
    setShowroomDragging(active) {
      isShowroomDragging = Boolean(active);
      if (isShowroomDragging) {
        manualTurntableCooldown = 1.6;
        if (currentAppScreen === 'GARAGE') {
          garageUserOrbited = true;
        }
      } else if (Math.abs(pendingShowroomRotateDelta) < 0.0005 && Math.abs(turntableDragVel) < 0.12) {
        turntableDragVel = 0.0;
      }
    },
    setTouchControl(dir, isDown) {
      if (physics.setTouchKey) {
        physics.setTouchKey(dir, isDown);
      }
    },
    clearTouchControls() {
      if (physics.clearTouchKeys) {
        physics.clearTouchKeys();
      }
    },
    setAnalogSteer(steer) {
      if (physics.setAnalogSteer) {
        physics.setAnalogSteer(steer);
      }
    },
    setSteeringSensitivity(scale) {
      if (physics.setSteeringSensitivity) {
        physics.setSteeringSensitivity(scale);
      }
    },
    triggerNitro() {
      if (physics.triggerNitroBoost) {
        const fired = physics.triggerNitroBoost();
        if (fired) {
          try {
            const vfx = ensureGarageNitroVfx();
            if (vfx) {
              vfx.setTier(mapFlameColorToTier(activeNitroFlameColor || 'blue'), true);
              vfx.setIntensity(1.0);
              if (typeof vfx.setInstantActive === 'function') {
                vfx.setInstantActive(true);
              } else {
                vfx.setActive(true);
              }
              vfx.triggerShiftFlame?.('up', 1.1);
              vfx.triggerShockwave?.(0.55);
              matchNitroWasActive = true;
            }
          } catch (_err) {
            // ignore VFX fallback
          }
          if (audioSynth.playNitroBoost) {
            audioSynth.playNitroBoost();
          }
          triggerHaptic(32);
        }
        return fired;
      }
      return false;
    },
    setCameraMode(mode) {
      setCameraMode(mode);
    },
    getCameraMode() {
      return activeCameraMode;
    },
    cycleCameraMode() {
      const nextMode = activeCameraMode === 1 ? 2 : activeCameraMode === 2 ? 4 : 1;
      setCameraMode(nextMode);
      return nextMode;
    },
    setAutopilot(val) {
      physics.setAutopilot(val);
    },
    setAutoGas(val) {
      if (physics.setAutoGas) {
        physics.setAutoGas(val);
      }
    },
    getAutoGas() {
      return physics.getAutoGas ? physics.getAutoGas() : true;
    },
    setGhostEnabled(val) {
      if (ghostManager) {
        ghostManager.setEnabled(val);
      }
    },
    getGhostEnabled() {
      return ghostManager ? ghostManager.isEnabled() : false;
    },
    toggleAudio() {
      const on = audioSynth.toggle();
      updateAudioButtonUI(on);
      return on;
    },
    setAudioEnabled(val) {
      const on = audioSynth.setEnabled(val);
      updateAudioButtonUI(on);
      return on;
    },
    isAudioEnabled() {
      return audioSynth.isEnabled ? audioSynth.isEnabled() : false;
    },
    unlockAudio() {
      if (audioSynth.setEnabled && !audioSynth.isEnabled?.()) {
        audioSynth.setEnabled(true, { userInitiated: false });
      }
      const running = audioSynth.unlock ? audioSynth.unlock() : false;
      if (audioSynth.setScreenContext) {
        audioSynth.setScreenContext(currentAppScreen);
      }
      return running;
    },
    setAudioVolumes(opts = {}) {
      if (typeof opts.muted === 'boolean') {
        const shouldEnable = !opts.muted;
        const on = audioSynth.setEnabled ? audioSynth.setEnabled(shouldEnable, { userInitiated: true }) : shouldEnable;
        updateAudioButtonUI(on);
      }
      if (audioSynth.setVolumes) {
        audioSynth.setVolumes({
          engineRaceSfx:
            typeof opts.engineRaceSfx === 'number' ? opts.engineRaceSfx / 100 : undefined,
          uiGarageSfx:
            typeof opts.uiGarageSfx === 'number' ? opts.uiGarageSfx / 100 : undefined,
        });
      }
    },
    setHapticsEnabled(val) {
      hapticsEnabledFlag = Boolean(val);
      if (typeof window !== 'undefined') {
        window.__theRaceHapticsEnabled = hapticsEnabledFlag;
      }
    },
    playSplashImpact() {
      if (audioSynth.playSplashImpact) {
        audioSynth.playSplashImpact();
      }
    },
    playUiClick(variant = 'click') {
      if (audioSynth.playUiClick) {
        audioSynth.playUiClick(variant);
      }
    },
    playCarRevPreview(kitId) {
      if (audioSynth.setEnabled && !audioSynth.isEnabled?.()) {
        audioSynth.setEnabled(true, { userInitiated: false });
      }
      if (audioSynth.setCarProfile && kitId) {
        audioSynth.setCarProfile(kitId);
      }
      if (audioSynth.playCarRevPreview) {
        audioSynth.playCarRevPreview(kitId);
      }
    },
    stopCarRevPreview() {
      if (audioSynth.stopCarRevPreview) {
        audioSynth.stopCarRevPreview();
      }
    },
    triggerUpgradePurchaseFeedback(_part = 'engine', _kitId, _isMaxUpgraded = false) {
      try {
        if (audioSynth.playUnlockChime) {
          audioSynth.playUnlockChime('upgrade');
        }
      } catch (err) {
        console.warn('[Audio] Upgrade chime warning:', err);
      }
    },
    triggerCarUnlockCeremony(_kitId) {
      try {
        if (audioSynth.playUnlockChime) {
          audioSynth.playUnlockChime('car');
        }
      } catch (err) {
        console.warn('[Audio] Unlock chime warning:', err);
      }
    },
    playVictoryVoice() {
      if (audioSynth.playVictoryVoice) {
        audioSynth.playVictoryVoice();
      }
    },
    playGameOverVoice() {
      if (audioSynth.playGameOverVoice) {
        audioSynth.playGameOverVoice();
      }
    },
    playEvilLaugh() {
      if (audioSynth.playEvilLaugh) {
        audioSynth.playEvilLaugh();
      }
    },
    playUnlockOrStuntVoice() {
      if (audioSynth.playUnlockOrStuntVoice) {
        audioSynth.playUnlockOrStuntVoice();
      }
    },
    setFrameRateLimit(fps) {
      targetFpsLimit = Number(fps) === 120 ? 120 : 60;
      lastRenderedFrameMs = 0;
    },
    setGraphicsQuality(tier) {
      applyGraphicsQualityTier(tier);
    },
    setDynamicCloudsWeather(enabled) {
      currentDynamicCloudsEnabled = Boolean(enabled);
      physicalSky.setDynamicCloudsEnabled(currentDynamicCloudsEnabled);
    },
    setSpeedLinesAndShake(enabled) {
      speedLinesAndShakeEnabled = Boolean(enabled);
      if (!speedLinesAndShakeEnabled) {
        camShakeTimer = 0.0;
      }
    },
    setGraphicsSettings(newSettings) {
      if (newSettings.visualQuality === 'performance' || newSettings.visualQuality === 'ultra') {
        settings.visualQuality = newSettings.visualQuality;
        const targetDpr = Math.min(window.devicePixelRatio || 1, qualityMaxDpr);
        currentPixelRatio = targetDpr;
        renderer.setPixelRatio(targetDpr);
      }
      if (typeof newSettings.bloomStrength === 'number') {
        const clampedBloom = Math.min(Math.max(0, newSettings.bloomStrength), 0.145);
        settings.bloomStrength = clampedBloom;
        postPassState.bloomStrength = clampedBloom;
        postPassState.bloomThreshold = Math.max(postPassState.bloomThreshold, 1.05);
        postPassState.bloomEnabled = currentGraphicsQuality !== 'low' && clampedBloom > 0.005;
        if (bloomPass) {
          bloomPass.strength = postPassState.bloomStrength;
          bloomPass.threshold = postPassState.bloomThreshold;
          bloomPass.enabled = postPassState.bloomEnabled;
        }
      }
      if (typeof newSettings.dofStrength === 'number') {
        settings.dofStrength = newSettings.dofStrength;
        postPassState.bokehEnabled = currentGraphicsQuality !== 'low' && newSettings.dofStrength > 0.01;
        if (bokehPass) bokehPass.enabled = postPassState.bokehEnabled;
      }
      if (typeof newSettings.lampIntensity === 'number') {
        settings.lampIntensity = newSettings.lampIntensity;
        renderer.toneMappingExposure = 0.68 + 0.08 * settings.lampIntensity;
      }
    },
    getGraphicsSettings() {
      return {
        bloomStrength: settings.bloomStrength,
        dofStrength: settings.dofStrength,
        lampIntensity: settings.lampIntensity,
        visualQuality: settings.visualQuality || 'performance',
      };
    },
    completeRaceDemo() {
      if (audioSynth.stopEngine) {
        audioSynth.stopEngine();
      }
      const l1 = 18.42;
      const l2 = 17.85;
      const l3 = 17.34;
      const total = l1 + l2 + l3;
      physics.state.lapTimes = [l1, l2, l3];
      physics.state.bestLapTime = l3;
      physics.state.totalRaceTime = total;
      physics.state.finishTotalTime = total;
      physics.state.raceFinished = true;
      physics.state.raceFinished = false;
      physics.state.autopilot = true;
      physics.state.raceClockActive = false;
      physics.state.boostActive = 2.0;
      if (audioSynth.playRaceFinishFanfare) {
        audioSynth.playRaceFinishFanfare();
      }
      for (const cb of raceFinishListeners) {
        cb({
          totalTime: total,
          bestLap: l3,
          lapTimes: [l1, l2, l3],
          finishRank: 1,
          driftScore: Math.round(physics.state.driftScore || 5400),
          eliminated: false,
          modeId: currentRaceMode,
          modeConfig: { ...currentModeConfig },
          rivalStandings:
            !currentModeConfig.hasRivals || !rivalsController
              ? []
              : rivalsController.getRivalsData(),
        });
      }
    },
    onTelemetry(cb) {
      telemetryListeners.add(cb);
      return () => telemetryListeners.delete(cb);
    },
    onOverheadTagsFrame(cb) {
      overheadTagListeners.add(cb);
      return () => overheadTagListeners.delete(cb);
    },
    onRaceFinish(cb) {
      raceFinishListeners.add(cb);
      return () => raceFinishListeners.delete(cb);
    },
  };

  let lastTelemetryEmitMs = 0;
  let lastEmittedCountdownStep = -1;
  let lastEmittedLap = -1;
  let renderLoopRafId = 0;
  let isRenderLoopPaused = false;

  function scheduleNextFrame() {
    if (isRenderLoopPaused || externalUiPaused || renderLoopRafId !== 0) return;
    renderLoopRafId = requestAnimationFrame(animate);
  }

  function pauseRenderLoop() {
    isRenderLoopPaused = true;
    if (renderLoopRafId !== 0) {
      cancelAnimationFrame(renderLoopRafId);
      renderLoopRafId = 0;
    }
  }

  function resumeRenderLoop() {
    if (externalUiPaused) return;
    if (!isRenderLoopPaused && renderLoopRafId !== 0) return;
    isRenderLoopPaused = false;
    lastRenderedFrameMs = 0;
    // Reset clock delta so resuming after browsing Tracks/Settings never causes a huge dt jump
    clock.getDelta();
    scheduleNextFrame();
  }

  function animate() {
    renderLoopRafId = 0;
    if (isRenderLoopPaused || externalUiPaused) return;
    if (!isScreenshotMode && targetFpsLimit <= 60) {
      const nowFrameMs = performance.now();
      const isShowroomScreen =
        currentAppScreen === 'GARAGE' ||
        currentAppScreen === 'MENU' ||
        currentAppScreen === 'SPLASH' ||
        currentAppScreen === 'MISSIONS';
      const minIntervalMs = isShowroomScreen ? 12.2 : 14.2;
      if (lastRenderedFrameMs > 0 && nowFrameMs - lastRenderedFrameMs < minIntervalMs) {
        scheduleNextFrame();
        return;
      }
      lastRenderedFrameMs = nowFrameMs;
    }
    let keepLoopRunning = true;
    try {
    const dt = isScreenshotMode ? 1 / 60 : Math.min(clock.getDelta(), 0.05);
    const elapsedTime =
      (isScreenshotMode ? screenshotFrameCounter / 60 : clock.getElapsedTime()) +
      requestedTimeOffset;

    const isGarageMode = !isScreenshotMode && currentAppScreen === 'GARAGE';
    const isHomeOutdoorMode =
      !isScreenshotMode &&
      (currentAppScreen === 'SPLASH' ||
        currentAppScreen === 'MENU' ||
        currentAppScreen === 'MISSIONS');

    if (isGarageMode || isHomeOutdoorMode) {
      const stageKey = isGarageMode ? 'GARAGE' : 'HOME';
      const stageChanged = lastStageMode !== stageKey;
      activeStageMode = isGarageMode ? 'garage' : 'lobby';
      // 2K Poly Haven Showroom HDRIs: lobby_studio.hdr (Lobby) & garage_workshop.hdr (Garage)
      if (!isSoftwareGl) {
        const showroomTargetDpr = Math.min(window.devicePixelRatio || 1, isMobileDevice ? 1.35 : 1.75);
        if (Math.abs(currentPixelRatio - showroomTargetDpr) > 0.02) {
          currentPixelRatio = showroomTargetDpr;
          renderer.setPixelRatio(currentPixelRatio);
        }
      }
      // Switch cleanly between Alpine Lobby Overlook (Passo Sera) and Bayform Performance Garage
      const activeStudioEnv =
        (isGarageMode
          ? showroomStudio.getGarageEnvTexture()
          : (alpineLobbyDeck.getActiveEnvTexture() || showroomStudio.getLobbyEnvTexture())) ||
        fallbackStudioEnvTex;
      if (isGarageMode && scene.environment !== activeStudioEnv) {
        scene.environment = activeStudioEnv;
        if (hdriManager && hdriManager.setShowroomEnvTexture && activeStudioEnv) {
          hdriManager.setShowroomEnvTexture(activeStudioEnv);
        }
      }
      if (isGarageMode) {
        // Bayform 3D room provides walls, ceiling LEDs, and frosted windows (dark slate fallback behind walls)
        showroomDarkBgColor.setHex(garageNightMode ? 0x050914 : 0x0a0e13);
        if (scene.background !== showroomDarkBgColor) {
          scene.background = showroomDarkBgColor;
        }
        scene.backgroundBlurriness = 0.0;
        scene.backgroundIntensity = 1.0;
        scene.backgroundRotation.y = 0.0;
        scene.fog = null;
        if (pitGarage.setWorkshopBackdropMode) pitGarage.setWorkshopBackdropMode(true);
        showroomStudio.setWorkshopBackdropMode(true);
      }
      if (stageChanged || showroomAtmosphereDirty) {
        if (hdriManager) hdriManager.setShowroomBoost(true);
        renderer.toneMapping = isGt7ToneMappingInstalled()
          ? THREE.CustomToneMapping
          : THREE.ACESFilmicToneMapping;
      }
      if (microKart.setWreckHazardBlink) microKart.setWreckHazardBlink(false, false);
      postPassState.bloomThreshold = 1.45;
      postPassState.bloomStrength =
        currentGraphicsQuality === 'low' ? 0.0 : Math.min(settings.bloomStrength ?? 0.012, 0.014);
      if (bloomPass) {
        bloomPass.threshold = postPassState.bloomThreshold;
        bloomPass.strength = postPassState.bloomStrength;
      }
      const viewW = Math.max(1, window.innerWidth || container?.clientWidth || 0);
      const viewH = Math.max(1, window.innerHeight || container?.clientHeight || 0);
      if (viewW > 0 && viewH > 0) {
        const expectedAspect = viewW / viewH;
        if (!Number.isFinite(camera.aspect) || Math.abs(camera.aspect - expectedAspect) > 0.01) {
          camera.aspect = expectedAspect;
          camera.updateProjectionMatrix();
          renderer.setSize(viewW, viewH);
        }
      }
      if (!Number.isFinite(turntableAngle)) {
        turntableAngle = isGarageMode ? HERO_GARAGE_TURNTABLE_ANGLE : HERO_LOBBY_TURNTABLE_ANGLE;
      }
      showroomGroup.visible = true;
      microKart.kartRoot.visible = true;
      microKart.chassisGroup.visible = true;
      alpineLobbyDeck.setVisible(!isGarageMode);
      bayformGarageRoom.setVisible(isGarageMode);
      showroomStudio.setVisible(false);
      pitGarage.rootGroup.visible = false;
      if (activeWorldMap) activeWorldMap.rootGroup.visible = false;
      if (powerupManager && powerupManager.rootGroup) powerupManager.rootGroup.visible = false;
      if (trackObstacleManager) trackObstacleManager.setVisible(false);
      if (civilianTrafficManager) civilianTrafficManager.setVisible(false);
      if (rivalsController && rivalsController.rootGroup) rivalsController.rootGroup.visible = false;
      if (vfxManager) vfxManager.setVisible(false);

      // Frame-rate-independent damped drag follow + dt-normalized release inertia + smooth auto-spin fade-in
      if (Math.abs(pendingShowroomRotateDelta) > 0.00001) {
        const dragFollowAlpha = 1.0 - Math.exp(-dt * 28.0);
        const dragStep = pendingShowroomRotateDelta * dragFollowAlpha;
        turntableAngle += dragStep;
        pendingShowroomRotateDelta -= dragStep;
        const instVel = THREE.MathUtils.clamp(dragStep / Math.max(dt, 0.008), -7.5, 7.5);
        const velSmoothAlpha = 1.0 - Math.exp(-dt * 18.0);
        turntableDragVel += (instVel - turntableDragVel) * velSmoothAlpha;
      } else {
        pendingShowroomRotateDelta = 0.0;
        if (isShowroomDragging) {
          // If user pauses finger on glass, bleed velocity quickly so lifting doesn't cause phantom spin
          turntableDragVel *= Math.exp(-dt * 14.0);
        } else if (Math.abs(turntableDragVel) > 0.001) {
          turntableAngle += turntableDragVel * dt;
          turntableDragVel *= Math.exp(-dt * 3.4);
        } else {
          turntableDragVel = 0.0;
        }
      }

      if (isShowroomDragging) {
        manualTurntableCooldown = 1.6;
      }

      // Classy front-3/4 pendulum sway ONLY inside Garage; immediately pauses when user touches/drags
      // and stays where the user placed it until re-entering Garage or switching cars.
      turntableAutoSpinBlend = 0.0;
      if (isGarageMode) {
        if (isShowroomDragging) {
          manualTurntableCooldown = 2.4;
          garageUserOrbited = true;
        } else if (manualTurntableCooldown > 0) {
          manualTurntableCooldown = Math.max(0.0, manualTurntableCooldown - dt);
        } else if (!garageUserOrbited) {
          if (garageFocusPart === 'spoiler') {
            // Rear 3/4 facing +Z camera cleanly (zero roof/windshield crossing)
            const SPOILER_SHOWCASE_TURNTABLE_ANGLE = -GARAGE_HERO_OFFSET_YAW + Math.PI - 0.42;
            const rawDiff = SPOILER_SHOWCASE_TURNTABLE_ANGLE - turntableAngle;
            const wrappedDiff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            turntableAngle += wrappedDiff * (1.0 - Math.exp(-dt * 5.0));
          } else if (garageFocusPart === 'plate') {
            // Clean dead-center rear bumper angle for crisp License Plate reading
            const PLATE_SHOWCASE_TURNTABLE_ANGLE = -GARAGE_HERO_OFFSET_YAW + Math.PI;
            const rawDiff = PLATE_SHOWCASE_TURNTABLE_ANGLE - turntableAngle;
            const wrappedDiff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            turntableAngle += wrappedDiff * (1.0 - Math.exp(-dt * 5.2));
          } else if (garageFocusPart === 'nitro') {
            // Low rear-3/4 showcasing twin lower diffuser exhausts & flames
            const NITRO_SHOWCASE_TURNTABLE_ANGLE = -GARAGE_HERO_OFFSET_YAW + Math.PI + 0.30;
            const rawDiff = NITRO_SHOWCASE_TURNTABLE_ANGLE - turntableAngle;
            const wrappedDiff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            turntableAngle += wrappedDiff * (1.0 - Math.exp(-dt * 5.2));
          } else if (garageFocusPart === 'rims' || garageFocusPart === 'calipers') {
            // Side profile (~-82° yaw): car's left face (+X) points straight toward camera (+Z) for crisp wheel/spoke inspection
            const RIMS_SHOWCASE_TURNTABLE_ANGLE = -GARAGE_HERO_OFFSET_YAW - Math.PI * 0.5 + 0.14;
            const rawDiff = RIMS_SHOWCASE_TURNTABLE_ANGLE - turntableAngle;
            const wrappedDiff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            turntableAngle += wrappedDiff * (1.0 - Math.exp(-dt * 6.2));
          } else if (garageFocusPart === 'glow') {
            // Low front-3/4 hero angle showcasing full chassis stance and floor underglow pool
            const GLOW_SHOWCASE_TURNTABLE_ANGLE = -GARAGE_HERO_OFFSET_YAW + THREE.MathUtils.degToRad(38);
            const rawDiff = GLOW_SHOWCASE_TURNTABLE_ANGLE - turntableAngle;
            const wrappedDiff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            turntableAngle += wrappedDiff * (1.0 - Math.exp(-dt * 5.2));
          } else if (garageFocusPart === 'upgrades' || garageFocusPart === 'engine' || garageFocusPart === 'turbo') {
            const UPGRADES_SHOWCASE_TURNTABLE_ANGLE = -1.38;
            const rawDiff = UPGRADES_SHOWCASE_TURNTABLE_ANGLE - turntableAngle;
            const wrappedDiff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            turntableAngle += wrappedDiff * (1.0 - Math.exp(-dt * 4.4));
          } else if (garageFocusPart === 'default') {
            // Smooth front-3/4 pendulum sway oscillating gently between 22° and 42° yaw
            garageSwayPhase = (garageSwayPhase + GARAGE_SWAY_SPEED_RAD_S * dt) % (Math.PI * 2);
            const swayDeg = GARAGE_SWAY_CENTER_DEG + GARAGE_SWAY_AMP_DEG * Math.sin(garageSwayPhase);
            const targetAngle = -GARAGE_HERO_OFFSET_YAW + THREE.MathUtils.degToRad(swayDeg);
            const rawDiff = targetAngle - turntableAngle;
            const wrappedDiff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            turntableAngle += wrappedDiff * (1.0 - Math.exp(-dt * 6.0));
          }
        }
      } else if (manualTurntableCooldown > 0) {
        manualTurntableCooldown = Math.max(0.0, manualTurntableCooldown - dt);
      }
      // Static parked showroom car on seamless satin-matte slate floor (zero spinning turntable disc!)
      showroomPlatform.visible = false;
      showroomCarShadowDisc.visible = false;

      if (showroomPreviewBounce > 0) {
        showroomPreviewBounce = Math.max(0.0, showroomPreviewBounce - dt * 3.2);
      }
      // Smooth subtle yaw settle glide on Lobby car switch; zero sideways pop-in in Garage!
      const settleYawOffset = isGarageMode ? 0.0 : Math.sin(showroomPreviewBounce * Math.PI * 0.5) * 0.085;
      const bounceOffset = 0.0;

      if (microKart.setIdleShowroomMode) microKart.setIdleShowroomMode(true, true);
      microKart.setCockpitRoadOnly(false);
      const activeShowroomScale = isGarageMode ? 0.72 : 0.98;
      microKart.kartRoot.scale.setScalar(activeShowroomScale);

      // Measure active vehicle's 3D bounding box so Supercars, SUVs, and the 6.8m Cargo Box Truck all frame cleanly
      const carBounds = microKart.getActiveCarBounds
        ? microKart.getActiveCarBounds()
        : { width: 0.0094, height: 0.0062, length: 0.0212, minY: 0.0 };
      const carLen = carBounds.length || 0.0212;
      const effectiveCarLen = carLen * activeShowroomScale;
      const heightRatio = Math.max(1.0, (carBounds.height * activeShowroomScale) / 0.0062);
      const lengthRatio = Math.max(1.0, effectiveCarLen / 0.0212);
      const widthRatio = Math.max(1.0, (carBounds.width * activeShowroomScale) / 0.0094);
      const spanScale = isGarageMode
        ? Math.max(heightRatio * 1.12, lengthRatio * 1.05, widthRatio * 1.05)
        : Math.max(heightRatio * 1.08, lengthRatio * 1.04);
      // Dynamically fit Garage/Lobby directional shadow camera tightly around active vehicle for crisp tyres & underbody shadows
      if (isGarageMode) {
        showroomOverheadDirLight.position.set(0.006, 0.088, 0.020);
      }
      const targetShadowHalf = isGarageMode
        ? THREE.MathUtils.clamp(effectiveCarLen * 0.72, 0.010, 0.020)
        : THREE.MathUtils.clamp(carLen * 0.85, 0.015, 0.028);
      if (Math.abs(targetShadowHalf - lastShowroomShadowHalf) > 0.0004 || Math.abs(effectiveCarLen - lastShowroomShadowCarLen) > 0.0004) {
        lastShowroomShadowHalf = targetShadowHalf;
        lastShowroomShadowCarLen = effectiveCarLen;
        const lightDist = showroomOverheadDirLight.position.length();
        showroomOverheadDirLight.shadow.camera.left = -targetShadowHalf;
        showroomOverheadDirLight.shadow.camera.right = targetShadowHalf;
        showroomOverheadDirLight.shadow.camera.top = targetShadowHalf;
        showroomOverheadDirLight.shadow.camera.bottom = -targetShadowHalf;
        showroomOverheadDirLight.shadow.camera.near = Math.max(0.02, lightDist - effectiveCarLen * 1.4);
        showroomOverheadDirLight.shadow.camera.far = lightDist + effectiveCarLen * 1.8;
        showroomOverheadDirLight.shadow.normalBias = effectiveCarLen * 0.0014;
        showroomOverheadDirLight.shadow.bias = -0.00012;
        showroomOverheadDirLight.shadow.radius = 1.8;
        showroomOverheadDirLight.shadow.camera.updateProjectionMatrix();
        if (stageChanged) {
          garageShadowDirty = true;
          lobbyShadowDirty = true;
        }
      }
      const heightLift = Math.max(0.0, (carBounds.height * activeShowroomScale) - 0.0045);

      // Keep front wheels cleanly straight in Garage close-ups (zero oscillating fender poke)
      // and subtly poised in Lobby overlook.
      microKart.kartRoot.rotation.set(0, turntableAngle + GARAGE_HERO_OFFSET_YAW - settleYawOffset, 0);
      microKart.chassisGroup.rotation.set(0, 0, 0);
      microKart.chassisGroup.position.y = 0.0;
      microKart.updateWheels(dt, 0.0, isHomeOutdoorMode ? 0.05 : 0.0);

      // Measure active car assembly's real vertex-accurate world min.y AFTER wheel/camber transforms
      // (excluding shadow quads, floating accessories, and transparent overlays) and snap flush to floor
      const carOffsetX = 0.0;
      const deckSurfaceOffset = isGarageMode ? 0.0 : (alpineLobbyDeck.getDeckSurfaceLocalY?.() || 0.0);
      const targetWorldFloorY = 0.088 + deckSurfaceOffset;
      const activeRoot = microKart.getActiveCarAssemblyRoot?.();
      const groundCacheKey = `${stageKey}:${currentPlayerCarId}:${activeShowroomScale.toFixed(2)}`;
      if (groundCacheKey !== lastGroundedCarKey) {
        if (groundedOffsetCache.has(groundCacheKey)) {
          cachedCarGroundOffsetY = groundedOffsetCache.get(groundCacheKey);
          lastGroundedCarKey = groundCacheKey;
        } else if (activeRoot) {
          microKart.kartRoot.position.set(carOffsetX, targetWorldFloorY, 0.22);
          microKart.chassisGroup.position.y = 0.0;
          microKart.kartRoot.updateWorldMatrix(true, true);
          let minWorldY = Infinity;
          activeRoot.traverse((obj) => {
            if (!obj.isMesh || !obj.visible) return;
            if (obj.userData?.isContactShadow || obj.userData?.isContactShadowRig || obj.userData?.carZone === 'ignore') return;
            let p = obj.parent;
            while (p && p !== activeRoot) {
              if (p.userData?.isContactShadowRig || p.userData?.isContactShadow || p.userData?.carZone === 'ignore') return;
              const pLow = String(p.name || '').toLowerCase();
              if (pLow.includes('shadow') || pLow.includes('spoiler') || pLow.includes('plate') || pLow.includes('neon')) return;
              p = p.parent;
            }
            const n = String(obj.name || '').toLowerCase();
            if (
              n.includes('shadow') ||
              n.includes('pool') ||
              n.includes('halo') ||
              n.includes('glow') ||
              n.includes('neon') ||
              n.includes('plate') ||
              n.includes('spoiler') ||
              n.includes('wing') ||
              n.includes('widetire')
            ) {
              return;
            }
            const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
            if (mat && (mat.transparent && mat.depthWrite === false)) return;
            if (mat && mat.isMeshBasicMaterial && mat.transparent) return;
            const posAttr = obj.geometry?.attributes?.position;
            if (posAttr && posAttr.count > 0) {
              const m = obj.matrixWorld.elements;
              for (let i = 0; i < posAttr.count; i++) {
                const vx = posAttr.getX(i);
                const vy = posAttr.getY(i);
                const vz = posAttr.getZ(i);
                const wy = m[1] * vx + m[5] * vy + m[9] * vz + m[13];
                if (wy < minWorldY && Number.isFinite(wy)) {
                  minWorldY = wy;
                }
              }
            } else {
              _groundTempBox.setFromObject(obj);
              if (!_groundTempBox.isEmpty() && Number.isFinite(_groundTempBox.min.y)) {
                minWorldY = Math.min(minWorldY, _groundTempBox.min.y);
              }
            }
          });
          if (!Number.isFinite(minWorldY)) {
            _groundTempBox.setFromObject(activeRoot);
            if (!_groundTempBox.isEmpty() && Number.isFinite(_groundTempBox.min.y)) {
              minWorldY = _groundTempBox.min.y;
            }
          }
          if (Number.isFinite(minWorldY)) {
            const rawDelta = targetWorldFloorY + SHOWROOM_TYRE_CLEARANCE_Y - minWorldY;
            cachedCarGroundOffsetY = THREE.MathUtils.clamp(rawDelta, -0.004, 0.008);
            groundedOffsetCache.set(groundCacheKey, cachedCarGroundOffsetY);
            lastGroundedCarKey = groundCacheKey;
            console.info(
              `[ShowroomGrounding] ${stageKey} ${currentPlayerCarId} (scale=${activeShowroomScale.toFixed(2)}): floorWorldY=${targetWorldFloorY.toFixed(5)}, clearance=${SHOWROOM_TYRE_CLEARANCE_Y.toFixed(5)}, measuredVertexMinY=${minWorldY.toFixed(5)}, snappedKartY=${(targetWorldFloorY + cachedCarGroundOffsetY).toFixed(5)} (localOffset=${cachedCarGroundOffsetY.toFixed(5)})`
            );
          }
        } else {
          cachedCarGroundOffsetY = THREE.MathUtils.clamp(
            -(carBounds.minY || 0.0) * activeShowroomScale + SHOWROOM_TYRE_CLEARANCE_Y,
            -0.0025,
            0.0028
          );
        }
      }
      microKart.kartRoot.position.set(carOffsetX, targetWorldFloorY + cachedCarGroundOffsetY + bounceOffset, 0.22);
      if (microKart.sparkPoints) microKart.sparkPoints.visible = false;
      if (microKart.driftSmokeMesh) microKart.driftSmokeMesh.visible = false;

      orbitControls.enabled = false;
      const isPortraitScreen = camera.aspect < 0.95;
      // Ensure near/far planes never clip scaled Bayform garage room or Alpine Lobby deck
      const targetShowroomNear = 0.0008;
      const targetShowroomFar = 2.0;
      const targetShowroomFov = isGarageMode
        ? (isPortraitScreen ? 54.0 : 40.0)
        : (isPortraitScreen ? 58.0 : 46.0);
      if (
        Math.abs(camera.fov - targetShowroomFov) > 0.12 ||
        Math.abs(camera.near - targetShowroomNear) > 0.0002 ||
        Math.abs(camera.far - targetShowroomFar) > 0.05
      ) {
        camera.fov = targetShowroomFov;
        camera.near = targetShowroomNear;
        camera.far = targetShowroomFar;
        camera.updateProjectionMatrix();
      }
      applyGarageViewOffset(false);
      if (isPortraitScreen) {
        const portraitPull = THREE.MathUtils.clamp((0.95 - camera.aspect) / 0.55, 0.0, 1.0);
        if (isGarageMode) {
          if (garageFocusPart === 'rims' || garageFocusPart === 'calipers') {
            // Crisp low side close-up framing the front-left wheel, spokes & caliper (never the grille)
            microKart.kartRoot.updateMatrixWorld(true);
            const flX = (carBounds.width || 0.0094) * 0.43;
            const flY = (carBounds.height || 0.0062) * 0.24;
            const flZ = (carBounds.length || 0.0212) * 0.305;
            _showroomLookTarget.set(flX, flY, flZ);
            _showroomCamTarget.set(flX + 0.0155, flY + 0.0008, flZ + 0.0022);
            microKart.kartRoot.localToWorld(_showroomLookTarget);
            microKart.kartRoot.localToWorld(_showroomCamTarget);
          } else if (garageFocusPart === 'spoiler') {
            // Safe +Z side rear 3/4 showcase highlighting trunk & proportionally scaled wing
            _showroomCamTarget.set(0.0024, 0.088 + 0.0052 + heightLift * 0.28, 0.220 + 0.0242);
            _showroomLookTarget.set(0.0, 0.088 + 0.0030 + heightLift * 0.22, 0.220);
          } else if (garageFocusPart === 'plate') {
            // Crisp rear bumper close-up for License Plate ('SAM') and style switching
            _showroomCamTarget.set(0.0, 0.088 + 0.0028 + heightLift * 0.16, 0.220 + 0.0176);
            _showroomLookTarget.set(0.0, 0.088 + 0.0018 + heightLift * 0.12, 0.220 + 0.0040);
          } else if (garageFocusPart === 'nitro') {
            // Low rear-3/4 diffuser angle for twin exhaust flame previews
            _showroomCamTarget.set(-0.0026, 0.088 + 0.0026 + heightLift * 0.14, 0.220 + 0.0222);
            _showroomLookTarget.set(0.0, 0.088 + 0.0016 + heightLift * 0.10, 0.220 + 0.0020);
          } else if (garageFocusPart === 'glow') {
            // Low front-3/4 framing both the chassis stance and ground underglow pool (outside bounding sphere)
            _showroomCamTarget.set(-0.0020, 0.088 + 0.0031 + heightLift * 0.14, 0.220 + 0.0290);
            _showroomLookTarget.set(0.0, 0.088 + 0.0018 + heightLift * 0.12, 0.220);
          } else if (garageFocusPart === 'upgrades' || garageFocusPart === 'engine' || garageFocusPart === 'turbo') {
            // Symmetrical dead-center low front hero angle above single slim bottom upgrade card row
            _showroomCamTarget.set(0.0, 0.088 + 0.0040 + heightLift * 0.22, 0.220 + 0.0268);
            _showroomLookTarget.set(0.0, 0.088 + 0.0028 + heightLift * 0.18, 0.220);
          } else {
            // Dead-center symmetrical portrait Bayform hero camera: level horizon, full car inside bay + 3 LED strips + back window
            const camY = (garageDrawerOpen ? 0.0928 : (0.088 + 0.0044)) + heightLift * 0.25;
            const lookY = (garageDrawerOpen ? 0.0910 : (0.088 + 0.0033)) + heightLift * 0.20;
            const distZ = 0.0274;
            _showroomCamTarget.set(0.0, camY, 0.220 + distZ);
            _showroomLookTarget.set(0.0, lookY, 0.220);
          }
        } else {
          // Closer, lower 3/4 portrait hero angle while keeping full mountain peaks, sky, lamppost & railing uncropped
          const baseDistZ = 0.0445 + portraitPull * 0.0095;
          _showroomCamTarget.set(-0.0025, 0.088 + 0.0124 + heightLift * 0.38, 0.220 + baseDistZ);
          _showroomLookTarget.set(-0.0005, 0.088 + 0.0052 + heightLift * 0.32, 0.220 - 0.0038);
        }
      } else if (isHomeOutdoorMode) {
        // Closer, lower 3/4 Passo Sera hero angle keeping car prominent + lamppost top, railings, mountain peaks & sky uncropped
        _showroomCamTarget.set(-0.0042, 0.088 + 0.0110 + heightLift * 0.38, 0.220 + 0.0385);
        _showroomLookTarget.set(-0.0010, 0.088 + 0.0046 + heightLift * 0.32, 0.220 - 0.0045);
      } else {
        // Smart In-Room Focus Camera Presets (landscape) inside Bayform room
        if (garageFocusPart === 'rims' || garageFocusPart === 'calipers') {
          // Crisp low side close-up framing the front-left wheel arch, spokes & caliper (never the grille)
          microKart.kartRoot.updateMatrixWorld(true);
          const flX = (carBounds.width || 0.0094) * 0.43;
          const flY = (carBounds.height || 0.0062) * 0.24;
          const flZ = (carBounds.length || 0.0212) * 0.305;
          _showroomLookTarget.set(flX, flY, flZ);
          _showroomCamTarget.set(flX + 0.0128, flY + 0.0007, flZ + 0.0018);
          microKart.kartRoot.localToWorld(_showroomLookTarget);
          microKart.kartRoot.localToWorld(_showroomCamTarget);
        } else if (garageFocusPart === 'spoiler') {
          // Safe +Z side rear 3/4 showcase highlighting trunk & proportionally scaled wing
          _showroomCamTarget.set(0.0022, 0.088 + 0.0050 + heightLift * 0.28, 0.220 + 0.0234);
          _showroomLookTarget.set(0.0, 0.088 + 0.0028 + heightLift * 0.22, 0.220);
        } else if (garageFocusPart === 'plate') {
          // Crisp rear bumper close-up for License Plate ('SAM') and style switching
          _showroomCamTarget.set(0.0, 0.088 + 0.0026 + heightLift * 0.16, 0.220 + 0.0160);
          _showroomLookTarget.set(0.0, 0.088 + 0.0017 + heightLift * 0.12, 0.220 + 0.0038);
        } else if (garageFocusPart === 'nitro') {
          // Low rear-3/4 diffuser angle for twin exhaust flame previews
          _showroomCamTarget.set(-0.0024, 0.088 + 0.0025 + heightLift * 0.14, 0.220 + 0.0212);
          _showroomLookTarget.set(0.0, 0.088 + 0.0016 + heightLift * 0.10, 0.220 + 0.0020);
        } else if (garageFocusPart === 'glow') {
          // Low front-3/4 framing both the chassis stance and ground underglow pool (outside bounding sphere)
          _showroomCamTarget.set(-0.0020, 0.088 + 0.0030 + heightLift * 0.14, 0.220 + 0.0282);
          _showroomLookTarget.set(0.0, 0.088 + 0.0017 + heightLift * 0.12, 0.220);
        } else if (garageFocusPart === 'upgrades' || garageFocusPart === 'engine' || garageFocusPart === 'turbo') {
          // Symmetrical dead-center low front hero angle framing car cleanly above slim card row
          _showroomCamTarget.set(0.0, 0.088 + 0.0038 + heightLift * 0.22, 0.220 + 0.0262);
          _showroomLookTarget.set(0.0, 0.088 + 0.0028 + heightLift * 0.18, 0.220);
        } else if (garageDrawerOpen) {
          // Dead-center symmetrical Customize / Paint / Livery / Tint hero camera with generous bay margin
          _showroomCamTarget.set(0.0, 0.088 + 0.0042 + heightLift * 0.25, 0.220 + 0.0266);
          _showroomLookTarget.set(0.0, 0.088 + 0.0030 + heightLift * 0.20, 0.220);
        } else {
          // Dead-center symmetrical landscape Bayform hero camera (X=0, level horizon, zero roll)
          _showroomCamTarget.set(0.0, 0.088 + 0.0044 + heightLift * 0.25, 0.220 + 0.0270);
          _showroomLookTarget.set(0.0, 0.088 + 0.0033 + heightLift * 0.20, 0.220);
        }
      }
      // Strictly keep Garage camera INSIDE Bayform room walls (never behind a wall or clipped)
      if (isGarageMode && bayformGarageRoom.clampCameraInside) {
        _showroomCamTarget.sub(showroomGroup.position);
        bayformGarageRoom.clampCameraInside(_showroomCamTarget);
        _showroomCamTarget.add(showroomGroup.position);
      }

      if (stageChanged) {
        camCurrentPos.copy(_showroomCamTarget);
        camCurrentLookAt.copy(_showroomLookTarget);
        lastStageMode = stageKey;
      } else {
        const camLerp = 1.0 - Math.exp(-dt * 8.0);
        if (isGarageMode) {
          // Bounding-sphere-safe arc transition around car center so camera never clips through roof or windshield
          const carCx = carOffsetX;
          const carCy = targetWorldFloorY + (carBounds.height || 0.0062) * activeShowroomScale * 0.45;
          const carCz = 0.220;
          const bsRadius =
            Math.hypot(
              (carBounds.width || 0.0094) * 0.5,
              (carBounds.height || 0.0062) * 0.5,
              (carBounds.length || 0.0212) * 0.5
            ) * activeShowroomScale;
          const minSafeR = bsRadius * 1.48;

          const curDx = camCurrentPos.x - carCx;
          const curDz = camCurrentPos.z - carCz;
          const tgtDx = _showroomCamTarget.x - carCx;
          const tgtDz = _showroomCamTarget.z - carCz;
          const curR = Math.hypot(curDx, curDz);
          const tgtR = Math.hypot(tgtDx, tgtDz);
          const curA = Math.atan2(curDx, curDz);
          const tgtA = Math.atan2(tgtDx, tgtDz);
          const dA = Math.atan2(Math.sin(tgtA - curA), Math.cos(tgtA - curA));

          if (Math.abs(dA) > 0.35 || curR < minSafeR) {
            const nextA = curA + dA * camLerp;
            const nextR = Math.max(minSafeR, THREE.MathUtils.lerp(curR, tgtR, camLerp));
            const nextY = THREE.MathUtils.lerp(camCurrentPos.y, _showroomCamTarget.y, camLerp);
            camCurrentPos.set(
              carCx + Math.sin(nextA) * nextR,
              Math.max(nextY, targetWorldFloorY + 0.0018),
              carCz + Math.cos(nextA) * nextR
            );
          } else {
            camCurrentPos.lerp(_showroomCamTarget, camLerp);
            const ndx = camCurrentPos.x - carCx;
            const ndy = camCurrentPos.y - carCy;
            const ndz = camCurrentPos.z - carCz;
            const nd = Math.hypot(ndx, ndy, ndz);
            if (nd > 1e-6 && nd < minSafeR) {
              const push = minSafeR / nd;
              camCurrentPos.set(carCx + ndx * push, carCy + ndy * push, carCz + ndz * push);
            }
          }
          if (bayformGarageRoom.clampCameraInside) {
            camCurrentPos.sub(showroomGroup.position);
            bayformGarageRoom.clampCameraInside(camCurrentPos);
            camCurrentPos.add(showroomGroup.position);
          }
        } else {
          camCurrentPos.lerp(_showroomCamTarget, camLerp);
        }
        camCurrentLookAt.lerp(_showroomLookTarget, camLerp);
      }
      camera.up.set(0, 1, 0);
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);

      // Heavy 3D reveal camera sweeps removed for zero-lag mobile UX

      // Tick live NitroBoostVFX flames ONLY while on the NITRO tab; kill immediately otherwise
      if (isGarageMode && garageNitroVfx) {
        if (garageFocusPart !== 'nitro') {
          stopGarageNitroPreview();
        } else {
          if (garageNitroBurstTimer > 0) {
            garageNitroBurstTimer = Math.max(0.0, garageNitroBurstTimer - dt);
            if (garageNitroBurstTimer <= 0.0) {
              garageNitroVfx.stopImmediate?.();
            }
          }
          garageNitroVfx.setViewportHeight(renderer.domElement.height || 720);
          garageNitroVfx.update(dt, 0.0);
        }
      }

      if (!isGarageMode) {
        alpineLobbyDeck.update(dt, camera.position, true, scene, renderer);
      } else {
        showroomStudio.update(elapsedTime);
      }
      setCarEnvironmentMode('showroom', 1.0);
      updatePlayerTyreLook(dt, 0.0, false, false, true, 0.0);
      windscreenWater.setMode('off');
      weatherSystem.setVisible(false);
      physicalSky.setVisible(false);
      rainFx.setVisible(false);
      headlightCones.update(_headlightEmitters, 0, 0, 0, 0, 0.2, false);
      tyreSpray.clear();
      if (ghostManager) ghostManager.ghostRoot.visible = false;
      if (audioSynth.setRainAmbience) audioSynth.setRainAmbience(0.0);
      const needsShowroomToneSync = stageChanged || showroomAtmosphereDirty;
      if (needsShowroomToneSync) {
        if (isGarageMode && atmosphere.applyMapAtmospherePreset) {
          atmosphere.applyMapAtmospherePreset(
            currentMapId,
            true,
            scene,
            renderer,
            currentWeather,
            dt,
            false,
            currentTimeOfDay,
            currentSeason
          );
        }
        showroomAtmosphereDirty = false;
      }
      // Smooth 0.4s Garage Day/Night lerp (Bayform Garage only; Lobby uses 3-preset alpineLobbyDeck)
      const targetNightMix = isGarageMode && garageNightMode ? 1.0 : 0.0;
      if (Math.abs(garageNightMix - targetNightMix) > 0.0005) {
        const nightStep = dt / 0.4;
        garageNightMix =
          targetNightMix > garageNightMix
            ? Math.min(1.0, garageNightMix + nightStep)
            : Math.max(0.0, garageNightMix - nightStep);
      } else {
        garageNightMix = targetNightMix;
      }
      const nMix = garageNightMix;
      const revealDim = 0.0;
      const revealSpot = 0.0;
      const ambientDimMult = 1.0;

      bayformGarageRoom.setNightMix(nMix);
      bayformGarageRoom.setRevealDim?.(0.0);
      if (!isGarageMode) {
        // Hide Garage studio directional lights so Alpine Lobby deck rig owns 100% of outdoor lighting
        showroomOverheadDirLight.visible = false;
        showroomOverheadSculptSpot.visible = false;
        showroomRevealSpot.visible = false;
        showroomKeyLight.visible = false;
        showroomFillLight.visible = false;
        showroomRimLight.visible = false;
        showroomUnderFill.visible = false;
        showroomNightRimL.visible = false;
        showroomNightRimR.visible = false;
        showroomNightOverheadRim.visible = false;
        nightUnderglowGroup.visible = false;
        if (atmosphere.hemiLight) atmosphere.hemiLight.intensity = 0.0;
      } else {
        showroomOverheadDirLight.visible = true;
        showroomOverheadSculptSpot.visible = true;
        showroomKeyLight.visible = true;
        showroomFillLight.visible = true;
        showroomRimLight.visible = true;
        showroomUnderFill.visible = true;
        const dayEnvIntensity = GARAGE_ENV_INTENSITY;
        renderer.toneMappingExposure =
          THREE.MathUtils.lerp(SHOWROOM_HALL_EXPOSURE, 0.78, nMix) * (1.0 - 0.14 * revealDim);
        scene.environmentIntensity = THREE.MathUtils.lerp(dayEnvIntensity, 0.56, nMix) * ambientDimMult;
        if (atmosphere.hemiLight) {
          atmosphere.hemiLight.intensity = THREE.MathUtils.lerp(0.28, 0.08, nMix) * ambientDimMult;
        }
        showroomOverheadDirLight.intensity = THREE.MathUtils.lerp(0.76, 0.72, nMix) * ambientDimMult;
        showroomOverheadSculptSpot.intensity = THREE.MathUtils.lerp(0.22, 0.42, nMix) * ambientDimMult;
        showroomKeyLight.intensity = THREE.MathUtils.lerp(0.48, 0.34, nMix) * ambientDimMult;
        showroomFillLight.intensity = THREE.MathUtils.lerp(0.36, 0.14, nMix) * ambientDimMult;
        showroomRimLight.intensity = THREE.MathUtils.lerp(0.84, 0.62, nMix) * ambientDimMult;
        showroomUnderFill.intensity = THREE.MathUtils.lerp(0.014, 0.018, nMix);
        showroomRevealSpot.visible = false;
        showroomRevealSpot.intensity = 0.0;
        // Crisp cool overhead/side rim lights carve heroic supercar silhouettes against the moody dark studio
        if (nMix > 0.005) {
          showroomNightRimL.visible = true;
          showroomNightRimR.visible = true;
          showroomNightOverheadRim.visible = true;
          showroomNightRimL.intensity = 1.18 * nMix * (1.0 + 0.15 * revealSpot);
          showroomNightRimR.intensity = 1.18 * nMix * (1.0 + 0.15 * revealSpot);
          showroomNightOverheadRim.intensity = 1.52 * nMix * (1.0 + 0.15 * revealSpot);
        } else {
          showroomNightRimL.visible = false;
          showroomNightRimR.visible = false;
          showroomNightOverheadRim.visible = false;
        }
        nightUnderglowGroup.visible = false;
      }
      prevGarageNightMix = nMix;
      if (microKart.setShowroomNightMix) {
        const carNightVal = isGarageMode ? nMix : lobbyPreset === 'night' ? 1.0 : lobbyPreset === 'sunset' ? 0.35 : 0.0;
        microKart.setShowroomNightMix(carNightVal, true);
      }
      if (microKart.setHeadlightIntensity) {
        microKart.setHeadlightIntensity(0.0, true);
      }
      if (microKart.setHeadlightProximityFactor) {
        microKart.setHeadlightProximityFactor(1.0, true);
      }
      postPassState.bokehEnabled = false;
      if (bokehPass) bokehPass.enabled = false;
    } else if (!isScreenshotMode && currentAppScreen === 'EVENTS') {
      // Strictly never run race simulation, traffic, or engine audio on Mode Selection screen!
      scene.fog = null;
      applyGarageViewOffset(false);
      if (audioSynth.stopEngine) audioSynth.stopEngine();
      return;
    } else {
      activeStageMode = 'race';
      if (lastStageMode !== 'RACE') {
        lastStageMode = 'RACE';
        if (activeWorldMap && activeWorldMap.managesSkyAndFog && activeWorldMap.getFogConfig) {
          const alpineFog = activeWorldMap.getFogConfig();
          if (alpineFog && Number.isFinite(alpineFog.density)) {
            scene.fog = new THREE.FogExp2(alpineFog.color, alpineFog.density);
          }
          renderer.toneMappingExposure = 1.0;
        } else {
          scene.fog = null;
        }
        if (Math.abs(camera.far - 12.0) > 0.1 || Math.abs(camera.near - 0.002) > 0.0002) {
          camera.near = 0.002;
          camera.far = 12.0;
          camera.updateProjectionMatrix();
        }
        applyGarageViewOffset(false);
        garageNightMix = 0.0;
        scene.backgroundBlurriness = 0.0;
        scene.backgroundIntensity = 1.0;
        scene.backgroundRotation.y = 0.0;
        if (!scene.background || !scene.background.isColor) {
          scene.background = outdoorFallbackBgColor.clone();
        }
        if (pitGarage.setWorkshopBackdropMode) pitGarage.setWorkshopBackdropMode(false);
        showroomStudio.setWorkshopBackdropMode(false);
        showroomOverheadDirLight.intensity = 0.68;
        showroomOverheadSculptSpot.intensity = 0.18;
        showroomKeyLight.intensity = 0.46;
        showroomFillLight.intensity = 0.36;
        showroomRimLight.intensity = 0.82;
        showroomUnderFill.visible = true;
        showroomUnderFill.intensity = 0.014;
        if (pitGarage.overheadSoftboxLight) {
          pitGarage.overheadSoftboxLight.intensity = 0.10;
        }
        showroomNightRimL.visible = false;
        showroomNightRimR.visible = false;
        showroomNightOverheadRim.visible = false;
        showroomNightRimL.intensity = 0.0;
        showroomNightRimR.intensity = 0.0;
        showroomNightOverheadRim.intensity = 0.0;
        nightUnderglowGroup.visible = false;
        for (let i = 0; i < showroomNightUnderglowLights.length; i++) {
          showroomNightUnderglowLights[i].visible = false;
          showroomNightUnderglowLights[i].intensity = 0.0;
        }
        if (microKart.setShowroomNightMix) {
          microKart.setShowroomNightMix(0.0);
        }
        if (!isSoftwareGl && Math.abs(currentPixelRatio - qualityMaxDpr) > 0.02) {
          currentPixelRatio = qualityMaxDpr;
          renderer.setPixelRatio(currentPixelRatio);
        }
      }
      if (hdriManager) hdriManager.setShowroomBoost(false);
      const alpineSkyEnvOnly = Boolean(activeWorldMap && activeWorldMap.managesSkyAndFog);
      const alpinePanoEnv = alpineSkyEnvOnly ? getAlpinePanoramaEnvTex(activeWorldMap) : null;
      const customTodEnv = alpinePanoEnv || getCustomOutdoorEnvTexForTod(currentTimeOfDay, currentWeather);
      const activeLiveProbeEnv =
        !alpineSkyEnvOnly && liveReflectionProbe ? liveReflectionProbe.getEnvTexture() : null;
      const desiredOutdoorEnv = activeLiveProbeEnv || customTodEnv;
      if (desiredOutdoorEnv && scene.environment !== desiredOutdoorEnv) {
        scene.environment = desiredOutdoorEnv;
      }
      const hdrGlow = getHdrGlowConfig(currentTimeOfDay, currentWeather, currentGraphicsQuality);
      postPassState.bloomEnabled = hdrGlow.bloomEnabled;
      postPassState.bloomThreshold = hdrGlow.bloomThreshold;
      postPassState.bloomStrength = hdrGlow.bloomStrength;
      if (bloomPass) {
        bloomPass.enabled = hdrGlow.bloomEnabled;
        bloomPass.threshold = hdrGlow.bloomThreshold;
        bloomPass.strength = hdrGlow.bloomStrength;
        bloomPass.radius = hdrGlow.bloomRadius;
      }
      if (microKart.setIdleShowroomMode) {
        microKart.setIdleShowroomMode(currentAppScreen !== 'RACE');
      }
      showroomGroup.visible = false;
      alpineLobbyDeck.setVisible(false);
      bayformGarageRoom.setVisible(false);
      showroomStudio.setVisible(false);
      pitGarage.rootGroup.visible = false;
      if (activeWorldMap) {
        activeWorldMap.rootGroup.visible = true;
        activeWorldMap.update(elapsedTime, physics.state.position, physics.state, audioSynth);
      }
      if (powerupManager && powerupManager.rootGroup) powerupManager.rootGroup.visible = true;
      if (trackObstacleManager) trackObstacleManager.setVisible(true);
      if (civilianTrafficManager) civilianTrafficManager.setVisible(true);
      if (rivalsController && rivalsController.rootGroup) {
        rivalsController.rootGroup.visible = Boolean(currentModeConfig.hasRivals);
      }
      if (vfxManager) {
        vfxManager.setVisible(currentAppScreen === 'RACE' || (currentAppScreen === 'GAMEOVER' && physics.state.crashFrozen));
      }
      if (microKart.sparkPoints) {
        microKart.sparkPoints.visible = currentAppScreen === 'RACE';
      }
      if (microKart.driftSmokeMesh) {
        microKart.driftSmokeMesh.visible = false;
      }

      // Compute simulation timeScale:
      // - 0.055s hit-stop punch on Knockdown impact
      // - 0.65s dramatic 0.38x Knockdown Side-Angle Slow-Mo
      // - Full 1.0x explosive ramp jump speed (NO slow-mo penalty on launches!)
      // - Cinematic Victory Finish uses 0.30x slow-motion
      if (stuntCamState.cooldown > 0) {
        stuntCamState.cooldown = Math.max(0.0, stuntCamState.cooldown - dt);
      }
      if (knockdownCamState.cooldown > 0) {
        knockdownCamState.cooldown = Math.max(0.0, knockdownCamState.cooldown - dt);
      }

      // Real-time (unscaled `dt`) timers for Knockdown Combo (12s), 0.45s Anti-Double-Count Cooldown,
      // Attacker Momentum Surge, 0.95s Player Wreck Tumble -> 1.0s Cyan Hologram Auto-Respawn & Shattered Glass!
      if ((physics.state.knockdownComboTimer || 0.0) > 0.0) {
        physics.state.knockdownComboTimer = Math.max(0.0, physics.state.knockdownComboTimer - dt);
        if (physics.state.knockdownComboTimer <= 0.0) {
          physics.state.knockdownComboCount = 0;
        }
      }
      if ((physics.state.knockdownFlashTimer || 0.0) > 0.0) {
        physics.state.knockdownFlashTimer = Math.max(0.0, physics.state.knockdownFlashTimer - dt);
      }
      if ((physics.state.knockdownTriggerCooldown || 0.0) > 0.0) {
        physics.state.knockdownTriggerCooldown = Math.max(
          0.0,
          physics.state.knockdownTriggerCooldown - dt
        );
      }
      if ((physics.state.takedownSurgeTimer || 0.0) > 0.0) {
        physics.state.takedownSurgeTimer = Math.max(0.0, physics.state.takedownSurgeTimer - dt);
        if (physics.state.takedownSurgeTimer <= 0.0) {
          physics.state.takedownSpeedFloor = 0.0;
        }
      }
      if ((physics.state.knockdownStabilizeTimer || 0.0) > 0.0) {
        physics.state.knockdownStabilizeTimer = Math.max(
          0.0,
          physics.state.knockdownStabilizeTimer - dt
        );
      }
      if ((physics.state.shatteredGlassTimer || 0.0) > 0.0) {
        physics.state.shatteredGlassTimer = Math.max(0.0, physics.state.shatteredGlassTimer - dt);
      }
      if ((physics.state.wallWreckRealTimer || 0.0) > 0.0) {
        physics.state.wallWreckRealTimer = Math.max(0.0, physics.state.wallWreckRealTimer - dt);
        if (physics.state.wallWreckRealTimer <= 0.0) {
          // Immediately transition to clean 1.1s center-road auto-respawn with visible flashing cyan hologram!
          physics.state.wallRespawnHoloTimer = 1.10;
          physics.state.isSkyEdgeFall = false;
          physics.state.spinoutTimer = 0.0;
          physics.state.hopHeight = 0.0;
          physics.state.hopVel = 0.0;
          physics.state.rampPitch = 0.0;
          physics.state.rampRoll = 0.0;
          physics.state.isAirborne = false;
          physics.state.lateralOffset = 0.0;
          physics.state.lateralVel = 0.0;
        }
      } else if ((physics.state.wallRespawnHoloTimer || 0.0) > 0.0) {
        physics.state.wallRespawnHoloTimer = Math.max(
          0.0,
          physics.state.wallRespawnHoloTimer - dt
        );
      }

      let simTimeScale = 1.0;
      if (physics.state.crashFrozen) {
        simTimeScale = 0.0;
        physics.state.speed = 0.0;
        physics.state.lateralVel = 0.0;
        if (cinematicFinishState.active) {
          cinematicFinishState.elapsed += dt;
          cinematicFinishState.timeScale = 0.25;
        }
      } else if ((physics.state.hitStopTimer || 0.0) > 0.0) {
        physics.state.hitStopTimer = Math.max(0.0, physics.state.hitStopTimer - dt);
        simTimeScale = 0.06;
      } else if (cinematicFinishState.active) {
        stuntCamState.active = false;
        knockdownCamState.active = false;
        cinematicFinishState.elapsed += dt;
        const isTrafficCrashFinish = Boolean(cinematicFinishState.payload?.trafficCrash);
        const finishProgress = THREE.MathUtils.clamp(
          cinematicFinishState.elapsed / Math.max(0.1, cinematicFinishState.duration),
          0.0,
          1.0
        );
        const isP1Win =
          !isTrafficCrashFinish &&
          (cinematicFinishState.payload?.finishRank || 1) === 1 &&
          !cinematicFinishState.payload?.eliminated;
        const slowT = THREE.MathUtils.smoothstep(finishProgress, 0.0, 0.30);
        simTimeScale = isTrafficCrashFinish
          ? 0.0
          : THREE.MathUtils.lerp(1.0, isP1Win ? 0.34 : 0.42, slowT);
        cinematicFinishState.timeScale = simTimeScale;

        // Fire 3 staggered celebratory twin-side golden & electric-cyan firework spark fountains on P1 Victory!
        if (isP1Win && vfxManager && vfxManager.spawnNitroPickupBurst) {
          const waveTimes = [0.06, 0.62, 1.25];
          const waveIdx = cinematicFinishState.fireworkWaveIndex || 0;
          if (waveIdx < waveTimes.length && cinematicFinishState.elapsed >= waveTimes[waveIdx]) {
            cinematicFinishState.fireworkWaveIndex = waveIdx + 1;
            const carSt = physics.state;
            const fwdLead = 0.012 + waveIdx * 0.005;
            const sideSpan = 0.0115;
            const liftH = 0.0045 + waveIdx * 0.0014;
            const leftBurstPos = carSt.position
              .clone()
              .addScaledVector(carSt.tangent, fwdLead)
              .addScaledVector(carSt.right, -sideSpan)
              .addScaledVector(carSt.normal, liftH);
            const rightBurstPos = carSt.position
              .clone()
              .addScaledVector(carSt.tangent, fwdLead)
              .addScaledVector(carSt.right, sideSpan)
              .addScaledVector(carSt.normal, liftH);
            vfxManager.spawnNitroPickupBurst(leftBurstPos, carSt.normal, 0xfacc15, 0xfef08a);
            vfxManager.spawnNitroPickupBurst(rightBurstPos, carSt.normal, 0x38bdf8, 0xfef08a);
          }
        }
      } else if (knockdownCamState.active) {
        knockdownCamState.elapsed += dt;
        if (knockdownCamState.elapsed >= knockdownCamState.duration) {
          knockdownCamState.active = false;
          knockdownCamState.cooldown = 0.25;
          knockdownCamState.targetRival = null;
        } else {
          // Deep 0.22x cinematic slow-motion during the 0.95s crash sequence, smoothly ramping back to 1.0x at exit!
          const exitT = THREE.MathUtils.smoothstep(
            knockdownCamState.elapsed / knockdownCamState.duration,
            0.80,
            1.0
          );
          simTimeScale = THREE.MathUtils.lerp(0.22, 1.0, exitT);
        }
      } else if (stuntCamState.active) {
        stuntCamState.elapsed += dt;
        if (stuntCamState.elapsed >= stuntCamState.duration) {
          stuntCamState.active = false;
          stuntCamState.cooldown = 1.2;
        }
      }
      const simDt = dt * simTimeScale;

      // 0. Step Formula 1 5-Light Start Countdown if active
      stepF1StartCountdown(isScreenshotMode ? 0.0 : dt);

      // 1. Step 60FPS Banked Spline Physics
      const st = physics.stepPhysics(simDt);

      // Trigger expanding 3D Sonic Boom shockwave ring behind the car on 4X Mega Overdrive ignition!
      if (st.justTriggeredOverdrive) {
        st.justTriggeredOverdrive = false;
        if (vfxManager && vfxManager.spawnSonicBoomRing) {
          vfxManager.spawnSonicBoomRing(st.position, st.tangent, st.normal);
        }
        if (currentAppScreen === 'RACE') {
          triggerHaptic(34);
        }
      }

      // Subtle mobile haptic on drift entry
      if (st.justStartedDrift) {
        st.justStartedDrift = false;
        if (currentAppScreen === 'RACE') {
          triggerHaptic(14);
        }
      }

      // 1B. Step AI rivals (with 55m forward obstacle avoidance), Track Ramps, and Dynamic Road Obstacles
      const currentRank =
        !currentModeConfig.hasRivals
          ? 1
          : rivalsController.update(simDt, st, powerupManager, audioSynth, trackObstacleManager);
      const activeRivalsList = !currentModeConfig.hasRivals ? [] : rivalsController.rivals;
      powerupManager.update(
        simDt,
        st,
        activeRivalsList,
        audioSynth,
        currentRank,
        vfxManager
      );
      if (trackObstacleManager) {
        trackObstacleManager.update(
          simDt,
          st,
          activeRivalsList,
          physics,
          rivalsController,
          audioSynth,
          vfxManager
        );
      }
      if (civilianTrafficManager) {
        const trafficDt =
          physics.state.crashFrozen || cinematicFinishState.payload?.trafficCrash
            ? dt * 0.25
            : simDt;
        civilianTrafficManager.update(
          trafficDt,
          st,
          physics,
          audioSynth,
          vfxManager,
          triggerFatalTrafficCrash
        );
      }

      // Asphalt Blackout Knockdown Trigger -> Launch 0.95s Unobstructed 0.22x Slow-Mo Cam + Debris + Dark Smoke + Instant HUD Flash!
      if (st.justTriggeredKnockdown) {
        st.justTriggeredKnockdown = false;
        const victimRival =
          rivalsController && Array.isArray(rivalsController.rivals)
            ? rivalsController.rivals.find((r) => r.id === st.knockdownRivalId) || null
            : null;
        if (victimRival && vfxManager) {
          if (vfxManager.spawnWreckDebris) {
            vfxManager.spawnWreckDebris(
              victimRival.position,
              st.normal,
              victimRival.color || '#ef4444',
              32
            );
          }
          if (vfxManager.spawnCollisionSparks) {
            vfxManager.spawnCollisionSparks(victimRival.position, st.normal, 36, 1.35);
          }
          if (vfxManager.spawnWreckSmokeBurst) {
            vfxManager.spawnWreckSmokeBurst(victimRival.position, 10);
          }
        }
        if (
          currentAppScreen === 'RACE' &&
          !cinematicFinishState.active &&
          !isScreenshotMode &&
          knockdownCamState.cooldown <= 0.0
        ) {
          knockdownCamState.active = true;
          knockdownCamState.mode = 'knockdown';
          knockdownCamState.elapsed = 0.0;
          knockdownCamState.duration = 0.95;
          knockdownCamState.targetRival = victimRival;
          knockdownCamState.side = st.knockdownSide || 1;
          if (victimRival && victimRival.position) {
            knockdownCamState.savedTargetPos.copy(victimRival.position);
          } else {
            knockdownCamState.savedTargetPos.copy(st.position);
          }
        }
        camShakeTimer = Math.max(camShakeTimer, 0.30);
        camShakeIntensity = Math.max(camShakeIntensity, 0.88);
        if (currentAppScreen === 'RACE') {
          triggerHaptic([38, 18, 46]);
        }
        // Flush telemetry immediately on impact frame so 0.07s dark pulse & KNOCKDOWN xN flash with zero latency!
        lastTelemetryEmitMs = 0;
      }

      // Re-sync 3D world pose & quaternion after rival collisions and jump ramps
      if (physics.syncPoseFromSpline) {
        physics.syncPoseFromSpline();
      }

      // Trigger full-speed sweeping air camera direction toggle & flyby whoosh on Mega-Air ramp launches
      if (
        currentAppScreen === 'RACE' &&
        !cinematicFinishState.active &&
        !st.countdownLocked &&
        !st.raceFinished &&
        !stuntCamState.active &&
        stuntCamState.cooldown <= 0 &&
        ((st.stuntType && (st.hopHeight || 0) > 0.0018) ||
          ((st.hopHeight || 0) > 0.0052 && (st.hopVel || 0) > 0.012))
      ) {
        stuntCamState.active = true;
        stuntCamState.elapsed = 0.0;
        stuntCamState.duration = 1.65;
        stuntCamState.side = -stuntCamState.side;
        if (audioSynth.playFlybyWhoosh) {
          audioSynth.playFlybyWhoosh({ volume: 0.96, playbackRate: 1.16, cooldownMs: 300 });
        }
      }

      // Touchdown Juice: deep bass thud, 0.15s suspension compression squash, 4-wheel sparks & crisp clean-landing surge!
      // Asphalt-style Nitro Risk-Reward: ZERO automatic free Nitro refill from ramp jumps.
      if (st.justLanded) {
        const landedStuntType = st.completedStuntType;
        st.completedStuntType = null;
        const wasBigStunt = Boolean(landedStuntType) || Boolean(st.justLandedStunt) || stuntCamState.active;
        st.justLanded = false;
        st.justLandedStunt = false;
        if (stuntCamState.active) {
          stuntCamState.active = false;
          stuntCamState.cooldown = 1.2;
        }
        st.landingCompression = 1.0;

        const topMult = st.topSpeedMultiplier || 1.0;
        if (st.justClearedSplitGap || landedStuntType === 'split_gap') {
          st.justClearedSplitGap = false;
          st.cornerExitSurgeTimer = Math.max(st.cornerExitSurgeTimer || 0.0, 0.85);
          st.speed = Math.max(
            st.speed,
            Math.min(st.speed + 0.018 * topMult, 0.214 * topMult)
          );
          st.driftScore = Math.round((st.driftScore || 0) + 650);
          const gapTitle = splineData?.splitGapConfig?.title || 'SPLIT GAP';
          st.stuntCalloutText = `${gapTitle} CLEARED · +650`;
          st.stuntCalloutType = 'gap_clear';
          st.stuntCalloutTimer = 1.95;
          st.actionBanner = 'GAP CLEARED!';
          st.actionBannerColor = '#38bdf8';
          st.actionBannerTimer = 1.45;
          if (audioSynth.playStuntLandingChime) {
            audioSynth.playStuntLandingChime('flatspin');
          }
        } else if (landedStuntType === 'barrel') {
          // Clean wheels-down touchdown momentum surge (zero free Nitro charge)
          st.cornerExitSurgeTimer = Math.max(st.cornerExitSurgeTimer || 0.0, 0.75);
          st.speed = Math.max(
            st.speed,
            Math.min(st.speed + 0.020 * topMult, 0.214 * topMult)
          );
          st.stuntCalloutText = 'BARREL ROLL · MEGA AIR';
          st.stuntCalloutType = 'barrel';
          st.stuntCalloutTimer = 1.85;
          st.actionBanner = 'BARREL ROLL · CLEAN LANDING';
          st.actionBannerColor = '#fbbf24';
          st.actionBannerTimer = 1.45;
          if (audioSynth.playStuntLandingChime) {
            audioSynth.playStuntLandingChime('barrel');
          }
        } else if (landedStuntType === 'flatspin' || wasBigStunt) {
          st.cornerExitSurgeTimer = Math.max(st.cornerExitSurgeTimer || 0.0, 0.65);
          st.speed = Math.max(
            st.speed,
            Math.min(st.speed + 0.016 * topMult, 0.208 * topMult)
          );
          st.stuntCalloutText = '360° FLAT SPIN · MEGA AIR';
          st.stuntCalloutType = 'flatspin';
          st.stuntCalloutTimer = 1.80;
          st.actionBanner = '360° FLAT SPIN · CLEAN LANDING';
          st.actionBannerColor = '#00f0ff';
          st.actionBannerTimer = 1.40;
          if (audioSynth.playStuntLandingChime) {
            audioSynth.playStuntLandingChime('flatspin');
          }
        }

        if (audioSynth.playLandingThud) {
          audioSynth.playLandingThud(wasBigStunt ? 1.2 : 0.9);
        }
        if (vfxManager && vfxManager.spawnLandingBurst) {
          vfxManager.spawnLandingBurst(
            st.position,
            st.normal,
            st.right,
            st.tangent,
            microKart.kartRoot.scale.x || 0.49
          );
        }
        camShakeTimer = Math.max(camShakeTimer, wasBigStunt ? 0.26 : 0.16);
        camShakeIntensity = Math.max(camShakeIntensity, wasBigStunt ? 0.88 : 0.52);
        if (currentAppScreen === 'RACE') {
          triggerHaptic(wasBigStunt ? 44 : 22);
        }
      }

      // Step 2A: Short Landing on rough Emergency Catch-Ramp (~95 KMH penalty + heavy impact feedback!)
      if (st.justHitCatchRamp) {
        st.justHitCatchRamp = false;
        st.stuntCalloutText = 'SHORT LANDING · CATCH RAMP';
        st.stuntCalloutType = 'catch_ramp';
        st.stuntCalloutTimer = 1.65;
        if (audioSynth.playLandingThud) {
          audioSynth.playLandingThud(1.35);
        }
        if (audioSynth.playRailImpact) {
          audioSynth.playRailImpact(0.75);
        }
        if (vfxManager && vfxManager.spawnLandingBurst) {
          vfxManager.spawnLandingBurst(
            st.position,
            st.normal,
            st.right,
            st.tangent,
            microKart.kartRoot.scale.x || 0.49
          );
        }
        camShakeTimer = Math.max(camShakeTimer, 0.32);
        camShakeIntensity = Math.max(camShakeIntensity, 0.92);
        if (currentAppScreen === 'RACE') {
          triggerHaptic([35, 25, 45]);
        }
      }

      // Step 2A: Fast 0.85s Holographic Track-Recovery Respawn after falling into a Split-Road Chasm
      if (st.justStartedChasmRecovery) {
        st.justStartedChasmRecovery = false;
        st.stuntCalloutText = 'CHASM FALL · HOLO RECOVERY';
        st.stuntCalloutType = 'chasm_recovery';
        st.stuntCalloutTimer = 1.25;
        if (audioSynth.playFlybyWhoosh) {
          audioSynth.playFlybyWhoosh({ volume: 0.85, playbackRate: 1.4, cooldownMs: 200 });
        }
        camShakeTimer = Math.max(camShakeTimer, 0.28);
        camShakeIntensity = Math.max(camShakeIntensity, 0.65);
        if (currentAppScreen === 'RACE') {
          triggerHaptic([28, 20, 28]);
        }
      }

      // Asphalt Blackout Player High-Speed Guardrail Wreck (>= 168 KMH at >= 38 deg):
      // -> 0.95s 0.22x slow-mo unobstructed crash camera + blackout vignette/letterbox + shattered glass + dark smoke + debris
      // -> followed by clean 1.0s center-road auto-respawn with visible flashing cyan holographic effect!
      if (st.justTriggeredWallWreck) {
        st.justTriggeredWallWreck = false;
        st.stuntCalloutText = 'WRECKED!';
        st.stuntCalloutType = 'wall_wreck';
        st.stuntCalloutTimer = 1.15;
        if (vfxManager) {
          if (vfxManager.spawnWreckDebris) {
            vfxManager.spawnWreckDebris(
              st.position,
              st.normal,
              currentPlayerPaintHex || '#ef4444',
              34
            );
          }
          if (vfxManager.spawnCollisionSparks) {
            vfxManager.spawnCollisionSparks(st.position, st.normal, 36, 1.35);
          }
          if (vfxManager.spawnWreckSmokeBurst) {
            vfxManager.spawnWreckSmokeBurst(st.position, 12);
          }
        }
        if (
          currentAppScreen === 'RACE' &&
          !cinematicFinishState.active &&
          !isScreenshotMode
        ) {
          knockdownCamState.active = true;
          knockdownCamState.mode = 'player_wreck';
          knockdownCamState.elapsed = 0.0;
          knockdownCamState.duration = 0.95;
          knockdownCamState.targetRival = null;
          knockdownCamState.side = st.wallWreckSide || 1;
          knockdownCamState.savedTargetPos.copy(st.position);
        }
        if (audioSynth.playRailImpact) {
          audioSynth.playRailImpact(1.0);
        }
        if (audioSynth.playExplosion) {
          audioSynth.playExplosion();
        }
        if (audioSynth.playLandingThud) {
          audioSynth.playLandingThud(1.25);
        }
        camShakeTimer = Math.max(camShakeTimer, 0.38);
        camShakeIntensity = Math.max(camShakeIntensity, 0.96);
        if (currentAppScreen === 'RACE') {
          triggerHaptic([50, 22, 50]);
        }
        // Flush telemetry immediately so the 0.07s dark impact pulse, blackout & shattered glass flash on impact frame!
        lastTelemetryEmitMs = 0;
      }

      // 1C. Elimination Mode Knockout Countdown (20s initial grace period, then every 15s)
      if (
        currentAppScreen === 'RACE' &&
        currentRaceMode === 'elimination' &&
        !st.countdownLocked &&
        !st.raceFinished &&
        !cinematicFinishState.active &&
        !eliminationState.triggeredFinish
      ) {
        eliminationState.timer = Math.max(0.0, eliminationState.timer - simDt);
        if (eliminationState.timer <= 0.0) {
          const elimRes = rivalsController.eliminateLastPlace(st);
          eliminationState.remainingRacers = elimRes.remainingRacers;
          if (elimRes.playerEliminated) {
            eliminationState.triggeredFinish = true;
            st.actionBanner = 'ELIMINATED!';
            st.actionBannerColor = '#f43f5e';
            st.actionBannerTimer = 2.4;
            st.cameraShake = 0.85;
            triggerHaptic([45, 30, 60]);
            if (audioSynth.playExplosion) {
              audioSynth.playExplosion();
            }
            if (audioSynth.playEvilLaugh) {
              audioSynth.playEvilLaugh();
            }
            const totalElapsed = Math.max(1.0, st.totalRaceTime || st.currentLapTime || 0);
            const bestLapNow = st.bestLapTime ?? Math.max(1.0, st.currentLapTime || totalElapsed);
            const elimStandings = rivalsController ? rivalsController.getRivalsData() : [];
            const elimRank = Math.max(2, elimRes.remainingRacers);
            triggerImmediateModeFinish(
              {
                totalTime: totalElapsed,
                bestLap: bestLapNow,
                lapTimes: st.lapTimes.slice(),
                finishRank: elimRank,
                driftScore: Math.round(st.driftScore || 0),
                eliminated: true,
                modeId: 'elimination',
                rivalStandings: elimStandings,
                raceNitroCount: st.raceNitroCount || 0,
                raceShockwaveCount: st.raceShockwaveCount || 0,
                raceDriftMeters: Math.round(st.raceDriftMeters || 0),
                raceLongestDriftSec: Number((st.raceLongestDriftSec || 0).toFixed(2)),
                raceTopSpeedKmh: st.raceTopSpeedKmh || 0,
                raceHeavyWallImpacts: st.raceHeavyWallImpacts || 0,
                ...buildPhase4BTelemetryFields(st, elimRank, elimStandings),
              },
              false
            );
          } else if (elimRes.eliminatedRivalName) {
            if (audioSynth.playExplosion) {
              audioSynth.playExplosion();
            }
            st.cameraShake = 0.45;
            if (elimRes.remainingRacers <= 1) {
              eliminationState.triggeredFinish = true;
              st.actionBanner = 'LAST CAR STANDING!';
              st.actionBannerColor = '#facc15';
              st.actionBannerTimer = 2.5;
              const totalElapsed = Math.max(1.0, st.totalRaceTime || st.currentLapTime || 0);
              const bestLapNow = st.bestLapTime ?? Math.max(1.0, st.currentLapTime || totalElapsed);
              const elimWinStandings = rivalsController ? rivalsController.getRivalsData() : [];
              triggerImmediateModeFinish(
                {
                  totalTime: totalElapsed,
                  bestLap: bestLapNow,
                  lapTimes: st.lapTimes.slice(),
                  finishRank: 1,
                  driftScore: Math.round(st.driftScore || 0),
                  eliminated: false,
                  modeId: 'elimination',
                  rivalStandings: elimWinStandings,
                  raceNitroCount: st.raceNitroCount || 0,
                  raceShockwaveCount: st.raceShockwaveCount || 0,
                  raceDriftMeters: Math.round(st.raceDriftMeters || 0),
                  raceLongestDriftSec: Number((st.raceLongestDriftSec || 0).toFixed(2)),
                  raceTopSpeedKmh: st.raceTopSpeedKmh || 0,
                  raceHeavyWallImpacts: st.raceHeavyWallImpacts || 0,
                  ...buildPhase4BTelemetryFields(st, 1, elimWinStandings),
                },
                true
              );
            } else {
              st.actionBanner = `ELIMINATED: ${elimRes.eliminatedRivalName}!`;
              st.actionBannerColor = '#f97316';
              st.actionBannerTimer = 2.2;
              eliminationState.timer = 15.0;
            }
          } else {
            eliminationState.timer = 15.0;
          }
        }
      }

      // 1D. Ghost Car completely removed (keep 3D hologram hidden at all times)
      if (ghostManager && ghostManager.ghostRoot) {
        ghostManager.ghostRoot.visible = false;
      }
      const ghostResult = { active: false, position: null, deltaSec: null };

      // Play distinct drift-exit turbo pop when auto-carve drift releases a boost tier
      if ((st.justFiredDriftBoostTier || 0) > 0) {
        if (audioSynth.playDriftBoostPop) {
          audioSynth.playDriftBoostPop(st.justFiredDriftBoostTier);
        }
        if (currentAppScreen === 'RACE') {
          triggerHaptic(20);
        }
        st.justFiredDriftBoostTier = 0;
      }

      // Drain collision impact queue -> spawn bright orange/yellow contact sparks & punchy micro shake
      if (st.pendingImpactCount > 0 && st.pendingImpacts) {
        for (let i = 0; i < st.pendingImpactCount; i++) {
          const imp = st.pendingImpacts[i];
          if (vfxManager) {
            vfxManager.spawnCollisionSparks(imp.pos, imp.normal, 26, imp.severity);
          }
          if (speedLinesAndShakeEnabled) {
            camShakeTimer = Math.max(camShakeTimer, 0.14);
            camShakeIntensity = Math.max(
              camShakeIntensity,
              THREE.MathUtils.clamp((imp.severity || 0.0) * 0.48, 0.0, 0.72)
            );
          }
        }
        st.pendingImpactCount = 0;
      }

      if ((st.cameraShake || 0) > 0) {
        if (speedLinesAndShakeEnabled) {
          camShakeTimer = Math.max(camShakeTimer, 0.14);
          camShakeIntensity = Math.max(
            camShakeIntensity,
            THREE.MathUtils.clamp(st.cameraShake, 0.0, 0.72)
          );
        }
        st.cameraShake = 0.0;
      }

      // 2. Sync Micro-Kart Transform, Wheels, Exhaust Flames & Pooled Drift/Skid/Spark/RainSpray VFX
      if (cinematicFinishState.active && !cinematicFinishState.payload?.trafficCrash) {
        st.boostActive = Math.max(st.boostActive || 0.0, 0.85);
      }
      microKart.kartRoot.position.copy(st.position);
      microKart.kartRoot.quaternion.copy(st.quaternion);
      if (trafficCrashRecoilState.active) {
        trafficCrashRecoilState.elapsed = Math.min(
          trafficCrashRecoilState.duration,
          trafficCrashRecoilState.elapsed + dt
        );
        const u = trafficCrashRecoilState.elapsed / Math.max(0.1, trafficCrashRecoilState.duration);
        const recoilCurve = 1.0 - Math.pow(1.0 - u, 2.4);
        const hopArc = Math.sin(Math.min(1.0, u * 1.45) * Math.PI) * 0.0019;
        const backPush = recoilCurve * 0.0038;
        const sidePush = recoilCurve * trafficCrashRecoilState.impactSide * 0.0028;
        microKart.kartRoot.position
          .addScaledVector(st.tangent, -backPush)
          .addScaledVector(st.right, sidePush)
          .addScaledVector(st.normal, hopArc);

        const spinYaw = recoilCurve * trafficCrashRecoilState.impactSide * 1.15;
        const impactPitch = Math.sin(Math.min(1.0, u * 1.6) * Math.PI) * 0.14;
        const impactRoll =
          Math.sin(Math.min(1.0, u * 1.35) * Math.PI) * -trafficCrashRecoilState.impactSide * 0.20;
        _crashRecoilEuler.set(impactPitch, spinYaw, impactRoll, 'YXZ');
        _crashRecoilQuat.setFromEuler(_crashRecoilEuler);
        microKart.kartRoot.quaternion.multiply(_crashRecoilQuat);

        // Flush built-in car hazard lights blinking + subtle rising hood smoke while wrecked on the road (ZERO extra boxes)
        if (microKart.setWreckHazardBlink) {
          microKart.setWreckHazardBlink(true, Math.floor(elapsedTime * 2.4) % 2 === 0);
        }
        if (vfxManager && vfxManager.spawnHoodSmokeWisp) {
          wreckHoodSmokeAccum += dt;
          if (wreckHoodSmokeAccum >= 0.16) {
            wreckHoodSmokeAccum = 0.0;
            _wreckHoodPos
              .copy(microKart.kartRoot.position)
              .addScaledVector(st.normal, 0.0022);
            vfxManager.spawnHoodSmokeWisp(_wreckHoodPos);
          }
        }
      } else if (microKart.setWreckHazardBlink) {
        microKart.setWreckHazardBlink(false, false);
      }
      // Keep player's car 100% VISIBLE during center-road auto-respawn with a flashing cyan holographic effect!
      if (!microKart.kartRoot.visible) {
        microKart.kartRoot.visible = true;
      }
      const holoRespawnIntensity =
        (st.wallRespawnHoloTimer || 0.0) > 0.0
          ? THREE.MathUtils.clamp((st.wallRespawnHoloTimer || 0.0) / 0.25, 0.28, 1.0)
          : (st.chasmRecoveryTimer || 0.0) > 0.0
            ? THREE.MathUtils.clamp((st.chasmRecoveryTimer || 0.0) / 0.25, 0.28, 1.0)
            : 0.0;
      if (microKart.setHologramRespawnIntensity) {
        microKart.setHologramRespawnIntensity(holoRespawnIntensity, elapsedTime);
      }
      microKart.updateWheels(simDt, st.speed, st.steerAngle);
      microKart.updateKartVisuals(simDt, st);

      const headLevel = getHeadlightLevelForTimeOfDay(currentTimeOfDay, currentWeather);
      if (microKart.setHeadlightIntensity) {
        microKart.setHeadlightIntensity(headLevel, false);
      }
      // 3. Apply Phase 1A GT7 Tone Mapping, Physical Sky + Clouds, Wet Asphalt Sheen & GPU Rain Streaks
      const alpineManagesSky = Boolean(activeWorldMap && activeWorldMap.managesSkyAndFog);
      if (alpineManagesSky && activeWorldMap.setCamera) {
        activeWorldMap.setCamera(camera);
      }
      const enableAlpineCarShadow = urlParams.get('shadow') !== '0';
      if (alpineManagesSky && activeWorldMap.getLightConfig) {
        const lc = activeWorldMap.getLightConfig();
        if (lc) {
          if (atmosphere.sunLight) {
            atmosphere.sunLight.visible = true;
            atmosphere.sunLight.color.setHex(lc.sunColor);
            atmosphere.sunLight.intensity = lc.sunIntensity;
            atmosphere.sunLight.castShadow = enableAlpineCarShadow && !isSoftwareGl && currentGraphicsQuality !== 'low';
            if (Array.isArray(lc.sunDir) && lc.sunDir.length === 3) {
              atmosphere.sunLight.position.set(lc.sunDir[0], lc.sunDir[1], lc.sunDir[2]);
              if (atmosphere.syncSunDirection) {
                atmosphere.syncSunDirection(lc.sunDir[0], lc.sunDir[1], lc.sunDir[2]);
              }
            } else {
              atmosphere.sunLight.position.set(0.45, 0.72, -0.55);
              if (atmosphere.syncSunDirection) atmosphere.syncSunDirection(0.45, 0.72, -0.55);
            }
            if (atmosphere.setSunShadowExtent) {
              // Tight car-only ortho frustum (~22m) with scale-correct bias/normalBias (~4.1cm, Round 6 §3!)
              atmosphere.setSunShadowExtent(0.038, -0.0004, 0.00014, 0.55, 1.25, 1.8);
            }
          }
          if (atmosphere.hemiLight) {
            atmosphere.hemiLight.visible = true;
            atmosphere.hemiLight.color.setHex(lc.hemiSky);
            atmosphere.hemiLight.groundColor.setHex(lc.hemiGround);
            atmosphere.hemiLight.intensity = lc.hemiIntensity;
          }
          if (atmosphere.goldenFillLight) atmosphere.goldenFillLight.visible = false;
          if (atmosphere.rimLight) atmosphere.rimLight.visible = false;
          if (atmosphere.windowGlowLight) atmosphere.windowGlowLight.visible = false;
          if (atmosphere.lampKeyLight) atmosphere.lampKeyLight.visible = false;
          if (atmosphere.lampGlowPoint) atmosphere.lampGlowPoint.visible = false;
          if (Number.isFinite(lc.envIntensity)) {
            scene.environmentIntensity = lc.envIntensity;
          }
          if (Number.isFinite(lc.exposure)) {
            renderer.toneMappingExposure = lc.exposure;
          }
          if (activeWorldMap.setCarGrounding) {
            const brakeNow = st.isBraking ? 1.0 : 0.0;
            activeWorldMap.setCarGrounding(
              st.position,
              st.tangent ? st.tangent.x : 0,
              st.tangent ? st.tangent.z : -1,
              0.0036,
              0.0082,
              brakeNow,
              lc.night ?? 0.0
            );
          }
        }
      } else if (!alpineManagesSky && atmosphere.applyMapAtmospherePreset) {
        atmosphere.applyMapAtmospherePreset(
          currentMapId,
          false,
          scene,
          renderer,
          currentWeather,
          dt,
          false,
          currentTimeOfDay,
          currentSeason
        );
      }
      if (atmosphere.updateSunShadowFocus) {
        atmosphere.updateSunShadowFocus(st.position, st.tangent);
      }

      if (alpineManagesSky) {
        physicalSky.setVisible(false);
      } else {
        physicalSky.setVisible(true);
        physicalSky.update(dt, elapsedTime, st.position.x, BASE_GROUND_Y, st.position.z);
      }

      if (raceEntryGraceFrames > 0) {
        raceEntryGraceFrames--;
      }

      // On Alpine Pass, high-contrast equirectangular panorama PMREM provides crisp HDR-balanced reflections
      // at zero extra scene-render cost per frame (no 8-bit 128px cube clip or doubled draw calls).
      if (!alpineManagesSky && liveReflectionProbe && raceEntryGraceFrames <= 42) {
        const liveEnvTex = liveReflectionProbe.update(
          renderer,
          scene,
          st.position.x,
          st.position.y,
          st.position.z
        );
        if (liveEnvTex && scene.environment !== liveEnvTex) {
          scene.environment = liveEnvTex;
        }
      }

      // Keep weatherSystem dust/motes & rainWeight synced alongside Phase 1A GPU rain streaks
      _weatherAnchorVec.copy(st.position).lerp(camera.position, 0.42);
      if (alpineManagesSky) {
        weatherSystem.setVisible(false);
      } else {
        weatherSystem.setVisible(true);
        weatherSystem.update(dt, elapsedTime, _weatherAnchorVec, currentMapId, renderer);
      }
      const rainWeight = weatherSystem.getRainWeight ? weatherSystem.getRainWeight() : 0.0;
      const wSpec = getWeatherAtmosphereSpec(currentWeather);
      const wetFactor = Math.max(wSpec.roadWetness, rainWeight);
      const sunDir = atmosphere.getSunDirection ? atmosphere.getSunDirection() : null;
      const hdrGlowNow = getHdrGlowConfig(currentTimeOfDay, currentWeather, currentGraphicsQuality);

      let activeLampCount = 0;
      if (activeWorldMap && activeWorldMap.getActiveStreetLampPositions) {
        activeLampCount =
          activeWorldMap.getActiveStreetLampPositions(
            _activeStreetLampPositions,
            MAX_ASPHALT_STREETLAMPS
          ) || 0;
      }
      setAsphaltStreetLampPositions(_activeStreetLampPositions, activeLampCount);
      setAsphaltWetness(wetFactor);
      setAsphaltStandingWater(wSpec.standingWaterMm, wSpec.rainIntensity);
      setAsphaltLighting(
        sunDir,
        atmosphere.sunLight?.color || null,
        atmosphere.hemiLight?.color || null,
        hdrGlowNow.streetLampStreakIntensity,
        hdrGlowNow.streetLampColorHex
      );

      // Feed closest vehicle directly ahead into wet-road crimson taillight streak uniform (zero-GC)
      let hasAheadTail = false;
      let bestAheadDistSq = 0.065 * 0.065; // ~19m ahead range
      if (wetFactor > 0.14 && st.tangent) {
        const fwdX = st.tangent.x;
        const fwdZ = st.tangent.z;
        const rivalsArr = currentModeConfig.hasRivals && rivalsController?.getRivalsData
          ? rivalsController.getRivalsData()
          : null;
        if (rivalsArr) {
          for (let i = 0; i < rivalsArr.length; i++) {
            const rv = rivalsArr[i];
            if (!rv || rv.eliminated || !rv.position) continue;
            const dx = rv.position[0] - st.position.x;
            const dz = rv.position[2] - st.position.z;
            const aheadDot = dx * fwdX + dz * fwdZ;
            if (aheadDot > 0.008) {
              const d2 = dx * dx + dz * dz;
              if (d2 < bestAheadDistSq) {
                bestAheadDistSq = d2;
                _aheadTailPosVec.set(rv.position[0], rv.position[1], rv.position[2]);
                hasAheadTail = true;
              }
            }
          }
        }
      }
      setAsphaltPlayerHeadlights(
        st.position,
        st.tangent,
        headLevel,
        hasAheadTail ? _aheadTailPosVec : null,
        hasAheadTail ? 0.92 : 0.0
      );
      advanceAsphaltRain(dt);

      // Phase 1B / Deep Upgrade Part 1: Curved-Track UV Progressive Drying Racing-Line & Live Tyre Look
      const liveSpeedKmh = Math.abs(st.speed || 0) * 864.0;
      const isHighwayTrack = currentRaceMode === 'highway_rush';
      const isDriftArenaMap = currentMapId === 'drift-arena' || currentMapId === 'desert-drift';
      const trackHalfW = st.halfWidth || 0.02287;
      racingLineCtrl.setTrackProfile(isHighwayTrack, trackHalfW, !isDriftArenaMap);
      racingLineCtrl.update(
        dt,
        wetFactor,
        wSpec.rainIntensity,
        liveSpeedKmh,
        (st.lateralOffset || 0) / WORLD_UNITS_PER_METER
      );
      setAsphaltDryingLine(
        racingLineCtrl.state.dryingProgress01,
        racingLineCtrl.state.rubberDensity01,
        racingLineCtrl.state.roadHalfWidthM,
        racingLineCtrl.state.grooveOffsetM,
        racingLineCtrl.state.useUvLateral
      );

      const isOffRoadNow = Math.abs(st.lateralOffset || 0) > trackHalfW * 0.96;
      updatePlayerTyreLook(dt, liveSpeedKmh, Boolean(st.isDrifting), isOffRoadNow, false, wetFactor);

      // Live race-loop NitroBoostVFX update & guaranteed immediate cutoff (fixes frozen shockwave / stuck flames)
      {
        const isRaceNitroOn =
          currentAppScreen === 'RACE' &&
          (st.boostActive || 0.0) > 0.0 &&
          !st.crashFrozen &&
          !st.raceFinished;
        if (isRaceNitroOn) {
          const vfx = ensureGarageNitroVfx();
          if (vfx) {
            if (!matchNitroWasActive) {
              vfx.setTier(mapFlameColorToTier(activeNitroFlameColor || 'blue'), true);
              if (typeof vfx.setInstantActive === 'function') {
                vfx.setInstantActive(true);
              } else {
                vfx.setActive(true);
              }
              vfx.triggerShiftFlame?.('up', 1.1);
              vfx.triggerShockwave?.(0.55);
              matchNitroWasActive = true;
            }
            const nitroFade = THREE.MathUtils.clamp((st.boostActive || 0.0) / 0.28, 0.2, 1.0);
            vfx.setIntensity(nitroFade);
            vfx.setViewportHeight(renderer.domElement.height || 720);
            vfx.update(dt, THREE.MathUtils.clamp(liveSpeedKmh / 360.0, 0.0, 1.0));
          }
        } else if (garageNitroVfx && (matchNitroWasActive || !isGarageMode)) {
          garageNitroVfx.stopImmediate?.();
          matchNitroWasActive = false;
        }
      }

      // Phase 1B / Deep Upgrade Part 2: Live clearcoat env scaling, close-range Midnight anti-washout
      // headlight proximity dimming + bumper beam clipping, puddle wakes, tunnel rain occlusion & 3D wipers
      {
        const todPresetForFx = normalizePhase1TimeOfDay(currentTimeOfDay);
        const nightFxFactor =
          todPresetForFx === 'midnight'
            ? 1.0
            : todPresetForFx === 'twilight'
              ? 0.76
              : todPresetForFx === 'sunset' || todPresetForFx === 'dawn'
                ? 0.24
                : 0.0;
        const speedFill = THREE.MathUtils.clamp(liveSpeedKmh / 220.0, 0.0, 1.0);
        const cameraDistance = camera.position.distanceTo(st.position);
        const cameraFill = THREE.MathUtils.clamp(cameraDistance / 0.035, 0.55, 1.0);
        playerNightFill.intensity = nightFxFactor * (0.12 + speedFill * 0.06) * cameraFill;

        // Bind live outdoor CubeCamera PMREM clearcoat scaling cleanly to player Supercars
        const outdoorCarEnvScale = (0.82 + (1.0 - nightFxFactor) * 0.34) * qualityEnvScale;
        setCarEnvironmentMode('outdoor', outdoorCarEnvScale);

        const pEntry = _headlightEmitters[0];
        const fx = st.tangent ? st.tangent.x : 0;
        const fy = st.tangent ? st.tangent.y : 0;
        const fz = st.tangent ? st.tangent.z : -1;
        const fLen = Math.hypot(fx, fy, fz) || 1;
        const nfx = fx / fLen;
        const nfy = fy / fLen;
        const nfz = fz / fLen;
        // Right vector = normalize(forward x up(0,1,0)) = (-fz, 0, fx)
        const rLen = Math.hypot(-nfz, nfx) || 1;
        const nrx = -nfz / rLen;
        const nrz = nfx / rLen;

        pEntry.x = st.position.x;
        pEntry.y = st.position.y;
        pEntry.z = st.position.z;
        pEntry.fx = nfx;
        pEntry.fy = nfy;
        pEntry.fz = nfz;
        pEntry.rx = nrx;
        pEntry.ry = 0;
        pEntry.rz = nrz;
        pEntry.groundY = st.position.y;
        pEntry.intensity = 1.0;
        pEntry.halfSpacingM = 0.62;
        pEntry.forwardOffsetM = 2.08;
        pEntry.speedMs = liveSpeedKmh / 3.6;
        pEntry.tailGlow = st.isBraking ? 1.0 : 0.45 + nightFxFactor * 0.45;
        pEntry.isPlayer = true;
        pEntry.maxReachM = 20.0;

        let activeFxCount = 1;
        if (civilianTrafficManager && civilianTrafficManager.fillNearestActiveVehicles) {
          activeFxCount = civilianTrafficManager.fillNearestActiveVehicles(
            st.position,
            _headlightEmitters,
            1,
            _headlightEmitters.length
          );
        }

        // Measure closest traffic OR rival car directly ahead in our headlight corridor (zero-GC)
        let closestAheadM = 999.0;
        for (let i = 1; i < activeFxCount; i++) {
          const tv = _headlightEmitters[i];
          if (!tv) continue;
          tv.maxReachM = 18.0;
          const dx = tv.x - st.position.x;
          const dz = tv.z - st.position.z;
          const fwdM = (dx * nfx + dz * nfz) / WORLD_UNITS_PER_METER;
          const latM = Math.abs(dx * nrx + dz * nrz) / WORLD_UNITS_PER_METER;
          if (fwdM > 1.2 && fwdM < closestAheadM && latM < 3.4) {
            closestAheadM = fwdM;
          }
        }
        if (currentModeConfig.hasRivals && rivalsController?.getRivalsData) {
          const rivalsArr = rivalsController.getRivalsData();
          if (rivalsArr) {
            for (let i = 0; i < rivalsArr.length; i++) {
              const rv = rivalsArr[i];
              if (!rv || rv.eliminated || !rv.position) continue;
              const dx = rv.position[0] - st.position.x;
              const dz = rv.position[2] - st.position.z;
              const fwdM = (dx * nfx + dz * nfz) / WORLD_UNITS_PER_METER;
              const latM = Math.abs(dx * nrx + dz * nrz) / WORLD_UNITS_PER_METER;
              if (fwdM > 1.2 && fwdM < closestAheadM && latM < 3.4) {
                closestAheadM = fwdM;
              }
            }
          }
        }

        // Smoothly dim SpotLights & clip volumetric headlight cones right before the ahead car's rear bumper
        const proxAtten = computeHeadlightProximityAttenuation(closestAheadM);
        if (microKart.setHeadlightProximityFactor) {
          microKart.setHeadlightProximityFactor(proxAtten, false);
        }
        pEntry.maxReachM = closestAheadM < 22.0 ? Math.max(2.0, closestAheadM - 2.3) : 20.0;
        pEntry.intensity = 0.55 + 0.45 * proxAtten;

        const fogDensityNow = scene.fog && typeof scene.fog.density === 'number' ? scene.fog.density : 0.28;
        const showRaceFx =
          currentAppScreen === 'RACE' && activeCameraMode !== 2 && !physics.state.crashFrozen;
        const allowHeadlightCones =
          showRaceFx &&
          (currentTimeOfDay === 'twilight' ||
            currentTimeOfDay === 'midnight' ||
            currentWeather === 'light_rain' ||
            currentWeather === 'heavy_storm');
        headlightCones.update(
          _headlightEmitters,
          activeFxCount,
          allowHeadlightCones ? headLevel : 0.0,
          wSpec.rainIntensity,
          nightFxFactor,
          fogDensityNow,
          allowHeadlightCones
        );
        tyreSpray.update(
          dt,
          _headlightEmitters,
          activeFxCount,
          wetFactor,
          wSpec.rainIntensity,
          nightFxFactor,
          fogDensityNow,
          currentAppScreen === 'RACE',
          wSpec.standingWaterMm
        );

        // Query active tunnel / overpass / skybridge AABBs for GPU rain occlusion & windscreen shelter
        let occlCount = 0;
        if (activeWorldMap && activeWorldMap.getRainOcclusionZones) {
          occlCount = activeWorldMap.getRainOcclusionZones(_rainOcclusionZones) || 0;
        }
        rainFx.setOcclusionZones(_rainOcclusionZones, occlCount);

        let isPlayerUnderRoof = false;
        for (let zIdx = 0; zIdx < occlCount; zIdx++) {
          const z = _rainOcclusionZones[zIdx];
          if (
            st.position.x >= z.minX &&
            st.position.x <= z.maxX &&
            st.position.y >= z.minY &&
            st.position.y <= z.maxY &&
            st.position.z >= z.minZ &&
            st.position.z <= z.maxZ
          ) {
            isPlayerUnderRoof = true;
            break;
          }
        }

        // 3D curved windshield droplets + sculpted twin wipers in Hood/Cockpit cams; subtle edge mist in Chase cam
        const isWindshieldCam = activeCameraMode === 2 || activeCameraMode === 3;
        const isChaseCam = activeCameraMode === 0 || activeCameraMode === 1;
        const rainActiveForOverlay = currentAppScreen === 'RACE' && wSpec.rainIntensity > 0.04;
        windscreenWater.setAspect(camera.aspect || 16 / 9);
        windscreenWater.setUnderRoof(isPlayerUnderRoof);
        if (rainActiveForOverlay && isWindshieldCam) {
          windscreenWater.setMode('windshield');
        } else if (rainActiveForOverlay && isChaseCam) {
          windscreenWater.setMode('chase_mist');
        } else {
          windscreenWater.setMode('off');
        }
        if (rainActiveForOverlay || windscreenWater.isActive()) {
          windscreenWater.update(
            dt,
            wSpec.rainIntensity,
            liveSpeedKmh,
            st.steerInput || 0,
            atmosphere.sunLight?.color || null,
            atmosphere.hemiLight?.color || null,
            nightFxFactor
          );
        }

        if (activeWorldMap && activeWorldMap.managesSkyAndFog) {
          rainFx.setVisible(false);
        } else {
          rainFx.setVisible(true);
          rainFx.setLighting(
            sunDir,
            atmosphere.sunLight?.color || null,
            atmosphere.hemiLight?.intensity || 0.55,
            headLevel * proxAtten,
            nightFxFactor
          );
          rainFx.update(dt, camera, st.position, st.tangent, window.innerHeight || 720);
        }
      }

      if (activeWorldMap && activeWorldMap.setWetness) {
        activeWorldMap.setWetness(wetFactor, currentWeather);
      }
      if (audioSynth.setRainAmbience) {
        audioSynth.setRainAmbience(
          currentAppScreen === 'RACE' ? Math.max(rainWeight, wSpec.rainIntensity) : 0.0
        );
      }

      if (vfxManager) {
        const vfxDt =
          cinematicFinishState.payload?.trafficCrash || physics.state.crashFrozen
            ? dt * 0.25
            : currentAppScreen === 'GAMEOVER'
              ? dt
              : simDt;
        if (rainWeight > 0.16 && vfxManager.emitRainSpray && currentAppScreen === 'RACE') {
          vfxManager.emitRainSpray(
            vfxDt,
            st,
            !currentModeConfig.hasRivals ? [] : rivalsController.rivals,
            microKart.kartRoot.scale.x || 0.49,
            rainWeight
          );
        }
        if (vfxManager.emitRivalDirtDust && currentAppScreen === 'RACE') {
          vfxManager.emitRivalDirtDust(
            vfxDt,
            !currentModeConfig.hasRivals ? [] : rivalsController.rivals,
            st
          );
        }
        vfxManager.update(vfxDt, st, microKart.kartRoot, true, currentTimeOfDay);
      }

      // 4. Update Camera (always uses real `dt` so slow-motion hero sweep glides smoothly at 60 FPS)
      updateCamera(dt, elapsedTime, st);

      // Trigger Finish/Victory UI overlay once the 1.85s cinematic hero camera sweep completes
      if (
        cinematicFinishState.active &&
        cinematicFinishState.elapsed >= cinematicFinishState.duration
      ) {
        finalizeVictoryFinish();
      }

      // 4b. Dynamically Autofocus Depth of Field (BokehPass) only when enabled
      const urlDofParam = urlParams.get('dof');
      const dofScale =
        urlDofParam !== null ? parseFloat(urlDofParam) : (settings.dofStrength ?? 0.0);
      const isRoomCam = activeCameraMode === 5 || activeCameraMode === 7 || activeCameraMode === 8;
      const activeDofScale = dofScale > 0.01 && !isRoomCam ? dofScale : 0.0;
      postPassState.bokehEnabled = activeDofScale > 0.01;
      if (postPassState.bokehEnabled) {
        if (!composer) ensurePostComposer();
        else ensureComposerDepthTexture();
      }
      if (bokehPass) {
        bokehPass.enabled = postPassState.bokehEnabled;
      }

      if (postPassState.bokehEnabled && bokehPass && bokehPass.uniforms) {
        camera.getWorldDirection(_dofCamDir);
        _dofKartPos.copy(st.position).addScaledVector(st.normal, 0.0030);
        const kartViewDepth = computeExactViewDepth(_dofKartPos);
        const safeKartDepth = THREE.MathUtils.clamp(
          kartViewDepth > camera.near + 0.002
            ? kartViewDepth
            : camera.position.distanceTo(_dofKartPos),
          0.003,
          2.2
        );
        const targetFocusDist = activeCameraMode === 2 ? 0.042 : safeKartDepth;
        currentFocusDistance = isScreenshotMode
          ? targetFocusDist
          : THREE.MathUtils.lerp(currentFocusDistance, targetFocusDist, 0.38);

        const is1PCam = activeCameraMode === 1 || activeCameraMode === 2;
        bokehPass.uniforms['focus'].value = currentFocusDistance;
        bokehPass.uniforms['aperture'].value = is1PCam
          ? 0.0032 * activeDofScale
          : 0.006 * activeDofScale;
        bokehPass.uniforms['maxblur'].value = is1PCam
          ? 0.0024 * Math.min(1.5, activeDofScale)
          : 0.0032 * activeDofScale;
      }

      // Update 3D spark uniforms when BokehPass is disabled
      if (!postPassState.bokehEnabled && microKart && microKart.sparkPoints && microKart.sparkPoints.visible) {
        const sMat = microKart.sparkPoints.material;
        if (sMat && sMat.uniforms) {
          sMat.uniforms.uNearClip.value = camera.near;
          sMat.uniforms.uFarClip.value = camera.far;
          sMat.uniforms.uFocus.value = 0.12;
          sMat.uniforms.uAperture.value = 0.0;
          sMat.uniforms.uMaxBlur.value = 0.0;
          const drawSz = renderer.getDrawingBufferSize(_dofVec);
          sMat.uniforms.uResolution.value.set(drawSz.x, drawSz.y);
        }
      }

      // 5. Update WebAudio Synth & HUD (Strictly silence engine when not in RACE)
      if (currentAppScreen === 'RACE') {
        audioSynth.update(st);
      } else if (audioSynth.stopEngine) {
        audioSynth.stopEngine();
      }
      updateHUD(st);

      // 4c. EVERY-FRAME Zero-Lag 3D-to-2D Roof Tag Projection (camera.updateMatrixWorld BEFORE projecting!)
      // Drives direct DOM translate3d(xPx, yPx, 0) transforms at full 60/120 FPS with ZERO drift or lag!
      camera.updateMatrixWorld(true);
      if (currentAppScreen === 'RACE' && overheadTagListeners.size > 0) {
        const vw = renderer.domElement.clientWidth || window.innerWidth || 1;
        const vh = renderer.domElement.clientHeight || window.innerHeight || 1;

        // Project player roof-center anchor slightly higher so the sleek compact pill never blocks road/rivals ahead
        let playerTagFrame = { xPx: vw * 0.5, yPx: vh * 0.6, visible: false };
        if (activeCameraMode !== 3) {
          const roofLift = 0.0072 * (microKart.kartRoot.scale.y || 0.49);
          _rivalProjVec.copy(st.position).addScaledVector(st.normal, roofLift);
          _rivalProjVec.project(camera);
          const inFront = _rivalProjVec.z > -1.0 && _rivalProjVec.z < 1.0;
          const px = (_rivalProjVec.x * 0.5 + 0.5) * vw;
          const py = (-_rivalProjVec.y * 0.5 + 0.5) * vh;
          if (inFront && px >= 16 && px <= vw - 16 && py >= 16 && py <= vh - 16) {
            playerTagFrame = { xPx: px, yPx: py, visible: true };
          }
        }

        // Project AI rivals' exact roof-center 3D world anchors — display ONLY the closest 3 rivals ahead within 40m!
        const rivalFrames = [];
        const aheadCandidates = [];
        const activeRivals = !currentModeConfig.hasRivals ? [] : rivalsController.rivals;
        for (let i = 0; i < activeRivals.length; i++) {
          const r = activeRivals[i];
          const rawGapMeters =
            ((r.totalDistanceTraveled || 0) - (st.totalDistanceTraveled || 0)) * 220;
          const distMeters = Math.max(1, Math.round(Math.abs(rawGapMeters)));
          let visible = false;
          let xPx = -200;
          let yPx = -200;
          let camDist = 999;
          let opacity = 0.0;

          // Only consider rivals ahead of the player (including side-by-side grid/overtake buffer >= -2.5m) up to 42m
          if (!r.eliminated && rawGapMeters >= -2.5 && rawGapMeters <= 42.5) {
            _rivalProjVec.copy(r.roofWorldPos);
            camDist = camera.position.distanceTo(_rivalProjVec);
            _rivalProjVec.project(camera);
            const inFront = _rivalProjVec.z > -1.0 && _rivalProjVec.z < 1.0;
            const sxPx = (_rivalProjVec.x * 0.5 + 0.5) * vw;
            const syPx = (-_rivalProjVec.y * 0.5 + 0.5) * vh;
            if (
              inFront &&
              camDist <= 0.26 &&
              sxPx >= 12 &&
              sxPx <= vw - 12 &&
              syPx >= 14 &&
              syPx <= vh - 16
            ) {
              xPx = sxPx;
              yPx = syPx;
              // Smooth fade-out between 30m and 42m so tags never pop abruptly at 40m
              const effDist = Math.max(0, rawGapMeters);
              opacity =
                effDist <= 30.0
                  ? 0.96
                  : THREE.MathUtils.clamp((42.5 - effDist) / 12.5, 0.0, 1.0) * 0.96;
              if (opacity > 0.04) {
                aheadCandidates.push({ idx: i, sortDist: Math.max(0, rawGapMeters), camDist });
              }
            }
          }

          rivalFrames.push({
            id: r.id,
            name: r.name,
            color: r.color,
            isLeader: r.rank === 1 && !r.eliminated,
            xPx,
            yPx,
            visible,
            opacity,
            distMeters,
            _camDist: camDist,
          });
        }

        // Keep strictly the closest 3 AI rivals ahead within 40m
        aheadCandidates.sort((a, b) => a.sortDist - b.sortDist || a.camDist - b.camDist);
        const visibleIndices = [];
        const maxVisibleRivals = Math.min(3, aheadCandidates.length);
        for (let k = 0; k < maxVisibleRivals; k++) {
          const rIdx = aheadCandidates[k].idx;
          rivalFrames[rIdx].visible = true;
          visibleIndices.push(rIdx);
        }

        // Vertical-only anti-overlap nudge (keeps horizontal X 100% rigidly locked to each car's roof!)
        visibleIndices.sort((a, b) => rivalFrames[a]._camDist - rivalFrames[b]._camDist);
        const placedBoxes = [];
        if (playerTagFrame.visible) {
          placedBoxes.push({ x: playerTagFrame.xPx, y: playerTagFrame.yPx });
        }
        for (let k = 0; k < visibleIndices.length; k++) {
          const item = rivalFrames[visibleIndices[k]];
          let adjustedY = item.yPx;
          for (let pass = 0; pass < 4; pass++) {
            let collided = false;
            for (let p = 0; p < placedBoxes.length; p++) {
              const box = placedBoxes[p];
              if (Math.abs(item.xPx - box.x) < 72 && Math.abs(adjustedY - box.y) < 18) {
                adjustedY = box.y - 19;
                collided = true;
              }
            }
            if (!collided) break;
          }
          item.yPx = Math.max(24, adjustedY);
          placedBoxes.push({ x: item.xPx, y: item.yPx });
        }

        const tagPayload = {
          player: playerTagFrame,
          rivals: rivalFrames,
        };
        for (const cb of overheadTagListeners) {
          cb(tagPayload);
        }
      }

      // Emit telemetry to React HUD at ~15Hz (every 65ms) or immediately when countdown/lap state changes
      if (telemetryListeners.size > 0) {
        const nowMs = performance.now();
        const countdownStep = f1CountdownState.active
          ? Math.max(1, 4 - (Math.floor(f1CountdownState.elapsed / f1CountdownState.stepDuration) + 1))
          : f1CountdownState.goBannerTimer > 0
            ? -1
            : 0;
        const maxLapsTelemetry = Math.max(1, st.totalLaps || (activeDuelRivalId ? 2 : 3));
        const lapNow = Math.min(maxLapsTelemetry, Math.max(1, st.lapCount || 1));

        const telemetryIntervalMs = knockdownCamState.active ? 16 : 65;
        if (
          nowMs - lastTelemetryEmitMs >= telemetryIntervalMs ||
          countdownStep !== lastEmittedCountdownStep ||
          lapNow !== lastEmittedLap
        ) {
          lastTelemetryEmitMs = nowMs;
          lastEmittedCountdownStep = countdownStep;
          lastEmittedLap = lapNow;

          const isGridLocked = Boolean(st.countdownLocked || f1CountdownState.active);
          const absSpeed = isGridLocked ? 0.0 : Math.abs(st.speed);
          const speedKmh = isGridLocked ? 0 : Math.round(absSpeed * 240.0 * 3.6);

          const isHighwayRushNow = currentRaceMode === 'highway_rush';

          // Project active rivals to screen-space floating tag coordinates + minimap dots (skip in solo/Highway Rush)
          const projectedRivals = !currentModeConfig.hasRivals
            ? []
            : rivalsController.getRivalsData().map((r) => {
                const [mapX, mapY] = projectWorldToHudMap(r.position[0], r.position[2]);
                let screenX = -50;
                let screenY = -50;
                let onScreen = false;
                const rawGapMeters =
                  ((r.totalDistanceTraveled || 0) - (st.totalDistanceTraveled || 0)) * 220;
                const distMeters = Math.round(rawGapMeters);
                if (!r.eliminated && rawGapMeters >= -2.5 && rawGapMeters <= 40) {
                  const rPos = r.roofWorldPos || [r.position[0], r.position[1] + 0.0046, r.position[2]];
                  _rivalProjVec.set(rPos[0], rPos[1], rPos[2]);
                  const worldDist = camera.position.distanceTo(_rivalProjVec);
                  _rivalProjVec.project(camera);
                  const inFront = _rivalProjVec.z > -1.0 && _rivalProjVec.z < 1.0;
                  const sx = (_rivalProjVec.x * 0.5 + 0.5) * 100;
                  const sy = (-_rivalProjVec.y * 0.5 + 0.5) * 100;
                  if (inFront && worldDist <= 0.26 && sx >= 2 && sx <= 98 && sy >= 4 && sy <= 92) {
                    screenX = Number(sx.toFixed(1));
                    screenY = Number(sy.toFixed(1));
                    onScreen = true;
                  }
                }
                return {
                  ...r,
                  screenX,
                  screenY,
                  onScreen,
                  distMeters,
                  mapX,
                  mapY,
                };
              });

          // Project player car roof to screen-space coordinates for NFS-style overhead title badge (unused in Highway Rush)
          let playerRoofTag = { screenX: 50, screenY: 60, onScreen: false };
          if (!isHighwayRushNow && activeCameraMode !== 3) {
            const roofLift = 0.0053 * (microKart.kartRoot.scale.y || 0.49);
            _rivalProjVec.copy(st.position).addScaledVector(st.normal, roofLift);
            _rivalProjVec.project(camera);
            const inFront = _rivalProjVec.z > -1.0 && _rivalProjVec.z < 1.0;
            const px = (_rivalProjVec.x * 0.5 + 0.5) * 100;
            const py = (-_rivalProjVec.y * 0.5 + 0.5) * 100;
            if (inFront && px >= 5 && px <= 95 && py >= 10 && py <= 92) {
              playerRoofTag = {
                screenX: Number(px.toFixed(1)),
                screenY: Number(py.toFixed(1)),
                onScreen: true,
              };
            }
          }

          const playerMapPos = isHighwayRushNow
            ? [50, 50]
            : projectWorldToHudMap(st.position.x, st.position.z);
          const ghostMapPos =
            !isHighwayRushNow && ghostResult.active && ghostResult.position
              ? projectWorldToHudMap(ghostResult.position.x, ghostResult.position.z)
              : null;

          const trackLoopLen = Math.max(0.1, physics.world?.totalLength || 2.52);
          const curLapFrac = THREE.MathUtils.clamp((st.lapDistanceTraveled || 0) / trackLoopLen, 0.0, 0.999);
          const raceProgress = st.raceFinished
            ? 1.0
            : THREE.MathUtils.clamp(((lapNow - 1) + curLapFrac) / maxLapsTelemetry, 0.0, 1.0);

          const payload = {
            speedKmh,
            lapCount: lapNow,
            totalLaps: maxLapsTelemetry,
            raceProgress,
            currentLapTime: isGridLocked ? 0 : (st.currentLapTime || 0),
            totalRaceTime: isGridLocked ? 0 : (st.totalRaceTime || 0),
            bestLapTime: st.bestLapTime,
            boostCharge: st.boostCharge ?? 0.0,
            boostActive: st.boostActive ?? 0.0,
            shockwaveActive: (st.shockwaveTimer || 0.0) > 0.0,
            slipstreamActive: false,
            nearMissActive: (st.nearMissFlashTimer || 0.0) > 0.0,
            nearMissIntensity: THREE.MathUtils.clamp((st.nearMissFlashTimer || 0.0) / 0.9, 0.0, 1.0),
            nearMissCount: st.nearMissCount || 0,
            nearMissStreak: st.nearMissStreak || 0,
            nearMissBonusCoins: st.nearMissBonusCoins || 0,
            nearMissLastBonus: st.nearMissLastBonus || 0,
            closeDodgeActive: (st.closeDodgeFlashTimer || 0.0) > 0.0,
            closeDodgeIntensity: THREE.MathUtils.clamp((st.closeDodgeFlashTimer || 0.0) / 0.95, 0.0, 1.0),
            closeDodgeCount: st.raceCloseDodgeCount || 0,
            isDrifting: Boolean(st.isDrifting),
            driftCharge: st.driftChargeTimer || 0.0,
            driftBoostTier: st.driftBoostTier || 0,
            modeId: currentRaceMode,
            modeConfig: { ...currentModeConfig },
            eliminationTimer:
              currentRaceMode === 'elimination'
                ? Number(eliminationState.timer.toFixed(1))
                : undefined,
            remainingRacers: activeDuelRivalId
              ? 2
              : currentRaceMode === 'elimination'
                ? eliminationState.remainingRacers
                : !currentModeConfig.hasRivals
                  ? 1
                  : 6,
            duelRivalId: activeDuelRivalId || null,
            driftScore: Math.round(st.driftScore || 0),
            currentDriftPoints: Math.round(st.currentDriftPoints || 0),
            driftCombo: st.driftCombo || 1,
            driftTargetGold: 5000,
            countdownStep: holdingForPreRaceIntel ? 0 : countdownStep,
            cameraMode: activeCameraMode,
            autopilot: Boolean(st.autopilot),
            autoGas: Boolean(st.autoGas),
            weather: currentWeather,
            season: currentSeason,
            timeOfDay: currentTimeOfDay,
            audioEnabled: audioSynth.isEnabled ? audioSynth.isEnabled() : false,
            positionRank: !currentModeConfig.hasRivals ? 1 : currentRank,
            rivals: projectedRivals,
            playerRoofTag,
            minimapPath: isHighwayRushNow ? undefined : hudMinimapPath,
            playerMapPos,
            ghostMapPos,
            ghostEnabled: ghostManager ? ghostManager.isEnabled() : false,
            hasGhostPb: ghostManager ? ghostManager.hasPersonalBest() : false,
            ghostDeltaSec: ghostResult.deltaSec,
            stuntCamActive: stuntCamState.active || knockdownCamState.active,
            stuntCalloutText: st.stuntCalloutText || null,
            stuntCalloutType: st.stuntCalloutType || null,
            knockdownComboCount: st.knockdownComboCount || 0,
            knockdownFlashActive: (st.knockdownFlashTimer || 0.0) > 0.0,
            knockdownType: st.knockdownType || null,
            knockdownVictimName: st.knockdownVictimName || null,
            knockdownComboRemainingSec: Number((st.knockdownComboTimer || 0.0).toFixed(1)),
            shatteredGlassIntensity: THREE.MathUtils.clamp(
              (st.shatteredGlassTimer || 0.0) / 0.95,
              0.0,
              1.0
            ),
            crashBlackoutIntensity: knockdownCamState.active
              ? THREE.MathUtils.clamp(
                  THREE.MathUtils.smoothstep(knockdownCamState.elapsed, 0.0, 0.07) *
                    (1.0 -
                      THREE.MathUtils.smoothstep(
                        knockdownCamState.elapsed,
                        knockdownCamState.duration - 0.17,
                        knockdownCamState.duration
                      )),
                  0.0,
                  1.0
                )
              : 0.0,
            crashImpactFlash: knockdownCamState.active
              ? THREE.MathUtils.clamp(1.0 - knockdownCamState.elapsed / 0.07, 0.0, 1.0)
              : 0.0,
            crashCinematicMode: knockdownCamState.active ? knockdownCamState.mode : null,
            actionBanner: st.actionBanner || null,
            actionBannerColor: st.actionBannerColor || '#00f0ff',
            finishCelebrationActive: Boolean(
              cinematicFinishState.active &&
                !cinematicFinishState.payload?.trafficCrash &&
                !cinematicFinishState.payload?.crashedOut &&
                !cinematicFinishState.payload?.eliminated &&
                currentRaceMode !== 'highway_rush'
            ),
            finishCelebrationRank: cinematicFinishState.payload?.finishRank || currentRank,
            raceNitroCount: st.raceNitroCount || 0,
            raceShockwaveCount: st.raceShockwaveCount || 0,
            raceDriftMeters: Math.round(st.raceDriftMeters || 0),
            raceLongestDriftSec: Number((st.raceLongestDriftSec || 0).toFixed(2)),
            raceTopSpeedKmh: st.raceTopSpeedKmh || 0,
            raceHeavyWallImpacts: st.raceHeavyWallImpacts || 0,
            ...(civilianTrafficManager && civilianTrafficManager.isEnabled?.()
              ? civilianTrafficManager.getTrafficHudState()
              : {}),
          };
          for (const cb of telemetryListeners) {
            cb(payload);
          }
        }
      }
    }

    if (isScreenshotMode) {
      if (window.__deskRacerFontsReady === undefined) {
        window.__deskRacerFontsReady = false;
        if (document.fonts && document.fonts.ready) {
          Promise
              .all([
                document.fonts.load('italic 900 48px "Orbitron"'),
                document.fonts.load('italic 900 84px "Orbitron"'),
                document.fonts.load('44px "Press Start 2P"'),
                document.fonts.load('38px "Press Start 2P"'),
                document.fonts.ready,
              ])
              .then(() => {
                window.__deskRacerFontsReady = true;
              })
              .catch(() => {
                window.__deskRacerFontsReady = true;
              });
        } else {
          window.__deskRacerFontsReady = true;
        }
      }
      const allFourGlbsLoaded =
        loadedGlbStatus.desk &&
        loadedGlbStatus.track &&
        loadedGlbStatus.kart &&
        loadedGlbStatus.room;
      const elapsedMs = performance.now() - appInitTimestamp;

      if ((!allFourGlbsLoaded && elapsedMs < 15000) ||
          (!window.__deskRacerFontsReady && elapsedMs < 3500)) {
        return;
      }

      renderer.info.autoReset = false;
      renderer.info.reset();
      ensurePostComposer().render();
      window.__deskRacerStats = {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      };
      screenshotFrameCounter++;
      if (screenshotFrameCounter >= 2 || elapsedMs >= 20000) {
        document.body.id = 'screenshot-ready';
        keepLoopRunning = false;
        return;
      }
      return;
    }

    // 6. Crash-Proof Single-Pass Direct WebGL Rendering + Adaptive FPS Watchdog
    if (isWebGLContextLost) {
      return;
    }

    const frameStartMs = performance.now();
    renderer.info.autoReset = false;
    renderer.info.reset();
    // Always restore shadowMap.autoUpdate outside Lobby/Garage so static showroom caching
    // never leaks into RACE regardless of post-processing branch.
    if (!isGarageMode && !isHomeOutdoorMode && renderer.shadowMap.enabled) {
      renderer.shadowMap.autoUpdate = true;
      lastGarageShadowYaw = NaN;
      lastLobbyShadowYaw = NaN;
    }
    // Route Alpine Lake Pass through the same proven GT7/EffectComposer/direct WebGL2 render
    // pipeline used by all working tracks (PostFXPipeline's HalfFloatType/NoToneMapping path
    // silently dropped MeshStandardMaterial/MeshPhysicalMaterial on mobile WebGL2).
    const useAlpinePostFx = false;
    if (!useAlpinePostFx && alpinePostFx) {
      disposeAlpinePostFx();
    }
    const isAlpineLutActive = Boolean(
      activeWorldMap && activeWorldMap.managesSkyAndFog && activeWorldMap.getLutPreset
    );
    if (!isGarageMode && !isHomeOutdoorMode && activeWorldMap?.managesSkyAndFog) {
      updateAlpinePlanarMirror(activeWorldMap, physics.state.position, physics.state.tangent, dt);
    }
    const usePostComposer =
      !useAlpinePostFx &&
      !postComposerFailed &&
      !isSoftwareGl &&
      !isGarageMode &&
      !isHomeOutdoorMode &&
      !gpuLowPowerTier &&
      (postPassState.bokehEnabled ||
        (postPassState.bloomEnabled && (postPassState.bloomStrength ?? 0) > 0.01) ||
        (isAlpineLutActive && currentGraphicsQuality !== 'low'));
    if (useAlpinePostFx) {
      const fx = ensureAlpinePostFx();
      if (fx) {
        try {
          const desiredFx = activeWorldMap.getPostFxPreset?.() || 'alpine_mist';
          if (desiredFx !== lastAlpinePostFxPreset) {
            fx.setPreset(desiredFx);
            lastAlpinePostFxPreset = desiredFx;
          }
          const desiredLut = activeWorldMap.getLutPreset?.() || 'alpine_mist';
          if (desiredLut !== lastAlpineLutPreset) {
            fx.setLutPreset(desiredLut, 1.1, 0.82);
            lastAlpineLutPreset = desiredLut;
          }
          fx.speedFactor = Math.min(1, Math.abs(physics.state.speed || 0) / 0.42);
          fx.nitroActive = (physics.state.boostActive || 0) > 0 ? 1.0 : 0.0;
          fx.update(dt);
          fx.render();
          if (microKart && microKart.sparkPoints && microKart.sparkPoints.visible) {
            const prevAutoClear = renderer.autoClear;
            renderer.autoClear = false;
            renderer.render(sparkScene, camera);
            renderer.autoClear = prevAutoClear;
          }
        } catch (alpineFxErr) {
          console.warn('[AlpinePostFX] Fallback to direct WebGL render:', alpineFxErr);
          disposeAlpinePostFx();
          renderer.setRenderTarget(null);
          renderer.autoClear = true;
          renderer.render(scene, camera);
        }
      } else {
        renderer.setRenderTarget(null);
        renderer.autoClear = true;
        renderer.render(scene, camera);
      }
    } else if (usePostComposer) {
      try {
        const activeComposer = ensurePostComposer();
        if (sparkRenderPass) {
          sparkRenderPass.enabled =
            !postPassState.bokehEnabled &&
            Boolean(microKart && microKart.sparkPoints && microKart.sparkPoints.visible);
        }
        const liveSpeedRatio = Math.min(1, Math.abs(physics.state.speed || 0) / 0.42);
        updateCinematicGradePass(
          cinematicGradePass,
          currentTimeOfDay,
          currentWeather,
          currentGraphicsQuality,
          liveSpeedRatio,
          (physics.state.boostActive || 0) > 0
        );
        if (alpineLutPass && alpineLutController) {
          if (isAlpineLutActive) {
            const desiredLut = activeWorldMap.getLutPreset() || 'alpine_mist';
            if (desiredLut !== lastAlpineLutComposerPreset) {
              alpineLutController.setPreset(desiredLut, lastAlpineLutComposerPreset ? 1.1 : 0);
              alpineLutController.setIntensity(0.42, !lastAlpineLutComposerPreset);
              lastAlpineLutComposerPreset = desiredLut;
            }
            alpineLutController.update(dt);
            alpineLutPass.enabled = alpineLutController.enabled;
          } else {
            alpineLutPass.enabled = false;
            if (lastAlpineLutComposerPreset) {
              alpineLutController.setIntensity(0, true);
              lastAlpineLutComposerPreset = '';
            }
          }
        }
        let glCheck = null;
        if (postComposerGlCheckFrames > 0) {
          glCheck = renderer.getContext();
          while (glCheck.getError() !== glCheck.NO_ERROR) {
            // drain pre-existing errors before measuring composer render
          }
        }
        activeComposer.render();
        if (glCheck) {
          postComposerGlCheckFrames -= 1;
          const glErr = glCheck.getError();
          if (glErr !== glCheck.NO_ERROR) {
            postComposerFailed = true;
            showPostFxFallbackBanner(`GL 0x${glErr.toString(16).toUpperCase()}`);
            console.warn('[Render] PostComposer GL error — locking to direct WebGL:', glErr);
            renderer.setRenderTarget(null);
            renderer.autoClear = true;
            renderer.render(scene, camera);
          }
        }
      } catch (composerErr) {
        console.warn('[Render] PostComposer fallback to direct WebGL render:', composerErr);
        postComposerFailed = true;
        postPassState.bloomEnabled = false;
        postPassState.bokehEnabled = false;
        showPostFxFallbackBanner('EXCEPTION');
        renderer.setRenderTarget(null);
        renderer.autoClear = true;
        renderer.render(scene, camera);
      }
    } else {
      // Keep shadow maps static in BOTH Lobby and Garage once settled (zero per-frame shadow rebakes!).
      // Trigger on-demand updates whenever the car rotates/drags (lightly throttled), switches cars, or changes lighting.
      if ((isGarageMode || isHomeOutdoorMode) && renderer.shadowMap.enabled) {
        renderer.shadowMap.autoUpdate = false;
        const nowMs = frameStartMs;
        if (isGarageMode) {
          const yawMoved =
            !Number.isFinite(lastGarageShadowYaw) ||
            Math.abs(turntableAngle - lastGarageShadowYaw) > 0.03;
          const throttleOk = !isShowroomDragging || nowMs - lastGarageShadowUpdateMs >= 45;
          if (garageShadowDirty || (yawMoved && throttleOk)) {
            renderer.shadowMap.needsUpdate = true;
            lastGarageShadowYaw = turntableAngle;
            lastGarageShadowUpdateMs = nowMs;
            if (bayformGarageRoom.isModelLoaded()) {
              garageShadowDirty = false;
            }
          }
        } else if (isHomeOutdoorMode) {
          const yawMoved =
            !Number.isFinite(lastLobbyShadowYaw) ||
            Math.abs(turntableAngle - lastLobbyShadowYaw) > 0.03;
          const throttleOk = !isShowroomDragging || nowMs - lastLobbyShadowUpdateMs >= 45;
          if (lobbyShadowDirty || (yawMoved && throttleOk)) {
            renderer.shadowMap.needsUpdate = true;
            lastLobbyShadowYaw = turntableAngle;
            lastLobbyShadowUpdateMs = nowMs;
            if (alpineLobbyDeck.isModelLoaded()) {
              lobbyShadowDirty = false;
            }
          }
        }
      } else {
        renderer.shadowMap.autoUpdate = true;
        lastGarageShadowYaw = NaN;
        lastLobbyShadowYaw = NaN;
      }
      renderer.setRenderTarget(null);
      renderer.autoClear = true;
      renderer.render(scene, camera);
      if (!isGarageMode && !isHomeOutdoorMode && microKart && microKart.sparkPoints && microKart.sparkPoints.visible) {
        const prevAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(sparkScene, camera);
        renderer.autoClear = prevAutoClear;
      }
    }
    if (!isGarageMode && !isHomeOutdoorMode && windscreenWater.isActive()) {
      windscreenWater.render(renderer);
    }

    // Adaptive FPS Watchdog: reacts within 30 steady-state frames when FPS dips below 42 (< 23.8ms),
    // stepping DPR down safely to the 960px width floor (Round 6 §0B/§4) and keeping composer synced.
    if (!isSoftwareGl && !isScreenshotMode && !isGarageMode && raceEntryGraceFrames <= 0) {
      const renderMs = performance.now() - frameStartMs;
      // Ignore one-off asset decode spikes (> 120ms) so switching cars/tracks never triggers a false downgrade
      if (renderMs < 120) {
        watchdogSamples += 1;
        watchdogAccumMs += renderMs;
      }
      if (watchdogSamples >= 30) {
        const avgMs = watchdogAccumMs / watchdogSamples;
        const dprFloor = minReadableDpr();
        if (avgMs > 23.8 && currentPixelRatio > dprFloor + 0.01) {
          currentPixelRatio = Math.max(dprFloor, Number((currentPixelRatio - 0.15).toFixed(3)));
          renderer.setPixelRatio(currentPixelRatio);
          syncPostSize();
          if (currentPixelRatio <= dprFloor + 0.05 && !gpuLowPowerTier) {
            gpuLowPowerTier = true;
            disposeAlpinePostFx();
            if (activeWorldMap && activeWorldMap.setDetailLevel) {
              activeWorldMap.setDetailLevel(true);
            }
            if (atmosphere && atmosphere.setShadowQuality) {
              atmosphere.setShadowQuality('low');
            }
            physicalSky.setQuality('low');
            rainFx.setQuality('low');
            headlightCones.setQualityTier('low');
            tyreSpray.setQualityTier('low');
            setAsphaltQuality('low');
            setCarMaterialQuality('low');
            setTyreLookQuality('low');
            showroomStudio.setQuality('low');
            racingLineCtrl.setQuality('low');
            windscreenWater.setQuality('low');
            if (liveReflectionProbe) liveReflectionProbe.setQuality('low');
          }
        }
        watchdogSamples = 0;
        watchdogAccumMs = 0;
      }
    }

    if (urlParams.get('huddbg') === '1' && typeof document !== 'undefined') {
      let dbgEl = document.getElementById('alpine-debug-pill');
      if (!dbgEl) {
        dbgEl = document.createElement('div');
        dbgEl.id = 'alpine-debug-pill';
        dbgEl.style.cssText =
          'position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:99997;padding:3px 9px;border-radius:999px;background:rgba(10,14,22,0.82);color:#bae6fd;font:600 10px/1.25 monospace;letter-spacing:0.02em;pointer-events:none;white-space:nowrap;';
        document.body.appendChild(dbgEl);
      }
      const dbW = renderer.domElement.width;
      const dbH = renderer.domElement.height;
      const fogHexStr = scene.fog?.color ? `#${scene.fog.color.getHexString()}` : 'none';
      const fogDenStr = scene.fog?.density !== undefined ? scene.fog.density.toFixed(2) : '0';
      const panoOn = activeWorldMap?.isPanoSkyActive?.() ? 'P1' : 'P0';
      const mirOn = alpineMirrorActiveNow ? `${alpineMirrorRT?.width || 0}x${alpineMirrorRT?.height || 0}` : alpineMirrorFailed ? 'ERR' : '0';
      const shOn = atmosphere?.sunLight?.castShadow ? 1 : 0;
      const envStr = Number(scene.environmentIntensity ?? 0).toFixed(2);
      dbgEl.textContent = `${dbW}x${dbH} dpr:${currentPixelRatio.toFixed(2)} ${panoOn} mir:${mirOn} sh:${shOn} env:${envStr} fog:${fogDenStr}(${fogHexStr}) dc:${renderer.info.render.calls} tx:${renderer.info.memory.textures}`;
    }

    window.__deskRacerStats = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
    };

    if (!window.__theRaceFirstFrameRendered) {
      window.__theRaceFirstFrameRendered = true;
      window.dispatchEvent(new CustomEvent('the-race-first-frame-ready'));

      // Preload both rooms quietly (lobby already starts loading at boot)
      if (!isScreenshotMode) {
        window.setTimeout(() => {
          alpineLobbyDeck.preload();
          bayformGarageRoom.preload();
        }, 350);
        if (currentAppScreen !== 'SPLASH') {
          startBackgroundPrewarmPipeline(220);
        } else {
          window.setTimeout(() => {
            if (!backgroundPrewarmStarted) {
              startBackgroundPrewarmPipeline(0);
            }
          }, 3600);
        }
      }
    }
    // Signal SplashScreen after lobby_overlook.glb renders 1 frame, then warm Garage/personalization shaders during Splash!
    if (
      !lobbyDeckRenderedFrame &&
      isHomeOutdoorMode &&
      alpineLobbyDeck.rootGroup.visible &&
      alpineLobbyDeck.isModelLoaded()
    ) {
      lobbyDeckRenderedFrame = true;
      window.__theRaceLobbyDeckReady = true;
      window.dispatchEvent(new CustomEvent('the-race-lobby-ready'));
      if (!isScreenshotMode) {
        window.setTimeout(runGarageShaderPrewarm, 60);
      } else {
        markFullPrewarmReady();
      }
    }
    } catch (frameErr) {
      const nowErrMs = performance.now();
      if (nowErrMs - lastAnimateErrorLogMs > 2000) {
        lastAnimateErrorLogMs = nowErrMs;
        console.error('[Animate] Recovered from frame error:', frameErr);
      }
    } finally {
      if (keepLoopRunning && !isRenderLoopPaused && !externalUiPaused) {
        scheduleNextFrame();
      }
    }
  }

  animate();
}

initApp().catch((err) => {
  console.error('Failed to initialize The Race: Car Driving 3D:', err);
});
