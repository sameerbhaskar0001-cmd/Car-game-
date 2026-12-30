/**
 * PR B-2: Lightweight GLB Supercar Visual Adapter for Strada Race Engine.
 *
 * Strada uses custom ShaderMaterials with NO Three.js lights or scene.environment.
 * This module provides:
 *  - A lightweight HemisphereLight + DirectionalLight rig (castShadow = false)
 *    synced every frame to Strada's sun, dusk, rain, and tunnel uniforms.
 *  - A compact procedural PMREM envMap attached strictly to GLB materials
 *    (leaves scene.environment untouched so Strada's shaders are unaffected).
 *  - Exact meter-scale conversion (~4.48–4.74 m), +Z -> -Z forward axis flip,
 *    and Box3 grounding flush to y = 0 on Strada asphalt.
 *  - Real wheel spin, front steering, suspension pitch/roll/heave, and dynamic
 *    headlight/taillight emissive scaling.
 */
import * as T from 'three';
import { createSupercarInstance } from '../scene/SupercarLoader.js';

const _sunColorDay = new T.Color('#fff4e2');
const _sunColorDusk = new T.Color('#ff8e4c');
const _sunColorNight = new T.Color('#7ca2dc');
const _skyDay = new T.Color('#b8d4f4');
const _skyDusk = new T.Color('#d2896e');
const _skyNight = new T.Color('#23324d');
const _groundDay = new T.Color('#474c54');
const _groundNight = new T.Color('#141922');
const _tmpColor = new T.Color();
const _tmpColor2 = new T.Color();

export function createGlbLightRig(scene) {
  const hemi = new T.HemisphereLight(0xd4e8ff, 0x76808c, 2.05);
  hemi.name = 'CMGlbHemiLight';
  hemi.castShadow = false;

  const sun = new T.DirectionalLight(0xfff6e8, 3.9);
  sun.name = 'CMGlbSunLight';
  sun.position.set(24, 48, 28);
  sun.castShadow = false;

  const rim = new T.DirectionalLight(0xc2dcff, 1.45);
  rim.name = 'CMGlbRimLight';
  rim.position.set(-18, 16, -28);
  rim.castShadow = false;

  // Soft rear chase-camera fill so dark metallic rear bumpers/trunks stay rich & colorful (never crushed black!)
  const fill = new T.DirectionalLight(0xe6effa, 1.35);
  fill.name = 'CMGlbRearFillLight';
  fill.position.set(12, 18, 36);
  fill.castShadow = false;

  scene.add(hemi, sun, rim, fill);
  return { hemi, sun, rim, fill, envTex: null, pmremTarget: null };
}

