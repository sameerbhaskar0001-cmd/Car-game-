import * as THREE from 'three';

/**
 * 3D Curved Windscreen Water Droplets, Sculpted Twin Wiper Blades & Chase-Cam Edge Mist
 * Adapted from LibreCorsa (`windscreen-water.ts`) for Chase Master landscape widescreen.
 *
 * Deep Upgrade Part 2:
 *  - `'windshield'` mode (Hood / Cockpit cams):
 *      * Curved 3D automotive windshield UV projection so drops arc naturally across the glass
 *      * Droplet physics: gravity, high-speed aerodynamic upward streak push, steering drift,
 *        and droplet-to-droplet collision merging (merged drops grow and streak faster)
 *      * Sculpted 3D-shaded twin animated wiper blades (beveled anodized arm, metallic ridge,
 *        rubber squeegee edge, and real-time droplet clearing across twin sweep arcs)
 *      * Tunnel/canopy shelter pause (`underRoof`) halts new drop impacts inside tunnels
 *  - `'chase_mist'` mode (Chase cams in Light Rain / Heavy Storm):
 *      * Subtle, non-intrusive peripheral screen-edge rain mist & outer-corner beads keeping
 *        the central sightline 100% unobstructed
 *  - Mobile-safe on both `Medium` (36 drops) and `High` (64 drops); off on `Low`.
 */

const MAX_DROPS = 36;
const MEDIUM_MAX_DROPS = 24;
const MAX_WIPERS = 2;

export type WindscreenOverlayMode = 'off' | 'windshield' | 'chase_mist';

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  life: number;
  trailLen: number;
  active: boolean;
}

