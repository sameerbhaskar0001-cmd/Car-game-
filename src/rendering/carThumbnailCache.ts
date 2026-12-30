/**
 * carThumbnailCache.ts — Lazy offscreen WebGL 3D car thumbnail generator (320×160 WebP, in-memory).
 *
 * Generates crisp front-3/4 studio card previews for all 16 Garage cars (13 GLBs + 3 Strada .car models)
 * one vehicle at a time on idle slices so cold-start & Android WebView scrolling stay silky smooth.
 *
 * Design guarantees:
 *  - Reuses a single 320×160 offscreen WebGLRenderer (never blows up Android WebGL context limits!).
 *  - Cleanly disposes every temporary car instance immediately after snapshot capture.
 *  - Cached strictly in memory as WebP data URLs (`image/webp`, quality 0.84; PNG fallback).
 *  - Subscribers receive updates as each car finishes rendering so carousel cards pop in smoothly.
 */
import * as THREE from 'three';
import { createSupercarInstance } from '../scene/SupercarLoader.js';

const THUMB_W = 320;
const THUMB_H = 160;

const thumbCache = new Map<string, string>();
const queuedIds: string[] = [];
const queuedSet = new Set<string>();
const listeners = new Set<(carId: string, dataUrl: string) => void>();

let workerRunning = false;
let offRenderer: THREE.WebGLRenderer | null = null;
let offScene: THREE.Scene | null = null;
let offCamera: THREE.PerspectiveCamera | null = null;
let contextFailed = false;

function ensureOffscreenRig(): boolean {
  if (contextFailed) return false;
  if (offRenderer && offScene && offCamera) return true;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_W;
    canvas.height = THUMB_H;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'default',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_W, THUMB_H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x11161e);

    // Subtle dark gradient backdrop card matching the obsidian Garage cards
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = 256;
    bgCanvas.height = 128;
    const bgCtx = bgCanvas.getContext('2d')!;
    const grad = bgCtx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#1e2530');
    grad.addColorStop(0.62, '#11161f');
    grad.addColorStop(1, '#090c12');
    bgCtx.fillStyle = grad;
    bgCtx.fillRect(0, 0, 256, 128);
    const bgTex = new THREE.CanvasTexture(bgCanvas);
    bgTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = bgTex;

    // Balanced studio lighting so dark cars, metallics, and rims read clearly in thumbnails
    const hemi = new THREE.HemisphereLight(0xdceaff, 0x1a202a, 1.35);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2.4, 3.2, 4.0);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xffcf9e, 1.15);
    rim.position.set(-3.0, 2.2, -2.5);
    scene.add(rim);

    const fill = new THREE.DirectionalLight(0x9bc4f5, 0.9);
    fill.position.set(-2.2, 1.2, 3.2);
    scene.add(fill);

    const camera = new THREE.PerspectiveCamera(28, THUMB_W / THUMB_H, 0.001, 2.0);
    offRenderer = renderer;
    offScene = scene;
    offCamera = camera;
    return true;
  } catch {
    contextFailed = true;
    return false;
  }
}

function scheduleNext(fn: () => void) {
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
    .requestIdleCallback;
  if (typeof ric === 'function') {
    ric(fn, { timeout: 220 });
  } else {
    window.setTimeout(fn, 90);
  }
}

async function processQueue() {
  if (workerRunning || queuedIds.length === 0) return;
  workerRunning = true;

  try {
    if (!ensureOffscreenRig() || !offRenderer || !offScene || !offCamera) {
      queuedIds.length = 0;
      queuedSet.clear();
      return;
    }

    const carId = queuedIds.shift()!;
    queuedSet.delete(carId);
    if (!thumbCache.has(carId)) {
      let inst: Awaited<ReturnType<typeof createSupercarInstance>> | null = null;
      try {
        inst = await createSupercarInstance(carId, null, { lite: true, isRival: false });
        const root = inst.assemblyRoot;
        root.visible = true;
        root.position.set(0, 0, 0);
        // Classic crisp front-3/4 motorsport angle matching 1798607771428.png cards
        root.rotation.set(0, -0.58, 0);
        root.scale.setScalar(1.0);
        inst.setHeadlightIntensity?.(0.85, true);
        inst.setShowroomNightMix?.(0.15, false);
        offScene.add(root);
        root.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y * 1.9, size.z, 0.01);
        const dist = maxDim * 1.88;
        offCamera.position.set(center.x + dist * 0.24, center.y + size.y * 0.48, center.z + dist * 0.96);
        offCamera.lookAt(center.x, center.y - size.y * 0.04, center.z);
        offCamera.updateProjectionMatrix();

        offRenderer.render(offScene, offCamera);

        let url = '';
        try {
          url = offRenderer.domElement.toDataURL('image/webp', 0.84);
          if (!url || !url.startsWith('data:image/webp')) {
            url = offRenderer.domElement.toDataURL('image/png');
          }
        } catch {
          url = offRenderer.domElement.toDataURL('image/png');
        }

        if (url && url.length > 64) {
          thumbCache.set(carId, url);
          listeners.forEach((cb) => {
            try {
              cb(carId, url);
            } catch {
              // ignore subscriber errors
            }
          });
        }
      } catch {
        // Leave card on clean fallback gradient if a model fails to load offscreen
      } finally {
        if (inst) {
          try {
            offScene.remove(inst.assemblyRoot);
            inst.dispose?.();
          } catch {
            // ignore disposal errors
          }
        }
      }
    }
  } finally {
    workerRunning = false;
    if (queuedIds.length > 0 && !contextFailed) {
      scheduleNext(processQueue);
    }
  }
}

export function getCachedCarThumbnail(carId: string): string | null {
  return thumbCache.get(String(carId || '').trim().toLowerCase()) ?? null;
}

export function requestCarThumbnails(carIds: string[], priorityId?: string) {
  if (contextFailed || typeof window === 'undefined') return;
  const normalized = carIds.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean);
  if (priorityId) {
    const p = String(priorityId).trim().toLowerCase();
    const idx = normalized.indexOf(p);
    if (idx > 0) {
      normalized.splice(idx, 1);
      normalized.unshift(p);
    }
  }
  for (const id of normalized) {
    if (thumbCache.has(id) || queuedSet.has(id)) continue;
    queuedSet.add(id);
    queuedIds.push(id);
  }
  if (queuedIds.length > 0 && !workerRunning) {
    scheduleNext(processQueue);
  }
}

export function subscribeCarThumbnails(cb: (carId: string, dataUrl: string) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
