import * as THREE from 'three';

/**
 * Fast deterministic pseudo-random hash for procedural PBR synthesis.
 */
export function nitroHash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Fast Sobel heightfield -> RGB tangent Normal Map Texture.
 */
export function buildNitroNormalFromHeight(
  heights: Float32Array,
  size: number,
  strength: number,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const dst = img.data;
    const mask = size - 1;

    for (let y = 0; y < size; y++) {
      const ym1 = (y - 1) & mask;
      const yp1 = (y + 1) & mask;
      const row = y * size;
      const rowM1 = ym1 * size;
      const rowP1 = yp1 * size;

      for (let x = 0; x < size; x++) {
        const xm1 = (x - 1) & mask;
        const xp1 = (x + 1) & mask;

        const tl = heights[rowM1 + xm1];
        const t = heights[rowM1 + x];
        const tr = heights[rowM1 + xp1];
        const l = heights[row + xm1];
        const r = heights[row + xp1];
        const bl = heights[rowP1 + xm1];
        const b = heights[rowP1 + x];
        const br = heights[rowP1 + xp1];

        const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
        const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
        const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);

        const idx = (row + x) * 4;
        dst[idx] = ((-dx * invLen) * 0.5 + 0.5) * 255;
        dst[idx + 1] = ((-dy * invLen) * 0.5 + 0.5) * 255;
        dst[idx + 2] = (invLen * 0.5 + 0.5) * 255;
        dst[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export interface NitroAsphaltPbrSuite {
  readonly map: THREE.CanvasTexture;
  readonly normalMap: THREE.CanvasTexture;
  readonly roughnessMap: THREE.CanvasTexture;
  readonly wetRoughnessMap: THREE.CanvasTexture;
  readonly aoMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Purely procedural Hybrid Highway Asphalt PBR Suite (512px mobile-fast, zero 404 external fetches):
 * - Dark-charcoal multi-octave mineral aggregate tarmac + cold-patch wear variation
 * - 4-lane polished tire-track grooves & subtle tar-sealed fracture micro-cracks
 * - Dry & wet puddle roughness + AO darkening
 * - Sobel tangent normal map
 */
export function createNitroAsphaltPBR(
  anisotropy = 8,
  size = 512,
  repeatY = 10
): NitroAsphaltPbrSuite {
  const safeSize = size === 1024 ? 1024 : 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = safeSize;
  albedoCanvas.height = safeSize;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = safeSize;
  roughCanvas.height = safeSize;
  const rctx = roughCanvas.getContext('2d')!;

  const wetRoughCanvas = document.createElement('canvas');
  wetRoughCanvas.width = safeSize;
  wetRoughCanvas.height = safeSize;
  const wrctx = wetRoughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = safeSize;
  aoCanvas.height = safeSize;
  const aoctx = aoCanvas.getContext('2d')!;

  const aImg = actx.createImageData(safeSize, safeSize);
  const rImg = rctx.createImageData(safeSize, safeSize);
  const wrImg = wrctx.createImageData(safeSize, safeSize);
  const aoImg = aoctx.createImageData(safeSize, safeSize);
  const aData = aImg.data;
  const rData = rImg.data;
  const wrData = wrImg.data;
  const aoData = aoImg.data;
  const heights = new Float32Array(safeSize * safeSize);

  const scaleTo1024 = 1024 / safeSize;

  for (let y = 0; y < safeSize; y++) {
    for (let x = 0; x < safeSize; x++) {
      const idx = y * safeSize + x;
      const pIdx = idx * 4;
      const sx = Math.floor(x * scaleTo1024);
      const sy = Math.floor(y * scaleTo1024);

      const fine = nitroHash2d(sx, sy);
      const med = nitroHash2d(sx >> 2, sy >> 2);
      const macro = Math.sin(sx * 0.015) * Math.cos(sy * 0.018) * 0.5 + 0.5;
      const h = fine * 0.46 + med * 0.34 + macro * 0.20;
      heights[idx] = h * 0.20;

      // Deep dark charcoal highway tarmac
      const speck = fine > 0.91 ? 5 : 0;
      const base = 24 + h * 11 + macro * 4;
      aData[pIdx] = base + speck;
      aData[pIdx + 1] = base + 1 + speck * 0.6;
      aData[pIdx + 2] = base + 3;
      aData[pIdx + 3] = 255;

      const dryRough = 208 + (1 - h) * 34;
      rData[pIdx] = dryRough;
      rData[pIdx + 1] = dryRough;
      rData[pIdx + 2] = dryRough;
      rData[pIdx + 3] = 255;

      const w1 = Math.sin(sx * 0.013 + macro * 2.4) * Math.cos(sy * 0.009 - sx * 0.006);
      const w2 = Math.sin(sx * 0.031 - sy * 0.022) * 0.45;
      const wetFactor = Math.max(0, Math.min(1, (w1 + w2 - 0.18) * 1.9));
      const wetRough = Math.round(172 - wetFactor * 130 + fine * 12);
      wrData[pIdx] = wetRough;
      wrData[pIdx + 1] = wetRough;
      wrData[pIdx + 2] = wetRough;
      wrData[pIdx + 3] = 255;

      const aoVal = 198 + h * 55;
      aoData[pIdx] = aoVal;
      aoData[pIdx + 1] = aoVal;
      aoData[pIdx + 2] = aoVal;
      aoData[pIdx + 3] = 255;
    }
  }

  actx.putImageData(aImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  wrctx.putImageData(wrImg, 0, 0);
  aoctx.putImageData(aoImg, 0, 0);

  // Polished 4-lane tire tracks + tar-sealed expansion micro-seams
  const laneCenters = [0.16, 0.38, 0.62, 0.84].map((u) => u * safeSize);
  const offsetPx = 0.037 * safeSize;
  const grooveHalf = 0.033 * safeSize;
  for (const cx of laneCenters) {
    for (const off of [-offsetPx, offsetPx]) {
      const gx = cx + off;
      const aGrad = actx.createLinearGradient(gx - grooveHalf, 0, gx + grooveHalf, 0);
      aGrad.addColorStop(0, 'rgba(8,9,12,0)');
      aGrad.addColorStop(0.5, 'rgba(8,9,12,0.40)');
      aGrad.addColorStop(1, 'rgba(8,9,12,0)');
      actx.fillStyle = aGrad;
      actx.fillRect(gx - grooveHalf, 0, grooveHalf * 2, safeSize);

      const rGrad = rctx.createLinearGradient(gx - grooveHalf, 0, gx + grooveHalf, 0);
      rGrad.addColorStop(0, 'rgba(148,148,148,0)');
      rGrad.addColorStop(0.5, 'rgba(148,148,148,0.58)');
      rGrad.addColorStop(1, 'rgba(148,148,148,0)');
      rctx.fillStyle = rGrad;
      rctx.fillRect(gx - grooveHalf, 0, grooveHalf * 2, safeSize);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, repeatY);
  map.anisotropy = anisotropy;
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, repeatY);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = anisotropy;

  const wetRoughnessMap = new THREE.CanvasTexture(wetRoughCanvas);
  wetRoughnessMap.wrapS = THREE.RepeatWrapping;
  wetRoughnessMap.wrapT = THREE.RepeatWrapping;
  wetRoughnessMap.repeat.set(1, repeatY);
  wetRoughnessMap.colorSpace = THREE.NoColorSpace;
  wetRoughnessMap.anisotropy = anisotropy;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.wrapS = THREE.RepeatWrapping;
  aoMap.wrapT = THREE.RepeatWrapping;
  aoMap.repeat.set(1, repeatY);
  aoMap.colorSpace = THREE.NoColorSpace;

  const normalMap = buildNitroNormalFromHeight(heights, safeSize, 0.56, 1, repeatY, anisotropy);

  return {
    map,
    normalMap,
    roughnessMap,
    wetRoughnessMap,
    aoMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      wetRoughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

/**
 * Generates crisp retroreflective Interstate highway gantry sign texture
 * calibrated so GT7 ACES tone mapping never blows out to flat white at Night.
 */
export function createInterstateGantrySignTexture(
  routeCode: string,
  destination: string,
  distanceText: string,
  accentMode: 'green' | 'blue' = 'green'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = accentMode === 'blue' ? '#0a3a70' : '#06573b';
    ctx.fillRect(0, 0, 512, 192);

    const sheen = ctx.createLinearGradient(0, 0, 0, 192);
    sheen.addColorStop(0.0, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1.0, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 192);

    ctx.strokeStyle = '#dde6f0';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 176);

    // Interstate Shield Badge
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(22, 22, 84, 62, 10);
    } else {
      ctx.rect(22, 22, 84, 62);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(24, 24, 80, 18);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px Orbitron, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('INTERSTATE', 64, 37);
    ctx.font = 'bold 28px Orbitron, Arial, sans-serif';
    ctx.fillText(routeCode, 64, 72);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 30px Orbitron, Arial, sans-serif';
    ctx.fillText(destination, 122, 64);

    ctx.fillStyle = 'rgba(226,232,240,0.28)';
    ctx.fillRect(24, 96, 464, 2);

    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 22px Orbitron, Arial, sans-serif';
    ctx.fillText(distanceText, 26, 134);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⬇           ⬇', 286, 168);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates radial soft glow sprite texture for streetlamps, hazard beacons, and light pools.
 */
export function createNitroRadialGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      2,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.24, 'rgba(255, 244, 218, 0.62)');
    grad.addColorStop(0.58, 'rgba(255, 214, 150, 0.18)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
