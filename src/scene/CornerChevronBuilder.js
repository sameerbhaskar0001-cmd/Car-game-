import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Freestanding, High-Luminance Asphalt-Style 3D Corner Warning Chevrons (`> > >` / `< < <`).
 *
 * - ZERO rectangular backing board: each chevron unit is a trio of large, freestanding 3D extruded
 *   chevron arrow blades mounted on slim rear support posts with open air between and around the arrows.
 * - Dual-layer 3D luminous geometry:
 *     1) Saturated outer neon 3D chevron body (beveled ExtrudeGeometry, toneMapped: false)
 *     2) Blazing white-hot inner 3D chevron core protruding slightly from the neon body for intense
 *        Asphalt-style glow and 200+ KMH legibility day or night.
 * - Rendered across the entire circuit in just 5 InstancedMesh draw calls for rock-solid 60-120 FPS.
 */

function normalizeForMerge(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position.clone());
  out.setAttribute('normal', g.attributes.normal.clone());
  g.dispose();
  return out;
}

function mergeGeoList(geos) {
  const norm = geos.map((g) => normalizeForMerge(g));
  const merged = mergeGeometries(norm, false);
  for (const n of norm) n.dispose();
  for (const g of geos) g.dispose();
  return merged;
}

/**
 * Builds a single 2D chevron arrow `THREE.Shape` centered at (cx, cy).
 * direction = +1 => `>` (points right in local +X)
 * direction = -1 => `<` (points left in local -X)
 */
function createSingleChevronShape(cx, cy, chevW, chevH, thickness, direction) {
  const halfH = chevH * 0.5;
  const tipX = cx + direction * (chevW * 0.52);
  const backX = cx - direction * (chevW * 0.48);
  const innerTipX = tipX - direction * thickness;
  const innerBackX = backX - direction * thickness;

  const shape = new THREE.Shape();
  if (direction > 0) {
    // Counter-clockwise winding for `>`
    shape.moveTo(backX, cy - halfH);
    shape.lineTo(tipX, cy);
    shape.lineTo(backX, cy + halfH);
    shape.lineTo(innerBackX, cy + halfH);
    shape.lineTo(innerTipX, cy);
    shape.lineTo(innerBackX, cy - halfH);
  } else {
    // Counter-clockwise winding for `<`
    shape.moveTo(backX, cy + halfH);
    shape.lineTo(tipX, cy);
    shape.lineTo(backX, cy - halfH);
    shape.lineTo(innerBackX, cy - halfH);
    shape.lineTo(innerTipX, cy);
    shape.lineTo(innerBackX, cy + halfH);
  }
  shape.closePath();
  return shape;
}

/**
 * Creates the 3D freestanding chevron trio geometries (`outerNeonGeo` and `innerCoreGeo`)
 * for either right-pointing (`direction = +1`) or left-pointing (`direction = -1`) chevrons,
 * plus the minimalist rear mounting frame (`supportFrameGeo`) with ZERO backing board.
 */
function createFreestandingChevronGeometries(direction = 1, scale = 1.0, centerY = 0.0056) {
  const spacingX = 0.0045 * scale;
  const centersX = [-spacingX, 0.0, spacingX];

  // Large, bold Asphalt-style chevron dimensions (~2.0m tall arrows, ~4.3m total trio span)
  const outerW = 0.0036 * scale;
  const outerH = 0.0068 * scale;
  const outerThick = 0.00142 * scale;
  const outerDepth = 0.00082 * scale;

  const coreW = 0.0031 * scale;
  const coreH = 0.0056 * scale;
  const coreThick = 0.00064 * scale;
  const coreDepth = 0.00114 * scale;

  const outerParts = [];
  const coreParts = [];

  for (let i = 0; i < centersX.length; i++) {
    const cx = centersX[i];

    const outerShape = createSingleChevronShape(cx, centerY, outerW, outerH, outerThick, direction);
    const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: outerDepth,
      bevelEnabled: true,
      bevelThickness: 0.00018 * scale,
      bevelSize: 0.00015 * scale,
      bevelSegments: 2,
    });
    outerGeo.translate(0, 0, -outerDepth * 0.5);
    outerParts.push(outerGeo);

    const coreCenterX = cx - direction * (0.00014 * scale);
    const coreShape = createSingleChevronShape(
      coreCenterX,
      centerY,
      coreW,
      coreH,
      coreThick,
      direction
    );
    const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
      depth: coreDepth,
      bevelEnabled: true,
      bevelThickness: 0.00010 * scale,
      bevelSize: 0.00009 * scale,
      bevelSegments: 1,
    });
    coreGeo.translate(0, 0, -coreDepth * 0.5);
    coreParts.push(coreGeo);
  }

  return {
    outerNeonGeo: mergeGeoList(outerParts),
    innerCoreGeo: mergeGeoList(coreParts),
  };
}

