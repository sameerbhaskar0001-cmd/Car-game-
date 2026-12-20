import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

/**
 * Showroom & Garage Studio Environment — adapted from LibreCorsa (`showroom-garage.ts`).
 *
 * Upgraded with 2K Poly Haven HDRI environment maps:
 *  - `lobby_studio.hdr` (`studio_small_09`) → Lobby / Main Menu crisp studio reflections (dark monochrome bg)
 *  - `garage_workshop.hdr` (`autoshop_01`) → Garage workshop reflections + softly blurred background
 *
 * Procedural studio PMREM renders immediately on boot (sigma = 0.0 for crisp highlights) so
 * there is zero blank screen or stall. Both HDRIs load asynchronously in the background,
 * raw equirectangular buffers are disposed immediately after PMREM baking, and any fetch failure
 * silently preserves the procedural fallback.
 */

export const LOBBY_HDRI_URL = '/assets/hdri/lobby_studio.hdr';
export const GARAGE_HDRI_URL = '/assets/hdri/garage_workshop.hdr';

export const SHOWROOM_HALL_EXPOSURE = 0.96;
export const SHOWROOM_ENV_INTENSITY = 0.88;
export const LOBBY_ENV_INTENSITY = 0.88;
export const GARAGE_ENV_INTENSITY = 0.82;
export const LOBBY_DARK_BG_HEX = 0x0c1018;
export const NIGHT_OBSIDIAN_BG_HEX = 0x07080c;

export const GARAGE_BG_BLURRINESS = 0.13;
export const GARAGE_BG_INTENSITY = 0.42;
// Rotates camera (-Z) to u≈0.525 (wide white arched skylight hall; hides green forklift/shutter wall behind camera)
export const GARAGE_BG_ROTATION_Y = -Math.PI * 0.55;

export type ShowroomHdriKind = 'lobby' | 'garage';

export interface ShowroomStudioRigOptions {
  onEnvLoaded?: (kind: ShowroomHdriKind, texture: THREE.Texture, bgEquirectTexture?: THREE.Texture | null) => void;
}

export interface ShowroomStudioRig {
  studioEnvTexture: THREE.Texture | null;
  getLobbyEnvTexture: () => THREE.Texture;
  getGarageEnvTexture: () => THREE.Texture;
  getGarageBgTexture: () => THREE.Texture | null;
  hasLobbyHdri: () => boolean;
  hasGarageHdri: () => boolean;
  rootGroup: THREE.Group;
  rimLight: THREE.DirectionalLight;
  accentLight: THREE.DirectionalLight;
  setVisible: (visible: boolean) => void;
  setWorkshopBackdropMode: (isWorkshop: boolean) => void;
  setQuality: (tier: 'low' | 'medium' | 'high' | string) => void;
  update: (timeSec: number) => void;
  dispose: () => void;
}

/**
 * Builds the crisp procedural automotive studio PMREM render target (immediate fallback on boot).
 */
function buildShowroomStudioEnvTarget(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x0d1320);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const mats: THREE.Material[] = [];

  const addPanel = (
    w: number,
    h: number,
    d: number,
    px: number,
    py: number,
    pz: number,
    r: number,
    g: number,
    b: number
  ) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
    mats.push(mat);
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(px, py, pz);
    studio.add(mesh);
  };

  // Broad twin overhead rectangular studio softboxes (offset laterally — never a central floor white oval!)
  addPanel(5.4, 0.14, 15.0, -5.4, 9.8, -0.5, 1.46, 1.52, 1.60);
  addPanel(5.4, 0.14, 15.0, 5.4, 9.8, -0.5, 1.36, 1.44, 1.54);

  // Subtle dark-slate center diffuser strip (gives smooth roof highlight gradient without blowing out white roofs)
  addPanel(4.2, 0.12, 13.0, 0, 10.2, -0.5, 0.40, 0.46, 0.56);

  // Warm-neutral front-left architectural key ribbon
  addPanel(0.24, 4.2, 14.0, -11.5, 4.4, 1.2, 1.56, 1.52, 1.46);

  // Cool architectural slate-cyan rear-right rim ribbon
  addPanel(0.24, 3.8, 13.5, 11.5, 4.0, -2.0, 1.18, 1.34, 1.60);

  // Subtle architectural rear cyclorama bounce (depth in glass & rear bodywork reflections)
  addPanel(18.0, 6.5, 0.24, 0, 3.6, -12.5, 0.58, 0.70, 0.90);

  // Soft front fill bounce
  addPanel(14.0, 3.6, 0.24, 0, 2.8, 12.2, 0.64, 0.68, 0.74);

  // Dark charcoal studio floor bounce
  addPanel(26.0, 0.25, 26.0, 0, -4.6, 0, 0.08, 0.10, 0.13);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  // Crisp sigma = 0.0 so showroom highlights remain sharp on metallic & clearcoat bodywork
  const rt = pmrem.fromScene(studio, 0.0);
  pmrem.dispose();

  boxGeo.dispose();
  for (let i = 0; i < mats.length; i++) mats[i].dispose();

  return rt;
}

