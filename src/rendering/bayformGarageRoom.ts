import * as THREE from 'three';
import { getSharedGltfLoader } from '../scene/PbrAssetManager.js';

/**
 * Luxury Automotive Showroom ("Bayform" Performance Garage)
 *
 * Loads `/models/env/garage_room.glb` scaled by `WORLD_UNITS_PER_METER = 0.003388`
 * (`floor_main` & `floor_trim_lines` already sit flush at local `Y = 0`).
 * Preserves the authored Bayform analytic area-light shader in local room meters (`vRoomPos`)
 * so Day (bright crisp white LEDs + frosted white-blue bay window + soft glossy tile reflections)
 * and Night (cool blue LED tint + blue-lit back window + crisp rim contrast without glare)
 * match the preview screenshots identically at car scale.
 */

export const WORLD_UNITS_PER_METER = 0.003388;
export const GARAGE_ROOM_GLB_URL = '/models/env/garage_room.glb';

const BAYFORM_VERTEX_DECL = `varying vec3 vRoomPos;\n`;
const BAYFORM_VERTEX_BODY = `vRoomPos = position;\n#include <begin_vertex>`;

const BAYFORM_FRAGMENT_DECL = `
uniform float uBayNight;
varying vec3 vRoomPos;
`;

const BAYFORM_FRAGMENT_BODY = `
vec3 p = vRoomPos;
vec3 roomWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
// Eye vector in local room space for exact grazing-angle floor & window reflections
vec3 eyeWorld = normalize(cameraPosition - roomWorldPos);
vec3 eye = eyeWorld;
vec3 n = inverseTransformDirection(normal, viewMatrix);
float x = abs(p.x), y = p.y, z = p.z;
float edge = min(8.0 - x, z + 9.0);
float ao = 0.28 + 0.72 * smoothstep(0.0, 0.85, edge + 0.03);
float daylight = exp(-0.25 * max(0.0, p.x + 7.8) - 0.35 * max(0.0, abs(z) - 5.0))
               + exp(-0.25 * max(0.0, z + 8.7) - 0.38 * max(0.0, x - 3.0));
vec3 sky = mix(vec3(0.76, 0.87, 1.0), vec3(0.03, 0.17, 0.68), uBayNight);
vec3 led = mix(vec3(0.96, 0.98, 1.0), vec3(0.24, 0.46, 1.0), uBayNight);
vec3 col = diffuseColor.rgb;
#if KIND == 0 || KIND == 1
  vec3 r = reflect(-eye, vec3(0.0, 1.0, 0.0));
  float rough = (n.x + n.z) * 0.85;
  vec3 back = p + r * ((-8.73 - z) / min(-0.001, r.z));
  vec3 side = p + r * ((-7.81 - p.x) / min(-0.001, r.x));
  float win = (1.0 - smoothstep(2.45, 4.1, abs(back.x + rough * 4.0)))
            * (1.0 - smoothstep(0.4, 5.0, back.y + rough * 12.0))
            * (0.8 + 0.2 * cos(back.x * 7.96 + rough * 14.0));
  win += (1.0 - smoothstep(1.9, 3.0, abs(abs(side.z + rough * 4.0) - 3.0)))
       * (1.0 - smoothstep(0.3, 5.0, side.y + rough * 12.0))
       * (0.8 + 0.2 * cos(side.z * 6.0 + rough * 14.0));
  vec3 up = p + r * (4.7 / max(0.01, r.y));
  float strip = min(abs(up.x), abs(abs(up.x) - 2.42));
  float reflection = exp(-strip * strip * 1.9) * (1.0 - smoothstep(4.0, 10.0, abs(up.z)));
  float light = exp(-0.035 * x * x - 0.025 * z * z);
  col = col * (led * (0.14 + 0.72 * light) * ao + sky * daylight * 0.36)
      + (sky * win * 0.28 + led * reflection * 0.088) * diffuseColor.r * 9.5;
  col *= 0.98 + rough * 2.0;
#elif KIND == 5
  col = totalEmissiveRadiance * mix(vec3(1.52, 1.56, 1.62), vec3(0.045, 0.26, 0.92), uBayNight);
#elif KIND == 7
  col = led * mix(3.1, 1.25, uBayNight);
#else
  float occ = 0.34 + 0.66 * smoothstep(0.0, 0.85, min(y, 5.65 - y));
  float wash = exp(-1.25 * pow(max(0.0, 4.84 - y), 2.0) - 0.35 * abs(mod(z, 3.0) - 1.5));
  float rib = 0.48 + 0.52 * max(0.0, dot(n, normalize(vec3(-p.x, 2.7 - y, -p.z))));
  vec3 spec = vec3(0.0);
  for (int i = -1; i <= 1; i++) {
    vec3 l = normalize(vec3(float(i) * 2.42, 4.7, clamp(z, -6.0, 6.0)) - p);
    spec += led * pow(max(0.0, dot(normalize(eye + l), n)), 24.0) * 0.14;
  }
  col = col * (led * (0.38 + wash * 2.05) + sky * (daylight * daylight * 1.35 + 0.45)) * occ * rib + spec;
  #if KIND == 4
    col += sky * daylight * (0.003 + 0.14 * abs(n.x) * step(z, -8.0) + 0.09 * abs(n.z) * step(p.x, -7.0)) * occ;
    if (z < -8.5 && x > 3.19) col *= 0.42 + 0.45 * abs(n.x);
  #endif
  #if KIND == 6
    float lane = min(x, abs(x - 2.42));
    col += led * 0.052 * exp(-lane * 1.35) * smoothstep(4.86, 5.3, y);
  #endif
#endif
outgoingLight = col;
#include <opaque_fragment>
`;

