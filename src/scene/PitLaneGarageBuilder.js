import * as THREE from 'three';
import { loadSharedCloudGlbTemplate } from './AtmosphericSkyEngine.js';

/**
 * Generates a rich brushed dark charcoal-slate architectural showroom deck texture
 * (#2F3643 center -> #242A35 mid -> #1B2029 outer pavers) with crisp recessed slate seams
 * and fine mineral sheen so the showcase car, metallic turntable, and warm gold rim POP!
 */
function createCoastalTerraceTextures() {
  const s = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = s;
  colorCanvas.height = s;
  const ctx = colorCanvas.getContext('2d');

  if (ctx) {
    // 1. Rich brushed charcoal-slate showroom deck gradient (#2F3643 -> #252B36 -> #1B2029)
    const baseGrad = ctx.createRadialGradient(s * 0.5, s * 0.5, 24, s * 0.5, s * 0.5, s * 0.5);
    baseGrad.addColorStop(0.0, '#323946');
    baseGrad.addColorStop(0.38, '#282E3A');
    baseGrad.addColorStop(0.74, '#202530');
    baseGrad.addColorStop(1.0, '#181C24');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, s, s);

    // 2. Subtle alternating brushed dark-slate architectural tiles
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
          ctx.fillStyle = 'rgba(180, 200, 225, 0.035)';
          ctx.fillRect(gx * tileStep, gy * tileStep, tileStep, tileStep);
        } else if (shade < 0.30) {
          ctx.fillStyle = 'rgba(8, 10, 16, 0.08)';
          ctx.fillRect(gx * tileStep, gy * tileStep, tileStep, tileStep);
        }
      }
    }

    // 3. Crisp dark recessed grout lines & subtle satin bevel highlight
    ctx.lineWidth = 1.4;
    for (let x = tileStep; x < s; x += tileStep) {
      ctx.strokeStyle = 'rgba(8, 11, 18, 0.55)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, s);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(200, 218, 242, 0.06)';
      ctx.beginPath();
      ctx.moveTo(x + 1.3, 0);
      ctx.lineTo(x + 1.3, s);
      ctx.stroke();
    }
    for (let y = tileStep; y < s; y += tileStep) {
      ctx.strokeStyle = 'rgba(8, 11, 18, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s, y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(200, 218, 242, 0.06)';
      ctx.beginPath();
      ctx.moveTo(0, y + 1.3);
      ctx.lineTo(s, y + 1.3);
      ctx.stroke();
    }

    // Architectural concentric showroom rings around turntable
    ctx.strokeStyle = 'rgba(245, 200, 96, 0.14)';
    ctx.lineWidth = 1.8;
    for (const rFrac of [0.22, 0.36, 0.465]) {
      ctx.beginPath();
      ctx.arc(s * 0.5, s * 0.5, s * rFrac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Fine dark basalt & slate mineral micro-grain
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 7500; i++) {
      const px = rand() * s;
      const py = rand() * s;
      const sz = 1 + rand() * 1.8;
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(185, 200, 224, 0.045)' : 'rgba(6, 9, 14, 0.12)';
      ctx.fillRect(px, py, sz, sz);
    }
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = 8;

  return { colorTex };
}

/**
 * Builds the AAA Luxury Riviera Marina Penthouse Showroom:
 *  - Rich late-afternoon coastal sapphire-to-golden-horizon sky dome + real 3D volumetric `cloud.glb`
 *  - Brushed dark charcoal-slate architectural showroom deck + dual recessed champagne-gold turntable ring
 *  - Sleek dark graphite parapet, frameless infinity glass balustrade & brushed-champagne handrail
 *  - Smooth continuous distant coastal mountain ridge (zero cones/pyramids) & gliding sailboats
 *  - 80 pure warm golden sunlight sparkles (NormalBlending so gold stays gold over bright blue sky)
 */
