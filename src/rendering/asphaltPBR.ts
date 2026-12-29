import * as T from 'three';

export const WORLD_UNITS_PER_METER = 0.003388;
export type AsphaltQuality = 'low' | 'medium' | 'high';
export interface AsphaltWeather {
  wetness: number; snow: number; rain: number; dryRoughness: number;
  puddleRoughness: number; absorption: number; maxSpecularIntensity: number;
}
function weather(wetness:number, snow:number, rain:number, dryRoughness:number,
  puddleRoughness:number, absorption:number, maxSpecularIntensity:number): AsphaltWeather {
  return {wetness,snow,rain,dryRoughness,puddleRoughness,absorption,maxSpecularIntensity};
}
export const asphaltPresets = {
  dry_day: weather(0,0,0,.78,.16,.76,.64),
  alpine_mist: weather(.58,0,.12,.54,.10,.58,.72),
  golden_sunset: weather(.48,0,0,.58,.11,.62,.74),
  midnight_wet: weather(.72,0,.25,.48,.08,.52,.82),
  heavy_storm: weather(.82,0,.78,.44,.07,.48,.86),
  winter_snow: weather(.42,1,0,.64,.13,.66,.68)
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
  uvScaleMeters?: readonly [number,number];
  offsetMeters?: readonly [number,number];
  roadWidthMeters?: number;
  aggregateTileMeters?: number;
  /** Height of micro relief in meters, converted to slope using texel pitch. */
  reliefMeters?: number;
  puddleScaleMeters?: number;
  rippleRadiusMeters?: number;
  maps?: AsphaltMaps;
  source?: T.MeshStandardMaterial;
  useExistingMaps?: boolean;
  /** Optional color multiplier to harmonize bright GLB road textures with the curved ribbon. */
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
  setTunnelFactor(value:number):void;
  setRipples(enabled:boolean):void;
  setQuality(value:AsphaltQuality):void;
  dispose(): void;
}

/** Deterministic wrapped value noise; no DOM, canvas, workers or network needed. */
export function createProceduralAsphaltMaps(size:512|1024=512, seed=9321):AsphaltMaps {
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const data=new Uint8Array(size*size*4), heights=new Float32Array(size*size);
  const field=Float32Array.from({length:64},rand);
  const at=(x:number,y:number)=>field[(x&7)+8*(y&7)];
  const smooth=(v:number)=>v*v*(3-2*v);
  const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
  for(let i=0;i<heights.length;i++) heights[i]=.68*rand()+.32*rand();
  const h=(x:number,y:number)=>heights[(x&(size-1))+size*(y&(size-1))];
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=4*(y*size+x), u=x*8/size,v=y*8/size,a=u|0,b=v|0;
    const fx=smooth(u-a),fy=smooth(v-b);
    data[i]=127.5+127*(h(x+1,y)-h(x-1,y));
    data[i+1]=127.5+127*(h(x,y+1)-h(x,y-1));
    data[i+2]=255*h(x,y);
    data[i+3]=255*mix(mix(at(a,b),at(a+1,b),fx),mix(at(a,b+1),at(a+1,b+1),fx),fy);
  }
  const packed=new T.DataTexture(data,size,size,T.RGBAFormat);
  packed.wrapS=packed.wrapT=T.RepeatWrapping;
  packed.generateMipmaps=true; packed.magFilter=T.LinearFilter;
  packed.minFilter=T.LinearMipmapLinearFilter; packed.needsUpdate=true;
  return {packed,dispose:()=>packed.dispose()};
}

