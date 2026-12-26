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

let sharedUnderglowCanvas = null;
let sharedUnderglowTexture = null;

function getSharedUnderglowTexture() {
  if (sharedUnderglowTexture) return sharedUnderglowTexture;
  sharedUnderglowCanvas = document.createElement('canvas');
  sharedUnderglowCanvas.width = 256;
  sharedUnderglowCanvas.height = 512;
  const ctx = sharedUnderglowCanvas.getContext('2d');
  if (ctx) {
    const w = sharedUnderglowCanvas.width;
    const h = sharedUnderglowCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // 100% WebView-safe pure layered radial/elliptical gradients (ZERO ctx.filter blur bugs!)
    const cx = w * 0.5;
    const cy = h * 0.5;

    const drawSoftEllipse = (ox, oy, rx, ry, innerAlpha, midAlpha, edgeStop = 1.0) => {
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      ctx.scale(1.0, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      grad.addColorStop(0.0, `rgba(255,255,255,${innerAlpha})`);
      grad.addColorStop(0.42, `rgba(255,255,255,${midAlpha})`);
      grad.addColorStop(0.76 * edgeStop, `rgba(255,255,255,${(midAlpha * 0.25).toFixed(3)})`);
      grad.addColorStop(edgeStop, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Subtle soft ambient outer wash tucked close to the sill perimeter
    drawSoftEllipse(0, 0, w * 0.44, h * 0.45, 0.36, 0.24, 1.0);
    // Crisp side-skirt LED neon bars (left & right sills)
    drawSoftEllipse(-w * 0.24, 0, w * 0.16, h * 0.34, 0.72, 0.34, 1.0);
    drawSoftEllipse(w * 0.24, 0, w * 0.16, h * 0.34, 0.72, 0.34, 1.0);
    // Subtle front & rear bumper valance spill
    drawSoftEllipse(0, -h * 0.28, w * 0.26, h * 0.12, 0.44, 0.20, 1.0);
    drawSoftEllipse(0, h * 0.28, w * 0.26, h * 0.12, 0.44, 0.20, 1.0);

    // Strict radial fade-to-zero mask guarantees zero visible rectangular quad border on any floor
    const edgeMask = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.12, cx, cy, Math.max(w, h) * 0.49);
    edgeMask.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    edgeMask.addColorStop(0.68, 'rgba(255,255,255,0.88)');
    edgeMask.addColorStop(0.90, 'rgba(255,255,255,0.12)');
    edgeMask.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = edgeMask;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  sharedUnderglowTexture = new THREE.CanvasTexture(sharedUnderglowCanvas);
  sharedUnderglowTexture.colorSpace = THREE.SRGBColorSpace;
  sharedUnderglowTexture.minFilter = THREE.LinearMipmapLinearFilter;
  sharedUnderglowTexture.magFilter = THREE.LinearFilter;
  return sharedUnderglowTexture;
}

/**
 * Single lightweight cached radial/elliptical additive underbody glow ground quad.
 * Zero dynamic PointLights, zero shader recompiles on color changes, strictly excluded
 * from body paint overrides and layered BELOW dark tyre contact shadow quads.
 */
export function createUnderbodyNeonController() {
  const neonTex = getSharedUnderglowTexture();
  const neonMat = new THREE.MeshBasicMaterial({
    name: 'UnderbodyNeonGroundGlowMat',
    map: neonTex,
    color: new THREE.Color('#22D3EE'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  neonMat.userData.carZone = 'ignore';
  neonMat.userData.isUnderbodyGlow = true;

  // Unit quad rotated flat on XZ plane; scaled directly to each car's cached Box3 footprint
  const quadGeo = new THREE.PlaneGeometry(1.0, 1.0);
  quadGeo.rotateX(-Math.PI / 2);

  const neonQuad = new THREE.Mesh(quadGeo, neonMat);
  neonQuad.name = 'UnderbodyNeonGroundGlow';
  neonQuad.userData.carZone = 'ignore';
  neonQuad.userData.isUnderbodyGlow = true;
  neonQuad.renderOrder = 0; // Strictly BELOW ChassisContactAO (renderOrder 2) and WheelContactShadow (3)
  neonQuad.castShadow = false;
  neonQuad.receiveShadow = false;
  neonQuad.position.set(0, 0.00009, 0);
  neonQuad.scale.set(0.0118, 1.0, 0.0238);
  neonQuad.visible = false;

  const neonMesh = new THREE.Group();
  neonMesh.name = 'UnderbodyNeonGroundRig';
  neonMesh.userData.carZone = 'ignore';
  neonMesh.userData.isUnderbodyGlow = true;
  neonMesh.add(neonQuad);
  neonMesh.visible = false;

  let currentUnderbodyId = 'none';
  let isEnabled = false;
  let currentNightMix = 0.0; // 0 = Day, 0.35 = Sunset, 1 = Night
  let baseFootprintW = 0.0118;
  let baseFootprintL = 0.0238;

  function setCarFootprint(width = 0.0094, length = 0.0212) {
    const w = Number(width);
    const l = Number(length);
    if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return;
    baseFootprintW = Math.max(0.010, w * 1.24);
    baseFootprintL = Math.max(0.018, l * 1.12);
    neonQuad.scale.set(baseFootprintW, 1.0, baseFootprintL);
  }

  function setNightMix(mix = 0.0) {
    const m = Number(mix);
    currentNightMix = Number.isFinite(m) ? Math.max(0.0, Math.min(1.0, m)) : 0.0;
  }

  function setUnderbodyNeonId(underbodyId = 'none') {
    currentUnderbodyId = underbodyId || 'none';
    const hex = UNDERBODY_COLOR_MAP[currentUnderbodyId] || null;
    if (!hex) {
      isEnabled = false;
      neonQuad.visible = false;
      neonMesh.visible = false;
      neonMat.opacity = 0.0;
      return;
    }
    isEnabled = true;
    // Update color uniform directly — ZERO material.needsUpdate / shader recompile!
    neonMat.color.set(hex);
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
    nightMix,
  } = {}) {
    if (nightMix !== undefined) {
      setNightMix(nightMix);
    }
    if (!isEnabled || cockpitRoadOnly || !hasAnyCarModel) {
      neonQuad.visible = false;
      neonMesh.visible = false;
      return;
    }
    neonQuad.visible = true;
    neonMesh.visible = true;
    neonMesh.position.y = isShowroom
      ? 0.00009
      : 0.00009 - Math.max(0.0, hopHeight) / Math.max(0.2, kScale);
    neonMesh.rotation.y = isShowroom ? 0 : -driftYaw;

    const airAttenuation = isShowroom ? 1.0 : Math.max(0.0, 1.0 - hopHeight * 135.0);
    // Crisp lighting calibration: tasteful edge halo in Day (0.24), balanced Sunset (0.50), vivid Night (0.86)
    const modeBaseOpacity = isShowroom
      ? 0.24 + 0.62 * currentNightMix
      : 0.34 + 0.52 * currentNightMix;

    if (isBoosting || isShockwave) {
      const pulse = 0.5 + 0.5 * Math.sin(tSec * (isShockwave ? 26.0 : 18.0));
      neonMat.opacity = Math.min(1.0, (modeBaseOpacity + 0.14 * pulse) * airAttenuation);
      const s = 1.01 + 0.04 * pulse;
      neonQuad.scale.set(baseFootprintW * s, 1.0, baseFootprintL * s);
    } else {
      const breathe = 0.5 + 0.5 * Math.sin(tSec * 2.8);
      neonMat.opacity = Math.min(1.0, (modeBaseOpacity + 0.05 * breathe) * airAttenuation);
      const s = 0.995 + 0.015 * breathe;
      neonQuad.scale.set(baseFootprintW * s, 1.0, baseFootprintL * s);
    }
  }

  return {
    neonMesh,
    setCarFootprint,
    setNightMix,
    setUnderbodyNeonId,
    updateUnderbodyPulse,
    isEnabled: () => isEnabled,
  };
}
