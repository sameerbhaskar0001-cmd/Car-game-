import * as THREE from 'three';

/**
 * Exact Kaplanyan & Hill / Tokuyoshi Specular Anti-Aliasing —
 * adapted from LibreCorsa (`specular-aa.ts`) for Three.js r183 PBR shaders.
 *
 * Computes screen-space normal variance strictly from the normal-map perturbation
 * residual (`deltaN = normal - nonPerturbedNormal`):
 *  - Smooth curved Supercar body panels (`normal == nonPerturbedNormal`) experience
 *    ZERO artificial roughness blur, keeping clearcoat highlights razor-sharp.
 *  - Normal-mapped road tarmac, carbon weave, and performance tyre treads filter
 *    sub-pixel normal variation cleanly into roughness so distant speculars never shimmer.
 *
 * Installing via `installSpecularAa()` patches `THREE.ShaderChunk.lights_physical_fragment`
 * once at startup with zero per-material program fragmentation or shader recompile stalls.
 */

export interface SpecularAaOptions {
  /** Variance scale (default 0.35 for painted/road surfaces). */
  strength?: number;
  /** Maximum variance clamp added to alpha^2 (default 0.18). */
  threshold?: number;
}

let globalSpecularAaInstalled = false;

function buildBaseSpecularAaGlsl(strength: number, threshold: number): string {
  return /* glsl */ `
#if defined( USE_NORMALMAP ) || defined( USE_BUMPMAP )
{
  // Exact perturbation-only NDF variance (normal - nonPerturbedNormal):
  // preserves razor-sharp clearcoat on smooth curved car panels while killing normal-map shimmer.
  vec3 lcSpecAaDelta = normal - nonPerturbedNormal;
  vec3 lcSpecAaDndx = dFdx( lcSpecAaDelta );
  vec3 lcSpecAaDndy = dFdy( lcSpecAaDelta );
  float lcSpecAaVar = dot( lcSpecAaDndx, lcSpecAaDndx ) + dot( lcSpecAaDndy, lcSpecAaDndy );
  float lcSpecAaKernel = min( 2.0 * lcSpecAaVar * ${strength.toFixed(3)}, ${threshold.toFixed(3)} );
  material.roughness = sqrt( clamp( material.roughness * material.roughness + lcSpecAaKernel, 0.0, 1.0 ) );
}
#endif
`;
}

function buildClearcoatSpecularAaGlsl(strength: number, threshold: number): string {
  const ccThreshold = threshold * 0.72;
  return /* glsl */ `
#if defined( USE_CLEARCOAT_NORMALMAP )
{
  vec3 lcCcDelta = clearcoatNormal - nonPerturbedNormal;
  vec3 lcCcDndx = dFdx( lcCcDelta );
  vec3 lcCcDndy = dFdy( lcCcDelta );
  float lcCcVar = dot( lcCcDndx, lcCcDndx ) + dot( lcCcDndy, lcCcDndy );
  float lcCcKernel = min( 2.0 * lcCcVar * ${strength.toFixed(3)}, ${ccThreshold.toFixed(3)} );
  material.clearcoatRoughness = sqrt( clamp( material.clearcoatRoughness * material.clearcoatRoughness + lcCcKernel, 0.0, 1.0 ) );
}
#endif
`;
}

function buildSpecularAaGlsl(strength: number, threshold: number): string {
  return `${buildBaseSpecularAaGlsl(strength, threshold)}\n#ifdef USE_CLEARCOAT\n${buildClearcoatSpecularAaGlsl(strength, threshold)}\n#endif`;
}

/**
 * Globally installs exact perturbation-only Tokuyoshi/Kaplanyan Specular AA into
 * Three.js `ShaderChunk.lights_physical_fragment` once at engine boot.
 */
export function installSpecularAa(options: SpecularAaOptions = {}): boolean {
  if (globalSpecularAaInstalled) return true;
  let chunk = THREE.ShaderChunk.lights_physical_fragment;
  if (!chunk) return false;
  if (chunk.includes('lcSpecAaDelta')) {
    globalSpecularAaInstalled = true;
    return true;
  }

  const strength = THREE.MathUtils.clamp(options.strength ?? 0.35, 0.05, 1.2);
  const threshold = THREE.MathUtils.clamp(options.threshold ?? 0.18, 0.04, 0.45);
  const baseAnchor = 'material.roughness = min( material.roughness, 1.0 );';
  const ccAnchor = 'material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );';

  if (chunk.includes(baseAnchor)) {
    chunk = chunk.replace(baseAnchor, `${baseAnchor}\n${buildBaseSpecularAaGlsl(strength, threshold)}`);
  } else {
    chunk = `${chunk}\n${buildBaseSpecularAaGlsl(strength, threshold)}`;
  }

  if (chunk.includes(ccAnchor)) {
    chunk = chunk.replace(ccAnchor, `${ccAnchor}\n${buildClearcoatSpecularAaGlsl(strength, threshold)}`);
  }

  THREE.ShaderChunk.lights_physical_fragment = chunk;
  globalSpecularAaInstalled = true;
  return true;
}

export function isSpecularAaInstalled(): boolean {
  return globalSpecularAaInstalled;
}

/**
 * Per-material Specular AA helper (no-op if global `installSpecularAa()` is already active,
 * otherwise patches the material with a deterministic `customProgramCacheKey`).
 */
export function applySpecularAa<T extends THREE.Material>(
  material: T,
  options: SpecularAaOptions = {}
): T {
  if (!material || globalSpecularAaInstalled) return material;
  if (!(material instanceof THREE.MeshStandardMaterial)) return material;
  if (material.userData?.lcSpecAaPatched) return material;

  const strength = Number(THREE.MathUtils.clamp(options.strength ?? 0.35, 0.05, 1.2).toFixed(2));
  const threshold = Number(THREE.MathUtils.clamp(options.threshold ?? 0.18, 0.04, 0.45).toFixed(2));
  const cacheSuffix = `|lc_spec_aa_v3_${strength}_${threshold}`;

  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return `${base}${cacheSuffix}`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') {
      prevCompile(shader, renderer);
    }
    if (!shader.fragmentShader.includes('lcSpecAaDelta')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>\n${buildSpecularAaGlsl(strength, threshold)}`
      );
    }
  };

  material.userData = {
    ...(material.userData || {}),
    lcSpecAaPatched: true,
    lcSpecAaStrength: strength,
    lcSpecAaThreshold: threshold,
  };
  material.needsUpdate = true;
  return material;
}

export function applySpecularAaToObject(
  root: THREE.Object3D,
  options: SpecularAaOptions = {}
): void {
  if (!root || globalSpecularAaInstalled) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      for (let i = 0; i < mesh.material.length; i++) {
        applySpecularAa(mesh.material[i], options);
      }
    } else {
      applySpecularAa(mesh.material, options);
    }
  });
}
