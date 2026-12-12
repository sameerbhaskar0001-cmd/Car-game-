import * as THREE from 'three';

/**
 * PineMeadowEnvironment.js
 * ---------------------------------------------------------------------------
 * Transforms `hw-pine` into a sunlit open alpine meadow ("khali maidan") with:
 *  - Dense instanced 3D curved meadow grass tufts & subtle wildflower clusters
 *  - Scattered realistic countryside cottages & houses inspired by Dreamcore
 *    Village cottage silhouettes, re-graded into natural weathered stucco,
 *    timber, stone, terracotta & slate PBR materials with warm night windows
 *  - Rustic wooden pasture fences around homesteads
 *  - Scenic open-meadow groupings of the 3 photogrammetry tree packs
 *    (`pine_tree.glb`, `forest_tree_01.glb`, `forest_trees_scene.glb`) with
 *    guaranteed clearance around every cottage and road verge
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
  let hasColor = true;
  for (let i = 0; i < valid.length; i++) {
    totalVerts += valid[i].attributes.position.count;
    if (!valid[i].attributes.color) hasColor = false;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  const colArr = hasColor ? new Float32Array(totalVerts * 3) : null;

  let vOffset = 0;
  for (let i = 0; i < valid.length; i++) {
    const g = valid[i];
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    const c = g.attributes.color;
    const count = p.count;

    posArr.set(p.array, vOffset * 3);
    normArr.set(n.array, vOffset * 3);
    uvArr.set(u.array, vOffset * 2);
    if (colArr && c) {
      colArr.set(c.array, vOffset * 3);
    }
    vOffset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  if (colArr) {
    out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Generates weathered countryside stucco/plaster texture with subtle trowel grain & timber wear.
 */
function createStuccoWallTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e6e0d4';
  ctx.fillRect(0, 0, size, size);

  let s = 31415;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Soft plaster mottling
  for (let i = 0; i < 240; i++) {
    const r = 8 + rand() * 24;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,244,0.14)' : 'rgba(130,120,104,0.10)';
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral grain & subtle rain streaks near bottom
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(72,64,54,0.09)';
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
  }

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, 'rgba(65,58,48,0.16)');
  grad.addColorStop(0.22, 'rgba(0,0,0,0.0)');
  grad.addColorStop(0.84, 'rgba(0,0,0,0.0)');
  grad.addColorStop(1.0, 'rgba(58,52,44,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates weathered slate/terracotta overlapping roof shingle tile texture.
 */
function createRoofShingleTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c8c4be';
  ctx.fillRect(0, 0, size, size);

  let s = 27182;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const rows = 12;
  const cols = 8;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const xOff = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + xOff;
      const shade = 178 + Math.floor((rand() - 0.5) * 42);
      ctx.fillStyle = `rgb(${shade}, ${shade - 3}, ${shade - 6})`;
      ctx.fillRect(x + 1, y + 1, colW - 2, rowH - 2);
      // Shingle underside shadow lap
      ctx.fillStyle = 'rgba(24, 20, 18, 0.34)';
      ctx.fillRect(x, y + rowH - 3, colW, 3);
      // Vertical tile gap
      ctx.fillStyle = 'rgba(24, 20, 18, 0.24)';
      ctx.fillRect(x, y, 1.5, rowH);
    }
  }

  // Subtle moss & weathering speckles
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rand() > 0.7 ? 'rgba(84,104,68,0.12)' : 'rgba(30,26,24,0.10)';
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates multi-pane cottage window texture (warm interior reflection + crisp wooden muntins).
 */
function createCottageWindowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Deep reflective interior glass gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0.0, '#44586a');
  grad.addColorStop(0.5, '#2b3a48');
  grad.addColorStop(1.0, '#1e2833');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle diagonal sky reflection sheen
  ctx.fillStyle = 'rgba(210, 232, 248, 0.18)';
  ctx.beginPath();
  ctx.moveTo(14, 12);
  ctx.lineTo(62, 12);
  ctx.lineTo(18, 84);
  ctx.lineTo(14, 62);
  ctx.closePath();
  ctx.fill();

  // Warm wood outer frame + inner cross muntins
  ctx.fillStyle = '#3d2f24';
  ctx.fillRect(0, 0, size, 10);
  ctx.fillRect(0, size - 10, size, 10);
  ctx.fillRect(0, 0, 10, size);
  ctx.fillRect(size - 10, 0, 10, size);
  ctx.fillRect(size * 0.5 - 3, 0, 6, size);
  ctx.fillRect(0, size * 0.5 - 3, size, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates matching warm cottage window emissive map (strictly lights glass panes, not wooden mullions).
 */
function createCottageWindowEmissiveTexture() {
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
    [11, 67, 50, 50],
    [67, 67, 50, 50],
  ];
  for (let i = 0; i < panes.length; i++) {
    const [x, y, w, h] = panes[i];
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0.0, '#ffe3a8');
    g.addColorStop(0.6, '#f4b562');
    g.addColorStop(1.0, '#b86d2a');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a rich multi-blade arched 3D meadow grass tuft + a subtle wildflower cluster geometry.
 * Every blade uses 3 vertical segments with organic curvature and bottom-to-top AO vertex colors.
 */
function buildMeadowGrassGeometries(WU) {
  const positions = [];
  const colors = [];
  const indices = [];

  const bladeCount = 11;
  let s = 9941;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2.0 + (rand() - 0.5) * 0.42;
    const ringRadius = (0.08 + rand() * 0.42) * WU;
    const ox = Math.cos(angle) * ringRadius;
    const oz = Math.sin(angle) * ringRadius;

    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const perpX = -dirZ;
    const perpZ = dirX;

    const height = (0.58 + rand() * 0.52) * WU;
    const baseHalfW = (0.055 + rand() * 0.032) * WU;
    const archOut = (0.24 + rand() * 0.34) * WU;
    const bladeShade = 0.86 + rand() * 0.28;

    const vBase = positions.length / 3;

    // Row 0 (root sunk slightly into ground), Row 1 (mid), Row 2 (upper), Row 3 (pointed tip)
    const levels = [
      { t: 0.0, w: 1.0, y: -0.05 * WU, out: 0.0, c: [0.38, 0.48, 0.30] },
      { t: 0.38, w: 0.78, y: height * 0.40, out: archOut * 0.24, c: [0.64, 0.78, 0.44] },
      { t: 0.74, w: 0.42, y: height * 0.78, out: archOut * 0.64, c: [0.90, 1.04, 0.58] },
    ];

    for (let l = 0; l < levels.length; l++) {
      const lv = levels[l];
      const hw = baseHalfW * lv.w;
      const cx = ox + dirX * lv.out;
      const cz = oz + dirZ * lv.out;

      positions.push(cx - perpX * hw, lv.y, cz - perpZ * hw);
      colors.push(lv.c[0] * bladeShade, lv.c[1] * bladeShade, lv.c[2] * bladeShade);

      positions.push(cx + perpX * hw, lv.y, cz + perpZ * hw);
      colors.push(lv.c[0] * bladeShade, lv.c[1] * bladeShade, lv.c[2] * bladeShade);
    }

    // Pointed tip vertex
    positions.push(ox + dirX * archOut, height, oz + dirZ * archOut);
    colors.push(1.04 * bladeShade, 1.18 * bladeShade, 0.70 * bladeShade);

    // 2 quads + 1 top triangle
    indices.push(vBase + 0, vBase + 1, vBase + 2);
    indices.push(vBase + 1, vBase + 3, vBase + 2);
    indices.push(vBase + 2, vBase + 3, vBase + 4);
    indices.push(vBase + 3, vBase + 5, vBase + 4);
    indices.push(vBase + 4, vBase + 5, vBase + 6);
  }

  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  grassGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  grassGeo.setIndex(indices);
  grassGeo.computeVertexNormals();
  grassGeo.computeBoundingSphere();

  // Subtle wildflower / meadow clover blossom cluster (5 tiny elevated petals per tuft)
  const fParts = [];
  for (let i = 0; i < 5; i++) {
    const fa = (i / 5) * Math.PI * 2 + 0.35;
    const fr = (0.18 + (i % 2) * 0.24) * WU;
    const fh = (0.42 + (i % 3) * 0.14) * WU;
    const petal = new THREE.OctahedronGeometry(0.085 * WU, 0);
    petal.scale(1.15, 0.65, 1.15);
    petal.translate(Math.cos(fa) * fr, fh, Math.sin(fa) * fr);
    fParts.push(petal);
  }
  const flowerGeo = mergeGeos(fParts);

  return { grassGeo, flowerGeo };
}

