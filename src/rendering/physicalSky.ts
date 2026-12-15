import * as THREE from 'three';
import { getCloudQualityBudget, getCloudWeatherRecipe } from './cloudRecipes';
import {
  getTimeOfDayPreset,
  getWeatherAtmosphereSpec,
  normalizePhase1TimeOfDay,
  normalizePhase1Weather,
  type Phase1TimeOfDay,
  type Phase1WeatherMode,
} from './lightingLook';

/**
 * Physical Atmospheric Sky & Moving Volumetric Cloud Dome — adapted from LibreCorsa (`physical-sky.ts`).
 *
 * Calibrated for Phase 1 Visual Polish:
 *  - Lower cloud shell projection altitude (`lowAlt = 0.085..0.115`) so multi-layer drifting
 *    clouds sit visibly right inside the mobile landscape driving camera frustum (`y = 0.03..0.36`)
 *  - Tightened horizon fog cutoff so Dawn, Sunset, Overcast, and Heavy Storm cloud decks stay vivid
 *    and sculpted above the skyline/ocean instead of vanishing into horizon haze
 */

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

uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uMidColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunGlowColor;
uniform vec3 uFogColor;

uniform float uTime;
uniform float uCloudCover;
uniform float uRainIntensity;
uniform float uNightFactor;
uniform float uTwilightFactor;
uniform float uSunsetFactor;
uniform float uStarVis;
uniform float uMoonVis;
uniform float uCloudsEnabled;

uniform float uCirrusScale;
uniform float uCirrusLow;
uniform float uCirrusHigh;
uniform float uCirrusDensity;
uniform float uDeckScale;
uniform float uDeckLow;
uniform float uDeckHigh;
uniform float uDeckDensity;
uniform float uCumulusScale;
uniform float uCumulusLow;
uniform float uCumulusHigh;
uniform float uCumulusDensity;
uniform float uOvercastBlend;
uniform float uUndersideDark;
uniform float uSilverLining;
uniform float uWindDrift;
uniform float uQualityLayers;
uniform float uQualityOctaves;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p, float maxOct) {
  float value = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  value += amp * valueNoise(p);
  p = rot * p * 2.04 + vec2(11.3, 7.1);
  amp *= 0.50;
  if (maxOct >= 1.5) {
    value += amp * valueNoise(p);
    p = rot * p * 2.03 + vec2(5.7, 13.9);
    amp *= 0.50;
  }
  if (maxOct >= 2.5) {
    value += amp * valueNoise(p);
    p = rot * p * 2.02 + vec2(17.1, 3.3);
    amp *= 0.50;
  }
  if (maxOct >= 3.5) {
    value += amp * valueNoise(p);
  }
  return value;
}

