import * as THREE from 'three';

/**
 * DesertDunesEnvironment.js
 * ---------------------------------------------------------------------------
 * Transforms `hw-desert` into a sweeping, sunlit Mojave & Sahara-inspired
 * Golden Dunes & Solar-Wind Highway:
 *  - Procedural wind-carved sand-ripple PBR normal map (aeolian dunes)
 *  - ZERO cluttered roadside grey rocks/boulders (dramatic mesas stay far on horizon)
 *  - Multi-arm sculpted 3D Saguaro cacti (2 distinct silhouettes, InstancedMesh)
 *  - Clustered desert agave rosettes & sagebrush scrub tufts along dune troughs
 *  - Photovoltaic Solar Panel Farm parks (metallic-indigo PV cell grids on steel racks
 *    + inverter substations) complementing the spinning wind turbines
 *  - Delicate GPU-driven warm wind-blown sand-dust shimmer (soft circular motes, zero boxes)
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

/**
 * Generates a tileable 512x512 wind-carved sand ripple PBR normal map
 * so the rolling desert dunes catch crisp sunlight & sunset grazing sheen!
 */
export function createDesertSandRipplePbrMaps() {
  const size = 512;
  const heights = new Float32Array(size * size);

  const twoPi = Math.PI * 2.0;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Aeolian wind ripples running diagonally with organic sinusoidal drift
      const warp =
        Math.sin((u * 2.0 + v * 1.0) * twoPi) * 0.24 +
        Math.cos((u * 3.0 - v * 2.0) * twoPi) * 0.14;
      const primaryRipple = Math.sin((u * 14.0 + v * 5.0 + warp) * twoPi);
      // Asymmetric windward/leeward sand crest shaping
      const sharpCrest = primaryRipple + 0.28 * Math.sin(2.0 * (u * 14.0 + v * 5.0 + warp) * twoPi);
      const secondaryRipple = Math.sin((u * 28.0 + v * 10.0 - warp * 0.8) * twoPi) * 0.22;
      const broadUndulation = Math.sin((u * 3.0 - v * 4.0) * twoPi) * 0.35;

      // Subtle fine quartz sand grain hash
      const hHash = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      const grain = (hHash - Math.floor(hHash) - 0.5) * 0.14;

      heights[y * size + x] = sharpCrest * 0.62 + secondaryRipple + broadUndulation + grain;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  const strength = 2.15;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hU = heights[ym * size + x];
      const hD = heights[yp * size + x];

      let nx = (hL - hR) * strength;
      let ny = (hU - hD) * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx + 0] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const normalMap = new THREE.CanvasTexture(canvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(16, 10);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 8;
  normalMap.needsUpdate = true;

  return { normalMap };
}

/**
 * Generates crisp photovoltaic silicon cell grid texture with silver busbars & aluminum frame.
 */
function createSolarPanelTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Deep monocrystalline photovoltaic blue-indigo gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0.0, '#10244a');
  grad.addColorStop(0.5, '#173668');
  grad.addColorStop(1.0, '#0d1e3e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Cell grid (6 cols x 8 rows)
  const cols = 6;
  const rows = 8;
  const cw = size / cols;
  const ch = size / rows;

  ctx.strokeStyle = 'rgba(186, 214, 245, 0.45)';
  ctx.lineWidth = 2;
  for (let c = 1; c < cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cw, 0);
    ctx.lineTo(c * cw, size);
    ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * ch);
    ctx.lineTo(size, r * ch);
    ctx.stroke();
  }

  // Thin fine horizontal silver collector busbars
  ctx.strokeStyle = 'rgba(148, 190, 232, 0.22)';
  ctx.lineWidth = 1;
  for (let r = 0; r < rows; r++) {
    const yMid = r * ch + ch * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, yMid);
    ctx.lineTo(size, yMid);
    ctx.stroke();
  }

  // Anodized silver aluminum outer bezel
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a realistic sculpted multi-arm Saguaro cactus geometry (ribbed vertical column,
 * rounded crown, and 2 or 3 organic elbow arms) with smooth vertex AO shading.
 */
