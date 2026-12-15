import * as THREE from 'three';

/**
 * Grounded Tyre & Under-Chassis Ambient Contact Shadow System
 * Directly adapted from LibreCorsa (`tyre-contact-shadow.ts`) and scaled
 * cleanly to Chase Master's world coordinate system (`WORLD_UNITS_PER_METER = 0.003388`).
 *
 * Implements:
 *  - Soft quadratic-falloff radial tyre contact wedge texture (`shadowTexture`)
 *    with dark rubber patch core + feather penumbra (zero hard oval edges).
 *  - Per-wheel contact-shadow quads (`createTyreContactShadow` + `placeTyreContactShadow`)
 *    lifted by `LIFT_WU = 0.012m * 0.003388` with `polygonOffset` so zero Z-fighting
 *    occurs on sunlit asphalt, wet roads, or the showroom turntable.
 *  - Complete `createVehicleContactShadowRig` combining grounded under-chassis AO +
 *    4 individual tyre-patch wedge shadows for both player Supercars and pooled civilian traffic.
 */

export const WORLD_UNITS_PER_METER = 0.003388;

// LibreCorsa physical metric dimensions converted cleanly to Chase Master world units
const LIFT_M = 0.014;
const WEDGE_M = 0.34;
const SHADOW_OPACITY_CAR = 0.84;
const SHADOW_OPACITY_TRAFFIC = 0.80;

let sharedTyreShadowTex: THREE.CanvasTexture | null = null;
let sharedUnderbodyShadowTex: THREE.CanvasTexture | null = null;
let sharedUnitQuadGeo: THREE.PlaneGeometry | null = null;

function getSharedUnitQuadGeo(): THREE.PlaneGeometry {
  if (!sharedUnitQuadGeo) {
    sharedUnitQuadGeo = new THREE.PlaneGeometry(1, 1);
    sharedUnitQuadGeo.rotateX(-Math.PI / 2);
  }
  return sharedUnitQuadGeo;
}

/**
 * LibreCorsa procedural quadratic-falloff contact shadow texture for individual tyre patches.
 */
