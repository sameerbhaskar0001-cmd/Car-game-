import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Single-Story Village-Style Houses ("Gaon" Rural Cottages) Builder for Chase Master.
 *
 * Design & Mobile 60-120 FPS Architecture:
 *  - Populates open roadside fields safely outside the 18.0m asphalt + 1.5m dirt shoulders
 *    + outer guardrails (strict clearance >= halfW + 0.048 world units, outside all landmarks).
 *  - Groups 45-60 single-story rural cottages into 8-12 organic village clusters (hamlets).
 *  - Authentic 1-floor rural vernacular:
 *      * Plastered/brick walls (warm cream, terracotta, ochre, whitewash) with stone plinth
 *      * Sloped overhanging clay-tiled/terracotta gable roofs + pitched front veranda roof
 *      * Wooden veranda columns, front door, shuttered window frames & rooftop chimney/vent
 *      * Warm glowing windows + porch lantern (especially atmospheric at sunset, dusk & night)
 *      * Low rural courtyard compound wall with entrance gate posts
 *  - Rendered via 6 shared InstancedMeshes (6 total draw calls for all 45-60 cottages!).
 *  - Exposes `registerVillageHouseGlbPrototype(glbObject3D)` so custom `.glb` house models
 *    can be swapped in seamlessly in the future without changing world-builder call sites.
 */

let registeredGlbHousePrototype = null;

/**
 * Optional modular hook to register a pre-loaded `.glb` single-story cottage prototype
 * (cloned and placed at validated hamlet transforms if registered).
 */
export function registerVillageHouseGlbPrototype(glbObject3D) {
  registeredGlbHousePrototype = glbObject3D || null;
}

function normalizeGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position.clone());
  out.setAttribute('normal', g.attributes.normal.clone());
  out.setAttribute('uv', g.attributes.uv.clone());
  g.dispose();
  return out;
}

