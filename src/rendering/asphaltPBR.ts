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
  setCarGrounding?(pos:T.Vector3, fwdX:number, fwdZ:number, halfW:number, halfL:number, brake:number, nightFactor:number):void;
  setLampStreaks?(positions:ReadonlyArray<T.Vector3>, count:number, colorHex:number, strength:number):void;
  setPlanarMirror?(tex:T.Texture|null, projMatrix:T.Matrix4|null, planeY:number, strength:number):void;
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
varying vec3 apWorldPos;
uniform sampler2D apPacked;
uniform sampler2D apMirrorTex;
uniform mat4 apMirrorProj;
uniform float apHasMirror,apMirrorPlaneY,apMirrorStrength;
uniform float apWidth,apTile,apSlope,apBasin,apRadius,apTunnel,uTime,uWetness;
uniform float apSnow,apRain,apDry,apPool,apAbsorb,apLimit;
uniform vec3 apCarPos;
uniform vec2 apCarFwd,apCarHalf;
uniform float apCarBrake,apNight,apHasCar;
uniform vec3 apLampPos[6];
uniform vec3 apLampCol;
uniform float apLampCount,apLampStrength;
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
    apMirrorTex:{value:null as T.Texture|null},
    apMirrorProj:{value:new T.Matrix4()},
    apHasMirror:{value:0},apMirrorPlaneY:{value:0},apMirrorStrength:{value:1},
    apUV:{value:new T.Vector2(...(options.uvScaleMeters??[width,10]))},
    apOffset:{value:new T.Vector2(...(options.offsetMeters??[0,0]))},
    apWidth:{value:width},apTile:{value:tile},apBasin:{value:basin},apRadius:{value:radius},
    apSlope:{value:(options.reliefMeters??.00085)*maps.packed.image.width/tile},
    apTunnel:{value:unit(options.tunnelFactor??0)},uTime:{value:0},uWetness:{value:0},
    apSnow:{value:0},apRain:{value:0},apDry:{value:0},apPool:{value:0},apAbsorb:{value:0},apLimit:{value:1},
    apCarPos:{value:new T.Vector3(0,-999,0)},
    apCarFwd:{value:new T.Vector2(0,-1)},
    apCarHalf:{value:new T.Vector2(0.0033,0.0075)},
    apCarBrake:{value:0},apNight:{value:0},apHasCar:{value:0},
    apLampPos:{value:Array.from({length:6},()=>new T.Vector3(0,-999,0))},
    apLampCol:{value:new T.Color(0xdbeafe)},
    apLampCount:{value:0},apLampStrength:{value:0}
  };
  const opaqueAnchor='#include <opaque_fragment>';
  const postEffects=`
{
  vec3 apToCam=cameraPosition-apWorldPos;
  float apDist=max(length(apToCam),1e-5);
  vec3 apV=apToCam/apDist;
  float apNoH=clamp(apV.y,.01,1.);
  float apSmooth=clamp(apWater*.88+uWetness*.18,0.,1.);
  // 1. Local road-fitted planar mirror reflection (car, pylon, cables, sky!)
  if(apHasMirror>.5 && apTunnel<.85 && apSmooth>.04){
    vec4 mp=apMirrorProj*vec4(apWorldPos,1.);
    if(mp.w>1e-4){
      vec2 muv=mp.xy/mp.w*.5+.5;
      vec2 mw=(apDetail.rg-vec2(127./255.))*(.04+.12*(1.-apSmooth))*vec2(.09,.28)*(.35+apNoH);
      vec2 mSamp=clamp(muv+mw,.002,.998);
      float mEdge=1.-smoothstep(.42,.5,max(abs(muv.x-.5),abs(muv.y-.5)));
      float mElev=1.-smoothstep(.004,.013,abs(apWorldPos.y-apMirrorPlaneY));
      float mDist=1.-smoothstep(.16,.38,apDist);
      float mMask=mEdge*mElev*mDist*(1.-apTunnel);
      if(mMask>.005){
        float mLod=clamp((1.-apSmooth)*3.2+apDist*6.5,0.,4.2);
        vec3 mCol=textureLod(apMirrorTex,mSamp,mLod).rgb;
        mCol=clamp(mCol,vec3(0.),vec3(4.5));
        float mFres=.04+.96*pow(1.-apNoH,5.);
        float mRefl=(.04+uWetness*.70)*(.28+.72*apSmooth)*(.30+.70*mFres)*mMask*apMirrorStrength;
        outgoingLight=mix(outgoingLight,mCol,clamp(mRefl,0.,.72));
      }
    }
  }
  // 2. Analytic wet-road lamp / tunnel LED reflection streaks (zero extra draw calls!)
  if(apLampStrength>.005 && apLampCount>.5){
    vec2 apCamXZ=normalize(apV.xz+vec2(1e-5,0.));
    vec2 apCamSide=vec2(-apCamXZ.y,apCamXZ.x);
    float streakMask=mix(.24,1.,apSmooth)*apLampStrength;
    vec3 lampSum=vec3(0.);
    for(int i=0;i<6;i++){
      if(float(i)>=apLampCount)break;
      vec2 dL=apWorldPos.xz-apLampPos[i].xz;
      float along=dot(dL,apCamXZ);
      float side=dot(dL,apCamSide);
      float lH=max(apLampPos[i].y-apWorldPos.y,.004);
      float latSigma=.0045+lH*.22;
      float pool=exp(-dot(dL,dL)/max(lH*lH*5.5,1e-6))*.16;
      float streak=exp(-(side*side)/max(latSigma*latSigma,1e-6))*smoothstep(-lH*1.2,lH*.6,along)*exp(-max(0.,along)/max(lH*4.8,1e-5))*streakMask;
      lampSum+=apLampCol*(pool+streak*.58);
    }
    outgoingLight+=min(lampSum,vec3(1.6));
  }
  // 3. SHUTO-style road-space super-ellipse car AO + red taillight ground bounce
  if(apHasCar>.5){
    vec2 dCar=(apWorldPos.xz-apCarPos.xz);
    vec2 carRight=vec2(-apCarFwd.y,apCarFwd.x);
    float cx=dot(dCar,carRight);
    float cz=dot(dCar,apCarFwd);
    float sx=max(apCarHalf.x*1.12,1e-4);
    float sz=max(apCarHalf.y*1.04,1e-4);
    float ax=cx/sx, az=cz/sz;
    float core=exp(-(ax*ax*ax*ax)-(az*az*az*az*az*az));
    float halo=exp(-(ax*ax)/3.2-(az*az)/2.0)*.24;
    float yClear=1.-smoothstep(.002,.008,abs(apWorldPos.y-apCarPos.y));
    float aoStr=mix(.64,.86,apNight)*yClear;
    outgoingLight*=1.-clamp(core*aoStr+halo*aoStr*.75,0.,.92);
    // Additive crimson taillight bounce onto wet tarmac behind rear bumper
    float rearOff=-cz-(apCarHalf.y+.0018);
    float tailMask=smoothstep(-.002,.002,rearOff)*exp(-max(0.,rearOff)/.009)*yClear;
    float tailLat=exp(-pow((abs(cx)-apCarHalf.x*.68)/max(apCarHalf.x*.56,1e-4),2.));
    float tailPow=tailMask*tailLat*mix(.28,1.,apNight)*(.30+.70*uWetness)*(1.+2.6*apCarBrake);
    outgoingLight+=vec3(.095,.003,.002)*tailPow*3.0;
  }
}
`;
  if(supported){
    material.customProgramCacheKey=()=>`apbr-6-${quality}-${options.coordinates??'world'}`;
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
        const worldPosStmt=`
          vec4 apWp=vec4(transformed,1.);
          #ifdef USE_BATCHING
            apWp=batchingMatrix*apWp;
          #endif
          #ifdef USE_INSTANCING
            apWp=instanceMatrix*apWp;
          #endif
          apWorldPos=(modelMatrix*apWp).xyz;`;
        s.vertexShader='varying vec2 apMeters; varying vec3 apWorldPos; uniform vec2 apUV,apOffset; uniform float apInvScale;\n'+s.vertexShader.replace(project,project+'\n'+position+'\n'+worldPosStmt+'\n');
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
            vec3 totalSpecular=min(apShoulder(apDirect+apInd,apLimit*1.12),vec3(5.2));`)
          .replace(opaqueAnchor,postEffects+'\n'+opaqueAnchor);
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
    setCarGrounding(pos,fwdX,fwdZ,halfW,halfL,brake,nightFactor){
      u.apHasCar.value=1;
      u.apCarPos.value.copy(pos);
      const fl=Math.hypot(fwdX,fwdZ)||1;
      u.apCarFwd.value.set(fwdX/fl,fwdZ/fl);
      u.apCarHalf.value.set(Math.max(0.001,halfW),Math.max(0.002,halfL));
      u.apCarBrake.value=unit(brake);
      u.apNight.value=unit(nightFactor);
    },
    setLampStreaks(positions,count,colorHex,strength){
      const n=Math.min(6,Math.max(0,count|0));
      u.apLampCount.value=n;
      u.apLampCol.value.setHex(colorHex);
      u.apLampStrength.value=Math.max(0,strength);
      const arr=u.apLampPos.value;
      for(let i=0;i<n;i++) if(positions[i]) arr[i].copy(positions[i]);
    },
    setPlanarMirror(tex,projMatrix,planeY,strength){
      if(tex && projMatrix && strength>0.01){
        u.apMirrorTex.value=tex;
        u.apMirrorProj.value.copy(projMatrix);
        u.apMirrorPlaneY.value=planeY;
        u.apMirrorStrength.value=T.MathUtils.clamp(strength,0,1.25);
        u.apHasMirror.value=1;
      } else {
        u.apHasMirror.value=0;
      }
    },
    dispose(){
      if(disposed)return; disposed=true;
      material.dispose();u.apPacked.value=null;u.apMirrorTex.value=null;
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
