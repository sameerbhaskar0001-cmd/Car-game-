import * as THREE from 'three';
import { metersToWorldUnits } from './worldScale';

/**
 * Time-Sliced Live CubeCamera Reflection Probe (60 FPS Mobile Safe) —
 * LibreCorsa Deep Upgrade Part 1.
 *
 * Renders strictly 1 cube face per frame into a reusable WebGLCubeRenderTarget
 * (`128px` on Low/Medium, `256px` on High) and converts the completed cubemap into
 * a PMREM environment texture every 6th captured face using a single reusable
 * `PMREMGenerator` — zero synchronous 6-face spikes, zero per-frame allocations.
 *
 * Smart culling temporarily hides non-environment dynamic actors (player vehicle,
 * traffic, rivals, rain streaks, tyre spray, headlight cones, VFX particles) so
 * the probe captures only sky, clouds, terrain/mountains, tunnels, streetlamps,
 * and road geometry.
 */

export type ProbeQualityTier = 'low' | 'medium' | 'high';

export interface LiveReflectionProbeOptions {
  /** Probe elevation above car ground position in real meters (default 1.35 m). */
  heightMeters?: number;
  /** CubeCamera near clip in real meters (default 3.2 m, safely clear of car hood). */
  nearMeters?: number;
  /** CubeCamera far clip in world units (default 14.0 wu, beyond physical sky dome). */
  farWorldUnits?: number;
  /** Optional provider returning objects to hide during probe face capture. */
  getExcludedObjects?: () => Array<THREE.Object3D | null | undefined>;
}

export interface LiveReflectionProbeController {
  readonly cubeCamera: THREE.CubeCamera;
  setQuality(tier: ProbeQualityTier | string): void;
  setEnabled(enabled: boolean): void;
  /**
   * Marks the probe stale (e.g. Time of Day, Weather, or Track switch) so it refreshes
   * rapidly across the next few frames (2 faces/frame burst -> 3 frames total, zero stall).
   */
  invalidate(burst?: boolean): void;
  /**
   * Advances time-sliced 1-face-per-frame cubemap capture at `(x, y, z)` (world units).
   * Returns the latest live PMREM texture (or null until the first 6 faces finish).
   */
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
  const getExcludedObjects = options.getExcludedObjects;

  const isWebGL2 = Boolean(renderer.capabilities?.isWebGL2);
  const supportsHalfFloat =
    isWebGL2 &&
    (Boolean(renderer.extensions?.has?.('EXT_color_buffer_half_float')) ||
      Boolean(renderer.extensions?.has?.('EXT_color_buffer_float')));
  const rtType = supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

  let quality: ProbeQualityTier = 'medium';
  let resolution = 128;
  let frameStride = 2; // 1 face every 2 frames on medium (full refresh every 12 frames)
  let enabled = true;

  let cubeRT = createCubeTarget(resolution, rtType);
  let cubeCamera = new THREE.CubeCamera(nearWu, farWu, cubeRT);
  cubeCamera.name = 'LiveReflectionProbeCubeCamera';

  let pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileCubemapShader();

  let pmremRT: THREE.WebGLRenderTarget | null = null;
  let liveEnvTexture: THREE.Texture | null = null;

  let nextFaceIndex = 0;
  let frameCounter = 0;
  let dirty = true;
  let burstFacesRemaining = 6;
  let hasCompletedInitialPass = false;

  const lastCaptureOrigin = new THREE.Vector3(1e6, 1e6, 1e6);
  const minMoveThresholdWu = metersToWorldUnits(10.0); // Refresh when car travels >10m
  const periodicRefreshFrames = 48;
  let framesSinceLastBake = 0;

  // Reusable visibility backup arrays (zero per-frame allocations)
  const hiddenRefs: THREE.Object3D[] = [];
  const prevVisFlags: boolean[] = [];

  function createCubeTarget(size: number, type: THREE.TextureDataType): THREE.WebGLCubeRenderTarget {
    const rt = new THREE.WebGLCubeRenderTarget(size, {
      type,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    return rt;
  }

  function rebuildCubeTarget(newSize: number): void {
    if (newSize === resolution) return;
    resolution = newSize;
    const oldRT = cubeRT;
    cubeRT = createCubeTarget(resolution, rtType);
    cubeCamera = new THREE.CubeCamera(nearWu, farWu, cubeRT);
    cubeCamera.name = 'LiveReflectionProbeCubeCamera';
    oldRT.dispose();
    nextFaceIndex = 0;
    dirty = true;
    burstFacesRemaining = 6;
  }

  function captureSingleFace(
    activeRenderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    faceIdx: number
  ): void {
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
      // Keep linear HDR intensities inside the cubemap so PMREM reflections retain sun/lamp punch
      activeRenderer.toneMapping = THREE.NoToneMapping;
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
        frameStride = 1; // 1 face every frame -> full 360° every 6 frames
        rebuildCubeTarget(256);
      } else {
        quality = 'medium';
        frameStride = 1; // 1 face every frame at 128px -> full 360° every 6 frames (mobile sweet spot!)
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
      if (!enabled) return liveEnvTexture;

      frameCounter++;
      framesSinceLastBake++;

      const probeY = y + heightWu;
      const dx = x - lastCaptureOrigin.x;
      const dy = probeY - lastCaptureOrigin.y;
      const dz = z - lastCaptureOrigin.z;
      const movedEnough = dx * dx + dy * dy + dz * dz >= minMoveThresholdWu * minMoveThresholdWu;

      // Start a new 6-face cycle if dirty, moved far enough, or sky clouds drifted enough
      const shouldStep =
        dirty ||
        nextFaceIndex > 0 ||
        !hasCompletedInitialPass ||
        (movedEnough && frameCounter % frameStride === 0) ||
        framesSinceLastBake >= periodicRefreshFrames;

      if (!shouldStep) {
        return liveEnvTexture;
      }

      // On non-burst steady driving, honor frameStride on Low quality
      if (!dirty && burstFacesRemaining <= 0 && frameCounter % frameStride !== 0) {
        return liveEnvTexture;
      }

      if (nextFaceIndex === 0) {
        cubeCamera.position.set(x, probeY, z);
        lastCaptureOrigin.set(x, probeY, z);
      }

      // Strictly 1 face per frame normally; 2 faces/frame only during TOD/weather invalidation burst
      // (completes full 360° refresh in 3 frames = ~50ms with zero main-thread hitch).
      const facesThisFrame = burstFacesRemaining > 0 && quality !== 'low' ? 2 : 1;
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

      return liveEnvTexture;
    },
    getEnvTexture() {
      return liveEnvTexture;
    },
    getResolution() {
      return resolution;
    },
    handleContextRestored() {
      try {
        pmremGenerator.dispose();
      } catch {
        // ignore lost context disposal
      }
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileCubemapShader();
      if (pmremRT) {
        pmremRT.dispose();
        pmremRT = null;
      }
      liveEnvTexture = null;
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
      cubeRT.dispose();
      pmremGenerator.dispose();
    },
  };
}