export interface BayformGarageRoomRig {
  rootGroup: THREE.Group;
  setVisible: (visible: boolean) => void;
  setNightMix: (nightMix: number) => void;
  isModelLoaded: () => boolean;
  dispose: () => void;
}

export function createBayformGarageRoomRig(
  parentGroup: THREE.Object3D,
  options: {
    isSoftwareGl?: boolean;
  } = {}
): BayformGarageRoomRig {
  const isSoftwareGl = Boolean(options.isSoftwareGl);
  const nightUniform = { value: 0.0 };
  let disposed = false;
  let modelLoaded = false;
  let modelLoadStarted = false;

  const rootGroup = new THREE.Group();
  rootGroup.name = 'BayformGarageRoomRig';
  rootGroup.visible = false;
  parentGroup.add(rootGroup);

  const modelRoot = new THREE.Group();
  modelRoot.name = 'BayformGarageModelRoot';
  modelRoot.scale.setScalar(WORLD_UNITS_PER_METER);
  modelRoot.position.set(0, 0, 0); // floor_main sits exactly at Y = 0
  rootGroup.add(modelRoot);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.MeshStandardMaterial[] = [];

  function ensureModelLoaded() {
    if (disposed || modelLoadStarted) return;
    modelLoadStarted = true;
    const loader = getSharedGltfLoader();
    loader.load(
      GARAGE_ROOM_GLB_URL,
      (gltf) => {
        if (disposed || !gltf?.scene) return;
        const room = gltf.scene;
        room.children.forEach((child, idx) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.receiveShadow = idx === 0 || idx === 1;
          mesh.castShadow = false;
          if (mesh.geometry) ownedGeos.push(mesh.geometry);
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (!mat) return;
          ownedMats.push(mat);
          mat.toneMapped = true;
          // Ensure floor stays clean behind additive contact shadow & FX layers
          if (idx === 0 || idx === 1) {
            mat.roughness = isSoftwareGl ? 0.55 : 0.42;
          }
          mat.customProgramCacheKey = () => `bayform_room_v1_${idx}`;
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uBayNight = nightUniform;
            shader.vertexShader =
              BAYFORM_VERTEX_DECL +
              shader.vertexShader.replace('#include <begin_vertex>', BAYFORM_VERTEX_BODY);
            shader.fragmentShader =
              `#define KIND ${idx}\n` +
              BAYFORM_FRAGMENT_DECL +
              shader.fragmentShader.replace('#include <opaque_fragment>', BAYFORM_FRAGMENT_BODY);
          };
          mat.needsUpdate = true;
        });
        modelRoot.add(room);
        modelLoaded = true;
      },
      undefined,
      (err) => {
        console.warn('[BayformGarageRoom] Failed to load garage_room.glb:', err);
      }
    );
  }

  return {
    rootGroup,
    setVisible(visible: boolean) {
      rootGroup.visible = visible;
      if (visible) {
        ensureModelLoaded();
      }
    },
    setNightMix(mix: number) {
      nightUniform.value = THREE.MathUtils.clamp(Number(mix) || 0.0, 0.0, 1.0);
    },
    isModelLoaded: () => modelLoaded,
    dispose() {
      disposed = true;
      parentGroup.remove(rootGroup);
      ownedGeos.forEach((g) => g.dispose());
      ownedGeos.length = 0;
      ownedMats.forEach((m) => {
        m.map?.dispose?.();
        m.normalMap?.dispose?.();
        m.roughnessMap?.dispose?.();
        m.emissiveMap?.dispose?.();
        m.dispose?.();
      });
      ownedMats.length = 0;
    },
  };
}
