import * as THREE from 'three';

/**
 * Generates a sleek dark-slate architectural concrete studio floor texture + paired roughness map
 * (#1f2633 center -> #151b25 mid -> #0b0f17 outer perimeter) with subtle expansion joints
 * and micro-mineral grain so the car, turntable, and under-car contact shadow sit grounded.
 */
function createStudioFloorTextures() {
  const s = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = s;
  colorCanvas.height = s;
  const ctx = colorCanvas.getContext('2d');

  if (ctx) {
    // 1. Seamless dark-slate radial architectural studio gradient
    const baseGrad = ctx.createRadialGradient(s * 0.5, s * 0.5, 22, s * 0.5, s * 0.5, s * 0.5);
    baseGrad.addColorStop(0.0, '#232b39');
    baseGrad.addColorStop(0.32, '#1a202c');
    baseGrad.addColorStop(0.68, '#121721');
    baseGrad.addColorStop(1.0, '#0a0e16');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, s, s);

    // 2. Subtle large-format poured slate architectural panels (8x8 grid)
    const tileStep = s / 8;
    let seed = 417;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let gx = 0; gx < 8; gx++) {
      for (let gy = 0; gy < 8; gy++) {
        const shade = rand();
        if (shade > 0.58) {
          ctx.fillStyle = 'rgba(175, 196, 224, 0.025)';
          ctx.fillRect(gx * tileStep, gy * tileStep, tileStep, tileStep);
        } else if (shade < 0.30) {
          ctx.fillStyle = 'rgba(4, 7, 12, 0.065)';
          ctx.fillRect(gx * tileStep, gy * tileStep, tileStep, tileStep);
        }
      }
    }

    // 3. Crisp dark architectural expansion joints + hairline specular edge
    ctx.lineWidth = 1.2;
    for (let p = tileStep; p < s; p += tileStep) {
      ctx.strokeStyle = 'rgba(5, 8, 14, 0.58)';
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(186, 206, 232, 0.045)';
      ctx.beginPath();
      ctx.moveTo(p + 1.2, 0);
      ctx.lineTo(p + 1.2, s);
      ctx.moveTo(0, p + 1.2);
      ctx.lineTo(s, p + 1.2);
      ctx.stroke();
    }

    // 4. Fine honed mineral concrete micro-grain (subtle realism without noise clutter)
    for (let i = 0; i < 4800; i++) {
      const rx = rand() * s;
      const ry = rand() * s;
      const bright = rand() > 0.52;
      ctx.fillStyle = bright
        ? `rgba(185, 204, 228, ${0.014 + rand() * 0.022})`
        : `rgba(4, 7, 12, ${0.03 + rand() * 0.045})`;
      ctx.fillRect(rx, ry, 1.5, 1.5);
    }

    // 5. Flush recessed architectural steel inlay rings around the turntable bay
    ctx.strokeStyle = 'rgba(148, 168, 198, 0.14)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, s * 0.148, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 168, 198, 0.08)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, s * 0.225, 0, Math.PI * 2);
    ctx.stroke();
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = 4;

  // Paired roughness map: subtly silkier satin sheen near the hero turntable, deeper matte near perimeter walls
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d');
  if (rCtx) {
    const rGrad = rCtx.createRadialGradient(256, 256, 20, 256, 256, 256);
    rGrad.addColorStop(0.0, 'rgb(92, 92, 92)');   // ~0.36 satin reflection around car
    rGrad.addColorStop(0.45, 'rgb(112, 112, 112)'); // ~0.44
    rGrad.addColorStop(1.0, 'rgb(154, 154, 154)');  // ~0.60 matte architectural perimeter
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, 512, 512);

    const rStep = 512 / 8;
    rCtx.strokeStyle = 'rgb(215, 215, 215)';
    rCtx.lineWidth = 1.4;
    for (let p = rStep; p < 512; p += rStep) {
      rCtx.beginPath();
      rCtx.moveTo(p, 0);
      rCtx.lineTo(p, 512);
      rCtx.moveTo(0, p);
      rCtx.lineTo(512, p);
      rCtx.stroke();
    }
  }
  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.anisotropy = 4;

  return { colorTex, roughTex };
}