/**
 * Helper to create a triangular gable prism roof (ExtrudeGeometry) sitting centered on X/Z,
 * spanning width W (along X), roof height H (along Y), and length D (along Z).
 */
function createGableRoofGeometry(width, ridgeHeight, depth) {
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
 * Builds 3 distinct composite multi-part realistic countryside cottage archetypes inspired by
 * Dreamcore Village cottages (cozy proportions, pitched roofs, chimneys, porches, shutters),
 * separated cleanly by PBR material role so all houses draw in just 5 InstancedMeshes per type!
 */
function buildRealisticCottageArchetypes(WU) {
  const archetypes = [];

  // Helper to build a framed recessed window pane on a given wall face
  const addWindow = (windowParts, trimParts, x, y, z, w, h, rotY = 0) => {
    const pane = new THREE.BoxGeometry(w, h, 0.08 * WU);
    if (rotY) pane.rotateY(rotY);
    pane.translate(x, y, z);
    windowParts.push(pane);

    // Outer wooden windowsill & lintel header
    const sill = new THREE.BoxGeometry(w + 0.22 * WU, 0.12 * WU, 0.22 * WU);
    if (rotY) sill.rotateY(rotY);
    sill.translate(x, y - h * 0.5 - 0.05 * WU, z);
    trimParts.push(sill);

    const lintel = new THREE.BoxGeometry(w + 0.18 * WU, 0.10 * WU, 0.16 * WU);
    if (rotY) lintel.rotateY(rotY);
    lintel.translate(x, y + h * 0.5 + 0.04 * WU, z);
    trimParts.push(lintel);
  };

  // --- ARCHETYPE 0: COZY ALPINE GABLE COTTAGE (Classic Dreamcore Silhouette, Realistic Materials) ---
  {
    const wallParts = [];
    const roofParts = [];
    const stoneParts = [];
    const trimParts = [];
    const windowParts = [];

    const W = 7.4 * WU;
    const H = 3.6 * WU;
    const D = 6.2 * WU;
    const ridgeH = 2.8 * WU;
    const baseY = 0.45 * WU;

    // Deep grounded stone foundation plinth (-1.5m below origin up to +0.45m so zero floating on slopes!)
    const plinth = new THREE.BoxGeometry(W + 0.35 * WU, 1.95 * WU, D + 0.35 * WU);
    plinth.translate(0, -0.525 * WU, 0);
    stoneParts.push(plinth);

    // Main stucco wall body + triangular gable wall fill under the roof eaves
    const mainWall = new THREE.BoxGeometry(W, H, D);
    mainWall.translate(0, baseY + H * 0.5, 0);
    wallParts.push(mainWall);

    const gableFill = createGableRoofGeometry(W - 0.06 * WU, ridgeH - 0.08 * WU, D - 0.06 * WU);
    gableFill.translate(0, baseY + H, 0);
    wallParts.push(gableFill);

    // Overhanging pitched roof slabs (two angled slopes + ridge beam so eaves look crisp & real!)
    const halfW = W * 0.5 + 0.65 * WU;
    const slopeLen = Math.hypot(halfW, ridgeH + 0.22 * WU);
    const slopeAngle = Math.atan2(ridgeH + 0.22 * WU, halfW);
    for (const side of [-1, 1]) {
      const slope = new THREE.BoxGeometry(slopeLen, 0.22 * WU, D + 1.15 * WU);
      slope.rotateZ(-side * slopeAngle);
      slope.translate(side * (halfW * 0.5), baseY + H + (ridgeH * 0.5) - 0.04 * WU, 0);
      roofParts.push(slope);
    }
    const ridgeCap = new THREE.BoxGeometry(0.32 * WU, 0.24 * WU, D + 1.20 * WU);
    ridgeCap.translate(0, baseY + H + ridgeH + 0.14 * WU, 0);
    roofParts.push(ridgeCap);

    // Stone & brick chimney stack rising cleanly through roof slope
    const chimney = new THREE.BoxGeometry(0.95 * WU, 2.9 * WU, 0.95 * WU);
    chimney.translate(W * 0.26, baseY + H + 1.65 * WU, -D * 0.18);
    stoneParts.push(chimney);
    const chimneyCap = new THREE.BoxGeometry(1.18 * WU, 0.20 * WU, 1.18 * WU);
    chimneyCap.translate(W * 0.26, baseY + H + 3.12 * WU, -D * 0.18);
    stoneParts.push(chimneyCap);

    // Front wooden porch awning + 2 timber posts + stone front step + recessed oak door
    const porchRoof = new THREE.BoxGeometry(2.6 * WU, 0.16 * WU, 1.65 * WU);
    porchRoof.rotateX(0.24);
    porchRoof.translate(0, baseY + 2.55 * WU, D * 0.5 + 0.72 * WU);
    roofParts.push(porchRoof);

    for (const sx of [-1.05 * WU, 1.05 * WU]) {
      const post = new THREE.BoxGeometry(0.16 * WU, 2.45 * WU, 0.16 * WU);
      post.translate(sx, baseY + 1.22 * WU, D * 0.5 + 1.32 * WU);
      trimParts.push(post);
    }
    const step = new THREE.BoxGeometry(2.5 * WU, 0.45 * WU, 1.55 * WU);
    step.translate(0, 0.20 * WU, D * 0.5 + 0.72 * WU);
    stoneParts.push(step);

    const door = new THREE.BoxGeometry(1.15 * WU, 2.20 * WU, 0.12 * WU);
    door.translate(0, baseY + 1.10 * WU, D * 0.5 + 0.04 * WU);
    trimParts.push(door);

    // Corner timber half-beam accents
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cornerPost = new THREE.BoxGeometry(0.22 * WU, H + 0.08 * WU, 0.22 * WU);
        cornerPost.translate(sx * (W * 0.5), baseY + H * 0.5, sz * (D * 0.5));
        trimParts.push(cornerPost);
      }
    }

    // Multi-pane cottage windows (front, gable attic, left & right sides, rear)
    addWindow(windowParts, trimParts, -2.15 * WU, baseY + 1.85 * WU, D * 0.5 + 0.03 * WU, 1.15 * WU, 1.25 * WU, 0);
    addWindow(windowParts, trimParts, 2.15 * WU, baseY + 1.85 * WU, D * 0.5 + 0.03 * WU, 1.15 * WU, 1.25 * WU, 0);
    addWindow(windowParts, trimParts, 0, baseY + H + 1.15 * WU, D * 0.5 + 0.02 * WU, 0.92 * WU, 0.92 * WU, 0);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.85 * WU, 0.9 * WU, 1.15 * WU, 1.22 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.85 * WU, -1.2 * WU, 1.15 * WU, 1.22 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, W * 0.5 + 0.03 * WU, baseY + 1.85 * WU, 0.9 * WU, 1.15 * WU, 1.22 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, W * 0.5 + 0.03 * WU, baseY + 1.85 * WU, -1.2 * WU, 1.15 * WU, 1.22 * WU, Math.PI * 0.5);

    archetypes.push({
      walls: mergeGeos(wallParts),
      roofs: mergeGeos(roofParts),
      stone: mergeGeos(stoneParts),
      trim: mergeGeos(trimParts),
      windows: mergeGeos(windowParts),
    });
  }

  // --- ARCHETYPE 1: L-SHAPED COUNTRYSIDE FARMHOUSE WITH SIDE ANNEX & DORMER ---
  {
    const wallParts = [];
    const roofParts = [];
    const stoneParts = [];
    const trimParts = [];
    const windowParts = [];

    const W = 9.4 * WU;
    const H = 3.8 * WU;
    const D = 6.6 * WU;
    const ridgeH = 3.0 * WU;
    const baseY = 0.50 * WU;

    // Grounded stone base for main house + side annex
    const plinthMain = new THREE.BoxGeometry(W + 0.35 * WU, 2.0 * WU, D + 0.35 * WU);
    plinthMain.translate(0, -0.50 * WU, 0);
    stoneParts.push(plinthMain);

    const wingW = 4.2 * WU;
    const wingH = 3.0 * WU;
    const wingD = 4.8 * WU;
    const wingX = W * 0.5 + wingW * 0.5 - 0.25 * WU;
    const plinthWing = new THREE.BoxGeometry(wingW + 0.30 * WU, 2.0 * WU, wingD + 0.30 * WU);
    plinthWing.translate(wingX, -0.50 * WU, 0.35 * WU);
    stoneParts.push(plinthWing);

    // Main body + gable fill
    const body = new THREE.BoxGeometry(W, H, D);
    body.translate(0, baseY + H * 0.5, 0);
    wallParts.push(body);

    const gable = createGableRoofGeometry(D - 0.06 * WU, ridgeH - 0.08 * WU, W - 0.06 * WU);
    gable.rotateY(Math.PI * 0.5);
    gable.translate(0, baseY + H, 0);
    wallParts.push(gable);

    // Main overhanging pitched roof (ridge along X)
    const halfD = D * 0.5 + 0.65 * WU;
    const slopeLen = Math.hypot(halfD, ridgeH + 0.20 * WU);
    const slopeAngle = Math.atan2(ridgeH + 0.20 * WU, halfD);
    for (const side of [-1, 1]) {
      const slope = new THREE.BoxGeometry(W + 1.15 * WU, 0.22 * WU, slopeLen);
      slope.rotateX(side * slopeAngle);
      slope.translate(0, baseY + H + ridgeH * 0.5 - 0.05 * WU, side * (halfD * 0.5));
      roofParts.push(slope);
    }
    const ridgeCap = new THREE.BoxGeometry(W + 1.22 * WU, 0.24 * WU, 0.32 * WU);
    ridgeCap.translate(0, baseY + H + ridgeH + 0.14 * WU, 0);
    roofParts.push(ridgeCap);

    // Side wing annex body + pitched lean-to roof
    const wingBody = new THREE.BoxGeometry(wingW, wingH, wingD);
    wingBody.translate(wingX, baseY + wingH * 0.5, 0.35 * WU);
    wallParts.push(wingBody);

    const wingRoof = new THREE.BoxGeometry(wingW + 0.85 * WU, 0.20 * WU, wingD + 0.85 * WU);
    wingRoof.rotateZ(-0.26);
    wingRoof.translate(wingX + 0.15 * WU, baseY + wingH + 0.45 * WU, 0.35 * WU);
    roofParts.push(wingRoof);

    // Roof dormer facing front (+Z)
    const dormerBody = new THREE.BoxGeometry(2.0 * WU, 1.35 * WU, 1.6 * WU);
    dormerBody.translate(-1.6 * WU, baseY + H + 1.05 * WU, D * 0.28);
    wallParts.push(dormerBody);
    const dormerRoof = createGableRoofGeometry(2.45 * WU, 0.85 * WU, 2.05 * WU);
    dormerRoof.translate(-1.6 * WU, baseY + H + 1.72 * WU, D * 0.30);
    roofParts.push(dormerRoof);
    addWindow(windowParts, trimParts, -1.6 * WU, baseY + H + 1.08 * WU, D * 0.28 + 0.82 * WU, 0.96 * WU, 0.88 * WU, 0);

    // Chimney
    const chimney = new THREE.BoxGeometry(1.0 * WU, 3.2 * WU, 1.0 * WU);
    chimney.translate(-W * 0.28, baseY + H + 1.8 * WU, -D * 0.14);
    stoneParts.push(chimney);

    // Covered timber porch deck + beams on front
    const door = new THREE.BoxGeometry(1.22 * WU, 2.30 * WU, 0.14 * WU);
    door.translate(1.4 * WU, baseY + 1.15 * WU, D * 0.5 + 0.04 * WU);
    trimParts.push(door);

    const barnDoor = new THREE.BoxGeometry(1.95 * WU, 2.35 * WU, 0.14 * WU);
    barnDoor.translate(wingX, baseY + 1.18 * WU, 0.35 * WU + wingD * 0.5 + 0.04 * WU);
    trimParts.push(barnDoor);

    const fascia = new THREE.BoxGeometry(W + 0.25 * WU, 0.18 * WU, 0.18 * WU);
    fascia.translate(0, baseY + H - 0.10 * WU, D * 0.5 + 0.06 * WU);
    trimParts.push(fascia);

    // Windows across front, back & side
    addWindow(windowParts, trimParts, -2.8 * WU, baseY + 1.95 * WU, D * 0.5 + 0.03 * WU, 1.30 * WU, 1.32 * WU, 0);
    addWindow(windowParts, trimParts, -0.5 * WU, baseY + 1.95 * WU, D * 0.5 + 0.03 * WU, 1.30 * WU, 1.32 * WU, 0);
    addWindow(windowParts, trimParts, 3.2 * WU, baseY + 1.95 * WU, D * 0.5 + 0.03 * WU, 1.18 * WU, 1.25 * WU, 0);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.95 * WU, 0.8 * WU, 1.25 * WU, 1.25 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.95 * WU, -1.4 * WU, 1.25 * WU, 1.25 * WU, Math.PI * 0.5);
    addWindow(windowParts, trimParts, wingX + wingW * 0.5 + 0.03 * WU, baseY + 1.65 * WU, 0.35 * WU, 1.15 * WU, 1.12 * WU, Math.PI * 0.5);

    archetypes.push({
      walls: mergeGeos(wallParts),
      roofs: mergeGeos(roofParts),
      stone: mergeGeos(stoneParts),
      trim: mergeGeos(trimParts),
      windows: mergeGeos(windowParts),
    });
  }

  // --- ARCHETYPE 2: TWO-STORY ALPINE MEADOW HOUSE / CHALET VILLA ---
  {
    const wallParts = [];
    const roofParts = [];
    const stoneParts = [];
    const trimParts = [];
    const windowParts = [];

    const W = 8.4 * WU;
    const H = 6.2 * WU;
    const D = 7.4 * WU;
    const ridgeH = 3.2 * WU;
    const baseY = 0.55 * WU;

    // Grounded stone lower foundation plinth
    const plinth = new THREE.BoxGeometry(W + 0.40 * WU, 2.1 * WU, D + 0.40 * WU);
    plinth.translate(0, -0.50 * WU, 0);
    stoneParts.push(plinth);

    // Two-story main wall volume + gable
    const body = new THREE.BoxGeometry(W, H, D);
    body.translate(0, baseY + H * 0.5, 0);
    wallParts.push(body);

    const gable = createGableRoofGeometry(W - 0.06 * WU, ridgeH - 0.08 * WU, D - 0.06 * WU);
    gable.translate(0, baseY + H, 0);
    wallParts.push(gable);

    // Mid-floor horizontal timber belt course & balcony ledge
    const beltFront = new THREE.BoxGeometry(W + 0.24 * WU, 0.22 * WU, D + 0.24 * WU);
    beltFront.translate(0, baseY + 3.15 * WU, 0);
    trimParts.push(beltFront);

    // Timber upper balcony railing on front face
    const balcFloor = new THREE.BoxGeometry(3.8 * WU, 0.18 * WU, 1.35 * WU);
    balcFloor.translate(0, baseY + 3.22 * WU, D * 0.5 + 0.65 * WU);
    trimParts.push(balcFloor);
    const balcRail = new THREE.BoxGeometry(3.8 * WU, 0.12 * WU, 0.12 * WU);
    balcRail.translate(0, baseY + 4.18 * WU, D * 0.5 + 1.24 * WU);
    trimParts.push(balcRail);
    for (let bx = -1.8; bx <= 1.85; bx += 0.6) {
      const picket = new THREE.BoxGeometry(0.10 * WU, 0.92 * WU, 0.10 * WU);
      picket.translate(bx * WU, baseY + 3.72 * WU, D * 0.5 + 1.24 * WU);
      trimParts.push(picket);
    }

    // Overhanging steep chalet gable roof
    const halfW = W * 0.5 + 0.85 * WU;
    const slopeLen = Math.hypot(halfW, ridgeH + 0.26 * WU);
    const slopeAngle = Math.atan2(ridgeH + 0.26 * WU, halfW);
    for (const side of [-1, 1]) {
      const slope = new THREE.BoxGeometry(slopeLen, 0.24 * WU, D + 1.45 * WU);
      slope.rotateZ(-side * slopeAngle);
      slope.translate(side * (halfW * 0.5), baseY + H + ridgeH * 0.5 - 0.04 * WU, 0);
      roofParts.push(slope);
    }
    const ridgeCap = new THREE.BoxGeometry(0.36 * WU, 0.26 * WU, D + 1.50 * WU);
    ridgeCap.translate(0, baseY + H + ridgeH + 0.16 * WU, 0);
    roofParts.push(ridgeCap);

    // Tall exterior stone chimney on right gable wall
    const extChimney = new THREE.BoxGeometry(1.15 * WU, H + ridgeH + 0.8 * WU, 1.35 * WU);
    extChimney.translate(W * 0.5 + 0.42 * WU, baseY + (H + ridgeH) * 0.5, -0.8 * WU);
    stoneParts.push(extChimney);

    // Front entry door + steps
    const door = new THREE.BoxGeometry(1.30 * WU, 2.35 * WU, 0.14 * WU);
    door.translate(0, baseY + 1.18 * WU, D * 0.5 + 0.04 * WU);
    trimParts.push(door);
    const step = new THREE.BoxGeometry(2.8 * WU, 0.48 * WU, 1.35 * WU);
    step.translate(0, 0.22 * WU, D * 0.5 + 0.62 * WU);
    stoneParts.push(step);

    // Ground floor & 2nd floor windows
    for (const wx of [-2.45 * WU, 2.45 * WU]) {
      addWindow(windowParts, trimParts, wx, baseY + 1.75 * WU, D * 0.5 + 0.03 * WU, 1.28 * WU, 1.32 * WU, 0);
      addWindow(windowParts, trimParts, wx, baseY + 4.72 * WU, D * 0.5 + 0.03 * WU, 1.22 * WU, 1.28 * WU, 0);
    }
    addWindow(windowParts, trimParts, 0, baseY + 4.65 * WU, D * 0.5 + 0.03 * WU, 1.25 * WU, 1.85 * WU, 0);

    for (const wz of [-1.85 * WU, 1.55 * WU]) {
      addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 1.75 * WU, wz, 1.22 * WU, 1.28 * WU, Math.PI * 0.5);
      addWindow(windowParts, trimParts, -W * 0.5 - 0.03 * WU, baseY + 4.72 * WU, wz, 1.18 * WU, 1.24 * WU, Math.PI * 0.5);
      addWindow(windowParts, trimParts, W * 0.5 + 0.03 * WU, baseY + 4.72 * WU, wz, 1.18 * WU, 1.24 * WU, Math.PI * 0.5);
    }

    archetypes.push({
      walls: mergeGeos(wallParts),
      roofs: mergeGeos(roofParts),
      stone: mergeGeos(stoneParts),
      trim: mergeGeos(trimParts),
      windows: mergeGeos(windowParts),
    });
  }

  return archetypes;
}