function buildSaguaroCactusGeometry(WU, variant = 0) {
  const parts = [];

  const mainH = (variant === 0 ? 5.6 : 4.8) * WU;
  const mainR = (variant === 0 ? 0.36 : 0.33) * WU;

  // Slightly fluted trunk using 10 radial segments
  const trunk = new THREE.CylinderGeometry(mainR * 0.88, mainR * 1.05, mainH, 10, 4);
  const tPos = trunk.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const angle = Math.atan2(z, x);
    const rib = 1.0 + 0.08 * Math.cos(angle * 10.0);
    tPos.setX(i, x * rib);
    tPos.setZ(i, z * rib);
  }
  trunk.translate(0, mainH * 0.5, 0);
  trunk.computeVertexNormals();
  parts.push(trunk);

  // Rounded dome top
  const crown = new THREE.SphereGeometry(mainR * 0.88, 10, 6);
  crown.translate(0, mainH, 0);
  parts.push(crown);

  // Helper to attach an organic curved elbow arm
  const addArm = (attachFrac, dirAngle, outLenM, upLenM, armRFrac) => {
    const armR = mainR * armRFrac;
    const attachY = mainH * attachFrac;
    const outLen = outLenM * WU;
    const upLen = upLenM * WU;
    const cosA = Math.cos(dirAngle);
    const sinA = Math.sin(dirAngle);

    // Horizontal elbow segment
    const horiz = new THREE.CylinderGeometry(armR * 0.92, armR, outLen, 8);
    horiz.rotateZ(-Math.PI * 0.5);
    horiz.translate(outLen * 0.5, 0, 0);
    horiz.rotateY(-dirAngle);
    horiz.translate(0, attachY, 0);
    parts.push(horiz);

    // Elbow knuckle sphere
    const elbowX = cosA * outLen;
    const elbowZ = sinA * outLen;
    const elbow = new THREE.SphereGeometry(armR * 0.95, 8, 6);
    elbow.translate(elbowX, attachY, elbowZ);
    parts.push(elbow);

    // Vertical upward arm
    const vert = new THREE.CylinderGeometry(armR * 0.82, armR * 0.94, upLen, 8);
    vert.translate(elbowX, attachY + upLen * 0.5, elbowZ);
    parts.push(vert);

    // Arm dome cap
    const cap = new THREE.SphereGeometry(armR * 0.82, 8, 5);
    cap.translate(elbowX, attachY + upLen, elbowZ);
    parts.push(cap);
  };

  if (variant === 0) {
    addArm(0.46, 0.0, 0.92, 2.35, 0.76);
    addArm(0.58, Math.PI, 0.85, 1.85, 0.72);
    addArm(0.38, Math.PI * 0.58, 0.72, 1.25, 0.64);
  } else {
    addArm(0.44, 0.25, 0.86, 2.05, 0.75);
    addArm(0.56, Math.PI + 0.35, 0.78, 1.45, 0.68);
  }

  const merged = mergeGeos(parts);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();

  // Soft vertical AO + sunlit crown vertex coloring
  const pos = merged.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cDark = new THREE.Color(0x3a5732);
  const cMid = new THREE.Color(0x527541);
  const cTop = new THREE.Color(0x6e9150);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h01 = THREE.MathUtils.clamp(pos.getY(i) / (mainH + 0.4 * WU), 0, 1);
    if (h01 < 0.45) {
      tmp.copy(cDark).lerp(cMid, h01 / 0.45);
    } else {
      tmp.copy(cMid).lerp(cTop, (h01 - 0.45) / 0.55);
    }
    cols[i * 3 + 0] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  merged.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return merged;
}

/**
 * Builds spiky desert agave rosette & dry sagebrush scrub cluster geometry.
 */
