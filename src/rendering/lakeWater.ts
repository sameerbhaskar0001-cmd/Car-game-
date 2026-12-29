import * as THREE from 'three'
import { getSharedCloudLookupTexture } from './cloudRecipes'

export const WORLD_UNITS_PER_METER = 0.003388
export type WaterPreset =
  | 'alpine_mist'
  | 'coastal_day'
  | 'golden_sunset'
  | 'midnight_wet'
  | 'heavy_storm'
  | 'winter_overcast'

export interface WaterAtmosphereOverride {
  zenith?: number
  horizon?: number
  sunGlow?: number
  cloudRim?: number
  cloudShadow?: number
  mountainTint?: number
  cloudCover?: number
  rain?: number
  night?: number
}

export interface WaterOptions {
  cameraFar: number // scene units
  worldScale?: number // scene units per meter
  widthMeters?: number
  lengthMeters?: number
  tileMeters?: number
  foamMeters?: number
  shallowMeters?: number
  fogFarFraction?: number
  preset?: WaterPreset
  transitionSeconds?: number
  /** Optional linear red-channel distance to shore, mapped over plane UVs. Caller owns texture. */
  shoreMap?: THREE.Texture
  shoreRangeMeters?: number // distance encoded by red = 1
}

export interface LakeWater {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  applyWaterPreset(preset: WaterPreset, seconds?: number): void
  setAtmosphere(cfg: WaterAtmosphereOverride, immediate?: boolean): void
  setFog(colorHex: number, density: number): void
  updateWater(dt: number): void
  setWind(strength: number | null): void // 0..1; null restores weather control
  dispose(): void
}

interface Weather {
  shallowColor: number
  deepColor: number
  sky: number
  zenith: number
  horizon: number
  cloudRim: number
  cloudShadow: number
  mountainTint: number
  cloudCover: number
  fog: number
  sun: number
  light: [number, number, number]
  glare: number
  wind: number
  rain: number
  night: number
  visibility: number
}

export const waterPresets: Record<WaterPreset, Weather> = {
  alpine_mist: {
    shallowColor: 0x209a90,
    deepColor: 0x053a4c,
    sky: 0x8fb2c2,
    zenith: 0x2c5687,
    horizon: 0xd3e0ec,
    cloudRim: 0xf2f4f7,
    cloudShadow: 0x566c82,
    mountainTint: 0x283a47,
    cloudCover: 0.62,
    fog: 0xb2c3d0,
    sun: 0xffe6bd,
    light: [0.39, 0.21, -0.90],
    glare: 1.42,
    wind: 0.30,
    rain: 0.0,
    night: 0.0,
    visibility: 0.72,
  },
  coastal_day: {
    shallowColor: 0x166d78,
    deepColor: 0x05344f,
    sky: 0x7cc4ff,
    zenith: 0x0c49a3,
    horizon: 0xcbe9ff,
    cloudRim: 0xfffaf0,
    cloudShadow: 0x6d8aa8,
    mountainTint: 0x294456,
    cloudCover: 0.44,
    fog: 0xaed4f2,
    sun: 0xfff6dc,
    light: [0.33, 0.47, -0.82],
    glare: 2.15,
    wind: 0.34,
    rain: 0.0,
    night: 0.0,
    visibility: 1.0,
  },
  golden_sunset: {
    shallowColor: 0x185a62,
    deepColor: 0x062538,
    sky: 0x8da6c2,
    zenith: 0x1b3460,
    horizon: 0xf0ab72,
    cloudRim: 0xffd7a3,
    cloudShadow: 0x3d4460,
    mountainTint: 0x21293c,
    cloudCover: 0.50,
    fog: 0x9aa2b0,
    sun: 0xffca80,
    light: [0.43, 0.19, -0.88],
    glare: 2.05,
    wind: 0.22,
    rain: 0.0,
    night: 0.0,
    visibility: 0.82,
  },
  midnight_wet: {
    shallowColor: 0x0d3345,
    deepColor: 0x031122,
    sky: 0x2a456e,
    zenith: 0x030b24,
    horizon: 0x28436b,
    cloudRim: 0x486494,
    cloudShadow: 0x0d1a30,
    mountainTint: 0x0a1424,
    cloudCover: 0.28,
    fog: 0x121d33,
    sun: 0xb6d6ff,
    light: [0.33, 0.29, -0.90],
    glare: 1.25,
    wind: 0.36,
    rain: 0.0,
    night: 1.0,
    visibility: 0.60,
  },
  heavy_storm: {
    shallowColor: 0x1a3b45,
    deepColor: 0x061b28,
    sky: 0x526778,
    zenith: 0x182536,
    horizon: 0x5f7489,
    cloudRim: 0x8299b0,
    cloudShadow: 0x23303e,
    mountainTint: 0x1d2934,
    cloudCover: 0.88,
    fog: 0x4b5f73,
    sun: 0xb2cce6,
    light: [0.35, 0.16, -0.92],
    glare: 0.48,
    wind: 0.78,
    rain: 1.0,
    night: 0.0,
    visibility: 0.42,
  },
  winter_overcast: {
    shallowColor: 0x2b5e6d,
    deepColor: 0x123242,
    sky: 0xbccad6,
    zenith: 0x526b85,
    horizon: 0xe0e8f0,
    cloudRim: 0xf2f6fa,
    cloudShadow: 0x6e8094,
    mountainTint: 0x3b4d5d,
    cloudCover: 0.74,
    fog: 0xc2cfdc,
    sun: 0xf2f8ff,
    light: [0.23, 0.28, -0.93],
    glare: 0.88,
    wind: 0.16,
    rain: 0.0,
    night: 0.0,
    visibility: 0.58,
  },
}

