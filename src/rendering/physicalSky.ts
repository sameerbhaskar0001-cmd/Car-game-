import * as THREE from 'three';
import {
  getCloudQualityBudget,
  getCloudRecipeForCondition,
  getSharedCloudLookupTexture,
} from './cloudRecipes';
import {
  getTimeOfDayPreset,
  getWeatherAtmosphereSpec,
  normalizePhase1TimeOfDay,
  normalizePhase1Weather,
  type Phase1TimeOfDay,
  type Phase1WeatherMode,
} from './lightingLook';
import { bindWorldScaleUniforms } from './worldScale';

/**
 * Landscape-Tuned Physical Atmospheric Sky & Adaptive Volumetric Ray-Marched Clouds —
 * LibreCorsa Deep Upgrade Part 1 (`physical-sky.ts` + `cloud-recipes.ts`).
 *
 * Calibrated for landscape widescreen driving FOV (`54°`, `16:9`–`20:9`) at
 * `WORLD_UNITS_PER_METER = 0.003388`:
 *  - `Low`    : Crisp 2D Rayleigh/Mie atmospheric sky + sun/moon disc + 1-tap lookup sky veil
 *  - `Medium` : 8-step volumetric ray-march with Beer-Lambert transmittance + Henyey-Greenstein silver lining
 *  - `High`   : 16-step volumetric ray-march + sun-direction self-shadowing + animated road cloud shadows
 */

export interface CloudShadowUniforms {
  uLc26CloudShadowTex: { value: THREE.DataTexture };
  uLc26CloudShadowOffset: { value: THREE.Vector2 };
  uLc26CloudShadowScale: { value: number };
  uLc26CloudShadowCoverage: { value: number };
  uLc26CloudShadowStrength: { value: number };
}

export const sharedCloudShadowUniforms: CloudShadowUniforms = {
  uLc26CloudShadowTex: { value: getSharedCloudLookupTexture() },
  uLc26CloudShadowOffset: { value: new THREE.Vector2(0, 0) },
  uLc26CloudShadowScale: { value: 0.00055 }, // 1 tile ~ 1.8 km in real meters
  uLc26CloudShadowCoverage: { value: 0.44 },
  uLc26CloudShadowStrength: { value: 0.0 },
};

export interface PhysicalSkyController {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  setVisible(visible: boolean): void;
  setQuality(tier: 'low' | 'medium' | 'high' | string): void;
  setDynamicCloudsEnabled(enabled: boolean): void;
  setEnvironment(
    tod: Phase1TimeOfDay | string,
    weather: Phase1WeatherMode | string,
    opts?: { biomeId?: string; snapImmediate?: boolean }
  ): void;
  update(dt: number, elapsedSec: number, px: number, py: number, pz: number): void;
  dispose(): void;
}

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vWorldDir;

uniform sampler2D uCloudLut;
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uMidColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunGlowColor;
uniform vec3 uFogColor;

uniform float uMetersPerUnit;
uniform float uWorldUnitsPerMeter;
uniform float uTime;
uniform float uCloudCover;
uniform float uRainIntensity;
uniform float uNightFactor;
uniform float uTwilightFactor;
uniform float uSunsetFactor;
uniform float uStarVis;
uniform float uMoonVis;
uniform float uCloudsEnabled;

// Volumetric slab & LibreCorsa archetype shaping uniforms
uniform float uBaseAltKm;
uniform float uTopAltKm;
uniform float uCoverage;
uniform float uDensity;
uniform float uErosion;
uniform float uBillowStrength;
uniform float uMackerelBias;
uniform float uAnvilSpread;
uniform float uOvercastBlend;
uniform float uUndersideDark;
uniform float uSilverLining;
uniform float uWindDrift;
uniform float uRayMarchSteps;
uniform float uSunShadowSamples;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Dual-lobe Henyey-Greenstein phase function (silver-lining forward scatter + soft back-scatter)
float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  float denom = max(0.001, 1.0 + g2 - 2.0 * g * cosTheta);
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
}

