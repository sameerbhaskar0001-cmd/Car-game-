import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// -----------------------------------------------------------------------------
// MODULE-LEVEL SINGLETON CACHE FOR SKETCHFAB VOLUMETRIC `cloud.glb`
// Loaded once across the entire app session; geometries & PNG maps are shared
// across all 6 tracks (City, Canyon, Coastal, Desert, Snow, Pine) with zero GC.
// -----------------------------------------------------------------------------
let _sharedCloudTemplatePromise = null;

export function loadSharedCloudGlbTemplate() {
  if (_sharedCloudTemplatePromise) return _sharedCloudTemplatePromise;

  _sharedCloudTemplatePromise = new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      '/models/env/cloud.glb',
      (gltf) => {
        try {
          const root = gltf?.scene;
          if (!root) {
            resolve(null);
            return;
          }
          root.updateMatrixWorld(true);

          const rawParts = [];
          let baseMap = null;
          let normalMap = null;
          const totalBox = new THREE.Box3();

          root.traverse((obj) => {
            if (!obj.isMesh || !obj.geometry) return;
            const g = obj.geometry.clone();
            g.applyMatrix4(obj.matrixWorld);
            g.computeBoundingBox();
            if (g.boundingBox) {
              totalBox.union(g.boundingBox);
            }
            const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
            if (srcMat) {
              if (!baseMap && srcMat.map) {
                baseMap = srcMat.map;
                baseMap.colorSpace = THREE.SRGBColorSpace;
                baseMap.needsUpdate = true;
              }
              if (!normalMap && srcMat.normalMap) {
                normalMap = srcMat.normalMap;
                normalMap.needsUpdate = true;
              }
            }
            rawParts.push(g);
          });

          if (rawParts.length === 0 || totalBox.isEmpty()) {
            resolve(null);
            return;
          }

          const center = totalBox.getCenter(new THREE.Vector3());
          const size = totalBox.getSize(new THREE.Vector3());
          const normScale = 1.0 / Math.max(0.001, Math.max(size.x, size.z));

          const normalizedParts = rawParts.map((g) => {
            g.translate(-center.x, -center.y, -center.z);
            g.scale(normScale, normScale, normScale);
            if (!g.attributes.normal) g.computeVertexNormals();
            g.computeBoundingBox();
            g.computeBoundingSphere();
            return g;
          });

          const normHeight = size.y * normScale;
          resolve({
            parts: normalizedParts,
            baseMap,
            normalMap,
            normHeight,
            hasUv1: Boolean(normalizedParts[0]?.attributes?.uv1),
          });
        } catch (err) {
          console.warn('[AtmosphericSkyEngine] Failed normalizing cloud.glb:', err);
          resolve(null);
        }
      },
      undefined,
      (err) => {
        console.warn('[AtmosphericSkyEngine] Failed loading /models/env/cloud.glb:', err);
        resolve(null);
      }
    );
  });

  return _sharedCloudTemplatePromise;
}

/**
 * Dedicated Photorealistic Sky Dome + Real 3D Sketchfab Volumetric Clouds (`cloud.glb`) +
 * Sun/Moon + Crepuscular God-Rays Engine.
 *
 * Calibrated specifically for the 54° driving chase-camera viewport (`dir.y = 0.00..0.42`)
 * so Day, Sunset, Night, and Fog EACH look photographic, deep, and dramatic across all 6 tracks.
 */
