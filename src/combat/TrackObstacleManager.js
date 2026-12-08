import * as THREE from 'three';

/**
 * Race Master Style Dynamic Track Obstacles & Reflex Challenges Manager (Step 2)
 *
 * Five Distinct Dynamic Road Obstacles across all 11 continuous 22.0m asphalt tracks:
 *   1. Sliding Steel Roadblock Barriers (yellow-and-black hazard stripes, >= 7.5m guaranteed gap)
 *   2. Overhead Swinging Wrecking Balls (industrial steel gantry + sweeping wrecking ball)
 *   3. Spinning Sweeper Arms (central illuminated bollard + rotating horizontal hazard bar)
 *   4. Moving Civilian Traffic (Sedans & Heavy Box Trucks cruising at 65–85 KMH with glowing red taillights)
 *   5. Explosive Red Fuel Barrels (fiery explosion on hit; shoving a rival triggers BARREL TAKEDOWN!)
 *
 * Engineering guarantees:
 *   - Strictly right-handed basis matrices (`det === +1.0`: +X = left, +Y = up, +Z = forward)
 *   - Outward triangle winding (standard Three.js primitives, FrontSide, zero negative scale)
 *   - Rhythmic spacing every 150m–210m along the spline, keeping first 160m after startGrid
 *     and final 120m before finish completely clear (plus >= 48m buffer from stunt ramps)
 *   - Proximity culling (`260m` ahead / `60m` behind player) for locked 60–120 FPS on mobile
 *   - 55m forward AI rival obstacle-avoidance query (`getAiAvoidanceLane`)
 */

const WORLD_UNITS_PER_METER = 0.003388; // 13.5m road width = 0.045738 world units
const METERS_PER_WORLD_UNIT = 1.0 / WORLD_UNITS_PER_METER;
const SPEED_KMH_TO_WU_PER_SEC = 1.0 / 864.0;
const ROAD_HALF_WIDTH_M = 6.75;

// Car collision footprint (in meters)
const CAR_HALF_W_M = 1.05;
const CAR_HALF_L_M = 2.25;

// Proximity culling bounds (in meters)
const CULL_AHEAD_M = 260.0;
const CULL_BEHIND_M = 60.0;

// Reusable scratch vectors & matrix (zero per-frame heap allocations)
const _vPos = new THREE.Vector3();
const _vTan = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vNorm = new THREE.Vector3();
const _vLeft = new THREE.Vector3();
const _vTmp = new THREE.Vector3();
const _vWorldPos = new THREE.Vector3();
const _mBasis = new THREE.Matrix4();
const _qBasis = new THREE.Quaternion();