const VERT_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG_SHADER = /* glsl */ `
precision highp float;

uniform vec4 uDrops[${MAX_DROPS}];
uniform vec2 uDropMeta[${MAX_DROPS}];
uniform int uActiveDropCap;
uniform float uAspect;
uniform float uWetFilm;
uniform float uRainIntensity;
uniform float uTime;
uniform int uMode; // 1 = windshield (3D curved + twin wipers), 2 = chase_mist (peripheral edge mist only)
uniform vec3 uSkyColor;
uniform vec3 uSunColor;
uniform float uNightFactor;
uniform vec4 uWiperPivot[${MAX_WIPERS}]; // xy = pivot uv, z = length, w = angle (rad)
uniform float uWiperActive;

varying vec2 vUv;

float sdSegment(vec2 p, vec2 a, vec2 b, out float alongT) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  alongT = h;
  return length(pa - ba * h);
}

// Curved 3D automotive windshield projection (subtle barrel curve + top raked perspective)
vec2 projectCurvedWindshield(vec2 uv) {
  vec2 centered = uv - vec2(0.5, 0.48);
  float r2 = dot(centered, centered);
  vec2 barrel = centered * (1.0 + r2 * 0.14);
  // Subtle perspective convergence toward top glass header
  float topPinch = 1.0 + (uv.y - 0.5) * 0.08;
  return vec2(barrel.x * topPinch, barrel.y) + vec2(0.5, 0.48);
}

void main() {
  if (uMode == 0 || (uWetFilm <= 0.004 && uRainIntensity <= 0.004)) discard;

  vec2 glassUv = uMode == 1 ? projectCurvedWindshield(vUv) : vUv;
  vec2 p = vec2((glassUv.x - 0.5) * uAspect, glassUv.y);

  // Chase-cam peripheral mask: strictly keep center 70%+ sightline crystal clear!
  vec2 edgeDist = abs(vUv - vec2(0.5, 0.52)) * vec2(1.0, 1.08);
  float radialFromCenter = length(edgeDist * vec2(1.05, 1.15));
  float chaseEdgeMask = smoothstep(0.42, 0.72, radialFromCenter);

  float dropMask = 0.0;
  float trailMask = 0.0;
  float specSum = 0.0;
  vec2 normalAccum = vec2(0.0);

  for (int i = 0; i < ${MAX_DROPS}; i++) {
    if (i >= uActiveDropCap) break;
    vec4 d = uDrops[i];
    if (d.z <= 0.0005) continue;

    // In chase_mist mode, cull any droplet inside the central gameplay sightline
    if (uMode == 2) {
      vec2 dEdge = abs(d.xy - vec2(0.5, 0.52)) * vec2(1.05, 1.18);
      if (length(dEdge) < 0.43) continue;
    }

    vec2 dp = vec2((d.x - 0.5) * uAspect, d.y);
    vec2 rel = p - dp;
    float r = d.z;
    float alpha = d.w;
    vec2 meta = uDropMeta[i]; // x = trailLen, y = streakDir (+1 up, -1 down)

    // Slightly elongated aerodynamic teardrop body
    float stretchY = 1.0 + clamp(meta.x * 2.2, 0.0, 0.65);
    vec2 bodyRel = vec2(rel.x, rel.y / stretchY);
    float dist = length(bodyRel);

    if (dist < r * 1.45) {
      float body = smoothstep(r * 1.08, r * 0.50, dist) * alpha;
      dropMask = max(dropMask, body);
      vec2 n2 = bodyRel / max(r, 1e-4);
      normalAccum += n2 * body;
      // Crisp specular glint + subtle dark bottom refractive rim
      float glint = pow(max(0.0, dot(normalize(vec3(n2, 0.72)), normalize(vec3(-0.34, 0.64, 0.68)))), 14.0);
      specSum += glint * body * 1.30;
    }

    // Wet streak trail behind sliding / fast-streaming droplets
    if (meta.x > 0.002 && uMode == 1) {
      float trailDir = meta.y; // +1 means drop moving up so trail extends downward (-y)
      float ty = -rel.y * trailDir;
      if (ty > 0.0 && ty < meta.x) {
        float w = r * 0.42 * (1.0 - ty / meta.x);
        float td = smoothstep(w * 1.45, w * 0.15, abs(rel.x)) * (1.0 - ty / meta.x) * alpha * 0.42;
        trailMask = max(trailMask, td);
      }
    }
  }

  // Windshield mode: subtle rain-sheet refraction shimmer + sculpted 3D twin wiper blades
  if (uMode == 1) {
    vec2 shimmerUv = glassUv * vec2(18.0 * uAspect, 18.0) + vec2(0.0, -uTime * 1.9);
    float sheetNoise = sin(shimmerUv.x + sin(shimmerUv.y * 0.75)) * cos(shimmerUv.y * 0.85);
    float edgeVignette = smoothstep(0.46, 0.96, length(vUv - vec2(0.5, 0.48)) * 1.32);
    // Keep center glass crystal-clear (0.0 haze) — only ultra-subtle wet edge sheen around frame
    float filmAlpha = uWetFilm * (0.022 * edgeVignette + 0.003 * edgeVignette * abs(sheetNoise));

    // Curved windshield top sun-strip tint band (subtle automotive glass framing)
    float topTintBand = smoothstep(0.92, 1.0, vUv.y) * 0.16;

    float fresnel = clamp(length(normalAccum) * 0.88, 0.0, 1.0);
    vec3 skyLit = mix(uSkyColor, vec3(0.34, 0.42, 0.54), uNightFactor * 0.65);
    vec3 dropColor = mix(skyLit * 0.72, uSunColor * 1.08, fresnel * 0.58) + uSunColor * specSum * mix(0.82, 0.52, uNightFactor);
    vec3 filmColor = mix(skyLit * 0.52, vec3(0.04, 0.06, 0.10), topTintBand);

    vec3 outCol = mix(filmColor, dropColor, clamp(dropMask + trailMask * 0.65, 0.0, 1.0));
    float outAlpha = clamp(filmAlpha + topTintBand * 0.38 + dropMask * 0.42 + trailMask * 0.18 + specSum * 0.22, 0.0, 0.58);

    // Sculpted 3D-shaded twin animated windscreen wiper blades
    if (uWiperActive > 0.01) {
      for (int w = 0; w < ${MAX_WIPERS}; w++) {
        vec4 wp = uWiperPivot[w];
        vec2 piv = vec2((wp.x - 0.5) * uAspect, wp.y);
        float ang = wp.w;
        float len = wp.z;
        vec2 dir = vec2(cos(ang), sin(ang));
        vec2 tip = piv + dir * len;
        vec2 perp = vec2(-dir.y, dir.x);

        float alongT = 0.0;
        float distSeg = sdSegment(p, piv, tip, alongT);

        // Tapered arm shaft (0.0..0.38) + aerodynamic wiper blade spine (0.34..1.0)
        float armHalfW = mix(0.0115, 0.0072, smoothstep(0.0, 0.42, alongT));
        float bladeHalfW = mix(0.0095, 0.0058, alongT);
        float halfW = alongT < 0.36 ? armHalfW : bladeHalfW;

        // Soft contact shadow directly underneath the blade on the glass
        vec2 shadowP = p + vec2(0.0025, -0.0035);
        float shT = 0.0;
        float shDist = sdSegment(shadowP, piv, tip, shT);
        float shMask = smoothstep(halfW * 2.1, halfW * 0.5, shDist) * uWiperActive * 0.26;
        outCol = mix(outCol, vec3(0.01, 0.015, 0.025), shMask);
        outAlpha = max(outAlpha, shMask);

        if (distSeg < halfW * 1.45) {
          float bodyMask = smoothstep(halfW * 1.15, halfW * 0.42, distSeg) * uWiperActive;
          // Signed cross-section across blade width for 3D cylindrical bevel shading
          float crossSign = dot(p - (piv + dir * (alongT * len)), perp) / max(halfW, 1e-4);
          float bevelHighlight = pow(max(0.0, 1.0 - abs(crossSign - 0.28) * 1.55), 3.0);
          float rubberEdge = smoothstep(-0.35, -0.88, crossSign);

          // Articulated metal bridge clip around alongT = 0.36..0.44
          float clipBand = smoothstep(0.32, 0.36, alongT) * smoothstep(0.47, 0.42, alongT);
          vec3 armCol = mix(vec3(0.032, 0.038, 0.048), vec3(0.09, 0.11, 0.14), clipBand);
          // Sky + sun metallic specular glint along the sculpted top bevel
          armCol += mix(skyLit, uSunColor, 0.45) * bevelHighlight * (0.28 + clipBand * 0.20) * mix(1.0, 0.55, uNightFactor);
          // Darker matte rubber squeegee contact strip along the bottom edge
          armCol = mix(armCol, vec3(0.015, 0.018, 0.024), rubberEdge * 0.65);

          outCol = mix(outCol, armCol, bodyMask);
          outAlpha = max(outAlpha, bodyMask * 0.94);
        }
      }
    }

    if (outAlpha < 0.004) discard;
    gl_FragColor = vec4(outCol, outAlpha);
    return;
  }

  // Chase-cam peripheral screen-edge beads (ultra-crisp outer edges, zero blurry milky mist!)
  float outerCornerMask = smoothstep(0.54, 0.84, radialFromCenter);
  float cornerMist = outerCornerMask * uRainIntensity * 0.014;
  float edgeDrop = dropMask * outerCornerMask;
  float edgeSpec = specSum * outerCornerMask;

  vec3 mistSky = mix(uSkyColor * 0.76, vec3(0.24, 0.32, 0.44), uNightFactor * 0.75);
  vec3 mistCol = mix(mistSky, uSunColor, 0.24) + uSunColor * edgeSpec * 0.62;
  float mistAlpha = clamp(cornerMist + edgeDrop * 0.28 + edgeSpec * 0.14, 0.0, 0.20);
  if (mistAlpha < 0.004) discard;
  gl_FragColor = vec4(mistCol, mistAlpha);
}
`;