// Lower-altitude curved atmospheric shell projection so clouds sit squarely inside
// the mobile landscape driving viewport (y = 0.025..0.36) rather than hiding above frame.
vec2 projectCloudShell(vec3 dir, float altitude) {
  float y = max(dir.y, 0.014);
  float inv = 1.0 / (y + altitude);
  return dir.xz * inv;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float y = dir.y;
  float up = clamp(y, 0.0, 1.0);

  vec3 sunDir = normalize(uSunDir);
  float sunCos = dot(dir, sunDir);
  float sunVis = clamp(1.0 - uNightFactor * 1.15, 0.0, 1.0);

  // 1. Rayleigh & Mie Atmospheric Gradient
  float midT = pow(up, 0.44);
  float zenT = pow(up, 0.92);
  vec3 skyCol = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.55, midT));
  skyCol = mix(skyCol, uZenithColor, smoothstep(0.18, 0.98, zenT));

  float horizonBand = exp(-abs(y) * 9.5);
  vec3 rayleighHaze = mix(uHorizonColor, uSunGlowColor, 0.22 + uSunsetFactor * 0.45);
  skyCol = mix(skyCol, rayleighHaze, horizonBand * (0.34 + uSunsetFactor * 0.24) * (1.0 - uNightFactor * 0.55));

  float mieWide = pow(max(sunCos, 0.0), 4.0) * (0.28 + uSunsetFactor * 0.58) * sunVis;
  float mieTight = pow(max(sunCos, 0.0), 32.0) * (0.42 + uSunsetFactor * 0.45) * sunVis;
  float cloudAtten = 1.0 - uOvercastBlend * 0.80;
  skyCol += uSunGlowColor * (mieWide * 0.52 + mieTight * 0.65) * cloudAtten;

  float sunDisc = smoothstep(0.9986, 0.99965, sunCos) * sunVis * (1.0 - uOvercastBlend * 0.92);
  float sunCorona = pow(max(sunCos, 0.0), 160.0) * sunVis * (1.0 - uOvercastBlend * 0.85);
  skyCol += uSunGlowColor * (sunDisc * 2.8 + sunCorona * 0.95);

  // 2. Twilight / Midnight Stars & Crescent Moon
  if (uStarVis > 0.02 && y > 0.03) {
    vec2 starUv = dir.xz / (y + 0.35) * 95.0;
    vec2 starCell = floor(starUv);
    vec2 starLocal = fract(starUv) - 0.5;
    float rnd = hash21(starCell);
    if (rnd > 0.968) {
      float d = length(starLocal);
      float twinkle = 0.65 + 0.35 * sin(uTime * (2.2 + rnd * 4.5) + rnd * 62.8);
      float starB = smoothstep(0.22, 0.02, d) * twinkle;
      float starMask = smoothstep(0.03, 0.28, y) * uStarVis * (1.0 - uCloudCover * 0.85);
      skyCol += vec3(0.84, 0.91, 1.0) * starB * starMask * 1.15;
    }
  }

  if (uMoonVis > 0.02 && y > 0.02) {
    vec3 moonDir = normalize(vec3(0.32, 0.38, -0.87));
    float moonCos = dot(dir, moonDir);
    float moonDisc = smoothstep(0.9991, 0.99955, moonCos);
    float moonHalo = pow(max(moonCos, 0.0), 48.0) * 0.32;
    float moonMask = uMoonVis * (1.0 - uCloudCover * 0.72);
    skyCol += vec3(0.76, 0.86, 1.0) * (moonDisc * 1.55 + moonHalo) * moonMask;
  }

  // 3. Drifting Multi-Layer Procedural Volumetric Clouds (visible inside mobile landscape camera!)
  if (uCloudsEnabled > 0.5 && y > 0.008) {
    float horizonFade = smoothstep(0.010, 0.052, y);
    vec2 windVec = vec2(uTime * uWindDrift * 0.022, -uTime * uWindDrift * 0.012);

    float lowAlt = mix(0.115, 0.085, uCloudCover);
    vec2 lowUv = projectCloudShell(dir, lowAlt) * uCumulusScale * 0.36 + windVec * 1.15;
    float lowNoise = fbm(lowUv, uQualityOctaves);
    float lowDetail = fbm(lowUv * 2.15 + vec2(4.2, -2.8) + windVec * 0.4, max(1.0, uQualityOctaves - 1.0));
    float lowShape = clamp(lowNoise * 0.76 + lowDetail * 0.24, 0.0, 1.0);
    float covBias = mix(0.10, -0.14, uCloudCover);
    float lowAlpha = smoothstep(uCumulusLow + covBias, uCumulusHigh + covBias * 0.5, lowShape) * uCumulusDensity;

    float deckAlpha = 0.0;
    float deckNoise = lowShape;
    if (uQualityLayers >= 1.5) {
      vec2 deckUv = projectCloudShell(dir, 0.165) * uDeckScale * 0.32 + windVec * 0.72 + vec2(3.1, -1.7);
      deckNoise = fbm(deckUv, uQualityOctaves);
      deckAlpha = smoothstep(uDeckLow + covBias * 0.7, uDeckHigh + covBias * 0.35, deckNoise) * uDeckDensity;
    }

    float cirrusAlpha = 0.0;
    if (uQualityLayers >= 2.5) {
      vec2 cirUv = projectCloudShell(dir, 0.24) * uCirrusScale * 0.28 + windVec * 0.42;
      cirUv.x *= 1.55;
      float cirNoise = fbm(cirUv, 3.0);
      cirrusAlpha = smoothstep(uCirrusLow, uCirrusHigh, cirNoise) * uCirrusDensity;
    }

    float combinedAlpha = clamp(
      max(lowAlpha, deckAlpha * 0.88) + cirrusAlpha * 0.35 * (1.0 - lowAlpha),
      0.0,
      0.96
    );
    float dramBoost = 1.0 + uSunsetFactor * 0.24 + uOvercastBlend * 0.20;
    combinedAlpha = clamp(combinedAlpha * dramBoost * horizonFade, 0.0, 0.96);

    if (combinedAlpha > 0.004) {
      vec2 sunStepUv = lowUv + sunDir.xz * 0.11;
      float sunOccluder = fbm(sunStepUv, min(uQualityOctaves, 2.0));
      float crestLight = clamp((lowShape - sunOccluder) * 2.4 + 0.58, 0.0, 1.0);
      float topLit = clamp(crestLight * 0.65 + smoothstep(0.18, 0.82, deckNoise) * 0.35, 0.0, 1.0);

      vec3 dayCrest = mix(vec3(1.06, 1.04, 1.01), vec3(0.70, 0.76, 0.84), uOvercastBlend * 0.72);
      vec3 sunsetCrest = mix(uSunGlowColor * 1.48, vec3(1.06, 0.56, 0.38), 0.36);
      vec3 twilightCrest = vec3(0.56, 0.40, 0.58);
      vec3 nightCrest = vec3(0.14, 0.21, 0.34);

      vec3 litCol = mix(dayCrest, sunsetCrest, clamp(uSunsetFactor * 0.92, 0.0, 1.0));
      litCol = mix(litCol, twilightCrest, clamp(uTwilightFactor * 0.70, 0.0, 1.0));
      litCol = mix(litCol, nightCrest, clamp(uNightFactor, 0.0, 1.0));

      vec3 dayBase = mix(vec3(0.56, 0.64, 0.76), vec3(0.26, 0.32, 0.40), uOvercastBlend * 0.85);
      vec3 sunsetBase = mix(vec3(0.32, 0.24, 0.40), vec3(0.54, 0.28, 0.32), 0.45);
      vec3 nightBase = vec3(0.035, 0.06, 0.11);

      vec3 baseCol = mix(dayBase, sunsetBase, clamp(uSunsetFactor * 0.85, 0.0, 1.0));
      baseCol = mix(baseCol, nightBase, clamp(uNightFactor, 0.0, 1.0));
      baseCol *= (1.0 - uUndersideDark * 0.44);

      vec3 cloudCol = mix(baseCol, litCol, smoothstep(0.14, 0.84, topLit));

      float edgeMask = (1.0 - combinedAlpha * 0.52) * smoothstep(0.08, 0.45, combinedAlpha);
      float silver = pow(max(sunCos, 0.0), 5.5) * uSilverLining * sunVis * edgeMask;
      cloudCol += uSunGlowColor * silver * (0.48 + uSunsetFactor * 0.65);

      // Gentle aerial blend only right near the very bottom horizon (y < 0.09) so mid-sky clouds stay vivid!
      float aerial = 1.0 - smoothstep(0.012, 0.092, y);
      cloudCol = mix(cloudCol, uFogColor, aerial * (0.32 + uRainIntensity * 0.22));

      skyCol = mix(skyCol, cloudCol, combinedAlpha);
    }
  }

  // 4. Restrained Overcast Wash
  if (uOvercastBlend > 0.01) {
    vec3 overcastTint = mix(uFogColor * 0.94, uFogColor * 0.66, uRainIntensity);
    skyCol = mix(skyCol, overcastTint, uOvercastBlend * (0.16 + 0.15 * (1.0 - up)));
  }

  // 5. Lower Hemisphere & Tight Horizon Fog Seam
  float belowH = smoothstep(0.008, -0.05, y);
  skyCol = mix(skyCol, uFogColor * 0.88, belowH);

  float fogTop = mix(0.022, 0.056, max(uRainIntensity, uOvercastBlend * 0.55));
  float fogBand = 1.0 - smoothstep(-0.012, fogTop, y);
  skyCol = mix(skyCol, uFogColor, fogBand * 0.82);

  gl_FragColor = vec4(max(skyCol, vec3(0.0)), 1.0);
}
`;

export function createPhysicalSky(parentScene: THREE.Scene, radius = 9.5): PhysicalSkyController {
  const geo = new THREE.SphereGeometry(radius, 32, 20);

  const uniforms: Record<string, THREE.IUniform> = {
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

    uCirrusScale: { value: 0.42 },
    uCirrusLow: { value: 0.46 },
    uCirrusHigh: { value: 0.84 },
    uCirrusDensity: { value: 0.44 },
    uDeckScale: { value: 0.56 },
    uDeckLow: { value: 0.50 },
    uDeckHigh: { value: 0.82 },
    uDeckDensity: { value: 0.48 },
    uCumulusScale: { value: 0.78 },
    uCumulusLow: { value: 0.48 },
    uCumulusHigh: { value: 0.80 },
    uCumulusDensity: { value: 0.58 },
    uOvercastBlend: { value: 0.04 },
    uUndersideDark: { value: 0.28 },
    uSilverLining: { value: 1.48 },
    uWindDrift: { value: 5.5 },
    uQualityLayers: { value: 2.0 },
    uQualityOctaves: { value: 3.0 },
  };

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

  return {
    mesh,
    material,
    setVisible(visible: boolean) {
      mesh.visible = visible;
    },
    setQuality(tier: 'low' | 'medium' | 'high' | string) {
      const budget = getCloudQualityBudget(tier);
      uniforms.uQualityLayers.value = budget.layers;
      uniforms.uQualityOctaves.value = budget.octaves;
    },
    setDynamicCloudsEnabled(enabled: boolean) {
      uniforms.uCloudsEnabled.value = enabled ? 1.0 : 0.0;
    },
    setEnvironment(
      tod: Phase1TimeOfDay | string,
      weather: Phase1WeatherMode | string
    ) {
      const safeTod = normalizePhase1TimeOfDay(tod);
      const safeWeather = normalizePhase1Weather(weather);
      const todPreset = getTimeOfDayPreset(safeTod);
      const wSpec = getWeatherAtmosphereSpec(safeWeather);
      const recipe = getCloudWeatherRecipe(safeWeather);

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
      uniforms.uWindDrift.value = wSpec.windSpeedMs;

      uniforms.uCirrusScale.value = recipe.highCirrus.scale;
      uniforms.uCirrusLow.value = recipe.highCirrus.thresholdLow;
      uniforms.uCirrusHigh.value = recipe.highCirrus.thresholdHigh;
      uniforms.uCirrusDensity.value = recipe.highCirrus.density;

      uniforms.uDeckScale.value = recipe.midDeck.scale;
      uniforms.uDeckLow.value = recipe.midDeck.thresholdLow;
      uniforms.uDeckHigh.value = recipe.midDeck.thresholdHigh;
      uniforms.uDeckDensity.value = recipe.midDeck.density;

      uniforms.uCumulusScale.value = recipe.lowCumulus.scale;
      uniforms.uCumulusLow.value = recipe.lowCumulus.thresholdLow;
      uniforms.uCumulusHigh.value = recipe.lowCumulus.thresholdHigh;
      uniforms.uCumulusDensity.value = recipe.lowCumulus.density;

      uniforms.uOvercastBlend.value = recipe.overcastBlend;
      uniforms.uUndersideDark.value = recipe.undersideDarkening;
      uniforms.uSilverLining.value = recipe.silverLiningGain;
    },
    update(_dt: number, elapsedSec: number, px: number, py: number, pz: number) {
      uniforms.uTime.value = elapsedSec;
      mesh.position.set(px, py, pz);
      if (parentScene.fog && 'color' in parentScene.fog) {
        (uniforms.uFogColor.value as THREE.Color).copy((parentScene.fog as THREE.FogExp2).color);
      }
    },
    dispose() {
      parentScene.remove(mesh);
      geo.dispose();
      material.dispose();
    },
  };
}
