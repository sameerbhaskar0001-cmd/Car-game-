import * as THREE from 'three';
import { createStradaCarInstance, isStradaCarId } from './StradaCarMeshLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getSharedGltfLoader, getMaxPbrAnisotropy } from './PbrAssetManager.js';
import { createRearLicensePlateMesh } from './CarCosmetics3D.js';
import {
  loadExtractedTrafficVehicle,
  createTrafficVehicleClone,
} from './TrafficVehiclePackLoader.js';
import {
  cleanPortedCarMaterial,
  untrackCarMaterial,
} from '../rendering/portedCarMaterials';
import {
  tagPaintDetail,
  resolveGaragePaintFinish,
} from '../rendering/paintFinish';
import {
  getSharedRubberGrainTextures,
  TYRE_BUMP_SCALE,
  TYRE_ENV_INTENSITY,
  TYRE_ROUGHNESS,
  TYRE_RUBBER_HEX,
  TYRE_SHEEN,
  TYRE_SHEEN_COLOR_HEX,
  TYRE_SHEEN_ROUGHNESS,
} from '../rendering/tyreLook';
import { createVehicleContactShadowRig } from '../rendering/tyreContactShadow';
import { getCarbonTextures } from '../rendering/carPersonalizationFX';

/**
 * Universal AAA High-Poly Supercar Loader (Draco GLB + Royal Asphalt Material Pipeline).
 *
 * Supports any Draco-compressed .glb supercar in /public/models/supercars/:
 *  - Decodes Draco geometry on a single shared WASM decoder
 *  - Applies yawPivot rotation BEFORE grounding & stance scaling (supports +Z, -Z, +X, -X source axes!)
 *  - Upgrades paint to high-contrast Dual-Clearcoat Metallic Physical PBR (preserving stock liveries when configured!)
 *  - Upgrades carbon fiber weave to glossy clearcoat carbon & glass to reflective tinted clearcoat
 *  - Neutralizes real-world brand badges & darkens chassis underbodies for authentic barrel-roll undersides
 *  - Sets white/ice-blue LED front headlights & dynamic brake-reactive crimson taillights (plus custom flush LED blades where source GLB lacks separate taillight mats)
 *  - Attaches rich procedural NormalBlending Contact Shadow flush beneath tires so cars sit heavy on asphalt
 *  - Auto-centers wheel axle pivots from geometry bounds for zero-wobble spin & front steering
 */
export const SUPERCAR_CATALOG = {
  v12_goblin: {
    id: 'v12_goblin',
    modelFile: '/models/supercars/v12_goblin.glb',
    defaultPaintHex: '#2f7a1f', // Venom Metallic Green matching reference screenshot
    useCatalogColorAsStock: true,
    paintMetalness: 0.78,
    paintRoughness: 0.16,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.04,
    targetLength: 0.0212,
    stanceWidthScale: 1.03,
    stanceHeightScale: 1.0,
    yawOffsetRad: Math.PI, // nose faces -Z in source GLB -> rotate PI to +Z forward
    wheelNodeNames: {
      fl: 'car_wheel_FL',
      fr: 'car_wheel_FR',
      rl: 'car_wheel_BL',
      rr: 'car_wheel_BR',
    },
    bodyMaterialMatchers: ['clearcoat'],
    texturedBodyMatchers: ['car_body'],
    glassMaterialMatchers: ['car_glass'],
    headlightMaterialMatchers: [],
    taillightMaterialMatchers: [],
    brakeRotorMatchers: [],
    darkUnderbodyMatchers: [],
    debadgeMaterialMatchers: [],
  },
  apex_g82: {
    id: 'apex_g82',
    modelFile: '/models/supercars/apex_g82.glb',
    defaultPaintHex: '#929a9c',
    paintMetalness: 0.58,
    paintRoughness: 0.22,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.045,
    targetLength: 0.0214,
    stanceWidthScale: 1.04,
    stanceHeightScale: 0.96,
    yawOffsetRad: 0, // nose already faces +Z
    wheelNodeNames: {
      fl: '3DWheel Front L',
      fr: '3DWheel Front R',
      rl: '3DWheel Rear L',
      rr: '3DWheel Rear R',
    },
    bodyMaterialMatchers: ['painttnr_material'],
    texturedBodyMatchers: ['coloured_material'],
    glassMaterialMatchers: ['window_material'],
    headlightMaterialMatchers: ['lightd_material'], // preserves original GLB texture at 0.4 emissiveIntensity
    taillightMaterialMatchers: ['phong1'],
    brakeRotorMatchers: ['brakedisc', 'calliper'],
    darkUnderbodyMatchers: ['base_material'],
    debadgeMaterialMatchers: ['badge'],
  },
  solstice_ie: {
    id: 'solstice_ie',
    modelFile: '/models/supercars/solstice_ie.glb',
    defaultPaintHex: null, // preserves Sketchfab Blue-to-Gold Iridescent Carbon design by default; custom Garage paint recolors cleanly
    preserveTextureWhenDefaultPaint: true,
    sketchfabIridescentPreset: 'apollo_ie',
    paintMetalness: 0.64,
    paintRoughness: 0.21,
    targetLength: 0.0218,
    stanceWidthScale: 1.03,
    stanceHeightScale: 1.0,
    yawOffsetRad: 0, // nose already faces +Z
    wheelNodeNames: {},
    bodyMaterialMatchers: ['apollo_body', 'carbon1_material', 'carbon1m_material'],
    texturedBodyMatchers: ['coloured_material', 'lighta_material', 'interiora_material'],
    matteTrimMatchers: ['grille1a_material', 'grille2a_material', 'black1'],
    glassMaterialMatchers: ['glass', 'windowinside'],
    headlightMaterialMatchers: ['hud_leds'],
    taillightMaterialMatchers: ['glass_red'],
    brakeRotorMatchers: ['ext_disc', 'brake_caliper', 'ext_caliper'],
    darkUnderbodyMatchers: ['base_material'],
    debadgeMaterialMatchers: ['logo_belt', 'logo_seats'],
  },
  valkyr_aero: {
    id: 'valkyr_aero',
    modelFile: '/models/supercars/valkyr_aero.glb',
    defaultPaintHex: '#264721', // Authentic British Racing Green matching GLB & reference screenshot
    useCatalogColorAsStock: true,
    paintMetalness: 0.62,
    paintRoughness: 0.18,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.045,
    targetLength: 0.0218,
    stanceWidthScale: 1.04,
    stanceHeightScale: 1.0,
    yawOffsetRad: -Math.PI / 2, // nose faces +X in source GLB -> rotate -PI/2 to +Z forward
    wheelNodeNames: {},
    bodyMaterialMatchers: ['ethanol_silver', 'textured2a_material'],
    texturedBodyMatchers: ['textureda_material', 'lighta_material'],
    matteTrimMatchers: ['grille1a_material', 'grille2a_material', 'grille3a_material', 'grille4a_material'],
    glassMaterialMatchers: ['window_material', 'windowinside_material'],
    headlightMaterialMatchers: [],
    taillightMaterialMatchers: [],
    brakeRotorMatchers: ['calliper'],
    darkUnderbodyMatchers: ['base_material'],
    debadgeMaterialMatchers: [],
  },
  razor_f82: {
    id: 'razor_f82',
    modelFile: '/models/supercars/razor_f82.glb',
    defaultPaintHex: null, // preserves custom Razor widebody livery by default; custom Garage paint recolors cleanly
    preserveTextureWhenDefaultPaint: true,
    paintMetalness: 0.36,
    paintRoughness: 0.22,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.045,
    targetLength: 0.0214,
    stanceWidthScale: 1.03,
    stanceHeightScale: 0.96,
    yawOffsetRad: Math.PI, // front lights at -Z, rear at +Z -> rotate PI to +Z forward
    wheelNodeNames: {},
    bodyMaterialMatchers: ['chassis.009'],
    texturedBodyMatchers: [],
    tyreMaterialMatchers: ['wheel.009'], // wheel.009 is the Bridgestone Potenza tyre mesh
    clearGlassMaterialMatchers: ['glass_-_glass'],
    glassMaterialMatchers: ['glass.002', 'glass.003'],
    headlightMaterialMatchers: ['left_front_light', 'right_front_light'],
    taillightMaterialMatchers: ['left_rear_light', 'right_rear_light'],
    brakeRotorMatchers: ['bluepad', 'wheel.010'], // wheel.010 is the slotted brake disc rotor
    darkUnderbodyMatchers: [],
    debadgeMaterialMatchers: ['spoon', 'wheel.007'], // spoon = roundels; wheel.007 = invisible alpha:0 duplicate
  },
  ferrari: {
    id: 'ferrari',
    modelFile: '/models/supercars/ferrari.glb',
    defaultPaintHex: '#eceef0', // Pearl White matching 2023 SF90 XX Stradale reference screenshot
    useCatalogColorAsStock: true,
    paintMetalness: 0.38,
    paintRoughness: 0.20,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.04,
    targetLength: 0.0206,
    stanceWidthScale: 1.04,
    stanceHeightScale: 0.98,
    // ferrari.glb nose points toward -Z; rotate PI to face +Z track forward
    yawOffsetRad: Math.PI,
    wheelNodeNames: {
      fl: 'wheel_fl',
      fr: 'wheel_fr',
      rl: 'wheel_rl',
      rr: 'wheel_rr',
    },
    steeringWheelNodeName: 'steering_wheel',
    bodyMaterialMatchers: ['body_color', 'body', 'paint', 'carpaint', 'metallic'],
    texturedBodyMatchers: [],
    clearGlassMaterialMatchers: ['projector_glass'],
    glassMaterialMatchers: ['glass_gray', 'windshield', 'window'],
    headlightMaterialMatchers: ['turn_signal_led', 'drl'],
    taillightMaterialMatchers: ['taillight', 'rear_light', 'brake_light'],
    brakeRotorMatchers: ['brake', 'disc', 'rotor', 'caliper'],
    darkUnderbodyMatchers: [],
    debadgeMaterialMatchers: [],
  },
  silver_arrow: {
    id: 'silver_arrow',
    modelFile: '/models/supercars/silver_arrow.glb',
    defaultPaintHex: null, // preserves authentic embedded F1 Charcoal/Red/Silver racing livery (amgprojone_paint)
    preserveTextureWhenDefaultPaint: true,
    paintMetalness: 0.50,
    paintRoughness: 0.20,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.045,
    paintEnvMapIntensity: 1.08,
    targetLength: 0.0218,
    stanceWidthScale: 1.04,
    stanceHeightScale: 1.0,
    yawOffsetRad: 0, // runninglight at +Z, taillight at -Z -> nose already faces +Z
    wheelNodeNames: {},
    bodyMaterialMatchers: ['amgprojone_paint'],
    texturedBodyMatchers: ['amgprojone_headlight', 'amgprojone_lightsnormal'],
    matteTrimMatchers: ['amgprojone_coloured', 'amgprojone_plastic', 'amgprojone_decal_grill1'],
    clearGlassMaterialMatchers: ['amgprojone_clearglass', 'amgprojone_clearglass2'],
    glassMaterialMatchers: ['amgprojone_glass.005'],
    headlightMaterialMatchers: ['amgprojone_runninglight'],
    taillightMaterialMatchers: ['amgprojone_taillight', 'amgprojone_redglass'],
    brakeRotorMatchers: [],
    alloyMaterialMatchers: ['amgprojone_wheels'],
    darkUnderbodyMatchers: ['amgprojone_detail_underbody'],
    debadgeMaterialMatchers: ['decal_symbol'],
  },
  lemans_proto: {
    id: 'lemans_proto',
    modelFile: '/models/supercars/lemans_proto.glb',
    defaultPaintHex: '#101216', // Glossy Jet Black matching reference screenshot
    useCatalogColorAsStock: true,
    paintMetalness: 0.72,
    paintRoughness: 0.16,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.04,
    paintEnvMapIntensity: 1.25,
    glassOpacity: 0.54,
    targetLength: 0.0222,
    stanceWidthScale: 1.03,
    stanceHeightScale: 1.0,
    yawOffsetRad: -Math.PI / 2, // H._Light at +X, Brakelamp/Exhaust at -X -> rotate -PI/2 to +Z
    wheelNodeNames: {},
    bodyMaterialMatchers: ['main_color'],
    texturedBodyMatchers: [],
    clearGlassMaterialMatchers: ['headlamp_glass'],
    glassMaterialMatchers: ['window'],
    // Keep 'headlamp' out of headlightMaterialMatchers so the entire rectangular housing bucket isn't turned solid white!
    headlightMaterialMatchers: ['h._light'],
    taillightMaterialMatchers: ['brakelamp'],
    brakeRotorMatchers: [],
    alloyMaterialMatchers: ['rims'],
    darkUnderbodyMatchers: ['dark', 'black'],
    debadgeMaterialMatchers: [],
  },
  scion_gt: {
    id: 'scion_gt',
    modelFile: '/models/supercars/scion_gt.glb',
    defaultPaintHex: '#b91c22', // Vibrant true crimson consistent across Lobby, Garage & Race
    useCatalogColorAsStock: true,
    paintMetalness: 0.44,
    paintRoughness: 0.20,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.045,
    paintEnvMapIntensity: 1.22,
    isKaijuHeroEdition: true,
    targetLength: 0.0212,
    stanceWidthScale: 1.04,
    stanceHeightScale: 0.96,
    yawOffsetRad: 0, // reverse_light & redglass at -Z -> nose already faces +Z
    wheelNodeNames: {},
    bodyMaterialMatchers: ['body'],
    texturedBodyMatchers: ['lights_lod0', 'interior_lod0'],
    matteTrimMatchers: ['nodamage_lod0', 'grille', 'black', 'material.002', 'plastic.002', 'plastic2'],
    redAccentMaterialMatchers: [],
    clearGlassMaterialMatchers: ['glass2.001'],
    glassMaterialMatchers: ['window.001', 'black_glass'],
    darkReflectorMatchers: ['reflector'],
    headlightMaterialMatchers: [],
    taillightMaterialMatchers: ['detail_glass_red', 'redglass'],
    brakeRotorMatchers: ['brakes'],
    darkUnderbodyMatchers: ['undercarriage', 'bottom'],
    debadgeMaterialMatchers: [],
  },
  gtr_18: {
    id: 'gtr_18',
    modelFile: '/models/supercars/mclaren_p1_gtr.glb',
    defaultPaintHex: null, // preserves authentic yellow & dark green P1 GTR racing livery by default; Garage recolors cleanly!
    preserveTextureWhenDefaultPaint: true,
    paintMetalness: 0.34,
    paintRoughness: 0.22,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.04,
    targetLength: 0.0218,
    stanceWidthScale: 1.04,
    stanceHeightScale: 0.99,
    yawOffsetRad: Math.PI, // headlights at -Z, wing/taillights at +Z -> rotate PI to +Z forward
    wheelNodeNames: {
      fl: 'wheel_fl',
      fr: 'wheel_fr',
      rl: 'wheel_rl',
      rr: 'wheel_rr',
    },
    bodyMaterialMatchers: ['main_body', 'wing'],
    texturedBodyMatchers: [],
    matteTrimMatchers: [
      'vents',
      'plastic',
      'headlight_inside_black',
      'headlight_inside',
      'tail_light_black',
      'tail_light_inside',
      'interior',
      'back_extra_1',
      'back_extra_2',
      'bck_extra_4',
      'back_extra_5_nitro',
      'back_extra_6',
    ],
    clearGlassMaterialMatchers: ['headlight_glass', 'headlight_inside_glass', 'tail_light_glass'],
    glassMaterialMatchers: ['windshieldwindows'],
    headlightMaterialMatchers: ['headlight_light', 'headlight_inside_strips'],
    taillightMaterialMatchers: ['tail_light_light1', 'tail_light_light2', 'tail_light_light13', 'back_extra_3_lights'],
    brakeRotorMatchers: ['disk', 'disk_circles', 'brake'],
    darkUnderbodyMatchers: [],
    debadgeMaterialMatchers: ['tire_logo'],
  },
  velocity_v12: {
    id: 'velocity_v12',
    modelFile: '/models/supercars/lamborghini_aventador.glb',
    defaultPaintHex: '#bf0012', // Deep Rosso Corsa metallic matching GLB
    paintMetalness: 0.78,
    paintRoughness: 0.16,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.042,
    targetLength: 0.0220,
    stanceWidthScale: 1.04,
    stanceHeightScale: 0.99,
    yawOffsetRad: Math.PI / 2, // nose faces -X in source GLB -> rotate +PI/2 to +Z forward
    wheelSpinAxis: 'z', // source axle lies along local Z when nose faces -X
    wheelSpinSign: 1,
    hiddenNodeMatchers: ['shadow_plane'], // remove huge 34.5m baked shadow plane BEFORE Box3 grounding
    debadgeNodeMatchers: ['obj_badge_hood', 'obj_emblem_rear'], // clean copyright-safe hood/rear deck
    wheelNodeNames: {
      fl: 'Obj_DiscRotor_FL',
      fr: 'Obj_DiscRotor_FR',
      rl: 'Obj_DiscRotor_RL',
      rr: 'Obj_DiscRotor_RR',
    },
    bodyMaterialMatchers: ['mt_body', 'mt_mirrorcover'],
    texturedBodyMatchers: [],
    matteTrimMatchers: ['mt_abs_black_mat', 'mt_abs_black_gloss', 'mt_metal_black_glossy', 'mt_interior_black'],
    clearGlassMaterialMatchers: ['mt_glass_translucent'],
    glassMaterialMatchers: ['mt_windscreens'],
    headlightMaterialMatchers: ['mt_light_emissive'],
    taillightMaterialMatchers: ['mt_reflector_bl', 'mt_reflector_tl', 'mt_reflector_rl'],
    brakeRotorMatchers: ['mt_brakecaliper'],
    darkUnderbodyMatchers: [],
    debadgeMaterialMatchers: [],
  },
  hyper_01: {
    id: 'hyper_01',
    modelFile: '/models/supercars/porsche_911.glb',
    defaultPaintHex: '#a7a7a7', // GT Silver Precision Metallic matching GLB
    paintMetalness: 0.72,
    paintRoughness: 0.18,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.042,
    targetLength: 0.0212,
    stanceWidthScale: 1.04,
    stanceHeightScale: 0.99,
    yawOffsetRad: Math.PI, // front bumper at -Z, rear at +Z -> rotate PI to +Z forward
    wheelNodeNames: {
      fl: 'wheel_fl',
      fr: 'wheel_fr',
      rl: 'wheel_rl',
      rr: 'wheel_rr',
    },
    bodyMaterialMatchers: ['paint'],
    texturedBodyMatchers: [],
    matteTrimMatchers: ['full_black', 'plastic'],
    clearGlassMaterialMatchers: ['glass', 'coat'],
    glassMaterialMatchers: ['window'],
    headlightMaterialMatchers: ['lights'],
    taillightMaterialMatchers: ['tex_shiny'],
    brakeRotorMatchers: ['material.001'],
    alloyMaterialMatchers: ['silver'],
    darkUnderbodyMatchers: [],
    debadgeMaterialMatchers: ['logo', 'license'],
  },
  titan_ss_70: {
    id: 'titan_ss_70',
    modelFile: '/models/supercars/chevelle_ss.glb',
    defaultPaintHex: null, // preserves authentic red & black SS racing stripes livery; Garage recolors cleanly!
    preserveTextureWhenDefaultPaint: true,
    paintMetalness: 0.34,
    paintRoughness: 0.22,
    paintClearcoat: 1.0,
    paintClearcoatRoughness: 0.045,
    targetLength: 0.0222,
    stanceWidthScale: 1.03,
    stanceHeightScale: 0.99,
    yawOffsetRad: Math.PI, // front bumper at -Z, rear bumper at +Z -> rotate PI to +Z forward
    wheelNodeNames: {
      fl: 'wheel_fl',
      fr: 'wheel_fr',
      rl: 'wheel_rl',
      rr: 'wheel_rr',
    },
    bodyMaterialMatchers: ['carpaint'],
    texturedBodyMatchers: ['light'],
    matteTrimMatchers: ['ext_plsatic', 'int_plastic', 'int_leather', 'int_cloth', 'int_t'],
    tyreMaterialMatchers: [], // material_12 is the white SS wheel emblem cap, NOT a tyre
    clearGlassMaterialMatchers: ['ligth_glass'],
    glassMaterialMatchers: ['window', 'int_glass'],
    headlightMaterialMatchers: [],
    taillightMaterialMatchers: [],
    brakeRotorMatchers: [],
    darkUnderbodyMatchers: ['under'],
    debadgeMaterialMatchers: [],
  },
  street_hatchback: {
    id: 'street_hatchback',
    packVehicleId: 'street_hatchback',
    modelFile: '/models/traffic/passenger_pack.glb',
    defaultPaintHex: null,
    targetLength: 0.0196,
    garageScaleMultiplier: 1.0,
    deferPreload: true,
  },
  street_sedan: {
    id: 'street_sedan',
    packVehicleId: 'street_sedan',
    modelFile: '/models/traffic/passenger_pack.glb',
    defaultPaintHex: null,
    targetLength: 0.0212,
    garageScaleMultiplier: 1.0,
    deferPreload: true,
  },
  street_suv: {
    id: 'street_suv',
    packVehicleId: 'street_suv',
    modelFile: '/models/traffic/passenger_pack.glb',
    defaultPaintHex: null,
    targetLength: 0.0226,
    garageScaleMultiplier: 1.0,
    deferPreload: true,
  },
  street_wagon: {
    id: 'street_wagon',
    packVehicleId: 'street_wagon',
    modelFile: '/models/traffic/passenger_pack.glb',
    defaultPaintHex: null,
    targetLength: 0.0214,
    garageScaleMultiplier: 1.0,
    deferPreload: true,
  },
  street_box_truck: {
    id: 'street_box_truck',
    packVehicleId: 'street_box_truck',
    modelFile: '/models/traffic/box_truck.glb',
    defaultPaintHex: null,
    targetLength: 0.0278,
    garageScaleMultiplier: 0.90, // Fits cleanly on Garage turntable while remaining imposing
    deferPreload: true,
  },
};

export function isSupercarId(carId) {
  if (!carId) return false;
  const key = String(carId).trim().toLowerCase();
  return Boolean(SUPERCAR_CATALOG[key] || isStradaCarId(key));
}

const rawSupercarCache = new Map();
const loadPromises = new Map();
let sharedContactShadowTex = null;
let sharedTaillightHaloTex = null;
let sharedHeadlightHaloTex = null;