const declarations=`
varying vec2 apMeters;
uniform sampler2D apPacked;
uniform float apWidth,apTile,apSlope,apBasin,apRadius,apTunnel,uTime,uWetness;
uniform float apSnow,apRain,apDry,apPool,apAbsorb,apLimit;
float apNoise(vec2 p){return texture2D(apPacked,p).a;}
float apTerrain(vec2 p){
  mat2 rot=mat2(.8,.6,-.6,.8);
  float s=.64*apNoise(p)+.36*apNoise(rot*p*2.13+.32);
#if AP_LEVEL > 0
  s=mix(s,apNoise(p*4.51+.21),.17);
#endif
#if AP_LEVEL > 1
  s=mix(s,apNoise(rot*p*9.17),.09);
#endif
  return s;
}
#if AP_LEVEL > 0
vec2 apRing(vec2 p,float phase){
  vec2 cell=floor(p);
  vec3 r=fract(vec3(cell.xyx)*vec3(.1031,.11369,.13787));
  r+=dot(r,r.yzx+19.19);
  r=fract((r.xxy+r.yzz)*r.zyx);
  vec2 q=fract(p)-.5-(r.xy-.5)*.28;
  float age=fract(uTime*1.25+r.z+phase);
  float d=length(q), x=d-.32*age;
  return q/max(.001,d)*sin(x*112.)*(1.-smoothstep(.0,.055,abs(x)))*age*(1.-age)*4.;
}
#endif
// Linear HDR, hue preserving. Identity up to 45%, C1 shoulder asymptotic to cap.
vec3 apShoulder(vec3 rgb,float cap){
  float peak=max(max(rgb.r,rgb.g),rgb.b);
  float excess=max(peak-.45*cap,0.);
  float mapped=.45*cap+(.55*cap)*(excess/(.55*cap+excess));
  return rgb*min(1.,mapped/max(peak,1e-4));
}`;
const surface=`
vec4 apDetail=texture2D(apPacked,apMeters/apTile);
#if AP_LEVEL > 0
// Isotropic mip selection loses fine aggregate at glancing angles. Retain
// larger chips with one rotated lower-frequency sample, also mip filtered.
mat2 apRot=mat2(.8,.6,-.6,.8);
vec3 apChips=texture2D(apPacked,apRot*apMeters/(apTile*4.25)).rgb-.5;
apDetail.rg+=.36*(apChips.rg*apRot);
apDetail.b=clamp(apDetail.b+.44*apChips.b,0.,1.);
#endif
float apGrain=apDetail.b-.5;
float apEdge=abs(apMeters.x)*2./max(apWidth,1e-4);
// Four-lane mountain road wear bands; dark damp tyre channels smoothly blended along lanes.
float apTrack=1.-smoothstep(.04,.22,abs(abs(apEdge-.5)-.20));
// Gentle isotropic multi-scale dampness (no zebra-striped diagonal ovals!).
float apHeight=apTerrain(apMeters/max(apBasin*1.45,1e-4))+.018*apGrain-.08*apTrack;
float apWaterline=mix(.14,.56,uWetness);
float apAA=.04+min(fwidth(apHeight),.10);
float apWater=(1.-smoothstep(apWaterline-apAA,apWaterline+apAA,apHeight))*smoothstep(.08,.45,uWetness)*.66*mix(1.,.28,apTunnel);
float apFrost=apSnow*smoothstep(.78,.99,apEdge+.13*(apHeight-.5)+.05*apGrain);
apWater*=1.-apFrost;
float apDamp=uWetness*(.38+.18*apTrack);
diffuseColor.rgb*=mix(1.,.85,apTrack)*(1.+apGrain*.22*(1.-.45*apWater));
diffuseColor.rgb*=mix(1.,apAbsorb,mix(apDamp*0.58,0.88,apWater));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.37,.41)*(1.+.24*apGrain),apFrost);
float apMatte=clamp(apDry-.06*apTrack+.08*apGrain+.16*(roughnessFactor-1.),.30,.82);
roughnessFactor=mix(mix(apMatte-.15*apDamp,apPool,apWater),.84,apFrost);
`;
const normals=`
// Differential road frame in view space. Normalize safely for tiny world units & mediump mobile GPUs.
vec3 apDx=dFdx(-vViewPosition)*apInvScale,apDy=dFdy(-vViewPosition)*apInvScale;
vec2 apUx=dFdx(apMeters),apUy=dFdy(apMeters);
float apDet=apUx.x*apUy.y-apUx.y*apUx.x;
float apSign=apDet>=0.?1.:-1.;
vec3 apT=(apDx*apUy.y-apDy*apUx.y)*apSign;
vec3 apB=(apDy*apUx.x-apDx*apUy.x)*apSign;
apT/=max(1e-5,length(apT)); apB/=max(1e-5,length(apB));
vec3 apViewDir=vViewPosition/max(1e-5,length(vViewPosition));
float apGrazing=1.-abs(dot(apFlat,apViewDir));
vec2 apPerturb=(apDetail.rg-vec2(127./255.))*apSlope*(1.+.8*apGrazing)*(1.-.32*apTrack)*(1.-.85*apWater);
#if AP_LEVEL > 0
float apActivity=apRain*apWater*(1.-apTunnel)*smoothstep(.35,.51,uWetness);
vec2 apCell=apMeters*(.32/max(apRadius,1e-4));
apActivity*=1.-smoothstep(.015,.12,length(fwidth(apCell)));
if(apActivity>.001){
  vec2 rings=apRing(apCell,0.);
#if AP_LEVEL > 1
  rings+=apRing(apCell+.5,.47);
#endif
  apPerturb+=rings*(.033*apActivity);
}
#endif
vec3 apNormOut=mix(normal,apFlat,.78*apWater)+apT*apPerturb.x+apB*apPerturb.y;
normal=apNormOut/max(1e-5,length(apNormOut));
`;
const project='#include <project_vertex>', rough='#include <roughnessmap_fragment>', norm='#include <normal_fragment_maps>';
const spec=/vec3\s+totalSpecular\s*=\s*reflectedLight\.directSpecular\s*\+\s*reflectedLight\.indirectSpecular\s*;/;
// Standard shader anchors checked against npm r160 and r170. Three translates its
// GLSL syntax to ES 3.00 on WebGL2. On unknown layouts fail matte, not unclamped.
export function createAsphaltPBR(options:AsphaltOptions={}):AsphaltController {
  const scale=options.worldScale??WORLD_UNITS_PER_METER;
  const width=options.roadWidthMeters??options.uvScaleMeters?.[0]??7.2;
  const tile=options.aggregateTileMeters??1.6, basin=options.puddleScaleMeters??16;
  const radius=options.rippleRadiusMeters??.135;
  if(![scale,width,tile,basin,radius].every(x=>Number.isFinite(x)&&x>0)) throw new RangeError('Asphalt lengths and worldScale must be positive');
  let quality=options.quality??'medium', enabled=options.ripples??true;
  const own=!options.maps, maps=options.maps??createProceduralAsphaltMaps(quality==='high'?1024:512);
  const material=new T.MeshStandardMaterial({color:options.tintHex??0x454c58});
  const source=options.source;
  if(source && options.useExistingMaps!==false){
    material.copy(source); // Standard fields only; never inherit Physical clearcoat or custom callbacks.
    if(options.tintHex!==undefined) material.color.setHex(options.tintHex);
    else if(!source.map && source.color.getHex()===0xffffff) material.color.setHex(0x454c58);
    material.emissive.set(0); material.emissiveMap=null;
  }
  material.name='Asphalt PBR'; material.metalness=0; material.metalnessMap=null;
  material.roughness=source && options.useExistingMaps!==false ? source.roughness : 1;
  const shader=T.ShaderLib.standard;
  const compatible=(v:string,f:string)=>v.includes(project)&&f.includes(rough)&&f.includes(norm)&&spec.test(f);
  const supported=compatible(shader.vertexShader,shader.fragmentShader);
  if(!supported){material.roughness=1;material.roughnessMap=null;material.envMapIntensity=0;console.warn('Unknown standard shader: using matte asphalt fallback');}
  const initial=asphaltPresets[options.preset??'dry_day'];
  const target={...initial,maxSpecularIntensity:options.maxSpecularIntensity??initial.maxSpecularIntensity};
  const current={...target};
  const keys=Object.keys(current) as (keyof AsphaltWeather)[];
  const unit=(n:number)=>T.MathUtils.clamp(n,0,1);
  const u={
    apPacked:{value:maps.packed as T.Texture|null},apInvScale:{value:1/scale},
    apUV:{value:new T.Vector2(...(options.uvScaleMeters??[width,10]))},
    apOffset:{value:new T.Vector2(...(options.offsetMeters??[0,0]))},
    apWidth:{value:width},apTile:{value:tile},apBasin:{value:basin},apRadius:{value:radius},
    apSlope:{value:(options.reliefMeters??.00085)*maps.packed.image.width/tile},
    apTunnel:{value:unit(options.tunnelFactor??0)},uTime:{value:0},uWetness:{value:0},
    apSnow:{value:0},apRain:{value:0},apDry:{value:0},apPool:{value:0},apAbsorb:{value:0},apLimit:{value:1}
  };
  if(supported){
    material.customProgramCacheKey=()=>`apbr-5-${quality}-${options.coordinates??'world'}`;
    material.onBeforeCompile=(s,renderer)=>{
      try {
        if(!renderer.capabilities.isWebGL2 || !compatible(s.vertexShader,s.fragmentShader)) {
          console.warn('[AsphaltPBR] Falling back to standard matte material');
          return;
        }
        Object.assign(s.uniforms,u);
        const position=options.coordinates==='uv'?'apMeters=(uv-vec2(.5,0.))*apUV+apOffset;':`
          vec4 apPos=vec4(transformed,1.);
          #ifdef USE_BATCHING
            apPos=batchingMatrix*apPos;
          #endif
          #ifdef USE_INSTANCING
            apPos=instanceMatrix*apPos;
          #endif
          apMeters=(modelMatrix*apPos).xz*apInvScale+apOffset;`;
        s.vertexShader='varying vec2 apMeters; uniform vec2 apUV,apOffset; uniform float apInvScale;\n'+s.vertexShader.replace(project,project+'\n'+position+'\n');
        const level={low:0,medium:1,high:2}[quality];
        s.fragmentShader=`#define AP_LEVEL ${level}\nuniform float apInvScale;\n${declarations}\n`+s.fragmentShader
          .replace(rough,rough+'\n'+surface)
          .replace(norm,'vec3 apFlat=normal;\n'+norm+'\n'+normals)
          .replace(spec,`// Balanced wet-tarmac reflection: dark charcoal grain + crisp grazing puddle sheen, suppressed in tunnel.
            float apNdotV=clamp(abs(dot(normal,apViewDir)),0.,1.);
            float apFres=1.-apNdotV;
            float apFresnel=mix(.24,1.,apFres*apFres*apFres);
            float apCover=mix(1.,.14,apTunnel);
            float apBudget=apLimit*mix(.34,.82,apWater)*mix(1.,.55,apTunnel)*(1.+.10*apGrain);
            vec3 apDirect=apShoulder(reflectedLight.directSpecular,apBudget);
            vec3 apInd=reflectedLight.indirectSpecular*mix(.24,.88,apWater)*apFresnel*apCover;
            vec3 totalSpecular=min(apShoulder(apDirect+apInd,apLimit*1.12),vec3(5.2));`);
      } catch (err) {
        console.warn('[AsphaltPBR] Shader patch skipped:', err);
      }
    };
  }
  let disposed=false;
  function sync(){
    u.uWetness.value=unit(current.wetness);u.apSnow.value=unit(current.snow);
    u.apRain.value=enabled?unit(current.rain):0;u.apDry.value=unit(current.dryRoughness);
    u.apPool.value=T.MathUtils.clamp(current.puddleRoughness,.065,.28);
    u.apAbsorb.value=unit(current.absorption);u.apLimit.value=Math.max(.001,current.maxSpecularIntensity);
  }
  sync();
  return {material,current,target,supported,
    applyAsphaltPreset(name,immediate=false){
      Object.assign(target,asphaltPresets[name]);
      if(options.maxSpecularIntensity!==undefined) target.maxSpecularIntensity=options.maxSpecularIntensity;
      if(immediate){Object.assign(current,target);sync();}
    },
    updateAsphaltWeather(dt){
      if(disposed || !Number.isFinite(dt)) return;
      const seconds=Math.max(0,dt),tau=options.transitionSeconds??1.15;
      const t=tau<=0?1:-Math.expm1(-seconds/tau);
      for(const key of keys) current[key]+=(target[key]-current[key])*t;
      u.uTime.value=(u.uTime.value+seconds)%320; sync();
    },
    setTunnelFactor(value){u.apTunnel.value=unit(value);},
    setRipples(value){enabled=value;sync();},
    setQuality(value){if(value!==quality){quality=value;material.needsUpdate=true;}},
    dispose(){
      if(disposed)return; disposed=true;
      material.dispose();u.apPacked.value=null;
      material.onBeforeCompile=T.Material.prototype.onBeforeCompile;
      material.customProgramCacheKey=T.Material.prototype.customProgramCacheKey;
      if(own)maps.dispose();
    }
  };
}
export function applyAsphaltPreset(road:AsphaltController,preset:AsphaltPreset,immediate=false){road.applyAsphaltPreset(preset,immediate);}
export function updateAsphaltWeather(road:AsphaltController,dt:number){road.updateAsphaltWeather(dt);}

