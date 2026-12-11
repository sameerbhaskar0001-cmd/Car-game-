import * as THREE from 'three';

/**
 * Generates a rich matte warm sandstone & slate-stone rooftop terrace texture
 * (#7A6F66 sandstone centers -> #5C5550 weathered slate stone pavers)
 * with architectural tile lines and natural mineral grain for zero white washout.
 */
function createCoastalTerraceTextures() {
  const s = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = s;
  colorCanvas.height = s;
  const ctx = colorCanvas.getContext('2d');

  if (ctx) {
    // 1. Warm sandstone & slate-stone rooftop terrace gradient (#7A6F66 -> #6B625A -> #5C5550)
    const baseGrad = ctx.createRadialGradient(s * 0.5, s * 0.5, 24, s * 0.5, s * 0.5, s * 0.5);
    baseGrad.addColorStop(0.0, '#7e7369');
    baseGrad.addColorStop(0.42, '#7a6f66');
    baseGrad.addColorStop(0.76, '#696059');
    baseGrad.addColorStop(1.0, '#5c5550');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, s, s);

    // 2. Subtle alternating warm sandstone / slate-stone tile blocks
    const tileStep = s / 10;
    let tileSeed = 901;
    const tileRand = () => {
      tileSeed = (tileSeed * 16807) % 2147483647;
      return (tileSeed - 1) / 2147483646;
    };
    for (let gx = 0; gx < 10; gx++) {
      for (let gy = 0; gy < 10; gy++) {
        const shade = tileRand();
        if (shade > 0.55) {
          ctx.fillStyle = 'rgba(225, 200, 174, 0.05)';
          ctx.fillRect(gx * tileStep, gy * tileStep, tileStep, tileStep);
        } else if (shade < 0.30) {
          ctx.fillStyle = 'rgba(40, 36, 34, 0.07)';
          ctx.fillRect(gx * tileStep, gy * tileStep, tileStep, tileStep);
        }
      }
    }

    // 3. Crisp stone slab grout lines & concentric rooftop deck rings
    ctx.lineWidth = 1.4;
    for (let x = tileStep; x < s; x += tileStep) {
      ctx.strokeStyle = 'rgba(32, 28, 25, 0.30)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, s);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(235, 212, 185, 0.07)';
      ctx.beginPath();
      ctx.moveTo(x + 1.3, 0);
      ctx.lineTo(x + 1.3, s);
      ctx.stroke();
    }
    for (let y = tileStep; y < s; y += tileStep) {
      ctx.strokeStyle = 'rgba(32, 28, 25, 0.30)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s, y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(235, 212, 185, 0.07)';
      ctx.beginPath();
      ctx.moveTo(0, y + 1.3);
      ctx.lineTo(s, y + 1.3);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(30, 26, 24, 0.32)';
    ctx.lineWidth = 1.8;
    for (const rFrac of [0.22, 0.36, 0.465]) {
      ctx.beginPath();
      ctx.arc(s * 0.5, s * 0.5, s * rFrac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Organic sandstone & slate mineral grain
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 7500; i++) {
      const px = rand() * s;
      const py = rand() * s;
      const sz = 1 + rand() * 2.0;
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(220, 198, 175, 0.08)' : 'rgba(34, 30, 28, 0.11)';
      ctx.fillRect(px, py, sz, sz);
    }
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = 8;

  return { colorTex };
}

/**
 * Generates a soft warm-amber radial glow sprite for the 20 slow-drifting sun-motes.
 */
function createAmberSunMoteTexture() {
  const s = 64;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(s * 0.5, s * 0.5, 0, s * 0.5, s * 0.5, s * 0.5);
    grad.addColorStop(0.0, 'rgba(255, 224, 140, 0.95)');
    grad.addColorStop(0.32, 'rgba(245, 184, 46, 0.68)');
    grad.addColorStop(0.68, 'rgba(217, 132, 24, 0.20)');
    grad.addColorStop(1.0, 'rgba(217, 132, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds clean 3D geometric coastal palm trunk & frond meshes rendered via InstancedMesh.
 */
function build3DCoastalPalmGeometries() {
  const trunkCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.00055, 0.0048, 0.00015),
    new THREE.Vector3(0.00145, 0.0092, 0)
  );
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 14, 0.00028, 7, false);
  const posAttr = trunkGeo.attributes.position;
  const trunkColors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const vy = posAttr.getY(i);
    const t = Math.min(1, Math.max(0, vy / 0.0092));
    // Natural palm bark ring ridges + taper toward the crown
    const ringSwell = 1.0 + Math.sin(t * Math.PI * 16.0) * 0.055;
    const scale = (1.30 - t * 0.74) * ringSwell;
    const cx = 0.00145 * t * t + 0.0011 * (1 - t) * t;
    posAttr.setX(i, cx + (posAttr.getX(i) - cx) * scale);
    posAttr.setZ(i, posAttr.getZ(i) * scale);

    // Subtle bark ring shading & vertical gradient
    const ringShade = 0.86 + 0.14 * Math.cos(t * Math.PI * 16.0);
    const heightShade = 0.82 + 0.22 * t;
    const c = ringShade * heightShade;
    trunkColors[i * 3] = c;
    trunkColors[i * 3 + 1] = c * 0.96;
    trunkColors[i * 3 + 2] = c * 0.90;
  }
  trunkGeo.setAttribute('color', new THREE.BufferAttribute(trunkColors, 3));
  trunkGeo.computeVertexNormals();

  // 2-tier 12-frond tropical palm canopy (8 lower sweeping fronds + 4 upper youthful fronds) with V-rib & leaflet serration
  const positions = [];
  const colors = [];
  const indices = [];
  const crownOrigin = new THREE.Vector3(0.00145, 0.0091, 0);

  const tiers = [
    { count: 8, yawOffset: 0.0, lenBase: 0.0044, droopBase: 0.0023, archBase: 0.00125, widthBase: 0.00082, shade: 0.92 },
    { count: 5, yawOffset: 0.39, lenBase: 0.0033, droopBase: 0.0011, archBase: 0.00165, widthBase: 0.00068, shade: 1.08 },
  ];

  const segsPerFrond = 7;
  for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
    const tier = tiers[tierIdx];
    for (let f = 0; f < tier.count; f++) {
      const yaw = (f / tier.count) * Math.PI * 2 + tier.yawOffset + (f % 2 === 0 ? 0.09 : -0.07);
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const frondLen = tier.lenBase + (f % 3) * 0.00038;
      const droopDrop = tier.droopBase + (f % 2) * 0.00032;
      const archPeak = tier.archBase;
      const maxHalfW = tier.widthBase;

      const baseVertexIndex = positions.length / 3;
      for (let s = 0; s <= segsPerFrond; s++) {
        const t = s / segsPerFrond;
        const r = t * frondLen;
        const yOff = Math.sin(t * Math.PI * 0.92) * archPeak - t * t * droopDrop;
        // Pinnate leaflet serration envelope along the frond
        const serration = s === 0 || s === segsPerFrond ? 1.0 : (s % 2 === 1 ? 1.12 : 0.84);
        const widthEnv = Math.sin(Math.pow(t, 0.62) * Math.PI) * serration;
        const hw = maxHalfW * widthEnv;

        const lx = crownOrigin.x + cosY * r;
        const ly = crownOrigin.y + yOff;
        const lz = crownOrigin.z + sinY * r;

        const px = -sinY;
        const pz = cosY;

        // Left leaflet edge, raised central rachis stem, right leaflet edge
        positions.push(lx - px * hw, ly - hw * 0.30, lz - pz * hw);
        positions.push(lx, ly + hw * 0.16, lz);
        positions.push(lx + px * hw, ly - hw * 0.30, lz + pz * hw);

        // Sunlit warm-emerald center spine + deeper tropical shadow toward tips & edges
        const tipSun = (0.78 + 0.28 * Math.sin(t * Math.PI)) * tier.shade;
        colors.push(tipSun * 0.82, tipSun * 0.95, tipSun * 0.78);
        colors.push(tipSun * 1.18, tipSun * 1.24, tipSun * 0.92);
        colors.push(tipSun * 0.82, tipSun * 0.95, tipSun * 0.78);
      }

      for (let s = 0; s < segsPerFrond; s++) {
        const r0 = baseVertexIndex + s * 3;
        const r1 = baseVertexIndex + (s + 1) * 3;
        indices.push(r0, r1, r0 + 1);
        indices.push(r0 + 1, r1, r1 + 1);
        indices.push(r0 + 1, r1 + 1, r0 + 2);
        indices.push(r0 + 2, r1 + 1, r1 + 2);
      }
    }
  }

  const crownGeo = new THREE.BufferGeometry();
  crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  crownGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  crownGeo.setIndex(indices);
  crownGeo.computeVertexNormals();

  return { trunkGeo, crownGeo };
}

