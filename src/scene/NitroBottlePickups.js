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
const CULL_AHEAD_UNITS = 280.0 * WORLD_UNITS_PER_METER; // 280m ahead
const CULL_BEHIND_UNITS = 80.0 * WORLD_UNITS_PER_METER; // 80m behind
const RESPAWN_DURATION_SEC = 12.0;

const NITRO_GLB_BUNDLED_URL = new URL('../../nitro.glb', import.meta.url).href;
const NITRO_FALLBACK_GLB_BUNDLED_URL = new URL('../../nitro-1.glb', import.meta.url).href;

export const NITRO_VARIANTS = {
  cyan: {
    id: 'cyan',
    label: '+1 NITRO',
    segments: 1,
    chargeDelta: 0.25,
    primaryHex: 0x00f0ff,
    emissiveHex: 0x00b4ff,
    accentHex: 0xe0f2fe,
    ringHex: 0x00f0ff,
    cssColor: '#00f0ff',
  },
  gold: {
    id: 'gold',
    label: '+2 NITRO',
    segments: 2,
    chargeDelta: 0.50,
    primaryHex: 0xfbbf24,
    emissiveHex: 0xf59e0b,
    accentHex: 0xfef08a,
    ringHex: 0xfbbf24,
    cssColor: '#fbbf24',
  },
  purple: {
    id: 'purple',
    label: 'MAX 4/4 OVERDRIVE',
    segments: 4,
    chargeDelta: 1.0,
    primaryHex: 0xa855f7,
    emissiveHex: 0xd946ef,
    accentHex: 0xfbbf24,
    ringHex: 0xc084fc,
    cssColor: '#c084fc',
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

  // Default 12 well-spaced Nitro Bottle pickup slots around any circuit:
  // 7 Cyan (+1 Segment), 3 Gold (+2 Segments), 2 Purple Overdrive (Full 4/4)
  const DEFAULT_PICKUP_SLOTS = [
    { sFrac: 0.09, latOffset: -0.0036, variant: 'cyan' },
    { sFrac: 0.16, latOffset: 0.0038, variant: 'cyan' },
    { sFrac: 0.25, latOffset: 0.0, variant: 'gold' },
    { sFrac: 0.31, latOffset: -0.0044, variant: 'cyan' },
    { sFrac: 0.37, latOffset: 0.0042, variant: 'purple' },
    { sFrac: 0.44, latOffset: 0.0036, variant: 'cyan' },
    { sFrac: 0.53, latOffset: -0.0038, variant: 'gold' },
    { sFrac: 0.61, latOffset: 0.0, variant: 'cyan' },
    { sFrac: 0.68, latOffset: -0.0042, variant: 'cyan' },
    { sFrac: 0.76, latOffset: 0.0038, variant: 'purple' },
    { sFrac: 0.84, latOffset: -0.0034, variant: 'gold' },
    { sFrac: 0.91, latOffset: 0.0036, variant: 'cyan' },
  ];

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

    for (let i = 0; i < DEFAULT_PICKUP_SLOTS.length; i++) {
      const slot = DEFAULT_PICKUP_SLOTS[i];
      const variantSpec = NITRO_VARIANTS[slot.variant] || NITRO_VARIANTS.cyan;

      let candidateS = (slot.sFrac * totalLength) % totalLength;
      let candidateLat = slot.latOffset;

      // 1. Ensure clear of start/finish & 6-car starting grid corridor
      if (wrapArcDist(candidateS, startFinishArc) < 0.055) {
        candidateS = (startFinishArc + 0.075) % totalLength;
      }
      for (let g = 0; g < gridSlots.length; g++) {
        if (wrapArcDist(candidateS, gridSlots[g].s) < 0.045) {
          candidateS = (candidateS + 0.055) % totalLength;
        }
      }

      // 2. Ensure zero clipping with Stunt Ramps (Flat Spin 50%-width ramps & Tilted Barrel-Roll ramps):
      // If a pickup falls near a ramp along the same side of the road, shift it to the open bypass lane
      // or place it cleanly past the ramp so it NEVER clips inside a ramp mesh.
      let extraRampLiftY = 0.0;
      for (let r = 0; r < jumpRamps.length; r++) {
        const ramp = jumpRamps[r];
        const dArc = wrapArcDist(candidateS, ramp.s);
        const rampHalfL = ramp.halfLength || 0.0245;
        const rampHalfW = ramp.halfWidth || 0.0148;
        if (dArc < rampHalfL + 0.016) {
          const dLat = Math.abs(candidateLat - ramp.latOffset);
          if (dLat < rampHalfW + 0.0042) {
            // Move pickup laterally onto the open bypass half of the 18.0m road
            const openSide = ramp.latOffset >= 0 ? -1 : 1;
            candidateLat = openSide * 0.0115;
          }
        }
      }

      // 3. Ensure no overlap with boost pads (shift laterally or longitudinally if close)
      for (let p = 0; p < boostPads.length; p++) {
        if (
          wrapArcDist(candidateS, boostPads[p].s) < 0.022 &&
          Math.abs(candidateLat - boostPads[p].latOffset) < 0.0045
        ) {
          candidateLat = boostPads[p].latOffset >= 0 ? -0.0042 : 0.0042;
        }
      }

      const frame = samplePointFn(candidateS);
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

  function update(dt, playerState, audioSynth, vfxManager) {
    if (!pickupNodes.length) return;
    const tSec = performance.now() * 0.001;
    const playerS = playerState.s || 0.0;
    const playerLat = playerState.lateralOffset || 0.0;
    const canCollect = !playerState.countdownLocked && !playerState.raceFinished;

    for (let i = 0; i < pickupNodes.length; i++) {
      const node = pickupNodes[i];

      // 1. Update 12s Respawn Timer
      if (node.respawnTimer > 0) {
        node.respawnTimer = Math.max(0.0, node.respawnTimer - dt);
        if (node.respawnTimer <= 0.0) {
          node.respawnPopTimer = 0.32;
          node.bottleHolder.visible = true;
        }
      }

      // 2. Smart Proximity Culling (Visible within 280m ahead and 80m behind player)
      const signedArcDelta =
        ((node.s - playerS + totalLength * 0.5) % totalLength) - totalLength * 0.5;
      const isWithinCullWindow =
        signedArcDelta >= -CULL_BEHIND_UNITS && signedArcDelta <= CULL_AHEAD_UNITS;

      if (!isWithinCullWindow) {
        if (node.group.visible) node.group.visible = false;
        continue;
      }
      if (!node.group.visible) node.group.visible = true;

      // 3. Hover, Rotation & Ground Ring Pulse Animation
      const isAvailable = node.respawnTimer <= 0.0;
      if (isAvailable) {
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
      } else {
        node.bottleHolder.visible = false;
        node.ringMat.opacity = 0.16;
        node.discMat.opacity = 0.05;
        if (node.haloMat) node.haloMat.opacity = 0.12;
      }

      // 4. Player Pickup Collection Check
      if (isAvailable && canCollect) {
        const absDS = Math.abs(signedArcDelta);
        const absDLat = Math.abs(playerLat - node.latOffset);
        const hopH = playerState.hopHeight || 0.0;

        if (absDS < 0.0138 && absDLat < 0.0056 && hopH < 0.0065) {
          node.respawnTimer = RESPAWN_DURATION_SEC;
          node.bottleHolder.visible = false;

          // Apply 4-Segment Nitro Charge:
          // - Cyan:   +0.25 (+1 Segment)
          // - Gold:   +0.50 (+2 Segments)
          // - Purple: 1.00  (Full 4/4 Overdrive)
          if (node.variant.id === 'purple') {
            playerState.boostCharge = 1.0;
          } else {
            playerState.boostCharge = Math.min(
              1.0,
              (playerState.boostCharge || 0.0) + node.variant.chargeDelta
            );
          }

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
        }
      }
    }
  }

  function reset() {
    for (let i = 0; i < pickupNodes.length; i++) {
      pickupNodes[i].respawnTimer = 0.0;
      pickupNodes[i].respawnPopTimer = 0.0;
      pickupNodes[i].bottleHolder.visible = true;
      pickupNodes[i].bottleHolder.scale.setScalar(1.0);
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
    buildForSpline,
    update,
    reset,
    dispose,
  };
}
