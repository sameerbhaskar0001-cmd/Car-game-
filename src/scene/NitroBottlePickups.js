import * as THREE from 'three';
import { getSharedGltfLoader } from './PbrAssetManager.js';

/**
 * Phase 3B-1: 3D Nitro Bottle Pickups Manager (`nitro.glb` + Safe Procedural Fallback)
 *
 * - Loads uploaded `nitro.glb` via GLTFLoader, auto-centers its bounding box,
 *   and normalizes its height to ~1.45m (0.00491 world units on the 18.0m = 0.060984 road).
 * - Includes a sleek procedural metallic 3D NOS cylinder fallback only if `nitro.glb` fails to load.
 * - Spawns rotating, gently hovering Nitro Bottle pickups along open track sections
 *   (avoiding starting grid, jump ramps, and boost pads) in 3 distinct color-tinted variants
 *   with glowing ground rings:
 *     * 'cyan'   (+1 Segment / +25% charge)
 *     * 'gold'   (+2 Segments / +50% charge)
 *     * 'purple' (Full 4/4 / 100% Overdrive charge)
 * - Smart proximity culling (280m ahead / 80m behind player) for rock-solid 60-120 FPS.
 * - 12.0s respawn timer per pickup node with crisp 3D particle bursts and synthesized SFX.
 */

const WORLD_UNITS_PER_METER = 0.003388; // 18.0m road width = 0.060984 world units
const TARGET_BOTTLE_HEIGHT = 1.45 * WORLD_UNITS_PER_METER; // ~1.45m tall = 0.0049126 world units
const HOVER_BASE_LIFT = 0.34 * WORLD_UNITS_PER_METER; // ~0.34m base ground clearance
const HOVER_BOB_AMPLITUDE = 0.11 * WORLD_UNITS_PER_METER; // gentle vertical hover bob
const CULL_AHEAD_UNITS = 300.0 * WORLD_UNITS_PER_METER; // 300m ahead
const CULL_BEHIND_UNITS = 80.0 * WORLD_UNITS_PER_METER; // 80m behind
const RESPAWN_DURATION_SEC = 8.0;

const NITRO_GLB_BUNDLED_URL = new URL('../../nitro.glb', import.meta.url).href;
const NITRO_FALLBACK_GLB_BUNDLED_URL = new URL('../../nitro-1.glb', import.meta.url).href;

export const NITRO_VARIANTS = {
  cyan: {
    id: 'cyan',
    label: '+1 NITRO',
    segments: 1,
    chargeDelta: 0.25,
    primaryHex: 0x0ea5e9,
    emissiveHex: 0x0284c7,
    accentHex: 0xe0f2fe,
    ringHex: 0x38bdf8,
    cssColor: '#38bdf8',
  },
};

let cachedNormalizedGlbTemplate = null;
let glbLoadPromise = null;
let glbLoadFailed = false;

/**
 * Builds a clean procedural metallic 3D NOS bottle template normalized to `TARGET_BOTTLE_HEIGHT` (~1.45m)
 * used ONLY if `nitro.glb` fails to load.
 */
