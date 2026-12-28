import * as THREE from 'three'
import { getSharedCloudLookupTexture } from './cloudRecipes'

export const WORLD_UNITS_PER_METER = 0.003388
export type SkyQuality = 'low' | 'medium' | 'high'
export type SkyPreset =
  | 'coastal_day'
  | 'alpine_mist'
  | 'golden_sunset'
  | 'midnight_clear'
  | 'heavy_storm'
  | 'winter_overcast'
export interface SkyOptions {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  worldScale?: number
  cameraFar?: number
  quality?: SkyQuality
  preset?: SkyPreset
  transitionSeconds?: number
  sunRadiusDegrees?: number
  moonRadiusDegrees?: number
  coronaStrength?: number
  /** Normalized extra light, including a final zero on teardown. */
  onLightning?: (strength: number) => void
}
export interface DrivingState {
  carSpeedKmh?: number
  forwardDir?: THREE.Vector3
  tunnelFactor?: number
}
export interface SkyController {
  dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  rainSystem: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  applySkyPreset: (preset: SkyPreset, immediate?: boolean) => void
  setQuality: (quality: SkyQuality) => void
  updateSky: (dt: number, driving?: DrivingState) => void
  dispose: () => void
}
export function capSkyDPR(
  renderer: THREE.WebGLRenderer,
  ratio = window.devicePixelRatio,
) {
  renderer.setPixelRatio(Math.min(1.75, ratio || 1))
}

// Volumetric steps, sun-shadow taps, rain streak instance count
const tiers: Record<SkyQuality, [number, number, number]> = {
  low: [0, 0, 400],
  medium: [8, 1, 900],
  high: [16, 2, 1600],
}

interface CloudShape {
  baseAltKm: number
  topAltKm: number
  coverage: number
  density: number
  erosion: number
  billow: number
  anvil: number
  underside: number
  silver: number
  overcast: number
  mackerel: number
  cirrus: number
}

function atmosphere(
  top: number,
  mid: number,
  horizon: number,
  shadow: number,
  rim: number,
  light: number,
  elevation: number,
  azimuth: number,
  cover: number,
  haze: number,
  night: number,
  rain: number,
  power: number,
  cloud: CloudShape,
) {
  const e = THREE.MathUtils.degToRad(elevation),
    a = THREE.MathUtils.degToRad(azimuth)
  return {
    top: new THREE.Color(top),
    mid: new THREE.Color(mid),
    horizon: new THREE.Color(horizon),
    shadow: new THREE.Color(shadow),
    rim: new THREE.Color(rim),
    light: new THREE.Color(light),
    sun: new THREE.Vector3(
      Math.sin(a) * Math.cos(e),
      Math.sin(e),
      -Math.cos(a) * Math.cos(e),
    ).normalize(),
    cover,
    haze,
    night,
    rain,
    power,
    ...cloud,
  }
}

