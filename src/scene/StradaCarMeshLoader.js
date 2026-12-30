import * as THREE from 'three';
import { createRearLicensePlateMesh } from './CarCosmetics3D.js';

/**
 * Lightweight standalone loader for Strada STR1 binary `.car` models
 * (`public/models/0.car` = Corsa 6S, `1.car` = Falco R, `2.car` = Strale 82).
 *
 * Splits geometry into 5 draw-call buckets (paint, glass, trim/vertexColor,
 * headlights, taillights) so paint/night-lights/spin/steer/shadows work identically
 * to GLB supercars inside Chase Master's Lobby & Garage.
 */
const FINISH_COLORS = {
  0: [0.38, 0.42, 0.46],
  1: [0.025, 0.038, 0.049],
  2: [0.032, 0.035, 0.042],
  3: [0.021, 0.022, 0.026],
  4: [0.58, 0.60, 0.64],
  5: [0.76, 0.78, 0.82],
  6: [0.072, 0.071, 0.074],
  7: [0.48, 0.015, 0.028],
  8: [0.68, 0.022, 0.036],
  9: [0.74, 0.024, 0.038],
  10: [0.85, 0.90, 0.98],
  11: [0.91, 0.891, 0.813],
  12: [0.02, 0.197, 0.54],
  13: [0.95, 0.634, 0.038],
  14: [0.053, 0.056, 0.064],
  15: [0.42, 0.45, 0.50],
  16: [0.74, 0.053, 0.015],
  17: [0.23, 0.22, 0.21],
  18: [0.092, 0.091, 0.088],
  19: [0.018, 0.021, 0.023],
  20: [0.39, 0.357, 0.293],
};

const parsedCache = new Map();
const inflightCache = new Map();

// Raw Strada `.car` meter measurements (wheel bottom = y 0, rear = +Z before PI flip)
const STRADA_CAR_META = {
  strada_corsa_6s: {
    num: 0,
    defaultPaint: '#626a76',
    targetLength: 0.0214,
    plate: { w: 0.5083, h: 0.1025, y: 0.3864, z: 2.2672, tilt: 0.0927 },
    exhaust: { x: 0.544, y: 0.207, z: 2.268 },
  },
  strada_falco_r: {
    num: 1,
    defaultPaint: '#ab1e0a',
    targetLength: 0.0218,
    plate: { w: 0.5083, h: 0.1025, y: 0.4044, z: 2.3382, tilt: 0.0927 },
    exhaust: { x: 0.484, y: 0.474, z: 2.368 },
  },
  strada_strale_82: {
    num: 2,
    defaultPaint: '#0e5148',
    targetLength: 0.0210,
    plate: { w: 0.5083, h: 0.1025, y: 0.3466, z: 2.1677, tilt: 0.0927 },
    exhaust: { x: 0.518, y: 0.195, z: 2.190 },
  },
};

export function isStradaCarId(carId) {
  return Boolean(STRADA_CAR_META[String(carId || '').trim().toLowerCase()]);
}

function linearToSRGBByte(v) {
  const c = Math.max(0, Math.min(1, v));
  return c;
}

function parseStradaBinary(buf) {
  if (new Uint32Array(buf, 0, 1)[0] !== 0x31525453) {
    throw new Error('Invalid STR1 car header');
  }
  const [offset, radius, frontRadius, rear, front, tail] = new Float32Array(buf, 4, 6);
  let p = 28;
  const readGroup = () => {
    const [n, i] = new Uint32Array(buf, p, 2);
    p += 8;
    const v = new Int16Array(buf, p, n * 8);
    p += n * 16;
    const idx = new Uint32Array(buf, p, i);
    p += i * 4;
    const pos = new Float32Array(n * 3);
    const norm = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const matIds = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const o = k * 8;
      pos[k * 3] = v[o] / 12000;
      pos[k * 3 + 1] = v[o + 1] / 12000;
      pos[k * 3 + 2] = v[o + 2] / 12000;
      norm[k * 3] = v[o + 3] / 32767;
      norm[k * 3 + 1] = v[o + 4] / 32767;
      norm[k * 3 + 2] = v[o + 5] / 32767;
      const m = v[o + 6] & 255;
      matIds[k] = m;
      const rgb = FINISH_COLORS[m] || [0.14, 0.14, 0.16];
      col[k * 3] = linearToSRGBByte(rgb[0]);
      col[k * 3 + 1] = linearToSRGBByte(rgb[1]);
      col[k * 3 + 2] = linearToSRGBByte(rgb[2]);
    }
    return { n, pos, norm, col, matIds, idx };
  };
  const body = readGroup();
  const wheel = readGroup();
  return { offset, radius, frontRadius, rear, front, tail, body, wheel };
}

