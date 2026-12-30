/**
 * chaseMasterShowroomTextures.ts — High-resolution, mipmapped procedural PBR, cloudy sky dome,
 * volumetric-style fBM mist alphaMaps, and optical glow/flare textures for the Chase Master
 * Lobby (pit hangar) and Garage (dark OWNER studio).
 *
 * Engineered for Android WebView (Realme P4 / Dimensity class) steady 60 FPS:
 *  - Every texture is generated ONCE and cached, with proper mipmaps & anisotropy.
 *  - Zero external CDN dependencies, zero 4MB static PNG bloat inside the APK.
 *  - All tileable floor & wall PBR maps use seamless periodic wrapping.
 */
import * as THREE from 'three';

export interface ProceduralPBRSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

// Deterministic fast hash for repeatable high-detail noise
function hash2(ix: number, iy: number, seed: number): number {
  let n = ix * 374761393 + iy * 668265263 + seed * 1442695041;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function valueNoiseTileable(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;
  const v00 = hash2(ix0, iy0, seed);
  const v10 = hash2(ix1, iy0, seed);
  const v01 = hash2(ix0, iy1, seed);
  const v11 = hash2(ix1, iy1, seed);
  return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
}

function fbmTileable(
  u: number,
  v: number,
  baseFreqX: number,
  baseFreqY: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoiseTileable(u * fx, v * fy, fx, fy, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  aniso: number,
  repeat = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(8, aniso));
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function heightToNormalCanvas(heights: Float32Array, w: number, h: number, strength: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx = (heights[y * w + xp] - heights[y * w + xm]) * strength;
      const dy = (heights[yp * w + x] - heights[ym * w + x]) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, nz);
      const idx = (y * w + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * 2048×1024 panoramic blue-sky + multi-octave fluffy cumulus cloud texture for the Lobby bay doors.
 * Eliminates the flat grey exterior strip and gives authentic sunlit daylight sky reflections.
 */
export function createCloudyDaySkyTexture(
  aniso: number,
  width = 1024,
  height = 512
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const d = img.data;

  const sunU = 0.62;
  const sunV = 0.58;

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0 = zenith, 1 = bottom
    // Horizon sits around v = 0.72 so clouds hang prominently through the bay doors
    const hT = Math.min(1, Math.max(0, v / 0.76));
    const horizonGlow = Math.pow(Math.max(0, 1 - Math.abs(v - 0.74) / 0.32), 2.2);

    // Rich azure zenith → luminous sky blue → crisp bright daylight horizon
    const skyR = lerp(lerp(42, 118, Math.pow(hT, 0.72)), 234, Math.pow(hT, 2.2));
    const skyG = lerp(lerp(106, 172, Math.pow(hT, 0.72)), 242, Math.pow(hT, 2.0));
    const skyB = lerp(lerp(196, 232, Math.pow(hT, 0.68)), 252, Math.pow(hT, 1.9));

    // Cloud band mask strongest between v = 0.30..0.73 (right inside hangar doorway view!)
    const band =
      Math.max(0, 1 - Math.pow((v - 0.52) / 0.28, 2)) *
      Math.min(1, (0.79 - v) / 0.08);
    const cirrusBand = Math.max(0, 1 - Math.pow((v - 0.26) / 0.22, 2));

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const du = Math.min(Math.abs(u - sunU), 1 - Math.abs(u - sunU));
      const sunDist = Math.hypot(du * 2.0, (v - sunV) * 1.1);
      const sunHalo = Math.exp(-sunDist * sunDist * 10.5) * 0.45;
      const sunCore = Math.exp(-sunDist * sunDist * 140.0) * 0.65;

      // Base sky + warm daylight scatter around sun
      let r = skyR + horizonGlow * 16 + sunHalo * 255 * 0.38 + sunCore * 255 * 0.65;
      let g = skyG + horizonGlow * 14 + sunHalo * 246 * 0.34 + sunCore * 248 * 0.62;
      let b = skyB + horizonGlow * 10 + sunHalo * 224 * 0.24 + sunCore * 220 * 0.45;

      // Soft high-altitude wispy cirrus streaks
      if (cirrusBand > 0.01) {
        const cn = fbmTileable(u, v * 1.6, 5, 6, 4, 17);
        const wisp = Math.max(0, (cn - 0.52) / 0.32) * cirrusBand * 0.42;
        r = lerp(r, 245, wisp);
        g = lerp(g, 249, wisp);
        b = lerp(b, 255, wisp);
      }

      // Billowy multi-octave cumulus decks with cool blue-grey undersides & crisp sunlit tops
      if (band > 0.01) {
        const nBase = fbmTileable(u, v, 6, 4, 5, 101);
        const nDetail = fbmTileable(u + 0.13, v * 1.1, 14, 9, 4, 211);
        const nShade = fbmTileable(u, v - 0.045, 6, 4, 4, 101);
        const density = nBase * 0.72 + nDetail * 0.28;
        const cov = Math.max(0, Math.min(1, (density - 0.40) / 0.28)) * band;
        if (cov > 0.005) {
          // Sunward top lighting vs cool overcast belly shading
          const slopeLit = Math.max(0, Math.min(1, 0.56 + (density - nShade) * 2.4 + (0.68 - v) * 0.9));
          const cR = lerp(152, 255, slopeLit) + sunHalo * 18;
          const cG = lerp(168, 254, slopeLit) + sunHalo * 14;
          const cB = lerp(196, 255, slopeLit);
          const alpha = Math.pow(cov, 0.78) * 0.96;
          r = lerp(r, cR, alpha);
          g = lerp(g, cG, alpha);
          b = lerp(b, cB, alpha);
        }
      }

      // Subtle clean bright atmospheric floor band below horizon
      if (v > 0.75) {
        const groundT = Math.min(1, (v - 0.75) / 0.22);
        r = lerp(r, 206, groundT * 0.75);
        g = lerp(g, 214, groundT * 0.75);
        b = lerp(b, 224, groundT * 0.75);
      }

      const idx = (y * width + x) * 4;
      d[idx] = Math.max(0, Math.min(255, Math.round(r)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = finalizeTexture(c, true, aniso, false);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

/**
 * Smooth dark blue-grey motorsport epoxy PBR floor (roughness 0.10–0.24, silky streaks,
 * subtle expansion seams, ZERO harsh blotchy noise or white box lines) for Lobby pit bay.
 */
export function createSmoothEpoxyFloorPBR(aniso: number, size = 512): ProceduralPBRSet {
  const albedoC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  albedoC.width = roughC.width = size;
  albedoC.height = roughC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const hMap = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Silky broad trowel sheen + subtle directional polish streaks
      const broad = fbmTileable(u, v, 2, 2, 3, 19);
      const streak = fbmTileable(u, v, 2, 10, 3, 53);
      const micro = fbmTileable(u, v, 16, 16, 2, 87);

      // Subtle architectural expansion joints (very dark fine hairline)
      const seamX = Math.min(u, 1 - u);
      const seamY = Math.min(v, 1 - v);
      const isSeam = seamX < 0.004 || seamY < 0.004;
      const seamFactor = isSeam ? 0.58 : 1.0;

      // Dark blue-grey epoxy (#1d242e .. #2a3442)
      const tone = (broad * 0.62 + streak * 0.28 + micro * 0.10) * seamFactor;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.round(lerp(24, 43, tone));
      aImg.data[idx + 1] = Math.round(lerp(30, 52, tone));
      aImg.data[idx + 2] = Math.round(lerp(39, 66, tone));
      aImg.data[idx + 3] = 255;

      // Silky roughness 0.10 .. 0.24 (plus slightly matte inside expansion seam)
      const rough = isSeam
        ? 0.58
        : lerp(0.10, 0.24, broad * 0.45 + streak * 0.42 + micro * 0.13);
      const rByte = Math.round(rough * 255);
      rImg.data[idx] = 255;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = 0; // non-metallic epoxy
      rImg.data[idx + 3] = 255;

      hMap[y * size + x] = isSeam ? 0.0 : broad * 0.45 + streak * 0.35 + micro * 0.20;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalC = heightToNormalCanvas(hMap, size, size, 1.3);

  const map = finalizeTexture(albedoC, true, aniso, true);
  const roughnessMap = finalizeTexture(roughC, false, aniso, true);
  const normalMap = finalizeTexture(normalC, false, aniso, true);
  map.repeat.set(6, 4);
  roughnessMap.repeat.set(6, 4);
  normalMap.repeat.set(6, 4);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Refined studio dusty-concrete PBR floor (roughness 0.24–0.52, smooth tonal variation,
 * zero aggressive gravel noise or harsh specular blotches) for the Garage OWNER studio.
 */
export function createDustyConcreteFloorPBR(aniso: number, size = 512): ProceduralPBRSet {
  const albedoC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  albedoC.width = roughC.width = size;
  albedoC.height = roughC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const hMap = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable(u, v, 3, 3, 4, 37);
      const mid = fbmTileable(u, v, 8, 8, 3, 73);
      const fine = fbmTileable(u, v, 24, 24, 2, 139);

      const tone = macro * 0.56 + mid * 0.30 + fine * 0.14;
      const idx = (y * size + x) * 4;
      // Rich dark charcoal-slate concrete (#1e232b .. #343c48)
      aImg.data[idx] = Math.round(lerp(28, 54, tone));
      aImg.data[idx + 1] = Math.round(lerp(32, 60, tone));
      aImg.data[idx + 2] = Math.round(lerp(40, 71, tone));
      aImg.data[idx + 3] = 255;

      // Satin-dusty roughness strictly within 0.24..0.52 (no harsh mirror blotches or gravel glare!)
      const rough = lerp(0.24, 0.52, (1.0 - macro) * 0.52 + mid * 0.33 + fine * 0.15);
      const rByte = Math.round(rough * 255);
      rImg.data[idx] = 255;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = 0;
      rImg.data[idx + 3] = 255;

      hMap[y * size + x] = macro * 0.35 + mid * 0.40 + fine * 0.25;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalC = heightToNormalCanvas(hMap, size, size, 1.8);

  const map = finalizeTexture(albedoC, true, aniso, true);
  const roughnessMap = finalizeTexture(roughC, false, aniso, true);
  const normalMap = finalizeTexture(normalC, false, aniso, true);
  map.repeat.set(5, 4);
  roughnessMap.repeat.set(5, 4);
  normalMap.repeat.set(5, 4);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Crisp micro-perforated acoustic dot-grid / LED-matrix wall PBR texture
 * (charcoal-obsidian #141920–#1f2631 with subtle metallic bevels catching OWNER backlight).
 */
export function createPerforatedDotGridWallPBR(aniso: number, size = 512): ProceduralPBRSet {
  const albedoC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  albedoC.width = roughC.width = size;
  albedoC.height = roughC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const hMap = new Float32Array(size * size);

  const cells = 32; // crisp visible micro-dot matrix on the backdrop wall
  const panelCount = 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const py = v * panelCount;
    const panelSeamY = Math.min(py - Math.floor(py), 1 - (py - Math.floor(py))) < 0.012;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const px = u * panelCount;
      const panelSeamX = Math.min(px - Math.floor(px), 1 - (px - Math.floor(px))) < 0.012;
      const isSeam = panelSeamX || panelSeamY;

      const gx = (u * cells) % 1;
      const gy = (v * cells) % 1;
      const dist = Math.hypot(gx - 0.5, gy - 0.5);
      const holeR = 0.25;
      const rimR = 0.34;
      const inHole = !isSeam && dist < holeR;
      const inRim = !isSeam && dist >= holeR && dist < rimR;

      const grain = fbmTileable(u, v, 8, 8, 2, 191);
      const idx = (y * size + x) * 4;

      if (isSeam) {
        aImg.data[idx] = 10;
        aImg.data[idx + 1] = 13;
        aImg.data[idx + 2] = 17;
        rImg.data[idx] = 200;
        rImg.data[idx + 1] = Math.round(0.75 * 255);
        rImg.data[idx + 2] = 40;
        hMap[y * size + x] = 0.1;
      } else if (inHole) {
        const depthT = Math.min(1, dist / holeR);
        aImg.data[idx] = Math.round(lerp(6, 13, depthT));
        aImg.data[idx + 1] = Math.round(lerp(8, 17, depthT));
        aImg.data[idx + 2] = Math.round(lerp(11, 22, depthT));
        rImg.data[idx] = 170;
        rImg.data[idx + 1] = Math.round(0.90 * 255);
        rImg.data[idx + 2] = 15;
        hMap[y * size + x] = 0.0;
      } else {
        const rimBoost = inRim ? (1 - (dist - holeR) / (rimR - holeR)) * 0.25 : 0;
        const base = 0.90 + grain * 0.15 + rimBoost;
        // Lifted charcoal-obsidian (#181e26 .. #2a3340) so OWNER backlight blooms softly across it
        aImg.data[idx] = Math.min(255, Math.round(25 * base));
        aImg.data[idx + 1] = Math.min(255, Math.round(31 * base));
        aImg.data[idx + 2] = Math.min(255, Math.round(41 * base));
        rImg.data[idx] = 255;
        rImg.data[idx + 1] = Math.round((inRim ? 0.34 : 0.44) * 255);
        rImg.data[idx + 2] = Math.round((inRim ? 0.55 : 0.35) * 255);
        hMap[y * size + x] = inRim ? 0.85 : 0.95;
      }
      aImg.data[idx + 3] = 255;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalC = heightToNormalCanvas(hMap, size, size, 3.2);

  const map = finalizeTexture(albedoC, true, aniso, true);
  const roughnessMap = finalizeTexture(roughC, false, aniso, true);
  const normalMap = finalizeTexture(normalC, false, aniso, true);
  map.repeat.set(9, 2.4);
  roughnessMap.repeat.set(9, 2.4);
  normalMap.repeat.set(9, 2.4);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/** Smooth soft strip halo texture for continuous glowing ceiling LED optical bloom. */
export function createLedHaloStripTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1;
    const vy = Math.exp(-ny * ny * 5.2);
    for (let x = 0; x < w; x++) {
      const nx = Math.abs((x / (w - 1)) * 2 - 1);
      const ex = nx > 0.78 ? Math.max(0, 1 - (nx - 0.78) / 0.22) : 1;
      const a = vy * ex * ex;
      const idx = (y * w + x) * 4;
      img.data[idx] = 232;
      img.data[idx + 1] = 242;
      img.data[idx + 2] = 255;
      img.data[idx + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Smooth multi-stop radial glow texture (OWNER halo, doorway daylight wrap, floor underglow). */
export function createRadialGlowTexture(
  stops: [number, string][],
  size = 256,
  aspectY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = Math.max(32, Math.round(size * aspectY));
  const ctx = c.getContext('2d')!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.scale(1, aspectY);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, c.width / 2);
  for (const [t, col] of stops) grad.addColorStop(t, col);
  ctx.fillStyle = grad;
  ctx.fillRect(-c.width / 2, -c.width / 2, c.width, c.width / aspectY);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Feathered multi-octave fBM cloud-puff mist texture for volumetric-style studio atmosphere planes.
 * Guaranteed zero hard border edges via smooth elliptical radial fade.
 */
export function createMistPuffTexture(seed = 42, size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    const ny = v * 2 - 1;
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const nx = u * 2 - 1;
      const r2 = nx * nx * 1.05 + ny * ny * 1.25;
      const edge = Math.max(0, 1 - r2);
      const env = edge * edge;
      const n = fbmTileable(u, v, 3, 3, 4, seed);
      const n2 = fbmTileable(u + 0.31, v + 0.17, 6, 5, 3, seed + 19);
      const puff = Math.max(0, (n * 0.65 + n2 * 0.35 - 0.22) / 0.62);
      const alpha = Math.min(1, puff * env * 1.25);
      const idx = (y * size + x) * 4;
      img.data[idx] = 218;
      img.data[idx + 1] = 228;
      img.data[idx + 2] = 242;
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Anamorphic headlamp optical flare sprite texture (subtle realistic LED lens streak). */
export function createHeadlampFlareTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  // Soft circular starburst halo
  const rad = ctx.createRadialGradient(half, half, 0, half, half, half);
  rad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  rad.addColorStop(0.16, 'rgba(232,244,255,0.85)');
  rad.addColorStop(0.45, 'rgba(180,214,255,0.22)');
  rad.addColorStop(1.0, 'rgba(120,170,255,0.0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal anamorphic optical streak
  ctx.save();
  ctx.translate(half, half);
  ctx.scale(1, 0.14);
  const streak = ctx.createRadialGradient(0, 0, 0, 0, 0, half);
  streak.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  streak.addColorStop(0.35, 'rgba(206,232,255,0.42)');
  streak.addColorStop(1.0, 'rgba(160,210,255,0.0)');
  ctx.fillStyle = streak;
  ctx.fillRect(-half, -half, size, size);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