function buildProceduralNosBottleTemplate() {
  const group = new THREE.Group();
  group.name = 'ProceduralNosBottleTemplate';

  const r = TARGET_BOTTLE_HEIGHT * 0.19;
  const bodyH = TARGET_BOTTLE_HEIGHT * 0.58;

  const tankMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00a8ff,
    emissiveIntensity: 0.38,
    metalness: 0.78,
    roughness: 0.2,
  });
  tankMat.userData.isPrimaryBody = true;

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.14,
  });
  chromeMat.userData.isChromeValve = true;

  const bandMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  bandMat.userData.isAccentBand = true;

  // 1. Main cylindrical pressure vessel
  const bodyGeo = new THREE.CylinderGeometry(r, r, bodyH, 20, 1);
  const bodyMesh = new THREE.Mesh(bodyGeo, tankMat);
  bodyMesh.position.y = -TARGET_BOTTLE_HEIGHT * 0.08;
  group.add(bodyMesh);

  // 2. Rounded hemispherical shoulder dome
  const domeGeo = new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const domeMesh = new THREE.Mesh(domeGeo, tankMat);
  domeMesh.position.y = bodyMesh.position.y + bodyH * 0.5;
  group.add(domeMesh);

  // 3. Flat reinforced base foot ring
  const baseGeo = new THREE.CylinderGeometry(r * 1.03, r * 0.96, TARGET_BOTTLE_HEIGHT * 0.08, 20);
  const baseMesh = new THREE.Mesh(baseGeo, chromeMat);
  baseMesh.position.y = bodyMesh.position.y - bodyH * 0.5 - TARGET_BOTTLE_HEIGHT * 0.02;
  group.add(baseMesh);

  // 4. Glowing twin telemetry bands around tank body
  const bandGeo = new THREE.CylinderGeometry(r * 1.025, r * 1.025, TARGET_BOTTLE_HEIGHT * 0.045, 20);
  const upperBand = new THREE.Mesh(bandGeo, bandMat);
  upperBand.position.y = bodyMesh.position.y + bodyH * 0.22;
  const lowerBand = new THREE.Mesh(bandGeo, bandMat);
  lowerBand.position.y = bodyMesh.position.y - bodyH * 0.22;
  group.add(upperBand, lowerBand);

  // 5. Machined neck collar & high-flow valve stem
  const neckTopY = domeMesh.position.y + r * 0.88;
  const neckGeo = new THREE.CylinderGeometry(r * 0.34, r * 0.44, TARGET_BOTTLE_HEIGHT * 0.12, 16);
  const neckMesh = new THREE.Mesh(neckGeo, chromeMat);
  neckMesh.position.y = neckTopY;
  group.add(neckMesh);

  // 6. Top handwheel valve & side discharge nozzle
  const wheelGeo = new THREE.CylinderGeometry(r * 0.52, r * 0.52, TARGET_BOTTLE_HEIGHT * 0.055, 16);
  const wheelMesh = new THREE.Mesh(wheelGeo, bandMat);
  wheelMesh.position.y = neckTopY + TARGET_BOTTLE_HEIGHT * 0.085;
  group.add(wheelMesh);

  const nozzleGeo = new THREE.CylinderGeometry(r * 0.14, r * 0.18, r * 0.85, 12);
  nozzleGeo.rotateZ(Math.PI * 0.38);
  const nozzleMesh = new THREE.Mesh(nozzleGeo, chromeMat);
  nozzleMesh.position.set(r * 0.38, neckTopY + TARGET_BOTTLE_HEIGHT * 0.02, 0);
  group.add(nozzleMesh);

  return group;
}

/**
 * Normalizes a loaded GLTF scene so its bounding box is centered at (0, 0, 0)
 * and its upright height is exactly `TARGET_BOTTLE_HEIGHT` (~1.45m).
 */
function normalizeLoadedNitroModel(rawRoot) {
  const wrapper = new THREE.Group();
  wrapper.name = 'NormalizedNitroGlbTemplate';

  const cloned = rawRoot.clone(true);
  cloned.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(cloned);
  const size = box.getSize(new THREE.Vector3());

  // If the GLB was authored lying along X or Z, rotate it so its longest axis stands upright along +Y
  if (size.x > size.y * 1.35 && size.x >= size.z) {
    cloned.rotation.z = Math.PI * 0.5;
    cloned.updateMatrixWorld(true);
    box.setFromObject(cloned);
    box.getSize(size);
  } else if (size.z > size.y * 1.35 && size.z > size.x) {
    cloned.rotation.x = -Math.PI * 0.5;
    cloned.updateMatrixWorld(true);
    box.setFromObject(cloned);
    box.getSize(size);
  }

  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.y, size.x, size.z, 1e-5);
  const scaleFactor = TARGET_BOTTLE_HEIGHT / maxDim;

  cloned.position.set(-center.x * scaleFactor, -center.y * scaleFactor, -center.z * scaleFactor);
  cloned.scale.multiplyScalar(scaleFactor);
  wrapper.add(cloned);

  // Add two sleek emissive variant-identification collar rings around the normalized GLB
  // so Cyan (+1), Gold (+2), and Purple (4/4 Overdrive) are immediately readable from 200m+
  const ringRadius = Math.max(size.x, size.z) * scaleFactor * 0.52;
  const collarGeo = new THREE.TorusGeometry(
    Math.max(TARGET_BOTTLE_HEIGHT * 0.13, ringRadius),
    TARGET_BOTTLE_HEIGHT * 0.022,
    10,
    24
  );
  collarGeo.rotateX(Math.PI * 0.5);
  const collarMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  collarMat.userData.isAccentBand = true;

  const upperCollar = new THREE.Mesh(collarGeo, collarMat);
  upperCollar.position.y = TARGET_BOTTLE_HEIGHT * 0.14;
  const lowerCollar = new THREE.Mesh(collarGeo, collarMat);
  lowerCollar.position.y = -TARGET_BOTTLE_HEIGHT * 0.16;
  wrapper.add(upperCollar, lowerCollar);

  return wrapper;
}

/**
 * Loads `/nitro.glb` once and caches the normalized ~1.45m template.
 */