export function createAtmosphericSkyEngine({
  worldUnitsPerMeter = 0.003388,
  baseGroundY = 0.0,
  biomeId = 'hw-city',
  initialPalette = null,
  initialTimeOfDay = 'day',
} = {}) {
  const WU = worldUnitsPerMeter;
  const isCity = biomeId === 'hw-city';
  const group = new THREE.Group();
  group.name = `AtmosphericSkyEngine_${biomeId}`;

  const disposableGeos = [];
  const disposableMats = [];
  let isDisposed = false;

  const pal0 = initialPalette || {
    zenith: 0x1652b8,
    mid: 0x4e96e0,
    horizon: 0xd0e4f4,
    fogColor: 0xc5dcf2,
    sunGlow: 0xfff6e5,
    cloudCol: 0xf8fbff,
    sunDir: [0.32, 0.25, -0.91],
    cloudCover: 0.45,
    mistStrength: 0.24,
  };

  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(0x0f449e) },
    uUpperMidColor: { value: new THREE.Color(0x3a84d6) },
    uLowerBeltColor: { value: new THREE.Color(0x8bc2ee) },
    uHorizonColor: { value: new THREE.Color(0xd6e8f6) },
    uFogColor: { value: new THREE.Color(pal0.fogColor ?? 0xc5dcf2) },
    uSunGlowColor: { value: new THREE.Color(0xfff4dc) },
    uCirrusColor: { value: new THREE.Color(0xf6f9fc) },
    uSunDir: { value: new THREE.Vector3(...(pal0.sunDir || [0.32, 0.25, -0.91])).normalize() },
    uTime: { value: 0.0 },
    uStarStrength: { value: 0.0 },
    uMoonStrength: { value: 0.0 },
    uSunDiskStrength: { value: 1.0 },
    uGodRayStrength: { value: 0.92 },
    uSunsetFactor: { value: 0.0 },
    uFogFactor: { value: 0.0 },
    uCirrusStrength: { value: 0.48 },
    uCitySkylineStrength: { value: isCity ? 1.0 : 0.0 },
  };

  // ---------------------------------------------------------------------------
  // 1. 360° PHOTOGRAPHIC ATMOSPHERIC SKY DOME (Calibrated for y = 0.00..0.44!)
  // ---------------------------------------------------------------------------
  const SKY_RADIUS = 6.4;
  const skyGeo = new THREE.SphereGeometry(SKY_RADIUS, 48, 32);
  disposableGeos.push(skyGeo);

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uUpperMidColor;
      uniform vec3 uLowerBeltColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform vec3 uSunGlowColor;
      uniform vec3 uCirrusColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uStarStrength;
      uniform float uMoonStrength;
      uniform float uSunDiskStrength;
      uniform float uGodRayStrength;
      uniform float uSunsetFactor;
      uniform float uFogFactor;
      uniform float uCirrusStrength;
      uniform float uCitySkylineStrength;

      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      const mat2 M_ROT = mat2(0.80, -0.60, 0.60, 0.80);

      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = M_ROT * p * 2.04 + vec2(19.1, 13.7);
          a *= 0.49;
        }
        return v;
      }

      vec2 projectHighSky(vec3 dir, float h) {
        float y = max(dir.y, 0.02);
        const float EARTH_R = 14.0;
        float t = sqrt(EARTH_R * EARTH_R * y * y + 2.0 * EARTH_R * h + h * h) - EARTH_R * y;
        return dir.xz * t;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sDir = normalize(uSunDir);
        float y = clamp(dir.y, 0.0, 1.0);
        float sunDot = dot(dir, sDir);
        float sunCos = max(0.0, sunDot);

        // ---------------------------------------------------------------------
        // 1. 4-BAND VIEWPORT-CALIBRATED PHOTOGRAPHIC SKY GRADIENT
        //    Maps horizon -> lower belt -> upper sky -> rich deep zenith cleanly
        //    within the actual driving windshield (dir.y = 0.00..0.44)!
        // ---------------------------------------------------------------------
        vec3 skyCol = mix(uHorizonColor, uLowerBeltColor, smoothstep(0.00, 0.11, y));
        skyCol = mix(skyCol, uUpperMidColor, smoothstep(0.09, 0.24, y));
        skyCol = mix(skyCol, uZenithColor, smoothstep(0.20, 0.48, y));

        // Azimuthal solar-side glow (concentrates warm twilight glow ONLY toward the sun,
        // keeping the opposite sky crisp cool indigo/blue!)
        vec2 horizDir = normalize(vec2(dir.x, dir.z) + vec2(1e-5));
        vec2 sunHoriz = normalize(vec2(sDir.x, sDir.z) + vec2(1e-5));
        float sunSide = smoothstep(-0.35, 0.96, dot(horizDir, sunHoriz));

        // Sunset atmospheric twilight belt (luminous peach-gold glow right along sun horizon)
        if (uSunsetFactor > 0.01) {
          float beltLow = exp(-y * 13.5) * sunSide;
          float beltRose = exp(-pow((y - 0.095) * 9.5, 2.0)) * (0.45 + 0.55 * sunSide);
          skyCol += vec3(1.05, 0.52, 0.24) * beltLow * 0.55 * uSunsetFactor;
          skyCol += vec3(0.82, 0.34, 0.44) * beltRose * 0.28 * uSunsetFactor;
          // Deepen opposite-side twilight into crisp cool evening cobalt
          float antiSun = smoothstep(0.2, -0.85, dot(horizDir, sunHoriz));
          skyCol = mix(skyCol, skyCol * vec3(0.76, 0.84, 1.15), antiSun * 0.42 * uSunsetFactor);
        }

        // Day Rayleigh vibrancy boost near horizon & solar scattering
        float mieSoft = pow(sunCos, 5.5) * (0.28 + 0.34 * uSunsetFactor);
        float mieTight = pow(sunCos, 36.0) * (0.55 + 0.45 * uSunsetFactor);
        float mieCore = pow(sunCos, 220.0) * 1.15;
        float fogDamp = 1.0 - uFogFactor * 0.52;
        skyCol += uSunGlowColor * (mieSoft + mieTight + mieCore) * fogDamp * uSunDiskStrength;

        // Soft luminous sun-break glow in Fog mode so the foggy sky has real depth & direction
        if (uFogFactor > 0.01) {
          float mistGlow = pow(sunCos, 4.0) * 0.26 + pow(sunCos, 22.0) * 0.38;
          skyCol += uSunGlowColor * mistGlow * uFogFactor;
        }

        // ---------------------------------------------------------------------
        // 2. CRISP HDR SOLAR DISC (Day / Sunset / Veiled Fog) OR CRATERED FULL MOON (Night)
        // ---------------------------------------------------------------------
        if (uSunDiskStrength > 0.01) {
          float sunEdge = smoothstep(0.99905, 0.99968, sunDot);
          float limb = pow(clamp((sunDot - 0.99905) / (1.0 - 0.99905), 0.0, 1.0), 0.38);
          vec3 discCol = mix(uSunGlowColor, vec3(1.0, 0.99, 0.96), 0.72);
          float discPower = mix(4.8, 1.4, uFogFactor);
          skyCol += discCol * sunEdge * (0.68 + 0.32 * limb) * discPower * uSunDiskStrength;
        }

        if (uMoonStrength > 0.01) {
          // Luminous silver-blue lunar aureole
          float moonAura = (pow(sunCos, 12.0) * 0.16 + pow(sunCos, 80.0) * 0.38 + pow(sunCos, 320.0) * 0.45) * uMoonStrength;
          skyCol += vec3(0.54, 0.74, 1.0) * moonAura;

          // Crisp large photographic Moon disc with procedural maria & crater relief
          float moonEdge = smoothstep(0.99875, 0.99918, sunDot);
          if (moonEdge > 0.001) {
            vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), sDir));
            vec3 mUp = cross(sDir, mRight);
            vec2 mUv = vec2(dot(dir - sDir, mRight), dot(dir - sDir, mUp)) * 36.0;
            float maria = fbm4(mUv * 1.35 + vec2(1.8, 3.7));
            float craters = vnoise(mUv * 4.6);
            float rimShade = smoothstep(1.0, 0.25, length(mUv) * 0.55);
            float moonTex = mix(0.64, 1.06, smoothstep(0.34, 0.70, maria)) * (0.90 + 0.10 * craters) * (0.76 + 0.24 * rimShade);
            vec3 moonCol = vec3(0.92, 0.96, 1.0) * moonTex * 2.5;
            skyCol = mix(skyCol, moonCol, moonEdge * uMoonStrength);
          }
        }

        // ---------------------------------------------------------------------
        // 3. CRYSTAL-CLEAR NIGHT STARFIELD + MILKY WAY RIBBON (Visible down to y = 0.04!)
        // ---------------------------------------------------------------------
        if (uStarStrength > 0.01 && y > 0.03) {
          float elevMask = smoothstep(0.03, 0.16, y);

          // Rich tilted Milky Way band arching visibly across the night windshield
          float mwCoord = dir.x * 0.56 + dir.y * 0.54 - dir.z * 0.62 - 0.10;
          float mwBand = exp(-mwCoord * mwCoord * 14.0);
          float mwDust = fbm4(dir.xz / (y + 0.42) * 3.6 + vec2(4.2, 1.7));
          float mwRift = smoothstep(0.42, 0.78, fbm4(dir.xz / (y + 0.42) * 7.2 + vec2(9.1, 2.4)));
          vec3 mwColor = mix(vec3(0.14, 0.22, 0.40), vec3(0.28, 0.36, 0.58), mwDust);
          skyCol += mwColor * mwBand * smoothstep(0.28, 0.74, mwDust) * (1.0 - mwRift * 0.45) * 0.55 * uStarStrength * elevMask;

          // Tier 1: Bright hero constellation stars (sapphire-white & warm gold)
          vec2 uvA = dir.xz / (y + 0.26) * 115.0;
          vec2 cellA = floor(uvA);
          vec2 fA = fract(uvA) - 0.5;
          float rA = hash21(cellA);
          if (rA > 0.986) {
            vec2 offA = vec2(hash21(cellA + 13.7) - 0.5, hash21(cellA + 41.3) - 0.5) * 0.56;
            float dA = length(fA - offA);
            float coreA = smoothstep(0.20, 0.0, dA);
            float twinkleA = 0.70 + 0.30 * sin(uTime * (2.0 + fract(rA * 71.0) * 2.8) + rA * 120.0);
            vec3 tintA = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.90, 0.74), fract(rA * 37.0));
            skyCol += tintA * coreA * twinkleA * 1.95 * uStarStrength * elevMask;
          }

          // Tier 2: Crisp medium background stars
          vec2 uvB = dir.xz / (y + 0.30) * 235.0;
          vec2 cellB = floor(uvB);
          vec2 fB = fract(uvB) - 0.5;
          float rB = hash21(cellB + 91.1);
          if (rB > 0.985) {
            float dB = length(fB);
            float coreB = smoothstep(0.32, 0.0, dB);
            float twinkleB = 0.72 + 0.28 * sin(uTime * 1.7 + rB * 80.0);
            skyCol += vec3(0.80, 0.88, 1.0) * coreB * 0.95 * twinkleB * uStarStrength * elevMask;
          }

          // Tier 3: Fine dense stardust sparkle
          vec2 uvC = dir.xz / (y + 0.34) * 390.0;
          float rC = hash21(floor(uvC) + 211.7);
          if (rC > 0.992) {
            skyCol += vec3(0.70, 0.80, 0.96) * 0.48 * uStarStrength * elevMask;
          }
        }

        // ---------------------------------------------------------------------
        // 4. DELICATE HIGH-ALTITUDE WISPY CIRRUS VEILS (Subtle atmospheric depth
        //    behind the real 3D Sketchfab cloud.glb volumetric cumulus clusters!)
        // ---------------------------------------------------------------------
        if (uCirrusStrength > 0.01 && y > 0.04) {
          vec2 windCirrus = vec2(uTime * 0.0045, -uTime * 0.0026);
          vec2 cUv = projectHighSky(dir, 1.85) * 0.22 + windCirrus;
          vec2 stretched = vec2(cUv.x * 2.1 + cUv.y * 0.55, cUv.y * 0.45 - cUv.x * 0.25);
          float cWarp = fbm4(stretched * 0.85);
          float cN = fbm4(stretched * 1.75 + vec2(cWarp * 0.85, -cWarp * 0.38));
          float cirrusMask = smoothstep(0.58, 0.86, cN)
            * smoothstep(0.04, 0.16, y)
            * (1.0 - smoothstep(0.68, 0.96, y))
            * uCirrusStrength;

          vec3 cCol = mix(uCirrusColor, uSunGlowColor, 0.18 + 0.42 * uSunsetFactor + pow(sunCos, 4.0) * 0.26);
          skyCol = mix(skyCol, cCol, cirrusMask * 0.34);
        }

        // ---------------------------------------------------------------------
        // 5. SWEEPING RADIANT CREPUSCULAR SUN RAYS ("GOD-RAYS" FANNING FROM SUN!)
        // ---------------------------------------------------------------------
        if (uGodRayStrength > 0.01 && sunDot > 0.16 && dir.y > -0.01) {
          vec3 rAxis = normalize(cross(vec3(0.0, 1.0, 0.0), sDir));
          vec3 uAxis = cross(sDir, rAxis);
          vec2 relSun = vec2(dot(dir, rAxis), dot(dir, uAxis));
          float rayAngle = atan(relSun.y, relSun.x);

          // Multi-frequency organic sun-ray fan shafts breathing gently with drifting clouds
          float b1 = 0.5 + 0.5 * sin(rayAngle * 9.0 + uTime * 0.11);
          float b2 = 0.5 + 0.5 * sin(rayAngle * 17.0 - uTime * 0.08 + 1.6);
          float b3 = 0.5 + 0.5 * cos(rayAngle * 29.0 + uTime * 0.05 + 0.9);
          float shafts = pow(b1, 1.8) * 0.48 + pow(b2, 2.2) * 0.34 + pow(b3, 2.6) * 0.18;

          // Subtle radial noise modulation so rays shimmer naturally as clouds pass
          float cloudMod = 0.65 + 0.35 * vnoise(vec2(rayAngle * 4.5 + uTime * 0.06, sunDot * 3.0));
          float coneMask = pow(smoothstep(0.20, 0.992, sunDot), 2.1);
          float elevMask = smoothstep(-0.01, 0.07, dir.y) * (1.0 - smoothstep(0.62, 0.92, dir.y));

          float rayLum = shafts * cloudMod * coneMask * elevMask * uGodRayStrength;
          vec3 rayCol = mix(uSunGlowColor, vec3(1.0, 0.96, 0.86), 0.36);
          skyCol += rayCol * rayLum * (0.42 + 0.38 * uSunsetFactor);
        }

        // ---------------------------------------------------------------------
        // 6. DISTANT METROPOLITAN HORIZON SILHOUETTE (hw-city ONLY!)
        // ---------------------------------------------------------------------
        if (uCitySkylineStrength > 0.01 && dir.y > -0.02 && dir.y < 0.12) {
          float az = atan(dir.z, dir.x);
          float bin1 = floor(az * 34.0);
          float bin2 = floor(az * 68.0 + 7.0);
          float h1 = hash21(vec2(bin1, 3.1));
          float h2 = hash21(vec2(bin2, 9.7));
          float towerH1 = (h1 > 0.32 ? (0.016 + pow(h1, 2.2) * 0.064) : 0.010);
          float towerH2 = (h2 > 0.44 ? (0.012 + pow(h2, 2.6) * 0.048) : 0.007);
          float skylineH = max(towerH1, towerH2);

          float inBuilding = 1.0 - smoothstep(skylineH - 0.002, skylineH + 0.0015, dir.y);
          if (inBuilding > 0.001) {
            vec3 bldgBase = mix(uFogColor * 0.66, uUpperMidColor * 0.38, 0.45);
            bldgBase = mix(bldgBase, vec3(0.03, 0.06, 0.13), uStarStrength * 0.88);
            bldgBase = mix(bldgBase, vec3(0.18, 0.14, 0.24), uSunsetFactor * 0.55);

            float nightGlowMask = max(uStarStrength, uSunsetFactor * 0.55);
            if (nightGlowMask > 0.05 && dir.y > 0.006) {
              vec2 wCell = floor(vec2(az * 260.0, dir.y * 420.0));
              float wRand = hash21(wCell + vec2(bin1, 1.0));
              if (wRand > 0.76) {
                vec3 wCol = mix(vec3(1.0, 0.86, 0.56), vec3(0.74, 0.88, 1.0), step(0.91, wRand));
                bldgBase += wCol * nightGlowMask * 0.75 * smoothstep(0.005, 0.022, dir.y);
              }
            }

            float bldgFogFade = smoothstep(0.0, 0.032, dir.y) * (1.0 - uFogFactor * 0.58);
            skyCol = mix(skyCol, bldgBase, inBuilding * bldgFogFade * 0.88 * uCitySkylineStrength);
          }
        }

        // ---------------------------------------------------------------------
        // 7. CLEAN THIN HORIZON LOCK TO SCENE FogExp2 (Never swallows upper sky!)
        // ---------------------------------------------------------------------
        float fogTop = mix(0.045, 0.125, uFogFactor);
        float fogBand = 1.0 - smoothstep(-0.015, fogTop, dir.y);
        skyCol = mix(skyCol, uFogColor, clamp(fogBand * (0.94 - uStarStrength * 0.22), 0.0, 1.0));

        gl_FragColor = vec4(skyCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  disposableMats.push(skyMat);

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'VolumetricAtmosphericSkyDome';
  skyDome.renderOrder = -12;
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // ---------------------------------------------------------------------------
  // 2. REAL 3D SKETCHFAB VOLUMETRIC CUMULUS CLOUDS (`cloud.glb`)
  //    8 massive instanced 3D cloud clusters (only 2 draw calls!) using the real
  //    alpha puff map + normal map from `cloud.glb` with custom wrapped volumetric
  //    sunlight, Henyey-Greenstein silver lining, cool undersides & sunset rim fire!
  // ---------------------------------------------------------------------------
  const cloudUniforms = {
    uBaseMap: { value: null },
    uNormalMap: { value: null },
    uHasNormalMap: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(...(pal0.sunDir || [0.32, 0.25, -0.91])).normalize() },
    uSunLightColor: { value: new THREE.Color(0xfff9ee) },
    uCloudTopColor: { value: new THREE.Color(0xffffff) },
    uCloudShadowColor: { value: new THREE.Color(0x7c9bc4) },
    uSunsetRimColor: { value: new THREE.Color(0xff9c66) },
    uFogColor: { value: new THREE.Color(pal0.fogColor ?? 0xc5dcf2) },
    uOpacity: { value: 0.56 },
    uSilverLining: { value: 0.85 },
    uSunsetFactor: { value: 0.0 },
    uNightFactor: { value: 0.0 },
    uFogFactor: { value: 0.0 },
  };

  const cloudRigGroup = new THREE.Group();
  cloudRigGroup.name = 'Real3DCloudGlbRig';
  group.add(cloudRigGroup);

  // 8 artistically composed hero 3D volumetric cloud clusters framing the 360° driving panorama
  // (Weighted toward -Z forward driving view at y = 0.11..0.32 so every cluster reads crisply!)
  const cloudPlacements = [
    // Forward-left majestic hero cumulus
    { xM: -310, yM: 175, zM: -760, sxM: 340, syM: 215, szM: 260, ry: 0.42, driftSpeed: 2.2, phase: 0.0 },
    // Forward-right hero cumulus partially framing the Sun for real silver-lining god-rays!
    { xM: 255, yM: 185, zM: -720, sxM: 320, syM: 205, szM: 250, ry: -0.65, driftSpeed: 1.9, phase: 1.3 },
    // Center-far towering cumulus bank on the forward horizon
    { xM: -40, yM: 195, zM: -1080, sxM: 430, syM: 245, szM: 310, ry: 1.15, driftSpeed: 1.5, phase: 2.7 },
    // Far-left horizon cumulus ridge
    { xM: -640, yM: 165, zM: -880, sxM: 390, syM: 210, szM: 280, ry: 2.05, driftSpeed: 1.8, phase: 0.8 },
    // Far-right horizon cumulus ridge
    { xM: 610, yM: 170, zM: -900, sxM: 380, syM: 215, szM: 285, ry: -1.80, driftSpeed: 2.0, phase: 3.4 },
    // High upper-left drifting cumulus crown
    { xM: -180, yM: 265, zM: -540, sxM: 270, syM: 165, szM: 210, ry: 2.75, driftSpeed: 2.6, phase: 4.1 },
    // High upper-right drifting cumulus crown
    { xM: 380, yM: 255, zM: -480, sxM: 265, syM: 160, szM: 205, ry: 0.95, driftSpeed: 2.4, phase: 5.2 },
    // Rear horizon cumulus bank (for rear-view / orbit showcase)
    { xM: 80, yM: 180, zM: 760, sxM: 380, syM: 210, szM: 275, ry: -2.55, driftSpeed: 1.7, phase: 1.9 },
  ];

  const cloudInstancedMeshes = [];
  let cloudHeightScaleMult = 1.0;
  let cloudAltitudeMult = 1.0;
  const _cDummyPos = new THREE.Vector3();
  const _cDummyQuat = new THREE.Quaternion();
  const _cDummyEuler = new THREE.Euler();
  const _cDummyScale = new THREE.Vector3();
  const _cDummyMat = new THREE.Matrix4();

  function syncCloudInstanceMatrices(elapsedTime = 0) {
    if (cloudInstancedMeshes.length === 0) return;
    for (let i = 0; i < cloudPlacements.length; i++) {
      const c = cloudPlacements[i];
      // Subtle seamless lateral wind drift (gentle oscillation + slow wrap so clouds stay well-framed!)
      const driftX = Math.sin(elapsedTime * 0.018 * c.driftSpeed + c.phase) * 38.0;
      const driftZ = Math.cos(elapsedTime * 0.014 * c.driftSpeed + c.phase) * 18.0;
      _cDummyPos.set(
        (c.xM + driftX) * WU,
        c.yM * cloudAltitudeMult * WU,
        (c.zM + driftZ) * WU
      );
      _cDummyEuler.set(0, c.ry + Math.sin(elapsedTime * 0.008 + c.phase) * 0.04, 0);
      _cDummyQuat.setFromEuler(_cDummyEuler);
      _cDummyScale.set(
        c.sxM * WU,
        c.syM * cloudHeightScaleMult * WU,
        c.szM * WU
      );
      _cDummyMat.compose(_cDummyPos, _cDummyQuat, _cDummyScale);
      for (let m = 0; m < cloudInstancedMeshes.length; m++) {
        cloudInstancedMeshes[m].setMatrixAt(i, _cDummyMat);
      }
    }
    for (let m = 0; m < cloudInstancedMeshes.length; m++) {
      cloudInstancedMeshes[m].instanceMatrix.needsUpdate = true;
    }
  }

  // Kick off async shared load of real 3D `cloud.glb`
  loadSharedCloudGlbTemplate().then((tpl) => {
    if (isDisposed || !tpl || !tpl.parts || tpl.parts.length === 0) return;

    cloudUniforms.uBaseMap.value = tpl.baseMap;
    cloudUniforms.uNormalMap.value = tpl.normalMap;
    cloudUniforms.uHasNormalMap.value = tpl.normalMap ? 1.0 : 0.0;

    const uv1Decl = tpl.hasUv1 ? 'attribute vec2 uv1;' : '';
    const uv1Assign = tpl.hasUv1 ? 'vUv1 = uv1;' : 'vUv1 = uv;';

    const cloudMat = new THREE.ShaderMaterial({
      uniforms: cloudUniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: /* glsl */ `
        ${uv1Decl}
        varying vec2 vUv;
        varying vec2 vUv1;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vLocalHeight;
        varying float vRadialEdge;

        void main() {
          vUv = uv;
          ${uv1Assign}
          // Normalized height inside the 3D cloud cluster (-0.5 base -> +0.5 crown)
          vLocalHeight = clamp((position.y + 0.30) / 0.62, 0.0, 1.0);
          vRadialEdge = clamp(length(position.xz) * 1.85, 0.0, 1.0);

          vec4 localPos = vec4(position, 1.0);
          vec3 localNormal = normal;
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNormal = mat3(instanceMatrix) * localNormal;
          #endif

          vec4 wp = modelMatrix * localPos;
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uBaseMap;
        uniform sampler2D uNormalMap;
        uniform float uHasNormalMap;
        uniform vec3 uSunDir;
        uniform vec3 uSunLightColor;
        uniform vec3 uCloudTopColor;
        uniform vec3 uCloudShadowColor;
        uniform vec3 uSunsetRimColor;
        uniform vec3 uFogColor;
        uniform float uOpacity;
        uniform float uSilverLining;
        uniform float uSunsetFactor;
        uniform float uNightFactor;
        uniform float uFogFactor;

        varying vec2 vUv;
        varying vec2 vUv1;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vLocalHeight;
        varying float vRadialEdge;

        void main() {
          vec4 texel = texture2D(uBaseMap, vUv);
          float alpha = texel.a * uOpacity;
          if (alpha < 0.015) discard;

          vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
          // Blend subtle surface puff normal perturbation from cloud.glb's normal texture
          if (uHasNormalMap > 0.5) {
            vec3 nMap = texture2D(uNormalMap, vUv1).xyz * 2.0 - 1.0;
            N = normalize(N + vec3(nMap.x, nMap.y, nMap.z * 0.35) * 0.42);
          }

          vec3 sDir = normalize(uSunDir);
          vec3 viewDir = normalize(vWorldPos - cameraPosition);

          // 1. Soft wrapped volumetric sunlight + vertical crown-to-belly ambient occlusion
          float ndotl = dot(N, sDir);
          float wrapLight = clamp((ndotl + 0.68) / 1.68, 0.0, 1.0);
          // Mix normal wrap lighting with vertical cloud height so tops are bright & bellies softly shaded
          float litFactor = clamp(mix(vLocalHeight * 0.88 + 0.12, wrapLight, 0.58), 0.0, 1.0);
          // Incorporate subtle baked puff shading from cloud.glb albedo luminance
          float puffLuma = mix(0.84, 1.12, clamp(dot(texel.rgb, vec3(0.333)), 0.0, 1.0));

          vec3 baseCol = mix(uCloudShadowColor, uCloudTopColor, smoothstep(0.06, 0.94, litFactor));
          baseCol *= puffLuma;

          // 2. Henyey-Greenstein forward-scattered Silver Lining when backlit by Sun or Moon!
          float sunAlign = max(0.0, dot(viewDir, sDir));
          float forwardScatter = pow(sunAlign, 4.5) * 0.42 + pow(sunAlign, 18.0) * 0.85;
          float rimMask = mix(0.55, 1.25, vRadialEdge) * (1.0 - texel.a * 0.42);
          baseCol += uSunLightColor * forwardScatter * rimMask * uSilverLining;

          // 3. Sunset low-sun underside fire (illuminates cloud bellies warm rose-gold while tops cool to twilight!)
          if (uSunsetFactor > 0.01) {
            float underLit = (1.0 - smoothstep(0.15, 0.85, vLocalHeight)) * (0.45 + 0.55 * sunAlign);
            float sunEdge = smoothstep(0.25, 0.92, wrapLight) * (0.4 + 0.6 * sunAlign);
            baseCol += uSunsetRimColor * (underLit * 0.58 + sunEdge * 0.46) * uSunsetFactor;
          }

          // 4. Night moonlit silver rim
          if (uNightFactor > 0.01) {
            float moonRim = pow(sunAlign, 6.0) * 0.55 * rimMask;
            baseCol += vec3(0.56, 0.74, 1.0) * moonRim * uNightFactor;
          }

          // 5. Gentle atmospheric perspective blending toward horizon fog so 3D clouds sit naturally in the sky
          float camDist = length(vWorldPos - cameraPosition);
          float aerialMix = smoothstep(2.4, 5.2, camDist) * (0.28 + 0.42 * uFogFactor);
          baseCol = mix(baseCol, uFogColor, clamp(aerialMix, 0.0, 0.72));

          gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.92));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    disposableMats.push(cloudMat);

    for (let p = 0; p < tpl.parts.length; p++) {
      const inst = new THREE.InstancedMesh(tpl.parts[p], cloudMat, cloudPlacements.length);
      inst.name = `VolumetricCloudGlb_${p}`;
      inst.renderOrder = -6;
      inst.frustumCulled = false;
      cloudRigGroup.add(inst);
      cloudInstancedMeshes.push(inst);
    }

    syncCloudInstanceMatrices(skyUniforms.uTime.value);
  });

  // ---------------------------------------------------------------------------
  // 3. DEPTH-TESTED OPTICAL SOLAR BLOOM + 6-POINT DIFFRACTION & ANAMORPHIC GLINT
  // ---------------------------------------------------------------------------
  const flareUniforms = {
    uColor: { value: new THREE.Color(0xfff4dc) },
    uIntensity: { value: 0.78 },
    uAnamorphic: { value: 0.52 },
    uTime: { value: 0.0 },
  };
  const flareGeo = new THREE.PlaneGeometry(2.8, 2.8);
  disposableGeos.push(flareGeo);

  const flareMat = new THREE.ShaderMaterial({
    uniforms: flareUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += position.xy;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uAnamorphic;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 1.0 || uIntensity <= 0.005) discard;

        float softHalo = exp(-r * 3.8) * 0.56 + exp(-r * 11.5) * 0.64;
        float edgeMask = smoothstep(1.0, 0.18, r);

        float ang = atan(vUv.y, vUv.x);
        float star6 = pow(abs(cos(ang * 3.0 + 0.26)), 14.0) * exp(-r * 4.8) * 0.42;
        float star12 = pow(abs(cos(ang * 6.0 - 0.12)), 22.0) * exp(-r * 6.4) * 0.22;
        float anamH = exp(-abs(vUv.y) * 28.0) * exp(-abs(vUv.x) * 2.4) * 0.34 * uAnamorphic;

        float lum = (softHalo + star6 + star12 + anamH) * edgeMask * uIntensity;
        vec3 col = mix(uColor, vec3(1.0, 0.99, 0.96), clamp(exp(-r * 9.0), 0.0, 1.0));
        gl_FragColor = vec4(col * lum, clamp(lum, 0.0, 1.0));
      }
    `,
  });
  disposableMats.push(flareMat);

  const sunFlareMesh = new THREE.Mesh(flareGeo, flareMat);
  sunFlareMesh.name = 'OpticalSunLensFlare';
  sunFlareMesh.renderOrder = 4;
  sunFlareMesh.frustumCulled = false;
  group.add(sunFlareMesh);

  // ---------------------------------------------------------------------------
  // 4. 3D WORLD-SPACE VOLUMETRIC DIAGONAL SUN-RAY SHAFTS
  // ---------------------------------------------------------------------------
  const shaftUniforms = {
    uColor: { value: new THREE.Color(0xfff3d8) },
    uIntensity: { value: 0.095 },
    uTime: { value: 0.0 },
  };

  const shaftMat = new THREE.ShaderMaterial({
    uniforms: shaftUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        if (uIntensity <= 0.002) discard;
        float edgeX = smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.28, vUv.x);
        float edgeY = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
        float heightGrad = mix(0.28, 1.0, smoothstep(0.0, 0.85, vUv.y));

        float s1 = 0.5 + 0.5 * sin(vUv.x * 18.85 + uTime * 0.22);
        float s2 = 0.5 + 0.5 * sin(vUv.x * 37.70 - uTime * 0.14 + 1.9);
        float s3 = 0.5 + 0.5 * sin(vUv.x * 62.83 + 0.8);
        float bands = pow(s1, 1.8) * 0.54 + pow(s2, 2.2) * 0.30 + pow(s3, 2.6) * 0.16;
        float facing = pow(abs(dot(vNormalView, vViewDir)), 0.75);

        float alpha = edgeX * edgeY * heightGrad * (0.30 + 0.70 * bands) * facing * uIntensity;
        gl_FragColor = vec4(uColor * alpha, clamp(alpha, 0.0, 0.42));
      }
    `,
  });
  disposableMats.push(shaftMat);

  const shaftGroup = new THREE.Group();
  shaftGroup.name = 'VolumetricDiagonalSunShafts';
  const shaftGeo = new THREE.PlaneGeometry(1.0, 1.0);
  disposableGeos.push(shaftGeo);

  const shaftSpecs = [
    { xOffM: -26, yM: 58, zM: -115, wM: 76, hM: 120 },
    { xOffM: 18, yM: 64, zM: -180, wM: 88, hM: 135 },
    { xOffM: -14, yM: 70, zM: -250, wM: 98, hM: 148 },
    { xOffM: 28, yM: 76, zM: -325, wM: 108, hM: 162 },
    { xOffM: -22, yM: 82, zM: -410, wM: 120, hM: 175 },
    { xOffM: 12, yM: 88, zM: -495, wM: 132, hM: 190 },
    { xOffM: -6, yM: 94, zM: -580, wM: 144, hM: 205 },
  ];

  const shaftMeshes = [];
  for (let i = 0; i < shaftSpecs.length; i++) {
    const sp = shaftSpecs[i];
    const m = new THREE.Mesh(shaftGeo, shaftMat);
    m.scale.set(sp.wM * WU, sp.hM * WU, 1);
    m.renderOrder = 3;
    m.frustumCulled = false;
    m.userData.spec = sp;
    shaftGroup.add(m);
    shaftMeshes.push(m);
  }
  group.add(shaftGroup);

  const _sunDir = new THREE.Vector3(...(pal0.sunDir || [0.32, 0.25, -0.91])).normalize();

  function syncShaftOrientation() {
    const sunSignX = _sunDir.x >= 0 ? 1 : -1;
    const tiltZ = -THREE.MathUtils.clamp(Math.atan2(_sunDir.x, Math.max(0.22, _sunDir.y)), -0.92, 0.92);
    const xBias = sunSignX * 16.0;
    for (let i = 0; i < shaftMeshes.length; i++) {
      const m = shaftMeshes[i];
      const sp = m.userData.spec;
      m.position.set((sp.xOffM + xBias) * WU, sp.yM * WU, sp.zM * WU);
      m.rotation.set(0.08, 0.0, tiltZ);
    }
  }

  function applyPalette(pal, todKey = 'day') {
    if (!pal) return;
    const isNight = todKey === 'night';
    const isSunset = todKey === 'sunset';
    const isFog = todKey === 'dawn';

    // Keep sun/moon framed inside the visible driving windshield sky (y = 0.13..0.27)!
    if (Array.isArray(pal.sunDir) && pal.sunDir.length === 3) {
      _sunDir.set(pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]).normalize();
    }
    const clampedSunY = isSunset
      ? THREE.MathUtils.clamp(_sunDir.y, 0.12, 0.16)
      : isNight
        ? THREE.MathUtils.clamp(_sunDir.y, 0.20, 0.26)
        : isFog
          ? THREE.MathUtils.clamp(_sunDir.y, 0.19, 0.25)
          : THREE.MathUtils.clamp(_sunDir.y, 0.22, 0.28);
    const horizLen = Math.sqrt(Math.max(0.001, 1.0 - clampedSunY * clampedSunY));
    const curHoriz = Math.hypot(_sunDir.x, _sunDir.z) || 1.0;
    _sunDir.set((_sunDir.x / curHoriz) * horizLen, clampedSunY, (_sunDir.z / curHoriz) * horizLen).normalize();

    skyUniforms.uSunDir.value.copy(_sunDir);
    cloudUniforms.uSunDir.value.copy(_sunDir);
    skyUniforms.uFogColor.value.setHex(pal.fogColor ?? 0xc5dcf2);
    cloudUniforms.uFogColor.value.setHex(pal.fogColor ?? 0xc5dcf2);

    // Rich photographic 4-band sky colors explicitly calibrated for ACES Filmic & driving FOV
    if (isNight) {
      skyUniforms.uZenithColor.value.setHex(0x01040c);
      skyUniforms.uUpperMidColor.value.setHex(0x051026);
      skyUniforms.uLowerBeltColor.value.setHex(0x0d2144);
      skyUniforms.uHorizonColor.value.setHex(pal.horizon ?? 0x162a4c);
      skyUniforms.uSunGlowColor.value.setHex(0x9ec4f5);
      skyUniforms.uCirrusColor.value.setHex(0x1f365c);

      // Moonlit dark-navy clouds with cool silver-blue rim
      cloudUniforms.uCloudTopColor.value.setHex(0x304b76);
      cloudUniforms.uCloudShadowColor.value.setHex(0x0a1428);
      cloudUniforms.uSunLightColor.value.setHex(0x9ac0f2);
      cloudUniforms.uOpacity.value = 0.44;
      cloudUniforms.uSilverLining.value = 0.72;
      cloudHeightScaleMult = 0.92;
      cloudAltitudeMult = 1.06;
    } else if (isSunset) {
      // Dramatic Forza-style Twilight Sunset: velvety cobalt zenith -> violet dusk -> coral-rose -> golden horizon
      skyUniforms.uZenithColor.value.setHex(0x0c1942);
      skyUniforms.uUpperMidColor.value.setHex(0x32427a);
      skyUniforms.uLowerBeltColor.value.setHex(0xc87478);
      skyUniforms.uHorizonColor.value.setHex(0xf4b684);
      skyUniforms.uSunGlowColor.value.setHex(0xffe2a8);
      skyUniforms.uCirrusColor.value.setHex(0xf2baa0);

      // 3D clouds: warm champagne-peach sunlit edges + cool twilight purple-indigo shaded bellies
      cloudUniforms.uCloudTopColor.value.setHex(0xffe0c4);
      cloudUniforms.uCloudShadowColor.value.setHex(0x4a446c);
      cloudUniforms.uSunLightColor.value.setHex(0xffd28c);
      cloudUniforms.uSunsetRimColor.value.setHex(0xff945c);
      cloudUniforms.uOpacity.value = 0.56;
      cloudUniforms.uSilverLining.value = 1.15;
      cloudHeightScaleMult = 1.0;
      cloudAltitudeMult = 1.0;
    } else if (isFog) {
      // Moody layered Alpine/Coastal silver-blue mist (clear tonal depth from pale mist up to cool slate sky!)
      skyUniforms.uZenithColor.value.setHex(0x5d768e);
      skyUniforms.uUpperMidColor.value.setHex(0x8ea4b8);
      skyUniforms.uLowerBeltColor.value.setHex(0xb8c8d6);
      skyUniforms.uHorizonColor.value.setHex(pal.horizon ?? 0xd2dce4);
      skyUniforms.uSunGlowColor.value.setHex(0xf4f8fc);
      skyUniforms.uCirrusColor.value.setHex(0xd6e0e8);

      // Lower misty pearl-grey stratus/cumulus cloud banks hovering atmospherically in the fog
      cloudUniforms.uCloudTopColor.value.setHex(0xe8eff5);
      cloudUniforms.uCloudShadowColor.value.setHex(0x8899aa);
      cloudUniforms.uSunLightColor.value.setHex(0xf2f7fc);
      cloudUniforms.uOpacity.value = 0.52;
      cloudUniforms.uSilverLining.value = 0.55;
      cloudHeightScaleMult = 0.82;
      cloudAltitudeMult = 0.72;
    } else {
      // Crisp Radiant Photographic Daylight Sky (and soft snow-laden winter sky for `hw-snow`!)
      const isDesert = biomeId === 'hw-desert';
      const isSnow = biomeId === 'hw-snow';
      skyUniforms.uZenithColor.value.setHex(isSnow ? 0x4c749e : isDesert ? 0x0f4ba8 : 0x0c44a6);
      skyUniforms.uUpperMidColor.value.setHex(isSnow ? 0x8aaac6 : isDesert ? 0x448cd4 : 0x3282de);
      skyUniforms.uLowerBeltColor.value.setHex(isSnow ? 0xc2d5e6 : isDesert ? 0x9ec8e6 : 0x86c0ee);
      skyUniforms.uHorizonColor.value.setHex(isSnow ? 0xe4eef6 : isDesert ? 0xeadec8 : pal.horizon ?? 0xd8eaf8);
      skyUniforms.uSunGlowColor.value.setHex(isSnow ? 0xf6f9ff : 0xfff6e2);
      skyUniforms.uCirrusColor.value.setHex(isSnow ? 0xf2f7fc : 0xf8fbff);

      // Real 3D clouds: heavier soft wintry snow-clouds on `hw-snow`, sunlit cumulus on others!
      cloudUniforms.uCloudTopColor.value.setHex(isSnow ? 0xf7fbff : 0xffffff);
      cloudUniforms.uCloudShadowColor.value.setHex(isSnow ? 0x9ab0c8 : isDesert ? 0x8ca2bc : 0x7698c4);
      cloudUniforms.uSunLightColor.value.setHex(isSnow ? 0xf4f8ff : 0xfff7e6);
      cloudUniforms.uOpacity.value = isDesert ? 0.44 : isSnow ? 0.74 : 0.56;
      cloudUniforms.uSilverLining.value = isSnow ? 0.68 : 0.92;
      cloudHeightScaleMult = isSnow ? 1.12 : 1.04;
      cloudAltitudeMult = isSnow ? 0.88 : 1.0;
    }

    const isSnowDay = biomeId === 'hw-snow' && !isNight && !isSunset && !isFog;
    skyUniforms.uStarStrength.value = isNight ? 1.0 : 0.0;
    skyUniforms.uMoonStrength.value = isNight ? 1.0 : 0.0;
    skyUniforms.uSunDiskStrength.value = isNight ? 0.0 : isFog ? 0.42 : isSnowDay ? 0.72 : 1.0;
    skyUniforms.uSunsetFactor.value = isSunset ? 1.0 : 0.0;
    skyUniforms.uFogFactor.value = isFog ? 1.0 : 0.0;
    skyUniforms.uCirrusStrength.value = isFog ? 0.18 : isNight ? 0.24 : isSnowDay ? 0.72 : 0.46;

    cloudUniforms.uSunsetFactor.value = isSunset ? 1.0 : 0.0;
    cloudUniforms.uNightFactor.value = isNight ? 1.0 : 0.0;
    cloudUniforms.uFogFactor.value = isFog ? 1.0 : 0.0;

    const biomeRayMult =
      biomeId === 'hw-pine' || biomeId === 'hw-canyon'
        ? 1.15
        : biomeId === 'hw-coastal' || biomeId === 'hw-city'
          ? 1.02
          : 0.96;

    skyUniforms.uGodRayStrength.value = isNight
      ? 0.18
      : isSunset
        ? 1.18 * biomeRayMult
        : isFog
          ? 0.62 * biomeRayMult
          : 0.94 * biomeRayMult;

    // Optical solar lens flare & subtle anamorphic glint
    flareUniforms.uColor.value.copy(skyUniforms.uSunGlowColor.value);
    const flareActive = !isNight && _sunDir.y > 0.04;
    sunFlareMesh.visible = flareActive;
    flareUniforms.uIntensity.value = !flareActive
      ? 0.0
      : isFog
        ? 0.26
        : isSunset
          ? 0.92
          : 0.78;
    flareUniforms.uAnamorphic.value = isSunset ? 0.96 : isFog ? 0.20 : 0.50;

    // 3D diagonal volumetric sun-ray shafts ahead of the car
    shaftUniforms.uColor.value.copy(skyUniforms.uSunGlowColor.value);
    const shaftsVisible = !isNight;
    shaftGroup.visible = shaftsVisible;
    shaftUniforms.uIntensity.value = !shaftsVisible
      ? 0.0
      : isSunset
        ? 0.13 * biomeRayMult
        : isFog
          ? 0.072 * biomeRayMult
          : 0.092 * biomeRayMult;

    syncShaftOrientation();
    syncCloudInstanceMatrices(skyUniforms.uTime.value);
  }

  function update(elapsedTime, anchorX = 0, anchorZ = 0) {
    skyUniforms.uTime.value = elapsedTime;
    flareUniforms.uTime.value = elapsedTime;
    shaftUniforms.uTime.value = elapsedTime;

    group.position.set(anchorX, baseGroundY, anchorZ);

    if (sunFlareMesh.visible) {
      sunFlareMesh.position.set(_sunDir.x * 5.6, _sunDir.y * 5.6, _sunDir.z * 5.6);
    }

    if (cloudInstancedMeshes.length > 0) {
      syncCloudInstanceMatrices(elapsedTime);
    }
  }

  function dispose() {
    isDisposed = true;
    for (let i = 0; i < cloudInstancedMeshes.length; i++) {
      cloudInstancedMeshes[i]?.dispose?.();
    }
    cloudInstancedMeshes.length = 0;
    for (let i = 0; i < disposableGeos.length; i++) {
      disposableGeos[i]?.dispose?.();
    }
    for (let i = 0; i < disposableMats.length; i++) {
      disposableMats[i]?.dispose?.();
    }
    disposableGeos.length = 0;
    disposableMats.length = 0;
  }

  applyPalette(pal0, initialTimeOfDay);

  return {
    group,
    skyDome,
    skyUniforms,
    applyPalette,
    update,
    dispose,
  };
}