function createHazardStripeTexture(bgHex = '#facc15', stripeHex = '#111827') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = stripeHex;
    const stripeW = 36;
    for (let x = -size; x < size * 2; x += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + stripeW, 0);
      ctx.lineTo(x + stripeW - size, size);
      ctx.lineTo(x - size, size);
      ctx.closePath();
      ctx.fill();
    }
    // Crisp top/bottom border bands
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, 14);
    ctx.fillRect(0, size - 14, size, 14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBarrelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich crimson industrial fuel barrel
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#b91c1c');
    grad.addColorStop(0.25, '#ef4444');
    grad.addColorStop(0.75, '#dc2626');
    grad.addColorStop(1.0, '#7f1d1d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Metallic corrugated barrel ribs
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(0, 58, 256, 10);
    ctx.fillRect(0, 188, 256, 10);

    // High-visibility white/yellow hazard center band
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(0, 96, 256, 64);
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 96, 256, 6);
    ctx.fillRect(0, 154, 256, 6);

    // Bold flame/warning triangles around the band
    ctx.fillStyle = '#dc2626';
    for (let cx = 32; cx < 256; cx += 64) {
      ctx.beginPath();
      ctx.moveTo(cx, 106);
      ctx.lineTo(cx + 18, 146);
      ctx.lineTo(cx - 18, 146);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(cx - 2.5, 118, 5, 14);
      ctx.fillRect(cx - 2.5, 136, 5, 5);
      ctx.fillStyle = '#dc2626';
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deterministic PRNG so every one of the 11 tracks gets varied, repeatable obstacle layouts.
 */
function createSeededRng(seedStr) {
  let h = 2166136261 >>> 0;
  const str = String(seedStr || 'track_default');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return function next() {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

/**
 * Strictly right-handed spline orientation quaternion (`det === +1.0`):
 *   +X = left (-right)
 *   +Y = normal (up)
 *   +Z = tangent (forward)
 * Since `left = up × fwd`, `det([left, up, fwd]) === +1.0` strictly.
 */
function computeRightHandedQuaternion(tangent, normal, outQuat) {
  _vNorm.copy(normal).normalize();
  _vTan.copy(tangent).normalize();
  _vLeft.crossVectors(_vNorm, _vTan);
  if (_vLeft.lengthSq() < 1e-8) {
    _vLeft.set(1, 0, 0);
  } else {
    _vLeft.normalize();
  }
  // Re-orthogonalize forward so the 3x3 basis is exact orthonormal right-handed
  _vTan.crossVectors(_vLeft, _vNorm).normalize();
  _mBasis.makeBasis(_vLeft, _vNorm, _vTan);
  outQuat.setFromRotationMatrix(_mBasis);
  return outQuat;
}

function wrapSignedArc(diff, totalLength) {
  let d = diff % totalLength;
  if (d > totalLength * 0.5) d -= totalLength;
  if (d < -totalLength * 0.5) d += totalLength;
  return d;
}

export function createTrackObstacleManager(initialSplineData, scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'DynamicTrackObstaclesRoot';
  scene.add(rootGroup);

  let samples = initialSplineData?.samples || [];
  let N = samples.length;
  let totalLength = initialSplineData?.total_length_m || 3.8371;
  let startFinishArc = initialSplineData?.startFinishArc || 0.0;
  let elapsedTime = 0.0;
  let obstacles = [];

  // -------------------------------------------------------------------------
  // Shared Procedural Textures & Materials (zero per-frame allocations)
  // -------------------------------------------------------------------------
  const hazardTex = createHazardStripeTexture('#facc15', '#111827');
  hazardTex.repeat.set(3, 1);
  const hazardBeamTex = createHazardStripeTexture('#facc15', '#111827');
  hazardBeamTex.repeat.set(6, 1);
  const barrelTex = createBarrelTexture();

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.48,
    metalness: 0.72,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.82,
    metalness: 0.12,
  });
  const hazardBarrierMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.42,
    metalness: 0.25,
  });
  const hazardBeamMat = new THREE.MeshStandardMaterial({
    map: hazardBeamTex,
    roughness: 0.42,
    metalness: 0.28,
  });
  const ironBallMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.32,
    metalness: 0.88,
  });
  const amberGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffb703,
    toneMapped: false,
  });
  const crimsonGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff1e38,
    toneMapped: false,
  });
  const headlightGlowMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    toneMapped: false,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    map: barrelTex,
    roughness: 0.36,
    metalness: 0.32,
    emissive: 0x450a0a,
    emissiveIntensity: 0.45,
  });
  const barrelRimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.4,
    metalness: 0.82,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.16,
    metalness: 0.8,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.88,
    metalness: 0.12,
  });
  const truckCargoMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.56,
    metalness: 0.18,
  });
  const sedanPaletteMats = [0xdbeafe, 0x334155, 0x1d4ed8, 0x991b1b, 0x475569, 0x0f766e].map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.34,
        metalness: 0.58,
      })
  );

  // -------------------------------------------------------------------------
  // Shared Unit Geometries (all outward CCW winding, strictly positive scale)
  // -------------------------------------------------------------------------
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const unitSphereGeo = new THREE.SphereGeometry(0.5, 16, 12);

  function samplePoint(s) {
    if (!samples || N === 0) {
      _vPos.set(0, 0, 0);
      _vTan.set(0, 0, -1);
      _vRight.set(1, 0, 0);
      _vNorm.set(0, 1, 0);
      return { pos: _vPos, tangent: _vTan, right: _vRight, normal: _vNorm, halfWidth: 0.03727 };
    }
    const wrappedS = ((s % totalLength) + totalLength) % totalLength;
    let lo = 0;
    let hi = N - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if ((samples[mid].arc_length_m || 0) <= wrappedS) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const a = samples[lo];
    const b = samples[hi];
    const sA = a.arc_length_m || 0;
    const sB = b.arc_length_m || sA + 1e-4;
    const t = THREE.MathUtils.clamp((wrappedS - sA) / Math.max(1e-6, sB - sA), 0.0, 1.0);

    _vPos.set(
      THREE.MathUtils.lerp(a.position[0], b.position[0], t),
      THREE.MathUtils.lerp(a.position[1], b.position[1], t),
      THREE.MathUtils.lerp(a.position[2], b.position[2], t)
    );
    _vTan
      .set(
        THREE.MathUtils.lerp(a.tangent[0], b.tangent[0], t),
        THREE.MathUtils.lerp(a.tangent[1], b.tangent[1], t),
        THREE.MathUtils.lerp(a.tangent[2], b.tangent[2], t)
      )
      .normalize();
    _vRight
      .set(
        THREE.MathUtils.lerp(a.right[0], b.right[0], t),
        THREE.MathUtils.lerp(a.right[1], b.right[1], t),
        THREE.MathUtils.lerp(a.right[2], b.right[2], t)
      )
      .normalize();
    _vNorm
      .set(
        THREE.MathUtils.lerp(a.normal[0], b.normal[0], t),
        THREE.MathUtils.lerp(a.normal[1], b.normal[1], t),
        THREE.MathUtils.lerp(a.normal[2], b.normal[2], t)
      )
      .normalize();

    const halfWidth = THREE.MathUtils.lerp(
      a.halfWidth || a.half_width_m || 0.02287,
      b.halfWidth || b.half_width_m || 0.02287,
      t
    );
    return { pos: _vPos, tangent: _vTan, right: _vRight, normal: _vNorm, halfWidth };
  }

  // -------------------------------------------------------------------------
  // Obstacle Mesh Factories (meters -> WORLD_UNITS_PER_METER)
  // -------------------------------------------------------------------------
  const M = WORLD_UNITS_PER_METER;

  function buildSlidingBarrierMesh(barrierWidthM) {
    const group = new THREE.Group();

    // Flush recessed floor guide rail across 13.5m sky-elevated road width
    const trackMesh = new THREE.Mesh(unitBoxGeo, darkSteelMat);
    trackMesh.scale.set(13.1 * M, 0.14 * M, 0.72 * M);
    trackMesh.position.set(0, 0.07 * M, 0);
    group.add(trackMesh);

    // Left & right end-stop bumpers outside active travel
    for (const side of [-1, 1]) {
      const stop = new THREE.Mesh(unitBoxGeo, concreteMat);
      stop.scale.set(0.65 * M, 0.85 * M, 1.25 * M);
      stop.position.set(side * 6.55 * M, 0.42 * M, 0);
      group.add(stop);
    }

    // Sliding barrier assembly
    const slider = new THREE.Group();
    const body = new THREE.Mesh(unitBoxGeo, hazardBarrierMat);
    body.scale.set(barrierWidthM * M, 1.65 * M, 1.15 * M);
    body.position.set(0, 0.92 * M, 0);
    slider.add(body);

    const baseSkid = new THREE.Mesh(unitBoxGeo, darkSteelMat);
    baseSkid.scale.set((barrierWidthM + 0.35) * M, 0.34 * M, 1.38 * M);
    baseSkid.position.set(0, 0.22 * M, 0);
    slider.add(baseSkid);

    const topCap = new THREE.Mesh(unitBoxGeo, darkSteelMat);
    topCap.scale.set((barrierWidthM + 0.2) * M, 0.18 * M, 1.24 * M);
    topCap.position.set(0, 1.82 * M, 0);
    slider.add(topCap);

    // High-visibility amber beacon bars on top corners
    for (const bx of [-barrierWidthM * 0.38, 0, barrierWidthM * 0.38]) {
      const lamp = new THREE.Mesh(unitBoxGeo, amberGlowMat);
      lamp.scale.set(0.54 * M, 0.28 * M, 0.42 * M);
      lamp.position.set(bx * M, 2.02 * M, 0);
      slider.add(lamp);
    }

    group.add(slider);
    return { group, slider };
  }

  function buildWreckingBallMesh() {
    const group = new THREE.Group();
    const gantryH = 9.4;
    const pillarX = 7.15; // Anchored cleanly outside 13.5m (±6.75m) asphalt edge

    // Twin heavy industrial steel gantry towers
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(unitBoxGeo, darkSteelMat);
      pillar.scale.set(0.95 * M, gantryH * M, 1.25 * M);
      pillar.position.set(side * pillarX * M, gantryH * 0.5 * M, 0);
      group.add(pillar);

      const footing = new THREE.Mesh(unitBoxGeo, concreteMat);
      footing.scale.set(1.55 * M, 0.85 * M, 1.85 * M);
      footing.position.set(side * pillarX * M, 0.42 * M, 0);
      group.add(footing);

      const beacon = new THREE.Mesh(unitBoxGeo, amberGlowMat);
      beacon.scale.set(0.52 * M, 0.52 * M, 0.52 * M);
      beacon.position.set(side * (pillarX - 0.1) * M, (gantryH + 0.42) * M, 0);
      group.add(beacon);
    }

    // Overhead hazard-striped steel crossbeam
    const crossBeam = new THREE.Mesh(unitBoxGeo, hazardBeamMat);
    crossBeam.scale.set(15.6 * M, 1.08 * M, 1.32 * M);
    crossBeam.position.set(0, gantryH * M, 0);
    group.add(crossBeam);

    // Pivot hub directly beneath crossbeam center
    const pivot = new THREE.Group();
    pivot.position.set(0, (gantryH - 0.52) * M, 0);

    const cableLenM = 6.9;
    const ballRadiusM = 1.65;

    const cable = new THREE.Mesh(unitCylGeo, darkSteelMat);
    cable.scale.set(0.24 * M, cableLenM * M, 0.24 * M);
    cable.position.set(0, -cableLenM * 0.5 * M, 0);
    pivot.add(cable);

    const ball = new THREE.Mesh(unitSphereGeo, ironBallMat);
    ball.scale.set(ballRadiusM * 2.0 * M, ballRadiusM * 2.0 * M, ballRadiusM * 2.0 * M);
    ball.position.set(0, -(cableLenM + ballRadiusM * 0.65) * M, 0);
    pivot.add(ball);

    // Glowing warning equatorial ring so player reads swing arc cleanly at 180+ KMH
    const band = new THREE.Mesh(unitCylGeo, amberGlowMat);
    band.scale.set(ballRadiusM * 2.08 * M, 0.34 * M, ballRadiusM * 2.08 * M);
    band.position.set(0, -(cableLenM + ballRadiusM * 0.65) * M, 0);
    pivot.add(band);

    group.add(pivot);
    return {
      group,
      pivot,
      pivotHeightM: gantryH - 0.55,
      armLengthM: cableLenM + ballRadiusM * 0.65,
      ballRadiusM,
    };
  }

  function buildSweeperArmMesh(armRadiusM) {
    const group = new THREE.Group();

    // Central reinforced concrete & steel bollard
    const basePlinth = new THREE.Mesh(unitCylGeo, concreteMat);
    basePlinth.scale.set(2.4 * M, 0.45 * M, 2.4 * M);
    basePlinth.position.set(0, 0.225 * M, 0);
    group.add(basePlinth);

    const column = new THREE.Mesh(unitCylGeo, darkSteelMat);
    column.scale.set(1.6 * M, 2.05 * M, 1.6 * M);
    column.position.set(0, 1.05 * M, 0);
    group.add(column);

    const topBeacon = new THREE.Mesh(unitCylGeo, crimsonGlowMat);
    topBeacon.scale.set(1.15 * M, 0.42 * M, 1.15 * M);
    topBeacon.position.set(0, 2.26 * M, 0);
    group.add(topBeacon);

    // Rotating horizontal hazard sweeper beam
    const spinner = new THREE.Group();
    spinner.position.set(0, 1.02 * M, 0);

    const beam = new THREE.Mesh(unitBoxGeo, hazardBeamMat);
    beam.scale.set(armRadiusM * 2.0 * M, 0.56 * M, 0.56 * M);
    spinner.add(beam);

    // Glowing warning end-caps on both tips of the sweeping arm
    for (const side of [-1, 1]) {
      const tip = new THREE.Mesh(unitBoxGeo, amberGlowMat);
      tip.scale.set(0.42 * M, 0.68 * M, 0.68 * M);
      tip.position.set(side * (armRadiusM + 0.15) * M, 0, 0);
      spinner.add(tip);
    }

    group.add(spinner);
    return { group, spinner };
  }

  function buildTrafficVehicleMesh(variant, colorIdx) {
    const group = new THREE.Group();
    if (variant === 'truck') {
      // Heavy Box Truck (7.5m long x 2.55m wide x 3.35m tall)
      const cargo = new THREE.Mesh(unitBoxGeo, truckCargoMat);
      cargo.scale.set(2.55 * M, 2.45 * M, 5.2 * M);
      cargo.position.set(0, 1.92 * M, -0.95 * M);
      group.add(cargo);

      const cab = new THREE.Mesh(unitBoxGeo, sedanPaletteMats[colorIdx % sedanPaletteMats.length]);
      cab.scale.set(2.42 * M, 2.05 * M, 2.05 * M);
      cab.position.set(0, 1.65 * M, 2.68 * M);
      group.add(cab);

      const windshield = new THREE.Mesh(unitBoxGeo, glassMat);
      windshield.scale.set(2.26 * M, 0.78 * M, 0.25 * M);
      windshield.position.set(0, 2.05 * M, 3.62 * M);
      group.add(windshield);

      const chassis = new THREE.Mesh(unitBoxGeo, darkSteelMat);
      chassis.scale.set(2.48 * M, 0.52 * M, 7.2 * M);
      chassis.position.set(0, 0.58 * M, 0.1 * M);
      group.add(chassis);

      // Rear hazard bumper strip + bright red taillights (facing -Z toward approaching player)
      const rearStrip = new THREE.Mesh(unitBoxGeo, hazardBarrierMat);
      rearStrip.scale.set(2.44 * M, 0.34 * M, 0.18 * M);
      rearStrip.position.set(0, 0.85 * M, -3.56 * M);
      group.add(rearStrip);

      for (const tx of [-0.95, 0.95]) {
        const tail = new THREE.Mesh(unitBoxGeo, crimsonGlowMat);
        tail.scale.set(0.54 * M, 0.32 * M, 0.18 * M);
        tail.position.set(tx * M, 1.25 * M, -3.58 * M);
        group.add(tail);

        const roofLight = new THREE.Mesh(unitBoxGeo, crimsonGlowMat);
        roofLight.scale.set(0.32 * M, 0.22 * M, 0.16 * M);
        roofLight.position.set(tx * M, 3.04 * M, -3.56 * M);
        group.add(roofLight);

        const head = new THREE.Mesh(unitBoxGeo, headlightGlowMat);
        head.scale.set(0.45 * M, 0.28 * M, 0.14 * M);
        head.position.set(tx * M, 1.05 * M, 3.72 * M);
        group.add(head);
      }

      // 6 wheels
      for (const wz of [-2.4, -1.0, 2.45]) {
        for (const wx of [-1.22, 1.22]) {
          const w = new THREE.Mesh(unitBoxGeo, wheelMat);
          w.scale.set(0.36 * M, 0.86 * M, 0.86 * M);
          w.position.set(wx * M, 0.43 * M, wz * M);
          group.add(w);
        }
      }
      return { group, halfW: 1.32, halfL: 3.75, label: 'Heavy Box Truck' };
    }

    // Civilian Sedan (4.4m long x 1.95m wide x 1.45m tall)
    const bodyMat = sedanPaletteMats[colorIdx % sedanPaletteMats.length];
    const lowerBody = new THREE.Mesh(unitBoxGeo, bodyMat);
    lowerBody.scale.set(1.94 * M, 0.72 * M, 4.35 * M);
    lowerBody.position.set(0, 0.62 * M, 0);
    group.add(lowerBody);

    const cabin = new THREE.Mesh(unitBoxGeo, glassMat);
    cabin.scale.set(1.66 * M, 0.56 * M, 2.15 * M);
    cabin.position.set(0, 1.18 * M, -0.15 * M);
    group.add(cabin);

    const roof = new THREE.Mesh(unitBoxGeo, bodyMat);
    roof.scale.set(1.58 * M, 0.1 * M, 1.65 * M);
    roof.position.set(0, 1.48 * M, -0.18 * M);
    group.add(roof);

    // Bright glowing red taillights (facing -Z toward approaching player)
    for (const tx of [-0.66, 0.66]) {
      const tail = new THREE.Mesh(unitBoxGeo, crimsonGlowMat);
      tail.scale.set(0.52 * M, 0.24 * M, 0.14 * M);
      tail.position.set(tx * M, 0.78 * M, -2.18 * M);
      group.add(tail);

      const head = new THREE.Mesh(unitBoxGeo, headlightGlowMat);
      head.scale.set(0.42 * M, 0.22 * M, 0.12 * M);
      head.position.set(tx * M, 0.72 * M, 2.18 * M);
      group.add(head);
    }

    // 4 wheels
    for (const wz of [-1.32, 1.32]) {
      for (const wx of [-0.96, 0.96]) {
        const w = new THREE.Mesh(unitBoxGeo, wheelMat);
        w.scale.set(0.28 * M, 0.64 * M, 0.64 * M);
        w.position.set(wx * M, 0.32 * M, wz * M);
        group.add(w);
      }
    }
    return { group, halfW: 1.02, halfL: 2.22, label: 'Traffic Sedan' };
  }

  function buildBarrelClusterMesh() {
    const group = new THREE.Group();
    const offsets = [
      { x: -0.58, z: -0.42 },
      { x: 0.58, z: -0.35 },
      { x: 0.02, z: 0.56 },
    ];
    for (let i = 0; i < offsets.length; i++) {
      const o = offsets[i];
      const barrel = new THREE.Mesh(unitCylGeo, barrelMat);
      barrel.scale.set(0.96 * M, 1.24 * M, 0.96 * M);
      barrel.position.set(o.x * M, 0.62 * M, o.z * M);
      group.add(barrel);

      const topRim = new THREE.Mesh(unitCylGeo, barrelRimMat);
      topRim.scale.set(1.02 * M, 0.08 * M, 1.02 * M);
      topRim.position.set(o.x * M, 1.22 * M, o.z * M);
      group.add(topRim);
    }
    // Subtle glowing ground hazard beacon on center barrel
    const warnCap = new THREE.Mesh(unitCylGeo, crimsonGlowMat);
    warnCap.scale.set(0.44 * M, 0.14 * M, 0.44 * M);
    warnCap.position.set(0.02 * M, 1.31 * M, 0.56 * M);
    group.add(warnCap);

    return { group };
  }

  // -------------------------------------------------------------------------
  // Track Build & Rhythmic Spawning (150m–210m spacing, 160m start / 120m end clear)
  // -------------------------------------------------------------------------
  function clearObstacles() {
    for (let i = rootGroup.children.length - 1; i >= 0; i--) {
      rootGroup.remove(rootGroup.children[i]);
    }
    obstacles = [];
  }

  function rebuildForSpline(_splineData, _jumpRamps = []) {
    clearObstacles();
    elapsedTime = 0.0;
    return;

    const totalMeters = totalLength * METERS_PER_WORLD_UNIT;
    const minStartM = 160.0;
    const endBufferM = 120.0;
    if (totalMeters < minStartM + endBufferM + 120.0) {
      return;
    }

    const trackSeed =
      splineData.trackId || splineData.mapId || `${Math.round(totalMeters)}_${N}`;
    const rng = createSeededRng(trackSeed);

    const typeDeck = [
      'sliding_barrier',
      'traffic_vehicle',
      'wrecking_ball',
      'fuel_barrels',
      'sweeper_arm',
    ];
    let deckCursor = Math.floor(rng() * typeDeck.length);

    let cursorM = minStartM + 12.0 + rng() * 24.0;
    let obsIndex = 0;

    while (cursorM <= totalMeters - endBufferM) {
      const s = ((startFinishArc + cursorM * M) % totalLength + totalLength) % totalLength;

      // Stay >= 48m clear of any stunt ramp launch/landing footprint
      let nearRamp = false;
      if (Array.isArray(jumpRamps)) {
        for (let r = 0; r < jumpRamps.length; r++) {
          const ramp = jumpRamps[r];
          if (!ramp || typeof ramp.s !== 'number') continue;
          const dRampM = Math.abs(wrapSignedArc(s - ramp.s, totalLength)) * METERS_PER_WORLD_UNIT;
          if (dRampM < 52.0) {
            nearRamp = true;
            break;
          }
        }
      }

      if (!nearRamp) {
        const obsType = typeDeck[deckCursor % typeDeck.length];
        deckCursor++;

        const frame = samplePoint(s);
        const roadHalfM = Math.max(6.2, frame.halfWidth * METERS_PER_WORLD_UNIT);
        const baseQuat = new THREE.Quaternion();
        computeRightHandedQuaternion(frame.tangent, frame.normal, baseQuat);

        if (obsType === 'sliding_barrier') {
          const barrierWidthM = 4.6; // Fits 13.5m sky-elevated road with >= 8.9m total open passing width!
          const { group, slider } = buildSlidingBarrierMesh(barrierWidthM);
          group.position.copy(frame.pos);
          group.quaternion.copy(baseQuat);
          rootGroup.add(group);

          obstacles.push({
            id: `obs_barrier_${obsIndex}`,
            type: 'sliding_barrier',
            label: 'Sliding Barrier',
            s,
            baseS: s,
            group,
            slider,
            roadHalfM,
            halfW: barrierWidthM * 0.5,
            halfL: 0.72,
            latM: 0.0,
            maxTravelM: Math.max(1.85, roadHalfM - barrierWidthM * 0.5 - 0.35),
            omega: 1.05 + rng() * 0.35,
            phase: rng() * Math.PI * 2.0,
            playerHitCooldown: 0.0,
            closeDodgeCooldown: 0.0,
          });
        } else if (obsType === 'wrecking_ball') {
          const built = buildWreckingBallMesh();
          built.group.position.copy(frame.pos);
          built.group.quaternion.copy(baseQuat);
          rootGroup.add(built.group);

          obstacles.push({
            id: `obs_ball_${obsIndex}`,
            type: 'wrecking_ball',
            label: 'Wrecking Ball',
            s,
            baseS: s,
            group: built.group,
            pivot: built.pivot,
            pivotHeightM: built.pivotHeightM,
            armLengthM: built.armLengthM,
            ballRadiusM: built.ballRadiusM,
            roadHalfM,
            halfW: built.ballRadiusM,
            halfL: built.ballRadiusM,
            latM: 0.0,
            ballBottomY: 1.0,
            maxAngle: 0.68, // Sweeps smoothly across ±4.3m lateral arc on 13.5m road
            omega: 1.15 + rng() * 0.32,
            phase: rng() * Math.PI * 2.0,
            playerHitCooldown: 0.0,
            closeDodgeCooldown: 0.0,
          });
        } else if (obsType === 'sweeper_arm') {
          const armRadiusM = 3.8; // Fits cleanly on 13.5m road leaving outer passing lanes
          const centerLatM = (rng() - 0.5) * 1.2;
          const { group, spinner } = buildSweeperArmMesh(armRadiusM);
          group.position.copy(frame.pos).addScaledVector(frame.right, centerLatM * M);
          group.quaternion.copy(baseQuat);
          rootGroup.add(group);

          obstacles.push({
            id: `obs_sweeper_${obsIndex}`,
            type: 'sweeper_arm',
            label: 'Spinning Sweeper',
            s,
            baseS: s,
            group,
            spinner,
            roadHalfM,
            latM: centerLatM,
            armRadiusM,
            halfW: 1.05,
            halfL: 1.05,
            angle: rng() * Math.PI * 2.0,
            omega: (rng() > 0.5 ? 1 : -1) * (0.95 + rng() * 0.28),
            playerHitCooldown: 0.0,
            closeDodgeCooldown: 0.0,
          });
        } else if (obsType === 'traffic_vehicle') {
          // Spawn 2 staggered slower traffic vehicles occupying 2 distinct lanes inside 13.5m (±6.75m) road
          const laneChoices = [-4.2, -1.45, 1.45, 4.2];
          const firstLaneIdx = Math.floor(rng() * laneChoices.length);
          const secondLaneIdx = (firstLaneIdx + 1 + Math.floor(rng() * 2)) % laneChoices.length;
          const pairSpecs = [
            {
              laneM: laneChoices[firstLaneIdx],
              sOffsetM: 0.0,
              variant: rng() > 0.45 ? 'truck' : 'sedan',
              speedKmh: 66.0 + rng() * 16.0,
            },
            {
              laneM: laneChoices[secondLaneIdx],
              sOffsetM: 22.0 + rng() * 14.0,
              variant: 'sedan',
              speedKmh: 72.0 + rng() * 13.0,
            },
          ];

          for (let p = 0; p < pairSpecs.length; p++) {
            const spec = pairSpecs[p];
            const vehS = ((s + spec.sOffsetM * M) % totalLength + totalLength) % totalLength;
            const vehFrame = samplePoint(vehS);
            const vehQuat = new THREE.Quaternion();
            computeRightHandedQuaternion(vehFrame.tangent, vehFrame.normal, vehQuat);
            const built = buildTrafficVehicleMesh(spec.variant, obsIndex + p);
            built.group.position
              .copy(vehFrame.pos)
              .addScaledVector(vehFrame.right, spec.laneM * M);
            built.group.quaternion.copy(vehQuat);
            rootGroup.add(built.group);

            obstacles.push({
              id: `obs_traffic_${obsIndex}_${p}`,
              type: 'traffic_vehicle',
              label: built.label,
              s: vehS,
              baseS: vehS,
              group: built.group,
              roadHalfM,
              latM: spec.laneM,
              halfW: built.halfW,
              halfL: built.halfL,
              speedKmh: spec.speedKmh,
              speedWu: spec.speedKmh * SPEED_KMH_TO_WU_PER_SEC,
              playerHitCooldown: 0.0,
              closeDodgeCooldown: 0.0,
            });
          }
        } else if (obsType === 'fuel_barrels') {
          // Place cluster on inner or outer choke line inside 13.5m (±6.75m) road
          const sideSign = rng() > 0.5 ? 1 : -1;
          const chokeLatM = sideSign * (3.1 + rng() * 1.6);
          const { group } = buildBarrelClusterMesh();
          group.position.copy(frame.pos).addScaledVector(frame.right, chokeLatM * M);
          group.quaternion.copy(baseQuat);
          rootGroup.add(group);

          obstacles.push({
            id: `obs_barrels_${obsIndex}`,
            type: 'fuel_barrels',
            label: 'Red Fuel Barrels',
            s,
            baseS: s,
            group,
            roadHalfM,
            latM: chokeLatM,
            halfW: 1.28,
            halfL: 1.28,
            exploded: false,
            respawnTimer: 0.0,
            worldPos: frame.pos.clone().addScaledVector(frame.right, chokeLatM * M),
            playerHitCooldown: 0.0,
            closeDodgeCooldown: 0.0,
          });
        }

        obsIndex++;
      }

      // Rhythmic spacing strictly within 150m–210m
      cursorM += 150.0 + rng() * 60.0;
    }
  }

  function reset() {
    elapsedTime = 0.0;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      obs.s = obs.baseS;
      obs.playerHitCooldown = 0.0;
      obs.closeDodgeCooldown = 0.0;
      if (obs.type === 'fuel_barrels') {
        obs.exploded = false;
        obs.respawnTimer = 0.0;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Collision Test Helper (returns { hit, lateralClearanceM })
  // -------------------------------------------------------------------------
  function evaluateCarVsObstacle(obs, carS, carLatM, carHopM) {
    if (obs.type === 'fuel_barrels' && obs.exploded) {
      return { hit: false, near: false, lateralClearanceM: 99.0 };
    }

    const dsM = wrapSignedArc(carS - obs.s, totalLength) * METERS_PER_WORLD_UNIT;
    const absDsM = Math.abs(dsM);

    if (obs.type === 'sweeper_arm') {
      const dLatM = carLatM - obs.latM;
      const maxReachM = obs.armRadiusM + CAR_HALF_W_M + 2.6;
      if (absDsM > maxReachM || Math.abs(dLatM) > maxReachM) {
        return { hit: false, near: false, lateralClearanceM: 99.0 };
      }

      // Central bollard check
      const distCenterM = Math.hypot(dsM, dLatM);
      if (distCenterM < 1.15 + CAR_HALF_W_M && carHopM < 2.0) {
        return { hit: true, near: false, lateralClearanceM: 0.0 };
      }

      // Rotating horizontal bar segment in local (+X = left = -lat, +Z = fwd = +ds)
      // Spinner rotates by rotation.y = obs.angle:
      // Bar endpoints at (±armRadiusM, 0) rotated by Y angle -> x = cos(a)*t, z = -sin(a)*t
      // In (lat, ds) coordinates: lat = -x = -cos(a)*t, ds = z = -sin(a)*t
      const dirLat = -Math.cos(obs.angle);
      const dirS = -Math.sin(obs.angle);
      const proj = THREE.MathUtils.clamp(
        dLatM * dirLat + dsM * dirS,
        -obs.armRadiusM,
        obs.armRadiusM
      );
      const closestLat = proj * dirLat;
      const closestS = proj * dirS;
      const distToBarM = Math.hypot(dLatM - closestLat, dsM - closestS);
      const barHitRadiusM = 0.36 + CAR_HALF_W_M;

      if (distToBarM < barHitRadiusM && carHopM < 1.65) {
        return { hit: true, near: false, lateralClearanceM: 0.0 };
      }
      const clearanceM = Math.max(0.0, distToBarM - barHitRadiusM);
      return {
        hit: false,
        near: absDsM < 2.2 && clearanceM < 2.3,
        lateralClearanceM: clearanceM,
      };
    }

    if (obs.type === 'wrecking_ball') {
      const longReachM = obs.ballRadiusM + CAR_HALF_L_M;
      if (absDsM > longReachM + 1.5) {
        return { hit: false, near: false, lateralClearanceM: 99.0 };
      }
      const dLatM = Math.abs(carLatM - obs.latM);
      const latOverlapM = obs.ballRadiusM + CAR_HALF_W_M;
      const ballLowEnough = obs.ballBottomY <= 1.95 + carHopM;
      if (absDsM < longReachM * 0.86 && dLatM < latOverlapM * 0.88 && ballLowEnough) {
        return { hit: true, near: false, lateralClearanceM: 0.0 };
      }
      const clearanceM = Math.max(0.0, dLatM - latOverlapM);
      return {
        hit: false,
        near: absDsM < longReachM && ballLowEnough && clearanceM < 2.3,
        lateralClearanceM: clearanceM,
      };
    }

    // Rectangular box obstacles: sliding_barrier, traffic_vehicle, fuel_barrels
    const longThreshM = obs.halfL + CAR_HALF_L_M;
    if (absDsM > longThreshM + 1.0) {
      return { hit: false, near: false, lateralClearanceM: 99.0 };
    }
    const dLatM = Math.abs(carLatM - obs.latM);
    const latThreshM = obs.halfW + CAR_HALF_W_M;
    const heightClear =
      obs.type === 'fuel_barrels'
        ? carHopM > 1.55
        : obs.type === 'sliding_barrier'
          ? carHopM > 2.05
          : carHopM > 2.4;

    if (!heightClear && absDsM < longThreshM * 0.90 && dLatM < latThreshM * 0.90) {
      return { hit: true, near: false, lateralClearanceM: 0.0 };
    }
    const clearanceM = Math.max(0.0, dLatM - latThreshM);
    return {
      hit: false,
      near: absDsM < longThreshM && clearanceM < 2.3,
      lateralClearanceM: clearanceM,
    };
  }

  // -------------------------------------------------------------------------
  // Smart 55m Forward AI Rival Obstacle Avoidance Query
  // -------------------------------------------------------------------------
  function getAiAvoidanceLane(rivalS, rivalLatWu, rivalSpeedWu, safeHalfWu, lookaheadM = 55.0) {
    if (obstacles.length === 0) return null;
    const rivalLatM = rivalLatWu * METERS_PER_WORLD_UNIT;
    const safeHalfM = safeHalfWu * METERS_PER_WORLD_UNIT;

    let closestObs = null;
    let closestAheadM = lookaheadM + 1.0;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.type === 'fuel_barrels' && obs.exploded) continue;
      const aheadM = wrapSignedArc(obs.s - rivalS, totalLength) * METERS_PER_WORLD_UNIT;
      if (aheadM > 2.0 && aheadM < closestAheadM) {
        closestAheadM = aheadM;
        closestObs = obs;
      }
    }

    if (!closestObs) return null;

    // Predict dynamic obstacle lateral center at time of arrival
    const rivalSpeedMps = Math.max(25.0, Math.abs(rivalSpeedWu) * METERS_PER_WORLD_UNIT);
    const tArrive = THREE.MathUtils.clamp(closestAheadM / rivalSpeedMps, 0.0, 1.35);

    let dangerCenterM = closestObs.latM;
    let dangerHalfW = closestObs.halfW + 1.85;

    if (closestObs.type === 'sliding_barrier') {
      dangerCenterM =
        Math.sin((elapsedTime + tArrive) * closestObs.omega + closestObs.phase) *
        closestObs.maxTravelM;
      dangerHalfW = closestObs.halfW + 1.9;
    } else if (closestObs.type === 'wrecking_ball') {
      const predAng =
        Math.sin((elapsedTime + tArrive) * closestObs.omega + closestObs.phase) *
        closestObs.maxAngle;
      dangerCenterM = Math.sin(predAng) * closestObs.armLengthM;
      dangerHalfW = closestObs.ballRadiusM + 2.1;
    } else if (closestObs.type === 'sweeper_arm') {
      dangerCenterM = closestObs.latM;
      dangerHalfW = closestObs.armRadiusM + 1.25;
    }

    // If rival's current lane is already well outside danger footprint, no override needed
    if (Math.abs(rivalLatM - dangerCenterM) > dangerHalfW) {
      return null;
    }

    // Pick the wider open passing corridor on left or right side of the obstacle
    const leftSpace = dangerCenterM - dangerHalfW + safeHalfM;
    const rightSpace = safeHalfM - (dangerCenterM + dangerHalfW);

    let targetLatM;
    if (leftSpace >= rightSpace) {
      targetLatM = THREE.MathUtils.clamp(
        dangerCenterM - dangerHalfW - 1.45,
        -safeHalfM,
        safeHalfM
      );
    } else {
      targetLatM = THREE.MathUtils.clamp(
        dangerCenterM + dangerHalfW + 1.45,
        -safeHalfM,
        safeHalfM
      );
    }

    return {
      targetLaneWu: targetLatM * M,
      urgency: THREE.MathUtils.clamp(1.0 - closestAheadM / lookaheadM, 0.25, 1.0),
      obstacleType: closestObs.type,
    };
  }

  // -------------------------------------------------------------------------
  // Per-Frame Update: Animate, Cull (260m ahead / 60m behind), Collisions & Dodges
  // -------------------------------------------------------------------------
  function update(dt, playerState, rivals, physics, rivalsController, audioSynth, vfxManager) {
    if (!playerState || obstacles.length === 0) return;

    const clampedDt = Math.min(dt, 0.05);
    elapsedTime += clampedDt;

    const playerS = playerState.s || 0.0;
    const playerLatM = (playerState.lateralOffset || 0.0) * METERS_PER_WORLD_UNIT;
    const playerHopM = (playerState.hopHeight || 0.0) * METERS_PER_WORLD_UNIT;
    const playerSpeedKmh = Math.abs(playerState.speed || 0.0) * 864.0;
    const canCollidePlayer =
      !playerState.countdownLocked &&
      !playerState.raceFinished &&
      (playerState.wallWreckRealTimer || 0.0) <= 0.0 &&
      (playerState.wallRespawnHoloTimer || 0.0) <= 0.0 &&
      (playerState.chasmRecoveryTimer || 0.0) <= 0.0;

    // Decay Close Dodge HUD flash timer
    if ((playerState.closeDodgeFlashTimer || 0.0) > 0.0) {
      playerState.closeDodgeFlashTimer = Math.max(
        0.0,
        playerState.closeDodgeFlashTimer - clampedDt
      );
    }

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];

      if (obs.playerHitCooldown > 0.0) {
        obs.playerHitCooldown = Math.max(0.0, obs.playerHitCooldown - clampedDt);
      }
      if (obs.closeDodgeCooldown > 0.0) {
        obs.closeDodgeCooldown = Math.max(0.0, obs.closeDodgeCooldown - clampedDt);
      }

      // Respawn exploded red fuel barrels after 14s so next lap has fresh challenges
      if (obs.type === 'fuel_barrels' && obs.exploded) {
        obs.respawnTimer -= clampedDt;
        if (obs.respawnTimer <= 0.0) {
          obs.exploded = false;
        }
      }

      // Moving civilian traffic advances continuously forward along the spline (paused during countdown)
      if (obs.type === 'traffic_vehicle' && !playerState.countdownLocked) {
        obs.s = ((obs.s + obs.speedWu * clampedDt) % totalLength + totalLength) % totalLength;
        // Keep traffic from parking inside the start/finish box during active race
        const dStartM =
          wrapSignedArc(obs.s - startFinishArc, totalLength) * METERS_PER_WORLD_UNIT;
        if (dStartM > -14.0 && dStartM < 18.0) {
          obs.s = ((startFinishArc + 24.0 * M) % totalLength + totalLength) % totalLength;
        }
      }

      // Proximity culling strictly 260m ahead / 60m behind player
      const relAheadM = wrapSignedArc(obs.s - playerS, totalLength) * METERS_PER_WORLD_UNIT;
      const inVisibleRange = relAheadM <= CULL_AHEAD_M && relAheadM >= -CULL_BEHIND_M;

      if (obs.type === 'fuel_barrels' && obs.exploded) {
        obs.group.visible = false;
        continue;
      }

      obs.group.visible = inVisibleRange;

      // Animate active dynamic state (required both when visible and when rivals are nearby)
      if (obs.type === 'sliding_barrier') {
        obs.latM = Math.sin(elapsedTime * obs.omega + obs.phase) * obs.maxTravelM;
        if (inVisibleRange && obs.slider) {
          // Local +X = left = -right, so positive latM maps to -latM * M
          obs.slider.position.x = -obs.latM * M;
        }
      } else if (obs.type === 'wrecking_ball') {
        const swingAngle = Math.sin(elapsedTime * obs.omega + obs.phase) * obs.maxAngle;
        obs.latM = Math.sin(swingAngle) * obs.armLengthM;
        obs.ballBottomY =
          obs.pivotHeightM - Math.cos(swingAngle) * obs.armLengthM - obs.ballRadiusM;
        if (inVisibleRange && obs.pivot) {
          // Rotate around local +Z (forward): positive angle swings +Y-downward arm toward -X (right / +latM)
          obs.pivot.rotation.z = -swingAngle;
        }
      } else if (obs.type === 'sweeper_arm') {
        obs.angle += obs.omega * clampedDt;
        if (inVisibleRange && obs.spinner) {
          obs.spinner.rotation.y = obs.angle;
        }
      } else if (obs.type === 'traffic_vehicle' && inVisibleRange) {
        const frame = samplePoint(obs.s);
        obs.group.position.copy(frame.pos).addScaledVector(frame.right, obs.latM * M);
        computeRightHandedQuaternion(frame.tangent, frame.normal, _qBasis);
        obs.group.quaternion.copy(_qBasis);
      }

      // Skip collision work if far away from BOTH player and rivals
      if (!inVisibleRange && Math.abs(relAheadM) > 120.0) {
        continue;
      }

      // 1. Player vs Obstacle Collision & Close Dodge Check
      if (canCollidePlayer && Math.abs(relAheadM) < 16.0) {
        const check = evaluateCarVsObstacle(obs, playerS, playerLatM, playerHopM);
        if (check.hit && obs.playerHitCooldown <= 0.0) {
          obs.playerHitCooldown = 1.6;
          const sideDir = playerLatM >= obs.latM ? 1 : -1;
          const isBarrel = obs.type === 'fuel_barrels';

          if (isBarrel) {
            obs.exploded = true;
            obs.respawnTimer = 14.0;
            obs.group.visible = false;
            if (vfxManager && vfxManager.spawnBarrelExplosion) {
              vfxManager.spawnBarrelExplosion(obs.worldPos || playerState.position);
            }
          }

          if (physics && physics.triggerObstacleWreck) {
            physics.triggerObstacleWreck(sideDir, obs.label, playerSpeedKmh, isBarrel);
          }
        } else if (
          check.near &&
          !check.hit &&
          obs.closeDodgeCooldown <= 0.0 &&
          playerSpeedKmh >= 145.0 &&
          check.lateralClearanceM < 2.3
        ) {
          obs.closeDodgeCooldown = 3.0;
          playerState.closeDodgeFlashTimer = 0.95;
          playerState.raceCloseDodgeCount = (playerState.raceCloseDodgeCount || 0) + 1;
          playerState.driftScore = Math.round((playerState.driftScore || 0) + 250);
          if (audioSynth && audioSynth.playNearMissWhoosh) {
            audioSynth.playNearMissWhoosh();
          } else if (audioSynth && audioSynth.playFlybyWhoosh) {
            audioSynth.playFlybyWhoosh({ volume: 0.65, playbackRate: 1.38, cooldownMs: 250 });
          }
        }
      }

      // 2. AI Rivals vs Obstacles (including BARREL TAKEDOWN!)
      if (Array.isArray(rivals) && rivals.length > 0 && !playerState.countdownLocked) {
        for (let rIdx = 0; rIdx < rivals.length; rIdx++) {
          const rival = rivals[rIdx];
          if (
            !rival ||
            rival.eliminated ||
            (rival.wreckTimer || 0.0) > 0.0 ||
            (rival.spinoutTimer || 0.0) > 0.0
          ) {
            continue;
          }
          const dRivalM = Math.abs(wrapSignedArc(rival.s - obs.s, totalLength)) * METERS_PER_WORLD_UNIT;
          if (dRivalM > 10.0) continue;

          const rLatM = (rival.lateralOffset || 0.0) * METERS_PER_WORLD_UNIT;
          const rHopM = (rival.hopHeight || 0.0) * METERS_PER_WORLD_UNIT;
          const rCheck = evaluateCarVsObstacle(obs, rival.s, rLatM, rHopM);
          if (!rCheck.hit) continue;

          if (obs.type === 'fuel_barrels') {
            obs.exploded = true;
            obs.respawnTimer = 14.0;
            obs.group.visible = false;

            const burstPos = obs.worldPos || rival.position;
            if (vfxManager && vfxManager.spawnBarrelExplosion) {
              vfxManager.spawnBarrelExplosion(burstPos);
            }
            if (audioSynth && audioSynth.playExplosion) {
              audioSynth.playExplosion();
            }

            // Credit BARREL TAKEDOWN if player is within 24m (shoved / pressured rival into barrels!)
            const distPlayerToRivalM =
              Math.abs(wrapSignedArc(rival.s - playerS, totalLength)) * METERS_PER_WORLD_UNIT;
            const playerAssisted =
              distPlayerToRivalM < 24.0 || (rival.bumpCooldown || 0.0) > 0.0;

            if (rivalsController && rivalsController.triggerBarrelTakedown) {
              rivalsController.triggerBarrelTakedown(rival, playerState, playerAssisted);
            }
          } else {
            // Rival hit a barrier / wrecking ball / sweeper / traffic -> realistic stumble & scrub speed
            const pushSide = rLatM >= obs.latM ? 1 : -1;
            rival.lateralVel = pushSide * 0.024;
            rival.speed = Math.max(0.065, (rival.speed || 0.12) * 0.56);
            rival.wobbleTimer = Math.max(rival.wobbleTimer || 0.0, 0.55);
            if (vfxManager && vfxManager.spawnCollisionSparks && rival.position) {
              _vTmp.set(0, 1, 0);
              vfxManager.spawnCollisionSparks(rival.position, _vTmp, 16, 0.9);
            }
          }
        }
      }
    }
  }

  function setVisible(visible) {
    rootGroup.visible = Boolean(visible);
  }

  // Initial mount
  if (initialSplineData) {
    rebuildForSpline(initialSplineData, []);
  }

  return {
    rootGroup,
    rebuildForSpline,
    update,
    reset,
    setVisible,
    getAiAvoidanceLane,
    getObstacles: () => obstacles,
  };
}
