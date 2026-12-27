import * as THREE from 'three';
import { WORLD_UNITS_PER_METER } from './worldScale';

/**
 * Grounded Soft Ambient Contact Shadows + Per-Wheel Suspension Load Attenuation
 * Adapted from LibreCorsa (`tyre-contact-shadow.ts`) for Chase Master (`WORLD_UNITS_PER_METER = 0.003388`).
 *
 * Deep Upgrade Part 2:
 *  - Tighter, richer under-chassis ambient occlusion core + soft feather penumbra so every car
 *    sits firmly planted on asphalt and showroom floor with zero floating gap.
 *  - Per-wheel contact shadow materials (`wheelMaterials[4]`) with `setWheelLoads(fl, fr, rl, rr,
 *    hopHeightWu, parentScaleY)` responding dynamically to pitch/roll weight transfer (braking
 *    loads fronts, hard acceleration loads rears, cornering/drifting shifts lateral weight) and
 *    airborne jump lift!
 */

const WU = WORLD_UNITS_PER_METER;
const CHASSIS_SHADOW_OFFSET_Y = 0.00002;
const WHEEL_SHADOW_OFFSET_Y = 0.00003;

let sharedChassisShadowTex: THREE.CanvasTexture | null = null;
let sharedWheelContactTex: THREE.CanvasTexture | null = null;
let sharedUnitQuadGeo: THREE.PlaneGeometry | null = null;

function getSharedUnitQuadGeo(): THREE.PlaneGeometry {
  if (!sharedUnitQuadGeo) {
    sharedUnitQuadGeo = new THREE.PlaneGeometry(1, 1);
    sharedUnitQuadGeo.rotateX(-Math.PI / 2);
  }
  return sharedUnitQuadGeo;
}