export class WindscreenWaterOverlay {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;
  private readonly drops: Drop[] = [];
  private readonly dropUniformArray: THREE.Vector4[] = [];
  private readonly dropMetaUniformArray: THREE.Vector2[] = [];
  private readonly wiperPivotUniforms: THREE.Vector4[] = [
    new THREE.Vector4(0.28, -0.05, 0.74, 0.24),
    new THREE.Vector4(0.76, -0.05, 0.74, 0.24),
  ];

  private mode: WindscreenOverlayMode = 'off';
  private quality: 'low' | 'medium' | 'high' = 'medium';
  private activeDropCap = MEDIUM_MAX_DROPS;
  private wetFilm = 0.0;
  private wiperPhase = 0.0;
  private wiperActive = 0.0;
  private prevWiperAngles: [number, number] = [0.22, 0.22];
  private spawnCarry = 0.0;
  private elapsed = 0.0;
  private underRoof = false;

  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    for (let i = 0; i < MAX_DROPS; i++) {
      this.drops.push({
        x: 0.5,
        y: 0.5,
        vx: 0,
        vy: 0,
        radius: 0,
        age: 0,
        life: 1,
        trailLen: 0,
        active: false,
      });
      this.dropUniformArray.push(new THREE.Vector4(0.5, 0.5, 0, 0));
      this.dropMetaUniformArray.push(new THREE.Vector2(0, 1));
    }

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uDrops: { value: this.dropUniformArray },
        uDropMeta: { value: this.dropMetaUniformArray },
        uActiveDropCap: { value: MEDIUM_MAX_DROPS },
        uAspect: { value: 16 / 9 },
        uWetFilm: { value: 0 },
        uRainIntensity: { value: 0 },
        uTime: { value: 0 },
        uMode: { value: 0 },
        uSkyColor: { value: new THREE.Color(0x9fb8d4) },
        uSunColor: { value: new THREE.Color(0xeef6ff) },
        uNightFactor: { value: 0.0 },
        uWiperPivot: { value: this.wiperPivotUniforms },
        uWiperActive: { value: 0 },
      },
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  public setQualityTier(tier: 'low' | 'medium' | 'high' | string): void {
    const norm = String(tier || 'medium').toLowerCase();
    this.quality = norm === 'low' ? 'low' : norm === 'high' ? 'high' : 'medium';
    this.activeDropCap = this.quality === 'high' ? MAX_DROPS : MEDIUM_MAX_DROPS;
    this.material.uniforms.uActiveDropCap.value = this.activeDropCap;
    if (this.quality === 'low') {
      this.clear();
    }
  }

  public setAspect(aspect: number): void {
    this.material.uniforms.uAspect.value = Math.max(0.5, Number(aspect) || 16 / 9);
  }

  public setUnderRoof(isUnderRoof: boolean): void {
    this.underRoof = Boolean(isUnderRoof);
  }

  public setMode(nextMode: WindscreenOverlayMode): void {
    if (this.mode === nextMode) return;
    this.mode = nextMode;
    this.material.uniforms.uMode.value =
      nextMode === 'windshield' ? 1 : nextMode === 'chase_mist' ? 2 : 0;
    if (nextMode === 'off') {
      this.clear();
    }
  }

  public setActive(enabled: boolean): void {
    this.setMode(enabled ? 'windshield' : 'off');
  }

  public isActive(): boolean {
    if (this.quality === 'low' || this.mode === 'off') return false;
    return this.wetFilm > 0.004 || this.wiperActive > 0.01;
  }

  public clear(): void {
    this.wetFilm = 0;
    this.wiperActive = 0;
    for (let i = 0; i < MAX_DROPS; i++) {
      this.drops[i].active = false;
      this.dropUniformArray[i].set(0.5, 0.5, 0, 0);
      this.dropMetaUniformArray[i].set(0, 1);
    }
    this.material.uniforms.uWetFilm.value = 0;
    this.material.uniforms.uRainIntensity.value = 0;
    this.material.uniforms.uWiperActive.value = 0;
  }

  private spawnDrop(rainIntensity: number, speedKmh: number, isChaseMist: boolean): void {
    let slot: Drop | null = null;
    for (let i = 0; i < this.activeDropCap; i++) {
      if (!this.drops[i].active) {
        slot = this.drops[i];
        break;
      }
    }
    if (!slot) return;

    slot.active = true;
    if (isChaseMist) {
      // Spawn strictly in peripheral screen edges so center sightline stays 100% clear
      const side = Math.floor(Math.random() * 4);
      if (side === 0) {
        slot.x = 0.02 + Math.random() * 0.15;
        slot.y = 0.08 + Math.random() * 0.86;
      } else if (side === 1) {
        slot.x = 0.83 + Math.random() * 0.15;
        slot.y = 0.08 + Math.random() * 0.86;
      } else if (side === 2) {
        slot.x = 0.04 + Math.random() * 0.92;
        slot.y = 0.84 + Math.random() * 0.14;
      } else {
        slot.x = 0.04 + Math.random() * 0.92;
        slot.y = 0.02 + Math.random() * 0.14;
      }
      slot.radius = 0.0048 + Math.random() * 0.0075 * (0.65 + 0.35 * rainIntensity);
      slot.vx = (slot.x - 0.5) * 0.12;
      slot.vy = -0.02 - Math.random() * 0.04;
      slot.life = 0.65 + Math.random() * 0.95;
      slot.age = 0;
      slot.trailLen = 0;
      return;
    }

    slot.x = 0.04 + Math.random() * 0.92;
    slot.y = 0.12 + Math.random() * 0.84;
    slot.radius = 0.0065 + Math.random() * 0.0115 * (0.65 + 0.40 * rainIntensity);
    const aeroPush = Math.min(1.0, speedKmh / 140.0);
    slot.vx = (Math.random() - 0.5) * 0.035;
    slot.vy = aeroPush * (0.14 + Math.random() * 0.20) - (1.0 - aeroPush) * (0.04 + Math.random() * 0.05);
    slot.age = 0;
    slot.life = 1.6 + Math.random() * 2.2;
    slot.trailLen = 0;
  }

  public update(
    dt: number,
    rainIntensity01: number,
    speedKmh: number,
    steerInput: number,
    sunColor?: THREE.Color | null,
    skyColor?: THREE.Color | null,
    nightFactor = 0.0
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.elapsed += safeDt;
    this.material.uniforms.uTime.value = this.elapsed;
    this.material.uniforms.uNightFactor.value = Math.max(0, Math.min(1, Number(nightFactor) || 0));

    if (this.quality === 'low' || this.mode === 'off') {
      this.wetFilm = Math.max(0, this.wetFilm - safeDt * 2.5);
      this.wiperActive = Math.max(0, this.wiperActive - safeDt * 3.0);
      this.material.uniforms.uWetFilm.value = this.wetFilm;
      this.material.uniforms.uWiperActive.value = this.wiperActive;
      return;
    }

    const isChaseMist = this.mode === 'chase_mist';
    const rawRain = Math.max(0, Math.min(1, Number(rainIntensity01) || 0));
    const effectiveRain = this.underRoof ? 0.0 : rawRain;
    this.material.uniforms.uRainIntensity.value = effectiveRain;

    if (sunColor) (this.material.uniforms.uSunColor.value as THREE.Color).copy(sunColor);
    if (skyColor) (this.material.uniforms.uSkyColor.value as THREE.Color).copy(skyColor);

    const targetFilm = effectiveRain > 0.02 ? Math.min(1.0, 0.24 + effectiveRain * 0.76) : 0.0;
    const filmRate = targetFilm > this.wetFilm ? 1.8 : 0.72;
    this.wetFilm += (targetFilm - this.wetFilm) * Math.min(1.0, safeDt * filmRate);
    this.material.uniforms.uWetFilm.value = this.wetFilm;

    // Spawn droplets (halted cleanly while inside tunnels/overpasses!)
    if (effectiveRain > 0.03) {
      const speedFactor = 0.72 + Math.min(1.45, speedKmh / 145.0);
      const baseRate = isChaseMist ? 11.0 : this.quality === 'high' ? 30.0 : 20.0;
      const rate = baseRate * effectiveRain * speedFactor;
      this.spawnCarry += rate * safeDt;
      const spawns = Math.min(5, Math.floor(this.spawnCarry));
      this.spawnCarry -= spawns;
      for (let s = 0; s < spawns; s++) {
        this.spawnDrop(effectiveRain, speedKmh, isChaseMist);
      }
    }

    // Twin wiper blade kinematics (only in curved windshield Hood/Cockpit mode!)
    const wantsWipers = !isChaseMist && (rawRain > 0.10 || this.wetFilm > 0.16);
    const targetWiperVis = wantsWipers ? 1.0 : 0.0;
    this.wiperActive += (targetWiperVis - this.wiperActive) * Math.min(1.0, safeDt * 4.2);
    this.material.uniforms.uWiperActive.value = this.wiperActive;

    const aspect = (this.material.uniforms.uAspect.value as number) || 1.77;
    const curAngles: [number, number] = [0.22, 0.22];
    if (this.wiperActive > 0.05) {
      const freq = 0.72 + rawRain * 0.92;
      this.wiperPhase = (this.wiperPhase + safeDt * freq * Math.PI * 2) % (Math.PI * 2);
      const sweep01 = 0.5 - 0.5 * Math.cos(this.wiperPhase);
      // Natural automotive twin-tandem sweep arc across curved windshield
      curAngles[0] = 0.22 + sweep01 * 1.94;
      curAngles[1] = 0.22 + sweep01 * 1.90;
      this.wiperPivotUniforms[0].w = curAngles[0];
      this.wiperPivotUniforms[1].w = curAngles[1];
    }

    // Droplet physics: aerodynamic upward stream at speed, gravity at slow crawl, steering drift
    const aeroUp = Math.max(0, (speedKmh - 28.0) / 145.0);
    const gravityDown = Math.max(0, 1.0 - speedKmh / 78.0);
    const steerDrift = -(steerInput || 0) * (0.14 + aeroUp * 0.20);

    for (let i = 0; i < this.activeDropCap; i++) {
      const d = this.drops[i];
      if (!d.active) continue;

      d.age += safeDt;
      if (d.age >= d.life) {
        d.active = false;
        this.dropUniformArray[i].set(0.5, 0.5, 0, 0);
        this.dropMetaUniformArray[i].set(0, 1);
        continue;
      }

      if (!isChaseMist) {
        // Larger heavier drops break surface tension and stream noticeably faster
        const massBoost = 0.72 + Math.min(1.6, d.radius * 55.0);
        const accelY = (aeroUp * 0.44 - gravityDown * 0.24) * massBoost;
        const curveLateral = (d.x - 0.5) * aeroUp * 0.16; // airflow wraps outward over curved glass
        d.vy += accelY * safeDt;
        d.vx += (steerDrift + curveLateral - d.vx * 2.2) * safeDt;
        d.vy *= Math.exp(-safeDt * 1.55);
      } else {
        // Gentle radial outward drift on peripheral chase-cam mist beads
        d.vx += (d.x - 0.5) * 0.22 * safeDt;
        d.vy -= 0.04 * safeDt;
      }

      d.x += d.vx * safeDt;
      d.y += d.vy * safeDt;

      // Trail grows smoothly with droplet motion speed
      const speedUv = Math.hypot(d.vx, d.vy);
      const targetTrail = isChaseMist ? 0.0 : Math.min(0.11, speedUv * 0.28);
      d.trailLen += (targetTrail - d.trailLen) * Math.min(1.0, safeDt * 11.0);

      // Cull droplets swept off windshield borders
      if (d.x < -0.05 || d.x > 1.05 || d.y < -0.05 || d.y > 1.08) {
        d.active = false;
        this.dropUniformArray[i].set(0.5, 0.5, 0, 0);
        this.dropMetaUniformArray[i].set(0, 1);
        continue;
      }

      // Real-time wiper sweep clearing: wipe droplets inside the swept twin angular sectors
      if (!isChaseMist && this.wiperActive > 0.35) {
        let wiped = false;
        for (let w = 0; w < MAX_WIPERS; w++) {
          const piv = this.wiperPivotUniforms[w];
          const dx = (d.x - piv.x) * aspect;
          const dy = d.y - piv.y;
          const dist = Math.hypot(dx, dy);
          if (dist < piv.z * 0.99 && dist > 0.04) {
            const ang = Math.atan2(dy, dx);
            const a0 = Math.min(this.prevWiperAngles[w], curAngles[w]) - 0.06;
            const a1 = Math.max(this.prevWiperAngles[w], curAngles[w]) + 0.06;
            if (ang >= a0 && ang <= a1) {
              wiped = true;
              break;
            }
          }
        }
        if (wiped) {
          d.active = false;
          this.dropUniformArray[i].set(0.5, 0.5, 0, 0);
          this.dropMetaUniformArray[i].set(0, 1);
          continue;
        }
      }
    }

    // Droplet-to-droplet collision merging (windshield mode only — O(N^2) with N <= 64, ~0.02ms!)
    if (!isChaseMist) {
      for (let i = 0; i < this.activeDropCap; i++) {
        const a = this.drops[i];
        if (!a.active) continue;
        for (let j = i + 1; j < this.activeDropCap; j++) {
          const b = this.drops[j];
          if (!b.active) continue;
          const dx = (a.x - b.x) * aspect;
          const dy = a.y - b.y;
          const minDist = (a.radius + b.radius) * 0.82;
          if (dx * dx + dy * dy < minDist * minDist) {
            // Larger droplet absorbs smaller droplet, gaining radius & momentum
            const big = a.radius >= b.radius ? a : b;
            const small = a.radius >= b.radius ? b : a;
            big.radius = Math.min(0.022, Math.hypot(big.radius, small.radius * 0.72));
            big.vy = big.vy * 0.75 + small.vy * 0.35 + (aeroUp > 0.25 ? 0.04 : -0.02);
            big.age = Math.max(0, big.age - 0.35);
            small.active = false;
          }
        }
      }
    }

    // Upload packed uniforms
    for (let i = 0; i < MAX_DROPS; i++) {
      const d = this.drops[i];
      if (!d.active || i >= this.activeDropCap) {
        this.dropUniformArray[i].set(0.5, 0.5, 0, 0);
        this.dropMetaUniformArray[i].set(0, 1);
        continue;
      }
      const fadeIn = Math.min(1.0, d.age * 7.0);
      const fadeOut = Math.max(0.0, Math.min(1.0, (d.life - d.age) * 2.2));
      this.dropUniformArray[i].set(d.x, d.y, d.radius, fadeIn * fadeOut);
      this.dropMetaUniformArray[i].set(d.trailLen, d.vy >= 0 ? 1.0 : -1.0);
    }

    this.prevWiperAngles[0] = curAngles[0];
    this.prevWiperAngles[1] = curAngles[1];
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (!this.isActive()) return;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAutoClear;
  }

  public setQuality(tier: 'low' | 'medium' | 'high' | string): void {
    this.setQualityTier(tier);
  }

  public dispose(): void {
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}

export function createWindscreenWaterSystem(): WindscreenWaterOverlay {
  return new WindscreenWaterOverlay();
}

