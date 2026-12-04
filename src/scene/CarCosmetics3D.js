import * as THREE from 'three';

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
  sharedPlateCanvas.width = 512;
  sharedPlateCanvas.height = 160;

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
    emissiveIntensity: 0.58,
    roughness: 0.22,
    metalness: 0.25,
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

  drawLicensePlateCanvas('RACER', 'classic_white');
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function drawLicensePlateCanvas(rawText = 'RACER', styleId = 'classic_white') {
  ensureSharedPlateResources();
  const cleanText = String(rawText || 'RACER')
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .trim()
    .slice(0, 8) || 'RACER';
  const normStyle =
    styleId === 'carbon_fiber' || styleId === 'neon_cyan' || styleId === 'gold_vip'
      ? styleId
      : 'classic_white';

  const cacheKey = `${cleanText}|${normStyle}`;
  if (cacheKey === lastRenderedPlateKey) {
    return sharedPlateTexture;
  }
  lastRenderedPlateKey = cacheKey;

  const canvas = sharedPlateCanvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sharedPlateTexture;

  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  if (normStyle === 'carbon_fiber') {
    // Dark woven carbon texture with crisp white characters and red trim
    ctx.fillStyle = '#0e1218';
    ctx.fillRect(0, 0, W, H);

    // Diagonal carbon weave tiles
    const tile = 12;
    for (let y = -tile; y < H + tile; y += tile) {
      for (let x = -tile; x < W + tile; x += tile) {
        const isEven = ((x / tile + y / tile) & 1) === 0;
        ctx.fillStyle = isEven ? '#181e29' : '#0f131b';
        ctx.fillRect(x, y, tile - 1, tile - 1);
        ctx.fillStyle = isEven ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.28)';
        ctx.fillRect(x, y, tile - 1, 3);
      }
    }

    // Left motorsport tag band
    ctx.fillStyle = '#1f2633';
    ctx.fillRect(0, 0, 68, H);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(66, 0, 4, H);

    // Red outer trim border
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#ef4444';
    drawRoundedRect(ctx, 5, 5, W - 10, H - 10, 14);
    ctx.stroke();

    // Left badge text
    ctx.fillStyle = '#f87171';
    ctx.font = '900 20px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', 34, H * 0.36);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '800 18px "Orbitron", sans-serif';
    ctx.fillText('CM', 34, H * 0.66);

    // Bolts
    for (const [bx, by] of [
      [92, 22],
      [W - 24, 22],
    ]) {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp white stamped characters
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 68px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanText, 68 + (W - 68) * 0.5, H * 0.48);
    ctx.restore();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 15px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', 68 + (W - 68) * 0.5, H - 20);

    sharedPlateFaceMaterial.emissiveIntensity = 0.55;
    sharedPlateFaceMaterial.roughness = 0.32;
    sharedPlateFaceMaterial.metalness = 0.38;
  } else if (normStyle === 'neon_cyan') {
    // Matte obsidian plate with glowing cyan border and cyan-white characters
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0.0, '#071724');
    bgGrad.addColorStop(0.5, '#040d16');
    bgGrad.addColorStop(1.0, '#02070d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Left cyan-tinted strip
    ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.fillRect(0, 0, 68, H);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(66, 0, 3, H);

    // Glowing cyan border
    ctx.save();
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 16;
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#22d3ee';
    drawRoundedRect(ctx, 6, 6, W - 12, H - 12, 14);
    ctx.stroke();
    ctx.restore();

    // Left badge text
    ctx.fillStyle = '#22d3ee';
    ctx.font = '900 20px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', 34, H * 0.36);
    ctx.fillStyle = '#a5f3fc';
    ctx.font = '800 18px "Orbitron", sans-serif';
    ctx.fillText('CM', 34, H * 0.66);

    // Glowing cyan-white characters
    ctx.save();
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ecfeff';
    ctx.font = '900 68px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanText, 68 + (W - 68) * 0.5, H * 0.48);
    ctx.restore();

    ctx.fillStyle = '#67e8f9';
    ctx.font = '700 15px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', 68 + (W - 68) * 0.5, H - 20);

    sharedPlateFaceMaterial.emissiveIntensity = 0.92;
    sharedPlateFaceMaterial.roughness = 0.24;
    sharedPlateFaceMaterial.metalness = 0.22;
  } else if (normStyle === 'gold_vip') {
    // Brushed metallic gold plate with deep black engraved characters
    const goldGrad = ctx.createLinearGradient(0, 0, W, H);
    goldGrad.addColorStop(0.0, '#fef08a');
    goldGrad.addColorStop(0.32, '#facc15');
    goldGrad.addColorStop(0.68, '#eab308');
    goldGrad.addColorStop(1.0, '#a16207');
    ctx.fillStyle = goldGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle horizontal brushed-metal sheen lines
    for (let y = 0; y < H; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, y, W, 1);
    }

    // Left VIP obsidian strip
    ctx.fillStyle = '#1c1404';
    ctx.fillRect(0, 0, 68, H);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(66, 0, 3, H);

    // Specular gold border
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#fef08a';
    drawRoundedRect(ctx, 5, 5, W - 10, H - 10, 14);
    ctx.stroke();

    // Left badge text
    ctx.fillStyle = '#facc15';
    ctx.font = '900 20px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VIP', 34, H * 0.36);
    ctx.fillStyle = '#fde047';
    ctx.font = '800 18px "Orbitron", sans-serif';
    ctx.fillText('24K', 34, H * 0.66);

    // Deep black engraved characters with gold highlight bevel
    ctx.save();
    ctx.shadowColor = 'rgba(254, 240, 138, 0.75)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#171002';
    ctx.font = '900 68px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanText, 68 + (W - 68) * 0.5, H * 0.48);
    ctx.restore();

    ctx.fillStyle = '#3b2906';
    ctx.font = '800 15px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', 68 + (W - 68) * 0.5, H - 20);

    sharedPlateFaceMaterial.emissiveIntensity = 0.56;
    sharedPlateFaceMaterial.roughness = 0.16;
    sharedPlateFaceMaterial.metalness = 0.78;
  } else {
    // Classic White: Crisp white reflective plate with subtle border and bold dark-black stamped characters
    const whiteGrad = ctx.createLinearGradient(0, 0, 0, H);
    whiteGrad.addColorStop(0.0, '#ffffff');
    whiteGrad.addColorStop(0.6, '#f1f5f9');
    whiteGrad.addColorStop(1.0, '#cbd5e1');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, W, H);

    // Left royal blue motorsport band
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 68, H);

    // Subtle dark slate stamped border
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#334155';
    drawRoundedRect(ctx, 5, 5, W - 10, H - 10, 14);
    ctx.stroke();

    // Left badge text
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 20px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', 34, H * 0.36);
    ctx.fillStyle = '#bfdbfe';
    ctx.font = '800 18px "Orbitron", sans-serif';
    ctx.fillText('CM', 34, H * 0.66);

    // Bolts
    for (const [bx, by] of [
      [92, 22],
      [W - 24, 22],
    ]) {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold dark-black stamped characters
    ctx.save();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
    ctx.shadowBlur = 1;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 68px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanText, 68 + (W - 68) * 0.5, H * 0.48);
    ctx.restore();

    ctx.fillStyle = '#475569';
    ctx.font = '800 15px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', 68 + (W - 68) * 0.5, H - 20);

    sharedPlateFaceMaterial.emissiveIntensity = 0.52;
    sharedPlateFaceMaterial.roughness = 0.22;
    sharedPlateFaceMaterial.metalness = 0.15;
  }

  sharedPlateTexture.needsUpdate = true;
  sharedPlateFaceMaterial.needsUpdate = true;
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
 * Creates the lightweight ground-projected soft-edged Underbody Neon Glow plane.
 */
