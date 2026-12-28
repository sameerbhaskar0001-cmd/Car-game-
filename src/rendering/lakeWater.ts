import * as THREE from 'three'

export const WORLD_UNITS_PER_METER = 0.003388
export type WaterPreset = 'alpine_mist' | 'coastal_day' | 'golden_sunset' | 'midnight_wet' | 'heavy_storm' | 'winter_overcast'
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
  setFog(colorHex: number, density: number): void
  updateWater(dt: number): void
  setWind(strength: number | null): void // 0..1; null restores weather control
  dispose(): void
}
interface Weather {
  shallowColor: number; deepColor: number; sky: number; fog: number; sun: number
  light: [number,number,number]; glare: number; wind: number; visibility: number
}
export const waterPresets: Record<WaterPreset, Weather> = {
  alpine_mist: { shallowColor:0x248f88, deepColor:0x063d4d, sky:0x8fb2c2, fog:0xb2c3d0, sun:0xffebc7, light:[0.39,0.21,-0.90], glare:1.35, wind:.30, visibility:.72 },
  coastal_day: { shallowColor:0x2bc7b2, deepColor:0x045675, sky:0x7cc4ff, fog:0xaed4f2, sun:0xfff9e0, light:[0.33,0.47,-0.82], glare:2.1, wind:.38, visibility:1 },
  golden_sunset: { shallowColor:0x267578, deepColor:0x072d40, sky:0x8da6c2, fog:0xc29378, sun:0xffcf88, light:[0.43,0.19,-0.88], glare:1.95, wind:.24, visibility:.82 },
  midnight_wet: { shallowColor:0x114056, deepColor:0x031121, sky:0x2a456e, fog:0x121d33, sun:0xa0c8ff, light:[0.33,0.29,-0.90], glare:1.05, wind:.40, visibility:.60 },
  heavy_storm: { shallowColor:0x264852, deepColor:0x071d29, sky:0x526778, fog:0x4b5f73, sun:0xaac6d8, light:[0.35,0.16,-0.92], glare:.38, wind:.78, visibility:.42 },
  winter_overcast: { shallowColor:0x4c8a94, deepColor:0x194354, sky:0xbccad6, fog:0xc2cfdc, sun:0xebfaff, light:[0.23,0.28,-0.93], glare:.75, wind:.16, visibility:.58 }
}

// Periodic, band-limited height gradients. Generate once, sample twice per pixel.
function rippleTexture() {
  const n=128, pixels=new Uint8Array(n*n*2)
  const dx=new Float32Array(n*n), dz=new Float32Array(n*n)
  for(let k=1;k<=32;k++) {
    const a=Math.round(Math.sin(k*2.4)*(2+k*.31)), b=2+(k*7)%17
    const weight=.18/Math.hypot(a,b)
    for(let y=0,i=0;y<n;y++) for(let x=0;x<n;x++,i++) {
      const slope=Math.cos((x*a+y*b)*2*Math.PI/n+k*k)*weight
      dx[i]+=a*slope; dz[i]+=b*slope
    }
  }
  for(let i=0;i<n*n;i++) {
    pixels[i*2]=Math.round(127.5*(1+Math.tanh(dx[i])))
    pixels[i*2+1]=Math.round(127.5*(1+Math.tanh(dz[i])))
  }
  const t=new THREE.DataTexture(pixels,n,n,THREE.RGFormat)
  t.wrapS=t.wrapT=THREE.RepeatWrapping
  t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter
  t.generateMipmaps=true; t.needsUpdate=true
  return t
}
const vertexShader=`
varying vec3 vWorld;
varying vec2 vUv;
void main(){
  vUv=uv;
  vec4 p=modelMatrix*vec4(position,1.0);
  vWorld=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`