/**
 * Builds a 10m rustic wooden post-and-rail countryside pasture fence segment.
 */
function buildPastureFenceGeometry(WU) {
  const parts = [];
  const segLen = 10.0 * WU;
  const postCount = 5;
  for (let i = 0; i < postCount; i++) {
    const px = -segLen * 0.5 + (i / (postCount - 1)) * segLen;
    const post = new THREE.BoxGeometry(0.14 * WU, 1.45 * WU, 0.14 * WU);
    post.translate(px, 0.50 * WU, 0);
    parts.push(post);
  }
  for (const ry of [0.46 * WU, 0.92 * WU]) {
    const rail = new THREE.BoxGeometry(segLen + 0.10 * WU, 0.10 * WU, 0.07 * WU);
    rail.translate(0, ry, 0.08 * WU);
    parts.push(rail);
  }
  return mergeGeos(parts);
}

/**
 * Populates `hw-pine` as an open sunlit alpine meadow ("khali maidan") with dense 3D grass,
 * scattered realistic Dreamcore-inspired countryside cottages, pasture fences, and scenic
 * groves of all 3 photogrammetry tree packs.
 */
export function populatePineMeadowWorld({
  WU,
  BASE_GROUND_Y,
  roadHalfWidthM,
  FLANK_START_OFFSET_M,
  TOTAL_WINDOW_WU,
  currentTimeOfDay,
  initPal,
  sampleFlankTerrainHeightM,
  trackGeo,
  trackMat,
  trackTex,
  registerWrappedInstances,
  registerNormalizedGlbAssembly,
  reactiveEmissiveMaterials,
  isDisposedRef,
  loadNormalizedPineTreePack,
  loadNormalizedForestTreePack,
  loadNormalizedForestTreesScenePack,
  landmarksGroup,
  windTurbineRotors,
}) {
  let pSeed = 7723;
  const pRand = () => {
    pSeed = (pSeed * 16807) % 2147483647;
    return (pSeed - 1) / 2147483646;
  };

  // -------------------------------------------------------------------------
  // 1. SCATTERED REALISTIC COUNTRYSIDE COTTAGES & HOUSES ("Kahi-Kahi Ghar")
  // -------------------------------------------------------------------------
  const archetypes = buildRealisticCottageArchetypes(WU);
  const stuccoTex = trackTex(createStuccoWallTexture());
  const roofTex = trackTex(createRoofShingleTexture());
  const winTex = trackTex(createCottageWindowTexture());
  const winEmissiveTex = trackTex(createCottageWindowEmissiveTexture());

  const cottageWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stuccoTex,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.24,
    })
  );
  const cottageRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roofTex,
      roughness: 0.78,
      metalness: 0.05,
      envMapIntensity: 0.28,
    })
  );
  const cottageStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7b7870,
      map: stuccoTex,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.18,
    })
  );
  const cottageTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4c392a,
      roughness: 0.80,
      metalness: 0.03,
      envMapIntensity: 0.20,
    })
  );
  const cottageWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8e4ee,
      map: winTex,
      emissive: new THREE.Color(0xffd28c),
      emissiveMap: winEmissiveTex,
      emissiveIntensity:
        currentTimeOfDay === 'night' ? 1.55 : initPal.lightsActive ? 0.92 : 0.0,
      roughness: 0.18,
      metalness: 0.15,
      envMapIntensity: 0.85,
    })
  );
  reactiveEmissiveMaterials.push({
    mat: cottageWindowMat,
    activeIntensity: 1.55,
    duskIntensity: 0.92,
    dayIntensity: 0.0,
    partTag: 'pine_cottage_windows',
  });

  // Realistic re-graded Dreamcore-derived palettes (natural countryside stucco & roofs — never cartoon neon!)
  const wallTints = [
    0xe6dfd0, // warm alpine cream stucco
    0xc4cdb8, // muted weathered sage-plaster
    0xdcc9ae, // soft warm sandstone ochre
    0xd7d5ce, // weathered limestone off-white
    0xd9c5b4, // muted earthy terracotta-cream
    0xcbd2d8, // soft misty slate-white
  ];
  const roofTints = [
    0x7c493b, // weathered terracotta shingle
    0x454e58, // alpine charcoal slate
    0x5e4736, // dark cedar timber shingle
    0x515f55, // muted mossy pine slate
    0x6d4a3a, // aged clay roof tile
  ];

  // Hand-curated scenic "kahi-kahi" homestead placements along both sides of the 1200m open meadow
  const houseSpecs = [
    { side: -1, latM: 28, zM: -68, type: 0, yaw: 0.35, sc: 1.04, fence: true },
    { side: 1, latM: 38, zM: -135, type: 1, yaw: -0.42, sc: 1.02, fence: true },
    { side: 1, latM: 54, zM: -158, type: 0, yaw: -0.78, sc: 0.94, fence: false },
    { side: -1, latM: 46, zM: -245, type: 2, yaw: 0.52, sc: 1.06, fence: true },
    { side: 1, latM: 30, zM: -340, type: 0, yaw: -0.28, sc: 0.98, fence: true },
    { side: -1, latM: 34, zM: -425, type: 1, yaw: 0.64, sc: 1.05, fence: true },
    { side: -1, latM: 56, zM: -456, type: 0, yaw: 0.20, sc: 0.92, fence: false },
    { side: 1, latM: 62, zM: -520, type: 2, yaw: -0.58, sc: 1.08, fence: false },
    { side: -1, latM: 29, zM: -610, type: 0, yaw: 0.45, sc: 1.00, fence: true },
    { side: 1, latM: 35, zM: -690, type: 1, yaw: -0.35, sc: 1.04, fence: true },
    { side: -1, latM: 58, zM: -775, type: 2, yaw: 0.72, sc: 1.05, fence: false },
    { side: 1, latM: 27, zM: -845, type: 0, yaw: -0.50, sc: 0.96, fence: true },
    { side: 1, latM: 47, zM: -872, type: 1, yaw: -0.18, sc: 1.00, fence: false },
    { side: -1, latM: 37, zM: -955, type: 2, yaw: 0.30, sc: 1.04, fence: true },
    { side: 1, latM: 52, zM: -1045, type: 0, yaw: -0.64, sc: 1.02, fence: false },
    { side: -1, latM: 31, zM: -1125, type: 1, yaw: 0.40, sc: 1.00, fence: true },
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
    // Face loosely toward highway + organic angle
    const baseYaw = hs.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const placement = {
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
      roofHex: roofTints[(i * 2 + hs.type) % roofTints.length],
    };
    byType[hs.type].push(placement);
    houseKeepoutZones.push({
      xM: hs.side * absLatM,
      zM: hs.zM,
      rM: hs.type === 1 ? 15.0 : 12.5,
    });

    // Optional rustic pasture fence slightly road-side of homestead yard
    if (hs.fence) {
      const fLatM = absLatM - 8.2;
      const fDistM = Math.max(0, fLatM - FLANK_START_OFFSET_M);
      const fGroundM = sampleFlankTerrainHeightM(fDistM, hz, hs.side);
      fencePlacements.push({
        x: hs.side * fLatM * WU,
        y: BASE_GROUND_Y + fGroundM * WU,
        z: hz,
        rx: 0,
        ry: Math.PI * 0.5 + (pRand() - 0.5) * 0.14,
        rz: 0,
        sx: 1.05,
        sy: 1.0,
        sz: 1.0,
      });
    }
  }

  // Register batched instanced cottages (5 draw calls per archetype)
  const tmpCol = new THREE.Color();
  for (let tIdx = 0; tIdx < archetypes.length; tIdx++) {
    const list = byType[tIdx];
    if (list.length === 0) continue;
    const arch = archetypes[tIdx];

    trackGeo(arch.walls);
    trackGeo(arch.roofs);
    trackGeo(arch.stone);
    trackGeo(arch.trim);
    trackGeo(arch.windows);

    const wallInst = new THREE.InstancedMesh(arch.walls, cottageWallMat, list.length);
    const roofInst = new THREE.InstancedMesh(arch.roofs, cottageRoofMat, list.length);
    const stoneInst = new THREE.InstancedMesh(arch.stone, cottageStoneMat, list.length);
    const trimInst = new THREE.InstancedMesh(arch.trim, cottageTrimMat, list.length);
    const winInst = new THREE.InstancedMesh(arch.windows, cottageWindowMat, list.length);

    for (let i = 0; i < list.length; i++) {
      wallInst.setColorAt(i, tmpCol.setHex(list[i].wallHex));
      roofInst.setColorAt(i, tmpCol.setHex(list[i].roofHex));
    }
    if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
    if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;

    registerWrappedInstances(wallInst, list, false, { exemptOverhead: true });
    registerWrappedInstances(roofInst, list, false, { exemptOverhead: true });
    registerWrappedInstances(stoneInst, list, false, { exemptOverhead: true });
    registerWrappedInstances(trimInst, list, false, { exemptOverhead: true });
    registerWrappedInstances(winInst, list, false, { exemptOverhead: true });
  }

  // Register rustic wooden pasture fences
  if (fencePlacements.length > 0) {
    const fenceGeo = trackGeo(buildPastureFenceGeometry(WU));
    const fenceMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b533e,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.16,
      })
    );
    const fenceInst = new THREE.InstancedMesh(fenceGeo, fenceMat, fencePlacements.length);
    registerWrappedInstances(fenceInst, fencePlacements, false, { exemptOverhead: true });
  }

  // -------------------------------------------------------------------------
  // 2. DENSE 3D MEADOW GRASS TUFTS & SUBTLE WILDFLOWERS ACROSS THE MAIDAN
  // -------------------------------------------------------------------------
  const { grassGeo, flowerGeo } = buildMeadowGrassGeometries(WU);
  trackGeo(grassGeo);
  trackGeo(flowerGeo);

  const meadowGrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.26,
      vertexColors: true,
      side: THREE.DoubleSide,
    })
  );

  const meadowFlowerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.22,
    })
  );

  const grassPlacements = [];
  const grassColors = [];
  const flowerPlacements = [];
  const flowerColors = [];

  const grassPalette = [
    0x5d8d3e, // sunlit fresh meadow green
    0x4d7d34, // rich alpine pasture green
    0x6e9c46, // warm bright grass tips
    0x789844, // golden-green sunlit tuft
    0x44702f, // deeper clover shade
  ];
  const flowerPalette = [
    0xf4efe0, // meadow daisy white
    0xf2d974, // sunlit buttercup yellow
    0xe6e4f2, // soft alpine clover pale-white
  ];

  const isInsideHouse = (xM, zM, padM = 0) => {
    for (let k = 0; k < houseKeepoutZones.length; k++) {
      const hz = houseKeepoutZones[k];
      const dx = xM - hz.xM;
      // Periodic Z distance on 1200m loop
      let dz = Math.abs(zM - hz.zM);
      if (dz > 600) dz = 1200 - dz;
      const rad = hz.rM + padM;
      if (dx * dx + dz * dz < rad * rad) return true;
    }
    return false;
  };

  // Near roadside grassy verge & open foreground meadow (500 lush clusters)
  for (let i = 0; i < 500; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latOffsetM = 3.9 + Math.pow(pRand(), 1.35) * 32.0; // denser near road edge, flowing out to 36m
    const latM = roadHalfWidthM + latOffsetM;
    const zM = -pRand() * 1200.0;
    const xM = side * latM;
    if (isInsideHouse(xM, zM, -4.5)) continue;

    const tz = zM * WU;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side);
    const sc = 0.85 + pRand() * 0.95;

    grassPlacements.push({
      x: xM * WU,
      y: BASE_GROUND_Y + groundLiftM * WU,
      z: tz,
      rx: (pRand() - 0.5) * 0.10,
      ry: pRand() * Math.PI * 2,
      rz: (pRand() - 0.5) * 0.10,
      sx: sc * (0.9 + pRand() * 0.4),
      sy: sc * (0.78 + pRand() * 0.42),
      sz: sc * (0.9 + pRand() * 0.4),
    });
    grassColors.push(grassPalette[Math.floor(pRand() * grassPalette.length)]);

    // ~24% of near-meadow grass tufts carry delicate wildflowers
    if (pRand() < 0.24 && latOffsetM < 26.0) {
      flowerPlacements.push({
        x: xM * WU,
        y: BASE_GROUND_Y + groundLiftM * WU,
        z: tz,
        rx: 0,
        ry: pRand() * Math.PI * 2,
        rz: 0,
        sx: sc * 0.92,
        sy: sc * 0.92,
        sz: sc * 0.92,
      });
      flowerColors.push(flowerPalette[Math.floor(pRand() * flowerPalette.length)]);
    }
  }

  // Broad mid-meadow open maidan grass patches (320 wider clusters from 36m..98m)
  for (let i = 0; i < 320; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latM = roadHalfWidthM + 35.0 + pRand() * 64.0;
    const zM = -pRand() * 1200.0;
    const xM = side * latM;
    if (isInsideHouse(xM, zM, -4.0)) continue;

    const tz = zM * WU;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side);
    const sc = 1.35 + pRand() * 1.15;

    grassPlacements.push({
      x: xM * WU,
      y: BASE_GROUND_Y + groundLiftM * WU,
      z: tz,
      rx: 0,
      ry: pRand() * Math.PI * 2,
      rz: 0,
      sx: sc * 1.25,
      sy: sc * 0.85,
      sz: sc * 1.25,
    });
    grassColors.push(grassPalette[Math.floor(pRand() * grassPalette.length)]);
  }

  if (grassPlacements.length > 0) {
    const grassInst = new THREE.InstancedMesh(grassGeo, meadowGrassMat, grassPlacements.length);
    for (let i = 0; i < grassColors.length; i++) {
      grassInst.setColorAt(i, tmpCol.setHex(grassColors[i]));
    }
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    registerWrappedInstances(grassInst, grassPlacements, false, { exemptOverhead: true });
  }

  if (flowerPlacements.length > 0) {
    const flowerInst = new THREE.InstancedMesh(flowerGeo, meadowFlowerMat, flowerPlacements.length);
    for (let i = 0; i < flowerColors.length; i++) {
      flowerInst.setColorAt(i, tmpCol.setHex(flowerColors[i]));
    }
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    registerWrappedInstances(flowerInst, flowerPlacements, false, { exemptOverhead: true });
  }

  // -------------------------------------------------------------------------
  // 3. OPEN-MEADOW SCENIC GROVES OF OUR 3 PHOTOGRAMMETRY TREE PACKS
  //    (Leaves wide sunlit grassy clearings + frames cottages without clipping!)
  // -------------------------------------------------------------------------
  const pinePlacements = [];
  const deciduousPlacements = [];
  const sceneTreePlacements = [];

  const makeOpenMeadowTree = (minLat, maxLat, minScale, maxScale, forcedSide = null, groveCenterZ = null) => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const side = forcedSide !== null ? forcedSide : pRand() > 0.5 ? 1 : -1;
      const latM = roadHalfWidthM + minLat + pRand() * (maxLat - minLat);
      const zM =
        groveCenterZ !== null
          ? (groveCenterZ + (pRand() - 0.5) * 65.0 - 1200.0) % 1200.0
          : -pRand() * 1200.0;
      const safeZM = zM > 0 ? zM - 1200.0 : zM;
      const xM = side * latM;

      // Never clip into any cottage footprint
      if (isInsideHouse(xM, safeZM, 2.5)) continue;

      const tz = safeZM * WU;
      const sc = minScale + pRand() * (maxScale - minScale);
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const hillLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.35;
      return {
        x: xM * WU,
        y: BASE_GROUND_Y + hillLiftM * WU,
        z: tz,
        rx: 0,
        ry: pRand() * Math.PI * 2,
        rz: 0,
        sx: sc,
        sy: sc * (0.92 + pRand() * 0.24),
        sz: sc,
      };
    }
    return null;
  };

  // Scenic open groves spaced along the 1200m maidan (big airy grass expanses between groves!)
  const groveZones = [-40, -195, -365, -545, -725, -915, -1095];

  // 1) Roadside solo / light cluster pines (kept sparser so the open meadow & cottages stay clearly visible!)
  for (let i = 0; i < 12; i++) {
    const p = makeOpenMeadowTree(7.5, 22.0, 0.85, 1.32, i % 2 === 0 ? -1 : 1, groveZones[i % groveZones.length]);
    if (p) pinePlacements.push(p);
  }
  // 2) Mid-to-far meadow backdrop pine groves (26 trees framing distant rolling hills & cottage backdrops)
  for (let i = 0; i < 26; i++) {
    const p = makeOpenMeadowTree(28.0, 96.0, 1.0, 1.75, i % 2 === 0 ? -1 : 1, i < 18 ? groveZones[i % groveZones.length] : null);
    if (p) pinePlacements.push(p);
  }
  // 3) Leafy shade trees (`forest_tree_01.glb`) near cottages & open pasture groves (24 trees)
  for (let i = 0; i < 24; i++) {
    const p = makeOpenMeadowTree(14.0, 74.0, 0.82, 1.42, i % 2 === 0 ? -1 : 1);
    if (p) deciduousPlacements.push(p);
  }
  // 4) Far meadow treeline & distant woodland clusters (`forest_trees_scene.glb`, 20 trees)
  for (let i = 0; i < 20; i++) {
    const p = makeOpenMeadowTree(44.0, 112.0, 0.95, 1.58, i % 2 === 0 ? -1 : 1);
    if (p) sceneTreePlacements.push(p);
  }

  loadNormalizedPineTreePack().then((pack) => {
    if (isDisposedRef.current || !pack || !pack.parts) return;
    registerNormalizedGlbAssembly(pack.parts, pinePlacements, true);
  });
  loadNormalizedForestTreePack().then((pack) => {
    if (isDisposedRef.current || !pack || !pack.parts) return;
    registerNormalizedGlbAssembly(pack.parts, deciduousPlacements, true);
  });
  loadNormalizedForestTreesScenePack().then((pack) => {
    if (isDisposedRef.current || !pack || !pack.parts) return;
    registerNormalizedGlbAssembly(pack.parts, sceneTreePlacements, true);
  });

  // -------------------------------------------------------------------------
  // 4. REALISTIC SPINNING WHITE WIND TURBINES ON OPEN GREEN MEADOW HILLS
  // -------------------------------------------------------------------------
  if (landmarksGroup && Array.isArray(windTurbineRotors)) {
    const turbineWhiteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4f6f9,
        roughness: 0.36,
        metalness: 0.14,
        envMapIntensity: 0.62,
      })
    );
    const turbineAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8f9eb0,
        roughness: 0.48,
        metalness: 0.46,
      })
    );
    const turbinePlinthMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7a7872,
        roughness: 0.88,
        metalness: 0.06,
      })
    );

    const towerH = 34.0 * WU;
    const bladeLen = 14.8 * WU;
    const plinthGeo = trackGeo(new THREE.CylinderGeometry(1.45 * WU, 2.05 * WU, 1.4 * WU, 10));
    const towerGeo = trackGeo(new THREE.CylinderGeometry(0.38 * WU, 0.98 * WU, towerH, 12));
    const nacelleGeo = trackGeo(new THREE.CylinderGeometry(0.68 * WU, 0.78 * WU, 3.4 * WU, 10));
    nacelleGeo.rotateX(Math.PI * 0.5);
    const spinnerGeo = trackGeo(new THREE.ConeGeometry(0.68 * WU, 1.7 * WU, 10));
    spinnerGeo.rotateX(Math.PI * 0.5);

    const bladeGeo = trackGeo(new THREE.CylinderGeometry(0.08 * WU, 0.48 * WU, bladeLen, 6));
    bladeGeo.scale(1.0, 1.0, 0.24);
    bladeGeo.translate(0, bladeLen * 0.5 + 0.3 * WU, 0);

    const numTurbines = 8;
    const turbineSpacingM = 1200.0 / numTurbines;

    for (let i = 0; i < numTurbines; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      let latM = roadHalfWidthM + 46.0 + (i % 3) * 18.0;
      let zM = -(i * turbineSpacingM + 52.0);
      // Nudge clear of any cottage footprint if needed
      if (isInsideHouse(side * latM, zM, 14.0)) {
        latM += 16.0;
      }
      const baseZ = zM * WU;
      const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
      const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, baseZ, side) - 0.15;

      const tGroup = new THREE.Group();

      const plinthMesh = new THREE.Mesh(plinthGeo, turbinePlinthMat);
      plinthMesh.position.y = BASE_GROUND_Y + (groundLiftM + 0.5) * WU;
      tGroup.add(plinthMesh);

      const towerMesh = new THREE.Mesh(towerGeo, turbineWhiteMat);
      towerMesh.position.y = BASE_GROUND_Y + groundLiftM * WU + towerH * 0.5 + 0.5 * WU;
      tGroup.add(towerMesh);

      const nacelleMesh = new THREE.Mesh(nacelleGeo, turbineAccentMat);
      nacelleMesh.position.set(0, BASE_GROUND_Y + groundLiftM * WU + towerH + 0.55 * WU, -0.35 * WU);
      tGroup.add(nacelleMesh);

      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(0, BASE_GROUND_Y + groundLiftM * WU + towerH + 0.55 * WU, 1.25 * WU);

      const spinnerMesh = new THREE.Mesh(spinnerGeo, turbineWhiteMat);
      spinnerMesh.position.z = 0.65 * WU;
      rotorGroup.add(spinnerMesh);

      for (let b = 0; b < 3; b++) {
        const bMesh = new THREE.Mesh(bladeGeo, turbineWhiteMat);
        bMesh.rotation.z = (b * Math.PI * 2) / 3;
        rotorGroup.add(bMesh);
      }

      tGroup.add(rotorGroup);
      landmarksGroup.add(tGroup);
      windTurbineRotors.push({
        group: tGroup,
        rotor: rotorGroup,
        x: side * latM * WU,
        baseZ,
        speed: 1.25 + (i % 4) * 0.16,
        phase: i * 0.92,
      });
    }
  }

  return { cottageWindowMat };
}
