import * as THREE from 'three';

/**
 * Tyre Rubber Tread, Performance Sidewall & Wet-Rubber Sheen Shader
 * Adapted from LibreCorsa (`tyre-look.ts`) for Chase Master.
 *
 * Deep Upgrade Part 2:
 *  - Added `uTyreWetness` uniform synced to road wetness: darkens wet rubber (`mix(1.0, 0.54, wet)`)
 *    and lowers wet tread/sidewall roughness (`0.42–0.58`) for authentic satin-glossy rain rubber!
 *  - Sharpened tread-shoulder vs performance sidewall contrast & subtle radial tread grooves.
 *  - Keeps module-top uniform registry declaration (zero TDZ risk) and deterministic
 *    `customProgramCacheKey()` (`lc26_tyre_look_v2`).
 */

export const TYRE_RUBBER_HEX = 0x262b33; // subtle matte vulcanised charcoal (reads cleanly in dark studio, never pure #000000 cutout)
export const TYRE_ROUGHNESS = 0.88; // multiplied by roughnessMap (0.89-0.97) => exact 0.78-0.86 matte rubber
export const TYRE_SHEEN = 0.13; // gentle curved sidewall edge catchlight (zero waxy plastic glare)
export const TYRE_SHEEN_ROUGHNESS = 0.78;
export const TYRE_SHEEN_COLOR_HEX = 0x566070;
export const TYRE_ENV_INTENSITY = 0.46; // soft overhead/sky reflection across curved sidewalls
export const TYRE_BUMP_SCALE = 0.00024; // tuned cleanly to WORLD_UNITS_PER_METER car scale

export interface RubberGrainTextures {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedRubberGrainTextures: RubberGrainTextures | null = null;

/**
 * Generates and caches a single lightweight 512×512 procedural vulcanised rubber
 * micro-grain + subtle tread/sidewall variation bump & roughness texture pair.
 * Zero external requests; shared across all 13 supercars.
 */
export function getSharedRubberGrainTextures(): RubberGrainTextures {
  if (cachedRubberGrainTextures) return cachedRubberGrainTextures;

  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Deterministic pseudo-random PRNG (zero Math.random shimmer between reloads)
  let seed = 0x5f3759df;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (bCtx && rCtx) {
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);
    const bData = bImg.data;
    const rData = rImg.data;

    for (let y = 0; y < size; y++) {
      const v = y / size;
      // Subtle molded sidewall rib bands near outer thirds + gentle tread channels mid-band
      const isBand = Math.abs(Math.sin(v * Math.PI * 10.0));
      const rib = isBand > 0.90 ? 18 : 0;
      const groove = v > 0.24 && v < 0.76 ? (Math.sin(v * Math.PI * 16.0) > 0.72 ? -34 : 0) : 0;

      for (let x = 0; x < size; x++) {
        const u = x / size;
        // Fine vulcanised rubber pebble grain + angled micro-siipes in tread center
        const n1 = rand();
        const n2 = Math.sin((x * 0.37 + y * 0.19) * 0.85) * 0.5 + 0.5;
        const grain = (n1 * 0.72 + n2 * 0.28 - 0.5) * 44;
        const sipe =
          v > 0.26 && v < 0.74 && Math.sin(u * Math.PI * 48.0 + Math.abs(v - 0.5) * 18.0) > 0.82
            ? -26
            : 0;

        const bumpVal = Math.max(0, Math.min(255, Math.round(132 + grain + rib + groove + sipe)));
        // Roughness map sits tightly around 0.89..0.97 (227..248) => with TYRE_ROUGHNESS=0.88 gives exact 0.78..0.855 matte rubber
        const roughVal = Math.max(
          227,
          Math.min(248, Math.round(237 + (0.5 - n1) * 16 + (groove < 0 ? 8 : 0) - (rib > 0 ? 6 : 0)))
        );

        const idx = (y * size + x) * 4;
        bData[idx] = bumpVal;
        bData[idx + 1] = bumpVal;
        bData[idx + 2] = bumpVal;
        bData[idx + 3] = 255;

        rData[idx] = roughVal;
        rData[idx + 1] = roughVal;
        rData[idx + 2] = roughVal;
        rData[idx + 3] = 255;
      }
    }

    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 2);
  roughnessMap.needsUpdate = true;

  cachedRubberGrainTextures = { bumpMap, roughnessMap };
  return cachedRubberGrainTextures;
}

export interface TyreLookUniforms {
  uTyreScuff: { value: number };
  uTyreWear: { value: number };
  uTyreDirt: { value: number };
  uTyreGraining: { value: number };
  uTyreHeat: { value: number };
  uTyreWetness: { value: number };
}

// IMPORTANT: Declared BEFORE createTyreLookUniforms() to avoid TDZ errors on ES module init!
const registeredTyreUniforms: TyreLookUniforms[] = [];

export function createTyreLookUniforms(): TyreLookUniforms {
  const u: TyreLookUniforms = {
    uTyreScuff: { value: 0.20 },
    uTyreWear: { value: 0.06 },
    uTyreDirt: { value: 0.0 },
    uTyreGraining: { value: 0.0 },
    uTyreHeat: { value: 0.0 },
    uTyreWetness: { value: 0.0 },
  };
  registeredTyreUniforms.push(u);
  return u;
}