export function createUnderbodyNeonController() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    // 1. Soft wide outer underglow halo around the chassis perimeter
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(0.84, 1.08);
    const outerGrad = ctx.createRadialGradient(0, 0, 18, 0, 0, 114);
    outerGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.72)');
    outerGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.95)');
    outerGrad.addColorStop(0.72, 'rgba(255, 255, 255, 0.42)');
    outerGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 114, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Intense side-skirt and bumper neon tube concentration
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(0.64, 0.92);
    const coreGrad = ctx.createRadialGradient(0, 0, 26, 0, 0, 92);
    coreGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.35)');
    coreGrad.addColorStop(0.62, 'rgba(255, 255, 255, 0.98)');
    coreGrad.addColorStop(0.88, 'rgba(255, 255, 255, 0.40)');
    coreGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const neonTex = new THREE.CanvasTexture(canvas);
  const neonMat = new THREE.MeshBasicMaterial({
    name: 'UnderbodyNeonGlowMat',
    map: neonTex,
    color: new THREE.Color('#22D3EE'),
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const neonMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.0152, 0.0244), neonMat);
  neonMesh.name = 'UnderbodyNeonGlowQuad';
  neonMesh.rotation.x = -Math.PI / 2;
  neonMesh.position.set(0, 0.00018, -0.0001);
  neonMesh.renderOrder = 2;
  neonMesh.castShadow = false;
  neonMesh.receiveShadow = false;

  let currentUnderbodyId = 'electric_cyan';
  let isEnabled = true;

  function setUnderbodyNeonId(underbodyId = 'electric_cyan') {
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
      ? 0.00022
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
      // Smooth ambient breathing glow in Garage showroom and normal driving
      const breathe = 0.5 + 0.5 * Math.sin(tSec * 3.4);
      const baseOp = isShowroom ? 0.72 + 0.14 * breathe : 0.66 + 0.12 * breathe;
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
