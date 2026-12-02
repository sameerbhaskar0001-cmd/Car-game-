import * as THREE from 'three';

/**
 * Generates a realistic high-resolution dark textured studio concrete floor texture
 * with subtle trowel grain, damp micro-puddle specular variation, and balanced crimson-left /
 * cyan-right floor reflections matching the moody dark showroom look of the reference image.
 */
function createDarkWetConcreteFloorTextures() {
  const s = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = s;
  colorCanvas.height = s;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = s;
  roughCanvas.height = s;
  const rCtx = roughCanvas.getContext('2d');

  if (ctx && rCtx) {
    // 1. Deep dark obsidian-charcoal concrete slab (#11151d center fading smoothly into #04060b)
    const baseGrad = ctx.createRadialGradient(s * 0.52, s * 0.52, 24, s * 0.52, s * 0.52, s * 0.50);
    baseGrad.addColorStop(0.0, '#131822');
    baseGrad.addColorStop(0.35, '#0c1017');
    baseGrad.addColorStop(0.70, '#06080e');
    baseGrad.addColorStop(1.0, '#04060b');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, s, s);

    // Base roughness map (textured satin concrete with damp specular patches)
    rCtx.fillStyle = '#686868';
    rCtx.fillRect(0, 0, s, s);

    // 2. Organic concrete trowel mottling & damp puddle patches
    for (let i = 0; i < 480; i++) {
      const px = Math.random() * s;
      const py = Math.random() * s;
      const rx = 12 + Math.random() * 64;
      const ry = 7 + Math.random() * 38;
      const isDarkPatch = Math.random() > 0.42;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((Math.random() - 0.5) * 0.7);
      ctx.scale(1.0, ry / rx);
      const pGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
      if (isDarkPatch) {
        pGrad.addColorStop(0, 'rgba(3, 5, 9, 0.30)');
        pGrad.addColorStop(1, 'rgba(3, 5, 9, 0.0)');
      } else {
        pGrad.addColorStop(0, 'rgba(32, 40, 54, 0.14)');
        pGrad.addColorStop(1, 'rgba(32, 40, 54, 0.0)');
      }
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Corresponding wet puddle gloss variation in roughness map
      rCtx.save();
      rCtx.translate(px, py);
      rCtx.scale(1.0, ry / rx);
      const rGrad = rCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
      const rVal = isDarkPatch ? 32 : 124;
      rGrad.addColorStop(0, `rgba(${rVal}, ${rVal}, ${rVal}, 0.38)`);
      rGrad.addColorStop(1, `rgba(${rVal}, ${rVal}, ${rVal}, 0.0)`);
      rCtx.fillStyle = rGrad;
      rCtx.beginPath();
      rCtx.arc(0, 0, rx, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();
    }

    // 3. Crisp dark asphalt/concrete aggregate grit & micro-texture
    for (let i = 0; i < 8500; i++) {
      const gx = Math.random() * s;
      const gy = Math.random() * s;
      const gw = 1 + Math.random() * 2.4;
      const alpha = 0.035 + Math.random() * 0.065;
      ctx.fillStyle =
        Math.random() > 0.48
          ? `rgba(148, 163, 184, ${alpha * 0.75})`
          : `rgba(2, 3, 6, ${alpha * 1.5})`;
      ctx.fillRect(gx, gy, gw, 1.2);
    }

    // 4. Subtle Crimson-Red Left & Electric-Cyan Right Floor Reflection Pools
    ctx.save();
    ctx.translate(s * 0.32, s * 0.44);
    ctx.scale(0.62, 1.40);
    const redPool = ctx.createRadialGradient(0, 0, 6, 0, 0, 155);
    redPool.addColorStop(0.0, 'rgba(255, 28, 48, 0.28)');
    redPool.addColorStop(0.45, 'rgba(220, 20, 40, 0.11)');
    redPool.addColorStop(1.0, 'rgba(220, 20, 40, 0.0)');
    ctx.fillStyle = redPool;
    ctx.beginPath();
    ctx.arc(0, 0, 155, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(s * 0.72, s * 0.46);
    ctx.scale(0.62, 1.40);
    const cyanPool = ctx.createRadialGradient(0, 0, 6, 0, 0, 165);
    cyanPool.addColorStop(0.0, 'rgba(0, 242, 254, 0.30)');
    cyanPool.addColorStop(0.45, 'rgba(14, 165, 233, 0.12)');
    cyanPool.addColorStop(1.0, 'rgba(14, 165, 233, 0.0)');
    ctx.fillStyle = cyanPool;
    ctx.beginPath();
    ctx.arc(0, 0, 165, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = 8;

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.anisotropy = 8;

  return { colorTex, roughTex };
}

/**
 * Generates a tight vertical linear neon glow texture (no fat horizontal oval blob!)
 * for the left Crimson Red and right Electric Cyan background light tubes.
 */
function createNeonGlowHaloTexture(coreHex, outerRgb) {
  const w = 128;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const hGrad = ctx.createLinearGradient(0, 0, w, 0);
    hGrad.addColorStop(0.0, `rgba(${outerRgb}, 0.0)`);
    hGrad.addColorStop(0.28, `rgba(${outerRgb}, 0.16)`);
    hGrad.addColorStop(0.45, `rgba(${outerRgb}, 0.55)`);
    hGrad.addColorStop(0.50, coreHex);
    hGrad.addColorStop(0.55, `rgba(${outerRgb}, 0.55)`);
    hGrad.addColorStop(0.72, `rgba(${outerRgb}, 0.16)`);
    hGrad.addColorStop(1.0, `rgba(${outerRgb}, 0.0)`);
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, w, h);

    // Fade top and bottom ends softly
    ctx.globalCompositeOperation = 'destination-in';
    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
    vGrad.addColorStop(0.12, 'rgba(0, 0, 0, 1.0)');
    vGrad.addColorStop(0.88, 'rgba(0, 0, 0, 1.0)');
    vGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the Moody Dark Red/Cyan Neon Showroom:
 *  - Deep pitch-black (#04060B) studio backdrop & fog
 *  - Dark textured studio floor with subtle wet reflections
 *  - Two slim vertical glowing neon light bars positioned cleanly further back in the background
 *    so they frame the car on the left (Crimson Red) and right (Electric Cyan) without crowding it
 */
export function buildPitLaneGarage(scene, centerPos = new THREE.Vector3(0.0, 0.088, 0.22)) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'PitLaneGarageShowroomGroup';
  rootGroup.position.copy(centerPos);
  scene.add(rootGroup);

  const { colorTex, roughTex } = createDarkWetConcreteFloorTextures();
  const redHaloTex = createNeonGlowHaloTexture('rgba(255, 220, 225, 0.90)', '255, 24, 44');
  const cyanHaloTex = createNeonGlowHaloTexture('rgba(224, 252, 255, 0.90)', '0, 242, 254');

  // ---------------------------------------------------------------------------
  // 1. DARK TEXTURED / SUBTLY REFLECTIVE STUDIO CONCRETE FLOOR (Flush at y = 0.0)
  // ---------------------------------------------------------------------------
  const floorGeo = new THREE.PlaneGeometry(0.18, 0.18);
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: colorTex,
    roughnessMap: roughTex,
    bumpMap: roughTex,
    bumpScale: 0.00015,
    color: 0xa8b4c4,
    roughness: 0.36,
    metalness: 0.18,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
    reflectivity: 0.76,
    envMapIntensity: 0.46,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0.0, 0.0, 0.0);
  floorMesh.receiveShadow = true;
  rootGroup.add(floorMesh);

  // Outer pitch-black floor skirt so horizon blends seamlessly into #04060B fog
  const outerSkirtMat = new THREE.MeshBasicMaterial({ color: 0x04060b });
  const outerSkirt = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.65), outerSkirtMat);
  outerSkirt.rotation.x = -Math.PI / 2;
  outerSkirt.position.set(0.0, -0.0001, 0.0);
  rootGroup.add(outerSkirt);

  // ---------------------------------------------------------------------------
  // 2. PITCH-BLACK (#04060B) CURVED STUDIO CYCLORAMA BACKDROP
  // ---------------------------------------------------------------------------
  const cycWallMat = new THREE.MeshBasicMaterial({
    color: 0x04060b,
    side: THREE.DoubleSide,
  });
  const cycWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.070, 48, 1, true, Math.PI * 0.5, Math.PI),
    cycWallMat
  );
  cycWall.position.set(0.0, 0.028, 0.0);
  rootGroup.add(cycWall);

  // ---------------------------------------------------------------------------
  // 3. TWO SLIM VERTICAL NEON LIGHT BARS IN THE BACKGROUND FRAMING THE CAR
  //    Positioned further back (z = -0.022) and cleanly spaced so they frame the car
  // ---------------------------------------------------------------------------
  const barHeight = 0.0108;
  const barCoreGeo = new THREE.CylinderGeometry(0.00016, 0.00016, barHeight, 20);
  const barShellGeo = new THREE.CylinderGeometry(0.00036, 0.00036, barHeight * 1.01, 20);
  const barHaloGeo = new THREE.PlaneGeometry(0.0046, barHeight * 1.18);
  const floorStreakGeo = new THREE.PlaneGeometry(0.0068, 0.032);

  // Left Vertical Crimson-Red Neon Bar (framed behind the front-right bumper of the car)
  const redCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffd8de,
    toneMapped: false,
  });
  const redShellMat = new THREE.MeshBasicMaterial({
    color: 0xff1a2b,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const redHaloMat = new THREE.MeshBasicMaterial({
    map: redHaloTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const leftBarPos = new THREE.Vector3(-0.0126, barHeight * 0.5 + 0.0012, -0.0225);
  const leftBarCore = new THREE.Mesh(barCoreGeo, redCoreMat);
  leftBarCore.position.copy(leftBarPos);
  rootGroup.add(leftBarCore);

  const leftBarShell = new THREE.Mesh(barShellGeo, redShellMat);
  leftBarShell.position.copy(leftBarPos);
  rootGroup.add(leftBarShell);

  const leftBarHalo = new THREE.Mesh(barHaloGeo, redHaloMat);
  leftBarHalo.position.set(leftBarPos.x, leftBarPos.y, leftBarPos.z - 0.0003);
  rootGroup.add(leftBarHalo);

  // Left Crimson Subtle Wet-Floor Reflection Streak
  const leftFloorStreakMat = new THREE.MeshBasicMaterial({
    map: redHaloTex,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const leftFloorStreak = new THREE.Mesh(floorStreakGeo, leftFloorStreakMat);
  leftFloorStreak.rotation.x = -Math.PI / 2;
  leftFloorStreak.position.set(leftBarPos.x, 0.00004, leftBarPos.z + 0.0155);
  rootGroup.add(leftFloorStreak);

  // Right Vertical Electric-Cyan Neon Bar (framed behind the rear-left fender of the car)
  const cyanCoreMat = new THREE.MeshBasicMaterial({
    color: 0xe6fcff,
    toneMapped: false,
  });
  const cyanShellMat = new THREE.MeshBasicMaterial({
    color: 0x00f2fe,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const cyanHaloMat = new THREE.MeshBasicMaterial({
    map: cyanHaloTex,
    transparent: true,
    opacity: 0.74,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const rightBarPos = new THREE.Vector3(0.0172, barHeight * 0.5 + 0.0012, -0.0215);
  const rightBarCore = new THREE.Mesh(barCoreGeo, cyanCoreMat);
  rightBarCore.position.copy(rightBarPos);
  rootGroup.add(rightBarCore);

  const rightBarShell = new THREE.Mesh(barShellGeo, cyanShellMat);
  rightBarShell.position.copy(rightBarPos);
  rootGroup.add(rightBarShell);

  const rightBarHalo = new THREE.Mesh(barHaloGeo, cyanHaloMat);
  rightBarHalo.position.set(rightBarPos.x, rightBarPos.y, rightBarPos.z - 0.0003);
  rootGroup.add(rightBarHalo);

  // Right Electric-Cyan Subtle Wet-Floor Reflection Streak
  const rightFloorStreakMat = new THREE.MeshBasicMaterial({
    map: cyanHaloTex,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const rightFloorStreak = new THREE.Mesh(floorStreakGeo, rightFloorStreakMat);
  rightFloorStreak.rotation.x = -Math.PI / 2;
  rightFloorStreak.position.set(rightBarPos.x, 0.00004, rightBarPos.z + 0.0155);
  rootGroup.add(rightFloorStreak);

  // ---------------------------------------------------------------------------
  // 4. SUBTLE RIM POINT LIGHTS & FOCUSED OVERHEAD SOFTBOX
  // ---------------------------------------------------------------------------
  const leftRedNeonLight = new THREE.PointLight(0xff1a2b, 0.36, 0.062, 1.5);
  leftRedNeonLight.position.set(-0.0135, 0.0068, -0.0155);
  rootGroup.add(leftRedNeonLight);

  const rightCyanNeonLight = new THREE.PointLight(0x00f2fe, 0.38, 0.064, 1.5);
  rightCyanNeonLight.position.set(0.0175, 0.0068, -0.0145);
  rootGroup.add(rightCyanNeonLight);

  const overheadSoftboxLight = new THREE.PointLight(0xf1f5f9, 0.28, 0.14, 1.4);
  overheadSoftboxLight.position.set(0.001, 0.026, 0.008);
  rootGroup.add(overheadSoftboxLight);

  function update(elapsedTime) {
    const redPulse = 0.96 + 0.04 * Math.sin(elapsedTime * 1.6);
    const cyanPulse = 0.96 + 0.04 * Math.cos(elapsedTime * 1.5);
    redHaloMat.opacity = 0.70 * redPulse;
    cyanHaloMat.opacity = 0.72 * cyanPulse;
    leftFloorStreakMat.opacity = 0.36 * redPulse;
    rightFloorStreakMat.opacity = 0.40 * cyanPulse;
  }

  return {
    rootGroup,
    update,
  };
}