/**
 * Builds the cohesive enclosed Dark-Modern Automotive Studio Showroom for Lobby & Garage:
 * - Seamless 360° curved charcoal-obsidian architectural cyclorama dome/walls (zero cut-off pillars, zero ocean/flat sky)
 * - Curved vaulted ceiling ribs + recessed softbox linear LED light strips & overhead halo diffuser
 * - Continuous 360° recessed perimeter architectural louver wall + understated floor/cornice cove accents
 * - Subtle reflective dark-slate floor framing the rotating hero turntable
 * - Preserves triggerUpgradeSweep() and triggerUnlockCeremony() garage animations & spark bursts
 */
export function buildPitLaneGarage(scene, origin = new THREE.Vector3(0.0, 0.088, 0.22)) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'DarkModernAutomotiveStudio';
  rootGroup.position.copy(origin);

  const { colorTex: floorColorTex, roughTex: floorRoughTex } = createStudioFloorTextures();

  // -------------------------------------------------------------------------
  // 1. Seamless 360° Curved Automotive Cyclorama Wall & Vaulted Studio Dome
  // -------------------------------------------------------------------------
  // Profile curves smoothly from floor perimeter (r = 0.144) up a curved infinity cove
  // into a continuous vaulted architectural dome (y = 0.066) so NO cut-off edge or flat sky ever appears.
  const cycPoints = [
    new THREE.Vector2(0.144, -0.002),
    new THREE.Vector2(0.144, 0.006),
    new THREE.Vector2(0.142, 0.018),
    new THREE.Vector2(0.134, 0.032),
    new THREE.Vector2(0.118, 0.046),
    new THREE.Vector2(0.092, 0.056),
    new THREE.Vector2(0.056, 0.063),
    new THREE.Vector2(0.016, 0.066),
    new THREE.Vector2(0.0001, 0.0665),
  ];
  const cycloramaGeo = new THREE.LatheGeometry(cycPoints, 64);
  const cycloramaMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uBaseColor: { value: new THREE.Color('#0f1624') },
      uMidWallColor: { value: new THREE.Color('#1d2a3f') },
      uUpperDomeColor: { value: new THREE.Color('#101724') },
      uCoveGlowColor: { value: new THREE.Color('#3a5680') },
      uWarmWashColor: { value: new THREE.Color('#40342c') },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uMidWallColor;
      uniform vec3 uUpperDomeColor;
      uniform vec3 uCoveGlowColor;
      uniform vec3 uWarmWashColor;
      varying vec3 vLocalPos;

      void main() {
        float h = clamp(vLocalPos.y / 0.066, 0.0, 1.0);
        // Smooth architectural wall gradient: dark studio cove floor -> rich slate mid-wall -> soft vaulted ceiling
        vec3 col = mix(uBaseColor, uMidWallColor, smoothstep(0.0, 0.26, h));
        col = mix(col, uUpperDomeColor, smoothstep(0.42, 0.88, h));

        // Architectural studio cyclorama wash behind the turntable (-Z) so cars silhouette cleanly with depth
        float backWeight = clamp((-vLocalPos.z / 0.144) * 0.5 + 0.5, 0.0, 1.0);
        float midBand = exp(-pow((h - 0.22) / 0.24, 2.0));
        col += uCoveGlowColor * (0.42 * midBand * (0.38 + 0.62 * backWeight));

        // Subtle warm architectural accent on the right rear sweep (+X, -Z) echoing studio rim light
        float warmAngle = clamp((vLocalPos.x * 0.72 - vLocalPos.z * 0.68) / 0.144, 0.0, 1.0);
        col += uWarmWashColor * (0.28 * pow(warmAngle, 2.0) * midBand);

        // Soft top skylight ceiling bounce right above turntable
        float radial = length(vLocalPos.xz) / 0.144;
        float zenithSoft = smoothstep(0.62, 0.0, radial) * smoothstep(0.58, 1.0, h);
        col += vec3(0.11, 0.14, 0.19) * zenithSoft;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const cycloramaMesh = new THREE.Mesh(cycloramaGeo, cycloramaMat);
  cycloramaMesh.name = 'StudioCycloramaShell';
  rootGroup.add(cycloramaMesh);
  const enclosureMeshes = [cycloramaMesh];

  // -------------------------------------------------------------------------
  // 2. Seamless Dark-Slate Reflective Studio Floor (y = 0.0, flush under turntable)
  // -------------------------------------------------------------------------
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorColorTex,
    roughnessMap: floorRoughTex,
    color: 0xffffff,
    roughness: 0.82, // multiplied by roughnessMap (0.36..0.60) => subtle silk-satin ~0.30..0.49
    metalness: 0.20,
    envMapIntensity: 0.54,
  });
  const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(0.145, 72), floorMat);
  studioFloor.name = 'StudioSlateFloor';
  studioFloor.rotation.x = -Math.PI * 0.5;
  studioFloor.position.y = 0.0;
  studioFloor.receiveShadow = true;
  rootGroup.add(studioFloor);
  enclosureMeshes.push(studioFloor);

  // Flush dark-titanium outer studio floor inlay ring (cleanly frames the turntable pedestal)
  const brushedMetalMat = new THREE.MeshStandardMaterial({
    color: 0x3b4556,
    roughness: 0.34,
    metalness: 0.82,
    envMapIntensity: 0.72,
  });
  const outerFloorInlay = new THREE.Mesh(
    new THREE.RingGeometry(0.0176, 0.0181, 72),
    brushedMetalMat
  );
  outerFloorInlay.rotation.x = -Math.PI * 0.5;
  outerFloorInlay.position.y = 0.00012;
  rootGroup.add(outerFloorInlay);

  // -------------------------------------------------------------------------
  // 3. Continuous 360° Recessed Architectural Studio Wall Fins & Cornice
  //    (Full floor-to-ceiling enclosed architecture — ZERO cut-off pillars!)
  // -------------------------------------------------------------------------
  const archAnodizedMat = new THREE.MeshStandardMaterial({
    color: 0x151c28,
    roughness: 0.44,
    metalness: 0.55,
    envMapIntensity: 0.45,
  });
  const archDarkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0d121b,
    roughness: 0.52,
    metalness: 0.42,
    envMapIntensity: 0.35,
  });

  const wallRadius = 0.112;
  const wallHeight = 0.043;

  // Continuous 360° recessed studio base plinth ring (floor junction)
  const basePlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(wallRadius + 0.002, wallRadius + 0.002, 0.0028, 64, 1, true),
    archDarkTrimMat
  );
  basePlinth.material.side = THREE.DoubleSide;
  basePlinth.position.y = 0.0014;
  rootGroup.add(basePlinth);
  enclosureMeshes.push(basePlinth);

  // Continuous 360° upper architectural soffit / cornice ring tying all vertical louvers into the ceiling vault
  const upperCornice = new THREE.Mesh(
    new THREE.TorusGeometry(wallRadius - 0.0005, 0.0022, 12, 72),
    archAnodizedMat
  );
  upperCornice.rotation.x = Math.PI * 0.5;
  upperCornice.position.y = wallHeight;
  rootGroup.add(upperCornice);
  enclosureMeshes.push(upperCornice);

  // 28 slim floor-to-ceiling acoustic wall fins wrapped evenly 360° around the studio perimeter
  const finCount = 28;
  const finGeo = new THREE.BoxGeometry(0.0015, wallHeight, 0.0036);
  const wallFinsInst = new THREE.InstancedMesh(finGeo, archAnodizedMat, finCount);
  const finDummy = new THREE.Object3D();
  for (let i = 0; i < finCount; i++) {
    const theta = (i / finCount) * Math.PI * 2.0;
    finDummy.position.set(
      Math.cos(theta) * wallRadius,
      wallHeight * 0.5,
      Math.sin(theta) * wallRadius
    );
    finDummy.rotation.set(0, -theta + Math.PI * 0.5, 0);
    finDummy.updateMatrix();
    wallFinsInst.setMatrixAt(i, finDummy.matrix);
  }
  wallFinsInst.instanceMatrix.needsUpdate = true;
  rootGroup.add(wallFinsInst);
  enclosureMeshes.push(wallFinsInst);

  // Understated recessed floor-cove & upper-cornice hairline accents (restrained luxury, zero neon clutter)
  const floorCoveMat = new THREE.MeshBasicMaterial({
    color: 0x4b7bb8,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const floorCoveRing = new THREE.Mesh(
    new THREE.TorusGeometry(wallRadius - 0.0012, 0.00032, 8, 72),
    floorCoveMat
  );
  floorCoveRing.rotation.x = Math.PI * 0.5;
  floorCoveRing.position.y = 0.0006;
  rootGroup.add(floorCoveRing);
  enclosureMeshes.push(floorCoveRing);

  const corniceCoveMat = new THREE.MeshBasicMaterial({
    color: 0xd8c3a5,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const corniceCoveRing = new THREE.Mesh(
    new THREE.TorusGeometry(wallRadius - 0.0014, 0.00034, 8, 72),
    corniceCoveMat
  );
  corniceCoveRing.rotation.x = Math.PI * 0.5;
  corniceCoveRing.position.y = wallHeight - 0.0016;
  rootGroup.add(corniceCoveRing);
  enclosureMeshes.push(corniceCoveRing);

  // -------------------------------------------------------------------------
  // 4. Curved Overhead Light-Strip Ceiling Array (Signature Design-Studio Roof)
  // -------------------------------------------------------------------------
  // Soft calibrated architectural diffuser material (luminous overhead strips without blowing out car clearcoat)
  const softboxStripMat = new THREE.MeshStandardMaterial({
    color: 0xe6effa,
    emissive: 0xdce8f8,
    emissiveIntensity: 1.22,
    roughness: 0.25,
    metalness: 0.05,
  });
  const softboxHousingMat = new THREE.MeshStandardMaterial({
    color: 0x10151f,
    roughness: 0.42,
    metalness: 0.65,
    envMapIntensity: 0.4,
  });

  // 3 parallel curved vaulted overhead linear light-strip beams curving gently from rear wall to front ceiling
  const stripOffsetsX = [-0.028, 0.0, 0.028];
  const archSpanZ = 0.175;
  const archSegments = 18;
  for (let sIdx = 0; sIdx < stripOffsetsX.length; sIdx++) {
    const xPos = stripOffsetsX[sIdx];
    const isCenterStrip = sIdx === 1;
    const baseY = isCenterStrip ? 0.0405 : 0.0378;
    const archDrop = isCenterStrip ? 0.0115 : 0.0125;

    const curvePts = [];
    for (let k = 0; k <= archSegments; k++) {
      const u = k / archSegments; // 0..1
      const z = THREE.MathUtils.lerp(-archSpanZ * 0.52, archSpanZ * 0.48, u);
      const normZ = z / (archSpanZ * 0.52);
      const y = baseY - normZ * normZ * archDrop;
      curvePts.push(new THREE.Vector3(xPos, y, z));
    }
    const archCurve = new THREE.CatmullRomCurve3(curvePts);

    // Dark anodized aluminum housing channel
    const housingGeo = new THREE.TubeGeometry(archCurve, 24, isCenterStrip ? 0.00145 : 0.00115, 6, false);
    const housingMesh = new THREE.Mesh(housingGeo, softboxHousingMat);
    housingMesh.position.y = 0.00075;
    rootGroup.add(housingMesh);
    enclosureMeshes.push(housingMesh);

    // Recessed luminous frosted LED diffuser ribbon
    const diffuserGeo = new THREE.TubeGeometry(archCurve, 24, isCenterStrip ? 0.00075 : 0.00058, 6, false);
    const diffuserMesh = new THREE.Mesh(diffuserGeo, softboxStripMat);
    rootGroup.add(diffuserMesh);
    enclosureMeshes.push(diffuserMesh);
  }

  // 3 curved transverse ceiling architectural ribs framing the light strips cleanly
  const ribZCoords = [-0.056, -0.012, 0.032];
  for (let rIdx = 0; rIdx < ribZCoords.length; rIdx++) {
    const rz = ribZCoords[rIdx];
    const ribPts = [];
    for (let k = 0; k <= 16; k++) {
      const u = k / 16;
      const x = THREE.MathUtils.lerp(-0.095, 0.095, u);
      const nx = x / 0.095;
      const y = 0.0445 - nx * nx * 0.0065 - Math.abs(rz / 0.095) * 0.003;
      ribPts.push(new THREE.Vector3(x, y, rz));
    }
    const ribCurve = new THREE.CatmullRomCurve3(ribPts);
    const ribGeo = new THREE.TubeGeometry(ribCurve, 20, 0.0011, 6, false);
    const ribMesh = new THREE.Mesh(ribGeo, archAnodizedMat);
    rootGroup.add(ribMesh);
    enclosureMeshes.push(ribMesh);
  }

  // Central suspended circular studio halo diffuser ring directly over the turntable
  const haloHousing = new THREE.Mesh(
    new THREE.TorusGeometry(0.0195, 0.00095, 10, 64),
    softboxHousingMat
  );
  haloHousing.rotation.x = Math.PI * 0.5;
  haloHousing.position.set(0.0, 0.0352, 0.0);
  rootGroup.add(haloHousing);
  enclosureMeshes.push(haloHousing);

  const haloDiffuser = new THREE.Mesh(
    new THREE.TorusGeometry(0.0195, 0.00046, 8, 64),
    softboxStripMat
  );
  haloDiffuser.rotation.x = Math.PI * 0.5;
  haloDiffuser.position.set(0.0, 0.0346, 0.0);
  rootGroup.add(haloDiffuser);
  enclosureMeshes.push(haloDiffuser);

  // Subtle curved rear architectural feature backdrop strip (dark graphite monolith curving gently behind turntable)
  const backdropArcGeo = new THREE.CylinderGeometry(
    0.098,
    0.098,
    0.022,
    36,
    1,
    true,
    Math.PI * 0.72,
    Math.PI * 0.56
  );
  const backdropArcMat = new THREE.MeshStandardMaterial({
    color: 0x1a2436,
    roughness: 0.56,
    metalness: 0.28,
    side: THREE.BackSide,
    envMapIntensity: 0.45,
  });
  const backdropArc = new THREE.Mesh(backdropArcGeo, backdropArcMat);
  backdropArc.position.y = 0.011;
  rootGroup.add(backdropArc);
  enclosureMeshes.push(backdropArc);

  // Thin brushed-aluminum horizontal trim line aligned flush atop the curved rear feature wall (-Z)
  const backdropTrimGeo = new THREE.TorusGeometry(0.0975, 0.00028, 6, 48, Math.PI * 0.56);
  backdropTrimGeo.rotateX(Math.PI * 0.5);
  const backdropTrim = new THREE.Mesh(backdropTrimGeo, brushedMetalMat);
  backdropTrim.rotation.y = Math.PI * 0.78;
  backdropTrim.position.y = 0.022;
  rootGroup.add(backdropTrim);
  enclosureMeshes.push(backdropTrim);

  // -------------------------------------------------------------------------
  // 5. Balanced Studio Softbox Point Accent + Unlock & Upgrade Interactive VFX
  // -------------------------------------------------------------------------
  // Soft, high-altitude ambient bounce (low intensity so zero bright white oval appears on the floor)
  const overheadSoftboxLight = new THREE.PointLight(0xeef5ff, 0.14, 0.18, 1.5);
  overheadSoftboxLight.position.set(0.0, 0.048, 0.006);
  rootGroup.add(overheadSoftboxLight);

  // Unlock Ceremony Overhead Spotlight Flash
  const unlockSpotlightFlash = new THREE.PointLight(0xfff4d8, 0.0, 0.15, 1.4);
  unlockSpotlightFlash.position.set(0.0, 0.032, 0.004);
  rootGroup.add(unlockSpotlightFlash);

  // Upgrade Sweep VFX: floor beam + holographic scan ring + point light
  const sweepFloorMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sweepFloorMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.0022), sweepFloorMat);
  sweepFloorMesh.rotation.x = -Math.PI * 0.5;
  sweepFloorMesh.position.set(0.0, 0.00122, 0.0);
  sweepFloorMesh.visible = false;
  rootGroup.add(sweepFloorMesh);

  const holoScanMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const holoScanMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.0085), holoScanMat);
  holoScanMesh.position.set(0.0, 0.0052, 0.0);
  holoScanMesh.visible = false;
  rootGroup.add(holoScanMesh);

  const upgradeSweepLight = new THREE.PointLight(0x38bdf8, 0.0, 0.08, 1.4);
  upgradeSweepLight.position.set(0.0, 0.0088, 0.0);
  rootGroup.add(upgradeSweepLight);

  // Pre-allocated Metallic Upgrade / Unlock Sparks Pool (zero runtime allocation)
  const SPARK_POOL_SIZE = 72;
  const sparkPosArr = new Float32Array(SPARK_POOL_SIZE * 3);
  const sparkColArr = new Float32Array(SPARK_POOL_SIZE * 3);
  const sparkLife = new Float32Array(SPARK_POOL_SIZE);
  const sparkMaxLife = new Float32Array(SPARK_POOL_SIZE);
  const sparkVel = [];
  for (let i = 0; i < SPARK_POOL_SIZE; i++) {
    sparkPosArr[i * 3 + 1] = -10.0;
    sparkVel.push(new THREE.Vector3());
  }

  const showroomSparkGeo = new THREE.BufferGeometry();
  showroomSparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPosArr, 3));
  showroomSparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColArr, 3));
  const showroomSparkMat = new THREE.PointsMaterial({
    size: 0.0012,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const showroomSparkPoints = new THREE.Points(showroomSparkGeo, showroomSparkMat);
  showroomSparkPoints.visible = false;
  showroomSparkPoints.frustumCulled = false;
  rootGroup.add(showroomSparkPoints);

  let hasActiveShowroomSparks = false;
  let sweepActiveTimer = 0.0;
  let sweepGoldFocus = false;
  const SWEEP_DURATION = 0.72;
  let unlockCeremonyTimer = 0.0;
  const UNLOCK_CEREMONY_DURATION = 1.45;
  let prevElapsedTime = 0.0;

  function spawnShowroomSparks(originPt, isGold = false, count = 42) {
    const ox = originPt?.x ?? 0.0;
    const oy = originPt?.y ?? 0.0034;
    const oz = originPt?.z ?? 0.0;
    const spawnN = Math.min(SPARK_POOL_SIZE, count);
    for (let i = 0; i < spawnN; i++) {
      const ang = Math.random() * Math.PI * 2.0;
      const spd = 0.012 + Math.random() * 0.032;
      sparkPosArr[i * 3 + 0] = ox + (Math.random() - 0.5) * 0.0022;
      sparkPosArr[i * 3 + 1] = oy + Math.random() * 0.0018;
      sparkPosArr[i * 3 + 2] = oz + (Math.random() - 0.5) * 0.0022;
      sparkVel[i].set(
        Math.cos(ang) * spd,
        0.015 + Math.random() * 0.028,
        Math.sin(ang) * spd
      );
      const maxL = 0.36 + Math.random() * 0.36;
      sparkLife[i] = maxL;
      sparkMaxLife[i] = maxL;
      if (isGold) {
        sparkColArr[i * 3 + 0] = 1.0;
        sparkColArr[i * 3 + 1] = 0.78 + Math.random() * 0.18;
        sparkColArr[i * 3 + 2] = 0.25;
      } else {
        sparkColArr[i * 3 + 0] = 0.42;
        sparkColArr[i * 3 + 1] = 0.86;
        sparkColArr[i * 3 + 2] = 1.0;
      }
    }
    showroomSparkGeo.attributes.position.needsUpdate = true;
    showroomSparkGeo.attributes.color.needsUpdate = true;
    showroomSparkPoints.visible = true;
    hasActiveShowroomSparks = true;
  }

  function triggerUpgradeSweep(isMaxUpgraded = false, sparkLocalPos = null) {
    sweepActiveTimer = SWEEP_DURATION;
    sweepGoldFocus = Boolean(isMaxUpgraded);
    sweepFloorMesh.visible = true;
    holoScanMesh.visible = true;
    spawnShowroomSparks(sparkLocalPos, sweepGoldFocus, isMaxUpgraded ? 64 : 40);
  }

  function triggerUnlockCeremony() {
    unlockCeremonyTimer = UNLOCK_CEREMONY_DURATION;
    sweepActiveTimer = SWEEP_DURATION;
    sweepGoldFocus = true;
    sweepFloorMesh.visible = true;
    holoScanMesh.visible = true;
    spawnShowroomSparks(new THREE.Vector3(0.0, 0.0042, 0.0), true, SPARK_POOL_SIZE);
  }

  function update(elapsedTime) {
    const dt = Math.min(0.05, Math.max(0.001, elapsedTime - prevElapsedTime));
    prevElapsedTime = elapsedTime;

    let overheadIntensity = 0.22;

    if (unlockCeremonyTimer > 0) {
      unlockCeremonyTimer = Math.max(0.0, unlockCeremonyTimer - dt);
      const t = 1.0 - unlockCeremonyTimer / UNLOCK_CEREMONY_DURATION;
      const spotFlashEnv =
        t < 0.14
          ? t / 0.14
          : Math.pow(Math.max(0, 1.0 - (t - 0.14) / 0.86), 1.65);
      unlockSpotlightFlash.intensity = spotFlashEnv * 1.45;
      overheadIntensity = 0.22 + spotFlashEnv * 0.55;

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
      sweepFloorMat.opacity = env * (sweepGoldFocus ? 0.88 : 0.72);
      sweepFloorMat.color.setHex(sweepColorHex);

      holoScanMesh.position.set(0.0, 0.0052, sweepZ * 0.72);
      holoScanMat.opacity = env * (sweepGoldFocus ? 0.78 : 0.65);
      holoScanMat.color.setHex(sweepColorHex);

      upgradeSweepLight.position.set(sweepX, 0.0088, sweepZ);
      upgradeSweepLight.color.setHex(sweepColorHex);
      upgradeSweepLight.intensity = env * (sweepGoldFocus ? 1.1 : 0.85);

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

  let isWorkshopBackdrop = false;
  function setWorkshopBackdropMode(isWorkshop) {
    const next = Boolean(isWorkshop);
    if (isWorkshopBackdrop === next) return;
    isWorkshopBackdrop = next;
    for (let i = 0; i < enclosureMeshes.length; i++) {
      enclosureMeshes[i].visible = !next;
    }
  }

  return {
    rootGroup,
    overheadSoftboxLight,
    setWorkshopBackdropMode,
    update,
    triggerUpgradeSweep,
    triggerUnlockCeremony,
  };
}
