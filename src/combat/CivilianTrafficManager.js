import * as THREE from 'three';
import {
  createTrafficVehicleClone,
  TRAFFIC_PAINT_PALETTE,
  TRUCK_PAINT_PALETTE,
} from '../scene/TrafficVehiclePackLoader.js';
import { createVehicleContactShadowRig } from '../rendering/tyreContactShadow';

/**
 * Shared-Geometry, Pre-Pooled Civilian Highway Traffic Manager & Dopamine Loop Engine
 *
 * Powers Highway Rush (One-Way & Two-Way) at locked 60-120 FPS:
 *  1. 3.5s Near-Miss Combo Chain (x1 -> x10) with rising-pitch harmonic audio & combo banking.
 *  2. Headlight Dipper / Horn Lane-Clear mechanic (~80% safe yield / ~20% startled swerve).
 *  3. Escalating Rush Hour Heat Tiers (HEAT 1 -> HEAT 4 every 1,000m) with visible amber
 *     turn-signal blinkers, realistic brake-light taps, and scaled reward multipliers.
 *  4. Convoy / Parallel Wall Overtake Skill Gates (HEAT 2+, >= 140m clear sightline, 1 gap lane).
 *  5. Flat On-Asphalt "Best Distance" Glowing Line (zero floating 3D billboards/text).
 *  6. Visceral High-Speed Crash (pooled 28-shard glass shatter VFX + glass/crunch SFX + zero zombie coasting).
 */

const WORLD_UNITS_PER_METER = 0.003388;
const METERS_PER_WORLD_UNIT = 1.0 / WORLD_UNITS_PER_METER;
const SPEED_TO_KMH = 864.0; // Unified 1:1 with KartPhysicsController & HUD (240 * 3.6)

const COMBO_DURATION_SEC = 3.5;
const COMBO_MAX_MULT = 10;
const HORN_COOLDOWN_SEC = 0.28;
const GLASS_SHARD_COUNT = 28;

// Survival Oxygen Fuel Loop constants (Highway Rush — starter 18.0s baseline)
const FUEL_MAX_SEC = 18.0;
const FUEL_REFILL_SEC = 1.6;
const FUEL_ONCOMING_REFILL_SEC = 2.2;
const FUEL_STREAK5_REFILL_SEC = 3.0;
const FUEL_MILESTONE_GATE_REFILL_SEC = 4.0;
const FUEL_NEAR_MISS_MIN_KMH = 105.0;
const FUEL_STALL_DURATION_SEC = 1.0;
const LOW_FUEL_GUARANTEE_THRESHOLD_SEC = 6.0;
const MILESTONE_GATE_INTERVAL_M = 1000.0;
const MILESTONE_GATE_HOOK_WINDOW_M = 250.0;

// Roadside Bottleneck Hazard Pool counts (pre-allocated once at init, zero mid-race GC)
const BOTTLENECK_MIN_DIST_M = 220.0; // HEAT 1.5+
const BOTTLENECK_CONE_COUNT = 10;
const BOTTLENECK_BARRICADE_COUNT = 4;

const HEAT_TIERS = [
  {
    tier: 1,
    minM: 0,
    targetActive: 12,
    laneChangeRate: 0.14,
    brakeTapRate: 0.05,
    minSameLaneGapM: 38.0,
    bandM: 28.0,
    maxLanesInBand: 2,
    speedMult: 1.0,
    rewardMult: 1.0,
    fuelDrainRate: 0.75,
  },
  {
    tier: 2,
    minM: 1000,
    targetActive: 14,
    laneChangeRate: 0.28,
    brakeTapRate: 0.10,
    minSameLaneGapM: 31.0,
    bandM: 25.0,
    maxLanesInBand: 3,
    speedMult: 1.12,
    rewardMult: 1.35,
    fuelDrainRate: 0.85,
  },
  {
    tier: 3,
    minM: 2000,
    targetActive: 15,
    laneChangeRate: 0.42,
    brakeTapRate: 0.15,
    minSameLaneGapM: 26.0,
    bandM: 22.0,
    maxLanesInBand: 3,
    speedMult: 1.24,
    rewardMult: 1.75,
    fuelDrainRate: 1.0,
  },
  {
    tier: 4,
    minM: 3000,
    targetActive: 16,
    laneChangeRate: 0.56,
    brakeTapRate: 0.20,
    minSameLaneGapM: 22.0,
    bandM: 19.0,
    maxLanesInBand: 3,
    speedMult: 1.36,
    rewardMult: 2.25,
    fuelDrainRate: 1.15,
  },
];

// Strictly civilian commuter, utility, and commercial traffic (ZERO sports cars / supercars!)
const POOL_COMPOSITION = [
  'street_hatchback',
  'street_sedan',
  'street_suv',
  'street_wagon',
  'street_compact',
  'street_box_truck',
  'street_minivan',
  'street_sedan',
  'street_offroad',
  'street_pickup',
  'street_box_truck',
  'street_suv',
  'street_hatchback',
  'street_wagon',
  'street_pickup',
  'street_box_truck',
];

const LANE_FRACTIONS = [-0.66, -0.22, 0.22, 0.66]; // 0,1 = left lanes (oncoming in Two-Way), 2,3 = right lanes
const TRUCK_LANES_TWO_WAY = [0, 3, 1, 2];
const TRUCK_LANES_ONE_WAY = [3, 0, 2, 1];
const CAR_LANES_ALL = [0, 1, 2, 3];

// Pre-allocated scratch math & loop buffers (ZERO per-frame garbage collection)
const _vPos = new THREE.Vector3();
const _vNorm = new THREE.Vector3();
const _vFwd = new THREE.Vector3();
const _vLeft = new THREE.Vector3();
const _vSparkPos = new THREE.Vector3();
const _mBasis = new THREE.Matrix4();
const _qRot = new THREE.Quaternion();
const _adjLanesBuf = [0, 0];
const _filteredLanesBuf = [0, 0];
const _convoyFreeSlotsBuf = [null, null, null];
const _convoyLanesBuf = [0, 0, 0];
const _paintSpecScratch = {
  metalness: 0.4,
  roughness: 0.25,
  clearcoatRoughness: 0.08,
};
const _frameOut = {
  pos: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  right: new THREE.Vector3(),
  halfWidth: 0.02287,
};
const _bestLineFrame = {
  pos: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  right: new THREE.Vector3(),
  halfWidth: 0.02287,
};
const _gateFrame = {
  pos: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  right: new THREE.Vector3(),
  halfWidth: 0.02287,
};

function wrapSignedArc(diff, totalLength) {
  if (totalLength <= 0.0001) return 0;
  let d = diff % totalLength;
  if (d > totalLength * 0.5) d -= totalLength;
  if (d < -totalLength * 0.5) d += totalLength;
  return d;
}

function computeRightHandedQuat(forward, normal, outQuat) {
  _vNorm.copy(normal).normalize();
  _vFwd.copy(forward).normalize();
  _vLeft.crossVectors(_vNorm, _vFwd);
  if (_vLeft.lengthSq() < 1e-8) {
    _vLeft.set(1, 0, 0);
  } else {
    _vLeft.normalize();
  }
  _vFwd.crossVectors(_vLeft, _vNorm).normalize();
  // det([left, up, fwd]) === +1.0 strictly
  _mBasis.makeBasis(_vLeft, _vNorm, _vFwd);
  outQuat.setFromRotationMatrix(_mBasis);
  return outQuat;
}

function getHeatTierSpec(distanceM) {
  for (let i = HEAT_TIERS.length - 1; i >= 0; i--) {
    if (distanceM >= HEAT_TIERS[i].minM) return HEAT_TIERS[i];
  }
  return HEAT_TIERS[0];
}

function createBestLineTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 64);
    // Soft glowing outer road-paint halo
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0.0, 'rgba(251, 191, 36, 0.0)');
    grad.addColorStop(0.26, 'rgba(251, 191, 36, 0.45)');
    grad.addColorStop(0.5, 'rgba(255, 250, 220, 0.98)');
    grad.addColorStop(0.74, 'rgba(251, 191, 36, 0.45)');
    grad.addColorStop(1.0, 'rgba(251, 191, 36, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 64);

    // Crisp motorsport chevron/dash breaks along the asphalt stripe
    ctx.globalCompositeOperation = 'destination-out';
    for (let x = 28; x < 512; x += 64) {
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.fillRect(x, 0, 10, 64);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createChevronBarricadeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 128);
    // Bold reflective high-contrast orange/white diagonal caution stripes
    ctx.fillStyle = '#ff5a00';
    const stripeW = 28;
    for (let x = -128; x < 384; x += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + stripeW, 0);
      ctx.lineTo(x + stripeW + 64, 128);
      ctx.lineTo(x + 64, 128);
      ctx.closePath();
      ctx.fill();
    }
    // Crisp dark safety border
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 122);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createCivilianTrafficManager(initialSplineData, scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'CivilianHighwayTrafficRoot';
  rootGroup.visible = false;
  scene.add(rootGroup);

  let samples = initialSplineData?.samples || [];
  let N = samples.length;
  let totalLength = initialSplineData?.total_length_m || 3.8371;
  let startFinishArc = initialSplineData?.startFinishArc || 0.0;
  let isStraightHighway = Boolean(
    initialSplineData?.isStraightHighway || samples[0]?.is_straight_highway
  );
  let jumpRampArcs = [];

  let activeTrafficMode = 'none'; // 'none' | 'one_way' | 'two_way'
  let isEndlessRun = false;
  let isEnabled = false;
  let nightFactor = 0.0;

  let poolInitialized = false;
  let poolLoading = false;
  const pool = [];
  // All traffic vehicle brake & turn signals drive flush built-in opticsMaterials (ZERO protruding light boxes)

  // -------------------------------------------------------------------------
  // SHUTO-Ported Instanced Traffic Squircle Shadows + Directional Optical Flares
  // Single draw call each (0 extra PointLights, 0 boxy shadow corners, zero GC)
  // -------------------------------------------------------------------------
  const MAX_TRAFFIC_OPTICS_CARS = 32;
  const MAX_TRAFFIC_FLARES = MAX_TRAFFIC_OPTICS_CARS * 4;
  const _optMtx = new THREE.Matrix4();
  const _optRight = new THREE.Vector3();
  const _optUp = new THREE.Vector3();
  const _optFwd = new THREE.Vector3();
  const _optPos = new THREE.Vector3();
  const _optColorBlue = new THREE.Color(1.05, 1.32, 2.0);
  const _optColorCrimson = new THREE.Color(1.18, 0.05, 0.02);
  const _optColorBrake = new THREE.Color(2.05, 0.08, 0.03);
  const _optColorScratch = new THREE.Color();

  const trafficShadowGeo = new THREE.PlaneGeometry(1, 1);
  trafficShadowGeo.rotateX(-Math.PI / 2);
  const trafficShadowMat = new THREE.ShaderMaterial({
    name: 'TrafficSquircleShadowMat',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: {
      uMetersPerWorld: { value: METERS_PER_WORLD_UNIT },
    },
    vertexShader: /* glsl */ `
      uniform float uMetersPerWorld;
      varying vec2 vXy;
      varying float vFade;
      void main() {
        vXy = uv * 2.0 - 1.0;
        vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        float distM = length(p.xyz) * uMetersPerWorld;
        vFade = exp(-(distM * distM) * 0.000048);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vXy;
      varying float vFade;
      void main() {
        vec2 q = vXy * vXy;
        float s = 1.0 - smoothstep(0.006, 0.61, dot(q, q));
        float a = vFade * s * 0.87;
        if (a < 0.004) discard;
        gl_FragColor = vec4(0.002, 0.002, 0.005, a);
      }
    `,
  });
  const trafficShadowMesh = new THREE.InstancedMesh(
    trafficShadowGeo,
    trafficShadowMat,
    MAX_TRAFFIC_OPTICS_CARS
  );
  trafficShadowMesh.name = 'TrafficSquircleShadows';
  trafficShadowMesh.count = 0;
  trafficShadowMesh.frustumCulled = false;
  trafficShadowMesh.renderOrder = 3;
  trafficShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rootGroup.add(trafficShadowMesh);

  const trafficFlareGeo = new THREE.PlaneGeometry(1, 1);
  const trafficFlareMat = new THREE.ShaderMaterial({
    name: 'TrafficDirectionalFlareMat',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uMetersPerWorld: { value: METERS_PER_WORLD_UNIT },
      uWorldPerMeter: { value: WORLD_UNITS_PER_METER },
    },
    vertexShader: /* glsl */ `
      uniform float uMetersPerWorld;
      uniform float uWorldPerMeter;
      varying vec2 vXy;
      varying vec3 vTint;
      void main() {
        vXy = uv * 2.0 - 1.0;
        vec4 p = modelViewMatrix * instanceMatrix[3];
        float distM = length(p.xyz) * uMetersPerWorld;
        vec3 lampDir = normalize(instanceMatrix[2].xyz);
        vec3 viewDir = normalize(cameraPosition - instanceMatrix[3].xyz);
        float facing = smoothstep(0.16, 0.96, dot(viewDir, lampDir));
        float atten = exp(-(distM * distM) * 0.000064);
        vTint = instanceColor * atten * facing;
        float sizeM = (instanceColor.b > instanceColor.r ? 1.44 : 0.96) + min(1.4, 0.006 * distM);
        p.xy += position.xy * (sizeM * uWorldPerMeter);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vXy;
      varying vec3 vTint;
      void main() {
        float r = length(vXy);
        float flare = pow(max(0.0, 1.0 - r), 4.0) * 0.45 + 0.09 * exp(-abs(vXy.y) * 61.0 - abs(vXy.x) * 4.0);
        vec3 rgb = min(vTint * flare, vec3(1.85));
        if (rgb.r + rgb.g + rgb.b < 0.004) discard;
        gl_FragColor = vec4(rgb, 1.0);
      }
    `,
  });
  const trafficFlareMesh = new THREE.InstancedMesh(
    trafficFlareGeo,
    trafficFlareMat,
    MAX_TRAFFIC_FLARES
  );
  trafficFlareMesh.name = 'TrafficDirectionalFlares';
  trafficFlareMesh.count = 0;
  trafficFlareMesh.frustumCulled = false;
  trafficFlareMesh.renderOrder = 13;
  trafficFlareMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trafficFlareMesh.setColorAt(0, _optColorBlue);
  if (trafficFlareMesh.instanceColor) {
    trafficFlareMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  rootGroup.add(trafficFlareMesh);

  let opticsShadowCount = 0;
  let opticsFlareCount = 0;

  function resetTrafficOptics() {
    opticsShadowCount = 0;
    opticsFlareCount = 0;
  }

  function pushTrafficOptics(pos, normal, fwd, left, halfWidthM, halfLengthM, heightWorld, isTruck, isBraking, isHardBrake) {
    const wWorld = halfWidthM * 2.0 * 1.72 * WORLD_UNITS_PER_METER;
    const lWorld = halfLengthM * 2.0 * 1.48 * WORLD_UNITS_PER_METER;
    const yLift = 0.03 * WORLD_UNITS_PER_METER;

    if (opticsShadowCount < MAX_TRAFFIC_OPTICS_CARS) {
      _optRight.copy(left).multiplyScalar(wWorld);
      _optUp.copy(normal).normalize();
      _optFwd.copy(fwd).multiplyScalar(lWorld);
      _optMtx.makeBasis(_optRight, _optUp, _optFwd);
      _optPos.copy(pos).addScaledVector(_optUp, yLift);
      _optMtx.setPosition(_optPos);
      trafficShadowMesh.setMatrixAt(opticsShadowCount++, _optMtx);
    }

    if (opticsFlareCount + 4 > MAX_TRAFFIC_FLARES) return;
    const latOffset = halfWidthM * 0.68 * WORLD_UNITS_PER_METER;
    const longOffset = (halfLengthM + 0.12) * WORLD_UNITS_PER_METER;
    const headY = heightWorld * (isTruck ? 0.34 : 0.44);
    const tailY = heightWorld * (isTruck ? 0.32 : 0.50);
    const headScale = 0.20 + nightFactor * 0.85;
    const tailScale = 0.26 + nightFactor * 0.74;
    const brakeBoost = isHardBrake ? 1.24 : 1.0;

    _optUp.copy(normal).normalize();

    // Front headlights (+fwd facing)
    _optColorScratch.copy(_optColorBlue).multiplyScalar(headScale);
    for (let side = -1; side <= 1; side += 2) {
      _optMtx.makeBasis(left, _optUp, fwd);
      _optPos.copy(pos)
        .addScaledVector(fwd, longOffset)
        .addScaledVector(left, side * latOffset)
        .addScaledVector(_optUp, headY);
      _optMtx.setPosition(_optPos);
      trafficFlareMesh.setMatrixAt(opticsFlareCount, _optMtx);
      trafficFlareMesh.setColorAt(opticsFlareCount++, _optColorScratch);
    }

    // Rear taillights / brake flares (-fwd facing)
    if (isBraking) {
      _optColorScratch.copy(_optColorBrake).multiplyScalar(brakeBoost);
    } else {
      _optColorScratch.copy(_optColorCrimson).multiplyScalar(tailScale);
    }
    _optRight.copy(left).negate();
    _optFwd.copy(fwd).negate();
    for (let side = -1; side <= 1; side += 2) {
      _optMtx.makeBasis(_optRight, _optUp, _optFwd);
      _optPos.copy(pos)
        .addScaledVector(fwd, -longOffset)
        .addScaledVector(left, side * latOffset)
        .addScaledVector(_optUp, tailY);
      _optMtx.setPosition(_optPos);
      trafficFlareMesh.setMatrixAt(opticsFlareCount, _optMtx);
      trafficFlareMesh.setColorAt(opticsFlareCount++, _optColorScratch);
    }
  }

  function flushTrafficOptics() {
    trafficShadowMesh.count = opticsShadowCount;
    trafficFlareMesh.count = opticsFlareCount;
    trafficShadowMesh.instanceMatrix.needsUpdate = true;
    trafficFlareMesh.instanceMatrix.needsUpdate = true;
    if (trafficFlareMesh.instanceColor) {
      trafficFlareMesh.instanceColor.needsUpdate = true;
    }
  }

  // -------------------------------------------------------------------------
  // Pre-Allocated Pooled Roadside Bottleneck Hazards (Stalled Van + Barricades + Cones)
  // -------------------------------------------------------------------------
  const chevronTex = createChevronBarricadeTexture();
  const bottleneckRoot = new THREE.Group();
  bottleneckRoot.name = 'TrafficBottleneckHazardPool';
  bottleneckRoot.visible = false;
  rootGroup.add(bottleneckRoot);

  // Shared PBR materials for bottleneck props (varied roughness >= 0.25, zero mid-race allocations)
  const hazardRubberMat = new THREE.MeshStandardMaterial({
    color: 0x181c24,
    roughness: 0.88,
    metalness: 0.05,
  });
  const hazardSteelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.44,
    metalness: 0.65,
  });
  const coneOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xff5a00,
    roughness: 0.42,
    metalness: 0.04,
  });
  const coneReflectMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.35,
    roughness: 0.20,
    metalness: 0.1,
  });
  const chevronBoardMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    emissive: 0xff7a00,
    emissiveIntensity: 0.24,
    roughness: 0.34,
    metalness: 0.08,
  });
  const hazardAmberBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xffaa00,
    emissive: 0xff8c00,
    emissiveIntensity: 3.4,
    roughness: 0.18,
    toneMapped: false,
  });
  const hazardRedBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0xff1122,
    emissiveIntensity: 3.2,
    roughness: 0.18,
    toneMapped: false,
  });
  const vanBodyMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.28,
    metalness: 0.18,
  });
  const vanStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.36,
    metalness: 0.12,
  });
  const vanGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.35,
  });

  // Composite 12-Part Stalled Breakdown Utility Van (bottom-center pivot on Y=0)
  const breakdownVan = new THREE.Group();
  breakdownVan.name = 'PooledBreakdownVan';
  const vanW = 2.15 * WORLD_UNITS_PER_METER;
  const vanH = 2.25 * WORLD_UNITS_PER_METER;
  const vanL = 5.25 * WORLD_UNITS_PER_METER;

  const vanChassis = new THREE.Mesh(
    new THREE.BoxGeometry(vanW * 0.96, vanH * 0.22, vanL * 0.98),
    hazardSteelMat
  );
  vanChassis.position.set(0, vanH * 0.22, 0);
  const vanCargo = new THREE.Mesh(
    new THREE.BoxGeometry(vanW, vanH * 0.68, vanL * 0.68),
    vanBodyMat
  );
  vanCargo.position.set(0, vanH * 0.62, -vanL * 0.15);
  const vanCab = new THREE.Mesh(
    new THREE.BoxGeometry(vanW * 0.94, vanH * 0.50, vanL * 0.30),
    vanBodyMat
  );
  vanCab.position.set(0, vanH * 0.52, vanL * 0.31);
  const vanWindshield = new THREE.Mesh(
    new THREE.BoxGeometry(vanW * 0.84, vanH * 0.24, vanL * 0.10),
    vanGlassMat
  );
  vanWindshield.position.set(0, vanH * 0.64, vanL * 0.43);
  vanWindshield.rotation.x = -0.32;
  const vanSideStripe = new THREE.Mesh(
    new THREE.BoxGeometry(vanW * 1.02, vanH * 0.11, vanL * 0.66),
    vanStripeMat
  );
  vanSideStripe.position.set(0, vanH * 0.44, -vanL * 0.15);
  const vanRearChevron = new THREE.Mesh(
    new THREE.BoxGeometry(vanW * 0.94, vanH * 0.24, 0.0005),
    chevronBoardMat
  );
  vanRearChevron.position.set(0, vanH * 0.36, -vanL * 0.505);

  const vanWheelGeo = new THREE.CylinderGeometry(
    0.42 * WORLD_UNITS_PER_METER,
    0.42 * WORLD_UNITS_PER_METER,
    0.28 * WORLD_UNITS_PER_METER,
    10
  );
  vanWheelGeo.rotateZ(Math.PI * 0.5);
  const wheelCoords = [
    [-vanW * 0.48, 0.42 * WORLD_UNITS_PER_METER, vanL * 0.32],
    [vanW * 0.48, 0.42 * WORLD_UNITS_PER_METER, vanL * 0.32],
    [-vanW * 0.48, 0.42 * WORLD_UNITS_PER_METER, -vanL * 0.30],
    [vanW * 0.48, 0.42 * WORLD_UNITS_PER_METER, -vanL * 0.30],
  ];
  for (let w = 0; w < wheelCoords.length; w++) {
    const wm = new THREE.Mesh(vanWheelGeo, hazardRubberMat);
    wm.position.set(wheelCoords[w][0], wheelCoords[w][1], wheelCoords[w][2]);
    breakdownVan.add(wm);
  }

  // Sleek low-profile roof amber lightbar + flush recessed taillight lens strips (zero protruding boxes)
  const vanLightbarBase = new THREE.Mesh(
    new THREE.BoxGeometry(vanW * 0.56, vanH * 0.055, 0.0011),
    hazardSteelMat
  );
  vanLightbarBase.position.set(0, vanH * 0.97, vanL * 0.16);
  const vanHazardGroupA = new THREE.Group();
  const vanHazardGroupB = new THREE.Group();
  const flushLensGeo = new THREE.BoxGeometry(vanW * 0.18, vanH * 0.08, 0.00018);
  const roofStrobeGeo = new THREE.BoxGeometry(vanW * 0.20, vanH * 0.075, 0.0010);

  const roofStrobeL = new THREE.Mesh(roofStrobeGeo, hazardAmberBeaconMat);
  roofStrobeL.position.set(-vanW * 0.17, vanH * 1.02, vanL * 0.16);
  const roofStrobeR = new THREE.Mesh(roofStrobeGeo, hazardAmberBeaconMat);
  roofStrobeR.position.set(vanW * 0.17, vanH * 1.02, vanL * 0.16);

  const hazRL = new THREE.Mesh(flushLensGeo, hazardAmberBeaconMat);
  hazRL.position.set(-vanW * 0.36, vanH * 0.48, -vanL * 0.491);
  const hazRR = new THREE.Mesh(flushLensGeo, hazardAmberBeaconMat);
  hazRR.position.set(vanW * 0.36, vanH * 0.48, -vanL * 0.491);

  vanHazardGroupA.add(roofStrobeL, hazRL, hazRR);
  vanHazardGroupB.add(roofStrobeR);
  const vanShadowRig = createVehicleContactShadowRig({
    width: vanW,
    length: vanL,
    isTraffic: true,
    includePerWheelPads: false,
    opacity: 0.86,
  });
  breakdownVan.add(
    vanShadowRig.group,
    vanChassis,
    vanCargo,
    vanCab,
    vanWindshield,
    vanSideStripe,
    vanRearChevron,
    vanLightbarBase,
    vanHazardGroupA,
    vanHazardGroupB
  );
  breakdownVan.visible = false;
  bottleneckRoot.add(breakdownVan);

  // Pre-allocated Striped Chevron Barricades (4 reusable composite A-frame barricades)
  const barricadeLegGeo = new THREE.BoxGeometry(
    0.10 * WORLD_UNITS_PER_METER,
    1.18 * WORLD_UNITS_PER_METER,
    0.10 * WORLD_UNITS_PER_METER
  );
  const barricadeBoardGeo = new THREE.BoxGeometry(
    2.55 * WORLD_UNITS_PER_METER,
    0.42 * WORLD_UNITS_PER_METER,
    0.09 * WORLD_UNITS_PER_METER
  );
  const barricadeBeaconGeo = new THREE.CylinderGeometry(
    0.14 * WORLD_UNITS_PER_METER,
    0.14 * WORLD_UNITS_PER_METER,
    0.22 * WORLD_UNITS_PER_METER,
    8
  );
  const pooledBarricades = [];
  for (let i = 0; i < BOTTLENECK_BARRICADE_COUNT; i++) {
    const grp = new THREE.Group();
    const legL = new THREE.Mesh(barricadeLegGeo, hazardSteelMat);
    legL.position.set(-1.02 * WORLD_UNITS_PER_METER, 0.59 * WORLD_UNITS_PER_METER, 0);
    const legR = new THREE.Mesh(barricadeLegGeo, hazardSteelMat);
    legR.position.set(1.02 * WORLD_UNITS_PER_METER, 0.59 * WORLD_UNITS_PER_METER, 0);
    const topBoard = new THREE.Mesh(barricadeBoardGeo, chevronBoardMat);
    topBoard.position.set(0, 0.94 * WORLD_UNITS_PER_METER, 0);
    const lowBoard = new THREE.Mesh(barricadeBoardGeo, chevronBoardMat);
    lowBoard.position.set(0, 0.44 * WORLD_UNITS_PER_METER, 0);
    const lampL = new THREE.Mesh(barricadeBeaconGeo, hazardAmberBeaconMat);
    lampL.position.set(-0.98 * WORLD_UNITS_PER_METER, 1.26 * WORLD_UNITS_PER_METER, 0);
    const lampR = new THREE.Mesh(barricadeBeaconGeo, hazardRedBeaconMat);
    lampR.position.set(0.98 * WORLD_UNITS_PER_METER, 1.26 * WORLD_UNITS_PER_METER, 0);
    grp.add(legL, legR, topBoard, lowBoard, lampL, lampR);
    grp.visible = false;
    bottleneckRoot.add(grp);
    pooledBarricades.push({ group: grp, lampL, lampR });
  }

  // Pre-allocated Traffic Cones (10 reusable 4-part cones with blinking amber/red beacon caps)
  const coneBaseGeo = new THREE.BoxGeometry(
    0.52 * WORLD_UNITS_PER_METER,
    0.08 * WORLD_UNITS_PER_METER,
    0.52 * WORLD_UNITS_PER_METER
  );
  const coneBodyGeo = new THREE.CylinderGeometry(
    0.07 * WORLD_UNITS_PER_METER,
    0.22 * WORLD_UNITS_PER_METER,
    0.82 * WORLD_UNITS_PER_METER,
    8
  );
  const coneCollarGeo = new THREE.CylinderGeometry(
    0.115 * WORLD_UNITS_PER_METER,
    0.165 * WORLD_UNITS_PER_METER,
    0.20 * WORLD_UNITS_PER_METER,
    8
  );
  const coneCapGeo = new THREE.SphereGeometry(0.11 * WORLD_UNITS_PER_METER, 6, 6);
  const pooledCones = [];
  for (let i = 0; i < BOTTLENECK_CONE_COUNT; i++) {
    const grp = new THREE.Group();
    const base = new THREE.Mesh(coneBaseGeo, hazardRubberMat);
    base.position.y = 0.04 * WORLD_UNITS_PER_METER;
    const body = new THREE.Mesh(coneBodyGeo, coneOrangeMat);
    body.position.y = 0.45 * WORLD_UNITS_PER_METER;
    const collar = new THREE.Mesh(coneCollarGeo, coneReflectMat);
    collar.position.y = 0.56 * WORLD_UNITS_PER_METER;
    const cap = new THREE.Mesh(
      coneCapGeo,
      i % 2 === 0 ? hazardAmberBeaconMat : hazardRedBeaconMat
    );
    cap.position.y = 0.90 * WORLD_UNITS_PER_METER;
    grp.add(base, body, collar, cap);
    grp.visible = false;
    bottleneckRoot.add(grp);
    pooledCones.push({ group: grp, cap });
  }

  const activeBottleneck = {
    active: false,
    arc: 0,
    blockedLanes: [],
    primaryLane: 3,
    vanArc: 0,
    nearMissed: false,
    hitCooldown: 0,
  };

  // -------------------------------------------------------------------------
  // On-Asphalt "Best Distance" Glowing Painted Stripe (zero floating billboards!)
  // -------------------------------------------------------------------------
  const bestLineTex = createBestLineTexture();
  const bestLineGeo = new THREE.PlaneGeometry(1.0, 0.0044);
  bestLineGeo.rotateX(-Math.PI * 0.5);
  const bestLineMat = new THREE.MeshBasicMaterial({
    map: bestLineTex,
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  const bestLineMesh = new THREE.Mesh(bestLineGeo, bestLineMat);
  bestLineMesh.name = 'TrafficBestDistanceAsphaltLine';
  bestLineMesh.visible = false;
  bestLineMesh.renderOrder = 4;
  rootGroup.add(bestLineMesh);

  // -------------------------------------------------------------------------
  // Pooled 3D Overhead 1.0 KM Milestone Gate Arch (Single Reusable Group, ZERO Mid-Race GC)
  // -------------------------------------------------------------------------
  const milestoneGateCanvas = document.createElement('canvas');
  milestoneGateCanvas.width = 512;
  milestoneGateCanvas.height = 128;
  const milestoneGateCtx = milestoneGateCanvas.getContext('2d');
  const milestoneGateTex = new THREE.CanvasTexture(milestoneGateCanvas);
  milestoneGateTex.colorSpace = THREE.SRGBColorSpace;
  milestoneGateTex.anisotropy = 8;
  milestoneGateTex.generateMipmaps = true;

  function drawMilestoneGateSign(kmNumber) {
    if (!milestoneGateCtx) return;
    const ctx = milestoneGateCtx;
    const w = milestoneGateCanvas.width;
    const h = milestoneGateCanvas.height;

    // Deep monochrome obsidian panel
    ctx.fillStyle = '#09090d';
    ctx.fillRect(0, 0, w, h);

    // Subtle brushed horizontal scanlines
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    for (let y = 8; y < h; y += 8) {
      ctx.fillRect(0, y, w, 2);
    }

    // Crisp monochrome outer frame
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // Left & right high-contrast chevron bars
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(20, 22, 10, h - 44);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(36, 22, 6, h - 44);

    ctx.fillStyle = '#10b981';
    ctx.fillRect(w - 42, 22, 6, h - 44);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w - 30, 22, 10, h - 44);

    // Main KM Milestone Display Text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 italic 54px "Orbitron", "Arial Black", sans-serif';
    ctx.fillText(`${kmNumber}.0 KM`, w * 0.43, h * 0.52);

    // Emerald Fuel Bonus Pill on right half
    const pillX = w * 0.68;
    const pillY = 30;
    const pillW = 112;
    const pillH = 68;
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(pillX, pillY, pillW, pillH);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.strokeRect(pillX, pillY, pillW, pillH);

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '900 26px "Orbitron", "Arial Black", sans-serif';
    ctx.fillText('+4.0s', pillX + pillW * 0.5, pillY + 26);
    ctx.fillStyle = '#ecfdf5';
    ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('FUEL GATE', pillX + pillW * 0.5, pillY + 51);

    milestoneGateTex.needsUpdate = true;
  }

  drawMilestoneGateSign(1);

  const milestoneGateGroup = new THREE.Group();
  milestoneGateGroup.name = 'TrafficKmMilestoneGatePool';
  milestoneGateGroup.visible = false;
  rootGroup.add(milestoneGateGroup);

  const gateSteelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x18181f,
    roughness: 0.42,
    metalness: 0.72,
  });
  const gateSteelTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.28,
    metalness: 0.55,
  });
  const gatePlinthMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    roughness: 0.85,
    metalness: 0.08,
  });
  const gateLedMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 2.2,
    roughness: 0.2,
    toneMapped: false,
  });
  const gateSignFaceMat = new THREE.MeshBasicMaterial({
    map: milestoneGateTex,
    toneMapped: false,
  });

  const gateHeightW = 7.4 * WORLD_UNITS_PER_METER;
  const gatePillarGeo = new THREE.BoxGeometry(
    0.58 * WORLD_UNITS_PER_METER,
    gateHeightW,
    0.66 * WORLD_UNITS_PER_METER
  );
  const gateBraceGeo = new THREE.BoxGeometry(
    0.26 * WORLD_UNITS_PER_METER,
    gateHeightW * 0.86,
    0.26 * WORLD_UNITS_PER_METER
  );
  const gatePlinthGeo = new THREE.BoxGeometry(
    1.15 * WORLD_UNITS_PER_METER,
    0.85 * WORLD_UNITS_PER_METER,
    1.25 * WORLD_UNITS_PER_METER
  );
  const gatePillarStripeGeo = new THREE.BoxGeometry(
    0.10 * WORLD_UNITS_PER_METER,
    gateHeightW * 0.65,
    0.70 * WORLD_UNITS_PER_METER
  );

  function buildGatePillar() {
    const pillar = new THREE.Group();
    const plinth = new THREE.Mesh(gatePlinthGeo, gatePlinthMat);
    plinth.position.set(0, 0.425 * WORLD_UNITS_PER_METER, 0);
    const col = new THREE.Mesh(gatePillarGeo, gateSteelDarkMat);
    col.position.set(0, gateHeightW * 0.5, 0);
    const innerBrace = new THREE.Mesh(gateBraceGeo, gateSteelTrimMat);
    innerBrace.position.set(0, gateHeightW * 0.48, -0.34 * WORLD_UNITS_PER_METER);
    const ledStrip = new THREE.Mesh(gatePillarStripeGeo, gateLedMat);
    ledStrip.position.set(0, gateHeightW * 0.52, 0);
    pillar.add(plinth, col, innerBrace, ledStrip);
    return pillar;
  }

  const gateLeftPillar = buildGatePillar();
  const gateRightPillar = buildGatePillar();
  milestoneGateGroup.add(gateLeftPillar, gateRightPillar);

  // Overhead spanning truss beam (unit X = 1.0, scaled dynamically to match track halfWidth)
  const gateTopBeam = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.68 * WORLD_UNITS_PER_METER, 0.72 * WORLD_UNITS_PER_METER),
    gateSteelDarkMat
  );
  gateTopBeam.position.set(0, gateHeightW - 0.32 * WORLD_UNITS_PER_METER, 0);
  const gateTopCap = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.14 * WORLD_UNITS_PER_METER, 0.78 * WORLD_UNITS_PER_METER),
    gateSteelTrimMat
  );
  gateTopCap.position.set(0, gateHeightW + 0.08 * WORLD_UNITS_PER_METER, 0);
  const gateLowerLedBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.12 * WORLD_UNITS_PER_METER, 0.24 * WORLD_UNITS_PER_METER),
    gateLedMat
  );
  gateLowerLedBar.position.set(0, gateHeightW - 0.72 * WORLD_UNITS_PER_METER, -0.26 * WORLD_UNITS_PER_METER);
  milestoneGateGroup.add(gateTopBeam, gateTopCap, gateLowerLedBar);

  // Center overhead LED gantry signboard (faces -Z = directly toward approaching player)
  const signW = 10.6 * WORLD_UNITS_PER_METER;
  const signH = 2.45 * WORLD_UNITS_PER_METER;
  const signDepth = 0.34 * WORLD_UNITS_PER_METER;
  const gateSignHousing = new THREE.Mesh(
    new THREE.BoxGeometry(signW + 0.32 * WORLD_UNITS_PER_METER, signH + 0.26 * WORLD_UNITS_PER_METER, signDepth),
    gateSteelDarkMat
  );
  gateSignHousing.position.set(0, gateHeightW - 0.42 * WORLD_UNITS_PER_METER, -0.34 * WORLD_UNITS_PER_METER);
  const gateSignFront = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), gateSignFaceMat);
  gateSignFront.position.set(0, gateHeightW - 0.42 * WORLD_UNITS_PER_METER, -0.34 * WORLD_UNITS_PER_METER - signDepth * 0.52);
  gateSignFront.rotation.y = Math.PI;
  const gateSignBack = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), gateSignFaceMat);
  gateSignBack.position.set(0, gateHeightW - 0.42 * WORLD_UNITS_PER_METER, -0.34 * WORLD_UNITS_PER_METER + signDepth * 0.52);
  milestoneGateGroup.add(gateSignHousing, gateSignFront, gateSignBack);

  // -------------------------------------------------------------------------
  // Pooled Fine Crystalline Glint & Ember Spark Points (ZERO flat triangles/blocks!)
  // -------------------------------------------------------------------------
  function createGlintSpriteTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(230, 248, 255, 0.85)');
    grad.addColorStop(0.62, 'rgba(255, 210, 140, 0.28)');
    grad.addColorStop(1.0, 'rgba(255, 160, 80, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    // Tiny crisp 4-point star glint core
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(32, 10);
    ctx.lineTo(32, 54);
    ctx.moveTo(10, 32);
    ctx.lineTo(54, 32);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const glintCount = Math.max(48, GLASS_SHARD_COUNT);
  const glintPosArray = new Float32Array(glintCount * 3);
  const glintColArray = new Float32Array(glintCount * 3);
  const glintPosAttr = new THREE.BufferAttribute(glintPosArray, 3);
  const glintColAttr = new THREE.BufferAttribute(glintColArray, 3);
  glintPosAttr.setUsage(THREE.DynamicDrawUsage);
  glintColAttr.setUsage(THREE.DynamicDrawUsage);

  const glintGeo = new THREE.BufferGeometry();
  glintGeo.setAttribute('position', glintPosAttr);
  glintGeo.setAttribute('color', glintColAttr);

  const glintMat = new THREE.PointsMaterial({
    map: createGlintSpriteTexture(),
    size: 0.0022,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.95,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const glassGlintPoints = new THREE.Points(glintGeo, glintMat);
  glassGlintPoints.name = 'TrafficCrashGlintPool';
  glassGlintPoints.visible = false;
  glassGlintPoints.frustumCulled = false;
  rootGroup.add(glassGlintPoints);

  const glassShards = [];
  for (let i = 0; i < glintCount; i++) {
    const isWarmEmber = i % 3 !== 0;
    glassShards.push({
      active: false,
      life: 0,
      maxLife: 0.7,
      px: 0,
      py: -99,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      r: isWarmEmber ? 1.0 : 0.85,
      g: isWarmEmber ? 0.72 : 0.96,
      b: isWarmEmber ? 0.32 : 1.0,
    });
    glintPosArray[i * 3 + 1] = -99;
  }

  function spawnGlassShatterBurst(originPos, upNormal, forwardTangent) {
    glassGlintPoints.visible = true;
    for (let i = 0; i < glassShards.length; i++) {
      const s = glassShards[i];
      s.active = true;
      s.maxLife = 0.65 + Math.random() * 0.55;
      s.life = s.maxLife;
      s.px = originPos.x + (Math.random() - 0.5) * 0.0034;
      s.py = originPos.y + Math.random() * 0.0022;
      s.pz = originPos.z + (Math.random() - 0.5) * 0.0034;
      const spreadX = (Math.random() - 0.5) * 0.058;
      const spreadY = 0.015 + Math.random() * 0.032;
      const spreadZ = (Math.random() - 0.35) * 0.052;
      const fwdKick = (Math.random() - 0.25) * 0.028;
      s.vx = spreadX + upNormal.x * spreadY + forwardTangent.x * fwdKick;
      s.vy = upNormal.y * spreadY + forwardTangent.y * fwdKick;
      s.vz = spreadZ + upNormal.z * spreadY + forwardTangent.z * fwdKick;

      const idx3 = i * 3;
      glintPosArray[idx3] = s.px;
      glintPosArray[idx3 + 1] = s.py;
      glintPosArray[idx3 + 2] = s.pz;
      glintColArray[idx3] = s.r;
      glintColArray[idx3 + 1] = s.g;
      glintColArray[idx3 + 2] = s.b;
    }
    glintPosAttr.needsUpdate = true;
    glintColAttr.needsUpdate = true;
  }

  function clearGlassShards() {
    glassGlintPoints.visible = false;
    for (let i = 0; i < glassShards.length; i++) {
      glassShards[i].active = false;
      glassShards[i].life = 0;
      const idx3 = i * 3;
      glintPosArray[idx3 + 1] = -99;
      glintColArray[idx3] = 0;
      glintColArray[idx3 + 1] = 0;
      glintColArray[idx3 + 2] = 0;
    }
    glintPosAttr.needsUpdate = true;
    glintColAttr.needsUpdate = true;
  }

  function updateGlassShards(dt) {
    if (!glassGlintPoints.visible) return;
    let anyActive = false;
    for (let i = 0; i < glassShards.length; i++) {
      const s = glassShards[i];
      const idx3 = i * 3;
      if (!s.active) {
        glintPosArray[idx3 + 1] = -99;
        glintColArray[idx3] = 0;
        glintColArray[idx3 + 1] = 0;
        glintColArray[idx3 + 2] = 0;
        continue;
      }
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        glintPosArray[idx3 + 1] = -99;
        glintColArray[idx3] = 0;
        glintColArray[idx3 + 1] = 0;
        glintColArray[idx3 + 2] = 0;
        continue;
      }
      anyActive = true;
      s.vy -= 0.068 * dt;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;
      const frac = Math.max(0.0, s.life / s.maxLife);
      glintPosArray[idx3] = s.px;
      glintPosArray[idx3 + 1] = s.py;
      glintPosArray[idx3 + 2] = s.pz;
      glintColArray[idx3] = s.r * frac;
      glintColArray[idx3 + 1] = s.g * frac;
      glintColArray[idx3 + 2] = s.b * frac;
    }
    glintPosAttr.needsUpdate = true;
    glintColAttr.needsUpdate = true;
    if (!anyActive) {
      glassGlintPoints.visible = false;
    }
  }

  // -------------------------------------------------------------------------
  // Traffic Run & Dopamine State
  // -------------------------------------------------------------------------
  let trafficDistanceM = 0.0;
  let trafficScore = 0.0;
  let trafficCredits = 0.0;
  let savedBestDistanceM = 0.0;
  let bestLineCrossed = false;
  let bestLineFlashTimer = 0.0;

  let comboMultiplier = 0; // 0 (inactive) | 1..10 (active chain: 1st near-miss = 1x)
  let consecutiveNearMissCount = 0;
  let comboTimer = 0.0;
  let pendingComboScore = 0.0;
  let pendingComboCoins = 0.0;
  let maxComboReached = 0;
  let nearMissTotalCount = 0;
  let oncomingNearMissCount = 0;
  let nearMissSeq = 0;
  let fuelGainSeq = 0;
  let lastFuelAddSec = 0;
  let lastFuelGainLabel = null;
  let nearMissAnimTimer = 0.0;
  let heatTier = 1;
  let hornCooldown = 0.0;
  let blinkerClock = 0.0;

  // Pooled 1.0 KM Milestone Gate progression state
  let nextMilestoneKm = 1;
  let displayedGateKm = 1;
  let kmGatesCrossed = 0;
  let milestoneGateFlashTimer = 0.0;

  // Convoy Skill Gate scheduler
  let convoyCooldown = 4.5;
  let nextConvoyId = 1;
  let activeConvoyId = 0;
  let activeConvoyAwarded = false;

  // Survival Oxygen Fuel Loop state (Highway Rush — scales by car tier & garage upgrades)
  let vehicleMaxFuelSec = FUEL_MAX_SEC;
  let vehicleNearMissRefillSec = FUEL_REFILL_SEC;
  let vehicleOncomingRefillSec = FUEL_ONCOMING_REFILL_SEC;
  let vehicleStreak5RefillSec = FUEL_STREAK5_REFILL_SEC;
  let fuelSec = vehicleMaxFuelSec;
  let fuelRefillFlashTimer = 0.0;
  let lowFuelTickTimer = 0.0;
  let lowFuelSpawnCooldown = 0.0;
  let fuelStallActive = false;
  let fuelStallTimer = 0.0;

  // Roadside Bottleneck, Brake-Check Wave & Truck Blind-Spot Swap schedulers
  let bottleneckCooldown = 5.0;
  let brakeCheckCooldown = 5.2;
  let blindSpotCooldown = 6.5;

  let fatalCrashTriggered = false;
  let spawnCursorIndex = 0;
  let spawnCooldown = 0.0;

  // -------------------------------------------------------------------------
  // Spline Frame Sampling (reads dynamic frame.halfWidth on every track!)
  // -------------------------------------------------------------------------
  function sampleFrameAtArc(arc, out = _frameOut) {
    if (!samples || N < 2) {
      out.pos.set(0, 0, 0);
      out.tangent.set(0, 0, -1);
      out.normal.set(0, 1, 0);
      out.right.set(1, 0, 0);
      out.halfWidth = 0.02287;
      return out;
    }
    const wrappedS = ((arc % totalLength) + totalLength) % totalLength;
    if (isStraightHighway) {
      const s0 = samples[0];
      const baseY = (s0.position || s0.pos)?.[1] ?? 0.035;
      out.pos.set(0, baseY, -wrappedS);
      out.tangent.set(0, 0, -1);
      out.normal.set(0, 1, 0);
      out.right.set(1, 0, 0);
      out.halfWidth = s0.halfWidth || s0.half_width_m || 0.03049;
      return out;
    }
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
    const s0 = samples[lo];
    const s1 = samples[hi];
    const sA = s0.arc_length_m || 0;
    const sB = s1.arc_length_m || sA + 1e-4;
    const frac = THREE.MathUtils.clamp((wrappedS - sA) / Math.max(1e-6, sB - sA), 0.0, 1.0);

    const p0 = s0.position || s0.pos;
    const p1 = s1.position || s1.pos;
    out.pos.set(
      p0[0] + (p1[0] - p0[0]) * frac,
      p0[1] + (p1[1] - p0[1]) * frac,
      p0[2] + (p1[2] - p0[2]) * frac
    );
    out.tangent
      .set(
        s0.tangent[0] + (s1.tangent[0] - s0.tangent[0]) * frac,
        s0.tangent[1] + (s1.tangent[1] - s0.tangent[1]) * frac,
        s0.tangent[2] + (s1.tangent[2] - s0.tangent[2]) * frac
      )
      .normalize();
    out.normal
      .set(
        s0.normal[0] + (s1.normal[0] - s0.normal[0]) * frac,
        s0.normal[1] + (s1.normal[1] - s0.normal[1]) * frac,
        s0.normal[2] + (s1.normal[2] - s0.normal[2]) * frac
      )
      .normalize();
    const r0 = s0.right || s0.binormal;
    const r1 = s1.right || s1.binormal;
    out.right
      .set(
        r0[0] + (r1[0] - r0[0]) * frac,
        r0[1] + (r1[1] - r0[1]) * frac,
        r0[2] + (r1[2] - r0[2]) * frac
      )
      .normalize();
    const hw0 = s0.halfWidth || s0.half_width_m || 0.02287;
    const hw1 = s1.halfWidth || s1.half_width_m || 0.02287;
    out.halfWidth = hw0 + (hw1 - hw0) * frac;
    return out;
  }

  function attachSignalLights() {
    // Zero protruding box meshes — brake lights and turn signals drive built-in flush opticsMaterials only
    return { isBraking: false, isHardBrake: false, isTurnBlink: false };
  }

  // -------------------------------------------------------------------------
  // Pre-Pool Initialization (shared BufferGeometries, 16 reusable vehicles)
  // -------------------------------------------------------------------------
  async function ensurePoolLoaded() {
    if (poolInitialized || poolLoading) return;
    poolLoading = true;
    try {
      const created = await Promise.all(
        POOL_COMPOSITION.map(async (vehicleId, idx) => {
          const isTruck = vehicleId === 'street_box_truck';
          const palette = isTruck ? TRUCK_PAINT_PALETTE : TRAFFIC_PAINT_PALETTE;
          const swatch = palette[idx % palette.length];
          const inst = await createTrafficVehicleClone(vehicleId, {
            paintHex: swatch.hex,
            paintSpec: {
              metalness: swatch.metalness,
              roughness: swatch.roughness,
              clearcoatRoughness: 0.08,
            },
            scaleMultiplier: 1.0,
            castShadow: false,
            receiveShadow: false,
          });
          inst.setNightFactor(nightFactor);
          const signals = attachSignalLights(inst);
          const legacyShadowRig = inst.assemblyRoot.getObjectByName('LibreCorsaContactShadowRig');
          if (legacyShadowRig) {
            legacyShadowRig.visible = false;
          }
          inst.assemblyRoot.visible = false;
          rootGroup.add(inst.assemblyRoot);

          const halfWidthM = Math.max(0.95, (inst.width * METERS_PER_WORLD_UNIT) * 0.48);
          const halfLengthM = Math.max(2.0, (inst.length * METERS_PER_WORLD_UNIT) * 0.49);
          const heightWorld = Math.max(0.0055, inst.height);

          return {
            id: `traffic_${idx}`,
            vehicleId,
            isHeavyTruck: isTruck,
            inst,
            signals,
            active: false,
            arc: 0,
            laneIndex: 2,
            targetLaneIndex: 2,
            laneLerpT: 1.0, // 0..1 during lane change
            laneChangePhase: 'none', // 'none' | 'blinker' | 'moving'
            blinkerTimer: 0,
            laneMoveDuration: 0.9,
            blinkerLocalSide: 0, // +1 = local left (+X), -1 = local right (-X)
            dir: 1, // +1 same-way, -1 oncoming
            baseSpeedWorld: 0.06,
            speedWorld: 0.06,
            brakeTapTimer: 0,
            brakeCheckTimer: 0,
            brakeCheckFactor: 0.58,
            blindSpotSwapped: false,
            hornReacted: false,
            convoyId: 0,
            convoyGapLane: -1,
            lateralWorld: 0,
            halfWidthM,
            halfLengthM,
            heightWorld,
            nearMissed: false,
            hitCooldown: 0,
            paintIndex: idx % palette.length,
          };
        })
      );
      pool.push(...created);
      poolInitialized = true;
    } catch (err) {
      console.warn('[CivilianTrafficManager] Pool creation warning:', err);
    } finally {
      poolLoading = false;
    }
  }

  function applyNightFactorToPool() {
    for (let i = 0; i < pool.length; i++) {
      pool[i].inst?.setNightFactor?.(nightFactor);
    }
  }

  function setTimeOfDay(timeMode, weatherMode = 'clear') {
    const mode = String(timeMode || 'noon').toLowerCase();
    const w = String(weatherMode || 'clear').toLowerCase();
    let nf = 0.0;
    if (mode === 'midnight' || mode === 'night') nf = 1.0;
    else if (mode === 'twilight') nf = 0.82;
    else if (mode === 'sunset') nf = 0.35;
    else if (mode === 'dawn') nf = 0.32;
    else if (mode === 'golden_hour') nf = 0.16;

    if (w === 'heavy_storm' || w === 'storm') nf = Math.max(nf, 0.88);
    else if (w === 'light_rain' || w === 'rain' || w === 'drizzle') nf = Math.max(nf, 0.68);
    else if (w === 'overcast') nf = Math.max(nf, 0.24);

    nightFactor = THREE.MathUtils.clamp(nf, 0.0, 1.0);
    applyNightFactorToPool();
  }

  function setBestDistanceM(meters) {
    const parsed = Number(meters);
    savedBestDistanceM = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  function rebuildForSpline(splineData, jumpRamps = []) {
    samples = splineData?.samples || [];
    N = samples.length;
    totalLength = splineData?.total_length_m || 3.8371;
    startFinishArc = splineData?.startFinishArc || 0.0;
    isStraightHighway = Boolean(
      splineData?.isStraightHighway || samples[0]?.is_straight_highway
    );
    jumpRampArcs = Array.isArray(jumpRamps)
      ? jumpRamps
          .map((r) => (typeof r?.s === 'number' ? r.s : typeof r?.arc === 'number' ? r.arc : -1))
          .filter((a) => a >= 0)
      : [];
    reset();
  }

  function clearBottleneckHazard() {
    activeBottleneck.active = false;
    activeBottleneck.blockedLanes = [];
    activeBottleneck.nearMissed = false;
    activeBottleneck.hitCooldown = 0;
    bottleneckRoot.visible = false;
    breakdownVan.visible = false;
    for (let i = 0; i < pooledBarricades.length; i++) {
      pooledBarricades[i].group.visible = false;
    }
    for (let i = 0; i < pooledCones.length; i++) {
      pooledCones[i].group.visible = false;
    }
  }

  function configureMode(modeConfig = null) {
    const tMode = modeConfig?.trafficMode || 'none';
    activeTrafficMode = tMode === 'one_way' || tMode === 'two_way' ? tMode : 'none';
    isEndlessRun = Boolean(modeConfig?.isEndless);
    isEnabled = activeTrafficMode !== 'none';
    rootGroup.visible = isEnabled;
    if (isEnabled) {
      ensurePoolLoaded();
    } else {
      deactivateAllSlots();
      bestLineMesh.visible = false;
      milestoneGateGroup.visible = false;
      clearGlassShards();
      clearBottleneckHazard();
    }
  }

  function resetSlotSignals(slot) {
    slot.laneChangePhase = 'none';
    slot.targetLaneIndex = slot.laneIndex;
    slot.laneLerpT = 1.0;
    slot.blinkerTimer = 0;
    slot.blinkerLocalSide = 0;
    slot.brakeTapTimer = 0;
    slot.brakeCheckTimer = 0;
    slot.brakeCheckFactor = 0.58;
    slot.blindSpotSwapped = false;
    slot.hornReacted = false;
    slot.convoyId = 0;
    slot.convoyGapLane = -1;
    if (slot.signals) {
      if (slot.signals.isBraking || slot.signals.isHardBrake || slot.signals.isTurnBlink) {
        slot.signals.isBraking = false;
        slot.signals.isHardBrake = false;
        slot.signals.isTurnBlink = false;
        if (slot.inst?.setLightState) {
          slot.inst.setLightState({
            braking: false,
            hardBrake: false,
            turnBlink: false,
            nightFactor,
          });
        } else if (slot.inst?.setBraking) {
          slot.inst.setBraking(false, nightFactor, false);
        }
      }
    }
  }

  function deactivateAllSlots() {
    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      slot.active = false;
      slot.nearMissed = false;
      slot.hitCooldown = 0;
      resetSlotSignals(slot);
      if (slot.inst?.assemblyRoot) {
        slot.inst.assemblyRoot.visible = false;
      }
    }
  }

  function reset() {
    trafficDistanceM = 0.0;
    trafficScore = 0.0;
    trafficCredits = 0.0;
    bestLineCrossed = false;
    bestLineFlashTimer = 0.0;
    comboMultiplier = 0;
    consecutiveNearMissCount = 0;
    comboTimer = 0.0;
    pendingComboScore = 0.0;
    pendingComboCoins = 0.0;
    maxComboReached = 0;
    nearMissTotalCount = 0;
    oncomingNearMissCount = 0;
    nearMissSeq = 0;
    fuelGainSeq = 0;
    lastFuelAddSec = 0;
    lastFuelGainLabel = null;
    nearMissAnimTimer = 0.0;
    heatTier = 1;
    hornCooldown = 0.0;
    blinkerClock = 0.0;
    nextMilestoneKm = 1;
    displayedGateKm = 1;
    kmGatesCrossed = 0;
    milestoneGateFlashTimer = 0.0;
    drawMilestoneGateSign(1);
    convoyCooldown = 4.5;
    activeConvoyId = 0;
    activeConvoyAwarded = false;
    fuelSec = vehicleMaxFuelSec;
    fuelRefillFlashTimer = 0.0;
    lowFuelTickTimer = 0.0;
    lowFuelSpawnCooldown = 0.0;
    fuelStallActive = false;
    fuelStallTimer = 0.0;
    bottleneckCooldown = 5.0;
    brakeCheckCooldown = 5.2;
    blindSpotCooldown = 6.5;
    fatalCrashTriggered = false;
    spawnCooldown = 0.0;
    bestLineMesh.visible = false;
    milestoneGateGroup.visible = false;
    clearGlassShards();
    clearBottleneckHazard();
    deactivateAllSlots();
    resetTrafficOptics();
    flushTrafficOptics();
  }

  function setVisible(visible) {
    rootGroup.visible = Boolean(visible && isEnabled);
    if (!rootGroup.visible) {
      resetTrafficOptics();
      flushTrafficOptics();
    }
  }

  // -------------------------------------------------------------------------
  // Safe-Zone & Lane Math Helpers
  // -------------------------------------------------------------------------
  function isArcInSafeZone(candidateArc, playerState) {
    const playerArc = playerState?.s ?? playerState?.arcLength ?? 0;
    const distFromPlayerM =
      Math.abs(wrapSignedArc(candidateArc - playerArc, totalLength)) * METERS_PER_WORLD_UNIT;

    if (distFromPlayerM < 28.0) {
      return true;
    }

    const totalM = totalLength * METERS_PER_WORLD_UNIT;
    const distFromStartM =
      (((candidateArc - startFinishArc) % totalLength) + totalLength) % totalLength *
      METERS_PER_WORLD_UNIT;

    if (!isStraightHighway && (playerState.lapCount || 1) <= 1 && distFromStartM < 110.0) {
      return true;
    }

    if (!isEndlessRun) {
      const totalLaps = playerState.totalLaps || 3;
      if ((playerState.lapCount || 1) >= totalLaps && totalM - distFromStartM < 100.0) {
        return true;
      }
    }

    for (let i = 0; i < jumpRampArcs.length; i++) {
      const dRampM = Math.abs(wrapSignedArc(candidateArc - jumpRampArcs[i], totalLength)) * METERS_PER_WORLD_UNIT;
      if (dRampM < 48.0) {
        return true;
      }
    }

    return false;
  }

  function computeLaneLateralWorld(laneIndex, frameHalfWidth, halfWidthM) {
    const frac = LANE_FRACTIONS[laneIndex] ?? 0.22;
    const vehicleHalfWWorld = halfWidthM * WORLD_UNITS_PER_METER;
    const maxSafeLat = Math.max(0.0035, frameHalfWidth - vehicleHalfWWorld - 0.0022);
    return THREE.MathUtils.clamp(frameHalfWidth * frac, -maxSafeLat, maxSafeLat);
  }

  function isLaneBlockedByBottleneck(candidateArc, laneIndex, preBufferM = 40.0, postBufferM = 36.0) {
    if (!activeBottleneck.active) return false;
    if (!activeBottleneck.blockedLanes.includes(laneIndex)) return false;
    const dM = wrapSignedArc(candidateArc - activeBottleneck.arc, totalLength) * METERS_PER_WORLD_UNIT;
    return dM >= -preBufferM && dM <= postBufferM;
  }

  function isLaneClearNearArc(candidateArc, laneIndex, minGapM, ignoreSlot = null) {
    if (isLaneBlockedByBottleneck(candidateArc, laneIndex, 38.0, 34.0)) return false;
    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (!other.active || other === ignoreSlot) continue;
      if (other.laneIndex !== laneIndex && other.targetLaneIndex !== laneIndex) continue;
      const dLongM = Math.abs(wrapSignedArc(candidateArc - other.arc, totalLength)) * METERS_PER_WORLD_UNIT;
      if (dLongM < minGapM) return false;
    }
    return true;
  }

  function canOccupyBandAndLane(
    candidateArc,
    laneIndex,
    minSameLaneGapM = 34.0,
    maxLanesInBand = 2,
    bandM = 28.0
  ) {
    if (isLaneBlockedByBottleneck(candidateArc, laneIndex, 46.0, 40.0)) return false;

    let lanesInBandMask = 0;
    let lanesOccupiedCount = 0;

    if (activeBottleneck.active) {
      const dBottleneckM = Math.abs(wrapSignedArc(candidateArc - activeBottleneck.arc, totalLength)) * METERS_PER_WORLD_UNIT;
      if (dBottleneckM < bandM + 22.0) {
        for (let b = 0; b < activeBottleneck.blockedLanes.length; b++) {
          const bit = 1 << activeBottleneck.blockedLanes[b];
          if ((lanesInBandMask & bit) === 0) {
            lanesInBandMask |= bit;
            lanesOccupiedCount++;
          }
        }
      }
    }

    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (!other.active) continue;
      const dLongM = Math.abs(wrapSignedArc(candidateArc - other.arc, totalLength)) * METERS_PER_WORLD_UNIT;

      if ((other.laneIndex === laneIndex || other.targetLaneIndex === laneIndex) && dLongM < minSameLaneGapM) {
        return false;
      }

      if (dLongM < bandM) {
        const bit = 1 << other.targetLaneIndex;
        if ((lanesInBandMask & bit) === 0) {
          lanesInBandMask |= bit;
          lanesOccupiedCount++;
        }
      }
    }

    return lanesOccupiedCount < maxLanesInBand;
  }

  function fillValidAdjacentLanes(slot, outBuf) {
    const isTwoWay = activeTrafficMode === 'two_way';
    const minLane = isTwoWay ? (slot.dir < 0 ? 0 : 2) : 0;
    const maxLane = isTwoWay ? (slot.dir < 0 ? 1 : 3) : 3;
    let count = 0;
    if (slot.laneIndex - 1 >= minLane) outBuf[count++] = slot.laneIndex - 1;
    if (slot.laneIndex + 1 <= maxLane) outBuf[count++] = slot.laneIndex + 1;
    return count;
  }

  function beginSlotLaneChange(slot, targetLane, blinkerDurSec, moveDurSec) {
    if (targetLane === slot.laneIndex) return false;
    slot.targetLaneIndex = targetLane;
    slot.laneChangePhase = 'blinker';
    slot.blinkerTimer = blinkerDurSec;
    slot.laneMoveDuration = moveDurSec;
    slot.laneLerpT = 0.0;
    // Local +X is road-left when dir=+1, road-right when dir=-1
    slot.blinkerLocalSide = (targetLane > slot.laneIndex ? -1 : 1) * slot.dir;
    return true;
  }

  function setVehicleFuelSpec(spec = null) {
    const maxSec = Number(spec?.maxFuelSeconds);
    const refillSec = Number(spec?.nearMissRefillSeconds);
    const oncomingSec = Number(spec?.oncomingNearMissRefillSeconds);
    const streak5Sec = Number(spec?.streak5BonusSeconds);
    vehicleMaxFuelSec = Number.isFinite(maxSec) && maxSec > 5 ? maxSec : FUEL_MAX_SEC;
    const scale = vehicleMaxFuelSec / FUEL_MAX_SEC;
    vehicleNearMissRefillSec =
      Number.isFinite(refillSec) && refillSec > 0.2
        ? refillSec
        : Number((FUEL_REFILL_SEC * scale).toFixed(2));
    vehicleOncomingRefillSec =
      Number.isFinite(oncomingSec) && oncomingSec > 0.2
        ? oncomingSec
        : Number((FUEL_ONCOMING_REFILL_SEC * scale).toFixed(2));
    vehicleStreak5RefillSec =
      Number.isFinite(streak5Sec) && streak5Sec > 0.4
        ? streak5Sec
        : Number((FUEL_STREAK5_REFILL_SEC * scale).toFixed(2));
    fuelSec = Math.min(fuelSec, vehicleMaxFuelSec);
  }

  function buildTrafficRetentionHook(
    finalDistanceM,
    prevBestM,
    lostComboMultiplier,
    isFuelOut,
    fallbackLabel
  ) {
    const nextGateTargetM = nextMilestoneKm * MILESTONE_GATE_INTERVAL_M;
    const shortOfGateM = nextGateTargetM - finalDistanceM;
    if (shortOfGateM > 0 && shortOfGateM <= MILESTONE_GATE_HOOK_WINDOW_M) {
      return `${Math.round(shortOfGateM).toLocaleString()}m short of ${nextMilestoneKm}.0 KM Gate`;
    }
    if (isFuelOut) {
      return 'OUT OF FUEL — Near-Miss to Refuel';
    }
    if (prevBestM >= 60 && finalDistanceM > prevBestM) {
      return `New Best · +${(finalDistanceM - prevBestM).toLocaleString()}m`;
    }
    if (prevBestM >= 60 && prevBestM - finalDistanceM > 0 && prevBestM - finalDistanceM <= 180) {
      return `${(prevBestM - finalDistanceM).toLocaleString()}m short of Best`;
    }
    if (lostComboMultiplier >= 2) {
      return `×${lostComboMultiplier} Combo Lost`;
    }
    if (prevBestM >= 60 && prevBestM > finalDistanceM) {
      return `${(prevBestM - finalDistanceM).toLocaleString()}m short of Best`;
    }
    return fallbackLabel;
  }

  // -------------------------------------------------------------------------
  // Mechanic 1 Helper: Register a Near-Miss Combo Hit (x1 -> x10 + Rising Audio + Fuel Refill)
  // -------------------------------------------------------------------------
  function registerNearMissHit(
    playerState,
    audioSynth,
    panSide,
    extraBonusScore = 0,
    playerSpeedKmh = 110,
    isOncoming = false
  ) {
    const heatSpec = getHeatTierSpec(trafficDistanceM);
    comboMultiplier = comboMultiplier <= 0 ? 1 : Math.min(COMBO_MAX_MULT, comboMultiplier + 1);
    consecutiveNearMissCount += 1;
    comboTimer = COMBO_DURATION_SEC;
    if (comboMultiplier > maxComboReached) {
      maxComboReached = comboMultiplier;
    }

    const isTwoWayOncoming = activeTrafficMode === 'two_way' && isOncoming;
    if (isTwoWayOncoming) {
      oncomingNearMissCount += 1;
    }

    const baseHitScore = (150 + extraBonusScore) * heatSpec.rewardMult;
    const baseHitCoins = (55 + extraBonusScore * 0.25) * heatSpec.rewardMult;
    pendingComboScore += baseHitScore;
    pendingComboCoins += baseHitCoins;
    nearMissTotalCount += 1;

    playerState.nearMissCount = nearMissTotalCount;
    playerState.nearMissStreak = comboMultiplier;
    playerState.nearMissLastBonus = Math.round(baseHitCoins * comboMultiplier);
    playerState.nearMissFlashTimer = 0.0; // Strictly suppress legacy center-screen banners in Highway Rush!
    playerState.trafficFovPulse = Math.min(1.0, (playerState.trafficFovPulse || 0) + 0.85);

    // Balanced Near-Miss Refill (Starter 18.0s baseline -> +1.6s std, +2.2s oncoming 2-way, +3.0s every 5th streak)
    const didRefillFuel = playerSpeedKmh >= FUEL_NEAR_MISS_MIN_KMH && !fuelStallActive;
    let addedFuelSec = 0;
    let gainLabel = null;
    if (didRefillFuel) {
      const isFifthStreak = consecutiveNearMissCount > 0 && consecutiveNearMissCount % 5 === 0;
      if (isFifthStreak) {
        addedFuelSec = vehicleStreak5RefillSec;
        gainLabel = '5×';
      } else if (isTwoWayOncoming) {
        addedFuelSec = vehicleOncomingRefillSec;
        gainLabel = '2-WAY';
      } else {
        addedFuelSec = vehicleNearMissRefillSec;
        gainLabel = null;
      }
      addedFuelSec = Number(addedFuelSec.toFixed(2));
      fuelSec = Math.min(vehicleMaxFuelSec, fuelSec + addedFuelSec);
      fuelRefillFlashTimer = 0.58;
      fuelGainSeq += 1;
      lastFuelAddSec = addedFuelSec;
      lastFuelGainLabel = gainLabel;
    }

    nearMissSeq += 1;
    nearMissAnimTimer = 1.25;

    if (audioSynth) {
      if (audioSynth.playNearMissWhoosh) {
        audioSynth.playNearMissWhoosh(panSide);
      }
      if (audioSynth.playNearMissChainChime) {
        audioSynth.playNearMissChainChime(comboMultiplier);
      }
      if (didRefillFuel && audioSynth.playFuelRefillBlip) {
        audioSynth.playFuelRefillBlip();
      }
    }
  }

  function bankActiveCombo(audioSynth) {
    if (comboMultiplier >= 1 && pendingComboScore > 0) {
      const bankedScore = Math.round(pendingComboScore * comboMultiplier);
      const bankedCoins = Math.round(pendingComboCoins * comboMultiplier);
      trafficScore += bankedScore;
      trafficCredits += bankedCoins;
      if (comboMultiplier >= 2 && audioSynth && audioSynth.playComboBankChime) {
        audioSynth.playComboBankChime(comboMultiplier);
      }
    }
    comboMultiplier = 0;
    consecutiveNearMissCount = 0;
    comboTimer = 0.0;
    pendingComboScore = 0.0;
    pendingComboCoins = 0.0;
  }

  // -------------------------------------------------------------------------
  // Mechanic 2: Horn Lane-Clear Trigger (Audio-only honk, zero light flashes)
  // -------------------------------------------------------------------------
  function triggerHornFlash(playerState, audioSynth) {
    if (!isEnabled || fatalCrashTriggered || !playerState) return false;
    if (hornCooldown > 0) return false;
    hornCooldown = HORN_COOLDOWN_SEC;

    if (audioSynth && audioSynth.playCarHorn) {
      audioSynth.playCarHorn();
    }

    const playerArc = playerState.s ?? playerState.arcLength ?? 0;
    const playerLatWorld = playerState.lateralOffset || 0;
    let reactedAny = false;

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (!slot.active || slot.dir < 0) continue; // Only same-way cars ahead react to your horn
      if (slot.laneChangePhase !== 'none' || slot.convoyId > 0) continue;

      const signedDeltaM = wrapSignedArc(slot.arc - playerArc, totalLength) * METERS_PER_WORLD_UNIT;
      if (signedDeltaM < 7.0 || signedDeltaM > 55.0) continue;

      const absLatM = Math.abs(playerLatWorld - slot.lateralWorld) * METERS_PER_WORLD_UNIT;
      if (absLatM > 2.05) continue;

      const adjCount = fillValidAdjacentLanes(slot, _adjLanesBuf);
      let validCount = 0;
      for (let k = 0; k < adjCount; k++) {
        const lane = _adjLanesBuf[k];
        if (isLaneClearNearArc(slot.arc, lane, 28.0, slot)) {
          _filteredLanesBuf[validCount++] = lane;
        }
      }
      if (validCount === 0) {
        continue;
      }

      // ~80% safe yield away from player's lateral bias, ~20% startled unpredictable swerve
      const isStartledSwerve = Math.random() < 0.20;
      let chosenLane = _filteredLanesBuf[0];
      if (validCount > 1) {
        const playerBiasRight = playerLatWorld >= slot.lateralWorld;
        const safeLane = playerBiasRight ? _filteredLanesBuf[0] : _filteredLanesBuf[validCount - 1];
        const startledLane = playerBiasRight ? _filteredLanesBuf[validCount - 1] : _filteredLanesBuf[0];
        chosenLane = isStartledSwerve ? startledLane : safeLane;
      }

      beginSlotLaneChange(
        slot,
        chosenLane,
        isStartledSwerve ? 0.16 : 0.26,
        isStartledSwerve ? 0.52 : 0.72
      );
      slot.hornReacted = true;
      reactedAny = true;
    }

    return reactedAny || true;
  }

  // -------------------------------------------------------------------------
  // Spawning: Standard Traffic & Convoy / Parallel Wall Overtake (HEAT 2+)
  // -------------------------------------------------------------------------
  function applyFreshSlotVisuals(slot) {
    const palette = slot.isHeavyTruck ? TRUCK_PAINT_PALETTE : TRAFFIC_PAINT_PALETTE;
    slot.paintIndex = (slot.paintIndex + 3) % palette.length;
    const swatch = palette[slot.paintIndex];
    _paintSpecScratch.metalness = swatch.metalness;
    _paintSpecScratch.roughness = swatch.roughness;
    _paintSpecScratch.clearcoatRoughness = 0.08;
    slot.inst.setPaint(swatch.hex, _paintSpecScratch);
    slot.inst.setNightFactor(nightFactor);
  }

  function snapSlotTransform(slot) {
    const fr = sampleFrameAtArc(slot.arc, _frameOut);
    slot.lateralWorld = computeLaneLateralWorld(slot.laneIndex, fr.halfWidth, slot.halfWidthM);
    _vPos.copy(fr.pos).addScaledVector(fr.right, slot.lateralWorld);
    _vFwd.copy(fr.tangent).multiplyScalar(slot.dir);
    computeRightHandedQuat(_vFwd, fr.normal, _qRot);
    slot.inst.assemblyRoot.position.copy(_vPos);
    slot.inst.assemblyRoot.quaternion.copy(_qRot);
    slot.inst.assemblyRoot.visible = true;
  }

  function trySpawnSlotAhead(
    slot,
    playerArc,
    playerState,
    aheadMinM,
    aheadMaxM,
    maxLanesOverride = null
  ) {
    const isTwoWay = activeTrafficMode === 'two_way';
    const heatSpec = getHeatTierSpec(trafficDistanceM);
    const maxLanesAllowed =
      typeof maxLanesOverride === 'number' ? maxLanesOverride : heatSpec.maxLanesInBand;
    const candidateLanes = slot.isHeavyTruck
      ? (isTwoWay ? TRUCK_LANES_TWO_WAY : TRUCK_LANES_ONE_WAY)
      : CAR_LANES_ALL;

    for (let attempt = 0; attempt < 8; attempt++) {
      const aheadM = aheadMinM + Math.random() * Math.max(8.0, aheadMaxM - aheadMinM);
      const candidateArc =
        (((playerArc + aheadM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;

      if (isArcInSafeZone(candidateArc, playerState)) continue;

      const laneIdx = candidateLanes[(spawnCursorIndex + attempt) % candidateLanes.length];
      const sameLaneGap = slot.isHeavyTruck
        ? heatSpec.minSameLaneGapM + 14.0
        : heatSpec.minSameLaneGapM;
      if (
        !canOccupyBandAndLane(
          candidateArc,
          laneIdx,
          sameLaneGap,
          maxLanesAllowed,
          heatSpec.bandM
        )
      ) {
        continue;
      }

      const dir = isTwoWay && laneIdx <= 1 ? -1 : 1;
      const baseKmh = slot.isHeavyTruck
        ? 58 + Math.random() * 14
        : dir < 0
          ? 78 + Math.random() * 24
          : 70 + Math.random() * 32;
      const kmh = baseKmh * heatSpec.speedMult;

      resetSlotSignals(slot);
      slot.active = true;
      slot.arc = candidateArc;
      slot.laneIndex = laneIdx;
      slot.targetLaneIndex = laneIdx;
      slot.dir = dir;
      slot.baseSpeedWorld = kmh / SPEED_TO_KMH;
      slot.speedWorld = slot.baseSpeedWorld;
      slot.nearMissed = false;
      slot.hitCooldown = 0;

      applyFreshSlotVisuals(slot);
      snapSlotTransform(slot);

      spawnCursorIndex = (spawnCursorIndex + 1) % 4;
      return true;
    }

    return false;
  }

  /**
   * Low-Fuel Smart Traffic Guarantee:
   * Whenever remaining fuel drops below 6.0s, ensure 1-2 dodgeable civilian vehicles exist
   * within 120m-160m ahead with at least 1 guaranteed clear lane so players never stall on empty asphalt.
   */
  function ensureLowFuelSmartTraffic(playerArc, playerState, safeDt) {
    if (fuelSec >= LOW_FUEL_GUARANTEE_THRESHOLD_SEC || fuelStallActive) {
      lowFuelSpawnCooldown = 0.0;
      return 0;
    }
    lowFuelSpawnCooldown = Math.max(0, lowFuelSpawnCooldown - safeDt);
    if (lowFuelSpawnCooldown > 0) return 0;

    let aheadInWindowCount = 0;
    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (!slot.active) continue;
      const dM = wrapSignedArc(slot.arc - playerArc, totalLength) * METERS_PER_WORLD_UNIT;
      if (dM >= 112.0 && dM <= 168.0) {
        aheadInWindowCount++;
      }
    }
    if (aheadInWindowCount >= 2) return 0;

    let needed = 2 - aheadInWindowCount;
    let spawned = 0;
    // Prefer nimble civilian sedans/hatchbacks/SUVs first; strictly cap maxLanesAllowed to 2 so >=2 lanes remain clear
    for (let pass = 0; pass < 2 && needed > 0; pass++) {
      for (let i = 0; i < pool.length && needed > 0; i++) {
        const slot = pool[i];
        if (slot.active) continue;
        if (pass === 0 && slot.isHeavyTruck) continue;
        if (trySpawnSlotAhead(slot, playerArc, playerState, 120.0, 160.0, 2)) {
          spawned++;
          needed--;
        }
      }
    }

    lowFuelSpawnCooldown = spawned > 0 ? 0.48 : 0.24;
    return spawned;
  }

  /**
   * Mechanic 4: Convoy / Parallel Wall Overtake (HEAT 2+)
   * Spawns a coordinated 3-vehicle rolling convoy far ahead into the horizon fog (>= 245m on straight highway)
   * leaving 1 clear gap lane so skilled players can read the gap smoothly with zero pop-in.
   */
  function trySpawnConvoyWall(playerArc, playerState) {
    let freeCount = 0;
    for (let i = 0; i < pool.length && freeCount < 3; i++) {
      if (!pool[i].active) _convoyFreeSlotsBuf[freeCount++] = pool[i];
    }
    if (freeCount < 3) return false;

    const totalM = totalLength * METERS_PER_WORLD_UNIT;
    const minAheadM = isStraightHighway ? 248.0 : Math.min(220.0, totalM * 0.34);
    const aheadM = minAheadM + Math.random() * 28.0;
    const convoyArc =
      (((playerArc + aheadM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;

    if (isArcInSafeZone(convoyArc, playerState)) return false;

    // Never overlap a Convoy wall with an active Roadside Bottleneck hazard
    if (activeBottleneck.active) {
      const dBotM = Math.abs(wrapSignedArc(convoyArc - activeBottleneck.arc, totalLength)) * METERS_PER_WORLD_UNIT;
      if (dBotM < 95.0) return false;
    }

    // Ensure the 65m band around the convoy is clean so the single gap lane is 100% readable & fair
    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (!other.active) continue;
      const dLongM = Math.abs(wrapSignedArc(convoyArc - other.arc, totalLength)) * METERS_PER_WORLD_UNIT;
      if (dLongM < 62.0) return false;
    }

    const isTwoWay = activeTrafficMode === 'two_way';
    // In Two-Way, keep the open gap lane in the player's same-way side (lane 2 or 3)
    const gapLane = isTwoWay ? (Math.random() < 0.5 ? 2 : 3) : Math.floor(Math.random() * 4);
    let cIdx = 0;
    for (let l = 0; l < 4; l++) {
      if (l !== gapLane) _convoyLanesBuf[cIdx++] = l;
    }
    const convoyId = nextConvoyId++;
    const cruiseWorld = (66 + Math.random() * 8) / SPEED_TO_KMH;

    for (let j = 0; j < 3; j++) {
      const slot = _convoyFreeSlotsBuf[j];
      const laneIdx = _convoyLanesBuf[j];
      const dir = isTwoWay && laneIdx <= 1 ? -1 : 1;
      resetSlotSignals(slot);
      slot.active = true;
      // Tiny realistic stagger (+/- 1.4m) so the wall feels organic while forming a crisp skill gate
      const staggerWorld = (j - 1) * 1.4 * WORLD_UNITS_PER_METER;
      slot.arc = (((convoyArc + staggerWorld) % totalLength) + totalLength) % totalLength;
      slot.laneIndex = laneIdx;
      slot.targetLaneIndex = laneIdx;
      slot.dir = dir;
      slot.baseSpeedWorld = dir > 0 ? cruiseWorld : (74 / SPEED_TO_KMH);
      slot.speedWorld = slot.baseSpeedWorld;
      slot.nearMissed = false;
      slot.hitCooldown = 0;
      slot.convoyId = convoyId;
      slot.convoyGapLane = gapLane;

      applyFreshSlotVisuals(slot);
      snapSlotTransform(slot);
    }

    activeConvoyId = convoyId;
    activeConvoyAwarded = false;
    return true;
  }

  // -------------------------------------------------------------------------
  // Mechanic 7: Pre-Allocated Pooled Roadside Bottleneck Hazards (HEAT 1.5+)
  // -------------------------------------------------------------------------
  function trySpawnBottleneckHazard(playerArc, playerState) {
    if (activeBottleneck.active) return false;

    const totalM = totalLength * METERS_PER_WORLD_UNIT;
    const minBotAheadM = isStraightHighway ? 245.0 : Math.min(210.0, totalM * 0.34);
    const aheadM = minBotAheadM + Math.random() * 26.0; // Distant horizon fog entry with clear high-speed sightline
    const startArc =
      (((playerArc + aheadM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;

    if (isArcInSafeZone(startArc, playerState)) return false;

    // Keep clean separation from any active Convoy wall
    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (!other.active) continue;
      const dLongM = Math.abs(wrapSignedArc(startArc - other.arc, totalLength)) * METERS_PER_WORLD_UNIT;
      if (other.convoyId > 0 && dLongM < 95.0) return false;
    }

    const isTwoWay = activeTrafficMode === 'two_way';
    let blockedLanes;
    if (isTwoWay) {
      // In Two-Way, close 1 same-way lane so the adjacent same-way lane & oncoming lanes stay open
      blockedLanes = Math.random() < 0.65 ? [3] : [2];
    } else if (heatTier >= 2 && Math.random() < 0.55) {
      // In One-Way HEAT 2+, close 2 adjacent edge lanes (always leaving 2 full adjacent lanes open!)
      blockedLanes = Math.random() < 0.5 ? [0, 1] : [2, 3];
    } else {
      const singleChoices = [[0], [3], [1], [2]];
      blockedLanes = singleChoices[Math.floor(Math.random() * singleChoices.length)];
    }

    // Clear any moving vehicles currently inside the exact spawn footprint so nothing clips into barricades
    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (!other.active) continue;
      if (!blockedLanes.includes(other.laneIndex) && !blockedLanes.includes(other.targetLaneIndex)) continue;
      const dLongM = wrapSignedArc(other.arc - startArc, totalLength) * METERS_PER_WORLD_UNIT;
      if (dLongM > -22.0 && dLongM < 32.0) return false;
    }

    activeBottleneck.active = true;
    activeBottleneck.arc = startArc;
    activeBottleneck.blockedLanes = blockedLanes;
    activeBottleneck.primaryLane = blockedLanes[0];
    activeBottleneck.vanArc =
      (((startArc + 8.5 * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;
    activeBottleneck.nearMissed = false;
    activeBottleneck.hitCooldown = 0;

    bottleneckRoot.visible = true;

    // 1. Position Stalled Breakdown Van with flashing amber hazard lights
    const vanFr = sampleFrameAtArc(activeBottleneck.vanArc, _frameOut);
    const vanLat = computeLaneLateralWorld(activeBottleneck.primaryLane, vanFr.halfWidth, 1.08);
    _vPos.copy(vanFr.pos).addScaledVector(vanFr.right, vanLat);
    computeRightHandedQuat(vanFr.tangent, vanFr.normal, _qRot);
    breakdownVan.position.copy(_vPos);
    breakdownVan.quaternion.copy(_qRot);
    breakdownVan.visible = true;

    // 2. Position Striped Chevron Barricades across each blocked lane (front & rear of workzone)
    let bIdx = 0;
    const rearArc =
      (((startArc + 14.5 * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;
    for (let k = 0; k < blockedLanes.length && bIdx < pooledBarricades.length; k++) {
      const laneIdx = blockedLanes[k];
      // Front barricade
      const frontFr = sampleFrameAtArc(startArc, _frameOut);
      const frontLat = computeLaneLateralWorld(laneIdx, frontFr.halfWidth, 1.25);
      _vPos.copy(frontFr.pos).addScaledVector(frontFr.right, frontLat);
      computeRightHandedQuat(frontFr.tangent, frontFr.normal, _qRot);
      pooledBarricades[bIdx].group.position.copy(_vPos);
      pooledBarricades[bIdx].group.quaternion.copy(_qRot);
      pooledBarricades[bIdx].group.visible = true;
      bIdx++;

      // Rear barricade
      if (bIdx < pooledBarricades.length) {
        const rearFr = sampleFrameAtArc(rearArc, _frameOut);
        const rearLat = computeLaneLateralWorld(laneIdx, rearFr.halfWidth, 1.25);
        _vPos.copy(rearFr.pos).addScaledVector(rearFr.right, rearLat);
        computeRightHandedQuat(rearFr.tangent, rearFr.normal, _qRot);
        pooledBarricades[bIdx].group.position.copy(_vPos);
        pooledBarricades[bIdx].group.quaternion.copy(_qRot);
        pooledBarricades[bIdx].group.visible = true;
        bIdx++;
      }
    }
    for (; bIdx < pooledBarricades.length; bIdx++) {
      pooledBarricades[bIdx].group.visible = false;
    }

    // 3. Position 10 Angled Blinking Traffic Cones forming a clear 30m lead-in taper toward the open lane(s)
    const minBlocked = Math.min(...blockedLanes);
    const maxBlocked = Math.max(...blockedLanes);
    const openIsRight = maxBlocked < 3 && (minBlocked === 0 || (!isTwoWay && maxBlocked <= 1));
    const taperStartEdgeFrac = openIsRight
      ? Math.max(-0.92, (LANE_FRACTIONS[minBlocked] ?? -0.66) - 0.22)
      : Math.min(0.92, (LANE_FRACTIONS[maxBlocked] ?? 0.66) + 0.22);
    const taperEndEdgeFrac = openIsRight
      ? Math.min(0.46, (LANE_FRACTIONS[maxBlocked] ?? -0.22) + 0.22)
      : Math.max(-0.46, (LANE_FRACTIONS[minBlocked] ?? 0.22) - 0.22);

    const taperCount = 7;
    for (let c = 0; c < pooledCones.length; c++) {
      const cone = pooledCones[c];
      let coneArc;
      let coneFrac;
      if (c < taperCount) {
        const t = c / Math.max(1, taperCount - 1);
        const offsetM = -28.0 + t * 26.5;
        coneArc =
          (((startArc + offsetM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;
        coneFrac = taperStartEdgeFrac + (taperEndEdgeFrac - taperStartEdgeFrac) * t;
      } else {
        // Side-guard cones along the open edge of the stalled van & workzone
        const sideIdx = c - taperCount;
        const offsetM = 3.5 + sideIdx * 5.2;
        coneArc =
          (((startArc + offsetM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;
        coneFrac = taperEndEdgeFrac;
      }
      const cFr = sampleFrameAtArc(coneArc, _frameOut);
      const coneLat = THREE.MathUtils.clamp(
        cFr.halfWidth * coneFrac,
        -(cFr.halfWidth - 0.0018),
        cFr.halfWidth - 0.0018
      );
      _vPos.copy(cFr.pos).addScaledVector(cFr.right, coneLat);
      computeRightHandedQuat(cFr.tangent, cFr.normal, _qRot);
      cone.group.position.copy(_vPos);
      cone.group.quaternion.copy(_qRot);
      cone.group.visible = true;
    }

    return true;
  }

  function updateBottleneckHazard(
    safeDt,
    playerArc,
    playerLatWorld,
    playerSpeedKmh,
    playerHalfWidthM,
    playerHalfLengthM,
    playerState,
    audioSynth,
    vfxManager,
    onFatalTrafficCrash,
    raceActive
  ) {
    if (!activeBottleneck.active) return false;

    if (activeBottleneck.hitCooldown > 0) {
      activeBottleneck.hitCooldown = Math.max(0, activeBottleneck.hitCooldown - safeDt);
    }

    // Animate flashing amber hazard lights & alternating cone/barricade beacons
    const hazardPhase = Math.floor(blinkerClock * 5.2) % 2 === 0;
    const coneWave = Math.floor(blinkerClock * 8.0) % 3;
    vanHazardGroupA.visible = hazardPhase;
    vanHazardGroupB.visible = !hazardPhase;
    for (let i = 0; i < pooledBarricades.length; i++) {
      if (!pooledBarricades[i].group.visible) continue;
      pooledBarricades[i].lampL.visible = hazardPhase;
      pooledBarricades[i].lampR.visible = !hazardPhase;
    }
    for (let i = 0; i < pooledCones.length; i++) {
      if (!pooledCones[i].group.visible) continue;
      pooledCones[i].cap.visible = i % 3 === coneWave || hazardPhase;
    }

    const signedDeltaM =
      wrapSignedArc(activeBottleneck.arc - playerArc, totalLength) * METERS_PER_WORLD_UNIT;

    // Recycle bottleneck cleanly once 42m behind player
    if (signedDeltaM < -42.0 || signedDeltaM > 285.0) {
      clearBottleneckHazard();
      return false;
    }

    if (!raceActive || (playerState.wreckTimer || 0) > 0) return false;

    // Collision & Near-Miss check across the blocked lane footprint (-1.2m to +15.8m from front barricade)
    const relAlongZoneM = -signedDeltaM; // 0 at front barricade, +15 at rear barricade
    const playerHop = playerState.hopHeight || 0;
    const fr = sampleFrameAtArc(activeBottleneck.vanArc, _frameOut);

    if (relAlongZoneM >= -(playerHalfLengthM + 1.0) && relAlongZoneM <= 15.8 + playerHalfLengthM) {
      let minEdgeGapM = 999.0;
      let nearestLatDiffWorld = 0.0;

      for (let k = 0; k < activeBottleneck.blockedLanes.length; k++) {
        const laneIdx = activeBottleneck.blockedLanes[k];
        const laneLatWorld = computeLaneLateralWorld(laneIdx, fr.halfWidth, 1.12);
        const latDiffWorld = playerLatWorld - laneLatWorld;
        const absLatM = Math.abs(latDiffWorld) * METERS_PER_WORLD_UNIT;
        const combinedHalfW = playerHalfWidthM + 1.18;
        const edgeGapM = absLatM - combinedHalfW;

        if (edgeGapM < minEdgeGapM) {
          minEdgeGapM = edgeGapM;
          nearestLatDiffWorld = latDiffWorld;
        }

        // Direct collision with barricades / stalled breakdown van (Forgiving <35% Side-Graze vs Solid Crash)
        if (
          activeBottleneck.hitCooldown <= 0 &&
          absLatM < combinedHalfW * 0.90 &&
          playerHop < vanH * 0.85
        ) {
          activeBottleneck.hitCooldown = 0.78;
          activeBottleneck.nearMissed = true;

          _vSparkPos
            .copy(fr.pos)
            .addScaledVector(fr.right, laneLatWorld)
            .addScaledVector(fr.normal, vanH * 0.45);

          const playerWidthM = Math.max(1.2, playerHalfWidthM * 2.0);
          const latOverlapM = Math.max(0.0, combinedHalfW - absLatM);
          const isLightSideGraze = latOverlapM / playerWidthM < 0.35;

          if (!isLightSideGraze && playerSpeedKmh >= 85.0) {
            fatalCrashTriggered = true;
            const lostComboMultiplier = comboMultiplier >= 2 ? comboMultiplier : 0;
            playerState.speed = 0;
            playerState.lateralVel = 0;
            playerState.crashFrozen = true;
            playerState.raceHeavyWallImpacts = (playerState.raceHeavyWallImpacts || 0) + 1;
            playerState.raceObstacleHitCount = (playerState.raceObstacleHitCount || 0) + 1;

            spawnGlassShatterBurst(_vSparkPos, fr.normal, fr.tangent);
            if (vfxManager) {
              if (vfxManager.spawnCollisionSparks) {
                vfxManager.spawnCollisionSparks(_vSparkPos, fr.normal, 74, 1.55);
              }
              if (vfxManager.spawnWreckSmokeBurst) {
                vfxManager.spawnWreckSmokeBurst(_vSparkPos, 8);
              }
            }
            if (audioSynth) {
              if (audioSynth.playGlassShatterCrash) {
                audioSynth.playGlassShatterCrash();
              } else if (audioSynth.playExplosion) {
                audioSynth.playExplosion(0.85);
              }
            }

            const finalDistanceM = Math.max(0, Math.round(trafficDistanceM));
            const finalScore = Math.max(0, Math.round(trafficScore));
            const finalCredits = Math.max(50, Math.round(trafficCredits));
            const prevBestM = Math.round(savedBestDistanceM);

            const retentionHook = buildTrafficRetentionHook(
              finalDistanceM,
              prevBestM,
              lostComboMultiplier,
              false,
              `Roadwork Bottleneck · ${Math.round(playerSpeedKmh)} km/h`
            );

            if (typeof onFatalTrafficCrash === 'function') {
              onFatalTrafficCrash({
                trafficCrash: true,
                reason: 'ROADWORK COLLISION',
                vehicleId: 'breakdown_van',
                speedKmh: Math.round(playerSpeedKmh),
                impactSide: latDiffWorld >= 0 ? 1 : -1,
                distanceM: finalDistanceM,
                score: finalScore,
                credits: finalCredits,
                previousBestM: prevBestM,
                lostComboMultiplier,
                maxCombo: maxComboReached,
                oncomingNearMissCount,
                kmGatesCrossed,
                nearMissCount: nearMissTotalCount,
                heatTier,
                retentionHook,
              });
            }
            return true;
          }

          // Forgiving Side-Graze (<35% overlap) or sub-85 KM/H scrape
          comboMultiplier = 0;
          consecutiveNearMissCount = 0;
          comboTimer = 0.0;
          pendingComboScore = 0.0;
          pendingComboCoins = 0.0;
          nearMissAnimTimer = 0.0;
          playerState.nearMissStreak = 0;

          if (isLightSideGraze && isEnabled && !fuelStallActive) {
            fuelSec = Math.max(0.0, fuelSec - 1.5);
          }

          if (vfxManager && vfxManager.spawnCollisionSparks) {
            vfxManager.spawnCollisionSparks(_vSparkPos, fr.normal, 24, 1.15);
          }
          playerState.speed = Math.max(0.032, (playerState.speed || 0) * (isLightSideGraze ? 0.84 : 0.56));
          const pushSign = latDiffWorld >= 0 ? 1 : -1;
          const roadLimitWorld = Math.max(0.008, fr.halfWidth - 0.0038);
          playerState.lateralOffset = THREE.MathUtils.clamp(
            playerLatWorld + pushSign * 0.0058,
            -roadLimitWorld,
            roadLimitWorld
          );
          playerState.lateralVel = pushSign * 0.022;
          playerState.cameraShake = Math.max(playerState.cameraShake || 0, isLightSideGraze ? 0.36 : 0.48);
          if (audioSynth && audioSynth.playRailImpact) {
            audioSynth.playRailImpact(isLightSideGraze ? 0.42 : 0.72);
          }
          return false;
        }
      }

      // Close high-speed overtake past the bottleneck edge triggers Near-Miss + Fuel Refill!
      if (
        !activeBottleneck.nearMissed &&
        relAlongZoneM >= 3.0 &&
        playerSpeedKmh >= 100.0 &&
        minEdgeGapM >= 0.04 &&
        minEdgeGapM <= 2.05
      ) {
        activeBottleneck.nearMissed = true;
        const panSide = nearestLatDiffWorld >= 0 ? -0.65 : 0.65;
        registerNearMissHit(playerState, audioSynth, panSide, 140, playerSpeedKmh);
      }
    }

    return false;
  }

  // -------------------------------------------------------------------------
  // Mechanic 8: Sudden "Brake-Check" Waves & Truck Blind-Spot Swaps
  // -------------------------------------------------------------------------
  function triggerBrakeCheckWave(playerArc, playerLatWorld) {
    let triggered = 0;
    // Prioritize same-way vehicles 45m..95m ahead near player's lane
    let bestCandidate = null;
    let bestScore = Infinity;
    let secondCandidate = null;

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (!slot.active || slot.dir < 0 || slot.convoyId > 0 || slot.brakeCheckTimer > 0) continue;
      const dM = wrapSignedArc(slot.arc - playerArc, totalLength) * METERS_PER_WORLD_UNIT;
      if (dM < 45.0 || dM > 95.0) continue;
      const latDistM = Math.abs(playerLatWorld - slot.lateralWorld) * METERS_PER_WORLD_UNIT;
      const score = latDistM * 6.0 + Math.abs(dM - 68.0);
      if (score < bestScore) {
        secondCandidate = bestCandidate;
        bestScore = score;
        bestCandidate = slot;
      } else if (!secondCandidate) {
        secondCandidate = slot;
      }
    }

    if (bestCandidate) {
      bestCandidate.brakeCheckTimer = 1.8;
      bestCandidate.brakeCheckFactor = 0.50 + Math.random() * 0.15; // 35% - 50% rapid deceleration
      triggered++;
    }
    if (secondCandidate && heatTier >= 2 && Math.random() < 0.65) {
      secondCandidate.brakeCheckTimer = 1.8;
      secondCandidate.brakeCheckFactor = 0.52 + Math.random() * 0.13;
      triggered++;
    }
    return triggered > 0;
  }

  function tryTriggerBlindSpotSwap(playerArc, playerLatWorld) {
    // Find a smaller car tucked ahead of a large street_box_truck while the player closes in
    for (let i = 0; i < pool.length; i++) {
      const truck = pool[i];
      if (!truck.active || !truck.isHeavyTruck || truck.dir < 0) continue;
      const truckDeltaM = wrapSignedArc(truck.arc - playerArc, totalLength) * METERS_PER_WORLD_UNIT;
      if (truckDeltaM < 18.0 || truckDeltaM > 82.0) continue;

      for (let j = 0; j < pool.length; j++) {
        const car = pool[j];
        if (
          !car.active ||
          car.isHeavyTruck ||
          car.dir < 0 ||
          car.convoyId > 0 ||
          car.laneChangePhase !== 'none' ||
          car.blindSpotSwapped
        ) {
          continue;
        }
        // Tucked right in front of the truck (same lane 5m..24m ahead) or tucked in adjacent blind spot
        const aheadOfTruckM = wrapSignedArc(car.arc - truck.arc, totalLength) * METERS_PER_WORLD_UNIT;
        const sameLaneTucked = car.laneIndex === truck.laneIndex && aheadOfTruckM >= 4.5 && aheadOfTruckM <= 24.0;
        const adjBlindSpot = Math.abs(car.laneIndex - truck.laneIndex) === 1 && aheadOfTruckM >= 4.0 && aheadOfTruckM <= 18.0;
        if (!sameLaneTucked && !adjBlindSpot) continue;

        const adjCount = fillValidAdjacentLanes(car, _adjLanesBuf);
        let validCount = 0;
        for (let k = 0; k < adjCount; k++) {
          const lane = _adjLanesBuf[k];
          if (
            lane !== truck.laneIndex &&
            isLaneClearNearArc(car.arc, lane, 20.0, car) &&
            canOccupyBandAndLane(car.arc, lane, 20.0, 3, 20.0)
          ) {
            _filteredLanesBuf[validCount++] = lane;
          }
        }
        if (validCount === 0) continue;

        // Prefer darting toward the player's approach side for tense, readable blind-spot cuts
        let chosenLane = _filteredLanesBuf[0];
        if (validCount > 1) {
          const playerRightOfCar = playerLatWorld > car.lateralWorld;
          chosenLane = playerRightOfCar ? _filteredLanesBuf[validCount - 1] : _filteredLanesBuf[0];
        }
        beginSlotLaneChange(car, chosenLane, 0.55, 0.52);
        car.blindSpotSwapped = true;
        return true;
      }
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Mechanic 5: Update On-Asphalt "Best Distance" Glowing Line
  // -------------------------------------------------------------------------
  function updateBestDistanceLine(safeDt, playerArc, playerState, audioSynth, raceActive) {
    if (bestLineFlashTimer > 0) {
      bestLineFlashTimer = Math.max(0, bestLineFlashTimer - safeDt);
    }
    if (savedBestDistanceM < 60.0) {
      bestLineMesh.visible = false;
      return;
    }

    const remainingM = savedBestDistanceM - trafficDistanceM;
    if (raceActive && !bestLineCrossed && remainingM <= 0) {
      bestLineCrossed = true;
      bestLineFlashTimer = 0.85;
      playerState.trafficBestCrossedFlash = 0.85;
      playerState.trafficFovPulse = Math.min(1.0, (playerState.trafficFovPulse || 0) + 0.7);
      if (audioSynth && audioSynth.playBestLineChime) {
        audioSynth.playBestLineChime();
      }
    }

    if (remainingM >= -24.0 && remainingM <= 235.0) {
      const lineArc =
        (((playerArc + remainingM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;
      const fr = sampleFrameAtArc(lineArc, _bestLineFrame);
      bestLineMesh.visible = true;
      bestLineMesh.position.copy(fr.pos).addScaledVector(fr.normal, 0.00055);
      computeRightHandedQuat(fr.tangent, fr.normal, _qRot);
      bestLineMesh.quaternion.copy(_qRot);
      bestLineMesh.scale.set(fr.halfWidth * 1.94, 1.0, 1.0);

      const flashBoost = bestLineFlashTimer > 0 ? 1.0 + Math.sin(bestLineFlashTimer * 24.0) * 0.35 : 1.0;
      bestLineMat.color.setHex(bestLineCrossed ? 0x38f9d7 : 0xffd166);
      bestLineMat.opacity = Math.min(1.0, (0.82 + 0.14 * Math.sin(blinkerClock * 3.5)) * flashBoost);
    } else {
      bestLineMesh.visible = false;
    }
  }

  // -------------------------------------------------------------------------
  // Pooled 1.0 KM Milestone Gate Arch Update (+4.0s Fuel + Bonus Coins + Chime)
  // -------------------------------------------------------------------------
  function updateMilestoneGate(safeDt, playerArc, playerState, audioSynth, canTrigger) {
    if (milestoneGateFlashTimer > 0) {
      milestoneGateFlashTimer = Math.max(0, milestoneGateFlashTimer - safeDt);
    }

    // Trigger milestone gate crossing every 1,000m
    if (canTrigger && trafficDistanceM >= nextMilestoneKm * MILESTONE_GATE_INTERVAL_M) {
      const crossedKm = nextMilestoneKm;
      kmGatesCrossed += 1;
      milestoneGateFlashTimer = 0.78;
      fuelSec = Math.min(vehicleMaxFuelSec, fuelSec + FUEL_MILESTONE_GATE_REFILL_SEC);
      fuelRefillFlashTimer = 0.74;
      fuelGainSeq += 1;
      lastFuelAddSec = FUEL_MILESTONE_GATE_REFILL_SEC;
      lastFuelGainLabel = 'GATE';

      const gateBonusCoins = Math.min(500, 150 + (crossedKm - 1) * 50);
      trafficCredits += gateBonusCoins;
      trafficScore += 500 * crossedKm;
      playerState.trafficFovPulse = Math.min(1.0, (playerState.trafficFovPulse || 0) + 0.75);

      if (audioSynth) {
        if (audioSynth.playMilestoneGateChime) {
          audioSynth.playMilestoneGateChime();
        } else if (audioSynth.playBestLineChime) {
          audioSynth.playBestLineChime();
        }
      }

      nextMilestoneKm += 1;
    }

    // Let the player smoothly pass under the crossed gate before recycling it ahead to the next KM
    const displayedRemainingM = displayedGateKm * MILESTONE_GATE_INTERVAL_M - trafficDistanceM;
    if (displayedGateKm < nextMilestoneKm && displayedRemainingM < -22.0) {
      displayedGateKm = nextMilestoneKm;
      drawMilestoneGateSign(displayedGateKm);
    }

    const activeRemainingM = displayedGateKm * MILESTONE_GATE_INTERVAL_M - trafficDistanceM;
    if (activeRemainingM >= -24.0 && activeRemainingM <= 275.0) {
      const gateArc =
        (((playerArc + activeRemainingM * WORLD_UNITS_PER_METER) % totalLength) + totalLength) %
        totalLength;
      const fr = sampleFrameAtArc(gateArc, _gateFrame);

      const pillarOffset = fr.halfWidth + 0.85 * WORLD_UNITS_PER_METER;
      const fullSpan = pillarOffset * 2.0 + 0.65 * WORLD_UNITS_PER_METER;
      gateLeftPillar.position.x = -pillarOffset;
      gateRightPillar.position.x = pillarOffset;
      gateTopBeam.scale.x = fullSpan;
      gateTopCap.scale.x = fullSpan + 0.25 * WORLD_UNITS_PER_METER;
      gateLowerLedBar.scale.x = fullSpan - 0.8 * WORLD_UNITS_PER_METER;

      milestoneGateGroup.visible = true;
      milestoneGateGroup.position.copy(fr.pos);
      computeRightHandedQuat(fr.tangent, fr.normal, _qRot);
      milestoneGateGroup.quaternion.copy(_qRot);

      if (milestoneGateFlashTimer > 0) {
        gateLedMat.color.setHex(0xffffff);
        gateLedMat.emissive.setHex(0x6ee7b7);
        gateLedMat.emissiveIntensity = 3.8;
      } else {
        gateLedMat.color.setHex(0x34d399);
        gateLedMat.emissive.setHex(0x10b981);
        gateLedMat.emissiveIntensity = 1.9 + 0.55 * Math.sin(blinkerClock * 4.5);
      }
    } else {
      milestoneGateGroup.visible = false;
    }
  }

  // -------------------------------------------------------------------------
  // Main 60-120 FPS Update Loop
  // -------------------------------------------------------------------------
  function update(dt, playerState, physics, audioSynth, vfxManager, onFatalTrafficCrash) {
    if (!isEnabled || !rootGroup.visible || N < 2 || !playerState) {
      return;
    }
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);

    // Keep pooled glass shards animating cleanly even right after fatalCrashTriggered!
    updateGlassShards(safeDt);

    if (!poolInitialized) {
      if (!poolLoading) ensurePoolLoaded();
      return;
    }

    blinkerClock += safeDt;
    if (hornCooldown > 0) {
      hornCooldown = Math.max(0, hornCooldown - safeDt);
    }
    if ((playerState.trafficFovPulse || 0) > 0) {
      playerState.trafficFovPulse = Math.max(0, playerState.trafficFovPulse - safeDt * 2.1);
    }
    if ((playerState.trafficBestCrossedFlash || 0) > 0) {
      playerState.trafficBestCrossedFlash = Math.max(0, playerState.trafficBestCrossedFlash - safeDt);
    }

    const playerArc = playerState.s ?? playerState.arcLength ?? 0;
    const playerLatWorld = playerState.lateralOffset || 0;
    const playerSpeedWorld = Math.max(0, playerState.speed || 0);
    const playerSpeedKmh = Math.abs(playerSpeedWorld * SPEED_TO_KMH);
    const playerHalfWidthM = 1.04;
    const playerHalfLengthM = 2.32;
    const raceActive =
      !playerState.countdownLocked && !playerState.raceFinished && !fatalCrashTriggered;

    // Integrate cumulative distance, heat tier, and Survival Oxygen Fuel drain during active drive
    if (fuelRefillFlashTimer > 0) {
      fuelRefillFlashTimer = Math.max(0, fuelRefillFlashTimer - safeDt);
    }
    if (nearMissAnimTimer > 0) {
      nearMissAnimTimer = Math.max(0, nearMissAnimTimer - safeDt);
    }

    if (raceActive) {
      const distStepM = playerSpeedWorld * safeDt * METERS_PER_WORLD_UNIT;
      trafficDistanceM += distStepM;

      const heatSpec = getHeatTierSpec(trafficDistanceM);
      heatTier = heatSpec.tier;

      // Steady distance score & credits (bonus rate above 100 KM/H)
      if (!fuelStallActive) {
        const speedBonus = playerSpeedKmh >= 100 ? 1.45 : 0.7;
        trafficScore += distStepM * 2.4 * heatSpec.rewardMult * speedBonus;
        trafficCredits += distStepM * 0.42 * heatSpec.rewardMult * speedBonus;

        // Heat-Scaled Fuel Drain Multiplier (HEAT 1: 0.75x, HEAT 2: 0.85x, HEAT 3: 1.00x, HEAT 4+: 1.15x)
        const fuelDrainRate = heatSpec.fuelDrainRate ?? 1.0;
        fuelSec = Math.max(0.0, fuelSec - safeDt * fuelDrainRate);

        // Subtle low-fuel audio tick below 3.0s
        if (fuelSec > 0.0 && fuelSec < 3.0) {
          lowFuelTickTimer -= safeDt;
          if (lowFuelTickTimer <= 0.0) {
            lowFuelTickTimer = 0.62;
            if (audioSynth && audioSynth.playLowFuelTick) {
              audioSynth.playLowFuelTick();
            }
          }
        } else {
          lowFuelTickTimer = 0.08;
        }

        // Fuel hits 0.0s -> smoothly sputter/stall the engine to a halt over 1.0s!
        if (fuelSec <= 0.0) {
          fuelStallActive = true;
          fuelStallTimer = FUEL_STALL_DURATION_SEC;
          playerState.fuelStallActive = true;
          playerState.boostActive = 0.0;
          if (audioSynth && audioSynth.playEngineStallSputter) {
            audioSynth.playEngineStallSputter();
          }
        }
      } else {
        // 1.0s Smooth Engine Sputter & Coast-Down to Halt
        fuelStallTimer = Math.max(0.0, fuelStallTimer - safeDt);
        playerState.fuelStallActive = true;
        playerState.boostActive = 0.0;
        playerState.speed = Math.max(0.0, (playerState.speed || 0) * Math.exp(-3.6 * safeDt));
        if (fuelStallTimer <= 0.0) {
          fatalCrashTriggered = true;
          const lostComboMultiplier = comboMultiplier >= 2 ? comboMultiplier : 0;
          bankActiveCombo(audioSynth);
          playerState.speed = 0.0;
          playerState.lateralVel = 0.0;
          playerState.crashFrozen = true;
          playerState.fuelStallActive = false;

          const finalDistanceM = Math.max(0, Math.round(trafficDistanceM));
          const finalScore = Math.max(0, Math.round(trafficScore));
          const finalCredits = Math.max(50, Math.round(trafficCredits));
          const prevBestM = Math.round(savedBestDistanceM);
          const retentionHook = buildTrafficRetentionHook(
            finalDistanceM,
            prevBestM,
            lostComboMultiplier,
            true,
            'OUT OF FUEL — Near-Miss to Refuel'
          );

          if (typeof onFatalTrafficCrash === 'function') {
            onFatalTrafficCrash({
              trafficCrash: true,
              trafficFuelOut: true,
              reason: 'OUT OF FUEL',
              vehicleId: 'fuel_empty',
              speedKmh: 0,
              impactSide: 0,
              distanceM: finalDistanceM,
              score: finalScore,
              credits: finalCredits,
              previousBestM: prevBestM,
              lostComboMultiplier,
              maxCombo: maxComboReached,
              oncomingNearMissCount,
              kmGatesCrossed,
              nearMissCount: nearMissTotalCount,
              heatTier,
              retentionHook,
            });
          }
          return;
        }
      }
    }

    const currentHeatSpec = getHeatTierSpec(trafficDistanceM);

    // Decay 3.5s Near-Miss Combo Chain and bank cleanly on expiry
    if (comboTimer > 0 && raceActive && !fuelStallActive) {
      comboTimer = Math.max(0, comboTimer - safeDt);
      if (comboTimer <= 0) {
        bankActiveCombo(audioSynth);
        playerState.nearMissStreak = 0;
      }
    }

    // Update On-Asphalt Best Distance Glowing Line & Pooled 1.0 KM Milestone Gate
    updateBestDistanceLine(safeDt, playerArc, playerState, audioSynth, raceActive);
    updateMilestoneGate(safeDt, playerArc, playerState, audioSynth, raceActive && !fuelStallActive);

    // Update Pre-Allocated Pooled Roadside Bottleneck Hazard (collision, near-miss, flashing amber hazards)
    if (
      updateBottleneckHazard(
        safeDt,
        playerArc,
        playerLatWorld,
        playerSpeedKmh,
        playerHalfWidthM,
        playerHalfLengthM,
        playerState,
        audioSynth,
        vfxManager,
        onFatalTrafficCrash,
        raceActive && !fuelStallActive
      )
    ) {
      return;
    }

    // Sudden Brake-Check Wave & Truck Blind-Spot Swap Schedulers
    if (raceActive && !fuelStallActive) {
      brakeCheckCooldown = Math.max(0, brakeCheckCooldown - safeDt);
      if (brakeCheckCooldown <= 0) {
        if (triggerBrakeCheckWave(playerArc, playerLatWorld)) {
          brakeCheckCooldown = heatTier >= 3 ? 4.2 + Math.random() * 2.4 : 5.6 + Math.random() * 2.8;
        } else {
          brakeCheckCooldown = 1.4;
        }
      }

      blindSpotCooldown = Math.max(0, blindSpotCooldown - safeDt);
      if (blindSpotCooldown <= 0) {
        if (tryTriggerBlindSpotSwap(playerArc, playerLatWorld)) {
          blindSpotCooldown = heatTier >= 3 ? 5.2 + Math.random() * 3.0 : 7.0 + Math.random() * 3.4;
        } else {
          blindSpotCooldown = 1.6;
        }
      }
    }

    const blinkerPulseOn = Math.floor(blinkerClock * 6.0) % 2 === 0;
    let activeCount = 0;
    let convoyTrackedArc = null;
    let convoyTrackedGapLane = -1;
    resetTrafficOptics();

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (!slot.active) continue;
      activeCount++;

      if (slot.hitCooldown > 0) {
        slot.hitCooldown = Math.max(0, slot.hitCooldown - safeDt);
      }

      // Sudden Hard Brake-Check Waves (35%-50% rapid decel for 1.8s) vs Subtle Brake-Light Taps
      if (slot.brakeCheckTimer > 0) {
        slot.brakeCheckTimer = Math.max(0, slot.brakeCheckTimer - safeDt);
        slot.speedWorld = THREE.MathUtils.lerp(
          slot.speedWorld,
          slot.baseSpeedWorld * (slot.brakeCheckFactor || 0.56),
          Math.min(1, safeDt * 10.5)
        );
      } else if (slot.brakeTapTimer > 0) {
        slot.brakeTapTimer = Math.max(0, slot.brakeTapTimer - safeDt);
        slot.speedWorld = THREE.MathUtils.lerp(
          slot.speedWorld,
          slot.baseSpeedWorld * 0.78,
          Math.min(1, safeDt * 6.0)
        );
      } else {
        slot.speedWorld = THREE.MathUtils.lerp(
          slot.speedWorld,
          slot.baseSpeedWorld,
          Math.min(1, safeDt * 3.5)
        );
      }

      // Advance vehicle along spline
      const stepWorld = slot.speedWorld * safeDt * (raceActive ? 1.0 : 0.25);
      slot.arc = (((slot.arc + stepWorld * slot.dir) % totalLength) + totalLength) % totalLength;

      const signedDeltaWorld = wrapSignedArc(slot.arc - playerArc, totalLength);
      const signedDeltaM = signedDeltaWorld * METERS_PER_WORLD_UNIT;

      // Recycle cleanly once 45m behind player (or > 375m far ahead into horizon fog)
      if (signedDeltaM < -45.0 || signedDeltaM > 375.0) {
        slot.active = false;
        slot.nearMissed = false;
        resetSlotSignals(slot);
        slot.inst.assemblyRoot.visible = false;
        activeCount--;
        continue;
      }

      // Auto-yield moving same-way vehicles approaching a blocked Roadside Bottleneck lane ahead
      if (
        raceActive &&
        activeBottleneck.active &&
        slot.dir > 0 &&
        slot.laneChangePhase === 'none' &&
        activeBottleneck.blockedLanes.includes(slot.laneIndex)
      ) {
        const distToBottleneckM =
          wrapSignedArc(activeBottleneck.arc - slot.arc, totalLength) * METERS_PER_WORLD_UNIT;
        if (distToBottleneckM > 14.0 && distToBottleneckM < 78.0) {
          const adjCount = fillValidAdjacentLanes(slot, _adjLanesBuf);
          let openLane = -1;
          for (let k = 0; k < adjCount; k++) {
            const lane = _adjLanesBuf[k];
            if (!activeBottleneck.blockedLanes.includes(lane) && isLaneClearNearArc(slot.arc, lane, 18.0, slot)) {
              openLane = lane;
              break;
            }
          }
          if (openLane >= 0) {
            beginSlotLaneChange(slot, openLane, 0.42, 0.58);
          } else {
            // If blocked from merging, slow down smoothly before the barricades
            slot.brakeTapTimer = Math.max(slot.brakeTapTimer, 0.4);
          }
        }
      }

      // Escalating Rush Hour AI behaviors (same-way cars 26m..145m ahead, non-convoy)
      if (raceActive && slot.dir > 0 && slot.convoyId === 0 && signedDeltaM > 26.0 && signedDeltaM < 145.0) {
        // Frequent spontaneous lane changes — ALWAYS preceded by a crisp 0.6s flush amber turn-signal pulse!
        if (slot.laneChangePhase === 'none' && Math.random() < currentHeatSpec.laneChangeRate * safeDt) {
          const adjCount = fillValidAdjacentLanes(slot, _adjLanesBuf);
          const laneGapReq = Math.max(22.0, currentHeatSpec.minSameLaneGapM * 0.85);
          let validCount = 0;
          for (let k = 0; k < adjCount; k++) {
            const lane = _adjLanesBuf[k];
            if (
              isLaneClearNearArc(slot.arc, lane, laneGapReq, slot) &&
              canOccupyBandAndLane(slot.arc, lane, laneGapReq, 3, currentHeatSpec.bandM)
            ) {
              _filteredLanesBuf[validCount++] = lane;
            }
          }
          if (validCount > 0) {
            const targetLane = _filteredLanesBuf[validCount > 1 && Math.random() < 0.5 ? 1 : 0];
            beginSlotLaneChange(slot, targetLane, 0.60, 0.78);
          }
        }
        // Occasional realistic brake-light taps
        if (slot.brakeTapTimer <= 0 && slot.brakeCheckTimer <= 0 && Math.random() < currentHeatSpec.brakeTapRate * safeDt) {
          slot.brakeTapTimer = 0.75 + Math.random() * 0.55;
        }
      }

      // Advance lane-change blinker & smooth lateral glide
      if (slot.laneChangePhase === 'blinker') {
        slot.blinkerTimer -= safeDt;
        if (slot.blinkerTimer <= 0) {
          // Verify target lane is still open before merging
          if (isLaneClearNearArc(slot.arc, slot.targetLaneIndex, 20.0, slot)) {
            slot.laneChangePhase = 'moving';
            slot.laneLerpT = 0.0;
          } else {
            slot.laneChangePhase = 'none';
            slot.targetLaneIndex = slot.laneIndex;
            slot.blinkerLocalSide = 0;
          }
        }
      } else if (slot.laneChangePhase === 'moving') {
        slot.laneLerpT = Math.min(1.0, slot.laneLerpT + safeDt / Math.max(0.35, slot.laneMoveDuration));
        if (slot.laneLerpT >= 1.0) {
          slot.laneIndex = slot.targetLaneIndex;
          slot.laneChangePhase = 'none';
          slot.blinkerLocalSide = 0;
        }
      }

      // Drive flush built-in vehicle optics emissive ONLY (amber turn pulse & crimson brake flare — zero extra boxes!)
      if (slot.signals) {
        const showBlinker = slot.laneChangePhase !== 'none' && blinkerPulseOn;
        const isHardBrakeCheck = slot.brakeCheckTimer > 0;
        const brakingNow = isHardBrakeCheck || slot.brakeTapTimer > 0;
        if (
          slot.signals.isBraking !== brakingNow ||
          slot.signals.isHardBrake !== isHardBrakeCheck ||
          slot.signals.isTurnBlink !== showBlinker
        ) {
          slot.signals.isBraking = brakingNow;
          slot.signals.isHardBrake = isHardBrakeCheck;
          slot.signals.isTurnBlink = showBlinker;
          if (slot.inst?.setLightState) {
            slot.inst.setLightState({
              braking: brakingNow,
              hardBrake: isHardBrakeCheck,
              turnBlink: showBlinker,
              nightFactor,
            });
          } else if (slot.inst?.setBraking) {
            slot.inst.setBraking(brakingNow, nightFactor, isHardBrakeCheck);
          }
        }
      }

      // Compute exact dynamic road width & smooth lateral interpolation
      const fr = sampleFrameAtArc(slot.arc, _frameOut);
      const fromLat = computeLaneLateralWorld(slot.laneIndex, fr.halfWidth, slot.halfWidthM);
      const toLat = computeLaneLateralWorld(slot.targetLaneIndex, fr.halfWidth, slot.halfWidthM);
      const smoothT =
        slot.laneChangePhase === 'moving'
          ? slot.laneLerpT * slot.laneLerpT * (3.0 - 2.0 * slot.laneLerpT)
          : 0.0;
      slot.lateralWorld = fromLat + (toLat - fromLat) * smoothT;

      // Subtle yaw tilt during lane merge for crisp visual readability
      const mergeYawVel =
        slot.laneChangePhase === 'moving'
          ? Math.sin(slot.laneLerpT * Math.PI) * (toLat - fromLat) * 6.5
          : 0.0;

      _vPos.copy(fr.pos).addScaledVector(fr.right, slot.lateralWorld);
      _vFwd.copy(fr.tangent).multiplyScalar(slot.dir);
      if (Math.abs(mergeYawVel) > 1e-5) {
        _vFwd.addScaledVector(fr.right, mergeYawVel).normalize();
      }
      computeRightHandedQuat(_vFwd, fr.normal, _qRot);

      slot.inst.assemblyRoot.position.copy(_vPos);
      slot.inst.assemblyRoot.quaternion.copy(_qRot);
      slot.inst.spinWheels(stepWorld);

      if (slot.inst.assemblyRoot.visible) {
        const isHardBrakeNow = slot.brakeCheckTimer > 0;
        const isBrakingNow = isHardBrakeNow || slot.brakeTapTimer > 0;
        pushTrafficOptics(
          _vPos,
          fr.normal,
          _vFwd,
          _vLeft,
          slot.halfWidthM,
          slot.halfLengthM,
          slot.heightWorld,
          slot.isHeavyTruck,
          isBrakingNow,
          isHardBrakeNow
        );
      }

      // Track active convoy gate for clean thread-through reward
      if (slot.convoyId > 0 && slot.convoyId === activeConvoyId && !activeConvoyAwarded && slot.dir > 0) {
        convoyTrackedArc = slot.arc;
        convoyTrackedGapLane = slot.convoyGapLane;
      }

      if (!raceActive || (playerState.wreckTimer || 0) > 0) continue;

      const absLongM = Math.abs(signedDeltaM);
      const latDiffWorld = playerLatWorld - slot.lateralWorld;
      const absLatM = Math.abs(latDiffWorld) * METERS_PER_WORLD_UNIT;
      const combinedHalfLenM = playerHalfLengthM + slot.halfLengthM;
      const combinedHalfWidthM = playerHalfWidthM + slot.halfWidthM;
      const playerHop = playerState.hopHeight || 0;

      // 1. COLLISION CHECK (Forgiving Side-Graze <35% overlap vs. Solid Fatal Crash)
      if (
        slot.hitCooldown <= 0 &&
        absLongM < combinedHalfLenM * 0.93 &&
        absLatM < combinedHalfWidthM * 0.90 &&
        playerHop < slot.heightWorld * 0.86
      ) {
        slot.nearMissed = true;
        slot.hitCooldown = 0.78;

        _vSparkPos.copy(_vPos).addScaledVector(fr.normal, slot.heightWorld * 0.45);

        // Compute exact lateral overlap as fraction of player car width
        const playerWidthM = Math.max(1.2, playerHalfWidthM * 2.0);
        const latOverlapM = Math.max(0.0, combinedHalfWidthM - absLatM);
        const lateralOverlapFrac = latOverlapM / playerWidthM;
        const isLightSideGraze = lateralOverlapFrac < 0.35;

        // Solid frontal/rear crash only when lateral overlap >= 35% of car width AND high speed
        const isHeadOnOverlap = absLatM < combinedHalfWidthM * 0.72;
        const isHighSpeedCrash =
          !isLightSideGraze &&
          (playerSpeedKmh >= 100.0 ||
            (slot.isHeavyTruck && isHeadOnOverlap && playerSpeedKmh >= 80.0) ||
            (slot.dir < 0 && isHeadOnOverlap && playerSpeedKmh >= 80.0));

        if (isHighSpeedCrash) {
          fatalCrashTriggered = true;
          const lostComboMultiplier = comboMultiplier >= 2 ? comboMultiplier : 0;

          // Immediately halt forward motion (ZERO zombie cruising!)
          playerState.speed = 0;
          playerState.lateralVel = 0;
          playerState.crashFrozen = true;
          playerState.raceHeavyWallImpacts = (playerState.raceHeavyWallImpacts || 0) + 1;
          playerState.raceObstacleHitCount = (playerState.raceObstacleHitCount || 0) + 1;

          // Spawn fine sparkling crystalline glass glints + bright orange/gold collision embers
          spawnGlassShatterBurst(_vSparkPos, fr.normal, fr.tangent);
          if (vfxManager) {
            if (vfxManager.spawnCollisionSparks) {
              vfxManager.spawnCollisionSparks(_vSparkPos, fr.normal, 76, 1.55);
            }
            if (vfxManager.spawnWreckSmokeBurst) {
              vfxManager.spawnWreckSmokeBurst(_vSparkPos, 8);
            }
          }
          if (audioSynth) {
            if (audioSynth.playGlassShatterCrash) {
              audioSynth.playGlassShatterCrash();
            } else if (audioSynth.playExplosion) {
              audioSynth.playExplosion(0.85);
            }
          }

          const finalDistanceM = Math.max(0, Math.round(trafficDistanceM));
          const finalScore = Math.max(0, Math.round(trafficScore));
          const finalCredits = Math.max(50, Math.round(trafficCredits));
          const prevBestM = Math.round(savedBestDistanceM);

          const retentionHook = buildTrafficRetentionHook(
            finalDistanceM,
            prevBestM,
            lostComboMultiplier,
            false,
            `Heat ${heatTier} · ${Math.round(playerSpeedKmh)} km/h`
          );

          if (typeof onFatalTrafficCrash === 'function') {
            onFatalTrafficCrash({
              trafficCrash: true,
              reason: slot.dir < 0 ? 'HEAD-ON COLLISION' : 'HIGH-SPEED CRASH',
              vehicleId: slot.vehicleId,
              speedKmh: Math.round(playerSpeedKmh),
              impactSide: latDiffWorld >= 0 ? 1 : -1,
              distanceM: finalDistanceM,
              score: finalScore,
              credits: finalCredits,
              previousBestM: prevBestM,
              lostComboMultiplier,
              maxCombo: maxComboReached,
              oncomingNearMissCount,
              kmGatesCrossed,
              nearMissCount: nearMissTotalCount,
              heatTier,
              retentionHook,
            });
          }
          flushTrafficOptics();
          return;
        }

        // Forgiving Side-Graze (<35% lateral overlap) or low-speed rub:
        // Recoil nudge back into lane, brief spark burst, light camera shake, -1.5s fuel penalty
        comboMultiplier = 0;
        consecutiveNearMissCount = 0;
        comboTimer = 0.0;
        pendingComboScore = 0.0;
        pendingComboCoins = 0.0;
        nearMissAnimTimer = 0.0;
        playerState.nearMissStreak = 0;

        if (isLightSideGraze && isEnabled && !fuelStallActive) {
          fuelSec = Math.max(0.0, fuelSec - 1.5);
        }

        if (vfxManager && vfxManager.spawnCollisionSparks) {
          vfxManager.spawnCollisionSparks(_vSparkPos, fr.normal, isLightSideGraze ? 24 : 26, 1.15);
        }

        const scrubFactor = isLightSideGraze ? 0.84 : slot.isHeavyTruck ? 0.56 : 0.68;
        playerState.speed = Math.max(0.032, (playerState.speed || 0) * scrubFactor);
        const pushSign = latDiffWorld >= 0 ? 1 : -1;
        const pushWorld = (combinedHalfWidthM - absLatM + 0.42) * WORLD_UNITS_PER_METER;
        const roadLimitWorld = Math.max(0.008, fr.halfWidth - 0.0038);
        playerState.lateralOffset = THREE.MathUtils.clamp(
          playerLatWorld + pushSign * Math.min(pushWorld, 0.0062),
          -roadLimitWorld,
          roadLimitWorld
        );
        playerState.lateralVel = pushSign * (isLightSideGraze ? 0.022 : 0.018);
        playerState.cameraShake = Math.max(playerState.cameraShake || 0, isLightSideGraze ? 0.36 : 0.48);
        playerState.raceHeavyWallImpacts = (playerState.raceHeavyWallImpacts || 0) + 1;

        if (audioSynth && audioSynth.playRailImpact) {
          audioSynth.playRailImpact(isLightSideGraze ? 0.42 : Math.min(1.0, 0.48 + playerSpeedKmh / 240));
        }
        continue;
      }

      // 2. MECHANIC 1: 3.5s NEAR-MISS COMBO CHAIN (>= 100 KM/H) + FUEL REFILL (>= 105 KM/H)
      if (
        !slot.nearMissed &&
        playerSpeedKmh >= 100.0 &&
        playerHop < 0.0032 &&
        absLongM < combinedHalfLenM + 1.5
      ) {
        const edgeGapM = absLatM - combinedHalfWidthM;
        if (edgeGapM >= 0.03 && edgeGapM <= 1.75) {
          slot.nearMissed = true;
          const panSide = latDiffWorld >= 0 ? -0.65 : 0.65;
          registerNearMissHit(
            playerState,
            audioSynth,
            panSide,
            slot.convoyId > 0 ? 100 : 0,
            playerSpeedKmh,
            slot.dir < 0
          );
        }
      }
    }

    flushTrafficOptics();

    // Mechanic 4: Convoy / Parallel Wall Overtake Skill Gate Bonus Trigger
    if (raceActive && activeConvoyId > 0 && !activeConvoyAwarded && convoyTrackedArc !== null) {
      const convoyDeltaM = wrapSignedArc(convoyTrackedArc - playerArc, totalLength) * METERS_PER_WORLD_UNIT;
      // Player has cleanly passed the rolling wall at >= 100 KM/H
      if (convoyDeltaM < -3.2 && convoyDeltaM > -22.0 && playerSpeedKmh >= 100.0) {
        activeConvoyAwarded = true;
        const panSide = convoyTrackedGapLane >= 2 ? -0.35 : 0.35;
        registerNearMissHit(playerState, audioSynth, panSide, 250, playerSpeedKmh);
      }
    }

    // Mechanic 7: Pooled Roadside Bottleneck Spawner (HEAT 1.5+ = >= 220m)
    if (raceActive && !fuelStallActive && trafficDistanceM >= BOTTLENECK_MIN_DIST_M && !activeBottleneck.active) {
      bottleneckCooldown = Math.max(0, bottleneckCooldown - safeDt);
      if (bottleneckCooldown <= 0) {
        if (trySpawnBottleneckHazard(playerArc, playerState)) {
          bottleneckCooldown = heatTier >= 4 ? 10.5 : heatTier === 3 ? 12.5 : 14.5;
        } else {
          bottleneckCooldown = 2.2;
        }
      }
    }

    // Convoy Skill Gate Spawner (HEAT 2+ = 400m+ only)
    if (raceActive && !fuelStallActive && heatTier >= 2) {
      convoyCooldown = Math.max(0, convoyCooldown - safeDt);
      if (convoyCooldown <= 0) {
        if (trySpawnConvoyWall(playerArc, playerState)) {
          convoyCooldown = heatTier >= 4 ? 10.5 : heatTier === 3 ? 12.5 : 14.5;
        } else {
          convoyCooldown = 2.0;
        }
      }
    }

    // Low-Fuel Smart Traffic Guarantee (< 6.0s): always keep 1-2 dodgeable vehicles in 120m-160m ahead with >= 1 clear lane
    if (raceActive && !fuelStallActive) {
      activeCount += ensureLowFuelSmartTraffic(playerArc, playerState, safeDt);
    }

    // Standard Traffic Population scaled by Rush Hour Heat Tier (distant >= 255m horizon fog entry for zero pop-in!)
    spawnCooldown = Math.max(0, spawnCooldown - safeDt);
    const targetActive = Math.min(
      pool.length,
      currentHeatSpec.targetActive + (activeTrafficMode === 'two_way' ? 1 : 0)
    );
    if (activeCount < targetActive && spawnCooldown <= 0) {
      const isInitialFill = activeCount < 9;
      const totalM = totalLength * METERS_PER_WORLD_UNIT;
      const farMinM = isStraightHighway ? 255.0 : Math.min(255.0, totalM * 0.34);
      const farMaxM = isStraightHighway ? 320.0 : Math.min(320.0, totalM * 0.44);
      let spawnedInTick = 0;

      for (let i = 0; i < pool.length && activeCount < targetActive; i++) {
        const slot = pool[i];
        if (slot.active) continue;
        const bandFrac = spawnedInTick / Math.max(1, targetActive - 1);
        const aheadMinM = isInitialFill ? 72.0 + bandFrac * 185.0 : farMinM;
        const aheadMaxM = isInitialFill ? Math.min(295.0, aheadMinM + 36.0) : farMaxM;
        if (trySpawnSlotAhead(slot, playerArc, playerState, aheadMinM, aheadMaxM)) {
          activeCount++;
          spawnedInTick++;
          spawnCooldown = isInitialFill ? 0.0 : 0.08;

          // Organic Truck Blind-Spot Setup: when spawning a same-way box truck, occasionally tuck a smaller car 12m-17m ahead of it
          if (!isInitialFill && slot.isHeavyTruck && slot.dir > 0 && activeCount < targetActive && Math.random() < 0.55) {
            let partnerSlot = null;
            for (let pIdx = 0; pIdx < pool.length; pIdx++) {
              const cand = pool[pIdx];
              if (!cand.active && !cand.isHeavyTruck) {
                partnerSlot = cand;
                break;
              }
            }
            if (partnerSlot) {
              const tuckArc =
                (((slot.arc + (12.5 + Math.random() * 4.5) * WORLD_UNITS_PER_METER) % totalLength) + totalLength) % totalLength;
              if (
                !isArcInSafeZone(tuckArc, playerState) &&
                isLaneClearNearArc(tuckArc, slot.laneIndex, 10.0, slot)
              ) {
                resetSlotSignals(partnerSlot);
                partnerSlot.active = true;
                partnerSlot.arc = tuckArc;
                partnerSlot.laneIndex = slot.laneIndex;
                partnerSlot.targetLaneIndex = slot.laneIndex;
                partnerSlot.dir = 1;
                partnerSlot.baseSpeedWorld = slot.baseSpeedWorld * 1.03;
                partnerSlot.speedWorld = partnerSlot.baseSpeedWorld;
                partnerSlot.nearMissed = false;
                partnerSlot.hitCooldown = 0;
                applyFreshSlotVisuals(partnerSlot);
                snapSlotTransform(partnerSlot);
                activeCount++;
              }
            }
          }

          if (!isInitialFill) break;
        }
      }
    }
  }

  const _hudStateScratch = {
    trafficComboMult: 0,
    trafficComboTimerFrac: 0,
    trafficNearMissSeq: 0,
    trafficLastFuelAddSec: 0,
    trafficLastFuelGainSeq: 0,
    trafficLastFuelGainLabel: null,
    trafficNearMissAnimFrac: 0,
    trafficHeatTier: 1,
    trafficDistanceM: 0,
    trafficScore: 0,
    trafficCredits: 0,
    trafficHornCooldownFrac: 0,
    trafficBestDistanceM: 0,
    trafficFuelSec: FUEL_MAX_SEC,
    trafficFuelMaxSec: FUEL_MAX_SEC,
    trafficFuelFrac: 1,
    trafficFuelRefillFlash: 0,
    trafficFuelStalling: false,
  };

  function getTrafficHudState() {
    _hudStateScratch.trafficComboMult = comboMultiplier;
    _hudStateScratch.trafficComboTimerFrac =
      comboMultiplier >= 1 ? Math.max(0, Math.min(1, comboTimer / COMBO_DURATION_SEC)) : 0;
    _hudStateScratch.trafficNearMissSeq = nearMissSeq;
    _hudStateScratch.trafficLastFuelAddSec = lastFuelAddSec;
    _hudStateScratch.trafficLastFuelGainSeq = fuelGainSeq;
    _hudStateScratch.trafficLastFuelGainLabel = lastFuelGainLabel;
    _hudStateScratch.trafficNearMissAnimFrac = Math.max(0, Math.min(1, nearMissAnimTimer / 1.25));
    _hudStateScratch.trafficHeatTier = heatTier;
    _hudStateScratch.trafficDistanceM = Math.round(trafficDistanceM);
    _hudStateScratch.trafficScore = Math.round(trafficScore);
    _hudStateScratch.trafficCredits = Math.round(trafficCredits);
    _hudStateScratch.trafficHornCooldownFrac = Math.max(0, Math.min(1, hornCooldown / HORN_COOLDOWN_SEC));
    _hudStateScratch.trafficBestDistanceM = Math.round(savedBestDistanceM);
    _hudStateScratch.trafficFuelSec = Number(fuelSec.toFixed(1));
    _hudStateScratch.trafficFuelMaxSec = vehicleMaxFuelSec;
    _hudStateScratch.trafficFuelFrac = Math.max(0, Math.min(1, fuelSec / Math.max(1, vehicleMaxFuelSec)));
    _hudStateScratch.trafficFuelRefillFlash = Math.max(0, Math.min(1, fuelRefillFlashTimer / 0.58));
    _hudStateScratch.trafficFuelStalling = fuelStallActive;
    return _hudStateScratch;
  }

  function fillNearestActiveVehicles(playerPos, outArray, startIndex, maxTotal) {
    if (!isEnabled || !poolInitialized || !playerPos) return startIndex;
    let count = startIndex;
    const maxDistSq = 0.26 * 0.26; // ~76m range around player
    for (let i = 0; i < pool.length && count < maxTotal; i++) {
      const slot = pool[i];
      if (!slot || !slot.active || !slot.inst?.assemblyRoot?.visible) continue;
      const p = slot.inst.assemblyRoot.position;
      const dx = p.x - playerPos.x;
      const dz = p.z - playerPos.z;
      if (dx * dx + dz * dz > maxDistSq) continue;

      const entry = outArray[count];
      if (!entry) break;
      const dirSign = slot.dir >= 0 ? -1 : 1; // Highway same-way travels toward -Z, oncoming toward +Z
      entry.x = p.x;
      entry.y = p.y;
      entry.z = p.z;
      entry.fx = 0;
      entry.fy = 0;
      entry.fz = dirSign;
      entry.rx = -dirSign;
      entry.ry = 0;
      entry.rz = 0;
      entry.groundY = p.y;
      entry.speedMs = Math.abs(slot.speedWorld || 0) * METERS_PER_WORLD_UNIT;
      entry.tailGlow = slot.brakeTapTimer > 0 || slot.brakeCheckTimer > 0 ? 0.95 : 0.35;
      entry.intensity = slot.dir < 0 ? 0.72 : 0.48;
      entry.halfSpacingM = Math.max(0.54, (slot.halfWidthM || 0.95) * 0.68);
      entry.forwardOffsetM = Math.max(1.8, (slot.halfLengthM || 2.1) * 0.96);
      entry.isPlayer = false;
      count++;
    }
    return count;
  }

  return {
    rootGroup,
    rebuildForSpline,
    configureMode,
    setTimeOfDay,
    setBestDistanceM,
    setVehicleFuelSpec,
    setVisible,
    reset,
    update,
    triggerHornFlash,
    getTrafficHudState,
    fillNearestActiveVehicles,
    prewarmPool: ensurePoolLoaded,
    isEnabled: () => isEnabled,
    isCrashActive: () => fatalCrashTriggered,
    getNearMissStreak: () => comboMultiplier,
  };
}