export const sharedPlayerTyreUniforms: TyreLookUniforms = createTyreLookUniforms();

export function setTyreLookState(
  uniforms: TyreLookUniforms,
  scuff01: number,
  wear01: number,
  dirt01: number,
  graining01: number,
  heat01: number,
  wetness01 = 0.0
): void {
  uniforms.uTyreScuff.value = Math.max(0, Math.min(1, scuff01));
  uniforms.uTyreWear.value = Math.max(0, Math.min(1, wear01));
  uniforms.uTyreDirt.value = Math.max(0, Math.min(1, dirt01));
  uniforms.uTyreGraining.value = Math.max(0, Math.min(1, graining01));
  uniforms.uTyreHeat.value = Math.max(0, Math.min(1, heat01));
  uniforms.uTyreWetness.value = Math.max(0, Math.min(1, wetness01));
}

let playerScuff = 0.20;
let playerWear = 0.06;
let playerDirt = 0.0;
let playerGraining = 0.0;
let playerHeat = 0.0;
let playerWetness = 0.0;

/**
 * Updates shared player tyre state each frame (heat, scuff, off-road dirt, showroom polish, and rain wetness).
 */
export function updatePlayerTyreLook(
  dt: number,
  speedKmh: number,
  isDrifting: boolean,
  isOffRoad: boolean,
  isShowroom = false,
  roadWetness01 = 0.0
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  if (isShowroom) {
    playerScuff = 0.14;
    playerWear = 0.03;
    playerDirt = 0.0;
    playerGraining = 0.0;
    playerHeat = 0.0;
    playerWetness = 0.0;
    setTyreLookState(sharedPlayerTyreUniforms, playerScuff, playerWear, playerDirt, playerGraining, playerHeat, 0.0);
    return;
  }

  const speed01 = Math.min(1, Math.max(0, speedKmh / 240));
  const targetWet = Math.max(0, Math.min(1, Number(roadWetness01) || 0));
  // Wet roads wash dirt off faster and cool rubber slightly
  playerWetness += (targetWet - playerWetness) * Math.min(1, safeDt * 2.5);

  const heatTarget = isDrifting
    ? Math.max(0.45, 0.92 - playerWetness * 0.35)
    : speed01 * (0.42 - playerWetness * 0.18);
  const heatRate = heatTarget > playerHeat ? 0.55 : 0.25;
  playerHeat += (heatTarget - playerHeat) * Math.min(1, safeDt * heatRate);

  if (isDrifting) {
    playerScuff = Math.min(0.88, playerScuff + safeDt * 0.085);
    playerGraining = Math.min(0.56, playerGraining + safeDt * 0.075);
    playerWear = Math.min(0.65, playerWear + safeDt * 0.012);
  } else {
    playerGraining = Math.max(0, playerGraining - safeDt * (0.045 + playerWetness * 0.06));
  }

  if (isOffRoad && speedKmh > 12) {
    playerDirt = Math.min(0.75, playerDirt + safeDt * 0.30);
  } else if (speedKmh > 35) {
    playerDirt = Math.max(0, playerDirt - safeDt * (0.16 + playerWetness * 0.24));
  }

  setTyreLookState(
    sharedPlayerTyreUniforms,
    playerScuff,
    playerWear,
    playerDirt,
    playerGraining,
    playerHeat,
    playerWetness
  );
}

export function setTyreLookQuality(_tier: 'low' | 'medium' | 'high' | string): void {
  // Tyre shader runs as a single lightweight PBR patch across all quality tiers.
}

export function resetPlayerTyreLook(): void {
  playerScuff = 0.20;
  playerWear = 0.06;
  playerDirt = 0.0;
  playerGraining = 0.0;
  playerHeat = 0.0;
  playerWetness = 0.0;
  setTyreLookState(sharedPlayerTyreUniforms, playerScuff, playerWear, playerDirt, playerGraining, playerHeat, 0.0);
}

/**
 * Patches a tyre `MeshStandardMaterial` with LibreCorsa vulcanized rubber tread grooves,
 * performance sidewall ring contrast, thermal scuff/dirt modulation, and wet-rubber rain sheen.
 */
