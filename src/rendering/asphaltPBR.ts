import * as T from 'three';

/**
 * Hybrid SHUTO + Strada (MIT) Wet Asphalt PBR Material Controller.
 *
 * Combines:
 *  - SHUTO Edenfall dark linear wet/dry asphalt albedo, multi-scale abrasion,
 *    mottled puddle masks, expansion seams, and mirror roughness blur curve.
 *  - Leonxlnx/Strada (MIT, https://github.com/Leonxlnx/Strada) baked surface
 *    textures (`chip.webp`, `weather.webp`, `fields.webp`), `localLight()`
 *    analytical car AO + projected sun silhouette + twin headlight cones +
 *    crimson taillight streaks, tunnel ambient suppression, and reflected
 *    overhead tunnel LED bars.
 */

export const WORLD_UNITS_PER_METER = 0.003388;
export type AsphaltQuality = 'low' | 'medium' | 'high';
export interface AsphaltWeather {
  wetness: number;
  snow: number;
  rain: number;
  dryRoughness: number;
  puddleRoughness: number;
  absorption: number;
  maxSpecularIntensity: number;
}
function weather(
  wetness: number,
  snow: number,
  rain: number,
  dryRoughness: number,
  puddleRoughness: number,
  absorption: number,
  maxSpecularIntensity: number
): AsphaltWeather {
  return { wetness, snow, rain, dryRoughness, puddleRoughness, absorption, maxSpecularIntensity };
}
export const asphaltPresets = {
  dry_day: weather(0.0, 0, 0, 0.72, 0.14, 0.70, 0.62),
  alpine_mist: weather(0.56, 0, 0.12, 0.58, 0.09, 0.52, 0.72),
  golden_sunset: weather(0.46, 0, 0, 0.60, 0.10, 0.54, 0.72),
  midnight_wet: weather(0.76, 0, 0.28, 0.50, 0.07, 0.44, 0.80),
  heavy_storm: weather(0.86, 0, 0.82, 0.46, 0.06, 0.40, 0.84),
  winter_snow: weather(0.42, 0.9, 0, 0.64, 0.12, 0.58, 0.66),
} as const;
export type AsphaltPreset = keyof typeof asphaltPresets;
export interface AsphaltMaps {
  /** Linear RG = signed grain slopes, B = aggregate, A = periodic basin noise. */
  packed: T.DataTexture;
  dispose(): void;
}
export interface AsphaltOptions {
  worldScale?: number;
  /** World mode: road runs along world Z; center at world X=0. UV mode: U=0..1 across deck. */
  coordinates?: 'world' | 'uv';
  uvScaleMeters?: readonly [number, number];
  offsetMeters?: readonly [number, number];
  roadWidthMeters?: number;
  aggregateTileMeters?: number;
  /** Height of micro relief in meters, converted to slope using texel pitch. */
  reliefMeters?: number;
  puddleScaleMeters?: number;
  rippleRadiusMeters?: number;
  maps?: AsphaltMaps;
  source?: T.MeshStandardMaterial;
  useExistingMaps?: boolean;
  /** Fallback solid tint if shader patch is unsupported. */
  tintHex?: number;
  quality?: AsphaltQuality;
  preset?: AsphaltPreset;
  maxSpecularIntensity?: number;
  tunnelFactor?: number;
  transitionSeconds?: number;
  ripples?: boolean;
}
export interface AsphaltController {
  material: T.MeshStandardMaterial;
  readonly current: Readonly<AsphaltWeather>;
  readonly target: AsphaltWeather;
  readonly supported: boolean;
  applyAsphaltPreset(preset: AsphaltPreset, immediate?: boolean): void;
  updateAsphaltWeather(dt: number): void;
  setTunnelFactor(value: number): void;
  setRipples(enabled: boolean): void;
  setQuality(value: AsphaltQuality): void;
  setCarGrounding?(
    pos: T.Vector3,
    fwdX: number,
    fwdZ: number,
    halfW: number,
    halfL: number,
    brake: number,
    nightFactor: number
  ): void;
  setSunDirection?(dirX: number, dirY: number, dirZ: number, rainFactor?: number): void;
  setLampStreaks?(
    positions: ReadonlyArray<T.Vector3>,
    count: number,
    colorHex: number,
    strength: number
  ): void;
  setPlanarMirror?(
    tex: T.Texture | null,
    projMatrix: T.Matrix4 | null,
    planeY: number,
    strength: number
  ): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Shared Strada (MIT) Baked Surface Texture Cache (549 KB total WebP)
// Fallback immediately uses improved multi-octave procedural DataTextures so
// frame 1 has real mineral grit & organic puddles with zero pop or blank flash.
// ---------------------------------------------------------------------------
interface StradaSurfaceCache {
  chip: T.Texture | null;
  weather: T.Texture | null;
  fields: T.Texture | null;
  loading: boolean;
  loaded: boolean;
  listeners: Set<(c: StradaSurfaceCache) => void>;
}
const stradaCache: StradaSurfaceCache = {
  chip: null,
  weather: null,
  fields: null,
  loading: false,
  loaded: false,
  listeners: new Set(),
};

function configureTiledTexture(tex: T.Texture, isColor = false): T.Texture {
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.colorSpace = isColor ? T.SRGBColorSpace : T.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function requestStradaTextures(onReady: (c: StradaSurfaceCache) => void): () => void {
  if (stradaCache.loaded) {
    onReady(stradaCache);
    return () => {};
  }
  stradaCache.listeners.add(onReady);
  if (!stradaCache.loading && typeof document !== 'undefined') {
    stradaCache.loading = true;
    const loader = new T.TextureLoader();
    const urls: Array<[keyof Pick<StradaSurfaceCache, 'chip' | 'weather' | 'fields'>, string]> = [
      ['chip', '/textures/strada/chip.webp'],
      ['weather', '/textures/strada/weather.webp'],
      ['fields', '/textures/strada/fields.webp'],
    ];
    let done = 0;
    const finishOne = () => {
      done += 1;
      if (done === urls.length) {
        stradaCache.loaded = true;
        stradaCache.loading = false;
        stradaCache.listeners.forEach((fn) => fn(stradaCache));
        stradaCache.listeners.clear();
      }
    };
    for (const [key, url] of urls) {
      loader.load(
        url,
        (tex) => {
          configureTiledTexture(tex, false);
          stradaCache[key] = tex;
          finishOne();
        },
        undefined,
        () => {
          // Graceful fallback stays on procedural multi-octave DataTexture
          finishOne();
        }
      );
    }
  }
  return () => {
    stradaCache.listeners.delete(onReady);
  };
}

/** Deterministic multi-octave wrapped noise (improved fallback before WebP loads). */
export function createProceduralAsphaltMaps(size: 512 | 1024 = 512, seed = 9321): AsphaltMaps {
  const rand = () => (((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296);
  const data = new Uint8Array(size * size * 4);
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const makeGrid = (g: number) => Float32Array.from({ length: g * g }, rand);
  const sampleGrid = (grid: Float32Array, g: number, u: number, v: number) => {
    const x = u * g;
    const y = v * g;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const x0 = ix & (g - 1);
    const x1 = (x0 + 1) & (g - 1);
    const y0 = (iy & (g - 1)) * g;
    const y1 = ((iy + 1) & (g - 1)) * g;
    return mix(
      mix(grid[x0 + y0], grid[x1 + y0], fx),
      mix(grid[x0 + y1], grid[x1 + y1], fx),
      fy
    );
  };

  // Multi-octave mineral grit so mipmaps retain real asphalt texture at distance
  const g8 = makeGrid(8);
  const g16 = makeGrid(16);
  const g32 = makeGrid(32);
  const g64 = makeGrid(64);
  const g128 = makeGrid(128);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const chip =
        0.34 * sampleGrid(g64, 64, u, v) +
        0.38 * sampleGrid(g128, 128, u, v) +
        0.28 * rand();
      h[y * size + x] = chip;
    }
  }
  const atH = (x: number, y: number) => h[(x & (size - 1)) + size * (y & (size - 1))];
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = 4 * (y * size + x);
      const sx = (atH(x + 1, y) - atH(x - 1, y)) * 1.85;
      const sy = (atH(x, y + 1) - atH(x, y - 1)) * 1.85;
      const weatherVal =
        0.52 * sampleGrid(g8, 8, u, v) +
        0.32 * sampleGrid(g16, 16, u, v) +
        0.16 * sampleGrid(g32, 32, u, v);
      const basinVal =
        0.45 * sampleGrid(g8, 8, v + 0.37, u + 0.19) +
        0.35 * sampleGrid(g16, 16, u + 0.51, v + 0.23) +
        0.20 * sampleGrid(g32, 32, u + 0.13, v + 0.67);
      data[i] = Math.max(0, Math.min(255, Math.round(127.5 + 127 * sx)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(127.5 + 127 * sy)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(255 * h[y * size + x])));
      data[i + 3] = Math.max(
        0,
        Math.min(255, Math.round(255 * (0.62 * weatherVal + 0.38 * basinVal)))
      );
    }
  }
  const packed = new T.DataTexture(data, size, size, T.RGBAFormat);
  packed.wrapS = packed.wrapT = T.RepeatWrapping;
  packed.generateMipmaps = true;
  packed.magFilter = T.LinearFilter;
  packed.minFilter = T.LinearMipmapLinearFilter;
  packed.needsUpdate = true;
  return { packed, dispose: () => packed.dispose() };
}