function mergeClean(parts) {
  if (!parts || parts.length === 0) return null;
  const norm = parts.map((p) => normalizeGeo(p));
  const merged = mergeGeometries(norm, false);
  for (const n of norm) n.dispose();
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Procedural terracotta clay roof tile texture (SRGBColorSpace, crisp horizontal tile courses).
 */
function createTerracottaTileTexture() {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#a8482c';
  ctx.fillRect(0, 0, w, h);

  const rows = 10;
  const cols = 12;
  const rowH = h / rows;
  const colW = w / cols;

  let rng = 13579246;
  const nextRand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    const xOff = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x0 = c * colW + xOff;
      const tone = nextRand();
      const red = Math.round(156 + tone * 34);
      const grn = Math.round(62 + tone * 24);
      const blu = Math.round(38 + tone * 16);
      const grad = ctx.createLinearGradient(x0, y0, x0, y0 + rowH);
      grad.addColorStop(0.0, `rgb(${Math.min(255, red + 16)}, ${Math.min(255, grn + 10)}, ${Math.min(255, blu + 8)})`);
      grad.addColorStop(0.75, `rgb(${red}, ${grn}, ${blu})`);
      grad.addColorStop(1.0, `rgb(${Math.max(40, red - 34)}, ${Math.max(20, grn - 20)}, ${Math.max(12, blu - 14)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x0 + 1, y0 + 1, colW - 2, rowH - 2);

      // Subtle curved tile ridge highlight
      ctx.fillStyle = 'rgba(255, 224, 194, 0.14)';
      ctx.fillRect(x0 + colW * 0.35, y0 + 2, colW * 0.28, rowH - 4);
    }
    // Horizontal course overlap shadow
    ctx.fillStyle = 'rgba(42, 16, 10, 0.36)';
    ctx.fillRect(0, y0 + rowH - 2, w, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 2.0);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural plastered rural brick/stucco wall texture (light neutral base tinted by instanceColor).
 */
function createPlasterWallTexture() {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ece6db';
  ctx.fillRect(0, 0, w, h);

  let rng = 98765432;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const grain = ((rng >>> 24) / 255 - 0.5) * 14;
    d[i + 0] = Math.max(180, Math.min(255, 236 + grain));
    d[i + 1] = Math.max(175, Math.min(255, 230 + grain));
    d[i + 2] = Math.max(168, Math.min(255, 219 + grain));
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // Subtle lower weathered dado band + faint exposed rural brick patches
  const dadoGrad = ctx.createLinearGradient(0, h * 0.72, 0, h);
  dadoGrad.addColorStop(0.0, 'rgba(108, 86, 66, 0.0)');
  dadoGrad.addColorStop(1.0, 'rgba(108, 86, 66, 0.24)');
  ctx.fillStyle = dadoGrad;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  ctx.fillStyle = 'rgba(130, 94, 72, 0.10)';
  for (let row = 0; row < 14; row++) {
    const y = Math.round(row * (h / 14));
    ctx.fillRect(0, y, w, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the 6 merged sub-geometries of a single-story rural "Gaon" cottage in world-scale units
 * (1.0m = 0.003388 world units -> ~7.6m wide x 6.0m deep x 3.1m wall height, 5.0m ridge peak).
 * Front veranda faces +Z.
 */
function buildSingleStoryCottagePartGeometries() {
  // Real-world proportions scaled to Chase Master's 0.003388 world-units/meter scale
  const bodyW = 0.0246; // ~7.25m wide
  const bodyD = 0.0176; // ~5.20m deep
  const wallH = 0.0102; // ~3.00m single-story ceiling height
  const plinthH = 0.0018;
  const plinthSink = 0.0052; // extends deep into terrain so hillside houses never float!
  const porchD = 0.0068; // ~2.0m front veranda depth

  // 1. Plastered / Brick Walls + Triangular Gable End Walls + Courtyard Compound Wall
  const wallParts = [];

  const mainBody = new THREE.BoxGeometry(bodyW, wallH, bodyD);
  mainBody.translate(0, plinthH + wallH * 0.5, -porchD * 0.25);
  wallParts.push(mainBody);

  // Triangular gable end walls (left & right along X, closing the sloped gable roof cleanly)
  const gableH = 0.0066;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-bodyD * 0.5, 0);
  gableShape.lineTo(bodyD * 0.5, 0);
  gableShape.lineTo(0, gableH);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: bodyW - 0.0004,
    bevelEnabled: false,
  });
  gableGeo.rotateY(Math.PI * 0.5);
  gableGeo.translate(-(bodyW - 0.0004) * 0.5, plinthH + wallH - 0.0002, -porchD * 0.25);
  wallParts.push(gableGeo);

  // Small attached side storage/kitchen annex (makes silhouette organic, never a plain box!)
  const annexW = 0.0086;
  const annexH = 0.0076;
  const annexD = 0.0112;
  const annex = new THREE.BoxGeometry(annexW, annexH, annexD);
  annex.translate(bodyW * 0.5 + annexW * 0.44, plinthH + annexH * 0.5, -porchD * 0.35);
  wallParts.push(annex);

  // Small rooftop vent chimney
  const chimney = new THREE.BoxGeometry(0.0024, 0.0046, 0.0024);
  chimney.translate(-bodyW * 0.28, plinthH + wallH + gableH * 0.72, -porchD * 0.25 - bodyD * 0.16);
  wallParts.push(chimney);

  // Low rural courtyard compound wall (L/U-shaped enclosure around front yard with open gateway)
  const yardW = bodyW + 0.0125;
  const yardFrontZ = bodyD * 0.5 + porchD * 0.95;
  const yardBackZ = -bodyD * 0.5 - porchD * 0.45;
  const cWallH = 0.0038;
  const cWallT = 0.0012;

  // Left & right low courtyard side walls
  const sideLen = yardFrontZ - yardBackZ;
  const sideMidZ = (yardFrontZ + yardBackZ) * 0.5;
  for (const side of [-1, 1]) {
    const sw = new THREE.BoxGeometry(cWallT, cWallH + plinthSink * 0.55, sideLen);
    sw.translate(side * (yardW * 0.5), cWallH * 0.5 - plinthSink * 0.275, sideMidZ);
    wallParts.push(sw);
  }
  // Front courtyard wall left & right wing segments leaving a welcoming central gate opening
  const gateHalf = 0.0048;
  const frontWingW = yardW * 0.5 - gateHalf;
  for (const side of [-1, 1]) {
    const fw = new THREE.BoxGeometry(frontWingW, cWallH + plinthSink * 0.55, cWallT);
    fw.translate(side * (gateHalf + frontWingW * 0.5), cWallH * 0.5 - plinthSink * 0.275, yardFrontZ);
    wallParts.push(fw);

    // Slightly taller brick gate pillar framing courtyard entrance
    const pillar = new THREE.BoxGeometry(0.0019, cWallH + 0.0014 + plinthSink * 0.55, 0.0019);
    pillar.translate(side * gateHalf, (cWallH + 0.0014) * 0.5 - plinthSink * 0.275, yardFrontZ);
    wallParts.push(pillar);
  }

  // 2. Stone Foundation Plinth + Front Veranda Deck & Entry Steps
  const plinthParts = [];
  const mainPlinth = new THREE.BoxGeometry(bodyW + 0.0022, plinthH + plinthSink, bodyD + porchD + 0.0018);
  mainPlinth.translate(0, (plinthH - plinthSink) * 0.5, porchD * 0.22);
  plinthParts.push(mainPlinth);

  const annexPlinth = new THREE.BoxGeometry(annexW + 0.0016, plinthH + plinthSink, annexD + 0.0016);
  annexPlinth.translate(bodyW * 0.5 + annexW * 0.44, (plinthH - plinthSink) * 0.5, -porchD * 0.35);
  plinthParts.push(annexPlinth);

  const step1 = new THREE.BoxGeometry(0.0072, 0.0010, 0.0026);
  step1.translate(0, plinthH * 0.32, bodyD * 0.5 + porchD * 0.65);
  plinthParts.push(step1);

  // 3. Sloped Overhanging Clay-Tile Gable Roof + Front Veranda Lean-To Roof + Annex Sloped Roof
  const roofParts = [];
  const roofOverhangX = 0.0032;
  const roofOverhangZ = 0.0028;
  const halfSpanZ = bodyD * 0.5 + roofOverhangZ;
  const slopeAngle = Math.atan2(gableH + 0.0010, halfSpanZ);
  const slopeLen = Math.hypot(halfSpanZ, gableH + 0.0010) + 0.0014;
  const roofThick = 0.0011;

  for (const zDir of [-1, 1]) {
    const slab = new THREE.BoxGeometry(bodyW + roofOverhangX * 2, roofThick, slopeLen);
    slab.rotateX(zDir * slopeAngle);
    slab.translate(
      0,
      plinthH + wallH + (gableH + 0.0010) * 0.5 + 0.0002,
      -porchD * 0.25 + zDir * (halfSpanZ * 0.5)
    );
    roofParts.push(slab);
  }

  // Terracotta ridge cap running cleanly along the roof peak
  const ridgeCap = new THREE.CylinderGeometry(0.00095, 0.0011, bodyW + roofOverhangX * 2 + 0.0008, 6);
  ridgeCap.rotateZ(Math.PI * 0.5);
  ridgeCap.translate(0, plinthH + wallH + gableH + 0.0011, -porchD * 0.25);
  roofParts.push(ridgeCap);

  // Front Veranda Pitched Lean-To Eave Roof
  const porchRoofLen = porchD + 0.0032;
  const porchSlope = 0.28;
  const porchRoof = new THREE.BoxGeometry(bodyW + roofOverhangX * 1.4, 0.00085, porchRoofLen);
  porchRoof.rotateX(porchSlope);
  porchRoof.translate(0, plinthH + wallH * 0.80, bodyD * 0.5 + porchD * 0.22);
  roofParts.push(porchRoof);

  // Side Annex Sloped Terracotta Roof
  const annexRoof = new THREE.BoxGeometry(annexW + 0.0030, 0.00085, annexD + 0.0032);
  annexRoof.rotateZ(-0.26);
  annexRoof.translate(bodyW * 0.5 + annexW * 0.48, plinthH + annexH + 0.0006, -porchD * 0.35);
  roofParts.push(annexRoof);

  // 4. Timber Porch Columns, Veranda Beam, Rustic Wooden Front Door & Window Frames
  const woodParts = [];
  const porchFrontZ = bodyD * 0.5 + porchD * 0.55;
  const colH = wallH * 0.72;
  const colXs = [-bodyW * 0.45, -bodyW * 0.16, bodyW * 0.16, bodyW * 0.45];
  for (const cx of colXs) {
    const post = new THREE.CylinderGeometry(0.00052, 0.00062, colH, 6);
    post.translate(cx, plinthH + colH * 0.5, porchFrontZ);
    woodParts.push(post);
  }
  const porchBeam = new THREE.BoxGeometry(bodyW * 0.96, 0.00085, 0.00095);
  porchBeam.translate(0, plinthH + colH, porchFrontZ);
  woodParts.push(porchBeam);

  // Front Door recessed cleanly into front wall (+Z face)
  const frontWallZ = -porchD * 0.25 + bodyD * 0.5;
  const door = new THREE.BoxGeometry(0.0040, 0.0068, 0.0007);
  door.translate(0, plinthH + 0.0034, frontWallZ + 0.00025);
  woodParts.push(door);

  // Window Frames & Rustic Shutters (2 front, 2 back, 2 left/right)
  const winW = 0.0038;
  const winH = 0.0034;
  const winY = plinthH + wallH * 0.54;
  const addWindowFrame = (x, y, z, rotY) => {
    const f = new THREE.BoxGeometry(winW + 0.0012, winH + 0.0010, 0.00055);
    if (rotY) f.rotateY(rotY);
    f.translate(x, y, z);
    woodParts.push(f);
  };
  // Front wall left & right windows
  addWindowFrame(-bodyW * 0.31, winY, frontWallZ + 0.0002, 0);
  addWindowFrame(bodyW * 0.31, winY, frontWallZ + 0.0002, 0);
  // Rear wall windows
  const backWallZ = -porchD * 0.25 - bodyD * 0.5;
  addWindowFrame(-bodyW * 0.26, winY, backWallZ - 0.0002, 0);
  addWindowFrame(bodyW * 0.26, winY, backWallZ - 0.0002, 0);
  // Side wall window (left side) + Annex front window
  addWindowFrame(-bodyW * 0.5 - 0.0002, winY, -porchD * 0.25, Math.PI * 0.5);
  addWindowFrame(bodyW * 0.5 + annexW * 0.44, plinthH + annexH * 0.52, -porchD * 0.35 + annexD * 0.5 + 0.0002, 0);

  // 5. Warm Glowing Window Panes + Front Porch Lantern Bulb
  const glowParts = [];
  const addWindowGlow = (x, y, z, rotY, scaleW = 1.0, scaleH = 1.0) => {
    const pane = new THREE.BoxGeometry(winW * 0.84 * scaleW, winH * 0.80 * scaleH, 0.00045);
    if (rotY) pane.rotateY(rotY);
    pane.translate(x, y, z);
    glowParts.push(pane);
  };
  addWindowGlow(-bodyW * 0.31, winY, frontWallZ + 0.00038, 0);
  addWindowGlow(bodyW * 0.31, winY, frontWallZ + 0.00038, 0);
  addWindowGlow(-bodyW * 0.26, winY, backWallZ - 0.00038, 0);
  addWindowGlow(bodyW * 0.26, winY, backWallZ - 0.00038, 0);
  addWindowGlow(-bodyW * 0.5 - 0.00038, winY, -porchD * 0.25, Math.PI * 0.5);
  addWindowGlow(
    bodyW * 0.5 + annexW * 0.44,
    plinthH + annexH * 0.52,
    -porchD * 0.35 + annexD * 0.5 + 0.00038,
    0,
    0.85,
    0.85
  );
  // Warm glowing rural veranda hanging lantern under porch eaves
  const lantern = new THREE.SphereGeometry(0.00072, 6, 5);
  lantern.translate(0, plinthH + colH - 0.0008, porchFrontZ - 0.0014);
  glowParts.push(lantern);

  return {
    wallGeo: mergeClean(wallParts),
    plinthGeo: mergeClean(plinthParts),
    roofGeo: mergeClean(roofParts),
    woodGeo: mergeClean(woodParts),
    glowGeo: mergeClean(glowParts),
  };
}

/**
 * Builds 45-60 single-story rural "Gaon" village houses arranged in 8-12 scenic roadside clusters
 * safely outside the 18.0m road + 1.5m dirt shoulders + guardrails and outside all landmarks.
 */
export function buildRoadsideVillageHouses(splineData, parentGroup, options = {}) {
  const samples = Array.isArray(splineData?.samples) ? splineData.samples : [];
  const N = samples.length;
  const queryNearestRoad = options.queryNearestRoad;
  const sampleVisibleGroundY = options.sampleVisibleGroundY;
  const mapId = String(options.mapId || 'forest');
  const trackId = String(options.trackId || mapId);
  const initialTimeOfDay = String(options.timeOfDay || 'day');
  const isSnow = Boolean(options.isSnow);
  const hasOcean = Boolean(options.hasOcean);
  const coastWaterY = Number.isFinite(options.coastWaterY) ? options.coastWaterY : -0.025;

  const group = new THREE.Group();
  group.name = 'RoadsideVillageHousesGroup';
  if (parentGroup) parentGroup.add(group);

  if (N < 60 || typeof queryNearestRoad !== 'function' || typeof sampleVisibleGroundY !== 'function') {
    return {
      group,
      placements: [],
      count: 0,
      setTimeOfDay() {},
      setDetailLevel() {},
      dispose() {
        if (group.parent) group.parent.remove(group);
      },
    };
  }

  // Deterministic track-specific PRNG so every track has unique village hamlet layouts
  let hash = 0x811c9dc5;
  const seedStr = `${trackId}:${mapId}:gaon-v1`;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  let rngState = hash || 123456789;
  const rand = () => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  // Select 10-12 cluster anchor stations around the circuit (skipping starting grid & landmarks)
  const targetClusters = mapId === 'desert' ? 9 : 11;
  const targetHousesTotal = mapId === 'desert' ? 46 : 56;
  const placements = [];
  const qLocal = {};
  const minRoadExtra = 0.052; // strictly outside 18m asphalt + 1.5m dirt shoulder + guardrails + verge!
  const minLandmarkExtra = 0.140; // stay well clear of tunnels, overpasses, suspension bridges, viaducts
  const minHouseSpacing = 0.045; // generous courtyard spacing between neighboring cottages

  const isTooCloseToHouse = (x, z) => {
    for (let k = 0; k < placements.length; k++) {
      const p = placements[k];
      if (Math.hypot(x - p.x, z - p.z) < minHouseSpacing) return true;
    }
    return false;
  };

  const tryPlaceHouse = (hx, hz, facingRoadX, facingRoadZ, clusterTintBias) => {
    const q = queryNearestRoad(hx, hz, qLocal);
    const reqExtra = q.landmarkZone || (q.viaductFactor || 0) > 0.02 ? minLandmarkExtra : minRoadExtra;
    if (q.dist < q.halfW + reqExtra) return false;
    if (isTooCloseToHouse(hx, hz)) return false;

    const cy = sampleVisibleGroundY(hx, hz, qLocal);
    if (hasOcean && cy < coastWaterY + 0.014) return false;

    // Terrain slope validation across cottage footprint (~0.015 radius) so houses sit on natural meadows/fields
    const probeR = 0.015;
    const yN = sampleVisibleGroundY(hx, hz + probeR, qLocal);
    const yS = sampleVisibleGroundY(hx, hz - probeR, qLocal);
    const yE = sampleVisibleGroundY(hx + probeR, hz, qLocal);
    const yW = sampleVisibleGroundY(hx - probeR, hz, qLocal);
    const minCornerY = Math.min(cy, yN, yS, yE, yW);
    const maxCornerY = Math.max(cy, yN, yS, yE, yW);
    if (maxCornerY - minCornerY > 0.0135) return false;

    // Face front veranda gently toward the nearby road with natural rural angle variation
    const dx = facingRoadX - hx;
    const dz = facingRoadZ - hz;
    const baseYaw = Math.atan2(dx, dz);
    const yaw = baseYaw + (rand() - 0.5) * 0.72;
    const scale = 0.88 + rand() * 0.28;

    placements.push({
      x: hx,
      y: minCornerY - 0.0005, // anchor plinth firmly into lowest footprint corner
      z: hz,
      yaw,
      scale,
      wallToneIdx: (clusterTintBias + Math.floor(rand() * 5)) % 8,
      roofToneIdx: Math.floor(rand() * 5),
    });
    return true;
  };

  // Phase A: Organic roadside village clusters ("Gaon" hamlets of 4-6 cottages each)
  for (let c = 0; c < targetClusters && placements.length < targetHousesTotal; c++) {
    const frac = (c + 0.35 + rand() * 0.35) / targetClusters;
    const anchorIdx = Math.floor(frac * N) % N;
    const s = samples[anchorIdx];
    if (!s || s.landmarkZone || (s.viaductFactor || 0) > 0.02) continue;

    const side = (c % 2 === 0 ? 1 : -1) * (rand() < 0.8 ? 1 : -1);
    const hw = s.half_width_m || 0.0305;
    const clusterCenterDist = hw + 0.072 + rand() * 0.088;
    const cx = s.position[0] + s.right[0] * side * clusterCenterDist;
    const cz = s.position[2] + s.right[2] * side * clusterCenterDist;
    const clusterTintBias = Math.floor(rand() * 8);

    const housesInCluster = 4 + Math.floor(rand() * 3); // 4..6 cottages per village hamlet
    let placedInCluster = 0;
    for (let attempt = 0; attempt < 26 && placedInCluster < housesInCluster && placements.length < targetHousesTotal; attempt++) {
      // Arrange in a natural curved rural hamlet lane alongside the open field
      const ang = rand() * Math.PI * 2;
      const rad = placedInCluster === 0 ? rand() * 0.016 : 0.044 + rand() * 0.085;
      const hx = cx + Math.cos(ang) * rad;
      const hz = cz + Math.sin(ang) * rad;
      if (tryPlaceHouse(hx, hz, s.position[0], s.position[2], clusterTintBias)) {
        placedInCluster += 1;
      }
    }
  }

  // Phase B: Fill any remaining budget up to ~48-56 houses with smaller 2-3 house farmsteads in open valleys
  for (let attempt = 0; attempt < 240 && placements.length < targetHousesTotal; attempt++) {
    const idx = Math.floor(rand() * N) % N;
    const s = samples[idx];
    if (!s || s.landmarkZone || (s.viaductFactor || 0) > 0.02) continue;
    const side = rand() < 0.5 ? -1 : 1;
    const hw = s.half_width_m || 0.0305;
    const distOut = hw + 0.064 + rand() * 0.145;
    const hx = s.position[0] + s.right[0] * side * distOut;
    const hz = s.position[2] + s.right[2] * side * distOut;
    tryPlaceHouse(hx, hz, s.position[0], s.position[2], Math.floor(rand() * 8));
  }

  const disposableGeos = [];
  const disposableMats = [];
  const disposableTexs = [];
  const instancedMeshes = [];
  const glbClones = [];

  let windowGlowMat = null;

  if (placements.length > 0 && registeredGlbHousePrototype) {
    // Future `.glb` custom house swap path
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const clone = registeredGlbHousePrototype.clone(true);
      clone.position.set(p.x, p.y, p.z);
      clone.rotation.set(0, p.yaw, 0);
      clone.scale.setScalar(p.scale);
      group.add(clone);
      glbClones.push(clone);
    }
  } else if (placements.length > 0) {
    const parts = buildSingleStoryCottagePartGeometries();
    const roofTex = createTerracottaTileTexture();
    const wallTex = createPlasterWallTexture();
    disposableTexs.push(roofTex, wallTex);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTex,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.35,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: isSnow ? 0x6b7280 : 0x6c6157,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.28,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: isSnow ? 0xdbe5f0 : 0xffffff,
      map: isSnow ? null : roofTex,
      roughness: isSnow ? 0.78 : 0.76,
      metalness: 0.04,
      envMapIntensity: 0.40,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x5c3c24,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.30,
    });

    const calcGlowIntensity = (tod) =>
      tod === 'night' ? 3.2 : tod === 'sunset' ? 2.1 : tod === 'dawn' ? 1.55 : 0.32;
    const calcGlowColor = (tod) =>
      tod === 'night' || tod === 'sunset' || tod === 'dawn' ? 0xffe4a8 : 0xcbd5e1;

    windowGlowMat = new THREE.MeshStandardMaterial({
      color: calcGlowColor(initialTimeOfDay),
      emissive: new THREE.Color(0xffa93a),
      emissiveIntensity: calcGlowIntensity(initialTimeOfDay),
      roughness: 0.22,
      metalness: 0.12,
      toneMapped: false,
    });

    disposableGeos.push(parts.wallGeo, parts.plinthGeo, parts.roofGeo, parts.woodGeo, parts.glowGeo);
    disposableMats.push(wallMat, plinthMat, roofMat, woodMat, windowGlowMat);

    // Warm authentic rural Indian/Mediterranean village wall plaster palette
    const wallPalette = isSnow
      ? [0xede7dc, 0xe2d9cb, 0xd9cbb8, 0xe8dfd3, 0xdcd0be, 0xf2ece1, 0xd4c3ad, 0xe5d8c5]
      : [
          0xf2e3c6, // warm cream limewash
          0xe6c39c, // warm sandstone ochre
          0xd8946e, // rustic terracotta wash
          0xf5eee0, // sunlit whitewash
          0xdfc18c, // mustard village ochre
          0xe8d5b7, // wheat plaster
          0xcf8969, // earthy baked clay
          0xe4ddcc, // muted travertine cream
        ];
    const roofPalette = isSnow
      ? [0xe6eef6, 0xdbe6f2, 0xcfdce8, 0xedf3f9, 0xd4e0ec]
      : [0xffffff, 0xf2d6c4, 0xe3b89e, 0xd9c2a8, 0xf0cbb8];

    const count = placements.length;
    const wallInst = new THREE.InstancedMesh(parts.wallGeo, wallMat, count);
    const plinthInst = new THREE.InstancedMesh(parts.plinthGeo, plinthMat, count);
    const roofInst = new THREE.InstancedMesh(parts.roofGeo, roofMat, count);
    const woodInst = new THREE.InstancedMesh(parts.woodGeo, woodMat, count);
    const glowInst = new THREE.InstancedMesh(parts.glowGeo, windowGlowMat, count);

    wallInst.name = 'VillageCottageWalls';
    plinthInst.name = 'VillageCottagePlinths';
    roofInst.name = 'VillageCottageRoofs';
    woodInst.name = 'VillageCottageWoodwork';
    glowInst.name = 'VillageCottageGlowingWindows';

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.scale, p.scale * (0.94 + (i % 3) * 0.05), p.scale);
      dummy.updateMatrix();

      wallInst.setMatrixAt(i, dummy.matrix);
      plinthInst.setMatrixAt(i, dummy.matrix);
      roofInst.setMatrixAt(i, dummy.matrix);
      woodInst.setMatrixAt(i, dummy.matrix);
      glowInst.setMatrixAt(i, dummy.matrix);

      tmpCol.setHex(wallPalette[p.wallToneIdx % wallPalette.length]);
      wallInst.setColorAt(i, tmpCol);

      tmpCol.setHex(roofPalette[p.roofToneIdx % roofPalette.length]);
      roofInst.setColorAt(i, tmpCol);
    }

    instancedMeshes.push(wallInst, plinthInst, roofInst, woodInst, glowInst);
    for (const im of instancedMeshes) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = im === wallInst || im === roofInst;
      im.receiveShadow = im !== glowInst;
      group.add(im);
    }
  }

  function setTimeOfDay(tod) {
    if (!windowGlowMat) return;
    const mode = String(tod || 'day').toLowerCase();
    const isLit = mode === 'night' || mode === 'sunset' || mode === 'dawn';
    windowGlowMat.color.setHex(isLit ? 0xffe4a8 : 0xcbd5e1);
    windowGlowMat.emissiveIntensity =
      mode === 'night' ? 3.2 : mode === 'sunset' ? 2.1 : mode === 'dawn' ? 1.55 : 0.32;
  }

  function setDetailLevel(quality) {
    const density =
      typeof quality === 'number'
        ? THREE.MathUtils.clamp(quality, 0.0, 1.0)
        : quality
          ? 0.65
          : 1.0;
    const activeCount = Math.ceil(placements.length * density);
    for (const im of instancedMeshes) {
      im.count = activeCount;
    }
    for (let i = 0; i < glbClones.length; i++) {
      glbClones[i].visible = i < activeCount;
    }
  }

  function dispose() {
    for (const g of disposableGeos) {
      if (g && typeof g.dispose === 'function') g.dispose();
    }
    for (const m of disposableMats) {
      if (m && typeof m.dispose === 'function') m.dispose();
    }
    for (const t of disposableTexs) {
      if (t && typeof t.dispose === 'function') t.dispose();
    }
    if (group.parent) {
      group.parent.remove(group);
    }
  }

  return {
    group,
    placements,
    count: placements.length,
    setTimeOfDay,
    setDetailLevel,
    dispose,
  };
}
