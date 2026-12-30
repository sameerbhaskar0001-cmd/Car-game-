/**
 * chaseMasterShowrooms.ts — AAA studio-grade Lobby (lobby_pit_hangar.glb) & Garage
 * (garage_dark_studio.glb) lighting, atmosphere, sky/cloud, mist, bloom-halo & reflection rig.
 *
 * Key architecture highlights:
 *  - Exact meter-to-world scale (SHOWROOM_METER_SCALE = 0.003388) so cars at 0.72 (~4.50 m)
 *    match real hangar/studio proportions 1:1.
 *  - High-res mipmapped procedural PBR textures (cloudy daylight sky 2048×1024, smooth blue-grey
 *    epoxy floor 0.10–0.24, dusty concrete studio floor 0.24–0.52, perforated dot-grid wall).
 *  - Continuous glowing angled ceiling LED strip bars paired with feathered HDR-style additive
 *    optical bloom halos (zero hard dashed dots or costly multi-pass blur).
 *  - Lobby doorway daylight wrap haze planes, hidden Floor_Band & harsh white Floor_Markings,
 *    and lifted industrial truss/wall framing + crisp bay signage ("CHASE LAB • PIT 01").
 *  - Garage strictly keeps "OWNER" LED dot-matrix wall sign with large radial backlight halo
 *    & cool wall-wash spill, visible ceiling trusses + angled LEDs in the upper frame, and 6
 *    slowly drifting volumetric-style feathered fBM mist/smoke planes.
 *  - Android-safe planar floor Reflectors (multisample: 0, roughness-blurred 5×5 Gaussian kernel,
 *    smoothly mirroring car paint, glowing headlights, LED bars, and "OWNER").
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { WORLD_UNITS_PER_METER } from './worldScale';
import {
  createCloudyDaySkyTexture,
  createDustyConcreteFloorPBR,
  createHeadlampFlareTexture,
  createLedHaloStripTexture,
  createMistPuffTexture,
  createPerforatedDotGridWallPBR,
  createRadialGlowTexture,
  createSmoothEpoxyFloorPBR,
  type ProceduralPBRSet,
} from './chaseMasterShowroomTextures';

export const SHOWROOM_METER_SCALE = WORLD_UNITS_PER_METER; // 0.003388 wu / m
export const LOBBY_GLB_URL = '/models/env/lobby_pit_hangar.glb';
export const GARAGE_GLB_URL = '/models/env/garage_dark_studio.glb';

export type LobbyLightingPreset = 'day' | 'sunset' | 'night';
export type ShowroomStageMode = 'lobby' | 'garage' | 'none';

export interface ShowroomBayAnchor {
  id: string;
  role: 'hero' | 'parked';
  posM: [number, number, number];
  position: [number, number, number];
  yawDeg: number;
  yaw: number;
}

export interface ShowroomCameraPreset {
  fov: number;
  positionM: [number, number, number];
  targetM: [number, number, number];
  nearM: number;
  farM: number;
}

const D2R = Math.PI / 180;
const S = SHOWROOM_METER_SCALE;
const S2 = S * S;

const makeBay = (
  id: string,
  role: 'hero' | 'parked',
  posM: [number, number, number],
  yawDeg: number
): ShowroomBayAnchor => ({
  id,
  role,
  posM,
  position: [posM[0] * S, posM[1] * S, posM[2] * S],
  yawDeg,
  yaw: yawDeg * D2R,
});

export const LOBBY_SHOWROOM_CFG = {
  room: { x: [-24, 24] as [number, number], z: [-12, 16] as [number, number], height: 6.4, openingHeight: 4.0 },
  doorOpenings: [
    [-0.8, 9.3],
    [10.7, 20.8],
    [22.2, 24],
  ] as [number, number][],
  columns: [-1.5, 10, 21.5],
  bays: [
    makeBay('hero', 'hero', [5.5, 0, 3.5], -32),
    makeBay('parked_1', 'parked', [2.86, 0, 1.86], -32),
    makeBay('parked_2', 'parked', [0.22, 0, 0.22], -32),
  ],
  // Dramatic low front-right 3/4 diagonal lineup matching 28822.png (~46% hero width, depth sweep left)
  camera: {
    fov: 44,
    positionM: [6.85, 0.96, 9.15] as [number, number, number],
    targetM: [2.85, 0.80, 1.45] as [number, number, number],
    nearM: 0.1,
    farM: 600,
  } as ShowroomCameraPreset,
  led: {
    rowsX: [-14, -7, 0, 7, 14, 21],
    barZ: [-9.5, -5, -0.5, 4, 8.5, 13],
    y: 5.90,
    width: 0.30,
  },
  floor: { y: 0.006, x: [-24, 24] as [number, number], z: [-12.8, 16] as [number, number], tile: 8 },
};

export const GARAGE_SHOWROOM_CFG = {
  room: { x: [-16, 16] as [number, number], z: [-9, 14] as [number, number], height: 8, coveRadius: 1.6 },
  bays: [makeBay('hero', 'hero', [-1.45, 0, 0.65], -36)],
  // Dramatic low 3/4 hero studio framing matching 1798607771428.png (~50% width + OWNER + ceiling LEDs)
  camera: {
    fov: 35,
    positionM: [2.35, 1.08, 7.75] as [number, number, number],
    targetM: [-0.45, 0.92, 0.35] as [number, number, number],
    nearM: 0.1,
    farM: 120,
  } as ShowroomCameraPreset,
  floor: { y: 0.008, x: [-16, 16] as [number, number], z: [-7.4, 14] as [number, number], tile: 6 },
  underglowDefault: 0xff1d33,
};

let rectAreaLibInited = false;
function ensureRectAreaLib() {
  if (rectAreaLibInited) return;
  try {
    RectAreaLightUniformsLib.init();
    rectAreaLibInited = true;
  } catch {
    // Graceful fallback on constrained contexts
  }
}

const FLOOR_REFLECT_SHADER = {
  name: 'ChaseMasterFloorReflectShaderV2',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tRough: { value: null },
    uTile: { value: 8 },
    uStrength: { value: 0.9 },
    uTexel: { value: new THREE.Vector2(1 / 640, 1 / 420) },
    uBlur: { value: 0.85 },
    uF0: { value: 0.08 },
    uMask: { value: new THREE.Vector3(0, 0, 1e5) },
    uMaskSoft: { value: 0.62 },
    uOrigin: { value: new THREE.Vector3(0, 0, 0) },
    uInvScale: { value: 1 / S },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4( position, 1.0 );
      vWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tRough;
    uniform float uTile, uStrength, uBlur, uF0, uMaskSoft, uInvScale;
    uniform vec2 uTexel;
    uniform vec3 uMask;
    uniform vec3 uOrigin;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <common>
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec2 localM = ( vWorld.xz - uOrigin.xz ) * uInvScale;
      float rough = texture2D( tRough, localM / uTile ).g;
      vec2 pc = vUv.xy / max( vUv.w, 1e-4 );
      float px = uBlur * ( 0.65 + rough * 7.5 );
      vec3 acc = vec3( 0.0 );
      float ws = 0.0;
      for ( int i = -2; i <= 2; i ++ ) {
        for ( int j = -2; j <= 2; j ++ ) {
          vec2 o = vec2( float( i ), float( j ) );
          float w = exp( -dot( o, o ) * 0.30 );
          vec2 uvS = clamp( pc + o * uTexel * px * 0.62, vec2( 0.002 ), vec2( 0.998 ) );
          acc += texture2D( tDiffuse, uvS ).rgb * w;
          ws += w;
        }
      }
      acc /= max( ws, 1e-4 );
      vec3 V = normalize( cameraPosition - vWorld );
      float ndv = clamp( V.y, 0.0, 1.0 );
      float F = uF0 + ( 1.0 - uF0 ) * pow( 1.0 - ndv, 4.5 );
      float m = 1.0 - smoothstep( uMask.z * ( 1.0 - uMaskSoft ), uMask.z, length( localM - uMask.xy ) );
      float k = F * uStrength * ( 1.0 - clamp( rough * 1.45, 0.0, 0.78 ) ) * m;
      gl_FragColor = vec4( acc * color * k, 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

function drawLedText(canvas: HTMLCanvasElement, text: string, dots = true, accentSub?: string) {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const o = off.getContext('2d', { willReadFrequently: true })!;
  let fs = H * (accentSub ? 0.56 : 0.84);
  const setFont = () => {
    o.font = `900 ${fs}px "Arial Black", "Helvetica Neue", Impact, Arial, sans-serif`;
    if ('letterSpacing' in o) {
      (o as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${Math.round(fs * 0.07)}px`;
    }
  };
  setFont();
  const m = o.measureText(text.toUpperCase());
  fs *= Math.min(1, (W * 0.92) / Math.max(1, m.width));
  setFont();
  o.fillStyle = '#fff';
  o.textAlign = 'center';
  o.textBaseline = 'middle';
  o.fillText(text.toUpperCase(), W / 2, H * (accentSub ? 0.42 : 0.52));

  if (accentSub) {
    o.font = `700 ${Math.round(H * 0.16)}px "Arial Black", Arial, sans-serif`;
    o.fillStyle = '#ff6b00';
    o.fillText(accentSub.toUpperCase(), W / 2, H * 0.78);
  }

  ctx.save();
  try {
    ctx.filter = `blur(${Math.round(H * 0.055)}px)`;
  } catch {
    // Fallback for older WebViews
  }
  ctx.globalAlpha = 0.62;
  ctx.drawImage(off, 0, 0);
  ctx.restore();
  if (!dots) {
    ctx.drawImage(off, 0, 0);
    return;
  }
  ctx.globalAlpha = 0.34;
  ctx.drawImage(off, 0, 0);
  const data = o.getImageData(0, 0, W, H).data;
  const step = Math.max(5, Math.round(H / 64));
  ctx.fillStyle = '#ffffff';
  for (let y = step >> 1; y < H; y += step) {
    for (let x = step >> 1; x < W; x += step) {
      const a = data[(y * W + x) * 4 + 3];
      if (a > 88) {
        ctx.globalAlpha = 0.66 + 0.34 * (a / 255);
        ctx.beginPath();
        ctx.arc(x, y, step * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

const emissiveMat = (
  hex: number | THREE.Color,
  intensity: number,
  side: THREE.Side = THREE.DoubleSide
) =>
  new THREE.MeshBasicMaterial({
    color: new THREE.Color(hex).multiplyScalar(intensity),
    side,
    toneMapped: false,
  });

function pmremFromScene(renderer: THREE.WebGLRenderer, envScene: THREE.Scene): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.0, 0.05, 700);
  pmrem.dispose();
  envScene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      if (!m.userData.keepGeo) m.geometry?.dispose?.();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x?.dispose?.());
    }
  });
  return rt.texture;
}

/** High-contrast Lobby HDR PMREM: luminous cloudy sky + continuous glowing ceiling LED strips. */
function buildLobbyEnv(
  renderer: THREE.WebGLRenderer,
  skyTex: THREE.Texture,
  captureM: [number, number, number]
): THREE.Texture {
  const s = new THREE.Scene();
  const g = new THREE.Group();
  g.position.set(-captureM[0], -0.75, -captureM[2]);
  s.add(g);
  const cfg = LOBBY_SHOWROOM_CFG;
  const [zA, zB] = cfg.room.z;
  const [xA, xB] = cfg.room.x;
  const H = cfg.room.height;
  const wall = emissiveMat(0x636c7a, 1.0, THREE.FrontSide);
  const shellMats = [
    emissiveMat(0x525c6b, 1.0, THREE.BackSide),
    emissiveMat(0x525c6b, 1.0, THREE.BackSide),
    emissiveMat(0x2a313c, 1.0, THREE.BackSide),
    emissiveMat(0x2f3744, 1.0, THREE.BackSide),
    emissiveMat(0x626c7c, 1.0, THREE.BackSide),
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.BackSide }),
  ];
  const shell = new THREE.Mesh(new THREE.BoxGeometry(xB - xA, H, zB - zA), shellMats);
  shell.position.set((xA + xB) / 2, H / 2, (zA + zB) / 2);
  g.add(shell);

  const wallBox = (x0: number, x1: number, y0: number, y1: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.8), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, zA - 0.4);
    g.add(m);
  };
  wallBox(xA - 1, cfg.doorOpenings[0][0] - 1.4, 0, H, wall);
  cfg.columns.forEach((cx) => wallBox(cx - 0.7, cx + 0.7, 0, H, emissiveMat(0x1b212a, 1, THREE.FrontSide)));
  cfg.doorOpenings.forEach(([a, b]) => wallBox(a, b, cfg.room.openingHeight, H, wall));

  // Real cloudy sky dome inside PMREM so paintwork & windshields catch blue sky + fluffy clouds
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(220, 24, 12),
    new THREE.MeshBasicMaterial({
      map: skyTex,
      color: new THREE.Color(1.42, 1.46, 1.54),
      side: THREE.BackSide,
      toneMapped: false,
    })
  );
  g.add(skyDome);

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(500, 260),
    emissiveMat(0xb6c0cf, 1.15, THREE.FrontSide)
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.02, -142);
  g.add(apron);

  // Continuous razor-sharp HDR ceiling LED bars (matches our visible continuous bars in the room!)
  const barMat = emissiveMat(new THREE.Color(0.90, 0.96, 1.0), 26);
  const haloMat = emissiveMat(new THREE.Color(0.76, 0.88, 1.0), 2.4);
  const barGeo = new THREE.PlaneGeometry(0.32, 23.0);
  const haloGeo = new THREE.PlaneGeometry(1.5, 24.0);
  for (const x of cfg.led.rowsX) {
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(x, cfg.led.y - 0.01, 1.5);
    bar.userData.keepGeo = true;
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(x, cfg.led.y + 0.02, 1.5);
    halo.userData.keepGeo = true;
    g.add(bar, halo);
  }
  const tex = pmremFromScene(renderer, s);
  barGeo.dispose();
  haloGeo.dispose();
  return tex;
}