function getSharedTaillightHaloTexture() {
  if (sharedTaillightHaloTex) return sharedTaillightHaloTex;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(255, 175, 175, 0.92)');
    grad.addColorStop(0.18, 'rgba(255, 38, 48, 0.72)');
    grad.addColorStop(0.48, 'rgba(235, 10, 26, 0.24)');
    grad.addColorStop(0.80, 'rgba(180, 0, 14, 0.05)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedTaillightHaloTex = tex;
  return tex;
}

function getSharedHeadlightHaloTexture() {
  if (sharedHeadlightHaloTex) return sharedHeadlightHaloTex;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.20, 'rgba(232, 244, 255, 0.68)');
    grad.addColorStop(0.50, 'rgba(186, 224, 255, 0.22)');
    grad.addColorStop(0.82, 'rgba(120, 185, 255, 0.05)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedHeadlightHaloTex = tex;
  return tex;
}

let sharedHeadlightFloorPoolTex = null;
let sharedTaillightFloorPoolTex = null;

function getSharedHeadlightFloorPoolTexture() {
  if (sharedHeadlightFloorPoolTex) return sharedHeadlightFloorPoolTex;
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Pure soft elliptical/radial feathered low-beam glow (ZERO hard clipped polygon edges!)
    ctx.save();
    ctx.translate(w * 0.5, h * 0.40);
    ctx.scale(1.0, 1.48);
    const outerGrad = ctx.createRadialGradient(0, -h * 0.14, 2, 0, 0, w * 0.46);
    outerGrad.addColorStop(0.0, 'rgba(238, 244, 255, 0.85)');
    outerGrad.addColorStop(0.22, 'rgba(238, 244, 255, 0.46)');
    outerGrad.addColorStop(0.52, 'rgba(214, 232, 255, 0.15)');
    outerGrad.addColorStop(0.80, 'rgba(190, 216, 250, 0.03)');
    outerGrad.addColorStop(1.0, 'rgba(190, 216, 250, 0.0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft bright inner core directly in front of the headlight lens
    ctx.save();
    ctx.translate(w * 0.5, h * 0.17);
    ctx.scale(0.82, 1.25);
    const coreGrad = ctx.createRadialGradient(0, -h * 0.04, 1, 0, 0, w * 0.30);
    coreGrad.addColorStop(0.0, 'rgba(248, 251, 255, 0.90)');
    coreGrad.addColorStop(0.35, 'rgba(238, 244, 255, 0.42)');
    coreGrad.addColorStop(0.72, 'rgba(216, 232, 255, 0.08)');
    coreGrad.addColorStop(1.0, 'rgba(216, 232, 255, 0.0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gentle radial edge feather mask guarantees zero quad-edge clipping on all 4 sides
    ctx.globalCompositeOperation = 'destination-in';
    const xFade = ctx.createLinearGradient(0, 0, w, 0);
    xFade.addColorStop(0.0, 'rgba(0,0,0,0)');
    xFade.addColorStop(0.10, 'rgba(0,0,0,0.45)');
    xFade.addColorStop(0.28, 'rgba(0,0,0,1)');
    xFade.addColorStop(0.72, 'rgba(0,0,0,1)');
    xFade.addColorStop(0.90, 'rgba(0,0,0,0.45)');
    xFade.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = xFade;
    ctx.fillRect(0, 0, w, h);

    const yFade = ctx.createLinearGradient(0, 0, 0, h);
    yFade.addColorStop(0.0, 'rgba(0,0,0,0)');
    yFade.addColorStop(0.08, 'rgba(0,0,0,1)');
    yFade.addColorStop(0.46, 'rgba(0,0,0,0.68)');
    yFade.addColorStop(0.74, 'rgba(0,0,0,0.20)');
    yFade.addColorStop(0.88, 'rgba(0,0,0,0)');
    yFade.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = yFade;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedHeadlightFloorPoolTex = tex;
  return tex;
}

function getSharedTaillightFloorPoolTexture() {
  if (sharedTaillightFloorPoolTex) return sharedTaillightFloorPoolTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.34, 4, size * 0.5, size * 0.48, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255, 36, 44, 0.72)');
    grad.addColorStop(0.36, 'rgba(210, 12, 22, 0.28)');
    grad.addColorStop(0.76, 'rgba(130, 0, 10, 0.06)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedTaillightFloorPoolTex = tex;
  return tex;
}

/**
 * Injects the exact Sketchfab multi-tone iridescent design color look for:
 *  - 'amg_one' (Screenshot 3: Neon Crimson-Magenta nose/hood center + Electric Cyan border contour +
 *    Metallic Steel-Azure fenders with topographic Cyan/Amber contour rings + Golden-Amber roof/rear)
 *  - 'apollo_ie' (Screenshot 5: Metallic Cobalt-Azure Blue front nose/fenders transitioning smoothly
 *    into Fiery Amber-Gold / Copper-Bronze rear deck & wing over woven carbon + Orange/Blue ridge contours)
 * Easily toggled off via uniform uUseStockLivery when the player chooses a custom solid paint color in Garage!
 */
function attachSketchfabDesignShader(material, preset) {
  if (!preset) return;
  material.userData.uUseStockLivery = { value: 1.0 };
  material.customProgramCacheKey = () => `sketchfab_design_${preset}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uUseStockLivery = material.userData.uUseStockLivery;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDesignLocalPos;
varying vec3 vDesignLocalNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vDesignLocalPos = position;
vDesignLocalNorm = normal;`
      );

    if (preset === 'amg_one') {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uUseStockLivery;
varying vec3 vDesignLocalPos;
varying vec3 vDesignLocalNorm;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
if (uUseStockLivery > 0.5) {
  vec3 rawCol = diffuseColor.rgb;
  float redness = rawCol.r - max(rawCol.g, rawCol.b);
  float luma = dot(rawCol, vec3(0.299, 0.587, 0.114));

  // 1. Vibrant Neon Crimson-Magenta nose & center hood panel
  vec3 crimsonNeon = vec3(1.0, 0.07, 0.30);
  // 2. Metallic Steel-Azure Silver front fenders & doors
  vec3 steelAzure = vec3(0.48, 0.62, 0.80);
  // 3. Warm Golden-Amber roof & upper rear engine deck
  vec3 goldenAmber = vec3(0.92, 0.58, 0.14);
  // 4. Electric Cyan contour accent line
  vec3 electricCyan = vec3(0.0, 0.90, 1.0);

  float redMask = smoothstep(0.05, 0.18, redness);
  float cyanBorder = smoothstep(0.02, 0.06, redness) * (1.0 - smoothstep(0.07, 0.13, redness));

  // Longitudinal + height blend between Steel-Azure front fenders and Golden-Amber roof/rear
  vec3 nNorm = normalize(vDesignLocalNorm + vec3(0.0, 0.0001, 0.0));
  float roofRearMix = smoothstep(0.15, 0.72, nNorm.y * 0.65 + (1.0 - luma) * 0.55);
  vec3 basePanel = mix(steelAzure, goldenAmber, roofRearMix);

  // Topographic contour rings across fenders & roof (matching Screenshot 3!)
  float topoPhase = sin(vDesignLocalPos.x * 26.0 + vDesignLocalPos.y * 22.0 + vDesignLocalPos.z * 14.0);
  float topoLine = smoothstep(0.76, 0.95, topoPhase);
  vec3 topoColor = mix( crimsonNeon, electricCyan, smoothstep(-0.2, 0.6, nNorm.x) );
  basePanel = mix(basePanel, topoColor, topoLine * 0.42 * (1.0 - redMask));

  vec3 finalLivery = mix(basePanel, crimsonNeon, redMask);
  finalLivery = mix(finalLivery, electricCyan, cyanBorder * 0.92);
  diffuseColor.rgb = finalLivery;
}`
        );
    } else if (preset === 'apollo_ie') {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uUseStockLivery;
varying vec3 vDesignLocalPos;
varying vec3 vDesignLocalNorm;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
if (uUseStockLivery > 0.5) {
  // Preserve subtle woven carbon fiber micro-contrast from diffuseColor
  float carbonWeave = clamp(dot(diffuseColor.rgb, vec3(0.333)) * 1.45 + 0.52, 0.55, 1.15);
  vec3 nNorm = normalize(vDesignLocalNorm + vec3(0.0, 0.0001, 0.0));

  // Smooth transition from Metallic Cobalt-Azure Blue front to Fiery Amber-Gold rear & side aero (Screenshot 5!)
  float rearGoldMix = smoothstep(-0.35, 0.55, -vDesignLocalPos.z * 0.85 + abs(vDesignLocalPos.x) * 0.35);
  vec3 cobaltAzure = vec3(0.18, 0.46, 0.88);
  vec3 amberGold = vec3(0.88, 0.44, 0.08);
  vec3 bodyGrad = mix(cobaltAzure, amberGold, rearGoldMix) * carbonWeave;

  // Crisp Golden-Orange & Electric Blue aerodynamic crease / ridge contour lines
  float ridgeContour = smoothstep(0.68, 0.94, abs(sin(nNorm.x * 7.5 + nNorm.y * 5.5)));
  vec3 ridgeCol = mix(vec3(1.0, 0.58, 0.05), vec3(0.22, 0.68, 1.0), rearGoldMix);
  diffuseColor.rgb = mix(bodyGrad, ridgeCol, ridgeContour * 0.38);
}`
        );
    }
  };
}

/**
 * Generates a rich, soft elliptical tire + under-chassis Contact Shadow texture
 * designed for NormalBlending (never washes out on asphalt, wet roads, or dark obsidian floors!).
 */
function getRichContactShadowTexture() {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    // Outer ambient shadow falloff
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(0.86, 1.0);
    const outerGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, 120);
    outerGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.96)');
    outerGrad.addColorStop(0.42, 'rgba(2, 4, 8, 0.88)');
    outerGrad.addColorStop(0.68, 'rgba(2, 4, 10, 0.50)');
    outerGrad.addColorStop(0.88, 'rgba(2, 4, 10, 0.14)');
    outerGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 120, 0, Math.PI * 2);
    ctx.fill();

    // Extra-dense under-body rectangular core so the car sits heavy & grounded on sunlit tarmac
    const coreGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, 74);
    coreGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.92)');
    coreGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.65)');
    coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = coreGrad;
    ctx.scale(0.76, 1.08);
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedContactShadowTex = tex;
  return tex;
}

let sharedAccessoryGeos = null;

function getSharedAccessoryGeos() {
  if (sharedAccessoryGeos) return sharedAccessoryGeos;

  const shadowQuad = new THREE.PlaneGeometry(1, 1);
  shadowQuad.rotateX(-Math.PI / 2);

  const caliperGeo = new THREE.TorusGeometry(0.66, 0.115, 8, 16, Math.PI * 0.42);
  caliperGeo.rotateY(Math.PI / 2);

  const wideTireGeo = new THREE.TorusGeometry(0.87, 0.145, 12, 28);
  wideTireGeo.rotateY(Math.PI / 2);

  const backDiscGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.07, 24);
  backDiscGeo.rotateZ(Math.PI / 2);

  const r1LipGeo = new THREE.TorusGeometry(0.95, 0.075, 10, 32);
  r1LipGeo.rotateY(Math.PI / 2);
  const r1BladeGeo = new THREE.BoxGeometry(0.085, 0.84, 0.21);
  const r1EdgeGeo = new THREE.BoxGeometry(0.095, 0.78, 0.045);
  const r1HubGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.12, 16);
  r1HubGeo.rotateZ(Math.PI / 2);

  const r2LipGeo = new THREE.TorusGeometry(0.96, 0.088, 10, 32);
  r2LipGeo.rotateY(Math.PI / 2);
  const r2SpokeGeo = new THREE.BoxGeometry(0.075, 0.82, 0.078);
  const r2NutGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.14, 6);
  r2NutGeo.rotateZ(Math.PI / 2);

  const r3LipGeo = new THREE.TorusGeometry(0.96, 0.082, 10, 32);
  r3LipGeo.rotateY(Math.PI / 2);
  const r3VaneGeo = new THREE.BoxGeometry(0.095, 0.82, 0.13);
  const r3ConeGeo = new THREE.ConeGeometry(0.26, 0.16, 18);
  r3ConeGeo.rotateZ(-Math.PI / 2); // canonical +X apex; mirror via scale.x = sideSign

  sharedAccessoryGeos = {
    shadowQuad,
    caliperGeo,
    wideTireGeo,
    backDiscGeo,
    r1LipGeo,
    r1BladeGeo,
    r1EdgeGeo,
    r1HubGeo,
    r2LipGeo,
    r2SpokeGeo,
    r2NutGeo,
    r3LipGeo,
    r3VaneGeo,
    r3ConeGeo,
  };
  return sharedAccessoryGeos;
}

function bakeLemansProtoNormalsOnce(sceneRoot) {
  if (!sceneRoot || sceneRoot.userData?.lemansNormalsBaked) return;
  const smoothTargetMats = new Set([
    'main_color',
    'second_color',
    'window',
    'headlamp_glass',
    'headlamp',
    'headlamp_recessed_housing',
  ]);
  sceneRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
    const firstMatName = (matList[0]?.name || '').toLowerCase();
    if (!smoothTargetMats.has(firstMatName)) return;
    try {
      const nodeScale = obj.scale.clone();
      const hasAnisotropicScale =
        Math.abs(nodeScale.x - 1) > 1e-3 ||
        Math.abs(nodeScale.y - 1) > 1e-3 ||
        Math.abs(nodeScale.z - 1) > 1e-3;
      const workingGeo = obj.geometry.clone();
      workingGeo.deleteAttribute('normal');
      workingGeo.deleteAttribute('tangent');
      if (hasAnisotropicScale) {
        workingGeo.scale(nodeScale.x, nodeScale.y, nodeScale.z);
        obj.scale.set(1, 1, 1);
      }
      const weldedGeo = mergeVertices(workingGeo, 1e-4);
      workingGeo.dispose();
      weldedGeo.computeVertexNormals();
      const posAttr = weldedGeo.attributes.position;
      const normAttr = weldedGeo.attributes.normal;
      const idxAttr = weldedGeo.index;
      if (posAttr && normAttr && idxAttr) {
        const vCount = posAttr.count;
        const neighbors = Array.from({ length: vCount }, () => []);
        const indices = idxAttr.array;
        for (let i = 0; i + 2 < indices.length; i += 3) {
          const a = indices[i];
          const b = indices[i + 1];
          const c = indices[i + 2];
          neighbors[a].push(b, c);
          neighbors[b].push(a, c);
          neighbors[c].push(a, b);
        }
        const tempNormals = new Float32Array(normAttr.array.length);
        // Single crease-preserving smoothing pass (dot > 0.86) eliminates faceting WITHOUT creating blotchy reflections
        for (let pass = 0; pass < 1; pass++) {
          tempNormals.set(normAttr.array);
          for (let v = 0; v < vCount; v++) {
            const nbs = neighbors[v];
            if (nbs.length === 0) continue;
            const baseNx = tempNormals[v * 3];
            const baseNy = tempNormals[v * 3 + 1];
            const baseNz = tempNormals[v * 3 + 2];
            let nx = baseNx * 2.4;
            let ny = baseNy * 2.4;
            let nz = baseNz * 2.4;
            for (let k = 0; k < nbs.length; k++) {
              const nb = nbs[k];
              const nbNx = tempNormals[nb * 3];
              const nbNy = tempNormals[nb * 3 + 1];
              const nbNz = tempNormals[nb * 3 + 2];
              const dot = baseNx * nbNx + baseNy * nbNy + baseNz * nbNz;
              if (dot > 0.86) {
                nx += nbNx;
                ny += nbNy;
                nz += nbNz;
              }
            }
            const len = Math.hypot(nx, ny, nz) || 1.0;
            normAttr.setXYZ(v, nx / len, ny / len, nz / len);
          }
        }
        normAttr.needsUpdate = true;
      }
      obj.geometry.dispose?.();
      obj.geometry = weldedGeo;
    } catch (err) {
      console.warn('[SupercarLoader] Le Mans normal smoothing fallback:', err);
      obj.geometry.computeVertexNormals();
    }
  });
  if (!sceneRoot.userData) sceneRoot.userData = {};
  sceneRoot.userData.lemansNormalsBaked = true;
}

const isMobileGlbRuntime =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
    (typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0) &&
      Math.min(window.innerWidth || 1024, window.innerHeight || 1024) <= 920));
const MAX_RAW_SUPERCAR_CACHE = isMobileGlbRuntime ? 8 : 10;
const activeGlbRequests = new Map();

function touchRawSupercarLru(key, gltf) {
  if (rawSupercarCache.has(key)) {
    rawSupercarCache.delete(key);
  }
  rawSupercarCache.set(key, gltf);
}

function evictExcessRawSupercarGlbs(protectedKeys = []) {
  if (rawSupercarCache.size <= MAX_RAW_SUPERCAR_CACHE) return;
  const protectedSet = new Set(
    (protectedKeys || []).map((k) => String(k || '').trim().toLowerCase()).filter(Boolean)
  );
  for (const [evictKey] of rawSupercarCache.entries()) {
    if (rawSupercarCache.size <= MAX_RAW_SUPERCAR_CACHE) break;
    if (protectedSet.has(evictKey) || loadPromises.has(evictKey)) continue;
    // Drop cache reference ONLY — never dispose textures/images that live player/rival cars may still bind!
    evictSupercarGlbCache(evictKey, false);
  }
}

export function abortSupercarLoad(carId) {
  const key = String(carId || '').trim().toLowerCase();
  if (!key) return;
  const entry = activeGlbRequests.get(key);
  if (entry) {
    entry.aborted = true;
    try {
      entry.request?.abort?.();
    } catch {
      // ignore abort edge cases
    }
    activeGlbRequests.delete(key);
  }
  loadPromises.delete(key);
}

export function loadSupercarGlb(carId, opts = {}) {
  const key = String(carId || '').trim().toLowerCase();
  const cfg = SUPERCAR_CATALOG[key];
  const protectedKeys = Array.isArray(opts?.protectedKeys) ? opts.protectedKeys : [key];
  const signal = opts?.signal || null;

  if (!cfg) {
    return Promise.reject(new Error(`Unknown supercar id: ${carId}`));
  }
  if (signal?.aborted) {
    const abortErr = new Error(`Aborted loading supercar ${key}`);
    abortErr.name = 'AbortError';
    return Promise.reject(abortErr);
  }
  if (cfg.packVehicleId) {
    return loadExtractedTrafficVehicle(cfg.packVehicleId);
  }
  if (rawSupercarCache.has(key)) {
    const hit = rawSupercarCache.get(key);
    touchRawSupercarLru(key, hit);
    return Promise.resolve(hit);
  }
  if (loadPromises.has(key)) {
    return loadPromises.get(key);
  }

  const loader = getSharedGltfLoader();
  const p = (async () => {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal?.aborted) {
        const abortErr = new Error(`Aborted loading supercar ${key}`);
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      let timedOut = false;
      try {
        const gltf = await new Promise((resolve, reject) => {
          let settled = false;
          let request = null;
          const reqState = { request: null, aborted: false };
          activeGlbRequests.set(key, reqState);

          const onAbort = () => {
            if (settled) return;
            settled = true;
            reqState.aborted = true;
            clearTimeout(timeout);
            try {
              request?.abort?.();
            } catch {
              // ignore
            }
            const abortErr = new Error(`Aborted loading ${cfg.modelFile}`);
            abortErr.name = 'AbortError';
            reject(abortErr);
          };

          if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
          }

          const cleanup = () => {
            clearTimeout(timeout);
            if (signal) {
              signal.removeEventListener('abort', onAbort);
            }
            if (activeGlbRequests.get(key) === reqState) {
              activeGlbRequests.delete(key);
            }
          };

          const timeout = setTimeout(() => {
            if (settled) return;
            settled = true;
            timedOut = true;
            reqState.aborted = true;
            cleanup();
            try {
              request?.abort?.();
            } catch {
              // ignore
            }
            reject(new Error(`Timed out loading ${cfg.modelFile} after 12000ms`));
          }, 12000);

          request = loader.load(
            cfg.modelFile,
            (value) => {
              if (settled || reqState.aborted || signal?.aborted) {
                cleanup();
                if (!settled) {
                  settled = true;
                  const abortErr = new Error(`Aborted loading ${cfg.modelFile}`);
                  abortErr.name = 'AbortError';
                  reject(abortErr);
                }
                return;
              }
              settled = true;
              cleanup();
              resolve(value);
            },
            undefined,
            (error) => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(error);
            }
          );
          reqState.request = request;
        });
        if (signal?.aborted) {
          const abortErr = new Error(`Aborted loading supercar ${key}`);
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        if (key === 'lemans_proto' && gltf?.scene) {
          bakeLemansProtoNormalsOnce(gltf.scene);
        }
        touchRawSupercarLru(key, gltf);
        evictExcessRawSupercarGlbs([key, ...protectedKeys]);
        return gltf;
      } catch (err) {
        lastErr = err;
        if (err?.name === 'AbortError' || signal?.aborted) {
          throw err;
        }
        // Never double-wait after a full 12s timeout; only retry once on a fast transient error
        if (attempt === 0 && !timedOut) {
          await new Promise((r) => setTimeout(r, 220));
        } else {
          break;
        }
      }
    }
    throw lastErr || new Error(`Failed loading supercar ${key}`);
  })().finally(() => {
    loadPromises.delete(key);
    activeGlbRequests.delete(key);
  });

  loadPromises.set(key, p);
  return p;
}

const SUPERCAR_TEX_PROPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
];

export function evictSupercarGlbCache(carId, disposeResources = true) {
  const key = String(carId || '').trim().toLowerCase();
  const cached = rawSupercarCache.get(key);
  if (!cached) return;
  rawSupercarCache.delete(key);
  if (!disposeResources) return;
  const disposedTex = new Set();
  const disposedGeo = new Set();
  const disposedMat = new Set();
  cached.scene?.traverse?.((obj) => {
    if (obj.isMesh) {
      if (obj.geometry && !disposedGeo.has(obj.geometry)) {
        disposedGeo.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat || disposedMat.has(mat)) continue;
        disposedMat.add(mat);
        for (let p = 0; p < SUPERCAR_TEX_PROPS.length; p++) {
          const t = mat[SUPERCAR_TEX_PROPS[p]];
          if (t && t.isTexture && !disposedTex.has(t)) {
            disposedTex.add(t);
            t.dispose();
            if (t.image && typeof t.image.close === 'function') {
              try {
                t.image.close();
              } catch {
                // ignore
              }
            }
          }
        }
        mat.dispose?.();
      }
    }
  });
}

function matchesAny(str, matchers) {
  if (!str || !matchers || matchers.length === 0) return false;
  const low = str.toLowerCase();
  for (let i = 0; i < matchers.length; i++) {
    if (low.includes(matchers[i])) return true;
  }
  return false;
}

const standardMaterialsAppliedRoots = new WeakSet();

function isStandardTyreMaterial(name, cfg) {
  const low = String(name || '').toLowerCase();
  if (!low) return false;
  return (
    low.includes('tire') ||
    low.includes('tyre') ||
    low.includes('rubber') ||
    low.includes('padanga') ||
    matchesAny(low, cfg?.tyreMaterialMatchers)
  );
}

function isStandardRimMaterial(name, cfg) {
  const low = String(name || '').toLowerCase();
  if (!low || low.includes('steering')) return false;
  if (/(?:^|[^a-z])rims?(?:$|[^a-z])/i.test(low)) return true;
  if (/wheel/i.test(low)) return true;
  if (/alloy/i.test(low)) return true;
  if (cfg?.alloyMaterialMatchers && matchesAny(low, cfg.alloyMaterialMatchers)) return true;
  return false;
}

function isStandardInteriorMaterial(name) {
  const low = String(name || '').toLowerCase();
  if (!low) return false;
  // Never hide glass (e.g. titan_ss_70 'int_glass')
  if (/window|windshield|glass/.test(low)) return false;
  return /leather|interior|seat|dash|carpet|steer|cloth|belt|digital_gauge|int_/.test(low);
}

function isStandardWheelArchMaterial(name) {
  const low = String(name || '').toLowerCase();
  if (!low) return false;
  return /arch|liner|mudflap|fender_liner|wheel_well|wheelwell/.test(low);
}

/**
 * Applies unified showroom PBR material standards once per car instance.
 * Cached via WeakSet + assemblyRoot.userData.__standardMaterialsApplied so switching
 * cars in the garage never re-applies or overwrites materials.
 */