/**
 * Builds the Golden Afternoon Rooftop Marina Showroom:
 *  - Crisp azure-blue upper sky transitioning into a warm golden-amber afternoon horizon
 *  - Soft golden-tinted cumulus cloud layers drifting gently across the sky
 *  - Warm sandstone & slate-stone rooftop terrace (#7A6F66 / #5C5550) with tile lines
 *  - Sleek dark architectural parapet wall & bronze-graphite railing overlooking a deep turquoise-blue ocean
 *  - Deep tropical emerald green (#1E4D2B) palm trees with warm brown trunks in stone walkway planters
 *  - 20 subtle, slow-drifting warm golden sun-motes around the turntable (zero snow glare)
 */
export function buildPitLaneGarage(scene, centerPos = new THREE.Vector3(0.0, 0.088, 0.22)) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'PitLaneGarageShowroomGroup';
  rootGroup.position.copy(centerPos);
  scene.add(rootGroup);

  const { colorTex } = createCoastalTerraceTextures();

  // ---------------------------------------------------------------------------
  // 1. TEXTURED WARM SANDSTONE & SLATE-STONE ROOFTOP TERRACE (#7A6F66 / #5C5550)
  // ---------------------------------------------------------------------------
  const TERRACE_RADIUS = 0.048;
  const WALKWAY_OUTER_RADIUS = 0.059;

  const floorGeo = new THREE.CircleGeometry(TERRACE_RADIUS, 84);
  const floorMat = new THREE.MeshStandardMaterial({
    map: colorTex,
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.02,
    envMapIntensity: 0.08,
    fog: false,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0.0, 0.0, 0.0);
  floorMesh.receiveShadow = true;
  rootGroup.add(floorMesh);

  // Outer slate-stone marina walkway ring (#5C5550)
  const walkwayMat = new THREE.MeshStandardMaterial({
    color: 0x5c5550,
    roughness: 0.90,
    metalness: 0.02,
    envMapIntensity: 0.08,
    fog: false,
  });
  const walkwayMesh = new THREE.Mesh(
    new THREE.RingGeometry(TERRACE_RADIUS - 0.0005, WALKWAY_OUTER_RADIUS, 84, 1),
    walkwayMat
  );
  walkwayMesh.rotation.x = -Math.PI / 2;
  walkwayMesh.position.set(0.0, 0.00006, 0.0);
  walkwayMesh.receiveShadow = true;
  rootGroup.add(walkwayMesh);

  // Clean recessed dark sandstone curb seam between inner deck and outer walkway
  const deckSeamMat = new THREE.MeshStandardMaterial({
    color: 0x423c38,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.10,
    fog: false,
  });
  const deckSeamRing = new THREE.Mesh(
    new THREE.TorusGeometry(TERRACE_RADIUS, 0.00035, 8, 84),
    deckSeamMat
  );
  deckSeamRing.rotation.x = Math.PI / 2;
  deckSeamRing.position.set(0.0, 0.00008, 0.0);
  rootGroup.add(deckSeamRing);

  // ---------------------------------------------------------------------------
  // 2. SLEEK DARK ARCHITECTURAL PARAPET WALL & BRONZE-GRAPHITE MARINA RAILING
  // ---------------------------------------------------------------------------
  const PARAPET_RADIUS = WALKWAY_OUTER_RADIUS - 0.0006;
  const PARAPET_WALL_H = 0.00125;

  const parapetWallMat = new THREE.MeshStandardMaterial({
    color: 0x3b3633,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.10,
    fog: false,
  });
  const parapetOuterWall = new THREE.Mesh(
    new THREE.CylinderGeometry(PARAPET_RADIUS + 0.00055, PARAPET_RADIUS + 0.00065, PARAPET_WALL_H, 84, 1, true),
    parapetWallMat
  );
  parapetOuterWall.position.set(0.0, PARAPET_WALL_H * 0.5, 0.0);
  rootGroup.add(parapetOuterWall);

  const parapetInnerWall = new THREE.Mesh(
    new THREE.CylinderGeometry(PARAPET_RADIUS - 0.00055, PARAPET_RADIUS - 0.00055, PARAPET_WALL_H, 84, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x4a433f,
      roughness: 0.86,
      metalness: 0.03,
      side: THREE.BackSide,
      envMapIntensity: 0.09,
      fog: false,
    })
  );
  parapetInnerWall.position.set(0.0, PARAPET_WALL_H * 0.5, 0.0);
  rootGroup.add(parapetInnerWall);

  const parapetCapMat = new THREE.MeshStandardMaterial({
    color: 0x544d48,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.14,
    fog: false,
  });
  const parapetCopingCap = new THREE.Mesh(
    new THREE.TorusGeometry(PARAPET_RADIUS, 0.00068, 8, 84),
    parapetCapMat
  );
  parapetCopingCap.rotation.x = Math.PI / 2;
  parapetCopingCap.scale.set(1.0, 1.0, 0.42);
  parapetCopingCap.position.set(0.0, PARAPET_WALL_H + 0.00008, 0.0);
  rootGroup.add(parapetCopingCap);

  // Sleek dark brushed-bronze/graphite marina handrail
  const railMetalMat = new THREE.MeshStandardMaterial({
    color: 0x827b74,
    roughness: 0.34,
    metalness: 0.78,
    envMapIntensity: 0.45,
    fog: false,
  });
  const topHandrailMesh = new THREE.Mesh(
    new THREE.TorusGeometry(PARAPET_RADIUS, 0.00018, 8, 96),
    railMetalMat
  );
  topHandrailMesh.rotation.x = Math.PI / 2;
  topHandrailMesh.position.set(0.0, PARAPET_WALL_H + 0.00072, 0.0);
  rootGroup.add(topHandrailMesh);

  const midRailMesh = new THREE.Mesh(
    new THREE.TorusGeometry(PARAPET_RADIUS, 0.00010, 6, 96),
    railMetalMat
  );
  midRailMesh.rotation.x = Math.PI / 2;
  midRailMesh.position.set(0.0, PARAPET_WALL_H + 0.00040, 0.0);
  rootGroup.add(midRailMesh);

  const STANCHION_COUNT = 48;
  const stanchionGeo = new THREE.CylinderGeometry(0.00014, 0.00016, 0.00076, 6);
  const stanchionInst = new THREE.InstancedMesh(stanchionGeo, railMetalMat, STANCHION_COUNT);
  const dummyObj = new THREE.Object3D();
  for (let i = 0; i < STANCHION_COUNT; i++) {
    const a = (i / STANCHION_COUNT) * Math.PI * 2;
    dummyObj.position.set(
      Math.cos(a) * PARAPET_RADIUS,
      PARAPET_WALL_H + 0.00036,
      Math.sin(a) * PARAPET_RADIUS
    );
    dummyObj.rotation.set(0, -a, 0);
    dummyObj.scale.setScalar(1.0);
    dummyObj.updateMatrix();
    stanchionInst.setMatrixAt(i, dummyObj.matrix);
  }
  stanchionInst.instanceMatrix.needsUpdate = true;
  stanchionInst.frustumCulled = false;
  rootGroup.add(stanchionInst);

  // Dark slate seawall drop down to deep turquoise ocean
  const terraceDropWallMat = new THREE.MeshStandardMaterial({
    color: 0x322e2b,
    roughness: 0.90,
    metalness: 0.02,
    side: THREE.DoubleSide,
    envMapIntensity: 0.06,
    fog: false,
  });
  const terraceDropWall = new THREE.Mesh(
    new THREE.CylinderGeometry(WALKWAY_OUTER_RADIUS, WALKWAY_OUTER_RADIUS + 0.0014, 0.0034, 84, 1, true),
    terraceDropWallMat
  );
  terraceDropWall.position.set(0.0, -0.0016, 0.0);
  rootGroup.add(terraceDropWall);

  // ---------------------------------------------------------------------------
  // 3. VIBRANT TURQUOISE-BLUE OCEAN UNDER BRIGHT POSITIVE DAYTIME SUNLIGHT
  // ---------------------------------------------------------------------------
  const oceanShaderMat = new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    fog: false,
    uniforms: {
      uTime: { value: 0.0 },
      uNearSeaColor: { value: new THREE.Color('#0A8EA6') },
      uMidSeaColor: { value: new THREE.Color('#0A6F94') },
      uFarSeaColor: { value: new THREE.Color('#0C5482') },
      uHorizonHazeColor: { value: new THREE.Color('#CFE8FA') },
      uSunSparkleColor: { value: new THREE.Color('#FFF8E2') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldLocal;
      void main() {
        vWorldLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uNearSeaColor;
      uniform vec3 uMidSeaColor;
      uniform vec3 uFarSeaColor;
      uniform vec3 uHorizonHazeColor;
      uniform vec3 uSunSparkleColor;
      varying vec3 vWorldLocal;

      void main() {
        float dist = length(vWorldLocal.xy);
        float tMid = smoothstep(0.059, 0.145, dist);
        float tFar = smoothstep(0.145, 0.275, dist);

        vec3 seaCol = mix(uNearSeaColor, uMidSeaColor, tMid);
        seaCol = mix(seaCol, uFarSeaColor, tFar);

        // Crisp bright daytime sun sparkles across deep turquoise swells
        float rippleA = sin(vWorldLocal.x * 380.0 + uTime * 1.05 + sin(vWorldLocal.y * 220.0) * 1.4);
        float rippleB = sin(vWorldLocal.y * 540.0 - uTime * 0.82 + vWorldLocal.x * 160.0);
        float spec = smoothstep(0.64, 0.98, rippleA * 0.5 + rippleB * 0.5);
        float sunCorridor = smoothstep(-0.04, 0.14, vWorldLocal.x) * smoothstep(0.24, 0.04, vWorldLocal.x);
        seaCol = mix(seaCol, uSunSparkleColor, spec * (0.05 + 0.16 * sunCorridor) * (1.0 - tFar * 0.55));

        // Clean airy coastal daylight horizon haze
        float horizonKiss = smoothstep(0.240, 0.305, dist);
        seaCol = mix(seaCol, uHorizonHazeColor, horizonKiss * 0.58);

        gl_FragColor = vec4(seaCol, 1.0);
      }
    `,
  });

  const oceanMesh = new THREE.Mesh(
    new THREE.RingGeometry(WALKWAY_OUTER_RADIUS - 0.001, 0.31, 96, 1),
    oceanShaderMat
  );
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(0.0, -0.0028, 0.0);
  rootGroup.add(oceanMesh);

  // ---------------------------------------------------------------------------
  // 4. BRIGHT POSITIVE DAYTIME AZURE SKY + REALISTIC 3D PERSPECTIVE FBM CLOUDS
  // ---------------------------------------------------------------------------
  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0.0 },
      uZenithColor: { value: new THREE.Color('#1B73E8') },
      uMidSkyColor: { value: new THREE.Color('#5CB2FA') },
      uLowerSkyColor: { value: new THREE.Color('#A6D8FD') },
      uHorizonColor: { value: new THREE.Color('#D7EEFD') },
      uSunColor: { value: new THREE.Color('#FFFBE8') },
      uSunDir: { value: new THREE.Vector3(0.42, 0.54, -0.73).normalize() },
      uCloudLitColor: { value: new THREE.Color('#FFFFFF') },
      uCloudSilverColor: { value: new THREE.Color('#FFF9EC') },
      uCloudShadowColor: { value: new THREE.Color('#AFC5DE') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uLowerSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uCloudLitColor;
      uniform vec3 uCloudSilverColor;
      uniform vec3 uCloudShadowColor;
      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbmCloud(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          v += a * noise2(p);
          p = rot * p * 2.07 + vec2(13.7, 7.3);
          a *= 0.50;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Fresh, uplifting clear daytime azure gradient (zero dark sunset wash)
        vec3 col = mix(uHorizonColor, uLowerSkyColor, smoothstep(0.0, 0.055, h));
        col = mix(col, uMidSkyColor, smoothstep(0.045, 0.16, h));
        col = mix(col, uZenithColor, smoothstep(0.14, 0.48, h));

        // Soft cheerful midday solar halo
        float sunDot = max(0.0, dot(dir, uSunDir));
        float sunGlow = pow(sunDot, 12.0) * 0.16 + pow(sunDot, 64.0) * 0.22;
        col = mix(col, uSunColor, clamp(sunGlow, 0.0, 0.34));

        // Realistic 3D-perspective cumulus + wispy cirrus cloud layer
        if (dir.y > 0.008) {
          // Project sky ray onto curved atmospheric cloud ceiling so clouds recede realistically in depth
          float denom = dir.y + 0.14;
          vec2 cloudUv = (dir.xz / denom) * 1.15;
          vec2 windDrift = vec2(uTime * 0.011, uTime * 0.0045);

          // Main cumulus billowing shapes + fine wispy edges
          float baseShape = fbmCloud(cloudUv * 1.05 + windDrift);
          float detailWarp = fbmCloud(cloudUv * 2.35 - windDrift * 0.65);
          float rawDensity = baseShape * 0.74 + detailWarp * 0.26;
          float cumulusMask = smoothstep(0.49, 0.76, rawDensity);

          // Self-shadow sample shifted toward sun direction for sculpted 3D cloud tops & shaded bases
          vec2 sunStep = normalize(uSunDir.xz + vec2(0.001)) * 0.085;
          float shadowSample = fbmCloud((cloudUv + sunStep) * 1.05 + windDrift) * 0.74
                             + fbmCloud((cloudUv + sunStep) * 2.35 - windDrift * 0.65) * 0.26;
          float litFactor = clamp(0.54 + (rawDensity - shadowSample) * 3.1 + smoothstep(0.03, 0.18, h) * 0.24, 0.0, 1.0);

          vec3 cloudCol = mix(uCloudShadowColor, uCloudLitColor, litFactor);
          // Warm-white silver lining on cloud rims near sun
          float silverRim = (1.0 - smoothstep(0.62, 0.88, rawDensity)) * pow(sunDot, 5.0);
          cloudCol = mix(cloudCol, uCloudSilverColor, clamp(silverRim * 0.85, 0.0, 0.75));

          // Soft atmospheric distance fade near horizon so clouds dissolve cleanly without hard edges
          float horizonFade = smoothstep(0.012, 0.085, dir.y);
          float zenithThin = 1.0 - smoothstep(0.45, 0.85, dir.y) * 0.22;

          // Subtle high-altitude wispy cirrus streaks
          vec2 cirrusUv = (dir.xz / (dir.y + 0.25)) * vec2(0.85, 2.6) + windDrift * 1.4;
          float cirrus = smoothstep(0.58, 0.82, fbmCloud(cirrusUv)) * smoothstep(0.08, 0.26, dir.y) * 0.26;

          float finalCloudAlpha = clamp(max(cumulusMask * zenithThin, cirrus) * horizonFade * 0.92, 0.0, 0.92);
          // Distant clouds pick up faint horizon mist for atmospheric depth
          vec3 mistedCloudCol = mix(uHorizonColor, cloudCol, smoothstep(0.01, 0.11, dir.y) * 0.82 + 0.18);
          col = mix(col, mistedCloudCol, finalCloudAlpha);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 48, 28), skyDomeMat);
  skyDome.position.set(0.0, 0.0, 0.0);
  rootGroup.add(skyDome);

  // ---------------------------------------------------------------------------
  // 6. DEEP TROPICAL EMERALD GREEN PALM TREES (#1E4D2B) WITH WARM BROWN TRUNKS
  // ---------------------------------------------------------------------------
  const { trunkGeo, crownGeo } = build3DCoastalPalmGeometries();
  const palmPlacements = [
    // Left coastal promenade walkway planters
    { angle: -Math.PI * 0.685, dist: 0.0535, scale: 0.78, rotY: 0.5, lean: 0.07 },
    { angle: -Math.PI * 0.640, dist: 0.0545, scale: 0.64, rotY: 2.1, lean: -0.05 },
    { angle: -Math.PI * 0.745, dist: 0.0540, scale: 0.72, rotY: 3.4, lean: 0.06 },
    { angle: -Math.PI * 0.805, dist: 0.0530, scale: 0.84, rotY: 1.2, lean: -0.06 },
    // Right coastal promenade walkway planters
    { angle: -Math.PI * 0.345, dist: 0.0535, scale: 0.76, rotY: 1.3, lean: -0.07 },
    { angle: -Math.PI * 0.300, dist: 0.0545, scale: 0.65, rotY: 2.8, lean: 0.05 },
    { angle: -Math.PI * 0.245, dist: 0.0540, scale: 0.74, rotY: 4.1, lean: -0.05 },
    { angle: -Math.PI * 0.195, dist: 0.0530, scale: 0.82, rotY: 0.7, lean: 0.06 },
    // 360-degree walkway palms visible during Garage or turntable sweep
    { angle: Math.PI * 0.14, dist: 0.0540, scale: 0.72, rotY: 1.8, lean: 0.05 },
    { angle: Math.PI * 0.20, dist: 0.0535, scale: 0.80, rotY: 3.6, lean: -0.06 },
    { angle: Math.PI * 0.78, dist: 0.0540, scale: 0.74, rotY: 0.9, lean: 0.06 },
    { angle: Math.PI * 0.84, dist: 0.0535, scale: 0.68, rotY: 2.3, lean: -0.05 },
  ];

  // Dark sandstone planter curbs & warm mulch soil beneath each walkway palm
  const planterCurbGeo = new THREE.CylinderGeometry(0.0018, 0.0020, 0.0006, 16);
  const planterSoilGeo = new THREE.CylinderGeometry(0.00145, 0.00145, 0.00068, 14);
  const planterCurbMat = new THREE.MeshStandardMaterial({
    color: 0x4b443e,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.08,
    fog: false,
  });
  const planterSoilMat = new THREE.MeshStandardMaterial({
    color: 0x2a2018,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.04,
    fog: false,
  });
  const planterCurbInst = new THREE.InstancedMesh(planterCurbGeo, planterCurbMat, palmPlacements.length);
  const planterSoilInst = new THREE.InstancedMesh(planterSoilGeo, planterSoilMat, palmPlacements.length);

  // Warm brown ringed bark trunks + rich sunlit tropical emerald green (#246334) fronds with vertex shading
  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x7c502e,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.14,
    vertexColors: true,
    fog: false,
  });
  const palmCrownMat = new THREE.MeshStandardMaterial({
    color: 0x246334,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.18,
    vertexColors: true,
    side: THREE.DoubleSide,
    fog: false,
  });

  const palmTrunkInst = new THREE.InstancedMesh(trunkGeo, palmTrunkMat, palmPlacements.length);
  const palmCrownInst = new THREE.InstancedMesh(crownGeo, palmCrownMat, palmPlacements.length);

  palmPlacements.forEach((p, idx) => {
    const px = Math.cos(p.angle) * p.dist;
    const pz = Math.sin(p.angle) * p.dist;

    dummyObj.position.set(px, 0.00032, pz);
    dummyObj.rotation.set(0, 0, 0);
    dummyObj.scale.setScalar(1.0);
    dummyObj.updateMatrix();
    planterCurbInst.setMatrixAt(idx, dummyObj.matrix);
    planterSoilInst.setMatrixAt(idx, dummyObj.matrix);

    dummyObj.position.set(px, 0.00048, pz);
    dummyObj.rotation.set(p.lean, p.rotY, p.lean * 0.6);
    dummyObj.scale.setScalar(p.scale);
    dummyObj.updateMatrix();
    palmTrunkInst.setMatrixAt(idx, dummyObj.matrix);
    palmCrownInst.setMatrixAt(idx, dummyObj.matrix);
  });
  planterCurbInst.instanceMatrix.needsUpdate = true;
  planterSoilInst.instanceMatrix.needsUpdate = true;
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmCrownInst.instanceMatrix.needsUpdate = true;
  planterCurbInst.frustumCulled = false;
  planterSoilInst.frustumCulled = false;
  palmTrunkInst.frustumCulled = false;
  palmCrownInst.frustumCulled = false;
  rootGroup.add(planterCurbInst);
  rootGroup.add(planterSoilInst);
  rootGroup.add(palmTrunkInst);
  rootGroup.add(palmCrownInst);

  // ---------------------------------------------------------------------------
  // 7. 20 SUBTLE, SLOW-DRIFTING WARM GOLDEN SUN-MOTES AROUND TURNTABLE (ZERO SNOW)
  // ---------------------------------------------------------------------------
  const sunMoteTex = createAmberSunMoteTexture();
  const SUN_MOTE_COUNT = 20;
  const motePosArr = new Float32Array(SUN_MOTE_COUNT * 3);
  const moteColArr = new Float32Array(SUN_MOTE_COUNT * 3);
  const moteMeta = [];

  for (let i = 0; i < SUN_MOTE_COUNT; i++) {
    const angle = (i / SUN_MOTE_COUNT) * Math.PI * 2 + Math.random() * 0.4;
    const radius = 0.012 + Math.random() * 0.020;
    const y = 0.0016 + Math.random() * 0.0115;
    motePosArr[i * 3 + 0] = Math.cos(angle) * radius;
    motePosArr[i * 3 + 1] = y;
    motePosArr[i * 3 + 2] = Math.sin(angle) * radius;

    // Crisp cheerful sunlight-gold shimmer (#FFF3C4 -> #FDE68A) — positive daytime glow
    const tint = Math.random();
    moteColArr[i * 3 + 0] = 0.99;
    moteColArr[i * 3 + 1] = 0.92 + tint * 0.06;
    moteColArr[i * 3 + 2] = 0.68 + tint * 0.16;

    moteMeta.push({
      baseAngle: angle,
      radius,
      y,
      riseSpeed: 0.00026 + Math.random() * 0.00024,
      swayFreq: 0.40 + Math.random() * 0.45,
      swayPhase: Math.random() * Math.PI * 2,
    });
  }

  const sunMoteGeo = new THREE.BufferGeometry();
  sunMoteGeo.setAttribute('position', new THREE.BufferAttribute(motePosArr, 3));
  sunMoteGeo.setAttribute('color', new THREE.BufferAttribute(moteColArr, 3));
  const sunMoteMat = new THREE.PointsMaterial({
    size: 0.00068,
    map: sunMoteTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    fog: false,
    toneMapped: true,
  });
  const sunMotePoints = new THREE.Points(sunMoteGeo, sunMoteMat);
  sunMotePoints.frustumCulled = false;
  sunMotePoints.renderOrder = 3;
  rootGroup.add(sunMotePoints);

  // Clean sunlit coastal daylight fill light anchored cleanly over the turntable
  const overheadSoftboxLight = new THREE.PointLight(0xfff7e6, 0.28, 0.16, 1.45);
  overheadSoftboxLight.position.set(0.008, 0.032, 0.012);
  rootGroup.add(overheadSoftboxLight);

  // ---------------------------------------------------------------------------
  // 8. BRIGHT AMBER / SKY-CYAN UPGRADE PURCHASE SWEEP (Garage feedback)
  // ---------------------------------------------------------------------------
  const sweepCanvas = document.createElement('canvas');
  sweepCanvas.width = 256;
  sweepCanvas.height = 64;
  const sCtx = sweepCanvas.getContext('2d');
  if (sCtx) {
    const sGrad = sCtx.createLinearGradient(0, 0, 0, 64);
    sGrad.addColorStop(0.0, 'rgba(56, 189, 248, 0.0)');
    sGrad.addColorStop(0.28, 'rgba(56, 189, 248, 0.72)');
    sGrad.addColorStop(0.50, 'rgba(245, 184, 46, 0.98)');
    sGrad.addColorStop(0.72, 'rgba(56, 189, 248, 0.72)');
    sGrad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 256, 64);
  }
  const sweepTex = new THREE.CanvasTexture(sweepCanvas);

  const sweepFloorMat = new THREE.MeshBasicMaterial({
    map: sweepTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sweepFloorMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.046, 0.011), sweepFloorMat);
  sweepFloorMesh.rotation.x = -Math.PI / 2;
  sweepFloorMesh.rotation.z = -0.34;
  sweepFloorMesh.position.set(0.0, 0.00122, 0.022);
  sweepFloorMesh.visible = false;
  rootGroup.add(sweepFloorMesh);

  const upgradeSweepLight = new THREE.PointLight(0xf5b82e, 0.0, 0.055, 1.45);
  upgradeSweepLight.position.set(0.0, 0.0095, 0.022);
  rootGroup.add(upgradeSweepLight);

  const holoCanvas = document.createElement('canvas');
  holoCanvas.width = 256;
  holoCanvas.height = 128;
  const hCtx = holoCanvas.getContext('2d');
  if (hCtx) {
    hCtx.clearRect(0, 0, 256, 128);
    const vGrad = hCtx.createLinearGradient(0, 0, 0, 128);
    vGrad.addColorStop(0.0, 'rgba(56, 189, 248, 0.0)');
    vGrad.addColorStop(0.18, 'rgba(56, 189, 248, 0.35)');
    vGrad.addColorStop(0.50, 'rgba(245, 184, 46, 0.88)');
    vGrad.addColorStop(0.82, 'rgba(56, 189, 248, 0.35)');
    vGrad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
    hCtx.fillStyle = vGrad;
    hCtx.fillRect(0, 0, 256, 128);

    hCtx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (let y = 12; y < 118; y += 8) {
      hCtx.fillRect(0, y, 256, 2);
    }

    hCtx.globalCompositeOperation = 'destination-in';
    const xGrad = hCtx.createLinearGradient(0, 0, 256, 0);
    xGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
    xGrad.addColorStop(0.16, 'rgba(0, 0, 0, 1.0)');
    xGrad.addColorStop(0.84, 'rgba(0, 0, 0, 1.0)');
    xGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    hCtx.fillStyle = xGrad;
    hCtx.fillRect(0, 0, 256, 128);
    hCtx.globalCompositeOperation = 'source-over';
  }
  const holoTex = new THREE.CanvasTexture(holoCanvas);
  const holoScanMat = new THREE.MeshBasicMaterial({
    map: holoTex,
    color: 0xf5b82e,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const holoScanMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.0085), holoScanMat);
  holoScanMesh.position.set(0.0, 0.0044, 0.020);
  holoScanMesh.rotation.x = 0.24;
  holoScanMesh.visible = false;
  rootGroup.add(holoScanMesh);

  // ---------------------------------------------------------------------------
  // 9. SHOWROOM METALLIC SPARK BURST POOL (Erupts directly at upgraded car part!)
  // ---------------------------------------------------------------------------
  const sparkDotCanvas = document.createElement('canvas');
  sparkDotCanvas.width = 64;
  sparkDotCanvas.height = 64;
  const sdCtx = sparkDotCanvas.getContext('2d');
  if (sdCtx) {
    const rGrad = sdCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
    rGrad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    rGrad.addColorStop(0.24, 'rgba(255, 232, 148, 0.95)');
    rGrad.addColorStop(0.55, 'rgba(245, 158, 11, 0.45)');
    rGrad.addColorStop(1.0, 'rgba(245, 158, 11, 0.0)');
    sdCtx.fillStyle = rGrad;
    sdCtx.fillRect(0, 0, 64, 64);
  }
  const sparkDotTex = new THREE.CanvasTexture(sparkDotCanvas);

  const SPARK_POOL_SIZE = 64;
  const sparkPosArr = new Float32Array(SPARK_POOL_SIZE * 3);
  const sparkColArr = new Float32Array(SPARK_POOL_SIZE * 3);
  const sparkVel = Array.from({ length: SPARK_POOL_SIZE }, () => new THREE.Vector3());
  const sparkLife = new Float32Array(SPARK_POOL_SIZE);
  const sparkMaxLife = new Float32Array(SPARK_POOL_SIZE);
  for (let i = 0; i < SPARK_POOL_SIZE; i++) {
    sparkPosArr[i * 3 + 1] = -10.0;
    sparkLife[i] = 0.0;
    sparkMaxLife[i] = 0.5;
  }

  const showroomSparkGeo = new THREE.BufferGeometry();
  showroomSparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPosArr, 3));
  showroomSparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColArr, 3));
  const showroomSparkMat = new THREE.PointsMaterial({
    size: 0.0022,
    map: sparkDotTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const showroomSparkPoints = new THREE.Points(showroomSparkGeo, showroomSparkMat);
  showroomSparkPoints.frustumCulled = false;
  showroomSparkPoints.visible = false;
  rootGroup.add(showroomSparkPoints);

  let hasActiveShowroomSparks = false;

  function spawnShowroomSparks(originLocal, isMaxUpgraded = false) {
    const ox = originLocal ? originLocal.x : 0.0;
    const oy = originLocal ? originLocal.y : 0.0032;
    const oz = originLocal ? originLocal.z : 0.0;

    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() * 0.78 + 0.15) * Math.PI * 0.5;
      const spd = 0.014 + Math.random() * 0.030;
      sparkPosArr[i * 3 + 0] = ox + (Math.random() - 0.5) * 0.0014;
      sparkPosArr[i * 3 + 1] = oy + (Math.random() - 0.5) * 0.0010;
      sparkPosArr[i * 3 + 2] = oz + (Math.random() - 0.5) * 0.0014;

      sparkVel[i].set(
        Math.cos(theta) * Math.cos(elev) * spd,
        Math.sin(elev) * spd * 1.15,
        Math.sin(theta) * Math.cos(elev) * spd
      );
      sparkMaxLife[i] = 0.42 + Math.random() * 0.44;
      sparkLife[i] = sparkMaxLife[i];

      const isCyanSpark = !isMaxUpgraded && i % 4 === 0;
      if (isCyanSpark) {
        sparkColArr[i * 3 + 0] = 0.25;
        sparkColArr[i * 3 + 1] = 0.85;
        sparkColArr[i * 3 + 2] = 1.0;
      } else {
        sparkColArr[i * 3 + 0] = 1.0;
        sparkColArr[i * 3 + 1] = isMaxUpgraded ? 0.82 : 0.62 + Math.random() * 0.30;
        sparkColArr[i * 3 + 2] = isMaxUpgraded ? 0.22 : 0.10 + Math.random() * 0.20;
      }
    }
    showroomSparkGeo.attributes.position.needsUpdate = true;
    showroomSparkGeo.attributes.color.needsUpdate = true;
    showroomSparkPoints.visible = true;
    hasActiveShowroomSparks = true;
  }

  const unlockSpotlightFlash = new THREE.PointLight(0xfff4d6, 0.0, 0.14, 1.35);
  unlockSpotlightFlash.position.set(0.0, 0.022, 0.006);
  rootGroup.add(unlockSpotlightFlash);

  let sweepActiveTimer = 0.0;
  const SWEEP_DURATION = 0.85;
  let sweepGoldFocus = false;

  let unlockCeremonyTimer = 0.0;
  const UNLOCK_CEREMONY_DURATION = 1.55;
  let prevElapsedTime = 0.0;

  function triggerUpgradeSweep(isMaxUpgraded = false, sparkOriginLocal = null) {
    sweepActiveTimer = SWEEP_DURATION;
    sweepGoldFocus = Boolean(isMaxUpgraded);
    sweepFloorMesh.visible = true;
    holoScanMesh.visible = true;
    spawnShowroomSparks(sparkOriginLocal, Boolean(isMaxUpgraded));
  }

  function triggerUnlockCeremony() {
    unlockCeremonyTimer = UNLOCK_CEREMONY_DURATION;
    sweepActiveTimer = SWEEP_DURATION;
    sweepGoldFocus = true;
    sweepFloorMesh.visible = true;
    holoScanMesh.visible = true;
    spawnShowroomSparks({ x: 0.0, y: 0.0038, z: 0.0 }, true);
  }

  function update(elapsedTime) {
    const dt = Math.min(0.05, Math.max(0.001, elapsedTime - prevElapsedTime));
    prevElapsedTime = elapsedTime;

    oceanShaderMat.uniforms.uTime.value = elapsedTime;
    skyDomeMat.uniforms.uTime.value = elapsedTime;

    // Update 20 slow-drifting warm golden sun-motes
    for (let i = 0; i < SUN_MOTE_COUNT; i++) {
      const m = moteMeta[i];
      m.y += m.riseSpeed * dt;
      if (m.y > 0.0135) {
        m.y = 0.0016;
      }
      const driftAngle =
        m.baseAngle + elapsedTime * 0.032 + Math.sin(elapsedTime * m.swayFreq + m.swayPhase) * 0.12;
      const r = m.radius + Math.cos(elapsedTime * m.swayFreq * 0.75 + m.swayPhase) * 0.0010;
      motePosArr[i * 3 + 0] = Math.cos(driftAngle) * r;
      motePosArr[i * 3 + 1] = m.y;
      motePosArr[i * 3 + 2] = Math.sin(driftAngle) * r;
    }
    sunMoteGeo.attributes.position.needsUpdate = true;

    let overheadIntensity = 0.26;

    if (unlockCeremonyTimer > 0) {
      unlockCeremonyTimer = Math.max(0.0, unlockCeremonyTimer - dt);
      const t = 1.0 - unlockCeremonyTimer / UNLOCK_CEREMONY_DURATION;
      const spotFlashEnv =
        t < 0.14
          ? t / 0.14
          : Math.pow(Math.max(0, 1.0 - (t - 0.14) / 0.86), 1.65);
      unlockSpotlightFlash.intensity = spotFlashEnv * 2.2;
      overheadIntensity = 0.26 + spotFlashEnv * 0.85;

      if (unlockCeremonyTimer <= 0.0) {
        unlockSpotlightFlash.intensity = 0.0;
      }
    }

    overheadSoftboxLight.intensity = overheadIntensity;

    if (sweepActiveTimer > 0) {
      sweepActiveTimer = Math.max(0.0, sweepActiveTimer - dt);
      const progress = 1.0 - sweepActiveTimer / SWEEP_DURATION;
      const env = Math.sin(progress * Math.PI);
      const sweepZ = THREE.MathUtils.lerp(0.022, -0.022, progress);
      const sweepX = THREE.MathUtils.lerp(-0.014, 0.014, progress);
      const sweepColorHex = sweepGoldFocus || progress > 0.45 ? 0xf5b82e : 0x38bdf8;

      sweepFloorMesh.position.set(sweepX * 0.45, 0.00122, sweepZ);
      sweepFloorMat.opacity = env * (sweepGoldFocus ? 0.92 : 0.78);
      sweepFloorMat.color.setHex(sweepColorHex);

      holoScanMesh.position.set(0.0, 0.0052, sweepZ * 0.72);
      holoScanMat.opacity = env * (sweepGoldFocus ? 0.85 : 0.72);
      holoScanMat.color.setHex(sweepColorHex);

      upgradeSweepLight.position.set(sweepX, 0.0088, sweepZ);
      upgradeSweepLight.color.setHex(sweepColorHex);
      upgradeSweepLight.intensity = env * (sweepGoldFocus ? 1.35 : 1.05);

      if (sweepActiveTimer <= 0.0) {
        sweepFloorMesh.visible = false;
        sweepFloorMat.opacity = 0.0;
        holoScanMesh.visible = false;
        holoScanMat.opacity = 0.0;
        upgradeSweepLight.intensity = 0.0;
      }
    }

    if (hasActiveShowroomSparks) {
      let stillAlive = false;
      for (let i = 0; i < SPARK_POOL_SIZE; i++) {
        if (sparkLife[i] > 0) {
          stillAlive = true;
          sparkLife[i] = Math.max(0, sparkLife[i] - dt);
          const ratio = sparkLife[i] / sparkMaxLife[i];

          sparkVel[i].y -= 0.068 * dt;
          sparkVel[i].multiplyScalar(Math.max(0.85, 1.0 - 2.1 * dt));

          const nx = sparkPosArr[i * 3 + 0] + sparkVel[i].x * dt;
          let ny = sparkPosArr[i * 3 + 1] + sparkVel[i].y * dt;
          const nz = sparkPosArr[i * 3 + 2] + sparkVel[i].z * dt;
          if (ny < 0.00118) {
            ny = 0.00118;
            sparkVel[i].y = Math.abs(sparkVel[i].y) * 0.42;
          }
          sparkPosArr[i * 3 + 0] = nx;
          sparkPosArr[i * 3 + 1] = ny;
          sparkPosArr[i * 3 + 2] = nz;

          const fade = Math.min(1.0, ratio * 1.45);
          sparkColArr[i * 3 + 0] *= 0.96 + 0.04 * fade;
          sparkColArr[i * 3 + 1] *= 0.94 + 0.06 * fade;
          sparkColArr[i * 3 + 2] *= 0.92 + 0.08 * fade;
        } else {
          sparkPosArr[i * 3 + 1] = -10.0;
        }
      }
      showroomSparkGeo.attributes.position.needsUpdate = true;
      showroomSparkGeo.attributes.color.needsUpdate = true;
      if (!stillAlive) {
        hasActiveShowroomSparks = false;
        showroomSparkPoints.visible = false;
      }
    }
  }

  return {
    rootGroup,
    update,
    triggerUpgradeSweep,
    triggerUnlockCeremony,
  };
}