/** High-contrast Garage HDR PMREM: lifted charcoal shell + elongated angled overhead LED strips + front-3/4 softbox. */
function buildGarageEnv(
  renderer: THREE.WebGLRenderer,
  captureM: [number, number, number]
): THREE.Texture {
  const s = new THREE.Scene();
  const g = new THREE.Group();
  g.position.set(-captureM[0], -0.7, -captureM[2]);
  s.add(g);
  const [xA, xB] = GARAGE_SHOWROOM_CFG.room.x;
  const [zA, zB] = GARAGE_SHOWROOM_CFG.room.z;
  const H = GARAGE_SHOWROOM_CFG.room.height;
  // Lifted charcoal-obsidian studio enclosure (never crushed #000000!)
  const wallMat = (hex: number) => emissiveMat(hex, 1.0, THREE.BackSide);
  const shell = new THREE.Mesh(new THREE.BoxGeometry(xB - xA, H, zB - zA), [
    wallMat(0x1a2029),
    wallMat(0x1a2029),
    wallMat(0x11161d),
    wallMat(0x171d26),
    wallMat(0x1b212b),
    wallMat(0x222936),
  ]);
  shell.position.set((xA + xB) / 2, H / 2, (zA + zB) / 2);
  g.add(shell);

  const hero = GARAGE_SHOWROOM_CFG.bays[0].posM;
  const heroV = new THREE.Vector3(hero[0], 0.72, hero[2]);
  const panel = (
    w: number,
    h: number,
    pos: [number, number, number],
    color: THREE.Color,
    k: number,
    look?: THREE.Vector3
  ) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), emissiveMat(color, k));
    m.position.set(...pos);
    if (look) m.lookAt(look);
    g.add(m);
    return m;
  };

  // 4 elongated overhead LED strip softboxes (carves long silky reflections across hood, roof & windshield!)
  const cool = new THREE.Color(0.88, 0.94, 1.0);
  const ledStripCoords: [number, number, number][] = [
    [-4.2, 3.85, -1.6],
    [-1.4, 3.95, -0.6],
    [1.4, 3.90, 0.3],
    [4.0, 3.75, 1.2],
  ];
  for (const [lx, ly, lz] of ledStripCoords) {
    const st = panel(0.42, 6.2, [lx, ly, lz], cool, 18);
    st.rotation.x = Math.PI / 2;
    st.rotation.z = -0.18;
  }
  // Wide soft overhead key canopy
  const canopy = panel(10, 3.6, [hero[0] + 0.5, 5.2, hero[2] - 0.5], new THREE.Color(0.85, 0.91, 1.0), 4.2);
  canopy.rotation.x = Math.PI / 2;
  // Crisp rear-side rim strips (separate dark bodywork & spoiler cleanly from perforated wall)
  panel(1.6, 5.4, [hero[0] - 8.2, 3.1, hero[2] - 4.8], new THREE.Color(0.82, 0.90, 1.0), 11, heroV);
  panel(1.6, 5.4, [hero[0] + 8.2, 3.1, hero[2] - 4.8], new THREE.Color(0.84, 0.92, 1.0), 11, heroV);
  // Dedicated front-3/4 sculpted key softbox (prevents black cars & white paint preview from going dark!)
  panel(7.5, 3.0, [hero[0] + 5.5, 2.3, hero[2] + 7.2], new THREE.Color(0.92, 0.95, 1.0), 4.5, heroV);
  panel(4.8, 2.2, [hero[0] - 6.0, 1.5, hero[2] + 6.8], new THREE.Color(0.86, 0.92, 1.0), 3.4, heroV);
  // Large OWNER wall backlight glow source inside PMREM
  panel(12, 3.4, [-1.45, 2.75, -8.85], new THREE.Color(0.92, 0.95, 1.0), 3.6);
  return pmremFromScene(renderer, s);
}