// Periodic, band-limited height gradients generated once at startup.
function rippleTexture() {
  const n = 128,
    pixels = new Uint8Array(n * n * 2)
  const dx = new Float32Array(n * n),
    dz = new Float32Array(n * n)
  for (let k = 1; k <= 32; k++) {
    const a = Math.round(Math.sin(k * 2.4) * (2 + k * 0.31)),
      b = 2 + ((k * 7) % 17)
    const weight = 0.18 / Math.hypot(a, b)
    for (let y = 0, i = 0; y < n; y++)
      for (let x = 0; x < n; x++, i++) {
        const slope = Math.cos(((x * a + y * b) * 2 * Math.PI) / n + k * k) * weight
        dx[i] += a * slope
        dz[i] += b * slope
      }
  }
  for (let i = 0; i < n * n; i++) {
    pixels[i * 2] = Math.round(127.5 * (1 + Math.tanh(dx[i])))
    pixels[i * 2 + 1] = Math.round(127.5 * (1 + Math.tanh(dz[i])))
  }
  const t = new THREE.DataTexture(pixels, n, n, THREE.RGFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = 8
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

const vertexShader = `
varying vec3 vWorld;
varying vec2 vUv;
void main(){
  vUv=uv;
  vec4 p=modelMatrix*vec4(position,1.0);
  vWorld=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`

const fragmentShader = `
varying vec3 vWorld;
varying vec2 vUv;
uniform sampler2D ripple;
uniform sampler2D uCloudLut;
#ifdef USE_SHORE
uniform sampler2D shore;
uniform float shoreRange;
#endif
uniform vec2 extent;
uniform vec4 drift;
uniform vec2 cloudDrift;
uniform vec3 shallowColor,deepColor,zenithColor,horizonColor,cloudRim,cloudShadow,mountainTint,fogTint,sun,lightDir;
uniform float wind,glare,tile,foamWidth,shelf,fogFar,fogDensity,cloudCover,rain,night,clockTime;

float hash21(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}

// Fast analytic raindrop rings near camera when raining
vec2 rainRippleSlope(vec2 worldM,float t){
  vec2 cell=floor(worldM);
  vec2 local=fract(worldM)-.5;
  float h=hash21(cell);
  float life=fract(t*1.35+h);
  vec2 center=(vec2(fract(h*13.7),fract(h*29.3))-.5)*.45;
  vec2 diff=local-center;
  float d=length(diff);
  float ring=sin((d-life*.48)*38.)*exp(-abs(d-life*.48)*14.)*(1.-life);
  return diff/max(d,.001)*ring*.38;
}

void main(){
  vec3 ray=cameraPosition-vWorld;
  float dist=max(length(ray),.000001);
  vec3 V=ray/dist;

  // 3-octave rotated normal ripples with distance fade across ALL octaves (stops far dashed aliasing!)
  vec2 p=vWorld.xz/tile;
  mat2 r1=mat2(.80,.60,-.60,.80);
  mat2 r2=mat2(.54,-.84,.84,.54);
  float rippleFade=1.0-smoothstep(tile*18.,tile*62.,dist);
  float microFade=1.0-smoothstep(tile*10.,tile*36.,dist);
  vec2 a=(texture2D(ripple,p*.46+drift.xy*.38).rg*2.0-1.0)*rippleFade;
  vec2 b=((texture2D(ripple,r1*p*1.22+drift.zw*.74).rg*2.0-1.0)*r1)*rippleFade;
  vec2 c=((texture2D(ripple,r2*p*3.15+drift.yx*1.32).rg*2.0-1.0)*r2)*microFade;

  vec2 slope=(a*.80+b*.50+c*.26)*(.020+.14*wind);
  if(rain>.04 && microFade>.05){
    slope+=rainRippleSlope(vWorld.xz/max(tile*.16,.001),clockTime)*rain*microFade*.35;
  }
  vec3 N=normalize(vec3(slope.x,1.0,slope.y));

  // Real shore distance from baked heightfield DataTexture (falls back to plane edges)
  #ifdef USE_SHORE
    float bank=texture2D(shore,vUv).r*shoreRange;
  #else
    vec2 edge=min(vUv,1.0-vUv)*extent;
    float bank=min(edge.x,edge.y);
  #endif
  float depth=smoothstep(0.0,shelf,bank);
  float shallowGlow=(1.0-depth)*(.03+.05*(1.0-night));
  vec3 body=mix(shallowColor*(1.0+shallowGlow),deepColor,depth);
  // Subtle damp rocky bed tint right along the wet waterline
  body=mix(body*vec3(.52,.58,.56),body,smoothstep(0.0,max(shelf*.09,.0001),bank));

  // Reflected environment along R = reflect(-V, N): sky gradient + moving clouds + smooth horizon blend
  vec3 L=normalize(lightDir);
  vec3 R=reflect(-V,N);
  float ry=max(R.y,0.0);
  vec3 rDir=normalize(vec3(R.x,ry+.002,R.z));
  float rMu=clamp(dot(rDir,L),-1.0,1.0);

  vec3 reflSky=mix(horizonColor,zenithColor,pow(max(ry,1e-4),.55));
  float reflMie=pow(max(rMu,1e-4),8.0)*.42+pow(max(rMu,1e-4),56.0)*.72;
  reflSky+=sun*reflMie*(1.0-rain*.58)*(0.38+0.62*(1.0-night));

  // Reflected moving fBm/Worley clouds matching skyDome wind
  vec2 cUv=rDir.xz/(ry+.135)*.16+cloudDrift;
  vec4 cLut=texture2D(uCloudLut,cUv);
  vec4 cLut2=texture2D(uCloudLut,cUv*2.3+vec2(.14,-.09));
  float cShape=mix(cLut.r,cLut.g,.46)-cLut2.b*.16;
  float covTh=mix(.74,.24,clamp(cloudCover,0.0,1.0));
  float cMask=smoothstep(covTh-.14,covTh+.26,cShape)*smoothstep(0.0,.10,ry);
  vec3 cCol=mix(cloudShadow,cloudRim,smoothstep(.24,.80,cLut.g));
  cCol+=sun*pow(max(rMu,1e-4),7.0)*.28*(1.0-rain*.65);
  reflSky=mix(reflSky,cCol,cMask*.78);

  // Smooth horizon aerial blend (replaces fake sine-sum ridge that caused grazing dashed edges)
  float horizMix=1.0-smoothstep(0.0,.095,ry);
  reflSky=mix(reflSky,mix(horizonColor,mountainTint,.22),horizMix*.58);

  // Schlick Fresnel softly capped at grazing angles
  float NdotV=clamp(dot(N,V),0.0,1.0);
  float f=1.0-NdotV;
  float fresnel=clamp(.035+.84*f*f*f*f*f,.06,.88);
  vec3 color=mix(body,reflSky,fresnel);

  // Distance-faded, fwidth anti-aliased shoreline foam (eliminates far waterline staircase dashes!)
  float foamDistFade=1.0-smoothstep(tile*4.0,tile*15.0,dist);
  float bankAA=max(fwidth(bank),.0001);
  float foamAliasFade=1.0-smoothstep(foamWidth*.45,foamWidth*1.4,bankAA);
  if(foamWidth>.000001 && foamDistFade>.01 && foamAliasFade>.01){
    float wavePulse=sin(clockTime*1.35-bank/max(foamWidth*.65,.0001)+a.x*2.2)*.5+.5;
    float foamNoise=a.y*.42+b.x*.28+c.y*.22;
    float foamEdge=bank/max(.000001,foamWidth)+foamNoise*.85-wavePulse*.22;
    float foam=1.0-smoothstep(.10,.95,foamEdge);
    float lacyBreak=smoothstep(-.18,.52,b.y+a.x*.65);
    vec3 foamCol=mix(horizonColor,cloudRim,.55)*(1.0+.14*(1.0-night));
    color=mix(color,foamCol,foam*foamDistFade*foamAliasFade*(.32+.40*lacyBreak)*(1.0-rain*.22));
  }

  // Dual-lobe sun/moon glitter path (tight specular spark + soft shimmering ribbon)
  vec3 H=normalize(V+L);
  float NdotH=max(dot(N,H),1e-4);
  float tightSpark=pow(NdotH,mix(740.0,220.0,wind))*rippleFade;
  float softRibbon=pow(NdotH,mix(76.0,26.0,wind));
  color+=sun*min(2.2,glare*(tightSpark*1.25+softRibbon*.28));

  // Exact FogExp2 sync with scene fog
  float fogAmt=fogDensity>0.0
    ? clamp(1.0-exp(-(fogDensity*fogDensity*dist*dist)),0.0,1.0)
    : smoothstep(.06,1.0,dist/fogFar);
  color=mix(color,fogTint,fogAmt);
  color=clamp(color,vec3(0.0),vec3(12.0));
  gl_FragColor=vec4(color,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function createLakeWater(options: WaterOptions): LakeWater {
  const scale = options.worldScale ?? WORLD_UNITS_PER_METER
  const far = options.cameraFar * (options.fogFarFraction ?? 0.95)
  const width = (options.widthMeters ?? 2400) * scale,
    length = (options.lengthMeters ?? 2400) * scale
  const tile = (options.tileMeters ?? 12) * scale,
    shelf = (options.shallowMeters ?? 14) * scale
  const foamWidth = (options.foamMeters ?? 0.65) * scale
  if (
    ![scale, far, width, length, tile, shelf].every((x) => Number.isFinite(x) && x > 0) ||
    !(foamWidth >= 0)
  )
    throw new RangeError('Invalid water dimensions')

  const ripple = rippleTexture(),
    cloudLut = getSharedCloudLookupTexture(),
    drift = new THREE.Vector4(),
    cloudDrift = new THREE.Vector2()
  const color = () => ({ value: new THREE.Color() })
  const u = {
    ripple: { value: ripple },
    uCloudLut: { value: cloudLut },
    drift: { value: drift },
    cloudDrift: { value: cloudDrift },
    extent: { value: new THREE.Vector2(width, length) },
    shore: { value: options.shoreMap ?? null },
    shoreRange: { value: (options.shoreRangeMeters ?? 32) * scale },
    tile: { value: tile },
    shelf: { value: shelf },
    foamWidth: { value: foamWidth },
    shallowColor: color(),
    deepColor: color(),
    zenithColor: color(),
    horizonColor: color(),
    cloudRim: color(),
    cloudShadow: color(),
    mountainTint: color(),
    fogTint: color(),
    sun: color(),
    lightDir: { value: new THREE.Vector3() },
    wind: { value: 0 },
    glare: { value: 0 },
    fogFar: { value: far },
    fogDensity: { value: 0 },
    cloudCover: { value: 0.5 },
    rain: { value: 0 },
    night: { value: 0 },
    clockTime: { value: 0 },
  }

  const geometry = new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader,
    fragmentShader,
    defines: options.shoreMap ? { USE_SHORE: 1 } : {},
  })
  const mesh = new THREE.Mesh(geometry, material)

  const target = {
    shallowColor: new THREE.Color(),
    deepColor: new THREE.Color(),
    zenithColor: new THREE.Color(),
    horizonColor: new THREE.Color(),
    cloudRim: new THREE.Color(),
    cloudShadow: new THREE.Color(),
    mountainTint: new THREE.Color(),
    fogTint: new THREE.Color(),
    sun: new THREE.Color(),
    lightDir: new THREE.Vector3(),
    cloudCover: 0.5,
    rain: 0,
    night: 0,
  }

  let weather = waterPresets[options.preset ?? 'alpine_mist'],
    remaining = 0,
    override: number | null = null,
    disposed = false
  let externalFogLocked = false

  function blend(t: number) {
    u.shallowColor.value.lerp(target.shallowColor, t)
    u.deepColor.value.lerp(target.deepColor, t)
    u.zenithColor.value.lerp(target.zenithColor, t)
    u.horizonColor.value.lerp(target.horizonColor, t)
    u.cloudRim.value.lerp(target.cloudRim, t)
    u.cloudShadow.value.lerp(target.cloudShadow, t)
    u.mountainTint.value.lerp(target.mountainTint, t)
    u.sun.value.lerp(target.sun, t)
    if (!externalFogLocked) u.fogTint.value.lerp(target.fogTint, t)
    u.lightDir.value.lerp(target.lightDir, t).normalize()
    u.glare.value += (weather.glare - u.glare.value) * t
    u.fogFar.value += (far * weather.visibility - u.fogFar.value) * t
    u.cloudCover.value += (target.cloudCover - u.cloudCover.value) * t
    u.rain.value += (target.rain - u.rain.value) * t
    u.night.value += (target.night - u.night.value) * t
    if (override === null) u.wind.value += (weather.wind - u.wind.value) * t
  }

  function applyWaterPreset(name: WaterPreset, seconds = options.transitionSeconds ?? 1.4) {
    weather = waterPresets[name]
    remaining = Math.max(0, seconds)
    target.shallowColor.setHex(weather.shallowColor)
    target.deepColor.setHex(weather.deepColor)
    target.zenithColor.setHex(weather.zenith)
    target.horizonColor.setHex(weather.horizon)
    target.cloudRim.setHex(weather.cloudRim)
    target.cloudShadow.setHex(weather.cloudShadow)
    target.mountainTint.setHex(weather.mountainTint)
    target.sun.setHex(weather.sun)
    target.cloudCover = weather.cloudCover
    target.rain = weather.rain
    target.night = weather.night
    if (!externalFogLocked) target.fogTint.setHex(weather.fog)
    target.lightDir.fromArray(weather.light).normalize()
    if (!remaining) blend(1)
  }

  function setAtmosphere(cfg: WaterAtmosphereOverride, immediate = true) {
    if (cfg.zenith !== undefined) target.zenithColor.setHex(cfg.zenith)
    if (cfg.horizon !== undefined) target.horizonColor.setHex(cfg.horizon)
    if (cfg.sunGlow !== undefined) target.sun.setHex(cfg.sunGlow)
    if (cfg.cloudRim !== undefined) target.cloudRim.setHex(cfg.cloudRim)
    if (cfg.cloudShadow !== undefined) target.cloudShadow.setHex(cfg.cloudShadow)
    if (cfg.mountainTint !== undefined) target.mountainTint.setHex(cfg.mountainTint)
    if (cfg.cloudCover !== undefined) target.cloudCover = cfg.cloudCover
    if (cfg.rain !== undefined) target.rain = cfg.rain
    if (cfg.night !== undefined) target.night = cfg.night
    if (immediate) blend(1)
  }

  applyWaterPreset(options.preset ?? 'alpine_mist', 0)

  return {
    mesh,
    applyWaterPreset,
    setAtmosphere,
    setFog(colorHex, density) {
      externalFogLocked = true
      u.fogTint.value.setHex(colorHex)
      target.fogTint.setHex(colorHex)
      u.fogDensity.value = Math.max(0, density)
    },
    setWind(strength) {
      override = strength === null ? null : THREE.MathUtils.clamp(strength, 0, 1)
      if (override !== null || remaining === 0) u.wind.value = override ?? weather.wind
    },
    updateWater(dt) {
      if (disposed || dt <= 0 || !Number.isFinite(dt)) return
      if (remaining > 0) {
        blend(Math.min(1, dt / remaining))
        remaining = Math.max(0, remaining - dt)
      }
      u.clockTime.value = (u.clockTime.value + dt) % 8192
      const d = (dt * (0.045 + 1.05 * u.wind.value) * scale) / tile
      drift.set((drift.x + d * 0.36) % 1, (drift.y + d) % 1, (drift.z - d * 0.65) % 1, (drift.w + d * 1.49) % 1)
      const cw = dt * (0.008 + 0.022 * u.rain.value)
      cloudDrift.set((cloudDrift.x + cw) % 100, (cloudDrift.y - cw * 0.42) % 100)
    },
    dispose() {
      if (disposed) return
      disposed = true
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      ripple.dispose()
      // NOTE: cloudLut is shared singleton from cloudRecipes.ts; caller owns shoreMap.
    },
  }
}

/* Integration Notes
Use THREE.WebGLRenderer with a WebGL2 context and a scale-appropriate camera near plane.
const lake = createLakeWater({ cameraFar: camera.far }); scene.add(lake.mesh);
Position the horizontal mesh at lake level. Use an optional shoreMap for irregular banks.
lake.applyWaterPreset('golden_sunset'); call lake.updateWater(dtSeconds) before each render.
Call lake.dispose() on teardown. The scene owns its renderer and any supplied shoreMap.
*/