async function fetchStradaCarData(num, lite = false) {
  const cacheKey = `${num}:${lite ? 'lite' : 'full'}`;
  if (parsedCache.has(cacheKey)) return parsedCache.get(cacheKey);
  if (inflightCache.has(cacheKey)) return inflightCache.get(cacheKey);

  const url = `/models/${num}${lite ? '-lite' : ''}.car`;
  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
      return res.arrayBuffer();
    })
    .then((buf) => {
      const data = parseStradaBinary(buf);
      parsedCache.set(cacheKey, data);
      inflightCache.delete(cacheKey);
      return data;
    })
    .catch((err) => {
      inflightCache.delete(cacheKey);
      throw err;
    });
  inflightCache.set(cacheKey, promise);
  return promise;
}

function buildBucketGeometry(group, bucketIndices) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(group.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(group.norm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(group.col, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(bucketIndices), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function makeSoftContactShadowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0.0, 'rgba(0,0,0,0.92)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.52)');
    grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

let sharedShadowTex = null;

export async function createStradaCarInstance(carId, customPaintHex = null, options = null) {
  const key = String(carId || 'strada_corsa_6s').trim().toLowerCase();
  const meta = STRADA_CAR_META[key] || STRADA_CAR_META.strada_corsa_6s;
  const useLite = Boolean(options?.lite);
  const data = await fetchStradaCarData(meta.num, useLite);

  const ownedGeometries = [];
  const ownedMaterials = [];

  const paintColor = new THREE.Color(customPaintHex || meta.defaultPaint);
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.25,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1218,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.86,
    envMapIntensity: 1.65,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.86,
    roughness: 0.24,
    envMapIntensity: 1.3,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.16,
    roughness: 0.62,
    envMapIntensity: 0.9,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf0f6ff,
    emissive: 0xdbeafe,
    emissiveIntensity: 1.1,
    roughness: 0.12,
    metalness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.9,
    roughness: 0.16,
    metalness: 0.2,
  });
  ownedMaterials.push(paintMat, glassMat, metalMat, trimMat, headlightMat, taillightMat);

  // Partition body triangles by material category for crisp PBR finishes
  const idxPaint = [];
  const idxGlass = [];
  const idxMetal = [];
  const idxHead = [];
  const idxTail = [];
  const idxTrim = [];
  const { matIds, idx } = data.body;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const m = matIds[a];
    if (m === 0) idxPaint.push(a, b, c);
    else if (m === 1) idxGlass.push(a, b, c);
    else if (m === 4 || m === 5 || m === 15) idxMetal.push(a, b, c);
    else if (m === 10) idxHead.push(a, b, c);
    else if (m === 7 || m === 8 || m === 9) idxTail.push(a, b, c);
    else idxTrim.push(a, b, c);
  }

  const innerGroup = new THREE.Group();
  innerGroup.name = `StradaInner_${key}`;
  // Strada models face -Z; rotate PI so front faces +Z in Lobby/Garage
  innerGroup.rotation.y = Math.PI;

  const addBucket = (indices, mat, name, carZone = 'ignore') => {
    if (!indices.length) return null;
    const g = buildBucketGeometry(data.body, indices);
    ownedGeometries.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.userData.carZone = carZone;
    mesh.castShadow = !useLite;
    mesh.receiveShadow = true;
    innerGroup.add(mesh);
    return mesh;
  };
  addBucket(idxPaint, paintMat, `${key}_paint`, 'body');
  const glassMesh = addBucket(idxGlass, glassMat, `${key}_glass`, 'glass');
  if (glassMesh) {
    // Draw windshield glass AFTER stripe overlay (paintMesh.renderOrder + 1 = 1) so livery never covers glass
    glassMesh.renderOrder = 2;
  }
  addBucket(idxMetal, metalMat, `${key}_metal`, 'ignore');
  addBucket(idxTrim, trimMat, `${key}_trim`, 'ignore');
  addBucket(idxHead, headlightMat, `${key}_headlights`, 'drl');
  addBucket(idxTail, taillightMat, `${key}_taillights`, 'ignore');

  // Shared wheel geometry (build once per car)
  const wIdxMetal = [];
  const wIdxTrim = [];
  for (let i = 0; i < data.wheel.idx.length; i += 3) {
    const a = data.wheel.idx[i], b = data.wheel.idx[i + 1], c = data.wheel.idx[i + 2];
    const m = data.wheel.matIds[a];
    if (m === 4 || m === 5 || m === 15) wIdxMetal.push(a, b, c);
    else wIdxTrim.push(a, b, c);
  }
  const wMetalGeo = wIdxMetal.length ? buildBucketGeometry(data.wheel, wIdxMetal) : null;
  const wTrimGeo = wIdxTrim.length ? buildBucketGeometry(data.wheel, wIdxTrim) : null;
  if (wMetalGeo) ownedGeometries.push(wMetalGeo);
  if (wTrimGeo) ownedGeometries.push(wTrimGeo);

  const wheelRecords = [];
  const frontSteerPivots = [];
  const corners = [
    { x: -data.offset, y: data.frontRadius, z: data.front, isFront: true, flip: false },
    { x: data.offset, y: data.frontRadius, z: data.front, isFront: true, flip: true },
    { x: -data.offset, y: data.radius, z: data.rear, isFront: false, flip: false },
    { x: data.offset, y: data.radius, z: data.rear, isFront: false, flip: true },
  ];
  for (const c of corners) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(c.x, c.y, c.z);
    const spinPivot = new THREE.Group();
    const orient = new THREE.Group();
    if (c.flip) orient.rotation.y = Math.PI;
    if (wMetalGeo) {
      const m = new THREE.Mesh(wMetalGeo, metalMat);
      m.userData.carZone = 'rim';
      m.castShadow = !useLite;
      m.receiveShadow = true;
      orient.add(m);
    }
    if (wTrimGeo) {
      const m = new THREE.Mesh(wTrimGeo, trimMat);
      m.userData.carZone = 'ignore';
      m.castShadow = !useLite;
      m.receiveShadow = true;
      orient.add(m);
    }
    spinPivot.add(orient);
    steerPivot.add(spinPivot);
    innerGroup.add(steerPivot);
    wheelRecords.push({ spinPivot, isFront: c.isFront });
    if (c.isFront) frontSteerPivots.push(steerPivot);
  }

  // Scale to exact Chase Master world units matching the 13 GLB supercars
  const rawBox = new THREE.Box3().setFromObject(innerGroup);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const scaleFactor = meta.targetLength / Math.max(0.01, rawSize.z);
  innerGroup.scale.setScalar(scaleFactor);
  innerGroup.position.set(0, -rawBox.min.y * scaleFactor, 0);

  const modelContainer = new THREE.Group();
  modelContainer.add(innerGroup);

  const assemblyRoot = new THREE.Group();
  assemblyRoot.name = `StradaCar_${key}`;
  assemblyRoot.add(modelContainer);

  const scaledBox = new THREE.Box3().setFromObject(modelContainer);
  const scaledSize = new THREE.Vector3();
  scaledBox.getSize(scaledSize);

  // Soft contact shadow quad directly under the car (renderOrder -1 so additive underbody neon at 0 glows cleanly on top!)
  if (!sharedShadowTex) sharedShadowTex = makeSoftContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: sharedShadowTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  shadowMat.userData.isContactShadow = true;
  shadowMat.userData.carZone = 'ignore';
  ownedMaterials.push(shadowMat);
  const shadowGeo = new THREE.PlaneGeometry(scaledSize.x * 1.24, scaledSize.z * 1.14);
  ownedGeometries.push(shadowGeo);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.name = 'contact_shadow_quad';
  shadowMesh.userData.isContactShadow = true;
  shadowMesh.userData.carZone = 'ignore';
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.00004;
  shadowMesh.renderOrder = -1;
  assemblyRoot.add(shadowMesh);

  // Attach dynamic 3D rear license plate directly over the baked Strada VR plate rectangle
  if (meta.plate) {
    const plateW = meta.plate.w * scaleFactor * 1.03;
    const plateH = Math.max(meta.plate.h * scaleFactor * 1.12, plateW * 0.24);
    const rearPlate = createRearLicensePlateMesh(plateW, plateH);
    if (rearPlate) {
      rearPlate.traverse((o) => {
        if (o.userData) o.userData.carZone = 'ignore';
        if (o.material?.userData) o.material.userData.carZone = 'ignore';
      });
      rearPlate.position.set(
        0,
        (meta.plate.y - rawBox.min.y) * scaleFactor,
        -(meta.plate.z + 0.008) * scaleFactor
      );
      rearPlate.rotation.x = meta.plate.tilt;
      modelContainer.add(rearPlate);
    }
  }

  // Exact binary-measured exhaust nozzle positions in scaled Chase Master coords (front=+Z, rear=-Z)
  const exCfg = meta.exhaust || { x: 0.50, y: 0.22, z: 2.24 };
  const exX = exCfg.x * scaleFactor;
  const exY = (exCfg.y - rawBox.min.y) * scaleFactor;
  const exZ = -exCfg.z * scaleFactor;

  let wheelSpinAccum = 0;
  const spinWheels = (deltaAngle = 0) => {
    wheelSpinAccum += deltaAngle;
    for (const r of wheelRecords) r.spinPivot.rotation.x = wheelSpinAccum;
  };
  const steerFrontWheels = (angleRad = 0) => {
    for (const p of frontSteerPivots) p.rotation.y = angleRad;
  };
  const setPaint = (hex) => {
    if (!hex) return;
    try {
      paintMat.color.set(hex);
    } catch {
      // ignore invalid hex
    }
  };
  const setBraking = (braking) => {
    taillightMat.emissiveIntensity = braking ? 2.4 : 0.9;
  };
  const setShowroomNightMix = (mix = 0) => {
    const t = Math.max(0, Math.min(1, mix));
    headlightMat.emissiveIntensity = 0.9 + t * 2.6;
    taillightMat.emissiveIntensity = 0.85 + t * 1.5;
    shadowMat.opacity = 0.74 + t * 0.12;
  };

  assemblyRoot.userData.__sourceModelRoot = innerGroup;
  assemblyRoot.userData.__isStradaCar = true;

  return {
    carId: key,
    isSupercar: true,
    isStradaCar: true,
    assemblyRoot,
    modelContainer,
    bounds: {
      width: scaledSize.x,
      height: scaledSize.y,
      length: scaledSize.z,
      minY: 0.0,
    },
    exhaustNozzlePos: { x: exX, y: exY, z: exZ },
    exhaustSockets: [
      { x: -exX, y: exY, z: exZ },
      { x: exX, y: exY, z: exZ },
    ],
    wheelNodes: wheelRecords.map((r) => r.spinPivot),
    frontWheels: frontSteerPivots,
    rearWheels: wheelRecords.filter((r) => !r.isFront).map((r) => r.spinPivot),
    spinWheels,
    steerFrontWheels,
    setPaint,
    setRim() {},
    setRimFinish() {},
    setDrlTint(hex) {
      if (!hex) return;
      try {
        headlightMat.emissive.set(hex);
      } catch {
        // ignore
      }
    },
    setSpoiler() {},
    setUpgrades() {},
    setBraking,
    setShowroomNightMix,
    updateContactShadow() {},
    dispose() {
      for (const g of ownedGeometries) g?.dispose?.();
      for (const m of ownedMaterials) m?.dispose?.();
    },
  };
}
