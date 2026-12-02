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
    // 1. Deep dark obsidian-charcoal concrete slab (#080a0f center fading into #030407)
    const baseGrad = ctx.createRadialGradient(s * 0.50, s * 0.52, 16, s * 0.50, s * 0.52, s * 0.50);
    baseGrad.addColorStop(0.0, '#0a0d13');
    baseGrad.addColorStop(0.40, '#06080c');
    baseGrad.addColorStop(0.75, '#040508');
    baseGrad.addColorStop(1.0, '#020306');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, s, s);

    // Base roughness map (matte concrete #909090 punctuated by dark wet puddle patches #181818)
    rCtx.fillStyle = '#8a8a8a';
    rCtx.fillRect(0, 0, s, s);

    // 2. Organic concrete trowel mottling, weathered asphalt aggregate & damp puddle patches
    for (let i = 0; i < 720; i++) {
      const px = Math.random() * s;
      const py = Math.random() * s;
      const rx = 10 + Math.random() * 68;
      const ry = 6 + Math.random() * 38;
      const isDarkWetPuddle = Math.random() > 0.44;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((Math.random() - 0.5) * 0.85);
      ctx.scale(1.0, ry / rx);
      const pGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
      if (isDarkWetPuddle) {
        pGrad.addColorStop(0, 'rgba(1, 2, 4, 0.56)');
        pGrad.addColorStop(0.65, 'rgba(2, 3, 6, 0.25)');
        pGrad.addColorStop(1, 'rgba(2, 3, 6, 0.0)');
      } else {
        pGrad.addColorStop(0, 'rgba(34, 42, 54, 0.24)');
        pGrad.addColorStop(0.6, 'rgba(22, 28, 38, 0.10)');
        pGrad.addColorStop(1, 'rgba(22, 28, 38, 0.0)');
      }
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Corresponding mirror-wet puddle vs rough dry concrete in roughness map
      rCtx.save();
      rCtx.translate(px, py);
      rCtx.rotate((Math.random() - 0.5) * 0.85);
      rCtx.scale(1.0, ry / rx);
      const rGrad = rCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
      const rVal = isDarkWetPuddle ? 16 : 165;
      rGrad.addColorStop(0, `rgba(${rVal}, ${rVal}, ${rVal}, 0.65)`);
      rGrad.addColorStop(1, `rgba(${rVal}, ${rVal}, ${rVal}, 0.0)`);
      rCtx.fillStyle = rGrad;
      rCtx.beginPath();
      rCtx.arc(0, 0, rx, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();
    }

    // 3. Subtle hairline concrete expansion seams & surface cracks for authentic gritty scale
    ctx.strokeStyle = 'rgba(2, 3, 5, 0.55)';
    ctx.lineWidth = 1.4;
    for (let c = 0; c < 18; c++) {
      let cx = Math.random() * s;
      let cy = Math.random() * s;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let seg = 0; seg < 6; seg++) {
        cx += (Math.random() - 0.5) * 55;
        cy += (Math.random() - 0.5) * 35;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // 4. High-density coarse concrete/asphalt aggregate grain (visible in both color and bump map!)
    for (let i = 0; i < 24000; i++) {
      const gx = Math.random() * s;
      const gy = Math.random() * s;
      const gw = 1.0 + Math.random() * 2.6;
      const gh = 0.9 + Math.random() * 1.8;
      const isBrightGrit = Math.random() > 0.54;
      const alpha = 0.045 + Math.random() * 0.095;
      ctx.fillStyle = isBrightGrit
        ? `rgba(148, 163, 184, ${alpha * 0.85})`
        : `rgba(1, 2, 4, ${alpha * 1.85})`;
      ctx.fillRect(gx, gy, gw, gh);

      rCtx.fillStyle = isBrightGrit
        ? `rgba(195, 195, 195, ${alpha * 1.35})`
        : `rgba(24, 24, 24, ${alpha * 1.35})`;
      rCtx.fillRect(gx, gy, gw, gh);
    }

    // 5. Realistic Diffused Wet-Puddle Neon Sheen (broken up by concrete grain, NO harsh laser streaks!)
    ctx.save();
    ctx.translate(s * 0.36, s * 0.45);
    ctx.scale(0.75, 1.35);
    const redPool = ctx.createRadialGradient(0, 0, 6, 0, 0, 145);
    redPool.addColorStop(0.0, 'rgba(235, 22, 42, 0.24)');
    redPool.addColorStop(0.45, 'rgba(190, 16, 34, 0.09)');
    redPool.addColorStop(1.0, 'rgba(190, 16, 34, 0.0)');
    ctx.fillStyle = redPool;
    ctx.beginPath();
    ctx.arc(0, 0, 145, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(s * 0.68, s * 0.46);
    ctx.scale(0.75, 1.35);
    const cyanPool = ctx.createRadialGradient(0, 0, 6, 0, 0, 150);
    cyanPool.addColorStop(0.0, 'rgba(0, 228, 245, 0.24)');
    cyanPool.addColorStop(0.45, 'rgba(14, 165, 233, 0.09)');
    cyanPool.addColorStop(1.0, 'rgba(14, 165, 233, 0.0)');
    ctx.fillStyle = cyanPool;
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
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
 * Generates a tight vertical linear neon glow texture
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
    hGrad.addColorStop(0.26, `rgba(${outerRgb}, 0.18)`);
    hGrad.addColorStop(0.44, `rgba(${outerRgb}, 0.58)`);
    hGrad.addColorStop(0.50, coreHex);
    hGrad.addColorStop(0.56, `rgba(${outerRgb}, 0.58)`);
    hGrad.addColorStop(0.74, `rgba(${outerRgb}, 0.18)`);
    hGrad.addColorStop(1.0, `rgba(${outerRgb}, 0.0)`);
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, w, h);

    // Fade top and bottom ends softly
    ctx.globalCompositeOperation = 'destination-in';
    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
    vGrad.addColorStop(0.10, 'rgba(0, 0, 0, 1.0)');
    vGrad.addColorStop(0.90, 'rgba(0, 0, 0, 1.0)');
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
 *  - Deep pitch-black (#030509) studio backdrop & fog
 *  - Dark gritty wet concrete studio floor with realistic rough/wet puddle contrast
 *  - Two slim vertical glowing neon light bars positioned cleanly in the background
 *    so they frame the car on the left (Crimson Red) and right (Electric Cyan) matching the reference
 */
export function buildPitLaneGarage(scene, centerPos = new THREE.Vector3(0.0, 0.088, 0.22)) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'PitLaneGarageShowroomGroup';
  rootGroup.position.copy(centerPos);
  scene.add(rootGroup);

  const { colorTex, roughTex } = createDarkWetConcreteFloorTextures();
  const redHaloTex = createNeonGlowHaloTexture('rgba(255, 228, 232, 0.95)', '255, 24, 44');
  const cyanHaloTex = createNeonGlowHaloTexture('rgba(228, 254, 255, 0.95)', '0, 242, 254');

  // ---------------------------------------------------------------------------
  // 1. DARK GRITTY WET STUDIO CONCRETE FLOOR (Flush at y = 0.0)
  // ---------------------------------------------------------------------------
  const floorGeo = new THREE.PlaneGeometry(0.18, 0.18);
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: colorTex,
    roughnessMap: roughTex,
    bumpMap: roughTex,
    bumpScale: 0.00042,
    color: 0x586270,
    roughness: 0.44,
    metalness: 0.16,
    clearcoat: 0.34,
    clearcoatRoughness: 0.28,
    reflectivity: 0.68,
    envMapIntensity: 0.14,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0.0, 0.0, 0.0);
  floorMesh.receiveShadow = true;
  rootGroup.add(floorMesh);

  // Outer pitch-black floor skirt so horizon blends seamlessly into #030509 fog
  const outerSkirtMat = new THREE.MeshBasicMaterial({ color: 0x030509 });
  const outerSkirt = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.65), outerSkirtMat);
  outerSkirt.rotation.x = -Math.PI / 2;
  outerSkirt.position.set(0.0, -0.0001, 0.0);
  rootGroup.add(outerSkirt);

  // ---------------------------------------------------------------------------
  // 2. PITCH-BLACK (#030509) CURVED STUDIO CYCLORAMA BACKDROP
  // ---------------------------------------------------------------------------
  const cycWallMat = new THREE.MeshBasicMaterial({
    color: 0x030509,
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
  // ---------------------------------------------------------------------------
  const barHeight = 0.0110;
  const barCoreGeo = new THREE.CylinderGeometry(0.00017, 0.00017, barHeight, 20);
  const barShellGeo = new THREE.CylinderGeometry(0.00038, 0.00038, barHeight * 1.02, 20);
  const barHaloGeo = new THREE.PlaneGeometry(0.0046, barHeight * 1.18);

  // Left Vertical Crimson-Red Neon Bar (visible to the left of the car's front nose)
  const redCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffe4e8,
    toneMapped: false,
  });
  const redShellMat = new THREE.MeshBasicMaterial({
    color: 0xff182c,
    transparent: true,
    opacity: 0.88,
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

  const leftBarPos = new THREE.Vector3(-0.0096, barHeight * 0.5 + 0.0010, -0.0215);
  const leftBarCore = new THREE.Mesh(barCoreGeo, redCoreMat);
  leftBarCore.position.copy(leftBarPos);
  rootGroup.add(leftBarCore);

  const leftBarShell = new THREE.Mesh(barShellGeo, redShellMat);
  leftBarShell.position.copy(leftBarPos);
  rootGroup.add(leftBarShell);

  const leftBarHalo = new THREE.Mesh(barHaloGeo, redHaloMat);
  leftBarHalo.position.set(leftBarPos.x, leftBarPos.y, leftBarPos.z - 0.0003);
  rootGroup.add(leftBarHalo);

  // Right Vertical Electric-Cyan Neon Bar (framed behind the rear-right spoiler/fender of the car)
  const cyanCoreMat = new THREE.MeshBasicMaterial({
    color: 0xeaffff,
    toneMapped: false,
  });
  const cyanShellMat = new THREE.MeshBasicMaterial({
    color: 0x00f2fe,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const cyanHaloMat = new THREE.MeshBasicMaterial({
    map: cyanHaloTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const rightBarPos = new THREE.Vector3(0.0158, barHeight * 0.5 + 0.0010, -0.0210);
  const rightBarCore = new THREE.Mesh(barCoreGeo, cyanCoreMat);
  rightBarCore.position.copy(rightBarPos);
  rootGroup.add(rightBarCore);

  const rightBarShell = new THREE.Mesh(barShellGeo, cyanShellMat);
  rightBarShell.position.copy(rightBarPos);
  rootGroup.add(rightBarShell);

  const rightBarHalo = new THREE.Mesh(barHaloGeo, cyanHaloMat);
  rightBarHalo.position.set(rightBarPos.x, rightBarPos.y, rightBarPos.z - 0.0003);
  rootGroup.add(rightBarHalo);

  // ---------------------------------------------------------------------------
  // 4. RIM POINT LIGHTS & FOCUSED OVERHEAD SOFTBOX
  //    Real point lights reflect naturally off the wet/rough concrete roughnessMap
  //    instead of artificial flat floor planes!
  // ---------------------------------------------------------------------------
  const leftRedNeonLight = new THREE.PointLight(0xff1a2b, 0.42, 0.064, 1.55);
  leftRedNeonLight.position.set(-0.0102, 0.0055, -0.0150);
  rootGroup.add(leftRedNeonLight);

  const rightCyanNeonLight = new THREE.PointLight(0x00f2fe, 0.44, 0.066, 1.55);
  rightCyanNeonLight.position.set(0.0160, 0.0055, -0.0145);
  rootGroup.add(rightCyanNeonLight);

  const overheadSoftboxLight = new THREE.PointLight(0xf1f5f9, 0.16, 0.14, 1.5);
  overheadSoftboxLight.position.set(0.001, 0.026, 0.008);
  rootGroup.add(overheadSoftboxLight);

  // ---------------------------------------------------------------------------
  // 5. CYAN / GOLD UPGRADE PURCHASE LIGHT SWEEP (Sweeps across car & floor in 0.85s)
  // ---------------------------------------------------------------------------
  const sweepCanvas = document.createElement('canvas');
  sweepCanvas.width = 256;
  sweepCanvas.height = 64;
  const sCtx = sweepCanvas.getContext('2d');
  if (sCtx) {
    const sGrad = sCtx.createLinearGradient(0, 0, 0, 64);
    sGrad.addColorStop(0.0, 'rgba(0, 242, 254, 0.0)');
    sGrad.addColorStop(0.28, 'rgba(0, 242, 254, 0.72)');
    sGrad.addColorStop(0.50, 'rgba(255, 214, 72, 0.96)');
    sGrad.addColorStop(0.72, 'rgba(0, 242, 254, 0.72)');
    sGrad.addColorStop(1.0, 'rgba(0, 242, 254, 0.0)');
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
  sweepFloorMesh.position.set(0.0, 0.00018, 0.022);
  sweepFloorMesh.visible = false;
  rootGroup.add(sweepFloorMesh);

  const upgradeSweepLight = new THREE.PointLight(0x00f2fe, 0.0, 0.055, 1.45);
  upgradeSweepLight.position.set(0.0, 0.0095, 0.022);
  rootGroup.add(upgradeSweepLight);

  let sweepActiveTimer = 0.0;
  const SWEEP_DURATION = 0.85;
  let sweepGoldFocus = false;
  let prevElapsedTime = 0.0;

  function triggerUpgradeSweep(isMaxUpgraded = false) {
    sweepActiveTimer = SWEEP_DURATION;
    sweepGoldFocus = Boolean(isMaxUpgraded);
    sweepFloorMesh.visible = true;
  }

  function update(elapsedTime) {
    const dt = Math.min(0.05, Math.max(0.001, elapsedTime - prevElapsedTime));
    prevElapsedTime = elapsedTime;

    const redPulse = 0.96 + 0.04 * Math.sin(elapsedTime * 1.6);
    const cyanPulse = 0.96 + 0.04 * Math.cos(elapsedTime * 1.5);
    redHaloMat.opacity = 0.70 * redPulse;
    cyanHaloMat.opacity = 0.70 * cyanPulse;

    if (sweepActiveTimer > 0) {
      sweepActiveTimer = Math.max(0.0, sweepActiveTimer - dt);
      const progress = 1.0 - sweepActiveTimer / SWEEP_DURATION; // 0 -> 1
      const env = Math.sin(progress * Math.PI);
      const sweepZ = THREE.MathUtils.lerp(0.024, -0.024, progress);
      const sweepX = THREE.MathUtils.lerp(-0.014, 0.014, progress);

      sweepFloorMesh.position.set(sweepX * 0.45, 0.00018, sweepZ);
      sweepFloorMat.opacity = env * (sweepGoldFocus ? 0.95 : 0.82);
      sweepFloorMat.color.setHex(
        sweepGoldFocus || progress > 0.45 ? 0xffd54a : 0x00f2fe
      );

      upgradeSweepLight.position.set(sweepX, 0.0088, sweepZ);
      upgradeSweepLight.color.setHex(
        sweepGoldFocus || progress > 0.48 ? 0xffc838 : 0x00f2fe
      );
      upgradeSweepLight.intensity = env * (sweepGoldFocus ? 1.55 : 1.25);

      if (sweepActiveTimer <= 0.0) {
        sweepFloorMesh.visible = false;
        sweepFloorMat.opacity = 0.0;
        upgradeSweepLight.intensity = 0.0;
      }
    }
  }

  return {
    rootGroup,
    update,
    triggerUpgradeSweep,
  };
}
