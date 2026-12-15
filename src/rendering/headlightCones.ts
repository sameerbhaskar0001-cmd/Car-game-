import * as THREE from 'three';

/**
 * Volumetric Headlight Cones — adapted from LibreCorsa (`headlight-cones.ts`).
 *
 * Replaces giant blurry road light blobs with crisp, twin forward atmospheric headlight beams
 * on dark and wet/rainy roads. Scaled accurately to Chase Master's `WORLD_UNITS_PER_METER`
 * (`0.003388`) with zero per-frame allocations and Graphics Quality tier budgets.
 */

const WORLD_UNITS_PER_METER = 0.003388;

/** Maximum instanced cars supported (player + nearest traffic/rival cars -> 2 shafts per car). */
const MAX_CARS = 5;
const MAX_INSTANCES = MAX_CARS * 2;

/** Physical dimensions of each headlight shaft in meters (converted to WU on GPU/geometry). */
const SHAFT_MAX_M = 20.0;
const SHAFT_HALF_ANGLE = 0.145; // Crisp narrow automotive low-beam cone (~16.6° full width)
const SHAFT_FLATNESS = 0.34; // Flattened vertically like real dipped-beam headlamps
const SHAFT_PITCH_DOWN = 0.068; // Slight downward aim onto asphalt ahead
const LAMP_HALF_SPACING_M = 0.62;
const LAMP_HEIGHT_M = 0.56;
const LAMP_FORWARD_OFFSET_M = 2.08;
const SHAFT_SIDES = 18;
const SHAFT_RINGS = 10;

export type HeadlightConeQualityTier = 'low' | 'medium' | 'high';

export interface HeadlightConeEmitter {
  /** World-space vehicle center position (in WU) */
  x: number;
  y: number;
  z: number;
  /** World-space unit forward direction */
  fx: number;
  fy: number;
  fz: number;
  /** World-space unit right direction */
  rx: number;
  ry: number;
  rz: number;
  /** Ground height under vehicle (in WU) for clean road-grazing feathering */
  groundY: number;
  /** Relative beam intensity [0..1.4] (1.0 = player, 0.55 = traffic) */
  intensity: number;
  /** Optional custom half-spacing in meters (defaults to 0.62m) */
  halfSpacingM?: number;
  /** Optional custom forward bumper offset in meters (defaults to 2.08m) */
  forwardOffsetM?: number;
}