export function applyStandardCarMaterials(car) {
  const root = car?.assemblyRoot;
  if (!root) return { skipped: true, reason: 'missing_root', report: null };

  if (standardMaterialsAppliedRoots.has(root) || root.userData?.__standardMaterialsApplied) {
    return {
      skipped: true,
      reason: 'cached',
      report: root.userData?.__standardMaterialsReport || null,
    };
  }

  const key = String(car?.carId || '').trim().toLowerCase();
  const cfg = SUPERCAR_CATALOG[key];
  if (!cfg) {
    return { skipped: true, reason: 'unknown_car', report: null };
  }

  const targetRoot = root.userData?.__sourceModelRoot || root;
  const hasCustomPaint = Boolean(root.userData?.__hasCustomPaint);
  const paintMetalness = cfg.paintMetalness ?? 0.82;
  const paintRoughness = cfg.paintRoughness ?? 0.16;

  // Collect every unique GLB PBR material along with the mesh objects and node names referencing it
  const matMeshNames = new Map();
  const matMeshes = new Map();
  targetRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) continue;
      let names = matMeshNames.get(m);
      if (!names) {
        names = new Set();
        matMeshNames.set(m, names);
      }
      if (obj.name) names.add(obj.name);
      let meshes = matMeshes.get(m);
      if (!meshes) {
        meshes = new Set();
        matMeshes.set(m, meshes);
      }
      meshes.add(obj);
    }
  });

  const report = {
    carId: key,
    applied: {
      body: [],
      glass: [],
      rim: [],
      tyre: [],
      wheelArch: [],
      interior: [],
      brake: [],
      headlight: [],
      taillight: [],
    },
    skipped: [],
  };

  matMeshNames.forEach((meshNames, mat) => {
    const mName = mat.name || '';
    const isBrakeNode =
      matchesAny(mName, cfg.brakeRotorMatchers) ||
      Array.from(meshNames).some((n) => matchesAny(n, cfg.brakeRotorMatchers));

    if (matchesAny(mName, cfg.debadgeMaterialMatchers) || matchesAny(mName, cfg.darkUnderbodyMatchers)) {
      report.skipped.push(mName || '<unnamed>');
      return;
    }

    // 1. Calipers & Brake Rotors (checked before body/rim to keep Batch 1 dark 0x050505)
    if (isBrakeNode && !isStandardTyreMaterial(mName, cfg)) {
      if (!mat.map && mat.color) {
        mat.color.setHex(0x050505);
      }
      report.applied.brake.push(mName || '<unnamed>');
      return;
    }

    // 2. Body Paint
    if (matchesAny(mName, cfg.bodyMaterialMatchers)) {
      const keepStockTex = Boolean(!hasCustomPaint && cfg.preserveTextureWhenDefaultPaint && (mat.map || mat.userData?.hasIridescentPreset));
      const useCatalogStock = Boolean(!hasCustomPaint && cfg.useCatalogColorAsStock && cfg.defaultPaintHex);
      if (!mat.userData.originalColor && mat.color) {
        mat.userData.originalColor = mat.color.clone();
      }
      if (keepStockTex) {
        if (mat.color) mat.color.setHex(0xffffff);
        mat.metalness = mat.userData?.hasIridescentPreset ? 0.56 : paintMetalness;
        mat.roughness = mat.userData?.hasIridescentPreset ? 0.18 : paintRoughness;
      } else {
        mat.metalness = paintMetalness;
        mat.roughness = paintRoughness;
        if (!hasCustomPaint && useCatalogStock && mat.color) {
          mat.color.set(cfg.defaultPaintHex);
        } else if (!hasCustomPaint && !mat.map && mat.userData.originalColor && mat.color) {
          mat.color.copy(mat.userData.originalColor);
        }
      }
      const stockCc = cfg.paintClearcoat ?? 1.0;
      const stockCcR = Math.max(cfg.paintClearcoatRoughness ?? 0.085, 0.08);
      const stockEnv = cfg.paintEnvMapIntensity ?? 1.1;
      if (mat.isMeshPhysicalMaterial) {
        mat.clearcoat = stockCc;
        mat.clearcoatRoughness = stockCcR;
      }
      mat.envMapIntensity = stockEnv;
      mat.userData.stockClearcoat = stockCc;
      mat.userData.stockClearcoatRoughness = stockCcR;
      mat.userData.stockEnvMapIntensity = stockEnv;
      mat.userData.__standardApplied = true;
      untrackCarMaterial(mat);
      report.applied.body.push(mName || '<unnamed>');
      return;
    }

    // 3. Headlights (Day stays normal; existing Night emissive lerp in setShowroomNightMix runs untouched)
    if (matchesAny(mName, cfg.headlightMaterialMatchers)) {
      if (key === 'lemans_proto') {
        mat.toneMapped = false;
        mat.needsUpdate = true;
      }
      mat.userData.__standardApplied = true;
      report.applied.headlight.push(mName || '<unnamed>');
      return;
    }

    // 4. Taillights (Day/Night/Brake logic runs untouched)
    if (matchesAny(mName, cfg.taillightMaterialMatchers)) {
      mat.userData.__standardApplied = true;
      report.applied.taillight.push(mName || '<unnamed>');
      return;
    }

    // 5. Glass (both tinted glassMaterialMatchers and clearGlassMaterialMatchers; neutral smoked glass, zero pink cast)
    if (
      matchesAny(mName, cfg.clearGlassMaterialMatchers) ||
      matchesAny(mName, cfg.glassMaterialMatchers)
    ) {
      const isClearLens = matchesAny(mName, cfg.clearGlassMaterialMatchers);
      mat.transparent = true;
      if (isClearLens) {
        mat.opacity = key === 'lemans_proto' ? 0.24 : 0.22;
        if (mat.color) mat.color.setHex(0xdbe4f0);
      } else {
        const darkSmoke = key === 'solstice_ie' || key === 'v12_goblin' || key === 'lemans_proto';
        mat.opacity = cfg.glassOpacity ?? (darkSmoke ? 0.48 : 0.38);
        if (mat.color) mat.color.setHex(0x0a1018);
      }
      if (mat.emissive) mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0.0;
      if ('iridescence' in mat) mat.iridescence = 0.0;
      mat.roughness = 0.04;
      mat.envMapIntensity = 1.2;
      mat.depthWrite = false;
      mat.needsUpdate = true;
      mat.userData.__standardApplied = true;
      untrackCarMaterial(mat);
      report.applied.glass.push(mName || '<unnamed>');
      return;
    }

    // 6. Universal Tyre Rule: hyper-realistic matte vulcanised charcoal rubber + subtle sheen + procedural micro-grain
    if (isStandardTyreMaterial(mName, cfg)) {
      const { bumpMap, roughnessMap } = getSharedRubberGrainTextures();
      mat.roughnessMap = roughnessMap; // always override glossy GLB roughnessMaps on tyres
      mat.metalnessMap = null;
      mat.emissiveMap = null;
      if (mat.emissive) mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0.0;
      mat.roughness = TYRE_ROUGHNESS;
      mat.metalness = 0.0;
      if ('clearcoat' in mat) mat.clearcoat = 0.0;
      if ('clearcoatRoughness' in mat) mat.clearcoatRoughness = 1.0;
      if ('sheen' in mat) mat.sheen = TYRE_SHEEN;
      if ('sheenRoughness' in mat) mat.sheenRoughness = TYRE_SHEEN_ROUGHNESS;
      if ('sheenColor' in mat && mat.sheenColor) mat.sheenColor.setHex(TYRE_SHEEN_COLOR_HEX);
      if ('specularIntensity' in mat) mat.specularIntensity = 0.34;
      if (!mat.normalMap && !mat.bumpMap) {
        mat.bumpMap = bumpMap;
        mat.bumpScale = TYRE_BUMP_SCALE;
      }
      mat.envMapIntensity = TYRE_ENV_INTENSITY;
      if (mat.color) {
        mat.color.setHex(mat.map ? 0x8c94a0 : TYRE_RUBBER_HEX);
      }
      mat.needsUpdate = true;
      mat.userData.__standardApplied = true;
      untrackCarMaterial(mat);
      report.applied.tyre.push(mName || '<unnamed>');
      return;
    }

    // 7. Wheel arch liners, fender liners & mudflaps
    if (isStandardWheelArchMaterial(mName)) {
      mat.roughness = 0.9;
      mat.envMapIntensity = 0.2;
      if (mat.color) {
        mat.color.set('#151515');
      }
      mat.userData.__standardApplied = true;
      untrackCarMaterial(mat);
      report.applied.wheelArch.push(mName || '<unnamed>');
      return;
    }

    // 8. Interior cabin meshes (seats, dashboard, steering, carpet, door trim, belt, gauges; glass already returned above)
    if (isStandardInteriorMaterial(mName)) {
      mat.visible = false;
      const linkedMeshes = matMeshes.get(mat);
      if (linkedMeshes) {
        linkedMeshes.forEach((mesh) => {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          if (mats.every((mm) => mm === mat || mm?.visible === false)) {
            mesh.visible = false;
          }
        });
      }
      mat.userData.__standardApplied = true;
      untrackCarMaterial(mat);
      report.applied.interior.push(mName || '<unnamed>');
      return;
    }

    // 9. Rims (high-contrast metallic rims against matte charcoal tyres; word-bounded so 'trim' is never matched)
    if (isStandardRimMaterial(mName, cfg)) {
      const mLow = mName.toLowerCase();
      if (key === 'valkyr_aero' && mLow.includes('wheel1a_3d_3dwheel2a')) {
        // Combined wheel/rim/tyre atlas — keep balanced so tyre sidewalls stay dark satin
        mat.metalness = 0.72;
        mat.roughness = 0.28;
        mat.envMapIntensity = 1.15;
      } else if (key === 'razor_f82' && mLow.includes('wheel.008')) {
        // Preserve authentic 24K Gold/Bronze multi-spoke rim texture
        if (mat.color) mat.color.setHex(0xffffff);
        mat.metalness = 0.88;
        mat.roughness = 0.22;
        mat.envMapIntensity = 1.30;
      } else if (key === 'silver_arrow' && mLow.includes('amgprojone_wheels')) {
        if (mat.color) mat.color.setHex(0x4a5568);
        mat.metalness = 0.90;
        mat.roughness = 0.22;
        mat.envMapIntensity = 1.28;
      } else if (key === 'velocity_v12' && mLow.includes('mt_alloywheels')) {
        if (mat.color) mat.color.setHex(0x3a4252);
        mat.metalness = 0.90;
        mat.roughness = 0.22;
        mat.envMapIntensity = 1.28;
      } else if (key === 'lemans_proto' && mLow === 'rims') {
        if (mat.color) mat.color.setHex(0x64748b);
        mat.metalness = 0.90;
        mat.roughness = 0.22;
        mat.envMapIntensity = 1.28;
      } else if (key === 'hyper_01' && mLow.includes('silver')) {
        mat.metalness = 0.92;
        mat.roughness = 0.20;
        mat.envMapIntensity = 1.32;
      } else {
        mat.metalness = 0.88;
        mat.roughness = 0.24;
        mat.envMapIntensity = 1.25;
      }
      mat.userData.__standardApplied = true;
      untrackCarMaterial(mat);
      report.applied.rim.push(mName || '<unnamed>');
      return;
    }

    // 10. Unmatched material — skip untouched and record for reporting
    report.skipped.push(mName || '<unnamed>');
  });

  standardMaterialsAppliedRoots.add(root);
  root.userData.__standardMaterialsApplied = true;
  root.userData.__standardMaterialsReport = report;
  return { skipped: false, reason: 'applied', report };
}

/**
 * Instantiates an AAA high-poly supercar compatible with MicroKartBuilder's
 * Cosmo/Supercar interface: { carId, assemblyRoot, spinWheels, steerFrontWheels, setPaint, setBraking, dispose }
 */
