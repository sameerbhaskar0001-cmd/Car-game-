/**
 * chaseMasterShowrooms.ts — Unified Lobby (lobby_pit_hangar.glb) & Garage (garage_dark_studio.glb)
 * showroom rig adapted from threejs-showroom-lighting-rig.zip to Chase Master's world-unit scale.
 *
 * Key guarantees:
 *  - Exact meter-to-world scale (SHOWROOM_METER_SCALE = 0.003388) so cars at scale 0.72 (~4.50 m)
 *    match the painted pit-bay boxes and studio framing 1:1.
 *  - SpotLight/PointLight intensities are scaled by S^2 (inverse-square decay invariant) and
 *    distances/shadow cameras/fog/clipBias are scaled by S.
 *  - Procedural HDR PMREM environments are built in isolated metre-space scenes (zero external HDRs).
 *  - Planar floor Reflectors use multisample: 0 on mobile (Android blackout-safe) and adapt resolution.
 *  - Garage backdrop quad displays crisp dot-matrix LED text "OWNER" with flipY = false (verified
 *    from interleaved GLB UVs: top vertices y=4.7 have v=0, bottom vertices y=1.7 have v=1).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { WORLD_UNITS_PER_METER } from './worldScale';

export const SHOWROOM_METER_SCALE = WORLD_UNITS_PER_METER; // 0.003388 wu / m
export const LOBBY_GLB_URL = '/models/env/lobby_pit_hangar.glb';
export const GARAGE_GLB_URL = '/models/env/garage_dark_studio.glb';

export type LobbyLightingPreset = 'day' | 'sunset' | 'night';
export type ShowroomStageMode = 'lobby' | 'garage' | 'none';

export interface ShowroomBayAnchor {
  id: string;
  role: 'hero' | 'parked';
  /** Raw metres from sceneConfig.ts */
  posM: [number, number, number];
  /** Scaled world units inside showroomGroup */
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
  // Balanced 3-car pit-hangar framing (matches x5uh13.png diagonal lineup on 16:9 & 20:9 mobile)
  camera: {
    fov: 40,
    positionM: [-0.55, 1.24, 11.45] as [number, number, number],
    targetM: [2.85, 0.90, 1.35] as [number, number, number],
    nearM: 0.1,
    farM: 600,
  } as ShowroomCameraPreset,
  led: {
    rowsX: [-14, -7, 0, 7, 14, 21],
    barZ: [-9.5, -5, -0.5, 4, 8.5, 13],
    y: 5.909,
    width: 0.28,
    length: 3.4,
  },
  floor: { y: 0.006, x: [-24, 24] as [number, number], z: [-12.8, 16] as [number, number], tile: 10 },
};

export const GARAGE_SHOWROOM_CFG = {
  room: { x: [-16, 16] as [number, number], z: [-9, 14] as [number, number], height: 8, coveRadius: 1.6 },
  bays: [makeBay('hero', 'hero', [-1.6, 0, 0.6], -25)],
  // Exact sceneConfig dark studio framing with tiny downward target bias so hero car clears bottom strip
  camera: {
    fov: 30,
    positionM: [5.2, 1.32, 11.8] as [number, number, number],
    targetM: [0.0, 0.56, 0.0] as [number, number, number],
    nearM: 0.1,
    farM: 120,
  } as ShowroomCameraPreset,
  floor: { y: 0.008, x: [-16, 16] as [number, number], z: [-7.4, 14] as [number, number], tile: 4 },
  underglowDefault: 0xff1d33,
};

let rectAreaLibInited = false;
function ensureRectAreaLib() {
  if (rectAreaLibInited) return;
  try {
    RectAreaLightUniformsLib.init();
    rectAreaLibInited = true;
  } catch {
    // Fallback gracefully on constrained WebGL contexts
  }
}

