import * as THREE from 'three';
import { getSharedGltfLoader } from '../scene/PbrAssetManager.js';

/**
 * Alpine Mountain Pass Deck ("Passo Sera" Lobby Overlook)
 *
 * Loads `/models/env/lobby_overlook.glb` scaled by `WORLD_UNITS_PER_METER = 0.003388`
 * with deck top (`overlook_deck_floor` max.y = -0.24m raw) shifted flush to local `Y = 0`.
 * Supports 3 switchable sky/mountain backdrop & lighting presets:
 *  - 'day'    : Crisp cool-blue daylight + soft deck sun shadow
 *  - 'sunset' : Warm golden-orange low sun hitting railing & deck + glowing corner bollards
 *  - 'night'  : Deep-blue moonlight + warm emissive bollard & pole lamp lights
 */

export const WORLD_UNITS_PER_METER = 0.003388;
const DECK_FLOOR_RAW_TOP_Y = -0.24; // verified from lobby_overlook.glb overlook_deck_floor max.y
const DECK_Y_OFFSET = -DECK_FLOOR_RAW_TOP_Y * WORLD_UNITS_PER_METER; // +0.00081312 wu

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

const SUN_COLORS = [0xe0efff, 0xffad68, 0x9abaff].map((h) => new THREE.Color(h));
const SKY_COLORS = [0xe2edff, 0xffefe9, 0x93baff].map((h) => new THREE.Color(h));
const GROUND_BOUNCE_COLORS = [0x6c7582, 0x655866, 0x26314a].map((h) => new THREE.Color(h));
const FOG_COLORS = [0xc9dcf0, 0x9e7d78, 0x0f1930].map((h) => new THREE.Color(h));

const SUN_INTENSITIES = [2.4, 3.1, 0.95];
const SKY_INTENSITIES = [1.05, 0.85, 0.42];
const ENV_INTENSITIES = [0.68, 0.72, 0.44];
const EXPOSURES = [0.96, 0.98, 0.84];
const LAMP_POWER = [0.0, 1.0, 1.65];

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
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 200, 128, 1.0)');
    grad.addColorStop(0.14, 'rgba(255, 176, 84, 0.65)');
    grad.addColorStop(0.32, 'rgba(255, 150, 56, 0.22)');
    grad.addColorStop(0.62, 'rgba(255, 128, 40, 0.05)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface AlpineLobbyDeckRig {
  rootGroup: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  setVisible: (visible: boolean) => void;
  setPreset: (preset: LobbyLightingPreset, instant?: boolean) => void;
  getPreset: () => LobbyLightingPreset;
  getActiveBgTexture: () => THREE.Texture | null;
  getActiveEnvTexture: () => THREE.Texture | null;
  isModelLoaded: () => boolean;
  update: (dt: number, cameraWorldPos: THREE.Vector3, activeForScene: boolean, scene: THREE.Scene, renderer: THREE.WebGLRenderer) => void;
  dispose: () => void;
}