interface FloorReflectorParams {
  rect: { x: [number, number]; z: [number, number]; y: number; tile: number };
  roughMap?: THREE.Texture | null;
  mobile: boolean;
  isSoftwareGl: boolean;
  strength: number;
  f0: number;
  blur: number;
  maskCenterM?: [number, number];
  maskRadiusM?: number;
  originWorld: THREE.Vector3;
}

function createScaledFloorReflector(o: FloorReflectorParams): Reflector | null {
  if (o.isSoftwareGl) return null;
  try {
    const w = (o.rect.x[1] - o.rect.x[0]) * S;
    const d = (o.rect.z[1] - o.rect.z[0]) * S;
    // Half-to-three-quarter viewport crispness on modern Android (640px mobile / 896px desktop)
    const rtW = o.mobile ? 640 : 896;
    const rtH = Math.max(160, Math.round(rtW * 0.62));
    const refl = new Reflector(new THREE.PlaneGeometry(w, d), {
      color: 0xffffff,
      textureWidth: rtW,
      textureHeight: rtH,
      clipBias: 0.000018,
      shader: FLOOR_REFLECT_SHADER,
      multisample: 0, // Zero MSAA blackout risk on Android WebView
    });
    refl.name = 'Floor_PlanarReflection';
    refl.rotation.x = -Math.PI / 2;
    refl.position.set(
      ((o.rect.x[0] + o.rect.x[1]) / 2) * S,
      o.rect.y * S,
      ((o.rect.z[0] + o.rect.z[1]) / 2) * S
    );
    const mat = refl.material as THREE.ShaderMaterial;
    mat.transparent = true;
    mat.blending = THREE.AdditiveBlending;
    mat.depthWrite = false;
    if (!o.roughMap) {
      const fb = new THREE.DataTexture(new Uint8Array([255, 42, 0, 255]), 1, 1);
      fb.needsUpdate = true;
      mat.uniforms.tRough.value = fb;
      refl.userData.fallbackRoughTex = fb;
    } else {
      mat.uniforms.tRough.value = o.roughMap;
    }
    const u = mat.uniforms;
    u.uTile.value = o.rect.tile;
    u.uStrength.value = o.strength;
    u.uF0.value = o.f0;
    u.uBlur.value = o.blur;
    u.uTexel.value.set(1 / rtW, 1 / rtH);
    u.uOrigin.value.copy(o.originWorld);
    u.uInvScale.value = 1 / S;
    if (o.maskCenterM) {
      u.uMask.value.set(o.maskCenterM[0], o.maskCenterM[1], o.maskRadiusM ?? 10.5);
    } else {
      u.uMask.value.set(0, 0, 1e5);
    }
    refl.renderOrder = 3;
    return refl;
  } catch (err) {
    console.warn('[ChaseMasterShowrooms] Reflector unavailable:', err);
    return null;
  }
}

interface MistLayer {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase: number;
}

export interface CreateChaseMasterShowroomsOptions {
  isMobile?: boolean;
  isSoftwareGl?: boolean;
  maxAnisotropy?: number;
  initialPreset?: LobbyLightingPreset;
  onLobbyLoaded?: () => void;
  onGarageLoaded?: () => void;
}