const skies = {
  coastal_day: atmosphere(
    0x0c49a3,
    0x3b86e0,
    0xcbe9ff,
    0x6d8aa8,
    0xfffaf0,
    0xfff6dc,
    28,
    22,
    0.44,
    0.10,
    0,
    0,
    1.05,
    {
      baseAltKm: 1.12,
      topAltKm: 2.95,
      coverage: 0.44,
      density: 1.02,
      erosion: 0.40,
      billow: 0.86,
      anvil: 0.22,
      underside: 0.26,
      silver: 1.55,
      overcast: 0.04,
      mackerel: 0.14,
      cirrus: 0.34,
    },
  ),
  alpine_mist: atmosphere(
    0x2c5687,
    0x6789aa,
    0xd3e0ec,
    0x566c82,
    0xf2f4f7,
    0xffe6bd,
    14,
    24,
    0.62,
    0.58,
    0,
    0,
    0.76,
    {
      baseAltKm: 0.92,
      topAltKm: 2.45,
      coverage: 0.62,
      density: 1.06,
      erosion: 0.34,
      billow: 0.66,
      anvil: 0.36,
      underside: 0.42,
      silver: 1.28,
      overcast: 0.28,
      mackerel: 0.18,
      cirrus: 0.38,
    },
  ),
  golden_sunset: atmosphere(
    0x1b3460,
    0x556488,
    0xf0ab72,
    0x3d4460,
    0xffd7a3,
    0xffca80,
    11,
    26,
    0.50,
    0.20,
    0,
    0,
    1.28,
    {
      baseAltKm: 1.02,
      topAltKm: 3.45,
      coverage: 0.50,
      density: 1.18,
      erosion: 0.38,
      billow: 0.94,
      anvil: 0.46,
      underside: 0.44,
      silver: 1.92,
      overcast: 0.06,
      mackerel: 0.12,
      cirrus: 0.46,
    },
  ),
  midnight_clear: atmosphere(
    0x030b24,
    0x0e2042,
    0x28436b,
    0x0d1a30,
    0x486494,
    0xc4ddff,
    17,
    20,
    0.28,
    0.12,
    1,
    0,
    0.26,
    {
      baseAltKm: 1.20,
      topAltKm: 2.65,
      coverage: 0.28,
      density: 0.80,
      erosion: 0.46,
      billow: 0.65,
      anvil: 0.18,
      underside: 0.52,
      silver: 0.95,
      overcast: 0.05,
      mackerel: 0.22,
      cirrus: 0.24,
    },
  ),
  heavy_storm: atmosphere(
    0x182536,
    0x334659,
    0x5f7489,
    0x23303e,
    0x8299b0,
    0xb2cce6,
    9,
    21,
    0.88,
    0.42,
    0,
    1,
    0.18,
    {
      baseAltKm: 0.64,
      topAltKm: 3.10,
      coverage: 0.88,
      density: 1.56,
      erosion: 0.22,
      billow: 0.66,
      anvil: 0.72,
      underside: 0.78,
      silver: 0.58,
      overcast: 0.64,
      mackerel: 0.04,
      cirrus: 0.18,
    },
  ),
  winter_overcast: atmosphere(
    0x526b85,
    0x8a9eb3,
    0xe0e8f0,
    0x6e8094,
    0xf2f6fa,
    0xffffff,
    16,
    14,
    0.74,
    0.46,
    0,
    0,
    0.34,
    {
      baseAltKm: 0.95,
      topAltKm: 2.35,
      coverage: 0.74,
      density: 1.12,
      erosion: 0.32,
      billow: 0.54,
      anvil: 0.40,
      underside: 0.38,
      silver: 0.92,
      overcast: 0.44,
      mackerel: 0.20,
      cirrus: 0.28,
    },
  ),
}

const skyVertex = `
varying vec3 ray;
void main(){
  ray=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_Position.z=gl_Position.w;
}`

