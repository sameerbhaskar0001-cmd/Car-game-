import * as THREE from 'three';

/**
 * Showroom & Garage Studio Environment — adapted from LibreCorsa (`showroom-garage.ts`).
 *
 * Calibrated for Chase Master Phase 1 Visual Polish:
 *  - Broad, soft twin overhead rectangular studio softbox strips (offset left/right so ZERO
 *    vertical white oval `|` hotspot appears on the showroom floor)
 *  - Satin-matte dark architectural studio floor sheen instead of harsh mirror glare
 *  - Balanced exposure (`0.92`) & environment intensity (`0.76`) so bright white/silver Supercars
 *    like Viper GTS retain crisp body panel lines without blowing out
 */

export const SHOWROOM_HALL_EXPOSURE = 0.92;
export const SHOWROOM_ENV_INTENSITY = 0.76;

export interface ShowroomStudioRig {
  studioEnvTexture: THREE.Texture | null;
  rootGroup: THREE.Group;
  rimLight: THREE.DirectionalLight;
  accentLight: THREE.DirectionalLight;
  setVisible: (visible: boolean) => void;
  setQuality: (tier: 'low' | 'medium' | 'high' | string) => void;
  update: (timeSec: number) => void;
  dispose: () => void;
}

/**
 * Builds a clean automotive studio PMREM environment map with broad, soft diffused
 * rectangular softbox panels — eliminating pinpoint hotspots and the vertical white floor oval.
 */
export function buildShowroomStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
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
  // Wider PMREM sigma (0.052) guarantees smooth automotive reflections with zero harsh hotspots
  const rt = pmrem.fromScene(studio, 0.052);
  pmrem.dispose();

  boxGeo.dispose();
  for (let i = 0; i < mats.length; i++) mats[i].dispose();

  return rt.texture;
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
 * Mounts the calibrated Showroom Studio lighting & satin floor rig onto `parentGroup`.
 */
export function createShowroomStudioRig(
  renderer: THREE.WebGLRenderer,
  parentGroup: THREE.Object3D
): ShowroomStudioRig {
  const studioEnvTexture = buildShowroomStudioEnv(renderer);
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

  // 3. Broad, soft twin overhead rectangular studio softbox strips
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

  // 4. Sculpting studio rim & warm accent directional lights (gentle so white cars stay crisp)
  const rimLight = new THREE.DirectionalLight(0xcfe0ff, 0.64);
  rimLight.position.set(0.052, 0.042, -0.056);
  rimLight.target.position.set(0, 0.003, 0);
  rootGroup.add(rimLight);
  rootGroup.add(rimLight.target);

  const accentLight = new THREE.DirectionalLight(0xfff1e2, 0.36);
  accentLight.position.set(-0.058, 0.030, 0.042);
  accentLight.target.position.set(0, 0.003, 0);
  rootGroup.add(accentLight);
  rootGroup.add(accentLight.target);

  parentGroup.add(rootGroup);

  let currentQuality: 'low' | 'medium' | 'high' = 'medium';

  return {
    studioEnvTexture,
    rootGroup,
    rimLight,
    accentLight,
    setVisible(visible: boolean) {
      rootGroup.visible = visible;
      rimLight.visible = visible;
      accentLight.visible = visible && currentQuality !== 'low';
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
    update(timeSec: number) {
      if (!rootGroup.visible) return;
      const breath = 0.96 + Math.sin(timeSec * 0.65) * 0.04;
      floorHaloMat.opacity = 0.28 * breath;
    },
    dispose() {
      parentGroup.remove(rootGroup);
      studioEnvTexture.dispose();
      for (let i = 0; i < disposablesGeo.length; i++) disposablesGeo[i].dispose();
      for (let i = 0; i < disposablesMat.length; i++) disposablesMat[i].dispose();
      for (let i = 0; i < disposablesTex.length; i++) disposablesTex[i].dispose();
    },
  };
}
