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
varying vec3 vRoomPos;
varying vec3 vRoomWorldPos;
`;

const BAYFORM_FRAGMENT_BODY = `
vec3 p = vRoomPos;
vec3 eye = normalize(cameraPosition - vRoomWorldPos);
vec3 n = normalize(inverseTransformDirection(normal, viewMatrix));
float x = abs(p.x), y = p.y, z = p.z;
float edge = min(min(8.0 - x, z + 9.0), 9.0 - z);
float ao = mix(0.28, 0.24, uBayNight) + mix(0.72, 0.76, uBayNight) * smoothstep(0.0, mix(0.85, 1.55, uBayNight), edge + 0.03);
float daylight = exp(-0.25 * max(0.0, p.x + 7.8) - 0.35 * max(0.0, abs(z) - 5.0))
               + exp(-0.25 * max(0.0, z + 8.7) - 0.38 * max(0.0, x - 3.0));
// Day stays crisp bright daylight; Night shifts to refined deep-slate studio blue (never crushed black or neon blue)
vec3 sky = mix(vec3(0.84, 0.91, 1.0), vec3(0.11, 0.21, 0.42), uBayNight);
vec3 led = mix(vec3(0.98, 0.99, 1.0), vec3(0.68, 0.80, 0.98), uBayNight);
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
  float reflection = exp(-strip * strip * 1.9) * (1.0 - smoothstep(4.0, 10.0, abs(up.z)));
  // Focused overhead softbox key pool centered over the car bay in Night mode
  float softboxPool = exp(-0.035 * x * x - 0.025 * z * z);
  float nightKeyPool = exp(-0.078 * x * x - 0.052 * z * z);
  float light = mix(softboxPool, nightKeyPool, uBayNight);
  vec3 floorBase = max(col, mix(vec3(0.026, 0.029, 0.036), vec3(0.034, 0.040, 0.052), uBayNight));
  float reflScale = max(diffuseColor.r, 0.06) * mix(6.8, 5.0, uBayNight);
  float ledReflStrength = mix(0.24, 0.17, uBayNight);
  float winReflStrength = mix(0.44, 0.22, uBayNight);
  float baseFloorAmb = mix(0.22, 0.125, uBayNight);
  float poolFloorGain = mix(0.80, 0.96, uBayNight);
  float skyFloorGain = mix(0.46, 0.19, uBayNight);
  col = floorBase * (led * (baseFloorAmb + poolFloorGain * light) * ao + sky * daylight * skyFloorGain)
      + (sky * win * winReflStrength + led * reflection * ledReflStrength) * reflScale;
  #if KIND == 1
    // Keep white painted bay rectangle crisp & legible in both Day and Night
    col = mix(col, max(col, vec3(0.26, 0.31, 0.40) * ao * (0.60 + 0.65 * light)), 0.48 * uBayNight);
  #endif
  col *= clamp(0.98 + rough * 1.4, 0.86, 1.14);
#elif KIND == 5
  vec3 winBase = max(totalEmissiveRadiance, diffuseColor.rgb);
  // Soft vertical + radial cool-blue gradient glow on BOTH back & side frosted windows
  float isSideWin = step(0.55, abs(n.x));
  float winU = mix(clamp((p.x + 3.16) / 6.32, 0.0, 1.0), clamp((p.z + 5.60) / 11.20, 0.0, 1.0), isSideWin);
  float winV = clamp((p.y - 0.31) / 4.43, 0.0, 1.0);
  float radDist = length(vec2((winU - 0.5) * 1.65, (winV - 0.46) * 1.45));
  float radialGlow = exp(-radDist * radDist * 2.15);
  float vertFade = 0.28 + 0.72 * smoothstep(0.0, 0.78, winV);
  float cornerVignette = smoothstep(0.0, 0.22, winU) * smoothstep(1.0, 0.78, winU);
  vec3 dayWin = winBase * vec3(1.56, 1.60, 1.66) + sky * 0.38;
  vec3 nightWinOuter = vec3(0.032, 0.062, 0.132);
  vec3 nightWinCenter = vec3(0.18, 0.39, 0.74);
  vec3 nightWinCore = mix(nightWinOuter, nightWinCenter, radialGlow) * vertFade * (0.62 + 0.38 * cornerVignette);
  // Slight dim on side windows so the dead-center back frosted bay remains the moody focal anchor
  nightWinCore *= mix(1.0, 0.64, isSideWin);
  // Soft horizontal mullion-band falloff so window reads as atmospheric frosted glass, never a flat slab
  float frostBand = (winV - 0.52) * 2.8;
  float frostHorizon = 0.74 + 0.26 * exp(-(frostBand * frostBand));
  vec3 nightWin = mix(winBase * vec3(0.055, 0.10, 0.22), nightWinCore * frostHorizon * 1.24, 0.88);
  col = mix(dayWin, nightWin, uBayNight);
#elif KIND == 7
  col = led * mix(3.2, 1.85, uBayNight);