function createMinimalRearSupportFrameGeo(scale = 1.0, centerY = 0.0056) {
  const spacingX = 0.0045 * scale;
  const postBottomY = -0.0022 * scale;
  const postTopY = centerY + 0.0004 * scale;
  const postH = postTopY - postBottomY;
  const postMidY = (postBottomY + postTopY) * 0.5;
  const rearZ = -0.00068 * scale;

  const frameParts = [];

  // Two slender ground posts behind the left & right chevron arrows
  for (const px of [-spacingX, spacingX]) {
    const post = new THREE.CylinderGeometry(0.00028 * scale, 0.00038 * scale, postH, 7);
    post.translate(px, postMidY, rearZ);
    frameParts.push(post);
  }

  // Single slim horizontal rear spine bar linking the 3 freestanding arrows at mid-height
  const barLen = spacingX * 2.12;
  const bar = new THREE.CylinderGeometry(0.00024 * scale, 0.00024 * scale, barLen, 7);
  bar.rotateZ(Math.PI * 0.5);
  bar.translate(0, centerY, rearZ);
  frameParts.push(bar);

  // Short rear standoffs attaching each freestanding chevron vertex to the rear spine bar
  for (const cx of [-spacingX, 0.0, spacingX]) {
    const standoff = new THREE.BoxGeometry(0.00045 * scale, 0.00045 * scale, 0.00055 * scale);
    standoff.translate(cx, centerY, rearZ * 0.55);
    frameParts.push(standoff);
  }

  return mergeGeoList(frameParts);
}

