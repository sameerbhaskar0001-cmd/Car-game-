import * as THREE from 'three';

/**
 * CoastalBayEnvironment.js
 * ---------------------------------------------------------------------------
 * Transforms `hw-coastal` from a symmetric canal into a breathtaking,
 * asymmetric Pacific / Mediterranean Coastal Highway:
 *  - Left side (-X): Golden sandy beach & lush coastal bluff with curved
 *    tropical palms, colorful beach umbrellas & wooden cabanas, white-stucco &
 *    terracotta-roof Mediterranean villas (with warm glowing evening/night
 *    windows), and a classic red-and-white striped Coastal Lighthouse with a
 *    warm glowing lantern beacon!
 *  - Right side (+X): Wide open sparkling Pacific Ocean with bobbing multi-part
 *    white sailboats (hull, deck, mast, billowing mainsail + jib) and sleek
 *    coastal yachts gently rocking on the waves, plus soft distant bay islands
 *    far on the horizon (ZERO nearby ugly grey rocks!).
 */

function mergeGeos(geometries) {
  const valid = [];
  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i];
    if (!g) continue;
    const ng = g.index ? g.toNonIndexed() : g.clone();
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.uv) {
      const count = ng.attributes.position.count;
      ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    valid.push(ng);
  }
  if (valid.length === 0) return null;

  let totalVerts = 0;
  for (let i = 0; i < valid.length; i++) {
    totalVerts += valid[i].attributes.position.count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (let i = 0; i < valid.length; i++) {
    const g = valid[i];
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    const count = p.count;

    posArr.set(p.array, vOffset * 3);
    normArr.set(n.array, vOffset * 3);
    uvArr.set(u.array, vOffset * 2);
    vOffset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Generates a warm golden beach sand + coastal grass normal map for the left-hand beach & bluff.
 */
export function createCoastalBeachSandTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e7cfa2';
  ctx.fillRect(0, 0, size, size);

  let s = 31907;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Soft wind-brushed beach sand streaks
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 18 + rand() * 58;
    const h = 3 + rand() * 8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 248, 232, 0.14)' : 'rgba(176, 140, 92, 0.12)';
    ctx.fillRect(x, y, w, h);
  }
  // Fine mineral sand speckles
  for (let i = 0; i < 7000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 250, 238, 0.20)' : 'rgba(145, 112, 74, 0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createVillaStuccoTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f6efe4';
  ctx.fillRect(0, 0, size, size);

  let s = 73129;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(182,162,138,0.11)';
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, 'rgba(120, 102, 82, 0.10)');
  grad.addColorStop(0.18, 'rgba(0,0,0,0)');
  grad.addColorStop(0.84, 'rgba(0,0,0,0)');
  grad.addColorStop(1.0, 'rgba(155, 128, 96, 0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createTerracottaRoofTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#be5c38';
  ctx.fillRect(0, 0, size, size);

  // Classic barrel-tile terracotta ribs
  for (let x = 0; x < size; x += 16) {
    const tileGrad = ctx.createLinearGradient(x, 0, x + 16, 0);
    tileGrad.addColorStop(0.0, '#964226');
    tileGrad.addColorStop(0.45, '#d46c44');
    tileGrad.addColorStop(1.0, '#8d3c22');
    ctx.fillStyle = tileGrad;
    ctx.fillRect(x, 0, 16, size);
  }
  for (let y = 0; y < size; y += 24) {
    ctx.fillStyle = 'rgba(58, 22, 12, 0.28)';
    ctx.fillRect(0, y, size, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createLighthouseStripeTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const bands = 6;
  const bandH = size / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f4f6f9' : '#c92e2e';
    ctx.fillRect(0, i * bandH, size, bandH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Builds a realistic multi-part Mediterranean Coastal Villa:
 *  - White stucco main 2-story block + terrace wing + stone plinth
 *  - Terracotta pitched hip/gable roof + pergola overhang
 *  - Warm sunlit / evening-glowing windows & coastal balcony doors
 *  - Dark wood trim/shutters & wrought-iron railings
 */
function buildCoastalVillaGeometries(WU, variant = 0) {
  const wallParts = [];
  const roofParts = [];
  const winParts = [];
  const trimParts = [];

  const mainW = (variant === 0 ? 11.2 : 9.4) * WU;
  const mainD = (variant === 0 ? 8.6 : 7.8) * WU;
  const mainH = (variant === 0 ? 6.4 : 5.4) * WU;

  // Deep stone foundation plinth so villas sit cleanly into sloped coastal bluffs (zero floating!)
  const plinth = new THREE.BoxGeometry(mainW * 1.12, 5.2 * WU, mainD * 1.14);
  plinth.translate(0, -2.35 * WU, 0);
  trimParts.push(plinth);

  // Main stucco villa body
  const body = new THREE.BoxGeometry(mainW, mainH, mainD);
  body.translate(0, mainH * 0.5, 0);
  wallParts.push(body);

  // Side veranda / guest wing
  const wingW = mainW * 0.52;
  const wingH = mainH * 0.62;
  const wingD = mainD * 0.72;
  const wingX = (variant === 0 ? 1 : -1) * (mainW * 0.5 + wingW * 0.42);
  const wing = new THREE.BoxGeometry(wingW, wingH, wingD);
  wing.translate(wingX, wingH * 0.5, -mainD * 0.08);
  wallParts.push(wing);

  // Terracotta pitched roof over main villa (4-sided pyramid/hip roof)
  const roofH = (variant === 0 ? 2.5 : 2.2) * WU;
  const roofR = Math.hypot(mainW, mainD) * 0.56;
  const mainRoof = new THREE.ConeGeometry(roofR, roofH, 4);
  mainRoof.rotateY(Math.PI * 0.25);
  mainRoof.scale(mainW / (mainW + mainD) * 2.08, 1.0, mainD / (mainW + mainD) * 2.08);
  mainRoof.translate(0, mainH + roofH * 0.48, 0);
  roofParts.push(mainRoof);

  // Terracotta roof over side wing
  const wingRoofR = Math.hypot(wingW, wingD) * 0.58;
  const wingRoof = new THREE.ConeGeometry(wingRoofR, roofH * 0.72, 4);
  wingRoof.rotateY(Math.PI * 0.25);
  wingRoof.translate(wingX, wingH + roofH * 0.34, -mainD * 0.08);
  roofParts.push(wingRoof);

  // Chimney
  const chim = new THREE.BoxGeometry(0.85 * WU, 2.2 * WU, 0.85 * WU);
  chim.translate(-mainW * 0.24, mainH + roofH * 0.55, mainD * 0.14);
  wallParts.push(chim);

  // Balcony terrace floor + white pillars facing highway (+X)
  const balcFloor = new THREE.BoxGeometry(mainW * 0.72, 0.24 * WU, 1.8 * WU);
  balcFloor.translate(0, mainH * 0.50, mainD * 0.5 + 0.85 * WU);
  trimParts.push(balcFloor);

  for (const px of [-mainW * 0.30, 0, mainW * 0.30]) {
    const col = new THREE.CylinderGeometry(0.14 * WU, 0.16 * WU, mainH * 0.50, 8);
    col.translate(px, mainH * 0.25, mainD * 0.5 + 1.55 * WU);
    wallParts.push(col);
  }

  // Windows & glass balcony doors on all 4 facades
  const addWindow = (x, y, z, w, h, rotY = 0) => {
    const pane = new THREE.BoxGeometry(w, h, 0.14 * WU);
    pane.rotateY(rotY);
    pane.translate(x, y, z);
    winParts.push(pane);

    const sill = new THREE.BoxGeometry(w * 1.18, 0.14 * WU, 0.28 * WU);
    sill.rotateY(rotY);
    sill.translate(x, y - h * 0.52, z);
    trimParts.push(sill);
  };

  // Front & back rows (2 stories)
  for (const fz of [mainD * 0.5 + 0.05 * WU, -(mainD * 0.5 + 0.05 * WU)]) {
    for (const wx of [-mainW * 0.28, 0, mainW * 0.28]) {
      addWindow(wx, mainH * 0.26, fz, 1.35 * WU, 1.85 * WU, 0);
      addWindow(wx, mainH * 0.72, fz, 1.25 * WU, 1.45 * WU, 0);
    }
  }
  // Side windows facing the highway/sea
  for (const sx of [mainW * 0.5 + 0.05 * WU, -(mainW * 0.5 + 0.05 * WU)]) {
    addWindow(sx, mainH * 0.72, -mainD * 0.18, 1.3 * WU, 1.45 * WU, Math.PI * 0.5);
    addWindow(sx, mainH * 0.72, mainD * 0.20, 1.3 * WU, 1.45 * WU, Math.PI * 0.5);
  }
  // Wing front window
  addWindow(wingX, wingH * 0.52, wingD * 0.5 - mainD * 0.08 + 0.05 * WU, 1.55 * WU, 1.65 * WU, 0);

  const wallGeo = mergeGeos(wallParts);
  const roofGeo = mergeGeos(roofParts);
  const winGeo = mergeGeos(winParts);
  const trimGeo = mergeGeos(trimParts);

  for (const arr of [wallParts, roofParts, winParts, trimParts]) {
    for (let i = 0; i < arr.length; i++) arr[i].dispose();
  }

  return { wallGeo, roofGeo, winGeo, trimGeo };
}

/**
 * Builds colorful beach umbrellas & wooden sun-lounger cabanas for the golden sandy shore!
 */
function buildBeachUmbrellaGeometries(WU) {
  const poleParts = [];
  const canopyParts = [];

  // Wooden pole + sand anchor + sun lounger slat bed beside umbrella
  const pole = new THREE.CylinderGeometry(0.06 * WU, 0.07 * WU, 2.75 * WU, 8);
  pole.translate(0, 1.35 * WU, 0);
  poleParts.push(pole);

  // Two sun loungers flanking the umbrella
  for (const lx of [-1.05 * WU, 1.05 * WU]) {
    const bed = new THREE.BoxGeometry(0.75 * WU, 0.16 * WU, 1.85 * WU);
    bed.translate(lx, 0.34 * WU, 0.25 * WU);
    poleParts.push(bed);

    const backrest = new THREE.BoxGeometry(0.75 * WU, 0.14 * WU, 0.72 * WU);
    backrest.rotateX(-0.55);
    backrest.translate(lx, 0.56 * WU, -0.82 * WU);
    poleParts.push(backrest);
  }

  // Faceted octagonal beach umbrella canopy
  const canopy = new THREE.ConeGeometry(1.95 * WU, 0.68 * WU, 8);
  canopy.translate(0, 2.72 * WU, 0);
  canopyParts.push(canopy);

  const poleGeo = mergeGeos(poleParts);
  const canopyGeo = mergeGeos(canopyParts);
  for (let i = 0; i < poleParts.length; i++) poleParts[i].dispose();
  for (let i = 0; i < canopyParts.length; i++) canopyParts[i].dispose();

  return { poleGeo, canopyGeo };
}

/**
 * Builds a classic coastal Red-and-White Striped Lighthouse (stone base + tapered tower
 * + gallery walkway + lantern glass house + red cupola dome).
 */
function buildLighthouseGeometries(WU) {
  const baseParts = [];
  const towerParts = [];
  const lanternParts = [];
  const capParts = [];

  // Stone foundation plinth
  const base = new THREE.CylinderGeometry(3.2 * WU, 4.1 * WU, 4.0 * WU, 12);
  base.translate(0, 0.4 * WU, 0);
  baseParts.push(base);

  // Tapered striped lighthouse tower
  const towerH = 19.5 * WU;
  const tower = new THREE.CylinderGeometry(1.45 * WU, 2.65 * WU, towerH, 16);
  tower.translate(0, 2.2 * WU + towerH * 0.5, 0);
  towerParts.push(tower);

  // Observation gallery deck + railing ring
  const deck = new THREE.CylinderGeometry(2.15 * WU, 1.85 * WU, 0.65 * WU, 16);
  deck.translate(0, 2.2 * WU + towerH, 0);
  baseParts.push(deck);

  // Glowing lantern room glass
  const lantern = new THREE.CylinderGeometry(1.22 * WU, 1.22 * WU, 2.4 * WU, 12);
  lantern.translate(0, 2.2 * WU + towerH + 1.45 * WU, 0);
  lanternParts.push(lantern);

  // Red cupola dome + lightning finial
  const dome = new THREE.ConeGeometry(1.55 * WU, 1.9 * WU, 12);
  dome.translate(0, 2.2 * WU + towerH + 3.55 * WU, 0);
  capParts.push(dome);

  const finial = new THREE.CylinderGeometry(0.07 * WU, 0.12 * WU, 1.4 * WU, 6);
  finial.translate(0, 2.2 * WU + towerH + 4.9 * WU, 0);
  capParts.push(finial);

  const baseGeo = mergeGeos(baseParts);
  const towerGeo = mergeGeos(towerParts);
  const lanternGeo = mergeGeos(lanternParts);
  const capGeo = mergeGeos(capParts);

  for (const arr of [baseParts, towerParts, lanternParts, capParts]) {
    for (let i = 0; i < arr.length; i++) arr[i].dispose();
  }
  return { baseGeo, towerGeo, lanternGeo, capGeo };
}

/**
 * Builds a sleek multi-part White Sailboat (sculpted hull + navy trim stripe + teak deck
 * + tall mast + billowing triangular mainsail & foresail jib).
 */
function buildSailboatGeometries(WU) {
  const hullParts = [];
  const trimParts = [];
  const sailParts = [];

  // Tapered bow-to-stern sailboat hull (aligned along Z)
  const hullLen = 11.5 * WU;
  const hullW = 3.1 * WU;
  const hullH = 1.65 * WU;

  const midHull = new THREE.BoxGeometry(hullW, hullH, hullLen * 0.56);
  midHull.translate(0, 0.55 * WU, -0.4 * WU);
  hullParts.push(midHull);

  // Pointed bow wedge
  const bow = new THREE.ConeGeometry(hullW * 0.68, hullLen * 0.44, 4);
  bow.rotateY(Math.PI * 0.25);
  bow.rotateX(Math.PI * 0.5);
  bow.scale(1.0, hullH / (hullW * 1.1), 1.0);
  bow.translate(0, 0.55 * WU, hullLen * 0.44);
  hullParts.push(bow);

  // Cabin coachroof
  const cabin = new THREE.BoxGeometry(hullW * 0.66, 0.92 * WU, hullLen * 0.34);
  cabin.translate(0, 1.72 * WU, -0.6 * WU);
  hullParts.push(cabin);

  // Navy waterline stripe + mast + boom
  const stripe = new THREE.BoxGeometry(hullW * 1.03, 0.28 * WU, hullLen * 0.58);
  stripe.translate(0, 0.85 * WU, -0.4 * WU);
  trimParts.push(stripe);

  const mastH = 12.8 * WU;
  const mast = new THREE.CylinderGeometry(0.10 * WU, 0.14 * WU, mastH, 8);
  mast.translate(0, 1.4 * WU + mastH * 0.5, 0.45 * WU);
  trimParts.push(mast);

  const boom = new THREE.CylinderGeometry(0.08 * WU, 0.08 * WU, 5.2 * WU, 6);
  boom.rotateX(Math.PI * 0.5);
  boom.translate(0, 3.2 * WU, -2.1 * WU);
  trimParts.push(boom);

  // Billowing Mainsail & Fore Jib (thin curved triangular sail panels)
  const mainSailShape = new THREE.Shape();
  mainSailShape.moveTo(0, 0);
  mainSailShape.lineTo(4.9 * WU, 0.2 * WU);
  mainSailShape.quadraticCurveTo(2.4 * WU, 5.6 * WU, 0, 10.6 * WU);
  mainSailShape.closePath();
  const mainSail = new THREE.ShapeGeometry(mainSailShape, 6);
  mainSail.rotateY(Math.PI * 0.5 + 0.14); // Angled slightly to catch coastal breeze
  mainSail.translate(0.15 * WU, 3.3 * WU, 0.35 * WU);
  sailParts.push(mainSail);

  const jibShape = new THREE.Shape();
  jibShape.moveTo(0, 0);
  jibShape.lineTo(3.8 * WU, 0.15 * WU);
  jibShape.quadraticCurveTo(1.7 * WU, 4.4 * WU, 0, 9.2 * WU);
  jibShape.closePath();
  const jibSail = new THREE.ShapeGeometry(jibShape, 5);
  jibSail.rotateY(-Math.PI * 0.5 - 0.12);
  jibSail.translate(-0.12 * WU, 2.5 * WU, 0.62 * WU);
  sailParts.push(jibSail);

  const hullGeo = mergeGeos(hullParts);
  const trimGeo = mergeGeos(trimParts);
  const sailGeo = mergeGeos(sailParts);
  for (const arr of [hullParts, trimParts, sailParts]) {
    for (let i = 0; i < arr.length; i++) arr[i].dispose();
  }
  return { hullGeo, trimGeo, sailGeo };
}

/**
 * Builds a sleek Pacific Motor Yacht (two-tier white deck + dark tinted wraparound glass + navy hull trim).
 */
function buildCoastalYachtGeometries(WU) {
  const hullParts = [];
  const glassParts = [];
  const trimParts = [];

  const len = 16.5 * WU;
  const w = 4.4 * WU;

  // Lower hull + pointed bow
  const hull = new THREE.BoxGeometry(w, 2.1 * WU, len * 0.66);
  hull.translate(0, 0.8 * WU, -1.2 * WU);
  hullParts.push(hull);

  const bow = new THREE.ConeGeometry(w * 0.70, len * 0.42, 4);
  bow.rotateY(Math.PI * 0.25);
  bow.rotateX(Math.PI * 0.5);
  bow.scale(1.0, 2.1 / (w * 1.15), 1.0);
  bow.translate(0, 0.8 * WU, len * 0.36);
  hullParts.push(bow);

  // Main salon deckhouse + upper flybridge
  const salon = new THREE.BoxGeometry(w * 0.80, 1.85 * WU, len * 0.44);
  salon.translate(0, 2.65 * WU, -1.5 * WU);
  hullParts.push(salon);

  const flybridge = new THREE.BoxGeometry(w * 0.62, 1.15 * WU, len * 0.24);
  flybridge.translate(0, 4.05 * WU, -1.8 * WU);
  hullParts.push(flybridge);

  // Radar arch
  const arch = new THREE.BoxGeometry(w * 0.64, 0.28 * WU, 0.75 * WU);
  arch.translate(0, 5.1 * WU, -2.4 * WU);
  hullParts.push(arch);

  // Tinted wraparound salon windows
  const salonGlass = new THREE.BoxGeometry(w * 0.83, 0.92 * WU, len * 0.38);
  salonGlass.translate(0, 2.78 * WU, -1.2 * WU);
  glassParts.push(salonGlass);

  const bridgeGlass = new THREE.BoxGeometry(w * 0.65, 0.56 * WU, len * 0.18);
  bridgeGlass.translate(0, 4.18 * WU, -1.4 * WU);
  glassParts.push(bridgeGlass);

  // Navy waterline accent
  const stripe = new THREE.BoxGeometry(w * 1.02, 0.36 * WU, len * 0.68);
  stripe.translate(0, 1.35 * WU, -1.2 * WU);
  trimParts.push(stripe);

  const hullGeo = mergeGeos(hullParts);
  const glassGeo = mergeGeos(glassParts);
  const trimGeo = mergeGeos(trimParts);
  for (const arr of [hullParts, glassParts, trimParts]) {
    for (let i = 0; i < arr.length; i++) arr[i].dispose();
  }
  return { hullGeo, glassGeo, trimGeo };
}

/**
 * Builds soft scenic distant coastal bay island silhouettes (smooth rounded verdant ridges
 * rising far out in the bay — replaces harsh nearby grey rocks!).
 */
function buildDistantBayIslandGeometry(WU) {
  const geo = new THREE.SphereGeometry(18.0 * WU, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  geo.scale(1.65, 0.62, 1.15);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cShore = new THREE.Color(0xcfb892);
  const cMid = new THREE.Color(0x4c7c58);
  const cPeak = new THREE.Color(0x3a644a);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const warp =
      1.0 +
      0.16 * Math.sin(x * 34.0 + z * 22.0) +
      0.10 * Math.cos(z * 48.0 - x * 19.0);
    const ny = Math.max(0, y * warp);
    pos.setY(i, ny);
    const h01 = THREE.MathUtils.clamp(ny / (12.0 * WU), 0, 1);
    if (h01 < 0.22) {
      tmp.copy(cShore).lerp(cMid, h01 / 0.22);
    } else {
      tmp.copy(cMid).lerp(cPeak, (h01 - 0.22) / 0.78);
    }
    cols[i * 3 + 0] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Populates the entire asymmetric `hw-coastal` Malibu / Pacific Coast Highway world!
 */
export function populateCoastalBayWorld({
  WU,
  BASE_GROUND_Y,
  TOTAL_WINDOW_WU,
  roadHalfWidthM,
  roadHalfWidthWu,
  FLANK_START_OFFSET_M,
  sampleFlankTerrainHeightM,
  buildHighwayCoastalPalmGeometries,
  trackGeo,
  trackMat,
  trackTex,
  registerWrappedInstances,
  reactiveEmissiveMaterials,
  wrapZAroundAnchor,
  landmarksGroup,
}) {
  let coSeed = 4421;
  const coRand = () => {
    coSeed = (coSeed * 16807) % 2147483647;
    return (coSeed - 1) / 2147483646;
  };

  // -------------------------------------------------------------------------
  // 1. LUSH TROPICAL COASTAL PALMS (Promenade edge + Sandy Beach groves!)
  // -------------------------------------------------------------------------
  const { trunkGeo: palmTrunkGeo, crownGeo: palmCrownGeo } =
    buildHighwayCoastalPalmGeometries(WU);
  trackGeo(palmTrunkGeo);
  trackGeo(palmCrownGeo);

  const palmTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x865936,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.22,
      vertexColors: true,
    })
  );
  const palmCrownMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c7a3e,
      roughness: 0.68,
      metalness: 0.02,
      envMapIntensity: 0.26,
      vertexColors: true,
      side: THREE.DoubleSide,
    })
  );

  const palmPlacements = [];
  // Right-side ocean promenade palms (rhythmic boulevard spacing)
  const rightPalmSpacingWu = 74.0 * WU;
  const numRightPalms = Math.floor(TOTAL_WINDOW_WU / rightPalmSpacingWu);
  const rightPalmX = roadHalfWidthWu + 2.55 * WU;
  for (let r = 0; r < numRightPalms; r++) {
    const pz = -r * rightPalmSpacingWu - 16.0 * WU;
    const sc = 0.92 + ((r * 7) % 5) * 0.07;
    palmPlacements.push({
      x: rightPalmX,
      y: BASE_GROUND_Y,
      z: pz,
      rx: 0,
      ry: ((r % 3) - 1) * 0.28,
      rz: 0,
      sx: sc,
      sy: sc,
      sz: sc,
    });
  }

  // Left-side beach promenade + scattered golden beach & coastal bluff palm clusters!
  const leftPalmSpacingWu = 52.0 * WU;
  const numLeftPalms = Math.floor(TOTAL_WINDOW_WU / leftPalmSpacingWu);
  for (let r = 0; r < numLeftPalms; r++) {
    const pz = -r * leftPalmSpacingWu - 10.0 * WU;
    const sc = 0.94 + ((r * 5) % 5) * 0.08;
    // Promenade edge palm
    palmPlacements.push({
      x: -(roadHalfWidthWu + 2.6 * WU),
      y: BASE_GROUND_Y,
      z: pz,
      rx: 0,
      ry: Math.PI + ((r % 4) - 1.5) * 0.3,
      rz: 0,
      sx: sc,
      sy: sc,
      sz: sc,
    });
    // Secondary sandy beach / bluff palm grove
    if (r % 2 === 0) {
      const beachLatM = roadHalfWidthM + 10.5 + coRand() * 24.0;
      const distFromFlankM = Math.max(0, beachLatM - FLANK_START_OFFSET_M);
      const liftM = sampleFlankTerrainHeightM(distFromFlankM, pz, -1) - 0.14;
      const sc2 = 0.85 + coRand() * 0.45;
      palmPlacements.push({
        x: -beachLatM * WU,
        y: BASE_GROUND_Y + liftM * WU,
        z: pz - (6.0 + coRand() * 14.0) * WU,
        rx: 0,
        ry: coRand() * Math.PI * 2,
        rz: 0,
        sx: sc2,
        sy: sc2,
        sz: sc2,
      });
    }
  }

  registerWrappedInstances(
    new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmPlacements.length),
    palmPlacements,
    false
  );
  registerWrappedInstances(
    new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmPlacements.length),
    palmPlacements,
    false
  );

  // -------------------------------------------------------------------------
  // 2. COLORFUL BEACH UMBRELLAS & WOODEN SUN LOUNGERS (Left Sandy Shore)
  // -------------------------------------------------------------------------
  const { poleGeo: umbPoleGeo, canopyGeo: umbCanopyGeo } = buildBeachUmbrellaGeometries(WU);
  trackGeo(umbPoleGeo);
  trackGeo(umbCanopyGeo);

  const umbPoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9a374,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const umbCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.74,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );

  const umbrellaPlacements = [];
  const umbrellaColors = [0x0ea5e9, 0xf43f5e, 0xf59e0b, 0x10b981, 0xfafafa, 0xec4899];
  for (let i = 0; i < 34; i++) {
    const latM = roadHalfWidthM + 7.2 + coRand() * 13.5;
    const uz = -(i / 34) * TOTAL_WINDOW_WU - coRand() * 12.0 * WU;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const liftM = sampleFlankTerrainHeightM(distFromFlankM, uz, -1) - 0.05;
    umbrellaPlacements.push({
      x: -latM * WU,
      y: BASE_GROUND_Y + liftM * WU,
      z: uz,
      rx: 0,
      ry: Math.PI * 0.5 + (coRand() - 0.5) * 0.45,
      rz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
    });
  }

  registerWrappedInstances(
    new THREE.InstancedMesh(umbPoleGeo, umbPoleMat, umbrellaPlacements.length),
    umbrellaPlacements,
    false
  );
  const umbCanopyInst = new THREE.InstancedMesh(
    umbCanopyGeo,
    umbCanopyMat,
    umbrellaPlacements.length
  );
  const tmpCol = new THREE.Color();
  for (let i = 0; i < umbrellaPlacements.length; i++) {
    tmpCol.setHex(umbrellaColors[i % umbrellaColors.length]);
    umbCanopyInst.setColorAt(i, tmpCol);
  }
  if (umbCanopyInst.instanceColor) umbCanopyInst.instanceColor.needsUpdate = true;
  registerWrappedInstances(umbCanopyInst, umbrellaPlacements, false);

  // -------------------------------------------------------------------------
  // 3. MEDITERRANEAN WHITE-STUCCO & TERRACOTTA COASTAL VILLAS (Left Bluff)
  // -------------------------------------------------------------------------
  const stuccoTex = trackTex(createVillaStuccoTexture());
  const roofTex = trackTex(createTerracottaRoofTexture());

  const villaWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stuccoTex,
      roughness: 0.80,
      metalness: 0.02,
      envMapIntensity: 0.28,
    })
  );
  const villaRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roofTex,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.24,
    })
  );
  const villaTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f8273,
      roughness: 0.86,
      metalness: 0.06,
    })
  );
  const villaWinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2d435c,
      roughness: 0.16,
      metalness: 0.52,
      emissive: new THREE.Color(0xffcf82),
      emissiveIntensity: 0.08,
      envMapIntensity: 1.1,
    })
  );
  reactiveEmissiveMaterials.push({
    mat: villaWinMat,
    dayIntensity: 0.06,
    duskIntensity: 1.35,
    activeIntensity: 2.05,
    partTag: 'coastal_villa_windows',
  });

  const villaA = buildCoastalVillaGeometries(WU, 0);
  const villaB = buildCoastalVillaGeometries(WU, 1);
  for (const v of [villaA, villaB]) {
    trackGeo(v.wallGeo);
    trackGeo(v.roofGeo);
    trackGeo(v.winGeo);
    trackGeo(v.trimGeo);
  }

  const villaPlacementsA = [];
  const villaPlacementsB = [];
  const villaWallTints = [0xfffbf4, 0xfaeedc, 0xf7e4d2, 0xf3f5f8, 0xfbe9d6];

  for (let i = 0; i < 16; i++) {
    const latM = roadHalfWidthM + 34.0 + (i % 3) * 14.0 + coRand() * 10.0;
    const vz = -(i / 16) * TOTAL_WINDOW_WU - 28.0 * WU - coRand() * 22.0 * WU;
    const distFromFlankM = Math.max(0, latM - FLANK_START_OFFSET_M);
    const liftM = sampleFlankTerrainHeightM(distFromFlankM, vz, -1) - 0.15;
    const sc = 0.92 + coRand() * 0.34;
    const entry = {
      x: -latM * WU,
      y: BASE_GROUND_Y + liftM * WU,
      z: vz,
      rx: 0,
      ry: Math.PI * 0.5 + (coRand() - 0.5) * 0.24, // Terrace faces ocean (+X)
      rz: 0,
      sx: sc,
      sy: sc,
      sz: sc,
    };
    if (i % 2 === 0) villaPlacementsA.push(entry);
    else villaPlacementsB.push(entry);
  }

  const mountVillaBatch = (vGeos, placements) => {
    if (placements.length === 0) return;
    const wallInst = new THREE.InstancedMesh(vGeos.wallGeo, villaWallMat, placements.length);
    for (let i = 0; i < placements.length; i++) {
      tmpCol.setHex(villaWallTints[i % villaWallTints.length]);
      wallInst.setColorAt(i, tmpCol);
    }
    if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
    registerWrappedInstances(wallInst, placements, false);
    registerWrappedInstances(
      new THREE.InstancedMesh(vGeos.roofGeo, villaRoofMat, placements.length),
      placements,
      false
    );
    registerWrappedInstances(
      new THREE.InstancedMesh(vGeos.winGeo, villaWinMat, placements.length),
      placements,
      false
    );
    registerWrappedInstances(
      new THREE.InstancedMesh(vGeos.trimGeo, villaTrimMat, placements.length),
      placements,
      false
    );
  };
  mountVillaBatch(villaA, villaPlacementsA);
  mountVillaBatch(villaB, villaPlacementsB);

  // -------------------------------------------------------------------------
  // 4. ICONIC RED-AND-WHITE COASTAL LIGHTHOUSE (2 scenic coastal promontories)
  // -------------------------------------------------------------------------
  const lhGeos = buildLighthouseGeometries(WU);
  trackGeo(lhGeos.baseGeo);
  trackGeo(lhGeos.towerGeo);
  trackGeo(lhGeos.lanternGeo);
  trackGeo(lhGeos.capGeo);

  const lhStripeTex = trackTex(createLighthouseStripeTexture());
  const lhBaseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc8c0b4, roughness: 0.88, metalness: 0.04 })
  );
  const lhTowerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: lhStripeTex,
      roughness: 0.62,
      metalness: 0.06,
    })
  );
  const lhCapMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb92626, roughness: 0.45, metalness: 0.18 })
  );
  const lhLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff7d6,
      emissive: new THREE.Color(0xffd670),
      emissiveIntensity: 1.4,
      roughness: 0.12,
      metalness: 0.15,
      toneMapped: false,
    })
  );
  reactiveEmissiveMaterials.push({
    mat: lhLanternMat,
    dayIntensity: 0.55,
    duskIntensity: 2.2,
    activeIntensity: 3.1,
    partTag: 'coastal_lighthouse_beacon',
  });

  const lhPlacements = [
    { latM: roadHalfWidthM + 32.0, z: -260.0 * WU },
    { latM: roadHalfWidthM + 36.0, z: -860.0 * WU },
  ].map((p) => {
    const distFromFlankM = Math.max(0, p.latM - FLANK_START_OFFSET_M);
    const liftM = sampleFlankTerrainHeightM(distFromFlankM, p.z, -1) - 0.1;
    return {
      x: -p.latM * WU,
      y: BASE_GROUND_Y + liftM * WU,
      z: p.z,
      rx: 0,
      ry: 0,
      rz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
    };
  });

  registerWrappedInstances(
    new THREE.InstancedMesh(lhGeos.baseGeo, lhBaseMat, lhPlacements.length),
    lhPlacements,
    false
  );
  registerWrappedInstances(
    new THREE.InstancedMesh(lhGeos.towerGeo, lhTowerMat, lhPlacements.length),
    lhPlacements,
    false
  );
  registerWrappedInstances(
    new THREE.InstancedMesh(lhGeos.lanternGeo, lhLanternMat, lhPlacements.length),
    lhPlacements,
    false
  );
  registerWrappedInstances(
    new THREE.InstancedMesh(lhGeos.capGeo, lhCapMat, lhPlacements.length),
    lhPlacements,
    false
  );

  // -------------------------------------------------------------------------
  // 5. BOBBING WHITE SAILBOATS & LUXURY YACHTS ON THE OPEN PACIFIC OCEAN (+X)
  // -------------------------------------------------------------------------
  const boatHullMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6f8fb,
      roughness: 0.24,
      metalness: 0.12,
      envMapIntensity: 0.85,
    })
  );
  const boatTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      roughness: 0.36,
      metalness: 0.32,
      envMapIntensity: 0.72,
    })
  );
  const boatSailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffcf6,
      roughness: 0.68,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  const yachtGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x102238,
      roughness: 0.10,
      metalness: 0.76,
      envMapIntensity: 1.35,
    })
  );

  const sbGeos = buildSailboatGeometries(WU);
  const ytGeos = buildCoastalYachtGeometries(WU);
  trackGeo(sbGeos.hullGeo);
  trackGeo(sbGeos.trimGeo);
  trackGeo(sbGeos.sailGeo);
  trackGeo(ytGeos.hullGeo);
  trackGeo(ytGeos.glassGeo);
  trackGeo(ytGeos.trimGeo);

  const bobbingVessels = [];
  const waterSurfaceY = BASE_GROUND_Y - 1.55 * WU;

  // 8 graceful white sailboats cruising across the sparkling bay
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(sbGeos.hullGeo, boatHullMat));
    g.add(new THREE.Mesh(sbGeos.trimGeo, boatTrimMat));
    g.add(new THREE.Mesh(sbGeos.sailGeo, boatSailMat));
    const latM = roadHalfWidthM + 24.0 + coRand() * 78.0;
    const baseZ = -(i / 8) * TOTAL_WINDOW_WU - coRand() * 40.0 * WU;
    const sc = 0.88 + coRand() * 0.42;
    g.scale.setScalar(sc);
    landmarksGroup.add(g);
    bobbingVessels.push({
      group: g,
      x: latM * WU,
      baseY: waterSurfaceY - 0.12 * WU,
      baseZ,
      baseYaw: (i % 2 === 0 ? 0.18 : Math.PI - 0.22) + (coRand() - 0.5) * 0.45,
      bobAmp: (0.14 + coRand() * 0.08) * WU,
      bobSpeed: 1.3 + coRand() * 0.5,
      phase: coRand() * Math.PI * 2,
    });
  }

  // 4 luxury white yachts cruising slightly farther offshore
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(ytGeos.hullGeo, boatHullMat));
    g.add(new THREE.Mesh(ytGeos.glassGeo, yachtGlassMat));
    g.add(new THREE.Mesh(ytGeos.trimGeo, boatTrimMat));
    const latM = roadHalfWidthM + 42.0 + coRand() * 68.0;
    const baseZ = -(i / 4) * TOTAL_WINDOW_WU - 75.0 * WU - coRand() * 35.0 * WU;
    const sc = 0.95 + coRand() * 0.35;
    g.scale.setScalar(sc);
    landmarksGroup.add(g);
    bobbingVessels.push({
      group: g,
      x: latM * WU,
      baseY: waterSurfaceY - 0.18 * WU,
      baseZ,
      baseYaw: (i % 2 === 0 ? -0.14 : Math.PI + 0.16) + (coRand() - 0.5) * 0.3,
      bobAmp: (0.10 + coRand() * 0.05) * WU,
      bobSpeed: 1.05 + coRand() * 0.35,
      phase: coRand() * Math.PI * 2,
    });
  }

  // -------------------------------------------------------------------------
  // 6. SCENIC DISTANT BAY ISLANDS (Far across the open ocean, +135m..+195m)
  // -------------------------------------------------------------------------
  const islandGeo = trackGeo(buildDistantBayIslandGeometry(WU));
  const islandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.02,
      envMapIntensity: 0.22,
      vertexColors: true,
    })
  );
  const islandPlacements = [];
  for (let i = 0; i < 6; i++) {
    const latM = roadHalfWidthM + 138.0 + coRand() * 54.0;
    const iz = -(i / 6) * TOTAL_WINDOW_WU - coRand() * 48.0 * WU;
    const scX = 0.95 + coRand() * 0.95;
    const scY = 0.72 + coRand() * 0.90;
    islandPlacements.push({
      x: latM * WU,
      y: waterSurfaceY - 0.8 * WU,
      z: iz,
      rx: 0,
      ry: coRand() * Math.PI * 2,
      rz: 0,
      sx: scX,
      sy: scY,
      sz: scX * (0.75 + coRand() * 0.45),
    });
  }
  registerWrappedInstances(
    new THREE.InstancedMesh(islandGeo, islandMat, islandPlacements.length),
    islandPlacements,
    false
  );

  return {
    update(t, anchorZ) {
      for (let i = 0; i < bobbingVessels.length; i++) {
        const v = bobbingVessels[i];
        const wz = wrapZAroundAnchor(v.baseZ, anchorZ);
        const wave = Math.sin(t * v.bobSpeed + v.phase);
        const roll = Math.cos(t * v.bobSpeed * 0.85 + v.phase) * 0.045;
        const pitch = Math.sin(t * v.bobSpeed * 1.15 + v.phase + 0.7) * 0.024;
        v.group.position.set(v.x, v.baseY + wave * v.bobAmp, wz);
        v.group.rotation.set(pitch, v.baseYaw, roll);
      }
      // Subtle lighthouse beacon pulse
      if (lhLanternMat) {
        const pulse = 0.82 + 0.36 * Math.sin(t * 2.4);
        lhLanternMat.emissiveIntensity = (lhLanternMat.userData.baseBeaconInt ?? 1.4) * pulse;
      }
    },
    applyTod(todKey) {
      if (lhLanternMat) {
        lhLanternMat.userData.baseBeaconInt =
          todKey === 'night' ? 3.2 : todKey === 'sunset' || todKey === 'dawn' ? 2.2 : 0.65;
      }
    },
  };
}
