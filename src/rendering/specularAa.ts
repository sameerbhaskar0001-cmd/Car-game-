import * as THREE from 'three';

/**
 * Geometric / Normal Specular Anti-Aliasing — adapted from LibreCorsa (`specular-aa.ts`).
 *
 * Patches `THREE.ShaderChunk.lights_physical_fragment` once at engine startup before any
 * MeshStandardMaterial / MeshPhysicalMaterial programs compile. Applies the Kaplanyan /
 * Tokuyoshi screen-space NDF variance filter (`dFdx/dFdy` of geometric normal) to both
 * `material.roughness` and `material.clearcoatRoughness`, eliminating pixel-level specular
 * shimmer across curved Supercar clearcoat panels, metallic rims, and distant wet asphalt.
 */

/** Specular AA filter width (Kaplanyan / Tokuyoshi sigma^2 ~= 1/(2*pi)). */
const SPEC_AA_SIGMA2 = '0.15915494';
/** Variance cap in roughness^2 space — tightens sharp creases without making panels look chalky. */
const SPEC_AA_KAPPA = '0.18';

let installed = false;

/**
 * Installs geometric specular anti-aliasing into Three.js's shared physical lighting chunk.
 * Safe to call repeatedly; patches once per runtime.
 */
export function installSpecularAa(): boolean {
  if (installed) return true;

  const chunk = THREE.ShaderChunk.lights_physical_fragment;
  if (!chunk) return false;

  const needle = 'material.roughness = max( roughnessFactor, 0.0525 );';
  if (!chunk.includes(needle)) {
    return false;
  }

  // Inject right after Three sets `material.roughness` so both base roughness and
  // clearcoat roughness stay clamped and shimmer-free on curved automotive bodywork and roads.
  const baseInjection = `${needle}
	{
		vec3 _lcDndu = dFdx( normal );
		vec3 _lcDndv = dFdy( normal );
		float _lcVar = ${SPEC_AA_SIGMA2} * ( dot( _lcDndu, _lcDndu ) + dot( _lcDndv, _lcDndv ) );
		float _lcKr = min( 2.0 * _lcVar, ${SPEC_AA_KAPPA} );
		material.roughness = sqrt( clamp( material.roughness * material.roughness + _lcKr, 0.00275, 1.0 ) );
	}`;

  let patched = chunk.replace(needle, baseInjection);

  const clearcoatNeedle = 'material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );';
  if (patched.includes(clearcoatNeedle)) {
    const clearcoatInjection = `${clearcoatNeedle}
	{
		vec3 _lcCcDndu = dFdx( clearcoatNormal );
		vec3 _lcCcDndv = dFdy( clearcoatNormal );
		float _lcCcVar = ${SPEC_AA_SIGMA2} * ( dot( _lcCcDndu, _lcCcDndu ) + dot( _lcCcDndv, _lcCcDndv ) );
		float _lcCcKr = min( 2.0 * _lcCcVar, ${SPEC_AA_KAPPA} );
		material.clearcoatRoughness = sqrt( clamp( material.clearcoatRoughness * material.clearcoatRoughness + _lcCcKr, 0.00275, 1.0 ) );
	}`;
    patched = patched.replace(clearcoatNeedle, clearcoatInjection);
  }

  THREE.ShaderChunk.lights_physical_fragment = patched;
  installed = true;
  return true;
}

export function isSpecularAaInstalled(): boolean {
  return installed;
}
