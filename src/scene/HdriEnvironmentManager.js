import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

/**
 * Real 360° Photographic HDRI Environment Manager (Poly Haven CC0).
 * Bakes 1K .hdr files into compact GPU PMREM cubemaps and immediately disposes
 * raw equirectangular float buffers so mobile WebGL VRAM stays lean and crash-free.
 */
const HDRI_URLS = {
  coast: '/assets/hdri/coast.hdr',
  city: '/assets/hdri/city.hdr',
  canyon: '/assets/hdri/canyon.hdr',
  drift: '/assets/hdri/coast.hdr',
  desert: '/assets/hdri/coast.hdr',
  forest: '/assets/hdri/canyon.hdr',
};

const BASE_ENV_INTENSITY = {
  coast: 0.68,
  city: 0.72,
  canyon: 0.64,
  drift: 0.96,
  desert: 0.68,
  forest: 0.65,
};

export function createHdriEnvironmentManager(renderer, scene, fallbackEnvTex = null) {
  let pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const rgbeLoader = new RGBELoader();
  // Keep HDRI in HalfFloatType for 50% lower VRAM bandwidth on mobile GPUs
  rgbeLoader.setDataType(THREE.HalfFloatType);

  const pmremCache = new Map();
  const inflight = new Map();
  let activeMapId = null;
  let activeWeather = 'clear';
  let showroomActive = false;
  let showroomEnvTex = fallbackEnvTex;
  let disposed = false;

  function computeIntensity(mapId, weather) {
    const base = BASE_ENV_INTENSITY[mapId] ?? 0.66;
    if (weather === 'heavy_storm') return base * 0.72;
    if (weather === 'light_rain' || weather === 'drizzle' || weather === 'rain') return base * 0.82;
    if (weather === 'overcast' || weather === 'mist' || weather === 'fog') return base * 0.86;
    return base;
  }

  function applyCachedEnv(mapId) {
    const rt = pmremCache.get(mapId);
    if (rt && rt.texture) {
      scene.environment = rt.texture;
      scene.environmentIntensity = showroomActive
        ? 0.98
        : computeIntensity(mapId, activeWeather);
      return true;
    }
    return false;
  }

  function loadMapHdri(mapId) {
    const safeId = HDRI_URLS[mapId] ? mapId : 'coast';
    if (pmremCache.has(safeId)) {
      return Promise.resolve(pmremCache.get(safeId));
    }
    if (inflight.has(safeId)) {
      return inflight.get(safeId);
    }

    const url = HDRI_URLS[safeId];
    const promise = new Promise((resolve) => {
      const attemptLoad = (attempt) => {
        rgbeLoader.load(
          url,
          (rawEquirect) => {
            if (disposed) {
              rawEquirect.dispose();
              resolve(null);
              return;
            }
            try {
              rawEquirect.mapping = THREE.EquirectangularReflectionMapping;
              const pmremRT = pmremGenerator.fromEquirectangular(rawEquirect);
              // Immediately free the large raw float equirectangular texture from VRAM!
              rawEquirect.dispose();
              pmremCache.set(safeId, pmremRT);

              const targetId = showroomActive ? 'coast' : activeMapId;
              if (targetId === safeId) {
                applyCachedEnv(safeId);
              }
              resolve(pmremRT);
            } catch (err) {
              console.warn(`[HDRI] PMREM bake failed for ${safeId}:`, err);
              rawEquirect.dispose();
              resolve(null);
            }
          },
          undefined,
          (err) => {
            if (attempt < 1 && !disposed) {
              setTimeout(() => attemptLoad(attempt + 1), 1800);
              return;
            }
            console.warn(`[HDRI] Failed loading ${url}, keeping fallback environment:`, err);
            const targetId = showroomActive ? 'coast' : activeMapId;
            if (fallbackEnvTex && targetId === safeId && !scene.environment) {
              scene.environment = fallbackEnvTex;
            }
            resolve(null);
          }
        );
      };
      attemptLoad(0);
    }).finally(() => {
      inflight.delete(safeId);
    });

    inflight.set(safeId, promise);
    return promise;
  }

  function setMapAndWeather(mapId, weather = 'sunny') {
    const isStraightCityOrCanyon = Boolean(
      scene?.userData?.isStraightHighway &&
        (mapId === 'city' || scene?.userData?.straightHighwayBiome === 'hw-canyon')
    );
    const resolvedId = isStraightCityOrCanyon ? 'coast' : mapId;
    const safeId = HDRI_URLS[resolvedId] ? resolvedId : 'coast';
    activeMapId = safeId;
    activeWeather = weather;

    if (showroomActive) {
      if (showroomEnvTex) {
        scene.environment = showroomEnvTex;
      }
      scene.environmentIntensity = 0.88;
      return;
    }

    if (!applyCachedEnv(safeId)) {
      if (fallbackEnvTex && !scene.environment) {
        scene.environment = fallbackEnvTex;
      }
      scene.environmentIntensity = computeIntensity(safeId, weather);
      loadMapHdri(safeId);
    }
  }

  function setShowroomEnvTexture(tex) {
    if (tex) {
      showroomEnvTex = tex;
      if (showroomActive) {
        scene.environment = showroomEnvTex;
      }
    }
  }

  function setShowroomBoost(isShowroom) {
    const nextShowroom = Boolean(isShowroom);
    if (showroomActive === nextShowroom) {
      if (nextShowroom) {
        if (showroomEnvTex && scene.environment !== showroomEnvTex) {
          scene.environment = showroomEnvTex;
        }
      }
      return;
    }
    showroomActive = nextShowroom;
    if (showroomActive) {
      if (showroomEnvTex) {
        scene.environment = showroomEnvTex;
      }
      scene.environmentIntensity = 0.88;
      return;
    }
    const targetEnvId = activeMapId || 'coast';
    if (!applyCachedEnv(targetEnvId)) {
      if (fallbackEnvTex && !scene.environment) {
        scene.environment = fallbackEnvTex;
      }
      scene.environmentIntensity = computeIntensity(targetEnvId, activeWeather);
      loadMapHdri(targetEnvId);
    }
  }

  function handleContextRestored() {
    for (const rt of pmremCache.values()) {
      rt?.dispose?.();
    }
    pmremCache.clear();
    inflight.clear();
    try {
      pmremGenerator.dispose();
    } catch {
      // ignore old context disposal errors
    }
    pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const targetEnvId = showroomActive ? 'coast' : activeMapId;
    if (targetEnvId) {
      loadMapHdri(targetEnvId);
    }
  }

  function dispose() {
    disposed = true;
    for (const rt of pmremCache.values()) {
      rt?.dispose?.();
    }
    pmremCache.clear();
    inflight.clear();
    try {
      pmremGenerator.dispose();
    } catch {
      // ignore
    }
  }

  return {
    setMapAndWeather,
    setShowroomBoost,
    setShowroomEnvTexture,
    preloadMapHdri: loadMapHdri,
    handleContextRestored,
    dispose,
  };
}
