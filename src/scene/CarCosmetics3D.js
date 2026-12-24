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

    // Draw a smooth rounded-rectangle neon pool directly underneath the chassis perimeter
    const cx = w * 0.5;
    const cy = h * 0.5;
    const outerRx = w * 0.46;
    const outerRy = h * 0.47;

    // 1. Wide soft outer halo (elliptical falloff)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.0, outerRy / outerRx);
    const outerGrad = ctx.createRadialGradient(0, 0, outerRx * 0.16, 0, 0, outerRx);
    outerGrad.addColorStop(0.0, 'rgba(255,255,255,0.42)');
    outerGrad.addColorStop(0.45, 'rgba(255,255,255,0.68)');
    outerGrad.addColorStop(0.68, 'rgba(255,255,255,0.46)');
    outerGrad.addColorStop(0.86, 'rgba(255,255,255,0.14)');
    outerGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, outerRx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Crisp rounded-rect sill ring so the glow wraps naturally around the sides/front/rear bumpers
    const rectX = w * 0.17;
    const rectY = h * 0.14;
    const rectW = w * 0.66;
    const rectH = h * 0.72;
    const r = Math.min(rectW, rectH) * 0.24;
    const traceRoundedRect = (pad) => {
      const x = rectX - pad;
      const y = rectY - pad;
      const rw = rectW + pad * 2;
      const rh = rectH + pad * 2;
      const rr = Math.min(r + pad * 0.5, rw * 0.45, rh * 0.45);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.lineTo(x + rw - rr, y);
      ctx.quadraticCurveTo(x + rw, y, x + rw, y + rr);
      ctx.lineTo(x + rw, y + rh - rr);
      ctx.quadraticCurveTo(x + rw, y + rh, x + rw - rr, y + rh);
      ctx.lineTo(x + rr, y + rh);
      ctx.quadraticCurveTo(x, y + rh, x, y + rh - rr);
      ctx.lineTo(x, y + rr);
      ctx.quadraticCurveTo(x, y, x + rr, y);
      ctx.closePath();
    };

    ctx.save();
    ctx.filter = 'blur(16px)';
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 24;
    traceRoundedRect(0);
    ctx.stroke();
    ctx.filter = 'blur(6px)';
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 10;
    traceRoundedRect(2);
    ctx.stroke();
    ctx.restore();

    // Soften outermost edges cleanly to zero so quad border can NEVER show
    const edgeMask = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.14, cx, cy, Math.max(w, h) * 0.5);
    edgeMask.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    edgeMask.addColorStop(0.76, 'rgba(255,255,255,0.92)');
    edgeMask.addColorStop(0.95, 'rgba(255,255,255,0.16)');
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
 * Single lightweight cached radial/rounded-rect additive underbody glow ground quad.
 * Zero dynamic PointLights, zero shader recompiles on color changes, strictly excluded
 * from body paint overrides and separate from tyre contact shadow quads.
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
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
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
  neonQuad.renderOrder = 2; // Above base contact shadow AO (0-1), below wheels/body/headlight pools
  neonQuad.castShadow = false;
  neonQuad.receiveShadow = false;
  neonQuad.position.set(0, 0.00016, 0);
  neonQuad.scale.set(0.0148, 1.0, 0.0280);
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
  let baseFootprintW = 0.0148;
  let baseFootprintL = 0.0280;

  function setCarFootprint(width = 0.0094, length = 0.0212) {
    const w = Number(width);
    const l = Number(length);
    if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return;
    baseFootprintW = Math.max(0.010, w * 1.56);
    baseFootprintL = Math.max(0.018, l * 1.32);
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
      ? 0.00016
      : 0.00017 - Math.max(0.0, hopHeight) / Math.max(0.2, kScale);
    neonMesh.rotation.y = isShowroom ? 0 : -driftYaw;

    const airAttenuation = isShowroom ? 1.0 : Math.max(0.0, 1.0 - hopHeight * 135.0);
    // Smooth lighting calibration: subtle-but-visible preview in Day (0.40), moderate in Sunset (0.58), vivid in Night (0.88)
    const modeBaseOpacity = isShowroom
      ? 0.40 + 0.48 * currentNightMix
      : 0.52 + 0.36 * currentNightMix;

    if (isBoosting || isShockwave) {
      const pulse = 0.5 + 0.5 * Math.sin(tSec * (isShockwave ? 26.0 : 18.0));
      neonMat.opacity = Math.min(1.0, (modeBaseOpacity + 0.16 * pulse) * airAttenuation);
      const s = 1.02 + 0.06 * pulse;
      neonQuad.scale.set(baseFootprintW * s, 1.0, baseFootprintL * s);
    } else {
      const breathe = 0.5 + 0.5 * Math.sin(tSec * 2.8);
      neonMat.opacity = Math.min(1.0, (modeBaseOpacity + 0.09 * breathe) * airAttenuation);
      const s = 0.99 + 0.025 * breathe;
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