export function buildPitLaneGarage(scene, centerPos = new THREE.Vector3(0.0, 0.088, 0.22)) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'PitLaneGarageShowroomGroup';
  rootGroup.position.copy(centerPos);
  scene.add(rootGroup);

  const { colorTex } = createCoastalTerraceTextures();

  // ---------------------------------------------------------------------------
  // 1. BRUSHED DARK CHARCOAL-SLATE ARCHITECTURAL SHOWROOM DECK
  // ---------------------------------------------------------------------------
  const TERRACE_RADIUS = 0.048;
  const WALKWAY_OUTER_RADIUS = 0.059;

  const floorGeo = new THREE.CircleGeometry(TERRACE_RADIUS, 84);
  const floorMat = new THREE.MeshStandardMaterial({
    map: colorTex,
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.24,
    envMapIntensity: 0.85,
    fog: false,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0.0, 0.0, 0.0);
  floorMesh.receiveShadow = true;
  rootGroup.add(floorMesh);

  // Outer dark basalt marina walkway ring
  const walkwayMat = new THREE.MeshStandardMaterial({
    color: 0x1e232d,
    roughness: 0.64,
    metalness: 0.12,
    envMapIntensity: 0.34,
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

  // Recessed dark-titanium seam between inner showroom deck and outer walkway
  const deckSeamMat = new THREE.MeshStandardMaterial({
    color: 0x3b4454,
    roughness: 0.42,
    metalness: 0.55,
    envMapIntensity: 0.50,
    fog: false,
  });
  const deckSeamRing = new THREE.Mesh(
    new THREE.TorusGeometry(TERRACE_RADIUS, 0.00032, 8, 84),
    deckSeamMat
  );
  deckSeamRing.rotation.x = Math.PI / 2;
  deckSeamRing.position.set(0.0, 0.00008, 0.0);
  rootGroup.add(deckSeamRing);

  // ---------------------------------------------------------------------------
  // 2. SLEEK DARK GRAPHITE ARCHITECTURAL PARAPET WALL & MARINA RAILING
  // ---------------------------------------------------------------------------
  const PARAPET_RADIUS = WALKWAY_OUTER_RADIUS - 0.0006;
  const PARAPET_WALL_H = 0.00125;

  const parapetWallMat = new THREE.MeshStandardMaterial({
    color: 0x171c24,
    roughness: 0.68,
    metalness: 0.14,
    envMapIntensity: 0.24,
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
      color: 0x202632,
      roughness: 0.68,
      metalness: 0.14,
      side: THREE.BackSide,
      envMapIntensity: 0.24,
      fog: false,
    })
  );
  parapetInnerWall.position.set(0.0, PARAPET_WALL_H * 0.5, 0.0);
  rootGroup.add(parapetInnerWall);

  const parapetCapMat = new THREE.MeshStandardMaterial({
    color: 0x2a3140,
    roughness: 0.48,
    metalness: 0.32,
    envMapIntensity: 0.36,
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

  // Sleek brushed-titanium marina handrail
  const railMetalMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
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
      uNearSeaColor: { value: new THREE.Color('#097B9A') },
      uMidSeaColor: { value: new THREE.Color('#085D88') },
      uFarSeaColor: { value: new THREE.Color('#094270') },
      uHorizonHazeColor: { value: new THREE.Color('#F0D9BE') },
      uSunSparkleColor: { value: new THREE.Color('#FFE8B0') },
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

        // Warm late-afternoon golden sun sparkles across deep Riviera ocean swells
        float rippleA = sin(vWorldLocal.x * 380.0 + uTime * 1.05 + sin(vWorldLocal.y * 220.0) * 1.4);
        float rippleB = sin(vWorldLocal.y * 540.0 - uTime * 0.82 + vWorldLocal.x * 160.0);
        float spec = smoothstep(0.60, 0.96, rippleA * 0.5 + rippleB * 0.5);
        float sunCorridor = smoothstep(-0.04, 0.14, vWorldLocal.x) * smoothstep(0.24, 0.04, vWorldLocal.x);
        seaCol = mix(seaCol, uSunSparkleColor, spec * (0.06 + 0.22 * sunCorridor) * (1.0 - tFar * 0.50));

        // Soft warm sunlit Riviera horizon mist
        float horizonKiss = smoothstep(0.240, 0.305, dist);
        seaCol = mix(seaCol, uHorizonHazeColor, horizonKiss * 0.52);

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
  // 4. RICH LATE-AFTERNOON RIVIERA SKY DOME + REAL 3D VOLUMETRIC `cloud.glb` CLOUDS
  // ---------------------------------------------------------------------------
  const lobbySunDir = new THREE.Vector3(0.42, 0.28, -0.86).normalize();

  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0.0 },
      uZenithColor: { value: new THREE.Color('#0E3B8C') },
      uMidSkyColor: { value: new THREE.Color('#3076CC') },
      uLowerSkyColor: { value: new THREE.Color('#86BEEB') },
      uHorizonColor: { value: new THREE.Color('#F3DEC4') },
      uSunColor: { value: new THREE.Color('#FFE8B5') },
      uSunDir: { value: lobbySunDir.clone() },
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

      float fbmCirrus(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p = rot * p * 2.04 + vec2(11.3, 6.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Clean, crisp coastal azure atmospheric scattering gradient
        vec3 col = mix(uHorizonColor, uLowerSkyColor, smoothstep(0.0, 0.075, h));
        col = mix(col, uMidSkyColor, smoothstep(0.06, 0.22, h));
        col = mix(col, uZenithColor, smoothstep(0.18, 0.58, h));

        // Subtle warm golden solar bloom + crisp sun disc
        float sunDot = max(0.0, dot(dir, uSunDir));
        float wideGlow = pow(sunDot, 10.0) * 0.22 + pow(sunDot, 56.0) * 0.34;
        float sunCore = smoothstep(0.9982, 0.9994, sunDot) * 0.85;
        col = mix(col, uSunColor, clamp(wideGlow + sunCore, 0.0, 0.92));

        // Whisper-light high-altitude wispy cirrus streaks only (real 3D cloud.glb carries the volumetric hero clouds!)
        if (dir.y > 0.04) {
          vec2 windDrift = vec2(uTime * 0.006, uTime * 0.0025);
          vec2 cirrusUv = (dir.xz / (dir.y + 0.28)) * vec2(0.85, 2.5) + windDrift;
          float cirrus = smoothstep(0.58, 0.82, fbmCirrus(cirrusUv)) * smoothstep(0.05, 0.24, dir.y) * 0.18;
          col = mix(col, vec3(0.98, 0.99, 1.0), cirrus);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 48, 28), skyDomeMat);
  skyDome.position.set(0.0, 0.0, 0.0);
  skyDome.renderOrder = -10;
  rootGroup.add(skyDome);

  // Real 3D Volumetric Sketchfab `cloud.glb` clusters placed far near the coastal sky horizon
  // using the exact highway atmospheric cloud shader (tonemapped, soft aerial mist, zero close-up artifacts!)
  const lobbyCloudPlacements = [
    // Forward coastal panorama cumulus bank (soft, lofty, natural distance behind the marina!)
    { angle: -Math.PI * 0.57, dist: 0.258, y: 0.064, sx: 0.132, sy: 0.056, sz: 0.092, ry: 0.35, drift: 0.0042, phase: 0.2 },
    { angle: -Math.PI * 0.37, dist: 0.252, y: 0.068, sx: 0.126, sy: 0.054, sz: 0.088, ry: -0.60, drift: 0.0038, phase: 1.4 },
    { angle: -Math.PI * 0.74, dist: 0.268, y: 0.058, sx: 0.142, sy: 0.058, sz: 0.098, ry: 1.15, drift: 0.0035, phase: 2.3 },
    { angle: -Math.PI * 0.21, dist: 0.272, y: 0.060, sx: 0.138, sy: 0.056, sz: 0.096, ry: -1.25, drift: 0.0040, phase: 3.1 },
    // High sunlit upper cumulus puffs
    { angle: -Math.PI * 0.47, dist: 0.236, y: 0.104, sx: 0.104, sy: 0.044, sz: 0.076, ry: 2.05, drift: 0.0048, phase: 0.9 },
    { angle: -Math.PI * 0.88, dist: 0.265, y: 0.072, sx: 0.128, sy: 0.052, sz: 0.090, ry: 0.85, drift: 0.0036, phase: 4.0 },
    { angle: -Math.PI * 0.04, dist: 0.268, y: 0.068, sx: 0.130, sy: 0.054, sz: 0.092, ry: -2.10, drift: 0.0034, phase: 4.8 },
    // 360-degree horizon wrap clusters for Garage turntable orbit
    { angle: Math.PI * 0.20, dist: 0.264, y: 0.066, sx: 0.134, sy: 0.055, sz: 0.092, ry: 1.60, drift: 0.0038, phase: 1.9 },
    { angle: Math.PI * 0.50, dist: 0.260, y: 0.070, sx: 0.132, sy: 0.054, sz: 0.090, ry: -0.90, drift: 0.0041, phase: 2.8 },
    { angle: Math.PI * 0.80, dist: 0.264, y: 0.064, sx: 0.136, sy: 0.056, sz: 0.094, ry: 2.45, drift: 0.0036, phase: 5.5 },
  ];

  const lobbyCloudInstancedMeshes = [];
  const _cloudPos = new THREE.Vector3();
  const _cloudQuat = new THREE.Quaternion();
  const _cloudEuler = new THREE.Euler();
  const _cloudScale = new THREE.Vector3();
  const _cloudMat4 = new THREE.Matrix4();

  function syncLobbyClouds(elapsedTime = 0) {
    if (lobbyCloudInstancedMeshes.length === 0) return;
    for (let i = 0; i < lobbyCloudPlacements.length; i++) {
      const c = lobbyCloudPlacements[i];
      const ang = c.angle + Math.sin(elapsedTime * 0.03 + c.phase) * 0.06 + elapsedTime * c.drift;
      const yBob = c.y + Math.sin(elapsedTime * 0.22 + c.phase) * 0.0012;
      _cloudPos.set(Math.cos(ang) * c.dist, yBob, Math.sin(ang) * c.dist);
      _cloudEuler.set(0, c.ry - ang * 0.35, 0);
      _cloudQuat.setFromEuler(_cloudEuler);
      _cloudScale.set(c.sx, c.sy, c.sz);
      _cloudMat4.compose(_cloudPos, _cloudQuat, _cloudScale);
      for (let m = 0; m < lobbyCloudInstancedMeshes.length; m++) {
        lobbyCloudInstancedMeshes[m].setMatrixAt(i, _cloudMat4);
      }
    }
    for (let m = 0; m < lobbyCloudInstancedMeshes.length; m++) {
      lobbyCloudInstancedMeshes[m].instanceMatrix.needsUpdate = true;
    }
  }

  loadSharedCloudGlbTemplate().then((tpl) => {
    if (!tpl || !tpl.parts || tpl.parts.length === 0) return;
    const uv1Decl = tpl.hasUv1 ? 'attribute vec2 uv1;' : '';
    const uv1Assign = tpl.hasUv1 ? 'vUv1 = uv1;' : 'vUv1 = uv;';

    const lobbyCloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseMap: { value: tpl.baseMap },
        uNormalMap: { value: tpl.normalMap },
        uHasNormalMap: { value: tpl.normalMap ? 1.0 : 0.0 },
        uSunDir: { value: lobbySunDir.clone() },
        uSunLightColor: { value: new THREE.Color('#FFE8BA') },
        uCloudTopColor: { value: new THREE.Color('#FFFBF2') },
        uCloudShadowColor: { value: new THREE.Color('#8BA6C9') },
        uHorizonColor: { value: new THREE.Color('#E8DEC8') },
        uOpacity: { value: 0.46 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */ `
        ${uv1Decl}
        varying vec2 vUv;
        varying vec2 vUv1;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vLocalHeight;
        varying float vRadialEdge;

        void main() {
          vUv = uv;
          ${uv1Assign}
          vLocalHeight = clamp((position.y + 0.30) / 0.62, 0.0, 1.0);
          vRadialEdge = clamp(length(position.xz) * 1.85, 0.0, 1.0);
          vec4 localPos = vec4(position, 1.0);
          vec3 localNormal = normal;
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNormal = mat3(instanceMatrix) * localNormal;
          #endif
          vec4 wp = modelMatrix * localPos;
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uBaseMap;
        uniform sampler2D uNormalMap;
        uniform float uHasNormalMap;
        uniform vec3 uSunDir;
        uniform vec3 uSunLightColor;
        uniform vec3 uCloudTopColor;
        uniform vec3 uCloudShadowColor;
        uniform vec3 uHorizonColor;
        uniform float uOpacity;

        varying vec2 vUv;
        varying vec2 vUv1;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vLocalHeight;
        varying float vRadialEdge;

        void main() {
          vec4 texel = texture2D(uBaseMap, vUv);
          float alpha = texel.a * uOpacity;
          if (alpha < 0.015) discard;

          vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
          if (uHasNormalMap > 0.5) {
            vec3 nMap = texture2D(uNormalMap, vUv1).xyz * 2.0 - 1.0;
            N = normalize(N + vec3(nMap.x, nMap.y, nMap.z * 0.35) * 0.38);
          }

          vec3 sDir = normalize(uSunDir);
          vec3 viewDir = normalize(vWorldPos - cameraPosition);

          // 1. Soft wrapped volumetric sunlight + crown-to-belly AO (matching highway sky engine)
          float ndotl = dot(N, sDir);
          float wrapLight = clamp((ndotl + 0.68) / 1.68, 0.0, 1.0);
          float litFactor = clamp(mix(vLocalHeight * 0.88 + 0.12, wrapLight, 0.58), 0.0, 1.0);
          float puffLuma = mix(0.86, 1.10, clamp(dot(texel.rgb, vec3(0.333)), 0.0, 1.0));

          vec3 baseCol = mix(uCloudShadowColor, uCloudTopColor, smoothstep(0.06, 0.94, litFactor));
          baseCol *= puffLuma;

          // 2. Soft backlit solar silver lining
          float sunAlign = max(0.0, dot(viewDir, sDir));
          float forwardScatter = pow(sunAlign, 4.5) * 0.28 + pow(sunAlign, 18.0) * 0.55;
          float rimMask = mix(0.55, 1.2, vRadialEdge) * (1.0 - texel.a * 0.42);
          baseCol += uSunLightColor * forwardScatter * rimMask * 0.72;

          // 3. Soft aerial perspective horizon mist blend so clouds sit naturally in the sky
          float camDist = length(vWorldPos - cameraPosition);
          float aerialMix = smoothstep(0.18, 0.31, camDist) * 0.34;
          baseCol = mix(baseCol, uHorizonColor, clamp(aerialMix, 0.0, 0.42));

          gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.86));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    for (let p = 0; p < tpl.parts.length; p++) {
      const inst = new THREE.InstancedMesh(tpl.parts[p], lobbyCloudMat, lobbyCloudPlacements.length);
      inst.frustumCulled = false;
      inst.renderOrder = -6;
      rootGroup.add(inst);
      lobbyCloudInstancedMeshes.push(inst);
    }
    syncLobbyClouds(prevElapsedTime);
  });

  // ---------------------------------------------------------------------------
  // 6. LUXURY RIVIERA INFINITY OVERLOOK (ZERO PYRAMIDS, ZERO BLOCKY PILLARS!)
  //    - Dual recessed champagne-gold showcase turntable rim glow
  //    - Frameless tinted architectural glass balustrade & brushed-champagne top rail
  //    - Smooth continuous organic distant coastal mountain ridge silhouette
  //    - 4 gliding white sailboats across the late-afternoon bay
  // ---------------------------------------------------------------------------
  // 6A. Recessed Dual Champagne-Gold Showcase Accent Ring around the turntable
  const goldAccentRingMat = new THREE.MeshBasicMaterial({
    color: 0xf7cf6b,
    transparent: true,
    opacity: 0.78,
    fog: false,
  });
  const goldAccentRing = new THREE.Mesh(
    new THREE.RingGeometry(0.0149, 0.0155, 72),
    goldAccentRingMat
  );
  goldAccentRing.rotation.x = -Math.PI / 2;
  goldAccentRing.position.set(0.0, 0.00018, 0.0);
  rootGroup.add(goldAccentRing);

  const goldHaloRingMat = new THREE.MeshBasicMaterial({
    color: 0xf5b82e,
    transparent: true,
    opacity: 0.20,
    fog: false,
  });
  const goldHaloRing = new THREE.Mesh(
    new THREE.RingGeometry(0.0155, 0.0182, 72),
    goldHaloRingMat
  );
  goldHaloRing.rotation.x = -Math.PI / 2;
  goldHaloRing.position.set(0.0, 0.00015, 0.0);
  rootGroup.add(goldHaloRing);

  // 6B. Frameless Tinted Glass Balustrade along the marina parapet overlook
  const glassBalustradeMat = new THREE.MeshPhysicalMaterial({
    color: 0xaad8f5,
    transparent: true,
    opacity: 0.22,
    roughness: 0.08,
    metalness: 0.12,
    envMapIntensity: 1.15,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  });
  const glassBalustrade = new THREE.Mesh(
    new THREE.CylinderGeometry(PARAPET_RADIUS, PARAPET_RADIUS, 0.0017, 72, 1, true),
    glassBalustradeMat
  );
  glassBalustrade.position.set(0.0, PARAPET_WALL_H + 0.00095, 0.0);
  rootGroup.add(glassBalustrade);

  // Brushed Champagne-Gold top handrail capping the glass balustrade
  const champagneMetalMat = new THREE.MeshStandardMaterial({
    color: 0xdcc59a,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 0.95,
    fog: false,
  });
  const glassTopRail = new THREE.Mesh(
    new THREE.TorusGeometry(PARAPET_RADIUS, 0.00014, 10, 84),
    champagneMetalMat
  );
  glassTopRail.rotation.x = Math.PI / 2;
  glassTopRail.position.set(0.0, PARAPET_WALL_H + 0.00182, 0.0);
  rootGroup.add(glassTopRail);

  // 6C. Smooth Continuous Distant Riviera Coastal Mountain Ridge Silhouette (ZERO Cones/Pyramids!)
  const RIDGE_SEGMENTS = 160;
  const RIDGE_RADIUS = 0.278;
  const ridgePositions = new Float32Array((RIDGE_SEGMENTS + 1) * 2 * 3);
  const ridgeIndices = [];

  for (let i = 0; i <= RIDGE_SEGMENTS; i++) {
    const t = i / RIDGE_SEGMENTS;
    const ang = t * Math.PI * 2;
    const cx = Math.cos(ang) * RIDGE_RADIUS;
    const cz = Math.sin(ang) * RIDGE_RADIUS;

    // Smooth rolling multi-harmonic coastal headland profile (low & natural, zero pointy pyramids!)
    const rolling =
      0.0042 +
      Math.sin(ang * 3.0 + 0.7) * 0.0026 +
      Math.sin(ang * 7.0 - 1.2) * 0.0015 +
      Math.sin(ang * 13.0 + 2.4) * 0.0007 +
      Math.cos(ang * 5.0 + 0.3) * 0.0018;
    // Gently dip down right in the open center sea vista (-PI/2) so the golden horizon breathes
    const openBayDip = 1.0 - 0.55 * Math.exp(-Math.pow(Math.sin((ang + Math.PI * 0.5) * 0.5), 2) * 14.0);
    const topY = -0.0026 + Math.max(0.0012, rolling * openBayDip);

    // Bottom vertex anchored below ocean surface
    ridgePositions[i * 6 + 0] = cx;
    ridgePositions[i * 6 + 1] = -0.0038;
    ridgePositions[i * 6 + 2] = cz;
    // Top organic ridgeline vertex
    ridgePositions[i * 6 + 3] = cx;
    ridgePositions[i * 6 + 4] = topY;
    ridgePositions[i * 6 + 5] = cz;

    if (i < RIDGE_SEGMENTS) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ridgeIndices.push(a, c, b, b, c, d);
    }
  }
  const coastalRidgeGeo = new THREE.BufferGeometry();
  coastalRidgeGeo.setAttribute('position', new THREE.BufferAttribute(ridgePositions, 3));
  coastalRidgeGeo.setIndex(ridgeIndices);
  coastalRidgeGeo.computeVertexNormals();

  const coastalRidgeMat = new THREE.MeshBasicMaterial({
    color: 0x5c7ca0,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  });
  const coastalRidgeMesh = new THREE.Mesh(coastalRidgeGeo, coastalRidgeMat);
  coastalRidgeMesh.renderOrder = -8;
  rootGroup.add(coastalRidgeMesh);

  // 6E. 4 Sleek White Coastal Sailboats Gliding Gently on the Sparkling Ocean Horizon
  const sailboatHullGeo = new THREE.BoxGeometry(0.0014, 0.00055, 0.0044);
  const sailboatSailGeo = new THREE.ConeGeometry(0.00155, 0.0048, 3);
  const sailboatHullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1, fog: false });
  const sailboatSailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff5e0,
    emissiveIntensity: 0.18,
    roughness: 0.65,
    side: THREE.DoubleSide,
    fog: false,
  });

  const lobbySailboats = [
    { angle: -Math.PI * 0.61, dist: 0.118, speed: 0.012, scale: 1.05, phase: 0.4 },
    { angle: -Math.PI * 0.43, dist: 0.146, speed: -0.009, scale: 0.88, phase: 1.7 },
    { angle: -Math.PI * 0.35, dist: 0.108, speed: 0.014, scale: 1.12, phase: 3.0 },
    { angle: -Math.PI * 0.76, dist: 0.155, speed: -0.010, scale: 0.92, phase: 4.5 },
  ].map((cfg) => {
    const boatGroup = new THREE.Group();
    const hull = new THREE.Mesh(sailboatHullGeo, sailboatHullMat);
    hull.position.y = 0.00022;
    boatGroup.add(hull);
    const sail = new THREE.Mesh(sailboatSailGeo, sailboatSailMat);
    sail.scale.set(0.32, 1.0, 1.0);
    sail.position.set(0, 0.0029, 0.0002);
    boatGroup.add(sail);
    boatGroup.scale.setScalar(cfg.scale);
    rootGroup.add(boatGroup);
    return { ...cfg, group: boatGroup };
  });

  // ---------------------------------------------------------------------------
  // 7. MODERN GLASS-AND-STEEL ARCHITECTURAL COASTAL PAVILION (ZERO FLOATING DOTS!)
  //    - Curved dark-anodized steel cantilever canopy & brushed stainless structural ribs
  //    - 6 composite perimeter steel-and-glass architectural pillars framing the ocean vista
  //    - Warm golden-hour architectural cove strip & subtle reflective floor accents
  // ---------------------------------------------------------------------------
  const pavilionGroup = new THREE.Group();
  pavilionGroup.name = 'ModernCoastalPavilionArchitecture';
  rootGroup.add(pavilionGroup);

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e2531,
    roughness: 0.36,
    metalness: 0.78,
    envMapIntensity: 1.05,
    fog: false,
  });

  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: 0xbac6d6,
    roughness: 0.26,
    metalness: 0.88,
    envMapIntensity: 1.22,
    fog: false,
  });

  const plinthStoneMat = new THREE.MeshStandardMaterial({
    color: 0x2c3340,
    roughness: 0.62,
    metalness: 0.14,
    envMapIntensity: 0.38,
    fog: false,
  });

  const pavilionGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x9ed4f7,
    transparent: true,
    opacity: 0.18,
    roughness: 0.10,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  });

  const warmCoveStripMat = new THREE.MeshBasicMaterial({
    color: 0xffd584,
    transparent: true,
    opacity: 0.92,
    toneMapped: false,
    fog: false,
  });

  // 7A. Perimeter Brushed-Steel Architectural Floor Inlay Ring (frames turntable cleanly)
  const floorInlayRing = new THREE.Mesh(
    new THREE.RingGeometry(0.0255, 0.0266, 84),
    brushedSteelMat
  );
  floorInlayRing.rotation.x = -Math.PI / 2;
  floorInlayRing.position.set(0.0, 0.00014, 0.0);
  pavilionGroup.add(floorInlayRing);

  // 7B. 6 Composite Architectural Steel Columns + Swept Cantilever Arches along rear/side ocean arc
  //     (Leaves foreground camera side +Z 100% open and unobstructed!)
  const PAVILION_RADIUS = 0.0445;
  const CANOPY_HEIGHT = 0.0245;
  const PILLAR_ANGLES = [
    -Math.PI * 0.88,
    -Math.PI * 0.72,
    -Math.PI * 0.56,
    -Math.PI * 0.44,
    -Math.PI * 0.28,
    -Math.PI * 0.12,
  ];

  const plinthGeo = new THREE.BoxGeometry(0.0032, 0.0018, 0.0028);
  const colSpineGeo = new THREE.BoxGeometry(0.0014, CANOPY_HEIGHT, 0.0022);
  const colTrimGeo = new THREE.BoxGeometry(0.00045, CANOPY_HEIGHT * 0.96, 0.0025);
  const ribArmGeo = new THREE.BoxGeometry(0.0012, 0.0011, 0.0175);
  const ribTrimGeo = new THREE.BoxGeometry(0.00145, 0.00028, 0.0168);

  for (let i = 0; i < PILLAR_ANGLES.length; i++) {
    const a = PILLAR_ANGLES[i];
    const px = Math.cos(a) * PAVILION_RADIUS;
    const pz = Math.sin(a) * PAVILION_RADIUS;

    const colGroup = new THREE.Group();
    colGroup.position.set(px, 0.0, pz);
    // Orient local +Z inward toward turntable center (0, 0, 0)
    colGroup.rotation.y = Math.atan2(-px, -pz);

    // Architectural stone base plinth
    const plinth = new THREE.Mesh(plinthGeo, plinthStoneMat);
    plinth.position.set(0, 0.0009, 0);
    colGroup.add(plinth);

    // Tapered dark anodized steel I-column
    const spine = new THREE.Mesh(colSpineGeo, darkSteelMat);
    spine.position.set(0, CANOPY_HEIGHT * 0.5, 0);
    colGroup.add(spine);

    // Brushed stainless steel inner accent edge catching golden-hour rim light
    const innerTrim = new THREE.Mesh(colTrimGeo, brushedSteelMat);
    innerTrim.position.set(0, CANOPY_HEIGHT * 0.5, 0.0002);
    colGroup.add(innerTrim);

    // Cantilevered steel roof rib sweeping inward toward center
    const rib = new THREE.Mesh(ribArmGeo, darkSteelMat);
    rib.position.set(0, CANOPY_HEIGHT - 0.0004, 0.0076);
    rib.rotation.x = -0.055;
    colGroup.add(rib);

    // Warm golden-hour LED underside accent strip along each roof rib
    const coveLight = new THREE.Mesh(ribTrimGeo, warmCoveStripMat);
    coveLight.position.set(0, CANOPY_HEIGHT - 0.00105, 0.0074);
    coveLight.rotation.x = -0.055;
    colGroup.add(coveLight);

    pavilionGroup.add(colGroup);
  }

  // 7C. Sweeping Curved Steel Pavilion Roof Fascia & Tinted Glass Canopy Arc (rear semicircle)
  const ARC_START = Math.PI * 0.08;
  const ARC_LEN = Math.PI * 0.84;

  const outerFascia = new THREE.Mesh(
    new THREE.CylinderGeometry(
      PAVILION_RADIUS + 0.0012,
      PAVILION_RADIUS + 0.0012,
      0.0022,
      56,
      1,
      true,
      Math.PI * 0.58,
      ARC_LEN
    ),
    darkSteelMat
  );
  outerFascia.position.set(0.0, CANOPY_HEIGHT, 0.0);
  pavilionGroup.add(outerFascia);

  const roofGlassCanopy = new THREE.Mesh(
    new THREE.RingGeometry(
      PAVILION_RADIUS - 0.0155,
      PAVILION_RADIUS + 0.0010,
      56,
      1,
      ARC_START,
      ARC_LEN
    ),
    pavilionGlassMat
  );
  roofGlassCanopy.rotation.x = -Math.PI / 2;
  roofGlassCanopy.position.set(0.0, CANOPY_HEIGHT + 0.0009, 0.0);
  pavilionGroup.add(roofGlassCanopy);

  // Inner brushed-steel canopy ring + warm golden cove light along underside of the canopy rim
  const innerCanopyRing = new THREE.Mesh(
    new THREE.TorusGeometry(PAVILION_RADIUS - 0.0152, 0.00042, 8, 64, ARC_LEN),
    brushedSteelMat
  );
  innerCanopyRing.rotation.x = Math.PI / 2;
  innerCanopyRing.rotation.z = -ARC_START - ARC_LEN;
  innerCanopyRing.position.set(0.0, CANOPY_HEIGHT + 0.0004, 0.0);
  pavilionGroup.add(innerCanopyRing);

  const canopyCoveGlow = new THREE.Mesh(
    new THREE.TorusGeometry(PAVILION_RADIUS - 0.0150, 0.00018, 6, 64, ARC_LEN),
    warmCoveStripMat
  );
  canopyCoveGlow.rotation.x = Math.PI / 2;
  canopyCoveGlow.rotation.z = -ARC_START - ARC_LEN;
  canopyCoveGlow.position.set(0.0, CANOPY_HEIGHT - 0.00008, 0.0);
  pavilionGroup.add(canopyCoveGlow);

  // Clean sunlit golden-hour coastal fill light anchored cleanly over the turntable
  const overheadSoftboxLight = new THREE.PointLight(0xfff1d6, 0.34, 0.18, 1.4);
  overheadSoftboxLight.position.set(0.008, 0.030, 0.012);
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

    // Gently drift real 3D volumetric cloud.glb clusters across the coastal sky
    syncLobbyClouds(elapsedTime);

    // Glide coastal sailboats gently across the horizon bay with subtle wave bobbing
    for (let i = 0; i < lobbySailboats.length; i++) {
      const sb = lobbySailboats[i];
      const ang = sb.angle + elapsedTime * sb.speed;
      sb.group.position.set(
        Math.cos(ang) * sb.dist,
        -0.00265 + Math.sin(elapsedTime * 1.3 + sb.phase) * 0.00012,
        Math.sin(ang) * sb.dist
      );
      sb.group.rotation.y = -ang + (sb.speed > 0 ? 0 : Math.PI);
      sb.group.rotation.z = Math.sin(elapsedTime * 1.1 + sb.phase) * 0.045;
    }

    let overheadIntensity = 0.34;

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