/* Integration Notes
Use WebGLRenderer with a WebGL2 context; renderer.setPixelRatio(Math.min(devicePixelRatio,1.75)).
For road_surface_tile, bridge_asphalt_top or tunnel_asphalt_top, save each original
Standard material slot. const road=createAsphaltPBR({source:original,useExistingMaps:true,
 coordinates:'uv',uvScaleMeters:[7.2,12],offsetMeters:[0,tileStartMeters],
 tunnelFactor:mesh.name==='tunnel_asphalt_top'?1:0}); mesh.material=road.material;
mesh.receiveShadow=true; enable renderer shadows and supply scene.environment (PMREM).
Use actual deck dimensions. Ribbon UV0: U across both lanes, V cumulative distance
in meters with uvScaleMeters:[widthMeters,1]. Existing map transforms stay intact.
World XZ mode is for straight roads; recenter via offsetMeters for floating origins.
Set fog near/far, light ranges and shadow camera distances to meters * worldScale.
Use light/PMREM LED strips for tunnels; no screen-space or planar reflections.
road.applyAsphaltPreset('alpine_mist'); call road.updateAsphaltWeather(dtSeconds)
once per frame per controller. Low skips rings; high adds a second ring layer.
Restore originals, road.dispose(), then dispose any caller-shared maps once. Source
textures, scene environment and renderer stay caller-owned. Do not clone patched materials.
*/