const FLOOR_REFLECT_SHADER = {
  name: 'ChaseMasterFloorReflectShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tRough: { value: null },
    uTile: { value: 10 },
    uStrength: { value: 1 },
    uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
    uBlur: { value: 1 },
    uF0: { value: 0.05 },
    uMask: { value: new THREE.Vector3(0, 0, 1e5) },
    uMaskSoft: { value: 0.6 },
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
      float px = uBlur * ( 0.7 + rough * 9.0 );
      vec3 acc = vec3( 0.0 );
      float ws = 0.0;
      for ( int i = -1; i <= 1; i ++ ) {
        for ( int j = -1; j <= 1; j ++ ) {
          vec2 o = vec2( float( i ), float( j ) );
          float w = exp( -dot( o, o ) * 0.45 );
          acc += texture2D( tDiffuse, clamp( pc + o * uTexel * px * 0.85, vec2( 0.002 ), vec2( 0.998 ) ) ).rgb * w;
          ws += w;
        }
      }
      acc /= max( ws, 1e-4 );
      vec3 V = normalize( cameraPosition - vWorld );
      float ndv = clamp( V.y, 0.0, 1.0 );
      float F = uF0 + ( 1.0 - uF0 ) * pow( 1.0 - ndv, 5.0 );
      float m = 1.0 - smoothstep( uMask.z * ( 1.0 - uMaskSoft ), uMask.z, length( localM - uMask.xy ) );
      float k = F * uStrength * ( 1.0 - clamp( rough * 1.8, 0.0, 0.85 ) ) * m;
      gl_FragColor = vec4( acc * color * k, 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

function radialTexture(stops: [number, string][], size = 256, ratio = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = Math.round(size * ratio);
  const g = c.getContext('2d')!;
  g.translate(c.width / 2, c.height / 2);
  g.scale(1, ratio);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, c.width / 2);
  for (const [t, col] of stops) grad.addColorStop(t, col);
  g.fillStyle = grad;
  g.fillRect(-c.width / 2, -c.width / 2, c.width, c.width / ratio);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Bold wide white LED-matrix lettering (OWNER on the Garage dark studio backdrop). */
function drawLedText(canvas: HTMLCanvasElement, text: string, dots = true) {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const o = off.getContext('2d', { willReadFrequently: true })!;
  let fs = H * 0.86;
  const setFont = () => {
    o.font = `900 ${fs}px "Arial Black", "Helvetica Neue", Impact, Arial, sans-serif`;
    if ('letterSpacing' in o) {
      (o as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${Math.round(fs * 0.07)}px`;
    }
  };
  setFont();
  const m = o.measureText(text.toUpperCase());
  fs *= Math.min(1, (W * 0.94) / Math.max(1, m.width));
  setFont();
  o.fillStyle = '#fff';
  o.textAlign = 'center';
  o.textBaseline = 'middle';
  o.fillText(text.toUpperCase(), W / 2, H / 2 + H * 0.03);

  ctx.save();
  try {
    ctx.filter = `blur(${Math.round(H * 0.045)}px)`;
  } catch {
    // Older WebViews without ctx.filter still render crisp LED dots cleanly
  }
  ctx.globalAlpha = 0.48;
  ctx.drawImage(off, 0, 0);
  ctx.restore();
  if (!dots) {
    ctx.drawImage(off, 0, 0);
    return;
  }
  ctx.globalAlpha = 0.28;
  ctx.drawImage(off, 0, 0);
  const data = o.getImageData(0, 0, W, H).data;
  const step = Math.max(5, Math.round(H / 68));
  ctx.fillStyle = '#fff';
  for (let y = step >> 1; y < H; y += step) {
    for (let x = step >> 1; x < W; x += step) {
      const a = data[(y * W + x) * 4 + 3];
      if (a > 90) {
        ctx.globalAlpha = 0.62 + 0.38 * (a / 255);
        ctx.beginPath();
        ctx.arc(x, y, step * 0.37, 0, Math.PI * 2);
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

function buildLobbyEnv(
  renderer: THREE.WebGLRenderer,
  skyMesh: THREE.Mesh | null,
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
  const wall = emissiveMat(0x565b64, 1, THREE.FrontSide);
  const shellMats = [
    emissiveMat(0x4a4f57, 1, THREE.BackSide),
    emissiveMat(0x4a4f57, 1, THREE.BackSide),
    emissiveMat(0x2a2d33, 1, THREE.BackSide),
    emissiveMat(0x30343b, 1, THREE.BackSide),
    emissiveMat(0x5a5f68, 1, THREE.BackSide),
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
  cfg.columns.forEach((cx) =>
    wallBox(cx - 0.7, cx + 0.7, 0, H, emissiveMat(0x15171b, 1, THREE.FrontSide))
  );
  cfg.doorOpenings.forEach(([a, b]) => wallBox(a, b, cfg.room.openingHeight, H, wall));

  if (skyMesh && skyMesh.geometry) {
    const skyMap = (skyMesh.material as THREE.MeshBasicMaterial | undefined)?.map ?? null;
    const sky = new THREE.Mesh(
      skyMesh.geometry,
      new THREE.MeshBasicMaterial({
        map: skyMap,
        color: new THREE.Color(1.35, 1.38, 1.45),
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    sky.userData.keepGeo = true;
    g.add(sky);
  }
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 290),
    emissiveMat(0x9aa2ad, 1.1, THREE.FrontSide)
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.02, -157);
  g.add(apron);
  for (const [z, h, c] of [
    [-62, 5.5, 0xc6cedb],
    [-96, 8.4, 0xb4bfd0],
  ] as const) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(300, h), emissiveMat(c, 1.1, THREE.FrontSide));
    b.position.set(0, h / 2, z);
    g.add(b);
  }
  const L = cfg.led;
  const barMat = emissiveMat(new THREE.Color(0.88, 0.94, 1), 22);
  const haloMat = emissiveMat(new THREE.Color(0.75, 0.85, 1), 1.1);
  const barGeo = new THREE.PlaneGeometry(L.width, L.length);
  const haloGeo = new THREE.PlaneGeometry(L.width * 4, L.length * 1.12);
  for (const x of L.rowsX) {
    for (const z of L.barZ) {
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(x, L.y - 0.001, z);
      bar.userData.keepGeo = true;
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.set(x, L.y + 0.02, z);
      halo.userData.keepGeo = true;
      g.add(bar, halo);
    }
  }
  const tex = pmremFromScene(renderer, s);
  barGeo.dispose();
  haloGeo.dispose();
  return tex;
}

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
  const dark = (hex: number) => emissiveMat(hex, 1, THREE.BackSide);
  const shell = new THREE.Mesh(new THREE.BoxGeometry(xB - xA, H, zB - zA), [
    dark(0x0b0c0f),
    dark(0x0b0c0f),
    dark(0x050506),
    dark(0x07070a),
    dark(0x0a0b0e),
    dark(0x0d0e12),
  ]);
  shell.position.set((xA + xB) / 2, H / 2, (zA + zB) / 2);
  g.add(shell);

  const hero = GARAGE_SHOWROOM_CFG.bays[0].posM;
  const heroV = new THREE.Vector3(hero[0], 0.7, hero[2]);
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
  const top = panel(11, 3.4, [hero[0] + 0.5, 6.6, hero[2] - 0.4], new THREE.Color(0.86, 0.92, 1), 11);
  top.rotation.x = Math.PI / 2;
  panel(1.1, 5.4, [hero[0] - 8.6, 3.2, hero[2] - 5.2], new THREE.Color(0.8, 0.88, 1), 9, heroV);
  panel(1.1, 5.4, [hero[0] + 8.6, 3.2, hero[2] - 5.2], new THREE.Color(0.8, 0.88, 1), 9, heroV);
  panel(0.5, 5, [hero[0] - 3.2, 3.2, -8.8], new THREE.Color(0.85, 0.9, 1), 5, heroV);
  panel(11, 2.6, [-2, 3.2, -8.85], new THREE.Color(1, 1, 1), 1.1);
  panel(5, 2, [hero[0] - 6, 1.6, hero[2] + 8], new THREE.Color(0.9, 0.92, 1), 0.45, heroV);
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
    const res = o.mobile ? 512 : 768;
    const rtW = res;
    const rtH = Math.max(128, Math.round(res * 0.65));
    const refl = new Reflector(new THREE.PlaneGeometry(w, d), {
      color: 0xffffff,
      textureWidth: rtW,
      textureHeight: rtH,
      clipBias: 0.00002,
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
      const fb = new THREE.DataTexture(new Uint8Array([255, 40, 0, 255]), 1, 1);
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
      u.uMask.value.set(o.maskCenterM[0], o.maskCenterM[1], o.maskRadiusM ?? 8.5);
    } else {
      u.uMask.value.set(0, 0, 1e5);
    }
    refl.renderOrder = 3;
    return refl;
  } catch (err) {
    console.warn('[ChaseMasterShowrooms] Reflector unavailable, continuing without planar floor mirror:', err);
    return null;
  }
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
  const shadowTex = radialTexture(
    [
      [0, 'rgba(0,0,0,0.95)'],
      [0.55, 'rgba(0,0,0,0.55)'],
      [1, 'rgba(0,0,0,0)'],
    ],
    256,
    0.5
  );

  let lobbyPreset: LobbyLightingPreset = opts.initialPreset ?? 'sunset';
  let activeStage: ShowroomStageMode = 'none';
  let lobbyLoaded = false;
  let garageLoaded = false;
  let lobbyPromise: Promise<void> | null = null;
  let garagePromise: Promise<void> | null = null;
  let disposed = false;

  // Lobby refs
  let lobbyEnv: THREE.Texture | null = null;
  let lobbyGltfRoot: THREE.Group | null = null;
  let lobbyHemi: THREE.HemisphereLight | null = null;
  let lobbyKeyDir: THREE.DirectionalLight | null = null;
  let lobbyReflector: Reflector | null = null;
  let lobbySkyMat: THREE.MeshBasicMaterial | null = null;
  let lobbyLedMat: THREE.MeshStandardMaterial | null = null;
  const lobbyExteriorMats: THREE.MeshBasicMaterial[] = [];
  const lobbyAreaLights: THREE.RectAreaLight[] = [];
  const lobbyShadowMeshes: THREE.Mesh[] = [];
  const lobbyBgColor = new THREE.Color(0x8fa9cf);

  // Garage refs
  let garageEnv: THREE.Texture | null = null;
  let garageGltfRoot: THREE.Group | null = null;
  let garageHemi: THREE.HemisphereLight | null = null;
  let garageTopSpot: THREE.SpotLight | null = null;
  const garageRimSpots: THREE.SpotLight[] = [];
  const garageAreaLights: THREE.RectAreaLight[] = [];
  let garageReflector: Reflector | null = null;
  let garageTextTex: THREE.CanvasTexture | null = null;
  let garageGlowLight: THREE.PointLight | null = null;
  let garageGlowGroup: THREE.Group | null = null;
  let garageGlowMat: THREE.MeshBasicMaterial | null = null;
  const garageBgColor = new THREE.Color(0x040405);
  const garageFog = new THREE.Fog(0x030304, 18 * S, 34 * S);

  function addContactShadow(targetGroup: THREE.Group, bay: ShowroomBayAnchor, yM: number) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9 * S, 5.8 * S),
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
    const isNight = lobbyPreset === 'night';

    if (isDay) {
      lobbyBgColor.setHex(0x8fa9cf);
      if (lobbyHemi) {
        lobbyHemi.color.setHex(0xb7d0ff);
        lobbyHemi.groundColor.setHex(0x15171b);
        lobbyHemi.intensity = 0.42;
      }
      if (lobbyKeyDir) {
        lobbyKeyDir.color.setHex(0xdce8ff);
        lobbyKeyDir.intensity = 1.35;
      }
      if (lobbySkyMat) lobbySkyMat.color.setRGB(1.05, 1.08, 1.12);
      lobbyExteriorMats.forEach((m) => m.color.setRGB(1.0, 1.02, 1.05));
      if (lobbyLedMat) lobbyLedMat.emissiveIntensity = 1.6;
      lobbyAreaLights.forEach((rl) => {
        rl.color.setHex(0xe6f0ff);
        rl.intensity = isMobile ? 5.0 : 4.0;
      });
      if (lobbyReflector) {
        (lobbyReflector.material as THREE.ShaderMaterial).uniforms.uStrength.value = 0.72;
      }
    } else if (isSunset) {
      lobbyBgColor.setHex(0x281e2c);
      if (lobbyHemi) {
        lobbyHemi.color.setHex(0xffc9a4);
        lobbyHemi.groundColor.setHex(0x14171f);
        lobbyHemi.intensity = 0.36;
      }
      if (lobbyKeyDir) {
        lobbyKeyDir.color.setHex(0xffc491);
        lobbyKeyDir.intensity = 1.25;
      }
      if (lobbySkyMat) lobbySkyMat.color.setRGB(1.08, 0.72, 0.56);
      lobbyExteriorMats.forEach((m) => m.color.setRGB(0.86, 0.64, 0.54));
      if (lobbyLedMat) lobbyLedMat.emissiveIntensity = 2.0;
      lobbyAreaLights.forEach((rl) => {
        rl.color.setHex(0xebf2ff);
        rl.intensity = isMobile ? 5.2 : 4.2;
      });
      if (lobbyReflector) {
        (lobbyReflector.material as THREE.ShaderMaterial).uniforms.uStrength.value = 0.70;
      }
    } else {
      // Night hangar: deep cool obsidian exterior, razor-sharp overhead LED strips popping on epoxy!
      lobbyBgColor.setHex(0x050810);
      if (lobbyHemi) {
        lobbyHemi.color.setHex(0x7ca2dc);
        lobbyHemi.groundColor.setHex(0x080a0e);
        lobbyHemi.intensity = 0.28;
      }
      if (lobbyKeyDir) {
        lobbyKeyDir.color.setHex(0x9fc2f5);
        lobbyKeyDir.intensity = 0.75;
      }
      if (lobbySkyMat) lobbySkyMat.color.setRGB(0.18, 0.24, 0.38);
      lobbyExteriorMats.forEach((m) => m.color.setRGB(0.24, 0.30, 0.44));
      if (lobbyLedMat) lobbyLedMat.emissiveIntensity = 2.6;
      lobbyAreaLights.forEach((rl) => {
        rl.color.setHex(0xeaf2ff);
        rl.intensity = isMobile ? 6.0 : 4.8;
      });
      if (lobbyReflector) {
        (lobbyReflector.material as THREE.ShaderMaterial).uniforms.uStrength.value = 0.78;
      }
    }
  }

  function setGarageBackdropText(text: string) {
    if (!garageGltfRoot) return;
    const mesh = garageGltfRoot.getObjectByName('Garage_Backdrop_TextQuad') as THREE.Mesh | undefined;
    if (!mesh || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox!;
    const w = Math.max(0.01, bb.max.x - bb.min.x);
    const h = Math.max(0.01, bb.max.y - bb.min.y);
    const canvas = (garageTextTex?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
    canvas.width = isMobile ? 1024 : 2048;
    canvas.height = Math.max(128, Math.round((canvas.width * h) / w));
    drawLedText(canvas, text, true);
    if (!garageTextTex) {
      garageTextTex = new THREE.CanvasTexture(canvas);
      garageTextTex.colorSpace = THREE.SRGBColorSpace;
      // Verified from interleaved GLB UVs: top vertices (y=4.7) have v=0, bottom (y=1.7) have v=1
      garageTextTex.flipY = false;
      garageTextTex.anisotropy = maxAniso;
      const old = mesh.material as THREE.Material | undefined;
      mesh.material = new THREE.MeshBasicMaterial({
        map: garageTextTex,
        transparent: true,
        depthWrite: false,
        color: new THREE.Color(1.55, 1.6, 1.7),
      });
      old?.dispose?.();
      mesh.renderOrder = 1;
    }
    garageTextTex.needsUpdate = true;
  }

  function setGarageUnderglow(hex: number | null) {
    if (!garageGlowLight || !garageGlowGroup || !garageGlowMat) return;
    const on = hex !== null && Number.isFinite(hex);
    garageGlowLight.visible = on;
    garageGlowGroup.visible = on;
    if (on) {
      garageGlowLight.color.setHex(hex!);
      garageGlowLight.intensity = 7.0 * S2;
      garageGlowMat.color.setHex(hex!);
    }
  }

  function setGarageNightMix(nMix: number) {
    const t = THREE.MathUtils.clamp(Number.isFinite(nMix) ? nMix : 0, 0, 1);
    if (garageTopSpot) {
      garageTopSpot.intensity = THREE.MathUtils.lerp(260, 220, t) * S2;
    }
    garageRimSpots.forEach((sp) => {
      sp.intensity = THREE.MathUtils.lerp(340, 390, t) * S2;
    });
    if (garageHemi) {
      garageHemi.intensity = THREE.MathUtils.lerp(0.18, 0.14, t);
    }
  }

  function buildLobby(gltfScene: THREE.Group) {
    lobbyGltfRoot = gltfScene;
    gltfScene.scale.setScalar(S);
    lobbyGroup.add(gltfScene);

    const find = (n: string) => gltfScene.getObjectByName(n) as THREE.Mesh | undefined;
    const sky = find('Sky_Backdrop') ?? null;
    if (sky && sky.material) {
      lobbySkyMat = sky.material as THREE.MeshBasicMaterial;
    }
    const ledMesh = find('LED_Ceiling_Strip');
    if (ledMesh && (ledMesh.material as THREE.MeshStandardMaterial)?.isMeshStandardMaterial) {
      lobbyLedMat = ledMesh.material as THREE.MeshStandardMaterial;
    }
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

    lobbyEnv = buildLobbyEnv(renderer, sky, LOBBY_SHOWROOM_CFG.bays[0].posM);

    tuneRootMaterials(
      gltfScene,
      lobbyEnv,
      (n) =>
        n.startsWith('Floor_Epoxy')
          ? 0.2
          : n.startsWith('LED')
            ? 1.0
            : n.includes('Steel') || n.includes('Beam')
              ? 0.8
              : 0.55,
      (n) =>
        n.startsWith('Exterior_') ||
        n === 'Sky_Backdrop' ||
        n === 'LED_Ceiling_Strip' ||
        n === 'Lobby_Wall_TextQuad'
    );

    lobbyHemi = new THREE.HemisphereLight(0xb7d0ff, 0x15171b, 0.4);
    lobbyGroup.add(lobbyHemi);

    lobbyKeyDir = new THREE.DirectionalLight(0xdce8ff, 1.3);
    lobbyKeyDir.position.set(4 * S, 15 * S, -26 * S);
    lobbyKeyDir.target.position.set(-1 * S, 0, -2 * S);
    lobbyKeyDir.castShadow = !isSoftwareGl;
    const ss = isMobile ? 1024 : 2048;
    lobbyKeyDir.shadow.mapSize.set(ss, ss);
    const sc = lobbyKeyDir.shadow.camera;
    sc.left = -17 * S;
    sc.right = 17 * S;
    sc.top = 15 * S;
    sc.bottom = -15 * S;
    sc.near = 1 * S;
    sc.far = 70 * S;
    lobbyKeyDir.shadow.bias = -0.0004;
    lobbyKeyDir.shadow.normalBias = 0.03 * S;
    lobbyKeyDir.shadow.radius = 2.5;
    lobbyGroup.add(lobbyKeyDir, lobbyKeyDir.target);

    if (!isSoftwareGl) {
      const rows = isMobile ? [0, 7] : [-7, 0, 7, 14];
      const L = LOBBY_SHOWROOM_CFG.led;
      for (const x of rows) {
        const rl = new THREE.RectAreaLight(0xe6f0ff, isMobile ? 5 : 4, L.width * 1.2 * S, 16 * S);
        rl.position.set(x * S, (L.y - 0.02) * S, 2.5 * S);
        rl.rotation.set(-Math.PI / 2, 0, 0);
        lobbyGroup.add(rl);
        lobbyAreaLights.push(rl);
      }
    }

    const floorMesh = find('Floor_Epoxy');
    const rough = ((floorMesh?.material as THREE.MeshStandardMaterial | undefined)?.roughnessMap ??
      null) as THREE.Texture | null;
    lobbyReflector = createScaledFloorReflector({
      rect: LOBBY_SHOWROOM_CFG.floor,
      roughMap: rough,
      mobile: isMobile,
      isSoftwareGl,
      strength: 0.7,
      f0: 0.05,
      blur: 1.0,
      originWorld: parentGroup.position,
    });
    if (lobbyReflector) lobbyGroup.add(lobbyReflector);

    // Crisp soft contact shadows under all 3 diagonal bay anchors
    for (const bay of LOBBY_SHOWROOM_CFG.bays) {
      lobbyShadowMeshes.push(addContactShadow(lobbyGroup, bay, 0.0075));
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
    garageGltfRoot = gltfScene;
    gltfScene.scale.setScalar(S);
    garageGroup.add(gltfScene);

    const find = (n: string) => gltfScene.getObjectByName(n) as THREE.Mesh | undefined;
    const heroBay = GARAGE_SHOWROOM_CFG.bays[0];
    const [hx, , hz] = heroBay.posM;

    garageEnv = buildGarageEnv(renderer, heroBay.posM);

    tuneRootMaterials(
      gltfScene,
      garageEnv,
      (n) => (n.startsWith('Studio_Floor') ? 0.15 : n.startsWith('Floor_') ? 0.5 : 0.3),
      (n) => n === 'Garage_Backdrop_TextQuad' || n.startsWith('Floor_') || n === 'Studio_Floor'
    );
    ['Floor_DampSheen', 'Floor_EdgeVignette'].forEach((n, i) => {
      const m = find(n);
      if (m) m.renderOrder = 1 + i;
    });

    garageHemi = new THREE.HemisphereLight(0x27344a, 0x040404, 0.18);
    garageGroup.add(garageHemi);

    garageTopSpot = new THREE.SpotLight(0xe3ecff, 260 * S2, 22 * S, 0.52, 0.85, 2);
    garageTopSpot.position.set((hx + 0.6) * S, 7.4 * S, (hz - 0.8) * S);
    garageTopSpot.target.position.set(hx * S, 0.3 * S, hz * S);
    garageTopSpot.castShadow = !isSoftwareGl;
    const ss = isMobile ? 1024 : 2048;
    garageTopSpot.shadow.mapSize.set(ss, ss);
    garageTopSpot.shadow.camera.near = 3 * S;
    garageTopSpot.shadow.camera.far = 14 * S;
    garageTopSpot.shadow.bias = -0.0003;
    garageTopSpot.shadow.normalBias = 0.02 * S;
    garageGroup.add(garageTopSpot, garageTopSpot.target);

    for (const sx of [-1, 1]) {
      const rim = new THREE.SpotLight(0xcad6ec, 340 * S2, 24 * S, 0.34, 0.9, 2);
      rim.position.set((hx + sx * 8.2) * S, 3.6 * S, (hz - 6.2) * S);
      rim.target.position.set(hx * S, 0.6 * S, hz * S);
      garageGroup.add(rim, rim.target);
      garageRimSpots.push(rim);

      if (!isSoftwareGl) {
        const rl = new THREE.RectAreaLight(0xcfdcf2, 5, 1.0 * S, 4.6 * S);
        rl.position.set((hx + sx * 7.2) * S, 3.1 * S, (hz - 5.0) * S);
        rl.lookAt(hx * S, 0.7 * S, hz * S);
        garageGroup.add(rl);
        garageAreaLights.push(rl);
      }
    }
    if (!isSoftwareGl) {
      const sb = new THREE.RectAreaLight(0xe9f0ff, 2.6, 9 * S, 2.6 * S);
      sb.position.set((hx + 0.4) * S, 6.1 * S, (hz - 0.3) * S);
      sb.rotation.set(-Math.PI / 2, 0, 0);
      garageGroup.add(sb);
      garageAreaLights.push(sb);
    }

    const floorMesh = find('Studio_Floor');
    const rough = ((floorMesh?.material as THREE.MeshStandardMaterial | undefined)?.roughnessMap ??
      null) as THREE.Texture | null;
    garageReflector = createScaledFloorReflector({
      rect: GARAGE_SHOWROOM_CFG.floor,
      roughMap: rough,
      mobile: isMobile,
      isSoftwareGl,
      strength: 0.45,
      f0: 0.04,
      blur: 1.2,
      maskCenterM: [hx, hz],
      maskRadiusM: 8.5,
      originWorld: parentGroup.position,
    });
    if (garageReflector) garageGroup.add(garageReflector);

    addContactShadow(garageGroup, heroBay, 0.0095);

    // Toggleable coloured floor bounce under the hero car (mirrors sceneRig.ts buildGlow)
    garageGlowMat = new THREE.MeshBasicMaterial({
      map: radialTexture(
        [
          [0, 'rgba(255,255,255,1)'],
          [0.35, 'rgba(255,255,255,0.45)'],
          [1, 'rgba(255,255,255,0)'],
        ],
        256,
        0.62
      ),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.85,
    });
    garageGlowGroup = new THREE.Group();
    garageGlowGroup.position.set(hx * S, 0.0145 * S, hz * S);
    garageGlowGroup.rotation.y = heroBay.yaw;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(4.2 * S, 6.6 * S), garageGlowMat);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = 4;
    garageGlowGroup.add(plane);

    garageGlowLight = new THREE.PointLight(GARAGE_SHOWROOM_CFG.underglowDefault, 0, 6.5 * S, 2);
    garageGlowLight.position.set(hx * S, 0.16 * S, hz * S);
    garageGroup.add(garageGlowGroup, garageGlowLight);
    setGarageUnderglow(GARAGE_SHOWROOM_CFG.underglowDefault);

    // Exact LED dot-matrix wall sign requested by user: OWNER (never OWNED!)
    setGarageBackdropText('OWNER');
    garageGroup.updateMatrixWorld(true);
    garageLoaded = true;
    if (activeStage === 'garage') {
      garageGroup.visible = true;
    }
    opts.onGarageLoaded?.();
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
    if (mode === 'lobby' && !lobbyLoaded) {
      preloadLobby();
    } else if (mode === 'garage' && !garageLoaded) {
      preloadGarage();
    }
    // Keep reflector origin synced in case parentGroup ever moved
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
    lobbyEnv?.dispose?.();
    garageEnv?.dispose?.();
    garageTextTex?.dispose?.();
    shadowTex?.dispose?.();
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
    getLobbyEnv: () => lobbyEnv,
    getGarageEnv: () => garageEnv,
    getLobbyExposure: () =>
      lobbyPreset === 'night' ? 0.96 : lobbyPreset === 'sunset' ? 1.02 : 1.05,
    getGarageExposure: () => 0.95,
    getLobbyBackgroundColor: () => lobbyBgColor,
    getGarageBackgroundColor: () => garageBgColor,
    getGarageFog: () => garageFog,
    getLobbyPreset: () => lobbyPreset,
    clampCameraInside,
    dispose,
  };
}