#else
  float occ = mix(0.36, 0.30, uBayNight) + mix(0.64, 0.70, uBayNight) * smoothstep(0.0, mix(0.85, 1.35, uBayNight), min(y, 5.65 - y));
  float washDy = max(0.0, 4.84 - y);
  float wash = exp(-1.25 * (washDy * washDy) - 0.35 * abs(mod(z, 3.0) - 1.5));
  // Softened rib shading to reduce high-frequency shimmer/moire on dark ribbed walls
  float rib = mix(0.72, 1.0, max(0.0, dot(n, normalize(vec3(-p.x, 2.7 - y, -p.z)))));
  vec3 spec = vec3(0.0);
  float specPow = mix(14.0, 10.0, uBayNight);
  float specGain = mix(0.08, 0.055, uBayNight);
  for (int i = -1; i <= 1; i++) {
    vec3 l = normalize(vec3(float(i) * 2.42, 4.7, clamp(z, -6.0, 6.0)) - p);
    spec += led * pow(max(1e-4, dot(normalize(eye + l), n)), specPow) * specGain;
  }
  // Lift crushed black corners gently with subtle cool-slate wall bounce in Night mode
  vec3 wallBase = max(col, mix(vec3(0.028, 0.031, 0.038), vec3(0.042, 0.049, 0.064), uBayNight));
  float wallAmb = mix(0.46, 0.175, uBayNight);
  float wallWash = mix(2.15, 0.78, uBayNight);
  float wallSkyBounce = mix(daylight * daylight * 1.45 + 0.52, daylight * daylight * 0.48 + 0.14, uBayNight);
  float cornerShadow = mix(1.0, 0.58 + 0.42 * smoothstep(0.0, 3.4, edge), uBayNight);
  col = wallBase * (led * (wallAmb + wash * wallWash) + sky * wallSkyBounce) * occ * rib * cornerShadow + spec * cornerShadow;
  #if KIND == 4
    col += sky * daylight * mix(1.0, 0.36, uBayNight) * (0.012 + 0.16 * abs(n.x) * step(z, -8.0) + 0.11 * abs(n.z) * step(p.x, -7.0)) * occ;
    if (z < -8.5 && x > 3.19) col *= 0.56 + 0.44 * abs(n.x);
  #endif
  #if KIND == 6
    float lane = min(x, abs(x - 2.42));
    col += led * mix(0.068, 0.052, uBayNight) * exp(-lane * 1.35) * smoothstep(4.86, 5.3, y);
  #endif
#endif
outgoingLight = col * (1.0 - 0.38 * clamp(uBayDim, 0.0, 1.0));
#include <opaque_fragment>
`;

export interface BayformGarageRoomRig {
  rootGroup: THREE.Group;
  setVisible: (visible: boolean) => void;
  preload: () => void;
  setNightMix: (nightMix: number) => void;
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
  let lastNightMix = 0.0;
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
  const ownedMats: THREE.MeshStandardMaterial[] = [];
  const ownedTexs: THREE.Texture[] = [];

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
  rearWallMat.customProgramCacheKey = () => 'bayform_room_v4_front_shutter';
  rearWallMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBayNight = nightUniform;
    shader.uniforms.uBayDim = dimUniform;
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
            mat.customProgramCacheKey = () => `bayform_room_v4_${idx}_${mIdx}`;
            mat.onBeforeCompile = (shader) => {
              shader.uniforms.uBayNight = nightUniform;
              shader.uniforms.uBayDim = dimUniform;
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
    setNightMix(mix: number) {
      const m = THREE.MathUtils.clamp(Number(mix) || 0.0, 0.0, 1.0);
      lastNightMix = m;
      nightUniform.value = m;
      const dimMult = 1.0 - 0.38 * dimUniform.value;
      interiorHemi.color.copy(_dayHemiSky).lerp(_nightHemiSky, m);
      interiorHemi.groundColor.copy(_dayHemiGround).lerp(_nightHemiGround, m);
      interiorHemi.intensity = THREE.MathUtils.lerp(0.85, 0.54, m) * dimMult;
      ceilingStripLight.color.copy(_dayStripCol).lerp(_nightStripCol, m);
      ceilingStripLight.intensity = THREE.MathUtils.lerp(0.022, 0.015, m) * dimMult;
      backWindowBounce.color.copy(_dayWinCol).lerp(_nightWinCol, m);
      backWindowBounce.intensity = THREE.MathUtils.lerp(0.016, 0.011, m) * dimMult;
      nightSoftboxSpot.intensity = THREE.MathUtils.lerp(0.0, 0.072, m) * dimMult;
      nightFloorBounce.intensity = THREE.MathUtils.lerp(0.0, 0.018, m) * dimMult;
    },
    setRevealDim(dim: number) {
      const d = THREE.MathUtils.clamp(Number(dim) || 0.0, 0.0, 1.0);
      dimUniform.value = d;
      const dimMult = 1.0 - 0.38 * d;
      const m = lastNightMix;
      interiorHemi.intensity = THREE.MathUtils.lerp(0.85, 0.54, m) * dimMult;
      ceilingStripLight.intensity = THREE.MathUtils.lerp(0.022, 0.015, m) * dimMult;
      backWindowBounce.intensity = THREE.MathUtils.lerp(0.016, 0.011, m) * dimMult;
      nightSoftboxSpot.intensity = THREE.MathUtils.lerp(0.0, 0.072, m) * dimMult;
      nightFloorBounce.intensity = THREE.MathUtils.lerp(0.0, 0.018, m) * dimMult;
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
        m.map?.dispose?.();
        m.normalMap?.dispose?.();
        m.roughnessMap?.dispose?.();
        m.emissiveMap?.dispose?.();
        m.dispose?.();
      });
      ownedMats.length = 0;
      ownedTexs.forEach((t) => t.dispose());
      ownedTexs.length = 0;
    },
  };
}