export function buildGlbEnvTexture(renderer) {
  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Bright outdoor sky-dome gradient calibrated for Strada's linear HDR Optics exposure
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#3e78ba');
  grad.addColorStop(0.28, '#8ec0eb');
  grad.addColorStop(0.46, '#edf3fa');
  grad.addColorStop(0.51, '#fff8ec');
  grad.addColorStop(0.56, '#8d96a2');
  grad.addColorStop(0.76, '#505760');
  grad.addColorStop(1.0, '#2a3038');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft bright cloud bands for crisp clearcoat highlights across hood/roof/haunches
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.ellipse(22 + i * 42, 34 + (i % 2) * 10, 30, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp sun disc hotspot
  const sunGrad = ctx.createRadialGradient(178, 34, 2, 178, 34, 34);
  sunGrad.addColorStop(0.0, 'rgba(255, 252, 240, 1.0)');
  sunGrad.addColorStop(0.35, 'rgba(255, 234, 194, 0.78)');
  sunGrad.addColorStop(1.0, 'rgba(255, 234, 194, 0.0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(140, 0, 78, 72);

  const equirect = new T.CanvasTexture(canvas);
  equirect.colorSpace = T.SRGBColorSpace;
  equirect.mapping = T.EquirectangularReflectionMapping;
  const pmremTarget = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return { envTex: pmremTarget.texture, pmremTarget };
}

export function syncGlbLightRig(rig, u) {
  if (!rig || !u) return;
  const dusk = Math.max(0, Math.min(1, u.dusk?.value ?? 0));
  const night = Math.max(0, Math.min(1, u.night?.value ?? (dusk > 0.85 ? (dusk - 0.85) / 0.15 : 0)));
  const rain = Math.max(0, Math.min(1, u.rainCloud?.value ?? 0));
  const under = Math.max(0, Math.min(1, u.under?.value ?? 0));
  const snow = Math.max(0, Math.min(1, u.snowMode?.value ?? 0));

  const sunDir = u.sun?.value;
  if (sunDir) {
    rig.sun.position.set(sunDir.x * 55, Math.max(12, sunDir.y * 55), sunDir.z * 55);
  }

  // Sun color & intensity calibrated to Strada Optics linear exposure
  _tmpColor.copy(_sunColorDay).lerp(_sunColorDusk, Math.min(1, dusk * 1.15));
  _tmpColor.lerp(_sunColorNight, night);
  if (snow > 0.5) _tmpColor.lerp(_sunColorNight, 0.2);
  rig.sun.color.copy(_tmpColor);
  const sunBase = (3.95 * (1 - rain * 0.35 * (1 - snow * 0.45)) * (1 - night * 0.65) + 0.9 * night) * (1 - under * 0.55);
  rig.sun.intensity = Math.max(0.75, sunBase);
  rig.sun.updateMatrixWorld();

  // Sky/ground hemisphere ambient — lifts dark crimson/blue/obsidian paints out of shadow crush
  _tmpColor.copy(_skyDay).lerp(_skyDusk, dusk).lerp(_skyNight, night);
  _tmpColor2.copy(_groundDay).lerp(_groundNight, night);
  rig.hemi.color.copy(_tmpColor);
  rig.hemi.groundColor.copy(snow > 0.5 ? _skyDay.clone().multiplyScalar(0.85) : _groundNight.clone().lerp(_tmpColor2, 1 - under * 0.4));
  rig.hemi.intensity = Math.max(0.95, (2.15 + snow * 0.45 - rain * 0.25 * (1 - snow) - night * 0.75) * (1 - under * 0.3) + under * 0.95);

  // Rim & chase-cam rear fill separation
  rig.rim.intensity = Math.max(0.65, 1.45 + snow * 0.35 + night * 0.4 + under * 0.55);
  rig.rim.updateMatrixWorld();
  if (rig.fill) {
    rig.fill.intensity = Math.max(0.55, (1.35 + snow * 0.25 - night * 0.5) * (1 - under * 0.35) + under * 0.5);
    rig.fill.updateMatrixWorld();
  }
}

export async function loadGlbVisualCar(key, options = {}) {
  const {
    paintHex = null,
    targetLengthM = 4.6,
    layer = 2,
    envTex = null,
  } = options;

  const instance = await createSupercarInstance(key, paintHex || null, {
    isPlayerCar: layer === 2,
  });
  const modelRoot = instance.assemblyRoot;
  if (!modelRoot) {
    throw new Error(`Supercar ${key} missing assemblyRoot`);
  }
  // SupercarLoader initializes assemblyRoot.visible = false; turn it on so player & rival GLBs render!
  modelRoot.visible = true;

  // Hide flat garage shadow/pool quads FIRST and track lamp/env materials
  const headlightMats = [];
  const taillightMats = [];
  const envMats = [];
  const isShadowHelper = (obj) =>
    Boolean(
      obj.userData?.isContactShadow ||
      /contactshadow|shadow_pad|tyre_shadow|floor_?pool|headlight_?pool|tail_?pool|underglow/i.test(
        `${obj.name || ''} ${obj.material?.name || ''}`
      )
    );

  modelRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    if (isShadowHelper(obj)) {
      obj.visible = false;
      return;
    }
    obj.layers.set(layer);
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.frustumCulled = false;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      if (envTex && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
        m.envMap = envTex;
        const zoneCheck = obj.userData?.carZone || m.userData?.carZone || '';
        const isGlossPaintOrGlass = zoneCheck === 'body' || zoneCheck === 'glass' || (m.clearcoat && m.clearcoat > 0.2);
        const minEnv = isGlossPaintOrGlass ? 1.95 : 1.25;
        m.envMapIntensity = Number.isFinite(m.envMapIntensity)
          ? Math.max(m.envMapIntensity * 1.45, minEnv)
          : minEnv;
        // Gently soften roughness floor on body paint so specular & clearcoat pop naturally
        if (zoneCheck === 'body' && Number.isFinite(m.metalness) && m.metalness > 0.5) {
          m.metalness = Math.min(m.metalness, 0.56);
        }
        m.needsUpdate = true;
        envMats.push({ mat: m, baseEnv: m.envMapIntensity });
      }
      const zone = obj.userData?.carZone || m.userData?.carZone || '';
      const name = String(m.name || '').toLowerCase();
      if (zone === 'headlight' || /headlight|runninglight|h\._light|drl/.test(name)) {
        headlightMats.push(m);
      } else if (zone === 'taillight' || /taillight|brakelamp|brake_light|rear_light|redglass/.test(name)) {
        taillightMats.push(m);
      }
    }
  });

  // Measure bounds strictly across visible car meshes (excludes hidden floor quads)
  modelRoot.updateMatrixWorld(true);
  const box = new T.Box3();
  const meshBox = new T.Box3();
  modelRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.visible || !obj.geometry) return;
    obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;
    meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    box.union(meshBox);
  });
  const size = new T.Vector3();
  box.getSize(size);
  const rawLen = Math.max(0.005, size.z);
  const scaleFactor = targetLengthM / rawLen;

  const pivot = new T.Group();
  pivot.name = `CMGlbVisual_${key}`;
  // Wrap inside bodyPivot so suspension pitch/roll/heave matches Strada's Motor.shell
  const bodyPivot = new T.Group();
  bodyPivot.name = `CMGlbBody_${key}`;
  pivot.add(bodyPivot);

  modelRoot.scale.setScalar(scaleFactor);
  // Flip +Z forward -> -Z forward (Strada convention)
  modelRoot.rotation.y = Math.PI;
  modelRoot.position.set(0, -box.min.y * scaleFactor, 0);
  bodyPivot.add(modelRoot);
  pivot.updateMatrixWorld(true);

  // Ensure wheel pivot nodes also match Strada's layer
  const prevDist = { v: null };
  let disposed = false;

  return {
    key,
    instance,
    root: pivot,
    bodyPivot,
    setLayer(nextLayer) {
      modelRoot.traverse((obj) => {
        if (obj.isMesh && obj.visible) obj.layers.set(nextLayer);
      });
    },
    syncPose({
      dist = 0,
      steer = 0,
      pitch = 0,
      roll = 0,
      heave = 0,
      brake = 0,
      lamps = 0,
      nightFactor = 0,
    }) {
      if (disposed) return;
      // Subtle chassis weight transfer matching Strada's suspension
      bodyPivot.position.y = heave;
      bodyPivot.rotation.set(pitch, 0, roll);

      // Front steering (negated if needed for rotated model)
      try {
        instance.steerFrontWheels?.(-steer * 0.85);
      } catch {
        // ignore missing wheels
      }
      if (prevDist.v !== null) {
        const deltaM = dist - prevDist.v;
        if (Math.abs(deltaM) < 40) {
          try {
            // Convert meters -> SupercarLoader units
            instance.spinWheels?.(deltaM / scaleFactor);
          } catch {
            // ignore
          }
        }
      }
      prevDist.v = dist;

      // Dynamic brake & headlight emissive glow
      try {
        instance.setBraking?.(brake > 0.12);
      } catch {
        // ignore
      }
      const headPow = Math.max(0.25, lamps * 1.9 + nightFactor * 1.4);
      for (const m of headlightMats) {
        if ('emissiveIntensity' in m) m.emissiveIntensity = headPow;
      }
      const tailPow = 0.55 + brake * 2.8 + lamps * 0.9;
      for (const m of taillightMats) {
        if ('emissiveIntensity' in m) m.emissiveIntensity = tailPow;
      }

      // Soften env reflections slightly in deep darkness/tunnels so paint stays natural
      const envScale = Math.max(0.32, 1.0 - nightFactor * 0.52);
      for (const rec of envMats) {
        rec.mat.envMapIntensity = rec.baseEnv * envScale;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pivot.removeFromParent();
      try {
        instance.dispose?.();
      } catch {
        // ignore
      }
    },
  };
}
