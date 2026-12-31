/**
 * CHASE MASTER — Standalone AAA Snow World Builder for GLACIER PASS (12m Wide)
 *
 * Uses 100% real uploaded alpine GLB assets (`/models/glacier/*.glb`) instanced cleanly
 * along `glacierRoute.js` on top of Strada's real PBR `surfaceMaterials` (`road`, `hill`):
 *  - 12.0 m crowned icy/wet asphalt road with Strada snow shoulders, mirror puddles & car AO
 *  - Sweeping alpine mountain corridor & frozen glacier ice lake (valley basin 160–1340 m)
 *  - Tunnel #1 (1820–2080 m): `snow_gallery_shed.glb` avalanche gallery + warm sodium lighting
 *  - Tunnel #2 (3240–3500 m): `tunnel_portal.glb` + `tunnel_segment.glb` with glowing white LEDs
 *  - Viaduct Bridge (2420–2720 m): `bridge_span_deck.glb` + `bridge_pylon_aframe.glb` twin towers
 *  - Forest & cliffs: `snow_pine_heavy.glb`, `alpine_pine_tall.glb`, `alpine_pine_cluster.glb`,
 *    `alpine_canopy_overhang.glb`, `snow_bank_cliff.glb`, `alpine_road_sign.glb`
 *  - Continuous galvanized W-beam guardrails & CHASE MASTER start/finish gantries
 *
 * Zero procedural cone trees, zero slab tunnels, zero stick bridges.
 */
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  LENGTH,
  PAVE,
  RAIL,
  tunnels,
  bridges,
  lakes,
  roadPoint,
  heading,
  grade,
  bank,
  curve,
  ranges,
  tunnelShade,
  bridgeExtent,
  glacierBankHeight,
  random,
} from './glacierRoute.js';

const GLB_BASE = '/models/glacier';

const GLB_FILES = {
  tunnelSegment: 'tunnel_segment.glb',
  tunnelPortal: 'tunnel_portal.glb',
  snowGallery: 'snow_gallery_shed.glb',
  bridgeDeck: 'bridge_span_deck.glb',
  bridgePylon: 'bridge_pylon_aframe.glb',
  pineHeavy: 'snow_pine_heavy.glb',
  pineTall: 'alpine_pine_tall.glb',
  pineCluster: 'alpine_pine_cluster.glb',
  canopy: 'alpine_canopy_overhang.glb',
  cliff: 'snow_bank_cliff.glb',
  sign: 'alpine_road_sign.glb',
};

function createGantryBannerTexture(title, subtitle, accentHex = '#ff6b00') {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0c1018';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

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

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, canvas.width, 10);
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);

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

function createFrozenLakeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, '#96c0e2');
  g.addColorStop(0.5, '#72a3cb');
  g.addColorStop(1, '#b3d4ee');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  const rnd = random(90210);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(235,246,255,${0.08 + rnd() * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(rnd() * 512, rnd() * 512, 24 + rnd() * 75, 10 + rnd() * 28, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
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
  // Lateral cross-section offsets across 12.0 m pavement + shoulders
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
      const crown = -0.00075 * l * l + (Math.abs(l) > PAVE ? -0.08 : 0.0);
      roadPoint(d, l, crown, p);
      const vi = r * cols + c;
      pos[vi * 3] = p.x;
      pos[vi * 3 + 1] = p.y;
      pos[vi * 3 + 2] = p.z;
      norm[vi * 3] = up.x;
      norm[vi * 3 + 1] = up.y;
      norm[vi * 3 + 2] = up.z;
      uv[vi * 2] = (l / PAVE) * 4.25;
      uv[vi * 2 + 1] = d;
      if (inTun > 0.01) {
        tone[vi * 3] = 0.92 * inTun;
        tone[vi * 3 + 1] = 0.72 * inTun;
        tone[vi * 3 + 2] = 0.44 * inTun;
      } else if (onBr > 0.5 && Math.abs(l) > 6.25) {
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
      // Right-hand upward winding: (+right) x (+forward -Z) = (+Y)!
      indices.push(i0, i1, i2, i1, i3, i2);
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
  // Dense cross-section near shoulders/tunnels (±6.35..±22) eliminates diagonal clipping through tunnel walls/ceilings!
  const latOffsets = [
    -360, -250, -175, -120, -82, -54, -34, -22, -16.5, -13, -9.5, -6.35,
    6.35, 9.5, 13, 16.5, 22, 34, 54, 82, 120, 175, 250, 360,
  ];
  const cols = latOffsets.length;
  const halfGapIdx = 11;

  const pos = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  const tone = new Float32Array(rows * cols * 3);
  const heightGrid = new Float32Array(rows * cols);
  const indices = [];

  const p = new T.Vector3();
  for (let r = 0; r < rows; r++) {
    const d = startD + r * step;
    for (let c = 0; c < cols; c++) {
      const l = latOffsets[c];
      roadPoint(d, l, 0, p);
      const y = glacierBankHeight(d, l, p.x, p.z);
      const vi = r * cols + c;
      heightGrid[vi] = y;
      pos[vi * 3] = p.x;
      pos[vi * 3 + 1] = y;
      pos[vi * 3 + 2] = p.z;
      // Strada groundFrag expects REAL METERS (l, d) — multiplying by 0.04 made `reach > 1` and discarded all terrain!
      uv[vi * 2] = l;
      uv[vi * 2 + 1] = d;
      tone[vi * 3] = 0.56;
      tone[vi * 3 + 1] = 0.60;
      tone[vi * 3 + 2] = 0.66;
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (c === halfGapIdx) continue;
      const i0 = r * cols + c;
      const i1 = i0 + 1;
      const i2 = i0 + cols;
      const i3 = i2 + 1;
      // Right-hand upward winding: (+right) x (+forward -Z) = (+Y)!
      // Previously (i0, i2, i1) pointed ALL mountain normals straight DOWN (n.y < 0),
      // killing snowField(), sun lighting, and FrontSide shadow depth!
      indices.push(i0, i1, i2, i1, i3, i2);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setAttribute('tone', new T.BufferAttribute(tone, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Defensive safeguard: ensure terrain normals always face upward hemisphere
  const nAttr = geo.attributes.normal;
  for (let i = 0; i < nAttr.count; i++) {
    if (nAttr.getY(i) < 0) {
      nAttr.setXYZ(i, -nAttr.getX(i), -nAttr.getY(i), -nAttr.getZ(i));
    }
  }
  nAttr.needsUpdate = true;
  geo.computeBoundingSphere();

  const mesh = new T.Mesh(geo, materials.hill);
  mesh.name = 'GlacierMountains';
  mesh.layers.set(0);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrixWorld();

  // Bilinear sampler on the exact rendered terrain grid so trees & cliffs never float above/below coarse faces!
  const sampleHeight = (d, l) => {
    const rf = Math.max(0, Math.min(rows - 1.001, (d - startD) / step));
    const r0 = Math.floor(rf);
    const fr = rf - r0;
    const minC = l < 0 ? 0 : halfGapIdx + 1;
    const maxC = l < 0 ? halfGapIdx : cols - 1;
    let c0 = minC;
    while (c0 < maxC - 1 && l > latOffsets[c0 + 1]) c0++;
    const c1 = Math.min(maxC, c0 + 1);
    const span = Math.max(1e-4, latOffsets[c1] - latOffsets[c0]);
    const fc = Math.max(0, Math.min(1, (l - latOffsets[c0]) / span));
    const h00 = heightGrid[r0 * cols + c0];
    const h01 = heightGrid[r0 * cols + c1];
    const h10 = heightGrid[(r0 + 1) * cols + c0];
    const h11 = heightGrid[(r0 + 1) * cols + c1];
    const h0 = h00 + (h01 - h00) * fc;
    const h1 = h10 + (h11 - h10) * fc;
    return h0 + (h1 - h0) * fr;
  };

  return { mesh, sampleHeight };
}

function buildFrozenLakes(u) {
  const group = new T.Group();
  group.name = 'GlacierFrozenLakes';

  const lakeVert = /*glsl*/`
    varying vec3 vWorldPos;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;
  const lakeFrag = /*glsl*/`
    uniform vec3 sun, keyLight, bounce, mist;
    uniform float clock, sight;
    varying vec3 vWorldPos;
    varying vec2 vUv;

    float h21(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = h21(i);
      float b = h21(i + vec2(1.0, 0.0));
      float c = h21(i + vec2(0.0, 1.0));
      float d = h21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main() {
      vec2 p = vWorldPos.xz;
      float t = clock * 0.25;
      float w1 = vnoise(p * 0.11 + vec2(t * 0.7, t * 0.35));
      float w2 = vnoise(p * 0.27 - vec2(t * 0.55, -t * 0.85));
      float w3 = vnoise(p * 0.62 + vec2(-t * 0.9, t * 0.45));
      float wave = w1 * 0.52 + w2 * 0.32 + w3 * 0.16;

      vec2 nxz = vec2(
        vnoise(p * 0.21 + vec2(0.35, t * 0.5)) - vnoise(p * 0.21 - vec2(0.35, -t * 0.5)),
        vnoise(p * 0.21 + vec2(t * 0.4, 0.35)) - vnoise(p * 0.21 - vec2(-t * 0.4, 0.35))
      ) * 0.28;
      vec3 N = normalize(vec3(nxz.x, 1.0, nxz.y));
      vec3 V = normalize(cameraPosition - vWorldPos);
      float ndv = clamp(dot(N, V), 0.0, 1.0);
      float fres = 0.06 + 0.94 * pow(1.0 - ndv, 4.0);

      // Deep realistic alpine glacial teal-slate water + patchy wind-blown frost ice sheets
      float icePatch = smoothstep(0.62, 0.86, vnoise(p * 0.025 + 4.2) * 0.7 + wave * 0.3);
      vec3 deepWater = vec3(0.055, 0.135, 0.185);
      vec3 shallowWater = vec3(0.115, 0.215, 0.275);
      vec3 base = mix(deepWater, shallowWater, 0.35 + 0.65 * wave);
      vec3 skyRefl = mix(mist * 0.95, bounce * 1.15, 0.35) + keyLight * 0.22 * pow(max(0.0, dot(reflect(-V, N), sun)), 24.0);
      vec3 col = mix(base * (bounce * 1.05 + keyLight * 0.28), skyRefl, fres * 0.78);

      // Specular sun shimmer across ripples
      vec3 H = normalize(V + sun);
      col += keyLight * (0.48 * pow(max(0.0, dot(N, H)), 110.0) + 0.12 * pow(max(0.0, dot(N, H)), 24.0));

      // Subtle crystalline snow/ice crust patches & soft frosted shoreline fade
      float edgeDist = min(min(vUv.x, 1.0 - vUv.x) * 2.2, min(vUv.y, 1.0 - vUv.y) * 5.0);
      float shore = 1.0 - smoothstep(0.04, 0.26, edgeDist + (w1 - 0.5) * 0.09);
      vec3 frost = mix(vec3(0.56, 0.64, 0.72), vec3(0.76, 0.82, 0.88), wave) * (bounce * 1.05 + keyLight * 0.42);
      col = mix(col, frost, clamp(icePatch * 0.52 + shore * 0.82, 0.0, 0.92));

      // Match Strada aerial distance haze
      float dist = length(cameraPosition - vWorldPos);
      float haze = 1.0 - exp(-dist * 0.00095);
      float fall = smoothstep(0.64, 1.0, dist / max(400.0, sight));
      col = mix(col, mist * 0.92, clamp(haze + fall * (1.0 - haze) * 0.55, 0.0, 1.0));

      float alpha = smoothstep(0.0, 0.10, edgeDist);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const mat = new T.ShaderMaterial({
    uniforms: u || {
      sun: { value: new T.Vector3(0.5, 0.3, -0.8) },
      keyLight: { value: new T.Vector3(1.0, 1.0, 1.05) },
      bounce: { value: new T.Vector3(0.62, 0.69, 0.78) },
      mist: { value: new T.Vector3(0.80, 0.85, 0.92) },
      clock: { value: 0 },
      sight: { value: 1850 },
    },
    vertexShader: lakeVert,
    fragmentShader: lakeFrag,
    transparent: true,
    depthWrite: true,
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
    m.renderOrder = 2;
    group.add(m);
  }
  return group;
}

function buildGuardrails() {
  const group = new T.Group();
  group.name = 'GlacierGuardrails';

  const railMat = new T.MeshStandardMaterial({
    color: 0xc4cdd8,
    metalness: 0.62,
    roughness: 0.38,
    envMapIntensity: 0.85,
  });
  const postMat = new T.MeshStandardMaterial({
    color: 0x3b444f,
    metalness: 0.45,
    roughness: 0.62,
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
      if (ranges(d, tunnels, 6) || ranges(d, bridges, 4)) continue;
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

      if (d % 12 === 0) {
        const base = roadPoint(d, lRail + side * 0.12, 0.35);
        postDummy.position.copy(base);
        postDummy.rotation.set(0, -a, 0);
        postDummy.updateMatrix();
        postMatrices.push(postDummy.matrix.clone());
      }
    }
  }

  const railGeo = new T.BufferGeometry();
  railGeo.setAttribute('position', new T.Float32BufferAttribute(railPositions, 3));
  railGeo.setAttribute('normal', new T.Float32BufferAttribute(railNormals, 3));
  railGeo.setIndex(railIndices);
  railGeo.computeBoundingSphere();
  const railMesh = new T.Mesh(railGeo, railMat);
  railMesh.material.side = T.DoubleSide;
  railMesh.castShadow = false;
  railMesh.receiveShadow = true;
  group.add(railMesh);

  if (postMatrices.length) {
    const postGeo = new T.BoxGeometry(0.11, 0.92, 0.11);
    const posts = new T.InstancedMesh(postGeo, postMat, postMatrices.length);
    postMatrices.forEach((m, i) => posts.setMatrixAt(i, m));
    posts.instanceMatrix.needsUpdate = true;
    group.add(posts);
  }
  return group;
}

function buildGantry(d, title, subtitle, accentHex) {
  const g = new T.Group();
  const p = roadPoint(d, 0, 0);
  g.position.copy(p);
  g.rotation.set(Math.atan(grade(d)), -heading(d), 0, 'YXZ');

  const steelMat = new T.MeshStandardMaterial({
    color: 0x262e38,
    metalness: 0.72,
    roughness: 0.34,
  });
  const bannerMat = new T.MeshStandardMaterial({
    map: createGantryBannerTexture(title, subtitle, accentHex),
    emissive: 0xffffff,
    emissiveMap: createGantryBannerTexture(title, subtitle, accentHex),
    emissiveIntensity: 0.52,
    roughness: 0.45,
    metalness: 0.1,
  });
  const colGeo = new T.BoxGeometry(0.55, 8.2, 0.55);
  const leftCol = new T.Mesh(colGeo, steelMat);
  leftCol.position.set(-7.4, 4.1, 0);
  const rightCol = new T.Mesh(colGeo, steelMat);
  rightCol.position.set(7.4, 4.1, 0);
  const beam = new T.Mesh(new T.BoxGeometry(15.6, 0.55, 0.7), steelMat);
  beam.position.set(0, 7.6, 0);
  const sign = new T.Mesh(new T.BoxGeometry(12.8, 2.1, 0.25), bannerMat);
  sign.position.set(0, 6.8, 0);
  g.add(leftCol, rightCol, beam, sign);
  return g;
}

/**
 * Extracts all drawable mesh parts from a loaded GLTF scene, baking each mesh's
 * local hierarchy transform into its geometry so `InstancedMesh` aligns accurately.
 */
function extractGlbParts(root, options = {}) {
  const {
    hideRoadMeshes = false,
    hideStayCables = false,
    doubleSide = false,
    envTex = null,
    isFoliage = false,
    castShadow = true,
    receiveShadow = true,
  } = options;

  const parts = [];
  root.updateMatrixWorld(true);
  const rootInv = new T.Matrix4().copy(root.matrixWorld).invert();
  const rel = new T.Matrix4();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const mat = mats[0];
    if (!mat) return;
    const mName = String(mat.name || '').toLowerCase();
    const oName = String(obj.name || '').toLowerCase();

    // Hide baked road/lane stripes on tunnels & bridges so Strada's 12 m mirror road renders with ZERO z-fighting
    if (hideRoadMeshes && (mName === 'road' || mName === 'paint' || /^(road|lane|asphalt|marking)/.test(oName))) {
      return;
    }
    // Hide floating diagonal cables inside tiled bridge_span_deck.glb — replaced with real pylon-to-deck cables!
    if (hideStayCables && (mName === 'stay' || /stay_cable/.test(oName))) {
      return;
    }

    const geo = obj.geometry.clone();
    rel.multiplyMatrices(rootInv, obj.matrixWorld);
    geo.applyMatrix4(rel);
    if (!geo.attributes.normal) geo.computeVertexNormals();

    const clonedMat = mat.clone();
    if (doubleSide) {
      clonedMat.side = T.DoubleSide;
    }
    if (envTex && (clonedMat.isMeshStandardMaterial || clonedMat.isMeshPhysicalMaterial)) {
      clonedMat.envMap = envTex;
      clonedMat.envMapIntensity = isFoliage ? 0.45 : mName === 'steel' || mName === 'zinc' || mName === 'alloy' ? 0.92 : 0.72;
    }
    if (isFoliage || /foliage|bough|leaf|needle/.test(mName)) {
      clonedMat.alphaTest = 0.42;
      clonedMat.transparent = false;
      clonedMat.depthWrite = true;
      clonedMat.side = T.DoubleSide;
      if ('roughness' in clonedMat) clonedMat.roughness = Math.max(clonedMat.roughness || 0.7, 0.78);
    }
    if (mName === 'led') {
      clonedMat.emissive = new T.Color(0xf4f8ff);
      clonedMat.emissiveIntensity = 2.4;
      clonedMat.color = new T.Color(0xffffff);
    } else if (mName === 'amber' || mName === 'reflector') {
      clonedMat.emissive = new T.Color(0xff9f2e);
      clonedMat.emissiveIntensity = 1.4;
    } else if (mName === 'red') {
      clonedMat.emissive = new T.Color(0xff2e2e);
      clonedMat.emissiveIntensity = 1.8;
    } else if (mName === 'gneiss') {
      // Lift overly dark charcoal rock albedo so outcrops read as alpine granite instead of black slabs
      if (clonedMat.color) clonedMat.color.setHex(0xb8c0ca);
      if ('roughness' in clonedMat) clonedMat.roughness = 0.88;
      if ('envMapIntensity' in clonedMat) clonedMat.envMapIntensity = 0.85;
    } else if (mName === 'drift') {
      if (clonedMat.color) clonedMat.color.setHex(0xeef4fa);
      if ('roughness' in clonedMat) clonedMat.roughness = 0.82;
    }
    if (clonedMat.map) {
      clonedMat.map.anisotropy = 4;
    }

    parts.push({ geo, mat: clonedMat, castShadow, receiveShadow });
  });
  return parts;
}

function addInstancedParts(parent, parts, matrices, layer = 0) {
  if (!parts.length || !matrices.length) return;
  for (const part of parts) {
    const inst = new T.InstancedMesh(part.geo, part.mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = part.castShadow;
    inst.receiveShadow = part.receiveShadow;
    inst.computeBoundingSphere();
    inst.frustumCulled = true;
    inst.layers.set(layer);
    parent.add(inst);
  }
}

/**
 * Groups instanced props (trees, cliffs) into ~420 m road sectors with real
 * bounding spheres so Android GPU frustum-culls behind-camera & distant assets!
 */
function addChunkedInstancedParts(parent, parts, entries, layer = 0, chunkSize = 420) {
  if (!parts.length || !entries.length) return;
  const buckets = new Map();
  for (const e of entries) {
    const key = Math.floor(e.d / chunkSize);
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(e.m);
  }
  for (const mats of buckets.values()) {
    addInstancedParts(parent, parts, mats, layer);
  }
}

export async function buildGlacierWorld(materials, envTex = null, onProgress = null) {
  const world = new T.Group();
  world.name = 'GlacierPassWorld';

  // Core Strada-shader terrain, 12m road, realistic glacial lake, guardrails & gantries render immediately
  world.add(buildRoadRibbon(materials));
  const { mesh: terrainMesh, sampleHeight } = buildTerrainCorridor(materials);
  world.add(terrainMesh);
  world.add(buildFrozenLakes(materials.hill?.uniforms || null));
  world.add(buildGuardrails());
  world.add(buildGantry(0, 'GLACIER PASS', '12M WIDE · SNOW SUMMIT START', '#38bdf8'));
  world.add(buildGantry(LENGTH, 'FINISH LINE', 'CHASE MASTER · 6.0 KM COMPLETE', '#ff6b00'));

  const loader = new GLTFLoader();
  const loadGlb = (file) =>
    new Promise((resolve) => {
      loader.load(
        `${GLB_BASE}/${file}`,
        (gltf) => resolve(gltf?.scene || null),
        undefined,
        (err) => {
          console.warn(`[GlacierWorld] Skipped ${file}:`, err?.message || err);
          resolve(null);
        }
      );
    });

  const keys = Object.keys(GLB_FILES);
  const loaded = {};
  let doneCount = 0;
  // Load in gentle batches of 3 so mobile Android never stalls on decode
  for (let i = 0; i < keys.length; i += 3) {
    const batch = keys.slice(i, i + 3);
    const results = await Promise.all(batch.map((k) => loadGlb(GLB_FILES[k])));
    batch.forEach((k, idx) => {
      loaded[k] = results[idx];
      doneCount++;
      onProgress?.(doneCount / keys.length, GLB_FILES[k]);
    });
  }

  const dummy = new T.Object3D();
  const rnd = random(424242);
  const p = new T.Vector3();

  // ── 1. TUNNEL #1 (1820–2080 m): Real Avalanche Snow Gallery Shed (`snow_gallery_shed.glb`, 24m)
  if (loaded.snowGallery) {
    const parts = extractGlbParts(loaded.snowGallery, {
      envTex,
      hideRoadMeshes: true,
      doubleSide: true,
      castShadow: true,
      receiveShadow: true,
    });
    const mats = [];
    const [tStart, tEnd] = tunnels[0];
    const span = tEnd - tStart;
    const count = Math.round(span / 24);
    const segLen = span / count;
    for (let i = 0; i < count; i++) {
      const d = tStart + (i + 0.5) * segLen;
      roadPoint(d, 0, -0.15, p);
      dummy.position.copy(p);
      dummy.rotation.set(Math.atan(grade(d)), -heading(d), Math.atan(bank(d)), 'YXZ');
      // 19.2 m wide GLB fits our 12 m road + snow shoulders cleanly at 0.88x X; exact-fit Z prevents overhang
      dummy.scale.set(0.88, 1.0, (segLen / 24) * 1.015);
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());
    }
    addInstancedParts(world, parts, mats, 0);
  }

  // ── 2. TUNNEL #2 (3240–3500 m): Real Concrete Highway Tunnel (`tunnel_portal.glb` + `tunnel_segment.glb`)
  if (loaded.tunnelSegment) {
    // Enable doubleSide on tunnels & gallery so zero backface gaps ever appear around portals
    const parts = extractGlbParts(loaded.tunnelSegment, {
      envTex,
      hideRoadMeshes: true,
      doubleSide: true,
      castShadow: true,
      receiveShadow: true,
    });
    const mats = [];
    const [tStart, tEnd] = tunnels[1];
    const span = tEnd - tStart;
    const count = Math.round(span / 24);
    const segLen = span / count;
    for (let i = 0; i < count; i++) {
      const d = tStart + (i + 0.5) * segLen;
      roadPoint(d, 0, -0.12, p);
      dummy.position.copy(p);
      dummy.rotation.set(Math.atan(grade(d)), -heading(d), Math.atan(bank(d)), 'YXZ');
      dummy.scale.set(0.92, 1.02, (segLen / 24) * 1.015);
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());
    }
    addInstancedParts(world, parts, mats, 0);
  }
  if (loaded.tunnelPortal) {
    const parts = extractGlbParts(loaded.tunnelPortal, {
      envTex,
      hideRoadMeshes: true,
      doubleSide: true,
      castShadow: true,
      receiveShadow: true,
    });
    const mats = [];
    const [tStart, tEnd] = tunnels[1];
    // Entrance portal facing player (-Z), exit portal rotated PI
    roadPoint(tStart + 2, 0, -0.12, p);
    dummy.position.copy(p);
    dummy.rotation.set(Math.atan(grade(tStart)), -heading(tStart), 0, 'YXZ');
    dummy.scale.set(0.92, 1.02, 1.0);
    dummy.updateMatrix();
    mats.push(dummy.matrix.clone());

    roadPoint(tEnd - 2, 0, -0.12, p);
    dummy.position.copy(p);
    dummy.rotation.set(-Math.atan(grade(tEnd)), -heading(tEnd) + Math.PI, 0, 'YXZ');
    dummy.scale.set(0.92, 1.02, 1.0);
    dummy.updateMatrix();
    mats.push(dummy.matrix.clone());
    addInstancedParts(world, parts, mats, 0);
  }

  // ── 3. HIGH STEEL VIADUCT BRIDGE (2420–2720 m): `bridge_span_deck.glb` + `bridge_pylon_aframe.glb`
  // Replace broken floating stub cables inside bridge_span_deck.glb with REAL pylon-to-deck steel cables!
  if (loaded.bridgeDeck) {
    const parts = extractGlbParts(loaded.bridgeDeck, {
      envTex,
      hideRoadMeshes: true,
      hideStayCables: true,
      castShadow: true,
      receiveShadow: true,
    });
    const mats = [];
    const [bStart, bEnd] = bridges[0];
    const span = bEnd - bStart;
    const count = Math.round(span / 24);
    const segLen = span / count;
    for (let i = 0; i < count; i++) {
      const d = bStart + (i + 0.5) * segLen;
      roadPoint(d, 0, -0.10, p);
      dummy.position.copy(p);
      dummy.rotation.set(Math.atan(grade(d)), -heading(d), 0, 'YXZ');
      dummy.scale.set(0.92, 1.0, (segLen / 24) * 1.015);
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());
    }
    addInstancedParts(world, parts, mats, 0);
  }
  const pylonStations = [2492, 2648];
  const PYLON_SX = 0.96;
  const PYLON_SY = 1.05;
  const PYLON_Y_OFF = -0.25;
  if (loaded.bridgePylon) {
    const parts = extractGlbParts(loaded.bridgePylon, {
      envTex,
      hideRoadMeshes: false,
      castShadow: true,
      receiveShadow: true,
    });
    const mats = [];
    for (const d of pylonStations) {
      roadPoint(d, 0, PYLON_Y_OFF, p);
      dummy.position.copy(p);
      dummy.rotation.set(0, -heading(d), 0, 'YXZ');
      dummy.scale.set(PYLON_SX, PYLON_SY, 1.0);
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());
    }
    addInstancedParts(world, parts, mats, 0);

    // Exact binary-measured steel saddle positions from bridge_pylon_aframe.glb (`saddles` primitive),
    // scaled by (PYLON_SX, PYLON_SY) + PYLON_Y_OFF and anchored to scaled deck steel girder (±8.00 m, +1.05 m)!
    const cableGeo = new T.CylinderGeometry(0.115, 0.115, 1.0, 6);
    const cableMat = new T.MeshStandardMaterial({
      color: 0x262d36,
      metalness: 0.78,
      roughness: 0.30,
      envMap: envTex || null,
      envMapIntensity: 0.95,
    });
    const cableMatrices = [];
    const upVec = new T.Vector3(0, 1, 0);
    const startPt = new T.Vector3();
    const endPt = new T.Vector3();
    const dirVec = new T.Vector3();
    const midPt = new T.Vector3();
    const quat = new T.Quaternion();
    const cableMat4 = new T.Matrix4();
    const scaleVec = new T.Vector3();
    const fanPairs = [
      { span: 16, rawY: 19.5, rawX: 5.54 },
      { span: 26, rawY: 21.5, rawX: 5.08 },
      { span: 36, rawY: 23.5, rawX: 4.62 },
      { span: 46, rawY: 25.5, rawX: 4.16 },
      { span: 55, rawY: 27.5, rawX: 3.70 },
      { span: 64, rawY: 29.5, rawX: 3.24 },
      { span: 72, rawY: 33.5, rawX: 2.32 },
    ];
    for (const dPylon of pylonStations) {
      for (const side of [-1, 1]) {
        for (const dirSign of [-1, 1]) {
          for (const pair of fanPairs) {
            roadPoint(
              dPylon,
              side * pair.rawX * PYLON_SX,
              pair.rawY * PYLON_SY + PYLON_Y_OFF,
              startPt
            );
            roadPoint(dPylon + dirSign * pair.span, side * 8.00, 1.05, endPt);
            dirVec.subVectors(endPt, startPt);
            const len = dirVec.length();
            if (len < 1) continue;
            dirVec.normalize();
            midPt.addVectors(startPt, endPt).multiplyScalar(0.5);
            quat.setFromUnitVectors(upVec, dirVec);
            scaleVec.set(1, len, 1);
            cableMat4.compose(midPt, quat, scaleVec);
            cableMatrices.push(cableMat4.clone());
          }
        }
      }
    }
    if (cableMatrices.length) {
      const cables = new T.InstancedMesh(cableGeo, cableMat, cableMatrices.length);
      cableMatrices.forEach((m, i) => cables.setMatrixAt(i, m));
      cables.instanceMatrix.needsUpdate = true;
      cables.castShadow = true;
      cables.receiveShadow = false;
      cables.frustumCulled = false;
      cables.layers.set(0);
      world.add(cables);
    }
  }

  // ── 4. NATURAL SNOW-COVERED GNEISS OUTCROPS (`snow_bank_cliff.glb`, deeply embedded so no flat cutout edges show!)
  if (loaded.cliff) {
    const parts = extractGlbParts(loaded.cliff, { envTex, castShadow: false, receiveShadow: true });
    const entries = [];
    for (let d = 1420; d < LENGTH - 100; d += 76) {
      // Never clip outcrops into tunnels, snow galleries, or viaduct bridge approaches
      if (ranges(d, bridges, 58) || ranges(d, tunnels, 64)) continue;
      for (const side of [-1, 1]) {
        if (rnd() > 0.44) continue;
        const baseScale = 0.62 + rnd() * 0.42;
        const sx = baseScale * (0.98 + rnd() * 0.30);
        const sy = baseScale * (0.44 + rnd() * 0.24);
        const sz = baseScale * (1.05 + rnd() * 0.25);
        const minClearance = PAVE + 12.0 + 11.5 * sx;
        const l = side * (minClearance + rnd() * 24.0);
        roadPoint(d, l, 0, p);
        // Embed base deeply (-4.2 m) so straight vertical cut walls remain buried in the snow bank
        const y = sampleHeight(d, l) - 4.2;
        dummy.position.set(p.x, y, p.z);
        dummy.rotation.set((rnd() - 0.5) * 0.08, -heading(d) + (side < 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.08);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        entries.push({ d, m: dummy.matrix.clone() });
      }
    }
    addChunkedInstancedParts(world, parts, entries, 0, 420);
  }

  // ── 5. REAL ALPINE & FROSTED SNOW PINE FOREST (sector-chunked frustum culling!)
  const heavyEntries = [];
  const tallEntries = [];
  const clusterEntries = [];
  const canopyEntries = [];

  for (let d = -80; d < LENGTH + 120; d += 15) {
    if (ranges(d, tunnels, 22) || ranges(d, bridges, 36)) continue;
    for (const side of [-1, 1]) {
      const count = d > 1400 && d < 4600 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        // Keep lake shoreline & Snow Gallery right-side valley scenic & open
        const isLakeView = side === -1 && d > 160 && d < 1340;
        const isGalleryVista = side === 1 && d > 1790 && d < 2110;
        if (isLakeView && rnd() > 0.25) continue;
        if (isGalleryVista && rnd() > 0.22) continue;
        const l = side * (isLakeView ? 14.0 + rnd() * 14 : isGalleryVista ? 32.0 + rnd() * 48 : 11.5 + rnd() * 68);
        const dd = d + (rnd() - 0.5) * 12;
        if (ranges(dd, tunnels, 16) || ranges(dd, bridges, 30)) continue;
        roadPoint(dd, l, 0, p);
        const y = sampleHeight(dd, l) - 0.65;
        if (y < 15.2) continue; // Never plant trees underwater in frozen lake!
        dummy.position.set(p.x, y, p.z);
        dummy.rotation.set((rnd() - 0.5) * 0.04, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.04);
        const s = 0.78 + rnd() * 0.72;
        dummy.scale.set(s, s * (0.88 + rnd() * 0.34), s);
        dummy.updateMatrix();

        const pick = rnd();
        const entry = { d: dd, m: dummy.matrix.clone() };
        if (pick < 0.40) heavyEntries.push(entry);
        else if (pick < 0.74) tallEntries.push(entry);
        else clusterEntries.push(entry);
      }
    }
    // Scenic overhanging canopy trees along lower valley approach
    if (d > 40 && d < 1450 && d % 60 === 0) {
      const side = rnd() > 0.5 ? 1 : -1;
      const l = side * 9.8;
      roadPoint(d, l, 0, p);
      const y = sampleHeight(d, l) - 0.55;
      dummy.position.set(p.x, y, p.z);
      dummy.rotation.set(0, -heading(d) + (side > 0 ? 0 : Math.PI), 0);
      const s = 0.85 + rnd() * 0.3;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      canopyEntries.push({ d, m: dummy.matrix.clone() });
    }
  }

  if (loaded.pineHeavy) {
    addChunkedInstancedParts(
      world,
      extractGlbParts(loaded.pineHeavy, { envTex, isFoliage: true, castShadow: false, receiveShadow: true }),
      heavyEntries,
      3,
      420
    );
  }
  if (loaded.pineTall) {
    addChunkedInstancedParts(
      world,
      extractGlbParts(loaded.pineTall, { envTex, isFoliage: true, castShadow: false, receiveShadow: true }),
      tallEntries,
      3,
      420
    );
  }
  if (loaded.pineCluster) {
    addChunkedInstancedParts(
      world,
      extractGlbParts(loaded.pineCluster, { envTex, isFoliage: true, castShadow: false, receiveShadow: true }),
      clusterEntries,
      3,
      420
    );
  }
  if (loaded.canopy) {
    addChunkedInstancedParts(
      world,
      extractGlbParts(loaded.canopy, { envTex, isFoliage: true, castShadow: false, receiveShadow: true }),
      canopyEntries,
      3,
      420
    );
  }

  // ── 6. REAL ALPINE ROAD SIGNS (`alpine_road_sign.glb`)
  if (loaded.sign) {
    const signMats = [];
    for (let d = 220; d < LENGTH - 180; d += 210) {
      if (ranges(d, tunnels, 16) || ranges(d, bridges, 16)) continue;
      const side = Math.abs(curve(d)) > 0.002 ? (curve(d) > 0 ? -1 : 1) : 1;
      const l = side * (RAIL + 1.35);
      roadPoint(d, l, 0.0, p);
      dummy.position.set(p.x, p.y - 0.15, p.z);
      dummy.rotation.set(0, -heading(d), 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      signMats.push(dummy.matrix.clone());
    }
    addInstancedParts(
      world,
      extractGlbParts(loaded.sign, { envTex, castShadow: true, receiveShadow: true }),
      signMats,
      0
    );
  }

  return world;
}
