import * as THREE from 'three';
import { metersToWorldUnits } from './worldScale';

/**
 * Time-Sliced Live CubeCamera Reflection Probe (60 FPS Mobile Safe) —
 * LibreCorsa Deep Upgrade Part 1.
 *
 * Key mobile stability guarantees:
 *  - 100% LAZY GPU allocation: zero CubeRenderTarget or PMREMGenerator allocation
 *    during `initApp()` or Lobby/Garage boot; allocates only on first outdoor race frame.
 *  - Uses `UnsignedByteType` on mobile WebGL2 for 100% universal cube-face FBO & linear
 *    filtering compatibility across Adreno/Mali/Apple GPUs (`HalfFloatType` on desktop only
 *    when both `EXT_color_buffer_float` and `OES_texture_half_float_linear` are present).
 *  - Strictly 1 cube face per frame (`128px` Low/Medium, `256px` High) with fault-isolated
 *    `try/catch` fallback so a driver quirk can never stall or black-screen the renderer.
 */

export type ProbeQualityTier = 'low' | 'medium' | 'high';

export interface LiveReflectionProbeOptions {
  /** Probe elevation above car ground position in real meters (default 1.35 m). */
  heightMeters?: number;
  /** CubeCamera near clip in real meters (default 3.2 m, safely clear of car hood). */
  nearMeters?: number;
  /** CubeCamera far clip in world units (default 14.0 wu, beyond physical sky dome). */
  farWorldUnits?: number;
  /** Prefer 8-bit render targets on mobile GPUs for guaranteed cube FBO completeness. */
  isMobile?: boolean;
  /** Optional provider returning objects to hide during probe face capture. */
  getExcludedObjects?: () => Array<THREE.Object3D | null | undefined>;
}

export interface LiveReflectionProbeController {
  readonly cubeCamera: THREE.CubeCamera | null;
  setQuality(tier: ProbeQualityTier | string): void;
  setEnabled(enabled: boolean): void;
  invalidate(burst?: boolean): void;
  update(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    x: number,
    y: number,
    z: number
  ): THREE.Texture | null;
  getEnvTexture(): THREE.Texture | null;
  getResolution(): number;
  handleContextRestored(): void;
  dispose(): void;
}