float cloudPhase(float cosTheta) {
  float fwd = hgPhase(cosTheta, 0.72);
  float back = hgPhase(cosTheta, -0.26);
  return mix(back, fwd, 0.74);
}

// Landscape-calibrated curved atmospheric slab intersection (km).
// Uses slightly enhanced shell curvature so low clouds sit vividly inside the landscape widescreen
// camera frustum (elevation 1.2°..30°) instead of clipping overhead or dissolving into horizon fog.
vec2 intersectCloudShell(vec3 dir, float baseAltKm, float topAltKm) {
  const float R_EARTH = 2600.0;
  float y = max(dir.y, 0.012);
  float r0 = R_EARTH;
  float r1 = R_EARTH + baseAltKm;
  float r2 = R_EARTH + topAltKm;
  float b = r0 * y;
  float tEnter = -b + sqrt(max(0.0, b * b + (r1 * r1 - r0 * r0)));
  float tExit = -b + sqrt(max(0.0, b * b + (r2 * r2 - r0 * r0)));
  return vec2(tEnter, min(tExit, 28.0));
}

// Evaluates volumetric cloud density at 3D point pKm (x, z in km, heightFrac in [0..1])
// using only 2 bilinear fetches from our tileable 128x128 RGBA lookup DataTexture!
float sampleVolumetricCloud(vec2 posKm, float h, vec2 windShift) {
  // Vertical silhouette profile by archetype (flat cumulus bottom, rounded/anvil crest)
  float bottomRamp = smoothstep(0.0, 0.17, h);
  float topCutoff = mix(0.86, 0.98, uAnvilSpread);
  float topRamp = 1.0 - smoothstep(topCutoff - 0.34, topCutoff, h);
  float heightProfile = bottomRamp * topRamp;
  if (heightProfile <= 0.001) return 0.0;

  // Macro weather & base shape (R: fBm, G: Worley billow, B: fine detail, A: macro coverage)
  vec2 macroUv = posKm * 0.058 + windShift * 0.32;
  vec4 lutMacro = texture2D(uCloudLut, macroUv);

  // Anvil spread gently expands upper cloud tops for towering & nimbostratus archetypes
  float anvilBoost = smoothstep(0.55, 0.92, h) * uAnvilSpread * 0.16;

  // Mackerel archetype adds rippled high-altitude wave bands
  float mackerelWave = 0.0;
  if (uMackerelBias > 0.02) {
    vec2 mUv = posKm * vec2(0.11, 0.24) + windShift * 0.45;
    float mBand = sin(mUv.x * 16.0 + lutMacro.r * 3.8) * 0.5 + 0.5;
    mackerelWave = (mBand * 0.65 + lutMacro.b * 0.35 - 0.42) * uMackerelBias * 0.34;
  }

  float baseShape = mix(lutMacro.r, lutMacro.g, 0.35 + uBillowStrength * 0.42);
  baseShape = mix(baseShape, lutMacro.a, 0.28) + anvilBoost + mackerelWave;

  // Coverage threshold & height-modulated billow erosion
  float covThresh = mix(0.76, 0.22, clamp(uCoverage, 0.0, 1.0));
  float rawDensity = smoothstep(covThresh - 0.16, covThresh + 0.30, baseShape) * heightProfile;
  if (rawDensity <= 0.002) return 0.0;

  // Secondary billowing detail & edge erosion (only 1 extra bilinear tap!)
  vec2 detailUv = posKm * 0.195 + windShift * 0.78 + vec2(h * 0.24, -h * 0.18);
  vec4 lutDetail = texture2D(uCloudLut, detailUv);
  float erodePattern = mix(lutDetail.b, 1.0 - lutDetail.g, 0.48);
  float erosionAmt = uErosion * (0.32 + 0.68 * (1.0 - rawDensity));
  float sculpted = max(0.0, rawDensity - erodePattern * erosionAmt);

  return sculpted * uDensity;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float y = dir.y;
  float up = clamp(y, 0.0, 1.0);

  vec3 sunDir = normalize(uSunDir);
  float sunCos = dot(dir, sunDir);
  float sunVis = clamp(1.0 - uNightFactor * 1.15, 0.0, 1.0);

  // 1. Physical Rayleigh & Mie Atmospheric Sky Gradient
  float midT = pow(up, 0.42);
  float zenT = pow(up, 0.90);
  vec3 skyCol = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.56, midT));
  skyCol = mix(skyCol, uZenithColor, smoothstep(0.16, 0.98, zenT));

  float horizonBand = exp(-abs(y) * 9.0);
  vec3 rayleighHaze = mix(uHorizonColor, uSunGlowColor, 0.24 + uSunsetFactor * 0.46);
  skyCol = mix(
    skyCol,
    rayleighHaze,
    horizonBand * (0.34 + uSunsetFactor * 0.26) * (1.0 - uNightFactor * 0.55)
  );

  float cloudAtten = 1.0 - uOvercastBlend * 0.80;
  float mieWide = pow(max(sunCos, 0.0), 4.0) * (0.28 + uSunsetFactor * 0.62) * sunVis;
  float mieTight = pow(max(sunCos, 0.0), 34.0) * (0.44 + uSunsetFactor * 0.48) * sunVis;
  skyCol += uSunGlowColor * (mieWide * 0.50 + mieTight * 0.68) * cloudAtten;

  float sunDisc = smoothstep(0.9986, 0.99965, sunCos) * sunVis * (1.0 - uOvercastBlend * 0.92);
  float sunCorona = pow(max(sunCos, 0.0), 170.0) * sunVis * (1.0 - uOvercastBlend * 0.85);
  skyCol += uSunGlowColor * (sunDisc * 2.9 + sunCorona * 1.0);

  // 2. Twilight / Midnight Stars & Crescent Moon
  if (uStarVis > 0.02 && y > 0.03) {
    vec2 starUv = dir.xz / (y + 0.35) * 96.0;
    vec2 starCell = floor(starUv);
    vec2 starLocal = fract(starUv) - 0.5;
    float rnd = hash21(starCell);
    if (rnd > 0.968) {
      float d = length(starLocal);
      float twinkle = 0.65 + 0.35 * sin(uTime * (2.2 + rnd * 4.5) + rnd * 62.8);
      float starB = smoothstep(0.22, 0.02, d) * twinkle;
      float starMask = smoothstep(0.03, 0.26, y) * uStarVis * (1.0 - uCloudCover * 0.84);
      skyCol += vec3(0.84, 0.91, 1.0) * starB * starMask * 1.18;
    }
  }

  if (uMoonVis > 0.02 && y > 0.02) {
    vec3 moonDir = normalize(vec3(0.32, 0.38, -0.87));
    float moonCos = dot(dir, moonDir);
    float moonDisc = smoothstep(0.9991, 0.99955, moonCos);
    float moonHalo = pow(max(moonCos, 0.0), 48.0) * 0.34;
    float moonMask = uMoonVis * (1.0 - uCloudCover * 0.72);
    skyCol += vec3(0.76, 0.86, 1.0) * (moonDisc * 1.60 + moonHalo) * moonMask;
  }

  // 3. Adaptive Volumetric Clouds (Low: 1-tap fast veil | Medium: 8-step | High: 16-step)
  if (uCloudsEnabled > 0.5 && y > 0.008) {
    float horizonFade = smoothstep(0.008, 0.034, y);
    vec2 windShift = vec2(uTime * uWindDrift * 0.00145, -uTime * uWindDrift * 0.00088);

    // Cloud lighting palette calibrated per TOD & Weather
    vec3 dayCrest = mix(vec3(1.12, 1.09, 1.04), vec3(0.74, 0.80, 0.88), uOvercastBlend * 0.72);
    vec3 sunsetCrest = mix(uSunGlowColor * 1.58, vec3(1.12, 0.58, 0.38), 0.38);
    vec3 twilightCrest = vec3(0.62, 0.44, 0.64);
    vec3 nightCrest = vec3(0.17, 0.24, 0.38);

    vec3 sunLitCol = mix(dayCrest, sunsetCrest, clamp(uSunsetFactor * 0.92, 0.0, 1.0));
    sunLitCol = mix(sunLitCol, twilightCrest, clamp(uTwilightFactor * 0.70, 0.0, 1.0));
    sunLitCol = mix(sunLitCol, nightCrest, clamp(uNightFactor, 0.0, 1.0));

    vec3 dayBase = mix(vec3(0.50, 0.60, 0.74), vec3(0.24, 0.30, 0.38), uOvercastBlend * 0.84);
    vec3 sunsetBase = mix(vec3(0.30, 0.22, 0.38), vec3(0.52, 0.27, 0.31), 0.45);
    vec3 nightBase = vec3(0.04, 0.068, 0.12);

    vec3 ambientBaseCol = mix(dayBase, sunsetBase, clamp(uSunsetFactor * 0.86, 0.0, 1.0));
    ambientBaseCol = mix(ambientBaseCol, nightBase, clamp(uNightFactor, 0.0, 1.0));
    ambientBaseCol *= (1.0 - uUndersideDark * 0.44);

    if (uRayMarchSteps < 1.0) {
      // LOW TIER: Ultra-fast 1-tap lookup sky veil (zero ray-marching loops!)
      float projInv = 1.0 / (y + 0.075);
      vec2 pKm = dir.xz * projInv * 1.45;
      vec4 lut = texture2D(uCloudLut, pKm * 0.08 + windShift * 0.45);
      float shape = mix(lut.r, lut.g, 0.45);
      float covThresh = mix(0.72, 0.24, clamp(uCoverage, 0.0, 1.0));
      float alpha = smoothstep(covThresh - 0.14, covThresh + 0.26, shape) * horizonFade * 0.82;
      if (alpha > 0.005) {
        vec3 col = mix(ambientBaseCol, sunLitCol, smoothstep(0.22, 0.78, lut.g));
        float silver = pow(max(sunCos, 0.0), 6.0) * uSilverLining * sunVis * (1.0 - alpha * 0.5);
        col += uSunGlowColor * silver * 0.42;
        float aerial = 1.0 - smoothstep(0.012, 0.068, y);
        col = mix(col, uFogColor, aerial * (0.28 + uRainIntensity * 0.22));
        skyCol = mix(skyCol, col, alpha);
      }
    } else {
      // MEDIUM (8-step) & HIGH (16-step): Genuine volumetric Beer-Lambert + Henyey-Greenstein ray-march!
      vec2 slab = intersectCloudShell(dir, uBaseAltKm, uTopAltKm);
      float tStart = slab.x;
      float tEnd = slab.y;
      float marchLen = max(0.05, tEnd - tStart);
      int numSteps = uRayMarchSteps >= 12.0 ? 16 : 8;
      float dtKm = marchLen / float(numSteps);

      // Subtle screen-dir blue-noise-like jitter breaks banding cleanly across 8 steps
      float jitter = hash21(dir.xz * 417.3 + vec2(dir.y * 193.1, 17.0));
      float t = tStart + dtKm * jitter * 0.85;

      float transmittance = 1.0;
      vec3 scatteredLight = vec3(0.0);
      float phase = cloudPhase(sunCos);
      float silverGain = (0.42 + uSilverLining * 0.42) * sunVis;
      float altSpan = max(0.2, uTopAltKm - uBaseAltKm);

      for (int i = 0; i < 16; i++) {
        if (i >= numSteps || transmittance < 0.03) break;

        vec3 pKm = dir * t;
        // Curved shell altitude fraction h in [0..1]
        float approxAlt = (t * y) + (t * t) / (2.0 * 2600.0);
        float h = clamp((approxAlt - uBaseAltKm) / altSpan, 0.0, 1.0);

        float dens = sampleVolumetricCloud(pKm.xz, h, windShift);
        if (dens > 0.002) {
          // Optical depth along sun ray (1-tap on Medium, 2-tap on High for crisp cloud self-shadow!)
          float sunOd = 0.0;
          vec2 sunStepPos = pKm.xz + sunDir.xz * 0.55;
          float sunH1 = clamp(h + max(sunDir.y, 0.14) * 0.22, 0.0, 1.0);
          sunOd += sampleVolumetricCloud(sunStepPos, sunH1, windShift) * 0.62;
          if (uSunShadowSamples >= 1.5) {
            vec2 sunStepPos2 = pKm.xz + sunDir.xz * 1.45;
            float sunH2 = clamp(h + max(sunDir.y, 0.14) * 0.52, 0.0, 1.0);
            sunOd += sampleVolumetricCloud(sunStepPos2, sunH2, windShift) * 0.95;
          }

          // Beer-Lambert direct transmittance + powder multi-scatter lift
          float beer = exp(-sunOd * 1.65);
          float powder = 1.0 - exp(-dens * 2.2);
          float lightEnergy = max(beer * (0.45 + 0.55 * powder), beer * 0.25 + 0.12);

          // Combine warm/cool ambient height gradient with phase-scattered direct sunlight
          vec3 ambient = mix(ambientBaseCol, sunLitCol * 0.76, smoothstep(0.08, 0.85, h));
          vec3 direct = sunLitCol * lightEnergy * (0.65 + phase * silverGain * 1.35);
          vec3 sampleCol = ambient * (0.46 + 0.24 * (1.0 - uUndersideDark)) + direct * (0.68 + 0.32 * sunVis);

          // Beer-Lambert segment integration (energy-conserving step accumulation)
          float sigma = dens * dtKm * 0.52;
          float stepTrans = exp(-sigma);
          vec3 integScatter = sampleCol * (1.0 - stepTrans);
          scatteredLight += transmittance * integScatter;
          transmittance *= stepTrans;
        }
        t += dtKm;
      }

      float cloudAlpha = clamp((1.0 - transmittance) * horizonFade, 0.0, 0.96);
      if (cloudAlpha > 0.003) {
        vec3 cloudCol = scatteredLight / max(1.0 - transmittance, 0.003);
        // Tight horizon aerial fade so clouds stay crisp and vivid across landscape widescreen sky
        float aerial = 1.0 - smoothstep(0.010, 0.062, y);
        cloudCol = mix(cloudCol, uFogColor, aerial * (0.28 + uRainIntensity * 0.22));
        skyCol = mix(skyCol, cloudCol, cloudAlpha);
      }
    }
  }

  // 4. Restrained Overcast Wash
  if (uOvercastBlend > 0.01) {
    vec3 overcastTint = mix(uFogColor * 0.94, uFogColor * 0.66, uRainIntensity);
    skyCol = mix(skyCol, overcastTint, uOvercastBlend * (0.14 + 0.14 * (1.0 - up)));
  }

  // 5. Lower Hemisphere & Tight Horizon Fog Seam
  float belowH = smoothstep(0.006, -0.045, y);
  skyCol = mix(skyCol, uFogColor * 0.88, belowH);

  float fogTop = mix(0.014, 0.036, max(uRainIntensity, uOvercastBlend * 0.48));
  float fogBand = 1.0 - smoothstep(-0.010, fogTop, y);
  skyCol = mix(skyCol, uFogColor, fogBand * 0.78);

  gl_FragColor = vec4(max(skyCol, vec3(0.0)), 1.0);
}
`;

export function createPhysicalSky(parentScene: THREE.Scene, radius = 9.5): PhysicalSkyController {
  const geo = new THREE.SphereGeometry(radius, 32, 20);
  const cloudLut = getSharedCloudLookupTexture();
  sharedCloudShadowUniforms.uLc26CloudShadowTex.value = cloudLut;

  let currentTod: Phase1TimeOfDay = 'noon';
  let currentWeather: Phase1WeatherMode = 'clear';
  let currentQuality: 'low' | 'medium' | 'high' = 'medium';
  let currentWindDrift = 5.5;
  let currentRecipeShadowStrength = 0.24;

  const uniforms: Record<string, THREE.IUniform> = {
    uCloudLut: { value: cloudLut },
    uSunDir: { value: new THREE.Vector3(0.3, 0.45, -0.84).normalize() },
    uZenithColor: { value: new THREE.Color(0x0b3fa2) },
    uMidColor: { value: new THREE.Color(0x3582de) },
    uHorizonColor: { value: new THREE.Color(0xd2e8fa) },
    uSunGlowColor: { value: new THREE.Color(0xfffaf0) },
    uFogColor: { value: new THREE.Color(0xd0e4f6) },

    uTime: { value: 0 },
    uCloudCover: { value: 0.24 },
    uRainIntensity: { value: 0.0 },
    uNightFactor: { value: 0.0 },
    uTwilightFactor: { value: 0.0 },
    uSunsetFactor: { value: 0.0 },
    uStarVis: { value: 0.0 },
    uMoonVis: { value: 0.0 },
    uCloudsEnabled: { value: 1.0 },

    uBaseAltKm: { value: 1.15 },
    uTopAltKm: { value: 2.85 },
    uCoverage: { value: 0.44 },
    uDensity: { value: 0.92 },
    uErosion: { value: 0.42 },
    uBillowStrength: { value: 0.78 },
    uMackerelBias: { value: 0.16 },
    uAnvilSpread: { value: 0.18 },
    uOvercastBlend: { value: 0.04 },
    uUndersideDark: { value: 0.24 },
    uSilverLining: { value: 1.55 },
    uWindDrift: { value: 5.5 },
    uRayMarchSteps: { value: 8.0 },
    uSunShadowSamples: { value: 1.0 },
  };
  bindWorldScaleUniforms(uniforms);

  const material = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'PhysicalAtmosphericSkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  parentScene.add(mesh);

  const _tintScratch = new THREE.Color();

  function syncCloudShadowStrength(): void {
    const budget = getCloudQualityBudget(currentQuality);
    const night = uniforms.uNightFactor.value as number;
    const cloudsOn = (uniforms.uCloudsEnabled.value as number) > 0.5;
    if (!budget.cloudShadowsEnabled || !cloudsOn || night > 0.72) {
      sharedCloudShadowUniforms.uLc26CloudShadowStrength.value = 0.0;
    } else {
      sharedCloudShadowUniforms.uLc26CloudShadowStrength.value =
        currentRecipeShadowStrength * (1.0 - night * 0.9);
    }
  }

  return {
    mesh,
    material,
    setVisible(visible: boolean) {
      mesh.visible = visible;
    },
    setQuality(tier: 'low' | 'medium' | 'high' | string) {
      const norm = String(tier || 'medium').toLowerCase();
      currentQuality = norm === 'low' ? 'low' : norm === 'high' || norm === 'ultra' ? 'high' : 'medium';
      const budget = getCloudQualityBudget(currentQuality);
      uniforms.uRayMarchSteps.value = budget.rayMarchSteps;
      uniforms.uSunShadowSamples.value = budget.sunShadowSamples;
      syncCloudShadowStrength();
    },
    setDynamicCloudsEnabled(enabled: boolean) {
      uniforms.uCloudsEnabled.value = enabled ? 1.0 : 0.0;
      syncCloudShadowStrength();
    },
    setEnvironment(
      tod: Phase1TimeOfDay | string,
      weather: Phase1WeatherMode | string
    ) {
      currentTod = normalizePhase1TimeOfDay(tod);
      currentWeather = normalizePhase1Weather(weather);
      const todPreset = getTimeOfDayPreset(currentTod);
      const wSpec = getWeatherAtmosphereSpec(currentWeather);
      const recipe = getCloudRecipeForCondition(currentWeather, currentTod);

      const [lx, ly, lz] = todPreset.lightDir;
      (uniforms.uSunDir.value as THREE.Vector3).set(lx, ly, lz).normalize();
      (uniforms.uZenithColor.value as THREE.Color).setHex(todPreset.skyZenith);
      (uniforms.uMidColor.value as THREE.Color).setHex(todPreset.skyMid);
      (uniforms.uHorizonColor.value as THREE.Color).setHex(todPreset.skyHorizon);
      (uniforms.uSunGlowColor.value as THREE.Color).setHex(todPreset.sunGlowColor);

      const fogCol = uniforms.uFogColor.value as THREE.Color;
      fogCol.setHex(todPreset.fogColor);
      if (wSpec.fogTintMix > 0) {
        _tintScratch.setHex(wSpec.fogTint);
        if (todPreset.nightFactor > 0.35) {
          _tintScratch.multiplyScalar(1.0 - todPreset.nightFactor * 0.68);
        }
        fogCol.lerp(_tintScratch, wSpec.fogTintMix * 0.65);
      }

      uniforms.uNightFactor.value = todPreset.nightFactor;
      uniforms.uTwilightFactor.value = todPreset.twilightFactor;
      uniforms.uSunsetFactor.value = todPreset.sunsetFactor;
      uniforms.uStarVis.value = todPreset.starVisibility;
      uniforms.uMoonVis.value = todPreset.moonVisibility;

      uniforms.uCloudCover.value = wSpec.cloudCover;
      uniforms.uRainIntensity.value = wSpec.rainIntensity;
      currentWindDrift = wSpec.windSpeedMs;
      uniforms.uWindDrift.value = currentWindDrift;

      uniforms.uBaseAltKm.value = recipe.baseAltitudeKm;
      uniforms.uTopAltKm.value = recipe.topAltitudeKm;
      uniforms.uCoverage.value = recipe.coverage;
      uniforms.uDensity.value = recipe.density;
      uniforms.uErosion.value = recipe.erosion;
      uniforms.uBillowStrength.value = recipe.billowStrength;
      uniforms.uMackerelBias.value = recipe.mackerelBias;
      uniforms.uAnvilSpread.value = recipe.anvilSpread;
      uniforms.uOvercastBlend.value = recipe.overcastBlend;
      uniforms.uUndersideDark.value = recipe.undersideDarkening;
      uniforms.uSilverLining.value = recipe.silverLiningGain;

      currentRecipeShadowStrength = recipe.shadowStrength;
      sharedCloudShadowUniforms.uLc26CloudShadowCoverage.value = recipe.coverage;
      syncCloudShadowStrength();
    },
    update(_dt: number, elapsedSec: number, px: number, py: number, pz: number) {
      uniforms.uTime.value = elapsedSec;
      mesh.position.set(px, py, pz);
      if (parentScene.fog && 'color' in parentScene.fog) {
        (uniforms.uFogColor.value as THREE.Color).copy((parentScene.fog as THREE.FogExp2).color);
      }
      // Synchronize animated road cloud shadows identically with sky cloud drift
      sharedCloudShadowUniforms.uLc26CloudShadowOffset.value.set(
        elapsedSec * currentWindDrift * 0.00145 * 0.32,
        -elapsedSec * currentWindDrift * 0.00088 * 0.32
      );
    },
    dispose() {
      parentScene.remove(mesh);
      geo.dispose();
      material.dispose();
    },
  };
}