export function createAlpineLobbyDeckRig(
  renderer: THREE.WebGLRenderer,
  parentGroup: THREE.Object3D,
  options: {
    initialPreset?: LobbyLightingPreset;
    isSoftwareGl?: boolean;
    onEnvUpdated?: (preset: LobbyLightingPreset, envTex: THREE.Texture, bgTex: THREE.Texture) => void;
  } = {}
): AlpineLobbyDeckRig {
  const isSoftwareGl = Boolean(options.isSoftwareGl);
  let activePreset: LobbyLightingPreset = options.initialPreset || 'sunset';
  let disposed = false;
  let modelLoaded = false;
  let modelLoadStarted = false;
  let curPower = LAMP_POWER[PRESET_INDEX[activePreset]];
  let currentExposure = EXPOSURES[PRESET_INDEX[activePreset]];
  let currentEnvIntensity = ENV_INTENSITIES[PRESET_INDEX[activePreset]];

  const rootGroup = new THREE.Group();
  rootGroup.name = 'AlpineLobbyDeckRig';
  rootGroup.visible = false;
  parentGroup.add(rootGroup);

  // Scaled GLB mount (1 raw meter = 0.003388 world units; deck top snapped flush to Y = 0)
  const modelRoot = new THREE.Group();
  modelRoot.name = 'AlpineLobbyOverlookModelRoot';
  modelRoot.scale.setScalar(WORLD_UNITS_PER_METER);
  modelRoot.position.set(0, DECK_Y_OFFSET, 0);
  rootGroup.add(modelRoot);

  // Soft sun directional light with tight deck/car shadow frustum
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(0, 0.002, 0);
  rootGroup.add(sunTarget);

  const sunLight = new THREE.DirectionalLight(SUN_COLORS[PRESET_INDEX[activePreset]], SUN_INTENSITIES[PRESET_INDEX[activePreset]]);
  sunLight.target = sunTarget;
  sunLight.castShadow = !isSoftwareGl;
  const shadowRes = isSoftwareGl ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowRes, shadowRes);
  const shHalf = 11.5 * WORLD_UNITS_PER_METER;
  sunLight.shadow.camera.left = -shHalf;
  sunLight.shadow.camera.right = shHalf;
  sunLight.shadow.camera.top = shHalf;
  sunLight.shadow.camera.bottom = -shHalf;
  sunLight.shadow.camera.near = 0.01;
  sunLight.shadow.camera.far = 65 * WORLD_UNITS_PER_METER;
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.014 * WORLD_UNITS_PER_METER;
  sunLight.shadow.radius = 2.4;
  rootGroup.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(
    SKY_COLORS[PRESET_INDEX[activePreset]],
    GROUND_BOUNCE_COLORS[PRESET_INDEX[activePreset]],
    SKY_INTENSITIES[PRESET_INDEX[activePreset]]
  );
  rootGroup.add(hemiLight);

  // Crisp subtle fill so car front bumper & wheels read cleanly overlooking the valley
  const frontFillLight = new THREE.DirectionalLight(0xdcebff, 0.34);
  frontFillLight.position.set(-0.022, 0.018, 0.036);
  frontFillLight.target = sunTarget;
  rootGroup.add(frontFillLight);

  // Position sun per preset
  function applySunPosition(preset: LobbyLightingPreset) {
    const idx = PRESET_INDEX[preset];
    const sx = idx === 0 ? -15 : 15;
    const sy = idx === 0 ? 25 : idx === 1 ? 7 : 17;
    const sz = -26;
    sunLight.position.set(sx * WORLD_UNITS_PER_METER, sy * WORLD_UNITS_PER_METER, sz * WORLD_UNITS_PER_METER);
  }
  applySunPosition(activePreset);

  // Bollard & pole lamp lights + additive flares
  const glowTex = createLampGlowTexture();
  const lampLights: THREE.PointLight[] = [];
  const lampFlares: THREE.Sprite[] = [];
  const lampBaseWorldPositions: THREE.Vector3[] = [];

  for (let i = 0; i < LAMP_COORDS_RAW.length; i++) {
    const [rx, ry, rz] = LAMP_COORDS_RAW[i];
    const isPole = ry > 2.0;
    const wx = rx * WORLD_UNITS_PER_METER;
    const wy = ry * WORLD_UNITS_PER_METER + DECK_Y_OFFSET;
    const wz = rz * WORLD_UNITS_PER_METER;
    lampBaseWorldPositions.push(new THREE.Vector3(wx, wy, wz));

    const pLight = new THREE.PointLight(
      0xffb466,
      0.0,
      (isPole ? 11.5 : 4.2) * WORLD_UNITS_PER_METER,
      1.6
    );
    pLight.position.set(wx, wy, wz);
    pLight.castShadow = false;
    rootGroup.add(pLight);
    lampLights.push(pLight);

    const flareMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const flare = new THREE.Sprite(flareMat);
    flare.position.set(wx, wy, wz);
    flare.scale.set(
      (isPole ? 2.4 : 1.32) * WORLD_UNITS_PER_METER,
      (isPole ? 2.1 : 1.18) * WORLD_UNITS_PER_METER,
      1.0
    );
    rootGroup.add(flare);
    lampFlares.push(flare);
  }

  // Track GLB resources for clean disposal
  const ownedGeos = new Set<THREE.BufferGeometry>();
  const ownedMats = new Set<THREE.Material>();
  let opalLensMat: THREE.MeshStandardMaterial | null = null;

  // Lazy load equirectangular sky/mountain backdrops + PMREM env maps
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
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.needsUpdate = true;
        bgTextures[preset] = tex;
        try {
          if (!pmremGen) {
            pmremGen = new THREE.PMREMGenerator(renderer);
            pmremGen.compileEquirectangularShader();
          }
          const rt = pmremGen.fromEquirectangular(tex);
          if (pmremTargets[preset]) pmremTargets[preset]!.dispose();
          pmremTargets[preset] = rt;
          options.onEnvUpdated?.(preset, rt.texture, tex);
        } catch {
          // keep background texture even if PMREM fails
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
        deckModel.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = true;
          if (mesh.geometry) ownedGeos.add(mesh.geometry);
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const rawMat of mats) {
            if (!rawMat) continue;
            ownedMats.add(rawMat);
            const mat = rawMat as THREE.MeshStandardMaterial;
            if (mat.name === 'Opal glass') {
              opalLensMat = mat;
              mat.emissive.setRGB(1.0, 0.48, 0.13);
              mat.emissiveIntensity = LAMP_POWER[PRESET_INDEX[activePreset]] * 2.8;
            } else if (mat.name === 'Honed basalt') {
              // Subtle weathered/wet concrete deck reflections
              mat.roughness = Math.min(mat.roughness ?? 0.65, 0.62);
              mat.envMapIntensity = 0.72;
            } else if (mat.name === 'Satin stainless') {
              mat.envMapIntensity = 1.05;
            } else if (mat.isMeshStandardMaterial) {
              mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 0.75, 0.8);
            }
          }
        });
        modelRoot.add(deckModel);
        modelLoaded = true;
        sunLight.shadow.needsUpdate = true;
      },
      undefined,
      (err) => {
        console.warn('[AlpineLobbyDeck] Failed to load lobby_overlook.glb:', err);
      }
    );
  }

  // Kick off active preset + model immediately (lazy remaining presets right after)
  loadBackdropPreset(activePreset);
  ensureModelLoaded();
  setTimeout(() => {
    if (disposed) return;
    (['day', 'sunset', 'night'] as LobbyLightingPreset[]).forEach((p) => {
      if (p !== activePreset) loadBackdropPreset(p);
    });
  }, 450);

  const _toCam = new THREE.Vector3();
  const _fogColorWork = FOG_COLORS[PRESET_INDEX[activePreset]].clone();
  const _lobbyFog = new THREE.Fog(_fogColorWork.getHex(), 0.08, 0.65);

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
      if (visible) {
        ensureModelLoaded();
        loadBackdropPreset(activePreset);
      }
    },
    setPreset,
    getPreset: () => activePreset,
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

      if (opalLensMat) {
        opalLensMat.emissiveIntensity = curPower * 2.8;
      }

      for (let i = 0; i < lampLights.length; i++) {
        const isPole = i === 4;
        // Scale-tuned intensities for WORLD_UNITS_PER_METER = 0.003388
        lampLights[i].intensity = (isPole ? 0.018 : 0.0038) * curPower;
        const flare = lampFlares[i];
        flare.visible = curPower > 0.02;
        if (flare.visible) {
          _toCam.subVectors(cameraWorldPos, lampBaseWorldPositions[i]);
          if (_toCam.lengthSq() > 1e-10) {
            _toCam.normalize();
            flare.position
              .copy(lampBaseWorldPositions[i])
              .addScaledVector(_toCam, (isPole ? 0.22 : 0.18) * WORLD_UNITS_PER_METER);
          }
          (flare.material as THREE.SpriteMaterial).opacity = Math.min(0.88, curPower * 0.56);
        }
      }

      // Sync backdrop texture, environment reflections, fog & exposure
      const bgTex = bgTextures[activePreset];
      if (bgTex && scene.background !== bgTex) {
        scene.background = bgTex;
      }
      scene.backgroundBlurriness = 0.0;
      scene.backgroundIntensity = idx === 2 ? 0.72 : idx === 1 ? 0.94 : 0.98;
      scene.backgroundRotation.y = -0.35;

      const envTex = pmremTargets[activePreset]?.texture;
      if (envTex && scene.environment !== envTex) {
        scene.environment = envTex;
      }
      scene.environmentIntensity = currentEnvIntensity;
      targetRenderer.toneMappingExposure = currentExposure;

      _lobbyFog.color.copy(_fogColorWork);
      _lobbyFog.near = 0.095;
      _lobbyFog.far = 0.85;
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
