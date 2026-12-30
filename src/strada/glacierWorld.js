/**
 * CHASE MASTER — Standalone AAA Snow World Builder for GLACIER PASS
 *
 * Reuses Strada's real PBR surfaceMaterials (roadFrag + groundFrag + alpineSurface firn snow)
 * while building 100% NEW 12m-wide geometry strictly locked to `glacierRoute.js`:
 *  - 12.0 m crowned wet/icy tarmac road with snow-drifted shoulders
 *  - Towering snow-capped flanking mountains & canyon ravine terrain
 *  - Frozen glacier ice lake (valley basin 160–1340 m)
 *  - 2 concrete avalanche snow-gallery tunnels with glowing sodium lamps
 *  - 1 steel arch ravine viaduct bridge with concrete piers
 *  - Continuous W-beam guardrails + posts at l = ±6.45 m
 *  - Instanced snow-capped alpine spruce pine forest (1,800+ trees, 2 draw calls)
 *  - Instanced snow-dusted granite boulders (320+ rocks, 1 draw call)
 *  - Orange alpine depth poles & hairpin chevron warning boards
 *  - Illuminated CHASE MASTER start & finish truss gantries
 */
import * as T from 'three';
import {
  LENGTH,
  PAVE,
  RAIL,
  tunnels,
  bridges,
  lakes,
  roadPoint,
  heading,
  curve,
  altitude,
  ranges,
  tunnelShade,
  bridgeExtent,
  glacierBankHeight,
  random,
  smooth,
} from './glacierRoute.js';