const skyFragment = `
varying vec3 ray;
uniform sampler2D uCloudLut;
uniform vec3 zenith,midTint,horizon,shadowTint,rim,lightTint,sun;
uniform vec2 drift,disc;
uniform float cover,haze,night,rain,power,flash,clockTime,corona;
uniform float baseAltKm,topAltKm,cloudDensity,erosion,billow,anvil,underside,silver,overcast,mackerel,cirrus;
uniform float raySteps,sunTaps;

float hash21(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}

// Dual-lobe Henyey-Greenstein phase function (silver-lining forward scatter + soft back-scatter)
float hgPhase(float cosTheta,float g){
  float g2=g*g;
  float denom=max(.002,1.+g2-2.*g*cosTheta);
  return (1.-g2)/(4.*3.14159265*pow(denom,1.5));
}

float cloudPhase(float cosTheta){
  return mix(hgPhase(cosTheta,-.26),hgPhase(cosTheta,.72),.74);
}

// Curved atmospheric slab intersection (km) matching physicalSky.ts landscape framing
vec2 intersectCloudShell(vec3 dir,float bAlt,float tAlt){
  const float R_EARTH=2600.;
  float y=max(dir.y,.014);
  float b=R_EARTH*y;
  float r02=R_EARTH*R_EARTH;
  float r1=R_EARTH+bAlt;
  float r2=R_EARTH+tAlt;
  float tEnter=-b+sqrt(max(0.,b*b+(r1*r1-r02)));
  float tExit=-b+sqrt(max(0.,b*b+(r2*r2-r02)));
  return vec2(tEnter,min(tExit,28.));
}

// 3D volumetric density evaluated with only 2 bilinear taps from tileable 128x128 RGBA LUT
// (R: fBm, G: inverted-Worley cauliflower billows, B: fine erosion/ripples, A: macro coverage)
float sampleCloud(vec2 posKm,float h,vec2 shift){
  float bottomRamp=smoothstep(0.,.17,h);
  float topCutoff=mix(.86,.98,anvil);
  float topRamp=1.-smoothstep(topCutoff-.34,topCutoff,h);
  float hProf=bottomRamp*topRamp;
  if(hProf<=.001)return 0.;

  vec4 macro=texture2D(uCloudLut,posKm*.056+shift*.34);
  float anvilBoost=smoothstep(.55,.92,h)*anvil*.16;
  float mWave=0.;
  if(mackerel>.02){
    vec2 mUv=posKm*vec2(.11,.24)+shift*.46;
    float mBand=sin(mUv.x*16.+macro.r*3.8)*.5+.5;
    mWave=(mBand*.65+macro.b*.35-.42)*mackerel*.34;
  }

  float baseShape=mix(macro.r,macro.g,.34+billow*.44);
  baseShape=mix(baseShape,macro.a,.26)+anvilBoost+mWave;

  float covThresh=mix(.76,.22,clamp(cover,0.,1.));
  float raw=smoothstep(covThresh-.16,covThresh+.28,baseShape)*hProf;
  if(raw<=.002)return 0.;

  vec4 detail=texture2D(uCloudLut,posKm*.192+shift*.78+vec2(h*.24,-h*.18));
  float erodePat=mix(detail.b,1.-detail.g,.48);
  float sculpted=max(0.,raw-erodePat*erosion*(.32+.68*(1.-raw)));
  return sculpted*cloudDensity;
}

void main(){
  vec3 d=normalize(ray);
  float y=d.y;
  float up=clamp(y,0.,1.);
  vec3 sunDir=normalize(sun);
  float mu=clamp(dot(d,sunDir),-1.,1.);
  float dist=length(d-sunDir);
  float sunVis=clamp(1.-night*1.05,0.,1.);

  // 1. 3-stop Physical Rayleigh + Mie sky gradient
  float midT=pow(max(up,1e-4),.42);
  float zenT=pow(max(up,1e-4),.88);
  vec3 col=mix(horizon,midTint,smoothstep(0.,.54,midT));
  col=mix(col,zenith,smoothstep(.15,.98,zenT));

  float sunsetMix=clamp(1.-smoothstep(.10,.34,sunDir.y),0.,1.)*(1.-night);
  float horizonBand=exp(-abs(y)*8.5);
  vec3 rayleighHaze=mix(horizon,lightTint,.22+.42*sunsetMix);
  col=mix(col,rayleighHaze,horizonBand*(.32+.24*sunsetMix)*(1.-night*.55));

  float cloudAtten=1.-overcast*.72;
  float mieWide=pow(max(mu,1e-4),4.)*(.26+.58*sunsetMix)*sunVis;
  float mieTight=pow(max(mu,1e-4),32.)*(.40+.48*sunsetMix)*sunVis;
  vec3 glow=lightTint*power*(mieWide*.45+mieTight*.65+corona*exp(-dist*16.)*.52)*cloudAtten;
  col+=glow;

  // Stars & moon disc in clear night skies
  if(night>.75 && y>.015){
    vec2 grid=d.xz/(y+.44)*148.;
    float seed=hash21(floor(grid));
    float star=1.-smoothstep(0.,.22,length(fract(grid)-.5));
    float starMask=smoothstep(.75,1.,night)*smoothstep(.015,.24,y)*(1.-cover*.80);
    col+=vec3(.85,.92,1.)*star*step(.978,seed)*starMask*(.55+.28*sin(clockTime*(2.+seed*4.)+seed*62.8));
  }

  float aa=max(fwidth(dist),.0004);
  float radius=mix(disc.x,disc.y,night);
  float disk=1.-smoothstep(radius-aa,radius+aa,dist);
  col+=disk*lightTint*mix(3.6*power,1.45,night)*(1.-overcast*.88);

  // 2. High-altitude cirrus wisps + curved-shell volumetric Worley cumulus
  if(y>.006){
    float horizonFade=smoothstep(.006,.042,y);
    vec2 shift=drift;

    // Distant wispy cirrus layer (1 cheap bilinear tap)
    vec2 cirUv=d.xz/(y+.16)*vec2(.62,1.65)-shift*.24;
    vec4 cirLut=texture2D(uCloudLut,cirUv*.24);
    float cirMask=smoothstep(.54,.88,cirLut.r*.68+cirLut.b*.32)*cirrus*(1.-overcast*.45)*horizonFade;
    col=mix(col,rim+glow*.42,cirMask*.36);

    vec3 sunLitCol=mix(rim,lightTint*1.28,clamp(sunsetMix*.55,0.,1.));
    sunLitCol=mix(sunLitCol,rim*.52,night*.65);
    vec3 ambBase=shadowTint*(1.-underside*.36);

    if(raySteps<1.){
      // LOW TIER: crisp fast 2-tap layered Worley cumulus (zero ray-march loop)
      vec2 pKm=d.xz/(y+.078)*1.55;
      vec4 lut=texture2D(uCloudLut,pKm*.078+shift*.46);
      vec4 lut2=texture2D(uCloudLut,pKm*.20+shift*.80);
      float shape=mix(lut.r,lut.g,.48)-mix(lut2.b,1.-lut2.g,.45)*erosion*.45;
      float covThresh=mix(.74,.22,clamp(cover,0.,1.));
      float alpha=smoothstep(covThresh-.14,covThresh+.26,shape)*horizonFade*.86;
      if(alpha>.004){
        float lit=smoothstep(.20,.78,lut.g+sunsetMix*.16);
        vec3 cloudCol=mix(ambBase,sunLitCol,lit);
        float sv=pow(max(mu,1e-4),6.)*silver*sunVis*(1.-alpha*.45);
        cloudCol+=lightTint*power*sv*.34;
        cloudCol+=vec3(.48,.66,1.)*flash*(.28+.62*lit);
        float aerial=1.-smoothstep(.010,.072,y);
        cloudCol=mix(cloudCol,horizon,aerial*(.24+.28*haze));
        col=mix(col,cloudCol,alpha);
      }
    } else {
      // MEDIUM (8-step) & HIGH (16-step): genuine volumetric Beer-Lambert + Henyey-Greenstein ray-march!
      vec2 slab=intersectCloudShell(d,baseAltKm,topAltKm);
      float marchLen=max(.05,slab.y-slab.x);
      int numSteps=raySteps>=12.?16:8;
      float dtKm=marchLen/float(numSteps);

      float jitter=hash21(d.xz*417.3+vec2(d.y*193.1,17.));
      float t=slab.x+dtKm*jitter*.82;

      float trans=1.;
      vec3 scattered=vec3(0.);
      float phase=cloudPhase(mu);
      float silverGain=(.44+silver*.44)*sunVis;
      float altSpan=max(.2,topAltKm-baseAltKm);

      for(int i=0;i<16;i++){
        if(i>=numSteps || trans<.03)break;
        vec3 pKm=d*t;
        float approxAlt=(t*y)+(t*t)/(2.*2600.);
        float h=clamp((approxAlt-baseAltKm)/altSpan,0.,1.);

        float dens=sampleCloud(pKm.xz,h,shift);
        if(dens>.002){
          // Optical depth toward sun (1 tap Medium, 2 taps High)
          float sunOd=sampleCloud(pKm.xz+sunDir.xz*.55,clamp(h+max(sunDir.y,.14)*.22,0.,1.),shift)*.62;
          if(sunTaps>=1.5){
            sunOd+=sampleCloud(pKm.xz+sunDir.xz*1.45,clamp(h+max(sunDir.y,.14)*.52,0.,1.),shift)*.95;
          }
          float beer=exp(-sunOd*1.65);
          float powder=1.-exp(-dens*2.2);
          float lightEnergy=max(beer*(.45+.55*powder),beer*.25+.14);

          vec3 ambient=mix(ambBase,sunLitCol*.76,smoothstep(.08,.85,h));
          vec3 direct=sunLitCol*lightEnergy*(.66+phase*silverGain*1.32);
          vec3 sampleCol=ambient*(.44+.26*(1.-underside))+direct*(.66+.34*sunVis);
          sampleCol+=vec3(.52,.70,1.)*flash*(.30+.70*beer)*(.45+.55*(1.-h));

          float sigma=dens*dtKm*.52;
          float stepT=exp(-sigma);
          scattered+=trans*sampleCol*(1.-stepT);
          trans*=stepT;
        }
        t+=dtKm;
      }

      float alpha=clamp((1.-trans)*horizonFade,0.,.96);
      if(alpha>.003){
        vec3 cloudCol=scattered/max(1.-trans,.003);
        float aerial=1.-smoothstep(.010,.068,y);
        cloudCol=mix(cloudCol,horizon,aerial*(.24+.32*haze+.18*rain));
        col=mix(col,cloudCol,alpha);
      }
    }
  }

  // 3. Restrained overcast wash & clean lower-hemisphere blend
  if(overcast>.01){
    vec3 ovTint=mix(horizon*.94,horizon*.62,rain);
    col=mix(col,ovTint,overcast*(.12+.14*(1.-up)));
  }
  float belowH=smoothstep(.008,-.055,y);
  col=mix(col,horizon*.86,belowH);
  float fogTop=mix(.012,.038,max(rain,overcast*.48));
  float fogBand=1.-smoothstep(-.012,fogTop,y);
  col=mix(col,horizon,fogBand*(.56+.22*haze));

  col+=vec3(.20,.27,.42)*flash;
  col=clamp(col,vec3(0.),vec3(12.));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const dropVertex = `