function buildDesertAgaveScrubGeometry(WU) {
  const parts = [];
  const bladeCount = 11;

  for (let i = 0; i < bladeCount; i++) {
    const tier = i < 6 ? 0 : 1;
    const angle = (i / (tier === 0 ? 6 : 5)) * Math.PI * 2 + tier * 0.45;
    const len = (tier === 0 ? 1.05 : 0.78) * WU;
    const tilt = tier === 0 ? 0.92 : 0.46;

    const blade = new THREE.ConeGeometry(0.14 * WU, len, 4);
    blade.scale(1.0, 1.0, 0.32);
    blade.translate(0, len * 0.5, 0);
    blade.rotateX(tilt);
    blade.rotateY(angle);
    parts.push(blade);
  }

  const merged = mergeGeos(parts);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();

  const pos = merged.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(0x4c5a38);
  const cTip = new THREE.Color(0x9ca46e);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h01 = THREE.MathUtils.clamp(pos.getY(i) / (1.05 * WU), 0, 1);
    tmp.copy(cBase).lerp(cTip, h01);
    cols[i * 3 + 0] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  merged.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return merged;
}

/**
 * Builds a realistic multi-panel Photovoltaic Solar Rack (steel stanchions + crossbeam
 * + tilted solar PV panel deck) split into steel frame + reflective PV panel geometries.
 */
function buildSolarRackGeometries(WU) {
  const frameParts = [];
  const panelParts = [];

  const rackW = 7.4 * WU;
  const rackD = 3.2 * WU;
  const postH = 1.65 * WU;
  const tiltRad = 0.42; // ~24 deg optimal desert solar tilt

  // Galvanized steel support stanchions + concrete footing blocks
  for (const px of [-2.4 * WU, 0, 2.4 * WU]) {
    const post = new THREE.BoxGeometry(0.18 * WU, postH, 0.18 * WU);
    post.translate(px, postH * 0.5, 0);
    frameParts.push(post);

    const foot = new THREE.BoxGeometry(0.42 * WU, 0.24 * WU, 0.42 * WU);
    foot.translate(px, 0.12 * WU, 0);
    frameParts.push(foot);
  }

  // Horizontal torque tube + tilted frame rails
  const torqueTube = new THREE.BoxGeometry(rackW * 0.96, 0.16 * WU, 0.16 * WU);
  torqueTube.translate(0, postH, 0);
  frameParts.push(torqueTube);

  const frameBacking = new THREE.BoxGeometry(rackW, 0.10 * WU, rackD);
  frameBacking.rotateX(tiltRad);
  frameBacking.translate(0, postH + 0.08 * WU, 0);
  frameParts.push(frameBacking);

  // Reflective photovoltaic silicon panel surface resting cleanly atop the frame
  const panelSurface = new THREE.PlaneGeometry(rackW * 0.98, rackD * 0.97, 1, 1);
  panelSurface.rotateX(-Math.PI * 0.5 + tiltRad);
  panelSurface.translate(0, postH + 0.15 * WU, 0);
  panelParts.push(panelSurface);

  const frameGeo = mergeGeos(frameParts);
  const panelGeo = mergeGeos(panelParts);
  for (let i = 0; i < frameParts.length; i++) frameParts[i].dispose();
  for (let i = 0; i < panelParts.length; i++) panelParts[i].dispose();

  return { frameGeo, panelGeo };
}

/**
 * GPU-driven subtle warm wind-blown desert sand-dust shimmer (soft radial motes, zero boxes!).
 */