const fragmentShader=`
varying vec3 vWorld;
varying vec2 vUv;
uniform sampler2D ripple;
#ifdef USE_SHORE
uniform sampler2D shore;
uniform float shoreRange;
#endif
uniform vec2 extent;
uniform vec4 drift;
uniform vec3 shallowColor, deepColor, sky, fogTint, sun, lightDir;
uniform float wind, glare, tile, foamWidth, shelf, fogFar, fogDensity;
void main(){
  vec2 p=vWorld.xz/tile;
  mat2 rot=mat2(.8,.6,-.6,.8);
  vec2 a=texture2D(ripple,p+drift.xy).rg*2.0-1.0;
  vec2 b=(texture2D(ripple,rot*p*2.71+drift.zw).rg*2.0-1.0)*rot;
  vec2 slope=(a+.52*b)*(.026+.20*wind);
  vec3 N=normalize(vec3(slope.x,1.0,slope.y));
  vec3 ray=cameraPosition-vWorld;
  float dist=max(length(ray),.000001);
  vec3 V=ray/dist;
  #ifdef USE_SHORE
    float bank=texture2D(shore,vUv).r*shoreRange;
  #else
    vec2 edge=min(vUv,1.0-vUv)*extent;
    float bank=min(edge.x,edge.y);
  #endif
  float depth=smoothstep(0.0,shelf,bank);
  vec3 body=mix(shallowColor,deepColor,depth);
  float f=1.0-clamp(dot(N,V),0.0,1.0);
  float fresnel=.04+.82*f*f*f*f;
  vec3 color=mix(body,sky,fresnel*0.76);
  float foam=1.0-smoothstep(.15,1.0,bank/max(.0000001,foamWidth)+a.y*.32+b.x*.18);
  color=mix(color,sky*1.18,foam*.58*step(.0000001,foamWidth));
  vec3 H=normalize(V+normalize(lightDir));
  float spec=pow(max(dot(N,H),1e-4),mix(900.0,220.0,wind));
  color+=sun*min(1.45,glare*spec);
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
  const scale=options.worldScale??WORLD_UNITS_PER_METER
  const far=options.cameraFar*(options.fogFarFraction??.95)
  const width=(options.widthMeters??2400)*scale, length=(options.lengthMeters??2400)*scale
  const tile=(options.tileMeters??12)*scale, shelf=(options.shallowMeters??14)*scale
  const foamWidth=(options.foamMeters??.65)*scale
  if(![scale,far,width,length,tile,shelf].every(x=>Number.isFinite(x)&&x>0)||!(foamWidth>=0)) throw new RangeError('Invalid water dimensions')
  const ripple=rippleTexture(), drift=new THREE.Vector4()
  const color=()=>({value:new THREE.Color()})
  const u={
    ripple:{value:ripple}, drift:{value:drift}, extent:{value:new THREE.Vector2(width,length)},
    shore:{value:options.shoreMap??null}, shoreRange:{value:(options.shoreRangeMeters??32)*scale},
    tile:{value:tile}, shelf:{value:shelf}, foamWidth:{value:foamWidth},
    shallowColor:color(),deepColor:color(),sky:color(),fogTint:color(),sun:color(),
    lightDir:{value:new THREE.Vector3()},wind:{value:0},glare:{value:0},fogFar:{value:far},fogDensity:{value:0}
  }
  const geometry=new THREE.PlaneGeometry(width,length).rotateX(-Math.PI/2)
  const material=new THREE.ShaderMaterial({uniforms:u,vertexShader,fragmentShader,defines:options.shoreMap?{USE_SHORE:1}:{}})
  const mesh=new THREE.Mesh(geometry,material)
  const target={shallowColor:new THREE.Color(),deepColor:new THREE.Color(),sky:new THREE.Color(),fogTint:new THREE.Color(),sun:new THREE.Color(),lightDir:new THREE.Vector3()}
  let weather=waterPresets[options.preset??'alpine_mist'], remaining=0, override:number|null=null, disposed=false
  let externalFogLocked=false
  function blend(t:number){
    u.shallowColor.value.lerp(target.shallowColor,t); u.deepColor.value.lerp(target.deepColor,t)
    u.sky.value.lerp(target.sky,t); u.sun.value.lerp(target.sun,t)
    if(!externalFogLocked) u.fogTint.value.lerp(target.fogTint,t)
    u.lightDir.value.lerp(target.lightDir,t)
    u.glare.value+=(weather.glare-u.glare.value)*t
    u.fogFar.value+=(far*weather.visibility-u.fogFar.value)*t
    if(override===null) u.wind.value+=(weather.wind-u.wind.value)*t
  }
  function applyWaterPreset(name:WaterPreset,seconds=options.transitionSeconds??1.4){
    weather=waterPresets[name]; remaining=Math.max(0,seconds)
    target.shallowColor.setHex(weather.shallowColor); target.deepColor.setHex(weather.deepColor)
    target.sky.setHex(weather.sky); target.sun.setHex(weather.sun)
    if(!externalFogLocked) target.fogTint.setHex(weather.fog)
    target.lightDir.fromArray(weather.light).normalize()
    if(!remaining) blend(1)
  }
  applyWaterPreset(options.preset??'alpine_mist',0)
  return {mesh,applyWaterPreset,
    setFog(colorHex,density){
      externalFogLocked=true
      u.fogTint.value.setHex(colorHex)
      target.fogTint.setHex(colorHex)
      u.fogDensity.value=Math.max(0,density)
    },
    setWind(strength){
      override=strength===null?null:THREE.MathUtils.clamp(strength,0,1)
      if(override!==null||remaining===0) u.wind.value=override??weather.wind
    },
    updateWater(dt){
      if(disposed||dt<=0||!Number.isFinite(dt)) return
      if(remaining>0){blend(Math.min(1,dt/remaining));remaining=Math.max(0,remaining-dt)}
      const d=dt*(.05+1.2*u.wind.value)*scale/tile
      drift.set((drift.x+d*.36)%1,(drift.y+d)%1,(drift.z-d*.65)%1,(drift.w+d*1.49)%1)
    },
    dispose(){
      if(disposed) return
      disposed=true; mesh.removeFromParent(); geometry.dispose(); material.dispose(); ripple.dispose()
    }
  }
}

/* Integration Notes
Use THREE.WebGLRenderer with a WebGL2 context and a scale-appropriate camera near plane.
const lake = createLakeWater({ cameraFar: camera.far }); scene.add(lake.mesh);
Position the horizontal mesh at lake level. Use an optional shoreMap for irregular banks.
lake.applyWaterPreset('golden_sunset'); call lake.updateWater(dtSeconds) before each render.
Call lake.dispose() on teardown. The scene owns its renderer and any supplied shoreMap.
*/