const declarations = /* glsl */ `
varying vec2 apMeters;
varying vec3 apWorldPos;
uniform sampler2D apPacked, apChip, apWeather, apFields, apMirrorTex;
uniform float apHasStrada;
uniform mat4 apMirrorProj;
uniform float apHasMirror, apMirrorPlaneY, apMirrorStrength;
uniform float apWidth, apTile, apSlope, apBasin, apRadius, apTunnel, uTime, uWetness;
uniform float apSnow, apRain, apDry, apPool, apAbsorb, apLimit;
uniform vec3 apCarPos, apSunDir;
uniform vec2 apCarFwd, apCarHalf;
uniform float apCarBrake, apNight, apHasCar;
uniform vec3 apLampPos[6];
uniform vec3 apLampCol;
uniform float apLampCount, apLampStrength;
#if AP_LEVEL > 0
vec2 apRing(vec2 p, float phase){
  vec2 cell = floor(p);
  vec3 r = fract(vec3(cell.xyx) * vec3(.1031, .11369, .13787));
  r += dot(r, r.yzx + 19.19);
  r = fract((r.xxy + r.yzz) * r.zyx);
  vec2 q = fract(p) - .5 - (r.xy - .5) * .28;
  float age = fract(uTime * 1.25 + r.z + phase);
  float d = length(q), x = d - .32 * age;
  return q / max(.001, d) * sin(x * 112.) * (1. - smoothstep(.0, .055, abs(x))) * age * (1. - age) * 4.;
}
#endif
vec3 apShoulder(vec3 rgb, float cap){
  float peak = max(max(rgb.r, rgb.g), rgb.b);
  float excess = max(peak - .45 * cap, 0.);
  float mapped = .45 * cap + (.55 * cap) * (excess / (.55 * cap + excess));
  return rgb * min(1., mapped / max(peak, 1e-4));
}
float apBand(float x, float w, float a){
  return 1. - smoothstep(w - a, w + a, abs(x));
}`;