function createDesertSandDriftSystem(WU, BASE_GROUND_Y, trackGeo, trackMat) {
  const COUNT = 460;
  const boxX = 76.0 * WU;
  const boxY = 14.0 * WU;
  const boxZ = 150.0 * WU;

  const positions = new Float32Array(COUNT * 3);
  const seeds = new Float32Array(COUNT * 3);

  let s = 88213;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < COUNT; i++) {
    positions[i * 3 + 0] = (rand() - 0.5) * boxX;
    positions[i * 3 + 1] = rand() * boxY;
    positions[i * 3 + 2] = (rand() - 0.5) * boxZ;

    seeds[i * 3 + 0] = rand() * 6.2831; // phase
    seeds[i * 3 + 1] = 0.6 + rand() * 0.95; // wind drift speed
    seeds[i * 3 + 2] = 0.55 + rand() * 0.95; // size factor
  }

  const geo = trackGeo(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const uniforms = {
    uTime: { value: 0.0 },
    uAnchor: { value: new THREE.Vector3(0, BASE_GROUND_Y, 0) },
    uBoxSize: { value: new THREE.Vector3(boxX, boxY, boxZ) },
    uColor: { value: new THREE.Color(0xf5deb4) },
    uOpacity: { value: 0.34 },
  };

  const mat = trackMat(
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform vec3 uAnchor;
        uniform vec3 uBoxSize;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float phase = aSeed.x;
          float spd = aSeed.y;
          // Gentle horizontal desert crosswind drift + soft vertical wave
          p.x += uTime * 0.018 * spd;
          p.y += sin(uTime * 0.9 + phase) * 0.0045;
          p.z += uTime * 0.006 * spd;

          vec3 rel = p - vec3(uAnchor.x, 0.0, uAnchor.z);
          rel.x = mod(rel.x + uBoxSize.x * 0.5, uBoxSize.x) - uBoxSize.x * 0.5;
          rel.y = mod(p.y, uBoxSize.y);
          rel.z = mod(rel.z + uBoxSize.z * 0.5, uBoxSize.z) - uBoxSize.z * 0.5;

          vec3 worldPos = vec3(uAnchor.x + rel.x, uAnchor.y + rel.y + 0.001, uAnchor.z + rel.z);
          vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
          float dist = max(0.012, -mvPosition.z);

          // Fade out close to camera & far at edge so zero jarring pop-in
          float nearFade = smoothstep(0.018, 0.055, dist);
          float farFade = 1.0 - smoothstep(0.24, 0.44, dist);
          float heightFade = 1.0 - smoothstep(uBoxSize.y * 0.55, uBoxSize.y, rel.y);
          vAlpha = nearFade * farFade * heightFade;

          float ptSize = (1.65 * aSeed.z) / dist;
          gl_PointSize = clamp(ptSize, 1.5, 5.2);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;
          float soft = pow(max(0.0, 1.0 - r2 * 4.0), 1.8);
          float a = soft * vAlpha * uOpacity;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    })
  );

  const points = new THREE.Points(geo, mat);
  points.name = 'DesertSandDriftParticles';
  points.frustumCulled = false;
  points.renderOrder = 4;

  return {
    points,
    update(t, anchorX, anchorZ) {
      uniforms.uTime.value = t;
      uniforms.uAnchor.value.set(anchorX, BASE_GROUND_Y, anchorZ);
    },
    applyTod(todKey) {
      if (todKey === 'sunset') {
        uniforms.uColor.value.setHex(0xffd29a);
        uniforms.uOpacity.value = 0.42;
      } else if (todKey === 'night') {
        uniforms.uColor.value.setHex(0x6e85a8);
        uniforms.uOpacity.value = 0.14;
      } else if (todKey === 'dawn') {
        uniforms.uColor.value.setHex(0xe8dfd0);
        uniforms.uOpacity.value = 0.46;
      } else {
        uniforms.uColor.value.setHex(0xf5e0b8);
        uniforms.uOpacity.value = 0.34;
      }
    },
  };
}

/**
 * Populates the entire `hw-desert` Golden Dunes & Solar-Wind Highway scenery!
 */