export async function createSupercarInstance(carId, customPaintHex = null, options = null) {
  const isRival = Boolean(options && options.isRival);
  const key = String(carId || 'v12_goblin').trim().toLowerCase();
  if (isStradaCarId(key)) {
    return createStradaCarInstance(key, customPaintHex, options);
  }
  const cfg = SUPERCAR_CATALOG[key] || SUPERCAR_CATALOG.v12_goblin;
  if (cfg.packVehicleId) {
    const inst = await createTrafficVehicleClone(cfg.packVehicleId, {
      paintHex: customPaintHex || cfg.defaultPaintHex,
      scaleMultiplier: cfg.garageScaleMultiplier ?? 1.0,
      castShadow: true,
      receiveShadow: true,
    });
    // Attach crisp rear Chase Master license plate matching supercars
    try {
      const plateW = Math.max(0.0024, (inst.width || 0.009) * 0.255);
      const plateH = plateW * 0.3125;
      const plate = createRearLicensePlateMesh(plateW, plateH);
      if (plate) {
        plate.position.set(
          0,
          Math.max(0.0014, (inst.height || 0.007) * (cfg.packVehicleId === 'street_box_truck' ? 0.19 : 0.30)),
          -(inst.length || 0.020) * 0.503
        );
        inst.assemblyRoot.add(plate);
      }
    } catch {
      // Optional cosmetic plate
    }
    return inst;
  }
  const gltf = await loadSupercarGlb(key, {
    signal: options?.signal || null,
    protectedKeys: options?.protectedKeys || [key],
  });
  if (options?.signal?.aborted) {
    const abortErr = new Error(`Aborted creating supercar ${key}`);
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  const assemblyRoot = new THREE.Group();
  assemblyRoot.name = `Supercar_${key}`;
  assemblyRoot.visible = false;

  const modelContainer = new THREE.Group();
  modelContainer.name = `SupercarContainer_${key}`;
  assemblyRoot.add(modelContainer);

  // Rotate to track-forward (+Z) FIRST inside yawPivot so width (X), height (Y), length (Z)
  // are identical regardless of whether the source GLB pointed +Z, -Z, +X, or -X.
  const yawPivot = new THREE.Group();
  yawPivot.name = `SupercarYaw_${key}`;
  yawPivot.rotation.y = cfg.yawOffsetRad ?? 0;
  modelContainer.add(yawPivot);

  const clonedScene = gltf.scene.clone(true);
  // Keep raw GLB hidden until yawOffsetRad rotation, Box3 grounding, and PBR setup complete
  // (prevents brief backwards/unscaled flash on lamborghini_aventador.glb & async loads)
  clonedScene.visible = false;
  // Remove unwanted baked shadow planes, OEM emblem nodes, AND strictly invisible alpha=0 helper shells
  // (e.g. razor_f82 Misc/Misc.001 which inflate carLen by +12% and push exhaust/nitro off the bumper!)
  // BEFORE measuring alignedBox (Box3.setFromObject still includes invisible nodes unless detached!).
  {
    const nodesToRemove = [];
    const hasExplicitMatchers =
      (cfg.hiddenNodeMatchers && cfg.hiddenNodeMatchers.length > 0) ||
      (cfg.debadgeNodeMatchers && cfg.debadgeNodeMatchers.length > 0);
    clonedScene.traverse((node) => {
      if (!node || node === clonedScene) return;
      if (
        hasExplicitMatchers &&
        (matchesAny(node.name, cfg.hiddenNodeMatchers) ||
          matchesAny(node.name, cfg.debadgeNodeMatchers))
      ) {
        nodesToRemove.push(node);
        return;
      }
      if (node.isMesh && node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        const valid = mats.filter(Boolean);
        const allZeroAlphaHelper =
          valid.length > 0 &&
          valid.every((m) => {
            const mn = String(m.name || '').toLowerCase();
            if (m.visible === false) return true;
            if (m.transparent === true && typeof m.opacity === 'number' && m.opacity < 0.015) return true;
            return /^misc(\.|$)|shadow_plane|ext_rim_blur|windowinside|wheel\.007/.test(mn);
          });
        if (allZeroAlphaHelper) {
          nodesToRemove.push(node);
        }
      }
    });
    for (let r = 0; r < nodesToRemove.length; r++) {
      nodesToRemove[r].parent?.remove(nodesToRemove[r]);
    }
  }
  yawPivot.add(clonedScene);

  // Measure world bounds AFTER yaw alignment so X=width, Y=height, Z=length
  assemblyRoot.updateMatrixWorld(true);
  const alignedBox = new THREE.Box3().setFromObject(yawPivot);
  const alignedSize = new THREE.Vector3();
  const alignedCenter = new THREE.Vector3();
  alignedBox.getSize(alignedSize);
  alignedBox.getCenter(alignedCenter);

  const lengthSpan = Math.max(0.0001, alignedSize.z, alignedSize.x);
  const scaleBase = (cfg.targetLength || 0.0212) / lengthSpan;
  const scaleX = scaleBase * (cfg.stanceWidthScale || 1.0);
  const scaleY = scaleBase * (cfg.stanceHeightScale || 1.0);
  const scaleZ = scaleBase;

  // Center X/Z and snap bottom of tires cleanly to Y = 0 in aligned space
  yawPivot.position.set(-alignedCenter.x, -alignedBox.min.y, -alignedCenter.z);
  modelContainer.scale.set(scaleX, scaleY, scaleZ);

  const carWidth = alignedSize.x * scaleX;
  const carHeight = alignedSize.y * scaleY;
  const carLen = alignedSize.z * scaleZ;

  // Upgrade materials to Royal Asphalt 9 Showroom PBR
  const bodyMaterials = [];
  const rearBrakeMaterials = [];
  const headlightMaterials = [];
  const rotorMaterials = [];
  const trimVentMaterials = [];
  const ownedMaterials = [];
  const ownedGeometries = [];
  const materialCloneMap = new Map();

  const hasCustomPaint = customPaintHex !== null && customPaintHex !== undefined && customPaintHex !== '';
  const resolvedPaintHex = hasCustomPaint ? customPaintHex : cfg.defaultPaintHex;
  const keepStockLivery = Boolean(cfg.preserveTextureWhenDefaultPaint && !hasCustomPaint);
  const paintMetalness = cfg.paintMetalness ?? 0.82;
  const paintRoughness = cfg.paintRoughness ?? 0.16;
  const paintClearcoat = cfg.paintClearcoat ?? 1.0;
  const paintClearcoatRoughness = cfg.paintClearcoatRoughness ?? 0.045;
  const isKaiju = Boolean(cfg.isKaijuHeroEdition);

  clonedScene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = srcMats.map((srcMat) => {
      if (!srcMat) return srcMat;
      if (materialCloneMap.has(srcMat)) return materialCloneMap.get(srcMat);

      const mName = srcMat.name || '';
      let upgraded = null;

      if (matchesAny(mName, cfg.debadgeMaterialMatchers)) {
        // Hide confirmed OEM brand logo/badge materials (visible = false keeps shared tyre/wheel/body meshes intact)
        upgraded = new THREE.MeshStandardMaterial({
          name: `${mName}_stealth`,
          color: new THREE.Color(0x161c26),
          map: null,
          metalness: 0.82,
          roughness: 0.24,
          envMapIntensity: 0.88,
          side: srcMat.side ?? THREE.FrontSide,
          visible: false,
        });
      } else if (matchesAny(mName, cfg.darkUnderbodyMatchers)) {
        // Authentic matte dark carbon underbody / diffuser tray
        upgraded = new THREE.MeshStandardMaterial({
          name: `${mName}_carbonbase`,
          color: new THREE.Color(0x0c0f15),
          map: null,
          metalness: 0.22,
          roughness: 0.76,
          envMapIntensity: 0.40,
          side: srcMat.side ?? THREE.FrontSide,
        });
      } else if (
        matchesAny(mName, cfg.bodyMaterialMatchers) &&
        !matchesAny(mName, cfg.brakeRotorMatchers)
      ) {
        const origMap = srcMat.map || null;
        const useOrigLivery = Boolean(keepStockLivery && (origMap || cfg.sketchfabIridescentPreset));
        const hasIridescentPreset = Boolean(cfg.sketchfabIridescentPreset);
        const bodyCol = useOrigLivery
          ? new THREE.Color(0xffffff)
          : new THREE.Color(resolvedPaintHex || '#c80828');
        let bodyLuma = bodyCol.r * 0.2126 + bodyCol.g * 0.7152 + bodyCol.b * 0.0722;
        if (!useOrigLivery && bodyLuma > 0.62) {
          const targetLuma = 0.62 + (bodyLuma - 0.62) * 0.42;
          bodyCol.multiplyScalar(targetLuma / bodyLuma);
          bodyLuma = targetLuma;
        } else if (!useOrigLivery && bodyLuma > 0.0005 && bodyLuma < 0.032) {
          const liftFloor = 0.022 + bodyLuma * 0.35;
          bodyCol.multiplyScalar(liftFloor / bodyLuma);
          bodyLuma = liftFloor;
        }
        const lumaEnvScale = useOrigLivery
          ? 0.96
          : THREE.MathUtils.lerp(1.26, 0.78, THREE.MathUtils.smoothstep(bodyLuma, 0.06, 0.68));
        const calibratedEnvInt =
          (cfg.paintEnvMapIntensity ?? (key === 'lemans_proto' ? 1.25 : isKaiju ? 1.16 : 1.10)) * lumaEnvScale;
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          color: bodyCol,
          map: useOrigLivery ? origMap : null,
          normalMap: obj.geometry?.attributes?.uv ? (srcMat.normalMap || null) : null,
          metalness: useOrigLivery
            ? (hasIridescentPreset ? 0.48 : paintMetalness)
            : bodyLuma > 0.52
              ? paintMetalness * 0.55
              : paintMetalness,
          roughness: useOrigLivery
            ? (hasIridescentPreset ? 0.22 : paintRoughness)
            : bodyLuma > 0.52
              ? Math.max(paintRoughness, 0.22)
              : paintRoughness,
          clearcoat: paintClearcoat,
          clearcoatRoughness: paintClearcoatRoughness,
          reflectivity: isKaiju ? 0.88 : 0.96,
          iridescence: hasIridescentPreset && useOrigLivery ? 0.32 : 0.0,
          iridescenceIOR: 1.60,
          iridescenceThicknessRange: [180, 380],
          envMapIntensity: calibratedEnvInt,
          side: srcMat.side ?? THREE.FrontSide,
        });
        if (hasIridescentPreset) {
          attachSketchfabDesignShader(upgraded, cfg.sketchfabIridescentPreset);
          upgraded.userData.uUseStockLivery.value = useOrigLivery ? 1.0 : 0.0;
        }
        upgraded.userData.origMap = origMap;
        upgraded.userData.originalColor = srcMat.color ? srcMat.color.clone() : null;
        upgraded.userData.hasIridescentPreset = hasIridescentPreset;
        upgraded.userData.preserveStockLivery = Boolean(cfg.preserveTextureWhenDefaultPaint);
        upgraded.userData.stockClearcoat = paintClearcoat;
        upgraded.userData.stockClearcoatRoughness = paintClearcoatRoughness;
        upgraded.userData.needsBodyVertexAO = true;
        upgraded.userData.stockEnvMapIntensity = calibratedEnvInt;
        bodyMaterials.push(upgraded);
      } else if (matchesAny(mName, cfg.redAccentMaterialMatchers)) {
        // Subtle Crimson-Red Aero Trim
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          color: new THREE.Color(0xc81e2b),
          metalness: 0.45,
          roughness: 0.24,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
          envMapIntensity: 0.92,
          side: srcMat.side ?? THREE.FrontSide,
        });
      } else if (matchesAny(mName, cfg.taillightMaterialMatchers)) {
        // Flush glossy smoked-ruby taillight lens (deep glass contrast while cruising; bright crimson flare on brake!)
        const srcMap = srcMat.map || null;
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          map: srcMap,
          color: new THREE.Color(srcMap ? 0x48050b : 0x240104),
          emissive: new THREE.Color(0xc80a16),
          emissiveMap: srcMap,
          emissiveIntensity: 0.36,
          roughness: 0.06,
          metalness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.25,
          toneMapped: true,
        });
        upgraded.userData.dayEmissiveHex = 0xc80a16;
        upgraded.userData.dayEmissiveIntensity = 0.36;
        rearBrakeMaterials.push(upgraded);
      } else if (
        (key === 'lemans_proto' && mName.toLowerCase() === 'headlamp') ||
        matchesAny(mName, cfg.darkReflectorMatchers)
      ) {
        // Recessed dark metallic headlamp housing / smoked projector reflector (eliminates flat solid-white headlight blocks!)
        upgraded = new THREE.MeshPhysicalMaterial({
          name: `${mName}_recessed_housing`,
          color: new THREE.Color(0x0b0f17),
          metalness: 0.78,
          roughness: 0.20,
          clearcoat: 0.72,
          clearcoatRoughness: 0.14,
          envMapIntensity: 0.75,
          side: srcMat.side ?? THREE.FrontSide,
        });
      } else if (matchesAny(mName, cfg.headlightMaterialMatchers)) {
        if (key === 'apex_g82') {
          const origMap = srcMat.map || null;
          upgraded = new THREE.MeshStandardMaterial({
            name: mName,
            color: new THREE.Color(0xffffff),
            map: origMap,
            normalMap: srcMat.normalMap || null,
            roughnessMap: srcMat.roughnessMap || null,
            metalnessMap: srcMat.metalnessMap || null,
            emissive: new THREE.Color(0xffffff),
            emissiveMap: srcMat.emissiveMap || origMap,
            emissiveIntensity: 0.4,
            roughness: 0.08,
            metalness: 0.25,
            toneMapped: true,
            side: srcMat.side ?? THREE.FrontSide,
          });
          upgraded.userData.dayEmissiveHex = 0xffffff;
          upgraded.userData.dayEmissiveIntensity = 0.4;
          headlightMaterials.push(upgraded);
        } else if (key === 'lemans_proto') {
          // Twin round endurance prototype headlights: crisp glowing pure white LEDs Day & Night
          upgraded = new THREE.MeshStandardMaterial({
            name: mName,
            color: new THREE.Color(0xffffff),
            map: null,
            emissive: new THREE.Color(0xffffff),
            emissiveIntensity: 3.0,
            roughness: 0.06,
            metalness: 0.10,
            toneMapped: false,
            side: srcMat.side ?? THREE.FrontSide,
          });
          upgraded.userData.dayEmissiveHex = 0xffffff;
          upgraded.userData.dayEmissiveIntensity = 3.0;
          upgraded.userData.nightEmissiveIntensity = 5.5;
          headlightMaterials.push(upgraded);
        } else if (key === 'razor_f82') {
          // Unify mismatched GLB yellow left & teal right front lights into crisp ice-white LEDs
          upgraded = new THREE.MeshStandardMaterial({
            name: mName,
            color: new THREE.Color(0xffffff),
            map: null,
            emissive: new THREE.Color(0xeaf4ff),
            emissiveIntensity: 1.5,
            roughness: 0.08,
            metalness: 0.20,
            toneMapped: true,
            side: srcMat.side ?? THREE.FrontSide,
          });
          upgraded.userData.dayEmissiveHex = 0xeaf4ff;
          upgraded.userData.dayEmissiveIntensity = 1.5;
          upgraded.userData.nightEmissiveIntensity = 4.0;
          headlightMaterials.push(upgraded);
        } else {
          // Sharp, crisp LED DRL / projector bulb detail (toneMapped: true prevents solid white bloom blocks!)
          const origMap = srcMat.map || null;
          upgraded = new THREE.MeshStandardMaterial({
            name: mName,
            color: new THREE.Color(0xdbeafe),
            map: origMap,
            emissive: new THREE.Color(0xe0f2fe),
            emissiveMap: srcMat.emissiveMap || origMap,
            emissiveIntensity: 1.45,
            roughness: 0.08,
            metalness: 0.25,
            toneMapped: true,
          });
          upgraded.userData.dayEmissiveHex = 0xe0f2fe;
          upgraded.userData.dayEmissiveIntensity = 1.45;
          headlightMaterials.push(upgraded);
        }
      } else if (matchesAny(mName, cfg.clearGlassMaterialMatchers)) {
        // Clean smoked tinted headlight lens cover with crisp optical specular highlight
        const isLeMansGlass = key === 'lemans_proto';
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          color: new THREE.Color(isLeMansGlass ? 0x161e2b : isKaiju ? 0x1e2636 : 0xdbe4f0),
          metalness: isLeMansGlass ? 0.14 : 0.08,
          roughness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.015,
          reflectivity: 1.0,
          transparent: true,
          opacity: isLeMansGlass ? 0.24 : isKaiju ? 0.24 : 0.20,
          envMapIntensity: isLeMansGlass ? 1.65 : 1.4,
          depthWrite: false,
        });
      } else if (matchesAny(mName, cfg.glassMaterialMatchers)) {
        const isChameleonGlass = Boolean(cfg.chameleonGlassColorHex);
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          color: new THREE.Color(isChameleonGlass ? cfg.chameleonGlassColorHex : 0x050811),
          emissive: new THREE.Color(isChameleonGlass ? cfg.chameleonGlassColorHex : 0x000000),
          emissiveIntensity: isChameleonGlass ? 0.42 : 0.0,
          metalness: isChameleonGlass ? 0.38 : 0.25,
          roughness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          reflectivity: 1.0,
          iridescence: isChameleonGlass ? 0.95 : 0.0,
          iridescenceIOR: 1.9,
          transparent: true,
          opacity: cfg.glassOpacity ?? (isChameleonGlass ? 0.74 : 0.76),
          envMapIntensity: 1.45,
          depthWrite: false,
        });
      } else if (
        matchesAny(mName, cfg.matteTrimMatchers) &&
        !isStandardTyreMaterial(mName, cfg)
      ) {
        // Authentic matte black grilles, hood vents, window frames, splitters & aero trim (zero red or grey glare!)
        const isGrilleMat = /grill|grille|vent/i.test(mName);
        if (srcMat.map) {
          srcMat.map.anisotropy = getMaxPbrAnisotropy();
        }
        const trimMetal = isGrilleMat ? 0.05 : 0.26;
        const trimRough = isGrilleMat ? 0.92 : 0.48;
        const trimEnv = isGrilleMat ? 0.08 : 0.65;
        upgraded = new THREE.MeshStandardMaterial({
          name: mName,
          color: srcMat.map
            ? new THREE.Color(isGrilleMat ? 0x0b0e13 : 0x9aa4b2)
            : new THREE.Color(isGrilleMat ? 0x090b10 : 0x11151d),
          map: srcMat.map || null,
          normalMap: srcMat.normalMap || null,
          metalness: trimMetal,
          roughness: trimRough,
          envMapIntensity: trimEnv,
          side: srcMat.side ?? THREE.FrontSide,
        });
        upgraded.userData.baseMetalness = trimMetal;
        upgraded.userData.baseRoughness = trimRough;
        upgraded.userData.baseEnvMapIntensity = trimEnv;
        if (!isGrilleMat) {
          trimVentMaterials.push(upgraded);
        }
      } else if (matchesAny(mName, cfg.texturedBodyMatchers)) {
        const isLightTex = mName.toLowerCase().includes('light');
        const safeMetalness = srcMat.map
          ? Math.min(0.24, srcMat.metalness ?? 0.18)
          : Math.min(0.38, srcMat.metalness ?? 0.25);
        const dayLightEmissive = isLightTex && srcMat.map ? (isKaiju ? 1.25 : 0.95) : 0.0;
        upgraded = new THREE.MeshStandardMaterial({
          name: mName,
          color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
          map: srcMat.map || null,
          normalMap: srcMat.normalMap || null,
          roughnessMap: srcMat.roughnessMap || null,
          metalnessMap: srcMat.metalnessMap || null,
          emissive: isLightTex && srcMat.map ? new THREE.Color(0xdbeafe) : new THREE.Color(0x000000),
          emissiveMap: isLightTex && srcMat.map ? srcMat.map : null,
          emissiveIntensity: dayLightEmissive,
          metalness: safeMetalness,
          roughness: isLightTex ? 0.14 : Math.min(0.42, Math.max(0.20, srcMat.roughness ?? 0.28)),
          envMapIntensity: 0.95,
          toneMapped: true,
          side: srcMat.side ?? THREE.FrontSide,
        });
        if (isLightTex && srcMat.map) {
          upgraded.userData.dayEmissiveHex = 0xdbeafe;
          upgraded.userData.dayEmissiveIntensity = dayLightEmissive;
          upgraded.userData.nightEmissiveIntensity = 3.2;
          headlightMaterials.push(upgraded);
        }
      } else if (
        matchesAny(mName, ['tire', 'tyre', 'rubber', 'padanga']) ||
        matchesAny(mName, cfg.tyreMaterialMatchers)
      ) {
        // Hyper-realistic vulcanised charcoal rubber tyres with subtle sheen & cached 512x512 procedural micro-grain
        const { bumpMap: tyreBump, roughnessMap: tyreRough } = getSharedRubberGrainTextures();
        const hasSidewallMap = Boolean(srcMat.map);
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          color: new THREE.Color(hasSidewallMap ? 0x8c94a0 : TYRE_RUBBER_HEX),
          map: hasSidewallMap ? srcMat.map : null,
          roughnessMap: tyreRough,
          metalnessMap: null,
          emissiveMap: null,
          normalMap: srcMat.normalMap || null,
          bumpMap: srcMat.normalMap ? null : tyreBump,
          bumpScale: TYRE_BUMP_SCALE,
          roughness: TYRE_ROUGHNESS,
          metalness: 0.0,
          clearcoat: 0.0,
          clearcoatRoughness: 1.0,
          specularIntensity: 0.34,
          sheen: TYRE_SHEEN,
          sheenRoughness: TYRE_SHEEN_ROUGHNESS,
          sheenColor: new THREE.Color(TYRE_SHEEN_COLOR_HEX),
          envMapIntensity: TYRE_ENV_INTENSITY,
          side: srcMat.side ?? THREE.FrontSide,
        });
      } else if (matchesAny(mName, ['mirror'])) {
        upgraded = new THREE.MeshStandardMaterial({
          name: mName,
          color: new THREE.Color(isKaiju ? 0x181c24 : 0xe2e8f0),
          metalness: isKaiju ? 0.68 : 0.92,
          roughness: isKaiju ? 0.26 : 0.08,
          envMapIntensity: 1.15,
          side: srcMat.side ?? THREE.FrontSide,
        });
      } else if (matchesAny(mName, ['second_color'])) {
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          color: new THREE.Color(0x141922),
          metalness: 0.58,
          roughness: 0.24,
          clearcoat: 0.88,
          clearcoatRoughness: 0.10,
          envMapIntensity: 1.15,
          side: srcMat.side ?? THREE.FrontSide,
        });
      } else if (
        matchesAny(mName, ['chrome', 'metal', 'rim', 'disc', 'wheel', 'exhaust']) ||
        matchesAny(mName, cfg.alloyMaterialMatchers)
      ) {
        if (isKaiju && matchesAny(mName, ['rim', 'wheel', 'rk_chrome'])) {
          // Deep Stealth Satin-Black Alloy Rims on APEX GT-86 'KAIJU' (paired with thin crimson outer rim line)
          upgraded = new THREE.MeshStandardMaterial({
            name: mName,
            color: new THREE.Color(0x0b0e14),
            metalness: 0.72,
            roughness: 0.26,
            envMapIntensity: 0.78,
            side: srcMat.side ?? THREE.FrontSide,
          });
        } else {
          upgraded = srcMat.clone();
          if (!upgraded.map) {
            const isBlackBase =
              upgraded.color &&
              upgraded.color.r < 0.05 &&
              upgraded.color.g < 0.05 &&
              upgraded.color.b < 0.05;
            if (isBlackBase) {
              upgraded.color.setHex(matchesAny(mName, ['wheel', 'rim']) ? 0x475569 : 0xcbd5e1);
            } else if (matchesAny(mName, ['rims']) && upgraded.color.r < 0.35) {
              upgraded.color.setHex(0x94a3b8);
            }
            upgraded.metalness = Math.max(0.85, Math.min(0.94, upgraded.metalness ?? 0.90));
            upgraded.roughness = Math.min(0.28, Math.max(0.18, upgraded.roughness ?? 0.21));
          }
          upgraded.envMapIntensity = 1.25;
        }
      } else if (matchesAny(mName, ['carbon'])) {
        upgraded = new THREE.MeshPhysicalMaterial({
          name: mName,
          color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0x161b22),
          map: srcMat.map || null,
          normalMap: srcMat.normalMap || null,
          metalness: 0.34,
          roughness: 0.30,
          clearcoat: 0.76,
          clearcoatRoughness: 0.14,
          envMapIntensity: 1.12,
          side: srcMat.side ?? THREE.FrontSide,
        });
        upgraded.userData.baseMetalness = 0.34;
        upgraded.userData.baseRoughness = 0.30;
        upgraded.userData.baseEnvMapIntensity = 1.12;
        trimVentMaterials.push(upgraded);
      } else {
        upgraded = srcMat.clone();
        upgraded.envMapIntensity = 0.92;
      }

      // Phase 1B LibreCorsa Car Material Pipeline: dielectric reflectance, flake clearcoat,
      // brushed metal anisotropy, fabric sheen, placeholder-channel cleanup & rubber tyre shader
      const roleHint = matchesAny(mName, cfg.bodyMaterialMatchers)
        ? 'paint'
        : matchesAny(mName, cfg.taillightMaterialMatchers)
          ? 'taillight'
          : matchesAny(mName, cfg.headlightMaterialMatchers)
            ? 'headlight'
            : matchesAny(mName, cfg.clearGlassMaterialMatchers)
              ? 'clear_glass'
              : matchesAny(mName, cfg.glassMaterialMatchers)
                ? 'glass'
                : matchesAny(mName, ['tire', 'tyre', 'rubber', 'padanga']) ||
                    matchesAny(mName, cfg.tyreMaterialMatchers)
                  ? 'tyre'
                  : matchesAny(mName, ['carbon'])
                    ? 'carbon'
                    : matchesAny(mName, ['mirror'])
                      ? 'mirror'
                      : matchesAny(mName, ['chrome', 'metal', 'rim', 'disc', 'wheel', 'exhaust']) ||
                          matchesAny(mName, cfg.alloyMaterialMatchers)
                        ? 'brushed'
                        : undefined;
      if (upgraded && (upgraded.isMeshStandardMaterial || upgraded.isMeshPhysicalMaterial)) {
        const prevMat = upgraded;
        upgraded = cleanPortedCarMaterial(upgraded, {
          roleHint,
          anisotropy: getMaxPbrAnisotropy(),
          isTraffic: false,
          enablePaintFlake: roleHint === 'paint',
          capHdrLuminance: isRival,
        });
        if (upgraded !== prevMat) {
          const trimIdx = trimVentMaterials.indexOf(prevMat);
          if (trimIdx !== -1) trimVentMaterials[trimIdx] = upgraded;
          const bodyIdx = bodyMaterials.indexOf(prevMat);
          if (bodyIdx !== -1) bodyMaterials[bodyIdx] = upgraded;
          const brakeIdx = rearBrakeMaterials.indexOf(prevMat);
          if (brakeIdx !== -1) rearBrakeMaterials[brakeIdx] = upgraded;
          const headIdx = headlightMaterials.indexOf(prevMat);
          if (headIdx !== -1) headlightMaterials[headIdx] = upgraded;
          prevMat.dispose?.();
        }
        // Skip patchTyreLook shader override — it replaced diffuseColor with lighter grey
        // and clamped sidewall roughness to 0.72, causing white/grey haze on tyres.
      }

      // Check brake rotor/caliper node or material names AFTER material upgrade so references never go stale
      // (Exclude taillight/glass/tyre materials so e.g. ferrari.glb's 3rd-brake-light node 'brakes' stays a taillight!)
      if (
        (matchesAny(obj.name, cfg.brakeRotorMatchers) || matchesAny(mName, cfg.brakeRotorMatchers)) &&
        !matchesAny(mName, ['tire', 'tyre', 'rubber', 'taillight', 'glass', 'window']) &&
        !matchesAny(mName, cfg.taillightMaterialMatchers)
      ) {
        if (upgraded && upgraded.emissive) {
          if (!upgraded.map) {
            upgraded.color?.setHex?.(0x050505);
          }
          rotorMaterials.push(upgraded);
        }
      }

      // Authoritative per-car GLB carZone tagging (works for ALL 13+ supercars, not just GT-86!)
      if (upgraded && upgraded.userData) {
        if (roleHint === 'tyre') {
          upgraded.userData.carZone = 'ignore';
        } else if (roleHint === 'taillight') {
          upgraded.userData.carZone = 'ignore';
        } else if (roleHint === 'carbon' || roleHint === 'mirror') {
          upgraded.userData.carZone = 'ignore';
        } else if (roleHint === 'paint') {
          upgraded.userData.carZone = 'body';
        } else if (roleHint === 'glass') {
          upgraded.userData.carZone = 'glass';
        } else if (roleHint === 'clear_glass') {
          upgraded.userData.carZone = 'ignore';
        } else if (roleHint === 'headlight') {
          upgraded.userData.carZone = 'drl';
        } else if (
          matchesAny(mName, cfg.brakeRotorMatchers) &&
          !matchesAny(mName, ['caliper', 'calliper', 'bluepad'])
        ) {
          upgraded.userData.carZone = 'ignore';
        } else if (
          matchesAny(mName, ['caliper', 'calliper', 'bluepad'])
        ) {
          upgraded.userData.carZone = 'caliper';
        } else if (
          matchesAny(mName, cfg.matteTrimMatchers) ||
          matchesAny(mName, cfg.darkUnderbodyMatchers) ||
          matchesAny(mName, cfg.debadgeMaterialMatchers) ||
          matchesAny(mName, ['grille', 'grill', 'vent', 'interior', 'seat', 'dash', 'steer', 'misc', 'shadow'])
        ) {
          upgraded.userData.carZone = 'ignore';
        } else if (
          roleHint === 'brushed' &&
          matchesAny(mName, ['wheel', 'rim']) &&
          !matchesAny(mName, ['tire', 'tyre', 'rubber', 'padanga', 'disc', 'rotor']) &&
          !matchesAny(mName, cfg.tyreMaterialMatchers) &&
          !matchesAny(mName, cfg.brakeRotorMatchers)
        ) {
          upgraded.userData.carZone = 'rim';
        }
      }

      materialCloneMap.set(srcMat, upgraded);
      ownedMaterials.push(upgraded);
      return upgraded;
    });

    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];

    // CRITICAL FIX: Three.js still casts solid opaque shadows from meshes whose materials have
    // opacity === 0 or visible === false (e.g. razor_f82.glb's 2.46x6.19m invisible Misc/Misc.001
    // flat planes and solstice_ie.glb's alpha=0 helper shells). Disable castShadow on them AND
    // mark them carZone='ignore' so GLASS/LIVERY customization NEVER turns them into floating slabs!
    const validMats = nextMats.filter(Boolean);
    const allInvisibleOrAlphaZero =
      validMats.length > 0 &&
      validMats.every(
        (m) =>
          m.visible === false ||
          (m.transparent === true && (typeof m.opacity === 'number' ? m.opacity < 0.08 : false))
      );
    if (allInvisibleOrAlphaZero) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.userData.carZone = 'ignore';
      for (let im = 0; im < validMats.length; im++) {
        validMats[im].userData.carZone = 'ignore';
      }
      if (validMats.every((m) => m.visible === false || (m.transparent && m.opacity < 0.02))) {
        obj.visible = false;
      }
    }
  });

  // ---------------------------------------------------------------------------
  // LE MANS HYPER-X SMOOTH NORMALS (already pre-baked once on raw GLTF load)
  // ---------------------------------------------------------------------------
  if (key === 'lemans_proto' && !gltf.scene?.userData?.lemansNormalsBaked) {
    bakeLemansProtoNormalsOnce(clonedScene);
  }

  // ---------------------------------------------------------------------------
  // Shared accessory geometries (contact shadow rig mounts below after exact wheel quad measurement)
  // ---------------------------------------------------------------------------
  const unitGeos = getSharedAccessoryGeos();

  // ---------------------------------------------------------------------------
  // SHUTO-STYLE BAKED BODY VERTEX AO (wheel arches, sill returns & undertray)
  // Applied strictly to paint/body materials only — never glass, tyres, lights, or custom wings!
  // ---------------------------------------------------------------------------
  assemblyRoot.updateMatrixWorld(true);
  const invAssemblyMat = new THREE.Matrix4().copy(assemblyRoot.matrixWorld).invert();
  const _scanVtx = new THREE.Vector3();
  const _aoBox = new THREE.Box3().setFromObject(assemblyRoot);
  const _aoSize = new THREE.Vector3();
  _aoBox.getSize(_aoSize);
  const _aoHeight = Math.max(1e-4, _aoSize.y);
  const _aoHalfW = Math.max(1e-4, _aoSize.x * 0.5);
  const _aoHalfL = Math.max(1e-4, _aoSize.z * 0.5);
  assemblyRoot.traverse((aoObj) => {
    if (!aoObj.isMesh || !aoObj.geometry || !aoObj.geometry.attributes?.position) return;
    const mats = Array.isArray(aoObj.material) ? aoObj.material : [aoObj.material];
    const hasBodyAO = mats.some((m) => m?.userData?.needsBodyVertexAO);
    if (!hasBodyAO) return;
    const g = aoObj.geometry;
    // Clone geometry once if shared so we never mutate cached GLB vertices unexpectedly
    const bakedGeo = g.userData?.bodyVertexAOBaked ? g : g.clone();
    if (!bakedGeo.userData?.bodyVertexAOBaked) {
      const posAttr = bakedGeo.attributes.position;
      const prevCol = bakedGeo.attributes.color;
      const outCol = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        _scanVtx.fromBufferAttribute(posAttr, i).applyMatrix4(aoObj.matrixWorld).applyMatrix4(invAssemblyMat);
        const yNorm = THREE.MathUtils.clamp((_scanVtx.y - _aoBox.min.y) / _aoHeight, 0, 1);
        const xNorm = Math.abs(_scanVtx.x) / _aoHalfW;
        const zNorm = Math.abs(_scanVtx.z) / _aoHalfL;
        // Soft vertical sill/ground occlusion + undertray darkening + subtle wheel-well crease
        let ao = Math.min(1.0, 0.44 + yNorm * 1.12);
        if (yNorm < 0.28 && zNorm < 0.86 && xNorm < 0.84) {
          ao *= 0.58;
        } else if (yNorm < 0.46 && zNorm > 0.34 && zNorm < 0.88 && xNorm > 0.68) {
          ao *= 0.78;
        }
        ao = THREE.MathUtils.clamp(ao, 0.34, 1.0);
        const br = prevCol ? prevCol.getX(i) : 1.0;
        const bg = prevCol ? prevCol.getY(i) : 1.0;
        const bb = prevCol ? prevCol.getZ(i) : 1.0;
        outCol[i * 3] = br * ao;
        outCol[i * 3 + 1] = bg * ao;
        outCol[i * 3 + 2] = bb * ao;
      }
      bakedGeo.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
      bakedGeo.userData.bodyVertexAOBaked = true;
      aoObj.geometry = bakedGeo;
      ownedGeometries.push(bakedGeo);
    }
    for (let mi = 0; mi < mats.length; mi++) {
      if (mats[mi]?.userData?.needsBodyVertexAO) {
        mats[mi].vertexColors = true;
        mats[mi].needsUpdate = true;
      }
    }
  });

  // ---------------------------------------------------------------------------
  // HERO 'KAIJU' EDITION SIGNATURE DETAILS (Reference 1:1 Match):
  //  - Thin Crimson-Red Outer Rim Pinstripe Rings dynamically centered on the
  //    exact 4 wheel rim quadrants of rim.002 so there is zero offset!
  // ---------------------------------------------------------------------------
  const kaijuRedRimRings = [];

  if (isKaiju) {
    const rimQuadrants = [
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, count: 0 },
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, count: 0 },
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, count: 0 },
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, count: 0 },
    ];

    clonedScene.traverse((node) => {
      if (!node.isMesh || !node.geometry) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const isOuterRim = mats.some((m) => (m?.name || '').toLowerCase().includes('rim.002'));
      if (!isOuterRim) return;
      const posAttr = node.geometry.attributes.position;
      if (!posAttr) return;

      for (let i = 0; i < posAttr.count; i++) {
        _scanVtx.fromBufferAttribute(posAttr, i).applyMatrix4(node.matrixWorld).applyMatrix4(invAssemblyMat);
        const qIdx = (_scanVtx.z >= 0 ? 0 : 2) + (_scanVtx.x >= 0 ? 1 : 0);
        const q = rimQuadrants[qIdx];
        if (_scanVtx.x < q.minX) q.minX = _scanVtx.x;
        if (_scanVtx.x > q.maxX) q.maxX = _scanVtx.x;
        if (_scanVtx.y < q.minY) q.minY = _scanVtx.y;
        if (_scanVtx.y > q.maxY) q.maxY = _scanVtx.y;
        if (_scanVtx.z < q.minZ) q.minZ = _scanVtx.z;
        if (_scanVtx.z > q.maxZ) q.maxZ = _scanVtx.z;
        q.count++;
      }
    });

    const redRimLipMat = new THREE.MeshStandardMaterial({
      name: 'Kaiju_RedRimPinstripe',
      color: new THREE.Color(0xff1e32),
      emissive: new THREE.Color(0xe11d2e),
      emissiveIntensity: 0.85,
      roughness: 0.20,
      metalness: 0.35,
      toneMapped: false,
    });
    ownedMaterials.push(redRimLipMat);

    for (let qIdx = 0; qIdx < 4; qIdx++) {
      const q = rimQuadrants[qIdx];
      if (q.count === 0) continue;
      const isRightSide = qIdx % 2 === 1;
      const outerWheelX = isRightSide ? q.maxX - 0.00005 : q.minX + 0.00005;
      const centerY = (q.minY + q.maxY) * 0.5;
      const centerZ = (q.minZ + q.maxZ) * 0.5;
      const rimRadius = Math.max(0.0005, (q.maxY - q.minY) * 0.485);
      const tubeRadius = rimRadius * 0.040;

      const rimGeo = new THREE.TorusGeometry(rimRadius, tubeRadius, 12, 48);
      rimGeo.rotateY(Math.PI / 2);
      const rimRing = new THREE.Mesh(rimGeo, redRimLipMat);
      rimRing.position.set(outerWheelX, centerY, centerZ);
      assemblyRoot.add(rimRing);
      kaijuRedRimRings.push(rimRing);
      ownedGeometries.push(rimGeo);
    }
  }

  // ---------------------------------------------------------------------------
  // UNIVERSAL 4-WHEEL & REAR-DECK GEOMETRY MEASUREMENT (Works on ALL 9 GLBs)
  // ---------------------------------------------------------------------------
  const emptyQuad = () => ({
    minX: Infinity, maxX: -Infinity,
    minY: Infinity, maxY: -Infinity,
    minZ: Infinity, maxZ: -Infinity,
    count: 0,
  });
  const rimOnlyQuads = [emptyQuad(), emptyQuad(), emptyQuad(), emptyQuad()];
  const fullWheelQuads = [emptyQuad(), emptyQuad(), emptyQuad(), emptyQuad()];

  let rearDeckMaxY = -Infinity;
  let rearDeckMinZ = Infinity;
  let rearDeckMinX = Infinity;
  let rearDeckMaxX = -Infinity;
  let rearDeckSamples = 0;
  let rearDiffuserMinZ = Infinity;
  let rearPlateMinZ = Infinity;
  const tailLeftQuad = emptyQuad();
  const tailRightQuad = emptyQuad();
  const headLeftQuad = emptyQuad();
  const headRightQuad = emptyQuad();
  const exhaustLeftQuad = emptyQuad();
  const exhaustRightQuad = emptyQuad();
  const rearBrakeMatSet = new Set(rearBrakeMaterials);
  const headLightMatSet = new Set(headlightMaterials);

  // Explicit wheel node names (when defined) strictly isolate wheel subtrees so body grills/wipers/trim/steering can NEVER pollute wheel quads!
  const explicitWheelNameSet = new Set(
    Object.values(cfg.wheelNodeNames || {})
      .filter(Boolean)
      .map((n) => String(n).toLowerCase())
  );
  const hasExplicitWheelSubtrees = explicitWheelNameSet.size > 0;
  const isInsideExplicitWheel = (node) => {
    let cur = node;
    while (cur && cur !== clonedScene) {
      const cn = (cur.name || '').toLowerCase();
      if (cn && explicitWheelNameSet.has(cn)) return true;
      cur = cur.parent;
    }
    return false;
  };
  const RIM_WORD_RE = /(?:^|[^a-z])(?:rims?|alloy|spokes?)(?:$|[^a-z])/i;
  const WHEEL_WORD_RE = /(?:^|[^a-z])(?:wheels?|tires?|tyres?|rubber|padanga|brakes?|discs?|calipers?)(?:$|[^a-z])/i;
  const NON_WHEEL_NODE_RE = /grill|grille|wiper|steering|interior|dash|seat|body|bumper|taillight|headlight|light|mirror|vent|diffuser|splitter|spoiler|trim|carpet|leather|glass|window/i;
  const NON_WHEEL_MAT_RE = /taillight|headlight|glass|window|interior|leather|carpet/i;

  clonedScene.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    const posAttr = node.geometry.attributes.position;
    if (!posAttr) return;
    const nName = (node.name || '').toLowerCase();
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    const matNames = mats.map((m) => (m?.name || '').toLowerCase()).join(' ');
    const combined = `${nName} ${matNames}`;
    const isTailLensMesh = mats.some((m) => rearBrakeMatSet.has(m));
    const isHeadLensMesh = mats.some((m) => headLightMatSet.has(m));

    const inWheelSubtree = hasExplicitWheelSubtrees && isInsideExplicitWheel(node);
    const blockedNonWheel =
      NON_WHEEL_NODE_RE.test(nName) ||
      NON_WHEEL_MAT_RE.test(matNames) ||
      (hasExplicitWheelSubtrees && !inWheelSubtree);

    // Strictly word-bounded 'rim' so 'trim', 'yellow_trim', 'carbon_fibre_trim', 'amgprojone_trim001' NEVER match!
    const isRimMesh =
      !blockedNonWheel &&
      (RIM_WORD_RE.test(nName) || RIM_WORD_RE.test(matNames)) &&
      !/tire|tyre|rubber|padanga/i.test(matNames);
    const isWheelMesh =
      !blockedNonWheel &&
      (isRimMesh || inWheelSubtree || WHEEL_WORD_RE.test(nName) || WHEEL_WORD_RE.test(matNames));
    const step = posAttr.count > 4000 ? 4 : 1;

    for (let i = 0; i < posAttr.count; i += step) {
      _scanVtx.fromBufferAttribute(posAttr, i).applyMatrix4(node.matrixWorld).applyMatrix4(invAssemblyMat);

      if (isTailLensMesh && _scanVtx.z < -carLen * 0.28) {
        const tq = _scanVtx.x < 0 ? tailLeftQuad : tailRightQuad;
        if (_scanVtx.x < tq.minX) tq.minX = _scanVtx.x;
        if (_scanVtx.x > tq.maxX) tq.maxX = _scanVtx.x;
        if (_scanVtx.y < tq.minY) tq.minY = _scanVtx.y;
        if (_scanVtx.y > tq.maxY) tq.maxY = _scanVtx.y;
        if (_scanVtx.z < tq.minZ) tq.minZ = _scanVtx.z;
        if (_scanVtx.z > tq.maxZ) tq.maxZ = _scanVtx.z;
        tq.count++;
      }

      if (isHeadLensMesh && _scanVtx.z > carLen * 0.24) {
        const hq = _scanVtx.x < 0 ? headLeftQuad : headRightQuad;
        if (_scanVtx.x < hq.minX) hq.minX = _scanVtx.x;
        if (_scanVtx.x > hq.maxX) hq.maxX = _scanVtx.x;
        if (_scanVtx.y < hq.minY) hq.minY = _scanVtx.y;
        if (_scanVtx.y > hq.maxY) hq.maxY = _scanVtx.y;
        if (_scanVtx.z < hq.minZ) hq.minZ = _scanVtx.z;
        if (_scanVtx.z > hq.maxZ) hq.maxZ = _scanVtx.z;
        hq.count++;
      }

      if (isWheelMesh && _scanVtx.y < carHeight * 0.68 && Math.abs(_scanVtx.x) > carWidth * 0.22) {
        const qIdx = (_scanVtx.z >= 0 ? 0 : 2) + (_scanVtx.x >= 0 ? 1 : 0);
        const fq = fullWheelQuads[qIdx];
        if (_scanVtx.x < fq.minX) fq.minX = _scanVtx.x;
        if (_scanVtx.x > fq.maxX) fq.maxX = _scanVtx.x;
        if (_scanVtx.y < fq.minY) fq.minY = _scanVtx.y;
        if (_scanVtx.y > fq.maxY) fq.maxY = _scanVtx.y;
        if (_scanVtx.z < fq.minZ) fq.minZ = _scanVtx.z;
        if (_scanVtx.z > fq.maxZ) fq.maxZ = _scanVtx.z;
        fq.count++;

        if (isRimMesh) {
          const rq = rimOnlyQuads[qIdx];
          if (_scanVtx.x < rq.minX) rq.minX = _scanVtx.x;
          if (_scanVtx.x > rq.maxX) rq.maxX = _scanVtx.x;
          if (_scanVtx.y < rq.minY) rq.minY = _scanVtx.y;
          if (_scanVtx.y > rq.maxY) rq.maxY = _scanVtx.y;
          if (_scanVtx.z < rq.minZ) rq.minZ = _scanVtx.z;
          if (_scanVtx.z > rq.maxZ) rq.maxZ = _scanVtx.z;
          rq.count++;
        }
      }

      // Measure rear trunk/deck surface for flush 3D spoiler mounting
      if (
        !isWheelMesh &&
        _scanVtx.z < -carLen * 0.35 &&
        _scanVtx.z > -carLen * 0.49 &&
        Math.abs(_scanVtx.x) < carWidth * 0.28 &&
        _scanVtx.y > carHeight * 0.44 &&
        _scanVtx.y < carHeight * 0.84
      ) {
        if (_scanVtx.y > rearDeckMaxY) rearDeckMaxY = _scanVtx.y;
        if (_scanVtx.z < rearDeckMinZ) rearDeckMinZ = _scanVtx.z;
        if (_scanVtx.x < rearDeckMinX) rearDeckMinX = _scanVtx.x;
        if (_scanVtx.x > rearDeckMaxX) rearDeckMaxX = _scanVtx.x;
        rearDeckSamples++;
      }

      // Measure rear bumper lower edge & real exhaust tip clusters (incl. high-mounted center exhausts)
      if (
        !isWheelMesh &&
        _scanVtx.z < -carLen * 0.30 &&
        Math.abs(_scanVtx.x) < carWidth * 0.44 &&
        _scanVtx.y > carHeight * 0.05 &&
        _scanVtx.y < carHeight * 0.62
      ) {
        if (_scanVtx.z < -carLen * 0.42 && Math.abs(_scanVtx.x) < carWidth * 0.34 && _scanVtx.y > carHeight * 0.08 && _scanVtx.y < carHeight * 0.36) {
          if (_scanVtx.z < rearDiffuserMinZ) rearDiffuserMinZ = _scanVtx.z;
        }
        if (/exhaust|muffler|tailpipe|pipe|nozzle|tip/i.test(combined) && !/engine_pipe/i.test(combined)) {
          const eq = _scanVtx.x < 0 ? exhaustLeftQuad : exhaustRightQuad;
          if (_scanVtx.x < eq.minX) eq.minX = _scanVtx.x;
          if (_scanVtx.x > eq.maxX) eq.maxX = _scanVtx.x;
          if (_scanVtx.y < eq.minY) eq.minY = _scanVtx.y;
          if (_scanVtx.y > eq.maxY) eq.maxY = _scanVtx.y;
          if (_scanVtx.z < eq.minZ) eq.minZ = _scanVtx.z;
          if (_scanVtx.z > eq.maxZ) eq.maxZ = _scanVtx.z;
          eq.count++;
        }
      }

      // Measure rear bumper center fascia for flush 3D rear license plate mounting
      if (
        !isWheelMesh &&
        _scanVtx.z < -carLen * 0.36 &&
        Math.abs(_scanVtx.x) < carWidth * 0.16 &&
        _scanVtx.y > carHeight * 0.22 &&
        _scanVtx.y < carHeight * 0.46
      ) {
        if (_scanVtx.z < rearPlateMinZ) rearPlateMinZ = _scanVtx.z;
      }
    }
  });

  // Subtle soft radial crimson glow halos (kept as fallback, replaced visually by SHUTO optical lens scatter below)
  const tailHaloMat = new THREE.SpriteMaterial({
    map: getSharedTaillightHaloTexture(),
    color: new THREE.Color(0xff1828),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  ownedMaterials.push(tailHaloMat);
  const tailHaloSprites = [];
  const defaultTailX = carWidth * 0.34;
  const defaultTailY = carHeight * 0.56;
  const defaultTailZ = -carLen * 0.492;
  const baseHaloW = Math.max(0.0024, carWidth * 0.32);
  const baseHaloH = Math.max(0.0014, carHeight * 0.26);
  const tailLensAnchors = [];
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const q = sideIdx === 0 ? tailLeftQuad : tailRightQuad;
    const sgn = sideIdx === 0 ? -1 : 1;
    const hx = q.count > 0 ? (q.minX + q.maxX) * 0.5 : sgn * defaultTailX;
    const hy = q.count > 0 ? (q.minY + q.maxY) * 0.5 : defaultTailY;
    const hz = q.count > 0 ? q.minZ - 0.00018 : defaultTailZ;
    tailLensAnchors.push({ x: hx, y: hy, z: hz });
    const sprite = new THREE.Sprite(tailHaloMat);
    sprite.name = `FlushTaillightHalo_${sideIdx === 0 ? 'L' : 'R'}`;
    sprite.position.set(hx, hy, hz);
    sprite.scale.set(baseHaloW, baseHaloH, 1.0);
    sprite.visible = false;
    sprite.renderOrder = 5;
    assemblyRoot.add(sprite);
    tailHaloSprites.push(sprite);
  }

  // SHUTO-ported view-angle-gated optical rear taillight lens scatter (zero bloom overhead, rear-only visibility)
  const scatterSpanX = Math.abs(tailLensAnchors[1].x - tailLensAnchors[0].x);
  const scatterW = Math.max(carWidth * 1.42, scatterSpanX * 1.78);
  const scatterH = Math.max(carHeight * 0.46, scatterW * 0.30);
  const scatterLampXNorm = Math.max(0.18, Math.min(0.42, (scatterSpanX * 0.5) / scatterW));
  const lensScatterGeo = new THREE.PlaneGeometry(scatterW, scatterH);
  const lensScatterMat = new THREE.ShaderMaterial({
    name: 'TaillightLensScatterMat',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uPower: { value: 0.24 },
      uLampX: { value: scatterLampXNorm },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUvC;
      varying float vGate;
      void main() {
        vUvC = uv - vec2(0.5);
        vec3 worldCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 viewDir = normalize(cameraPosition - worldCenter);
        vec3 rearDir = normalize(modelMatrix[2].xyz);
        vGate = smoothstep(0.08, 0.68, dot(viewDir, rearDir));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      uniform float uLampX;
      varying vec2 vUvC;
      varying float vGate;
      void main() {
        if (vGate <= 0.005 || uPower <= 0.005) discard;
        float x = abs(vUvC.x);
        float y = vUvC.y;
        float primary = exp(-12.5 * length(vec2((x - uLampX) * 1.85, y * 2.9)));
        float inner = exp(-15.0 * length(vec2((x - (uLampX * 0.72)) * 2.1, y * 3.1)));
        float streak = exp(-6.2 * abs(x - uLampX) - 72.0 * abs(y));
        float bar = exp(-10.0 * max(0.0, x - uLampX * 0.96) - 26.0 * abs(y));
        float falloff = exp(-3.4 * abs(y)) * (1.0 - smoothstep(0.38, 0.50, x));
        float halo = (0.48 * primary + 0.24 * inner + 0.36 * streak + 0.14 * bar) * falloff;
        float alpha = clamp(vGate * uPower * halo, 0.0, 0.95);
        if (alpha < 0.004) discard;
        vec3 col = mix(vec3(1.0, 0.02, 0.03), vec3(1.0, 0.22, 0.12), smoothstep(0.45, 0.95, halo));
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
  lensScatterMat.userData.carZone = 'ignore';
  const lensScatterMesh = new THREE.Mesh(lensScatterGeo, lensScatterMat);
  lensScatterMesh.name = 'TaillightLensScatter';
  lensScatterMesh.userData.carZone = 'ignore';
  lensScatterMesh.rotation.y = Math.PI; // local +Z now faces -Z (strictly rearward!)
  lensScatterMesh.position.set(
    (tailLensAnchors[0].x + tailLensAnchors[1].x) * 0.5,
    (tailLensAnchors[0].y + tailLensAnchors[1].y) * 0.5,
    Math.min(tailLensAnchors[0].z, tailLensAnchors[1].z) - Math.max(0.00018, carLen * 0.004)
  );
  lensScatterMesh.renderOrder = 14;
  lensScatterMesh.castShadow = false;
  lensScatterMesh.receiveShadow = false;
  assemblyRoot.add(lensScatterMesh);
  ownedGeometries.push(lensScatterGeo);
  ownedMaterials.push(lensScatterMat);

  // Subtle flush radial headlight LED halos (0.0 in Day -> crisp synced glow in Night mode)
  const headHaloMat = new THREE.SpriteMaterial({
    map: getSharedHeadlightHaloTexture(),
    color: new THREE.Color(0xf0f7ff),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  ownedMaterials.push(headHaloMat);
  const headHaloSprites = [];
  const defaultHeadX = carWidth * 0.34;
  const defaultHeadY = carHeight * 0.42;
  const defaultHeadZ = carLen * 0.465;
  const baseHeadHaloW = Math.max(0.0026, carWidth * 0.34);
  const baseHeadHaloH = Math.max(0.0016, carHeight * 0.28);
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const q = sideIdx === 0 ? headLeftQuad : headRightQuad;
    const sgn = sideIdx === 0 ? -1 : 1;
    const hx = q.count > 0 ? (q.minX + q.maxX) * 0.5 : sgn * defaultHeadX;
    const hy = q.count > 0 ? (q.minY + q.maxY) * 0.5 : defaultHeadY;
    const hz = q.count > 0 ? q.maxZ + 0.00022 : defaultHeadZ;
    const sprite = new THREE.Sprite(headHaloMat);
    sprite.name = `FlushHeadlightHalo_${sideIdx === 0 ? 'L' : 'R'}`;
    sprite.position.set(hx, hy, hz);
    sprite.scale.set(baseHeadHaloW, baseHeadHaloH, 1.0);
    sprite.visible = false;
    sprite.renderOrder = 5;
    assemblyRoot.add(sprite);
    headHaloSprites.push(sprite);
  }

  // Grounded soft feathered twin headlight projection pools fading smoothly before the deck edge
  const headFloorPoolLen = Math.max(0.013, carLen * 0.72);
  const headFloorPoolWid = Math.max(0.0068, carWidth * 0.72);
  const headFloorPoolGeo = new THREE.PlaneGeometry(headFloorPoolWid, headFloorPoolLen);
  headFloorPoolGeo.rotateX(-Math.PI * 0.5);
  // Flip V so soft bright base sits directly ahead of the headlight lens (z=0) and fades smoothly outward along +Z
  const hPoolUv = headFloorPoolGeo.attributes.uv;
  for (let i = 0; i < hPoolUv.count; i++) {
    hPoolUv.setY(i, 1.0 - hPoolUv.getY(i));
  }
  headFloorPoolGeo.translate(0, 0, headFloorPoolLen * 0.5);
  ownedGeometries.push(headFloorPoolGeo);

  const headFloorPoolMat = new THREE.MeshBasicMaterial({
    map: getSharedHeadlightFloorPoolTexture(),
    color: new THREE.Color(0xeef4ff),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  headFloorPoolMat.userData.carZone = 'ignore';
  ownedMaterials.push(headFloorPoolMat);

  const headFloorPoolMeshes = [];
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const q = sideIdx === 0 ? headLeftQuad : headRightQuad;
    const sgn = sideIdx === 0 ? -1 : 1;
    const bx = q.count > 0 ? (q.minX + q.maxX) * 0.5 : sgn * defaultHeadX;
    const bz = q.count > 0 ? Math.max(q.maxZ, carLen * 0.38) : carLen * 0.475;
    const pool = new THREE.Mesh(headFloorPoolGeo, headFloorPoolMat);
    pool.name = `HeadlightFloorBeamPool_${sideIdx === 0 ? 'L' : 'R'}`;
    pool.userData.carZone = 'ignore';
    pool.position.set(bx, carLen * 0.0045, bz - carLen * 0.01);
    pool.rotation.y = sgn * 0.04;
    pool.visible = false;
    pool.renderOrder = 6;
    pool.castShadow = false;
    pool.receiveShadow = false;
    assemblyRoot.add(pool);
    headFloorPoolMeshes.push(pool);
  }

  // Subtle grounded rear crimson floor spill pools directly beneath taillights in Night Mode
  const tailFloorPoolW = Math.max(0.0044, carWidth * 0.52);
  const tailFloorPoolL = Math.max(0.0068, carLen * 0.34);
  const tailFloorPoolGeo = new THREE.PlaneGeometry(tailFloorPoolW, tailFloorPoolL);
  tailFloorPoolGeo.rotateX(-Math.PI * 0.5);
  tailFloorPoolGeo.translate(0, 0, -tailFloorPoolL * 0.38);
  ownedGeometries.push(tailFloorPoolGeo);

  const tailFloorPoolMat = new THREE.MeshBasicMaterial({
    map: getSharedTaillightFloorPoolTexture(),
    color: new THREE.Color(0xff2028),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  tailFloorPoolMat.userData.carZone = 'ignore';
  ownedMaterials.push(tailFloorPoolMat);

  const tailFloorPoolMeshes = [];
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const q = sideIdx === 0 ? tailLeftQuad : tailRightQuad;
    const sgn = sideIdx === 0 ? -1 : 1;
    const rx = q.count > 0 ? (q.minX + q.maxX) * 0.5 : sgn * defaultTailX;
    const rz = q.count > 0 ? Math.min(q.minZ, -carLen * 0.40) : -carLen * 0.485;
    const rPool = new THREE.Mesh(tailFloorPoolGeo, tailFloorPoolMat);
    rPool.name = `TaillightFloorSpill_${sideIdx === 0 ? 'L' : 'R'}`;
    rPool.userData.carZone = 'ignore';
    rPool.position.set(rx, carLen * 0.0024, rz);
    rPool.visible = false;
    rPool.renderOrder = 4;
    rPool.castShadow = false;
    rPool.receiveShadow = false;
    assemblyRoot.add(rPool);
    tailFloorPoolMeshes.push(rPool);
  }

  // ---------------------------------------------------------------------------
  // WORKING 3D CUSTOM RIMS (rim0..rim3) + WIDE-TIRE SLEEVES + BRAKE CALIPERS
  // ---------------------------------------------------------------------------
  const rimSteerPivots = [];
  const rimSpinPivots = [];
  const customRimSlots = []; // { mountGroup, baseOuterX, sideSign, variants: { rim1, rim2, rim3 }, wideTireRing }

  // Shared materials for aftermarket rims & brake calipers
  const rimBackingMat = new THREE.MeshStandardMaterial({
    name: 'CustomRim_Backing',
    color: new THREE.Color(0x090c12),
    metalness: 0.45,
    roughness: 0.52,
  });
  rimBackingMat.userData.carZone = 'ignore';
  const rimNeonBladeMat = new THREE.MeshPhysicalMaterial({
    name: 'CustomRim_NeonBladeBody',
    color: new THREE.Color(0x222a38),
    metalness: 0.85,
    roughness: 0.20,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
  });
  const rimNeonGlowMat = new THREE.MeshStandardMaterial({
    name: 'CustomRim_NeonCyanRing',
    color: new THREE.Color(0x00f0ff),
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 1.55,
    roughness: 0.14,
    metalness: 0.25,
    toneMapped: false,
  });
  rimNeonGlowMat.userData.carZone = 'ignore';
  const rimGoldMeshMat = new THREE.MeshPhysicalMaterial({
    name: 'CustomRim_24KGold',
    color: new THREE.Color(0xfbbf24),
    metalness: 0.88,
    roughness: 0.20,
    clearcoat: 0.92,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.95,
  });
  const rimGoldBarrelMat = new THREE.MeshPhysicalMaterial({
    name: 'CustomRim_GoldChromeLip',
    color: new THREE.Color(0xfef08a),
    metalness: 0.92,
    roughness: 0.14,
    clearcoat: 1.0,
    envMapIntensity: 2.1,
  });
  const rimTitaniumMat = new THREE.MeshPhysicalMaterial({
    name: 'CustomRim_TitaniumTurbine',
    color: new THREE.Color(0xe2e8f0),
    metalness: 0.90,
    roughness: 0.20,
    clearcoat: 0.8,
    clearcoatRoughness: 0.10,
    envMapIntensity: 1.9,
  });
  const rimTitaniumCenterMat = new THREE.MeshStandardMaterial({
    name: 'CustomRim_TitaniumHub',
    color: new THREE.Color(0x334155),
    metalness: 0.85,
    roughness: 0.24,
    envMapIntensity: 1.3,
  });
  const { bumpMap: wideTyreBump, roughnessMap: wideTyreRough } = getSharedRubberGrainTextures();
  const wideTireSidewallMat = new THREE.MeshPhysicalMaterial({
    name: 'Upgrade_WideTireShoulder',
    color: new THREE.Color(TYRE_RUBBER_HEX),
    roughness: TYRE_ROUGHNESS,
    roughnessMap: wideTyreRough,
    bumpMap: wideTyreBump,
    bumpScale: TYRE_BUMP_SCALE,
    metalness: 0.0,
    clearcoat: 0.0,
    clearcoatRoughness: 1.0,
    sheen: TYRE_SHEEN,
    sheenRoughness: TYRE_SHEEN_ROUGHNESS,
    sheenColor: new THREE.Color(TYRE_SHEEN_COLOR_HEX),
    envMapIntensity: TYRE_ENV_INTENSITY,
  });
  const upgradeCaliperMat = new THREE.MeshPhysicalMaterial({
    name: 'Upgrade_BrakeCaliper',
    color: new THREE.Color(0x334155),
    metalness: 0.42,
    roughness: 0.52,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.15,
  });
  ownedMaterials.push(
    rimBackingMat,
    rimNeonBladeMat,
    rimNeonGlowMat,
    rimGoldMeshMat,
    rimGoldBarrelMat,
    rimTitaniumMat,
    rimTitaniumCenterMat,
    wideTireSidewallMat,
    upgradeCaliperMat
  );

  // Build 4 wheel mounts (0=FL, 1=FR, 2=RL, 3=RR)
  for (let qIdx = 0; qIdx < 4; qIdx++) {
    const isFront = qIdx < 2;
    const isRightSide = qIdx % 2 === 1;
    const sideSign = isRightSide ? 1 : -1;
    const rq = rimOnlyQuads[qIdx];
    const fq = fullWheelQuads[qIdx];

    let outerX = sideSign * carWidth * 0.475;
    let centerY = carHeight * 0.255;
    let centerZ = isFront ? carLen * 0.305 : -carLen * 0.295;
    let rimRadius = THREE.MathUtils.clamp(carHeight * 0.22, carLen * 0.052, carLen * 0.082);
    let tireRadius = rimRadius * 1.32;

    if (rq.count >= 12) {
      outerX = isRightSide ? rq.maxX + 0.00004 : rq.minX - 0.00004;
      centerY = (rq.minY + rq.maxY) * 0.5;
      centerZ = (rq.minZ + rq.maxZ) * 0.5;
      rimRadius = THREE.MathUtils.clamp((rq.maxY - rq.minY) * 0.485, carLen * 0.048, carLen * 0.086);
      tireRadius = fq.count >= 12
        ? Math.max(rimRadius * 1.16, (fq.maxY - fq.minY) * 0.475)
        : rimRadius * 1.30;
    } else if (fq.count >= 12) {
      outerX = isRightSide ? fq.maxX + 0.00003 : fq.minX - 0.00003;
      centerY = (fq.minY + fq.maxY) * 0.5;
      centerZ = (fq.minZ + fq.maxZ) * 0.5;
      tireRadius = THREE.MathUtils.clamp((fq.maxY - fq.minY) * 0.475, carLen * 0.068, carLen * 0.112);
      rimRadius = THREE.MathUtils.clamp(tireRadius * 0.72, carLen * 0.048, carLen * 0.084);
    }

    const steerGrp = new THREE.Group();
    steerGrp.name = `CustomWheelSteer_${qIdx}`;
    steerGrp.position.set(outerX, centerY, centerZ);
    assemblyRoot.add(steerGrp);

    const spinGrp = new THREE.Group();
    spinGrp.name = `CustomWheelSpin_${qIdx}`;
    steerGrp.add(spinGrp);

    // 3D Brake Caliper Arc (hidden on stock rim0/Lv1 so native GLB brakes stay crisp with zero clipping arcs; upgrades visibly on Tires Lv.2..5 or custom rims)
    upgradeCaliperMat.name = 'CustomBrakeCaliperMat';
    const caliperMesh = new THREE.Mesh(unitGeos.caliperGeo, upgradeCaliperMat);
    caliperMesh.name = `CustomBrakeCaliper_${qIdx}`;
    caliperMesh.scale.setScalar(rimRadius);
    caliperMesh.position.set(-sideSign * rimRadius * 0.12, 0, 0);
    caliperMesh.rotation.x = isFront ? -0.45 : 2.35;
    caliperMesh.visible = false;
    steerGrp.add(caliperMesh);

    // Wide-Tire Outer Shoulder Ring (kept tucked inside arch & excluded from body paint)
    const wideTireRing = new THREE.Mesh(unitGeos.wideTireGeo, wideTireSidewallMat);
    wideTireRing.name = `CustomWideTireRing_${qIdx}`;
    wideTireRing.userData.carZone = 'ignore';
    wideTireRing.scale.setScalar(tireRadius * 0.95);
    wideTireRing.position.set(-sideSign * rimRadius * 0.22, 0, 0);
    wideTireRing.visible = false;
    spinGrp.add(wideTireRing);

    const rimUnitRoot = new THREE.Group();
    rimUnitRoot.scale.setScalar(rimRadius);
    spinGrp.add(rimUnitRoot);

    // --- RIM 1: NEON 5-BLADE (Glowing Electric Cyan Torus Lip + 5 Swept Directional Blades) ---
    const rim1Group = new THREE.Group();
    rim1Group.name = `Rim1_Neon5Blade_${qIdx}`;
    const r1Back = new THREE.Mesh(unitGeos.backDiscGeo, rimBackingMat);
    r1Back.position.x = -sideSign * 0.05;
    rim1Group.add(r1Back);

    const r1Lip = new THREE.Mesh(unitGeos.r1LipGeo, rimNeonGlowMat);
    r1Lip.position.x = sideSign * 0.03;
    rim1Group.add(r1Lip);

    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2;
      const bladePivot = new THREE.Group();
      bladePivot.rotation.x = ang;
      const blade = new THREE.Mesh(unitGeos.r1BladeGeo, rimNeonBladeMat);
      blade.position.set(sideSign * 0.015, 0.45, 0.05);
      blade.rotation.x = 0.24;
      bladePivot.add(blade);
      const cyanEdge = new THREE.Mesh(unitGeos.r1EdgeGeo, rimNeonGlowMat);
      cyanEdge.position.set(sideSign * 0.032, 0.46, 0.14);
      cyanEdge.rotation.x = 0.24;
      bladePivot.add(cyanEdge);
      rim1Group.add(bladePivot);
    }
    const r1Hub = new THREE.Mesh(unitGeos.r1HubGeo, rimNeonBladeMat);
    r1Hub.position.x = sideSign * 0.025;
    rim1Group.add(r1Hub);
    rim1Group.visible = false;
    rimUnitRoot.add(rim1Group);

    // --- RIM 2: 24K GOLD MESH (Deep-Dish Stepped Gold Lip + 10-Spoke Crossed Y-Mesh + Hex Center-Lock) ---
    const rim2Group = new THREE.Group();
    rim2Group.name = `Rim2_24KGoldMesh_${qIdx}`;
    const r2Back = new THREE.Mesh(unitGeos.backDiscGeo, rimBackingMat);
    r2Back.position.x = -sideSign * 0.05;
    rim2Group.add(r2Back);

    const r2Lip = new THREE.Mesh(unitGeos.r2LipGeo, rimGoldBarrelMat);
    r2Lip.position.x = sideSign * 0.04;
    rim2Group.add(r2Lip);

    for (let s = 0; s < 10; s++) {
      const baseAng = (s / 10) * Math.PI * 2;
      for (const tilt of [-0.26, 0.26]) {
        const yPivot = new THREE.Group();
        yPivot.rotation.x = baseAng;
        const spoke = new THREE.Mesh(unitGeos.r2SpokeGeo, rimGoldMeshMat);
        spoke.position.set(sideSign * 0.012, 0.48, tilt * 0.28);
        spoke.rotation.x = tilt;
        yPivot.add(spoke);
        rim2Group.add(yPivot);
      }
    }
    const r2Nut = new THREE.Mesh(unitGeos.r2NutGeo, rimGoldBarrelMat);
    r2Nut.position.x = sideSign * 0.045;
    rim2Group.add(r2Nut);
    rim2Group.visible = false;
    rimUnitRoot.add(rim2Group);

    // --- RIM 3: TITANIUM TURBINE (Brushed Titanium Outer Aero Ring + 12 Angled Aero Fan Vanes + Turbofan Cone) ---
    const rim3Group = new THREE.Group();
    rim3Group.name = `Rim3_TitaniumTurbine_${qIdx}`;
    const r3Back = new THREE.Mesh(unitGeos.backDiscGeo, rimBackingMat);
    r3Back.position.x = -sideSign * 0.05;
    rim3Group.add(r3Back);

    const r3Lip = new THREE.Mesh(unitGeos.r3LipGeo, rimTitaniumMat);
    r3Lip.position.x = sideSign * 0.035;
    rim3Group.add(r3Lip);

    for (let v = 0; v < 12; v++) {
      const ang = (v / 12) * Math.PI * 2;
      const vanePivot = new THREE.Group();
      vanePivot.rotation.x = ang;
      const vane = new THREE.Mesh(unitGeos.r3VaneGeo, rimTitaniumMat);
      vane.position.set(sideSign * 0.015, 0.46, 0);
      vane.rotation.y = sideSign * 0.42;
      vane.rotation.x = 0.22;
      vanePivot.add(vane);
      rim3Group.add(vanePivot);
    }
    const r3Cone = new THREE.Mesh(unitGeos.r3ConeGeo, rimTitaniumCenterMat);
    r3Cone.scale.set(sideSign, 1, 1);
    r3Cone.position.x = sideSign * 0.06;
    rim3Group.add(r3Cone);
    rim3Group.visible = false;
    rimUnitRoot.add(rim3Group);

    if (isFront) rimSteerPivots.push(steerGrp);
    rimSpinPivots.push(spinGrp);
    customRimSlots.push({
      steerGrp,
      spinGrp,
      baseOuterX: outerX,
      sideSign,
      rimRadius,
      tireRadius,
      wideTireRing,
      caliperMesh,
      centerX: sideSign * THREE.MathUtils.clamp(
        Math.abs(fq.count >= 12 ? (fq.minX + fq.maxX) * 0.5 : rq.count >= 12 ? (rq.minX + rq.maxX) * 0.5 : outerX * 0.86),
        carWidth * 0.30,
        carWidth * 0.43
      ),
      centerZ: isFront
        ? THREE.MathUtils.clamp(centerZ, carLen * 0.22, carLen * 0.36)
        : THREE.MathUtils.clamp(centerZ, -carLen * 0.36, -carLen * 0.22),
      variants: {
        rim1: rim1Group,
        rim2: rim2Group,
        rim3: rim3Group,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Dual-Layer Grounded Under-Chassis AO + 4 Exact Wheel Contact Shadow Pads
  // ---------------------------------------------------------------------------
  const measuredWheelOffsets = customRimSlots.map((slot) => [slot.centerX, slot.centerZ]);
  const contactShadowRig = createVehicleContactShadowRig({
    width: carWidth,
    length: carLen,
    wheelOffsets: measuredWheelOffsets,
    isTraffic: false,
    includePerWheelPads: true,
    opacity: 0.88,
  });
  contactShadowRig.group.userData.isContactShadowRig = true;
  contactShadowRig.group.userData.carZone = 'ignore';
  contactShadowRig.group.traverse((obj) => {
    obj.userData.carZone = 'ignore';
    obj.userData.isContactShadow = true;
  });
  assemblyRoot.add(contactShadowRig.group);
  for (let sm = 0; sm < contactShadowRig.materials.length; sm++) {
    contactShadowRig.materials[sm].userData.carZone = 'ignore';
    contactShadowRig.materials[sm].userData.isContactShadow = true;
    ownedMaterials.push(contactShadowRig.materials[sm]);
  }

  // ---------------------------------------------------------------------------
  // WORKING 3D CUSTOM SPOILERS (spoiler0: Stock Deck, spoiler1: Carbon Lip Wing, spoiler2: GT Pro Dual Wing)
  // ---------------------------------------------------------------------------
  const spoilerAnchor = new THREE.Group();
  spoilerAnchor.name = 'CustomSpoilerAnchor';
  spoilerAnchor.userData.carZone = 'ignore';
  const deckY =
    rearDeckSamples > 8
      ? THREE.MathUtils.clamp(rearDeckMaxY, carHeight * 0.56, carHeight * 0.78)
      : carHeight * 0.67;
  const deckZ =
    rearDeckSamples > 8
      ? THREE.MathUtils.clamp(rearDeckMinZ + carLen * 0.040, -carLen * 0.455, -carLen * 0.375)
      : -carLen * 0.43;
  const measuredDeckSpan =
    rearDeckSamples > 8 && rearDeckMaxX > rearDeckMinX
      ? (rearDeckMaxX - rearDeckMinX) * 1.45
      : carWidth * 0.78;
  const trunkWidth = THREE.MathUtils.clamp(measuredDeckSpan, carWidth * 0.60, carWidth * 0.88);
  // Cap GT Pro Dual Wing strictly proportional to roofline so it never towers ~2x above the car
  const maxWingAboveDeck = THREE.MathUtils.clamp(carHeight * 0.94 - deckY, carHeight * 0.11, carHeight * 0.19);
  spoilerAnchor.position.set(0, deckY, deckZ);
  assemblyRoot.add(spoilerAnchor);

  const normalizeWingUvs = (geo, span) => {
    const uv = geo?.attributes?.uv;
    if (!uv || !(span > 1e-6)) return;
    const inv = 1.0 / span;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * inv, uv.getY(i) * inv);
    }
    uv.needsUpdate = true;
  };

  const wingCarbonTex = getCarbonTextures();
  const carbonWingMat = new THREE.MeshPhysicalMaterial({
    name: 'Spoiler_CarbonFiber',
    color: new THREE.Color(0x22262e),
    map: wingCarbonTex.albedo,
    normalMap: wingCarbonTex.normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: wingCarbonTex.roughness,
    metalness: 0.16,
    roughness: 0.44,
    clearcoat: 0.62,
    clearcoatRoughness: 0.11,
    envMapIntensity: 0.70,
    side: THREE.DoubleSide,
  });
  const billetStrutMat = new THREE.MeshPhysicalMaterial({
    name: 'Spoiler_BilletAluminum',
    color: new THREE.Color(0x2d333d),
    metalness: 0.86,
    roughness: 0.26,
    clearcoat: 0.7,
    envMapIntensity: 1.35,
    side: THREE.DoubleSide,
  });
  const wingAccentMat = new THREE.MeshStandardMaterial({
    name: 'Spoiler_AeroAccent',
    color: new THREE.Color(0x1f242d),
    metalness: 0.65,
    roughness: 0.28,
  });
  carbonWingMat.userData.carZone = 'ignore';
  billetStrutMat.userData.carZone = 'ignore';
  wingAccentMat.userData.carZone = 'ignore';
  ownedMaterials.push(carbonWingMat, billetStrutMat, wingAccentMat);

  // --- SPOILER 1: CARBON LIP WING (Sleek Curved Trunk-Mounted Ducktail Lip, zero uprights) ---
  const spoiler1Group = new THREE.Group();
  spoiler1Group.name = 'Spoiler1_CarbonLipWing';
  spoiler1Group.userData.carZone = 'ignore';
  const lipWidth = Math.min(carWidth * 0.68, trunkWidth * 0.88);
  const lipHeight = carHeight * 0.044;
  const lipShape = new THREE.Shape();
  lipShape.moveTo(0, 0);
  lipShape.lineTo(carLen * 0.036, 0);
  lipShape.quadraticCurveTo(carLen * 0.015, lipHeight * 0.72, -carLen * 0.028, lipHeight);
  lipShape.lineTo(-carLen * 0.034, lipHeight * 0.76);
  lipShape.quadraticCurveTo(-carLen * 0.008, lipHeight * 0.28, 0, 0);

  const lipGeo = new THREE.ExtrudeGeometry(lipShape, {
    depth: lipWidth,
    bevelEnabled: true,
    bevelThickness: carWidth * 0.005,
    bevelSize: carHeight * 0.003,
    bevelSegments: 2,
    curveSegments: 12,
  });
  // Extrude runs along +Z; rotate so extrusion spans X width, profile X runs along Z, profile Y stays up
  lipGeo.translate(0, 0, -lipWidth * 0.5);
  lipGeo.rotateY(-Math.PI / 2);
  normalizeWingUvs(lipGeo, lipWidth * 0.32);
  const lipMesh = new THREE.Mesh(lipGeo, carbonWingMat);
  lipMesh.name = 'Spoiler1_CarbonLipBlade';
  lipMesh.userData.carZone = 'ignore';
  lipMesh.castShadow = true;
  spoiler1Group.add(lipMesh);
  ownedGeometries.push(lipGeo);

  // Subtle corner gurney winglets on left & right ends of Carbon Lip Wing
  const lipCapGeo = new THREE.BoxGeometry(carWidth * 0.008, lipHeight * 0.54, carLen * 0.056);
  ownedGeometries.push(lipCapGeo);
  for (const sgn of [-1, 1]) {
    const cap = new THREE.Mesh(lipCapGeo, carbonWingMat);
    cap.name = `Spoiler1_CarbonLipCap_${sgn < 0 ? 'L' : 'R'}`;
    cap.userData.carZone = 'ignore';
    cap.position.set(sgn * (lipWidth * 0.5 + carWidth * 0.002), lipHeight * 0.44, -carLen * 0.005);
    cap.rotation.x = 0.22;
    spoiler1Group.add(cap);
  }
  spoiler1Group.visible = false;
  spoilerAnchor.add(spoiler1Group);

  // --- SPOILER 2: GT PRO DUAL WING (Low, Sharp Swan-Neck GT3 Proportions) ---
  const spoiler2Group = new THREE.Group();
  spoiler2Group.name = 'Spoiler2_GTProDualWing';
  spoiler2Group.userData.carZone = 'ignore';
  const gtSpan = Math.min(carWidth * 0.76, trunkWidth * 0.98);
  const gtHeight = maxWingAboveDeck * 0.78;

  // Swan-neck upright pylon profile (ExtrudeGeometry)
  const strutShape = new THREE.Shape();
  strutShape.moveTo(0, -carHeight * 0.04);
  strutShape.lineTo(carLen * 0.036, -carHeight * 0.04);
  strutShape.quadraticCurveTo(carLen * 0.012, gtHeight * 0.54, -carLen * 0.010, gtHeight * 0.96);
  strutShape.lineTo(-carLen * 0.032, gtHeight * 0.92);
  strutShape.quadraticCurveTo(-carLen * 0.012, gtHeight * 0.44, 0, -carHeight * 0.04);
  const strutGeo = new THREE.ExtrudeGeometry(strutShape, {
    depth: carWidth * 0.018,
    bevelEnabled: true,
    bevelThickness: carWidth * 0.003,
    bevelSize: carWidth * 0.002,
    bevelSegments: 2,
  });
  strutGeo.translate(0, 0, -carWidth * 0.009);
  strutGeo.rotateY(-Math.PI / 2);
  ownedGeometries.push(strutGeo);

  for (const sgn of [-1, 1]) {
    const strut = new THREE.Mesh(strutGeo, billetStrutMat);
    strut.name = `Spoiler2_Strut_${sgn < 0 ? 'L' : 'R'}`;
    strut.userData.carZone = 'ignore';
    strut.position.set(sgn * Math.min(carWidth * 0.21, gtSpan * 0.24), 0, 0);
    strut.castShadow = true;
    spoiler2Group.add(strut);
  }

  // Lower main NACA airfoil blade (ExtrudeGeometry)
  const mainBladeShape = new THREE.Shape();
  mainBladeShape.moveTo(carLen * 0.044, 0.0);
  mainBladeShape.quadraticCurveTo(carLen * 0.008, carHeight * 0.022, -carLen * 0.044, carHeight * 0.020);
  mainBladeShape.lineTo(-carLen * 0.046, carHeight * 0.008);
  mainBladeShape.quadraticCurveTo(carLen * 0.004, -carHeight * 0.006, carLen * 0.044, 0.0);
  const mainBladeGeo = new THREE.ExtrudeGeometry(mainBladeShape, {
    depth: gtSpan,
    bevelEnabled: true,
    bevelThickness: carWidth * 0.006,
    bevelSize: carHeight * 0.003,
    bevelSegments: 2,
    curveSegments: 10,
  });
  mainBladeGeo.translate(0, 0, -gtSpan * 0.5);
  mainBladeGeo.rotateY(-Math.PI / 2);
  normalizeWingUvs(mainBladeGeo, gtSpan * 0.30);
  const mainBlade = new THREE.Mesh(mainBladeGeo, carbonWingMat);
  mainBlade.name = 'Spoiler2_MainBlade';
  mainBlade.userData.carZone = 'ignore';
  mainBlade.position.set(0, gtHeight * 0.80, -carLen * 0.012);
  mainBlade.castShadow = true;
  spoiler2Group.add(mainBlade);
  ownedGeometries.push(mainBladeGeo);

  // Upper high-downforce secondary flap blade (ExtrudeGeometry)
  const upperFlapShape = new THREE.Shape();
  upperFlapShape.moveTo(carLen * 0.028, 0.0);
  upperFlapShape.quadraticCurveTo(0, carHeight * 0.016, -carLen * 0.032, carHeight * 0.030);
  upperFlapShape.lineTo(-carLen * 0.034, carHeight * 0.020);
  upperFlapShape.quadraticCurveTo(0, carHeight * 0.003, carLen * 0.028, 0.0);
  const upperFlapGeo = new THREE.ExtrudeGeometry(upperFlapShape, {
    depth: gtSpan * 0.96,
    bevelEnabled: true,
    bevelThickness: carWidth * 0.004,
    bevelSize: carHeight * 0.002,
    bevelSegments: 2,
    curveSegments: 8,
  });
  upperFlapGeo.translate(0, 0, -(gtSpan * 0.96) * 0.5);
  upperFlapGeo.rotateY(-Math.PI / 2);
  normalizeWingUvs(upperFlapGeo, gtSpan * 0.30);
  const upperFlap = new THREE.Mesh(upperFlapGeo, carbonWingMat);
  upperFlap.name = 'Spoiler2_UpperFlap';
  upperFlap.userData.carZone = 'ignore';
  upperFlap.position.set(0, gtHeight * 0.96, -carLen * 0.034);
  upperFlap.castShadow = true;
  spoiler2Group.add(upperFlap);

  const upperTrimGeo = new THREE.BoxGeometry(gtSpan * 0.94, carHeight * 0.008, carLen * 0.008);
  const upperTrim = new THREE.Mesh(upperTrimGeo, billetStrutMat);
  upperTrim.name = 'Spoiler2_UpperTrim';
  upperTrim.userData.carZone = 'ignore';
  upperTrim.position.set(0, gtHeight * 0.96 + carHeight * 0.026, -carLen * 0.064);
  spoiler2Group.add(upperTrim);
  ownedGeometries.push(upperFlapGeo, upperTrimGeo);

  // Sculpted motorsport GT endplates sized cleanly to wing chord
  const endplateShape = new THREE.Shape();
  endplateShape.moveTo(carLen * 0.052, -carHeight * 0.042);
  endplateShape.lineTo(carLen * 0.042, carHeight * 0.058);
  endplateShape.lineTo(-carLen * 0.056, carHeight * 0.088);
  endplateShape.lineTo(-carLen * 0.064, -carHeight * 0.036);
  endplateShape.closePath();
  const endplateGeo = new THREE.ExtrudeGeometry(endplateShape, {
    depth: carWidth * 0.012,
    bevelEnabled: true,
    bevelThickness: carWidth * 0.002,
    bevelSize: carWidth * 0.002,
    bevelSegments: 2,
  });
  endplateGeo.translate(0, 0, -carWidth * 0.006);
  endplateGeo.rotateY(-Math.PI / 2);
  normalizeWingUvs(endplateGeo, carLen * 0.14);
  const endAccentGeo = new THREE.BoxGeometry(carWidth * 0.014, carHeight * 0.014, carLen * 0.088);
  ownedGeometries.push(endplateGeo, endAccentGeo);

  for (const sgn of [-1, 1]) {
    const ep = new THREE.Mesh(endplateGeo, carbonWingMat);
    ep.name = `Spoiler2_Endplate_${sgn < 0 ? 'L' : 'R'}`;
    ep.userData.carZone = 'ignore';
    ep.position.set(sgn * (gtSpan * 0.5 + carWidth * 0.006), gtHeight * 0.86, -carLen * 0.018);
    spoiler2Group.add(ep);
    const accent = new THREE.Mesh(endAccentGeo, wingAccentMat);
    accent.name = `Spoiler2_EndAccent_${sgn < 0 ? 'L' : 'R'}`;
    accent.userData.carZone = 'ignore';
    accent.position.set(sgn * (gtSpan * 0.5 + carWidth * 0.009), gtHeight * 0.90, -carLen * 0.020);
    accent.rotation.x = 0.18;
    spoiler2Group.add(accent);
  }
  spoiler2Group.visible = false;
  spoilerAnchor.add(spoiler2Group);

  // ---------------------------------------------------------------------------
  // EXHAUST SOCKETS & SLEEK FLUSH TITANIUM NOZZLE RINGS (Fused to real diffuser)
  // ---------------------------------------------------------------------------
  const exhaustBaseZFallback =
    rearDiffuserMinZ < Infinity
      ? Math.max(-carLen * 0.488, rearDiffuserMinZ + carLen * 0.022)
      : -carLen * 0.456;
  const exhaustBaseYFallback = Math.max(0.00058, carHeight * 0.145);
  const exhaustOffsetXFallback = carWidth * 0.205;

  const hasTwinMeasuredExhaust = exhaustLeftQuad.count >= 4 && exhaustRightQuad.count >= 4;
  const hasCenterMeasuredExhaust = !hasTwinMeasuredExhaust && (exhaustLeftQuad.count + exhaustRightQuad.count) >= 4;
  const hasMeasuredExhaust = hasTwinMeasuredExhaust || hasCenterMeasuredExhaust;
  // Per-car verified diffuser/exhaust ratio fallbacks (relative to carWidth, carHeight, carLen)
  const EXHAUST_LAYOUT_OVERRIDES = {
    mclaren_p1_gtr: { mode: 'center', spreadX: 0.045, yFrac: 0.44, zFrac: -0.465 },
    porsche_911: { mode: 'center', spreadX: 0.055, yFrac: 0.21, zFrac: -0.468 },
    lamborghini_aventador: { mode: 'center', spreadX: 0.075, yFrac: 0.23, zFrac: -0.465 },
    solstice_ie: { mode: 'center', spreadX: 0.06, yFrac: 0.36, zFrac: -0.462 },
    valkyr_aero: { mode: 'center', spreadX: 0.05, yFrac: 0.34, zFrac: -0.455 },
    v12_goblin: { mode: 'twin', spreadX: 0.16, yFrac: 0.20, zFrac: -0.462 },
    lemans_proto: { mode: 'twin', spreadX: 0.13, yFrac: 0.24, zFrac: -0.460 },
    scion_gt: { mode: 'twin', spreadX: 0.26, yFrac: 0.19, zFrac: -0.468 },
    ferrari: { mode: 'twin', spreadX: 0.24, yFrac: 0.20, zFrac: -0.465 },
    silver_arrow: { mode: 'twin', spreadX: 0.23, yFrac: 0.19, zFrac: -0.462 },
    apex_g82: { mode: 'twin', spreadX: 0.21, yFrac: 0.17, zFrac: -0.464 },
    razor_f82: { mode: 'twin', spreadX: 0.21, yFrac: 0.17, zFrac: -0.464 },
    chevelle_ss: { mode: 'twin', spreadX: 0.24, yFrac: 0.15, zFrac: -0.466 },
  };
  const layoutOv = EXHAUST_LAYOUT_OVERRIDES[key] || null;
  const exhaustSockets = hasTwinMeasuredExhaust
    ? [
        {
          x: (exhaustLeftQuad.minX + exhaustLeftQuad.maxX) * 0.5,
          y: THREE.MathUtils.clamp((exhaustLeftQuad.minY + exhaustLeftQuad.maxY) * 0.5, carHeight * 0.07, carHeight * 0.58),
          z: Math.min(-carLen * 0.34, exhaustLeftQuad.minZ + carLen * 0.016),
        },
        {
          x: (exhaustRightQuad.minX + exhaustRightQuad.maxX) * 0.5,
          y: THREE.MathUtils.clamp((exhaustRightQuad.minY + exhaustRightQuad.maxY) * 0.5, carHeight * 0.07, carHeight * 0.58),
          z: Math.min(-carLen * 0.34, exhaustRightQuad.minZ + carLen * 0.016),
        },
      ]
    : hasCenterMeasuredExhaust
      ? (() => {
          const cq = exhaustLeftQuad.count >= exhaustRightQuad.count ? exhaustLeftQuad : exhaustRightQuad;
          const cx = (cq.minX + cq.maxX) * 0.5;
          const cy = THREE.MathUtils.clamp((cq.minY + cq.maxY) * 0.5, carHeight * 0.07, carHeight * 0.58);
          const cz = Math.min(-carLen * 0.34, cq.minZ + carLen * 0.016);
          const spread = Math.max(carWidth * 0.032, Math.min(carWidth * 0.07, (cq.maxX - cq.minX) * 0.30));
          return [
            { x: cx - spread, y: cy, z: cz },
            { x: cx + spread, y: cy, z: cz },
          ];
        })()
      : layoutOv
        ? [
            { x: -carWidth * layoutOv.spreadX, y: carHeight * layoutOv.yFrac, z: carLen * layoutOv.zFrac },
            { x: carWidth * layoutOv.spreadX, y: carHeight * layoutOv.yFrac, z: carLen * layoutOv.zFrac },
          ]
        : [
            { x: -exhaustOffsetXFallback, y: exhaustBaseYFallback, z: exhaustBaseZFallback },
            { x: exhaustOffsetXFallback, y: exhaustBaseYFallback, z: exhaustBaseZFallback },
          ];
  const exhaustOffsetX = Math.max(Math.abs(exhaustSockets[0].x), Math.abs(exhaustSockets[1].x));
  const exhaustBaseY = (exhaustSockets[0].y + exhaustSockets[1].y) * 0.5;
  const exhaustBaseZ = (exhaustSockets[0].z + exhaustSockets[1].z) * 0.5;

  const exhaustMountGroup = new THREE.Group();
  exhaustMountGroup.name = 'UpgradeExhaustSystem';
  exhaustMountGroup.userData.carZone = 'ignore';
  exhaustMountGroup.visible = Boolean(hasMeasuredExhaust && key !== 'razor_f82');
  assemblyRoot.add(exhaustMountGroup);

  // Mount live 3D rear number plate onto the center rear bumper fascia well above the lower diffuser tailpipes
  const plateW = Math.max(0.0024, carWidth * 0.255);
  const plateH = plateW * 0.3125;
  const rearPlateMesh = createRearLicensePlateMesh(plateW, plateH);
  const plateY = Math.max(0.00155, carHeight * 0.34);
  const plateZ =
    rearPlateMinZ < Infinity
      ? Math.max(-carLen * 0.514, rearPlateMinZ - 0.00010)
      : -carLen * 0.482 - 0.00012;
  rearPlateMesh.position.set(0, plateY, plateZ);
  assemblyRoot.add(rearPlateMesh);

  const exhaustBarrelMat = new THREE.MeshPhysicalMaterial({
    name: 'Upgrade_ExhaustBarrel',
    color: new THREE.Color(0x1e242e),
    metalness: 0.82,
    roughness: 0.34,
    envMapIntensity: 1.15,
  });
  exhaustBarrelMat.userData.carZone = 'ignore';
  const exhaustLipMat = new THREE.MeshPhysicalMaterial({
    name: 'Upgrade_ExhaustBurntTip',
    color: new THREE.Color(0x475569),
    metalness: 0.90,
    roughness: 0.22,
    envMapIntensity: 1.35,
  });
  exhaustLipMat.userData.carZone = 'ignore';
  const exhaustCavityMat = new THREE.MeshBasicMaterial({
    name: 'Upgrade_ExhaustCavity',
    color: new THREE.Color(0x050608),
  });
  exhaustCavityMat.userData.carZone = 'ignore';
  const nitroPlasmaGlowMat = new THREE.MeshBasicMaterial({
    name: 'Upgrade_NitroInnerPlasma',
    color: new THREE.Color(0x00f2fe),
    transparent: true,
    opacity: 0.0,
  });
  nitroPlasmaGlowMat.userData.carZone = 'ignore';
  const nitroPlasmaCoreMat = new THREE.MeshBasicMaterial({
    name: 'Upgrade_NitroInnerCore',
    color: new THREE.Color(0xe0faff),
    transparent: true,
    opacity: 0.0,
  });
  nitroPlasmaCoreMat.userData.carZone = 'ignore';
  ownedMaterials.push(
    exhaustBarrelMat,
    exhaustLipMat,
    exhaustCavityMat,
    nitroPlasmaGlowMat,
    nitroPlasmaCoreMat
  );

  const exhaustTipGroups = [];
  const nitroGlowMeshes = [];
  const nozzleOuterR = Math.max(0.00024, carWidth * 0.032);
  const nozzleTubeR = nozzleOuterR * 0.22;
  const nozzleRingGeo = new THREE.TorusGeometry(nozzleOuterR, nozzleTubeR, 8, 20);
  const nozzleCavityGeo = new THREE.CircleGeometry(nozzleOuterR * 0.88, 16);
  ownedGeometries.push(nozzleRingGeo, nozzleCavityGeo);
  for (let i = 0; i < exhaustSockets.length; i++) {
    const s = exhaustSockets[i];
    const tipGroup = new THREE.Group();
    tipGroup.name = `ExhaustNozzleBezel_${i}`;
    tipGroup.userData.carZone = 'ignore';
    tipGroup.position.set(s.x, s.y, s.z);
    const ringMesh = new THREE.Mesh(nozzleRingGeo, exhaustLipMat);
    ringMesh.name = `ExhaustNozzleRing_${i}`;
    ringMesh.userData.carZone = 'ignore';
    ringMesh.castShadow = false;
    ringMesh.receiveShadow = false;
    tipGroup.add(ringMesh);
    const cavityMesh = new THREE.Mesh(nozzleCavityGeo, exhaustCavityMat);
    cavityMesh.name = `ExhaustNozzleCavity_${i}`;
    cavityMesh.userData.carZone = 'ignore';
    cavityMesh.rotation.y = Math.PI;
    cavityMesh.position.z = nozzleTubeR * 0.45;
    cavityMesh.castShadow = false;
    cavityMesh.receiveShadow = false;
    tipGroup.add(cavityMesh);
    exhaustMountGroup.add(tipGroup);
    exhaustTipGroups.push(tipGroup);
  }
  const basePipeLen = Math.max(0.0006, carLen * 0.024);

  // Locate front/rear wheels & wrap each in an auto-centered steer + spin rig
  // (works even when Sketchfab models leave wheel node origin at [0,0,0]!)
  const wheelRecords = [];
  const frontSteerPivots = [];
  const wheelNames = cfg.wheelNodeNames || {};
  const explicitNames = new Set(
    Object.values(wheelNames)
      .filter(Boolean)
      .map((n) => n.toLowerCase())
  );

  const foundWheels = [];
  if (explicitNames.size > 0) {
    clonedScene.traverse((node) => {
      const low = (node.name || '').toLowerCase();
      if (explicitNames.has(low)) {
        foundWheels.push(node);
      }
    });
  }

  const flName = (wheelNames.fl || '').toLowerCase();
  const frName = (wheelNames.fr || '').toLowerCase();
  const _invParentMat = new THREE.Matrix4();
  const _wBox = new THREE.Box3();
  const _wCenterWorld = new THREE.Vector3();
  const _wCenterLocal = new THREE.Vector3();

  assemblyRoot.updateMatrixWorld(true);
  for (const wNode of foundWheels) {
    if (!wNode.parent) continue;
    const low = (wNode.name || '').toLowerCase();
    const isFront =
      (flName && low === flName) ||
      (frName && low === frName) ||
      low.includes('_fl') ||
      low.includes('_fr') ||
      low.includes('front');

    // Compute true geometric center of the wheel in parent local coordinates
    _wBox.setFromObject(wNode);
    if (_wBox.isEmpty()) continue;
    _wBox.getCenter(_wCenterWorld);
    _invParentMat.copy(wNode.parent.matrixWorld).invert();
    _wCenterLocal.copy(_wCenterWorld).applyMatrix4(_invParentMat);

    const steerPivot = new THREE.Group();
    steerPivot.name = `${wNode.name}_SteerPivot`;
    steerPivot.position.copy(_wCenterLocal);

    const spinPivot = new THREE.Group();
    spinPivot.name = `${wNode.name}_SpinPivot`;
    steerPivot.add(spinPivot);

    wNode.parent.add(steerPivot);
    wNode.position.sub(_wCenterLocal);
    spinPivot.add(wNode);

    wheelRecords.push({
      spinPivot,
      steerPivot,
      isFront,
      baseSteerPosX: _wCenterLocal.x,
      sideSign: _wCenterLocal.x >= 0 ? 1 : -1,
    });
    if (isFront) {
      frontSteerPivots.push(steerPivot);
    }
  }

  let steeringWheelNode = null;
  let steeringWheelBaseZ = 0;
  if (cfg.steeringWheelNodeName) {
    steeringWheelNode = clonedScene.getObjectByName(cfg.steeringWheelNodeName) || null;
    if (steeringWheelNode) {
      steeringWheelBaseZ = steeringWheelNode.rotation.z;
    }
  }

  let wheelRotX = 0;
  let currentSteerY = 0;
  let brakeHeat = 0;
  let activeRimId = 'rim0';
  let activeSpoilerId = 'spoiler0';
  let activeUpgrades = { engine: 1, turbo: 1, tires: 1, nitro: 1 };
  const wheelRadius = Math.max(0.0011, 0.35 * scaleY);
  const wheelSpinAxis =
    cfg.wheelSpinAxis || (Math.abs(Math.sin(cfg.yawOffsetRad ?? 0)) > 0.5 ? 'z' : 'x');
  const spinSign =
    typeof cfg.wheelSpinSign === 'number'
      ? cfg.wheelSpinSign
      : Math.abs(Math.cos(cfg.yawOffsetRad ?? 0)) > 0.5 && Math.cos(cfg.yawOffsetRad ?? 0) < 0
        ? -1
        : 1;

  function spinWheels(distDelta) {
    if (Math.abs(distDelta) < 1e-7) return;
    const angleDelta = (distDelta / wheelRadius) * spinSign;
    wheelRotX = (wheelRotX + angleDelta) % (Math.PI * 200);
    if (wheelSpinAxis === 'z') {
      for (let i = 0; i < wheelRecords.length; i++) {
        wheelRecords[i].spinPivot.rotation.z = wheelRotX;
      }
    } else {
      for (let i = 0; i < wheelRecords.length; i++) {
        wheelRecords[i].spinPivot.rotation.x = wheelRotX;
      }
    }
    const customAngle = distDelta / wheelRadius;
    for (let i = 0; i < rimSpinPivots.length; i++) {
      rimSpinPivots[i].rotation.x = (rimSpinPivots[i].rotation.x + customAngle) % (Math.PI * 200);
    }
  }

  function steerFrontWheels(angleRad) {
    const clamped = THREE.MathUtils.clamp(angleRad, -0.46, 0.46);
    currentSteerY = THREE.MathUtils.lerp(currentSteerY, clamped, 0.35);
    for (let i = 0; i < frontSteerPivots.length; i++) {
      frontSteerPivots[i].rotation.y = currentSteerY;
    }
    // Only steer aftermarket rim overlays when the GLB actually exposes separate steerable wheel nodes;
    // otherwise custom rims would pivot out of fused static tyres.
    const rimAngle = frontSteerPivots.length > 0 ? currentSteerY : 0;
    for (let i = 0; i < rimSteerPivots.length; i++) {
      rimSteerPivots[i].rotation.y = rimAngle;
    }
    if (steeringWheelNode) {
      steeringWheelNode.rotation.z = steeringWheelBaseZ - currentSteerY * 2.2;
    }
  }

  function setPaint(hex, finishSpec = null) {
    const hasHex = hex !== null && hex !== undefined && hex !== '';
    assemblyRoot.userData.__hasCustomPaint = hasHex;
    for (let i = 0; i < bodyMaterials.length; i++) {
      const m = bodyMaterials[i];
      const prevMap = m.map;
      const prevNormal = m.normalMap;
      const prevIrid = (m.iridescence || 0) > 0;
      const prevCc = (m.clearcoat || 0) > 0;

      if (!hasHex) {
        if (m.userData?.preserveStockLivery && (m.userData?.origMap || m.userData?.hasIridescentPreset)) {
          m.map = m.userData.origMap || null;
          m.color.set(0xffffff);
          m.metalness = m.userData.hasIridescentPreset ? 0.56 : paintMetalness;
          m.roughness = m.userData.hasIridescentPreset ? 0.18 : paintRoughness;
          m.clearcoat = m.userData.stockClearcoat ?? paintClearcoat;
          m.clearcoatRoughness = m.userData.stockClearcoatRoughness ?? paintClearcoatRoughness;
          m.envMapIntensity = m.userData.stockEnvMapIntensity ?? 1.12;
          m.iridescence = m.userData.hasIridescentPreset ? 0.38 : 0.0;
          if (m.userData.uUseStockLivery) m.userData.uUseStockLivery.value = 1.0;
        } else {
          m.map = null;
          if (cfg.useCatalogColorAsStock && cfg.defaultPaintHex) {
            m.color.set(cfg.defaultPaintHex);
          } else if (m.userData?.originalColor) {
            m.color.copy(m.userData.originalColor);
          } else {
            m.color.set(cfg.defaultPaintHex || '#c80828');
          }
          let defLuma = m.color.r * 0.2126 + m.color.g * 0.7152 + m.color.b * 0.0722;
          if (defLuma > 0.62) {
            const targetLuma = 0.62 + (defLuma - 0.62) * 0.42;
            m.color.multiplyScalar(targetLuma / defLuma);
            defLuma = targetLuma;
          } else if (defLuma > 0.0005 && defLuma < 0.032) {
            const liftFloor = 0.022 + defLuma * 0.35;
            m.color.multiplyScalar(liftFloor / defLuma);
            defLuma = liftFloor;
          }
          m.metalness = defLuma > 0.52 ? paintMetalness * 0.55 : paintMetalness;
          m.roughness = defLuma > 0.52 ? Math.max(paintRoughness, 0.22) : paintRoughness;
          m.clearcoat = m.userData?.stockClearcoat ?? paintClearcoat;
          m.clearcoatRoughness = m.userData?.stockClearcoatRoughness ?? paintClearcoatRoughness;
          m.envMapIntensity = m.userData?.stockEnvMapIntensity ?? (cfg.paintEnvMapIntensity ?? 1.14);
          m.iridescence = 0.0;
          m.iridescenceIOR = 1.5;
          if (m.userData?.uUseStockLivery) m.userData.uUseStockLivery.value = 0.0;
        }
      } else {
        // Apply Phase 1B LibreCorsa automotive clearcoat + bright/dark-albedo calibration on painted body panels
        m.map = null;
        m.color.set(hex);
        let luma = m.color.r * 0.2126 + m.color.g * 0.7152 + m.color.b * 0.0722;
        if (luma > 0.62) {
          const targetLuma = 0.62 + (luma - 0.62) * 0.42;
          m.color.multiplyScalar(targetLuma / luma);
          luma = targetLuma;
        } else if (luma > 0.0005 && luma < 0.032) {
          const liftFloor = 0.022 + luma * 0.35;
          m.color.multiplyScalar(liftFloor / luma);
          luma = liftFloor;
        }
        const lumaEnvDamp = THREE.MathUtils.lerp(1.24, 0.76, THREE.MathUtils.smoothstep(luma, 0.06, 0.68));
        const resolvedFinish = resolveGaragePaintFinish(finishSpec);
        m.clearcoat = resolvedFinish.clearcoat;
        m.clearcoatRoughness = resolvedFinish.clearcoatRoughness;
        m.roughness = luma > 0.52 ? Math.max(resolvedFinish.roughness, 0.22) : resolvedFinish.roughness;
        m.metalness = luma > 0.52 ? resolvedFinish.metalness * 0.55 : resolvedFinish.metalness;
        m.iridescence = resolvedFinish.iridescence ?? 0.0;
        m.iridescenceIOR = resolvedFinish.iridescenceIOR ?? 1.5;
        m.envMapIntensity = resolvedFinish.envMapIntensity * lumaEnvDamp;
        tagPaintDetail(m, {
          flake: resolvedFinish.flake ?? 0.18,
          peel: resolvedFinish.peel ?? 0.05,
        });
        if (m.userData?.uUseStockLivery) {
          m.userData.uUseStockLivery.value = 0.0;
        }
      }

      // Only trigger shader recompile when a define-affecting feature actually changed!
      const nextIrid = (m.iridescence || 0) > 0;
      const nextCc = (m.clearcoat || 0) > 0;
      if (
        Boolean(prevMap) !== Boolean(m.map) ||
        Boolean(prevNormal) !== Boolean(m.normalMap) ||
        prevIrid !== nextIrid ||
        prevCc !== nextCc
      ) {
        m.needsUpdate = true;
      }
    }
  }

  function setRim(rimId = 'rim0') {
    activeRimId = rimId || 'rim0';
    const showUpgradeCaliper = activeRimId !== 'rim0' || (activeUpgrades?.tires || 1) >= 2;
    for (let i = 0; i < customRimSlots.length; i++) {
      const slot = customRimSlots[i];
      slot.variants.rim1.visible = activeRimId === 'rim1';
      slot.variants.rim2.visible = activeRimId === 'rim2';
      slot.variants.rim3.visible = activeRimId === 'rim3';
      if (slot.caliperMesh) {
        slot.caliperMesh.visible = showUpgradeCaliper;
      }
    }
    // Keep stock Kaiju crimson pinstripe visible on Stock 6-Spoke (rim0); hide on custom swaps so lips don't clash
    for (let i = 0; i < kaijuRedRimRings.length; i++) {
      kaijuRedRimRings[i].visible = activeRimId === 'rim0';
    }
  }

  let activeRimFinish = 'stock';
  function setRimFinish(finishId = 'stock', bodyHex = null) {
    activeRimFinish = finishId || 'stock';
    if (activeRimFinish === 'stock') {
      // Restore each custom rim's authentic signature finish (24K Gold stays gold, Titanium stays silver!)
      if (rimNeonBladeMat) {
        rimNeonBladeMat.color.setHex(0x222a38);
        rimNeonBladeMat.metalness = 0.85;
        rimNeonBladeMat.roughness = 0.20;
        rimNeonBladeMat.envMapIntensity = 1.35;
      }
      if (rimGoldMeshMat) {
        rimGoldMeshMat.color.setHex(0xfbbf24);
        rimGoldMeshMat.metalness = 0.88;
        rimGoldMeshMat.roughness = 0.20;
        rimGoldMeshMat.envMapIntensity = 1.95;
      }
      if (rimGoldBarrelMat) {
        rimGoldBarrelMat.color.setHex(0xfef08a);
        rimGoldBarrelMat.metalness = 0.92;
        rimGoldBarrelMat.roughness = 0.14;
        rimGoldBarrelMat.envMapIntensity = 2.1;
      }
      if (rimTitaniumMat) {
        rimTitaniumMat.color.setHex(0xe2e8f0);
        rimTitaniumMat.metalness = 0.90;
        rimTitaniumMat.roughness = 0.20;
        rimTitaniumMat.envMapIntensity = 1.9;
      }
      if (rimTitaniumCenterMat) {
        rimTitaniumCenterMat.color.setHex(0x334155);
        rimTitaniumCenterMat.metalness = 0.85;
        rimTitaniumCenterMat.roughness = 0.24;
        rimTitaniumCenterMat.envMapIntensity = 1.3;
      }
      return;
    }

    const presets = {
      chrome: { color: 0xf8fafc, hub: 0xd1dae6, metalness: 1.0, roughness: 0.07, envMapIntensity: 2.55 },
      bronze: { color: 0xc98a42, hub: 0x7c5024, metalness: 0.90, roughness: 0.22, envMapIntensity: 1.95 },
      gunmetal: { color: 0x5a6575, hub: 0x2c3440, metalness: 0.90, roughness: 0.26, envMapIntensity: 1.65 },
      satin_black: { color: 0x1f242c, hub: 0x14181e, metalness: 0.72, roughness: 0.42, envMapIntensity: 0.95 },
    };
    const isMatched = activeRimFinish === 'body_matched' && Boolean(bodyHex);
    const p = presets[activeRimFinish] || presets.gunmetal;
    const targetPrimary = isMatched ? new THREE.Color(bodyHex) : new THREE.Color(p.color);
    const targetHub = isMatched ? targetPrimary.clone().multiplyScalar(0.55) : new THREE.Color(p.hub);
    const metalness = isMatched ? 0.55 : p.metalness;
    const roughness = isMatched ? 0.16 : p.roughness;
    const envMapIntensity = isMatched ? 1.48 : p.envMapIntensity;

    // Update all swapped custom rim face/barrel/spoke materials IN PLACE (zero shader recompile!)
    // Intentionally leave rimBackingMat dark and rimNeonGlowMat glowing cyan.
    const primaryMats = [rimNeonBladeMat, rimGoldMeshMat, rimGoldBarrelMat, rimTitaniumMat];
    for (let i = 0; i < primaryMats.length; i++) {
      const m = primaryMats[i];
      if (!m) continue;
      m.color.copy(targetPrimary);
      m.metalness = metalness;
      m.roughness = roughness;
      m.envMapIntensity = envMapIntensity;
    }
    if (rimTitaniumCenterMat) {
      rimTitaniumCenterMat.color.copy(targetHub);
      rimTitaniumCenterMat.metalness = metalness;
      rimTitaniumCenterMat.roughness = Math.min(0.6, roughness + 0.06);
      rimTitaniumCenterMat.envMapIntensity = envMapIntensity * 0.9;
    }
  }

  function setSpoiler(spoilerId = 'spoiler0') {
    activeSpoilerId = spoilerId || 'spoiler0';
    spoiler1Group.visible = activeSpoilerId === 'spoiler1';
    spoiler2Group.visible = activeSpoilerId === 'spoiler2';
  }

  function setUpgrades(levels = null) {
    const eng = THREE.MathUtils.clamp(levels?.engine ?? 1, 1, 5);
    const trb = THREE.MathUtils.clamp(levels?.turbo ?? 1, 1, 5);
    const tir = THREE.MathUtils.clamp(levels?.tires ?? 1, 1, 5);
    const nit = THREE.MathUtils.clamp(levels?.nitro ?? 1, 1, 5);
    activeUpgrades = { engine: eng, turbo: trb, tires: tir, nitro: nit };

    // 1. TIRES (Lv.1 -> Lv.5): Subtle street-clean widening kept strictly inside wheel arches (zero fender poke or floor slice)
    const tireSteps = tir - 1; // 0..4
    const tireWideScaleX = 1.0 + tireSteps * 0.025; // 1.0 -> 1.10
    const tireOutwardShift = tireSteps * carWidth * 0.002;

    for (let i = 0; i < wheelRecords.length; i++) {
      const rec = wheelRecords[i];
      rec.spinPivot.scale.set(tireWideScaleX, 1.0, 1.0);
    }
    const showUpgradeCaliper = tir >= 2 || activeRimId !== 'rim0';
    for (let i = 0; i < customRimSlots.length; i++) {
      const slot = customRimSlots[i];
      slot.steerGrp.position.x = slot.baseOuterX + slot.sideSign * tireOutwardShift;
      if (slot.caliperMesh) {
        slot.caliperMesh.visible = showUpgradeCaliper;
      }
      // Keep procedural outer shoulder ring disabled on fused-wheel GLBs (prevents floating tyre torus outside fenders)
      const showRing = tir >= 2 && wheelRecords.length > 0;
      slot.wideTireRing.visible = showRing;
      if (showRing) {
        const ringWidthScale = 0.35 + tireSteps * 0.06;
        const tr = slot.tireRadius || 0.0022;
        slot.wideTireRing.scale.set(
          tr * ringWidthScale,
          tr * 0.95,
          tr * 0.95
        );
      }
    }

    // Brake caliper metallic progression: Stock matte -> Anodized Red -> Crimson -> Forged Gold -> Carbon-Ceramic Gold-Titanium
    const caliperPresets = [
      { hex: 0x334155, metalness: 0.38, roughness: 0.56, clearcoat: 0.25 },
      { hex: 0xdc2626, metalness: 0.68, roughness: 0.26, clearcoat: 0.78 },
      { hex: 0xef4444, metalness: 0.80, roughness: 0.18, clearcoat: 0.90 },
      { hex: 0xf59e0b, metalness: 0.90, roughness: 0.14, clearcoat: 0.95 },
      { hex: 0xfde047, metalness: 0.96, roughness: 0.10, clearcoat: 1.0 },
    ];
    const cal = caliperPresets[tireSteps] || caliperPresets[0];
    upgradeCaliperMat.color.setHex(cal.hex);
    upgradeCaliperMat.metalness = cal.metalness;
    upgradeCaliperMat.roughness = cal.roughness;
    upgradeCaliperMat.clearcoat = cal.clearcoat;
    // Keep brakeRotorMatchers caliper/rotor materials excluded from paint overrides (original 0x050505 in both modes)
    for (let i = 0; i < rotorMaterials.length; i++) {
      const rm = rotorMaterials[i];
      if (!rm.map && rm.color) {
        rm.color.setHex(0x050505);
      }
    }

    // 2. ENGINE & TURBO (Lv.1 -> Lv.5): Enlarge & polish twin exhaust tips into titanium/chrome + vent metallic sheen
    const powerNorm = ((eng - 1) + (trb - 1)) / 8.0; // 0.0 .. 1.0
    const tipRadiusScale = 1.0 + powerNorm * 0.44;
    const tipLengthScale = 1.0 + powerNorm * 0.36;
    for (let i = 0; i < exhaustTipGroups.length; i++) {
      exhaustTipGroups[i].scale.set(tipRadiusScale, tipRadiusScale, tipLengthScale);
    }

    const prevBarrelIrid = (exhaustBarrelMat.iridescence || 0) > 0;
    const prevLipIrid = (exhaustLipMat.iridescence || 0) > 0;
    if (powerNorm < 0.25) {
      exhaustBarrelMat.color.setHex(0x475569);
      exhaustBarrelMat.metalness = 0.74;
      exhaustBarrelMat.roughness = 0.38;
      exhaustBarrelMat.iridescence = 0.0;
      exhaustLipMat.color.setHex(0x64748b);
      exhaustLipMat.iridescence = 0.0;
    } else if (powerNorm < 0.62) {
      // Polished stainless chrome
      exhaustBarrelMat.color.setHex(0xcbd5e1);
      exhaustBarrelMat.metalness = 0.92;
      exhaustBarrelMat.roughness = 0.16;
      exhaustBarrelMat.iridescence = 0.15;
      exhaustLipMat.color.setHex(0xe2e8f0);
      exhaustLipMat.iridescence = 0.35;
    } else {
      // Forged burnt-tip titanium
      exhaustBarrelMat.color.setHex(0xe2e8f0);
      exhaustBarrelMat.metalness = 0.96;
      exhaustBarrelMat.roughness = 0.10;
      exhaustBarrelMat.iridescence = 0.55;
      exhaustLipMat.color.setHex(0x93c5fd);
      exhaustLipMat.metalness = 0.98;
      exhaustLipMat.roughness = 0.08;
      exhaustLipMat.iridescence = 0.92;
    }
    if (prevBarrelIrid !== (exhaustBarrelMat.iridescence > 0)) exhaustBarrelMat.needsUpdate = true;
    if (prevLipIrid !== (exhaustLipMat.iridescence > 0)) exhaustLipMat.needsUpdate = true;

    // Subtle metallic sheen boost on hood vents & carbon aero trim
    for (let i = 0; i < trimVentMaterials.length; i++) {
      const tm = trimVentMaterials[i];
      const baseM = tm.userData?.baseMetalness ?? 0.28;
      const baseR = tm.userData?.baseRoughness ?? 0.44;
      const baseEnv = tm.userData?.baseEnvMapIntensity ?? 0.72;
      tm.metalness = Math.min(0.86, baseM + powerNorm * 0.36);
      tm.roughness = Math.max(0.14, baseR - powerNorm * 0.16);
      tm.envMapIntensity = baseEnv + powerNorm * 0.45;
    }

    // 3. NITRO (Lv.1 -> Lv.5): Inner blue-cyan plasma glow inside twin exhaust tips
    const nitroSteps = nit - 1; // 0..4
    const showPlasma = nitroSteps > 0;
    const plasmaScale = 0.72 + nitroSteps * 0.11;
    nitroPlasmaGlowMat.opacity = showPlasma ? 0.36 + nitroSteps * 0.16 : 0.0;
    nitroPlasmaCoreMat.opacity = showPlasma ? 0.28 + nitroSteps * 0.17 : 0.0;
    nitroPlasmaGlowMat.color.setHex(nit >= 5 ? 0x38bdf8 : 0x00e5ff);
    for (let i = 0; i < nitroGlowMeshes.length; i++) {
      nitroGlowMeshes[i].visible = showPlasma;
      nitroGlowMeshes[i].scale.setScalar(plasmaScale);
    }
  }

  function setBraking(isBraking, nightFactor = 0.0) {
    const nf = THREE.MathUtils.clamp(Number(nightFactor) || 0.0, 0.0, 1.0);
    // Rich glossy ruby tail lens while cruising; unmistakable bright crimson flare when braking!
    const cruiseEmissive = 0.72 + nf * 0.58;
    const targetEmissive = isBraking ? 3.2 + nf * 1.15 : cruiseEmissive;
    for (let i = 0; i < rearBrakeMaterials.length; i++) {
      rearBrakeMaterials[i].emissiveIntensity = targetEmissive;
    }
    const scatterPower = (0.14 + nf * 0.34) * (isBraking ? 2.4 : 1.0);
    lensScatterMat.uniforms.uPower.value = scatterPower;
    tailHaloMat.opacity = 0.0;
    for (let i = 0; i < tailHaloSprites.length; i++) {
      tailHaloSprites[i].visible = false;
    }
    brakeHeat = THREE.MathUtils.lerp(brakeHeat, isBraking ? 1.0 : 0.0, isBraking ? 0.25 : 0.08);
    if (rotorMaterials.length > 0) {
      for (let i = 0; i < rotorMaterials.length; i++) {
        const rm = rotorMaterials[i];
        rm.emissive.setRGB(brakeHeat * 1.15, brakeHeat * 0.22, 0.02 * brakeHeat);
        rm.emissiveIntensity = brakeHeat * 1.4;
      }
    }
  }

  const _nightDayColor = new THREE.Color();
  const _nightHeadTargetColor = new THREE.Color(0xeef5ff);
  const _nightTailTargetColor = new THREE.Color(0xff1a1a);
  const _drlTintSpecs = {
    white: {
      color: 0xffffff,
      emissive: 0xeef5ff,
      pool: 0xeef5ff,
      dayInt: 1.05,
      nightInt: 2.20,
    },
    gt3_yellow: {
      color: 0xffd026,
      emissive: 0xffa800,
      pool: 0xffc61a,
      dayInt: 1.55,
      nightInt: 2.35,
    },
    ice_blue: {
      color: 0x38c8ff,
      emissive: 0x00aaff,
      pool: 0x45ccff,
      dayInt: 1.65,
      nightInt: 2.40,
    },
  };
  let _activeDrlTintKey = 'white';
  let _lastNightMixT = 0.0;
  let _lastAllowHeadlightFloorPools = false;

  function setDrlTint(tint = 'white') {
    const keyTint = _drlTintSpecs[tint] ? tint : 'white';
    _activeDrlTintKey = keyTint;
    const spec = _drlTintSpecs[keyTint];
    _nightHeadTargetColor.setHex(spec.emissive);
    headFloorPoolMat.color.setHex(spec.pool);
    headHaloMat.color.setHex(spec.pool);
    setShowroomNightMix(_lastNightMixT, _lastAllowHeadlightFloorPools);
  }

  function setShowroomNightMix(mix = 0.0, allowHeadlightFloorPools = false) {
    const t = THREE.MathUtils.clamp(Number(mix) || 0.0, 0.0, 1.0);
    _lastNightMixT = t;
    _lastAllowHeadlightFloorPools = Boolean(allowHeadlightFloorPools);
    // Enable clean forward floor beam pools for all cars (including GLBs like scion_gt without dedicated emissive lenses)
    const hasActiveHeadPools = _lastAllowHeadlightFloorPools && key !== 'lemans_proto';
    const drlSpec = _drlTintSpecs[_activeDrlTintKey] || _drlTintSpecs.white;
    const isCustomDrl = _activeDrlTintKey !== 'white' && key !== 'lemans_proto';
    // Crisp saturated tint on actual calibrated headlight lens meshes in BOTH Day & Night (ACES-safe intensity!)
    for (let i = 0; i < headlightMaterials.length; i++) {
      const hm = headlightMaterials[i];
      if (!hm || !hm.emissive) continue;
      if (isCustomDrl) {
        if (hm.color) hm.color.setHex(drlSpec.color);
        hm.emissive.setHex(drlSpec.emissive);
        hm.emissiveIntensity = THREE.MathUtils.lerp(
          drlSpec.dayInt,
          hasActiveHeadPools ? drlSpec.nightInt : Math.min(drlSpec.nightInt, 2.05),
          t,
        );
      } else {
        const dayHex = hm.userData?.dayEmissiveHex ?? 0xe0f2fe;
        const dayInt = hm.userData?.dayEmissiveIntensity ?? drlSpec.dayInt;
        const nightInt = hasActiveHeadPools
          ? Math.min(hm.userData?.nightEmissiveIntensity ?? drlSpec.nightInt, 2.35)
          : Math.min(hm.userData?.nightEmissiveIntensity ?? 2.0, 2.0);
        if (hm.color) hm.color.setHex(0xffffff);
        _nightDayColor.setHex(dayHex);
        hm.emissive.copy(_nightDayColor).lerp(_nightHeadTargetColor, key === 'lemans_proto' ? 0.0 : t);
        hm.emissiveIntensity = THREE.MathUtils.lerp(dayInt, nightInt, t);
      }
      if (hm.map && hm.emissiveMap !== hm.map) {
        hm.emissiveMap = hm.map;
        hm.needsUpdate = true;
      }
    }
    // Hide detached floating white headlight haze blobs in Garage & Lobby showroom mode
    headHaloMat.opacity = 0.0;
    for (let i = 0; i < headHaloSprites.length; i++) {
      headHaloSprites[i].visible = false;
    }
    // Soft additive forward ground beam pools (enabled in both Lobby Night & Garage Night, subtle in Sunset, off in Day)
    const headPoolOp = hasActiveHeadPools ? THREE.MathUtils.lerp(0.0, 0.44, t) : 0.0;
    headFloorPoolMat.opacity = headPoolOp;
    for (let i = 0; i < headFloorPoolMeshes.length; i++) {
      headFloorPoolMeshes[i].visible = headPoolOp > 0.01;
    }
    // Crisp deep-crimson taillight lenses + restrained tight optical halos (zero blurry red cloud!)
    for (let i = 0; i < rearBrakeMaterials.length; i++) {
      const tm = rearBrakeMaterials[i];
      if (!tm || !tm.emissive) continue;
      const dayHex = tm.userData?.dayEmissiveHex ?? 0xd90b18;
      const dayInt = tm.userData?.dayEmissiveIntensity ?? 0.68;
      _nightDayColor.setHex(dayHex);
      tm.emissive.copy(_nightDayColor).lerp(_nightTailTargetColor, t);
      tm.emissiveIntensity = THREE.MathUtils.lerp(dayInt, allowHeadlightFloorPools ? 2.15 : 1.65, t);
    }
    const scatterPower = THREE.MathUtils.lerp(0.10, allowHeadlightFloorPools ? 0.58 : 0.42, t);
    lensScatterMat.uniforms.uPower.value = scatterPower;
    tailHaloMat.opacity = 0.0;
    for (let i = 0; i < tailHaloSprites.length; i++) {
      tailHaloSprites[i].visible = false;
    }
    // Subtle crimson floor spill pool beneath rear bumper taillights in Night Mode (no red floor washout)
    const tailPoolOp = THREE.MathUtils.lerp(0.0, allowHeadlightFloorPools ? 0.09 : 0.05, t);
    tailFloorPoolMat.opacity = tailPoolOp;
    for (let i = 0; i < tailFloorPoolMeshes.length; i++) {
      tailFloorPoolMeshes[i].visible = tailPoolOp > 0.01;
    }
    // Deep dual-layer grounding underbody AO from Day (0.90) to Night (0.96); wheel pads stay 0.94
    contactShadowRig.setOpacity(THREE.MathUtils.lerp(0.90, 0.96, t));
  }

  assemblyRoot.userData.__sourceModelRoot = clonedScene;
  assemblyRoot.userData.__hasCustomPaint = hasCustomPaint;

  const carInstance = {
    carId: key,
    isSupercar: true,
    assemblyRoot,
    modelContainer,
    bounds: {
      width: carWidth,
      height: carHeight,
      length: carLen,
      minY: 0.0,
    },
    exhaustNozzlePos: {
      x: exhaustOffsetX,
      y: exhaustBaseY,
      z: exhaustBaseZ,
    },
    exhaustSockets,
    wheelNodes: wheelRecords.map((r) => r.spinPivot),
    frontWheels: frontSteerPivots,
    rearWheels: wheelRecords.filter((r) => !r.isFront).map((r) => r.spinPivot),
    spinWheels,
    steerFrontWheels,
    setPaint,
    setRim,
    setRimFinish,
    setDrlTint,
    setSpoiler,
    setUpgrades,
    setBraking,
    setShowroomNightMix,
    updateContactShadow(fl, fr, rl, rr, hopHeightWu = 0, parentScaleY = 1.0) {
      contactShadowRig.setWheelLoads(fl, fr, rl, rr, hopHeightWu, parentScaleY);
    },
    dispose() {
      for (let i = 0; i < ownedGeometries.length; i++) {
        ownedGeometries[i]?.dispose?.();
      }
      for (let i = 0; i < ownedMaterials.length; i++) {
        untrackCarMaterial(ownedMaterials[i]);
        ownedMaterials[i]?.dispose?.();
      }
    },
  };

  applyStandardCarMaterials(carInstance);
  clonedScene.visible = true;

  return carInstance;
}

export async function preloadSupercars() {
  for (const id of Object.keys(SUPERCAR_CATALOG)) {
    if (SUPERCAR_CATALOG[id]?.deferPreload) continue;
    try {
      await loadSupercarGlb(id);
    } catch (err) {
      console.warn(`[Supercar] Preload ${id} failed:`, err);
    }
    await new Promise((r) => setTimeout(r, 35));
  }
}