export function buildShowroomStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  return buildShowroomStudioEnvTarget(renderer).texture;
}

function createShowroomGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0.0, 'rgba(200, 218, 242, 0.18)');
    grad.addColorStop(0.42, 'rgba(116, 140, 176, 0.08)');
    grad.addColorStop(0.75, 'rgba(38, 52, 76, 0.025)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mounts the calibrated Showroom Studio lighting & satin floor rig onto `parentGroup`,
 * immediately activates the crisp procedural PMREM fallback, and asynchronously loads +
 * bakes `lobby_studio.hdr` and `garage_workshop.hdr` in the background.
 */
export function createShowroomStudioRig(
  renderer: THREE.WebGLRenderer,
  parentGroup: THREE.Object3D,
  options: ShowroomStudioRigOptions = {}
): ShowroomStudioRig {
  const proceduralRT = buildShowroomStudioEnvTarget(renderer);
  const studioEnvTexture = proceduralRT.texture;
  let lobbyPmremRT: THREE.WebGLRenderTarget | null = null;
  let garagePmremRT: THREE.WebGLRenderTarget | null = null;
  let garageBgEquirectTexture: THREE.Texture | null = null;
  let isDisposed = false;
  let workshopBackdropActive = false;

  // Background non-blocking PMREM baker for both 2K HDRIs
  let asyncPmrem: THREE.PMREMGenerator | null = new THREE.PMREMGenerator(renderer);
  asyncPmrem.compileEquirectangularShader();
  let remainingLoads = 2;

  const finalizePmremIfDone = () => {
    remainingLoads = Math.max(0, remainingLoads - 1);
    if (remainingLoads === 0 && asyncPmrem) {
      try {
        asyncPmrem.dispose();
      } catch {
        // ignore
      }
      asyncPmrem = null;
    }
  };

  const rgbeLoader = new RGBELoader();
  rgbeLoader.setDataType(THREE.HalfFloatType);

  const loadShowroomHdri = (kind: ShowroomHdriKind, url: string) => {
    rgbeLoader.load(
      url,
      (rawTexture) => {
        if (isDisposed || !asyncPmrem) {
          rawTexture.dispose();
          finalizePmremIfDone();
          return;
        }
        try {
          rawTexture.mapping = THREE.EquirectangularReflectionMapping;
          const bakedRT = asyncPmrem.fromEquirectangular(rawTexture);

          if (kind === 'lobby') {
            // Lobby only uses baked PMREM for scene.environment (keeps dark monochrome #0c1018 background)
            rawTexture.dispose();
            if (lobbyPmremRT) lobbyPmremRT.dispose();
            lobbyPmremRT = bakedRT;
            options.onEnvLoaded?.(kind, bakedRT.texture, null);
          } else {
            // Keep raw equirectangular garage_workshop.hdr cached for crisp Autoshop 01 scene.background
            if (garagePmremRT) garagePmremRT.dispose();
            if (garageBgEquirectTexture) garageBgEquirectTexture.dispose();
            rawTexture.colorSpace = THREE.LinearSRGBColorSpace;
            rawTexture.needsUpdate = true;
            garagePmremRT = bakedRT;
            garageBgEquirectTexture = rawTexture;
            options.onEnvLoaded?.(kind, bakedRT.texture, garageBgEquirectTexture);
          }
        } catch {
          rawTexture.dispose();
        } finally {
          finalizePmremIfDone();
        }
      },
      undefined,
      () => {
        // Silently preserve procedural fallback on fetch failure
        finalizePmremIfDone();
      }
    );
  };

  loadShowroomHdri('lobby', LOBBY_HDRI_URL);
  loadShowroomHdri('garage', GARAGE_HDRI_URL);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'LibreCorsaShowroomStudio';

  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];
  const disposablesTex: THREE.Texture[] = [];

  // 1. Satin-matte dark architectural floor pool — zero harsh white vertical oval reflection!
  const epoxyPoolGeo = new THREE.CircleGeometry(0.068, 48);
  epoxyPoolGeo.rotateX(-Math.PI / 2);
  disposablesGeo.push(epoxyPoolGeo);

  const epoxyPoolMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f17,
    roughness: 0.52,
    metalness: 0.10,
    clearcoat: 0.14,
    clearcoatRoughness: 0.46,
    envMapIntensity: 0.28,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  disposablesMat.push(epoxyPoolMat);

  const epoxyPoolMesh = new THREE.Mesh(epoxyPoolGeo, epoxyPoolMat);
  epoxyPoolMesh.position.y = 0.00018;
  epoxyPoolMesh.receiveShadow = true;
  rootGroup.add(epoxyPoolMesh);

  // 2. Subtle architectural turntable radial glow
  const glowTex = createShowroomGlowTexture();
  disposablesTex.push(glowTex);
  const floorHaloGeo = new THREE.PlaneGeometry(0.064, 0.064);
  floorHaloGeo.rotateX(-Math.PI / 2);
  disposablesGeo.push(floorHaloGeo);
  const floorHaloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposablesMat.push(floorHaloMat);
  const floorHaloMesh = new THREE.Mesh(floorHaloGeo, floorHaloMat);
  floorHaloMesh.position.y = 0.00024;
  rootGroup.add(floorHaloMesh);

  // 3. Broad, soft twin overhead rectangular studio softbox strips (hidden when real workshop HDRI backdrop is active)
  const softboxGeo = new THREE.PlaneGeometry(0.015, 0.064);
  softboxGeo.rotateX(Math.PI / 2);
  disposablesGeo.push(softboxGeo);

  const softboxMat = new THREE.MeshBasicMaterial({
    color: 0xd8e4f4,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposablesMat.push(softboxMat);

  const softboxL = new THREE.Mesh(softboxGeo, softboxMat);
  softboxL.position.set(-0.025, 0.044, -0.002);
  softboxL.rotation.z = -0.14;
  rootGroup.add(softboxL);

  const softboxR = new THREE.Mesh(softboxGeo, softboxMat);
  softboxR.position.set(0.025, 0.044, -0.002);
  softboxR.rotation.z = 0.14;
  rootGroup.add(softboxR);

  // 4. Sculpting studio rim & warm accent directional lights (balanced for 2K HDRI)
  const rimLight = new THREE.DirectionalLight(0xcfe0ff, 0.42);
  rimLight.position.set(0.052, 0.042, -0.056);
  rimLight.target.position.set(0, 0.003, 0);
  rootGroup.add(rimLight);
  rootGroup.add(rimLight.target);

  const accentLight = new THREE.DirectionalLight(0xfff1e2, 0.24);
  accentLight.position.set(-0.058, 0.030, 0.042);
  accentLight.target.position.set(0, 0.003, 0);
  rootGroup.add(accentLight);
  rootGroup.add(accentLight.target);

  parentGroup.add(rootGroup);

  let currentQuality: 'low' | 'medium' | 'high' = 'medium';

  return {
    studioEnvTexture,
    getLobbyEnvTexture: () => lobbyPmremRT?.texture || studioEnvTexture,
    getGarageEnvTexture: () => garagePmremRT?.texture || studioEnvTexture,
    getGarageBgTexture: () => garageBgEquirectTexture,
    hasLobbyHdri: () => Boolean(lobbyPmremRT),
    hasGarageHdri: () => Boolean(garagePmremRT),
    rootGroup,
    rimLight,
    accentLight,
    setVisible(visible: boolean) {
      rootGroup.visible = visible;
      rimLight.visible = visible;
      accentLight.visible = visible && currentQuality !== 'low';
    },
    setWorkshopBackdropMode(isWorkshop: boolean) {
      workshopBackdropActive = Boolean(isWorkshop);
      softboxL.visible = !workshopBackdropActive;
      softboxR.visible = !workshopBackdropActive;
      epoxyPoolMesh.visible = false;
      floorHaloMesh.visible = false;
      floorHaloMat.opacity = 0.0;
    },
    setQuality(tier: 'low' | 'medium' | 'high' | string) {
      const norm = String(tier || 'medium').toLowerCase();
      currentQuality = norm === 'low' ? 'low' : norm === 'high' ? 'high' : 'medium';
      if (currentQuality === 'low') {
        epoxyPoolMat.clearcoat = 0.0;
        epoxyPoolMat.envMapIntensity = 0.18;
        accentLight.visible = false;
      } else if (currentQuality === 'medium') {
        epoxyPoolMat.clearcoat = 0.12;
        epoxyPoolMat.envMapIntensity = 0.25;
        accentLight.visible = rootGroup.visible;
      } else {
        epoxyPoolMat.clearcoat = 0.16;
        epoxyPoolMat.envMapIntensity = 0.30;
        accentLight.visible = rootGroup.visible;
      }
      epoxyPoolMat.needsUpdate = true;
    },
    update(_timeSec: number) {
      if (!rootGroup.visible) return;
      floorHaloMesh.visible = false;
      epoxyPoolMesh.visible = false;
    },
    dispose() {
      isDisposed = true;
      parentGroup.remove(rootGroup);
      proceduralRT.dispose();
      if (lobbyPmremRT) {
        lobbyPmremRT.dispose();
        lobbyPmremRT = null;
      }
      if (garagePmremRT) {
        garagePmremRT.dispose();
        garagePmremRT = null;
      }
      if (garageBgEquirectTexture) {
        garageBgEquirectTexture.dispose();
        garageBgEquirectTexture = null;
      }
      if (asyncPmrem) {
        try {
          asyncPmrem.dispose();
        } catch {
          // ignore
        }
        asyncPmrem = null;
      }
      for (let i = 0; i < disposablesGeo.length; i++) disposablesGeo[i].dispose();
      for (let i = 0; i < disposablesMat.length; i++) disposablesMat[i].dispose();
      for (let i = 0; i < disposablesTex.length; i++) disposablesTex[i].dispose();
    },
  };
}