function ensureNitroGlbTemplateLoaded() {
  if (cachedNormalizedGlbTemplate) {
    return Promise.resolve(cachedNormalizedGlbTemplate);
  }
  if (glbLoadPromise) {
    return glbLoadPromise;
  }

  const loader = getSharedGltfLoader();
  const candidateUrls = [
    NITRO_GLB_BUNDLED_URL,
    '/nitro.glb',
    NITRO_FALLBACK_GLB_BUNDLED_URL,
    '/nitro-1.glb',
  ];

  glbLoadPromise = new Promise((resolve) => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= candidateUrls.length) {
        glbLoadFailed = true;
        cachedNormalizedGlbTemplate = buildProceduralNosBottleTemplate();
        resolve(cachedNormalizedGlbTemplate);
        return;
      }
      const url = candidateUrls[idx++];
      loader.load(
        url,
        (gltf) => {
          if (gltf && gltf.scene) {
            cachedNormalizedGlbTemplate = normalizeLoadedNitroModel(gltf.scene);
            resolve(cachedNormalizedGlbTemplate);
          } else {
            tryNext();
          }
        },
        undefined,
        () => {
          tryNext();
        }
      );
    };
    tryNext();
  });

  return glbLoadPromise;
}

/**
 * Clones a bottle mesh from the template and applies the variant's signature PBR metallic tint.
 */
function createVariantBottleMesh(templateRoot, variantSpec) {
  const clone = templateRoot.clone(true);
  const primaryColor = new THREE.Color(variantSpec.primaryHex);
  const emissiveColor = new THREE.Color(variantSpec.emissiveHex);
  const accentColor = new THREE.Color(variantSpec.accentHex);

  clone.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = false;
    child.receiveShadow = false;

    const srcMat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (!srcMat) return;

    if (srcMat.userData?.isAccentBand) {
      const m = srcMat.clone();
      m.color.copy(accentColor);
      child.material = m;
      return;
    }

    if (srcMat.userData?.isChromeValve) {
      const m = srcMat.clone();
      if (variantSpec.id === 'purple' || variantSpec.id === 'gold') {
        m.color.copy(accentColor);
      }
      child.material = m;
      return;
    }

    const matName = (srcMat.name || child.name || '').toLowerCase();
    const isValveOrNozzle =
      matName.includes('valve') ||
      matName.includes('nozzle') ||
      matName.includes('chrome') ||
      matName.includes('metal') ||
      matName.includes('top') ||
      matName.includes('cap');

    const nextMat = new THREE.MeshStandardMaterial({
      color: isValveOrNozzle ? accentColor : primaryColor,
      emissive: isValveOrNozzle ? primaryColor : emissiveColor,
      emissiveIntensity: isValveOrNozzle ? 0.25 : 0.48,
      metalness: isValveOrNozzle ? 0.9 : 0.76,
      roughness: isValveOrNozzle ? 0.15 : 0.2,
      map: srcMat.map || null,
      normalMap: srcMat.normalMap || null,
    });
    child.material = nextMat;
  });

  // Slight sporty arcade forward/side cant (~9 deg) so spinning silhouette looks dynamic
  clone.rotation.z = 0.16;
  return clone;
}

