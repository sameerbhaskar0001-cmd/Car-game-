import * as THREE from 'three';
import { getSharedGltfLoader } from '../scene/PbrAssetManager.js';

/**
 * Luxury Automotive Showroom ("Bayform" Performance Garage)
 *
 * Loads `/models/env/garage_room.glb` scaled by `WORLD_UNITS_PER_METER = 0.003388`
 * (`floor_main` & `floor_trim_lines` snapped flush to local `Y = 0`).
 *
 * CRITICAL FIX: Passes `vRoomWorldPos` from vertex shader into fragment shader
 * (previously used vertex attribute `position` in fragment GLSL, causing WebGL
 * shader compilation failure on every mesh and rendering a black void).
 */

export const WORLD_UNITS_PER_METER = 0.003388;
export const GARAGE_ROOM_GLB_URL = '/models/env/garage_room.glb';

// Safe interior bounds in raw meters (room is [-8..8] X, [0..5.6] Y, [-9..9] Z)
export const GARAGE_INTERIOR_BOUNDS_RAW = {
  minX: -7.15,
  maxX: 7.15,
  minY: 0.42,
  maxY: 4.35,
  minZ: -8.15,
  maxZ: 8.15,
} as const;

const ROOM_NODE_KIND_BY_NAME: Record<string, number> = {
  floor_main: 0,
  floor_trim_lines: 1,
  wall_back: 2,
  wall_sides: 3,
  pillars_steel: 4,
  bay_windows_frosted: 5,
  ceiling_frame: 6,
  ceiling_led_strips: 7,
};

const BAYFORM_VERTEX_DECL = `
varying vec3 vRoomPos;
varying vec3 vRoomWorldPos;
`;

const BAYFORM_VERTEX_BODY = `
vRoomPos = position;
vRoomWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
#include <begin_vertex>`;

const BAYFORM_FRAGMENT_DECL = `
uniform float uBayNight;
uniform float uBayDim;
uniform float uBayMode;
uniform float uBaySunset;
varying vec3 vRoomPos;
varying vec3 vRoomWorldPos;
`;