const surface = /* glsl */ `
mat2 apRot = mat2(.8, .6, -.6, .8);
vec4 apRock, apGrit, apTop, apShape;
vec2 apDetailRG;
if (apHasStrada > .5) {
  // Real Strada (MIT) tileable mineral chip, weather drainage & broad field maps
  apRock = texture2D(apChip, apMeters * .359);
  apGrit = texture2D(apChip, (apRot * apMeters) * vec2(.129, .166) + .418);
  apTop = texture2D(apWeather, apMeters * vec2(.087, .071));
  apShape = texture2D(apFields, apMeters * vec2(.044, .018));
  apDetailRG = (apRock.rg - .5) * 1.15 + (apGrit.rg - .5) * .65;
} else {
  // Multi-octave procedural fallback before WebP textures finish loading
  vec4 p0 = texture2D(apPacked, apMeters / max(apTile, .2));
  vec4 p1 = texture2D(apPacked, (apRot * apMeters) / max(apTile * 3.8, .4) + .418);
  vec4 p2 = texture2D(apPacked, apMeters / max(apBasin * 1.15, 1.0));
  vec4 p3 = texture2D(apPacked, (apRot * apMeters) / max(apBasin * 2.4, 2.0) + .27);
  apRock = p0;
  apGrit = p1;
  apTop = vec4(p2.a, p2.a, p2.b, 1. - p2.a);
  apShape = vec4(p3.a, p3.a, p3.b, p3.a);
  apDetailRG = (p0.rg - .5) * 1.15 + (p1.rg - .5) * .55;
}

float apFine = (apRock.b - .5) * .80 + (apGrit.b - .5) * .58;
float apLarge = (apTop.r - .5) * .55 + (apShape.z - .5) * .45;
float apGrain = apLarge + apFine;
float apEdge = abs(apMeters.x) * 2. / max(apWidth, 1e-4);
float apShoulderMask = smoothstep(.78, .98, apEdge + .08 * apGrain);

// SHUTO four-lane wheel-track wear & dark dampness channels
float apTrack = apBand(abs(mod(abs(apMeters.x), 3.5) - 1.75) - .62, .26, .18) * (1. - apShoulderMask);
float apWetEff = uWetness * (1. - apTunnel * .58);
float apWaterField = apTop.g * .90 + apShape.y * .42 + .08 * apFine + .09 * apShoulderMask + .05 * apTrack;
float apPuddleRaw = smoothstep(.58, .77, apWaterField + .05 * apRain);
float apWater = clamp(apPuddleRaw * apWetEff, 0., 1.);
float apMoisture = clamp(apWetEff * (.32 + .52 * apWaterField + .06 * apFine), 0., 1.);
float apFrost = apSnow * smoothstep(.80, .99, apEdge + .12 * (apShape.x - .5) + .05 * apGrain);
apWater *= 1. - apFrost;

// Exact SHUTO dark charcoal wet/dry linear albedo (fixes peach sunset sand & baby-blue tunnel!)
float apAbrasion = clamp(.96 + .62 * apFine + .38 * apLarge + .28 * (apGrit.b - .5), .48, 1.48);
float apMottled = (.72 + .42 * apTop.g) * (.82 + .34 * apShape.x);
vec3 apShutoDry = vec3(.062, .072, .088);
vec3 apShutoWet = vec3(.018, .024, .034);
vec3 apBaseCol = mix(apShutoDry, apShutoWet, clamp(apMoisture * .82 + apWater * .55, 0., 1.));
apBaseCol *= (1. - .18 * apTrack) * apAbrasion * apMottled;
apBaseCol *= 1. - .22 * apWater;

// Subtle SHUTO transverse/longitudinal tar expansion seams (zero cartoon spiderweb cracks!)
float apFwX = clamp(fwidth(apMeters.x) * .6, .004, .18);
float apFwZ = clamp(fwidth(apMeters.y) * .5, .006, .30);
float apSeamLon = apBand(mod(apMeters.x + .21, 3.5) - 1.75, .015, apFwX * .55);
float apSeamTra = apBand(mod(apMeters.y + .10, 28.0) - 14.0, .028, apFwZ * .5);
float apCamDistM = length(cameraPosition - apWorldPos) * apInvScale;
apBaseCol *= 1. - .38 * max(apSeamLon, apSeamTra) * exp(-apCamDistM * .028);

// Roadside dusty mineral shoulder transition
apBaseCol = mix(apBaseCol, apBaseCol * 1.15 + vec3(.024, .021, .018), apShoulderMask * .65);
// Light frost dusting only in winter preset
apBaseCol = mix(apBaseCol, vec3(.28, .32, .36) * (1. + .22 * apGrain), apFrost * .62);
diffuseColor.rgb = apBaseCol;

// Strada calibrated roughness: rough matte aggregate vs mirror-smooth standing water
float apMatte = clamp(apDry - .08 * apTrack + .11 * apGrain, .42, .86);
roughnessFactor = mix(mix(apMatte, apPool, apWater), .86, apFrost);
roughnessFactor = mix(roughnessFactor, max(roughnessFactor - .16 * apMoisture, apPool), apWetEff * .85);
`;