const VERT_SHADER = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec3 aForward;
  attribute vec3 aRight;
  attribute float aReachM;
  attribute float aIntensity;
  attribute float aGroundY;

  uniform float uWu;

  varying float vAlong;
  varying float vFacing;
  varying float vHeightM;
  varying float vDistWu;
  varying float vIntensity;

  void main() {
    // Geometry local space: z in [0..1] along beam, xy is unit ring scaled by cone angle * z
    float along = position.z;
    float distM = along * aReachM;
    float radiusM = (0.095 + distM * ${SHAFT_HALF_ANGLE.toFixed(4)});
    float rxM = position.x * radiusM;
    float ryM = position.y * radiusM * ${SHAFT_FLATNESS.toFixed(4)};

    vec3 fwd = normalize(aForward);
    vec3 rgt = normalize(aRight);
    vec3 upv = normalize(cross(rgt, fwd));

    // Pitch beam subtly downward toward the asphalt
    vec3 aimedFwd = normalize(fwd - upv * ${SHAFT_PITCH_DOWN.toFixed(4)});
    vec3 aimedUp = normalize(cross(rgt, aimedFwd));

    vec3 worldPos = aOrigin
      + aimedFwd * (distM * uWu)
      + rgt * (rxM * uWu)
      + aimedUp * (ryM * uWu);

    // Outward cone surface normal for clean soft-silhouette edge roll-off
    vec3 localN = normalize(vec3(position.x, position.y / ${SHAFT_FLATNESS.toFixed(4)}, -${SHAFT_HALF_ANGLE.toFixed(4)}));
    vec3 worldN = normalize(rgt * localN.x + aimedUp * localN.y + aimedFwd * localN.z);
    vec3 viewDir = normalize(cameraPosition - worldPos);

    vAlong = along;
    vFacing = abs(dot(worldN, viewDir));
    vHeightM = (worldPos.y - aGroundY) / uWu;
    vDistWu = length(cameraPosition - worldPos);
    vIntensity = aIntensity;

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const FRAG_SHADER = /* glsl */ `
  uniform vec3 uBeamColor;
  uniform float uGlobalGain;
  uniform float uFogDensity;

  varying float vAlong;
  varying float vFacing;
  varying float vHeightM;
  varying float vDistWu;
  varying float vIntensity;

  void main() {
    if (vIntensity <= 0.001 || uGlobalGain <= 0.001) discard;

    // Soft entry right off the headlamp lens (avoids hard lens cut) + smooth inverse-power tail decay
    float entry = smoothstep(0.0, 0.14, vAlong);
    float tail = pow(max(0.0, 1.0 - vAlong), 2.35);

    // Extra-soft cylindrical edge fade so beams look like natural atmospheric shafts (zero sharp triangles)
    float silhouette = pow(clamp(vFacing, 0.0, 1.0), 2.25);

    // Prevent harsh clipping where the bottom of the cone grazes the asphalt
    float groundFeather = smoothstep(0.0, 0.46, vHeightM);

    // Match scene FogExp2 attenuation in world units
    float fogFactor = exp(-pow(vDistWu * uFogDensity, 2.0));

    float alpha = entry * tail * silhouette * groundFeather * fogFactor * vIntensity * uGlobalGain;
    if (alpha < 0.002) discard;

    // Slightly warmer crisp core near the lamp transitioning to cool xenon-white along throw
    vec3 col = mix(uBeamColor * 1.12, uBeamColor * 0.88, vAlong);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

function buildUnitConeGeometry(): THREE.BufferGeometry {
  const ringVerts = SHAFT_SIDES + 1;
  const vertCount = (SHAFT_RINGS + 1) * ringVerts;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  let ptr = 0;
  for (let r = 0; r <= SHAFT_RINGS; r++) {
    const along = r / SHAFT_RINGS;
    for (let s = 0; s <= SHAFT_SIDES; s++) {
      const a = (s / SHAFT_SIDES) * Math.PI * 2;
      positions[ptr++] = Math.cos(a);
      positions[ptr++] = Math.sin(a);
      positions[ptr++] = along;
    }
  }

  for (let r = 0; r < SHAFT_RINGS; r++) {
    for (let s = 0; s < SHAFT_SIDES; s++) {
      const a = r * ringVerts + s;
      const b = a + 1;
      const c = a + ringVerts;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

export class HeadlightCones {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;

  private readonly originAttr: THREE.InstancedBufferAttribute;
  private readonly forwardAttr: THREE.InstancedBufferAttribute;
  private readonly rightAttr: THREE.InstancedBufferAttribute;
  private readonly reachAttr: THREE.InstancedBufferAttribute;
  private readonly intensityAttr: THREE.InstancedBufferAttribute;
  private readonly groundYAttr: THREE.InstancedBufferAttribute;

  private maxActiveCars = 3;

  constructor(worldUnitsPerMeter = WORLD_UNITS_PER_METER) {
    const baseGeo = buildUnitConeGeometry();
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    baseGeo.dispose();

    this.originAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSTANCES * 3), 3);
    this.forwardAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSTANCES * 3), 3);
    this.rightAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSTANCES * 3), 3);
    this.reachAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSTANCES), 1);
    this.intensityAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSTANCES), 1);
    this.groundYAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSTANCES), 1);

    this.originAttr.setUsage(THREE.DynamicDrawUsage);
    this.forwardAttr.setUsage(THREE.DynamicDrawUsage);
    this.rightAttr.setUsage(THREE.DynamicDrawUsage);
    this.reachAttr.setUsage(THREE.DynamicDrawUsage);
    this.intensityAttr.setUsage(THREE.DynamicDrawUsage);
    this.groundYAttr.setUsage(THREE.DynamicDrawUsage);

    instGeo.setAttribute('aOrigin', this.originAttr);
    instGeo.setAttribute('aForward', this.forwardAttr);
    instGeo.setAttribute('aRight', this.rightAttr);
    instGeo.setAttribute('aReachM', this.reachAttr);
    instGeo.setAttribute('aIntensity', this.intensityAttr);
    instGeo.setAttribute('aGroundY', this.groundYAttr);
    instGeo.instanceCount = 0;

    this.geometry = instGeo;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      uniforms: {
        uWu: { value: worldUnitsPerMeter },
        uBeamColor: { value: new THREE.Color(0xf6f9ff) },
        uGlobalGain: { value: 0.0 },
        uFogDensity: { value: 0.28 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });

    this.mesh = new THREE.Mesh(instGeo, this.material);
    this.mesh.name = 'HeadlightConesInstanced';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  setQualityTier(tier: HeadlightConeQualityTier): void {
    if (tier === 'low') this.maxActiveCars = 1;
    else if (tier === 'medium') this.maxActiveCars = 3;
    else this.maxActiveCars = MAX_CARS;
  }

  /**
   * Updates all twin headlight beams in place (zero per-frame allocations).
   * Automatically scales beam visibility by darkness, rain/mist scatter, and Graphics Quality.
   */
  update(
    emitters: readonly HeadlightConeEmitter[],
    activeCount: number,
    headlightLevel: number,
    rainIntensity: number,
    nightFactor: number,
    fogDensity: number,
    visible: boolean
  ): void {
    // Strictly hide/disable volumetric headlight cones during bright daytime presets
    // (Dawn, Morning, Noon, Golden Hour, Sunset in Clear or Overcast weather).
    // Only render subtle atmospheric cones in Twilight, Midnight, Light Rain, or Heavy Storm.
    const isDarkOrRain = nightFactor >= 0.55 || rainIntensity >= 0.20;
    if (!visible || !isDarkOrRain || activeCount <= 0 || headlightLevel <= 0.08) {
      this.mesh.visible = false;
      this.geometry.instanceCount = 0;
      return;
    }

    // Soft, restrained volumetric scatter: stronger in Midnight darkness & Heavy Storm mist, never harsh white triangles
    const darkFactor = THREE.MathUtils.clamp(nightFactor * 0.85 + rainIntensity * 0.55, 0.08, 1.0);
    const globalGain = headlightLevel * (0.045 + darkFactor * 0.115);
    const reachM = SHAFT_MAX_M * (0.76 + nightFactor * 0.24 - rainIntensity * 0.10);

    this.material.uniforms.uGlobalGain.value = globalGain;
    this.material.uniforms.uFogDensity.value = Math.max(0.02, fogDensity);

    // Subtle cool-white xenon tint in rain, warm-white halogen-LED blend at night
    const beamCol = this.material.uniforms.uBeamColor.value as THREE.Color;
    beamCol.setRGB(
      1.0 - rainIntensity * 0.05,
      0.97 - rainIntensity * 0.01,
      0.92 + rainIntensity * 0.08
    );

    const wu = this.material.uniforms.uWu.value as number;
    const carsToDraw = Math.min(activeCount, this.maxActiveCars, MAX_CARS);
    const origArr = this.originAttr.array as Float32Array;
    const fwdArr = this.forwardAttr.array as Float32Array;
    const rgtArr = this.rightAttr.array as Float32Array;
    const reachArr = this.reachAttr.array as Float32Array;
    const intArr = this.intensityAttr.array as Float32Array;
    const gndArr = this.groundYAttr.array as Float32Array;

    let inst = 0;
    for (let i = 0; i < carsToDraw; i++) {
      const e = emitters[i];
      if (!e || e.intensity <= 0.01) continue;

      const halfSpanWu = (e.halfSpacingM ?? LAMP_HALF_SPACING_M) * wu;
      const fwdOffWu = (e.forwardOffsetM ?? LAMP_FORWARD_OFFSET_M) * wu;
      const lampHeightWu = LAMP_HEIGHT_M * wu;
      const carReachM = e.intensity >= 0.85 ? reachM : reachM * 0.72;

      for (let side = -1; side <= 1; side += 2) {
        const i3 = inst * 3;
        origArr[i3 + 0] = e.x + e.fx * fwdOffWu + e.rx * (side * halfSpanWu);
        origArr[i3 + 1] = e.groundY + lampHeightWu;
        origArr[i3 + 2] = e.z + e.fz * fwdOffWu + e.rz * (side * halfSpanWu);

        // Slight inward toe convergence (~2.5°) so twin beams frame the lane crisply without overlapping at the bumper
        const toe = -side * 0.028;
        fwdArr[i3 + 0] = e.fx + e.rx * toe;
        fwdArr[i3 + 1] = e.fy;
        fwdArr[i3 + 2] = e.fz + e.rz * toe;

        rgtArr[i3 + 0] = e.rx;
        rgtArr[i3 + 1] = e.ry;
        rgtArr[i3 + 2] = e.rz;

        reachArr[inst] = carReachM;
        intArr[inst] = e.intensity;
        gndArr[inst] = e.groundY;
        inst++;
      }
    }

    if (inst === 0) {
      this.mesh.visible = false;
      this.geometry.instanceCount = 0;
      return;
    }

    this.originAttr.needsUpdate = true;
    this.forwardAttr.needsUpdate = true;
    this.rightAttr.needsUpdate = true;
    this.reachAttr.needsUpdate = true;
    this.intensityAttr.needsUpdate = true;
    this.groundYAttr.needsUpdate = true;

    this.geometry.instanceCount = inst;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