export function createLiveReflectionProbe(
  renderer: THREE.WebGLRenderer,
  options: LiveReflectionProbeOptions = {}
): LiveReflectionProbeController {
  const heightWu = metersToWorldUnits(options.heightMeters ?? 1.35);
  const nearWu = metersToWorldUnits(options.nearMeters ?? 3.2);
  const farWu = options.farWorldUnits ?? 14.0;
  const isMobile = Boolean(options.isMobile);
  const getExcludedObjects = options.getExcludedObjects;

  let quality: ProbeQualityTier = 'medium';
  let resolution = 128;
  let frameStride = 2;
  let enabled = true;
  let disabledByError = false;

  // Lazy GPU resources — created only on first outdoor update()!
  let rtType: THREE.TextureDataType | null = null;
  let cubeRT: THREE.WebGLCubeRenderTarget | null = null;
  let cubeCamera: THREE.CubeCamera | null = null;
  let pmremGenerator: THREE.PMREMGenerator | null = null;
  let pmremRT: THREE.WebGLRenderTarget | null = null;
  let liveEnvTexture: THREE.Texture | null = null;

  let nextFaceIndex = 0;
  let frameCounter = 0;
  let dirty = true;
  let burstFacesRemaining = 6;
  let hasCompletedInitialPass = false;

  const lastCaptureOrigin = new THREE.Vector3(1e6, 1e6, 1e6);
  const minMoveThresholdWu = metersToWorldUnits(10.0);
  const periodicRefreshFrames = 48;
  let framesSinceLastBake = 0;

  const hiddenRefs: THREE.Object3D[] = [];
  const prevVisFlags: boolean[] = [];

  function resolveRenderTargetType(activeRenderer: THREE.WebGLRenderer): THREE.TextureDataType {
    if (isMobile) {
      return THREE.UnsignedByteType;
    }
    try {
      const isWebGL2 = Boolean(activeRenderer.capabilities?.isWebGL2);
      const hasFloatColor = Boolean(activeRenderer.extensions?.has?.('EXT_color_buffer_float'));
      const hasHalfLinear = Boolean(
        activeRenderer.extensions?.has?.('OES_texture_half_float_linear')
      );
      return isWebGL2 && hasFloatColor && hasHalfLinear
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType;
    } catch {
      return THREE.UnsignedByteType;
    }
  }

  function createCubeTarget(
    size: number,
    type: THREE.TextureDataType
  ): THREE.WebGLCubeRenderTarget {
    const rt = new THREE.WebGLCubeRenderTarget(size, {
      type,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    rt.texture.colorSpace =
      type === THREE.HalfFloatType ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
    return rt;
  }

  function ensureInitialized(activeRenderer: THREE.WebGLRenderer): boolean {
    if (disabledByError) return false;
    if (cubeRT && cubeCamera && pmremGenerator) return true;
    try {
      rtType = resolveRenderTargetType(activeRenderer);
      cubeRT = createCubeTarget(resolution, rtType);
      cubeCamera = new THREE.CubeCamera(nearWu, farWu, cubeRT);
      cubeCamera.name = 'LiveReflectionProbeCubeCamera';
      pmremGenerator = new THREE.PMREMGenerator(activeRenderer);
      return true;
    } catch (err) {
      console.warn('[LiveReflectionProbe] Lazy init failed; falling back to static env:', err);
      disabledByError = true;
      return false;
    }
  }

  function rebuildCubeTarget(newSize: number): void {
    if (newSize === resolution) return;
    resolution = newSize;
    if (!cubeRT || rtType === null) {
      nextFaceIndex = 0;
      dirty = true;
      burstFacesRemaining = 6;
      return;
    }
    try {
      const oldRT = cubeRT;
      cubeRT = createCubeTarget(resolution, rtType);
      cubeCamera = new THREE.CubeCamera(nearWu, farWu, cubeRT);
      cubeCamera.name = 'LiveReflectionProbeCubeCamera';
      oldRT.dispose();
      nextFaceIndex = 0;
      dirty = true;
      burstFacesRemaining = 6;
    } catch (err) {
      console.warn('[LiveReflectionProbe] Resize failed; disabling live probe:', err);
      disabledByError = true;
    }
  }

  function captureSingleFace(
    activeRenderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    faceIdx: number
  ): void {
    if (!cubeCamera || !cubeRT) return;
    const faceCamera = cubeCamera.children[faceIdx] as THREE.PerspectiveCamera | undefined;
    if (!faceCamera) return;

    const prevTarget = activeRenderer.getRenderTarget();
    const prevCubeFace = activeRenderer.getActiveCubeFace();
    const prevMipmapLevel = activeRenderer.getActiveMipmapLevel();
    const prevXrEnabled = activeRenderer.xr.enabled;
    const prevToneMapping = activeRenderer.toneMapping;
    const prevShadowAutoUpdate = activeRenderer.shadowMap.autoUpdate;
    const prevAutoClear = activeRenderer.autoClear;

    hiddenRefs.length = 0;
    prevVisFlags.length = 0;
    if (getExcludedObjects) {
      const excluded = getExcludedObjects();
      for (let i = 0; i < excluded.length; i++) {
        const obj = excluded[i];
        if (obj && obj.visible) {
          hiddenRefs.push(obj);
          prevVisFlags.push(true);
          obj.visible = false;
        }
      }
    }

    try {
      cubeCamera.updateMatrixWorld(true);
      activeRenderer.xr.enabled = false;
      activeRenderer.shadowMap.autoUpdate = false;
      activeRenderer.toneMapping =
        rtType === THREE.HalfFloatType ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
      activeRenderer.autoClear = true;
      activeRenderer.setRenderTarget(cubeRT, faceIdx);
      activeRenderer.render(scene, faceCamera);
    } finally {
      for (let i = 0; i < hiddenRefs.length; i++) {
        hiddenRefs[i].visible = prevVisFlags[i];
      }
      hiddenRefs.length = 0;
      prevVisFlags.length = 0;

      activeRenderer.toneMapping = prevToneMapping;
      activeRenderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
      activeRenderer.xr.enabled = prevXrEnabled;
      activeRenderer.autoClear = prevAutoClear;
      activeRenderer.setRenderTarget(prevTarget, prevCubeFace, prevMipmapLevel);
    }
  }

  function bakePmrem(): void {
    if (!pmremGenerator || !cubeRT) return;
    const nextPmrem = pmremGenerator.fromCubemap(cubeRT.texture);
    const prevPmrem = pmremRT;
    pmremRT = nextPmrem;
    liveEnvTexture = nextPmrem.texture;
    hasCompletedInitialPass = true;
    framesSinceLastBake = 0;
    if (prevPmrem) {
      prevPmrem.dispose();
    }
  }

  return {
    get cubeCamera() {
      return cubeCamera;
    },
    setQuality(tier: ProbeQualityTier | string) {
      const norm = String(tier || 'medium').toLowerCase();
      if (norm === 'low') {
        quality = 'low';
        frameStride = 3;
        rebuildCubeTarget(128);
      } else if (norm === 'high' || norm === 'ultra') {
        quality = 'high';
        frameStride = 1;
        rebuildCubeTarget(isMobile ? 128 : 256);
      } else {
        quality = 'medium';
        frameStride = 1;
        rebuildCubeTarget(128);
      }
    },
    setEnabled(nextEnabled: boolean) {
      enabled = Boolean(nextEnabled);
    },
    invalidate(burst = true) {
      dirty = true;
      nextFaceIndex = 0;
      burstFacesRemaining = burst ? 6 : 0;
    },
    update(activeRenderer, scene, x, y, z) {
      if (!enabled || disabledByError) return liveEnvTexture;
      if (!ensureInitialized(activeRenderer)) return null;

      frameCounter++;
      framesSinceLastBake++;

      const probeY = y + heightWu;
      const dx = x - lastCaptureOrigin.x;
      const dy = probeY - lastCaptureOrigin.y;
      const dz = z - lastCaptureOrigin.z;
      const movedEnough = dx * dx + dy * dy + dz * dz >= minMoveThresholdWu * minMoveThresholdWu;

      const shouldStep =
        dirty ||
        nextFaceIndex > 0 ||
        !hasCompletedInitialPass ||
        (movedEnough && frameCounter % frameStride === 0) ||
        framesSinceLastBake >= periodicRefreshFrames;

      if (!shouldStep) {
        return liveEnvTexture;
      }

      if (!dirty && burstFacesRemaining <= 0 && frameCounter % frameStride !== 0) {
        return liveEnvTexture;
      }

      try {
        if (nextFaceIndex === 0 && cubeCamera) {
          cubeCamera.position.set(x, probeY, z);
          lastCaptureOrigin.set(x, probeY, z);
        }

        const facesThisFrame = burstFacesRemaining > 0 && quality !== 'low' && !isMobile ? 2 : 1;
        for (let step = 0; step < facesThisFrame; step++) {
          captureSingleFace(activeRenderer, scene, nextFaceIndex);
          nextFaceIndex++;
          if (burstFacesRemaining > 0) burstFacesRemaining--;
          if (nextFaceIndex >= 6) {
            nextFaceIndex = 0;
            dirty = false;
            bakePmrem();
            break;
          }
        }
      } catch (err) {
        console.warn('[LiveReflectionProbe] Capture error; disabling live probe safely:', err);
        disabledByError = true;
        return null;
      }

      return liveEnvTexture;
    },
    getEnvTexture() {
      return disabledByError ? null : liveEnvTexture;
    },
    getResolution() {
      return resolution;
    },
    handleContextRestored() {
      try {
        if (pmremGenerator) pmremGenerator.dispose();
      } catch {
        // ignore lost context disposal
      }
      pmremGenerator = null;
      if (pmremRT) {
        try {
          pmremRT.dispose();
        } catch {
          // ignore
        }
        pmremRT = null;
      }
      if (cubeRT) {
        try {
          cubeRT.dispose();
        } catch {
          // ignore
        }
        cubeRT = null;
      }
      cubeCamera = null;
      liveEnvTexture = null;
      disabledByError = false;
      dirty = true;
      nextFaceIndex = 0;
      burstFacesRemaining = 6;
    },
    dispose() {
      if (pmremRT) {
        pmremRT.dispose();
        pmremRT = null;
      }
      liveEnvTexture = null;
      if (cubeRT) {
        cubeRT.dispose();
        cubeRT = null;
      }
      if (pmremGenerator) {
        pmremGenerator.dispose();
        pmremGenerator = null;
      }
      cubeCamera = null;
    },
  };
}