const normals = /* glsl */ `
// Differential road frame in view space; preserves crisp mineral chip relief at grazing angles.
vec3 apDx = dFdx(-vViewPosition) * apInvScale, apDy = dFdy(-vViewPosition) * apInvScale;
vec2 apUx = dFdx(apMeters), apUy = dFdy(apMeters);
float apDet = apUx.x * apUy.y - apUx.y * apUy.x;
float apSign = apDet >= 0. ? 1. : -1.;
vec3 apT = (apDx * apUy.y - apDy * apUx.y) * apSign;
vec3 apB = (apDy * apUx.x - apDx * apUy.x) * apSign;
apT /= max(1e-5, length(apT));
apB /= max(1e-5, length(apB));
vec3 apViewDir = vViewPosition / max(1e-5, length(vViewPosition));
float apGrazing = 1. - abs(dot(apFlat, apViewDir));
vec2 apPerturb = apDetailRG * apSlope * (1. + .95 * apGrazing) * (1. - .28 * apTrack) * (1. - .86 * apWater);
#if AP_LEVEL > 0
float apActivity = apRain * apWater * (1. - apTunnel) * smoothstep(.32, .50, uWetness);
vec2 apCell = apMeters * (.32 / max(apRadius, 1e-4));
apActivity *= 1. - smoothstep(.015, .12, length(fwidth(apCell)));
if (apActivity > .001) {
  vec2 rings = apRing(apCell, 0.);
#if AP_LEVEL > 1
  rings += apRing(apCell + .5, .47);
#endif
  apPerturb += rings * (.036 * apActivity);
}
#endif
vec3 apNormOut = mix(normal, apFlat, .82 * apWater) + apT * apPerturb.x + apB * apPerturb.y;
normal = apNormOut / max(1e-5, length(apNormOut));
`;

const project = '#include <project_vertex>';
const rough = '#include <roughnessmap_fragment>';
const norm = '#include <normal_fragment_maps>';
const spec =
  /vec3\s+totalSpecular\s*=\s*reflectedLight\.directSpecular\s*\+\s*reflectedLight\.indirectSpecular\s*;/;
const opaqueAnchor = '#include <opaque_fragment>';

