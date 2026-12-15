import * as THREE from 'three';

/**
 * Windscreen Raindrop Physics, Refraction Meniscus & Animated Wiper System
 * Directly adapted from LibreCorsa (`windscreen-water.ts`) for Chase Master's
 * Hood/Cockpit camera (`cameraMode === 2`) during Light Rain & Heavy Storm on High quality.
 *
 * Implements LibreCorsa's core architecture without requiring any heavy EffectComposer:
 *  - `DropletField`: pre-allocated 96-droplet CPU pool with surface pinning, aerodynamic
 *    wind push up & outward at highway speed, shedding trail beads, droplet merging, and drying.
 *  - `WetnessGrid`: 24x16 low-res wetness/film map fed by rain and swept clean by the wiper arm.
 *  - `WiperSpec` & `wiperBladeDeg`: realistic twin-sweep wiper arm kinematics with smooth
 *    ease-in/out reversals, park detent, physical blade silhouette, and trailing thin-film streak.
 *  - Self-contained zero-GC GPU overlay pass: copies the rendered frame into a pre-allocated
 *    `FramebufferTexture` (only when active in Hood cam + Rain + High quality) and renders
 *    refracted lens droplets, Fresnel meniscus specular catchlights, and the swept wiper arm!
 */

export type WindscreenQualityTier = 'low' | 'medium' | 'high';

export interface WiperSpec {
  pivotX: number;       // screen UV X of wiper pivot
  pivotY: number;       // screen UV Y of wiper pivot (below bottom edge)
  length: number;       // blade outer radius in screen-height units
  inner: number;        // blade inner start radius
  parkDeg: number;      // parked angle in degrees (measured from +X right)
  sweepDeg: number;     // full swept angle in degrees
}

// Twin synchronized automotive windscreen wipers (left driver blade + right passenger blade)
export const WIPER_SPECS: readonly WiperSpec[] = [
  { pivotX: 0.28, pivotY: -0.18, length: 0.86, inner: 0.20, parkDeg: 18, sweepDeg: 118 },
  { pivotX: 0.78, pivotY: -0.18, length: 0.80, inner: 0.20, parkDeg: 20, sweepDeg: 112 },
];

const MAX_DROPS = 96;
const GRID_W = 24;
const GRID_H = 16;

interface Drop {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  pinned: boolean;
  trailTimer: number;
}

/**
 * Computes wiper arm angle in degrees along a smooth S-curve sweep cycle `phase in [0, 1)`.
 */
export function wiperBladeDeg(spec: WiperSpec, phase01: number): number {
  const p = ((phase01 % 1) + 1) % 1;
  // 0..0.44 upstroke, 0.44..0.50 apex dwell, 0.50..0.94 downstroke, 0.94..1.00 park dwell
  let s = 0;
  if (p < 0.44) {
    const t = p / 0.44;
    s = t * t * (3 - 2 * t);
  } else if (p < 0.50) {
    s = 1;
  } else if (p < 0.94) {
    const t = (p - 0.50) / 0.44;
    s = 1 - t * t * (3 - 2 * t);
  } else {
    s = 0;
  }
  return spec.parkDeg + (spec.sweepDeg - spec.parkDeg) * s;
}

function segmentSweepHit(
  px: number,
  py: number,
  aspect: number,
  spec: WiperSpec,
  angleDegA: number,
  angleDegB: number
): boolean {
  const dx = (px - spec.pivotX) * aspect;
  const dy = py - spec.pivotY;
  const dist = Math.hypot(dx, dy);
  if (dist < spec.inner || dist > spec.length) return false;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const lo = Math.min(angleDegA, angleDegB) - 2.2;
  const hi = Math.max(angleDegA, angleDegB) + 2.2;
  return deg >= lo && deg <= hi;
}

export interface WindscreenWaterSystem {
  setQuality: (tier: WindscreenQualityTier) => void;
  setActive: (active: boolean) => void;
  reset: () => void;
  update: (
    dt: number,
    rainIntensity01: number,
    speedKmh: number,
    steerInput: number,
    sunColor?: THREE.Color | null,
    skyColor?: THREE.Color | null
  ) => void;
  render: (renderer: THREE.WebGLRenderer) => void;
  isActive: () => boolean;
  dispose: () => void;
}

const WINDSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const WINDSCREEN_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tBackbuffer;
uniform sampler2D tDropData;   // MAX_DROPS x 1 RGBA Float/HalfFloat or UnsignedByte: xy=pos, z=radius, w=elongation
uniform sampler2D tWetGrid;    // GRID_W x GRID_H R8 wetness film
uniform float uAspect;
uniform float uOpacity;
uniform float uRainIntensity;
uniform vec2 uWiperAnglesRad;  // x = left blade rad, y = right blade rad
uniform vec2 uWiperPrevRad;
uniform vec3 uHighlightCol;

varying vec2 vUv;

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 uv = vUv;
  vec2 pAspect = vec2(uv.x * uAspect, uv.y);

  // Sample wetness film grid (swept clean behind wiper pass)
  float filmWet = texture2D(tWetGrid, uv).r * uOpacity;

  // Accumulate smooth lens refraction normal & thickness from active raindrops
  vec2 refractOffset = vec2(0.0);
  float dropMask = 0.0;
  float meniscusSpec = 0.0;

  for (int i = 0; i < 64; i++) {
    vec4 d = texture2D(tDropData, vec2((float(i) + 0.5) / 64.0, 0.5));
    // Unpacked from mobile-safe UnsignedByte RGBA (z stores radius * 16.0)
    float r = d.z * 0.0625;
    if (r <= 0.0005) continue;

    vec2 center = vec2(d.x * uAspect, d.y);
    vec2 delta = pAspect - center;
    // Slight aerodynamic teardrop stretch along Y
    float stretchY = 1.0 + d.w * 0.65;
    vec2 normDelta = vec2(delta.x, delta.y / stretchY) / r;
    float distSq = dot(normDelta, normDelta);
    if (distSq < 1.0) {
      float dome = sqrt(max(0.0, 1.0 - distSq));
      float edge = smoothstep(1.0, 0.72, distSq);
      // Water lens bends light inward cleanly (magnifying road/headlights through the bead)
      refractOffset -= normDelta * (0.018 * dome * edge);
      dropMask = max(dropMask, edge);
      // Crisp upper-rim meniscus catchlight + bottom internal caustic
      float topSpec = pow(max(0.0, dot(normalize(vec3(normDelta, dome + 0.15)), normalize(vec3(0.28, 0.76, 0.58)))), 14.0);
      float rimFresnel = pow(1.0 - dome, 2.6) * edge;
      meniscusSpec += (topSpec * 0.85 + rimFresnel * 0.34) * edge;
    }
  }

  // Subtle trailing micro-streak blur/refraction when wetness film is thick
  vec2 filmRipple = vec2(
    sin(uv.y * 110.0 + uv.x * 24.0),
    cos(uv.x * 95.0 - uv.y * 32.0)
  ) * (0.0014 * filmWet * uRainIntensity);

  vec2 sampleUv = clamp(uv + refractOffset * uOpacity + filmRipple, vec2(0.002), vec2(0.998));
  vec3 refractedCol = texture2D(tBackbuffer, sampleUv).rgb;

  // Subtle chromatic edge & bright sky/headlight meniscus catchlight on droplets
  vec3 glassCol = refractedCol;
  // Slightly cool-wet attenuation inside dense unwiped film
  glassCol = mix(glassCol, glassCol * vec3(0.94, 0.97, 1.02), filmWet * 0.22);
  glassCol += uHighlightCol * (meniscusSpec * 0.55 * uOpacity);

  // Render twin animated windscreen wiper blades + rubber squeegee silhouette
  float bladeAlpha = 0.0;
  float trailFilm = 0.0;

  // Left wiper (spec 0)
  {
    vec2 piv = vec2(0.28 * uAspect, -0.18);
    vec2 dir = vec2(cos(uWiperAnglesRad.x), sin(uWiperAnglesRad.x));
    vec2 a = piv + dir * 0.20;
    vec2 b = piv + dir * 0.86;
    float dBlade = sdSegment(pAspect, a, b);
    float dArm = sdSegment(pAspect, piv, a + dir * 0.06);
    float maskB = 1.0 - smoothstep(0.0042, 0.0078, dBlade);
    float maskA = 1.0 - smoothstep(0.0055, 0.0095, dArm);
    bladeAlpha = max(bladeAlpha, max(maskB, maskA * 0.92));

    // Thin glistening water line pushed immediately alongside the sweeping rubber blade
    float edgeSweep = (1.0 - smoothstep(0.006, 0.022, dBlade)) * (1.0 - maskB);
    trailFilm = max(trailFilm, edgeSweep * 0.26 * uRainIntensity);
  }

  // Right wiper (spec 1)
  {
    vec2 piv = vec2(0.78 * uAspect, -0.18);
    vec2 dir = vec2(cos(uWiperAnglesRad.y), sin(uWiperAnglesRad.y));
    vec2 a = piv + dir * 0.20;
    vec2 b = piv + dir * 0.80;
    float dBlade = sdSegment(pAspect, a, b);
    float dArm = sdSegment(pAspect, piv, a + dir * 0.06);
    float maskB = 1.0 - smoothstep(0.0040, 0.0075, dBlade);
    float maskA = 1.0 - smoothstep(0.0052, 0.0092, dArm);
    bladeAlpha = max(bladeAlpha, max(maskB, maskA * 0.92));

    float edgeSweep = (1.0 - smoothstep(0.006, 0.022, dBlade)) * (1.0 - maskB);
    trailFilm = max(trailFilm, edgeSweep * 0.26 * uRainIntensity);
  }

  glassCol += uHighlightCol * (trailFilm * uOpacity);
  // Matte dark graphite wiper arm & rubber blade with subtle top bevel glint
  vec3 wiperCol = vec3(0.035, 0.04, 0.048) + uHighlightCol * 0.045;
  vec3 finalRgb = mix(glassCol, wiperCol, bladeAlpha * uOpacity);

  float outAlpha = clamp(max(max(dropMask * 0.96, filmWet * 0.24), bladeAlpha) * uOpacity, 0.0, 1.0);
  if (outAlpha < 0.004) discard;
  gl_FragColor = vec4(finalRgb, outAlpha);
}
`;

export function createWindscreenWaterSystem(): WindscreenWaterSystem {
  let quality: WindscreenQualityTier = 'high';
  let active = false;
  let smoothOpacity = 0.0;
  let currentRain = 0.0;
  let wiperPhase = 0.0;
  let prevAngleDeg0 = WIPER_SPECS[0].parkDeg;
  let prevAngleDeg1 = WIPER_SPECS[1].parkDeg;
  let spawnAccum = 0.0;

  // Pre-allocated droplet simulation pool (zero per-frame GC)
  const drops: Drop[] = [];
  for (let i = 0; i < MAX_DROPS; i++) {
    drops.push({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 0,
      life: 0,
      pinned: true,
      trailTimer: 0,
    });
  }

  // Packed 64x1 RGBA UnsignedByte data texture for active droplets (100% mobile WebGL safe, zero FloatType requirement)
  const PACKED_COUNT = 64;
  const dropDataArray = new Uint8Array(PACKED_COUNT * 4);
  const dropDataTex = new THREE.DataTexture(
    dropDataArray,
    PACKED_COUNT,
    1,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  dropDataTex.minFilter = THREE.NearestFilter;
  dropDataTex.magFilter = THREE.NearestFilter;
  dropDataTex.generateMipmaps = false;
  dropDataTex.needsUpdate = true;

  // 24x16 WetnessGrid data texture
  const wetGridFloat = new Float32Array(GRID_W * GRID_H);
  const wetGridBytes = new Uint8Array(GRID_W * GRID_H * 4);
  const wetGridTex = new THREE.DataTexture(
    wetGridBytes,
    GRID_W,
    GRID_H,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  wetGridTex.minFilter = THREE.LinearFilter;
  wetGridTex.magFilter = THREE.LinearFilter;
  wetGridTex.generateMipmaps = false;
  wetGridTex.needsUpdate = true;

  // Reusable FramebufferTexture resized lazily only when viewport changes
  let fbTex: THREE.FramebufferTexture | null = null;
  let fbW = 0;
  let fbH = 0;
  const _drawSize = new THREE.Vector2();
  const _copyOrigin = new THREE.Vector2(0, 0);

  const overlayScene = new THREE.Scene();
  const overlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const overlayMat = new THREE.ShaderMaterial({
    uniforms: {
      tBackbuffer: { value: null },
      tDropData: { value: dropDataTex },
      tWetGrid: { value: wetGridTex },
      uAspect: { value: 16 / 9 },
      uOpacity: { value: 0.0 },
      uRainIntensity: { value: 0.0 },
      uWiperAnglesRad: {
        value: new THREE.Vector2(
          THREE.MathUtils.degToRad(WIPER_SPECS[0].parkDeg),
          THREE.MathUtils.degToRad(WIPER_SPECS[1].parkDeg)
        ),
      },
      uWiperPrevRad: {
        value: new THREE.Vector2(
          THREE.MathUtils.degToRad(WIPER_SPECS[0].parkDeg),
          THREE.MathUtils.degToRad(WIPER_SPECS[1].parkDeg)
        ),
      },
      uHighlightCol: { value: new THREE.Color(0xdbeafe) },
    },
    vertexShader: WINDSCREEN_VERT,
    fragmentShader: WINDSCREEN_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quadMesh = new THREE.Mesh(quadGeo, overlayMat);
  quadMesh.frustumCulled = false;
  overlayScene.add(quadMesh);

  function spawnDrop(x: number, y: number, radius: number, pinned = true): void {
    for (let i = 0; i < MAX_DROPS; i++) {
      const d = drops[i];
      if (!d.active) {
        d.active = true;
        d.x = x;
        d.y = y;
        d.vx = 0;
        d.vy = 0;
        d.radius = radius;
        d.life = 2.8 + Math.random() * 3.5;
        d.pinned = pinned;
        d.trailTimer = 0.08 + Math.random() * 0.14;
        return;
      }
    }
  }

  function reset(): void {
    for (let i = 0; i < MAX_DROPS; i++) {
      drops[i].active = false;
    }
    wetGridFloat.fill(0);
    wetGridBytes.fill(0);
    wetGridTex.needsUpdate = true;
    dropDataArray.fill(0);
    dropDataTex.needsUpdate = true;
    wiperPhase = 0;
    smoothOpacity = 0;
    prevAngleDeg0 = WIPER_SPECS[0].parkDeg;
    prevAngleDeg1 = WIPER_SPECS[1].parkDeg;
  }

  return {
    setQuality(tier: WindscreenQualityTier) {
      quality = tier;
      if (tier !== 'high') {
        smoothOpacity = 0;
      }
    },
    setActive(nextActive: boolean) {
      active = Boolean(nextActive);
      if (!active) {
        smoothOpacity = 0;
      }
    },
    reset,
    isActive() {
      return quality === 'high' && active && smoothOpacity > 0.01;
    },
    update(
      dt: number,
      rainIntensity01: number,
      speedKmh: number,
      steerInput: number,
      sunColor?: THREE.Color | null,
      skyColor?: THREE.Color | null
    ) {
      const safeDt = Math.min(Math.max(dt, 0), 0.05);
      currentRain = THREE.MathUtils.clamp(Number(rainIntensity01) || 0, 0, 1);

      const shouldRun = quality === 'high' && active && currentRain > 0.04;
      const targetOp = shouldRun ? THREE.MathUtils.clamp(currentRain * 1.35, 0.45, 1.0) : 0.0;
      smoothOpacity = THREE.MathUtils.lerp(smoothOpacity, targetOp, 1.0 - Math.exp(-safeDt * 5.0));

      if (!shouldRun && smoothOpacity <= 0.01) {
        overlayMat.uniforms.uOpacity.value = 0.0;
        return;
      }

      const aspect = overlayMat.uniforms.uAspect.value || 1.77;
      const speed01 = THREE.MathUtils.clamp(Math.abs(speedKmh) / 260.0, 0, 1);

      // Wiper sweep speed scales smoothly from Light Rain (~0.52 Hz) to Heavy Storm (~1.05 Hz)
      const sweepHz = 0.42 + currentRain * 0.65;
      wiperPhase = (wiperPhase + safeDt * sweepHz) % 1.0;

      const curDeg0 = wiperBladeDeg(WIPER_SPECS[0], wiperPhase);
      const curDeg1 = wiperBladeDeg(WIPER_SPECS[1], wiperPhase);

      // 1. Spawn fresh raindrops across the windscreen proportional to rain intensity
      const spawnRate = (14 + currentRain * 42) * (0.75 + speed01 * 0.6);
      spawnAccum += safeDt * spawnRate;
      while (spawnAccum >= 1.0) {
        spawnAccum -= 1.0;
        const r = 0.0075 + Math.random() * (0.011 + currentRain * 0.008);
        spawnDrop(0.03 + Math.random() * 0.94, 0.08 + Math.random() * 0.88, r, Math.random() > 0.25);
      }

      // 2. Step droplet physics: aerodynamic slipstream pushes beads UP & OUTWARD at highway speed,
      //    gravity pulls large drops down at low speed, and the wiper blades sweep every touched drop away!
      const windPushUp = (speed01 * speed01 * 0.58 - 0.06);
      for (let i = 0; i < MAX_DROPS; i++) {
        const d = drops[i];
        if (!d.active) continue;

        d.life -= safeDt;
        if (d.life <= 0) {
          d.active = false;
          continue;
        }

        // Check if either animated wiper blade swept across this droplet
        if (
          segmentSweepHit(d.x, d.y, aspect, WIPER_SPECS[0], prevAngleDeg0, curDeg0) ||
          segmentSweepHit(d.x, d.y, aspect, WIPER_SPECS[1], prevAngleDeg1, curDeg1)
        ) {
          d.active = false;
          continue;
        }

        // Unpin larger drops or when highway airflow overcomes surface tension
        if (d.pinned) {
          if (d.radius > 0.0135 || speed01 > 0.42) {
            d.pinned = false;
          }
        }

        if (!d.pinned) {
          const outwardX = (d.x - 0.5) * speed01 * 0.32 - steerInput * 0.14 * speed01;
          d.vx = THREE.MathUtils.lerp(d.vx, outwardX, 1.0 - Math.exp(-safeDt * 4.5));
          d.vy = THREE.MathUtils.lerp(d.vy, windPushUp * (0.7 + d.radius * 35.0), 1.0 - Math.exp(-safeDt * 4.0));
          d.x += d.vx * safeDt;
          d.y += d.vy * safeDt;

          // Shed tiny pinned trail bead along fast moving drops
          d.trailTimer -= safeDt;
          if (d.trailTimer <= 0 && d.radius > 0.010) {
            d.trailTimer = 0.14 + Math.random() * 0.12;
            d.radius *= 0.92;
            spawnDrop(d.x, d.y, d.radius * 0.46, true);
          }
        } else {
          // Gentle growth in rain
          d.radius = Math.min(0.022, d.radius + safeDt * currentRain * 0.0014);
        }

        if (d.x < -0.04 || d.x > 1.04 || d.y < -0.04 || d.y > 1.06 || d.radius < 0.003) {
          d.active = false;
        }
      }

      // 3. Update 24x16 WetnessGrid (fills from rain, cleared cleanly along wiper sweep)
      for (let gy = 0; gy < GRID_H; gy++) {
        const py = (gy + 0.5) / GRID_H;
        for (let gx = 0; gx < GRID_W; gx++) {
          const px = (gx + 0.5) / GRID_W;
          const idx = gy * GRID_W + gx;
          let w = wetGridFloat[idx] + safeDt * currentRain * 0.38;
          if (
            segmentSweepHit(px, py, aspect, WIPER_SPECS[0], prevAngleDeg0, curDeg0) ||
            segmentSweepHit(px, py, aspect, WIPER_SPECS[1], prevAngleDeg1, curDeg1)
          ) {
            w = 0.04;
          }
          w = THREE.MathUtils.clamp(w, 0, 1);
          wetGridFloat[idx] = w;
          const b = Math.round(w * 255);
          wetGridBytes[idx * 4] = b;
          wetGridBytes[idx * 4 + 1] = b;
          wetGridBytes[idx * 4 + 2] = b;
          wetGridBytes[idx * 4 + 3] = 255;
        }
      }
      wetGridTex.needsUpdate = true;

      // 4. Pack up to 64 active droplets into mobile-safe Uint8 RGBA texture
      let packed = 0;
      for (let i = 0; i < MAX_DROPS && packed < PACKED_COUNT; i++) {
        const d = drops[i];
        if (!d.active) continue;
        const off = packed * 4;
        dropDataArray[off] = Math.round(THREE.MathUtils.clamp(d.x, 0, 1) * 255);
        dropDataArray[off + 1] = Math.round(THREE.MathUtils.clamp(d.y, 0, 1) * 255);
        dropDataArray[off + 2] = Math.round(THREE.MathUtils.clamp(d.radius * 16.0, 0, 1) * 255);
        dropDataArray[off + 3] = Math.round(THREE.MathUtils.clamp(Math.abs(d.vy) * 1.8, 0, 1) * 255);
        packed++;
      }
      for (let i = packed; i < PACKED_COUNT; i++) {
        dropDataArray[i * 4 + 2] = 0;
      }
      dropDataTex.needsUpdate = true;

      // 5. Update shader uniforms
      overlayMat.uniforms.uOpacity.value = smoothOpacity;
      overlayMat.uniforms.uRainIntensity.value = currentRain;
      overlayMat.uniforms.uWiperPrevRad.value.set(
        THREE.MathUtils.degToRad(prevAngleDeg0),
        THREE.MathUtils.degToRad(prevAngleDeg1)
      );
      overlayMat.uniforms.uWiperAnglesRad.value.set(
        THREE.MathUtils.degToRad(curDeg0),
        THREE.MathUtils.degToRad(curDeg1)
      );
      if (skyColor || sunColor) {
        const hc = overlayMat.uniforms.uHighlightCol.value as THREE.Color;
        hc.setRGB(0.82, 0.90, 1.0);
        if (skyColor) hc.lerp(skyColor, 0.55);
        if (sunColor) hc.lerp(sunColor, 0.25);
      }

      prevAngleDeg0 = curDeg0;
      prevAngleDeg1 = curDeg1;
    },
    render(renderer: THREE.WebGLRenderer) {
      if (quality !== 'high' || !active || smoothOpacity <= 0.01) return;

      renderer.getDrawingBufferSize(_drawSize);
      const w = Math.max(1, Math.floor(_drawSize.x));
      const h = Math.max(1, Math.floor(_drawSize.y));
      overlayMat.uniforms.uAspect.value = w / h;

      if (!fbTex || fbW !== w || fbH !== h) {
        fbTex?.dispose();
        fbTex = new THREE.FramebufferTexture(w, h);
        fbTex.minFilter = THREE.LinearFilter;
        fbTex.magFilter = THREE.LinearFilter;
        fbW = w;
        fbH = h;
        overlayMat.uniforms.tBackbuffer.value = fbTex;
      }

      // Copy current rendered scene backbuffer safely (zero extra full-scene render pass)
      try {
        renderer.copyFramebufferToTexture(fbTex, _copyOrigin);
      } catch {
        return;
      }

      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(overlayScene, overlayCam);
      renderer.autoClear = prevAutoClear;
    },
    dispose() {
      fbTex?.dispose();
      dropDataTex.dispose();
      wetGridTex.dispose();
      quadGeo.dispose();
      overlayMat.dispose();
    },
  };
}
