import * as THREE from 'three';
import { WORLD_UNITS_PER_METER } from './worldScale';

/**
 * Volumetric twin headlight beam cones — adapted from LibreCorsa (`headlight-cones.ts`)
 * for Chase Master (`WORLD_UNITS_PER_METER = 0.003388`).
 *
 * Deep Upgrade Part 2 (Midnight Close-Range Glare Calibration):
 *  - Strictly hidden in bright daytime (Dawn/Morning/Noon/Golden Hour/Sunset in Clear/Overcast).
 *    Only active in Twilight, Midnight, Light Rain, or Heavy Storm.
 *  - Supports per-emitter `maxReachM` so when approaching closely behind a traffic or rival car,
 *    the volumetric beam clips cleanly BEFORE that car's rear bumper — eliminating additive
 *    white glare washout on close-range bumpers & license plates.
 *  - Smooth near-range anti-washout damping & soft grazing-angle edge fade.
 *  - Zero-GC instanced single draw call (`MAX_CONES = 12`).
 */

const WU = WORLD_UNITS_PER_METER;
const MAX_CONES = 12;

const BASE_CONE_LENGTH_M = 20.0;
const BASE_CONE_HALF_WIDTH_M = 2.05;
const BASE_CONE_HALF_HEIGHT_M = 0.96;
const BASE_LAMP_HEIGHT_M = 0.62;
const BEAM_TILT_RAD = 0.044;

export interface HeadlightEmitter {
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  fz: number;
  rx: number;
  ry: number;
  rz: number;
  intensity: number;
  halfSpacingM: number;
  forwardOffsetM: number;
  /** Optional dynamic reach limit in meters (clips cone before an obstacle/traffic bumper ahead). */
  maxReachM?: number;
}