export interface ChaseMasterShowroomsRig {
  lobbyGroup: THREE.Group;
  garageGroup: THREE.Group;
  preloadLobby: () => Promise<void>;
  preloadGarage: () => Promise<void>;
  isLobbyLoaded: () => boolean;
  isGarageLoaded: () => boolean;
  setActiveStage: (mode: ShowroomStageMode) => void;
  setLobbyPreset: (preset: LobbyLightingPreset) => void;
  setGarageNightMix: (nMix: number) => void;
  setGarageUnderglow: (hex: number | null) => void;
  setGarageBackdropText: (text: string) => void;
  update: (elapsedTime: number) => void;
  getHeadlampFlareTexture: () => THREE.CanvasTexture;
  getLobbyEnv: () => THREE.Texture | null;
  getGarageEnv: () => THREE.Texture | null;
  getLobbyExposure: () => number;
  getGarageExposure: () => number;
  getLobbyBackgroundColor: () => THREE.Color;
  getGarageBackgroundColor: () => THREE.Color;
  getGarageFog: () => THREE.Fog;
  getLobbyPreset: () => LobbyLightingPreset;
  clampCameraInside: (mode: 'lobby' | 'garage', localPos: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export function createChaseMasterShowrooms(
  renderer: THREE.WebGLRenderer,
  parentGroup: THREE.Group,
  opts: CreateChaseMasterShowroomsOptions = {}
): ChaseMasterShowroomsRig {
  const isMobile = Boolean(opts.isMobile);
  const isSoftwareGl = Boolean(opts.isSoftwareGl);
  const maxAniso = Math.max(1, Math.min(8, opts.maxAnisotropy ?? renderer.capabilities.getMaxAnisotropy()));

  ensureRectAreaLib();

  const lobbyGroup = new THREE.Group();
  lobbyGroup.name = 'ChaseMasterLobbyPitHangar';
  lobbyGroup.visible = false;
  parentGroup.add(lobbyGroup);

  const garageGroup = new THREE.Group();
  garageGroup.name = 'ChaseMasterGarageDarkStudio';
  garageGroup.visible = false;
  parentGroup.add(garageGroup);

  const loader = new GLTFLoader();
  const shadowTex = createRadialGlowTexture(
    [
      [0, 'rgba(0,0,0,0.92)'],
      [0.52, 'rgba(0,0,0,0.52)'],
      [1, 'rgba(0,0,0,0)'],
    ],
    256,
    0.5
  );
  const haloStripTex = createLedHaloStripTexture();
  const ownerHaloTex = createRadialGlowTexture(
    [
      [0, 'rgba(220,235,255,0.95)'],
      [0.32, 'rgba(180,206,242,0.52)'],
      [0.68, 'rgba(110,142,190,0.16)'],
      [1, 'rgba(60,82,120,0.0)'],
    ],
    256,
    0.45
  );
  const doorHazeTex = createRadialGlowTexture(
    [
      [0, 'rgba(226,240,255,0.95)'],
      [0.38, 'rgba(198,220,248,0.48)'],
      [0.75, 'rgba(148,180,224,0.12)'],
      [1, 'rgba(120,152,200,0.0)'],
    ],
    256,
    0.55
  );
  const mistTexA = createMistPuffTexture(42, 256);
  const mistTexB = createMistPuffTexture(137, 256);
  const flareTex = createHeadlampFlareTexture(128);

  const pbrSets: ProceduralPBRSet[] = [];
  let skyCloudTex: THREE.CanvasTexture | null = null;
  let lobbyPreset: LobbyLightingPreset = opts.initialPreset ?? 'day';
  let activeStage: ShowroomStageMode = 'none';
  let lobbyLoaded = false;
  let garageLoaded = false;
  let lobbyPromise: Promise<void> | null = null;
  let garagePromise: Promise<void> | null = null;
  let disposed = false;

  // Lobby refs
  let lobbyEnv: THREE.Texture | null = null;
  let lobbyHemi: THREE.HemisphereLight | null = null;
  let lobbyKeyDir: THREE.DirectionalLight | null = null;
  let lobbyWheelFill: THREE.SpotLight | null = null;
  let lobbyReflector: Reflector | null = null;
  let lobbySkyDomeMat: THREE.MeshBasicMaterial | null = null;
  let lobbyWallSignTex: THREE.CanvasTexture | null = null;
  let lobbyLedMat: THREE.MeshStandardMaterial | null = null;
  const lobbyGlowStripMats: THREE.MeshBasicMaterial[] = [];
  const lobbyHazeMats: THREE.MeshBasicMaterial[] = [];
  const lobbyExteriorMats: THREE.MeshBasicMaterial[] = [];
  const lobbyAreaLights: THREE.RectAreaLight[] = [];
  const lobbyBgColor = new THREE.Color(0x6ea4e2);

  // Garage refs
  let garageEnv: THREE.Texture | null = null;
  let garageHemi: THREE.HemisphereLight | null = null;
  let garageTopSpot: THREE.SpotLight | null = null;
  let garageWheelFill: THREE.SpotLight | null = null;
  let garageFrontKey: THREE.DirectionalLight | null = null;
  let garageWallWash: THREE.SpotLight | null = null;
  const garageRimSpots: THREE.SpotLight[] = [];
  let garageReflector: Reflector | null = null;
  let garageTextTex: THREE.CanvasTexture | null = null;
  let garageGlowLight: THREE.PointLight | null = null;
  let garageGlowGroup: THREE.Group | null = null;
  let garageGlowMat: THREE.MeshBasicMaterial | null = null;
  let garageOwnerHaloMat: THREE.MeshBasicMaterial | null = null;
  const garageMistLayers: MistLayer[] = [];
  const garageBgColor = new THREE.Color(0x0f141b);
  const garageFog = new THREE.Fog(0x0d1218, 16 * S, 36 * S);

  function addContactShadow(targetGroup: THREE.Group, bay: ShowroomBayAnchor, yM: number) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8 * S, 5.6 * S),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
        toneMapped: false,
      })
    );
    m.name = `ContactShadow_${bay.id}`;
    m.renderOrder = 5;
    m.position.set(bay.posM[0] * S, yM * S, bay.posM[2] * S);
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), bay.yaw);
    targetGroup.add(m);
    return m;
  }

  function addHeadlampFlaresForBay(targetGroup: THREE.Group, bay: ShowroomBayAnchor, heightM = 0.62, widthM = 0.72, fwdM = 2.15) {
    const cos = Math.cos(bay.yaw);
    const sin = Math.sin(bay.yaw);
    for (const side of [-1, 1]) {
      const lx = side * widthM;
      const lz = fwdM;
      const wx = bay.posM[0] + lx * cos + lz * sin;
      const wz = bay.posM[2] - lx * sin + lz * cos;
      const mat = new THREE.SpriteMaterial({
        map: flareTex,
        color: new THREE.Color(0xeef6ff),
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const spr = new THREE.Sprite(mat);
      spr.name = `HeadlampFlare_${bay.id}_${side > 0 ? 'R' : 'L'}`;
      spr.position.set(wx * S, heightM * S, wz * S);
      spr.scale.set(0.85 * S, 0.42 * S, 1);
      spr.renderOrder = 8;
      targetGroup.add(spr);
    }
  }

  function tuneRootMaterials(
    root: THREE.Group,
    envTex: THREE.Texture,
    envIntensity: (matName: string) => number,
    shadowSkip: (meshName: string) => boolean
  ) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const skip = shadowSkip(m.name);
      m.castShadow = !skip;
      m.receiveShadow = !skip || m.name.startsWith('Floor_') || m.name === 'Studio_Floor';
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const raw of mats) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat) continue;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'emissiveMap'] as const) {
          const t = mat[k] as THREE.Texture | null | undefined;
          if (t) t.anisotropy = maxAniso;
        }
        if (mat.isMeshStandardMaterial) {
          mat.envMap = envTex;
          mat.envMapIntensity = envIntensity(mat.name || '');
        }
      }
    });
  }

  function applyLobbyPresetVisuals() {
    const isDay = lobbyPreset === 'day';
    const isSunset = lobbyPreset === 'sunset';

    if (isDay) {
      lobbyBgColor.setHex(0x6ea4e2);
      if (lobbyHemi) {
        lobbyHemi.color.setHex(0xc8e0ff);
        lobbyHemi.groundColor.setHex(0x232b38);
        lobbyHemi.intensity = 0.72;
      }
      if (lobbyKeyDir) {
        lobbyKeyDir.color.setHex(0xedf4ff);
        lobbyKeyDir.intensity = 1.65;
      }
      if (lobbySkyDomeMat) lobbySkyDomeMat.color.setRGB(1.16, 1.20, 1.26);
      lobbyExteriorMats.forEach((m) => m.color.setRGB(1.04, 1.06, 1.10));
      lobbyHazeMats.forEach((m) => {
        m.color.setRGB(0.86, 0.93, 1.0);
        m.opacity = 0.26;
      });
      if (lobbyLedMat) lobbyLedMat.emissiveIntensity = 2.4;
      lobbyGlowStripMats.forEach((m) => {
        m.color.setRGB(0.90, 0.95, 1.0);
        m.opacity = 0.56;
      });
      lobbyAreaLights.forEach((rl) => {
        rl.color.setHex(0xeaf2ff);
        rl.intensity = isMobile ? 5.8 : 4.8;
      });
      if (lobbyReflector) {
        (lobbyReflector.material as THREE.ShaderMaterial).uniforms.uStrength.value = 0.92;
      }
    } else if (isSunset) {
      lobbyBgColor.setHex(0x3a2634);
      if (lobbyHemi) {
        lobbyHemi.color.setHex(0xffcca4);
        lobbyHemi.groundColor.setHex(0x1b202b);
        lobbyHemi.intensity = 0.56;
      }
      if (lobbyKeyDir) {
        lobbyKeyDir.color.setHex(0xffbe88);
        lobbyKeyDir.intensity = 1.55;
      }
      if (lobbySkyDomeMat) lobbySkyDomeMat.color.setRGB(1.18, 0.72, 0.54);
      lobbyExteriorMats.forEach((m) => m.color.setRGB(0.90, 0.64, 0.52));
      lobbyHazeMats.forEach((m) => {
        m.color.setRGB(1.0, 0.72, 0.52);
        m.opacity = 0.24;
      });
      if (lobbyLedMat) lobbyLedMat.emissiveIntensity = 2.7;
      lobbyGlowStripMats.forEach((m) => {
        m.color.setRGB(0.92, 0.95, 1.0);
        m.opacity = 0.62;
      });
      lobbyAreaLights.forEach((rl) => {
        rl.color.setHex(0xf0f4ff);
        rl.intensity = isMobile ? 6.0 : 5.0;
      });
      if (lobbyReflector) {
        (lobbyReflector.material as THREE.ShaderMaterial).uniforms.uStrength.value = 0.95;
      }
    } else {
      lobbyBgColor.setHex(0x090e18);
      if (lobbyHemi) {
        lobbyHemi.color.setHex(0x8db2e8);
        lobbyHemi.groundColor.setHex(0x0e131b);
        lobbyHemi.intensity = 0.44;
      }
      if (lobbyKeyDir) {
        lobbyKeyDir.color.setHex(0xb4d2ff);
        lobbyKeyDir.intensity = 1.05;
      }
      if (lobbySkyDomeMat) lobbySkyDomeMat.color.setRGB(0.18, 0.26, 0.44);
      lobbyExteriorMats.forEach((m) => m.color.setRGB(0.28, 0.35, 0.50));
      lobbyHazeMats.forEach((m) => {
        m.color.setRGB(0.45, 0.62, 0.92);
        m.opacity = 0.12;
      });
      if (lobbyLedMat) lobbyLedMat.emissiveIntensity = 3.2;
      lobbyGlowStripMats.forEach((m) => {
        m.color.setRGB(0.86, 0.94, 1.0);
        m.opacity = 0.72;
      });
      lobbyAreaLights.forEach((rl) => {
        rl.color.setHex(0xedf5ff);
        rl.intensity = isMobile ? 6.8 : 5.6;
      });
      if (lobbyReflector) {
        (lobbyReflector.material as THREE.ShaderMaterial).uniforms.uStrength.value = 1.0;
      }
    }
  }

  function setGarageBackdropText(text: string) {
    const cleanText = String(text || 'OWNER').toUpperCase();
    const canvas = (garageTextTex?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
    canvas.width = isMobile ? 1024 : 2048;
    canvas.height = Math.round(canvas.width * 0.24);
    drawLedText(canvas, cleanText, true);
    if (!garageTextTex) {
      garageTextTex = new THREE.CanvasTexture(canvas);
      garageTextTex.colorSpace = THREE.SRGBColorSpace;
      garageTextTex.flipY = true; // Fresh PlaneGeometry uses standard WebGL UVs (v=1 at top)
      garageTextTex.anisotropy = maxAniso;
    } else {
      garageTextTex.needsUpdate = true;
    }
  }

  function setGarageUnderglow(hex: number | null) {
    if (!garageGlowLight || !garageGlowGroup || !garageGlowMat) return;
    const on = hex !== null && Number.isFinite(hex);
    garageGlowLight.visible = on;
    garageGlowGroup.visible = on;
    if (on) {
      garageGlowLight.color.setHex(hex!);
      garageGlowLight.intensity = 10.5 * S2;
      garageGlowMat.color.setHex(hex!);
    }
  }

  function setGarageNightMix(nMix: number) {
    const t = THREE.MathUtils.clamp(Number.isFinite(nMix) ? nMix : 0, 0, 1);
    if (garageTopSpot) {
      garageTopSpot.intensity = THREE.MathUtils.lerp(310, 260, t) * S2;
    }
    garageRimSpots.forEach((sp) => {
      sp.intensity = THREE.MathUtils.lerp(390, 440, t) * S2;
    });
    if (garageHemi) {
      garageHemi.intensity = THREE.MathUtils.lerp(0.42, 0.30, t);
    }
    if (garageOwnerHaloMat) {
      garageOwnerHaloMat.opacity = THREE.MathUtils.lerp(0.56, 0.68, t);
    }
  }

  function buildLobby(gltfScene: THREE.Group) {
    gltfScene.scale.setScalar(S);
    lobbyGroup.add(gltfScene);

    const find = (n: string) => gltfScene.getObjectByName(n) as THREE.Mesh | undefined;

    // 1. Hide diagonal grey Floor_Band artifact AND harsh white Floor_Markings box lines
    const band = find('Floor_Band');
    if (band) band.visible = false;
    const markings = find('Floor_Markings');
    if (markings) markings.visible = false;

    // 2. High-res panoramic cloudy blue sky dome visible through open pit-hangar bay doors
    skyCloudTex = createCloudyDaySkyTexture(maxAniso, isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 512 : 1024);
    const oldSky = find('Sky_Backdrop');
    if (oldSky) oldSky.visible = false;
    lobbySkyDomeMat = new THREE.MeshBasicMaterial({
      map: skyCloudTex,
      color: new THREE.Color(1.16, 1.20, 1.26),
      side: THREE.BackSide,
      toneMapped: false,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(220 * S, 28, 14), lobbySkyDomeMat);
    skyDome.name = 'Lobby_CloudySkyDome';
    skyDome.renderOrder = -2;
    lobbyGroup.add(skyDome);

    // 3. Collect exterior unlit materials for Day/Sunset/Night tinting
    const extSeen = new Set<THREE.Material>();
    gltfScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.name.startsWith('Exterior_')) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const raw of mats) {
        const bm = raw as THREE.MeshBasicMaterial;
        if (bm && bm.isMeshBasicMaterial && !extSeen.has(bm)) {
          extSeen.add(bm);
          lobbyExteriorMats.push(bm);
        }
      }
    });

    // 4. Replace Lobby epoxy floor with smooth dark blue-grey PBR epoxy (roughness 0.10–0.24)
    const epoxyPbr = createSmoothEpoxyFloorPBR(maxAniso, 512);
    pbrSets.push(epoxyPbr);
    const floorMesh = find('Floor_Epoxy');
    if (floorMesh) {
      const fMat = new THREE.MeshStandardMaterial({
        name: 'Floor_Epoxy_SmoothV2',
        map: epoxyPbr.map,
        normalMap: epoxyPbr.normalMap,
        normalScale: new THREE.Vector2(0.12, 0.12),
        roughnessMap: epoxyPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.08,
        envMapIntensity: 0.35,
      });
      floorMesh.material = fMat;
    }

    // 5. Build high-contrast HDR PMREM with cloudy sky + continuous glowing ceiling LEDs
    lobbyEnv = buildLobbyEnv(renderer, skyCloudTex, LOBBY_SHOWROOM_CFG.bays[0].posM);

    const ledMesh = find('LED_Ceiling_Strip');
    if (ledMesh && (ledMesh.material as THREE.MeshStandardMaterial)?.isMeshStandardMaterial) {
      lobbyLedMat = ledMesh.material as THREE.MeshStandardMaterial;
      lobbyLedMat.emissive.setHex(0xe8f3ff);
      lobbyLedMat.emissiveIntensity = 2.4;
    }

    tuneRootMaterials(
      gltfScene,
      lobbyEnv,
      (n) => {
        if (n.startsWith('Floor_Epoxy')) return 0.36;
        if (n.startsWith('LED')) return 1.0;
        if (n.includes('Steel') || n.includes('Beam') || n.includes('Duct') || n.includes('Rack')) return 1.05;
        if (n.includes('Concrete')) return 0.72;
        return 0.75;
      },
      (n) =>
        n.startsWith('Exterior_') ||
        n === 'Sky_Backdrop' ||
        n === 'LED_Ceiling_Strip' ||
        n === 'Lobby_Wall_TextQuad' ||
        n === 'Floor_Band' ||
        n === 'Floor_Markings'
    );

    // 6. Continuous glowing ceiling LED strip bars + soft optical bloom halos (eliminates dashed dashes!)
    const L = LOBBY_SHOWROOM_CFG.led;
    const barCoreGeo = new THREE.PlaneGeometry(0.28 * S, 22.8 * S);
    const barHaloGeo = new THREE.PlaneGeometry(1.75 * S, 23.6 * S);
    const barCoreMat = emissiveMat(new THREE.Color(0.92, 0.97, 1.0), 1.45, THREE.DoubleSide);
    for (const x of L.rowsX) {
      const core = new THREE.Mesh(barCoreGeo, barCoreMat);
      core.rotation.x = Math.PI / 2;
      core.position.set(x * S, (L.y - 0.015) * S, 1.4 * S);
      lobbyGroup.add(core);

      const haloMat = new THREE.MeshBasicMaterial({
        map: haloStripTex,
        color: new THREE.Color(0.90, 0.95, 1.0),
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      lobbyGlowStripMats.push(haloMat);
      const halo = new THREE.Mesh(barHaloGeo, haloMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.set(x * S, (L.y - 0.04) * S, 1.4 * S);
      halo.renderOrder = 6;
      lobbyGroup.add(halo);
    }

    // 7. Doorway daylight bloom / atmospheric haze planes right inside the open bay doors
    for (const [x0, x1] of LOBBY_SHOWROOM_CFG.doorOpenings) {
      const cx = ((x0 + x1) / 2) * S;
      const w = (x1 - x0 + 4.8) * S;
      const h = 5.4 * S;
      const hzMat = new THREE.MeshBasicMaterial({
        map: doorHazeTex,
        color: new THREE.Color(0.86, 0.93, 1.0),
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      lobbyHazeMats.push(hzMat);
      const hzPlane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), hzMat);
      hzPlane.position.set(cx, 2.55 * S, -11.35 * S);
      hzPlane.renderOrder = 4;
      lobbyGroup.add(hzPlane);
    }

    // 8. Crisp motorsport pit-bay signage on Lobby_Wall_TextQuad
    const wallQuad = find('Lobby_Wall_TextQuad');
    if (wallQuad) {
      const wc = document.createElement('canvas');
      wc.width = 1024;
      wc.height = 192;
      drawLedText(wc, 'PIT 01', false, 'CHASE MASTER LAB');
      lobbyWallSignTex = new THREE.CanvasTexture(wc);
      lobbyWallSignTex.colorSpace = THREE.SRGBColorSpace;
      lobbyWallSignTex.flipY = false;
      lobbyWallSignTex.anisotropy = maxAniso;
      wallQuad.material = new THREE.MeshBasicMaterial({
        map: lobbyWallSignTex,
        transparent: true,
        depthWrite: false,
        color: new THREE.Color(1.05, 1.1, 1.18),
      });
    }

    // 9. Lifted skylight bounce + cool overcast key + dedicated rim/wheel fill
    lobbyHemi = new THREE.HemisphereLight(0xc8e0ff, 0x232b38, 0.72);
    lobbyGroup.add(lobbyHemi);

    lobbyKeyDir = new THREE.DirectionalLight(0xedf4ff, 1.65);
    lobbyKeyDir.position.set(6 * S, 15 * S, -24 * S);
    lobbyKeyDir.target.position.set(2 * S, 0, 1 * S);
    lobbyKeyDir.castShadow = !isSoftwareGl;
    const ss = isMobile ? 1024 : 2048;
    lobbyKeyDir.shadow.mapSize.set(ss, ss);
    const sc = lobbyKeyDir.shadow.camera;
    sc.left = -16 * S;
    sc.right = 16 * S;
    sc.top = 14 * S;
    sc.bottom = -14 * S;
    sc.near = 1 * S;
    sc.far = 65 * S;
    lobbyKeyDir.shadow.bias = -0.0004;
    lobbyKeyDir.shadow.normalBias = 0.025 * S;
    lobbyKeyDir.shadow.radius = 2.5;
    lobbyGroup.add(lobbyKeyDir, lobbyKeyDir.target);

    // Subtle front-right sculptural fill so alloy wheels, rotors, and dark paint never collapse to black
    lobbyWheelFill = new THREE.SpotLight(0xdcebff, 220 * S2, 24 * S, 0.65, 0.9, 2);
    lobbyWheelFill.position.set(10.5 * S, 1.8 * S, 10.5 * S);
    lobbyWheelFill.target.position.set(3.2 * S, 0.55 * S, 2.0 * S);
    lobbyGroup.add(lobbyWheelFill, lobbyWheelFill.target);

    if (!isSoftwareGl) {
      const rows = isMobile ? [0, 7] : [-7, 0, 7, 14];
      for (const x of rows) {
        const rl = new THREE.RectAreaLight(0xeaf2ff, isMobile ? 5.8 : 4.8, 0.36 * S, 18 * S);
        rl.position.set(x * S, (L.y - 0.03) * S, 2.0 * S);
        rl.rotation.set(-Math.PI / 2, 0, 0);
        lobbyGroup.add(rl);
        lobbyAreaLights.push(rl);
      }
    }

    // 10. High-clarity planar Reflector using our smooth epoxy roughness map
    lobbyReflector = createScaledFloorReflector({
      rect: LOBBY_SHOWROOM_CFG.floor,
      roughMap: epoxyPbr.roughnessMap,
      mobile: isMobile,
      isSoftwareGl,
      strength: 0.92,
      f0: 0.08,
      blur: 0.78,
      originWorld: parentGroup.position,
    });
    if (lobbyReflector) lobbyGroup.add(lobbyReflector);

    // Grounded contact shadows + subtle headlamp optical flare sprites for all 3 static cars
    for (const bay of LOBBY_SHOWROOM_CFG.bays) {
      addContactShadow(lobbyGroup, bay, 0.0075);
      addHeadlampFlaresForBay(lobbyGroup, bay, 0.62, 0.66, 2.05);
    }

    applyLobbyPresetVisuals();
    lobbyGroup.updateMatrixWorld(true);
    lobbyLoaded = true;
    if (activeStage === 'lobby') {
      lobbyGroup.visible = true;
    }
    opts.onLobbyLoaded?.();
  }

  function buildGarage(gltfScene: THREE.Group) {
    gltfScene.scale.setScalar(S);
    garageGroup.add(gltfScene);

    const find = (n: string) => gltfScene.getObjectByName(n) as THREE.Mesh | undefined;
    const heroBay = GARAGE_SHOWROOM_CFG.bays[0];
    const [hx, , hz] = heroBay.posM;

    // 1. Replace overly noisy gravel floor with refined dusty concrete PBR (roughness 0.24–0.52)
    const concretePbr = createDustyConcreteFloorPBR(maxAniso, 512);
    pbrSets.push(concretePbr);
    const floorMesh = find('Studio_Floor');
    if (floorMesh) {
      floorMesh.material = new THREE.MeshStandardMaterial({
        name: 'Studio_Floor_SmoothV2',
        map: concretePbr.map,
        normalMap: concretePbr.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughnessMap: concretePbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.06,
        envMapIntensity: 0.28,
      });
    }

    // 2. Replace backdrop wall with crisp micro-perforated dot-grid PBR (#141920–#1f2631)
    const dotWallPbr = createPerforatedDotGridWallPBR(maxAniso, 512);
    pbrSets.push(dotWallPbr);
    const dotWall = find('Backdrop_Wall_DotGrid');
    if (dotWall) {
      dotWall.material = new THREE.MeshStandardMaterial({
        name: 'Backdrop_DotGrid_V2',
        map: dotWallPbr.map,
        normalMap: dotWallPbr.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: dotWallPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.28,
        envMapIntensity: 0.55,
      });
    }

    // Lift cove transition so back wall never collapses into pure #000000 void
    const cove = find('Studio_Cove');
    if (cove && (cove.material as THREE.MeshStandardMaterial)?.isMeshStandardMaterial) {
      const cMat = cove.material as THREE.MeshStandardMaterial;
      cMat.color.setHex(0x161b23);
      cMat.roughness = 0.62;
      cMat.metalness = 0.1;
    }

    // Tone down harsh white left hotspot on Floor_DampSheen
    const dampSheen = find('Floor_DampSheen');
    if (dampSheen && (dampSheen.material as THREE.MeshStandardMaterial)) {
      const dsMat = dampSheen.material as THREE.MeshStandardMaterial;
      dsMat.opacity = 0.24;
      dsMat.transparent = true;
      dsMat.roughness = 0.32;
      dampSheen.renderOrder = 1;
    }
    const edgeVig = find('Floor_EdgeVignette');
    if (edgeVig) edgeVig.renderOrder = 2;

    // 3. Build rich high-contrast Garage HDR PMREM (with elongated ceiling LEDs + front-3/4 softbox)
    garageEnv = buildGarageEnv(renderer, heroBay.posM);

    tuneRootMaterials(
      gltfScene,
      garageEnv,
      (n) => {
        if (n.startsWith('Studio_Floor')) return 0.30;
        if (n.startsWith('Backdrop_DotGrid')) return 0.62;
        if (n.startsWith('Floor_')) return 0.35;
        return 0.45;
      },
      (n) => n === 'Garage_Backdrop_TextQuad' || n.startsWith('Floor_') || n === 'Studio_Floor'
    );

    // 4. Visible Dark-Steel Ceiling Trusses + 4 Continuous Angled Glowing Cool-White LED Bars + Bloom Halos
    //    Positioned strictly inside the upper frame (y=3.15..4.15m) matching 1798607771428.png!
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x222934,
      metalness: 0.78,
      roughness: 0.44,
      envMap: garageEnv,
      envMapIntensity: 0.9,
    });
    const beamGeo = new THREE.BoxGeometry(22 * S, 0.18 * S, 0.22 * S);
    for (const tz of [-5.2, -2.6, 0.0, 2.6]) {
      const beam = new THREE.Mesh(beamGeo, trussMat);
      beam.position.set(-0.5 * S, 3.85 * S, tz * S);
      garageGroup.add(beam);
    }

    const ledGeo = new THREE.PlaneGeometry(0.18 * S, 5.2 * S);
    const ledHaloGeo = new THREE.PlaneGeometry(1.45 * S, 6.2 * S);
    const ledCoreMat = emissiveMat(new THREE.Color(0.92, 0.97, 1.0), 1.65, THREE.DoubleSide);
    const ledHaloMat = new THREE.MeshBasicMaterial({
      map: haloStripTex,
      color: new THREE.Color(0.84, 0.92, 1.0),
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const garageLedConfigs: [number, number, number, number][] = [
      [-4.6, 3.42, -2.4, -0.22],
      [-1.8, 3.55, -1.6, -0.22],
      [1.0, 3.50, -0.7, -0.22],
      [3.8, 3.38, 0.2, -0.22],
    ];
    for (const [lx, ly, lz, rotZ] of garageLedConfigs) {
      const bar = new THREE.Mesh(ledGeo, ledCoreMat);
      bar.position.set(lx * S, ly * S, lz * S);
      bar.rotation.set(Math.PI / 2, 0, rotZ);
      garageGroup.add(bar);

      const halo = new THREE.Mesh(ledHaloGeo, ledHaloMat);
      halo.position.set(lx * S, (ly - 0.03) * S, lz * S);
      halo.rotation.set(Math.PI / 2, 0, rotZ);
      halo.renderOrder = 6;
      garageGroup.add(halo);
    }

    // 5. Strictly keep "OWNER" LED dot-matrix wall sign centered cleanly behind the hero car
    const oldTextQuad = find('Garage_Backdrop_TextQuad');
    if (oldTextQuad) oldTextQuad.visible = false;
    setGarageBackdropText('OWNER');
    const ownerMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6 * S, 2.35 * S),
      new THREE.MeshBasicMaterial({
        map: garageTextTex!,
        transparent: true,
        depthWrite: false,
        color: new THREE.Color(1.45, 1.50, 1.58),
        toneMapped: false,
      })
    );
    ownerMesh.name = 'Garage_OWNER_Sign';
    ownerMesh.position.set(-1.35 * S, 2.25 * S, -8.88 * S);
    ownerMesh.renderOrder = 2;
    garageGroup.add(ownerMesh);

    // Large smooth radial cool-white backlit halo plane directly behind "OWNER"
    garageOwnerHaloMat = new THREE.MeshBasicMaterial({
      map: ownerHaloTex,
      color: new THREE.Color(0.84, 0.91, 1.0),
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ownerHalo = new THREE.Mesh(new THREE.PlaneGeometry(18.5 * S, 7.6 * S), garageOwnerHaloMat);
    ownerHalo.position.set(-1.35 * S, 2.35 * S, -8.92 * S);
    ownerHalo.renderOrder = 1;
    garageGroup.add(ownerHalo);

    // 6. Volumetric-style layered mist / smoke planes (6 feathered fBM clouds, slow atmospheric drift)
    const mistSpecs: {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      op: number;
      tex: THREE.CanvasTexture;
      ampX: number;
      speed: number;
      phase: number;
    }[] = [
      { x: -3.2, y: 1.65, z: -6.2, w: 13.0, h: 4.8, op: 0.16, tex: mistTexA, ampX: 0.45, speed: 0.16, phase: 0.2 },
      { x: 1.4, y: 1.95, z: -5.4, w: 12.0, h: 4.4, op: 0.13, tex: mistTexB, ampX: 0.40, speed: 0.14, phase: 2.1 },
      { x: -1.6, y: 1.35, z: -2.9, w: 10.5, h: 3.6, op: 0.11, tex: mistTexA, ampX: 0.35, speed: 0.20, phase: 4.0 },
      { x: -4.2, y: 0.72, z: 0.8, w: 8.5, h: 2.4, op: 0.09, tex: mistTexB, ampX: 0.28, speed: 0.22, phase: 1.1 },
      { x: 2.2, y: 0.76, z: -0.6, w: 9.0, h: 2.6, op: 0.09, tex: mistTexA, ampX: 0.30, speed: 0.18, phase: 3.4 },
      { x: -0.8, y: 0.92, z: 3.1, w: 11.0, h: 2.4, op: 0.05, tex: mistTexB, ampX: 0.22, speed: 0.12, phase: 5.2 },
    ];
    for (const ms of mistSpecs) {
      const mMat = new THREE.MeshBasicMaterial({
        map: ms.tex,
        color: new THREE.Color(0.84, 0.90, 0.98),
        transparent: true,
        opacity: ms.op,
        depthWrite: false,
        blending: THREE.NormalBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ms.w * S, ms.h * S), mMat);
      mesh.position.set(ms.x * S, ms.y * S, ms.z * S);
      mesh.renderOrder = 7;
      garageGroup.add(mesh);
      garageMistLayers.push({
        mesh,
        baseX: ms.x * S,
        baseY: ms.y * S,
        ampX: ms.ampX * S,
        ampY: 0.08 * S,
        speed: ms.speed,
        phase: ms.phase,
      });
    }

    // 7. Studio Lights: lifted hemi + overhead key + OWNER wall wash + dual rear rims + front-3/4 sculpt + wheel fill!
    garageHemi = new THREE.HemisphereLight(0x526988, 0x10141c, 0.42);
    garageGroup.add(garageHemi);

    garageTopSpot = new THREE.SpotLight(0xeef5ff, 310 * S2, 24 * S, 0.56, 0.85, 2);
    garageTopSpot.position.set((hx + 0.5) * S, 6.8 * S, (hz - 0.5) * S);
    garageTopSpot.target.position.set(hx * S, 0.35 * S, hz * S);
    garageTopSpot.castShadow = !isSoftwareGl;
    const ss = isMobile ? 1024 : 2048;
    garageTopSpot.shadow.mapSize.set(ss, ss);
    garageTopSpot.shadow.camera.near = 2.5 * S;
    garageTopSpot.shadow.camera.far = 14 * S;
    garageTopSpot.shadow.bias = -0.0003;
    garageTopSpot.shadow.normalBias = 0.02 * S;
    garageGroup.add(garageTopSpot, garageTopSpot.target);

    // Cool wall-wash light bathing the perforated dot-grid wall around "OWNER"
    garageWallWash = new THREE.SpotLight(0xd4e6ff, 560 * S2, 26 * S, 0.72, 0.92, 2);
    garageWallWash.position.set(-1.35 * S, 5.2 * S, -1.8 * S);
    garageWallWash.target.position.set(-1.35 * S, 2.2 * S, -8.9 * S);
    garageGroup.add(garageWallWash, garageWallWash.target);

    // Front-3/4 cool-neutral sculpt key so dark paint & live PAINT previews pop clearly!
    garageFrontKey = new THREE.DirectionalLight(0xeaf2ff, 1.15);
    garageFrontKey.position.set((hx + 6.5) * S, 4.2 * S, (hz + 8.5) * S);
    garageFrontKey.target.position.set(hx * S, 0.65 * S, hz * S);
    garageGroup.add(garageFrontKey, garageFrontKey.target);

    // Dedicated low front-left wheel fill so alloy spokes, rotors, tires & calipers stay razor-readable!
    garageWheelFill = new THREE.SpotLight(0xd8e8ff, 210 * S2, 16 * S, 0.60, 0.9, 2);
    garageWheelFill.position.set((hx + 3.8) * S, 1.0 * S, (hz + 5.2) * S);
    garageWheelFill.target.position.set(hx * S, 0.42 * S, hz * S);
    garageGroup.add(garageWheelFill, garageWheelFill.target);

    // Rear-side cool-silver rim spots carving the roofline, pillars, and rear wing
    for (const sx of [-1, 1]) {
      const rim = new THREE.SpotLight(0xd2e2f8, 390 * S2, 24 * S, 0.36, 0.9, 2);
      rim.position.set((hx + sx * 7.8) * S, 3.6 * S, (hz - 5.8) * S);
      rim.target.position.set(hx * S, 0.65 * S, hz * S);
      garageGroup.add(rim, rim.target);
      garageRimSpots.push(rim);
    }

    if (!isSoftwareGl) {
      const sb = new THREE.RectAreaLight(0xebf2ff, 3.6, 9 * S, 2.8 * S);
      sb.position.set((hx + 0.4) * S, 4.8 * S, (hz - 0.3) * S);
      sb.rotation.set(-Math.PI / 2, 0, 0);
      garageGroup.add(sb);
    }

    // 8. Smooth damp-concrete planar reflection
    garageReflector = createScaledFloorReflector({
      rect: GARAGE_SHOWROOM_CFG.floor,
      roughMap: concretePbr.roughnessMap,
      mobile: isMobile,
      isSoftwareGl,
      strength: 0.62,
      f0: 0.055,
      blur: 1.05,
      maskCenterM: [hx, hz],
      maskRadiusM: 10.5,
      originWorld: parentGroup.position,
    });
    if (garageReflector) garageGroup.add(garageReflector);

    addContactShadow(garageGroup, heroBay, 0.0095);

    // 9. Vibrant customizable underglow floor bounce (radial additive quad + low colored PointLight)
    garageGlowMat = new THREE.MeshBasicMaterial({
      map: createRadialGlowTexture(
        [
          [0, 'rgba(255,255,255,1)'],
          [0.36, 'rgba(255,255,255,0.52)'],
          [0.72, 'rgba(255,255,255,0.12)'],
          [1, 'rgba(255,255,255,0)'],
        ],
        256,
        0.58
      ),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.92,
      toneMapped: false,
    });
    garageGlowGroup = new THREE.Group();
    garageGlowGroup.position.set(hx * S, 0.0145 * S, hz * S);
    garageGlowGroup.rotation.y = heroBay.yaw;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(4.4 * S, 6.8 * S), garageGlowMat);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = 4;
    garageGlowGroup.add(plane);

    garageGlowLight = new THREE.PointLight(GARAGE_SHOWROOM_CFG.underglowDefault, 0, 7.2 * S, 2);
    garageGlowLight.position.set(hx * S, 0.18 * S, hz * S);
    garageGroup.add(garageGlowGroup, garageGlowLight);
    setGarageUnderglow(GARAGE_SHOWROOM_CFG.underglowDefault);

    garageGroup.updateMatrixWorld(true);
    garageLoaded = true;
    if (activeStage === 'garage') {
      garageGroup.visible = true;
    }
    opts.onGarageLoaded?.();
  }

  function update(elapsedTime: number) {
    if (activeStage !== 'garage' || garageMistLayers.length === 0) return;
    const t = Number.isFinite(elapsedTime) ? elapsedTime : 0;
    for (let i = 0; i < garageMistLayers.length; i++) {
      const m = garageMistLayers[i];
      m.mesh.position.x = m.baseX + Math.sin(t * m.speed + m.phase) * m.ampX;
      m.mesh.position.y = m.baseY + Math.cos(t * m.speed * 0.7 + m.phase) * m.ampY;
    }
  }

  function preloadLobby(): Promise<void> {
    if (lobbyLoaded) return Promise.resolve();
    if (lobbyPromise) return lobbyPromise;
    lobbyPromise = loader
      .loadAsync(LOBBY_GLB_URL)
      .then((gltf) => {
        if (!disposed) buildLobby(gltf.scene);
      })
      .catch((err) => {
        console.warn('[ChaseMasterShowrooms] Failed to load lobby_pit_hangar.glb:', err);
        lobbyPromise = null;
      });
    return lobbyPromise;
  }

  function preloadGarage(): Promise<void> {
    if (garageLoaded) return Promise.resolve();
    if (garagePromise) return garagePromise;
    garagePromise = loader
      .loadAsync(GARAGE_GLB_URL)
      .then((gltf) => {
        if (!disposed) buildGarage(gltf.scene);
      })
      .catch((err) => {
        console.warn('[ChaseMasterShowrooms] Failed to load garage_dark_studio.glb:', err);
        garagePromise = null;
      });
    return garagePromise;
  }

  function setActiveStage(mode: ShowroomStageMode) {
    activeStage = mode;
    lobbyGroup.visible = mode === 'lobby' && lobbyLoaded;
    garageGroup.visible = mode === 'garage' && garageLoaded;
    if (mode === 'lobby' && !lobbyLoaded) preloadLobby();
    else if (mode === 'garage' && !garageLoaded) preloadGarage();
    const refl = mode === 'lobby' ? lobbyReflector : mode === 'garage' ? garageReflector : null;
    if (refl) {
      (refl.material as THREE.ShaderMaterial).uniforms.uOrigin.value.copy(parentGroup.position);
    }
  }

  function setLobbyPreset(preset: LobbyLightingPreset) {
    lobbyPreset = preset === 'day' || preset === 'night' ? preset : 'sunset';
    applyLobbyPresetVisuals();
  }

  function clampCameraInside(mode: 'lobby' | 'garage', localPos: THREE.Vector3): THREE.Vector3 {
    const r = mode === 'lobby' ? LOBBY_SHOWROOM_CFG.room : GARAGE_SHOWROOM_CFG.room;
    const pad = 0.75 * S;
    localPos.x = THREE.MathUtils.clamp(localPos.x, r.x[0] * S + pad, r.x[1] * S - pad);
    localPos.z = THREE.MathUtils.clamp(localPos.z, r.z[0] * S + pad, r.z[1] * S - pad);
    localPos.y = THREE.MathUtils.clamp(localPos.y, 0.25 * S, (r.height - 0.5) * S);
    return localPos;
  }

  function disposeGroup(group: THREE.Group) {
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((x) => x?.dispose?.());
      }
      if (m.userData?.fallbackRoughTex) {
        (m.userData.fallbackRoughTex as THREE.Texture).dispose?.();
      }
    });
    group.removeFromParent();
  }

  function dispose() {
    disposed = true;
    disposeGroup(lobbyGroup);
    disposeGroup(garageGroup);
    pbrSets.forEach((p) => p.dispose());
    pbrSets.length = 0;
    skyCloudTex?.dispose?.();
    lobbyEnv?.dispose?.();
    garageEnv?.dispose?.();
    lobbyWallSignTex?.dispose?.();
    garageTextTex?.dispose?.();
    shadowTex.dispose();
    haloStripTex.dispose();
    ownerHaloTex.dispose();
    doorHazeTex.dispose();
    mistTexA.dispose();
    mistTexB.dispose();
    flareTex.dispose();
    garageGlowMat?.map?.dispose?.();
    lobbyEnv = null;
    garageEnv = null;
    garageTextTex = null;
  }

  return {
    lobbyGroup,
    garageGroup,
    preloadLobby,
    preloadGarage,
    isLobbyLoaded: () => lobbyLoaded,
    isGarageLoaded: () => garageLoaded,
    setActiveStage,
    setLobbyPreset,
    setGarageNightMix,
    setGarageUnderglow,
    setGarageBackdropText,
    update,
    getHeadlampFlareTexture: () => flareTex,
    getLobbyEnv: () => lobbyEnv,
    getGarageEnv: () => garageEnv,
    getLobbyExposure: () =>
      lobbyPreset === 'night' ? 1.02 : lobbyPreset === 'sunset' ? 1.06 : 1.08,
    getGarageExposure: () => 1.06,
    getLobbyBackgroundColor: () => lobbyBgColor,
    getGarageBackgroundColor: () => garageBgColor,
    getGarageFog: () => garageFog,
    getLobbyPreset: () => lobbyPreset,
    clampCameraInside,
    dispose,
  };
}
