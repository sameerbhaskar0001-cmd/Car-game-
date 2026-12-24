import * as THREE from 'three';
import {
  drawUnifiedPlateCanvas,
  normalizePlateStyle,
  sanitizeUnifiedPlateText,
  UNIFIED_PLATE_HEIGHT,
  UNIFIED_PLATE_WIDTH,
} from '../rendering/plateRenderer';

const UNDERBODY_COLOR_MAP = {
  none: null,
  electric_cyan: '#22D3EE',
  crimson_pulse: '#F43F5E',
  purple_plasma: '#A855F7',
  emerald_venom: '#10B981',
  solar_gold: '#FACC15',
};

let sharedPlateCanvas = null;
let sharedPlateTexture = null;
let sharedPlateFaceMaterial = null;
let sharedPlateBezelMaterial = null;
let lastRenderedPlateKey = '';

function ensureSharedPlateResources() {
  if (sharedPlateCanvas && sharedPlateTexture && sharedPlateFaceMaterial && sharedPlateBezelMaterial) {
    return;
  }
  sharedPlateCanvas = document.createElement('canvas');
  sharedPlateCanvas.width = UNIFIED_PLATE_WIDTH;
  sharedPlateCanvas.height = UNIFIED_PLATE_HEIGHT;

  sharedPlateTexture = new THREE.CanvasTexture(sharedPlateCanvas);
  sharedPlateTexture.colorSpace = THREE.SRGBColorSpace;
  sharedPlateTexture.anisotropy = 8;
  sharedPlateTexture.minFilter = THREE.LinearMipmapLinearFilter;
  sharedPlateTexture.magFilter = THREE.LinearFilter;

  sharedPlateFaceMaterial = new THREE.MeshStandardMaterial({
    name: 'PlayerRearLicensePlateFace',
    map: sharedPlateTexture,
    emissiveMap: sharedPlateTexture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.34,
    roughness: 0.28,
    metalness: 0.14,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  sharedPlateBezelMaterial = new THREE.MeshStandardMaterial({
    name: 'PlayerRearLicensePlateBezel',
    color: new THREE.Color(0x0b0f17),
    roughness: 0.38,
    metalness: 0.72,
  });

  drawLicensePlateCanvas('SAM', 'classic_white');
}

export function drawLicensePlateCanvas(rawText = 'SAM', styleId = 'classic_white') {
  ensureSharedPlateResources();
  const cleanText = sanitizeUnifiedPlateText(rawText);
  const normStyle = normalizePlateStyle(styleId);

  const cacheKey = `${cleanText}|${normStyle}`;
  if (cacheKey === lastRenderedPlateKey) {
    return sharedPlateTexture;
  }
  lastRenderedPlateKey = cacheKey;

  const ctx = sharedPlateCanvas.getContext('2d');
  if (!ctx) return sharedPlateTexture;

  const meta = drawUnifiedPlateCanvas(
    ctx,
    normStyle,
    cleanText,
    UNIFIED_PLATE_WIDTH,
    UNIFIED_PLATE_HEIGHT,
  );
  sharedPlateFaceMaterial.emissiveIntensity = meta.emissiveIntensity;
  sharedPlateFaceMaterial.roughness = meta.roughness;
  sharedPlateFaceMaterial.metalness = meta.metalness;
  // Both map and emissiveMap are already bound to sharedPlateTexture — only upload pixels (no shader recompile!).
  sharedPlateTexture.needsUpdate = true;
  return sharedPlateTexture;
}

/**
 * Builds a 3D rectangular rear number plate assembly (bezel frame + dynamic Canvas-textured face)
 * oriented to face -Z (rearward behind the car).
 */
export function createRearLicensePlateMesh(plateW = 0.00255, plateH = 0.00080) {
  ensureSharedPlateResources();

  const plateGroup = new THREE.Group();
  plateGroup.name = 'RearLicensePlate3D';

  const bezelDepth = 0.00034;
  const bezelGeo = new THREE.BoxGeometry(plateW * 1.06, plateH * 1.12, bezelDepth);
  // Shift bezel slightly forward (+Z) so it tucks cleanly into the rear bumper fascia without gaps
  bezelGeo.translate(0, 0, bezelDepth * 0.45);
  const bezelMesh = new THREE.Mesh(bezelGeo, sharedPlateBezelMaterial);
  bezelMesh.castShadow = false;
  bezelMesh.receiveShadow = false;
  plateGroup.add(bezelMesh);

  const faceGeo = new THREE.PlaneGeometry(plateW, plateH);
  const faceMesh = new THREE.Mesh(faceGeo, sharedPlateFaceMaterial);
  faceMesh.rotation.y = Math.PI; // face -Z (rearward)
  faceMesh.position.z = -0.00004;
  faceMesh.castShadow = false;
  faceMesh.receiveShadow = false;
  faceMesh.renderOrder = 3;
  plateGroup.add(faceMesh);

  return plateGroup;
}

/**
 * Creates optional ground-projected twin side-skirt underglow rails.
 */
export function createUnderbodyNeonController() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const across = ctx.createLinearGradient(0, 0, 0, canvas.height);
    across.addColorStop(0.0, 'rgba(255,255,255,0)');
    across.addColorStop(0.35, 'rgba(255,255,255,0.42)');
    across.addColorStop(0.5, 'rgba(255,255,255,0.92)');
    across.addColorStop(0.65, 'rgba(255,255,255,0.42)');
    across.addColorStop(1.0, 'rgba(255,255,255,0)');
    const along = ctx.createLinearGradient(0, 0, canvas.width, 0);
    along.addColorStop(0.0, 'rgba(255,255,255,0)');
    along.addColorStop(0.12, 'rgba(255,255,255,1)');
    along.addColorStop(0.88, 'rgba(255,255,255,1)');
    along.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = along;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const neonTex = new THREE.CanvasTexture(canvas);
  const neonMat = new THREE.MeshBasicMaterial({
    name: 'UnderbodyNeonGlowMat',
    map: neonTex,
    color: new THREE.Color('#22D3EE'),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const railGeometry = new THREE.PlaneGeometry(0.00072, 0.0152);
  const neonMesh = new THREE.Group();
  neonMesh.name = 'UnderbodyNeonSideRails';
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeometry, neonMat);
    rail.name = side < 0 ? 'UnderbodyNeonLeftRail' : 'UnderbodyNeonRightRail';
    rail.rotation.x = -Math.PI / 2;
    rail.position.set(side * 0.0039, 0, -0.0001);
    rail.renderOrder = 2;
    rail.castShadow = false;
    rail.receiveShadow = false;
    neonMesh.add(rail);
  }
  neonMesh.position.set(0, 0.00018, -0.0001);
  neonMesh.visible = false;

  let currentUnderbodyId = 'none';
  let isEnabled = false;

  function setUnderbodyNeonId(underbodyId = 'none') {
    currentUnderbodyId = underbodyId || 'none';
    const hex = UNDERBODY_COLOR_MAP[currentUnderbodyId] || null;
    if (!hex) {
      isEnabled = false;
      neonMesh.visible = false;
      return;
    }
    isEnabled = true;
    neonMat.color.set(hex);
    neonMat.needsUpdate = true;
  }

  function updateUnderbodyPulse({
    tSec = 0,
    isBoosting = false,
    isShockwave = false,
    isShowroom = false,
    cockpitRoadOnly = false,
    hasAnyCarModel = true,
    hopHeight = 0,
    kScale = 0.56,
    driftYaw = 0,
  } = {}) {
    if (!isEnabled || cockpitRoadOnly || !hasAnyCarModel) {
      neonMesh.visible = false;
      return;
    }
    neonMesh.visible = true;
    neonMesh.position.y = isShowroom
      ? 0.00018
      : 0.00019 - Math.max(0.0, hopHeight) / Math.max(0.2, kScale);
    neonMesh.rotation.z = isShowroom ? 0 : -driftYaw;

    const airAttenuation = isShowroom ? 1.0 : Math.max(0.0, 1.0 - hopHeight * 135.0);
    if (isBoosting || isShockwave) {
      // Energetic rapid neon pulse during Nitro / Shockwave
      const pulse = 0.5 + 0.5 * Math.sin(tSec * (isShockwave ? 26.0 : 18.0));
      neonMat.opacity = (0.76 + 0.22 * pulse) * airAttenuation;
      const s = 1.02 + 0.07 * pulse;
      neonMesh.scale.set(s, s, 1.0);
    } else {
      // Smooth ambient breathing glow in Showroom and normal driving
      const breathe = 0.5 + 0.5 * Math.sin(tSec * 3.4);
      const baseOp = isShowroom ? 0.54 + 0.12 * breathe : 0.66 + 0.12 * breathe;
      neonMat.opacity = baseOp * airAttenuation;
      const s = 0.99 + 0.03 * breathe;
      neonMesh.scale.set(s, s, 1.0);
    }
  }

  return {
    neonMesh,
    setUnderbodyNeonId,
    updateUnderbodyPulse,
    isEnabled: () => isEnabled,
  };
}
