import * as THREE from 'three';

/**
 * SnowVillageEnvironment.js
 * ---------------------------------------------------------------------------
 * Transforms `hw-snow` into a clean, cozy winter snow highway with:
 *  - ZERO giant grey mountain blobs or roadside rocks
 *  - Scattered snow-covered alpine cottages & winter chalets (thick white snow
 *    blankets piled onto every pitched roof, dormer, porch & chimney + warm
 *    glowing windows + snow-topped wooden fences)
 *  - Natural snow-dusted pine & alpine forest groves with house keepout zones
 *  - Smooth plowed roadside snowbank drifts
 *  - GPU-driven volumetric crystalline 6-point snowfall (ZERO boxy squares or
 *    giant blurry blobs near the camera!)
 */

function mergeGeos(geometries) {
  const valid = [];
  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i];
    if (!g) continue;
    const ng = g.index ? g.toNonIndexed() : g.clone();
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.uv) {
      const count = ng.attributes.position.count;
      ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    valid.push(ng);
  }
  if (valid.length === 0) return null;

  let totalVerts = 0;
  for (let i = 0; i < valid.length; i++) {
    totalVerts += valid[i].attributes.position.count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (let i = 0; i < valid.length; i++) {
    const g = valid[i];
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    const count = p.count;

    posArr.set(p.array, vOffset * 3);
    normArr.set(n.array, vOffset * 3);
    uvArr.set(u.array, vOffset * 2);
    vOffset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function createAlpineWallTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e4ddd0';
  ctx.fillRect(0, 0, size, size);

  let s = 42911;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Subtle horizontal chalet clapboard / timber-plaster grain
  for (let y = 0; y < size; y += 16) {
    ctx.fillStyle = 'rgba(74, 62, 50, 0.08)';
    ctx.fillRect(0, y, size, 2);
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(72,66,58,0.09)';
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
  }
  // Soft frost/snow-drift shading along lower wall base
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, 'rgba(60, 56, 52, 0.14)');
  grad.addColorStop(0.2, 'rgba(0, 0, 0, 0.0)');
  grad.addColorStop(0.8, 'rgba(0, 0, 0, 0.0)');
  grad.addColorStop(1.0, 'rgba(235, 244, 255, 0.24)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createWarmWinterWindowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Cozy warm sunlit-interior tinted winter glass
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0.0, '#6a5b4a');
  grad.addColorStop(0.5, '#483e36');
  grad.addColorStop(1.0, '#2c282a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp frost-kissed wood window frame & cross muntins
  ctx.fillStyle = '#3c2e24';
  ctx.fillRect(0, 0, size, 10);
  ctx.fillRect(0, size - 10, size, 10);
  ctx.fillRect(0, 0, 10, size);
  ctx.fillRect(size - 10, 0, 10, size);
  ctx.fillRect(size * 0.5 - 3, 0, 6, size);
  ctx.fillRect(0, size * 0.5 - 3, size, 6);

  // Subtle snow ledge resting on bottom sill
  ctx.fillStyle = '#eef6ff';
  ctx.fillRect(8, size - 14, size - 16, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWarmWinterWindowEmissiveTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const panes = [
    [11, 11, 50, 50],
    [67, 11, 50, 50],
    [11, 67, 50, 44],
    [67, 67, 50, 44],
  ];
  for (let i = 0; i < panes.length; i++) {
    const [x, y, w, h] = panes[i];
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0.0, '#ffe8b4');
    g.addColorStop(0.6, '#f6b966');
    g.addColorStop(1.0, '#c2742e');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGablePrism(width, ridgeHeight, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(0, ridgeHeight);
  shape.lineTo(width * 0.5, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds 3 distinct composite snow-covered winter cottage archetypes with thick white
 * snow blankets piled onto every roof slope, ridge cap, dormer, porch awning & chimney cap.
 */
function buildSnowCoveredCottageArchetypes(WU) {
  const archetypes = [];

  const addWindow = (windowParts, trimParts, x, y, z, w, h, rotY = 0) => {
    const pane = new THREE.BoxGeometry(w, h, 0.08 * WU);
    if (rotY) pane.rotateY(rotY);
    pane.translate(x, y, z);
    windowParts.push(pane);

    const sill = new THREE.BoxGeometry(w + 0.24 * WU, 0.13 * WU, 0.24 * WU);
    if (rotY) sill.rotateY(rotY);
    sill.translate(x, y - h * 0.5 - 0.05 * WU, z);
    trimParts.push(sill);

    const lintel = new THREE.BoxGeometry(w + 0.20 * WU, 0.10 * WU, 0.18 * WU);
    if (rotY) lintel.rotateY(rotY);
    lintel.translate(x, y + h * 0.5 + 0.05 * WU, z);
    trimParts.push(lintel);
  };

  // --- ARCHETYPE 0: SNOW-COVERED ALPINE CABIN COTTAGE ---
  {
    const wallParts = [];
    const roofUnderParts = [];
    const roofSnowParts = [];
    const stoneParts = [];
    const trimParts = [];
    const windowParts = [];

    const W = 7.4 * WU;
    const H = 3.6 * WU;
    const D = 6.2 * WU;
    const ridgeH = 2.9 * WU;
    const baseY = 0.45 * WU;

    // Grounded stone foundation plinth sunk -1.6m into snow slope
    const plinth = new THREE.BoxGeometry(W + 0.36 * WU, 2.10 * WU, D + 0.36 * WU);
    plinth.translate(0, -0.58 * WU, 0);
    stoneParts.push(plinth);

    const body = new THREE.BoxGeometry(W, H, D);
    body.translate(0, baseY + H * 0.5, 0);
    wallParts.push(body);

    const gableFill = createGablePrism(W - 0.06 * WU, ridgeH - 0.08 * WU, D - 0.06 * WU);
    gableFill.translate(0, baseY + H, 0);
    wallParts.push(gableFill);

    // Dark timber/slate roof eave base + thick sculpted snow blanket right on top!
    const halfW = W * 0.5 + 0.72 * WU;
    const slopeLen = Math.hypot(halfW, ridgeH + 0.24 * WU);
    const slopeAngle = Math.atan2(ridgeH + 0.24 * WU, halfW);
    for (const side of [-1, 1]) {
      // Dark roof deck underside visible under eaves
      const under = new THREE.BoxGeometry(slopeLen, 0.18 * WU, D + 1.18 * WU);
      under.rotateZ(-side * slopeAngle);
      under.translate(side * (halfW * 0.5), baseY + H + ridgeH * 0.5 - 0.08 * WU, 0);
      roofUnderParts.push(under);

      // Thick snowy roof blanket sitting cleanly atop the slope with slight fluffy overhang
      const snowSlab = new THREE.BoxGeometry(slopeLen + 0.18 * WU, 0.36 * WU, D + 1.34 * WU);
      snowSlab.rotateZ(-side * slopeAngle);
      snowSlab.translate(side * (halfW * 0.5), baseY + H + ridgeH * 0.5 + 0.16 * WU, 0);
      roofSnowParts.push(snowSlab);
    }
    // Rounded snow-bank ridge crest along peak
    const ridgeSnow = new THREE.CylinderGeometry(0.28 * WU, 0.30 * WU, D + 1.38 * WU, 8);
    ridgeSnow.rotateX(Math.PI * 0.5);
    ridgeSnow.translate(0, baseY + H + ridgeH + 0.34 * WU, 0);
    roofSnowParts.push(ridgeSnow);

    // Stone chimney + thick white snow cap on top
    const chimney = new THREE.BoxGeometry(0.95 * WU, 3.0 * WU, 0.95 * WU);
    chimney.translate(W * 0.26, baseY + H + 1.70 * WU, -D * 0.18);
    stoneParts.push(chimney);
    const chimneySnow = new THREE.BoxGeometry(1.18 * WU, 0.28 * WU, 1.18 * WU);
    chimneySnow.translate(W * 0.26, baseY + H + 3.26 * WU, -D * 0.18);
    roofSnowParts.push(chimneySnow);

    // Snow-topped front porch awning + timber columns + oak door
    const porchUnder = new THREE.BoxGeometry(2.65 * WU, 0.14 * WU, 1.65 * WU);
    porchUnder.rotateX(0.24);
    porchUnder.translate(0, baseY + 2.52 * WU, D * 0.5 + 0.72 * WU);
    roofUnderParts.push(porchUnder);

    const porchSnow = new THREE.BoxGeometry(2.80 * WU, 0.28 * WU, 1.78 * WU);
    porchSnow.rotateX(0.24);
    porchSnow.translate(0, baseY + 2.70 * WU, D * 0.5 + 0.74 * WU);
    roofSnowParts.push(porchSnow);

    for (const sx of [-1.05 * WU, 1.05 * WU]) {
      const post = new THREE.BoxGeometry(0.16 * WU, 2.45 * WU, 0.16 * WU);
      post.translate(sx, baseY + 1.22 * WU, D * 0.5 + 1.32 * WU);
      trimParts.push(post);
    }
    const door = new THREE.BoxGeometry(1.15 * WU, 2.20 * WU, 0.12 * WU);
    door.translate(0, baseY + 1.10 * WU, D * 0.5 + 0.04 * WU);
    trimParts.push(door);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cornerPost = new THREE.BoxGeometry(0.22 * WU, H + 0.08 * WU, 0.22 * WU);
        cornerPost.translate(sx * (W * 0.5), baseY + H * 0.5, sz * (D * 0.5));
        trimParts.push(cornerPost);
      }
    }

    addWindow(windowParts, trimParts, -2.15 * WU, baseY + 1.85 * WU, D * 0.5 + 0.03 * WU, 1.18 * WU, 1.26 * WU, 0);
    addWindow(windowParts, trimParts, 2.15 * WU, baseY + 1.85 * WU, D * 0.5 + 0.03 * WU, 1.18 * WU, 1.26 * WU, 0);
    addWindow(windowParts, trimParts, 0, baseY + H + 1.15 * WU, D * 0.5 + 0.02 * WU, 0.94 * WU, 0.94 * WU, 0);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.85 * WU, 0.9 * WU, 1.16 * WU, 1.22 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.85 * WU, -1.2 * WU, 1.16 * WU, 1.22 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, W * 0.5 + 0.03 * WU, baseY + 1.85 * WU, 0.9 * WU, 1.16 * WU, 1.22 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, W * 0.5 + 0.03 * WU, baseY + 1.85 * WU, -1.2 * WU, 1.16 * WU, 1.22 * WU, Math.PI * 0.5);

    archetypes.push({
      walls: mergeGeos(wallParts),
      roofUnder: mergeGeos(roofUnderParts),
      roofSnow: mergeGeos(roofSnowParts),
      stone: mergeGeos(stoneParts),
      trim: mergeGeos(trimParts),
      windows: mergeGeos(windowParts),
    });
  }

  // --- ARCHETYPE 1: SNOW-BLANKETED ALPINE FARMHOUSE WITH WOODSHED & DORMER ---
  {
    const wallParts = [];
    const roofUnderParts = [];
    const roofSnowParts = [];
    const stoneParts = [];
    const trimParts = [];
    const windowParts = [];

    const W = 9.2 * WU;
    const H = 3.8 * WU;
    const D = 6.6 * WU;
    const ridgeH = 3.0 * WU;
    const baseY = 0.50 * WU;

    const plinthMain = new THREE.BoxGeometry(W + 0.36 * WU, 2.20 * WU, D + 0.36 * WU);
    plinthMain.translate(0, -0.58 * WU, 0);
    stoneParts.push(plinthMain);

    const wingW = 4.0 * WU;
    const wingH = 3.0 * WU;
    const wingD = 4.8 * WU;
    const wingX = W * 0.5 + wingW * 0.5 - 0.25 * WU;
    const plinthWing = new THREE.BoxGeometry(wingW + 0.30 * WU, 2.20 * WU, wingD + 0.30 * WU);
    plinthWing.translate(wingX, -0.58 * WU, 0.35 * WU);
    stoneParts.push(plinthWing);

    const body = new THREE.BoxGeometry(W, H, D);
    body.translate(0, baseY + H * 0.5, 0);
    wallParts.push(body);

    const gable = createGablePrism(D - 0.06 * WU, ridgeH - 0.08 * WU, W - 0.06 * WU);
    gable.rotateY(Math.PI * 0.5);
    gable.translate(0, baseY + H, 0);
    wallParts.push(gable);

    // Main overhanging roof + thick snow blanket
    const halfD = D * 0.5 + 0.72 * WU;
    const slopeLen = Math.hypot(halfD, ridgeH + 0.22 * WU);
    const slopeAngle = Math.atan2(ridgeH + 0.22 * WU, halfD);
    for (const side of [-1, 1]) {
      const under = new THREE.BoxGeometry(W + 1.18 * WU, 0.18 * WU, slopeLen);
      under.rotateX(side * slopeAngle);
      under.translate(0, baseY + H + ridgeH * 0.5 - 0.08 * WU, side * (halfD * 0.5));
      roofUnderParts.push(under);

      const snowSlab = new THREE.BoxGeometry(W + 1.34 * WU, 0.38 * WU, slopeLen + 0.18 * WU);
      snowSlab.rotateX(side * slopeAngle);
      snowSlab.translate(0, baseY + H + ridgeH * 0.5 + 0.18 * WU, side * (halfD * 0.5));
      roofSnowParts.push(snowSlab);
    }
    const ridgeSnow = new THREE.CylinderGeometry(0.28 * WU, 0.30 * WU, W + 1.38 * WU, 8);
    ridgeSnow.rotateZ(Math.PI * 0.5);
    ridgeSnow.translate(0, baseY + H + ridgeH + 0.34 * WU, 0);
    roofSnowParts.push(ridgeSnow);

    // Side woodshed annex + thick snow-covered lean-to roof
    const wingBody = new THREE.BoxGeometry(wingW, wingH, wingD);
    wingBody.translate(wingX, baseY + wingH * 0.5, 0.35 * WU);
    wallParts.push(wingBody);

    const wingUnder = new THREE.BoxGeometry(wingW + 0.80 * WU, 0.16 * WU, wingD + 0.80 * WU);
    wingUnder.rotateZ(-0.26);
    wingUnder.translate(wingX + 0.15 * WU, baseY + wingH + 0.42 * WU, 0.35 * WU);
    roofUnderParts.push(wingUnder);

    const wingSnow = new THREE.BoxGeometry(wingW + 0.94 * WU, 0.34 * WU, wingD + 0.96 * WU);
    wingSnow.rotateZ(-0.26);
    wingSnow.translate(wingX + 0.18 * WU, baseY + wingH + 0.66 * WU, 0.35 * WU);
    roofSnowParts.push(wingSnow);

    // Snow-capped front dormer
    const dormerBody = new THREE.BoxGeometry(2.0 * WU, 1.35 * WU, 1.6 * WU);
    dormerBody.translate(-1.5 * WU, baseY + H + 1.10 * WU, D * 0.28);
    wallParts.push(dormerBody);
    const dormerSnow = createGablePrism(2.65 * WU, 0.95 * WU, 2.20 * WU);
    dormerSnow.translate(-1.5 * WU, baseY + H + 1.80 * WU, D * 0.32);
    roofSnowParts.push(dormerSnow);
    addWindow(windowParts, trimParts, -1.5 * WU, baseY + H + 1.12 * WU, D * 0.28 + 0.82 * WU, 0.98 * WU, 0.88 * WU, 0);

    // Stone chimney + snow crown
    const chimney = new THREE.BoxGeometry(1.0 * WU, 3.3 * WU, 1.0 * WU);
    chimney.translate(-W * 0.28, baseY + H + 1.85 * WU, -D * 0.14);
    stoneParts.push(chimney);
    const chimneySnow = new THREE.BoxGeometry(1.22 * WU, 0.28 * WU, 1.22 * WU);
    chimneySnow.translate(-W * 0.28, baseY + H + 3.56 * WU, -D * 0.14);
    roofSnowParts.push(chimneySnow);

    const door = new THREE.BoxGeometry(1.22 * WU, 2.30 * WU, 0.14 * WU);
    door.translate(1.4 * WU, baseY + 1.15 * WU, D * 0.5 + 0.04 * WU);
    trimParts.push(door);

    const barnDoor = new THREE.BoxGeometry(1.90 * WU, 2.30 * WU, 0.14 * WU);
    barnDoor.translate(wingX, baseY + 1.15 * WU, 0.35 * WU + wingD * 0.5 + 0.04 * WU);
    trimParts.push(barnDoor);

    addWindow(windowParts, trimParts, -2.7 * WU, baseY + 1.95 * WU, D * 0.5 + 0.03 * WU, 1.30 * WU, 1.32 * WU, 0);
    addWindow(windowParts, trimParts, -0.4 * WU, baseY + 1.95 * WU, D * 0.5 + 0.03 * WU, 1.30 * WU, 1.32 * WU, 0);
    addWindow(windowParts, trimParts, 3.1 * WU, baseY + 1.95 * WU, D * 0.5 + 0.03 * WU, 1.18 * WU, 1.25 * WU, 0);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.95 * WU, 0.8 * WU, 1.25 * WU, 1.25 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.95 * WU, -1.4 * WU, 1.25 * WU, 1.25 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, wingX + wingW * 0.5 + 0.03 * WU, baseY + 1.65 * WU, 0.35 * WU, 1.15 * WU, 1.12 * WU, Math.PI * 0.5);

    archetypes.push({
      walls: mergeGeos(wallParts),
      roofUnder: mergeGeos(roofUnderParts),
      roofSnow: mergeGeos(roofSnowParts),
      stone: mergeGeos(stoneParts),
      trim: mergeGeos(trimParts),
      windows: mergeGeos(windowParts),
    });
  }

  // --- ARCHETYPE 2: TWO-STORY SNOWY ALPINE CHALET LODGE ---
  {
    const wallParts = [];
    const roofUnderParts = [];
    const roofSnowParts = [];
    const stoneParts = [];
    const trimParts = [];
    const windowParts = [];

    const W = 8.4 * WU;
    const H = 6.0 * WU;
    const D = 7.4 * WU;
    const ridgeH = 3.3 * WU;
    const baseY = 0.55 * WU;

    const plinth = new THREE.BoxGeometry(W + 0.40 * WU, 2.30 * WU, D + 0.40 * WU);
    plinth.translate(0, -0.58 * WU, 0);
    stoneParts.push(plinth);

    const body = new THREE.BoxGeometry(W, H, D);
    body.translate(0, baseY + H * 0.5, 0);
    wallParts.push(body);

    const gable = createGablePrism(W - 0.06 * WU, ridgeH - 0.08 * WU, D - 0.06 * WU);
    gable.translate(0, baseY + H, 0);
    wallParts.push(gable);

    // Timber belt course & snow-dusted upper balcony
    const belt = new THREE.BoxGeometry(W + 0.24 * WU, 0.22 * WU, D + 0.24 * WU);
    belt.translate(0, baseY + 3.05 * WU, 0);
    trimParts.push(belt);

    const balcFloor = new THREE.BoxGeometry(3.8 * WU, 0.18 * WU, 1.35 * WU);
    balcFloor.translate(0, baseY + 3.12 * WU, D * 0.5 + 0.65 * WU);
    trimParts.push(balcFloor);
    const balcSnow = new THREE.BoxGeometry(3.85 * WU, 0.22 * WU, 0.24 * WU);
    balcSnow.translate(0, baseY + 4.18 * WU, D * 0.5 + 1.24 * WU);
    roofSnowParts.push(balcSnow);

    for (let bx = -1.8; bx <= 1.85; bx += 0.6) {
      const picket = new THREE.BoxGeometry(0.10 * WU, 0.92 * WU, 0.10 * WU);
      picket.translate(bx * WU, baseY + 3.62 * WU, D * 0.5 + 1.24 * WU);
      trimParts.push(picket);
    }

    // Steep overhanging alpine chalet roof + thick heavy snow blanket
    const halfW = W * 0.5 + 0.92 * WU;
    const slopeLen = Math.hypot(halfW, ridgeH + 0.28 * WU);
    const slopeAngle = Math.atan2(ridgeH + 0.28 * WU, halfW);
    for (const side of [-1, 1]) {
      const under = new THREE.BoxGeometry(slopeLen, 0.20 * WU, D + 1.50 * WU);
      under.rotateZ(-side * slopeAngle);
      under.translate(side * (halfW * 0.5), baseY + H + ridgeH * 0.5 - 0.08 * WU, 0);
      roofUnderParts.push(under);

      const snowSlab = new THREE.BoxGeometry(slopeLen + 0.22 * WU, 0.42 * WU, D + 1.66 * WU);
      snowSlab.rotateZ(-side * slopeAngle);
      snowSlab.translate(side * (halfW * 0.5), baseY + H + ridgeH * 0.5 + 0.20 * WU, 0);
      roofSnowParts.push(snowSlab);
    }
    const ridgeSnow = new THREE.CylinderGeometry(0.32 * WU, 0.34 * WU, D + 1.70 * WU, 8);
    ridgeSnow.rotateX(Math.PI * 0.5);
    ridgeSnow.translate(0, baseY + H + ridgeH + 0.40 * WU, 0);
    roofSnowParts.push(ridgeSnow);

    // Tall exterior stone chimney + thick snow cap
    const extChimney = new THREE.BoxGeometry(1.15 * WU, H + ridgeH + 0.8 * WU, 1.35 * WU);
    extChimney.translate(W * 0.5 + 0.42 * WU, baseY + (H + ridgeH) * 0.5, -0.8 * WU);
    stoneParts.push(extChimney);
    const extChimSnow = new THREE.BoxGeometry(1.36 * WU, 0.32 * WU, 1.56 * WU);
    extChimSnow.translate(W * 0.5 + 0.42 * WU, baseY + H + ridgeH + 0.56 * WU, -0.8 * WU);
    roofSnowParts.push(extChimSnow);

    const door = new THREE.BoxGeometry(1.30 * WU, 2.30 * WU, 0.14 * WU);
    door.translate(0, baseY + 1.15 * WU, D * 0.5 + 0.04 * WU);
    trimParts.push(door);

    for (const wx of [-2.45 * WU, 2.45 * WU]) {
      addWindow(windowParts, trimParts, wx, baseY + 1.70 * WU, D * 0.5 + 0.03 * WU, 1.28 * WU, 1.30 * WU, 0);
      addWindow(windowParts, trimParts, wx, baseY + 4.55 * WU, D * 0.5 + 0.03 * WU, 1.22 * WU, 1.26 * WU, 0);
    }
    addWindow(windowParts, trimParts, 0, baseY + 4.50 * WU, D * 0.5 + 0.03 * WU, 1.25 * WU, 1.80 * WU, 0);

    for (const wz of [-1.85 * WU, 1.55 * WU]) {
      addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.70 * WU, wz, 1.22 * WU, 1.26 * WU, Math.PI * 0.5);
      addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 4.55 * WU, wz, 1.18 * WU, 1.22 * WU, Math.PI * 0.5);
      addWindow(windowParts, trimParts, W * 0.5 + 0.03 * WU, baseY + 4.55 * WU, wz, 1.18 * WU, 1.22 * WU, Math.PI * 0.5);
    }

    archetypes.push({
      walls: mergeGeos(wallParts),
      roofUnder: mergeGeos(roofUnderParts),
      roofSnow: mergeGeos(roofSnowParts),
      stone: mergeGeos(stoneParts),
      trim: mergeGeos(trimParts),
      windows: mergeGeos(windowParts),
    });
  }

  return archetypes;
}