function buildConeGeometry(): THREE.BufferGeometry {
  const segs = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Near ring (at lamp lens)
    positions.push(ca * 0.14 * WU, sa * 0.09 * WU, 0);
    uvs.push(i / segs, 0);
    // Far ring (along local +Z)
    positions.push(
      ca * BASE_CONE_HALF_WIDTH_M * WU,
      sa * BASE_CONE_HALF_HEIGHT_M * WU,
      BASE_CONE_LENGTH_M * WU
    );
    uvs.push(i / segs, 1);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, c, b, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const VERT_SHADER = /* glsl */ `
attribute vec3 aOrigin;
attribute vec3 aForward;
attribute vec3 aRight;
attribute float aStrength;
attribute float aReachNorm;

varying float vAlong;
varying float vEdge;
varying float vStrength;
varying float vCamDist;
varying float vReachNorm;

void main() {
  if (aStrength <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlong = 0.0;
    vEdge = 0.0;
    vStrength = 0.0;
    vCamDist = 100.0;
    vReachNorm = 1.0;
    return;
  }

  vec3 f = normalize(aForward);
  vec3 r = normalize(aRight);
  vec3 u = normalize(cross(f, r));

  // Slight downward beam pitch so shafts kiss the wet/dark asphalt cleanly
  vec3 beamF = normalize(f - u * ${Math.sin(BEAM_TILT_RAD).toFixed(4)});
  vec3 beamU = normalize(cross(beamF, r));

  // Shorten geometry cleanly when a vehicle is close ahead so the cone never penetrates its trunk
  float reachScale = clamp(aReachNorm, 0.10, 1.0);
  vec3 localPos = vec3(
    position.x * mix(0.42, 1.0, reachScale),
    position.y * mix(0.45, 1.0, reachScale),
    position.z * reachScale
  );

  vec3 worldPos = aOrigin + r * localPos.x + beamU * localPos.y + beamF * localPos.z;
  vec3 worldNormal = normalize(r * normal.x + beamU * normal.y + beamF * normal.z);

  vec3 toCam = cameraPosition - worldPos;
  vCamDist = length(toCam);
  vec3 viewDir = toCam / max(vCamDist, 1e-5);

  vAlong = uv.y;
  vEdge = abs(dot(worldNormal, viewDir));
  vStrength = aStrength;
  vReachNorm = reachScale;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const FRAG_SHADER = /* glsl */ `
uniform vec3 uBeamColor;
uniform float uGlobalGain;
uniform float uMinCamDist;
uniform float uMaxCamDist;

varying float vAlong;
varying float vEdge;
varying float vStrength;
varying float vCamDist;
varying float vReachNorm;

void main() {
  if (vStrength <= 0.001 || uGlobalGain <= 0.001) discard;

  // Soft onset right outside the lamp + gentle quadratic tail fade (prevents close-range glare spike)
  float onset = smoothstep(0.03, 0.24, vAlong);
  float tail = pow(max(0.0, 1.0 - vAlong), 2.15);
  // Extra soft tip feather when clipped short by a car directly ahead
  float clipSoft = smoothstep(1.0, 0.72, vAlong);
  float axial = onset * tail * mix(clipSoft, 1.0, smoothstep(0.35, 0.85, vReachNorm));

  // Soft grazing silhouette edge — zero hard geometric triangle or ribbon borders
  float edge = pow(clamp(vEdge, 0.0, 1.0), 1.85);

  // Fade cleanly if camera is right inside the beam or far away
  float nearCam = smoothstep(uMinCamDist, uMinCamDist * 2.8, vCamDist);
  float farCam = 1.0 - smoothstep(uMaxCamDist * 0.55, uMaxCamDist, vCamDist);

  // When beam is compressed closely behind a car ahead, damp luminance so rear bumper stays rich
  float closeDamp = mix(0.32, 1.0, smoothstep(0.14, 0.72, vReachNorm));

  // Calibrated subtle volumetric haze alpha — strictly below bloom washout threshold
  float alpha = axial * edge * nearCam * farCam * vStrength * uGlobalGain * closeDamp * 0.068;
  if (alpha < 0.002) discard;

  vec3 col = mix(uBeamColor, uBeamColor * 0.84, vAlong) * (0.96 - 0.16 * vAlong);
  gl_FragColor = vec4(col, min(alpha, 0.16));
}
`;

export class HeadlightCones {
  public readonly mesh: THREE.InstancedMesh;
  private readonly origins = new Float32Array(MAX_CONES * 3);
  private readonly forwards = new Float32Array(MAX_CONES * 3);
  private readonly rights = new Float32Array(MAX_CONES * 3);
  private readonly strengths = new Float32Array(MAX_CONES);
  private readonly reachNorms = new Float32Array(MAX_CONES);
  private readonly originAttr: THREE.InstancedBufferAttribute;
  private readonly forwardAttr: THREE.InstancedBufferAttribute;
  private readonly rightAttr: THREE.InstancedBufferAttribute;
  private readonly strengthAttr: THREE.InstancedBufferAttribute;
  private readonly reachNormAttr: THREE.InstancedBufferAttribute;
  private readonly mat: THREE.ShaderMaterial;
  private qualityGain = 1.0;

  constructor() {
    const geo = buildConeGeometry();
    this.originAttr = new THREE.InstancedBufferAttribute(this.origins, 3);
    this.forwardAttr = new THREE.InstancedBufferAttribute(this.forwards, 3);
    this.rightAttr = new THREE.InstancedBufferAttribute(this.rights, 3);
    this.strengthAttr = new THREE.InstancedBufferAttribute(this.strengths, 1);
    this.reachNormAttr = new THREE.InstancedBufferAttribute(this.reachNorms, 1);
    this.originAttr.setUsage(THREE.DynamicDrawUsage);
    this.forwardAttr.setUsage(THREE.DynamicDrawUsage);
    this.rightAttr.setUsage(THREE.DynamicDrawUsage);
    this.strengthAttr.setUsage(THREE.DynamicDrawUsage);
    this.reachNormAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('aOrigin', this.originAttr);
    geo.setAttribute('aForward', this.forwardAttr);
    geo.setAttribute('aRight', this.rightAttr);
    geo.setAttribute('aStrength', this.strengthAttr);
    geo.setAttribute('aReachNorm', this.reachNormAttr);

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uBeamColor: { value: new THREE.Color(0xedf4ff) },
        uGlobalGain: { value: 0.0 },
        uMinCamDist: { value: 1.9 * WU },
        uMaxCamDist: { value: 115.0 * WU },
      },
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: true,
    });

    this.mesh = new THREE.InstancedMesh(geo, this.mat, MAX_CONES);
    this.mesh.name = 'LibreCorsaHeadlightCones';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 14;
    this.mesh.visible = false;

    const identity = new THREE.Matrix4();
    for (let i = 0; i < MAX_CONES; i++) {
      this.mesh.setMatrixAt(i, identity);
      this.reachNorms[i] = 1.0;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public setQualityTier(tier: 'low' | 'medium' | 'high' | string): void {
    const norm = String(tier || 'medium').toLowerCase();
    this.qualityGain = norm === 'low' ? 0.0 : norm === 'high' ? 1.0 : 0.78;
  }

  public update(
    emitters: readonly HeadlightEmitter[],
    emitterCount: number,
    headlightLevel: number,
    rainIntensity: number,
    nightFactor: number,
    fogDensity: number,
    visible: boolean
  ): void {
    const isDarkOrRainy = nightFactor >= 0.45 || rainIntensity >= 0.25;
    if (!visible || this.qualityGain <= 0.01 || headlightLevel <= 0.08 || !isDarkOrRainy) {
      this.mesh.visible = false;
      this.mat.uniforms.uGlobalGain.value = 0.0;
      return;
    }

    // Smooth atmospheric scatter: calm in Midnight (never blows out close cars), subtly fuller in rain/mist
    const airScatter =
      nightFactor * 0.62 +
      rainIntensity * 0.56 +
      Math.min(1.0, Math.max(0.0, (fogDensity - 0.18) * 1.45)) * 0.34;
    const globalGain = Math.min(1.05, airScatter * headlightLevel * this.qualityGain);
    if (globalGain <= 0.025 || emitterCount <= 0) {
      this.mesh.visible = false;
      this.mat.uniforms.uGlobalGain.value = 0.0;
      return;
    }

    // Cooler xenon-white in Midnight, subtly warmer golden-white in rain/twilight
    const beamCol = this.mat.uniforms.uBeamColor.value as THREE.Color;
    beamCol.setRGB(
      0.93 + rainIntensity * 0.03,
      0.95 + nightFactor * 0.01,
      1.0 - rainIntensity * 0.08
    );
    this.mat.uniforms.uGlobalGain.value = globalGain;

    let slot = 0;
    const maxCars = Math.min(emitterCount, Math.floor(MAX_CONES / 2));
    for (let i = 0; i < maxCars; i++) {
      const e = emitters[i];
      if (!e || e.intensity <= 0.02) continue;

      const halfSpanWu = e.halfSpacingM * WU;
      const fwdOffWu = e.forwardOffsetM * WU;
      const lampH = BASE_LAMP_HEIGHT_M * WU;
      const reachM =
        typeof e.maxReachM === 'number' && Number.isFinite(e.maxReachM)
          ? Math.max(2.0, Math.min(BASE_CONE_LENGTH_M, e.maxReachM))
          : BASE_CONE_LENGTH_M;
      const reachNorm = reachM / BASE_CONE_LENGTH_M;

      for (let side = -1; side <= 1; side += 2) {
        if (slot >= MAX_CONES) break;
        const j = slot * 3;
        this.origins[j + 0] = e.x + e.fx * fwdOffWu + e.rx * (side * halfSpanWu);
        this.origins[j + 1] = e.y + lampH + e.fy * fwdOffWu;
        this.origins[j + 2] = e.z + e.fz * fwdOffWu + e.rz * (side * halfSpanWu);

        this.forwards[j + 0] = e.fx;
        this.forwards[j + 1] = e.fy;
        this.forwards[j + 2] = e.fz;

        this.rights[j + 0] = e.rx;
        this.rights[j + 1] = e.ry;
        this.rights[j + 2] = e.rz;

        this.strengths[slot] = e.intensity;
        this.reachNorms[slot] = reachNorm;
        slot++;
      }
    }

    for (let s = slot; s < MAX_CONES; s++) {
      this.strengths[s] = 0.0;
      this.reachNorms[s] = 1.0;
    }

    this.mesh.count = slot;
    this.mesh.visible = slot > 0;
    this.originAttr.needsUpdate = true;
    this.forwardAttr.needsUpdate = true;
    this.rightAttr.needsUpdate = true;
    this.strengthAttr.needsUpdate = true;
    this.reachNormAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