/**
 * Builds instanced freestanding glowing `> > >` / `< < <` corner warning chevrons
 * along the outer shoulder before and through sharp bends & hairpins.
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
  const neonHex = options.neonHex || (isCity ? '#00f5ff' : '#ff9e00');
  const coreHex = isCity ? '#e6ffff' : '#fff8e1';
  const turnThreshold = typeof options.turnThreshold === 'number' ? options.turnThreshold : 0.088;
  const shoulderExtra = typeof options.shoulderExtra === 'number' ? options.shoulderExtra : 0.0048;
  const panelScale = typeof options.panelScale === 'number' ? options.panelScale : 1.12;
  const startFinishIdx = splineData?.startFinishIdx ?? 1;

  // 1. Compute smoothed signed horizontal turn rate along the closed spline
  // Convention in WorldTrackRegistry: right = cross(tangent, up)
  //   signedTurn > 0 => RIGHT TURN (outer barrier on LEFT: outerSide = -1, display `> > >`)
  //   signedTurn < 0 => LEFT TURN  (outer barrier on RIGHT: outerSide = +1, display `< < <`)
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
        if (runLen >= 5) {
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

  // 3. Collect placement matrices along the outer shoulder (starting ahead of turn-in!)
  const rightMatrices = [];
  const leftMatrices = [];
  const frameMatrices = [];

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

  const placedIndices = new Set();
  const leadInSteps = Math.max(8, Math.round(N * 0.011));
  const spacingSteps = Math.max(6, Math.round(N * 0.0085));

  for (let c = 0; c < corners.length; c++) {
    const corner = corners[c];
    const outerSide = corner.dir > 0 ? -1 : 1; // Right turn -> outer shoulder on LEFT (-1)
    const firstStep = corner.startStep - leadInSteps;
    const lastStep = Math.max(firstStep + spacingSteps * 2, corner.endStep - 2);
    let countForCorner = 0;

    for (let st = firstStep; st <= lastStep && countForCorner < 8; st += spacingSteps) {
      const sampleIdx = (((seamIdx + st) % N) + N) % N;

      // Never overlap the Start/Finish gantry pillars or spawn inside enclosed mountain tunnels
      const distToStart = Math.min(
        Math.abs(sampleIdx - startFinishIdx),
        N - Math.abs(sampleIdx - startFinishIdx)
      );
      if (distToStart < 18) continue;

      const s = samples[sampleIdx];
      if (s.landmarkZone === 'tunnel') continue;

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

      // Right-handed facing basis [colX = _right, colY = _up, colZ = -_fwd] (det = +1)
      // Front face (+Z) faces oncoming traffic (-_fwd), and +X maps to driver's RIGHT (+_right)
      // so `> > >` points right and `< < <` points left!
      _colX.copy(_right);
      _colZ.copy(_fwd).negate();
      _rotMat.makeBasis(_colX, _up, _colZ);
      _quat.setFromRotationMatrix(_rotMat);

      // 13-degree inward toe-in toward oncoming road centerline for maximum readability at 220+ KMH
      _toeQuat.setFromAxisAngle(_up, -outerSide * 0.22);
      _quat.premultiply(_toeQuat);

      _mat.compose(_pos, _quat, _scaleOne);
      const mClone = _mat.clone();
      frameMatrices.push(mClone);
      if (corner.dir > 0) {
        rightMatrices.push(mClone);
      } else {
        leftMatrices.push(mClone);
      }
    }
  }

  const totalCount = rightMatrices.length + leftMatrices.length;
  if (totalCount === 0) return noopApi;

  // 4. Build Freestanding 3D Chevron Trio Geometries & Luminous Asphalt-Style Materials
  const centerY = 0.0056 * panelScale;
  const rightGeos =
    rightMatrices.length > 0
      ? createFreestandingChevronGeometries(1, panelScale, centerY)
      : null;
  const leftGeos =
    leftMatrices.length > 0
      ? createFreestandingChevronGeometries(-1, panelScale, centerY)
      : null;
  const frameGeo = createMinimalRearSupportFrameGeo(panelScale, centerY);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.42,
    metalness: 0.82,
    envMapIntensity: 0.9,
  });

  const neonColor = new THREE.Color(neonHex);
  const coreColor = new THREE.Color(coreHex);

  const neonBodyMat = new THREE.MeshStandardMaterial({
    color: neonColor,
    emissive: neonColor,
    emissiveIntensity: 2.65,
    roughness: 0.16,
    metalness: 0.08,
    toneMapped: false,
  });

  const whiteHotCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: coreColor,
    emissiveIntensity: 3.65,
    roughness: 0.10,
    metalness: 0.04,
    toneMapped: false,
  });

  // Minimalist rear posts & tie-bar (NO backing board!)
  const postsInst = new THREE.InstancedMesh(frameGeo, metalMat, frameMatrices.length);
  postsInst.name = 'CornerChevronPosts';
  for (let i = 0; i < frameMatrices.length; i++) {
    postsInst.setMatrixAt(i, frameMatrices[i]);
  }
  postsInst.instanceMatrix.needsUpdate = true;
  postsInst.computeBoundingSphere();
  postsInst.castShadow = true;
  postsInst.receiveShadow = true;
  group.add(postsInst);

  if (rightMatrices.length > 0 && rightGeos) {
    const rightNeonInst = new THREE.InstancedMesh(
      rightGeos.outerNeonGeo,
      neonBodyMat,
      rightMatrices.length
    );
    rightNeonInst.name = 'CornerChevronsRight';
    const rightCoreInst = new THREE.InstancedMesh(
      rightGeos.innerCoreGeo,
      whiteHotCoreMat,
      rightMatrices.length
    );
    rightCoreInst.name = 'CornerChevronsRightCore';

    for (let i = 0; i < rightMatrices.length; i++) {
      rightNeonInst.setMatrixAt(i, rightMatrices[i]);
      rightCoreInst.setMatrixAt(i, rightMatrices[i]);
    }
    rightNeonInst.instanceMatrix.needsUpdate = true;
    rightNeonInst.computeBoundingSphere();
    rightCoreInst.instanceMatrix.needsUpdate = true;
    rightCoreInst.computeBoundingSphere();
    group.add(rightNeonInst);
    group.add(rightCoreInst);
  }

  if (leftMatrices.length > 0 && leftGeos) {
    const leftNeonInst = new THREE.InstancedMesh(
      leftGeos.outerNeonGeo,
      neonBodyMat,
      leftMatrices.length
    );
    leftNeonInst.name = 'CornerChevronsLeft';
    const leftCoreInst = new THREE.InstancedMesh(
      leftGeos.innerCoreGeo,
      whiteHotCoreMat,
      leftMatrices.length
    );
    leftCoreInst.name = 'CornerChevronsLeftCore';

    for (let i = 0; i < leftMatrices.length; i++) {
      leftNeonInst.setMatrixAt(i, leftMatrices[i]);
      leftCoreInst.setMatrixAt(i, leftMatrices[i]);
    }
    leftNeonInst.instanceMatrix.needsUpdate = true;
    leftNeonInst.computeBoundingSphere();
    leftCoreInst.instanceMatrix.needsUpdate = true;
    leftCoreInst.computeBoundingSphere();
    group.add(leftNeonInst);
    group.add(leftCoreInst);
  }

  if (parentGroup) {
    parentGroup.add(group);
  }

  let baseBodyEmissive = 2.65;
  let baseCoreEmissive = 3.65;

  function setTimeOfDay(timeOfDay = 'day') {
    if (timeOfDay === 'night') {
      baseBodyEmissive = 3.65;
      baseCoreEmissive = 4.85;
    } else if (timeOfDay === 'sunset' || timeOfDay === 'dawn') {
      baseBodyEmissive = 3.05;
      baseCoreEmissive = 4.15;
    } else {
      baseBodyEmissive = 2.55;
      baseCoreEmissive = 3.55;
    }
    neonBodyMat.emissiveIntensity = baseBodyEmissive;
    whiteHotCoreMat.emissiveIntensity = baseCoreEmissive;
  }
  setTimeOfDay(options.timeOfDay || 'day');

  function update(elapsedSec = 0) {
    const pulse = 1.0 + 0.24 * Math.sin(elapsedSec * 6.2);
    neonBodyMat.emissiveIntensity = baseBodyEmissive * pulse;
    whiteHotCoreMat.emissiveIntensity = baseCoreEmissive * (1.0 + 0.28 * Math.sin(elapsedSec * 6.2 + 0.35));
  }

  function dispose() {
    frameGeo.dispose();
    if (rightGeos) {
      rightGeos.outerNeonGeo.dispose();
      rightGeos.innerCoreGeo.dispose();
    }
    if (leftGeos) {
      leftGeos.outerNeonGeo.dispose();
      leftGeos.innerCoreGeo.dispose();
    }
    metalMat.dispose();
    neonBodyMat.dispose();
    whiteHotCoreMat.dispose();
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