attribute vec4 seed;
uniform vec3 boxSize,phase,velocity;
uniform float scaleM;
varying vec2 local;
varying float fade;
void main(){
  vec3 cell=fract(seed.xyz+phase)-.5;
  vec3 p=cell*boxSize;
  vec4 view=modelViewMatrix*vec4(p,1.);
  float depth=-view.z/scaleM;
  vec3 speed=mat3(viewMatrix)*velocity;
  vec2 dir=speed.xy+view.xy*speed.z/max(-view.z,scaleM*.5);
  vec2 side=normalize(vec2(-dir.y,dir.x)+vec2(.00001));
  float width=scaleM*(.0032+.00045*clamp(depth,0.,22.))*(.65+seed.w*.55);
  view.xy+=side*position.x*width+dir*position.y*scaleM*(.006+.008*seed.w);
  gl_Position=projectionMatrix*view;
  local=position.xy;
  float boundary=max(max(abs(cell.x),abs(cell.y)),abs(cell.z));
  fade=(1.-smoothstep(.42,.5,boundary))*smoothstep(.85,3.0,depth)*(.35+.45*seed.w);
}`

const dropFragment = `
uniform float intensity;
varying vec2 local;
varying float fade;
void main(){
  float alpha=(1.-abs(local.x))*(1.-local.y*local.y)*intensity*fade*0.42;
  gl_FragColor=vec4(.72,.80,.90,alpha);
  #include <colorspace_fragment>
}`

export function createSkyStormDome(options: SkyOptions): SkyController {
  const { scene, camera } = options
  const m = options.worldScale ?? WORLD_UNITS_PER_METER
  const far = Math.min(camera.far, options.cameraFar ?? camera.far)
  if (!(m > 0 && far > camera.near && Number.isFinite(m + far)))
    throw new RangeError('Invalid sky scale or far plane')
  const radius = far * 0.92,
    unit = Math.min(m, far / 42)
  let target = skies[options.preset ?? 'alpine_mist']

  // Shared tileable 128x128 RGBA fBm + inverted-Worley cloud LUT (DO NOT dispose singleton!)
  const cloudLut = getSharedCloudLookupTexture()

  let seed = 7831
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  const u = {
    uCloudLut: { value: cloudLut },
    zenith: { value: target.top.clone() },
    midTint: { value: target.mid.clone() },
    horizon: { value: target.horizon.clone() },
    shadowTint: { value: target.shadow.clone() },
    rim: { value: target.rim.clone() },
    lightTint: { value: target.light.clone() },
    sun: { value: target.sun.clone() },
    drift: { value: new THREE.Vector2() },
    disc: {
      value: new THREE.Vector2(
        options.sunRadiusDegrees ?? 0.82,
        options.moonRadiusDegrees ?? 0.68,
      ).multiplyScalar(Math.PI / 180),
    },
    corona: { value: options.coronaStrength ?? 1 },
    cover: { value: target.cover },
    haze: { value: target.haze },
    night: { value: target.night },
    rain: { value: target.rain },
    power: { value: target.power },
    baseAltKm: { value: target.baseAltKm },
    topAltKm: { value: target.topAltKm },
    cloudDensity: { value: target.density },
    erosion: { value: target.erosion },
    billow: { value: target.billow },
    anvil: { value: target.anvil },
    underside: { value: target.underside },
    silver: { value: target.silver },
    overcast: { value: target.overcast },
    mackerel: { value: target.mackerel },
    cirrus: { value: target.cirrus },
    flash: { value: 0 },
    clockTime: { value: 0 },
    raySteps: { value: 8 },
    sunTaps: { value: 1 },
  }

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = 999

  const geom = new THREE.InstancedBufferGeometry()
  geom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      3,
    ),
  )
  geom.setIndex([0, 1, 2, 0, 2, 3])
  const seeds = new Float32Array(tiers.high[2] * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = random()
  geom.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  const box = new THREE.Vector3(26, 15, 32).multiplyScalar(unit),
    phase = new THREE.Vector3(),
    velocity = new THREE.Vector3(1, -23, 0)
  const ru = {
    boxSize: { value: box },
    phase: { value: phase },
    velocity: { value: velocity },
    scaleM: { value: unit },
    intensity: { value: 0 },
  }
  const rainSystem = new THREE.Mesh(
    geom,
    new THREE.ShaderMaterial({
      uniforms: ru,
      vertexShader: dropVertex,
      fragmentShader: dropFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  )
  rainSystem.material.forceSinglePass = true
  rainSystem.renderOrder = 1000
  rainSystem.frustumCulled = false
  scene.add(dome, rainSystem)

  const forward = new THREE.Vector3(),
    offset = new THREE.Vector3(),
    lastOffset = new THREE.Vector3(),
    step = new THREE.Vector3()
  let disposed = false,
    elapsed = 2,
    delay = 2 + Math.random() * 4

  function setQuality(q: SkyQuality) {
    const spec = tiers[q] || tiers.medium
    u.raySteps.value = spec[0]
    u.sunTaps.value = spec[1]
    geom.instanceCount = spec[2]
  }

  function blend(k: number) {
    u.zenith.value.lerp(target.top, k)
    u.midTint.value.lerp(target.mid, k)
    u.horizon.value.lerp(target.horizon, k)
    u.shadowTint.value.lerp(target.shadow, k)
    u.rim.value.lerp(target.rim, k)
    u.lightTint.value.lerp(target.light, k)
    u.sun.value.lerp(target.sun, k).normalize()
    u.cover.value += (target.cover - u.cover.value) * k
    u.haze.value += (target.haze - u.haze.value) * k
    u.night.value += (target.night - u.night.value) * k
    u.rain.value += (target.rain - u.rain.value) * k
    u.power.value += (target.power - u.power.value) * k
    u.baseAltKm.value += (target.baseAltKm - u.baseAltKm.value) * k
    u.topAltKm.value += (target.topAltKm - u.topAltKm.value) * k
    u.cloudDensity.value += (target.density - u.cloudDensity.value) * k
    u.erosion.value += (target.erosion - u.erosion.value) * k
    u.billow.value += (target.billow - u.billow.value) * k
    u.anvil.value += (target.anvil - u.anvil.value) * k
    u.underside.value += (target.underside - u.underside.value) * k
    u.silver.value += (target.silver - u.silver.value) * k
    u.overcast.value += (target.overcast - u.overcast.value) * k
    u.mackerel.value += (target.mackerel - u.mackerel.value) * k
    u.cirrus.value += (target.cirrus - u.cirrus.value) * k
  }

  function applySkyPreset(p: SkyPreset, immediate = false) {
    target = skies[p]
    if (immediate) {
      blend(1)
      elapsed = 2
      updateSky(0)
    }
  }

  function updateSky(dt: number, drive?: DrivingState) {
    if (disposed) return
    const t = THREE.MathUtils.clamp(dt, 0, 0.25)
    blend(
      1 -
        Math.exp((-t * 4) / Math.max(0.001, options.transitionSeconds ?? 1.6)),
    )
    u.clockTime.value = (u.clockTime.value + t) % 8192
    const wind = t * (0.011 + 0.032 * u.rain.value)
    u.drift.value.x = (u.drift.value.x + wind) % 100
    u.drift.value.y = (u.drift.value.y - wind * 0.42) % 100
    elapsed += t
    if (u.rain.value > 0.72 && (delay -= t) <= 0) {
      elapsed = 0
      delay = 4 + Math.random() * 9
    }
    const pulse = (x: number) =>
      x < 0 || x > 1 ? 0 : (1 - Math.exp(-x * 38)) * Math.exp(-x * 9)
    const flash = Math.min(
      1,
      (pulse(elapsed) * 1.6 + pulse(elapsed - 0.17) * 0.74) * u.rain.value,
    )
    if (u.flash.value !== flash) {
      u.flash.value = flash
      options.onLightning?.(flash)
    }
    camera.getWorldPosition(dome.position)
    camera.getWorldDirection(offset)
    if (drive?.forwardDir) forward.copy(drive.forwardDir).normalize()
    else forward.copy(offset)
    offset.multiplyScalar(10 * unit)
    rainSystem.position.copy(dome.position).add(offset)
    forward.multiplyScalar(-(drive?.carSpeedKmh ?? 0) / 3.6)
    forward.x += 1.7
    forward.y -= 23
    velocity.lerp(forward, 1 - Math.exp(-t * 9))
    step
      .copy(velocity)
      .multiplyScalar(t * unit)
      .add(lastOffset)
      .sub(offset)
      .divide(box)
    lastOffset.copy(offset)
    phase.add(step)
    step.copy(phase).floor()
    phase.sub(step)
    ru.intensity.value =
      u.rain.value *
      (1 - THREE.MathUtils.clamp(drive?.tunnelFactor ?? 0, 0, 1)) *
      0.88
    rainSystem.visible = ru.intensity.value > 0.002
  }

  function dispose() {
    if (disposed) return
    disposed = true
    dome.removeFromParent()
    rainSystem.removeFromParent()
    dome.geometry.dispose()
    dome.material.dispose()
    // NOTE: cloudLut is shared singleton from cloudRecipes.ts — intentionally NOT disposed here.
    geom.dispose()
    rainSystem.material.dispose()
    options.onLightning?.(0)
  }

  setQuality(options.quality ?? 'medium')
  updateSky(0)
  return { dome, rainSystem, applySkyPreset, setQuality, updateSky, dispose }
}

/* Integration Notes
Use a Three.js WebGLRenderer with a WebGL2 context. Call capSkyDPR(renderer)
on initialization and resize. Use a Y-up scene with identity world transform,
a camera near plane below 0.5 * worldScale, and a finite far plane.
const sky = createSkyStormDome({ scene, camera, preset: 'heavy_storm',
  onLightning: f => { directional.intensity = baseIntensity + 3 * f } })
After camera movement and before rendering call
sky.updateSky(deltaSeconds, { carSpeedKmh, forwardDir, tunnelFactor })
Use world-space forwardDir and tunnelFactor from 0 (open) to 1 (covered).
sky.applySkyPreset('coastal_day') transitions; pass true to snap.
sky.setQuality('low') changes cost without reallocating. Call sky.dispose()
before releasing the renderer. The caller owns lights, camera and renderer.
*/