function getSharedChassisShadowTex(): THREE.CanvasTexture {
  if (sharedChassisShadowTex) return sharedChassisShadowTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // 1. Soft atmospheric ambient-occlusion skirt around vehicle silhouette
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(0.84, 1.04);
    const outer = ctx.createRadialGradient(0, 0, 14, 0, 0, 112);
    outer.addColorStop(0.0, 'rgba(0, 0, 0, 0.94)');
    outer.addColorStop(0.46, 'rgba(2, 4, 9, 0.80)');
    outer.addColorStop(0.74, 'rgba(3, 5, 11, 0.34)');
    outer.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(0, 0, 112, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Crisp pitch-dark under-floorpan / splitter / diffuser umbra core
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(0.60, 0.90);
    const core = ctx.createRadialGradient(0, 0, 10, 0, 0, 94);
    core.addColorStop(0.0, 'rgba(0, 0, 0, 0.98)');
    core.addColorStop(0.60, 'rgba(0, 2, 5, 0.90)');
    core.addColorStop(0.86, 'rgba(0, 2, 6, 0.36)');
    core.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 94, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedChassisShadowTex = tex;
  return tex;
}

function getSharedWheelContactTex(): THREE.CanvasTexture {
  if (sharedWheelContactTex) return sharedWheelContactTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(64, 64);
    ctx.scale(0.74, 1.18);
    const grad = ctx.createRadialGradient(0, 0, 5, 0, 0, 48);
    grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.98)');
    grad.addColorStop(0.45, 'rgba(0, 1, 4, 0.84)');
    grad.addColorStop(0.78, 'rgba(1, 2, 6, 0.32)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedWheelContactTex = tex;
  return tex;
}

export interface VehicleContactShadowOptions {
  width: number;
  length: number;
  /** Optional [x, z] wheel positions in local vehicle units (ordered FL, FR, RL, RR when 4 provided). */
  wheelOffsets?: ReadonlyArray<readonly [number, number]>;
  isTraffic?: boolean;
  includePerWheelPads?: boolean;
  opacity?: number;
}

export interface VehicleContactShadowRig {
  group: THREE.Group;
  chassisMesh: THREE.Mesh;
  wheelMeshes: THREE.Mesh[];
  materials: THREE.MeshBasicMaterial[];
  setOpacity: (opacity01: number) => void;
  setAirborneLift: (hopHeightWu: number, parentScaleY?: number) => void;
  /**
   * Updates per-wheel contact shadow opacity & footprint scale from real-time suspension loads
   * (`0.0 = unloaded/lifted`, `1.0 = neutral`, `1.4 = heavily compressed`), plus airborne hop lift.
   */
  setWheelLoads: (
    flLoad: number,
    frLoad: number,
    rlLoad: number,
    rrLoad: number,
    hopHeightWu?: number,
    parentScaleY?: number
  ) => void;
  dispose: () => void;
}

export function createVehicleContactShadowRig(
  options: VehicleContactShadowOptions
): VehicleContactShadowRig {
  const width = Math.max(0.005, options.width);
  const length = Math.max(0.010, options.length);
  const isTraffic = Boolean(options.isTraffic);
  const baseOpacity = Math.max(0.2, Math.min(1.0, options.opacity ?? (isTraffic ? 0.90 : 0.96)));
  const includeWheels = options.includePerWheelPads !== false;

  const group = new THREE.Group();
  group.name = 'LibreCorsaContactShadowRig';
  group.userData.isContactShadowRig = true;
  group.userData.carZone = 'ignore';

  const unitQuad = getSharedUnitQuadGeo();
  const materials: THREE.MeshBasicMaterial[] = [];

  const chassisOffsetY = length * 0.0009;
  const wheelOffsetY = length * 0.0011;
  const wheelBaseOpacity = isTraffic ? baseOpacity * 0.72 : 0.62;

  // 1. Under-chassis soft AO + umbra shadow plane (NormalBlending, depthWrite: false)
  const chassisMat = new THREE.MeshBasicMaterial({
    name: 'ContactShadow_ChassisAO',
    map: getSharedChassisShadowTex(),
    color: 0x000000,
    transparent: true,
    opacity: baseOpacity * 0.74,
    blending: THREE.NormalBlending,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  chassisMat.userData.carZone = 'ignore';
  chassisMat.userData.isContactShadow = true;
  materials.push(chassisMat);

  const chassisW = width * 1.03;
  const chassisL = length * 0.99;
  const chassisMesh = new THREE.Mesh(unitQuad, chassisMat);
  chassisMesh.name = 'ChassisContactAO';
  chassisMesh.userData.carZone = 'ignore';
  chassisMesh.userData.isContactShadow = true;
  chassisMesh.scale.set(chassisW, 1, chassisL);
  chassisMesh.position.set(0, chassisOffsetY, 0);
  chassisMesh.renderOrder = 2;
  chassisMesh.castShadow = false;
  chassisMesh.receiveShadow = false;
  group.add(chassisMesh);

  // 2. Per-wheel elliptical tyre contact-patch AO pads (FL, FR, RL, RR)
  const wheelMeshes: THREE.Mesh[] = [];
  const wheelMaterials: THREE.MeshBasicMaterial[] = [];
  const baseWheelScaleX = Math.max(0.22 * WU, width * 0.145);
  const baseWheelScaleZ = Math.max(0.46 * WU, length * 0.105);

  if (includeWheels) {
    // Normalize/sort wheel offsets into [FL, FR, RL, RR] order if 4 are provided
    let offsets: ReadonlyArray<readonly [number, number]> =
      options.wheelOffsets && options.wheelOffsets.length >= 4
        ? options.wheelOffsets.slice(0, 4)
        : [
            [-width * 0.40, length * 0.30],
            [+width * 0.40, length * 0.30],
            [-width * 0.40, -length * 0.30],
            [+width * 0.40, -length * 0.30],
          ];

    // Sort cleanly so index 0=FL (-x, +z), 1=FR (+x, +z), 2=RL (-x, -z), 3=RR (+x, -z)
    if (options.wheelOffsets && options.wheelOffsets.length >= 4) {
      const sorted = [...offsets].sort((a, b) => {
        const frontA = a[1] >= 0 ? 0 : 1;
        const frontB = b[1] >= 0 ? 0 : 1;
        if (frontA !== frontB) return frontA - frontB;
        return a[0] - b[0];
      });
      offsets = sorted;
    }

    const wheelTex = getSharedWheelContactTex();
    // For traffic vehicles share 1 wheel material to keep memory tiny; for player/hero cars use 4 individual mats for per-wheel load modulation
    const sharedTrafficWheelMat = isTraffic
      ? new THREE.MeshBasicMaterial({
          name: 'ContactShadow_WheelPad_Traffic',
          map: wheelTex,
          color: 0x000000,
          transparent: true,
          opacity: wheelBaseOpacity,
          blending: THREE.NormalBlending,
          depthWrite: false,
          fog: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
      : null;
    if (sharedTrafficWheelMat) {
      sharedTrafficWheelMat.userData.carZone = 'ignore';
      sharedTrafficWheelMat.userData.isContactShadow = true;
      materials.push(sharedTrafficWheelMat);
    }

    for (let i = 0; i < offsets.length; i++) {
      const [wx, wz] = offsets[i];
      const wMat =
        sharedTrafficWheelMat ||
        new THREE.MeshBasicMaterial({
          name: `ContactShadow_WheelPad_${i}`,
          map: wheelTex,
          color: 0x000000,
          transparent: true,
          opacity: wheelBaseOpacity,
          blending: THREE.NormalBlending,
          depthWrite: false,
          fog: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
      if (!sharedTrafficWheelMat) {
        wMat.userData.carZone = 'ignore';
        wMat.userData.isContactShadow = true;
        materials.push(wMat);
        wheelMaterials.push(wMat);
      }

      const wMesh = new THREE.Mesh(unitQuad, wMat);
      wMesh.name = `WheelContactShadow_${i}`;
      wMesh.userData.carZone = 'ignore';
      wMesh.userData.isContactShadow = true;
      wMesh.position.set(wx, wheelOffsetY, wz);
      wMesh.scale.set(baseWheelScaleX, 1, baseWheelScaleZ);
      wMesh.renderOrder = 3;
      wMesh.castShadow = false;
      wMesh.receiveShadow = false;
      group.add(wMesh);
      wheelMeshes.push(wMesh);
    }
  }

  let currentOpacity = baseOpacity;

  function applyLiftAndLoads(
    fl: number,
    fr: number,
    rl: number,
    rr: number,
    hopHeightWu = 0,
    parentScaleY = 1.0
  ): void {
    const hop = Math.max(0, Number(hopHeightWu) || 0);
    const invScale = 1.0 / Math.max(0.05, Number(parentScaleY) || 1.0);
    group.position.y = -hop * invScale;

    const hopM = hop / WU;
    const airFade = Math.exp(-hopM * 0.72);
    const airSpread = 1.0 + Math.min(0.45, hopM * 0.14);

    // Average suspension load slightly deepens under-chassis AO on landing compression
    const avgLoad = Math.max(0.2, Math.min(1.5, (fl + fr + rl + rr) * 0.25));
    const chassisLoadGain = 0.86 + Math.min(0.24, avgLoad * 0.16);
    chassisMesh.scale.set(chassisW * airSpread, 1, chassisL * airSpread);
    chassisMat.opacity = Math.max(0.06, Math.min(0.99, currentOpacity * airFade * chassisLoadGain));

    if (wheelMaterials.length === 4 && wheelMeshes.length >= 4) {
      const loads = [fl, fr, rl, rr];
      for (let i = 0; i < 4; i++) {
        const ld = Math.max(0.0, Math.min(1.5, Number(loads[i]) || 0));
        // Compressed tyre widens/darkens contact patch slightly; unloaded/lifted wheel softens & shrinks
        const padScale = (0.86 + ld * 0.16) * (1.0 + Math.min(0.25, hopM * 0.10));
        const padOpacity = Math.max(0.04, Math.min(0.98, currentOpacity * 0.94 * (0.35 + ld * 0.65) * airFade));
        wheelMeshes[i].scale.set(baseWheelScaleX * padScale, 1, baseWheelScaleZ * padScale);
        wheelMaterials[i].opacity = padOpacity;
      }
    } else if (materials.length > 1) {
      // Traffic shared wheel material fallback
      materials[1].opacity = Math.max(0.04, currentOpacity * 0.90 * airFade);
    }
  }

  return {
    group,
    chassisMesh,
    wheelMeshes,
    materials,
    setOpacity(opacity01: number) {
      currentOpacity = Math.max(0, Math.min(1, Number(opacity01) || 0));
      chassisMat.opacity = currentOpacity;
      const targetWheelOp = isTraffic ? currentOpacity * 0.90 : Math.max(currentOpacity, 0.92);
      for (let i = 0; i < wheelMaterials.length; i++) {
        wheelMaterials[i].opacity = targetWheelOp;
      }
      if (wheelMaterials.length === 0 && materials.length > 1) {
        materials[1].opacity = targetWheelOp;
      }
    },
    setAirborneLift(hopHeightWu: number, parentScaleY = 1.0) {
      applyLiftAndLoads(1.0, 1.0, 1.0, 1.0, hopHeightWu, parentScaleY);
    },
    setWheelLoads(
      flLoad: number,
      frLoad: number,
      rlLoad: number,
      rrLoad: number,
      hopHeightWu = 0,
      parentScaleY = 1.0
    ) {
      applyLiftAndLoads(flLoad, frLoad, rlLoad, rrLoad, hopHeightWu, parentScaleY);
    },
    dispose() {
      for (let i = 0; i < materials.length; i++) {
        materials[i].dispose();
      }
    },
  };
}