export function populateDesertDunesWorld({
  WU,
  BASE_GROUND_Y,
  TOTAL_WINDOW_WU,
  roadHalfWidthM,
  FLANK_START_OFFSET_M,
  sampleFlankTerrainHeightM,
  trackGeo,
  trackMat,
  trackTex,
  registerWrappedInstances,
  registerNormalizedGlbAssembly,
  loadNormalizedDesertTreePack,
  loadNormalizedCanyonCliffPack,
  landmarksGroup,
  windTurbineRotors,
  isDisposedRef,
}) {
  let dSeed = 5209;
  const dRand = () => {
    dSeed = (dSeed * 16807) % 2147483647;
    return (dSeed - 1) / 2147483646;
  };

  // -------------------------------------------------------------------------
  // 1. PHOTOVOLTAIC SOLAR PANEL FARMS (3 clean roadside parks on open flats)
  // -------------------------------------------------------------------------
  const solarTex = trackTex(createSolarPanelTexture());
  const { frameGeo: solarFrameGeo, panelGeo: solarPanelGeo } = buildSolarRackGeometries(WU);
  trackGeo(solarFrameGeo);
  trackGeo(solarPanelGeo);

  const solarFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa4b0,
      roughness: 0.48,
      metalness: 0.68,
      envMapIntensity: 0.72,
    })
  );
  const solarPanelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: solarTex,
      roughness: 0.18,
      metalness: 0.46,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.25,
      side: THREE.DoubleSide,
    })
  );

  const solarFarmZones = [
    { side: 1, centerZ: -190.0 * WU, rows: 3, cols: 4 },
    { side: -1, centerZ: -560.0 * WU, rows: 3, cols: 4 },
    { side: 1, centerZ: -930.0 * WU, rows: 3, cols: 3 },
  ];

  const solarPlacements = [];
  const keepoutZones = [];

  for (let f = 0; f < solarFarmZones.length; f++) {
    const farm = solarFarmZones[f];
    const baseLatM = roadHalfWidthM + 16.5;
    keepoutZones.push({
      side: farm.side,
      zMin: farm.centerZ - 42.0 * WU,
      zMax: farm.centerZ + 42.0 * WU,
      latMin: baseLatM - 5.0,
      latMax: baseLatM + farm.cols * 9.5 + 8.0,
    });

    for (let r = 0; r < farm.rows; r++) {
      const rz = farm.centerZ + (r - (farm.rows - 1) * 0.5) * 11.0 * WU;
      for (let c = 0; c < farm.cols; c++) {
        const latM = baseLatM + c * 9.2;
        const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
        const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, rz, farm.side) - 0.12;
        solarPlacements.push({
          x: farm.side * latM * WU,
          y: BASE_GROUND_Y + groundLiftM * WU,
          z: rz,
          rx: 0,
          ry: 0, // Panels angled south toward desert sun
          rz: 0,
          sx: 1,
          sy: 1,
          sz: 1,
        });
      }
    }
  }

  registerWrappedInstances(
    new THREE.InstancedMesh(solarFrameGeo, solarFrameMat, solarPlacements.length),
    solarPlacements,
    false
  );
  registerWrappedInstances(
    new THREE.InstancedMesh(solarPanelGeo, solarPanelMat, solarPlacements.length),
    solarPlacements,
    false
  );

  function isInSolarKeepout(side, latM, zWu) {
    for (let i = 0; i < keepoutZones.length; i++) {
      const kz = keepoutZones[i];
      if (kz.side !== side) continue;
      if (latM >= kz.latMin && latM <= kz.latMax && zWu >= kz.zMin && zWu <= kz.zMax) {
        return true;
      }
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // 2. MULTI-ARM SAGUARO CACTI (2 sculpted silhouettes, olive-sage PBR)
  // -------------------------------------------------------------------------
  const cactusGeoA = trackGeo(buildSaguaroCactusGeometry(WU, 0));
  const cactusGeoB = trackGeo(buildSaguaroCactusGeometry(WU, 1));
  const cactusMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.22,
      vertexColors: true,
    })
  );

  const cactusPlacementsA = [];
  const cactusPlacementsB = [];
  for (let i = 0; i < 84; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latM = roadHalfWidthM + 6.5 + Math.pow(dRand(), 1.15) * 58.0;
    const cz = -(i / 84) * TOTAL_WINDOW_WU - dRand() * 11.0 * WU;
    if (isInSolarKeepout(side, latM, cz)) continue;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, cz, side) - 0.14;
    const sc = 0.72 + dRand() * 0.62;
    const entry = {
      x: side * latM * WU,
      y: BASE_GROUND_Y + groundLiftM * WU,
      z: cz,
      rx: (dRand() - 0.5) * 0.05,
      ry: dRand() * Math.PI * 2,
      rz: (dRand() - 0.5) * 0.05,
      sx: sc,
      sy: sc * (0.9 + dRand() * 0.24),
      sz: sc,
    };
    if (i % 2 === 0) {
      cactusPlacementsA.push(entry);
    } else {
      cactusPlacementsB.push(entry);
    }
  }

  if (cactusPlacementsA.length > 0) {
    registerWrappedInstances(
      new THREE.InstancedMesh(cactusGeoA, cactusMat, cactusPlacementsA.length),
      cactusPlacementsA,
      false
    );
  }
  if (cactusPlacementsB.length > 0) {
    registerWrappedInstances(
      new THREE.InstancedMesh(cactusGeoB, cactusMat, cactusPlacementsB.length),
      cactusPlacementsB,
      false
    );
  }

  // -------------------------------------------------------------------------
  // 3. DESERT AGAVE ROSETTES & SAGEBRUSH SCRUB CLUSTERS (Roadside & Dunes)
  // -------------------------------------------------------------------------
  const agaveGeo = trackGeo(buildDesertAgaveScrubGeometry(WU));
  const agaveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.18,
      vertexColors: true,
    })
  );

  const agavePlacements = [];
  for (let i = 0; i < 240; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latM = roadHalfWidthM + 4.4 + Math.pow(dRand(), 1.3) * 46.0;
    const az = -(i / 240) * TOTAL_WINDOW_WU - dRand() * 5.0 * WU;
    if (isInSolarKeepout(side, latM, az)) continue;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, az, side) - 0.08;
    const sc = 0.65 + dRand() * 0.95;
    agavePlacements.push({
      x: side * latM * WU,
      y: BASE_GROUND_Y + groundLiftM * WU,
      z: az,
      rx: 0,
      ry: dRand() * Math.PI * 2,
      rz: 0,
      sx: sc,
      sy: sc * (0.8 + dRand() * 0.4),
      sz: sc,
    });
  }

  registerWrappedInstances(
    new THREE.InstancedMesh(agaveGeo, agaveMat, agavePlacements.length),
    agavePlacements,
    false
  );

  // -------------------------------------------------------------------------
  // 4. SPARSE MOJAVE QUIVER TREES (`desert_tree_01.glb`) & FAR HORIZON MESAS
  //    (ZERO cluttered roadside boulders or rock faces!)
  // -------------------------------------------------------------------------
  const desertTreePlacements = [];
  for (let i = 0; i < 22; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latM = roadHalfWidthM + 9.0 + dRand() * 48.0;
    const tz = -(i / 22) * TOTAL_WINDOW_WU - dRand() * 14.0 * WU;
    if (isInSolarKeepout(side, latM, tz)) continue;
    const sc = 0.82 + dRand() * 0.68;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, tz, side) - 0.16;
    desertTreePlacements.push({
      x: side * latM * WU,
      y: BASE_GROUND_Y + groundLiftM * WU,
      z: tz,
      rx: 0,
      ry: dRand() * Math.PI * 2,
      rz: 0,
      sx: sc,
      sy: sc,
      sz: sc,
    });
  }

  // Dramatic warm sandstone mesas pushed FAR into the desert skyline (76m..138m)
  const desertMesaPlacements = [];
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latM = roadHalfWidthM + 76.0 + dRand() * 58.0;
    const mz = -(i / 10) * TOTAL_WINDOW_WU - dRand() * 26.0 * WU;
    const scX = 1.45 + dRand() * 0.95;
    const scY = 0.95 + dRand() * 0.85;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const groundLiftM = sampleFlankTerrainHeightM(distFromFlankM, mz, side) * 0.55 - 1.2;
    desertMesaPlacements.push({
      x: side * latM * WU,
      y: BASE_GROUND_Y + groundLiftM * WU,
      z: mz,
      rx: 0,
      ry: dRand() * Math.PI * 2,
      rz: 0,
      sx: scX,
      sy: scY,
      sz: 1.35 + dRand() * 0.75,
    });
  }

  loadNormalizedDesertTreePack().then((pack) => {
    if (isDisposedRef() || !pack || !pack.parts) return;
    registerNormalizedGlbAssembly(pack.parts, desertTreePlacements, false);
  });
  loadNormalizedCanyonCliffPack(0xd8a86e, 34.0).then((pack) => {
    if (isDisposedRef() || !pack || !pack.parts) return;
    registerNormalizedGlbAssembly(pack.parts, desertMesaPlacements, false);
  });

  // -------------------------------------------------------------------------
  // 5. POLISHED MULTI-PART SPINNING WIND TURBINES (placed cleanly on dunes)
  // -------------------------------------------------------------------------
  const turbineWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      roughness: 0.30,
      metalness: 0.22,
      envMapIntensity: 0.72,
    })
  );
  const turbineAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.52,
      metalness: 0.48,
    })
  );
  const turbinePlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7b756a,
      roughness: 0.88,
      metalness: 0.08,
    })
  );

  const towerH = 32.0 * WU;
  const bladeLen = 14.2 * WU;
  const plinthGeo = trackGeo(new THREE.CylinderGeometry(1.45 * WU, 2.0 * WU, 1.3 * WU, 10));
  const towerGeo = trackGeo(new THREE.CylinderGeometry(0.38 * WU, 0.98 * WU, towerH, 12));
  const nacelleGeo = trackGeo(new THREE.CylinderGeometry(0.68 * WU, 0.78 * WU, 3.3 * WU, 10));
  nacelleGeo.rotateX(Math.PI * 0.5);
  const spinnerGeo = trackGeo(new THREE.ConeGeometry(0.68 * WU, 1.65 * WU, 10));
  spinnerGeo.rotateX(Math.PI * 0.5);

  const bladeGeo = trackGeo(new THREE.CylinderGeometry(0.08 * WU, 0.48 * WU, bladeLen, 6));
  bladeGeo.scale(1.0, 1.0, 0.24);
  bladeGeo.translate(0, bladeLen * 0.5 + 0.3 * WU, 0);

  const numTurbines = 8;
  const turbineSpacingWu = TOTAL_WINDOW_WU / numTurbines;

  for (let i = 0; i < numTurbines; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const latM = roadHalfWidthM + 36.0 + (i % 3) * 18.0;
    const baseZ = -i * turbineSpacingWu - 35.0 * WU;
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
      speed: 1.35 + (i % 4) * 0.18,
      phase: i * 0.85,
    });
  }

  // -------------------------------------------------------------------------
  // 6. WARM DRIFTING DESERT SAND-DUST SHIMMER (GPU Points, zero boxes)
  // -------------------------------------------------------------------------
  const sandDriftSystem = createDesertSandDriftSystem(WU, BASE_GROUND_Y, trackGeo, trackMat);
  landmarksGroup.add(sandDriftSystem.points);

  return {
    update(t, anchorX, anchorZ) {
      sandDriftSystem.update(t, anchorX, anchorZ);
    },
    applyTod(todKey) {
      sandDriftSystem.applyTod(todKey);
    },
  };
}