export function createNitroBottlePickupSystem(scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'NitroBottlePickupsRoot';
  scene.add(rootGroup);

  // Shared ground ring geometries (zero per-node geometry duplication)
  const outerRingGeo = new THREE.RingGeometry(0.00185, 0.00248, 32);
  outerRingGeo.rotateX(-Math.PI * 0.5);

  const innerDiscGeo = new THREE.CircleGeometry(0.00185, 24);
  innerDiscGeo.rotateX(-Math.PI * 0.5);

  const overdriveHaloGeo = new THREE.RingGeometry(0.00265, 0.00305, 32);
  overdriveHaloGeo.rotateX(-Math.PI * 0.5);

  let pickupNodes = [];
  let totalLength = 3.2825;
  const clusterCollectedLap = new Map();
  const clusterMissedLap = new Map();

  // Dynamic ~105m consistent Blue Nitro racing line generator:
  // Spawns visible 2-bottle & 3-bottle horizontal clusters evenly around every circuit,
  // biased toward outer corner exits and guaranteed 145m ahead of split-road jump ramps.
  const TARGET_LINE_SPACING_WU = 105.0 * WORLD_UNITS_PER_METER; // ~105m consistent cadence (zero empty stretches)
  const PRE_JUMP_CLUSTER_LEAD_WU = 145.0 * WORLD_UNITS_PER_METER; // ~145m ahead of split-road jump ramps

  function clearPickups() {
    for (let i = 0; i < pickupNodes.length; i++) {
      const node = pickupNodes[i];
      if (node.ringMat) node.ringMat.dispose();
      if (node.discMat) node.discMat.dispose();
      if (node.haloMat) node.haloMat.dispose();
      node.bottleHolder.traverse((c) => {
        if (c.isMesh && c.material) {
          if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
          else c.material.dispose();
        }
      });
    }
    while (rootGroup.children.length > 0) {
      rootGroup.remove(rootGroup.children[0]);
    }
    pickupNodes = [];
    clusterCollectedLap.clear();
    clusterMissedLap.clear();
  }

  function buildForSpline(splineData, samplePointFn, boostPads = [], jumpRamps = []) {
    clearPickups();
    if (!splineData || !Array.isArray(splineData.samples) || splineData.samples.length === 0) {
      return;
    }

    totalLength = splineData.total_length_m || 3.2825;
    const samples = splineData.samples;
    const N = samples.length;
    const startFinishIdx = Math.min(splineData.startFinishIdx ?? 1, N - 1);
    const startFinishArc = samples[startFinishIdx]?.arc_length_m || 0.0;

    // Collect forbidden arc/lateral zones (Start grid corridor, jump ramps, boost pads)
    const gridSlots = Array.isArray(splineData.gridSlots) ? splineData.gridSlots : [];
    const wrapArcDist = (a, b) =>
      Math.abs(((a - b + totalLength * 0.5) % totalLength) - totalLength * 0.5);

    const activeTemplate = cachedNormalizedGlbTemplate || buildProceduralNosBottleTemplate();

    const _leftVec = new THREE.Vector3();
    const _rotMat = new THREE.Matrix4();
    const _tanDelta = new THREE.Vector3();

    const splitGap = splineData.splitGapConfig || null;
    const contSetPiece = splineData.continuousSetPieceConfig || null;
    const wrapSignedDist = (a, b) =>
      ((a - b + totalLength * 0.5) % totalLength) - totalLength * 0.5;
    const normArc = (sVal) => ((sVal % totalLength) + totalLength) % totalLength;

    const combinedSlots = [];
    const dedicatedClusterArcs = [];
    let nextClusterId = 1;

    // 1. Guaranteed visible 3-bottle horizontal Blue Nitro line 150m ahead of every Split-Road Jump Ramp (Tracks 1–6)
    if (splitGap && typeof splitGap.gapStartS === 'number') {
      const preJumpS = normArc(splitGap.gapStartS - PRE_JUMP_CLUSTER_LEAD_WU);
      const preFrame = samplePointFn(preJumpS);
      const preHalfW = preFrame.halfWidth || 0.03727;
      const preSpan = Math.min(0.0128, Math.max(0.0068, (preHalfW - 0.0055) * 0.52));
      dedicatedClusterArcs.push(preJumpS);
      const preClusterId = nextClusterId++;
      for (const latOff of [-preSpan, 0.0, preSpan]) {
        combinedSlots.push({
          sOverride: preJumpS,
          latOffset: latOff,
          variant: 'cyan',
          isPreJump: true,
          isSetPieceSlot: true,
          clusterId: preClusterId,
        });
      }
      // Keep any closer set-piece lead-in bottles if they sit >= 55m away from the 150m cluster
      if (Array.isArray(splitGap.preJumpNitroSlots)) {
        const extraPreClusterId = nextClusterId++;
        for (let p = 0; p < splitGap.preJumpNitroSlots.length; p++) {
          const pj = splitGap.preJumpNitroSlots[p];
          if (wrapArcDist(pj.s, preJumpS) >= 0.16) {
            combinedSlots.push({
              sOverride: pj.s,
              latOffset: pj.latOffset,
              variant: 'cyan',
              isPreJump: true,
              isSetPieceSlot: true,
              clusterId: extraPreClusterId,
            });
          }
        }
      }
    }

    // 2. Preserve Step 2B continuous set-piece Blue Nitro lines (e.g., High-Line Banked Bowl / Coaster / Chicane)
    if (contSetPiece && Array.isArray(contSetPiece.setPieceNitroSlots)) {
      for (let p = 0; p < contSetPiece.setPieceNitroSlots.length; p++) {
        const sp = contSetPiece.setPieceNitroSlots[p];
        const spS = normArc(sp.s);
        dedicatedClusterArcs.push(spS);
        combinedSlots.push({
          sOverride: spS,
          latOffset: sp.latOffset,
          variant: 'cyan',
          isPreJump: false,
          isSetPieceSlot: true,
          clusterId: nextClusterId++,
        });
      }
    }

    // 3. Generate consistent ~105m spacing horizontal 2-bottle & 3-bottle Blue Nitro lines across every track
    const clusterCount = Math.max(9, Math.round(totalLength / TARGET_LINE_SPACING_WU));
    const clusterStep = totalLength / clusterCount;
    const startOffsetS = normArc(startFinishArc + 0.18); // ~53m past Start/Finish grid

    for (let c = 0; c < clusterCount; c++) {
      let baseS = normArc(startOffsetS + c * clusterStep);

      // Keep clear of start/finish line & 6-car grid corridor
      if (wrapArcDist(baseS, startFinishArc) < 0.068) continue;
      let hitsGrid = false;
      for (let g = 0; g < gridSlots.length; g++) {
        if (wrapArcDist(baseS, gridSlots[g].s) < 0.048) {
          hitsGrid = true;
          break;
        }
      }
      if (hitsGrid) continue;

      // Never place inside Split-Road Gap chasm or right on top of the split launch ramp
      if (splitGap) {
        const dFromGap = wrapSignedDist(baseS, splitGap.gapStartS);
        if (dFromGap >= -0.088 && dFromGap <= splitGap.gapLengthWu + 0.055) {
          baseS = normArc(splitGap.gapEndS + 0.075);
        }
      }

      // Skip only if a dedicated pre-jump / set-piece cluster already covers this ~42m sector
      let tooCloseToDedicated = false;
      for (let d = 0; d < dedicatedClusterArcs.length; d++) {
        if (wrapArcDist(baseS, dedicatedClusterArcs[d]) < 0.14) {
          tooCloseToDedicated = true;
          break;
        }
      }
      if (tooCloseToDedicated) continue;

      // Measure spline bend curvature to bias clusters onto outer corner exits!
      const fPrev = samplePointFn(normArc(baseS - 0.055));
      const fCurr = samplePointFn(baseS);
      const fNext = samplePointFn(normArc(baseS + 0.055));
      _tanDelta.subVectors(fNext.tangent, fPrev.tangent);
      const turnRightDot = _tanDelta.dot(fCurr.right);
      const absTurn = Math.abs(turnRightDot);

      let clusterS = baseS;
      const halfW = fCurr.halfWidth || 0.03727;
      const safeEdge = Math.max(0.0055, halfW - 0.0062);

      // Outer corner exit placement when turning (outer side is opposite turn direction: -Math.sign(turnRightDot))
      let laneCenterLat = 0.0;
      let isCornerExit = false;
      if (absTurn > 0.055) {
        isCornerExit = true;
        // Shift slightly toward corner exit & bias laterally toward the outer racing exit line
        clusterS = normArc(baseS + 0.032);
        const outerSign = turnRightDot > 0 ? -1 : 1;
        laneCenterLat = outerSign * Math.min(0.0125, safeEdge * 0.44);
      } else {
        // Gentle alternating racing line rhythm on straights
        laneCenterLat = c % 3 === 1 ? -0.0045 : c % 3 === 2 ? 0.0045 : 0.0;
      }

      // Re-verify split-gap clearance after any corner-exit shift
      if (splitGap) {
        const dFromGap2 = wrapSignedDist(clusterS, splitGap.gapStartS);
        if (dFromGap2 >= -0.095 && dFromGap2 <= splitGap.gapLengthWu + 0.060) {
          continue;
        }
      }

      // Narrow road squeeze protection (e.g., 13.5m Sky-Deck Squeeze on Track 10)
      const isNarrowDeck = halfW < 0.026;
      const useThreeBottles = !isNarrowDeck && (c % 2 === 0 || !isCornerExit);

      let offsets;
      if (useThreeBottles) {
        const spread = Math.min(0.0122, Math.max(0.0075, safeEdge * 0.42));
        const clampedCenter = THREE.MathUtils.clamp(
          laneCenterLat,
          -(safeEdge - spread),
          safeEdge - spread
        );
        offsets = [clampedCenter - spread, clampedCenter, clampedCenter + spread];
      } else {
        const halfSpread = isNarrowDeck
          ? Math.min(0.0052, safeEdge * 0.42)
          : Math.min(0.0072, safeEdge * 0.32);
        const clampedCenter = THREE.MathUtils.clamp(
          laneCenterLat,
          -(safeEdge - halfSpread),
          safeEdge - halfSpread
        );
        offsets = [clampedCenter - halfSpread, clampedCenter + halfSpread];
      }

      const rowClusterId = nextClusterId++;
      for (let b = 0; b < offsets.length; b++) {
        combinedSlots.push({
          sOverride: clusterS,
          latOffset: offsets[b],
          variant: 'cyan',
          isPreJump: false,
          isSetPieceSlot: false,
          clusterId: rowClusterId,
        });
      }
    }

    const placedPositions = [];

    for (let i = 0; i < combinedSlots.length; i++) {
      const slot = combinedSlots[i];
      const variantSpec = NITRO_VARIANTS[slot.variant] || NITRO_VARIANTS.cyan;

      let candidateS =
        typeof slot.sOverride === 'number'
          ? normArc(slot.sOverride)
          : normArc(slot.sFrac * totalLength);
      let candidateLat = slot.latOffset;

      // Ensure zero clipping with Stunt Ramps (Flat Spin 50%-width ramps & Tilted Barrel-Roll ramps):
      // If a pickup falls near a ramp along the same side of the road, shift it to the open bypass lane
      // or skip if already occupied so it NEVER clips inside a ramp mesh.
      let extraRampLiftY = 0.0;
      for (let r = 0; r < jumpRamps.length; r++) {
        const ramp = jumpRamps[r];
        const dArc = wrapArcDist(candidateS, ramp.s);
        const rampHalfL = ramp.halfLength || 0.0245;
        const rampHalfW = ramp.halfWidth || 0.0148;
        if (dArc < rampHalfL + 0.018) {
          const dLat = Math.abs(candidateLat - ramp.latOffset);
          if (dLat < rampHalfW + 0.0046) {
            const openSide = ramp.latOffset >= 0 ? -1 : 1;
            candidateLat = openSide * 0.0155;
          }
        }
      }

      // Ensure no overlap with boost pads
      for (let p = 0; p < boostPads.length; p++) {
        if (
          wrapArcDist(candidateS, boostPads[p].s) < 0.022 &&
          Math.abs(candidateLat - boostPads[p].latOffset) < 0.0045
        ) {
          candidateLat = boostPads[p].latOffset >= 0 ? -0.0052 : 0.0052;
        }
      }

      const frame = samplePointFn(candidateS);
      // Clamp lateral offset cleanly within dynamic road half-width (e.g., 13.5m Narrow Elevated Sky-Deck Squeeze on Track 10)
      const maxAllowedLat = Math.max(0.0045, (frame.halfWidth || 0.03727) - 0.0052);
      candidateLat = THREE.MathUtils.clamp(candidateLat, -maxAllowedLat, maxAllowedLat);

      // Deduplicate any two bottles that shifted onto nearly the same spot (< 2.1m apart)
      let isDuplicateSpot = false;
      for (let k = 0; k < placedPositions.length; k++) {
        if (
          wrapArcDist(candidateS, placedPositions[k].s) < 0.018 &&
          Math.abs(candidateLat - placedPositions[k].lat) < 0.0062
        ) {
          isDuplicateSpot = true;
          break;
        }
      }
      if (isDuplicateSpot) continue;
      placedPositions.push({ s: candidateS, lat: candidateLat });

      const nodeGroup = new THREE.Group();
      nodeGroup.name = `NitroPickup_${i}_${variantSpec.id}`;

      nodeGroup.position
        .copy(frame.pos)
        .addScaledVector(frame.right, candidateLat)
        .addScaledVector(frame.normal, 0.00028 + extraRampLiftY);

      _leftVec.crossVectors(frame.normal, frame.tangent).normalize();
      _rotMat.makeBasis(_leftVec, frame.normal, frame.tangent);
      nodeGroup.quaternion.setFromRotationMatrix(_rotMat);

      // Glowing Ground Ring & Soft Radial Halo Disc
      const ringMat = new THREE.MeshBasicMaterial({
        color: variantSpec.ringHex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const ringMesh = new THREE.Mesh(outerRingGeo, ringMat);
      nodeGroup.add(ringMesh);

      const discMat = new THREE.MeshBasicMaterial({
        color: variantSpec.primaryHex,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const discMesh = new THREE.Mesh(innerDiscGeo, discMat);
      nodeGroup.add(discMesh);

      let haloMat = null;
      let haloMesh = null;
      if (variantSpec.id === 'purple') {
        haloMat = new THREE.MeshBasicMaterial({
          color: variantSpec.accentHex,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        haloMesh = new THREE.Mesh(overdriveHaloGeo, haloMat);
        nodeGroup.add(haloMesh);
      }

      // Hovering & rotating 3D Nitro Bottle holder
      const bottleHolder = new THREE.Group();
      bottleHolder.position.y = HOVER_BASE_LIFT + TARGET_BOTTLE_HEIGHT * 0.5;
      const bottleMesh = createVariantBottleMesh(activeTemplate, variantSpec);
      bottleHolder.add(bottleMesh);
      nodeGroup.add(bottleHolder);

      rootGroup.add(nodeGroup);

      pickupNodes.push({
        id: `nitro_pickup_${i}`,
        index: i,
        clusterId: slot.clusterId || i + 1,
        s: candidateS,
        latOffset: candidateLat,
        variant: variantSpec,
        group: nodeGroup,
        bottleHolder,
        ringMesh,
        ringMat,
        discMesh,
        discMat,
        haloMesh,
        haloMat,
        worldPos: nodeGroup.position.clone(),
        worldNormal: frame.normal.clone(),
        respawnTimer: 0.0,
        respawnPopTimer: 0.0,
        phase: i * 1.15,
      });
    }
  }

  // Trigger asynchronous GLB load; once loaded, hot-swap any procedural fallback meshes with normalized `nitro.glb`
  ensureNitroGlbTemplateLoaded().then((loadedTemplate) => {
    if (!loadedTemplate || glbLoadFailed) return;
    for (let i = 0; i < pickupNodes.length; i++) {
      const node = pickupNodes[i];
      while (node.bottleHolder.children.length > 0) {
        const old = node.bottleHolder.children[0];
        old.traverse((c) => {
          if (c.isMesh && c.material) {
            if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
            else c.material.dispose();
          }
        });
        node.bottleHolder.remove(old);
      }
      node.bottleHolder.add(createVariantBottleMesh(loadedTemplate, node.variant));
    }
  });

  function update(dt, playerState, audioSynth, vfxManager, rivalsList = []) {
    if (!pickupNodes.length) return;
    const tSec = performance.now() * 0.001;
    const playerS = playerState.s || 0.0;
    const playerLat = playerState.lateralOffset || 0.0;
    const playerLap = playerState.lapCount || 1;
    const canCollect = !playerState.countdownLocked && !playerState.raceFinished;

    for (let i = 0; i < pickupNodes.length; i++) {
      const node = pickupNodes[i];

      // 1. Update Respawn Timer
      if (node.respawnTimer > 0) {
        node.respawnTimer = Math.max(0.0, node.respawnTimer - dt);
        if (node.respawnTimer <= 0.0) {
          node.respawnPopTimer = 0.32;
          node.bottleHolder.visible = true;
        }
      }

      const isAvailable = node.respawnTimer <= 0.0;

      // 2. Smart Proximity Culling & Complete Hide When Consumed (Zero Ghost Rings Left Behind)
      const signedArcDelta =
        ((node.s - playerS + totalLength * 0.5) % totalLength) - totalLength * 0.5;
      const isWithinCullWindow =
        signedArcDelta >= -CULL_BEHIND_UNITS && signedArcDelta <= CULL_AHEAD_UNITS;

      if (!isAvailable) {
        // Completely invisible until respawn — neither bottle nor ground ring stays visible
        if (node.group.visible) node.group.visible = false;
        continue;
      }

      // 3. Hover, Rotation & Ground Ring Pulse Animation (only when available & within visual cull window)
      if (!isWithinCullWindow) {
        if (node.group.visible) node.group.visible = false;
      } else {
        if (!node.group.visible) node.group.visible = true;
        node.bottleHolder.visible = true;
        node.bottleHolder.rotation.y = tSec * 2.4 + node.phase;
        const bobOffset = Math.sin(tSec * 3.4 + node.phase) * HOVER_BOB_AMPLITUDE;
        node.bottleHolder.position.y = HOVER_BASE_LIFT + TARGET_BOTTLE_HEIGHT * 0.5 + bobOffset;

        if (node.respawnPopTimer > 0) {
          node.respawnPopTimer = Math.max(0.0, node.respawnPopTimer - dt);
          const popScale = THREE.MathUtils.clamp(1.0 - node.respawnPopTimer / 0.32, 0.08, 1.0);
          node.bottleHolder.scale.setScalar(popScale);
        } else {
          node.bottleHolder.scale.setScalar(1.0);
        }

        const ringPulse = 1.0 + 0.08 * Math.sin(tSec * 5.2 + node.phase);
        node.ringMesh.scale.setScalar(ringPulse);
        node.ringMat.opacity = 0.85 + 0.15 * Math.sin(tSec * 5.2 + node.phase);
        node.discMat.opacity = 0.24 + 0.08 * Math.sin(tSec * 5.2 + node.phase);
        if (node.haloMesh && node.haloMat) {
          node.haloMesh.scale.setScalar(2.0 - ringPulse);
          node.haloMat.opacity = 0.78 + 0.20 * Math.cos(tSec * 6.5 + node.phase);
        }
      }

      // 4. Player Pickup Collection Check & Real Missed-Cluster Telemetry
      if (canCollect) {
        // Track when player drives cleanly past an available Blue Nitro cluster without grabbing any bottle from it
        if (
          signedArcDelta < -0.028 &&
          signedArcDelta > -0.11 &&
          (playerState.speed || 0.0) > 0.045 &&
          clusterCollectedLap.get(node.clusterId) !== playerLap &&
          clusterMissedLap.get(node.clusterId) !== playerLap
        ) {
          clusterMissedLap.set(node.clusterId, playerLap);
          playerState.raceMissedNitroCount = (playerState.raceMissedNitroCount || 0) + 1;
        }

        const absDS = Math.abs(signedArcDelta);
        const absDLat = Math.abs(playerLat - node.latOffset);
        const hopH = playerState.hopHeight || 0.0;

        if (absDS < 0.0172 && absDLat < 0.0070 && hopH < 0.0085) {
          node.respawnTimer = RESPAWN_DURATION_SEC;
          node.bottleHolder.visible = false;
          node.group.visible = false;
          clusterCollectedLap.set(node.clusterId, playerLap);

          // Every blue Nitro bottle adds exactly +1 segment (+0.25) toward the 4-segment Nitro tank
          playerState.boostCharge = Math.min(
            1.0,
            (playerState.boostCharge || 0.0) + node.variant.chargeDelta
          );
          playerState.raceCollectedNitroCount = (playerState.raceCollectedNitroCount || 0) + 1;

          playerState.lastNitroPickupVariant = node.variant.id;
          playerState.lastNitroPickupTimer = 0.95;

          // Spawn 3D particle burst at bottle position
          if (vfxManager && vfxManager.spawnNitroPickupBurst) {
            vfxManager.spawnNitroPickupBurst(
              node.worldPos,
              node.worldNormal,
              node.variant.primaryHex,
              node.variant.accentHex
            );
          }

          // Synthesized whoosh/chime pickup SFX
          if (audioSynth && audioSynth.playNitroBottlePickup) {
            audioSynth.playNitroBottlePickup(node.variant.id);
          } else if (audioSynth && audioSynth.playNitroBoost) {
            audioSynth.playNitroBoost();
          }
          continue;
        }

        // 5. AI Rival Blue Nitro Bottle Pickup Check:
        // When ANY rival grabs a bottle, immediately consume and hide it cleanly until respawn!
        if (Array.isArray(rivalsList) && rivalsList.length > 0) {
          for (let rIdx = 0; rIdx < rivalsList.length; rIdx++) {
            const rival = rivalsList[rIdx];
            if (
              !rival ||
              rival.eliminated ||
              (rival.wreckTimer || 0) > 0 ||
              (rival.spinoutTimer || 0) > 0 ||
              (rival.nitroSegments || 0) >= 4
            ) {
              continue;
            }
            const rivalSignedDelta =
              ((node.s - rival.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;
            const rAbsDS = Math.abs(rivalSignedDelta);
            const rAbsDLat = Math.abs((rival.lateralOffset || 0) - node.latOffset);
            if (rAbsDS < 0.0132 && rAbsDLat < 0.0056 && (rival.hopHeight || 0) < 0.0065) {
              node.respawnTimer = RESPAWN_DURATION_SEC;
              node.bottleHolder.visible = false;
              node.group.visible = false;
              rival.nitroSegments = Math.min(4, (rival.nitroSegments || 0) + 1);
              if (vfxManager && vfxManager.spawnNitroPickupBurst && isWithinCullWindow) {
                vfxManager.spawnNitroPickupBurst(
                  node.worldPos,
                  node.worldNormal,
                  node.variant.primaryHex,
                  node.variant.accentHex
                );
              }
              break;
            }
          }
        }
      }
    }
  }

  function reset() {
    clusterCollectedLap.clear();
    clusterMissedLap.clear();
    for (let i = 0; i < pickupNodes.length; i++) {
      pickupNodes[i].respawnTimer = 0.0;
      pickupNodes[i].respawnPopTimer = 0.0;
      pickupNodes[i].bottleHolder.visible = true;
      pickupNodes[i].bottleHolder.scale.setScalar(1.0);
      pickupNodes[i].group.visible = true;
    }
  }

  function dispose() {
    clearPickups();
    outerRingGeo.dispose();
    innerDiscGeo.dispose();
    overdriveHaloGeo.dispose();
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  return {
    rootGroup,
    getPickupNodes: () => pickupNodes,
    buildForSpline,
    update,
    reset,
    dispose,
  };
}
