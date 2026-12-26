import * as THREE from 'three';
import { getSharedGltfLoader } from '../scene/PbrAssetManager.js';

/**
 * Alpine Mountain Pass Deck ("Passo Sera" Lobby Overlook)
 *
 * Loads `/models/env/lobby_overlook.glb` scaled by `WORLD_UNITS_PER_METER = 0.003388`.
 *
 * CRITICAL FIXES:
 *  1. Deck top surface (`Honed basalt` inside `overlook_deck_floor`) sits at raw `Y = 0.0`
 *     (NOT `-0.24`, which was the Charcoal precast sub-slab underneath!). Previously adding
 *     `+0.24 * W` buried the car's tyres 24cm into the concrete deck. Now snapped strictly to
 *     local `Y = 0.0` via downward Raycaster onto `overlook_deck_floor` on load.
 *  2. `lobby_bg_{day,sunset,night}.jpg` are 16:9 alpine valley vistas (NOT 360° equirectangular
 *     maps!). Previously setting `EquirectangularReflectionMapping` at 31° FOV zoomed into a
 *     tiny blurry cliff patch. Now rendered on `scene.background` with `UVMapping` + aspect-exact
 *     cover fit + gentle parallax so wide snowy peaks, lake, sun & moon sit clearly above the railing.
 *  3. Dedicated Night front-quarter fill & contour rim lights + lifted envMapIntensity keep
 *     dark cars crisp and readable under the starry alpine night sky.
 */

export const WORLD_UNITS_PER_METER = 0.003388;
const DECK_FLOOR_RAW_TOP_Y = 0.0; // verified from overlook_deck_floor 'Honed basalt' primitive max.y

export const LOBBY_OVERLOOK_GLB_URL = '/models/env/lobby_overlook.glb';
export const LOBBY_BG_URLS = {
  day: '/models/env/lobby_bg_day.jpg',
  sunset: '/models/env/lobby_bg_sunset.jpg',
  night: '/models/env/lobby_bg_night.jpg',
} as const;

export type LobbyLightingPreset = 'day' | 'sunset' | 'night';

const PRESET_INDEX: Record<LobbyLightingPreset, number> = {
  day: 0,
  sunset: 1,
  night: 2,
};

const SUN_COLORS = [0xf4f8ff, 0xffb062, 0xb2d0ff].map((h) => new THREE.Color(h));
const SKY_COLORS = [0xdff2ff, 0xffeadc, 0x8eb8ff].map((h) => new THREE.Color(h));
const GROUND_BOUNCE_COLORS = [0x98b3d1, 0x726475, 0x2e3f5e].map((h) => new THREE.Color(h));
const FOG_COLORS = [0xc6dff5, 0xd9a78e, 0x142340].map((h) => new THREE.Color(h));

export const LOBBY_EXPOSURES = {
  day: 1.24,
  sunset: 1.08,
  night: 1.02,
} as const;

const SUN_INTENSITIES = [3.45, 3.25, 1.65];
const SKY_INTENSITIES = [1.58, 1.05, 0.84];
const ENV_INTENSITIES = [1.12, 0.96, 0.98];
const EXPOSURES = [LOBBY_EXPOSURES.day, LOBBY_EXPOSURES.sunset, LOBBY_EXPOSURES.night];
const LAMP_POWER = [0.0, 1.05, 1.65];

// Exact raw-meter coordinates of the 4 corner bollards + overhead pole lamp in lobby_overlook.glb
const LAMP_COORDS_RAW: [number, number, number][] = [
  [-8.33, 0.81, 5.185],
  [-8.33, 0.81, -2.2],
  [8.33, 0.81, -1.88],
  [8.33, 0.81, 5.158],
  [-6.41, 4.95, -4.16],
];

function createLampGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Neutral tintable smooth Gaussian falloff (tinted warm amber in Sunset, cool/neutral white #dce8ff in Night)
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.14, 'rgba(248, 250, 255, 0.42)');
    grad.addColorStop(0.30, 'rgba(238, 244, 255, 0.18)');
    grad.addColorStop(0.54, 'rgba(224, 236, 255, 0.06)');
    grad.addColorStop(0.78, 'rgba(216, 232, 255, 0.015)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Cover-fit a flat 16:9 landscape texture inside `scene.background` with zero stretch/crop bias. */
function applyCoverFitTexture(
  tex: THREE.Texture,
  viewportAspect: number,
  parallaxX: number,
  verticalBias: number
) {
  const img = tex.image as { width?: number; height?: number } | undefined;
  const imgW = img?.width || 16;
  const imgH = img?.height || 9;
  const imgAspect = Math.max(0.1, imgW / Math.max(1, imgH));
  const viewAspect = Math.max(0.25, viewportAspect);

  // Tiny horizontal bleed (0.98) preserves full snowy mountain peaks & open sky without over-zooming
  const parallaxMargin = 0.98;
  let repX = parallaxMargin;
  let repY = parallaxMargin;

  if (viewAspect > imgAspect) {
    // Viewport wider than image: crop vertically, keep full width
    repX = parallaxMargin;
    repY = (imgAspect / viewAspect) * parallaxMargin;
  } else {
    // Viewport taller than image (mobile portrait): crop horizontally, keep full height/sky
    repY = parallaxMargin;
    repX = (viewAspect / imgAspect) * parallaxMargin;
  }

  const maxOffX = Math.max(0, 1.0 - repX);
  const maxOffY = Math.max(0, 1.0 - repY);
  const offX = THREE.MathUtils.clamp(maxOffX * 0.5 + parallaxX * maxOffX * 0.45, 0, maxOffX);
  const offY = THREE.MathUtils.clamp(maxOffY * 0.5 + verticalBias * maxOffY, 0, maxOffY);

  tex.repeat.set(repX, repY);
  tex.offset.set(offX, offY);
}

export interface AlpineLobbyDeckRig {
  rootGroup: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  setVisible: (visible: boolean) => void;
  preload: () => void;
  setPreset: (preset: LobbyLightingPreset, instant?: boolean) => void;
  getPreset: () => LobbyLightingPreset;
  getDeckSurfaceLocalY: () => number;
  getActiveBgTexture: () => THREE.Texture | null;
  getActiveEnvTexture: () => THREE.Texture | null;
  isModelLoaded: () => boolean;
  update: (
    dt: number,
    cameraWorldPos: THREE.Vector3,
    activeForScene: boolean,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer
  ) => void;
  dispose: () => void;
}

export function createAlpineLobbyDeckRig(
  renderer: THREE.WebGLRenderer,
  parentGroup: THREE.Object3D,
  options: {
    initialPreset?: LobbyLightingPreset;
    isSoftwareGl?: boolean;
    onEnvUpdated?: (preset: LobbyLightingPreset, envTex: THREE.Texture, bgTex: THREE.Texture) => void;
    onModelLoaded?: () => void;
  } = {}
): AlpineLobbyDeckRig {
  const isSoftwareGl = Boolean(options.isSoftwareGl);
  let activePreset: LobbyLightingPreset = options.initialPreset || 'sunset';
  let disposed = false;
  let modelLoaded = false;
  let modelLoadStarted = false;
  let deckSurfaceLocalY = 0.0;
  let curPower = LAMP_POWER[PRESET_INDEX[activePreset]];
  let currentExposure: number = EXPOSURES[PRESET_INDEX[activePreset]];
  let currentEnvIntensity = ENV_INTENSITIES[PRESET_INDEX[activePreset]];

  const rootGroup = new THREE.Group();
  rootGroup.name = 'AlpineLobbyDeckRig';
  rootGroup.visible = false;
  rootGroup.frustumCulled = false;
  parentGroup.add(rootGroup);

  // Scaled GLB mount (1 raw meter = 0.003388 world units; deck top snapped flush to local Y = 0)
  const modelRoot = new THREE.Group();
  modelRoot.name = 'AlpineLobbyOverlookModelRoot';
  modelRoot.scale.setScalar(WORLD_UNITS_PER_METER);
  modelRoot.position.set(0, -DECK_FLOOR_RAW_TOP_Y * WORLD_UNITS_PER_METER, 0);
  modelRoot.frustumCulled = false;
  rootGroup.add(modelRoot);

  // Soft sun directional light with tight deck/car shadow frustum
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(0, 0.002, 0);
  rootGroup.add(sunTarget);

  const sunLight = new THREE.DirectionalLight(
    SUN_COLORS[PRESET_INDEX[activePreset]],
    SUN_INTENSITIES[PRESET_INDEX[activePreset]]
  );
  sunLight.target = sunTarget;
  sunLight.castShadow = !isSoftwareGl;
  const shadowRes = isSoftwareGl ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowRes, shadowRes);
  const shHalf = 7.2 * WORLD_UNITS_PER_METER; // tight ~±0.0244 wu frustum for crisp grounded car shadows
  sunLight.shadow.camera.left = -shHalf;
  sunLight.shadow.camera.right = shHalf;
  sunLight.shadow.camera.top = shHalf;
  sunLight.shadow.camera.bottom = -shHalf;
  sunLight.shadow.camera.near = 0.01;
  sunLight.shadow.camera.far = 55 * WORLD_UNITS_PER_METER;
  sunLight.shadow.bias = -0.00018;
  sunLight.shadow.normalBias = 0.010 * WORLD_UNITS_PER_METER;
  sunLight.shadow.radius = 2.2;
  rootGroup.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(
    SKY_COLORS[PRESET_INDEX[activePreset]],
    GROUND_BOUNCE_COLORS[PRESET_INDEX[activePreset]],
    SKY_INTENSITIES[PRESET_INDEX[activePreset]]
  );
  rootGroup.add(hemiLight);

  // Crisp front-quarter fill so dark supercars, bumper aero & wheels stay vivid overlooking the valley
  const frontFillLight = new THREE.DirectionalLight(0xdcebff, 0.55);
  frontFillLight.position.set(-0.024, 0.020, 0.042);
  frontFillLight.target = sunTarget;
  rootGroup.add(frontFillLight);

  // Dedicated soft overhead/front-quarter Night car contour fill + cool-silver rim light
  const nightCarRimLight = new THREE.DirectionalLight(0xc4dcff, 0.0);
  nightCarRimLight.position.set(0.028, 0.016, 0.024);
  nightCarRimLight.target = sunTarget;
  rootGroup.add(nightCarRimLight);

  // Warm golden Sunset rim highlight wrapping across car roof, hood & rear wing
  const sunsetRimLight = new THREE.DirectionalLight(0xffbe6b, 0.0);
  sunsetRimLight.position.set(0.022, 0.015, -0.028);
  sunsetRimLight.target = sunTarget;
  rootGroup.add(sunsetRimLight);

  function applySunPosition(preset: LobbyLightingPreset) {
    const idx = PRESET_INDEX[preset];
    // Day: clean left-rear alpine sun; Sunset: low center-right valley sun casting shadow forward-left; Night: upper-right crescent moon
    const sx = idx === 0 ? -15 : idx === 1 ? 24 : 16;
    const sy = idx === 0 ? 25 : idx === 1 ? 7.2 : 20;
    const sz = idx === 0 ? -26 : idx === 1 ? -26 : -18;
    sunLight.position.set(
      sx * WORLD_UNITS_PER_METER,
      sy * WORLD_UNITS_PER_METER,
      sz * WORLD_UNITS_PER_METER
    );
  }
  applySunPosition(activePreset);

  // Bollard & pole lamp lights + additive amber flares
  const glowTex = createLampGlowTexture();
  const lampLights: THREE.PointLight[] = [];
  const lampFlares: THREE.Sprite[] = [];
  const lampBaseWorldPositions: THREE.Vector3[] = [];

  for (let i = 0; i < LAMP_COORDS_RAW.length; i++) {
    const [rx, ry, rz] = LAMP_COORDS_RAW[i];
    const isPole = ry > 2.0;
    const wx = rx * WORLD_UNITS_PER_METER;
    const wy = ry * WORLD_UNITS_PER_METER;
    const wz = rz * WORLD_UNITS_PER_METER;
    lampBaseWorldPositions.push(new THREE.Vector3(wx, wy, wz));

    const pLight = new THREE.PointLight(
      0xdce8ff,
      0.0,
      (isPole ? 12.5 : 4.6) * WORLD_UNITS_PER_METER,
      1.5
    );
    pLight.position.set(wx, wy, wz);
    pLight.castShadow = false;
    rootGroup.add(pLight);
    lampLights.push(pLight);

    const flareMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(isPole ? 0xdce8ff : 0xffcfa0),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const flare = new THREE.Sprite(flareMat);
    flare.position.set(wx, wy, wz);
    flare.scale.set(
      (isPole ? 2.10 : 1.20) * WORLD_UNITS_PER_METER,
      (isPole ? 1.85 : 1.08) * WORLD_UNITS_PER_METER,
      1.0
    );
    flare.frustumCulled = false;
    rootGroup.add(flare);
    lampFlares.push(flare);
  }

  // Track GLB resources for clean disposal
  const ownedGeos = new Set<THREE.BufferGeometry>();
  const ownedMats = new Set<THREE.Material>();
  let opalLensMat: THREE.MeshStandardMaterial | null = null;

  // Separate UV-mapped background textures (crisp 16:9 vistas) + PMREM environment maps
  const texLoader = new THREE.TextureLoader();
  let pmremGen: THREE.PMREMGenerator | null = null;
  const bgTextures: Partial<Record<LobbyLightingPreset, THREE.Texture>> = {};
  const pmremTargets: Partial<Record<LobbyLightingPreset, THREE.WebGLRenderTarget>> = {};
  const loadingPresets = new Set<LobbyLightingPreset>();

  function loadBackdropPreset(preset: LobbyLightingPreset) {
    if (disposed || bgTextures[preset] || loadingPresets.has(preset)) return;
    loadingPresets.add(preset);
    texLoader.load(
      LOBBY_BG_URLS[preset],
      (tex) => {
        loadingPresets.delete(preset);
        if (disposed) {
          tex.dispose();
          return;
        }
        // Background texture uses flat UVMapping + aspect-exact cover fit (zero rock-cliff stretching!)
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.UVMapping;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        bgTextures[preset] = tex;

        // Clone solely for equirectangular PMREM reflections on car body & honed basalt deck
        const envClone = tex.clone();
        envClone.mapping = THREE.EquirectangularReflectionMapping;
        envClone.needsUpdate = true;
        try {
          if (!pmremGen) {
            pmremGen = new THREE.PMREMGenerator(renderer);
            pmremGen.compileEquirectangularShader();
          }
          const rt = pmremGen.fromEquirectangular(envClone);
          if (pmremTargets[preset]) pmremTargets[preset]!.dispose();
          pmremTargets[preset] = rt;
          options.onEnvUpdated?.(preset, rt.texture, tex);
        } catch {
          // keep background texture even if PMREM fails
        } finally {
          envClone.dispose();
        }
      },
      undefined,
      () => {
        loadingPresets.delete(preset);
      }
    );
  }

  function ensureModelLoaded() {
    if (disposed || modelLoadStarted) return;
    modelLoadStarted = true;
    const loader = getSharedGltfLoader();
    loader.load(
      LOBBY_OVERLOOK_GLB_URL,
      (gltf) => {
        if (disposed || !gltf?.scene) return;
        const deckModel = gltf.scene;
        deckModel.frustumCulled = false;
        const deckFloorMeshes: THREE.Mesh[] = [];
        const basaltTopMeshes: THREE.Mesh[] = [];

        deckModel.traverse((obj) => {
          obj.frustumCulled = false;
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false; // prevent disappearing deck on scaled 0.003388 bounds after mode return
          if (
            mesh.name.toLowerCase().includes('deck_floor') ||
            mesh.parent?.name?.toLowerCase().includes('deck_floor')
          ) {
            deckFloorMeshes.push(mesh);
          }
          if (mesh.geometry) ownedGeos.add(mesh.geometry);
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const rawMat of mats) {
            if (!rawMat) continue;
            ownedMats.add(rawMat);
            const mat = rawMat as THREE.MeshStandardMaterial;
            if (mat.name === 'Opal glass') {
              opalLensMat = mat;
              mat.emissive.setRGB(1.0, 0.56, 0.20);
              mat.emissiveIntensity = LAMP_POWER[PRESET_INDEX[activePreset]] * 1.85;
            } else if (mat.name === 'Honed basalt') {
              // Fresh silver-grey concrete deck clarity with subtle sky/sun roughness sheen
              mat.roughness = Math.min(mat.roughness ?? 0.58, 0.44);
              mat.envMapIntensity = 0.96;
              if (mat.color) mat.color.multiplyScalar(1.14);
              basaltTopMeshes.push(mesh);
            } else if (mat.name === 'Satin stainless') {
              mat.envMapIntensity = 1.08;
            } else if (mat.isMeshStandardMaterial) {
              mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 0.78, 0.85);
            }
          }
        });

        modelRoot.add(deckModel);
        modelRoot.position.y = 0.0;
        // Force full ancestor chain world matrix update (showroomGroup -> rootGroup -> modelRoot -> deckModel)
        rootGroup.updateWorldMatrix(true, true);

        // Measure true top concrete surface height via 5-point downward Raycaster onto Honed basalt (fallback: Box3.max.y)
        const measureTargets = basaltTopMeshes.length > 0 ? basaltTopMeshes : deckFloorMeshes;
        let measuredWorldTopY: number | null = null;
        if (measureTargets.length > 0) {
          const raycaster = new THREE.Raycaster(
            new THREE.Vector3(0, 0.05, 0),
            new THREE.Vector3(0, -1, 0),
            0,
            0.2
          );
          const rootWorld = new THREE.Vector3();
          rootGroup.getWorldPosition(rootWorld);
          const sampleOffsets: [number, number][] = [
            [0, 0],
            [-0.006, -0.004],
            [0.006, -0.004],
            [-0.006, 0.004],
            [0.006, 0.004],
          ];
          for (const [ox, oz] of sampleOffsets) {
            raycaster.ray.origin.set(rootWorld.x + ox, rootWorld.y + 0.05, rootWorld.z + oz);
            const hits = raycaster.intersectObjects(measureTargets, true);
            if (hits.length > 0 && (measuredWorldTopY === null || hits[0].point.y > measuredWorldTopY)) {
              measuredWorldTopY = hits[0].point.y;
            }
          }
          if (measuredWorldTopY === null) {
            const box = new THREE.Box3();
            measureTargets.forEach((m) => box.expandByObject(m));
            if (Number.isFinite(box.max.y)) measuredWorldTopY = box.max.y;
          }
          if (measuredWorldTopY !== null) {
            const offsetErr = measuredWorldTopY - rootWorld.y;
            modelRoot.position.y -= offsetErr;
            rootGroup.updateWorldMatrix(true, true);
            deckSurfaceLocalY = 0.0;
            console.info(
              `[AlpineLobbyDeck] Snapped deck top surface flush to local Y=0.00000 (world Y=${rootWorld.y.toFixed(5)}, raycastCorrection=${(-offsetErr).toFixed(6)} wu)`
            );
          }
        }

        modelLoaded = true;
        sunLight.shadow.needsUpdate = true;
        options.onModelLoaded?.();
      },
      undefined,
      (err) => {
        console.warn('[AlpineLobbyDeck] Failed to load lobby_overlook.glb:', err);
      }
    );
  }

  // Load active preset immediately, then stagger-preload the other two so Day/Sunset/Night toggles have zero hitch
  loadBackdropPreset(activePreset);
  const _otherPresets = (['day', 'sunset', 'night'] as LobbyLightingPreset[]).filter((p) => p !== activePreset);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => {
      if (!disposed) loadBackdropPreset(_otherPresets[0]);
    }, 150);
    window.setTimeout(() => {
      if (!disposed) loadBackdropPreset(_otherPresets[1]);
    }, 420);
  }
  ensureModelLoaded();

  const _toCam = new THREE.Vector3();
  const _rootWorld = new THREE.Vector3();
  const _drawSize = new THREE.Vector2();
  const _fogColorWork = FOG_COLORS[PRESET_INDEX[activePreset]].clone();
  const _lobbyFog = new THREE.Fog(_fogColorWork.getHex(), 0.14, 0.95);
  const _sunsetPoleColor = new THREE.Color(0xffb662);
  const _nightPoleColor = new THREE.Color(0xdce8ff);
  const _sunsetBollardColor = new THREE.Color(0xffae56);
  const _nightBollardColor = new THREE.Color(0xcfdfff);
  const _poleColWork = new THREE.Color();
  const _bollardColWork = new THREE.Color();

  function setPreset(preset: LobbyLightingPreset, instant = false) {
    const valid: LobbyLightingPreset =
      preset === 'day' || preset === 'sunset' || preset === 'night' ? preset : 'sunset';
    activePreset = valid;
    loadBackdropPreset(valid);
    applySunPosition(valid);
    sunLight.shadow.needsUpdate = true;
    if (instant) {
      const idx = PRESET_INDEX[valid];
      sunLight.color.copy(SUN_COLORS[idx]);
      sunLight.intensity = SUN_INTENSITIES[idx];
      hemiLight.color.copy(SKY_COLORS[idx]);
      hemiLight.groundColor.copy(GROUND_BOUNCE_COLORS[idx]);
      hemiLight.intensity = SKY_INTENSITIES[idx];
      _fogColorWork.copy(FOG_COLORS[idx]);
      curPower = LAMP_POWER[idx];
      currentExposure = EXPOSURES[idx];
      currentEnvIntensity = ENV_INTENSITIES[idx];
    }
  }

  return {
    rootGroup,
    sunLight,
    hemiLight,
    setVisible(visible: boolean) {
      rootGroup.visible = visible;
      modelRoot.visible = visible;
      if (visible) {
        ensureModelLoaded();
        loadBackdropPreset(activePreset);
      }
    },
    preload() {
      ensureModelLoaded();
      loadBackdropPreset(activePreset);
    },
    setPreset,
    getPreset: () => activePreset,
    getDeckSurfaceLocalY: () => deckSurfaceLocalY,
    getActiveBgTexture: () => bgTextures[activePreset] || bgTextures.sunset || bgTextures.day || null,
    getActiveEnvTexture: () =>
      pmremTargets[activePreset]?.texture ||
      pmremTargets.sunset?.texture ||
      pmremTargets.day?.texture ||
      null,
    isModelLoaded: () => modelLoaded,
    update(dt, cameraWorldPos, activeForScene, scene, targetRenderer) {
      if (!rootGroup.visible || !activeForScene || disposed) return;
      const idx = PRESET_INDEX[activePreset];
      const alpha = 1.0 - Math.exp(-Math.max(0.001, dt) * 6.5);

      sunLight.color.lerp(SUN_COLORS[idx], alpha);
      sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, SUN_INTENSITIES[idx], alpha);
      hemiLight.color.lerp(SKY_COLORS[idx], alpha);
      hemiLight.groundColor.lerp(GROUND_BOUNCE_COLORS[idx], alpha);
      hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, SKY_INTENSITIES[idx], alpha);
      _fogColorWork.lerp(FOG_COLORS[idx], alpha);
      curPower = THREE.MathUtils.lerp(curPower, LAMP_POWER[idx], alpha);
      currentExposure = THREE.MathUtils.lerp(currentExposure, EXPOSURES[idx], alpha);
      currentEnvIntensity = THREE.MathUtils.lerp(currentEnvIntensity, ENV_INTENSITIES[idx], alpha);

      // Soft front-quarter fill, warm Sunset golden rim & crisp cool-silver Night rim pop
      const targetFrontFill = idx === 2 ? 1.22 : idx === 1 ? 0.64 : 0.72;
      const targetNightRim = idx === 2 ? 1.75 : 0.0;
      const targetSunsetRim = idx === 1 ? 1.35 : 0.0;
      frontFillLight.intensity = THREE.MathUtils.lerp(frontFillLight.intensity, targetFrontFill, alpha);
      nightCarRimLight.intensity = THREE.MathUtils.lerp(nightCarRimLight.intensity, targetNightRim, alpha);
      sunsetRimLight.intensity = THREE.MathUtils.lerp(sunsetRimLight.intensity, targetSunsetRim, alpha);

      // Match overhead lamppost color to bulb: cool/neutral white (#dce8ff) at Night, warm amber at Sunset
      const lampNightMix = idx === 2 ? 1.0 : 0.0;
      _poleColWork.copy(_sunsetPoleColor).lerp(_nightPoleColor, lampNightMix);
      _bollardColWork.copy(_sunsetBollardColor).lerp(_nightBollardColor, lampNightMix);
      if (opalLensMat) {
        opalLensMat.emissive.lerp(_poleColWork, alpha);
        opalLensMat.emissiveIntensity = curPower * 1.65;
      }

      rootGroup.getWorldPosition(_rootWorld);
      for (let i = 0; i < lampLights.length; i++) {
        const isPole = i === 4;
        const targetCol = isPole ? _poleColWork : _bollardColWork;
        lampLights[i].color.lerp(targetCol, alpha);
        lampLights[i].intensity = (isPole ? 0.018 : 0.0034) * curPower;
        const flare = lampFlares[i];
        flare.visible = curPower > 0.02;
        if (flare.visible) {
          _toCam.set(
            cameraWorldPos.x - (_rootWorld.x + lampBaseWorldPositions[i].x),
            cameraWorldPos.y - (_rootWorld.y + lampBaseWorldPositions[i].y),
            cameraWorldPos.z - (_rootWorld.z + lampBaseWorldPositions[i].z)
          );
          if (_toCam.lengthSq() > 1e-10) {
            _toCam.normalize();
            flare.position
              .copy(lampBaseWorldPositions[i])
              .addScaledVector(_toCam, (isPole ? 0.24 : 0.20) * WORLD_UNITS_PER_METER);
          }
          const fm = flare.material as THREE.SpriteMaterial;
          fm.color.lerp(targetCol, alpha);
          fm.opacity = Math.min(0.68, curPower * 0.40);
        }
      }

      // Apply aspect-exact cover fit to wide alpine landscape background (full peaks, valley & open sky!)
      const bgTex = bgTextures[activePreset];
      if (bgTex) {
        targetRenderer.getSize(_drawSize);
        const aspect = _drawSize.x / Math.max(1, _drawSize.y);
        const camOffsetX = THREE.MathUtils.clamp((cameraWorldPos.x - _rootWorld.x) * 3.5, -1, 1);
        // Gentle positive vertical bias keeps full snowy mountain peaks & open sky cleanly above the railing
        applyCoverFitTexture(bgTex, aspect, camOffsetX, 0.06);
        if (scene.background !== bgTex) {
          scene.background = bgTex;
        }
      } else if (scene.background !== _fogColorWork) {
        scene.background = _fogColorWork;
      }
      scene.backgroundBlurriness = 0.0;
      // Slightly restrain Day background brightness (0.94) so brightest white clouds keep wispy detail under ACES Filmic
      scene.backgroundIntensity = idx === 2 ? 0.92 : idx === 1 ? 0.96 : 0.94;
      scene.backgroundRotation.y = 0.0;

      const envTex = pmremTargets[activePreset]?.texture;
      if (envTex && scene.environment !== envTex) {
        scene.environment = envTex;
      }
      scene.environmentIntensity = currentEnvIntensity;
      targetRenderer.toneMappingExposure = currentExposure;

      // Gentle horizon haze blends back railing & right-cliff edge into distant valley while keeping car razor-sharp
      _lobbyFog.color.copy(_fogColorWork);
      _lobbyFog.near = 0.056;
      _lobbyFog.far = 0.28;
      scene.fog = _lobbyFog;
    },
    dispose() {
      disposed = true;
      parentGroup.remove(rootGroup);
      ownedGeos.forEach((g) => g.dispose());
      ownedGeos.clear();
      ownedMats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose?.();
        std.normalMap?.dispose?.();
        std.roughnessMap?.dispose?.();
        std.dispose?.();
      });
      ownedMats.clear();
      glowTex.dispose();
      lampFlares.forEach((f) => (f.material as THREE.SpriteMaterial).dispose());
      Object.values(bgTextures).forEach((t) => t?.dispose?.());
      Object.values(pmremTargets).forEach((rt) => rt?.dispose?.());
      pmremGen?.dispose?.();
      pmremGen = null;
      sunLight.shadow?.dispose?.();
    },
  };
}