export function getTyreContactShadowTexture(): THREE.CanvasTexture {
  if (sharedTyreShadowTex) return sharedTyreShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      const ny = (y + 0.5) / size * 2 - 1;
      for (let x = 0; x < size; x++) {
        const nx = (x + 0.5) / size * 2 - 1;
        // Slightly elongated tyre footprint along Z (ny) with tight dark patch core
        const r = Math.hypot(nx * 1.18, ny * 0.96);
        const core = Math.max(0, 1 - r);
        const alpha = Math.pow(core, 1.85) * 0.96;
        const idx = (y * size + x) * 4;
        d[idx] = 2;
        d[idx + 1] = 4;
        d[idx + 2] = 8;
        d[idx + 3] = Math.round(THREE.MathUtils.clamp(alpha, 0, 1) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedTyreShadowTex = tex;
  return tex;
}

/**
 * Soft elliptical under-body ambient-occlusion shadow texture (plants chassis firmly onto asphalt).
 */
export function getUnderbodyContactShadowTexture(): THREE.CanvasTexture {
  if (sharedUnderbodyShadowTex) return sharedUnderbodyShadowTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(0.84, 1.0);
    const outer = ctx.createRadialGradient(0, 0, 18, 0, 0, 120);
    outer.addColorStop(0.0, 'rgba(0, 0, 0, 0.95)');
    outer.addColorStop(0.42, 'rgba(2, 4, 8, 0.84)');
    outer.addColorStop(0.70, 'rgba(2, 4, 10, 0.44)');
    outer.addColorStop(0.90, 'rgba(2, 4, 10, 0.12)');
    outer.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(0, 0, 120, 0, Math.PI * 2);
    ctx.fill();

    // Dense floorpan core under splitter/sills/diffuser
    const core = ctx.createRadialGradient(0, 0, 10, 0, 0, 74);
    core.addColorStop(0.0, 'rgba(0, 0, 0, 0.92)');
    core.addColorStop(0.62, 'rgba(0, 0, 0, 0.62)');
    core.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = core;
    ctx.scale(0.76, 1.06);
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedUnderbodyShadowTex = tex;
  return tex;
}

/**
 * Creates a single grounded tyre contact-shadow mesh matching LibreCorsa's `createTyreContactShadow`.
 * Width & patch length are passed in meters and automatically scaled to Chase Master world units.
 */
export function createTyreContactShadow(
  tyreWidthM: number,
  tyreRadiusM: number,
  worldScale = WORLD_UNITS_PER_METER
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getTyreContactShadowTexture(),
    transparent: true,
    opacity: SHADOW_OPACITY_CAR,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  const mesh = new THREE.Mesh(getSharedUnitQuadGeo(), mat);
  mesh.name = 'TyreContactShadow';
  mesh.userData.isContactShadow = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;

  const wWu = (tyreWidthM + WEDGE_M * 0.85) * worldScale;
  const lWu = (tyreRadiusM * 1.95 + WEDGE_M) * worldScale;
  mesh.scale.set(wWu, 1, lWu);
  return mesh;
}

/**
 * Places a single tyre contact-shadow mesh cleanly onto the ground plane below a wheel.
 */
export function placeTyreContactShadow(
  mesh: THREE.Mesh,
  x: number,
  groundY: number,
  z: number,
  headingRad: number,
  worldScale = WORLD_UNITS_PER_METER
): void {
  mesh.position.set(x, groundY + LIFT_M * worldScale, z);
  mesh.rotation.y = headingRad;
}

export interface VehicleContactShadowRig {
  group: THREE.Group;
  underbodyMesh: THREE.Mesh;
  tyreMeshes: THREE.Mesh[];
  materials: THREE.Material[];
  setVisible: (visible: boolean) => void;
  setAirborneLift: (hopHeightWu: number, parentScaleY?: number) => void;
  dispose: () => void;
}

export interface VehicleContactShadowOptions {
  width: number;
  length: number;
  wheelOffsets?: Array<[number, number]>;
  isTraffic?: boolean;
  includePerWheelPads?: boolean;
  opacity?: number;
}

/**
 * Builds a complete, zero-Z-fighting grounded contact shadow rig (under-chassis AO +
 * 4 soft radial tyre contact patches) scaled to Chase Master's world coordinates.
 * Works identically for AAA Supercars and pooled civilian traffic vehicles.
 */
export function createVehicleContactShadowRig(
  opts: VehicleContactShadowOptions
): VehicleContactShadowRig {
  const width = Math.max(0.004, opts.width);
  const length = Math.max(0.008, opts.length);
  const isTraffic = Boolean(opts.isTraffic);
  const includePerWheelPads = opts.includePerWheelPads !== false;
  const baseOpacity = opts.opacity ?? (isTraffic ? SHADOW_OPACITY_TRAFFIC : 0.92);

  const group = new THREE.Group();
  group.name = isTraffic ? 'TrafficContactShadowRig' : 'SupercarContactShadowRig';
  group.userData.isContactShadow = true;

  const quadGeo = getSharedUnitQuadGeo();
  const materials: THREE.Material[] = [];

  const underMat = new THREE.MeshBasicMaterial({
    map: getUnderbodyContactShadowTexture(),
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  materials.push(underMat);

  const underbodyMesh = new THREE.Mesh(quadGeo, underMat);
  underbodyMesh.name = 'UnderbodyContactShadow';
  underbodyMesh.userData.isContactShadow = true;
  underbodyMesh.castShadow = false;
  underbodyMesh.receiveShadow = false;
  underbodyMesh.scale.set(width * 1.18, 1, length * 1.12);
  underbodyMesh.position.set(0, LIFT_M * WORLD_UNITS_PER_METER, 0);
  underbodyMesh.renderOrder = 1;
  group.add(underbodyMesh);

  const tyreMeshes: THREE.Mesh[] = [];
  if (includePerWheelPads) {
    const padMat = new THREE.MeshBasicMaterial({
      map: getTyreContactShadowTexture(),
      transparent: true,
      opacity: isTraffic ? 0.78 : 0.94,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    materials.push(padMat);

    const offsets: Array<[number, number]> = opts.wheelOffsets ?? [
      [-width * 0.42, length * 0.31],
      [width * 0.42, length * 0.31],
      [-width * 0.43, -length * 0.30],
      [width * 0.43, -length * 0.30],
    ];

    const padW = width * 0.34;
    const padL = length * 0.25;
    const padY = (LIFT_M + 0.005) * WORLD_UNITS_PER_METER;

    for (let i = 0; i < offsets.length; i++) {
      const pad = new THREE.Mesh(quadGeo, padMat);
      pad.name = `TyreContactPatch_${i}`;
      pad.userData.isContactShadow = true;
      pad.castShadow = false;
      pad.receiveShadow = false;
      pad.scale.set(padW, 1, padL);
      pad.position.set(offsets[i][0], padY, offsets[i][1]);
      pad.renderOrder = 2;
      group.add(pad);
      tyreMeshes.push(pad);
    }
  }

  return {
    group,
    underbodyMesh,
    tyreMeshes,
    materials,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    setAirborneLift(hopHeightWu: number, parentScaleY = 1.0) {
      const h = Math.max(0, hopHeightWu);
      const safeScale = Math.max(0.01, parentScaleY);
      group.position.y = -h / safeScale;
      const shrink = 1.0 / (1.0 + h * 90.0);
      group.scale.set(shrink, 1.0, shrink);
      const fade = Math.exp(-h * 65.0);
      underMat.opacity = Math.max(0.06, baseOpacity * fade);
      if (materials[1] && 'opacity' in materials[1]) {
        (materials[1] as THREE.MeshBasicMaterial).opacity = Math.max(0.05, (isTraffic ? 0.78 : 0.94) * fade);
      }
    },
    dispose() {
      for (let i = 0; i < materials.length; i++) {
        materials[i].dispose();
      }
    },
  };
}