export function createAsphaltPBR(options: AsphaltOptions = {}): AsphaltController {
  const scale = options.worldScale ?? WORLD_UNITS_PER_METER;
  const width = options.roadWidthMeters ?? options.uvScaleMeters?.[0] ?? 7.2;
  const tile = options.aggregateTileMeters ?? 1.6;
  const basin = options.puddleScaleMeters ?? 14;
  const radius = options.rippleRadiusMeters ?? 0.135;
  if (![scale, width, tile, basin, radius].every((x) => Number.isFinite(x) && x > 0)) {
    throw new RangeError('Asphalt lengths and worldScale must be positive');
  }
  let quality = options.quality ?? 'medium';
  let enabled = options.ripples ?? true;
  const own = !options.maps;
  const maps = options.maps ?? createProceduralAsphaltMaps(quality === 'high' ? 1024 : 512);
  const material = new T.MeshStandardMaterial({ color: options.tintHex ?? 0x22262e });
  const source = options.source;
  if (source && options.useExistingMaps !== false) {
    material.copy(source);
    if (options.tintHex !== undefined) material.color.setHex(options.tintHex);
    material.emissive.set(0);
    material.emissiveMap = null;
  }
  material.name = 'Asphalt PBR (SHUTO+Strada)';
  material.metalness = 0.0;
  material.metalnessMap = null;
  material.roughness = 0.72;

  const shader = T.ShaderLib.standard;
  const compatible = (v: string, f: string) =>
    v.includes(project) && f.includes(rough) && f.includes(norm) && spec.test(f);
  const supported = compatible(shader.vertexShader, shader.fragmentShader);
  if (!supported) {
    material.roughness = 0.85;
    material.roughnessMap = null;
    material.envMapIntensity = 0.25;
    console.warn('Unknown standard shader: using dark matte asphalt fallback');
  }

  const initial = asphaltPresets[options.preset ?? 'alpine_mist'];
  const target = {
    ...initial,
    maxSpecularIntensity: options.maxSpecularIntensity ?? initial.maxSpecularIntensity,
  };
  const current = { ...target };
  const keys = Object.keys(current) as (keyof AsphaltWeather)[];
  const unit = (n: number) => T.MathUtils.clamp(n, 0, 1);

  const u = {
    apPacked: { value: maps.packed as T.Texture | null },
    apChip: { value: (stradaCache.chip ?? maps.packed) as T.Texture | null },
    apWeather: { value: (stradaCache.weather ?? maps.packed) as T.Texture | null },
    apFields: { value: (stradaCache.fields ?? maps.packed) as T.Texture | null },
    apHasStrada: { value: stradaCache.loaded && stradaCache.chip ? 1 : 0 },
    apInvScale: { value: 1 / scale },
    apMirrorTex: { value: null as T.Texture | null },
    apMirrorProj: { value: new T.Matrix4() },
    apHasMirror: { value: 0 },
    apMirrorPlaneY: { value: 0 },
    apMirrorStrength: { value: 1 },
    apUV: { value: new T.Vector2(...(options.uvScaleMeters ?? [width, 10])) },
    apOffset: { value: new T.Vector2(...(options.offsetMeters ?? [0, 0])) },
    apWidth: { value: width },
    apTile: { value: tile },
    apBasin: { value: basin },
    apRadius: { value: radius },
    // Stronger tactile aggregate relief (matches Strada chip bump at grazing camera angles)
    apSlope: { value: (options.reliefMeters ?? 0.0042) * (maps.packed.image.width / Math.max(tile, 0.5)) * 0.14 },
    apTunnel: { value: unit(options.tunnelFactor ?? 0) },
    uTime: { value: 0 },
    uWetness: { value: 0 },
    apSnow: { value: 0 },
    apRain: { value: 0 },
    apDry: { value: 0 },
    apPool: { value: 0 },
    apAbsorb: { value: 0 },
    apLimit: { value: 1 },
    apCarPos: { value: new T.Vector3(0, -999, 0) },
    apCarFwd: { value: new T.Vector2(0, -1) },
    apCarHalf: { value: new T.Vector2(0.0033, 0.0075) },
    apCarBrake: { value: 0 },
    apNight: { value: 0 },
    apHasCar: { value: 0 },
    apSunDir: { value: new T.Vector3(0.4, 0.22, -0.88) },
    apLampPos: { value: Array.from({ length: 6 }, () => new T.Vector3(0, -999, 0)) },
    apLampCol: { value: new T.Color(0xdbeafe) },
    apLampCount: { value: 0 },
    apLampStrength: { value: 0 },
  };

  // Subscribe once to Strada MIT textures — instant uniform swap, ZERO shader recompile!
  const unsubStrada = requestStradaTextures((c) => {
    if (disposed || !c.chip || !c.weather || !c.fields) return;
    u.apChip.value = c.chip;
    u.apWeather.value = c.weather;
    u.apFields.value = c.fields;
    u.apHasStrada.value = 1;
  });

  const postEffects = /* glsl */ `
{
  vec3 apToCam = cameraPosition - apWorldPos;
  float apDist = max(length(apToCam), 1e-5);
  vec3 apV = apToCam / apDist;
  float apNoH = clamp(apV.y, .01, 1.);
  float apSmooth = clamp(apWater * .86 + apMoisture * .24, 0., 1.);
  float apRoughMirror = 1. - apSmooth;

  // 1. Local road-fitted planar mirror reflection (SHUTO mip-blur curve + Strada grazing Fresnel)
  if (apHasMirror > .5 && apTunnel < .85 && apSmooth > .05) {
    vec4 mp = apMirrorProj * vec4(apWorldPos, 1.);
    if (mp.w > 1e-4) {
      vec2 muv = mp.xy / mp.w * .5 + .5;
      vec2 mw = apDetailRG * (.20 + .68 * apRoughMirror) * vec2(.065, .18) * (.34 + apNoH);
      vec2 mSamp = clamp(muv + mw, .002, .998);
      float mEdge = 1. - smoothstep(.42, .50, max(abs(muv.x - .5), abs(muv.y - .5)));
      float mElev = 1. - smoothstep(.004, .013, abs(apWorldPos.y - apMirrorPlaneY));
      float mDist = 1. - smoothstep(.18, .44, apDist);
      float mMask = mEdge * mElev * mDist * (1. - apTunnel);
      if (mMask > .005) {
        float mLod = clamp(.05 + apRoughMirror * 3.4 + apDist * 5.2, 0., 4.2);
        vec3 mCol = textureLod(apMirrorTex, mSamp, mLod).rgb;
        mCol = clamp(mCol, vec3(0.), vec3(3.2));
        float mFres = pow(1. - apNoH, 4.);
        float mRefl = ((.035 + .30 * mFres) * apMoisture + (.30 + .38 * mFres) * apWater) * (1. - .55 * apShoulderMask) * mMask * apMirrorStrength;
        outgoingLight = mix(outgoingLight, mCol, clamp(mRefl, 0., .68));
      }
    }
  }

  // 2. Strada (MIT) reflected overhead tunnel LED bars across damp tunnel asphalt
  if (apTunnel > .04) {
    vec3 apR = reflect(-apV, normal);
    float apRh = max(.062, apR.y);
    float apTripM = 6.28 / apRh;
    vec2 apTfwd = apHasCar > .5 ? apCarFwd : vec2(-1., 0.);
    vec2 apTrgt = vec2(-apTfwd.y, apTfwd.x);
    vec2 apHitXZ = apR.xz * apTripM;
    float apRx = apMeters.x + dot(apHitXZ, apTrgt);
    float apRs = apMeters.y + dot(apHitXZ, apTfwd);
    float apBarW = abs(abs(apRx) - 3.6);
    float apBarL = abs(mod(apRs, 8.0) - 4.0);
    float apLedBar = exp(-apBarW * .88 - max(0., apBarL - 1.2) * .78);
    float apLedMask = apTunnel * smoothstep(.06, .42, apRh) * (.045 + .18 * apWater + .05 * apMoisture);
    outgoingLight += vec3(.72, .86, 1.0) * apLedBar * apLedMask;
  }

  // 3. Analytic wet-road streetlamp / tunnel luminaire pools & vertical streaks
  if (apLampStrength > .005 && apLampCount > .5) {
    vec2 apCamXZ = normalize(apV.xz + vec2(1e-5, 0.));
    vec2 apCamSide = vec2(-apCamXZ.y, apCamXZ.x);
    float streakMask = mix(.22, 1., apSmooth) * apLampStrength;
    vec3 lampSum = vec3(0.);
    for (int i = 0; i < 6; i++) {
      if (float(i) >= apLampCount) break;
      vec2 dL = apWorldPos.xz - apLampPos[i].xz;
      float along = dot(dL, apCamXZ);
      float side = dot(dL, apCamSide);
      float lH = max(apLampPos[i].y - apWorldPos.y, .004);
      float latSigma = .0042 + lH * .20;
      float pool = exp(-dot(dL, dL) / max(lH * lH * 5.0, 1e-6)) * .14;
      float streak = exp(-(side * side) / max(latSigma * latSigma, 1e-6)) * smoothstep(-lH * 1.1, lH * .55, along) * exp(-max(0., along) / max(lH * 4.5, 1e-5)) * streakMask;
      lampSum += apLampCol * (pool + streak * .52);
    }
    outgoingLight += min(lampSum, vec3(1.35));
  }

  // 4. Strada (MIT) localLight(): super-ellipse AO + tyre patches + projected sun silhouette + twin headlight cones + crimson taillight bounce
  if (apHasCar > .5) {
    vec2 dCarM = (apWorldPos.xz - apCarPos.xz) * apInvScale;
    vec2 carRight = vec2(-apCarFwd.y, apCarFwd.x);
    vec2 q = vec2(dot(dCarM, carRight), dot(dCarM, apCarFwd));
    float dX = abs(q.x);
    float mask = 1. - smoothstep(.78, 1.55, length(max(abs(q) - vec2(.16, 1.35), vec2(0.))));
    float blob = (1. - smoothstep(.55, 1.28, dX)) * (1. - smoothstep(1.45, 2.55, abs(q.y)));
    float tyreContact = (1. - smoothstep(.74, 1.12, dX)) * (1. - smoothstep(1.65, 2.35, abs(q.y)));
    float ao = (1. - .86 * blob) * (1. - .40 * mask) * (1. - .64 * tyreContact);

    // Projected roof & flank shadow offset opposite sun direction (disabled inside tunnel & heavy rain)
    vec2 sunXZ = vec2(dot(apSunDir.xz, carRight), dot(apSunDir.xz, apCarFwd));
    float sunLen = max(length(sunXZ), 1e-4);
    vec2 lightDir = sunXZ / sunLen;
    vec2 topQ = abs(q + lightDir * 1.95);
    vec2 beltQ = abs(q + lightDir * 1.25);
    float roofSh = (1. - smoothstep(.58, 1.20, topQ.x)) * (1. - smoothstep(.85, 2.02, topQ.y));
    float flankSh = (1. - smoothstep(.78, 1.32, beltQ.x)) * (1. - smoothstep(1.56, 2.46, beltQ.y));
    ao *= 1. - .46 * (1. - apTunnel) * (1. - apRain * .85) * (1. - apNight * .65) * max(roofSh, flankSh);

    float yClear = 1. - smoothstep(.002, .008, abs(apWorldPos.y - apCarPos.y));
    outgoingLight *= mix(1., ao, yClear * mix(.78, .92, apNight));

    // Twin forward headlight ground cones + crimson rear taillight bounce
    float rr = dX - .72 + apGrain * .07;
    float lampsOn = clamp(apNight + apTunnel * .85 + apRain * .48, 0., 1.);
    float headCone = smoothstep(1.0, 3.6, q.y) * (1. - smoothstep(5.5, 34.0, q.y)) * exp(-rr * rr / (.26 + q.y * q.y * .036));
    outgoingLight += vec3(1.0, .93, .76) * headCone * (.04 + .46 * lampsOn) * yClear * (.55 + .45 * apWetEff);

    float fall = exp(-abs(q.y + 2.35) * 1.42);
    float streakT = exp(-abs(q.y + 2.75) * .58 - rr * rr * 22.0);
    vec3 tail = vec3(1.0, .048, .020) * (fall * exp(-rr * rr * 4.0) + .36 * streakT) * (.14 + .62 * apCarBrake);
    outgoingLight += tail * yClear * mix(.28, 1.0, lampsOn) * (.38 + .62 * apWetEff);
  }
}
`;

  if (supported) {
    material.customProgramCacheKey = () =>
      `apbr-7-shuto-strada-${quality}-${options.coordinates ?? 'world'}`;
    material.onBeforeCompile = (s, renderer) => {
      try {
        if (!renderer.capabilities.isWebGL2 || !compatible(s.vertexShader, s.fragmentShader)) {
          console.warn('[AsphaltPBR] Falling back to dark matte material');
          return;
        }
        Object.assign(s.uniforms, u);
        const position =
          options.coordinates === 'uv'
            ? 'apMeters=(uv-vec2(.5,0.))*apUV+apOffset;'
            : `
          vec4 apPos=vec4(transformed,1.);
          #ifdef USE_BATCHING
            apPos=batchingMatrix*apPos;
          #endif
          #ifdef USE_INSTANCING
            apPos=instanceMatrix*apPos;
          #endif
          apMeters=(modelMatrix*apPos).xz*apInvScale+apOffset;`;
        const worldPosStmt = `
          vec4 apWp=vec4(transformed,1.);
          #ifdef USE_BATCHING
            apWp=batchingMatrix*apWp;
          #endif
          #ifdef USE_INSTANCING
            apWp=instanceMatrix*apWp;
          #endif
          apWorldPos=(modelMatrix*apWp).xyz;`;
        s.vertexShader =
          'varying vec2 apMeters; varying vec3 apWorldPos; uniform vec2 apUV,apOffset; uniform float apInvScale;\n' +
          s.vertexShader.replace(project, project + '\n' + position + '\n' + worldPosStmt + '\n');
        const level = { low: 0, medium: 1, high: 2 }[quality];
        s.fragmentShader =
          `#define AP_LEVEL ${level}\nuniform float apInvScale;\n${declarations}\n` +
          s.fragmentShader
            .replace(rough, rough + '\n' + surface)
            .replace(norm, 'vec3 apFlat=normal;\n' + norm + '\n' + normals)
            .replace(
              spec,
              `// Strada (MIT) + SHUTO balanced specular & tunnel ambient dimming
            float apNdotV = clamp(abs(dot(normal, apViewDir)), 0., 1.);
            float apFres = pow(1. - apNdotV, 4.);
            float apCover = mix(1., .16, apTunnel);
            // Suppress blown-out diffuse & sky wash inside North Cliff Tunnel (Strada 0.377..0.452)
            reflectedLight.indirectDiffuse *= mix(1., .36, apTunnel);
            reflectedLight.directDiffuse *= mix(1., .18, apTunnel);
            float apBudget = apLimit * mix(.30, .78, apWater) * mix(1., .50, apTunnel) * (1. + .08 * apGrain);
            vec3 apDirect = apShoulder(reflectedLight.directSpecular, apBudget);
            vec3 apInd = reflectedLight.indirectSpecular * mix(.18, .78, apWater) * (.18 + .82 * apFres) * apCover;
            vec3 totalSpecular = min(apShoulder(apDirect + apInd, apLimit * 1.05), vec3(4.2));`
            )
            .replace(opaqueAnchor, postEffects + '\n' + opaqueAnchor);
      } catch (err) {
        console.warn('[AsphaltPBR] Shader patch skipped:', err);
      }
    };
  }

  let disposed = false;
  function sync() {
    u.uWetness.value = unit(current.wetness);
    u.apSnow.value = unit(current.snow);
    u.apRain.value = enabled ? unit(current.rain) : 0;
    u.apDry.value = unit(current.dryRoughness);
    u.apPool.value = T.MathUtils.clamp(current.puddleRoughness, 0.055, 0.28);
    u.apAbsorb.value = unit(current.absorption);
    u.apLimit.value = Math.max(0.001, current.maxSpecularIntensity);
  }
  sync();

  return {
    material,
    current,
    target,
    supported,
    applyAsphaltPreset(name, immediate = false) {
      Object.assign(target, asphaltPresets[name]);
      if (options.maxSpecularIntensity !== undefined) {
        target.maxSpecularIntensity = options.maxSpecularIntensity;
      }
      if (immediate) {
        Object.assign(current, target);
        sync();
      }
    },
    updateAsphaltWeather(dt) {
      if (disposed || !Number.isFinite(dt)) return;
      const seconds = Math.max(0, dt);
      const tau = options.transitionSeconds ?? 1.15;
      const t = tau <= 0 ? 1 : -Math.expm1(-seconds / tau);
      for (const key of keys) current[key] += (target[key] - current[key]) * t;
      u.uTime.value = (u.uTime.value + seconds) % 320;
      sync();
    },
    setTunnelFactor(value) {
      u.apTunnel.value = unit(value);
    },
    setRipples(value) {
      enabled = value;
      sync();
    },
    setQuality(value) {
      if (value !== quality) {
        quality = value;
        material.needsUpdate = true;
      }
    },
    setCarGrounding(pos, fwdX, fwdZ, halfW, halfL, brake, nightFactor) {
      u.apHasCar.value = 1;
      u.apCarPos.value.copy(pos);
      const fl = Math.hypot(fwdX, fwdZ) || 1;
      u.apCarFwd.value.set(fwdX / fl, fwdZ / fl);
      u.apCarHalf.value.set(Math.max(0.001, halfW), Math.max(0.002, halfL));
      u.apCarBrake.value = unit(brake);
      u.apNight.value = unit(nightFactor);
    },
    setSunDirection(dirX, dirY, dirZ, rainFactor) {
      u.apSunDir.value.set(dirX, dirY, dirZ).normalize();
      if (rainFactor !== undefined) {
        u.apRain.value = enabled ? unit(rainFactor) : 0;
      }
    },
    setLampStreaks(positions, count, colorHex, strength) {
      const n = Math.min(6, Math.max(0, count | 0));
      u.apLampCount.value = n;
      u.apLampCol.value.setHex(colorHex);
      u.apLampStrength.value = Math.max(0, strength);
      const arr = u.apLampPos.value;
      for (let i = 0; i < n; i++) if (positions[i]) arr[i].copy(positions[i]);
    },
    setPlanarMirror(tex, projMatrix, planeY, strength) {
      if (tex && projMatrix && strength > 0.01) {
        u.apMirrorTex.value = tex;
        u.apMirrorProj.value.copy(projMatrix);
        u.apMirrorPlaneY.value = planeY;
        u.apMirrorStrength.value = T.MathUtils.clamp(strength, 0, 1.25);
        u.apHasMirror.value = 1;
      } else {
        u.apHasMirror.value = 0;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubStrada();
      material.dispose();
      u.apPacked.value = null;
      u.apChip.value = null;
      u.apWeather.value = null;
      u.apFields.value = null;
      u.apMirrorTex.value = null;
      material.onBeforeCompile = T.Material.prototype.onBeforeCompile;
      material.customProgramCacheKey = T.Material.prototype.customProgramCacheKey;
      if (own) maps.dispose();
    },
  };
}
export function applyAsphaltPreset(road: AsphaltController, preset: AsphaltPreset, immediate = false) {
  road.applyAsphaltPreset(preset, immediate);
}
export function updateAsphaltWeather(road: AsphaltController, dt: number) {
  road.updateAsphaltWeather(dt);
}