const BAYFORM_FRAGMENT_BODY = `
vec3 p = vRoomPos;
vec3 eye = normalize(cameraPosition - vRoomWorldPos);
vec3 n = normalize(inverseTransformDirection(normal, viewMatrix));
float x = abs(p.x), y = p.y, z = p.z;
float isLobbyBay = clamp(uBayMode, 0.0, 1.0);
float isSunset = clamp(uBaySunset, 0.0, 1.0) * isLobbyBay;
float edge = min(min(8.0 - x, z + 9.0), 9.0 - z);
float ao = mix(0.28, 0.22, uBayNight) + mix(0.72, 0.78, uBayNight) * smoothstep(0.0, mix(0.85, 1.55, uBayNight), edge + 0.03);
float daylight = exp(-0.25 * max(0.0, p.x + 7.8) - 0.35 * max(0.0, abs(z) - 5.0))
               + exp(-0.25 * max(0.0, z + 8.7) - 0.38 * max(0.0, x - 3.0));
// Garage (isLobbyBay=0): moody dark studio backdrop so white "OWNED" pops cleanly.
// Lobby (isLobbyBay=1): bright enclosed motorsport pit bay with DAY / SUNSET / NIGHT outside glow.
vec3 daySky = mix(vec3(0.18, 0.22, 0.28), vec3(0.86, 0.93, 1.0), isLobbyBay);
vec3 sky = mix(daySky, vec3(0.08, 0.17, 0.38), uBayNight);
sky = mix(sky, vec3(1.0, 0.64, 0.34), isSunset);
vec3 led = mix(vec3(0.98, 0.99, 1.0), vec3(0.80, 0.89, 1.0), uBayNight);
vec3 col = diffuseColor.rgb;
#if KIND == 0 || KIND == 1
  vec3 r = reflect(-eye, vec3(0.0, 1.0, 0.0));
  float rough = (n.x + n.z) * 0.85;
  vec3 back = p + r * ((-8.73 - z) / min(-0.001, r.z));
  vec3 side = p + r * ((-7.81 - p.x) / min(-0.001, r.x));
  float win = (1.0 - smoothstep(2.45, 4.1, abs(back.x + rough * 4.0)))
            * (1.0 - smoothstep(0.4, 5.0, back.y + rough * 12.0))
            * (0.8 + 0.2 * cos(back.x * 7.96 + rough * 14.0));
  win += (1.0 - smoothstep(1.9, 3.0, abs(abs(side.z + rough * 4.0) - 3.0)))
       * (1.0 - smoothstep(0.3, 5.0, side.y + rough * 12.0))
       * (0.8 + 0.2 * cos(side.z * 6.0 + rough * 14.0));
  vec3 up = p + r * (4.7 / max(0.01, r.y));
  float strip = min(abs(up.x), abs(abs(up.x) - 2.42));
  float reflection = exp(-strip * strip * 2.2) * (1.0 - smoothstep(4.0, 10.0, abs(up.z)));
  float garagePool = exp(-0.075 * x * x - 0.065 * z * z);
  float lobbyPool = exp(-0.022 * x * x - 0.020 * z * z);
  float light = mix(garagePool, lobbyPool, isLobbyBay);
  vec3 floorBase = max(col, mix(vec3(0.020, 0.023, 0.029), vec3(0.028, 0.032, 0.040), isLobbyBay));
  float reflScale = max(diffuseColor.r, 0.06) * mix(5.0, 7.6, isLobbyBay);
  float ledReflStrength = mix(0.18, 0.42, isLobbyBay);
  float winReflStrength = mix(0.06, 0.44, isLobbyBay) * mix(1.0, 0.58, uBayNight);
  float baseFloorAmb = mix(mix(0.09, 0.045, uBayNight), mix(0.24, 0.09, uBayNight), isLobbyBay);
  float poolFloorGain = mix(mix(0.92, 1.18, uBayNight), mix(0.86, 1.10, uBayNight), isLobbyBay);
  float skyFloorGain = mix(0.08, 0.46, isLobbyBay) * mix(1.0, 0.36, uBayNight);
  col = floorBase * (led * (baseFloorAmb + poolFloorGain * light) * ao + sky * daylight * skyFloorGain)
      + (sky * win * winReflStrength + led * reflection * ledReflStrength) * reflScale;
  #if KIND == 1
    col = mix(col, max(col, vec3(0.22, 0.26, 0.34) * ao * (0.42 + 0.65 * light)), mix(0.45, 0.25, isLobbyBay));
  #endif
  col *= clamp(0.98 + rough * 1.4, 0.86, 1.14);
#elif KIND == 5
  vec3 winBase = max(totalEmissiveRadiance, diffuseColor.rgb);
  float isSideWin = step(0.55, abs(n.x));
  float winU = mix(clamp((p.x + 3.16) / 6.32, 0.0, 1.0), clamp((p.z + 5.60) / 11.20, 0.0, 1.0), isSideWin);
  float winV = clamp((p.y - 0.31) / 4.43, 0.0, 1.0);
  float radDist = length(vec2((winU - 0.5) * 1.75, (winV - 0.44) * 1.55));
  float radialGlow = exp(-radDist * radDist * 2.45);
  float vertFade = 0.16 + 0.84 * smoothstep(0.0, 0.82, winV);
  float cornerVignette = smoothstep(0.0, 0.24, winU) * smoothstep(1.0, 0.76, winU);

  // GARAGE "OWNED" DARK STUDIO BACKDROP (never blinds white behind OWNED text!)
  vec3 garageDayOuter = vec3(0.012, 0.014, 0.019);
  vec3 garageDayCenter = vec3(0.072, 0.082, 0.102);
  vec3 garageNightOuter = vec3(0.008, 0.013, 0.028);
  vec3 garageNightCenter = vec3(0.048, 0.102, 0.220);
  vec3 garageOuter = mix(garageDayOuter, garageNightOuter, uBayNight);
  vec3 garageCenter = mix(garageDayCenter, garageNightCenter, uBayNight);
  vec3 garageWin = mix(garageOuter, garageCenter, radialGlow) * mix(1.0, 0.45, isSideWin);

  // LOBBY PIT BAY BRIGHT OPEN BAY WINDOWS (Day / Sunset / Night)
  vec3 lobbyDayWin = winBase * vec3(1.52, 1.58, 1.66) + vec3(0.76, 0.86, 0.98) * 0.46;
  vec3 lobbySunsetWin = mix(vec3(0.16, 0.11, 0.18), vec3(1.18, 0.66, 0.32), smoothstep(0.0, 0.65, 1.0 - winV) * 0.65 + 0.35 * radialGlow);
  vec3 lobbyNightOuter = vec3(0.012, 0.024, 0.056);
  vec3 lobbyNightCenter = vec3(0.095, 0.235, 0.52);
  vec3 lobbyNightWin = mix(lobbyNightOuter, lobbyNightCenter, radialGlow) * vertFade * (0.55 + 0.45 * cornerVignette) * mix(1.0, 0.60, isSideWin);
  vec3 lobbyWin = mix(lobbyDayWin, lobbyNightWin, uBayNight);
  lobbyWin = mix(lobbyWin, lobbySunsetWin, isSunset);

  col = mix(garageWin, lobbyWin, isLobbyBay);
#elif KIND == 7
  col = led * mix(mix(1.75, 2.05, uBayNight), mix(3.1, 2.9, uBayNight), isLobbyBay);
#else
  float occ = mix(0.32, 0.18, uBayNight) + mix(0.68, 0.82, uBayNight) * smoothstep(0.0, mix(0.85, 1.55, uBayNight), min(y, 5.65 - y));
  float washDy = max(0.0, 4.84 - y);
  float wash = exp(-1.35 * (washDy * washDy) - 0.38 * abs(mod(z, 3.0) - 1.5));
  float rib = mix(0.66, 1.0, max(0.0, dot(n, normalize(vec3(-p.x, 2.7 - y, -p.z)))));
  vec3 spec = vec3(0.0);
  float specPow = mix(14.0, 12.0, uBayNight);
  float specGain = mix(0.06, 0.08, isLobbyBay);
  for (int i = -1; i <= 1; i++) {
    vec3 l = normalize(vec3(float(i) * 2.42, 4.7, clamp(z, -6.0, 6.0)) - p);
    spec += led * pow(max(1e-4, dot(normalize(eye + l), n)), specPow) * specGain;
  }
  vec3 wallBase = max(col, mix(vec3(0.018, 0.020, 0.026), vec3(0.032, 0.036, 0.046), isLobbyBay));
  float wallAmb = mix(mix(0.18, 0.065, uBayNight), mix(0.46, 0.14, uBayNight), isLobbyBay);
  float wallWash = mix(mix(0.75, 0.65, uBayNight), mix(2.0, 1.15, uBayNight), isLobbyBay);
  float wallSkyBounce = mix(0.08, mix(daylight * daylight * 1.45 + 0.52, daylight * daylight * 0.42 + 0.09, uBayNight), isLobbyBay);
  float cornerShadow = mix(mix(0.48 + 0.52 * smoothstep(0.0, 4.2, edge), 0.34 + 0.66 * smoothstep(0.0, 3.8, edge), uBayNight), mix(1.0, 0.46 + 0.54 * smoothstep(0.0, 3.8, edge), uBayNight), isLobbyBay);
  col = wallBase * (led * (wallAmb + wash * wallWash) + sky * wallSkyBounce) * occ * rib * cornerShadow + spec * cornerShadow;
  #if KIND == 4
    col += sky * daylight * mix(0.14, mix(0.95, 0.36, uBayNight), isLobbyBay) * (0.012 + 0.16 * abs(n.x) * step(z, -8.0) + 0.11 * abs(n.z) * step(p.x, -7.0)) * occ;
    if (z < -8.5 && x > 3.19) col *= 0.50 + 0.46 * abs(n.x);
  #endif
  #if KIND == 6
    float lane = min(x, abs(x - 2.42));
    col += led * mix(0.042, 0.072, isLobbyBay) * exp(-lane * 1.35) * smoothstep(4.86, 5.3, y);
  #endif
#endif
outgoingLight = col * (1.0 - 0.38 * clamp(uBayDim, 0.0, 1.0));
#include <opaque_fragment>
`;