function createGantryBannerTexture(title, subtitle, accentHex = '#ff6b00') {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0c1018';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle carbon stripe
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = -200; x < 1200; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 12, 0);
    ctx.lineTo(x - 40, canvas.height);
    ctx.lineTo(x - 52, canvas.height);
    ctx.closePath();
    ctx.fill();
  }

  // Top & bottom electric orange trim bars
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, canvas.width, 10);
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);

  // Slashes + brand wordmark
  ctx.fillStyle = accentHex;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(46 + i * 18, 126);
    ctx.lineTo(66 + i * 18, 60);
    ctx.lineTo(78 + i * 18, 60);
    ctx.lineTo(58 + i * 18, 126);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'italic 900 72px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(title, canvas.width / 2 + 12, 82);

  ctx.fillStyle = accentHex;
  ctx.font = '800 30px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, canvas.width / 2 + 12, 140);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createChevronTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#11161d';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 244, 180);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(46, 20);
  ctx.lineTo(138, 20);
  ctx.lineTo(206, 96);
  ctx.lineTo(138, 172);
  ctx.lineTo(46, 172);
  ctx.lineTo(114, 96);
  ctx.closePath();
  ctx.fill();
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createFrozenLakeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, '#9cc4e4');
  g.addColorStop(0.5, '#7ba9cf');
  g.addColorStop(1, '#b5d6ee');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle frost drifts
  const rnd = random(90210);
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = `rgba(235,246,255,${0.08 + rnd() * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(rnd() * 512, rnd() * 512, 24 + rnd() * 75, 10 + rnd() * 28, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine ice fracture lines
  ctx.strokeStyle = 'rgba(245,252,255,0.45)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 28; i++) {
    let x = rnd() * 512;
    let y = rnd() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rnd() - 0.5) * 80;
      y += (rnd() - 0.5) * 80;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(8, 12);
  return tex;
}

function buildRoadRibbon(materials) {
  const step = 4;
  const startD = -180;
  const endD = LENGTH + 220;
  const rows = Math.floor((endD - startD) / step) + 1;
  // Lateral cross-section offsets across 12.0 m pavement + slight shoulders
  const latOffsets = [-6.85, -6.0, -3.5, 0.0, 3.5, 6.0, 6.85];
  const cols = latOffsets.length;

  const pos = new Float32Array(rows * cols * 3);
  const norm = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  const tone = new Float32Array(rows * cols * 3);
  const indices = [];

  const p = new T.Vector3();
  const pNext = new T.Vector3();
  const t = new T.Vector3();
  const up = new T.Vector3();
  const right = new T.Vector3();

  for (let r = 0; r < rows; r++) {
    const d = startD + r * step;
    const inTun = tunnelShade(d);
    const onBr = bridgeExtent(d);
    const a = heading(d);
    right.set(Math.cos(a), 0, Math.sin(a));
    roadPoint(d, 0, 0, p);
    roadPoint(d + 1, 0, 0, pNext);
    t.subVectors(pNext, p).normalize();
    up.crossVectors(right, t).normalize();
    if (up.y < 0) up.negate();

    for (let c = 0; c < cols; c++) {
      const l = latOffsets[c];
      // Slight drainage crown matching Strada feel
      const crown = -0.00075 * l * l + (Math.abs(l) > PAVE ? -0.10 : 0.0);
      roadPoint(d, l, crown, p);
      const vi = r * cols + c;
      pos[vi * 3] = p.x;
      pos[vi * 3 + 1] = p.y;
      pos[vi * 3 + 2] = p.z;
      norm[vi * 3] = up.x;
      norm[vi * 3 + 1] = up.y;
      norm[vi * 3 + 2] = up.z;
      // Scale lateral coordinate so Strada roadFrag's lane markings & snow shoulders align to 12.0 m!
      uv[vi * 2] = (l / PAVE) * 4.25;
      uv[vi * 2 + 1] = d;
      // Warm sodium glow inside snow-gallery tunnels, subtle cool slate tint on bridge deck
      if (inTun > 0.01) {
        tone[vi * 3] = 0.96 * inTun;
        tone[vi * 3 + 1] = 0.68 * inTun;
        tone[vi * 3 + 2] = 0.36 * inTun;
      } else if (onBr > 0.5 && Math.abs(l) > 5.7) {
        tone[vi * 3] = -0.75;
        tone[vi * 3 + 1] = 0.0;
        tone[vi * 3 + 2] = 0.0;
      }
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i0 = r * cols + c;
      const i1 = i0 + 1;
      const i2 = i0 + cols;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setAttribute('tone', new T.BufferAttribute(tone, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();

  const mesh = new T.Mesh(geo, materials.road);
  mesh.name = 'GlacierRoad12m';
  mesh.layers.set(0);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrixWorld();
  return mesh;
}

function buildTerrainCorridor(materials) {
  const step = 12;
  const startD = -220;
  const endD = LENGTH + 280;
  const rows = Math.floor((endD - startD) / step) + 1;
  // Asymmetric fine near-road samples -> vast sweeping alpine peak shoulders (±340 m)
  const latOffsets = [
    -340, -230, -145, -85, -42, -18, -9.2, -6.5,
    6.5, 9.2, 18, 42, 85, 145, 230, 340,
  ];
  const cols = latOffsets.length;
  const halfGapIdx = 7; // Skip the road-deck quad between -6.5 and +6.5

  const pos = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  const tone = new Float32Array(rows * cols * 3);
  const indices = [];

  const p = new T.Vector3();
  for (let r = 0; r < rows; r++) {
    const d = startD + r * step;
    for (let c = 0; c < cols; c++) {
      const l = latOffsets[c];
      roadPoint(d, l, 0, p);
      const y = glacierBankHeight(d, l, p.x, p.z);
      const vi = r * cols + c;
      pos[vi * 3] = p.x;
      pos[vi * 3 + 1] = y;
      pos[vi * 3 + 2] = p.z;
      uv[vi * 2] = l * 0.04;
      uv[vi * 2 + 1] = d * 0.04;
      // Neutral snow-capable tone for groundFrag
      tone[vi * 3] = 0.52;
      tone[vi * 3 + 1] = 0.56;
      tone[vi * 3 + 2] = 0.62;
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (c === halfGapIdx) continue; // Keep road slot open!
      const i0 = r * cols + c;
      const i1 = i0 + 1;
      const i2 = i0 + cols;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setAttribute('tone', new T.BufferAttribute(tone, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mesh = new T.Mesh(geo, materials.hill);
  mesh.name = 'GlacierMountains';
  mesh.layers.set(0);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrixWorld();
  return mesh;
}

function buildFrozenLakes() {
  const group = new T.Group();
  group.name = 'GlacierFrozenLakes';
  const tex = createFrozenLakeTexture();
  const mat = new T.MeshStandardMaterial({
    map: tex,
    color: 0xd0e8fa,
    roughness: 0.14,
    metalness: 0.25,
    envMapIntensity: 1.35,
  });

  for (const lk of lakes) {
    const mid = (lk.start + lk.end) * 0.5;
    const center = roadPoint(mid, lk.offsetL, 0);
    const geo = new T.PlaneGeometry(lk.width, lk.end - lk.start + 160, 1, 1);
    const m = new T.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -heading(mid);
    m.position.set(center.x, lk.waterY, center.z);
    m.layers.set(0);
    group.add(m);
  }
  return group;
}

function buildGuardrailsAndMarkers() {
  const group = new T.Group();
  group.name = 'GlacierGuardrails';

  // Brushed galvanized steel W-beam rails
  const railMat = new T.MeshStandardMaterial({
    color: 0xbac4cf,
    metalness: 0.65,
    roughness: 0.36,
  });
  const postMat = new T.MeshStandardMaterial({
    color: 0x3b444f,
    metalness: 0.55,
    roughness: 0.58,
  });

  const step = 6;
  const railPositions = [];
  const railNormals = [];
  const railIndices = [];
  const postDummy = new T.Object3D();
  const postMatrices = [];

  for (const side of [-1, 1]) {
    const lRail = side * RAIL;
    for (let d = -60; d < LENGTH + 80; d += step) {
      if (ranges(d, tunnels, 2)) continue;
      const p0 = roadPoint(d, lRail, 0.56);
      const p1 = roadPoint(d + step, lRail, 0.56);
      const b0 = roadPoint(d, lRail, 0.86);
      const b1 = roadPoint(d + step, lRail, 0.86);
      const baseIdx = railPositions.length / 3;
      railPositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, b0.x, b0.y, b0.z, b1.x, b1.y, b1.z);
      const a = heading(d);
      const nx = -Math.cos(a) * side;
      const nz = -Math.sin(a) * side;
      for (let k = 0; k < 4; k++) railNormals.push(nx, 0.15, nz);
      railIndices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx + 1, baseIdx + 3, baseIdx + 2);

      // Post every 12 m
      if (d % 12 === 0) {
        const base = roadPoint(d, lRail + side * 0.12, 0.35);
        postDummy.position.copy(base);
        postDummy.rotation.set(0, -a, 0);
        postDummy.updateMatrix();
        postMatrices.push(postDummy.matrix.clone());
      }
    }
  }

  const rGeo = new T.BufferGeometry();
  rGeo.setAttribute('position', new T.Float32BufferAttribute(railPositions, 3));
  rGeo.setAttribute('normal', new T.Float32BufferAttribute(railNormals, 3));
  rGeo.setIndex(railIndices);
  const railMesh = new T.Mesh(rGeo, railMat);
  railMesh.layers.set(0);
  group.add(railMesh);

  const pGeo = new T.BoxGeometry(0.11, 0.96, 0.11);
  const posts = new T.InstancedMesh(pGeo, postMat, postMatrices.length);
  postMatrices.forEach((m, i) => posts.setMatrixAt(i, m));
  posts.instanceMatrix.needsUpdate = true;
  posts.layers.set(0);
  group.add(posts);

  // Orange alpine winter snow-depth poles
  const poleMatrices = [];
  const poleTipMatrices = [];
  for (let d = 120; d < LENGTH - 40; d += 38) {
    if (ranges(d, tunnels, 6) || ranges(d, bridges, 8)) continue;
    for (const side of [-1, 1]) {
      const p = roadPoint(d, side * (RAIL + 0.36), 0.98);
      postDummy.position.copy(p);
      postDummy.rotation.set(0, -heading(d), 0);
      postDummy.updateMatrix();
      poleMatrices.push(postDummy.matrix.clone());

      postDummy.position.set(p.x, p.y + 0.85, p.z);
      postDummy.updateMatrix();
      poleTipMatrices.push(postDummy.matrix.clone());
    }
  }
  const depthPoleMat = new T.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42, emissive: 0x5c2200, emissiveIntensity: 0.45 });
  const depthTipMat = new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, emissive: 0x7799bb, emissiveIntensity: 0.45 });
  const depthGeo = new T.CylinderGeometry(0.045, 0.055, 1.9, 6);
  const depthTipGeo = new T.CylinderGeometry(0.048, 0.048, 0.34, 6);
  const depthPoles = new T.InstancedMesh(depthGeo, depthPoleMat, poleMatrices.length);
  const depthTips = new T.InstancedMesh(depthTipGeo, depthTipMat, poleTipMatrices.length);
  poleMatrices.forEach((m, i) => depthPoles.setMatrixAt(i, m));
  poleTipMatrices.forEach((m, i) => depthTips.setMatrixAt(i, m));
  depthPoles.instanceMatrix.needsUpdate = true;
  depthTips.instanceMatrix.needsUpdate = true;
  group.add(depthPoles, depthTips);

  // Automatic yellow/black hairpin chevron warning boards on tight curves
  const chevronTex = createChevronTexture();
  const chevronMat = new T.MeshStandardMaterial({
    map: chevronTex,
    roughness: 0.3,
    emissive: 0xffc800,
    emissiveMap: chevronTex,
    emissiveIntensity: 0.55,
    side: T.DoubleSide,
  });
  const signGeo = new T.PlaneGeometry(1.15, 0.86);
  for (let d = 140; d < LENGTH - 80; d += 28) {
    if (ranges(d, tunnels, 6)) continue;
    const k = curve(d);
    if (Math.abs(k) < 0.0055) continue;
    // Place on the outside of the turn facing oncoming drivers
    const side = k > 0 ? -1 : 1;
    const p = roadPoint(d, side * (RAIL + 0.52), 1.48);
    const sign = new T.Mesh(signGeo, chevronMat);
    sign.position.copy(p);
    sign.rotation.y = -heading(d) + (side > 0 ? -0.35 : 0.35);
    if (k < 0) sign.scale.x = -1;
    group.add(sign);
  }

  return group;
}

function buildTunnelsAndBridge() {
  const group = new T.Group();
  group.name = 'GlacierStructures';

  const concreteMat = new T.MeshStandardMaterial({
    color: 0x5d646d,
    roughness: 0.88,
    metalness: 0.04,
  });
  const darkConcreteMat = new T.MeshStandardMaterial({
    color: 0x3b4149,
    roughness: 0.92,
  });
  const steelMat = new T.MeshStandardMaterial({
    color: 0x8d99a6,
    metalness: 0.72,
    roughness: 0.32,
  });
  const sodiumMat = new T.MeshBasicMaterial({ color: 0xffd28a });

  // 2 wide 12 m Concrete Snow-Gallery Tunnels
  for (const [tStart, tEnd] of tunnels) {
    const step = 8;
    const roofGeo = new T.BoxGeometry(15.2, 1.35, step + 0.6);
    const wallGeo = new T.BoxGeometry(1.15, 6.8, step + 0.6);
    const pillarGeo = new T.BoxGeometry(0.95, 6.8, 1.15);
    const lampGeo = new T.BoxGeometry(1.3, 0.14, 2.2);

    for (let d = tStart; d < tEnd; d += step) {
      const mid = d + step * 0.5;
      const a = heading(mid);
      const center = roadPoint(mid, 0, 0);

      // Thick snow-bearing concrete roof slab
      const roof = new T.Mesh(roofGeo, concreteMat);
      roof.position.set(center.x, center.y + 6.95, center.z);
      roof.rotation.y = -a;
      group.add(roof);

      // Right mountain retaining wall (solid concrete)
      const rightP = roadPoint(mid, 7.05, 3.4);
      const rWall = new T.Mesh(wallGeo, darkConcreteMat);
      rWall.position.copy(rightP);
      rWall.rotation.y = -a;
      group.add(rWall);

      // Left open alpine gallery pillars (letting snowy daylight stream in!)
      const leftP = roadPoint(mid, -6.95, 3.4);
      const lPillar = new T.Mesh(pillarGeo, concreteMat);
      lPillar.position.copy(leftP);
      lPillar.rotation.y = -a;
      group.add(lPillar);

      // Warm sodium ceiling strip light
      if (((d - tStart) / step) % 2 === 0) {
        for (const sx of [-3.2, 3.2]) {
          const lp = roadPoint(mid, sx, 6.22);
          const lamp = new T.Mesh(lampGeo, sodiumMat);
          lamp.position.copy(lp);
          lamp.rotation.y = -a;
          group.add(lamp);
        }
      }
    }
  }

  // Steel Arch Canyon Viaduct Bridge (2420–2720 m)
  for (const [bStart, bEnd] of bridges) {
    const mid = (bStart + bEnd) * 0.5;
    const len = bEnd - bStart;
    const center = roadPoint(mid, 0, 0);
    const a = heading(mid);

    // Concrete deck underside girder
    const deck = new T.Mesh(new T.BoxGeometry(14.4, 1.8, len), darkConcreteMat);
    deck.position.set(center.x, center.y - 1.0, center.z);
    deck.rotation.y = -a;
    group.add(deck);

    // Concrete canyon piers seated deep into ravine
    const pierGeo = new T.BoxGeometry(2.6, 48, 3.2);
    for (let d = bStart + 42; d < bEnd - 25; d += 54) {
      for (const sx of [-4.8, 4.8]) {
        const pp = roadPoint(d, sx, -24.5);
        const pier = new T.Mesh(pierGeo, concreteMat);
        pier.position.copy(pp);
        pier.rotation.y = -heading(d);
        group.add(pier);
      }
    }

    // Twin sweeping steel side trusses above deck
    const beamGeo = new T.BoxGeometry(0.45, 0.55, 16);
    for (let d = bStart; d < bEnd; d += 14) {
      const m = d + 7;
      const t = (m - bStart) / len;
      const archH = Math.sin(t * Math.PI) * 14.5 + 1.8;
      for (const sx of [-6.95, 6.95]) {
        const bp = roadPoint(m, sx, archH);
        const beam = new T.Mesh(beamGeo, steelMat);
        beam.position.copy(bp);
        beam.rotation.y = -heading(m);
        group.add(beam);

        const col = new T.Mesh(new T.BoxGeometry(0.28, archH, 0.28), steelMat);
        const cp = roadPoint(m, sx, archH * 0.5);
        col.position.copy(cp);
        col.rotation.y = -heading(m);
        group.add(col);
      }
    }
  }

  return group;
}

function buildAlpineForestAndRocks() {
  const group = new T.Group();
  group.name = 'GlacierNature';

  const rnd = random(20261230);
  const pineGreenMat = new T.MeshStandardMaterial({ color: 0x1e3828, roughness: 0.92 });
  const pineSnowMat = new T.MeshStandardMaterial({ color: 0xe6eff8, roughness: 0.72 });
  const rockMat = new T.MeshStandardMaterial({ color: 0x626b76, roughness: 0.9 });

  const treeMatrices = [];
  const capMatrices = [];
  const rockMatrices = [];
  const dummy = new T.Object3D();

  const p = new T.Vector3();
  for (let d = -80; d < LENGTH + 120; d += 11) {
    if (ranges(d, tunnels, 10) || ranges(d, bridges, 12)) continue;
    // Higher density near valley & timber climb; sparser above 420 m treeline
    const alt = altitude(d);
    const density = alt > 430 ? 0.35 : 0.85;
    for (const side of [-1, 1]) {
      const count = rnd() < density ? (alt > 430 ? 1 : 2) : 0;
      for (let i = 0; i < count; i++) {
        const l = side * (9.5 + rnd() * rnd() * 98);
        roadPoint(d + (rnd() - 0.5) * 9, l, 0, p);
        const y = glacierBankHeight(d, l, p.x, p.z);
        // Skip trees below frozen lake level
        if (d > 140 && d < 1360 && l < -12 && y < 17.5) continue;

        const scale = 0.75 + rnd() * 1.15;
        dummy.position.set(p.x, y + 3.8 * scale, p.z);
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        treeMatrices.push(dummy.matrix.clone());

        dummy.position.set(p.x, y + 6.4 * scale, p.z);
        dummy.scale.set(scale * 0.92, scale * 0.82, scale * 0.92);
        dummy.updateMatrix();
        capMatrices.push(dummy.matrix.clone());
      }

      // Scattered snow-dusted alpine boulders hugging rocky cuts
      if (rnd() < 0.32) {
        const l = side * (8.4 + rnd() * 24);
        roadPoint(d + (rnd() - 0.5) * 8, l, 0, p);
        const y = glacierBankHeight(d, l, p.x, p.z);
        if (!(d > 140 && d < 1360 && l < -12 && y < 17.2)) {
          const rs = 0.9 + rnd() * 2.2;
          dummy.position.set(p.x, y + rs * 0.35, p.z);
          dummy.rotation.set(rnd() * 0.6, rnd() * Math.PI * 2, rnd() * 0.6);
          dummy.scale.set(rs * (0.9 + rnd() * 0.5), rs * (0.55 + rnd() * 0.35), rs);
          dummy.updateMatrix();
          rockMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  // Multi-tiered crisp pine silhouette + white snow cap (2 draw calls total!)
  const pineGeo = new T.ConeGeometry(2.65, 9.2, 7);
  const capGeo = new T.ConeGeometry(2.2, 5.1, 7);
  const pineMesh = new T.InstancedMesh(pineGeo, pineGreenMat, treeMatrices.length);
  const capMesh = new T.InstancedMesh(capGeo, pineSnowMat, capMatrices.length);
  treeMatrices.forEach((m, i) => pineMesh.setMatrixAt(i, m));
  capMatrices.forEach((m, i) => capMesh.setMatrixAt(i, m));
  pineMesh.instanceMatrix.needsUpdate = true;
  capMesh.instanceMatrix.needsUpdate = true;
  group.add(pineMesh, capMesh);

  const rockGeo = new T.DodecahedronGeometry(1.15, 0);
  const rockMesh = new T.InstancedMesh(rockGeo, rockMat, rockMatrices.length);
  rockMatrices.forEach((m, i) => rockMesh.setMatrixAt(i, m));
  rockMesh.instanceMatrix.needsUpdate = true;
  group.add(rockMesh);

  return group;
}

function buildChaseMasterGantries() {
  const group = new T.Group();
  group.name = 'GlacierGantries';
  const trussMat = new T.MeshStandardMaterial({ color: 0x1e2530, metalness: 0.72, roughness: 0.34 });

  const defs = [
    { d: 0, title: 'CHASE MASTER', sub: 'GLACIER PASS · 12M WIDE', accent: '#ff6b00' },
    { d: LENGTH, title: 'FINISH', sub: 'GLACIER SUMMIT · 6.0 KM', accent: '#38bdf8' },
  ];

  for (const def of defs) {
    const a = heading(def.d);
    const center = roadPoint(def.d, 0, 0);
    const g = new T.Group();
    g.position.copy(center);
    g.rotation.y = -a;

    // Twin steel legs outside 12 m pavement
    for (const sx of [-7.3, 7.3]) {
      const leg = new T.Mesh(new T.BoxGeometry(0.65, 8.6, 0.65), trussMat);
      leg.position.set(sx, 4.3, 0);
      g.add(leg);
    }

    // Overhead bridge box
    const beam = new T.Mesh(new T.BoxGeometry(15.6, 2.05, 0.9), trussMat);
    beam.position.set(0, 7.8, 0);
    g.add(beam);

    // Double-sided high-contrast Chase Master banner
    const tex = createGantryBannerTexture(def.title, def.sub, def.accent);
    const bannerMat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide });
    const banner = new T.Mesh(new T.PlaneGeometry(14.8, 1.85), bannerMat);
    banner.position.set(0, 7.8, 0.48);
    g.add(banner);
    const bannerBack = banner.clone();
    bannerBack.position.z = -0.48;
    bannerBack.rotation.y = Math.PI;
    g.add(bannerBack);

    group.add(g);
  }
  return group;
}

export function buildGlacierWorld(materials) {
  const root = new T.Group();
  root.name = 'GlacierPassWorld';

  root.add(buildRoadRibbon(materials));
  root.add(buildTerrainCorridor(materials));
  root.add(buildFrozenLakes());
  root.add(buildGuardrailsAndMarkers());
  root.add(buildTunnelsAndBridge());
  root.add(buildAlpineForestAndRocks());
  root.add(buildChaseMasterGantries());

  // Set static transforms once for crisp performance
  root.updateMatrixWorld(true);
  return root;
}
