import * as THREE from 'three';
import { getMaxPbrAnisotropy } from './PbrAssetManager.js';

/**
 * High-Visibility Glowing `>>>` / `<<<` Motorsport Corner Warning Chevrons.
 *
 * Automatically analyzes any closed track spline for sharp corners and hairpins,
 * places twin-post outer-barrier chevron signboards starting ahead of turn-in
 * through the apex, and renders the entire circuit in just 3-4 InstancedMesh draw calls
 * for rock-solid 60-120 FPS performance.
 */

function createChevronSignTexture(direction = 1, neonHex = '#ffb703') {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  // Deep matte carbon-slate backing panel
  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, width, height);

  // Subtle dark brushed metallic inner vignette
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#131d31');
  bgGrad.addColorStop(0.5, '#090e1a');
  bgGrad.addColorStop(1, '#060a14');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(10, 10, width - 20, height - 20);

  // Crisp glowing top & bottom perimeter bars
  ctx.fillStyle = neonHex;
  ctx.fillRect(10, 10, width - 20, 10);
  ctx.fillRect(10, height - 20, width - 20, 10);

  // Outer subtle frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, width - 12, height - 12);

  // Draw 3 bold crisp `>>>` (direction > 0) or `<<<` (direction < 0) chevrons
  const drawChevronPath = (cx, cy, chevronW, chevronH, thickness, dir) => {
    const halfH = chevronH * 0.5;
    const tipX = cx + dir * (chevronW * 0.5);
    const backX = cx - dir * (chevronW * 0.5);
    const innerTipX = tipX - dir * thickness;
    const innerBackX = backX - dir * thickness;

    ctx.beginPath();
    ctx.moveTo(backX, cy - halfH);
    ctx.lineTo(tipX, cy);
    ctx.lineTo(backX, cy + halfH);
    ctx.lineTo(innerBackX, cy + halfH);
    ctx.lineTo(innerTipX, cy);
    ctx.lineTo(innerBackX, cy - halfH);
    ctx.closePath();
  };

  const centers = [128, 256, 384];
  const cy = height * 0.5;
  const chevW = 92;
  const chevH = 166;
  const chevThick = 40;

  // Pass 1: Wide outer neon bloom aura
  ctx.save();
  ctx.shadowColor = neonHex;
  ctx.shadowBlur = 32;
  ctx.fillStyle = neonHex;
  for (let i = 0; i < centers.length; i++) {
    drawChevronPath(centers[i], cy, chevW, chevH, chevThick, direction);
    ctx.fill();
  }
  ctx.restore();

  // Pass 2: Saturated solid neon chevron body
  ctx.save();
  ctx.shadowColor = neonHex;
  ctx.shadowBlur = 14;
  ctx.fillStyle = neonHex;
  for (let i = 0; i < centers.length; i++) {
    drawChevronPath(centers[i], cy, chevW, chevH, chevThick, direction);
    ctx.fill();
  }
  ctx.restore();

  // Pass 3: Razor-sharp bright inner core for 200+ KMH legibility
  ctx.save();
  ctx.fillStyle = '#fff9e6';
  for (let i = 0; i < centers.length; i++) {
    drawChevronPath(centers[i] - direction * 5, cy, chevW - 14, chevH - 28, 16, direction);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, getMaxPbrAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds instanced glowing `>>>` / `<<<` corner warning chevron signs along the outer barrier
 * before sharp bends & hairpins.
 */
export function buildCornerWarningChevrons(splineData, parentGroup, options = {}) {
  const samples = Array.isArray(splineData?.samples) ? splineData.samples : [];
  const N = samples.length;
  const group = new THREE.Group();
  group.name = 'CornerWarningChevronsGroup';

  const noopApi = {
    group,
    count: 0,
    setTimeOfDay: () => {},
    update: () => {},
    dispose: () => {},
  };
  if (N < 32) return noopApi;

  const isCity = options.mapId === 'city';
  const neonHex = options.neonHex || (isCity ? '#00f0ff' : '#ffae00');
  const turnThreshold = typeof options.turnThreshold === 'number' ? options.turnThreshold : 0.088;
  const shoulderExtra = typeof options.shoulderExtra === 'number' ? options.shoulderExtra : 0.0044;
  const panelScale = typeof options.panelScale === 'number' ? options.panelScale : 1.0;
  const startFinishIdx = splineData?.startFinishIdx ?? 1;

  // 1. Compute smoothed signed horizontal turn rate along the closed spline
  // Convention in WorldTrackRegistry: right = cross(tangent, up)
  //   signedTurn > 0 => RIGHT TURN (outer barrier on LEFT: outerSide = -1, display `>>>`)
  //   signedTurn < 0 => LEFT TURN  (outer barrier on RIGHT: outerSide = +1, display `<<<`)
  const win = Math.max(3, Math.round(N * 0.006));
  let signedTurns = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const sPrev = samples[(i - win + N) % N];
    const sCur = samples[i];
    const sNext = samples[(i + win) % N];
    const dtx = sNext.tangent[0] - sPrev.tangent[0];
    const dtz = sNext.tangent[2] - sPrev.tangent[2];
    signedTurns[i] = dtx * sCur.right[0] + dtz * sCur.right[2];
  }
  // 4-pass cyclic box smooth to keep corner spans cohesive
  for (let pass = 0; pass < 4; pass++) {
    const next = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const p = signedTurns[(i - 1 + N) % N];
      const c = signedTurns[i];
      const n = signedTurns[(i + 1) % N];
      next[i] = p * 0.25 + c * 0.5 + n * 0.25;
    }
    signedTurns = next;
  }

  // 2. Group contiguous sharp bends & hairpins
  const sharpMask = new Int8Array(N);
  for (let i = 0; i < N; i++) {
    if (signedTurns[i] >= turnThreshold) sharpMask[i] = 1;
    else if (signedTurns[i] <= -turnThreshold) sharpMask[i] = -1;
  }

  // Find a non-sharp seam index to avoid splitting a corner across index 0
  let seamIdx = 0;
  for (let i = 0; i < N; i++) {
    if (sharpMask[i] === 0) {
      seamIdx = i;
      break;
    }
  }

  const corners = [];
  let runStart = -1;
  let runDir = 0;
  let runPeak = 0;

  for (let step = 0; step <= N; step++) {
    const i = (seamIdx + step) % N;
    const dir = step < N ? sharpMask[i] : 0;
    if (dir !== 0 && dir === runDir) {
      runPeak = Math.max(runPeak, Math.abs(signedTurns[i]));
    } else {
      if (runDir !== 0 && runStart >= 0) {
        const runLen = step - runStart;
        if (runLen >= 6) {
          corners.push({
            startStep: runStart,
            endStep: step - 1,
            dir: runDir,
            peak: runPeak,
          });
        }
      }
      if (dir !== 0) {
        runStart = step;
        runDir = dir;
        runPeak = Math.abs(signedTurns[i]);
      } else {
        runStart = -1;
        runDir = 0;
        runPeak = 0;
      }
    }
  }

  if (corners.length === 0) return noopApi;

  // 3. Collect placement matrices along the outer barrier (starting ahead of turn-in!)
  const panelW = 0.0086 * panelScale;
  const panelH = 0.0043 * panelScale;
  const panelCenterY = 0.0044 * panelScale;
  const postHeight = panelCenterY + 0.0018;
  const postHalfSpan = panelW * 0.30;

  const rightFaceMatrices = [];
  const leftFaceMatrices = [];
  const backingMatrices = [];
  const postMatrices = [];

  const _up = new THREE.Vector3(0, 1, 0);
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _colX = new THREE.Vector3();
  const _colZ = new THREE.Vector3();
  const _pos = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _toeQuat = new THREE.Quaternion();
  const _scaleOne = new THREE.Vector3(1, 1, 1);
  const _mat = new THREE.Matrix4();
  const _offsetVec = new THREE.Vector3();

  const placedIndices = new Set();
  const leadInSteps = Math.max(8, Math.round(N * 0.011));
  const spacingSteps = Math.max(6, Math.round(N * 0.0082));

  for (let c = 0; c < corners.length; c++) {
    const corner = corners[c];
    const outerSide = corner.dir > 0 ? -1 : 1; // Right turn -> outer barrier on LEFT (-1)
    const firstStep = corner.startStep - leadInSteps;
    const lastStep = Math.max(firstStep + spacingSteps * 2, corner.endStep - 2);
    let countForCorner = 0;

    for (let st = firstStep; st <= lastStep && countForCorner < 8; st += spacingSteps) {
      const sampleIdx = (((seamIdx + st) % N) + N) % N;

      // Never overlap the Start/Finish gantry pillars
      const distToStart = Math.min(
        Math.abs(sampleIdx - startFinishIdx),
        N - Math.abs(sampleIdx - startFinishIdx)
      );
      if (distToStart < 18) continue;

      // Skip if too close to a previously placed sign
      let tooClose = false;
      for (let off = -4; off <= 4; off++) {
        if (placedIndices.has((sampleIdx + off + N) % N)) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      placedIndices.add(sampleIdx);
      countForCorner++;

      const s = samples[sampleIdx];
      const hw = s.half_width_m || 0.0305;
      const latDist = hw + shoulderExtra;

      _fwd.set(s.tangent[0], 0, s.tangent[2]);
      if (_fwd.lengthSq() < 1e-8) continue;
      _fwd.normalize();

      // Right-handed horizontal right vector matching WorldTrackRegistry (right = cross(tangent, up))
      _right.crossVectors(_fwd, _up).normalize();

      // World position of the outer-shoulder chevron base
      _pos.set(
        s.position[0] + _right.x * outerSide * latDist,
        s.position[1] + s.right[1] * outerSide * latDist,
        s.position[2] + _right.z * outerSide * latDist
      );

      // Build right-handed facing basis [colX = _right, colY = _up, colZ = -_fwd]
      // det = +1, PlaneGeometry front face (+Z) faces oncoming traffic (-_fwd),
      // and canvas +U maps to driver's RIGHT (+_right) so `>>>` points right and `<<<` points left!
      _colX.copy(_right);
      _colZ.copy(_fwd).negate();
      _rotMat.makeBasis(_colX, _up, _colZ);
      _quat.setFromRotationMatrix(_rotMat);

      // Gentle 11-degree inward toe-in toward road centerline for maximum 200+ KMH readability
      _toeQuat.setFromAxisAngle(_up, -outerSide * 0.19);
      _quat.premultiply(_toeQuat);

      // Compute rotated basis vectors for sub-part offsets
      _colX.set(1, 0, 0).applyQuaternion(_quat);
      _colZ.set(0, 0, 1).applyQuaternion(_quat);

      // Glowing front face (slightly proud of the housing front)
      _offsetVec
        .copy(_pos)
        .addScaledVector(_up, panelCenterY)
        .addScaledVector(_colZ, 0.00032);
      _mat.compose(_offsetVec, _quat, _scaleOne);
      if (corner.dir > 0) {
        rightFaceMatrices.push(_mat.clone());
      } else {
        leftFaceMatrices.push(_mat.clone());
      }

      // Solid dark steel backing housing
      _offsetVec.copy(_pos).addScaledVector(_up, panelCenterY);
      _mat.compose(_offsetVec, _quat, _scaleOne);
      backingMatrices.push(_mat.clone());

      // Twin grounded steel mounting posts
      for (const pSide of [-1, 1]) {
        _offsetVec
          .copy(_pos)
          .addScaledVector(_colX, pSide * postHalfSpan)
          .addScaledVector(_up, postHeight * 0.5 - 0.0018)
          .addScaledVector(_colZ, -0.00025);
        _mat.compose(_offsetVec, _quat, _scaleOne);
        postMatrices.push(_mat.clone());
      }
    }
  }

  const totalCount = rightFaceMatrices.length + leftFaceMatrices.length;
  if (totalCount === 0) return noopApi;

  // 4. Shared Instanced Geometries & Materials (3-4 draw calls total!)
  const faceGeo = new THREE.PlaneGeometry(panelW, panelH);
  const backingGeo = new THREE.BoxGeometry(panelW + 0.0005, panelH + 0.0005, 0.00052);
  const postGeo = new THREE.CylinderGeometry(0.00034, 0.00042, postHeight, 6);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x161e2e,
    roughness: 0.45,
    metalness: 0.78,
    envMapIntensity: 0.9,
  });

  const rightTex = rightFaceMatrices.length > 0 ? createChevronSignTexture(1, neonHex) : null;
  const leftTex = leftFaceMatrices.length > 0 ? createChevronSignTexture(-1, neonHex) : null;

  const neonColor = new THREE.Color(neonHex);
  const glowMats = [];

  const createGlowMat = (tex) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      emissive: neonColor,
      emissiveMap: tex,
      emissiveIntensity: 1.45,
      roughness: 0.25,
      metalness: 0.05,
      toneMapped: false,
    });
    glowMats.push(mat);
    return mat;
  };

  const rightMat = rightTex ? createGlowMat(rightTex) : null;
  const leftMat = leftTex ? createGlowMat(leftTex) : null;

  const backingInst = new THREE.InstancedMesh(backingGeo, metalMat, backingMatrices.length);
  backingInst.name = 'CornerChevronBackings';
  for (let i = 0; i < backingMatrices.length; i++) {
    backingInst.setMatrixAt(i, backingMatrices[i]);
  }
  backingInst.instanceMatrix.needsUpdate = true;
  backingInst.computeBoundingSphere();
  backingInst.castShadow = true;
  backingInst.receiveShadow = true;
  group.add(backingInst);

  const postsInst = new THREE.InstancedMesh(postGeo, metalMat, postMatrices.length);
  postsInst.name = 'CornerChevronPosts';
  for (let i = 0; i < postMatrices.length; i++) {
    postsInst.setMatrixAt(i, postMatrices[i]);
  }
  postsInst.instanceMatrix.needsUpdate = true;
  postsInst.computeBoundingSphere();
  postsInst.castShadow = true;
  postsInst.receiveShadow = true;
  group.add(postsInst);

  if (rightFaceMatrices.length > 0 && rightMat) {
    const rightInst = new THREE.InstancedMesh(faceGeo, rightMat, rightFaceMatrices.length);
    rightInst.name = 'CornerChevronsRight';
    for (let i = 0; i < rightFaceMatrices.length; i++) {
      rightInst.setMatrixAt(i, rightFaceMatrices[i]);
    }
    rightInst.instanceMatrix.needsUpdate = true;
    rightInst.computeBoundingSphere();
    group.add(rightInst);
  }

  if (leftFaceMatrices.length > 0 && leftMat) {
    const leftInst = new THREE.InstancedMesh(faceGeo, leftMat, leftFaceMatrices.length);
    leftInst.name = 'CornerChevronsLeft';
    for (let i = 0; i < leftFaceMatrices.length; i++) {
      leftInst.setMatrixAt(i, leftFaceMatrices[i]);
    }
    leftInst.instanceMatrix.needsUpdate = true;
    leftInst.computeBoundingSphere();
    group.add(leftInst);
  }

  if (parentGroup) {
    parentGroup.add(group);
  }

  let baseEmissive = 1.45;
  function setTimeOfDay(timeOfDay = 'day') {
    if (timeOfDay === 'night') {
      baseEmissive = 2.35;
    } else if (timeOfDay === 'sunset' || timeOfDay === 'dawn') {
      baseEmissive = 1.75;
    } else {
      baseEmissive = 1.32;
    }
    for (let i = 0; i < glowMats.length; i++) {
      glowMats[i].emissiveIntensity = baseEmissive;
    }
  }
  setTimeOfDay(options.timeOfDay || 'day');

  function update(elapsedSec = 0) {
    const pulse = 1.0 + 0.16 * Math.sin(elapsedSec * 5.0);
    const val = baseEmissive * pulse;
    for (let i = 0; i < glowMats.length; i++) {
      glowMats[i].emissiveIntensity = val;
    }
  }

  function dispose() {
    faceGeo.dispose();
    backingGeo.dispose();
    postGeo.dispose();
    metalMat.dispose();
    if (rightMat) rightMat.dispose();
    if (leftMat) leftMat.dispose();
    if (rightTex) rightTex.dispose();
    if (leftTex) leftTex.dispose();
    if (group.parent) {
      group.parent.remove(group);
    }
  }

  return {
    group,
    count: totalCount,
    setTimeOfDay,
    update,
    dispose,
  };
}