/**
 * Builds a snow-topped rustic wooden fence segment (wood posts/rails + snow strip on top rail).
 */
function buildSnowFenceGeometries(WU) {
  const woodParts = [];
  const snowParts = [];
  const segLen = 9.5 * WU;
  const postCount = 5;
  for (let i = 0; i < postCount; i++) {
    const px = -segLen * 0.5 + (i / (postCount - 1)) * segLen;
    const post = new THREE.BoxGeometry(0.14 * WU, 1.45 * WU, 0.14 * WU);
    post.translate(px, 0.45 * WU, 0);
    woodParts.push(post);

    const postSnow = new THREE.BoxGeometry(0.20 * WU, 0.14 * WU, 0.20 * WU);
    postSnow.translate(px, 1.22 * WU, 0);
    snowParts.push(postSnow);
  }
  for (const ry of [0.44 * WU, 0.90 * WU]) {
    const rail = new THREE.BoxGeometry(segLen + 0.10 * WU, 0.10 * WU, 0.07 * WU);
    rail.translate(0, ry, 0.08 * WU);
    woodParts.push(rail);
  }
  const railSnow = new THREE.BoxGeometry(segLen + 0.12 * WU, 0.11 * WU, 0.12 * WU);
  railSnow.translate(0, 0.99 * WU, 0.08 * WU);
  snowParts.push(railSnow);

  return {
    woodGeo: mergeGeos(woodParts),
    snowGeo: mergeGeos(snowParts),
  };
}