export function patchTyreLook(
  mat: THREE.MeshStandardMaterial,
  uniforms: TyreLookUniforms = sharedPlayerTyreUniforms
): THREE.MeshStandardMaterial {
  if (mat.userData.__lc26TyrePatched) return mat;
  mat.userData.__lc26TyrePatched = true;

  mat.color.setHex(0x0f1217);
  mat.roughness = 0.88;
  mat.metalness = 0.03;
  mat.envMapIntensity = 0.34;

  const prevOnBefore = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey
    ? mat.customProgramCacheKey.bind(mat)
    : null;

  mat.customProgramCacheKey = () => {
    const base = prevKey ? prevKey() : '';
    return base ? `${base}|lc26_tyre_look_v2` : 'lc26_tyre_look_v2';
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBefore) prevOnBefore(shader, renderer);

    shader.uniforms.uTyreScuff = uniforms.uTyreScuff;
    shader.uniforms.uTyreWear = uniforms.uTyreWear;
    shader.uniforms.uTyreDirt = uniforms.uTyreDirt;
    shader.uniforms.uTyreGraining = uniforms.uTyreGraining;
    shader.uniforms.uTyreHeat = uniforms.uTyreHeat;
    shader.uniforms.uTyreWetness = uniforms.uTyreWetness;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vLc26TyreLocalPos;
        varying vec3 vLc26TyreLocalNormal;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vLc26TyreLocalPos = position;
        vLc26TyreLocalNormal = normalize(normal);
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTyreScuff;
        uniform float uTyreWear;
        uniform float uTyreDirt;
        uniform float uTyreGraining;
        uniform float uTyreHeat;
        uniform float uTyreWetness;
        varying vec3 vLc26TyreLocalPos;
        varying vec3 vLc26TyreLocalNormal;

        float lc26TyreHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float lc26TyreNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = lc26TyreHash(i);
          float b = lc26TyreHash(i + vec2(1.0, 0.0));
          float c = lc26TyreHash(i + vec2(0.0, 1.0));
          float d = lc26TyreHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          // Separate tyre sidewall (facing outward along local X) from radial tread contact face
          float sidewallMask = smoothstep(0.46, 0.80, abs(vLc26TyreLocalNormal.x));
          float treadMask = 1.0 - sidewallMask;
          float angle = atan(vLc26TyreLocalPos.z, vLc26TyreLocalPos.y);
          float rad = length(vLc26TyreLocalPos.yz);

          // Circumferential rain channels + crisp angled shoulder sipes on tread band
          float acrossTread = vLc26TyreLocalPos.x * 1650.0;
          float circGroove = smoothstep(0.58, 0.90, abs(sin(acrossTread * 2.2)));
          float chevronSipe = smoothstep(0.65, 0.92, sin(angle * 34.0 + abs(acrossTread) * 1.4));
          float treadDepth = clamp(circGroove * 0.55 + chevronSipe * 0.35, 0.0, 1.0);

          // Subtle performance sidewall satin molding rings (high-contrast rim-guard step)
          float ringRib = smoothstep(0.55, 0.92, sin(rad * 2600.0)) * 0.14;
          float grain = lc26TyreNoise(vec2(angle * 22.0, acrossTread * 0.55));

          // Matte charcoal vulcanized rubber (darker recessed grooves, subtle sidewall contrast against dark rims)
          vec3 dryTread = vec3(0.048, 0.053, 0.062) * (0.76 + 0.34 * (1.0 - treadDepth));
          dryTread += vec3(0.022, 0.022, 0.024) * (uTyreScuff * 0.72 + uTyreGraining * grain * 0.65);
          dryTread = mix(dryTread, vec3(0.030, 0.033, 0.039), uTyreWear * 0.45);
          // Warm thermal sheen from high-speed drifting
          dryTread += vec3(0.014, 0.008, 0.004) * uTyreHeat;

          // Textured dark charcoal satin sidewall with subtle rim-guard rib definition
          vec3 drySidewall = vec3(0.042, 0.047, 0.056) * (0.88 + ringRib);

          vec3 rubber = mix(dryTread, drySidewall, sidewallMask);

          // Off-road dust/dirt clings mostly to tread grooves & outer shoulder
          vec3 dirtCol = vec3(0.24, 0.19, 0.14);
          float dirtMask = uTyreDirt * treadMask * (0.55 + 0.45 * grain);
          rubber = mix(rubber, dirtCol, clamp(dirtMask, 0.0, 0.65));

          // Wet-rubber darkening in Light Rain / Heavy Storm (deep obsidian wet vulcanized rubber!)
          float wet = clamp(uTyreWetness, 0.0, 1.0);
          rubber *= mix(1.0, 0.54, wet * (0.85 + 0.15 * treadMask));

          diffuseColor.rgb = mix(diffuseColor.rgb * 0.32 + rubber * 0.84, rubber, 0.76);
        }
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        {
          float sidewallMaskR = smoothstep(0.46, 0.80, abs(vLc26TyreLocalNormal.x));
          float treadMaskR = 1.0 - sidewallMaskR;
          float wetR = clamp(uTyreWetness, 0.0, 1.0);

          // Dry sidewall & tread are calibrated matte vulcanised rubber (0.78-0.86), catching soft sidewall curvature
          float dryTreadRough = clamp(0.84 - uTyreScuff * 0.05 - uTyreHeat * 0.06 + uTyreDirt * 0.06, 0.76, 0.92);
          float drySideRough = 0.80;
          float baseRough = mix(dryTreadRough, drySideRough, sidewallMaskR);

          // Wet rubber gets an authentic glossy-satin water film (tread ~0.44, sidewall ~0.40)
          float wetRough = mix(0.46, 0.38, sidewallMaskR);
          roughnessFactor = mix(baseRough, wetRough, wetR * 0.88);
        }
        `
      );
  };

  mat.needsUpdate = true;
  return mat;
}