export type BayformStageStyle = 'garage_owned' | 'lobby_pitbay';

export interface BayformGarageRoomRig {
  rootGroup: THREE.Group;
  setVisible: (visible: boolean) => void;
  preload: () => void;
  setNightMix: (nightMix: number) => void;
  setStageStyle: (style: BayformStageStyle, sunsetMix?: number) => void;
  setRevealDim: (dim: number) => void;
  isModelLoaded: () => boolean;
  clampCameraInside: (posLocalToShowroom: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export function createBayformGarageRoomRig(
  parentGroup: THREE.Object3D,
  options: {
    isSoftwareGl?: boolean;
    maxAnisotropy?: number;
    onModelLoaded?: () => void;
  } = {}
): BayformGarageRoomRig {
  const isSoftwareGl = Boolean(options.isSoftwareGl);
  const safeAnisotropy = isSoftwareGl
    ? 1
    : Math.max(1, Math.min(8, Number(options.maxAnisotropy) || 4));
  const nightUniform = { value: 0.0 };
  const dimUniform = { value: 0.0 };
  const modeUniform = { value: 0.0 };
  const sunsetUniform = { value: 0.0 };
  let lastNightMix = 0.0;
  let lastLobbyMix = 0.0;
  let disposed = false;
  let modelLoaded = false;
  let modelLoadStarted = false;

  const rootGroup = new THREE.Group();
  rootGroup.name = 'BayformGarageRoomRig';
  rootGroup.visible = false;
  rootGroup.frustumCulled = false;
  parentGroup.add(rootGroup);

  const modelRoot = new THREE.Group();
  modelRoot.name = 'BayformGarageModelRoot';
  modelRoot.scale.setScalar(WORLD_UNITS_PER_METER);
  modelRoot.position.set(0, 0, 0);
  modelRoot.frustumCulled = false;
  rootGroup.add(modelRoot);

  // Subtle interior lights: crisp overhead softbox key pool directly over car + restrained cool bounce
  const interiorHemi = new THREE.HemisphereLight(0xf2f7ff, 0x262c38, 0.85);
  rootGroup.add(interiorHemi);

  const ceilingStripLight = new THREE.PointLight(0xffffff, 0.022, 24 * WORLD_UNITS_PER_METER, 1.5);
  ceilingStripLight.position.set(0, 4.4 * WORLD_UNITS_PER_METER, 0.2 * WORLD_UNITS_PER_METER);
  rootGroup.add(ceilingStripLight);

  const backWindowBounce = new THREE.PointLight(0xdcebff, 0.016, 18 * WORLD_UNITS_PER_METER, 1.6);
  backWindowBounce.position.set(0, 2.4 * WORLD_UNITS_PER_METER, -7.2 * WORLD_UNITS_PER_METER);
  rootGroup.add(backWindowBounce);

  // Focused overhead softbox key light directly above the car bay for crisp dark-car metallic separation in Night mode
  const nightSoftboxSpot = new THREE.SpotLight(0xdce8ff, 0.0, 14 * WORLD_UNITS_PER_METER, Math.PI * 0.28, 0.85, 1.15);
  nightSoftboxSpot.position.set(0.0, 4.55 * WORLD_UNITS_PER_METER, 0.35 * WORLD_UNITS_PER_METER);
  const nightSoftboxTarget = new THREE.Object3D();
  nightSoftboxTarget.position.set(0.0, 0.55 * WORLD_UNITS_PER_METER, 0.0);
  rootGroup.add(nightSoftboxTarget);
  nightSoftboxSpot.target = nightSoftboxTarget;
  nightSoftboxSpot.castShadow = false;
  rootGroup.add(nightSoftboxSpot);

  // Subtle low cool rim/floor bounce so front splitter, lower bumper & side skirts separate cleanly from dark floor
  const nightFloorBounce = new THREE.PointLight(0x88b4ff, 0.0, 12 * WORLD_UNITS_PER_METER, 1.6);
  nightFloorBounce.position.set(0.0, 0.72 * WORLD_UNITS_PER_METER, 4.4 * WORLD_UNITS_PER_METER);
  rootGroup.add(nightFloorBounce);

  const _dayHemiSky = new THREE.Color(0xf2f7ff);
  const _nightHemiSky = new THREE.Color(0x6d90cf);
  const _dayHemiGround = new THREE.Color(0x2a303c);
  const _nightHemiGround = new THREE.Color(0x162033);
  const _dayStripCol = new THREE.Color(0xffffff);
  const _nightStripCol = new THREE.Color(0xc4d8ff);
  const _dayWinCol = new THREE.Color(0xe6f1ff);
  const _nightWinCol = new THREE.Color(0x3a6cc4);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  // Native Three.js ShadowMaterial receiver plane flush over floor_main.
  // Required because the custom studio shader on floor_main overwrites outgoingLight
  // (discarding Three.js's built-in shadow map). ShadowMaterial is 100% WebGL2-safe and
  // renders ONLY the real directional cast shadow silhouette in BOTH Day and Night!
  const floorShadowGeo = new THREE.PlaneGeometry(15.6, 17.6);
  floorShadowGeo.rotateX(-Math.PI / 2);
  const floorShadowMat = new THREE.ShadowMaterial({
    color: 0x000000,
    opacity: 0.48,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const floorShadowMesh = new THREE.Mesh(floorShadowGeo, floorShadowMat);
  floorShadowMesh.name = 'GarageFloorShadowReceiver';
  floorShadowMesh.position.set(0, 0.002 * WORLD_UNITS_PER_METER, 0);
  floorShadowMesh.receiveShadow = true;
  floorShadowMesh.castShadow = false;
  floorShadowMesh.renderOrder = 1;
  floorShadowMesh.frustumCulled = false;
  rootGroup.add(floorShadowMesh);
  ownedGeos.push(floorShadowGeo);
  ownedMats.push(floorShadowMat);

  // Lightweight matte dark architectural 4th wall / shutter panel sealing the open z=+9.0 side of garage_room.glb
  // Verified GLB bounds: floor_main [-8..8, 0, -9..9], wall_back [-8.2..8.2, 0..5.6, -9.2..-9.0], ceiling_frame [-8..8, 4.705..5.8, -9..9]
  const shutterCanvas = document.createElement('canvas');
  shutterCanvas.width = 256;
  shutterCanvas.height = 256;
  const sCtx = shutterCanvas.getContext('2d');
  if (sCtx) {
    const vGrad = sCtx.createLinearGradient(0, 0, 0, 256);
    vGrad.addColorStop(0.0, '#1c222d');
    vGrad.addColorStop(0.55, '#161b25');
    vGrad.addColorStop(1.0, '#10141c');
    sCtx.fillStyle = vGrad;
    sCtx.fillRect(0, 0, 256, 256);
    // Horizontal rolling-shutter slats matching architectural bay tone
    for (let y = 0; y < 256; y += 16) {
      sCtx.fillStyle = 'rgba(255,255,255,0.035)';
      sCtx.fillRect(0, y, 256, 2);
      sCtx.fillStyle = 'rgba(0,0,0,0.22)';
      sCtx.fillRect(0, y + 14, 256, 2);
    }
    // Subtle vertical pilaster bays
    for (const px of [44, 212]) {
      sCtx.fillStyle = 'rgba(10,14,20,0.55)';
      sCtx.fillRect(px - 3, 0, 6, 256);
      sCtx.fillStyle = 'rgba(200,218,242,0.05)';
      sCtx.fillRect(px + 3, 0, 1, 256);
    }
  }
  const shutterTex = new THREE.CanvasTexture(shutterCanvas);
  shutterTex.colorSpace = THREE.SRGBColorSpace;
  shutterTex.wrapS = THREE.ClampToEdgeWrapping;
  shutterTex.wrapT = THREE.ClampToEdgeWrapping;
  ownedTexs.push(shutterTex);

  const rearWallGeo = new THREE.PlaneGeometry(16.4, 5.6);
  rearWallGeo.rotateY(Math.PI); // face inward (-Z)
  rearWallGeo.translate(0, 2.8, 9.0);
  const rearWallMat = new THREE.MeshStandardMaterial({
    name: 'wall_front_shutter_mat',
    map: shutterTex,
    color: new THREE.Color(0xc8d2e2),
    roughness: 0.78,
    metalness: 0.24,
    side: THREE.DoubleSide,
    envMapIntensity: 0.55,
  });
  rearWallMat.customProgramCacheKey = () => 'bayform_room_v5_front_shutter';
  rearWallMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBayNight = nightUniform;
    shader.uniforms.uBayDim = dimUniform;
    shader.uniforms.uBayMode = modeUniform;
    shader.uniforms.uBaySunset = sunsetUniform;
    shader.vertexShader =
      BAYFORM_VERTEX_DECL +
      shader.vertexShader.replace('#include <begin_vertex>', BAYFORM_VERTEX_BODY);
    shader.fragmentShader =
      `#define KIND 2\n` +
      BAYFORM_FRAGMENT_DECL +
      shader.fragmentShader.replace('#include <opaque_fragment>', BAYFORM_FRAGMENT_BODY);
  };
  const rearWallMesh = new THREE.Mesh(rearWallGeo, rearWallMat);
  rearWallMesh.name = 'wall_front_shutter';
  rearWallMesh.castShadow = false;
  rearWallMesh.receiveShadow = false;
  rearWallMesh.frustumCulled = false;
  modelRoot.add(rearWallMesh);
  ownedGeos.push(rearWallGeo);
  ownedMats.push(rearWallMat);

  // Corner & center dark-steel structural pilasters along the 4th wall seam
  const pilasterGeo = new THREE.BoxGeometry(0.32, 5.6, 0.22);
  const pilasterMat = new THREE.MeshStandardMaterial({
    name: 'wall_front_pilaster_mat',
    color: new THREE.Color(0x1f2530),
    roughness: 0.58,
    metalness: 0.62,
  });
  ownedGeos.push(pilasterGeo);
  ownedMats.push(pilasterMat);
  for (const px of [-7.95, -5.25, 5.25, 7.95]) {
    const pil = new THREE.Mesh(pilasterGeo, pilasterMat);
    pil.name = `wall_front_pilaster_${px}`;
    pil.position.set(px, 2.8, 8.92);
    pil.castShadow = false;
    pil.receiveShadow = false;
    pil.frustumCulled = false;
    modelRoot.add(pil);
  }
  const headerGeo = new THREE.BoxGeometry(16.4, 0.88, 0.26);
  const headerBeam = new THREE.Mesh(headerGeo, pilasterMat);
  headerBeam.name = 'wall_front_header_beam';
  headerBeam.position.set(0, 5.16, 8.92);
  headerBeam.castShadow = false;
  headerBeam.receiveShadow = false;
  headerBeam.frustumCulled = false;
  modelRoot.add(headerBeam);
  ownedGeos.push(headerGeo);

  function ensureModelLoaded() {
    if (disposed || modelLoadStarted) return;
    modelLoadStarted = true;
    const loader = getSharedGltfLoader();
    loader.load(
      GARAGE_ROOM_GLB_URL,
      (gltf) => {
        if (disposed || !gltf?.scene) return;
        const room = gltf.scene;
        room.frustumCulled = false;
        let meshCount = 0;
        let floorMesh: THREE.Mesh | null = null;

        room.traverse((obj) => {
          obj.frustumCulled = false;
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const idx =
            ROOM_NODE_KIND_BY_NAME[mesh.name] ??
            ROOM_NODE_KIND_BY_NAME[mesh.parent?.name || ''] ??
            meshCount;
          meshCount++;

          if (idx === 0 || mesh.name === 'floor_main') {
            floorMesh = mesh;
          }
          mesh.receiveShadow = idx === 0 || idx === 1;
          mesh.castShadow = false;
          mesh.frustumCulled = false; // prevent any scaled-submesh culling flash inside room
          if (mesh.geometry) ownedGeos.push(mesh.geometry);

          const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          rawMats.forEach((rawMat, mIdx) => {
            const mat = rawMat as THREE.MeshStandardMaterial;
            if (!mat) return;
            ownedMats.push(mat);
            mat.toneMapped = true;
            // Ensure walls, ceiling & windows render cleanly from inside regardless of winding
            mat.side = idx === 0 || idx === 1 ? THREE.FrontSide : THREE.DoubleSide;
            // Proper mipmaps & anisotropy across all room textures to eliminate ribbed-wall moire/shimmer
            for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.emissiveMap]) {
              if (!tex) continue;
              tex.generateMipmaps = true;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              tex.magFilter = THREE.LinearFilter;
              tex.anisotropy = safeAnisotropy;
              tex.needsUpdate = true;
            }
            if (idx === 0 || idx === 1) {
              mat.roughness = isSoftwareGl ? 0.55 : 0.44;
              if (idx === 1) {
                mat.polygonOffset = true;
                mat.polygonOffsetFactor = -1;
                mat.polygonOffsetUnits = -1;
              }
            } else if (idx === 2 || idx === 3) {
              // Clamp extreme normal ripple & specular sharpness on ribbed dark walls
              mat.roughness = Math.max(mat.roughness ?? 0.68, 0.74);
              if (mat.normalScale) mat.normalScale.set(0.38, 0.38);
            }
            mat.customProgramCacheKey = () => `bayform_room_v5_${idx}_${mIdx}`;
            mat.onBeforeCompile = (shader) => {
              shader.uniforms.uBayNight = nightUniform;
              shader.uniforms.uBayDim = dimUniform;
              shader.uniforms.uBayMode = modeUniform;
              shader.uniforms.uBaySunset = sunsetUniform;
              shader.vertexShader =
                BAYFORM_VERTEX_DECL +
                shader.vertexShader.replace('#include <begin_vertex>', BAYFORM_VERTEX_BODY);
              shader.fragmentShader =
                `#define KIND ${idx}\n` +
                BAYFORM_FRAGMENT_DECL +
                shader.fragmentShader.replace('#include <opaque_fragment>', BAYFORM_FRAGMENT_BODY);
            };
            mat.needsUpdate = true;
          });
        });

        modelRoot.add(room);
        modelRoot.position.y = 0.0;
        rootGroup.updateWorldMatrix(true, true);

        // Snap interior floor_main top surface strictly flush at local Y = 0
        if (floorMesh) {
          const floorBox = new THREE.Box3().setFromObject(floorMesh);
          const rootWorld = new THREE.Vector3();
          rootGroup.getWorldPosition(rootWorld);
          const localFloorTop = floorBox.max.y - rootWorld.y;
          if (Number.isFinite(localFloorTop) && Math.abs(localFloorTop) > 1e-6) {
            modelRoot.position.y -= localFloorTop;
            rootGroup.updateWorldMatrix(true, true);
          }
        }

        const roomBox = new THREE.Box3().setFromObject(modelRoot);
        const roomSize = roomBox.getSize(new THREE.Vector3());
        const roomPos = modelRoot.position;
        console.info(
          `[BayformGarageRoom] Loaded ${GARAGE_ROOM_GLB_URL}: meshes=${meshCount}, ` +
            `scaledSize=(${roomSize.x.toFixed(4)}, ${roomSize.y.toFixed(4)}, ${roomSize.z.toFixed(4)}), ` +
            `minY=${roomBox.min.y.toFixed(5)}, maxY=${roomBox.max.y.toFixed(5)}, ` +
            `localPos=(${roomPos.x.toFixed(5)}, ${roomPos.y.toFixed(5)}, ${roomPos.z.toFixed(5)})`
        );
        modelLoaded = true;
        options.onModelLoaded?.();
      },
      undefined,
      (err) => {
        console.warn('[BayformGarageRoom] Failed to load garage_room.glb:', err);
      }
    );
  }

  // Garage room loads lazily when setVisible(true) is called upon entering GARAGE

  return {
    rootGroup,
    setVisible(visible: boolean) {
      rootGroup.visible = visible;
      modelRoot.visible = visible;
      if (visible) {
        ensureModelLoaded();
      }
    },
    preload() {
      ensureModelLoaded();
    },
    setStageStyle(style: BayformStageStyle, sunsetMix = 0.0) {
      const nextLobby = style === 'lobby_pitbay' ? 1.0 : 0.0;
      const nextSunset = nextLobby > 0.5 ? THREE.MathUtils.clamp(Number(sunsetMix) || 0.0, 0.0, 1.0) : 0.0;
      lastLobbyMix = nextLobby;
      modeUniform.value = nextLobby;
      sunsetUniform.value = nextSunset;
      const dimMult = 1.0 - 0.38 * dimUniform.value;
      const m = lastNightMix;
      const lobbyScale = THREE.MathUtils.lerp(0.68, 1.05, nextLobby);
      floorShadowMat.opacity = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0.56, 0.68, m),
        THREE.MathUtils.lerp(0.46, 0.58, m),
        nextLobby
      );
      interiorHemi.intensity = THREE.MathUtils.lerp(0.85, 0.38, m) * lobbyScale * dimMult;
      ceilingStripLight.intensity = THREE.MathUtils.lerp(0.022, 0.018, m) * lobbyScale * dimMult;
      backWindowBounce.intensity = THREE.MathUtils.lerp(0.016, 0.012, m) * lobbyScale * dimMult;
    },
    setNightMix(mix: number) {
      const m = THREE.MathUtils.clamp(Number(mix) || 0.0, 0.0, 1.0);
      lastNightMix = m;
      nightUniform.value = m;
      const dimMult = 1.0 - 0.38 * dimUniform.value;
      const lobbyScale = THREE.MathUtils.lerp(0.68, 1.05, lastLobbyMix);
      floorShadowMat.opacity = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0.56, 0.68, m),
        THREE.MathUtils.lerp(0.46, 0.58, m),
        lastLobbyMix
      );
      interiorHemi.color.copy(_dayHemiSky).lerp(_nightHemiSky, m);
      interiorHemi.groundColor.copy(_dayHemiGround).lerp(_nightHemiGround, m);
      interiorHemi.intensity = THREE.MathUtils.lerp(0.85, 0.38, m) * lobbyScale * dimMult;
      ceilingStripLight.color.copy(_dayStripCol).lerp(_nightStripCol, m);
      ceilingStripLight.intensity = THREE.MathUtils.lerp(0.022, 0.018, m) * lobbyScale * dimMult;
      backWindowBounce.color.copy(_dayWinCol).lerp(_nightWinCol, m);
      backWindowBounce.intensity = THREE.MathUtils.lerp(0.016, 0.012, m) * lobbyScale * dimMult;
      nightSoftboxSpot.intensity = THREE.MathUtils.lerp(0.0, 0.095, m) * dimMult;
      nightFloorBounce.intensity = THREE.MathUtils.lerp(0.0, 0.016, m) * dimMult;
    },
    setRevealDim(dim: number) {
      const d = THREE.MathUtils.clamp(Number(dim) || 0.0, 0.0, 1.0);
      dimUniform.value = d;
      const dimMult = 1.0 - 0.38 * d;
      const m = lastNightMix;
      const lobbyScale = THREE.MathUtils.lerp(0.68, 1.05, lastLobbyMix);
      floorShadowMat.opacity = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0.56, 0.68, m),
        THREE.MathUtils.lerp(0.46, 0.58, m),
        lastLobbyMix
      );
      interiorHemi.intensity = THREE.MathUtils.lerp(0.85, 0.38, m) * lobbyScale * dimMult;
      ceilingStripLight.intensity = THREE.MathUtils.lerp(0.022, 0.018, m) * lobbyScale * dimMult;
      backWindowBounce.intensity = THREE.MathUtils.lerp(0.016, 0.012, m) * lobbyScale * dimMult;
      nightSoftboxSpot.intensity = THREE.MathUtils.lerp(0.0, 0.095, m) * dimMult;
      nightFloorBounce.intensity = THREE.MathUtils.lerp(0.0, 0.016, m) * dimMult;
    },
    isModelLoaded: () => modelLoaded,
    clampCameraInside(posLocalToShowroom: THREE.Vector3) {
      const b = GARAGE_INTERIOR_BOUNDS_RAW;
      posLocalToShowroom.x = THREE.MathUtils.clamp(
        posLocalToShowroom.x,
        b.minX * WORLD_UNITS_PER_METER,
        b.maxX * WORLD_UNITS_PER_METER
      );
      posLocalToShowroom.y = THREE.MathUtils.clamp(
        posLocalToShowroom.y,
        b.minY * WORLD_UNITS_PER_METER,
        b.maxY * WORLD_UNITS_PER_METER
      );
      posLocalToShowroom.z = THREE.MathUtils.clamp(
        posLocalToShowroom.z,
        b.minZ * WORLD_UNITS_PER_METER,
        b.maxZ * WORLD_UNITS_PER_METER
      );
      return posLocalToShowroom;
    },
    dispose() {
      disposed = true;
      parentGroup.remove(rootGroup);
      ownedGeos.forEach((g) => g.dispose());
      ownedGeos.length = 0;
      ownedMats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose?.();
        std.normalMap?.dispose?.();
        std.roughnessMap?.dispose?.();
        std.emissiveMap?.dispose?.();
        std.dispose?.();
      });
      ownedMats.length = 0;
      ownedTexs.forEach((t) => t.dispose());
      ownedTexs.length = 0;
    },
  };
}