/**
 * Creates a GPU-driven volumetric multi-depth realistic snowfall system.
 * Renders 1,150 soft 6-point crystalline drifting snowflakes seamlessly wrapping
 * around the player's car with swirling winter wind, soft camera-proximity fade
 * (so NO giant blurry circles or square boxes ever appear!), and per-TOD tinting.
 */
function createRealisticSnowfallSystem({ WU, BASE_GROUND_Y, trackGeo, trackMat, rootGroup }) {
  const FLAKE_COUNT = 1150;
  const BOX_X = 82.0 * WU;
  const BOX_Y = 30.0 * WU;
  const BOX_Z = 118.0 * WU;

  const basePositions = new Float32Array(FLAKE_COUNT * 3);
  const aSize = new Float32Array(FLAKE_COUNT);
  const aSpeed = new Float32Array(FLAKE_COUNT);
  const aPhase = new Float32Array(FLAKE_COUNT);

  let seed = 88173;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < FLAKE_COUNT; i++) {
    basePositions[i * 3 + 0] = (rand() - 0.5) * BOX_X;
    basePositions[i * 3 + 1] = rand() * BOX_Y;
    basePositions[i * 3 + 2] = (rand() - 0.5) * BOX_Z;

    // 70% fine delicate distant powder flakes, 30% medium crisp drifting crystalline flakes
    const isMedium = rand() > 0.70;
    aSize[i] = isMedium ? 0.145 + rand() * 0.095 : 0.075 + rand() * 0.070;
    aSpeed[i] = (1.35 + rand() * 1.95) * WU;
    aPhase[i] = rand() * Math.PI * 2.0;
  }

  const geo = trackGeo(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.BufferAttribute(basePositions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));

  const uniforms = {
    uTime: { value: 0.0 },
    uAnchor: { value: new THREE.Vector3(0, BASE_GROUND_Y, 0) },
    uBoxSize: { value: new THREE.Vector3(BOX_X, BOX_Y, BOX_Z) },
    uWu: { value: WU },
    uBaseY: { value: BASE_GROUND_Y },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uColor: { value: new THREE.Color(0xf6faff) },
    uOpacity: { value: 0.88 },
  };

  const mat = trackMat(
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aSpeed;
        attribute float aPhase;

        uniform float uTime;
        uniform vec3 uAnchor;
        uniform vec3 uBoxSize;
        uniform float uWu;
        uniform float uBaseY;
        uniform float uPixelRatio;

        varying float vAlpha;
        varying float vSpin;
        varying float vCrystal;

        void main() {
          vec3 p = position;

          // Continuous wind drift + helical flutter sway + gravity fall
          float swayX = sin(uTime * 1.15 + aPhase) * 1.35 * uWu
                      + cos(uTime * 0.45 + aPhase * 1.7) * 0.90 * uWu;
          float swayZ = cos(uTime * 0.95 + aPhase * 1.3) * 1.10 * uWu;
          float windX = uTime * 1.45 * uWu;
          float fallY = uTime * aSpeed;

          // Wrap seamlessly around player anchor (shifted slightly ahead along -Z for driving camera)
          vec3 center = vec3(uAnchor.x, uBaseY + uBoxSize.y * 0.5, uAnchor.z - uBoxSize.z * 0.34);
          vec3 rel = vec3(p.x + windX + swayX, p.y - fallY, p.z + swayZ);
          rel -= center;
          rel = mod(rel + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldPos = center + rel;

          // Keep flakes above ground
          if (worldPos.y < uBaseY + 0.15 * uWu) {
            worldPos.y += uBoxSize.y;
          }

          vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
          float viewDist = max(0.0001, -mvPosition.z);

          // Perspective-attenuated delicate snowflake size clamped cleanly so no huge blobs appear!
          float ptSize = (aSize * uWu * 1120.0 * uPixelRatio) / viewDist;
          gl_PointSize = clamp(ptSize, 1.35 * uPixelRatio, 6.2 * uPixelRatio);

          // Smooth fade-out right in front of the lens AND near far box edge
          float nearFade = smoothstep(0.008, 0.032, viewDist);
          float farFade = 1.0 - smoothstep(uBoxSize.z * 0.55, uBoxSize.z * 0.88, viewDist);
          float groundFade = smoothstep(uBaseY + 0.1 * uWu, uBaseY + 1.4 * uWu, worldPos.y);
          float topFade = 1.0 - smoothstep(uBaseY + uBoxSize.y - 3.0 * uWu, uBaseY + uBoxSize.y, worldPos.y);

          vAlpha = nearFade * farFade * groundFade * topFade * (0.58 + 0.42 * fract(aPhase * 3.17));
          vSpin = aPhase + uTime * (0.85 + 0.6 * fract(aPhase * 5.71));
          vCrystal = smoothstep(2.4 * uPixelRatio, 5.2 * uPixelRatio, gl_PointSize);

          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;

        varying float vAlpha;
        varying float vSpin;
        varying float vCrystal;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float r = length(uv);
          if (r > 0.5) discard;

          // Rotate each flake gently as it flutters
          float cs = cos(vSpin);
          float sn = sin(vSpin);
          vec2 ruv = vec2(uv.x * cs - uv.y * sn, uv.x * sn + uv.y * cs);

          // Soft circular icy core
          float softDisc = exp(-r * r * 11.5);

          // Delicate 6-fold snow crystal silhouette for closer medium flakes (zero square edges!)
          float ang = atan(ruv.y, ruv.x);
          float sixArms = pow(abs(cos(ang * 3.0)), 6.0);
          float crystalMask = smoothstep(0.48, 0.14, r) * (0.36 + 0.64 * sixArms) + exp(-r * r * 26.0) * 0.72;

          float shape = mix(softDisc, clamp(crystalMask, 0.0, 1.0), vCrystal * 0.78);
          // Strict edge feather so point quad corners can never show
          float edgeGuard = smoothstep(0.50, 0.34, r);
          float alpha = shape * edgeGuard * vAlpha * uOpacity;

          if (alpha < 0.015) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    })
  );

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;
  rootGroup.add(points);

  return {
    points,
    update(elapsedTime, anchorX, anchorZ) {
      uniforms.uTime.value = elapsedTime;
      uniforms.uAnchor.value.set(anchorX, BASE_GROUND_Y, anchorZ);
    },
    applyTod(todKey) {
      if (todKey === 'night') {
        uniforms.uColor.value.setHex(0xd4e6ff);
        uniforms.uOpacity.value = 0.76;
      } else if (todKey === 'sunset') {
        uniforms.uColor.value.setHex(0xffeadd);
        uniforms.uOpacity.value = 0.84;
      } else if (todKey === 'dawn') {
        uniforms.uColor.value.setHex(0xf2f7fc);
        uniforms.uOpacity.value = 0.80;
      } else {
        uniforms.uColor.value.setHex(0xf8fbff);
        uniforms.uOpacity.value = 0.88;
      }
    },
  };
}

/**
 * Populates `hw-snow` with snow-covered alpine cottages, snow-topped yard fences,
 * smooth roadside snowbank mounds, snow-dusted pine/forest trees (with strict house
 * clearance), and GPU crystalline snowfall — with ZERO giant grey mountain blobs!
 */
export function populateSnowVillageWorld({
  WU,
  BASE_GROUND_Y,
  roadHalfWidthM,
  FLANK_START_OFFSET_M,
  TOTAL_WINDOW_WU,
  currentTimeOfDay,
  initPal,
  biomeTerrainTex,
  snowNormalMap,
  sampleFlankTerrainHeightM,
  trackGeo,
  trackMat,
  trackTex,
  registerWrappedInstances,
  registerNormalizedGlbAssembly,
  reactiveEmissiveMaterials,
  isDisposedRef,
  rootGroup,
  loadNormalizedSnowDustedPinePack,
  loadNormalizedSnowDustedForestTreePack,
}) {
  let sSeed = 8831;
  const sRand = () => {
    sSeed = (sSeed * 16807) % 2147483647;
    return (sSeed - 1) / 2147483646;
  };

  // -------------------------------------------------------------------------
  // 1. SNOW-COVERED ALPINE COTTAGES & WINTER HOUSES ("Snow-Covered Houses")
  // -------------------------------------------------------------------------
  const archetypes = buildSnowCoveredCottageArchetypes(WU);
  const wallTex = trackTex(createAlpineWallTexture());
  const winTex = trackTex(createWarmWinterWindowTexture());
  const winEmissiveTex = trackTex(createWarmWinterWindowEmissiveTexture());

  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTex,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.24,
    })
  );
  const roofUnderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b3532,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.20,
    })
  );
  // Thick bright matte powder snow sitting on every roof, porch, dormer & chimney!
  const roofSnowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      map: biomeTerrainTex,
      normalMap: snowNormalMap || null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.32,
    })
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a7e84,
      map: wallTex,
      roughness: 0.90,
      metalness: 0.02,
      envMapIntensity: 0.20,
    })
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b3628,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.18,
    })
  );
  // Cozy warm glowing windows (soft warm interior glow even in crisp snowy daylight!)
  const windowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdfd8cc,
      map: winTex,
      emissive: new THREE.Color(0xffcf82),
      emissiveMap: winEmissiveTex,
      emissiveIntensity:
        currentTimeOfDay === 'night' ? 1.75 : initPal.lightsActive ? 1.15 : 0.42,
      roughness: 0.20,
      metalness: 0.12,
      envMapIntensity: 0.72,
    })
  );
  reactiveEmissiveMaterials.push({
    mat: windowMat,
    activeIntensity: 1.75,
    duskIntensity: 1.15,
    dayIntensity: 0.42,
    partTag: 'snow_cottage_windows',
  });

  const wallTints = [
    0xe6dfd2, // warm winter cream plaster
    0xc8b298, // cozy alpine cedar-tan
    0xd8dde2, // pale frost-stone grey
    0xd4c2ae, // warm timber-sandstone
    0xc9cfc4, // muted winter pine-sage
  ];

  const houseSpecs = [
    { side: -1, latM: 25, zM: -72, type: 0, yaw: 0.34, sc: 1.02, fence: true },
    { side: 1, latM: 34, zM: -145, type: 1, yaw: -0.40, sc: 1.04, fence: true },
    { side: 1, latM: 52, zM: -175, type: 0, yaw: -0.68, sc: 0.96, fence: false },
    { side: -1, latM: 42, zM: -260, type: 2, yaw: 0.48, sc: 1.06, fence: true },
    { side: 1, latM: 28, zM: -355, type: 0, yaw: -0.26, sc: 1.00, fence: true },
    { side: -1, latM: 32, zM: -440, type: 1, yaw: 0.56, sc: 1.04, fence: true },
    { side: 1, latM: 48, zM: -535, type: 2, yaw: -0.52, sc: 1.06, fence: false },
    { side: -1, latM: 26, zM: -625, type: 0, yaw: 0.42, sc: 0.98, fence: true },
    { side: 1, latM: 33, zM: -710, type: 1, yaw: -0.34, sc: 1.02, fence: true },
    { side: -1, latM: 48, zM: -805, type: 2, yaw: 0.64, sc: 1.05, fence: false },
    { side: 1, latM: 26, zM: -885, type: 0, yaw: -0.44, sc: 0.98, fence: true },
    { side: -1, latM: 35, zM: -975, type: 2, yaw: 0.28, sc: 1.04, fence: true },
    { side: 1, latM: 44, zM: -1065, type: 0, yaw: -0.58, sc: 1.02, fence: false },
    { side: -1, latM: 30, zM: -1140, type: 1, yaw: 0.36, sc: 1.00, fence: true },
  ];

  const byType = [[], [], []];
  const houseKeepoutZones = [];
  const fencePlacements = [];

  for (let i = 0; i < houseSpecs.length; i++) {
    const hs = houseSpecs[i];
    const absLatM = roadHalfWidthM + hs.latM;
    const hz = hs.zM * WU;
    const distFromFlankM = Math.max(0, absLatM - FLANK_START_OFFSET_M);
    const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, hz, hs.side);
    const baseYaw = hs.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;

    byType[hs.type].push({
      x: hs.side * absLatM * WU,
      y: BASE_GROUND_Y + groundLiftM * WU,
      z: hz,
      rx: 0,
      ry: baseYaw + hs.yaw,
      rz: 0,
      sx: hs.sc,
      sy: hs.sc,
      sz: hs.sc,
      wallHex: wallTints[i % wallTints.length],
    });
    houseKeepoutZones.push({
      xM: hs.side * absLatM,
      zM: hs.zM,
      rM: hs.type === 1 ? 15.5 : 13.0,
    });

    if (hs.fence) {
      const fLatM = absLatM - 8.2;
      const fDistM = Math.max(0, fLatM - FLANK_START_OFFSET_M);
      const fGroundM = sampleFlankTerrainHeightM(fDistM, hz, hs.side);
      fencePlacements.push({
        x: hs.side * fLatM * WU,
        y: BASE_GROUND_Y + fGroundM * WU,
        z: hz,
        rx: 0,
        ry: Math.PI * 0.5 + (sRand() - 0.5) * 0.14,
        rz: 0,
        sx: 1.0,
        sy: 1.0,
        sz: 1.0,
      });
    }
  }

  const tmpCol = new THREE.Color();
  for (let tIdx = 0; tIdx < archetypes.length; tIdx++) {
    const list = byType[tIdx];
    if (list.length === 0) continue;
    const arch = archetypes[tIdx];
    trackGeo(arch.walls);
    trackGeo(arch.roofUnder);
    trackGeo(arch.roofSnow);
    trackGeo(arch.stone);
    trackGeo(arch.trim);
    trackGeo(arch.windows);

    const wallInst = new THREE.InstancedMesh(arch.walls, wallMat, list.length);
    for (let i = 0; i < list.length; i++) {
      wallInst.setColorAt(i, tmpCol.setHex(list[i].wallHex));
    }
    if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;

    registerWrappedInstances(wallInst, list, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(arch.roofUnder, roofUnderMat, list.length), list, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(arch.roofSnow, roofSnowMat, list.length), list, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(arch.stone, stoneMat, list.length), list, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(arch.trim, trimMat, list.length), list, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(arch.windows, windowMat, list.length), list, false, { exemptOverhead: true });
  }

  if (fencePlacements.length > 0) {
    const { woodGeo, snowGeo } = buildSnowFenceGeometries(WU);
    trackGeo(woodGeo);
    trackGeo(snowGeo);
    registerWrappedInstances(new THREE.InstancedMesh(woodGeo, trimMat, fencePlacements.length), fencePlacements, false, { exemptOverhead: true });
    registerWrappedInstances(new THREE.InstancedMesh(snowGeo, roofSnowMat, fencePlacements.length), fencePlacements, false, { exemptOverhead: true });
  }

  // -------------------------------------------------------------------------
  // 2. SOFT PLOWED ROADSIDE SNOWBANKS (Matte Soft Powder — Zero Sparkle!)
  // -------------------------------------------------------------------------
  const driftGeo = trackGeo(new THREE.SphereGeometry(1.0 * WU, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const driftPos = driftGeo.attributes.position;
  for (let i = 0; i < driftPos.count; i++) {
    const dx = driftPos.getX(i);
    const dy = driftPos.getY(i);
    const dz = driftPos.getZ(i);
    const wave = 1.0 + 0.12 * Math.sin((dx * 3.0) / WU + (dz * 2.2) / WU);
    driftPos.setXYZ(i, dx * 2.6 * wave, dy * 0.88, dz * 7.4 * wave);
  }
  driftGeo.computeVertexNormals();

  const snowDriftMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6faff,
      map: biomeTerrainTex,
      normalMap: snowNormalMap || null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.28,
    })
  );

  const isInsideHouse = (xM, zM, padM = 0) => {
    for (let k = 0; k < houseKeepoutZones.length; k++) {
      const hz = houseKeepoutZones[k];
      const dx = xM - hz.xM;
      let dz = Math.abs(zM - hz.zM);
      if (dz > 600) dz = 1200 - dz;
      const rad = hz.rM + padM;
      if (dx * dx + dz * dz < rad * rad) return true;
    }
    return false;
  };

  const snowDriftPlacements = [];
  for (let i = 0; i < 56; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latM = roadHalfWidthM + 4.6 + sRand() * 11.5;
    const zM = -(i / 56) * 1200.0 - sRand() * 12.0;
    if (isInsideHouse(side * latM, zM, -2.5)) continue;
    const sz = zM * WU;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, sz, side) - 0.30;
    snowDriftPlacements.push({
      x: side * latM * WU,
      y: BASE_GROUND_Y + hillLiftM * WU,
      z: sz,
      rx: 0,
      ry: (sRand() - 0.5) * 0.24,
      rz: 0,
      sx: 0.85 + sRand() * 0.85,
      sy: 0.65 + sRand() * 0.75,
      sz: 0.90 + sRand() * 1.15,
    });
  }
  if (snowDriftPlacements.length > 0) {
    registerWrappedInstances(
      new THREE.InstancedMesh(driftGeo, snowDriftMat, snowDriftPlacements.length),
      snowDriftPlacements,
      false,
      { exemptOverhead: true }
    );
  }

  // -------------------------------------------------------------------------
  // 3. SNOW-DUSTED CONIFER & ALPINE TREE GROVES (Never Clipping Houses!)
  // -------------------------------------------------------------------------
  const makeSafeSnowTree = (minLat, maxLat, minScale, maxScale, forcedSide) => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const side = forcedSide !== null ? forcedSide : sRand() > 0.5 ? 1 : -1;
      const latM = roadHalfWidthM + minLat + sRand() * (maxLat - minLat);
      const zM = -sRand() * 1200.0;
      if (isInsideHouse(side * latM, zM, 2.5)) continue;
      const tz = zM * WU;
      const sc = minScale + sRand() * (maxScale - minScale);
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.45;
      return {
        x: side * latM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: tz,
        rx: 0,
        ry: sRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc * (0.94 + sRand() * 0.24),
        sz: sc,
      };
    }
    return null;
  };

  const snowPinePlacements = [];
  for (let i = 0; i < 16; i++) {
    const p = makeSafeSnowTree(4.6, 15.5, 0.80, 1.32, i % 2 === 0 ? -1 : 1);
    if (p) snowPinePlacements.push(p);
  }
  for (let i = 0; i < 24; i++) {
    const p = makeSafeSnowTree(18.0, 74.0, 0.94, 1.72, i % 2 === 0 ? -1 : 1);
    if (p) snowPinePlacements.push(p);
  }

  const snowForestPlacements = [];
  for (let i = 0; i < 26; i++) {
    const p = makeSafeSnowTree(8.5, 64.0, 0.80, 1.44, i % 2 === 0 ? -1 : 1);
    if (p) snowForestPlacements.push(p);
  }

  loadNormalizedSnowDustedPinePack().then((pack) => {
    if (isDisposedRef.current || !pack || !pack.parts) return;
    registerNormalizedGlbAssembly(pack.parts, snowPinePlacements, true);
  });
  loadNormalizedSnowDustedForestTreePack().then((pack) => {
    if (isDisposedRef.current || !pack || !pack.parts) return;
    registerNormalizedGlbAssembly(pack.parts, snowForestPlacements, true);
  });

  // -------------------------------------------------------------------------
  // 4. VOLUMETRIC CRYSTALLINE 6-POINT SNOWFALL (GPU-DRIVEN, ZERO BOXES!)
  // -------------------------------------------------------------------------
  const snowfallSystem = createRealisticSnowfallSystem({
    WU,
    BASE_GROUND_Y,
    trackGeo,
    trackMat,
    rootGroup,
  });
  snowfallSystem.applyTod(currentTimeOfDay);

  return { snowfallSystem };
}
